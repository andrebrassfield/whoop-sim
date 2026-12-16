// Controller + Keyboard + Mouse navigable in-game Settings panel.
// D-pad / Arrows move selection and step values; Cross / Enter toggles/activates;
// Circle / Esc / O closes back to flight.

import { DRONE_CLASS_ORDER, DRONE_CLASSES } from './config.js';
import { MAP_ORDER, MAPS } from './maps.js';

export class SettingsUI {
  constructor({ settings, onClose, onResetSchool }) {
    this.settings = settings;
    this.onClose = onClose;
    this.onResetSchool = onResetSchool;

    this.overlay = document.getElementById('settings-overlay');
    this.listEl = document.getElementById('settings-list');
    this.descEl = document.getElementById('settings-desc');
    this.open = false;
    this.selectedIndex = 0;

    this.rows = [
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
        key: 'ghostEnabled',
        label: 'Ghost Lap',
        type: 'bool',
        desc: () => 'Race a translucent replay of your best lap on this map and drone.',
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
        min: 80,
        max: 480,
        step: 10,
        format: (v) => `${v} deg/s`,
        desc: () => 'Stick sensitivity near center deflection (v1 Whoop default: 220).',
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
        key: 'deadzone',
        label: 'Deadzone',
        type: 'number',
        min: 0,
        max: 0.25,
        step: 0.01,
        format: (v) => v.toFixed(2),
        desc: () => 'Controller center stick deadzone (v1 default: 0.06).',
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
      {
        key: 'audioVolume',
        label: 'Audio Volume',
        type: 'number',
        min: 0,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
        desc: () => 'Master level for prop hum, wind noise, and gate chimes (M mutes).',
      },
      {
        key: '__reset',
        label: 'Reset v1 Defaults',
        type: 'action',
        actionLabel: 'Restore',
        desc: () => 'Restore Whoop v1 rates, FOV, tilt, deadzone, and audio defaults.',
      },
      {
        key: '__close',
        label: 'Back to Flight',
        type: 'action',
        actionLabel: 'Resume',
        desc: () => 'Close settings and return to the sim (Circle / Esc / O).',
      },
    ];

    this.rowEls = [];
    this._buildDom();

    document.getElementById('btn-settings-close')?.addEventListener('click', () => {
      this.close();
    });
  }

  _buildDom() {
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
        btn.addEventListener('click', () => {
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
        if (row.type === 'bool' || row.type === 'choice' || row.type === 'drone') {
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

    this.render();
  }

  show() {
    this.open = true;
    if (this.overlay) this.overlay.hidden = false;
    this.render();
  }

  close() {
    if (!this.open) return;
    this.open = false;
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
      this.close();
      return;
    }

    if (nav.up) {
      this.selectedIndex = (this.selectedIndex - 1 + this.rows.length) % this.rows.length;
      this._updateSelectionVisuals(true);
    } else if (nav.down) {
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
    if (row.key === '__reset') {
      this.settings.resetDefaults();
      this.render();
    } else if (row.key === '__close') {
      this.close();
    }
  }

  _stepRow(row, dir) {
    const curr = this.settings.get(row.key);
    if (row.type === 'bool') {
      this.settings.set(row.key, !curr);
    } else if (row.type === 'drone') {
      const idx = row.options.findIndex((o) => o.value === curr);
      const next = row.options[(idx + dir + row.options.length) % row.options.length];
      this.settings.selectDroneClass(next.value);
    } else if (row.type === 'choice') {
      const idx = row.options.findIndex((o) => o.value === curr);
      const next = row.options[(idx + dir + row.options.length) % row.options.length];
      this.settings.set(row.key, next.value);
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
      } else if (row.type === 'choice' || row.type === 'drone') {
        const opt = row.options.find((o) => o.value === v);
        valEl.textContent = opt ? opt.label : String(v);
        valEl.classList.remove('on');
      } else if (row.type === 'number') {
        valEl.textContent = row.format ? row.format(v) : String(v);
        valEl.classList.remove('on');
      }
    });

    this._updateSelectionVisuals(false);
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
