# Whoop Sim v9 Report

Branch: `agent/agy/v9-combined-arms`

## What Was Built
1. **A-10 Warthog (`warthog`) & F-35B VTOL Jump Jet (`vtol`)**:
   - `warthog` (`src/config.js`, `src/world.js`, `src/audio.js`): `4.5x` twin-turbofan armored close-air-support aircraft (`maxHp: 140`), GAU-8 30mm rotary cannon (`gau8` BRRRRRRT synthesis), slow `16-64 m/s` canyon turn envelope, and twin Hydra 70 rocket salvoes.
   - `vtol` (`src/config.js`, `src/physics.js`, `src/world.js`): `4.3x` vectored-thrust jump jet (`flightModel: 'vtol'`) that smoothly transitions in mid-air (`KeyX` / `R3`) between Hover Mode and forward Jet Mode with an articulating rear exhaust nozzle and AIM-9X Sidewinders.
2. **Secondary Ordnance, IR Flares, & Avionics HUD**:
   - `src/weapons.js`: Pooled `ordnanceMesh` (`AIM-9M/9X` homing Sidewinders with `1.15s` lock cone and flare spoofing, `Hydra 70` splash rockets, `40mm Proximity Flak`), pooled `flareMesh` (3 recharging charges of 8 magnesium flares on `KeyE` / Middle-Click / `L3` / D-pad Left), and pooled `fxPuffMesh` for missile trails, low-HP hull smoke, and explosions. All 3 pooled meshes remain `visible = false` when idle.
   - `src/avionics.js` (`#combat-avionics-canvas`): Zero-draw-call 2D canvas overlay drawing predictive gun lead pippers, Sidewinder lock brackets, off-screen directional chevrons with altitude delta, top-right Tactical Air-Combat Radar, directional damage arcs, and missile/repair alerts.
3. **Glacier Fjord & Carrier Strike (`carrier-fjord`), Destructibles, & Repair Pads**:
   - `src/maps.js`, `src/geo.js`, `src/world.js`: `320x280x110m` open-air arctic sea & mountain fjord map (`CVN-78` Nimitz Carrier with painted angled flight deck + fly-through hangar bay, Escort Frigate, Offshore Oil Rig, twin glacier sea caves, `20` gates, `6` `pvpSpawns`, `Arctic Squall` alternate weather), plus shootable Fuel Silos/Radar Domes/SAM sites and live Touch-and-Go Repair/Rearm pads on `iron-mesa` and `carrier-fjord`.
4. **AI Squadron, 4 Combat Modes, 3s Killcam, & Quick-Swap Respawn**:
   - `src/ai_pilots.js`, `relay/src/worker.js`, `relay/local_relay.mjs`, `src/net.js`, `src/lobby_ui.js`, `src/main.js`: `0-6` smart obstacle-avoiding AI bots (`Rookie`, `Ace`, `Top Gun`) supporting offline Solo Skirmish and host-synced multiplayer across **Free-For-All**, **Team Dogfight (Blue vs Red)**, **Co-Op Wave Assault**, and **King of the Sky**, plus a 3s Killcam tracking your killer with instant `[2]`-`[6]` aircraft Quick-Swap before respawn.

## Verification Receipts
- **Syntax, JSONC, & Em-Dash Check (`node --check` + Python scan)**:
  - Passed `node --check` on all 21 JS/MJS modules (`src/*.js`, `relay/src/worker.js`, `relay/local_relay.mjs`), `relay/wrangler.jsonc` valid JSON, and zero `\u2014` em dashes across all modified/created files.
- **Headless Chrome Suite (`verify_v9.py`, SwiftShader WebGL, 1280x720, zero console/page errors)**:
  - All 20 HTTP static routes + `relay/local_relay.mjs` `/health` returned `200` (`version: 'v9'`).
  - **Solo Fast-Tier Baseline (`neon-bando`, `whoop`)**: `version: 'v9'`, `drawCalls: 47`, `triangles: 3744`, `geometries: 36`, `wsCount: 0` (0 WebSockets), `#combat-avionics-canvas` hidden, `whoop_sim_v8_settings -> whoop_sim_v9_settings` migration intact.
  - **Solo A-10 Warthog (`iron-mesa`)**: `maxHp: 140`, `GAU-8` cannon (`shots: 3`), `KeyQ` Hydra 70 salvo (`secAmmo: 5`), `KeyE` flares (`flares: 2`).
  - **Carrier Fjord & F-35B VTOL (`carrier-fjord`)**: `gatesCount: 20`, `drawCalls: 41`, `triangles: 5150`, Hover <-> Jet toggle (`KeyX`), CVN-78 radar destructible destroyed (`destructiblesAfter: 3`), CVN-78 deck repair pad healed hull (`45 -> 52.5+`).
  - **Solo AI Skirmish (`iron-mesa`)**: Spawned `3` active AI bots and stopped cleanly.
  - **2-Client Combined-Arms Battle (`carrier-fjord`, Room `N9RM`)**: Pilot A (`DRE`, `warthog`) vs Pilot B (`BUDDY`, `vtol`) + `2` AI bots synced to Guest B (`guestBotsSynced: 2`); Pilot A shot down Pilot B; Pilot B quick-swapped to `fighterjet` during Killcam and respawned at `100` HP.
