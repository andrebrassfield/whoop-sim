// Unified DualSense Gamepad API + Keyboard input pipeline.
// Mode 2 standard FPV layout:
//   Left stick Y (axis 1): throttle (up = high, down = low)
//   Left stick X (axis 0): yaw (right = +1, left = -1)
//   Right stick X (axis 2): roll (right = +1, left = -1)
//   Right stick Y (axis 3): pitch (push forward = +1 nose down, pull back = -1 nose up)

import { INPUT } from './config.js';

// Standard W3C Gamepad button indices for DualSense on macOS Chrome & Safari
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

/**
 * Applies a symmetric deadzone and linearly rescales the remaining range
 * so full stick deflection always hits exact -1.0 or +1.0 (no clipping).
 */
export function applyDeadzone(value, deadzone = INPUT.deadzone) {
  const clamped = Math.max(-1, Math.min(1, value));
  const abs = Math.abs(clamped);
  if (abs <= deadzone) return 0;
  const scaled = (abs - deadzone) / (1 - deadzone);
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
  constructor() {
    this.keys = new Set();
    this.pendingActions = {
      toggleMode: false,
      resetPad: false,
      restartCourse: false,
      togglePause: false,
      toggleCamera: false,
      toggleAudio: false,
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

    this.state = {
      throttle: 0,
      yaw: 0,
      pitch: 0,
      roll: 0,
      source: 'keyboard',
      controllerName: 'Keyboard',
      gamepadConnected: false,
      actions: { ...this.pendingActions },
    };

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onGamepadConnected = this._onGamepadConnected.bind(this);
    this._onGamepadDisconnected = this._onGamepadDisconnected.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('gamepadconnected', this._onGamepadConnected);
    window.addEventListener('gamepaddisconnected', this._onGamepadDisconnected);

    // Check if a controller was already active before page load
    this._scanGamepads();
  }

  resetKeyboardThrottle() {
    this.kbThrottle = 0;
  }

  _onKeyDown(event) {
    const code = event.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      event.preventDefault();
    }

    if (!event.repeat) {
      if (code === 'Digit1') this.pendingActions.toggleMode = true;
      else if (code === 'KeyR') this.pendingActions.resetPad = true;
      else if (code === 'KeyT' || code === 'Backspace') this.pendingActions.restartCourse = true;
      else if (code === 'KeyC') this.pendingActions.toggleCamera = true;
      else if (code === 'KeyP' || code === 'Escape') this.pendingActions.togglePause = true;
      else if (code === 'KeyM') this.pendingActions.toggleAudio = true;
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

  _isButtonRising(gp, index) {
    const btn = gp.buttons[index];
    const pressed = Boolean(btn && (btn.pressed || btn.value > 0.5));
    const wasPressed = Boolean(this.prevButtons[index]);
    return pressed && !wasPressed;
  }

  poll(dt) {
    const actions = {
      toggleMode: this.pendingActions.toggleMode,
      resetPad: this.pendingActions.resetPad,
      restartCourse: this.pendingActions.restartCourse,
      togglePause: this.pendingActions.togglePause,
      toggleCamera: this.pendingActions.toggleCamera,
      toggleAudio: this.pendingActions.toggleAudio,
    };

    // Clear queued keyboard edge events
    for (const key of Object.keys(this.pendingActions)) {
      this.pendingActions[key] = false;
    }

    // Update keyboard flight controls
    const kbUp = this.keys.has('KeyW');
    const kbDown = this.keys.has('KeyS');
    const kbYawTarget = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const kbPitchTarget = (this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('ArrowDown') ? 1 : 0);
    const kbRollTarget = (this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('ArrowLeft') ? 1 : 0);
    const kbFlightActive = kbUp || kbDown || kbYawTarget !== 0 || kbPitchTarget !== 0 || kbRollTarget !== 0;

    if (kbUp && !kbDown) {
      // Jump quickly past idle so liftoff feels responsive on keyboard
      if (this.kbThrottle < 0.48) this.kbThrottle = Math.min(0.48, this.kbThrottle + dt * 3.5);
      this.kbThrottle = Math.min(1, this.kbThrottle + dt * INPUT.kbThrottleRiseRate);
    } else if (kbDown && !kbUp) {
      this.kbThrottle = Math.max(0, this.kbThrottle - dt * INPUT.kbThrottleFallRate);
    } else if (this.kbThrottle > 0.12) {
      // Ease gently toward hover-minus when airborne on keyboard
      const diff = INPUT.kbThrottleHover - this.kbThrottle;
      const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * INPUT.kbThrottleReturnRate);
      this.kbThrottle += step;
    } else {
      this.kbThrottle = 0;
    }

    const ramp = Math.min(1, dt * INPUT.kbStickRampRate);
    this.kbYaw += (kbYawTarget - this.kbYaw) * ramp;
    this.kbPitch += (kbPitchTarget - this.kbPitch) * ramp;
    this.kbRoll += (kbRollTarget - this.kbRoll) * ramp;

    // Poll Gamepad API
    const gp = this._scanGamepads();
    let throttle = this.kbThrottle;
    let yaw = this.kbYaw;
    let pitch = this.kbPitch;
    let roll = this.kbRoll;
    let source = 'keyboard';

    if (gp) {
      // Edge-detected DualSense buttons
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

      // Snapshot button states for next frame's rising-edge detection
      const len = Math.min(gp.buttons.length, this.prevButtons.length);
      for (let i = 0; i < len; i += 1) {
        const b = gp.buttons[i];
        this.prevButtons[i] = Boolean(b && (b.pressed || b.value > 0.5));
      }

      // Read standard Mode 2 axes
      const rawYaw = gp.axes[0] ?? 0;
      const rawThrottleAxis = gp.axes[1] ?? 0;
      const rawRoll = gp.axes[2] ?? 0;
      const rawPitchAxis = gp.axes[3] ?? 0;

      const gpYaw = applyDeadzone(rawYaw);
      // Invert axis 1: pushing left stick up gives -1 -> +1 -> throttle 1.0 (100%)
      const gpThrottleSigned = applyDeadzone(-rawThrottleAxis);
      const gpThrottle = Math.max(0, Math.min(1, (gpThrottleSigned + 1) * 0.5));
      const gpRoll = applyDeadzone(rawRoll);
      // Invert axis 3 per FPV convention: pushing right stick forward gives -1 -> +1 nose down
      const gpPitch = applyDeadzone(-rawPitchAxis);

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

    return this.state;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('gamepadconnected', this._onGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this._onGamepadDisconnected);
  }
}
