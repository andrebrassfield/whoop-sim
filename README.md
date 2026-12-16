# Whoop Sim v2

Local browser FPV and tinywhoop simulator for macOS, tuned for a DualSense Edge (PS5) controller in Mode 2 with full keyboard mirror. Runs offline with vendored Three.js (r187), zero build step, and zero runtime network calls.

## 60-Second Quickstart

1. Wake your paired DualSense controller by pressing the **PS button** (or connect over USB-C for instant fallback).
2. Start the sim from this folder:
   ```sh
   ./play.sh
   ```
3. Your browser opens straight into **Neon Bando** in FPV with the **75mm Whoop** in **ANGLE** mode. Wiggle a stick or press a button to activate the Gamepad API (top-left chip switches from `Keyboard` to your controller name with a cyan dot).
4. Push the left stick slightly past center (hover tick at 55% for Whoop) to lift off and fly through Gate 1 (glowing cyan).

## What Is New in v2

- **Four Maps (9 to 10 directed gates + free-flight spawn each)**:
  - **Neon Bando**: Freestyle warehouse with graffiti-color gates, ramps, containers, and a central spine to carve.
  - **Gym Whoop Nationals**: Hardwood basketball court, bleachers, safety netting, and tight whoop gaps.
  - **Moonlit Rooftops**: Night rooftop circuit with HVAC chillers, radio antennae towers, water tower gap, city skyline, and wind gusts.
  - **Abandoned Factory**: Conveyor tunnel, elevated catwalks, overhead pipes, dusty light shafts, and indoor-outdoor flow.
- **Three Drone Classes**:
  - **75mm Whoop**: Hover near 55%, gentle v1 rates, 25 deg camera uptilt.
  - **3-Inch Toothpick**: Hover near 42%, snappier rates, 30 deg uptilt.
  - **5-Inch Freestyle**: Hover near 30%, aggressive acro rates, 35 deg uptilt.
- **Ghost Lap Racing and Splits**: Records your best lap path per map and drone class, replays a translucent ghost drone during timed laps, and displays live checkpoint split deltas (green faster, red slower).
- **Flight School**: Compact persistent 4-milestone checklist (Hover 10s, 5 gates in Angle, First full lap, First lap in Acro). Toggle visibility with `G` or the top HUD pill.
- **Procedural Audio**: Per-class motor hum tied to throttle and turn rate plus airspeed/wind noise. Default ON (auto-arms on first key, click, or gamepad input); toggle mute with `M`.
- **In-Game Settings Panel**: Press `O`, `Tab`, or **D-pad Up** (or click `SETTINGS`) to change map, drone class, spawn mode, ghost toggle, rates, expo, FOV, tilt, deadzone, yaw/pitch invert, and audio volume. Navigate with D-pad/Arrows, Cross/Enter, and Circle/Esc. All choices persist in `localStorage`.

## DualSense Controller Map (Mode 2, v1 Unchanged)

| Control | Function |
| --- | --- |
| Left Stick Y (Axis 1) | Throttle (up = high, down = zero) |
| Left Stick X (Axis 0) | Yaw (left / right rotation) |
| Right Stick Y (Axis 3) | Pitch (push forward = nose down / fly forward) |
| Right Stick X (Axis 2) | Roll (left / right bank) |
| Circle (Btn 1) or Triangle (Btn 3) | Toggle Angle / Acro mode |
| Square (Btn 2) or R1 (Btn 5) | Reset drone to launch pad |
| L1 (Btn 4) or Cross (Btn 0) | Restart course (reset timer and Gate 1) |
| Touchpad Click (Btn 17) or Share/Create (Btn 8) | Cycle camera: FPV, Chase, Orbit |
| Options (Btn 9) | Pause / Resume |
| D-pad Up (Btn 12) | Open Settings (D-pad navigates inside Settings) |

## Keyboard Fallback Map (v1 Unchanged + v2 Shortcuts)

| Key | Function |
| --- | --- |
| `W` / `S` | Throttle up / down |
| `A` / `D` | Yaw left / right |
| `ArrowUp` / `ArrowDown` | Pitch forward / back |
| `ArrowLeft` / `ArrowRight` | Roll left / right |
| `1` | Toggle Angle / Acro mode |
| `R` | Reset drone to launch pad |
| `T` or `Backspace` | Restart course |
| `C` | Cycle camera (FPV, Chase, Orbit) |
| `P` or `Esc` | Pause / Resume |
| `O` or `Tab` | Open / Close Settings |
| `G` | Toggle Flight School checklist |
| `M` | Mute / Unmute audio |
