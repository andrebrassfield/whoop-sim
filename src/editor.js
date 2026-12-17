// Native In-Game Track Editor for Whoop Sim v4:
// Place, move, rotate (yaw + dive/climb pitch), flip, snap-to-camera, and delete gates,
// edit the custom launch Spawn Point, save/load per-map custom courses in localStorage,
// export/import WS4C1:... share codes, and launch straight into full timed/ghost/medal racing.
// Fully navigable by DualSense/USB controller, keyboard, and mouse.

import * as THREE from 'three';
import {
  MAX_COURSE_GATES,
  MIN_COURSE_GATES,
  computeCourseMetrics,
  estimateCourseBaseMedals,
  normalizeCourseData,
  normalizeNormal,
} from './course_codec.js';
import { getDroneClass } from './config.js';
import { formatLapTime } from './race.js';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const WORLD_UP = new THREE.Vector3(0, 1, 0);

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function r2(v) {
  return Math.round(v * 100) / 100;
}

function cloneGates(gates) {
  return gates.map((g, i) => ({
    id: i + 1,
    pos: [g.pos[0], g.pos[1], g.pos[2]],
    normal: [...normalizeNormal(g.normal)],
  }));
}

function normalToYawPitchDeg(normal) {
  const n = normalizeNormal(normal);
  const horiz = Math.hypot(n[0], n[2]);
  const yawDeg = Math.round(Math.atan2(-n[0], -n[2]) * RAD2DEG);
  const pitchDeg = Math.round(Math.atan2(n[1], Math.max(1e-4, horiz)) * RAD2DEG);
  return { yawDeg, pitchDeg };
}

function yawPitchDegToNormal(yawDeg, pitchDeg) {
  const yr = yawDeg * DEG2RAD;
  const pr = clamp(pitchDeg, -55, 55) * DEG2RAD;
  const cp = Math.cos(pr);
  return normalizeNormal([-Math.sin(yr) * cp, Math.sin(pr), -Math.cos(yr) * cp]);
}

export class TrackEditor {
  constructor({ scene, world, courseStore, cameraRig, audio, settings, onApplyCourse, onExit }) {
    this.scene = scene;
    this.world = world;
    this.courseStore = courseStore;
    this.cameraRig = cameraRig;
    this.audio = audio;
    this.settings = settings;
    this.onApplyCourse = onApplyCourse;
    this.onExit = onExit;

    this.active = false;
    this.mapDef = null;
    this.courseId = 'official'; // 'official' or saved custom id
    this.courseName = 'Custom Track';
    this.draftGates = [];
    this.draftSpawn = { x: 0, y: 0, z: 0, yaw: 0 };
    this.selectedIndex = 0; // -1 = SPAWN PAD, 0..N-1 = Gate index
    this.transformMode = 'move'; // 'move' | 'rotate'
    this.dirty = false;
    this.statusText = '';
    this.shareOpen = false;

    // Editor camera look angles
    this.camYaw = 0;
    this.camPitch = -0.35;
    this._dragging = false;
    this._dragMoved = false;
    this._lastPtrX = 0;
    this._lastPtrY = 0;

    // Reusable scratch objects (zero per-frame allocs)
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._tmpVec = new THREE.Vector3();
    this._tmpNorm = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3();
    this._tmpMat = new THREE.Matrix4();
    this._tmpQuat = new THREE.Quaternion();

    // 3D Editor Selection Gizmos (built once, toggled visible only when active)
    this.gizmoRoot = new THREE.Group();
    this.gizmoRoot.visible = false;
    this.scene.add(this.gizmoRoot);
    this._buildGizmos();

    // DOM Elements
    this.elOverlay = document.getElementById('editor-overlay');
    this.elMapLabel = document.getElementById('editor-map-label');
    this.elCourseSelect = document.getElementById('editor-course-select');
    this.elCourseName = document.getElementById('editor-course-name');
    this.elStats = document.getElementById('editor-stats');
    this.elTargetLabel = document.getElementById('editor-target-label');
    this.elCoords = document.getElementById('editor-coords');
    this.elModeBtn = document.getElementById('btn-editor-mode');
    this.elStatus = document.getElementById('editor-status');
    this.elShareModal = document.getElementById('editor-share-modal');
    this.elShareCode = document.getElementById('editor-share-code');
    this.elShareStatus = document.getElementById('editor-share-status');

    this._bindDomEvents();
    this._bindPointerEvents();
  }

  _buildGizmos() {
    // 1. Selected Gate bounding frame + prominent forward pass arrow
    this.gateGizmo = new THREE.Group();
    this.gateGizmoMat = new THREE.MeshBasicMaterial({
      color: 0x2ee6c5,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    this.gateFrameRing = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-1, -1, 0),
        new THREE.Vector3(1, -1, 0),
        new THREE.Vector3(1, 1, 0),
        new THREE.Vector3(-1, 1, 0),
      ]),
      new THREE.LineBasicMaterial({ color: 0x2ee6c5, depthTest: false })
    );
    this.gateGizmo.add(this.gateFrameRing);

    // Forward pass direction shaft + cone arrow pointing along gate normal (-Z in local basis)
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.5, 8), this.gateGizmoMat);
    shaft.rotation.x = Math.PI * 0.5;
    shaft.position.z = -0.85;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.52, 10), this.gateGizmoMat);
    cone.rotation.x = -Math.PI * 0.5;
    cone.position.z = -1.78;
    this.gateGizmo.add(shaft, cone);
    this.gizmoRoot.add(this.gateGizmo);

    // 2. Spawn Pad selection gizmo (bright ring + vertical beacon + heading arrow)
    this.spawnGizmo = new THREE.Group();
    const sMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const sRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 28), sMat);
    sRing.rotation.x = -Math.PI * 0.5;
    const sBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8), sMat);
    sBeam.position.y = 1.1;
    const sArrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.56, 10), sMat);
    sArrow.rotation.x = -Math.PI * 0.5;
    sArrow.position.set(0, 0.35, -1.05);
    this.spawnGizmo.add(sRing, sBeam, sArrow);
    this.gizmoRoot.add(this.spawnGizmo);
  }

  _bindDomEvents() {
    this.elCourseSelect?.addEventListener('change', () => {
      this.audio?.playUiClick();
      this.loadCourseIntoDraft(this.elCourseSelect.value);
    });

    this.elCourseName?.addEventListener('input', () => {
      this.courseName = this.elCourseName.value.slice(0, 24);
      this.dirty = true;
    });

    document.getElementById('btn-editor-new')?.addEventListener('click', () => {
      this.audio?.playUiClick(true);
      this.createNewCourseDraft();
    });

    document.getElementById('btn-editor-save')?.addEventListener('click', () => {
      this.audio?.playUiClick(true);
      this.saveCurrentCourse();
    });

    document.getElementById('btn-editor-delete-course')?.addEventListener('click', () => {
      this.audio?.playUiClick();
      this.deleteActiveCourse();
    });

    document.getElementById('btn-editor-share')?.addEventListener('click', () => {
      this.audio?.playUiClick(true);
      this.toggleShareModal(true);
    });

    document.getElementById('btn-editor-share-close')?.addEventListener('click', () => {
      this.audio?.playUiClick();
      this.toggleShareModal(false);
    });

    document.getElementById('btn-editor-copy-code')?.addEventListener('click', async () => {
      this.audio?.playUiClick(true);
      try {
        const code = this.exportCurrentShareCode();
        if (this.elShareCode) this.elShareCode.value = code;
        try {
          await navigator.clipboard.writeText(code);
          this._setShareStatus(`Copied ${code.length}-char course code to clipboard.`);
        } catch {
          this.elShareCode?.select();
          this._setShareStatus(`Generated ${code.length}-char code above (select & copy).`);
        }
      } catch (err) {
        this._setShareStatus(`Export error: ${err.message}`, true);
      }
    });

    document.getElementById('btn-editor-import-code')?.addEventListener('click', () => {
      this.audio?.playUiClick(true);
      try {
        const res = this.importShareCode(this.elShareCode?.value || '');
        this._setShareStatus(
          `Imported "${res.course.name}" (${res.course.gates.length} gates) on ${res.mapDef.name}.`
        );
      } catch (err) {
        this._setShareStatus(`Import error: ${err.message}`, true);
      }
    });

    document.getElementById('btn-editor-race')?.addEventListener('click', () => {
      this.audio?.playUiClick(true);
      this.saveAndTestRace();
    });

    document.getElementById('btn-editor-exit')?.addEventListener('click', () => {
      this.audio?.playUiClick();
      this.exit(false);
    });

    document.getElementById('btn-editor-prev')?.addEventListener('click', () => {
      this.audio?.playUiClick();
      this.cycleSelection(-1);
    });
    document.getElementById('btn-editor-next')?.addEventListener('click', () => {
      this.audio?.playUiClick();
      this.cycleSelection(1);
    });
    document.getElementById('btn-editor-spawn')?.addEventListener('click', () => {
      this.audio?.playUiClick();
      this.selectTarget(-1);
    });
    this.elModeBtn?.addEventListener('click', () => {
      this.audio?.playUiClick();
      this.toggleTransformMode();
    });
    document.getElementById('btn-editor-add')?.addEventListener('click', () => {
      this.audio?.playUiClick(true);
      this.addGateInFrontOfCamera();
    });
    document.getElementById('btn-editor-snap')?.addEventListener('click', () => {
      this.audio?.playUiClick();
      this.snapSelectedToCamera();
    });
    document.getElementById('btn-editor-flip')?.addEventListener('click', () => {
      this.audio?.playUiClick();
      this.flipSelectedDirection();
    });
    document.getElementById('btn-editor-del')?.addEventListener('click', () => {
      this.audio?.playUiClick();
      this.deleteSelectedGate();
    });
  }

  _bindPointerEvents() {
    const dom = this.cameraRig.domElement;
    dom.addEventListener('pointerdown', (e) => {
      if (!this.active || this.shareOpen) return;
      this._dragging = true;
      this._dragMoved = false;
      this._lastPtrX = e.clientX;
      this._lastPtrY = e.clientY;
    });
    window.addEventListener('pointerup', (e) => {
      if (!this.active) return;
      const wasClick = this._dragging && !this._dragMoved && e.target === dom && !this.shareOpen;
      this._dragging = false;
      if (wasClick) {
        this._pickGateAtPointer(e.clientX, e.clientY);
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.active || !this._dragging || this.shareOpen) return;
      const dx = e.clientX - this._lastPtrX;
      const dy = e.clientY - this._lastPtrY;
      if (Math.abs(dx) + Math.abs(dy) > 3) this._dragMoved = true;
      this._lastPtrX = e.clientX;
      this._lastPtrY = e.clientY;
      this.camYaw -= dx * 0.0044;
      this.camPitch = clamp(this.camPitch - dy * 0.0044, -1.42, 1.42);
    });
    dom.addEventListener(
      'wheel',
      (e) => {
        if (!this.active || this.shareOpen) return;
        e.preventDefault();
        this._euler.set(this.camPitch, this.camYaw, 0, 'YXZ');
        this._fwd.set(0, 0, -1).applyEuler(this._euler);
        this.cameraRig.camera.position.addScaledVector(this._fwd, -Math.sign(e.deltaY) * 2.2);
        this._clampCamera();
      },
      { passive: false }
    );
  }

  _pickGateAtPointer(clientX, clientY) {
    if (!this.draftGates.length) return;
    const rect = this.cameraRig.domElement.getBoundingClientRect();
    this._ndc.set(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
    this._raycaster.setFromCamera(this._ndc, this.cameraRig.camera);

    let bestIdx = -1;
    let bestDist = 3.2;
    const ray = this._raycaster.ray;
    for (let i = 0; i < this.draftGates.length; i += 1) {
      const p = this.draftGates[i].pos;
      this._tmpVec.set(p[0], p[1], p[2]);
      const d = ray.distanceToPoint(this._tmpVec);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      this.audio?.playUiClick();
      this.selectTarget(bestIdx, false);
    }
  }

  enter(mapDef) {
    this.mapDef = mapDef;
    this.active = true;
    this.shareOpen = false;
    this.transformMode = 'move';
    if (this.elShareModal) this.elShareModal.hidden = true;
    if (this.elOverlay) this.elOverlay.hidden = false;
    this.gizmoRoot.visible = true;

    const activeId = this.courseStore.getActiveCourseId(mapDef.id);
    this.loadCourseIntoDraft(activeId);

    // Position editor camera in a clear elevated overview facing Gate 1
    const g0 = this.draftGates[0];
    const focus = g0
      ? new THREE.Vector3(g0.pos[0], g0.pos[1], g0.pos[2])
      : new THREE.Vector3(this.draftSpawn.x, this.draftSpawn.y + 2, this.draftSpawn.z);
    const camPos = new THREE.Vector3(
      focus.x - this.draftGates[0]?.normal?.[0] * 11 || focus.x,
      Math.min(mapDef.bounds.maxY - 1.5, focus.y + 6.5),
      focus.z - (this.draftGates[0]?.normal?.[2] ?? -1) * 11
    );
    this.cameraRig.enterEditorMode(camPos, focus);
    this._euler.setFromQuaternion(this.cameraRig.camera.quaternion, 'YXZ');
    this.camYaw = this._euler.y;
    this.camPitch = this._euler.x;
    this._clampCamera();
    this._setStatus('Editor active. Move gates with Arrows/D-pad, Space/Circle switches Move/Rotate.');
    this._refreshUi();
  }

  exit(applyDraftToWorld = false) {
    if (!this.active) return;
    this.active = false;
    this.shareOpen = false;
    this._dragging = false;
    this.gizmoRoot.visible = false;
    if (this.elOverlay) this.elOverlay.hidden = true;
    if (this.elShareModal) this.elShareModal.hidden = true;
    this.cameraRig.exitEditorMode();

    if (applyDraftToWorld && this.onApplyCourse) {
      this.onApplyCourse(this.courseId, { startRace: true });
    } else if (this.onApplyCourse) {
      // Restore currently active saved course cleanly
      const activeId = this.courseStore.getActiveCourseId(this.mapDef.id);
      this.onApplyCourse(activeId, { startRace: false });
    }
    if (this.onExit) this.onExit();
  }

  loadCourseIntoDraft(courseId) {
    if (!this.mapDef) return;
    const saved = this.courseStore.getCourse(this.mapDef.id, courseId);
    if (saved) {
      this.courseId = saved.id;
      this.courseName = saved.name;
      this.draftGates = cloneGates(saved.gates);
      this.draftSpawn = { ...saved.spawn };
      this.courseStore.setActiveCourseId(this.mapDef.id, saved.id);
      this._setStatus(`Loaded custom course "${saved.name}".`);
    } else {
      this.courseId = 'official';
      this.courseName = `${this.mapDef.shortName} Custom`;
      this.draftGates = cloneGates(this.mapDef.gates);
      this.draftSpawn = { ...this.mapDef.launchPad };
      this.courseStore.setActiveCourseId(this.mapDef.id, 'official');
      this._setStatus('Loaded Official Course template. Edits will save as a new custom course.');
    }
    this.selectedIndex = this.draftGates.length > 0 ? 0 : -1;
    this.dirty = false;
    this._rebuildWorldPreview();
    this._refreshUi();
  }

  createNewCourseDraft() {
    if (!this.mapDef) return;
    const count = this.courseStore.listCourses(this.mapDef.id).length + 1;
    this.courseId = `custom_${Date.now().toString(36)}`;
    this.courseName = `${this.mapDef.shortName} Track ${count}`;
    this.draftGates = cloneGates(this.mapDef.gates);
    this.draftSpawn = { ...this.mapDef.launchPad };
    this.selectedIndex = 0;
    this.dirty = true;
    this._rebuildWorldPreview();
    this._setStatus(`Started new draft "${this.courseName}". Click Save when ready.`);
    this._refreshUi();
  }

  saveCurrentCourse(explicitName = null) {
    if (!this.mapDef) return null;
    if (this.draftGates.length < MIN_COURSE_GATES) {
      this._setStatus(`Need at least ${MIN_COURSE_GATES} gates to save.`, true);
      return null;
    }
    const name =
      (explicitName || this.elCourseName?.value || this.courseName || `${this.mapDef.shortName} Custom`).trim();
    const targetId =
      this.courseId === 'official' ? `custom_${Date.now().toString(36)}` : this.courseId;
    const saved = this.courseStore.saveCourse(this.mapDef, {
      id: targetId,
      mapId: this.mapDef.id,
      name,
      spawn: this.draftSpawn,
      gates: this.draftGates,
    });
    this.courseId = saved.id;
    this.courseName = saved.name;
    this.draftGates = cloneGates(saved.gates);
    this.draftSpawn = { ...saved.spawn };
    this.dirty = false;
    this._rebuildWorldPreview();
    this._setStatus(`Saved "${saved.name}" (${saved.gates.length} gates) to localStorage.`);
    this._refreshUi();
    return saved;
  }

  deleteActiveCourse() {
    if (!this.mapDef || this.courseId === 'official') {
      this._setStatus('Official Course cannot be deleted.', true);
      return false;
    }
    const oldName = this.courseName;
    this.courseStore.deleteCourse(this.mapDef.id, this.courseId);
    this.loadCourseIntoDraft('official');
    this._setStatus(`Deleted custom course "${oldName}".`);
    return true;
  }

  saveAndTestRace() {
    if (this.dirty || this.courseId !== 'official') {
      const saved = this.saveCurrentCourse();
      if (!saved) return;
    }
    this.exit(true);
  }

  exportCurrentShareCode() {
    const norm = normalizeCourseData(
      {
        mapId: this.mapDef.id,
        name: this.elCourseName?.value || this.courseName,
        spawn: this.draftSpawn,
        gates: this.draftGates,
      },
      this.mapDef.bounds
    );
    return this.courseStore.exportShareCode(norm);
  }

  importShareCode(rawCode) {
    const { course, mapDef } = this.courseStore.importShareCode(rawCode);
    if (mapDef.id !== this.mapDef.id) {
      // Switch map seamlessly when importing a code authored for another map
      this.settings.set('mapId', mapDef.id);
      this.mapDef = mapDef;
    }
    this.loadCourseIntoDraft(course.id);
    this.toggleShareModal(false);
    this._setStatus(`Imported "${course.name}" (${course.gates.length} gates).`);
    return { course, mapDef };
  }

  toggleShareModal(open) {
    this.shareOpen = Boolean(open);
    if (this.elShareModal) this.elShareModal.hidden = !this.shareOpen;
    if (this.shareOpen && this.elShareCode) {
      try {
        this.elShareCode.value = this.exportCurrentShareCode();
        this._setShareStatus('Copy this offline WS4C1:... code to share, or paste a friend code and click Import.');
      } catch (err) {
        this._setShareStatus(err.message, true);
      }
    }
  }

  _setShareStatus(msg, isWarn = false) {
    if (!this.elShareStatus) return;
    this.elShareStatus.textContent = msg;
    this.elShareStatus.style.color = isWarn ? 'var(--danger)' : 'var(--cyan)';
  }

  _setStatus(msg, isWarn = false) {
    this.statusText = msg;
    if (this.elStatus) {
      this.elStatus.textContent = msg;
      this.elStatus.style.color = isWarn ? 'var(--danger)' : 'var(--cyan)';
    }
  }

  toggleTransformMode() {
    this.transformMode = this.transformMode === 'move' ? 'rotate' : 'move';
    this._updateGizmos();
    this._refreshUi();
  }

  selectTarget(index, focusCamera = false) {
    const clamped = Math.max(-1, Math.min(this.draftGates.length - 1, index));
    this.selectedIndex = clamped;
    this._updateGizmos();
    if (focusCamera) this._focusSelected();
    this._refreshUi();
  }

  cycleSelection(dir) {
    const total = this.draftGates.length + 1; // -1 (spawn) plus 0..N-1
    const shifted = this.selectedIndex + 1; // 0..N
    const next = (shifted + dir + total) % total;
    this.selectTarget(next - 1, true);
  }

  _focusSelected() {
    const target =
      this.selectedIndex < 0
        ? new THREE.Vector3(this.draftSpawn.x, this.draftSpawn.y + 0.5, this.draftSpawn.z)
        : new THREE.Vector3(...this.draftGates[this.selectedIndex].pos);
    this._tmpVec.subVectors(target, this.cameraRig.camera.position);
    const dist = this._tmpVec.length();
    if (dist > 22 || dist < 3.5) {
      this._euler.set(this.camPitch, this.camYaw, 0, 'YXZ');
      this._fwd.set(0, 0, -1).applyEuler(this._euler);
      this.cameraRig.camera.position.copy(target).addScaledVector(this._fwd, -9.5);
      this.cameraRig.camera.position.y = Math.max(this.mapDef.bounds.minY + 1.8, target.y + 3.2);
      this._clampCamera();
    }
    this.cameraRig.camera.lookAt(target);
    this._euler.setFromQuaternion(this.cameraRig.camera.quaternion, 'YXZ');
    this.camYaw = this._euler.y;
    this.camPitch = this._euler.x;
  }

  moveSelected(dx, dy, dz) {
    if (!this.mapDef) return;
    const b = this.mapDef.bounds;
    if (this.selectedIndex < 0) {
      this.draftSpawn.x = r2(clamp(this.draftSpawn.x + dx, b.minX + 1.0, b.maxX - 1.0));
      this.draftSpawn.y = r2(clamp((this.draftSpawn.y || 0) + dy, b.minY, b.maxY - 2.0));
      this.draftSpawn.z = r2(clamp(this.draftSpawn.z + dz, b.minZ + 1.0, b.maxZ - 1.0));
    } else {
      const g = this.draftGates[this.selectedIndex];
      if (!g) return;
      g.pos[0] = r2(clamp(g.pos[0] + dx, b.minX + 1.4, b.maxX - 1.4));
      g.pos[1] = r2(clamp(g.pos[1] + dy, b.minY + 1.2, b.maxY - 1.5));
      g.pos[2] = r2(clamp(g.pos[2] + dz, b.minZ + 1.4, b.maxZ - 1.4));
    }
    this.dirty = true;
    this._rebuildWorldPreview();
    this._refreshUi();
  }

  rotateSelected(dYawDeg, dPitchDeg = 0) {
    if (this.selectedIndex < 0) {
      const next = (this.draftSpawn.yaw || 0) + dYawDeg * DEG2RAD;
      this.draftSpawn.yaw = Math.round(Math.atan2(Math.sin(next), Math.cos(next)) * 10000) / 10000;
    } else {
      const g = this.draftGates[this.selectedIndex];
      if (!g) return;
      const { yawDeg, pitchDeg } = normalToYawPitchDeg(g.normal);
      g.normal = yawPitchDegToNormal(yawDeg + dYawDeg, pitchDeg + dPitchDeg);
    }
    this.dirty = true;
    this._rebuildWorldPreview();
    this._refreshUi();
  }

  flipSelectedDirection() {
    if (this.selectedIndex < 0) {
      this.rotateSelected(180, 0);
      return;
    }
    const g = this.draftGates[this.selectedIndex];
    if (!g) return;
    g.normal = normalizeNormal([-g.normal[0], -g.normal[1], -g.normal[2]]);
    this.dirty = true;
    this._rebuildWorldPreview();
    this._refreshUi();
  }

  snapSelectedToCamera() {
    if (!this.mapDef) return;
    const b = this.mapDef.bounds;
    this._euler.set(this.camPitch, this.camYaw, 0, 'YXZ');
    this._fwd.set(0, 0, -1).applyEuler(this._euler).normalize();
    const dist = this.selectedIndex < 0 ? 5.5 : 8.0;
    const px = this.cameraRig.camera.position.x + this._fwd.x * dist;
    const py = this.cameraRig.camera.position.y + this._fwd.y * dist;
    const pz = this.cameraRig.camera.position.z + this._fwd.z * dist;

    if (this.selectedIndex < 0) {
      this.draftSpawn.x = r2(clamp(px, b.minX + 1.0, b.maxX - 1.0));
      this.draftSpawn.y = r2(clamp(Math.max(b.minY, py - 1.2), b.minY, b.maxY - 2.0));
      this.draftSpawn.z = r2(clamp(pz, b.minZ + 1.0, b.maxZ - 1.0));
      this.draftSpawn.yaw = Math.round(this.camYaw * 10000) / 10000;
    } else {
      const g = this.draftGates[this.selectedIndex];
      if (!g) return;
      g.pos = [
        r2(clamp(px, b.minX + 1.4, b.maxX - 1.4)),
        r2(clamp(py, b.minY + 1.3, b.maxY - 1.5)),
        r2(clamp(pz, b.minZ + 1.4, b.maxZ - 1.4)),
      ];
      g.normal = normalizeNormal([this._fwd.x, clamp(this._fwd.y, -0.5, 0.5), this._fwd.z]);
    }
    this.dirty = true;
    this._rebuildWorldPreview();
    this._setStatus(this.selectedIndex < 0 ? 'Snapped Spawn Pad to camera view.' : `Snapped Gate ${this.selectedIndex + 1} to camera view.`);
    this._refreshUi();
  }

  addGateInFrontOfCamera() {
    if (!this.mapDef) return null;
    if (this.draftGates.length >= MAX_COURSE_GATES) {
      this._setStatus(`Maximum ${MAX_COURSE_GATES} gates reached.`, true);
      return null;
    }
    const b = this.mapDef.bounds;
    this._euler.set(this.camPitch, this.camYaw, 0, 'YXZ');
    this._fwd.set(0, 0, -1).applyEuler(this._euler).normalize();
    const px = r2(clamp(this.cameraRig.camera.position.x + this._fwd.x * 8.5, b.minX + 1.6, b.maxX - 1.6));
    const py = r2(clamp(this.cameraRig.camera.position.y + this._fwd.y * 8.5, b.minY + 1.8, b.maxY - 1.8));
    const pz = r2(clamp(this.cameraRig.camera.position.z + this._fwd.z * 8.5, b.minZ + 1.6, b.maxZ - 1.6));

    const insertAt = this.selectedIndex >= 0 ? this.selectedIndex + 1 : this.draftGates.length;
    const normal = normalizeNormal([this._fwd.x, clamp(this._fwd.y, -0.4, 0.4), this._fwd.z]);
    this.draftGates.splice(insertAt, 0, { id: insertAt + 1, pos: [px, py, pz], normal });
    this._renumberGates();
    this.selectedIndex = insertAt;
    this.dirty = true;
    this._rebuildWorldPreview();
    this._setStatus(`Added Gate ${insertAt + 1} (${this.draftGates.length}/${MAX_COURSE_GATES}).`);
    this._refreshUi();
    return this.draftGates[insertAt];
  }

  deleteSelectedGate() {
    if (this.selectedIndex < 0) {
      this._setStatus('Select a gate to delete (Spawn Pad cannot be deleted).', true);
      return false;
    }
    if (this.draftGates.length <= MIN_COURSE_GATES) {
      this._setStatus(`Courses must keep at least ${MIN_COURSE_GATES} gates.`, true);
      return false;
    }
    const removedNum = this.selectedIndex + 1;
    this.draftGates.splice(this.selectedIndex, 1);
    this._renumberGates();
    this.selectedIndex = Math.min(this.selectedIndex, this.draftGates.length - 1);
    this.dirty = true;
    this._rebuildWorldPreview();
    this._setStatus(`Deleted Gate ${removedNum}. Remaining: ${this.draftGates.length}.`);
    this._refreshUi();
    return true;
  }

  _renumberGates() {
    for (let i = 0; i < this.draftGates.length; i += 1) {
      this.draftGates[i].id = i + 1;
    }
  }

  _rebuildWorldPreview() {
    if (!this.mapDef) return;
    this.world.setCourseGates(this.draftGates, this.draftSpawn);
    const hiIdx = this.selectedIndex >= 0 ? this.selectedIndex : 0;
    this.world.updateGateHighlights(hiIdx, 0);
    this._updateGizmos();
  }

  _updateGizmos() {
    if (!this.active || !this.mapDef) return;
    const isRotate = this.transformMode === 'rotate';
    const gizmoHex = isRotate ? 0xf59e42 : 0x2ee6c5;
    this.gateGizmoMat.color.setHex(gizmoHex);
    this.gateFrameRing.material.color.setHex(gizmoHex);

    if (this.selectedIndex < 0) {
      this.gateGizmo.visible = false;
      this.spawnGizmo.visible = true;
      this.spawnGizmo.position.set(this.draftSpawn.x, (this.draftSpawn.y || 0) + 0.05, this.draftSpawn.z);
      this.spawnGizmo.rotation.y = this.draftSpawn.yaw || 0;
    } else {
      this.spawnGizmo.visible = false;
      const g = this.draftGates[this.selectedIndex];
      if (!g) {
        this.gateGizmo.visible = false;
        return;
      }
      this.gateGizmo.visible = true;
      const spec = this.mapDef.gateSpec;
      const halfW = spec.innerWidth * 0.5 + 0.28;
      const halfH = spec.innerHeight * 0.5 + 0.28;
      this.gateFrameRing.scale.set(halfW, halfH, 1);

      this._tmpNorm.set(g.normal[0], g.normal[1], g.normal[2]).normalize();
      this._tmpRight.crossVectors(this._tmpNorm, WORLD_UP);
      if (this._tmpRight.lengthSq() < 1e-4) this._tmpRight.set(1, 0, 0);
      this._tmpRight.normalize();
      this._tmpUp.crossVectors(this._tmpRight, this._tmpNorm).normalize();
      this._tmpVec.copy(this._tmpNorm).negate();
      this._tmpMat.makeBasis(this._tmpRight, this._tmpUp, this._tmpVec);
      this._tmpQuat.setFromRotationMatrix(this._tmpMat);

      this.gateGizmo.position.set(g.pos[0], g.pos[1], g.pos[2]);
      this.gateGizmo.quaternion.copy(this._tmpQuat);
    }
  }

  _clampCamera() {
    if (!this.mapDef) return;
    const b = this.mapDef.bounds;
    const p = this.cameraRig.camera.position;
    p.x = clamp(p.x, b.minX + 0.5, b.maxX - 0.5);
    p.y = clamp(p.y, b.minY + 0.5, b.maxY - 0.5);
    p.z = clamp(p.z, b.minZ + 0.5, b.maxZ - 0.5);
  }

  _refreshUi() {
    if (!this.mapDef) return;
    if (this.elMapLabel) {
      this.elMapLabel.textContent = `${this.mapDef.name.toUpperCase()} EDITOR`;
    }

    if (this.elCourseSelect) {
      const savedList = this.courseStore.listCourses(this.mapDef.id);
      const opts = [{ id: 'official', label: 'Official Course' }];
      for (const c of savedList) {
        opts.push({ id: c.id, label: `${c.name} (${c.gates.length}G)` });
      }
      if (this.courseId !== 'official' && !savedList.some((c) => c.id === this.courseId)) {
        opts.push({ id: this.courseId, label: `${this.courseName} (Draft*)` });
      }
      this.elCourseSelect.innerHTML = opts
        .map((o) => `<option value="${o.id}">${o.label}</option>`)
        .join('');
      this.elCourseSelect.value = this.courseId;
    }

    if (this.elCourseName && document.activeElement !== this.elCourseName) {
      this.elCourseName.value = this.courseName;
    }

    if (this.elStats) {
      const metrics = computeCourseMetrics(this.draftGates, this.draftSpawn);
      const baseMedals = estimateCourseBaseMedals(this.draftGates, this.mapDef.openCeiling);
      const cls = getDroneClass(this.settings.get('droneId'));
      const goldScaled = Math.round(baseMedals.gold * (cls.medalTimeScale || 1));
      this.elStats.textContent =
        `GATES ${metrics.gateCount}/${MAX_COURSE_GATES} | ${metrics.lengthMeters}m | ` +
        `EST GOLD ${formatLapTime(goldScaled)}${this.dirty ? ' | UNSAVED*' : ''}`;
    }

    if (this.elTargetLabel) {
      this.elTargetLabel.textContent =
        this.selectedIndex < 0
          ? 'SPAWN PAD'
          : `GATE ${this.selectedIndex + 1} / ${this.draftGates.length}`;
    }

    if (this.elCoords) {
      if (this.selectedIndex < 0) {
        const yawDeg = Math.round((this.draftSpawn.yaw || 0) * RAD2DEG);
        this.elCoords.textContent = `POS (${this.draftSpawn.x.toFixed(1)}, ${(this.draftSpawn.y || 0).toFixed(1)}, ${this.draftSpawn.z.toFixed(1)}) | YAW ${yawDeg} deg`;
      } else {
        const g = this.draftGates[this.selectedIndex];
        if (g) {
          const { yawDeg, pitchDeg } = normalToYawPitchDeg(g.normal);
          this.elCoords.textContent =
            `POS (${g.pos[0].toFixed(1)}, ${g.pos[1].toFixed(1)}, ${g.pos[2].toFixed(1)}) | ` +
            `YAW ${yawDeg} deg | PIT ${pitchDeg} deg`;
        }
      }
    }

    if (this.elModeBtn) {
      this.elModeBtn.textContent =
        this.transformMode === 'move' ? 'MODE: MOVE (Space)' : 'MODE: ROTATE (Space)';
      this.elModeBtn.classList.toggle('chip-accent', this.transformMode === 'move');
    }
  }

  handleInput(dt, editorInput) {
    if (!this.active || this.shareOpen || !editorInput) return;

    const { keys, acts, pad } = editorInput;

    // 1. Camera look (keyboard IJKL + gamepad right stick)
    const lookSpeed = 1.9;
    const kbLookX = (keys.has('KeyL') ? 1 : 0) - (keys.has('KeyJ') ? 1 : 0);
    const kbLookY = (keys.has('KeyI') ? 1 : 0) - (keys.has('KeyK') ? 1 : 0);
    const padLookX = pad?.rx || 0;
    const padLookY = pad?.ry || 0;
    this.camYaw -= (kbLookX + padLookX) * lookSpeed * dt;
    this.camPitch = clamp(this.camPitch + (kbLookY - padLookY) * lookSpeed * dt, -1.42, 1.42);

    this._euler.set(this.camPitch, this.camYaw, 0, 'YXZ');
    this.cameraRig.camera.quaternion.setFromEuler(this._euler);

    // 2. Camera movement (WASD + QE + gamepad left stick + L2/R2)
    const fast = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const moveSpeed = fast ? 24.0 : 11.5;
    this._fwd.set(0, 0, -1).applyEuler(this._euler);
    this._right.set(1, 0, 0).applyEuler(this._euler);

    const moveF = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) - (pad?.ly || 0);
    const moveR = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + (pad?.lx || 0);
    const moveU =
      (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0) + ((pad?.r2 || 0) - (pad?.l2 || 0));

    this.cameraRig.camera.position.addScaledVector(this._fwd, moveF * moveSpeed * dt);
    this.cameraRig.camera.position.addScaledVector(this._right, moveR * moveSpeed * dt);
    this.cameraRig.camera.position.y += moveU * moveSpeed * dt;
    this._clampCamera();

    // 3. Discrete editing actions (Keyboard & Controller!)
    if (acts.exit) {
      this.audio?.playUiClick();
      this.exit(false);
      return;
    }
    if (acts.testRace) {
      this.audio?.playUiClick(true);
      this.saveAndTestRace();
      return;
    }
    if (acts.save) {
      this.audio?.playUiClick(true);
      this.saveCurrentCourse();
    }
    if (acts.prevTarget) {
      this.audio?.playUiClick();
      this.cycleSelection(-1);
    }
    if (acts.nextTarget) {
      this.audio?.playUiClick();
      this.cycleSelection(1);
    }
    if (acts.pickSpawn) {
      this.audio?.playUiClick();
      this.selectTarget(-1, true);
    }
    if (acts.toggleMode) {
      this.audio?.playUiClick();
      this.toggleTransformMode();
    }
    if (acts.addGate) {
      this.audio?.playUiClick(true);
      this.addGateInFrontOfCamera();
    }
    if (acts.deleteGate) {
      this.audio?.playUiClick();
      this.deleteSelectedGate();
    }
    if (acts.snapToCam) {
      this.audio?.playUiClick();
      this.snapSelectedToCamera();
    }
    if (acts.flipDir) {
      this.audio?.playUiClick();
      this.flipSelectedDirection();
    }

    // Horizontal forward/right projected onto XZ plane for intuitive camera-relative nudging
    const step = fast ? 2.0 : keys.has('AltLeft') || keys.has('AltRight') ? 0.15 : 0.6;
    const rotStep = fast ? 30 : 15;
    const fx = -Math.sin(this.camYaw);
    const fz = -Math.cos(this.camYaw);
    const rx = Math.cos(this.camYaw);
    const rz = -Math.sin(this.camYaw);

    if (this.transformMode === 'move') {
      let dx = 0;
      let dy = 0;
      let dz = 0;
      if (acts.nudgeUp) {
        dx += fx * step;
        dz += fz * step;
      }
      if (acts.nudgeDown) {
        dx -= fx * step;
        dz -= fz * step;
      }
      if (acts.nudgeRight) {
        dx += rx * step;
        dz += rz * step;
      }
      if (acts.nudgeLeft) {
        dx -= rx * step;
        dz -= rz * step;
      }
      if (acts.raiseY) dy += step;
      if (acts.lowerY) dy -= step;
      if (dx !== 0 || dy !== 0 || dz !== 0) {
        this.moveSelected(dx, dy, dz);
      }
    } else {
      let dYaw = 0;
      let dPitch = 0;
      if (acts.nudgeLeft) dYaw += rotStep;
      if (acts.nudgeRight) dYaw -= rotStep;
      if (acts.nudgeUp) dPitch += 10;
      if (acts.nudgeDown) dPitch -= 10;
      if (acts.raiseY) this.flipSelectedDirection();
      if (acts.lowerY) this.snapSelectedToCamera();
      if (dYaw !== 0 || dPitch !== 0) {
        this.rotateSelected(dYaw, dPitch);
      }
    }

    // Direct keyboard yaw/pitch shortcuts work in ANY mode
    if (acts.yawLeft) this.rotateSelected(rotStep, 0);
    if (acts.yawRight) this.rotateSelected(-rotStep, 0);
    if (acts.pitchUp) this.rotateSelected(0, 10);
    if (acts.pitchDown) this.rotateSelected(0, -10);
  }

  getDebugState() {
    return {
      active: this.active,
      mapId: this.mapDef?.id || null,
      courseId: this.courseId,
      courseName: this.courseName,
      gatesCount: this.draftGates.length,
      selectedIndex: this.selectedIndex,
      transformMode: this.transformMode,
      dirty: this.dirty,
      spawn: { ...this.draftSpawn },
      selectedGate:
        this.selectedIndex >= 0 && this.draftGates[this.selectedIndex]
          ? {
              id: this.draftGates[this.selectedIndex].id,
              pos: [...this.draftGates[this.selectedIndex].pos],
              normal: [...this.draftGates[this.selectedIndex].normal],
            }
          : null,
    };
  }
}
