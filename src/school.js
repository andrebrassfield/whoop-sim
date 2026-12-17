// Persistent 8-milestone Flight School tracker for Whoop Sim v5.
// Unified with TrickEngine (src/tricks.js) for all Acro maneuver milestones
// (Power Loop, Split-S, and 15s fast Acro line) so there is only one maneuver detector.
// Preserves existing localStorage keys (whoop_sim_v3_school / whoop_sim_v2_school).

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
  constructor(tricks = null) {
    this.tricks = tricks;
    this.state = this._load();
    this.hoverStreak = this.state.completed.hover10 ? 10 : 0;
    this._alerts = [];
  }

  attachTrickEngine(tricks) {
    this.tricks = tricks;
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
    const acroStreak = this.tricks ? this.tricks.acroLineStreak : 0;
    const splitInverted = this.tricks ? this.tricks.isSplitSInverted() : false;

    return SCHOOL_CHALLENGES.map((c) => {
      const done = Boolean(this.state.completed[c.id]);
      let detail = done ? 'DONE' : '';
      if (!done && c.id === 'hover10') {
        detail = `${this.hoverStreak.toFixed(1)}/10s`;
      } else if (!done && c.id === 'gates5Angle') {
        detail = `${Math.min(5, this.state.angleGatesCount)}/5`;
      } else if (!done && c.id === 'acroLine') {
        detail = `${acroStreak.toFixed(1)}/15s`;
      } else if (!done && c.id === 'splitS' && splitInverted) {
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

  // Consumes hover telemetry plus unified TrickEngine maneuver events (zero per-step allocations)
  updateFlight(dt, physics, trickStep = null) {
    const unlocked = this._alerts;
    unlocked.length = 0;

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

    // 5-7. Unified Acro maneuvers detected by TrickEngine (no duplicate detector)
    if (trickStep) {
      if (trickStep.maneuverPowerLoop && !this.state.completed.powerLoop) {
        this.state.completed.powerLoop = true;
        this._save();
        unlocked.push('School complete: First Power Loop');
      }
      if (trickStep.maneuverSplitS && !this.state.completed.splitS) {
        this.state.completed.splitS = true;
        this._save();
        unlocked.push('School complete: First Split-S');
      }
      if (trickStep.maneuverAcroLine && !this.state.completed.acroLine) {
        this.state.completed.acroLine = true;
        this._save();
        unlocked.push('School complete: 15s fast Acro line');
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
    if (this.tricks) {
      this.tricks.acroLineStreak = 0;
      this.tricks.acroTurnAccum = 0;
    }
    this._save();
  }
}
