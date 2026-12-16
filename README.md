# Whoop Sim

Local browser FPV tinywhoop trainer for macOS, tuned for a DualSense Edge (PS5) controller in Mode 2. Runs offline with vendored Three.js (r187), zero build step, and zero runtime network calls.

## 60-Second Quickstart

1. Wake your already-paired DualSense Edge by pressing the **PS button** (if Bluetooth does not wake right away, plug it into the MacBook with a **USB-C cable** for zero-setup fallback).
2. Start the sim from this folder:
   ```sh
   ./play.sh
   ```
3. Your default browser (Chrome or Safari) opens straight into the indoor arena. Press any button or wiggle a stick on the DualSense so the browser activates the Gamepad API; the top-left corner chip switches from `Keyboard` to your controller name with a cyan dot.
4. Push the left stick slightly past center (hover is near 55% throttle) to lift off and fly through Gate 1 (glowing cyan).

## Switching Angle and Acro

- The sim boots in **ANGLE** mode (self-leveling, 45 deg max bank angle) so beginners can build throttle and yaw control first.
- Press **Circle** or **Triangle** on the DualSense (or **1** on the keyboard, or click the mode pill in the top-left HUD) to toggle between **ANGLE** and **ACRO**.
- **ACRO** uses Betaflight Actual Rates (600 deg/s max pitch/roll, 400 deg/s max yaw, 0.25 expo) so center sticks stay gentle while full deflection flips cleanly.

## DualSense Controller Map (Mode 2)

| Control | Function |
| --- | --- |
| Left Stick Y (Axis 1) | Throttle (up = high, down = zero; hover near 55%) |
| Left Stick X (Axis 0) | Yaw (left / right rotation) |
| Right Stick Y (Axis 3) | Pitch (push forward = nose down / fly forward) |
| Right Stick X (Axis 2) | Roll (left / right bank) |
| Circle (Btn 1) or Triangle (Btn 3) | Toggle Angle / Acro mode |
| Square (Btn 2) or R1 (Btn 5) | Reset drone to launch pad |
| L1 (Btn 4) or Cross (Btn 0) | Restart course (reset timer and Gate 1) |
| Touchpad Click (Btn 17) or Share/Create (Btn 8) | Cycle camera: FPV, Chase, Orbit |
| Options (Btn 9) | Pause / Resume |

All stick axes use a `0.06` deadzone rescaled smoothly so full deflection reaches 100%.

## Keyboard Fallback Map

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
| `M` | Toggle synthesized prop audio |

## Notes

- **Best lap time** saves automatically in `localStorage`.
- **Crashes**: Hard wall or gate hits tumble the quad; hitting the floor hard or stalling inverted triggers a 1.4 s auto-reset (or press `Square` / `R1` / `R` immediately).
- **Camera views**: Use **Chase** or **Orbit** (`Touchpad` / `Share` / `C`) to inspect the 7-gate living-room circuit, then switch back to **FPV** (25 deg uptilt, 120 deg FOV) to fly.
