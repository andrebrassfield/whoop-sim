// Remote multiplayer drone renderer and 100ms interpolation manager for Whoop Sim v7.
// Keeps zero draw calls during solo play and disposes all peer meshes/textures on leave.

import * as THREE from 'three';
import { buildDroneMesh, disposeObjectTree } from './world.js';

const BUFFER_SLOTS = 8;
const INTERP_DELAY_MS = 100;
const MAX_EXTRAP_MS = 150;
const STALE_HIDE_MS = 4000;

function parseHexColor(colorStr) {
  if (typeof colorStr === 'string' && /^#[0-9a-fA-F]{6}$/.test(colorStr)) {
    return parseInt(colorStr.slice(1), 16);
  }
  return 0x2ee6c5;
}

function createLabelCanvas(callsign, colorHexStr, distMeters = null) {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 40;
  const ctx = canvas.getContext('2d');
  drawLabelCanvas(ctx, canvas.width, canvas.height, callsign, colorHexStr, distMeters);
  return { canvas, ctx };
}

function drawLabelCanvas(ctx, w, h, callsign, colorHexStr, distMeters) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(10, 14, 22, 0.82)';
  ctx.strokeStyle = colorHexStr || '#2ee6c5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(2, 4, w - 4, h - 8, 8);
  ctx.fill();
  ctx.stroke();

  const label =
    distMeters !== null && Number.isFinite(distMeters)
      ? `${callsign} ${Math.round(distMeters)}m`
      : callsign;
  ctx.fillStyle = '#e6edf7';
  ctx.font = '700 16px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w * 0.5, h * 0.5 + 1);
}

export class RemotePilotsManager {
  constructor(world) {
    this.world = world;
    this.peers = new Map(); // slot -> peer entry
    this._qA = new THREE.Quaternion();
    this._qB = new THREE.Quaternion();
    this._tmpPos = new THREE.Vector3();
    this._tmpVel = new THREE.Vector3();
  }

  _createRing() {
    return Array.from({ length: BUFFER_SLOTS }, () => ({
      t: 0,
      x: 0,
      y: 0,
      z: 0,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      vx: 0,
      vy: 0,
      vz: 0,
      throttle: 0,
      flags: 0,
      vtolBlend: 0,
    }));
  }

  _buildPeerVisuals(peerMeta) {
    const colorHexStr = peerMeta.color || '#2ee6c5';
    const colorNum = parseHexColor(colorHexStr);
    const droneId = peerMeta.droneId || 'whoop';

    const root = new THREE.Group();
    const meshObj = buildDroneMesh(droneId, null, colorNum);
    root.add(meshObj.group);

    // High-visibility additive tail beacon reusing world.sharedGlowTex
    const beacon = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.world.sharedGlowTex,
        color: colorNum,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    beacon.scale.set(0.42, 0.42, 1);
    beacon.position.set(0, 0.04, 0.05);
    root.add(beacon);

    // Compact callsign + distance billboard sprite
    const { canvas, ctx } = createLabelCanvas(peerMeta.callsign || 'PILOT', colorHexStr, null);
    const labelTex = new THREE.CanvasTexture(canvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const labelMat = new THREE.SpriteMaterial({
      map: labelTex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.position.set(0, 0.34, 0);
    labelSprite.scale.set(0.95, 0.24, 1);
    root.add(labelSprite);

    root.visible = false;
    this.world.remotePilotsRoot.add(root);

    return {
      root,
      meshObj,
      beacon,
      labelSprite,
      labelCanvas: canvas,
      labelCtx: ctx,
      labelTex,
      lastLabelDist: -1,
      lastLabelUpdateMs: 0,
    };
  }

  _disposePeerVisuals(entry) {
    if (!entry || !entry.visual) return;
    this.world.remotePilotsRoot.remove(entry.visual.root);
    disposeObjectTree(entry.visual.root, this.world.sharedResources);
    entry.visual = null;
  }

  syncPeers(peersList, localId) {
    const activeSlots = new Set();
    for (const meta of peersList || []) {
      if (!meta || meta.id === localId) continue;
      activeSlots.add(meta.slot);
      const existing = this.peers.get(meta.slot);
      if (!existing) {
        const entry = {
          id: meta.id,
          slot: meta.slot,
          callsign: meta.callsign || 'PILOT',
          color: meta.color || '#2ee6c5',
          droneId: meta.droneId || 'whoop',
          ring: this._createRing(),
          count: 0,
          head: -1,
          lastRxMs: 0,
          throttle: 0,
          crashed: false,
          isFiring: false,
          isSmoking: false,
          vtolBlend: 0,
          team: 'none',
          smokeAccum: 0,
          flybyCooldown: 0,
          worldPos: new THREE.Vector3(),
          worldVel: new THREE.Vector3(),
          worldQuat: new THREE.Quaternion(),
          visual: this._buildPeerVisuals(meta),
        };
        this.peers.set(meta.slot, entry);
      } else {
        const needsRebuild =
          existing.droneId !== meta.droneId || existing.color !== meta.color;
        const callsignChanged = existing.callsign !== meta.callsign;
        existing.id = meta.id;
        existing.callsign = meta.callsign || 'PILOT';
        existing.color = meta.color || '#2ee6c5';
        existing.droneId = meta.droneId || 'whoop';
        if (needsRebuild) {
          this._disposePeerVisuals(existing);
          existing.visual = this._buildPeerVisuals(meta);
        } else if (callsignChanged && existing.visual) {
          const v = existing.visual;
          drawLabelCanvas(
            v.labelCtx,
            v.labelCanvas.width,
            v.labelCanvas.height,
            existing.callsign,
            existing.color,
            v.lastLabelDist >= 0 ? v.lastLabelDist : null
          );
          v.labelTex.needsUpdate = true;
        }
      }
    }

    for (const [slot, entry] of this.peers.entries()) {
      if (!activeSlots.has(slot)) {
        this._disposePeerVisuals(entry);
        this.peers.delete(slot);
      }
    }
  }

  pushPose(pose) {
    const entry = this.peers.get(pose.slot);
    if (!entry) return;

    if (pose.droneId && pose.droneId !== entry.droneId) {
      entry.droneId = pose.droneId;
      this._disposePeerVisuals(entry);
      entry.visual = this._buildPeerVisuals(entry);
    }

    const now = performance.now();
    entry.head = (entry.head + 1) % BUFFER_SLOTS;
    if (entry.count < BUFFER_SLOTS) entry.count += 1;
    entry.lastRxMs = now;

    const s = entry.ring[entry.head];
    s.t = now;
    s.x = pose.x;
    s.y = pose.y;
    s.z = pose.z;
    s.qx = pose.qx;
    s.qy = pose.qy;
    s.qz = pose.qz;
    s.qw = pose.qw;
    s.vx = pose.vx;
    s.vy = pose.vy;
    s.vz = pose.vz;
    s.throttle = pose.throttle;
    s.flags = pose.flags;
    s.vtolBlend = pose.vtolBlend || 0;
  }

  _sampleAt(entry, targetMs) {
    const n = entry.count;
    if (n === 0) return null;

    const newestIdx = entry.head;
    const newest = entry.ring[newestIdx];
    if (n === 1 || targetMs >= newest.t) {
      const extrapS = Math.min(MAX_EXTRAP_MS, Math.max(0, targetMs - newest.t)) / 1000;
      this._tmpPos.set(
        newest.x + newest.vx * extrapS,
        newest.y + newest.vy * extrapS,
        newest.z + newest.vz * extrapS
      );
      this._qA.set(newest.qx, newest.qy, newest.qz, newest.qw);
      this._tmpVel.set(newest.vx, newest.vy, newest.vz);
      return {
        throttle: newest.throttle,
        flags: newest.flags,
        vtolBlend: newest.vtolBlend || 0,
      };
    }

    // Walk backwards from newest to find bracketing pair
    let bIdx = newestIdx;
    let aIdx = newestIdx;
    for (let i = 1; i < n; i += 1) {
      const idx = (entry.head - i + BUFFER_SLOTS) % BUFFER_SLOTS;
      const sample = entry.ring[idx];
      aIdx = idx;
      if (sample.t <= targetMs) {
        break;
      }
      bIdx = idx;
    }

    const a = entry.ring[aIdx];
    const b = entry.ring[bIdx];
    const span = Math.max(1, b.t - a.t);
    const u = Math.max(0, Math.min(1, (targetMs - a.t) / span));

    this._tmpPos.set(
      a.x + (b.x - a.x) * u,
      a.y + (b.y - a.y) * u,
      a.z + (b.z - a.z) * u
    );
    this._tmpVel.set(
      a.vx + (b.vx - a.vx) * u,
      a.vy + (b.vy - a.vy) * u,
      a.vz + (b.vz - a.vz) * u
    );
    this._qA.set(a.qx, a.qy, a.qz, a.qw);
    this._qB.set(b.qx, b.qy, b.qz, b.qw);
    this._qA.slerp(this._qB, u);

    return {
      throttle: a.throttle + (b.throttle - a.throttle) * u,
      flags: b.flags,
      vtolBlend: b.vtolBlend || 0,
    };
  }

  update(dt, localPos, { onSmoke = null, onFlyby = null } = {}) {
    const now = performance.now();
    const renderTime = now - INTERP_DELAY_MS;

    let nearestDist = 999;
    let nearestThrottle = 0;
    let visibleCount = 0;

    for (const entry of this.peers.values()) {
      const v = entry.visual;
      if (!v) continue;

      if (entry.count === 0 || now - entry.lastRxMs > STALE_HIDE_MS) {
        v.root.visible = false;
        continue;
      }

      const sampled = this._sampleAt(entry, renderTime);
      if (!sampled) {
        v.root.visible = false;
        continue;
      }

      v.root.visible = true;
      visibleCount += 1;
      v.root.position.copy(this._tmpPos);
      v.meshObj.group.quaternion.copy(this._qA);
      entry.worldPos.copy(this._tmpPos);
      entry.worldVel.copy(this._tmpVel);
      entry.worldQuat.copy(this._qA);
      entry.throttle = sampled.throttle;
      entry.crashed = (sampled.flags & 1) !== 0;
      entry.isFiring = (sampled.flags & 8) !== 0;
      entry.isSmoking = (sampled.flags & 16) !== 0;
      entry.vtolBlend = sampled.vtolBlend || 0;

      // Spin rotors/props (tail rotor spins on X; main rotors/quad props spin on Y)
      const spinSpeed = 16 + sampled.throttle * 105;
      const props = v.meshObj.props;
      const isCoax = props.length === 8;
      for (let i = 0; i < props.length; i += 1) {
        const prop = props[i];
        if (prop.userData?.spinAxis === 'x') {
          prop.rotation.x += spinSpeed * 1.4 * dt;
        } else {
          const idx = isCoax ? i >> 1 : i;
          const baseDir = idx === 0 || idx === 3 ? 1 : -1;
          const dir = isCoax && i % 2 === 1 ? -baseDir : baseDir;
          prop.rotation.y += dir * spinSpeed * dt;
        }
      }

      if (v.meshObj.vtolNozzle) {
        v.meshObj.vtolNozzle.rotation.x = -(1 - entry.vtolBlend) * Math.PI * 0.48;
      }

      if (v.meshObj.afterburner) {
        const abScale = 0.45 + sampled.throttle * 1.45;
        v.meshObj.afterburner.scale.set(
          0.7 + sampled.throttle * 0.4,
          abScale,
          0.7 + sampled.throttle * 0.4
        );
        if (v.meshObj.afterburner.material) {
          v.meshObj.afterburner.material.opacity = 0.35 + sampled.throttle * 0.6;
        }
      }

      if (entry.isSmoking && onSmoke) {
        entry.smokeAccum += dt;
        if (entry.smokeAccum >= 0.08) {
          entry.smokeAccum = 0;
          onSmoke(entry.worldPos);
        }
      }

      const dist = localPos ? this._tmpPos.distanceTo(localPos) : 10;
      if (entry.flybyCooldown > 0) entry.flybyCooldown = Math.max(0, entry.flybyCooldown - dt);
      if (onFlyby && dist < 24 && entry.worldVel.length() > 30 && entry.flybyCooldown <= 0) {
        entry.flybyCooldown = 1.6;
        onFlyby(dist, entry.worldVel.length());
      }
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestThrottle = sampled.throttle;
      }

      // Hide callsign tag at close range (<1.2m) for clean tandem proximity chasing
      if (dist < 1.2) {
        v.labelSprite.visible = false;
      } else {
        v.labelSprite.visible = true;
        const scale = Math.max(0.7, Math.min(5.2, 0.6 + dist * 0.032));
        v.labelSprite.scale.set(scale, scale * 0.25, 1);
        const roundedDist = Math.round(dist);
        if (
          now - v.lastLabelUpdateMs >= 250 &&
          Math.abs(roundedDist - v.lastLabelDist) >= 1
        ) {
          v.lastLabelDist = roundedDist;
          v.lastLabelUpdateMs = now;
          drawLabelCanvas(
            v.labelCtx,
            v.labelCanvas.width,
            v.labelCanvas.height,
            entry.callsign,
            entry.color,
            roundedDist
          );
          v.labelTex.needsUpdate = true;
        }
      }
    }

    return { nearestDist, nearestThrottle, visibleCount };
  }

  getCombatTargets() {
    const targets = [];
    for (const entry of this.peers.values()) {
      if (!entry.visual?.root?.visible) continue;
      targets.push({
        id: entry.id,
        slot: entry.slot,
        callsign: entry.callsign,
        color: entry.color,
        droneId: entry.droneId,
        team: entry.team || 'none',
        alive: true,
        position: entry.worldPos,
        velocity: entry.worldVel,
        quaternion: entry.worldQuat,
        isFiring: entry.isFiring,
      });
    }
    return targets;
  }

  getDebugPeers() {
    const list = [];
    for (const entry of this.peers.values()) {
      const root = entry.visual?.root;
      list.push({
        id: entry.id,
        slot: entry.slot,
        callsign: entry.callsign,
        color: entry.color,
        droneId: entry.droneId,
        visible: Boolean(root?.visible),
        samples: entry.count,
        position: root
          ? [
              Math.round(root.position.x * 100) / 100,
              Math.round(root.position.y * 100) / 100,
              Math.round(root.position.z * 100) / 100,
            ]
          : null,
      });
    }
    return list;
  }

  clear() {
    for (const entry of this.peers.values()) {
      this._disposePeerVisuals(entry);
    }
    this.peers.clear();
  }
}
