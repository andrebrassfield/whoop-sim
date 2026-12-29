// Procedural geometry batching, cached canvas textures with baked-style depth cues,
// 5x5 gate-number texture atlas, additive glow/god-ray textures, and single-draw-call
// weather particle systems (dust, stars, rain streaks, quarry mist, wind streaks).

import * as THREE from 'three';

/**
 * Merges an array of BufferGeometries sharing a material into one non-indexed geometry.
 * Preserves position, normal, uv, and optional vertex color attributes.
 */
export function mergeBufferGeometries(geometries) {
  if (!geometries || geometries.length === 0) return null;
  if (geometries.length === 1) return geometries[0];

  const normalized = [];
  let totalVerts = 0;
  let hasAnyColor = false;

  for (let i = 0; i < geometries.length; i += 1) {
    const src = geometries[i];
    if (!src) continue;
    const g = src.index ? src.toNonIndexed() : src;
    const pos = g.getAttribute('position');
    if (!pos) continue;
    if (g.getAttribute('color')) hasAnyColor = true;
    normalized.push({ g, owned: g !== src });
    totalVerts += pos.count;
  }

  if (normalized.length === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = hasAnyColor ? new Float32Array(totalVerts * 3) : null;
  if (colors) colors.fill(1);

  let offset = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const { g, owned } = normalized[i];
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const col = colors ? g.getAttribute('color') : null;
    const count = pos.count;

    positions.set(pos.array, offset * 3);
    if (norm) normals.set(norm.array, offset * 3);
    if (uv) uvs.set(uv.array, offset * 2);
    if (col) colors.set(col.array, offset * 3);

    offset += count;
    if (owned) g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  return merged;
}

export function makeBoxGeo(sx, sy, sz, cx, cy, cz, rx = 0, ry = 0, rz = 0, tileSize = 0) {
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  if (tileSize > 0) {
    const uv = geo.getAttribute('uv');
    if (uv && uv.count >= 24) {
      const rxSide = Math.max(0.25, sz / tileSize);
      const rySide = Math.max(0.25, sy / tileSize);
      const rxTop = Math.max(0.25, sx / tileSize);
      const ryTop = Math.max(0.25, sz / tileSize);
      const rxFront = Math.max(0.25, sx / tileSize);
      const ryFront = Math.max(0.25, sy / tileSize);
      for (let i = 0; i < 8; i += 1) uv.setXY(i, uv.getX(i) * rxSide, uv.getY(i) * rySide);
      for (let i = 8; i < 16; i += 1) uv.setXY(i, uv.getX(i) * rxTop, uv.getY(i) * ryTop);
      for (let i = 16; i < 24; i += 1) uv.setXY(i, uv.getX(i) * rxFront, uv.getY(i) * ryFront);
      uv.needsUpdate = true;
    }
  }
  if (rx !== 0) geo.rotateX(rx);
  if (ry !== 0) geo.rotateY(ry);
  if (rz !== 0) geo.rotateZ(rz);
  geo.translate(cx, cy, cz);
  return geo;
}

export function makeCylinderGeo(
  radiusTop,
  radiusBottom,
  height,
  segs,
  cx,
  cy,
  cz,
  rx = 0,
  ry = 0,
  rz = 0,
  tileSize = 0
) {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segs);
  if (tileSize > 0) {
    const uv = geo.getAttribute('uv');
    if (uv) {
      const circ = Math.PI * 2 * Math.max(radiusTop, radiusBottom, 0.25);
      const repU = Math.max(1, circ / tileSize);
      const repV = Math.max(1, height / tileSize);
      for (let i = 0; i < uv.count; i += 1) {
        uv.setXY(i, uv.getX(i) * repU, uv.getY(i) * repV);
      }
      uv.needsUpdate = true;
    }
  }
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
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Dark blue-slate architectural glass curtain wall
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, w, h);

  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle floor slab spandrels and vertical mullions
  for (let y = 0; y < h; y += 16) {
    const isMechanical = (y / 16) % 11 === 4;
    ctx.fillStyle = isMechanical ? '#0b101b' : '#111827';
    ctx.fillRect(0, y, w, 4);
    if (isMechanical) continue;

    const floorBright = rand();
    for (let x = 6; x < w - 6; x += 16) {
      const r = rand() * 0.72 + floorBright * 0.28;
      if (r > 0.56) {
        if (r > 0.92) ctx.fillStyle = '#ff6bb5';
        else if (r > 0.85) ctx.fillStyle = '#5eead4';
        else if (r > 0.72) ctx.fillStyle = '#ffd59a';
        else ctx.fillStyle = '#9ec5ff';
        ctx.fillRect(x, y + 5, 11, 8);
        // Subtle interior ceiling bar
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(x + 1, y + 6, 9, 2);
      } else {
        ctx.fillStyle = '#0d1424';
        ctx.fillRect(x, y + 5, 11, 8);
      }
    }
  }

  // Vertical steel mullion ribs
  ctx.fillStyle = '#06090f';
  for (let x = 0; x < w; x += 16) {
    ctx.fillRect(x, 0, 3, h);
  }

  // Rooftop penthouse lit band
  ctx.fillStyle = '#38bdf8';
  ctx.globalAlpha = 0.28;
  ctx.fillRect(0, 6, w, 4);
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createQuarryWaterTexture(repeatX = 8, repeatY = 8) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Deep emerald quarry water with soft organic depth variation (zero blocky aliasing)
  ctx.fillStyle = '#0c3038';
  ctx.fillRect(0, 0, size, size);

  const rand = _makeSeededRand(5150);
  for (let i = 0; i < 90; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 36 + rand() * 88;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    const bright = rand() > 0.45;
    g.addColorStop(0, bright ? 'rgba(42, 148, 152, 0.14)' : 'rgba(5, 22, 28, 0.20)');
    g.addColorStop(1, 'rgba(12, 48, 56, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Soft wide sinusoidal caustic ribbons
  ctx.strokeStyle = 'rgba(110, 215, 212, 0.05)';
  ctx.lineWidth = 10;
  for (let y = 24; y < size; y += 64) {
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const wy = y + Math.sin((x / size) * Math.PI * 4 + y * 0.1) * 14;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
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

export function createSandstoneFloorTexture(repeatX = 14, repeatY = 12) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#7c432b';
  ctx.fillRect(0, 0, size, size);

  let seed = 4421;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Sedimentary sandstone color bands
  for (let y = 0; y < size; y += 6) {
    const wave = Math.sin(y * 0.045) * 14 + (rand() - 0.5) * 10;
    const r = Math.min(255, Math.max(0, Math.round(132 + wave)));
    const g = Math.min(255, Math.max(0, Math.round(70 + wave * 0.55)));
    const b = Math.min(255, Math.max(0, Math.round(44 + wave * 0.35)));
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, y, size, 6);
  }

  // Dry desert grit, pebbles, and wind-blown ochre streaks
  for (let i = 0; i < 1600; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1 + rand() * 4;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(235, 168, 108, 0.12)' : 'rgba(42, 18, 12, 0.16)';
    ctx.fillRect(x, y, w, 1 + rand() * 2);
  }

  // Subtle winding dry-creek sand wash ribbon down the center
  ctx.strokeStyle = 'rgba(214, 152, 98, 0.26)';
  ctx.lineWidth = 42;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 0);
  ctx.bezierCurveTo(size * 0.4, size * 0.33, size * 0.6, size * 0.66, size * 0.5, size);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createSubwayFloorTexture(repeatX = 16, repeatY = 8) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Dark metro concrete + recessed track ballast
  ctx.fillStyle = '#1b2029';
  ctx.fillRect(0, 0, size, size);

  let seed = 7109;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subway floor tiles
  const step = 64;
  ctx.strokeStyle = 'rgba(130, 150, 178, 0.14)';
  ctx.lineWidth = 2;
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

  // Grit & subtle oil sheen
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let i = 0; i < 1200; i += 1) {
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  // Yellow tactile safety warning strips & brushed rail bands
  ctx.fillStyle = 'rgba(245, 196, 52, 0.45)';
  ctx.fillRect(0, size * 0.18, size, 12);
  ctx.fillRect(0, size * 0.82 - 12, size, 12);

  // Steel rail lines along track zones
  ctx.fillStyle = 'rgba(180, 198, 224, 0.34)';
  ctx.fillRect(0, size * 0.44, size, 6);
  ctx.fillRect(0, size * 0.56, size, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createSubwayWallTexture(repeatX = 18, repeatY = 4) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#252c36';
  ctx.fillRect(0, 0, size, size);

  // Glossy ceramic subway tile brick pattern
  const tileW = 32;
  const tileH = 16;
  ctx.strokeStyle = 'rgba(12, 16, 22, 0.65)';
  ctx.lineWidth = 1.5;
  for (let row = 0; row < size / tileH; row += 1) {
    const y = row * tileH;
    const offset = (row % 2) * (tileW * 0.5);
    for (let x = -tileW; x < size + tileW; x += tileW) {
      ctx.fillStyle = (row + Math.floor(x / tileW)) % 3 === 0 ? '#2b3440' : '#232a35';
      ctx.fillRect(x + offset, y, tileW - 1, tileH - 1);
      ctx.strokeRect(x + offset, y, tileW, tileH);
    }
  }

  // Horizontal metro route color stripe (cyan + amber double band)
  ctx.fillStyle = 'rgba(46, 230, 197, 0.52)';
  ctx.fillRect(0, size * 0.44, size, 14);
  ctx.fillStyle = 'rgba(245, 158, 66, 0.48)';
  ctx.fillRect(0, size * 0.51, size, 6);

  // Grime vignette at tunnel ceiling and floor
  const grime = ctx.createLinearGradient(0, 0, 0, size);
  grime.addColorStop(0.0, 'rgba(0,0,0,0.45)');
  grime.addColorStop(0.25, 'rgba(0,0,0,0.0)');
  grime.addColorStop(0.8, 'rgba(0,0,0,0.05)');
  grime.addColorStop(1.0, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 0, size, size);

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
 * Single-draw-call falling snow particle field (updated in-place each frame).
 */
export function createSnowField(bounds, count = 640, color = 0xe8f4ff, size = 0.26, mapTex = null) {
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const phases = new Float32Array(count);
  let seed = 8842;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  const d = bounds.maxZ - bounds.minZ;
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = bounds.minX + rand() * w;
    positions[i * 3 + 1] = bounds.minY + rand() * h;
    positions[i * 3 + 2] = bounds.minZ + rand() * d;
    speeds[i] = 2.0 + rand() * 2.8;
    phases[i] = rand() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size,
    map: mapTex || null,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.userData = { speeds, phases, bounds };
  return pts;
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

export function createDesertAirfieldTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Sun-baked Southwest desert sand & ochre ground
  ctx.fillStyle = '#9a6845';
  ctx.fillRect(0, 0, size, size);

  let seed = 8842;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 4800; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 2 + rand() * 8;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(218, 168, 118, 0.14)' : 'rgba(64, 34, 18, 0.15)';
    ctx.fillRect(x, y, w, 2 + rand() * 4);
  }

  // Dry desert washes & subtle dirt scrub patches
  for (let i = 0; i < 42; i += 1) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(122, 86, 52, 0.28)' : 'rgba(176, 128, 86, 0.2)';
    ctx.beginPath();
    ctx.ellipse(
      rand() * size,
      rand() * size,
      14 + rand() * 42,
      8 + rand() * 26,
      rand() * Math.PI,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Central airbase tarmac apron & dark asphalt runway (east-west along X)
  const rwY = size * 0.455;
  const rwH = size * 0.09;
  const rwX = size * 0.22;
  const rwW = size * 0.56;

  // Gravel shoulder
  ctx.fillStyle = '#6f5846';
  ctx.fillRect(rwX - 18, rwY - 16, rwW + 36, rwH + 32);

  // North & South hangar aprons
  ctx.fillStyle = '#333840';
  ctx.fillRect(size * 0.34, size * 0.31, size * 0.14, size * 0.15);
  ctx.fillRect(size * 0.52, size * 0.54, size * 0.14, size * 0.15);

  // Main asphalt runway
  ctx.fillStyle = '#252930';
  ctx.fillRect(rwX, rwY, rwW, rwH);

  // Runway edge lines
  ctx.fillStyle = 'rgba(235, 240, 248, 0.72)';
  ctx.fillRect(rwX + 8, rwY + 4, rwW - 16, 3);
  ctx.fillRect(rwX + 8, rwY + rwH - 7, rwW - 16, 3);

  // White dashed runway centerline
  for (let x = rwX + 42; x < rwX + rwW - 42; x += 34) {
    ctx.fillRect(x, size * 0.5 - 2, 18, 4);
  }

  // Threshold piano-key bars at both ends
  for (let i = 0; i < 5; i += 1) {
    const barY = rwY + 12 + i * 14;
    ctx.fillRect(rwX + 14, barY, 22, 6);
    ctx.fillRect(rwX + rwW - 36, barY, 22, 6);
  }

  // Painted yellow Helipad circles ("H") on aprons
  const drawHelipad = (hx, hy) => {
    ctx.strokeStyle = '#f5b842';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(hx, hy, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f5b842';
    ctx.fillRect(hx - 9, hy - 11, 4, 22);
    ctx.fillRect(hx + 5, hy - 11, 4, 22);
    ctx.fillRect(hx - 9, hy - 2, 18, 4);
  };
  drawHelipad(size * 0.45, size * 0.37);
  drawHelipad(size * 0.55, size * 0.63);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createArcticOceanTexture(repeatX = 8, repeatY = 8) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Deep Norwegian fjord blue with soft broad swells (no aliased streaks)
  ctx.fillStyle = '#0e2840';
  ctx.fillRect(0, 0, size, size);

  const rand = _makeSeededRand(7713);
  for (let i = 0; i < 110; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 38 + rand() * 96;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    const rChoice = rand();
    if (rChoice > 0.65) g.addColorStop(0, 'rgba(58, 122, 168, 0.16)');
    else if (rChoice > 0.25) g.addColorStop(0, 'rgba(8, 22, 38, 0.22)');
    else g.addColorStop(0, 'rgba(195, 224, 245, 0.09)');
    g.addColorStop(1, 'rgba(14, 40, 64, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Soft wide swell highlights
  ctx.strokeStyle = 'rgba(170, 214, 244, 0.055)';
  ctx.lineWidth = 14;
  for (let y = 20; y < size; y += 64) {
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const wy = y + Math.sin((x / size) * Math.PI * 2 + y * 0.08) * 18;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

export function createCarrierDeckTexture() {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Non-skid dark steel flight deck
  ctx.fillStyle = '#252b34';
  ctx.fillRect(0, 0, w, h);

  // Subtle steel deck plates
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Edge safety lines
  ctx.fillStyle = '#f5b842';
  ctx.fillRect(8, 12, w - 16, 4);
  ctx.fillRect(8, h - 16, w - 16, 4);

  // Angled landing corridor dashed stripes (bow left, stern right)
  ctx.save();
  ctx.translate(w * 0.52, h * 0.54);
  ctx.rotate(-0.14);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-340, -34, 680, 4);
  ctx.fillRect(-340, 34, 680, 4);
  ctx.fillStyle = '#f5b842';
  for (let x = -320; x < 320; x += 36) {
    ctx.fillRect(x, -2, 20, 4);
  }
  ctx.restore();

  // Twin bow catapult launch tracks
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(72, 64, 240, 4);
  ctx.fillRect(72, 108, 240, 4);
  ctx.fillStyle = '#ff4d4d';
  ctx.fillRect(300, 58, 14, 16);
  ctx.fillRect(300, 102, 14, 16);

  // Bold "78" hull number near bow
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 54px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('78', 78, 168);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// =========================================================================
// v10 Procedural PBR Helpers, Sky Dome, Sculpted Horizons, and PMREM IBL
// =========================================================================

function _makeSeededRand(seedInit) {
  let seed = seedInit >>> 0;
  if (seed === 0) seed = 1337;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/**
 * Computes a seamless tangent-space normal map from canvas luminance using wrap-around Sobel gradients.
 */
export function createNormalMapFromCanvas(srcCanvas, strength = 2.0, repeatX = 1, repeatY = 1) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const sCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  const src = sCtx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    const o = i * 4;
    lum[i] = (0.299 * src[o] + 0.587 * src[o + 1] + 0.114 * src[o + 2]) / 255;
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const oCtx = outCanvas.getContext('2d');
  const out = oCtx.createImageData(w, h);
  const dst = out.data;

  const sample = (x, y) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return lum[wy * w + wx];
  };

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dx;
      const ny = dy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const o = (y * w + x) * 4;
      dst[o] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      dst[o + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      dst[o + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst[o + 3] = 255;
    }
  }
  oCtx.putImageData(out, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a linear roughness map from canvas luminance mapped into [minRough..maxRough].
 */
export function createRoughnessMapFromCanvas(
  srcCanvas,
  minRough = 0.25,
  maxRough = 0.92,
  invert = false,
  repeatX = 1,
  repeatY = 1
) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const sCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  const src = sCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const oCtx = outCanvas.getContext('2d');
  const out = oCtx.createImageData(w, h);
  const dst = out.data;
  const span = maxRough - minRough;

  for (let i = 0; i < w * h; i += 1) {
    const o = i * 4;
    let l = (0.299 * src[o] + 0.587 * src[o + 1] + 0.114 * src[o + 2]) / 255;
    if (invert) l = 1 - l;
    const v = Math.max(0, Math.min(255, Math.round((minRough + l * span) * 255)));
    dst[o] = v;
    dst[o + 1] = v;
    dst[o + 2] = v;
    dst[o + 3] = 255;
  }
  oCtx.putImageData(out, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Creates tangent-space normalMap and roughnessMap companions matching an existing CanvasTexture.
 */
export function createPbrCompanionsFromTexture(
  diffuseTex,
  { normalStrength = 2.0, minRough = 0.45, maxRough = 0.9, invertRough = false } = {}
) {
  const canvas = diffuseTex?.image;
  if (!canvas || typeof canvas.getContext !== 'function') {
    return { normalMap: null, roughnessMap: null };
  }
  const rx = diffuseTex.repeat?.x || 1;
  const ry = diffuseTex.repeat?.y || 1;
  return {
    normalMap: createNormalMapFromCanvas(canvas, normalStrength, rx, ry),
    roughnessMap: createRoughnessMapFromCanvas(canvas, minRough, maxRough, invertRough, rx, ry),
  };
}

/**
 * Generates neutral-albedo 256x256 PBR texture sets for merged static solid palette groups.
 * Because albedos stay bright-neutral, pal.color tints each material accurately without crushing.
 */
export function createSolidPbrSet(archetype) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  let normalStrength = 2.2;
  let normalScale = 0.85;
  let roughness = 1.0;
  let metalness = 0.08;
  let envMapIntensity = 1.05;

  if (archetype === 'concrete') {
    const rand = _makeSeededRand(101);
    ctx.fillStyle = '#dde1e6';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#d4d4d4';
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 1800; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 1 + rand() * 3;
      const dark = rand() > 0.5;
      ctx.fillStyle = dark ? 'rgba(40,46,56,0.12)' : 'rgba(255,255,255,0.10)';
      ctx.fillRect(x, y, w, w);
      hCtx.fillStyle = dark ? 'rgba(60,60,60,0.35)' : 'rgba(185,185,185,0.28)';
      hCtx.fillRect(x, y, w, w);
    }

    // Subtle vertical soot weathering streaks
    for (let i = 0; i < 24; i += 1) {
      const x = rand() * size;
      const sw = 4 + rand() * 14;
      const g = ctx.createLinearGradient(0, 0, 0, size);
      g.addColorStop(0, 'rgba(30,34,40,0.16)');
      g.addColorStop(0.45, 'rgba(30,34,40,0.0)');
      g.addColorStop(1, 'rgba(20,24,30,0.22)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, sw, size);
    }

    // Poured panel seams + form-tie dots
    const step = size / 2;
    ctx.strokeStyle = 'rgba(25,30,38,0.45)';
    ctx.lineWidth = 2;
    hCtx.strokeStyle = '#202020';
    hCtx.lineWidth = 3;
    rCtx.strokeStyle = '#f2f2f2';
    rCtx.lineWidth = 3;
    for (let i = 0; i < 2; i += 1) {
      const p = i * step + 1;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
      hCtx.beginPath();
      hCtx.moveTo(p, 0);
      hCtx.lineTo(p, size);
      hCtx.moveTo(0, p);
      hCtx.lineTo(size, p);
      hCtx.stroke();
    }
    for (const px of [24, 104, 152, 232]) {
      for (const py of [28, 100, 156, 228]) {
        ctx.fillStyle = 'rgba(20,24,30,0.45)';
        ctx.fillRect(px - 2, py - 2, 4, 4);
        hCtx.fillStyle = '#181818';
        hCtx.fillRect(px - 2, py - 2, 4, 4);
      }
    }
    normalStrength = 2.4;
    normalScale = 0.85;
    metalness = 0.05;
    envMapIntensity = 0.95;
  } else if (archetype === 'corrugated') {
    const rand = _makeSeededRand(202);
    const ribs = 16;
    const rw = size / ribs;
    for (let x = 0; x < size; x += 1) {
      const t = (x % rw) / rw;
      const wave = 0.5 + 0.5 * Math.sin(t * Math.PI * 2);
      const alb = Math.round(186 + wave * 56);
      ctx.fillStyle = `rgb(${alb},${alb},${alb})`;
      ctx.fillRect(x, 0, 1, size);
      const hv = Math.round(45 + wave * 185);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, 0, 1, size);
      const rv = Math.round(105 + (1 - wave) * 68);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, 0, 1, size);
    }
    // Horizontal lap seam + bottom grime
    ctx.fillStyle = 'rgba(18,22,28,0.34)';
    ctx.fillRect(0, size * 0.5 - 2, size, 4);
    hCtx.fillStyle = '#252525';
    hCtx.fillRect(0, size * 0.5 - 2, size, 4);
    const grime = ctx.createLinearGradient(0, 0, 0, size);
    grime.addColorStop(0, 'rgba(20,24,28,0.22)');
    grime.addColorStop(0.25, 'rgba(0,0,0,0)');
    grime.addColorStop(0.75, 'rgba(0,0,0,0.04)');
    grime.addColorStop(1, 'rgba(18,16,14,0.34)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 400; i += 1) {
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.fillRect(rand() * size, rand() * size, 1, 6 + rand() * 14);
    }
    normalStrength = 2.1;
    normalScale = 0.65;
    metalness = 0.34;
    envMapIntensity = 1.25;
  } else if (archetype === 'steel' || archetype === 'naval') {
    const isNaval = archetype === 'naval';
    const rand = _makeSeededRand(isNaval ? 309 : 303);
    ctx.fillStyle = isNaval ? '#d0d7df' : '#dce2e8';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#888888';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = isNaval ? '#989898' : '#747474';
    rCtx.fillRect(0, 0, size, size);

    // Brushed grain
    for (let i = 0; i < 900; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 10 + rand() * 34;
      const light = rand() > 0.5;
      ctx.fillStyle = light ? 'rgba(255,255,255,0.08)' : 'rgba(24,30,38,0.08)';
      ctx.fillRect(x, y, len, 1);
      rCtx.fillStyle = light ? 'rgba(85,85,85,0.18)' : 'rgba(185,185,185,0.18)';
      rCtx.fillRect(x, y, len, 2);
    }

    // Welded steel plate seams & rivets
    const pSize = isNaval ? 64 : 128;
    ctx.strokeStyle = 'rgba(20,25,34,0.45)';
    ctx.lineWidth = 2;
    hCtx.strokeStyle = '#1f1f1f';
    hCtx.lineWidth = 3;
    rCtx.strokeStyle = '#d4d4d4';
    rCtx.lineWidth = 3;
    for (let y = 0; y < size; y += pSize) {
      ctx.beginPath();
      ctx.moveTo(0, y + 1);
      ctx.lineTo(size, y + 1);
      ctx.stroke();
      hCtx.beginPath();
      hCtx.moveTo(0, y + 1);
      ctx.lineTo(size, y + 1);
      hCtx.stroke();
      for (let x = 0; x < size; x += pSize) {
        const offX = (y / pSize) % 2 === 0 ? 0 : pSize * 0.5;
        const sx = (x + offX) % size;
        ctx.beginPath();
        ctx.moveTo(sx + 1, y);
        ctx.lineTo(sx + 1, y + pSize);
        ctx.stroke();
        hCtx.beginPath();
        hCtx.moveTo(sx + 1, y);
        hCtx.lineTo(sx + 1, y + pSize);
        hCtx.stroke();
        for (let r = 10; r < pSize; r += 22) {
          ctx.fillStyle = 'rgba(30,36,44,0.45)';
          ctx.fillRect(sx + 5, y + r, 3, 3);
          hCtx.fillStyle = '#dcdcdc';
          hCtx.fillRect(sx + 5, y + r, 3, 3);
        }
      }
    }
    if (isNaval) {
      // Saltwater weathering streaks
      for (let i = 0; i < 20; i += 1) {
        const sx = rand() * size;
        const sg = ctx.createLinearGradient(0, 0, 0, size);
        sg.addColorStop(0, 'rgba(24,28,34,0.20)');
        sg.addColorStop(0.6, 'rgba(255,255,255,0.06)');
        sg.addColorStop(1, 'rgba(24,28,34,0.24)');
        ctx.fillStyle = sg;
        ctx.fillRect(sx, 0, 6 + rand() * 14, size);
      }
    }
    normalStrength = 2.6;
    normalScale = 0.8;
    metalness = isNaval ? 0.44 : 0.62;
    envMapIntensity = isNaval ? 1.2 : 1.35;
  } else if (archetype === 'rock') {
    const rand = _makeSeededRand(404);
    ctx.fillStyle = '#e4dfd8';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#e4e4e4';
    rCtx.fillRect(0, 0, size, size);

    // Soft organic mineral mottling (avoids harsh horizontal barcode stripes)
    for (let i = 0; i < 160; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const rx = 18 + rand() * 52;
      const ry = 8 + rand() * 26;
      const dark = rand() > 0.48;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx / 20, ry / 20);
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 20);
      g.addColorStop(0, dark ? 'rgba(65,52,44,0.10)' : 'rgba(255,250,244,0.10)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-20, -20, 40, 40);
      ctx.restore();

      hCtx.save();
      hCtx.translate(x, y);
      hCtx.scale(rx / 20, ry / 20);
      const hg = hCtx.createRadialGradient(0, 0, 2, 0, 0, 20);
      hg.addColorStop(0, dark ? 'rgba(72,72,72,0.22)' : 'rgba(190,190,190,0.22)');
      hg.addColorStop(1, 'rgba(128,128,128,0)');
      hCtx.fillStyle = hg;
      hCtx.fillRect(-20, -20, 40, 40);
      hCtx.restore();
    }

    // Gentle subtle sedimentary drift bands (low contrast)
    for (let y = 0; y < size; y += 4) {
      const wave = Math.sin(y * 0.049) * 6 + Math.sin(y * 0.147) * 3;
      const v = Math.max(206, Math.min(242, Math.round(226 + wave)));
      ctx.fillStyle = `rgba(${v},${v - 3},${v - 6},0.28)`;
      ctx.fillRect(0, y, size, 4);
    }

    // Fine stone grain speckles
    for (let i = 0; i < 1400; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const s = 1 + rand() * 2;
      const dark = rand() > 0.5;
      ctx.fillStyle = dark ? 'rgba(40,30,24,0.08)' : 'rgba(255,250,244,0.08)';
      ctx.fillRect(x, y, s, s);
      hCtx.fillStyle = dark ? 'rgba(85,85,85,0.16)' : 'rgba(175,175,175,0.16)';
      hCtx.fillRect(x, y, s, s);
    }
    normalStrength = 1.35;
    normalScale = 0.5;
    metalness = 0.03;
    envMapIntensity = 0.85;
  } else if (archetype === 'snow') {
    const rand = _makeSeededRand(505);
    ctx.fillStyle = '#eef4fa';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#888888';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#bcbcbc';
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 70; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 18 + rand() * 44;
      const hg = hCtx.createRadialGradient(x, y, 2, x, y, r);
      hg.addColorStop(0, rand() > 0.5 ? 'rgba(175,175,175,0.18)' : 'rgba(95,95,95,0.15)');
      hg.addColorStop(1, 'rgba(136,136,136,0)');
      hCtx.fillStyle = hg;
      hCtx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 900; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const glint = rand() > 0.84;
      rCtx.fillStyle = glint ? '#484848' : '#c8c8c8';
      rCtx.fillRect(x, y, 2, 2);
      ctx.fillStyle = glint ? 'rgba(255,255,255,0.32)' : 'rgba(184,208,232,0.08)';
      ctx.fillRect(x, y, 2, 2);
    }
    normalStrength = 0.85;
    normalScale = 0.32;
    metalness = 0.04;
    envMapIntensity = 1.05;
  } else if (archetype === 'wood') {
    const rand = _makeSeededRand(606);
    const planks = 8;
    const ph = size / planks;
    for (let i = 0; i < planks; i += 1) {
      const y = i * ph;
      const shade = Math.round(198 + (rand() - 0.5) * 44);
      ctx.fillStyle = `rgb(${shade},${shade - 6},${shade - 14})`;
      ctx.fillRect(0, y, size, ph - 1);
      hCtx.fillStyle = `rgb(${120 + (i % 3) * 14},${120 + (i % 3) * 14},${120 + (i % 3) * 14})`;
      hCtx.fillRect(0, y, size, ph - 2);
      hCtx.fillStyle = '#202020';
      hCtx.fillRect(0, y + ph - 2, size, 2);
      ctx.fillStyle = 'rgba(30,18,10,0.45)';
      ctx.fillRect(0, y + ph - 2, size, 2);
      for (let g = 0; g < 60; g += 1) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(40,26,14,0.10)' : 'rgba(255,245,230,0.08)';
        ctx.fillRect(rand() * size, y + rand() * (ph - 2), 20 + rand() * 50, 1);
      }
    }
    rCtx.fillStyle = '#cfcfcf';
    rCtx.fillRect(0, 0, size, size);
    normalStrength = 2.4;
    normalScale = 0.85;
    metalness = 0.04;
    envMapIntensity = 0.9;
  } else if (archetype === 'building') {
    const rand = _makeSeededRand(707);
    // Steel-blue mullions framing reflective architectural glass panes
    ctx.fillStyle = '#6c7c96';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#d4d4d4';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#c8c8c8';
    rCtx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 32) {
      for (let x = 0; x < size; x += 32) {
        const r = rand();
        if (r > 0.66) {
          ctx.fillStyle = r > 0.9 ? '#ff99cc' : r > 0.79 ? '#8ceeff' : '#ffe2b0';
        } else {
          ctx.fillStyle = '#253652';
        }
        ctx.fillRect(x + 4, y + 5, 24, 21);
        hCtx.fillStyle = '#383838';
        hCtx.fillRect(x + 4, y + 5, 24, 21);
        rCtx.fillStyle = r > 0.66 ? '#383838' : '#242424';
        rCtx.fillRect(x + 4, y + 5, 24, 21);
      }
    }
    normalStrength = 1.9;
    normalScale = 0.65;
    metalness = 0.45;
    envMapIntensity = 1.75;
  } else if (archetype === 'tile') {
    ctx.fillStyle = '#e0e6ec';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#d0d0d0';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#484848';
    rCtx.fillRect(0, 0, size, size);

    const tw = 32;
    const th = 16;
    ctx.strokeStyle = 'rgba(20,28,36,0.42)';
    ctx.lineWidth = 2;
    hCtx.strokeStyle = '#202020';
    hCtx.lineWidth = 2;
    rCtx.strokeStyle = '#e0e0e0';
    rCtx.lineWidth = 2;
    for (let row = 0; row < size / th; row += 1) {
      const y = row * th;
      const off = (row % 2) * (tw * 0.5);
      for (let x = -tw; x < size + tw; x += tw) {
        ctx.strokeRect(x + off, y, tw, th);
        hCtx.strokeRect(x + off, y, tw, th);
        rCtx.strokeRect(x + off, y, tw, th);
      }
    }
    normalStrength = 2.0;
    normalScale = 0.7;
    metalness = 0.14;
    envMapIntensity = 1.3;
  } else if (archetype === 'solar') {
    ctx.fillStyle = '#1b3158';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#404040';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#242424';
    rCtx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#9ec0e8';
    ctx.lineWidth = 2;
    hCtx.strokeStyle = '#dcdcdc';
    hCtx.lineWidth = 2;
    rCtx.strokeStyle = '#a0a0a0';
    rCtx.lineWidth = 2;
    for (let i = 0; i <= size; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
      hCtx.beginPath();
      hCtx.moveTo(i, 0);
      hCtx.lineTo(i, size);
      hCtx.moveTo(0, i);
      hCtx.lineTo(size, i);
      hCtx.stroke();
      rCtx.beginPath();
      rCtx.moveTo(i, 0);
      rCtx.lineTo(i, size);
      rCtx.moveTo(0, i);
      rCtx.lineTo(size, i);
      rCtx.stroke();
    }
    normalStrength = 1.8;
    normalScale = 0.55;
    metalness = 0.65;
    envMapIntensity = 1.8;
  } else {
    return null;
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const normalMap = createNormalMapFromCanvas(heightCanvas, normalStrength, 1, 1);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;

  return { map, normalMap, roughnessMap, normalScale, roughness, metalness, envMapIntensity };
}

/**
 * Seamless multi-wave water normal map for flooded quarry & arctic ocean reflections.
 */
export function createWaterNormalMap(repeatX = 6, repeatY = 6, strength = 1.15) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const dst = img.data;
  const twoPi = Math.PI * 2;

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      // Smooth low-frequency organic ocean swells (zero moire aliasing at distance)
      const w1 = Math.sin((u * 1 + v * 1) * twoPi) * 0.55;
      const w2 = Math.sin((u * 2 - v * 2) * twoPi + 1.1) * 0.35;
      const w3 = Math.cos((u * 3 + v * 2) * twoPi + 2.4) * 0.22;
      const w4 = Math.sin((u * 4 - v * 3) * twoPi + 0.6) * 0.14;
      const hVal = Math.max(0, Math.min(255, Math.round(128 + (w1 + w2 + w3 + w4) * 62)));
      const o = (y * size + x) * 4;
      dst[o] = hVal;
      dst[o + 1] = hVal;
      dst[o + 2] = hVal;
      dst[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return createNormalMapFromCanvas(canvas, strength, repeatX, repeatY);
}

/**
 * Wet asphalt PBR trio: elongated organic damp tire-lane streaks (no circular polka dots).
 */
export function createWetAsphaltPbr(repeatX = 14, repeatY = 12) {
  const map = createWetAsphaltTexture(repeatX, repeatY);
  const size = 512;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  // Damp asphalt base (~0.62 roughness)
  rCtx.fillStyle = '#9e9e9e';
  rCtx.fillRect(0, 0, size, size);

  const rand = _makeSeededRand(8080);
  // Broad directional wet slicks aligned along road lanes
  for (let i = 0; i < 28; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 26 + rand() * 58;
    const h = 110 + rand() * 190;
    const g = rCtx.createLinearGradient(x, y - h * 0.5, x, y + h * 0.5);
    g.addColorStop(0, 'rgba(158,158,158,0)');
    g.addColorStop(0.28, 'rgba(46,46,46,0.52)');
    g.addColorStop(0.55, 'rgba(38,38,38,0.62)');
    g.addColorStop(1, 'rgba(158,158,158,0)');
    rCtx.fillStyle = g;
    rCtx.fillRect(x - w * 0.5, y - h * 0.5, w, h);
  }
  for (let i = 0; i < 1600; i += 1) {
    rCtx.fillStyle = 'rgba(215,215,215,0.16)';
    rCtx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.anisotropy = 4;

  const normalMap = createNormalMapFromCanvas(map.image, 1.3, repeatX, repeatY);
  return { map, normalMap, roughnessMap };
}

/**
 * Roughness map aligned with createDesertAirfieldTexture(): smooth runway tarmac vs matte desert sand.
 */
export function createDesertAirfieldRoughnessMap() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Matte desert sand (0.92)
  ctx.fillStyle = '#ebebeb';
  ctx.fillRect(0, 0, size, size);

  const rwY = size * 0.455;
  const rwH = size * 0.09;
  const rwX = size * 0.22;
  const rwW = size * 0.56;

  // Gravel shoulder
  ctx.fillStyle = '#d4d4d4';
  ctx.fillRect(rwX - 18, rwY - 16, rwW + 36, rwH + 32);

  // Hangar aprons
  ctx.fillStyle = '#888888';
  ctx.fillRect(size * 0.34, size * 0.31, size * 0.14, size * 0.15);
  ctx.fillRect(size * 0.52, size * 0.54, size * 0.14, size * 0.15);

  // Main asphalt runway (smoother tarmac sheen ~0.46)
  ctx.fillStyle = '#757575';
  ctx.fillRect(rwX, rwY, rwW, rwH);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Resolves curated sky/environment palettes for every map and alternate weather mode.
 */
export function getSkyPalette(mapDef, weatherMode = 'standard') {
  const isAlt = weatherMode === 'alternate' && Boolean(mapDef?.altWeather);
  const id = mapDef?.id || 'default';

  if (id === 'iron-mesa') {
    return isAlt
      ? {
          zenith: 0x3f2e24,
          mid: 0x8d5e3b,
          horizon: 0xd4965b,
          ground: 0x4d2f1f,
          sunColor: 0xffc680,
          cloudColor: 0xb97b4c,
          sunSize: 0.008,
          cloudDensity: 0.65,
          accentA: 0xf59e42,
          accentB: 0x8d5e3b,
        }
      : {
          zenith: 0x164178,
          mid: 0x477db0,
          horizon: 0xd6b08a,
          ground: 0x6b432c,
          sunColor: 0xfff0c8,
          cloudColor: 0xf8e7cf,
          sunSize: 0.0032,
          cloudDensity: 0.38,
          accentA: 0xffdfb2,
          accentB: 0x7cb1e0,
        };
  }
  if (id === 'carrier-fjord') {
    return isAlt
      ? {
          zenith: 0x0b1724,
          mid: 0x1a3046,
          horizon: 0x385873,
          ground: 0x0c1b29,
          sunColor: 0xb8dcff,
          cloudColor: 0x4a6984,
          sunSize: 0.006,
          cloudDensity: 0.72,
          accentA: 0x7dd3fc,
          accentB: 0x475569,
        }
      : {
          zenith: 0x16395e,
          mid: 0x3d739e,
          horizon: 0xaed0e8,
          ground: 0x10273b,
          sunColor: 0xfff3dc,
          cloudColor: 0xdcebf7,
          sunSize: 0.0036,
          cloudDensity: 0.44,
          accentA: 0xdff2ff,
          accentB: 0x73a8d4,
        };
  }
  if (id === 'red-rock-canyon') {
    return isAlt
      ? {
          zenith: 0x1b1520,
          mid: 0x3c2c38,
          horizon: 0x885648,
          ground: 0x351a12,
          sunColor: 0xffb380,
          cloudColor: 0x5c4248,
          sunSize: 0.007,
          cloudDensity: 0.68,
          accentA: 0xff925c,
          accentB: 0x725d8a,
        }
      : {
          zenith: 0x201a3a,
          mid: 0x6f3946,
          horizon: 0xe3844e,
          ground: 0x4e2114,
          sunColor: 0xffcf94,
          cloudColor: 0xf4a97d,
          sunSize: 0.0046,
          cloudDensity: 0.42,
          accentA: 0xffa666,
          accentB: 0x8e5694,
        };
  }
  if (id === 'neon-downtown') {
    return isAlt
      ? {
          zenith: 0x090e1c,
          mid: 0x172542,
          horizon: 0x33476b,
          ground: 0x0a0d16,
          sunColor: 0xc2dfff,
          cloudColor: 0x475e8a,
          sunSize: 0.004,
          cloudDensity: 0.62,
          accentA: 0x2ee6c5,
          accentB: 0xff3d8b,
        }
      : {
          zenith: 0x050814,
          mid: 0x121936,
          horizon: 0x33204f,
          ground: 0x080a12,
          sunColor: 0x8fd8ff,
          cloudColor: 0x2a2448,
          sunSize: 0.0028,
          cloudDensity: 0.48,
          accentA: 0x2ee6c5,
          accentB: 0xff3d8b,
        };
  }
  if (id === 'moonlit-rooftops') {
    return isAlt
      ? {
          zenith: 0x0b1528,
          mid: 0x1a2d4a,
          horizon: 0x3a5473,
          ground: 0x0b101b,
          sunColor: 0xe6f2ff,
          cloudColor: 0x4f698a,
          sunSize: 0.0045,
          cloudDensity: 0.62,
          accentA: 0xb6d6ff,
          accentB: 0xff5ec4,
        }
      : {
          zenith: 0x050a19,
          mid: 0x0f1f3d,
          horizon: 0x274066,
          ground: 0x080d18,
          sunColor: 0xe8f1ff,
          cloudColor: 0x243658,
          sunSize: 0.003,
          cloudDensity: 0.36,
          accentA: 0x99ccff,
          accentB: 0x38bdf8,
        };
  }
  if (id === 'flooded-quarry') {
    return isAlt
      ? {
          zenith: 0x09161f,
          mid: 0x16313e,
          horizon: 0x2f535f,
          ground: 0x07171c,
          sunColor: 0xb5d6de,
          cloudColor: 0x3a5a64,
          sunSize: 0.005,
          cloudDensity: 0.68,
          accentA: 0x48c9c4,
          accentB: 0x5c7f99,
        }
      : {
          zenith: 0x102836,
          mid: 0x244f5c,
          horizon: 0x6ea8aa,
          ground: 0x092228,
          sunColor: 0xeef8f2,
          cloudColor: 0x8cc0bf,
          sunSize: 0.0036,
          cloudDensity: 0.45,
          accentA: 0x6ee7d8,
          accentB: 0xffb36b,
        };
  }
  if (id === 'abandoned-factory') {
    return isAlt
      ? {
          zenith: 0x0e131e,
          mid: 0x1f2836,
          horizon: 0x434a57,
          ground: 0x141214,
          sunColor: 0xc8daf0,
          cloudColor: 0x4a505d,
          sunSize: 0.005,
          cloudDensity: 0.66,
          accentA: 0xf59e42,
          accentB: 0x70a1c9,
        }
      : {
          zenith: 0x1f222e,
          mid: 0x4b3b34,
          horizon: 0xbe814f,
          ground: 0x211917,
          sunColor: 0xffd29a,
          cloudColor: 0xc78f60,
          sunSize: 0.0044,
          cloudDensity: 0.48,
          accentA: 0xffa857,
          accentB: 0x8ca2ba,
        };
  }
  if (id === 'neon-bando') {
    return {
      zenith: 0x101728,
      mid: 0x161f33,
      horizon: 0x1f2d47,
      ground: 0x0d111a,
      sunColor: 0xdceeff,
      cloudColor: 0x1c2740,
      sunSize: 0.004,
      cloudDensity: 0,
      accentA: 0x2ee6c5,
      accentB: 0xff3d8b,
    };
  }
  if (id === 'gym-whoop') {
    return {
      zenith: 0x253042,
      mid: 0x38465a,
      horizon: 0x4f5e73,
      ground: 0x5c3e22,
      sunColor: 0xfff7e6,
      cloudColor: 0x3e4c5e,
      sunSize: 0.005,
      cloudDensity: 0,
      accentA: 0xfff2d6,
      accentB: 0x2ee6c5,
    };
  }
  if (id === 'metro-subway') {
    return {
      zenith: 0x151e2c,
      mid: 0x1d2738,
      horizon: 0x283448,
      ground: 0x12161f,
      sunColor: 0xe6f0ff,
      cloudColor: 0x1f293b,
      sunSize: 0.004,
      cloudDensity: 0,
      accentA: 0x2ee6c5,
      accentB: 0xf59e42,
    };
  }
  const bg = mapDef?.atmosphere?.bg ?? 0x121826;
  return {
    zenith: bg,
    mid: bg,
    horizon: mapDef?.atmosphere?.fogColor ?? 0x2c3c55,
    ground: bg,
    sunColor: mapDef?.atmosphere?.dirColor ?? 0xffffff,
    cloudColor: 0xffffff,
    sunSize: 0.0035,
    cloudDensity: 0.35,
    accentA: 0x99c8ff,
    accentB: 0xffd099,
  };
}

/**
 * Lightweight procedural GLSL atmospheric sky dome with Rayleigh gradient, sun/moon disc,
 * drifting 2-octave FBM clouds, and lightning flash uniform.
 */
export function createSkyDome(atm, mapDef, weatherMode = 'standard') {
  const pal = getSkyPalette(mapDef, weatherMode);
  const dp = atm?.dirPos || [-30, 40, -25];
  const sunDir = new THREE.Vector3(dp[0], Math.max(8, dp[1]), dp[2]).normalize();

  const geo = new THREE.SphereGeometry(560, 28, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(pal.zenith) },
      uMid: { value: new THREE.Color(pal.mid) },
      uHorizon: { value: new THREE.Color(pal.horizon) },
      uGround: { value: new THREE.Color(pal.ground) },
      uSunColor: { value: new THREE.Color(pal.sunColor) },
      uCloudColor: { value: new THREE.Color(pal.cloudColor) },
      uSunDir: { value: sunDir },
      uSunSize: { value: pal.sunSize },
      uCloudDensity: { value: pal.cloudDensity },
      uTime: { value: 0 },
      uFlash: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunColor;
      uniform vec3 uCloudColor;
      uniform vec3 uSunDir;
      uniform float uSunSize;
      uniform float uCloudDensity;
      uniform float uTime;
      uniform float uFlash;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2d(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.55;
        v += a * noise2d(p); p *= 2.07; a *= 0.45;
        v += a * noise2d(p); p *= 2.13; a *= 0.45;
        v += a * noise2d(p);
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;

        // Vertical Rayleigh sky gradient + grounded lower hemisphere bounce
        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.34, h);
          float t2 = smoothstep(0.22, 0.92, h);
          col = mix(uHorizon, uMid, t1);
          col = mix(col, uZenith, t2);
        } else {
          col = mix(uHorizon, uGround, smoothstep(0.0, 0.35, -h));
        }

        // Subtle atmospheric horizon band glow
        float horizonGlow = exp(-abs(h) * 8.5);
        col = mix(col, uHorizon * 1.12, horizonGlow * 0.35);

        // Sun/moon disc + soft Mie scattering halo
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float halo = pow(sunDot, 10.0) * 0.34 + pow(sunDot, 80.0) * 0.5;
        float disc = smoothstep(1.0 - uSunSize * 1.35, 1.0 - uSunSize * 0.55, sunDot);
        float aboveMask = smoothstep(-0.08, 0.06, h);
        col += uSunColor * (halo * 0.55 + disc * 1.65) * aboveMask;

        // Layered drifting FBM clouds on the upper hemisphere
        if (uCloudDensity > 0.01 && h > 0.015) {
          vec2 uv = dir.xz / (h + 0.16) * 1.55;
          uv += vec2(uTime * 0.012, uTime * 0.004);
          float c1 = fbm(uv);
          float c2 = fbm(uv * 2.1 + vec2(-uTime * 0.018, 3.7));
          float density = smoothstep(0.58 - uCloudDensity * 0.28, 0.86 - uCloudDensity * 0.14, c1 * 0.7 + c2 * 0.35);
          float fade = smoothstep(0.015, 0.22, h) * (1.0 - smoothstep(0.88, 1.0, h) * 0.25);
          vec3 cloudLit = mix(uCloudColor * 0.78, uCloudColor * 1.18 + uSunColor * 0.35, pow(sunDot, 3.0) * 0.6 + c2 * 0.4);
          col = mix(col, cloudLit, density * fade * 0.72);
        }

        // Storm lightning sky lift
        col += vec3(0.75, 0.85, 1.0) * uFlash * 0.45;

        // Micro-dither to prevent 8-bit sky gradient banding
        float dither = (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
        col += dither;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = -1000;
  dome.frustumCulled = false;
  dome.userData.isSkyDome = true;
  return dome;
}

/**
 * Generates a lightweight procedural PMREM environment render target tailored per map.
 * Disposes temporary scene resources and PMREMGenerator immediately. Caller disposes returned RT.
 */
export function createProceduralEnvironment(renderer, atm, mapDef, weatherMode = 'standard') {
  if (!renderer) return null;
  const pal = getSkyPalette(mapDef, weatherMode);
  const envScene = new THREE.Scene();

  // Gradient sky sphere
  const sphereGeo = new THREE.SphereGeometry(20, 16, 10);
  const sphereMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uTop: { value: new THREE.Color(pal.zenith) },
      uMid: { value: new THREE.Color(pal.horizon) },
      uBot: { value: new THREE.Color(pal.ground) },
    },
    vertexShader: /* glsl */ `
      varying float vY;
      void main() {
        vY = normalize(position).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uBot;
      varying float vY;
      void main() {
        vec3 col = vY >= 0.0
          ? mix(uMid, uTop, smoothstep(0.0, 0.75, vY))
          : mix(uMid, uBot, smoothstep(0.0, 0.55, -vY));
        gl_FragColor = vec4(col * 1.15, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(sphereGeo, sphereMat));

  // Key directional light card matching atm.dirPos
  const dp = atm?.dirPos || [15, 20, 10];
  const keyDir = new THREE.Vector3(dp[0], Math.max(8, dp[1]), dp[2]).normalize();
  const cardGeo = new THREE.PlaneGeometry(8, 8);
  const keyMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(pal.sunColor).multiplyScalar(2.4),
    side: THREE.DoubleSide,
  });
  const keyCard = new THREE.Mesh(cardGeo, keyMat);
  keyCard.position.copy(keyDir).multiplyScalar(14);
  keyCard.lookAt(0, 0, 0);
  envScene.add(keyCard);

  // Tailored colored bounce/neon reflection panels so metal, water, & glass sparkle realistically
  const stripGeo = new THREE.PlaneGeometry(14, 3.2);
  const matA = new THREE.MeshBasicMaterial({
    color: new THREE.Color(pal.accentA).multiplyScalar(1.8),
    side: THREE.DoubleSide,
  });
  const cardA = new THREE.Mesh(stripGeo, matA);
  cardA.position.set(12, 5.5, -8);
  cardA.lookAt(0, 0, 0);
  envScene.add(cardA);

  const matB = new THREE.MeshBasicMaterial({
    color: new THREE.Color(pal.accentB).multiplyScalar(1.6),
    side: THREE.DoubleSide,
  });
  const cardB = new THREE.Mesh(stripGeo, matB);
  cardB.position.set(-12, 4.5, 9);
  cardB.lookAt(0, 0, 0);
  envScene.add(cardB);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.035);

  pmrem.dispose();
  sphereGeo.dispose();
  sphereMat.dispose();
  cardGeo.dispose();
  keyMat.dispose();
  stripGeo.dispose();
  matA.dispose();
  matB.dispose();
  return rt;
}

/**
 * Builds a tapered faceted mesa or jagged alpine mountain peak with vertical gradient vertex colors.
 * Returned geometry is non-indexed and ready to merge into one draw call via mergeBufferGeometries.
 */
export function makeSculptedPeakGeo({
  radiusBottom = 56,
  radiusTop = 26,
  height = 52,
  radialSegs = 10,
  cx = 0,
  cy = -2,
  cz = 0,
  rotY = 0,
  jagged = false,
  seed = 101,
  baseHex = 0x5c3625,
  midHex = 0x9b5a3c,
  capHex = 0xc98a5b,
} = {}) {
  const segs = Math.max(8, radialSegs);
  const raw = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segs, 4, false);
  const rand = _makeSeededRand(seed);
  const pos = raw.getAttribute('position');
  const anglePerturb = new Float32Array(segs + 1);
  for (let i = 0; i < segs; i += 1) {
    anglePerturb[i] = 0.8 + rand() * 0.42;
  }
  anglePerturb[segs] = anglePerturb[0];

  const halfH = height * 0.5;
  for (let i = 0; i < pos.count; i += 1) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, (y + halfH) / height));
    const r = Math.hypot(x, z);
    if (r > 0.001) {
      const ang = Math.atan2(z, x);
      const frac = ((ang + Math.PI) / (Math.PI * 2)) * segs;
      const b0 = Math.floor(frac) % segs;
      const b1 = (b0 + 1) % segs;
      const f = frac - Math.floor(frac);
      const bump = anglePerturb[b0] * (1 - f) + anglePerturb[b1] * f;
      // Broad flaring foothills for alpine mountains vs stepped sandstone mesas
      const profile = jagged
        ? Math.pow(1 - t * 0.72, 0.75) * 1.15
        : t > 0.78
          ? 0.76
          : t > 0.5
            ? 0.9
            : 1.0 + (1 - t) * 0.14;
      const scale = bump * profile;
      x *= scale;
      z *= scale;
    }
    if (t > 0.98 && jagged) {
      // Keep top cap unified with slight summit offset (prevents torn cap seam)
      y += height * 0.06;
    }
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;

  const nonIdx = raw.toNonIndexed();
  raw.dispose();
  if (rotY !== 0) nonIdx.rotateY(rotY);
  nonIdx.translate(cx, cy + halfH, cz);
  nonIdx.computeVertexNormals();

  // World-scale UVs for soft rock normal mapping
  const pAttr = nonIdx.getAttribute('position');
  const nAttr = nonIdx.getAttribute('normal');
  const uvArr = new Float32Array(pAttr.count * 2);
  const colArr = new Float32Array(pAttr.count * 3);
  const cBase = new THREE.Color(baseHex);
  const cMid = new THREE.Color(midHex);
  const cCap = new THREE.Color(capHex);
  const cTmp = new THREE.Color();

  for (let i = 0; i < pAttr.count; i += 1) {
    const px = pAttr.getX(i);
    const py = pAttr.getY(i);
    const pz = pAttr.getZ(i);
    const ny = nAttr.getY(i);
    const t = Math.max(0, Math.min(1, (py - cy) / Math.max(1, height)));

    uvArr[i * 2] = (px + pz) / 56;
    uvArr[i * 2 + 1] = py / 48;

    if (jagged) {
      // Alpine fjord peaks: crisp snow clings to upper ridges and sky-facing slopes
      const snowMix = Math.max(0, Math.min(1, (t - 0.34) * 1.75 + Math.max(0, ny - 0.28) * 1.05));
      cTmp.copy(cBase).lerp(cMid, Math.min(1, t * 1.55));
      cTmp.lerp(cCap, snowMix);
    } else {
      // Sunlit red-rock mesa gradient
      const strata = 0.5 + 0.5 * Math.sin(t * Math.PI * 5.0);
      cTmp.copy(cBase).lerp(cMid, Math.min(1, t * 1.25 + strata * 0.16));
      if (t > 0.7 || ny > 0.68) {
        cTmp.lerp(cCap, Math.max(Math.min(1, (t - 0.68) * 2.2), ny > 0.68 ? 0.45 : 0));
      }
    }
    colArr[i * 3] = cTmp.r;
    colArr[i * 3 + 1] = cTmp.g;
    colArr[i * 3 + 2] = cTmp.b;
  }
  nonIdx.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  nonIdx.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  return nonIdx;
}
