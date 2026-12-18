# Whoop Sim v7 Verification Report

Branch: `agent/agy/v7-multiplayer` (not pushed; `main` untouched; no remote added; `wrangler deploy` held for owner GO).

## Summary

Implemented drop-in online multiplayer lobbies and synchronized head-to-head racing for Whoop Sim v7 while keeping solo flight 100% offline with zero build step and zero draw-call or triangle regression vs v6. Includes both the Cloudflare Workers SQLite-backed Durable Object WebSocket relay (`relay/src/worker.js` using the WebSocket Hibernation API) and a zero-dependency local Node RFC 6455 relay (`relay/local_relay.mjs`) implementing the identical protocol.

## Files Changed and Added

| File | Bytes | Summary |
| --- | ---: | --- |
| `V7_BRIEF.md` | 3854 | v7 architecture, constraints, and verification brief |
| `relay/wrangler.jsonc` | 386 | Cloudflare Worker + `WhoopRoom` Durable Object SQLite migration config |
| `relay/src/worker.js` | 13548 | `WhoopRoom` Durable Object with WebSocket Hibernation API, 32-byte binary pose relay, clock-sync ping/pong, room/race state machine |
| `relay/local_relay.mjs` | 14606 | Zero-dependency Node local/LAN RFC 6455 WebSocket relay implementing the identical room and binary pose protocol |
| `src/net.js` | 13558 | Native WebSocket client (`MultiplayerClient`), 32-byte binary pose packer/unpacker at 20 Hz, RTT/clock sync, reconnect, `?room=`/`?relay=` invite helpers |
| `src/remote_pilots.js` | 11053 | Per-peer drone class meshes with custom accent color, additive tail beacon, distance-fading callsign sprite, 100ms interpolation ring buffer, clean GPU disposal |
| `src/lobby_ui.js` | 21249 | Lobby modal (`U`), Create/Join Room, Invite Link copy, host Map/Course (`WS4C1`)/Weather/Mode/Laps/Class Rule controls, countdown, standings pill, finish podium |
| `src/config.js` | 12998 | Added `PILOT_COLORS`, `DEFAULT_RELAY_URL`, and `pilotCallsign` / `pilotColor` / `relayUrl` defaults |
| `src/settings.js` | 10007 | Storage key `whoop_sim_v7_settings`, clean migration from `whoop_sim_v6_settings` (and v5/v4/v3/v2) leaving legacy keys intact |
| `src/world.js` | 66145 | Exported `buildDroneMesh` (with optional custom accent hex) and `disposeObjectTree`; added `remotePilotsRoot` scene group |
| `src/audio.js` | 19451 | Added `playCountdownBeep` and lightweight single-peer proximity rotor hum within 8m |
| `src/input.js` | 34422 | Bound `KeyU` (`toggleLobby`) in flight and menu contexts without altering Track Editor `KeyU`, added `setThrottleLocked` for race countdown |
| `src/main.js` | 55811 | Wired `net`, `remotePilots`, `lobbyUI`, staggered launch slots, host initial-room snapshot sync, transient `WS4C1` course sync, race lifecycle, remote crash/trick events, `version: 'v7'` `__WHOOP_SIM_STATE` |
| `index.html` | 23371 | Title `Whoop Sim v7`, `#hud-lobby-btn`, Pause `Multiplayer` entry, `#lobby-overlay`, `#mp-countdown`, `#mp-standings`, `#mp-trick-toast`, `#mp-podium` |
| `src/styles.css` | 36534 | Dark aviation styling for Lobby modal and in-flight multiplayer overlays (zero `backdrop-filter: blur` on in-flight elements) |
| `README.md` | 18009 | Bumped title to `Whoop Sim v7`, added "What Is New in v7" section and `U` shortcut |
| `DESIGN.md` | 18406 | Updated version header, `whoop_sim_v7_settings` note, and v7 module layout entries |

## Commands Run and Observed Outputs

### 1. JavaScript Syntax Check (`node --check`) & Wrangler Config Check

Checked all 11 new/modified `.js` and `.mjs` files (`relay/src/worker.js`, `relay/local_relay.mjs`, `src/config.js`, `src/settings.js`, `src/world.js`, `src/audio.js`, `src/input.js`, `src/net.js`, `src/remote_pilots.js`, `src/lobby_ui.js`, `src/main.js`): all exited `0`.
Validated `relay/wrangler.jsonc` as JSON (`WRANGLER_JSON_OK whoop-sim-relay`).

### 2. Em-Dash Scan (`U+2014`)

Scanned all 18 new/modified files (including `V7_REPORT.md`): `EM_DASH_FILES: []`.

### 3. Local HTTP + Relay Health Checks

Started `python3 serve.py 4187 --bind 127.0.0.1` and `node relay/local_relay.mjs 8787 127.0.0.1`:

| Route | HTTP Status | Cache-Control | Bytes |
| --- | ---: | --- | ---: |
| `http://127.0.0.1:4187/` | 200 | `no-store` | 23371 |
| `http://127.0.0.1:4187/src/main.js` | 200 | `no-store` | 55811 |
| `http://127.0.0.1:4187/src/net.js` | 200 | `no-store` | 13558 |
| `http://127.0.0.1:4187/src/remote_pilots.js` | 200 | `no-store` | 11053 |
| `http://127.0.0.1:4187/src/lobby_ui.js` | 200 | `no-store` | 21249 |
| `http://127.0.0.1:4187/vendor/three.module.js` | 200 | `no-store` | 658900 |
| `http://127.0.0.1:8787/health` | 200 | `""` | 60 |

### 4. Headless Chrome Browser Verification (1280x720, SwiftShader WebGL)

Ran `/opt/homebrew/opt/python@3.14/bin/python3.14 .../scratch/verify_v7.py` using `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`:

- **Solo Fast-Tier Regression (`neon-bando`)**:
  - `version: "v7"`, `graphicsTier: "fast"`, `fogIsNull: true`, `pixelRatio: 1`, `hudHidden: true`
  - `drawCalls: 47`, `triangles: 3744` (exact parity with v6 baseline)
  - `wsCount: 0`, `externalReqCount: 0`, `errors: 0`
- **Settings Migration (`whoop_sim_v6_settings` -> `whoop_sim_v7_settings`)**:
  - Seeded v6 settings (`mapId: "gym-whoop"`, `graphicsTier: "full"`, `showFlightHud: true`, `blackboxOsdEnabled: true`, `audioVolume: 0.35`)
  - Verified `whoop_sim_v6_settings` stayed intact and `whoop_sim_v7_settings` preserved all v6 settings (`fogIsNull: false`)
- **Two-Client Multiplayer Proof (`roomCode: "QEP8"`, `ws://127.0.0.1:8787`)**:
  - Pilot A (`DRE`) created room `QEP8`; Pilot B (`BUDDY`) opened `?room=QEP8&relay=ws://127.0.0.1:8787` with `#lobby-join-code` prefilled to `QEP8` and joined (`peerCount: 2`, `isHost: true / false`, `rttMs: 4 / 2`)
  - Pilot A saved 4-gate custom course `MP Sprint` on `gym-whoop` and selected it in Lobby Host controls; Pilot B synced automatically to `gym-whoop` (`gatesCount: 4`, `MP Sprint`) via `WS4C1` relay state
  - Pilot A flew with scripted keyboard throttle + pitch; Pilot B rendered Pilot A's remote mesh moving in 3D (`remoteFlightPosOnB: [-20, 5.73, 0]`, `visible: true`)
  - Pilot A started a 1-lap race: both entered `countdown` with `#mp-countdown` visible and throttle locked, transitioned to `racing` with `#mp-standings` visible, passed all 4 gates, and displayed `#mp-podium` (`P1 DRE (WHOOP) | 00:00.27 (Best 00:00.17) | P2 BUDDY (WHOOP) | 00:00.72 (Best 00:00.02)`)
  - Pilot B left room (`#btn-lobby-leave`), closed Lobby, and switched back to `neon-bando` in FPV: `remotePilots: []`, `drawCalls: 47`, `triangles: 3744`, `errorsA: 0`, `errorsB: 0`

## What Could Not Be Verified

- Live Cloudflare Workers edge deployment (`wrangler deploy` held for owner GO) and cross-ISP WAN latency / Durable Object hibernation wake behavior in production.
- Real physical DualSense / DJI WebHID dual-pilot flight and live Web Audio output on separate macOS / Windows machines.
