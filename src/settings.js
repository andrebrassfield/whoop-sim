// Persistent settings manager backed by localStorage (v3, migrating v2 values).
// Defaults keep v1/v2 proven Whoop values while supporting per-class presets and v3 FX toggles.

import { DEFAULT_SETTINGS, DRONE_CLASSES, getDroneClass } from './config.js';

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
    ]
  ) {
    this.validMapIds = new Set(validMapIds);
    this.listeners = new Set();
    this.values = this._load();
  }

  _load() {
    const out = { ...DEFAULT_SETTINGS };
    try {
      const raw =
        window.localStorage.getItem(STORAGE_KEY_V3) || window.localStorage.getItem(STORAGE_KEY_V2);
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
        out.pitchRollCenter = clamp(Math.round(parsed.pitchRollCenter), 80, 480);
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
    } catch {
      // Ignore storage errors
    }
    return out;
  }

  _save() {
    try {
      window.localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(this.values));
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
    this._save();
    this._emit(changed);
  }

  // Switching drone class loads that class's authentic rate, expo, FOV, and tilt profile.
  selectDroneClass(droneId) {
    const cls = getDroneClass(droneId);
    this.values.droneId = cls.id;
    this.values.pitchRollCenter = cls.rates.pitchRollCenter;
    this.values.pitchRollMax = cls.rates.pitchRollMax;
    this.values.yawMax = cls.rates.yawMax;
    this.values.expo = cls.rates.pitchRollExpo;
    this.values.cameraFov = cls.camera.fpvFov;
    this.values.cameraTilt = cls.camera.fpvUptiltDeg;
    this._save();
    this._emit([
      'droneId',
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
