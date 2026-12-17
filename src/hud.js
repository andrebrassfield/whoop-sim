// Dark aviation telemetry HUD controller for Whoop Sim v6:
// Preserves all v1-v5 HUD elements, supports hiding the flight HUD cleanly via I
// without deleting nodes, hides the FPV static-noise canvas on Fast tier, and
// manages Freestyle combo feed, battery sag, link quality, Replay, and Photo Mode.

import { getDroneClass } from './config.js';
import { getMapDef } from './maps.js';
import { formatLapTime, formatSplitDelta } from './race.js';

export class HudController {
  constructor() {
    this.elHud = document.getElementById('hud');
    this.elStaticCanvas = document.getElementById('fpv-static-canvas');
    this.staticCtx = this.elStaticCanvas ? this.elStaticCanvas.getContext('2d') : null;
    this.staticImg = this.staticCtx
      ? this.staticCtx.createImageData(this.elStaticCanvas.width, this.elStaticCanvas.height)
      : null;
    this.elSplitFlash = document.getElementById('split-flash-overlay');

    this.elConnection = document.getElementById('hud-connection');
    this.elConnectionDot = document.getElementById('hud-connection-dot');
    this.elMode = document.getElementById('hud-mode');
    this.elCamera = document.getElementById('hud-camera');
    this.elMap = document.getElementById('hud-map');
    this.elDrone = document.getElementById('hud-drone');
    this.elSchoolBtn = document.getElementById('hud-school-btn');
    this.elFreestyleBtn = document.getElementById('hud-freestyle-btn');
    this.elOsdBtn = document.getElementById('hud-osd-btn');
    this.elAudioBtn = document.getElementById('hud-audio-btn');

    this.elFreestyleFeed = document.getElementById('freestyle-feed');
    this.elFsSessionScore = document.getElementById('fs-session-score');
    this.elFsComboMult = document.getElementById('fs-combo-mult');
    this.elFsBestChain = document.getElementById('fs-best-chain');
    this.elFsComboBarTrack = document.getElementById('fs-combo-bar-track');
    this.elFsComboBarFill = document.getElementById('fs-combo-bar-fill');
    this.elFsComboStatus = document.getElementById('fs-combo-status');
    this.elFsTrickList = document.getElementById('fs-trick-list');

    this.elGate = document.getElementById('hud-gate');
    this.elLapNum = document.getElementById('hud-lap-num');
    this.elLapCurrent = document.getElementById('hud-lap-current');
    this.elLapBest = document.getElementById('hud-lap-best');
    this.elMedal = document.getElementById('hud-medal');
    this.elBattery = document.getElementById('hud-battery');
    this.elLink = document.getElementById('hud-link');
    this.elSplitDelta = document.getElementById('hud-split-delta');
    this.elGhostChip = document.getElementById('hud-ghost-status');

    this.elSpeed = document.getElementById('hud-speed');
    this.elThrottleFill = document.getElementById('hud-throttle-fill');
    this.elThrottleText = document.getElementById('hud-throttle-text');
    this.elHoverMark = document.getElementById('hud-hover-mark');
    this.elBanner = document.getElementById('hud-banner');
    this.elPause = document.getElementById('pause-overlay');
    this.elPauseMapBadge = document.getElementById('pause-map-badge');
    this.elCrosshair = document.getElementById('fpv-reticle');
    this.elStickL = document.getElementById('stick-dot-left');
    this.elStickR = document.getElementById('stick-dot-right');

    this.elSchoolCard = document.getElementById('school-card');
    this.elSchoolList = document.getElementById('school-list');

    this.elReplayOverlay = document.getElementById('replay-overlay');
    this.elReplayPlay = document.getElementById('btn-replay-play');
    this.elReplayScrub = document.getElementById('replay-scrub');
    this.elReplayTime = document.getElementById('replay-time');
    this.elReplaySpeed = document.getElementById('btn-replay-speed');
    this.elReplayCam = document.getElementById('btn-replay-cam');
    this.elReplayOsd = document.getElementById('btn-replay-osd');

    this.elPhotoOverlay = document.getElementById('photo-overlay');
    this.elPhotoToolbar = document.getElementById('photo-toolbar');

    this.staticBurst = 0;
    this.splitFlashTimer = 0;
    this.splitFlashKind = '';
    this._noiseSeed = 4242;
    this._noiseFrameToggle = 0;

    this._lastConnText = '';
    this._lastMode = '';
    this._lastCam = '';
    this._lastMap = '';
    this._lastDrone = '';
    this._lastGate = '';
    this._lastLapNum = '';
    this._lastBest = '';
    this._lastMedal = '';
    this._lastSchoolSig = '';
    this._lastAudioSig = '';
    this._lastGhostSig = '';
    this._lastFsBtnSig = '';
    this._lastFsFeedSig = '';
    this._lastOsdSig = '';
  }

  triggerStaticBurst(amount = 0.85) {
    this.staticBurst = Math.min(1, Math.max(this.staticBurst, amount));
  }

  triggerSplitFlash(kind = 'neutral') {
    this.splitFlashKind = kind;
    this.splitFlashTimer = 0.28;
    if (this.elSplitFlash) {
      this.elSplitFlash.className = kind;
    }
  }

  // Immediate chip sync when Settings changes map, weather, or drone class while panel is open
  syncContextChips({ settings, race, tricks, activeCourseName }) {
    if (!settings) return;
    const mapDef = getMapDef(settings.mapId);
    const customMark = activeCourseName && activeCourseName !== 'Official Course' ? '*' : '';
    const mapLabel =
      settings.spawnMode === 'free'
        ? `${mapDef.shortName}${customMark} FREE`
        : `${mapDef.shortName}${customMark}`;
    if (this.elMap) {
      this._lastMap = mapLabel;
      this.elMap.textContent = mapLabel;
    }
    if (this.elPauseMapBadge) {
      this.elPauseMapBadge.textContent = customMark
        ? `${mapDef.name.toUpperCase()} (${activeCourseName})`
        : mapDef.name.toUpperCase();
    }

    const cls = getDroneClass(settings.droneId);
    if (this.elDrone) {
      this._lastDrone = cls.shortName;
      this.elDrone.textContent = cls.shortName;
    }
    if (this.elHoverMark) {
      this.elHoverMark.style.bottom = `${Math.round(cls.hoverThrottle * 100)}%`;
    }

    if (race && this.elGate) {
      const gateLabel = `${race.nextGateIndex + 1} / ${race.gates.length}`;
      this._lastGate = gateLabel;
      this.elGate.textContent = gateLabel;
    }
    if (race && this.elLapBest) {
      const bestLabel = formatLapTime(race.bestLapMs);
      this._lastBest = bestLabel;
      this.elLapBest.textContent = bestLabel;
    }
    if (race && this.elMedal) {
      const medal = race.getBestMedal() || 'none';
      this._lastMedal = medal;
      if (medal === 'none') {
        this.elMedal.hidden = true;
      } else {
        this.elMedal.hidden = false;
        this.elMedal.textContent = medal.toUpperCase();
        this.elMedal.className = `medal-badge ${medal}`;
      }
    }
    if (tricks && this.elFreestyleBtn) {
      const score = tricks.sessionScore;
      const lbl = `FS ${score.toLocaleString()}`;
      this._lastFsBtnSig = `${lbl}|0`;
      this.elFreestyleBtn.textContent = lbl;
      this.elFreestyleBtn.classList.remove('combo-hot');
    }
    const osdOn = settings.blackboxOsdEnabled !== false;
    this._lastOsdSig = osdOn ? 'ON' : 'OFF';
    if (this.elOsdBtn) {
      this.elOsdBtn.textContent = osdOn ? 'OSD ON' : 'OSD OFF';
      this.elOsdBtn.classList.toggle('osd-off', !osdOn);
    }
    if (this.elReplayOsd) {
      this.elReplayOsd.textContent = osdOn ? 'OSD ON' : 'OSD OFF';
      this.elReplayOsd.classList.toggle('osd-off', !osdOn);
    }
    if (this.elHud) {
      this.elHud.classList.toggle('hud-osd-active', osdOn);
      this.elHud.hidden = !settings.showFlightHud;
    }
    if (this.elStaticCanvas) {
      const isFast = settings.graphicsTier !== 'full';
      this.elStaticCanvas.hidden = isFast;
      if (isFast) this.elStaticCanvas.style.opacity = '0';
    }
  }

  _drawStaticOverlay(dt, intensity) {
    if (!this.elStaticCanvas || !this.staticCtx || !this.staticImg) return;
    if (intensity <= 0.015) {
      if (this.elStaticCanvas.style.opacity !== '0') {
        this.elStaticCanvas.style.opacity = '0';
      }
      return;
    }

    this.elStaticCanvas.style.opacity = Math.min(0.88, intensity).toFixed(2);
    this._noiseFrameToggle = (this._noiseFrameToggle + 1) % 2;
    if (this._noiseFrameToggle !== 0) return;

    const data = this.staticImg.data;
    let s = (this._noiseSeed + Math.floor(dt * 100000)) | 1;
    const len = data.length;
    const w = this.elStaticCanvas.width;
    const h = this.elStaticCanvas.height;
    const bandY = Math.floor(((s * 13) >>> 0) % h);
    const bandH = intensity > 0.35 ? 4 : 2;

    for (let y = 0; y < h; y += 1) {
      const inTear = y >= bandY && y < bandY + bandH;
      const rowOff = y * w * 4;
      for (let x = 0; x < w; x += 1) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        const v = inTear ? 225 : (s >>> 24);
        const o = rowOff + x * 4;
        data[o] = v;
        data[o + 1] = v;
        data[o + 2] = v;
        data[o + 3] = inTear ? 220 : v > 155 ? 165 : 55;
      }
    }
    this._noiseSeed = s;
    this.staticCtx.putImageData(this.staticImg, 0, 0);
  }

  update({
    dt = 0.016,
    inputState,
    physics,
    race,
    ghost,
    school,
    tricks,
    replay,
    settings,
    cameraMode,
    paused,
    settingsOpen,
    photoMode,
    photoHudHidden,
    editorActive,
    activeCourseName,
    audioMuted,
  }) {
    // Photo Mode, Replay, Track Editor, and showFlightHud=false hide the main flight HUD cleanly
    const showFlightHud = Boolean(settings?.showFlightHud);
    const hideMainHud = Boolean(photoMode || replay?.active || editorActive || !showFlightHud);
    if (this.elHud) this.elHud.hidden = hideMainHud;
    if (this.elPhotoOverlay) this.elPhotoOverlay.hidden = !photoMode;
    if (this.elPhotoToolbar) this.elPhotoToolbar.hidden = Boolean(photoHudHidden);
    if (this.elReplayOverlay) this.elReplayOverlay.hidden = !replay?.active;

    const isFastTier = settings?.graphicsTier !== 'full';
    if (this.elStaticCanvas) {
      this.elStaticCanvas.hidden = isFastTier;
      if (isFastTier && this.elStaticCanvas.style.opacity !== '0') {
        this.elStaticCanvas.style.opacity = '0';
      }
    }

    if (editorActive) {
      if (this.elCrosshair) this.elCrosshair.hidden = true;
      if (this.elBanner) this.elBanner.classList.remove('visible', 'warn');
      if (this.elPause) this.elPause.hidden = true;
      this._drawStaticOverlay(dt, 0);
      return;
    }

    const osdOn = settings?.blackboxOsdEnabled !== false;
    const osdSig = osdOn ? 'ON' : 'OFF';
    if (osdSig !== this._lastOsdSig) {
      this._lastOsdSig = osdSig;
      if (this.elOsdBtn) {
        this.elOsdBtn.textContent = osdOn ? 'OSD ON' : 'OSD OFF';
        this.elOsdBtn.classList.toggle('osd-off', !osdOn);
      }
      if (this.elReplayOsd) {
        this.elReplayOsd.textContent = osdOn ? 'OSD ON' : 'OSD OFF';
        this.elReplayOsd.classList.toggle('osd-off', !osdOn);
      }
      if (this.elHud) {
        this.elHud.classList.toggle('hud-osd-active', osdOn);
      }
    }

    // Replay bar updates
    if (replay?.active) {
      if (this.elReplayPlay) {
        this.elReplayPlay.textContent = replay.playing ? 'Pause' : 'Play';
      }
      if (this.elReplayScrub) {
        this.elReplayScrub.max = replay.duration.toFixed(2);
        this.elReplayScrub.value = replay.playTime.toFixed(2);
      }
      if (this.elReplayTime) {
        this.elReplayTime.textContent = `${replay.playTime.toFixed(1)}s / ${replay.duration.toFixed(1)}s`;
      }
      if (this.elReplaySpeed) {
        this.elReplaySpeed.textContent = `${replay.speed}x`;
      }
      if (this.elReplayCam) {
        this.elReplayCam.textContent = replay.cameraMode.toUpperCase();
      }
      if (this.elCrosshair) this.elCrosshair.hidden = replay.cameraMode !== 'fpv';
      this._drawStaticOverlay(dt, 0);
      return;
    }

    if (photoMode) {
      if (this.elCrosshair) this.elCrosshair.hidden = true;
      if (this.elBanner) this.elBanner.classList.remove('visible', 'warn');
      this._drawStaticOverlay(dt, 0);
      return;
    }

    // Decay FPV static burst & split flash
    if (isFastTier) {
      this.staticBurst = 0;
    } else {
      this.staticBurst = Math.max(0, this.staticBurst - dt * 1.85);
    }
    if (this.splitFlashTimer > 0) {
      this.splitFlashTimer = Math.max(0, this.splitFlashTimer - dt);
      if (this.splitFlashTimer <= 0 && this.elSplitFlash) {
        this.elSplitFlash.className = '';
      }
    }

    // Distance static + crash static overlay (Full tier only; static canvas hidden on Fast tier)
    let distStatic = 0;
    let lqPct = 99;
    if (settings.hudDistanceStatic && (!isFastTier || showFlightHud)) {
      const dist = physics.distanceFromLaunch || 0;
      const mapDef = getMapDef(settings.mapId);
      const span = Math.max(
        35,
        Math.hypot(
          mapDef.bounds.maxX - mapDef.bounds.minX,
          mapDef.bounds.maxZ - mapDef.bounds.minZ
        ) * 0.72
      );
      const ratio = Math.max(0, Math.min(1, (dist - span * 0.35) / (span * 0.65)));
      distStatic = !isFastTier && cameraMode === 'fpv' ? ratio * ratio * 0.32 : 0;
      lqPct = Math.max(42, Math.round(99 - ratio * 46));
    }
    if (!isFastTier) {
      const burstLevel = settings.crashFxEnabled ? this.staticBurst : 0;
      const totalStatic = paused || settingsOpen ? 0 : Math.min(0.88, Math.max(distStatic, burstLevel));
      this._drawStaticOverlay(dt, totalStatic);
    }

    if (this.elCrosshair) {
      this.elCrosshair.hidden = cameraMode !== 'fpv' || paused || settingsOpen;
    }

    if (!showFlightHud) {
      // Status banner and pause overlay stay outside #hud
      if (physics.crashed) {
        const target = race.lapRunning && race.lastPassedGateIndex >= 0 ? 'last gate' : 'pad';
        this.elBanner.textContent = `Crashed, respawning at ${target} (${physics.autoResetTimer.toFixed(1)}s) or press R`;
        this.elBanner.classList.add('visible', 'warn');
      } else if (race.flashTimer > 0 && race.lastEventText) {
        this.elBanner.textContent = race.lastEventText;
        this.elBanner.classList.add('visible');
        this.elBanner.classList.remove('warn');
      } else {
        this.elBanner.classList.remove('visible', 'warn');
      }
      this.elPause.hidden = !paused || settingsOpen;
      return;
    }

    // Connection chip
    const connText = inputState.controllerName;
    if (connText !== this._lastConnText) {
      this._lastConnText = connText;
      this.elConnection.textContent = connText;
      this.elConnectionDot.classList.toggle('connected', inputState.gamepadConnected);
    }

    // Mode pill
    const modeLabel = physics.mode === 'angle' ? 'ANGLE' : 'ACRO';
    if (modeLabel !== this._lastMode) {
      this._lastMode = modeLabel;
      this.elMode.textContent = modeLabel;
      this.elMode.dataset.mode = physics.mode;
    }

    // Camera pill
    const camLabel = cameraMode.toUpperCase();
    if (camLabel !== this._lastCam) {
      this._lastCam = camLabel;
      this.elCamera.textContent = camLabel;
    }

    // Map & Drone pills (star marks custom Track Editor course!)
    const mapDef = getMapDef(settings.mapId);
    const customMark = activeCourseName && activeCourseName !== 'Official Course' ? '*' : '';
    const mapLabel =
      settings.spawnMode === 'free'
        ? `${mapDef.shortName}${customMark} FREE`
        : `${mapDef.shortName}${customMark}`;
    if (mapLabel !== this._lastMap && this.elMap) {
      this._lastMap = mapLabel;
      this.elMap.textContent = mapLabel;
      if (this.elPauseMapBadge) {
        this.elPauseMapBadge.textContent =
          customMark ? `${mapDef.name.toUpperCase()} (${activeCourseName})` : mapDef.name.toUpperCase();
      }
    }

    const cls = getDroneClass(settings.droneId);
    if (cls.shortName !== this._lastDrone && this.elDrone) {
      this._lastDrone = cls.shortName;
      this.elDrone.textContent = cls.shortName;
      if (this.elHoverMark) {
        this.elHoverMark.style.bottom = `${Math.round(cls.hoverThrottle * 100)}%`;
      }
    }

    // Audio chip
    const audioSig = audioMuted ? 'OFF' : 'ON';
    if (audioSig !== this._lastAudioSig && this.elAudioBtn) {
      this._lastAudioSig = audioSig;
      this.elAudioBtn.textContent = audioMuted ? 'SFX OFF' : 'SFX ON';
      this.elAudioBtn.classList.toggle('muted', audioMuted);
    }

    // Gate, Lap, Current, Best, Medal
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

    this.elLapCurrent.textContent = race.lapRunning ? formatLapTime(race.currentLapMs) : '00:00.00';

    const bestLabel = formatLapTime(race.bestLapMs);
    if (bestLabel !== this._lastBest) {
      this._lastBest = bestLabel;
      this.elLapBest.textContent = bestLabel;
    }

    const medal = race.getBestMedal() || 'none';
    if (medal !== this._lastMedal && this.elMedal) {
      this._lastMedal = medal;
      if (medal === 'none') {
        this.elMedal.hidden = true;
      } else {
        this.elMedal.hidden = false;
        this.elMedal.textContent = medal.toUpperCase();
        this.elMedal.className = `medal-badge ${medal}`;
      }
    }

    // Cosmetic Battery Sag & Link Quality
    if (this.elBattery) {
      this.elBattery.hidden = !settings.hudBatterySag;
      if (settings.hudBatterySag) {
        const cells = cls.battery.cells;
        const vStr =
          cells === 1
            ? `${physics.batteryCellV.toFixed(2)}V 1S`
            : `${physics.batteryTotalV.toFixed(1)}V (${physics.batteryCellV.toFixed(2)}V)`;
        this.elBattery.textContent = physics.batteryLow ? `LOW ${vStr}` : vStr;
        this.elBattery.classList.toggle('warn', physics.batteryLow);
      }
    }
    if (this.elLink) {
      this.elLink.hidden = !settings.hudDistanceStatic;
      if (settings.hudDistanceStatic) {
        this.elLink.textContent = `LQ ${lqPct}%`;
        this.elLink.classList.toggle('warn', lqPct < 65);
      }
    }

    // Split delta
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

    // Ghost status chip (PB / Friend)
    if (this.elGhostChip) {
      let ghostSig = 'OFF';
      let ghostState = 'none';
      if (settings.ghostMode !== 'off') {
        const hasPB = ghost.hasPB();
        const hasFr = ghost.hasFriend();
        const live = ghost.activePose.visible || ghost.friendPose.visible;
        if (hasPB && hasFr && settings.ghostMode === 'both') {
          ghostSig = live ? 'PB+FR LIVE' : 'PB+FR READY';
          ghostState = 'live';
        } else if (hasFr && (settings.ghostMode === 'friend' || !hasPB)) {
          ghostSig = live ? `FR:${ghost.friendRecord.tag}` : `FR READY`;
          ghostState = 'friend';
        } else if (hasPB) {
          ghostSig = live ? 'PB LIVE' : 'PB READY';
          ghostState = 'live';
        } else {
          ghostSig = 'NONE';
          ghostState = 'none';
        }
      }
      if (ghostSig !== this._lastGhostSig) {
        this._lastGhostSig = ghostSig;
        this.elGhostChip.textContent = `GHOST ${ghostSig}`;
        this.elGhostChip.dataset.state = ghostState;
      }
    }

    // Speed and throttle gauge
    const speedMs = physics.velocity.length();
    this.elSpeed.textContent = `${speedMs.toFixed(1)} m/s`;
    const thrPct = Math.round(physics.throttle * 100);
    this.elThrottleFill.style.height = `${thrPct}%`;
    this.elThrottleText.textContent = `${thrPct}%`;

    // Live Mode 2 stick preview dots
    const lx = inputState.yaw * 14;
    const ly = -(inputState.throttle * 2 - 1) * 14;
    const rx = inputState.roll * 14;
    const ry = -inputState.pitch * 14;
    this.elStickL.style.transform = `translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px)`;
    this.elStickR.style.transform = `translate(${rx.toFixed(1)}px, ${ry.toFixed(1)}px)`;

    // Flight School 8-milestone checklist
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

    // Freestyle HUD chip & live combo feed
    if (tricks) {
      const sessScore = tricks.sessionScore;
      const comboActive = tricks.comboTimer > 0 && tricks.comboCount > 0;
      const fsBtnText = comboActive
        ? `FS ${sessScore.toLocaleString()} (${tricks.comboMultiplier.toFixed(1)}x)`
        : `FS ${sessScore.toLocaleString()}`;
      const fsBtnSig = `${fsBtnText}|${comboActive ? 1 : 0}`;
      if (fsBtnSig !== this._lastFsBtnSig && this.elFreestyleBtn) {
        this._lastFsBtnSig = fsBtnSig;
        this.elFreestyleBtn.textContent = fsBtnText;
        this.elFreestyleBtn.classList.toggle('combo-hot', comboActive);
      }

      const activeFeedCount = tricks.feed.reduce((acc, it) => acc + (it.active ? 1 : 0), 0);
      const showFeed =
        settings.spawnMode === 'free' ||
        settings.blackboxOsdEnabled ||
        comboActive ||
        activeFeedCount > 0 ||
        tricks.comboStatusTimer > 0 ||
        sessScore > 0;

      if (this.elFreestyleFeed) {
        this.elFreestyleFeed.hidden = !showFeed;
        if (showFeed) {
          if (this.elFsComboBarTrack && this.elFsComboBarFill) {
            this.elFsComboBarTrack.hidden = !comboActive;
            if (comboActive) {
              this.elFsComboBarFill.style.width = `${(tricks.comboTimeRatio * 100).toFixed(1)}%`;
            }
          }

          let feedItemsSig = '';
          for (let i = 0; i < tricks.feed.length; i += 1) {
            const it = tricks.feed[i];
            if (it.active) feedItemsSig += `${it.seq},`;
          }
          const statusActive = tricks.comboStatusTimer > 0 ? `${tricks.comboStatusKind}:${tricks.comboStatusText}` : '';
          const fsSig = `${sessScore}|${tricks.effectiveBestChain}|${tricks.comboMultiplier.toFixed(2)}|${comboActive ? 1 : 0}|${statusActive}|${feedItemsSig}`;

          if (fsSig !== this._lastFsFeedSig) {
            this._lastFsFeedSig = fsSig;
            if (this.elFsSessionScore) {
              this.elFsSessionScore.textContent = sessScore.toLocaleString();
            }
            if (this.elFsComboMult) {
              this.elFsComboMult.textContent = comboActive
                ? `${tricks.comboMultiplier.toFixed(1)}x (${tricks.comboCount})`
                : `${tricks.comboMultiplier.toFixed(1)}x`;
              this.elFsComboMult.classList.toggle('hot', comboActive && tricks.comboMultiplier > 1.0);
            }
            if (this.elFsBestChain) {
              this.elFsBestChain.textContent = comboActive
                ? `CHAIN ${tricks.activeChainScore.toLocaleString()}`
                : `BEST CHAIN ${tricks.effectiveBestChain.toLocaleString()}`;
            }
            if (this.elFsComboStatus) {
              if (statusActive) {
                this.elFsComboStatus.hidden = false;
                this.elFsComboStatus.textContent = tricks.comboStatusText;
                this.elFsComboStatus.className = `fs-combo-status ${tricks.comboStatusKind}`;
              } else {
                this.elFsComboStatus.hidden = true;
              }
            }
            if (this.elFsTrickList) {
              let html = '';
              for (let i = 0; i < tricks.feed.length; i += 1) {
                const it = tricks.feed[i];
                if (!it.active) continue;
                const prox = it.riskBonus > 0 ? `<span class="fs-prox-tag">PROX +${it.riskBonus}</span>` : '';
                html +=
                  `<li class="fs-trick-item" style="border-left-color:${it.color}">` +
                  `<span class="fs-trick-name">${it.name}</span>` +
                  `<span class="fs-trick-tags">` +
                  `${prox}` +
                  `<span class="fs-grade grade-${it.grade}">${it.grade}</span>` +
                  `<span class="fs-pts">+${it.awardedScore}</span>` +
                  `</span></li>`;
              }
              this.elFsTrickList.innerHTML = html;
            }
          }
        }
      }
    }

    // Status banner
    if (physics.crashed) {
      const target = race.lapRunning && race.lastPassedGateIndex >= 0 ? 'last gate' : 'pad';
      this.elBanner.textContent = `Crashed, respawning at ${target} (${physics.autoResetTimer.toFixed(1)}s) or press R`;
      this.elBanner.classList.add('visible', 'warn');
    } else if (race.flashTimer > 0 && race.lastEventText) {
      this.elBanner.textContent = race.lastEventText;
      this.elBanner.classList.add('visible');
      this.elBanner.classList.remove('warn');
    } else {
      this.elBanner.classList.remove('visible', 'warn');
    }

    this.elPause.hidden = !paused || settingsOpen;
  }
}
