# Whoop Sim v2: the ambitious pass

## 1. Objective
Turn the v1 trainer into a genuinely impressive FPV and tinywhoop simulator: multiple real maps, drone classes, ghost-lap racing, tuned flight feel modeled on the best sims on the market, audio, settings, and visual polish. Still fully local, still playable in a browser tab on this MacBook tonight.

## 2. Required research first (use your browser)
Study the top FPV simulators on the market and steal their best ideas, adapted to our stack:
- Velocidrone: what makes its physics the community benchmark (rate handling, track editor, ghosts).
- Liftoff: its flight school progression and why its content depth works.
- DRL Simulator: esports gate design and season course structure.
- Uncrashed: what its environment art does that reads as premium.
- FPV Freerider: how it stays smooth on weak hardware.
Record findings in RESEARCH.md (max 80 lines, plain notes with the takeaways you will implement). No em dashes in any prose anywhere.

## 3. v2 scope (build all of it)

### Maps (four, selectable, each visually distinct)
1. Neon Bando: freestyle warehouse, graffiti-color gates, gaps, ramps, a central spine to carve.
2. Gym Whoop Nationals: basketball gym, bleachers, tight gate spacing, tiny whoop gaps, netting.
3. Moonlit Rooftops: night rooftop circuit between AC units and antennae, city glow in the distance, wind-flavored feel.
4. Abandoned Factory: catwalks, pipes, conveyor tunnels, dusty light shafts, indoor-outdoor flow.
Each map ships one primary race course plus a free-flight spawn. Courses have 8 or more checkpoints with direction checking and split times.

### Drones (three classes, selectable, each with real tuning)
- Whoop: hover near 55 percent, gentle rates, default for learning.
- Toothpick: mid thrust-to-weight, snappier rates.
- Five-inch freestyle: high thrust-to-weight, aggressive acro rates, more camera uptilt.
Each class carries its own rate profile, expo, drag, camera tilt, and prop audio character.

### Racing and progression
- Ghost lap: record the best lap's flight path per map and drone, race a translucent ghost of it.
- Split times per checkpoint, lap counter, best lap per map and drone persisted in localStorage.
- Simple flight school: a short list of challenges (hover 10 seconds, fly through 5 gates in Angle, first full lap, first lap in Acro) that check off and persist. Liftoff's lesson, not a tutorial wall.

### Audio
- Motor hum with pitch and volume tied to throttle, per class character. Wind noise tied to speed. Keep it subtle, default on, mute on M.

### Visual polish (no heavy postprocessing)
- Fog per map, emissive neon gates, cheap sprite glow on lights and gate edges, better floor and wall materials, dust or night sky per map. Target 60 fps on integrated Apple Silicon at 1440x900; keep draw calls low, merge static geometry where cheap.

### Settings (in-game panel, controller and keyboard navigable)
- Rates, expo, camera FOV and tilt, deadzone, invert yaw and pitch, drone select, map select, audio volume. All persisted in localStorage. Defaults stay v1's proven values.

### Keep from v1 unchanged
Mode 2 controller map (left stick throttle plus yaw, right stick pitch plus roll), Angle default with Acro toggle, keyboard mirror, pause, FPV/chase/orbit cameras, reset and restart buttons, the HUD, the connection chip, play.sh launcher.

## 4. Constraints (hard)
- Everything stays in this repo. three.js stays vendored and offline; the game runs with internet off; no npm build step; no native app; no credentials; no network calls at runtime.
- Repo stays under 30 MB. No paid assets. All geometry and materials procedural or hand-authored.
- No em dashes in any text the owner reads (UI, README, RESEARCH.md, DESIGN.md).
- Do not break play.sh. A player who runs play.sh tonight gets v2.

## 5. Return format
Plain list: every new or changed file with byte size, the launch one-liner, the perf approach in two lines, what you self-verified from the shell (node --check, route checks, a headless render if you can manage one), and the honest not-verified list for a human with a controller. Do not claim it feels good; state what you measured.

## 6. Zero-history
This brief plus the existing repo are the entire context. v1 works and is committed; build v2 on top of it without breaking it.
