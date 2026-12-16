# Whoop Sim: FPV tinywhoop trainer for the MacBook

## 1. Objective
A playable FPV drone flight simulator that teaches real FPV stick skills on a tinywhoop-class micro quad, running locally in a browser on this MacBook, fully controlled by an already-paired DualSense Edge (PS5) controller, playable tonight.

## 2. Paths
- Repo (working dir): /Users/brassfieldventuresllc/Code/whoop-sim
- This brief: /Users/brassfieldventuresllc/Code/whoop-sim/BRIEF.md
- Outputs: index.html, src/*.js (or flat JS files), vendored three.module.js under vendor/, play.sh, README.md. All inside this repo. No files outside this repo.

## 3. Constraints
- Runs in a normal browser tab on macOS (Chrome or Safari). No native app, no Xcode, no Electron, no npm-build pipeline required to play. A static local server (play.sh) is acceptable; file:// must also work if technically possible.
- three.js vendored locally (download once into vendor/); the game must run with internet off.
- DualSense via the standard Gamepad API (standard mapping: left stick = axes 0/1, right stick = axes 2/3). Keyboard fallback (WASD + arrow keys) must also work so the sim is testable without the controller.
- Mode 2 stick layout, the real FPV standard: left stick = throttle + yaw, right stick = pitch + roll.
- Two flight modes: Angle (self-leveling, default for a beginner) and Acro (rate mode, the real skill builder). Toggle from the controller and the keyboard.
- No credentials, no network calls at runtime, no telemetry, no ads, no fake marketing copy.
- No em dashes anywhere in UI text or README (owner's hard style rule; use commas or parentheses).
- Total repo under 25 MB.

## 4. Return format
Report as a plain list: every file written with its byte size, the exact one-liner to launch the game, what you self-verified (JS syntax checks, module import resolution, gamepad mapping table you implemented), and anything you could not verify. Do not claim the game plays; report what you ran and what remains for a human with a controller.

## 5. Zero-history
This brief is the entire context. There is no prior conversation. Do not assume any other project, file, or convention exists outside this repo.

## Design spec (build to this)

### Flight model (semi-arcade, tuned like a whoop)
- Direct rate control: stick position maps to target angular velocity (deg/s) on each axis. Whoop-flavored defaults: max pitch/roll rate near 600 deg/s, yaw near 400 deg/s, expo around 0.25 so center sticks are gentle.
- Angle mode: stick maps to target bank angle (cap near 45 degrees), the sim levels itself when sticks center.
- Thrust along the drone's local up axis with a throttle curve; hover near 55 percent throttle. Gravity constant. Quadratic-ish aerodynamic drag so top speed feels whoop-like (a few m/s indoors), plus slight angular damping.
- Collision: AABB world walls and obstacle boxes. Bounce with heavy damping, spin the quad on hard hits (tumble feel). Hitting the floor at speed tumbles; auto or manual reset.

### Camera and feel
- FPV camera rigidly mounted forward with 25 degrees uptilt, wide FOV near 120. Slight camera shake proportional to throttle for motor buzz.
- Chase/orbit camera toggle for learning where the gates are.
- Quiet dark aesthetic, no logos, no splash screens. Instant into the sim.

### World and game loop
- One indoor room (living-room scale, say 12 x 8 x 3.5 meters) with a handful of box obstacles (couch-ish blocks, shelves, columns) and a course of 6 to 8 gate rings or square gates.
- Gate pass detection with direction checking, lap timer, current lap and best lap persisted in localStorage.
- Reset to launch pad on R or a controller button. Restart course on another button.

### Input map (DualSense, standard Gamepad API)
- Left stick Y (axis 1): throttle. Left stick X (axis 0): yaw.
- Right stick X (axis 2): roll. Right stick Y (axis 3): pitch (invert per FPV convention: push forward = pitch forward).
- Circle or triangle: toggle Angle/Acro. Square or R1: reset to pad. Options: pause. Touchpad button: camera toggle.
- Keyboard mirror: W/S throttle, A/D yaw, arrows roll+pitch, key 1 toggles mode, R resets, C camera.
- Show a small connection chip in the corner: controller name when the gamepadconnected event fires, keyboard otherwise. Deadzone near 0.06 on all axes. Full stick endpoints must reach 100 percent (no clipping at 90).
