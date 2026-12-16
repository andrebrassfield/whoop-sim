// Directed gate-pass detection, lap timer, best lap localStorage persistence,
// and gate highlight visuals.

import * as THREE from 'three';

const BEST_LAP_STORAGE_KEY = 'whoop_sim_best_lap_ms';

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

export class RaceManager {
  constructor(gates) {
    this.gates = gates;
    this.nextGateIndex = 0;
    this.lapNumber = 1;
    this.lapRunning = false;
    this.currentLapMs = 0;
    this.lastLapMs = null;
    this.bestLapMs = this._loadBestLap();
    this.flashTimer = 0;
    this.lastEventText = '';
    this.pulsePhase = 0;

    this._prevOffset = new THREE.Vector3();
    this._currOffset = new THREE.Vector3();
    this._crossPoint = new THREE.Vector3();

    this._updateGateVisuals();
  }

  _loadBestLap() {
    try {
      const raw = window.localStorage.getItem(BEST_LAP_STORAGE_KEY);
      if (!raw) return null;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  }

  _saveBestLap(ms) {
    try {
      window.localStorage.setItem(BEST_LAP_STORAGE_KEY, String(Math.round(ms)));
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  }

  restartCourse() {
    this.nextGateIndex = 0;
    this.lapNumber = 1;
    this.lapRunning = false;
    this.currentLapMs = 0;
    this.lastEventText = 'Course reset';
    this.flashTimer = 1.1;
    this._updateGateVisuals();
  }

  update(dt, prevPos, currPos) {
    this.pulsePhase += dt * 4.5;
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
    }

    if (this.lapRunning) {
      this.currentLapMs += dt * 1000;
    }

    let event = null;
    const gate = this.gates[this.nextGateIndex];
    if (gate && this._checkGateCrossing(gate, prevPos, currPos)) {
      if (!this.lapRunning && this.nextGateIndex === 0) {
        // Passing Gate 1 starts the lap clock
        this.lapRunning = true;
        this.currentLapMs = 0;
        this.nextGateIndex = 1 % this.gates.length;
        this.lastEventText = 'Lap started';
        this.flashTimer = 1.2;
        event = { type: 'gate', gateId: gate.id };
      } else if (this.nextGateIndex === this.gates.length - 1) {
        // Crossing the final gate completes the lap and rolls smoothly into the next lap
        const finishedMs = this.currentLapMs;
        this.lastLapMs = finishedMs;
        let isNewBest = false;
        if (this.bestLapMs === null || finishedMs < this.bestLapMs) {
          this.bestLapMs = finishedMs;
          this._saveBestLap(finishedMs);
          isNewBest = true;
        }
        this.lapNumber += 1;
        this.currentLapMs = 0;
        this.nextGateIndex = 0;
        this.lastEventText = isNewBest
          ? `New best ${formatLapTime(finishedMs)}`
          : `Lap ${formatLapTime(finishedMs)}`;
        this.flashTimer = 2.4;
        event = { type: 'lap', lapMs: finishedMs, isNewBest };
      } else {
        this.nextGateIndex += 1;
        this.lastEventText = `Gate ${gate.id} clear`;
        this.flashTimer = 0.9;
        event = { type: 'gate', gateId: gate.id };
      }

      this._updateGateVisuals();
    }

    // Subtle breathing pulse on the active gate's LEDs
    const activeGate = this.gates[this.nextGateIndex];
    if (activeGate) {
      activeGate.frameMat.emissiveIntensity = 1.0 + Math.sin(this.pulsePhase) * 0.25;
    }

    return event;
  }

  _checkGateCrossing(gate, prevPos, currPos) {
    this._prevOffset.subVectors(prevPos, gate.center);
    this._currOffset.subVectors(currPos, gate.center);

    const prevSignedDist = this._prevOffset.dot(gate.normal);
    const currSignedDist = this._currOffset.dot(gate.normal);

    // Must cross strictly from approach side (<= 0) to exit side (> 0)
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
    const activeIdx = this.nextGateIndex;
    const previewIdx = (this.nextGateIndex + 1) % this.gates.length;

    for (let i = 0; i < this.gates.length; i += 1) {
      const g = this.gates[i];
      if (i === activeIdx) {
        g.frameMat.color.setHex(0x1f3a3c);
        g.frameMat.emissive.setHex(0x1bb89e);
        g.frameMat.emissiveIntensity = 1.1;
        g.ledMat.color.setHex(0x2ee6c5);
        g.chevronMat.color.setHex(0x2ee6c5);
        g.chevronMat.opacity = 0.95;
      } else if (i === previewIdx) {
        g.frameMat.color.setHex(0x332c22);
        g.frameMat.emissive.setHex(0x734e1c);
        g.frameMat.emissiveIntensity = 0.55;
        g.ledMat.color.setHex(0xd49b4b);
        g.chevronMat.color.setHex(0xd49b4b);
        g.chevronMat.opacity = 0.45;
      } else {
        g.frameMat.color.setHex(0x232b38);
        g.frameMat.emissive.setHex(0x141d2a);
        g.frameMat.emissiveIntensity = 0.35;
        g.ledMat.color.setHex(0x3a4a62);
        g.chevronMat.color.setHex(0x3a4a62);
        g.chevronMat.opacity = 0.14;
      }
    }
  }
}
