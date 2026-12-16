// Simple persistent Flight School challenges (Liftoff's lesson, not a tutorial wall):
//   1. Hover 10 seconds steady airborne
//   2. Fly through 5 gates in Angle mode
//   3. Complete your first full lap
//   4. Complete your first full lap in Acro mode

const SCHOOL_STORAGE_KEY = 'whoop_sim_v2_school';

export const SCHOOL_CHALLENGES = [
  { id: 'hover10', label: 'Hover 10 seconds' },
  { id: 'gates5Angle', label: '5 gates in Angle' },
  { id: 'firstLap', label: 'First full lap' },
  { id: 'acroLap', label: 'First lap in Acro' },
];

export class FlightSchool {
  constructor() {
    this.state = this._load();
    this.hoverStreak = this.state.completed.hover10 ? 10 : 0;
  }

  _load() {
    const base = {
      completed: {
        hover10: false,
        gates5Angle: false,
        firstLap: false,
        acroLap: false,
      },
      angleGatesCount: 0,
    };
    try {
      const raw = window.localStorage.getItem(SCHOOL_STORAGE_KEY);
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
      window.localStorage.setItem(SCHOOL_STORAGE_KEY, JSON.stringify(this.state));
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

    if (!this.state.completed.hover10) {
      const speed = physics.velocity.length();
      const hovering = !physics.grounded && !physics.crashed && physics.position.y >= 0.3 && speed <= 1.35;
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
      if (changed) this._save();
    }

    return unlocked;
  }

  resetProgress() {
    this.state = {
      completed: {
        hover10: false,
        gates5Angle: false,
        firstLap: false,
        acroLap: false,
      },
      angleGatesCount: 0,
    };
    this.hoverStreak = 0;
    this._save();
  }
}
