# Whoop Sim v3

Local, offline browser FPV and tinywhoop simulator for macOS and Windows (Chrome, Edge, Safari, Firefox). Built with vendored Three.js (r187), zero npm dependencies, zero build step, and zero runtime network calls. Supports DualSense Edge (PS5) out of the box, DJI FPV Remote Controllers over USB-C, generic USB/Bluetooth gamepads via an in-sim Bind Sticks wizard, and a full keyboard mirror.

## Friend Quickstart (60 Seconds)

1. Clone this repository to your Mac and enter the folder:
   ```sh
   git clone <repo-url> whoop-sim
   cd whoop-sim
   ```
2. Connect your controller (DualSense via Bluetooth/USB-C, or DJI FPV Remote Controller via USB-C data cable; see the DJI section below) or fly with your keyboard.
3. Launch the local server and open the sim:
   ```sh
   ./play.sh
   ```
4. Your browser opens straight into **Neon Bando** in FPV with the **75mm Whoop** in **ANGLE** mode. Wiggle a stick or press a button to activate the controller (the top-left chip switches from `Keyboard` to your controller name with a cyan dot).
5. Push the left stick up past the hover tick (55% for Whoop) and fly through glowing cyan Gate 1.

## Playing on Windows

No installs, no admin rights, and no build step required.

1. Download the repo:
   - **ZIP download (no Git needed)**: On GitHub, click the green **Code** button, choose **Download ZIP**, then right-click the downloaded ZIP and click **Extract All**.
   - **Or with Git**:
     ```cmd
     git clone <repo-url> whoop-sim
     ```
2. Open the extracted folder and double-click **`serve.bat`**.
   - A console window starts a local PowerShell web server on `127.0.0.1` (first free port from `4173`, loopback only) and opens your default browser directly into the sim.
   - If Windows SmartScreen warns on a freshly downloaded ZIP, click **More info** -> **Run anyway**.
   - Press `Ctrl-C` or close the console window when you are done playing.
3. **Python fallback** (if you already have Python installed):
   ```cmd
   python -m http.server 4173
   ```
   Then open `http://127.0.0.1:4173/` in Chrome or Edge.

### Windows Controller Notes
- **DualSense / DualSense Edge (PS5)**: Pairs over Bluetooth or plugs in via USB-C on Windows Chrome or Edge. Wiggle a stick or press a button after the sim opens to switch from `Keyboard` to your controller.
- **DJI FPV Remote Controller 2**:
  1. Use a real **USB-C data cable** (charge-only cables will not appear as a controller).
  2. **Close DJI Assistant 2** first if it is installed so it does not lock the USB HID interface.
  3. Plug the USB-C cable into your PC, then **power on the controller** (short press, then press and hold until the battery LEDs chime on).
  4. Open **Settings** (`O` or `Tab`) -> **Controller** and run the **Bind Sticks Wizard** to map and save your sticks.
  5. If the controller does not appear in the gamepad list (or axes stay stuck in Chrome/Edge), click **Connect DJI (WebHID 0x2ca3)** in Chrome or Edge and select the DJI device in the browser prompt.

## What Is New in v3

- **Six Procedural Maps (18 to 20 Directed Gates + Free-Flight Spawn Each)**:
  - **Neon Bando** (expanded 2.4x, 18 gates): Freestyle warehouse with mezzanine dive chute, container canyon, central carve spine, spinning wall exhaust fans, swaying neon signs, and a patrolling rafter light-drone.
  - **Gym Whoop Nationals** (expanded 2.3x, 18 gates): Expanded maple hardwood arena with press-box balcony, suspended dive-through jumbotron cube, rotating LED banner ring, corkscrew tower, and safety netting.
  - **Moonlit Rooftops** (expanded 2.1x, 18 gates): Twin-tower rooftop circuit linked by a fly-under skybridge, water tower gap, overhanging crane boom, rotating radar dish, wind gusts, sweeping wind streaks, and distant skyline traffic.
  - **Abandoned Factory** (expanded 2.25x, 18 gates): Expanded indoor-outdoor foundry with molten furnace bay, conveyor tunnel, dual-tier catwalks, clerestory god rays, sliding overhead bridge crane trolley, and outdoor dual-silo gantry yard.
  - **Flooded Quarry** (new, 20 gates): Misty twilight canyon with shimmering emerald water, terraced limestone cliffs, carved rock arch cave tunnel, crusher tower dive line, suspension bridge, sweeping quarry crane jib, and drifting mist banks.
  - **Neon Downtown** (new, 20 gates): Rain-soaked cyberpunk night street run with wet asphalt reflections, moving elevated monorail train, ambient hover-traffic, glowing neon alley shortcuts, pedestrian skybridges, swaying signs, and falling rain streaks.
- **Racing, Medals, Leaderboards, and Friend Ghosts**:
  - **Top-5 Local Leaderboard** and **Bronze / Silver / Gold Medals** per map and drone class, scaled fairly for 75mm Whoop, 3-Inch Toothpick, and 5-Inch Freestyle.
  - **Friend Ghost Share Codes**: Export your best lap as a compact offline text code (`WS3G1:...`) under **Settings -> Race & Ghosts**, paste a friend's code from another computer, and race your Personal Best (cyan) and your Friend Ghost (magenta) side by side.
- **8-Milestone Flight School**: Keeps all 4 v2 milestones (Hover 10s, 5 gates in Angle, First full lap, First lap in Acro) and adds First Power Loop, First Split-S, 15s fast Acro line, and Earn a Bronze+ medal.
- **Universal Controller Support & DJI Friend Pass**: Interactive **Bind Sticks Wizard** persisting per-device profiles in `localStorage`, built-in **DJI FPV RC 2** Mode 2 non-centering throttle preset, live **Controller Debug Panel** (raw axes and buttons), and a local Chrome/Edge **WebHID fallback** (`0x2ca3`).
- **Game Feel & Polish**:
  - **Crash FX**: Damped camera shake, analog FPV static burst, motor stutter + impact thud, and automatic respawn at the **last passed gate** during an active lap.
  - **Gate Pass FX**: Expanding neon ring pulse, bandpass noise whoosh, and subtle green/red split flash.
  - **60-Second Flight Replay Viewer (`V`)**: Zero-allocation 30 Hz ring buffer with scrub bar, speed toggle (`0.25x` to `2x`), and FPV/Chase/Orbit camera switching.
  - **Photo Mode (`F`)**: Freeze-frame free-fly camera (`WASD/QE`, drag look, scroll FOV, `H` hide UI, Save PNG).
  - **Cosmetic Battery Sag & Distance Static**: Toggleable 1S/4S/6S LiPo voltage sag and distance analog snow + link quality (`LQ %`) on the HUD.
  - **Per-Map Procedural Ambience** and **Menu Idle Cinematic Orbit** behind Pause and Settings.

## DJI FPV Remote Controller Setup (macOS)

### Wireless Reality (Read First)
**Wireless is not available for DJI FPV Remote Controllers on a computer.** The DJI FPV Remote Controller 1, 2, and 3 use DJI's proprietary OcuSync/O3/O4 radio link exclusively for DJI goggles and aircraft. They do not expose Bluetooth HID or a wireless simulator dongle to macOS or browsers. **A wired USB-C data cable is the only supported connection route.**

### Supported Models
- **DJI FPV Remote Controller 2** (`VID 0x2ca3`, `PID 0x1020`): Primary supported model; ships with a built-in **DJI FPV RC 2 (Mode 2)** non-centering throttle preset.
- **DJI FPV Remote Controller 1 & 3** (`VID 0x2ca3`): Supported through the **Bind Sticks Wizard** and the Chrome/Edge **WebHID fallback** (which reads raw USB HID input reports even when firmware uses non-standard descriptors).

### Connection Steps & Gotchas on macOS
1. **Use a USB-C data cable**: Charge-only USB-C cords will only charge the remote and will never appear as a joystick.
2. **Close DJI Assistant 2**: Quit DJI Assistant 2 completely (including from the menu bar) before flying, or it can lock the USB HID interface.
3. **Power-on-after-plug-in gotcha**: Connect the USB-C data cable between your Mac and the controller, then **power on the controller** (short press, then press and hold the power button until the battery LEDs chime on). Plugging in while off without powering on leaves the remote in charge-only mode.
4. **Throttle spring note**: Out of the box, RC2/RC3 throttle sticks can be spring-centered for Normal/Sport mode. For true manual Acro flying, loosen the rear throttle centering screw (`F1`/`F2`) with the included hex key, or toggle **Throttle: Centering / Non-Centering** in Settings.

### Calibrating in Whoop Sim v3
1. Open **Settings** (`O`, `Tab`, or click `SETTINGS`) and open the **Controller** tab.
2. Check **Live Controller Debug** at the bottom of the tab and move both sticks:
   - **Firefox / Safari / working Gamepad API**: You will see axes moving smoothly between `-1.000` and `+1.000`.
   - **Chrome / Edge stuck-axes quirk (Chromium Issue #40237333)**: If your DJI RC2 shows up via the Gamepad API with axes pinned at `-1.000` or `+1.000`, or does not list at all, click **Connect DJI (WebHID 0x2ca3)** and pick the DJI device in the browser prompt. WebHID runs strictly locally over USB and bypasses Chrome's Gamepad descriptor bug.
3. Click **Bind Sticks Wizard**, capture your stick resting baseline, then push **Throttle UP**, **Yaw RIGHT**, **Pitch FORWARD**, and **Roll RIGHT** when prompted.
4. Verify the Mode 2 readout (`THR / YAW / PIT / ROL`), toggle **Non-Centering Throttle** if desired, and click **Save Profile**. Your calibration is saved automatically in `localStorage` for that controller ID.

## DualSense Edge Controller Map (Mode 2, Default Unchanged)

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
| D-pad Up (Btn 12) | Open Settings (`L1`/`R1` switches Settings tabs, D-pad navigates) |

## Keyboard Fallback & v3 Shortcuts

| Key | Function |
| --- | --- |
| `W` / `S` | Throttle up / down (Photo Mode: forward / back) |
| `A` / `D` | Yaw left / right (Photo Mode: strafe left / right) |
| `ArrowUp` / `ArrowDown` | Pitch forward / back |
| `ArrowLeft` / `ArrowRight` | Roll left / right |
| `1` | Toggle Angle / Acro mode |
| `R` | Reset drone to launch pad |
| `T` or `Backspace` | Restart course |
| `C` | Cycle camera (FPV, Chase, Orbit) |
| `P` or `Esc` | Pause / Resume |
| `O` or `Tab` | Open / Close Settings (`Q` / `E` switches tabs) |
| `G` | Toggle Flight School checklist |
| `M` | Mute / Unmute audio |
| `V` | Open / Close 60-second Flight Replay viewer |
| `F` | Enter / Exit Free-Camera Photo Mode (`Q`/`E` down/up, `H` hide toolbar) |
