// Directed gate-pass detection, lap counter, per-checkpoint split deltas,
// Bronze/Silver/Gold medals per map & drone class, persisted Top-5 local leaderboard,
// and last-passed-gate respawn pose calculation for Whoop Sim v3.

import * as THREE from 'three';
import { getDroneClass } from './config.js';
import { getMapDef } from './maps.js';

const RECORDS_STORAGE_KEY_V3 = 'whoop_sim_v3_records';
const RECORDS_STORAGE_KEY_V2 = 'whoop_sim_v2_records';
const MAX_LEADERBOARD = 5;

export function formatLapTime(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '--:--.--';
  const totalSeconds = Math.max(0, ms) / 1000;
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  const hundredths = Math.floor((totalSeconds * 100) % 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function formatSplitDelta(deltaMs) {
  if (deltaMs === null || deltaMs === undefined || !Number.isFinite(deltaMs)) return '';
  const sign = deltaMs <= 0 ? '-' : '+';
  const absSec = Math.abs(deltaMs) / 1000;
  return `${sign}${absSec.toFixed(2)}s`;
}

export function getMedalTargets(mapId, droneId) {
  const map = getMapDef(mapId);
  const cls = getDroneClass(droneId);
  const scale = cls.medalTimeScale || 1.0;
  const base = map.medals || { gold: 40000, silver: 52000, bronze: 68000 };
  return {
    gold: Math.round(base.gold * scale),
    silver: Math.round(base.silver * scale),
    bronze: Math.round(base.bronze * scale),
  };
}

export function evaluateMedal(lapMs, mapId, droneId) {
  if (!Number.isFinite(lapMs) || lapMs <= 0) return null;
  const t = getMedalTargets(mapId, droneId);
  if (lapMs <= t.gold) return 'gold';
  if (lapMs <= t.silver) return 'silver';
  if (lapMs <= t.bronze) return 'bronze';
  return null;
}

export class RaceManager {
  constructor(gates = [], mapId = 'neon-bando', droneId = 'whoop', { onHighlight, onPulse } = {}) {
    this.records = this._loadAllRecords();
    this.gates = gates;
    this.mapId = mapId;
    this.droneId = droneId;
    this.onHighlight = onHighlight || null;
    this.onPulse = onPulse || null;

    this.nextGateIndex = 0;
    this.lastPassedGateIndex = -1;
    this.lapNumber = 1;
    this.lapRunning = false;
    this.currentLapMs = 0;
    this.lastLapMs = null;
    this.currentSplitsMs = [];
    this.bestLapMs = null;
    this.bestSplitsMs = null;
    this.leaderboard = [];
    this.lastSplitDeltaMs = null;
    this.lastSplitGateId = null;
    this.splitFlashTimer = 0;
    this.splitFlashKind = 'neutral'; // 'faster' | 'slower' | 'neutral' | 'lap'

    this.flashTimer = 0;
    this.lastEventText = '';
    this.pulsePhase = 0;
    this.lapAllAcro = false;

    this._prevOffset = new THREE.Vector3();
    this._currOffset = new THREE.Vector3();
    this._crossPoint = new THREE.Vector3();

    this._syncRecordForContext();
    this._notifyHighlight();
  }

  _recordKey(mapId = this.mapId, droneId = this.droneId) {
    return `${mapId}__${droneId}`;
  }

  _loadAllRecords() {
    const out = {};
    try {
      const rawV2 = window.localStorage.getItem(RECORDS_STORAGE_KEY_V2);
      if (rawV2) {
        const p2 = JSON.parse(rawV2);
        if (p2 && typeof p2 === 'object') {
          for (const [k, rec] of Object.entries(p2)) {
            if (rec && Number.isFinite(rec.bestLapMs)) {
              out[k] = {
                bestLapMs: rec.bestLapMs,
                bestSplitsMs: Array.isArray(rec.bestSplitsMs) ? rec.bestSplitsMs : null,
                leaderboard: [{ lapMs: rec.bestLapMs, mode: 'angle', ts: Date.now() }],
              };
            }
          }
        }
      }
      const rawV3 = window.localStorage.getItem(RECORDS_STORAGE_KEY_V3);
      if (rawV3) {
        const p3 = JSON.parse(rawV3);
        if (p3 && typeof p3 === 'object') {
          Object.assign(out, p3);
        }
      }
    } catch {
      // Ignore storage errors
    }
    return out;
  }

  _saveAllRecords() {
    try {
      window.localStorage.setItem(RECORDS_STORAGE_KEY_V3, JSON.stringify(this.records));
    } catch {
      // Ignore quota errors
    }
  }

  _syncRecordForContext() {
    const rec = this.records[this._recordKey()];
    if (rec && Number.isFinite(rec.bestLapMs) && rec.bestLapMs > 0) {
      this.bestLapMs = rec.bestLapMs;
      this.bestSplitsMs = Array.isArray(rec.bestSplitsMs) ? rec.bestSplitsMs : null;
      this.leaderboard = Array.isArray(rec.leaderboard)
        ? rec.leaderboard.slice(0, MAX_LEADERBOARD)
        : [{ lapMs: rec.bestLapMs, mode: 'angle', ts: Date.now() }];
    } else {
      this.bestLapMs = null;
      this.bestSplitsMs = null;
      this.leaderboard = [];
    }
  }

  getLeaderboard(mapId = this.mapId, droneId = this.droneId) {
    const rec = this.records[this._recordKey(mapId, droneId)];
    if (!rec || !Array.isArray(rec.leaderboard)) return [];
    return rec.leaderboard.slice(0, MAX_LEADERBOARD);
  }

  getBestMedal(mapId = this.mapId, droneId = this.droneId) {
    const rec = this.records[this._recordKey(mapId, droneId)];
    if (!rec || !Number.isFinite(rec.bestLapMs)) return null;
    return evaluateMedal(rec.bestLapMs, mapId, droneId);
  }

  getRespawnPose(fallbackSpawn, bounds) {
    if (!this.lapRunning || this.lastPassedGateIndex < 0 || !this.gates.length) {
      return fallbackSpawn;
    }
    const g = this.gates[this.lastPassedGateIndex];
    const nextG = this.gates[this.nextGateIndex];
    if (!g) return fallbackSpawn;

    // Place drone cleanly 1.5m past the last passed gate, facing the next gate
    const sx = g.center.x + g.normal.x * 1.5;
    const sy = Math.max(0.8, g.center.y - 0.35);
    const sz = g.center.z + g.normal.z * 1.5;

    let yaw = fallbackSpawn.yaw || 0;
    if (nextG) {
      const dx = nextG.center.x - sx;
      const dz = nextG.center.z - sz;
      if (Math.hypot(dx, dz) > 0.2) {
        yaw = Math.atan2(-dx, -dz);
      }
    }

    const b = bounds || { minX: -20, maxX: 20, minY: 0, maxY: 16, minZ: -20, maxZ: 20 };
    return {
      x: Math.max(b.minX + 1.0, Math.min(b.maxX - 1.0, sx)),
      y: Math.max(b.minY + 0.5, Math.min(b.maxY - 1.5, sy)),
      z: Math.max(b.minZ + 1.0, Math.min(b.maxZ - 1.0, sz)),
      yaw,
      isGateRespawn: true,
      gateId: g.id,
    };
  }

  setContext({ gates, mapId, droneId }) {
    if (gates) this.gates = gates;
    if (mapId) this.mapId = mapId;
    if (droneId) this.droneId = droneId;
    this._syncRecordForContext();
    this.restartCourse(false);
  }

  restartCourse(showToast = true) {
    this.nextGateIndex = 0;
    this.lastPassedGateIndex = -1;
    this.lapNumber = 1;
    this.lapRunning = false;
    this.currentLapMs = 0;
    this.currentSplitsMs = [];
    this.lastSplitDeltaMs = null;
    this.lastSplitGateId = null;
    this.splitFlashTimer = 0;
    this.splitFlashKind = 'neutral';
    this.lapAllAcro = false;
    if (showToast) {
      this.lastEventText = 'Course reset';
      this.flashTimer = 1.1;
    }
    this._notifyHighlight();
  }

  notifyBanner(text, duration = 2.0) {
    this.lastEventText = text;
    this.flashTimer = Math.max(this.flashTimer, duration);
  }

  _notifyHighlight() {
    if (this.onHighlight) {
      this.onHighlight(this.nextGateIndex, this.pulsePhase);
    }
  }

  update(dt, prevPos, currPos, flightMode = 'angle') {
    this.pulsePhase += dt * 4.5;
    if (this.flashTimer > 0) this.flashTimer = Math.max(0, this.flashTimer - dt);
    if (this.splitFlashTimer > 0) this.splitFlashTimer = Math.max(0, this.splitFlashTimer - dt);

    if (this.lapRunning) {
      this.currentLapMs += dt * 1000;
      if (flightMode !== 'acro') this.lapAllAcro = false;
    }

    let event = null;
    const gate = this.gates[this.nextGateIndex];
    if (gate && this._checkGateCrossing(gate, prevPos, currPos)) {
      if (!this.lapRunning && this.nextGateIndex === 0) {
        this.lapRunning = true;
        this.currentLapMs = 0;
        this.currentSplitsMs = [0];
        this.lastPassedGateIndex = 0;
        this.lastSplitDeltaMs = null;
        this.lastSplitGateId = gate.id;
        this.splitFlashKind = 'neutral';
        this.splitFlashTimer = 0.7;
        this.lapAllAcro = flightMode === 'acro';
        this.nextGateIndex = 1 % this.gates.length;
        this.lastEventText = 'Lap started';
        this.flashTimer = 1.1;
        event = { type: 'lap_start', gateId: gate.id, gate, mode: flightMode };
      } else if (this.nextGateIndex === this.gates.length - 1) {
        const finishedMs = Math.round(this.currentLapMs);
        this.currentSplitsMs[this.nextGateIndex] = finishedMs;
        this.lastLapMs = finishedMs;
        this.lastPassedGateIndex = this.nextGateIndex;

        const prevBest = this.bestLapMs;
        const deltaMs = prevBest !== null ? finishedMs - prevBest : null;
        this.lastSplitDeltaMs = deltaMs;
        this.lastSplitGateId = gate.id;
        this.splitFlashKind = deltaMs !== null && deltaMs > 0 ? 'slower' : 'lap';
        this.splitFlashTimer = 3.0;

        const medal = evaluateMedal(finishedMs, this.mapId, this.droneId);
        const wasAllAcro = this.lapAllAcro && flightMode === 'acro';

        // Update Top-5 Leaderboard
        const nextBoard = [
          ...this.leaderboard,
          { lapMs: finishedMs, mode: wasAllAcro ? 'acro' : flightMode, medal, ts: Date.now() },
        ]
          .sort((a, b) => a.lapMs - b.lapMs)
          .slice(0, MAX_LEADERBOARD);
        this.leaderboard = nextBoard;

        let isNewBest = false;
        if (this.bestLapMs === null || finishedMs < this.bestLapMs) {
          this.bestLapMs = finishedMs;
          this.bestSplitsMs = [...this.currentSplitsMs];
          isNewBest = true;
        }

        this.records[this._recordKey()] = {
          bestLapMs: this.bestLapMs,
          bestSplitsMs: this.bestSplitsMs,
          leaderboard: this.leaderboard,
        };
        this._saveAllRecords();

        this.lapNumber += 1;
        this.currentLapMs = 0;
        this.currentSplitsMs = [];
        this.nextGateIndex = 0;
        this.lapAllAcro = flightMode === 'acro';

        const deltaTxt = deltaMs !== null ? ` (${formatSplitDelta(deltaMs)})` : '';
        const medalTxt = medal ? ` [${medal.toUpperCase()}]` : '';
        this.lastEventText = isNewBest
          ? `New Best ${formatLapTime(finishedMs)}${deltaTxt}${medalTxt}`
          : `Lap ${formatLapTime(finishedMs)}${deltaTxt}${medalTxt}`;
        this.flashTimer = 3.0;

        event = {
          type: 'lap',
          gateId: gate.id,
          gate,
          lapMs: finishedMs,
          deltaMs,
          isNewBest,
          medal,
          allAcro: wasAllAcro,
          mode: flightMode,
        };
      } else {
        const splitMs = Math.round(this.currentLapMs);
        this.currentSplitsMs[this.nextGateIndex] = splitMs;
        this.lastPassedGateIndex = this.nextGateIndex;

        let deltaMs = null;
        if (this.bestSplitsMs && Number.isFinite(this.bestSplitsMs[this.nextGateIndex])) {
          deltaMs = splitMs - this.bestSplitsMs[this.nextGateIndex];
        }
        this.lastSplitDeltaMs = deltaMs;
        this.lastSplitGateId = gate.id;
        this.splitFlashKind = deltaMs === null ? 'neutral' : deltaMs <= 0 ? 'faster' : 'slower';
        this.splitFlashTimer = 1.8;

        this.nextGateIndex += 1;
        const deltaStr = deltaMs !== null ? ` ${formatSplitDelta(deltaMs)}` : '';
        this.lastEventText = `Gate ${gate.id}${deltaStr}`;
        this.flashTimer = 1.0;
        event = {
          type: 'gate',
          gateId: gate.id,
          gate,
          splitMs,
          deltaMs,
          mode: flightMode,
        };
      }

      this._notifyHighlight();
    } else if (this.onPulse) {
      this.onPulse(this.pulsePhase);
    }

    return event;
  }

  _checkGateCrossing(gate, prevPos, currPos) {
    this._prevOffset.subVectors(prevPos, gate.center);
    this._currOffset.subVectors(currPos, gate.center);

    const prevSignedDist = this._prevOffset.dot(gate.normal);
    const currSignedDist = this._currOffset.dot(gate.normal);

    if (!(prevSignedDist <= 0 && currSignedDist > 0)) return false;

    const denom = currSignedDist - prevSignedDist;
    if (denom < 1e-6) return false;

    const t = -prevSignedDist / denom;
    this._crossPoint.lerpVectors(prevPos, currPos, t).sub(gate.center);

    const localX = this._crossPoint.dot(gate.right);
    const localY = this._crossPoint.dot(gate.up);

    return Math.abs(localX) <= gate.halfWidth && Math.abs(localY) <= gate.halfHeight;
  }
}
