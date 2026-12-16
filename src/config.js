// Central tunable configuration for Whoop Sim.

export const ROOM = {
  width: 12.0,  // X: -6.0 to +6.0
  height: 3.5,  // Y:  0.0 to +3.5
  depth: 8.0,   // Z: -4.0 to +4.0
};

export const LAUNCH_PAD = {
  x: -4.0,
  y: 0.085,
  z: 2.75,
  yaw: 0.0, // Facing -Z straight toward Gate 1
};

export const PHYSICS = {
  fixedDt: 1 / 120,
  maxFrameDt: 0.05,
  gravity: 9.81,
  mass: 0.032,          // 32 g tinywhoop
  radius: 0.085,        // 75 mm ducted frame bounding sphere

  // Quadratic throttle curve: f(t) = a*t + b*t^2 in units of g
  // f(0.00) = 0.00 g, f(0.50) = 0.866 g (DualSense center), f(0.55) = 1.00 g (hover), f(1.00) = 2.60 g
  thrustLinear: 0.8626,
  thrustQuadratic: 1.7374,

  // Aerodynamic drag tuned for realistic indoor whoop speed (roughly 5 to 7.5 m/s)
  linearDrag: 0.52,
  quadraticDrag: 0.24,

  // Motor / PID angular response lag (seconds) and passive damping
  rateResponseTau: 0.032,
  angularDamping: 2.2,
  tumbleAngularDamping: 1.35,

  // Betaflight Actual Rates defaults (deg/s)
  rates: {
    pitchRollCenter: 220,
    pitchRollMax: 600,
    pitchRollExpo: 0.25,
    yawCenter: 160,
    yawMax: 400,
    yawExpo: 0.25,
  },

  // Angle mode self-leveling parameters
  angle: {
    maxTiltDeg: 45,
    expo: 0.15,
    levelKp: 8.5,
    maxCorrectionDegPerSec: 460,
  },

  // Collision and crash response
  collision: {
    restitution: 0.28,
    tangentialFriction: 0.62,
    tumbleSpeedThreshold: 1.8,
    crashFloorSpeed: 2.7,
    tumbleImpulseScale: 4.8,
    tumbleDuration: 0.42,
    autoResetDelay: 1.4,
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
  chaseDistance: 1.15,
  chaseHeight: 0.42,
  chaseLerp: 8.5,

  orbitFov: 60,
  orbitDefaultPos: { x: 0.0, y: 5.8, z: 7.4 },
  orbitDefaultTarget: { x: 0.0, y: 1.0, z: -0.2 },
};

export const OBSTACLES = [
  {
    id: 'sofa',
    label: 'Sofa',
    center: [-1.2, 0.42, -2.5],
    size: [3.2, 0.84, 1.05],
    color: 0x262d3a,
  },
  {
    id: 'sofa-back',
    label: 'Sofa Back',
    center: [-1.2, 0.68, -2.92],
    size: [3.2, 0.44, 0.22],
    color: 0x2b3342,
  },
  {
    id: 'coffee-table',
    label: 'Coffee Table',
    center: [-1.2, 0.23, -0.55],
    size: [1.6, 0.46, 0.85],
    color: 0x322b26,
  },
  {
    id: 'media-console',
    label: 'Media Console',
    center: [-0.8, 0.32, 3.45],
    size: [2.6, 0.64, 0.65],
    color: 0x272a30,
  },
  {
    id: 'column-1',
    label: 'Column',
    center: [1.6, 1.75, -0.4],
    size: [0.48, 3.5, 0.48],
    color: 0x2f3644,
  },
  {
    id: 'island',
    label: 'Island Counter',
    center: [3.8, 0.48, 0.8],
    size: [1.2, 0.96, 2.4],
    color: 0x2a313b,
  },
  {
    id: 'bookshelf',
    label: 'Bookshelf',
    center: [3.8, 1.15, -3.65],
    size: [2.2, 2.3, 0.55],
    color: 0x2b2826,
  },
  {
    id: 'credenza',
    label: 'Side Credenza',
    center: [-5.55, 0.4, -0.6],
    size: [0.75, 0.8, 1.8],
    color: 0x2a2f38,
  },
];

export const GATE_SPEC = {
  innerWidth: 1.25,
  innerHeight: 1.15,
  frameThickness: 0.075,
  frameDepth: 0.09,
};

// 7-gate continuous indoor loop; normals point in the required travel direction.
export const GATES = [
  { id: 1, pos: [-4.0, 1.15, 0.4],  normal: [0.0, 0.0, -1.0] },
  { id: 2, pos: [-3.4, 1.35, -2.4], normal: [0.707, 0.0, -0.707] },
  { id: 3, pos: [-0.6, 1.85, -2.5], normal: [1.0, 0.0, 0.0] },
  { id: 4, pos: [3.2, 1.55, -2.1],  normal: [0.6, 0.0, 0.8] },
  { id: 5, pos: [3.8, 1.80, 0.8],   normal: [0.0, 0.0, 1.0] },
  { id: 6, pos: [2.0, 1.15, 2.75],  normal: [-0.85, 0.0, 0.52] },
  { id: 7, pos: [-1.2, 1.15, 1.55], normal: [-0.92, 0.0, 0.39] },
];
