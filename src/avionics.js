// 2D Air-Combat Avionics Overlay for Whoop Sim v9 (zero WebGL draw-call overhead).
// Draws predictive gun lead pippers, Sidewinder IR lock diamonds, off-screen chevrons,
// top-right Tactical Radar (targets, missiles, destructibles, repair pads, sky zone),
// incoming missile / repair banners, and directional damage arcs.

import * as THREE from 'three';

export class AvionicsHud {
  constructor() {
    this.canvas = document.getElementById('combat-avionics-canvas');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.lastW = 0;
    this.lastH = 0;
    this.lastDpr = 1;
    this._proj = new THREE.Vector3();
    this._lead = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
  }

  _ensureSize() {
    if (!this.canvas || !this.ctx) return false;
    const w = Math.max(320, window.innerWidth || 1280);
    const h = Math.max(240, window.innerHeight || 720);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (w !== this.lastW || h !== this.lastH || dpr !== this.lastDpr) {
      this.lastW = w;
      this.lastH = h;
      this.lastDpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  update({
    visible = false,
    camera = null,
    physics = null,
    bulletSpeed = 100,
    targets = [],
    lockTargetId = null,
    lockProgress = 0,
    locked = false,
    missiles = [],
    destructibles = [],
    repairPads = [],
    skyZone = null,
    repairing = false,
    missileIncoming = false,
    damageFlash = 0,
    localTeam = 'none',
  }) {
    if (!this.canvas || !this.ctx) return;
    if (!visible || !camera || !physics) {
      this.canvas.hidden = true;
      return;
    }
    this.canvas.hidden = false;
    if (!this._ensureSize()) return;

    const ctx = this.ctx;
    const w = this.lastW;
    const h = this.lastH;
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    // 1. Project 3D targets for Lead Pipper, Lock Box, & Off-Screen Chevrons
    camera.updateMatrixWorld();
    const myPos = physics.position;

    for (let i = 0; i < targets.length; i += 1) {
      const t = targets[i];
      if (!t || !t.position) continue;
      if (t.alive === false) continue;
      const isFriendly = localTeam !== 'none' && t.team && t.team === localTeam;
      const dx = t.position.x - myPos.x;
      const dy = t.position.y - myPos.y;
      const dz = t.position.z - myPos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 340) continue;

      this._proj.copy(t.position).project(camera);
      const inFront = this._proj.z < 1.0 && this._proj.z > -1.0;
      const sx = (this._proj.x * 0.5 + 0.5) * w;
      const sy = (-this._proj.y * 0.5 + 0.5) * h;
      const onScreen = inFront && sx >= 28 && sx <= w - 28 && sy >= 28 && sy <= h - 28;
      const isLockedTarget = lockTargetId && t.id === lockTargetId;

      if (onScreen) {
        const boxColor = isFriendly
          ? '#38bdf8'
          : isLockedTarget && locked
            ? '#ff4d4d'
            : isLockedTarget
              ? '#facc15'
              : '#ff8a4c';
        ctx.strokeStyle = boxColor;
        ctx.lineWidth = isLockedTarget ? 2 : 1.4;
        const size = isLockedTarget ? 18 : 13;
        ctx.strokeRect(sx - size, sy - size, size * 2, size * 2);

        // Label + range
        ctx.font = 'bold 10px monospace';
        ctx.fillStyle = boxColor;
        ctx.textAlign = 'center';
        ctx.fillText(`${t.callsign || 'BANDIT'} ${Math.round(dist)}m`, sx, sy - size - 6);

        // Lock progress arc
        if (isLockedTarget && lockProgress > 0.02 && !isFriendly) {
          ctx.beginPath();
          ctx.arc(sx, sy, size + 6, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * Math.min(1, lockProgress));
          ctx.strokeStyle = locked ? '#ff4d4d' : '#facc15';
          ctx.lineWidth = 2.2;
          ctx.stroke();
          if (locked) {
            ctx.fillStyle = '#ff4d4d';
            ctx.fillText('LOCK', sx, sy + size + 13);
          }
        }

        // Predictive Gun Lead Pipper for hostile targets inside 220m
        if (!isFriendly && dist < 220 && bulletSpeed > 20) {
          const leadTime = Math.min(1.4, dist / bulletSpeed);
          const vx = t.velocity ? t.velocity.x : 0;
          const vy = t.velocity ? t.velocity.y : 0;
          const vz = t.velocity ? t.velocity.z : 0;
          this._lead.set(
            t.position.x + vx * leadTime,
            t.position.y + vy * leadTime,
            t.position.z + vz * leadTime
          ).project(camera);
          if (this._lead.z < 1.0 && this._lead.z > -1.0) {
            const lx = (this._lead.x * 0.5 + 0.5) * w;
            const ly = (-this._lead.y * 0.5 + 0.5) * h;
            ctx.beginPath();
            ctx.setLineDash([3, 3]);
            ctx.moveTo(sx, sy);
            ctx.lineTo(lx, ly);
            ctx.strokeStyle = 'rgba(74, 222, 128, 0.72)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.beginPath();
            ctx.arc(lx, ly, 7, 0, Math.PI * 2);
            ctx.strokeStyle = '#4ade80';
            ctx.lineWidth = 1.8;
            ctx.stroke();
            ctx.fillStyle = '#4ade80';
            ctx.fillRect(lx - 1.5, ly - 1.5, 3, 3);
          }
        }
      } else if (!isFriendly) {
        // Off-screen directional arrow around perimeter
        let vx = this._proj.x;
        let vy = -this._proj.y;
        if (this._proj.z >= 1.0) {
          vx = -vx;
          vy = -vy;
        }
        const ang = Math.atan2(vy, vx);
        const radX = cx - 44;
        const radY = cy - 44;
        const ax = cx + Math.cos(ang) * Math.min(radX, radY * 1.35);
        const ay = cy + Math.sin(ang) * Math.min(radY, radX * 0.8);

        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.fillStyle = isLockedTarget ? '#facc15' : '#ff5e3a';
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-6, -6);
        ctx.lineTo(-6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        const altDelta = Math.round(dy);
        const altStr = altDelta >= 0 ? `+${altDelta}m` : `${altDelta}m`;
        ctx.font = 'bold 10px monospace';
        ctx.fillStyle = '#ff9f78';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(dist)}m (${altStr})`, ax, ay + (ay > cy ? -12 : 16));
      }
    }

    // 2. Top-Right Tactical Air-Combat Radar
    const radarR = 54;
    const rx = w - radarR - 20;
    const ry = radarR + 58;
    const radarRange = 175;

    ctx.save();
    ctx.beginPath();
    ctx.arc(rx, ry, radarR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7, 16, 26, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(46, 230, 197, 0.48)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Inner range ring & FOV cone
    ctx.beginPath();
    ctx.arc(rx, ry, radarR * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(46, 230, 197, 0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - radarR * 0.55, ry - radarR * 0.82);
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + radarR * 0.55, ry - radarR * 0.82);
    ctx.strokeStyle = 'rgba(46, 230, 197, 0.28)';
    ctx.stroke();

    // Compute local horizontal forward & right basis vectors
    this._fwd.set(0, 0, -1).applyQuaternion(physics.quaternion);
    this._fwd.y = 0;
    if (this._fwd.lengthSq() < 1e-4) this._fwd.set(0, 0, -1);
    else this._fwd.normalize();
    this._right.set(-this._fwd.z, 0, this._fwd.x);

    const projectRadar = (wx, wz) => {
      const ddx = wx - myPos.x;
      const ddz = wz - myPos.z;
      const fwdDist = ddx * this._fwd.x + ddz * this._fwd.z;
      const rightDist = ddx * this._right.x + ddz * this._right.z;
      const scale = (radarR - 6) / radarRange;
      let px = rightDist * scale;
      let py = -fwdDist * scale;
      const mag = Math.hypot(px, py);
      if (mag > radarR - 5) {
        const s = (radarR - 5) / mag;
        px *= s;
        py *= s;
      }
      return [rx + px, ry + py];
    };

    // Sky Zone capture ring
    if (skyZone && skyZone.pos) {
      const [zx, zy] = projectRadar(skyZone.pos[0], skyZone.pos[2]);
      ctx.beginPath();
      ctx.arc(zx, zy, 8, 0, Math.PI * 2);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Repair pads (green +)
    for (let i = 0; i < repairPads.length; i += 1) {
      const [px, py] = projectRadar(repairPads[i].pos.x, repairPads[i].pos.z);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(px - 3, py - 1, 6, 2);
      ctx.fillRect(px - 1, py - 3, 2, 6);
    }

    // Destructibles (orange squares)
    for (let i = 0; i < destructibles.length; i += 1) {
      const d = destructibles[i];
      if (!d.alive) continue;
      const [dxp, dyp] = projectRadar(d.pos.x, d.pos.z);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(dxp - 2.5, dyp - 2.5, 5, 5);
    }

    // Incoming/active missiles
    for (let i = 0; i < missiles.length; i += 1) {
      const m = missiles[i];
      const [mx, my] = projectRadar(m.px, m.pz);
      ctx.fillStyle = m.isLocal ? '#38bdf8' : '#facc15';
      ctx.fillRect(mx - 2, my - 2, 4, 4);
    }

    // Aircraft targets
    for (let i = 0; i < targets.length; i += 1) {
      const t = targets[i];
      if (!t || t.alive === false || !t.position) continue;
      const [tx, ty] = projectRadar(t.position.x, t.position.z);
      const isFriendly = localTeam !== 'none' && t.team && t.team === localTeam;
      ctx.fillStyle = isFriendly ? '#38bdf8' : '#ff4d4d';
      ctx.beginPath();
      ctx.arc(tx, ty, t.isBot ? 2.8 : 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Self chevron at center
    ctx.fillStyle = '#2ee6c5';
    ctx.beginPath();
    ctx.moveTo(rx, ry - 4);
    ctx.lineTo(rx - 3.5, ry + 3);
    ctx.lineTo(rx + 3.5, ry + 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Status Alerts (Missile Warning / Repairing) & Damage Flash Ring
    if (missileIncoming) {
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff4d4d';
      ctx.fillText('MISSILE INBOUND! [E] FLARES', cx, cy - 82);
    } else if (repairing) {
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#4ade80';
      ctx.fillText('REPAIRING HULL & REARMING ORDNANCE', cx, cy - 82);
    }

    if (damageFlash > 0.02) {
      ctx.beginPath();
      ctx.arc(cx, cy, 58, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 68, 58, ${Math.min(0.85, damageFlash * 2)})`;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }
}
