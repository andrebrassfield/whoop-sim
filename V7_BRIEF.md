# Whoop Sim v7: Multiplayer Lobby & Live Head-to-Head Racing

## 1. Objective

Add drop-in online multiplayer lobbies so two or more pilots (up to 8 per room) can fly alongside each other in Free Fly and run synchronized head-to-head races on any of the 8 maps or custom Track Editor courses, while keeping solo flight 100% offline with zero build step and zero draw-call or FPS regression.

## 2. Paths & Branch

- Working directory: `/Users/brassfieldventuresllc/Code/whoop-sim`, branch `agent/agy/v7-multiplayer`.
- Read first: `AGENTS.md`, `skills/browser-sim-stack/SKILL.md`, `skills/whoop-sim-pass/SKILL.md`.
- Write `V7_REPORT.md` at the repo root with all verification receipts.
- Commit on `agent/agy/v7-multiplayer` only. Do not touch `main`. Do not push. Do not add a remote. Do not run `wrangler deploy` without owner GO.

## 3. Architecture

- **Cloudflare Worker + Durable Object Relay (`relay/`)**: `WhoopRoom` Durable Object (SQLite-backed, WebSocket Hibernation API) routing `/room/:code` and `/health`, plus `relay/local_relay.mjs` (zero-dependency Node WebSocket relay implementing the identical protocol for offline LAN play and headless multi-client testing).
- **Zero-Build Native WebSocket Client (`src/net.js`)**: 32-byte binary pose frames at 20 Hz, clock-sync ping/pong, room/race JSON control messages, automatic reconnect, `?room=` and `?relay=` query parameter support.
- **Remote Pilots Renderer (`src/remote_pilots.js`)**: Per-peer drone class mesh with custom LED/canopy color, additive tail beacon, callsign/distance sprite (fading inside 1.2m), 100ms interpolation buffer with bounded extrapolation, non-colliding remote drones, remote crash debris FX, and clean GPU disposal on leave.
- **Lobby & Race HUD (`src/lobby_ui.js`)**: Modal opened via `U` (in flight) or `LOBBY` HUD/Pause button, Create/Join Room, Copy Invite Link, callsign + 6-color picker, host controls (Map, Official/Custom `WS4C1` Course, Weather, Mode, Laps, Class Rule), synced 3-2-1-GO countdown with throttle lock, live standings pill, and finish podium with Rematch.

## 4. Constraints (Hard)

- Zero build step, zero npm dependencies in the client, zero CDN calls at runtime.
- Solo flight remains 100% offline: zero WebSocket connections, zero fetch calls, and zero draw-call/triangle regression vs v6 (`47` draw calls, `3744` triangles on Fast-tier `neon-bando`).
- Keep `WebGLRenderer`, `THREE.AgXToneMapping` (exposure `1.08`), `THREE.PCFShadowMap`, Fast tier default, hidden flight HUD default (`I`), Blackbox OSD (`K`), no WebGPU, no EffectComposer, and no `backdrop-filter: blur` on anything visible during flight.
- Do not modify `vendor/`, `play.sh`, `serve.py`, `serve.bat`, `serve.ps1`, flight physics formulas/rates/thrust curves, map solid lists, gate positions, or share codecs (`WS3G1`, `WS4C1`).
- Settings migration: `whoop_sim_v7_settings` migrates cleanly from `whoop_sim_v6_settings` (preserving all v6 settings) and older `v5/v4/v3/v2` keys (applying Fast-once migration), leaving older keys intact.
- Zero em dashes (U+2014) in any text, code comment, UI string, or report.

## 5. Verification Requirements

- `node --check` on every new/changed `.js` and `.mjs` file.
- Em-dash scan across all new/changed files returning empty.
- HTTP 200 on `/`, `/src/main.js`, `/src/net.js`, `/src/remote_pilots.js`, `/src/lobby_ui.js`, `/vendor/three.module.js`, and `http://127.0.0.1:8787/health`.
- Solo Fast-tier headless Chrome check on `neon-bando`: 0 console/page errors, 0 network requests, `47` draw calls, `3744` triangles, `v6 -> v7` migration verified.
- Two-client headless Chrome multiplayer proof against `relay/local_relay.mjs`: Create Room + Join via `?room=CODE`, host map + custom `WS4C1` course sync, live 3D movement sync, 1-lap synced race countdown + gate standings + finish podium, and clean disconnect cleanup.
