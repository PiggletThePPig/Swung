// =========================================================================
// Game Mode Course Builders:
//   1) TAG Arena: Spherical 3D arena of floating islands around a central
//      Main Island (50 m/s top speed cap, direct or shared-rock tagging!)
//   2) CHALLENGE Gauntlet: 10 intentional, gradually harder precision stages
//      with crimson hazard traps, swinging pendulums, scissor gates, orbital
//      guards, glowing checkpoint islands, and a Grand Summit Trophy!
// =========================================================================

export const TAG_MAX_SPEED = 50;
export const TAG_MAX_REACH = 37.5;
export const CHALLENGE_MAX_SPEED = 50;
export const TAG_VOID_Y = -78;

export const HNS_SEEKER_MAX_SPEED = 90;
export const HNS_SEEKER_MAX_REACH = 45;
export const HNS_HIDER_MAX_SPEED = 30;
export const HNS_HIDER_MAX_REACH = 30;
export const HNS_VOID_Y = -80;
export const HNS_MAIN_ISLAND_R = 22.0;
export const HNS_CRYSTAL_ID = 9001;
export const HNS_HIDE_MINUS_ID = 9002;
export const HNS_HIDE_PLUS_ID = 9003;
export const HNS_GAME_MINUS_ID = 9004;
export const HNS_GAME_PLUS_ID = 9005;
export const BEYOND_COLORS = ['#f6b8e8', '#9ee8ff', '#9cf7dd']; // Dream Pink, Dream Blue, Aurora Mint!

export const CHALLENGE_STAGES = [
  { idx: 0, name: 'First Steps',      subtitle: 'Clear the Crimson Hurdle',       pos: [0, 0, 0],     voidY: -22 },
  { idx: 1, name: 'The Needle',       subtitle: 'Thread the Crimson Window',      pos: [0, 0, 72],    voidY: -22 },
  { idx: 2, name: 'Pendulum Gate',    subtitle: 'Time the 3 Swinging Blades',     pos: [0, 0, 152],   voidY: -22 },
  { idx: 3, name: 'Under & Over',     subtitle: 'Shape Your Swing Arc',           pos: [0, 0, 244],   voidY: -22 },
  { idx: 4, name: 'Slalom Pillars',   subtitle: 'Carve Left & Right',             pos: [0, 2, 344],   voidY: -22 },
  { idx: 5, name: 'Elevator Shaft',   subtitle: 'Climb 36m Past the Sweepers',    pos: [0, 4, 456],   voidY: -20 },
  { idx: 6, name: 'Orbital Guards',   subtitle: 'Grab the Core, Dodge the Orbs',  pos: [0, 38, 550],  voidY: 8   },
  { idx: 7, name: 'Scissor Bridges',  subtitle: 'Moving Holds & Closing Gates',   pos: [0, 36, 668],  voidY: 6   },
  { idx: 8, name: 'Sky Needle Dive',  subtitle: 'High-Speed Staggered Windows',   pos: [0, 34, 782],  voidY: -10 },
  { idx: 9, name: 'The Grand Finale', subtitle: 'Master Everything to Summit!',   pos: [0, 18, 912],  voidY: -10 },
  { idx: 10, name: 'GRAND SUMMIT',    subtitle: '🏆 CHALLENGE COMPLETE! 🏆',       pos: [0, 30, 1064], voidY: -4  },
];

// Single source of truth for Challenge Needle portals (sleek compact boxes + anti-bypass "NICE TRY!" plane!)
export const CHALLENGE_NEEDLES = [
  { stageIdx: 1, cx: 0,    cy: 8.0,  z: 110,  openW: 10.8, openH: 10.8, frameThick: 3.2, depth: 2.8 },
  { stageIdx: 8, cx: 2.5,  cy: 26.0, z: 822,  openW: 9.8,  openH: 9.8,  frameThick: 3.4, depth: 2.6 },
  { stageIdx: 8, cx: -2.5, cy: 20.0, z: 876,  openW: 9.8,  openH: 9.8,  frameThick: 3.4, depth: 2.6 },
  { stageIdx: 9, cx: 0,    cy: 36.5, z: 1026, openW: 11.5, openH: 12.5, frameThick: 3.4, depth: 2.8 },
];

// Deterministic Fibonacci sphere point generator for ultra-even 3D island spacing
function fibSpherePoint(i, n, radius, centerY, yMin, yMax, yawOffset = 0) {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const t = (i + 0.5) / n;
  const ny = 1 - 2 * t; // +1 (top) -> -1 (bottom)
  const rXZ = Math.sqrt(Math.max(0, 1 - ny * ny));
  const theta = golden * i + yawOffset;
  const x = Math.cos(theta) * rXZ * radius;
  const z = Math.sin(theta) * rXZ * radius;
  const y = Math.max(yMin, Math.min(yMax, centerY + ny * radius * 0.92));
  return [x, y, z];
}

// =========================================================================
// MODE 1: TAG — Spherical 3D Arena Around the Central Main Island!
// =========================================================================
export function populateTagArena(C, rnd) {
  const R = (a, b) => a + rnd() * (b - a);

  // 1. Central Main Island (0, 0, 0) — flat octagonal sanctuary plaza at y = 0!
  // With ry = 5.8, terraced top sits at cy + 2.90 -> cy = -2.90 puts exact flat top at y = 0!
  C.boulder(0, -2.90, 0, 15.2, 5.8, 15.2, 0, 'main', true, false, false);

  // 4 compass pink launch bounce pads around the Main Island rim so players can burst out in ANY direction!
  const padDirs = [
    [0, 10.4], [0, -10.4], [10.4, 0], [-10.4, 0],
  ];
  for (const [px, pz] of padDirs) {
    C.box(px, 0.22, pz, 4.4, 0.44, 4.4, '#ff599e', 'bouncy');
  }

  // Central landmark trees on the 4 diagonal corners of the Main Island
  C.addTree(8.6, 0, 8.6, 1.08, 11);
  C.addTree(-8.6, 0, 8.6, 0.98, 22);
  C.addTree(8.6, 0, -8.6, 1.04, 33);
  C.addTree(-8.6, 0, -8.6, 1.12, 44);

  // Overhead central grapple crown rock right above the Main Island (instant vertical slingshot!)
  C.boulder(0, 23.0, 0, 4.6, 3.8, 4.6, 2, 'alt', true, true, false);

  // 2. Inner Spherical Shell (18 floating islands at R = 38m around (0, 14, 0))
  const innerN = 18;
  for (let i = 0; i < innerN; i++) {
    const [ix, iy, iz] = fibSpherePoint(i, innerN, 38, 14, -18, 48, 0.3);
    // Keep slightly clear of the central vertical crown column
    if (Math.hypot(ix, iz) < 12 && Math.abs(iy - 23.0) < 11) continue;
    const rx = R(4.0, 5.4), ry = R(3.4, 4.4), rz = R(4.0, 5.4);
    const cap = i % 2 === 0 ? 'main' : 'alt';
    C.boulder(ix, iy, iz, rx, ry, rz, i % 6, cap, true, i % 3 === 0, i % 4 === 1);
  }

  // 3. Outer Spherical Shell (32 larger floating islands at R = 72m around (0, 18, 0))
  const outerN = 32;
  let lowPadsPlaced = 0;
  for (let i = 0; i < outerN; i++) {
    const [ox, oy, oz] = fibSpherePoint(i, outerN, 72, 18, -30, 80, 2.4);
    const rx = R(5.0, 7.0), ry = R(4.0, 5.4), rz = R(5.0, 7.0);
    const cap = i % 2 === 0 ? 'alt' : 'main';
    const isLow = oy < -8 && lowPadsPlaced < 8;
    C.boulder(ox, oy, oz, rx, ry, rz, (i + 2) % 6, cap, true, !isLow && i % 2 === 0, i % 5 === 0);
    if (isLow) {
      // Recovery pink bounce pad seated cleanly on the flat top of lower-hemisphere islands!
      const topY = oy + ry * 0.32 + Math.max(0.85, ry * 0.36) * 0.5;
      C.box(ox, topY + 0.22, oz, 4.6, 0.44, 4.6, '#ff599e', 'bouncy');
      lowPadsPlaced++;
    }
  }

  // 4. Mid-Shell Dynamic Orbiting Rocks (8 moving holds weaving between inner & outer shells!)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.4;
    const rad = 55;
    const mx = Math.cos(a) * rad;
    const mz = Math.sin(a) * rad;
    const my = 8 + (i % 4) * 10;
    const mType = i % 2 === 0 ? 'orbitXY' : 'bobY';
    C.moverBoulder(mx, my, mz, 3.8, 3.2, 3.8, {
      type: mType,
      amp: mType === 'orbitXY' ? 7.2 : 8.2,
      amp2: 5.4,
      freq: 0.76 + (i % 4) * 0.12,
      phase: i * 0.95,
    }, i % 6, 'rock');
  }

  // 5. Distant Sky-Colosseum Horizon Framing Islands (R = 148m, grabbable far edge landmarks)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.22;
    const sx = Math.cos(a) * 148;
    const sz = Math.sin(a) * 148;
    const sy = 6 + Math.sin(i * 1.7) * 30;
    C.addScenic(sx, sy, sz, 15, 13, 15, i % 6, i % 2 === 1, true, i % 2 === 0);
  }
}

// =========================================================================
// MODE 2: CHALLENGE — 10 Hand-Crafted Intentional Precision Stages!
// Every checkpoint island sits flat at its exact stage y; every obstacle is
// readable from the checkpoint before jumping, with rising skill mastery!
// =========================================================================
export function populateChallengeCourse(C) {
  // Helper: flat sanctuary Checkpoint Island with exact walkable deck at y + glowing checkpoint beacon!
  const makeCheckpoint = (idx, isFinish = false) => {
    const st = CHALLENGE_STAGES[idx];
    const [x, y, z] = st.pos;
    const r = idx === 0 ? 7.6 : (isFinish ? 9.0 : 6.6);
    const ry = 4.4; // flat plateau top sits exactly +2.20 above center!
    C.boulder(x, y - 2.20, z, r, ry, r, idx % 6, idx % 2 === 0 ? 'main' : 'alt', true, false, false);
    C.checkpoint(idx, x, y, z, isFinish, st.name);
    // Subtle decorative trees flanking the back corners (never blocking the forward sightline!)
    if (!isFinish) {
      C.addTree(x - r * 0.62, y, z - r * 0.42, 0.85, idx * 7 + 1);
      C.addTree(x + r * 0.62, y, z - r * 0.42, 0.85, idx * 7 + 2);
    }
    return { x, y, z };
  };

  // Helper: sleek framed crimson hazard portal centered at (cx, cy, z) with opening openW × openH.
  // Going around the outside triggers the invisible "NICE TRY!" anti-bypass reset!
  const makeHazardWindow = (needle) => {
    const { cx, cy, z, openW, openH, frameThick = 3.2, depth = 2.8 } = needle;
    const halfW = openW * 0.5, halfH = openH * 0.5;
    const fullW = openW + frameThick * 2;
    // Left & right crimson frame pillars
    C.box(cx - halfW - frameThick * 0.5, cy, z, frameThick, openH + frameThick * 2, depth, '#ff2e55', 'hazard');
    C.box(cx + halfW + frameThick * 0.5, cy, z, frameThick, openH + frameThick * 2, depth, '#ff2e55', 'hazard');
    // Top & bottom crimson lintels
    C.box(cx, cy + halfH + frameThick * 0.5, z, fullW, frameThick, depth, '#ff2e55', 'hazard');
    C.box(cx, cy - halfH - frameThick * 0.5, z, fullW, frameThick, depth, '#ff2e55', 'hazard');
  };

  // Helper: safe core boulder guarded by N fast spiked crimson magma orbs in XY, XZ, or YZ planes!
  const makeOrbitalGuard = (cx, cy, cz, orbitR, freq, orbCount = 3, orbR = 2.35, phase0 = 0, coreR = 3.0, plane = 'orbitXY') => {
    if (coreR > 0) {
      C.boulder(cx, cy, cz, coreR, coreR * 0.82, coreR, Math.abs(Math.round(cz)) % 6, 'alt', true, false, false);
    }
    for (let k = 0; k < orbCount; k++) {
      const ph = phase0 + (k / orbCount) * Math.PI * 2;
      C.moverBoulder(cx, cy, cz, orbR, orbR, orbR, {
        type: plane, amp: orbitR, amp2: orbitR, freq, phase: ph,
      }, k % 6, 'hazardOrb');
    }
  };

  // Build all 11 checkpoint islands (CP 0 Start .. CP 9 .. CP 10 Grand Summit!)
  for (let i = 0; i <= 10; i++) {
    makeCheckpoint(i, i === 10);
  }

  // -----------------------------------------------------------------------
  // STAGE 1 (z = 0 -> 72): "First Steps"
  // Teaches: crisp single-swing launch + clearing a glowing low crimson wall.
  // -----------------------------------------------------------------------
  C.boulder(0, 14.5, 22, 4.2, 3.2, 4.2, 1, 'main', true, false, false);
  // Low crimson hurdle sitting squarely beneath the mid-gap — swing cleanly OVER it!
  C.box(0, 1.8, 36, 17, 4.0, 2.8, '#ff2e55', 'hazard');
  C.boulder(0, 14.5, 49, 4.2, 3.2, 4.2, 2, 'alt', true, false, false);

  // -----------------------------------------------------------------------
  // STAGE 2 (z = 72 -> 152): "The Needle"
  // Teaches: aiming your release cleanly through a compact crimson portal (going around -> NICE TRY!)
  // -----------------------------------------------------------------------
  C.boulder(-3.6, 14.0, 92, 4.0, 3.1, 4.0, 3, 'main', true, false, false);
  // Compact framed 10.8m × 10.8m crimson portal at z = 110 (anti-bypass plane resets with "NICE TRY!")
  makeHazardWindow(CHALLENGE_NEEDLES[0]);
  // Clean catch boulder framed straight through the portal!
  C.boulder(0, 13.8, 126, 4.2, 3.2, 4.2, 4, 'alt', true, false, false);

  // -----------------------------------------------------------------------
  // STAGE 3 (z = 152 -> 244): "Pendulum Gate"
  // Teaches: reading rhythmic timing on THREE giant swinging blades each offset by 60° (π/3)!
  // -----------------------------------------------------------------------
  C.boulder(-4.5, 14.5, 170, 3.8, 3.0, 3.8, 0, 'main', true, false, false);
  // Giant Swinging Crimson Pendulum #1 (0° phase)
  C.moverBoulder(0, 6.2, 182, 3.6, 3.6, 3.6, {
    type: 'pendulumX', L: 17.5, maxAngle: 0.72, freq: 1.02, phase: 0,
  }, 0, 'hazardPendulum');
  C.boulder(4.5, 14.5, 194, 3.8, 3.0, 3.8, 1, 'alt', true, false, false);
  // Giant Swinging Crimson Pendulum #2 (60° = π/3 offset!)
  C.moverBoulder(0, 6.2, 206, 3.6, 3.6, 3.6, {
    type: 'pendulumX', L: 17.5, maxAngle: 0.72, freq: 1.02, phase: Math.PI / 3,
  }, 1, 'hazardPendulum');
  C.boulder(-4.5, 14.5, 218, 3.8, 3.0, 3.8, 2, 'main', true, false, false);
  // Giant Swinging Crimson Pendulum #3 (120° = 2π/3 offset!)
  C.moverBoulder(0, 6.2, 230, 3.6, 3.6, 3.6, {
    type: 'pendulumX', L: 17.5, maxAngle: 0.72, freq: 1.02, phase: (2 * Math.PI) / 3,
  }, 2, 'hazardPendulum');
  C.boulder(0, 14.5, 240, 3.6, 2.9, 3.6, 3, 'alt', true, false, false);

  // -----------------------------------------------------------------------
  // STAGE 4 (z = 244 -> 344): "Under & Over"
  // Teaches: vertical arc shaping — dip UNDER a high curtain, vault OVER a wall,
  // then clear a vertical bobbing hazard bar!
  // -----------------------------------------------------------------------
  C.boulder(0, 14.5, 264, 4.0, 3.1, 4.0, 3, 'main', true, false, false);
  // High hanging crimson curtain (y = 10.5 .. 22.5) -> dip smoothly UNDER!
  C.box(0, 16.5, 276, 18, 12.0, 2.6, '#ff2e55', 'hazard');
  // Lower catch boulder swings your momentum upward right past the curtain!
  C.boulder(0, 11.5, 290, 3.9, 2.9, 3.9, 4, 'alt', true, false, false);
  // Tall low wall (y = -5 .. +6.5) -> rise cleanly OVER!
  C.box(0, 0.75, 304, 18, 11.5, 2.6, '#ff2e55', 'hazard');
  C.boulder(0, 16.5, 318, 4.0, 3.1, 4.0, 5, 'main', true, false, false);
  // Vertical bobbing crimson sweeper bar right before CP 4
  C.moverBox(0, 7.5, 330, 16.5, 2.4, 2.4, {
    type: 'bobY', amp: 5.5, freq: 1.15, phase: 0.5,
  }, 'hazard');

  // -----------------------------------------------------------------------
  // STAGE 5 (z = 344 -> 456): "Slalom Pillars"
  // Teaches: alternating left-arm / right-arm serpentine carving around tall pillars!
  // -----------------------------------------------------------------------
  // Pillar 1 blocks right-center -> swing wide LEFT using left anchor!
  C.boulder(-9.5, 15.0, 366, 3.9, 3.1, 3.9, 0, 'main', true, false, false);
  C.box(3.5, 9.0, 374, 8.5, 22, 3.4, '#ff2e55', 'hazard');
  // Pillar 2 blocks left-center -> carve back wide RIGHT!
  C.boulder(9.5, 15.5, 392, 3.9, 3.1, 3.9, 2, 'alt', true, false, false);
  C.box(-3.5, 9.5, 400, 8.5, 22, 3.4, '#ff2e55', 'hazard');
  // Pillar 3 blocks right-center -> carve LEFT once more!
  C.boulder(-9.5, 16.0, 418, 3.9, 3.1, 3.9, 4, 'main', true, false, false);
  C.box(3.5, 10.0, 426, 8.5, 22, 3.4, '#ff2e55', 'hazard');
  // Final centering catch boulder into CP 5 (y = 4)
  C.boulder(4.0, 16.5, 440, 3.9, 3.0, 3.9, 1, 'alt', true, false, false);

  // -----------------------------------------------------------------------
  // STAGE 6 (z = 456 -> 550): "Elevator Shaft"
  // HARDCORE precision climb (+34m!) inside a sealed, ribbed crimson chimney
  // with stepped ceilings, fast sweepers, horizontal & vertical crusher doors,
  // and moving elevator holds — zero wide-swinging or sky-cheesing!
  // -----------------------------------------------------------------------
  // Precision pink bounce pad at the front of CP 5 (y = 4) launches you straight into the shaft!
  C.ramp(0, 4.0, 4.44, 458.5, 460.1, 4.6, '#ffcf5c');
  C.box(0, 4.22, 462.1, 4.6, 0.44, 3.8, '#ff599e', 'bouncy');

  // Tight left & right obsidian/crimson chimney walls (inner clearance x = [-9.2..+9.2] = 18.4m wide!)
  C.box(-10.4, 28.0, 505, 2.4, 76.0, 72.0, '#ff2e55', 'hazard');
  C.box(10.4,  28.0, 505, 2.4, 76.0, 72.0, '#ff2e55', 'hazard');
  // Stepped overhead crimson chimney ceilings — prevents catapulting over the shaft!
  C.box(0, 34.5, 482, 22.0, 2.6, 26.0, '#ff2e55', 'hazard');
  C.box(0, 47.5, 508, 22.0, 2.6, 26.0, '#ff2e55', 'hazard');
  C.box(0, 60.5, 531, 22.0, 2.6, 20.0, '#ff2e55', 'hazard');

  // Trap #1: Fast horizontal entry beam sweeping across your bounce-pad climb (only 7m open lane!)
  C.moverBox(0, 17.5, 474, 11.4, 2.8, 2.6, { type: 'slideX', amp: 3.5, freq: 1.65, phase: 0 }, 'hazard');
  // Compact Hold #1
  C.boulder(-4.8, 22.0, 480, 2.7, 2.2, 2.7, 1, 'main', true, false, false);

  // Trap #2: Full-height twin horizontal elevator blast doors slamming shut right up to Ceiling #1!
  C.moverBox(-6.8, 27.5, 490, 8.4, 8.6, 2.6, { type: 'slideX', amp: 2.5, freq: 1.62, phase: 0 }, 'hazard');
  C.moverBox(6.8,  27.5, 490, 8.4, 8.6, 2.6, { type: 'slideX', amp: 2.5, freq: 1.62, phase: Math.PI }, 'hazard');
  C.box(0, 11.0, 490, 19.0, 4.0, 2.6, '#ff2e55', 'hazard');
  // Moving Hold #2 (vertical bobbing stone — catch it right through the opening crusher jaws!)
  C.moverBoulder(4.8, 32.5, 499, 2.8, 2.2, 2.8, { type: 'bobY', amp: 3.4, freq: 1.38, phase: 0.4 }, 3, 'rock');

  // Trap #3: Twin opposing VERTICAL elevator guillotine doors slamming shut to a 0.8m slit!
  C.moverBox(0, 40.0, 509, 18.8, 3.2, 2.6, { type: 'bobY', amp: 4.0, freq: 1.58, phase: 0 }, 'hazard');
  C.moverBox(0, 28.0, 509, 18.8, 3.2, 2.6, { type: 'bobY', amp: 4.0, freq: 1.58, phase: Math.PI }, 'hazard');
  // Moving Hold #3 (horizontal sliding stone right behind the vertical elevator doors!)
  C.moverBoulder(0, 42.5, 518, 2.7, 2.2, 2.7, { type: 'slideX', amp: 4.6, freq: 1.42, phase: 1.1 }, 5, 'rock');

  // Trap #4: High-speed exit sweeper + lower crimson lip forcing a crisp high vault onto CP 6!
  C.moverBox(0, 46.0, 528, 12.0, 3.0, 2.6, { type: 'slideX', amp: 3.2, freq: 1.80, phase: 0.7 }, 'hazard');
  C.box(0, 36.0, 535, 19.2, 5.0, 2.6, '#ff2e55', 'hazard');
  // Top crown hold delivering cleanly over the shaft lip onto high sky-perch CP 6 (y = 38, z = 550)!
  C.boulder(0, 53.0, 534, 3.0, 2.4, 3.0, 2, 'alt', true, false, false);

  // -----------------------------------------------------------------------
  // STAGE 7 (z = 550 -> 668): "Orbital Guards"
  // HARDCORE 3D multi-axis sentinel gauntlet! Inner XZ/YZ shield rings physically
  // pass across the front of every rock to intercept mistimed grapple shots (ZAP!),
  // while wide counter-rotating XY/YZ rings sweep straight through your swing arc!
  // -----------------------------------------------------------------------
  // Guard #1 ("Twin-Axis Sentry"): Inner horizontal XZ grapple-shield (tuned to upward grapple sightline!) + outer XY swing-arc ring!
  C.boulder(0, 48.5, 574, 2.8, 2.3, 2.8, 4, 'alt', true, false, false);
  makeOrbitalGuard(0, 47.0, 574, 5.5, 1.78, 3, 2.45, 0.0, 0, 'orbitXZ');
  makeOrbitalGuard(0, 48.5, 574, 11.8, -1.38, 3, 2.35, 0.8, 0, 'orbitXY');

  // Guard #2 ("Vertical Buzzsaw"): Inner YZ vertical shield + outer XY counter-ring + right monolith!
  makeOrbitalGuard(-6.5, 48.0, 600, 5.5, 1.92, 3, 2.40, 0.4, 2.7, 'orbitYZ');
  makeOrbitalGuard(-6.5, 48.0, 600, 11.5, -1.50, 3, 2.40, 1.2, 0, 'orbitXY');
  C.box(6.2, 43.0, 600, 6.2, 26.0, 3.2, '#ff2e55', 'hazard');

  // Guard #3 ("THE ATOM" — 3-Axis Boss Sentry): XZ grapple shield + XY sweep + YZ dive ring + left monolith!
  C.boulder(6.5, 49.0, 626, 2.7, 2.2, 2.7, 2, 'alt', true, false, false);
  makeOrbitalGuard(6.5, 47.6, 626, 5.4, 1.98, 3, 2.35, 0.2, 0, 'orbitXZ');
  makeOrbitalGuard(6.5, 49.0, 626, 11.2, 1.50, 3, 2.45, 0.9, 0, 'orbitXY');
  makeOrbitalGuard(6.5, 49.0, 626, 12.2, -1.56, 2, 2.45, 0.5, 0, 'orbitYZ');
  C.box(-6.8, 43.5, 626, 6.2, 26.0, 3.2, '#ff2e55', 'hazard');

  // Guard #4 ("4-Orb Final Vault"): 4-orb rapid XZ grapple-shield + 4-orb wide XY approach sweeper into CP 7!
  C.boulder(-1.5, 49.0, 649, 2.8, 2.3, 2.8, 1, 'alt', true, false, false);
  makeOrbitalGuard(-1.5, 47.6, 649, 5.9, -2.05, 4, 2.25, 0.3, 0, 'orbitXZ');
  makeOrbitalGuard(-1.5, 49.0, 649, 12.0, 1.44, 4, 2.30, 0.9, 0, 'orbitXY');

  // -----------------------------------------------------------------------
  // STAGE 8 (z = 668 -> 782): "Scissor Bridges"
  // Teaches: chaining moving boulders through rhythmic opening/closing scissor gates!
  // -----------------------------------------------------------------------
  // Moving stone #1 (horizontal slider)
  C.moverBoulder(0, 47.0, 692, 3.8, 3.0, 3.8, {
    type: 'slideX', amp: 6.5, freq: 1.05, phase: 0,
  }, 1, 'rock');
  // Scissor Gate #1 (horizontal twin crimson jaws opening 10m -> closing to 2m!)
  C.moverBox(-9.5, 41.0, 709, 9.0, 14.0, 2.4, { type: 'slideX', amp: 4.0, freq: 1.12, phase: 0 }, 'hazard');
  C.moverBox(9.5, 41.0, 709, 9.0, 14.0, 2.4, { type: 'slideX', amp: 4.0, freq: 1.12, phase: Math.PI }, 'hazard');
  // Moving stone #2 (vertical elevator boulder)
  C.moverBoulder(0, 46.5, 726, 3.8, 3.0, 3.8, {
    type: 'bobY', amp: 4.2, freq: 1.08, phase: 0.7,
  }, 3, 'rock');
  // Scissor Gate #2 (vertical top/bottom crimson jaws opening 10m -> closing to 2m!)
  C.moverBox(0, 50.5, 743, 17.0, 7.0, 2.4, { type: 'bobY', amp: 3.5, freq: 1.16, phase: 0 }, 'hazard');
  C.moverBox(0, 31.5, 743, 17.0, 7.0, 2.4, { type: 'bobY', amp: 3.5, freq: 1.16, phase: Math.PI }, 'hazard');
  // Moving stone #3 (gentle orbit) into CP 8 (y = 34, z = 782)
  C.moverBoulder(0, 46.0, 760, 3.8, 3.0, 3.8, {
    type: 'orbitXY', amp: 5.2, amp2: 3.0, freq: 1.02, phase: 1.4,
  }, 5, 'rock');

  // -----------------------------------------------------------------------
  // STAGE 9 (z = 782 -> 912): "Sky Needle Dive"
  // Teaches: high-speed downward momentum threaded through 2 offset sealed windows + giant pendulum!
  // -----------------------------------------------------------------------
  C.boulder(-6.0, 41.0, 804, 3.9, 3.0, 3.9, 2, 'main', true, false, false);
  // Staggered Window #1 (compact framed 9.8m x 9.8m portal + anti-bypass NICE TRY!)
  makeHazardWindow(CHALLENGE_NEEDLES[1]);
  // Mid-dive catch boulder #1
  C.boulder(6.0, 33.5, 838, 3.9, 3.0, 3.9, 4, 'alt', true, false, false);
  // Giant crimson swinging pendulum right across the mid-dive!
  C.moverBoulder(0, 20.5, 852, 3.5, 3.5, 3.5, {
    type: 'pendulumX', L: 17.5, maxAngle: 0.68, freq: 1.12, phase: 0.4,
  }, 2, 'hazardPendulum');
  // Crisp intermediate catch boulder between pendulum & Window #2 (keeps every gap <= 32m!)
  C.boulder(1.5, 31.5, 864, 3.8, 2.9, 3.8, 5, 'main', true, false, false);
  // Staggered Window #2 (compact framed 9.8m x 9.8m portal + anti-bypass NICE TRY!)
  makeHazardWindow(CHALLENGE_NEEDLES[2]);
  // Pull-up catch boulder + final low hurdle into CP 9 (y = 18, z = 912)
  C.boulder(-4.0, 31.0, 892, 3.9, 3.0, 3.9, 0, 'alt', true, false, false);
  C.box(0, 19.2, 900, 16, 3.6, 2.4, '#ff2e55', 'hazard');

  // -----------------------------------------------------------------------
  // STAGE 10 (z = 912 -> 1064): "The Grand Finale"
  // Combines EVERYTHING: Giant Pendulum Slalom -> Guarded Mover -> Micro-Pad Vault
  // through a Sealed Upper Crimson Portal -> GRAND SUMMIT TROPHY ISLAND!
  // -----------------------------------------------------------------------
  // Beat 1: Giant Pendulum + lateral monolith slalom with clean left-lane catch rock!
  C.boulder(-6.0, 31.5, 934, 3.9, 3.0, 3.9, 1, 'main', true, false, false);
  C.moverBoulder(0, 23.5, 948, 3.5, 3.5, 3.5, {
    type: 'pendulumX', L: 17.5, maxAngle: 0.70, freq: 1.15, phase: 0,
  }, 3, 'hazardPendulum');
  C.box(5.5, 26.0, 958, 7.5, 20, 3.0, '#ff2e55', 'hazard');
  // Open-lane catch boulder right past the monolith so every link flows <= 32m!
  C.boulder(-8.0, 31.5, 960, 3.8, 3.0, 3.8, 2, 'alt', true, false, false);

  // Beat 2: Moving boulder + bobbing crimson bar
  C.moverBoulder(-1.0, 32.0, 980, 3.8, 3.0, 3.8, {
    type: 'slideX', amp: 6.0, freq: 1.12, phase: 0.8,
  }, 4, 'rock');
  C.moverBox(0, 25.5, 994, 16.0, 2.4, 2.4, { type: 'bobY', amp: 5.2, freq: 1.20, phase: 0.3 }, 'hazard');

  // Beat 3: Micro-island precision bounce pad! (flat top at y = 18, z = 1008)
  C.boulder(0, 18 - 2.0, 1008, 4.8, 4.0, 4.8, 5, 'alt', true, false, false);
  C.box(0, 18.22, 1008.5, 4.6, 0.44, 4.4, '#ff599e', 'bouncy');

  // Beat 4: Compact high upper crimson portal (anti-bypass NICE TRY!) + golden crown catch -> GRAND SUMMIT!
  makeHazardWindow(CHALLENGE_NEEDLES[3]);
  C.boulder(0, 44.5, 1042, 4.3, 3.3, 4.3, 0, 'main', true, false, false);

  // Distant scenic pillars framing the gauntlet corridor cleanly on alternating sides!
  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const st = CHALLENGE_STAGES[i];
    C.addScenic(side * (66 + (i % 3) * 14), st.pos[1] + 6, st.pos[2] + 45, 13, 12, 13, i % 6, i % 2 === 1, true, i % 3 === 0);
  }
}

export function getChallengeVoidY(z) {
  let idx = 0;
  for (let i = CHALLENGE_STAGES.length - 1; i >= 0; i--) {
    if (z >= CHALLENGE_STAGES[i].pos[2] - 10) { idx = i; break; }
  }
  return CHALLENGE_STAGES[idx].voidY;
}

// =========================================================================
// MODE 3: HIDE & SEEK — Pitch-Black Void 3D Sphere Arena + Interactive
// Extra-Large Starting Island (Purple Crystal + Slappable Timer Controls!)
// =========================================================================
export function populateHideSeekArena(C, rnd) {
  const R = (a, b) => a + rnd() * (b - a);

  // 1. Extra-Large Void Starting Island (0, 0, 0) — flat octagonal sanctuary at y = 0!
  // With ry = 6.4, terraced top sits at cy + 3.20 -> cy = -3.20 puts exact flat top at y = 0!
  C.boulder(0, -3.20, 0, HNS_MAIN_ISLAND_R, 6.4, HNS_MAIN_ISLAND_R, 0, 'main', true, false, false);

  // 4 compass pink launch bounce pads near the rim so hiders & seeker can burst out once match starts!
  const padDirs = [
    [0, 16.2], [0, -16.2], [16.2, 0], [-16.2, 0],
  ];
  for (const [px, pz] of padDirs) {
    C.box(px, 0.22, pz, 4.6, 0.44, 4.6, '#ff599e', 'bouncy');
  }

  // Interactive Main Island Lobby Controls (Purple Crystal + HIDE TIME +/- + GAME TIME +/-)!
  // Remember: facing +Z from spawn (0, y, -4), +X is screen LEFT and -X is screen RIGHT!
  C.hnsLobby = {
    crystal: { x: 0, y: 0, z: 7.2, holdId: HNS_CRYSTAL_ID },
    hideStation: {
      x: 10.2, y: 0, z: 6.4,
      minus: { x: 12.4, y: 1.9, z: 6.4, holdId: HNS_HIDE_MINUS_ID },
      plus:  { x: 8.0,  y: 1.9, z: 6.4, holdId: HNS_HIDE_PLUS_ID },
    },
    gameStation: {
      x: -10.2, y: 0, z: 6.4,
      minus: { x: -8.0,  y: 1.9, z: 6.4, holdId: HNS_GAME_MINUS_ID },
      plus:  { x: -12.4, y: 1.9, z: 6.4, holdId: HNS_GAME_PLUS_ID },
    },
    barrierRadius: HNS_MAIN_ISLAND_R + 0.8,
  };

  // Exact grabbable/slappable colliders for the Purple Crystal & all 4 timer buttons!
  // (Rendered with rich custom glowing crystal & +/- button meshes by Chunk.build!)
  C.box(0, 2.9, 7.2, 3.0, 5.6, 3.0, '#9d4edd', 'hnsInteractive', HNS_CRYSTAL_ID);
  C.box(12.4, 1.9, 6.4, 2.3, 3.6, 2.0, '#ff5268', 'hnsInteractive', HNS_HIDE_MINUS_ID);
  C.box(8.0,  1.9, 6.4, 2.3, 3.6, 2.0, '#52ff9a', 'hnsInteractive', HNS_HIDE_PLUS_ID);
  C.box(-8.0,  1.9, 6.4, 2.3, 3.6, 2.0, '#ff5268', 'hnsInteractive', HNS_GAME_MINUS_ID);
  C.box(-12.4, 1.9, 6.4, 2.3, 3.6, 2.0, '#52ff9a', 'hnsInteractive', HNS_GAME_PLUS_ID);

  // Overhead central Void crown rock above Main Island (easy launch slingshot once match begins!)
  C.boulder(0, 25.0, 0, 4.8, 3.8, 4.8, 2, 'alt', true, true, false);

  // 2. Inner Spherical Shell (20 dark Void islands at R = 42m — every gap <= 24m for 30m hiders!)
  const innerN = 20;
  for (let i = 0; i < innerN; i++) {
    const [ix, iy, iz] = fibSpherePoint(i, innerN, 42, 14, -18, 48, 0.35);
    if (Math.hypot(ix, iz) < 13 && Math.abs(iy - 25.0) < 11) continue;
    const rx = R(4.4, 6.2), ry = R(3.6, 4.8), rz = R(4.4, 6.2);
    const cap = i % 2 === 0 ? 'main' : 'alt';
    C.boulder(ix, iy, iz, rx, ry, rz, i % 6, cap, true, i % 2 === 0, i % 3 === 1);
    // Add dark tuck-away overhang crag on every 3rd island for clever hiding spots!
    if (i % 3 === 0) {
      const side = i % 2 === 0 ? 1 : -1;
      C.boulder(ix + side * (rx * 0.72), iy + ry * 0.62, iz + side * 1.4, rx * 0.45, ry * 0.55, rz * 0.45, (i + 3) % 6, 'none', false, false, true);
    }
  }

  // 3. Mid-Shell Hiding Crags & Overhang Clusters (12 dark nook islands at R = 57m)
  for (let i = 0; i < 12; i++) {
    const [mx, my, mz] = fibSpherePoint(i, 12, 57, 16, -22, 58, 1.5);
    const rx = R(4.8, 6.4), ry = R(4.0, 5.4), rz = R(4.8, 6.4);
    C.boulder(mx, my, mz, rx, ry, rz, (i + 1) % 6, 'alt', true, true, i % 2 === 0);
    // Sculpted obsidian arch / shade pillar on top so pitch-black hiders can crouch behind cover!
    const topY = my + ry * 0.5;
    C.box(mx - 2.2, topY + 2.2, mz, 1.5, 4.4, 1.8, '#241f36', 'solid');
    C.box(mx + 2.2, topY + 2.2, mz, 1.5, 4.4, 1.8, '#241f36', 'solid');
    C.box(mx, topY + 4.6, mz, 6.2, 1.3, 2.0, '#2d2740', 'solid');
  }

  // 4. Outer Spherical Shell (32 large Void islands at R = 76m around (0, 18, 0))
  const outerN = 32;
  let lowPadsPlaced = 0;
  for (let i = 0; i < outerN; i++) {
    const [ox, oy, oz] = fibSpherePoint(i, outerN, 76, 18, -30, 82, 2.5);
    const rx = R(5.4, 7.6), ry = R(4.2, 5.8), rz = R(5.4, 7.6);
    const cap = i % 2 === 0 ? 'alt' : 'main';
    const isLow = oy < -8 && lowPadsPlaced < 8;
    C.boulder(ox, oy, oz, rx, ry, rz, (i + 2) % 6, cap, true, !isLow && i % 2 === 0, i % 4 === 0);
    if (isLow) {
      const topY = oy + ry * 0.32 + Math.max(0.85, ry * 0.36) * 0.5;
      C.box(ox, topY + 0.22, oz, 4.6, 0.44, 4.6, '#ff599e', 'bouncy');
      lowPadsPlaced++;
    } else if (i % 4 === 1) {
      // Tall Void hiding monolith wall on the island edge
      const topY = oy + ry * 0.5;
      C.box(ox, topY + 2.4, oz + 2.0, 5.2, 4.8, 1.6, '#282338', 'solid');
    }
  }

  // 5. Distant Void Horizon Spires (10 massive outer islands at R = 144m for daring deep-darkness hiders!)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.25;
    const sx = Math.cos(a) * 144;
    const sz = Math.sin(a) * 144;
    const sy = 6 + Math.sin(i * 1.7) * 32;
    C.addScenic(sx, sy, sz, 15, 13, 15, i % 6, i % 2 === 1, true, i % 2 === 0);
  }
}
