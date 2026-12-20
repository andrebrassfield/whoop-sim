// Eight hand-authored procedural FPV maps for Whoop Sim v4:
//   1. Neon Bando (indoor warehouse, 18 gates, mezzanine dive, container canyon, fans & signs)
//   2. Gym Whoop Nationals (indoor arena, 18 gates, press box, jumbotron cube, corkscrew)
//   3. Moonlit Rooftops (outdoor twin-tower circuit, 18 gates, skybridge, radar, clear / snowfall)
//   4. Abandoned Factory (indoor-outdoor foundry, 18 gates, dual-silo yard, bridge crane, dusk / storm)
//   5. Flooded Quarry (outdoor canyon basin, 20 gates, emerald water, cave arch, misty / thunderstorm)
//   6. Neon Downtown (outdoor cyberpunk streets, 20 gates, moving monorail, traffic, rain / blizzard)
//   7. Red Rock Canyon (outdoor sandstone landscape, 20 gates, natural arch, mesa watchtower, sunset / storm)
//   8. Subway Station (dense interior, 18 gates, central platform, express train, mezzanine concourse)

function box(id, group, center, size, rot = null) {
  return { id, kind: 'box', group, center, size, rot };
}

function cyl(id, group, center, radiusTop, radiusBottom, height, segs = 12) {
  return {
    id,
    kind: 'cyl',
    group,
    center,
    radiusTop,
    radiusBottom,
    height,
    segs,
    // Approximated AABB size for fast collision checks
    size: [Math.max(radiusTop, radiusBottom) * 1.85, height, Math.max(radiusTop, radiusBottom) * 1.85],
  };
}

function buildNeonBando() {
  const solids = [
    // Central concrete spine: 4 thick piers + upper continuous beam -> 3 big carve archways!
    box('spine-pier-1', 'concrete', [0, 3.0, -12.0], [2.0, 6.0, 1.8]),
    box('spine-pier-2', 'concrete', [0, 3.0, -4.0], [2.0, 6.0, 1.8]),
    box('spine-pier-3', 'concrete', [0, 3.0, 4.0], [2.0, 6.0, 1.8]),
    box('spine-pier-4', 'concrete', [0, 3.0, 12.0], [2.0, 6.0, 1.8]),
    box('spine-beam', 'concrete', [0, 6.7, 0.0], [2.4, 1.4, 26.8]),
    box('spine-neon-n', 'accentCyan', [0, 7.46, -6.6], [2.5, 0.16, 12.0]),
    box('spine-neon-s', 'accentMagenta', [0, 7.46, 6.6], [2.5, 0.16, 12.0]),

    // West Concrete Mezzanine Deck (y = 5.4) with wide open dive chute around (-22, 5.4, -2)
    box('mezz-deck-n', 'concrete', [-22.5, 5.4, -12.5], [10.4, 0.55, 13.0]),
    box('mezz-deck-s', 'concrete', [-22.5, 5.4, 10.0], [10.4, 0.55, 11.0]),
    box('mezz-rail-n', 'accentCyan', [-17.4, 6.2, -12.5], [0.16, 0.16, 13.0]),
    box('mezz-rail-s', 'accentLime', [-17.4, 6.2, 10.0], [0.16, 0.16, 11.0]),
    box('mezz-col-1', 'steel', [-17.6, 2.7, -18.2], [0.55, 5.4, 0.55]),
    box('mezz-col-2', 'steel', [-17.6, 2.7, -6.4], [0.55, 5.4, 0.55]),
    box('mezz-col-3', 'steel', [-17.6, 2.7, 4.8], [0.55, 5.4, 0.55]),
    box('mezz-col-4', 'steel', [-17.6, 2.7, 15.0], [0.55, 5.4, 0.55]),

    // West freestyle launch ramp
    box('ramp-w-1', 'concrete', [-10.5, 0.5, 4.0], [4.2, 1.0, 2.6]),
    box('ramp-w-2', 'concrete', [-10.5, 1.15, 1.7], [4.2, 2.3, 2.2]),
    box('ramp-w-lip', 'accentLime', [-10.5, 2.36, 0.65], [4.2, 0.14, 0.3]),

    // East freestyle ramp
    box('ramp-e-1', 'concrete', [9.5, 0.5, -5.0], [4.2, 1.0, 2.6]),
    box('ramp-e-2', 'concrete', [9.5, 1.15, -2.7], [4.2, 2.3, 2.2]),
    box('ramp-e-lip', 'accentAmber', [9.5, 2.36, -1.65], [4.2, 0.14, 0.3]),

    // East Stacked Shipping Container Canyon (multi-level corridor + high gaps)
    box('cont-ne-bot', 'containerA', [21.5, 1.5, -13.5], [6.4, 3.0, 3.0]),
    box('cont-ne-top', 'containerB', [21.5, 4.5, -13.5], [5.8, 3.0, 2.8]),
    box('cont-ne-stripe', 'accentCyan', [21.5, 5.2, -12.0], [5.2, 0.24, 0.14]),

    box('cont-em-1', 'containerB', [24.2, 1.5, -1.5], [3.2, 3.0, 7.6]),
    box('cont-em-2', 'containerA', [15.4, 1.5, 4.5], [3.0, 3.0, 6.2]),
    box('cont-em-stripe', 'accentMagenta', [15.4, 2.4, 1.3], [2.6, 0.24, 0.14]),

    box('cont-se-bot', 'containerA', [21.0, 1.5, 13.5], [6.4, 3.0, 3.2]),
    box('cont-se-top', 'containerB', [21.0, 4.5, 13.5], [5.6, 3.0, 2.8]),
    box('cont-se-stripe', 'accentAmber', [21.0, 5.2, 12.0], [5.0, 0.24, 0.14]),

    // North-west corner stack + South-west barricade
    box('cont-nw-c', 'containerB', [-12.0, 1.5, -16.8], [6.0, 3.0, 2.8]),
    box('cont-nw-stripe', 'accentMagenta', [-12.0, 2.3, -15.3], [5.2, 0.24, 0.14]),
    box('cont-sw-c', 'containerA', [-11.5, 1.4, 16.5], [5.4, 2.8, 2.6]),

    // Suspended upper crane catwalk crossing north bay (y = 11.4)
    box('catwalk-n', 'steel', [0, 11.4, -15.5], [34.0, 0.4, 2.0]),
    box('catwalk-n-glow', 'accentCyan', [0, 11.68, -14.5], [32.0, 0.12, 0.12]),

    // Structural warehouse columns
    box('col-nw', 'steel', [-9.0, 8.0, -18.5], [0.75, 16.0, 0.75]),
    box('col-ne', 'steel', [9.0, 8.0, -18.5], [0.75, 16.0, 0.75]),
    box('col-sw', 'steel', [-9.0, 8.0, 18.5], [0.75, 16.0, 0.75]),
    box('col-se', 'steel', [9.0, 8.0, 18.5], [0.75, 16.0, 0.75]),

    // Roof steel rafters
    box('rafter-1', 'steel', [0, 15.1, -15.0], [55.4, 0.5, 0.5]),
    box('rafter-2', 'steel', [0, 15.1, -5.0], [55.4, 0.5, 0.5]),
    box('rafter-3', 'steel', [0, 15.1, 5.0], [55.4, 0.5, 0.5]),
    box('rafter-4', 'steel', [0, 15.1, 15.0], [55.4, 0.5, 0.5]),
  ];

  const glowLights = [
    { pos: [-16, 14.4, -10], color: 0x2ee6c5, scale: 4.2 },
    { pos: [16, 14.4, -10], color: 0xff3d8b, scale: 4.2 },
    { pos: [-16, 14.4, 10], color: 0xa3ff3d, scale: 4.0 },
    { pos: [16, 14.4, 10], color: 0xffaa2b, scale: 4.0 },
    { pos: [0, 8.6, -6], color: 0x2ee6c5, scale: 4.2 },
    { pos: [0, 8.6, 6], color: 0xff3d8b, scale: 4.2 },
    { pos: [-22, 8.4, -2], color: 0x2ee6c5, scale: 3.4 },
  ];

  const lightShafts = [
    { pos: [-14, 8.2, -8], rotZ: 0.14, radiusTop: 1.2, radiusBot: 3.6, height: 15.5, color: 0x45e8ff },
    { pos: [14, 8.2, 8], rotZ: -0.14, radiusTop: 1.2, radiusBot: 3.6, height: 15.5, color: 0xff5fa2 },
  ];

  const movers = [
    { type: 'fan', pos: [-27.5, 11.5, -9.0], radius: 2.1, axis: 'x', speed: 2.6, color: 0x2ee6c5 },
    { type: 'fan', pos: [-27.5, 11.5, 9.0], radius: 2.1, axis: 'x', speed: -2.2, color: 0xff3d8b },
    { type: 'fan', pos: [27.5, 11.5, -9.0], radius: 2.1, axis: 'x', speed: 2.4, color: 0xffaa2b },
    { type: 'fan', pos: [27.5, 11.5, 9.0], radius: 2.1, axis: 'x', speed: -2.8, color: 0xa3ff3d },
    { type: 'sign', pos: [-9.0, 9.2, -13.0], size: [3.2, 1.15], label: 'BANDO', primary: '#2ee6c5', secondary: '#ff3d8b', rotY: 0, swayAmp: 0.08, swayFreq: 1.3 },
    { type: 'sign', pos: [10.0, 9.4, 12.5], size: [3.2, 1.15], label: 'ACRO', primary: '#ff3d8b', secondary: '#a3ff3d', rotY: Math.PI, swayAmp: 0.09, swayFreq: 1.5 },
    { type: 'patrolDrone', center: [0, 13.0, 0], rx: 16, rz: 11, y: 13.0, speed: 0.42, color: 0x2ee6c5 },
  ];

  return {
    id: 'neon-bando',
    name: 'Neon Bando',
    shortName: 'BANDO',
    subtitle: 'Expanded cyberpunk warehouse with mezzanine dive chute, container canyon, and spinning fans.',
    ambience: 'bando',
    bounds: { minX: -28, maxX: 28, minY: 0, maxY: 16, minZ: -20, maxZ: 20 },
    openCeiling: false,
    wind: null,
    medals: { gold: 34500, silver: 44000, bronze: 57500 },
    atmosphere: {
      bg: 0x090c14,
      fogColor: 0x0b0f1b,
      fogNear: 20,
      fogFar: 82,
      hemiSky: 0xa8c2f4,
      hemiGround: 0x262038,
      hemiIntensity: 1.08,
      dirColor: 0xeaf2ff,
      dirIntensity: 1.0,
      dirPos: [16, 15, 10],
      dustColor: 0x7be0ff,
      dustCount: 260,
    },
    floorStyle: 'bando',
    wallStyle: 'bando',
    palette: {
      concrete: { color: 0x242a38, roughness: 0.85, metalness: 0.08 },
      steel: { color: 0x1b202b, roughness: 0.55, metalness: 0.5 },
      containerA: { color: 0x2f203d, roughness: 0.72, metalness: 0.18 },
      containerB: { color: 0x1a333d, roughness: 0.72, metalness: 0.18 },
      accentCyan: { color: 0x2ee6c5, emissive: 0x1bb89e, emissiveIntensity: 1.0, roughness: 0.3 },
      accentMagenta: { color: 0xff3d8b, emissive: 0xc92266, emissiveIntensity: 1.0, roughness: 0.3 },
      accentLime: { color: 0xa3ff3d, emissive: 0x6ac41c, emissiveIntensity: 0.9, roughness: 0.3 },
      accentAmber: { color: 0xffaa2b, emissive: 0xc97b14, emissiveIntensity: 0.9, roughness: 0.3 },
    },
    solids,
    glowLights,
    lightShafts,
    movers,
    gateSpec: { innerWidth: 2.7, innerHeight: 2.3, frameThickness: 0.13, frameDepth: 0.16 },
    gateColors: [0x2ee6c5, 0xff3d8b, 0xa3ff3d, 0xffaa2b],
    launchPad: { x: -12.5, y: 0, z: 12.0, yaw: 0 },
    freeSpawn: { x: -22.5, y: 5.7, z: 10.0, yaw: 0 },
    orbitDefaultPos: { x: 0, y: 20.0, z: 30.0 },
    orbitDefaultTarget: { x: 0, y: 3.5, z: 0 },
    // 18-gate continuous freestyle circuit with mezzanine climb, dive chute, spine arches, & container weave
    gates: [
      { id: 1, pos: [-12.5, 2.2, 6.0], normal: [0, 0, -1] },
      { id: 2, pos: [-10.5, 4.4, -1.5], normal: [0.1, 0.15, -0.98] },
      { id: 3, pos: [-11.5, 7.6, -10.5], normal: [-0.72, 0.1, -0.68] },
      { id: 4, pos: [-22.0, 8.2, -13.0], normal: [-0.2, 0, 0.98] },
      { id: 5, pos: [-22.5, 7.5, -2.5], normal: [0.15, -0.25, 0.95] },
      { id: 6, pos: [-22.5, 2.4, 2.5], normal: [0.7, 0, -0.7] },
      { id: 7, pos: [-12.0, 2.6, -7.8], normal: [0.95, 0, -0.3] },
      { id: 8, pos: [0.0, 2.8, -8.0], normal: [1.0, 0, 0.0] },
      { id: 9, pos: [10.0, 4.5, -10.5], normal: [0.85, 0.15, -0.5] },
      { id: 10, pos: [18.5, 8.4, -13.0], normal: [0.4, 0, 0.91] },
      { id: 11, pos: [19.0, 5.0, -3.0], normal: [-0.2, -0.1, 0.97] },
      { id: 12, pos: [20.0, 2.4, 6.2], normal: [0.15, 0, 0.98] },
      { id: 13, pos: [12.0, 3.2, 13.5], normal: [-0.92, 0, 0.38] },
      { id: 14, pos: [5.0, 9.8, 9.0], normal: [-0.85, 0.05, -0.52] },
      { id: 15, pos: [0.0, 10.2, 0.0], normal: [0.15, -0.15, -0.98] },
      { id: 16, pos: [6.0, 3.0, 0.0], normal: [-1.0, 0, 0.0] },
      { id: 17, pos: [0.0, 2.6, 8.0], normal: [-1.0, 0, 0.0] },
      { id: 18, pos: [-6.8, 2.4, 12.2], normal: [-0.94, 0, -0.34] },
    ],
  };
}

function buildGymWhoop() {
  const solids = [
    // Stepped bleachers North sideline
    box('bleach-n-1', 'bleacher', [0, 0.4, -11.6], [34.0, 0.8, 1.0]),
    box('bleach-n-2', 'bleacher', [0, 0.85, -12.6], [34.0, 1.7, 1.0]),
    box('bleach-n-3', 'bleacher', [0, 1.35, -13.6], [34.0, 2.7, 1.0]),

    // Stepped bleachers South sideline
    box('bleach-s-1', 'bleacher', [0, 0.4, 11.6], [34.0, 0.8, 1.0]),
    box('bleach-s-2', 'bleacher', [0, 0.85, 12.6], [34.0, 1.7, 1.0]),
    box('bleach-s-3', 'bleacher', [0, 1.35, 13.6], [34.0, 2.7, 1.0]),

    // West Press-Box Mezzanine Balcony (fly under y=0..5.0 or up across y=6.0..11.5)
    box('press-deck', 'hoopPost', [-20.2, 5.4, 0.0], [5.2, 0.45, 19.0]),
    box('press-rail', 'accentCyan', [-17.7, 6.2, 0.0], [0.14, 0.14, 18.8]),
    box('press-col-n', 'hoopPost', [-17.8, 2.7, -8.8], [0.45, 5.4, 0.45]),
    box('press-col-s', 'hoopPost', [-17.8, 2.7, 8.8], [0.45, 5.4, 0.45]),

    // West basketball hoop assembly
    box('hoop-w-base', 'hoopPost', [-16.6, 1.4, 0], [0.7, 2.8, 0.7]),
    box('hoop-w-arm', 'hoopPost', [-15.9, 3.2, 0], [1.4, 0.24, 0.24]),
    box('hoop-w-board', 'backboard', [-15.1, 3.55, 0], [0.1, 1.2, 1.9]),
    box('hoop-w-rim', 'rim', [-14.75, 3.05, 0], [0.55, 0.08, 0.55]),

    // East basketball hoop assembly
    box('hoop-e-base', 'hoopPost', [20.4, 1.4, 0], [0.8, 2.8, 0.8]),
    box('hoop-e-arm', 'hoopPost', [19.6, 3.2, 0], [1.6, 0.24, 0.24]),
    box('hoop-e-board', 'backboard', [18.8, 3.55, 0], [0.1, 1.2, 1.9]),
    box('hoop-e-rim', 'rim', [18.45, 3.05, 0], [0.55, 0.08, 0.55]),

    // Central Suspended Championship Jumbotron Cube (hollow frame at y=8.5..11.2 -> fly under or loop!)
    box('jumbo-top', 'hoopPost', [0, 10.6, 0], [5.2, 0.55, 5.2]),
    box('jumbo-bot', 'hoopPost', [0, 7.6, 0], [5.2, 0.55, 5.2]),
    box('jumbo-p1', 'hoopPost', [-2.3, 9.1, -2.3], [0.45, 2.8, 0.45]),
    box('jumbo-p2', 'hoopPost', [2.3, 9.1, -2.3], [0.45, 2.8, 0.45]),
    box('jumbo-p3', 'hoopPost', [-2.3, 9.1, 2.3], [0.45, 2.8, 0.45]),
    box('jumbo-p4', 'hoopPost', [2.3, 9.1, 2.3], [0.45, 2.8, 0.45]),
    box('jumbo-cable-1', 'truss', [-2.0, 11.8, -2.0], [0.14, 2.2, 0.14]),
    box('jumbo-cable-2', 'truss', [2.0, 11.8, 2.0], [0.14, 2.2, 0.14]),

    // Nationals foam hurdles / course dividers + Corkscrew pylons
    box('hurdle-w1', 'divider', [-9.5, 0.5, 2.2], [0.35, 1.0, 3.6]),
    box('hurdle-w2', 'divider', [-6.5, 0.5, -5.0], [3.6, 1.0, 0.35]),
    box('hurdle-c', 'divider', [0.0, 0.5, 2.8], [3.2, 1.0, 0.35]),
    box('hurdle-e1', 'divider', [8.5, 0.5, -1.5], [0.35, 1.0, 3.8]),
    box('hurdle-e2', 'divider', [13.5, 0.5, 5.0], [3.6, 1.0, 0.35]),
    cyl('cork-pole', 'accentAmber', [12.5, 3.5, -5.5], 0.25, 0.25, 7.0, 10),

    // Overhead gym roof trusses
    box('truss-1', 'truss', [-15.0, 12.1, 0], [0.4, 0.55, 29.4]),
    box('truss-2', 'truss', [-7.5, 12.1, 0], [0.4, 0.55, 29.4]),
    box('truss-3', 'truss', [0.0, 12.1, 0], [0.4, 0.55, 29.4]),
    box('truss-4', 'truss', [7.5, 12.1, 0], [0.4, 0.55, 29.4]),
    box('truss-5', 'truss', [15.0, 12.1, 0], [0.4, 0.55, 29.4]),

    // Scoreboards mounted on north/south walls
    box('score-n', 'hoopPost', [0, 8.2, -14.8], [5.8, 1.8, 0.25]),
    box('score-s', 'hoopPost', [0, 8.2, 14.8], [5.8, 1.8, 0.25]),
  ];

  const nets = [
    { pos: [0, 2.4, -10.9], size: [34.4, 3.4], rotY: 0 },
    { pos: [0, 2.4, 10.9], size: [34.4, 3.4], rotY: Math.PI },
  ];

  const glowLights = [
    { pos: [-14, 11.4, -6], color: 0xf4f8ff, scale: 3.6 },
    { pos: [0, 11.4, -6], color: 0xf4f8ff, scale: 3.6 },
    { pos: [14, 11.4, -6], color: 0xf4f8ff, scale: 3.6 },
    { pos: [-14, 11.4, 6], color: 0xf4f8ff, scale: 3.6 },
    { pos: [0, 11.4, 6], color: 0xf4f8ff, scale: 3.6 },
    { pos: [14, 11.4, 6], color: 0xf4f8ff, scale: 3.6 },
    { pos: [0, 9.1, 0], color: 0x2ee6c5, scale: 4.0 },
  ];

  const lightShafts = [
    { pos: [-12, 6.2, 0], rotZ: 0.06, radiusTop: 1.0, radiusBot: 3.2, height: 11.8, color: 0xfff5e0 },
    { pos: [12, 6.2, 0], rotZ: -0.06, radiusTop: 1.0, radiusBot: 3.2, height: 11.8, color: 0xfff5e0 },
  ];

  const movers = [
    { type: 'jumbotron', pos: [0, 9.1, 0], radius: 3.0, speed: 0.7 },
    { type: 'fan', pos: [-11.0, 11.6, 0.0], radius: 1.8, axis: 'y', speed: 1.6, color: 0x9ab0cc },
    { type: 'fan', pos: [11.0, 11.6, 0.0], radius: 1.8, axis: 'y', speed: -1.6, color: 0x9ab0cc },
  ];

  return {
    id: 'gym-whoop',
    name: 'Gym Whoop Nationals',
    shortName: 'GYM',
    subtitle: 'Expanded nationals arena with press box balcony, jumbotron dive cube, and corkscrew tower.',
    ambience: 'gym',
    bounds: { minX: -23, maxX: 23, minY: 0, maxY: 13, minZ: -15, maxZ: 15 },
    openCeiling: false,
    wind: null,
    medals: { gold: 29000, silver: 37000, bronze: 48500 },
    atmosphere: {
      bg: 0x101520,
      fogColor: 0x121826,
      fogNear: 20,
      fogFar: 68,
      hemiSky: 0xeaf2ff,
      hemiGround: 0x523e27,
      hemiIntensity: 0.96,
      dirColor: 0xfff8eb,
      dirIntensity: 0.92,
      dirPos: [10, 12, 6],
      dustColor: 0xf4e8ce,
      dustCount: 190,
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
      accentCyan: { color: 0x2ee6c5, emissive: 0x1bb89e, emissiveIntensity: 0.9, roughness: 0.3 },
      accentAmber: { color: 0xf59e42, emissive: 0xb86d16, emissiveIntensity: 0.85, roughness: 0.3 },
    },
    solids,
    nets,
    glowLights,
    lightShafts,
    movers,
    gateSpec: { innerWidth: 1.8, innerHeight: 1.52, frameThickness: 0.09, frameDepth: 0.12 },
    gateColors: [0x2ee6c5, 0xf5c542, 0x4ca8ff, 0xff6b4a],
    launchPad: { x: -14.5, y: 0, z: 7.5, yaw: -Math.PI * 0.5 },
    freeSpawn: { x: -20.0, y: 5.75, z: 0.0, yaw: -Math.PI * 0.5 },
    orbitDefaultPos: { x: 0, y: 16.5, z: 22.5 },
    orbitDefaultTarget: { x: 0, y: 2.8, z: 0 },
    // 18-gate technical nationals whoop course with corkscrew climb & jumbotron pass
    gates: [
      { id: 1, pos: [-9.0, 1.5, 7.5], normal: [1, 0, 0] },
      { id: 2, pos: [-2.0, 1.6, 7.2], normal: [0.98, 0, -0.2] },
      { id: 3, pos: [5.5, 2.0, 6.6], normal: [0.96, 0, -0.28] },
      { id: 4, pos: [13.5, 2.2, 8.0], normal: [0.82, 0, -0.57] },
      { id: 5, pos: [17.8, 1.7, 3.2], normal: [0, 0, -1] },
      { id: 6, pos: [16.5, 2.0, -4.5], normal: [-0.5, 0.18, -0.84] },
      { id: 7, pos: [12.5, 4.6, -8.5], normal: [-0.95, 0.1, 0.3] },
      { id: 8, pos: [9.2, 6.2, -5.0], normal: [0.2, 0.12, 0.97] },
      { id: 9, pos: [11.0, 7.8, 1.5], normal: [-0.88, 0, 0.47] },
      { id: 10, pos: [5.5, 5.0, -1.0], normal: [-0.96, 0, -0.28] },
      { id: 11, pos: [0.0, 5.2, -5.8], normal: [-0.82, 0, -0.57] },
      { id: 12, pos: [-6.5, 2.2, -8.0], normal: [-1.0, 0, 0] },
      { id: 13, pos: [-14.0, 3.2, -7.8], normal: [-0.85, 0.25, 0.46] },
      { id: 14, pos: [-19.5, 7.6, -3.5], normal: [0, 0, 1] },
      { id: 15, pos: [-19.5, 7.6, 4.5], normal: [0.72, -0.15, 0.67] },
      { id: 16, pos: [-11.5, 4.2, 0.0], normal: [0.95, -0.1, -0.3] },
      { id: 17, pos: [-3.5, 2.0, -0.5], normal: [-0.4, 0, 0.91] },
      { id: 18, pos: [-12.5, 1.6, 4.8], normal: [-0.7, 0, 0.7] },
    ],
  };
}

function buildMoonlitRooftops() {
  const solids = [
    // Perimeter concrete parapets
    box('parapet-n', 'parapet', [0, 0.75, -31.6], [75.4, 1.5, 0.7]),
    box('parapet-s', 'parapet', [0, 0.75, 31.6], [75.4, 1.5, 0.7]),
    box('parapet-w', 'parapet', [-37.6, 0.75, 0], [0.7, 1.5, 63.0]),
    box('parapet-e', 'parapet', [37.6, 0.75, 0], [0.7, 1.5, 63.0]),

    // Twin Tower Penthouses + Elevated Steel Skybridge (open 6.2m fly-under arch!)
    box('penthouse-w', 'concrete', [-16.0, 3.2, 0.0], [9.5, 6.4, 9.0]),
    box('penthouse-w-rim', 'accentCyan', [-16.0, 6.46, 0.0], [9.6, 0.14, 9.1]),
    box('penthouse-e', 'concrete', [16.0, 3.2, 0.0], [9.5, 6.4, 9.0]),
    box('penthouse-e-rim', 'accentMagenta', [16.0, 6.46, 0.0], [9.6, 0.14, 9.1]),
    box('skybridge-deck', 'steel', [0.0, 6.6, 0.0], [23.0, 0.85, 4.6]),
    box('skybridge-rail-n', 'accentCyan', [0.0, 7.5, -2.2], [22.8, 0.14, 0.14]),
    box('skybridge-rail-s', 'accentCyan', [0.0, 7.5, 2.2], [22.8, 0.14, 0.14]),

    // Upper Observation Helipad Tower (South-West terrace)
    box('obs-base', 'concrete', [-18.0, 2.0, 18.0], [10.0, 4.0, 8.5]),
    box('obs-rim', 'accentCyan', [-18.0, 4.06, 18.0], [10.1, 0.12, 8.6]),

    // Giant Elevated Water Tower on 4 tall stilts (fly under at y = 0..7.5!)
    box('wt-leg-1', 'steel', [21.2, 3.8, -21.8], [0.42, 7.6, 0.42]),
    box('wt-leg-2', 'steel', [26.8, 3.8, -21.8], [0.42, 7.6, 0.42]),
    box('wt-leg-3', 'steel', [21.2, 3.8, -16.2], [0.42, 7.6, 0.42]),
    box('wt-leg-4', 'steel', [26.8, 3.8, -16.2], [0.42, 7.6, 0.42]),
    cyl('wt-tank', 'woodTank', [24.0, 10.2, -19.0], 3.4, 3.4, 5.2, 16),
    cyl('wt-cap', 'steel', [24.0, 13.7, -19.0], 0.4, 3.5, 1.8, 16),

    // North Rooftop Billboard Frame (huge fly-through window gap!)
    box('bill-leg-l', 'steel', [-7.2, 5.5, -23.0], [0.6, 11.0, 0.6]),
    box('bill-leg-r', 'steel', [7.2, 5.5, -23.0], [0.6, 11.0, 0.6]),
    box('bill-top', 'steel', [0.0, 11.2, -23.0], [15.4, 2.4, 0.7]),
    box('bill-glow', 'accentMagenta', [0.0, 11.2, -22.6], [14.6, 1.6, 0.12]),

    // HVAC chiller clusters
    box('ac-nw', 'hvac', [-28.0, 1.3, -8.5], [4.2, 2.6, 5.6]),
    box('ac-n1', 'hvac', [-4.0, 1.2, -13.0], [4.8, 2.4, 3.2]),
    box('ac-ne', 'hvac', [10.0, 1.3, -14.0], [4.2, 2.6, 3.8]),
    box('ac-e1', 'hvac', [30.0, 1.4, 8.0], [3.8, 2.8, 6.2]),
    box('ac-se', 'hvac', [18.0, 1.2, 20.5], [5.4, 2.4, 3.6]),
    box('ac-s1', 'hvac', [0.0, 1.2, 22.0], [5.2, 2.4, 3.2]),

    // Three tall radio/cell antennae towers
    box('ant-nw-mast', 'steel', [-31.0, 10.0, -24.0], [0.6, 20.0, 0.6]),
    box('ant-nw-bar1', 'steel', [-31.0, 15.0, -24.0], [4.2, 0.25, 0.25]),
    box('ant-nw-bar2', 'steel', [-31.0, 18.2, -24.0], [2.8, 0.25, 0.25]),

    box('ant-ne-mast', 'steel', [32.0, 9.5, -25.0], [0.6, 19.0, 0.6]),
    box('ant-ne-bar1', 'steel', [32.0, 14.5, -25.0], [3.6, 0.25, 0.25]),

    box('ant-se-mast', 'steel', [31.5, 9.0, 23.0], [0.6, 18.0, 0.6]),
    box('ant-se-bar1', 'steel', [31.5, 13.8, 23.0], [3.4, 0.25, 0.25]),

    // Solar panel arrays along south roof
    box('solar-1', 'solar', [7.5, 0.9, 25.5], [6.4, 1.4, 2.6]),
    box('solar-2', 'solar', [-7.5, 0.9, 25.5], [6.4, 1.4, 2.6]),

    // West Rooftop Crane Tower mast (moving jib attached via movers!)
    box('crane-mast-w', 'steel', [-28.0, 7.5, -18.0], [1.2, 15.0, 1.2]),
  ];

  const glowLights = [
    { pos: [-31.0, 20.4, -24.0], color: 0xff3b4e, scale: 2.8 },
    { pos: [32.0, 19.4, -25.0], color: 0xff3b4e, scale: 2.8 },
    { pos: [31.5, 18.4, 23.0], color: 0xff3b4e, scale: 2.8 },
    { pos: [-16.0, 7.2, 0.0], color: 0x2ee6c5, scale: 4.0 },
    { pos: [16.0, 7.2, 0.0], color: 0xff5fa2, scale: 4.0 },
    { pos: [24.0, 15.2, -19.0], color: 0x70a8ff, scale: 3.4 },
    { pos: [0.0, 12.6, -22.5], color: 0xff5fa2, scale: 4.4 },
  ];

  const movers = [
    { type: 'radar', pos: [-16.0, 7.5, 0.0], speed: 1.2 },
    { type: 'craneJib', pivot: [-28.0, 15.2, -18.0], armLen: 11.0, speed: 0.25, sweepArc: 0.7, baseAngle: 0.6, color: 0xf59e42 },
    { type: 'fan', pos: [-28.0, 2.75, -8.5], radius: 1.4, axis: 'y', speed: 4.2, color: 0x70a8ff },
    { type: 'fan', pos: [30.0, 2.95, 8.0], radius: 1.4, axis: 'y', speed: -3.8, color: 0x70a8ff },
    {
      type: 'traffic',
      lanes: [
        { axis: 'x', fixed: -48, y: 12, min: -64, max: 64, count: 6, speed: 9.5, dir: 1, colorHead: 0x6be8ff, colorTail: 0xff3b5c },
        { axis: 'z', fixed: 48, y: 16, min: -60, max: 60, count: 5, speed: 11.0, dir: -1, colorHead: 0xffd27a, colorTail: 0xff3b5c },
      ],
    },
  ];

  return {
    id: 'moonlit-rooftops',
    name: 'Moonlit Rooftops',
    shortName: 'ROOFTOPS',
    subtitle: 'Twin-tower rooftop circuit with skybridge arch, crane boom, rotating radar, and wind streaks.',
    ambience: 'rooftops',
    bounds: { minX: -38, maxX: 38, minY: 0, maxY: 32, minZ: -32, maxZ: 32 },
    openCeiling: true,
    hasSkyline: true,
    wind: { base: [1.7, 0, -0.9], gustAmp: 1.6, gustFreq: 0.45, turbulence: 0.55 },
    medals: { gold: 37000, silver: 47500, bronze: 61500 },
    altWeather: {
      kind: 'snow',
      label: 'Midnight Snowfall',
      bg: 0x0b1526,
      fogColor: 0x132238,
      fogNear: 18,
      fogFar: 118,
      hemiSky: 0xb8d4f8,
      hemiGround: 0x263448,
      hemiIntensity: 1.12,
      dirColor: 0xe6f2ff,
      dirIntensity: 1.12,
      snow: { count: 620, color: 0xeaf4ff, size: 0.28 },
      windStreaks: true,
      windMult: 1.3,
    },
    atmosphere: {
      bg: 0x070c1a,
      fogColor: 0x0a1328,
      fogNear: 32,
      fogFar: 165,
      hemiSky: 0x8cb0f2,
      hemiGround: 0x1c2236,
      hemiIntensity: 0.98,
      dirColor: 0xcce2ff,
      dirIntensity: 1.05,
      dirPos: [-36, 44, -28],
      stars: true,
      windStreaks: true,
    },
    floorStyle: 'rooftop',
    wallStyle: 'none',
    palette: {
      parapet: { color: 0x212938, roughness: 0.86, metalness: 0.08 },
      concrete: { color: 0x262f40, roughness: 0.82, metalness: 0.1 },
      hvac: { color: 0x3b475c, roughness: 0.55, metalness: 0.35 },
      steel: { color: 0x242e3e, roughness: 0.48, metalness: 0.55 },
      woodTank: { color: 0x44352d, roughness: 0.8, metalness: 0.1 },
      solar: { color: 0x16294a, roughness: 0.25, metalness: 0.5 },
      accentCyan: { color: 0x2ee6c5, emissive: 0x199c87, emissiveIntensity: 0.95, roughness: 0.3 },
      accentMagenta: { color: 0xff5fa2, emissive: 0xb82068, emissiveIntensity: 0.95, roughness: 0.3 },
    },
    solids,
    glowLights,
    movers,
    gateSpec: { innerWidth: 3.5, innerHeight: 2.9, frameThickness: 0.16, frameDepth: 0.19 },
    gateColors: [0x4cc9ff, 0x9b6bff, 0x2ee6c5, 0xff5fa2],
    launchPad: { x: -28.0, y: 0, z: 22.0, yaw: 0 },
    freeSpawn: { x: -18.0, y: 4.15, z: 18.0, yaw: -0.6 },
    orbitDefaultPos: { x: 0, y: 31.0, z: 46.0 },
    orbitDefaultTarget: { x: 0, y: 5.0, z: 0 },
    // 18-gate fast rooftop circuit diving under skybridge, threading billboard & water tower
    gates: [
      { id: 1, pos: [-28.0, 3.0, 12.0], normal: [0, 0, -1] },
      { id: 2, pos: [-28.0, 6.2, 0.0], normal: [0.22, 0.12, -0.97] },
      { id: 3, pos: [-22.0, 9.0, -14.0], normal: [0.55, 0.1, -0.83] },
      { id: 4, pos: [-12.0, 7.0, -23.0], normal: [0.95, 0, -0.3] },
      { id: 5, pos: [0.0, 5.2, -23.0], normal: [1.0, 0, 0.0] },
      { id: 6, pos: [14.0, 5.8, -21.0], normal: [0.94, 0, 0.34] },
      { id: 7, pos: [24.0, 3.8, -19.0], normal: [0.35, 0, 0.93] },
      { id: 8, pos: [28.0, 7.4, -7.0], normal: [0.0, 0.15, 0.98] },
      { id: 9, pos: [27.0, 11.2, 5.0], normal: [-0.35, 0, 0.93] },
      { id: 10, pos: [23.0, 6.8, 16.0], normal: [-0.7, -0.1, 0.7] },
      { id: 11, pos: [12.0, 4.4, 15.0], normal: [-0.95, 0, -0.3] },
      { id: 12, pos: [0.0, 3.4, 7.0], normal: [0, 0, -1] },
      { id: 13, pos: [0.0, 3.2, -5.0], normal: [0.25, 0.22, -0.94] },
      { id: 14, pos: [8.0, 11.5, -8.0], normal: [-0.75, 0, 0.66] },
      { id: 15, pos: [0.0, 11.5, 0.0], normal: [-0.95, 0, 0.3] },
      { id: 16, pos: [-16.0, 10.2, 4.0], normal: [0.0, -0.15, 0.98] },
      { id: 17, pos: [-10.0, 4.2, 16.5], normal: [-0.92, 0, 0.38] },
      { id: 18, pos: [-22.0, 3.4, 24.5], normal: [-0.92, 0, -0.38] },
    ],
  };
}

function buildAbandonedFactory() {
  const solids = [
    // Indoor roof slabs covering x: -36..12 with clerestory skylight slots for golden god rays
    box('roof-n', 'corrugated', [-12.0, 17.5, -17.5], [48.0, 0.6, 13.0]),
    box('roof-c', 'corrugated', [-12.0, 17.5, 0.0], [48.0, 0.6, 12.0]),
    box('roof-s', 'corrugated', [-12.0, 17.5, 17.5], [48.0, 0.6, 13.0]),

    // Indoor-outdoor divider wall at x = 12 with 2 massive open bay doors (z: -16..-4 and z: 4..16)
    box('bay-wall-n', 'corrugated', [12.0, 8.75, -20.0], [0.9, 17.5, 8.0]),
    box('bay-wall-mid', 'corrugated', [12.0, 8.75, 0.0], [0.9, 17.5, 8.0]),
    box('bay-wall-s', 'corrugated', [12.0, 8.75, 20.0], [0.9, 17.5, 8.0]),
    box('bay-header-n', 'steel', [12.0, 14.0, -10.0], [1.2, 7.0, 12.2]),
    box('bay-header-s', 'steel', [12.0, 14.0, 10.0], [1.2, 7.0, 12.2]),

    // Extended Conveyor Tunnel along z = -10.0 (x: -26..4): wide 5.6m x 4.6m open interior!
    box('conv-belt', 'conveyor', [-11.0, 0.5, -10.0], [30.0, 1.0, 2.6]),
    box('conv-wall-n', 'rust', [-11.0, 3.0, -13.3], [30.0, 6.0, 0.55]),
    box('conv-wall-s', 'rust', [-11.0, 3.0, -6.7], [30.0, 6.0, 0.55]),
    box('conv-roof', 'steel', [-11.0, 6.2, -10.0], [30.4, 0.5, 7.2]),

    // Foundry Furnace Bay (South-West corner with molten amber glow!)
    box('furnace-body', 'rust', [-22.0, 4.5, 18.0], [12.0, 9.0, 6.0]),
    box('furnace-glow', 'molten', [-22.0, 2.2, 14.9], [7.2, 2.6, 0.25]),
    cyl('furnace-stack-1', 'steel', [-25.0, 12.5, 18.0], 1.2, 1.4, 8.5, 12),
    cyl('furnace-stack-2', 'steel', [-19.0, 12.5, 18.0], 1.2, 1.4, 8.5, 12),

    // Dual-Tier Elevated Steel Catwalks along z = 8.5 (lower y = 6.2, upper y = 11.4)
    box('cat-low-deck', 'steel', [-6.0, 6.2, 8.5], [26.0, 0.4, 3.6]),
    box('cat-low-col1', 'steel', [-18.0, 3.1, 6.9], [0.5, 6.2, 0.5]),
    box('cat-low-col2', 'steel', [-6.0, 3.1, 6.9], [0.5, 6.2, 0.5]),
    box('cat-low-col3', 'steel', [6.0, 3.1, 6.9], [0.5, 6.2, 0.5]),
    box('cat-low-col4', 'steel', [-18.0, 3.1, 10.1], [0.5, 6.2, 0.5]),
    box('cat-low-col5', 'steel', [6.0, 3.1, 10.1], [0.5, 6.2, 0.5]),

    box('cat-hi-deck', 'steel', [-12.0, 11.4, -1.0], [20.0, 0.4, 3.2]),
    box('cat-hi-col1', 'steel', [-21.0, 5.7, -1.0], [0.5, 11.4, 0.5]),
    box('cat-hi-col2', 'steel', [-3.0, 5.7, -1.0], [0.5, 11.4, 0.5]),

    // Overhead bridge crane rails running East-West at y = 15.2
    box('crane-rail-n', 'rust', [-12.0, 15.2, -14.5], [46.0, 0.6, 0.5]),
    box('crane-rail-s', 'rust', [-12.0, 15.2, 14.5], [46.0, 0.6, 0.5]),

    // Overhead industrial pipe bundles
    box('pipe-1', 'pipe', [-16.0, 13.0, 0.0], [0.95, 0.95, 44.0]),
    box('pipe-2', 'pipe', [-18.0, 12.0, 0.0], [0.75, 0.75, 44.0]),
    box('pipe-3', 'pipe', [3.0, 13.4, -2.0], [0.85, 0.85, 42.0]),

    // Outdoor Yard: Twin Steel Silos + High Gantry Bridge + Yard Wall
    cyl('silo-n', 'rust', [23.0, 7.5, -15.0], 3.6, 3.6, 15.0, 16),
    cyl('silo-s', 'rust', [23.0, 7.5, 15.0], 3.6, 3.6, 15.0, 16),
    box('silo-gantry', 'steel', [23.0, 10.6, 0.0], [3.0, 0.55, 25.0]),
    box('yard-crate-1', 'concrete', [31.5, 1.8, -3.5], [3.6, 3.6, 7.2]),
    box('yard-crate-2', 'concrete', [31.5, 1.8, 7.5], [3.6, 3.6, 6.0]),
    box('yard-wall-e', 'corrugated', [35.6, 4.0, 0], [0.7, 8.0, 47.4]),
    box('yard-wall-n', 'corrugated', [24.0, 4.0, -23.6], [23.6, 8.0, 0.7]),
    box('yard-wall-s', 'corrugated', [24.0, 4.0, 23.6], [23.6, 8.0, 0.7]),
  ];

  const lightShafts = [
    { pos: [-20.0, 8.6, -9.0], rotZ: -0.2, radiusTop: 1.2, radiusBot: 3.6, height: 17.2, color: 0xffd38c },
    { pos: [-6.0, 8.6, -9.0], rotZ: -0.2, radiusTop: 1.2, radiusBot: 3.6, height: 17.2, color: 0xffd38c },
    { pos: [-16.0, 8.6, 8.5], rotZ: -0.2, radiusTop: 1.3, radiusBot: 3.8, height: 17.2, color: 0xffd38c },
    { pos: [2.0, 8.6, 8.5], rotZ: -0.2, radiusTop: 1.3, radiusBot: 3.8, height: 17.2, color: 0xffd38c },
  ];

  const glowLights = [
    { pos: [-22, 3.0, 14.2], color: 0xff6b2b, scale: 5.5 },
    { pos: [-18, 5.2, -10.0], color: 0xffb347, scale: 3.2 },
    { pos: [-4, 5.2, -10.0], color: 0xffb347, scale: 3.2 },
    { pos: [12, 9.6, -10.0], color: 0xffe0a8, scale: 4.4 },
    { pos: [12, 9.6, 10.0], color: 0xffe0a8, scale: 4.4 },
    { pos: [23, 15.6, -15.0], color: 0xff8c42, scale: 3.4 },
    { pos: [23, 15.6, 15.0], color: 0xff8c42, scale: 3.4 },
  ];

  const movers = [
    { type: 'craneTrolley', origin: [-10.0, 14.5, 0.0], axis: 'x', span: 15.0, speed: 0.35, beamSpanZ: 29.0, color: 0xf59e42, collide: true },
    { type: 'fan', pos: [-35.5, 11.5, -10.0], radius: 2.6, axis: 'x', speed: 1.9, color: 0xffaa3b },
    { type: 'fan', pos: [-35.5, 11.5, 6.0], radius: 2.6, axis: 'x', speed: -2.1, color: 0xffaa3b },
  ];

  return {
    id: 'abandoned-factory',
    name: 'Abandoned Factory',
    shortName: 'FACTORY',
    subtitle: 'Expanded foundry with molten furnace bay, sliding overhead bridge crane, and dual-silo yard.',
    ambience: 'factory',
    bounds: { minX: -36, maxX: 36, minY: 0, maxY: 20, minZ: -24, maxZ: 24 },
    openCeiling: true,
    indoorBounds: { minX: -36, maxX: 12, height: 17.5 },
    wind: { base: [0.65, 0, 0.25], gustAmp: 0.45, gustFreq: 0.32, turbulence: 0.32 },
    medals: { gold: 35500, silver: 45500, bronze: 59000 },
    altWeather: {
      kind: 'storm',
      label: 'Foundry Storm',
      bg: 0x0d1018,
      fogColor: 0x141824,
      fogNear: 18,
      fogFar: 86,
      hemiSky: 0x7b92b8,
      hemiGround: 0x28201e,
      hemiIntensity: 0.88,
      dirColor: 0xb8ceff,
      dirIntensity: 0.72,
      rain: { count: 660, color: 0x9ac4ff },
      mist: { color: 0x8ea2b8, count: 120, maxHeight: 5.5 },
      lightning: true,
      windMult: 1.7,
    },
    atmosphere: {
      bg: 0x1b1920,
      fogColor: 0x221d21,
      fogNear: 24,
      fogFar: 108,
      hemiSky: 0xffe4b8,
      hemiGround: 0x3b312a,
      hemiIntensity: 1.15,
      dirColor: 0xffd89e,
      dirIntensity: 1.15,
      dirPos: [28, 22, 10],
      dustColor: 0xffd79a,
      dustCount: 260,
      mist: { color: 0xd9c2a8, count: 90, maxHeight: 4.5 },
    },
    floorStyle: 'factory',
    wallStyle: 'factory',
    palette: {
      concrete: { color: 0x302e2c, roughness: 0.88, metalness: 0.08 },
      corrugated: { color: 0x2b2d34, roughness: 0.78, metalness: 0.25 },
      steel: { color: 0x232830, roughness: 0.52, metalness: 0.55 },
      rust: { color: 0x543526, roughness: 0.82, metalness: 0.25 },
      pipe: { color: 0x454e58, roughness: 0.45, metalness: 0.5 },
      conveyor: { color: 0x1b1d22, roughness: 0.9, metalness: 0.15 },
      molten: { color: 0xff6b2b, emissive: 0xff4d12, emissiveIntensity: 1.5, roughness: 0.25 },
    },
    solids,
    lightShafts,
    glowLights,
    movers,
    gateSpec: { innerWidth: 3.1, innerHeight: 2.55, frameThickness: 0.14, frameDepth: 0.17 },
    gateColors: [0xffaa3b, 0x2ee6c5, 0xff6b4a, 0xe8d05a],
    launchPad: { x: -31.0, y: 0, z: -10.0, yaw: -Math.PI * 0.5 },
    freeSpawn: { x: 23.0, y: 11.0, z: 0.0, yaw: Math.PI * 0.5 },
    orbitDefaultPos: { x: 4.0, y: 26.0, z: 38.0 },
    orbitDefaultTarget: { x: 0, y: 4.0, z: 0 },
    // 18-gate indoor-outdoor foundry circuit
    gates: [
      { id: 1, pos: [-22.0, 3.2, -10.0], normal: [1, 0, 0] },
      { id: 2, pos: [-10.0, 3.2, -10.0], normal: [1, 0, 0] },
      { id: 3, pos: [2.0, 3.2, -10.0], normal: [1, 0, 0] },
      { id: 4, pos: [12.0, 4.8, -10.0], normal: [1, 0, 0] },
      { id: 5, pos: [23.0, 5.2, -6.0], normal: [0.4, 0, 0.91] },
      { id: 6, pos: [29.0, 7.6, 2.0], normal: [-0.2, 0.25, 0.94] },
      { id: 7, pos: [23.0, 14.2, 0.0], normal: [-0.85, 0, 0.52] },
      { id: 8, pos: [16.5, 9.2, 11.5], normal: [-0.92, -0.15, 0.35] },
      { id: 9, pos: [12.0, 5.4, 10.0], normal: [-1, 0, 0] },
      { id: 10, pos: [2.0, 9.0, 8.5], normal: [-1, 0, 0] },
      { id: 11, pos: [-10.0, 9.0, 8.5], normal: [-0.92, 0, 0.38] },
      { id: 12, pos: [-24.0, 11.5, 9.0], normal: [-0.2, 0, -0.98] },
      { id: 13, pos: [-27.0, 7.2, 0.0], normal: [0.6, -0.15, -0.78] },
      { id: 14, pos: [-15.0, 14.2, -1.0], normal: [0.95, 0, 0.3] },
      { id: 15, pos: [-4.0, 9.2, -10.0], normal: [-0.8, -0.1, -0.58] },
      { id: 16, pos: [-16.0, 9.4, -18.0], normal: [-1.0, 0, 0] },
      { id: 17, pos: [-29.0, 5.5, -18.0], normal: [-0.2, -0.15, 0.96] },
      { id: 18, pos: [-31.0, 3.0, -3.5], normal: [0.0, 0, -1.0] },
    ],
  };
}

function buildFloodedQuarry() {
  const solids = [
    // Floating timber/concrete launch barge dock on SW shoreline
    box('launch-dock', 'wood', [-28.0, 0.35, 22.0], [7.5, 0.7, 7.5]),
    box('launch-dock-rim', 'accentTeal', [-28.0, 0.74, 22.0], [7.6, 0.1, 7.6]),

    // West Terraced Limestone Quarry Cliffs (stepped rock benches!)
    box('cliff-w-low', 'rockDark', [-37.0, 3.5, 0.0], [10.0, 7.0, 62.0]),
    box('cliff-w-mid', 'rockMid', [-39.5, 9.5, -2.0], [5.0, 11.0, 56.0]),
    box('cliff-w-hi', 'rockLight', [-40.8, 17.5, -4.0], [2.4, 9.0, 44.0]),

    // East Terraced Quarry Cliffs
    box('cliff-e-low', 'rockDark', [36.5, 4.0, 2.0], [11.0, 8.0, 60.0]),
    box('cliff-e-mid', 'rockMid', [39.0, 10.5, 0.0], [6.0, 13.0, 54.0]),
    box('cliff-e-hi', 'rockLight', [40.5, 19.0, -2.0], [3.0, 10.0, 42.0]),

    // North Cliff Face + Giant Carved Rock Arch Cave Tunnel (open x: -7..7, y: 0..8.5!)
    box('arch-pillar-l', 'rockMid', [-21.0, 8.5, -27.0], [28.0, 17.0, 12.0]),
    box('arch-pillar-r', 'rockMid', [21.0, 8.5, -27.0], [28.0, 17.0, 12.0]),
    box('arch-span', 'rockLight', [0.0, 13.2, -27.0], [18.0, 7.6, 12.0]),
    box('arch-crest-l', 'rockLight', [-24.0, 19.5, -29.0], [20.0, 7.0, 8.0]),
    box('arch-crest-r', 'rockLight', [24.0, 19.5, -29.0], [20.0, 7.0, 8.0]),

    // South Rim Berm & Sluice Chute
    box('cliff-s-w', 'rockDark', [-18.0, 2.5, 31.0], [28.0, 5.0, 6.0]),
    box('cliff-s-e', 'rockDark', [18.0, 3.0, 31.0], [28.0, 6.0, 6.0]),
    box('sluice-ramp', 'wood', [10.0, 2.8, 22.0], [4.2, 0.5, 13.0], [0.22, 0, 0]),

    // Central-South Island Outcrop + Rusted Pump Shack
    box('island-base', 'rockDark', [-8.0, 2.0, 16.0], [9.5, 4.0, 8.5]),
    box('island-shack', 'rust', [-8.5, 5.4, 16.5], [4.4, 2.8, 3.8]),
    box('island-shack-glow', 'accentAmber', [-6.2, 5.4, 16.5], [0.15, 1.0, 1.4]),

    // Rusted Rock Crusher Tower (East-North rim, huge vertical dive structure!)
    box('crush-leg-1', 'steel', [14.5, 5.5, -11.5], [0.8, 11.0, 0.8]),
    box('crush-leg-2', 'steel', [21.5, 5.5, -11.5], [0.8, 11.0, 0.8]),
    box('crush-leg-3', 'steel', [14.5, 5.5, -4.5], [0.8, 11.0, 0.8]),
    box('crush-leg-4', 'steel', [21.5, 5.5, -4.5], [0.8, 11.0, 0.8]),
    box('crush-hopper', 'rust', [18.0, 13.0, -8.0], [8.2, 4.4, 8.2]),
    box('crush-chute', 'steel', [18.0, 17.2, -8.0], [5.4, 4.0, 5.4]),
    box('crush-beacon', 'accentAmber', [18.0, 19.5, -8.0], [1.2, 0.6, 1.2]),

    // Steel Suspension Bridge spanning flooded basin along z = 5.0 at y = 12.2
    box('bridge-deck', 'steel', [0.0, 12.2, 5.0], [58.0, 0.65, 3.8]),
    box('bridge-rail-n', 'accentTeal', [0.0, 13.1, 3.2], [57.6, 0.14, 0.14]),
    box('bridge-rail-s', 'accentTeal', [0.0, 13.1, 6.8], [57.6, 0.14, 0.14]),
    box('bridge-twr-wl', 'rust', [-18.0, 10.5, 3.0], [0.85, 21.0, 0.85]),
    box('bridge-twr-wr', 'rust', [-18.0, 10.5, 7.0], [0.85, 21.0, 0.85]),
    box('bridge-twr-wtop', 'rust', [-18.0, 20.6, 5.0], [0.9, 0.9, 4.8]),
    box('bridge-twr-el', 'rust', [18.0, 10.5, 3.0], [0.85, 21.0, 0.85]),
    box('bridge-twr-er', 'rust', [18.0, 10.5, 7.0], [0.85, 21.0, 0.85]),
    box('bridge-twr-etop', 'rust', [18.0, 20.6, 5.0], [0.9, 0.9, 4.8]),

    // Quarry Crane Pedestal on East Cliff
    box('qcrane-mast', 'rust', [32.0, 14.5, 12.0], [1.4, 14.0, 1.4]),
  ];

  const lightShafts = [
    { pos: [0.0, 13.0, -14.0], rotZ: 0.28, radiusTop: 2.0, radiusBot: 6.0, height: 26.0, color: 0x99f0e4 },
    { pos: [-16.0, 12.5, -4.0], rotZ: 0.25, radiusTop: 1.8, radiusBot: 5.5, height: 25.0, color: 0xbce6ff },
    { pos: [14.0, 12.5, 14.0], rotZ: 0.25, radiusTop: 1.8, radiusBot: 5.5, height: 25.0, color: 0x99f0e4 },
  ];

  const glowLights = [
    { pos: [18.0, 20.4, -8.0], color: 0xffaa3b, scale: 4.0 },
    { pos: [-18.0, 21.6, 5.0], color: 0x3ef0d8, scale: 3.4 },
    { pos: [18.0, 21.6, 5.0], color: 0x3ef0d8, scale: 3.4 },
    { pos: [0.0, 6.2, -27.0], color: 0x52ffe8, scale: 5.2 },
    { pos: [-28.0, 2.2, 22.0], color: 0x2ee6c5, scale: 3.2 },
  ];

  const movers = [
    { type: 'craneJib', pivot: [32.0, 21.8, 12.0], armLen: 15.0, speed: 0.22, sweepArc: 0.85, baseAngle: 2.7, color: 0xf59e42 },
    { type: 'fan', pos: [18.0, 13.0, -3.7], radius: 1.8, axis: 'z', speed: 2.4, color: 0xffaa3b },
  ];

  return {
    id: 'flooded-quarry',
    name: 'Flooded Quarry',
    shortName: 'QUARRY',
    subtitle: 'Misty emerald water basin, terraced limestone cliffs, rock arch cave, crusher dive, and suspension bridge.',
    ambience: 'quarry',
    bounds: { minX: -42, maxX: 42, minY: 0, maxY: 34, minZ: -34, maxZ: 34 },
    openCeiling: true,
    wind: { base: [1.1, 0, 0.6], gustAmp: 1.1, gustFreq: 0.38, turbulence: 0.44 },
    medals: { gold: 44000, silver: 56500, bronze: 73000 },
    altWeather: {
      kind: 'storm',
      label: 'Quarry Thunderstorm',
      bg: 0x08131a,
      fogColor: 0x0e2029,
      fogNear: 16,
      fogFar: 96,
      hemiSky: 0x6ea0b5,
      hemiGround: 0x102830,
      hemiIntensity: 0.84,
      dirColor: 0xbfe0f5,
      dirIntensity: 0.75,
      rain: { count: 720, color: 0xa4dcff },
      mist: { color: 0x6db4bc, count: 240, maxHeight: 7.0 },
      lightning: true,
      windMult: 1.65,
    },
    atmosphere: {
      bg: 0x102028,
      fogColor: 0x162d36,
      fogNear: 24,
      fogFar: 138,
      hemiSky: 0x9ad4dc,
      hemiGround: 0x16383e,
      hemiIntensity: 1.08,
      dirColor: 0xdff5f0,
      dirIntensity: 1.08,
      dirPos: [-32, 42, -20],
      mist: { color: 0x92dcd8, count: 220, maxHeight: 5.8 },
    },
    floorStyle: 'water',
    wallStyle: 'none',
    palette: {
      rockDark: { color: 0x2b363c, roughness: 0.92, metalness: 0.05 },
      rockMid: { color: 0x3b484e, roughness: 0.9, metalness: 0.05 },
      rockLight: { color: 0x516066, roughness: 0.88, metalness: 0.05 },
      steel: { color: 0x28333d, roughness: 0.55, metalness: 0.5 },
      rust: { color: 0x623b28, roughness: 0.82, metalness: 0.22 },
      wood: { color: 0x5c432d, roughness: 0.86, metalness: 0.04 },
      accentTeal: { color: 0x2ee6c5, emissive: 0x1aa890, emissiveIntensity: 0.9, roughness: 0.3 },
      accentAmber: { color: 0xffaa3b, emissive: 0xc97614, emissiveIntensity: 1.0, roughness: 0.3 },
    },
    solids,
    lightShafts,
    glowLights,
    movers,
    gateSpec: { innerWidth: 3.6, innerHeight: 3.0, frameThickness: 0.16, frameDepth: 0.19 },
    gateColors: [0x2ee6c5, 0xffaa3b, 0x5ce1ff, 0xa3ff3d],
    launchPad: { x: -28.0, y: 0.72, z: 22.0, yaw: 0 },
    freeSpawn: { x: 0.0, y: 12.6, z: 5.0, yaw: 0 },
    orbitDefaultPos: { x: -6.0, y: 32.0, z: 48.0 },
    orbitDefaultTarget: { x: 0, y: 6.0, z: 0 },
    // 20-gate quarry circuit: water skims, rock arch cave, cliff climb, crusher dive, bridge split-S
    gates: [
      { id: 1, pos: [-26.0, 2.8, 12.0], normal: [0.1, 0, -0.99] },
      { id: 2, pos: [-24.0, 3.2, -2.0], normal: [0.35, 0.12, -0.93] },
      { id: 3, pos: [-16.0, 4.4, -14.0], normal: [0.7, 0, -0.7] },
      { id: 4, pos: [0.0, 4.2, -27.0], normal: [0.0, 0, -1.0] },
      { id: 5, pos: [0.0, 14.0, -18.0], normal: [0.85, 0.15, 0.5] },
      { id: 6, pos: [12.0, 18.0, -15.0], normal: [0.9, 0.1, 0.42] },
      { id: 7, pos: [26.0, 19.5, -10.0], normal: [0.0, -0.15, 0.98] },
      { id: 8, pos: [27.0, 14.0, -2.0], normal: [-0.82, -0.2, 0.53] },
      { id: 9, pos: [18.0, 5.2, -8.0], normal: [-0.85, -0.1, 0.52] },
      { id: 10, pos: [8.0, 2.6, -4.0], normal: [-0.25, 0, 0.97] },
      { id: 11, pos: [6.0, 3.0, 5.0], normal: [0.0, 0, 1.0] },
      { id: 12, pos: [10.0, 6.2, 16.0], normal: [0.75, 0.2, 0.62] },
      { id: 13, pos: [24.0, 11.0, 20.0], normal: [0.0, 0.15, -0.98] },
      { id: 14, pos: [24.0, 16.5, 5.0], normal: [-0.95, 0, -0.3] },
      { id: 15, pos: [8.0, 16.2, 5.0], normal: [-1.0, 0, 0.0] },
      { id: 16, pos: [-8.0, 16.2, 5.0], normal: [-0.92, -0.15, -0.36] },
      { id: 17, pos: [-16.0, 7.0, 1.0], normal: [0.3, -0.15, 0.94] },
      { id: 18, pos: [-6.0, 3.0, 5.0], normal: [0.0, 0, 1.0] },
      { id: 19, pos: [0.0, 3.4, 21.0], normal: [-0.92, 0, 0.38] },
      { id: 20, pos: [-16.0, 3.0, 24.0], normal: [-0.96, 0, -0.28] },
    ],
  };
}

function buildNeonDowntown() {
  const solids = [
    // Four city blocks framing Central Neon Ave (x: -10..10), Cross St (z: -10..10), and outer alleys
    // NW Tower Cluster (x: -22..-11, z: -24..-11) + outer alley rim
    box('bldg-nw-1', 'buildingA', [-16.5, 13.0, -17.5], [11.0, 26.0, 12.0]),
    box('bldg-nw-trim', 'accentCyan', [-10.9, 14.0, -17.5], [0.22, 22.0, 1.2]),
    box('bldg-nw-outer', 'buildingB', [-35.5, 11.0, -18.0], [10.0, 22.0, 24.0]),

    // NE Tower Cluster (x: 11..22, z: -24..-11) + outer alley rim
    box('bldg-ne-1', 'buildingB', [16.5, 14.5, -17.5], [11.0, 29.0, 12.0]),
    box('bldg-ne-trim', 'accentMagenta', [10.9, 15.0, -17.5], [0.22, 24.0, 1.2]),
    box('bldg-ne-outer', 'buildingA', [35.5, 12.0, -18.0], [10.0, 24.0, 24.0]),

    // SW Tower Cluster (x: -22..-11, z: 11..24) + outer rim
    box('bldg-sw-1', 'buildingB', [-16.5, 12.0, 17.5], [11.0, 24.0, 12.0]),
    box('bldg-sw-trim', 'accentAmber', [-10.9, 13.0, 17.5], [0.22, 20.0, 1.2]),
    box('bldg-sw-outer', 'buildingA', [-35.5, 10.5, 18.0], [10.0, 21.0, 24.0]),

    // SE Parking Deck & Neon Tower (x: 11..22, z: 11..24) + outer rim
    box('bldg-se-1', 'buildingA', [16.5, 8.0, 17.5], [11.0, 16.0, 12.0]),
    box('bldg-se-lip', 'accentLime', [16.5, 16.1, 17.5], [11.2, 0.22, 12.2]),
    box('bldg-se-outer', 'buildingB', [35.5, 11.5, 18.0], [10.0, 23.0, 24.0]),

    // Elevated Monorail Viaduct running East-West at z = 0, deck y = 10.6 (huge clearance below!)
    box('mono-deck', 'concrete', [0.0, 10.6, 0.0], [81.0, 1.0, 3.4]),
    box('mono-rail-n', 'accentCyan', [0.0, 11.2, -1.65], [80.0, 0.16, 0.16]),
    box('mono-rail-s', 'accentMagenta', [0.0, 11.2, 1.65], [80.0, 0.16, 0.16]),
    box('mono-pier-w2', 'concrete', [-30.0, 5.1, 0.0], [1.6, 10.2, 2.2]),
    box('mono-pier-w1', 'concrete', [-12.0, 5.1, 0.0], [1.6, 10.2, 2.2]),
    box('mono-pier-e1', 'concrete', [12.0, 5.1, 0.0], [1.6, 10.2, 2.2]),
    box('mono-pier-e2', 'concrete', [30.0, 5.1, 0.0], [1.6, 10.2, 2.2]),

    // Twin Pedestrian Skybridges crossing Central Avenue at z = -17.5 and z = +17.5 (y = 14.8)
    box('sky-n-deck', 'steel', [0.0, 14.8, -17.5], [22.0, 0.6, 3.2]),
    box('sky-n-roof', 'steel', [0.0, 18.0, -17.5], [22.0, 0.4, 3.2]),
    box('sky-n-glow', 'accentCyan', [0.0, 14.5, -15.9], [20.0, 0.16, 0.14]),

    box('sky-s-deck', 'steel', [0.0, 14.8, 17.5], [22.0, 0.6, 3.2]),
    box('sky-s-roof', 'steel', [0.0, 18.0, 17.5], [22.0, 0.4, 3.2]),
    box('sky-s-glow', 'accentMagenta', [0.0, 14.5, 19.1], [20.0, 0.16, 0.14]),

    // Street-level bus shelters / kiosks / divider medians
    box('kiosk-nw', 'steel', [-16.0, 1.4, -7.5], [4.5, 2.8, 2.2]),
    box('kiosk-se', 'steel', [16.0, 1.4, 7.5], [4.5, 2.8, 2.2]),
    box('median-n', 'concrete', [0.0, 0.35, -27.5], [1.2, 0.7, 7.0]),
    box('median-s', 'concrete', [0.0, 0.35, 27.5], [1.2, 0.7, 7.0]),
  ];

  const glowLights = [
    { pos: [0.0, 12.2, 0.0], color: 0x2ee6c5, scale: 5.5 },
    { pos: [-10.5, 9.5, -17.5], color: 0x2ee6c5, scale: 4.5 },
    { pos: [10.5, 9.5, -17.5], color: 0xff3d8b, scale: 4.5 },
    { pos: [-10.5, 9.5, 17.5], color: 0xffaa2b, scale: 4.5 },
    { pos: [10.5, 9.5, 17.5], color: 0xa3ff3d, scale: 4.5 },
    { pos: [-26.0, 8.0, 0.0], color: 0xff3d8b, scale: 4.0 },
    { pos: [26.0, 8.0, 0.0], color: 0x2ee6c5, scale: 4.0 },
  ];

  const movers = [
    {
      type: 'monorail',
      y: 12.1,
      z: 0.0,
      minX: -36,
      maxX: 36,
      speed: 13.5,
      length: 12.0,
      color: 0x2ee6c5,
      collide: true,
    },
    {
      type: 'traffic',
      lanes: [
        { axis: 'z', fixed: -6.2, y: 1.05, min: -31, max: 31, count: 4, speed: 8.5, dir: 1, colorHead: 0x5ce8ff, colorTail: 0xff3355 },
        { axis: 'z', fixed: 6.2, y: 1.05, min: -31, max: 31, count: 4, speed: 8.5, dir: -1, colorHead: 0x5ce8ff, colorTail: 0xff3355 },
        { axis: 'x', fixed: -6.2, y: 1.05, min: -36, max: 36, count: 3, speed: 7.5, dir: 1, colorHead: 0xffd166, colorTail: 0xff3355 },
        { axis: 'x', fixed: 6.2, y: 1.05, min: -36, max: 36, count: 3, speed: 7.5, dir: -1, colorHead: 0xffd166, colorTail: 0xff3355 },
      ],
    },
    { type: 'sign', pos: [-9.2, 7.6, -13.0], size: [3.2, 1.2], label: 'CYBER', primary: '#2ee6c5', secondary: '#ff3d8b', rotY: Math.PI * 0.5, swayAmp: 0.08, swayFreq: 1.4 },
    { type: 'sign', pos: [9.2, 8.2, -13.0], size: [3.2, 1.2], label: 'RAMEN', primary: '#ff3d8b', secondary: '#ffaa2b', rotY: -Math.PI * 0.5, swayAmp: 0.09, swayFreq: 1.2 },
    { type: 'sign', pos: [-9.2, 7.4, 13.0], size: [3.2, 1.2], label: 'DRIFT', primary: '#ffaa2b', secondary: '#2ee6c5', rotY: Math.PI * 0.5, swayAmp: 0.07, swayFreq: 1.6 },
    { type: 'sign', pos: [9.2, 7.8, 13.0], size: [3.2, 1.2], label: 'WHOOP', primary: '#a3ff3d', secondary: '#2ee6c5', rotY: -Math.PI * 0.5, swayAmp: 0.08, swayFreq: 1.3 },
    { type: 'sign', pos: [26.5, 9.2, -11.5], size: [3.0, 1.15], label: '24H', primary: '#ff3d8b', secondary: '#4cc9ff', rotY: 0, swayAmp: 0.1, swayFreq: 1.5 },
  ];

  return {
    id: 'neon-downtown',
    name: 'Neon Downtown',
    shortName: 'DOWNTOWN',
    subtitle: 'Rain-soaked cyberpunk street run with moving monorail, hover traffic, neon alleys, and skybridges.',
    ambience: 'downtown',
    bounds: { minX: -41, maxX: 41, minY: 0, maxY: 34, minZ: -33, maxZ: 33 },
    openCeiling: true,
    hasSkyline: true,
    wind: { base: [0.9, 0, -0.5], gustAmp: 0.8, gustFreq: 0.5, turbulence: 0.42 },
    medals: { gold: 44500, silver: 57000, bronze: 74000 },
    altWeather: {
      kind: 'snow',
      label: 'Cyber Blizzard',
      bg: 0x0a1020,
      fogColor: 0x121b30,
      fogNear: 16,
      fogFar: 98,
      hemiSky: 0x9abcf7,
      hemiGround: 0x2a1c3b,
      hemiIntensity: 1.05,
      dirColor: 0xd6e8ff,
      dirIntensity: 1.0,
      snow: { count: 720, color: 0xdcf0ff, size: 0.26 },
      rain: null,
      windStreaks: true,
      windMult: 1.55,
    },
    atmosphere: {
      bg: 0x060814,
      fogColor: 0x090d1f,
      fogNear: 20,
      fogFar: 130,
      hemiSky: 0x6ea0f5,
      hemiGround: 0x261430,
      hemiIntensity: 1.0,
      dirColor: 0x9ec8ff,
      dirIntensity: 0.85,
      dirPos: [-24, 38, 18],
      rain: { count: 560, color: 0x8cc8ff },
    },
    floorStyle: 'asphalt',
    wallStyle: 'none',
    palette: {
      buildingA: { color: 0x161b29, roughness: 0.72, metalness: 0.25 },
      buildingB: { color: 0x1e192b, roughness: 0.74, metalness: 0.22 },
      concrete: { color: 0x232938, roughness: 0.84, metalness: 0.12 },
      steel: { color: 0x1f2735, roughness: 0.5, metalness: 0.55 },
      accentCyan: { color: 0x2ee6c5, emissive: 0x1dd4b4, emissiveIntensity: 1.15, roughness: 0.25 },
      accentMagenta: { color: 0xff3d8b, emissive: 0xd9266f, emissiveIntensity: 1.15, roughness: 0.25 },
      accentAmber: { color: 0xffaa2b, emissive: 0xd98416, emissiveIntensity: 1.1, roughness: 0.25 },
      accentLime: { color: 0xa3ff3d, emissive: 0x76d61c, emissiveIntensity: 1.05, roughness: 0.25 },
    },
    solids,
    glowLights,
    movers,
    gateSpec: { innerWidth: 3.5, innerHeight: 2.9, frameThickness: 0.15, frameDepth: 0.18 },
    gateColors: [0x2ee6c5, 0xff3d8b, 0xffaa2b, 0xa3ff3d],
    launchPad: { x: 0.0, y: 0, z: 22.0, yaw: 0 },
    freeSpawn: { x: 16.5, y: 16.3, z: 17.5, yaw: 0.8 },
    orbitDefaultPos: { x: 0, y: 32.0, z: 46.0 },
    orbitDefaultTarget: { x: 0, y: 7.0, z: 0 },
    // 20-gate rain-drenched street canyon circuit: under monorail, up skybridges, neon alleys, parking roof!
    gates: [
      { id: 1, pos: [0.0, 3.8, 12.0], normal: [0, 0, -1] },
      { id: 2, pos: [0.0, 4.4, 0.0], normal: [0, 0, -1] },
      { id: 3, pos: [0.0, 5.2, -12.0], normal: [0, 0, -1] },
      { id: 4, pos: [0.0, 7.8, -26.0], normal: [0.85, 0.1, -0.5] },
      { id: 5, pos: [15.0, 9.2, -27.5], normal: [0.96, 0, 0.28] },
      { id: 6, pos: [26.5, 6.2, -20.0], normal: [0, 0, 1] },
      { id: 7, pos: [26.5, 5.4, -7.0], normal: [-0.2, 0, 0.98] },
      { id: 8, pos: [21.0, 5.6, 0.0], normal: [0, 0, 1] },
      { id: 9, pos: [26.5, 11.5, 11.0], normal: [-0.15, 0.22, 0.96] },
      { id: 10, pos: [26.0, 19.2, 23.0], normal: [-0.88, 0, 0.47] },
      { id: 11, pos: [16.5, 19.5, 17.5], normal: [-0.95, 0, -0.3] },
      { id: 12, pos: [0.0, 21.0, 17.5], normal: [0, 0, -1] },
      { id: 13, pos: [0.0, 18.2, 0.0], normal: [0, 0, -1] },
      { id: 14, pos: [0.0, 21.0, -17.5], normal: [-0.85, 0, 0.52] },
      { id: 15, pos: [-26.5, 13.0, -19.0], normal: [0, -0.2, 0.98] },
      { id: 16, pos: [-26.5, 5.6, -6.5], normal: [0.25, 0, 0.96] },
      { id: 17, pos: [-21.0, 5.4, 0.0], normal: [0, 0, 1] },
      { id: 18, pos: [-26.5, 6.0, 14.0], normal: [0.25, 0, 0.96] },
      { id: 19, pos: [-16.0, 5.4, 27.5], normal: [0.95, 0, 0.3] },
      { id: 20, pos: [-4.5, 4.4, 25.0], normal: [0.7, 0, -0.7] },
    ],
  };
}

function buildRedRockCanyon() {
  const solids = [
    // Launch timber deck overlooking the southern creek bed
    box('canyon-launch-deck', 'wood', [-28.0, 0.35, 26.0], [7.5, 0.7, 7.5]),
    box('canyon-launch-rim', 'accentAmber', [-28.0, 0.74, 26.0], [7.6, 0.1, 7.6]),

    // West layered red-rock sandstone canyon walls (3 stepped strata tiers)
    box('canyon-w-base', 'rockBase', [-42.5, 5.0, 0.0], [11.0, 10.0, 72.0]),
    box('canyon-w-mid', 'rockRed', [-44.5, 14.5, -2.0], [7.0, 11.0, 64.0]),
    box('canyon-w-top', 'rockOchre', [-45.8, 24.5, -4.0], [4.4, 10.0, 52.0]),

    // East layered red-rock sandstone canyon walls
    box('canyon-e-base', 'rockBase', [42.5, 5.5, 2.0], [11.0, 11.0, 70.0]),
    box('canyon-e-mid', 'rockRed', [44.5, 16.0, 0.0], [7.0, 12.0, 62.0]),
    box('canyon-e-top', 'rockOchre', [45.8, 26.5, -2.0], [4.4, 10.0, 50.0]),

    // Giant Natural Sandstone Arch across the north canyon (wide open fly-through x:-11..11, y:0..12.5)
    box('arch-w-leg', 'rockRed', [-24.0, 10.0, -24.0], [26.0, 20.0, 10.0]),
    box('arch-e-leg', 'rockRed', [24.0, 10.0, -24.0], [26.0, 20.0, 10.0]),
    box('arch-bridge', 'rockOchre', [0.0, 16.8, -24.0], [24.0, 6.4, 9.2]),
    box('arch-cap-w', 'rockOchre', [-26.0, 23.0, -25.0], [20.0, 6.5, 8.0]),
    box('arch-cap-e', 'rockOchre', [26.0, 23.0, -25.0], [20.0, 6.5, 8.0]),

    // Southwest Watchtower Mesa + Timber Lookout Derrick (epic cliff-dive landmark!)
    box('mesa-sw-base', 'rockBase', [-24.0, 4.5, 13.0], [13.0, 9.0, 12.0]),
    box('mesa-sw-cap', 'rockOchre', [-24.0, 9.6, 13.0], [11.5, 1.4, 10.5]),
    box('tower-leg-1', 'wood', [-26.5, 14.2, 10.5], [0.55, 7.8, 0.55]),
    box('tower-leg-2', 'wood', [-21.5, 14.2, 10.5], [0.55, 7.8, 0.55]),
    box('tower-leg-3', 'wood', [-26.5, 14.2, 15.5], [0.55, 7.8, 0.55]),
    box('tower-leg-4', 'wood', [-21.5, 14.2, 15.5], [0.55, 7.8, 0.55]),
    box('tower-deck', 'wood', [-24.0, 18.2, 13.0], [6.4, 0.45, 6.4]),
    box('tower-beacon', 'accentCyan', [-24.0, 18.7, 13.0], [1.1, 0.5, 1.1]),

    // Suspended Timber Footbridge spanning central canyon along z = 2.0 at y = 14.4
    box('footbridge-deck', 'wood', [0.0, 14.4, 2.0], [68.0, 0.55, 3.0]),
    box('footbridge-rail-n', 'accentAmber', [0.0, 15.2, 0.6], [67.0, 0.14, 0.14]),
    box('footbridge-rail-s', 'accentAmber', [0.0, 15.2, 3.4], [67.0, 0.14, 0.14]),
    box('footbridge-pylon-w', 'wood', [-20.0, 15.5, 2.0], [0.7, 12.0, 3.6]),
    box('footbridge-pylon-e', 'wood', [20.0, 15.5, 2.0], [0.7, 12.0, 3.6]),

    // Sculpted Hoodoo Sandstone Spires & Monolith Slalom Pillars
    cyl('hoodoo-c-base', 'rockBase', [2.0, 4.0, -7.0], 2.2, 3.4, 8.0, 10),
    cyl('hoodoo-c-cap', 'rockOchre', [2.0, 9.2, -7.0], 3.1, 2.0, 2.6, 10),

    cyl('hoodoo-e-base', 'rockRed', [20.0, 5.5, -10.0], 2.4, 3.8, 11.0, 10),
    cyl('hoodoo-e-cap', 'rockOchre', [20.0, 12.2, -10.0], 3.4, 2.2, 2.8, 10),

    cyl('hoodoo-se-base', 'rockBase', [18.0, 4.5, 17.0], 2.6, 4.0, 9.0, 10),
    cyl('hoodoo-se-cap', 'rockRed', [18.0, 10.2, 17.0], 3.5, 2.4, 2.6, 10),

    cyl('hoodoo-w-base', 'rockRed', [-14.0, 4.0, -8.0], 1.8, 2.8, 8.0, 10),
    cyl('hoodoo-w-cap', 'rockOchre', [-14.0, 9.0, -8.0], 2.5, 1.7, 2.2, 10),

    // South Rim Red-Rock Buttes framing horizon
    box('butte-s-w', 'rockBase', [-14.0, 4.0, 34.5], [22.0, 8.0, 6.0]),
    box('butte-s-e', 'rockRed', [18.0, 5.5, 34.5], [28.0, 11.0, 6.0]),

    // Canyon creek oasis rocky bank
    box('creek-boulder-1', 'rockBase', [-4.0, 1.4, 18.0], [5.5, 2.8, 4.5]),
    box('creek-boulder-2', 'rockRed', [7.5, 1.6, 11.0], [4.8, 3.2, 4.2]),
  ];

  const lightShafts = [
    { pos: [0.0, 15.0, -16.0], rotZ: 0.34, radiusTop: 2.2, radiusBot: 7.0, height: 30.0, color: 0xffc882 },
    { pos: [-16.0, 14.0, 2.0], rotZ: 0.32, radiusTop: 1.8, radiusBot: 5.8, height: 28.0, color: 0xffb36b },
    { pos: [16.0, 14.0, 10.0], rotZ: 0.32, radiusTop: 1.8, radiusBot: 5.8, height: 28.0, color: 0xffc882 },
  ];

  const glowLights = [
    { pos: [-24.0, 19.8, 13.0], color: 0x2ee6c5, scale: 4.0 },
    { pos: [0.0, 11.5, -24.0], color: 0xffb36b, scale: 5.5 },
    { pos: [-28.0, 2.4, 26.0], color: 0xffaa3b, scale: 3.4 },
    { pos: [0.0, 15.6, 2.0], color: 0xffc478, scale: 4.4 },
  ];

  const movers = [
    { type: 'fan', pos: [-24.0, 19.6, 10.0], radius: 1.4, axis: 'z', speed: 3.2, color: 0x2ee6c5 },
    { type: 'soaringBird', center: [0, 26.0, -4], rx: 28, rz: 20, y: 26.0, speed: 0.34, color: 0x261712 },
    { type: 'soaringBird', center: [8, 22.0, 6], rx: 20, rz: 16, y: 22.0, speed: -0.42, color: 0x362018 },
  ];

  return {
    id: 'red-rock-canyon',
    name: 'Red Rock Canyon',
    shortName: 'CANYON',
    subtitle: 'Golden-hour sandstone canyon with a natural rock arch, watchtower mesa dive, and hoodoo slalom.',
    ambience: 'canyon',
    bounds: { minX: -48, maxX: 48, minY: 0, maxY: 38, minZ: -38, maxZ: 38 },
    openCeiling: true,
    wind: { base: [1.9, 0, -1.1], gustAmp: 1.8, gustFreq: 0.42, turbulence: 0.55 },
    medals: { gold: 52000, silver: 66500, bronze: 86500 },
    atmosphere: {
      bg: 0x2a1816,
      fogColor: 0x45251e,
      fogNear: 28,
      fogFar: 175,
      hemiSky: 0xffcfa0,
      hemiGround: 0x522819,
      hemiIntensity: 1.16,
      dirColor: 0xffd194,
      dirIntensity: 1.28,
      dirPos: [-42, 46, -24],
      dustColor: 0xffc994,
      dustCount: 280,
      windStreaks: true,
    },
    altWeather: {
      kind: 'storm',
      label: 'Canyon Storm',
      bg: 0x18131d,
      fogColor: 0x281c24,
      fogNear: 18,
      fogFar: 108,
      hemiSky: 0xa68ca8,
      hemiGround: 0x3b241c,
      hemiIntensity: 0.85,
      dirColor: 0xffd0b0,
      dirIntensity: 0.72,
      rain: { count: 680, color: 0xd9b89c },
      dustColor: 0xe6a273,
      dustCount: 340,
      windStreaks: true,
      lightning: true,
      windMult: 1.65,
    },
    floorStyle: 'sandstone',
    wallStyle: 'none',
    palette: {
      rockBase: { color: 0x6e3723, roughness: 0.94, metalness: 0.04 },
      rockRed: { color: 0x9c4a2d, roughness: 0.92, metalness: 0.04 },
      rockOchre: { color: 0xc46d3d, roughness: 0.9, metalness: 0.04 },
      wood: { color: 0x593d26, roughness: 0.86, metalness: 0.05 },
      accentCyan: { color: 0x2ee6c5, emissive: 0x199e87, emissiveIntensity: 0.95, roughness: 0.3 },
      accentAmber: { color: 0xffb347, emissive: 0xc97416, emissiveIntensity: 0.95, roughness: 0.3 },
    },
    solids,
    lightShafts,
    glowLights,
    movers,
    gateSpec: { innerWidth: 3.8, innerHeight: 3.1, frameThickness: 0.16, frameDepth: 0.2 },
    gateColors: [0x2ee6c5, 0xffaa3b, 0x52d6ff, 0xff5e7e],
    launchPad: { x: -28.0, y: 0.72, z: 26.0, yaw: 0 },
    freeSpawn: { x: -24.0, y: 10.4, z: 13.0, yaw: -0.7 },
    orbitDefaultPos: { x: -6.0, y: 36.0, z: 54.0 },
    orbitDefaultTarget: { x: 0, y: 8.0, z: 0 },
    // 20-gate fast ridge-and-arch canyon course
    gates: [
      { id: 1, pos: [-33.0, 3.5, 14.0], normal: [-0.1, 0, -0.99] },
      { id: 2, pos: [-31.0, 6.2, -2.0], normal: [0.35, 0.1, -0.93] },
      { id: 3, pos: [-22.0, 7.0, -14.0], normal: [0.85, 0, -0.52] },
      { id: 4, pos: [0.0, 7.2, -24.0], normal: [0.0, 0, -1.0] },
      { id: 5, pos: [0.0, 12.0, -32.0], normal: [0.92, 0.18, 0.35] },
      { id: 6, pos: [14.0, 22.5, -24.0], normal: [0.7, 0.05, 0.7] },
      { id: 7, pos: [29.0, 21.0, -12.0], normal: [0.0, -0.18, 0.98] },
      { id: 8, pos: [31.0, 12.0, 2.0], normal: [-0.25, -0.15, 0.95] },
      { id: 9, pos: [28.0, 5.2, 16.0], normal: [-0.75, 0, 0.66] },
      { id: 10, pos: [12.0, 4.4, 24.0], normal: [-0.88, 0, -0.47] },
      { id: 11, pos: [12.5, 5.2, 10.0], normal: [0.15, 0, -0.98] },
      { id: 12, pos: [12.0, 6.0, -6.0], normal: [-0.82, 0.15, -0.55] },
      { id: 13, pos: [-4.0, 10.5, -14.0], normal: [-0.35, 0.18, 0.92] },
      { id: 14, pos: [-8.0, 18.8, 2.0], normal: [-0.95, 0.1, 0.28] },
      { id: 15, pos: [-24.0, 22.2, 13.0], normal: [0.6, -0.25, 0.76] },
      { id: 16, pos: [-12.0, 10.0, 18.0], normal: [0.85, -0.2, -0.48] },
      { id: 17, pos: [0.0, 5.0, 2.0], normal: [0.0, 0, -1.0] },
      { id: 18, pos: [-6.0, 4.0, -12.0], normal: [-0.45, 0, 0.89] },
      { id: 19, pos: [-11.0, 4.2, 6.0], normal: [-0.35, 0, 0.93] },
      { id: 20, pos: [-18.0, 3.8, 24.0], normal: [-0.96, 0, 0.28] },
    ],
  };
}

function buildMetroSubway() {
  const solids = [
    // Central Island Boarding Platform (x: -30..30, y: 0..1.1, z: -4.8..4.8)
    box('plat-main', 'platform', [0.0, 0.55, 0.0], [60.0, 1.1, 9.6]),
    box('plat-strip-n', 'accentYellow', [0.0, 1.13, -4.55], [59.8, 0.06, 0.35]),
    box('plat-strip-s', 'accentYellow', [0.0, 1.13, 4.55], [59.8, 0.06, 0.35]),

    // Outer North & South Sidewalk Ledges along tunnel walls
    box('ledge-n', 'concrete', [0.0, 0.65, -17.5], [78.0, 1.3, 4.8]),
    box('ledge-s', 'concrete', [0.0, 0.65, 17.5], [78.0, 1.3, 4.8]),

    // Two Rows of Tiled Structural Station Columns along the central island (sick slalom!)
    box('col-n1', 'tileCol', [-24.0, 7.0, -4.0], [1.0, 14.0, 1.0]),
    box('col-n2', 'tileCol', [-14.0, 7.0, -4.0], [1.0, 14.0, 1.0]),
    box('col-n3', 'tileCol', [-4.0, 7.0, -4.0], [1.0, 14.0, 1.0]),
    box('col-n4', 'tileCol', [6.0, 7.0, -4.0], [1.0, 14.0, 1.0]),
    box('col-n5', 'tileCol', [16.0, 7.0, -4.0], [1.0, 14.0, 1.0]),
    box('col-n6', 'tileCol', [26.0, 7.0, -4.0], [1.0, 14.0, 1.0]),

    box('col-s1', 'tileCol', [-24.0, 7.0, 4.0], [1.0, 14.0, 1.0]),
    box('col-s2', 'tileCol', [-14.0, 7.0, 4.0], [1.0, 14.0, 1.0]),
    box('col-s3', 'tileCol', [-4.0, 7.0, 4.0], [1.0, 14.0, 1.0]),
    box('col-s4', 'tileCol', [6.0, 7.0, 4.0], [1.0, 14.0, 1.0]),
    box('col-s5', 'tileCol', [16.0, 7.0, 4.0], [1.0, 14.0, 1.0]),
    box('col-s6', 'tileCol', [26.0, 7.0, 4.0], [1.0, 14.0, 1.0]),

    // Cantilevered Upper West & East Mezzanine Concourses (y = 6.4, open clearance below & above)
    box('mezz-w-deck', 'concrete', [-29.0, 6.4, 0.0], [18.0, 0.65, 36.0]),
    box('mezz-w-rail', 'accentCyan', [-20.0, 7.3, 0.0], [0.16, 0.16, 35.4]),
    box('mezz-e-deck', 'concrete', [29.0, 6.4, 0.0], [18.0, 0.65, 36.0]),
    box('mezz-e-rail', 'accentAmber', [20.0, 7.3, 0.0], [0.16, 0.16, 35.4]),

    // Overhead Transfer Skywalk linking West & East mezzanines along z = 0 (y = 6.6)
    box('skywalk-deck', 'steel', [0.0, 6.6, 0.0], [40.0, 0.55, 3.6]),
    box('skywalk-rail-n', 'accentCyan', [0.0, 7.45, -1.75], [39.6, 0.14, 0.14]),
    box('skywalk-rail-s', 'accentCyan', [0.0, 7.45, 1.75], [39.6, 0.14, 0.14]),

    // Ticket Turnstile Booths on West Mezzanine
    box('turnstile-1', 'steel', [-28.0, 7.4, -7.5], [1.4, 1.4, 5.2]),
    box('turnstile-2', 'steel', [-28.0, 7.4, 7.5], [1.4, 1.4, 5.2]),
    box('booth-w', 'tileCol', [-34.5, 8.2, 0.0], [3.6, 3.0, 5.0]),
    box('booth-w-glow', 'accentCyan', [-32.6, 8.6, 0.0], [0.15, 1.0, 3.6]),

    // Platform benches & route kiosks
    box('bench-1', 'steel', [-9.0, 1.55, 0.0], [4.2, 0.9, 1.2]),
    box('bench-2', 'steel', [11.0, 1.55, 0.0], [4.2, 0.9, 1.2]),

    // Stalled Subway Car parked on the South Track (z = 10.0, x: -12..8, y: 0.4..3.8)
    box('stalled-body', 'trainBody', [-2.0, 2.0, 10.0], [20.0, 3.2, 2.8]),
    box('stalled-stripe', 'accentAmber', [-2.0, 2.2, 8.56], [19.6, 0.34, 0.1]),
    box('stalled-stripe-s', 'accentAmber', [-2.0, 2.2, 11.44], [19.6, 0.34, 0.1]),
    box('stalled-ac-1', 'steel', [-7.5, 3.85, 10.0], [3.2, 0.55, 1.8]),
    box('stalled-ac-2', 'steel', [3.5, 3.85, 10.0], [3.2, 0.55, 1.8]),

    // Overhead Concrete Ceiling Ribs & Utility Ducts (y = 13.0)
    box('rib-1', 'concrete', [-28.0, 13.1, 0.0], [0.9, 1.2, 39.6]),
    box('rib-2', 'concrete', [-14.0, 13.1, 0.0], [0.9, 1.2, 39.6]),
    box('rib-3', 'concrete', [0.0, 13.1, 0.0], [0.9, 1.2, 39.6]),
    box('rib-4', 'concrete', [14.0, 13.1, 0.0], [0.9, 1.2, 39.6]),
    box('rib-5', 'concrete', [28.0, 13.1, 0.0], [0.9, 1.2, 39.6]),
    box('duct-n', 'steel', [0.0, 12.6, -11.5], [78.0, 0.7, 1.2]),
    box('duct-s', 'steel', [0.0, 12.6, 11.5], [78.0, 0.7, 1.2]),
  ];

  const glowLights = [
    { pos: [-22, 12.2, 0], color: 0xdff6ff, scale: 4.2 },
    { pos: [-8, 12.2, 0], color: 0xdff6ff, scale: 4.2 },
    { pos: [8, 12.2, 0], color: 0xdff6ff, scale: 4.2 },
    { pos: [22, 12.2, 0], color: 0xdff6ff, scale: 4.2 },
    { pos: [-16, 11.6, -10], color: 0x2ee6c5, scale: 3.6 },
    { pos: [16, 11.6, -10], color: 0x2ee6c5, scale: 3.6 },
    { pos: [-16, 11.6, 10], color: 0xffaa3b, scale: 3.6 },
    { pos: [16, 11.6, 10], color: 0xffaa3b, scale: 3.6 },
  ];

  const lightShafts = [
    { pos: [-22, 7.2, -10], rotZ: 0.08, radiusTop: 1.0, radiusBot: 3.2, height: 13.5, color: 0x8ae8ff },
    { pos: [22, 7.2, 10], rotZ: -0.08, radiusTop: 1.0, radiusBot: 3.2, height: 13.5, color: 0xffd294 },
  ];

  const movers = [
    {
      type: 'monorail',
      y: 2.0,
      z: -10.0,
      minX: -32,
      maxX: 32,
      speed: 14.5,
      length: 16.0,
      color: 0x2ee6c5,
      collide: true,
    },
    { type: 'fan', pos: [-39.4, 9.8, -10.0], radius: 2.0, axis: 'x', speed: 2.8, color: 0x2ee6c5 },
    { type: 'fan', pos: [39.4, 9.8, 10.0], radius: 2.0, axis: 'x', speed: -2.6, color: 0xffaa3b },
    { type: 'sign', pos: [-19.4, 5.2, -10.0], size: [3.2, 1.1], label: 'EXPRESS', primary: '#2ee6c5', secondary: '#ffffff', rotY: Math.PI * 0.5, swayAmp: 0.05, swayFreq: 1.1 },
    { type: 'sign', pos: [19.4, 5.2, 10.0], size: [3.2, 1.1], label: 'METRO 4', primary: '#ffaa3b', secondary: '#2ee6c5', rotY: -Math.PI * 0.5, swayAmp: 0.05, swayFreq: 1.2 },
    { type: 'sign', pos: [0.0, 5.3, -4.6], size: [3.4, 1.05], label: 'CENTRAL', primary: '#2ee6c5', secondary: '#ffaa3b', rotY: 0, swayAmp: 0.04, swayFreq: 1.0 },
  ];

  return {
    id: 'metro-subway',
    name: 'Subway Station',
    shortName: 'SUBWAY',
    subtitle: 'Dense underground transit hub with tiled column slalom, transfer skywalk, and express commuter train.',
    ambience: 'subway',
    bounds: { minX: -40, maxX: 40, minY: 0, maxY: 14, minZ: -20, maxZ: 20 },
    openCeiling: false,
    wind: { base: [0.55, 0, 0], gustAmp: 0.4, gustFreq: 0.3, turbulence: 0.28 },
    altWeather: null,
    medals: { gold: 40000, silver: 52000, bronze: 68000 },
    atmosphere: {
      bg: 0x0b0f16,
      fogColor: 0x0e131c,
      fogNear: 18,
      fogFar: 78,
      hemiSky: 0xc2daf2,
      hemiGround: 0x262932,
      hemiIntensity: 1.04,
      dirColor: 0xe6f2ff,
      dirIntensity: 0.94,
      dirPos: [14, 13, 6],
      dustColor: 0xaad8e6,
      dustCount: 220,
    },
    floorStyle: 'subway',
    wallStyle: 'subway',
    palette: {
      platform: { color: 0x2a313d, roughness: 0.76, metalness: 0.12 },
      concrete: { color: 0x222731, roughness: 0.86, metalness: 0.08 },
      tileCol: { color: 0x394554, roughness: 0.42, metalness: 0.16 },
      steel: { color: 0x1e2530, roughness: 0.5, metalness: 0.55 },
      trainBody: { color: 0x2f3b4d, roughness: 0.35, metalness: 0.6 },
      accentCyan: { color: 0x2ee6c5, emissive: 0x19a890, emissiveIntensity: 0.95, roughness: 0.3 },
      accentAmber: { color: 0xffaa3b, emissive: 0xc97416, emissiveIntensity: 0.95, roughness: 0.3 },
      accentYellow: { color: 0xf5c542, emissive: 0x705410, emissiveIntensity: 0.45, roughness: 0.55 },
    },
    solids,
    glowLights,
    lightShafts,
    movers,
    gateSpec: { innerWidth: 2.6, innerHeight: 2.2, frameThickness: 0.12, frameDepth: 0.16 },
    gateColors: [0x2ee6c5, 0xffaa3b, 0x4ca8ff, 0xff5e7e],
    launchPad: { x: -24.0, y: 1.12, z: 0.0, yaw: -Math.PI * 0.5 },
    freeSpawn: { x: 26.0, y: 6.75, z: 0.0, yaw: Math.PI * 0.5 },
    orbitDefaultPos: { x: 0, y: 16.0, z: 26.0 },
    orbitDefaultTarget: { x: 0, y: 4.5, z: 0 },
    // 18-gate technical subway circuit threading columns, skywalk, stalled train, & express tunnel
    gates: [
      { id: 1, pos: [-16.0, 3.2, 0.0], normal: [1, 0, 0] },
      { id: 2, pos: [-4.0, 3.2, 0.0], normal: [1, 0, 0] },
      { id: 3, pos: [6.0, 3.4, 0.0], normal: [0.95, 0, 0.3] },
      { id: 4, pos: [14.0, 3.6, 7.5], normal: [0.55, 0.12, 0.82] },
      { id: 5, pos: [14.0, 5.2, 13.5], normal: [-0.95, 0.1, 0.28] },
      { id: 6, pos: [4.0, 6.2, 10.0], normal: [-1.0, 0, 0] },
      { id: 7, pos: [-8.0, 6.2, 10.0], normal: [-0.92, 0.18, -0.35] },
      { id: 8, pos: [-17.5, 9.6, 8.5], normal: [-0.7, 0.1, -0.7] },
      { id: 9, pos: [-26.0, 9.6, 0.0], normal: [0.25, 0, -0.96] },
      { id: 10, pos: [-24.0, 9.6, -12.0], normal: [0.96, 0, -0.25] },
      { id: 11, pos: [-10.0, 9.8, -10.0], normal: [1.0, 0, 0] },
      { id: 12, pos: [6.0, 9.8, -10.0], normal: [1.0, 0, 0] },
      { id: 13, pos: [24.0, 9.6, -10.0], normal: [0.25, 0, 0.96] },
      { id: 14, pos: [26.0, 9.6, 0.0], normal: [-0.95, 0, 0.3] },
      { id: 15, pos: [12.0, 9.8, 0.0], normal: [-1.0, 0, 0] },
      { id: 16, pos: [-4.0, 9.8, 0.0], normal: [-0.92, -0.18, -0.35] },
      { id: 17, pos: [-12.0, 5.2, -10.0], normal: [-0.85, -0.12, 0.5] },
      { id: 18, pos: [-22.0, 3.6, -7.5], normal: [-0.25, 0, 0.96] },
    ],
  };
}

function buildIronMesa() {
  const solids = [
    // 1. North Fly-Through Jet Hangar ([-64, 0, -64], open East-West ends: 56m long x 34.2m wide x 20m tall)
    box('hangar-n-wall-n', 'hangarSteel', [-64, 10.0, -82.0], [56.0, 20.0, 1.8]),
    box('hangar-n-wall-s', 'hangarSteel', [-64, 10.0, -46.0], [56.0, 20.0, 1.8]),
    box('hangar-n-roof', 'hangarRoof', [-64, 21.0, -64.0], [58.0, 2.0, 38.0]),
    box('hangar-n-trim-w', 'accentAmber', [-93.3, 21.0, -64.0], [0.6, 1.2, 37.0]),
    box('hangar-n-trim-e', 'accentAmber', [-34.7, 21.0, -64.0], [0.6, 1.2, 37.0]),

    // 2. South Fly-Through Jet Hangar ([66, 0, 64], open East-West ends)
    box('hangar-s-wall-n', 'hangarSteel', [66, 10.0, 46.0], [56.0, 20.0, 1.8]),
    box('hangar-s-wall-s', 'hangarSteel', [66, 10.0, 82.0], [56.0, 20.0, 1.8]),
    box('hangar-s-roof', 'hangarRoof', [66, 21.0, 64.0], [58.0, 2.0, 38.0]),
    box('hangar-s-trim-w', 'accentCyan', [36.7, 21.0, 64.0], [0.6, 1.2, 37.0]),
    box('hangar-s-trim-e', 'accentCyan', [95.3, 21.0, 64.0], [0.6, 1.2, 37.0]),

    // 3. Air Traffic Control Tower ([8, 0, -76], 38.6m tall + observation cab)
    box('atc-base', 'concrete', [8, 7.0, -76], [12.0, 14.0, 12.0]),
    box('atc-shaft', 'concrete', [8, 22.0, -76], [7.0, 16.0, 7.0]),
    box('atc-cab', 'hangarSteel', [8, 33.5, -76], [13.0, 7.0, 13.0]),
    box('atc-glass', 'accentAmber', [8, 34.0, -76], [13.4, 3.0, 13.4]),
    box('atc-roof', 'hangarRoof', [8, 37.8, -76], [14.6, 1.6, 14.6]),

    // 4. Fuel Depot Tank Farm & Pipe Bridge ([-128, 0, 53])
    cyl('fuel-tank-1', 'fuelTan', [-138, 7.0, 44], 5.5, 5.5, 14.0, 14),
    cyl('fuel-tank-2', 'fuelTan', [-118, 7.0, 44], 5.5, 5.5, 14.0, 14),
    cyl('fuel-tank-3', 'fuelTan', [-138, 7.0, 62], 5.5, 5.5, 14.0, 14),
    cyl('fuel-tank-4', 'fuelTan', [-118, 7.0, 62], 5.5, 5.5, 14.0, 14),
    box('fuel-pipe-deck', 'hangarRoof', [-128, 15.8, 53], [32.0, 1.6, 5.0]),

    // 5. Tarmac Blast Walls & Ambush Revetments (clear of z=-25..+25 runway corridor)
    box('blast-1', 'concrete', [-26, 3.5, 32], [20.0, 7.0, 2.0]),
    box('blast-2', 'concrete', [28, 3.5, -32], [20.0, 7.0, 2.0]),
    box('blast-3', 'concrete', [-106, 3.8, -38], [2.0, 7.6, 18.0]),
    box('blast-4', 'concrete', [108, 3.8, 38], [2.0, 7.6, 18.0]),

    // 6. West Twin Towering Red-Rock Mesas (114m & 104m tall) & Giant Canyon Arch (52m wide x 46m tall)
    box('mesa-w-n1', 'sandstone', [-226, 26.0, -130], [82.0, 52.0, 82.0]),
    box('mesa-w-n2', 'sandstoneTop', [-226, 70.0, -130], [58.0, 36.0, 58.0]),
    box('mesa-w-n3', 'sandstone', [-226, 101.0, -130], [36.0, 26.0, 36.0]),

    box('mesa-w-s1', 'sandstone', [-222, 24.0, 130], [82.0, 48.0, 82.0]),
    box('mesa-w-s2', 'sandstoneTop', [-222, 64.0, 130], [56.0, 32.0, 56.0]),
    box('mesa-w-s3', 'sandstone', [-222, 92.0, 130], [34.0, 24.0, 34.0]),

    // Fly-Through Sandstone Arch (52m wide x 46m tall clear span underneath!)
    box('arch-pillar-n', 'sandstone', [-218, 23.0, -38], [28.0, 46.0, 24.0]),
    box('arch-pillar-s', 'sandstone', [-218, 23.0, 38], [28.0, 46.0, 24.0]),
    box('arch-lintel', 'sandstoneTop', [-218, 54.0, 0], [32.0, 16.0, 108.0]),
    box('arch-cap', 'sandstone', [-218, 67.0, 0], [22.0, 10.0, 72.0]),

    // 7. East Mountain Gorge (136m & 128m tall) & 198m Elevated Concrete Viaduct Bridge
    box('east-ridge-n1', 'sandstone', [230, 32.0, -148], [86.0, 64.0, 96.0]),
    box('east-ridge-n2', 'sandstoneTop', [234, 84.0, -148], [60.0, 40.0, 66.0]),
    box('east-ridge-n3', 'sandstone', [238, 120.0, -148], [34.0, 32.0, 40.0]),

    box('east-ridge-s1', 'sandstone', [230, 30.0, 148], [86.0, 60.0, 96.0]),
    box('east-ridge-s2', 'sandstoneTop', [234, 79.0, 148], [60.0, 38.0, 66.0]),
    box('east-ridge-s3', 'sandstone', [238, 113.0, 148], [34.0, 30.0, 40.0]),

    // Viaduct Bridge Deck (y = 52m, spanning z = -99..+99 with 3 open jet-scale arch bays underneath)
    box('viaduct-deck', 'concrete', [218, 52.0, 0], [20.0, 4.0, 198.0]),
    box('viaduct-rail-w', 'accentAmber', [208.5, 55.2, 0], [0.8, 2.4, 198.0]),
    box('viaduct-rail-e', 'accentAmber', [227.5, 55.2, 0], [0.8, 2.4, 198.0]),
    box('viaduct-pier-n', 'concrete', [218, 25.0, -56], [10.0, 50.0, 10.0]),
    box('viaduct-pier-c', 'concrete', [218, 25.0, 0], [10.0, 50.0, 10.0]),
    box('viaduct-pier-s', 'concrete', [218, 25.0, 56], [10.0, 50.0, 10.0]),

    // 8. North Peak Radar & Radio Spire (peak [36, 0, -206], peak 108m, beacon 163.1m)
    box('peak-n-1', 'sandstone', [36, 26.0, -206], [100.0, 52.0, 76.0]),
    box('peak-n-2', 'sandstoneTop', [36, 68.0, -206], [64.0, 32.0, 52.0]),
    box('peak-n-3', 'sandstone', [36, 96.0, -206], [34.0, 24.0, 34.0]),
    box('spire-mast', 'hangarRoof', [36, 134.0, -206], [2.8, 52.0, 2.8]),
    box('spire-cross-1', 'accentRed', [36, 134.0, -206], [16.0, 1.2, 1.2]),
    box('spire-cross-2', 'accentRed', [36, 148.0, -206], [11.0, 1.2, 1.2]),
    box('spire-beacon', 'accentRed', [36, 161.5, -206], [3.6, 3.2, 3.6]),

    // 9. South Canyon Fortress Outpost ([-32, 0, 206])
    box('outpost-wall-w', 'sandstone', [-74, 18.0, 206], [22.0, 36.0, 62.0]),
    box('outpost-wall-e', 'sandstone', [10, 18.0, 206], [22.0, 36.0, 62.0]),
    box('outpost-bridge', 'concrete', [-32, 30.0, 206], [62.0, 4.0, 16.0]),
    box('outpost-tower-w', 'concrete', [-74, 46.0, 184], [14.0, 20.0, 14.0]),
    box('outpost-tower-e', 'concrete', [10, 46.0, 228], [14.0, 20.0, 14.0]),
    box('outpost-bunker', 'hangarSteel', [-32, 6.0, 224], [28.0, 12.0, 16.0]),

    // 10. Desert Hoodoo Slalom Spires in NW & SE Quadrants
    cyl('hoodoo-nw-1', 'sandstoneTop', [-124, 30.0, -158], 5.2, 8.6, 60.0, 10),
    cyl('hoodoo-nw-2', 'sandstone', [-78, 24.0, -180], 4.4, 7.4, 48.0, 10),
    cyl('hoodoo-se-1', 'sandstoneTop', [128, 33.0, 170], 5.6, 9.0, 66.0, 10),
    cyl('hoodoo-se-2', 'sandstone', [82, 26.0, 188], 4.6, 7.6, 52.0, 10),
  ];

  const glowLights = [
    { pos: [-64, 17.5, -64], color: 0xffb84d, scale: 13.0 },
    { pos: [66, 17.5, 64], color: 0x2ee6c5, scale: 13.0 },
    { pos: [8, 36.5, -76], color: 0xffaa3b, scale: 11.0 },
    { pos: [36, 164.0, -206], color: 0xff4d4d, scale: 14.0 },
    { pos: [-218, 42.0, 0], color: 0xffc878, scale: 16.0 },
    { pos: [218, 56.0, 0], color: 0xffaa3b, scale: 16.0 },
  ];

  const movers = [
    { type: 'radar', pos: [8, 39.2, -76], speed: 1.35 },
    { type: 'windTurbine', pos: [-162, 0, -188], height: 44, radius: 13.0, speed: 0.95 },
    { type: 'windTurbine', pos: [-110, 0, -214], height: 40, radius: 11.8, speed: 1.1 },
    { type: 'soaringBird', center: [-82, 0, -40], y: 72, rx: 62, rz: 48, speed: 0.34 },
    { type: 'soaringBird', center: [94, 0, 44], y: 86, rx: 68, rz: 54, speed: -0.3 },
    { type: 'soaringBird', center: [-152, 0, 70], y: 68, rx: 56, rz: 44, speed: 0.38 },
    { type: 'soaringBird', center: [138, 0, -76], y: 98, rx: 64, rz: 50, speed: -0.28 },
  ];

  return {
    id: 'iron-mesa',
    name: 'Iron Mesa Valley',
    shortName: 'IRON MESA',
    subtitle: 'Expansive 640x560x220m desert airbase & jet canyon PvP arena with giant hangars, rock arch, viaduct, and high-altitude peaks.',
    ambience: 'desert',
    bounds: { minX: -320, maxX: 320, minY: 0, maxY: 220, minZ: -280, maxZ: 280 },
    openCeiling: true,
    wind: { base: [2.2, 0, 0.9], gustAmp: 1.4, gustFreq: 0.25, turbulence: 0.35 },
    altWeather: {
      kind: 'sandstorm',
      label: 'Desert Sandstorm',
      bg: 0x4a2a1c,
      fogColor: 0x5c3422,
      fogNear: 48,
      fogFar: 560,
      hemiSky: 0xffb884,
      hemiGround: 0x3b2216,
      hemiIntensity: 1.05,
      dirColor: 0xff9e5e,
      dirIntensity: 1.18,
      dustColor: 0xf4b678,
      dustCount: 420,
      windStreaks: true,
      windMult: 2.1,
    },
    medals: { gold: 68000, silver: 90000, bronze: 118000 },
    atmosphere: {
      bg: 0x3b6088,
      fogColor: 0x6c7c92,
      fogNear: 95,
      fogFar: 820,
      hemiSky: 0xdbeeff,
      hemiGround: 0x704c34,
      hemiIntensity: 1.15,
      dirColor: 0xffe4b8,
      dirIntensity: 1.32,
      dirPos: [180, 240, 130],
      dustColor: 0xf2c996,
      dustCount: 220,
      windStreaks: false,
    },
    floorStyle: 'desertAirfield',
    wallStyle: 'none',
    hasDesertHorizon: true,
    palette: {
      sandstone: { color: 0x9b5636, roughness: 0.92, metalness: 0.04 },
      sandstoneTop: { color: 0xb66d46, roughness: 0.88, metalness: 0.04 },
      concrete: { color: 0x555c66, roughness: 0.82, metalness: 0.14 },
      hangarSteel: { color: 0x313944, roughness: 0.54, metalness: 0.45 },
      hangarRoof: { color: 0x454f5e, roughness: 0.48, metalness: 0.52 },
      fuelTan: { color: 0x8f7a5b, roughness: 0.62, metalness: 0.25 },
      accentAmber: { color: 0xffaa3b, emissive: 0xb86a14, emissiveIntensity: 0.85, roughness: 0.3 },
      accentCyan: { color: 0x2ee6c5, emissive: 0x189c86, emissiveIntensity: 0.85, roughness: 0.3 },
      accentRed: { color: 0xff4d4d, emissive: 0xd42222, emissiveIntensity: 1.1, roughness: 0.3 },
    },
    solids,
    glowLights,
    movers,
    gateSpec: { innerWidth: 10.5, innerHeight: 8.5, frameThickness: 0.3, frameDepth: 0.34 },
    gateColors: [0xffaa3b, 0x2ee6c5, 0xf59e42, 0x38bdf8],
    launchPad: { x: -146.0, y: 0.1, z: 0.0, yaw: -Math.PI * 0.5 },
    freeSpawn: { x: -12.0, y: 0.1, z: 0.0, yaw: -Math.PI * 0.5 },
    pvpSpawns: [
      { x: -106.0, y: 0.1, z: -64.0, yaw: -Math.PI * 0.5 },
      { x: 110.0, y: 0.1, z: 64.0, yaw: Math.PI * 0.5 },
      { x: -162.0, y: 0.1, z: 0.0, yaw: -Math.PI * 0.5 },
      { x: 158.0, y: 0.1, z: 0.0, yaw: Math.PI * 0.5 },
      { x: 0.0, y: 0.1, z: -136.0, yaw: Math.PI },
      { x: -32.0, y: 0.1, z: 142.0, yaw: 0 },
    ],
    repairPads: [
      { id: 'north-pad', name: 'North Hangar Pad', pos: [-32, 0.1, -72.8], radius: 14 },
      { id: 'south-pad', name: 'South Hangar Pad', pos: [32, 0.1, 72.8], radius: 14 },
    ],
    destructibles: [
      { id: 'im-radar', name: 'ATC Radar Dome', kind: 'radar', pos: [8, 40.5, -76], radius: 4.4, hp: 100 },
      { id: 'im-fuel-n', name: 'North Fuel Silo', kind: 'fuel', pos: [-96, 4.5, -96], radius: 5.5, hp: 120 },
      { id: 'im-fuel-s', name: 'South Fuel Silo', kind: 'fuel', pos: [96, 4.5, 96], radius: 5.5, hp: 120 },
      { id: 'im-sam', name: 'Canyon SAM Pod', kind: 'sam', pos: [10, 5.0, 198], radius: 5.0, hp: 110 },
    ],
    skyZones: [
      { name: 'CENTRAL TARMAC', pos: [0, 36, 0], radius: 40 },
      { name: 'WEST ROCK ARCH', pos: [-218, 32, 0], radius: 42 },
      { name: 'EAST VIADUCT', pos: [218, 62, 0], radius: 42 },
      { name: 'NORTH RADIO PEAK', pos: [36, 128, -206], radius: 46 },
    ],
    orbitDefaultPos: { x: 0, y: 128, z: 248 },
    orbitDefaultTarget: { x: 0, y: 26, z: 0 },
    gates: [
      { id: 1, pos: [-86.0, 10.0, 0.0], normal: [1, 0, 0] },
      { id: 2, pos: [42.0, 11.0, 0.0], normal: [1, 0, 0] },
      { id: 3, pos: [148.0, 20.0, 24.0], normal: [0.85, 0.2, 0.48] },
      { id: 4, pos: [218.0, 26.0, 28.0], normal: [0, 0, 1] },
      { id: 5, pos: [168.0, 34.0, 96.0], normal: [-0.82, 0.15, 0.55] },
      { id: 6, pos: [66.0, 10.5, 64.0], normal: [-1, 0, 0] },
      { id: 7, pos: [-18.0, 16.0, 110.0], normal: [-0.45, 0.1, 0.88] },
      { id: 8, pos: [-32.0, 16.0, 206.0], normal: [-0.95, 0.1, 0.25] },
      { id: 9, pos: [-128.0, 30.0, 120.0], normal: [-0.72, 0.12, -0.68] },
      { id: 10, pos: [-218.0, 22.0, 20.0], normal: [0, 0, -1] },
      { id: 11, pos: [-218.0, 22.0, -20.0], normal: [0, 0, -1] },
      { id: 12, pos: [-164.0, 36.0, -110.0], normal: [0.72, 0.15, -0.68] },
      { id: 13, pos: [-78.0, 32.0, -144.0], normal: [0.92, 0.1, -0.35] },
      { id: 14, pos: [36.0, 124.0, -156.0], normal: [0.88, 0.25, 0.4] },
      { id: 15, pos: [150.0, 72.0, -78.0], normal: [0.5, -0.2, 0.84] },
      { id: 16, pos: [218.0, 66.0, 0.0], normal: [0, 0, 1] },
      { id: 17, pos: [118.0, 36.0, -54.0], normal: [-0.95, -0.15, -0.2] },
      { id: 18, pos: [-64.0, 10.5, -64.0], normal: [-1, 0, 0] },
      { id: 19, pos: [-156.0, 16.0, -30.0], normal: [-0.4, -0.15, 0.9] },
      { id: 20, pos: [-154.0, 10.0, 0.0], normal: [1, 0, 0] },
    ],
  };
}

// Map 10: Glacier Fjord & Carrier Strike (320x280x110m Open-Air Naval + Alpine PvP Arena)
function buildCarrierFjord() {
  const solids = [
    // Nimitz-class Aircraft Carrier CVN-78 centered around [0, 0, 0] (length 136m along X, deck y=14.4)
    // Lower keel + lateral bulkheads leaving bow (-68), stern (+68), and mid-bay elevator openings flyable!
    { id: 'cvn-keel', group: 'carrierHull', center: [0, 1.0, 0], size: [128, 2.0, 28] },
    { id: 'cvn-wall-nw', group: 'carrierHull', center: [-36, 7.2, -13], size: [42, 10.6, 2.4] },
    { id: 'cvn-wall-ne', group: 'carrierHull', center: [36, 7.2, -13], size: [42, 10.6, 2.4] },
    { id: 'cvn-wall-sw', group: 'carrierHull', center: [-36, 7.2, 13], size: [42, 10.6, 2.4] },
    { id: 'cvn-wall-se', group: 'carrierHull', center: [36, 7.2, 13], size: [42, 10.6, 2.4] },
    { id: 'cvn-hangar-pillar-w', group: 'carrierDeck', center: [-18, 7.2, 0], size: [2.4, 10.6, 2.4] },
    { id: 'cvn-hangar-pillar-e', group: 'carrierDeck', center: [18, 7.2, 0], size: [2.4, 10.6, 2.4] },
    // Flight deck top slab (y = 12.6..14.4)
    { id: 'cvn-deck', group: 'carrierDeck', center: [0, 13.5, 0], size: [136, 1.8, 34] },
    { id: 'cvn-bow-sponsor', group: 'carrierHull', center: [-69, 13.2, 0], size: [4, 2.2, 22] },
    // Starboard Island Superstructure (x = 20..42, z = 11..16.5)
    { id: 'cvn-island-base', group: 'carrierIsland', center: [30, 19.2, 13.8], size: [22, 9.6, 5.4] },
    { id: 'cvn-island-bridge', group: 'carrierIsland', center: [31, 25.8, 13.8], size: [15, 3.8, 5.8] },
    { id: 'cvn-island-glass', group: 'accentCyan', center: [31, 26.2, 10.8], size: [13, 1.4, 0.3] },
    { id: 'cvn-island-mast', group: 'carrierIsland', center: [30, 31.2, 13.8], size: [2.4, 7.0, 2.4] },
    { id: 'cvn-island-beacon', group: 'accentRed', center: [30, 35.0, 13.8], size: [1.0, 0.8, 1.0] },
    // Parked deck wing silhouette barriers near aft starboard deck for tactical cover
    { id: 'cvn-blast-deflector', group: 'accentAmber', center: [-30, 15.1, -6], size: [1.2, 1.4, 12] },

    // Escort Guided-Missile Frigate (NW sector x = -62, z = -76)
    { id: 'frig-hull', group: 'carrierHull', center: [-62, 2.6, -76], size: [52, 5.2, 11] },
    { id: 'frig-super', group: 'carrierIsland', center: [-66, 8.2, -76], size: [18, 6.2, 7.5] },
    { id: 'frig-mast', group: 'carrierIsland', center: [-68, 14.5, -76], size: [2.2, 6.8, 2.2] },
    { id: 'frig-heli-glow', group: 'accentCyan', center: [-45, 5.3, -76], size: [10, 0.25, 9] },

    // Offshore Oil & Fuel Rig (SE sector x = 84, z = 64) with fly-under crossbeam legs
    { id: 'rig-leg-nw', group: 'rigSteel', center: [74, 8.5, 54], size: [3.2, 17, 3.2] },
    { id: 'rig-leg-ne', group: 'rigSteel', center: [94, 8.5, 54], size: [3.2, 17, 3.2] },
    { id: 'rig-leg-sw', group: 'rigSteel', center: [74, 8.5, 74], size: [3.2, 17, 3.2] },
    { id: 'rig-leg-se', group: 'rigSteel', center: [94, 8.5, 74], size: [3.2, 17, 3.2] },
    { id: 'rig-platform', group: 'carrierDeck', center: [84, 17.5, 64], size: [28, 1.8, 28] },
    { id: 'rig-derrick', group: 'rigSteel', center: [79, 27.0, 58], size: [5.5, 17.2, 5.5] },
    { id: 'rig-flare-tip', group: 'accentAmber', center: [79, 36.2, 58], size: [1.4, 1.2, 1.4] },

    // West Glacier Sea Cave Arch (x = -112, z = -14..42, 26m wide x 24m tall tunnel!)
    { id: 'w-glacier-n', group: 'rock', center: [-112, 22, -26], size: [28, 44, 24] },
    { id: 'w-glacier-s', group: 'rock', center: [-112, 22, 34], size: [28, 44, 26] },
    { id: 'w-glacier-span', group: 'snowCap', center: [-112, 33, 4], size: [30, 18, 36] },
    { id: 'w-glacier-peak', group: 'snowCap', center: [-122, 28, 58], size: [26, 56, 26] },

    // North Alpine Fjord Ridge & Outpost Peak (z = -112)
    { id: 'n-fjord-w', group: 'rock', center: [-52, 24, -116], size: [48, 48, 28] },
    { id: 'n-fjord-w-cap', group: 'snowCap', center: [-52, 51, -116], size: [36, 8, 22] },
    { id: 'n-fjord-e', group: 'rock', center: [38, 28, -114], size: [54, 56, 30] },
    { id: 'n-fjord-e-cap', group: 'snowCap', center: [38, 58, -114], size: [40, 8, 24] },
    { id: 'n-outpost-plinth', group: 'carrierDeck', center: [94, 10, -88], size: [26, 20, 26] },

    // East Glacier Twin Archway (x = 114, z = -42..16)
    { id: 'e-glacier-n', group: 'rock', center: [114, 21, -40], size: [26, 42, 22] },
    { id: 'e-glacier-s', group: 'rock', center: [114, 21, 16], size: [26, 42, 22] },
    { id: 'e-glacier-span', group: 'snowCap', center: [114, 31, -12], size: [28, 16, 34] },

    // South Fortress Iceberg + Strait
    { id: 's-berg-w', group: 'snowCap', center: [-48, 18, 96], size: [38, 36, 28] },
    { id: 's-berg-e', group: 'rock', center: [18, 21, 104], size: [44, 42, 30] },
    { id: 's-berg-e-cap', group: 'snowCap', center: [18, 44, 104], size: [32, 6, 22] },
  ];

  const glowLights = [
    { pos: [30, 35.6, 13.8], color: 0xff4d4d, scale: 8.5 },
    { pos: [-62, 14.5, 0], color: 0x2ee6c5, scale: 7.0 },
    { pos: [62, 14.5, 0], color: 0xf59e42, scale: 7.0 },
    { pos: [-45, 7.0, -76], color: 0x2ee6c5, scale: 7.5 },
    { pos: [79, 37.0, 58], color: 0xffaa3b, scale: 9.5 },
    { pos: [-112, 18.0, 4], color: 0x38bdf8, scale: 11.0 },
    { pos: [114, 17.0, -12], color: 0x38bdf8, scale: 11.0 },
  ];

  const movers = [
    { type: 'radar', pos: [30, 34.8, 13.8], speed: 1.4 },
    { type: 'radar', pos: [-68, 18.2, -76], speed: 1.6 },
    { type: 'soaringBird', center: [-40, 0, -40], y: 46, rx: 36, rz: 26, speed: 0.36 },
    { type: 'soaringBird', center: [50, 0, 36], y: 52, rx: 40, rz: 28, speed: -0.32 },
  ];

  return {
    id: 'carrier-fjord',
    name: 'Glacier Fjord & Carrier Strike',
    shortName: 'CARRIER FJORD',
    subtitle: '320x280m arctic sea & 135m CVN-78 Carrier strike zone with fly-through hangar, frigate, oil rig, and glacier caves.',
    ambience: 'arctic',
    bounds: { minX: -160, maxX: 160, minY: 0, maxY: 110, minZ: -140, maxZ: 140 },
    openCeiling: true,
    wind: { base: [2.8, 0, -1.2], gustAmp: 1.6, gustFreq: 0.28, turbulence: 0.42 },
    altWeather: {
      kind: 'squall',
      label: 'Arctic Squall',
      bg: 0x101c2b,
      fogColor: 0x1b2d42,
      fogNear: 26,
      fogFar: 250,
      hemiSky: 0x7aa4d4,
      hemiGround: 0x0b1624,
      hemiIntensity: 0.95,
      dirColor: 0xb8d8ff,
      dirIntensity: 1.05,
      snow: { count: 720, color: 0xeaf4ff, size: 0.32 },
      windStreaks: true,
      lightning: true,
      windMult: 2.2,
    },
    medals: { gold: 48000, silver: 64000, bronze: 82000 },
    atmosphere: {
      bg: 0x264b70,
      fogColor: 0x5c80a6,
      fogNear: 65,
      fogFar: 380,
      hemiSky: 0xd8ecff,
      hemiGround: 0x1a3248,
      hemiIntensity: 1.18,
      dirColor: 0xffdfb8,
      dirIntensity: 1.32,
      dirPos: [-90, 115, 70],
      snow: { count: 260, color: 0xffffff, size: 0.22 },
      windStreaks: false,
    },
    floorStyle: 'arcticOcean',
    wallStyle: 'none',
    hasArcticHorizon: true,
    carrierDeck: { pos: [0, 14.45, 0], width: 136, depth: 34 },
    palette: {
      carrierHull: { color: 0x2a333f, roughness: 0.64, metalness: 0.38 },
      carrierDeck: { color: 0x252b34, roughness: 0.78, metalness: 0.18 },
      carrierIsland: { color: 0x4b5666, roughness: 0.54, metalness: 0.32 },
      rigSteel: { color: 0x624e3c, roughness: 0.56, metalness: 0.48 },
      rock: { color: 0x3b4858, roughness: 0.92, metalness: 0.06 },
      snowCap: { color: 0xdbe7f4, roughness: 0.86, metalness: 0.04 },
      accentAmber: { color: 0xffaa3b, emissive: 0xb86a14, emissiveIntensity: 0.9, roughness: 0.3 },
      accentCyan: { color: 0x2ee6c5, emissive: 0x189c86, emissiveIntensity: 0.9, roughness: 0.3 },
      accentRed: { color: 0xff4d4d, emissive: 0xd42222, emissiveIntensity: 1.1, roughness: 0.3 },
    },
    solids,
    glowLights,
    movers,
    gateSpec: { innerWidth: 6.5, innerHeight: 5.2, frameThickness: 0.22, frameDepth: 0.26 },
    gateColors: [0x38bdf8, 0x2ee6c5, 0xffaa3b, 0x7df9ff],
    launchPad: { x: 42.0, y: 14.5, z: -2.0, yaw: Math.PI * 0.5 },
    freeSpawn: { x: 30.0, y: 14.5, z: -2.0, yaw: Math.PI * 0.5 },
    pvpSpawns: [
      { x: 42.0, y: 14.5, z: -4.0, yaw: Math.PI * 0.5 },
      { x: -45.0, y: 5.6, z: -76.0, yaw: -Math.PI * 0.35 },
      { x: 86.0, y: 18.6, z: 68.0, yaw: Math.PI * 0.75 },
      { x: -48.0, y: 14.5, z: 4.0, yaw: -Math.PI * 0.5 },
      { x: 94.0, y: 20.2, z: -88.0, yaw: Math.PI * 0.25 },
      { x: -16.0, y: 14.5, z: -6.0, yaw: 0 },
    ],
    repairPads: [
      { id: 'cvn-pad', name: 'CVN-78 Flight Deck', pos: [-10, 14.5, -2], radius: 14 },
      { id: 'frigate-pad', name: 'Frigate Helipad', pos: [-45, 5.5, -76], radius: 7 },
      { id: 'rig-pad', name: 'Oil Rig Helipad', pos: [88, 18.5, 68], radius: 8 },
    ],
    destructibles: [
      { id: 'cf-cvn-radar', name: 'CVN-78 Island Radar', kind: 'radar', pos: [30, 35.8, 13.8], radius: 3.6, hp: 120 },
      { id: 'cf-rig-fuel', name: 'Oil Rig Fuel Tank', kind: 'fuel', pos: [79, 20.5, 68], radius: 4.6, hp: 130 },
      { id: 'cf-frig-sam', name: 'Frigate SAM Battery', kind: 'sam', pos: [-56, 7.2, -76], radius: 3.8, hp: 110 },
      { id: 'cf-north-radar', name: 'Fjord Outpost Radar', kind: 'radar', pos: [94, 21.5, -88], radius: 4.0, hp: 115 },
    ],
    skyZones: [
      { name: 'CARRIER DECK', pos: [0, 24, 0], radius: 26 },
      { name: 'WEST SEA CAVE', pos: [-112, 16, 4], radius: 24 },
      { name: 'OIL RIG TOWER', pos: [84, 30, 64], radius: 25 },
      { name: 'ESCORT FRIGATE', pos: [-62, 18, -76], radius: 24 },
    ],
    orbitDefaultPos: { x: -40, y: 68, z: 128 },
    orbitDefaultTarget: { x: 0, y: 16, z: 0 },
    gates: [
      { id: 1, pos: [6.0, 18.5, -2.0], normal: [-1, 0, 0] },
      { id: 2, pos: [-48.0, 18.5, -2.0], normal: [-1, 0, 0] },
      { id: 3, pos: [-58.0, 7.5, 0.0], normal: [1, 0, 0] },
      { id: 4, pos: [0.0, 7.5, 0.0], normal: [1, 0, 0] },
      { id: 5, pos: [62.0, 9.0, -8.0], normal: [0.6, 0.15, -0.78] },
      { id: 6, pos: [114.0, 12.0, -12.0], normal: [0, 0, -1] },
      { id: 7, pos: [94.0, 26.0, -88.0], normal: [-0.85, 0.1, -0.5] },
      { id: 8, pos: [0.0, 24.0, -96.0], normal: [-1, 0, 0] },
      { id: 9, pos: [-62.0, 16.0, -76.0], normal: [-0.35, -0.1, 0.92] },
      { id: 10, pos: [-112.0, 13.0, -10.0], normal: [0, 0, 1] },
      { id: 11, pos: [-112.0, 13.0, 18.0], normal: [0, 0, 1] },
      { id: 12, pos: [-84.0, 20.0, 62.0], normal: [0.75, 0.1, 0.65] },
      { id: 13, pos: [-14.0, 22.0, 82.0], normal: [0.95, 0.05, -0.25] },
      { id: 14, pos: [52.0, 24.0, 72.0], normal: [0.85, 0.1, -0.45] },
      { id: 15, pos: [84.0, 10.0, 64.0], normal: [0.2, 0.1, 0.95] },
      { id: 16, pos: [79.0, 32.0, 58.0], normal: [-0.85, 0.15, -0.5] },
      { id: 17, pos: [48.0, 22.0, 22.0], normal: [-0.82, -0.15, -0.55] },
      { id: 18, pos: [30.0, 28.0, 6.0], normal: [-0.95, -0.15, -0.2] },
      { id: 19, pos: [-24.0, 22.0, -24.0], normal: [0.9, -0.1, 0.4] },
      { id: 20, pos: [20.0, 18.5, -2.0], normal: [-1, 0, 0] },
    ],
  };
}

export const MAPS = {
  'neon-bando': buildNeonBando(),
  'gym-whoop': buildGymWhoop(),
  'moonlit-rooftops': buildMoonlitRooftops(),
  'abandoned-factory': buildAbandonedFactory(),
  'flooded-quarry': buildFloodedQuarry(),
  'neon-downtown': buildNeonDowntown(),
  'red-rock-canyon': buildRedRockCanyon(),
  'metro-subway': buildMetroSubway(),
  'iron-mesa': buildIronMesa(),
  'carrier-fjord': buildCarrierFjord(),
};

export const MAP_ORDER = [
  'neon-bando',
  'gym-whoop',
  'moonlit-rooftops',
  'abandoned-factory',
  'flooded-quarry',
  'neon-downtown',
  'red-rock-canyon',
  'metro-subway',
  'iron-mesa',
  'carrier-fjord',
];

export function getMapDef(id) {
  return MAPS[id] || MAPS['neon-bando'];
}
