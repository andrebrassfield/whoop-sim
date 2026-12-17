# Whoop Sim v6: fast flight

## 1. Objective

Make the sim smoother on Windows and weak GPUs by getting the panel and the weather effects out of the flight view. Default a Fast graphics tier. Keep Full as an opt-in. For the owner, on the existing public sim.

## 2. Paths

- Working directory: this checkout, branch `agent/agy/v6-fast`.
- Read first: `skills/browser-sim-stack/SKILL.md`, `skills/whoop-sim-pass/SKILL.md`, `AGENTS.md`.
- Do not edit those three skill/agent files unless a path in them is wrong.
- Write `V6_REPORT.md` at the repo root with the verification receipts.
- Commit on this branch only. Do not touch `main`. Do not push. Do not add a remote.

## 3. Constraints

- This packet plus the files in this checkout are the whole context. Do not assume a prior chat.
- Zero build, offline, no CDN, no new dependencies, do not edit `vendor/`.
- Already on Three r187. Keep `WebGLRenderer`. Switch tone mapping from ACES to `AgXToneMapping`. Exposure stays 1.08 unless a boot screenshot is clearly blown out, in which case use 1.0 and say so.
- Do not add WebGPU, EffectComposer, bloom, or SSAO.
- Do not change physics formulas, rate numbers, map solids, gate positions, share codecs (`WS3G1`, `WS4C1`), or ghost layout.
- Leave `play.sh`, `serve.py`, `serve.bat`, `serve.ps1` behavior alone.
- No em dash (U+2014) in any text.
- No git push, no `gh`, no Pages deploy, no credentials, no reads under `~/.ssh`.

## 4. Fast tier (build this)

New setting `graphicsTier`: `'fast'` or `'full'`. Default `'fast'`.

Settings key `whoop_sim_v6_settings`. On load, migrate v5 (then v4, v3, v2) the same way v5 migrated older keys. Write v6. Leave older keys in place.

Migration rule: even if the saved blob has `windEnabled: true` or no tier, the migrated v6 value is `graphicsTier: 'fast'` and `showFlightHud: false` and `blackboxOsdEnabled: false`. Fast wins once. After that, the player's own v6 edits stick.

`showFlightHud` boolean, default false. Key `I` (`KeyI`) toggles it in flight, when not in the editor and not in photo mode. Do not bind `H`. `H` is already photo HUD and editor pitch.

When `showFlightHud` is false:

- `#hud` is hidden (chips, timers, school card, freestyle feed, the whole panel).
- Do not delete the nodes. `I` brings them back.
- Blackbox OSD stays independently toggleable with `K`, but its default is off, so a fresh load shows neither panel.
- FPV reticle stays.
- O, B, V, F still open settings, editor, replay, and photo. Those overlays are not the flight HUD.

When `graphicsTier` is `'fast'`:

- `scene.fog = null` on every map, including alternate weather.
- Do not create dust, rain, snow, mist, or wind-streak objects. Skip their per-frame updates.
- Physics wind off, ignoring `windEnabled`.
- No lightning flashes.
- Hide the FPV static-noise canvas.
- `setPixelRatio(1)`. Antialias off (pass `antialias: false` only if you can do it without recreating the renderer after the first frame; if the renderer already exists, cap pixel ratio and shadows and document that antialias stays on until reload, then recreate is not required).
- `shadowMap.enabled = false`.

When the player sets `graphicsTier` to `'full'` in settings:

- Restore today's fog, particle fields, and wind-streaks.
- Physics wind follows `windEnabled` again.
- Pixel ratio `Math.min(devicePixelRatio || 1, 1.5)`.
- Shadows on, `PCFShadowMap`, same map size as now.
- Static-noise canvas returns.
- Flight HUD still follows `showFlightHud`. Full does not force the panel on.

Settings UI, Flight tab, directly under Outdoor Weather: a choice row "Graphics" with Fast and Full. Description, one sentence: Fast drops fog, wind, and weather effects and caps resolution for weak GPUs. Wind & Gusts stays in the list. Its description notes that gusts apply only on Full.

Reload the current map when the tier or weather changes so fog and particles match. Use the existing weather reload path. Do not invent a second loader.

User-facing version strings that say v5 become v6: document title, README "What is new" (short, lead with the fast tier), DESIGN.md only if it states the renderer tone mapping or the HUD default. Do not rewrite DESIGN.md.

## 5. Return format

`V6_REPORT.md` plus a commit. The report has:

- Files changed, each with byte size.
- Commands you ran and the output that matters (node --check, HTTP status, the fast-tier observations).
- Observed: pixel ratio, fog null or not, shadow map on or off, tone mapping name, `#hud` hidden or not.
- What you could not verify.

## 6. Zero-history

Do not push. The public Pages site stays on v5 until the owner ships this branch.
