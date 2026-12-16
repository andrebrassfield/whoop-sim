// Zero-allocation 60-second Flight Replay ring buffer and scrub-bar playback engine.
// Records drone pose + telemetry at 30 Hz into pre-allocated TypedArrays (1800 slots)
// so live 60 fps flight suffers zero garbage-collection overhead.

import * as THREE from 'three';

const SAMPLE_HZ = 30;
const SAMPLE_DT = 1 / SAMPLE_HZ;
const MAX_SECONDS = 60;
const CAPACITY = SAMPLE_HZ * MAX_SECONDS; // 1800 frames

export const REPLAY_SPEEDS = [0.25, 0.5, 1.0, 2.0];
export const REPLAY_CAMERAS = ['fpv', 'chase', 'orbit'];

export class ReplayManager {
  constructor() {
    this.t = new Float32Array(CAPACITY);
    this.px = new Float32Array(CAPACITY);
    this.py = new Float32Array(CAPACITY);
    this.pz = new Float32Array(CAPACITY);
    this.qx = new Float32Array(CAPACITY);
    this.qy = new Float32Array(CAPACITY);
    this.qz = new Float32Array(CAPACITY);
    this.qw = new Float32Array(CAPACITY);
    this.thr = new Float32Array(CAPACITY);
    this.spd = new Float32Array(CAPACITY);

    this.writeIndex = 0;
    this.count = 0;
    this.accumDt = 0;
    this.elapsedTime = 0;

    this.active = false;
    this.playing = true;
    this.speedIndex = 2; // 1.0x
    this.cameraIndex = 1; // Chase by default so pilot sees their own quad carving!
    this.playTime = 0; // Relative seconds [0 .. duration]
    this.duration = 0;
    this.startSlot = 0;

    // Interpolated playback frame (reused every frame, zero allocations)
    this.frame = {
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      velocity: new THREE.Vector3(),
      angularVelocity: new THREE.Vector3(),
      throttle: 0,
      speed: 0,
      lastImpactStrength: 0,
      crashed: false,
      mode: 'acro',
    };

    this._pA = new THREE.Vector3();
    this._pB = new THREE.Vector3();
    this._qA = new THREE.Quaternion();
    this._qB = new THREE.Quaternion();
  }

  clear() {
    this.writeIndex = 0;
    this.count = 0;
    this.accumDt = 0;
    this.elapsedTime = 0;
    this.duration = 0;
    this.playTime = 0;
  }

  record(dt, physics) {
    if (this.active) return;
    this.elapsedTime += dt;
    this.accumDt += dt;
    if (this.accumDt < SAMPLE_DT && this.count > 0) return;
    this.accumDt = Math.min(this.accumDt - SAMPLE_DT, SAMPLE_DT);

    const i = this.writeIndex;
    this.t[i] = this.elapsedTime;
    this.px[i] = physics.position.x;
    this.py[i] = physics.position.y;
    this.pz[i] = physics.position.z;
    this.qx[i] = physics.quaternion.x;
    this.qy[i] = physics.quaternion.y;
    this.qz[i] = physics.quaternion.z;
    this.qw[i] = physics.quaternion.w;
    this.thr[i] = physics.throttle;
    this.spd[i] = physics.velocity.length();

    this.writeIndex = (this.writeIndex + 1) % CAPACITY;
    if (this.count < CAPACITY) this.count += 1;
  }

  hasRecording() {
    return this.count >= 4;
  }

  get speed() {
    return REPLAY_SPEEDS[this.speedIndex];
  }

  get cameraMode() {
    return REPLAY_CAMERAS[this.cameraIndex];
  }

  enter() {
    if (!this.hasRecording()) return false;
    this.active = true;
    this.playing = true;
    this.startSlot = this.count < CAPACITY ? 0 : this.writeIndex;
    const endSlot = (this.writeIndex - 1 + CAPACITY) % CAPACITY;
    this.duration = Math.max(0.1, this.t[endSlot] - this.t[this.startSlot]);
    // Start 12 seconds before the end (or 0 if clip is shorter) for instant gratification
    this.playTime = Math.max(0, this.duration - 12);
    this._sampleAt(this.playTime);
    return true;
  }

  exit() {
    this.active = false;
  }

  togglePlay() {
    if (!this.active) return;
    if (!this.playing && this.playTime >= this.duration - 0.02) {
      this.playTime = 0;
    }
    this.playing = !this.playing;
  }

  cycleSpeed() {
    this.speedIndex = (this.speedIndex + 1) % REPLAY_SPEEDS.length;
    return this.speed;
  }

  cycleCamera() {
    this.cameraIndex = (this.cameraIndex + 1) % REPLAY_CAMERAS.length;
    return this.cameraMode;
  }

  seek(relSec) {
    this.playTime = Math.max(0, Math.min(this.duration, relSec));
    this._sampleAt(this.playTime);
  }

  stepBy(deltaSec) {
    this.playing = false;
    this.seek(this.playTime + deltaSec);
  }

  update(dt) {
    if (!this.active) return this.frame;
    if (this.playing) {
      this.playTime += dt * this.speed;
      if (this.playTime >= this.duration) {
        this.playTime = this.duration;
        this.playing = false;
      }
    }
    this._sampleAt(this.playTime);
    return this.frame;
  }

  _sampleAt(relSec) {
    if (this.count < 2) return;
    const baseT = this.t[this.startSlot];
    const targetT = baseT + relSec;

    // Binary search inside circular buffer [0 .. count-1]
    let lo = 0;
    let hi = this.count - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      const slot = (this.startSlot + mid) % CAPACITY;
      if (this.t[slot] <= targetT) lo = mid;
      else hi = mid;
    }

    const slotA = (this.startSlot + lo) % CAPACITY;
    const slotB = (this.startSlot + hi) % CAPACITY;
    const span = Math.max(1e-4, this.t[slotB] - this.t[slotA]);
    const alpha = Math.max(0, Math.min(1, (targetT - this.t[slotA]) / span));

    this._pA.set(this.px[slotA], this.py[slotA], this.pz[slotA]);
    this._pB.set(this.px[slotB], this.py[slotB], this.pz[slotB]);
    this._qA.set(this.qx[slotA], this.qy[slotA], this.qz[slotA], this.qw[slotA]);
    this._qB.set(this.qx[slotB], this.qy[slotB], this.qz[slotB], this.qw[slotB]);

    this.frame.position.lerpVectors(this._pA, this._pB, alpha);
    this.frame.quaternion.slerpQuaternions(this._qA, this._qB, alpha);
    this.frame.throttle = this.thr[slotA] + (this.thr[slotB] - this.thr[slotA]) * alpha;
    this.frame.speed = this.spd[slotA] + (this.spd[slotB] - this.spd[slotA]) * alpha;
    this.frame.velocity.set(0, 0, -this.frame.speed).applyQuaternion(this.frame.quaternion);
  }
}
