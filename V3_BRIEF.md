# Whoop Sim v3: the flex pass

## 1. Objective
Push the working v2 sim as far as one ambitious pass allows: much bigger maps plus new ones, visible game development flex (weather, light, motion, particles, replay), a controller system that accepts almost any gamepad including the DJI FPV Remote Controller 2 over USB, and polish across the board. The repo is going public on GitHub; a friend will clone it and fly it on his own Mac with a DJI controller. Still zero build, still offline, still 60 fps on integrated Apple Silicon.

## 2. Paths
- Repo (working dir): the checkout this brief lives in, on branch agent/agy/v3-ambitious
- Commit all work on that branch. Do not touch main, do not create remotes, do not push.

## 3. Required research first (use your browser)
- DJI FPV Remote Controller 2 over USB: confirm how macOS and Chrome see it. Working evidence: it enumerates as a generic HID gamepad (vendor 0x2ca3, product 0x1020, usage page 1, usage 5), Liftoff supports it on Mac after calibration, and it must be powered on after the cable is connected or the computer only charges it. Confirm what axes and buttons the RC2 reports and whether Chrome's navigator.getGamepads() lists it on macOS.
- DJI wireless reality: confirm there is no browser or OS path to the DJI proprietary radio link. The README must state this plainly: wireless is not available for this controller on a computer; USB-C is the supported route. Check the FPV Remote Controller 1 and 3 as well; a WebHID raw-report path may be the only coverage for the RC3 if its HID descriptor is nonstandard.
- What makes the best-looking browser games feel premium inside three.js limits: sprite glows, vertex fog, particle budgets, baked-style light tricks.
- How other sims share ghosts and replays (Velocidrone ghost files, Liftoff replays) for the share-code format.
- Append findings to RESEARCH.md, keeping it under 140 lines total. No em dashes in any prose.

## 4. v3 scope (build all of it)

### Maps: grow the four, add at least two new
- Expand every existing map to roughly double playable area: new zones, more verticality, courses grown from 9-10 gates to 16-24 with harder lines and shortcuts. Keep each map's identity and mood.
- Add at least two new maps from distinct vibes. Candidates: flooded quarry (mist, dive lines, water), neon downtown night street run (traffic, signage), alpine ridge (canyon gaps, gusts), container port (cranes, containers). Pick or invent. Each ships a full course plus free flight.
- Atmosphere per map: weather and light states such as rain streaks, fog banks, dust, night rain, cheap god rays. Moving environment pieces on at least two maps: cranes, trains, fan blades, swinging signs, ambient traffic drones. All must hold 60 fps.

### Racing and progression
- Local leaderboard per map and drone class: best 5 laps, persisted.
- Friend ghosts: encode a recorded lap as a share code (a copy-paste string) so two people on two Macs can race each other's best laps. Import in settings.
- Flight School grows to 8 milestones: keep the v2 four, add a first power loop, a split-S, and one sustained acro line of your design.
- Medals per map (bronze, silver, gold lap times), tuned reachable.

### Controllers: the DJI friend pass
- Bind Sticks wizard in settings: with any pad connected, ask the pilot to move each control in turn, auto-detect the axis index for throttle, yaw, pitch, roll, set inversion per axis, persist per device id in localStorage. This makes almost any HID gamepad work without code changes, DJI RC2 included.
- Ship a DJI FPV Remote Controller 2 preset (Mode 2 order, non-centering throttle) and keep the DualSense Edge default. Add a live controller debug panel: connected pads, raw axes and buttons updating live. A support tool for the friend.
- WebHID fallback (Chrome and Edge only): if a DJI pad is plugged in but navigator.getGamepads() does not list it, offer a Connect DJI button that opens a WebHID picker filtered to vendor 0x2ca3 and decodes input reports into the same stick state. Standard Gamepad API stays the default path. WebHID is local; no network involved.
- README gains a DJI FPV Remote Controller section: supported models, the USB-C cable note, the power-on-after-plug-in gotcha, calibration steps in this sim, and the honest wireless statement.

### Game feel flex
- Crash FX: screen shake, FPV static burst, motor stutter, respawn at the last passed gate.
- Gate pass FX: ring pulse, whoosh, split flash.
- Menu idle: cinematic orbit of the current map behind the menu.
- Cosmetic battery sag and distance static on the HUD, both toggleable.
- Flight replay viewer: record the last 60 seconds, scrub-bar playback. The big flex; cut only if it risks the 60 fps target.
- Audio: per-map ambience (rain, wind, hum, distant city), UI clicks, crash thud, on top of the v2 motor and wind model.
- Optional photo mode: free camera, HUD hidden.

### Polish everything
- Menus, HUD, settings typography and spacing pass, consistent styling, no jank.
- Every v2 feature keeps working: cameras, pause, reset, restart, Flight School, ghosts, audio settings, localStorage persistence.

## 5. Constraints (hard)
- Everything stays in this repo: vendored three.js, no npm, no build step, no runtime network calls, no credentials. The game runs with wifi off.
- Repo stays under 30 MB. No paid assets. All geometry, materials, sounds procedural or hand-authored.
- Keyboard mirror and the DualSense Edge default path keep working exactly as in v2.
- 60 fps target on integrated Apple Silicon at 1440x900. Merge static geometry, keep draw calls low, state the perf approach in the return.
- No em dashes in any text the owner reads.
- Do not break play.sh.
- No remote operations: no push, no fetch, no remote creation. The owner publishes. Work only on this branch; do not touch main.

## 6. Return format
Plain list: every new or changed file with byte size, the launch one-liner, the perf approach in two lines, self-verification from the shell (node --check on every JS file, HTTP 200 on every route and asset, a headless render if you can manage one), the honest not-verified list for a human with a controller, and a short paragraph on the DJI RC2 detection path with what the research confirmed. Do not claim it feels good; state what you measured.

## 7. Zero-history
This brief plus the existing repo are the entire context. v2 is committed and working; build v3 on top without breaking it.
