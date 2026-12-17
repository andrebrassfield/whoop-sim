# Whoop Sim v5: freestyle scoring and the blackbox pass

## 1. Objective
Two features, both aimed at the loop freestyle players grind for. First, freestyle trick detection and scoring: named tricks recognized live from real flight telemetry, quality-scored, chained into combos with a multiplier, with a session score, per-map freestyle leaderboard, and Career Progression integration. Second, the telemetry blackbox OSD: a Betaflight-style stick trace and telemetry overlay during flight and synced to 60-second Replay playback. Still zero build, still offline, still 60 fps.

## 2. Paths
- Repo: the checkout this brief lives in, branch agent/agy/v5-trick-pass
- Commit all work on that branch. No remotes, no push, do not touch main.

## 3. Trick engine (the core of this pass)
- Detection runs on existing telemetry (attitude, angular rates, throttle, velocity) at the 120 Hz physics step, zero per-frame allocations, no scene changes.
- Recognize at minimum: power loop, split-S, Matty flip (backflip with yaw reversal so you exit facing your entry line), trippy flip, inverted yaw spin (trippy spin), juke (rapid roll reversal), and sustained inverted hang. The Flight School already detects power loop, split-S, and sustained acro line; unify on one maneuver detector, do not fork two systems.
- Quality scoring per trick: rotation completeness, smoothness, speed, and a risk bonus for proximity to structures. Show a per-trick score popup in the combo feed.
- Combo system: distinct tricks chained within a time window stack a multiplier; crashing or going idle resets it. A session score totals the best chain plus all tricks.
- Freestyle ties into Free Flight spawn (the freestyle pad) and every map: score is per (map, drone class), persisted in localStorage, shown in a Freestyle tab or section alongside the existing leaderboard, and rolled into Career Progression.
- Do not wipe or rename existing localStorage keys: settings, ghosts, courses, school, and career laps must survive the version bump.

## 4. Blackbox OSD
- Toggleable overlay (pick a free key, document it, no conflicts with R T C P O B L V F M B or 1): Betaflight-style dual stick trace (throttle/yaw and pitch/roll crosshairs with trails), gyro angular rates per axis with peak markers, simulated PID-style error readout, throttle bar, and the live combo feed with session score.
- Replay integration: the same overlay plays back synced to the 60-second scrub bar, showing the recorded stick inputs and rates at each frame.
- A short config row in Settings FX & Audio for OSD opacity or off/on plus the toggle key.

## 5. Version and docs
- Bump the version everywhere it is user-facing: title, state handle, settings key with auto-migration (v4 keys migrate cleanly), README (What Is New in v5 section, shortcuts line), and DESIGN.md (new modules and the freestyle/blackbox sections with observed perf numbers).

## 6. Constraints (hard)
- Zero build step, offline, no runtime network calls, repo under 30 MB, no paid assets, no em dashes in any text the owner reads.
- play.sh stays one command. DualSense, DJI RC2 wired via WebHID, Bind Sticks, keyboard mirror, Track Editor, and every v4 feature keep working. Do not change the editor or the share codecs (WS3G1, WS4C1 stay stable).
- Work only on this branch. No remotes. No credentials. No destructive shell commands.
- Performance: detection is math only; hold the v4 draw-call and triangle budgets on all 8 maps.

## 7. Verification (self-check before reporting)
- node --check every JS file; local server HTTP 200 on every route; headless render booting all 8 maps with the OSD on and off, and the editor still opening.
- Trick detection must be verified by injecting actual flight input through the input pipeline (scripted stick sequences in headless Chrome), reporting the detected trick names and scores observed, not just that functions exist. At minimum trigger a power loop, a Matty flip, and a juke in the sim.
- Replay: record at least 20 seconds of scripted flight, then assert the OSD playback follows the scrub position.
- UI path rule: verify every new user-facing surface by clicking the real HUD elements (OSD toggle, freestyle scoreboard, settings row) and report the observed DOM values. Test handles alone do not count as verification.
- Return format: files with byte sizes, launch one-liner, perf approach in two lines, verified list, honest not-verified list, one line on what you would build next pass.

## 8. Zero-history
This brief plus the existing repo are the entire context. v4 is committed on main, public, and live via GitHub Pages; do not break it.
