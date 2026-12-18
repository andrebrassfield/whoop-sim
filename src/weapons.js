// WW2 machine gun tracer ballistics, barrel heat, muzzle flashes, and hit detection for Whoop Sim v7.
// Uses one pre-allocated InstancedMesh (hidden when idle so solo non-gunship play adds 0 draw calls).

import * as THREE from 'three';

const MAX_BULLETS = 96;
const FIRE_INTERVAL_S = 0.1; // 600 RPM classic WW2 cadence
const BULLET_SPEED = 84;
const BULLET_GRAVITY = -4.2;
const BULLET_LIFE_S = 1.5;
const SPREAD_RAD = 0.011;
const DAMAGE_PER_HIT = 20;
const HIT_RADIUS = 1.15;
const HEAT_PER_SHOT = 5.5;
const COOL_RATE_PER_S = 28;
const COOL_DELAY_S = 0.24;
const OVERHEAT_RESET_HEAT = 35;
const DEG2RAD = Math.PI / 180;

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

    // Single InstancedMesh for all WW2 amber tracer rounds (hidden when 0 active bullets)
    const geo = new THREE.BoxGeometry(0.055, 0.055, 1.35);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffb84d });
    this.tracerMesh = new THREE.InstancedMesh(geo, mat, MAX_BULLETS);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.visible = false;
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

  _spawnRound(basePos, baseQuat, tiltDeg, side, isLocal, spread = SPREAD_RAD) {
    this._tiltQuat.setFromAxisAngle(this._axisX, tiltDeg * DEG2RAD);
    this._aimQuat.copy(baseQuat).multiply(this._tiltQuat);

    this._dir.copy(this._baseFwd).applyQuaternion(this._aimQuat).normalize();
    if (spread > 0) {
      this._dir.x += (Math.random() - 0.5) * 2 * spread;
      this._dir.y += (Math.random() - 0.5) * 2 * spread;
      this._dir.z += (Math.random() - 0.5) * 2 * spread;
      this._dir.normalize();
    }

    this._muzzlePos.set(side * 0.22, -0.09, -0.46).applyQuaternion(this._aimQuat).add(basePos);

    const b = this._allocBullet();
    b.active = true;
    b.isLocal = isLocal;
    b.px = this._muzzlePos.x;
    b.py = this._muzzlePos.y;
    b.pz = this._muzzlePos.z;
    b.prevX = b.px;
    b.prevY = b.py;
    b.prevZ = b.pz;
    b.vx = this._dir.x * BULLET_SPEED;
    b.vy = this._dir.y * BULLET_SPEED;
    b.vz = this._dir.z * BULLET_SPEED;
    b.age = 0;
    b.maxAge = BULLET_LIFE_S;
  }

  update(
    dt,
    {
      enabled = false,
      firing = false,
      physics,
      cameraTiltDeg = 22,
      remoteTargets = [],
      colliders = null,
      onHitRemote = null,
    }
  ) {
    let firedNow = false;
    let activeMuzzleSide = 0;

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

    // Local gunship firing
    if (enabled && firing && !this.overheated && this.fireCooldown <= 0 && physics) {
      this.fireCooldown = FIRE_INTERVAL_S;
      this.coolDelayTimer = COOL_DELAY_S;
      const side = this.barrelIndex % 2 === 0 ? -1 : 1;
      activeMuzzleSide = side;
      this.barrelIndex += 1;
      this.shotsFired += 1;

      this._spawnRound(physics.position, physics.quaternion, cameraTiltDeg, side, true);
      this.muzzleFlashTimer = 0.045;
      this.audio?.playWw2Gunshot(false, 0);
      firedNow = true;

      this.heat = Math.min(100, this.heat + HEAT_PER_SHOT);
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
        sp.position.set(side * 0.22, -0.09, -0.46).applyQuaternion(this._aimQuat).add(physics.position);
        sp.visible = activeMuzzleSide === side || (this.muzzleFlashTimer > 0.025 && i === (this.barrelIndex + 1) % 2);
      } else {
        sp.visible = false;
      }
    }

    // Remote visual tracer firing
    const seenSlots = new Set();
    for (let i = 0; i < remoteTargets.length; i += 1) {
      const t = remoteTargets[i];
      seenSlots.add(t.slot);
      let cd = this.remoteFireTimers.get(t.slot) || 0;
      if (cd > 0) cd = Math.max(0, cd - dt);
      if (t.isFiring && cd <= 0) {
        cd = FIRE_INTERVAL_S;
        const side = Math.random() < 0.5 ? -1 : 1;
        this._spawnRound(t.position, t.quaternion, 22, side, false, SPREAD_RAD);
        const dist = physics ? t.position.distanceTo(physics.position) : 30;
        this.audio?.playWw2Gunshot(true, dist);
      }
      this.remoteFireTimers.set(t.slot, cd);
    }
    for (const slot of this.remoteFireTimers.keys()) {
      if (!seenSlots.has(slot)) this.remoteFireTimers.delete(slot);
    }

    // Step active bullets & check collisions / target hits
    let count = 0;
    const hitRadSq = HIT_RADIUS * HIT_RADIUS;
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
      b.vy += BULLET_GRAVITY * dt;
      b.px += b.vx * dt;
      b.py += b.vy * dt;
      b.pz += b.vz * dt;

      let hitTarget = null;
      if (b.isLocal && remoteTargets.length > 0) {
        for (let r = 0; r < remoteTargets.length; r += 1) {
          const t = remoteTargets[r];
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
          if (d2 <= hitRadSq) {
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
          dmg: DAMAGE_PER_HIT,
          x: b.px,
          y: b.py,
          z: b.pz,
        });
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

      // Render aligned tracer segment
      this._bPos.set(b.px, b.py, b.pz);
      this._dir.set(b.vx, b.vy, b.vz).normalize();
      this._bQuat.setFromUnitVectors(this._baseFwd, this._dir);
      this._mat4.compose(this._bPos, this._bQuat, this._bScale);
      this.tracerMesh.setMatrixAt(count, this._mat4);
      count += 1;
    }

    this.activeBullets = count;
    this.tracerMesh.count = count;
    this.tracerMesh.visible = count > 0;
    if (count > 0) {
      this.tracerMesh.instanceMatrix.needsUpdate = true;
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
