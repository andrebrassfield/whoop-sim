# Whoop Sim v6 Verification Report

Branch: `agent/agy/v6-fast` (not pushed; `main` untouched; no remote added).

## Summary

Implemented the v6 Fast graphics tier default, clean flight view (`#hud` and Blackbox OSD hidden by default, toggled with `I` and `K`), `THREE.AgXToneMapping` at exposure `1.08`, Settings UI Graphics selector under Outdoor Weather using the existing weather reload path, and `whoop_sim_v6_settings` migration from v5/v4/v3/v2.

## Files Changed

| File | Bytes | Summary |
| --- | ---: | --- |
| `index.html` | 16537 | Title `Whoop Sim v6`, initial `hidden` on `#hud` and `#fpv-static-canvas`, `OSD OFF` initial label, `HUD: I` hint/pause legend |
| `src/config.js` | 12729 | Added `graphicsTier: 'fast'`, `showFlightHud: false`, changed `blackboxOsdEnabled: false` in `DEFAULT_SETTINGS` |
| `src/settings.js` | 8955 | Storage key `whoop_sim_v6_settings`, migrates v5/v4/v3/v2 leaving older keys intact, forces Fast/hidden-HUD defaults once on migration while keeping subsequent v6 edits |
| `src/world.js` | 65946 | Gated `scene.fog`, `dirLight.castShadow`, `lightningActive`, dust, rain, snow, mist, and wind-streak creation and per-frame updates on `graphicsTier === 'full'` |
| `src/physics.js` | 28645 | Gated wind gust application on `graphicsTier === 'full' && windEnabled` without changing physics formulas or rate numbers |
| `src/input.js` | 34022 | Bound `KeyI` (`toggleFlightHud`) in flight only (not editor, photo mode, or menus); left `KeyH` bound only to photo HUD and editor pitch |
| `src/hud.js` | 26066 | Hid `#hud` when `showFlightHud` is false without deleting nodes, kept `#fpv-reticle` visible, hid `#fpv-static-canvas` and skipped noise drawing on Fast tier |
| `src/settings_ui.js` | 60123 | Added Flight tab `Graphics` choice row (`Fast` / `Full`) directly under `Outdoor Weather` and updated `Wind & Gusts` description to note gusts apply only on Full graphics |
| `src/main.js` | 40159 | Instantiated `SettingsManager` before `WebGLRenderer` (`antialias: !initialFastTier`), switched to `THREE.AgXToneMapping` (exposure `1.08`), capped pixel ratio (`1` Fast, `min(dpr, 1.5)` Full), gated `shadowMap.enabled`, wired `graphicsTier` reload through `applyWeatherImmediate` / `loadMapSync`, wired `KeyI` toggle, updated `__WHOOP_SIM_STATE` to `v6` |
| `src/styles.css` | 30426 | Added explicit `#fpv-static-canvas[hidden] { display: none; }` rule and v6 header comment |
| `README.md` | 16273 | Bumped title to `Whoop Sim v6`, added short "What Is New in v6" section leading with Fast tier, documented `I` shortcut |
| `DESIGN.md` | 17220 | Updated version header, settings key note, and renderer tone mapping / Fast-Full HUD and resolution defaults without rewriting the rest of the doc |

Note on WebGL antialias: `antialias` is passed as `false` at `WebGLRenderer` creation when booting on Fast tier (`true` when booting on Full tier). Toggling Fast/Full mid-session updates pixel ratio, shadow map, fog, weather particles, wind, and the static-noise canvas immediately via the weather reload path; the WebGL context antialias attribute updates on the next page reload rather than recreating the renderer mid-session.

## Commands Run and Outputs

### 1. JavaScript Syntax Check (`node --check`)

Command:
```sh
node --check src/config.js && node --check src/settings.js && node --check src/world.js && node --check src/physics.js && node --check src/input.js && node --check src/hud.js && node --check src/settings_ui.js && node --check src/main.js && echo "ALL_NODE_CHECKS_OK"
```

Files checked:
- `src/config.js`
- `src/settings.js`
- `src/world.js`
- `src/physics.js`
- `src/input.js`
- `src/hud.js`
- `src/settings_ui.js`
- `src/main.js`

Output:
```text
ALL_NODE_CHECKS_OK
```

### 2. Em-Dash Scan (U+2014)

Command:
```sh
python3 -c '... scan all modified files for \u2014 ...'
```

Output:
```text
EM_DASH_FILES: []
```

### 3. Local Server HTTP Verification (`serve.py` on `127.0.0.1:4186`)

Started `python3 serve.py 4186 --bind 127.0.0.1` and fetched required routes:

| Route | HTTP Status | Content-Type | Cache-Control | Bytes |
| --- | ---: | --- | --- | ---: |
| `/` | 200 | `text/html; charset=utf-8` | `no-store` | 16537 |
| `/src/main.js` | 200 | `text/javascript; charset=utf-8` | `no-store` | 40159 |
| `/vendor/three.module.js` | 200 | `text/javascript; charset=utf-8` | `no-store` | 658900 |

### 4. Headless Chrome Browser Verification (1280x720, `device_scale_factor=2`, SwiftShader WebGL)

Ran automated verification against `http://127.0.0.1:4186/` using Playwright + Google Chrome (`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`). Console errors: `0`. Page errors: `0`.

#### Observed on Fresh Boot (`neon-bando`, Fast Tier Default)

- Document title: `Whoop Sim v6`
- `graphicsTier`: `'fast'` (`worldGraphicsTier: 'fast'`)
- `pixelRatio` (`renderer.getPixelRatio()`): `1` (at device DPR `2`)
- `antialiasOnBoot`: `false`
- `shadowMapEnabled`: `false`
- `toneMapping`: `AgXToneMapping` (`6`), `toneMappingExposure`: `1.08` (boot screenshot visually inspected: clean contrast, not blown out, exposure kept at `1.08`)
- `scene.fog`: `null` (`fogIsNull: true`)
- Weather objects in map group: `dust: false`, `rain: false`, `snow: false`, `mist: false`, `windStreaks: false`, `lightningActive: false`
- Physics wind active: `false` (ignoring `windEnabled: true`)
- `#hud`: `hidden: true`, computed `display: none`; child nodes preserved (`#hud-settings-btn`, `#school-card`, `#freestyle-feed` all present)
- `#blackbox-osd`: `hidden: true`, computed `display: none`
- `#fpv-static-canvas`: `hidden: true`, computed `display: none`
- `#fpv-reticle`: `hidden: false`, computed `display: block`
- Render budget on `neon-bando`:
  - Fast tier: `47` draw calls, `3744` triangles (`geometries: 36`, `textures: 8`)
  - Full tier: `52` draw calls, `4128` triangles (`geometries: 46`, `textures: 10`)
  - Compared to v5 baseline (`52` draw calls on `neon-bando`): Fast tier reduces draw calls by 5 and triangles by 384.

#### Observed Shortcuts with `#hud` Hidden

- `KeyH` in flight: `showFlightHud` stayed `false`, `#hud` stayed `hidden: true`
- `KeyI` in flight: `#hud` toggled visible (`showFlightHud: true`, `display: flex`), second `KeyI` hid it again (`showFlightHud: false`, `display: none`)
- `KeyK` in flight: `#blackbox-osd` toggled visible (`osd: true`, `bbHidden: false`) while `#hud` remained hidden (`hudHidden: true`), second `KeyK` turned it off
- `KeyB`: Track Editor opened (`editorActive: true`, `#editor-overlay` visible)
- `KeyF`: Photo Mode opened (`photoMode: true`, `#photo-overlay` visible); `KeyH` inside Photo Mode hid `#photo-toolbar` (`toolbarHidden: true`)
- `KeyV` (after brief throttle input): Replay opened (`replayActive: true`, `replayFrames: 7`, `#replay-overlay` visible)
- `KeyO`: Settings opened (`#settings-overlay` visible)

#### Observed Settings UI and Full Tier Toggle

- Flight tab row order: index 3 `Outdoor Weather`, index 4 `Graphics` (`Fast`), index 5 `Wind & Gusts` (`ON`)
- `Graphics` description: `Fast drops fog, wind, and weather effects and caps resolution for weak GPUs.`
- `Wind & Gusts` description: `Per-map outdoor wind gusts, altitude shear, and structural eddy turbulence. Gusts apply only on Full graphics.`
- Switching `Graphics` to `Full` via the Settings row control reloaded `neon-bando`:
  - Row updated to `Full`
  - `fogIsNull: false`
  - `weatherObjects.dust: true`
  - `shadowMapEnabled: true`, `shadowMapType: 1` (`PCFShadowMap`)
  - `pixelRatio: 1.5` (at device DPR `2`)
  - `#fpv-static-canvas` unhidden (`hidden: false`)
  - `physicsWindActive: true`
  - `#hud` stayed hidden (`showFlightHud: false`, Full does not force the panel on)

#### Observed Outdoor Alternate Weather (Full vs Fast)

- `moonlit-rooftops` (`alternate`):
  - Full: `fogIsNull: false`, `snow: true`, `windStreaks: true`, `physicsWindActive: true`
  - Fast: `fogIsNull: true`, `snow: false`, `windStreaks: false`, `physicsWindActive: false`
- `red-rock-canyon` (`alternate`):
  - Full: `fogIsNull: false`, `dust: true`, `rain: true`, `windStreaks: true`, `lightningActive: true`, `physicsWindActive: true`
  - Fast: `fogIsNull: true`, `dust: false`, `rain: false`, `windStreaks: false`, `lightningActive: false`, `physicsWindActive: false`

#### Observed `whoop_sim_v5_settings` -> `whoop_sim_v6_settings` Migration

- Seeded `whoop_sim_v5_settings` with `mapId: 'gym-whoop'`, `windEnabled: true`, `blackboxOsdEnabled: true`, `audioVolume: 0.42` (no v6 key) and reloaded:
  - `whoop_sim_v5_settings` remained intact in `localStorage`
  - `whoop_sim_v6_settings` was written with `mapId: 'gym-whoop'`, `audioVolume: 0.42`, `windEnabled: true`, `graphicsTier: 'fast'`, `showFlightHud: false`, `blackboxOsdEnabled: false`, `physicsWindActive: false`, `#hud` hidden, `#blackbox-osd` hidden
- Changed v6 settings to `graphicsTier: 'full'`, `showFlightHud: true`, `blackboxOsdEnabled: true` and reloaded:
  - All three edits persisted (`graphicsTier: 'full'`, `showFlightHud: true`, `blackboxOsdEnabled: true`)
  - On reload: `antialiasOnBoot: true`, `pixelRatio: 1.5`, `shadowMapEnabled: true`, `fogIsNull: false`, `#hud` visible, `#blackbox-osd` visible

## What Could Not Be Verified

- Real-world frame timing on a Windows laptop or low-end integrated GPU (verification ran in headless Chrome with SwiftShader WebGL on macOS).
- Live audio playback and hardware USB/Bluetooth controller input (DualSense / DJI WebHID) during flight, since headless Chrome has no attached physical gamepad or audio output device.
