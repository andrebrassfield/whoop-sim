// Procedural Web Audio engine: per-class motor hum, angular-rate prop rasp,
// airspeed + gust wind noise, and subtle gate/lap/school cues.
// Default ON (arms automatically on first user gesture), mute on M.

import { getDroneClass } from './config.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.motorGain = null;
    this.motorFilter = null;
    this.oscA = null;
    this.oscB = null;
    this.oscSub = null;
    this.windGain = null;
    this.windFilter = null;
    this.windSource = null;

    this.muted = false;
    this.volume = 0.6;
    this.droneClass = getDroneClass('whoop');
    this.initialized = false;
  }

  configure({ droneId, volume, muted }) {
    if (droneId) {
      this.droneClass = getDroneClass(droneId);
      this._applyClassProfile();
    }
    if (Number.isFinite(volume)) {
      this.volume = Math.max(0, Math.min(1, volume));
    }
    if (typeof muted === 'boolean') {
      this.muted = muted;
    }
    this._syncMasterGain();
  }

  arm() {
    if (this.muted) return;
    if (!this.initialized) {
      this._init();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (!this.muted) {
      this.arm();
    }
    this._syncMasterGain();
    return !this.muted;
  }

  _init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Motor synth chain: 3 oscillators -> bandpass filter -> motorGain -> master
      this.motorFilter = this.ctx.createBiquadFilter();
      this.motorFilter.type = 'bandpass';
      this.motorFilter.frequency.value = this.droneClass.audio.filterBaseHz;
      this.motorFilter.Q.value = this.droneClass.audio.filterQ;

      this.motorGain = this.ctx.createGain();
      this.motorGain.gain.value = 0;

      this.oscA = this.ctx.createOscillator();
      this.oscB = this.ctx.createOscillator();
      this.oscSub = this.ctx.createOscillator();

      const oscBGain = this.ctx.createGain();
      oscBGain.gain.value = 0.42;
      const oscSubGain = this.ctx.createGain();
      oscSubGain.gain.value = 0.28;

      this.oscA.connect(this.motorFilter);
      this.oscB.connect(oscBGain);
      oscBGain.connect(this.motorFilter);
      this.oscSub.connect(oscSubGain);
      oscSubGain.connect(this.motorFilter);

      this.motorFilter.connect(this.motorGain);
      this.motorGain.connect(this.masterGain);

      this.oscA.start();
      this.oscB.start();
      this.oscSub.start();

      // Wind noise chain: looping noise buffer -> bandpass filter -> windGain -> master
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i += 1) {
        // Softened pink-ish noise so wind never sounds harsh
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.06 * white) / 1.06;
        data[i] = lastOut * 2.4;
      }

      this.windSource = this.ctx.createBufferSource();
      this.windSource.buffer = noiseBuffer;
      this.windSource.loop = true;

      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 280;
      this.windFilter.Q.value = 0.85;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;

      this.windSource.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      this.windSource.start();

      this._applyClassProfile();
      this.initialized = true;
    } catch {
      this.initialized = false;
    }
  }

  _applyClassProfile() {
    if (!this.initialized || !this.oscA) return;
    const a = this.droneClass.audio;
    this.oscA.type = a.waveA;
    this.oscB.type = a.waveB;
    this.oscSub.type = 'sine';
    this.motorFilter.Q.value = a.filterQ;
  }

  _syncMasterGain() {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
  }

  update({ throttle, speed, angSpeed, windIntensity, paused, crashed }) {
    if (!this.initialized || !this.ctx || !this.motorGain) return;
    const now = this.ctx.currentTime;

    if (this.muted || paused || this.ctx.state !== 'running') {
      this.motorGain.gain.setTargetAtTime(0, now, 0.04);
      this.windGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const a = this.droneClass.audio;
    const thr = crashed ? 0 : Math.max(0, Math.min(1, throttle));
    // Angular velocity adds realistic prop-load pitch bump during flips and hard turns
    const rateLoad = Math.min(0.28, (angSpeed || 0) * 0.025);
    const pitchDrive = thr + rateLoad * (0.25 + thr * 0.75);

    const baseHz = a.baseHz + pitchDrive * a.spanHz;
    this.oscA.frequency.setTargetAtTime(baseHz, now, 0.025);
    this.oscB.frequency.setTargetAtTime(baseHz * a.harmMult, now, 0.025);
    this.oscSub.frequency.setTargetAtTime(baseHz * a.subMult, now, 0.03);

    const filterHz = a.filterBaseHz + pitchDrive * a.filterSpanHz;
    this.motorFilter.frequency.setTargetAtTime(filterHz, now, 0.03);

    const motorVol = (thr > 0.03 ? 0.018 + thr * 0.052 : 0.004) * a.gainScale;
    this.motorGain.gain.setTargetAtTime(motorVol, now, 0.035);

    // Wind noise tracks airspeed + optional rooftop gust ambient
    const speedNorm = Math.min(1, (speed || 0) / 18);
    const ambientWind = Math.max(0, Math.min(1, windIntensity || 0));
    const windLevel = Math.min(1, speedNorm * 0.85 + ambientWind * 0.22);
    const windHz = 220 + speedNorm * 950 + ambientWind * 180;
    this.windFilter.frequency.setTargetAtTime(windHz, now, 0.06);
    this.windGain.gain.setTargetAtTime(windLevel * 0.075, now, 0.06);
  }

  playTone(freq, duration = 0.09, gainLevel = 0.055, type = 'sine', delay = 0) {
    if (!this.initialized || !this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gainLevel, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playGateChime(faster = null) {
    if (faster === true) {
      this.playTone(660, 0.08, 0.045, 'triangle', 0);
      this.playTone(880, 0.1, 0.045, 'triangle', 0.06);
    } else if (faster === false) {
      this.playTone(540, 0.09, 0.04, 'triangle', 0);
    } else {
      this.playTone(600, 0.09, 0.042, 'triangle', 0);
    }
  }

  playLapChime(isNewBest) {
    const notes = isNewBest ? [587, 784, 988, 1175] : [523, 659, 784];
    notes.forEach((hz, idx) => {
      this.playTone(hz, 0.14, 0.05, 'triangle', idx * 0.07);
    });
  }

  playSchoolChime() {
    [523, 659, 784, 1046].forEach((hz, idx) => {
      this.playTone(hz, 0.16, 0.055, 'sine', idx * 0.075);
    });
  }
}
