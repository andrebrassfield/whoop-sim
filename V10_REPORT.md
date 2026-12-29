# Whoop Sim v10 Visual Overhaul Report

Branch: `agent/agy/v10-visual-overhaul` (branched from `main` at `1425d01`; not merged, not pushed, no remote added).

## Files Changed

- `index.html`: Updated title to `Whoop Sim v10`.
- `src/geo.js`:
  - `mergeBufferGeometries`: Preserves optional vertex `color` attributes for single-draw vertex-colored mountain horizons.
  - `makeBoxGeo` / `makeCylinderGeo`: Added optional world-scale `tileSize` UV scaling so small props and large structures share consistent texel density.
  - Tangent-space normal & linear roughness generators (`createNormalMapFromCanvas`, `createRoughnessMapFromCanvas`, `createPbrCompanionsFromTexture`, all `THREE.NoColorSpace` with wrap-around Sobel normals).
  - Archetype PBR sets (`createSolidPbrSet`): `concrete`, `corrugated`, `steel`, `naval`, `rock`, `snow`, `wood`, `building`, `tile`, `solar`.
  - Specialized surfaces: smoothed low-frequency `createQuarryWaterTexture`, `createArcticOceanTexture`, `createWaterNormalMap`, elongated-streak `createWetAsphaltPbr`, `createDesertAirfieldRoughnessMap`, upgraded `256x512` `createCityWindowTexture`.
  - Outdoor atmospheric GLSL sky dome (`createSkyDome`, `SphereGeometry(560, 28, 16)`, `BackSide`, `depthWrite: false`, `depthTest: false`, `renderOrder: -1000`, `fog: false`) with Rayleigh gradient, sun/moon disc aligned with `dirPos`, drifting FBM clouds, lightning flash uniform, micro-dither, and ascending `smoothstep` edges.
  - Per-map procedural `PMREMGenerator` environment map (`createProceduralEnvironment`) disposing temporary scene geometries/materials and generator immediately; ascending `smoothstep` edges.
  - Sculpted tapered mesa and jagged alpine peak generator (`makeSculptedPeakGeo`, `radialSegs: 10`, vertex color strata/snow gradients).
- `src/world.js`:
  - `disposeObjectTree`: Disposes `obj.shadow?.dispose()` on lights and `obj.dispose()` on non-shared `InstancedMesh` instances alongside geometries, materials, and textures.
  - Retained `renderer`, `envRenderTarget`, `skyDome`, and `waterNormalTex`; disposes previous `envRenderTarget` on every map switch.
  - Added per-map `scene.environment` IBL, lowered `AmbientLight` to `0.14`, added non-shadowing opposite rim `DirectionalLight` (0 extra draw calls), and upgraded Full-tier shadow map to `2048x2048` (`bias: -0.0004`, `normalBias: 0.045`, `radius: 2`).
  - Wired outdoor `skyDome` strictly on `openCeiling: true` maps (`hasSkyDome: false` on `neon-bando`).
  - Wired PBR maps and world-scale UVs onto merged static solid palette groups, floors, water (scrolling diffuse + offsetting normal layer), shells, closed ceilings, and `carrierDeck`.
  - Upgraded `_buildDesertHorizon` (plus distant canyon rim on `red-rock-canyon`) and `_buildArcticHorizon` to sculpted peaks placed strictly outside playable AABBs by `rBot * 1.45 + clearance` (`14m` canyon, `24m` mesa/arctic).
  - Upgraded `_buildCitySkyline` with setback crowns, glowing neon skyline trim, realistic tower UV scale (`34`), calibrated `emissiveIntensity`, and removed duplicate flat moon sprite on `moonlit-rooftops`.
  - Polished race gate metallic frames and aircraft PBR canopies/fuselages without adding Fast-tier `whoop` geometry.
  - Added `syncSkyToCamera(cameraPos)` and scrolled `waterNormalTex` in `updateAtmosphere(dt, cameraPos)`.
- `src/main.js`:
  - Passed `renderer` into `new WorldManager(scene, renderer)`.
  - Tuned `renderer.toneMappingExposure` to `1.12`.
  - Called `world.syncSkyToCamera(cameraRig.camera.position)` before `renderer.render(...)` in both `syncHudAndRenderNow()` and the final render of `animate()`.
  - Updated `window.__WHOOP_SIM_STATE` to `version: 'v10'` with `hasEnvironmentMap` and `hasSkyDome`.

## Verification Commands and Results

### 1. Syntax & Em-Dash Audit
- `node --check src/geo.js && node --check src/world.js && node --check src/main.js`: `NODE_CHECK_OK`
- U+2014 em-dash scan across `index.html`, `src/geo.js`, `src/main.js`, `src/world.js`, `V10_REPORT.md`: `EM_DASH_FILES: []`
- `git diff --check`: exited `0`.

### 2. Local HTTP Server (`python3 serve.py`)
- Verified `200` on `/`, `/src/main.js`, `/vendor/three.module.js` (`Cache-Control: no-store`).

### 3. Fast-Tier Budget & Invariants (`neon-bando`, `1280x720`, Chrome Metal/ANGLE WebGL)

| Metric | Baseline (`1425d01`) | v10 |
| --- | ---: | ---: |
| `drawCalls` (Fast) | `47` | `47` |
| `triangles` (Fast) | `3744` | `3744` |
| `geometries` (Fast) | `36` | `36` |
| `textures` (Fast, with PMREM + PBR) | `8` | `24` |
| `scene.fog` | `null` | `null` |
| `pixelRatio` | `1` | `1` |
| `shadowMapEnabled` | `false` | `false` |
| `toneMapping` | `AgXToneMapping` | `AgXToneMapping` |
| `hasEnvironmentMap` | `false` | `true` |
| `hasSkyDome` | `false` | `false` |
| `#hud` hidden | `true` | `true` |
| Weather objects | all `false` | all `false` |

Also verified on `neon-bando`:
- Shortcuts with `#hud` hidden: `KeyI` toggles `#hud` on/off, `KeyK` toggles Blackbox OSD while keeping `#hud` hidden, `KeyB` opens editor, `KeyF` opens photo mode, `KeyO` opens settings with `Graphics<Fast>`.
- Switching Graphics to `Full` via Settings UI enables `fog`, `dust: true`, `shadowMapEnabled: true`, `pixelRatio: 1.5`.
- All 10 maps booted with `consoleErrors: []`, `pageErrors: []`, `httpErrors: []`.

### 4. Horizon Clearance Check (Inside Chrome using live `maps.js` & `geo.js`)
- `red-rock-canyon`: `insideBounds: 0, gateHits: 0, minClearM: 31.3`
- `iron-mesa`: `insideBounds: 0, gateHits: 0, minClearM: 65.6`
- `carrier-fjord`: `insideBounds: 0, gateHits: 0, minClearM: 45.4`

### 5. Texture & Shadow-Target Disposal Check (Live Chrome)
- `boot-fast (neon-bando)`: `textures: 24, drawCalls: 47, triangles: 3744`
- `iron-full-std-0`: `textures: 23`
- `iron-full-w1 (alternate)`: `textures: 23`
- `iron-full-w2 (standard)`: `textures: 23`
- `iron-full-w3 (alternate)`: `textures: 23`
- `iron-full-w4 (standard)`: `textures: 23`
- `iron-fast`: `textures: 21`
- `return-bando-fast`: `textures: 24, drawCalls: 47, triangles: 3744`
- Live 6-map Full cycle (`iron-mesa -> carrier-fjord -> neon-bando -> gym-whoop -> moonlit-rooftops -> abandoned-factory`): `textures: 24, 26, 27, 26, 25, 25`.

### 6. Visual Inspection & Polish Loop
- Visually inspected all 10 maps via Playwright PNG screenshots read with `read_file`.
- Fixed water grid aliasing on `carrier-fjord` and `flooded-quarry`, softened harsh rock strata banding, broadened sculpted desert mesas and alpine fjord peaks, replaced circular asphalt puddle spots with elongated wet tire-lane streaks on `neon-downtown`, scaled distant skyline tower windows to realistic skyscraper proportions on `moonlit-rooftops`, and eliminated grazing-angle moire on `abandoned-factory` corrugated ceilings.
- Re-captured and re-inspected updated `red-rock-canyon`, `iron-mesa`, and `carrier-fjord` shots after the horizon clearance pushback.

### 7. Codex Second-Opinion Review
- Initial review (`gpt-6.3-astra`, read-only): **FAIL** (2 P1s: horizon peaks overlapping Red Rock/Iron Mesa gates and `disposeObjectTree` missing shadow target / instanced buffer disposal; 2 P2s: reversed GLSL `smoothstep` edges and sky dome sync before final render).
- Fixed all 4 findings cleanly.
- Recheck (`gpt-6.3-astra`, read-only): **PASS** (all 4 prior findings resolved, zero remaining issues, `git diff --check` and syntax checks exited `0`, zero em dashes).

## What Could Not Be Verified
- Frame timing on low-end Windows laptop integrated GPUs (verified on macOS Apple M4 Chrome Metal/ANGLE WebGL).
- Physical USB/Bluetooth controller input and live audio playback in headless Chrome.
