# Whoop Sim v2 Design

## Overview
Whoop Sim v2 is a zero-dependency browser FPV and tinywhoop simulator for macOS (Chrome and Safari) built with vendored Three.js ES modules (r187) and the standard W3C Gamepad API. It runs completely offline via `./play.sh` with no build step, no telemetry, and no network calls at runtime.

## Module Layout
- `index.html`: Entry page with import map pointing `"three"` and `"three/addons/"` to local `vendor/` files, telemetry HUD overlay, Flight School corner checklist, Pause modal, controller-navigable Settings modal, and `file://` guard notice.
- `src/styles.css`: Dark telemetry HUD, Flight School checklist, Pause overlay, and Settings panel styling.
- `src/config.js`: Fixed physics constants, three selectable drone classes (`whoop`, `toothpick`, `fiveinch`) with distinct thrust curves, drag, rate profiles, camera uptilt/FOV, and audio profiles, plus v1 default settings.
- `src/settings.js`: `localStorage` persistence for maps, drone class, spawn mode, ghost toggle, rates, expo, FOV, tilt, deadzone, invert yaw/pitch, and audio volume.
- `src/maps.js`: Four procedural maps (`neon-bando`, `gym-whoop`, `moonlit-rooftops`, `abandoned-factory`), each with distinct lighting/fog, landmarks, 9 to 10 directed race checkpoints, and a free-flight spawn.
- `src/geo.js`: Zero-dependency `mergeBufferGeometries` batching helper, procedural canvas textures (concrete, corrugated metal, basketball hardwood court, safety netting, city skyline windows, radial sprite glow, gate number plaques), dust motes, and starfield builders.
- `src/world.js`: `WorldManager` that builds and cleanly disposes maps on switch, merges static solids by material to minimize draw calls, builds three distinct drone meshes plus a translucent ghost drone, and adds emissive neon gates with additive corner glow sprites.
- `src/physics.js`: Fixed-timestep (120 Hz) rigid-body drone dynamics, Angle and Acro flight controllers, Betaflight Actual Rates with user overrides, per-class quadratic thrust/drag, subtle descent propwash shudder, map wind gusts, and AABB collision/tumble response.
- `src/race.js`: Directed plane-crossing gate detector, lap counter, per-checkpoint split times with live faster/slower delta, and per `(mapId, droneId)` best-lap/splits `localStorage` persistence.
- `src/ghost.js`: 20 Hz lap flight-path recorder, compact quantized `localStorage` storage per `(mapId, droneId)`, and smooth position/quaternion slerp playback on the translucent ghost mesh.
- `src/school.js`: Persistent 4-challenge Flight School tracker (Hover 10s, 5 Gates in Angle, First Full Lap, First Lap in Acro).
- `src/audio.js`: Procedural Web Audio synthesizer (default ON, auto-arms on first gesture, mute on `M`) with per-class 3-oscillator motor hum, angular-rate pitch load, airspeed + gust wind noise, and subtle gate/lap/school chimes.
- `src/input.js`: Unified DualSense Gamepad API + keyboard pipeline preserving v1 Mode 2 sticks and buttons, adding configurable deadzone and yaw/pitch invert plus D-pad/Arrow navigation when Settings or Pause is open.
- `src/camera.js`: Three-mode camera rig (FPV with live FOV/tilt/motor buzz, Chase clamped to active map bounds, Orbit framed to active map).
- `src/hud.js`: Throttled DOM telemetry updater (connection chip, mode, camera, map, drone, gate, lap, time, best, split delta, ghost state, throttle bar with class hover tick, live Mode 2 sticks, Flight School checklist).
- `src/settings_ui.js`: Controller, keyboard, and mouse navigable Settings panel.
- `src/main.js`: Top-level animation loop, fixed-step accumulator, subsystem wiring, and runtime inspection hook.

## Performance Approach
- Zero postprocessing passes (no bloom or composer). Emissive gate trims paired with cheap additive radial `THREE.Sprite` glows deliver neon readability at minimal GPU cost.
- Static map solids are merged by material via `mergeBufferGeometries` (typically 25 to 50 total WebGL draw calls per map), textures are procedurally generated once per map load and disposed cleanly on map switch, and `devicePixelRatio` is capped at 2 to hold 60 fps on integrated Apple Silicon at 1440x900.
