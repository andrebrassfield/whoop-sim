// Persistent 8-milestone Flight School tracker for Whoop Sim v3.
// Keeps all 4 v2 milestones (auto-migrating v2 progress) and adds:
//   5. First Power Loop (Acro full vertical loop)
//   6. First Split-S (Acro inverted half-roll + pull-through dive recovery)
//   7. Sustained Acro Line (15s continuous fast carving in Acro)
//   8. Earn a Bronze+ Medal on any map

import * as THREE from 'three';

const SCHOOL_STORAGE_KEY_V3 = 'whoop_sim_v3_school';
const SCHOOL_STORAGE_KEY_V2 = 'whoop_sim_v2_school';

export const SCHOOL_CHALLENGES = [
  { id: 'hover10', label: 'Hover 10 seconds' },
  { id: 'gates5Angle', label: '5 gates in Angle' },
  { id: 'firstLap', label: 'First full lap' },
  { id: 'acroLap', label: 'First lap in Acro' },
  { id: 'powerLoop', label: 'First Power Loop' },
  { id: 'splitS', label: 'First Split-S' },
  { id: 'acroLine', label: '15s fast Acro line' },
  { id: 'medalRun', label: 'Earn a Bronze+ medal' },
];

export class FlightSchool {
  constructor() {
    this.state = this._load();
    this.hoverStreak = this.state.completed.hover10 ? 10 : 0;

    // Live maneuver telemetry detectors (zero per-step allocations)
    this.loopPitchAccum = 0;
    this.loopWasInverted = false;
    this.loopTimer = 0;

    this.splitSStage = 0; // 0: idle, 1: inverted at altitude, 2: pulling half-loop
    this.splitSPitchAccum = 0;
    this.splitSTimer = 0;

    this.acroLineStreak = this.state.completed.acroLine ? 15 : 0;
    this.acroTurnAccum = 0;

    this._up = new THREE.Vector3();
  }

  _emptyState() {
    const completed = {};
    for (const c of SCHOOL_CHALLENGES) completed[c.id] = false;
    return { completed, angleGatesCount: 0 };
  }

  _load() {
    const base = this._emptyState();
    try {
      const raw =
        window.localStorage.getItem(SCHOOL_STORAGE_KEY_V3) ||
        window.localStorage.getItem(SCHOOL_STORAGE_KEY_V2);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.completed) {
        for (const key of Object.keys(base.completed)) {
          if (parsed.completed[key] === true) base.completed[key] = true;
        }
      }
      if (Number.isFinite(parsed?.angleGatesCount)) {
        base.angleGatesCount = Math.max(0, Math.floor(parsed.angleGatesCount));
      }
    } catch {
      // Ignore storage errors
    }
    return base;
  }

  _save() {
    try {
      window.localStorage.setItem(SCHOOL_STORAGE_KEY_V3, JSON.stringify(this.state));
    } catch {
      // Ignore storage errors
    }
  }

  getCompletedCount() {
    let n = 0;
    for (const c of SCHOOL_CHALLENGES) {
      if (this.state.completed[c.id]) n += 1;
    }
    return n;
  }

  getItems() {
    return SCHOOL_CHALLENGES.map((c) => {
      const done = Boolean(this.state.completed[c.id]);
      let detail = done ? 'DONE' : '';
      if (!done && c.id === 'hover10') {
        detail = `${this.hoverStreak.toFixed(1)}/10s`;
      } else if (!done && c.id === 'gates5Angle') {
        detail = `${Math.min(5, this.state.angleGatesCount)}/5`;
      } else if (!done && c.id === 'acroLine') {
        detail = `${this.acroLineStreak.toFixed(1)}/15s`;
      } else if (!done && c.id === 'splitS' && this.splitSStage === 1) {
        detail = 'INVERT';
      }
      return {
        id: c.id,
        label: c.label,
        done,
        detail,
      };
    });
  }

  updateFlight(dt, physics) {
    const unlocked = [];
    const speed = physics.velocity.length();
    const airborne = !physics.grounded && !physics.crashed;

    // 1. Hover 10 seconds
    if (!this.state.completed.hover10) {
      const hovering = airborne && physics.position.y >= 0.3 && speed <= 1.35;
      if (hovering) {
        this.hoverStreak += dt;
        if (this.hoverStreak >= 10) {
          this.hoverStreak = 10;
          this.state.completed.hover10 = true;
          this._save();
          unlocked.push('School complete: Hover 10 seconds');
        }
      } else if (physics.grounded || physics.crashed || speed > 2.4) {
        this.hoverStreak = Math.max(0, this.hoverStreak - dt * 2.5);
      }
    }

    // Reset Acro trick detectors on ground/crash/angle mode
    if (!airborne || physics.mode !== 'acro') {
      this.loopPitchAccum = 0;
      this.loopWasInverted = false;
      this.loopTimer = 0;
      this.splitSStage = 0;
      this.splitSPitchAccum = 0;
      this.splitSTimer = 0;
      if (!this.state.completed.acroLine) {
        this.acroLineStreak = Math.max(0, this.acroLineStreak - dt * 3.0);
      }
      return unlocked;
    }

    this._up.set(0, 1, 0).applyQuaternion(physics.quaternion);
    const upY = this._up.y;
    const wx = physics.angularVelocity.x; // Pitch back = +wx
    const wy = physics.angularVelocity.y;
    const wz = physics.angularVelocity.z;

    // 5. First Power Loop: continuous pitch-back (>300 deg) passing through inverted and recovering upright
    if (!this.state.completed.powerLoop) {
      if (wx > 0.65) {
        this.loopPitchAccum += wx * dt;
        this.loopTimer += dt;
        if (upY < -0.55) this.loopWasInverted = true;
        if (this.loopWasInverted && this.loopPitchAccum >= 5.25 && upY > 0.65 && this.loopTimer < 5.5) {
          this.state.completed.powerLoop = true;
          this._save();
          unlocked.push('School complete: First Power Loop');
        }
      } else if (this.loopTimer > 0) {
        this.loopTimer += dt;
        if (this.loopTimer > 5.5 || wx < -0.8) {
          this.loopPitchAccum = 0;
          this.loopWasInverted = false;
          this.loopTimer = 0;
        }
      }
    }

    // 6. First Split-S: roll inverted above 3.0m, then pitch-back >= 135 deg diving back to upright
    if (!this.state.completed.splitS) {
      if (this.splitSStage === 0) {
        if (physics.position.y >= 3.0 && upY < -0.55 && Math.abs(wz) > 1.2) {
          this.splitSStage = 1;
          this.splitSPitchAccum = 0;
          this.splitSTimer = 0;
        }
      } else if (this.splitSStage === 1) {
        this.splitSTimer += dt;
        if (wx > 0.5) {
          this.splitSPitchAccum += wx * dt;
        }
        if (this.splitSPitchAccum >= 2.35 && upY > 0.6 && this.splitSTimer < 4.5) {
          this.state.completed.splitS = true;
          this._save();
          unlocked.push('School complete: First Split-S');
        } else if (this.splitSTimer > 4.5) {
          this.splitSStage = 0;
        }
      }
    }

    // 7. Sustained Acro Line: 15s continuous airborne in Acro at >= 5.5 m/s with active carving
    if (!this.state.completed.acroLine) {
      if (speed >= 5.5 && physics.position.y >= 0.4) {
        this.acroLineStreak += dt;
        this.acroTurnAccum += (Math.abs(wy) + Math.abs(wz)) * dt;
        if (this.acroLineStreak >= 15 && this.acroTurnAccum >= 2.2) {
          this.acroLineStreak = 15;
          this.state.completed.acroLine = true;
          this._save();
          unlocked.push('School complete: 15s fast Acro line');
        }
      } else {
        this.acroLineStreak = Math.max(0, this.acroLineStreak - dt * 2.2);
      }
    }

    return unlocked;
  }

  onRaceEvent(event) {
    if (!event) return [];
    const unlocked = [];

    if (
      !this.state.completed.gates5Angle &&
      event.mode === 'angle' &&
      (event.type === 'gate' || event.type === 'lap_start' || event.type === 'lap')
    ) {
      this.state.angleGatesCount += 1;
      if (this.state.angleGatesCount >= 5) {
        this.state.completed.gates5Angle = true;
        unlocked.push('School complete: 5 gates in Angle');
      }
      this._save();
    }

    if (event.type === 'lap') {
      let changed = false;
      if (!this.state.completed.firstLap) {
        this.state.completed.firstLap = true;
        unlocked.push('School complete: First full lap');
        changed = true;
      }
      if (event.allAcro && !this.state.completed.acroLap) {
        this.state.completed.acroLap = true;
        unlocked.push('School complete: First lap in Acro');
        changed = true;
      }
      if (event.medal && !this.state.completed.medalRun) {
        this.state.completed.medalRun = true;
        unlocked.push(`School complete: Earned ${event.medal.toUpperCase()} medal`);
        changed = true;
      }
      if (changed) this._save();
    }

    return unlocked;
  }

  resetProgress() {
    this.state = this._emptyState();
    this.hoverStreak = 0;
    this.acroLineStreak = 0;
    this.acroTurnAccum = 0;
    this.loopPitchAccum = 0;
    this.splitSStage = 0;
    this._save();
  }
}
