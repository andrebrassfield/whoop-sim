// Persistent settings manager backed by localStorage (v9, auto-migrating v8/v7/v6/v5/v4/v3/v2 values).
// Defaults keep v1-v4 proven Whoop values while supporting 10 aircraft classes, 10 maps,
// Fast/Full graphics tiers, outdoor alternate weather, wind toggle, motor lag,
// Betaflight rates presets, toggleable flight HUD, Blackbox telemetry OSD, and multiplayer/AI settings.

import { DEFAULT_SETTINGS, DRONE_CLASSES, PILOT_COLORS, RATES_PRESETS, getDroneClass } from './config.js';

const STORAGE_KEY_V9 = 'whoop_sim_v9_settings';
const STORAGE_KEY_V8 = 'whoop_sim_v8_settings';
const STORAGE_KEY_V7 = 'whoop_sim_v7_settings';
const STORAGE_KEY_V6 = 'whoop_sim_v6_settings';
const STORAGE_KEY_V5 = 'whoop_sim_v5_settings';
const STORAGE_KEY_V4 = 'whoop_sim_v4_settings';
const STORAGE_KEY_V3 = 'whoop_sim_v3_settings';
const STORAGE_KEY_V2 = 'whoop_sim_v2_settings';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export class SettingsManager {
  constructor(
    validMapIds = [
      'neon-bando',
      'gym-whoop',
      'moonlit-rooftops',
      'abandoned-factory',
      'flooded-quarry',
      'neon-downtown',
      'red-rock-canyon',
      'metro-subway',
      'iron-mesa',
      'carrier-fjord',
    ]
  ) {
    this.validMapIds = new Set(validMapIds);
    this.listeners = new Set();
    this.values = this._load();
  }

  _load() {
    const out = { ...DEFAULT_SETTINGS };
    try {
      const rawV9 = window.localStorage.getItem(STORAGE_KEY_V9);
      const rawV8 = !rawV9 && window.localStorage.getItem(STORAGE_KEY_V8);
      const rawV7 = !rawV9 && !rawV8 && window.localStorage.getItem(STORAGE_KEY_V7);
      const rawV6 = !rawV9 && !rawV8 && !rawV7 && window.localStorage.getItem(STORAGE_KEY_V6);
      const rawLegacy =
        !rawV9 &&
        !rawV8 &&
        !rawV7 &&
        !rawV6 &&
        (window.localStorage.getItem(STORAGE_KEY_V5) ||
          window.localStorage.getItem(STORAGE_KEY_V4) ||
          window.localStorage.getItem(STORAGE_KEY_V3) ||
          window.localStorage.getItem(STORAGE_KEY_V2));
      const raw = rawV9 || rawV8 || rawV7 || rawV6 || rawLegacy;
      if (!raw) return out;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return out;

      if (typeof parsed.mapId === 'string' && this.validMapIds.has(parsed.mapId)) {
        out.mapId = parsed.mapId;
      }
      if (typeof parsed.droneId === 'string' && DRONE_CLASSES[parsed.droneId]) {
        out.droneId = parsed.droneId;
      }
      if (parsed.spawnMode === 'race' || parsed.spawnMode === 'free') {
        out.spawnMode = parsed.spawnMode;
      }
      if (parsed.weatherMode === 'standard' || parsed.weatherMode === 'alternate') {
        out.weatherMode = parsed.weatherMode;
      }
      if (typeof parsed.windEnabled === 'boolean') {
        out.windEnabled = parsed.windEnabled;
      }
      if (['off', 'subtle', 'realistic'].includes(parsed.motorLag)) {
        out.motorLag = parsed.motorLag;
      }
      if (typeof parsed.ratesPreset === 'string' && RATES_PRESETS[parsed.ratesPreset]) {
        out.ratesPreset = parsed.ratesPreset;
      }
      if (typeof parsed.ghostEnabled === 'boolean') {
        out.ghostEnabled = parsed.ghostEnabled;
      }
      if (['both', 'pb', 'friend', 'off'].includes(parsed.ghostMode)) {
        out.ghostMode = parsed.ghostMode;
        out.ghostEnabled = parsed.ghostMode !== 'off';
      } else if (parsed.ghostEnabled === false) {
        out.ghostMode = 'off';
      }
      if (Number.isFinite(parsed.pitchRollCenter)) {
        out.pitchRollCenter = clamp(Math.round(parsed.pitchRollCenter), 40, 480);
      }
      if (Number.isFinite(parsed.pitchRollMax)) {
        out.pitchRollMax = clamp(Math.round(parsed.pitchRollMax), 240, 1200);
      }
      if (Number.isFinite(parsed.yawMax)) {
        out.yawMax = clamp(Math.round(parsed.yawMax), 180, 900);
      }
      if (Number.isFinite(parsed.expo)) {
        out.expo = clamp(Math.round(parsed.expo * 100) / 100, 0, 0.75);
      }
      if (Number.isFinite(parsed.cameraFov)) {
        out.cameraFov = clamp(Math.round(parsed.cameraFov), 85, 140);
      }
      if (Number.isFinite(parsed.cameraTilt)) {
        out.cameraTilt = clamp(Math.round(parsed.cameraTilt), 0, 55);
      }
      if (Number.isFinite(parsed.deadzone)) {
        out.deadzone = clamp(Math.round(parsed.deadzone * 100) / 100, 0, 0.25);
      }
      if (typeof parsed.invertYaw === 'boolean') out.invertYaw = parsed.invertYaw;
      if (typeof parsed.invertPitch === 'boolean') out.invertPitch = parsed.invertPitch;
      if (['auto', 'dualsense', 'dji-rc2', 'generic-rc'].includes(parsed.controllerPreset)) {
        out.controllerPreset = parsed.controllerPreset;
      }
      if (Number.isFinite(parsed.audioVolume)) {
        out.audioVolume = clamp(Math.round(parsed.audioVolume * 100) / 100, 0, 1);
      }
      if (Number.isFinite(parsed.ambienceVolume)) {
        out.ambienceVolume = clamp(Math.round(parsed.ambienceVolume * 100) / 100, 0, 1);
      }
      if (typeof parsed.audioMuted === 'boolean') out.audioMuted = parsed.audioMuted;
      if (typeof parsed.showSchool === 'boolean') out.showSchool = parsed.showSchool;
      if (typeof parsed.hudBatterySag === 'boolean') out.hudBatterySag = parsed.hudBatterySag;
      if (typeof parsed.hudDistanceStatic === 'boolean') {
        out.hudDistanceStatic = parsed.hudDistanceStatic;
      }
      if (typeof parsed.crashFxEnabled === 'boolean') out.crashFxEnabled = parsed.crashFxEnabled;
      if (Number.isFinite(parsed.blackboxOsdOpacity)) {
        out.blackboxOsdOpacity = clamp(Math.round(parsed.blackboxOsdOpacity * 100) / 100, 0.25, 1.0);
      }

      if (typeof parsed.pilotCallsign === 'string') {
        const cleanTag = parsed.pilotCallsign
          .replace(/[^A-Za-z0-9 _-]/g, '')
          .trim()
          .slice(0, 12);
        if (cleanTag) out.pilotCallsign = cleanTag;
      }
      if (typeof parsed.pilotColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.pilotColor)) {
        out.pilotColor = parsed.pilotColor.toLowerCase();
      } else if (!PILOT_COLORS.includes(out.pilotColor)) {
        out.pilotColor = PILOT_COLORS[0];
      }
      if (typeof parsed.relayUrl === 'string') {
        const trimmedUrl = parsed.relayUrl.trim().slice(0, 200);
        if (trimmedUrl === '' || /^wss?:\/\//i.test(trimmedUrl)) {
          out.relayUrl = trimmedUrl;
        }
      }

      if (Number.isFinite(parsed.botCount)) {
        out.botCount = clamp(Math.round(parsed.botCount), 0, 6);
      }
      if (['rookie', 'ace', 'topgun'].includes(parsed.botSkill)) {
        out.botSkill = parsed.botSkill;
      }

      if (rawV9 || rawV8 || rawV7 || rawV6) {
        if (parsed.graphicsTier === 'fast' || parsed.graphicsTier === 'full') {
          out.graphicsTier = parsed.graphicsTier;
        }
        if (typeof parsed.showFlightHud === 'boolean') {
          out.showFlightHud = parsed.showFlightHud;
        }
        if (typeof parsed.blackboxOsdEnabled === 'boolean') {
          out.blackboxOsdEnabled = parsed.blackboxOsdEnabled;
        }
        if (rawV8 || rawV7 || rawV6) {
          window.localStorage.setItem(STORAGE_KEY_V9, JSON.stringify(out));
        }
      } else if (rawLegacy) {
        // Fast wins once on legacy -> v9 migration; subsequent v9 edits stick.
        out.graphicsTier = 'fast';
        out.showFlightHud = false;
        out.blackboxOsdEnabled = false;
        window.localStorage.setItem(STORAGE_KEY_V9, JSON.stringify(out));
      }
    } catch {
      // Ignore storage errors
    }
    return out;
  }

  _save() {
    try {
      window.localStorage.setItem(STORAGE_KEY_V9, JSON.stringify(this.values));
    } catch {
      // Ignore storage quota or private mode
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit(changedKeys) {
    for (const fn of this.listeners) {
      fn(this.values, changedKeys);
    }
  }

  get(key) {
    return this.values[key];
  }

  set(key, value) {
    if (this.values[key] === value) return;
    const changed = [key];
    this.values[key] = value;
    if (key === 'ghostMode') {
      this.values.ghostEnabled = value !== 'off';
      changed.push('ghostEnabled');
    } else if (key === 'ghostEnabled') {
      this.values.ghostMode = value ? (this.values.ghostMode === 'off' ? 'both' : this.values.ghostMode) : 'off';
      changed.push('ghostMode');
    }
    if (
      key === 'pitchRollCenter' ||
      key === 'pitchRollMax' ||
      key === 'yawMax' ||
      key === 'expo'
    ) {
      if (this.values.ratesPreset !== 'custom') {
        this.values.ratesPreset = 'custom';
        changed.push('ratesPreset');
      }
    }
    this._save();
    this._emit(changed);
  }

  selectRatesPreset(presetId) {
    const preset = RATES_PRESETS[presetId];
    if (!preset) return;
    this.values.ratesPreset = preset.id;
    const changed = ['ratesPreset'];
    if (preset.id === 'class') {
      const cls = getDroneClass(this.values.droneId);
      this.values.pitchRollCenter = cls.rates.pitchRollCenter;
      this.values.pitchRollMax = cls.rates.pitchRollMax;
      this.values.yawMax = cls.rates.yawMax;
      this.values.expo = cls.rates.pitchRollExpo;
      changed.push('pitchRollCenter', 'pitchRollMax', 'yawMax', 'expo');
    } else if (preset.rates) {
      this.values.pitchRollCenter = preset.rates.pitchRollCenter;
      this.values.pitchRollMax = preset.rates.pitchRollMax;
      this.values.yawMax = preset.rates.yawMax;
      this.values.expo = preset.rates.expo;
      changed.push('pitchRollCenter', 'pitchRollMax', 'yawMax', 'expo');
    }
    this._save();
    this._emit(changed);
  }

  // Switching drone class loads that class's authentic rate, expo, FOV, and tilt profile.
  selectDroneClass(droneId) {
    const cls = getDroneClass(droneId);
    this.values.droneId = cls.id;
    this.values.ratesPreset = 'class';
    this.values.pitchRollCenter = cls.rates.pitchRollCenter;
    this.values.pitchRollMax = cls.rates.pitchRollMax;
    this.values.yawMax = cls.rates.yawMax;
    this.values.expo = cls.rates.pitchRollExpo;
    this.values.cameraFov = cls.camera.fpvFov;
    this.values.cameraTilt = cls.camera.fpvUptiltDeg;
    this._save();
    this._emit([
      'droneId',
      'ratesPreset',
      'pitchRollCenter',
      'pitchRollMax',
      'yawMax',
      'expo',
      'cameraFov',
      'cameraTilt',
    ]);
  }

  resetDefaults() {
    const currentMap = this.values.mapId;
    this.values = { ...DEFAULT_SETTINGS, mapId: currentMap };
    this._save();
    this._emit(Object.keys(this.values));
  }
}
