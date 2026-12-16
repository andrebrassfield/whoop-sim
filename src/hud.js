// Minimal dark telemetry HUD + optional Web Audio prop buzz synthesizer.

import { formatLapTime } from './race.js';

export class PropAudio {
  constructor() {
    this.ctx = null;
    this.oscA = null;
    this.oscB = null;
    this.gain = null;
    this.enabled = false;
  }

  toggle() {
    if (!this.enabled) {
      this._start();
    } else {
      this.enabled = false;
      if (this.gain && this.ctx) {
        this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      }
    }
    return this.enabled;
  }

  _start() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 620;
      filter.Q.value = 1.4;

      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;

      this.oscA = this.ctx.createOscillator();
      this.oscA.type = 'sawtooth';
      this.oscA.frequency.value = 180;

      this.oscB = this.ctx.createOscillator();
      this.oscB.type = 'triangle';
      this.oscB.frequency.value = 365;

      this.oscA.connect(filter);
      this.oscB.connect(filter);
      filter.connect(this.gain);
      this.gain.connect(this.ctx.destination);
      this.oscA.start();
      this.oscB.start();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    this.enabled = true;
  }

  update(throttle, paused) {
    if (!this.ctx || !this.gain) return;
    if (!this.enabled || paused) {
      this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      return;
    }
    const baseHz = 155 + throttle * 520;
    this.oscA.frequency.setTargetAtTime(baseHz, this.ctx.currentTime, 0.03);
    this.oscB.frequency.setTargetAtTime(baseHz * 2.03, this.ctx.currentTime, 0.03);
    const vol = throttle > 0.04 ? 0.015 + throttle * 0.045 : 0.004;
    this.gain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.04);
  }
}

export class HudController {
  constructor() {
    this.elConnection = document.getElementById('hud-connection');
    this.elConnectionDot = document.getElementById('hud-connection-dot');
    this.elMode = document.getElementById('hud-mode');
    this.elCamera = document.getElementById('hud-camera');
    this.elGate = document.getElementById('hud-gate');
    this.elLapCurrent = document.getElementById('hud-lap-current');
    this.elLapBest = document.getElementById('hud-lap-best');
    this.elSpeed = document.getElementById('hud-speed');
    this.elThrottleFill = document.getElementById('hud-throttle-fill');
    this.elThrottleText = document.getElementById('hud-throttle-text');
    this.elBanner = document.getElementById('hud-banner');
    this.elPause = document.getElementById('pause-overlay');
    this.elCrosshair = document.getElementById('fpv-reticle');
    this.elStickL = document.getElementById('stick-dot-left');
    this.elStickR = document.getElementById('stick-dot-right');

    this._lastConnText = '';
    this._lastMode = '';
    this._lastCam = '';
    this._lastGate = '';
    this._lastBest = '';
  }

  update({ inputState, physics, race, cameraMode, paused }) {
    // Connection chip
    const connText = inputState.controllerName;
    if (connText !== this._lastConnText) {
      this._lastConnText = connText;
      this.elConnection.textContent = connText;
      this.elConnectionDot.classList.toggle('connected', inputState.gamepadConnected);
    }

    // Mode pill
    const modeLabel = physics.mode === 'angle' ? 'ANGLE' : 'ACRO';
    if (modeLabel !== this._lastMode) {
      this._lastMode = modeLabel;
      this.elMode.textContent = modeLabel;
      this.elMode.dataset.mode = physics.mode;
    }

    // Camera pill
    const camLabel = cameraMode.toUpperCase();
    if (camLabel !== this._lastCam) {
      this._lastCam = camLabel;
      this.elCamera.textContent = camLabel;
      this.elCrosshair.hidden = cameraMode !== 'fpv';
    }

    // Gate & lap readouts
    const gateLabel = `${race.nextGateIndex + 1} / ${race.gates.length}`;
    if (gateLabel !== this._lastGate) {
      this._lastGate = gateLabel;
      this.elGate.textContent = gateLabel;
    }

    this.elLapCurrent.textContent = race.lapRunning
      ? formatLapTime(race.currentLapMs)
      : '00:00.00';

    const bestLabel = formatLapTime(race.bestLapMs);
    if (bestLabel !== this._lastBest) {
      this._lastBest = bestLabel;
      this.elLapBest.textContent = bestLabel;
    }

    // Speed and throttle gauge
    const speedMs = physics.velocity.length();
    this.elSpeed.textContent = `${speedMs.toFixed(1)} m/s`;
    const thrPct = Math.round(physics.throttle * 100);
    this.elThrottleFill.style.height = `${thrPct}%`;
    this.elThrottleText.textContent = `${thrPct}%`;

    // Live Mode 2 stick preview dots
    const lx = inputState.yaw * 14;
    const ly = -(inputState.throttle * 2 - 1) * 14;
    const rx = inputState.roll * 14;
    const ry = -inputState.pitch * 14;
    this.elStickL.style.transform = `translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px)`;
    this.elStickR.style.transform = `translate(${rx.toFixed(1)}px, ${ry.toFixed(1)}px)`;

    // Status banner (crash auto-reset or gate/lap toast)
    if (physics.crashed) {
      this.elBanner.textContent = `Crashed, resetting (${physics.autoResetTimer.toFixed(1)}s) or press R / Square`;
      this.elBanner.classList.add('visible', 'warn');
    } else if (race.flashTimer > 0 && race.lastEventText) {
      this.elBanner.textContent = race.lastEventText;
      this.elBanner.classList.add('visible');
      this.elBanner.classList.remove('warn');
    } else {
      this.elBanner.classList.remove('visible', 'warn');
    }

    // Pause overlay
    this.elPause.hidden = !paused;
  }
}
