# Whoop Sim v7.1: WW2 Gunship Dogfight Verification Report

Branch: `agent/agy/v7-dogfight` (not pushed; `main` untouched at `e541352`; Worker deploy held for owner GO).

## Summary

Added an oversized **WW2 Gunship Quad** (`gunship`, `3.6x` visual scale, `3.4 kg` armored coaxial X8 warbird with twin nose-mounted perforated-shroud WW2 machine guns and ammo drums) plus **Dogfight** multiplayer mode (`Space` / Left Click / Gamepad `R2` to fire 600 RPM amber tracers, barrel heat/overheat, illuminated WW2 reflector sight, 100 HP / 20 dmg per hit, 3s respawn, first to 10 kills wins) while preserving the exact solo Fast-tier `neon-bando` baseline (`47` draw calls, `3744` triangles).

## Files Changed and Added

| File | Bytes | Summary |
| --- | ---: | --- |
| `src/config.js` | 14640 | Added `gunship` drone class (`3.6x` scale, `22 deg` uptilt) and updated `DRONE_CLASS_ORDER` |
| `src/settings_ui.js` | 60141 | Added `gunship: 'WW2'` pip label in Progress matrix |
| `src/world.js` | 69674 | Added olive-drab armored `gunship` mesh with twin nose-mounted WW2 machine guns, perforated cooling shrouds, flash hiders, and brass-belted ammo drums |
| `src/input.js` | 35438 | Added `Space` / Left Click (`#sim-canvas`) / Gamepad `R2` fire input (`state.fire`) |
| `src/audio.js` | 22269 | Added procedural `playWw2Gunshot` (local + distance-attenuated remote), `playHitMarker`, `playDamageImpact`, and `playOverheatHiss` |
| `src/net.js` | 14580 | Encoded `isFiring` in binary pose packet `flags` bit 3 (`0x08`); added `dogfight_start`, `dogfight_hit`, `dogfight_respawn`, and `onDogfightEvent` |
| `relay/src/worker.js` | 18623 | Added `'gunship'`, `mode: 'dogfight'`, `dogfight_start`, `dogfight_hit`, `dogfight_respawn`, kill/victory tracking in `WhoopRoom` Durable Object |
| `relay/local_relay.mjs` | 19211 | Mirrored full Dogfight protocol in local Node RFC 6455 relay |
| `src/remote_pilots.js` | 11748 | Exposed remote `isFiring`, world pose, and `getCombatTargets()` |
| `src/weapons.js` | 10784 | New `WeaponSystem` with 96-slot `InstancedMesh` WW2 tracers (hidden when 0 bullets), 2 muzzle flash sprites, barrel heat/overheat, AABB collider sparks, and segment-sphere target hit detection |
| `src/lobby_ui.js` | 25116 | Added `Dogfight (WW2 MG)` option, `Start Dogfight` button, live `Kills / Deaths` standings pill, and `Dogfight Victory` podium/rematch |
| `src/main.js` | 64589 | Wired `WeaponSystem`, `mpDogfight` state, hitmarkers, damage flash, 3s respawn, `#ww2-reticle` / `#combat-hud`, and `weapons` / `dogfight` inspection state |
| `index.html` | 24951 | Added `#ww2-reticle`, `#combat-hud`, `#mp-damage-flash`, `#mp-respawn-banner`, `Start Dogfight`, and fire control legend |
| `src/styles.css` | 39494 | Styled WW2 reflector sight, combat HP/heat bars, damage flash, and respawn banner (zero `backdrop-filter: blur`) |
| `README.md` | 18587 | Documented WW2 Gunship Quad and Dogfight mode controls |

## Commands Run and Observed Outputs

### 1. Syntax & Em-Dash Checks

- `node --check` exited `0` on all 12 JS/MJS files (`relay/src/worker.js`, `relay/local_relay.mjs`, `src/config.js`, `src/settings_ui.js`, `src/world.js`, `src/input.js`, `src/audio.js`, `src/net.js`, `src/remote_pilots.js`, `src/weapons.js`, `src/lobby_ui.js`, `src/main.js`).
- Em-dash (`\u2014`) scan across all 16 modified/added files (including `V7_DOGFIGHT_REPORT.md`) returned `EM_DASH_FILES: []`.

### 2. Headless Chrome Verification (`verify_dogfight.py`)

Ran `/opt/homebrew/opt/python@3.14/bin/python3.14 .../scratch/verify_dogfight.py` against `serve.py` (`4189`) and `relay/local_relay.mjs` (`8789`):

- **Solo Fast-tier regression (`neon-bando`, default `whoop`)**:
  - `drawCalls: 47`, `triangles: 3744`, `wsCount: 0`, `errors: 0`
- **Solo WW2 Gunship Fire (`setDrone('gunship')` + `Space`)**:
  - `#ww2-reticle` visible (`hidden: false`), `#combat-hud` visible (`hidden: false`)
  - After holding `Space`: `shotsFired: 3`, `heat: 17`, `overheated: false`, `activeBullets: 3`, `errors: 0`
- **Two-Client Dogfight Proof (`roomCode: "ZXQ9"`)**:
  - Pilot A (`DRE`) created room, Pilot B (`BUDDY`) joined via `?room=ZXQ9&relay=ws://127.0.0.1:8789` (`peerCount: 2`)
  - Pilot A clicked `#btn-lobby-start-dogfight`: both clients auto-equipped `gunship` and entered `dogfight.active: true`
  - Pilot A fired `Space` at Pilot B in open West Bay airspace (`x = -12.0`): Pilot B took lethal damage (`hp: 0`, `alive: false`, `respawnTimer: 2.9`, `#mp-respawn-banner` visible), standings updated to `P1 DRE | 1K / 0D | P2 BUDDY | 0K / 1D`
  - Pilot B respawned cleanly after 3s (`alive: true`, `hp: 100`)
  - `errorsA: 0`, `errorsB: 0`

## What Could Not Be Verified

- Live Cloudflare Workers edge deployment with the updated Dogfight relay (`wrangler deploy` held for owner GO).
- Real human dual-pilot dogfight feel with DualSense / DJI WebHID controllers and live Web Audio gunshot output.
