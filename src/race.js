// Directed gate-pass detection, lap counter, per-checkpoint split times with live
// delta against personal best, per (mapId, droneId) localStorage persistence,
// and emissive gate + glow sprite highlights.

import * as THREE from 'three';

const RECORDS_STORAGE_KEY = 'whoop_sim_v2_records';

export function formatLapTime(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '--:--.--';
  const totalSeconds = Math.max(0, ms) / 1000;
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  const hundredths = Math.floor((totalSeconds * 100) % 100);
  const mStr = String(mins).padStart(2, '0');
  const sStr = String(secs).padStart(2, '0');
  const hStr = String(hundredths).padStart(2, '0');
  return `${mStr}:${sStr}.${hStr}`;
}

export function formatSplitDelta(deltaMs) {
  if (deltaMs === null || deltaMs === undefined || !Number.isFinite(deltaMs)) return '';
  const sign = deltaMs <= 0 ? '-' : '+';
  const absSec = Math.abs(deltaMs) / 1000;
  return `${sign}${absSec.toFixed(2)}s`;
}

export class RaceManager {
  constructor(gates = [], mapId = 'neon-bando', droneId = 'whoop') {
    this.records = this._loadAllRecords();
    this.gates = gates;
    this.mapId = mapId;
    this.droneId = droneId;

    this.nextGateIndex = 0;
    this.lapNumber = 1;
    this.lapRunning = false;
    this.currentLapMs = 0;
    this.lastLapMs = null;
    this.currentSplitsMs = [];
    this.bestLapMs = null;
    this.bestSplitsMs = null;
    this.lastSplitDeltaMs = null;
    this.lastSplitGateId = null;
    this.splitFlashTimer = 0;

    this.flashTimer = 0;
    this.lastEventText = '';
    this.pulsePhase = 0;
    this.lapAllAcro = false;

    this._prevOffset = new THREE.Vector3();
    this._currOffset = new THREE.Vector3();
    this._crossPoint = new THREE.Vector3();

    this._syncRecordForContext();
    this._updateGateVisuals();
  }

  _recordKey(mapId = this.mapId, droneId = this.droneId) {
    return `${mapId}__${droneId}`;
  }

  _loadAllRecords() {
    try {
      const raw = window.localStorage.getItem(RECORDS_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  _saveAllRecords() {
    try {
      window.localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(this.records));
    } catch {
      // Ignore storage quota errors
    }
  }

  _syncRecordForContext() {
    const rec = this.records[this._recordKey()];
    if (rec && Number.isFinite(rec.bestLapMs) && rec.bestLapMs > 0) {
      this.bestLapMs = rec.bestLapMs;
      this.bestSplitsMs = Array.isArray(rec.bestSplitsMs) ? rec.bestSplitsMs : null;
    } else {
      this.bestLapMs = null;
      this.bestSplitsMs = null;
    }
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
    this.lapNumber = 1;
    this.lapRunning = false;
    this.currentLapMs = 0;
    this.currentSplitsMs = [];
    this.lastSplitDeltaMs = null;
    this.lastSplitGateId = null;
    this.splitFlashTimer = 0;
    this.lapAllAcro = false;
    if (showToast) {
      this.lastEventText = 'Course reset';
      this.flashTimer = 1.1;
    }
    this._updateGateVisuals();
  }

  notifyBanner(text, duration = 2.0) {
    this.lastEventText = text;
    this.flashTimer = Math.max(this.flashTimer, duration);
  }

  update(dt, prevPos, currPos, flightMode = 'angle') {
    this.pulsePhase += dt * 4.5;
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
    }
    if (this.splitFlashTimer > 0) {
      this.splitFlashTimer = Math.max(0, this.splitFlashTimer - dt);
    }

    if (this.lapRunning) {
      this.currentLapMs += dt * 1000;
      if (flightMode !== 'acro') {
        this.lapAllAcro = false;
      }
    }

    let event = null;
    const gate = this.gates[this.nextGateIndex];
    if (gate && this._checkGateCrossing(gate, prevPos, currPos)) {
      if (!this.lapRunning && this.nextGateIndex === 0) {
        // Passing Gate 1 starts the lap clock
        this.lapRunning = true;
        this.currentLapMs = 0;
        this.currentSplitsMs = [0];
        this.lastSplitDeltaMs = null;
        this.lastSplitGateId = gate.id;
        this.lapAllAcro = flightMode === 'acro';
        this.nextGateIndex = 1 % this.gates.length;
        this.lastEventText = 'Lap started';
        this.flashTimer = 1.1;
        event = { type: 'lap_start', gateId: gate.id, mode: flightMode };
      } else if (this.nextGateIndex === this.gates.length - 1) {
        // Crossing final gate completes the lap and rolls into the next lap
        const finishedMs = this.currentLapMs;
        this.currentSplitsMs[this.nextGateIndex] = Math.round(finishedMs);
        this.lastLapMs = finishedMs;

        const prevBest = this.bestLapMs;
        const deltaMs = prevBest !== null ? finishedMs - prevBest : null;
        this.lastSplitDeltaMs = deltaMs;
        this.lastSplitGateId = gate.id;
        this.splitFlashTimer = 3.0;

        let isNewBest = false;
        if (this.bestLapMs === null || finishedMs < this.bestLapMs) {
          this.bestLapMs = Math.round(finishedMs);
          this.bestSplitsMs = [...this.currentSplitsMs];
          this.records[this._recordKey()] = {
            bestLapMs: this.bestLapMs,
            bestSplitsMs: this.bestSplitsMs,
          };
          this._saveAllRecords();
          isNewBest = true;
        }

        const wasAllAcro = this.lapAllAcro && flightMode === 'acro';
        this.lapNumber += 1;
        this.currentLapMs = 0;
        this.currentSplitsMs = [];
        this.nextGateIndex = 0;
        this.lapAllAcro = flightMode === 'acro';

        const deltaTxt = deltaMs !== null ? ` (${formatSplitDelta(deltaMs)})` : '';
        this.lastEventText = isNewBest
          ? `New best ${formatLapTime(finishedMs)}${deltaTxt}`
          : `Lap ${formatLapTime(finishedMs)}${deltaTxt}`;
        this.flashTimer = 2.6;

        event = {
          type: 'lap',
          gateId: gate.id,
          lapMs: finishedMs,
          deltaMs,
          isNewBest,
          allAcro: wasAllAcro,
          mode: flightMode,
        };
      } else {
        // Intermediate checkpoint split
        const splitMs = Math.round(this.currentLapMs);
        this.currentSplitsMs[this.nextGateIndex] = splitMs;

        let deltaMs = null;
        if (this.bestSplitsMs && Number.isFinite(this.bestSplitsMs[this.nextGateIndex])) {
          deltaMs = splitMs - this.bestSplitsMs[this.nextGateIndex];
        }
        this.lastSplitDeltaMs = deltaMs;
        this.lastSplitGateId = gate.id;
        this.splitFlashTimer = 2.0;

        this.nextGateIndex += 1;
        const deltaStr = deltaMs !== null ? ` ${formatSplitDelta(deltaMs)}` : '';
        this.lastEventText = `Gate ${gate.id}${deltaStr}`;
        this.flashTimer = 1.05;
        event = {
          type: 'gate',
          gateId: gate.id,
          splitMs,
          deltaMs,
          mode: flightMode,
        };
      }

      this._updateGateVisuals();
    }

    // Breathing pulse on active gate frame + corner glow sprites
    const activeGate = this.gates[this.nextGateIndex];
    if (activeGate) {
      const pulse = 0.5 + 0.5 * Math.sin(this.pulsePhase);
      activeGate.frameMat.emissiveIntensity = 0.95 + pulse * 0.45;
      if (activeGate.glowMat) {
        activeGate.glowMat.opacity = 0.55 + pulse * 0.35;
      }
    }

    return event;
  }

  _checkGateCrossing(gate, prevPos, currPos) {
    this._prevOffset.subVectors(prevPos, gate.center);
    this._currOffset.subVectors(currPos, gate.center);

    const prevSignedDist = this._prevOffset.dot(gate.normal);
    const currSignedDist = this._currOffset.dot(gate.normal);

    // Strictly approach side (<= 0) to exit side (> 0)
    if (!(prevSignedDist <= 0 && currSignedDist > 0)) {
      return false;
    }

    const denom = currSignedDist - prevSignedDist;
    if (denom < 1e-6) return false;

    const t = -prevSignedDist / denom;
    this._crossPoint.lerpVectors(prevPos, currPos, t).sub(gate.center);

    const localX = this._crossPoint.dot(gate.right);
    const localY = this._crossPoint.dot(gate.up);

    return Math.abs(localX) <= gate.halfWidth && Math.abs(localY) <= gate.halfHeight;
  }

  _updateGateVisuals() {
    if (!this.gates.length) return;
    const activeIdx = this.nextGateIndex;
    const previewIdx = (this.nextGateIndex + 1) % this.gates.length;

    for (let i = 0; i < this.gates.length; i += 1) {
      const g = this.gates[i];
      if (i === activeIdx) {
        g.frameMat.color.setHex(0x1f3a3c);
        g.frameMat.emissive.setHex(0x2ee6c5);
        g.frameMat.emissiveIntensity = 1.2;
        g.ledMat.color.setHex(0x4cf7dc);
        g.chevronMat.color.setHex(0x2ee6c5);
        g.chevronMat.opacity = 0.95;
        if (g.glowMat) {
          g.glowMat.color.setHex(0x2ee6c5);
          g.glowMat.opacity = 0.75;
        }
      } else if (i === previewIdx) {
        g.frameMat.color.setHex(0x332b20);
        g.frameMat.emissive.setHex(0xf59e42);
        g.frameMat.emissiveIntensity = 0.65;
        g.ledMat.color.setHex(0xffb85c);
        g.chevronMat.color.setHex(0xf59e42);
        g.chevronMat.opacity = 0.5;
        if (g.glowMat) {
          g.glowMat.color.setHex(0xf59e42);
          g.glowMat.opacity = 0.42;
        }
      } else {
        g.frameMat.color.setHex(0x232a36);
        g.frameMat.emissive.setHex(g.baseColor || 0x26354d);
        g.frameMat.emissiveIntensity = 0.28;
        g.ledMat.color.setHex(g.baseColor || 0x3b4d68);
        g.chevronMat.color.setHex(g.baseColor || 0x3b4d68);
        g.chevronMat.opacity = 0.14;
        if (g.glowMat) {
          g.glowMat.color.setHex(g.baseColor || 0x3b4d68);
          g.glowMat.opacity = 0.18;
        }
      }
    }
  }
}
