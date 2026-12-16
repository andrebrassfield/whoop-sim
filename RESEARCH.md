# FPV Simulator Research Notes (v2)

Findings from the five benchmark FPV simulators on the market and the concrete takeaways implemented in Whoop Sim v2.

## 1. VelociDrone (Physics and Ghost Benchmark)
- Why it is the benchmark: models aerodynamic drag, crisp gravity drop on throttle chop, fast angular response, and authentic Betaflight rate curves without floaty drift.
- Ghosts (Nemesis mode): racing a translucent recording of your personal best exposes slow corner entries and wide lines immediately.
- Takeaway for v2:
  - Keep Betaflight Actual Rates with per-class tuning and user overrides for rates and expo.
  - Add realistic propwash shudder on hard descents and crisp angular stopping when sticks center.
  - Record personal-best lap flight paths per map and drone class, stored compactly in localStorage, and render a live translucent ghost drone with time-synced interpolation.

## 2. Liftoff (Flight School and Content Depth)
- Why it works: breaks early flight into bite-sized skill milestones (hover control, Angle gate passing, full circuit, Acro transition) instead of a blocking tutorial wall.
- Content depth comes from pairing multiple drone classes with varied environments so pilots feel the jump from tame to snappy craft.
- Takeaway for v2:
  - Add a compact, non-blocking Flight School checklist with four persistent milestones: Hover 10s, 5 Gates in Angle, First Full Lap, First Lap in Acro.
  - Ship three distinct drone classes (Whoop, Toothpick, 5-Inch Freestyle) with genuine physics, camera uptilt, and prop audio differences.

## 3. DRL Simulator (Esports Gates and Sector Splits)
- Course structure: flow before difficulty. Gates act as directional vectors with a fast holeshot, technical mid-lap elements (ladders, split-S gaps, tight chicanes), and a fast return.
- Telemetry: checkpoint split times with live green/red delta against best lap tell the pilot exactly which section lost time.
- Takeaway for v2:
  - Build 8 to 10 directed checkpoints per map with clear entry sightlines, next-gate + preview-gate color coding, and floor/air guide cues.
  - Track per-checkpoint split times, lap counter, and real-time split delta (+/- seconds vs best lap) saved per map and drone class.

## 4. Uncrashed (Environment Art and Atmosphere)
- Visual polish: strong silhouette readability, scale-accurate architectural gaps, distinct lighting moods per map, and atmospheric distance fog for depth perception.
- Interior vs exterior contrast and dust/sky framing make low-poly geometry read as premium.
- Takeaway for v2:
  - Craft four distinct procedural worlds (Neon Bando, Gym Whoop Nationals, Moonlit Rooftops, Abandoned Factory), each with custom fog, procedural canvas textures, structural landmarks, and both a race course and a free-flight spawn.
  - Add additive sprite glows on gate corners and fixtures, dust motes indoors, volumetric-style light shafts in Factory, and a moonlit city skyline with subtle wind gusts on Rooftops.

## 5. FPV Freerider (Smooth 60 FPS on Weak Hardware)
- Performance rule: frame pacing and low input latency matter more than heavy shaders. Avoid bloom/postprocessing passes and trim draw calls.
- Physics lesson: tune drag and angular damping so quads carve corners cleanly rather than sliding forever.
- Takeaway for v2:
  - Zero postprocessing pipeline. Merge static map boxes by material and use InstancedMesh for repeating props to keep draw calls low.
  - Cap pixel ratio at 2, share procedural textures, and target steady 60 fps at 1440x900 on integrated Apple Silicon.

# v3 Research Notes (Controllers, Visual Polish, Ghost Sharing)

## 6. DJI FPV Remote Controller 2, 1, and 3 over USB on macOS
- **USB Enumeration**: The DJI FPV Remote Controller 2 enumerates over USB as a generic HID gamepad under Vendor ID `0x2ca3` (DJI Technology Co., Ltd.) and Product ID `0x1020` (Generic Desktop usage page `0x01`, usage `0x05` gamepad, alongside composite serial/diagnostic interfaces). It exposes 24 button bits and 16-bit signed axes (`X`, `Y`, `Z`, `Rx`, `Ry`, typically spanning `-1024..1024`).
- **Power-On & Cable Gotchas**:
  - A USB-C **data** cable is required; charge-only cables never enumerate HID.
  - If connected while powered off, macOS and the RC2 often fall into charge-only mode. Power the controller on after plugging in (or power on, close DJI Assistant 2 so it does not lock the HID interface, then plug in).
  - Out of the box, RC2/RC3 throttle sticks can ship spring-centered for Normal/Sport mode; pilots wanting true manual Acro loosen the rear tension screw (`F1`/`F2`) for a non-centering throttle.
- **Chrome `navigator.getGamepads()` Quirk (Chromium Issue #40237333)**:
  - Native macOS sims (Liftoff, VelociDrone, Uncrashed) and Firefox read RC2 axes accurately after calibration.
  - In Chromium browsers (Chrome/Edge), a documented HID descriptor normalization bug (`Issue #40237333`) misinterprets symmetric/signed logical axis ranges on the RC2, causing `navigator.getGamepads()` axes to pin at `-1.0`/`+1.0` or jitter near an edge.
- **RC1 and RC3 Coverage**:
  - DJI FPV RC1 and RC3 share Vendor ID `0x2ca3` (varying PIDs across revisions and firmware) and also present non-standard HID axis orders or logical ranges.
- **Wireless Reality**:
  - None of the DJI FPV Remote Controllers (RC1, RC2, RC3) expose Bluetooth HID or a wireless USB dongle for macOS simulators. Their wireless link is DJI's proprietary OcuSync/O3/O4 radio to goggles/aircraft only. **USB-C wired connection is the only supported route on macOS and in browsers.**
- **Takeaway for v3**:
  - Keep standard `navigator.getGamepads()` as the default zero-click path (works cleanly for DualSense, Firefox, and compliant HID pads).
  - Add a **Bind Sticks wizard** that auto-detects axis indices, polarity, and min/max bounds per device ID in `localStorage`, plus a DJI RC2 Mode 2 non-centering throttle preset and a live raw axis/button debug panel.
  - Add a Chrome/Edge **WebHID fallback** (`navigator.hid.requestDevice({ filters: [{ vendorId: 0x2ca3 }] })`) that parses `device.collections` input report descriptors directly (and handles two's-complement Int16 wrapping when descriptors misdeclare logical bounds), bypassing Chromium #40237333 and covering RC1/RC2/RC3 locally with zero network calls.

## 7. Premium Browser Game Visuals Within Three.js 60 FPS Limits
- **Draw-Call Discipline**: Draw calls dominate CPU/driver overhead on WebGL. Merging static level geometry by material and instancing repeated elements (all race gate frames, LED strips, chevrons, plaques via a single texture atlas) cuts 20-gate maps under 40 draw calls.
- **Zero-Bloom Neon & Atmosphere**:
  - Combine emissive trim materials with additive radial `THREE.Sprite` or vertex-colored `THREE.Points` halos (`AdditiveBlending`, `depthWrite: false`) instead of a heavy postprocessing bloom composer.
  - Fake volumetric god rays using open-ended additive gradient cones/shafts cost a single draw call per map.
  - Pack weather (rain streaks, quarry mist, dust motes, wind streaks) into single `THREE.Points` or `THREE.LineSegments` buffers updated in place with zero per-frame allocations.
- **Baked-Style Depth Tricks**: Paint subtle ambient occlusion borders, contact shadows, lane markings, and wet specular variation directly into procedural canvas textures, and pair one hemisphere light with one 1024px directional shadow light plus tuned distance fog.

## 8. Ghost and Replay Share Formats
- **Benchmark Sims**: VelociDrone streams compressed cloud ghosts and local JSON-over-WebSocket IMU feeds; Liftoff stores compact local recordings (position, orientation, inputs) that pilots share by copying files manually.
- **Takeaway for v3**:
  - Encode a recorded lap into a self-contained copy-paste share code (`WS3G1:` prefix + Base64URL payload with CRC checksum): tiny metadata header (`mapId`, `droneId`, `lapMs`, pilot tag) plus 12.5 Hz fixed-point Int16 positions (cm) and canonicalized Int16 `qx, qy, qz` quaternions (with `qw` reconstructed).
  - A 35-second lap encodes to ~4-6 KB of plain ASCII with zero external dependencies, instant offline export/import, and smooth lerp/slerp playback as a Friend Ghost alongside Personal Best.
  - For live 60-second Flight Replay playback, use a pre-allocated ring buffer of TypedArrays at 30 Hz (1800 slots) so recording produces zero GC pauses during 60 fps flight.
