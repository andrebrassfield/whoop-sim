---
name: whoop-sim-pass
description: Change Whoop Sim on a branch. Verify, do not push.
version: 0.1.0
author: Andre Brassfield, Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [whoop-sim, fpv, branch, verification]
    related_skills: [browser-sim-stack]
---

# Whoop Sim pass

How to change this repo without breaking the public v5 build or the share codecs.

## When to Use

- Any edit under this repo: flight, HUD, maps, settings, audio, docs.
- Don't use for: choosing a renderer or an effects library. Load `skills/browser-sim-stack/SKILL.md` first.

## Procedure

1. Work on the branch you were given. Do not checkout `main`. Do not push. Do not open a PR. Do not create a remote.
2. Read `skills/browser-sim-stack/SKILL.md` before a rendering or effects change.
3. Keep the zero-build layout. `index.html` import map, `src/*.js`, `vendor/`. No bundler, no npm install, no runtime network.
4. Do not change share codecs (`WS3G1`, `WS4C1`), ghost binary layout, or existing localStorage keys except to add a new version key that migrates the old one.
5. Settings migration: read the previous key, write the new key, leave the old key in place. New fast-tier defaults override saved wind and HUD visibility once.
6. No em dash (U+2014) in any file a person reads: README, briefs, HUD strings, skill text.
7. Flight keys already taken in the air: W A S D, Q E, R T C P O B L V F M G K, Tab, Space, digits used by the editor. Photo mode uses H to toggle its own HUD. Do not rebind those. Instrument panel toggle is `I` (`KeyI`).
8. Menus stay reachable with the flight HUD hidden: O settings, B editor, V replay, F photo, G school (school card shows only when the flight HUD is visible), K blackbox OSD (independent of the chip bar).

## What not to touch

- Drone rate numbers, thrust curves, and collision unless the brief names them.
- Map solid lists and gate positions.
- `play.sh`, `serve.py`, `serve.bat`, `serve.ps1` behavior. A Windows player still double-clicks `serve.bat`.
- Vendor Three.js files. They are already r187.

## Verification

Done means all of these ran, with the command and the observed result written into `V6_REPORT.md`:

- `node --check` on every changed `.js` file. Paste the file list.
- HTTP 200 for `/`, `/src/main.js`, and `/vendor/three.module.js` from `python3 serve.py` on 127.0.0.1.
- A headless or browser load of neon-bando in fast tier. Record: `#hud` hidden, `scene.fog` null, no dust or wind-streak object in the map group, `getPixelRatio()` is 1, shadow map disabled, tone mapping is AgX.
- Press the settings key path (call the same handler the O key uses, or click the control if the HUD is shown) and confirm the Graphics tier row reads Fast, then switch it to Full and confirm fog is allowed to exist again.
- `git status` shows only this branch. `git log main..HEAD` is the commit list. No remote was added.

## Pitfalls

- Do not launch this repo with `agy --agent flight-dev` for a code pass. That agent file is the written role. The CLI agent mode drops file edit and shell, so the run only reads the brief. Call the default coder and point it at the two skill files.
- `file://` loads fail the import map. Always use the local server.
- Hiding `#hud` with `display:none` is correct. Removing the nodes breaks the settings buttons that live inside it when the player turns the panel back on.
- `KeyH` is editor pitch-down and photo HUD. It is not the flight instrument toggle.
- A green `node --check` does not prove the page booted. The browser load is the proof.
