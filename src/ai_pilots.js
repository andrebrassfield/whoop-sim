// Smart 3D AI Air-Combat Squadron for Whoop Sim v9.
// Supports 0-6 AI bots (Rookie / Ace / Top Gun) across Solo Skirmish, FFA, Team Dogfight,
// King of the Sky, and Co-Op Wave Assault. Zero draw calls when bots are inactive.

import * as THREE from 'three';
import { getDroneClass } from './config.js';
import { buildDroneMesh, disposeObjectTree } from './world.js';

const AI_CALLSIGNS = ['VIPER-1', 'REAPER-2', 'COBRA-3', 'FALCON-4', 'HAWK-5', 'PHOENIX-6'];
const AI_CLASSES_BY_WAVE = [
  ['gunship', 'blackhawk', 'gunship', 'blackhawk', 'warthog', 'vtol'],
  ['blackhawk', 'warthog', 'gunship', 'vtol', 'fighterjet', 'blackhawk'],
  ['fighterjet', 'warthog', 'vtol', 'fighterjet', 'blackhawk', 'warthog'],
];

const SKILL_PROFILES = {
  rookie: { speedScale: 0.72, accuracy: 0.28, fireRateScale: 1.75, turnSpeed: 1.6, flareChance: 0.15 },
  ace: { speedScale: 0.9, accuracy: 0.52, fireRateScale: 1.25, turnSpeed: 2.3, flareChance: 0.48 },
  topgun: { speedScale: 1.05, accuracy: 0.74, fireRateScale: 1.0, turnSpeed: 3.1, flareChance: 0.78 },
};

function makeBotLabelSprite(text, hexColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 56;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(7, 14, 24, 0.76)';
  ctx.fillRect(10, 8, 236, 40);
  ctx.strokeStyle = hexColor || '#ff5e3a';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 8, 236, 40);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 28);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(4.4, 1.0, 1);
  return sp;
}

export class AiPilotsManager {
  constructor(world) {
    this.world = world;
    this.root = new THREE.Group();
    this.world.scene.add(this.root);
    this.bots = [];
    this.wave = 1;
    this.active = false;
    this.subMode = 'ffa';
    this.skill = 'ace';
    this.soloKills = 0;
    this.soloDeaths = 0;
    this._syncAccum = 0;

    this._desiredDir = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._right = new THREE.Vector3();
    this._mat = new THREE.Matrix4();
    this._targetQ = new THREE.Quaternion();
    this._rollQ = new THREE.Quaternion();
    this._rollAxis = new THREE.Vector3(0, 0, 1);
  }

  clear() {
    for (const bot of this.bots) {
      this.root.remove(bot.group);
      disposeObjectTree(bot.group, this.world.sharedResources);
    }
    this.bots = [];
    this.active = false;
    this.wave = 1;
  }

  spawnSquadron({ count = 0, subMode = 'ffa', skill = 'ace', mapDef = null, wave = 1 }) {
    this.clear();
    const cleanCount = Math.max(0, Math.min(6, Math.round(count)));
    if (cleanCount <= 0 || !mapDef) return;

    this.active = true;
    this.subMode = subMode;
    this.skill = skill;
    this.wave = wave;
    const pool = AI_CLASSES_BY_WAVE[Math.min(AI_CLASSES_BY_WAVE.length - 1, Math.max(0, wave - 1))];
    const spawns = mapDef.pvpSpawns && mapDef.pvpSpawns.length > 0 ? mapDef.pvpSpawns : [mapDef.freeSpawn];

    for (let i = 0; i < cleanCount; i += 1) {
      const droneId = pool[i % pool.length];
      const cls = getDroneClass(droneId);
      const maxHp = cls.maxHp || 100;
      const team = subMode === 'tdm' ? (i % 2 === 0 ? 'red' : 'blue') : subMode === 'coop' ? 'red' : 'none';
      const colorHex = team === 'blue' ? '#38bdf8' : '#ff5e3a';
      const colorNum = team === 'blue' ? 0x38bdf8 : 0xff5e3a;
      const sp = spawns[(i + 2) % spawns.length] || { x: 20, y: 12, z: -20, yaw: 0 };

      const built = buildDroneMesh(droneId, null, colorNum);
      const label = makeBotLabelSprite(`[AI] ${AI_CALLSIGNS[i % AI_CALLSIGNS.length]}`, colorHex);
      label.position.set(0, 0.35, 0);
      built.group.add(label);
      this.root.add(built.group);

      const startY = Math.max(10, (sp.y || 0) + 12 + (i % 3) * 4);
      const pos = new THREE.Vector3(sp.x + ((i % 2 === 0 ? 1 : -1) * 6), startY, sp.z);
      const quat = new THREE.Quaternion().setFromAxisAngle(this._up, sp.yaw || 0);
      built.group.position.copy(pos);
      built.group.quaternion.copy(quat);

      this.bots.push({
        id: `bot-${i + 1}`,
        slot: 10 + i,
        callsign: AI_CALLSIGNS[i % AI_CALLSIGNS.length],
        droneId,
        team,
        color: colorHex,
        isBot: true,
        hp: maxHp,
        maxHp,
        alive: true,
        respawnTimer: 0,
        position: pos,
        velocity: new THREE.Vector3(0, 0, -24).applyQuaternion(quat),
        quaternion: quat,
        isFiring: false,
        fireCooldown: 0.4 + Math.random() * 0.6,
        flareCooldown: 4.0,
        smokeAccum: 0,
        patrolAngle: (i / cleanCount) * Math.PI * 2,
        mesh: built,
        group: built.group,
      });
    }
  }

  advanceCoopWave(mapDef) {
    this.wave += 1;
    const count = Math.min(6, 2 + this.wave);
    this.spawnSquadron({ count, subMode: 'coop', skill: this.skill, mapDef, wave: this.wave });
    return this.wave;
  }

  applyDamage(botId, dmg) {
    const bot = this.bots.find((b) => b.id === botId);
    if (!bot || !bot.alive) return null;
    bot.hp = Math.max(0, bot.hp - Math.max(1, Math.round(dmg)));
    if (bot.hp === 0) {
      bot.alive = false;
      bot.isFiring = false;
      bot.group.visible = false;
      bot.respawnTimer = this.subMode === 'coop' ? 9999 : 4.5;
      return { killed: true, bot };
    }
    return { killed: false, bot };
  }

  allDead() {
    return this.bots.length > 0 && this.bots.every((b) => !b.alive);
  }

  getCombatTargets() {
    return this.bots.filter((b) => b.alive);
  }

  _animateBotVisuals(bot, dt) {
    bot.group.visible = bot.alive;
    if (!bot.alive) return;
    bot.group.position.copy(bot.position);
    bot.group.quaternion.copy(bot.quaternion);
    const spinSpeed = 52;
    const props = bot.mesh.props || [];
    const isCoax = props.length === 8;
    for (let i = 0; i < props.length; i += 1) {
      const prop = props[i];
      if (prop.userData?.spinAxis === 'x') {
        prop.rotation.x += spinSpeed * 1.35 * dt;
        continue;
      }
      const idx = isCoax ? i >> 1 : i;
      const baseDir = idx === 0 || idx === 3 ? 1 : -1;
      const dir = isCoax && i % 2 === 1 ? -baseDir : baseDir;
      prop.rotation.y += dir * spinSpeed * dt;
    }
    if (bot.mesh.afterburner) {
      bot.mesh.afterburner.visible = true;
      bot.mesh.afterburner.scale.set(1.05, 1.35, 1.05);
    }
  }

  update(
    dt,
    {
      isHostAuthority = true,
      mapDef = null,
      colliders = [],
      potentialTargets = [],
      weapons = null,
      onBotShotPlayer = null,
      onBotVisualRound = null,
      onSmoke = null,
    }
  ) {
    if (!this.active || this.bots.length === 0) return;
    const prof = SKILL_PROFILES[this.skill] || SKILL_PROFILES.ace;
    const bnd = mapDef?.bounds || { minX: -120, maxX: 120, minY: 0, maxY: 90, minZ: -120, maxZ: 120 };

    for (let i = 0; i < this.bots.length; i += 1) {
      const bot = this.bots[i];
      if (!isHostAuthority) {
        this._animateBotVisuals(bot, dt);
        continue;
      }

      if (!bot.alive) {
        if (this.subMode !== 'coop') {
          bot.respawnTimer -= dt;
          if (bot.respawnTimer <= 0) {
            const spawns = mapDef?.pvpSpawns || [{ x: 0, y: 14, z: 0, yaw: 0 }];
            const sp = spawns[(i + Math.floor(Math.random() * spawns.length)) % spawns.length];
            bot.alive = true;
            bot.hp = bot.maxHp;
            bot.position.set(sp.x, Math.max(12, (sp.y || 0) + 14), sp.z);
            bot.quaternion.setFromAxisAngle(this._up, sp.yaw || 0);
          }
        }
        bot.group.visible = false;
        continue;
      }

      const cls = getDroneClass(bot.droneId);
      const isJet = cls.flightModel === 'jet' || cls.flightModel === 'vtol';
      const baseSpeed = (isJet ? 36 : 19) * prof.speedScale;

      // Pick nearest opposing aircraft target
      let target = null;
      let bestDist = 1e9;
      for (let t = 0; t < potentialTargets.length; t += 1) {
        const pt = potentialTargets[t];
        if (!pt || pt.alive === false || !pt.position) continue;
        if (bot.team !== 'none' && pt.team && pt.team === bot.team) continue;
        if (pt.id === bot.id) continue;
        const d = bot.position.distanceTo(pt.position);
        if (d < bestDist) {
          bestDist = d;
          target = pt;
        }
      }

      bot.patrolAngle += dt * 0.45;
      if (target) {
        this._desiredDir.set(
          target.position.x - bot.position.x,
          (target.position.y + 1.5) - bot.position.y,
          target.position.z - bot.position.z
        );
        // Break off slightly if too close so bots don't clump on nose
        if (bestDist < 22) {
          this._desiredDir.set(
            Math.cos(bot.patrolAngle) * 40,
            18 - bot.position.y,
            Math.sin(bot.patrolAngle) * 40
          );
        }
      } else {
        const patrolR = Math.min(160, Math.max(55, (bnd.maxX - bnd.minX) * 0.25));
        const patrolAlt = Math.min(bnd.maxY * 0.4, Math.max(24, bnd.maxY * 0.24));
        this._desiredDir.set(
          Math.cos(bot.patrolAngle) * patrolR - bot.position.x,
          patrolAlt - bot.position.y,
          Math.sin(bot.patrolAngle) * patrolR - bot.position.z
        );
      }

      // Arena boundary + ground/ceiling avoidance
      const margin = 24;
      if (bot.position.x < bnd.minX + margin) this._desiredDir.x += 60;
      if (bot.position.x > bnd.maxX - margin) this._desiredDir.x -= 60;
      if (bot.position.z < bnd.minZ + margin) this._desiredDir.z += 60;
      if (bot.position.z > bnd.maxZ - margin) this._desiredDir.z -= 60;
      if (bot.position.y < 10) this._desiredDir.y += (12 - bot.position.y) * 5;
      if (bot.position.y > bnd.maxY - 14) this._desiredDir.y -= 30;

      // Obstacle avoidance check ahead of nose
      this._fwd.set(0, 0, -1).applyQuaternion(bot.quaternion);
      const lookX = bot.position.x + this._fwd.x * 16;
      const lookY = bot.position.y + this._fwd.y * 16;
      const lookZ = bot.position.z + this._fwd.z * 16;
      for (let c = 0; c < colliders.length; c += 1) {
        const bx = colliders[c];
        if (
          lookX >= bx.minX - 4 &&
          lookX <= bx.maxX + 4 &&
          lookY >= bx.minY - 3 &&
          lookY <= bx.maxY + 4 &&
          lookZ >= bx.minZ - 4 &&
          lookZ <= bx.maxZ + 4
        ) {
          this._desiredDir.y += 45;
          this._desiredDir.x += Math.cos(bot.patrolAngle + i) * 35;
          break;
        }
      }

      if (this._desiredDir.lengthSq() > 0.01) {
        this._desiredDir.normalize();
      } else {
        this._desiredDir.set(0, 0, -1);
      }

      // Smooth turn toward desired direction + bank visual roll
      this._right.crossVectors(this._up, this._desiredDir);
      if (this._right.lengthSq() < 1e-4) this._right.set(1, 0, 0);
      else this._right.normalize();
      const orthoUp = this._mat.makeBasis(
        this._right,
        new THREE.Vector3().crossVectors(this._desiredDir, this._right).normalize(),
        this._desiredDir.clone().negate()
      );
      this._targetQ.setFromRotationMatrix(orthoUp);
      bot.quaternion.slerp(this._targetQ, Math.min(1, prof.turnSpeed * dt));

      this._fwd.set(0, 0, -1).applyQuaternion(bot.quaternion);
      bot.velocity.copy(this._fwd).multiplyScalar(baseSpeed);
      bot.position.addScaledVector(bot.velocity, dt);
      bot.position.x = Math.max(bnd.minX + 3, Math.min(bnd.maxX - 3, bot.position.x));
      bot.position.y = Math.max(3, Math.min(bnd.maxY - 3, bot.position.y));
      bot.position.z = Math.max(bnd.minZ + 3, Math.min(bnd.maxZ - 3, bot.position.z));

      // Combat firing burst when nose aligns on target
      bot.isFiring = false;
      if (bot.fireCooldown > 0) bot.fireCooldown -= dt;
      if (target && bestDist < 155) {
        const toTgt = this._desiredDir.copy(target.position).sub(bot.position).normalize();
        const aimDot = this._fwd.dot(toTgt);
        if (aimDot > 0.94) {
          bot.isFiring = true;
          if (bot.fireCooldown <= 0) {
            const cadence = (cls.weapon?.fireInterval || 0.1) * prof.fireRateScale * 1.8;
            bot.fireCooldown = cadence;
            onBotVisualRound?.(bot, cls.weapon);
            if (target.isLocalPlayer && Math.random() < prof.accuracy * 0.42) {
              onBotShotPlayer?.(bot, cls.weapon?.dmg || 14);
            }
          }
        }
      }

      // Low-HP smoke trail
      if (bot.hp <= bot.maxHp * 0.45) {
        bot.smokeAccum += dt;
        if (bot.smokeAccum >= 0.08) {
          bot.smokeAccum = 0;
          onSmoke?.(bot.position);
        }
      }

      // Flare pop when locked
      if (bot.flareCooldown > 0) bot.flareCooldown -= dt;
      if (weapons?.locked && weapons.lockTargetId === bot.id && bot.flareCooldown <= 0) {
        bot.flareCooldown = 7.5;
        if (Math.random() < prof.flareChance) {
          weapons.spawnRemoteFlares({
            px: bot.position.x,
            py: bot.position.y,
            pz: bot.position.z,
            vx: bot.velocity.x,
            vy: bot.velocity.y,
            vz: bot.velocity.z,
          });
        }
      }

      this._animateBotVisuals(bot, dt);
    }
  }

  serializeSync() {
    return this.bots.map((b) => ({
      id: b.id,
      slot: b.slot,
      callsign: b.callsign,
      droneId: b.droneId,
      team: b.team,
      hp: b.hp,
      maxHp: b.maxHp,
      alive: b.alive,
      x: Math.round(b.position.x * 100) / 100,
      y: Math.round(b.position.y * 100) / 100,
      z: Math.round(b.position.z * 100) / 100,
      vx: Math.round(b.velocity.x * 10) / 10,
      vy: Math.round(b.velocity.y * 10) / 10,
      vz: Math.round(b.velocity.z * 10) / 10,
      qx: Math.round(b.quaternion.x * 1000) / 1000,
      qy: Math.round(b.quaternion.y * 1000) / 1000,
      qz: Math.round(b.quaternion.z * 1000) / 1000,
      qw: Math.round(b.quaternion.w * 1000) / 1000,
      isFiring: b.isFiring,
    }));
  }

  applyRemoteSync(list) {
    if (!Array.isArray(list)) return;
    if (list.length !== this.bots.length) {
      // Rebuild minimal meshes on guest when host spawns or changes wave
      this.clear();
      this.active = list.length > 0;
      for (let i = 0; i < list.length; i += 1) {
        const s = list[i];
        const colorHex = s.team === 'blue' ? '#38bdf8' : '#ff5e3a';
        const colorNum = s.team === 'blue' ? 0x38bdf8 : 0xff5e3a;
        const built = buildDroneMesh(s.droneId || 'gunship', null, colorNum);
        const label = makeBotLabelSprite(`[AI] ${s.callsign || 'BOT'}`, colorHex);
        label.position.set(0, 0.35, 0);
        built.group.add(label);
        this.root.add(built.group);
        this.bots.push({
          id: s.id,
          slot: s.slot || 10 + i,
          callsign: s.callsign || 'BOT',
          droneId: s.droneId || 'gunship',
          team: s.team || 'none',
          color: colorHex,
          isBot: true,
          hp: s.hp ?? 100,
          maxHp: s.maxHp ?? 100,
          alive: Boolean(s.alive),
          position: new THREE.Vector3(s.x || 0, s.y || 12, s.z || 0),
          velocity: new THREE.Vector3(s.vx || 0, s.vy || 0, s.vz || 0),
          quaternion: new THREE.Quaternion(s.qx || 0, s.qy || 0, s.qz || 0, s.qw ?? 1).normalize(),
          isFiring: Boolean(s.isFiring),
          mesh: built,
          group: built.group,
        });
      }
      return;
    }

    for (let i = 0; i < list.length; i += 1) {
      const s = list[i];
      const b = this.bots[i];
      if (!b) continue;
      b.hp = s.hp ?? b.hp;
      b.maxHp = s.maxHp ?? b.maxHp;
      b.alive = Boolean(s.alive);
      b.position.set(s.x || 0, s.y || 12, s.z || 0);
      b.velocity.set(s.vx || 0, s.vy || 0, s.vz || 0);
      b.quaternion.set(s.qx || 0, s.qy || 0, s.qz || 0, s.qw ?? 1).normalize();
      b.isFiring = Boolean(s.isFiring);
    }
  }
}
