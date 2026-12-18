// Fixed-timestep multi-class FPV flight physics for Whoop Sim v5:
// Betaflight Actual Rates, Angle/Acro flight controllers, quadratic thrust/drag,
// per-class throttle punch & optional motor response lag, descent & near-structure
// propwash/turbulence, ground-effect cushion, toggleable per-map wind gusts,
// static + dynamic AABB collisions, crash/impact signals, last-gate respawn,
// battery sag, and zero-allocation gyro/PID/proximity telemetry for tricks & Blackbox OSD.

import * as THREE from 'three';
import { PHYSICS, getDroneClass } from './config.js';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function applyActualRates(stick, centerRateDeg, maxRateDeg, expo) {
  const x = Math.max(-1, Math.min(1, stick));
  const absX = Math.abs(x);
  if (absX === 0) return 0;
  const expof = absX * (Math.pow(absX, 5) * expo + absX * (1 - expo));
  const stickMovement = Math.max(0, maxRateDeg - centerRateDeg);
  return Math.sign(x) * (centerRateDeg * absX + stickMovement * expof);
}

export function throttleToG(throttle, droneClass) {
  const t = Math.max(0, Math.min(1, throttle));
  return droneClass.thrustLinear * t + droneClass.thrustQuadratic * t * t;
}

export class DronePhysics {
  constructor({ colliders = [], dynamicColliders = [], bounds, spawn, droneId = 'whoop', wind = null }) {
    this.colliders = colliders;
    this.dynamicColliders = dynamicColliders;
    this.bounds = bounds || { minX: -28, maxX: 28, minY: 0, maxY: 16, minZ: -20, maxZ: 20 };
    this.spawn = spawn || { x: 0, y: 0.1, z: 0, yaw: 0 };
    this.wind = wind;

    this.droneClass = getDroneClass(droneId);
    this.rateOverrides = {
      pitchRollCenter: this.droneClass.rates.pitchRollCenter,
      pitchRollMax: this.droneClass.rates.pitchRollMax,
      yawMax: this.droneClass.rates.yawMax,
      expo: this.droneClass.rates.pitchRollExpo,
    };

    this.mode = 'angle';
    this.vtolJetMode = false;
    this.vtolBlend = 0;

    this.position = new THREE.Vector3();
    this.prevPosition = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.angularVelocity = new THREE.Vector3();

    this.throttle = 0;
    this.prevRawThrottle = 0;
    this.punchBoost = 0;
    this.punchPop = 0;
    this.windEnabled = true;
    this.graphicsTier = 'fast';
    this.motorLag = 'off'; // 'off' | 'subtle' | 'realistic'
    this.propwashIntensity = 0;
    this.nearStructureFactor = 0;
    this.nearestStructureDist = 99;
    this.grounded = true;
    this.tumbleTimer = 0;
    this.crashed = false;
    this.autoResetTimer = 0;
    this.lastImpactStrength = 0;
    this.simTime = 0;
    this.currentWindStrength = 0;

    // Zero-allocation Betaflight-style gyro & simulated PID telemetry (deg/s)
    // Sign convention matches Mode 2 sticks: +roll right, +pitch forward, +yaw right
    this.setpointRollDeg = 0;
    this.setpointPitchDeg = 0;
    this.setpointYawDeg = 0;
    this.gyroRollDeg = 0;
    this.gyroPitchDeg = 0;
    this.gyroYawDeg = 0;
    this.pidErrorRoll = 0;
    this.pidErrorPitch = 0;
    this.pidErrorYaw = 0;
    this.pidPRoll = 0;
    this.pidPPitch = 0;
    this.pidPYaw = 0;
    this.pidIRoll = 0;
    this.pidIPitch = 0;
    this.pidIYaw = 0;
    this.pidDRoll = 0;
    this.pidDPitch = 0;
    this.pidDYaw = 0;
    this._prevGyroRollDeg = 0;
    this._prevGyroPitchDeg = 0;
    this._prevGyroYawDeg = 0;

    // Cosmetic battery voltage sag & distance telemetry
    this.batteryCharge = 1.0;
    this.batterySag = 0;
    this.batteryCellV = this.droneClass.battery.fullCellV;
    this.batteryTotalV = this.batteryCellV * this.droneClass.battery.cells;
    this.batteryLow = false;
    this.distanceFromLaunch = 0;

    // Per-step event accumulators (zero allocations)
    this._stepImpact = 0;
    this._stepCrashedNow = false;

    // Scratch vectors & quaternions
    this._up = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._force = new THREE.Vector3();
    this._quadForce = new THREE.Vector3();
    this._jetForce = new THREE.Vector3();
    this._airVel = new THREE.Vector3();
    this._windVec = new THREE.Vector3();
    this._targetRates = new THREE.Vector3();
    this._qYaw = new THREE.Quaternion();
    this._qPitch = new THREE.Quaternion();
    this._qRoll = new THREE.Quaternion();
    this._qTarget = new THREE.Quaternion();
    this._qError = new THREE.Quaternion();
    this._qDelta = new THREE.Quaternion();
    this._axis = new THREE.Vector3();
    this._axisY = new THREE.Vector3(0, 1, 0);
    this._axisX = new THREE.Vector3(1, 0, 0);
    this._axisZ = new THREE.Vector3(0, 0, 1);
    this._closest = new THREE.Vector3();
    this._delta = new THREE.Vector3();
    this._normal = new THREE.Vector3();
    this._vTan = new THREE.Vector3();
    this._impactImpulse = new THREE.Vector3();

    this.resetToPad();
  }

  setWorld({ colliders, dynamicColliders, bounds, spawn, wind }) {
    this.colliders = colliders || [];
    this.dynamicColliders = dynamicColliders || [];
    if (bounds) this.bounds = bounds;
    if (spawn) this.spawn = spawn;
    this.wind = wind || null;
    this.resetToPad();
  }

  setSpawn(spawn) {
    this.spawn = spawn;
    this.resetToPad();
  }

  applySettings(settings) {
    const prevId = this.droneClass.id;
    this.droneClass = getDroneClass(settings.droneId);
    this.rateOverrides.pitchRollCenter = settings.pitchRollCenter;
    this.rateOverrides.pitchRollMax = settings.pitchRollMax;
    this.rateOverrides.yawMax = settings.yawMax;
    this.rateOverrides.expo = settings.expo;
    this.windEnabled = settings.windEnabled !== false;
    this.graphicsTier = settings.graphicsTier === 'full' ? 'full' : 'fast';
    this.motorLag = ['off', 'subtle', 'realistic'].includes(settings.motorLag)
      ? settings.motorLag
      : 'off';
    if (prevId !== this.droneClass.id) {
      this._resetBattery();
    }
  }

  _resetBattery() {
    const bat = this.droneClass.battery;
    this.batteryCharge = 1.0;
    this.batterySag = 0;
    this.batteryCellV = bat.fullCellV;
    this.batteryTotalV = bat.fullCellV * bat.cells;
    this.batteryLow = false;
  }

  toggleMode() {
    this.mode = this.mode === 'angle' ? 'acro' : 'angle';
    return this.mode;
  }

  toggleVtolMode() {
    if (this.droneClass.flightModel !== 'vtol') return false;
    this.vtolJetMode = !this.vtolJetMode;
    if (this.vtolJetMode) {
      this._fwd.set(0, 0, -1).applyQuaternion(this.quaternion);
      const fwdSpd = this.velocity.dot(this._fwd);
      if (fwdSpd < 24) {
        this.velocity.addScaledVector(this._fwd, 24 - fwdSpd);
      }
    }
    return this.vtolJetMode;
  }

  resetToPad() {
    this.respawnAtPose(this.spawn, true);
  }

  respawnAtPose(pose, refreshBattery = false) {
    const p = pose || this.spawn;
    const r = this.droneClass.radius;
    this.vtolJetMode = false;
    this.vtolBlend = 0;
    const isJet = this.droneClass.flightModel === 'jet' && this.droneClass.jet;
    const baseY = Number.isFinite(p.y) ? p.y : 0;
    const spawnY = isJet
      ? Math.min(this.bounds.maxY - 3.5, Math.max(baseY + 6, this.droneClass.jet.spawnAltitude))
      : baseY + (p.isGateRespawn ? 0 : r);
    this.position.set(p.x, spawnY, p.z);
    this.prevPosition.copy(this.position);
    this.quaternion.setFromAxisAngle(this._axisY, p.yaw || 0);
    if (isJet) {
      this._fwd.set(0, 0, -1).applyQuaternion(this.quaternion);
      this.velocity.copy(this._fwd).multiplyScalar(this.droneClass.jet.spawnSpeed);
    } else {
      this.velocity.set(0, 0, 0);
    }
    this.angularVelocity.set(0, 0, 0);
    this.throttle = 0;
    this.prevRawThrottle = 0;
    this.punchBoost = 0;
    this.punchPop = 0;
    this.propwashIntensity = 0;
    this.nearStructureFactor = 0;
    this.nearestStructureDist = 99;
    this.setpointRollDeg = 0;
    this.setpointPitchDeg = 0;
    this.setpointYawDeg = 0;
    this.gyroRollDeg = 0;
    this.gyroPitchDeg = 0;
    this.gyroYawDeg = 0;
    this.pidErrorRoll = 0;
    this.pidErrorPitch = 0;
    this.pidErrorYaw = 0;
    this.pidPRoll = 0;
    this.pidPPitch = 0;
    this.pidPYaw = 0;
    this.pidIRoll = 0;
    this.pidIPitch = 0;
    this.pidIYaw = 0;
    this.pidDRoll = 0;
    this.pidDPitch = 0;
    this.pidDYaw = 0;
    this._prevGyroRollDeg = 0;
    this._prevGyroPitchDeg = 0;
    this._prevGyroYawDeg = 0;
    this.grounded = !p.isGateRespawn && !isJet;
    this.tumbleTimer = 0;
    this.crashed = false;
    this.autoResetTimer = 0;
    this.lastImpactStrength = 0;
    if (refreshBattery) this._resetBattery();
    this._updateDistance();
  }

  _updateDistance() {
    const dx = this.position.x - this.spawn.x;
    const dy = this.position.y - (this.spawn.y || 0);
    const dz = this.position.z - this.spawn.z;
    this.distanceFromLaunch = Math.hypot(dx, dy, dz);
  }

  _updateBattery(dt) {
    const bat = this.droneClass.battery;
    const load = this.crashed ? 0 : Math.pow(this.throttle, 1.55);
    if (!this.grounded && !this.crashed) {
      const drainRate = (0.28 + load * 1.45) / bat.drainSeconds;
      this.batteryCharge = Math.max(0.02, this.batteryCharge - drainRate * dt);
    }
    const targetSag = load * bat.sagPerThrottleV;
    const sagRate = targetSag > this.batterySag ? 5.5 : 2.2;
    this.batterySag += (targetSag - this.batterySag) * Math.min(1, dt * sagRate);

    // Realistic LiPo discharge plateau curve
    const c = this.batteryCharge;
    const restingV =
      bat.emptyCellV +
      (bat.fullCellV - bat.emptyCellV) * (0.18 * c + 0.82 * Math.pow(c, 0.52));
    this.batteryCellV = Math.max(3.1, restingV - this.batterySag);
    this.batteryTotalV = this.batteryCellV * bat.cells;
    this.batteryLow = this.batteryCellV <= bat.lowCellV;
  }

  step(dt, control, getRespawnPose = null) {
    this.simTime += dt;
    this.prevPosition.copy(this.position);
    this.lastImpactStrength = Math.max(0, this.lastImpactStrength - dt * 3.8);
    this._stepImpact = 0;
    this._stepCrashedNow = false;

    if (this.crashed) {
      this.autoResetTimer -= dt;
      if (this.autoResetTimer <= 0) {
        const pose = getRespawnPose ? getRespawnPose(this.spawn, this.bounds) : this.spawn;
        this.respawnAtPose(pose, !pose?.isGateRespawn);
        return {
          didAutoReset: true,
          respawnedAtGate: Boolean(pose?.isGateRespawn),
          respawnGateId: pose?.gateId || null,
          impactStrength: 0,
          crashedNow: false,
        };
      }
    }

    if (this.tumbleTimer > 0) {
      this.tumbleTimer = Math.max(0, this.tumbleTimer - dt);
    }

    const cls = this.droneClass;
    const rawThrottle = this.crashed ? 0 : Math.max(0, Math.min(1, control.throttle));

    // Optional ESC/motor spool lag + per-class throttle punch response
    const rawDeltaRate = (rawThrottle - this.prevRawThrottle) / Math.max(1e-4, dt);
    this.prevRawThrottle = rawThrottle;

    if (this.motorLag === 'off' || this.crashed) {
      this.throttle = rawThrottle;
    } else {
      const lagScale = this.motorLag === 'realistic' ? 1.25 : 0.6;
      const tau =
        (rawThrottle >= this.throttle ? cls.spoolUpTau || 0.02 : cls.spoolDownTau || 0.032) *
        lagScale;
      const alpha = 1 - Math.exp(-dt / Math.max(0.004, tau));
      this.throttle += (rawThrottle - this.throttle) * alpha;
    }

    this.punchPop = 0;
    if (
      !this.crashed &&
      rawDeltaRate > 2.2 &&
      rawThrottle > cls.hoverThrottle + 0.1
    ) {
      const punchStrength = Math.min(1, (rawDeltaRate - 2.2) / 5.5) * Math.min(1, (rawThrottle - cls.hoverThrottle) * 2.2);
      const gain = cls.punchGain || 0.15;
      this.punchBoost = Math.min(gain, Math.max(this.punchBoost, punchStrength * gain));
      if (punchStrength > 0.25) {
        this.punchPop = punchStrength;
      }
    }
    this.punchBoost = Math.max(0, this.punchBoost * Math.exp(-(cls.punchDecay || 3.6) * dt));

    // 1. Target body angular rates
    const yawCenter = Math.min(this.rateOverrides.yawMax * 0.45, cls.rates.yawCenter);
    const yawRateDeg = applyActualRates(
      control.yaw,
      yawCenter,
      this.rateOverrides.yawMax,
      this.rateOverrides.expo
    );
    const targetYawRad = -yawRateDeg * DEG2RAD;

    if (this.mode === 'acro') {
      const pitchRateDeg = applyActualRates(
        control.pitch,
        this.rateOverrides.pitchRollCenter,
        this.rateOverrides.pitchRollMax,
        this.rateOverrides.expo
      );
      const rollRateDeg = applyActualRates(
        control.roll,
        this.rateOverrides.pitchRollCenter,
        this.rateOverrides.pitchRollMax,
        this.rateOverrides.expo
      );
      this._targetRates.set(-pitchRateDeg * DEG2RAD, targetYawRad, -rollRateDeg * DEG2RAD);
    } else {
      this._fwd.set(0, 0, -1).applyQuaternion(this.quaternion);
      let heading = Math.atan2(-this._fwd.x, -this._fwd.z);
      if (!Number.isFinite(heading)) heading = 0;

      const maxTiltRad = cls.angle.maxTiltDeg * DEG2RAD;
      const angleExpo = cls.angle.expo;
      const shapeStick = (v) => v * (1 - angleExpo) + v * v * v * angleExpo;

      const targetPitchRad = -shapeStick(control.pitch) * maxTiltRad;
      const targetRollRad = -shapeStick(control.roll) * maxTiltRad;

      this._qYaw.setFromAxisAngle(this._axisY, heading);
      this._qPitch.setFromAxisAngle(this._axisX, targetPitchRad);
      this._qRoll.setFromAxisAngle(this._axisZ, targetRollRad);

      this._qTarget.copy(this._qYaw).multiply(this._qPitch).multiply(this._qRoll);
      this._qError.copy(this.quaternion).invert().multiply(this._qTarget);

      if (this._qError.w < 0) {
        this._qError.set(-this._qError.x, -this._qError.y, -this._qError.z, -this._qError.w);
      }

      const sinHalf = Math.hypot(this._qError.x, this._qError.y, this._qError.z);
      const angle = 2 * Math.atan2(sinHalf, Math.max(-1, Math.min(1, this._qError.w)));

      let errPitch = 0;
      let errRoll = 0;
      if (sinHalf > 1e-5) {
        errPitch = (this._qError.x / sinHalf) * angle;
        errRoll = (this._qError.z / sinHalf) * angle;
      }

      const maxCorr = cls.angle.maxCorrectionDegPerSec * DEG2RAD;
      const kp = cls.angle.levelKp;
      const cmdPitch = Math.max(-maxCorr, Math.min(maxCorr, errPitch * kp));
      const cmdRoll = Math.max(-maxCorr, Math.min(maxCorr, errRoll * kp));
      this._targetRates.set(cmdPitch, targetYawRad, cmdRoll);
    }

    // 2. Angular dynamics + descent/turn propwash + near-structure turbulence
    const authority = this.crashed ? 0 : this.tumbleTimer > 0 ? 0.18 : 1.0;
    const hoverGate = cls.hoverThrottle * 0.94;
    const groundYawAtten = this.grounded && this.throttle < hoverGate ? 0.15 : 1.0;
    const lagRateBonus = this.motorLag === 'realistic' ? 0.008 : this.motorLag === 'subtle' ? 0.004 : 0;

    if (authority > 0) {
      const blend = 1 - Math.exp((-dt * authority) / (cls.rateResponseTau + lagRateBonus));
      this.angularVelocity.x +=
        (this._targetRates.x * groundYawAtten - this.angularVelocity.x) * blend;
      this.angularVelocity.y +=
        (this._targetRates.y * groundYawAtten - this.angularVelocity.y) * blend;
      this.angularVelocity.z +=
        (this._targetRates.z * groundYawAtten - this.angularVelocity.z) * blend;
    }

    // Measure proximity to walls/structures/ground for aerodynamic turbulence, ground effect, & trick risk bonus (zero allocs)
    const speedMag = this.velocity.length();
    const angMag = this.angularVelocity.length();
    let nearStruct = 0;
    let nearestDist = 99;
    let groundClearance = Math.max(0, this.position.y - this.bounds.minY);
    if (!this.grounded && !this.crashed) {
      const probeR = 1.65;
      const riskProbeR = 4.0;
      const riskProbeRSq = riskProbeR * riskProbeR;
      const px = this.position.x;
      const py = this.position.y;
      const pz = this.position.z;
      for (let i = 0; i < this.colliders.length; i += 1) {
        const box = this.colliders[i];
        const cx = Math.max(box.minX, Math.min(px, box.maxX));
        const cy = Math.max(box.minY, Math.min(py, box.maxY));
        const cz = Math.max(box.minZ, Math.min(pz, box.maxZ));
        const dx = px - cx;
        const dy = py - cy;
        const dz = pz - cz;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < riskProbeRSq) {
          const d = Math.sqrt(dSq);
          if (d < nearestDist) nearestDist = d;
          if (d < probeR) {
            const f = 1 - d / probeR;
            if (f > nearStruct) nearStruct = f;
            if (py >= box.maxY && dy < groundClearance) groundClearance = dy;
          }
        }
      }
      for (let i = 0; i < this.dynamicColliders.length; i += 1) {
        const box = this.dynamicColliders[i];
        if (box.maxX <= box.minX) continue;
        const cx = Math.max(box.minX, Math.min(px, box.maxX));
        const cy = Math.max(box.minY, Math.min(py, box.maxY));
        const cz = Math.max(box.minZ, Math.min(pz, box.maxZ));
        const dx = px - cx;
        const dy = py - cy;
        const dz = pz - cz;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < riskProbeRSq) {
          const d = Math.sqrt(dSq);
          if (d < nearestDist) nearestDist = d;
        }
      }
      // Also account for proximity to ceiling/walls on enclosed maps
      const wallDist = Math.min(
        px - this.bounds.minX,
        this.bounds.maxX - px,
        pz - this.bounds.minZ,
        this.bounds.maxZ - pz,
        this.bounds.maxY - py
      );
      if (wallDist < nearestDist) nearestDist = Math.max(0, wallDist);
      if (wallDist < probeR) {
        nearStruct = Math.max(nearStruct, 1 - Math.max(0, wallDist) / probeR);
      }
    }
    this.nearStructureFactor = nearStruct;
    this.nearestStructureDist = nearestDist;

    let washTotal = 0;
    if (!this.grounded && !this.crashed && this.throttle > 0.14) {
      // Descent into own rotor wake
      if (this.velocity.y < -1.8) {
        washTotal += Math.min(1, (-this.velocity.y - 1.8) * 0.24);
      }
      // Sharp high-G cornering propwash
      if (speedMag > 5.5 && angMag > 2.4) {
        washTotal += Math.min(0.65, ((speedMag - 5.5) * 0.06) * ((angMag - 2.4) * 0.18));
      }
      // Near-structure aerodynamic vortex wash & turbulence when carving close to walls/columns
      if (nearStruct > 0.05 && speedMag > 2.2) {
        washTotal += nearStruct * Math.min(0.85, (speedMag - 2.2) * 0.11);
      }
      washTotal = Math.min(1.25, washTotal) * cls.propwashStrength;
      if (washTotal > 0.01) {
        this.angularVelocity.x += Math.sin(this.simTime * 37 + this.position.z) * washTotal * dt * 8.4;
        this.angularVelocity.z += Math.cos(this.simTime * 43 + this.position.x) * washTotal * dt * 8.4;
      }
    }
    this.propwashIntensity = Math.min(1, washTotal);

    const angDamp =
      this.tumbleTimer > 0 || this.crashed
        ? cls.tumbleAngularDamping
        : cls.angularDamping * 0.25;
    this.angularVelocity.multiplyScalar(Math.exp(-angDamp * dt));

    // Update zero-allocation Betaflight gyro & simulated PID telemetry readout (deg/s)
    const spRol = -this._targetRates.z * groundYawAtten * RAD2DEG;
    const spPit = -this._targetRates.x * groundYawAtten * RAD2DEG;
    const spYaw = -this._targetRates.y * groundYawAtten * RAD2DEG;
    const gyRol = -this.angularVelocity.z * RAD2DEG;
    const gyPit = -this.angularVelocity.x * RAD2DEG;
    const gyYaw = -this.angularVelocity.y * RAD2DEG;

    this.setpointRollDeg = spRol;
    this.setpointPitchDeg = spPit;
    this.setpointYawDeg = spYaw;
    this.gyroRollDeg = gyRol;
    this.gyroPitchDeg = gyPit;
    this.gyroYawDeg = gyYaw;

    const eRol = spRol - gyRol;
    const ePit = spPit - gyPit;
    const eYaw = spYaw - gyYaw;
    this.pidErrorRoll = eRol;
    this.pidErrorPitch = ePit;
    this.pidErrorYaw = eYaw;

    // Simulated Betaflight-style PID loop terms (kp/ki/kd scaled to readable [-500..+500] range)
    const iDecay = this.grounded || this.crashed ? 0.85 : Math.exp(-2.8 * dt);
    const invDt = 1 / Math.max(1e-4, dt);
    const dAlpha = Math.min(1, dt * 28);

    this.pidPRoll = eRol * 0.58;
    this.pidPPitch = ePit * 0.62;
    this.pidPYaw = eYaw * 0.52;

    this.pidIRoll = Math.max(-220, Math.min(220, this.pidIRoll * iDecay + eRol * 1.45 * dt));
    this.pidIPitch = Math.max(-220, Math.min(220, this.pidIPitch * iDecay + ePit * 1.55 * dt));
    this.pidIYaw = Math.max(-220, Math.min(220, this.pidIYaw * iDecay + eYaw * 1.25 * dt));

    const rawDRol = -(gyRol - this._prevGyroRollDeg) * invDt * 0.018;
    const rawDPit = -(gyPit - this._prevGyroPitchDeg) * invDt * 0.02;
    const rawDYaw = -(gyYaw - this._prevGyroYawDeg) * invDt * 0.008;
    this.pidDRoll += (rawDRol - this.pidDRoll) * dAlpha;
    this.pidDPitch += (rawDPit - this.pidDPitch) * dAlpha;
    this.pidDYaw += (rawDYaw - this.pidDYaw) * dAlpha;

    this._prevGyroRollDeg = gyRol;
    this._prevGyroPitchDeg = gyPit;
    this._prevGyroYawDeg = gyYaw;

    const omegaMag = this.angularVelocity.length();
    if (omegaMag > 1e-6) {
      this._axis.copy(this.angularVelocity).divideScalar(omegaMag);
      this._qDelta.setFromAxisAngle(this._axis, omegaMag * dt);
      this.quaternion.multiply(this._qDelta).normalize();
    }

    // 3. Linear forces: thrust (with class punch & subtle ground effect), gravity, wind-relative drag
    this._up.set(0, 1, 0).applyQuaternion(this.quaternion);
    const groundZone = Math.max(0.65, cls.radius * 4.5);
    const groundEffect =
      !this.crashed && groundClearance < groundZone && this.throttle > 0.1
        ? 1 + (1 - groundClearance / groundZone) * 0.09
        : 1.0;
    const thrustAccel =
      throttleToG(this.throttle, cls) * (1 + this.punchBoost) * groundEffect * PHYSICS.gravity;

    this._windVec.set(0, 0, 0);
    this.currentWindStrength = 0;
    if (this.graphicsTier === 'full' && this.windEnabled && this.wind && !this.grounded) {
      const altFactor = Math.min(1.4, 0.42 + Math.max(0, this.position.y) * 0.075);
      const shelter = 1 - nearStruct * 0.45;
      const gust =
        1 +
        Math.sin(this.simTime * this.wind.gustFreq) * 0.55 +
        Math.cos(this.simTime * this.wind.gustFreq * 2.13 + this.position.x * 0.08) * 0.38;
      const turb = (this.wind.turbulence || 0.35) * (0.4 + nearStruct * 0.9);
      const eddyX = Math.sin(this.simTime * 3.1 + this.position.z * 0.24) * turb;
      const eddyY = Math.cos(this.simTime * 2.7 + this.position.x * 0.21) * turb * 0.45;
      const eddyZ = Math.sin(this.simTime * 3.6 + this.position.y * 0.31) * turb;
      this._windVec.set(
        (this.wind.base[0] * gust * altFactor + eddyX) * shelter,
        ((this.wind.base[1] || 0) * gust * altFactor + eddyY) * shelter,
        (this.wind.base[2] * gust * altFactor + eddyZ) * shelter
      );
      this.currentWindStrength = Math.min(1, this._windVec.length() / 5.5);
    }

    this._airVel.subVectors(this.velocity, this._windVec);
    const airSpeed = this._airVel.length();

    if (cls.flightModel === 'vtol' && cls.jet) {
      const targetBlend = this.vtolJetMode ? 1 : 0;
      const stepBlend = 1.8 * dt;
      if (Math.abs(targetBlend - this.vtolBlend) <= stepBlend) {
        this.vtolBlend = targetBlend;
      } else {
        this.vtolBlend += Math.sign(targetBlend - this.vtolBlend) * stepBlend;
      }

      // Quad hover component
      this._quadForce.set(0, -PHYSICS.gravity, 0);
      this._quadForce.addScaledVector(this._up, thrustAccel);
      const dragFactor = cls.linearDrag + cls.quadraticDrag * airSpeed;
      this._quadForce.addScaledVector(this._airVel, -dragFactor);

      // Forward jet component
      const jet = cls.jet;
      this._fwd.set(0, 0, -1).applyQuaternion(this.quaternion);
      this._right.set(1, 0, 0).applyQuaternion(this.quaternion);
      const vFwd = this._airVel.dot(this._fwd);
      const vRight = this._airVel.dot(this._right);
      const vUp = this._airVel.dot(this._up);
      this._jetForce.set(0, -PHYSICS.gravity, 0);
      if (!this.crashed) {
        const thrustAccelJet =
          jet.thrustMinAccel + this.throttle * (jet.thrustMaxAccel - jet.thrustMinAccel);
        this._jetForce.addScaledVector(this._fwd, thrustAccelJet);
        if (vFwd < jet.minSpeed) {
          this._jetForce.addScaledVector(this._fwd, (jet.minSpeed - vFwd) * 2.2);
        }
        const liftAccel = Math.min(PHYSICS.gravity * 1.15, Math.max(0, vFwd) * jet.liftPerSpeed);
        this._jetForce.addScaledVector(this._up, liftAccel);
        this._jetForce.addScaledVector(this._right, -vRight * jet.lateralDamp);
        this._jetForce.addScaledVector(this._up, -vUp * jet.verticalDamp);
      }
      const fwdDrag = (0.12 + 0.008 * Math.abs(vFwd)) * vFwd;
      this._jetForce.addScaledVector(this._fwd, -fwdDrag);

      this._force.copy(this._quadForce).lerp(this._jetForce, this.vtolBlend);
    } else if (cls.flightModel === 'jet' && cls.jet) {
      const jet = cls.jet;
      this._fwd.set(0, 0, -1).applyQuaternion(this.quaternion);
      this._right.set(1, 0, 0).applyQuaternion(this.quaternion);

      const vFwd = this._airVel.dot(this._fwd);
      const vRight = this._airVel.dot(this._right);
      const vUp = this._airVel.dot(this._up);

      this._force.set(0, -PHYSICS.gravity, 0);
      if (!this.crashed) {
        const thrustAccelJet =
          jet.thrustMinAccel + this.throttle * (jet.thrustMaxAccel - jet.thrustMinAccel);
        this._force.addScaledVector(this._fwd, thrustAccelJet);

        if (vFwd < jet.minSpeed) {
          this._force.addScaledVector(this._fwd, (jet.minSpeed - vFwd) * 2.2);
        }

        // Aerodynamic wing lift + lateral/vertical keel stabilization
        const liftAccel = Math.min(PHYSICS.gravity * 1.15, Math.max(0, vFwd) * jet.liftPerSpeed);
        this._force.addScaledVector(this._up, liftAccel);
        this._force.addScaledVector(this._right, -vRight * jet.lateralDamp);
        this._force.addScaledVector(this._up, -vUp * jet.verticalDamp);
      }

      const fwdDrag = (cls.linearDrag + cls.quadraticDrag * Math.abs(vFwd)) * vFwd;
      this._force.addScaledVector(this._fwd, -fwdDrag);
    } else {
      this._force.set(0, -PHYSICS.gravity, 0);
      this._force.addScaledVector(this._up, thrustAccel);

      // Subtle lateral buffeting near structures at high speed
      if (nearStruct > 0.12 && speedMag > 3.0) {
        const buff = nearStruct * Math.min(1.2, speedMag * 0.08) * cls.propwashStrength;
        this._force.x += Math.sin(this.simTime * 19.3 + this.position.y * 2.1) * buff;
        this._force.z += Math.cos(this.simTime * 21.7 + this.position.x * 2.1) * buff;
      }

      const dragFactor = cls.linearDrag + cls.quadraticDrag * airSpeed;
      this._force.addScaledVector(this._airVel, -dragFactor);
    }

    this.velocity.addScaledVector(this._force, dt);
    this.position.addScaledVector(this.velocity, dt);

    // 4. Resolve collisions against bounds, static solids, and dynamic movers
    this.grounded = false;
    this._resolveBoundsCollisions();
    this._resolveObstacleList(this.colliders);
    if (this.dynamicColliders.length > 0) {
      this._resolveObstacleList(this.dynamicColliders);
    }

    // Upside-down ground stall triggers crash
    if (this.grounded && !this.crashed) {
      this._up.set(0, 1, 0).applyQuaternion(this.quaternion);
      if (this._up.y < 0.25 && this.velocity.length() < 1.2) {
        this._triggerCrash();
      }
    }

    this._updateBattery(dt);
    this._updateDistance();

    return {
      didAutoReset: false,
      respawnedAtGate: false,
      impactStrength: this._stepImpact,
      crashedNow: this._stepCrashedNow,
      punchPop: this.punchPop,
    };
  }

  _triggerCrash() {
    if (this.crashed) return;
    this.crashed = true;
    this._stepCrashedNow = true;
    this.autoResetTimer = PHYSICS.collision.autoResetDelay;
  }

  _applyBounce(normal, isFloor, isOuterBound = false) {
    const vn = this.velocity.dot(normal);
    if (vn >= 0) return;

    const impactSpeed = -vn;
    const col = PHYSICS.collision;
    const cls = this.droneClass;

    this._vTan.copy(this.velocity).addScaledVector(normal, -vn);
    this._vTan.multiplyScalar(col.tangentialFriction);

    const bounceSpeed = impactSpeed > 0.35 ? impactSpeed * col.restitution : 0;
    this.velocity.copy(this._vTan).addScaledVector(normal, bounceSpeed);

    if (impactSpeed > 0.45) {
      const strength = Math.min(1, impactSpeed / 4.8);
      this.lastImpactStrength = Math.max(this.lastImpactStrength, strength);
      this._stepImpact = Math.max(this._stepImpact, strength);
    }

    if (isOuterBound && (cls.flightModel === 'jet' || (cls.flightModel === 'vtol' && this.vtolBlend > 0.5))) {
      return;
    }

    if (impactSpeed > cls.tumbleSpeedThreshold) {
      const strength = (impactSpeed - cls.tumbleSpeedThreshold) * col.tumbleImpulseScale;
      this._impactImpulse.crossVectors(normal, this._vTan);
      if (this._impactImpulse.lengthSq() < 1e-4) {
        this._impactImpulse.set(normal.z + 0.6, 0.35, -normal.x + 0.4);
      }
      this._impactImpulse.normalize().multiplyScalar(strength);
      this.angularVelocity.add(this._impactImpulse);
      this.tumbleTimer = Math.max(this.tumbleTimer, col.tumbleDuration);
    }

    if (isFloor && impactSpeed > cls.crashFloorSpeed) {
      this._triggerCrash();
    } else if (!isFloor && impactSpeed > cls.crashFloorSpeed * 1.45) {
      this._triggerCrash();
    }
  }

  _resolveBoundsCollisions() {
    const r = this.droneClass.radius;
    const b = this.bounds;
    const settleThr = this.droneClass.hoverThrottle * 0.98;

    if (this.position.y < b.minY + r) {
      this.position.y = b.minY + r;
      this.grounded = true;
      this._normal.set(0, 1, 0);
      this._applyBounce(this._normal, true, false);
      if (this.velocity.y < 0.05 && this.throttle < settleThr) {
        this.velocity.x *= 0.86;
        this.velocity.z *= 0.86;
      }
    }

    if (this.position.y > b.maxY - r) {
      this.position.y = b.maxY - r;
      this._normal.set(0, -1, 0);
      this._applyBounce(this._normal, false, true);
    }

    if (this.position.x < b.minX + r) {
      this.position.x = b.minX + r;
      this._normal.set(1, 0, 0);
      this._applyBounce(this._normal, false, true);
    } else if (this.position.x > b.maxX - r) {
      this.position.x = b.maxX - r;
      this._normal.set(-1, 0, 0);
      this._applyBounce(this._normal, false, true);
    }

    if (this.position.z < b.minZ + r) {
      this.position.z = b.minZ + r;
      this._normal.set(0, 0, 1);
      this._applyBounce(this._normal, false, true);
    } else if (this.position.z > b.maxZ - r) {
      this.position.z = b.maxZ - r;
      this._normal.set(0, 0, -1);
      this._applyBounce(this._normal, false, true);
    }
  }

  _resolveObstacleList(list) {
    const r = this.droneClass.radius;
    const rSq = r * r;
    const settleThr = this.droneClass.hoverThrottle * 0.98;

    for (let i = 0; i < list.length; i += 1) {
      const box = list[i];
      if (box.maxX <= box.minX) continue;

      this._closest.set(
        Math.max(box.minX, Math.min(this.position.x, box.maxX)),
        Math.max(box.minY, Math.min(this.position.y, box.maxY)),
        Math.max(box.minZ, Math.min(this.position.z, box.maxZ))
      );

      this._delta.subVectors(this.position, this._closest);
      const distSq = this._delta.lengthSq();
      if (distSq >= rSq) continue;

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        this._normal.copy(this._delta).divideScalar(dist);
        this.position.addScaledVector(this._normal, r - dist);
      } else {
        const penLeft = this.position.x - box.minX;
        const penRight = box.maxX - this.position.x;
        const penBottom = this.position.y - box.minY;
        const penTop = box.maxY - this.position.y;
        const penBack = this.position.z - box.minZ;
        const penFront = box.maxZ - this.position.z;

        const minPen = Math.min(penLeft, penRight, penBottom, penTop, penBack, penFront);
        if (minPen === penTop) {
          this.position.y = box.maxY + r;
          this._normal.set(0, 1, 0);
        } else if (minPen === penBottom) {
          this.position.y = box.minY - r;
          this._normal.set(0, -1, 0);
        } else if (minPen === penLeft) {
          this.position.x = box.minX - r;
          this._normal.set(-1, 0, 0);
        } else if (minPen === penRight) {
          this.position.x = box.maxX + r;
          this._normal.set(1, 0, 0);
        } else if (minPen === penBack) {
          this.position.z = box.minZ - r;
          this._normal.set(0, 0, -1);
        } else {
          this.position.z = box.maxZ + r;
          this._normal.set(0, 0, 1);
        }
      }

      const isTopSurface = this._normal.y > 0.7;
      if (isTopSurface) {
        this.grounded = true;
        if (this.velocity.y < 0.05 && this.throttle < settleThr) {
          this.velocity.x *= 0.86;
          this.velocity.z *= 0.86;
        }
      }
      this._applyBounce(this._normal, isTopSurface);
    }
  }
}
