// Ghost lap recorder and time-synced translucent playback per (mapId, droneId).
// Samples at 20 Hz, compacts to quantized flat arrays in localStorage, and
// interpolates position + quaternion smoothly at 60+ fps.

import * as THREE from 'three';

const GHOST_PREFIX = 'whoop_sim_v2_ghost_';
const SAMPLE_INTERVAL_MS = 50; // 20 Hz
const MAX_SAMPLES = 2400; // Up to 2-minute lap

function r3(v) {
  return Math.round(v * 1000) / 1000;
}

export class GhostManager {
  constructor() {
    this.mapId = 'neon-bando';
    this.droneId = 'whoop';
    this.enabled = true;

    this.recording = false;
    this.recSamples = [];
    this.lastSampleMs = -SAMPLE_INTERVAL_MS;

    this.bestFrames = null; // Array of [tMs, x, y, z, qx, qy, qz, qw]
    this.playCursor = 0;
    this.activePose = {
      visible: false,
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
    };

    this._pA = new THREE.Vector3();
    this._pB = new THREE.Vector3();
    this._qA = new THREE.Quaternion();
    this._qB = new THREE.Quaternion();
  }

  _storageKey(mapId, droneId) {
    return `${GHOST_PREFIX}${mapId}_${droneId}`;
  }

  setContext(mapId, droneId) {
    this.mapId = mapId;
    this.droneId = droneId;
    this.stopRecording();
    this.bestFrames = this._load(mapId, droneId);
    this.playCursor = 0;
    this.activePose.visible = false;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) this.activePose.visible = false;
  }

  hasGhost() {
    return Array.isArray(this.bestFrames) && this.bestFrames.length >= 2;
  }

  _load(mapId, droneId) {
    try {
      const raw = window.localStorage.getItem(this._storageKey(mapId, droneId));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length < 2) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  _save(mapId, droneId, frames) {
    try {
      window.localStorage.setItem(this._storageKey(mapId, droneId), JSON.stringify(frames));
    } catch {
      // Ignore storage quota errors
    }
  }

  startLap(pos, quat) {
    this.recording = true;
    this.recSamples = [];
    this.lastSampleMs = -SAMPLE_INTERVAL_MS;
    this.playCursor = 0;
    this.recordSample(0, pos, quat);
  }

  stopRecording() {
    this.recording = false;
    this.recSamples = [];
    this.lastSampleMs = -SAMPLE_INTERVAL_MS;
    this.playCursor = 0;
    this.activePose.visible = false;
  }

  recordSample(lapMs, pos, quat) {
    if (!this.recording || this.recSamples.length >= MAX_SAMPLES) return;
    if (lapMs - this.lastSampleMs < SAMPLE_INTERVAL_MS && this.recSamples.length > 0) return;

    this.lastSampleMs = lapMs;
    this.recSamples.push([
      Math.round(lapMs),
      r3(pos.x),
      r3(pos.y),
      r3(pos.z),
      r3(quat.x),
      r3(quat.y),
      r3(quat.z),
      r3(quat.w),
    ]);
  }

  finishLap(lapMs, pos, quat, isNewBest) {
    if (this.recording) {
      // Append exact finish sample
      this.recSamples.push([
        Math.round(lapMs),
        r3(pos.x),
        r3(pos.y),
        r3(pos.z),
        r3(quat.x),
        r3(quat.y),
        r3(quat.z),
        r3(quat.w),
      ]);
      if (isNewBest && this.recSamples.length >= 2) {
        this.bestFrames = this.recSamples;
        this._save(this.mapId, this.droneId, this.bestFrames);
      }
    }
    // Immediately begin recording the rolling next lap
    this.startLap(pos, quat);
  }

  updatePlayback(lapRunning, lapMs, ghostGroup, dt) {
    if (!ghostGroup) return;
    if (!this.enabled || !lapRunning || !this.hasGhost()) {
      ghostGroup.visible = false;
      this.activePose.visible = false;
      return;
    }

    const frames = this.bestFrames;
    const lastIdx = frames.length - 1;
    const totalMs = frames[lastIdx][0];
    if (lapMs > totalMs + 1500) {
      ghostGroup.visible = false;
      this.activePose.visible = false;
      return;
    }

    const clampedMs = Math.max(0, Math.min(totalMs, lapMs));

    if (this.playCursor > lastIdx - 1 || frames[this.playCursor][0] > clampedMs) {
      this.playCursor = 0;
    }
    while (this.playCursor < lastIdx - 1 && frames[this.playCursor + 1][0] < clampedMs) {
      this.playCursor += 1;
    }

    const a = frames[this.playCursor];
    const b = frames[Math.min(lastIdx, this.playCursor + 1)];
    const span = Math.max(1, b[0] - a[0]);
    const alpha = Math.max(0, Math.min(1, (clampedMs - a[0]) / span));

    this._pA.set(a[1], a[2], a[3]);
    this._pB.set(b[1], b[2], b[3]);
    this._qA.set(a[4], a[5], a[6], a[7]);
    this._qB.set(b[4], b[5], b[6], b[7]);

    this.activePose.position.lerpVectors(this._pA, this._pB, alpha);
    this.activePose.quaternion.slerpQuaternions(this._qA, this._qB, alpha);
    this.activePose.visible = true;

    ghostGroup.visible = true;
    ghostGroup.position.copy(this.activePose.position);
    ghostGroup.quaternion.copy(this.activePose.quaternion);

    // Subtle prop spin on ghost
    if (ghostGroup.children && dt > 0) {
      // Handled smoothly in main via world.ghost.props if present
    }
  }
}
