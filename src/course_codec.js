// Pure, zero-DOM / zero-Three.js custom course codec, normalizer, and medal estimator.
// Share code format: WS4C1:<base64url(metaLen:u16 | metaJson | spawn:4xi16 | gates:N*6xi16 | fnv1a32:u32)>
// Works identically in browser ES modules and Node verification scripts.

export const COURSE_SHARE_PREFIX = 'WS4C1:';
export const MIN_COURSE_GATES = 2;
export const MAX_COURSE_GATES = 25;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function clampInt16(v) {
  return Math.max(-32767, Math.min(32767, Math.round(v)));
}

function r2(v) {
  return Math.round(v * 100) / 100;
}

function r4(v) {
  return Math.round(v * 10000) / 10000;
}

export function fnv1a32(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function toBase64Url(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  if (!/^[A-Za-z0-9_-]+$/.test(str)) {
    throw new Error('Course share code contains invalid characters.');
  }
  let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function normalizeNormal(normal) {
  const nx = Number.isFinite(normal?.[0]) ? normal[0] : 0;
  const ny = Number.isFinite(normal?.[1]) ? normal[1] : 0;
  const nz = Number.isFinite(normal?.[2]) ? normal[2] : -1;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-4) return [0, 0, -1];
  return [r4(nx / len), r4(ny / len), r4(nz / len)];
}

export function normalizeCourseData(raw, bounds = null) {
  const b = bounds || { minX: -120, maxX: 120, minY: 0, maxY: 60, minZ: -120, maxZ: 120 };
  const cleanName =
    String(raw?.name || 'Custom Track')
      .replace(/[^A-Za-z0-9 _().-]/g, '')
      .trim()
      .slice(0, 24) || 'Custom Track';

  const sp = raw?.spawn || {};
  const spawn = {
    x: r2(clamp(Number.isFinite(sp.x) ? sp.x : 0, b.minX + 0.8, b.maxX - 0.8)),
    y: r2(clamp(Number.isFinite(sp.y) ? sp.y : 0, b.minY, b.maxY - 1.5)),
    z: r2(clamp(Number.isFinite(sp.z) ? sp.z : 0, b.minZ + 0.8, b.maxZ - 0.8)),
    yaw: r4(Number.isFinite(sp.yaw) ? Math.atan2(Math.sin(sp.yaw), Math.cos(sp.yaw)) : 0),
  };

  const srcGates = Array.isArray(raw?.gates) ? raw.gates.slice(0, MAX_COURSE_GATES) : [];
  const gates = srcGates.map((g, idx) => {
    const pos = Array.isArray(g?.pos) ? g.pos : [0, 2.5, 0];
    return {
      id: idx + 1,
      pos: [
        r2(clamp(Number.isFinite(pos[0]) ? pos[0] : 0, b.minX + 1.2, b.maxX - 1.2)),
        r2(clamp(Number.isFinite(pos[1]) ? pos[1] : 2.5, b.minY + 1.1, b.maxY - 1.4)),
        r2(clamp(Number.isFinite(pos[2]) ? pos[2] : 0, b.minZ + 1.2, b.maxZ - 1.2)),
      ],
      normal: normalizeNormal(g?.normal),
    };
  });

  return {
    id: typeof raw?.id === 'string' && raw.id ? raw.id : `custom_${Date.now().toString(36)}`,
    mapId: String(raw?.mapId || 'neon-bando'),
    name: cleanName,
    spawn,
    gates,
    updatedAt: Number.isFinite(raw?.updatedAt) ? raw.updatedAt : Date.now(),
  };
}

export function computeCourseMetrics(gates, spawn = null) {
  if (!Array.isArray(gates) || gates.length === 0) {
    return { lengthMeters: 0, verticalMeters: 0, gateCount: 0 };
  }
  let lengthMeters = 0;
  let verticalMeters = 0;
  for (let i = 0; i < gates.length; i += 1) {
    const a = gates[i].pos;
    const b = gates[(i + 1) % gates.length].pos;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    lengthMeters += Math.hypot(dx, dy, dz);
    verticalMeters += Math.abs(dy);
  }
  return {
    lengthMeters: Math.round(lengthMeters),
    verticalMeters: Math.round(verticalMeters),
    gateCount: gates.length,
    hasSpawn: Boolean(spawn),
  };
}

/**
 * Computes balanced Whoop-baseline Gold/Silver/Bronze targets (in ms) from 3D circuit geometry.
 * Scaled automatically per drone class via droneClass.medalTimeScale in race.js.
 */
export function estimateCourseBaseMedals(gates, openCeiling = false) {
  const { lengthMeters, verticalMeters, gateCount } = computeCourseMetrics(gates);
  if (gateCount < MIN_COURSE_GATES || lengthMeters <= 0) {
    return { gold: 30000, silver: 40000, bronze: 54000 };
  }
  // Effective distance accounts for elevation climb/dive and turn tightness per gate
  const effectiveDist = lengthMeters + verticalMeters * 0.45 + gateCount * 2.2;
  const goldSpeedMs = openCeiling ? 8.3 : 6.9;
  const goldSec = Math.max(8, effectiveDist / goldSpeedMs);
  const gold = Math.round((goldSec * 1000) / 500) * 500;
  const silver = Math.round((gold * 1.28) / 500) * 500;
  const bronze = Math.round((gold * 1.66) / 500) * 500;
  return { gold, silver, bronze };
}

export function encodeCourseShareCode({ mapId, name = 'Custom Track', spawn, gates }) {
  const norm = normalizeCourseData({ mapId, name, spawn, gates });
  if (norm.gates.length < MIN_COURSE_GATES) {
    throw new Error(`Course needs at least ${MIN_COURSE_GATES} gates to export.`);
  }
  const metaJson = JSON.stringify({
    v: 1,
    m: norm.mapId,
    n: norm.name,
    g: norm.gates.length,
  });
  const metaBytes = new TextEncoder().encode(metaJson);
  const bodySize = 2 + metaBytes.length + 8 + norm.gates.length * 12;
  const totalBytes = new Uint8Array(bodySize + 4);
  const dv = new DataView(totalBytes.buffer);

  dv.setUint16(0, metaBytes.length, true);
  totalBytes.set(metaBytes, 2);

  let off = 2 + metaBytes.length;
  dv.setInt16(off, clampInt16(norm.spawn.x * 100), true);
  dv.setInt16(off + 2, clampInt16(norm.spawn.y * 100), true);
  dv.setInt16(off + 4, clampInt16(norm.spawn.z * 100), true);
  dv.setInt16(off + 6, clampInt16(norm.spawn.yaw * 10000), true);
  off += 8;

  for (let i = 0; i < norm.gates.length; i += 1) {
    const g = norm.gates[i];
    dv.setInt16(off, clampInt16(g.pos[0] * 100), true);
    dv.setInt16(off + 2, clampInt16(g.pos[1] * 100), true);
    dv.setInt16(off + 4, clampInt16(g.pos[2] * 100), true);
    dv.setInt16(off + 6, clampInt16(g.normal[0] * 32767), true);
    dv.setInt16(off + 8, clampInt16(g.normal[1] * 32767), true);
    dv.setInt16(off + 10, clampInt16(g.normal[2] * 32767), true);
    off += 12;
  }

  const checksum = fnv1a32(totalBytes.subarray(0, bodySize));
  dv.setUint32(bodySize, checksum, true);
  return `${COURSE_SHARE_PREFIX}${toBase64Url(totalBytes)}`;
}

export function decodeCourseShareCode(rawCode) {
  const trimmed = String(rawCode || '').trim();
  if (!trimmed.startsWith(COURSE_SHARE_PREFIX)) {
    throw new Error(`Course share code must start with ${COURSE_SHARE_PREFIX}`);
  }
  const bytes = fromBase64Url(trimmed.slice(COURSE_SHARE_PREFIX.length));
  if (bytes.length < 24) {
    throw new Error('Course share code is too short or truncated.');
  }
  const bodySize = bytes.length - 4;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const expectedCrc = dv.getUint32(bodySize, true);
  const actualCrc = fnv1a32(bytes.subarray(0, bodySize));
  if (expectedCrc !== actualCrc) {
    throw new Error('Checksum mismatch. Make sure the full course share code was pasted.');
  }

  const metaLen = dv.getUint16(0, true);
  if (2 + metaLen + 8 > bodySize) {
    throw new Error('Corrupt course header.');
  }
  const metaText = new TextDecoder().decode(bytes.subarray(2, 2 + metaLen));
  const meta = JSON.parse(metaText);
  if (!meta || meta.v !== 1 || typeof meta.m !== 'string') {
    throw new Error('Unsupported course share code version.');
  }

  const gateCount = Math.floor(Number(meta.g) || 0);
  if (gateCount < MIN_COURSE_GATES || gateCount > MAX_COURSE_GATES) {
    throw new Error(`Course gate count must be between ${MIN_COURSE_GATES} and ${MAX_COURSE_GATES}.`);
  }
  const expectedBody = 2 + metaLen + 8 + gateCount * 12;
  if (expectedBody !== bodySize) {
    throw new Error('Course payload size mismatch.');
  }

  let off = 2 + metaLen;
  const spawn = {
    x: r2(dv.getInt16(off, true) / 100),
    y: r2(dv.getInt16(off + 2, true) / 100),
    z: r2(dv.getInt16(off + 4, true) / 100),
    yaw: r4(dv.getInt16(off + 6, true) / 10000),
  };
  off += 8;

  const gates = [];
  for (let i = 0; i < gateCount; i += 1) {
    const pos = [
      r2(dv.getInt16(off, true) / 100),
      r2(dv.getInt16(off + 2, true) / 100),
      r2(dv.getInt16(off + 4, true) / 100),
    ];
    const normal = normalizeNormal([
      dv.getInt16(off + 6, true) / 32767,
      dv.getInt16(off + 8, true) / 32767,
      dv.getInt16(off + 10, true) / 32767,
    ]);
    gates.push({ id: i + 1, pos, normal });
    off += 12;
  }

  return normalizeCourseData({
    mapId: meta.m,
    name: meta.n || 'Shared Course',
    spawn,
    gates,
  });
}
