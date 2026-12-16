// Main entry point for Whoop Sim v2: bootstraps Three.js renderer, dynamic maps,
// multi-class flight physics, ghost racing, flight school, audio, controller/keyboard
// settings panel, and fixed-timestep 120 Hz loop.

import * as THREE from 'three';
import { DRONE_CLASS_ORDER, PHYSICS } from './config.js';
import { MAP_ORDER, getMapDef } from './maps.js';
import { SettingsManager } from './settings.js';
import { InputManager } from './input.js';
import { DronePhysics } from './physics.js';
import { WorldManager } from './world.js';
import { RaceManager } from './race.js';
import { GhostManager } from './ghost.js';
import { FlightSchool } from './school.js';
import { CameraRig } from './camera.js';
import { AudioEngine } from './audio.js';
import { HudController } from './hud.js';
import { SettingsUI } from './settings_ui.js';

window.__WHOOP_SIM_BOOTED = true;

const canvas = document.getElementById('sim-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

const scene = new THREE.Scene();
const settings = new SettingsManager(MAP_ORDER);
const audio = new AudioEngine();
const world = new WorldManager(scene);
const ghost = new GhostManager();
const school = new FlightSchool();
const cameraRig = new CameraRig(renderer.domElement);
const hud = new HudController();

const input = new InputManager({
  onFirstGesture: () => {
    audio.arm();
  },
});

const initialMap = getMapDef(settings.get('mapId'));
const initialBuilt = world.loadMap(initialMap);
const initialSpawn =
  settings.get('spawnMode') === 'free' ? initialMap.freeSpawn : initialMap.launchPad;

const physics = new DronePhysics({
  colliders: initialBuilt.colliders,
  bounds: initialMap.bounds,
  spawn: initialSpawn,
  droneId: settings.get('droneId'),
  wind: initialMap.wind,
});

const race = new RaceManager(initialBuilt.gates, initialMap.id, settings.get('droneId'));

let paused = false;
let accumulator = 0;
let lastTime = performance.now();

function getActiveSpawn(mapDef) {
  return settings.get('spawnMode') === 'free' ? mapDef.freeSpawn : mapDef.launchPad;
}

function applyAllSettings(changedKeys = null) {
  const vals = settings.values;
  const mapChanged = !changedKeys || changedKeys.includes('mapId');
  const droneChanged = !changedKeys || changedKeys.includes('droneId');
  const spawnChanged = !changedKeys || changedKeys.includes('spawnMode');

  input.applySettings(vals);
  physics.applySettings(vals);
  cameraRig.applySettings(vals);
  audio.configure({
    droneId: vals.droneId,
    volume: vals.audioVolume,
    muted: vals.audioMuted,
  });
  ghost.setEnabled(vals.ghostEnabled);

  if (droneChanged) {
    world.setDroneClass(vals.droneId);
  }

  if (mapChanged) {
    const mapDef = getMapDef(vals.mapId);
    const built = world.loadMap(mapDef);
    cameraRig.setMap(mapDef);
    physics.setWorld({
      colliders: built.colliders,
      bounds: mapDef.bounds,
      spawn: getActiveSpawn(mapDef),
      wind: mapDef.wind,
    });
    race.setContext({ gates: built.gates, mapId: mapDef.id, droneId: vals.droneId });
    ghost.setContext(mapDef.id, vals.droneId);
    input.resetKeyboardThrottle();
    race.notifyBanner(`${mapDef.name} loaded`, 1.8);
  } else if (droneChanged || spawnChanged) {
    const mapDef = getMapDef(vals.mapId);
    physics.setSpawn(getActiveSpawn(mapDef));
    race.setContext({ mapId: mapDef.id, droneId: vals.droneId });
    ghost.setContext(mapDef.id, vals.droneId);
    input.resetKeyboardThrottle();
  }
}

const settingsUI = new SettingsUI({
  settings,
  onClose: () => {
    input.setMenuActive(paused);
  },
  onResetSchool: () => {
    school.resetProgress();
  },
});

settings.subscribe((_, changedKeys) => {
  applyAllSettings(changedKeys);
});

// Initialize subsystems to persisted settings without firing redundant reload
cameraRig.setMap(initialMap);
world.setDroneClass(settings.get('droneId'));
input.applySettings(settings.values);
physics.applySettings(settings.values);
cameraRig.applySettings(settings.values);
audio.configure({
  droneId: settings.get('droneId'),
  volume: settings.get('audioVolume'),
  muted: settings.get('audioMuted'),
});
ghost.setEnabled(settings.get('ghostEnabled'));
ghost.setContext(initialMap.id, settings.get('droneId'));

function handleResetPad() {
  physics.resetToPad();
  input.resetKeyboardThrottle();
}

function handleRestartCourse() {
  physics.resetToPad();
  input.resetKeyboardThrottle();
  race.restartCourse(true);
  ghost.stopRecording();
}

function syncDroneVisuals(dt) {
  if (world.drone) {
    world.drone.group.position.copy(physics.position);
    world.drone.group.quaternion.copy(physics.quaternion);
    world.drone.tailLedMat.color.setHex(physics.mode === 'angle' ? 0x2ee6c5 : 0xf59e42);

    const spinSpeed = 16 + physics.throttle * 105;
    for (let i = 0; i < world.drone.props.length; i += 1) {
      const dir = i === 0 || i === 3 ? 1 : -1;
      world.drone.props[i].rotation.y += dir * spinSpeed * dt;
    }
  }

  if (world.ghost && world.ghost.group.visible) {
    for (let i = 0; i < world.ghost.props.length; i += 1) {
      const dir = i === 0 || i === 3 ? 1 : -1;
      world.ghost.props[i].rotation.y += dir * 65 * dt;
    }
  }
}

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  cameraRig.resize(w, h);
}
window.addEventListener('resize', onResize);

// Clickable HUD chips & Pause modal buttons
document.getElementById('hud-mode')?.addEventListener('click', () => {
  physics.toggleMode();
});
document.getElementById('hud-camera')?.addEventListener('click', () => {
  cameraRig.cycleMode(physics.position);
});
document.getElementById('hud-map')?.addEventListener('click', () => {
  const idx = MAP_ORDER.indexOf(settings.get('mapId'));
  const next = MAP_ORDER[(idx + 1) % MAP_ORDER.length];
  settings.set('mapId', next);
  settingsUI.render();
});
document.getElementById('hud-drone')?.addEventListener('click', () => {
  const idx = DRONE_CLASS_ORDER.indexOf(settings.get('droneId'));
  const next = DRONE_CLASS_ORDER[(idx + 1) % DRONE_CLASS_ORDER.length];
  settings.selectDroneClass(next);
  settingsUI.render();
});
document.getElementById('hud-school-btn')?.addEventListener('click', () => {
  settings.set('showSchool', !settings.get('showSchool'));
});
document.getElementById('hud-audio-btn')?.addEventListener('click', () => {
  const enabled = audio.toggleMute();
  settings.set('audioMuted', !enabled);
});
document.getElementById('hud-settings-btn')?.addEventListener('click', () => {
  paused = false;
  const isOpen = settingsUI.toggle();
  input.setMenuActive(isOpen);
});

document.getElementById('btn-resume')?.addEventListener('click', () => {
  paused = false;
  input.setMenuActive(false);
});
document.getElementById('btn-restart')?.addEventListener('click', () => {
  paused = false;
  input.setMenuActive(false);
  handleRestartCourse();
});
document.getElementById('btn-open-settings')?.addEventListener('click', () => {
  paused = false;
  settingsUI.show();
  input.setMenuActive(true);
});

// Expose lightweight inspection handle for automated headless verification
window.__WHOOP_SIM_STATE = () => ({
  mapId: settings.get('mapId'),
  droneId: settings.get('droneId'),
  mode: physics.mode,
  cameraMode: cameraRig.mode,
  gatesCount: race.gates.length,
  drawCalls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  geometries: renderer.info.memory.geometries,
  textures: renderer.info.memory.textures,
  schoolDone: school.getCompletedCount(),
  setMap: (id) => {
    settings.set('mapId', id);
    settingsUI.render();
    renderer.render(scene, cameraRig.camera);
  },
  setDrone: (id) => {
    settings.selectDroneClass(id);
    settingsUI.render();
    renderer.render(scene, cameraRig.camera);
  },
  cycleCamera: () => {
    cameraRig.cycleMode(physics.position);
    renderer.render(scene, cameraRig.camera);
  },
  openSettings: (open) => {
    if (open) settingsUI.show();
    else settingsUI.close();
    input.setMenuActive(settingsUI.open);
  },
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

  if (actions.toggleSettings) {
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

  if (actions.toggleSchool) {
    settings.set('showSchool', !settings.get('showSchool'));
  }

  if (actions.togglePause) {
    if (settingsUI.open) {
      settingsUI.close();
      paused = false;
      input.setMenuActive(false);
    } else {
      paused = !paused;
      input.setMenuActive(paused);
    }
  }

  if (settingsUI.open) {
    settingsUI.handleNav(nav);
  } else if (paused) {
    if (nav.back || nav.confirm) {
      paused = false;
      input.setMenuActive(false);
    }
  } else {
    if (actions.toggleMode) {
      physics.toggleMode();
    }
    if (actions.toggleCamera) {
      cameraRig.cycleMode(physics.position);
    }
    if (actions.resetPad) {
      handleResetPad();
    }
    if (actions.restartCourse) {
      handleRestartCourse();
    }
  }

  const simPaused = paused || settingsUI.open;

  if (!simPaused) {
    accumulator += frameDt;
    const stepDt = PHYSICS.fixedDt;
    let maxSubsteps = 8;

    while (accumulator >= stepDt && maxSubsteps > 0) {
      const result = physics.step(stepDt, control);
      if (result.didAutoReset) {
        input.resetKeyboardThrottle();
      } else {
        const raceEvent = race.update(stepDt, physics.prevPosition, physics.position, physics.mode);
        if (raceEvent) {
          if (raceEvent.type === 'lap_start') {
            ghost.startLap(physics.position, physics.quaternion);
            audio.playGateChime(null);
          } else if (raceEvent.type === 'gate') {
            const faster =
              raceEvent.deltaMs !== null && raceEvent.deltaMs !== undefined
                ? raceEvent.deltaMs <= 0
                : null;
            audio.playGateChime(faster);
          } else if (raceEvent.type === 'lap') {
            ghost.finishLap(raceEvent.lapMs, physics.position, physics.quaternion, raceEvent.isNewBest);
            audio.playLapChime(raceEvent.isNewBest);
          }

          const schoolAlerts = school.onRaceEvent(raceEvent);
          if (schoolAlerts.length > 0) {
            race.notifyBanner(schoolAlerts[0], 2.8);
            audio.playSchoolChime();
          }
        }

        if (race.lapRunning) {
          ghost.recordSample(race.currentLapMs, physics.position, physics.quaternion);
        }

        const hoverAlerts = school.updateFlight(stepDt, physics);
        if (hoverAlerts.length > 0) {
          race.notifyBanner(hoverAlerts[0], 2.8);
          audio.playSchoolChime();
        }
      }

      accumulator -= stepDt;
      maxSubsteps -= 1;
    }

    ghost.updatePlayback(race.lapRunning, race.currentLapMs, world.ghost?.group, frameDt);
    world.updateAtmosphere(frameDt);
    syncDroneVisuals(frameDt);
  }

  audio.update({
    throttle: physics.throttle,
    speed: physics.velocity.length(),
    angSpeed: physics.angularVelocity.length(),
    windIntensity: physics.currentWindStrength,
    paused: simPaused,
    crashed: physics.crashed,
  });

  cameraRig.update(frameDt, physics, world.drone?.group);

  hud.update({
    inputState: control,
    physics,
    race,
    ghost,
    school,
    settings: settings.values,
    cameraMode: cameraRig.mode,
    paused,
    settingsOpen: settingsUI.open,
    audioMuted: audio.muted,
  });

  renderer.render(scene, cameraRig.camera);
}

syncDroneVisuals(0);
requestAnimationFrame(animate);
