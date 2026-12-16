// Procedural geometry merger, cached canvas textures, additive glow sprite texture,
// and lightweight atmospheric particle builders (dust motes, moonlit starfield).
// Zero external dependencies; keeps draw calls low for 60 fps on Apple Silicon.

import * as THREE from 'three';

/**
 * Merges an array of non-indexed or indexed BufferGeometries that share a material.
 * Preserves position, normal, and uv attributes so standard textured materials work cleanly.
 */
export function mergeBufferGeometries(geometries) {
  if (!geometries || geometries.length === 0) return null;
  if (geometries.length === 1) return geometries[0];

  const normalized = [];
  let totalVerts = 0;

  for (let i = 0; i < geometries.length; i += 1) {
    const g = geometries[i].index ? geometries[i].toNonIndexed() : geometries[i];
    const pos = g.getAttribute('position');
    if (!pos) continue;
    normalized.push(g);
    totalVerts += pos.count;
  }

  if (normalized.length === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const g = normalized[i];
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const count = pos.count;

    positions.set(pos.array, offset * 3);
    if (norm) {
      normals.set(norm.array, offset * 3);
    }
    if (uv) {
      uvs.set(uv.array, offset * 2);
    }

    offset += count;
    if (g !== geometries[i]) g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Creates a transformed BoxGeometry ready for static batch merging.
 */
export function makeBoxGeo(sx, sy, sz, cx, cy, cz, rx = 0, ry = 0, rz = 0) {
  const geo = new THREE.BoxGeometry(sx, sy, sz);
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
  grad.addColorStop(0.22, 'rgba(255,255,255,0.65)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.16)');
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

export function createConcreteTexture({
  bg = '#171b24',
  major = '#293245',
  minor = '#1e2432',
  speckle = 'rgba(255,255,255,0.035)',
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

  // Subtle concrete grain noise (deterministic LCG)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  ctx.fillStyle = speckle;
  for (let i = 0; i < 1600; i += 1) {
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

  // Horizontal panel seam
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

  // Warm maple hardwood planks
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

  // Outer court apron tint
  ctx.strokeStyle = '#1b3556';
  ctx.lineWidth = 54;
  ctx.strokeRect(27, 27, w - 54, h - 54);

  // Keys (painted lanes)
  ctx.fillStyle = 'rgba(27, 53, 86, 0.78)';
  ctx.fillRect(54, h * 0.5 - 92, 175, 184);
  ctx.fillRect(w - 54 - 175, h * 0.5 - 92, 175, 184);

  // White court markings
  ctx.strokeStyle = '#f2f5f8';
  ctx.lineWidth = 4;
  ctx.strokeRect(54, 54, w - 108, h - 108);

  // Half-court line and center circle
  ctx.beginPath();
  ctx.moveTo(w * 0.5, 54);
  ctx.lineTo(w * 0.5, h - 54);
  ctx.stroke();

  ctx.fillStyle = 'rgba(46, 230, 197, 0.22)';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.5, 68, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Key boxes & free-throw circles
  ctx.strokeRect(54, h * 0.5 - 92, 175, 184);
  ctx.strokeRect(w - 54 - 175, h * 0.5 - 92, 175, 184);
  ctx.beginPath();
  ctx.arc(54 + 175, h * 0.5, 64, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w - 54 - 175, h * 0.5, 64, Math.PI * 0.5, Math.PI * 1.5);
  ctx.stroke();

  // 3-point arcs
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
      if (r > 0.62) {
        ctx.fillStyle = r > 0.88 ? '#6be8ff' : (r > 0.75 ? '#ffd699' : '#9cc2ff');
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

export function createGateNumberTexture(num, accentHex = '#2ee6c5') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  ctx.fillStyle = 'rgba(12, 16, 24, 0.88)';
  ctx.beginPath();
  ctx.roundRect(12, 12, 104, 104, 18);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#f0f5fc';
  ctx.font = '700 58px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num), 64, 67);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDustField(bounds, count = 240, color = 0x9bb8d8, size = 0.09, mapTex = null) {
  const positions = new Float32Array(count * 3);
  let seed = 777;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = bounds.minX + rand() * (bounds.maxX - bounds.minX);
    positions[i * 3 + 1] = bounds.minY + 0.5 + rand() * (bounds.maxY - bounds.minY - 1.0);
    positions[i * 3 + 2] = bounds.minZ + rand() * (bounds.maxZ - bounds.minZ);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size,
    map: mapTex || null,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}

export function createStarfield(radius = 120, count = 420, mapTex = null) {
  const positions = new Float32Array(count * 3);
  let seed = 2026;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < count; i += 1) {
    const theta = rand() * Math.PI * 2;
    const phi = rand() * Math.PI * 0.46; // Upper hemisphere
    const r = radius * (0.85 + rand() * 0.3);
    positions[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
    positions[i * 3 + 1] = 8 + Math.sin(phi) * r;
    positions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xdce8ff,
    size: 1.15,
    map: mapTex || null,
    transparent: true,
    opacity: 0.9,
    fog: false,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}
