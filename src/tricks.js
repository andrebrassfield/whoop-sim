// Unified 120 Hz freestyle maneuver detector, quality scorer, combo chain engine,
// and persistent per-(map, drone class) Freestyle leaderboard for Whoop Sim v5.
// Also drives Flight School's Power Loop, Split-S, and 15s Acro Line milestones
// from this single maneuver telemetry pipeline (zero per-step allocations).

import * as THREE from 'three';
import { getDroneClass } from './config.js';
import { MAP_ORDER } from './maps.js';

const FREESTYLE_STORAGE_KEY_V5 = 'whoop_sim_v5_freestyle';
const MAX_LEADERBOARD = 5;
const COMBO_WINDOW_SEC = 5.5;
const FEED_MAX = 5;
const HIST_LEN = 24;
const HIST_STEP_SEC = 0.075; // ~1.8s lookback for entry heading & pre-maneuver yaw

export const TRICK_DEFS = {
  power_loop: {
    id: 'power_loop',
    numId: 1,
    name: 'Power Loop',
    shortName: 'PWR LOOP',
    baseScore: 300,
    color: '#2ee6c5',
    schoolKey: 'powerLoop',
    desc: 'Full 360 deg vertical pitch-back loop through inverted onto the same exit line.',
  },
  split_s: {
    id: 'split_s',
    numId: 2,
    name: 'Split-S',
    shortName: 'SPLIT-S',
    baseScore: 280,
    color: '#38bdf8',
    schoolKey: 'splitS',
    desc: 'Roll inverted at altitude, then pull a half-loop dive back to upright.',
  },
  matty_flip: {
    id: 'matty_flip',
    numId: 3,
    name: 'Matty Flip',
    shortName: 'MATTY FLIP',
    baseScore: 420,
    color: '#f59e42',
    schoolKey: null,
    desc: 'Backflip with a 180 deg yaw reversal so you exit facing your entry line.',
  },
  trippy_flip: {
    id: 'trippy_flip',
    numId: 4,
    name: 'Trippy Flip',
    shortName: 'TRIPPY FLIP',
    baseScore: 380,
    color: '#ff5ec4',
    schoolKey: null,
    desc: 'Coupled multi-axis 360+ flip combining pitch and roll/yaw through inverted.',
  },
  trippy_spin: {
    id: 'trippy_spin',
    numId: 5,
    name: 'Trippy Spin',
    shortName: 'TRIPPY SPIN',
    baseScore: 400,
    color: '#c084fc',
    schoolKey: null,
    desc: 'Sustained inverted yaw spin (270+ deg) while holding upside-down orbit.',
  },
  juke: {
    id: 'juke',
    numId: 6,
    name: 'Juke',
    shortName: 'JUKE',
    baseScore: 220,
    color: '#4ade80',
    schoolKey: null,
    desc: 'Rapid high-rate roll snap followed immediately by a sharp opposite roll reversal.',
  },
  inverted_hang: {
    id: 'inverted_hang',
    numId: 7,
    name: 'Inverted Hang',
    shortName: 'INV HANG',
    baseScore: 260,
    color: '#facc15',
    schoolKey: null,
    desc: 'Sustained controlled inverted hang (1.25s+) with a clean upright recovery.',
  },
};

export const TRICK_ORDER = [
  'power_loop',
  'split_s',
  'matty_flip',
  'trippy_flip',
  'trippy_spin',
  'juke',
  'inverted_hang',
];

export const TRICK_BY_NUM = [
  null,
  TRICK_DEFS.power_loop,
  TRICK_DEFS.split_s,
  TRICK_DEFS.matty_flip,
  TRICK_DEFS.trippy_flip,
  TRICK_DEFS.trippy_spin,
  TRICK_DEFS.juke,
  TRICK_DEFS.inverted_hang,
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function qualityGrade(completeness, smoothness, speedFactor, riskBonus) {
  const composite = completeness * 0.4 + smoothness * 0.35 + speedFactor * 0.25 + (riskBonus > 50 ? 0.12 : 0);
  if (composite >= 1.12) return 'S';
  if (composite >= 0.96) return 'A';
  if (composite >= 0.82) return 'B';
  return 'C';
}

export class TrickEngine {
  constructor(mapId = 'neon-bando', droneId = 'whoop', spawnMode = 'race') {
    this.mapId = mapId;
    this.droneId = droneId;
    this.spawnMode = spawnMode;
    this.store = this._loadStore();

    // Session state
    this.sessionId = '';
    this.sessionTricksTotal = 0;
    this.bestChainScore = 0;
    this.activeChainScore = 0;
    this.sessionTricksCount = 0;
    this.sessionMaxMult = 1.0;

    // Combo state
    this.comboTimer = 0;
    this.comboCount = 0;
    this.comboDistinctMask = 0;
    this.comboDistinctCount = 0;
    this.comboMultiplier = 1.0;
    this.lastTrickId = '';
    this.comboStatusText = '';
    this.comboStatusTimer = 0;
    this.comboStatusKind = 'neutral'; // 'neutral' | 'bank' | 'lost'

    // Recent trick feed (pre-allocated slots, zero per-step allocation)
    this._feedSeq = 0;
    this.feed = [];
    this._feedPool = [];
    for (let i = 0; i < FEED_MAX; i += 1) {
      this._feedPool.push({
        seq: 0,
        trickId: '',
        trickNumId: 0,
        name: '',
        shortName: '',
        color: '#2ee6c5',
        rawScore: 0,
        awardedScore: 0,
        multiplier: 1.0,
        comboCount: 1,
        distinctCount: 1,
        completeness: 1.0,
        smoothness: 1.0,
        speedFactor: 1.0,
        riskBonus: 0,
        proxDist: 99,
        grade: 'A',
        age: 0,
        maxAge: 4.8,
        active: false,
      });
    }

    // Scratch math objects (zero allocations in 120 Hz step)
    this._up = new THREE.Vector3();
    this._fwd = new THREE.Vector3();

    // Heading & cumulative yaw lookback ring buffer (1.8s at ~13.3 Hz)
    this._histFx = new Float32Array(HIST_LEN);
    this._histFz = new Float32Array(HIST_LEN);
    this._histYaw = new Float32Array(HIST_LEN);
    this._histT = new Float32Array(HIST_LEN);
    this._histIdx = 0;
    this._histCount = 0;
    this._histAccum = 0;
    this._simClock = 0;
    this._cumYaw = 0;

    // Angular jerk tracking for smoothness quality score
    this._prevWx = 0;
    this._prevWy = 0;
    this._prevWz = 0;
    this._smoothJerk = 0;

    // Global & per-trick cooldowns
    this._majorFlipCooldown = 0;
    this._cdPowerLoop = 0;
    this._cdSplitS = 0;
    this._cdMatty = 0;
    this._cdTrippyFlip = 0;
    this._cdTrippySpin = 0;
    this._cdJuke = 0;
    this._cdHang = 0;

    // Detector A: Power Loop / Matty Flip (vertical backflip + optional 180 yaw reversal)
    this._loopActive = false;
    this._loopPitch = 0;
    this._loopYaw = 0;
    this._loopPreYaw = 0;
    this._loopAbsRoll = 0;
    this._loopInverted = false;
    this._loopTimer = 0;
    this._loopStallTimer = 0;
    this._loopEntryFx = 0;
    this._loopEntryFz = -1;
    this._loopPeakSpeed = 0;
    this._loopMinDist = 99;
    this._loopJerkSum = 0;
    this._loopSamples = 0;

    // Detector B: Split-S (roll inverted at altitude -> pull half-loop dive)
    this._splitStage = 0; // 0: idle, 1: inverted after roll
    this._splitRollAccum = 0;
    this._splitRollWindow = 0;
    this._splitPitch = 0;
    this._splitTimer = 0;
    this._splitEntryY = 0;
    this._splitMinVy = 0;
    this._splitPeakSpeed = 0;
    this._splitMinDist = 99;
    this._splitJerkSum = 0;
    this._splitSamples = 0;

    // Detector C: Trippy Flip (multi-axis coupled 360+ flip)
    this._tfActive = false;
    this._tfAbsPitch = 0;
    this._tfSignedPitch = 0;
    this._tfAbsRoll = 0;
    this._tfAbsYaw = 0;
    this._tfTotalRot = 0;
    this._tfInverted = false;
    this._tfTimer = 0;
    this._tfPeakSpeed = 0;
    this._tfMinDist = 99;
    this._tfJerkSum = 0;
    this._tfSamples = 0;

    // Detector D: Trippy Spin (sustained inverted yaw spin)
    this._tsYawAccum = 0;
    this._tsYawSign = 0;
    this._tsTimer = 0;
    this._tsPeakSpeed = 0;
    this._tsMinDist = 99;
    this._tsJerkSum = 0;
    this._tsSamples = 0;

    // Detector E: Juke (rapid roll reversal)
    this._jukeStage = 0; // 0: idle, 1: first roll snap, 2: opposite reversal snap
    this._jukeSign = 0;
    this._jukeRoll1 = 0;
    this._jukePeak1 = 0;
    this._jukeRoll2 = 0;
    this._jukePeak2 = 0;
    this._jukeTimer = 0;
    this._jukeGapTimer = 0;
    this._jukeRevTimer = 0;
    this._jukePeakSpeed = 0;
    this._jukeMinDist = 99;
    this._jukeJerkSum = 0;
    this._jukeSamples = 0;

    // Detector F: Sustained Inverted Hang
    this._hangTimer = 0;
    this._hangEligible = false;
    this._hangAwarded = false;
    this._hangPeakSpeed = 0;
    this._hangMinDist = 99;
    this._hangJerkSum = 0;
    this._hangSamples = 0;

    // Detector G: Unified Flight School 15s fast Acro line
    this.acroLineStreak = 0;
    this.acroTurnAccum = 0;

    // Reusable per-step return object (zero allocations)
    this._stepOut = {
      trickFired: false,
      trickEvent: null,
      comboLost: false,
      comboBanked: false,
      maneuverPowerLoop: false,
      maneuverSplitS: false,
      maneuverAcroLine: false,
    };

    this.startNewSession(mapId, droneId, spawnMode);
  }

  _emptyStore() {
    const tricksLandedByType = {};
    const bestTrickScoreByType = {};
    for (const id of TRICK_ORDER) {
      tricksLandedByType[id] = 0;
      bestTrickScoreByType[id] = 0;
    }
    return {
      boards: {},
      career: {
        totalTricks: 0,
        totalFreestyleScore: 0,
        bestSingleChain: 0,
        bestSessionScore: 0,
        tricksLandedByType,
        bestTrickScoreByType,
        bestScoreByMap: {},
      },
    };
  }

  _loadStore() {
    const base = this._emptyStore();
    try {
      const raw = window.localStorage.getItem(FREESTYLE_STORAGE_KEY_V5);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return base;
      if (parsed.boards && typeof parsed.boards === 'object') {
        base.boards = parsed.boards;
      }
      if (parsed.career && typeof parsed.career === 'object') {
        const c = parsed.career;
        if (Number.isFinite(c.totalTricks)) base.career.totalTricks = Math.max(0, Math.floor(c.totalTricks));
        if (Number.isFinite(c.totalFreestyleScore)) {
          base.career.totalFreestyleScore = Math.max(0, Math.round(c.totalFreestyleScore));
        }
        if (Number.isFinite(c.bestSingleChain)) {
          base.career.bestSingleChain = Math.max(0, Math.round(c.bestSingleChain));
        }
        if (Number.isFinite(c.bestSessionScore)) {
          base.career.bestSessionScore = Math.max(0, Math.round(c.bestSessionScore));
        }
        if (c.tricksLandedByType && typeof c.tricksLandedByType === 'object') {
          for (const id of TRICK_ORDER) {
            if (Number.isFinite(c.tricksLandedByType[id])) {
              base.career.tricksLandedByType[id] = Math.max(0, Math.floor(c.tricksLandedByType[id]));
            }
          }
        }
        if (c.bestTrickScoreByType && typeof c.bestTrickScoreByType === 'object') {
          for (const id of TRICK_ORDER) {
            if (Number.isFinite(c.bestTrickScoreByType[id])) {
              base.career.bestTrickScoreByType[id] = Math.max(0, Math.round(c.bestTrickScoreByType[id]));
            }
          }
        }
        if (c.bestScoreByMap && typeof c.bestScoreByMap === 'object') {
          base.career.bestScoreByMap = { ...c.bestScoreByMap };
        }
      }
    } catch {
      // Ignore storage errors
    }
    return base;
  }

  _saveStore() {
    try {
      window.localStorage.setItem(FREESTYLE_STORAGE_KEY_V5, JSON.stringify(this.store));
    } catch {
      // Ignore quota errors
    }
  }

  _boardKey(mapId = this.mapId, droneId = this.droneId) {
    return `${mapId}__${droneId}`;
  }

  get sessionScore() {
    const effectiveBestChain = Math.max(this.bestChainScore, this.activeChainScore);
    return this.sessionTricksTotal + effectiveBestChain;
  }

  get effectiveBestChain() {
    return Math.max(this.bestChainScore, this.activeChainScore);
  }

  get comboTimeRatio() {
    return this.comboTimer > 0 ? clamp(this.comboTimer / COMBO_WINDOW_SEC, 0, 1) : 0;
  }

  isSplitSInverted() {
    return this._splitStage === 1;
  }

  setContext(mapId, droneId, spawnMode = this.spawnMode) {
    const contextChanged = mapId !== this.mapId || droneId !== this.droneId;
    this.spawnMode = spawnMode || this.spawnMode;
    if (contextChanged) {
      this._commitSessionToBoard();
      this.startNewSession(mapId, droneId, this.spawnMode);
    }
  }

  startNewSession(mapId = this.mapId, droneId = this.droneId, spawnMode = this.spawnMode) {
    this.mapId = mapId;
    this.droneId = droneId;
    this.spawnMode = spawnMode;
    this.sessionId = `s_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e5).toString(36)}`;

    this.sessionTricksTotal = 0;
    this.bestChainScore = 0;
    this.activeChainScore = 0;
    this.sessionTricksCount = 0;
    this.sessionMaxMult = 1.0;

    this._resetComboState();
    this.comboStatusText = '';
    this.comboStatusTimer = 0;
    this.comboStatusKind = 'neutral';
    this.feed.length = 0;
    for (let i = 0; i < this._feedPool.length; i += 1) {
      this._feedPool[i].active = false;
    }
    this._resetDetectors(true);
  }

  _resetComboState() {
    this.comboTimer = 0;
    this.comboCount = 0;
    this.comboDistinctMask = 0;
    this.comboDistinctCount = 0;
    this.comboMultiplier = 1.0;
    this.lastTrickId = '';
    this.activeChainScore = 0;
  }

  _resetDetectors(resetAcroLine = false) {
    this._loopActive = false;
    this._loopPitch = 0;
    this._loopYaw = 0;
    this._loopPreYaw = 0;
    this._loopAbsRoll = 0;
    this._loopInverted = false;
    this._loopTimer = 0;
    this._loopStallTimer = 0;
    this._loopSamples = 0;

    this._splitStage = 0;
    this._splitRollAccum = 0;
    this._splitRollWindow = 0;
    this._splitPitch = 0;
    this._splitTimer = 0;
    this._splitSamples = 0;

    this._tfActive = false;
    this._tfAbsPitch = 0;
    this._tfSignedPitch = 0;
    this._tfAbsRoll = 0;
    this._tfAbsYaw = 0;
    this._tfTotalRot = 0;
    this._tfInverted = false;
    this._tfTimer = 0;
    this._tfSamples = 0;

    this._tsYawAccum = 0;
    this._tsYawSign = 0;
    this._tsTimer = 0;
    this._tsSamples = 0;

    this._jukeStage = 0;
    this._jukeSign = 0;
    this._jukeRoll1 = 0;
    this._jukePeak1 = 0;
    this._jukeRoll2 = 0;
    this._jukePeak2 = 0;
    this._jukeTimer = 0;
    this._jukeGapTimer = 0;
    this._jukeRevTimer = 0;
    this._jukeSamples = 0;

    this._hangTimer = 0;
    this._hangEligible = false;
    this._hangAwarded = false;
    this._hangSamples = 0;

    this._histCount = 0;
    this._histIdx = 0;
    this._histAccum = 0;
    if (resetAcroLine) {
      this.acroLineStreak = 0;
      this.acroTurnAccum = 0;
    }
  }

  _recordHeadingSample(fx, fz) {
    const idx = this._histIdx;
    this._histFx[idx] = fx;
    this._histFz[idx] = fz;
    this._histYaw[idx] = this._cumYaw;
    this._histT[idx] = this._simClock;
    this._histIdx = (idx + 1) % HIST_LEN;
    if (this._histCount < HIST_LEN) this._histCount += 1;
  }

  _findPreYawHeading(currFx, currFz) {
    // Check if pilot executed a crisp ~180 deg yaw reversal (0.18s .. 1.25s prior) right before a backflip
    let bestYawDiff = 0;
    let bestFx = currFx;
    let bestFz = currFz;
    for (let i = 0; i < this._histCount; i += 1) {
      const slot = (this._histIdx - 1 - i + HIST_LEN) % HIST_LEN;
      const age = this._simClock - this._histT[slot];
      if (age < 0.18 || age > 1.25) continue;
      const yawDiff = this._cumYaw - this._histYaw[slot];
      if (Math.abs(yawDiff) > Math.abs(bestYawDiff)) {
        bestYawDiff = yawDiff;
        bestFx = this._histFx[slot];
        bestFz = this._histFz[slot];
      }
    }
    const preDot = currFx * bestFx + currFz * bestFz;
    if (Math.abs(bestYawDiff) >= 2.2 && preDot < -0.35) {
      this._loopEntryFx = bestFx;
      this._loopEntryFz = bestFz;
      this._loopPreYaw = bestYawDiff;
    } else {
      this._loopEntryFx = currFx;
      this._loopEntryFz = currFz;
      this._loopPreYaw = 0;
    }
  }

  _awardTrick(trickId, { completeness, avgJerk, peakSpeed, minDist, physics }) {
    const def = TRICK_DEFS[trickId];
    if (!def) return null;

    const cls = physics?.droneClass || getDroneClass(this.droneId);
    const comp = clamp(completeness, 0.55, 1.25);

    // Smoothness score: lower angular jerk per second yields cleaner execution
    const smoothNorm = clamp(1 - Math.max(0, avgJerk - 12) / 55, 0, 1);
    const smoothness = 0.72 + smoothNorm * 0.53; // [0.72 .. 1.25]

    // Speed factor scaled fairly to drone class top speed
    const refSpeed = 8.5 / (cls.medalTimeScale || 1.0);
    const speedFactor = clamp(0.82 + (peakSpeed / Math.max(4, refSpeed)) * 0.42, 0.82, 1.32);

    // Proximity risk bonus when flying close (< 2.8m) to obstacles, arches, walls, or rafters
    let riskBonus = 0;
    if (Number.isFinite(minDist) && minDist < 2.8) {
      const proxRatio = clamp((2.8 - minDist) / 2.25, 0, 1);
      riskBonus = Math.round(def.baseScore * 0.45 * proxRatio);
    }

    // Combo multiplier update: distinct tricks stack multiplier (+0.5x each distinct trick)
    const isRepeat = this.comboCount > 0 && this.lastTrickId === trickId;
    const bit = 1 << def.numId;
    if (this.comboTimer <= 0) {
      this.comboCount = 1;
      this.comboDistinctMask = bit;
      this.comboDistinctCount = 1;
      this.comboMultiplier = 1.0;
      this.activeChainScore = 0;
    } else {
      this.comboCount += 1;
      if ((this.comboDistinctMask & bit) === 0) {
        this.comboDistinctMask |= bit;
        this.comboDistinctCount += 1;
        this.comboMultiplier = Math.min(5.0, 1.0 + (this.comboDistinctCount - 1) * 0.5);
      } else if (this.comboCount >= 4 && this.comboCount % 3 === 0) {
        this.comboMultiplier = Math.min(5.0, this.comboMultiplier + 0.25);
      }
    }

    this.comboTimer = COMBO_WINDOW_SEC;
    this.lastTrickId = trickId;

    const repeatPenalty = isRepeat ? 0.78 : 1.0;
    const rawScore = Math.round(def.baseScore * comp * smoothness * speedFactor * repeatPenalty) + riskBonus;
    const awardedScore = Math.round(rawScore * this.comboMultiplier);
    const grade = qualityGrade(comp, smoothness, speedFactor, riskBonus);

    this.sessionTricksTotal += awardedScore;
    this.activeChainScore += awardedScore;
    this.sessionTricksCount += 1;
    if (this.comboMultiplier > this.sessionMaxMult) {
      this.sessionMaxMult = this.comboMultiplier;
    }

    // Update career stats immediately
    const c = this.store.career;
    c.totalTricks += 1;
    c.totalFreestyleScore += awardedScore;
    c.tricksLandedByType[trickId] = (c.tricksLandedByType[trickId] || 0) + 1;
    if (awardedScore > (c.bestTrickScoreByType[trickId] || 0)) {
      c.bestTrickScoreByType[trickId] = awardedScore;
    }
    if (this.activeChainScore > c.bestSingleChain) {
      c.bestSingleChain = this.activeChainScore;
    }

    this._commitSessionToBoard();

    // Populate pre-allocated feed entry (zero heap allocation!)
    this._feedSeq += 1;
    const slot = this._feedPool[(this._feedSeq - 1) % FEED_MAX];
    slot.seq = this._feedSeq;
    slot.trickId = trickId;
    slot.trickNumId = def.numId;
    slot.name = def.name;
    slot.shortName = def.shortName;
    slot.color = def.color;
    slot.rawScore = rawScore;
    slot.awardedScore = awardedScore;
    slot.multiplier = this.comboMultiplier;
    slot.comboCount = this.comboCount;
    slot.distinctCount = this.comboDistinctCount;
    slot.completeness = comp;
    slot.smoothness = smoothness;
    slot.speedFactor = speedFactor;
    slot.riskBonus = riskBonus;
    slot.proxDist = minDist;
    slot.grade = grade;
    slot.age = 0;
    slot.maxAge = 4.8;
    slot.active = true;

    // Maintain newest-first view in this.feed without reallocating objects
    const existingIdx = this.feed.indexOf(slot);
    if (existingIdx >= 0) this.feed.splice(existingIdx, 1);
    this.feed.unshift(slot);
    if (this.feed.length > FEED_MAX) this.feed.length = FEED_MAX;

    this._stepOut.trickFired = true;
    this._stepOut.trickEvent = slot;
    if (trickId === 'power_loop') this._stepOut.maneuverPowerLoop = true;
    if (trickId === 'split_s') this._stepOut.maneuverSplitS = true;

    return slot;
  }

  _bankActiveCombo(showNotice = true) {
    if (this.activeChainScore <= 0) {
      this._resetComboState();
      return false;
    }
    const banked = this.activeChainScore;
    const wasChain = this.comboCount >= 2;
    if (banked > this.bestChainScore) {
      this.bestChainScore = banked;
    }
    if (banked > this.store.career.bestSingleChain) {
      this.store.career.bestSingleChain = banked;
    }
    this._commitSessionToBoard();
    this._resetComboState();
    if (showNotice && wasChain) {
      this.comboStatusText = `CHAIN BANKED +${banked}`;
      this.comboStatusTimer = 1.9;
      this.comboStatusKind = 'bank';
    }
    return wasChain;
  }

  _breakActiveCombo() {
    const hadCombo = this.activeChainScore > 0;
    if (hadCombo) {
      this.comboStatusText = this.comboCount >= 2 ? `COMBO LOST (${this.comboMultiplier.toFixed(1)}x)` : 'CHAIN BROKEN';
      this.comboStatusTimer = 1.9;
      this.comboStatusKind = 'lost';
    }
    this._resetComboState();
    return hadCombo;
  }

  _commitSessionToBoard() {
    const score = this.sessionScore;
    if (score <= 0 || this.sessionTricksCount <= 0) return;

    const key = this._boardKey();
    const list = Array.isArray(this.store.boards[key]) ? this.store.boards[key] : [];
    const entry = {
      sessionId: this.sessionId,
      score,
      bestChain: this.effectiveBestChain,
      tricksCount: this.sessionTricksCount,
      maxMult: Math.round(this.sessionMaxMult * 10) / 10,
      spawnMode: this.spawnMode,
      ts: Date.now(),
    };

    const idx = list.findIndex((e) => e.sessionId === this.sessionId);
    if (idx >= 0) {
      if (score >= list[idx].score) {
        list[idx] = entry;
      }
    } else {
      list.push(entry);
    }

    list.sort((a, b) => b.score - a.score);
    if (list.length > MAX_LEADERBOARD) list.length = MAX_LEADERBOARD;
    this.store.boards[key] = list;

    const c = this.store.career;
    if (score > c.bestSessionScore) c.bestSessionScore = score;
    if (score > (c.bestScoreByMap[this.mapId] || 0)) {
      c.bestScoreByMap[this.mapId] = score;
    }
    this._saveStore();
  }

  // Called at 120 Hz inside physics substep loop (zero allocations!)
  step(dt, physics) {
    const out = this._stepOut;
    out.trickFired = false;
    out.trickEvent = null;
    out.comboLost = false;
    out.comboBanked = false;
    out.maneuverPowerLoop = false;
    out.maneuverSplitS = false;
    out.maneuverAcroLine = false;

    this._simClock += dt;

    // Decay cooldowns & feed timers
    if (this._majorFlipCooldown > 0) this._majorFlipCooldown = Math.max(0, this._majorFlipCooldown - dt);
    if (this._cdPowerLoop > 0) this._cdPowerLoop = Math.max(0, this._cdPowerLoop - dt);
    if (this._cdSplitS > 0) this._cdSplitS = Math.max(0, this._cdSplitS - dt);
    if (this._cdMatty > 0) this._cdMatty = Math.max(0, this._cdMatty - dt);
    if (this._cdTrippyFlip > 0) this._cdTrippyFlip = Math.max(0, this._cdTrippyFlip - dt);
    if (this._cdTrippySpin > 0) this._cdTrippySpin = Math.max(0, this._cdTrippySpin - dt);
    if (this._cdJuke > 0) this._cdJuke = Math.max(0, this._cdJuke - dt);
    if (this._cdHang > 0) this._cdHang = Math.max(0, this._cdHang - dt);
    if (this.comboStatusTimer > 0) this.comboStatusTimer = Math.max(0, this.comboStatusTimer - dt);

    for (let i = 0; i < this.feed.length; i += 1) {
      const item = this.feed[i];
      if (item.active) {
        item.age += dt;
        if (item.age >= item.maxAge) item.active = false;
      }
    }

    // Combo window expiry (idle banks clean chain and resets multiplier)
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer <= 0) {
        out.comboBanked = this._bankActiveCombo(true);
      }
    }

    // Crash immediately breaks active combo and clears detectors
    if (physics.crashed) {
      if (this.activeChainScore > 0 || this.comboCount > 0) {
        out.comboLost = this._breakActiveCombo();
      }
      this._resetDetectors(false);
      this.acroLineStreak = Math.max(0, this.acroLineStreak - dt * 3.0);
      return out;
    }

    const airborne = !physics.grounded && !physics.crashed;
    const speed = physics.velocity.length();

    if (!airborne || physics.mode !== 'acro') {
      // Soft ground touch banks active combo cleanly
      if (physics.grounded && this.activeChainScore > 0 && this.comboTimer > 0) {
        out.comboBanked = this._bankActiveCombo(true);
      }
      this._resetDetectors(false);
      this.acroLineStreak = Math.max(0, this.acroLineStreak - dt * 3.0);
      this._prevWx = physics.angularVelocity.x;
      this._prevWy = physics.angularVelocity.y;
      this._prevWz = physics.angularVelocity.z;
      return out;
    }

    // Orientation & angular telemetry
    this._up.set(0, 1, 0).applyQuaternion(physics.quaternion);
    this._fwd.set(0, 0, -1).applyQuaternion(physics.quaternion);
    const upY = this._up.y;
    const horizLen = Math.hypot(this._fwd.x, this._fwd.z);
    const fx = horizLen > 1e-4 ? this._fwd.x / horizLen : this._loopEntryFx;
    const fz = horizLen > 1e-4 ? this._fwd.z / horizLen : this._loopEntryFz;

    const wx = physics.angularVelocity.x; // +wx = pitch back (nose up)
    const wy = physics.angularVelocity.y; // +wy = yaw left, -wy = yaw right
    const wz = physics.angularVelocity.z; // +wz = roll left, -wz = roll right
    const omegaMag = Math.hypot(wx, wy, wz);
    const dist = Number.isFinite(physics.nearestStructureDist) ? physics.nearestStructureDist : 99;

    const invDt = 1 / Math.max(1e-4, dt);
    const rawJerk = Math.hypot(wx - this._prevWx, wy - this._prevWy, wz - this._prevWz) * invDt;
    this._smoothJerk += (rawJerk - this._smoothJerk) * Math.min(1, dt * 16);
    this._prevWx = wx;
    this._prevWy = wy;
    this._prevWz = wz;

    this._cumYaw += wy * dt;
    this._histAccum += dt;
    if (this._histAccum >= HIST_STEP_SEC || this._histCount === 0) {
      this._histAccum = 0;
      if (upY > 0.25 && horizLen > 0.2) {
        this._recordHeadingSample(fx, fz);
      }
    }

    // -------------------------------------------------------------------------
    // Detector G: Unified Flight School 15s fast Acro line
    // -------------------------------------------------------------------------
    if (speed >= 5.5 && physics.position.y >= 0.4) {
      this.acroLineStreak = Math.min(15, this.acroLineStreak + dt);
      this.acroTurnAccum += (Math.abs(wy) + Math.abs(wz)) * dt;
      if (this.acroLineStreak >= 15 && this.acroTurnAccum >= 2.2) {
        out.maneuverAcroLine = true;
      }
    } else {
      this.acroLineStreak = Math.max(0, this.acroLineStreak - dt * 2.2);
    }

    // -------------------------------------------------------------------------
    // Detector A: Power Loop & Matty Flip (backflip + optional yaw reversal)
    // -------------------------------------------------------------------------
    if (!this._loopActive) {
      if (wx > 0.62 && upY > 0.25 && this._splitStage === 0) {
        this._loopActive = true;
        this._loopPitch = wx * dt;
        this._loopYaw = wy * dt;
        this._loopAbsRoll = Math.abs(wz) * dt;
        this._loopInverted = false;
        this._loopTimer = dt;
        this._loopStallTimer = 0;
        this._loopPeakSpeed = speed;
        this._loopMinDist = dist;
        this._loopJerkSum = this._smoothJerk;
        this._loopSamples = 1;
        this._findPreYawHeading(fx, fz);
      }
    } else {
      this._loopTimer += dt;
      if (wx > 0) this._loopPitch += wx * dt;
      this._loopYaw += wy * dt;
      this._loopAbsRoll += Math.abs(wz) * dt;
      if (upY < -0.5) this._loopInverted = true;
      if (speed > this._loopPeakSpeed) this._loopPeakSpeed = speed;
      if (dist < this._loopMinDist) this._loopMinDist = dist;
      this._loopJerkSum += this._smoothJerk;
      this._loopSamples += 1;

      if (wx < 0.3 && upY > 0.15) {
        this._loopStallTimer += dt;
      } else {
        this._loopStallTimer = 0;
      }

      if (this._loopInverted && upY > 0.55 && this._loopTimer >= 0.35 && this._loopTimer <= 5.5) {
        const headingDot = fx * this._loopEntryFx + fz * this._loopEntryFz;
        const totalYaw = Math.abs(this._loopPreYaw + this._loopYaw);
        const avgJerk = this._loopJerkSum / Math.max(1, this._loopSamples);

        if (
          this._loopPitch >= 4.45 &&
          totalYaw >= 1.95 &&
          headingDot < -0.2 &&
          this._cdMatty <= 0
        ) {
          // Matty Flip: backflip + yaw reversal exiting facing the entry line
          const yawPrecision = clamp(1 - Math.abs(totalYaw - Math.PI) / Math.PI, 0.5, 1.15);
          const pitchComp = clamp(this._loopPitch / (Math.PI * 2), 0.72, 1.18);
          const completeness = clamp((pitchComp * 0.6 + yawPrecision * 0.4) * (0.88 + upY * 0.2), 0.65, 1.25);
          this._awardTrick('matty_flip', {
            completeness,
            avgJerk,
            peakSpeed: this._loopPeakSpeed,
            minDist: this._loopMinDist,
            physics,
          });
          this._cdMatty = 0.85;
          this._majorFlipCooldown = 0.55;
          this._loopActive = false;
          this._tfActive = false;
          this._splitStage = 0;
        } else if (
          this._loopPitch >= 2.2 &&
          this._loopAbsRoll >= 2.2 &&
          this._loopPitch + this._loopAbsRoll >= 5.2 &&
          this._cdTrippyFlip <= 0 &&
          this._majorFlipCooldown <= 0
        ) {
          // Multi-axis coupled roll+pitch backflip -> Trippy Flip
          const completeness = clamp(((this._loopPitch + this._loopAbsRoll) / 7.2) * (0.85 + upY * 0.2), 0.68, 1.25);
          this._awardTrick('trippy_flip', {
            completeness,
            avgJerk,
            peakSpeed: this._loopPeakSpeed,
            minDist: this._loopMinDist,
            physics,
          });
          this._cdTrippyFlip = 0.85;
          this._majorFlipCooldown = 0.55;
          this._loopActive = false;
          this._tfActive = false;
        } else if (
          this._loopPitch >= 5.1 &&
          this._loopAbsRoll < 2.2 &&
          this._cdPowerLoop <= 0 &&
          this._majorFlipCooldown <= 0
        ) {
          // Clean vertical Power Loop
          const completeness = clamp((this._loopPitch / (Math.PI * 2)) * (0.86 + upY * 0.22), 0.7, 1.25);
          this._awardTrick('power_loop', {
            completeness,
            avgJerk,
            peakSpeed: this._loopPeakSpeed,
            minDist: this._loopMinDist,
            physics,
          });
          this._cdPowerLoop = 0.85;
          this._majorFlipCooldown = 0.55;
          this._loopActive = false;
          this._tfActive = false;
        } else if (upY > 0.86 && wx < 0.45) {
          this._loopActive = false;
        }
      } else if (
        this._loopTimer > 5.5 ||
        (upY > 0.2 && wx < -1.15) ||
        (!this._loopInverted && this._loopStallTimer > 0.45)
      ) {
        this._loopActive = false;
      }
    }

    // -------------------------------------------------------------------------
    // Detector B: Split-S (roll inverted at altitude, then pull half-loop dive)
    // -------------------------------------------------------------------------
    if (this._splitStage === 0) {
      if (Math.abs(wz) > 1.35) {
        this._splitRollAccum += Math.abs(wz) * dt;
        this._splitRollWindow = 0.55;
      } else if (this._splitRollWindow > 0) {
        this._splitRollWindow = Math.max(0, this._splitRollWindow - dt);
        if (this._splitRollWindow <= 0) this._splitRollAccum = 0;
      }

      if (
        physics.position.y >= 2.5 &&
        upY < -0.52 &&
        (Math.abs(wz) > 1.2 || this._splitRollAccum >= 1.5) &&
        (!this._loopActive || this._loopPitch < 1.6)
      ) {
        this._splitStage = 1;
        this._splitPitch = 0;
        this._splitTimer = 0;
        this._splitEntryY = physics.position.y;
        this._splitMinVy = physics.velocity.y;
        this._splitPeakSpeed = speed;
        this._splitMinDist = dist;
        this._splitJerkSum = this._smoothJerk;
        this._splitSamples = 1;
        this._splitRollAccum = 0;
      }
    } else if (this._splitStage === 1) {
      this._splitTimer += dt;
      if (physics.position.y > this._splitEntryY) this._splitEntryY = physics.position.y;
      if (physics.velocity.y < this._splitMinVy) this._splitMinVy = physics.velocity.y;
      if (speed > this._splitPeakSpeed) this._splitPeakSpeed = speed;
      if (dist < this._splitMinDist) this._splitMinDist = dist;
      this._splitJerkSum += this._smoothJerk;
      this._splitSamples += 1;

      if (wx > 0.48) {
        this._splitPitch += wx * dt;
      }

      if (
        this._splitPitch >= 2.25 &&
        upY > 0.58 &&
        this._splitTimer <= 4.5 &&
        (this._splitEntryY - physics.position.y >= 0.35 || this._splitMinVy < -0.85)
      ) {
        if (this._cdSplitS <= 0 && this._majorFlipCooldown <= 0) {
          const dropBonus = clamp((this._splitEntryY - physics.position.y) / 4.5, 0, 0.2);
          const completeness = clamp((this._splitPitch / Math.PI) * 0.92 + dropBonus, 0.72, 1.25);
          this._awardTrick('split_s', {
            completeness,
            avgJerk: this._splitJerkSum / Math.max(1, this._splitSamples),
            peakSpeed: this._splitPeakSpeed,
            minDist: this._splitMinDist,
            physics,
          });
          this._cdSplitS = 0.9;
          this._majorFlipCooldown = 0.55;
        }
        this._splitStage = 0;
        this._loopActive = false;
        this._tfActive = false;
      } else if (this._splitTimer > 4.5 || (upY > 0.72 && this._splitPitch < 1.3)) {
        this._splitStage = 0;
      }
    }

    // -------------------------------------------------------------------------
    // Detector C: Trippy Flip (general multi-axis coupled flip / front-flip twist)
    // -------------------------------------------------------------------------
    if (!this._tfActive) {
      if (omegaMag > 3.0 && upY > 0.3 && this._majorFlipCooldown <= 0) {
        this._tfActive = true;
        this._tfAbsPitch = Math.abs(wx) * dt;
        this._tfSignedPitch = wx * dt;
        this._tfAbsRoll = Math.abs(wz) * dt;
        this._tfAbsYaw = Math.abs(wy) * dt;
        this._tfTotalRot = omegaMag * dt;
        this._tfInverted = false;
        this._tfTimer = dt;
        this._tfPeakSpeed = speed;
        this._tfMinDist = dist;
        this._tfJerkSum = this._smoothJerk;
        this._tfSamples = 1;
      }
    } else {
      this._tfTimer += dt;
      this._tfAbsPitch += Math.abs(wx) * dt;
      this._tfSignedPitch += wx * dt;
      this._tfAbsRoll += Math.abs(wz) * dt;
      this._tfAbsYaw += Math.abs(wy) * dt;
      this._tfTotalRot += omegaMag * dt;
      if (upY < -0.5) this._tfInverted = true;
      if (speed > this._tfPeakSpeed) this._tfPeakSpeed = speed;
      if (dist < this._tfMinDist) this._tfMinDist = dist;
      this._tfJerkSum += this._smoothJerk;
      this._tfSamples += 1;

      if (this._tfInverted && upY > 0.55 && this._tfTimer >= 0.3 && this._tfTimer <= 3.8) {
        const p = this._tfAbsPitch;
        const r = this._tfAbsRoll;
        const y = this._tfAbsYaw;
        const secondAxis =
          p >= r && p >= y ? Math.max(r, y) : r >= p && r >= y ? Math.max(p, y) : Math.max(p, r);
        const isCoupledPitchRoll = p >= 1.9 && r >= 1.9 && this._tfTotalRot >= 5.1;
        const isFrontFlipTwist = this._tfSignedPitch <= -4.1 && Math.max(r, y) >= 1.5;

        if (
          (isCoupledPitchRoll || isFrontFlipTwist) &&
          secondAxis >= 1.5 &&
          this._cdTrippyFlip <= 0 &&
          this._majorFlipCooldown <= 0
        ) {
          const completeness = clamp((this._tfTotalRot / (Math.PI * 2)) * (0.86 + upY * 0.2), 0.7, 1.25);
          this._awardTrick('trippy_flip', {
            completeness,
            avgJerk: this._tfJerkSum / Math.max(1, this._tfSamples),
            peakSpeed: this._tfPeakSpeed,
            minDist: this._tfMinDist,
            physics,
          });
          this._cdTrippyFlip = 0.85;
          this._majorFlipCooldown = 0.55;
        }
        this._tfActive = false;
      } else if (this._tfTimer > 3.8 || (!this._tfInverted && omegaMag < 1.3 && this._tfTimer > 0.45)) {
        this._tfActive = false;
      }
    }

    // -------------------------------------------------------------------------
    // Detector D: Trippy Spin (sustained inverted yaw spin)
    // -------------------------------------------------------------------------
    if (upY < -0.35) {
      const absWy = Math.abs(wy);
      if (absWy >= 1.75) {
        const s = wy >= 0 ? 1 : -1;
        if (this._tsYawSign === 0 || this._tsYawSign === s) {
          this._tsYawSign = s;
          this._tsYawAccum += absWy * dt;
          this._tsTimer += dt;
          if (speed > this._tsPeakSpeed) this._tsPeakSpeed = speed;
          if (dist < this._tsMinDist) this._tsMinDist = dist;
          this._tsJerkSum += this._smoothJerk;
          this._tsSamples += 1;
        } else {
          this._tsYawSign = s;
          this._tsYawAccum = absWy * dt;
          this._tsTimer = dt;
          this._tsSamples = 1;
          this._tsJerkSum = this._smoothJerk;
        }
      }

      // Award mid-orbit once a full ~340 deg inverted yaw spin completes
      if (this._tsYawAccum >= 5.95 && this._cdTrippySpin <= 0) {
        const completeness = clamp(this._tsYawAccum / (Math.PI * 2), 0.85, 1.25);
        this._awardTrick('trippy_spin', {
          completeness,
          avgJerk: this._tsJerkSum / Math.max(1, this._tsSamples),
          peakSpeed: this._tsPeakSpeed,
          minDist: this._tsMinDist,
          physics,
        });
        this._cdTrippySpin = 1.35;
        this._tsYawAccum = 0;
        this._tsTimer = 0;
        this._tsSamples = 0;
        this._hangTimer = 0;
        this._hangEligible = false;
      }
    } else {
      // Award on upright recovery if >= 260 deg inverted yaw spin was completed
      if (upY > 0.35 && this._tsYawAccum >= 4.55 && this._cdTrippySpin <= 0) {
        const completeness = clamp(this._tsYawAccum / (Math.PI * 2), 0.74, 1.22);
        this._awardTrick('trippy_spin', {
          completeness,
          avgJerk: this._tsJerkSum / Math.max(1, this._tsSamples),
          peakSpeed: this._tsPeakSpeed,
          minDist: this._tsMinDist,
          physics,
        });
        this._cdTrippySpin = 1.2;
      }
      if (upY > 0.15) {
        this._tsYawAccum = 0;
        this._tsYawSign = 0;
        this._tsTimer = 0;
        this._tsSamples = 0;
      }
    }

    // -------------------------------------------------------------------------
    // Detector E: Juke (rapid roll reversal)
    // -------------------------------------------------------------------------
    const absWz = Math.abs(wz);
    if (this._jukeStage === 0) {
      if (
        this._cdJuke <= 0 &&
        (physics.position.y >= 0.35 || speed >= 1.8) &&
        absWz >= 3.0 &&
        absWz > Math.abs(wx) * 1.15
      ) {
        this._jukeStage = 1;
        this._jukeSign = wz >= 0 ? 1 : -1;
        this._jukeRoll1 = absWz * dt;
        this._jukePeak1 = absWz;
        this._jukeRoll2 = 0;
        this._jukePeak2 = 0;
        this._jukeTimer = dt;
        this._jukeGapTimer = 0;
        this._jukePeakSpeed = speed;
        this._jukeMinDist = dist;
        this._jukeJerkSum = this._smoothJerk;
        this._jukeSamples = 1;
      }
    } else if (this._jukeStage === 1) {
      this._jukeTimer += dt;
      if (speed > this._jukePeakSpeed) this._jukePeakSpeed = speed;
      if (dist < this._jukeMinDist) this._jukeMinDist = dist;
      this._jukeJerkSum += this._smoothJerk;
      this._jukeSamples += 1;

      const s = wz >= 0 ? 1 : -1;
      if (s === this._jukeSign && absWz >= 1.4) {
        this._jukeRoll1 += absWz * dt;
        if (absWz > this._jukePeak1) this._jukePeak1 = absWz;
        this._jukeGapTimer = 0;
      } else if (s === -this._jukeSign && absWz >= 2.8 && this._jukeRoll1 >= 0.55) {
        this._jukeStage = 2;
        this._jukeRoll2 = absWz * dt;
        this._jukePeak2 = absWz;
        this._jukeRevTimer = dt;
      } else {
        this._jukeGapTimer += dt;
        if (this._jukeGapTimer > 0.38 || this._jukeTimer > 0.9) {
          this._jukeStage = 0;
        }
      }
    } else if (this._jukeStage === 2) {
      this._jukeRevTimer += dt;
      if (speed > this._jukePeakSpeed) this._jukePeakSpeed = speed;
      if (dist < this._jukeMinDist) this._jukeMinDist = dist;
      this._jukeJerkSum += this._smoothJerk;
      this._jukeSamples += 1;

      const s = wz >= 0 ? 1 : -1;
      if (s === -this._jukeSign && absWz >= 1.4) {
        this._jukeRoll2 += absWz * dt;
        if (absWz > this._jukePeak2) this._jukePeak2 = absWz;
      }

      if (this._jukeRoll2 >= 0.55 && this._jukePeak1 + this._jukePeak2 >= 6.4 && this._cdJuke <= 0) {
        const symmetry = 1 - Math.abs(this._jukeRoll1 - this._jukeRoll2) / Math.max(0.8, this._jukeRoll1 + this._jukeRoll2);
        const snapMag = clamp((this._jukePeak1 + this._jukePeak2) / 14, 0.72, 1.2);
        const completeness = clamp(snapMag * (0.78 + symmetry * 0.28), 0.7, 1.24);
        this._awardTrick('juke', {
          completeness,
          avgJerk: this._jukeJerkSum / Math.max(1, this._jukeSamples) * 0.65,
          peakSpeed: this._jukePeakSpeed,
          minDist: this._jukeMinDist,
          physics,
        });
        this._cdJuke = 0.85;
        this._jukeStage = 0;
      } else if (this._jukeRevTimer > 0.55) {
        this._jukeStage = 0;
      }
    }

    // -------------------------------------------------------------------------
    // Detector F: Sustained Inverted Hang
    // -------------------------------------------------------------------------
    if (upY < -0.55) {
      if (Math.abs(wx) < 2.8 && Math.abs(wy) < 2.2 && absWz < 3.2) {
        if (this._hangSamples === 0) {
          this._hangPeakSpeed = speed;
          this._hangMinDist = dist;
          this._hangJerkSum = 0;
        }
        this._hangTimer += dt;
        if (speed > this._hangPeakSpeed) this._hangPeakSpeed = speed;
        if (dist < this._hangMinDist) this._hangMinDist = dist;
        this._hangJerkSum += this._smoothJerk;
        this._hangSamples += 1;

        if (this._hangTimer >= 1.25) {
          this._hangEligible = true;
        }
        if (this._hangTimer >= 2.8 && !this._hangAwarded && this._cdHang <= 0) {
          const completeness = clamp(0.85 + (this._hangTimer - 1.25) * 0.24, 0.85, 1.25);
          this._awardTrick('inverted_hang', {
            completeness,
            avgJerk: this._hangJerkSum / Math.max(1, this._hangSamples),
            peakSpeed: this._hangPeakSpeed,
            minDist: this._hangMinDist,
            physics,
          });
          this._hangAwarded = true;
          this._cdHang = 1.4;
        }
      } else if (Math.abs(wy) >= 2.5) {
        // Transitioned into a Trippy Spin
        this._hangTimer = 0;
        this._hangEligible = false;
        this._hangSamples = 0;
      }
    } else if (upY > 0.45) {
      if (this._hangEligible && !this._hangAwarded && this._cdHang <= 0) {
        const completeness = clamp(0.8 + (this._hangTimer - 1.25) * 0.25, 0.78, 1.25);
        this._awardTrick('inverted_hang', {
          completeness,
          avgJerk: this._hangJerkSum / Math.max(1, this._hangSamples),
          peakSpeed: this._hangPeakSpeed,
          minDist: this._hangMinDist,
          physics,
        });
        this._cdHang = 1.2;
      }
      this._hangTimer = 0;
      this._hangEligible = false;
      this._hangAwarded = false;
      this._hangSamples = 0;
    }

    return out;
  }

  getLeaderboard(mapId = this.mapId, droneId = this.droneId) {
    const list = this.store.boards[this._boardKey(mapId, droneId)];
    if (!Array.isArray(list)) return [];
    return list.slice(0, MAX_LEADERBOARD);
  }

  getBestScore(mapId = this.mapId, droneId = this.droneId) {
    const list = this.getLeaderboard(mapId, droneId);
    return list.length > 0 ? list[0].score : 0;
  }

  getFreestyleProgressionSummary() {
    const c = this.store.career;
    let masteredCount = 0;
    const trickBag = TRICK_ORDER.map((id) => {
      const def = TRICK_DEFS[id];
      const count = c.tricksLandedByType[id] || 0;
      const best = c.bestTrickScoreByType[id] || 0;
      if (count > 0) masteredCount += 1;
      return {
        id,
        name: def.name,
        shortName: def.shortName,
        color: def.color,
        count,
        best,
        landed: count > 0,
      };
    });

    const bestByMap = {};
    for (const mapId of MAP_ORDER) {
      bestByMap[mapId] = c.bestScoreByMap[mapId] || 0;
    }

    return {
      totalTricks: c.totalTricks || 0,
      totalFreestyleScore: c.totalFreestyleScore || 0,
      bestSingleChain: c.bestSingleChain || 0,
      bestSessionScore: c.bestSessionScore || 0,
      masteredCount,
      totalTrickTypes: TRICK_ORDER.length,
      trickBag,
      bestByMap,
    };
  }

  getSnapshot() {
    return {
      mapId: this.mapId,
      droneId: this.droneId,
      spawnMode: this.spawnMode,
      sessionScore: this.sessionScore,
      tricksTotalScore: this.sessionTricksTotal,
      bestChainScore: this.effectiveBestChain,
      activeChainScore: this.activeChainScore,
      sessionTricksCount: this.sessionTricksCount,
      comboCount: this.comboCount,
      comboDistinctCount: this.comboDistinctCount,
      comboMultiplier: this.comboMultiplier,
      comboTimer: this.comboTimer,
      bestMapScore: this.getBestScore(),
      recentTricks: this.feed
        .filter((f) => f.active)
        .map((f) => ({
          trickId: f.trickId,
          name: f.name,
          rawScore: f.rawScore,
          awardedScore: f.awardedScore,
          multiplier: f.multiplier,
          riskBonus: f.riskBonus,
          grade: f.grade,
        })),
      career: this.getFreestyleProgressionSummary(),
    };
  }
}
