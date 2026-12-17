---
name: browser-sim-stack
description: Pin the browser sim stack. WebGL r187, no WebGPU.
version: 0.1.0
author: Andre Brassfield, Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [threejs, webgl, performance, browser-game]
    related_skills: [whoop-sim-pass]
---

# Browser sim stack

Whoop Sim and the Touge research share one renderer stack. Use this file before adding a library, a post effect, or a lighting change. The Touge research (2026-12-16) is the source for the renderer rules below. Do not copy Touge's car physics, track generator, or ghost codec into Whoop Sim.

## When to Use

- A pass touches rendering, fog, particles, shadows, tone mapping, or frame cost.
- Someone proposes a new engine, a WebGPU path, or an effects composer.
- Don't use for: flight-model math, share codecs, or controller maps. Those have their own files.

## Stack (do not swap)

- Three.js r187, vendored. Import map: `three` -> `./vendor/three.module.js`, `three/addons/` -> `./vendor/addons/`. No CDN at runtime. No build step.
- `THREE.WebGLRenderer` only. Do not add `WebGPURenderer`.
- Shadows, when they are on: `THREE.PCFShadowMap`. `PCFSoftShadowMap` was removed in r186. Do not set it.
- Tone mapping: `THREE.AgXToneMapping`. Not ACES, not Neutral, unless a measured screenshot shows AgX is wrong and the brief says to revert.
- Time: `THREE.Timer` if a clock is needed. Do not add `THREE.Clock` (deprecated in r183).
- Physics tick stays 120 Hz and independent of the render frame. Do not move flight math onto the render loop.
- No EffectComposer, no bloom, no SSAO, no motion blur. Those miss the Windows frame budget.
- Procedural audio only. Start or resume `AudioContext` on the first key, pointer, or pad gesture. Use `AudioParam.setTargetAtTime`. Never pass 0 to `exponentialRampToValueAtTime`.

## Fast tier (default)

Windows and weak GPUs run the fast tier unless the player opts into Full in settings.

- `scene.fog = null`. Keep the background color.
- Do not create dust, rain, snow, mist, wind-streak, or starfield objects. Do not update them. Starfield was still created on the first Fast pass. It is one points draw. Cut it with the other weather fields.
- Physics wind stays off unless the player is on Full and Wind is on.
- `setPixelRatio` caps at 1. Antialias off. Shadow maps off.
- No full-screen static-noise canvas.
- Flight HUD (chip bar, timers, school card, freestyle feed) hidden. Blackbox OSD off until toggled.
- The FPV reticle stays. It is the sight picture, not the panel.

Full tier (opt in): fog and weather fields may return, pixel ratio caps at 1.5, antialias on, one PCF shadow map. Still no composer.

## Budgets

Do not copy the Touge draw-call cap (35) onto these maps. Whoop maps are larger. On a fast-tier load of neon-bando, report `renderer.info.render.calls` and `renderer.info.render.triangles` in the pass notes. A pass that raises calls or triangles versus the parent commit on the same map is not done.

## Pitfalls

- `backdrop-filter: blur` on panels is a Windows compositor cost. Do not add it to anything visible during flight.
- Capping pixel ratio at 2 is 4x the pixels on a 200% Windows laptop. Fast tier stays at 1.
- Deleting fog helpers instead of gating them makes Full mode a rewrite. Gate with the tier flag.
- A saved v5 `windEnabled: true` must not turn wind back on after the v6 migration. Fast tier wins until the player picks Full.

## Verification

- `node --check` on every changed `.js` file.
- Load the page over the local server (not `file://`). Import maps fail on `file://`.
- Confirm fast tier: fog is null, wind-streak and dust objects are absent, `#hud` is hidden, pixel ratio is 1.
- Confirm settings, the editor, replay, and photo mode still open from their existing keys.
