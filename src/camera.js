// Camera rig supporting 3 views (FPV, Chase, Orbit) with dynamic FOV, camera tilt,
// per-class buzz/offset, and dynamic map bounds clamping.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CAMERA, getDroneClass } from './config.js';

const DEG2RAD = Math.PI / 180;
const MODES = ['fpv', 'chase', 'orbit'];

export class CameraRig {
  constructor(domElement) {
    this.modeIndex = 0; // Start immediately in FPV
    this.fpvFov = CAMERA.fpvFov;
    this.fpvUptiltDeg = CAMERA.fpvUptiltDeg;
    this.buzzAmpPos = CAMERA.fpvBuzzAmpPos;
    this.buzzAmpRot = CAMERA.fpvBuzzAmpRot;
    this.chaseDistance = CAMERA.chaseDistance;
    this.chaseHeight = CAMERA.chaseHeight;

    this.bounds = { minX: -18, maxX: 18, minY: 0, maxY: 12, minZ: -13, maxZ: 13 };
    this.orbitDefaultPos = { x: 0, y: 15, z: 19 };
    this.orbitDefaultTarget = { x: 0, y: 2, z: 0 };

    this.camera = new THREE.PerspectiveCamera(
      this.fpvFov,
      window.innerWidth / window.innerHeight,
      0.03,
      240
    );

    this.orbitControls = new OrbitControls(this.camera, domElement);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.maxDistance = 75;
    this.orbitControls.minDistance = 1.5;
    this.orbitControls.enabled = false;

    this.shakePhase = 0;
    this._fpvOffset = new THREE.Vector3(
      CAMERA.fpvOffset.x,
      CAMERA.fpvOffset.y,
      CAMERA.fpvOffset.z
    );
    this._uptiltQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      this.fpvUptiltDeg * DEG2RAD
    );
    this._axisX = new THREE.Vector3(1, 0, 0);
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

  setMap(mapDef) {
    this.bounds = mapDef.bounds;
    this.orbitDefaultPos = mapDef.orbitDefaultPos || { x: 0, y: 16, z: 20 };
    this.orbitDefaultTarget = mapDef.orbitDefaultTarget || { x: 0, y: 2, z: 0 };
    this._chaseInitialized = false;

    if (this.mode === 'orbit') {
      this.camera.position.set(
        this.orbitDefaultPos.x,
        this.orbitDefaultPos.y,
        this.orbitDefaultPos.z
      );
      this.orbitControls.target.set(
        this.orbitDefaultTarget.x,
        this.orbitDefaultTarget.y,
        this.orbitDefaultTarget.z
      );
      this.orbitControls.update();
    }
  }

  applySettings(settings) {
    const cls = getDroneClass(settings.droneId);
    this.fpvFov = settings.cameraFov;
    this.fpvUptiltDeg = settings.cameraTilt;
    this.buzzAmpPos = cls.camera.buzzAmpPos;
    this.buzzAmpRot = cls.camera.buzzAmpRot;
    this.chaseDistance = cls.camera.chaseDistance;
    this.chaseHeight = cls.camera.chaseHeight;

    this._fpvOffset.set(cls.camera.fpvOffset.x, cls.camera.fpvOffset.y, cls.camera.fpvOffset.z);
    this._uptiltQuat.setFromAxisAngle(this._axisX, this.fpvUptiltDeg * DEG2RAD);

    if (this.mode === 'fpv') {
      this.camera.fov = this.fpvFov;
      this.camera.updateProjectionMatrix();
    }
  }

  cycleMode(dronePos) {
    this.modeIndex = (this.modeIndex + 1) % MODES.length;
    const m = this.mode;

    if (m === 'fpv') {
      this.orbitControls.enabled = false;
      this.camera.fov = this.fpvFov;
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
        this.orbitDefaultPos.x,
        this.orbitDefaultPos.y,
        this.orbitDefaultPos.z
      );
      this.orbitControls.target.set(
        dronePos ? dronePos.x * 0.35 : this.orbitDefaultTarget.x,
        this.orbitDefaultTarget.y,
        dronePos ? dronePos.z * 0.35 : this.orbitDefaultTarget.z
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

  update(dt, physics, droneMeshGroup) {
    const m = this.mode;
    if (droneMeshGroup) {
      droneMeshGroup.visible = m !== 'fpv';
    }

    if (m === 'fpv') {
      this.shakePhase += dt * (42 + physics.throttle * 78);

      const buzzLevel = Math.max(0, physics.throttle - 0.08) + physics.lastImpactStrength * 1.4;
      const ampP = this.buzzAmpPos * buzzLevel;
      const ampR = this.buzzAmpRot * buzzLevel;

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
      this._fwd.set(0, 0, -1).applyQuaternion(physics.quaternion);
      this._fwd.y = 0;
      if (this._fwd.lengthSq() < 1e-4) {
        this._fwd.set(0, 0, -1);
      } else {
        this._fwd.normalize();
      }

      const b = this.bounds;
      this._desiredPos
        .copy(physics.position)
        .addScaledVector(this._fwd, -this.chaseDistance);
      this._desiredPos.y = Math.min(
        b.maxY - 0.3,
        Math.max(b.minY + 0.32, physics.position.y + this.chaseHeight)
      );
      this._desiredPos.x = Math.max(b.minX + 0.4, Math.min(b.maxX - 0.4, this._desiredPos.x));
      this._desiredPos.z = Math.max(b.minZ + 0.4, Math.min(b.maxZ - 0.4, this._desiredPos.z));

      if (!this._chaseInitialized) {
        this._chasePos.copy(this._desiredPos);
        this._chaseInitialized = true;
      } else {
        const alpha = 1 - Math.exp(-CAMERA.chaseLerp * dt);
        this._chasePos.lerp(this._desiredPos, alpha);
      }

      this.camera.position.copy(this._chasePos);
      this._lookTarget.copy(physics.position).addScaledVector(this._fwd, 0.7);
      this.camera.lookAt(this._lookTarget);
    } else {
      this.orbitControls.update();
    }
  }
}
