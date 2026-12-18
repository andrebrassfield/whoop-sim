# Whoop Sim v9

Local, offline-first browser FPV, rotorcraft, VTOL, and combined-arms combat simulator for macOS and Windows (Chrome, Edge, Safari, Firefox), with drop-in multiplayer lobbies and AI squadrons. Built with vendored Three.js (r187), zero client npm dependencies, zero build step, and zero runtime network calls in solo flight. Supports DualSense Edge (PS5) out of the box, DJI FPV Remote Controllers over USB-C, generic USB/Bluetooth gamepads via an in-sim Bind Sticks wizard, and a full keyboard mirror.

## Play It Now (No Download)

Open **https://andrebrassfield.github.io/whoop-sim/** in Chrome or Edge and fly. Nothing to install. Chrome/Edge over HTTPS also enables the DJI WebHID controller path. Every push to `main` updates the live site automatically.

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
   **First load after pulling a new version:** do one hard refresh (`Cmd+Shift+R` on macOS or `Ctrl+F5` on Windows) to clear any previously cached modules; the bundled `serve.py` / `serve.ps1` server sends `Cache-Control: no-store` on every response to keep every load fresh after that.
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

## What Is New in v9

- **Two New Combat Aircraft (5 Combat Classes / 10 Aircraft Total)**:
  - **A-10 Warthog (`warthog`)**: Twin-turbofan close-air-support brawler (`140 HP`, slow `16-64 m/s` canyon turn envelope, **GAU-8 30mm rotary cannon** with BRRRRRRT audio synthesis, and Hydra 70 rocket salvoes).
  - **F-35B VTOL Jump Jet (`vtol`)**: Vectored-thrust jump jet blending `quad` hover physics and `jet` forward flight mid-air (`KeyX` / `R3`) with tilting rear exhaust nozzle, 20mm Vulcan cannon, and AIM-9X Sidewinders.
- **Secondary Ordnance, Lock-On Missiles, & IR Flares**:
  - **`KeyQ` / Right-Click / `L2`**: Fires **AIM-9M/9X** homing Sidewinders (1.15s reticle lock growl -> `LOCK`), **Hydra 70** twin rocket pods (splash blast), or **40mm Proximity Flak**.
  - **`KeyE` / Middle-Click / `L3` / D-pad Left**: Launches 8 blazing magnesium **IR Countermeasure Flares** (`3` recharging charges) that decoy incoming homing missiles.
- **Combat Avionics Overlay (`src/avionics.js`)**: Zero-draw-call 2D canvas HUD featuring predictive gun lead pippers, Sidewinder lock brackets, off-screen directional chevrons with altitude delta, top-right Tactical Air-Combat Radar, directional damage arcs, and missile/repair alerts.
- **Glacier Fjord & Carrier Strike (`carrier-fjord`)**: Massive `320x280x110m` arctic sea & alpine fjord map featuring a `135m` CVN-78 Nimitz Aircraft Carrier with fly-through hangar bay & deck markings, Escort Frigate, Offshore Oil Rig, twin glacier sea caves, 20 gates, and `Arctic Squall` alternate weather.
- **Destructibles, Touch-and-Go Repair Pads, 3s Killcam & Quick-Swap**: Shootable Fuel Silos, Radar Domes, and SAM Batteries on `iron-mesa` and `carrier-fjord`, live `H` / Flight Deck repair (`+25 HP/s`) + rearm pads, 3s Killcam camera tracking your killer, and instant Quick-Swap (`2`-`6` or banner buttons).
- **AI Bot Squadron & 4 Combat Modes**: Launch **Solo AI Skirmish** offline or add `0-6` synced AI bots (`Rookie`, `Ace`, `Top Gun`) across **Free-For-All**, **Team Dogfight (Blue vs Red)**, **Co-Op Wave Assault**, and **King of the Sky** capture zones.

## What Is New in v8

- **UH-60 Black Hawk (`blackhawk`)**: Oversized `4.0x` scale stealth combat helicopter preserving the Mode 2 FPV drone feel (`flightModel: 'quad'`), 4-blade main rotor + X-axis tail rotor, ESSS weapon stubs, twin 7.62mm miniguns (`80ms` cadence, `18` dmg, amber tracers), and rhythmic rotor blade-slap synthesis.
- **F-22 Raptor FPV Jet (`fighterjet`)**: `4.4x` swept delta-wing combat jet with aerodynamic forward-thrust flight (`flightModel: 'jet'`, airborne launch at `14m` altitude / `34 m/s`, wing lift, lateral/vertical keel stabilization, `24-88 m/s` envelope, Acro loops/Split-S/rolls), animated additive afterburner cone, 20mm Vulcan cannon (`67ms` cadence, `16` dmg, `145 m/s` cyan-gold tracers), jet HUD reticle + speed/altitude/`AB` readout, and jet turbine synthesis.
- **Iron Mesa Valley (`iron-mesa`) Dedicated PvP Arena**: Massive `280x240x96m` open-ceiling desert airbase & mountain canyon map with runway, twin `H` helipads, North & South fly-through hangars, ATC radar tower, fuel tank farm & pipe bridge, tarmac blast revetments, West twin mesas with a fly-through sandstone arch, East ridge with `84m` concrete viaduct bridge, `78m` radio spire peak, South canyon fortress outpost, 2 spinning wind turbines, 4 soaring canyon hawks, 6 dispersed `pvpSpawns`, 20 wide `6.2x5.0m` race gates, and optional `Desert Sandstorm` weather.
- **Mixed-Aircraft & Matched Dogfight Loadouts**: Host can select Combat Loadout (`Open: Jet / Heli / Gunship`, `All WW2 Gunships`, `All Black Hawks`, `All Fighter Jets`) and launch straight into **Iron Mesa Dogfight** or switch aircraft on the fly inside the Lobby (`U`).
- **Clean v7 -> v8 Migration**: `whoop_sim_v8_settings` auto-migrates saved `v7` (and `v6`/`v5`/`v4`/`v3`/`v2`) preferences cleanly while enabling `iron-mesa` and all 7 aircraft classes.

## What Is New in v7

- **Drop-In Multiplayer Lobbies & Head-to-Head Racing (`U`)**:
  - Press **`U`** in flight (or click **`LOBBY`** in the HUD / Pause menu) to set your callsign and LED/canopy color, **Create Room** (4-character code + one-click `?room=` invite link), or join a buddy's lobby (up to 8 pilots).
  - **Fly Alongside Each Other**: Staggered launch slots, per-class remote drone meshes with additive tail beacons and distance-fading callsigns, 100ms interpolation over 20 Hz 32-byte binary WebSocket pose frames, remote crash debris bursts, and Free Fly trick callouts. Non-colliding remote drones prevent ping-jitter mid-air bumps.
  - **Synced Head-to-Head Races**: Host chooses any of the 8 maps, Official or custom `WS4C1` Track Editor courses, weather, Free Fly or Race mode (1/3/5 laps), and Open vs Match Host drone class. Starting a race snaps everyone to the grid, locks throttle for a clock-synced **3-2-1-GO!** countdown, displays a live standings pill, and opens a finish podium with one-click Rematch.
  - **WW2 Gunship Dogfight Mode**: Pick the oversized **WW2 Gunship Quad** (`3.6x` scale armored X8 warbird with twin nose-mounted perforated-shroud WW2 machine guns, illuminated reflector sight, barrel heat gauge, and 600 RPM amber tracers) or click **Start Dogfight** in the Multiplayer Lobby. Fire with **`Space`**, **Left Click**, or **`R2`**, shoot down buddies (100 HP, 20 dmg/hit, 3s respawn, first to 10 kills wins), and track live Kills/Deaths on the standings pill.
  - **Zero-Regression Offline Solo + Local LAN Relay**: Solo flight makes zero network calls and keeps the exact v6 Fast-tier render budget. Includes `relay/` for both Cloudflare Workers + Durable Objects (`WhoopRoom` WebSocket Hibernation) and a zero-dependency local LAN/dev relay (`node relay/local_relay.mjs`).
- **Clean v6 -> v7 Migration**: `whoop_sim_v7_settings` migrates saved v6 preferences cleanly (preserving Graphics tier, HUD, and OSD toggles) while adding `pilotCallsign`, `pilotColor`, and optional custom `relayUrl`.

## What Is New in v6

- **Fast Graphics Tier (Default) & Clean Flight View**:
  - Defaults to a **Fast** graphics tier engineered for Windows laptops and integrated GPUs: `scene.fog` disabled, dust/rain/snow/mist/wind-streak particle fields skipped, storm lightning off, physics wind off, FPV static-noise canvas hidden, shadow maps off, antialias off on boot, and pixel ratio capped at `1`.
  - Switch **Settings (`O`) -> Flight -> Graphics** to **Full** anytime to restore fog, weather particles, wind gusts, `PCFShadowMap` shadows, FPV static canvas, and pixel ratio up to `1.5` (antialias updates on reload).
  - **Clean Flight View**: Both the flight HUD panel and Blackbox OSD start hidden so only the FPV reticle stays in your sight picture. Press **`I`** in flight to toggle the flight HUD panel, **`K`** to toggle Blackbox OSD, and **`O` / `B` / `V` / `F`** to open Settings, Track Editor, Replay, or Photo Mode directly.
  - **AgX Tone Mapping**: Switched `WebGLRenderer` from ACES Filmic to `THREE.AgXToneMapping` on vendored Three.js r187.
  - **Clean v5 -> v6 Migration**: `whoop_sim_v6_settings` migrates saved v5/v4/v3/v2 preferences while applying Fast tier and hidden HUD defaults once; your subsequent v6 edits persist and older keys remain untouched.

## What Is New in v5

- **Unified 120 Hz Freestyle Trick Engine & Combo Scoring**:
  - Single maneuver detector running on live 120 Hz attitude, angular-rate, throttle, and velocity telemetry with zero per-frame allocations, unified with Flight School (Power Loop, Split-S, and 15s Acro Line share one detector).
  - Recognizes 7 named freestyle tricks live: **Power Loop**, **Split-S**, **Matty Flip** (backflip with yaw reversal exiting facing your entry line), **Trippy Flip** (multi-axis coupled flip), **Trippy Spin** (sustained inverted yaw spin), **Juke** (rapid roll reversal), and **Inverted Hang** (sustained inverted float).
  - Per-trick quality scoring evaluates rotation completeness, smoothness, class-normalized speed, and a structure proximity risk bonus (`PROX +pts`) with live score popups and `S/A/B/C` grades in the combo feed.
  - Distinct tricks chained within a 5.5s window stack a multiplier (up to `5.0x`); going idle banks the chain cleanly while crashing resets the active chain and multiplier. Session score totals all tricks plus best chain.
  - Per-`(map, drone class)` Top-5 Freestyle leaderboard persisted in `localStorage` (`whoop_sim_v5_freestyle`), linked to every map's Free Flight freestyle pad, a dedicated **Freestyle** tab (`FS` HUD chip), and rolled into **Career Progression** (`L`) with a 7-trick mastery tracker and per-map freestyle highs.
- **Betaflight-Style Blackbox Telemetry OSD (`K` or DualSense D-pad Right)**:
  - Toggleable 2D overlay with zero WebGL draw-call overhead: dual Mode 2 stick crosshairs with fading phosphor trails (Throttle/Yaw + Pitch/Roll), vertical throttle bar with hover tick, 3-axis scrolling gyro oscilloscope plus bidirectional rate bars with gold peak markers, simulated Betaflight PID `ERR / P / I / D` readout, and live combo feed with session score.
  - **60-Second Replay Integration**: Replay (`V`) records sticks, gyro rates, PID telemetry, freestyle score, and timestamped trick events at 30 Hz so scrubbing anywhere on the 60-second timeline replays frame-accurate stick trails, gyro traces, peaks, PID errors, and trick popups.
  - Configurable on/off toggle and opacity (`25%` to `100%`) in **Settings -> FX & Audio**.
- **Clean v4 -> v5 Auto-Migration**:
  - `whoop_sim_v5_settings` auto-migrates saved `whoop_sim_v4_settings` (plus v3/v2) without touching existing ghosts, custom courses, Flight School progress, controller profiles, or career lap keys.

## What Is New in v4

- **No-Cache Local Server & Immediate Map Switching**:
  - Bundled stdlib-only `serve.py` (wired into `./play.sh`) and Windows `serve.ps1` send `Cache-Control: no-store` on every response so browser tabs never stick on stale modules.
  - Cycling maps in Settings applies immediately with a visible loading badge, live top-down tactical map schematic preview, and instant 3D backdrop orbit update.
- **In-Game Track Editor (`B` or DualSense D-pad Down)**:
  - Available on all 8 maps: place, move, rotate (yaw + dive/climb pitch), flip, snap-to-view, and delete gates, plus a Spawn Pad picker.
  - Save multiple custom courses per map in `localStorage`, race them through the full timer, split-delta, PB + Friend ghost, and auto-scaled Gold/Silver/Bronze medal pipeline, and share tracks offline via checksummed `WS4C1:...` copy-paste codes.
  - Full controller (sticks, L2/R2, L1/R1, D-pad, Circle/Cross/Triangle/Square) and keyboard/mouse navigation.
- **Eight Procedural Maps (18 to 20 Directed Gates + Free-Flight Spawn Each) & Outdoor Alternate Weather**:
  - **Neon Bando** (18 gates): Freestyle warehouse with mezzanine dive chute, container canyon, central carve spine, spinning wall exhaust fans, swaying neon signs, and a patrolling rafter light-drone.
  - **Gym Whoop Nationals** (18 gates): Maple hardwood arena with press-box balcony, suspended dive-through jumbotron cube, rotating LED banner ring, corkscrew tower, and safety netting.
  - **Moonlit Rooftops** (18 gates, Outdoor: Clear / Midnight Snowfall): Twin-tower rooftop circuit linked by a fly-under skybridge, water tower gap, overhanging crane boom, rotating radar dish, wind gusts, and distant skyline traffic.
  - **Abandoned Factory** (18 gates, Outdoor yard: Dusk / Foundry Storm): Indoor-outdoor foundry with molten furnace bay, conveyor tunnel, dual-tier catwalks, clerestory god rays, sliding overhead bridge crane trolley, and dual-silo gantry yard.
  - **Flooded Quarry** (20 gates, Outdoor: Misty / Quarry Thunderstorm): Twilight canyon with shimmering emerald water, terraced limestone cliffs, rock arch cave tunnel, crusher tower dive line, suspension bridge, and quarry crane jib.
  - **Neon Downtown** (20 gates, Outdoor: Rain / Cyber Blizzard): Cyberpunk street run with wet asphalt reflections, moving elevated monorail train, hover-traffic, neon alleys, and skybridges.
  - **Red Rock Canyon** (new, 20 gates, Outdoor: Sunset / Canyon Storm): Golden-hour desert sandstone canyon with terraced cliff walls, natural rock arch fly-through, watchtower mesa dive, suspended timber footbridge, hoodoo slalom spires, and soaring canyon birds.
  - **Subway Station** (new, 18 gates, Dense Interior): Underground transit hub with central boarding island, tiled slalom columns, dual-level mezzanine concourse, overhead transfer skywalk, stalled subway car, and moving express commuter train.
- **Five Drone Classes & Deeper Flight Feel**:
  - **75mm Whoop** (1S), **3-Inch Toothpick** (4S), **5-Inch Freestyle** (6S), **7-Inch Long Range** (new, low-drag 6S Li-Ion cruiser with GPS mast), and **X8 CineLifter** (new, heavy coaxial 8-prop cinema rig with locked 108 deg lens and deep rotor thrum).
  - Near-structure aerodynamic propwash & wall turbulence, subtle ground-effect cushion, toggleable per-map wind gust profiles, per-class throttle punch response with visceral motor audio pop, optional brushless motor response lag (`Off / Subtle / Realistic`), and authentic **Betaflight Default (70/670)** Actual Rates preset.
- **Retuned Medals, Career Progression (`L`), & Visual Polish**:
  - Geometry-calibrated Bronze / Silver / Gold medal times across all 8 maps and 5 drone classes, plus a **Progress** screen tracking per-map medals across every class, 8-milestone Flight School completion, custom tracks, and total laps flown.
  - Dynamic **gate proximity glow**, pooled 3D **crash debris & spark bursts**, storm **lightning flashes + thunder rumble**, **Friend Ghost Share Codes** (`WS3G1:...`), **60-Second Replay Viewer (`V`)**, and **Photo Mode (`F`)**.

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

### Calibrating in Whoop Sim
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
| D-pad Down (Btn 13) | Open In-Game Track Editor (sticks fly camera, D-pad moves/rotates, Cross adds gate, Circle toggles Move/Rotate, Options tests race) |
| D-pad Right (Btn 15) | Toggle Betaflight Blackbox Telemetry OSD |

## Keyboard Fallback & v6 Shortcuts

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
| `I` | Toggle flight HUD panel (hidden by default; not active in Editor or Photo Mode) |
| `P` or `Esc` | Pause / Resume |
| `O` or `Tab` | Open / Close Settings (`Q` / `E` switches tabs) |
| `G` | Toggle Flight School checklist |
| `M` | Mute / Unmute audio |
| `V` | Open / Close 60-second Flight Replay viewer |
| `F` | Enter / Exit Free-Camera Photo Mode (`Q`/`E` down/up, `H` hide toolbar) |
| `B` | Open / Close In-Game Track Editor (`WASD/QE` cam, `Arrows` + `R/F` move, `Space` Move/Rotate, `N` add gate, `0` spawn pad, `G` snap to view, `Enter` race) |
| `K` | Toggle Blackbox Telemetry OSD (works in live flight and Replay) |
| `L` | Open Career Progression & Medals screen |
| `U` | Open / Close Multiplayer Lobby (in flight; inside Track Editor `U` flips gate direction) |
| `Space` / Click / `R2` | Fire twin WW2 machine guns (when flying WW2 Gunship or in Dogfight mode) |
