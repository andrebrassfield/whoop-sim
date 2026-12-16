// Four distinct, hand-authored procedural FPV maps for Whoop Sim v2:
//   1. Neon Bando: freestyle warehouse, graffiti-color gates, ramps, central spine.
//   2. Gym Whoop Nationals: basketball court, bleachers, tight gaps, netting.
//   3. Moonlit Rooftops: night rooftop circuit, AC units, antennae, city skyline, wind.
//   4. Abandoned Factory: catwalks, pipes, conveyor tunnel, light shafts, indoor-outdoor flow.
// Every map ships 1 primary race course (9-10 directed checkpoints) + a free-flight spawn.

function box(id, group, center, size, rot = null) {
  return { id, group, center, size, rot };
}

function buildNeonBando() {
  const solids = [
    // Central spine: 3 thick concrete piers + upper continuous spine beam -> 2 huge carve archways!
    box('spine-pier-n', 'concrete', [0, 2.5, -5.5], [1.8, 5.0, 1.6]),
    box('spine-pier-c', 'concrete', [0, 2.5, 0.0], [1.8, 5.0, 1.6]),
    box('spine-pier-s', 'concrete', [0, 2.5, 5.5], [1.8, 5.0, 1.6]),
    box('spine-beam', 'concrete', [0, 5.6, 0.0], [2.1, 1.2, 13.4]),
    box('spine-neon-n', 'accentCyan', [0, 6.26, -3.2], [2.2, 0.14, 5.6]),
    box('spine-neon-s', 'accentMagenta', [0, 6.26, 3.2], [2.2, 0.14, 5.6]),

    // West freestyle ramp (stepped wedge to skim or power-loop)
    box('ramp-w-1', 'concrete', [-10.0, 0.4, 0.4], [3.6, 0.8, 2.2]),
    box('ramp-w-2', 'concrete', [-10.0, 0.9, -1.3], [3.6, 1.8, 2.0]),
    box('ramp-w-lip', 'accentLime', [-10.0, 1.86, -2.2], [3.6, 0.12, 0.3]),

    // East freestyle ramp
    box('ramp-e-1', 'concrete', [10.0, 0.4, -0.4], [3.6, 0.8, 2.2]),
    box('ramp-e-2', 'concrete', [10.0, 0.9, 1.3], [3.6, 1.8, 2.0]),
    box('ramp-e-lip', 'accentAmber', [10.0, 1.86, 2.2], [3.6, 0.12, 0.3]),

    // Shipping containers / warehouse crates with graffiti bands
    box('cont-nw', 'containerA', [-14.2, 1.4, -8.5], [4.8, 2.8, 2.6]),
    box('cont-nw-stripe', 'accentMagenta', [-14.2, 2.2, -7.15], [4.2, 0.22, 0.12]),
    box('cont-ne', 'containerB', [14.2, 1.4, -8.5], [4.8, 2.8, 2.6]),
    box('cont-ne-stripe', 'accentCyan', [14.2, 2.2, -7.15], [4.2, 0.22, 0.12]),
    box('cont-se', 'containerA', [14.4, 1.4, 8.2], [4.4, 2.8, 2.6]),
    box('cont-se-top', 'containerB', [14.4, 3.7, 8.2], [3.6, 1.8, 2.2]),
    box('cont-sw', 'containerB', [-15.2, 1.2, 6.2], [2.4, 2.4, 4.4]),

    // Structural columns flanking outer bays
    box('col-w1', 'steel', [-6.4, 6.0, -9.8], [0.65, 12.0, 0.65]),
    box('col-e1', 'steel', [6.4, 6.0, -9.8], [0.65, 12.0, 0.65]),
    box('col-w2', 'steel', [-6.4, 6.0, 9.8], [0.65, 12.0, 0.65]),
    box('col-e2', 'steel', [6.4, 6.0, 9.8], [0.65, 12.0, 0.65]),

    // Overhead warehouse roof rafters (high enough for clean vertical play)
    box('rafter-1', 'steel', [0, 11.1, -9.5], [35.6, 0.45, 0.45]),
    box('rafter-2', 'steel', [0, 11.1, -3.2], [35.6, 0.45, 0.45]),
    box('rafter-3', 'steel', [0, 11.1, 3.2], [35.6, 0.45, 0.45]),
    box('rafter-4', 'steel', [0, 11.1, 9.5], [35.6, 0.45, 0.45]),
  ];

  const glowLights = [
    { pos: [-10, 10.6, -6], color: 0x2ee6c5, scale: 3.4 },
    { pos: [10, 10.6, -6], color: 0xff3d8b, scale: 3.4 },
    { pos: [-10, 10.6, 6], color: 0xa3ff3d, scale: 3.2 },
    { pos: [10, 10.6, 6], color: 0xffaa2b, scale: 3.2 },
    { pos: [0, 7.2, 0], color: 0x2ee6c5, scale: 3.8 },
  ];

  return {
    id: 'neon-bando',
    name: 'Neon Bando',
    shortName: 'BANDO',
    subtitle: 'Freestyle warehouse, graffiti gates, ramps, and a central concrete spine.',
    bounds: { minX: -18, maxX: 18, minY: 0, maxY: 12, minZ: -13, maxZ: 13 },
    openCeiling: false,
    wind: null,
    atmosphere: {
      bg: 0x0b0e17,
      fogColor: 0x0b0e17,
      fogNear: 16,
      fogFar: 58,
      hemiSky: 0xa8c0f0,
      hemiGround: 0x242236,
      hemiIntensity: 1.05,
      dirColor: 0xeaf2ff,
      dirIntensity: 1.0,
      dirPos: [12, 11, 8],
      dustColor: 0x7be0ff,
      dustCount: 200,
    },
    floorStyle: 'bando',
    wallStyle: 'bando',
    palette: {
      concrete: { color: 0x242a38, roughness: 0.85, metalness: 0.08 },
      steel: { color: 0x1b202b, roughness: 0.55, metalness: 0.5 },
      containerA: { color: 0x2c2038, roughness: 0.72, metalness: 0.18 },
      containerB: { color: 0x1a303a, roughness: 0.72, metalness: 0.18 },
      accentCyan: { color: 0x2ee6c5, emissive: 0x1bb89e, emissiveIntensity: 1.0, roughness: 0.3 },
      accentMagenta: { color: 0xff3d8b, emissive: 0xc92266, emissiveIntensity: 1.0, roughness: 0.3 },
      accentLime: { color: 0xa3ff3d, emissive: 0x6ac41c, emissiveIntensity: 0.9, roughness: 0.3 },
      accentAmber: { color: 0xffaa2b, emissive: 0xc97b14, emissiveIntensity: 0.9, roughness: 0.3 },
    },
    solids,
    glowLights,
    gateSpec: { innerWidth: 2.5, innerHeight: 2.15, frameThickness: 0.12, frameDepth: 0.15 },
    gateColors: [0x2ee6c5, 0xff3d8b, 0xa3ff3d, 0xffaa2b],
    launchPad: { x: -12.0, y: 0, z: 10.2, yaw: 0 },
    freeSpawn: { x: 0.0, y: 0, z: 10.2, yaw: 0 },
    orbitDefaultPos: { x: 0, y: 15.5, z: 19.0 },
    orbitDefaultTarget: { x: 0, y: 2.2, z: 0 },
    // 9-gate continuous freestyle circuit
    gates: [
      { id: 1, pos: [-12.0, 2.0, 4.2], normal: [0, 0, -1] },
      { id: 2, pos: [-10.0, 3.6, -2.5], normal: [0.22, 0.08, -0.97] },
      { id: 3, pos: [-7.4, 4.4, -8.8], normal: [0.85, 0, -0.52] },
      { id: 4, pos: [0.0, 8.0, -8.2], normal: [0.96, 0, 0.28] },
      { id: 5, pos: [9.4, 4.6, -5.4], normal: [0.28, -0.08, 0.95] },
      { id: 6, pos: [9.6, 3.3, 2.6], normal: [-0.28, 0, 0.96] },
      { id: 7, pos: [4.6, 2.4, 6.2], normal: [-0.88, 0, -0.47] },
      { id: 8, pos: [0.0, 2.4, 2.75], normal: [-1.0, 0, 0.0] },
      { id: 9, pos: [-6.4, 2.2, 7.6], normal: [-0.88, 0, 0.47] },
    ],
  };
}

function buildGymWhoop() {
  const solids = [
    // Stepped wooden bleachers along North sideline
    box('bleach-n-1', 'bleacher', [0, 0.35, -7.8], [22.0, 0.7, 0.9]),
    box('bleach-n-2', 'bleacher', [0, 0.75, -8.6], [22.0, 1.5, 0.9]),
    box('bleach-n-3', 'bleacher', [0, 1.15, -9.4], [22.0, 2.3, 0.9]),

    // Stepped wooden bleachers along South sideline
    box('bleach-s-1', 'bleacher', [0, 0.35, 7.8], [22.0, 0.7, 0.9]),
    box('bleach-s-2', 'bleacher', [0, 0.75, 8.6], [22.0, 1.5, 0.9]),
    box('bleach-s-3', 'bleacher', [0, 1.15, 9.4], [22.0, 2.3, 0.9]),

    // West basketball hoop assembly (fly under the glass!)
    box('hoop-w-base', 'hoopPost', [-14.0, 1.4, 0], [0.8, 2.8, 0.8]),
    box('hoop-w-arm', 'hoopPost', [-13.3, 3.2, 0], [1.5, 0.25, 0.25]),
    box('hoop-w-board', 'backboard', [-12.5, 3.5, 0], [0.1, 1.15, 1.85]),
    box('hoop-w-rim', 'rim', [-12.15, 3.05, 0], [0.55, 0.08, 0.55]),

    // East basketball hoop assembly
    box('hoop-e-base', 'hoopPost', [14.0, 1.4, 0], [0.8, 2.8, 0.8]),
    box('hoop-e-arm', 'hoopPost', [13.3, 3.2, 0], [1.5, 0.25, 0.25]),
    box('hoop-e-board', 'backboard', [12.5, 3.5, 0], [0.1, 1.15, 1.85]),
    box('hoop-e-rim', 'rim', [12.15, 3.05, 0], [0.55, 0.08, 0.55]),

    // Nationals foam hurdles / course dividers (create tight whoop lines)
    box('hurdle-w', 'divider', [-6.0, 0.45, 0.6], [0.35, 0.9, 2.8]),
    box('hurdle-e', 'divider', [5.6, 0.45, -1.0], [0.35, 0.9, 2.6]),
    box('hurdle-c', 'divider', [0.0, 0.45, 1.8], [2.4, 0.9, 0.35]),

    // Overhead gym roof trusses
    box('truss-1', 'truss', [-9.0, 8.8, 0], [0.35, 0.5, 19.6]),
    box('truss-2', 'truss', [-3.0, 8.8, 0], [0.35, 0.5, 19.6]),
    box('truss-3', 'truss', [3.0, 8.8, 0], [0.35, 0.5, 19.6]),
    box('truss-4', 'truss', [9.0, 8.8, 0], [0.35, 0.5, 19.6]),

    // Scoreboards mounted high on north/south walls
    box('score-n', 'hoopPost', [0, 6.2, -9.85], [4.2, 1.5, 0.2]),
    box('score-s', 'hoopPost', [0, 6.2, 9.85], [4.2, 1.5, 0.2]),
  ];

  // Translucent safety netting panels shielding the bleachers
  const nets = [
    { pos: [0, 2.1, -7.25], size: [22.4, 2.8], rotY: 0 },
    { pos: [0, 2.1, 7.25], size: [22.4, 2.8], rotY: Math.PI },
  ];

  const glowLights = [
    { pos: [-9, 8.3, -4], color: 0xf4f8ff, scale: 3.0 },
    { pos: [0, 8.3, -4], color: 0xf4f8ff, scale: 3.0 },
    { pos: [9, 8.3, -4], color: 0xf4f8ff, scale: 3.0 },
    { pos: [-9, 8.3, 4], color: 0xf4f8ff, scale: 3.0 },
    { pos: [0, 8.3, 4], color: 0xf4f8ff, scale: 3.0 },
    { pos: [9, 8.3, 4], color: 0xf4f8ff, scale: 3.0 },
  ];

  return {
    id: 'gym-whoop',
    name: 'Gym Whoop Nationals',
    shortName: 'GYM',
    subtitle: 'Hardwood court, bleachers, safety netting, and tight nationals whoop gaps.',
    bounds: { minX: -15, maxX: 15, minY: 0, maxY: 9.5, minZ: -10, maxZ: 10 },
    openCeiling: false,
    wind: null,
    atmosphere: {
      bg: 0x111520,
      fogColor: 0x121724,
      fogNear: 16,
      fogFar: 48,
      hemiSky: 0xe6effc,
      hemiGround: 0x4a3824,
      hemiIntensity: 0.92,
      dirColor: 0xfff8eb,
      dirIntensity: 0.9,
      dirPos: [8, 9, 5],
      dustColor: 0xf0e4c8,
      dustCount: 140,
    },
    floorStyle: 'gym',
    wallStyle: 'gym',
    palette: {
      bleacher: { color: 0x6b4c2d, roughness: 0.72, metalness: 0.05 },
      hoopPost: { color: 0x1b2436, roughness: 0.55, metalness: 0.3 },
      backboard: { color: 0xcfe4ff, roughness: 0.18, metalness: 0.1 },
      rim: { color: 0xf05a28, emissive: 0x661a05, emissiveIntensity: 0.4, roughness: 0.35 },
      divider: { color: 0x20324a, roughness: 0.65, metalness: 0.1 },
      truss: { color: 0x2c3442, roughness: 0.6, metalness: 0.45 },
    },
    solids,
    nets,
    glowLights,
    gateSpec: { innerWidth: 1.6, innerHeight: 1.38, frameThickness: 0.085, frameDepth: 0.11 },
    gateColors: [0x2ee6c5, 0xf5c542, 0x4ca8ff, 0xff6b4a],
    launchPad: { x: -9.5, y: 0, z: 4.6, yaw: -Math.PI * 0.5 },
    freeSpawn: { x: 0.0, y: 0, z: 0.0, yaw: -Math.PI * 0.5 },
    orbitDefaultPos: { x: 0, y: 12.5, z: 15.5 },
    orbitDefaultTarget: { x: 0, y: 1.8, z: 0 },
    // 10-gate tight technical whoop nationals course
    gates: [
      { id: 1, pos: [-5.5, 1.35, 4.6], normal: [1, 0, 0] },
      { id: 2, pos: [0.0, 1.45, 4.2], normal: [0.95, 0, -0.31] },
      { id: 3, pos: [6.0, 1.8, 3.2], normal: [0.92, 0, -0.38] },
      { id: 4, pos: [10.0, 1.45, 0.0], normal: [0, 0, -1] },
      { id: 5, pos: [7.8, 2.2, -4.2], normal: [-0.88, 0, -0.47] },
      { id: 6, pos: [2.4, 1.55, -4.6], normal: [-1, 0, 0] },
      { id: 7, pos: [0.0, 3.1, -1.6], normal: [-0.5, 0, 0.86] },
      { id: 8, pos: [-2.8, 1.3, 0.8], normal: [-0.95, 0, -0.31] },
      { id: 9, pos: [-8.8, 1.9, -2.4], normal: [-0.45, 0, 0.89] },
      { id: 10, pos: [-10.0, 1.45, 1.8], normal: [0.25, 0, 0.97] },
    ],
  };
}

function buildMoonlitRooftops() {
  const solids = [
    // Rooftop perimeter concrete parapets
    box('parapet-n', 'parapet', [0, 0.65, -21.7], [51.6, 1.3, 0.6]),
    box('parapet-s', 'parapet', [0, 0.65, 21.7], [51.6, 1.3, 0.6]),
    box('parapet-w', 'parapet', [-25.7, 0.65, 0], [0.6, 1.3, 43.0]),
    box('parapet-e', 'parapet', [25.7, 0.65, 0], [0.6, 1.3, 43.0]),

    // Central rooftop mechanical penthouse + helipad deck (top at y = 4.2)
    box('penthouse', 'concrete', [-1.5, 2.1, -1.5], [8.2, 4.2, 7.2]),
    box('penthouse-rim', 'accentCyan', [-1.5, 4.24, -1.5], [8.3, 0.1, 7.3]),

    // HVAC / AC chiller units (signature rooftop obstacles)
    box('ac-w1', 'hvac', [-13.0, 1.15, 0.0], [3.0, 2.3, 4.2]),
    box('ac-w2', 'hvac', [-21.5, 1.0, -5.5], [2.8, 2.0, 3.4]),
    box('ac-n1', 'hvac', [-2.5, 1.1, -10.0], [4.0, 2.2, 2.6]),
    box('ac-e1', 'hvac', [10.5, 1.25, 1.5], [3.2, 2.5, 4.4]),
    box('ac-e2', 'hvac', [21.5, 1.0, 8.5], [2.8, 2.0, 3.6]),
    box('ac-s1', 'hvac', [-4.5, 0.95, 15.5], [3.6, 1.9, 2.4]),

    // Elevated Water Tower on 4 slim stilts (fly right under tank at y = 0..6.2!)
    box('wt-leg-1', 'steel', [11.6, 3.2, -12.4], [0.35, 6.4, 0.35]),
    box('wt-leg-2', 'steel', [16.4, 3.2, -12.4], [0.35, 6.4, 0.35]),
    box('wt-leg-3', 'steel', [11.6, 3.2, -7.6], [0.35, 6.4, 0.35]),
    box('wt-leg-4', 'steel', [16.4, 3.2, -7.6], [0.35, 6.4, 0.35]),
    box('wt-tank', 'woodTank', [14.0, 8.4, -10.0], [5.4, 4.0, 5.4]),
    box('wt-cap', 'steel', [14.0, 10.7, -10.0], [4.2, 0.6, 4.2]),

    // Three tall radio / cell antennae towers (avoid or power-loop!)
    box('ant-nw-mast', 'steel', [-19.5, 7.5, -14.5], [0.5, 15.0, 0.5]),
    box('ant-nw-bar1', 'steel', [-19.5, 11.5, -14.5], [3.2, 0.2, 0.2]),
    box('ant-nw-bar2', 'steel', [-19.5, 14.0, -14.5], [2.2, 0.2, 0.2]),

    box('ant-ne-mast', 'steel', [21.0, 7.0, -15.5], [0.5, 14.0, 0.5]),
    box('ant-ne-bar1', 'steel', [21.0, 11.0, -15.5], [2.8, 0.2, 0.2]),

    box('ant-se-mast', 'steel', [20.5, 6.5, -1.5], [0.5, 13.0, 0.5]),
    box('ant-se-bar1', 'steel', [20.5, 10.2, -1.5], [2.6, 0.2, 0.2]),

    // Solar panel racks along south deck
    box('solar-1', 'solar', [4.5, 0.85, 16.5], [4.8, 1.3, 2.2]),
    box('solar-2', 'solar', [12.0, 0.85, 17.5], [4.8, 1.3, 2.2]),
  ];

  const glowLights = [
    { pos: [-19.5, 15.3, -14.5], color: 0xff3b4e, scale: 2.2 },
    { pos: [21.0, 14.3, -15.5], color: 0xff3b4e, scale: 2.2 },
    { pos: [20.5, 13.3, -1.5], color: 0xff3b4e, scale: 2.2 },
    { pos: [-1.5, 4.8, -1.5], color: 0x2ee6c5, scale: 3.4 },
    { pos: [14.0, 11.4, -10.0], color: 0x70a8ff, scale: 2.8 },
  ];

  return {
    id: 'moonlit-rooftops',
    name: 'Moonlit Rooftops',
    shortName: 'ROOFTOPS',
    subtitle: 'Night rooftop circuit, AC units, radio towers, city glow, and wind gusts.',
    bounds: { minX: -26, maxX: 26, minY: 0, maxY: 24, minZ: -22, maxZ: 22 },
    openCeiling: true,
    hasSkyline: true,
    wind: { base: [1.5, 0, -0.8], gustAmp: 1.5, gustFreq: 0.45 },
    atmosphere: {
      bg: 0x080d1c,
      fogColor: 0x0b1328,
      fogNear: 26,
      fogFar: 122,
      hemiSky: 0x86abec,
      hemiGround: 0x1c2234,
      hemiIntensity: 0.95,
      dirColor: 0xc6deff,
      dirIntensity: 1.0,
      dirPos: [-28, 34, -22],
      stars: true,
    },
    floorStyle: 'rooftop',
    wallStyle: 'none',
    palette: {
      parapet: { color: 0x212938, roughness: 0.86, metalness: 0.08 },
      concrete: { color: 0x262f40, roughness: 0.82, metalness: 0.1 },
      hvac: { color: 0x3b475c, roughness: 0.55, metalness: 0.35 },
      steel: { color: 0x242e3e, roughness: 0.48, metalness: 0.55 },
      woodTank: { color: 0x40322b, roughness: 0.8, metalness: 0.1 },
      solar: { color: 0x16294a, roughness: 0.25, metalness: 0.5 },
      accentCyan: { color: 0x2ee6c5, emissive: 0x199c87, emissiveIntensity: 0.9, roughness: 0.3 },
    },
    solids,
    glowLights,
    gateSpec: { innerWidth: 3.3, innerHeight: 2.75, frameThickness: 0.15, frameDepth: 0.18 },
    gateColors: [0x4cc9ff, 0x9b6bff, 0x2ee6c5, 0xff5fa2],
    launchPad: { x: -17.0, y: 0, z: 14.5, yaw: 0 },
    freeSpawn: { x: -1.5, y: 4.3, z: -1.5, yaw: -0.7 },
    orbitDefaultPos: { x: 0, y: 24.0, z: 32.0 },
    orbitDefaultTarget: { x: 0, y: 3.0, z: 0 },
    // 9-gate high-speed rooftop circuit
    gates: [
      { id: 1, pos: [-17.0, 2.8, 5.2], normal: [0, 0, -1] },
      { id: 2, pos: [-15.8, 5.2, -8.2], normal: [0.45, 0.1, -0.88] },
      { id: 3, pos: [-7.2, 7.6, -14.8], normal: [0.95, 0, -0.3] },
      { id: 4, pos: [4.5, 6.2, -13.6], normal: [0.95, -0.1, 0.3] },
      { id: 5, pos: [14.0, 3.2, -10.0], normal: [0.35, 0, 0.93] },
      { id: 6, pos: [16.2, 4.4, 3.2], normal: [-0.25, 0, 0.96] },
      { id: 7, pos: [10.8, 3.2, 13.0], normal: [-0.95, 0, 0.3] },
      { id: 8, pos: [-1.5, 7.4, 4.6], normal: [-0.82, 0, 0.57] },
      { id: 9, pos: [-10.5, 3.0, 12.6], normal: [-0.88, 0, 0.48] },
    ],
  };
}

function buildAbandonedFactory() {
  const solids = [
    // Indoor roof slab covering x: -24..8 (with clerestory skylight openings for light shafts!)
    box('roof-n', 'corrugated', [-8.0, 12.4, -11.5], [32.0, 0.5, 9.0]),
    box('roof-c', 'corrugated', [-8.0, 12.4, 0.5], [32.0, 0.5, 7.2]),
    box('roof-s', 'corrugated', [-8.0, 12.4, 11.5], [32.0, 0.5, 9.0]),

    // Indoor-outdoor divider wall at x = 8 with 2 huge open bay doors (z: -9.5..-1.5 and z: 2.5..11.5)
    box('bay-wall-n', 'corrugated', [8.0, 6.2, -12.8], [0.8, 12.4, 6.4]),
    box('bay-wall-mid', 'corrugated', [8.0, 6.2, 0.5], [0.8, 12.4, 4.0]),
    box('bay-wall-s', 'corrugated', [8.0, 6.2, 13.8], [0.8, 12.4, 4.4]),
    box('bay-header-n', 'steel', [8.0, 10.0, -5.5], [1.0, 4.8, 8.2]),
    box('bay-header-s', 'steel', [8.0, 10.0, 7.0], [1.0, 4.8, 9.2]),

    // Conveyor Tunnel along z = -5.5 (x: -16..2): open 4.4m wide x 3.6m tall interior!
    box('conv-belt', 'conveyor', [-7.0, 0.45, -5.5], [18.0, 0.9, 2.2]),
    box('conv-wall-n', 'rust', [-7.0, 2.3, -8.1], [18.0, 4.6, 0.45]),
    box('conv-wall-s', 'rust', [-7.0, 2.3, -2.9], [18.0, 4.6, 0.45]),
    box('conv-roof', 'steel', [-7.0, 4.75, -5.5], [18.2, 0.45, 5.65]),

    // Elevated Catwalk along z = 6.5 (x: -18..4, deck at y = 6.1)
    box('cat-deck', 'steel', [-7.0, 6.1, 6.5], [22.0, 0.35, 3.2]),
    box('cat-rail-n', 'rust', [-7.0, 6.75, 4.98], [22.0, 0.14, 0.14]),
    box('cat-rail-s', 'rust', [-7.0, 6.75, 8.02], [22.0, 0.14, 0.14]),
    box('cat-col-1', 'steel', [-16.0, 3.0, 5.1], [0.45, 6.0, 0.45]),
    box('cat-col-2', 'steel', [-6.0, 3.0, 5.1], [0.45, 6.0, 0.45]),
    box('cat-col-3', 'steel', [3.0, 3.0, 5.1], [0.45, 6.0, 0.45]),
    box('cat-col-4', 'steel', [-16.0, 3.0, 7.9], [0.45, 6.0, 0.45]),
    box('cat-col-5', 'steel', [3.0, 3.0, 7.9], [0.45, 6.0, 0.45]),

    // Overhead industrial pipe runs spanning the hall
    box('pipe-1', 'pipe', [-11.5, 9.2, 0.0], [0.85, 0.85, 29.0]),
    box('pipe-2', 'pipe', [-13.0, 8.4, 0.0], [0.65, 0.65, 29.0]),
    box('pipe-3', 'pipe', [-2.0, 9.6, -1.0], [0.75, 0.75, 28.0]),

    // Outdoor yard steel silos & loading dock (x: 8..24)
    box('silo-n', 'rust', [13.2, 5.0, -10.8], [4.2, 10.0, 4.2]),
    box('silo-s', 'rust', [13.2, 4.5, 12.2], [3.8, 9.0, 3.8]),
    box('yard-crate', 'concrete', [21.5, 1.4, 1.5], [2.8, 2.8, 5.2]),
    box('yard-wall-e', 'corrugated', [23.7, 3.2, 0], [0.6, 6.4, 31.6]),
    box('yard-wall-n', 'corrugated', [16.0, 3.2, -15.7], [15.6, 6.4, 0.6]),
    box('yard-wall-s', 'corrugated', [16.0, 3.2, 15.7], [15.6, 6.4, 0.6]),
  ];

  // Dusty amber volumetric-style light shafts streaming from clerestory roof gaps
  const lightShafts = [
    { pos: [-12.0, 6.2, -5.0], rotZ: -0.22, radiusTop: 1.0, radiusBot: 2.8, height: 12.8 },
    { pos: [-4.0, 6.2, -4.5], rotZ: -0.22, radiusTop: 1.0, radiusBot: 2.8, height: 12.8 },
    { pos: [-9.0, 6.2, 5.8], rotZ: -0.22, radiusTop: 1.1, radiusBot: 3.0, height: 12.8 },
    { pos: [1.0, 6.2, 5.8], rotZ: -0.22, radiusTop: 1.1, radiusBot: 3.0, height: 12.8 },
  ];

  const glowLights = [
    { pos: [-12, 4.2, -5.5], color: 0xffb347, scale: 2.6 },
    { pos: [-2, 4.2, -5.5], color: 0xffb347, scale: 2.6 },
    { pos: [8, 7.2, -5.5], color: 0xffe0a8, scale: 3.8 },
    { pos: [8, 7.2, 6.8], color: 0xffe0a8, scale: 3.8 },
    { pos: [-6, 11.4, 6.5], color: 0xffb347, scale: 3.4 },
  ];

  return {
    id: 'abandoned-factory',
    name: 'Abandoned Factory',
    shortName: 'FACTORY',
    subtitle: 'Conveyor tunnel, catwalks, pipes, dusty light shafts, indoor-outdoor flow.',
    bounds: { minX: -24, maxX: 24, minY: 0, maxY: 14, minZ: -16, maxZ: 16 },
    openCeiling: true, // Outdoor yard is open sky; indoor hall has its own roof slabs
    indoorBounds: { minX: -24, maxX: 8, height: 12.4 },
    wind: { base: [0.55, 0, 0.2], gustAmp: 0.4, gustFreq: 0.3 },
    atmosphere: {
      bg: 0x1c1a20,
      fogColor: 0x221e22,
      fogNear: 20,
      fogFar: 78,
      hemiSky: 0xffe4b8,
      hemiGround: 0x3b322b,
      hemiIntensity: 1.15,
      dirColor: 0xffd89e,
      dirIntensity: 1.15,
      dirPos: [22, 16, 6],
      dustColor: 0xffd79a,
      dustCount: 220,
    },
    floorStyle: 'factory',
    wallStyle: 'factory',
    palette: {
      concrete: { color: 0x302e2c, roughness: 0.88, metalness: 0.08 },
      corrugated: { color: 0x2b2d34, roughness: 0.78, metalness: 0.25 },
      steel: { color: 0x232830, roughness: 0.52, metalness: 0.55 },
      rust: { color: 0x523426, roughness: 0.82, metalness: 0.25 },
      pipe: { color: 0x454e58, roughness: 0.45, metalness: 0.5 },
      conveyor: { color: 0x1b1d22, roughness: 0.9, metalness: 0.15 },
    },
    solids,
    lightShafts,
    glowLights,
    gateSpec: { innerWidth: 2.9, innerHeight: 2.4, frameThickness: 0.14, frameDepth: 0.16 },
    gateColors: [0xffaa3b, 0x2ee6c5, 0xff6b4a, 0xe8d05a],
    launchPad: { x: -20.0, y: 0, z: -5.5, yaw: -Math.PI * 0.5 },
    freeSpawn: { x: 16.0, y: 0, z: 1.5, yaw: Math.PI * 0.5 },
    orbitDefaultPos: { x: 2.0, y: 19.0, z: 26.0 },
    orbitDefaultTarget: { x: 0, y: 2.8, z: 0 },
    // 9-gate indoor-outdoor industrial flow circuit
    gates: [
      { id: 1, pos: [-14.0, 2.7, -5.5], normal: [1, 0, 0] },
      { id: 2, pos: [-2.0, 2.7, -5.5], normal: [1, 0, 0] },
      { id: 3, pos: [8.0, 3.6, -5.5], normal: [1, 0, 0] },
      { id: 4, pos: [17.4, 4.8, -4.0], normal: [0.22, 0, 0.97] },
      { id: 5, pos: [17.4, 5.4, 7.5], normal: [-0.85, 0, 0.52] },
      { id: 6, pos: [8.0, 5.0, 6.8], normal: [-1, 0, 0] },
      { id: 7, pos: [-4.0, 8.4, 6.5], normal: [-1, 0, 0] },
      { id: 8, pos: [-20.2, 5.4, 5.0], normal: [-0.2, -0.18, -0.96] },
      { id: 9, pos: [-19.6, 2.6, -0.4], normal: [0.32, 0, -0.95] },
    ],
  };
}

export const MAPS = {
  'neon-bando': buildNeonBando(),
  'gym-whoop': buildGymWhoop(),
  'moonlit-rooftops': buildMoonlitRooftops(),
  'abandoned-factory': buildAbandonedFactory(),
};

export const MAP_ORDER = ['neon-bando', 'gym-whoop', 'moonlit-rooftops', 'abandoned-factory'];

export function getMapDef(id) {
  return MAPS[id] || MAPS['neon-bando'];
}
