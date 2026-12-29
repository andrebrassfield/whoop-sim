// Main entry point for Whoop Sim v9 (Combined-Arms Air Combat):
// Wires Three.js WebGLRenderer (AgX tone mapping, Fast/Full graphics tiers),
// 10 dynamic maps including Iron Mesa Valley & Glacier Fjord Carrier Strike,
// 10 aircraft classes (35mm-5in quads, WW2 Gunship, UH-60 Black Hawk,
// F-22 Raptor, A-10 Warthog, F-35B VTOL Jump Jet), secondary ordnance & flares,
// 2D Combat Avionics HUD + Tactical Radar, AI Bot Squadron & Co-Op Waves,
// Destructibles & Repair Pads, 3s Killcam + Quick-Swap, Replay, Photo Mode, and Multiplayer (U).

import * as THREE from 'three';
import { COMBAT_DRONE_IDS, DRONE_CLASS_ORDER, PHYSICS, getDroneClass } from './config.js';
import { decodeCourseShareCode, encodeCourseShareCode, estimateCourseBaseMedals } from './course_codec.js';
import { MAP_ORDER, getMapDef } from './maps.js';
import { SettingsManager } from './settings.js';
import { CourseStore } from './course_store.js';
import { InputManager } from './input.js';
import { DronePhysics } from './physics.js';
import { WorldManager } from './world.js';
import { RaceManager } from './race.js';
import { GhostManager } from './ghost.js';
import { TrickEngine } from './tricks.js';
import { FlightSchool } from './school.js';
import { ReplayManager } from './replay.js';
import { CameraRig } from './camera.js';
import { AudioEngine } from './audio.js';
import { HudController } from './hud.js';
import { BlackboxOsd } from './blackbox_osd.js';
import { SettingsUI } from './settings_ui.js';
import { TrackEditor } from './editor.js';
import { MultiplayerClient, parseRoomInviteFromLocation } from './net.js';
import { RemotePilotsManager } from './remote_pilots.js';
import { LobbyUI } from './lobby_ui.js';
import { WeaponSystem } from './weapons.js';
import { AvionicsHud } from './avionics.js';
import { AiPilotsManager } from './ai_pilots.js';

window.__WHOOP_SIM_BOOTED = true;

const settings = new SettingsManager(MAP_ORDER);
const initialFastTier = settings.get('graphicsTier') !== 'full';
const rendererAntialiasOnBoot = !initialFastTier;

const canvas = document.getElementById('sim-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: rendererAntialiasOnBoot,
  powerPreference: 'high-performance',
});
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.12;

function applyRendererGraphicsTier(tier) {
  const isFast = tier !== 'full';
  renderer.setPixelRatio(isFast ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = !isFast;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.needsUpdate = true;
}
applyRendererGraphicsTier(settings.get('graphicsTier'));

const scene = new THREE.Scene();
const courseStore = new CourseStore();
const audio = new AudioEngine();
const world = new WorldManager(scene, renderer);
const ghost = new GhostManager();
const tricks = new TrickEngine(
  settings.get('mapId'),
  settings.get('droneId'),
  settings.get('spawnMode')
);
const school = new FlightSchool(tricks);
const replay = new ReplayManager();
const cameraRig = new CameraRig(renderer.domElement);
const hud = new HudController();
const blackboxOsd = new BlackboxOsd();

const input = new InputManager({
  onFirstGesture: () => {
    audio.arm();
  },
});

const initialMap = getMapDef(settings.get('mapId'));
let activeCourse = courseStore.getActiveCourseResolved(initialMap);
const initialBuilt = world.loadMap(initialMap, {
  weatherMode: settings.get('weatherMode'),
  graphicsTier: settings.get('graphicsTier'),
  courseGates: activeCourse.gates,
  courseSpawn: activeCourse.spawn,
});
const initialSpawn =
  settings.get('spawnMode') === 'free' ? initialMap.freeSpawn : activeCourse.spawn;

const physics = new DronePhysics({
  colliders: initialBuilt.colliders,
  dynamicColliders: initialBuilt.dynamicColliders,
  bounds: initialMap.bounds,
  spawn: initialSpawn,
  droneId: settings.get('droneId'),
  wind: initialMap.wind,
});

const race = new RaceManager(initialBuilt.gates, initialMap.id, settings.get('droneId'), {
  onHighlight: (activeIdx, pulsePhase) => world.updateGateHighlights(activeIdx, pulsePhase),
  onPulse: (pulsePhase) => world.pulseActiveGate(pulsePhase),
});
race.setContext({
  gates: initialBuilt.gates,
  mapId: initialMap.id,
  droneId: settings.get('droneId'),
  courseId: activeCourse.courseId,
  customMedals: activeCourse.isCustom ? activeCourse.medals : null,
});

let paused = false;
let photoMode = false;
let photoHudHidden = false;
let accumulator = 0;
let lastTime = performance.now();
let pendingMapRaf = 0;
let pendingLoadingClearTimer = 0;
let mapLoadToken = 0;
let suppressSettingsWorldApply = false;
let mpCourseOverride = null;
let lastSyncedCourseCode = '';
let hostInitializedRoom = false;

const mpRace = {
  phase: 'lobby', // 'lobby' | 'countdown' | 'racing' | 'finished'
  laps: 3,
  startServerTime: 0,
  lastBeepSec: -1,
  goBannerTimer: 0,
  localFinished: false,
  raceStartMs: 0,
  completedLaps: 0,
  bestLapMs: null,
  standings: [],
};

const mpDogfight = {
  active: false,
  subMode: 'ffa',
  botCount: 0,
  botSkill: 'ace',
  killLimit: 10,
  winnerId: null,
  hp: 100,
  maxHp: 100,
  alive: true,
  respawnTimer: 0,
  killerName: '',
  killerId: null,
  killerPos: null,
  team: 'none',
  teamScores: { blue: 0, red: 0 },
  wave: 1,
  zoneIndex: 0,
  scores: [],
  hitMarkerTimer: 0,
  damageFlashTimer: 0,
  repairing: false,
  kothAccum: 0,
  botSyncTimer: 0,
  smokeTimer: 0,
  repairSyncTimer: 0,
};

const soloSkirmish = {
  active: false,
  subMode: 'ffa',
  botCount: 0,
  botSkill: 'ace',
  kills: 0,
  deaths: 0,
  wave: 1,
};

const elMapLoadingPill = document.getElementById('map-loading-pill');
const elMapLoadingText = document.getElementById('map-loading-text');
const elFpvReticle = document.getElementById('fpv-reticle');
const elWw2Reticle = document.getElementById('ww2-reticle');
const elWw2Hitmarker = document.getElementById('ww2-hitmarker');
const elCombatHud = document.getElementById('combat-hud');
const elCombatJetTelemetry = document.getElementById('combat-jet-telemetry');
const elCombatSpdVal = document.getElementById('combat-spd-val');
const elCombatAltVal = document.getElementById('combat-alt-val');
const elCombatVtolBadge = document.getElementById('combat-vtol-badge');
const elCombatAbBadge = document.getElementById('combat-ab-badge');
const elCombatHpFill = document.getElementById('combat-hp-fill');
const elCombatHpVal = document.getElementById('combat-hp-val');
const elCombatHeatLabel = document.getElementById('combat-heat-label');
const elCombatHeatFill = document.getElementById('combat-heat-fill');
const elCombatHeatVal = document.getElementById('combat-heat-val');
const elCombatSecVal = document.getElementById('combat-sec-val');
const elCombatFlareVal = document.getElementById('combat-flare-val');
const elDamageFlash = document.getElementById('mp-damage-flash');
const elRespawnBanner = document.getElementById('mp-respawn-banner');
const elRespawnText = document.getElementById('mp-respawn-text');
const elQuickSwapRow = document.getElementById('mp-quickswap-row');

let settingsUI = null;
let editor = null;
let net = null;
let remotePilots = null;
let lobbyUI = null;
const weapons = new WeaponSystem({ scene, world, audio });
const avionics = new AvionicsHud();
const aiPilots = new AiPilotsManager(world);

if (elQuickSwapRow) {
  for (const btn of elQuickSwapRow.querySelectorAll('[data-quickswap]')) {
    btn.addEventListener('click', () => {
      const id = btn.dataset.quickswap;
      if (id && COMBAT_DRONE_IDS.includes(id)) {
        applyDroneImmediate(id);
      }
    });
  }
}

function setMapLoadingBanner(mapName = '') {
  if (elMapLoadingPill) {
    elMapLoadingPill.hidden = !mapName;
  }
  if (elMapLoadingText && mapName) {
    elMapLoadingText.textContent = `Loading ${mapName}...`;
  }
  if (settingsUI) {
    settingsUI.setMapLoadingState(mapName);
  }
}

function syncHudAndRenderNow() {
  hud.syncContextChips({
    settings: settings.values,
    race,
    tricks,
    activeCourseName: activeCourse?.name || 'Official Course',
  });
  syncDroneVisuals(0, physics);
  if (settingsUI?.open || paused || lobbyUI?.open) {
    cameraRig.updateMenuOrbit(0, world.drone?.group);
  } else if (!editor?.active && !photoMode && !replay.active) {
    cameraRig.update(0, physics, world.drone?.group);
  }
  if (typeof syncCombatHud === 'function') syncCombatHud();
  world.syncSkyToCamera(cameraRig.camera.position);
  renderer.render(scene, cameraRig.camera);
}

function resolveCourseForMap(activeMap) {
  if (mpCourseOverride && mpCourseOverride.mapId === activeMap.id) {
    return mpCourseOverride;
  }
  return courseStore.getActiveCourseResolved(activeMap);
}

function getMultiplayerSpawn(baseSpawn, mapDef) {
  if (!baseSpawn || !net?.connected) return baseSpawn;
  const slot = net.localSlot || 0;
  if (slot === 0) return baseSpawn;
  const side = slot % 2 === 1 ? 1 : -1;
  const rank = Math.ceil(slot / 2);
  const offset = side * rank * 0.65;
  const yaw = baseSpawn.yaw || 0;
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const b = mapDef?.bounds || { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
  const x = Math.max(b.minX + 0.6, Math.min(b.maxX - 0.6, baseSpawn.x + rx * offset));
  const z = Math.max(b.minZ + 0.6, Math.min(b.maxZ - 0.6, baseSpawn.z + rz * offset));
  return { ...baseSpawn, x, z };
}

function getDogfightSpawn(mapDef, courseObj = activeCourse) {
  if (Array.isArray(mapDef?.pvpSpawns) && mapDef.pvpSpawns.length > 0) {
    const slot = net?.connected ? net.localSlot || 0 : 0;
    return mapDef.pvpSpawns[slot % mapDef.pvpSpawns.length];
  }
  return getActiveSpawn(mapDef, courseObj);
}

function getEffectiveWind(mapDef, weatherMode) {
  if (!mapDef?.wind) return null;
  if (weatherMode === 'alternate' && mapDef.altWeather?.windMult) {
    const mult = mapDef.altWeather.windMult;
    return {
      ...mapDef.wind,
      base: [mapDef.wind.base[0] * mult, (mapDef.wind.base[1] || 0) * mult, mapDef.wind.base[2] * mult],
      gustAmp: (mapDef.wind.gustAmp || 1) * mult,
    };
  }
  return mapDef.wind;
}

function loadMapSync(activeMap, droneId) {
  exitSpecialModes();
  const weatherMode = settings.get('weatherMode');
  const graphicsTier = settings.get('graphicsTier');
  applyRendererGraphicsTier(graphicsTier);
  activeCourse = resolveCourseForMap(activeMap);
  const built = world.loadMap(activeMap, {
    weatherMode,
    graphicsTier,
    courseGates: activeCourse.gates,
    courseSpawn: activeCourse.spawn,
  });
  cameraRig.setMap(activeMap);
  cameraRig.menuOrbitAngle = 0.45;
  physics.setWorld({
    colliders: built.colliders,
    dynamicColliders: built.dynamicColliders,
    bounds: activeMap.bounds,
    spawn: getActiveSpawn(activeMap, activeCourse),
    wind: getEffectiveWind(activeMap, weatherMode),
  });
  race.setContext({
    gates: built.gates,
    mapId: activeMap.id,
    droneId,
    courseId: activeCourse.courseId,
    customMedals: activeCourse.isCustom ? activeCourse.medals : null,
  });
  ghost.setContext(activeMap.id, droneId, activeCourse.courseId);
  tricks.setContext(activeMap.id, droneId, settings.get('spawnMode'));
  replay.clear();
  blackboxOsd.clearLiveHistory();
  input.resetKeyboardThrottle();
  world.updateGateHighlights(race.nextGateIndex, 0);
  const wLabel =
    weatherMode === 'alternate' && activeMap.altWeather ? ` (${activeMap.altWeather.label})` : '';
  const cLabel = activeCourse.isCustom ? ` [${activeCourse.name}]` : '';
  race.notifyBanner(`${activeMap.name}${wLabel}${cLabel} loaded`, 1.8);
  syncHudAndRenderNow();
}

function applyMapImmediate(mapId) {
  const activeMap = getMapDef(mapId);
  mapLoadToken += 1;
  const token = mapLoadToken;
  if (pendingMapRaf) {
    cancelAnimationFrame(pendingMapRaf);
    pendingMapRaf = 0;
  }
  if (pendingLoadingClearTimer) {
    clearTimeout(pendingLoadingClearTimer);
    pendingLoadingClearTimer = 0;
  }

  setMapLoadingBanner(activeMap.name);
  suppressSettingsWorldApply = true;
  try {
    settings.set('mapId', activeMap.id);
  } finally {
    suppressSettingsWorldApply = false;
  }

  const vals = settings.values;
  input.applySettings(vals);
  physics.applySettings(vals);
  cameraRig.applySettings(vals);
  audio.configure({
    droneId: vals.droneId,
    volume: vals.audioVolume,
    ambienceVolume: vals.ambienceVolume,
    muted: vals.audioMuted,
    ambienceType: activeMap.ambience,
  });

  loadMapSync(activeMap, vals.droneId);
  if (settingsUI?.open) settingsUI.render();

  pendingLoadingClearTimer = setTimeout(() => {
    pendingLoadingClearTimer = 0;
    if (token !== mapLoadToken) return;
    setMapLoadingBanner('');
    if (settingsUI?.open) settingsUI.render();
  }, 160);
}

function applyWeatherImmediate(mode, tier = null) {
  const cleanMode = mode
    ? mode === 'alternate'
      ? 'alternate'
      : 'standard'
    : settings.get('weatherMode');
  const cleanTier = tier
    ? tier === 'full'
      ? 'full'
      : 'fast'
    : settings.get('graphicsTier');
  const activeMap = getMapDef(settings.get('mapId'));
  mapLoadToken += 1;
  const token = mapLoadToken;
  if (pendingMapRaf) {
    cancelAnimationFrame(pendingMapRaf);
    pendingMapRaf = 0;
  }
  if (pendingLoadingClearTimer) {
    clearTimeout(pendingLoadingClearTimer);
    pendingLoadingClearTimer = 0;
  }

  const label = tier
    ? `${activeMap.name} (${cleanTier === 'full' ? 'Full' : 'Fast'})`
    : cleanMode === 'alternate' && activeMap.altWeather
      ? activeMap.altWeather.label
      : `${activeMap.name} (Standard)`;
  setMapLoadingBanner(label);

  suppressSettingsWorldApply = true;
  try {
    if (mode) settings.set('weatherMode', cleanMode);
    if (tier) settings.set('graphicsTier', cleanTier);
  } finally {
    suppressSettingsWorldApply = false;
  }

  physics.applySettings(settings.values);
  loadMapSync(activeMap, settings.get('droneId'));
  if (settingsUI?.open) settingsUI.render();

  pendingLoadingClearTimer = setTimeout(() => {
    pendingLoadingClearTimer = 0;
    if (token !== mapLoadToken) return;
    setMapLoadingBanner('');
    if (settingsUI?.open) settingsUI.render();
  }, 160);
}

function applyDroneImmediate(droneId) {
  const activeMap = getMapDef(settings.get('mapId'));
  suppressSettingsWorldApply = true;
  try {
    settings.selectDroneClass(droneId);
  } finally {
    suppressSettingsWorldApply = false;
  }

  const vals = settings.values;
  input.applySettings(vals);
  physics.applySettings(vals);
  cameraRig.applySettings(vals);
  audio.configure({
    droneId: vals.droneId,
    volume: vals.audioVolume,
    ambienceVolume: vals.ambienceVolume,
    muted: vals.audioMuted,
    ambienceType: activeMap.ambience,
  });
  world.setDroneClass(vals.droneId);
  weapons.resetCombatLoadout(vals.droneId);
  const newMaxHp = getDroneClass(vals.droneId).maxHp || 100;
  mpDogfight.maxHp = newMaxHp;
  if (!mpDogfight.active) {
    mpDogfight.hp = newMaxHp;
  }
  exitSpecialModes();
  if (mpDogfight.alive) {
    physics.setSpawn(
      mpDogfight.active || soloSkirmish.active
        ? getDogfightSpawn(activeMap, activeCourse)
        : getActiveSpawn(activeMap, activeCourse)
    );
  }
  if (net?.connected) {
    net.sendProfile({
      callsign: vals.pilotCallsign,
      color: vals.pilotColor,
      droneId: vals.droneId,
    });
  }
  race.setContext({
    mapId: activeMap.id,
    droneId: vals.droneId,
    courseId: activeCourse.courseId,
    customMedals: activeCourse.isCustom ? activeCourse.medals : null,
  });
  ghost.setContext(activeMap.id, vals.droneId, activeCourse.courseId);
  tricks.setContext(activeMap.id, vals.droneId, vals.spawnMode);
  replay.clear();
  blackboxOsd.clearLiveHistory();
  input.resetKeyboardThrottle();
  syncHudAndRenderNow();
  if (settingsUI?.open) settingsUI.render();
}

function applyCourseForCurrentMap(courseId, { startRace = false } = {}) {
  const activeMap = getMapDef(settings.get('mapId'));
  const droneId = settings.get('droneId');
  courseStore.setActiveCourseId(activeMap.id, courseId);
  activeCourse = courseStore.getActiveCourseResolved(activeMap);
  const built = world.setCourseGates(activeCourse.gates, activeCourse.spawn);
  if (startRace && settings.get('spawnMode') === 'free') {
    settings.values.spawnMode = 'race';
  }
  physics.colliders = built.colliders;
  physics.setSpawn(getActiveSpawn(activeMap, activeCourse));
  race.setContext({
    gates: built.gates,
    mapId: activeMap.id,
    droneId,
    courseId: activeCourse.courseId,
    customMedals: activeCourse.isCustom ? activeCourse.medals : null,
  });
  ghost.setContext(activeMap.id, droneId, activeCourse.courseId);
  tricks.setContext(activeMap.id, droneId, settings.get('spawnMode'));
  replay.clear();
  blackboxOsd.clearLiveHistory();
  input.resetKeyboardThrottle();
  world.updateGateHighlights(race.nextGateIndex, 0);
  if (startRace) {
    race.notifyBanner(`Racing: ${activeCourse.name}`, 2.0);
  }
}

function scheduleImmediateMapLoad(activeMap, droneId) {
  mapLoadToken += 1;
  const token = mapLoadToken;
  if (pendingMapRaf) {
    cancelAnimationFrame(pendingMapRaf);
    pendingMapRaf = 0;
  }
  if (pendingLoadingClearTimer) {
    clearTimeout(pendingLoadingClearTimer);
    pendingLoadingClearTimer = 0;
  }
  setMapLoadingBanner(activeMap.name);
  loadMapSync(activeMap, droneId);
  if (settingsUI?.open) settingsUI.render();
  pendingLoadingClearTimer = setTimeout(() => {
    pendingLoadingClearTimer = 0;
    if (token !== mapLoadToken) return;
    setMapLoadingBanner('');
    if (settingsUI?.open) settingsUI.render();
  }, 160);
}

function getActiveSpawn(mapDef, courseObj = activeCourse) {
  const base = settings.get('spawnMode') === 'free' ? mapDef.freeSpawn : courseObj?.spawn || mapDef.launchPad;
  return getMultiplayerSpawn(base, mapDef);
}

function exitSpecialModes() {
  if (replay.active) replay.exit();
  if (editor?.active) {
    editor.exit(false);
    input.setEditorModeActive(false);
  }
  if (photoMode) {
    photoMode = false;
    photoHudHidden = false;
    cameraRig.exitPhotoMode();
    input.setPhotoModeActive(false);
  }
}

function applyAllSettings(changedKeys = null) {
  if (suppressSettingsWorldApply) return;
  const vals = settings.values;
  const mapChanged = !changedKeys || changedKeys.includes('mapId');
  const weatherChanged = Boolean(changedKeys && changedKeys.includes('weatherMode'));
  const graphicsChanged = Boolean(changedKeys && changedKeys.includes('graphicsTier'));
  const droneChanged = !changedKeys || changedKeys.includes('droneId');
  const spawnChanged = !changedKeys || changedKeys.includes('spawnMode');

  input.applySettings(vals);
  physics.applySettings(vals);
  cameraRig.applySettings(vals);
  if (!changedKeys || graphicsChanged) {
    applyRendererGraphicsTier(vals.graphicsTier);
  }
  const activeMap = getMapDef(vals.mapId);
  audio.configure({
    droneId: vals.droneId,
    volume: vals.audioVolume,
    ambienceVolume: vals.ambienceVolume,
    muted: vals.audioMuted,
    ambienceType: activeMap.ambience,
  });
  ghost.setMode(vals.ghostMode || (vals.ghostEnabled ? 'both' : 'off'));

  if (droneChanged) {
    world.setDroneClass(vals.droneId);
  }

  if (mapChanged || weatherChanged || graphicsChanged) {
    scheduleImmediateMapLoad(activeMap, vals.droneId);
  } else if (droneChanged || spawnChanged) {
    exitSpecialModes();
    physics.setSpawn(getActiveSpawn(activeMap, activeCourse));
    race.setContext({
      mapId: activeMap.id,
      droneId: vals.droneId,
      courseId: activeCourse.courseId,
      customMedals: activeCourse.isCustom ? activeCourse.medals : null,
    });
    ghost.setContext(activeMap.id, vals.droneId, activeCourse.courseId);
    tricks.setContext(activeMap.id, vals.droneId, vals.spawnMode);
    replay.clear();
    blackboxOsd.clearLiveHistory();
    input.resetKeyboardThrottle();
    syncHudAndRenderNow();
  }
}

function openEditorMode() {
  if (editor?.active) return;
  paused = false;
  if (settingsUI?.open) settingsUI.close();
  if (replay.active) replay.exit();
  if (photoMode) {
    photoMode = false;
    photoHudHidden = false;
    cameraRig.exitPhotoMode();
    input.setPhotoModeActive(false);
  }
  input.setMenuActive(false);
  input.setEditorModeActive(true);
  editor.enter(getMapDef(settings.get('mapId')));
}

function toggleEditorMode() {
  if (editor?.active) {
    editor.exit(false);
  } else {
    openEditorMode();
  }
}

editor = new TrackEditor({
  scene,
  world,
  courseStore,
  cameraRig,
  audio,
  settings,
  onApplyCourse: (courseId, opts) => {
    applyCourseForCurrentMap(courseId, opts);
  },
  onExit: () => {
    input.setEditorModeActive(false);
    input.setMenuActive(false);
  },
});

settingsUI = new SettingsUI({
  settings,
  input,
  race,
  ghost,
  audio,
  courseStore,
  school,
  tricks,
  onClose: () => {
    input.setMenuActive(paused);
  },
  onResetSchool: () => {
    school.resetProgress();
    race.notifyBanner('Flight School reset', 1.6);
  },
  onResetFreestyleSession: () => {
    tricks.startNewSession(
      settings.get('mapId'),
      settings.get('droneId'),
      settings.get('spawnMode')
    );
    race.notifyBanner('Fresh Freestyle session started', 1.4);
  },
  onOpenEditor: () => {
    openEditorMode();
  },
  onSelectCourse: (courseId) => {
    applyCourseForCurrentMap(courseId, { startRace: false });
    syncHudAndRenderNow();
  },
  onApplyMap: (mapId) => {
    applyMapImmediate(mapId);
  },
  onApplyWeather: (mode) => {
    applyWeatherImmediate(mode);
  },
  onApplyGraphicsTier: (tier) => {
    applyWeatherImmediate(null, tier);
  },
  onApplyDrone: (droneId) => {
    applyDroneImmediate(droneId);
  },
});

remotePilots = new RemotePilotsManager(world);

function resetMultiplayerRaceState() {
  mpRace.phase = 'lobby';
  mpRace.startServerTime = 0;
  mpRace.lastBeepSec = -1;
  mpRace.goBannerTimer = 0;
  mpRace.localFinished = false;
  mpRace.raceStartMs = 0;
  mpRace.completedLaps = 0;
  mpRace.bestLapMs = null;
  mpRace.standings = [];
  input.setThrottleLocked(false);
}

function resetMultiplayerDogfightState() {
  mpDogfight.active = false;
  mpDogfight.subMode = 'ffa';
  mpDogfight.botCount = 0;
  mpDogfight.killLimit = 10;
  mpDogfight.winnerId = null;
  mpDogfight.maxHp = getDroneClass(settings.get('droneId')).maxHp || 100;
  mpDogfight.hp = mpDogfight.maxHp;
  mpDogfight.alive = true;
  mpDogfight.respawnTimer = 0;
  mpDogfight.killerName = '';
  mpDogfight.killerId = null;
  mpDogfight.killerPos = null;
  mpDogfight.team = 'none';
  mpDogfight.teamScores = { blue: 0, red: 0 };
  mpDogfight.wave = 1;
  mpDogfight.zoneIndex = 0;
  mpDogfight.scores = [];
  mpDogfight.hitMarkerTimer = 0;
  mpDogfight.damageFlashTimer = 0;
  mpDogfight.repairing = false;
  weapons.clear();
  if (!soloSkirmish.active) {
    aiPilots.clear();
    world.setSkyZone(null, false);
  }
  input.setThrottleLocked(false);
}

function startSoloSkirmish({ mapId = '', subMode = 'ffa', botCount = 3, botSkill = 'ace' } = {}) {
  if (net?.connected) return;
  if (mapId && mapId !== settings.get('mapId')) {
    applyMapImmediate(mapId);
  }
  if (!COMBAT_DRONE_IDS.includes(settings.get('droneId'))) {
    applyDroneImmediate('gunship');
  }
  const activeMap = getMapDef(settings.get('mapId'));
  const mhp = getDroneClass(settings.get('droneId')).maxHp || 100;
  soloSkirmish.active = true;
  soloSkirmish.subMode = subMode || 'ffa';
  soloSkirmish.botCount = Math.max(1, Math.min(6, Math.round(botCount)));
  soloSkirmish.botSkill = botSkill || 'ace';
  soloSkirmish.kills = 0;
  soloSkirmish.deaths = 0;
  soloSkirmish.wave = 1;

  mpDogfight.maxHp = mhp;
  mpDogfight.hp = mhp;
  mpDogfight.alive = true;
  mpDogfight.respawnTimer = 0;
  mpDogfight.killerName = '';
  mpDogfight.killerId = null;
  mpDogfight.killerPos = null;
  mpDogfight.zoneIndex = 0;
  weapons.clear();
  weapons.resetCombatLoadout(settings.get('droneId'));
  world.resetDestructibles();
  aiPilots.spawnSquadron({
    count: soloSkirmish.botCount,
    subMode: soloSkirmish.subMode,
    skill: soloSkirmish.botSkill,
    mapDef: activeMap,
    wave: 1,
  });
  if (soloSkirmish.subMode === 'koth' && activeMap.skyZones?.length) {
    world.setSkyZone(activeMap.skyZones[0], true, 0xfacc15);
  } else {
    world.setSkyZone(null, false);
  }
  if (lobbyUI?.open) lobbyUI.close();
  if (settingsUI?.open) settingsUI.close();
  paused = false;
  exitSpecialModes();
  input.setMenuActive(false);
  input.setThrottleLocked(false);
  physics.setSpawn(getDogfightSpawn(activeMap, activeCourse));
  race.notifyBanner(`SKIRMISH LIVE: ${soloSkirmish.botCount} AI HOSTILES INBOUND`, 2.4);
}

function stopSoloSkirmish() {
  soloSkirmish.active = false;
  aiPilots.clear();
  world.setSkyZone(null, false);
  mpDogfight.alive = true;
  mpDogfight.hp = mpDogfight.maxHp;
  input.setThrottleLocked(false);
}

function syncCombatHud() {
  const droneId = settings.get('droneId');
  const isCombatAircraft = COMBAT_DRONE_IDS.includes(droneId);
  const isJet = droneId === 'fighterjet' || droneId === 'warthog' || droneId === 'vtol';
  const combatModeActive = mpDogfight.active || soloSkirmish.active;
  const showCombat =
    !paused &&
    !settingsUI?.open &&
    !lobbyUI?.open &&
    !photoMode &&
    !editor?.active &&
    !replay.active &&
    (isCombatAircraft || combatModeActive);

  const showReticle = showCombat && cameraRig.mode === 'fpv' && mpDogfight.alive;
  if (elWw2Reticle) {
    elWw2Reticle.hidden = !showReticle;
    elWw2Reticle.classList.toggle('jet-hud', isJet);
  }
  if (elFpvReticle) elFpvReticle.hidden = showReticle;
  if (elWw2Hitmarker) elWw2Hitmarker.hidden = !(showReticle && mpDogfight.hitMarkerTimer > 0);
  if (elDamageFlash) elDamageFlash.hidden = !(mpDogfight.damageFlashTimer > 0);

  if (elRespawnBanner) {
    const showDead = combatModeActive && !mpDogfight.alive && !mpDogfight.winnerId;
    elRespawnBanner.hidden = !showDead;
    if (showDead && elRespawnText) {
      const sec = Math.max(1, Math.ceil(mpDogfight.respawnTimer));
      elRespawnText.textContent = `SHOT DOWN BY ${mpDogfight.killerName || 'PILOT'} | RESPAWNING IN ${sec}s`;
    }
    if (elQuickSwapRow) {
      elQuickSwapRow.hidden = Boolean(mpDogfight.active && net.roomSettings?.classRule === 'match');
    }
  }

  if (elCombatHud) {
    elCombatHud.hidden = !showCombat;
    if (showCombat) {
      if (elCombatJetTelemetry) elCombatJetTelemetry.hidden = !isJet;
      if (isJet) {
        const spd = Math.round(physics.velocity.length());
        const alt = Math.max(0, Math.round(physics.position.y));
        if (elCombatSpdVal) elCombatSpdVal.textContent = `SPD ${spd}m/s`;
        if (elCombatAltVal) elCombatAltVal.textContent = `ALT ${alt}m`;
        if (elCombatVtolBadge) {
          elCombatVtolBadge.hidden = droneId !== 'vtol';
          if (droneId === 'vtol') {
            elCombatVtolBadge.textContent = physics.vtolJetMode ? 'JET' : 'HOVER';
          }
        }
        if (elCombatAbBadge) {
          elCombatAbBadge.hidden = physics.throttle < 0.72 || (droneId === 'vtol' && !physics.vtolJetMode);
        }
      } else if (elCombatVtolBadge) {
        elCombatVtolBadge.hidden = true;
      }
      if (elCombatHeatLabel) {
        elCombatHeatLabel.textContent =
          droneId === 'blackhawk'
            ? 'MINIGUN'
            : droneId === 'warthog'
              ? 'GAU-8'
              : droneId === 'fighterjet' || droneId === 'vtol'
                ? 'VULCAN'
                : 'MG HEAT';
      }
      const mhp = Math.max(1, mpDogfight.maxHp || 100);
      const hpVal = Math.max(0, Math.round(mpDogfight.hp));
      const hpPct = Math.max(0, Math.min(100, Math.round((hpVal / mhp) * 100)));
      if (elCombatHpFill) {
        elCombatHpFill.style.width = `${hpPct}%`;
        elCombatHpFill.style.background =
          hpPct > 50 ? 'var(--green)' : hpPct > 25 ? 'var(--amber)' : 'var(--danger)';
      }
      if (elCombatHpVal) elCombatHpVal.textContent = String(hpVal);
      const heatPct = Math.max(0, Math.min(100, Math.round(weapons.heat)));
      if (elCombatHeatFill) {
        elCombatHeatFill.style.width = `${heatPct}%`;
        elCombatHeatFill.classList.toggle('overheat', weapons.overheated);
      }
      if (elCombatHeatVal) {
        elCombatHeatVal.textContent = weapons.overheated ? 'OVERHEAT' : `${heatPct}%`;
      }
      if (elCombatSecVal) {
        elCombatSecVal.textContent = `${weapons.secName} ${weapons.secAmmo}/${weapons.secMax}`;
      }
      if (elCombatFlareVal) {
        elCombatFlareVal.textContent = `FLR ${weapons.flareCharges}/3`;
      }
    }
  }
}

function sendLocalRaceProgress(finished = false, totalMs = 0, lapMs = 0) {
  if (!net?.connected) return;
  const gateCount = Math.max(1, race.gates.length);
  const gatesPassed = finished
    ? mpRace.laps * gateCount
    : mpRace.completedLaps * gateCount + race.nextGateIndex;
  net.sendRaceProgress({
    lap: Math.min(mpRace.laps, mpRace.completedLaps + 1),
    gateIndex: race.nextGateIndex,
    gatesPassed,
    lapMs,
    totalMs,
    bestLapMs: mpRace.bestLapMs,
    finished,
  });
}

function handleLocalRaceEvent(raceEvent) {
  if (!raceEvent) return;
  if (raceEvent.type === 'lap_start') {
    ghost.startLap(physics.position, physics.quaternion);
    world.triggerGatePulse(raceEvent.gate, 0x2ee6c5);
    hud.triggerSplitFlash('neutral');
    audio.playGateChime(null);
  } else if (raceEvent.type === 'gate') {
    const faster =
      raceEvent.deltaMs !== null && raceEvent.deltaMs !== undefined
        ? raceEvent.deltaMs <= 0
        : null;
    world.triggerGatePulse(
      raceEvent.gate,
      faster === true ? 0x4ade80 : faster === false ? 0xf06565 : 0x2ee6c5
    );
    hud.triggerSplitFlash(faster === true ? 'faster' : faster === false ? 'slower' : 'neutral');
    audio.playGateChime(faster);
  } else if (raceEvent.type === 'lap') {
    ghost.finishLap(raceEvent.lapMs, physics.position, physics.quaternion, raceEvent.isNewBest);
    world.triggerGatePulse(raceEvent.gate, raceEvent.isNewBest ? 0xfacc15 : 0x2ee6c5);
    hud.triggerSplitFlash('lap');
    audio.playLapChime(raceEvent.isNewBest);
  }

  const schoolAlerts = school.onRaceEvent(raceEvent);
  if (schoolAlerts.length > 0) {
    race.notifyBanner(schoolAlerts[0], 2.8);
    audio.playSchoolChime();
  }

  if (net?.connected && mpRace.phase === 'racing' && !mpRace.localFinished) {
    if (raceEvent.type === 'lap') {
      mpRace.completedLaps += 1;
      if (mpRace.bestLapMs === null || raceEvent.lapMs < mpRace.bestLapMs) {
        mpRace.bestLapMs = raceEvent.lapMs;
      }
      if (mpRace.completedLaps >= mpRace.laps) {
        mpRace.localFinished = true;
        const totalMs = Math.max(1, Math.round(performance.now() - mpRace.raceStartMs));
        sendLocalRaceProgress(true, totalMs, raceEvent.lapMs);
        race.notifyBanner(`Finished P? (${(totalMs / 1000).toFixed(2)}s)`, 2.5);
      } else {
        sendLocalRaceProgress(false, 0, raceEvent.lapMs);
      }
    } else {
      sendLocalRaceProgress(false, 0, Math.round(race.currentLapMs));
    }
  }
}

function applyRemoteRoomState(msg) {
  remotePilots.syncPeers(msg.peers, net.localId);

  const rs = msg.settings || {};
  const targetMapId = rs.mapId || settings.get('mapId');
  const targetWeather = rs.weatherMode || settings.get('weatherMode');
  const targetSpawnMode = rs.spawnMode || settings.get('spawnMode');
  const targetCourseCode = typeof rs.courseCode === 'string' ? rs.courseCode : '';

  let courseOverrideChanged = false;
  if (targetCourseCode !== lastSyncedCourseCode) {
    lastSyncedCourseCode = targetCourseCode;
    courseOverrideChanged = true;
    if (targetCourseCode.startsWith('WS4C1:')) {
      try {
        const decoded = decodeCourseShareCode(targetCourseCode);
        mpCourseOverride = {
          courseId: `mp_${decoded.mapId}`,
          mapId: decoded.mapId,
          name: decoded.name || rs.courseName || 'Host Course',
          isCustom: true,
          gates: decoded.gates,
          spawn: decoded.spawn,
          medals: estimateCourseBaseMedals(decoded.gates, decoded.spawn),
        };
      } catch {
        mpCourseOverride = null;
      }
    } else {
      mpCourseOverride = null;
    }
  }

  const mapChanged = targetMapId !== settings.get('mapId');
  const weatherChanged = targetWeather !== settings.get('weatherMode');
  const spawnChanged = targetSpawnMode !== settings.get('spawnMode');

  if (mapChanged || weatherChanged || spawnChanged) {
    suppressSettingsWorldApply = true;
    try {
      settings.set('mapId', targetMapId);
      settings.set('weatherMode', targetWeather);
      settings.set('spawnMode', targetSpawnMode);
    } finally {
      suppressSettingsWorldApply = false;
    }
  }

  if (rs.classRule === 'match' && rs.hostDroneId && rs.hostDroneId !== settings.get('droneId')) {
    applyDroneImmediate(rs.hostDroneId);
  }

  if (mapChanged || weatherChanged) {
    loadMapSync(getMapDef(targetMapId), settings.get('droneId'));
  } else if (courseOverrideChanged) {
    const activeMap = getMapDef(settings.get('mapId'));
    activeCourse = resolveCourseForMap(activeMap);
    const built = world.setCourseGates(activeCourse.gates, activeCourse.spawn);
    physics.colliders = built.colliders;
    physics.setSpawn(getActiveSpawn(activeMap, activeCourse));
    race.setContext({
      gates: built.gates,
      mapId: activeMap.id,
      droneId: settings.get('droneId'),
      courseId: activeCourse.courseId,
      customMedals: activeCourse.isCustom ? activeCourse.medals : null,
    });
    world.updateGateHighlights(race.nextGateIndex, 0);
    syncHudAndRenderNow();
  } else if (spawnChanged) {
    const activeMap = getMapDef(settings.get('mapId'));
    physics.setSpawn(getActiveSpawn(activeMap, activeCourse));
    syncHudAndRenderNow();
  }

  const rRace = msg.race || {};
  mpRace.standings = Array.isArray(rRace.standings) ? rRace.standings : [];
  if (rRace.phase === 'countdown' && (mpRace.phase !== 'countdown' || rRace.startServerTime !== mpRace.startServerTime)) {
    mpRace.phase = 'countdown';
    mpRace.laps = rRace.laps || 3;
    mpRace.startServerTime = rRace.startServerTime || Date.now() + 3400;
    mpRace.lastBeepSec = -1;
    mpRace.goBannerTimer = 0;
    mpRace.localFinished = false;
    mpRace.completedLaps = 0;
    mpRace.bestLapMs = null;
    if (lobbyUI?.open) lobbyUI.close();
    if (settingsUI?.open) settingsUI.close();
    paused = false;
    exitSpecialModes();
    input.setMenuActive(false);
    const activeMap = getMapDef(settings.get('mapId'));
    physics.setSpawn(getActiveSpawn(activeMap, activeCourse));
    race.restartCourse(false);
    input.setThrottleLocked(true);
    lobbyUI.podiumDismissed = false;
    sendLocalRaceProgress(false, 0, 0);
  } else if (rRace.phase === 'lobby' && mpRace.phase !== 'lobby') {
    resetMultiplayerRaceState();
  } else if (rRace.phase === 'finished') {
    mpRace.phase = 'finished';
    input.setThrottleLocked(false);
  }

  const rDf = msg.dogfight || null;
  if (rDf) {
    const wasActive = mpDogfight.active;
    mpDogfight.active = Boolean(rDf.active);
    mpDogfight.subMode = rDf.subMode || 'ffa';
    mpDogfight.botCount = rDf.botCount || 0;
    mpDogfight.botSkill = rDf.botSkill || 'ace';
    mpDogfight.killLimit = rDf.killLimit || 10;
    mpDogfight.winnerId = rDf.winnerId || null;
    mpDogfight.teamScores = rDf.teamScores || { blue: 0, red: 0 };
    mpDogfight.wave = rDf.wave || 1;
    mpDogfight.zoneIndex = rDf.zoneIndex || 0;
    mpDogfight.scores = Array.isArray(rDf.scores) ? rDf.scores : [];
    const myRow = mpDogfight.scores.find((s) => s.id === net.localId);
    if (myRow) {
      mpDogfight.hp = myRow.hp;
      mpDogfight.maxHp = myRow.maxHp || 100;
      mpDogfight.alive = Boolean(myRow.alive);
      mpDogfight.team = myRow.team || 'none';
    }
    for (const row of mpDogfight.scores) {
      const rp = remotePilots.peers.get(row.slot);
      if (rp) rp.team = row.team || 'none';
    }
    if (mpDogfight.active && !wasActive) {
      soloSkirmish.active = false;
      mpDogfight.alive = true;
      mpDogfight.respawnTimer = 0;
      mpDogfight.killerName = '';
      mpDogfight.killerId = null;
      mpDogfight.killerPos = null;
      weapons.clear();
      world.resetDestructibles();
      if (lobbyUI?.open) lobbyUI.close();
      if (settingsUI?.open) settingsUI.close();
      paused = false;
      exitSpecialModes();
      input.setMenuActive(false);
      input.setThrottleLocked(false);
      lobbyUI.podiumDismissed = false;
      if (rs.classRule !== 'match' && !COMBAT_DRONE_IDS.includes(settings.get('droneId'))) {
        applyDroneImmediate('gunship');
      }
      weapons.resetCombatLoadout(settings.get('droneId'));
      mpDogfight.maxHp = getDroneClass(settings.get('droneId')).maxHp || 100;
      mpDogfight.hp = myRow?.hp ?? mpDogfight.maxHp;
      const activeMap = getMapDef(settings.get('mapId'));
      physics.setSpawn(getDogfightSpawn(activeMap, activeCourse));
      if (net.isHost && mpDogfight.botCount > 0) {
        aiPilots.spawnSquadron({
          count: mpDogfight.botCount,
          subMode: mpDogfight.subMode,
          skill: mpDogfight.botSkill,
          mapDef: activeMap,
          wave: mpDogfight.wave || 1,
        });
      } else {
        aiPilots.clear();
      }
      if (mpDogfight.subMode === 'koth' && activeMap.skyZones?.length) {
        world.setSkyZone(activeMap.skyZones[mpDogfight.zoneIndex % activeMap.skyZones.length], true, 0xfacc15);
      } else {
        world.setSkyZone(null, false);
      }
      race.notifyBanner('DOGFIGHT LIVE! FIRE: SPACE | SEC: Q | FLR: E', 2.4);
    } else if (!mpDogfight.active && wasActive && !mpDogfight.winnerId) {
      resetMultiplayerDogfightState();
    } else if (mpDogfight.active) {
      const activeMap = getMapDef(settings.get('mapId'));
      if (mpDogfight.subMode === 'koth' && activeMap.skyZones?.length) {
        world.setSkyZone(activeMap.skyZones[mpDogfight.zoneIndex % activeMap.skyZones.length], true, 0xfacc15);
      }
    }
  }

  lobbyUI?.render();
}

function pushHostRoomSnapshot({ mode = 'free', laps = 3, classRule = 'open' } = {}) {
  if (!net?.connected || !net.isHost) return;
  const targetMapId = settings.get('mapId');
  const activeId = courseStore.getActiveCourseId(targetMapId);
  let courseCode = '';
  let courseName = 'Official Course';
  if (activeId && activeId !== 'official') {
    const saved = courseStore.getCourse(targetMapId, activeId);
    if (saved) {
      courseCode = encodeCourseShareCode({
        mapId: targetMapId,
        name: saved.name,
        spawn: saved.spawn,
        gates: saved.gates,
      });
      courseName = saved.name;
    }
  }
  net.sendRoomUpdate({
    mapId: targetMapId,
    weatherMode: settings.get('weatherMode'),
    spawnMode: settings.get('spawnMode'),
    mode,
    laps,
    classRule,
    courseCode,
    courseName,
  });
}

net = new MultiplayerClient({
  onStatus: (status) => {
    if (status === 'connecting') {
      hostInitializedRoom = false;
    } else if (status === 'offline') {
      remotePilots.clear();
      mpCourseOverride = null;
      lastSyncedCourseCode = '';
      hostInitializedRoom = false;
      resetMultiplayerRaceState();
      resetMultiplayerDogfightState();
      lobbyUI?.updateLive(0, mpRace, race.gates.length, mpDogfight);
    }
    lobbyUI?.render();
  },
  onRoomState: (msg) => {
    if (net.isHost && !hostInitializedRoom) {
      hostInitializedRoom = true;
      if ((msg.peers || []).length <= 1) {
        const rs = msg.settings || {};
        const localMap = settings.get('mapId');
        const localWeather = settings.get('weatherMode');
        const localSpawn = settings.get('spawnMode');
        const localCourseId = courseStore.getActiveCourseId(localMap);
        if (
          localMap !== rs.mapId ||
          localWeather !== rs.weatherMode ||
          localSpawn !== rs.spawnMode ||
          localCourseId !== 'official'
        ) {
          remotePilots.syncPeers(msg.peers, net.localId);
          pushHostRoomSnapshot();
          lobbyUI?.render();
          return;
        }
      }
    }
    applyRemoteRoomState(msg);
  },
  onPose: (pose) => {
    remotePilots.pushPose(pose);
  },
  onStandings: (msg) => {
    mpRace.standings = Array.isArray(msg.standings) ? msg.standings : [];
    if (msg.phase === 'finished') {
      mpRace.phase = 'finished';
      input.setThrottleLocked(false);
    }
    lobbyUI?.updateLive(0, mpRace, race.gates.length, mpDogfight);
  },
  onDogfightEvent: (ev) => {
    if (Array.isArray(ev.scores)) mpDogfight.scores = ev.scores;
    if (ev.teamScores) mpDogfight.teamScores = ev.teamScores;
    if (Number.isFinite(ev.zoneIndex)) {
      mpDogfight.zoneIndex = ev.zoneIndex;
      const activeMap = getMapDef(settings.get('mapId'));
      if (mpDogfight.subMode === 'koth' && activeMap.skyZones?.length) {
        world.setSkyZone(activeMap.skyZones[ev.zoneIndex % activeMap.skyZones.length], true, 0xfacc15);
      }
    }
    if (ev.winnerId !== undefined) {
      mpDogfight.winnerId = ev.winnerId;
      if (ev.winnerId) {
        mpDogfight.active = false;
        input.setThrottleLocked(false);
        aiPilots.clear();
        world.setSkyZone(null, false);
      }
    }
    if (ev.kind === 'hit') {
      if (ev.targetId === net.localId) {
        mpDogfight.hp = Number.isFinite(ev.targetHp) ? ev.targetHp : Math.max(0, mpDogfight.hp - (ev.dmg || 20));
        mpDogfight.damageFlashTimer = 0.25;
        cameraRig.addTrauma(0.45);
        audio.playDamageImpact();
      } else if (ev.attackerId === net.localId) {
        mpDogfight.hitMarkerTimer = 0.16;
        audio.playHitMarker(false);
      }
    } else if (ev.kind === 'kill') {
      weapons.spawnExplosion(new THREE.Vector3(ev.x || 0, ev.y || 1, ev.z || 0), 5.5, 0xff4d2e);
      audio.playExplosion(0.85);
      lobbyUI?.showTrickToast(ev.attackerCallsign || 'PILOT', `SHOT DOWN ${ev.targetCallsign || 'TARGET'}`, 100, '#ff5e3a');
      if (ev.attackerId === net.localId) {
        mpDogfight.hitMarkerTimer = 0.28;
        audio.playHitMarker(true);
      }
      if (ev.targetId === net.localId) {
        mpDogfight.hp = 0;
        mpDogfight.alive = false;
        mpDogfight.respawnTimer = 3.0;
        mpDogfight.killerName = ev.attackerCallsign || 'PILOT';
        mpDogfight.killerId = ev.attackerId || null;
        mpDogfight.killerPos = new THREE.Vector3(ev.x || 0, ev.y || 8, ev.z || 0);
        mpDogfight.damageFlashTimer = 0.45;
        cameraRig.addTrauma(0.95);
        audio.playCrashFx(1.0, true);
        if (!mpDogfight.winnerId) {
          input.setThrottleLocked(true);
        }
      }
    }
    lobbyUI?.updateLive(0, mpRace, race.gates.length, mpDogfight, soloSkirmish);
    syncCombatHud();
  },
  onCombatFx: (fx) => {
    if (fx.kind === 'ordnance') weapons.spawnRemoteOrdnance(fx);
    else if (fx.kind === 'flares') weapons.spawnRemoteFlares(fx);
    else if (fx.kind === 'explosion') {
      weapons.spawnExplosion(new THREE.Vector3(fx.x || 0, fx.y || 2, fx.z || 0), fx.radius || 5, 0xff6b2b);
      audio.playExplosion(0.75);
    }
  },
  onBotSync: (msg) => {
    if (!net.isHost) {
      aiPilots.applyRemoteSync(msg.bots);
    }
  },
  onBotHit: (msg) => {
    if (!net.isHost) return;
    const res = aiPilots.applyDamage(msg.botId, msg.dmg || 20);
    if (res?.killed && res.bot) {
      weapons.spawnExplosion(res.bot.position, 5.5, 0xff5e3a);
      audio.playExplosion(0.85);
      lobbyUI?.showTrickToast(msg.attackerCallsign || 'PILOT', `SPLASHED ${res.bot.callsign}`, 100, '#38bdf8');
      net.sendCombatFx({ kind: 'explosion', x: res.bot.position.x, y: res.bot.position.y, z: res.bot.position.z, radius: 5.5 });
    }
  },
  onDestructibleHit: (msg) => {
    const res = world.damageDestructible(msg.id, msg.dmg || 20);
    if (res?.destroyed && res.target) {
      weapons.spawnExplosion(res.target.pos, 7.5, 0xff6b2b);
      audio.playExplosion(1.1);
      lobbyUI?.showTrickToast('STRIKE', `${res.target.name} DESTROYED`, 250, '#ffaa3b');
    }
  },
  onEvent: (ev) => {
    if (ev.kind === 'crash') {
      const colorNum = parseInt(String(ev.color || '#ff5ec4').replace('#', ''), 16) || 0xff5ec4;
      world.triggerCrashDebris(new THREE.Vector3(ev.x, ev.y, ev.z), new THREE.Vector3(0, 1.5, 0), 0.9, colorNum);
    } else if (ev.kind === 'trick' && ev.trickName) {
      lobbyUI?.showTrickToast(ev.callsign || 'PILOT', ev.trickName, ev.points || 0, ev.color);
    }
  },
  onError: (message) => {
    lobbyUI?.showError(message);
    race.notifyBanner(message, 2.2);
  },
});

lobbyUI = new LobbyUI({
  settings,
  net,
  courseStore,
  onClose: () => {
    input.setMenuActive(Boolean(settingsUI?.open || paused));
  },
  onProfileChange: () => {
    if (net.connected) {
      net.sendProfile({
        callsign: settings.get('pilotCallsign'),
        color: settings.get('pilotColor'),
        droneId: settings.get('droneId'),
      });
    }
  },
  onHostRoomUpdate: ({ mapId, courseId, weatherMode, mode, spawnMode, laps, classRule }) => {
    if (!net.connected || !net.isHost) return;
    const targetMapId = mapId || settings.get('mapId');
    let courseCode = '';
    let courseName = 'Official Course';
    if (courseId && courseId !== 'official') {
      const saved = courseStore.getCourse(targetMapId, courseId);
      if (saved) {
        courseCode = encodeCourseShareCode({
          mapId: targetMapId,
          name: saved.name,
          spawn: saved.spawn,
          gates: saved.gates,
        });
        courseName = saved.name;
      }
      courseStore.setActiveCourseId(targetMapId, courseId);
    } else {
      courseStore.setActiveCourseId(targetMapId, 'official');
    }
    net.sendRoomUpdate({
      mapId: targetMapId,
      weatherMode,
      mode,
      spawnMode,
      laps,
      classRule,
      courseCode,
      courseName,
    });
  },
  onStartRace: (laps) => {
    if (net.connected && net.isHost) {
      net.sendRaceStart(laps);
    }
  },
  onStartDogfight: ({ killLimit = 10, loadout = 'open', subMode = 'ffa', botCount = 0, botSkill = 'ace', mapId = '' } = {}) => {
    if (net.connected && net.isHost) {
      if (mapId) {
        courseStore.setActiveCourseId(mapId, 'official');
      }
      net.sendDogfightStart({ killLimit, loadout, subMode, botCount, botSkill, mapId });
    }
  },
  onSoloSkirmish: (opts) => {
    startSoloSkirmish(opts);
  },
  onStopSoloSkirmish: () => {
    stopSoloSkirmish();
  },
  onSelectAircraft: (droneId) => {
    applyDroneImmediate(droneId);
  },
  onFreeFly: () => {
    if (net.connected && net.isHost) {
      net.sendRaceAbort();
    }
  },
  onLeaveRoom: () => {
    const hadOverride = Boolean(mpCourseOverride);
    net.disconnect();
    remotePilots.clear();
    mpCourseOverride = null;
    lastSyncedCourseCode = '';
    hostInitializedRoom = false;
    resetMultiplayerRaceState();
    resetMultiplayerDogfightState();
    lobbyUI?.updateLive(0, mpRace, race.gates.length, mpDogfight);
    if (hadOverride) {
      loadMapSync(getMapDef(settings.get('mapId')), settings.get('droneId'));
    }
  },
});

settings.subscribe((_, changedKeys) => {
  applyAllSettings(changedKeys);
});

// Initialize subsystems to persisted settings without redundant map rebuild
cameraRig.setMap(initialMap);
world.setDroneClass(settings.get('droneId'));
input.applySettings(settings.values);
physics.applySettings(settings.values);
cameraRig.applySettings(settings.values);
audio.configure({
  droneId: settings.get('droneId'),
  volume: settings.get('audioVolume'),
  ambienceVolume: settings.get('ambienceVolume'),
  muted: settings.get('audioMuted'),
  ambienceType: initialMap.ambience,
});
ghost.setMode(settings.get('ghostMode'));
ghost.setContext(initialMap.id, settings.get('droneId'), activeCourse.courseId);
world.updateGateHighlights(race.nextGateIndex, 0);

function handleResetPad() {
  physics.resetToPad();
  input.resetKeyboardThrottle();
  blackboxOsd.clearLiveHistory();
}

function handleRestartCourse() {
  physics.resetToPad();
  input.resetKeyboardThrottle();
  blackboxOsd.clearLiveHistory();
  race.restartCourse(true);
  ghost.stopRecording();
  tricks.startNewSession(
    settings.get('mapId'),
    settings.get('droneId'),
    settings.get('spawnMode')
  );
}

function toggleFlightHud() {
  const next = !settings.get('showFlightHud');
  settings.set('showFlightHud', next);
  hud.syncContextChips({
    settings: settings.values,
    race,
    tricks,
    activeCourseName: activeCourse?.name || 'Official Course',
  });
  race.notifyBanner(next ? 'Flight HUD ON (I)' : 'Flight HUD OFF (I)', 1.1);
}

function toggleBlackboxOsd() {
  const next = !settings.get('blackboxOsdEnabled');
  settings.set('blackboxOsdEnabled', next);
  hud.syncContextChips({
    settings: settings.values,
    race,
    tricks,
    activeCourseName: activeCourse?.name || 'Official Course',
  });
  blackboxOsd.update({
    dt: 0,
    settings: settings.values,
    inputState: input.state,
    physics,
    tricks,
    replay,
    paused,
    settingsOpen: settingsUI.open,
    photoMode,
    editorActive: editor.active,
  });
  if (!replay.active) {
    race.notifyBanner(next ? 'Blackbox OSD ON (K)' : 'Blackbox OSD OFF (K)', 1.1);
  }
}

function toggleLobbyModal() {
  if (!lobbyUI) return;
  if (lobbyUI.open) {
    lobbyUI.close();
  } else {
    paused = false;
    if (settingsUI?.open) settingsUI.close();
    exitSpecialModes();
    lobbyUI.show();
    input.setMenuActive(true);
  }
}

function toggleReplayMode() {
  if (replay.active) {
    replay.exit();
    race.notifyBanner('Exited Replay', 1.1);
    return;
  }
  if (!replay.hasRecording()) {
    race.notifyBanner('Fly a few seconds first to record a replay', 1.8);
    return;
  }
  paused = false;
  if (settingsUI.open) settingsUI.close();
  if (photoMode) {
    photoMode = false;
    cameraRig.exitPhotoMode();
    input.setPhotoModeActive(false);
  }
  input.setMenuActive(false);
  replay.enter();
}

function togglePhotoMode() {
  if (photoMode) {
    photoMode = false;
    photoHudHidden = false;
    cameraRig.exitPhotoMode();
    input.setPhotoModeActive(false);
    race.notifyBanner('Exited Photo Mode', 1.1);
    return;
  }
  paused = false;
  if (settingsUI.open) settingsUI.close();
  if (replay.active) replay.exit();
  photoMode = true;
  photoHudHidden = false;
  input.setMenuActive(false);
  input.setPhotoModeActive(true);
  cameraRig.enterPhotoMode(physics.position);
}

function capturePhotoPng() {
  renderer.render(scene, cameraRig.camera);
  try {
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `whoop-sim-${settings.get('mapId')}-${Date.now()}.png`;
    a.click();
  } catch {
    // Ignore in restricted environments
  }
}

function syncDroneVisuals(dt, poseSource) {
  if (world.drone) {
    world.drone.group.position.copy(poseSource.position);
    world.drone.group.quaternion.copy(poseSource.quaternion);
    world.drone.tailLedMat.color.setHex(physics.mode === 'angle' ? 0x2ee6c5 : 0xf59e42);

    const spinSpeed = 16 + (poseSource.throttle || 0) * 105;
    const isCoax = world.drone.props.length === 8;
    for (let i = 0; i < world.drone.props.length; i += 1) {
      const prop = world.drone.props[i];
      if (prop.userData?.spinAxis === 'x') {
        prop.rotation.x += spinSpeed * 1.35 * dt;
        continue;
      }
      const idx = isCoax ? i >> 1 : i;
      const baseDir = idx === 0 || idx === 3 ? 1 : -1;
      const dir = isCoax && i % 2 === 1 ? -baseDir : baseDir;
      prop.rotation.y += dir * spinSpeed * dt;
    }
    if (world.drone.vtolNozzle) {
      world.drone.vtolNozzle.rotation.x = -(1 - (physics.vtolBlend || 0)) * Math.PI * 0.48;
    }
    if (world.drone.afterburner) {
      const thr = Math.max(0, Math.min(1, poseSource.throttle || 0));
      world.drone.afterburner.visible = thr > 0.08;
      world.drone.afterburner.scale.set(0.8 + thr * 0.45, 0.45 + thr * 1.45, 0.8 + thr * 0.45);
      if (world.drone.afterburner.material) {
        world.drone.afterburner.material.opacity = 0.35 + thr * 0.6;
      }
    }
  }

  for (const gObj of [world.ghost, world.friendGhost]) {
    if (gObj && gObj.group.visible) {
      for (let i = 0; i < gObj.props.length; i += 1) {
        const dir = i === 0 || i === 3 ? 1 : -1;
        gObj.props[i].rotation.y += dir * 68 * dt;
      }
    }
  }
}

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const isFast = settings.get('graphicsTier') !== 'full';
  renderer.setPixelRatio(isFast ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(w, h);
  cameraRig.resize(w, h);
}
window.addEventListener('resize', onResize);

// Clickable HUD chips & overlays
document.getElementById('hud-mode')?.addEventListener('click', () => {
  audio.playUiClick();
  physics.toggleMode();
});
document.getElementById('hud-camera')?.addEventListener('click', () => {
  audio.playUiClick();
  cameraRig.cycleMode(physics.position);
});
document.getElementById('hud-map')?.addEventListener('click', () => {
  audio.playUiClick();
  const idx = MAP_ORDER.indexOf(settings.get('mapId'));
  const next = MAP_ORDER[(idx + 1) % MAP_ORDER.length];
  applyMapImmediate(next);
});
document.getElementById('hud-drone')?.addEventListener('click', () => {
  audio.playUiClick();
  const idx = DRONE_CLASS_ORDER.indexOf(settings.get('droneId'));
  const next = DRONE_CLASS_ORDER[(idx + 1) % DRONE_CLASS_ORDER.length];
  applyDroneImmediate(next);
});
document.getElementById('hud-school-btn')?.addEventListener('click', () => {
  audio.playUiClick();
  settings.set('showSchool', !settings.get('showSchool'));
});
document.getElementById('hud-freestyle-btn')?.addEventListener('click', () => {
  audio.playUiClick(true);
  paused = false;
  settingsUI.show();
  settingsUI.setTabById('freestyle');
  input.setMenuActive(true);
});
document.getElementById('hud-osd-btn')?.addEventListener('click', () => {
  audio.playUiClick();
  toggleBlackboxOsd();
});
document.getElementById('hud-audio-btn')?.addEventListener('click', () => {
  const enabled = audio.toggleMute();
  settings.set('audioMuted', !enabled);
});
document.getElementById('hud-replay-btn')?.addEventListener('click', () => {
  audio.playUiClick(true);
  toggleReplayMode();
});
document.getElementById('hud-photo-btn')?.addEventListener('click', () => {
  audio.playUiClick(true);
  togglePhotoMode();
});
document.getElementById('hud-editor-btn')?.addEventListener('click', () => {
  audio.playUiClick(true);
  toggleEditorMode();
});
document.getElementById('hud-progress-btn')?.addEventListener('click', () => {
  audio.playUiClick(true);
  paused = false;
  settingsUI.show();
  settingsUI.setTabById('progress');
  input.setMenuActive(true);
});
document.getElementById('hud-lobby-btn')?.addEventListener('click', () => {
  audio.playUiClick(true);
  toggleLobbyModal();
});
document.getElementById('hud-settings-btn')?.addEventListener('click', () => {
  audio.playUiClick(true);
  paused = false;
  if (lobbyUI?.open) lobbyUI.close();
  const isOpen = settingsUI.toggle();
  input.setMenuActive(isOpen);
});

// Pause modal buttons
document.getElementById('btn-resume')?.addEventListener('click', () => {
  audio.playUiClick(true);
  paused = false;
  input.setMenuActive(false);
});
document.getElementById('btn-pause-lobby')?.addEventListener('click', () => {
  audio.playUiClick(true);
  toggleLobbyModal();
});
document.getElementById('btn-restart')?.addEventListener('click', () => {
  audio.playUiClick(true);
  paused = false;
  input.setMenuActive(false);
  handleRestartCourse();
});
document.getElementById('btn-open-settings')?.addEventListener('click', () => {
  audio.playUiClick(true);
  paused = false;
  settingsUI.show();
  input.setMenuActive(true);
});
document.getElementById('btn-pause-editor')?.addEventListener('click', () => {
  audio.playUiClick(true);
  openEditorMode();
});
document.getElementById('btn-pause-progress')?.addEventListener('click', () => {
  audio.playUiClick(true);
  paused = false;
  settingsUI.show();
  settingsUI.setTabById('progress');
  input.setMenuActive(true);
});
document.getElementById('btn-pause-replay')?.addEventListener('click', () => {
  audio.playUiClick(true);
  toggleReplayMode();
});
document.getElementById('btn-pause-photo')?.addEventListener('click', () => {
  audio.playUiClick(true);
  togglePhotoMode();
});

// Replay bar controls
document.getElementById('btn-replay-play')?.addEventListener('click', () => {
  audio.playUiClick();
  replay.togglePlay();
});
document.getElementById('btn-replay-back')?.addEventListener('click', () => {
  audio.playUiClick();
  replay.stepBy(-1.0);
});
document.getElementById('replay-scrub')?.addEventListener('input', (e) => {
  replay.playing = false;
  replay.seek(parseFloat(e.target.value) || 0);
});
document.getElementById('btn-replay-speed')?.addEventListener('click', () => {
  audio.playUiClick();
  replay.cycleSpeed();
});
document.getElementById('btn-replay-cam')?.addEventListener('click', () => {
  audio.playUiClick();
  replay.cycleCamera();
});
document.getElementById('btn-replay-osd')?.addEventListener('click', () => {
  audio.playUiClick();
  toggleBlackboxOsd();
});
document.getElementById('btn-replay-exit')?.addEventListener('click', () => {
  audio.playUiClick(true);
  toggleReplayMode();
});

// Photo Mode buttons
document.getElementById('btn-photo-snap')?.addEventListener('click', () => {
  audio.playUiClick(true);
  capturePhotoPng();
});
document.getElementById('btn-photo-exit')?.addEventListener('click', () => {
  audio.playUiClick(true);
  togglePhotoMode();
});

// Runtime inspection handle for automated headless verification
window.__WHOOP_SIM_STATE = () => ({
  version: 'v10',
  hasEnvironmentMap: Boolean(scene.environment),
  hasSkyDome: Boolean(world.skyDome),
  maps: MAP_ORDER,
  droneClasses: DRONE_CLASS_ORDER,
  mapId: settings.get('mapId'),
  worldMapId: world.currentMapDef?.id || null,
  droneId: settings.get('droneId'),
  worldDroneId: world.currentDroneId || null,
  flightModel: physics.droneClass?.flightModel || 'quad',
  vtolJetMode: Boolean(physics.vtolJetMode),
  vtolBlend: Math.round((physics.vtolBlend || 0) * 100) / 100,
  speedMs: Math.round(physics.velocity.length() * 10) / 10,
  weatherMode: settings.get('weatherMode'),
  worldWeatherMode: world.currentWeatherMode || 'standard',
  graphicsTier: settings.get('graphicsTier'),
  worldGraphicsTier: world.currentGraphicsTier || 'fast',
  showFlightHud: settings.get('showFlightHud'),
  windEnabled: settings.get('windEnabled'),
  physicsWindActive: physics.graphicsTier === 'full' && physics.windEnabled,
  motorLag: settings.get('motorLag'),
  ratesPreset: settings.get('ratesPreset'),
  pixelRatio: renderer.getPixelRatio(),
  antialiasOnBoot: rendererAntialiasOnBoot,
  shadowMapEnabled: renderer.shadowMap.enabled,
  shadowMapType: renderer.shadowMap.type,
  toneMapping: renderer.toneMapping,
  toneMappingName:
    renderer.toneMapping === THREE.AgXToneMapping
      ? 'AgXToneMapping'
      : renderer.toneMapping === THREE.ACESFilmicToneMapping
        ? 'ACESFilmicToneMapping'
        : String(renderer.toneMapping),
  toneMappingExposure: renderer.toneMappingExposure,
  fogIsNull: scene.fog === null,
  weatherObjects: {
    dust: Boolean(world.dustPoints),
    rain: Boolean(world.rainLines),
    snow: Boolean(world.snowPoints),
    mist: Boolean(world.mistPoints),
    windStreaks: Boolean(world.windLines),
    lightningActive: Boolean(world.lightningActive),
  },
  courseId: activeCourse?.courseId || 'official',
  courseName: activeCourse?.name || 'Official Course',
  mode: physics.mode,
  cameraMode: cameraRig.mode,
  gatesCount: race.gates.length,
  moversCount: world.movers.length,
  drawCalls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  geometries: renderer.info.memory.geometries,
  textures: renderer.info.memory.textures,
  schoolDone: school.getCompletedCount(),
  schoolTotal: school.getItems().length,
  freestyle: tricks.getSnapshot(),
  blackboxOsdEnabled: settings.get('blackboxOsdEnabled'),
  blackboxOsdOpacity: settings.get('blackboxOsdOpacity'),
  blackboxTelemetry: { ...blackboxOsd.lastTelemetry },
  replayFrames: replay.count,
  replayActive: replay.active,
  replayDuration: replay.duration,
  replayPlayTime: replay.playTime,
  simTime: physics.simTime,
  photoMode,
  editorActive: Boolean(editor?.active),
  batteryV: physics.batteryTotalV,
  webhidSupported: input.webhid.supported,
  lapRunning: race.lapRunning,
  nextGateIndex: race.nextGateIndex,
  firstGatePos: race.gates[0]
    ? [race.gates[0].center.x, race.gates[0].center.y, race.gates[0].center.z]
    : null,
  setMap: (id) => {
    applyMapImmediate(id);
  },
  setWeather: (mode) => {
    applyWeatherImmediate(mode);
  },
  setGraphicsTier: (tier) => {
    applyWeatherImmediate(null, tier);
  },
  toggleFlightHud: () => toggleFlightHud(),
  setDrone: (id) => {
    applyDroneImmediate(id);
  },
  cycleCamera: () => {
    cameraRig.cycleMode(physics.position);
    renderer.render(scene, cameraRig.camera);
  },
  openSettings: (open, tabIdx = 0) => {
    if (open) {
      settingsUI.show();
      settingsUI.setTab(tabIdx);
    } else {
      settingsUI.close();
    }
    input.setMenuActive(settingsUI.open);
  },
  togglePhoto: () => togglePhotoMode(),
  toggleReplay: () => toggleReplayMode(),
  openEditor: () => {
    openEditorMode();
    renderer.render(scene, cameraRig.camera);
  },
  closeEditor: () => {
    if (editor.active) editor.exit(false);
    renderer.render(scene, cameraRig.camera);
  },
  editorState: () => editor.getDebugState(),
  editorSelectTarget: (idx) => {
    editor.selectTarget(idx, false);
    renderer.render(scene, cameraRig.camera);
  },
  editorMove: (dx, dy, dz) => {
    editor.moveSelected(dx, dy, dz);
    renderer.render(scene, cameraRig.camera);
  },
  editorRotate: (dYawDeg, dPitchDeg = 0) => {
    editor.rotateSelected(dYawDeg, dPitchDeg);
    renderer.render(scene, cameraRig.camera);
  },
  editorAddGate: () => {
    const g = editor.addGateInFrontOfCamera();
    renderer.render(scene, cameraRig.camera);
    return g;
  },
  editorDeleteGate: () => {
    const ok = editor.deleteSelectedGate();
    renderer.render(scene, cameraRig.camera);
    return ok;
  },
  editorSave: (name = null) => {
    const saved = editor.saveCurrentCourse(name);
    renderer.render(scene, cameraRig.camera);
    return saved;
  },
  editorExportCode: () => editor.exportCurrentShareCode(),
  editorImportCode: (code) => {
    const res = editor.importShareCode(code);
    renderer.render(scene, cameraRig.camera);
    return res;
  },
  editorTestRace: () => {
    editor.saveAndTestRace();
    renderer.render(scene, cameraRig.camera);
  },
  selectCourse: (courseId) => {
    applyCourseForCurrentMap(courseId, { startRace: false });
    renderer.render(scene, cameraRig.camera);
  },
  listSavedCourses: (mapId = settings.get('mapId')) => courseStore.listCourses(mapId),
  triggerRaceGatePassForTest: () => {
    // Moves drone cleanly across active gate plane to verify race timing pipeline
    const g0 = race.gates[race.nextGateIndex] || race.gates[0];
    if (!g0) return null;
    const prev = g0.center.clone().addScaledVector(g0.normal, -0.4);
    const curr = g0.center.clone().addScaledVector(g0.normal, 0.4);
    physics.prevPosition.copy(prev);
    physics.position.copy(curr);
    const ev = race.update(1 / 120, prev, curr, physics.mode);
    handleLocalRaceEvent(ev);
    return ev;
  },
  openLobby: (open = true) => {
    if (open) {
      if (!lobbyUI.open) toggleLobbyModal();
    } else if (lobbyUI.open) {
      lobbyUI.close();
    }
  },
  setFireForTest: (firing) => {
    input.testFireHeld = Boolean(firing);
  },
  triggerSecondaryForTest: () => {
    input.testSecondaryTrigger = true;
  },
  triggerFlaresForTest: () => {
    input.testFlareTrigger = true;
  },
  toggleVtolForTest: () => {
    input.testVtolToggle = true;
  },
  setHpForTest: (hp) => {
    mpDogfight.hp = Math.max(0, Math.min(mpDogfight.maxHp || 140, Number(hp)));
  },
  startSoloSkirmish: (opts) => startSoloSkirmish(opts),
  stopSoloSkirmish: () => stopSoloSkirmish(),
  setPoseForTest: (x, y, z, yawRad = 0) => {
    physics.position.set(x, y, z);
    physics.prevPosition.set(x, y, z);
    physics.velocity.set(0, 0, 0);
    physics.angularVelocity.set(0, 0, 0);
    physics.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);
  },
  weapons: {
    heat: Math.round(weapons.heat),
    overheated: weapons.overheated,
    activeBullets: weapons.activeBullets,
    shotsFired: weapons.shotsFired,
    secName: weapons.secName,
    secAmmo: weapons.secAmmo,
    secMax: weapons.secMax,
    flareCharges: weapons.flareCharges,
    lockProgress: Math.round(weapons.lockProgress * 100) / 100,
    lockedTargetId: weapons.locked ? weapons.lockTargetId : null,
  },
  destructiblesAlive: world.destructibles.filter((d) => d.alive).length,
  destructiblesTotal: world.destructibles.length,
  repairing: mpDogfight.repairing,
  aiSkirmish: {
    active: soloSkirmish.active,
    subMode: soloSkirmish.subMode,
    wave: soloSkirmish.wave,
    kills: soloSkirmish.kills,
    deaths: soloSkirmish.deaths,
    botsCount: aiPilots.bots.length,
    botsAlive: aiPilots.bots.filter((b) => b.alive).length,
    bots: aiPilots.bots.map((b) => ({
      id: b.id,
      callsign: b.callsign,
      droneId: b.droneId,
      hp: b.hp,
      alive: b.alive,
      x: Math.round(b.position.x * 10) / 10,
      y: Math.round(b.position.y * 10) / 10,
      z: Math.round(b.position.z * 10) / 10,
    })),
  },
  multiplayer: {
    connected: net.connected,
    status: net.status,
    roomCode: net.roomCode,
    isHost: net.isHost,
    slot: net.localSlot,
    rttMs: net.rttMs,
    peerCount: net.peers.length,
    racePhase: mpRace.phase,
    standings: mpRace.standings,
    remotePilots: remotePilots.getDebugPeers(),
    lobbyOpen: Boolean(lobbyUI?.open),
    dogfight: {
      active: mpDogfight.active,
      subMode: mpDogfight.subMode,
      killLimit: mpDogfight.killLimit,
      winnerId: mpDogfight.winnerId,
      hp: mpDogfight.hp,
      maxHp: mpDogfight.maxHp,
      alive: mpDogfight.alive,
      team: mpDogfight.team,
      teamScores: mpDogfight.teamScores,
      respawnTimer: Math.round(mpDogfight.respawnTimer * 10) / 10,
      scores: mpDogfight.scores,
    },
  },
  progressionSummary: () => race.getProgressionSummary(),
});

function animate(now) {
  requestAnimationFrame(animate);

  const rawDt = Math.max(0, (now - lastTime) / 1000);
  lastTime = now;
  const frameDt = Math.min(rawDt, PHYSICS.maxFrameDt);

  const control = input.poll(frameDt);
  const { actions, nav } = control;

  if (actions.toggleAudio) {
    const enabled = audio.toggleMute();
    settings.set('audioMuted', !enabled);
  }

  if (actions.togglePhoto) {
    togglePhotoMode();
  }
  if (photoMode && actions.togglePhotoHud) {
    photoHudHidden = !photoHudHidden;
  }

  if (actions.toggleReplay && !photoMode) {
    toggleReplayMode();
  }

  if (actions.toggleBlackboxOsd && !photoMode && !editor.active) {
    toggleBlackboxOsd();
  }

  if (!photoMode && !replay.active && !editor.active) {
    if (actions.toggleLobby) {
      toggleLobbyModal();
    }
    if (actions.toggleEditor) {
      if (lobbyUI?.open) lobbyUI.close();
      openEditorMode();
    }
    if (actions.openProgress) {
      paused = false;
      if (lobbyUI?.open) lobbyUI.close();
      settingsUI.show();
      settingsUI.setTabById('progress');
      input.setMenuActive(true);
    }
    if (actions.toggleSettings) {
      if (lobbyUI?.open) lobbyUI.close();
      if (settingsUI.open) {
        settingsUI.close();
        paused = false;
        input.setMenuActive(false);
      } else {
        paused = false;
        settingsUI.show();
        input.setMenuActive(true);
      }
    }

    if (actions.toggleFlightHud) {
      toggleFlightHud();
    }

    if (actions.toggleSchool) {
      settings.set('showSchool', !settings.get('showSchool'));
    }

    if (actions.togglePause) {
      if (lobbyUI?.open) {
        lobbyUI.close();
      } else if (settingsUI.open) {
        settingsUI.close();
        paused = false;
        input.setMenuActive(false);
      } else {
        paused = !paused;
        input.setMenuActive(paused);
      }
    }
  }

  if (editor.active) {
    if (world.drone?.group) world.drone.group.visible = false;
    editor.handleInput(frameDt, control.editor);
    world.updateAtmosphere(frameDt * 0.5);
    audio.update({ throttle: 0, speed: 0, angSpeed: 0, windIntensity: 0, paused: true, crashed: false, dt: frameDt });
  } else if (photoMode) {
    cameraRig.updatePhotoMode(frameDt, input.keys, world.drone?.group);
    audio.update({ throttle: 0, speed: 0, angSpeed: 0, windIntensity: 0, paused: true, crashed: false, dt: frameDt });
  } else if (replay.active) {
    const frame = replay.update(frameDt);
    world.updateAtmosphere(replay.playing ? frameDt * replay.speed : 0);
    syncDroneVisuals(replay.playing ? frameDt * replay.speed : 0, frame);
    cameraRig.update(frameDt, frame, world.drone?.group, replay.cameraMode);
    audio.update({
      throttle: replay.playing ? frame.throttle : 0,
      speed: replay.playing ? frame.speed : 0,
      angSpeed: 0,
      windIntensity: 0,
      paused: !replay.playing,
      crashed: false,
      dt: frameDt,
    });
  } else if (settingsUI.open || paused || lobbyUI.open) {
    if (lobbyUI.open) {
      if (nav.back) {
        lobbyUI.close();
      }
    } else if (settingsUI.open) {
      settingsUI.handleNav(nav);
      settingsUI.updateLivePanels(frameDt);
    } else if (nav.back || nav.confirm) {
      paused = false;
      input.setMenuActive(false);
    }

    // Cinematic Menu Idle Orbit behind Pause, Settings, and Lobby!
    world.updateAtmosphere(frameDt * 0.65);
    if (net.connected || soloSkirmish.active) {
      remotePilots.update(frameDt, physics.position);
      lobbyUI.updateLive(frameDt, mpRace, race.gates.length, mpDogfight, soloSkirmish);
    }
    cameraRig.updateMenuOrbit(frameDt, world.drone?.group);
    audio.update({ throttle: 0, speed: 0, angSpeed: 0, windIntensity: 0, paused: true, crashed: false, dt: frameDt });
  } else {
    if (actions.toggleMode) physics.toggleMode();
    if (actions.toggleVtol && physics.droneClass?.flightModel === 'vtol') {
      const isJetNow = physics.toggleVtolMode();
      race.notifyBanner(isJetNow ? 'VTOL: JET FLIGHT' : 'VTOL: HOVER MODE', 1.4);
    }
    if (actions.quickSwapIndex >= 0 && actions.quickSwapIndex < COMBAT_DRONE_IDS.length) {
      const swapId = COMBAT_DRONE_IDS[actions.quickSwapIndex];
      const matchLocked = mpDogfight.active && net.roomSettings?.classRule === 'match';
      if (!matchLocked && (mpDogfight.active || soloSkirmish.active || COMBAT_DRONE_IDS.includes(settings.get('droneId')))) {
        applyDroneImmediate(swapId);
        race.notifyBanner(`AIRCRAFT: ${getDroneClass(swapId).shortName}`, 1.2);
      }
    }
    if (actions.toggleCamera) cameraRig.cycleMode(physics.position);
    if (actions.resetPad) handleResetPad();
    if (actions.restartCourse) handleRestartCourse();

    accumulator += frameDt;
    const stepDt = PHYSICS.fixedDt;
    let maxSubsteps = 8;

    while (accumulator >= stepDt && maxSubsteps > 0) {
      const result = physics.step(stepDt, control, (fallback, bounds) =>
        race.getRespawnPose(fallback, bounds)
      );

      if (result.punchPop > 0.25) {
        audio.playThrottlePunchPop(result.punchPop);
      }

      if (result.impactStrength > 0.25 && settings.get('crashFxEnabled')) {
        cameraRig.addTrauma(result.crashedNow ? 0.95 : result.impactStrength * 0.55);
        hud.triggerStaticBurst(result.crashedNow ? 0.92 : result.impactStrength * 0.42);
        audio.playCrashFx(result.impactStrength, result.crashedNow);
        const cls = getDroneClass(settings.get('droneId'));
        world.triggerCrashDebris(
          physics.position,
          physics.velocity,
          result.crashedNow ? 1.0 : result.impactStrength,
          cls.visual.accent
        );
        if (net.connected && result.crashedNow) {
          net.sendEvent({
            kind: 'crash',
            x: physics.position.x,
            y: physics.position.y,
            z: physics.position.z,
          });
        }
      }

      if (result.didAutoReset) {
        input.resetKeyboardThrottle();
        if (result.respawnedAtGate && result.respawnGateId) {
          race.notifyBanner(`Respawned at Gate ${result.respawnGateId}`, 1.2);
        }
      } else {
        const raceEvent = race.update(stepDt, physics.prevPosition, physics.position, physics.mode);
        if (raceEvent) {
          handleLocalRaceEvent(raceEvent);
        }

        if (race.lapRunning) {
          ghost.recordSample(race.currentLapMs, physics.position, physics.quaternion);
        }

        const trickStep = tricks.step(stepDt, physics);
        if (trickStep.trickFired && trickStep.trickEvent) {
          const ev = trickStep.trickEvent;
          replay.recordTrickEvent(ev);
          audio.playTrickChime(
            ev.comboCount,
            ev.trickId === 'matty_flip' || ev.trickId === 'trippy_spin'
          );
          if (net.connected && mpRace.phase === 'lobby') {
            net.sendEvent({
              kind: 'trick',
              trickName: ev.name || ev.trickId,
              points: ev.points || 0,
            });
          }
        } else if (trickStep.comboLost) {
          audio.playComboLost();
        }

        const hoverAlerts = school.updateFlight(stepDt, physics, trickStep);
        if (hoverAlerts.length > 0) {
          race.notifyBanner(hoverAlerts[0], 2.8);
          audio.playSchoolChime();
        }
      }

      accumulator -= stepDt;
      maxSubsteps -= 1;
    }

    replay.record(frameDt, physics, control, tricks);
    ghost.updatePlayback(race.lapRunning, race.currentLapMs, world.ghost?.group, world.friendGhost?.group);
    if (mpRace.goBannerTimer > 0) {
      mpRace.goBannerTimer = Math.max(0, mpRace.goBannerTimer - frameDt);
    }
    if (mpDogfight.hitMarkerTimer > 0) {
      mpDogfight.hitMarkerTimer = Math.max(0, mpDogfight.hitMarkerTimer - frameDt);
    }
    if (mpDogfight.damageFlashTimer > 0) {
      mpDogfight.damageFlashTimer = Math.max(0, mpDogfight.damageFlashTimer - frameDt);
    }
    const combatActive = mpDogfight.active || soloSkirmish.active;
    if (combatActive && !mpDogfight.alive && !mpDogfight.winnerId) {
      mpDogfight.respawnTimer = Math.max(0, mpDogfight.respawnTimer - frameDt);
      if (mpDogfight.respawnTimer === 0) {
        mpDogfight.alive = true;
        const mhp = getDroneClass(settings.get('droneId')).maxHp || 100;
        mpDogfight.maxHp = mhp;
        mpDogfight.hp = mhp;
        input.setThrottleLocked(false);
        const activeMap = getMapDef(settings.get('mapId'));
        physics.setSpawn(getDogfightSpawn(activeMap, activeCourse));
        if (net.connected && mpDogfight.active) net.sendDogfightRespawn();
      }
    }

    const activeDroneId = settings.get('droneId');
    const isCombatDrone = COMBAT_DRONE_IDS.includes(activeDroneId);
    const weaponEnabled =
      (isCombatDrone || combatActive) &&
      mpDogfight.alive &&
      mpRace.phase !== 'countdown';
    const localFiringNow = Boolean(weaponEnabled && control.fire && !weapons.overheated);
    const localSmoking = Boolean(combatActive && mpDogfight.alive && mpDogfight.hp <= (mpDogfight.maxHp || 100) * 0.45);

    if (localSmoking) {
      mpDogfight.smokeTimer += frameDt;
      if (mpDogfight.smokeTimer >= 0.08) {
        mpDogfight.smokeTimer = 0;
        weapons.spawnSmokePuff(physics.position.x, physics.position.y, physics.position.z, 0, 1.4, 0, 0.7, 2.2, 0x646a73, 0.7);
      }
    }

    if (actions.fireSecondary) {
      const firedSec = weapons.fireSecondary({
        enabled: weaponEnabled,
        droneId: activeDroneId,
        physics,
        cameraTiltDeg: settings.get('cameraTilt'),
        ownerId: net.connected ? net.localId : 'local',
        onSpawnNet: (fx) => {
          if (net.connected && mpDogfight.active) net.sendCombatFx(fx);
        },
      });
      if (firedSec) cameraRig.addTrauma(0.18);
    }

    if (actions.deployFlares) {
      const deployed = weapons.deployFlares({
        enabled: isCombatDrone || combatActive,
        physics,
        onSpawnNet: (fx) => {
          if (net.connected && mpDogfight.active) net.sendCombatFx(fx);
        },
      });
      if (deployed) race.notifyBanner('FLARES DEPLOYED', 0.9);
    }

    const activeMap = getMapDef(settings.get('mapId'));
    let isRepairingNow = false;
    if ((isCombatDrone || combatActive) && mpDogfight.alive && !mpDogfight.winnerId && world.repairPads.length > 0 && physics.velocity.length() < 12) {
      for (let i = 0; i < world.repairPads.length; i += 1) {
        const pad = world.repairPads[i];
        const horiz = Math.hypot(physics.position.x - pad.pos.x, physics.position.z - pad.pos.z);
        if (horiz <= pad.radius && Math.abs(physics.position.y - pad.pos.y) < 5.0) {
          isRepairingNow = true;
          const mhp = mpDogfight.maxHp || getDroneClass(activeDroneId).maxHp || 100;
          if (mpDogfight.hp < mhp) {
            mpDogfight.hp = Math.min(mhp, mpDogfight.hp + 25 * frameDt);
          }
          weapons.restockAll();
          if (net.connected && mpDogfight.active) {
            mpDogfight.repairSyncTimer += frameDt;
            if (mpDogfight.repairSyncTimer >= 0.45) {
              mpDogfight.repairSyncTimer = 0;
              net.sendDogfightRepair(Math.round(mpDogfight.hp));
            }
          }
          break;
        }
      }
    }
    mpDogfight.repairing = isRepairingNow;

    if (net.connected) {
      if (mpRace.phase === 'countdown') {
        const remMs = mpRace.startServerTime - net.getServerTime();
        const sec = Math.ceil(remMs / 1000);
        if (sec >= 1 && sec <= 3 && sec !== mpRace.lastBeepSec) {
          mpRace.lastBeepSec = sec;
          audio.playCountdownBeep(false);
        }
        if (remMs <= 0) {
          mpRace.phase = 'racing';
          mpRace.goBannerTimer = 0.8;
          mpRace.raceStartMs = performance.now();
          input.setThrottleLocked(false);
          audio.playCountdownBeep(true);
          sendLocalRaceProgress(false, 0, 0);
        }
      }
      net.sendPose(frameDt, physics, activeDroneId, mpRace.phase === 'racing', localFiringNow, localSmoking);
      const prox = remotePilots.update(frameDt, physics.position, {
        onSmoke: (pos) => weapons.spawnSmokePuff(pos.x, pos.y, pos.z, 0, 1.3, 0, 0.75, 2.3, 0x5c626b, 0.75),
        onFlyby: (_d, spd) => audio.playDopplerFlyby(Math.min(1, spd / 65)),
      });
      audio.updateRemoteProximity(prox.nearestDist, prox.nearestThrottle, prox.visibleCount > 0);
      lobbyUI.updateLive(frameDt, mpRace, race.gates.length, mpDogfight, soloSkirmish);
    } else {
      audio.updateRemoteProximity(999, 0, false);
      if (soloSkirmish.active) {
        lobbyUI.updateLive(frameDt, mpRace, race.gates.length, mpDogfight, soloSkirmish);
      }
    }

    const remoteTargets = net.connected ? remotePilots.getCombatTargets() : [];
    const botTargets = aiPilots.active ? aiPilots.getCombatTargets() : [];
    if (aiPilots.active) {
      const potentialTargets = [
        {
          id: net.connected ? net.localId : 'local',
          isLocalPlayer: true,
          team: mpDogfight.active ? mpDogfight.team : 'blue',
          alive: mpDogfight.alive,
          position: physics.position,
        },
        ...remoteTargets,
        ...botTargets,
      ];
      aiPilots.update(frameDt, {
        isHostAuthority: !net.connected || net.isHost,
        mapDef: activeMap,
        colliders: world.colliders,
        potentialTargets,
        weapons,
        onBotVisualRound: (bot, wCfg) => {
          weapons._spawnRound(bot.position, bot.quaternion, 0, Math.random() < 0.5 ? -1 : 1, false, wCfg || {}, 0);
        },
        onSmoke: (pos) => weapons.spawnSmokePuff(pos.x, pos.y, pos.z, 0, 1.2, 0, 0.7, 2.1, 0x5c626b, 0.65),
        onBotShotPlayer: (bot, dmg) => {
          if (!soloSkirmish.active && !mpDogfight.active) return;
          if (!mpDogfight.alive) return;
          mpDogfight.hp = Math.max(0, mpDogfight.hp - dmg);
          mpDogfight.damageFlashTimer = 0.25;
          cameraRig.addTrauma(0.4);
          audio.playDamageImpact();
          if (mpDogfight.hp <= 0) {
            mpDogfight.alive = false;
            mpDogfight.respawnTimer = 3.0;
            mpDogfight.killerName = bot.callsign;
            mpDogfight.killerId = bot.id;
            mpDogfight.killerPos = bot.position.clone();
            soloSkirmish.deaths += 1;
            input.setThrottleLocked(true);
            audio.playCrashFx(1.0, true);
          }
        },
      });
      if (net.connected && net.isHost) {
        mpDogfight.botSyncTimer += frameDt;
        if (mpDogfight.botSyncTimer >= 0.1) {
          mpDogfight.botSyncTimer = 0;
          net.sendBotSync(aiPilots.serializeSync());
        }
      }
      if ((mpDogfight.subMode === 'coop' || soloSkirmish.subMode === 'coop') && (!net.connected || net.isHost) && aiPilots.allDead()) {
        const nextWave = aiPilots.advanceCoopWave(activeMap);
        mpDogfight.wave = nextWave;
        soloSkirmish.wave = nextWave;
        race.notifyBanner(`WAVE ${nextWave} INBOUND!`, 2.4);
      }
    }

    if ((mpDogfight.subMode === 'koth' && mpDogfight.active || soloSkirmish.active && soloSkirmish.subMode === 'koth') && mpDogfight.alive && activeMap.skyZones?.length) {
      const zDef = activeMap.skyZones[mpDogfight.zoneIndex % activeMap.skyZones.length];
      const dz = Math.hypot(physics.position.x - zDef.pos[0], physics.position.y - zDef.pos[1], physics.position.z - zDef.pos[2]);
      if (dz <= (zDef.radius || 22)) {
        mpDogfight.kothAccum += frameDt;
        if (mpDogfight.kothAccum >= 1.0) {
          mpDogfight.kothAccum -= 1.0;
          if (net.connected && mpDogfight.active) net.sendKothScore(1);
          else {
            soloSkirmish.kills += 1;
            mpDogfight.zoneIndex = (mpDogfight.zoneIndex + 1) % activeMap.skyZones.length;
          }
        }
      }
    }

    const wRes = weapons.update(frameDt, {
      enabled: weaponEnabled,
      firing: control.fire,
      droneId: activeDroneId,
      physics,
      cameraTiltDeg: settings.get('cameraTilt'),
      remoteTargets,
      botTargets,
      destructibles: world.destructibles,
      localTeam: mpDogfight.active ? mpDogfight.team : soloSkirmish.active ? 'blue' : 'none',
      colliders: world.colliders,
      onHitRemote: (hit) => {
        if (net.connected && mpDogfight.active) {
          net.sendDogfightHit(hit);
        }
      },
      onHitBot: (hit) => {
        mpDogfight.hitMarkerTimer = 0.16;
        audio.playHitMarker(false);
        if (net.connected && !net.isHost) {
          net.sendBotHit(hit);
          return;
        }
        const res = aiPilots.applyDamage(hit.botId, hit.dmg);
        if (res?.killed && res.bot) {
          mpDogfight.hitMarkerTimer = 0.28;
          audio.playHitMarker(true);
          weapons.spawnExplosion(res.bot.position, 5.5, 0xff5e3a);
          audio.playExplosion(0.85);
          if (soloSkirmish.active) soloSkirmish.kills += 1;
          lobbyUI?.showTrickToast(settings.get('pilotCallsign'), `SPLASHED ${res.bot.callsign}`, 100, '#38bdf8');
          if (net.connected) {
            net.sendCombatFx({ kind: 'explosion', x: res.bot.position.x, y: res.bot.position.y, z: res.bot.position.z, radius: 5.5 });
          }
        }
      },
      onHitDestructible: (hit) => {
        mpDogfight.hitMarkerTimer = 0.16;
        audio.playHitMarker(false);
        const res = world.damageDestructible(hit.id, hit.dmg);
        if (res?.destroyed && res.target) {
          weapons.spawnExplosion(res.target.pos, 7.5, 0xff6b2b);
          audio.playExplosion(1.1);
          lobbyUI?.showTrickToast('STRIKE', `${res.target.name} DESTROYED`, 250, '#ffaa3b');
        }
        if (net.connected && mpDogfight.active) {
          net.sendDestructibleHit({ id: hit.id, dmg: hit.dmg, destroyed: Boolean(res?.destroyed) });
        }
      },
      onSplashExplosion: (exp) => {
        if (net.connected && mpDogfight.active) {
          net.sendCombatFx({ kind: 'explosion', ...exp });
        }
      },
    });
    if (wRes.firedNow) {
      cameraRig.addTrauma(0.07);
    }

    audio.updateCombatTones({
      active: isCombatDrone || combatActive,
      lockProgress: weapons.lockProgress,
      locked: weapons.locked,
      missileIncoming: weapons.incomingMissileThreat,
      dt: frameDt,
    });

    const atmEv = world.updateAtmosphere(frameDt, cameraRig.camera.position);
    if (atmEv?.lightningTriggered) audio.playThunderRumble();
    world.updateActiveGateProximity(physics.position, race.pulsePhase);
    syncDroneVisuals(frameDt, physics);

    audio.update({
      throttle: physics.throttle,
      speed: physics.velocity.length(),
      angSpeed: physics.angularVelocity.length(),
      windIntensity: physics.currentWindStrength,
      propwash: physics.propwashIntensity,
      paused: false,
      crashed: physics.crashed,
      dt: frameDt,
    });

    if (combatActive && !mpDogfight.alive && !mpDogfight.winnerId) {
      let targetPos = mpDogfight.killerPos;
      if (mpDogfight.killerId) {
        for (const p of remotePilots.peers.values()) {
          if (p.id === mpDogfight.killerId && p.visual?.root?.visible) {
            targetPos = p.worldPos;
            break;
          }
        }
        for (const b of aiPilots.bots) {
          if (b.id === mpDogfight.killerId && b.alive) {
            targetPos = b.position;
            break;
          }
        }
      }
      if (targetPos) {
        cameraRig.camera.position.set(targetPos.x + 6, Math.max(4, targetPos.y + 2.8), targetPos.z + 7);
        cameraRig.camera.lookAt(targetPos);
      } else {
        cameraRig.update(frameDt, physics, world.drone?.group);
      }
    } else {
      cameraRig.update(frameDt, physics, world.drone?.group);
    }
  }

  hud.update({
    dt: frameDt,
    inputState: control,
    physics,
    race,
    ghost,
    school,
    tricks,
    replay,
    settings: settings.values,
    cameraMode: cameraRig.mode,
    paused,
    settingsOpen: settingsUI.open,
    photoMode,
    photoHudHidden,
    editorActive: editor.active,
    activeCourseName: activeCourse?.name || 'Official Course',
    audioMuted: audio.muted,
  });

  blackboxOsd.update({
    dt: frameDt,
    settings: settings.values,
    inputState: control,
    physics,
    tricks,
    replay,
    paused,
    settingsOpen: settingsUI.open,
    photoMode,
    editorActive: editor.active,
  });

  syncCombatHud();
  const activeDroneIdHud = settings.get('droneId');
  const showAvionics =
    !paused &&
    !settingsUI?.open &&
    !lobbyUI?.open &&
    !photoMode &&
    !editor?.active &&
    !replay.active &&
    mpDogfight.alive &&
    (COMBAT_DRONE_IDS.includes(activeDroneIdHud) || mpDogfight.active || soloSkirmish.active);
  if (showAvionics) {
    const activeMapHud = getMapDef(settings.get('mapId'));
    const allTgts = [
      ...(net.connected ? remotePilots.getCombatTargets() : []),
      ...(aiPilots.active ? aiPilots.getCombatTargets() : []),
    ];
    const activeOrdnanceList = weapons.ordnance.filter((o) => o.active);
    const skyZoneHud =
      (mpDogfight.subMode === 'koth' || soloSkirmish.subMode === 'koth') && activeMapHud.skyZones?.length
        ? activeMapHud.skyZones[mpDogfight.zoneIndex % activeMapHud.skyZones.length]
        : null;
    const mb = activeMapHud.bounds;
    const radarRange = Math.max(175, Math.round(Math.max(mb.maxX - mb.minX, mb.maxZ - mb.minZ) * 0.45));
    avionics.update({
      visible: true,
      camera: cameraRig.camera,
      physics,
      bulletSpeed: getDroneClass(activeDroneIdHud).weapon?.bulletSpeed || 90,
      targets: allTgts,
      lockTargetId: weapons.lockTargetId,
      lockProgress: weapons.lockProgress,
      locked: weapons.locked,
      missiles: activeOrdnanceList,
      destructibles: world.destructibles,
      repairPads: world.repairPads,
      skyZone: skyZoneHud,
      repairing: mpDogfight.repairing,
      missileIncoming: weapons.incomingMissileThreat,
      damageFlash: mpDogfight.damageFlashTimer,
      localTeam: mpDogfight.active ? mpDogfight.team : soloSkirmish.active ? 'blue' : 'none',
      radarRange,
    });
  } else {
    avionics.update({ visible: false });
  }
  world.syncSkyToCamera(cameraRig.camera.position);
  renderer.render(scene, cameraRig.camera);
}

const invite = parseRoomInviteFromLocation();
if (invite.roomCode || invite.relayOverride) {
  lobbyUI.prefillInvite(invite);
  if (invite.roomCode) {
    if (invite.autoconnect) {
      lobbyUI.connectToCode(invite.roomCode);
    } else {
      toggleLobbyModal();
    }
  }
}

syncHudAndRenderNow();
requestAnimationFrame(animate);
