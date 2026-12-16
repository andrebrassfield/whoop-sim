// Camera rig supporting 3 views:
//   1. FPV: rigidly mounted on drone nose with 25 deg uptilt, 120 deg FOV,
//           and subtle throttle-linked motor buzz camera shake.
//   2. Chase: smooth third-person follow camera for learning gate layout.
//   3. Orbit: free Three.js OrbitControls overview of the room and course.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CAMERA } from './config.js';

const DEG2RAD = Math.PI / 180;
const MODES = ['fpv', 'chase', 'orbit'];

export class CameraRig {
  constructor(domElement) {
    this.modeIndex = 0; // Start immediately in FPV
    this.camera = new THREE.PerspectiveCamera(
      CAMERA.fpvFov,
      window.innerWidth / window.innerHeight,
      0.03,
      60
    );

    this.orbitControls = new OrbitControls(this.camera, domElement);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.maxDistance = 18;
    this.orbitControls.minDistance = 1.2;
    this.orbitControls.enabled = false;

    this.shakePhase = 0;
    this._fpvOffset = new THREE.Vector3(
      CAMERA.fpvOffset.x,
      CAMERA.fpvOffset.y,
      CAMERA.fpvOffset.z
    );
    this._uptiltQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      CAMERA.fpvUptiltDeg * DEG2RAD
    );
    this._buzzQuat = new THREE.Quaternion();
    this._buzzEuler = new THREE.Euler();
    this._rotatedOffset = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._desiredPos = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();
    this._chasePos = new THREE.Vector3();
    this._chaseInitialized = false;
  }

  get mode() {
    return MODES[this.modeIndex];
  }

  cycleMode(dronePos) {
    this.modeIndex = (this.modeIndex + 1) % MODES.length;
    const m = this.mode;

    if (m === 'fpv') {
      this.orbitControls.enabled = false;
      this.camera.fov = CAMERA.fpvFov;
      this.camera.updateProjectionMatrix();
    } else if (m === 'chase') {
      this.orbitControls.enabled = false;
      this.camera.fov = CAMERA.chaseFov;
      this.camera.updateProjectionMatrix();
      this._chaseInitialized = false;
    } else {
      this.camera.fov = CAMERA.orbitFov;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(
        CAMERA.orbitDefaultPos.x,
        CAMERA.orbitDefaultPos.y,
        CAMERA.orbitDefaultPos.z
      );
      this.orbitControls.target.set(
        dronePos ? dronePos.x * 0.35 : CAMERA.orbitDefaultTarget.x,
        CAMERA.orbitDefaultTarget.y,
        dronePos ? dronePos.z * 0.35 : CAMERA.orbitDefaultTarget.z
      );
      this.orbitControls.enabled = true;
      this.orbitControls.update();
    }

    return m;
  }

  resize(width, height) {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  update(dt, physics, whoopMeshGroup) {
    const m = this.mode;
    whoopMeshGroup.visible = m !== 'fpv';

    if (m === 'fpv') {
      this.shakePhase += dt * (42 + physics.throttle * 78);

      // Subtle high-frequency motor buzz scaled by throttle + brief impact jolt
      const buzzLevel = Math.max(0, physics.throttle - 0.08) + physics.lastImpactStrength * 1.4;
      const ampP = CAMERA.fpvBuzzAmpPos * buzzLevel;
      const ampR = CAMERA.fpvBuzzAmpRot * buzzLevel;

      const sx = Math.sin(this.shakePhase * 1.7) * ampP;
      const sy = Math.cos(this.shakePhase * 2.3) * ampP;
      const rx = Math.sin(this.shakePhase * 2.9) * ampR;
      const ry = Math.cos(this.shakePhase * 1.9) * ampR * 0.6;
      const rz = Math.sin(this.shakePhase * 3.1) * ampR;

      this._rotatedOffset.copy(this._fpvOffset);
      this._rotatedOffset.x += sx;
      this._rotatedOffset.y += sy;
      this._rotatedOffset.applyQuaternion(physics.quaternion);

      this.camera.position.copy(physics.position).add(this._rotatedOffset);
      this._buzzEuler.set(rx, ry, rz);
      this._buzzQuat.setFromEuler(this._buzzEuler);
      this.camera.quaternion
        .copy(physics.quaternion)
        .multiply(this._uptiltQuat)
        .multiply(this._buzzQuat);
    } else if (m === 'chase') {
      // Follow smoothly behind horizontal heading
      this._fwd.set(0, 0, -1).applyQuaternion(physics.quaternion);
      this._fwd.y = 0;
      if (this._fwd.lengthSq() < 1e-4) {
        this._fwd.set(0, 0, -1);
      } else {
        this._fwd.normalize();
      }

      this._desiredPos
        .copy(physics.position)
        .addScaledVector(this._fwd, -CAMERA.chaseDistance);
      this._desiredPos.y = Math.min(3.32, Math.max(0.28, physics.position.y + CAMERA.chaseHeight));
      // Keep chase camera inside room bounds
      this._desiredPos.x = Math.max(-5.7, Math.min(5.7, this._desiredPos.x));
      this._desiredPos.z = Math.max(-3.7, Math.min(3.7, this._desiredPos.z));

      if (!this._chaseInitialized) {
        this._chasePos.copy(this._desiredPos);
        this._chaseInitialized = true;
      } else {
        const alpha = 1 - Math.exp(-CAMERA.chaseLerp * dt);
        this._chasePos.lerp(this._desiredPos, alpha);
      }

      this.camera.position.copy(this._chasePos);
      this._lookTarget.copy(physics.position).addScaledVector(this._fwd, 0.55);
      this.camera.lookAt(this._lookTarget);
    } else {
      this.orbitControls.update();
    }
  }
}
