// Dynamic WorldManager for Whoop Sim v4:
// Builds and cleanly disposes all 8 procedural maps, supports alternate outdoor
// weather (snow / storm + lightning), merges static solids by material,
// renders all gates via InstancedMesh + single 5x5 plaque atlas + merged legs
// inside a hot-swappable courseGroup for the Track Editor, animates weather &
// movers, drives gate proximity glow, pooled pass rings, and pooled crash debris.

import * as THREE from 'three';
import { getDroneClass } from './config.js';
import {
  createArcticOceanTexture,
  createBasketballCourtTexture,
  createCarrierDeckTexture,
  createCityWindowTexture,
  createConcreteTexture,
  createCorrugatedTexture,
  createDesertAirfieldRoughnessMap,
  createDesertAirfieldTexture,
  createDustField,
  createGateAtlasTexture,
  createGodRayTexture,
  createMistField,
  createNeonSignTexture,
  createNettingTexture,
  createPbrCompanionsFromTexture,
  createProceduralEnvironment,
  createQuarryWaterTexture,
  createRadialGlowTexture,
  createRainField,
  createSandstoneFloorTexture,
  createSkyDome,
  createSnowField,
  createSolidPbrSet,
  createStarfield,
  createSubwayFloorTexture,
  createSubwayWallTexture,
  createWaterNormalMap,
  createWetAsphaltPbr,
  createWindStreakField,
  makeBoxGeo,
  makeCylinderGeo,
  makeSculptedPeakGeo,
  mergeBufferGeometries,
} from './geo.js';

export function disposeObjectTree(root, sharedSet) {
  if (!root) return;
  const seenMats = new Set();
  const seenGeos = new Set();
  const seenTex = new Set();

  root.traverse((obj) => {
    if (obj.shadow && typeof obj.shadow.dispose === 'function') {
      obj.shadow.dispose();
    }
    if (obj.isInstancedMesh && typeof obj.dispose === 'function' && !sharedSet?.has(obj)) {
      obj.dispose();
    }
    if (obj.geometry && !seenGeos.has(obj.geometry) && !sharedSet?.has(obj.geometry)) {
      seenGeos.add(obj.geometry);
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (seenMats.has(m) || sharedSet?.has(m)) continue;
        seenMats.add(m);
        for (const key of ['map', 'alphaMap', 'emissiveMap', 'roughnessMap', 'normalMap']) {
          if (m[key] && !seenTex.has(m[key]) && !sharedSet?.has(m[key])) {
            seenTex.add(m[key]);
            m[key].dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

export function buildDroneMesh(droneId, ghostTint = null, customAccentHex = null) {
  const isGhost = ghostTint !== null;
  const cls = getDroneClass(droneId);
  const group = new THREE.Group();
  const scale = cls.visual.scale;
  const accentHex = customAccentHex !== null ? customAccentHex : cls.visual.accent;

  const gBase = ghostTint === 'friend' ? 0xff70c8 : 0x7df9ff;
  const gCanopy = ghostTint === 'friend' ? 0xffb8e6 : 0xbefcff;

  const frameMat = isGhost
    ? new THREE.MeshBasicMaterial({
        color: gBase,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    : new THREE.MeshStandardMaterial({
        color: droneId === 'gunship' ? 0x3e4a35 : 0x1a202c,
        roughness: droneId === 'gunship' ? 0.48 : 0.34,
        metalness: droneId === 'gunship' ? 0.38 : 0.52,
        envMapIntensity: 1.25,
      });

  const canopyMat = isGhost
    ? new THREE.MeshBasicMaterial({
        color: gCanopy,
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
      })
    : new THREE.MeshStandardMaterial({
        color: accentHex,
        roughness: 0.22,
        metalness: 0.3,
        emissive: accentHex,
        emissiveIntensity: 0.52,
        envMapIntensity: 1.35,
      });

  const lensMat = isGhost
    ? canopyMat
    : new THREE.MeshStandardMaterial({
        color: 0x080a0e,
        roughness: 0.08,
        metalness: 0.92,
        envMapIntensity: 1.6,
      });

  const propMat = new THREE.MeshBasicMaterial({
    color: isGhost ? gCanopy : 0x9bb2cc,
    transparent: true,
    opacity: isGhost ? 0.36 : 0.62,
    side: THREE.DoubleSide,
    depthWrite: !isGhost,
  });

  const tailLedMat = new THREE.MeshBasicMaterial({
    color: isGhost ? gBase : accentHex,
    transparent: isGhost,
    opacity: isGhost ? 0.75 : 1.0,
  });

  if (droneId === 'blackhawk') {
    // Tactical stealth Black Hawk helicopter with ESSS weapon wings + spinning main & tail rotors
    const bodyMat = isGhost
      ? frameMat
      : new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.38, metalness: 0.55, envMapIntensity: 1.25 });
    const glassMat = isGhost
      ? canopyMat
      : new THREE.MeshStandardMaterial({ color: 0x0b1520, roughness: 0.08, metalness: 0.92, envMapIntensity: 1.6 });
    const gunMat = isGhost
      ? frameMat
      : new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.3, metalness: 0.78, envMapIntensity: 1.3 });
    const rotorMat = new THREE.MeshStandardMaterial({
      color: isGhost ? gBase : 0x151920,
      roughness: 0.45,
      metalness: 0.35,
      transparent: isGhost,
      opacity: isGhost ? 0.55 : 1.0,
    });

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.042, 0.125), bodyMat);
    cabin.position.set(0, 0.016, -0.008);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.032, 0.054), bodyMat);
    nose.position.set(0, 0.009, -0.088);
    nose.rotation.x = 0.22;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.024, 0.036), glassMat);
    windshield.position.set(0, 0.024, -0.072);
    windshield.rotation.x = 0.46;
    const trimBand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.008, 0.115), canopyMat);
    trimBand.position.set(0, 0.022, -0.008);
    const doghouse = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.022, 0.074), bodyMat);
    doghouse.position.set(0, 0.044, -0.006);

    // Tail boom, vertical fin, stabilator
    const tailBoom = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.145), bodyMat);
    tailBoom.position.set(0, 0.02, 0.122);
    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.052, 0.03), bodyMat);
    tailFin.position.set(0, 0.042, 0.195);
    tailFin.rotation.x = -0.25;
    const stabilator = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.006, 0.02), bodyMat);
    stabilator.position.set(0, 0.016, 0.195);

    // ESSS stub wings + twin miniguns + rocket pods + skids
    const stubWings = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.008, 0.026), bodyMat);
    stubWings.position.set(0, 0.016, -0.02);
    const barrelGeo = new THREE.CylinderGeometry(0.0036, 0.004, 0.076, 8);
    const podGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.054, 10);
    for (const side of [-1, 1]) {
      const gun = new THREE.Mesh(barrelGeo, gunMat);
      gun.rotation.x = Math.PI * 0.5 + (cls.camera.fpvUptiltDeg * Math.PI) / 180;
      gun.position.set(side * 0.068, 0.006, -0.052);
      const pod = new THREE.Mesh(podGeo, gunMat);
      pod.rotation.x = Math.PI * 0.5;
      pod.position.set(side * 0.048, 0.006, -0.02);
      const wheel = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.014, 0.022), gunMat);
      wheel.position.set(side * 0.034, -0.012, -0.04);
      group.add(gun, pod, wheel);
    }

    const tailLed = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.01, 0.01), tailLedMat);
    tailLed.position.set(0, 0.068, 0.202);
    group.add(cabin, nose, windshield, trimBand, doghouse, tailBoom, tailFin, stabilator, stubWings, tailLed);

    const props = [];
    const mainRotor = new THREE.Group();
    mainRotor.position.set(0, 0.062, -0.006);
    mainRotor.userData.spinAxis = 'y';
    const bladeGeo = new THREE.BoxGeometry(0.24, 0.0024, 0.016);
    const bladeA = new THREE.Mesh(bladeGeo, rotorMat);
    const bladeB = new THREE.Mesh(bladeGeo, rotorMat);
    bladeB.rotation.y = Math.PI * 0.5;
    mainRotor.add(bladeA, bladeB);
    group.add(mainRotor);
    props.push(mainRotor);

    const tailRotor = new THREE.Group();
    tailRotor.position.set(-0.014, 0.052, 0.202);
    tailRotor.userData.spinAxis = 'x';
    const tBladeGeo = new THREE.BoxGeometry(0.003, 0.054, 0.008);
    const tA = new THREE.Mesh(tBladeGeo, rotorMat);
    const tB = new THREE.Mesh(tBladeGeo, rotorMat);
    tB.rotation.x = Math.PI * 0.5;
    tailRotor.add(tA, tB);
    group.add(tailRotor);
    props.push(tailRotor);

    group.scale.setScalar(scale);
    return { group, props, tailLedMat, afterburner: null };
  }

  if (droneId === 'fighterjet') {
    // Swept delta-wing tactical fighter jet with twin canted tails & afterburner cone
    const jetMat = isGhost
      ? frameMat
      : new THREE.MeshStandardMaterial({ color: 0x4b5664, roughness: 0.32, metalness: 0.62, envMapIntensity: 1.3 });
    const darkMat = isGhost
      ? frameMat
      : new THREE.MeshStandardMaterial({ color: 0x1d232b, roughness: 0.28, metalness: 0.78, envMapIntensity: 1.35 });
    const glassMat = isGhost
      ? canopyMat
      : new THREE.MeshStandardMaterial({ color: 0x0e1d2c, roughness: 0.08, metalness: 0.94, envMapIntensity: 1.65 });

    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.024, 0.22), jetMat);
    fuselage.position.set(0, 0.01, 0);
    const radome = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.078, 8), darkMat);
    radome.rotation.x = -Math.PI * 0.5;
    radome.position.set(0, 0.01, -0.148);
    const bubble = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.02, 0.074), glassMat);
    bubble.position.set(0, 0.028, -0.058);
    const intakeL = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.02, 0.088), darkMat);
    intakeL.position.set(-0.028, 0.008, -0.015);
    const intakeR = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.02, 0.088), darkMat);
    intakeR.position.set(0.028, 0.008, -0.015);

    // Swept delta wings + pilot-color wingtip stripes + vulcan cannon pods
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.005, 0.078), jetMat);
      wing.position.set(side * 0.072, 0.01, 0.018);
      wing.rotation.y = side * 0.42;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.007, 0.058), canopyMat);
      tip.position.set(side * 0.122, 0.011, 0.036);
      tip.rotation.y = side * 0.42;
      const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.044, 0.042), jetMat);
      vFin.position.set(side * 0.028, 0.034, 0.088);
      vFin.rotation.z = -side * 0.28;
      const elev = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.004, 0.032), jetMat);
      elev.position.set(side * 0.042, 0.01, 0.104);
      elev.rotation.y = side * 0.3;
      group.add(wing, tip, vFin, elev);
    }

    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.024, 10), darkMat);
    nozzle.rotation.x = Math.PI * 0.5;
    nozzle.position.set(0, 0.01, 0.118);

    const abMat = new THREE.MeshBasicMaterial({
      color: isGhost ? gCanopy : 0xff9b38,
      transparent: true,
      opacity: isGhost ? 0.35 : 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const afterburner = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.085, 10), abMat);
    afterburner.rotation.x = Math.PI * 0.5;
    afterburner.position.set(0, 0.01, 0.168);

    const tailLed = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.006, 0.008), tailLedMat);
    tailLed.position.set(0, 0.024, 0.112);

    group.add(fuselage, radome, bubble, intakeL, intakeR, nozzle, afterburner, tailLed);
    group.scale.setScalar(scale);
    return { group, props: [], tailLedMat, afterburner };
  }

  if (droneId === 'warthog') {
    // A-10 Warthog: twin-tail straight-wing close air support + chin GAU-8 rotary cannon + high twin turbofans
    const hogMat = isGhost
      ? frameMat
      : new THREE.MeshStandardMaterial({ color: 0x5c646d, roughness: 0.46, metalness: 0.44, envMapIntensity: 1.25 });
    const darkMat = isGhost
      ? frameMat
      : new THREE.MeshStandardMaterial({ color: 0x1b2128, roughness: 0.3, metalness: 0.78, envMapIntensity: 1.3 });
    const glassMat = isGhost
      ? canopyMat
      : new THREE.MeshStandardMaterial({ color: 0x10202e, roughness: 0.08, metalness: 0.94, envMapIntensity: 1.6 });

    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.028, 0.215), hogMat);
    fuselage.position.set(0, 0.012, 0);
    const noseCap = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.044, 8), hogMat);
    noseCap.rotation.x = Math.PI * 0.5;
    noseCap.position.set(0, 0.012, -0.125);
    const canopyBox = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 0.068), glassMat);
    canopyBox.position.set(0, 0.032, -0.062);

    // Chin GAU-8 30mm rotary cannon assembly
    const gunHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.072, 8), darkMat);
    gunHousing.rotation.x = Math.PI * 0.5;
    gunHousing.position.set(0, -0.004, -0.124);

    // Wide straight unswept wings + rocket pods + twin high turbofans + H-tail
    const mainWing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.006, 0.056), hogMat);
    mainWing.position.set(0, 0.008, -0.005);
    const hTail = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.005, 0.028), hogMat);
    hTail.position.set(0, 0.018, 0.104);
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.048, 8), darkMat);
      pod.rotation.x = Math.PI * 0.5;
      pod.position.set(side * 0.088, -0.002, -0.01);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.007, 0.052), canopyMat);
      stripe.position.set(side * 0.126, 0.009, -0.005);
      const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.068, 10), hogMat);
      nacelle.rotation.x = Math.PI * 0.5;
      nacelle.position.set(side * 0.028, 0.032, 0.052);
      const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.042, 0.032), hogMat);
      vTail.position.set(side * 0.054, 0.032, 0.104);
      group.add(pod, stripe, nacelle, vTail);
    }

    const abMat = new THREE.MeshBasicMaterial({
      color: isGhost ? gCanopy : 0xffaa3b,
      transparent: true,
      opacity: isGhost ? 0.35 : 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const afterburner = new THREE.Group();
    afterburner.position.set(0, 0.032, 0.108);
    for (const side of [-1, 1]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.062, 8), abMat);
      cone.rotation.x = Math.PI * 0.5;
      cone.position.set(side * 0.028, 0, 0);
      afterburner.add(cone);
    }
    const tailLed = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.006, 0.008), tailLedMat);
    tailLed.position.set(0, 0.022, 0.114);

    group.add(fuselage, noseCap, canopyBox, gunHousing, mainWing, hTail, afterburner, tailLed);
    group.scale.setScalar(scale);
    return { group, props: [], tailLedMat, afterburner };
  }

  if (droneId === 'vtol') {
    // F-35B STOVL Jump Jet with vectored rear nozzle that tilts between Hover and Jet flight
    const stealthMat = isGhost
      ? frameMat
      : new THREE.MeshStandardMaterial({ color: 0x3b4552, roughness: 0.28, metalness: 0.68, envMapIntensity: 1.3 });
    const darkMat = isGhost
      ? frameMat
      : new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.26, metalness: 0.8, envMapIntensity: 1.35 });
    const glassMat = isGhost
      ? canopyMat
      : new THREE.MeshStandardMaterial({ color: 0x0f2538, roughness: 0.07, metalness: 0.94, envMapIntensity: 1.65 });

    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.024, 0.195), stealthMat);
    fuselage.position.set(0, 0.01, 0);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.074, 8), darkMat);
    nose.rotation.x = -Math.PI * 0.5;
    nose.position.set(0, 0.01, -0.132);
    const canopyBox = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.018, 0.068), glassMat);
    canopyBox.position.set(0, 0.026, -0.054);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.005, 0.074), stealthMat);
      wing.position.set(side * 0.066, 0.01, 0.014);
      wing.rotation.y = side * 0.34;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.007, 0.052), canopyMat);
      tip.position.set(side * 0.112, 0.011, 0.032);
      tip.rotation.y = side * 0.34;
      const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.042, 0.042), stealthMat);
      vFin.position.set(side * 0.028, 0.032, 0.082);
      vFin.rotation.z = -side * 0.3;
      const elev = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.004, 0.032), stealthMat);
      elev.position.set(side * 0.042, 0.01, 0.095);
      group.add(wing, tip, vFin, elev);
    }

    // Articulated STOVL rear nozzle + exhaust flame
    const vtolNozzle = new THREE.Group();
    vtolNozzle.position.set(0, 0.008, 0.098);
    const nozzleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.032, 10), darkMat);
    nozzleCollar.rotation.x = Math.PI * 0.5;
    nozzleCollar.position.set(0, 0, 0.016);
    const abMat = new THREE.MeshBasicMaterial({
      color: isGhost ? gCanopy : 0x38bdf8,
      transparent: true,
      opacity: isGhost ? 0.35 : 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const afterburner = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.08, 10), abMat);
    afterburner.rotation.x = Math.PI * 0.5;
    afterburner.position.set(0, 0, 0.068);
    vtolNozzle.add(nozzleCollar, afterburner);

    const tailLed = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.006, 0.008), tailLedMat);
    tailLed.position.set(0, 0.024, 0.096);

    group.add(fuselage, nose, canopyBox, vtolNozzle, tailLed);
    group.scale.setScalar(scale);
    return { group, props: [], tailLedMat, afterburner, vtolNozzle };
  }

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.012, 0.056), frameMat);
  group.add(deck);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.044), canopyMat);
  canopy.position.set(0, 0.016, -0.004);
  group.add(canopy);

  if (droneId === 'fiveinch' || droneId === 'seveninch') {
    const camBox = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.026, 0.024), frameMat);
    camBox.position.set(0, 0.034, -0.014);
    camBox.rotation.x = 0.45;
    group.add(camBox);
  }
  if (droneId === 'seveninch') {
    // Rear GPS fin + long-range VTX mast
    const gpsMast = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.028, 0.014), frameMat);
    gpsMast.position.set(0, 0.022, 0.044);
    const gpsCap = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.008, 0.022), canopyMat);
    gpsCap.position.set(0, 0.038, 0.044);
    group.add(gpsMast, gpsCap);
  }
  if (droneId === 'cinelifter') {
    // Heavy cinema camera box + matte hood + top LiPo pack
    const cineBody = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.042, 0.048), frameMat);
    cineBody.position.set(0, 0.038, -0.022);
    const matteHood = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.03, 0.016), canopyMat);
    matteHood.position.set(0, 0.04, -0.052);
    const lipoBrick = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.022, 0.054), frameMat);
    lipoBrick.position.set(0, 0.026, 0.028);
    group.add(cineBody, matteHood, lipoBrick);
  }
  if (droneId === 'gunship') {
    // Heavy armored WW2 warbird hull + twin nose-mounted perforated-shroud machine guns
    const gunmetalMat = isGhost
      ? frameMat
      : new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: 0.36, metalness: 0.68 });
    const drumMat = isGhost
      ? frameMat
      : new THREE.MeshStandardMaterial({ color: 0x4b5320, roughness: 0.58, metalness: 0.22 });
    const brassMat = isGhost
      ? canopyMat
      : new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.35, metalness: 0.72 });

    const hullBody = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.028, 0.11), frameMat);
    hullBody.position.set(0, 0.014, 0);
    const armorCowling = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.02, 0.074), canopyMat);
    armorCowling.position.set(0, 0.03, -0.008);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.006, 0.042), frameMat);
    wingL.position.set(-0.054, 0.014, -0.006);
    const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.006, 0.042), frameMat);
    wingR.position.set(0.054, 0.014, -0.006);
    const tipPodL = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.012, 0.024), tailLedMat);
    tipPodL.position.set(-0.08, 0.016, -0.006);
    const tipPodR = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.012, 0.024), tailLedMat);
    tipPodR.position.set(0.08, 0.016, -0.006);
    group.add(hullBody, armorCowling, wingL, wingR, tipPodL, tipPodR);

    const gunTiltRad = (cls.camera.fpvUptiltDeg * Math.PI) / 180;
    const barrelGeo = new THREE.CylinderGeometry(0.0042, 0.0046, 0.084, 8);
    const shroudGeo = new THREE.CylinderGeometry(0.0068, 0.0068, 0.011, 8);
    const hiderGeo = new THREE.CylinderGeometry(0.0055, 0.0038, 0.012, 8);
    const receiverGeo = new THREE.BoxGeometry(0.016, 0.018, 0.042);
    const drumGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.016, 10);
    const brassGeo = new THREE.BoxGeometry(0.006, 0.004, 0.024);

    for (const side of [-1, 1]) {
      const gunMount = new THREE.Group();
      gunMount.position.set(side * 0.036, -0.004, -0.048);
      gunMount.rotation.x = gunTiltRad;

      const receiver = new THREE.Mesh(receiverGeo, gunmetalMat);
      receiver.position.set(0, 0, 0.012);
      const barrel = new THREE.Mesh(barrelGeo, gunmetalMat);
      barrel.rotation.x = Math.PI * 0.5;
      barrel.position.set(0, 0.002, -0.044);
      const hider = new THREE.Mesh(hiderGeo, gunmetalMat);
      hider.rotation.x = Math.PI * 0.5;
      hider.position.set(0, 0.002, -0.09);

      const drum = new THREE.Mesh(drumGeo, drumMat);
      drum.rotation.z = Math.PI * 0.5;
      drum.position.set(side * 0.013, 0.001, 0.012);
      const brassBelt = new THREE.Mesh(brassGeo, brassMat);
      brassBelt.position.set(side * 0.005, 0.006, 0.012);

      gunMount.add(receiver, barrel, hider, drum, brassBelt);
      for (let r = 0; r < 3; r += 1) {
        const shroud = new THREE.Mesh(shroudGeo, gunmetalMat);
        shroud.rotation.x = Math.PI * 0.5;
        shroud.position.set(0, 0.002, -0.022 - r * 0.019);
        gunMount.add(shroud);
      }
      group.add(gunMount);
    }
  }

  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 10), lensMat);
  lens.rotation.x = Math.PI * 0.5 + (cls.camera.fpvUptiltDeg * Math.PI) / 180;
  lens.position.set(0, 0.02, -0.026);
  group.add(lens);

  const tailLed = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.007, 0.006), tailLedMat);
  tailLed.position.set(0, 0.008, 0.032);
  group.add(tailLed);

  const armDist =
    droneId === 'whoop'
      ? 0.048
      : droneId === 'seveninch'
        ? 0.074
        : droneId === 'cinelifter'
          ? 0.078
          : droneId === 'gunship'
            ? 0.088
            : 0.062;
  const offsets = [
    [-armDist, 0, -armDist],
    [armDist, 0, -armDist],
    [-armDist, 0, armDist],
    [armDist, 0, armDist],
  ];

  const props = [];
  const propLen =
    droneId === 'whoop'
      ? 0.052
      : droneId === 'seveninch'
        ? 0.092
        : droneId === 'cinelifter'
          ? 0.088
          : droneId === 'gunship'
            ? 0.105
            : 0.072;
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
    const armLen = armDist * 2.82;
    const armW =
      droneId === 'gunship'
        ? 0.022
        : droneId === 'cinelifter'
          ? 0.018
          : droneId === 'seveninch'
            ? 0.015
            : droneId === 'fiveinch'
              ? 0.014
              : 0.009;
    const armGeo = new THREE.BoxGeometry(
      armLen,
      droneId === 'gunship' || droneId === 'cinelifter' ? 0.009 : 0.006,
      armW
    );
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

    // X8 CineLifter & Gunship coaxial lower counter-rotating props
    if (droneId === 'cinelifter' || droneId === 'gunship') {
      const lowerProp = new THREE.Group();
      lowerProp.position.set(ox, oy - 0.01, oz);
      const lbA = new THREE.Mesh(propGeo, propMat);
      const lbB = new THREE.Mesh(propGeo, propMat);
      lbB.rotation.y = Math.PI * 0.5;
      lowerProp.add(lbA, lbB);
      group.add(lowerProp);
      props.push(lowerProp);
    }
  }

  group.scale.setScalar(scale);
  return { group, props, tailLedMat };
}

export class WorldManager {
  constructor(scene, renderer = null) {
    this.scene = scene;
    this.renderer = renderer;
    this.envRenderTarget = null;
    this.skyDome = null;
    this.waterNormalTex = null;
    this.mapGroup = null;
    this.droneRoot = new THREE.Group();
    this.ghostRoot = new THREE.Group();
    this.friendGhostRoot = new THREE.Group();
    this.remotePilotsRoot = new THREE.Group();
    this.scene.add(this.droneRoot);
    this.scene.add(this.ghostRoot);
    this.scene.add(this.friendGhostRoot);
    this.scene.add(this.remotePilotsRoot);

    this.sharedGlowTex = createRadialGlowTexture('#ffffff', 128);
    this.sharedGodRayTex = createGodRayTexture();
    this.sharedGateAtlas = createGateAtlasTexture();
    this.sharedResources = new Set([
      this.sharedGlowTex,
      this.sharedGodRayTex,
      this.sharedGateAtlas.texture,
    ]);

    this.colliders = [];
    this.staticColliders = [];
    this.gateColliders = [];
    this.dynamicColliders = [];
    this.gates = [];
    this.courseGroup = null;
    this.gateInstanced = null;
    this.activeHighlight = null;
    this.activeGateIdx = 0;
    this.pulseRings = [];
    this.movers = [];
    this.simTime = 0;

    this.dustPoints = null;
    this.rainLines = null;
    this.snowPoints = null;
    this.mistPoints = null;
    this.windLines = null;
    this.waterTex = null;
    this.dirLight = null;
    this.baseDirIntensity = 1.0;
    this.baseBgColor = new THREE.Color(0x090c14);
    this.lightningActive = false;
    this.lightningTimer = 4.5;
    this.lightningFlash = 0;
    this.currentWeatherMode = 'standard';
    this.currentGraphicsTier = 'fast';

    // Pre-allocated pooled 3D crash debris (1 InstancedMesh draw call, zero per-frame allocs)
    this.debrisInst = null;
    this.debrisActiveCount = 0;
    this.destructibles = [];
    this.repairPads = [];
    this.skyZoneMesh = null;
    this.debrisSlots = Array.from({ length: 36 }, () => ({
      active: false,
      px: 0,
      py: 0,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      avx: 0,
      avy: 0,
      avz: 0,
      age: 0,
      life: 0.9,
      scale: 0.08,
    }));

    this.drone = null;
    this.ghost = null;
    this.friendGhost = null;
    this.currentMapDef = null;
    this.currentDroneId = null;

    this._tmpColor = new THREE.Color();
    this._tmpColor2 = new THREE.Color();
    this._tmpMat4 = new THREE.Matrix4();
    this._tmpVec3 = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpEuler = new THREE.Euler();
    this._tmpScale = new THREE.Vector3(1, 1, 1);
    this._zeroScale = new THREE.Vector3(0, 0, 0);

    this.setDroneClass('whoop');
  }

  setDroneClass(droneId) {
    if (this.currentDroneId === droneId && this.drone) return;
    this.currentDroneId = droneId;

    if (this.drone) {
      this.droneRoot.remove(this.drone.group);
      disposeObjectTree(this.drone.group, this.sharedResources);
    }
    if (this.ghost) {
      this.ghostRoot.remove(this.ghost.group);
      disposeObjectTree(this.ghost.group, this.sharedResources);
    }
    if (this.friendGhost) {
      this.friendGhostRoot.remove(this.friendGhost.group);
      disposeObjectTree(this.friendGhost.group, this.sharedResources);
    }

    this.drone = buildDroneMesh(droneId, null);
    this.droneRoot.add(this.drone.group);

    this.ghost = buildDroneMesh(droneId, 'pb');
    const pbHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.sharedGlowTex,
        color: 0x5ef2ff,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    pbHalo.scale.set(0.34, 0.34, 1);
    this.ghost.group.add(pbHalo);
    this.ghost.group.visible = false;
    this.ghostRoot.add(this.ghost.group);

    this.friendGhost = buildDroneMesh(droneId, 'friend');
    const frHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.sharedGlowTex,
        color: 0xff5ec4,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    frHalo.scale.set(0.36, 0.36, 1);
    this.friendGhost.group.add(frHalo);
    this.friendGhost.group.visible = false;
    this.friendGhostRoot.add(this.friendGhost.group);
  }

  loadMap(mapDef, { weatherMode = 'standard', graphicsTier = 'fast', courseGates = null, courseSpawn = null } = {}) {
    if (this.mapGroup) {
      this.scene.remove(this.mapGroup);
      disposeObjectTree(this.mapGroup, this.sharedResources);
      this.mapGroup = null;
    }
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
      this.scene.environment = null;
    }
    this.skyDome = null;
    this.waterNormalTex = null;

    this.currentMapDef = mapDef;
    this.currentWeatherMode = weatherMode === 'alternate' && mapDef.altWeather ? 'alternate' : 'standard';
    this.currentGraphicsTier = graphicsTier === 'full' ? 'full' : 'fast';
    const isFast = this.currentGraphicsTier === 'fast';
    this.colliders = [];
    this.staticColliders = [];
    this.gateColliders = [];
    this.dynamicColliders = [];
    this.gates = [];
    this.courseGroup = null;
    this.gateInstanced = null;
    this.activeHighlight = null;
    this.activeGateIdx = 0;
    this.pulseRings = [];
    this.movers = [];
    this.dustPoints = null;
    this.rainLines = null;
    this.snowPoints = null;
    this.mistPoints = null;
    this.windLines = null;
    this.waterTex = null;
    this.dirLight = null;
    this.debrisInst = null;
    this.debrisActiveCount = 0;
    this.destructibles = [];
    this.repairPads = [];
    this.skyZoneMesh = null;
    for (let i = 0; i < this.debrisSlots.length; i += 1) {
      this.debrisSlots[i].active = false;
    }
    this.simTime = 0;

    const root = new THREE.Group();
    this.mapGroup = root;
    this.scene.add(root);

    const atm =
      this.currentWeatherMode === 'alternate' && mapDef.altWeather
        ? { ...mapDef.atmosphere, ...mapDef.altWeather }
        : mapDef.atmosphere;
    this.baseBgColor.setHex(atm.bg);
    this.scene.background = new THREE.Color(atm.bg);
    this.scene.fog = isFast ? null : new THREE.Fog(atm.fogColor, atm.fogNear, atm.fogFar);

    // Procedural PMREM environment map per map (0 draw calls, crisp IBL on metals/water/glass)
    if (this.renderer) {
      this.envRenderTarget = createProceduralEnvironment(
        this.renderer,
        atm,
        mapDef,
        this.currentWeatherMode
      );
      if (this.envRenderTarget) {
        this.scene.environment = this.envRenderTarget.texture;
        this.scene.environmentIntensity = mapDef.openCeiling ? 1.0 : 0.92;
      }
    }

    // Procedural atmospheric sky dome strictly on outdoor open-sky maps (0 cost on neon-bando)
    if (mapDef.openCeiling) {
      this.skyDome = createSkyDome(atm, mapDef, this.currentWeatherMode);
      root.add(this.skyDome);
    }

    // 1 hemi + subtle ambient + 1 key directional shadow light + 1 non-shadowing rim fill
    const hemi = new THREE.HemisphereLight(atm.hemiSky, atm.hemiGround, atm.hemiIntensity);
    root.add(hemi);
    root.add(new THREE.AmbientLight(0xd8e4f8, 0.14));

    const b = mapDef.bounds;
    const width = b.maxX - b.minX;
    const depth = b.maxZ - b.minZ;
    const height = b.maxY - b.minY;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;

    const dirLight = new THREE.DirectionalLight(atm.dirColor, atm.dirIntensity);
    dirLight.position.set(...atm.dirPos);
    dirLight.castShadow = !isFast;
    dirLight.shadow.mapSize.set(isFast ? 1024 : 2048, isFast ? 1024 : 2048);
    const shadowHalf = Math.max(width, depth) * 0.55;
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = Math.max(width, depth) * 2.4;
    dirLight.shadow.camera.left = -shadowHalf;
    dirLight.shadow.camera.right = shadowHalf;
    dirLight.shadow.camera.top = shadowHalf;
    dirLight.shadow.camera.bottom = -shadowHalf;
    dirLight.shadow.bias = -0.0004;
    dirLight.shadow.normalBias = 0.045;
    dirLight.shadow.radius = 2;
    root.add(dirLight);
    this.dirLight = dirLight;
    this.baseDirIntensity = atm.dirIntensity;

    const rimLight = new THREE.DirectionalLight(atm.hemiSky, atm.dirIntensity * 0.34);
    rimLight.position.set(
      -atm.dirPos[0] * 0.85,
      Math.max(18, atm.dirPos[1] * 0.7),
      -atm.dirPos[2] * 0.85
    );
    rimLight.castShadow = false;
    root.add(rimLight);

    this.lightningActive = !isFast && Boolean(atm.lightning);
    this.lightningTimer = 3.8;
    this.lightningFlash = 0;

    // 1. Floor & shell walls
    this._buildFloor(root, mapDef, width, depth, cx, cz);
    this._buildShell(root, mapDef, width, depth, height, cx, cz);

    // 2. Merge static solids by palette group -> minimal draw calls, world-scaled PBR textures
    const groupedGeos = new Map();
    for (const solid of mapDef.solids) {
      const [scx, scy, scz] = solid.center;
      const archInfo = this._getSolidArchetype(solid.group, mapDef);
      const tileSize = archInfo ? archInfo.tileSize : 0;
      let geo;
      if (solid.kind === 'cyl') {
        geo = makeCylinderGeo(
          solid.radiusTop,
          solid.radiusBottom,
          solid.height,
          solid.segs || 12,
          scx,
          scy,
          scz,
          0,
          0,
          0,
          tileSize
        );
      } else {
        const [sx, sy, sz] = solid.size;
        const rot = solid.rot || [0, 0, 0];
        geo = makeBoxGeo(sx, sy, sz, scx, scy, scz, rot[0] || 0, rot[1] || 0, rot[2] || 0, tileSize);
      }
      if (!groupedGeos.has(solid.group)) groupedGeos.set(solid.group, []);
      groupedGeos.get(solid.group).push(geo);

      const [sx, sy, sz] = solid.size;
      this.staticColliders.push({
        id: solid.id,
        minX: scx - sx * 0.5,
        maxX: scx + sx * 0.5,
        minY: scy - sy * 0.5,
        maxY: scy + sy * 0.5,
        minZ: scz - sz * 0.5,
        maxZ: scz + sz * 0.5,
      });
    }

    const solidPbrCache = new Map();
    for (const [groupKey, geos] of groupedGeos.entries()) {
      const merged = mergeBufferGeometries(geos);
      for (const g of geos) if (g !== merged) g.dispose();
      if (!merged) continue;
      const pal = mapDef.palette[groupKey] || { color: 0x333c4c, roughness: 0.8 };
      const archInfo = !pal.emissive ? this._getSolidArchetype(groupKey, mapDef) : null;
      let pbr = null;
      if (archInfo) {
        if (!solidPbrCache.has(archInfo.archetype)) {
          solidPbrCache.set(archInfo.archetype, createSolidPbrSet(archInfo.archetype));
        }
        pbr = solidPbrCache.get(archInfo.archetype);
      }

      const matOpts = {
        color: pal.color,
        roughness: pbr ? pbr.roughness : (pal.roughness ?? 0.8),
        metalness:
          pal.metalness !== undefined
            ? Math.max(pal.metalness, pbr ? pbr.metalness * 0.65 : 0)
            : (pbr ? pbr.metalness : 0.1),
        emissive: pal.emissive ?? 0x000000,
        emissiveIntensity: pal.emissive ? Math.max(pal.emissiveIntensity ?? 0, 1.35) : 0,
      };
      if (pbr) {
        matOpts.map = pbr.map;
        matOpts.normalMap = pbr.normalMap;
        matOpts.normalScale = new THREE.Vector2(pbr.normalScale, pbr.normalScale);
        matOpts.roughnessMap = pbr.roughnessMap;
        matOpts.envMapIntensity = pbr.envMapIntensity;
      }
      const mat = new THREE.MeshStandardMaterial(matOpts);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = !pal.emissive;
      mesh.receiveShadow = true;
      root.add(mesh);
    }

    // 3. Optional safety netting (Gym)
    if (mapDef.nets) {
      const netTex = createNettingTexture(18, 2);
      const netMat = new THREE.MeshBasicMaterial({
        map: netTex,
        transparent: true,
        opacity: 0.7,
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

    // 4. Optional soft volumetric-style god rays (vertical gradient alpha cones, merged per color)
    if (mapDef.lightShafts) {
      this._buildLightShafts(root, mapDef.lightShafts);
    }

    // 5. Optional distant city skyline, sculpted canyon/desert mesas & alpine fjord mountains
    if (mapDef.hasSkyline) {
      this._buildCitySkyline(root, mapDef.id === 'neon-downtown');
    }
    if (mapDef.hasDesertHorizon) {
      this._buildDesertHorizon(root, mapDef.bounds, 'mesa');
    } else if (mapDef.id === 'red-rock-canyon') {
      this._buildDesertHorizon(root, mapDef.bounds, 'canyon');
    }
    if (mapDef.hasArcticHorizon) {
      this._buildArcticHorizon(root, mapDef.bounds);
    }
    if (mapDef.carrierDeck) {
      const cd = mapDef.carrierDeck;
      const deckTex = createCarrierDeckTexture();
      const deckPbr = createPbrCompanionsFromTexture(deckTex, {
        normalStrength: 1.6,
        minRough: 0.42,
        maxRough: 0.86,
      });
      const deckMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(cd.width, cd.depth),
        new THREE.MeshStandardMaterial({
          map: deckTex,
          normalMap: deckPbr.normalMap,
          normalScale: new THREE.Vector2(0.55, 0.55),
          roughnessMap: deckPbr.roughnessMap,
          roughness: 1.0,
          metalness: 0.28,
          envMapIntensity: 1.15,
        })
      );
      deckMesh.rotation.x = -Math.PI * 0.5;
      deckMesh.position.set(cd.pos[0], cd.pos[1], cd.pos[2]);
      deckMesh.receiveShadow = true;
      root.add(deckMesh);
    }
    if (mapDef.destructibles && mapDef.destructibles.length > 0) {
      this._buildDestructibles(root, mapDef.destructibles);
    }
    if (mapDef.repairPads && mapDef.repairPads.length > 0) {
      this._buildRepairPads(root, mapDef.repairPads);
    }

    // 6. All fixture light glows packed into 1 vertex-colored Points draw call!
    if (mapDef.glowLights && mapDef.glowLights.length > 0) {
      this._buildGlowPoints(root, mapDef.glowLights);
    }

    // 7. Atmospheric weather layers (1 draw call each; skipped on Fast tier)
    if (!isFast && atm.stars) {
      root.add(createStarfield(165, 500, this.sharedGlowTex));
    }
    if (!isFast) {
      if (atm.dustCount) {
        this.dustPoints = createDustField(b, atm.dustCount, atm.dustColor, 0.14, this.sharedGlowTex);
        root.add(this.dustPoints);
      }
      if (atm.rain) {
        this.rainLines = createRainField(b, atm.rain.count, atm.rain.color);
        root.add(this.rainLines);
      }
      if (atm.snow) {
        this.snowPoints = createSnowField(
          b,
          atm.snow.count,
          atm.snow.color,
          atm.snow.size || 0.26,
          this.sharedGlowTex
        );
        root.add(this.snowPoints);
      }
      if (atm.mist) {
        this.mistPoints = createMistField(
          b,
          atm.mist.count,
          atm.mist.color,
          atm.mist.maxHeight,
          this.sharedGlowTex
        );
        root.add(this.mistPoints);
      }
      if (atm.windStreaks && mapDef.wind) {
        this.windLines = createWindStreakField(b, 140, mapDef.wind.base, 0x99c6ff);
        root.add(this.windLines);
      }
    }

    // 8. Moving environment pieces (fans, cranes, monorail, traffic, signs, radar, jumbotron, birds)
    if (mapDef.movers && mapDef.movers.length > 0) {
      this._buildMovers(root, mapDef.movers);
    }

    // 9. Free-flight pad marker (static per map)
    this._buildPadMarker(root, mapDef.freeSpawn, 0xf59e42);

    // 10. Pooled 3D crash debris InstancedMesh (1 draw call)
    this._buildDebrisPool(root);

    // 11. Hot-swappable Course group (launch pad + instanced race gates + plaques + legs + pulse rings)
    this.setCourseGates(courseGates || mapDef.gates, courseSpawn || mapDef.launchPad);

    return {
      colliders: this.colliders,
      dynamicColliders: this.dynamicColliders,
      gates: this.gates,
    };
  }

  _buildDebrisPool(root) {
    const geo = new THREE.BoxGeometry(0.14, 0.045, 0.09);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const inst = new THREE.InstancedMesh(geo, mat, this.debrisSlots.length);
    inst.frustumCulled = false;
    this._tmpMat4.compose(this._tmpVec3.set(0, -100, 0), this._tmpQuat.identity(), this._zeroScale);
    for (let i = 0; i < this.debrisSlots.length; i += 1) {
      inst.setMatrixAt(i, this._tmpMat4);
      this._tmpColor.setHex(0xffffff);
      inst.setColorAt(i, this._tmpColor);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
    this.debrisInst = inst;
  }

  triggerCrashDebris(pos, vel, impactStrength = 0.8, accentHex = 0x2ee6c5) {
    if (!this.debrisInst || !pos) return;
    const count = Math.min(this.debrisSlots.length, Math.max(10, Math.round(14 + impactStrength * 22)));
    const speedBase = 2.6 + impactStrength * 6.2;
    let spawned = 0;

    for (let i = 0; i < this.debrisSlots.length && spawned < count; i += 1) {
      const slot = this.debrisSlots[i];
      const ang = ((i * 2.399963) + this.simTime * 11.3) % (Math.PI * 2);
      const spread = 0.35 + ((i * 37) % 100) / 110;
      const up = 0.45 + ((i * 53) % 100) / 95;
      slot.active = true;
      slot.px = pos.x + Math.cos(ang) * 0.08;
      slot.py = Math.max(0.08, pos.y + 0.04);
      slot.pz = pos.z + Math.sin(ang) * 0.08;
      slot.vx = (vel ? vel.x * 0.25 : 0) + Math.cos(ang) * speedBase * spread;
      slot.vy = Math.abs(vel ? vel.y * 0.18 : 0) + speedBase * up * 0.85;
      slot.vz = (vel ? vel.z * 0.25 : 0) + Math.sin(ang) * speedBase * spread;
      slot.rx = ang;
      slot.ry = ang * 0.7;
      slot.rz = ang * 1.3;
      slot.avx = (i % 2 === 0 ? 1 : -1) * (8 + (i % 7) * 2.4);
      slot.avy = (i % 3 === 0 ? 1 : -1) * (7 + (i % 5) * 2.8);
      slot.avz = (i % 2 === 0 ? -1 : 1) * (9 + (i % 6) * 2.1);
      slot.age = 0;
      slot.life = 0.65 + ((i * 19) % 10) * 0.065;
      slot.scale = i % 3 === 0 ? 1.25 : 0.75 + (i % 4) * 0.14;

      if (i % 4 === 0) {
        this._tmpColor.setHex(0xffc966); // hot ESC spark
      } else if (i % 4 === 1) {
        this._tmpColor.setHex(accentHex); // canopy / prop accent shard
      } else if (i % 4 === 2) {
        this._tmpColor.setHex(0x283244); // carbon fiber chip
      } else {
        this._tmpColor.setHex(0xff6b4a); // ember spark
      }
      this.debrisInst.setColorAt(i, this._tmpColor);
      spawned += 1;
    }
    this.debrisActiveCount = Math.max(this.debrisActiveCount, spawned);
    if (this.debrisInst.instanceColor) this.debrisInst.instanceColor.needsUpdate = true;
  }

  setCourseGates(gateDefs, launchPad = null) {
    if (!this.mapGroup || !this.currentMapDef) return { gates: [], colliders: this.colliders };
    if (this.courseGroup) {
      this.mapGroup.remove(this.courseGroup);
      disposeObjectTree(this.courseGroup, this.sharedResources);
      this.courseGroup = null;
    }

    this.gates = [];
    this.gateColliders = [];
    this.gateInstanced = null;
    this.pulseRings = [];

    const cGroup = new THREE.Group();
    this.courseGroup = cGroup;
    this.mapGroup.add(cGroup);

    const pad = launchPad || this.currentMapDef.launchPad;
    this._buildPadMarker(cGroup, pad, 0x2ee6c5);

    const effectiveMap = {
      ...this.currentMapDef,
      gates: Array.isArray(gateDefs) && gateDefs.length > 0 ? gateDefs : this.currentMapDef.gates,
    };
    this._buildInstancedGates(cGroup, effectiveMap);

    // Combine static + gate colliders in place so any reference to this.colliders stays valid
    this.colliders.length = 0;
    for (let i = 0; i < this.staticColliders.length; i += 1) {
      this.colliders.push(this.staticColliders[i]);
    }
    for (let i = 0; i < this.gateColliders.length; i += 1) {
      this.colliders.push(this.gateColliders[i]);
    }

    return { gates: this.gates, colliders: this.colliders };
  }

  _getSolidArchetype(groupKey, mapDef) {
    if (!groupKey) return null;
    if (groupKey.startsWith('accent') || groupKey === 'molten' || groupKey === 'rim' || groupKey === 'backboard') {
      return null;
    }
    if (groupKey === 'concrete' || groupKey === 'platform' || groupKey === 'parapet' || groupKey === 'divider') {
      return { archetype: 'concrete', tileSize: mapDef.id === 'iron-mesa' ? 8.0 : 4.5 };
    }
    if (groupKey === 'containerA' || groupKey === 'containerB' || groupKey === 'corrugated' || groupKey === 'hangarRoof') {
      return { archetype: 'corrugated', tileSize: mapDef.id === 'iron-mesa' ? 7.0 : 4.0 };
    }
    if (
      groupKey === 'steel' ||
      groupKey === 'hangarSteel' ||
      groupKey === 'rigSteel' ||
      groupKey === 'truss' ||
      groupKey === 'hoopPost' ||
      groupKey === 'pipe' ||
      groupKey === 'conveyor' ||
      groupKey === 'hvac' ||
      groupKey === 'trainBody' ||
      groupKey === 'rust' ||
      groupKey === 'fuelTan'
    ) {
      return { archetype: 'steel', tileSize: mapDef.id === 'iron-mesa' || mapDef.id === 'carrier-fjord' ? 7.5 : 4.2 };
    }
    if (groupKey === 'buildingA' || groupKey === 'buildingB') {
      return { archetype: 'building', tileSize: 8.5 };
    }
    if (groupKey === 'sandstone' || groupKey === 'sandstoneTop' || groupKey.startsWith('rock')) {
      return { archetype: 'rock', tileSize: mapDef.id === 'iron-mesa' || mapDef.id === 'carrier-fjord' ? 24.0 : 11.0 };
    }
    if (groupKey === 'snowCap') {
      return { archetype: 'snow', tileSize: 22.0 };
    }
    if (groupKey === 'wood' || groupKey === 'woodTank' || groupKey === 'bleacher') {
      return { archetype: 'wood', tileSize: 4.5 };
    }
    if (groupKey === 'carrierHull' || groupKey === 'carrierDeck' || groupKey === 'carrierIsland') {
      return { archetype: 'naval', tileSize: 12.0 };
    }
    if (groupKey === 'tileCol') {
      return { archetype: 'tile', tileSize: 3.5 };
    }
    if (groupKey === 'solar') {
      return { archetype: 'solar', tileSize: 4.0 };
    }
    return { archetype: 'concrete', tileSize: 5.0 };
  }

  _buildFloor(root, mapDef, width, depth, cx, cz) {
    let floorTex;
    let normalMap = null;
    let roughnessMap = null;
    let normalScale = 0.65;
    let roughness = 1.0;
    let metalness = 0.08;
    let envMapIntensity = 1.1;

    if (mapDef.floorStyle === 'gym') {
      floorTex = createBasketballCourtTexture();
      const comp = createPbrCompanionsFromTexture(floorTex, {
        normalStrength: 1.4,
        minRough: 0.16,
        maxRough: 0.36,
      });
      normalMap = comp.normalMap;
      roughnessMap = comp.roughnessMap;
      normalScale = 0.4;
      metalness = 0.08;
      envMapIntensity = 1.25;
    } else if (mapDef.floorStyle === 'rooftop') {
      floorTex = createConcreteTexture({
        bg: '#1c2333',
        major: '#2f3c54',
        minor: '#232c40',
        repeatX: 20,
        repeatY: 18,
      });
      const comp = createPbrCompanionsFromTexture(floorTex, {
        normalStrength: 2.0,
        minRough: 0.52,
        maxRough: 0.92,
      });
      normalMap = comp.normalMap;
      roughnessMap = comp.roughnessMap;
      normalScale = 0.65;
      envMapIntensity = 1.05;
    } else if (mapDef.floorStyle === 'factory') {
      floorTex = createConcreteTexture({
        bg: '#2b282a',
        major: '#473e36',
        minor: '#363130',
        stripe: 'rgba(255, 176, 64, 0.22)',
        repeatX: 20,
        repeatY: 16,
      });
      const comp = createPbrCompanionsFromTexture(floorTex, {
        normalStrength: 2.2,
        minRough: 0.48,
        maxRough: 0.9,
      });
      normalMap = comp.normalMap;
      roughnessMap = comp.roughnessMap;
      normalScale = 0.7;
      envMapIntensity = 1.1;
    } else if (mapDef.floorStyle === 'water') {
      floorTex = createQuarryWaterTexture(6, 6);
      this.waterTex = floorTex;
      this.waterNormalTex = createWaterNormalMap(6, 6, 1.15);
      normalMap = this.waterNormalTex;
      normalScale = 0.34;
      roughness = 0.16;
      metalness = 0.22;
      envMapIntensity = 1.85;
    } else if (mapDef.floorStyle === 'asphalt') {
      const wet = createWetAsphaltPbr(14, 12);
      floorTex = wet.map;
      normalMap = wet.normalMap;
      roughnessMap = wet.roughnessMap;
      normalScale = 0.42;
      metalness = 0.24;
      envMapIntensity = 1.8;
    } else if (mapDef.floorStyle === 'sandstone') {
      floorTex = createSandstoneFloorTexture(14, 12);
      const comp = createPbrCompanionsFromTexture(floorTex, {
        normalStrength: 1.5,
        minRough: 0.78,
        maxRough: 0.96,
      });
      normalMap = comp.normalMap;
      roughnessMap = comp.roughnessMap;
      normalScale = 0.48;
      metalness = 0.03;
      envMapIntensity = 0.85;
    } else if (mapDef.floorStyle === 'desertAirfield') {
      floorTex = createDesertAirfieldTexture();
      const comp = createPbrCompanionsFromTexture(floorTex, {
        normalStrength: 1.4,
        minRough: 0.75,
        maxRough: 0.95,
      });
      normalMap = comp.normalMap;
      comp.roughnessMap?.dispose();
      roughnessMap = createDesertAirfieldRoughnessMap();
      normalScale = 0.45;
      metalness = 0.06;
      envMapIntensity = 0.95;
    } else if (mapDef.floorStyle === 'arcticOcean') {
      floorTex = createArcticOceanTexture(6, 6);
      this.waterTex = floorTex;
      this.waterNormalTex = createWaterNormalMap(7, 7, 1.2);
      normalMap = this.waterNormalTex;
      normalScale = 0.38;
      roughness = 0.15;
      metalness = 0.26;
      envMapIntensity = 1.85;
    } else if (mapDef.floorStyle === 'subway') {
      floorTex = createSubwayFloorTexture(16, 8);
      const comp = createPbrCompanionsFromTexture(floorTex, {
        normalStrength: 2.0,
        minRough: 0.28,
        maxRough: 0.74,
      });
      normalMap = comp.normalMap;
      roughnessMap = comp.roughnessMap;
      normalScale = 0.6;
      metalness = 0.18;
      envMapIntensity = 1.3;
    } else {
      floorTex = createConcreteTexture({
        bg: '#171d2c',
        major: '#2f3d57',
        minor: '#20283b',
        stripe: 'rgba(46, 230, 197, 0.18)',
        repeatX: 18,
        repeatY: 14,
      });
      const comp = createPbrCompanionsFromTexture(floorTex, {
        normalStrength: 2.2,
        minRough: 0.36,
        maxRough: 0.86,
      });
      normalMap = comp.normalMap;
      roughnessMap = comp.roughnessMap;
      normalScale = 0.68;
      metalness = 0.12;
      envMapIntensity = 1.3;
    }

    const floorMatOpts = {
      map: floorTex,
      roughness,
      metalness,
      envMapIntensity,
    };
    if (normalMap) {
      floorMatOpts.normalMap = normalMap;
      floorMatOpts.normalScale = new THREE.Vector2(normalScale, normalScale);
    }
    if (roughnessMap) {
      floorMatOpts.roughnessMap = roughnessMap;
    }

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshStandardMaterial(floorMatOpts)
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
        repeatX: 16,
        repeatY: 5,
      });
      wallTexShort = createConcreteTexture({
        bg: '#242b38',
        major: '#374256',
        minor: '#2c3445',
        stripe: 'rgba(245, 197, 66, 0.28)',
        repeatX: 10,
        repeatY: 5,
      });
    } else if (isFactory) {
      wallTexLong = createCorrugatedTexture({
        base: '#202126',
        ridge: '#2c2b30',
        rust: 'rgba(110, 56, 30, 0.35)',
        repeatX: 18,
        repeatY: 4,
      });
      wallTexShort = createCorrugatedTexture({
        base: '#202126',
        ridge: '#2c2b30',
        rust: 'rgba(110, 56, 30, 0.35)',
        repeatX: 16,
        repeatY: 4,
      });
    } else if (mapDef.wallStyle === 'subway') {
      wallTexLong = createSubwayWallTexture(22, 4);
      wallTexShort = createSubwayWallTexture(12, 4);
    } else {
      wallTexLong = createCorrugatedTexture({
        base: '#121622',
        ridge: '#1c2335',
        repeatX: 18,
        repeatY: 4,
      });
      wallTexShort = createCorrugatedTexture({
        base: '#121622',
        ridge: '#1c2335',
        repeatX: 14,
        repeatY: 4,
      });
    }

    const longComp = createPbrCompanionsFromTexture(wallTexLong, {
      normalStrength: mapDef.wallStyle === 'subway' ? 2.0 : 2.6,
      minRough: mapDef.wallStyle === 'subway' ? 0.22 : 0.44,
      maxRough: mapDef.wallStyle === 'subway' ? 0.62 : 0.88,
    });
    const shortComp = createPbrCompanionsFromTexture(wallTexShort, {
      normalStrength: mapDef.wallStyle === 'subway' ? 2.0 : 2.6,
      minRough: mapDef.wallStyle === 'subway' ? 0.22 : 0.44,
      maxRough: mapDef.wallStyle === 'subway' ? 0.62 : 0.88,
    });

    const matLong = new THREE.MeshStandardMaterial({
      map: wallTexLong,
      normalMap: longComp.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: longComp.roughnessMap,
      roughness: 1.0,
      metalness: mapDef.wallStyle === 'subway' ? 0.14 : 0.22,
      envMapIntensity: 1.15,
    });
    const matShort = new THREE.MeshStandardMaterial({
      map: wallTexShort,
      normalMap: shortComp.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: shortComp.roughnessMap,
      roughness: 1.0,
      metalness: mapDef.wallStyle === 'subway' ? 0.14 : 0.22,
      envMapIntensity: 1.15,
    });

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
        new THREE.MeshStandardMaterial({
          color: 0x3b4861,
          map: wallTexLong,
          normalMap: longComp.normalMap,
          normalScale: new THREE.Vector2(0.65, 0.65),
          roughness: 0.78,
          metalness: 0.28,
          envMapIntensity: 0.9,
          side: THREE.FrontSide,
        })
      );
      ceil.rotation.x = Math.PI * 0.5;
      ceil.position.set(cx, height, cz);
      root.add(ceil);
    }
  }

  _buildLightShafts(root, shafts) {
    const byColor = new Map();
    for (const s of shafts) {
      const col = s.color || 0xffd38c;
      const geo = new THREE.CylinderGeometry(s.radiusTop, s.radiusBot, s.height, 12, 1, true);
      if (s.rotZ) geo.rotateZ(s.rotZ);
      geo.translate(s.pos[0], s.pos[1], s.pos[2]);
      if (!byColor.has(col)) byColor.set(col, []);
      byColor.get(col).push(geo);
    }
    for (const [col, geos] of byColor.entries()) {
      const merged = mergeBufferGeometries(geos);
      for (const g of geos) if (g !== merged) g.dispose();
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        map: this.sharedGodRayTex,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      root.add(new THREE.Mesh(merged, mat));
    }
  }

  _buildGlowPoints(root, glows) {
    const positions = new Float32Array(glows.length * 3);
    const colors = new Float32Array(glows.length * 3);
    const c = new THREE.Color();
    for (let i = 0; i < glows.length; i += 1) {
      const gl = glows[i];
      positions[i * 3] = gl.pos[0];
      positions[i * 3 + 1] = gl.pos[1];
      positions[i * 3 + 2] = gl.pos[2];
      c.setHex(gl.color);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 4.4,
      map: this.sharedGlowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    root.add(new THREE.Points(geo, mat));
  }

  _buildCitySkyline(root, isDowntown = false) {
    const winTex = createCityWindowTexture();
    const winComp = createPbrCompanionsFromTexture(winTex, {
      normalStrength: 2.0,
      minRough: 0.14,
      maxRough: 0.82,
      invertRough: true,
    });
    const towerGeos = [];
    const neonTrimGeos = [];
    let seed = isDowntown ? 909 : 404;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const ringCount = 46;
    for (let i = 0; i < ringCount; i += 1) {
      const angle = (i / ringCount) * Math.PI * 2 + (rand() - 0.5) * 0.08;
      const dist = (isDowntown ? 62 : 70) + rand() * 48;
      const bx = Math.cos(angle) * dist;
      const bz = Math.sin(angle) * dist;
      const bw = 9 + rand() * 13;
      const bd = 9 + rand() * 13;
      const bh = 38 + rand() * 76;
      const baseTop = bh - 24;
      towerGeos.push(makeBoxGeo(bw, bh, bd, bx, bh * 0.5 - 24, bz, 0, 0, 0, 34));
      if (rand() > 0.35) {
        const crownH = 10 + rand() * 20;
        towerGeos.push(makeBoxGeo(bw * 0.68, crownH, bd * 0.68, bx, baseTop + crownH * 0.5, bz, 0, 0, 0, 28));
        if (rand() > 0.45) {
          const spireH = 8 + rand() * 14;
          neonTrimGeos.push(makeBoxGeo(0.45, spireH, 0.45, bx, baseTop + crownH + spireH * 0.5, bz));
        }
        neonTrimGeos.push(makeBoxGeo(bw * 0.72, 0.65, bd * 0.72, bx, baseTop + crownH - 0.4, bz));
      } else {
        neonTrimGeos.push(makeBoxGeo(bw * 1.03, 0.6, bd * 1.03, bx, baseTop - 0.5, bz));
      }
    }

    const merged = mergeBufferGeometries(towerGeos);
    for (const g of towerGeos) if (g !== merged) g.dispose();
    const mat = new THREE.MeshStandardMaterial({
      map: winTex,
      emissiveMap: winTex,
      emissive: isDowntown ? 0x8ec5ff : 0x6b9ad4,
      emissiveIntensity: isDowntown ? 0.72 : 0.45,
      normalMap: winComp.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: winComp.roughnessMap,
      roughness: 1.0,
      metalness: 0.48,
      envMapIntensity: 1.45,
      color: isDowntown ? 0x455b84 : 0x3b4d70,
    });
    root.add(new THREE.Mesh(merged, mat));

    if (neonTrimGeos.length > 0) {
      const mergedTrim = mergeBufferGeometries(neonTrimGeos);
      for (const g of neonTrimGeos) if (g !== mergedTrim) g.dispose();
      const trimMat = new THREE.MeshBasicMaterial({
        color: isDowntown ? 0x38e8d8 : 0x7dd3fc,
        fog: true,
      });
      root.add(new THREE.Mesh(mergedTrim, trimMat));
    }
  }

  _buildDesertHorizon(root, bounds, style = 'mesa') {
    const geos = [];
    let seed = style === 'canyon' ? 6611 : 5509;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const spanX = bounds.maxX - bounds.minX;
    const spanZ = bounds.maxZ - bounds.minZ;
    const spanY = bounds.maxY - bounds.minY;
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cz = (bounds.minZ + bounds.maxZ) * 0.5;
    const halfX = spanX * 0.5;
    const halfZ = spanZ * 0.5;
    const isCanyon = style === 'canyon';
    const hScale = isCanyon ? 0.9 : Math.max(1, Math.min(2.1, spanY / 100));
    const wScale = isCanyon ? 0.55 : Math.max(1, Math.min(2.2, spanX / 280));
    const clearance = isCanyon ? 14 : 24;
    const ringCount = isCanyon ? 24 : 28;
    for (let i = 0; i < ringCount; i += 1) {
      const a = (i / ringCount) * Math.PI * 2 + (rand() - 0.5) * 0.08;
      const rBot = (58 + rand() * 52) * wScale;
      const rTop = rBot * (0.48 + rand() * 0.24);
      const h = (isCanyon ? 30 + rand() * 30 : 42 + rand() * 44) * hScale;
      const pad = rBot * 1.45 + clearance;
      const minDistX = (halfX + pad) / Math.max(1e-4, Math.abs(Math.cos(a)));
      const minDistZ = (halfZ + pad) / Math.max(1e-4, Math.abs(Math.sin(a)));
      const dist = Math.min(minDistX, minDistZ) + rand() * (isCanyon ? 28 : 55 * wScale);
      const mx = cx + Math.cos(a) * dist;
      const mz = cz + Math.sin(a) * dist;
      geos.push(
        makeSculptedPeakGeo({
          radiusBottom: rBot,
          radiusTop: rTop,
          height: h,
          radialSegs: 10,
          cx: mx,
          cy: -5,
          cz: mz,
          rotY: a + rand() * 1.4,
          jagged: false,
          seed: Math.round(rand() * 100000),
          baseHex: isCanyon ? 0x5d2817 : 0x6f3b26,
          midHex: isCanyon ? 0xa54b2c : 0xb86640,
          capHex: isCanyon ? 0xe08952 : 0xe0a16e,
        })
      );
    }
    const merged = mergeBufferGeometries(geos);
    for (const g of geos) if (g !== merged) g.dispose();
    if (!merged) return;
    const rockPbr = createSolidPbrSet('rock');
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      normalMap: rockPbr.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: rockPbr.roughnessMap,
      roughness: 1.0,
      metalness: 0.03,
      envMapIntensity: 0.85,
    });
    rockPbr.map.dispose();
    root.add(new THREE.Mesh(merged, mat));
  }

  _buildArcticHorizon(root, bounds) {
    const geos = [];
    let seed = 9183;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cz = (bounds.minZ + bounds.maxZ) * 0.5;
    const halfX = (bounds.maxX - bounds.minX) * 0.5;
    const halfZ = (bounds.maxZ - bounds.minZ) * 0.5;
    const clearance = 24;
    const ringCount = 32;
    for (let i = 0; i < ringCount; i += 1) {
      const a = (i / ringCount) * Math.PI * 2 + (rand() - 0.5) * 0.07;
      const rBot = 68 + rand() * 54;
      const rTop = 6 + rand() * 14;
      const h = 56 + rand() * 72;
      const pad = rBot * 1.45 + clearance;
      const minDistX = (halfX + pad) / Math.max(1e-4, Math.abs(Math.cos(a)));
      const minDistZ = (halfZ + pad) / Math.max(1e-4, Math.abs(Math.sin(a)));
      const dist = Math.min(minDistX, minDistZ) + rand() * 55;
      const mx = cx + Math.cos(a) * dist;
      const mz = cz + Math.sin(a) * dist;
      geos.push(
        makeSculptedPeakGeo({
          radiusBottom: rBot,
          radiusTop: rTop,
          height: h,
          radialSegs: 10,
          cx: mx,
          cy: -6,
          cz: mz,
          rotY: a + rand() * 1.2,
          jagged: true,
          seed: Math.round(rand() * 100000),
          baseHex: 0x223244,
          midHex: 0x4b637c,
          capHex: 0xebf4fc,
        })
      );
    }
    const merged = mergeBufferGeometries(geos);
    for (const g of geos) if (g !== merged) g.dispose();
    if (!merged) return;
    const rockPbr = createSolidPbrSet('rock');
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      normalMap: rockPbr.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: rockPbr.roughnessMap,
      roughness: 1.0,
      metalness: 0.05,
      envMapIntensity: 1.0,
    });
    rockPbr.map.dispose();
    root.add(new THREE.Mesh(merged, mat));
  }

  _buildDestructibles(root, defs) {
    const aliveMat = new THREE.MeshStandardMaterial({
      color: 0xc2410c,
      emissive: 0x7c2d12,
      emissiveIntensity: 0.35,
      roughness: 0.46,
      metalness: 0.45,
    });
    const wreckMat = new THREE.MeshStandardMaterial({
      color: 0x1c1917,
      roughness: 0.94,
      metalness: 0.1,
    });
    for (const d of defs) {
      const g = new THREE.Group();
      g.position.set(d.pos[0], d.pos[1], d.pos[2]);
      const intactGroup = new THREE.Group();
      const intactBody =
        d.kind === 'fuel'
          ? new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 5.2, 12), aliveMat)
          : d.kind === 'sam'
            ? new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 3.2), aliveMat)
            : new THREE.Mesh(new THREE.OctahedronGeometry(2.4, 0), aliveMat);
      intactGroup.add(intactBody);
      const beacon = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.sharedGlowTex,
          color: 0xff5e3a,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      beacon.scale.set(6.5, 6.5, 1);
      beacon.position.y = 3.2;
      intactGroup.add(beacon);

      const wreck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.8, 3.4), wreckMat);
      wreck.position.y = -1.2;
      wreck.visible = false;

      g.add(intactGroup, wreck);
      root.add(g);
      this.destructibles.push({
        id: d.id,
        name: d.name,
        kind: d.kind,
        pos: new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2]),
        radius: d.radius || 3.8,
        hp: d.hp || 100,
        maxHp: d.hp || 100,
        alive: true,
        intactGroup,
        wreck,
      });
    }
  }

  _buildRepairPads(root, defs) {
    const padMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    for (const p of defs) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(2.5, p.radius * 0.65), Math.max(3.1, p.radius * 0.78), 24),
        padMat
      );
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.set(p.pos[0], p.pos[1] + 0.14, p.pos[2]);
      root.add(ring);
      this.repairPads.push({
        id: p.id,
        name: p.name,
        pos: new THREE.Vector3(p.pos[0], p.pos[1], p.pos[2]),
        radius: p.radius || 8,
      });
    }
  }

  damageDestructible(id, dmg) {
    const target = this.destructibles.find((d) => d.id === id);
    if (!target || !target.alive) return null;
    target.hp = Math.max(0, target.hp - dmg);
    if (target.hp === 0) {
      target.alive = false;
      target.intactGroup.visible = false;
      target.wreck.visible = true;
      return { destroyed: true, target };
    }
    return { destroyed: false, target };
  }

  resetDestructibles() {
    for (const d of this.destructibles) {
      d.hp = d.maxHp;
      d.alive = true;
      d.intactGroup.visible = true;
      d.wreck.visible = false;
    }
  }

  setSkyZone(zoneDef, active = false, colorHex = 0x38bdf8) {
    if (!this.mapGroup) return;
    if (!active || !zoneDef) {
      if (this.skyZoneMesh) this.skyZoneMesh.visible = false;
      return;
    }
    if (!this.skyZoneMesh) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.22,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.skyZoneMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat);
      this.mapGroup.add(this.skyZoneMesh);
    }
    this.skyZoneMesh.visible = true;
    this.skyZoneMesh.position.set(zoneDef.pos[0], zoneDef.pos[1], zoneDef.pos[2]);
    this.skyZoneMesh.scale.setScalar(zoneDef.radius || 22);
    this.skyZoneMesh.material.color.setHex(colorHex);
  }

  _buildMovers(root, moverDefs) {
    for (const def of moverDefs) {
      if (def.type === 'fan') {
        const g = new THREE.Group();
        g.position.set(...def.pos);
        const bladeMat = new THREE.MeshStandardMaterial({
          color: 0x384354,
          emissive: def.color || 0x2ee6c5,
          emissiveIntensity: 0.2,
          roughness: 0.45,
          metalness: 0.6,
        });
        const r = def.radius || 2.0;
        const parts = [];
        for (let b = 0; b < 4; b += 1) {
          const ang = (b * Math.PI) / 2;
          if (def.axis === 'y') {
            parts.push(makeBoxGeo(r * 1.9, 0.08, r * 0.24, 0, 0, 0, 0, ang, 0));
          } else if (def.axis === 'z') {
            parts.push(makeBoxGeo(r * 1.9, r * 0.24, 0.08, 0, 0, 0, 0, 0, ang));
          } else {
            parts.push(makeBoxGeo(0.08, r * 1.9, r * 0.24, 0, 0, 0, ang, 0, 0));
          }
        }
        const merged = mergeBufferGeometries(parts);
        parts.forEach((p) => p.dispose());
        g.add(new THREE.Mesh(merged, bladeMat));
        root.add(g);
        this.movers.push({ type: 'fan', obj: g, axis: def.axis || 'x', speed: def.speed || 2.0 });
      } else if (def.type === 'sign') {
        const pivot = new THREE.Group();
        pivot.position.set(def.pos[0], def.pos[1] + def.size[1] * 0.5, def.pos[2]);
        pivot.rotation.y = def.rotY || 0;
        const tex = createNeonSignTexture(def.label, def.primary, def.secondary);
        const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(def.size[0], def.size[1]), mat);
        panel.position.y = -def.size[1] * 0.5;
        pivot.add(panel);
        root.add(pivot);
        this.movers.push({
          type: 'sign',
          obj: pivot,
          swayAmp: def.swayAmp || 0.08,
          swayFreq: def.swayFreq || 1.4,
          phase: def.pos[0] * 0.3 + def.pos[2] * 0.2,
        });
      } else if (def.type === 'jumbotron') {
        const g = new THREE.Group();
        g.position.set(...def.pos);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x2ee6c5,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(
          new THREE.CylinderGeometry(def.radius, def.radius, 0.42, 20, 1, true),
          ringMat
        );
        const barMat = new THREE.MeshBasicMaterial({ color: 0xf59e42 });
        const bar = new THREE.Mesh(new THREE.BoxGeometry(def.radius * 2.1, 0.14, 0.14), barMat);
        g.add(ring, bar);
        root.add(g);
        this.movers.push({ type: 'spinY', obj: g, speed: def.speed || 0.7 });
      } else if (def.type === 'radar') {
        const g = new THREE.Group();
        g.position.set(...def.pos);
        const mat = new THREE.MeshStandardMaterial({ color: 0x8ea4c4, roughness: 0.4, metalness: 0.6 });
        const parts = [
          makeBoxGeo(0.35, 1.4, 0.35, 0, 0.7, 0),
          makeBoxGeo(3.2, 0.65, 0.22, 0, 1.5, 0),
          makeBoxGeo(0.25, 0.25, 0.9, 0, 1.5, 0.45),
        ];
        const merged = mergeBufferGeometries(parts);
        parts.forEach((p) => p.dispose());
        g.add(new THREE.Mesh(merged, mat));
        root.add(g);
        this.movers.push({ type: 'spinY', obj: g, speed: def.speed || 1.2 });
      } else if (def.type === 'windTurbine') {
        const g = new THREE.Group();
        g.position.set(...def.pos);
        const h = def.height || 22;
        const r = def.radius || 6.5;
        const mastMat = new THREE.MeshStandardMaterial({ color: 0xd4dde8, roughness: 0.5, metalness: 0.35 });
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.75, h, 8), mastMat);
        mast.position.y = h * 0.5;
        const hub = new THREE.Group();
        hub.position.set(0, h, 0.7);
        const parts = [];
        for (let b = 0; b < 3; b += 1) {
          const ang = (b * Math.PI * 2) / 3;
          parts.push(
            makeBoxGeo(0.55, r, 0.14, Math.sin(ang) * r * 0.5, Math.cos(ang) * r * 0.5, 0, 0, 0, -ang)
          );
        }
        const merged = mergeBufferGeometries(parts);
        parts.forEach((p) => p.dispose());
        hub.add(new THREE.Mesh(merged, mastMat));
        g.add(mast, hub);
        root.add(g);
        this.movers.push({ type: 'fan', obj: hub, axis: 'z', speed: def.speed || 0.9 });
      } else if (def.type === 'craneTrolley') {
        const g = new THREE.Group();
        g.position.set(...def.origin);
        const mat = new THREE.MeshStandardMaterial({
          color: def.color || 0xf59e42,
          roughness: 0.55,
          metalness: 0.45,
        });
        const parts = [
          makeBoxGeo(1.1, 0.75, def.beamSpanZ || 28.0, 0, 0.25, 0),
          makeBoxGeo(2.2, 1.0, 2.6, 0, -0.5, 0),
          makeBoxGeo(0.18, 3.2, 0.18, 0, -2.5, 0),
          makeBoxGeo(1.2, 0.9, 1.2, 0, -4.2, 0),
        ];
        const merged = mergeBufferGeometries(parts);
        parts.forEach((p) => p.dispose());
        g.add(new THREE.Mesh(merged, mat));
        root.add(g);

        let collider = null;
        if (def.collide) {
          collider = { id: 'dyn-crane', minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
          this.dynamicColliders.push(collider);
        }
        this.movers.push({
          type: 'craneTrolley',
          obj: g,
          origin: def.origin,
          span: def.span || 14,
          speed: def.speed || 0.35,
          collider,
        });
      } else if (def.type === 'craneJib') {
        const g = new THREE.Group();
        g.position.set(...def.pivot);
        const mat = new THREE.MeshStandardMaterial({
          color: def.color || 0xf59e42,
          roughness: 0.55,
          metalness: 0.5,
        });
        const L = def.armLen || 12.0;
        const parts = [
          makeBoxGeo(L, 0.85, 0.85, L * 0.35, 0, 0),
          makeBoxGeo(2.2, 1.3, 1.3, -L * 0.22, 0, 0),
          makeBoxGeo(0.14, 5.2, 0.14, L * 0.76, -2.7, 0),
          makeBoxGeo(1.1, 1.1, 1.1, L * 0.76, -5.5, 0),
        ];
        const merged = mergeBufferGeometries(parts);
        parts.forEach((p) => p.dispose());
        g.add(new THREE.Mesh(merged, mat));
        root.add(g);
        this.movers.push({
          type: 'craneJib',
          obj: g,
          baseAngle: def.baseAngle || 0,
          sweepArc: def.sweepArc || 0.7,
          speed: def.speed || 0.24,
        });
      } else if (def.type === 'monorail') {
        const g = new THREE.Group();
        g.position.set(def.minX, def.y, def.z);
        const bodyMat = new THREE.MeshStandardMaterial({
          color: 0x1c2536,
          roughness: 0.35,
          metalness: 0.6,
        });
        const trimMat = new THREE.MeshBasicMaterial({ color: def.color || 0x2ee6c5 });
        const len = def.length || 12.0;
        const body = new THREE.Mesh(new THREE.BoxGeometry(len, 1.9, 2.2), bodyMat);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 0.32, 2.28), trimMat);
        strip.position.y = 0.25;
        g.add(body, strip);
        root.add(g);

        let collider = null;
        if (def.collide) {
          collider = { id: 'dyn-monorail', minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
          this.dynamicColliders.push(collider);
        }
        this.movers.push({
          type: 'monorail',
          obj: g,
          y: def.y,
          z: def.z,
          minX: def.minX,
          maxX: def.maxX,
          speed: def.speed || 13,
          length: len,
          posX: def.minX,
          dir: 1,
          collider,
        });
      } else if (def.type === 'traffic') {
        const vehicles = [];
        for (const lane of def.lanes) {
          const span = lane.max - lane.min;
          for (let i = 0; i < lane.count; i += 1) {
            vehicles.push({
              axis: lane.axis,
              fixed: lane.fixed,
              y: lane.y,
              min: lane.min,
              max: lane.max,
              pos: lane.min + (i / lane.count) * span,
              speed: lane.speed,
              dir: lane.dir,
              colorHead: lane.colorHead,
              colorTail: lane.colorTail,
            });
          }
        }
        const bodyGeo = new THREE.BoxGeometry(1.1, 0.52, 2.2);
        const bodyMat = new THREE.MeshStandardMaterial({
          color: 0x1e283a,
          roughness: 0.4,
          metalness: 0.5,
        });
        const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, vehicles.length);
        const glowGeo = new THREE.BoxGeometry(0.95, 0.22, 2.32);
        const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const glowInst = new THREE.InstancedMesh(glowGeo, glowMat, vehicles.length);
        for (let i = 0; i < vehicles.length; i += 1) {
          this._tmpColor.setHex(vehicles[i].colorHead);
          glowInst.setColorAt(i, this._tmpColor);
        }
        if (glowInst.instanceColor) glowInst.instanceColor.needsUpdate = true;
        root.add(bodyInst, glowInst);
        this.movers.push({ type: 'traffic', bodyInst, glowInst, vehicles });
      } else if (def.type === 'patrolDrone') {
        const g = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.38, 0),
          new THREE.MeshBasicMaterial({ color: def.color || 0x2ee6c5 })
        );
        const glow = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.sharedGlowTex,
            color: def.color || 0x2ee6c5,
            transparent: true,
            opacity: 0.75,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        glow.scale.set(2.4, 2.4, 1);
        g.add(body, glow);
        root.add(g);
        this.movers.push({ type: 'patrolDrone', obj: g, def });
      } else if (def.type === 'soaringBird') {
        const g = new THREE.Group();
        const mat = new THREE.MeshStandardMaterial({
          color: def.color || 0x2a1a12,
          roughness: 0.75,
          metalness: 0.05,
        });
        const parts = [
          makeBoxGeo(0.28, 0.14, 0.9, 0, 0, 0),
          makeBoxGeo(1.75, 0.05, 0.42, -0.82, 0.06, -0.04, 0, 0.18, 0.14),
          makeBoxGeo(1.75, 0.05, 0.42, 0.82, 0.06, -0.04, 0, -0.18, -0.14),
          makeBoxGeo(0.5, 0.05, 0.35, 0, 0.02, 0.52),
        ];
        const merged = mergeBufferGeometries(parts);
        parts.forEach((p) => p.dispose());
        g.add(new THREE.Mesh(merged, mat));
        root.add(g);
        this.movers.push({ type: 'soaringBird', obj: g, def });
      }
    }
  }

  _buildPadMarker(root, pad, colorHex) {
    const padGroup = new THREE.Group();
    padGroup.position.set(pad.x, (pad.y || 0) + 0.012, pad.z);
    padGroup.rotation.y = pad.yaw || 0;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.48, 28),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI * 0.5;

    const center = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 28),
      new THREE.MeshBasicMaterial({ color: 0x111924, side: THREE.DoubleSide })
    );
    center.rotation.x = -Math.PI * 0.5;

    const arrow = new THREE.Mesh(
      new THREE.CircleGeometry(0.12, 3),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      })
    );
    arrow.rotation.x = -Math.PI * 0.5;
    arrow.rotation.z = Math.PI * 0.5;
    arrow.position.set(0, 0.004, -0.24);

    padGroup.add(center, ring, arrow);
    root.add(padGroup);
  }

  _buildInstancedGates(root, mapDef) {
    const spec = mapDef.gateSpec;
    const halfW = spec.innerWidth * 0.5;
    const halfH = spec.innerHeight * 0.5;
    const thick = spec.frameThickness;
    const depth = spec.frameDepth;
    const worldUp = new THREE.Vector3(0, 1, 0);
    const count = mapDef.gates.length;

    // 1. Shared single-gate merged geometries for InstancedMesh (3 draw calls for ALL 20 gates!)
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
      makeBoxGeo(spec.innerWidth, 0.04, depth + 0.025, 0, halfH, 0),
      makeBoxGeo(spec.innerWidth, 0.04, depth + 0.025, 0, -halfH, 0),
      makeBoxGeo(0.04, spec.innerHeight, depth + 0.025, -halfW, 0, 0),
      makeBoxGeo(0.04, spec.innerHeight, depth + 0.025, halfW, 0, 0),
    ];
    const mergedStripGeo = mergeBufferGeometries(stripParts);
    stripParts.forEach((g) => g.dispose());

    const chevronGeo = new THREE.ConeGeometry(0.14, 0.3, 4);
    chevronGeo.rotateX(-Math.PI * 0.5);
    chevronGeo.translate(0, halfH + thick + 0.68, -0.06);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.48,
      envMapIntensity: 1.25,
    });
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const chevronMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });

    const frameInst = new THREE.InstancedMesh(mergedFrameGeo, frameMat, count);
    const stripInst = new THREE.InstancedMesh(mergedStripGeo, stripMat, count);
    const chevronInst = new THREE.InstancedMesh(chevronGeo, chevronMat, count);

    const plaqueGeos = [];
    const legGeos = [];
    const pathPts = [];
    const atlasCols = this.sharedGateAtlas.cols;
    const atlasRows = this.sharedGateAtlas.rows;

    for (let i = 0; i < count; i += 1) {
      const def = mapDef.gates[i];
      const baseColor = mapDef.gateColors[i % mapDef.gateColors.length];

      const center = new THREE.Vector3(...def.pos);
      const normal = new THREE.Vector3(...def.normal).normalize();
      const right = new THREE.Vector3().crossVectors(normal, worldUp);
      if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
      right.normalize();
      const up = new THREE.Vector3().crossVectors(right, normal).normalize();

      const basis = new THREE.Matrix4().makeBasis(right, up, normal.clone().negate());
      const quat = new THREE.Quaternion().setFromRotationMatrix(basis);
      const mat4 = new THREE.Matrix4().compose(center, quat, this._tmpScale);

      frameInst.setMatrixAt(i, mat4);
      stripInst.setMatrixAt(i, mat4);
      chevronInst.setMatrixAt(i, mat4);

      this._tmpColor.setHex(baseColor);
      frameInst.setColorAt(i, this._tmpColor);
      stripInst.setColorAt(i, this._tmpColor);
      chevronInst.setColorAt(i, this._tmpColor);

      // Gate number plaque mapped into the single 5x5 atlas (1 draw call for all plaques!)
      const pGeo = new THREE.PlaneGeometry(0.46, 0.46);
      const numIdx = Math.max(0, Math.min(24, (def.id || i + 1) - 1));
      const col = numIdx % atlasCols;
      const row = Math.floor(numIdx / atlasCols);
      const u0 = col / atlasCols;
      const u1 = (col + 1) / atlasCols;
      const v1 = 1 - row / atlasRows;
      const v0 = 1 - (row + 1) / atlasRows;
      const uv = pGeo.getAttribute('uv');
      for (let k = 0; k < uv.count; k += 1) {
        const u = uv.getX(k);
        const v = uv.getY(k);
        uv.setXY(k, u0 + u * (u1 - u0), v0 + v * (v1 - v0));
      }
      pGeo.translate(0, halfH + thick + 0.28, 0);
      pGeo.applyMatrix4(mat4);
      plaqueGeos.push(pGeo);

      // Grounded support legs merged into 1 single draw call
      const botY = center.y - halfH - thick;
      if (botY > 0.06 && botY < 4.2) {
        const legL = makeBoxGeo(
          0.07,
          botY,
          0.07,
          -(halfW + thick * 0.5),
          -(halfH + thick + botY * 0.5),
          0
        );
        const legR = makeBoxGeo(
          0.07,
          botY,
          0.07,
          halfW + thick * 0.5,
          -(halfH + thick + botY * 0.5),
          0
        );
        legL.applyMatrix4(mat4);
        legR.applyMatrix4(mat4);
        legGeos.push(legL, legR);
      }

      // Gate post AABB colliders
      const postHalf = thick * 0.52;
      const postMinY = center.y - halfH - thick;
      const postMaxY = center.y + halfH + thick;
      for (const side of [-1, 1]) {
        const postCenter = center.clone().addScaledVector(right, side * (halfW + thick * 0.5));
        this.gateColliders.push({
          id: `gate-${def.id}-post-${side < 0 ? 'l' : 'r'}`,
          minX: postCenter.x - postHalf,
          maxX: postCenter.x + postHalf,
          minY: postMinY,
          maxY: postMaxY,
          minZ: postCenter.z - postHalf,
          maxZ: postCenter.z + postHalf,
        });
      }

      pathPts.push(new THREE.Vector3(center.x, Math.max(0.06, center.y - halfH - 0.1), center.z));

      this.gates.push({
        id: def.id,
        index: i,
        center,
        normal,
        right,
        up,
        quat,
        baseColor,
        halfWidth: halfW + 0.12,
        halfHeight: halfH + 0.12,
      });
    }

    frameInst.instanceMatrix.needsUpdate = true;
    stripInst.instanceMatrix.needsUpdate = true;
    chevronInst.instanceMatrix.needsUpdate = true;
    root.add(frameInst, stripInst, chevronInst);

    if (plaqueGeos.length > 0) {
      const mergedPlaques = mergeBufferGeometries(plaqueGeos);
      plaqueGeos.forEach((g) => g.dispose());
      const plaqueMat = new THREE.MeshBasicMaterial({
        map: this.sharedGateAtlas.texture,
        transparent: true,
        side: THREE.DoubleSide,
      });
      root.add(new THREE.Mesh(mergedPlaques, plaqueMat));
    }

    if (legGeos.length > 0) {
      const mergedLegs = mergeBufferGeometries(legGeos);
      legGeos.forEach((g) => g.dispose());
      const legMat = new THREE.MeshStandardMaterial({ color: 0x242c3b, roughness: 0.85 });
      root.add(new THREE.Mesh(mergedLegs, legMat));
    }

    // Active + preview gate bright corner glow sprites (only 4 sprites total!)
    const makeGlowPair = (hex, scale) => {
      const grp = new THREE.Group();
      const mat = new THREE.SpriteMaterial({
        map: this.sharedGlowTex,
        color: hex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sL = new THREE.Sprite(mat);
      sL.position.set(-halfW, halfH, 0);
      sL.scale.set(scale, scale, 1);
      const sR = new THREE.Sprite(mat);
      sR.position.set(halfW, halfH, 0);
      sR.scale.set(scale, scale, 1);
      grp.add(sL, sR);
      root.add(grp);
      return { group: grp, mat, sprites: [sL, sR], baseScale: scale };
    };

    const activeGlow = makeGlowPair(0x2ee6c5, 1.35);
    const previewGlow = makeGlowPair(0xf59e42, 0.95);

    this.gateInstanced = {
      frameInst,
      stripInst,
      chevronInst,
      activeGlow,
      previewGlow,
    };

    // Pooled expanding neon pulse rings for gate-pass FX (3 reusable meshes!)
    const ringOuter = Math.max(halfW, halfH) * 1.15;
    const ringGeo = new THREE.RingGeometry(ringOuter * 0.86, ringOuter, 28);
    for (let i = 0; i < 3; i += 1) {
      const rMat = new THREE.MeshBasicMaterial({
        color: 0x2ee6c5,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, rMat);
      mesh.visible = false;
      root.add(mesh);
      this.pulseRings.push({ mesh, mat: rMat, age: 1, duration: 0.46 });
    }

    // Subtle 3D dashed race-line connecting gates in order
    if (pathPts.length > 1) {
      const loopPts = [...pathPts, pathPts[0]];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
      const lineMat = new THREE.LineDashedMaterial({
        color: 0x2ee6c5,
        dashSize: 0.65,
        gapSize: 0.55,
        transparent: true,
        opacity: 0.22,
      });
      const pathLine = new THREE.Line(lineGeo, lineMat);
      pathLine.computeLineDistances();
      root.add(pathLine);
    }
  }

  updateGateHighlights(activeIdx, pulsePhase = 0) {
    if (!this.gateInstanced || !this.gates.length) return;
    this.activeGateIdx = Math.max(0, Math.min(this.gates.length - 1, activeIdx));
    const { frameInst, stripInst, chevronInst, activeGlow, previewGlow } = this.gateInstanced;
    const count = this.gates.length;
    const previewIdx = (this.activeGateIdx + 1) % count;

    for (let i = 0; i < count; i += 1) {
      const g = this.gates[i];
      if (i === this.activeGateIdx) {
        this._tmpColor.setHex(0x2ee6c5);
        frameInst.setColorAt(i, this._tmpColor);
        this._tmpColor.setHex(0x70ffea);
        stripInst.setColorAt(i, this._tmpColor);
        chevronInst.setColorAt(i, this._tmpColor);
      } else if (i === previewIdx) {
        this._tmpColor.setHex(0xd98626);
        frameInst.setColorAt(i, this._tmpColor);
        this._tmpColor.setHex(0xffc066);
        stripInst.setColorAt(i, this._tmpColor);
        chevronInst.setColorAt(i, this._tmpColor);
      } else {
        this._tmpColor.setHex(g.baseColor).multiplyScalar(0.38);
        frameInst.setColorAt(i, this._tmpColor);
        this._tmpColor.setHex(g.baseColor).multiplyScalar(0.65);
        stripInst.setColorAt(i, this._tmpColor);
        chevronInst.setColorAt(i, this._tmpColor);
      }
    }
    if (frameInst.instanceColor) frameInst.instanceColor.needsUpdate = true;
    if (stripInst.instanceColor) stripInst.instanceColor.needsUpdate = true;
    if (chevronInst.instanceColor) chevronInst.instanceColor.needsUpdate = true;

    const activeGate = this.gates[this.activeGateIdx];
    if (activeGate) {
      activeGlow.group.position.copy(activeGate.center);
      activeGlow.group.quaternion.copy(activeGate.quat);
      const pulse = 0.5 + 0.5 * Math.sin(pulsePhase);
      activeGlow.mat.opacity = 0.62 + pulse * 0.35;
      for (let s = 0; s < activeGlow.sprites.length; s += 1) {
        activeGlow.sprites[s].scale.set(activeGlow.baseScale, activeGlow.baseScale, 1);
      }
    }
    const prevGate = this.gates[previewIdx];
    if (prevGate) {
      previewGlow.group.position.copy(prevGate.center);
      previewGlow.group.quaternion.copy(prevGate.quat);
      previewGlow.mat.opacity = 0.48;
    }
  }

  pulseActiveGate(pulsePhase) {
    if (!this.gateInstanced) return;
    const pulse = 0.5 + 0.5 * Math.sin(pulsePhase);
    this.gateInstanced.activeGlow.mat.opacity = 0.6 + pulse * 0.36;
  }

  // Smooth gate proximity glow as drone dives toward the active gate (zero allocations)
  updateActiveGateProximity(dronePos, pulsePhase = 0) {
    if (!this.gateInstanced || !dronePos || !this.gates.length) return;
    const activeGate = this.gates[this.activeGateIdx];
    if (!activeGate) return;
    const dx = dronePos.x - activeGate.center.x;
    const dy = dronePos.y - activeGate.center.y;
    const dz = dronePos.z - activeGate.center.z;
    const dist = Math.hypot(dx, dy, dz);
    const prox = Math.max(0, Math.min(1, 1 - (dist - 1.4) / 14.0));
    const pulse = 0.5 + 0.5 * Math.sin(pulsePhase * (1 + prox * 0.9));

    const ag = this.gateInstanced.activeGlow;
    const glowScale = ag.baseScale * (1.0 + prox * 0.95 + pulse * 0.08);
    for (let s = 0; s < ag.sprites.length; s += 1) {
      ag.sprites[s].scale.set(glowScale, glowScale, 1);
    }
    ag.mat.opacity = Math.min(1.0, 0.56 + pulse * 0.25 + prox * 0.32);

    this._tmpColor.setHex(0x70ffea);
    this._tmpColor2.setHex(0xffffff);
    this._tmpColor.lerp(this._tmpColor2, prox * 0.72);
    this.gateInstanced.stripInst.setColorAt(this.activeGateIdx, this._tmpColor);
    this.gateInstanced.chevronInst.setColorAt(this.activeGateIdx, this._tmpColor);
    if (this.gateInstanced.stripInst.instanceColor) {
      this.gateInstanced.stripInst.instanceColor.needsUpdate = true;
    }
    if (this.gateInstanced.chevronInst.instanceColor) {
      this.gateInstanced.chevronInst.instanceColor.needsUpdate = true;
    }
  }

  triggerGatePulse(gate, colorHex = 0x2ee6c5) {
    if (!gate || !this.pulseRings.length) return;
    let slot = this.pulseRings[0];
    for (let i = 0; i < this.pulseRings.length; i += 1) {
      if (this.pulseRings[i].age >= this.pulseRings[i].duration) {
        slot = this.pulseRings[i];
        break;
      }
      if (this.pulseRings[i].age > slot.age) slot = this.pulseRings[i];
    }
    slot.age = 0;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.9;
    slot.mesh.position.copy(gate.center);
    slot.mesh.quaternion.copy(gate.quat);
    slot.mesh.scale.setScalar(0.95);
    slot.mesh.visible = true;
  }

  syncSkyToCamera(cameraPos) {
    if (this.skyDome && cameraPos) {
      this.skyDome.position.copy(cameraPos);
    }
  }

  updateAtmosphere(dt, cameraPos = null) {
    this.simTime += dt;
    const isFullTier = this.currentGraphicsTier === 'full';

    if (this.skyDome) {
      if (cameraPos) this.skyDome.position.copy(cameraPos);
      const u = this.skyDome.material?.uniforms;
      if (u) {
        u.uTime.value = this.simTime;
        u.uFlash.value = this.lightningFlash;
      }
    }

    // 1. Dust motes gentle swirl (Full tier only)
    if (isFullTier && this.dustPoints) {
      this.dustPoints.rotation.y += dt * 0.014;
    }

    // 2. Water shimmer UV scroll (diffuse + offsetting normal wave layer)
    if (this.waterTex) {
      this.waterTex.offset.x = (this.waterTex.offset.x + dt * 0.018) % 1;
      this.waterTex.offset.y = (this.waterTex.offset.y + dt * 0.011) % 1;
    }
    if (this.waterNormalTex) {
      this.waterNormalTex.offset.x = (this.waterNormalTex.offset.x + dt * 0.024) % 1;
      this.waterNormalTex.offset.y = (this.waterNormalTex.offset.y - dt * 0.015 + 1) % 1;
    }

    // 3. Falling rain streaks in-place buffer update (Full tier only)
    if (isFullTier && this.rainLines) {
      const posAttr = this.rainLines.geometry.getAttribute('position');
      const arr = posAttr.array;
      const { speeds, bounds, streakLen, slantX } = this.rainLines.userData;
      const topY = bounds.maxY;
      const botY = bounds.minY;
      for (let i = 0; i < speeds.length; i += 1) {
        const o = i * 6;
        let y = arr[o + 1] - speeds[i] * dt;
        if (y < botY) y = topY + (y - botY);
        arr[o + 1] = y;
        arr[o + 4] = y + streakLen;
        arr[o + 3] = arr[o] + slantX;
      }
      posAttr.needsUpdate = true;
    }

    // 3b. Falling snow particles in-place update (Full tier only)
    if (isFullTier && this.snowPoints) {
      const posAttr = this.snowPoints.geometry.getAttribute('position');
      const arr = posAttr.array;
      const { speeds, phases, bounds } = this.snowPoints.userData;
      const topY = bounds.maxY;
      const botY = bounds.minY;
      const spanX = bounds.maxX - bounds.minX;
      const spanZ = bounds.maxZ - bounds.minZ;
      for (let i = 0; i < speeds.length; i += 1) {
        const o = i * 3;
        let x = arr[o] + Math.sin(this.simTime * 1.4 + phases[i]) * 0.85 * dt;
        let y = arr[o + 1] - speeds[i] * dt;
        let z = arr[o + 2] + Math.cos(this.simTime * 1.1 + phases[i]) * 0.65 * dt;
        if (y < botY) y = topY;
        if (x > bounds.maxX) x -= spanX;
        else if (x < bounds.minX) x += spanX;
        if (z > bounds.maxZ) z -= spanZ;
        else if (z < bounds.minZ) z += spanZ;
        arr[o] = x;
        arr[o + 1] = y;
        arr[o + 2] = z;
      }
      posAttr.needsUpdate = true;
    }

    // 3c. Storm lightning flash envelope (outdoor storm alternate weather, Full tier only)
    let lightningTriggered = false;
    if (isFullTier && this.lightningActive && this.dirLight) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.lightningTimer = 5.2 + ((Math.sin(this.simTime * 7.13) + 1) * 2.6);
        lightningTriggered = true;
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
        const pulse =
          this.lightningFlash > 0.65 || (this.lightningFlash > 0.25 && this.lightningFlash < 0.45)
            ? this.lightningFlash
            : this.lightningFlash * 0.2;
        this.dirLight.intensity = this.baseDirIntensity + pulse * 2.4;
        if (this.scene.background) {
          this._tmpColor.copy(this.baseBgColor);
          this._tmpColor2.setHex(0xd6e8ff);
          this.scene.background.copy(this._tmpColor.lerp(this._tmpColor2, pulse * 0.35));
        }
      } else {
        this.dirLight.intensity = this.baseDirIntensity;
      }
    }

    // 4. Drifting low-lying quarry / factory mist (Full tier only)
    if (isFullTier && this.mistPoints) {
      const posAttr = this.mistPoints.geometry.getAttribute('position');
      const arr = posAttr.array;
      const { drift, bounds } = this.mistPoints.userData;
      const spanX = bounds.maxX - bounds.minX;
      for (let i = 0; i < drift.length; i += 1) {
        const o = i * 3;
        let x = arr[o] + drift[i] * dt;
        if (x > bounds.maxX) x -= spanX;
        arr[o] = x;
      }
      posAttr.needsUpdate = true;
    }

    // 5. Sweeping rooftop wind streaks (Full tier only)
    if (isFullTier && this.windLines) {
      const posAttr = this.windLines.geometry.getAttribute('position');
      const arr = posAttr.array;
      const { speeds, bounds, dirX, dirZ, dx, dz } = this.windLines.userData;
      const spanX = bounds.maxX - bounds.minX;
      const spanZ = bounds.maxZ - bounds.minZ;
      for (let i = 0; i < speeds.length; i += 1) {
        const o = i * 6;
        let x = arr[o] + dirX * speeds[i] * dt;
        let z = arr[o + 2] + dirZ * speeds[i] * dt;
        if (x > bounds.maxX) x -= spanX;
        else if (x < bounds.minX) x += spanX;
        if (z > bounds.maxZ) z -= spanZ;
        else if (z < bounds.minZ) z += spanZ;
        arr[o] = x;
        arr[o + 2] = z;
        arr[o + 3] = x - dx;
        arr[o + 5] = z - dz;
      }
      posAttr.needsUpdate = true;
    }

    // 6. Pooled gate-pass expanding pulse rings
    for (let i = 0; i < this.pulseRings.length; i += 1) {
      const r = this.pulseRings[i];
      if (!r.mesh.visible) continue;
      r.age += dt;
      if (r.age >= r.duration) {
        r.mesh.visible = false;
        continue;
      }
      const u = r.age / r.duration;
      const ease = 1 - Math.pow(1 - u, 3);
      r.mesh.scale.setScalar(0.95 + ease * 1.45);
      r.mat.opacity = (1 - u) * 0.85;
    }

    // 6b. Pooled 3D crash debris InstancedMesh update (zero allocations)
    if (this.debrisInst && this.debrisActiveCount > 0) {
      let alive = 0;
      for (let i = 0; i < this.debrisSlots.length; i += 1) {
        const s = this.debrisSlots[i];
        if (!s.active) continue;
        s.age += dt;
        if (s.age >= s.life) {
          s.active = false;
          this._tmpMat4.compose(
            this._tmpVec3.set(0, -100, 0),
            this._tmpQuat.identity(),
            this._zeroScale
          );
          this.debrisInst.setMatrixAt(i, this._tmpMat4);
          continue;
        }
        alive += 1;
        s.vy -= 14.5 * dt;
        s.px += s.vx * dt;
        s.py += s.vy * dt;
        s.pz += s.vz * dt;
        if (s.py < 0.04) {
          s.py = 0.04;
          s.vy = Math.abs(s.vy) * 0.38;
          s.vx *= 0.72;
          s.vz *= 0.72;
        }
        s.rx += s.avx * dt;
        s.ry += s.avy * dt;
        s.rz += s.avz * dt;

        const shrink = s.scale * Math.max(0.05, 1 - s.age / s.life);
        this._tmpVec3.set(s.px, s.py, s.pz);
        this._tmpEuler.set(s.rx, s.ry, s.rz);
        this._tmpQuat.setFromEuler(this._tmpEuler);
        this._tmpScale.setScalar(shrink);
        this._tmpMat4.compose(this._tmpVec3, this._tmpQuat, this._tmpScale);
        this.debrisInst.setMatrixAt(i, this._tmpMat4);
      }
      this._tmpScale.set(1, 1, 1);
      this.debrisInst.instanceMatrix.needsUpdate = true;
      this.debrisActiveCount = alive;
    }

    // 7. Animated moving environment pieces + dynamic colliders
    for (let i = 0; i < this.movers.length; i += 1) {
      const m = this.movers[i];
      if (m.type === 'fan') {
        m.obj.rotation[m.axis] += m.speed * dt;
      } else if (m.type === 'spinY') {
        m.obj.rotation.y += m.speed * dt;
      } else if (m.type === 'sign') {
        m.obj.rotation.z = Math.sin(this.simTime * m.swayFreq + m.phase) * m.swayAmp;
      } else if (m.type === 'craneTrolley') {
        const x = m.origin[0] + Math.sin(this.simTime * m.speed) * m.span;
        m.obj.position.x = x;
        if (m.collider) {
          m.collider.minX = x - 1.1;
          m.collider.maxX = x + 1.1;
          m.collider.minY = m.origin[1] - 4.7;
          m.collider.maxY = m.origin[1] + 0.6;
          m.collider.minZ = m.origin[2] - 1.3;
          m.collider.maxZ = m.origin[2] + 1.3;
        }
      } else if (m.type === 'craneJib') {
        m.obj.rotation.y = m.baseAngle + Math.sin(this.simTime * m.speed) * m.sweepArc;
      } else if (m.type === 'monorail') {
        m.posX += m.dir * m.speed * dt;
        if (m.posX > m.maxX) {
          m.posX = m.maxX;
          m.dir = -1;
        } else if (m.posX < m.minX) {
          m.posX = m.minX;
          m.dir = 1;
        }
        m.obj.position.x = m.posX;
        if (m.collider) {
          const halfL = m.length * 0.5;
          m.collider.minX = m.posX - halfL;
          m.collider.maxX = m.posX + halfL;
          m.collider.minY = m.y - 0.95;
          m.collider.maxY = m.y + 0.95;
          m.collider.minZ = m.z - 1.15;
          m.collider.maxZ = m.z + 1.15;
        }
      } else if (m.type === 'traffic') {
        for (let v = 0; v < m.vehicles.length; v += 1) {
          const veh = m.vehicles[v];
          veh.pos += veh.dir * veh.speed * dt;
          const span = veh.max - veh.min;
          if (veh.pos > veh.max) veh.pos -= span;
          else if (veh.pos < veh.min) veh.pos += span;

          if (veh.axis === 'z') {
            this._tmpVec3.set(veh.fixed, veh.y, veh.pos);
            this._tmpQuat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, veh.dir > 0 ? 0 : Math.PI);
          } else {
            this._tmpVec3.set(veh.pos, veh.y, veh.fixed);
            this._tmpQuat.setFromAxisAngle(
              THREE.Object3D.DEFAULT_UP,
              veh.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5
            );
          }
          this._tmpMat4.compose(this._tmpVec3, this._tmpQuat, this._tmpScale);
          m.bodyInst.setMatrixAt(v, this._tmpMat4);
          m.glowInst.setMatrixAt(v, this._tmpMat4);
        }
        m.bodyInst.instanceMatrix.needsUpdate = true;
        m.glowInst.instanceMatrix.needsUpdate = true;
      } else if (m.type === 'patrolDrone') {
        const a = this.simTime * m.def.speed;
        const px = m.def.center[0] + Math.cos(a) * m.def.rx;
        const pz = m.def.center[2] + Math.sin(a) * m.def.rz;
        const py = m.def.y + Math.sin(a * 2.2) * 0.7;
        m.obj.position.set(px, py, pz);
        m.obj.rotation.y = -a;
      } else if (m.type === 'soaringBird') {
        const a = this.simTime * m.def.speed;
        const px = m.def.center[0] + Math.cos(a) * m.def.rx;
        const pz = m.def.center[2] + Math.sin(a) * m.def.rz;
        const py = m.def.y + Math.sin(a * 1.6) * 1.4;
        m.obj.position.set(px, py, pz);
        m.obj.rotation.y = -a + (m.def.speed > 0 ? 0 : Math.PI);
        m.obj.rotation.z = m.def.speed > 0 ? 0.24 : -0.24;
      }
    }
    return { lightningTriggered };
  }
}
