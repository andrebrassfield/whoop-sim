// Dynamic WorldManager: builds and cleanly disposes any of the 4 procedural maps,
// merges static geometry by material to keep draw calls low, builds 3 distinct
// drone class meshes plus a translucent ghost drone, and adds emissive neon gates
// with cheap radial-glow sprites, dust/stars, and light shafts.

import * as THREE from 'three';
import { getDroneClass } from './config.js';
import {
  createBasketballCourtTexture,
  createCityWindowTexture,
  createConcreteTexture,
  createCorrugatedTexture,
  createDustField,
  createGateNumberTexture,
  createNettingTexture,
  createRadialGlowTexture,
  createStarfield,
  makeBoxGeo,
  mergeBufferGeometries,
} from './geo.js';

function disposeObjectTree(root) {
  if (!root) return;
  const seenMats = new Set();
  const seenGeos = new Set();
  const seenTex = new Set();

  root.traverse((obj) => {
    if (obj.geometry && !seenGeos.has(obj.geometry)) {
      seenGeos.add(obj.geometry);
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (seenMats.has(m)) continue;
        seenMats.add(m);
        for (const key of ['map', 'alphaMap', 'emissiveMap', 'roughnessMap', 'normalMap']) {
          if (m[key] && !seenTex.has(m[key])) {
            seenTex.add(m[key]);
            m[key].dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

function buildDroneMesh(droneId, isGhost = false) {
  const cls = getDroneClass(droneId);
  const group = new THREE.Group();
  const scale = cls.visual.scale;

  const frameMat = isGhost
    ? new THREE.MeshBasicMaterial({
        color: 0x7df9ff,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    : new THREE.MeshStandardMaterial({
        color: 0x1a202c,
        roughness: 0.42,
        metalness: 0.35,
      });

  const canopyMat = isGhost
    ? new THREE.MeshBasicMaterial({
        color: 0xbefcff,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      })
    : new THREE.MeshStandardMaterial({
        color: cls.visual.accent,
        roughness: 0.32,
        metalness: 0.18,
        emissive: cls.visual.accent,
        emissiveIntensity: 0.38,
      });

  const lensMat = isGhost
    ? canopyMat
    : new THREE.MeshStandardMaterial({ color: 0x080a0e, roughness: 0.1, metalness: 0.85 });

  const propMat = new THREE.MeshBasicMaterial({
    color: isGhost ? 0x9efaff : 0x9bb2cc,
    transparent: true,
    opacity: isGhost ? 0.35 : 0.62,
    side: THREE.DoubleSide,
    depthWrite: !isGhost,
  });

  const tailLedMat = new THREE.MeshBasicMaterial({
    color: isGhost ? 0x7df9ff : cls.visual.accent,
    transparent: isGhost,
    opacity: isGhost ? 0.7 : 1.0,
  });

  // Central FC deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.012, 0.056), frameMat);
  group.add(deck);

  // Canopy + lens (5-inch gets an action-cam brick on top!)
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.044), canopyMat);
  canopy.position.set(0, 0.016, -0.004);
  group.add(canopy);

  if (droneId === 'fiveinch') {
    const camBox = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.026, 0.024), frameMat);
    camBox.position.set(0, 0.034, -0.014);
    camBox.rotation.x = 0.45;
    group.add(camBox);
  }

  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 10), lensMat);
  lens.rotation.x = Math.PI * 0.5 + (cls.camera.fpvUptiltDeg * Math.PI) / 180;
  lens.position.set(0, 0.02, -0.026);
  group.add(lens);

  const tailLed = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.007, 0.006), tailLedMat);
  tailLed.position.set(0, 0.008, 0.032);
  group.add(tailLed);

  const armDist = droneId === 'whoop' ? 0.048 : 0.062;
  const offsets = [
    [-armDist, 0, -armDist],
    [armDist, 0, -armDist],
    [-armDist, 0, armDist],
    [armDist, 0, armDist],
  ];

  const props = [];
  const propLen = droneId === 'whoop' ? 0.052 : 0.072;
  const propGeo = new THREE.BoxGeometry(propLen, 0.0016, 0.0085);

  if (droneId === 'whoop') {
    const ductGeo = new THREE.TorusGeometry(0.033, 0.005, 8, 18);
    for (const [ox, oy, oz] of offsets) {
      const duct = new THREE.Mesh(ductGeo, frameMat);
      duct.rotation.x = Math.PI * 0.5;
      duct.position.set(ox, oy, oz);
      group.add(duct);
    }
  } else {
    // Open carbon X-arms for Toothpick & 5-Inch
    const armLen = armDist * 2.82;
    const armW = droneId === 'fiveinch' ? 0.014 : 0.009;
    const armGeo = new THREE.BoxGeometry(armLen, 0.006, armW);
    const armA = new THREE.Mesh(armGeo, frameMat);
    armA.rotation.y = Math.PI * 0.25;
    const armB = new THREE.Mesh(armGeo, frameMat);
    armB.rotation.y = -Math.PI * 0.25;
    group.add(armA, armB);
  }

  for (let i = 0; i < offsets.length; i += 1) {
    const [ox, oy, oz] = offsets[i];
    const prop = new THREE.Group();
    prop.position.set(ox, oy + 0.006, oz);
    const bladeA = new THREE.Mesh(propGeo, propMat);
    const bladeB = new THREE.Mesh(propGeo, propMat);
    bladeB.rotation.y = Math.PI * 0.5;
    prop.add(bladeA, bladeB);
    group.add(prop);
    props.push(prop);
  }

  group.scale.setScalar(scale);
  return { group, props, tailLedMat };
}

export class WorldManager {
  constructor(scene) {
    this.scene = scene;
    this.mapGroup = null;
    this.droneRoot = new THREE.Group();
    this.ghostRoot = new THREE.Group();
    this.scene.add(this.droneRoot);
    this.scene.add(this.ghostRoot);

    this.sharedGlowTex = createRadialGlowTexture('#ffffff', 128);
    this.colliders = [];
    this.gates = [];
    this.dustPoints = null;
    this.drone = null;
    this.ghost = null;
    this.ghostHalo = null;
    this.currentMapDef = null;
    this.currentDroneId = null;

    this.setDroneClass('whoop');
  }

  setDroneClass(droneId) {
    if (this.currentDroneId === droneId && this.drone) return;
    this.currentDroneId = droneId;

    if (this.drone) {
      this.droneRoot.remove(this.drone.group);
      disposeObjectTree(this.drone.group);
    }
    if (this.ghost) {
      this.ghostRoot.remove(this.ghost.group);
      disposeObjectTree(this.ghost.group);
    }

    this.drone = buildDroneMesh(droneId, false);
    this.droneRoot.add(this.drone.group);

    this.ghost = buildDroneMesh(droneId, true);
    const haloMat = new THREE.SpriteMaterial({
      map: this.sharedGlowTex,
      color: 0x5ef2ff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ghostHalo = new THREE.Sprite(haloMat);
    this.ghostHalo.scale.set(0.32, 0.32, 1);
    this.ghost.group.add(this.ghostHalo);
    this.ghost.group.visible = false;
    this.ghostRoot.add(this.ghost.group);
  }

  loadMap(mapDef) {
    if (this.mapGroup) {
      this.scene.remove(this.mapGroup);
      disposeObjectTree(this.mapGroup);
      this.mapGroup = null;
    }

    this.currentMapDef = mapDef;
    this.colliders = [];
    this.gates = [];
    this.dustPoints = null;

    const root = new THREE.Group();
    this.mapGroup = root;
    this.scene.add(root);

    const atm = mapDef.atmosphere;
    this.scene.background = new THREE.Color(atm.bg);
    this.scene.fog = new THREE.Fog(atm.fogColor, atm.fogNear, atm.fogFar);

    // Lighting (1 hemi + subtle ambient lift + 1 key dir shadow light = low cost)
    const hemi = new THREE.HemisphereLight(atm.hemiSky, atm.hemiGround, atm.hemiIntensity);
    root.add(hemi);
    root.add(new THREE.AmbientLight(0xd8e4f8, 0.24));

    const b = mapDef.bounds;
    const width = b.maxX - b.minX;
    const depth = b.maxZ - b.minZ;
    const height = b.maxY - b.minY;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;

    const dirLight = new THREE.DirectionalLight(atm.dirColor, atm.dirIntensity);
    dirLight.position.set(...atm.dirPos);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    const shadowHalf = Math.max(width, depth) * 0.55;
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = Math.max(width, depth) * 2.2;
    dirLight.shadow.camera.left = -shadowHalf;
    dirLight.shadow.camera.right = shadowHalf;
    dirLight.shadow.camera.top = shadowHalf;
    dirLight.shadow.camera.bottom = -shadowHalf;
    dirLight.shadow.bias = -0.0007;
    root.add(dirLight);

    // 1. Floor
    this._buildFloor(root, mapDef, width, depth, cx, cz);

    // 2. Shell walls & ceiling (where applicable)
    this._buildShell(root, mapDef, width, depth, height, cx, cz);

    // 3. Merge static solids by palette group -> minimal draw calls!
    const groupedGeos = new Map();
    for (const solid of mapDef.solids) {
      const [scx, scy, scz] = solid.center;
      const [sx, sy, sz] = solid.size;
      const geo = makeBoxGeo(sx, sy, sz, scx, scy, scz);
      if (!groupedGeos.has(solid.group)) groupedGeos.set(solid.group, []);
      groupedGeos.get(solid.group).push(geo);

      this.colliders.push({
        id: solid.id,
        minX: scx - sx * 0.5,
        maxX: scx + sx * 0.5,
        minY: scy - sy * 0.5,
        maxY: scy + sy * 0.5,
        minZ: scz - sz * 0.5,
        maxZ: scz + sz * 0.5,
      });
    }

    for (const [groupKey, geos] of groupedGeos.entries()) {
      const merged = mergeBufferGeometries(geos);
      for (const g of geos) if (g !== merged) g.dispose();
      if (!merged) continue;
      const pal = mapDef.palette[groupKey] || { color: 0x333c4c, roughness: 0.8 };
      const mat = new THREE.MeshStandardMaterial({
        color: pal.color,
        roughness: pal.roughness ?? 0.8,
        metalness: pal.metalness ?? 0.1,
        emissive: pal.emissive ?? 0x000000,
        emissiveIntensity: pal.emissiveIntensity ?? 0,
      });
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = !pal.emissive;
      mesh.receiveShadow = true;
      root.add(mesh);
    }

    // 4. Optional safety netting (Gym Whoop Nationals)
    if (mapDef.nets) {
      const netTex = createNettingTexture(14, 2);
      const netMat = new THREE.MeshBasicMaterial({
        map: netTex,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      for (const n of mapDef.nets) {
        const netMesh = new THREE.Mesh(new THREE.PlaneGeometry(n.size[0], n.size[1]), netMat);
        netMesh.position.set(...n.pos);
        netMesh.rotation.y = n.rotY || 0;
        root.add(netMesh);
      }
    }

    // 5. Optional dusty light shafts (Abandoned Factory)
    if (mapDef.lightShafts) {
      const shaftMat = new THREE.MeshBasicMaterial({
        color: 0xffd38c,
        transparent: true,
        opacity: 0.075,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      for (const s of mapDef.lightShafts) {
        const cone = new THREE.Mesh(
          new THREE.CylinderGeometry(s.radiusTop, s.radiusBot, s.height, 12, 1, true),
          shaftMat
        );
        cone.position.set(...s.pos);
        cone.rotation.z = s.rotZ || 0;
        root.add(cone);
      }
    }

    // 6. Optional distant moonlit city skyline & moon (Moonlit Rooftops)
    if (mapDef.hasSkyline) {
      this._buildCitySkyline(root);
    }

    // 7. Cheap additive sprite glows on fixtures / beacons
    if (mapDef.glowLights) {
      for (const gl of mapDef.glowLights) {
        const spMat = new THREE.SpriteMaterial({
          map: this.sharedGlowTex,
          color: gl.color,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sp = new THREE.Sprite(spMat);
        sp.position.set(...gl.pos);
        sp.scale.set(gl.scale, gl.scale, 1);
        root.add(sp);
      }
    }

    // 8. Atmospheric dust motes or night starfield (soft radial sprite map)
    if (atm.stars) {
      root.add(createStarfield(135, 450, this.sharedGlowTex));
    }
    if (atm.dustCount) {
      this.dustPoints = createDustField(b, atm.dustCount, atm.dustColor, 0.12, this.sharedGlowTex);
      root.add(this.dustPoints);
    }

    // 9. Launch pad + free-flight pad markers
    this._buildPadMarker(root, mapDef.launchPad, 0x2ee6c5);
    this._buildPadMarker(root, mapDef.freeSpawn, 0xf59e42);

    // 10. Directed emissive neon race gates + corner sprite glows + course loop line
    this._buildGates(root, mapDef);

    return {
      colliders: this.colliders,
      gates: this.gates,
    };
  }

  _buildFloor(root, mapDef, width, depth, cx, cz) {
    let floorTex;
    let roughness = 0.85;
    if (mapDef.floorStyle === 'gym') {
      floorTex = createBasketballCourtTexture();
      roughness = 0.42;
    } else if (mapDef.floorStyle === 'rooftop') {
      floorTex = createConcreteTexture({
        bg: '#1c2333',
        major: '#2f3c54',
        minor: '#232c40',
        repeatX: 16,
        repeatY: 14,
      });
      roughness = 0.9;
    } else if (mapDef.floorStyle === 'factory') {
      floorTex = createConcreteTexture({
        bg: '#2c292b',
        major: '#473e36',
        minor: '#363130',
        stripe: 'rgba(255, 176, 64, 0.22)',
        repeatX: 16,
        repeatY: 12,
      });
      roughness = 0.85;
    } else {
      // Neon Bando concrete floor with subtle cyan lane accent
      floorTex = createConcreteTexture({
        bg: '#181e2d',
        major: '#2f3d57',
        minor: '#20283b',
        stripe: 'rgba(46, 230, 197, 0.18)',
        repeatX: 14,
        repeatY: 10,
      });
      roughness = 0.8;
    }

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness, metalness: 0.06 })
    );
    floor.rotation.x = -Math.PI * 0.5;
    floor.position.set(cx, 0, cz);
    floor.receiveShadow = true;
    root.add(floor);
  }

  _buildShell(root, mapDef, width, depth, height, cx, cz) {
    if (mapDef.wallStyle === 'none') return;

    const isFactory = mapDef.wallStyle === 'factory';
    const b = mapDef.bounds;
    const shellW = isFactory ? mapDef.indoorBounds.maxX - mapDef.indoorBounds.minX : width;
    const shellH = isFactory ? mapDef.indoorBounds.height : height;
    const shellCx = isFactory ? (mapDef.indoorBounds.minX + mapDef.indoorBounds.maxX) * 0.5 : cx;

    let wallTexLong;
    let wallTexShort;
    if (mapDef.wallStyle === 'gym') {
      wallTexLong = createConcreteTexture({
        bg: '#242b38',
        major: '#374256',
        minor: '#2c3445',
        stripe: 'rgba(46, 230, 197, 0.28)',
        repeatX: 12,
        repeatY: 4,
      });
      wallTexShort = createConcreteTexture({
        bg: '#242b38',
        major: '#374256',
        minor: '#2c3445',
        stripe: 'rgba(245, 197, 66, 0.28)',
        repeatX: 8,
        repeatY: 4,
      });
    } else if (isFactory) {
      wallTexLong = createCorrugatedTexture({
        base: '#202126',
        ridge: '#2c2b30',
        rust: 'rgba(110, 56, 30, 0.35)',
        repeatX: 14,
        repeatY: 3,
      });
      wallTexShort = createCorrugatedTexture({
        base: '#202126',
        ridge: '#2c2b30',
        rust: 'rgba(110, 56, 30, 0.35)',
        repeatX: 12,
        repeatY: 3,
      });
    } else {
      wallTexLong = createCorrugatedTexture({
        base: '#121622',
        ridge: '#1c2335',
        repeatX: 14,
        repeatY: 3,
      });
      wallTexShort = createCorrugatedTexture({
        base: '#121622',
        ridge: '#1c2335',
        repeatX: 10,
        repeatY: 3,
      });
    }

    const matLong = new THREE.MeshStandardMaterial({ map: wallTexLong, roughness: 0.88 });
    const matShort = new THREE.MeshStandardMaterial({ map: wallTexShort, roughness: 0.88 });

    const north = new THREE.Mesh(new THREE.PlaneGeometry(shellW, shellH), matLong);
    north.position.set(shellCx, shellH * 0.5, b.minZ);
    north.receiveShadow = true;
    root.add(north);

    const south = new THREE.Mesh(new THREE.PlaneGeometry(shellW, shellH), matLong);
    south.position.set(shellCx, shellH * 0.5, b.maxZ);
    south.rotation.y = Math.PI;
    south.receiveShadow = true;
    root.add(south);

    const west = new THREE.Mesh(new THREE.PlaneGeometry(depth, shellH), matShort);
    west.position.set(b.minX, shellH * 0.5, cz);
    west.rotation.y = Math.PI * 0.5;
    west.receiveShadow = true;
    root.add(west);

    if (!isFactory) {
      const east = new THREE.Mesh(new THREE.PlaneGeometry(depth, shellH), matShort);
      east.position.set(b.maxX, shellH * 0.5, cz);
      east.rotation.y = -Math.PI * 0.5;
      east.receiveShadow = true;
      root.add(east);
    }

    if (!mapDef.openCeiling) {
      const ceil = new THREE.Mesh(
        new THREE.PlaneGeometry(width, depth),
        new THREE.MeshStandardMaterial({ color: 0x0e121b, roughness: 0.94, side: THREE.FrontSide })
      );
      ceil.rotation.x = Math.PI * 0.5;
      ceil.position.set(cx, height, cz);
      root.add(ceil);
    }
  }

  _buildCitySkyline(root) {
    // Distant silhouetted skyscrapers outside flight bounds (merged into 1 draw call!)
    const winTex = createCityWindowTexture();
    const towerGeos = [];
    let seed = 404;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const ringCount = 34;
    for (let i = 0; i < ringCount; i += 1) {
      const angle = (i / ringCount) * Math.PI * 2 + (rand() - 0.5) * 0.08;
      const dist = 54 + rand() * 32;
      const bx = Math.cos(angle) * dist;
      const bz = Math.sin(angle) * dist;
      const bw = 6 + rand() * 9;
      const bd = 6 + rand() * 9;
      const bh = 26 + rand() * 52;
      towerGeos.push(makeBoxGeo(bw, bh, bd, bx, bh * 0.5 - 22, bz));
    }

    const merged = mergeBufferGeometries(towerGeos);
    for (const g of towerGeos) if (g !== merged) g.dispose();
    const mat = new THREE.MeshBasicMaterial({ map: winTex, color: 0xb0c8f0 });
    root.add(new THREE.Mesh(merged, mat));

    // Glowing moon in the upper northwest sky
    const moon = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.sharedGlowTex,
        color: 0xdbeaff,
        transparent: true,
        opacity: 0.95,
        fog: false,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    moon.position.set(-68, 56, -72);
    moon.scale.set(22, 22, 1);
    root.add(moon);
  }

  _buildPadMarker(root, pad, colorHex) {
    const padGroup = new THREE.Group();
    padGroup.position.set(pad.x, (pad.y || 0) + 0.008, pad.z);
    padGroup.rotation.y = pad.yaw || 0;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.42, 28),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI * 0.5;

    const center = new THREE.Mesh(
      new THREE.CircleGeometry(0.32, 28),
      new THREE.MeshBasicMaterial({ color: 0x111924, side: THREE.DoubleSide })
    );
    center.rotation.x = -Math.PI * 0.5;

    const arrow = new THREE.Mesh(
      new THREE.CircleGeometry(0.11, 3),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      })
    );
    arrow.rotation.x = -Math.PI * 0.5;
    arrow.rotation.z = Math.PI * 0.5;
    arrow.position.set(0, 0.004, -0.22);

    padGroup.add(center, ring, arrow);
    root.add(padGroup);
  }

  _buildGates(root, mapDef) {
    const spec = mapDef.gateSpec;
    const halfW = spec.innerWidth * 0.5;
    const halfH = spec.innerHeight * 0.5;
    const thick = spec.frameThickness;
    const depth = spec.frameDepth;
    const worldUp = new THREE.Vector3(0, 1, 0);
    const pathPts = [];

    // Shared merged geometries across all gates in the map (cuts ~7 draw calls per gate!)
    const horizW = spec.innerWidth + thick * 2;
    const frameParts = [
      makeBoxGeo(horizW, thick, depth, 0, halfH + thick * 0.5, 0),
      makeBoxGeo(horizW, thick, depth, 0, -(halfH + thick * 0.5), 0),
      makeBoxGeo(thick, spec.innerHeight, depth, -(halfW + thick * 0.5), 0, 0),
      makeBoxGeo(thick, spec.innerHeight, depth, halfW + thick * 0.5, 0, 0),
    ];
    const mergedFrameGeo = mergeBufferGeometries(frameParts);
    frameParts.forEach((g) => g.dispose());

    const stripParts = [
      makeBoxGeo(spec.innerWidth, 0.032, depth + 0.02, 0, halfH, 0),
      makeBoxGeo(spec.innerWidth, 0.032, depth + 0.02, 0, -halfH, 0),
      makeBoxGeo(0.032, spec.innerHeight, depth + 0.02, -halfW, 0, 0),
      makeBoxGeo(0.032, spec.innerHeight, depth + 0.02, halfW, 0, 0),
    ];
    const mergedStripGeo = mergeBufferGeometries(stripParts);
    stripParts.forEach((g) => g.dispose());

    const plaqueGeo = new THREE.PlaneGeometry(0.42, 0.42);
    const chevronGeo = new THREE.ConeGeometry(0.12, 0.26, 4);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x242c3b, roughness: 0.85 });

    for (let i = 0; i < mapDef.gates.length; i += 1) {
      const def = mapDef.gates[i];
      const baseColor = mapDef.gateColors[i % mapDef.gateColors.length];
      const baseCss = `#${baseColor.toString(16).padStart(6, '0')}`;

      const center = new THREE.Vector3(...def.pos);
      const normal = new THREE.Vector3(...def.normal).normalize();
      const right = new THREE.Vector3().crossVectors(normal, worldUp);
      if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
      right.normalize();
      const up = new THREE.Vector3().crossVectors(right, normal).normalize();

      const gateGroup = new THREE.Group();
      gateGroup.position.copy(center);
      const basis = new THREE.Matrix4().makeBasis(right, up, normal.clone().negate());
      gateGroup.quaternion.setFromRotationMatrix(basis);

      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x222a38,
        emissive: baseColor,
        emissiveIntensity: 0.45,
        roughness: 0.35,
        metalness: 0.2,
      });
      const ledMat = new THREE.MeshBasicMaterial({ color: baseColor });
      const chevronMat = new THREE.MeshBasicMaterial({
        color: baseColor,
        transparent: true,
        opacity: 0.3,
      });

      const frameMesh = new THREE.Mesh(mergedFrameGeo, frameMat);
      const stripMesh = new THREE.Mesh(mergedStripGeo, ledMat);

      // Cheap additive sprite glow on top two gate corners (reads as neon without bloom pass)
      const glowMat = new THREE.SpriteMaterial({
        map: this.sharedGlowTex,
        color: baseColor,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const cornerGlowL = new THREE.Sprite(glowMat);
      cornerGlowL.position.set(-halfW, halfH, 0);
      cornerGlowL.scale.set(0.95, 0.95, 1);
      const cornerGlowR = new THREE.Sprite(glowMat);
      cornerGlowR.position.set(halfW, halfH, 0);
      cornerGlowR.scale.set(0.95, 0.95, 1);

      const numTex = createGateNumberTexture(def.id, baseCss);
      const plaque = new THREE.Mesh(
        plaqueGeo,
        new THREE.MeshBasicMaterial({ map: numTex, transparent: true, side: THREE.DoubleSide })
      );
      plaque.position.set(0, halfH + thick + 0.26, 0);

      const chevron = new THREE.Mesh(chevronGeo, chevronMat);
      chevron.rotation.x = -Math.PI * 0.5;
      chevron.position.set(0, halfH + thick + 0.62, -0.06);

      gateGroup.add(frameMesh, stripMesh, cornerGlowL, cornerGlowR, plaque, chevron);

      // Slim support legs merged into 1 draw call for grounded gates
      const botY = center.y - halfH - thick;
      if (botY > 0.05 && botY < 3.4) {
        const legParts = [
          makeBoxGeo(0.06, botY, 0.06, -(halfW + thick * 0.5), -(halfH + thick + botY * 0.5), 0),
          makeBoxGeo(0.06, botY, 0.06, halfW + thick * 0.5, -(halfH + thick + botY * 0.5), 0),
        ];
        const legsGeo = mergeBufferGeometries(legParts);
        legParts.forEach((g) => g.dispose());
        gateGroup.add(new THREE.Mesh(legsGeo, legMat));
      }

      root.add(gateGroup);

      // Compact AABB colliders for the left and right gate posts
      const postHalf = thick * 0.52;
      const postMinY = center.y - halfH - thick;
      const postMaxY = center.y + halfH + thick;
      for (const side of [-1, 1]) {
        const postCenter = center.clone().addScaledVector(right, side * (halfW + thick * 0.5));
        this.colliders.push({
          id: `gate-${def.id}-post-${side < 0 ? 'l' : 'r'}`,
          minX: postCenter.x - postHalf,
          maxX: postCenter.x + postHalf,
          minY: postMinY,
          maxY: postMaxY,
          minZ: postCenter.z - postHalf,
          maxZ: postCenter.z + postHalf,
        });
      }

      pathPts.push(new THREE.Vector3(center.x, Math.max(0.04, center.y - halfH - 0.1), center.z));

      this.gates.push({
        id: def.id,
        center,
        normal,
        right,
        up,
        baseColor,
        halfWidth: halfW + 0.1,
        halfHeight: halfH + 0.1,
        frameMat,
        ledMat,
        chevronMat,
        glowMat,
        group: gateGroup,
      });
    }

    // Subtle 3D dashed race-line connecting gates in order
    if (pathPts.length > 1) {
      const loopPts = [...pathPts, pathPts[0]];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
      const lineMat = new THREE.LineDashedMaterial({
        color: 0x2ee6c5,
        dashSize: 0.45,
        gapSize: 0.4,
        transparent: true,
        opacity: 0.22,
      });
      const pathLine = new THREE.Line(lineGeo, lineMat);
      pathLine.computeLineDistances();
      root.add(pathLine);
    }
  }

  updateAtmosphere(dt) {
    if (this.dustPoints) {
      this.dustPoints.rotation.y += dt * 0.015;
    }
  }
}
