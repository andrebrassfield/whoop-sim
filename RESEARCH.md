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
