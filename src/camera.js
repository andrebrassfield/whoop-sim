// Camera rig for Whoop Sim v3:
// Supports FPV (live FOV/tilt/motor buzz/crash screen shake), Chase, Orbit,
// cinematic Menu Idle Orbit behind Pause/Settings, Replay camera override,
// and free-fly Photo Mode camera (WASD/QE + drag look + scroll FOV).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CAMERA, getDroneClass } from './config.js';

const DEG2RAD = Math.PI / 180;
const MODES = ['fpv', 'chase', 'orbit'];

export class CameraRig {
  constructor(domElement) {
    this.domElement = domElement;
    this.modeIndex = 0; // Start immediately in FPV
    this.fpvFov = CAMERA.fpvFov;
    this.fpvUptiltDeg = CAMERA.fpvUptiltDeg;
    this.buzzAmpPos = CAMERA.fpvBuzzAmpPos;
    this.buzzAmpRot = CAMERA.fpvBuzzAmpRot;
    this.chaseDistance = CAMERA.chaseDistance;
    this.chaseHeight = CAMERA.chaseHeight;

    this.bounds = { minX: -28, maxX: 28, minY: 0, maxY: 16, minZ: -20, maxZ: 20 };
    this.orbitDefaultPos = { x: 0, y: 20, z: 30 };
    this.orbitDefaultTarget = { x: 0, y: 3.5, z: 0 };

    this.camera = new THREE.PerspectiveCamera(
      this.fpvFov,
      window.innerWidth / window.innerHeight,
      0.03,
      750
    );

    this.orbitControls = new OrbitControls(this.camera, domElement);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.maxDistance = 110;
    this.orbitControls.minDistance = 1.5;
    this.orbitControls.enabled = false;

    // Impact / crash damped screen shake trauma [0..1]
    this.trauma = 0;
    this.shakePhase = 0;
    this.menuOrbitAngle = 0.4;
    this.menuOrbitActive = false;

    // Photo & Track Editor camera states
    this.photoActive = false;
    this.editorActive = false;
    this.photoFov = CAMERA.photoFov;
    this.photoYaw = 0;
    this.photoPitch = -0.15;
    this._photoDragging = false;
    this._photoLastX = 0;
    this._photoLastY = 0;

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
    this._right = new THREE.Vector3();
    this._desiredPos = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();
    this._chasePos = new THREE.Vector3();
    this._chaseInitialized = false;
    this._photoEuler = new THREE.Euler(0, 0, 0, 'YXZ');

    this._bindPhotoListeners();
  }

  _bindPhotoListeners() {
    this.domElement.addEventListener('pointerdown', (e) => {
      if (!this.photoActive) return;
      this._photoDragging = true;
      this._photoLastX = e.clientX;
      this._photoLastY = e.clientY;
    });
    window.addEventListener('pointerup', () => {
      this._photoDragging = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.photoActive || !this._photoDragging) return;
      const dx = e.clientX - this._photoLastX;
      const dy = e.clientY - this._photoLastY;
      this._photoLastX = e.clientX;
      this._photoLastY = e.clientY;
      this.photoYaw -= dx * 0.0042;
      this.photoPitch = Math.max(-1.42, Math.min(1.42, this.photoPitch - dy * 0.0042));
    });
    this.domElement.addEventListener(
      'wheel',
      (e) => {
        if (!this.photoActive) return;
        e.preventDefault();
        this.photoFov = Math.max(30, Math.min(130, this.photoFov + Math.sign(e.deltaY) * 3));
        this.camera.fov = this.photoFov;
        this.camera.updateProjectionMatrix();
      },
      { passive: false }
    );
  }

  get mode() {
    return MODES[this.modeIndex];
  }

  addTrauma(amount) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  setMap(mapDef) {
    this.bounds = mapDef.bounds;
    this.orbitDefaultPos = mapDef.orbitDefaultPos || { x: 0, y: 20, z: 30 };
    this.orbitDefaultTarget = mapDef.orbitDefaultTarget || { x: 0, y: 3.5, z: 0 };
    this._chaseInitialized = false;

    const b = mapDef.bounds;
    const spanX = b.maxX - b.minX;
    const spanZ = b.maxZ - b.minZ;
    const spanY = b.maxY - b.minY;
    const diag = Math.hypot(spanX, spanZ, spanY);
    this.camera.far = Math.max(750, Math.round(diag * 1.8));
    this.camera.updateProjectionMatrix();
    this.orbitControls.maxDistance = Math.max(110, Math.round(Math.hypot(spanX, spanZ) * 0.55));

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

    if (this.mode === 'fpv' && !this.menuOrbitActive && !this.photoActive && !this.editorActive) {
      this.camera.fov = this.fpvFov;
      this.camera.updateProjectionMatrix();
    }
  }

  _syncFovForMode(m) {
    const targetFov =
      m === 'fpv' ? this.fpvFov : m === 'chase' ? CAMERA.chaseFov : CAMERA.orbitFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
  }

  cycleMode(dronePos) {
    this.modeIndex = (this.modeIndex + 1) % MODES.length;
    const m = this.mode;
    this._syncFovForMode(m);

    if (m === 'fpv') {
      this.orbitControls.enabled = false;
    } else if (m === 'chase') {
      this.orbitControls.enabled = false;
      this._chaseInitialized = false;
    } else {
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

  enterPhotoMode(dronePos) {
    this.photoActive = true;
    this.orbitControls.enabled = false;
    this.photoFov = CAMERA.photoFov;
    this.camera.fov = this.photoFov;
    this.camera.updateProjectionMatrix();

    // Start framing the drone nicely from 2.8m away
    if (dronePos) {
      const b = this.bounds;
      this.camera.position.set(
        Math.max(b.minX + 0.8, Math.min(b.maxX - 0.8, dronePos.x + 2.2)),
        Math.max(b.minY + 0.5, Math.min(b.maxY - 0.8, dronePos.y + 1.1)),
        Math.max(b.minZ + 0.8, Math.min(b.maxZ - 0.8, dronePos.z + 2.2))
      );
      this.camera.lookAt(dronePos);
      this._photoEuler.setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.photoYaw = this._photoEuler.y;
      this.photoPitch = this._photoEuler.x;
    }
  }

  exitPhotoMode() {
    this.photoActive = false;
    this._photoDragging = false;
    this._syncFovForMode(this.mode);
    this.orbitControls.enabled = this.mode === 'orbit';
  }

  enterEditorMode(camPos, lookTarget) {
    this.editorActive = true;
    this.menuOrbitActive = false;
    this.orbitControls.enabled = false;
    this.camera.fov = 68;
    this.camera.updateProjectionMatrix();
    if (camPos) this.camera.position.copy(camPos);
    if (lookTarget) this.camera.lookAt(lookTarget);
  }

  exitEditorMode() {
    this.editorActive = false;
    this._chaseInitialized = false;
    this._syncFovForMode(this.mode);
    this.orbitControls.enabled = this.mode === 'orbit';
  }

  updatePhotoMode(dt, keys, droneMeshGroup) {
    if (droneMeshGroup) droneMeshGroup.visible = true;
    this._photoEuler.set(this.photoPitch, this.photoYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this._photoEuler);

    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 18 : 7.5;
    this._fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this._right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);

    const moveF = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const moveR = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const moveU = (keys.has('KeyE') || keys.has('Space') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);

    this.camera.position.addScaledVector(this._fwd, moveF * speed * dt);
    this.camera.position.addScaledVector(this._right, moveR * speed * dt);
    this.camera.position.y += moveU * speed * dt;

    const b = this.bounds;
    this.camera.position.x = Math.max(b.minX + 0.4, Math.min(b.maxX - 0.4, this.camera.position.x));
    this.camera.position.y = Math.max(b.minY + 0.25, Math.min(b.maxY - 0.4, this.camera.position.y));
    this.camera.position.z = Math.max(b.minZ + 0.4, Math.min(b.maxZ - 0.4, this.camera.position.z));
  }

  updateMenuOrbit(dt, droneMeshGroup) {
    this.menuOrbitActive = true;
    this.orbitControls.enabled = false;
    if (droneMeshGroup) droneMeshGroup.visible = true;

    if (Math.abs(this.camera.fov - 56) > 0.2) {
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
    }

    this.menuOrbitAngle += dt * 0.14;
    const b = this.bounds;
    const rx = (b.maxX - b.minX) * 0.36;
    const rz = (b.maxZ - b.minZ) * 0.36;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;
    const alt = Math.min(b.maxY - 1.5, Math.max(6.5, (b.maxY - b.minY) * 0.56));

    this.camera.position.set(
      cx + Math.cos(this.menuOrbitAngle) * rx,
      alt + Math.sin(this.menuOrbitAngle * 1.7) * 1.4,
      cz + Math.sin(this.menuOrbitAngle) * rz
    );
    this._lookTarget.set(
      this.orbitDefaultTarget.x,
      this.orbitDefaultTarget.y + 1.0,
      this.orbitDefaultTarget.z
    );
    this.camera.lookAt(this._lookTarget);
  }

  resize(width, height) {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  update(dt, physics, droneMeshGroup, modeOverride = null) {
    if (this.menuOrbitActive) {
      this.menuOrbitActive = false;
      this._chaseInitialized = false;
    }

    const m = modeOverride || this.mode;
    this._syncFovForMode(m);
    this.orbitControls.enabled = m === 'orbit';

    if (droneMeshGroup) {
      droneMeshGroup.visible = m !== 'fpv';
    }

    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const shakeSq = this.trauma * this.trauma;

    if (m === 'fpv') {
      this.shakePhase += dt * (44 + physics.throttle * 78);

      const buzzLevel = Math.max(0, physics.throttle - 0.08) + physics.lastImpactStrength * 1.4;
      const ampP = this.buzzAmpPos * buzzLevel + shakeSq * 0.042;
      const ampR = this.buzzAmpRot * buzzLevel + shakeSq * 0.14;

      const sx = Math.sin(this.shakePhase * 1.7) * ampP;
      const sy = Math.cos(this.shakePhase * 2.3) * ampP;
      const rx = Math.sin(this.shakePhase * 2.9) * ampR;
      const ry = Math.cos(this.shakePhase * 1.9) * ampR * 0.7;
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
        b.maxY - 0.35,
        Math.max(b.minY + 0.35, physics.position.y + this.chaseHeight)
      );
      this._desiredPos.x = Math.max(b.minX + 0.45, Math.min(b.maxX - 0.45, this._desiredPos.x));
      this._desiredPos.z = Math.max(b.minZ + 0.45, Math.min(b.maxZ - 0.45, this._desiredPos.z));

      if (!this._chaseInitialized) {
        this._chasePos.copy(this._desiredPos);
        this._chaseInitialized = true;
      } else {
        const alpha = 1 - Math.exp(-CAMERA.chaseLerp * dt);
        this._chasePos.lerp(this._desiredPos, alpha);
      }

      this.camera.position.copy(this._chasePos);
      if (shakeSq > 0.001) {
        this.camera.position.x += Math.sin(this.shakePhase * 4.3) * shakeSq * 0.16;
        this.camera.position.y += Math.cos(this.shakePhase * 3.7) * shakeSq * 0.16;
      }
      this._lookTarget.copy(physics.position).addScaledVector(this._fwd, 0.7);
      this.camera.lookAt(this._lookTarget);
    } else {
      if (modeOverride === 'orbit') {
        this.orbitControls.target.lerp(physics.position, Math.min(1, dt * 6));
      }
      this.orbitControls.update();
    }
  }
}
