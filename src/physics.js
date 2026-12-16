// Fixed-timestep tinywhoop flight physics, Betaflight Actual Rates, Angle mode,
// quadratic drag, and AABB collision + tumble response.

import * as THREE from 'three';
import { LAUNCH_PAD, PHYSICS, ROOM } from './config.js';

const DEG2RAD = Math.PI / 180;

/**
 * Betaflight Actual Rates curve.
 * Guarantees exact 0 at stick center and exact +/- maxRate at +/- 1.0 deflection.
 */
export function applyActualRates(stick, centerRateDeg, maxRateDeg, expo) {
  const x = Math.max(-1, Math.min(1, stick));
  const absX = Math.abs(x);
  if (absX === 0) return 0;
  const expof = absX * (Math.pow(absX, 5) * expo + absX * (1 - expo));
  const stickMovement = Math.max(0, maxRateDeg - centerRateDeg);
  return Math.sign(x) * (centerRateDeg * absX + stickMovement * expof);
}

/**
 * Smooth quadratic throttle-to-thrust-ratio curve (in multiples of g).
 * 0.00 -> 0.00 g, 0.50 -> 0.866 g, 0.55 -> 1.00 g (hover), 1.00 -> 2.60 g.
 */
export function throttleToG(throttle) {
  const t = Math.max(0, Math.min(1, throttle));
  return PHYSICS.thrustLinear * t + PHYSICS.thrustQuadratic * t * t;
}

export class DronePhysics {
  constructor(colliders) {
    this.colliders = colliders;
    this.mode = 'angle'; // 'angle' (default for beginner) or 'acro'

    this.position = new THREE.Vector3();
    this.prevPosition = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.angularVelocity = new THREE.Vector3(); // body-frame rad/s

    this.throttle = 0;
    this.grounded = true;
    this.tumbleTimer = 0;
    this.crashed = false;
    this.autoResetTimer = 0;
    this.lastImpactStrength = 0;

    // Reusable scratch objects (zero per-step allocations)
    this._up = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._force = new THREE.Vector3();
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

  toggleMode() {
    this.mode = this.mode === 'angle' ? 'acro' : 'angle';
    return this.mode;
  }

  resetToPad() {
    this.position.set(LAUNCH_PAD.x, LAUNCH_PAD.y, LAUNCH_PAD.z);
    this.prevPosition.copy(this.position);
    this.velocity.set(0, 0, 0);
    this.quaternion.setFromAxisAngle(this._axisY, LAUNCH_PAD.yaw);
    this.angularVelocity.set(0, 0, 0);
    this.throttle = 0;
    this.grounded = true;
    this.tumbleTimer = 0;
    this.crashed = false;
    this.autoResetTimer = 0;
    this.lastImpactStrength = 0;
  }

  step(dt, control) {
    this.prevPosition.copy(this.position);
    this.lastImpactStrength = Math.max(0, this.lastImpactStrength - dt * 4.0);

    // Handle auto-reset countdown after a hard crash / inverted tumble
    if (this.crashed) {
      this.autoResetTimer -= dt;
      if (this.autoResetTimer <= 0) {
        this.resetToPad();
        return { didAutoReset: true };
      }
    }

    if (this.tumbleTimer > 0) {
      this.tumbleTimer = Math.max(0, this.tumbleTimer - dt);
    }

    this.throttle = this.crashed ? 0 : control.throttle;

    // 1. Compute target body angular velocity (rad/s)
    // Axis conventions (Three.js right-handed Y-up, forward = -Z):
    //   Pitch forward (+1) -> negative rotation around local +X
    //   Roll right (+1)    -> negative rotation around local +Z
    //   Yaw right (+1)     -> negative rotation around local +Y
    const yawRateDeg = applyActualRates(
      control.yaw,
      PHYSICS.rates.yawCenter,
      PHYSICS.rates.yawMax,
      PHYSICS.rates.yawExpo
    );
    const targetYawRad = -yawRateDeg * DEG2RAD;

    if (this.mode === 'acro') {
      const pitchRateDeg = applyActualRates(
        control.pitch,
        PHYSICS.rates.pitchRollCenter,
        PHYSICS.rates.pitchRollMax,
        PHYSICS.rates.pitchRollExpo
      );
      const rollRateDeg = applyActualRates(
        control.roll,
        PHYSICS.rates.pitchRollCenter,
        PHYSICS.rates.pitchRollMax,
        PHYSICS.rates.pitchRollExpo
      );
      this._targetRates.set(-pitchRateDeg * DEG2RAD, targetYawRad, -rollRateDeg * DEG2RAD);
    } else {
      // Angle mode: extract horizontal heading, build tilted target orientation
      this._fwd.set(0, 0, -1).applyQuaternion(this.quaternion);
      let heading = Math.atan2(-this._fwd.x, -this._fwd.z);
      if (!Number.isFinite(heading)) heading = 0;

      const maxTiltRad = PHYSICS.angle.maxTiltDeg * DEG2RAD;
      const angleExpo = PHYSICS.angle.expo;
      const shapeStick = (v) => v * (1 - angleExpo) + v * v * v * angleExpo;

      const targetPitchRad = -shapeStick(control.pitch) * maxTiltRad;
      const targetRollRad = -shapeStick(control.roll) * maxTiltRad;

      this._qYaw.setFromAxisAngle(this._axisY, heading);
      this._qPitch.setFromAxisAngle(this._axisX, targetPitchRad);
      this._qRoll.setFromAxisAngle(this._axisZ, targetRollRad);

      this._qTarget.copy(this._qYaw).multiply(this._qPitch).multiply(this._qRoll);
      this._qError.copy(this.quaternion).invert().multiply(this._qTarget);

      // Ensure shortest-arc rotation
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

      const maxCorr = PHYSICS.angle.maxCorrectionDegPerSec * DEG2RAD;
      const kp = PHYSICS.angle.levelKp;
      const cmdPitch = Math.max(-maxCorr, Math.min(maxCorr, errPitch * kp));
      const cmdRoll = Math.max(-maxCorr, Math.min(maxCorr, errRoll * kp));
      this._targetRates.set(cmdPitch, targetYawRad, cmdRoll);
    }

    // 2. Blend angular velocity toward target rates (reduced authority while tumbling or crashed)
    const authority = this.crashed ? 0 : (this.tumbleTimer > 0 ? 0.18 : 1.0);
    const groundYawAtten = this.grounded && this.throttle < 0.52 ? 0.15 : 1.0;

    if (authority > 0) {
      const blend = 1 - Math.exp((-dt * authority) / PHYSICS.rateResponseTau);
      this.angularVelocity.x += (this._targetRates.x * groundYawAtten - this.angularVelocity.x) * blend;
      this.angularVelocity.y += (this._targetRates.y * groundYawAtten - this.angularVelocity.y) * blend;
      this.angularVelocity.z += (this._targetRates.z * groundYawAtten - this.angularVelocity.z) * blend;
    }

    // Passive angular damping (stronger when tumbling/crashed so quad settles)
    const angDamp = this.tumbleTimer > 0 || this.crashed
      ? PHYSICS.tumbleAngularDamping
      : PHYSICS.angularDamping * 0.25;
    this.angularVelocity.multiplyScalar(Math.exp(-angDamp * dt));

    // Integrate orientation using exact body-frame exponential map
    const omegaMag = this.angularVelocity.length();
    if (omegaMag > 1e-6) {
      this._axis.copy(this.angularVelocity).divideScalar(omegaMag);
      this._qDelta.setFromAxisAngle(this._axis, omegaMag * dt);
      this.quaternion.multiply(this._qDelta).normalize();
    }

    // 3. Linear forces: thrust along local +Y, gravity, linear + quadratic drag
    this._up.set(0, 1, 0).applyQuaternion(this.quaternion);
    const thrustAccel = throttleToG(this.throttle) * PHYSICS.gravity;
    const speed = this.velocity.length();

    this._force.set(0, -PHYSICS.gravity, 0);
    this._force.addScaledVector(this._up, thrustAccel);

    // Aerodynamic drag (accel directly scaled so mass stays clean)
    const dragFactor = PHYSICS.linearDrag + PHYSICS.quadraticDrag * speed;
    this._force.addScaledVector(this.velocity, -dragFactor);

    this.velocity.addScaledVector(this._force, dt);
    this.position.addScaledVector(this.velocity, dt);

    // 4. Resolve collisions against room walls and obstacle AABBs
    this.grounded = false;
    this._resolveRoomCollisions();
    this._resolveObstacleCollisions();

    // Check for upside-down stall on the floor
    if (this.grounded && !this.crashed) {
      this._up.set(0, 1, 0).applyQuaternion(this.quaternion);
      if (this._up.y < 0.25 && this.velocity.length() < 1.2) {
        this._triggerCrash();
      }
    }

    return { didAutoReset: false };
  }

  _triggerCrash() {
    if (this.crashed) return;
    this.crashed = true;
    this.autoResetTimer = PHYSICS.collision.autoResetDelay;
  }

  _applyBounce(normal, isFloor) {
    const vn = this.velocity.dot(normal);
    if (vn >= 0) return;

    const impactSpeed = -vn;
    const col = PHYSICS.collision;

    // Separate tangential and normal velocity
    this._vTan.copy(this.velocity).addScaledVector(normal, -vn);
    this._vTan.multiplyScalar(col.tangentialFriction);

    const bounceSpeed = impactSpeed > 0.35 ? impactSpeed * col.restitution : 0;
    this.velocity.copy(this._vTan).addScaledVector(normal, bounceSpeed);

    if (impactSpeed > 0.4) {
      this.lastImpactStrength = Math.min(1, impactSpeed / 4.0);
    }

    // Hard hit injects a realistic whoop tumble spin
    if (impactSpeed > col.tumbleSpeedThreshold) {
      const strength = (impactSpeed - col.tumbleSpeedThreshold) * col.tumbleImpulseScale;
      // Cross normal with velocity direction for deterministic spin plus slight asymmetry
      this._impactImpulse.crossVectors(normal, this._vTan);
      if (this._impactImpulse.lengthSq() < 1e-4) {
        this._impactImpulse.set(normal.z + 0.6, 0.35, -normal.x + 0.4);
      }
      this._impactImpulse.normalize().multiplyScalar(strength);
      this.angularVelocity.add(this._impactImpulse);
      this.tumbleTimer = Math.max(this.tumbleTimer, col.tumbleDuration);
    }

    // Hitting the floor hard tumbles and starts auto-reset
    if (isFloor && impactSpeed > col.crashFloorSpeed) {
      this._triggerCrash();
    }
  }

  _resolveRoomCollisions() {
    const r = PHYSICS.radius;
    const halfW = ROOM.width * 0.5;
    const halfD = ROOM.depth * 0.5;

    // Floor
    if (this.position.y < r) {
      this.position.y = r;
      this.grounded = true;
      this._normal.set(0, 1, 0);
      this._applyBounce(this._normal, true);
      // Settle cleanly on pad/floor when low throttle and upright
      if (this.velocity.y < 0.05 && this.throttle < 0.54) {
        this.velocity.x *= 0.86;
        this.velocity.z *= 0.86;
      }
    }

    // Ceiling
    if (this.position.y > ROOM.height - r) {
      this.position.y = ROOM.height - r;
      this._normal.set(0, -1, 0);
      this._applyBounce(this._normal, false);
    }

    // West / East walls
    if (this.position.x < -halfW + r) {
      this.position.x = -halfW + r;
      this._normal.set(1, 0, 0);
      this._applyBounce(this._normal, false);
    } else if (this.position.x > halfW - r) {
      this.position.x = halfW - r;
      this._normal.set(-1, 0, 0);
      this._applyBounce(this._normal, false);
    }

    // North / South walls
    if (this.position.z < -halfD + r) {
      this.position.z = -halfD + r;
      this._normal.set(0, 0, 1);
      this._applyBounce(this._normal, false);
    } else if (this.position.z > halfD - r) {
      this.position.z = halfD - r;
      this._normal.set(0, 0, -1);
      this._applyBounce(this._normal, false);
    }
  }

  _resolveObstacleCollisions() {
    const r = PHYSICS.radius;
    const rSq = r * r;

    for (let i = 0; i < this.colliders.length; i += 1) {
      const box = this.colliders[i];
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
        // Sphere center penetrated inside AABB: push out along shallowest axis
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
      if (isTopSurface) this.grounded = true;
      this._applyBounce(this._normal, isTopSurface);
    }
  }
}
