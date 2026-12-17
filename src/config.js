// Central tunable configuration for Whoop Sim v3.
// Preserves v1/v2 proven defaults for the 75mm Whoop class and adds battery sag
// profiles, medal multipliers, and v3 feature defaults.

export const PHYSICS = {
  fixedDt: 1 / 120,
  maxFrameDt: 0.05,
  gravity: 9.81,

  // Collision and crash response (shared baseline; scaled subtly by class)
  collision: {
    restitution: 0.28,
    tangentialFriction: 0.62,
    tumbleSpeedThreshold: 1.8,
    crashFloorSpeed: 2.7,
    tumbleImpulseScale: 4.8,
    tumbleDuration: 0.42,
    autoResetDelay: 1.15,
  },
};

export const INPUT = {
  deadzone: 0.06,
  kbThrottleHover: 0.545,
  kbThrottleRiseRate: 1.85,
  kbThrottleFallRate: 1.95,
  kbThrottleReturnRate: 1.4,
  kbStickRampRate: 9.5,
};

export const CAMERA = {
  fpvFov: 120,
  fpvUptiltDeg: 25,
  fpvOffset: { x: 0, y: 0.028, z: -0.042 },
  fpvBuzzAmpPos: 0.0022,
  fpvBuzzAmpRot: 0.0065,

  chaseFov: 78,
  chaseDistance: 1.35,
  chaseHeight: 0.48,
  chaseLerp: 8.5,

  orbitFov: 60,
  photoFov: 65,
};

// Three selectable drone classes, each with real flight tuning, drag, tilt, battery, and audio character.
export const DRONE_CLASSES = {
  whoop: {
    id: 'whoop',
    name: '75mm Whoop',
    shortName: 'WHOOP',
    summary: 'Hover ~55%, gentle rates, ducted frame, 1S LiPo. Best for learning.',
    mass: 0.032,
    radius: 0.085,
    hoverThrottle: 0.55,
    medalTimeScale: 1.0,
    // Exact v1 quadratic throttle curve: 0.55 -> 1.00 g, 1.00 -> 2.60 g
    thrustLinear: 0.8626,
    thrustQuadratic: 1.7374,
    linearDrag: 0.52,
    quadraticDrag: 0.24,
    rateResponseTau: 0.032,
    angularDamping: 2.2,
    tumbleAngularDamping: 1.35,
    propwashStrength: 0.35,
    crashFloorSpeed: 2.8,
    tumbleSpeedThreshold: 1.9,
    battery: {
      cells: 1,
      fullCellV: 4.35,
      nominalCellV: 3.85,
      lowCellV: 3.45,
      emptyCellV: 3.25,
      sagPerThrottleV: 0.38,
      drainSeconds: 210,
    },
    rates: {
      pitchRollCenter: 220,
      pitchRollMax: 600,
      pitchRollExpo: 0.25,
      yawCenter: 160,
      yawMax: 400,
      yawExpo: 0.25,
    },
    angle: {
      maxTiltDeg: 45,
      expo: 0.15,
      levelKp: 8.5,
      maxCorrectionDegPerSec: 460,
    },
    camera: {
      fpvFov: 120,
      fpvUptiltDeg: 25,
      fpvOffset: { x: 0, y: 0.028, z: -0.042 },
      buzzAmpPos: 0.0022,
      buzzAmpRot: 0.0065,
      chaseDistance: 1.2,
      chaseHeight: 0.42,
    },
    audio: {
      baseHz: 175,
      spanHz: 540,
      harmMult: 2.04,
      subMult: 0.5,
      filterBaseHz: 620,
      filterSpanHz: 780,
      filterQ: 1.5,
      waveA: 'sawtooth',
      waveB: 'triangle',
      gainScale: 0.95,
    },
    visual: {
      accent: 0x2ee6c5,
      scale: 1.0,
    },
  },

  toothpick: {
    id: 'toothpick',
    name: '3-Inch Toothpick',
    shortName: 'TOOTHPICK',
    summary: 'Mid thrust-to-weight (hover ~42%), snappier acro rates, 4S LiPo.',
    mass: 0.11,
    radius: 0.115,
    hoverThrottle: 0.42,
    medalTimeScale: 0.78,
    // 0.42 -> 1.00 g, 1.00 -> 4.10 g
    thrustLinear: 1.15,
    thrustQuadratic: 2.95,
    linearDrag: 0.36,
    quadraticDrag: 0.145,
    rateResponseTau: 0.024,
    angularDamping: 2.8,
    tumbleAngularDamping: 1.45,
    propwashStrength: 0.55,
    crashFloorSpeed: 3.4,
    tumbleSpeedThreshold: 2.2,
    battery: {
      cells: 4,
      fullCellV: 4.2,
      nominalCellV: 3.8,
      lowCellV: 3.45,
      emptyCellV: 3.25,
      sagPerThrottleV: 0.44,
      drainSeconds: 260,
    },
    rates: {
      pitchRollCenter: 260,
      pitchRollMax: 760,
      pitchRollExpo: 0.3,
      yawCenter: 200,
      yawMax: 520,
      yawExpo: 0.25,
    },
    angle: {
      maxTiltDeg: 52,
      expo: 0.15,
      levelKp: 9.4,
      maxCorrectionDegPerSec: 540,
    },
    camera: {
      fpvFov: 122,
      fpvUptiltDeg: 30,
      fpvOffset: { x: 0, y: 0.034, z: -0.056 },
      buzzAmpPos: 0.0025,
      buzzAmpRot: 0.0072,
      chaseDistance: 1.5,
      chaseHeight: 0.52,
    },
    audio: {
      baseHz: 132,
      spanHz: 455,
      harmMult: 2.02,
      subMult: 0.5,
      filterBaseHz: 480,
      filterSpanHz: 680,
      filterQ: 1.35,
      waveA: 'sawtooth',
      waveB: 'square',
      gainScale: 1.02,
    },
    visual: {
      accent: 0xf59e42,
      scale: 1.3,
    },
  },

  fiveinch: {
    id: 'fiveinch',
    name: '5-Inch Freestyle',
    shortName: '5-INCH',
    summary: 'High thrust-to-weight (hover ~30%), aggressive acro, 35 deg uptilt, 6S LiPo.',
    mass: 0.62,
    radius: 0.155,
    hoverThrottle: 0.3,
    medalTimeScale: 0.64,
    // 0.30 -> 1.00 g, 1.00 -> 7.66 g
    thrustLinear: 1.48,
    thrustQuadratic: 6.18,
    linearDrag: 0.23,
    quadraticDrag: 0.088,
    rateResponseTau: 0.018,
    angularDamping: 3.3,
    tumbleAngularDamping: 1.6,
    propwashStrength: 0.78,
    crashFloorSpeed: 4.2,
    tumbleSpeedThreshold: 2.6,
    battery: {
      cells: 6,
      fullCellV: 4.2,
      nominalCellV: 3.8,
      lowCellV: 3.45,
      emptyCellV: 3.25,
      sagPerThrottleV: 0.52,
      drainSeconds: 240,
    },
    rates: {
      pitchRollCenter: 320,
      pitchRollMax: 920,
      pitchRollExpo: 0.38,
      yawCenter: 240,
      yawMax: 640,
      yawExpo: 0.3,
    },
    angle: {
      maxTiltDeg: 58,
      expo: 0.18,
      levelKp: 10.2,
      maxCorrectionDegPerSec: 600,
    },
    camera: {
      fpvFov: 125,
      fpvUptiltDeg: 35,
      fpvOffset: { x: 0, y: 0.048, z: -0.078 },
      buzzAmpPos: 0.0029,
      buzzAmpRot: 0.008,
      chaseDistance: 1.85,
      chaseHeight: 0.62,
    },
    audio: {
      baseHz: 88,
      spanHz: 340,
      harmMult: 1.98,
      subMult: 0.5,
      filterBaseHz: 320,
      filterSpanHz: 520,
      filterQ: 1.15,
      waveA: 'sawtooth',
      waveB: 'sawtooth',
      gainScale: 1.12,
    },
    visual: {
      accent: 0xff4d7a,
      scale: 1.72,
    },
  },
};

export const DRONE_CLASS_ORDER = ['whoop', 'toothpick', 'fiveinch'];

export function getDroneClass(id) {
  return DRONE_CLASSES[id] || DRONE_CLASSES.whoop;
}

// Default settings match v1/v2 proven values while enabling v3 cosmetic HUD and ambience.
export const DEFAULT_SETTINGS = {
  mapId: 'neon-bando',
  droneId: 'whoop',
  spawnMode: 'race', // 'race' | 'free'
  weatherMode: 'standard', // 'standard' | 'alternate' (snow or storm on outdoor maps)
  ghostEnabled: true,
  ghostMode: 'both', // 'both' | 'pb' | 'friend' | 'off'
  pitchRollCenter: DRONE_CLASSES.whoop.rates.pitchRollCenter,
  pitchRollMax: DRONE_CLASSES.whoop.rates.pitchRollMax,
  yawMax: DRONE_CLASSES.whoop.rates.yawMax,
  expo: DRONE_CLASSES.whoop.rates.pitchRollExpo,
  cameraFov: DRONE_CLASSES.whoop.camera.fpvFov,
  cameraTilt: DRONE_CLASSES.whoop.camera.fpvUptiltDeg,
  deadzone: INPUT.deadzone,
  invertYaw: false,
  invertPitch: false,
  controllerPreset: 'auto', // 'auto' | 'dualsense' | 'dji-rc2' | 'generic-rc'
  audioVolume: 0.6,
  ambienceVolume: 0.45,
  audioMuted: false,
  showSchool: true,
  hudBatterySag: true,
  hudDistanceStatic: true,
  crashFxEnabled: true,
};
