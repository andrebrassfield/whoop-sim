// Zero-allocation 60-second Flight Replay ring buffer and scrub-bar playback engine for Whoop Sim v5.
// Records drone pose, Mode 2 stick inputs, gyro rates, PID readout, and freestyle score/trick events
// at 30 Hz into pre-allocated TypedArrays (1800 slots) so live 60 fps flight has zero GC overhead,
// and the Blackbox OSD replays frame-accurately synced to any scrub position.

import * as THREE from 'three';

const SAMPLE_HZ = 30;
const SAMPLE_DT = 1 / SAMPLE_HZ;
const MAX_SECONDS = 60;
const CAPACITY = SAMPLE_HZ * MAX_SECONDS; // 1800 frames
const TRICK_EVENT_CAP = 64;

export const REPLAY_SPEEDS = [0.25, 0.5, 1.0, 2.0];
export const REPLAY_CAMERAS = ['fpv', 'chase', 'orbit'];

export class ReplayManager {
  constructor() {
    // Pose & basic telemetry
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

    // Blackbox stick inputs (Mode 2 normalized)
    this.inThr = new Float32Array(CAPACITY);
    this.inYaw = new Float32Array(CAPACITY);
    this.inPit = new Float32Array(CAPACITY);
    this.inRol = new Float32Array(CAPACITY);

    // Blackbox gyro angular rates (deg/s: roll, pitch, yaw)
    this.gRol = new Float32Array(CAPACITY);
    this.gPit = new Float32Array(CAPACITY);
    this.gYaw = new Float32Array(CAPACITY);

    // Blackbox PID rate error & simulated P/I/D terms
    this.eRol = new Float32Array(CAPACITY);
    this.ePit = new Float32Array(CAPACITY);
    this.eYaw = new Float32Array(CAPACITY);
    this.pRol = new Float32Array(CAPACITY);
    this.pPit = new Float32Array(CAPACITY);
    this.pYaw = new Float32Array(CAPACITY);
    this.iRol = new Float32Array(CAPACITY);
    this.iPit = new Float32Array(CAPACITY);
    this.iYaw = new Float32Array(CAPACITY);
    this.dRol = new Float32Array(CAPACITY);
    this.dPit = new Float32Array(CAPACITY);
    this.dYaw = new Float32Array(CAPACITY);

    // Freestyle session snapshot per sample
    this.fsScore = new Float32Array(CAPACITY);
    this.fsChain = new Float32Array(CAPACITY);
    this.fsMult = new Float32Array(CAPACITY);
    this.fsCombo = new Uint8Array(CAPACITY);

    // Pre-allocated ring buffer of timestamped trick popups for scrub-synced combo feed
    this.trickEvents = [];
    for (let i = 0; i < TRICK_EVENT_CAP; i += 1) {
      this.trickEvents.push({
        active: false,
        t: 0,
        name: '',
        shortName: '',
        color: '#2ee6c5',
        awardedScore: 0,
        multiplier: 1.0,
        riskBonus: 0,
        grade: 'A',
      });
    }
    this.trickWriteIdx = 0;
    this.trickCount = 0;

    this.writeIndex = 0;
    this.count = 0;
    this.accumDt = 0;
    this.elapsedTime = 0;

    this.active = false;
    this.playing = true;
    this.speedIndex = 2; // 1.0x
    this.cameraIndex = 1; // Chase by default so pilot sees their own quad carving
    this.playTime = 0; // Relative seconds [0 .. duration]
    this.duration = 0;
    this.startSlot = 0;
    this.currentSampleOffset = 0; // Offset [0 .. count-1] at current playTime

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
      // Blackbox telemetry fields synced to scrub position
      stickThrottle: 0,
      stickYaw: 0,
      stickPitch: 0,
      stickRoll: 0,
      gyroRollDeg: 0,
      gyroPitchDeg: 0,
      gyroYawDeg: 0,
      pidErrorRoll: 0,
      pidErrorPitch: 0,
      pidErrorYaw: 0,
      pidPRoll: 0,
      pidPPitch: 0,
      pidPYaw: 0,
      pidIRoll: 0,
      pidIPitch: 0,
      pidIYaw: 0,
      pidDRoll: 0,
      pidDPitch: 0,
      pidDYaw: 0,
      sessionScore: 0,
      activeChainScore: 0,
      comboMultiplier: 1.0,
      comboCount: 0,
      absTime: 0,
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
    this.currentSampleOffset = 0;
    this.trickWriteIdx = 0;
    this.trickCount = 0;
    for (let i = 0; i < TRICK_EVENT_CAP; i += 1) {
      this.trickEvents[i].active = false;
    }
  }

  recordTrickEvent(ev) {
    if (this.active || !ev) return;
    const slot = this.trickEvents[this.trickWriteIdx];
    slot.active = true;
    slot.t = this.elapsedTime;
    slot.name = ev.name;
    slot.shortName = ev.shortName;
    slot.color = ev.color;
    slot.awardedScore = ev.awardedScore;
    slot.multiplier = ev.multiplier;
    slot.riskBonus = ev.riskBonus;
    slot.grade = ev.grade;
    this.trickWriteIdx = (this.trickWriteIdx + 1) % TRICK_EVENT_CAP;
    if (this.trickCount < TRICK_EVENT_CAP) this.trickCount += 1;
  }

  record(dt, physics, control = null, tricks = null) {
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

    this.inThr[i] = control ? control.throttle : physics.throttle;
    this.inYaw[i] = control ? control.yaw : 0;
    this.inPit[i] = control ? control.pitch : 0;
    this.inRol[i] = control ? control.roll : 0;

    this.gRol[i] = physics.gyroRollDeg || 0;
    this.gPit[i] = physics.gyroPitchDeg || 0;
    this.gYaw[i] = physics.gyroYawDeg || 0;

    this.eRol[i] = physics.pidErrorRoll || 0;
    this.ePit[i] = physics.pidErrorPitch || 0;
    this.eYaw[i] = physics.pidErrorYaw || 0;
    this.pRol[i] = physics.pidPRoll || 0;
    this.pPit[i] = physics.pidPPitch || 0;
    this.pYaw[i] = physics.pidPYaw || 0;
    this.iRol[i] = physics.pidIRoll || 0;
    this.iPit[i] = physics.pidIPitch || 0;
    this.iYaw[i] = physics.pidIYaw || 0;
    this.dRol[i] = physics.pidDRoll || 0;
    this.dPit[i] = physics.pidDPitch || 0;
    this.dYaw[i] = physics.pidDYaw || 0;

    if (tricks) {
      this.fsScore[i] = tricks.sessionScore;
      this.fsChain[i] = tricks.activeChainScore > 0 ? tricks.activeChainScore : tricks.effectiveBestChain;
      this.fsMult[i] = tricks.comboMultiplier;
      this.fsCombo[i] = Math.min(255, tricks.comboCount);
    } else {
      this.fsScore[i] = 0;
      this.fsChain[i] = 0;
      this.fsMult[i] = 1.0;
      this.fsCombo[i] = 0;
    }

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

    this.currentSampleOffset = lo;
    const slotA = (this.startSlot + lo) % CAPACITY;
    const slotB = (this.startSlot + hi) % CAPACITY;
    const span = Math.max(1e-4, this.t[slotB] - this.t[slotA]);
    const alpha = Math.max(0, Math.min(1, (targetT - this.t[slotA]) / span));

    const lerp = (arr) => arr[slotA] + (arr[slotB] - arr[slotA]) * alpha;

    this._pA.set(this.px[slotA], this.py[slotA], this.pz[slotA]);
    this._pB.set(this.px[slotB], this.py[slotB], this.pz[slotB]);
    this._qA.set(this.qx[slotA], this.qy[slotA], this.qz[slotA], this.qw[slotA]);
    this._qB.set(this.qx[slotB], this.qy[slotB], this.qz[slotB], this.qw[slotB]);

    const f = this.frame;
    f.absTime = targetT;
    f.position.lerpVectors(this._pA, this._pB, alpha);
    f.quaternion.slerpQuaternions(this._qA, this._qB, alpha);
    f.throttle = lerp(this.thr);
    f.speed = lerp(this.spd);
    f.velocity.set(0, 0, -f.speed).applyQuaternion(f.quaternion);

    f.stickThrottle = lerp(this.inThr);
    f.stickYaw = lerp(this.inYaw);
    f.stickPitch = lerp(this.inPit);
    f.stickRoll = lerp(this.inRol);

    f.gyroRollDeg = lerp(this.gRol);
    f.gyroPitchDeg = lerp(this.gPit);
    f.gyroYawDeg = lerp(this.gYaw);

    f.pidErrorRoll = lerp(this.eRol);
    f.pidErrorPitch = lerp(this.ePit);
    f.pidErrorYaw = lerp(this.eYaw);
    f.pidPRoll = lerp(this.pRol);
    f.pidPPitch = lerp(this.pPit);
    f.pidPYaw = lerp(this.pYaw);
    f.pidIRoll = lerp(this.iRol);
    f.pidIPitch = lerp(this.iPit);
    f.pidIYaw = lerp(this.iYaw);
    f.pidDRoll = lerp(this.dRol);
    f.pidDPitch = lerp(this.dPit);
    f.pidDYaw = lerp(this.dYaw);

    f.sessionScore = Math.round(this.fsScore[slotA]);
    f.activeChainScore = Math.round(this.fsChain[slotA]);
    f.comboMultiplier = this.fsMult[slotA] || 1.0;
    f.comboCount = this.fsCombo[slotA] || 0;
  }

  // Fill pre-allocated trace arrays ending at current scrub offset (zero allocations!)
  sampleBlackboxWindow(out) {
    if (this.count < 2) {
      out.stickCount = 0;
      out.gyroCount = 0;
      out.peakRoll = 0;
      out.peakPitch = 0;
      out.peakYaw = 0;
      out.trickCount = 0;
      return;
    }

    const endOffset = this.currentSampleOffset;

    // Stick trail window (up to stickCap samples = ~1.2s at 30 Hz)
    const stickN = Math.min(out.stickCap, endOffset + 1);
    const stickStart = endOffset - stickN + 1;
    for (let i = 0; i < stickN; i += 1) {
      const slot = (this.startSlot + stickStart + i) % CAPACITY;
      out.stThr[i] = this.inThr[slot];
      out.stYaw[i] = this.inYaw[slot];
      out.stPit[i] = this.inPit[slot];
      out.stRol[i] = this.inRol[slot];
    }
    out.stickCount = stickN;

    // Gyro oscilloscope window (up to gyroCap samples = ~3.0s at 30 Hz) + peak markers over window
    const gyroN = Math.min(out.gyroCap, endOffset + 1);
    const gyroStart = endOffset - gyroN + 1;
    let pkR = 0;
    let pkP = 0;
    let pkY = 0;
    for (let i = 0; i < gyroN; i += 1) {
      const slot = (this.startSlot + gyroStart + i) % CAPACITY;
      const r = this.gRol[slot];
      const p = this.gPit[slot];
      const y = this.gYaw[slot];
      out.gyRol[i] = r;
      out.gyPit[i] = p;
      out.gyYaw[i] = y;
      const ar = Math.abs(r);
      const ap = Math.abs(p);
      const ay = Math.abs(y);
      if (ar > pkR) pkR = ar;
      if (ap > pkP) pkP = ap;
      if (ay > pkY) pkY = ay;
    }
    out.gyroCount = gyroN;
    out.peakRoll = pkR;
    out.peakPitch = pkP;
    out.peakYaw = pkY;

    // Collect recent trick events within [absTime - 5.0, absTime] (newest first, max 3)
    const nowT = this.frame.absTime;
    let found = 0;
    for (let i = 0; i < this.trickCount && found < out.tricks.length; i += 1) {
      const idx = (this.trickWriteIdx - 1 - i + TRICK_EVENT_CAP) % TRICK_EVENT_CAP;
      const ev = this.trickEvents[idx];
      if (!ev.active) continue;
      if (ev.t <= nowT + 0.05 && ev.t >= nowT - 5.0) {
        out.tricks[found] = ev;
        found += 1;
      }
    }
    out.trickCount = found;
  }
}
