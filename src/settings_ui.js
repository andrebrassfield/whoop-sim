// Tabbed Controller + Keyboard + Mouse navigable Settings panel for Whoop Sim v6.
// Tabs: Flight, Controller (Bind Sticks Wizard + DJI WebHID + Live Raw Debug),
//       Race & Ghosts (Friend Ghost Share Codes + Medals + Top-5 Leaderboard),
//       Freestyle (Per-Map Freestyle Leaderboard + 7-Trick Bag + Free Flight Pad),
//       Progress (Career Medals + Freestyle Mastery + Flight School),
//       FX & Audio (Audio + FPV FX + Blackbox OSD).

import {
  DRONE_CLASS_ORDER,
  DRONE_CLASSES,
  RATES_PRESET_ORDER,
  RATES_PRESETS,
} from './config.js';
import { MAP_ORDER, MAPS } from './maps.js';
import { formatLapTime, getMedalTargets } from './race.js';

const TABS = [
  { id: 'flight', label: 'Flight' },
  { id: 'controller', label: 'Controller' },
  { id: 'race', label: 'Race & Ghosts' },
  { id: 'freestyle', label: 'Freestyle' },
  { id: 'progress', label: 'Progress' },
  { id: 'fx', label: 'FX & Audio' },
];

const CLASS_PIP_LABELS = {
  whoop: 'W',
  toothpick: '3"',
  fiveinch: '5"',
  seveninch: '7"',
  cinelifter: 'X8',
  gunship: 'WW2',
  blackhawk: 'UH60',
  fighterjet: 'JET',
  warthog: 'A10',
  vtol: 'F35',
};

export class SettingsUI {
  constructor({
    settings,
    input,
    race,
    ghost,
    audio,
    courseStore,
    school,
    tricks,
    onClose,
    onResetSchool,
    onResetFreestyleSession,
    onOpenEditor,
    onSelectCourse,
    onApplyMap,
    onApplyWeather,
    onApplyGraphicsTier,
    onApplyDrone,
  }) {
    this.settings = settings;
    this.input = input;
    this.race = race;
    this.ghost = ghost;
    this.audio = audio;
    this.courseStore = courseStore || null;
    this.school = school || null;
    this.tricks = tricks || null;
    this.onClose = onClose;
    this.onResetSchool = onResetSchool;
    this.onResetFreestyleSession = onResetFreestyleSession || null;
    this.onOpenEditor = onOpenEditor || null;
    this.onSelectCourse = onSelectCourse || null;
    this.onApplyMap = onApplyMap || null;
    this.onApplyWeather = onApplyWeather || null;
    this.onApplyGraphicsTier = onApplyGraphicsTier || null;
    this.onApplyDrone = onApplyDrone || null;

    this.overlay = document.getElementById('settings-overlay');
    this.tabsEl = document.getElementById('settings-tabs');
    this.topPreviewEl = document.getElementById('settings-top-preview');
    this.listEl = document.getElementById('settings-list');
    this.customEl = document.getElementById('settings-custom');
    this.descEl = document.getElementById('settings-desc');

    this.open = false;
    this.activeTab = 0;
    this.selectedIndex = 0;
    this.rowEls = [];
    this.ghostStatusMsg = '';
    this.ghostPilotTag = 'PILOT';
    this.webhidStatusMsg = '';
    this.mapLoadingName = '';
    this._debugTick = 0;

    this.tabRows = {
      flight: [
        {
          key: 'mapId',
          label: 'Map',
          type: 'choice',
          options: MAP_ORDER.map((id) => ({ value: id, label: MAPS[id].name })),
          desc: (v) => MAPS[v]?.subtitle || '',
        },
        {
          key: 'droneId',
          label: 'Drone Class',
          type: 'drone',
          options: DRONE_CLASS_ORDER.map((id) => ({ value: id, label: DRONE_CLASSES[id].name })),
          desc: (v) => DRONE_CLASSES[v]?.summary || '',
        },
        {
          key: 'spawnMode',
          label: 'Spawn',
          type: 'choice',
          options: [
            { value: 'race', label: 'Race Course' },
            { value: 'free', label: 'Free Flight' },
          ],
          desc: () => 'Race starts facing Gate 1. Free Flight uses the map freestyle pad.',
        },
        {
          key: 'weatherMode',
          label: 'Outdoor Weather',
          type: 'choice',
          options: [
            { value: 'standard', label: 'Standard' },
            { value: 'alternate', label: 'Snow / Storm' },
          ],
          desc: () => {
            const map = MAPS[this.settings.get('mapId')];
            return map?.altWeather
              ? `Alternate weather on ${map.name}: ${map.altWeather.label} (with boosted gusts).`
              : `${map?.name || 'This map'} is indoors; Snow / Storm applies to all 5 outdoor maps.`;
          },
        },
        {
          key: 'graphicsTier',
          label: 'Graphics',
          type: 'choice',
          options: [
            { value: 'fast', label: 'Fast' },
            { value: 'full', label: 'Full' },
          ],
          desc: () => 'Fast drops fog, wind, and weather effects and caps resolution for weak GPUs.',
        },
        {
          key: 'windEnabled',
          label: 'Wind & Gusts',
          type: 'bool',
          desc: () => 'Per-map outdoor wind gusts, altitude shear, and structural eddy turbulence. Gusts apply only on Full graphics.',
        },
        {
          key: 'motorLag',
          label: 'Motor Response Lag',
          type: 'choice',
          options: [
            { value: 'off', label: 'Off (Instant)' },
            { value: 'subtle', label: 'Subtle (15ms)' },
            { value: 'realistic', label: 'Realistic (32ms)' },
          ],
          desc: () => 'Adds realistic brushless motor / prop spool inertia scaled by drone class.',
        },
        {
          key: 'ratesPreset',
          label: 'Rates Preset',
          type: 'ratesPreset',
          options: RATES_PRESET_ORDER.map((id) => ({ value: id, label: RATES_PRESETS[id].label })),
          desc: (v) => RATES_PRESETS[v]?.desc || '',
        },
        {
          key: 'pitchRollMax',
          label: 'Pitch/Roll Max',
          type: 'number',
          min: 240,
          max: 1200,
          step: 20,
          format: (v) => `${v} deg/s`,
          desc: () => 'Betaflight Actual max rotation speed on pitch and roll sticks.',
        },
        {
          key: 'pitchRollCenter',
          label: 'Center Rate',
          type: 'number',
          min: 40,
          max: 480,
          step: 10,
          format: (v) => `${v} deg/s`,
          desc: () => 'Stick sensitivity near center deflection (Betaflight default: 70, Whoop: 220).',
        },
        {
          key: 'yawMax',
          label: 'Yaw Max',
          type: 'number',
          min: 180,
          max: 900,
          step: 20,
          format: (v) => `${v} deg/s`,
          desc: () => 'Maximum yaw rotation speed at full stick deflection.',
        },
        {
          key: 'expo',
          label: 'Stick Expo',
          type: 'number',
          min: 0,
          max: 0.75,
          step: 0.05,
          format: (v) => v.toFixed(2),
          desc: () => 'Softens center stick response while keeping full-stick max rates.',
        },
        {
          key: 'cameraFov',
          label: 'Camera FOV',
          type: 'number',
          min: 85,
          max: 140,
          step: 2,
          format: (v) => `${v} deg`,
          desc: () => 'FPV lens field of view (v1 default: 120 deg).',
        },
        {
          key: 'cameraTilt',
          label: 'Camera Tilt',
          type: 'number',
          min: 0,
          max: 55,
          step: 1,
          format: (v) => `${v} deg`,
          desc: () => 'FPV camera uptilt angle. Higher tilt suits faster cruising.',
        },
        {
          key: '__reset',
          label: 'Reset Defaults',
          type: 'action',
          actionLabel: 'Restore',
          desc: () => 'Restore Whoop v1/v3 defaults while keeping your current map.',
        },
      ],

      controller: [
        {
          key: 'controllerPreset',
          label: 'Controller Preset',
          type: 'choice',
          options: [
            { value: 'auto', label: 'Auto Detect' },
            { value: 'dualsense', label: 'DualSense Edge' },
            { value: 'dji-rc2', label: 'DJI FPV RC 2 (Mode 2)' },
            { value: 'generic-rc', label: 'Generic USB RC' },
          ],
          desc: () => 'Auto chooses DualSense for standard pads and DJI RC 2 (non-centering throttle) for DJI 0x2ca3.',
        },
        {
          key: 'deadzone',
          label: 'Stick Deadzone',
          type: 'number',
          min: 0,
          max: 0.25,
          step: 0.01,
          format: (v) => v.toFixed(2),
          desc: () => 'Center stick deadzone (v1 default: 0.06).',
        },
        {
          key: 'invertYaw',
          label: 'Invert Yaw',
          type: 'bool',
          desc: () => 'Flip left-stick horizontal yaw direction.',
        },
        {
          key: 'invertPitch',
          label: 'Invert Pitch',
          type: 'bool',
          desc: () => 'Flip right-stick vertical pitch direction.',
        },
      ],

      race: [
        {
          key: 'ghostMode',
          label: 'Ghost Replay',
          type: 'choice',
          options: [
            { value: 'both', label: 'PB + Friend' },
            { value: 'pb', label: 'Personal Best' },
            { value: 'friend', label: 'Friend Only' },
            { value: 'off', label: 'Off' },
          ],
          desc: () => 'Race your Personal Best (cyan), an imported Friend Ghost (magenta), or both at once.',
        },
        {
          key: '__openEditor',
          label: 'In-Game Track Editor',
          type: 'action',
          actionLabel: 'Open Editor (B)',
          desc: () => 'Place, move, rotate, and delete gates, pick spawn point, save custom tracks, and share WS4C1 codes.',
        },
      ],

      freestyle: [
        {
          key: 'spawnMode',
          label: 'Spawn Pad',
          type: 'choice',
          options: [
            { value: 'race', label: 'Race Course' },
            { value: 'free', label: 'Free Flight (Freestyle Pad)' },
          ],
          desc: () => 'Free Flight spawns on the elevated freestyle pad for every map. Tricks score on all spawns in Acro.',
        },
        {
          key: '__resetFreestyleSession',
          label: 'Freestyle Session',
          type: 'action',
          actionLabel: 'Start Fresh Session',
          desc: () => 'Save current session high score to the leaderboard and start a clean freestyle run.',
        },
      ],

      progress: [],

      fx: [
        {
          key: 'audioVolume',
          label: 'Master Volume',
          type: 'number',
          min: 0,
          max: 1,
          step: 0.05,
          format: (v) => `${Math.round(v * 100)}%`,
          desc: () => 'Master level for prop hum, wind, crash thud, whoosh, and chimes.',
        },
        {
          key: 'ambienceVolume',
          label: 'Map Ambience',
          type: 'number',
          min: 0,
          max: 1,
          step: 0.05,
          format: (v) => `${Math.round(v * 100)}%`,
          desc: () => 'Per-map ambient bed: rain, warehouse hum, gym HVAC, rooftop wind, quarry water.',
        },
        {
          key: 'audioMuted',
          label: 'Mute All Audio',
          type: 'bool',
          desc: () => 'Mute or unmute all procedural audio (shortcut: M).',
        },
        {
          key: 'hudBatterySag',
          label: 'Battery Sag HUD',
          type: 'bool',
          desc: () => 'Cosmetic 1S/4S/6S LiPo voltage readout that sags on full-throttle punches.',
        },
        {
          key: 'hudDistanceStatic',
          label: 'Distance Static & LQ',
          type: 'bool',
          desc: () => 'Cosmetic FPV snow and link-quality readout when flying far from the pad.',
        },
        {
          key: 'crashFxEnabled',
          label: 'Crash Shake & Static',
          type: 'bool',
          desc: () => 'Screen shake, FPV static burst, and motor stutter on impacts and crashes.',
        },
        {
          key: 'blackboxOsdEnabled',
          label: 'Blackbox OSD (Key: K)',
          type: 'bool',
          desc: () => 'Toggle Betaflight-style stick trace, gyro rates, PID readout, throttle bar, and combo feed (shortcut: K or D-pad Right).',
        },
        {
          key: 'blackboxOsdOpacity',
          label: 'Blackbox OSD Opacity',
          type: 'number',
          min: 0.25,
          max: 1.0,
          step: 0.05,
          format: (v) => `${Math.round(v * 100)}%`,
          desc: () => 'Adjust Blackbox OSD overlay opacity during live flight and 60-second Replay playback (toggle: K).',
        },
        {
          key: 'showSchool',
          label: 'Flight School Card',
          type: 'bool',
          desc: () => 'Show the 8-milestone Flight School checklist on the HUD (shortcut: G).',
        },
        {
          key: '__resetSchool',
          label: 'Reset Flight School',
          type: 'action',
          actionLabel: 'Reset 8/8',
          desc: () => 'Clear saved Flight School milestone completions.',
        },
      ],
    };

    this._buildTabs();
    this._rebuildTabView();

    document.getElementById('btn-settings-close')?.addEventListener('click', () => {
      this.audio?.playUiClick(true);
      this.close();
    });
  }

  get rows() {
    const id = TABS[this.activeTab]?.id || 'flight';
    return this.tabRows[id] || [];
  }

  _buildTabs() {
    if (!this.tabsEl) return;
    this.tabsEl.innerHTML = '';
    TABS.forEach((tab, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'settings-tab';
      btn.textContent = tab.label;
      btn.setAttribute('role', 'tab');
      btn.addEventListener('click', () => {
        this.audio?.playUiClick();
        this.setTab(idx);
      });
      this.tabsEl.appendChild(btn);
    });
  }

  setTab(idx) {
    this.activeTab = (idx + TABS.length) % TABS.length;
    this.selectedIndex = 0;
    this._rebuildTabView();
  }

  setTabById(tabId) {
    const idx = TABS.findIndex((t) => t.id === tabId);
    if (idx >= 0) this.setTab(idx);
  }

  _rebuildTabView() {
    if (this.tabsEl) {
      Array.from(this.tabsEl.children).forEach((btn, idx) => {
        btn.classList.toggle('active', idx === this.activeTab);
      });
    }
    this._buildRowsDom();
    this._buildCustomPanel();
    this.render();
  }

  _buildRowsDom() {
    if (!this.listEl) return;
    this.listEl.innerHTML = '';
    this.rowEls = [];

    this.rows.forEach((row, index) => {
      const el = document.createElement('div');
      el.className = 'setting-row';
      el.dataset.index = String(index);

      const label = document.createElement('span');
      label.className = 'setting-label';
      label.textContent = row.label;

      const ctrl = document.createElement('div');
      ctrl.className = 'setting-ctrl';

      if (row.type === 'action') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'setting-action-btn';
        btn.textContent = row.actionLabel;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectedIndex = index;
          this._activateRow(row);
        });
        ctrl.appendChild(btn);
      } else {
        const leftBtn = document.createElement('button');
        leftBtn.type = 'button';
        leftBtn.className = 'setting-step';
        leftBtn.textContent = '<';
        leftBtn.setAttribute('aria-label', `Decrease ${row.label}`);
        leftBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectedIndex = index;
          this._stepRow(row, -1);
          this.render();
        });

        const val = document.createElement('span');
        val.className = 'setting-val';

        const rightBtn = document.createElement('button');
        rightBtn.type = 'button';
        rightBtn.className = 'setting-step';
        rightBtn.textContent = '>';
        rightBtn.setAttribute('aria-label', `Increase ${row.label}`);
        rightBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectedIndex = index;
          this._stepRow(row, 1);
          this.render();
        });

        ctrl.append(leftBtn, val, rightBtn);
      }

      el.addEventListener('mouseenter', () => {
        if (this.selectedIndex !== index) {
          this.selectedIndex = index;
          this._updateSelectionVisuals();
        }
      });

      el.addEventListener('click', () => {
        this.selectedIndex = index;
        if (
          row.type === 'bool' ||
          row.type === 'choice' ||
          row.type === 'drone' ||
          row.type === 'ratesPreset'
        ) {
          this._stepRow(row, 1);
          this.render();
        } else if (row.type === 'action') {
          this._activateRow(row);
        } else {
          this._updateSelectionVisuals();
        }
      });

      el.append(label, ctrl);
      this.listEl.appendChild(el);
      this.rowEls.push(el);
    });
  }

  _buildCustomPanel() {
    if (this.topPreviewEl) {
      this.topPreviewEl.innerHTML = '';
      this.topPreviewEl.hidden = true;
    }
    if (!this.customEl) return;
    this.customEl.innerHTML = '';
    const tabId = TABS[this.activeTab]?.id;
    if (tabId === 'flight') {
      this._renderFlightMapPreview();
    } else if (tabId === 'controller') {
      this._renderControllerCustomPanel();
    } else if (tabId === 'race') {
      this._renderRaceCustomPanel();
    } else if (tabId === 'freestyle') {
      this._renderFreestyleCustomPanel();
    } else if (tabId === 'progress') {
      this._renderProgressCustomPanel();
    }
  }

  setMapLoadingState(mapName = '') {
    this.mapLoadingName = mapName;
    if (this.open && TABS[this.activeTab]?.id === 'flight') {
      this._renderFlightMapPreview();
    }
  }

  _drawMapSchematic(canvas, mapDef, activeCourse = null) {
    if (!canvas || !mapDef) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const b = mapDef.bounds;
    const spanX = Math.max(1, b.maxX - b.minX);
    const spanZ = Math.max(1, b.maxZ - b.minZ);
    const pad = 10;
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const offX = (w - spanX * scale) * 0.5;
    const offZ = (h - spanZ * scale) * 0.5;

    const toX = (x) => offX + (x - b.minX) * scale;
    const toY = (z) => offZ + (z - b.minZ) * scale;

    const bgHex = `#${(mapDef.atmosphere?.bg ?? 0x0a0f18).toString(16).padStart(6, '0')}`;
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, w, h);

    // Subtle map boundary frame
    ctx.strokeStyle = 'rgba(164, 184, 212, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(toX(b.minX), toY(b.minZ), spanX * scale, spanZ * scale);

    // Static obstacles (shaded top-down footprint)
    for (let i = 0; i < mapDef.solids.length; i += 1) {
      const s = mapDef.solids[i];
      if (!s.center || !s.size) continue;
      if (s.center[1] > (b.maxY || 16) * 0.85) continue;
      const pal = mapDef.palette?.[s.group];
      const hex = pal?.emissive
        ? `#${pal.color.toString(16).padStart(6, '0')}`
        : 'rgba(148, 172, 206, 0.28)';
      ctx.fillStyle = hex;
      const sx = Math.max(1.5, s.size[0] * scale);
      const sz = Math.max(1.5, s.size[2] * scale);
      ctx.fillRect(toX(s.center[0]) - sx * 0.5, toY(s.center[2]) - sz * 0.5, sx, sz);
    }

    // Course dashed path (reflects Official OR active custom course!)
    const gates = activeCourse?.gates || mapDef.gates || [];
    if (gates.length > 1) {
      ctx.strokeStyle = activeCourse?.isCustom ? 'rgba(250, 204, 21, 0.78)' : 'rgba(46, 230, 197, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      for (let i = 0; i < gates.length; i += 1) {
        const gx = toX(gates[i].pos[0]);
        const gy = toY(gates[i].pos[2]);
        if (i === 0) ctx.moveTo(gx, gy);
        else ctx.lineTo(gx, gy);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Gate dots
    for (let i = 0; i < gates.length; i += 1) {
      const gx = toX(gates[i].pos[0]);
      const gy = toY(gates[i].pos[2]);
      ctx.fillStyle = i === 0 ? '#2ee6c5' : i === 1 ? '#f59e42' : '#d6e6ff';
      ctx.beginPath();
      ctx.arc(gx, gy, i === 0 ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Launch pad + free spawn markers
    const padPos = activeCourse?.spawn || mapDef.launchPad;
    if (padPos) {
      ctx.strokeStyle = '#2ee6c5';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(toX(padPos.x), toY(padPos.z), 4.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (mapDef.freeSpawn) {
      ctx.strokeStyle = '#f59e42';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(toX(mapDef.freeSpawn.x), toY(mapDef.freeSpawn.z), 3.4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  _renderFlightMapPreview() {
    const host = this.topPreviewEl || this.customEl;
    if (!host) return;
    host.innerHTML = '';
    host.hidden = false;
    const mapId = this.settings.get('mapId');
    const droneId = this.settings.get('droneId');
    const mapDef = MAPS[mapId];
    if (!mapDef) return;
    const activeCourse = this.courseStore ? this.courseStore.getActiveCourseResolved(mapDef) : null;

    const card = document.createElement('div');
    card.className = 'map-preview-card';

    const canvas = document.createElement('canvas');
    canvas.className = 'map-preview-canvas';
    canvas.width = 210;
    canvas.height = 112;
    this._drawMapSchematic(canvas, mapDef, activeCourse);

    const info = document.createElement('div');
    info.className = 'map-preview-info';

    const head = document.createElement('div');
    head.className = 'map-preview-head';
    const nameEl = document.createElement('div');
    nameEl.className = 'map-preview-name';
    nameEl.textContent = `${mapDef.name} (${MAP_ORDER.indexOf(mapId) + 1}/${MAP_ORDER.length})`;

    const statusEl = document.createElement('span');
    const isLoading = Boolean(this.mapLoadingName);
    statusEl.className = `map-preview-status${isLoading ? ' loading' : ''}`;
    statusEl.textContent = isLoading ? 'LOADING...' : 'LIVE NOW';
    head.append(nameEl, statusEl);

    const sub = document.createElement('div');
    sub.className = 'map-preview-sub';
    sub.textContent = mapDef.subtitle;

    const tags = document.createElement('div');
    tags.className = 'map-preview-tags';
    const targets = getMedalTargets(mapId, droneId, activeCourse?.isCustom ? activeCourse.medals : null);
    const gateCount = activeCourse?.gates?.length || mapDef.gates.length;
    const tagList = [
      { label: mapDef.openCeiling ? 'OUTDOOR' : 'INDOOR', accent: true },
      { label: `${gateCount} GATES`, accent: false },
      { label: activeCourse?.isCustom ? `CUSTOM: ${String(activeCourse.name || 'CUSTOM').toUpperCase()}` : 'OFFICIAL', accent: Boolean(activeCourse?.isCustom) },
      { label: `GOLD ${formatLapTime(targets.gold)}`, accent: false },
    ];
    if (mapDef.altWeather) {
      const altOn = this.settings.get('weatherMode') === 'alternate';
      const altLabel = String(mapDef.altWeather.label || mapDef.altWeather.kind || 'ALT WEATHER').toUpperCase();
      const altKind = String(mapDef.altWeather.kind || mapDef.altWeather.label || 'WEATHER').toUpperCase();
      tagList.push({
        label: altOn ? altLabel : `ALT: ${altKind}`,
        accent: altOn,
      });
    }
    const bestMedal = this.race?.getBestMedal(
      mapId,
      droneId,
      activeCourse?.courseId || 'official',
      activeCourse?.isCustom ? activeCourse.medals : null
    );
    if (bestMedal) {
      tagList.push({ label: `BEST ${bestMedal.toUpperCase()}`, accent: true });
    }
    for (const t of tagList) {
      const span = document.createElement('span');
      span.className = `map-tag${t.accent ? ' accent' : ''}`;
      span.textContent = t.label;
      tags.appendChild(span);
    }

    const swatch = document.createElement('div');
    swatch.className = 'map-swatch-bar';
    const colors = [
      mapDef.atmosphere?.bg ?? 0x101826,
      ...(mapDef.gateColors || [0x2ee6c5, 0xf59e42]).slice(0, 3),
    ];
    for (const hex of colors) {
      const bar = document.createElement('span');
      bar.style.background = `#${hex.toString(16).padStart(6, '0')}`;
      swatch.appendChild(bar);
    }

    info.append(head, sub, tags, swatch);
    card.append(canvas, info);
    host.appendChild(card);
  }

  _renderControllerCustomPanel() {
    const snap = this.input.getDebugSnapshot();
    const wiz = snap.wizard;

    // 1. Bind Sticks Wizard & WebHID Fallback panel
    const wizBox = document.createElement('div');
    wizBox.className = 'subpanel';
    wizBox.id = 'ctrl-wizard-panel';

    const title = document.createElement('div');
    title.className = 'subpanel-title';
    title.innerHTML = `<span>Bind Sticks &amp; DJI WebHID</span><span>${snap.backend.toUpperCase()} | ${snap.profileSource}</span>`;
    wizBox.appendChild(title);

    if (snap.stuckAxisWarning) {
      const warn = document.createElement('div');
      warn.className = 'subpanel-warn';
      warn.textContent =
        'DJI controller detected on Chrome Gamepad API with pinned axes (Chromium Issue #40237333). Click "Connect DJI (WebHID)" below to read raw USB reports directly.';
      wizBox.appendChild(warn);
    }

    if (wiz.active) {
      const stepHdr = document.createElement('div');
      stepHdr.className = 'setting-label';
      stepHdr.textContent = `${wiz.step.title} (${wiz.deviceName})`;
      const stepDesc = document.createElement('div');
      stepDesc.className = 'subpanel-note';
      stepDesc.textContent = wiz.step.prompt;
      const stepStatus = document.createElement('div');
      stepStatus.id = 'wiz-live-status';
      stepStatus.className = 'subpanel-note';
      stepStatus.style.color = 'var(--cyan)';
      stepStatus.textContent = wiz.statusText;

      const btns = document.createElement('div');
      btns.className = 'btn-row';
      if (wiz.step.id === 'center') {
        const capBtn = document.createElement('button');
        capBtn.type = 'button';
        capBtn.className = 'setting-action-btn';
        capBtn.textContent = 'Capture Baseline';
        capBtn.addEventListener('click', () => {
          this.audio?.playUiClick(true);
          this.input.captureWizardBaseline();
          this._buildCustomPanel();
        });
        btns.appendChild(capBtn);
      } else if (wiz.step.id === 'confirm' && wiz.draft) {
        const d = wiz.draft;
        const summary = document.createElement('div');
        summary.className = 'subpanel-note';
        summary.textContent = `THR: Axis ${d.throttleAxis} (${d.throttleInvert ? 'INV' : 'NRM'}, ${d.throttleCentering ? 'Centering' : 'Non-Centering'}) | YAW: A${d.yawAxis} | PIT: A${d.pitchAxis} | ROL: A${d.rollAxis}`;
        wizBox.appendChild(summary);

        const togThr = document.createElement('button');
        togThr.type = 'button';
        togThr.className = 'setting-action-btn';
        togThr.textContent = d.throttleCentering ? 'Switch to Non-Centering Throttle' : 'Switch to Centering Throttle';
        togThr.addEventListener('click', () => {
          this.input.toggleWizardThrottleCentering();
          this._buildCustomPanel();
        });
        btns.appendChild(togThr);

        for (const ch of ['throttle', 'yaw', 'pitch', 'roll']) {
          const invBtn = document.createElement('button');
          invBtn.type = 'button';
          invBtn.className = 'setting-action-btn';
          invBtn.textContent = `Flip ${ch.slice(0, 3).toUpperCase()}`;
          invBtn.addEventListener('click', () => {
            this.input.toggleWizardInvert(ch);
            this._buildCustomPanel();
          });
          btns.appendChild(invBtn);
        }

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'setting-action-btn';
        saveBtn.textContent = 'Save Profile';
        saveBtn.addEventListener('click', () => {
          this.audio?.playUiClick(true);
          this.input.finishBindWizard();
          this._buildCustomPanel();
        });
        btns.appendChild(saveBtn);
      }

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'setting-action-btn warn';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', () => {
        this.input.cancelBindWizard();
        this._buildCustomPanel();
      });
      btns.appendChild(cancelBtn);

      wizBox.append(stepHdr, stepDesc, stepStatus, btns);
    } else {
      const btnRow = document.createElement('div');
      btnRow.className = 'btn-row';

      const startWizBtn = document.createElement('button');
      startWizBtn.type = 'button';
      startWizBtn.className = 'setting-action-btn';
      startWizBtn.textContent = 'Bind Sticks Wizard';
      startWizBtn.addEventListener('click', () => {
        this.audio?.playUiClick(true);
        const res = this.input.startBindWizard();
        this.webhidStatusMsg = res.ok ? '' : res.error;
        this._buildCustomPanel();
      });
      btnRow.appendChild(startWizBtn);

      if (snap.webhid.supported) {
        const hidBtn = document.createElement('button');
        hidBtn.type = 'button';
        hidBtn.className = 'setting-action-btn';
        hidBtn.textContent = snap.webhid.connected
          ? 'Disconnect WebHID'
          : 'Connect DJI (WebHID 0x2ca3)';
        hidBtn.addEventListener('click', async () => {
          this.audio?.playUiClick(true);
          if (snap.webhid.connected) {
            await this.input.webhid.disconnect();
            this.webhidStatusMsg = 'Disconnected WebHID device.';
          } else {
            const res = await this.input.webhid.connectDJI(false);
            this.webhidStatusMsg = res.ok
              ? `Connected ${res.name}. Run Bind Sticks if axes need mapping.`
              : res.error;
          }
          this._buildCustomPanel();
        });
        btnRow.appendChild(hidBtn);
      }

      if (snap.hasCustomProfile) {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'setting-action-btn warn';
        clearBtn.textContent = 'Clear Saved Profile';
        clearBtn.addEventListener('click', () => {
          this.audio?.playUiClick();
          this.input.clearDeviceProfile();
          this.webhidStatusMsg = 'Cleared custom stick profile for this controller.';
          this._buildCustomPanel();
        });
        btnRow.appendChild(clearBtn);
      }

      if (snap.backend !== 'keyboard') {
        const thrBtn = document.createElement('button');
        thrBtn.type = 'button';
        thrBtn.className = 'setting-action-btn';
        thrBtn.textContent =
          snap.profile.throttleCentering === false
            ? 'Throttle: Non-Centering (RC)'
            : 'Throttle: Centering (Pad)';
        thrBtn.addEventListener('click', () => {
          this.audio?.playUiClick();
          this.input.updateCurrentProfileField(
            'throttleCentering',
            snap.profile.throttleCentering === false
          );
          this._buildCustomPanel();
        });
        btnRow.appendChild(thrBtn);
      }

      wizBox.appendChild(btnRow);

      const note = document.createElement('div');
      note.className = 'subpanel-note';
      note.textContent =
        this.webhidStatusMsg ||
        (snap.webhid.supported
          ? 'DJI RC2/RC3 over USB-C: plug in a data cable, power on the controller, and close DJI Assistant 2. If axes look stuck in Chrome, click Connect DJI (WebHID).'
          : 'Standard Gamepad API active. Connect any USB/Bluetooth controller and run Bind Sticks to map axes.');
      wizBox.appendChild(note);
    }

    this.customEl.appendChild(wizBox);

    // 2. Live Controller Debug Panel (updated dynamically at ~20 Hz while open!)
    const dbgBox = document.createElement('div');
    dbgBox.className = 'subpanel';
    dbgBox.id = 'ctrl-debug-panel';
    dbgBox.innerHTML =
      '<div class="subpanel-title"><span>Live Controller Debug</span><span id="dbg-device-meta"></span></div>' +
      '<div id="dbg-mapped" class="subpanel-note"></div>' +
      '<div id="dbg-axes" class="debug-axes"></div>' +
      '<div id="dbg-buttons" class="debug-buttons"></div>' +
      '<div id="dbg-hid-hex" class="subpanel-note"></div>';
    this.customEl.appendChild(dbgBox);
    this.updateLivePanels(0.1);
  }

  _renderRaceCustomPanel() {
    const mapId = this.settings.get('mapId');
    const droneId = this.settings.get('droneId');
    const mapDef = MAPS[mapId];
    const activeCourse = this.courseStore ? this.courseStore.getActiveCourseResolved(mapDef) : null;
    const activeCourseId = activeCourse?.courseId || 'official';
    const targets = getMedalTargets(mapId, droneId, activeCourse?.isCustom ? activeCourse.medals : null);
    const board = this.race.getLeaderboard(mapId, droneId, activeCourseId);

    // 0. Active Course & Custom Track Selector
    if (this.courseStore) {
      const courseBox = document.createElement('div');
      courseBox.className = 'subpanel';
      const cTitle = document.createElement('div');
      cTitle.className = 'subpanel-title';
      cTitle.innerHTML = `<span>Active Course (${MAPS[mapId]?.shortName})</span><span>${activeCourse?.name || 'Official Course'}</span>`;
      courseBox.appendChild(cTitle);

      const savedList = this.courseStore.listCourses(mapId);
      const row = document.createElement('div');
      row.className = 'btn-row';

      const sel = document.createElement('select');
      sel.className = 'editor-select';
      sel.innerHTML =
        '<option value="official">Official Course</option>' +
        savedList.map((c) => `<option value="${c.id}">${c.name} (${c.gates.length}G)</option>`).join('');
      sel.value = activeCourseId;
      sel.addEventListener('change', () => {
        this.audio?.playUiClick(true);
        if (this.onSelectCourse) this.onSelectCourse(sel.value);
        this._buildCustomPanel();
      });

      const edBtn = document.createElement('button');
      edBtn.type = 'button';
      edBtn.className = 'setting-action-btn';
      edBtn.textContent = 'Edit / Build Custom Track';
      edBtn.addEventListener('click', () => {
        this.audio?.playUiClick(true);
        if (this.onOpenEditor) this.onOpenEditor();
      });

      row.append(sel, edBtn);
      courseBox.appendChild(row);
      this.customEl.appendChild(courseBox);
    }

    // 1. Medals & Top-5 Local Leaderboard
    const lbBox = document.createElement('div');
    lbBox.className = 'subpanel';

    const lbTitle = document.createElement('div');
    lbTitle.className = 'subpanel-title';
    lbTitle.innerHTML = `<span>Medals &amp; Top-5 Leaderboard</span><span>${MAPS[mapId]?.shortName}${activeCourse?.isCustom ? '*' : ''} / ${DRONE_CLASSES[droneId]?.shortName}</span>`;
    lbBox.appendChild(lbTitle);

    const medals = document.createElement('div');
    medals.className = 'medal-strip';
    medals.innerHTML =
      `<span class="medal-badge gold">GOLD ${formatLapTime(targets.gold)}</span>` +
      `<span class="medal-badge silver">SILVER ${formatLapTime(targets.silver)}</span>` +
      `<span class="medal-badge bronze">BRONZE ${formatLapTime(targets.bronze)}</span>`;
    lbBox.appendChild(medals);

    if (board.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'subpanel-note';
      empty.textContent = 'No completed laps recorded yet for this map and drone class.';
      lbBox.appendChild(empty);
    } else {
      const table = document.createElement('table');
      table.className = 'lb-table';
      table.innerHTML =
        '<thead><tr><th>#</th><th>Lap Time</th><th>Mode</th><th>Medal</th></tr></thead>' +
        '<tbody>' +
        board
          .map(
            (entry, i) =>
              `<tr><td>${i + 1}</td><td>${formatLapTime(entry.lapMs)}</td><td>${String(entry.mode || 'angle').toUpperCase()}</td><td>${entry.medal ? entry.medal.toUpperCase() : '-'}</td></tr>`
          )
          .join('') +
        '</tbody>';
      lbBox.appendChild(table);
    }
    this.customEl.appendChild(lbBox);

    if (this.tricks) {
      const fsLinkBox = document.createElement('div');
      fsLinkBox.className = 'subpanel';
      const fsBest = this.tricks.getBestScore(mapId, droneId);
      const fsRow = document.createElement('div');
      fsRow.className = 'subpanel-title';
      fsRow.innerHTML = `<span>Freestyle Scoreboard (${MAPS[mapId]?.shortName} / ${DRONE_CLASSES[droneId]?.shortName})</span><span>BEST ${fsBest.toLocaleString()} PTS</span>`;
      const btnWrap = document.createElement('div');
      btnWrap.className = 'btn-row';
      const openFsBtn = document.createElement('button');
      openFsBtn.type = 'button';
      openFsBtn.className = 'setting-action-btn';
      openFsBtn.textContent = 'Open Freestyle Leaderboard';
      openFsBtn.addEventListener('click', () => {
        this.audio?.playUiClick(true);
        this.setTabById('freestyle');
      });
      btnWrap.appendChild(openFsBtn);
      fsLinkBox.append(fsRow, btnWrap);
      this.customEl.appendChild(fsLinkBox);
    }

    // 2. Friend Ghost Share Codes (Export + Import)
    const ghostBox = document.createElement('div');
    ghostBox.className = 'subpanel';

    const gTitle = document.createElement('div');
    gTitle.className = 'subpanel-title';
    const frLabel = this.ghost.hasFriend()
      ? `Friend: ${this.ghost.friendRecord.tag} (${formatLapTime(this.ghost.friendRecord.lapMs)})`
      : 'No Friend Ghost Loaded';
    gTitle.innerHTML = `<span>Friend Ghost Share Codes</span><span>${frLabel}</span>`;
    ghostBox.appendChild(gTitle);

    const exportRow = document.createElement('div');
    exportRow.className = 'btn-row';

    const tagInput = document.createElement('input');
    tagInput.type = 'text';
    tagInput.className = 'text-input';
    tagInput.style.width = '110px';
    tagInput.maxLength = 12;
    tagInput.placeholder = 'Your Tag';
    tagInput.value = this.ghostPilotTag;
    tagInput.addEventListener('input', () => {
      this.ghostPilotTag = tagInput.value.toUpperCase().slice(0, 12);
    });

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'setting-action-btn';
    copyBtn.textContent = 'Copy My Best Ghost Code';
    copyBtn.addEventListener('click', async () => {
      this.audio?.playUiClick(true);
      const code = this.ghost.exportBestShareCode(this.ghostPilotTag || 'PILOT');
      if (!code) {
        this.ghostStatusMsg = 'Complete at least one lap on this map & drone to export a ghost.';
        this._buildCustomPanel();
        return;
      }
      codeArea.value = code;
      try {
        await navigator.clipboard.writeText(code);
        this.ghostStatusMsg = `Copied ${code.length}-char share code to clipboard.`;
      } catch {
        codeArea.select();
        this.ghostStatusMsg = `Generated ${code.length}-char code below (select & copy).`;
      }
      statusEl.textContent = this.ghostStatusMsg;
    });

    const clearFrBtn = document.createElement('button');
    clearFrBtn.type = 'button';
    clearFrBtn.className = 'setting-action-btn warn';
    clearFrBtn.textContent = 'Clear Friend';
    clearFrBtn.addEventListener('click', () => {
      this.audio?.playUiClick();
      this.ghost.clearFriendGhost();
      this.ghostStatusMsg = 'Cleared friend ghost for this map and drone.';
      this._buildCustomPanel();
    });

    exportRow.append(tagInput, copyBtn, clearFrBtn);
    ghostBox.appendChild(exportRow);

    const codeArea = document.createElement('textarea');
    codeArea.className = 'text-input';
    codeArea.rows = 2;
    codeArea.placeholder = 'Paste a friend ghost share code starting with WS3G1:... here, then click Import';
    ghostBox.appendChild(codeArea);

    const importRow = document.createElement('div');
    importRow.className = 'btn-row';
    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'setting-action-btn';
    importBtn.textContent = 'Import Friend Ghost';
    importBtn.addEventListener('click', () => {
      this.audio?.playUiClick(true);
      try {
        const rec = this.ghost.importFriendShareCode(codeArea.value);
        this.ghostStatusMsg = `Imported ${rec.tag} (${formatLapTime(rec.lapMs)}) for ${MAPS[rec.mapId]?.name || rec.mapId} / ${DRONE_CLASSES[rec.droneId]?.shortName || rec.droneId}.`;
        this._buildCustomPanel();
      } catch (err) {
        this.ghostStatusMsg = `Import error: ${err.message}`;
        statusEl.textContent = this.ghostStatusMsg;
      }
    });
    importRow.appendChild(importBtn);
    ghostBox.appendChild(importRow);

    const statusEl = document.createElement('div');
    statusEl.className = 'subpanel-note';
    statusEl.style.color = this.ghostStatusMsg.startsWith('Import error')
      ? 'var(--danger)'
      : 'var(--cyan)';
    statusEl.textContent =
      this.ghostStatusMsg ||
      'Share codes are 100% offline text strings. Send your code to a friend on another Mac to race side by side.';
    ghostBox.appendChild(statusEl);

    this.customEl.appendChild(ghostBox);
  }

  _renderFreestyleCustomPanel() {
    if (!this.tricks) return;
    const mapId = this.settings.get('mapId');
    const droneId = this.settings.get('droneId');
    const board = this.tricks.getLeaderboard(mapId, droneId);
    const snap = this.tricks.getSnapshot();
    const prog = snap.career;

    // 1. Live Session KPIs
    const kpiGrid = document.createElement('div');
    kpiGrid.className = 'progress-kpi-grid';
    kpiGrid.id = 'freestyle-session-kpis';
    const kpis = [
      {
        label: 'Session Score',
        value: snap.sessionScore.toLocaleString(),
        sub: `${snap.sessionTricksCount} trick${snap.sessionTricksCount === 1 ? '' : 's'} landed`,
      },
      {
        label: 'Best Chain',
        value: snap.bestChainScore.toLocaleString(),
        sub: `Active mult ${snap.comboMultiplier.toFixed(1)}x`,
      },
      {
        label: 'Map / Class Best',
        value: snap.bestMapScore.toLocaleString(),
        sub: `${MAPS[mapId]?.shortName || mapId} / ${DRONE_CLASSES[droneId]?.shortName || droneId}`,
      },
      {
        label: 'Trick Bag',
        value: `${prog.masteredCount} / ${prog.totalTrickTypes}`,
        sub: `${prog.totalTricks} career tricks`,
      },
    ];
    for (const k of kpis) {
      const card = document.createElement('div');
      card.className = 'kpi-card';
      card.innerHTML =
        `<div class="kpi-label">${k.label}</div>` +
        `<div class="kpi-val">${k.value}</div>` +
        `<div class="kpi-sub">${k.sub}</div>`;
      kpiGrid.appendChild(card);
    }
    this.customEl.appendChild(kpiGrid);

    // 2. Per-(Map, Drone Class) Top-5 Freestyle Leaderboard
    const lbBox = document.createElement('div');
    lbBox.className = 'subpanel';
    lbBox.id = 'freestyle-leaderboard-panel';
    const lbTitle = document.createElement('div');
    lbTitle.className = 'subpanel-title';
    lbTitle.innerHTML = `<span>Freestyle Top-5 Leaderboard</span><span>${MAPS[mapId]?.shortName} / ${DRONE_CLASSES[droneId]?.shortName}</span>`;
    lbBox.appendChild(lbTitle);

    if (board.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'subpanel-note';
      empty.textContent =
        'No freestyle scores recorded yet for this map and drone class. Switch to Acro (1) and chain Power Loops, Split-S, Matty Flips, Trippy Flips, Trippy Spins, Jukes, and Inverted Hangs.';
      lbBox.appendChild(empty);
    } else {
      const table = document.createElement('table');
      table.className = 'lb-table';
      table.id = 'freestyle-leaderboard-table';
      table.innerHTML =
        '<thead><tr><th>#</th><th>Session Score</th><th>Best Chain</th><th>Tricks</th><th>Max Mult</th><th>Spawn</th></tr></thead>' +
        '<tbody>' +
        board
          .map(
            (e, i) =>
              `<tr><td>${i + 1}</td><td>${Number(e.score || 0).toLocaleString()}</td>` +
              `<td>${Number(e.bestChain || 0).toLocaleString()}</td>` +
              `<td>${e.tricksCount || 0}</td>` +
              `<td>${Number(e.maxMult || 1).toFixed(1)}x</td>` +
              `<td>${String(e.spawnMode || 'free').toUpperCase()}</td></tr>`
          )
          .join('') +
        '</tbody>';
      lbBox.appendChild(table);
    }
    this.customEl.appendChild(lbBox);

    // 3. All 7 Named Tricks Bag Breakdown
    const bagBox = document.createElement('div');
    bagBox.className = 'subpanel';
    bagBox.innerHTML =
      `<div class="subpanel-title"><span>Freestyle Trick Bag (7 Named Tricks)</span><span>${prog.masteredCount}/${prog.totalTrickTypes} LANDED</span></div>` +
      '<div class="trick-bag-grid">' +
      prog.trickBag
        .map(
          (t) =>
            `<div class="trick-bag-item${t.landed ? ' landed' : ''}">` +
            `<span class="trick-bag-name"><span class="trick-dot" style="background:${t.color}"></span>${t.name}</span>` +
            `<span class="trick-bag-meta">${t.count}x | BEST ${t.best}</span>` +
            '</div>'
        )
        .join('') +
      '</div>';
    this.customEl.appendChild(bagBox);
  }

  _renderProgressCustomPanel() {
    const summary = this.race.getProgressionSummary();
    const schoolItems = this.school ? this.school.getItems() : [];
    const schoolDone = this.school ? this.school.getCompletedCount() : 0;
    const schoolTotal = schoolItems.length || 8;
    const customTracksTotal = this.courseStore ? this.courseStore.getTotalCustomCourseCount() : 0;
    const fsProg = this.tricks ? this.tricks.getFreestyleProgressionSummary() : null;

    // 1. Career KPI summary strip
    const kpiGrid = document.createElement('div');
    kpiGrid.className = fsProg ? 'progress-kpi-grid five-col' : 'progress-kpi-grid';
    const kpis = [
      { label: 'Total Laps Flown', value: String(summary.totalLaps), sub: 'All maps & custom tracks' },
      {
        label: 'Maps Medaled',
        value: `${summary.mapsWithMedal} / ${summary.totalMaps}`,
        sub: `G:${summary.goldMaps}  S:${summary.silverMaps}  B:${summary.bronzeMaps}`,
      },
      {
        label: 'Flight School',
        value: `${schoolDone} / ${schoolTotal}`,
        sub: `${Math.round((schoolDone / Math.max(1, schoolTotal)) * 100)}% complete`,
      },
      {
        label: 'Class Medals',
        value: `${summary.totalClassMedals} / ${summary.maxClassMedals}`,
        sub: `${customTracksTotal} custom track${customTracksTotal === 1 ? '' : 's'} saved`,
      },
    ];
    if (fsProg) {
      kpis.push({
        label: 'Freestyle Career',
        value: `${fsProg.masteredCount} / ${fsProg.totalTrickTypes}`,
        sub: `${fsProg.totalTricks} tricks | Chain ${fsProg.bestSingleChain.toLocaleString()}`,
      });
    }
    for (const k of kpis) {
      const card = document.createElement('div');
      card.className = 'kpi-card';
      card.innerHTML =
        `<div class="kpi-label">${k.label}</div>` +
        `<div class="kpi-val">${k.value}</div>` +
        `<div class="kpi-sub">${k.sub}</div>`;
      kpiGrid.appendChild(card);
    }
    this.customEl.appendChild(kpiGrid);

    // 2. Per-Map Medals & Freestyle High Score Matrix (all 8 maps x 5 drone classes)
    const mapBox = document.createElement('div');
    mapBox.className = 'subpanel';
    const mapTitle = document.createElement('div');
    mapTitle.className = 'subpanel-title';
    mapTitle.innerHTML =
      '<span>Medals &amp; Freestyle Per Map (8 Maps x 5 Classes)</span><span>W / 3&quot; / 5&quot; / 7&quot; / X8</span>';
    mapBox.appendChild(mapTitle);

    const table = document.createElement('table');
    table.className = 'lb-table progress-table';
    table.innerHTML =
      '<thead><tr><th>Map</th><th>Best</th><th>Lap</th><th>FS Best</th><th>Classes</th><th>Laps</th><th></th></tr></thead>';
    const tbody = document.createElement('tbody');

    for (const row of summary.perMap) {
      const m = MAPS[row.mapId];
      const tr = document.createElement('tr');
      const customCount = this.courseStore ? this.courseStore.listCourses(row.mapId).length : 0;
      const medalHtml = row.bestMedal
        ? `<span class="medal-badge ${row.bestMedal}">${row.bestMedal.toUpperCase()}</span>`
        : '<span class="progress-none">--</span>';
      const fsBestVal = fsProg ? fsProg.bestByMap[row.mapId] || 0 : 0;
      const fsBestHtml = fsBestVal > 0 ? fsBestVal.toLocaleString() : '<span class="progress-none">--</span>';
      const pipsHtml = DRONE_CLASS_ORDER.map((cid) => {
        const cm = row.byClass[cid]?.medal || 'none';
        return `<span class="class-pip ${cm}" title="${DRONE_CLASSES[cid].name}: ${cm.toUpperCase()}">${CLASS_PIP_LABELS[cid] || cid}</span>`;
      }).join('');

      tr.innerHTML =
        `<td>${m?.name || row.mapId}${customCount ? ` <span class="progress-custom-tag">+${customCount}C</span>` : ''}</td>` +
        `<td>${medalHtml}</td>` +
        `<td>${formatLapTime(row.bestLapMs)}</td>` +
        `<td>${fsBestHtml}</td>` +
        `<td><div class="class-pip-row">${pipsHtml}</div></td>` +
        `<td>${row.laps}</td>` +
        '<td></td>';

      const flyBtn = document.createElement('button');
      flyBtn.type = 'button';
      flyBtn.className = 'setting-action-btn progress-fly-btn';
      flyBtn.textContent = 'Fly';
      flyBtn.addEventListener('click', () => {
        this.audio?.playUiClick(true);
        if (this.onApplyMap) {
          this.onApplyMap(row.mapId);
        } else {
          this.settings.set('mapId', row.mapId);
        }
        this.close();
      });
      tr.lastElementChild.appendChild(flyBtn);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    mapBox.appendChild(table);
    this.customEl.appendChild(mapBox);

    // 3. Freestyle Trick Mastery Board (7 Tricks)
    if (fsProg) {
      const trickBox = document.createElement('div');
      trickBox.className = 'subpanel';
      const tPct = Math.round((fsProg.masteredCount / Math.max(1, fsProg.totalTrickTypes)) * 100);
      trickBox.innerHTML =
        `<div class="subpanel-title"><span>Freestyle Trick Mastery</span><span>${fsProg.masteredCount}/${fsProg.totalTrickTypes} (${tPct}%) | ${fsProg.totalFreestyleScore.toLocaleString()} TOTAL PTS</span></div>` +
        `<div class="progress-bar-track"><div class="progress-bar-fill" style="width:${tPct}%"></div></div>` +
        '<div class="trick-bag-grid">' +
        fsProg.trickBag
          .map(
            (t) =>
              `<div class="trick-bag-item${t.landed ? ' landed' : ''}">` +
              `<span class="trick-bag-name"><span class="trick-dot" style="background:${t.color}"></span>${t.name}</span>` +
              `<span class="trick-bag-meta">${t.count}x | BEST ${t.best}</span>` +
              '</div>'
          )
          .join('') +
        '</div>';
      this.customEl.appendChild(trickBox);
    }

    // 4. Flight School 8-Milestone Completion Board
    const schoolBox = document.createElement('div');
    schoolBox.className = 'subpanel';
    const pct = Math.round((schoolDone / Math.max(1, schoolTotal)) * 100);
    schoolBox.innerHTML =
      `<div class="subpanel-title"><span>Flight School Completion</span><span>${schoolDone}/${schoolTotal} (${pct}%)</span></div>` +
      `<div class="progress-bar-track"><div class="progress-bar-fill" style="width:${pct}%"></div></div>` +
      '<div class="progress-school-grid">' +
      schoolItems
        .map(
          (it) =>
            `<div class="progress-school-item${it.done ? ' done' : ''}">` +
            `<span>${it.done ? '[x]' : '[ ]'} ${it.label}</span>` +
            `<span class="school-detail">${it.detail}</span>` +
            '</div>'
        )
        .join('') +
      '</div>';
    this.customEl.appendChild(schoolBox);

    if (this.descEl) {
      this.descEl.textContent =
        'Earn Gold, Silver, and Bronze medals across all 8 maps and 5 drone classes, master all 7 freestyle tricks, finish all 8 Flight School drills, and build custom tracks.';
    }
  }

  updateLivePanels(dt) {
    if (!this.open || TABS[this.activeTab]?.id !== 'controller') return;
    this._debugTick += dt;
    if (this._debugTick < 0.05) return;
    this._debugTick = 0;

    const snap = this.input.getDebugSnapshot();

    // Auto-refresh wizard UI when a stick step advances!
    const wizEl = document.getElementById('wiz-live-status');
    if (snap.wizard.active) {
      if (wizEl) {
        wizEl.textContent = snap.wizard.statusText;
      }
      if (this._lastWizStep !== snap.wizard.stepIdx) {
        this._lastWizStep = snap.wizard.stepIdx;
        this._buildCustomPanel();
        return;
      }
    } else {
      this._lastWizStep = -1;
    }

    const metaEl = document.getElementById('dbg-device-meta');
    if (metaEl) {
      metaEl.textContent =
        snap.backend === 'keyboard'
          ? 'No gamepad detected (wiggle stick or press button)'
          : `${snap.deviceName} (${snap.rawAxes.length} axes, ${snap.rawButtons.length} btns)`;
    }

    const mappedEl = document.getElementById('dbg-mapped');
    if (mappedEl) {
      const m = snap.mapped;
      mappedEl.textContent =
        `Mapped Mode 2 -> THR: ${(m.throttle * 100).toFixed(0)}% | ` +
        `YAW: ${m.yaw.toFixed(2)} | PIT: ${m.pitch.toFixed(2)} | ROL: ${m.roll.toFixed(2)}`;
    }

    const axesEl = document.getElementById('dbg-axes');
    if (axesEl) {
      if (snap.rawAxes.length === 0) {
        axesEl.innerHTML = '<div class="subpanel-note">Waiting for gamepad or WebHID axes...</div>';
      } else {
        axesEl.innerHTML = snap.rawAxes
          .slice(0, 10)
          .map((v, i) => {
            const clamped = Math.max(-1, Math.min(1, v));
            const left = clamped >= 0 ? 50 : 50 + clamped * 50;
            const width = Math.abs(clamped) * 50;
            return (
              `<div class="axis-meter">` +
              `<div class="axis-meter-head"><span>Axis ${i}</span><span>${clamped.toFixed(3)}</span></div>` +
              `<div class="axis-bar"><div class="axis-bar-center"></div>` +
              `<div class="axis-bar-fill" style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%"></div></div>` +
              `</div>`
            );
          })
          .join('');
      }
    }

    const btnsEl = document.getElementById('dbg-buttons');
    if (btnsEl) {
      btnsEl.innerHTML = snap.rawButtons
        .slice(0, 24)
        .map((p, i) => `<span class="btn-pill${p ? ' pressed' : ''}">B${i}</span>`)
        .join('');
    }

    const hexEl = document.getElementById('dbg-hid-hex');
    if (hexEl) {
      if (snap.webhid.connected) {
        hexEl.textContent = `WebHID ${snap.webhid.vendorHex}:${snap.webhid.productHex} (${snap.webhid.parseMode}, #${snap.webhid.reportCount}): ${snap.webhid.lastReportHex}`;
      } else if (snap.gamepads.length > 0) {
        hexEl.textContent = `Connected Gamepads: ${snap.gamepads.map((g) => `[${g.index}] ${g.id} (${g.mapping})`).join(' ; ')}`;
      } else {
        hexEl.textContent = '';
      }
    }
  }

  show() {
    this.open = true;
    if (this.overlay) this.overlay.hidden = false;
    this._rebuildTabView();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.input.cancelBindWizard();
    if (this.overlay) this.overlay.hidden = true;
    if (this.onClose) this.onClose();
  }

  toggle() {
    if (this.open) this.close();
    else this.show();
    return this.open;
  }

  handleNav(nav) {
    if (!this.open || !nav) return;

    if (nav.back) {
      this.audio?.playUiClick();
      this.close();
      return;
    }

    if (nav.tabPrev) {
      this.audio?.playUiClick();
      this.setTab(this.activeTab - 1);
      return;
    }
    if (nav.tabNext) {
      this.audio?.playUiClick();
      this.setTab(this.activeTab + 1);
      return;
    }

    if (!this.rows.length) return;

    if (nav.up) {
      this.audio?.playUiClick();
      this.selectedIndex = (this.selectedIndex - 1 + this.rows.length) % this.rows.length;
      this._updateSelectionVisuals(true);
    } else if (nav.down) {
      this.audio?.playUiClick();
      this.selectedIndex = (this.selectedIndex + 1) % this.rows.length;
      this._updateSelectionVisuals(true);
    }

    const row = this.rows[this.selectedIndex];
    if (!row) return;

    if (nav.left) {
      this._stepRow(row, -1);
      this.render();
    } else if (nav.right) {
      this._stepRow(row, 1);
      this.render();
    } else if (nav.confirm) {
      if (row.type === 'action') {
        this._activateRow(row);
      } else {
        this._stepRow(row, 1);
        this.render();
      }
    }
  }

  _activateRow(row) {
    this.audio?.playUiClick(true);
    if (row.key === '__reset') {
      this.settings.resetDefaults();
      this.render();
    } else if (row.key === '__resetSchool') {
      if (this.onResetSchool) this.onResetSchool();
    } else if (row.key === '__resetFreestyleSession') {
      if (this.onResetFreestyleSession) this.onResetFreestyleSession();
      this._buildCustomPanel();
    } else if (row.key === '__openEditor') {
      if (this.onOpenEditor) this.onOpenEditor();
    } else if (row.key === '__close') {
      this.close();
    }
  }

  _stepRow(row, dir) {
    this.audio?.playUiClick();
    const curr = this.settings.get(row.key);
    if (row.type === 'bool') {
      this.settings.set(row.key, !curr);
    } else if (row.type === 'drone') {
      const idx = row.options.findIndex((o) => o.value === curr);
      const next = row.options[(idx + dir + row.options.length) % row.options.length];
      if (this.onApplyDrone) {
        this.onApplyDrone(next.value);
      } else {
        this.settings.selectDroneClass(next.value);
      }
    } else if (row.type === 'ratesPreset') {
      const selectable = row.options.filter((o) => o.value !== 'custom');
      const idx = Math.max(0, selectable.findIndex((o) => o.value === curr));
      const next = selectable[(idx + dir + selectable.length) % selectable.length];
      this.settings.selectRatesPreset(next.value);
    } else if (row.type === 'choice') {
      const idx = row.options.findIndex((o) => o.value === curr);
      const next = row.options[(idx + dir + row.options.length) % row.options.length];
      if (row.key === 'mapId' && this.onApplyMap) {
        this.onApplyMap(next.value);
      } else if (row.key === 'weatherMode' && this.onApplyWeather) {
        this.onApplyWeather(next.value);
      } else if (row.key === 'graphicsTier' && this.onApplyGraphicsTier) {
        this.onApplyGraphicsTier(next.value);
      } else {
        this.settings.set(row.key, next.value);
      }
    } else if (row.type === 'number') {
      const raw = curr + dir * row.step;
      const clamped = Math.max(row.min, Math.min(row.max, raw));
      const rounded = Math.round(clamped * 1000) / 1000;
      this.settings.set(row.key, rounded);
    }
  }

  render() {
    this.rows.forEach((row, index) => {
      const el = this.rowEls[index];
      if (!el || row.type === 'action') return;
      const valEl = el.querySelector('.setting-val');
      if (!valEl) return;

      const v = this.settings.get(row.key);
      if (row.type === 'bool') {
        valEl.textContent = v ? 'ON' : 'OFF';
        valEl.classList.toggle('on', Boolean(v));
      } else if (row.type === 'choice' || row.type === 'drone' || row.type === 'ratesPreset') {
        const opt = row.options.find((o) => o.value === v);
        valEl.textContent = opt ? opt.label : String(v);
        valEl.classList.remove('on');
      } else if (row.type === 'number') {
        valEl.textContent = row.format ? row.format(v) : String(v);
        valEl.classList.remove('on');
      }
    });

    this._updateSelectionVisuals(false);
    if (this.open && TABS[this.activeTab]?.id === 'flight') {
      this._renderFlightMapPreview();
    }
  }

  _updateSelectionVisuals(scrollIntoView = false) {
    this.rowEls.forEach((el, idx) => {
      const active = idx === this.selectedIndex;
      el.classList.toggle('selected', active);
      if (active && scrollIntoView) {
        el.scrollIntoView({ block: 'nearest' });
      }
    });

    const row = this.rows[this.selectedIndex];
    if (this.descEl && row) {
      const v = row.type === 'action' ? null : this.settings.get(row.key);
      this.descEl.textContent = row.desc ? row.desc(v) : '';
    }
  }
}
