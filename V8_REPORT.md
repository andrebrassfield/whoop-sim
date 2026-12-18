# Whoop Sim v8 Report

Branch: `agent/agy/v8-air-combat`

## What Was Built
1. **UH-60 Black Hawk (`blackhawk`)**: `4.0x` scale stealth combat helicopter preserving the Mode 2 FPV quad flight feel (`flightModel: 'quad'`), 4-blade main rotor plus X-axis tail rotor (`spinAxis: 'x'`), ESSS weapon stubs, twin miniguns (`80 ms` cadence, `18` dmg), `MINIGUN` HUD label, and rotor blade-slap synthesis.
2. **F-22 Raptor FPV Jet (`fighterjet`)**: `4.4x` swept delta-wing jet with forward-thrust aerodynamic flight (`flightModel: 'jet'`, airborne spawn at `34.1 m/s`, wing lift, keel stabilization, Acro maneuvers), animated additive afterburner cone, 20mm Vulcan cannon (`67 ms` cadence, `16` dmg, `145 m/s` muzzle velocity), `.jet-hud` reticle with live `SPD` / `ALT` / `AB` telemetry (`#combat-jet-telemetry`), `VULCAN` HUD label, and turbine audio.
3. **Iron Mesa Valley (`iron-mesa`) Dedicated PvP Arena**: `280x240x96m` open-ceiling desert airbase and mountain canyon map (`floorStyle: 'desertAirfield'`, distant mountain rim mesh, North and South fly-through hangars, ATC radar tower, fuel tank farm and pipe bridge, tarmac blast revetments, West twin mesas with a fly-through sandstone arch, East ridge with concrete viaduct bridge, North Peak radio spire, South canyon outpost, 2 spinning wind turbines, 4 canyon hawks, 6 dispersed `pvpSpawns`, and 20 wide `6.2x5.0m` race gates).
4. **Mixed-Aircraft Dogfight & Lobby Controls**: Quick-switch Combat Aircraft buttons (`WW2 Gunship`, `Black Hawk`, `Fighter Jet`), host Combat Loadout selector (`open`, `gunship`, `blackhawk`, `fighterjet`), one-click **Iron Mesa Dogfight** button, per-aircraft weapon stats & instanced tracer colors in `WeaponSystem`, `pvpSpawns` dispersal + `getDogfightSpawn`, and live per-pilot aircraft tags in Dogfight standings.

## Verification Receipts
- **Syntax, JSONC, & Em-Dash Check (`node --check` + Python scan)**:
  - Passed `node --check` across all 16 modified JS/MJS files (`src/config.js`, `src/settings.js`, `src/settings_ui.js`, `src/camera.js`, `src/physics.js`, `src/geo.js`, `src/world.js`, `src/audio.js`, `src/maps.js`, `src/net.js`, `src/weapons.js`, `src/remote_pilots.js`, `src/lobby_ui.js`, `src/main.js`, `relay/src/worker.js`, `relay/local_relay.mjs`).
  - `relay/wrangler.jsonc` parsed cleanly; zero `\u2014` em dashes across all 20 modified/doc files.
- **Headless Chrome Suite (`verify_v8.py`, SwiftShader WebGL, 1280x720, zero console/page errors)**:
  - Static HTTP routes (`17` paths) + `relay/local_relay.mjs` `/health` returned `200` (`{"ok":true,"service":"whoop-sim-relay-local","version":"v7"}`).
  - **Solo Fast-Tier Baseline (`neon-bando`, `whoop`)**: `version: 'v8'`, `drawCalls: 47`, `triangles: 3744`, `geometries: 36`, `wsCount: 0` (0 WebSockets), `whoop_sim_v7_settings -> whoop_sim_v8_settings` migration intact.
  - **Iron Mesa Valley (`iron-mesa`, Fast-tier)**: `worldMapId: 'iron-mesa'`, `gatesCount: 20`, `drawCalls: 41`, `triangles: 5026`, `geometries: 33`, `moversCount: 7`.
  - **Black Hawk (`blackhawk`, Solo)**: `flightModel: 'quad'`, `MINIGUN` label, `shotsFired: 3`.
  - **Fighter Jet (`fighterjet`, Solo)**: `flightModel: 'jet'`, `VULCAN` label, `.jet-hud` + `#combat-jet-telemetry` active, airborne `spawnSpeedMs: 34.1`, throttle climb/accel to `60 m/s` (`AB` active), `shotsDelta: 3`.
  - **2-Client Mixed-Aircraft Dogfight (`iron-mesa`, Room `JKUH`)**: Pilot A (`DRE`, `fighterjet`) vs Pilot B (`BUDDY`, `blackhawk`); asymmetric aircraft + live `#mp-standings-list` tags (`FIGHTER JET` / `BLACK HAWK`) verified on both clients; Pilot A shot down Pilot B (`DRE` 1K/0D, `BUDDY` 0K/1D, `hp: 0`, `alive: false`); Pilot B respawned (`hp: 100`, `alive: true`).
