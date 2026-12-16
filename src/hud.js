// Minimal dark telemetry HUD updater: keeps all v1 elements intact and adds
// map/drone pills, split delta readout, lap counter, ghost badge, dynamic hover mark,
// and compact persistent Flight School checklist.

import { getDroneClass } from './config.js';
import { getMapDef } from './maps.js';
import { formatLapTime, formatSplitDelta } from './race.js';

export class HudController {
  constructor() {
    this.elConnection = document.getElementById('hud-connection');
    this.elConnectionDot = document.getElementById('hud-connection-dot');
    this.elMode = document.getElementById('hud-mode');
    this.elCamera = document.getElementById('hud-camera');
    this.elMap = document.getElementById('hud-map');
    this.elDrone = document.getElementById('hud-drone');
    this.elSchoolBtn = document.getElementById('hud-school-btn');
    this.elAudioBtn = document.getElementById('hud-audio-btn');

    this.elGate = document.getElementById('hud-gate');
    this.elLapNum = document.getElementById('hud-lap-num');
    this.elLapCurrent = document.getElementById('hud-lap-current');
    this.elLapBest = document.getElementById('hud-lap-best');
    this.elSplitDelta = document.getElementById('hud-split-delta');
    this.elGhostChip = document.getElementById('hud-ghost-status');

    this.elSpeed = document.getElementById('hud-speed');
    this.elThrottleFill = document.getElementById('hud-throttle-fill');
    this.elThrottleText = document.getElementById('hud-throttle-text');
    this.elHoverMark = document.getElementById('hud-hover-mark');
    this.elBanner = document.getElementById('hud-banner');
    this.elPause = document.getElementById('pause-overlay');
    this.elCrosshair = document.getElementById('fpv-reticle');
    this.elStickL = document.getElementById('stick-dot-left');
    this.elStickR = document.getElementById('stick-dot-right');

    this.elSchoolCard = document.getElementById('school-card');
    this.elSchoolList = document.getElementById('school-list');

    this._lastConnText = '';
    this._lastMode = '';
    this._lastCam = '';
    this._lastMap = '';
    this._lastDrone = '';
    this._lastGate = '';
    this._lastLapNum = '';
    this._lastBest = '';
    this._lastSchoolSig = '';
    this._lastAudioSig = '';
    this._lastGhostSig = '';
  }

  update({ inputState, physics, race, ghost, school, settings, cameraMode, paused, settingsOpen, audioMuted }) {
    // Connection chip (v1 preserved)
    const connText = inputState.controllerName;
    if (connText !== this._lastConnText) {
      this._lastConnText = connText;
      this.elConnection.textContent = connText;
      this.elConnectionDot.classList.toggle('connected', inputState.gamepadConnected);
    }

    // Mode pill (v1 preserved)
    const modeLabel = physics.mode === 'angle' ? 'ANGLE' : 'ACRO';
    if (modeLabel !== this._lastMode) {
      this._lastMode = modeLabel;
      this.elMode.textContent = modeLabel;
      this.elMode.dataset.mode = physics.mode;
    }

    // Camera pill (v1 preserved)
    const camLabel = cameraMode.toUpperCase();
    if (camLabel !== this._lastCam) {
      this._lastCam = camLabel;
      this.elCamera.textContent = camLabel;
      this.elCrosshair.hidden = cameraMode !== 'fpv';
    }

    // Map & Drone pills
    const mapDef = getMapDef(settings.mapId);
    const mapLabel = settings.spawnMode === 'free' ? `${mapDef.shortName} FREE` : mapDef.shortName;
    if (mapLabel !== this._lastMap && this.elMap) {
      this._lastMap = mapLabel;
      this.elMap.textContent = mapLabel;
    }

    const cls = getDroneClass(settings.droneId);
    if (cls.shortName !== this._lastDrone && this.elDrone) {
      this._lastDrone = cls.shortName;
      this.elDrone.textContent = cls.shortName;
      if (this.elHoverMark) {
        this.elHoverMark.style.bottom = `${Math.round(cls.hoverThrottle * 100)}%`;
      }
    }

    // Audio chip state
    const audioSig = audioMuted ? 'OFF' : 'ON';
    if (audioSig !== this._lastAudioSig && this.elAudioBtn) {
      this._lastAudioSig = audioSig;
      this.elAudioBtn.textContent = audioMuted ? 'SFX OFF' : 'SFX ON';
      this.elAudioBtn.classList.toggle('muted', audioMuted);
    }

    // Gate, Lap counter, Current, Best, Split Delta
    const gateLabel = `${race.nextGateIndex + 1} / ${race.gates.length}`;
    if (gateLabel !== this._lastGate) {
      this._lastGate = gateLabel;
      this.elGate.textContent = gateLabel;
    }

    const lapNumLabel = String(race.lapNumber);
    if (lapNumLabel !== this._lastLapNum && this.elLapNum) {
      this._lastLapNum = lapNumLabel;
      this.elLapNum.textContent = lapNumLabel;
    }

    this.elLapCurrent.textContent = race.lapRunning
      ? formatLapTime(race.currentLapMs)
      : '00:00.00';

    const bestLabel = formatLapTime(race.bestLapMs);
    if (bestLabel !== this._lastBest) {
      this._lastBest = bestLabel;
      this.elLapBest.textContent = bestLabel;
    }

    if (this.elSplitDelta) {
      if (race.splitFlashTimer > 0 && race.lastSplitDeltaMs !== null) {
        this.elSplitDelta.textContent = formatSplitDelta(race.lastSplitDeltaMs);
        this.elSplitDelta.className =
          race.lastSplitDeltaMs <= 0 ? 'split-delta faster' : 'split-delta slower';
        this.elSplitDelta.hidden = false;
      } else {
        this.elSplitDelta.hidden = true;
      }
    }

    if (this.elGhostChip) {
      const ghostSig = !settings.ghostEnabled
        ? 'OFF'
        : (ghost.hasGhost() ? (ghost.activePose.visible ? 'LIVE' : 'READY') : 'NONE');
      if (ghostSig !== this._lastGhostSig) {
        this._lastGhostSig = ghostSig;
        this.elGhostChip.textContent = `GHOST ${ghostSig}`;
        this.elGhostChip.dataset.state = ghostSig.toLowerCase();
      }
    }

    // Speed and throttle gauge (v1 preserved)
    const speedMs = physics.velocity.length();
    this.elSpeed.textContent = `${speedMs.toFixed(1)} m/s`;
    const thrPct = Math.round(physics.throttle * 100);
    this.elThrottleFill.style.height = `${thrPct}%`;
    this.elThrottleText.textContent = `${thrPct}%`;

    // Live Mode 2 stick preview dots (v1 preserved)
    const lx = inputState.yaw * 14;
    const ly = -(inputState.throttle * 2 - 1) * 14;
    const rx = inputState.roll * 14;
    const ry = -inputState.pitch * 14;
    this.elStickL.style.transform = `translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px)`;
    this.elStickR.style.transform = `translate(${rx.toFixed(1)}px, ${ry.toFixed(1)}px)`;

    // Flight School compact checklist
    const items = school.getItems();
    const doneCount = school.getCompletedCount();
    const schoolSig = `${settings.showSchool}|${doneCount}|${items.map((i) => `${i.done}:${i.detail}`).join(',')}`;
    if (schoolSig !== this._lastSchoolSig) {
      this._lastSchoolSig = schoolSig;
      if (this.elSchoolBtn) {
        this.elSchoolBtn.textContent = `SCHOOL ${doneCount}/${items.length}`;
      }
      if (this.elSchoolCard) {
        this.elSchoolCard.hidden = !settings.showSchool;
      }
      if (this.elSchoolList && settings.showSchool) {
        this.elSchoolList.innerHTML = items
          .map(
            (item) =>
              `<li class="school-item${item.done ? ' done' : ''}">` +
              `<span class="school-check">${item.done ? '[x]' : '[ ]'}</span>` +
              `<span class="school-label">${item.label}</span>` +
              `<span class="school-detail">${item.detail}</span>` +
              `</li>`
          )
          .join('');
      }
    }

    // Status banner (v1 crash auto-reset or gate/lap/school toast)
    if (physics.crashed) {
      this.elBanner.textContent = `Crashed, resetting (${physics.autoResetTimer.toFixed(1)}s) or press R / Square`;
      this.elBanner.classList.add('visible', 'warn');
    } else if (race.flashTimer > 0 && race.lastEventText) {
      this.elBanner.textContent = race.lastEventText;
      this.elBanner.classList.add('visible');
      this.elBanner.classList.remove('warn');
    } else {
      this.elBanner.classList.remove('visible', 'warn');
    }

    // Pause overlay (hidden when settings overlay is open so modals never stack awkwardly)
    this.elPause.hidden = !paused || settingsOpen;
  }
}
