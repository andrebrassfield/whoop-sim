// Unified DualSense Gamepad API + Keyboard input pipeline.
// Preserves v1 Mode 2 controller map and keyboard mirror identically, adds
// configurable deadzone / yaw & pitch invert, and controller+keyboard menu nav.

import { INPUT, getDroneClass } from './config.js';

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

export class InputManager {
  constructor({ onFirstGesture } = {}) {
    this.onFirstGesture = onFirstGesture || null;
    this.gestureFired = false;

    this.deadzone = INPUT.deadzone;
    this.invertYaw = false;
    this.invertPitch = false;
    this.kbHoverThrottle = INPUT.kbThrottleHover;
    this.menuActive = false;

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
    };

    this.pendingNav = {
      up: false,
      down: false,
      left: false,
      right: false,
      confirm: false,
      back: false,
    };

    // Keyboard smoothed axes and virtual throttle
    this.kbThrottle = 0;
    this.kbYaw = 0;
    this.kbPitch = 0;
    this.kbRoll = 0;

    // Gamepad tracking
    this.activeGamepadIndex = null;
    this.gamepadName = null;
    this.prevButtons = new Array(20).fill(false);
    this.navHoldTimer = 0;

    this.state = {
      throttle: 0,
      yaw: 0,
      pitch: 0,
      roll: 0,
      source: 'keyboard',
      controllerName: 'Keyboard',
      gamepadConnected: false,
      actions: { ...this.pendingActions },
      nav: { ...this.pendingNav },
    };

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onGamepadConnected = this._onGamepadConnected.bind(this);
    this._onGamepadDisconnected = this._onGamepadDisconnected.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('gamepadconnected', this._onGamepadConnected);
    window.addEventListener('gamepaddisconnected', this._onGamepadDisconnected);

    this._scanGamepads();
  }

  applySettings(settings) {
    this.deadzone = settings.deadzone;
    this.invertYaw = Boolean(settings.invertYaw);
    this.invertPitch = Boolean(settings.invertPitch);
    const cls = getDroneClass(settings.droneId);
    this.kbHoverThrottle = Math.max(0.26, cls.hoverThrottle - 0.005);
  }

  setMenuActive(active) {
    this.menuActive = Boolean(active);
  }

  resetKeyboardThrottle() {
    this.kbThrottle = 0;
  }

  _fireGesture() {
    if (this.gestureFired) return;
    this.gestureFired = true;
    if (this.onFirstGesture) this.onFirstGesture();
  }

  _onPointerDown() {
    this._fireGesture();
  }

  _onKeyDown(event) {
    this._fireGesture();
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

    if (this.menuActive) {
      if (code === 'ArrowUp' || code === 'KeyW') this.pendingNav.up = true;
      else if (code === 'ArrowDown' || code === 'KeyS') this.pendingNav.down = true;
      else if (code === 'ArrowLeft' || code === 'KeyA') this.pendingNav.left = true;
      else if (code === 'ArrowRight' || code === 'KeyD') this.pendingNav.right = true;
      else if (!event.repeat && (code === 'Enter' || code === 'Space')) this.pendingNav.confirm = true;
      else if (!event.repeat && (code === 'Escape' || code === 'KeyO' || code === 'Tab')) {
        this.pendingNav.back = true;
      } else if (!event.repeat && code === 'KeyP') {
        this.pendingActions.togglePause = true;
      } else if (!event.repeat && code === 'KeyM') {
        this.pendingActions.toggleAudio = true;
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
    }

    this.keys.add(code);
  }

  _onKeyUp(event) {
    this.keys.delete(event.code);
  }

  _onBlur() {
    this.keys.clear();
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

  _isButtonPressed(gp, index) {
    const btn = gp.buttons[index];
    return Boolean(btn && (btn.pressed || btn.value > 0.5));
  }

  _isButtonRising(gp, index) {
    const pressed = this._isButtonPressed(gp, index);
    const wasPressed = Boolean(this.prevButtons[index]);
    return pressed && !wasPressed;
  }

  poll(dt) {
    const actions = { ...this.pendingActions };
    const nav = { ...this.pendingNav };

    for (const key of Object.keys(this.pendingActions)) {
      this.pendingActions[key] = false;
    }
    for (const key of Object.keys(this.pendingNav)) {
      this.pendingNav[key] = false;
    }

    // Keyboard flight axes (paused while menu is open)
    const kbUp = !this.menuActive && this.keys.has('KeyW');
    const kbDown = !this.menuActive && this.keys.has('KeyS');
    const kbYawTarget = !this.menuActive
      ? (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0)
      : 0;
    const kbPitchTarget = !this.menuActive
      ? (this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('ArrowDown') ? 1 : 0)
      : 0;
    const kbRollTarget = !this.menuActive
      ? (this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('ArrowLeft') ? 1 : 0)
      : 0;
    const kbFlightActive =
      kbUp || kbDown || kbYawTarget !== 0 || kbPitchTarget !== 0 || kbRollTarget !== 0;

    if (!this.menuActive) {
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

    // Poll Gamepad API
    const gp = this._scanGamepads();
    let throttle = this.kbThrottle;
    let yaw = this.kbYaw * (this.invertYaw ? -1 : 1);
    let pitch = this.kbPitch * (this.invertPitch ? -1 : 1);
    let roll = this.kbRoll;
    let source = 'keyboard';

    if (gp) {
      // Any button press unlocks Web Audio cleanly
      for (let i = 0; i < Math.min(gp.buttons.length, 18); i += 1) {
        if (this._isButtonPressed(gp, i)) {
          this._fireGesture();
          break;
        }
      }

      if (this.menuActive) {
        // Controller navigation inside Settings / Pause panel
        if (this._isButtonRising(gp, GP_BUTTON.DPAD_UP)) nav.up = true;
        if (this._isButtonRising(gp, GP_BUTTON.DPAD_DOWN)) nav.down = true;
        if (this._isButtonRising(gp, GP_BUTTON.DPAD_LEFT)) nav.left = true;
        if (this._isButtonRising(gp, GP_BUTTON.DPAD_RIGHT)) nav.right = true;
        if (this._isButtonRising(gp, GP_BUTTON.CROSS)) nav.confirm = true;
        if (this._isButtonRising(gp, GP_BUTTON.CIRCLE)) nav.back = true;
        if (this._isButtonRising(gp, GP_BUTTON.OPTIONS)) actions.togglePause = true;

        // Repeatable D-pad left/right when held for smooth slider stepping
        const holdL = this._isButtonPressed(gp, GP_BUTTON.DPAD_LEFT);
        const holdR = this._isButtonPressed(gp, GP_BUTTON.DPAD_RIGHT);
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
      } else {
        // Exact v1 flight button bindings (unchanged!)
        if (this._isButtonRising(gp, GP_BUTTON.CIRCLE) || this._isButtonRising(gp, GP_BUTTON.TRIANGLE)) {
          actions.toggleMode = true;
        }
        if (this._isButtonRising(gp, GP_BUTTON.SQUARE) || this._isButtonRising(gp, GP_BUTTON.R1)) {
          actions.resetPad = true;
        }
        if (this._isButtonRising(gp, GP_BUTTON.L1) || this._isButtonRising(gp, GP_BUTTON.CROSS)) {
          actions.restartCourse = true;
        }
        if (this._isButtonRising(gp, GP_BUTTON.OPTIONS)) {
          actions.togglePause = true;
        }
        if (this._isButtonRising(gp, GP_BUTTON.TOUCHPAD) || this._isButtonRising(gp, GP_BUTTON.SHARE)) {
          actions.toggleCamera = true;
        }
        // D-pad Up opens Settings quickly when flying (unused in v1)
        if (this._isButtonRising(gp, GP_BUTTON.DPAD_UP)) {
          actions.toggleSettings = true;
        }
      }

      // Snapshot button states for rising-edge detection
      const len = Math.min(gp.buttons.length, this.prevButtons.length);
      for (let i = 0; i < len; i += 1) {
        this.prevButtons[i] = this._isButtonPressed(gp, i);
      }

      // Standard Mode 2 axes
      const rawYaw = gp.axes[0] ?? 0;
      const rawThrottleAxis = gp.axes[1] ?? 0;
      const rawRoll = gp.axes[2] ?? 0;
      const rawPitchAxis = gp.axes[3] ?? 0;

      const gpYaw = applyDeadzone(rawYaw, this.deadzone) * (this.invertYaw ? -1 : 1);
      const gpThrottleSigned = applyDeadzone(-rawThrottleAxis, this.deadzone);
      const gpThrottle = Math.max(0, Math.min(1, (gpThrottleSigned + 1) * 0.5));
      const gpRoll = applyDeadzone(rawRoll, this.deadzone);
      const gpPitch = applyDeadzone(-rawPitchAxis, this.deadzone) * (this.invertPitch ? -1 : 1);

      if (!kbFlightActive) {
        throttle = gpThrottle;
        yaw = gpYaw;
        pitch = gpPitch;
        roll = gpRoll;
        source = 'gamepad';
      }
    }

    this.state.throttle = throttle;
    this.state.yaw = yaw;
    this.state.pitch = pitch;
    this.state.roll = roll;
    this.state.source = source;
    this.state.gamepadConnected = Boolean(gp);
    this.state.controllerName = gp ? this.gamepadName : 'Keyboard';
    this.state.actions = actions;
    this.state.nav = nav;

    return this.state;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('gamepadconnected', this._onGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this._onGamepadDisconnected);
  }
}
