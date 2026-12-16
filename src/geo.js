// Procedural geometry batching, cached canvas textures with baked-style depth cues,
// 5x5 gate-number texture atlas, additive glow/god-ray textures, and single-draw-call
// weather particle systems (dust, stars, rain streaks, quarry mist, wind streaks).

import * as THREE from 'three';

/**
 * Merges an array of BufferGeometries sharing a material into one non-indexed geometry.
 * Preserves position, normal, and uv attributes.
 */
export function mergeBufferGeometries(geometries) {
  if (!geometries || geometries.length === 0) return null;
  if (geometries.length === 1) return geometries[0];

  const normalized = [];
  let totalVerts = 0;

  for (let i = 0; i < geometries.length; i += 1) {
    const src = geometries[i];
    if (!src) continue;
    const g = src.index ? src.toNonIndexed() : src;
    const pos = g.getAttribute('position');
    if (!pos) continue;
    normalized.push({ g, owned: g !== src });
    totalVerts += pos.count;
  }

  if (normalized.length === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const { g, owned } = normalized[i];
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const count = pos.count;

    positions.set(pos.array, offset * 3);
    if (norm) normals.set(norm.array, offset * 3);
    if (uv) uvs.set(uv.array, offset * 2);

    offset += count;
    if (owned) g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  return merged;
}

export function makeBoxGeo(sx, sy, sz, cx, cy, cz, rx = 0, ry = 0, rz = 0) {
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  if (rx !== 0) geo.rotateX(rx);
  if (ry !== 0) geo.rotateY(ry);
  if (rz !== 0) geo.rotateZ(rz);
  geo.translate(cx, cy, cz);
  return geo;
}

export function makeCylinderGeo(radiusTop, radiusBottom, height, segs, cx, cy, cz, rx = 0, ry = 0, rz = 0) {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segs);
  if (rx !== 0) geo.rotateX(rx);
  if (ry !== 0) geo.rotateY(ry);
  if (rz !== 0) geo.rotateZ(rz);
  geo.translate(cx, cy, cz);
  return geo;
}

export function createRadialGlowTexture(colorHex = '#ffffff', size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.68)');
  grad.addColorStop(0.54, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  if (colorHex && colorHex !== '#ffffff') {
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = colorHex;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft vertical gradient texture for fake volumetric god-ray cones (bright source, invisible skirt).
 */
export function createGodRayTexture() {
  const w = 64;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  grad.addColorStop(0.14, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.38)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createConcreteTexture({
  bg = '#171b24',
  major = '#293245',
  minor = '#1e2432',
  speckle = 'rgba(255,255,255,0.038)',
  stripe = null,
  repeatX = 12,
  repeatY = 10,
}) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle baked-style AO shading inside tile edges
  const aoGrad = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.14, size * 0.5, size * 0.5, size * 0.7);
  aoGrad.addColorStop(0, 'rgba(255,255,255,0.03)');
  aoGrad.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = aoGrad;
  ctx.fillRect(0, 0, size, size);

  // Deterministic concrete grain noise
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  ctx.fillStyle = speckle;
  for (let i = 0; i < 1800; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1 + rand() * 3;
    ctx.fillRect(x, y, w, w);
  }

  const step = size / 4;
  ctx.strokeStyle = minor;
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i += 1) {
    const p = Math.round(i * step) + 0.5;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  ctx.strokeStyle = major;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  if (stripe) {
    ctx.fillStyle = stripe;
    ctx.fillRect(0, size * 0.48, size, 6);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createCorrugatedTexture({
  base = '#1a1f2b',
  ridge = '#262e40',
  rust = null,
  repeatX = 10,
  repeatY = 3,
}) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  const bands = 16;
  const w = size / bands;
  for (let i = 0; i < bands; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? ridge : base;
    ctx.fillRect(i * w, 0, w * 0.55, size);
  }

  // Subtle vertical grime gradient for baked-style wall grounding
  const grime = ctx.createLinearGradient(0, 0, 0, size);
  grime.addColorStop(0.0, 'rgba(0,0,0,0.28)');
  grime.addColorStop(0.3, 'rgba(0,0,0,0.0)');
  grime.addColorStop(0.75, 'rgba(0,0,0,0.08)');
  grime.addColorStop(1.0, 'rgba(0,0,0,0.36)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, size * 0.5, size, 3);

  if (rust) {
    ctx.fillStyle = rust;
    ctx.fillRect(0, size * 0.78, size, size * 0.22);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createBasketballCourtTexture() {
  const w = 1024;
  const h = 682;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#9c6e3b';
  ctx.fillRect(0, 0, w, h);

  const plankH = 12;
  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < h; y += plankH) {
    const shade = Math.floor((rand() - 0.5) * 18);
    ctx.fillStyle = `rgb(${156 + shade}, ${110 + Math.floor(shade * 0.7)}, ${59 + Math.floor(shade * 0.45)})`;
    ctx.fillRect(0, y, w, plankH - 1);
    ctx.fillStyle = 'rgba(40, 22, 8, 0.22)';
    ctx.fillRect(0, y + plankH - 1, w, 1);
  }

  // Arena spotlight floor reflections (baked-style glow pools)
  const spots = [
    [w * 0.26, h * 0.36],
    [w * 0.5, h * 0.5],
    [w * 0.74, h * 0.64],
  ];
  for (const [sx, sy] of spots) {
    const g = ctx.createRadialGradient(sx, sy, 10, sx, sy, 200);
    g.addColorStop(0, 'rgba(255, 248, 232, 0.14)');
    g.addColorStop(1, 'rgba(255, 248, 232, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // Outer court apron
  ctx.strokeStyle = '#1b3556';
  ctx.lineWidth = 54;
  ctx.strokeRect(27, 27, w - 54, h - 54);

  // Keys
  ctx.fillStyle = 'rgba(27, 53, 86, 0.8)';
  ctx.fillRect(54, h * 0.5 - 92, 175, 184);
  ctx.fillRect(w - 54 - 175, h * 0.5 - 92, 175, 184);

  // White court markings
  ctx.strokeStyle = '#f2f5f8';
  ctx.lineWidth = 4;
  ctx.strokeRect(54, 54, w - 108, h - 108);

  ctx.beginPath();
  ctx.moveTo(w * 0.5, 54);
  ctx.lineTo(w * 0.5, h - 54);
  ctx.stroke();

  ctx.fillStyle = 'rgba(46, 230, 197, 0.24)';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.5, 72, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeRect(54, h * 0.5 - 92, 175, 184);
  ctx.strokeRect(w - 54 - 175, h * 0.5 - 92, 175, 184);
  ctx.beginPath();
  ctx.arc(54 + 175, h * 0.5, 64, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w - 54 - 175, h * 0.5, 64, Math.PI * 0.5, Math.PI * 1.5);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(96, h * 0.5, 224, -1.22, 1.22);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w - 96, h * 0.5, 224, Math.PI - 1.22, Math.PI + 1.22);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createNettingTexture(repeatX = 14, repeatY = 3) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(210, 225, 245, 0.48)';
  ctx.lineWidth = 2;
  const step = 16;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCityWindowTexture() {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#090e1a';
  ctx.fillRect(0, 0, w, h);

  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 10; y < h - 10; y += 12) {
    for (let x = 8; x < w - 8; x += 14) {
      const r = rand();
      if (r > 0.58) {
        ctx.fillStyle =
          r > 0.9 ? '#ff5ca8' : r > 0.8 ? '#6be8ff' : r > 0.68 ? '#ffd699' : '#9cc2ff';
        ctx.fillRect(x, y, 8, 5);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createQuarryWaterTexture(repeatX = 14, repeatY = 12) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0d2e36';
  ctx.fillRect(0, 0, size, size);

  let seed = 5150;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle emerald ripple bands and caustic flecks
  for (let i = 0; i < 420; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const rw = 14 + rand() * 54;
    const rh = 2 + rand() * 5;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(66, 204, 198, 0.08)' : 'rgba(6, 20, 26, 0.22)';
    ctx.fillRect(x, y, rw, rh);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createWetAsphaltTexture(repeatX = 14, repeatY = 12) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#111521';
  ctx.fillRect(0, 0, size, size);

  let seed = 8080;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Wet rain puddle streaks with subtle cyan/magenta reflections baked in
  for (let i = 0; i < 60; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 56;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const tint =
      rand() > 0.65
        ? 'rgba(46, 230, 197, 0.09)'
        : rand() > 0.35
          ? 'rgba(255, 61, 139, 0.08)'
          : 'rgba(130, 165, 220, 0.08)';
    g.addColorStop(0, tint);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Asphalt grit
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let i = 0; i < 1500; i += 1) {
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  // Dashed street lane markings
  ctx.fillStyle = 'rgba(245, 190, 72, 0.34)';
  ctx.fillRect(size * 0.49, 0, 4, size);
  ctx.fillStyle = 'rgba(220, 235, 255, 0.24)';
  for (let y = 16; y < size; y += 64) {
    ctx.fillRect(size * 0.24, y, 4, 34);
    ctx.fillRect(size * 0.74, y, 4, 34);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createNeonSignTexture(label = 'FPV', primary = '#2ee6c5', secondary = '#ff3d8b') {
  const w = 256;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#090c15';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = primary;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  ctx.strokeStyle = secondary;
  ctx.lineWidth = 2;
  ctx.strokeRect(13, 13, w - 26, h - 26);

  ctx.fillStyle = primary;
  ctx.font = '700 40px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w * 0.5, h * 0.52);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Packs gate numbers 1..25 into a single 5x5 canvas sprite-sheet atlas.
 * Lets all 20+ gate plaques render in 1 draw call and 1 texture!
 */
export function createGateAtlasTexture() {
  const cols = 5;
  const rows = 5;
  const cell = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let idx = 0; idx < 25; idx += 1) {
    const num = idx + 1;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = col * cell;
    const oy = row * cell;

    ctx.fillStyle = 'rgba(11, 16, 25, 0.9)';
    ctx.beginPath();
    ctx.roundRect(ox + 12, oy + 12, cell - 24, cell - 24, 18);
    ctx.fill();

    ctx.strokeStyle = '#d4e9ff';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#f2f7ff';
    ctx.font = '700 56px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(num), ox + cell * 0.5, oy + cell * 0.52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { texture: tex, cols, rows };
}

export function createDustField(bounds, count = 240, color = 0x9bb8d8, size = 0.12, mapTex = null) {
  const positions = new Float32Array(count * 3);
  let seed = 777;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = bounds.minX + rand() * (bounds.maxX - bounds.minX);
    positions[i * 3 + 1] = bounds.minY + 0.6 + rand() * (bounds.maxY - bounds.minY - 1.2);
    positions[i * 3 + 2] = bounds.minZ + rand() * (bounds.maxZ - bounds.minZ);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size,
    map: mapTex || null,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}

/**
 * Single-draw-call slanted rain streaks using LineSegments (updated in-place each frame).
 */
export function createRainField(bounds, count = 520, color = 0x8cc8ff) {
  const positions = new Float32Array(count * 6);
  const speeds = new Float32Array(count);
  let seed = 3141;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  const d = bounds.maxZ - bounds.minZ;
  const streakLen = 0.85;
  const slantX = 0.14;

  for (let i = 0; i < count; i += 1) {
    const x = bounds.minX + rand() * w;
    const y = bounds.minY + rand() * h;
    const z = bounds.minZ + rand() * d;
    speeds[i] = 17 + rand() * 8;
    const o = i * 6;
    positions[o] = x;
    positions[o + 1] = y;
    positions[o + 2] = z;
    positions[o + 3] = x + slantX;
    positions[o + 4] = y + streakLen;
    positions[o + 5] = z;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.userData = { speeds, bounds, streakLen, slantX };
  return lines;
}

/**
 * Low-lying drifting mist particles for Flooded Quarry and Factory yard steam.
 */
export function createMistField(bounds, count = 180, color = 0x99d6d8, maxHeight = 5.5, mapTex = null) {
  const positions = new Float32Array(count * 3);
  const drift = new Float32Array(count);
  let seed = 2718;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = bounds.minX + rand() * (bounds.maxX - bounds.minX);
    positions[i * 3 + 1] = bounds.minY + 0.4 + rand() * maxHeight;
    positions[i * 3 + 2] = bounds.minZ + rand() * (bounds.maxZ - bounds.minZ);
    drift[i] = 0.45 + rand() * 0.9;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size: 4.8,
    map: mapTex || null,
    transparent: true,
    opacity: 0.14,
    blending: THREE.NormalBlending,
    depthWrite: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.userData = { drift, bounds, maxHeight };
  return pts;
}

/**
 * Sweeping horizontal wind streaks for Moonlit Rooftops.
 */
export function createWindStreakField(bounds, count = 140, windVec = [1.5, 0, -0.8], color = 0x9ac4ff) {
  const positions = new Float32Array(count * 6);
  const speeds = new Float32Array(count);
  let seed = 6283;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const wLen = Math.hypot(windVec[0], windVec[2]) || 1;
  const dx = (windVec[0] / wLen) * 2.4;
  const dz = (windVec[2] / wLen) * 2.4;

  for (let i = 0; i < count; i += 1) {
    const x = bounds.minX + rand() * (bounds.maxX - bounds.minX);
    const y = bounds.minY + 2.5 + rand() * (bounds.maxY - bounds.minY - 4);
    const z = bounds.minZ + rand() * (bounds.maxZ - bounds.minZ);
    speeds[i] = 6 + rand() * 6;
    const o = i * 6;
    positions[o] = x;
    positions[o + 1] = y;
    positions[o + 2] = z;
    positions[o + 3] = x - dx;
    positions[o + 4] = y;
    positions[o + 5] = z - dz;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.userData = { speeds, bounds, dirX: windVec[0] / wLen, dirZ: windVec[2] / wLen, dx, dz };
  return lines;
}

export function createStarfield(radius = 165, count = 520, mapTex = null) {
  const positions = new Float32Array(count * 3);
  let seed = 2026;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < count; i += 1) {
    const theta = rand() * Math.PI * 2;
    const phi = rand() * Math.PI * 0.46;
    const r = radius * (0.85 + rand() * 0.3);
    positions[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
    positions[i * 3 + 1] = 10 + Math.sin(phi) * r;
    positions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xdce8ff,
    size: 1.25,
    map: mapTex || null,
    transparent: true,
    opacity: 0.9,
    fog: false,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}
