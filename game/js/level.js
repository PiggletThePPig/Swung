import * as THREE from 'three';
import { BIOMES, getBiomeForZ } from './biomes.js';
import { getTurfGeo, getCliffGeo, getRockGeo, getRockCapGeo, getTuftGeo, getFlowerGeo, isSharedTerrainGeo } from './terrain.js';
import {
  populateTagArena, populateChallengeCourse, populateHideSeekArena, getChallengeVoidY,
  TAG_VOID_Y, HNS_VOID_Y, CHALLENGE_STAGES,
} from './modes.js';

export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export const START_Z = 0;
export const PREPLAN_DISTANCE = 13200; // Pre-plan 13.2km+ (>10.2km through Beyond + 3km into The Void) and stream endlessly beyond!
export const ROCKET_BODY_ID = 'secret_rocket';
export const ROCKET_EXPLODE_Z = 1212; // Rocket blows right when trailing player hits 1,200m (Neon Twilight!)
const ROCKET_DOCK_POS = new THREE.Vector3(0, -14.4, 1.0);
const ROCKET_HALF = [2.3, 2.3, 4.5];
const _rkFwd = new THREE.Vector3(0, 0, 1);
const _rkDir = new THREE.Vector3();
const _rkRoll = new THREE.Quaternion();
const _rkO = new THREE.Vector3();
const _rkD = new THREE.Vector3();

// Stylized retro-cartoon Secret Rocket tucked under the Start Island (+Z forward, -Z thruster tail)
function buildSecretRocketMesh() {
  const g = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: '#fff6ea', emissive: '#ff4820', emissiveIntensity: 0.0, roughness: 0.34, metalness: 0.08,
  });
  const redMat = new THREE.MeshStandardMaterial({
    color: '#ff3b4e', emissive: '#a81420', emissiveIntensity: 0.14, roughness: 0.36, metalness: 0.06,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#34364a', roughness: 0.48, metalness: 0.38,
  });
  const brassRingMat = new THREE.MeshStandardMaterial({
    color: '#ffd15c', emissive: '#8f5a10', emissiveIntensity: 0.18, roughness: 0.32, metalness: 0.42,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#5cf2ff', emissive: '#2de0ff', emissiveIntensity: 0.55, roughness: 0.18, metalness: 0.1,
  });

  // Main cylindrical-tapered fuselage along Z
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.12, 4.4, 14), hullMat);
  body.rotation.x = Math.PI / 2;
  body.position.z = 0.0;
  body.castShadow = true;
  g.add(body);

  // Crimson racing belly stripe
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.09, 0.72, 14), redMat);
  stripe.rotation.x = Math.PI / 2;
  stripe.position.z = -0.85;
  g.add(stripe);

  // Pointed red nosecone (+Z) + gold tip needle
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.15, 14), redMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 3.25;
  nose.castShadow = true;
  g.add(nose);

  const tipPin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.65, 8), brassRingMat);
  tipPin.rotation.x = Math.PI / 2;
  tipPin.position.z = 4.45;
  g.add(tipPin);
  const tipOrb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), brassRingMat);
  tipOrb.position.z = 4.82;
  g.add(tipOrb);

  // Glowing cyan porthole windows on both sides
  for (const s of [-1, 1]) {
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.09, 8, 16), brassRingMat);
    bezel.rotation.y = Math.PI / 2;
    bezel.position.set(s * 0.99, 0.08, 0.65);
    g.add(bezel);
    const pane = new THREE.Mesh(new THREE.CircleGeometry(0.37, 14), glassMat);
    pane.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    pane.position.set(s * 1.01, 0.08, 0.65);
    g.add(pane);
  }

  // 3 swept retro tail fins around Z
  const finGeo = new THREE.BoxGeometry(0.18, 1.45, 1.75);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const piv = new THREE.Group();
    piv.rotation.z = a;
    const fin = new THREE.Mesh(finGeo, redMat);
    fin.position.set(0, 1.25, -1.75);
    fin.rotation.x = -0.34;
    fin.castShadow = true;
    piv.add(fin);
    g.add(piv);
  }

  // Dark steel thruster collar & flared exhaust bell (-Z)
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 0.92, 0.55, 14), darkMetalMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.z = -2.42;
  g.add(collar);

  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.96, 0.85, 14), darkMetalMat);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.z = -2.98;
  g.add(nozzle);

  // Hot glowing ember core inside the thruster nozzle (always catches the eye under the island!)
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffae42' });
  const ember = new THREE.Mesh(new THREE.CircleGeometry(0.64, 14), glowMat);
  ember.rotation.y = Math.PI;
  ember.position.z = -3.38;
  g.add(ember);

  // Dual animated thruster flame cones pointing backward (-Z), pivoted at nozzle mouth (z = -3.3)
  const flameOuterGeo = new THREE.ConeGeometry(0.86, 3.6, 12);
  flameOuterGeo.rotateX(-Math.PI / 2);
  flameOuterGeo.translate(0, 0, -1.8);
  const flameOuter = new THREE.Mesh(
    flameOuterGeo,
    new THREE.MeshBasicMaterial({ color: '#ff6a1a', transparent: true, opacity: 0.88 }),
  );
  flameOuter.position.z = -3.28;
  g.add(flameOuter);

  const flameInnerGeo = new THREE.ConeGeometry(0.48, 2.4, 10);
  flameInnerGeo.rotateX(-Math.PI / 2);
  flameInnerGeo.translate(0, 0, -1.2);
  const flameInner = new THREE.Mesh(
    flameInnerGeo,
    new THREE.MeshBasicMaterial({ color: '#fff4a8', transparent: true, opacity: 0.96 }),
  );
  flameInner.position.z = -3.25;
  g.add(flameInner);

  return { group: g, hullMat, flameOuter, flameInner };
}

// Clean sunlit painted block texture (for occasional accent blocks & wooden/stone bridges)
let boxTexture = null;
function getBoxTexture() {
  if (boxTexture) return boxTexture;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#fff1e8');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.70)'; g.lineWidth = 8; g.strokeRect(7, 7, 114, 114);
  g.strokeStyle = 'rgba(90,50,70,0.14)'; g.lineWidth = 5; g.strokeRect(2, 2, 124, 124);
  boxTexture = new THREE.CanvasTexture(c);
  boxTexture.colorSpace = THREE.SRGBColorSpace;
  boxTexture.anisotropy = 4;
  return boxTexture;
}

let clockTexture = null;
function getClockTexture() {
  if (clockTexture) return clockTexture;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fff9eb'; g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#d4a657'; g.lineWidth = 18; g.stroke();
  g.strokeStyle = '#4a4358'; g.lineWidth = 7;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(128 + Math.cos(a) * 86, 128 + Math.sin(a) * 86);
    g.lineTo(128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102);
    g.stroke();
  }
  g.lineWidth = 10; g.lineCap = 'round';
  g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + 46, 128 - 42); g.stroke();
  g.lineWidth = 7;
  g.beginPath(); g.moveTo(128, 128); g.lineTo(128 - 18, 128 - 72); g.stroke();
  clockTexture = new THREE.CanvasTexture(c);
  clockTexture.colorSpace = THREE.SRGBColorSpace;
  return clockTexture;
}

let skyscraperTex = null;
function getSkyscraperTexture() {
  if (skyscraperTex) return skyscraperTex;
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#8fe3eb');
  grad.addColorStop(1, '#58b7c7');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 256);
  // Crisp pastel architectural mullions & sunlit warm cream window strips
  for (let row = 0; row < 12; row++) {
    const y = 8 + row * 20;
    for (let col = 0; col < 4; col++) {
      const x = 8 + col * 30;
      g.fillStyle = (row + col) % 5 === 0 ? 'rgba(255, 244, 206, 0.78)' : 'rgba(224, 252, 255, 0.45)';
      g.fillRect(x, y, 22, 13);
    }
  }
  g.strokeStyle = 'rgba(255, 255, 255, 0.35)'; g.lineWidth = 4; g.strokeRect(2, 2, 124, 252);
  skyscraperTex = new THREE.CanvasTexture(c);
  skyscraperTex.colorSpace = THREE.SRGBColorSpace;
  skyscraperTex.wrapS = skyscraperTex.wrapT = THREE.RepeatWrapping;
  skyscraperTex.repeat.set(1, 4);
  return skyscraperTex;
}

let skyscraperMistTex = null;
function getSkyscraperMistTexture() {
  if (skyscraperMistTex) return skyscraperMistTex;
  const c = document.createElement('canvas'); c.width = 128; c.height = 512;
  const g = c.getContext('2d');
  // Top matches pastel glass skyscraper; dissolves smoothly into City horizon mist & alpha=0!
  const bg = g.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0.0, 'rgba(116, 206, 218, 1.0)');
  bg.addColorStop(0.28, 'rgba(165, 224, 234, 0.92)');
  bg.addColorStop(0.58, 'rgba(218, 240, 246, 0.55)');
  bg.addColorStop(0.84, 'rgba(232, 244, 248, 0.16)');
  bg.addColorStop(1.0, 'rgba(232, 244, 248, 0.0)');
  g.fillStyle = bg;
  g.fillRect(0, 0, 128, 512);
  // Subtle fading window strips in the upper half before vanishing into the mist
  for (let row = 0; row < 14; row++) {
    const a = Math.max(0, 1 - row / 13) * 0.58;
    const y = 8 + row * 22;
    for (let col = 0; col < 4; col++) {
      const x = 8 + col * 30;
      g.fillStyle = (row + col) % 5 === 0
        ? `rgba(255, 244, 206, ${a.toFixed(3)})`
        : `rgba(224, 252, 255, ${(a * 0.7).toFixed(3)})`;
      g.fillRect(x, y, 22, 13);
    }
  }
  skyscraperMistTex = new THREE.CanvasTexture(c);
  skyscraperMistTex.colorSpace = THREE.SRGBColorSpace;
  return skyscraperMistTex;
}

let checkerTex = null;
function getCheckerTexture() {
  if (checkerTex) return checkerTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  const s = 16;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) {
    g.fillStyle = (x + y) % 2 ? '#ff6f61' : '#fff5e4';
    g.fillRect(x * s, y * s, s, s);
  }
  checkerTex = new THREE.CanvasTexture(c);
  checkerTex.colorSpace = THREE.SRGBColorSpace;
  return checkerTex;
}

const sharedBoxGeo = new THREE.BoxGeometry(1, 1, 1);
const sharedArrowGeo = new THREE.ConeGeometry(0.75, 1.3, 4);
const sharedDotGeo = new THREE.SphereGeometry(0.24, 8, 6);
const sharedTrunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.8, 7);
const sharedCrownGeo = new THREE.IcosahedronGeometry(1, 1);
const sharedVineGeo = new THREE.CylinderGeometry(0.05, 0.03, 1, 5);
const sharedPlateauGeo = new THREE.CylinderGeometry(1.0, 0.92, 1.0, 7);
const sharedCliffPillarGeo = new THREE.CylinderGeometry(0.95, 0.32, 1.0, 6);
const sharedCrystalGeo = new THREE.OctahedronGeometry(1, 0);
const sharedLanternGeo = new THREE.CylinderGeometry(0.75, 0.65, 1.35, 8);
const sharedClockGeo = new THREE.CylinderGeometry(1, 1, 0.36, 24);
sharedClockGeo.rotateX(Math.PI / 2);
const sharedClockRimGeo = new THREE.TorusGeometry(1.0, 0.085, 10, 28);
const sharedCloudBankGeo = new THREE.SphereGeometry(1, 12, 9);

const SHARED_GEOS = new Set([
  sharedBoxGeo, sharedArrowGeo, sharedDotGeo, sharedTrunkGeo, sharedCrownGeo,
  sharedVineGeo, sharedPlateauGeo, sharedCliffPillarGeo,
  sharedCrystalGeo, sharedLanternGeo, sharedClockGeo, sharedClockRimGeo, sharedCloudBankGeo,
]);

const bouncyArrowMat = new THREE.MeshStandardMaterial({ color: '#fff8e7', emissive: '#ff5ea8', emissiveIntensity: 0.75 });
const trunkMat = new THREE.MeshStandardMaterial({ color: '#8f5942', roughness: 0.84, flatShading: true });
const woodMat = new THREE.MeshStandardMaterial({ color: '#9c6844', emissive: '#3d2210', emissiveIntensity: 0.10, roughness: 0.82 });
const vineMat = new THREE.MeshStandardMaterial({ color: '#8ba854', roughness: 0.85 });
const warmLanternMat = new THREE.MeshStandardMaterial({ color: '#ffe599', emissive: '#ffaa33', emissiveIntensity: 0.85, roughness: 0.4 });
const brassMat = new THREE.MeshStandardMaterial({ color: '#e5bc66', emissive: '#8f651d', emissiveIntensity: 0.16, roughness: 0.38, metalness: 0.35 });
const clockFaceMat = new THREE.MeshStandardMaterial({ map: getClockTexture(), roughness: 0.45, emissive: '#fff6e0', emissiveIntensity: 0.12 });
const glassTowerMat = new THREE.MeshStandardMaterial({ map: getSkyscraperTexture(), color: '#ffffff', emissive: '#6ad5e0', emissiveIntensity: 0.16, roughness: 0.25, metalness: 0.12 });
const glassTowerMistMat = new THREE.MeshBasicMaterial({ map: getSkyscraperMistTexture(), transparent: true, depthWrite: false });
const cityCloudBankMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#d8eef7', emissiveIntensity: 0.55, roughness: 0.96, transparent: true, opacity: 0.93 });
const hazardCoreMat = new THREE.MeshStandardMaterial({ color: '#2b1224', emissive: '#5c0c20', emissiveIntensity: 0.35, roughness: 0.55, flatShading: true });
const hazardGlowMat = new THREE.MeshStandardMaterial({ color: '#ff2e55', emissive: '#ff1e42', emissiveIntensity: 0.95, roughness: 0.25, flatShading: true });
const hazardRodMat = new THREE.MeshStandardMaterial({ color: '#422034', emissive: '#751428', emissiveIntensity: 0.32, roughness: 0.45, metalness: 0.35 });
const trophyGoldMat = new THREE.MeshStandardMaterial({ color: '#ffd84d', emissive: '#cc7a00', emissiveIntensity: 0.38, roughness: 0.24, metalness: 0.58 });
const cpPillarMat = new THREE.MeshStandardMaterial({ color: '#eef4ff', emissive: '#3b4a78', emissiveIntensity: 0.16, roughness: 0.45, flatShading: true });
const sharedHazardSpikeGeo = new THREE.ConeGeometry(0.46, 1.35, 4);
const sharedCpRingGeo = new THREE.RingGeometry(2.6, 3.25, 28);
sharedCpRingGeo.rotateX(-Math.PI / 2);
SHARED_GEOS.add(sharedHazardSpikeGeo);
SHARED_GEOS.add(sharedCpRingGeo);
const voidVeinMat = new THREE.MeshBasicMaterial({ color: '#b49cff', transparent: true, opacity: 0.92 });
const neonPinkMat = new THREE.MeshBasicMaterial({ color: '#ff66d4' });
const neonCyanMat = new THREE.MeshBasicMaterial({ color: '#47f5ff' });

// Cached per-biome shared materials (so streaming 10km+ allocates ZERO redundant materials!)
const biomeMatCache = new Map();
function getBiomeMats(biome) {
  if (biomeMatCache.has(biome.id)) return biomeMatCache.get(biome.id);
  const mk = (hex, rough = 0.72, emInt = biome.rockEmissive, flat = true) => {
    const c = new THREE.Color(hex);
    return new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: emInt, roughness: rough, metalness: 0.02, flatShading: flat });
  };
  const tinted = mat => { mat.vertexColors = true; return mat; };
  const m = {
    rocks: biome.rocks.map(h => mk(h, 0.76, biome.rockEmissive, true)),
    altRocks: biome.altRocks.map(h => mk(h, 0.72, biome.rockEmissive + 0.04, true)),
    // Vertex-tinted versions for the sculpted terrain.js shapes
    stone: biome.rocks.map(h => tinted(mk(h, 0.82, biome.rockEmissive, true))),
    altStone: biome.altRocks.map(h => tinted(mk(h, 0.80, biome.rockEmissive + 0.04, true))),
    moverStone: (biome.moverRocks || biome.altRocks).map(h => tinted(mk(h, 0.76, biome.rockEmissive + 0.04, true))),
    turf1: tinted(mk(biome.capPrimary, 0.80, biome.rockEmissive * 0.9, true)),
    turf2: tinted(mk(biome.capSecondary, 0.80, biome.rockEmissive * 0.9, true)),
    ruin: mk(biome.ruin || biome.capSecondary, 0.78, biome.rockEmissive * 0.9, true),
    path: mk(biome.path || biome.rocks[1], 0.90, biome.rockEmissive, true),
    cap1: mk(biome.capPrimary, 0.66, biome.rockEmissive * 0.9, true),
    cap2: mk(biome.capSecondary, 0.66, biome.rockEmissive * 0.9, true),
    foliage1: mk(biome.foliage1, 0.68, 0.14, true),
    foliage2: mk(biome.foliage2, 0.72, 0.12, true),
    moverGlow: new THREE.MeshStandardMaterial({
      color: biome.moverTint, emissive: biome.moverTint, emissiveIntensity: 0.55, roughness: 0.3, flatShading: true,
    }),
    railDot: new THREE.MeshBasicMaterial({ color: biome.moverTint, transparent: true, opacity: 0.55 }),
    blockMat: new THREE.MeshStandardMaterial({
      map: getBoxTexture(), roughness: 0.50, metalness: 0.02,
      emissive: biome.id === 'void' ? '#3d2f63' : '#fff0e0',
      emissiveIntensity: biome.id === 'void' ? 0.22 : 0.08,
    }),
    crystal1: new THREE.MeshStandardMaterial({
      color: '#7ef2ff', emissive: '#47d9ff', emissiveIntensity: 0.45, roughness: 0.22, transparent: true, opacity: 0.88, flatShading: true,
    }),
    crystal2: new THREE.MeshStandardMaterial({
      color: '#ffa8e2', emissive: '#ff66cc', emissiveIntensity: 0.40, roughness: 0.22, transparent: true, opacity: 0.88, flatShading: true,
    }),
  };
  biomeMatCache.set(biome.id, m);
  return m;
}

// Biome-aware stylized tree (golden oak in Sunlit Canyon, neon bush in Neon Twilight, autumn maple in Temples, crystal spire in Beyond!)
function buildBiomeTree(biome, bm, scale = 1, seed = 1) {
  const g = new THREE.Group();
  if (biome.id === 'beyond') {
    // Cluster of glowing pastel crystal spires!
    for (let i = 0; i < 3; i++) {
      const cr = new THREE.Mesh(sharedCrystalGeo, i % 2 === 0 ? bm.crystal1 : bm.crystal2);
      cr.scale.set(0.55 * scale, (1.4 + i * 0.45) * scale, 0.55 * scale);
      cr.position.set((i - 1) * 0.55 * scale, (0.9 + i * 0.25) * scale, (i === 1 ? 0.2 : -0.15) * scale);
      cr.rotation.z = (i - 1) * 0.24;
      g.add(cr);
    }
    return g;
  }
  const limb = (x, y, z, sx, sy, rx, rz) => {
    const t = new THREE.Mesh(sharedTrunkGeo, trunkMat);
    t.position.set(x * scale, y * scale, z * scale);
    t.scale.set(sx * scale, sy * scale, sx * scale);
    t.rotation.set(rx, 0, rz);
    t.castShadow = true;
    g.add(t);
  };
  limb(0, 1.1, 0, 1.05, 0.88, 0, Math.sin(seed * 2.1) * 0.08);
  limb(0.42, 2.25, 0.1, 0.55, 0.52, 0.12, -0.72);
  limb(-0.40, 2.35, -0.1, 0.5, 0.5, -0.12, 0.70);

  // Broad faceted canopy: one big crown with shoulders tucked underneath
  const puffs = [
    [0, 4.0, 0, 1.45, bm.foliage1],
    [1.12, 3.15, 0.25, 1.02, bm.foliage2],
    [-1.10, 3.25, -0.22, 1.06, bm.foliage1],
    [0.15, 3.10, 0.95, 0.88, bm.foliage1],
    [-0.10, 3.15, -0.98, 0.90, bm.foliage2],
  ];
  for (let i = 0; i < puffs.length; i++) {
    const [px, py, pz, r, m] = puffs[i];
    const p = new THREE.Mesh(sharedCrownGeo, m);
    p.position.set(px * scale, py * scale, pz * scale);
    p.scale.set(r * scale, r * 0.86 * scale, r * scale);
    p.rotation.set(seed + i, seed * 0.7 + i, 0);
    p.castShadow = true;
    g.add(p);
  }
  return g;
}

// Biome ground cover. Purely decorative, so it stays low and never looks like a hold.
const GROUND_COVER = {
  canyon: { tuft: ['#48b9a2', '#3aa694', '#66cbb0'], flower: ['#fff6ea', '#ffe27a', '#ffb3c4'], path: true },
  twilight: { tuft: ['#ff7fcb', '#4fe3ee', '#b06be0'], flower: ['#8dfcff', '#ffc2f0'] },
  city: { tuft: ['#5fc0a0', '#86d6ae', '#4eae98'], flower: ['#ffffff', '#ffd987', '#ff9fb0'], path: true },
  storm: { tuft: ['#4f8f56', '#3f7a52', '#6b9a5c'], flower: [] },
  temples: { tuft: ['#7da04c', '#a3a652', '#c98a45'], flower: ['#ffcf8a', '#ff9a6b'], path: true },
  beyond: { tuft: ['#a6f2f5', '#f3b6e4', '#c9c0ff'], flower: ['#ffffff', '#bff8ff'] },
};
function scatterGroundCover(g, rx, rz, topY, variant, biome, rnd, big) {
  const kit = GROUND_COVER[biome.id];
  if (!kit) return;
  const deco = g.userData.deco || (g.userData.deco = []);
  const size = big ? 1.7 : 1;
  const count = Math.min(big ? 22 : 26, Math.round(rx * rz * (big ? 0.16 : 0.75)) + 3);
  const onPath = z => kit.path && rx >= 3.4 && variant % 2 === 0 && Math.abs(z / rz) < 0.20;
  for (let i = 0; i < count; i++) {
    // Clumps gather toward the rim, leaving the middle clear for landing
    const a = rnd() * Math.PI * 2, k = 0.50 + 0.42 * Math.sqrt(rnd());
    const x = Math.cos(a) * rx * k, z = Math.sin(a) * rz * k;
    if (onPath(z)) continue;
    const roll = rnd();
    if (roll < 0.70 || !kit.flower.length) {
      deco.push({ t: 'tuft', x, y: topY - 0.03, z, s: (0.42 + rnd() * 0.42) * size, r: rnd() * 6.28, c: kit.tuft[Math.floor(rnd() * kit.tuft.length)] });
    } else if (roll < 0.90) {
      deco.push({ t: 'flower', x, y: topY, z, s: (0.34 + rnd() * 0.16) * size, r: rnd() * 6.28, c: kit.flower[Math.floor(rnd() * kit.flower.length)] });
    } else {
      deco.push({ t: 'rock', x, y: topY + 0.05, z, s: (0.20 + rnd() * 0.22) * size, r: rnd() * 6.28, c: biome.rocks[Math.floor(rnd() * biome.rocks.length)] });
    }
  }
}
const decoGrassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide });
decoGrassMat.onBeforeCompile = sh => {
  // Light both faces of a blade from above instead of flipping the back face dark
  sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
};
const decoRockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, flatShading: true });

// Worn dirt track: an irregular strip lying just above the turf
let pathGeo = null;
function getPathGeo() {
  if (pathGeo) return pathGeo;
  const shape = new THREE.Shape(), N = 14, edge = (t, s) => [t * 1.76 - 0.88, s * (0.105 + 0.028 * Math.sin(t * 17 + s)) + 0.07 * Math.sin(t * 7)];
  for (let i = 0; i <= N; i++) { const [x, y] = edge(i / N, 1); if (i) shape.lineTo(x, y); else shape.moveTo(x, y); }
  for (let i = N; i >= 0; i--) shape.lineTo(...edge(i / N, -1));
  pathGeo = new THREE.ShapeGeometry(shape);
  pathGeo.rotateX(-Math.PI / 2);
  SHARED_GEOS.add(pathGeo);
  return pathGeo;
}

// Curved segmented stone arch (or temple torii gate in The Temples!)
function buildBiomeArch(biome, span, height, thickness, matA, matB) {
  const g = new THREE.Group();
  if (biome.id === 'temples') {
    // Stylized sandstone temple torii archway (non-blocking scenic topper on islands!)
    const pL = new THREE.Mesh(sharedBoxGeo, matA); pL.scale.set(thickness * 0.85, height, thickness * 0.85); pL.position.set(-span * 0.42, height * 0.5, 0); g.add(pL);
    const pR = new THREE.Mesh(sharedBoxGeo, matA); pR.scale.set(thickness * 0.85, height, thickness * 0.85); pR.position.set(span * 0.42, height * 0.5, 0); g.add(pR);
    const b1 = new THREE.Mesh(sharedBoxGeo, matA); b1.scale.set(span * 1.15, thickness * 0.7, thickness); b1.position.set(0, height * 0.82, 0); g.add(b1);
    const b2 = new THREE.Mesh(sharedBoxGeo, matB); b2.scale.set(span * 1.32, thickness * 0.95, thickness * 1.15); b2.position.set(0, height + thickness * 0.25, 0); g.add(b2);
    // Warm glowing paper lantern hanging under the temple torii crossbar!
    const lan = new THREE.Mesh(sharedLanternGeo, warmLanternMat);
    lan.scale.setScalar(Math.max(0.42, thickness * 0.55));
    lan.position.set(0, height * 0.62, 0);
    g.add(lan);
    return g;
  }
  const segs = 7;
  for (let i = 0; i < segs; i++) {
    const a = (i / (segs - 1)) * Math.PI;
    const x = Math.cos(a) * (span * 0.5);
    const y = Math.sin(a) * height;
    const block = new THREE.Mesh(sharedBoxGeo, matA);
    const segLen = (Math.PI * span * 0.5) / segs + thickness * 0.42;
    block.scale.set(thickness, segLen, thickness * 1.1);
    block.position.set(x, y + thickness * 0.35, 0);
    block.rotation.z = a;
    g.add(block);
  }
  return g;
}

// Sculpted terraced floating cliff rock mass (adapted per biome!)
function buildTerracedRockMass(g, rx, ry, rz, variant, biome, bm, rockMat, capStyle, hasDetail, hasArch, isBigScenic) {
  const rnd = mulberry32(4100 + variant * 733 + Math.round(rx * 17));
  const slabH = Math.max(0.85, ry * 0.36);
  const slabY = ry * 0.32;
  const stone = bm.stone[bm.rocks.indexOf(rockMat)] || bm.altStone[bm.altRocks.indexOf(rockMat)] || bm.stone[0];
  const hasTurf = capStyle && capStyle !== 'none';
  const b = getTerracedBounds(0, 0, 0, rx, ry, rz);

  const turf = new THREE.Mesh(getTurfGeo(variant), hasTurf ? (capStyle === 'alt' ? bm.turf2 : bm.turf1) : stone);
  turf.position.y = slabY;
  turf.scale.set(b.slabRx, slabH, b.slabRz);
  turf.castShadow = !isBigScenic; turf.receiveShadow = true;
  g.add(turf);

  const cliff = new THREE.Mesh(getCliffGeo(variant + Math.round(rx * 3)), stone);
  cliff.position.y = b.underCy;
  cliff.scale.set(b.underRx, b.underRy, b.underRz);
  cliff.castShadow = !isBigScenic; cliff.receiveShadow = true;
  g.add(cliff);

  const topY = slabY + slabH * 0.5;
  if (hasTurf) {
    scatterGroundCover(g, rx, rz, topY, variant, biome, rnd, isBigScenic);
    if (GROUND_COVER[biome.id]?.path && rx >= 3.4 && variant % 2 === 0) {
      const track = new THREE.Mesh(getPathGeo(), bm.path);
      track.position.y = topY + 0.02;
      track.scale.set(rx, 1, rz);
      track.receiveShadow = true;
      g.add(track);
    }
  }

  // Biome-specific signature details perched on/under the stone hold!
  if (biome.id === 'storm' && (hasDetail || isBigScenic)) {
    // Hanging warm amber storm lantern beneath dark mossy monolith!
    const rope = new THREE.Mesh(sharedVineGeo, woodMat);
    rope.scale.set(1.2, 2.2, 1.2);
    rope.position.set(rx * 0.32, slabY - slabH - 1.1, 0);
    g.add(rope);
    const lan = new THREE.Mesh(sharedLanternGeo, warmLanternMat);
    lan.scale.setScalar(0.65);
    lan.position.set(rx * 0.32, slabY - slabH - 2.4, 0);
    g.add(lan);
  }
  if (biome.id === 'twilight') {
    // Crisp glowing neon cyan / magenta trim crystal accent along Neon Twilight rock ledges!
    const nMat = variant % 2 === 0 ? neonPinkMat : neonCyanMat;
    const strip = new THREE.Mesh(sharedBoxGeo, nMat);
    strip.scale.set(rx * 1.15, 0.28, 0.35);
    strip.position.set(0, slabY + slabH * 0.45, -rz * 0.72);
    g.add(strip);
  }
  if (biome.id === 'void') {
    // Eerie pale-violet spectral mineral crystal veins so dark void boulders read crisply in darkness!
    for (let k = 0; k < 2; k++) {
      const sgn = k === 0 ? (variant % 2 === 0 ? 1 : -1) : (variant % 2 === 0 ? -0.6 : 0.6);
      const vein = new THREE.Mesh(sharedCrystalGeo, voidVeinMat);
      vein.scale.set(rx * (k === 0 ? 0.24 : 0.16), ry * (k === 0 ? 0.58 : 0.42), rz * (k === 0 ? 0.24 : 0.16));
      vein.position.set(sgn * rx * 0.48, k === 0 ? slabY : slabY - ry * 0.3, (k === 0 ? -0.35 : 0.25) * rz);
      vein.rotation.z = -sgn * 0.38;
      g.add(vein);
    }
  }
  if ((biome.id === 'canyon' || biome.id === 'temples') && rx >= 3.4) {
    const vLen = ry * 0.65;
    const vine = new THREE.Mesh(sharedVineGeo, vineMat);
    vine.scale.set(1, vLen, 1);
    vine.position.set(-0.38 * rx, slabY - slabH - vLen * 0.45, 0.2 * rz);
    g.add(vine);
  }

  if (hasDetail && biome.id !== 'void' && biome.id !== 'city' && biome.id !== 'storm') {
    const tr = buildBiomeTree(biome, bm, Math.min(1.45, Math.max(0.7, rx * 0.17)), variant);
    tr.position.set((variant % 2 === 0 ? 0.25 : -0.25) * rx, topY - 0.1, -rz * 0.12);
    g.add(tr);
  }
  if (hasDetail && biome.id === 'city' && !isBigScenic && variant % 2 === 0) {
    // Cute giant ceramic coffee mug perched atop a city rock ledge!
    const mugMat = bm.cap2;
    const mug = new THREE.Mesh(sharedLanternGeo, mugMat);
    mug.scale.set(1.25, 1.15, 1.25);
    mug.position.set(rx * 0.18, topY + 0.72, 0);
    g.add(mug);
  }

  if (hasArch && biome.id !== 'void') {
    const archMat = biome.id === 'temples' ? bm.cap2 : bm.ruin;
    const span = Math.min(8.0, rx * 0.72);
    const arch = buildBiomeArch(biome, span, span * 0.74, Math.max(0.85, span * 0.16), archMat, bm.foliage1);
    arch.position.set(-rx * 0.1, topY - 0.15, rz * 0.1);
    arch.rotation.y = (variant % 3 - 1) * 0.4;
    g.add(arch);
  }
}

// Shared skyscraper vertical dimensions (upper crisp glass shaft + deep cloud-obscured misty lower shaft!)
function getCityTowerDims(sc) {
  const topY = sc.ry * 2.55;
  const cloudY = -44;     // thick sunlit cloud-bank collar wraps right around here!
  const mistBotY = -126;  // lower misty shaft dissolves completely to alpha=0 well below the void!
  return {
    topY,
    cloudY,
    mistBotY,
    upperH: topY - cloudY,
    lowerH: cloudY - mistBotY,
    hx: sc.rx * 0.58,
    hz: sc.rz * 0.58,
  };
}

// Scenic background landmarks far outside the skinny corridor (skyscrapers in City, lighthouses in Storm, temples in The Temples, etc.)
function buildScenicLandmark(sc, biome, bm) {
  const g = new THREE.Group();
  g.position.set(sc.x, sc.y, sc.z);
  const rockMat = bm.rocks[sc.variant % bm.rocks.length];

  if (biome.id === 'city') {
    // Tall stylized pastel glass skyscrapers plunging deep into sunlit morning cloud banks & horizon mist!
    const d = getCityTowerDims(sc);
    const w = sc.rx * 1.15, dep = sc.rz * 1.15;

    // 1. Upper crisp glass skyscraper shaft (extends cleanly down into the cloud collar)
    const upper = new THREE.Mesh(sharedBoxGeo, glassTowerMat);
    upper.scale.set(w, d.upperH, dep);
    upper.position.y = (d.topY + d.cloudY) * 0.5;
    g.add(upper);

    // 2. Lower mist-dissolving shaft below the cloud collar (fades seamlessly to 0 alpha -> zero hard bottom!)
    const lower = new THREE.Mesh(sharedBoxGeo, glassTowerMistMat);
    lower.scale.set(w * 0.995, d.lowerH, dep * 0.995);
    lower.position.y = (d.cloudY + d.mistBotY) * 0.5;
    g.add(lower);

    // 3. Rooftop architectural cornice trim & pastel spire
    const trim = new THREE.Mesh(sharedBoxGeo, bm.cap2);
    trim.scale.set(sc.rx * 1.24, 1.6, sc.rz * 1.24);
    trim.position.y = d.topY - 0.8; // flush with the walkable roof
    g.add(trim);
    const spire = new THREE.Mesh(sharedBoxGeo, bm.cap1);
    spire.scale.set(sc.rx * 0.62, sc.ry * 1.4, sc.rz * 0.62);
    spire.position.y = d.topY + 0.4 + sc.ry * 0.7;
    g.add(spire);

    // 4. Lush pillowy sunlit cloud-bank collar obscuring the base of every skyscraper!
    const rnd = mulberry32(9100 + sc.variant * 571 + Math.round(Math.abs(sc.x) * 13));
    const puffCount = 7;
    for (let i = 0; i < puffCount; i++) {
      const ang = (i / puffCount) * Math.PI * 2 + rnd() * 0.55;
      const dist = sc.rx * (0.62 + rnd() * 0.62);
      const pr = sc.rx * (0.85 + rnd() * 0.55);
      const puff = new THREE.Mesh(sharedCloudBankGeo, cityCloudBankMat);
      puff.position.set(
        Math.cos(ang) * dist,
        d.cloudY - 4 + (rnd() - 0.5) * 14,
        Math.sin(ang) * dist,
      );
      puff.scale.set(pr * 1.28, pr * (0.56 + rnd() * 0.16), pr * 1.22);
      g.add(puff);
    }
    // Wide low misty under-billow hiding the lower core right beneath the collar
    const underCloud = new THREE.Mesh(sharedCloudBankGeo, cityCloudBankMat);
    underCloud.position.set(0, d.cloudY - 16, 0);
    underCloud.scale.set(sc.rx * 2.1, sc.rx * 0.85, sc.rz * 2.1);
    g.add(underCloud);

    return g;
  }

  buildTerracedRockMass(g, sc.rx, sc.ry, sc.rz, sc.variant, biome, bm, rockMat, sc.useAltCap ? 'alt' : 'main', sc.hasDetail, sc.hasArch, true);

  if (biome.id === 'storm' && sc.variant % 2 === 0) {
    // Stylized red-and-cream floating storm lighthouse with glowing lantern top!
    const baseY = sc.ry * 0.65;
    const lh = new THREE.Mesh(sharedCliffPillarGeo, bm.cap2);
    lh.rotation.x = Math.PI;
    lh.scale.set(sc.rx * 0.28, sc.ry * 1.5, sc.rx * 0.28);
    lh.position.y = baseY + sc.ry * 0.72;
    g.add(lh);
    const beacon = new THREE.Mesh(sharedLanternGeo, warmLanternMat);
    beacon.scale.set(sc.rx * 0.18, sc.ry * 0.28, sc.rx * 0.18);
    beacon.position.y = baseY + sc.ry * 1.52;
    g.add(beacon);
  } else if (biome.id === 'beyond' && sc.variant % 2 === 0) {
    // Glowing floating mini-planet / moon orbiter in Beyond!
    const moon = new THREE.Mesh(sharedCrownGeo, bm.cap1);
    moon.scale.setScalar(sc.rx * 0.42);
    moon.position.set(0, sc.ry * 1.4, 0);
    g.add(moon);
  } else if (biome.id === 'void') {
    // Tall stark dark obsidian monolith rising silently out of the void
    const mono = new THREE.Mesh(sharedCliffPillarGeo, rockMat);
    mono.rotation.x = Math.PI;
    mono.scale.set(sc.rx * 0.55, sc.ry * 2.2, sc.rz * 0.55);
    mono.position.y = sc.ry * 0.9;
    g.add(mono);
  } else if (sc.variant % 2 === 0) {
    const sideSign = sc.x > 0 ? 1 : -1;
    const peak = new THREE.Mesh(sharedCliffPillarGeo, rockMat);
    peak.scale.set(sc.rx * 0.52, sc.ry * 1.4, sc.rz * 0.50);
    peak.rotation.x = Math.PI;
    peak.position.set(sideSign * sc.rx * 0.5, sc.ry * 0.85, 0);
    g.add(peak);
  }
  return g;
}

// =========================================================================
// Natural Distance-Scaling Gap Curve (AVERAGE increases from ~12m -> ~28m,
// with high variance & NO hard minimum so tight clusters & big leaps mix!)
// =========================================================================
function sampleHoldGap(z, rnd) {
  const p = Math.max(0, Math.min(1.25, z / 10000));
  const avg = 12.2 + p * 14.8; // ~12.2m at 0m -> ~18m at 4km -> ~25.5m at 9km -> ~29m at 11km+
  const u = rnd();
  let mult;
  if (u < 0.22) {
    // Tight rock cluster (no rigid minimum!)
    mult = 0.26 + rnd() * 0.42;
  } else if (u < 0.80) {
    // Core organic variance around the growing average
    mult = 0.72 + rnd() * 0.56;
  } else {
    // Dramatic gap leap
    mult = 1.24 + rnd() * 0.34;
  }
  // Keep even deep-void extreme leaps physically crossable with 30m arms + swing momentum
  return Math.min(37, avg * mult);
}

let nextBodyId = 1;
let nextHoldId = 1;

function buildHazardBoxMesh(sx, sy, sz) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(sharedBoxGeo, hazardCoreMat);
  core.scale.set(sx, sy, sz);
  core.castShadow = true; core.receiveShadow = true;
  g.add(core);

  // Glowing molten crimson bands & perimeter frame strips wrapping the obsidian trap block!
  const band1 = new THREE.Mesh(sharedBoxGeo, hazardGlowMat);
  band1.scale.set(sx + 0.14, Math.min(0.68, sy * 0.28), sz + 0.14);
  g.add(band1);
  if (sy > 5.0) {
    const steps = sy > 30 ? [-0.46, -0.24, 0.24, 0.46] : [-0.32, 0.32];
    for (const fy of steps) {
      const b2 = new THREE.Mesh(sharedBoxGeo, hazardGlowMat);
      b2.scale.set(sx + 0.14, 0.62, sz + 0.14);
      b2.position.y = sy * fy;
      g.add(b2);
    }
  }
  // Bright crimson edge trim on large sealed barrier walls, shafts & ceilings so silhouettes pop crisply!
  if (sx > 18 || sy > 24 || sz > 24) {
    if (sz > sx * 2.2 && sy >= sx * 2) {
      // Tall side walls running along Z (e.g. Elevator Shaft walls): frame front/back edges,
      // top/bottom rails, and evenly spaced vertical ribs over the dark obsidian core!
      for (const sgn of [-1, 1]) {
        const edgeZ = new THREE.Mesh(sharedBoxGeo, hazardGlowMat);
        edgeZ.scale.set(sx + 0.16, sy + 0.12, 0.72);
        edgeZ.position.z = sgn * (sz * 0.5 - 0.22);
        g.add(edgeZ);
        const edgeH = new THREE.Mesh(sharedBoxGeo, hazardGlowMat);
        edgeH.scale.set(sx + 0.16, 0.72, sz + 0.12);
        edgeH.position.y = sgn * (sy * 0.5 - 0.22);
        g.add(edgeH);
      }
      const ribs = Math.max(2, Math.min(8, Math.round(sz / 10)));
      for (let i = 1; i < ribs; i++) {
        const rib = new THREE.Mesh(sharedBoxGeo, hazardGlowMat);
        rib.scale.set(sx + 0.14, sy + 0.06, 0.42);
        rib.position.z = -sz * 0.5 + (i / ribs) * sz;
        g.add(rib);
      }
    } else if (sx > sy * 2.2 && sz > sy * 2.2) {
      // Horizontal ceiling/floor slabs: frame left/right & front/back edges + crossbeams over obsidian core!
      for (const sgn of [-1, 1]) {
        const edgeX = new THREE.Mesh(sharedBoxGeo, hazardGlowMat);
        edgeX.scale.set(0.72, sy + 0.16, sz + 0.12);
        edgeX.position.x = sgn * (sx * 0.5 - 0.22);
        g.add(edgeX);
        const edgeZ = new THREE.Mesh(sharedBoxGeo, hazardGlowMat);
        edgeZ.scale.set(sx + 0.12, sy + 0.16, 0.72);
        edgeZ.position.z = sgn * (sz * 0.5 - 0.22);
        g.add(edgeZ);
      }
      const beams = Math.max(2, Math.min(5, Math.round(sz / 8)));
      for (let i = 1; i < beams; i++) {
        const bm = new THREE.Mesh(sharedBoxGeo, hazardGlowMat);
        bm.scale.set(sx + 0.10, sy + 0.14, 0.44);
        bm.position.z = -sz * 0.5 + (i / beams) * sz;
        g.add(bm);
      }
    } else {
      for (const sgn of [-1, 1]) {
        const edgeV = new THREE.Mesh(sharedBoxGeo, hazardGlowMat);
        edgeV.scale.set(0.65, sy + 0.12, sz + 0.18);
        edgeV.position.x = sgn * (sx * 0.5 - 0.18);
        g.add(edgeV);
        const edgeH = new THREE.Mesh(sharedBoxGeo, hazardGlowMat);
        edgeH.scale.set(sx + 0.12, 0.65, sz + 0.18);
        edgeH.position.y = sgn * (sy * 0.5 - 0.18);
        g.add(edgeH);
      }
    }
  }
  // Sharp glowing crimson crystal spikes along front/back & top/sides for instant readability!
  const nx = Math.max(1, Math.min(6, Math.round(sx / 3.4)));
  for (let i = 0; i < nx; i++) {
    const px = nx === 1 ? 0 : (-sx * 0.38 + (i / (nx - 1)) * sx * 0.76);
    for (const sgn of [-1, 1]) {
      const sp = new THREE.Mesh(sharedHazardSpikeGeo, hazardGlowMat);
      sp.position.set(px, 0, sgn * (sz * 0.5 + 0.42));
      sp.rotation.x = sgn * Math.PI * 0.5;
      g.add(sp);
    }
    if (sy <= 6.5) {
      const spTop = new THREE.Mesh(sharedHazardSpikeGeo, hazardGlowMat);
      spTop.position.set(px, sy * 0.5 + 0.42, 0);
      g.add(spTop);
    }
  }
  return g;
}

function buildCheckpointMesh(cp, isFinish) {
  const g = new THREE.Group();
  g.position.set(cp.x, cp.y, cp.z);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: isFinish ? '#ffe14d' : '#47f0ff',
    emissive: isFinish ? '#ffae00' : '#18d8ff',
    emissiveIntensity: 0.85,
    roughness: 0.22,
    flatShading: true,
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: isFinish ? '#ffe14d' : '#47f0ff',
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });

  const ring = new THREE.Mesh(sharedCpRingGeo, ringMat);
  ring.position.y = 0.06;
  ring.scale.setScalar(isFinish ? 1.45 : 1.0);
  g.add(ring);

  if (isFinish) {
    // Grand Spinning 3D Golden Summit Trophy Cup on marble pedestal!
    const ped = new THREE.Mesh(sharedPlateauGeo, cpPillarMat);
    ped.scale.set(2.3, 1.4, 2.3);
    ped.position.y = 0.7;
    g.add(ped);

    const trophy = new THREE.Group();
    trophy.position.y = 3.6;
    const base = new THREE.Mesh(sharedPlateauGeo, trophyGoldMat);
    base.scale.set(1.25, 0.55, 1.25);
    base.position.y = -1.6;
    const stem = new THREE.Mesh(sharedTrunkGeo, trophyGoldMat);
    stem.scale.set(1.1, 0.55, 1.1);
    stem.position.y = -0.8;
    const cup = new THREE.Mesh(sharedLanternGeo, trophyGoldMat);
    cup.scale.set(1.75, 1.65, 1.75);
    cup.position.y = 0.65;
    trophy.add(base, stem, cup);
    for (const s of [-1, 1]) {
      const handle = new THREE.Mesh(sharedClockRimGeo, trophyGoldMat);
      handle.scale.set(0.85, 0.95, 0.85);
      handle.position.set(s * 1.45, 0.75, 0);
      trophy.add(handle);
    }
    const star = new THREE.Mesh(sharedCrystalGeo, beaconMat);
    star.scale.set(0.95, 1.35, 0.95);
    star.position.y = 2.7;
    trophy.add(star);
    g.add(trophy);
    return { group: g, spinner: trophy, baseY: 3.6, beaconMat, ringMat };
  }

  // Twin glowing sanctuary pillars flanking the far rear sides + high overhead beacon crystal
  // so every checkpoint island has a 100% wide-open forward sightline down the next stage!
  for (const s of [-1, 1]) {
    const pil = new THREE.Mesh(sharedBoxGeo, cpPillarMat);
    pil.scale.set(0.72, 4.4, 0.72);
    pil.position.set(s * 4.4, 2.2, -3.2);
    pil.castShadow = true;
    g.add(pil);
    const cap = new THREE.Mesh(sharedCrystalGeo, beaconMat);
    cap.scale.set(0.52, 0.72, 0.52);
    cap.position.set(s * 4.4, 4.85, -3.2);
    g.add(cap);
  }
  const crystal = new THREE.Mesh(sharedCrystalGeo, beaconMat);
  crystal.scale.set(0.62, 0.92, 0.62);
  crystal.position.set(0, 8.2, -3.2);
  g.add(crystal);
  return { group: g, spinner: crystal, baseY: 8.2, beaconMat, ringMat };
}

function makeHnsSign(w = 512, h = 192) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  return { canvas, tex, mat, sprite, lastKey: '' };
}

function drawHnsSign(sign, title, value, accent = '#d8b4fe', sub = '') {
  const key = `${title}|${value}|${accent}|${sub}`;
  if (sign.lastKey === key) return;
  sign.lastKey = key;
  const g = sign.canvas.getContext('2d');
  const W = sign.canvas.width, H = sign.canvas.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(18, 12, 38, 0.88)';
  g.beginPath(); g.roundRect(10, 10, W - 20, H - 20, 26); g.fill();
  g.lineWidth = 8; g.strokeStyle = accent; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 34px "Trebuchet MS", Arial, sans-serif';
  g.fillStyle = accent;
  g.fillText(title, W / 2, sub ? 48 : 56);
  g.font = '900 66px "Arial Black", Impact, sans-serif';
  g.fillStyle = '#ffffff';
  g.fillText(value, W / 2, sub ? 108 : 126);
  if (sub) {
    g.font = 'bold 26px "Trebuchet MS", Arial, sans-serif';
    g.fillStyle = '#c4b5fd';
    g.fillText(sub, W / 2, 156);
  }
  sign.tex.needsUpdate = true;
}

function makeButtonSymbolTex(sym, bgHex, borderHex) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = bgHex;
  g.fillRect(0, 0, 256, 256);
  g.lineWidth = 22; g.strokeStyle = borderHex; g.strokeRect(11, 11, 234, 234);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 185px "Arial Black", Impact, sans-serif';
  g.fillStyle = '#ffffff';
  g.fillText(sym, 128, 136);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildHideSeekLobbyProps(chunk, cfg) {
  const g = new THREE.Group();
  const owned = chunk.ownedMats;
  const ownedTex = [];

  // 1. Central Glowing Purple Crystal Pedestal (everyone puts a hand on it to start!)
  const cp = cfg.crystal;
  const pedMat = new THREE.MeshStandardMaterial({ color: '#261b3d', emissive: '#4c1d95', emissiveIntensity: 0.25, roughness: 0.55, flatShading: true });
  const crysMat = new THREE.MeshStandardMaterial({
    color: '#c084fc', emissive: '#9333ea', emissiveIntensity: 1.05, roughness: 0.16, metalness: 0.15, flatShading: true,
  });
  const crysHaloMat = new THREE.MeshBasicMaterial({ color: '#e879f9', transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  const crysAuraMat = new THREE.MeshBasicMaterial({ color: '#a855f7', transparent: true, opacity: 0.18, depthWrite: false });
  owned.push(pedMat, crysMat, crysHaloMat, crysAuraMat);

  const ped = new THREE.Mesh(sharedPlateauGeo, pedMat);
  ped.scale.set(2.35, 1.1, 2.35);
  ped.position.set(cp.x, 0.55, cp.z);
  ped.castShadow = true; ped.receiveShadow = true;
  g.add(ped);

  const crystalGroup = new THREE.Group();
  crystalGroup.position.set(cp.x, 3.25, cp.z);
  const mainShard = new THREE.Mesh(sharedCrystalGeo, crysMat);
  mainShard.scale.set(1.55, 2.75, 1.55);
  crystalGroup.add(mainShard);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const sub = new THREE.Mesh(sharedCrystalGeo, crysMat);
    sub.scale.set(0.62, 1.35, 0.62);
    sub.position.set(Math.cos(a) * 1.15, -0.75, Math.sin(a) * 1.15);
    sub.rotation.z = -Math.cos(a) * 0.35;
    sub.rotation.x = Math.sin(a) * 0.35;
    crystalGroup.add(sub);
  }
  const halo = new THREE.Mesh(sharedClockRimGeo, crysHaloMat);
  halo.rotation.x = Math.PI * 0.5;
  halo.scale.setScalar(2.15);
  crystalGroup.add(halo);
  const aura = new THREE.Mesh(sharedCrownGeo, crysAuraMat);
  aura.scale.set(2.1, 3.0, 2.1);
  crystalGroup.add(aura);
  g.add(crystalGroup);
  chunk.spinners.push({ mesh: crystalGroup, baseY: 3.25 });

  const crystalSign = makeHnsSign(640, 192);
  crystalSign.sprite.scale.set(7.6, 2.28, 1);
  crystalSign.sprite.position.set(cp.x, 7.6, cp.z);
  drawHnsSign(crystalSign, 'PURPLE CRYSTAL', 'GRAB TO START', '#d8b4fe', 'All players put a hand on crystal');
  g.add(crystalSign.sprite);
  owned.push(crystalSign.mat); ownedTex.push(crystalSign.tex);

  // 2. Helper: Slappable - / + Timer Pillar Pair + Live Overhead Sign
  const minusTex = makeButtonSymbolTex('−', '#591628', '#ff5268');
  const plusTex = makeButtonSymbolTex('+', '#104a33', '#52ff9a');
  ownedTex.push(minusTex, plusTex);
  const minusMat = new THREE.MeshStandardMaterial({ map: minusTex, emissive: '#ff2e55', emissiveIntensity: 0.42, roughness: 0.35 });
  const plusMat = new THREE.MeshStandardMaterial({ map: plusTex, emissive: '#22c55e', emissiveIntensity: 0.42, roughness: 0.35 });
  const darkBaseMat = new THREE.MeshStandardMaterial({ color: '#241c38', emissive: '#3b2c63', emissiveIntensity: 0.18, roughness: 0.65 });
  owned.push(minusMat, plusMat, darkBaseMat);

  const buildBtn = (b, isPlus) => {
    const post = new THREE.Mesh(sharedBoxGeo, darkBaseMat);
    post.scale.set(1.5, 1.3, 1.5);
    post.position.set(b.x, 0.65, b.z);
    g.add(post);
    const pad = new THREE.Mesh(sharedBoxGeo, isPlus ? plusMat : minusMat);
    pad.scale.set(2.2, 2.3, 1.85);
    pad.position.set(b.x, 2.45, b.z);
    pad.castShadow = true;
    g.add(pad);
  };

  buildBtn(cfg.hideStation.minus, false);
  buildBtn(cfg.hideStation.plus, true);
  const hideSign = makeHnsSign(512, 192);
  hideSign.sprite.scale.set(5.6, 2.1, 1);
  hideSign.sprite.position.set(cfg.hideStation.x, 5.4, cfg.hideStation.z);
  drawHnsSign(hideSign, 'HIDE TIME', '30s', '#a78bfa', 'Slap − or +');
  g.add(hideSign.sprite);
  owned.push(hideSign.mat); ownedTex.push(hideSign.tex);

  buildBtn(cfg.gameStation.minus, false);
  buildBtn(cfg.gameStation.plus, true);
  const gameSign = makeHnsSign(512, 192);
  gameSign.sprite.scale.set(5.6, 2.1, 1);
  gameSign.sprite.position.set(cfg.gameStation.x, 5.4, cfg.gameStation.z);
  drawHnsSign(gameSign, 'GAME TIME', '3:00', '#38bdf8', 'Slap − or +');
  g.add(gameSign.sprite);
  owned.push(gameSign.mat); ownedTex.push(gameSign.tex);

  // 3. Translucent Shimmering Violet Main-Island Containment Barrier Ring (visible in lobby / caught!)
  const bRad = cfg.barrierRadius || 22.8;
  const barrierMat = new THREE.MeshBasicMaterial({
    color: '#a855f7', transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false,
  });
  const barrierRimMat = new THREE.MeshBasicMaterial({
    color: '#d8b4fe', transparent: true, opacity: 0.72, side: THREE.DoubleSide,
  });
  owned.push(barrierMat, barrierRimMat);
  const barrierGroup = new THREE.Group();
  const wallCyl = new THREE.Mesh(new THREE.CylinderGeometry(bRad, bRad, 13, 36, 1, true), barrierMat);
  wallCyl.position.y = 6.5;
  barrierGroup.add(wallCyl);
  for (const ry of [0.45, 13.0]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(bRad, 0.14, 8, 44), barrierRimMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = ry;
    barrierGroup.add(ring);
  }
  g.add(barrierGroup);

  chunk.group.add(g);
  return { crystalSign, hideSign, gameSign, crysMat, barrierGroup, ownedTex };
}

function evalMotion(m, t, out) {
  const b = m.base;
  const mt = m.motion;
  let dx = 0, dy = 0, dz = 0;
  const a = t * mt.freq + mt.phase;
  if (mt.type === 'pendulumX') {
    const L = mt.L || 20;
    const ang = Math.sin(a) * (mt.maxAngle ?? 0.62);
    m.angle = ang;
    // Fixed overhead pivot sits at (b[0], b[1] + L, b[2]); bottom of swing arcs through (b[0], b[1], b[2])!
    dx = Math.sin(ang) * L;
    dy = L * (1 - Math.cos(ang));
    return out.set(b[0] + dx, b[1] + dy, b[2]);
  }
  m.angle = 0;
  if (mt.type === 'slideX') dx = Math.sin(a) * mt.amp;
  else if (mt.type === 'bobY') dy = Math.sin(a) * mt.amp;
  else if (mt.type === 'slideZ') dz = Math.sin(a) * mt.amp;
  else if (mt.type === 'orbitXY') { dx = Math.cos(a) * mt.amp; dy = Math.sin(a) * (mt.amp2 ?? mt.amp * 0.65); }
  else if (mt.type === 'orbitXZ') { dx = Math.cos(a) * mt.amp; dz = Math.sin(a) * (mt.amp2 ?? mt.amp); }
  else if (mt.type === 'orbitYZ') { dy = Math.cos(a) * mt.amp; dz = Math.sin(a) * (mt.amp2 ?? mt.amp); }
  return out.set(b[0] + dx, b[1] + dy, b[2] + dz);
}

// Solid shape of a terraced island. terrain.js models its turf and cliff meshes on exactly this:
// 1) Flat walkable turf disc
// 2) Lower half of an ellipsoid hanging from the turf (only valid below underCy)
function getTerracedBounds(cx, cy, cz, rx, ry, rz) {
  const slabH = Math.max(0.85, ry * 0.36);
  const slabY = cy + ry * 0.32;
  return {
    cx, cz,
    slabBotY: slabY - slabH * 0.5, topY: slabY + slabH * 0.5,
    slabRx: rx * 1.03, slabRz: rz * 1.03,
    underCy: slabY - slabH * 0.35, underRx: rx * 0.93, underRy: ry * 1.32, underRz: rz * 0.93,
  };
}

// =========================================================================
// Chunk — Rock-formation-focused holds + biome-specific signature details
// =========================================================================
class Chunk {
  constructor(zStart, biome) {
    this.zStart = zStart;
    this.zEnd = zStart;
    this.baseY = 0;
    this.biome = biome;
    this.boxes = [];
    this.ramps = [];
    this.boulders = [];
    this.movers = [];
    this.spinners = [];
    this.scenic = [];
    this.checkpoints = [];
    this.hnsLobby = null;
    this.hnsUI = null;
    this.portals = [];
    this.props = []; // decorative non-colliding biome props (trees, lanterns, bridges rail posts)
    this.group = new THREE.Group();
    this.ownedMats = [];
    this.ownedTex = [];
  }

  box(cx, cy, cz, sx, sy, sz, color, kind = 'solid', customHoldId = 0) {
    const b = {
      holdId: customHoldId || (kind === 'hazard' ? 0 : nextHoldId++),
      min: [cx - sx / 2, cy - sy / 2, cz - sz / 2],
      max: [cx + sx / 2, cy + sy / 2, cz + sz / 2],
      color: new THREE.Color(color),
      kind,
    };
    this.boxes.push(b);
    return b;
  }

  checkpoint(idx, x, y, z, isFinish = false, name = '') {
    const cp = { idx, x, y, z, isFinish, name, activated: idx === 0, beaconMat: null, ringMat: null };
    this.checkpoints.push(cp);
    return cp;
  }

  // Smooth walkable wedge ramp rising along +Z from (zStart, yBot) up to (zEnd, yTop)
  ramp(cx, yBot, yTop, zStart, zEnd, width, color) {
    const rm = {
      holdId: nextHoldId++,
      minX: cx - width / 2,
      maxX: cx + width / 2,
      yBot,
      yTop,
      zStart,
      zEnd,
      color: new THREE.Color(color),
    };
    this.ramps.push(rm);
    return rm;
  }

  boulder(cx, cy, cz, rx, ry, rz, variant = 0, capStyle = 'main', terraced = true, hasDetail = false, useAltRock = false) {
    const bd = { holdId: nextHoldId++, c: [cx, cy, cz], r: [rx, ry, rz], variant, capStyle, terraced, hasDetail, useAltRock };
    this.boulders.push(bd);
    return bd;
  }

  // Moving stone boulder OR biome-themed moving hold OR Challenge hazard mover!
  moverBoulder(cx, cy, cz, rx, ry, rz, motion, variant = 0, style = 'rock') {
    const id = nextBodyId++;
    const isHazard = style === 'hazardPendulum' || style === 'hazardOrb';
    let hx = rx, hy = ry, hz = rz;
    let mot = motion;
    let baseX = cx, baseY = cy;
    if (style === 'clock') {
      // Original-sized (~7.5m) brass clock swinging smoothly left-and-right on a true pendulum!
      const clockR = Math.max(3.4, Math.min(4.2, (rx + ry) * 0.5));
      hx = clockR; hy = clockR; hz = 0.72;
      baseX = cx * 0.35; // keep pendulum centered nicely over the canyon lane
      baseY = cy;
      const pendLen = 13.5 + (variant % 3) * 1.5;
      mot = {
        type: 'pendulumX',
        L: pendLen,
        maxAngle: 0.56 + (variant % 3) * 0.06,
        freq: Math.max(0.85, Math.min(1.22, (motion.freq || 1.0))),
        phase: motion.phase || 0,
      };
    }
    const m = {
      id, holdId: isHazard ? 0 : nextHoldId++,
      shape: 'boulder', kind: isHazard ? 'hazard' : 'solid', style,
      base: [baseX, baseY, cz], half: [hx, hy, hz],
      motion: mot, variant, angle: 0,
      pos: new THREE.Vector3(baseX, baseY, cz),
      prevPos: new THREE.Vector3(baseX, baseY, cz),
      vel: new THREE.Vector3(),
      mesh: null,
    };
    this.movers.push(m);
    return m;
  }

  moverBox(cx, cy, cz, sx, sy, sz, motion, style = 'slab') {
    const id = nextBodyId++;
    const isHazard = style === 'hazard';
    const m = {
      id, holdId: isHazard ? 0 : nextHoldId++,
      shape: 'box', kind: isHazard ? 'hazard' : 'solid', style,
      base: [cx, cy, cz], half: [sx / 2, sy / 2, sz / 2],
      motion, angle: 0,
      pos: new THREE.Vector3(cx, cy, cz),
      prevPos: new THREE.Vector3(cx, cy, cz),
      vel: new THREE.Vector3(),
      mesh: null,
    };
    this.movers.push(m);
    return m;
  }

  // Stylized wooden/stone sky-bridge detail between two rock formations (great biome flavor!)
  addBridge(x, y, zStart, zEnd, plankColor) {
    const len = zEnd - zStart;
    const count = Math.max(3, Math.floor(len / 2.2));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const pz = zStart + t * len;
      const sag = -Math.sin(t * Math.PI) * 1.1;
      this.box(x, y + sag, pz, 4.2, 0.55, 1.65, plankColor);
    }
  }

  addTree(x, y, z, scale = 1.0, seed = 1) {
    this.props.push({ type: 'tree', x, y, z, scale, seed });
  }

  addScenic(x, y, z, rx, ry, rz, variant, useAltCap, hasDetail, hasArch) {
    this.scenic.push({ holdId: nextHoldId++, x, y, z, rx, ry, rz, variant, useAltCap, hasDetail, hasArch });
  }

  build(worldTime = 0) {
    const bm = getBiomeMats(this.biome);

    // 1. Occasional accent blocks, sanctuary decks, bridges, bounce pads & static hazard blocks!
    const normalBoxes = this.boxes.filter(b => b.kind !== 'hazard' && b.kind !== 'hnsInteractive');
    const hazardBoxes = this.boxes.filter(b => b.kind === 'hazard');
    if (normalBoxes.length) {
      const mesh = new THREE.InstancedMesh(sharedBoxGeo, bm.blockMat, normalBoxes.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
      normalBoxes.forEach((b, i) => {
        p.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
        s.set(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, b.color);
      });
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);

      for (const b of normalBoxes) {
        if (b.kind !== 'bouncy') continue;
        const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
        const arrow = new THREE.Mesh(sharedArrowGeo, bouncyArrowMat);
        arrow.position.set(cx, b.max[1] + 1.3, cz);
        this.group.add(arrow);
        this.spinners.push({ mesh: arrow, baseY: b.max[1] + 1.3 });
      }
    }
    for (const b of hazardBoxes) {
      const hm = buildHazardBoxMesh(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
      hm.position.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
      this.group.add(hm);
    }

    // 1b. Smooth wedge ramps (e.g. walk-on ramp leading onto the first bounce pad!)
    for (const rm of this.ramps) {
      const w = rm.maxX - rm.minX;
      const h = rm.yTop - rm.yBot;
      const len = rm.zEnd - rm.zStart;
      // Right-triangle prism in local YZ extruded along X
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(len, 0);
      shape.lineTo(len, h);
      shape.closePath();
      const rGeo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
      // Map shape (x->+Z, y->+Y, extrude z->+X) cleanly to world coordinates
      rGeo.rotateY(-Math.PI / 2);
      rGeo.translate(rm.maxX, rm.yBot, rm.zStart);
      rGeo.computeVertexNormals();
      const rMat = new THREE.MeshStandardMaterial({
        color: rm.color, emissive: rm.color, emissiveIntensity: 0.10, roughness: 0.48, metalness: 0.02, flatShading: true,
      });
      this.ownedMats.push(rMat);
      const rMesh = new THREE.Mesh(rGeo, rMat);
      rMesh.castShadow = true; rMesh.receiveShadow = true;
      this.group.add(rMesh);

      // Painted sunny chevron stripes up the ramp so players instantly spot the walk-up launch path!
      const stripeMat = new THREE.MeshBasicMaterial({ color: '#fff8e7', transparent: true, opacity: 0.72 });
      this.ownedMats.push(stripeMat);
      const slopeAng = Math.atan2(h, len);
      for (let s = 0; s < 3; s++) {
        const u = (s + 0.5) / 3;
        const st = new THREE.Mesh(sharedBoxGeo, stripeMat);
        st.scale.set(w * 0.78, 0.04, 0.24);
        st.position.set((rm.minX + rm.maxX) * 0.5, rm.yBot + h * u + 0.025, rm.zStart + len * u);
        st.rotation.x = -slopeAng;
        this.group.add(st);
      }
    }

    // 2. Main stone-ish rock formations (vast majority of grabbable holds!)
    for (const bd of this.boulders) {
      const pool = bd.useAltRock ? bm.altRocks : bm.rocks;
      const rockMat = pool[Math.abs(bd.variant) % pool.length];
      const g = new THREE.Group();
      g.position.set(bd.c[0], bd.c[1], bd.c[2]);

      if (bd.terraced) {
        buildTerracedRockMass(g, bd.r[0], bd.r[1], bd.r[2], bd.variant, this.biome, bm, rockMat, bd.capStyle, bd.hasDetail, false, false);
      } else {
        const stone = bm[bd.useAltRock ? 'altStone' : 'stone'][pool.indexOf(rockMat)];
        const main = new THREE.Mesh(getRockGeo(bd.variant), stone);
        main.scale.set(bd.r[0], bd.r[1], bd.r[2]);
        main.castShadow = true; main.receiveShadow = true;
        g.add(main);
        const sgn = bd.variant % 2 === 0 ? 1 : -1;
        if (bd.capStyle && bd.capStyle !== 'none') {
          const cap = new THREE.Mesh(getRockCapGeo(bd.variant), bd.capStyle === 'alt' ? bm.turf2 : bm.turf1);
          cap.scale.set(bd.r[0], bd.r[1], bd.r[2]);
          cap.castShadow = true; cap.receiveShadow = true;
          g.add(cap);
        }
        if (this.biome.id === 'void') {
          const vein = new THREE.Mesh(sharedCrystalGeo, voidVeinMat);
          vein.scale.set(bd.r[0] * 0.28, bd.r[1] * 0.62, bd.r[2] * 0.28);
          vein.position.set(sgn * bd.r[0] * 0.4, 0, 0);
          g.add(vein);
        }
      }
      this.group.add(g);
    }

    // 3. Moving stone holds, biome movers & Challenge hazard traps (NO rings!)
    const tmpP = new THREE.Vector3();
    for (const mv of this.movers) {
      const g = new THREE.Group();
      if (mv.shape === 'box') {
        if (mv.style === 'hazard') {
          g.add(buildHazardBoxMesh(mv.half[0] * 2, mv.half[1] * 2, mv.half[2] * 2));
        } else {
          const body = new THREE.Mesh(sharedBoxGeo, mv.style === 'glass' ? glassTowerMat : bm.altRocks[0]);
          body.scale.set(mv.half[0] * 2, mv.half[1] * 2, mv.half[2] * 2);
          body.castShadow = true; body.receiveShadow = true;
          g.add(body);
          const rim = new THREE.Mesh(sharedBoxGeo, bm.moverGlow);
          rim.scale.set(mv.half[0] * 2.04, mv.half[1] * 0.42, mv.half[2] * 2.04);
          g.add(rim);
        }
      } else if (mv.style === 'hazardPendulum') {
        // Giant swinging crimson spiked wrecking-ball + glowing lethal blade pendulum (Challenge Mode!)
        const R = mv.half[0];
        const L = mv.motion.L || 17.5;
        const core = new THREE.Mesh(sharedCrownGeo, hazardCoreMat);
        core.scale.setScalar(R * 0.96);
        core.castShadow = true;
        g.add(core);
        const eqRing = new THREE.Mesh(sharedClockRimGeo, hazardGlowMat);
        eqRing.scale.setScalar(R * 1.0);
        g.add(eqRing);
        const eqRing2 = new THREE.Mesh(sharedClockRimGeo, hazardGlowMat);
        eqRing2.scale.setScalar(R * 1.0);
        eqRing2.rotation.y = Math.PI * 0.5;
        g.add(eqRing2);
        // 10 bold glowing crimson spikes radiating cleanly around the large wrecking head
        const dirs = [
          [1,0,0], [-1,0,0], [0,-1,0], [0,0,1], [0,0,-1],
          [0.7,0.7,0], [-0.7,0.7,0], [0.7,-0.7,0], [-0.7,-0.7,0], [0,0.7,0.7],
        ];
        const spikeScale = Math.max(1.25, R * 0.44);
        for (const [dx, dy, dz] of dirs) {
          const sp = new THREE.Mesh(sharedHazardSpikeGeo, hazardGlowMat);
          const d = Math.hypot(dx, dy, dz);
          const ux = dx / d, uy = dy / d, uz = dz / d;
          sp.position.set(ux * (R * 1.02), uy * (R * 1.02), uz * (R * 1.02));
          sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(ux, uy, uz));
          sp.scale.setScalar(spikeScale);
          g.add(sp);
        }
        // Thick glowing crimson lethal pendulum blade/arm (visibly dangerous AND damages on contact!)
        const rodLen = Math.max(3, L - R * 0.65);
        const rodY = R * 0.65 + rodLen * 0.5;
        const rodCore = new THREE.Mesh(sharedBoxGeo, hazardCoreMat);
        rodCore.scale.set(1.18, rodLen, 1.18);
        rodCore.position.y = rodY;
        g.add(rodCore);
        const rodBlade = new THREE.Mesh(sharedBoxGeo, hazardGlowMat);
        rodBlade.scale.set(1.52, rodLen * 0.96, 0.44);
        rodBlade.position.y = rodY;
        g.add(rodBlade);
        const pivotHub = new THREE.Mesh(sharedPlateauGeo, hazardCoreMat);
        pivotHub.rotation.x = Math.PI / 2;
        pivotHub.scale.set(1.5, 1.6, 1.5);
        pivotHub.position.set(mv.base[0], mv.base[1] + L, mv.base[2]);
        this.group.add(pivotHub);
      } else if (mv.style === 'hazardOrb') {
        // Spinning spiked glowing magma orbiter guarding Challenge rocks!
        const R = mv.half[0];
        const core = new THREE.Mesh(sharedCrownGeo, hazardCoreMat);
        core.scale.setScalar(R * 0.88);
        g.add(core);
        for (const [dx, dy, dz] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) {
          const sp = new THREE.Mesh(sharedHazardSpikeGeo, hazardGlowMat);
          sp.position.set(dx * R * 0.9, dy * R * 0.9, dz * R * 0.9);
          sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz));
          sp.scale.setScalar(1.1);
          g.add(sp);
        }
      } else if (mv.style === 'lantern') {
        // Glowing floating warm paper sky-lantern hold (The Temples!)
        const body = new THREE.Mesh(sharedLanternGeo, warmLanternMat);
        body.scale.set(mv.half[0] * 1.15, mv.half[1] * 1.35, mv.half[2] * 1.15);
        g.add(body);
        const capTop = new THREE.Mesh(sharedPlateauGeo, woodMat);
        capTop.scale.set(mv.half[0] * 0.72, 0.45, mv.half[2] * 0.72);
        capTop.position.y = mv.half[1] * 0.92;
        g.add(capTop);
      } else if (mv.style === 'clock') {
        // Swinging brass pendulum clock (The City!) — original size, pivoting cleanly from fixed overhead mount!
        const R = mv.half[0];
        const L = mv.motion.L || 14;
        const face = new THREE.Mesh(sharedClockGeo, clockFaceMat);
        face.scale.set(R, R, 3.6); // chunky ~1.3m thick sculpted clock body
        face.castShadow = true; face.receiveShadow = true;
        g.add(face);
        const rim = new THREE.Mesh(sharedClockRimGeo, brassMat);
        rim.scale.set(R, R, R * 0.88);
        g.add(rim);
        // Brass pendulum rod reaching straight up from clock rim to the stationary overhead pivot!
        const rodLen = Math.max(3, L - R * 0.85);
        const rod = new THREE.Mesh(sharedBoxGeo, brassMat);
        rod.scale.set(0.50, rodLen, 0.50);
        rod.position.y = R * 0.85 + rodLen * 0.5;
        rod.castShadow = true;
        g.add(rod);
        // Stationary overhead brass pivot hub & crossbar mounted in the sky at (baseX, baseY + L, baseZ)
        const pivotHub = new THREE.Mesh(sharedPlateauGeo, brassMat);
        pivotHub.rotation.x = Math.PI / 2;
        pivotHub.scale.set(1.15, 1.25, 1.15);
        pivotHub.position.set(mv.base[0], mv.base[1] + L, mv.base[2]);
        this.group.add(pivotHub);
        const pivotBeam = new THREE.Mesh(sharedBoxGeo, woodMat);
        pivotBeam.scale.set(5.2, 0.85, 1.1);
        pivotBeam.position.set(mv.base[0], mv.base[1] + L + 0.55, mv.base[2]);
        this.group.add(pivotBeam);
      } else if (mv.style === 'wheel') {
        // Rotating wooden storm gear-wheel (The Storm!)
        const hub = new THREE.Mesh(sharedPlateauGeo, woodMat);
        hub.scale.set(mv.half[0], mv.half[1] * 0.7, mv.half[2]);
        g.add(hub);
        for (let k = 0; k < 4; k++) {
          const sp = new THREE.Mesh(sharedBoxGeo, woodMat);
          sp.scale.set(mv.half[0] * 2.15, mv.half[1] * 0.55, 0.95);
          sp.rotation.y = (k / 4) * Math.PI;
          g.add(sp);
        }
        const glow = new THREE.Mesh(sharedCrystalGeo, warmLanternMat);
        glow.scale.set(0.85, 0.85, 0.85);
        glow.position.y = mv.half[1] * 0.55;
        g.add(glow);
      } else {
        // Moving stone boulder with embedded glowing mineral crystal spikes (no ring!)
        const rock = new THREE.Mesh(getRockGeo(mv.variant), bm.moverStone[mv.variant % bm.moverStone.length]);
        rock.scale.set(mv.half[0], mv.half[1], mv.half[2]);
        rock.castShadow = true; rock.receiveShadow = true;
        g.add(rock);
        for (const sgn of [-1, 1]) {
          const crys = new THREE.Mesh(sharedCrystalGeo, bm.moverGlow);
          crys.scale.set(mv.half[0] * 0.28, mv.half[1] * 0.62, mv.half[2] * 0.28);
          crys.position.set(sgn * mv.half[0] * 0.72, mv.half[1] * 0.25, 0);
          crys.rotation.z = -sgn * 0.6;
          g.add(crys);
        }
      }

      this.group.add(g);
      mv.mesh = g;

      // Subtle motion path dots
      const dots = mv.motion.type.startsWith('orbit') ? 6 : 4;
      for (let d = 0; d < dots; d++) {
        const u = mv.motion.type.startsWith('orbit')
          ? (d / dots) * Math.PI * 2
          : -Math.PI / 2 + (d / (dots - 1)) * Math.PI;
        const fakeT = (u - mv.motion.phase) / (mv.motion.freq || 1);
        evalMotion(mv, fakeT, tmpP);
        const dot = new THREE.Mesh(sharedDotGeo, bm.railDot);
        dot.position.copy(tmpP);
        this.group.add(dot);
      }

      evalMotion(mv, worldTime, mv.pos);
      mv.prevPos.copy(mv.pos);
      mv.mesh.position.copy(mv.pos);
      if (mv.style === 'clock' || mv.style === 'hazardPendulum') mv.mesh.rotation.z = mv.angle || 0;
    }

    // 3b. Challenge Checkpoint Beacons & Grand Summit Trophy!
    for (const cp of this.checkpoints) {
      const built = buildCheckpointMesh(cp, cp.isFinish);
      cp.beaconMat = built.beaconMat;
      cp.ringMat = built.ringMat;
      this.ownedMats.push(built.beaconMat, built.ringMat);
      this.group.add(built.group);
      this.spinners.push({ mesh: built.spinner, baseY: built.baseY });
    }

    // 3c. Hide & Seek Interactive Main Island Lobby Props (Purple Crystal + Timer +/- Stations + Barrier!)
    if (this.hnsLobby) {
      this.hnsUI = buildHideSeekLobbyProps(this, this.hnsLobby);
      if (this.hnsUI.ownedTex) this.ownedTex.push(...this.hnsUI.ownedTex);
    }

    // 4. Standalone decorative props (trees)
    for (const pr of this.props) {
      if (pr.type === 'tree') {
        const m = buildBiomeTree(this.biome, bm, pr.scale, pr.seed);
        m.position.set(pr.x, pr.y, pr.z);
        this.group.add(m);
      }
    }

    // 5. Distant scenic biome landmarks flanking far outside the corridor
    for (const sc of this.scenic) {
      this.group.add(buildScenicLandmark(sc, this.biome, bm));
    }

    this.buildGroundCover();

    return this.group;
  }

  // All grass, flowers and pebbles in a chunk draw as three instanced batches
  buildGroundCover() {
    const kinds = { tuft: [], flower: [], rock: [] };
    for (const g of this.group.children) {
      for (const d of g.userData.deco || []) kinds[d.t].push([d, g.position]);
      delete g.userData.deco;
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    for (const [t, list] of Object.entries(kinds)) {
      if (!list.length) continue;
      const geo = t === 'tuft' ? getTuftGeo() : t === 'flower' ? getFlowerGeo() : getRockGeo(1);
      const mesh = new THREE.InstancedMesh(geo, t === 'rock' ? decoRockMat : decoGrassMat, list.length);
      list.forEach(([d, o], i) => {
        m.compose(p.set(o.x + d.x, o.y + d.y, o.z + d.z), q.setFromAxisAngle(up, d.r), s.setScalar(d.s));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, col.set(d.c));
      });
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }

  dispose() {
    this.group.traverse(o => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !SHARED_GEOS.has(o.geometry) && !isSharedTerrainGeo(o.geometry)) {
        o.geometry.dispose();
      }
    });
    for (const m of this.ownedMats) m.dispose();
    for (const t of this.ownedTex) t.dispose();
    this.group.removeFromParent();
  }
}

// =========================================================================
// 10km+ Deterministic Streaming World (7 Zones, Rock-Focused Holds!)
// =========================================================================
export class World {
  constructor(scene) {
    this.scene = scene;
    this.gameMode = 'endless'; // 'endless' | 'tag' | 'challenge'
    this.seed = 424242;
    this.time = 0;

    this.plans = [];          // lightweight deterministic chunk blueprints (pre-planned 12km+!)
    this.active = new Map();  // planIndex -> materialized Chunk
    this.checkpoints = [];    // Challenge mode checkpoint records
    this.planRnd = mulberry32(this.seed);
    this.planZ = 0;
    this.planX = 0;
    this.planY = 0;
    this.lastPlanType = '';
    this.bestDist = 0;
    this.hasTemplePortalPlan = false;
    this.secretPortal = null;
    this.templePortalExit = null;

    // Persistent Secret Rocket hidden under the Start Island!
    const rm = buildSecretRocketMesh();
    this.scene.add(rm.group);
    this.rocket = {
      state: 'docked', // 'docked' | 'countdown' | 'flying' | 'exploded'
      pos: ROCKET_DOCK_POS.clone(),
      prevPos: ROCKET_DOCK_POS.clone(),
      vel: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      invQuat: new THREE.Quaternion(),
      speed: 0,
      flightT: 0,
      countdownT: 0,
      lastCountNum: 0,
      respawnT: 0,
      handsHeld: 0,
      warnTimer: 0,
      mesh: rm.group,
      hullMat: rm.hullMat,
      flameOuter: rm.flameOuter,
      flameInner: rm.flameInner,
    };
    this.resetRocket();

    this.resetCourse(this.seed);
  }

  resetRocket() {
    const r = this.rocket;
    if (!r) return;
    r.state = 'docked';
    r.pos.copy(ROCKET_DOCK_POS);
    r.prevPos.copy(ROCKET_DOCK_POS);
    r.vel.set(0, 0, 0);
    r.speed = 0;
    r.flightT = 0;
    r.countdownT = 0;
    r.lastCountNum = 0;
    r.respawnT = 0;
    r.handsHeld = 0;
    r.warnTimer = 0;
    r.quat.setFromEuler(new THREE.Euler(-0.07, 0, 0));
    r.invQuat.copy(r.quat).invert();
    r.mesh.visible = true;
    r.mesh.position.copy(r.pos);
    r.mesh.quaternion.copy(r.quat);
    r.hullMat.emissiveIntensity = 0;
    r.flameOuter.scale.set(0.45, 0.45, 0.25);
    r.flameInner.scale.set(0.42, 0.42, 0.22);
  }

  startRocketCountdown(elapsed = 0) {
    const r = this.rocket;
    if (!r || r.state !== 'docked') return false;
    r.state = 'countdown';
    r.countdownT = Math.max(0.05, 3.0 - Math.max(0, elapsed));
    r.lastCountNum = 4;
    r.respawnT = 0;
    r.mesh.visible = true;
    return true;
  }

  launchRocket(force = false) {
    const r = this.rocket;
    if (!r) return false;
    if (!force && r.state !== 'docked' && r.state !== 'countdown') return false;
    r.state = 'flying';
    r.flightT = 0;
    r.countdownT = 0;
    r.lastCountNum = 0;
    r.respawnT = 0;
    r.speed = 26;
    r.pos.copy(ROCKET_DOCK_POS);
    r.prevPos.copy(ROCKET_DOCK_POS);
    r.vel.set(0, 0, r.speed);
    r.warnTimer = 0.05;
    r.mesh.visible = true;
    return true;
  }

  // Stepped inside fixed physics loop for silky-smooth, exact momentum transfer to attached hands!
  stepRocket(dt) {
    const r = this.rocket;
    if (!r) return null;
    if (r.state === 'exploded') {
      if (r.respawnT > 0) {
        r.respawnT -= dt;
        if (r.respawnT <= 0) this.resetRocket();
      }
      return null;
    }

    if (r.state === 'docked') {
      r.prevPos.copy(r.pos);
      r.vel.set(0, 0, 0);
      r.pos.set(
        ROCKET_DOCK_POS.x,
        ROCKET_DOCK_POS.y + Math.sin(this.time * 3.4) * 0.08,
        ROCKET_DOCK_POS.z,
      );
      r.quat.setFromEuler(new THREE.Euler(-0.07, 0, 0));
      r.invQuat.copy(r.quat).invert();
      r.mesh.position.copy(r.pos);
      r.mesh.quaternion.copy(r.quat);
      const fl = 0.28 + Math.sin(this.time * 24) * 0.07;
      r.flameOuter.scale.set(0.45, 0.45, fl);
      r.flameInner.scale.set(0.40, 0.40, fl * 0.9);
      r.hullMat.emissiveIntensity = 0;
      return null;
    }

    if (r.state === 'countdown') {
      r.prevPos.copy(r.pos);
      r.vel.set(0, 0, 0);
      r.countdownT -= dt;
      const prog = Math.max(0, Math.min(1, 1 - r.countdownT / 3.0));
      // Deterministic roaring thruster rumble that intensifies smoothly 3 -> 2 -> 1 -> BLAST OFF!
      const shake = 0.05 + prog * 0.14;
      r.pos.set(
        ROCKET_DOCK_POS.x + Math.sin(this.time * 58) * shake,
        ROCKET_DOCK_POS.y + Math.cos(this.time * 67) * shake * 0.85,
        ROCKET_DOCK_POS.z,
      );
      r.quat.setFromEuler(new THREE.Euler(
        -0.07 + Math.sin(this.time * 46) * (0.02 + prog * 0.03),
        0,
        Math.cos(this.time * 41) * (0.03 + prog * 0.045),
      ));
      r.invQuat.copy(r.quat).invert();
      r.mesh.position.copy(r.pos);
      r.mesh.quaternion.copy(r.quat);
      const fl = 0.72 + prog * 0.95 + Math.sin(this.time * 62) * 0.22;
      const fw = 0.78 + prog * 0.42;
      r.flameOuter.scale.set(fw, fw, fl);
      r.flameInner.scale.set(fw * 0.88, fw * 0.88, fl * 0.92);
      r.hullMat.emissiveIntensity = 0.12 + prog * 0.34 + Math.abs(Math.sin(this.time * (14 + prog * 18))) * 0.18;

      if (r.countdownT <= 0) {
        this.launchRocket(true);
        return { type: 'launch', pos: r.pos.clone() };
      }
      const num = Math.ceil(r.countdownT);
      if (num < r.lastCountNum && num >= 1) {
        r.lastCountNum = num;
        return { type: 'countdown', num, pos: r.pos.clone() };
      }
      return null;
    }

    // ---- Flying phase: clears Start Island, climbs high above canyon, swoops into 1,200m & KABOOM! ----
    r.prevPos.copy(r.pos);
    r.flightT += dt;
    r.speed = Math.min(92, r.speed + 54 * dt);

    const lookZ = r.pos.z + 18;
    const baseFloor = this.estimateFloorY(lookZ);
    let targetY;
    if (lookZ < 17) {
      // Drop slightly off the under-island cradle so players from ANY side sweep cleanly beneath y=-11!
      const u = Math.max(0, Math.min(1, (lookZ - 1) / 16));
      targetY = -14.4 - Math.sin(u * Math.PI) * 2.2;
    } else if (lookZ < 82) {
      // Dramatic steep climb above starter boulders into open sky!
      const u = (lookZ - 17) / 65;
      const s = u * u * (3 - 2 * u);
      targetY = -14.4 + s * ((baseFloor + 34) - (-14.4));
    } else if (lookZ < 1125) {
      // Panoramic high-speed cruise cleanly above all Sunlit Canyon boulders!
      targetY = baseFloor + 34 + Math.sin(lookZ * 0.024) * 2.0;
    } else {
      // Swoop smoothly down to Neon Twilight's grab altitude right before 1,200m explosion!
      const u = Math.max(0, Math.min(1, (lookZ - 1125) / (ROCKET_EXPLODE_Z - 1125)));
      const s = u * u * (3 - 2 * u);
      targetY = (baseFloor + 34) + s * ((baseFloor + 21) - (baseFloor + 34));
    }

    // Gentle thrilling sway mid-cruise, centered near launch & 1,200m arrival
    const midEnv = Math.max(0, Math.min(1, (r.pos.z - 60) / 80)) * Math.max(0, Math.min(1, (1150 - r.pos.z) / 80));
    const targetX = Math.sin(r.flightT * 1.45) * 2.6 * midEnv;

    const dx = targetX - r.pos.x;
    const dy = targetY - r.pos.y;
    const dz = 18;
    const dl = Math.hypot(dx, dy, dz) || 1;
    const steerK = 1 - Math.exp(-8.5 * dt);
    r.vel.x += ((dx / dl) * r.speed - r.vel.x) * steerK;
    r.vel.y += ((dy / dl) * r.speed - r.vel.y) * steerK;
    r.vel.z += ((dz / dl) * r.speed - r.vel.z) * steerK;

    r.pos.addScaledVector(r.vel, dt);

    // Orient nosecone cleanly along flight velocity (+ frantic wobble during final warning!)
    const dir = _rkDir.copy(r.vel).normalize();
    r.quat.setFromUnitVectors(_rkFwd, dir);
    const sputtering = r.pos.z >= 1075;
    let ev = null;
    if (sputtering) {
      const panic = Math.max(0, Math.min(1, (r.pos.z - 1075) / (ROCKET_EXPLODE_Z - 1075)));
      _rkRoll.setFromAxisAngle(_rkFwd, Math.sin(this.time * (22 + panic * 24)) * (0.14 + panic * 0.28));
      r.quat.multiply(_rkRoll);
      r.hullMat.emissiveIntensity = 0.28 + Math.abs(Math.sin(this.time * (18 + panic * 28))) * 0.72;
      r.warnTimer -= dt;
      if (r.warnTimer <= 0) {
        r.warnTimer = Math.max(0.11, 0.34 - panic * 0.23);
        ev = { type: 'warn', panic };
      }
    } else {
      r.hullMat.emissiveIntensity = 0.08;
    }

    r.invQuat.copy(r.quat).invert();
    r.mesh.position.copy(r.pos);
    r.mesh.quaternion.copy(r.quat);

    // Roaring flickering thruster flame
    const fLen = 1.65 + Math.sin(this.time * 68) * 0.38 + (sputtering ? Math.sin(this.time * 115) * 0.55 : 0);
    r.flameOuter.scale.set(1.22, 1.22, Math.max(0.7, fLen));
    r.flameInner.scale.set(1.05, 1.05, Math.max(0.6, fLen * 0.92));

    if (r.pos.z >= ROCKET_EXPLODE_Z) {
      const explodePos = r.pos.clone();
      const explodeVel = r.vel.clone();
      r.state = 'exploded';
      r.respawnT = 6.0;
      r.mesh.visible = false;
      r.vel.set(0, 0, 0);
      return { type: 'explode', pos: explodePos, vel: explodeVel };
    }
    return ev;
  }

  spawnPoint(checkpointIdx = 0) {
    if (this.gameMode === 'tag') {
      const a = Math.random() * Math.PI * 2;
      const rad = 1.5 + Math.random() * 4.2;
      return new THREE.Vector3(Math.cos(a) * rad, 1.8, Math.sin(a) * rad);
    }
    if (this.gameMode === 'hideseek') {
      // Spawn on the open south side of the extra-large Main Island facing the Purple Crystal & +/- Timer Stations!
      const rx = (Math.random() - 0.5) * 9.0;
      const rz = -5.5 + (Math.random() - 0.5) * 4.5;
      return new THREE.Vector3(rx, 1.8, rz);
    }
    if (this.gameMode === 'hideseek') {
      const C = new Chunk(-400, BIOMES[6]); // Pitch-Black Void Theme!
      C.zEnd = 400;
      populateHideSeekArena(C, mulberry32(this.seed ^ 0x7E7E7));
      C.build(this.time);
      this.scene.add(C.group);
      this.active.set(0, C);
      this.plans.push({ idx: 0, zStart: -400, zEnd: 400, startX: 0, startY: 0, endX: 0, endY: 0, biome: BIOMES[6], type: 'hideseek' });
      if (this.rocket) { this.rocket.state = 'exploded'; this.rocket.respawnT = 0; this.rocket.mesh.visible = false; }
      return;
    }

    if (this.gameMode === 'challenge') {
      const idx = Math.max(0, Math.min(CHALLENGE_STAGES.length - 1, checkpointIdx || 0));
      const p = CHALLENGE_STAGES[idx].pos;
      return new THREE.Vector3(p[0], p[1] + 1.75, p[2] - 0.6);
    }
    return new THREE.Vector3((Math.random() - 0.5) * 4, 1.8, -1 + (Math.random() - 0.5) * 2);
  }

  setBestMarker(distMeters) {
    this.bestDist = Math.max(0, Math.floor(distMeters || 0));
  }

  activateCheckpoint(idx) {
    for (const cp of this.checkpoints) {
      if (cp.idx <= idx && !cp.activated) {
        cp.activated = true;
        if (!cp.isFinish && cp.beaconMat) {
          cp.beaconMat.color.set('#52ff9a');
          cp.beaconMat.emissive.set('#18e674');
        }
        if (!cp.isFinish && cp.ringMat) {
          cp.ringMat.color.set('#52ff9a');
        }
      }
    }
  }

  updateHnsDisplay({ hideTime = 30, gameTime = 180, readyCount = 0, totalCount = 1, phase = 'lobby', remSec = 0, barrierVisible = true } = {}) {
    const ch = this.active.get(0);
    if (!ch || !ch.hnsUI) return;
    const ui = ch.hnsUI;
    const fmt = s => {
      const ss = Math.max(0, Math.ceil(s));
      const m = Math.floor(ss / 60), r = ss % 60;
      return m > 0 ? `${m}:${String(r).padStart(2, '0')}` : `${r}s`;
    };
    drawHnsSign(ui.hideSign, 'HIDE TIME', fmt(hideTime), '#c084fc', phase === 'lobby' ? 'Slap − or +' : 'Locked in match');
    drawHnsSign(ui.gameSign, 'GAME TIME', fmt(gameTime), '#38bdf8', phase === 'lobby' ? 'Slap − or +' : 'Locked in match');
    if (phase === 'lobby') {
      const val = totalCount >= 2 ? `READY ${readyCount}/${totalCount}` : (readyCount > 0 ? 'STARTING...' : 'HOLD TO START');
      const sub = totalCount >= 2 ? 'Everyone put a hand on crystal!' : 'Solo explore or invite friends!';
      drawHnsSign(ui.crystalSign, 'PURPLE CRYSTAL', val, readyCount > 0 ? '#f0abfc' : '#c084fc', sub);
      ui.crysMat.emissiveIntensity = 0.95 + (totalCount > 0 ? (readyCount / totalCount) * 1.15 : 0);
    } else if (phase === 'hiding') {
      drawHnsSign(ui.crystalSign, 'HIDING PHASE', fmt(remSec), '#a78bfa', 'Run & hide in the dark!');
      ui.crysMat.emissiveIntensity = 1.3;
    } else if (phase === 'seeking') {
      drawHnsSign(ui.crystalSign, 'SEEKING!', fmt(remSec), '#ff6b9d', 'Stay hidden in the Void!');
      ui.crysMat.emissiveIntensity = 1.5;
    } else {
      drawHnsSign(ui.crystalSign, 'MATCH OVER', 'RESETTING...', '#ffd93d', 'Next seeker up soon!');
      ui.crysMat.emissiveIntensity = 1.1;
    }
    if (ui.barrierGroup) ui.barrierGroup.visible = !!barrierVisible;
  }

  setMode(gameMode, seed) {
    this.gameMode = (gameMode === 'tag' || gameMode === 'challenge' || gameMode === 'hideseek') ? gameMode : 'endless';
    this.resetCourse(seed || this.seed);
  }

  resetCourse(seed) {
    for (const ch of this.active.values()) ch.dispose();
    this.active.clear();
    this.plans = [];
    this.checkpoints = [];
    nextBodyId = 1;
    nextHoldId = 1;
    this.seed = seed || 424242;
    this.planRnd = mulberry32(this.seed);
    this.lastPlanType = '';

    if (this.gameMode === 'tag') {
      const C = new Chunk(-400, BIOMES[0]);
      C.zEnd = 400;
      populateTagArena(C, mulberry32(this.seed ^ 0x5A5A5));
      C.build(this.time);
      this.scene.add(C.group);
      this.active.set(0, C);
      this.plans.push({ idx: 0, zStart: -400, zEnd: 400, startX: 0, startY: 0, endX: 0, endY: 0, biome: BIOMES[0], type: 'tag' });
      if (this.rocket) { this.rocket.state = 'exploded'; this.rocket.respawnT = 0; this.rocket.mesh.visible = false; }
      return;
    }

    if (this.gameMode === 'hideseek') {
      const C = new Chunk(-400, BIOMES[6]); // Pitch-Black Void Theme!
      C.zEnd = 400;
      populateHideSeekArena(C, mulberry32(this.seed ^ 0x7E7E7));
      C.build(this.time);
      this.scene.add(C.group);
      this.active.set(0, C);
      this.plans.push({ idx: 0, zStart: -400, zEnd: 400, startX: 0, startY: 0, endX: 0, endY: 0, biome: BIOMES[6], type: 'hideseek' });
      if (this.rocket) { this.rocket.state = 'exploded'; this.rocket.respawnT = 0; this.rocket.mesh.visible = false; }
      return;
    }

    if (this.gameMode === 'challenge') {
      const C = new Chunk(-30, BIOMES[0]);
      C.zEnd = 1140;
      populateChallengeCourse(C);
      C.build(this.time);
      this.scene.add(C.group);
      this.active.set(0, C);
      this.checkpoints = C.checkpoints;
      this.activateCheckpoint(0);
      this.plans.push({ idx: 0, zStart: -30, zEnd: 1140, startX: 0, startY: 0, endX: 0, endY: 30, biome: BIOMES[0], type: 'challenge' });
      if (this.rocket) { this.rocket.state = 'exploded'; this.rocket.respawnT = 0; this.rocket.mesh.visible = false; }
      return;
    }

    // Plan 0: Start Island + starter rock corridor (0m..88m)
    this.hasTemplePortalPlan = false;
    this.templePortalExit = null;
    this.secretPortal = { x: 66.7, y: 18.3, z: 43.3, halfW: 3.6, halfH: 3.1, halfD: 2.3 };
    this.plans.push({
      idx: 0, zStart: -14, zEnd: 88, startX: 0, startY: 0, endX: 0, endY: 0,
      seed: this.seed ^ 0x13579, biome: BIOMES[0], type: 'start',
    });
    this.planZ = 88;
    this.planX = 0;
    this.planY = 0;

    // Immediately pre-plan at least 12km (12,000m!) of deterministic terrain!
    this.planAheadTo(PREPLAN_DISTANCE);
    this.ensureAhead(0, 0);
    this.resetRocket();
  }

  // Deterministic lightweight blueprint generation (extends smoothly past 12km forever in The Void!)
  planAheadTo(targetZ) {
    const rnd = this.planRnd;
    const R = (a, b) => a + rnd() * (b - a);
    const pick = arr => arr[Math.floor(rnd() * arr.length)];

    while (this.planZ < targetZ) {
      const idx = this.plans.length;
      const zStart = this.planZ;
      const biome = getBiomeForZ(zStart);
      const startX = this.planX;
      const startY = this.planY;

      // Primarily rock-formation setpieces with biome-flavored moving holds & occasional sanctuary islands!
      const types = ['rock_canopy', 'crag_slalom', 'moving_stones', 'mixed_rocks', 'cliff_climb', 'rock_archipelago'];
      let type;
      if (idx > 0 && idx % 5 === 4) {
        type = 'sanctuary_bridge';
      } else {
        do { type = pick(types); } while (type === this.lastPlanType);
      }
      this.lastPlanType = type;

      // Compute deterministic chunk span, endX, endY using the same seed we store in the plan
      const chunkSeed = (this.seed + Math.imul(idx, 2654435761)) >>> 0;
      const crnd = mulberry32(chunkSeed);
      const cR = (a, b) => a + crnd() * (b - a);
      let z = zStart, x = startX, y = startY;
      const count = type === 'sanctuary_bridge' ? 3 : (5 + Math.floor(crnd() * 3));
      const climbDir = y < 14 ? 1 : (y > 38 ? -1 : (crnd() < 0.5 ? 1 : -1));

      for (let i = 0; i < count; i++) {
        z += sampleHoldGap(z, crnd);
        x = Math.max(-11, Math.min(11, x + cR(-6.5, 6.5)));
        if (type === 'cliff_climb') y = Math.max(-10, Math.min(44, y + climbDir * cR(1.5, 3.2)));
      }
      if (type === 'sanctuary_bridge') z += 26;
      const zEnd = z + 6;

      let templeGate = null;
      if (biome.id === 'temples' && !this.hasTemplePortalPlan) {
        this.hasTemplePortalPlan = true;
        templeGate = {
          x: Math.max(-6, Math.min(6, startX * 0.45)),
          y: startY,
          z: zStart + 8,
        };
        this.templePortalExit = templeGate;
      }

      this.plans.push({ idx, zStart, zEnd, startX, startY, endX: x, endY: y, seed: chunkSeed, biome, type, templeGate });
      this.planZ = zEnd;
      this.planX = x;
      this.planY = y;
      // Consume one random value from outer generator for variety
      R(0, 1);
    }
  }

  // Materialize a single deterministic chunk from its blueprint
  materializePlan(plan) {
    if (plan.idx === 0) return this.buildStartChunk();

    const biome = plan.biome;
    const C = new Chunk(plan.zStart, biome);
    C.baseY = plan.startY;
    const rnd = mulberry32(plan.seed);
    const R = (a, b) => a + rnd() * (b - a);
    const pick = arr => arr[Math.floor(rnd() * arr.length)];
    const clampLane = v => Math.max(-11.5, Math.min(11.5, v));
    const capStyle = () => (biome.id === 'void' ? (rnd() < 0.35 ? 'main' : 'none') : (rnd() < 0.58 ? 'main' : 'alt'));
    const moverStyle = () => {
      if (biome.id === 'temples' && rnd() < 0.65) return 'lantern';
      if (biome.id === 'city' && rnd() < 0.65) return 'clock';
      if (biome.id === 'storm' && rnd() < 0.6) return 'wheel';
      return 'rock';
    };

    let z = plan.zStart;
    let x = plan.startX;
    let y = plan.startY;
    const type = plan.type;
    const count = type === 'sanctuary_bridge' ? 3 : (5 + Math.floor(rnd() * 3));
    const climbDir = y < 14 ? 1 : (y > 38 ? -1 : (rnd() < 0.5 ? 1 : -1));
    const speedBoost = biome.id === 'twilight' ? 1.3 : (biome.id === 'temples' ? 0.72 : 1.0);

    if (type === 'rock_canopy') {
      // Pure sculptural floating boulders & terraced cliff crags!
      for (let i = 0; i < count; i++) {
        z += sampleHoldGap(z, rnd);
        x = clampLane(x + R(-6.5, 6.5));
        const by = y + R(10, 17);
        const rx = R(3.3, 5.1), ry = R(2.7, 4.1), rz = R(3.3, 5.1);
        C.boulder(x, by, z, rx, ry, rz, Math.floor(rnd() * 6), capStyle(), rnd() < 0.68, rnd() < 0.45, rnd() < 0.25);
        // Occasional organic close cluster rock (zero minimum spacing!)
        if (rnd() < 0.42) {
          const sx = clampLane(x + (rnd() < 0.5 ? -1 : 1) * R(5.5, 9.5));
          const sy = rnd() < 0.4 ? y + R(1, 6) : y + R(11, 17.5);
          C.boulder(sx, sy, z + R(-3.5, 3.5), R(2.6, 3.8), R(2.2, 3.2), R(2.6, 3.8), Math.floor(rnd() * 6), capStyle(), rnd() < 0.5, false, rnd() < 0.4);
        }
      }
    } else if (type === 'crag_slalom') {
      // Alternating rocky overhangs & faceted stone crags down the skinny canyon!
      let side = rnd() < 0.5 ? -1 : 1;
      for (let i = 0; i < count; i++) {
        z += sampleHoldGap(z, rnd);
        x = clampLane(x * 0.35 + side * R(5.5, 9.5));
        const by = y + R(11, 16.5);
        C.boulder(x, by, z, R(3.6, 5.0), R(3.5, 5.2), R(3.6, 5.0), Math.floor(rnd() * 6), capStyle(), true, rnd() < 0.5, rnd() < 0.3);
        if (rnd() < 0.35) {
          // Lower stone step rock on opposite side
          C.boulder(-x * 0.6, y + R(2.5, 6.5), z + R(-2, 3), R(3.0, 4.2), R(2.5, 3.5), R(3.0, 4.2), Math.floor(rnd() * 6), capStyle(), false, false, true);
        }
        side = -side;
      }
    } else if (type === 'moving_stones') {
      // Moving / orbiting stone boulders & biome movers (clocks, lanterns, storm wheels!) framed by static boulders
      for (let i = 0; i < count; i++) {
        z += sampleHoldGap(z, rnd);
        const by = y + R(10.5, 16);
        if (i % 2 === 0) {
          const mType = rnd() < 0.55 ? 'slideX' : 'orbitXY';
          const st = moverStyle();
          C.moverBoulder(0, by, z, R(3.4, 4.4), R(2.8, 3.6), R(3.4, 4.4),
            { type: mType, amp: R(5.2, 8.2), amp2: R(2.8, 4.5), freq: R(0.9, 1.35) * speedBoost, phase: i * 1.5 + rnd() },
            Math.floor(rnd() * 6), st);
        } else {
          x = clampLane(x + R(-6, 6));
          C.boulder(x, by, z, R(3.4, 4.8), R(2.8, 3.8), R(3.4, 4.8), Math.floor(rnd() * 6), capStyle(), true, rnd() < 0.45, false);
        }
      }
    } else if (type === 'cliff_climb') {
      // Climbing / descending rock terraces with bobbing stone elevators!
      for (let i = 0; i < count; i++) {
        z += sampleHoldGap(z, rnd);
        y = Math.max(-10, Math.min(44, y + climbDir * R(1.5, 3.2)));
        x = clampLane(x + R(-5.5, 5.5));
        if (i % 3 === 1) {
          C.moverBoulder(x, y + R(10.5, 15.5), z, R(3.5, 4.5), R(2.8, 3.6), R(3.5, 4.5),
            { type: 'bobY', amp: R(3.5, 5.5), freq: R(1.0, 1.4) * speedBoost, phase: i * 1.3 },
            Math.floor(rnd() * 6), moverStyle());
        } else {
          C.boulder(x, y + R(11, 16), z, R(3.6, 5.0), R(2.8, 4.0), R(3.6, 5.0), Math.floor(rnd() * 6), capStyle(), true, rnd() < 0.5, rnd() < 0.3);
        }
      }
    } else if (type === 'sanctuary_bridge') {
      // Biome signature sanctuary: two flat-topped terraced rock islands linked by a bridge + flush working bounce pad!
      // With ry=4.2, flat plateau top sits exactly +2.10 above center -> placing cy = y - 2.10 puts BOTH island decks cleanly at y!
      const bridgeCol = biome.id === 'city' ? biome.capSecondary : (biome.id === 'beyond' ? biome.capPrimary : (biome.id === 'void' ? biome.blocks[0] : '#a66e46'));
      z += sampleHoldGap(z, rnd);
      x = clampLane(x * 0.45);
      // Entry stone island (flat walkable top exactly at y!)
      C.boulder(x, y - 2.10, z + 4, 6.2, 4.2, 6.2, 1, 'main', true, true, false);
      // Biome sky-bridge spanning flush from entry island rim to exit island rim!
      if (biome.id === 'storm' || biome.id === 'temples' || biome.id === 'city' || biome.id === 'canyon') {
        C.addBridge(x, y - 0.28, z + 9.8, z + 19.2, bridgeCol);
      } else {
        // Stepping stones in Neon Twilight / Beyond / Void
        C.boulder(x - 1.5, y - 1.0, z + 13, 2.8, 1.8, 2.8, 2, 'alt', true, false, true);
        C.boulder(x + 1.5, y - 1.0, z + 18, 2.8, 1.8, 2.8, 4, 'main', true, false, false);
      }
      // Overhead grapple rocks & biome mover so fast players can swing straight over!
      C.boulder(x - 4.8, y + 13.5, z + 7, 3.8, 3.0, 3.8, 3, capStyle(), true, true, false);
      C.moverBoulder(x + 2.5, y + 14.0, z + 18, 3.6, 2.9, 3.6,
        { type: 'slideX', amp: 6.0, freq: 1.1 * speedBoost, phase: 0.4 }, 5, moverStyle());
      // Exit stone island (flat top at y, unobstructed center for the bounce pad!)
      C.boulder(x, y - 2.10, z + 25, 6.2, 4.2, 6.2, 4, 'alt', true, false, false);
      if (biome.id !== 'void') {
        // Smooth little walk-on ramp + flush pink bounce pad seated right on the flat y deck!
        C.ramp(x, y, y + 0.44, z + 21.8, z + 23.6, 5.2, '#ffcf5c');
        C.box(x, y + 0.22, z + 25.8, 5.2, 0.44, 4.4, '#ff599e', 'bouncy');
      }
      z += 28;
    } else if (type === 'rock_archipelago') {
      // Multi-height stone holds: high overhangs + mid-level boulders + occasional theme block in early stages!
      const allowAccentBox = biome.id === 'canyon' || biome.id === 'twilight' || biome.id === 'city';
      for (let i = 0; i < count; i++) {
        z += sampleHoldGap(z, rnd);
        x = clampLane(x + R(-6.5, 6.5));
        const by = y + R(10, 17);
        if (i === 2 && allowAccentBox && rnd() < 0.60) {
          // Occasional biome-themed accent block (canyon block, neon block, architectural block)
          C.box(x, by, z, R(4.6, 6.6), R(2.6, 3.6), R(4.6, 6.6), pick(biome.blocks));
        } else {
          C.boulder(x, by, z, R(3.5, 5.2), R(2.8, 4.2), R(3.5, 5.2), Math.floor(rnd() * 6), capStyle(), rnd() < 0.7, rnd() < 0.45, rnd() < 0.3);
        }
        if (rnd() < 0.35) {
          C.boulder(clampLane(-x * 0.7), y + R(2, 7), z + R(-2, 3), R(3.0, 4.2), R(2.4, 3.4), R(3.0, 4.2), Math.floor(rnd() * 6), capStyle(), false, false, true);
        }
      }
    } else {
      // mixed_rocks: mostly sculpted rocks with occasional biome mover or themed accent!
      const allowAccentBox = biome.id === 'canyon' || biome.id === 'twilight' || biome.id === 'city';
      for (let i = 0; i < count; i++) {
        z += sampleHoldGap(z, rnd);
        x = clampLane(x + R(-6.5, 6.5));
        const by = y + R(10.5, 16.5);
        const r = rnd();
        if (r < 0.75 || (!allowAccentBox && r >= 0.90)) {
          C.boulder(x, by, z, R(3.5, 5.0), R(2.8, 4.0), R(3.5, 5.0), Math.floor(rnd() * 6), capStyle(), rnd() < 0.72, rnd() < 0.45, rnd() < 0.25);
        } else if (r < 0.90) {
          const mType = rnd() < 0.55 ? 'slideX' : 'bobY';
          C.moverBoulder(mType === 'slideX' ? 0 : x, by, z, R(3.4, 4.4), R(2.8, 3.6), R(3.4, 4.4),
            { type: mType, amp: mType === 'slideX' ? R(5.5, 8.5) : R(3.5, 5.5), freq: R(0.95, 1.4) * speedBoost, phase: i },
            Math.floor(rnd() * 6), moverStyle());
        } else {
          C.box(x, by, z, R(4.8, 6.8), R(2.6, 3.6), R(4.8, 6.8), pick(biome.blocks));
        }
      }
    }

    // Grabbable outer scenic islands: halved & strictly alternating sides so they frame the lane
    // and offer occasional wild-swing saves without allowing outer island-hopping!
    const midZ = (plan.zStart + plan.zEnd) * 0.5;
    const side = (plan.idx % 2 === 0) ? 1 : -1;
    const sx = side * R(60, 108);
    const sy = plan.startY + R(-6, 22);
    const sz = midZ + R(-18, 18);
    const sr = R(10.5, 17.5);
    C.addScenic(sx, sy, sz, sr, sr * R(0.75, 1.15), sr * R(0.8, 1.15), Math.floor(rnd() * 6), rnd() < 0.45, rnd() < 0.78, rnd() < 0.42);

    C.zEnd = plan.zEnd;
    C.build(this.time);

    // Grand Torii Temple Gate receiving portal at the entrance of V · The Temples!
    if (plan.templeGate) {
      const bm = getBiomeMats(biome);
      const { x: gx, y: gy, z: gz } = plan.templeGate;
      // Flat walkable sandstone sanctuary deck (ry=4.2 -> flat top at gy!) + welcoming catch rock ahead!
      C.boulder(gx, gy - 2.10, gz, 7.6, 4.2, 7.6, 0, 'alt', true, false, false);
      C.boulder(gx, gy + 13.5, gz + 22, 4.2, 3.3, 4.2, 2, 'main', true, true, false);
      const deckGrp = new THREE.Group();
      deckGrp.position.set(gx, gy - 2.10, gz);
      buildTerracedRockMass(deckGrp, 7.6, 4.2, 7.6, 0, biome, bm, bm.rocks[0], 'alt', false, false, false);
      C.group.add(deckGrp);
      const catchGrp = new THREE.Group();
      catchGrp.position.set(gx, gy + 13.5, gz + 22);
      buildTerracedRockMass(catchGrp, 4.2, 3.3, 4.2, 2, biome, bm, bm.rocks[2 % bm.rocks.length], 'main', true, false, false);
      C.group.add(catchGrp);

      // Grand crimson-and-gold Torii Temple Gate (secret exit portal is completely invisible!)
      const torii = buildBiomeArch(biome, 8.6, 6.5, 1.32, bm.cap2, bm.foliage1);
      torii.position.set(gx, gy - 0.1, gz - 1.5);
      C.group.add(torii);
    }

    return C;
  }

  getTemplePortalExit() {
    if (this.gameMode !== 'endless') return null;
    if (!this.templePortalExit) this.planAheadTo(6500);
    const dest = this.templePortalExit;
    if (!dest) return null;
    this.ensureAhead(dest.z, dest.z);
    return {
      x: dest.x,
      y: dest.y,
      z: dest.z,
      spawnPos: new THREE.Vector3(dest.x, dest.y + 1.6, dest.z + 2.6),
    };
  }

  buildStartChunk() {
    const biome = BIOMES[0];
    const C = new Chunk(-14, biome);
    C.baseY = 0;

    // Stylized Sunlit Canyon Start Island (turquoise deck, sunny-gold trim, coral cliff base!)
    C.box(0, -0.7, 1, 20, 1.4, 24, '#56d8cb');
    C.box(0, -2.5, 1, 18.6, 2.4, 22.6, '#ffcf63');
    C.box(0, -5.6, 1, 14, 4.0, 18, '#f58b7e');
    C.box(0, -9.2, 1, 9, 3.6, 12, '#e67872');
    // Secret launch cradle clamps bolted underneath the Start Island belly (y=-11 -> -13.2)!
    const clampMat = new THREE.MeshStandardMaterial({ color: '#3b3d52', roughness: 0.55, metalness: 0.35 });
    const hazardMat = new THREE.MeshStandardMaterial({ color: '#ffd43b', emissive: '#a66d00', emissiveIntensity: 0.2, roughness: 0.45 });
    C.ownedMats.push(clampMat, hazardMat);
    for (const sx of [-1.25, 1.25]) {
      for (const sz of [-0.6, 2.6]) {
        const strut = new THREE.Mesh(sharedBoxGeo, clampMat);
        strut.scale.set(0.32, 2.35, 0.32);
        strut.position.set(sx, -12.15, sz);
        C.group.add(strut);
      }
    }
    const bar = new THREE.Mesh(sharedBoxGeo, hazardMat);
    bar.scale.set(2.9, 0.32, 3.6);
    bar.position.set(0, -11.15, 1.0);
    C.group.add(bar);
    // Foreground toy block accents at far sides of start deck
    C.box(7.8, 0.7, 6.2, 2.2, 1.4, 2.2, '#ffd353');
    C.box(6.4, 0.7, 8.2, 2.0, 1.4, 2.0, '#ff6d8d');
    C.box(-7.6, 0.7, 7.0, 2.2, 1.4, 2.2, '#ff8966');
    C.boulder(-11.4, -2.2, 3, 4.0, 3.4, 4.8, 0, 'main', true, true, false);
    C.boulder(11.6, -2.0, -2, 4.0, 3.4, 4.6, 2, 'alt', true, true, false);
    C.addTree(8.2, 0.0, -7.2, 1.1, 3);
    C.addTree(-8.4, 0.0, -6.5, 1.0, 7);

    // Checkerboard launch line cleanly ahead of the walk-up ramp
    const lineMat = new THREE.MeshBasicMaterial({ map: getCheckerTexture() });
    C.ownedMats.push(lineMat);
    const startLine = new THREE.Mesh(new THREE.PlaneGeometry(18, 1.8), lineMat);
    startLine.rotation.x = -Math.PI / 2;
    startLine.position.set(0, 0.04, 5.1);
    C.group.add(startLine);

    // Smooth little walk-up ramp leading seamlessly straight onto the top of the first bounce pad!
    C.ramp(0, 0.0, 0.70, 6.0, 9.4, 5.5, '#ffcf5c');

    // Pink bouncy launch pad
    C.box(0, 0.35, 11.2, 5.5, 0.7, 3.6, '#ff599e', 'bouncy');

    // Starter rock formations (NO rings, stone-ish holds front & center!)
    C.boulder(-5.2, 12.6, 24, 4.0, 3.3, 3.8, 1, 'main', true, true, false);
    C.boulder(5.4, 13.5, 35, 4.2, 3.4, 4.0, 2, 'alt', true, true, false);
    C.boulder(-5.4, 3.0, 36, 3.8, 2.6, 3.8, 4, 'main', false, false, true);
    C.moverBoulder(0, 13.0, 49, 3.9, 3.1, 3.9, { type: 'slideX', amp: 6.8, freq: 1.12, phase: 0 }, 3, 'rock');
    C.boulder(-8.0, 12.2, 62, 4.3, 4.2, 4.2, 5, 'alt', true, false, false);
    C.boulder(7.8, 13.4, 73, 4.4, 3.8, 4.2, 0, 'main', true, true, false);
    C.moverBoulder(0, 14.0, 83, 3.8, 3.0, 3.8, { type: 'orbitXY', amp: 5.5, amp2: 3.0, freq: 1.05, phase: 0.4 }, 4, 'rock');

    // Grabbable outer sunset canyon island (very first LEFT-side out-island — invisible Secret Temple Portal inside archway!)
    C.addScenic(68, 10, 42, 13, 11, 13, 1, false, false, true);
    C.addTree(74.8, 15.4, 38.2, 1.32, 5);

    C.zEnd = 88;
    C.build(this.time);
    return C;
  }

  // Dynamically stream active Three.js chunks around active player Z range (silky 60fps across 10km+!)
  ensureAhead(maxZ, minZ = maxZ) {
    if (this.gameMode !== 'endless') return;
    if (maxZ + 600 > this.planZ) {
      this.planAheadTo(maxZ + 2000);
    }
    const winMin = Math.min(minZ, maxZ) - 110;
    const winMax = Math.max(minZ, maxZ) + 460;

    // 1. Dispose chunks that left the active streaming window
    for (const [idx, ch] of this.active) {
      if (ch.zEnd < winMin || ch.zStart > winMax) {
        ch.dispose();
        this.active.delete(idx);
      }
    }

    // 2. Materialize any planned chunks overlapping the streaming window
    for (let i = 0; i < this.plans.length; i++) {
      const pl = this.plans[i];
      if (pl.zEnd < winMin) continue;
      if (pl.zStart > winMax) break;
      if (!this.active.has(pl.idx)) {
        const ch = this.materializePlan(pl);
        this.scene.add(ch.group);
        this.active.set(pl.idx, ch);
      }
    }
  }

  estimateFloorY(z) {
    // Binary search over lightweight plans array (O(log N) across 10km+!)
    let lo = 0, hi = this.plans.length - 1, ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.plans[mid].zStart <= z) { ans = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    const pl = this.plans[ans];
    if (!pl) return 0;
    const u = Math.max(0, Math.min(1, (z - pl.zStart) / Math.max(1, pl.zEnd - pl.zStart)));
    return pl.startY + (pl.endY - pl.startY) * u;
  }

  getVoidY(z) {
    if (this.gameMode === 'tag') return TAG_VOID_Y;
    if (this.gameMode === 'hideseek') return HNS_VOID_Y;
    if (this.gameMode === 'challenge') return getChallengeVoidY(z);
    return this.estimateFloorY(z) - 72;
  }

  getBodyPoint(bodyId, localOffset, out) {
    if (bodyId === ROCKET_BODY_ID) {
      if (!this.rocket || this.rocket.state === 'exploded') return null;
      return out.copy(localOffset).applyQuaternion(this.rocket.quat).add(this.rocket.pos);
    }
    for (const ch of this.active.values()) {
      for (const mv of ch.movers) {
        if (mv.id === bodyId) {
          if (mv.angle) {
            const c = Math.cos(mv.angle), s = Math.sin(mv.angle);
            const rx = localOffset.x * c - localOffset.y * s;
            const ry = localOffset.x * s + localOffset.y * c;
            return out.set(mv.pos.x + rx, mv.pos.y + ry, mv.pos.z + localOffset.z);
          }
          return out.copy(mv.pos).add(localOffset);
        }
      }
    }
    return null;
  }

  getBodyVel(bodyId, out) {
    if (bodyId === ROCKET_BODY_ID) {
      if (!this.rocket || this.rocket.state === 'exploded') return null;
      return out.copy(this.rocket.vel);
    }
    for (const ch of this.active.values()) {
      for (const mv of ch.movers) {
        if (mv.id === bodyId) return out.copy(mv.vel);
      }
    }
    return null;
  }

  update(dt) {
    this.time += dt;
    const invDt = dt > 1e-5 ? 1 / dt : 0;
    for (const ch of this.active.values()) {
      for (const pt of ch.portals) {
        pt.mat.uniforms.uTime.value = this.time;
        pt.embers.rotation.z += dt * 1.15;
      }
      for (const sp of ch.spinners) {
        sp.mesh.rotation.y += dt * 3.2;
        sp.mesh.position.y = sp.baseY + Math.sin(this.time * 4.2) * 0.22;
      }
      for (const mv of ch.movers) {
        mv.prevPos.copy(mv.pos);
        evalMotion(mv, this.time, mv.pos);
        mv.vel.copy(mv.pos).sub(mv.prevPos).multiplyScalar(invDt);
        if (mv.mesh) {
          mv.mesh.position.copy(mv.pos);
          if (mv.style === 'wheel') mv.mesh.rotation.y += dt * 1.4;
          else if (mv.style === 'clock' || mv.style === 'hazardPendulum') mv.mesh.rotation.z = mv.angle || 0;
          else if (mv.style === 'hazardOrb') { mv.mesh.rotation.x += dt * 2.6; mv.mesh.rotation.y += dt * 3.1; }
        }
      }
    }
  }

  // ---------- Spatial-culled Raycast across active chunks ----------
  raycast(o, d, maxT) {
    let best = maxT;
    let res = null;
    const ox = o.x, oy = o.y, oz = o.z;
    const dx = d.x, dy = d.y, dz = d.z;
    const zMin = Math.min(oz, oz + dz * maxT) - 45;
    const zMax = Math.max(oz, oz + dz * maxT) + 45;

    const testAABB = (minX, minY, minZ, maxX, maxY, maxZ, meta) => {
      let tmin = 0, tmax = best, axis = -1, sign = 0;
      const O = [ox, oy, oz], D = [dx, dy, dz];
      const mn = [minX, minY, minZ], mx = [maxX, maxY, maxZ];
      for (let k = 0; k < 3; k++) {
        if (Math.abs(D[k]) < 1e-9) {
          if (O[k] < mn[k] || O[k] > mx[k]) return;
        } else {
          const inv = 1 / D[k];
          let t1 = (mn[k] - O[k]) * inv, t2 = (mx[k] - O[k]) * inv, s = -1;
          if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
          if (t1 > tmin) { tmin = t1; axis = k; sign = s; }
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) return;
        }
      }
      if (axis < 0 || tmin >= best) return;
      best = tmin;
      const normal = new THREE.Vector3(); normal.setComponent(axis, sign);
      const point = new THREE.Vector3(ox + dx * best, oy + dy * best, oz + dz * best);
      res = { t: best, point, normal, ...meta };
    };

    const testEllipsoid = (cx, cy, cz, rx, ry, rz, meta, maxY = Infinity) => {
      const lx = (ox - cx) / rx, ly = (oy - cy) / ry, lz = (oz - cz) / rz;
      const vx = dx / rx, vy = dy / ry, vz = dz / rz;
      const a = vx * vx + vy * vy + vz * vz;
      const b = lx * vx + ly * vy + lz * vz;
      const c = lx * lx + ly * ly + lz * lz - 1;
      const disc = b * b - a * c;
      if (disc < 0) return;
      const t = (-b - Math.sqrt(disc)) / a;
      if (t <= 0.01 || t >= best || oy + dy * t > maxY) return;
      best = t;
      const px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t;
      const normal = new THREE.Vector3((px - cx) / (rx * rx), (py - cy) / (ry * ry), (pz - cz) / (rz * rz)).normalize();
      res = { t: best, point: new THREE.Vector3(px, py, pz), normal, ...meta };
    };

    // Exact ray vs Y-aligned elliptic cylinder (matches flat terraced island plateaus & storm wheels!)
    const testCylinderY = (cx, cz, yMin, yMax, rx, rz, meta) => {
      let tY0 = -Infinity, tY1 = Infinity, ySign = 1;
      if (Math.abs(dy) < 1e-9) {
        if (oy < yMin || oy > yMax) return;
      } else {
        let a = (yMin - oy) / dy, b = (yMax - oy) / dy, s = -1;
        if (a > b) { const tmp = a; a = b; b = tmp; s = 1; }
        tY0 = a; tY1 = b; ySign = s;
      }
      const lx = (ox - cx) / rx, lz = (oz - cz) / rz;
      const vx = dx / rx, vz = dz / rz;
      const qa = vx * vx + vz * vz;
      const qb = lx * vx + lz * vz;
      const qc = lx * lx + lz * lz - 1;
      let tXZ0 = -Infinity, tXZ1 = Infinity;
      if (qa < 1e-10) {
        if (qc > 0) return;
      } else {
        const disc = qb * qb - qa * qc;
        if (disc < 0) return;
        const sq = Math.sqrt(disc);
        tXZ0 = (-qb - sq) / qa;
        tXZ1 = (-qb + sq) / qa;
      }
      const tEnter = Math.max(tY0, tXZ0);
      const tExit = Math.min(tY1, tXZ1);
      if (tEnter > tExit || tExit <= 0.01 || tEnter <= 0.01 || tEnter >= best) return;
      best = tEnter;
      const px = ox + dx * best, py = oy + dy * best, pz = oz + dz * best;
      const normal = (tY0 >= tXZ0)
        ? new THREE.Vector3(0, ySign, 0)
        : new THREE.Vector3((px - cx) / (rx * rx), 0, (pz - cz) / (rz * rz)).normalize();
      res = { t: best, point: new THREE.Vector3(px, py, pz), normal, ...meta };
    };

    // Exact ray vs Z-aligned circular disc (matches the 2x giant swinging City clock faces!)
    const testDiscZ = (cx, cy, cz, R, halfZ, meta) => {
      let tZ0 = -Infinity, tZ1 = Infinity, zSign = 1;
      if (Math.abs(dz) < 1e-9) {
        if (oz < cz - halfZ || oz > cz + halfZ) return;
      } else {
        let a = (cz - halfZ - oz) / dz, b = (cz + halfZ - oz) / dz, s = -1;
        if (a > b) { const tmp = a; a = b; b = tmp; s = 1; }
        tZ0 = a; tZ1 = b; zSign = s;
      }
      const lx = (ox - cx) / R, ly = (oy - cy) / R;
      const vx = dx / R, vy = dy / R;
      const qa = vx * vx + vy * vy;
      const qb = lx * vx + ly * vy;
      const qc = lx * lx + ly * ly - 1;
      let tXY0 = -Infinity, tXY1 = Infinity;
      if (qa < 1e-10) {
        if (qc > 0) return;
      } else {
        const disc = qb * qb - qa * qc;
        if (disc < 0) return;
        const sq = Math.sqrt(disc);
        tXY0 = (-qb - sq) / qa;
        tXY1 = (-qb + sq) / qa;
      }
      const tEnter = Math.max(tZ0, tXY0);
      const tExit = Math.min(tZ1, tXY1);
      if (tEnter > tExit || tExit <= 0.01 || tEnter <= 0.01 || tEnter >= best) return;
      best = tEnter;
      const px = ox + dx * best, py = oy + dy * best, pz = oz + dz * best;
      const normal = (tZ0 >= tXY0)
        ? new THREE.Vector3(0, 0, zSign)
        : new THREE.Vector3(px - cx, py - cy, 0).normalize();
      res = { t: best, point: new THREE.Vector3(px, py, pz), normal, ...meta };
    };

    // Ray vs rotated local AABB around Z (for grabbing the brass pendulum rod on City clocks!)
    const testClockRod = (mv, meta) => {
      const ang = mv.angle || 0;
      const c = Math.cos(ang), s = Math.sin(ang);
      const rx0 = ox - mv.pos.x, ry0 = oy - mv.pos.y, rz0 = oz - mv.pos.z;
      const loX = rx0 * c + ry0 * s, loY = -rx0 * s + ry0 * c, loZ = rz0;
      const ldX = dx * c + dy * s, ldY = -dx * s + dy * c, ldZ = dz;
      const L = mv.motion.L || 14;
      const hw = mv.style === 'hazardPendulum' ? 0.82 : 0.45;
      const mn = [-hw, mv.half[0] * 0.72, -hw];
      const mx = [hw, L, hw];
      const O = [loX, loY, loZ], D = [ldX, ldY, ldZ];
      let tmin = 0, tmax = best, axis = -1, sign = 0;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(D[k]) < 1e-9) {
          if (O[k] < mn[k] || O[k] > mx[k]) return;
        } else {
          const inv = 1 / D[k];
          let t1 = (mn[k] - O[k]) * inv, t2 = (mx[k] - O[k]) * inv, sg = -1;
          if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; sg = 1; }
          if (t1 > tmin) { tmin = t1; axis = k; sign = sg; }
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) return;
        }
      }
      if (axis < 0 || tmin <= 0.01 || tmin >= best) return;
      best = tmin;
      const point = new THREE.Vector3(ox + dx * best, oy + dy * best, oz + dz * best);
      const ln = [0, 0, 0]; ln[axis] = sign;
      const normal = new THREE.Vector3(ln[0] * c - ln[1] * s, ln[0] * s + ln[1] * c, ln[2]).normalize();
      res = { t: best, point, normal, ...meta };
    };

    // Ray vs solid ramp wedge (no more grabbing the empty air above the slope)
    const testRamp = (rm, meta) => {
      const len = rm.zEnd - rm.zStart, h = rm.yTop - rm.yBot, hyp = Math.hypot(len, h);
      const sy = len / hyp, sz = -h / hyp;
      let tmin = 0, tmax = best, hit = null;
      for (const [nx, ny, nz, d] of [
        [0, sy, sz, rm.yBot * sy + rm.zStart * sz], [0, 0, 1, rm.zEnd], [0, -1, 0, -rm.yBot],
        [1, 0, 0, rm.maxX], [-1, 0, 0, -rm.minX],
      ]) {
        const dist = ox * nx + oy * ny + oz * nz - d, den = dx * nx + dy * ny + dz * nz;
        if (Math.abs(den) < 1e-9) { if (dist > 0) return; continue; }
        const t = -dist / den;
        if (den < 0) { if (t > tmin) { tmin = t; hit = [nx, ny, nz]; } } else if (t < tmax) tmax = t;
        if (tmin > tmax) return;
      }
      if (!hit || tmin <= 0.01 || tmin >= best) return;
      best = tmin;
      res = { t: best, point: new THREE.Vector3(ox + dx * best, oy + dy * best, oz + dz * best), normal: new THREE.Vector3(...hit), ...meta };
    };

    const testTerraced = (cx, cy, cz, rx, ry, rz, meta) => {
      const tb = getTerracedBounds(cx, cy, cz, rx, ry, rz);
      testCylinderY(tb.cx, tb.cz, tb.slabBotY, tb.topY, tb.slabRx, tb.slabRz, meta);
      testEllipsoid(tb.cx, tb.underCy, tb.cz, tb.underRx, tb.underRy, tb.underRz, meta, tb.underCy);
    };

    for (const ch of this.active.values()) {
      if (ch.zEnd < zMin || ch.zStart > zMax) continue;
      for (const b of ch.boxes) {
        testAABB(b.min[0], b.min[1], b.min[2], b.max[0], b.max[1], b.max[2], { kind: b.kind, bodyId: null, holdId: b.holdId || 0 });
      }
      for (const rm of ch.ramps) {
        testRamp(rm, { kind: 'solid', bodyId: null, holdId: rm.holdId || 0 });
      }
      for (const bd of ch.boulders) {
        const meta = { kind: 'boulder', bodyId: null, holdId: bd.holdId || 0 };
        if (bd.terraced) {
          testTerraced(bd.c[0], bd.c[1], bd.c[2], bd.r[0], bd.r[1], bd.r[2], meta);
        } else {
          testEllipsoid(bd.c[0], bd.c[1], bd.c[2], bd.r[0], bd.r[1], bd.r[2], meta);
        }
      }
      // Outer scenic islands & City skyscrapers are now fully grabbable!
      for (const sc of ch.scenic) {
        if (ch.biome.id === 'city') {
          const td = getCityTowerDims(sc);
          const meta = { kind: 'solid', bodyId: null, holdId: sc.holdId || 0 };
          testAABB(sc.x - td.hx, sc.y + td.mistBotY, sc.z - td.hz, sc.x + td.hx, sc.y + td.topY, sc.z + td.hz, meta);
          const sh = sc.ry * 1.4, sx2 = sc.rx * 0.31, sz2 = sc.rz * 0.31;
          testAABB(sc.x - sx2, sc.y + td.topY + 0.4, sc.z - sz2, sc.x + sx2, sc.y + td.topY + 0.4 + sh, sc.z + sz2, meta);
        } else {
          testTerraced(sc.x, sc.y, sc.z, sc.rx, sc.ry, sc.rz, { kind: 'boulder', bodyId: null, holdId: sc.holdId || 0 });
        }
      }
      for (const mv of ch.movers) {
        const p = mv.pos, h = mv.half;
        const prevBest = best;
        const meta = { kind: mv.kind === 'hazard' ? 'hazard' : 'moving', bodyId: mv.id, holdId: mv.holdId || 0 };
        if (mv.shape === 'box') {
          testAABB(p.x - h[0], p.y - h[1], p.z - h[2], p.x + h[0], p.y + h[1], p.z + h[2], meta);
        } else if (mv.style === 'clock') {
          testDiscZ(p.x, p.y, p.z, h[0], h[2], meta);
          testClockRod(mv, meta);
        } else if (mv.style === 'hazardPendulum') {
          testEllipsoid(p.x, p.y, p.z, h[0] * 1.12, h[1] * 1.12, h[2] * 1.12, meta);
          testClockRod(mv, meta);
        } else if (mv.style === 'wheel') {
          testCylinderY(p.x, p.z, p.y - h[1] * 0.45, p.y + h[1] * 0.45, h[0] * 1.08, h[2] * 1.08, meta);
        } else if (mv.style === 'lantern') {
          testEllipsoid(p.x, p.y, p.z, h[0] * 1.0, h[1] * 1.15, h[2] * 1.0, meta);
        } else {
          testEllipsoid(p.x, p.y, p.z, h[0], h[1], h[2], meta);
        }
        if (best < prevBest && res && res.bodyId === mv.id) {
          const wx = res.point.x - p.x, wy = res.point.y - p.y, wz = res.point.z - p.z;
          if (mv.angle) {
            const c = Math.cos(mv.angle), s = Math.sin(mv.angle);
            res.localOffset = new THREE.Vector3(wx * c + wy * s, -wx * s + wy * c, wz);
          } else {
            res.localOffset = new THREE.Vector3(wx, wy, wz);
          }
        }
      }
    }

    // Test persistent Secret Rocket (rotated ellipsoid in rocket-local space!)
    if (this.rocket && this.rocket.state !== 'exploded') {
      const r = this.rocket;
      const lo = _rkO.copy(o).sub(r.pos).applyQuaternion(r.invQuat);
      const ld = _rkD.copy(d).applyQuaternion(r.invQuat);
      const rx = ROCKET_HALF[0], ry = ROCKET_HALF[1], rz = ROCKET_HALF[2];
      const lx = lo.x / rx, ly = lo.y / ry, lz = lo.z / rz;
      const vx = ld.x / rx, vy = ld.y / ry, vz = ld.z / rz;
      const a = vx * vx + vy * vy + vz * vz;
      const b = lx * vx + ly * vy + lz * vz;
      const c = lx * lx + ly * ly + lz * lz - 1;
      const disc = b * b - a * c;
      if (disc >= 0) {
        const t = (-b - Math.sqrt(disc)) / a;
        if (t > 0.01 && t < best) {
          best = t;
          const localPt = new THREE.Vector3(lo.x + ld.x * t, lo.y + ld.y * t, lo.z + ld.z * t);
          const localN = new THREE.Vector3(localPt.x / (rx * rx), localPt.y / (ry * ry), localPt.z / (rz * rz)).normalize();
          // Snap visual grab point flush onto the rocket fuselage while keeping the generous hit ellipsoid!
          const rad = Math.hypot(localPt.x, localPt.y);
          if (rad > 1.02) {
            const sc = 1.02 / rad;
            localPt.x *= sc;
            localPt.y *= sc;
          }
          localPt.z = Math.max(-2.35, Math.min(2.55, localPt.z));
          const point = localPt.clone().applyQuaternion(r.quat).add(r.pos);
          const normal = localN.applyQuaternion(r.quat).normalize();
          res = { t: best, point, normal, kind: 'rocket', bodyId: ROCKET_BODY_ID, localOffset: localPt };
        }
      }
    }
    return res;
  }

  // ---------- Spatial-culled Sphere Collision ----------
  collideSphere(p, v, r) {
    const res = { grounded: false, onScenic: false, bounce: null, hazard: false, impact: 0, carryVel: null };
    const pzMin = p.z - 42, pzMax = p.z + 42;

    const resolveAABB = (minX, minY, minZ, maxX, maxY, maxZ, kind, bodyVel) => {
      if (p.x + r < minX || p.x - r > maxX || p.y + r < minY || p.y - r > maxY || p.z + r < minZ || p.z - r > maxZ) return;
      const cx = Math.max(minX, Math.min(p.x, maxX));
      const cy = Math.max(minY, Math.min(p.y, maxY));
      const cz = Math.max(minZ, Math.min(p.z, maxZ));
      const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      const effR = kind === 'hazard' ? r * 0.88 : r;
      if (d2 >= effR * effR) return;
      if (kind === 'hazard') { res.hazard = true; return; }
      let nx, ny, nz, pen;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2); nx = dx / d; ny = dy / d; nz = dz / d; pen = r - d;
      } else {
        const faces = [p.x - minX, maxX - p.x, p.y - minY, maxY - p.y, p.z - minZ, maxZ - p.z];
        let mi = 0; for (let i = 1; i < 6; i++) if (faces[i] < faces[mi]) mi = i;
        nx = ny = nz = 0;
        const s = mi % 2 === 0 ? -1 : 1;
        if (mi < 2) nx = s; else if (mi < 4) ny = s; else nz = s;
        pen = faces[mi] + r;
      }
      p.x += nx * pen; p.y += ny * pen; p.z += nz * pen;
      const bvx = bodyVel ? bodyVel.x : 0, bvy = bodyVel ? bodyVel.y : 0, bvz = bodyVel ? bodyVel.z : 0;
      const vn = (v.x - bvx) * nx + (v.y - bvy) * ny + (v.z - bvz) * nz;
      if (kind === 'bouncy') {
        if (ny > -0.25) {
          // Top OR side walk-in contact on ANY bounce pad: always launch cleanly UPWARD while preserving forward momentum!
          if (v.y < 14) {
            v.y = Math.max(-v.y * 0.85, 38);
            res.bounce = true;
          }
        } else if (vn < 1) {
          const out = Math.max(-vn * 0.85, 38);
          v.x += nx * (out - vn); v.y += ny * (out - vn); v.z += nz * (out - vn);
          res.bounce = true;
        }
      } else if (vn < 0) {
        res.impact = Math.max(res.impact, -vn);
        v.x -= nx * vn; v.y -= ny * vn; v.z -= nz * vn;
      }
      if (ny > 0.55) {
        res.grounded = true;
        if (bodyVel) res.carryVel = bodyVel;
      }
    };

    const resolveEllipsoid = (cx, cy, cz, rx, ry, rz, bodyVel) => {
      if (p.x + r < cx - rx || p.x - r > cx + rx || p.y + r < cy - ry || p.y - r > cy + ry || p.z + r < cz - rz || p.z - r > cz + rz) return;
      const erx = rx + r, ery = ry + r, erz = rz + r;
      const ux = (p.x - cx) / erx, uy = (p.y - cy) / ery, uz = (p.z - cz) / erz;
      const d2 = ux * ux + uy * uy + uz * uz;
      if (d2 >= 1) return;
      const d = Math.max(1e-4, Math.sqrt(d2));
      const tx = cx + (ux / d) * erx, ty = cy + (uy / d) * ery, tz = cz + (uz / d) * erz;
      const nxRaw = (p.x - cx) / (erx * erx), nyRaw = (p.y - cy) / (ery * ery), nzRaw = (p.z - cz) / (erz * erz);
      const nl = Math.max(1e-6, Math.hypot(nxRaw, nyRaw, nzRaw));
      const nx = nxRaw / nl, ny = nyRaw / nl, nz = nzRaw / nl;
      p.set(tx, ty, tz);
      const bvx = bodyVel ? bodyVel.x : 0, bvy = bodyVel ? bodyVel.y : 0, bvz = bodyVel ? bodyVel.z : 0;
      const vn = (v.x - bvx) * nx + (v.y - bvy) * ny + (v.z - bvz) * nz;
      if (vn < 0) {
        res.impact = Math.max(res.impact, -vn);
        v.x -= nx * vn; v.y -= ny * vn; v.z -= nz * vn;
      }
      if (ny > 0.55) {
        res.grounded = true;
        if (bodyVel) res.carryVel = bodyVel;
      }
    };

    // Exact sphere vs flat-topped Y-aligned elliptic cylinder (clean flat walking deck on every terraced island!)
    const resolveCylinderY = (cx, cz, yMin, yMax, rx, rz, bodyVel) => {
      if (p.x + r < cx - rx || p.x - r > cx + rx || p.y + r < yMin || p.y - r > yMax || p.z + r < cz - rz || p.z - r > cz + rz) return;
      const ux = (p.x - cx) / rx, uz = (p.z - cz) / rz;
      const uLen = Math.hypot(ux, uz);
      const clX = uLen <= 1 ? p.x : cx + (ux / uLen) * rx;
      const clZ = uLen <= 1 ? p.z : cz + (uz / uLen) * rz;
      const clY = Math.max(yMin, Math.min(p.y, yMax));
      const dx = p.x - clX, dy = p.y - clY, dz = p.z - clZ;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r * r) return;
      let nx, ny, nz, pen;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2); nx = dx / d; ny = dy / d; nz = dz / d; pen = r - d;
      } else {
        const dTop = yMax - p.y, dBot = p.y - yMin;
        const dRim = (1 - uLen) * Math.min(rx, rz);
        if (dTop <= dBot && dTop <= dRim) { nx = 0; ny = 1; nz = 0; pen = dTop + r; }
        else if (dBot <= dRim) { nx = 0; ny = -1; nz = 0; pen = dBot + r; }
        else {
          const rl = Math.max(1e-5, Math.hypot(ux / rx, uz / rz));
          nx = (ux / rx) / rl; ny = 0; nz = (uz / rz) / rl; pen = dRim + r;
        }
      }
      p.x += nx * pen; p.y += ny * pen; p.z += nz * pen;
      const bvx = bodyVel ? bodyVel.x : 0, bvy = bodyVel ? bodyVel.y : 0, bvz = bodyVel ? bodyVel.z : 0;
      const vn = (v.x - bvx) * nx + (v.y - bvy) * ny + (v.z - bvz) * nz;
      if (vn < 0) {
        res.impact = Math.max(res.impact, -vn);
        v.x -= nx * vn; v.y -= ny * vn; v.z -= nz * vn;
      }
      if (ny > 0.55) {
        res.grounded = true;
        if (bodyVel) res.carryVel = bodyVel;
      }
    };

    // Exact sphere vs Z-aligned circular disc (giant swinging City clocks!)
    const resolveDiscZ = (cx, cy, cz, R, halfZ, bodyVel) => {
      if (p.x + r < cx - R || p.x - r > cx + R || p.y + r < cy - R || p.y - r > cy + R || p.z + r < cz - halfZ || p.z - r > cz + halfZ) return;
      const dxy = Math.hypot(p.x - cx, p.y - cy);
      const clX = dxy <= R ? p.x : cx + ((p.x - cx) / dxy) * R;
      const clY = dxy <= R ? p.y : cy + ((p.y - cy) / dxy) * R;
      const clZ = Math.max(cz - halfZ, Math.min(p.z, cz + halfZ));
      const dx = p.x - clX, dy = p.y - clY, dz = p.z - clZ;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r * r) return;
      let nx, ny, nz, pen;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2); nx = dx / d; ny = dy / d; nz = dz / d; pen = r - d;
      } else {
        nx = 0; ny = 0; nz = p.z >= cz ? 1 : -1; pen = halfZ - Math.abs(p.z - cz) + r;
      }
      p.x += nx * pen; p.y += ny * pen; p.z += nz * pen;
      const bvx = bodyVel ? bodyVel.x : 0, bvy = bodyVel ? bodyVel.y : 0, bvz = bodyVel ? bodyVel.z : 0;
      const vn = (v.x - bvx) * nx + (v.y - bvy) * ny + (v.z - bvz) * nz;
      if (vn < 0) {
        res.impact = Math.max(res.impact, -vn);
        v.x -= nx * vn; v.y -= ny * vn; v.z -= nz * vn;
      }
      if (ny > 0.55) {
        res.grounded = true;
        if (bodyVel) res.carryVel = bodyVel;
      }
    };

    const resolveTerraced = (cx, cy, cz, rx, ry, rz) => {
      const tb = getTerracedBounds(cx, cy, cz, rx, ry, rz);
      resolveCylinderY(tb.cx, tb.cz, tb.slabBotY, tb.topY, tb.slabRx, tb.slabRz, null);
      if (p.y < tb.underCy) resolveEllipsoid(tb.cx, tb.underCy, tb.cz, tb.underRx, tb.underRy, tb.underRz, null);
    };

    // Solid wedge: slope, tall back face, both side walls and the floor all push out to the nearest face
    const resolveRamp = (rm) => {
      if (p.x + r < rm.minX || p.x - r > rm.maxX || p.y + r < rm.yBot || p.y - r > rm.yTop || p.z + r < rm.zStart || p.z - r > rm.zEnd) return;
      const len = rm.zEnd - rm.zStart, h = rm.yTop - rm.yBot, hyp = Math.hypot(len, h);
      const sy = len / hyp, sz = -h / hyp; // slope normal
      const lz = p.z - rm.zStart, ly = p.y - rm.yBot;
      const dSlope = ly * sy + lz * sz;
      let nx = 0, ny = 0, nz = 0, pen;
      if (p.x >= rm.minX && p.x <= rm.maxX && ly >= 0 && lz <= len && dSlope <= 0) {
        // Centre is inside: leave by the closest face
        const dist = [-dSlope, len - lz, p.x - rm.minX, rm.maxX - p.x, ly];
        let f = 0; for (let k = 1; k < 5; k++) if (dist[k] < dist[f]) f = k;
        if (f === 0) { ny = sy; nz = sz; } else if (f === 1) nz = 1; else if (f === 2) nx = -1; else if (f === 3) nx = 1; else ny = -1;
        pen = dist[f] + r;
      } else {
        // Closest point on the triangular profile, then on the width
        let cy = ly, cz = lz;
        if (!(ly >= 0 && lz <= len && dSlope <= 0)) {
          let bd = Infinity;
          for (const [ay, az, by, bz] of [[0, 0, h, len], [0, len, h, len], [0, 0, 0, len]]) {
            const ey = by - ay, ez = bz - az;
            const t = Math.max(0, Math.min(1, ((ly - ay) * ey + (lz - az) * ez) / (ey * ey + ez * ez)));
            const qy = ay + ey * t, qz = az + ez * t, dd = (ly - qy) ** 2 + (lz - qz) ** 2;
            if (dd < bd) { bd = dd; cy = qy; cz = qz; }
          }
        }
        const dx = p.x - Math.max(rm.minX, Math.min(p.x, rm.maxX)), dy = ly - cy, dz = lz - cz;
        const d = Math.hypot(dx, dy, dz);
        if (d >= r || d < 1e-6) return;
        nx = dx / d; ny = dy / d; nz = dz / d; pen = r - d;
      }
      p.x += nx * pen; p.y += ny * pen; p.z += nz * pen;
      const vn = v.x * nx + v.y * ny + v.z * nz;
      if (vn < 0) {
        res.impact = Math.max(res.impact, -vn);
        v.x -= nx * vn; v.y -= ny * vn; v.z -= nz * vn;
      }
      if (ny > 0.55) res.grounded = true;
    };

    for (let iter = 0; iter < 2; iter++) {
      for (const ch of this.active.values()) {
        if (ch.zEnd < pzMin || ch.zStart > pzMax) continue;
        for (const rm of ch.ramps) {
          resolveRamp(rm);
        }
        for (const b of ch.boxes) {
          resolveAABB(b.min[0], b.min[1], b.min[2], b.max[0], b.max[1], b.max[2], b.kind, null);
        }
        for (const bd of ch.boulders) {
          if (bd.terraced) {
            resolveTerraced(bd.c[0], bd.c[1], bd.c[2], bd.r[0], bd.r[1], bd.r[2]);
          } else {
            resolveEllipsoid(bd.c[0], bd.c[1], bd.c[2], bd.r[0], bd.r[1], bd.r[2], null);
          }
        }
        // Solid outer scenic islands & skyscrapers so players who swing out to them can land & bounce off cleanly!
        for (const sc of ch.scenic) {
          const prevG = res.grounded;
          res.grounded = false;
          if (ch.biome.id === 'city') {
            const td = getCityTowerDims(sc);
            resolveAABB(sc.x - td.hx, sc.y + td.mistBotY, sc.z - td.hz, sc.x + td.hx, sc.y + td.topY, sc.z + td.hz, 'solid', null);
            resolveAABB(sc.x - sc.rx * 0.31, sc.y + td.topY, sc.z - sc.rz * 0.31, sc.x + sc.rx * 0.31, sc.y + td.topY + 0.4 + sc.ry * 1.4, sc.z + sc.rz * 0.31, 'solid', null);
          } else {
            resolveTerraced(sc.x, sc.y, sc.z, sc.rx, sc.ry, sc.rz);
          }
          if (res.grounded) res.onScenic = true;
          res.grounded = prevG || res.grounded;
        }
        for (const mv of ch.movers) {
          const mp = mv.pos, mh = mv.half;
          if (mv.kind === 'hazard') {
            if (mv.shape === 'box') {
              resolveAABB(mp.x - mh[0], mp.y - mh[1], mp.z - mh[2], mp.x + mh[0], mp.y + mh[1], mp.z + mh[2], 'hazard', mv.vel);
            } else if (mv.style === 'hazardPendulum') {
              // Generous lethal hitbox matching the full spiked wrecking-ball head AND swinging crimson blade!
              const hr = mh[0] * 1.18 + r;
              const dx = p.x - mp.x, dy = p.y - mp.y, dz = p.z - mp.z;
              if (dx * dx + dy * dy + dz * dz < hr * hr) {
                res.hazard = true;
              } else {
                // Transform player center into rotated pendulum blade space to test the full swinging arm!
                const ang = mv.angle || 0;
                const c = Math.cos(ang), s = Math.sin(ang);
                const lx = dx * c + dy * s;
                const ly = -dx * s + dy * c;
                const lz = dz;
                const L = mv.motion.L || 17.5;
                const hw = 0.88, hd = 0.82;
                const clX = Math.max(-hw, Math.min(lx, hw));
                const clY = Math.max(0, Math.min(ly, L));
                const clZ = Math.max(-hd, Math.min(lz, hd));
                const bdx = lx - clX, bdy = ly - clY, bdz = lz - clZ;
                const effR = r * 0.92;
                if (bdx * bdx + bdy * bdy + bdz * bdz < effR * effR) res.hazard = true;
              }
            } else {
              // Fair, crisp spherical hazard hitbox for spinning magma orbiters!
              const hr = mh[0] * 0.96 + r * 0.88;
              const dx = p.x - mp.x, dy = p.y - mp.y, dz = p.z - mp.z;
              if (dx * dx + dy * dy + dz * dz < hr * hr) res.hazard = true;
            }
          } else if (mv.shape === 'box') {
            resolveAABB(mp.x - mh[0], mp.y - mh[1], mp.z - mh[2], mp.x + mh[0], mp.y + mh[1], mp.z + mh[2], mv.kind, mv.vel);
          } else if (mv.style === 'clock') {
            resolveDiscZ(mp.x, mp.y, mp.z, mh[0], mh[2], mv.vel);
          } else if (mv.style === 'wheel') {
            resolveCylinderY(mp.x, mp.z, mp.y - mh[1] * 0.45, mp.y + mh[1] * 0.45, mh[0] * 1.08, mh[2] * 1.08, mv.vel);
          } else if (mv.style === 'lantern') {
            resolveEllipsoid(mp.x, mp.y, mp.z, mh[0] * 1.0, mh[1] * 1.15, mh[2] * 1.0, mv.vel);
          } else {
            resolveEllipsoid(mp.x, mp.y, mp.z, mh[0], mh[1], mh[2], mv.vel);
          }
        }
      }
    }
    return res;
  }
}
