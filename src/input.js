// Unified InputManager for Whoop Sim v3:
// Preserves v1/v2 DualSense Edge default path and keyboard mirror identically,
// adds built-in DJI FPV RC2 & Generic RC presets, per-device calibration profiles in
// localStorage, an interactive Bind Sticks wizard, Chrome/Edge WebHID fallback, and
// a live raw axis/button debug snapshot.

import { INPUT, getDroneClass } from './config.js';
import { WebHIDController } from './webhid.js';

const PROFILES_STORAGE_KEY = 'whoop_sim_v3_controller_profiles';

export const GP_BUTTON = {
  CROSS: 0,
  CIRCLE: 1,
  SQUARE: 2,
  TRIANGLE: 3,
  L1: 4,
  R1: 5,
  L2: 6,
  R2: 7,
  SHARE: 8,
  OPTIONS: 9,
  L3: 10,
  R3: 11,
  DPAD_UP: 12,
  DPAD_DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15,
  PS: 16,
  TOUCHPAD: 17,
};

export const CONTROLLER_PRESETS = {
  dualsense: {
    id: 'dualsense',
    name: 'DualSense Edge / Standard',
    throttleAxis: 1,
    throttleInvert: true,
    throttleCentering: true,
    yawAxis: 0,
    yawInvert: false,
    pitchAxis: 3,
    pitchInvert: true,
    rollAxis: 2,
    rollInvert: false,
  },
  'dji-rc2': {
    id: 'dji-rc2',
    name: 'DJI FPV RC 2 (Mode 2)',
    throttleAxis: 2,
    throttleInvert: false,
    throttleCentering: false,
    yawAxis: 3,
    yawInvert: false,
    pitchAxis: 1,
    pitchInvert: false,
    rollAxis: 0,
    rollInvert: false,
  },
  'generic-rc': {
    id: 'generic-rc',
    name: 'Generic USB RC (Mode 2 AETR)',
    throttleAxis: 2,
    throttleInvert: false,
    throttleCentering: false,
    yawAxis: 3,
    yawInvert: false,
    pitchAxis: 1,
    pitchInvert: false,
    rollAxis: 0,
    rollInvert: false,
  },
};

const WIZARD_STEPS = [
  { id: 'center', title: 'Step 1/5: Center Sticks', prompt: 'Center pitch, roll, and yaw. Put throttle at rest (bottom if non-centering), then click Capture Baseline.' },
  { id: 'throttle', title: 'Step 2/5: Move Throttle UP', prompt: 'Push the Left Stick UP to full throttle and hold briefly until detected.' },
  { id: 'yaw', title: 'Step 3/5: Move Yaw RIGHT', prompt: 'Push the Left Stick RIGHT (yaw right) and hold briefly until detected.' },
  { id: 'pitch', title: 'Step 4/5: Move Pitch FORWARD', prompt: 'Push the Right Stick UP/FORWARD (nose down) and hold briefly until detected.' },
  { id: 'roll', title: 'Step 5/5: Move Roll RIGHT', prompt: 'Push the Right Stick RIGHT (bank right) and hold briefly until detected.' },
  { id: 'confirm', title: 'Calibration Ready', prompt: 'Verify all four sticks respond cleanly below, toggle Non-Centering Throttle if needed, and click Save Profile.' },
];

export function applyDeadzone(value, deadzone = INPUT.deadzone) {
  const clamped = Math.max(-1, Math.min(1, value));
  const abs = Math.abs(clamped);
  if (abs <= deadzone) return 0;
  const scaled = (abs - deadzone) / Math.max(0.01, 1 - deadzone);
  return Math.sign(clamped) * Math.min(1, scaled);
}

function cleanControllerName(id) {
  if (!id) return 'Controller';
  const cleaned = id
    .replace(/\s*\(STANDARD GAMEPAD.*?\)/i, '')
    .replace(/\s*\(Vendor:.*?\)/i, '')
    .trim();
  if (cleaned.length <= 28) return cleaned || 'Controller';
  return `${cleaned.slice(0, 25)}...`;
}

function isDJIDeviceId(id) {
  return Boolean(id && /dji|2ca3|1020/i.test(id));
}

export class InputManager {
  constructor({ onFirstGesture } = {}) {
    this.onFirstGesture = onFirstGesture || null;
    this.gestureFired = false;

    this.deadzone = INPUT.deadzone;
    this.invertYaw = false;
    this.invertPitch = false;
    this.controllerPreset = 'auto';
    this.kbHoverThrottle = INPUT.kbThrottleHover;
    this.menuActive = false;
    this.photoModeActive = false;
    this.editorModeActive = false;
    this.throttleLocked = false;
    this.mouseFireHeld = false;
    this.testFireHeld = false;
    this.testSecondaryTrigger = false;
    this.testFlareTrigger = false;
    this.testVtolToggle = false;
    this.prevL2Pressed = false;

    this.keys = new Set();
    this.pendingActions = {
      toggleMode: false,
      resetPad: false,
      restartCourse: false,
      togglePause: false,
      toggleCamera: false,
      toggleAudio: false,
      toggleSettings: false,
      toggleSchool: false,
      toggleReplay: false,
      togglePhoto: false,
      togglePhotoHud: false,
      toggleEditor: false,
      openProgress: false,
      toggleBlackboxOsd: false,
      toggleFlightHud: false,
      toggleLobby: false,
      fireSecondary: false,
      deployFlares: false,
      toggleVtol: false,
      quickSwapIndex: -1,
    };

    this.pendingEditor = {
      exit: false,
      testRace: false,
      save: false,
      prevTarget: false,
      nextTarget: false,
      pickSpawn: false,
      toggleMode: false,
      addGate: false,
      deleteGate: false,
      snapToCam: false,
      flipDir: false,
      nudgeUp: false,
      nudgeDown: false,
      nudgeLeft: false,
      nudgeRight: false,
      raiseY: false,
      lowerY: false,
      yawLeft: false,
      yawRight: false,
      pitchUp: false,
      pitchDown: false,
    };

    this.pendingNav = {
      up: false,
      down: false,
      left: false,
      right: false,
      confirm: false,
      back: false,
      tabPrev: false,
      tabNext: false,
    };

    // Keyboard smoothed axes and virtual throttle
    this.kbThrottle = 0;
    this.kbYaw = 0;
    this.kbPitch = 0;
    this.kbRoll = 0;

    // Gamepad tracking
    this.activeGamepadIndex = null;
    this.gamepadName = null;
    this.prevButtons = new Array(24).fill(false);
    this.navHoldTimer = 0;

    // Per-device saved profiles
    this.profiles = this._loadProfiles();

    // Optional Chrome/Edge WebHID fallback
    this.webhid = new WebHIDController();

    // Live raw snapshot for debug panel and Bind Sticks wizard
    this.lastRawAxes = [];
    this.lastRawButtons = [];
    this.lastDeviceId = '';
    this.lastDeviceName = 'Keyboard';
    this.lastInputBackend = 'keyboard'; // 'keyboard' | 'gamepad' | 'webhid'
    this.lastProfileSource = 'preset';
    this.lastActiveProfile = CONTROLLER_PRESETS.dualsense;

    // Bind Sticks wizard state
    this.wizard = {
      active: false,
      stepIdx: 0,
      baseline: [],
      candidateAxis: -1,
      candidateSign: 1,
      candidateHold: 0,
      usedAxes: new Set(),
      draft: null,
      deviceId: '',
      deviceName: '',
      statusText: '',
    };

    this.state = {
      throttle: 0,
      yaw: 0,
      pitch: 0,
      roll: 0,
      fire: false,
      source: 'keyboard',
      controllerName: 'Keyboard',
      gamepadConnected: false,
      actions: { ...this.pendingActions },
      nav: { ...this.pendingNav },
      editor: {
        keys: this.keys,
        acts: { ...this.pendingEditor },
        pad: { lx: 0, ly: 0, rx: 0, ry: 0, l2: 0, r2: 0 },
      },
    };

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onContextMenu = this._onContextMenu.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onGamepadConnected = this._onGamepadConnected.bind(this);
    this._onGamepadDisconnected = this._onGamepadDisconnected.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('gamepadconnected', this._onGamepadConnected);
    window.addEventListener('gamepaddisconnected', this._onGamepadDisconnected);

    this._scanGamepads();
  }

  _loadProfiles() {
    try {
      const raw = window.localStorage.getItem(PROFILES_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  _saveProfiles() {
    try {
      window.localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(this.profiles));
    } catch {
      // Ignore storage errors
    }
  }

  applySettings(settings) {
    this.deadzone = settings.deadzone;
    this.invertYaw = Boolean(settings.invertYaw);
    this.invertPitch = Boolean(settings.invertPitch);
    this.controllerPreset = settings.controllerPreset || 'auto';
    const cls = getDroneClass(settings.droneId);
    this.kbHoverThrottle = Math.max(0.26, cls.hoverThrottle - 0.005);
  }

  setMenuActive(active) {
    this.menuActive = Boolean(active);
  }

  setPhotoModeActive(active) {
    this.photoModeActive = Boolean(active);
  }

  setEditorModeActive(active) {
    this.editorModeActive = Boolean(active);
  }

  setThrottleLocked(locked) {
    this.throttleLocked = Boolean(locked);
    if (this.throttleLocked) {
      this.kbThrottle = 0;
    }
  }

  resetKeyboardThrottle() {
    this.kbThrottle = 0;
  }

  _resolveProfile(deviceId, gpMapping) {
    if (deviceId && this.profiles[deviceId]) {
      return { profile: this.profiles[deviceId], source: 'custom' };
    }
    if (this.controllerPreset && this.controllerPreset !== 'auto' && CONTROLLER_PRESETS[this.controllerPreset]) {
      return { profile: CONTROLLER_PRESETS[this.controllerPreset], source: `preset:${this.controllerPreset}` };
    }
    if (isDJIDeviceId(deviceId)) {
      return { profile: CONTROLLER_PRESETS['dji-rc2'], source: 'auto:dji-rc2' };
    }
    if (gpMapping === 'standard') {
      return { profile: CONTROLLER_PRESETS.dualsense, source: 'auto:dualsense' };
    }
    return { profile: CONTROLLER_PRESETS['generic-rc'], source: 'auto:generic-rc' };
  }

  saveDeviceProfile(deviceId, profile) {
    if (!deviceId || !profile) return;
    this.profiles[deviceId] = { ...profile };
    this._saveProfiles();
  }

  clearDeviceProfile(deviceId = this.lastDeviceId) {
    if (!deviceId || !this.profiles[deviceId]) return;
    delete this.profiles[deviceId];
    this._saveProfiles();
  }

  updateCurrentProfileField(field, value) {
    const id = this.lastDeviceId;
    if (!id) return;
    const base = this.profiles[id] ? { ...this.profiles[id] } : { ...this.lastActiveProfile };
    base[field] = value;
    this.saveDeviceProfile(id, base);
  }

  // Interactive Bind Sticks Wizard
  startBindWizard() {
    if (!this.lastDeviceId || this.lastInputBackend === 'keyboard') {
      return { ok: false, error: 'Connect a controller via USB/Bluetooth or WebHID first.' };
    }
    this.wizard = {
      active: true,
      stepIdx: 0,
      baseline: [...this.lastRawAxes],
      candidateAxis: -1,
      candidateSign: 1,
      candidateHold: 0,
      usedAxes: new Set(),
      draft: {
        ...this.lastActiveProfile,
        name: `${this.lastDeviceName} (Custom)`,
      },
      deviceId: this.lastDeviceId,
      deviceName: this.lastDeviceName,
      statusText: 'Hold sticks steady and click Capture Baseline.',
    };
    return { ok: true };
  }

  captureWizardBaseline() {
    if (!this.wizard.active) return;
    this.wizard.baseline = [...this.lastRawAxes];
    this.wizard.stepIdx = 1;
    this.wizard.candidateAxis = -1;
    this.wizard.candidateHold = 0;
    this.wizard.usedAxes.clear();
    this.wizard.statusText = 'Waiting for throttle movement...';
  }

  toggleWizardThrottleCentering() {
    if (!this.wizard.active || !this.wizard.draft) return;
    this.wizard.draft.throttleCentering = !this.wizard.draft.throttleCentering;
  }

  toggleWizardInvert(channel) {
    if (!this.wizard.active || !this.wizard.draft) return;
    const key = `${channel}Invert`;
    this.wizard.draft[key] = !this.wizard.draft[key];
  }

  finishBindWizard() {
    if (!this.wizard.active || !this.wizard.draft) return false;
    this.saveDeviceProfile(this.wizard.deviceId, this.wizard.draft);
    this.wizard.active = false;
    return true;
  }

  cancelBindWizard() {
    this.wizard.active = false;
  }

  getBindWizardState() {
    const step = WIZARD_STEPS[this.wizard.stepIdx] || WIZARD_STEPS[0];
    return {
      active: this.wizard.active,
      stepIdx: this.wizard.stepIdx,
      step,
      draft: this.wizard.draft,
      deviceName: this.wizard.deviceName,
      candidateAxis: this.wizard.candidateAxis,
      candidateHold: this.wizard.candidateHold,
      statusText: this.wizard.statusText,
    };
  }

  _updateBindWizard(dt, rawAxes) {
    if (!this.wizard.active) return;
    const step = WIZARD_STEPS[this.wizard.stepIdx];
    if (!step || step.id === 'center' || step.id === 'confirm') return;

    let bestAxis = -1;
    let bestDelta = 0;
    let bestDiff = 0;

    for (let i = 0; i < rawAxes.length; i += 1) {
      if (this.wizard.usedAxes.has(i)) continue;
      const base = this.wizard.baseline[i] ?? 0;
      const diff = rawAxes[i] - base;
      const mag = Math.abs(diff);
      if (mag > bestDelta) {
        bestDelta = mag;
        bestAxis = i;
        bestDiff = diff;
      }
    }

    if (bestAxis >= 0 && bestDelta > 0.34) {
      const sign = bestDiff >= 0 ? 1 : -1;
      if (this.wizard.candidateAxis === bestAxis && this.wizard.candidateSign === sign) {
        this.wizard.candidateHold += dt;
      } else {
        this.wizard.candidateAxis = bestAxis;
        this.wizard.candidateSign = sign;
        this.wizard.candidateHold = 0;
      }
      this.wizard.statusText = `Detected Axis ${bestAxis} (${sign > 0 ? '+' : '-'}), hold steady...`;

      if (this.wizard.candidateHold >= 0.38) {
        const d = this.wizard.draft;
        const invert = sign < 0;
        if (step.id === 'throttle') {
          d.throttleAxis = bestAxis;
          d.throttleInvert = invert;
          // Auto-infer non-centering throttle if baseline sat near -0.85 or +0.85
          const baseVal = this.wizard.baseline[bestAxis] ?? 0;
          d.throttleCentering = Math.abs(baseVal) < 0.45;
        } else if (step.id === 'yaw') {
          d.yawAxis = bestAxis;
          d.yawInvert = invert;
        } else if (step.id === 'pitch') {
          d.pitchAxis = bestAxis;
          d.pitchInvert = invert;
        } else if (step.id === 'roll') {
          d.rollAxis = bestAxis;
          d.rollInvert = invert;
        }
        this.wizard.usedAxes.add(bestAxis);
        this.wizard.stepIdx += 1;
        this.wizard.candidateAxis = -1;
        this.wizard.candidateHold = 0;
        this.wizard.statusText =
          this.wizard.stepIdx < WIZARD_STEPS.length - 1
            ? `Bound ${step.id.toUpperCase()} to Axis ${bestAxis}. Next control...`
            : 'All 4 sticks bound. Review preview and click Save Profile.';
      }
    } else {
      this.wizard.candidateHold = Math.max(0, this.wizard.candidateHold - dt * 2);
      this.wizard.statusText = `Move ${step.id.toUpperCase()} firmly to detect axis...`;
    }
  }

  _fireGesture() {
    if (this.gestureFired) return;
    this.gestureFired = true;
    if (this.onFirstGesture) this.onFirstGesture();
  }

  _onPointerDown(event) {
    this._fireGesture();
    if (
      event?.target?.id === 'sim-canvas' &&
      !this.menuActive &&
      !this.editorModeActive &&
      !this.photoModeActive
    ) {
      if (event.button === 0) {
        this.mouseFireHeld = true;
      } else if (event.button === 2) {
        this.pendingActions.fireSecondary = true;
      } else if (event.button === 1) {
        this.pendingActions.deployFlares = true;
      }
    }
  }

  _onPointerUp() {
    this.mouseFireHeld = false;
  }

  _onContextMenu(event) {
    if (
      event?.target?.id === 'sim-canvas' &&
      !this.menuActive &&
      !this.editorModeActive &&
      !this.photoModeActive
    ) {
      event.preventDefault();
    }
  }

  _onKeyDown(event) {
    this._fireGesture();

    // Do not intercept typing inside text inputs or selects (e.g., Ghost/Course share codes, Course name)
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (event.code === 'Escape') {
        event.target.blur();
      }
      return;
    }

    const code = event.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space' ||
      code === 'Tab'
    ) {
      event.preventDefault();
    }

    if (this.photoModeActive) {
      if (!event.repeat && (code === 'KeyF' || code === 'Escape')) {
        this.pendingActions.togglePhoto = true;
      } else if (!event.repeat && code === 'KeyH') {
        this.pendingActions.togglePhotoHud = true;
      }
      this.keys.add(code);
      return;
    }

    if (this.editorModeActive) {
      if ((event.metaKey || event.ctrlKey) && code === 'KeyS') {
        event.preventDefault();
        this.pendingEditor.save = true;
        return;
      }
      if (!event.repeat && (code === 'KeyB' || code === 'Escape')) this.pendingEditor.exit = true;
      else if (!event.repeat && code === 'Enter') this.pendingEditor.testRace = true;
      else if (code === 'BracketLeft') this.pendingEditor.prevTarget = true;
      else if (code === 'BracketRight') this.pendingEditor.nextTarget = true;
      else if (!event.repeat && code === 'Digit0') this.pendingEditor.pickSpawn = true;
      else if (!event.repeat && code === 'Space') this.pendingEditor.toggleMode = true;
      else if (!event.repeat && (code === 'KeyN' || code === 'Equal')) this.pendingEditor.addGate = true;
      else if (!event.repeat && (code === 'Delete' || code === 'Backspace')) this.pendingEditor.deleteGate = true;
      else if (!event.repeat && code === 'KeyG') this.pendingEditor.snapToCam = true;
      else if (!event.repeat && code === 'KeyU') this.pendingEditor.flipDir = true;
      else if (code === 'ArrowUp') this.pendingEditor.nudgeUp = true;
      else if (code === 'ArrowDown') this.pendingEditor.nudgeDown = true;
      else if (code === 'ArrowLeft') this.pendingEditor.nudgeLeft = true;
      else if (code === 'ArrowRight') this.pendingEditor.nudgeRight = true;
      else if (code === 'KeyR' || code === 'PageUp') this.pendingEditor.raiseY = true;
      else if (code === 'KeyF' || code === 'PageDown') this.pendingEditor.lowerY = true;
      else if (code === 'Comma' || code === 'KeyZ') this.pendingEditor.yawLeft = true;
      else if (code === 'Period' || code === 'KeyX') this.pendingEditor.yawRight = true;
      else if (code === 'KeyY') this.pendingEditor.pitchUp = true;
      else if (code === 'KeyH') this.pendingEditor.pitchDown = true;
      else if (!event.repeat && code === 'KeyM') this.pendingActions.toggleAudio = true;
      this.keys.add(code);
      return;
    }

    if (this.menuActive) {
      if (code === 'ArrowUp' || code === 'KeyW') this.pendingNav.up = true;
      else if (code === 'ArrowDown' || code === 'KeyS') this.pendingNav.down = true;
      else if (code === 'ArrowLeft' || code === 'KeyA') this.pendingNav.left = true;
      else if (code === 'ArrowRight' || code === 'KeyD') this.pendingNav.right = true;
      else if (!event.repeat && code === 'KeyQ') this.pendingNav.tabPrev = true;
      else if (!event.repeat && code === 'KeyE') this.pendingNav.tabNext = true;
      else if (!event.repeat && (code === 'Enter' || code === 'Space')) this.pendingNav.confirm = true;
      else if (!event.repeat && (code === 'Escape' || code === 'KeyO' || code === 'Tab')) {
        this.pendingNav.back = true;
      } else if (!event.repeat && code === 'KeyP') {
        this.pendingActions.togglePause = true;
      } else if (!event.repeat && code === 'KeyM') {
        this.pendingActions.toggleAudio = true;
      } else if (!event.repeat && code === 'KeyU') {
        this.pendingActions.toggleLobby = true;
      }
      return;
    }

    if (!event.repeat) {
      if (code === 'Digit1') this.pendingActions.toggleMode = true;
      else if (code === 'KeyR') this.pendingActions.resetPad = true;
      else if (code === 'KeyT' || code === 'Backspace') this.pendingActions.restartCourse = true;
      else if (code === 'KeyC') this.pendingActions.toggleCamera = true;
      else if (code === 'KeyP' || code === 'Escape') this.pendingActions.togglePause = true;
      else if (code === 'KeyM') this.pendingActions.toggleAudio = true;
      else if (code === 'KeyO' || code === 'Tab') this.pendingActions.toggleSettings = true;
      else if (code === 'KeyG') this.pendingActions.toggleSchool = true;
      else if (code === 'KeyV') this.pendingActions.toggleReplay = true;
      else if (code === 'KeyF') this.pendingActions.togglePhoto = true;
      else if (code === 'KeyB') this.pendingActions.toggleEditor = true;
      else if (code === 'KeyL') this.pendingActions.openProgress = true;
      else if (code === 'KeyK') this.pendingActions.toggleBlackboxOsd = true;
      else if (code === 'KeyI') this.pendingActions.toggleFlightHud = true;
      else if (code === 'KeyU') this.pendingActions.toggleLobby = true;
      else if (code === 'KeyQ') this.pendingActions.fireSecondary = true;
      else if (code === 'KeyE') this.pendingActions.deployFlares = true;
      else if (code === 'KeyX') this.pendingActions.toggleVtol = true;
      else if (code >= 'Digit2' && code <= 'Digit6') {
        this.pendingActions.quickSwapIndex = Number(code.slice(5)) - 2;
      }
    }

    this.keys.add(code);
  }

  _onKeyUp(event) {
    this.keys.delete(event.code);
  }

  _onBlur() {
    this.keys.clear();
    this.mouseFireHeld = false;
  }

  _onGamepadConnected(event) {
    const gp = event.gamepad;
    if (!gp) return;
    this.activeGamepadIndex = gp.index;
    this.gamepadName = cleanControllerName(gp.id);
    this.prevButtons.fill(false);
  }

  _onGamepadDisconnected(event) {
    if (event.gamepad && event.gamepad.index === this.activeGamepadIndex) {
      this.activeGamepadIndex = null;
      this.gamepadName = null;
      this.prevButtons.fill(false);
      this._scanGamepads();
    }
  }

  _scanGamepads() {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    if (!pads) return null;

    if (this.activeGamepadIndex !== null && pads[this.activeGamepadIndex]) {
      return pads[this.activeGamepadIndex];
    }

    let fallback = null;
    for (let i = 0; i < pads.length; i += 1) {
      const gp = pads[i];
      if (!gp || !gp.connected) continue;
      if (gp.mapping === 'standard') {
        this.activeGamepadIndex = gp.index;
        this.gamepadName = cleanControllerName(gp.id);
        return gp;
      }
      if (!fallback) fallback = gp;
    }

    if (fallback) {
      this.activeGamepadIndex = fallback.index;
      this.gamepadName = cleanControllerName(fallback.id);
      return fallback;
    }

    this.activeGamepadIndex = null;
    this.gamepadName = null;
    return null;
  }

  _isButtonPressed(buttons, index) {
    const btn = buttons[index];
    if (typeof btn === 'boolean') return btn;
    return Boolean(btn && (btn.pressed || btn.value > 0.5));
  }

  _isButtonRising(buttons, index) {
    const pressed = this._isButtonPressed(buttons, index);
    const wasPressed = Boolean(this.prevButtons[index]);
    return pressed && !wasPressed;
  }

  _mapSticksWithProfile(rawAxes, profile) {
    const rawThr = rawAxes[profile.throttleAxis] ?? 0;
    const rawYaw = rawAxes[profile.yawAxis] ?? 0;
    const rawPit = rawAxes[profile.pitchAxis] ?? 0;
    const rawRol = rawAxes[profile.rollAxis] ?? 0;

    const signedThr = rawThr * (profile.throttleInvert ? -1 : 1);
    let throttle;
    if (profile.throttleCentering === false) {
      // Non-centering RC throttle (DJI RC2, EdgeTX): full linear travel [-1..+1] -> [0..1]
      const linear = (signedThr + 1) * 0.5;
      throttle = linear <= 0.025 ? 0 : Math.min(1, (linear - 0.025) / 0.975);
    } else {
      const thrDz = applyDeadzone(signedThr, this.deadzone);
      throttle = Math.max(0, Math.min(1, (thrDz + 1) * 0.5));
    }

    const yawSign = (profile.yawInvert ? -1 : 1) * (this.invertYaw ? -1 : 1);
    const pitchSign = (profile.pitchInvert ? -1 : 1) * (this.invertPitch ? -1 : 1);
    const rollSign = profile.rollInvert ? -1 : 1;

    const yaw = applyDeadzone(rawYaw, this.deadzone) * yawSign;
    const pitch = applyDeadzone(rawPit, this.deadzone) * pitchSign;
    const roll = applyDeadzone(rawRol, this.deadzone) * rollSign;

    return { throttle, yaw, pitch, roll };
  }

  poll(dt) {
    const actions = { ...this.pendingActions };
    const nav = { ...this.pendingNav };
    const editorActs = { ...this.pendingEditor };
    const editorPad = { lx: 0, ly: 0, rx: 0, ry: 0, l2: 0, r2: 0 };

    for (const key of Object.keys(this.pendingActions)) {
      this.pendingActions[key] = key === 'quickSwapIndex' ? -1 : false;
    }
    if (this.testSecondaryTrigger) {
      actions.fireSecondary = true;
      this.testSecondaryTrigger = false;
    }
    if (this.testFlareTrigger) {
      actions.deployFlares = true;
      this.testFlareTrigger = false;
    }
    if (this.testVtolToggle) {
      actions.toggleVtol = true;
      this.testVtolToggle = false;
    }
    for (const key of Object.keys(this.pendingNav)) this.pendingNav[key] = false;
    for (const key of Object.keys(this.pendingEditor)) this.pendingEditor[key] = false;

    const flightBlocked = this.menuActive || this.photoModeActive || this.editorModeActive;
    const kbUp = !flightBlocked && this.keys.has('KeyW');
    const kbDown = !flightBlocked && this.keys.has('KeyS');
    const kbYawTarget = !flightBlocked
      ? (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0)
      : 0;
    const kbPitchTarget = !flightBlocked
      ? (this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('ArrowDown') ? 1 : 0)
      : 0;
    const kbRollTarget = !flightBlocked
      ? (this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('ArrowLeft') ? 1 : 0)
      : 0;
    const kbFlightActive =
      kbUp || kbDown || kbYawTarget !== 0 || kbPitchTarget !== 0 || kbRollTarget !== 0;

    if (!flightBlocked) {
      if (kbUp && !kbDown) {
        const kick = Math.max(0.24, this.kbHoverThrottle - 0.06);
        if (this.kbThrottle < kick) this.kbThrottle = Math.min(kick, this.kbThrottle + dt * 3.5);
        this.kbThrottle = Math.min(1, this.kbThrottle + dt * INPUT.kbThrottleRiseRate);
      } else if (kbDown && !kbUp) {
        this.kbThrottle = Math.max(0, this.kbThrottle - dt * INPUT.kbThrottleFallRate);
      } else if (this.kbThrottle > 0.12) {
        const diff = this.kbHoverThrottle - this.kbThrottle;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * INPUT.kbThrottleReturnRate);
        this.kbThrottle += step;
      } else {
        this.kbThrottle = 0;
      }
    }

    const ramp = Math.min(1, dt * INPUT.kbStickRampRate);
    this.kbYaw += (kbYawTarget - this.kbYaw) * ramp;
    this.kbPitch += (kbPitchTarget - this.kbPitch) * ramp;
    this.kbRoll += (kbRollTarget - this.kbRoll) * ramp;

    let throttle = this.kbThrottle;
    let yaw = this.kbYaw * (this.invertYaw ? -1 : 1);
    let pitch = this.kbPitch * (this.invertPitch ? -1 : 1);
    let roll = this.kbRoll;
    let source = 'keyboard';
    let controllerName = 'Keyboard';
    let gamepadConnected = false;
    let gamepadFire = false;

    // Prioritize WebHID if explicitly connected by user (bypasses Chrome Gamepad API DJI bug),
    // otherwise standard Gamepad API stays the zero-click default path.
    const useWebHID = this.webhid.connected && this.webhid.axes.length >= 2;
    const gp = useWebHID ? null : this._scanGamepads();

    if (useWebHID || gp) {
      const rawAxes = useWebHID ? this.webhid.axes : Array.from(gp.axes || []);
      const rawButtons = useWebHID ? this.webhid.buttons : gp.buttons || [];
      const deviceId = useWebHID ? this.webhid.deviceId : gp.id;
      const gpMapping = useWebHID ? 'webhid' : gp.mapping;

      this.lastRawAxes = rawAxes;
      this.lastRawButtons = Array.from({ length: Math.min(rawButtons.length, 24) }, (_, i) =>
        this._isButtonPressed(rawButtons, i)
      );
      this.lastDeviceId = deviceId;
      this.lastDeviceName = useWebHID ? this.webhid.deviceName : cleanControllerName(gp.id);
      this.lastInputBackend = useWebHID ? 'webhid' : 'gamepad';

      for (let i = 0; i < Math.min(rawButtons.length, 18); i += 1) {
        if (this._isButtonPressed(rawButtons, i)) {
          this._fireGesture();
          break;
        }
      }

      if (this.wizard.active) {
        this._updateBindWizard(dt, rawAxes);
      }

      // Menu & flight buttons (standard Gamepad API mappings preserved identically)
      if (!useWebHID) {
        if (this.menuActive) {
          if (this._isButtonRising(rawButtons, GP_BUTTON.DPAD_UP)) nav.up = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.DPAD_DOWN)) nav.down = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.DPAD_LEFT)) nav.left = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.DPAD_RIGHT)) nav.right = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.CROSS)) nav.confirm = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.CIRCLE)) nav.back = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.L1)) nav.tabPrev = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.R1)) nav.tabNext = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.OPTIONS)) actions.togglePause = true;

          const holdL = this._isButtonPressed(rawButtons, GP_BUTTON.DPAD_LEFT);
          const holdR = this._isButtonPressed(rawButtons, GP_BUTTON.DPAD_RIGHT);
          if (holdL || holdR) {
            this.navHoldTimer += dt;
            if (this.navHoldTimer > 0.34) {
              this.navHoldTimer = 0.25;
              if (holdL) nav.left = true;
              if (holdR) nav.right = true;
            }
          } else {
            this.navHoldTimer = 0;
          }
        } else if (this.editorModeActive) {
          if (this._isButtonRising(rawButtons, GP_BUTTON.L1)) editorActs.prevTarget = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.R1)) editorActs.nextTarget = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.CIRCLE)) editorActs.toggleMode = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.CROSS)) editorActs.addGate = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.TRIANGLE)) editorActs.raiseY = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.SQUARE)) editorActs.lowerY = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.TOUCHPAD) || this._isButtonRising(rawButtons, GP_BUTTON.SHARE)) {
            editorActs.snapToCam = true;
          }
          if (this._isButtonRising(rawButtons, GP_BUTTON.OPTIONS)) editorActs.testRace = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.DPAD_UP)) editorActs.nudgeUp = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.DPAD_DOWN)) editorActs.nudgeDown = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.DPAD_LEFT)) editorActs.nudgeLeft = true;
          if (this._isButtonRising(rawButtons, GP_BUTTON.DPAD_RIGHT)) editorActs.nudgeRight = true;

          // Analog sticks & triggers fly the editor camera smoothly
          editorPad.lx = applyDeadzone(rawAxes[0] ?? 0, this.deadzone);
          editorPad.ly = applyDeadzone(rawAxes[1] ?? 0, this.deadzone);
          editorPad.rx = applyDeadzone(rawAxes[2] ?? 0, this.deadzone);
          editorPad.ry = applyDeadzone(rawAxes[3] ?? 0, this.deadzone);
          editorPad.l2 = rawButtons[GP_BUTTON.L2]?.value ?? (this._isButtonPressed(rawButtons, GP_BUTTON.L2) ? 1 : 0);
          editorPad.r2 = rawButtons[GP_BUTTON.R2]?.value ?? (this._isButtonPressed(rawButtons, GP_BUTTON.R2) ? 1 : 0);
        } else if (!this.photoModeActive) {
          if (this._isButtonRising(rawButtons, GP_BUTTON.CIRCLE) || this._isButtonRising(rawButtons, GP_BUTTON.TRIANGLE)) {
            actions.toggleMode = true;
          }
          if (this._isButtonRising(rawButtons, GP_BUTTON.SQUARE) || this._isButtonRising(rawButtons, GP_BUTTON.R1)) {
            actions.resetPad = true;
          }
          if (this._isButtonRising(rawButtons, GP_BUTTON.L1) || this._isButtonRising(rawButtons, GP_BUTTON.CROSS)) {
            actions.restartCourse = true;
          }
          if (this._isButtonRising(rawButtons, GP_BUTTON.OPTIONS)) {
            actions.togglePause = true;
          }
          if (this._isButtonRising(rawButtons, GP_BUTTON.TOUCHPAD) || this._isButtonRising(rawButtons, GP_BUTTON.SHARE)) {
            actions.toggleCamera = true;
          }
          if (this._isButtonRising(rawButtons, GP_BUTTON.DPAD_UP)) {
            actions.toggleSettings = true;
          }
          if (this._isButtonRising(rawButtons, GP_BUTTON.DPAD_DOWN)) {
            actions.toggleEditor = true;
          }
          if (this._isButtonRising(rawButtons, GP_BUTTON.DPAD_RIGHT)) {
            actions.toggleBlackboxOsd = true;
          }
          const l2Val = rawButtons[GP_BUTTON.L2]?.value ?? 0;
          const l2Now = l2Val > 0.35 || this._isButtonPressed(rawButtons, GP_BUTTON.L2);
          if (l2Now && !this.prevL2Pressed) {
            actions.fireSecondary = true;
          }
          this.prevL2Pressed = l2Now;
          if (this._isButtonRising(rawButtons, GP_BUTTON.L3) || this._isButtonRising(rawButtons, GP_BUTTON.DPAD_LEFT)) {
            actions.deployFlares = true;
          }
          if (this._isButtonRising(rawButtons, GP_BUTTON.R3)) {
            actions.toggleVtol = true;
          }
          const r2Val = rawButtons[GP_BUTTON.R2]?.value ?? 0;
          if (r2Val > 0.25 || this._isButtonPressed(rawButtons, GP_BUTTON.R2)) {
            gamepadFire = true;
          }
        }
      }

      const len = Math.min(rawButtons.length, this.prevButtons.length);
      for (let i = 0; i < len; i += 1) {
        this.prevButtons[i] = this._isButtonPressed(rawButtons, i);
      }

      const resolved = this._resolveProfile(deviceId, gpMapping);
      const activeProfile =
        this.wizard.active && this.wizard.draft ? this.wizard.draft : resolved.profile;
      this.lastActiveProfile = activeProfile;
      this.lastProfileSource = resolved.source;

      const mapped = this._mapSticksWithProfile(rawAxes, activeProfile);
      gamepadConnected = true;
      controllerName = this.lastDeviceName;

      if (!kbFlightActive) {
        throttle = mapped.throttle;
        yaw = mapped.yaw;
        pitch = mapped.pitch;
        roll = mapped.roll;
        source = useWebHID ? 'webhid' : 'gamepad';
      }
    } else {
      this.lastRawAxes = [];
      this.lastRawButtons = [];
      this.lastDeviceId = '';
      this.lastDeviceName = 'Keyboard';
      this.lastInputBackend = 'keyboard';
    }

    this.state.throttle = this.throttleLocked ? 0 : throttle;
    this.state.yaw = yaw;
    this.state.pitch = pitch;
    this.state.roll = roll;
    this.state.fire =
      !this.menuActive &&
      !this.editorModeActive &&
      !this.photoModeActive &&
      !this.throttleLocked &&
      (this.keys.has('Space') || this.mouseFireHeld || gamepadFire || this.testFireHeld);
    this.state.source = source;
    this.state.gamepadConnected = gamepadConnected;
    this.state.controllerName = controllerName;
    this.state.actions = actions;
    this.state.nav = nav;
    this.state.editor = { keys: this.keys, acts: editorActs, pad: editorPad };

    return this.state;
  }

  getDebugSnapshot() {
    const pads = [];
    if (typeof navigator !== 'undefined' && navigator.getGamepads) {
      const list = navigator.getGamepads() || [];
      for (let i = 0; i < list.length; i += 1) {
        const g = list[i];
        if (!g || !g.connected) continue;
        pads.push({
          index: g.index,
          id: g.id,
          mapping: g.mapping || 'non-standard',
          axesCount: g.axes.length,
          buttonsCount: g.buttons.length,
        });
      }
    }

    // Detect likely Chromium Issue #40237333 (DJI pad over Gamepad API with >=2 axes pinned at extreme edge)
    let pinnedCount = 0;
    for (let i = 0; i < Math.min(4, this.lastRawAxes.length); i += 1) {
      if (Math.abs(this.lastRawAxes[i]) >= 0.985) pinnedCount += 1;
    }
    const stuckAxisWarning =
      this.lastInputBackend === 'gamepad' && isDJIDeviceId(this.lastDeviceId) && pinnedCount >= 2;

    return {
      backend: this.lastInputBackend,
      deviceId: this.lastDeviceId,
      deviceName: this.lastDeviceName,
      profileSource: this.lastProfileSource,
      profile: this.lastActiveProfile,
      hasCustomProfile: Boolean(this.lastDeviceId && this.profiles[this.lastDeviceId]),
      rawAxes: this.lastRawAxes,
      rawButtons: this.lastRawButtons,
      mapped: {
        throttle: this.state.throttle,
        yaw: this.state.yaw,
        pitch: this.state.pitch,
        roll: this.state.roll,
      },
      gamepads: pads,
      webhid: this.webhid.getDebugInfo(),
      stuckAxisWarning,
      wizard: this.getBindWizardState(),
    };
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('gamepadconnected', this._onGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this._onGamepadDisconnected);
  }
}
