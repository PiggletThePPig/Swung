import * as THREE from 'three';

// 7 Regions along the endless 10km+ sky course:
// 1. Sunlit Canyon :      0m –  1,200m  (1,200m)
// 2. Neon Twilight :  1,200m –  2,600m  (1,400m)
// 3. The City      :  2,600m –  4,200m  (1,600m)
// 4. The Storm     :  4,200m –  6,000m  (1,800m)
// 5. The Temples   :  6,000m –  8,000m  (2,000m)
// 6. Beyond        :  8,000m – 10,200m  (2,200m)
// 7. The Void      : 10,200m – ∞        (Endless darkness; 13km+ pre-planned & infinite streaming)

export const BIOMES = [
  {
    id: 'canyon',
    roman: 'I',
    name: 'Sunlit Canyon',
    subtitle: 'Warm Sky Cliffs',
    startZ: 0,
    endZ: 1200,
    skyTop: '#3eaef0',
    skyMid: '#9bdff9',
    skyHorizon: '#ffe5cf',
    skyBot: '#fbdcd3',
    sunCol: '#fff8dc',
    sunPower: 0.84,
    starPower: 0.0,
    auroraPower: 0.0,
    fogCol: '#ffe4cf',
    fogNear: 135,
    fogFar: 520,
    hemiSky: '#a8e5ff',
    hemiGround: '#ffa69a',
    hemiInt: 1.70,
    dirCol: '#fff2d4',
    dirInt: 2.25,
    rimCol: '#ffb5cf',
    rimInt: 0.58,
    cloudTop: '#ffffff',
    cloudBot: '#fae2d9',
    cloudAlpha: 1.0,
    // Rock & terrain palette
    rocks: ['#f0998a', '#f7a793', '#e88d82', '#f3ad97', '#ec9486'],
    altRocks: ['#f5bd62', '#eeab58', '#f9cb7c'],
    moverRocks: ['#53cfc5', '#42bab6', '#6edbd0'],
    capPrimary: '#62cdb4',
    capSecondary: '#4fc0ae',
    ruin: '#f6dcc4',
    path: '#efb083',
    blocks: ['#ffd353', '#ff718e', '#4fd3c4', '#ff9b5e'],
    moverTint: '#47f0ff',
    foliage1: '#ffc847',
    foliage2: '#f29e38',
    rockEmissive: 0.12,
    ambientFx: 'none',
    accentColor: '#ffd93d',
  },
  {
    id: 'twilight',
    roman: 'II',
    name: 'Neon Twilight',
    subtitle: 'Electric Dusk',
    startZ: 1200,
    endZ: 2600,
    skyTop: '#4e2778',
    skyMid: '#a8478a',
    skyHorizon: '#ff9678',
    skyBot: '#7a4d8e',
    sunCol: '#ffd0a6',
    sunPower: 0.55,
    starPower: 0.30,
    auroraPower: 0.0,
    fogCol: '#e0899c',
    fogNear: 120,
    fogFar: 460,
    hemiSky: '#d49eff',
    hemiGround: '#ff8a80',
    hemiInt: 1.48,
    dirCol: '#ffd6b0',
    dirInt: 1.95,
    rimCol: '#4df5ff',
    rimInt: 0.85,
    cloudTop: '#ffe3ee',
    cloudBot: '#c67ca8',
    cloudAlpha: 0.96,
    rocks: ['#5e456e', '#6f4e7c', '#535878', '#785075', '#4c5f78'],
    altRocks: ['#3ba6a8', '#52b8b6', '#7d5296'],
    capPrimary: '#ff5eb8',
    capSecondary: '#3ce8f5',
    blocks: ['#ff59a6', '#3ee7f5', '#ffe159', '#9e6bff'],
    moverTint: '#ff57c8',
    foliage1: '#ff6bc2',
    foliage2: '#42e8f5',
    rockEmissive: 0.14,
    ambientFx: 'sparks',
    accentColor: '#ff66cc',
  },
  {
    id: 'city',
    roman: 'III',
    name: 'The City',
    subtitle: 'Skyline & Clockwork',
    startZ: 2600,
    endZ: 4200,
    skyTop: '#5cbbe3',
    skyMid: '#bce8f5',
    skyHorizon: '#fff5e6',
    skyBot: '#d9eef5',
    sunCol: '#fffbe8',
    sunPower: 0.88,
    starPower: 0.0,
    auroraPower: 0.0,
    fogCol: '#e8f4f8',
    fogNear: 155,
    fogFar: 580,
    hemiSky: '#d8f4ff',
    hemiGround: '#f0d9b5',
    hemiInt: 1.75,
    dirCol: '#fff8e3',
    dirInt: 2.30,
    rimCol: '#8ce8e0',
    rimInt: 0.55,
    cloudTop: '#ffffff',
    cloudBot: '#d6e7f0',
    cloudAlpha: 0.98,
    rocks: ['#d4d9de', '#c2ccd4', '#ddd5c7', '#b5c7cc', '#cbc8c0'],
    altRocks: ['#72c7c0', '#8ad6ce', '#e6c88a'],
    capPrimary: '#63d1c6',
    capSecondary: '#f7e5b7',
    blocks: ['#6ed4c8', '#fff0c9', '#ffe169', '#8bc6db'],
    moverTint: '#5cf2ff',
    foliage1: '#7fd49a',
    foliage2: '#5cb88a',
    rockEmissive: 0.10,
    ambientFx: 'none',
    accentColor: '#63e6dc',
  },
  {
    id: 'storm',
    roman: 'IV',
    name: 'The Storm',
    subtitle: 'Monsoon Archipelago',
    startZ: 4200,
    endZ: 6000,
    skyTop: '#162838',
    skyMid: '#264657',
    skyHorizon: '#4f7a85',
    skyBot: '#1b313d',
    sunCol: '#ffe299',
    sunPower: 0.42,
    starPower: 0.0,
    auroraPower: 0.0,
    fogCol: '#3d6370',
    fogNear: 78,
    fogFar: 320,
    hemiSky: '#6ea8b8',
    hemiGround: '#3d524c',
    hemiInt: 1.38,
    dirCol: '#ffe3a8',
    dirInt: 1.85,
    rimCol: '#ffb85c',
    rimInt: 0.95,
    cloudTop: '#6c8c99',
    cloudBot: '#29404d',
    cloudAlpha: 0.95,
    rocks: ['#43525c', '#394752', '#4c5b63', '#52595e', '#38464d'],
    altRocks: ['#4f6b63', '#5f7368', '#445966'],
    capPrimary: '#5ca361',
    capSecondary: '#6b7e87',
    blocks: ['#8c6244', '#a8764d', '#54736c', '#d9a04e'],
    moverTint: '#ffbe4f',
    foliage1: '#4c8f58',
    foliage2: '#397349',
    rockEmissive: 0.19,
    ambientFx: 'rain',
    accentColor: '#ffca63',
  },
  {
    id: 'temples',
    roman: 'V',
    name: 'The Temples',
    subtitle: 'Autumn Lantern Gardens',
    startZ: 6000,
    endZ: 8000,
    skyTop: '#3e2959',
    skyMid: '#8a4c78',
    skyHorizon: '#ffb878',
    skyBot: '#8f5568',
    sunCol: '#ffe29e',
    sunPower: 0.86,
    starPower: 0.34,
    auroraPower: 0.0,
    fogCol: '#e09a82',
    fogNear: 120,
    fogFar: 470,
    hemiSky: '#ffb8a0',
    hemiGround: '#995c54',
    hemiInt: 1.48,
    dirCol: '#ffd899',
    dirInt: 2.10,
    rimCol: '#ff9457',
    rimInt: 0.78,
    cloudTop: '#ffe3c4',
    cloudBot: '#b5727d',
    cloudAlpha: 0.94,
    rocks: ['#b88f76', '#a8816c', '#c79f83', '#9e7c6c', '#b38972'],
    altRocks: ['#8c7d72', '#a89682', '#9c6e63'],
    capPrimary: '#8bb056',
    capSecondary: '#d9b484',
    blocks: ['#d1a87b', '#c46c49', '#e6b873', '#965a44'],
    moverTint: '#ffd36b',
    foliage1: '#eb6c34',
    foliage2: '#cf3e38',
    rockEmissive: 0.14,
    ambientFx: 'leaves',
    accentColor: '#ffae52',
  },
  {
    id: 'beyond',
    roman: 'VI',
    name: 'Beyond',
    subtitle: 'Starlight Astral Drift',
    startZ: 8000,
    endZ: 10200,
    skyTop: '#110d33',
    skyMid: '#281f5e',
    skyHorizon: '#7854a3',
    skyBot: '#20184a',
    sunCol: '#e8d8ff',
    sunPower: 0.25,
    starPower: 1.0,
    auroraPower: 1.0,
    fogCol: '#45356e',
    fogNear: 115,
    fogFar: 460,
    hemiSky: '#9be8ff',
    hemiGround: '#c98aff',
    hemiInt: 1.45,
    dirCol: '#e8ecff',
    dirInt: 1.75,
    rimCol: '#63ffd9',
    rimInt: 0.95,
    cloudTop: '#f5dcff',
    cloudBot: '#7c62a6',
    cloudAlpha: 0.85,
    rocks: ['#ded8f0', '#cfc8e8', '#e8dff5', '#c5d6f0', '#e3d0eb'],
    altRocks: ['#8ae3f0', '#f0a6d8', '#b8b0f2'],
    capPrimary: '#f2e8ff',
    capSecondary: '#8cf0f5',
    blocks: ['#e8dcf7', '#8ce8f5', '#f5a8d8', '#ffd978'],
    moverTint: '#ffd978',
    foliage1: '#8cf0f5',
    foliage2: '#f5a6df',
    rockEmissive: 0.24,
    ambientFx: 'stardust',
    accentColor: '#a8f0ff',
  },
  {
    id: 'void',
    roman: 'VII',
    name: 'The Void',
    subtitle: 'Endless Darkness',
    startZ: 10200,
    endZ: Infinity,
    skyTop: '#010103',
    skyMid: '#040308',
    skyHorizon: '#090612',
    skyBot: '#010103',
    sunCol: '#1b142e',
    sunPower: 0.0,
    starPower: 0.05,
    auroraPower: 0.0,
    fogCol: '#030208',
    fogNear: 42,
    fogFar: 185,
    hemiSky: '#463c6e',
    hemiGround: '#161026',
    hemiInt: 1.05,
    dirCol: '#ab9ee0',
    dirInt: 1.25,
    rimCol: '#7b68bd',
    rimInt: 0.95,
    cloudTop: '#161224',
    cloudBot: '#07050d',
    cloudAlpha: 0.18,
    rocks: ['#282338', '#201c2e', '#302942', '#242033', '#342c47'],
    altRocks: ['#3b3254', '#2a253d', '#453a61'],
    capPrimary: '#4b4069',
    capSecondary: '#362f4f',
    blocks: ['#2d2740', '#38304f', '#241f36'],
    moverTint: '#a98cff',
    foliage1: '#493c69',
    foliage2: '#2e2545',
    rockEmissive: 0.38, // subtle eerie spectral glow so stone holds remain readable in total darkness!
    ambientFx: 'void',
    accentColor: '#b79cff',
  },
];

export function getBiomeIndexForZ(z) {
  for (let i = BIOMES.length - 1; i >= 0; i--) {
    if (z >= BIOMES[i].startZ) return i;
  }
  return 0;
}

export function getBiomeForZ(z) {
  return BIOMES[getBiomeIndexForZ(z)];
}

// Smooth atmospheric blend across a 110m transition band centered around each stage boundary!
const _cA = new THREE.Color(), _cB = new THREE.Color();
function lerpHex(hexA, hexB, t, out) {
  _cA.set(hexA); _cB.set(hexB);
  return out.copy(_cA).lerp(_cB, t);
}

export function sampleAtmosphere(z, out) {
  const idx = getBiomeIndexForZ(z);
  const cur = BIOMES[idx];
  const next = BIOMES[idx + 1];
  const prev = BIOMES[idx - 1];
  const BLEND = 110;

  let a = cur, b = cur, t = 0;
  if (next && z > cur.endZ - BLEND * 0.5) {
    a = cur; b = next;
    t = THREE.MathUtils.clamp((z - (cur.endZ - BLEND * 0.5)) / BLEND, 0, 1);
  } else if (prev && z < cur.startZ + BLEND * 0.5) {
    a = prev; b = cur;
    t = THREE.MathUtils.clamp((z - (cur.startZ - BLEND * 0.5)) / BLEND, 0, 1);
  }
  // Smoothstep easing for dreamy seamless atmospheric shifts
  t = t * t * (3 - 2 * t);

  lerpHex(a.skyTop, b.skyTop, t, out.skyTop);
  lerpHex(a.skyMid, b.skyMid, t, out.skyMid);
  lerpHex(a.skyHorizon, b.skyHorizon, t, out.skyHorizon);
  lerpHex(a.skyBot, b.skyBot, t, out.skyBot);
  lerpHex(a.sunCol, b.sunCol, t, out.sunCol);
  lerpHex(a.fogCol, b.fogCol, t, out.fogCol);
  lerpHex(a.hemiSky, b.hemiSky, t, out.hemiSky);
  lerpHex(a.hemiGround, b.hemiGround, t, out.hemiGround);
  lerpHex(a.dirCol, b.dirCol, t, out.dirCol);
  lerpHex(a.rimCol, b.rimCol, t, out.rimCol);
  lerpHex(a.cloudTop, b.cloudTop, t, out.cloudTop);
  lerpHex(a.cloudBot, b.cloudBot, t, out.cloudBot);

  out.sunPower = THREE.MathUtils.lerp(a.sunPower, b.sunPower, t);
  out.starPower = THREE.MathUtils.lerp(a.starPower, b.starPower, t);
  out.auroraPower = THREE.MathUtils.lerp(a.auroraPower, b.auroraPower, t);
  out.fogNear = THREE.MathUtils.lerp(a.fogNear, b.fogNear, t);
  out.fogFar = THREE.MathUtils.lerp(a.fogFar, b.fogFar, t);
  out.hemiInt = THREE.MathUtils.lerp(a.hemiInt, b.hemiInt, t);
  out.dirInt = THREE.MathUtils.lerp(a.dirInt, b.dirInt, t);
  out.rimInt = THREE.MathUtils.lerp(a.rimInt, b.rimInt, t);
  out.cloudAlpha = THREE.MathUtils.lerp(a.cloudAlpha, b.cloudAlpha, t);
  out.biomeIndex = idx;
  out.biome = cur;
  return out;
}
