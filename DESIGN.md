# Whoop Sim Design

## Overview
Whoop Sim is a zero-dependency browser FPV tinywhoop trainer for macOS (Chrome and Safari) built with vendored Three.js ES modules (r187) and the standard W3C Gamepad API. It runs completely offline via a tiny local HTTP server (`./play.sh`) with no build step, no telemetry, and no network calls at runtime.

## Module Layout
- `index.html`: Entry page with import map pointing `"three"` and `"three/addons/"` to local `vendor/` files, minimal dark HUD overlay, and a `file://` guard message.
- `src/styles.css`: Quiet dark telemetry HUD styling (connection chip, mode/camera pill, lap timer, gate counter, throttle/attitude bar, pause overlay).
- `src/config.js`: Tunable constants for room dimensions (12 x 8 x 3.5 m), whoop mass/thrust/drag, Betaflight Actual Rates, Angle mode PID limits, camera FOV/uptilt, and gate geometry.
- `src/input.js`: Unified input pipeline merging DualSense Gamepad API polling and keyboard fallback into one normalized `ControlState`.
- `src/physics.js`: Fixed-timestep (120 Hz) rigid-body drone dynamics, Angle and Acro flight controllers, thrust curve, quadratic drag, angular damping, and AABB collision/tumble response.
- `src/world.js`: Indoor living-room arena, box furniture/column obstacles with matching AABB colliders, 7 numbered glowing race gates in a continuous loop, launch pad, and visual whoop drone mesh (ducted frame, spinning props, LEDs).
- `src/race.js`: Directed plane-crossing gate detector, lap timer, gate progress tracker, best-lap `localStorage` persistence, and course restart logic.
- `src/camera.js`: Three-mode camera rig: FPV (rigid 25 deg uptilt, 120 deg FOV, throttle-linked motor buzz shake), Chase (spring-damped behind quad), and Orbit (Three.js `OrbitControls` for inspecting the course).
- `src/hud.js`: Lightweight DOM HUD updater (throttled text updates to avoid layout churn) plus optional Web Audio synthesized whoop prop hum (off until first user gesture, toggleable with M).
- `src/main.js`: Top-level animation loop, fixed-step accumulator, resize handler, pause/reset wiring, and module bootstrap.

## Physics Update Loop
`main.js` runs `requestAnimationFrame` with a clamped frame delta (`max 0.05s`) feeding a fixed `1/120` s (`8.33 ms`) physics accumulator:
1. Sample `input.poll(dt)` to obtain normalized `{ throttle, yaw, pitch, roll, edges }`.
2. In **Acro mode**, map `pitch`, `roll`, `yaw` through the Betaflight Actual Rates curve:
   `expof = |x| * (|x|^5 * expo + |x| * (1 - expo))`
   `rate = sign(x) * (centerRate * |x| + (maxRate - centerRate) * expof)`
   Defaults: pitch/roll max 600 deg/s (center 220, expo 0.25), yaw max 400 deg/s (center 160, expo 0.25).
3. In **Angle mode**, extract current horizontal yaw, build target quaternion tilted up to 45 deg on pitch/roll from right stick, compute shortest-arc body-frame error quaternion, and drive pitch/roll angular velocity via a damped proportional controller while yaw uses rate control.
4. Blend angular velocity toward target rates using motor-response lag (`tau ~ 0.035s`) plus angular damping when tumbling.
5. Compute thrust along local `+Y` using a quadratic throttle curve (`0.8626*t + 1.7374*t^2` * `m*g`): 0% = 0g, 50% (DualSense center spring) = 0.87g, 55% = 1.00g hover, 100% = 2.60g punch.
6. Apply gravity (`-9.81 m/s^2`), linear drag, and quadratic aerodynamic drag (`-Cd * |v| * v`) tuned so indoor top speed stays near 6 to 8 m/s.
7. Integrate position and quaternion, then resolve collisions against room bounds and obstacle AABBs.

## Input Pipeline
`src/input.js` merges Gamepad and Keyboard into one `ControlState` every frame:
- **DualSense (Standard Gamepad API)**: Listens for `gamepadconnected` / `gamepaddisconnected` and polls `navigator.getGamepads()` each frame (required on Chrome and Safari 16.4+ on macOS).
  - Axes: `0` = yaw, `1` = throttle (inverted so up is high; rescaled `[-1, 1] -> [0, 1]`), `2` = roll, `3` = pitch (inverted so push forward pitches nose down).
  - Deadzone: `0.06` on all axes, linearly rescaled over `[0.06, 1.0] -> [0.0, 1.0]` so full stick deflection always reaches 100% with zero clipping.
  - Buttons (edge-detected on rising press): Circle (`1`) or Triangle (`3`) toggles Angle/Acro; Square (`2`) or R1 (`5`) resets to pad; L1 (`4`) or Cross (`0`) restarts course; Options (`9`) toggles pause; Touchpad (`17`) or Share/Create (`8`) cycles camera.
- **Keyboard Fallback**: `W/S` throttle (ramping around neutral hover when airborne), `A/D` yaw, `ArrowUp/Down` pitch, `ArrowLeft/Right` roll, `1` mode toggle, `R` reset to pad, `T` restart course, `C` camera cycle, `P`/`Esc` pause.
- Active source badge updates automatically when a gamepad connects or sends input.

## Collision Approach
The whoop is modeled as a bounding sphere (`radius = 0.085 m`, matching a 75mm ducted frame) tested against:
1. Room boundary AABB (`x in [-6, 6]`, `y in [0, 3.5]`, `z in [-4, 4]`).
2. Static obstacle AABBs (couch, coffee table, media console, bookshelf, island counter, pillars) and gate frame posts (solid rims, open interior window).
On penetration:
- Push drone out along the minimum-overlap normal.
- Reflect normal velocity with heavy restitution damping (`e = 0.28`) and tangential friction (`0.65`).
- If impact speed exceeds `1.8 m/s`, inject a tumble angular impulse proportional to impact speed and hit offset, triggering a brief `tumbleTimer` that softens stabilization so hard crashes visibly tumble.
- Floor hits at speed above `2.6 m/s` or upside-down stalls enter a crashed state with a quick 1.4 s auto-reset timer (or instant manual reset on `R` / Square / R1).

## File List
- `DESIGN.md`
- `index.html`
- `play.sh`
- `README.md`
- `src/styles.css`
- `src/config.js`
- `src/input.js`
- `src/physics.js`
- `src/world.js`
- `src/race.js`
- `src/camera.js`
- `src/hud.js`
- `src/main.js`
- `vendor/three.module.js`
- `vendor/three.core.js`
- `vendor/addons/controls/OrbitControls.js`
