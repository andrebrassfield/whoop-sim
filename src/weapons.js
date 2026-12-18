// Multi-aircraft ballistics, barrel heat, muzzle flashes, and hit detection for Whoop Sim v8.
// Supports WW2 Gunship MGs, Black Hawk twin miniguns, and Fighter Jet 20mm Vulcan cannon.
// Uses one pre-allocated InstancedMesh (hidden when idle so solo non-combat play adds 0 draw calls).

import * as THREE from 'three';
import { COMBAT_DRONE_IDS, getDroneClass } from './config.js';

const MAX_BULLETS = 96;
const BULLET_LIFE_S = 1.6;
const COOL_RATE_PER_S = 28;
const COOL_DELAY_S = 0.24;
const OVERHEAT_RESET_HEAT = 35;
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
    this.muzzleFlashTimer = 0;
    this.remoteFireTimers = new Map();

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

    this._axisX = new THREE.Vector3(1, 0, 0);
    this._baseFwd = new THREE.Vector3(0, 0, -1);
    this._tiltQuat = new THREE.Quaternion();
    this._aimQuat = new THREE.Quaternion();
    this._dir = new THREE.Vector3();
    this._muzzlePos = new THREE.Vector3();
    this._hitPos = new THREE.Vector3();
    this._hitVel = new THREE.Vector3(0, 2.0, 0);
    this._mat4 = new THREE.Matrix4();
    this._bPos = new THREE.Vector3();
    this._bQuat = new THREE.Quaternion();
    this._bScale = new THREE.Vector3(1, 1, 1);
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
      colliders = null,
      onHitRemote = null,
    }
  ) {
    let firedNow = false;
    let activeMuzzleSide = 0;
    const localCls = getDroneClass(droneId);
    const wCfg = localCls.weapon || DEFAULT_WEAPON;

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

      const forwardBoost = localCls.flightModel === 'jet' ? physics.velocity.length() * 0.5 : 0;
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

    // Step active bullets & check collisions / target hits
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
      if (b.isLocal && remoteTargets.length > 0) {
        for (let r = 0; r < remoteTargets.length; r += 1) {
          const t = remoteTargets[r];
          const hitRad = COMBAT_DRONE_IDS.includes(t.droneId) ? 1.65 : 1.15;
          const d2 = distSqPointToSegment(
            t.position.x,
            t.position.y,
            t.position.z,
            b.prevX,
            b.prevY,
            b.prevZ,
            b.px,
            b.py,
            b.pz
          );
          if (d2 <= hitRad * hitRad) {
            hitTarget = t;
            break;
          }
        }
      }

      if (hitTarget) {
        b.active = false;
        this._hitPos.set(b.px, b.py, b.pz);
        this.world.triggerCrashDebris(this._hitPos, this._hitVel, 0.55, 0xff5e3a);
        onHitRemote?.({
          targetId: hitTarget.id,
          targetSlot: hitTarget.slot,
          dmg: b.dmg,
          x: b.px,
          y: b.py,
          z: b.pz,
        });
        continue;
      }

      if (
        pointInsideCollider(b.px, b.py, b.pz, colliders) ||
        pointInsideCollider(
          (b.prevX + b.px) * 0.5,
          (b.prevY + b.py) * 0.5,
          (b.prevZ + b.pz) * 0.5,
          colliders
        )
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

    return { firedNow };
  }

  clear() {
    this.heat = 0;
    this.overheated = false;
    this.fireCooldown = 0;
    this.coolDelayTimer = 0;
    this.muzzleFlashTimer = 0;
    this.activeBullets = 0;
    this.remoteFireTimers.clear();
    for (let i = 0; i < MAX_BULLETS; i += 1) {
      this.bullets[i].active = false;
    }
    this.tracerMesh.count = 0;
    this.tracerMesh.visible = false;
    for (const sp of this.muzzleSprites) sp.visible = false;
  }
}
