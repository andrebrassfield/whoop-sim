// Betaflight-style Blackbox Telemetry OSD for Whoop Sim v5.
// Renders zero-allocation 2D canvas dual stick traces (Throttle/Yaw + Pitch/Roll with fading trails),
// vertical throttle bar with hover marker, 3-axis gyro oscilloscope + bidirectional bars with peak
// markers, simulated PID-style error/P/I/D readout, and synced freestyle combo/session readout
// during both live flight and 60-second Replay playback.

import { getDroneClass } from './config.js';

const STICK_TRAIL_LEN = 38;
const GYRO_TRACE_LEN = 96;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function fmtSigned(v, width = 4) {
  const n = Math.round(v);
  const s = n >= 0 ? `+${n}` : `${n}`;
  return s.padStart(width, ' ');
}

export class BlackboxOsd {
  constructor() {
    this.elRoot = document.getElementById('blackbox-osd');
    this.elCanvas = document.getElementById('blackbox-osd-canvas');
    this.ctx = this.elCanvas ? this.elCanvas.getContext('2d') : null;

    this.elModeBadge = document.getElementById('bb-mode-badge');
    this.elSticksText = document.getElementById('bb-sticks-readout');
    this.elGyroText = document.getElementById('bb-gyro-readout');
    this.elPidText = document.getElementById('bb-pid-readout');
    this.elThrText = document.getElementById('bb-thr-readout');
    this.elComboStrip = document.getElementById('bb-combo-strip');

    // Logical canvas dimensions (scaled crisply by DPR once)
    this.logicalW = 760;
    this.logicalH = 112;
    this.dpr = 1;
    this._configureCanvas();

    // Pre-allocated ring buffers for live flight (zero per-frame allocations)
    this._liveStThr = new Float32Array(STICK_TRAIL_LEN);
    this._liveStYaw = new Float32Array(STICK_TRAIL_LEN);
    this._liveStPit = new Float32Array(STICK_TRAIL_LEN);
    this._liveStRol = new Float32Array(STICK_TRAIL_LEN);
    this._liveStIdx = 0;
    this._liveStCount = 0;
    this._liveStAccum = 0;

    this._liveGyRol = new Float32Array(GYRO_TRACE_LEN);
    this._liveGyPit = new Float32Array(GYRO_TRACE_LEN);
    this._liveGyYaw = new Float32Array(GYRO_TRACE_LEN);
    this._liveGyIdx = 0;
    this._liveGyCount = 0;
    this._liveGyAccum = 0;

    // Live decaying peak-hold markers (deg/s)
    this._peakRoll = 0;
    this._peakPitch = 0;
    this._peakYaw = 0;
    this._peakRollHold = 0;
    this._peakPitchHold = 0;
    this._peakYawHold = 0;

    // Reusable scratch window buffer for Replay scrubbing (zero allocations)
    this._replayWin = {
      stickCap: STICK_TRAIL_LEN,
      gyroCap: GYRO_TRACE_LEN,
      stThr: new Float32Array(STICK_TRAIL_LEN),
      stYaw: new Float32Array(STICK_TRAIL_LEN),
      stPit: new Float32Array(STICK_TRAIL_LEN),
      stRol: new Float32Array(STICK_TRAIL_LEN),
      stickCount: 0,
      gyRol: new Float32Array(GYRO_TRACE_LEN),
      gyPit: new Float32Array(GYRO_TRACE_LEN),
      gyYaw: new Float32Array(GYRO_TRACE_LEN),
      gyroCount: 0,
      peakRoll: 0,
      peakPitch: 0,
      peakYaw: 0,
      tricks: [null, null, null],
      trickCount: 0,
    };

    // Ordered flat scratch buffers for drawing live ring sequentially
    this._drawStThr = new Float32Array(STICK_TRAIL_LEN);
    this._drawStYaw = new Float32Array(STICK_TRAIL_LEN);
    this._drawStPit = new Float32Array(STICK_TRAIL_LEN);
    this._drawStRol = new Float32Array(STICK_TRAIL_LEN);
    this._drawGyRol = new Float32Array(GYRO_TRACE_LEN);
    this._drawGyPit = new Float32Array(GYRO_TRACE_LEN);
    this._drawGyYaw = new Float32Array(GYRO_TRACE_LEN);

    this._lastTextTick = 0;
    this._lastComboSig = '';
    this._lastOpacity = -1;
    this._lastVisible = false;

    // Latest snapshot for diagnostics
    this.lastTelemetry = {
      source: 'live',
      timeSec: 0,
      throttle: 0,
      yaw: 0,
      pitch: 0,
      roll: 0,
      gyroRollDeg: 0,
      gyroPitchDeg: 0,
      gyroYawDeg: 0,
      peakRollDeg: 0,
      peakPitchDeg: 0,
      peakYawDeg: 0,
      pidErrorRoll: 0,
      pidErrorPitch: 0,
      pidErrorYaw: 0,
      sessionScore: 0,
      comboMultiplier: 1.0,
    };
  }

  _configureCanvas() {
    if (!this.elCanvas || !this.ctx) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.elCanvas.width = Math.round(this.logicalW * this.dpr);
    this.elCanvas.height = Math.round(this.logicalH * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  clearLiveHistory() {
    this._liveStIdx = 0;
    this._liveStCount = 0;
    this._liveGyIdx = 0;
    this._liveGyCount = 0;
    this._peakRoll = 0;
    this._peakPitch = 0;
    this._peakYaw = 0;
    this._peakRollHold = 0;
    this._peakPitchHold = 0;
    this._peakYawHold = 0;
  }

  _pushLiveSample(dt, control, physics) {
    this._liveStAccum += dt;
    if (this._liveStAccum >= 1 / 40 || this._liveStCount === 0) {
      this._liveStAccum = 0;
      const i = this._liveStIdx;
      this._liveStThr[i] = control ? control.throttle : physics.throttle;
      this._liveStYaw[i] = control ? control.yaw : 0;
      this._liveStPit[i] = control ? control.pitch : 0;
      this._liveStRol[i] = control ? control.roll : 0;
      this._liveStIdx = (i + 1) % STICK_TRAIL_LEN;
      if (this._liveStCount < STICK_TRAIL_LEN) this._liveStCount += 1;
    }

    this._liveGyAccum += dt;
    if (this._liveGyAccum >= 1 / 40 || this._liveGyCount === 0) {
      this._liveGyAccum = 0;
      const j = this._liveGyIdx;
      this._liveGyRol[j] = physics.gyroRollDeg || 0;
      this._liveGyPit[j] = physics.gyroPitchDeg || 0;
      this._liveGyYaw[j] = physics.gyroYawDeg || 0;
      this._liveGyIdx = (j + 1) % GYRO_TRACE_LEN;
      if (this._liveGyCount < GYRO_TRACE_LEN) this._liveGyCount += 1;
    }

    // Update decaying peak-hold markers (hold 1.1s then decay smoothly)
    const ar = Math.abs(physics.gyroRollDeg || 0);
    const ap = Math.abs(physics.gyroPitchDeg || 0);
    const ay = Math.abs(physics.gyroYawDeg || 0);

    if (ar >= this._peakRoll) {
      this._peakRoll = ar;
      this._peakRollHold = 1.1;
    } else if (this._peakRollHold > 0) {
      this._peakRollHold = Math.max(0, this._peakRollHold - dt);
    } else {
      this._peakRoll = Math.max(ar, this._peakRoll - dt * 260);
    }

    if (ap >= this._peakPitch) {
      this._peakPitch = ap;
      this._peakPitchHold = 1.1;
    } else if (this._peakPitchHold > 0) {
      this._peakPitchHold = Math.max(0, this._peakPitchHold - dt);
    } else {
      this._peakPitch = Math.max(ap, this._peakPitch - dt * 260);
    }

    if (ay >= this._peakYaw) {
      this._peakYaw = ay;
      this._peakYawHold = 1.1;
    } else if (this._peakYawHold > 0) {
      this._peakYawHold = Math.max(0, this._peakYawHold - dt);
    } else {
      this._peakYaw = Math.max(ay, this._peakYaw - dt * 260);
    }
  }

  _copyRingLinear(src, idx, count, cap, dst) {
    const start = count < cap ? 0 : idx;
    for (let i = 0; i < count; i += 1) {
      dst[i] = src[(start + i) % cap];
    }
  }

  update({
    dt = 0.016,
    settings,
    inputState,
    physics,
    tricks,
    replay,
    paused,
    settingsOpen,
    photoMode,
    editorActive,
  }) {
    const enabled = settings?.blackboxOsdEnabled !== false;
    const isReplay = Boolean(replay?.active);

    // Keep live ring warm during active flight even when OSD is hidden so toggling K shows trails immediately
    if (!isReplay && !paused && !settingsOpen && !photoMode && !editorActive) {
      this._pushLiveSample(dt, inputState, physics);
    }

    const visible =
      enabled &&
      !editorActive &&
      !photoMode &&
      (!paused || isReplay) &&
      (!settingsOpen || isReplay);

    if (this.elRoot) {
      if (visible !== this._lastVisible) {
        this._lastVisible = visible;
        this.elRoot.hidden = !visible;
      }
      this.elRoot.classList.toggle('replay-mode', isReplay);

      const opacity = clamp(Number.isFinite(settings?.blackboxOsdOpacity) ? settings.blackboxOsdOpacity : 0.85, 0.25, 1.0);
      if (Math.abs(opacity - this._lastOpacity) > 0.002) {
        this._lastOpacity = opacity;
        this.elRoot.style.opacity = opacity.toFixed(2);
      }
    }

    if (!visible) return;

    const cls = getDroneClass(settings?.droneId || 'whoop');
    const maxRate = Math.max(400, settings?.pitchRollMax || cls.rates.pitchRollMax || 600);
    const maxYawRate = Math.max(300, settings?.yawMax || cls.rates.yawMax || 400);

    let thr, yaw, pit, rol, gRol, gPit, gYaw, eRol, ePit, eYaw;
    let pRol, pPit, pYaw, iRol, iPit, iYaw, dRol, dPit, dYaw;
    let pkR, pkP, pkY;
    let stThr, stYaw, stPit, stRol, stCount;
    let gyRol, gyPit, gyYaw, gyCount;
    let sessionScore, chainScore, comboMult, comboCount;

    if (isReplay) {
      const f = replay.frame;
      replay.sampleBlackboxWindow(this._replayWin);
      thr = f.stickThrottle;
      yaw = f.stickYaw;
      pit = f.stickPitch;
      rol = f.stickRoll;
      gRol = f.gyroRollDeg;
      gPit = f.gyroPitchDeg;
      gYaw = f.gyroYawDeg;
      eRol = f.pidErrorRoll;
      ePit = f.pidErrorPitch;
      eYaw = f.pidErrorYaw;
      pRol = f.pidPRoll;
      pPit = f.pidPPitch;
      pYaw = f.pidPYaw;
      iRol = f.pidIRoll;
      iPit = f.pidIPitch;
      iYaw = f.pidIYaw;
      dRol = f.pidDRoll;
      dPit = f.pidDPitch;
      dYaw = f.pidDYaw;
      pkR = this._replayWin.peakRoll;
      pkP = this._replayWin.peakPitch;
      pkY = this._replayWin.peakYaw;
      stThr = this._replayWin.stThr;
      stYaw = this._replayWin.stYaw;
      stPit = this._replayWin.stPit;
      stRol = this._replayWin.stRol;
      stCount = this._replayWin.stickCount;
      gyRol = this._replayWin.gyRol;
      gyPit = this._replayWin.gyPit;
      gyYaw = this._replayWin.gyYaw;
      gyCount = this._replayWin.gyroCount;
      sessionScore = f.sessionScore;
      chainScore = f.activeChainScore;
      comboMult = f.comboMultiplier;
      comboCount = f.comboCount;
    } else {
      thr = inputState ? inputState.throttle : physics.throttle;
      yaw = inputState ? inputState.yaw : 0;
      pit = inputState ? inputState.pitch : 0;
      rol = inputState ? inputState.roll : 0;
      gRol = physics.gyroRollDeg || 0;
      gPit = physics.gyroPitchDeg || 0;
      gYaw = physics.gyroYawDeg || 0;
      eRol = physics.pidErrorRoll || 0;
      ePit = physics.pidErrorPitch || 0;
      eYaw = physics.pidErrorYaw || 0;
      pRol = physics.pidPRoll || 0;
      pPit = physics.pidPPitch || 0;
      pYaw = physics.pidPYaw || 0;
      iRol = physics.pidIRoll || 0;
      iPit = physics.pidIPitch || 0;
      iYaw = physics.pidIYaw || 0;
      dRol = physics.pidDRoll || 0;
      dPit = physics.pidDPitch || 0;
      dYaw = physics.pidDYaw || 0;
      pkR = this._peakRoll;
      pkP = this._peakPitch;
      pkY = this._peakYaw;

      this._copyRingLinear(this._liveStThr, this._liveStIdx, this._liveStCount, STICK_TRAIL_LEN, this._drawStThr);
      this._copyRingLinear(this._liveStYaw, this._liveStIdx, this._liveStCount, STICK_TRAIL_LEN, this._drawStYaw);
      this._copyRingLinear(this._liveStPit, this._liveStIdx, this._liveStCount, STICK_TRAIL_LEN, this._drawStPit);
      this._copyRingLinear(this._liveStRol, this._liveStIdx, this._liveStCount, STICK_TRAIL_LEN, this._drawStRol);
      stThr = this._drawStThr;
      stYaw = this._drawStYaw;
      stPit = this._drawStPit;
      stRol = this._drawStRol;
      stCount = this._liveStCount;

      this._copyRingLinear(this._liveGyRol, this._liveGyIdx, this._liveGyCount, GYRO_TRACE_LEN, this._drawGyRol);
      this._copyRingLinear(this._liveGyPit, this._liveGyIdx, this._liveGyCount, GYRO_TRACE_LEN, this._drawGyPit);
      this._copyRingLinear(this._liveGyYaw, this._liveGyIdx, this._liveGyCount, GYRO_TRACE_LEN, this._drawGyYaw);
      gyRol = this._drawGyRol;
      gyPit = this._drawGyPit;
      gyYaw = this._drawGyYaw;
      gyCount = this._liveGyCount;

      sessionScore = tricks ? tricks.sessionScore : 0;
      chainScore = tricks ? (tricks.activeChainScore > 0 ? tricks.activeChainScore : tricks.effectiveBestChain) : 0;
      comboMult = tricks ? tricks.comboMultiplier : 1.0;
      comboCount = tricks ? tricks.comboCount : 0;
    }

    // Store snapshot for inspection
    const lt = this.lastTelemetry;
    lt.source = isReplay ? 'replay' : 'live';
    lt.timeSec = isReplay ? replay.playTime : physics.simTime;
    lt.throttle = thr;
    lt.yaw = yaw;
    lt.pitch = pit;
    lt.roll = rol;
    lt.gyroRollDeg = gRol;
    lt.gyroPitchDeg = gPit;
    lt.gyroYawDeg = gYaw;
    lt.peakRollDeg = pkR;
    lt.peakPitchDeg = pkP;
    lt.peakYawDeg = pkY;
    lt.pidErrorRoll = eRol;
    lt.pidErrorPitch = ePit;
    lt.pidErrorYaw = eYaw;
    lt.sessionScore = sessionScore;
    lt.comboMultiplier = comboMult;

    // Draw crisp Betaflight Blackbox 2D canvas
    this._drawCanvas({
      thr,
      yaw,
      pit,
      rol,
      hoverThr: cls.hoverThrottle,
      punchBoost: isReplay ? 0 : physics.punchBoost || 0,
      gRol,
      gPit,
      gYaw,
      pkR,
      pkP,
      pkY,
      maxRate,
      maxYawRate,
      eRol,
      ePit,
      eYaw,
      pRol,
      pPit,
      pYaw,
      iRol,
      iPit,
      iYaw,
      dRol,
      dPit,
      dYaw,
      stThr,
      stYaw,
      stPit,
      stRol,
      stCount,
      gyRol,
      gyPit,
      gyYaw,
      gyCount,
    });

    // Throttled DOM telemetry text strip (~20 Hz or immediately in Replay scrub!)
    this._lastTextTick += dt;
    if (isReplay || this._lastTextTick >= 0.05) {
      this._lastTextTick = 0;
      if (this.elModeBadge) {
        this.elModeBadge.textContent = isReplay
          ? `BLACKBOX REPLAY ${replay.playTime.toFixed(1)}s`
          : `BLACKBOX LIVE | ${physics.mode.toUpperCase()}`;
        this.elModeBadge.classList.toggle('replay', isReplay);
      }
      if (this.elThrText) {
        this.elThrText.textContent = `THR ${Math.round(thr * 100)}%`;
      }
      if (this.elSticksText) {
        this.elSticksText.textContent =
          `L(${(thr * 100).toFixed(0)}%,${yaw >= 0 ? '+' : ''}${yaw.toFixed(2)}) ` +
          `R(${pit >= 0 ? '+' : ''}${pit.toFixed(2)},${rol >= 0 ? '+' : ''}${rol.toFixed(2)})`;
      }
      if (this.elGyroText) {
        this.elGyroText.textContent =
          `GYRO R:${Math.round(gRol)}(pk ${Math.round(pkR)}) ` +
          `P:${Math.round(gPit)}(pk ${Math.round(pkP)}) ` +
          `Y:${Math.round(gYaw)}(pk ${Math.round(pkY)}) deg/s`;
      }
      if (this.elPidText) {
        this.elPidText.textContent =
          `PID ERR R:${Math.round(eRol)} P:${Math.round(ePit)} Y:${Math.round(eYaw)}`;
      }
      this._updateComboStrip(isReplay, sessionScore, chainScore, comboMult, comboCount, tricks);
    }
  }

  _updateComboStrip(isReplay, sessionScore, chainScore, comboMult, comboCount, tricks) {
    if (!this.elComboStrip) return;
    let recentStr = '';
    if (isReplay) {
      for (let i = 0; i < this._replayWin.trickCount; i += 1) {
        const ev = this._replayWin.tricks[i];
        if (!ev) continue;
        recentStr += `${ev.shortName} +${ev.awardedScore}${ev.riskBonus > 0 ? ' PROX' : ''} | `;
      }
    } else if (tricks) {
      let shown = 0;
      for (let i = 0; i < tricks.feed.length && shown < 2; i += 1) {
        const ev = tricks.feed[i];
        if (!ev.active) continue;
        recentStr += `${ev.shortName} +${ev.awardedScore}${ev.riskBonus > 0 ? ' PROX' : ''} | `;
        shown += 1;
      }
    }
    const text =
      `SCORE ${sessionScore.toLocaleString()} | CHAIN ${chainScore.toLocaleString()} (${comboMult.toFixed(1)}x` +
      `${comboCount > 0 ? ` x${comboCount}` : ''})` +
      (recentStr ? ` | ${recentStr.slice(0, -3)}` : '');

    if (text !== this._lastComboSig) {
      this._lastComboSig = text;
      this.elComboStrip.textContent = text;
    }
  }

  _drawStickBox(ctx, x, y, size, xVal, yVal, trailX, trailY, count, isLeft, hoverThr) {
    // Background & grid
    ctx.fillStyle = 'rgba(7, 11, 18, 0.84)';
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = 'rgba(164, 184, 212, 0.34)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);

    const cx = x + size * 0.5;
    const cy = y + size * 0.5;

    // Crosshair guides
    ctx.strokeStyle = 'rgba(164, 184, 212, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx, y + 2);
    ctx.lineTo(cx, y + size - 2);
    ctx.moveTo(x + 2, cy);
    ctx.lineTo(x + size - 2, cy);
    ctx.stroke();

    // Hover throttle horizontal tick on Left stick
    if (isLeft) {
      const hy = y + (1 - clamp(hoverThr, 0, 1)) * (size - 8) + 4;
      ctx.strokeStyle = 'rgba(245, 158, 66, 0.52)';
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(x + 4, hy);
      ctx.lineTo(x + size - 4, hy);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const pad = 6;
    const span = size - pad * 2;
    const toPxX = (v) => x + pad + (clamp(v, -1, 1) * 0.5 + 0.5) * span;
    const toPxY = (v) =>
      isLeft
        ? y + pad + (1 - clamp(v, 0, 1)) * span
        : y + pad + (1 - (clamp(v, -1, 1) * 0.5 + 0.5)) * span;

    // Fading stick trail
    if (count > 1) {
      for (let i = 1; i < count; i += 1) {
        const frac = i / count;
        ctx.strokeStyle = isLeft
          ? `rgba(46, 230, 197, ${(frac * 0.72).toFixed(2)})`
          : `rgba(245, 158, 66, ${(frac * 0.72).toFixed(2)})`;
        ctx.lineWidth = 1.1 + frac * 1.3;
        ctx.beginPath();
        ctx.moveTo(toPxX(trailX[i - 1]), toPxY(trailY[i - 1]));
        ctx.lineTo(toPxX(trailX[i]), toPxY(trailY[i]));
        ctx.stroke();
      }
    }

    // Current stick crosshair head
    const hx = toPxX(xVal);
    const hy = toPxY(yVal);
    const headColor = isLeft ? '#2ee6c5' : '#f59e42';
    ctx.fillStyle = headColor;
    ctx.beginPath();
    ctx.arc(hx, hy, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(hx, hy, 5.2, 0, Math.PI * 2);
    ctx.stroke();

    // Box label
    ctx.fillStyle = 'rgba(139, 155, 179, 0.85)';
    ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(isLeft ? 'THR / YAW' : 'PIT / ROL', x + 4, y + 10);
  }

  _drawCanvas(d) {
    const ctx = this.ctx;
    if (!ctx) return;

    const W = this.logicalW;
    const H = this.logicalH;
    ctx.clearRect(0, 0, W, H);

    // 1. Left Stick Box (Throttle / Yaw)
    const boxSize = 96;
    const boxY = 8;
    this._drawStickBox(ctx, 8, boxY, boxSize, d.yaw, d.thr, d.stYaw, d.stThr, d.stCount, true, d.hoverThr);

    // 2. Vertical Throttle Bar (right beside left stick)
    const barX = 114;
    const barW = 14;
    const barH = boxSize - 14;
    const barY = boxY + 14;
    ctx.fillStyle = 'rgba(7, 11, 18, 0.84)';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.strokeStyle = 'rgba(164, 184, 212, 0.34)';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX + 0.5, barY + 0.5, barW - 1, barH - 1);

    const fillH = clamp(d.thr, 0, 1) * (barH - 2);
    ctx.fillStyle = d.punchBoost > 0.04 ? '#f59e42' : '#2ee6c5';
    ctx.fillRect(barX + 1, barY + barH - 1 - fillH, barW - 2, fillH);

    // Hover throttle reference line
    const hoverLineY = barY + (1 - clamp(d.hoverThr, 0, 1)) * (barH - 2) + 1;
    ctx.fillStyle = '#e6edf7';
    ctx.fillRect(barX - 1, hoverLineY, barW + 2, 1.5);

    ctx.fillStyle = '#8b9bb3';
    ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('THR', barX - 2, boxY + 9);

    // 3. Center-Left: 3-Axis Scrolling Gyro Oscilloscope + Per-Axis Peak Bars
    const scopeX = 140;
    const scopeY = boxY;
    const scopeW = 248;
    const scopeH = 54;

    ctx.fillStyle = 'rgba(7, 11, 18, 0.84)';
    ctx.fillRect(scopeX, scopeY, scopeW, scopeH);
    ctx.strokeStyle = 'rgba(164, 184, 212, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(scopeX + 0.5, scopeY + 0.5, scopeW - 1, scopeH - 1);

    // Zero baseline
    const scopeMidY = scopeY + scopeH * 0.5;
    ctx.strokeStyle = 'rgba(164, 184, 212, 0.2)';
    ctx.beginPath();
    ctx.moveTo(scopeX + 1, scopeMidY);
    ctx.lineTo(scopeX + scopeW - 1, scopeMidY);
    ctx.stroke();

    // Draw scrolling gyro waveforms (Roll cyan, Pitch amber, Yaw magenta)
    const drawTrace = (arr, color, scaleMax) => {
      if (d.gyCount < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      const stepX = (scopeW - 4) / Math.max(1, GYRO_TRACE_LEN - 1);
      const startX = scopeX + scopeW - 2 - (d.gyCount - 1) * stepX;
      for (let i = 0; i < d.gyCount; i += 1) {
        const norm = clamp(arr[i] / scaleMax, -1, 1);
        const px = startX + i * stepX;
        const py = scopeMidY - norm * (scopeH * 0.44);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };
    drawTrace(d.gyRol, '#2ee6c5', d.maxRate);
    drawTrace(d.gyPit, '#f59e42', d.maxRate);
    drawTrace(d.gyYaw, '#ff5ec4', d.maxYawRate);

    ctx.fillStyle = 'rgba(139, 155, 179, 0.85)';
    ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`GYRO TRACE (+/-${Math.round(d.maxRate)} deg/s)`, scopeX + 4, scopeY + 10);

    // Bidirectional Gyro Rate Bars with Gold Peak Markers (below oscilloscope)
    const drawAxisBar = (rowIdx, label, val, peak, scaleMax, color) => {
      const ry = scopeY + scopeH + 6 + rowIdx * 12;
      const bx = scopeX + 16;
      const bw = 152;
      const bh = 8;

      ctx.fillStyle = color;
      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(label, scopeX + 2, ry + 7);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(bx, ry, bw, bh);

      const midX = bx + bw * 0.5;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(midX, ry, 1, bh);

      const norm = clamp(val / scaleMax, -1, 1);
      const fillW = Math.abs(norm) * (bw * 0.5);
      ctx.fillStyle = color;
      ctx.fillRect(norm >= 0 ? midX : midX - fillW, ry + 1, fillW, bh - 2);

      // Gold symmetric peak marker ticks
      const pkNorm = clamp(peak / scaleMax, 0, 1);
      if (pkNorm > 0.03) {
        const off = pkNorm * (bw * 0.5);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(midX + off - 1, ry, 2, bh);
        ctx.fillRect(midX - off - 1, ry, 2, bh);
      }

      ctx.fillStyle = '#e6edf7';
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(`${fmtSigned(val, 4)} / ${Math.round(peak)}`, bx + bw + 5, ry + 7);
    };

    drawAxisBar(0, 'R', d.gRol, d.pkR, d.maxRate, '#2ee6c5');
    drawAxisBar(1, 'P', d.gPit, d.pkP, d.maxRate, '#f59e42');
    drawAxisBar(2, 'Y', d.gYaw, d.pkY, d.maxYawRate, '#ff5ec4');

    // 4. Center-Right: Simulated Betaflight PID Error / P / I / D Readout Panel
    const pidX = 400;
    const pidY = boxY;
    const pidW = 248;
    const pidH = boxSize;

    ctx.fillStyle = 'rgba(7, 11, 18, 0.84)';
    ctx.fillRect(pidX, pidY, pidW, pidH);
    ctx.strokeStyle = 'rgba(164, 184, 212, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pidX + 0.5, pidY + 0.5, pidW - 1, pidH - 1);

    ctx.fillStyle = '#8b9bb3';
    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('PID TELEMETRY (DEG/S)', pidX + 7, pidY + 12);
    ctx.fillStyle = 'rgba(139, 155, 179, 0.8)';
    ctx.fillText('AX   ERR     P     I     D', pidX + 7, pidY + 26);

    const drawPidRow = (idx, tag, color, err, p, i, dv) => {
      const ty = pidY + 42 + idx * 17;
      const hotErr = Math.abs(err) > 75;
      ctx.fillStyle = color;
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(tag, pidX + 7, ty);

      ctx.fillStyle = hotErr ? '#f06565' : '#e6edf7';
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(fmtSigned(err, 4), pidX + 34, ty);

      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(fmtSigned(p, 4), pidX + 84, ty);
      ctx.fillText(fmtSigned(i, 4), pidX + 134, ty);
      ctx.fillText(fmtSigned(dv, 4), pidX + 184, ty);

      // Subtle error magnitude bar below row
      const errNorm = clamp(Math.abs(err) / 180, 0, 1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fillRect(pidX + 7, ty + 4, pidW - 14, 2);
      if (errNorm > 0.02) {
        ctx.fillStyle = hotErr ? '#f06565' : color;
        ctx.fillRect(pidX + 7, ty + 4, (pidW - 14) * errNorm, 2);
      }
    };

    drawPidRow(0, 'ROL', '#2ee6c5', d.eRol, d.pRol, d.iRol, d.dRol);
    drawPidRow(1, 'PIT', '#f59e42', d.ePit, d.pPit, d.iPit, d.dPit);
    drawPidRow(2, 'YAW', '#ff5ec4', d.eYaw, d.pYaw, d.iYaw, d.dYaw);

    // 5. Right Stick Box (Pitch / Roll)
    this._drawStickBox(ctx, W - boxSize - 8, boxY, boxSize, d.rol, d.pit, d.stRol, d.stPit, d.stCount, false, 0.5);
  }
}
