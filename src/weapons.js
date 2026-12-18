// Multi-aircraft ballistics, barrel heat, muzzle flashes, and hit detection for Whoop Sim v8.
// Supports WW2 Gunship MGs, Black Hawk twin miniguns, and Fighter Jet 20mm Vulcan cannon.
// Uses one pre-allocated InstancedMesh (hidden when idle so solo non-combat play adds 0 draw calls).

import * as THREE from 'three';
import { COMBAT_DRONE_IDS, getDroneClass } from './config.js';

const MAX_BULLETS = 96;
const MAX_ORDNANCE = 24;
const MAX_FLARES = 48;
const MAX_FX_PUFFS = 120;
const BULLET_LIFE_S = 1.6;
const ORDNANCE_LIFE_S = 4.6;
const FLARE_LIFE_S = 2.4;
const PUFF_LIFE_S = 0.75;
const COOL_RATE_PER_S = 28;
const COOL_DELAY_S = 0.24;
const OVERHEAT_RESET_HEAT = 35;
const FLARE_MAX_CHARGES = 3;
const FLARE_RELOAD_SEC = 8.0;
const DEG2RAD = Math.PI / 180;

const DEFAULT_WEAPON = {
  style: 'ww2',
  fireInterval: 0.1,
  bulletSpeed: 84,
  bulletGravity: -4.2,
  spreadRad: 0.011,
  dmg: 20,
  heatPerShot: 5.5,
  barrelX: 0.22,
  barrelY: -0.09,
  barrelZ: -0.46,
  tracerLen: 1.35,
  tracerColor: 0xffb84d,
};

function distSqPointToSegment(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq <= 1e-8) {
    const dx = px - ax;
    const dy = py - ay;
    const dz = pz - az;
    return dx * dx + dy * dy + dz * dz;
  }
  let t = ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz;
}

function pointInsideCollider(x, y, z, colliders) {
  if (!colliders || y <= 0.03) return y <= 0.03;
  for (let i = 0; i < colliders.length; i += 1) {
    const c = colliders[i];
    if (
      x >= c.minX &&
      x <= c.maxX &&
      y >= c.minY &&
      y <= c.maxY &&
      z >= c.minZ &&
      z <= c.maxZ
    ) {
      return true;
    }
  }
  return false;
}

export class WeaponSystem {
  constructor({ scene, world, audio }) {
    this.scene = scene;
    this.world = world;
    this.audio = audio;

    this.heat = 0;
    this.overheated = false;
    this.fireCooldown = 0;
    this.coolDelayTimer = 0;
    this.barrelIndex = 0;
    this.shotsFired = 0;
    this.activeBullets = 0;
    this.activeOrdnance = 0;
    this.activeFlares = 0;
    this.activePuffs = 0;
    this.secAmmo = 2;
    this.secMax = 2;
    this.secReloadTimer = 0;
    this.secType = 'sidewinder';
    this.secName = 'AIM-9M';
    this.flareCharges = FLARE_MAX_CHARGES;
    this.flareReloadTimer = 0;
    this.lockTargetId = null;
    this.lockTargetName = '';
    this.lockProgress = 0;
    this.locked = false;
    this.incomingMissileThreat = false;
    this.muzzleFlashTimer = 0;
    this.remoteFireTimers = new Map();
    this._puffCursor = 0;

    // Single InstancedMesh for all tracer rounds (hidden when 0 active bullets)
    const geo = new THREE.BoxGeometry(0.06, 0.06, 1.35);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.tracerMesh = new THREE.InstancedMesh(geo, mat, MAX_BULLETS);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.visible = false;
    this._tmpColor = new THREE.Color(0xffb84d);
    for (let i = 0; i < MAX_BULLETS; i += 1) {
      this.tracerMesh.setColorAt(i, this._tmpColor);
    }
    if (this.tracerMesh.instanceColor) this.tracerMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.tracerMesh);

    // Pooled InstancedMesh for Missiles / Rockets / Flak (hidden when 0 active)
    const ordGeo = new THREE.BoxGeometry(0.18, 0.18, 1.15);
    const ordMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.ordnanceMesh = new THREE.InstancedMesh(ordGeo, ordMat, MAX_ORDNANCE);
    this.ordnanceMesh.frustumCulled = false;
    this.ordnanceMesh.visible = false;
    this.scene.add(this.ordnanceMesh);

    // Pooled InstancedMesh for Countermeasure Flares (hidden when 0 active)
    const flGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    const flMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.flareMesh = new THREE.InstancedMesh(flGeo, flMat, MAX_FLARES);
    this.flareMesh.frustumCulled = false;
    this.flareMesh.visible = false;
    this.scene.add(this.flareMesh);

    // Pooled InstancedMesh for Smoke Trails, Explosion Fireballs & Flak Airbursts (hidden when 0 active)
    const puffGeo = new THREE.BoxGeometry(0.55, 0.55, 0.55);
    const puffMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
    });
    this.fxPuffMesh = new THREE.InstancedMesh(puffGeo, puffMat, MAX_FX_PUFFS);
    this.fxPuffMesh.frustumCulled = false;
    this.fxPuffMesh.visible = false;
    this.scene.add(this.fxPuffMesh);

    // Pre-allocated 2 additive muzzle flash sprites
    this.muzzleSprites = [];
    for (let i = 0; i < 2; i += 1) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.world.sharedGlowTex,
          color: 0xffae42,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sp.scale.set(0.55, 0.55, 1);
      sp.visible = false;
      this.scene.add(sp);
      this.muzzleSprites.push(sp);
    }

    this.bullets = Array.from({ length: MAX_BULLETS }, () => ({
      active: false,
      isLocal: false,
      px: 0,
      py: 0,
      pz: 0,
      prevX: 0,
      prevY: 0,
      prevZ: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: -4.2,
      dmg: 20,
      tracerLen: 1.35,
      colorHex: 0xffb84d,
      age: 0,
      maxAge: BULLET_LIFE_S,
    }));

    this.ordnance = Array.from({ length: MAX_ORDNANCE }, () => ({
      active: false,
      isLocal: false,
      ownerId: null,
      type: 'hydra', // 'sidewinder' | 'hydra' | 'flak'
      px: 0,
      py: 0,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      speed: 90,
      turnRate: 3.5,
      dmg: 32,
      splashRadius: 4.5,
      proxRadius: 3.2,
      targetId: null,
      spoofed: false,
      spoofX: 0,
      spoofY: 0,
      spoofZ: 0,
      smokeAccum: 0,
      age: 0,
      maxAge: ORDNANCE_LIFE_S,
      colorHex: 0xff9f40,
    }));

    this.flares = Array.from({ length: MAX_FLARES }, () => ({
      active: false,
      px: 0,
      py: 0,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      smokeAccum: 0,
      age: 0,
      maxAge: FLARE_LIFE_S,
      colorHex: 0xffe480,
    }));

    this.puffs = Array.from({ length: MAX_FX_PUFFS }, () => ({
      active: false,
      px: 0,
      py: 0,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      startScale: 0.6,
      endScale: 2.2,
      age: 0,
      maxAge: PUFF_LIFE_S,
      colorHex: 0xd8dce0,
    }));

    this._axisX = new THREE.Vector3(1, 0, 0);
    this._baseFwd = new THREE.Vector3(0, 0, -1);
    this._tiltQuat = new THREE.Quaternion();
    this._aimQuat = new THREE.Quaternion();
    this._dir = new THREE.Vector3();
    this._desiredDir = new THREE.Vector3();
    this._muzzlePos = new THREE.Vector3();
    this._hitPos = new THREE.Vector3();
    this._hitVel = new THREE.Vector3(0, 2.0, 0);
    this._mat4 = new THREE.Matrix4();
    this._bPos = new THREE.Vector3();
    this._bQuat = new THREE.Quaternion();
    this._bScale = new THREE.Vector3(1, 1, 1);
    this.resetCombatLoadout('gunship');
  }

  resetCombatLoadout(droneId = 'gunship') {
    const cls = getDroneClass(droneId);
    const sec = cls.secondary || { type: 'flak', name: '40MM FLAK', ammoMax: 4, reloadSec: 4.0 };
    this.secType = sec.type || 'flak';
    this.secName = sec.name || 'ORDNANCE';
    this.secMax = sec.ammoMax || 2;
    this.secAmmo = this.secMax;
    this.secReloadTimer = 0;
    this.flareCharges = FLARE_MAX_CHARGES;
    this.flareReloadTimer = 0;
    this.lockTargetId = null;
    this.lockTargetName = '';
    this.lockProgress = 0;
    this.locked = false;
  }

  restockAll() {
    this.secAmmo = this.secMax;
    this.secReloadTimer = 0;
    this.flareCharges = FLARE_MAX_CHARGES;
    this.flareReloadTimer = 0;
    this.heat = 0;
    this.overheated = false;
  }

  _allocOrdnance() {
    for (let i = 0; i < MAX_ORDNANCE; i += 1) {
      if (!this.ordnance[i].active) return this.ordnance[i];
    }
    return this.ordnance[0];
  }

  _allocFlare() {
    for (let i = 0; i < MAX_FLARES; i += 1) {
      if (!this.flares[i].active) return this.flares[i];
    }
    return this.flares[0];
  }

  spawnSmokePuff(x, y, z, vx = 0, vy = 1.2, vz = 0, startScale = 0.6, endScale = 2.0, colorHex = 0xbfc7d2, life = PUFF_LIFE_S) {
    const p = this.puffs[this._puffCursor];
    this._puffCursor = (this._puffCursor + 1) % MAX_FX_PUFFS;
    p.active = true;
    p.px = x;
    p.py = y;
    p.pz = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.startScale = startScale;
    p.endScale = endScale;
    p.colorHex = colorHex;
    p.age = 0;
    p.maxAge = life;
  }

  spawnExplosion(pos, radius = 5, colorHex = 0xff6b2b) {
    if (!pos) return;
    const rings = Math.max(8, Math.min(18, Math.round(radius * 2.4)));
    for (let i = 0; i < rings; i += 1) {
      const a = (i / rings) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.5 + Math.random() * (radius * 1.4);
      const vy = (Math.random() - 0.15) * (radius * 1.4);
      this.spawnSmokePuff(
        pos.x + Math.cos(a) * 0.4,
        pos.y + Math.random() * 0.4,
        pos.z + Math.sin(a) * 0.4,
        Math.cos(a) * spd,
        vy,
        Math.sin(a) * spd,
        1.2,
        radius * 0.95,
        i % 3 === 0 ? 0xffd166 : i % 3 === 1 ? colorHex : 0x3b3532,
        0.58 + Math.random() * 0.25
      );
    }
    this.world?.triggerCrashDebris(pos, this._hitVel, Math.min(1.2, radius * 0.22), colorHex);
  }

  _spawnSingleOrdnance({ type, px, py, pz, vx, vy, vz, speed, turnRate, dmg, splashRadius, proxRadius, targetId, isLocal, ownerId }) {
    const o = this._allocOrdnance();
    o.active = true;
    o.type = type;
    o.isLocal = isLocal;
    o.ownerId = ownerId || null;
    o.px = px;
    o.py = py;
    o.pz = pz;
    o.vx = vx;
    o.vy = vy;
    o.vz = vz;
    o.speed = speed;
    o.turnRate = turnRate || 3.4;
    o.dmg = dmg;
    o.splashRadius = splashRadius || 4.5;
    o.proxRadius = proxRadius || 3.2;
    o.targetId = targetId || null;
    o.spoofed = false;
    o.smokeAccum = 0;
    o.age = 0;
    o.maxAge = type === 'flak' ? 1.85 : ORDNANCE_LIFE_S;
    o.colorHex = type === 'sidewinder' ? 0x7df9ff : type === 'hydra' ? 0xff9f40 : 0xffd166;
  }

  fireSecondary({ enabled = false, droneId = 'gunship', physics, cameraTiltDeg = 22, ownerId = 'local', onSpawnNet = null }) {
    if (!enabled || !physics || this.secAmmo <= 0) return false;
    const cls = getDroneClass(droneId);
    const sec = cls.secondary;
    if (!sec) return false;

    this.secAmmo -= 1;
    this.secReloadTimer = sec.reloadSec || 5.0;

    this._tiltQuat.setFromAxisAngle(this._axisX, cameraTiltDeg * DEG2RAD);
    this._aimQuat.copy(physics.quaternion).multiply(this._tiltQuat);
    this._dir.copy(this._baseFwd).applyQuaternion(this._aimQuat).normalize();
    const extraSpd = cls.flightModel === 'jet' || (cls.flightModel === 'vtol' && physics.vtolBlend > 0.5)
      ? physics.velocity.length() * 0.45
      : 0;
    const spd = (sec.speed || 90) + extraSpd;

    if (sec.type === 'hydra') {
      const count = sec.burstCount || 2;
      for (let k = 0; k < count; k += 1) {
        const side = k % 2 === 0 ? -1 : 1;
        this._muzzlePos.set(side * 0.85, -0.18, -0.6).applyQuaternion(this._aimQuat).add(physics.position);
        const spreadX = (Math.random() - 0.5) * 0.03;
        const spreadY = (Math.random() - 0.5) * 0.03;
        const vx = (this._dir.x + spreadX) * spd;
        const vy = (this._dir.y + spreadY) * spd;
        const vz = this._dir.z * spd;
        this._spawnSingleOrdnance({
          type: 'hydra',
          px: this._muzzlePos.x,
          py: this._muzzlePos.y,
          pz: this._muzzlePos.z,
          vx,
          vy,
          vz,
          speed: spd,
          dmg: sec.dmg || 32,
          splashRadius: sec.splashRadius || 4.5,
          proxRadius: 3.0,
          targetId: null,
          isLocal: true,
          ownerId,
        });
        onSpawnNet?.({ kind: 'ordnance', type: 'hydra', px: this._muzzlePos.x, py: this._muzzlePos.y, pz: this._muzzlePos.z, vx, vy, vz, speed: spd, targetId: null });
      }
      this.audio?.playRocketSalvo();
    } else {
      const tId = sec.type === 'sidewinder' && this.locked ? this.lockTargetId : null;
      this._muzzlePos.set(0, -0.22, -0.7).applyQuaternion(this._aimQuat).add(physics.position);
      const vx = this._dir.x * spd;
      const vy = this._dir.y * spd;
      const vz = this._dir.z * spd;
      this._spawnSingleOrdnance({
        type: sec.type || 'flak',
        px: this._muzzlePos.x,
        py: this._muzzlePos.y,
        pz: this._muzzlePos.z,
        vx,
        vy,
        vz,
        speed: spd,
        turnRate: sec.turnRate || 3.5,
        dmg: sec.dmg || 45,
        splashRadius: sec.splashRadius || 4.8,
        proxRadius: sec.proxRadius || 3.4,
        targetId: tId,
        isLocal: true,
        ownerId,
      });
      onSpawnNet?.({ kind: 'ordnance', type: sec.type || 'flak', px: this._muzzlePos.x, py: this._muzzlePos.y, pz: this._muzzlePos.z, vx, vy, vz, speed: spd, targetId: tId });
      this.audio?.playMissileLaunch();
    }
    return true;
  }

  deployFlares({ enabled = false, physics, onSpawnNet = null }) {
    if (!enabled || !physics || this.flareCharges <= 0) return false;
    this.flareCharges -= 1;
    this.flareReloadTimer = FLARE_RELOAD_SEC;
    this._spawnFlareBurst(physics.position, physics.velocity);
    // Immediate decoy chance for close incoming missiles targeting local
    for (let i = 0; i < MAX_ORDNANCE; i += 1) {
      const o = this.ordnance[i];
      if (!o.active || o.isLocal || o.type !== 'sidewinder') continue;
      if (Math.hypot(o.px - physics.position.x, o.py - physics.position.y, o.pz - physics.position.z) < 75) {
        o.spoofed = true;
        o.spoofX = physics.position.x + (Math.random() - 0.5) * 26;
        o.spoofY = Math.max(2, physics.position.y - 6 - Math.random() * 8);
        o.spoofZ = physics.position.z + (Math.random() - 0.5) * 26;
      }
    }
    this.audio?.playFlarePop();
    onSpawnNet?.({
      kind: 'flares',
      px: physics.position.x,
      py: physics.position.y,
      pz: physics.position.z,
      vx: physics.velocity.x,
      vy: physics.velocity.y,
      vz: physics.velocity.z,
    });
    return true;
  }

  _spawnFlareBurst(pos, vel) {
    for (let k = 0; k < 8; k += 1) {
      const f = this._allocFlare();
      const ang = (k / 8) * Math.PI * 2 + Math.random() * 0.4;
      f.active = true;
      f.px = pos.x;
      f.py = pos.y;
      f.pz = pos.z;
      f.vx = (vel?.x || 0) * 0.35 + Math.cos(ang) * (7 + Math.random() * 5);
      f.vy = (vel?.y || 0) * 0.2 - 1.5 + Math.random() * 4;
      f.vz = (vel?.z || 0) * 0.35 + Math.sin(ang) * (7 + Math.random() * 5);
      f.smokeAccum = 0;
      f.age = 0;
      f.maxAge = FLARE_LIFE_S;
      f.colorHex = k % 2 === 0 ? 0xffe480 : 0xff9f40;
    }
  }

  spawnRemoteOrdnance(pkt) {
    if (!pkt) return;
    this._spawnSingleOrdnance({
      type: pkt.type || 'hydra',
      px: pkt.px || 0,
      py: pkt.py || 2,
      pz: pkt.pz || 0,
      vx: pkt.vx || 0,
      vy: pkt.vy || 0,
      vz: pkt.vz || -80,
      speed: pkt.speed || 90,
      dmg: 0,
      splashRadius: 4.5,
      proxRadius: 3.0,
      targetId: pkt.targetId || null,
      isLocal: false,
      ownerId: pkt.senderId || 'remote',
    });
    this.audio?.playMissileLaunch();
  }

  spawnRemoteFlares(pkt) {
    if (!pkt) return;
    this._spawnFlareBurst(
      { x: pkt.px || 0, y: pkt.py || 2, z: pkt.pz || 0 },
      { x: pkt.vx || 0, y: pkt.vy || 0, z: pkt.vz || 0 }
    );
  }

  updateLock(dt, { enabled = false, droneId = 'gunship', physics, cameraTiltDeg = 22, targets = [], localTeam = 'none' }) {
    const cls = getDroneClass(droneId);
    const hasSidewinder = enabled && physics && cls.secondary?.type === 'sidewinder';
    if (!hasSidewinder) {
      this.lockTargetId = null;
      this.lockTargetName = '';
      this.lockProgress = 0;
      this.locked = false;
      return;
    }

    this._tiltQuat.setFromAxisAngle(this._axisX, cameraTiltDeg * DEG2RAD);
    this._aimQuat.copy(physics.quaternion).multiply(this._tiltQuat);
    this._dir.copy(this._baseFwd).applyQuaternion(this._aimQuat).normalize();

    let bestTarget = null;
    let bestDot = 0.962; // ~15.8 degree lock cone
    for (let i = 0; i < targets.length; i += 1) {
      const t = targets[i];
      if (!t || t.alive === false || !t.position) continue;
      if (localTeam !== 'none' && t.team && t.team === localTeam) continue;
      const dx = t.position.x - physics.position.x;
      const dy = t.position.y - physics.position.y;
      const dz = t.position.z - physics.position.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 4 || dist > 200) continue;
      const dot = (dx * this._dir.x + dy * this._dir.y + dz * this._dir.z) / dist;
      if (dot > bestDot) {
        bestDot = dot;
        bestTarget = t;
      }
    }

    if (bestTarget) {
      if (this.lockTargetId !== bestTarget.id) {
        this.lockTargetId = bestTarget.id;
        this.lockTargetName = bestTarget.callsign || 'BANDIT';
        this.lockProgress = 0;
        this.locked = false;
      }
      const lockTime = cls.secondary.lockTime || 1.15;
      this.lockProgress = Math.min(1, this.lockProgress + dt / lockTime);
      this.locked = this.lockProgress >= 1;
    } else {
      this.lockTargetId = null;
      this.lockTargetName = '';
      this.lockProgress = Math.max(0, this.lockProgress - dt * 1.5);
      this.locked = false;
    }
  }

  _allocBullet() {
    for (let i = 0; i < MAX_BULLETS; i += 1) {
      if (!this.bullets[i].active) return this.bullets[i];
    }
    return this.bullets[0];
  }

  _spawnRound(basePos, baseQuat, tiltDeg, side, isLocal, wCfg, extraSpeed = 0) {
    this._tiltQuat.setFromAxisAngle(this._axisX, tiltDeg * DEG2RAD);
    this._aimQuat.copy(baseQuat).multiply(this._tiltQuat);

    this._dir.copy(this._baseFwd).applyQuaternion(this._aimQuat).normalize();
    const spread = wCfg.spreadRad ?? 0.011;
    if (spread > 0) {
      this._dir.x += (Math.random() - 0.5) * 2 * spread;
      this._dir.y += (Math.random() - 0.5) * 2 * spread;
      this._dir.z += (Math.random() - 0.5) * 2 * spread;
      this._dir.normalize();
    }

    this._muzzlePos
      .set(side * (wCfg.barrelX || 0.22), wCfg.barrelY ?? -0.09, wCfg.barrelZ ?? -0.46)
      .applyQuaternion(this._aimQuat)
      .add(basePos);

    const speed = (wCfg.bulletSpeed || 84) + Math.max(0, extraSpeed);
    const b = this._allocBullet();
    b.active = true;
    b.isLocal = isLocal;
    b.px = this._muzzlePos.x;
    b.py = this._muzzlePos.y;
    b.pz = this._muzzlePos.z;
    b.prevX = b.px;
    b.prevY = b.py;
    b.prevZ = b.pz;
    b.vx = this._dir.x * speed;
    b.vy = this._dir.y * speed;
    b.vz = this._dir.z * speed;
    b.gravity = wCfg.bulletGravity ?? -4.2;
    b.dmg = wCfg.dmg || 20;
    b.tracerLen = wCfg.tracerLen || 1.35;
    b.colorHex = wCfg.tracerColor || 0xffb84d;
    b.age = 0;
    b.maxAge = BULLET_LIFE_S;
  }

  update(
    dt,
    {
      enabled = false,
      firing = false,
      droneId = 'gunship',
      physics,
      cameraTiltDeg = 22,
      remoteTargets = [],
      botTargets = [],
      destructibles = [],
      localTeam = 'none',
      colliders = null,
      onHitRemote = null,
      onHitBot = null,
      onHitDestructible = null,
      onSplashExplosion = null,
    }
  ) {
    let firedNow = false;
    let activeMuzzleSide = 0;
    const localCls = getDroneClass(droneId);
    const wCfg = localCls.weapon || DEFAULT_WEAPON;

    // Reload timers for secondary ordnance & flares
    const secCfg = localCls.secondary;
    if (secCfg) {
      if (this.secAmmo < this.secMax) {
        this.secReloadTimer -= dt;
        if (this.secReloadTimer <= 0) {
          this.secAmmo += 1;
          this.secReloadTimer = this.secAmmo < this.secMax ? (secCfg.reloadSec || 5.0) : 0;
        }
      }
    }
    if (this.flareCharges < FLARE_MAX_CHARGES) {
      this.flareReloadTimer -= dt;
      if (this.flareReloadTimer <= 0) {
        this.flareCharges += 1;
        this.flareReloadTimer = this.flareCharges < FLARE_MAX_CHARGES ? FLARE_RELOAD_SEC : 0;
      }
    }

    if (this.fireCooldown > 0) {
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    }
    if (this.coolDelayTimer > 0) {
      this.coolDelayTimer = Math.max(0, this.coolDelayTimer - dt);
    } else if (this.heat > 0) {
      this.heat = Math.max(0, this.heat - COOL_RATE_PER_S * dt);
      if (this.overheated && this.heat <= OVERHEAT_RESET_HEAT) {
        this.overheated = false;
      }
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    }

    // Local aircraft firing
    if (enabled && firing && !this.overheated && this.fireCooldown <= 0 && physics) {
      this.fireCooldown = wCfg.fireInterval || 0.1;
      this.coolDelayTimer = COOL_DELAY_S;
      const side = this.barrelIndex % 2 === 0 ? -1 : 1;
      activeMuzzleSide = side;
      this.barrelIndex += 1;
      this.shotsFired += 1;

      const forwardBoost =
        localCls.flightModel === 'jet' || (localCls.flightModel === 'vtol' && physics.vtolBlend > 0.5)
          ? physics.velocity.length() * 0.5
          : 0;
      this._spawnRound(physics.position, physics.quaternion, cameraTiltDeg, side, true, wCfg, forwardBoost);
      this.muzzleFlashTimer = 0.045;
      this.audio?.playWw2Gunshot(false, 0, wCfg.style || 'ww2');
      firedNow = true;

      this.heat = Math.min(100, this.heat + (wCfg.heatPerShot || 5.5));
      if (this.heat >= 100) {
        this.overheated = true;
        this.audio?.playOverheatHiss();
      }
    }

    // Update local muzzle flash sprites
    for (let i = 0; i < 2; i += 1) {
      const sp = this.muzzleSprites[i];
      const side = i === 0 ? -1 : 1;
      if (this.muzzleFlashTimer > 0 && enabled && physics && (activeMuzzleSide === side || activeMuzzleSide === 0)) {
        this._tiltQuat.setFromAxisAngle(this._axisX, cameraTiltDeg * DEG2RAD);
        this._aimQuat.copy(physics.quaternion).multiply(this._tiltQuat);
        sp.position
          .set(side * (wCfg.barrelX || 0.22), wCfg.barrelY ?? -0.09, wCfg.barrelZ ?? -0.46)
          .applyQuaternion(this._aimQuat)
          .add(physics.position);
        sp.visible =
          activeMuzzleSide === side ||
          (this.muzzleFlashTimer > 0.025 && i === (this.barrelIndex + 1) % 2);
      } else {
        sp.visible = false;
      }
    }

    // Remote visual tracer firing
    const seenSlots = new Set();
    for (let i = 0; i < remoteTargets.length; i += 1) {
      const t = remoteTargets[i];
      seenSlots.add(t.slot);
      const rCls = getDroneClass(t.droneId || 'gunship');
      const rCfg = rCls.weapon || DEFAULT_WEAPON;
      let cd = this.remoteFireTimers.get(t.slot) || 0;
      if (cd > 0) cd = Math.max(0, cd - dt);
      if (t.isFiring && cd <= 0) {
        cd = rCfg.fireInterval || 0.1;
        const side = Math.random() < 0.5 ? -1 : 1;
        this._spawnRound(
          t.position,
          t.quaternion,
          rCls.camera?.fpvUptiltDeg ?? 20,
          side,
          false,
          rCfg,
          0
        );
        const dist = physics ? t.position.distanceTo(physics.position) : 30;
        this.audio?.playWw2Gunshot(true, dist, rCfg.style || 'ww2');
      }
      this.remoteFireTimers.set(t.slot, cd);
    }
    for (const slot of this.remoteFireTimers.keys()) {
      if (!seenSlots.has(slot)) this.remoteFireTimers.delete(slot);
    }

    // Update target lock-on
    const allCombats = [];
    for (let i = 0; i < remoteTargets.length; i += 1) allCombats.push(remoteTargets[i]);
    for (let i = 0; i < botTargets.length; i += 1) allCombats.push(botTargets[i]);
    this.updateLock(dt, { enabled, droneId, physics, cameraTiltDeg, targets: allCombats, localTeam });

    // Step active bullets & check collisions / remote pilots / AI bots / destructibles
    let count = 0;
    for (let i = 0; i < MAX_BULLETS; i += 1) {
      const b = this.bullets[i];
      if (!b.active) continue;

      b.age += dt;
      if (b.age >= b.maxAge) {
        b.active = false;
        continue;
      }

      b.prevX = b.px;
      b.prevY = b.py;
      b.prevZ = b.pz;
      b.vy += b.gravity * dt;
      b.px += b.vx * dt;
      b.py += b.vy * dt;
      b.pz += b.vz * dt;

      let hitTarget = null;
      let hitKind = '';
      if (b.isLocal) {
        for (let r = 0; r < remoteTargets.length; r += 1) {
          const t = remoteTargets[r];
          if (localTeam !== 'none' && t.team && t.team === localTeam) continue;
          const hitRad = COMBAT_DRONE_IDS.includes(t.droneId) ? 1.7 : 1.15;
          const d2 = distSqPointToSegment(t.position.x, t.position.y, t.position.z, b.prevX, b.prevY, b.prevZ, b.px, b.py, b.pz);
          if (d2 <= hitRad * hitRad) {
            hitTarget = t;
            hitKind = 'remote';
            break;
          }
        }
        if (!hitTarget && botTargets.length > 0) {
          for (let r = 0; r < botTargets.length; r += 1) {
            const bt = botTargets[r];
            if (!bt.alive) continue;
            if (localTeam !== 'none' && bt.team && bt.team === localTeam) continue;
            const hitRad = 1.9;
            const d2 = distSqPointToSegment(bt.position.x, bt.position.y, bt.position.z, b.prevX, b.prevY, b.prevZ, b.px, b.py, b.pz);
            if (d2 <= hitRad * hitRad) {
              hitTarget = bt;
              hitKind = 'bot';
              break;
            }
          }
        }
        if (!hitTarget && destructibles.length > 0) {
          for (let r = 0; r < destructibles.length; r += 1) {
            const dtgt = destructibles[r];
            if (!dtgt.alive) continue;
            const hitRad = dtgt.radius || 3.6;
            const d2 = distSqPointToSegment(dtgt.pos.x, dtgt.pos.y, dtgt.pos.z, b.prevX, b.prevY, b.prevZ, b.px, b.py, b.pz);
            if (d2 <= hitRad * hitRad) {
              hitTarget = dtgt;
              hitKind = 'destructible';
              break;
            }
          }
        }
      }

      if (hitTarget) {
        b.active = false;
        this._hitPos.set(b.px, b.py, b.pz);
        this.world.triggerCrashDebris(this._hitPos, this._hitVel, 0.55, 0xff5e3a);
        if (hitKind === 'remote') {
          onHitRemote?.({ targetId: hitTarget.id, targetSlot: hitTarget.slot, dmg: b.dmg, x: b.px, y: b.py, z: b.pz });
        } else if (hitKind === 'bot') {
          onHitBot?.({ botId: hitTarget.id, dmg: b.dmg, x: b.px, y: b.py, z: b.pz });
        } else if (hitKind === 'destructible') {
          onHitDestructible?.({ id: hitTarget.id, dmg: b.dmg, x: b.px, y: b.py, z: b.pz });
        }
        continue;
      }

      if (
        pointInsideCollider(b.px, b.py, b.pz, colliders) ||
        pointInsideCollider((b.prevX + b.px) * 0.5, (b.prevY + b.py) * 0.5, (b.prevZ + b.pz) * 0.5, colliders)
      ) {
        b.active = false;
        this._hitPos.set(b.px, Math.max(0.06, b.py), b.pz);
        this.world.triggerCrashDebris(this._hitPos, this._hitVel, 0.3, 0xffaa33);
        continue;
      }

      this._bPos.set(b.px, b.py, b.pz);
      this._dir.set(b.vx, b.vy, b.vz).normalize();
      this._bQuat.setFromUnitVectors(this._baseFwd, this._dir);
      this._bScale.set(1, 1, b.tracerLen / 1.35);
      this._mat4.compose(this._bPos, this._bQuat, this._bScale);
      this.tracerMesh.setMatrixAt(count, this._mat4);
      this.tracerMesh.setColorAt(count, this._tmpColor.setHex(b.colorHex));
      count += 1;
    }

    this.activeBullets = count;
    this.tracerMesh.count = count;
    this.tracerMesh.visible = count > 0;
    if (count > 0) {
      this.tracerMesh.instanceMatrix.needsUpdate = true;
      if (this.tracerMesh.instanceColor) this.tracerMesh.instanceColor.needsUpdate = true;
    }

    // Step ordnance (missiles, rockets, flak)
    let ordCount = 0;
    let incomingThreat = false;
    for (let i = 0; i < MAX_ORDNANCE; i += 1) {
      const o = this.ordnance[i];
      if (!o.active) continue;
      o.age += dt;
      if (o.age >= o.maxAge) {
        if (o.type === 'flak') {
          this._detonateOrdnance(o, { remoteTargets, botTargets, destructibles, localTeam, onHitRemote, onHitBot, onHitDestructible, onSplashExplosion });
        } else {
          o.active = false;
        }
        continue;
      }

      // Homing guidance for Sidewinders (unless decoyed by active flares!)
      if (o.type === 'sidewinder') {
        if (!o.spoofed && o.targetId) {
          // Check flare decoy proximity around missile
          for (let f = 0; f < MAX_FLARES; f += 1) {
            const fl = this.flares[f];
            if (!fl.active) continue;
            if (Math.hypot(fl.px - o.px, fl.py - o.py, fl.pz - o.pz) < 18) {
              o.spoofed = true;
              o.spoofX = fl.px;
              o.spoofY = fl.py;
              o.spoofZ = fl.pz;
              break;
            }
          }
        }
        let tx = o.spoofX;
        let ty = o.spoofY;
        let tz = o.spoofZ;
        let hasSeek = o.spoofed;
        if (!o.spoofed && o.targetId) {
          const tgt = allCombats.find((c) => c.id === o.targetId && c.alive !== false);
          if (tgt) {
            tx = tgt.position.x;
            ty = tgt.position.y;
            tz = tgt.position.z;
            hasSeek = true;
          }
        }
        if (hasSeek) {
          this._desiredDir.set(tx - o.px, ty - o.py, tz - o.pz);
          if (this._desiredDir.lengthSq() > 0.1) {
            this._desiredDir.normalize();
            this._dir.set(o.vx, o.vy, o.vz).normalize();
            const blend = Math.min(1, o.turnRate * dt);
            this._dir.lerp(this._desiredDir, blend).normalize();
            o.vx = this._dir.x * o.speed;
            o.vy = this._dir.y * o.speed;
            o.vz = this._dir.z * o.speed;
          }
        }
      } else if (o.type === 'flak') {
        o.vy -= 4.5 * dt;
      }

      o.px += o.vx * dt;
      o.py += o.vy * dt;
      o.pz += o.vz * dt;

      if (!o.isLocal && physics) {
        const distMe = Math.hypot(o.px - physics.position.x, o.py - physics.position.y, o.pz - physics.position.z);
        if (distMe < 145) incomingThreat = true;
      }

      // Smoke trail puffs
      o.smokeAccum += dt;
      if (o.smokeAccum >= 0.035) {
        o.smokeAccum = 0;
        this.spawnSmokePuff(o.px, o.py, o.pz, 0, 0.4, 0, 0.35, 1.35, 0xe2e8f0, 0.45);
      }

      // Detonation checks
      let shouldBoom = pointInsideCollider(o.px, o.py, o.pz, colliders);
      if (!shouldBoom && o.isLocal) {
        for (let r = 0; r < allCombats.length; r += 1) {
          const c = allCombats[r];
          if (!c || c.alive === false || !c.position) continue;
          if (localTeam !== 'none' && c.team && c.team === localTeam) continue;
          if (Math.hypot(c.position.x - o.px, c.position.y - o.py, c.position.z - o.pz) <= o.proxRadius) {
            shouldBoom = true;
            break;
          }
        }
        if (!shouldBoom) {
          for (let r = 0; r < destructibles.length; r += 1) {
            const dObj = destructibles[r];
            if (!dObj.alive) continue;
            if (Math.hypot(dObj.pos.x - o.px, dObj.pos.y - o.py, dObj.pos.z - o.pz) <= (dObj.radius || 3.6) + 1.2) {
              shouldBoom = true;
              break;
            }
          }
        }
      }

      if (shouldBoom) {
        this._detonateOrdnance(o, { remoteTargets, botTargets, destructibles, localTeam, onHitRemote, onHitBot, onHitDestructible, onSplashExplosion });
        continue;
      }

      this._bPos.set(o.px, o.py, o.pz);
      this._dir.set(o.vx, o.vy, o.vz).normalize();
      this._bQuat.setFromUnitVectors(this._baseFwd, this._dir);
      this._bScale.set(1, 1, o.type === 'sidewinder' ? 1.4 : 1.0);
      this._mat4.compose(this._bPos, this._bQuat, this._bScale);
      this.ordnanceMesh.setMatrixAt(ordCount, this._mat4);
      this.ordnanceMesh.setColorAt(ordCount, this._tmpColor.setHex(o.colorHex));
      ordCount += 1;
    }
    this.incomingMissileThreat = incomingThreat;
    this.activeOrdnance = ordCount;
    this.ordnanceMesh.count = ordCount;
    this.ordnanceMesh.visible = ordCount > 0;
    if (ordCount > 0) {
      this.ordnanceMesh.instanceMatrix.needsUpdate = true;
      if (this.ordnanceMesh.instanceColor) this.ordnanceMesh.instanceColor.needsUpdate = true;
    }

    // Step countermeasure flares
    let flCount = 0;
    for (let i = 0; i < MAX_FLARES; i += 1) {
      const f = this.flares[i];
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.maxAge || f.py <= 0.1) {
        f.active = false;
        continue;
      }
      f.vy -= 5.4 * dt;
      f.px += f.vx * dt;
      f.py += f.vy * dt;
      f.pz += f.vz * dt;
      f.smokeAccum += dt;
      if (f.smokeAccum >= 0.08) {
        f.smokeAccum = 0;
        this.spawnSmokePuff(f.px, f.py, f.pz, 0, 0.5, 0, 0.45, 1.4, 0xf8fafc, 0.55);
      }
      this._bPos.set(f.px, f.py, f.pz);
      this._bQuat.identity();
      this._bScale.setScalar(1.0);
      this._mat4.compose(this._bPos, this._bQuat, this._bScale);
      this.flareMesh.setMatrixAt(flCount, this._mat4);
      this.flareMesh.setColorAt(flCount, this._tmpColor.setHex(f.colorHex));
      flCount += 1;
    }
    this.activeFlares = flCount;
    this.flareMesh.count = flCount;
    this.flareMesh.visible = flCount > 0;
    if (flCount > 0) {
      this.flareMesh.instanceMatrix.needsUpdate = true;
      if (this.flareMesh.instanceColor) this.flareMesh.instanceColor.needsUpdate = true;
    }

    // Step smoke & explosion puffs
    let puffCount = 0;
    for (let i = 0; i < MAX_FX_PUFFS; i += 1) {
      const p = this.puffs[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }
      p.px += p.vx * dt;
      p.py += p.vy * dt;
      p.pz += p.vz * dt;
      const tNorm = p.age / p.maxAge;
      const sc = (p.startScale + (p.endScale - p.startScale) * tNorm) * (1 - tNorm * 0.45);
      this._bPos.set(p.px, p.py, p.pz);
      this._bQuat.identity();
      this._bScale.setScalar(Math.max(0.05, sc));
      this._mat4.compose(this._bPos, this._bQuat, this._bScale);
      this.fxPuffMesh.setMatrixAt(puffCount, this._mat4);
      this.fxPuffMesh.setColorAt(puffCount, this._tmpColor.setHex(p.colorHex));
      puffCount += 1;
    }
    this.activePuffs = puffCount;
    this.fxPuffMesh.count = puffCount;
    this.fxPuffMesh.visible = puffCount > 0;
    if (puffCount > 0) {
      this.fxPuffMesh.instanceMatrix.needsUpdate = true;
      if (this.fxPuffMesh.instanceColor) this.fxPuffMesh.instanceColor.needsUpdate = true;
    }

    return { firedNow };
  }

  _detonateOrdnance(o, { remoteTargets, botTargets, destructibles, localTeam, onHitRemote, onHitBot, onHitDestructible, onSplashExplosion }) {
    o.active = false;
    this._hitPos.set(o.px, Math.max(0.2, o.py), o.pz);
    this.spawnExplosion(this._hitPos, o.splashRadius || 4.8, o.type === 'sidewinder' ? 0xff4d2e : 0xffaa3b);
    this.audio?.playExplosion(o.type === 'sidewinder' ? 1.0 : 0.78);
    if (!o.isLocal) return;
    onSplashExplosion?.({ x: o.px, y: o.py, z: o.pz, radius: o.splashRadius });

    const rMax = o.splashRadius || 4.8;
    for (let i = 0; i < remoteTargets.length; i += 1) {
      const t = remoteTargets[i];
      if (!t || !t.position) continue;
      if (localTeam !== 'none' && t.team && t.team === localTeam) continue;
      const d = Math.hypot(t.position.x - o.px, t.position.y - o.py, t.position.z - o.pz);
      if (d <= rMax + 1.4) {
        const dmg = Math.max(10, Math.round(o.dmg * (1 - (d / (rMax + 2)) * 0.55)));
        onHitRemote?.({ targetId: t.id, targetSlot: t.slot, dmg, x: o.px, y: o.py, z: o.pz });
      }
    }
    for (let i = 0; i < botTargets.length; i += 1) {
      const bt = botTargets[i];
      if (!bt || !bt.alive || !bt.position) continue;
      if (localTeam !== 'none' && bt.team && bt.team === localTeam) continue;
      const d = Math.hypot(bt.position.x - o.px, bt.position.y - o.py, bt.position.z - o.pz);
      if (d <= rMax + 1.6) {
        const dmg = Math.max(10, Math.round(o.dmg * (1 - (d / (rMax + 2)) * 0.55)));
        onHitBot?.({ botId: bt.id, dmg, x: o.px, y: o.py, z: o.pz });
      }
    }
    for (let i = 0; i < destructibles.length; i += 1) {
      const ds = destructibles[i];
      if (!ds || !ds.alive) continue;
      const d = Math.hypot(ds.pos.x - o.px, ds.pos.y - o.py, ds.pos.z - o.pz);
      if (d <= rMax + (ds.radius || 3.6)) {
        onHitDestructible?.({ id: ds.id, dmg: o.dmg * 1.4, x: o.px, y: o.py, z: o.pz });
      }
    }
  }

  clear() {
    this.heat = 0;
    this.overheated = false;
    this.fireCooldown = 0;
    this.coolDelayTimer = 0;
    this.muzzleFlashTimer = 0;
    this.activeBullets = 0;
    this.activeOrdnance = 0;
    this.activeFlares = 0;
    this.activePuffs = 0;
    this.lockTargetId = null;
    this.lockTargetName = '';
    this.lockProgress = 0;
    this.locked = false;
    this.incomingMissileThreat = false;
    this.remoteFireTimers.clear();
    for (let i = 0; i < MAX_BULLETS; i += 1) this.bullets[i].active = false;
    for (let i = 0; i < MAX_ORDNANCE; i += 1) this.ordnance[i].active = false;
    for (let i = 0; i < MAX_FLARES; i += 1) this.flares[i].active = false;
    for (let i = 0; i < MAX_FX_PUFFS; i += 1) this.puffs[i].active = false;
    this.tracerMesh.count = 0;
    this.tracerMesh.visible = false;
    this.ordnanceMesh.count = 0;
    this.ordnanceMesh.visible = false;
    this.flareMesh.count = 0;
    this.flareMesh.visible = false;
    this.fxPuffMesh.count = 0;
    this.fxPuffMesh.visible = false;
    for (const sp of this.muzzleSprites) sp.visible = false;
  }
}
