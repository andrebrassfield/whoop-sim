// Procedural Web Audio engine for Whoop Sim v3:
// Per-class 3-oscillator motor synth + angular-rate pitch load, airspeed wind,
// per-map procedural ambient soundscapes (rain, warehouse hum, gym HVAC, rooftop wind,
// foundry rumble, quarry water/breeze), gate pass whoosh, crash thud + motor stutter,
// UI navigation clicks, and musical chimes. Default ON; mute on M.

import { getDroneClass } from './config.js';

const AMBIENCE_PROFILES = {
  bando: { noiseFreq: 190, noiseQ: 1.4, noiseGain: 0.018, droneHz: 60, droneGain: 0.014, wave: 'sine' },
  gym: { noiseFreq: 310, noiseQ: 0.9, noiseGain: 0.015, droneHz: 95, droneGain: 0.008, wave: 'sine' },
  rooftops: { noiseFreq: 420, noiseQ: 1.8, noiseGain: 0.032, droneHz: 72, droneGain: 0.009, wave: 'triangle' },
  factory: { noiseFreq: 140, noiseQ: 1.2, noiseGain: 0.026, droneHz: 48, droneGain: 0.022, wave: 'sawtooth' },
  quarry: { noiseFreq: 860, noiseQ: 0.7, noiseGain: 0.026, droneHz: 110, droneGain: 0.007, wave: 'sine' },
  downtown: { noiseFreq: 1650, noiseQ: 0.55, noiseGain: 0.042, droneHz: 64, droneGain: 0.015, wave: 'triangle' },
  canyon: { noiseFreq: 520, noiseQ: 1.9, noiseGain: 0.034, droneHz: 84, droneGain: 0.008, wave: 'sine' },
  subway: { noiseFreq: 115, noiseQ: 1.1, noiseGain: 0.03, droneHz: 55, droneGain: 0.024, wave: 'sawtooth' },
  desert: { noiseFreq: 460, noiseQ: 1.6, noiseGain: 0.032, droneHz: 68, droneGain: 0.009, wave: 'sine' },
  arctic: { noiseFreq: 480, noiseQ: 1.5, noiseGain: 0.036, droneHz: 58, droneGain: 0.01, wave: 'sine' },
};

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

    this.ambNoiseGain = null;
    this.ambNoiseFilter = null;
    this.ambDroneOsc = null;
    this.ambDroneGain = null;
    this.remoteOsc = null;
    this.remoteFilter = null;
    this.remoteGain = null;
    this.combatToneOsc = null;
    this.combatToneGain = null;
    this.combatWarnPhase = 0;
    this.noiseBuffer = null;

    this.muted = false;
    this.volume = 0.6;
    this.ambienceVolume = 0.45;
    this.ambienceType = 'bando';
    this.droneClass = getDroneClass('whoop');
    this.initialized = false;
    this.stutterTimer = 0;
    this.punchPopCooldown = 0;
  }

  configure({ droneId, volume, ambienceVolume, muted, ambienceType }) {
    if (droneId) {
      this.droneClass = getDroneClass(droneId);
      this._applyClassProfile();
    }
    if (Number.isFinite(volume)) {
      this.volume = Math.max(0, Math.min(1, volume));
    }
    if (Number.isFinite(ambienceVolume)) {
      this.ambienceVolume = Math.max(0, Math.min(1, ambienceVolume));
    }
    if (typeof muted === 'boolean') {
      this.muted = muted;
    }
    if (ambienceType && AMBIENCE_PROFILES[ambienceType]) {
      this.ambienceType = ambienceType;
      this._applyAmbienceProfile();
    }
    this._syncMasterGain();
  }

  arm() {
    if (this.muted) return;
    if (!this.initialized) this._init();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (!this.muted) this.arm();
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

      // Motor synth chain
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

      // Shared softened pink noise buffer for wind, ambience, whoosh, and crash debris
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.08 * white) / 1.08;
        data[i] = lastOut * 2.2;
      }
      this.noiseBuffer = noiseBuffer;

      // Airspeed wind chain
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

      // Per-map ambient soundscape chain (noise texture + subtle room/city hum oscillator)
      const ambNoiseSrc = this.ctx.createBufferSource();
      ambNoiseSrc.buffer = noiseBuffer;
      ambNoiseSrc.loop = true;

      this.ambNoiseFilter = this.ctx.createBiquadFilter();
      this.ambNoiseFilter.type = 'bandpass';
      this.ambNoiseGain = this.ctx.createGain();
      this.ambNoiseGain.gain.value = 0;

      ambNoiseSrc.connect(this.ambNoiseFilter);
      this.ambNoiseFilter.connect(this.ambNoiseGain);
      this.ambNoiseGain.connect(this.masterGain);
      ambNoiseSrc.start();

      this.ambDroneOsc = this.ctx.createOscillator();
      const ambDroneLp = this.ctx.createBiquadFilter();
      ambDroneLp.type = 'lowpass';
      ambDroneLp.frequency.value = 180;
      this.ambDroneGain = this.ctx.createGain();
      this.ambDroneGain.gain.value = 0;

      this.ambDroneOsc.connect(ambDroneLp);
      ambDroneLp.connect(this.ambDroneGain);
      this.ambDroneGain.connect(this.masterGain);
      this.ambDroneOsc.start();

      // Sidewinder lock growl / missile warning tone
      this.combatToneOsc = this.ctx.createOscillator();
      this.combatToneOsc.type = 'triangle';
      this.combatToneGain = this.ctx.createGain();
      this.combatToneGain.gain.value = 0;
      this.combatToneOsc.connect(this.combatToneGain);
      this.combatToneGain.connect(this.masterGain);
      this.combatToneOsc.start();

      // Lightweight single-peer proximity rotor hum (gain 0 when solo or > 8m)
      this.remoteOsc = this.ctx.createOscillator();
      this.remoteOsc.type = 'sawtooth';
      this.remoteOsc.frequency.value = 180;
      this.remoteFilter = this.ctx.createBiquadFilter();
      this.remoteFilter.type = 'bandpass';
      this.remoteFilter.frequency.value = 540;
      this.remoteFilter.Q.value = 1.4;
      this.remoteGain = this.ctx.createGain();
      this.remoteGain.gain.value = 0;
      this.remoteOsc.connect(this.remoteFilter);
      this.remoteFilter.connect(this.remoteGain);
      this.remoteGain.connect(this.masterGain);
      this.remoteOsc.start();

      this._applyClassProfile();
      this._applyAmbienceProfile();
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

  _applyAmbienceProfile() {
    if (!this.initialized || !this.ctx || !this.ambNoiseFilter) return;
    const p = AMBIENCE_PROFILES[this.ambienceType] || AMBIENCE_PROFILES.bando;
    const now = this.ctx.currentTime;
    this.ambNoiseFilter.frequency.setTargetAtTime(p.noiseFreq, now, 0.2);
    this.ambNoiseFilter.Q.setTargetAtTime(p.noiseQ, now, 0.2);
    this.ambDroneOsc.type = p.wave;
    this.ambDroneOsc.frequency.setTargetAtTime(p.droneHz, now, 0.2);
  }

  _syncMasterGain() {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
  }

  update({
    throttle,
    speed,
    angSpeed,
    windIntensity,
    propwash = 0,
    paused,
    crashed,
    dt = 0.016,
  }) {
    if (!this.initialized || !this.ctx || !this.motorGain) return;
    const now = this.ctx.currentTime;

    if (this.muted || paused || this.ctx.state !== 'running') {
      this.motorGain.gain.setTargetAtTime(0, now, 0.04);
      this.windGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.ambNoiseGain) this.ambNoiseGain.gain.setTargetAtTime(0, now, 0.08);
      if (this.ambDroneGain) this.ambDroneGain.gain.setTargetAtTime(0, now, 0.08);
      if (this.remoteGain) this.remoteGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }

    if (this.stutterTimer > 0) {
      this.stutterTimer = Math.max(0, this.stutterTimer - dt);
    }
    if (this.punchPopCooldown > 0) {
      this.punchPopCooldown = Math.max(0, this.punchPopCooldown - dt);
    }

    const a = this.droneClass.audio;
    const thr = crashed ? 0 : Math.max(0, Math.min(1, throttle));
    const rateLoad = Math.min(0.28, (angSpeed || 0) * 0.025);
    const wash = Math.max(0, Math.min(1, propwash || 0));
    const washFlutter = wash > 0.05 ? Math.sin(now * 62) * wash * 0.045 : 0;
    const pitchDrive = thr + rateLoad * (0.25 + thr * 0.75) + washFlutter;

    const stutterChop =
      this.stutterTimer > 0 ? (Math.sin(now * 85) > 0 ? 1.0 : 0.12) : 1.0;

    const baseHz = Math.max(30, a.baseHz + pitchDrive * a.spanHz);
    this.oscA.frequency.setTargetAtTime(baseHz, now, 0.022);
    this.oscB.frequency.setTargetAtTime(baseHz * a.harmMult, now, 0.022);
    this.oscSub.frequency.setTargetAtTime(baseHz * a.subMult, now, 0.028);

    const filterHz = a.filterBaseHz + pitchDrive * a.filterSpanHz + wash * 260;
    this.motorFilter.frequency.setTargetAtTime(filterHz, now, 0.028);
    this.motorFilter.Q.setTargetAtTime(a.filterQ + wash * 1.1, now, 0.05);

    const motorVol =
      (thr > 0.03 ? 0.018 + thr * 0.052 : 0.004) * a.gainScale * stutterChop;
    const rotorPulse = a.rotorSlap
      ? 0.55 + 0.45 * Math.sin(now * (9.5 + thr * 8.5) * Math.PI * 2)
      : 1.0;
    this.motorGain.gain.setTargetAtTime(motorVol * rotorPulse, now, 0.025);

    const speedNorm = Math.min(1, (speed || 0) / (a.jetEngine ? 72 : 18));
    const ambientWind = Math.max(0, Math.min(1, windIntensity || 0));
    const jetBoost = a.jetEngine ? Math.max(0.25, thr * 0.85) : 0;
    const windLevel = Math.min(1.25, speedNorm * 0.85 + ambientWind * 0.22 + jetBoost * 0.45);
    const windHz = (a.jetEngine ? 340 : 220) + speedNorm * 950 + jetBoost * 420 + ambientWind * 180;
    this.windFilter.frequency.setTargetAtTime(windHz, now, 0.06);
    this.windGain.gain.setTargetAtTime(windLevel * (a.jetEngine ? 0.11 : 0.075), now, 0.06);

    // Per-map ambient soundscape
    const p = AMBIENCE_PROFILES[this.ambienceType] || AMBIENCE_PROFILES.bando;
    const ambScale = this.ambienceVolume;
    this.ambNoiseGain.gain.setTargetAtTime(p.noiseGain * ambScale, now, 0.14);
    this.ambDroneGain.gain.setTargetAtTime(p.droneGain * ambScale, now, 0.14);
  }

  playTone(freq, duration = 0.09, gainLevel = 0.055, type = 'sine', delay = 0) {
    if (!this.initialized || !this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gainLevel, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playUiClick(accent = false) {
    this.playTone(accent ? 920 : 680, 0.024, 0.026, 'triangle', 0);
  }

  // Visceral prop-bite pop / bark transient on sharp throttle punch-outs
  playThrottlePunchPop(strength = 0.7) {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.noiseBuffer ||
      this.muted ||
      this.ctx.state !== 'running' ||
      this.punchPopCooldown > 0
    ) {
      return;
    }
    this.punchPopCooldown = 0.18;
    const now = this.ctx.currentTime;
    const a = this.droneClass.audio;
    const amp = Math.max(0.2, Math.min(1, strength)) * (a.gainScale || 1.0);

    // Resonant prop-bite air pop
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.6;
    bp.frequency.setValueAtTime(a.filterBaseHz * 1.15, now);
    bp.frequency.exponentialRampToValueAtTime(a.filterBaseHz * 2.4, now + 0.055);
    bp.frequency.exponentialRampToValueAtTime(a.filterBaseHz * 0.9, now + 0.13);

    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.085 * amp, now + 0.012);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.15);

    // Short motor-torque bark chirp
    const bark = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    bark.type = a.waveA || 'sawtooth';
    bark.frequency.setValueAtTime(a.baseHz * 1.35, now);
    bark.frequency.exponentialRampToValueAtTime(a.baseHz * 2.65, now + 0.075);
    bg.gain.setValueAtTime(0.0001, now);
    bg.gain.linearRampToValueAtTime(0.036 * amp, now + 0.01);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    bark.connect(bg);
    bg.connect(this.masterGain);
    bark.start(now);
    bark.stop(now + 0.11);
  }

  playGateWhoosh() {
    if (!this.initialized || !this.ctx || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(1450, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.2);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.095, now + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  playCrashFx(strength = 0.8, isFatalCrash = false) {
    if (!this.initialized || !this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const amp = Math.max(0.2, Math.min(1, strength));

    // Low impact thud
    const thudOsc = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thudOsc.type = 'triangle';
    thudOsc.frequency.setValueAtTime(125 * (0.8 + amp * 0.4), now);
    thudOsc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.linearRampToValueAtTime(0.16 * amp, now + 0.008);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    thudOsc.connect(thudGain);
    thudGain.connect(this.masterGain);
    thudOsc.start(now);
    thudOsc.stop(now + 0.21);

    // Static / scrape burst
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = isFatalCrash ? 1200 : 760;
      bp.Q.value = 0.9;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.12 * amp, now + 0.01);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + (isFatalCrash ? 0.34 : 0.14));
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now);
      src.stop(now + (isFatalCrash ? 0.36 : 0.16));
    }

    // Trigger motor stutter chop + brief ESC sputter bursts on crash
    if (isFatalCrash) {
      this.stutterTimer = 0.55;
      this.playTone(this.droneClass.audio.baseHz * 1.1, 0.055, 0.045, 'sawtooth', 0.08);
      this.playTone(this.droneClass.audio.baseHz * 0.85, 0.06, 0.04, 'sawtooth', 0.17);
      this.playTone(this.droneClass.audio.baseHz * 0.65, 0.07, 0.032, 'sawtooth', 0.27);
    }
  }

  playGateChime(faster = null) {
    this.playGateWhoosh();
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
    this.playGateWhoosh();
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

  playTrickChime(comboCount = 1, rare = false) {
    const step = Math.min(8, Math.max(0, comboCount - 1));
    const base = (rare ? 660 : 540) * Math.pow(1.06, step);
    this.playTone(base, 0.085, 0.042, 'triangle', 0);
    this.playTone(base * 1.25, 0.11, 0.046, 'triangle', 0.055);
    if (rare || comboCount >= 3) {
      this.playTone(base * 1.5, 0.13, 0.04, 'sine', 0.11);
    }
  }

  playComboLost() {
    this.playTone(320, 0.09, 0.036, 'sawtooth', 0);
    this.playTone(215, 0.14, 0.032, 'sawtooth', 0.07);
  }

  playCountdownBeep(isGo = false) {
    if (isGo) {
      this.playTone(880, 0.18, 0.075, 'triangle', 0);
      this.playTone(1320, 0.22, 0.055, 'sine', 0.02);
    } else {
      this.playTone(580, 0.12, 0.055, 'triangle', 0);
    }
  }

  playWw2Gunshot(isRemote = false, distMeters = 0, style = 'ww2') {
    if (!this.initialized || !this.ctx || this.muted || this.ctx.state !== 'running') return;
    if (isRemote && distMeters >= 85) return;
    const scale = isRemote ? Math.max(0.06, 1 - distMeters / 85) * 0.45 : 1.0;
    const now = this.ctx.currentTime;

    const isGau8 = style === 'gau8';
    const isVulcan = style === 'vulcan';
    const isMinigun = style === 'minigun';
    const oscStartHz = isGau8 ? 112 : isVulcan ? 240 : isMinigun ? 195 : 165;
    const oscEndHz = isGau8 ? 36 : isVulcan ? 64 : isMinigun ? 52 : 42;
    const dur = isGau8 ? 0.056 : isVulcan ? 0.048 : isMinigun ? 0.058 : 0.075;

    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.type = 'sawtooth';
    thump.frequency.setValueAtTime(oscStartHz, now);
    thump.frequency.exponentialRampToValueAtTime(oscEndHz, now + dur);
    tg.gain.setValueAtTime(0.0005, now);
    tg.gain.linearRampToValueAtTime((isGau8 ? 0.13 : isVulcan ? 0.095 : 0.11) * scale, now + 0.004);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.008);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + dur + 0.015);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isRemote ? 720 : isGau8 ? 520 : isVulcan ? 1350 : 940, now);
      bp.Q.value = isGau8 ? 0.75 : isVulcan ? 0.9 : 1.05;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.0005, now);
      ng.gain.linearRampToValueAtTime((isGau8 ? 0.14 : 0.12) * scale, now + 0.003);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.01);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now);
      src.stop(now + dur + 0.018);
    }

    if (!isRemote) {
      this.playTone(isGau8 ? 1450 : isVulcan ? 2250 : 1850, 0.015, 0.02, 'square', 0.014);
    }
  }

  playMissileLaunch() {
    if (!this.initialized || !this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(640, now);
      bp.frequency.exponentialRampToValueAtTime(1950, now + 0.34);
      bp.Q.value = 0.85;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.4);
    }
    this.playTone(420, 0.12, 0.04, 'sawtooth', 0);
  }

  playRocketSalvo() {
    this.playMissileLaunch();
    this.playTone(280, 0.09, 0.045, 'sawtooth', 0.07);
  }

  playFlarePop() {
    this.playTone(760, 0.045, 0.04, 'triangle', 0);
    this.playTone(1120, 0.04, 0.032, 'sine', 0.03);
  }

  playExplosion(intensity = 1.0) {
    if (!this.initialized || !this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const amp = Math.max(0.25, Math.min(1.2, intensity));
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(98 * amp, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.48);
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.2 * amp, now + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.58);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(920, now);
      lp.frequency.exponentialRampToValueAtTime(140, now + 0.55);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.18 * amp, now + 0.02);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.62);
    }
  }

  playDopplerFlyby(intensity = 0.7) {
    if (!this.initialized || !this.ctx || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const amp = Math.max(0.2, Math.min(1, intensity));
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1550, now);
    bp.frequency.exponentialRampToValueAtTime(220, now + 0.36);
    bp.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.11 * amp, now + 0.09);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.4);
  }

  updateCombatTones({ active = false, lockProgress = 0, locked = false, missileIncoming = false, dt = 0.016 }) {
    if (!this.initialized || !this.ctx || !this.combatToneGain) return;
    const now = this.ctx.currentTime;
    if (!active || this.muted || this.ctx.state !== 'running') {
      this.combatToneGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }
    this.combatWarnPhase += dt * 14;
    if (missileIncoming) {
      const pulse = Math.sin(this.combatWarnPhase) > 0 ? 0.045 : 0.006;
      const hz = Math.sin(this.combatWarnPhase) > 0 ? 1240 : 880;
      this.combatToneOsc.frequency.setTargetAtTime(hz, now, 0.015);
      this.combatToneGain.gain.setTargetAtTime(pulse, now, 0.015);
    } else if (locked) {
      this.combatToneOsc.frequency.setTargetAtTime(1480, now, 0.02);
      this.combatToneGain.gain.setTargetAtTime(0.032, now, 0.02);
    } else if (lockProgress > 0.05) {
      const growl = 420 + lockProgress * 460 + Math.sin(this.combatWarnPhase * 0.8) * 35;
      this.combatToneOsc.frequency.setTargetAtTime(growl, now, 0.025);
      this.combatToneGain.gain.setTargetAtTime(0.018, now, 0.025);
    } else {
      this.combatToneGain.gain.setTargetAtTime(0, now, 0.04);
    }
  }

  playHitMarker(isKill = false) {
    if (isKill) {
      this.playTone(110, 0.22, 0.09, 'sawtooth', 0);
      this.playTone(880, 0.08, 0.055, 'triangle', 0.02);
      this.playTone(1320, 0.14, 0.06, 'triangle', 0.08);
    } else {
      this.playTone(1480, 0.045, 0.048, 'triangle', 0);
      this.playTone(2220, 0.04, 0.036, 'sine', 0.015);
    }
  }

  playDamageImpact() {
    this.playTone(140, 0.12, 0.085, 'sawtooth', 0);
    this.playTone(420, 0.055, 0.045, 'square', 0.01);
  }

  playOverheatHiss() {
    if (!this.initialized || !this.ctx || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2200, now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.07, now + 0.04);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    src.connect(hp);
    hp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.45);
  }

  updateRemoteProximity(distMeters = 999, throttle = 0, active = false) {
    if (!this.initialized || !this.ctx || !this.remoteGain) return;
    const now = this.ctx.currentTime;
    if (!active || this.muted || this.ctx.state !== 'running' || distMeters >= 8.0) {
      this.remoteGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }
    const falloff = Math.max(0, 1 - distMeters / 8.0);
    const thr = Math.max(0, Math.min(1, throttle || 0));
    const hz = 165 + thr * 420;
    this.remoteOsc.frequency.setTargetAtTime(hz, now, 0.04);
    this.remoteFilter.frequency.setTargetAtTime(480 + thr * 720, now, 0.04);
    this.remoteGain.gain.setTargetAtTime(falloff * falloff * (0.008 + thr * 0.026), now, 0.04);
  }

  playThunderRumble() {
    if (!this.initialized || !this.ctx || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime + 0.12;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(140, now);
    lp.frequency.exponentialRampToValueAtTime(42, now + 1.35);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.085 * Math.max(0.25, this.ambienceVolume), now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 1.5);
  }
}
