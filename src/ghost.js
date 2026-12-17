// Dual Ghost Manager (Personal Best + Friend Ghost) with offline copy-paste Share Codes.
// Records PB at 20 Hz, exports compact Base64URL share codes (WS3G1:...) with 10 Hz
// fixed-point Int16 frames + CRC checksum, and replays PB (cyan) and Friend (magenta)
// simultaneously at 60+ fps.

import * as THREE from 'three';

const GHOST_PB_PREFIX = 'whoop_sim_v2_ghost_';
const GHOST_FRIEND_PREFIX = 'whoop_sim_v3_friend_ghost_';
const SAMPLE_INTERVAL_MS = 50; // 20 Hz local PB recording
const SHARE_INTERVAL_MS = 100; // 10 Hz compact share-code export
const MAX_SAMPLES = 3200; // Up to 160s lap
const SHARE_PREFIX = 'WS3G1:';

function r3(v) {
  return Math.round(v * 1000) / 1000;
}

function clampInt16(v) {
  return Math.max(-32767, Math.min(32767, Math.round(v)));
}

function fnv1a32(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function toBase64Url(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function downsampleForShare(frames) {
  if (!frames || frames.length <= 2) return frames || [];
  const out = [frames[0]];
  let lastT = frames[0][0];
  for (let i = 1; i < frames.length - 1; i += 1) {
    if (frames[i][0] - lastT >= SHARE_INTERVAL_MS) {
      out.push(frames[i]);
      lastT = frames[i][0];
    }
  }
  out.push(frames[frames.length - 1]);
  return out.slice(0, 1200);
}

export function encodeGhostShareCode({ mapId, droneId, lapMs, tag = 'FRIEND', frames }) {
  if (!Array.isArray(frames) || frames.length < 2) return '';
  const sampled = downsampleForShare(frames);
  const cleanTag = String(tag || 'PILOT').replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 12) || 'PILOT';
  const metaJson = JSON.stringify({
    v: 1,
    m: mapId,
    d: droneId,
    l: Math.round(lapMs || sampled[sampled.length - 1][0]),
    t: cleanTag,
    n: sampled.length,
  });
  const metaBytes = new TextEncoder().encode(metaJson);
  const bodySize = 2 + metaBytes.length + sampled.length * 14;
  const totalBytes = new Uint8Array(bodySize + 4);
  const dv = new DataView(totalBytes.buffer);

  dv.setUint16(0, metaBytes.length, true);
  totalBytes.set(metaBytes, 2);

  let off = 2 + metaBytes.length;
  let prevT = 0;
  for (let i = 0; i < sampled.length; i += 1) {
    const f = sampled[i];
    const tMs = Math.max(prevT, Math.round(f[0]));
    const dt = Math.min(65535, tMs - prevT);
    prevT = tMs;

    let qx = f[4];
    let qy = f[5];
    let qz = f[6];
    let qw = f[7];
    if (qw < 0) {
      qx = -qx;
      qy = -qy;
      qz = -qz;
    }

    dv.setUint16(off, dt, true);
    dv.setInt16(off + 2, clampInt16(f[1] * 100), true);
    dv.setInt16(off + 4, clampInt16(f[2] * 100), true);
    dv.setInt16(off + 6, clampInt16(f[3] * 100), true);
    dv.setInt16(off + 8, clampInt16(qx * 32767), true);
    dv.setInt16(off + 10, clampInt16(qy * 32767), true);
    dv.setInt16(off + 12, clampInt16(qz * 32767), true);
    off += 14;
  }

  const checksum = fnv1a32(totalBytes.subarray(0, bodySize));
  dv.setUint32(bodySize, checksum, true);
  return `${SHARE_PREFIX}${toBase64Url(totalBytes)}`;
}

export function decodeGhostShareCode(rawCode) {
  const trimmed = String(rawCode || '').trim();
  if (!trimmed.startsWith(SHARE_PREFIX)) {
    throw new Error('Share code must start with WS3G1:');
  }
  const bytes = fromBase64Url(trimmed.slice(SHARE_PREFIX.length));
  if (bytes.length < 16) {
    throw new Error('Share code is too short or truncated.');
  }
  const bodySize = bytes.length - 4;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const expectedCrc = dv.getUint32(bodySize, true);
  const actualCrc = fnv1a32(bytes.subarray(0, bodySize));
  if (expectedCrc !== actualCrc) {
    throw new Error('Checksum mismatch. Make sure the full share code was pasted.');
  }

  const metaLen = dv.getUint16(0, true);
  if (2 + metaLen > bodySize) {
    throw new Error('Corrupt ghost header.');
  }
  const metaText = new TextDecoder().decode(bytes.subarray(2, 2 + metaLen));
  const meta = JSON.parse(metaText);
  if (!meta || meta.v !== 1 || typeof meta.m !== 'string' || typeof meta.d !== 'string') {
    throw new Error('Unsupported ghost format version.');
  }

  const count = Math.max(0, Math.min(2000, Number(meta.n) || 0));
  const expectedBody = 2 + metaLen + count * 14;
  if (expectedBody !== bodySize || count < 2) {
    throw new Error('Ghost frame payload size mismatch.');
  }

  const frames = [];
  let off = 2 + metaLen;
  let tMs = 0;
  for (let i = 0; i < count; i += 1) {
    tMs += dv.getUint16(off, true);
    const x = dv.getInt16(off + 2, true) / 100;
    const y = dv.getInt16(off + 4, true) / 100;
    const z = dv.getInt16(off + 6, true) / 100;
    const qx = dv.getInt16(off + 8, true) / 32767;
    const qy = dv.getInt16(off + 10, true) / 32767;
    const qz = dv.getInt16(off + 12, true) / 32767;
    const qw = Math.sqrt(Math.max(0, 1 - qx * qx - qy * qy - qz * qz));
    frames.push([tMs, r3(x), r3(y), r3(z), r3(qx), r3(qy), r3(qz), r3(qw)]);
    off += 14;
  }

  return {
    mapId: meta.m,
    droneId: meta.d,
    lapMs: Number(meta.l) || tMs,
    tag: String(meta.t || 'FRIEND').slice(0, 12),
    frames,
  };
}

export class GhostManager {
  constructor() {
    this.mapId = 'neon-bando';
    this.droneId = 'whoop';
    this.courseId = 'official';
    this.enabled = true;
    this.mode = 'both'; // 'both' | 'pb' | 'friend' | 'off'

    this.recording = false;
    this.recSamples = [];
    this.lastSampleMs = -SAMPLE_INTERVAL_MS;

    this.bestFrames = null;
    this.friendRecord = null; // { tag, lapMs, mapId, droneId, frames }
    this.playCursorPB = 0;
    this.playCursorFriend = 0;

    this.activePose = {
      visible: false,
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
    };
    this.friendPose = {
      visible: false,
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
    };

    this._pA = new THREE.Vector3();
    this._pB = new THREE.Vector3();
    this._qA = new THREE.Quaternion();
    this._qB = new THREE.Quaternion();
  }

  _pbKey(mapId, droneId, courseId = this.courseId) {
    if (!courseId || courseId === 'official') {
      return `${GHOST_PB_PREFIX}${mapId}_${droneId}`;
    }
    return `${GHOST_PB_PREFIX}${mapId}_${courseId}_${droneId}`;
  }

  _friendKey(mapId, droneId, courseId = this.courseId) {
    if (!courseId || courseId === 'official') {
      return `${GHOST_FRIEND_PREFIX}${mapId}_${droneId}`;
    }
    return `${GHOST_FRIEND_PREFIX}${mapId}_${courseId}_${droneId}`;
  }

  setContext(mapId, droneId, courseId = 'official') {
    this.mapId = mapId;
    this.droneId = droneId;
    this.courseId = courseId || 'official';
    this.stopRecording();
    this.bestFrames = this._loadPB(mapId, droneId, this.courseId);
    this.friendRecord = this._loadFriend(mapId, droneId, this.courseId);
    this.playCursorPB = 0;
    this.playCursorFriend = 0;
    this.activePose.visible = false;
    this.friendPose.visible = false;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.activePose.visible = false;
      this.friendPose.visible = false;
    }
  }

  setMode(mode) {
    if (['both', 'pb', 'friend', 'off'].includes(mode)) {
      this.mode = mode;
      this.enabled = mode !== 'off';
    }
  }

  hasGhost() {
    return this.hasPB() || this.hasFriend();
  }

  hasPB() {
    return Array.isArray(this.bestFrames) && this.bestFrames.length >= 2;
  }

  hasFriend() {
    return Boolean(this.friendRecord && Array.isArray(this.friendRecord.frames) && this.friendRecord.frames.length >= 2);
  }

  _loadPB(mapId, droneId, courseId = this.courseId) {
    try {
      const raw = window.localStorage.getItem(this._pbKey(mapId, droneId, courseId));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length >= 2 ? parsed : null;
    } catch {
      return null;
    }
  }

  _savePB(mapId, droneId, frames, courseId = this.courseId) {
    try {
      window.localStorage.setItem(this._pbKey(mapId, droneId, courseId), JSON.stringify(frames));
    } catch {
      // Ignore quota errors
    }
  }

  _loadFriend(mapId, droneId, courseId = this.courseId) {
    try {
      const raw = window.localStorage.getItem(this._friendKey(mapId, droneId, courseId));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && Array.isArray(parsed.frames) && parsed.frames.length >= 2 ? parsed : null;
    } catch {
      return null;
    }
  }

  _saveFriend(mapId, droneId, rec, courseId = this.courseId) {
    try {
      window.localStorage.setItem(this._friendKey(mapId, droneId, courseId), JSON.stringify(rec));
    } catch {
      // Ignore quota errors
    }
  }

  exportBestShareCode(pilotTag = 'PILOT') {
    if (!this.hasPB()) return '';
    const lastT = this.bestFrames[this.bestFrames.length - 1][0];
    return encodeGhostShareCode({
      mapId: this.mapId,
      droneId: this.droneId,
      lapMs: lastT,
      tag: pilotTag,
      frames: this.bestFrames,
    });
  }

  importFriendShareCode(code) {
    const decoded = decodeGhostShareCode(code);
    const targetCourse = decoded.mapId === this.mapId ? this.courseId : 'official';
    this._saveFriend(decoded.mapId, decoded.droneId, decoded, targetCourse);
    if (decoded.mapId === this.mapId && decoded.droneId === this.droneId) {
      this.friendRecord = decoded;
      this.playCursorFriend = 0;
    }
    return decoded;
  }

  clearFriendGhost() {
    try {
      window.localStorage.removeItem(this._friendKey(this.mapId, this.droneId, this.courseId));
    } catch {
      // Ignore
    }
    this.friendRecord = null;
    this.friendPose.visible = false;
  }

  startLap(pos, quat) {
    this.recording = true;
    this.recSamples = [];
    this.lastSampleMs = -SAMPLE_INTERVAL_MS;
    this.playCursorPB = 0;
    this.playCursorFriend = 0;
    this.recordSample(0, pos, quat);
  }

  stopRecording() {
    this.recording = false;
    this.recSamples = [];
    this.lastSampleMs = -SAMPLE_INTERVAL_MS;
    this.playCursorPB = 0;
    this.playCursorFriend = 0;
    this.activePose.visible = false;
    this.friendPose.visible = false;
  }

  recordSample(lapMs, pos, quat) {
    if (!this.recording || this.recSamples.length >= MAX_SAMPLES) return;
    if (lapMs - this.lastSampleMs < SAMPLE_INTERVAL_MS && this.recSamples.length > 0) return;

    this.lastSampleMs = lapMs;
    this.recSamples.push([
      Math.round(lapMs),
      r3(pos.x),
      r3(pos.y),
      r3(pos.z),
      r3(quat.x),
      r3(quat.y),
      r3(quat.z),
      r3(quat.w),
    ]);
  }

  finishLap(lapMs, pos, quat, isNewBest) {
    if (this.recording) {
      this.recSamples.push([
        Math.round(lapMs),
        r3(pos.x),
        r3(pos.y),
        r3(pos.z),
        r3(quat.x),
        r3(quat.y),
        r3(quat.z),
        r3(quat.w),
      ]);
      if (isNewBest && this.recSamples.length >= 2) {
        this.bestFrames = this.recSamples;
        this._savePB(this.mapId, this.droneId, this.bestFrames, this.courseId);
      }
    }
    this.startLap(pos, quat);
  }

  _evalFrames(frames, cursorKey, lapMs, outPose, meshGroup) {
    if (!meshGroup) return;
    if (!Array.isArray(frames) || frames.length < 2) {
      meshGroup.visible = false;
      outPose.visible = false;
      return;
    }

    const lastIdx = frames.length - 1;
    const totalMs = frames[lastIdx][0];
    if (lapMs > totalMs + 1500) {
      meshGroup.visible = false;
      outPose.visible = false;
      return;
    }

    const clampedMs = Math.max(0, Math.min(totalMs, lapMs));
    let cursor = this[cursorKey];
    if (cursor > lastIdx - 1 || frames[cursor][0] > clampedMs) cursor = 0;
    while (cursor < lastIdx - 1 && frames[cursor + 1][0] < clampedMs) cursor += 1;
    this[cursorKey] = cursor;

    const a = frames[cursor];
    const b = frames[Math.min(lastIdx, cursor + 1)];
    const span = Math.max(1, b[0] - a[0]);
    const alpha = Math.max(0, Math.min(1, (clampedMs - a[0]) / span));

    this._pA.set(a[1], a[2], a[3]);
    this._pB.set(b[1], b[2], b[3]);
    this._qA.set(a[4], a[5], a[6], a[7]);
    this._qB.set(b[4], b[5], b[6], b[7]);

    outPose.position.lerpVectors(this._pA, this._pB, alpha);
    outPose.quaternion.slerpQuaternions(this._qA, this._qB, alpha);
    outPose.visible = true;

    meshGroup.visible = true;
    meshGroup.position.copy(outPose.position);
    meshGroup.quaternion.copy(outPose.quaternion);
  }

  updatePlayback(lapRunning, lapMs, pbGroup, friendGroup = null) {
    const showPB = this.enabled && lapRunning && (this.mode === 'both' || this.mode === 'pb');
    const showFr = this.enabled && lapRunning && (this.mode === 'both' || this.mode === 'friend');

    if (showPB && this.hasPB()) {
      this._evalFrames(this.bestFrames, 'playCursorPB', lapMs, this.activePose, pbGroup);
    } else if (pbGroup) {
      pbGroup.visible = false;
      this.activePose.visible = false;
    }

    if (showFr && this.hasFriend()) {
      this._evalFrames(
        this.friendRecord.frames,
        'playCursorFriend',
        lapMs,
        this.friendPose,
        friendGroup
      );
    } else if (friendGroup) {
      friendGroup.visible = false;
      this.friendPose.visible = false;
    }
  }
}
