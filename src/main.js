// Main entry point: bootstraps Three.js renderer, world, physics, input,
// race manager, camera rig, and fixed-timestep game loop.

import * as THREE from 'three';
import { PHYSICS } from './config.js';
import { InputManager } from './input.js';
import { DronePhysics } from './physics.js';
import { buildWorld } from './world.js';
import { RaceManager } from './race.js';
import { CameraRig } from './camera.js';
import { HudController, PropAudio } from './hud.js';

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
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const world = buildWorld(scene);
const input = new InputManager();
const physics = new DronePhysics(world.colliders);
const race = new RaceManager(world.gates);
const cameraRig = new CameraRig(renderer.domElement);
const hud = new HudController();
const audio = new PropAudio();

let paused = false;
let accumulator = 0;
let lastTime = performance.now();

function handleResetPad() {
  physics.resetToPad();
  input.resetKeyboardThrottle();
}

function handleRestartCourse() {
  physics.resetToPad();
  input.resetKeyboardThrottle();
  race.restartCourse();
}

function syncWhoopVisuals(dt) {
  world.whoop.group.position.copy(physics.position);
  world.whoop.group.quaternion.copy(physics.quaternion);
  world.whoop.tailLedMat.color.setHex(physics.mode === 'angle' ? 0x2ee6c5 : 0xf59e42);

  const spinSpeed = 14 + physics.throttle * 95;
  for (let i = 0; i < world.whoop.props.length; i += 1) {
    const dir = i === 0 || i === 3 ? 1 : -1;
    world.whoop.props[i].rotation.y += dir * spinSpeed * dt;
  }
}

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  cameraRig.resize(w, h);
}

window.addEventListener('resize', onResize);

// Also allow clicking mode/camera pills or pause resume button with mouse
document.getElementById('hud-mode')?.addEventListener('click', () => {
  physics.toggleMode();
});
document.getElementById('hud-camera')?.addEventListener('click', () => {
  cameraRig.cycleMode(physics.position);
});
document.getElementById('btn-resume')?.addEventListener('click', () => {
  paused = false;
});
document.getElementById('btn-restart')?.addEventListener('click', () => {
  paused = false;
  handleRestartCourse();
});

function animate(now) {
  requestAnimationFrame(animate);

  const rawDt = Math.max(0, (now - lastTime) / 1000);
  lastTime = now;
  const frameDt = Math.min(rawDt, PHYSICS.maxFrameDt);

  const control = input.poll(frameDt);
  const { actions } = control;

  if (actions.togglePause) {
    paused = !paused;
  }
  if (actions.toggleMode) {
    physics.toggleMode();
  }
  if (actions.toggleCamera) {
    cameraRig.cycleMode(physics.position);
  }
  if (actions.toggleAudio) {
    audio.toggle();
  }
  if (actions.resetPad) {
    paused = false;
    handleResetPad();
  }
  if (actions.restartCourse) {
    paused = false;
    handleRestartCourse();
  }

  if (!paused) {
    accumulator += frameDt;
    const stepDt = PHYSICS.fixedDt;
    let maxSubsteps = 8;

    while (accumulator >= stepDt && maxSubsteps > 0) {
      const result = physics.step(stepDt, control);
      if (result.didAutoReset) {
        input.resetKeyboardThrottle();
      } else {
        race.update(stepDt, physics.prevPosition, physics.position);
      }
      accumulator -= stepDt;
      maxSubsteps -= 1;
    }

    syncWhoopVisuals(frameDt);
  }

  audio.update(physics.throttle, paused);
  cameraRig.update(frameDt, physics, world.whoop.group);
  hud.update({
    inputState: control,
    physics,
    race,
    cameraMode: cameraRig.mode,
    paused,
  });

  renderer.render(scene, cameraRig.camera);
}

syncWhoopVisuals(0);
requestAnimationFrame(animate);
