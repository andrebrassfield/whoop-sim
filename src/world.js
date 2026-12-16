// Builds the indoor living-room arena, box obstacle AABBs, 7 LED race gates,
// launch pad, and ducted tinywhoop mesh. Zero external assets or network calls.

import * as THREE from 'three';
import { GATES, GATE_SPEC, LAUNCH_PAD, OBSTACLES, ROOM } from './config.js';

function createGridTexture({
  size = 512,
  bg = '#151921',
  major = '#232a36',
  minor = '#1b202a',
  divisions = 8,
  repeatX = 12,
  repeatY = 8,
}) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const step = size / divisions;
  ctx.lineWidth = 1;
  ctx.strokeStyle = minor;
  for (let i = 1; i < divisions; i += 1) {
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

  ctx.lineWidth = 2;
  ctx.strokeStyle = major;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createGateNumberTexture(num) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  ctx.fillStyle = 'rgba(15, 20, 28, 0.85)';
  ctx.beginPath();
  ctx.roundRect(14, 14, 100, 100, 18);
  ctx.fill();

  ctx.strokeStyle = 'rgba(200, 220, 240, 0.45)';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#e6eef8';
  ctx.font = '700 62px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num), 64, 67);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildWhoopMesh() {
  const group = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    roughness: 0.45,
    metalness: 0.25,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x2ee6c5,
    roughness: 0.35,
    metalness: 0.15,
    emissive: 0x0b3a33,
    emissiveIntensity: 0.5,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x080a0e,
    roughness: 0.1,
    metalness: 0.8,
  });
  const propMat = new THREE.MeshBasicMaterial({
    color: 0x8ea4bd,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
  });

  // Central FC deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.012, 0.055), frameMat);
  group.add(deck);

  // Forward canopy and camera lens (pointing -Z with 25 deg uptilt)
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.044), canopyMat);
  canopy.position.set(0, 0.016, -0.004);
  group.add(canopy);

  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 12), lensMat);
  lens.rotation.x = Math.PI * 0.5 + (25 * Math.PI) / 180;
  lens.position.set(0, 0.02, -0.026);
  group.add(lens);

  // Rear status LED bar (helps read orientation in Chase camera)
  const tailLedMat = new THREE.MeshBasicMaterial({ color: 0x2ee6c5 });
  const tailLed = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.007, 0.006), tailLedMat);
  tailLed.position.set(0, 0.008, 0.032);
  group.add(tailLed);

  // 4 ducted prop guards + spinning prop blades
  const offsets = [
    [-0.048, 0, -0.048],
    [0.048, 0, -0.048],
    [-0.048, 0, 0.048],
    [0.048, 0, 0.048],
  ];
  const props = [];
  const ductGeo = new THREE.TorusGeometry(0.033, 0.005, 8, 20);
  const propGeo = new THREE.BoxGeometry(0.052, 0.0015, 0.008);

  for (let i = 0; i < offsets.length; i += 1) {
    const [ox, oy, oz] = offsets[i];
    const duct = new THREE.Mesh(ductGeo, frameMat);
    duct.rotation.x = Math.PI * 0.5;
    duct.position.set(ox, oy, oz);
    group.add(duct);

    const prop = new THREE.Group();
    prop.position.set(ox, oy + 0.004, oz);
    const bladeA = new THREE.Mesh(propGeo, propMat);
    const bladeB = new THREE.Mesh(propGeo, propMat);
    bladeB.rotation.y = Math.PI * 0.5;
    prop.add(bladeA, bladeB);
    group.add(prop);
    props.push(prop);
  }

  return { group, props, tailLedMat };
}

export function buildWorld(scene) {
  const colliders = [];

  // Quiet dark atmosphere
  scene.background = new THREE.Color(0x0c0f14);
  scene.fog = new THREE.Fog(0x0c0f14, 10, 24);

  // Lighting: soft hemisphere + directional shadow key + subtle room bounce
  const hemi = new THREE.HemisphereLight(0xcfdaf0, 0x1b212d, 0.72);
  scene.add(hemi);

  const dirLight = new THREE.DirectionalLight(0xf3f6fc, 0.85);
  dirLight.position.set(3.5, 3.4, 2.2);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(1024, 1024);
  dirLight.shadow.camera.near = 0.5;
  dirLight.shadow.camera.far = 16;
  dirLight.shadow.camera.left = -7;
  dirLight.shadow.camera.right = 7;
  dirLight.shadow.camera.top = 5;
  dirLight.shadow.camera.bottom = -5;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);

  const fillLight = new THREE.PointLight(0x88b4e8, 0.45, 16, 1.5);
  fillLight.position.set(-4.2, 3.1, -2.2);
  scene.add(fillLight);

  // Floor
  const floorTex = createGridTexture({
    bg: '#131720',
    major: '#262f3e',
    minor: '#1a202c',
    divisions: 4,
    repeatX: ROOM.width,
    repeatY: ROOM.depth,
  });
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM.width, ROOM.depth),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.86, metalness: 0.05 })
  );
  floor.rotation.x = -Math.PI * 0.5;
  floor.receiveShadow = true;
  scene.add(floor);

  // Ceiling (back-side visible from inside room; hidden from above in Orbit view)
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM.width, ROOM.depth),
    new THREE.MeshStandardMaterial({ color: 0x12161e, roughness: 0.92, side: THREE.FrontSide })
  );
  ceiling.rotation.x = Math.PI * 0.5;
  ceiling.position.y = ROOM.height;
  scene.add(ceiling);

  // Subtle recessed ceiling LED strips for overhead spatial cues
  const stripMat = new THREE.MeshBasicMaterial({ color: 0x9ab0cf });
  for (const x of [-3.2, 0.0, 3.2]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 5.2), stripMat);
    strip.position.set(x, ROOM.height - 0.015, 0);
    scene.add(strip);
  }

  // Room walls (FrontSide facing inward so Orbit camera outside can still see in cleanly)
  const wallTexLong = createGridTexture({
    bg: '#161b24',
    major: '#232c3b',
    minor: '#1a202b',
    divisions: 2,
    repeatX: ROOM.width / 2,
    repeatY: ROOM.height / 2,
  });
  const wallTexShort = createGridTexture({
    bg: '#161b24',
    major: '#232c3b',
    minor: '#1a202b',
    divisions: 2,
    repeatX: ROOM.depth / 2,
    repeatY: ROOM.height / 2,
  });

  const wallMatLong = new THREE.MeshStandardMaterial({ map: wallTexLong, roughness: 0.9 });
  const wallMatShort = new THREE.MeshStandardMaterial({ map: wallTexShort, roughness: 0.9 });

  const northWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.width, ROOM.height), wallMatLong);
  northWall.position.set(0, ROOM.height * 0.5, -ROOM.depth * 0.5);
  northWall.receiveShadow = true;
  scene.add(northWall);

  const southWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.width, ROOM.height), wallMatLong);
  southWall.position.set(0, ROOM.height * 0.5, ROOM.depth * 0.5);
  southWall.rotation.y = Math.PI;
  southWall.receiveShadow = true;
  scene.add(southWall);

  const westWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.depth, ROOM.height), wallMatShort);
  westWall.position.set(-ROOM.width * 0.5, ROOM.height * 0.5, 0);
  westWall.rotation.y = Math.PI * 0.5;
  westWall.receiveShadow = true;
  scene.add(westWall);

  const eastWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.depth, ROOM.height), wallMatShort);
  eastWall.position.set(ROOM.width * 0.5, ROOM.height * 0.5, 0);
  eastWall.rotation.y = -Math.PI * 0.5;
  eastWall.receiveShadow = true;
  scene.add(eastWall);

  // Subtle wall baseboard trim for strong horizon reference in FPV
  const trimMat = new THREE.MeshBasicMaterial({ color: 0x2c3648 });
  const trimH = 0.08;
  const trimN = new THREE.Mesh(new THREE.BoxGeometry(ROOM.width, trimH, 0.03), trimMat);
  trimN.position.set(0, trimH * 0.5, -ROOM.depth * 0.5 + 0.015);
  const trimS = new THREE.Mesh(new THREE.BoxGeometry(ROOM.width, trimH, 0.03), trimMat);
  trimS.position.set(0, trimH * 0.5, ROOM.depth * 0.5 - 0.015);
  const trimW = new THREE.Mesh(new THREE.BoxGeometry(0.03, trimH, ROOM.depth), trimMat);
  trimW.position.set(-ROOM.width * 0.5 + 0.015, trimH * 0.5, 0);
  const trimE = new THREE.Mesh(new THREE.BoxGeometry(0.03, trimH, ROOM.depth), trimMat);
  trimE.position.set(ROOM.width * 0.5 - 0.015, trimH * 0.5, 0);
  scene.add(trimN, trimS, trimW, trimE);

  // Obstacles (furniture boxes + matching AABB colliders)
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x3b485e, transparent: true, opacity: 0.7 });
  for (const obs of OBSTACLES) {
    const [cx, cy, cz] = obs.center;
    const [sx, sy, sz] = obs.size;
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    const mat = new THREE.MeshStandardMaterial({
      color: obs.color,
      roughness: 0.78,
      metalness: 0.08,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
    mesh.add(edges);
    scene.add(mesh);

    colliders.push({
      id: obs.id,
      minX: cx - sx * 0.5,
      maxX: cx + sx * 0.5,
      minY: cy - sy * 0.5,
      maxY: cy + sy * 0.5,
      minZ: cz - sz * 0.5,
      maxZ: cz + sz * 0.5,
    });
  }

  // Launch pad visual marker
  const padGroup = new THREE.Group();
  padGroup.position.set(LAUNCH_PAD.x, 0.004, LAUNCH_PAD.z);
  const padDisc = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 0.34, 32),
    new THREE.MeshBasicMaterial({ color: 0x2ee6c5, side: THREE.DoubleSide })
  );
  padDisc.rotation.x = -Math.PI * 0.5;
  const padCenter = new THREE.Mesh(
    new THREE.CircleGeometry(0.24, 32),
    new THREE.MeshBasicMaterial({ color: 0x162228, side: THREE.DoubleSide })
  );
  padCenter.rotation.x = -Math.PI * 0.5;
  const padArrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.08, 0.16, 3),
    new THREE.MeshBasicMaterial({ color: 0x2ee6c5 })
  );
  padArrow.rotation.x = -Math.PI * 0.5;
  padArrow.position.set(0, 0.005, -0.14);
  padGroup.add(padCenter, padDisc, padArrow);
  scene.add(padGroup);

  // Race gates
  const gateObjects = [];
  const halfW = GATE_SPEC.innerWidth * 0.5;
  const halfH = GATE_SPEC.innerHeight * 0.5;
  const thick = GATE_SPEC.frameThickness;
  const depth = GATE_SPEC.frameDepth;

  const worldUp = new THREE.Vector3(0, 1, 0);
  const floorPathPoints = [];

  for (let i = 0; i < GATES.length; i += 1) {
    const def = GATES[i];
    const center = new THREE.Vector3(...def.pos);
    const normal = new THREE.Vector3(...def.normal).normalize();
    const right = new THREE.Vector3().crossVectors(normal, worldUp).normalize();
    const up = new THREE.Vector3().crossVectors(right, normal).normalize();

    const gateGroup = new THREE.Group();
    gateGroup.position.copy(center);
    // Orient gate so its local +Z aligns with -normal (approach faces -normal, travel is along +normal)
    const basis = new THREE.Matrix4().makeBasis(right, up, normal.clone().negate());
    gateGroup.quaternion.setFromRotationMatrix(basis);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x2a3444,
      emissive: 0x1e2c40,
      emissiveIntensity: 0.7,
      roughness: 0.4,
      metalness: 0.2,
    });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0x3b4d68 });

    // Top & bottom bars
    const horizW = GATE_SPEC.innerWidth + thick * 2;
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(horizW, thick, depth), frameMat);
    topBar.position.set(0, halfH + thick * 0.5, 0);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(horizW, thick, depth), frameMat);
    botBar.position.set(0, -(halfH + thick * 0.5), 0);

    // Left & right bars
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(thick, GATE_SPEC.innerHeight, depth), frameMat);
    leftBar.position.set(-(halfW + thick * 0.5), 0, 0);
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(thick, GATE_SPEC.innerHeight, depth), frameMat);
    rightBar.position.set(halfW + thick * 0.5, 0, 0);

    // Inner LED strip accents (clear silhouette against dark walls)
    const innerStripT = new THREE.Mesh(new THREE.BoxGeometry(GATE_SPEC.innerWidth, 0.02, depth + 0.01), ledMat);
    innerStripT.position.set(0, halfH, 0);
    const innerStripB = new THREE.Mesh(new THREE.BoxGeometry(GATE_SPEC.innerWidth, 0.02, depth + 0.01), ledMat);
    innerStripB.position.set(0, -halfH, 0);
    const innerStripL = new THREE.Mesh(new THREE.BoxGeometry(0.02, GATE_SPEC.innerHeight, depth + 0.01), ledMat);
    innerStripL.position.set(-halfW, 0, 0);
    const innerStripR = new THREE.Mesh(new THREE.BoxGeometry(0.02, GATE_SPEC.innerHeight, depth + 0.01), ledMat);
    innerStripR.position.set(halfW, 0, 0);

    // Gate number plaque mounted on top bar
    const numTex = createGateNumberTexture(def.id);
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(0.24, 0.24),
      new THREE.MeshBasicMaterial({ map: numTex, transparent: true, side: THREE.DoubleSide })
    );
    plaque.position.set(0, halfH + thick + 0.14, 0);

    // Subtle approach chevron pointing along +normal (travel direction)
    const chevronMat = new THREE.MeshBasicMaterial({ color: 0x2ee6c5, transparent: true, opacity: 0.25 });
    const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 4), chevronMat);
    chevron.rotation.x = -Math.PI * 0.5;
    chevron.position.set(0, halfH + thick + 0.34, -0.05);

    // Thin vertical support legs to floor (visual grounding for low gates)
    const legHeight = Math.max(0.02, center.y - halfH - thick);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1d232e, roughness: 0.85 });
    const legGeo = new THREE.BoxGeometry(0.04, legHeight, 0.04);
    const leftLeg = new THREE.Mesh(legGeo, legMat);
    leftLeg.position.set(-(halfW + thick * 0.5), -(halfH + thick + legHeight * 0.5), 0);
    const rightLeg = new THREE.Mesh(legGeo, legMat);
    rightLeg.position.set(halfW + thick * 0.5, -(halfH + thick + legHeight * 0.5), 0);

    gateGroup.add(
      topBar,
      botBar,
      leftBar,
      rightBar,
      innerStripT,
      innerStripB,
      innerStripL,
      innerStripR,
      plaque,
      chevron,
      leftLeg,
      rightLeg
    );
    scene.add(gateGroup);

    // Compact AABB colliders for the left and right gate posts (small footprint, safe for any angle)
    const postHalf = 0.042;
    const postMinY = center.y - halfH - thick;
    const postMaxY = center.y + halfH + thick;
    for (const side of [-1, 1]) {
      const postCenter = center.clone().addScaledVector(right, side * (halfW + thick * 0.5));
      colliders.push({
        id: `gate-${def.id}-post-${side < 0 ? 'l' : 'r'}`,
        minX: postCenter.x - postHalf,
        maxX: postCenter.x + postHalf,
        minY: postMinY,
        maxY: postMaxY,
        minZ: postCenter.z - postHalf,
        maxZ: postCenter.z + postHalf,
      });
    }

    floorPathPoints.push(new THREE.Vector3(center.x, 0.012, center.z));

    gateObjects.push({
      id: def.id,
      center,
      normal,
      right,
      up,
      halfWidth: halfW + 0.05,  // Slight pilot-friendly margin inside frame
      halfHeight: halfH + 0.05,
      frameMat,
      ledMat,
      chevronMat,
      group: gateGroup,
    });
  }

  // Subtle floor track loop line connecting gates in order
  if (floorPathPoints.length > 1) {
    const loopPts = [...floorPathPoints, floorPathPoints[0]];
    const lineGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
    const lineMat = new THREE.LineDashedMaterial({
      color: 0x2ee6c5,
      dashSize: 0.25,
      gapSize: 0.22,
      transparent: true,
      opacity: 0.24,
    });
    const pathLine = new THREE.Line(lineGeo, lineMat);
    pathLine.computeLineDistances();
    scene.add(pathLine);
  }

  // Ducted tinywhoop model
  const whoop = buildWhoopMesh();
  scene.add(whoop.group);

  return {
    colliders,
    gates: gateObjects,
    whoop,
  };
}
