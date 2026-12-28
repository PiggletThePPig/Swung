import * as THREE from 'three';
import { World, START_Z, ROCKET_BODY_ID } from './level.js';
import {
  CHALLENGE_STAGES, CHALLENGE_NEEDLES, TAG_MAX_SPEED, TAG_MAX_REACH, CHALLENGE_MAX_SPEED,
  HNS_SEEKER_MAX_SPEED, HNS_SEEKER_MAX_REACH, HNS_HIDER_MAX_SPEED, HNS_HIDER_MAX_REACH,
  HNS_MAIN_ISLAND_R, HNS_CRYSTAL_ID, HNS_HIDE_MINUS_ID, HNS_HIDE_PLUS_ID,
  HNS_GAME_MINUS_ID, HNS_GAME_PLUS_ID, BEYOND_COLORS,
} from './modes.js';
import { BIOMES, sampleAtmosphere } from './biomes.js';
import { Avatar, setAvatarEnvMap } from './character.js';
import { AppearanceUI } from './appearance.js';
import { Net } from './net.js';
import { Input } from './input.js';
import { LocalPlayer, HOOK_RANGE, HOOK_RANGE_MAX, HOOK_RANGE_MAX_SPEED } from './player.js';
import { initAudio, sfx, setWind, setVolume, setMusicVolume, updateMusic } from './audio.js';
import {
  COLORS, HATS, UNLOCK_TIERS, COLOR_ITEMS, HAT_ITEMS, ACHIEVEMENT_MAP,
  isColorUnlocked, isHatUnlocked,
  randomName, randomCode, uid, hashStr, escapeHtml, deathLine, yoinkDeathLine,
} from './util.js';

const ITCH_URL = 'https://pigglettheppig.itch.io/swung';
const QUICK_ROOM = 'PLAY';
const MAX_PLAYERS = 12;
const $ = id => document.getElementById(id);

// =====================================================================
// Renderer / scene
// =====================================================================
const canvas = $('c');
const isTouchDevice = ('ontouchstart' in window || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouchDevice, powerPreference: 'high-performance', reversedDepthBuffer: true }); // reversed depth stops distant surfaces flickering; falls back by itself where unsupported
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouchDevice ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;

// Bake one lightweight procedural studio/sunset sky reflection map for glossy clay characters!
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(
    new THREE.SphereGeometry(20, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        varying vec3 vP;
        void main() {
          vec3 d = normalize(vP);
          // Rich contrasty studio dome so clearcoat catches bright softboxes without washing out clay saturation!
          vec3 c = mix(vec3(0.28, 0.18, 0.24), vec3(0.24, 0.44, 0.62), smoothstep(-0.3, 0.7, d.y));
          c += vec3(2.4, 2.25, 1.95) * pow(max(0.0, dot(d, normalize(vec3(-0.42, 0.72, 0.55)))), 26.0);
          c += vec3(1.1, 1.45, 1.85) * pow(max(0.0, dot(d, normalize(vec3(0.65, 0.45, -0.52)))), 18.0);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  envScene.add(envSky);
  const envRT = pmrem.fromScene(envScene, 0.04);
  setAvatarEnvMap(envRT.texture);
  envSky.geometry.dispose();
  envSky.material.dispose();
  pmrem.dispose();
}

const scene = new THREE.Scene();
const FOG = new THREE.Color('#ffe4cf');
scene.fog = new THREE.Fog(FOG, 135, 520);
const camera = new THREE.PerspectiveCamera(80, 1, 0.08, 2200);

// Dynamic 7-stage sky dome (smoothly blends sunset, neon twilight, morning skyline, storm, autumn dusk, starlight aurora & pitch-black void!)
const skyUniforms = {
  top: { value: new THREE.Color('#3eaef0') },
  midSky: { value: new THREE.Color('#9bdff9') },
  horizon: { value: new THREE.Color('#ffe5cf') },
  bot: { value: new THREE.Color('#f7d0c4') },
  sunDir: { value: new THREE.Vector3(-0.36, 0.22, 0.90).normalize() },
  sunCol: { value: new THREE.Color('#fff8dc') },
  sunPower: { value: 0.84 },
  starPower: { value: 0.0 },
  auroraPower: { value: 0.0 },
  uTime: { value: 0.0 },
  uLightning: { value: 0.0 },
};
let skyMesh = null;
{
  const geo = new THREE.SphereGeometry(1600, 36, 22);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: skyUniforms,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 top; uniform vec3 midSky; uniform vec3 horizon; uniform vec3 bot;
      uniform vec3 sunDir; uniform vec3 sunCol;
      uniform float sunPower; uniform float starPower; uniform float auroraPower; uniform float uTime; uniform float uLightning;
      varying vec3 vP;
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float starLayer(vec3 d, float scale, float thresh, float radius, float t) {
        vec3 p = d * scale;
        vec3 cell = floor(p);
        vec3 f = fract(p) - 0.5;
        float r = hash(cell);
        if (r < thresh) return 0.0;
        vec3 off = vec3(hash(cell + 1.3), hash(cell + 2.7), hash(cell + 4.1)) - 0.5;
        float dist = length(f - off * 0.52);
        float dotGlow = smoothstep(radius, 0.0, dist);
        float tw = 0.62 + 0.38 * sin(t * 2.8 + r * 900.0);
        return dotGlow * dotGlow * tw;
      }
      void main(){
        vec3 d = normalize(vP);
        float h = d.y;
        vec3 c;
        if (h > 0.0) {
          vec3 low = mix(horizon, midSky, smoothstep(0.0, 0.24, h));
          c = mix(low, top, smoothstep(0.18, 0.68, h));
        } else {
          c = mix(horizon, bot, pow(clamp(-h, 0.0, 1.0), 0.6));
        }
        float sDot = max(0.0, dot(d, sunDir));
        c = mix(c, sunCol, (pow(sDot, 5.0) * 0.45 + pow(sDot, 45.0) * 0.45) * sunPower);

        // Crisp circular pinpoint twinkling stars (no blocky tiles!)
        if (starPower > 0.01 && h > -0.06) {
          float horizonFade = smoothstep(-0.06, 0.16, h);
          float s1 = starLayer(d, 110.0, 0.965, 0.16, uTime);
          float s2 = starLayer(d + vec3(0.37, 0.19, 0.61), 62.0, 0.978, 0.14, uTime * 0.8);
          c += (vec3(1.0, 0.97, 0.92) * s1 * 1.25 + vec3(0.78, 0.93, 1.0) * s2 * 1.55) * starPower * horizonFade;
        }

        // Luminous pastel turquoise, orchid & gold aurora ribbons (Beyond!)
        if (auroraPower > 0.01 && h > -0.02) {
          float wave1 = sin(d.x * 4.8 + uTime * 0.35 + sin(d.z * 2.9) * 1.4);
          float band1 = exp(-pow((h - 0.30 - wave1 * 0.10) * 7.2, 2.0));
          float curtain1 = 0.45 + 0.55 * sin(d.x * 15.0 - uTime * 0.6 + d.z * 7.0);
          vec3 aCol1 = mix(vec3(0.28, 0.98, 0.88), vec3(0.95, 0.65, 1.0), 0.5 + 0.5 * sin(d.z * 3.8 + uTime * 0.2));

          float wave2 = cos(d.x * 3.6 - uTime * 0.25 + d.z * 2.1);
          float band2 = exp(-pow((h - 0.18 - wave2 * 0.07) * 9.0, 2.0));
          vec3 aCol2 = mix(vec3(1.0, 0.84, 0.48), vec3(0.45, 0.88, 1.0), 0.5 + 0.5 * sin(d.x * 5.0));

          c += (aCol1 * band1 * curtain1 * 0.68 + aCol2 * band2 * 0.36) * auroraPower;
        }

        // Brief warm storm lightning sky glow (The Storm!)
        if (uLightning > 0.005) {
          c += vec3(1.0, 0.90, 0.68) * uLightning * 0.42 * smoothstep(-0.1, 0.5, h);
        }

        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  skyMesh = new THREE.Mesh(geo, mat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -1;
  scene.add(skyMesh);
}

// Dynamic 3-point biome-blended lighting
const hemiLight = new THREE.HemisphereLight('#a8e5ff', '#ffa69a', 1.7);
scene.add(hemiLight);
const sun = new THREE.DirectionalLight('#fff2d4', 2.25);
sun.castShadow = true;
sun.shadow.mapSize.set(isTouchDevice ? 1024 : 2048, isTouchDevice ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 220 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.035;
scene.add(sun, sun.target);

const rimLight = new THREE.DirectionalLight('#ffb5cf', 0.58);
rimLight.position.set(40, 28, -30);
scene.add(rimLight);

// Smooth, fluffy dynamically-tinted clouds (fade away smoothly into total darkness in The Void!)
const CLOUD_N = 460;
const cloudData = [];
let cloudMesh = null;
const cloudUniforms = {
  topCol: { value: new THREE.Color('#ffffff') },
  botCol: { value: new THREE.Color('#f4cfc3') },
  sunDir: { value: new THREE.Vector3(-0.38, 0.80, 0.46).normalize() },
  fogCol: { value: FOG },
  uAlpha: { value: 1.0 },
};
{
  const geo = new THREE.SphereGeometry(1, 16, 12);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: cloudUniforms,
    vertexShader: `
      varying vec3 vN;
      varying float vDepth;
      void main() {
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalize(mat3(instanceMatrix) * normal);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 topCol; uniform vec3 botCol; uniform vec3 sunDir; uniform vec3 fogCol; uniform float uAlpha;
      varying vec3 vN;
      varying float vDepth;
      void main() {
        if (uAlpha < 0.02) discard;
        float yMix = smoothstep(-0.55, 0.25, vN.y);
        float l = smoothstep(-0.35, 0.55, dot(normalize(vN), sunDir));
        vec3 col = mix(botCol, topCol, clamp(yMix * 0.72 + l * 0.38, 0.0, 1.0));
        float fogF = smoothstep(200.0, 560.0, vDepth);
        gl_FragColor = vec4(mix(col, fogCol, fogF * 0.58), uAlpha);
      }`,
  });
  cloudMesh = new THREE.InstancedMesh(geo, mat, CLOUD_N);
  cloudMesh.frustumCulled = false;
  let i = 0;
  while (i < CLOUD_N) {
    const high = Math.random() < 0.34;
    const sideBias = high
      ? (Math.random() < 0.5 ? -1 : 1) * (28 + Math.random() * 145)
      : (Math.random() < 0.65 ? (Math.random() < 0.5 ? -1 : 1) * (24 + Math.random() * 210) : (Math.random() - 0.5) * 360);
    const cz = -140 + Math.random() * 940;
    const cy = high ? 24 + Math.random() * 44 : -58 - Math.random() * 34;
    const sc = high ? (4.8 + Math.random() * 6.5) : (7.5 + Math.random() * 11);
    // Sculpted cumulus cloud cluster: big central dome + flanking smaller soft puffs aligned on a soft flat base!
    const template = [
      [0, 0.38, 0, 1.05, 0.88, 0.92],
      [-1.05, 0.04, 0.12, 0.76, 0.62, 0.72],
      [1.08, 0.06, -0.1, 0.72, 0.60, 0.70],
      [-0.45, 0.15, 0.65, 0.64, 0.54, 0.62],
      [0.52, 0.12, -0.58, 0.62, 0.52, 0.60],
    ];
    for (let k = 0; k < template.length && i < CLOUD_N; k++, i++) {
      const [ox, oy, oz, sx, sy, sz] = template[k];
      cloudData.push({
        x: sideBias + ox * sc,
        y: cy + oy * sc,
        z: cz + oz * sc,
        sx: sx * sc, sy: sy * sc, sz: sz * sc,
      });
    }
  }
  scene.add(cloudMesh);
}
const _cm = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _cp = new THREE.Vector3(), _cs = new THREE.Vector3();
function updateClouds(focusZ) {
  const minZ = focusZ - 200, span = 960;
  for (let i = 0; i < cloudData.length; i++) {
    const c = cloudData[i];
    let z = c.z;
    while (z < minZ) z += span;
    while (z > minZ + span) z -= span;
    c.z = z;
    _cp.set(c.x, c.y, z);
    _cs.set(c.sx, c.sy, c.sz);
    _cm.compose(_cp, _cq, _cs);
    cloudMesh.setMatrixAt(i, _cm);
  }
  cloudMesh.instanceMatrix.needsUpdate = true;
}

// 3D Target Reticle on grabbable surface (huge depth-perception boost in first person!)
const targetRing = new THREE.Group();
{
  const outer = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.66, 24),
    new THREE.MeshBasicMaterial({ color: '#6bff95', side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: true }),
  );
  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(0.16, 16),
    new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
  );
  targetRing.add(outer, dot);
  targetRing.userData.outer = outer;
  targetRing.visible = false;
  scene.add(targetRing);
}

// Comic Impact Sparks + Soft Cartoon Puff Particles!
const particles = [];
const puffGeo = new THREE.SphereGeometry(0.19, 8, 6);
const sparkGeo = new THREE.ConeGeometry(0.08, 0.72, 4);
sparkGeo.rotateX(Math.PI / 2);
const _sparkDir = new THREE.Vector3(), _sparkQ = new THREE.Quaternion(), _sparkZ = new THREE.Vector3(0, 0, 1);

function spawnPuff(pos, normal, color = '#fff7e8', count = 7) {
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 }));
    m.position.copy(pos);
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 9,
      (Math.random() - 0.25) * 9,
      (Math.random() - 0.5) * 9,
    );
    if (normal) vel.addScaledVector(normal, 4 + Math.random() * 5);
    scene.add(m);
    particles.push({ m, vel, age: 0, life: 0.34 + Math.random() * 0.24, spark: false });
  }
}

function spawnSparks(pos, normal, color = '#ffe566', count = 9) {
  for (let i = 0; i < count; i++) {
    const col = i % 2 === 0 ? color : '#ffffff';
    const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1.0 }));
    m.position.copy(pos);
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 20,
      (Math.random() - 0.35) * 20,
      (Math.random() - 0.5) * 20,
    );
    if (normal) vel.addScaledVector(normal, 8 + Math.random() * 9);
    _sparkDir.copy(vel).normalize();
    _sparkQ.setFromUnitVectors(_sparkZ, _sparkDir);
    m.quaternion.copy(_sparkQ);
    scene.add(m);
    particles.push({ m, vel, age: 0, life: 0.22 + Math.random() * 0.16, spark: true });
  }
}

function spawnExplosion(pos) {
  // Punchy cartoon fireball ring + shockwave + sparks (keeps forward sightline clear so you can grab a rock!)
  const colors = ['#ffffff', '#fff275', '#ff9f1c', '#ff4d2e', '#ff6b35', '#ffd166'];
  for (let i = 0; i < 30; i++) {
    const col = colors[i % colors.length];
    const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.94 }));
    const th = (i / 30) * Math.PI * 2 + Math.random() * 0.35;
    const rad = 1.2 + Math.random() * 1.4;
    m.position.set(pos.x + Math.cos(th) * rad, pos.y + Math.sin(th) * rad, pos.z + (Math.random() - 0.5) * 2.5);
    const spd = 12 + Math.random() * 24;
    const vel = new THREE.Vector3(Math.cos(th) * spd, Math.sin(th) * spd + 3, (Math.random() - 0.3) * 16);
    scene.add(m);
    particles.push({ m, vel, age: 0, life: 0.45 + Math.random() * 0.35, spark: false, big: 1.5 + Math.random() * 1.7 });
  }
  spawnSparks(pos, null, '#ffe35c', 26);
  spawnSparks(pos, null, '#ff5238', 18);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.55, 24),
    new THREE.MeshBasicMaterial({ color: '#ffd166', side: THREE.DoubleSide, transparent: true, opacity: 0.92 }),
  );
  ring.position.copy(pos);
  ring.lookAt(camera.position);
  scene.add(ring);
  particles.push({ m: ring, vel: new THREE.Vector3(), age: 0, life: 0.44, ring: true });
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) {
      scene.remove(p.m);
      if (p.ring) p.m.geometry.dispose();
      p.m.material.dispose();
      particles.splice(i, 1);
      continue;
    }
    const u = 1 - p.age / p.life;
    if (p.ring) {
      const s = 1 + (1 - u) * 18;
      p.m.scale.setScalar(s);
      p.m.material.opacity = u * 0.92;
      continue;
    }
    if (!p.spark) p.vel.y -= (p.big ? 6 : 14) * dt;
    else p.vel.multiplyScalar(1 - Math.min(0.9, dt * 4.5));
    p.m.position.addScaledVector(p.vel, dt);
    p.m.scale.setScalar(p.spark ? (0.4 + u * 1.15) : (u * (p.big || 1.18)));
    p.m.material.opacity = u;
  }
}

// Reusable atmosphere state & ambient biome particle system (rain in Storm, leaves/fireflies in Temples, stardust in Beyond, ash in Void!)
const atmoState = {
  skyTop: new THREE.Color(), skyMid: new THREE.Color(), skyHorizon: new THREE.Color(), skyBot: new THREE.Color(),
  sunCol: new THREE.Color(), fogCol: new THREE.Color(), hemiSky: new THREE.Color(), hemiGround: new THREE.Color(),
  dirCol: new THREE.Color(), rimCol: new THREE.Color(), cloudTop: new THREE.Color(), cloudBot: new THREE.Color(),
  sunPower: 0.84, starPower: 0, auroraPower: 0, fogNear: 135, fogFar: 520,
  hemiInt: 1.7, dirInt: 2.25, rimInt: 0.58, cloudAlpha: 1, biomeIndex: 0, biome: BIOMES[0],
};
let stormFlash = 0;
let nextStormFlash = 3.5;

const AMB_N = 90;
const ambPos = new Float32Array(AMB_N * 3);
const ambVel = [];
const ambGeo = new THREE.BufferGeometry();
for (let i = 0; i < AMB_N; i++) {
  ambPos[i * 3] = (Math.random() - 0.5) * 70;
  ambPos[i * 3 + 1] = (Math.random() - 0.5) * 45;
  ambPos[i * 3 + 2] = (Math.random() - 0.5) * 70;
  ambVel.push({ vx: (Math.random() - 0.5) * 2, vy: -1 - Math.random() * 2, vz: (Math.random() - 0.5) * 2, phase: Math.random() * 6.28 });
}
ambGeo.setAttribute('position', new THREE.BufferAttribute(ambPos, 3));
// Soft round motes instead of hard square points
const moteTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.85)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
})();
const ambMat = new THREE.PointsMaterial({ map: moteTex, color: '#ffe599', size: 0.45, transparent: true, opacity: 0.0, depthWrite: false });
const ambPoints = new THREE.Points(ambGeo, ambMat);
ambPoints.frustumCulled = false;
scene.add(ambPoints);

function updateAtmosphereAndWeather(focusPos, dt, nowSec) {
  sampleAtmosphere(focusPos.z, atmoState);
  skyUniforms.top.value.copy(atmoState.skyTop);
  skyUniforms.midSky.value.copy(atmoState.skyMid);
  skyUniforms.horizon.value.copy(atmoState.skyHorizon);
  skyUniforms.bot.value.copy(atmoState.skyBot);
  skyUniforms.sunCol.value.copy(atmoState.sunCol);
  skyUniforms.sunPower.value = atmoState.sunPower;
  skyUniforms.starPower.value = atmoState.starPower;
  skyUniforms.auroraPower.value = atmoState.auroraPower;
  skyUniforms.uTime.value = nowSec;

  // Occasional warm lightning flash in The Storm
  if (atmoState.biome.id === 'storm') {
    nextStormFlash -= dt;
    if (nextStormFlash <= 0) {
      stormFlash = 1.0;
      nextStormFlash = 3.5 + Math.random() * 5.0;
    }
  }
  stormFlash = Math.max(0, stormFlash - dt * 3.8);
  skyUniforms.uLightning.value = stormFlash;

  FOG.copy(atmoState.fogCol);
  scene.fog.color.copy(FOG);
  scene.fog.near = atmoState.fogNear;
  scene.fog.far = atmoState.fogFar;

  hemiLight.color.copy(atmoState.hemiSky);
  hemiLight.groundColor.copy(atmoState.hemiGround);
  hemiLight.intensity = atmoState.hemiInt + stormFlash * 0.45;
  sun.color.copy(atmoState.dirCol);
  sun.intensity = atmoState.dirInt + stormFlash * 0.8;
  rimLight.color.copy(atmoState.rimCol);
  rimLight.intensity = atmoState.rimInt;

  cloudUniforms.topCol.value.copy(atmoState.cloudTop);
  cloudUniforms.botCol.value.copy(atmoState.cloudBot);
  cloudUniforms.uAlpha.value = atmoState.cloudAlpha;
  cloudMesh.visible = atmoState.cloudAlpha > 0.03;

  // Ambient biome weather motes around player
  const fx = atmoState.biome.ambientFx;
  if (fx === 'none') {
    ambMat.opacity = 0;
    ambPoints.visible = false;
  } else {
    ambPoints.visible = true;
    if (fx === 'rain') { ambMat.color.set('#c4f1ff'); ambMat.size = 0.44; ambMat.opacity = 0.80; }
    else if (fx === 'leaves') { ambMat.color.set('#ffb84d'); ambMat.size = 0.62; ambMat.opacity = 0.88; }
    else if (fx === 'stardust') { ambMat.color.set('#a8f4ff'); ambMat.size = 0.64; ambMat.opacity = 0.86; }
    else if (fx === 'sparks') { ambMat.color.set('#ff80d5'); ambMat.size = 0.52; ambMat.opacity = 0.72; }
    else { ambMat.color.set('#b79cff'); ambMat.size = 0.45; ambMat.opacity = 0.62; } // void ash

    const arr = ambGeo.attributes.position.array;
    const fxPos = focusPos.x, fyPos = focusPos.y, fzPos = focusPos.z;
    for (let i = 0; i < AMB_N; i++) {
      const v = ambVel[i];
      const i3 = i * 3;
      if (fx === 'rain') {
        arr[i3] -= 6 * dt;
        arr[i3 + 1] -= 42 * dt;
      } else if (fx === 'leaves') {
        arr[i3] += Math.sin(nowSec * 1.8 + v.phase) * 2.5 * dt;
        arr[i3 + 1] -= 2.2 * dt;
        arr[i3 + 2] += Math.cos(nowSec * 1.4 + v.phase) * 1.8 * dt;
      } else {
        arr[i3] += Math.sin(nowSec * 0.9 + v.phase) * 1.2 * dt;
        arr[i3 + 1] += Math.cos(nowSec * 1.1 + v.phase) * 0.9 * dt;
      }
      // Wrap smoothly inside a 64m box around camera
      if (arr[i3] < fxPos - 32) arr[i3] += 64; else if (arr[i3] > fxPos + 32) arr[i3] -= 64;
      if (arr[i3 + 1] < fyPos - 22) arr[i3 + 1] += 44; else if (arr[i3 + 1] > fyPos + 22) arr[i3 + 1] -= 44;
      if (arr[i3 + 2] < fzPos - 32) arr[i3 + 2] += 64; else if (arr[i3 + 2] > fzPos + 32) arr[i3 + 2] -= 64;
    }
    ambGeo.attributes.position.needsUpdate = true;
  }
}

const world = new World(scene);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// =====================================================================
// State
// =====================================================================
const LS = (k, d) => { try { const v = localStorage.getItem('swung_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
const SS = (k, v) => { try { localStorage.setItem('swung_' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } };

function getSessionUid() {
  try {
    let id = sessionStorage.getItem('swung_tab_uid');
    if (!id) { id = uid(); sessionStorage.setItem('swung_tab_uid', id); }
    return id;
  } catch (e) { return uid(); }
}

const savedSettings = LS('settings', null);
const S = {
  mode: 'menu',
  gameMode: 'endless', // 'endless' | 'tag' | 'challenge'
  myUid: getSessionUid(),
  profile: LS('profile', null) || { name: randomName(), color: COLORS[0], hat: 'duck' },
  settings: Object.assign({
    sens: 1, vol: 0.7, musicVol: 0.55, invertY: false, invertTilt: false,
    hideBest: false, moveMode: 'stick', moveModeExplicit: false, swapTouch: false, touch: isTouchDevice,
  }, savedSettings || {}),
  touchExplicit: !!(savedSettings && Object.prototype.hasOwnProperty.call(savedSettings, 'touch')),
  bestDist: Number(LS('bestDist', 0)) || 0,
  chalBestMs: Number(LS('chalBestMs', 0)) || 0,
  achievements: Object.assign({}, LS('achievements', null) || {}),
  stats: Object.assign({ voidFalls: 0 }, LS('stats', null) || {}),
  sessionHonks: 0,
  sessionRocketRides: 0,
  runBoings: 0,
  doubleHangT: 0,
  hyperSpeedDist: 0,
  hyperGraceT: 0,
  flowSpeedDist: 0,
  flowGraceT: 0,
  alwaysHeldStartZ: null,
  prevEndlessZ: 0,
  speedHist: [],
  haltSuppressUntil: 0,
  portalCooldownUntil: 0,
  tagWonAnnounced: false,
  runStartBest: Number(LS('bestDist', 0)) || 0,
  runBeatBest: false,
  runDist: 0,
  runMaxDist: 0,
  runStageIdx: 0,
  runMaxStageIdx: 0,
  leaderUid: null,
  tag: { crownUid: null, immuneUid: null, immuneUntil: 0, scores: {}, scoreboard: [], freezeUntil: 0, wasFrozen: false },
  hns: { phase: 'lobby', hideTime: 30, gameTime: 180, phaseEndLocal: 0, seekerUid: null, caught: {}, readyUids: [], winner: null, scoreboard: [] },
  chal: { cp: 0, deaths: 0, startTime: 0, finished: false, finishMs: 0, prevPos: new THREE.Vector3() },
  players: new Map(),
  hostUid: null,
  seed: 424242,
  migratingUntil: 0,
  room: null,
};

// Upgrade legacy saved settings that inherited the old 'tilt' default to the original joystick-walk default
if (!S.settings.moveModeExplicit) S.settings.moveMode = 'stick';
// Backfill Challenge Clear unlock for players who already conquered the gauntlet before v7.8.0!
if (S.chalBestMs > 0 && !S.achievements.challenge_clear) {
  S.achievements.challenge_clear = true;
  SS('achievements', S.achievements);
}

function enforceProfileUnlocks() {
  let changed = false;
  if (!COLORS.includes(S.profile.color) || !isColorUnlocked(S.profile.color, S.bestDist, S.achievements)) {
    S.profile.color = COLORS[0];
    changed = true;
  }
  if (!HATS.some(h => h[0] === S.profile.hat) || !isHatUnlocked(S.profile.hat, S.bestDist, S.achievements)) {
    S.profile.hat = 'duck';
    changed = true;
  }
  if (changed) SS('profile', S.profile);
}
enforceProfileUnlocks();

// =====================================================================
// Secret Achievement Unlock Celebration Queue
// =====================================================================
const achQueue = [];
let achBannerActive = false;
function pumpAchBanner() {
  if (achBannerActive || !achQueue.length) return;
  achBannerActive = true;
  const item = achQueue.shift();
  const el = $('achBanner');
  if (el) {
    const iconsEl = $('achBannerIcons');
    const titleEl = $('achBannerTitle');
    const subEl = $('achBannerSub');
    if (iconsEl) {
      let html = '';
      if (item.col) html += `<span class="ach-dot" style="background:${item.col.hex}"></span>`;
      if (item.hat) html += `<span class="ach-hat">${item.hat.icon}</span>`;
      iconsEl.innerHTML = html || '<span class="ach-hat">🏆</span>';
    }
    if (titleEl) titleEl.textContent = item.title;
    if (subEl) subEl.textContent = item.sub;
    el.classList.remove('hidden');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  }
  setTimeout(() => {
    if (el) el.classList.add('hidden');
    achBannerActive = false;
    pumpAchBanner();
  }, 4200);
}

function unlockAchievement(achId) {
  const ach = ACHIEVEMENT_MAP[achId];
  if (!ach || S.achievements[achId]) return false;
  S.achievements[achId] = true;
  SS('achievements', S.achievements);
  const col = COLOR_ITEMS.find(c => c.achId === achId);
  const hat = HAT_ITEMS.find(h => h.achId === achId);
  const parts = [];
  if (col) parts.push(col.name);
  if (hat) parts.push(`${hat.icon} ${hat.name}`);
  const rewardText = parts.length ? `Unlocked ${parts.join(' & ')}` : ach.how;
  sfx.achievementUnlock();
  addFeed(`✨ Mystery Unlock: <b>${escapeHtml(ach.title)}</b> — ${escapeHtml(rewardText)}!`);
  achQueue.push({ title: ach.title, sub: rewardText, col, hat });
  pumpAchBanner();
  if (typeof appearance !== 'undefined' && appearance) {
    appearance.updateMenuSummary();
    if (appearance.isOpen) appearance.render();
  }
  return true;
}

world.setBestMarker(S.bestDist);

const net = new Net();
const local = new LocalPlayer(world);
local.myUid = S.myUid;
let myAvatar = null;
let myAvatarKey = '';
function rebuildMyAvatar(overrideProfile = null) {
  const prof = overrideProfile || S.profile;
  myAvatarKey = `${prof.name}|${prof.color}|${prof.hat}`;
  if (myAvatar) myAvatar.dispose();
  myAvatar = new Avatar(scene, prof, true);
  myAvatar.setFirstPerson(S.mode === 'play');
  if (typeof syncBestAndCrown === 'function') syncBestAndCrown(true);
}
rebuildMyAvatar();
local.teleport(world.spawnPoint());

const cam = {
  yaw: 0, pitch: 0.06, roll: 0,
  yawVel: 0, pitchVel: 0,
  aspect: window.innerWidth / Math.max(1, window.innerHeight),
  pos: new THREE.Vector3(0, 2.3, 0),
  fwd: new THREE.Vector3(0, 0, 1),
  right: new THREE.Vector3(-1, 0, 0),
  up: new THREE.Vector3(0, 1, 0),
  fov: 80, shake: 0, dip: 0,
};
const aim = { point: null, normal: null, uid: null, dir: new THREE.Vector3(0, 0, 1), kind: null };

function getShoulderWorld(i, out = new THREE.Vector3()) {
  const s = i === 0 ? -1 : 1;
  return out.copy(cam.pos)
    .addScaledVector(cam.right, s * 0.56)
    .addScaledVector(cam.up, -0.46)
    .addScaledVector(cam.fwd, 0.12);
}

// =====================================================================
// Input
// =====================================================================
const input = new Input(canvas, {
  active: () => S.mode === 'play' && $('pause').classList.contains('hidden'),
  onWire: (i, down) => {
    if (S.mode !== 'play') return;
    if (down) {
      if (local.frozen) return;
      const origin = getShoulderWorld(i);
      local.fire(i, aim, origin);
    } else {
      local.release(i);
    }
  },
  onHonk: down => doHonk(down),
  onPause: () => openPause(),
  onReset: () => resetRun(false),
  onToast: (msg, ms) => toast(msg, ms),
  onLockChange: locked => {
    if (S.mode !== 'play' || input.touchMode) return;
    $('clickToPlay').classList.toggle('hidden', locked);
    if (!locked && pauseArmed) openPause();
    if (locked) pauseArmed = true;
  },
});
let pauseArmed = false;

function applyTouchLayout() {
  const mode = S.settings.moveMode === 'tilt' ? 'tilt' : 'stick';
  const swap = !!S.settings.swapTouch;
  S.settings.moveMode = mode;
  S.settings.swapTouch = swap;
  input.setTouchConfig({ moveMode: mode, swapTouch: swap });
  $('btnWalkTilt').classList.toggle('is-active', mode === 'tilt');
  $('btnWalkStick').classList.toggle('is-active', mode === 'stick');
  $('btnSideLeft').classList.toggle('is-active', !swap);
  $('btnSideRight').classList.toggle('is-active', swap);
  $('invertTiltRow').classList.toggle('hidden', mode === 'stick');
  $('walkModeHint').textContent = mode === 'stick'
    ? 'Joystick walks · Drag screen to aim'
    : 'Tilt phone to walk · Stick or drag to aim';
}

function applyTouchMode() {
  input.touchMode = !!S.settings.touch;
  document.body.classList.toggle('touch', input.touchMode);
  $('touch').classList.toggle('hidden', !(input.touchMode && S.mode === 'play'));
  $('btnPauseMobile').classList.toggle('hidden', !input.touchMode);
  $('forceTouch').checked = input.touchMode;
  applyTouchLayout();
}
window.addEventListener('touchstart', () => {
  if (!S.touchExplicit && !S.settings.touch) {
    S.settings.touch = true;
    applyTouchMode();
    if (S.mode === 'play') $('clickToPlay').classList.add('hidden');
  }
}, { passive: true });

// =====================================================================
// Menu UI & Change Appearance Screen
// =====================================================================
const appearance = new AppearanceUI({
  getBest: () => S.bestDist,
  getAchievements: () => S.achievements,
  getProfile: () => S.profile,
  onEquip: (color, hat) => {
    S.profile.color = color;
    S.profile.hat = hat;
    saveProfile();
  },
  onPreview: (color, hat) => {
    rebuildMyAvatar({ name: S.profile.name, color, hat });
  },
  onClickSfx: () => { initAudio(); sfx.click(); },
  onLockedSfx: () => { initAudio(); sfx.locked(); },
  onClose: () => {
    $('menu').classList.remove('hidden');
  },
});

const MODE_META = {
  endless: {
    desc: 'Swing endlessly through 7 realms as far as you can!',
    soloSub: 'instant endless run',
    quickSub: 'public endless lobby',
  },
  tag: {
    desc: 'Crown Tag — hold the 👑 for +1 pt/sec! Fall with 👑 = 10s freeze.',
    soloSub: 'explore the tag sphere arena',
    quickSub: 'public multiplayer tag lobby',
  },
  challenge: {
    desc: '10 hand-crafted precision stages with hazard traps & checkpoint islands!',
    soloSub: '10-stage precision gauntlet',
    quickSub: 'race friends through all 10 stages',
  },
  hideseek: {
    desc: 'Pitch-black Void stealth! Touch the purple crystal to start — hide in the dark or hunt everyone down!',
    soloSub: 'explore the Void hide & seek island',
    quickSub: 'public multiplayer hide & seek lobby',
  },
};

function selectGameMode(gm) {
  S.gameMode = (gm === 'tag' || gm === 'challenge' || gm === 'hideseek') ? gm : 'endless';
  const meta = MODE_META[S.gameMode];
  for (const btn of document.querySelectorAll('#modePicker .mode-btn')) {
    btn.classList.toggle('is-active', btn.dataset.mode === S.gameMode);
  }
  $('modeDesc').textContent = meta.desc;
  $('btnSoloSub').textContent = meta.soloSub;
  $('btnQuickSub').textContent = meta.quickSub;
}
for (const btn of document.querySelectorAll('#modePicker .mode-btn')) {
  btn.onclick = () => { initAudio(); sfx.click(); selectGameMode(btn.dataset.mode); };
}

function formatTime(ms) {
  const sec = Math.max(0, ms / 1000);
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, '0');
  return `${m}:${s}`;
}

function buildMenu() {
  enforceProfileUnlocks();
  $('nameInput').value = S.profile.name;
  appearance.updateMenuSummary();
  selectGameMode(S.gameMode);
}
function saveProfile() {
  S.profile.name = ($('nameInput').value || '').trim().slice(0, 16) || randomName();
  enforceProfileUnlocks();
  SS('profile', S.profile);
  rebuildMyAvatar();
  appearance.updateMenuSummary();
}
$('nameInput').addEventListener('change', () => saveProfile());
$('nameDice').onclick = () => { initAudio(); $('nameInput').value = randomName(); saveProfile(); sfx.click(); };
$('btnAppearance').onclick = () => {
  initAudio(); sfx.click(); saveProfile();
  $('menu').classList.add('hidden');
  appearance.open();
};
$('codeInput').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
$('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnJoin').click(); });

function startSolo() {
  initAudio(); sfx.click(); saveProfile();
  if (S.settings.moveMode !== 'stick') input.enableTilt(true);
  net.leave(true);
  net.startOffline();
  enterGame({ role: 'host', room: 'SOLO', isPublic: false, slot: 0, welcome: null });
}
$('btnSolo').onclick = startSolo;
$('btnQuick').onclick = () => { if (S.settings.moveMode !== 'stick') input.enableTilt(true); startMatch('public'); };
$('btnCreate').onclick = () => { if (S.settings.moveMode !== 'stick') input.enableTilt(true); startMatch('host', randomCode()); };
$('btnJoin').onclick = () => {
  const c = $('codeInput').value.trim().toUpperCase();
  if (c.length < 3) { toast('Type the room code your friend sent you'); $('codeInput').focus(); return; }
  if (S.settings.moveMode !== 'stick') input.enableTilt(true);
  if (c === 'PUBLIC' || c === 'PLAY') startMatch('public');
  else startMatch('join', c);
};
$('btnCancelConnect').onclick = () => { net.leave(true); S.mode = 'menu'; showScreen('menu'); };
$('btnOffline').onclick = () => { net.leave(true); net.startOffline(); enterGame({ role: 'host', room: 'SOLO', isPublic: false, slot: 0, welcome: null }); };

function showScreen(name) {
  for (const id of ['menu', 'connecting', 'pause']) $(id).classList.add('hidden');
  if (name) $(name).classList.remove('hidden');
}

function toast(msg, ms = 2600) {
  const t = $('toast');
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.tm);
  toast.tm = setTimeout(() => t.classList.add('hidden'), ms);
}

// =====================================================================
// Connecting & Room Lifecycle
// =====================================================================
async function startMatch(action, roomCode = null, autoInvited = false) {
  if (!autoInvited) { initAudio(); sfx.click(); }
  saveProfile();
  S.mode = 'connecting';
  showScreen('connecting');
  $('btnOffline').classList.add('hidden');
  $('connectText').textContent = autoInvited ? `Joining invited lobby ${roomCode || ''}…` : 'Connecting…';
  const offlineHint = setTimeout(() => { if (S.mode === 'connecting') $('btnOffline').classList.remove('hidden'); }, 4000);
  const statusCb = txt => { if (S.mode === 'connecting') $('connectText').textContent = txt; };
  try {
    let res;
    if (action === 'public') {
      res = await net.joinPublic(S.myUid, S.profile, S.bestDist, statusCb, S.gameMode);
    } else if (action === 'host') {
      res = await net.hostRoom(roomCode, S.myUid, { isPublic: false, gameMode: S.gameMode, statusCb });
    } else {
      res = await net.joinRoom(roomCode, S.myUid, S.profile, S.bestDist, statusCb);
    }
    clearTimeout(offlineHint);
    enterGame(res);
  } catch (err) {
    clearTimeout(offlineHint);
    if (err && err.message === 'cancelled') return;
    $('connectText').textContent = '😵 ' + (err && err.message ? err.message : 'Connection failed') + '\nTry again, or play solo.';
    $('btnOffline').classList.remove('hidden');
  }
}

function applyHnsPhysicsLimits() {
  if (S.gameMode !== 'hideseek') return;
  const iAmSeeker = !!S.hns.seekerUid && S.hns.seekerUid === S.myUid;
  if (iAmSeeker) {
    local.maxSpeed = HNS_SEEKER_MAX_SPEED;
    local.maxReach = HNS_SEEKER_MAX_REACH;
    local.reachMaxSpeed = HOOK_RANGE_MAX_SPEED;
  } else {
    local.maxSpeed = HNS_HIDER_MAX_SPEED;
    local.maxReach = HNS_HIDER_MAX_REACH;
    local.reachMaxSpeed = HNS_HIDER_MAX_SPEED;
  }
}

function getHnsEffectiveProfile(u, baseProf) {
  if (S.gameMode !== 'hideseek') return { name: baseProf.name, color: baseProf.color, hat: baseProf.hat, stealth: false };
  if (S.hns.seekerUid && u === S.hns.seekerUid) {
    return { name: baseProf.name, color: baseProf.color, hat: baseProf.hat, stealth: false };
  }
  const caughtCol = S.hns.caught && S.hns.caught[u];
  if (caughtCol) {
    return { name: baseProf.name, color: caughtCol, hat: 'none', stealth: false };
  }
  const inPlay = S.hns.phase === 'hiding' || S.hns.phase === 'seeking';
  return { name: baseProf.name, color: '#000000', hat: 'none', stealth: inPlay };
}

function syncHideSeekAvatars() {
  if (S.mode !== 'play') return;
  const myEff = getHnsEffectiveProfile(S.myUid, S.profile);
  const wantMyKey = `${myEff.name}|${myEff.color}|${myEff.hat}`;
  if (wantMyKey !== myAvatarKey) {
    rebuildMyAvatar({ name: myEff.name, color: myEff.color, hat: myEff.hat });
  }
  if (myAvatar) myAvatar.setStealth(myEff.stealth);
  for (const p of S.players.values()) {
    const eff = getHnsEffectiveProfile(p.uid, p.profile);
    const wantKey = `${eff.name}|${eff.color}|${eff.hat}`;
    if (p.avatarKey !== wantKey) {
      p.avatar.dispose();
      p.avatar = new Avatar(scene, { name: eff.name, color: eff.color, hat: eff.hat }, false);
      p.avatarKey = wantKey;
    }
    p.avatar.setStealth(eff.stealth);
  }
}

function applyGameModeUI() {
  const gm = S.gameMode;
  document.body.classList.toggle('mode-endless', gm === 'endless');
  document.body.classList.toggle('mode-tag', gm === 'tag');
  document.body.classList.toggle('mode-challenge', gm === 'challenge');
  document.body.classList.toggle('mode-hideseek', gm === 'hideseek');
  document.body.classList.toggle('has-crown', gm === 'tag' && S.tag.crownUid === S.myUid);

  if (gm === 'hideseek') {
    applyHnsPhysicsLimits();
  } else {
    local.maxSpeed = gm === 'tag' ? TAG_MAX_SPEED : (gm === 'challenge' ? CHALLENGE_MAX_SPEED : 105);
    local.maxReach = gm === 'tag' ? TAG_MAX_REACH : HOOK_RANGE_MAX;
    local.reachMaxSpeed = gm === 'tag' ? TAG_MAX_SPEED : HOOK_RANGE_MAX_SPEED;
  }

  $('tagScoreboard').classList.toggle('hidden', gm !== 'tag');
  $('hnsScoreboard').classList.toggle('hidden', gm !== 'hideseek');
  $('distNum').style.color = '';
  if (gm !== 'tag') $('crownPointer').classList.add('hidden');
  if (gm !== 'hideseek') $('hnsBlindfold').classList.add('hidden');

  // Pause menu context-aware buttons
  $('btnNewCourse').classList.toggle('hidden', gm !== 'endless');
  $('btnRestartAll').classList.toggle('hidden', gm !== 'challenge');
  $('btnRestart').textContent = gm === 'challenge'
    ? '↺ Retry Checkpoint (R)'
    : ((gm === 'tag' || gm === 'hideseek') ? '↺ Respawn at Center (R)' : '↺ Restart from 0m (R)');
}

function enterGame(res) {
  const room = res.room;
  S.room = room;
  S.mode = 'play';
  if (res.welcome && res.welcome.gameMode) {
    S.gameMode = res.welcome.gameMode;
  }
  S.tag = { crownUid: null, immuneUid: null, immuneUntil: 0, scores: {}, scoreboard: [], freezeUntil: 0, wasFrozen: false };
  S.tagWonAnnounced = false;
  S.sessionRocketRides = 0;
  S.hyperSpeedDist = 0;
  S.hyperGraceT = 0;
  S.flowSpeedDist = 0;
  S.flowGraceT = 0;
  S.alwaysHeldStartZ = null;
  S.prevEndlessZ = 0;
  S.speedHist = [];
  S.haltSuppressUntil = performance.now() + 700;
  S.portalCooldownUntil = 0;
  S.hns = { phase: 'lobby', hideTime: 30, gameTime: 180, phaseEndLocal: 0, seekerUid: null, caught: {}, readyUids: [], winner: null, scoreboard: [] };
  document.body.classList.remove('has-crown', 'is-frozen');
  $('crownPointer').classList.add('hidden');
  $('hnsBlindfold').classList.add('hidden');
  local.frozen = false;
  S.chal = { cp: 0, deaths: 0, startTime: performance.now(), finished: false, finishMs: 0, prevPos: new THREE.Vector3() };
  showScreen(null);
  $('hud').classList.remove('hidden');
  const pubTag = S.gameMode === 'tag' ? 'TAG' : (S.gameMode === 'challenge' ? 'CHALLENGE' : (S.gameMode === 'hideseek' ? 'HIDE & SEEK' : 'PUBLIC'));
  $('roomCode').textContent = res.isPublic ? `${pubTag} #${res.slot || 1}` : room;
  document.body.classList.toggle('solo', room === 'SOLO');
  myAvatar.setFirstPerson(true);
  applyTouchMode();
  input.recenterTilt();
  pauseArmed = false;
  if (!input.touchMode) { $('clickToPlay').classList.remove('hidden'); input.requestLock(); }
  if (net.isHost) {
    hostInit();
    sendHello();
  }
  applyGameModeUI();
  syncHideSeekAvatars();
  resetRun(false, true);
  if (res.welcome) {
    handleWelcome(res.welcome);
  }
  try { history.replaceState(null, '', location.pathname + (room !== 'SOLO' ? '?room=' + encodeURIComponent(room) : '')); } catch (e) { /* ignore */ }
  setTimeout(() => $('controlsHint').style.opacity = '0', 16000);
  const label = escapeHtml($('roomCode').textContent);
  if (net.offline) {
    addFeed(S.gameMode === 'tag'
      ? '🏷️ TAG Sphere Arena — practice swinging or join multiplayer!'
      : (S.gameMode === 'challenge'
        ? '⚡ CHALLENGE GAUNTLET — reach Stage 10 without touching red traps!'
        : (S.gameMode === 'hideseek'
          ? '👁️ HIDE & SEEK — slap −/+ timers & touch the Purple Crystal to start!'
          : 'Endless course ready — swing as far as you can!')));
  } else {
    const modeTag = S.gameMode === 'tag' ? 'TAG' : (S.gameMode === 'challenge' ? 'CHALLENGE' : (S.gameMode === 'hideseek' ? 'HIDE & SEEK' : 'ENDLESS'));
    addFeed(net.isHost
      ? `Hosting <b>${modeTag} · ${label}</b> — share invite link or code <b>${escapeHtml(room)}</b>!`
      : `Joined <b>${modeTag} · ${label}</b>!`);
  }
}

function sendHello() {
  net.toHost({ t: 'hello', uid: S.myUid, profile: S.profile, best: S.bestDist }, S.myUid);
}

function leaveRoom(notifyNet = true) {
  net.leave(notifyNet);
  for (const p of S.players.values()) p.avatar.dispose();
  S.players.clear();
  H.players.clear();
  S.mode = 'menu';
  S.room = null;
  S.hostUid = null;
  S.tag = { crownUid: null, immuneUid: null, immuneUntil: 0, scores: {}, scoreboard: [], freezeUntil: 0, wasFrozen: false };
  S.tagWonAnnounced = false;
  S.sessionRocketRides = 0;
  S.hyperSpeedDist = 0;
  S.hyperGraceT = 0;
  S.flowSpeedDist = 0;
  S.flowGraceT = 0;
  S.alwaysHeldStartZ = null;
  S.prevEndlessZ = 0;
  S.speedHist = [];
  S.haltSuppressUntil = performance.now() + 700;
  S.portalCooldownUntil = 0;
  S.hns = { phase: 'lobby', hideTime: 30, gameTime: 180, phaseEndLocal: 0, seekerUid: null, caught: {}, readyUids: [], winner: null, scoreboard: [] };
  document.body.classList.remove('mode-tag', 'mode-challenge', 'mode-hideseek', 'has-crown', 'is-frozen');
  $('crownPointer').classList.add('hidden');
  $('tagScoreboard').classList.add('hidden');
  $('hnsScoreboard').classList.add('hidden');
  $('hnsBlindfold').classList.add('hidden');
  rebuildMyAvatar(S.profile);
  myAvatar.setStealth(false);
  myAvatar.setFirstPerson(false);
  myAvatar.setVisible(true);
  local.frozen = false;
  local.maxSpeed = 105;
  local.maxReach = HOOK_RANGE_MAX;
  local.reachMaxSpeed = HOOK_RANGE_MAX_SPEED;
  if (world.gameMode !== 'endless') world.setMode('endless', S.seed);
  world.resetRocket();
  local.teleport(world.spawnPoint());
  $('hud').classList.add('hidden');
  $('touch').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('connecting').classList.add('hidden');
  $('feed').innerHTML = '';
  targetRing.visible = false;
  setWind(0);
  sfx.stopAllHonks();
  input.resetAll();
  if (document.pointerLockElement) document.exitPointerLock();
  buildMenu();
  showScreen('menu');
  try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
}

// When the host leaves or disconnects, cleanly kick everyone in that lobby back to the menu!
net.on('hostClosed', reason => {
  if (S.mode !== 'play' && S.mode !== 'connecting') return;
  leaveRoom(false);
  toast(reason || 'Host left — lobby closed.', 3800);
});

// =====================================================================
// HOST logic (shared course seed + Crown Tag referee + persistent scoreboard)
// =====================================================================
const H = {
  players: new Map(), scoreboard: new Map(), hnsBoard: new Map(), nextOrder: 0, seed: 424242, gameMode: 'endless',
  crownUid: null, tagImmuneUid: null, tagImmuneUntil: 0, crownScoreAcc: 0,
  hns: {
    phase: 'lobby', hideTime: 30, gameTime: 180, phaseEndAt: 0,
    seekerUid: null, caught: {}, readyUids: [], pastSeekers: new Set(),
    lastSeekerUid: null, winner: null, lastAdjBy: new Map(), soloHoldT: 0, hideScoreAcc: 0,
  },
};
net.getHostOccupancy = () => ({ count: Math.max(1, H.players.size), max: MAX_PLAYERS });

function hostInit() {
  H.players.clear();
  H.scoreboard.clear();
  H.hnsBoard.clear();
  H.nextOrder = 0;
  H.seed = Math.floor(100000 + Math.random() * 899999);
  H.gameMode = S.gameMode;
  H.crownUid = null;
  H.tagImmuneUid = null;
  H.tagImmuneUntil = 0;
  H.crownScoreAcc = 0;
  H.hns = {
    phase: 'lobby', hideTime: 30, gameTime: 180, phaseEndAt: 0,
    seekerUid: null, caught: {}, readyUids: [], pastSeekers: new Set(),
    lastSeekerUid: null, winner: null, lastAdjBy: new Map(), soloHoldT: 0, hideScoreAcc: 0,
  };
  S.seed = H.seed;
  world.time = 0;
  world.setMode(H.gameMode, H.seed);
}

function hostHnsBoardList() {
  return [...H.hnsBoard.values()].map(sb => ({
    uid: sb.uid, name: sb.name, color: sb.color,
    wins: Math.floor(sb.wins || 0), hideSec: Math.floor(sb.hideSec || 0),
    online: !!sb.online, order: sb.order,
  }));
}

function hostRegisterHnsBoard(fromUid, profile, order) {
  let sb = H.hnsBoard.get(fromUid);
  if (sb) {
    const rejoined = !sb.online;
    sb.name = profile.name;
    sb.color = profile.color;
    sb.online = true;
    return { sb, rejoined };
  }
  const norm = String(profile.name || '').trim().toLowerCase();
  if (norm) {
    for (const [oldUid, entry] of H.hnsBoard.entries()) {
      if (!entry.online && String(entry.name || '').trim().toLowerCase() === norm) {
        H.hnsBoard.delete(oldUid);
        entry.uid = fromUid;
        entry.name = profile.name;
        entry.color = profile.color;
        entry.online = true;
        H.hnsBoard.set(fromUid, entry);
        return { sb: entry, rejoined: true };
      }
    }
  }
  sb = { uid: fromUid, name: profile.name, color: profile.color, wins: 0, hideSec: 0, online: true, order };
  H.hnsBoard.set(fromUid, sb);
  return { sb, rejoined: false };
}

function hostHnsPayload() {
  const h = H.hns;
  return {
    t: 'hnsState',
    phase: h.phase,
    hideTime: h.hideTime,
    gameTime: h.gameTime,
    phaseRemMs: h.phaseEndAt ? Math.max(0, h.phaseEndAt - Date.now()) : 0,
    seekerUid: h.seekerUid,
    caught: Object.assign({}, h.caught),
    readyUids: [...h.readyUids],
    winner: h.winner,
    scoreboard: hostHnsBoardList(),
  };
}

function hostEndHnsRound(winnerSide) {
  const h = H.hns;
  if (h.phase === 'ended') return;
  h.phase = 'ended';
  h.winner = winnerSide;
  h.phaseEndAt = Date.now() + 5000;
  h.hideScoreAcc = 0;
  // Award +1 Win to the Seeker (if everyone was caught) OR to every surviving uncaught Hider!
  if (winnerSide === 'seeker' && h.seekerUid) {
    const sb = H.hnsBoard.get(h.seekerUid);
    if (sb) sb.wins = (sb.wins || 0) + 1;
  } else if (winnerSide === 'hiders') {
    for (const u of H.players.keys()) {
      if (u !== h.seekerUid && !h.caught[u]) {
        const sb = H.hnsBoard.get(u);
        if (sb) sb.wins = (sb.wins || 0) + 1;
      }
    }
  }
  net.toAll(hostHnsPayload());
}

function hostPickNextSeeker() {
  const uids = [...H.players.keys()];
  if (uids.length < 2) return null;
  // Fair random rotation: random player from those who haven't been Seeker yet in this cycle!
  let pool = uids.filter(u => !H.hns.pastSeekers.has(u));
  if (pool.length === 0) {
    H.hns.pastSeekers.clear();
    pool = uids.filter(u => u !== H.hns.lastSeekerUid);
    if (pool.length === 0) pool = uids;
  }
  const picked = pool[Math.floor(Math.random() * pool.length)];
  H.hns.pastSeekers.add(picked);
  H.hns.lastSeekerUid = picked;
  return picked;
}

function hostStartHnsRound() {
  const h = H.hns;
  const seeker = hostPickNextSeeker();
  h.seekerUid = seeker;
  h.caught = {};
  h.winner = null;
  h.readyUids = [];
  h.soloHoldT = 0;
  h.hideScoreAcc = 0;
  h.phase = 'hiding';
  h.phaseEndAt = Date.now() + h.hideTime * 1000;
  net.toAll(hostHnsPayload());
}

function hostResetHnsLobby(reasonMsg = null) {
  const h = H.hns;
  h.phase = 'lobby';
  h.seekerUid = null;
  h.caught = {};
  h.winner = null;
  h.readyUids = [];
  h.phaseEndAt = 0;
  h.soloHoldT = 0;
  h.hideScoreAcc = 0;
  net.toAll(Object.assign(hostHnsPayload(), { note: reasonMsg }));
}

function hostCatchHider(victimUid, reason = 'slap') {
  const h = H.hns;
  if (!net.isHost || H.gameMode !== 'hideseek' || h.phase !== 'seeking') return;
  if (!h.seekerUid || victimUid === h.seekerUid || !H.players.has(victimUid)) return;
  if (h.caught[victimUid]) return;
  const idx = Object.keys(h.caught).length;
  const col = BEYOND_COLORS[idx % BEYOND_COLORS.length];
  h.caught[victimUid] = col;
  const viaVoid = reason === 'void';
  net.toAll({ t: 'hnsCaught', victimUid, byUid: viaVoid ? null : h.seekerUid, color: col, viaVoid });

  // Check if ALL active non-seeker players have been caught!
  const remaining = [...H.players.keys()].filter(u => u !== h.seekerUid && !h.caught[u]);
  if (remaining.length === 0) {
    hostEndHnsRound('seeker');
    return;
  }
  net.toAll(hostHnsPayload());
}

function hostAdjustHnsTimer(fromUid, holdId) {
  const h = H.hns;
  if (!net.isHost || H.gameMode !== 'hideseek' || h.phase !== 'lobby') return;
  const nowMs = Date.now();
  const prevT = h.lastAdjBy.get(fromUid) || 0;
  if (nowMs - prevT < 240) return;
  h.lastAdjBy.set(fromUid, nowMs);
  if (holdId === HNS_HIDE_MINUS_ID) h.hideTime = Math.max(10, h.hideTime - 5);
  else if (holdId === HNS_HIDE_PLUS_ID) h.hideTime = Math.min(120, h.hideTime + 5);
  else if (holdId === HNS_GAME_MINUS_ID) h.gameTime = Math.max(60, h.gameTime - 30);
  else if (holdId === HNS_GAME_PLUS_ID) h.gameTime = Math.min(600, h.gameTime + 30);
  else return;
  net.toAll(hostHnsPayload());
}

function hostCheckHideSeek(dt) {
  if (!net.isHost || H.gameMode !== 'hideseek') return;
  const h = H.hns;
  const nowMs = Date.now();
  if (h.phase === 'lobby') {
    const ready = [];
    for (const [u, rec] of H.players.entries()) {
      const hooks = rec.state && rec.state.h;
      if (hooks && hooks.some(hk => hk[0] === 2 && hk[9] === HNS_CRYSTAL_ID)) {
        ready.push(u);
      }
    }
    const prevKey = h.readyUids.join(',');
    const nextKey = ready.join(',');
    h.readyUids = ready;
    if (H.players.size >= 2) {
      h.soloHoldT = 0;
      if (ready.length === H.players.size) {
        hostStartHnsRound();
        return;
      }
    } else if (H.players.size === 1) {
      if (ready.length === 1) {
        h.soloHoldT += dt;
        if (h.soloHoldT >= 1.1) {
          hostStartHnsRound();
          return;
        }
      } else {
        h.soloHoldT = 0;
      }
    }
    if (prevKey !== nextKey) {
      net.toAll(hostHnsPayload());
    }
  } else if (h.phase === 'hiding') {
    if (nowMs >= h.phaseEndAt) {
      h.phase = 'seeking';
      h.hideScoreAcc = 0;
      h.phaseEndAt = nowMs + h.gameTime * 1000;
      net.toAll(hostHnsPayload());
    }
  } else if (h.phase === 'seeking') {
    // Tick +1 second of hiding time for every active uncaught Hider!
    if (h.seekerUid && H.players.size >= 2) {
      h.hideScoreAcc += dt;
      if (h.hideScoreAcc >= 1.0) {
        const gained = Math.floor(h.hideScoreAcc);
        h.hideScoreAcc -= gained;
        let ticked = false;
        for (const u of H.players.keys()) {
          if (u !== h.seekerUid && !h.caught[u]) {
            const sb = H.hnsBoard.get(u);
            if (sb) { sb.hideSec = (sb.hideSec || 0) + gained; ticked = true; }
          }
        }
        if (ticked) net.toAll(hostHnsPayload());
      }
    }
    // Snapshot backup check for Seeker slapping/grabbing any uncaught Hider!
    if (h.seekerUid) {
      const sRec = H.players.get(h.seekerUid);
      if (sRec && sRec.state && sRec.state.h) {
        for (const hk of sRec.state.h) {
          if (hk[0] === 2 && hk[5] && hk[5] !== h.seekerUid && !h.caught[hk[5]]) {
            hostCatchHider(hk[5], 'slap');
            if (h.phase !== 'seeking') return;
          }
        }
      }
    }
    if (nowMs >= h.phaseEndAt) {
      hostEndHnsRound('hiders');
    }
  } else if (h.phase === 'ended') {
    if (nowMs >= h.phaseEndAt) {
      hostResetHnsLobby();
    }
  }
}

function hostTagScores() {
  const out = {};
  for (const [u, sb] of H.scoreboard.entries()) out[u] = Math.floor(sb.score || 0);
  for (const [u, rec] of H.players.entries()) if (!(u in out)) out[u] = Math.floor(rec.score || 0);
  return out;
}

function hostScoreboardList() {
  return [...H.scoreboard.values()].map(sb => ({
    uid: sb.uid, name: sb.name, color: sb.color,
    score: Math.floor(sb.score || 0), online: !!sb.online, order: sb.order,
  }));
}

// Persistent TAG scoreboard registration:
//  - Returning player (same UID OR matching an offline departed player's name): keeps score, NO reset!
//  - Brand-new player joining the lobby: RESETS every score on the scoreboard to 0 (keeping all names)!
function hostRegisterScoreboard(fromUid, profile, order) {
  let sb = H.scoreboard.get(fromUid);
  if (sb) {
    const rejoined = !sb.online;
    sb.name = profile.name;
    sb.color = profile.color;
    sb.online = true;
    return { sb, rejoined, reset: false };
  }
  // Check if an offline departed player with the same name is rejoining from a fresh session!
  const norm = String(profile.name || '').trim().toLowerCase();
  if (norm) {
    for (const [oldUid, entry] of H.scoreboard.entries()) {
      if (!entry.online && String(entry.name || '').trim().toLowerCase() === norm) {
        H.scoreboard.delete(oldUid);
        entry.uid = fromUid;
        entry.name = profile.name;
        entry.color = profile.color;
        entry.online = true;
        H.scoreboard.set(fromUid, entry);
        return { sb: entry, rejoined: true, reset: false };
      }
    }
  }
  // Brand-new player joined! Reset ALL scores on the scoreboard to 0 (never deleting departed names!)
  const hadPrior = H.scoreboard.size > 0;
  const hadNonZero = [...H.scoreboard.values()].some(e => (e.score || 0) > 0);
  for (const e of H.scoreboard.values()) e.score = 0;
  for (const p of H.players.values()) p.score = 0;
  H.crownScoreAcc = 0;
  sb = { uid: fromUid, name: profile.name, color: profile.color, score: 0, online: true, order };
  H.scoreboard.set(fromUid, sb);
  return { sb, rejoined: false, reset: hadPrior && (H.scoreboard.size > 2 || hadNonZero) };
}

function hostEnsureCrown() {
  if (!net.isHost || H.gameMode !== 'tag') return;
  const uids = [...H.players.keys()];
  if (uids.length < 2) {
    if (H.crownUid !== null) {
      H.crownUid = null; H.tagImmuneUid = null; H.tagImmuneUntil = 0; H.crownScoreAcc = 0;
      net.toAll({ t: 'tagState', crownUid: null, byUid: null, immuneUid: null, immuneMs: 0, viaRock: false, scores: hostTagScores(), scoreboard: hostScoreboardList() });
    }
    return;
  }
  if (!H.crownUid || !H.players.has(H.crownUid)) {
    const pickUid = uids[Math.floor(Math.random() * uids.length)];
    H.crownUid = pickUid;
    H.tagImmuneUid = null;
    H.tagImmuneUntil = 0;
    H.crownScoreAcc = 0;
    net.toAll({ t: 'tagState', crownUid: pickUid, byUid: null, immuneUid: null, immuneMs: 0, viaRock: false, scores: hostTagScores(), scoreboard: hostScoreboardList() });
  }
}

function hostTransferCrown(stealerUid, viaRock = false) {
  const nowMs = Date.now();
  if (!H.crownUid || !stealerUid || stealerUid === H.crownUid || !H.players.has(stealerUid)) return;
  if (stealerUid === H.tagImmuneUid && nowMs < H.tagImmuneUntil) return;
  const oldCrown = H.crownUid;
  H.crownUid = stealerUid;
  H.crownScoreAcc = 0;
  H.tagImmuneUid = oldCrown;
  H.tagImmuneUntil = nowMs + 2200;
  net.toAll({ t: 'tagState', crownUid: stealerUid, byUid: oldCrown, immuneUid: oldCrown, immuneMs: 2200, viaRock, scores: hostTagScores(), scoreboard: hostScoreboardList() });
}

function hostCheckTagRules() {
  if (!net.isHost || H.gameMode !== 'tag') return;
  hostEnsureCrown();
  if (!H.crownUid) return;
  const crownRec = H.players.get(H.crownUid);
  if (!crownRec || !crownRec.state || !crownRec.state.h) return;
  const nowMs = Date.now();
  const crownPos = crownRec.state.p || [0, 0, 0];

  // Collect rock holdIds currently gripped by the Crown holder
  const crownHolds = new Set();
  for (const h of crownRec.state.h) {
    if (h[0] === 2 && h[9] && h[9] > 0) crownHolds.add(h[9]);
  }

  // Rule 1: Any Hunter directly grabbed the Crown holder!
  let bestStealer = null, bestD2 = Infinity;
  for (const [u, rec] of H.players.entries()) {
    if (u === H.crownUid || !rec.state || !rec.state.h) continue;
    if (u === H.tagImmuneUid && nowMs < H.tagImmuneUntil) continue;
    if (rec.state.h.some(h => h[0] === 2 && h[5] === H.crownUid)) {
      const p = rec.state.p || [0, 0, 0];
      const d2 = (p[0] - crownPos[0]) ** 2 + (p[1] - crownPos[1]) ** 2 + (p[2] - crownPos[2]) ** 2;
      if (d2 < bestD2) { bestD2 = d2; bestStealer = u; }
    }
  }
  if (bestStealer) {
    hostTransferCrown(bestStealer, false);
    return;
  }

  if (crownHolds.size === 0) return;

  // Rule 2: Any Hunter grabbed the SAME rock (holdId) that the Crown holder is holding!
  for (const [u, rec] of H.players.entries()) {
    if (u === H.crownUid || !rec.state || !rec.state.h) continue;
    if (u === H.tagImmuneUid && nowMs < H.tagImmuneUntil) continue;
    if (rec.state.h.some(h => h[0] === 2 && h[9] > 0 && crownHolds.has(h[9]))) {
      const p = rec.state.p || [0, 0, 0];
      const d2 = (p[0] - crownPos[0]) ** 2 + (p[1] - crownPos[1]) ** 2 + (p[2] - crownPos[2]) ** 2;
      if (d2 < bestD2) { bestD2 = d2; bestStealer = u; }
    }
  }
  if (bestStealer) {
    hostTransferCrown(bestStealer, true);
  }
}

net.on('hostMessage', (from, msg) => {
  if (!net.isHost || !msg) return;
  const nowMs = Date.now();
  switch (msg.t) {
    case 'hello': {
      const existing = H.players.get(from);
      if (!existing && H.players.size >= MAX_PLAYERS) { net.toOne(from, { t: 'full' }, S.myUid); return; }
      const prof = sanitizeProfile(msg.profile);
      const rec = existing || { uid: from, order: H.nextOrder++, state: null, best: Number(msg.best) || 0, score: 0, lastSeen: nowMs };
      rec.profile = prof;
      rec.best = Math.max(rec.best, Number(msg.best) || 0);
      rec.lastSeen = nowMs;
      H.players.set(from, rec);
      let sbRes = { rejoined: false, reset: false };
      if (H.gameMode === 'tag') {
        sbRes = hostRegisterScoreboard(from, prof, rec.order);
        rec.score = sbRes.sb.score;
      } else if (H.gameMode === 'hideseek') {
        const hb = hostRegisterHnsBoard(from, prof, rec.order);
        sbRes = { rejoined: hb.rejoined, reset: false };
      }
      if (!existing) {
        net.toAll({ t: 'join', uid: from, profile: rec.profile, order: rec.order, best: rec.best, rejoined: sbRes.rejoined }, from);
      }
      if (H.gameMode === 'tag') hostEnsureCrown();
      const list = [...H.players.values()].map(p => ({ uid: p.uid, profile: p.profile, order: p.order, best: p.best }));
      net.toOne(from, {
        t: 'welcome', you: from, hostUid: S.myUid, players: list,
        seed: H.seed, time: world.time, gameMode: H.gameMode,
        crownUid: H.crownUid, scores: hostTagScores(), scoreboard: hostScoreboardList(),
        hns: H.gameMode === 'hideseek' ? hostHnsPayload() : null,
      }, S.myUid);
      if (!existing && H.gameMode === 'tag') {
        net.toAll({
          t: 'tagScores', scores: hostTagScores(), scoreboard: hostScoreboardList(),
          resetBy: sbRes.reset ? prof.name : null,
        });
      } else if (!existing && H.gameMode === 'hideseek') {
        net.toAll(hostHnsPayload());
      }
      break;
    }
    case 's': {
      const p = H.players.get(from);
      if (p) { p.state = msg.s; p.lastSeen = nowMs; if (msg.s && msg.s.b > p.best) p.best = msg.s.b; }
      break;
    }
    case 'ev': {
      const p = H.players.get(from);
      if (p) p.lastSeen = nowMs;
      // Instant zero-latency Crown Tag steal check on grab events!
      if (H.gameMode === 'tag' && msg.e && H.crownUid) {
        if (msg.e.type === 'yoink' && from !== H.crownUid && msg.e.target === H.crownUid) {
          hostTransferCrown(from, false);
        } else if (msg.e.type === 'grabHold' && msg.e.holdId > 0) {
          if (from !== H.crownUid) {
            const cRec = H.players.get(H.crownUid);
            if (cRec && cRec.state && cRec.state.h && cRec.state.h.some(h => h[0] === 2 && h[9] === msg.e.holdId)) {
              hostTransferCrown(from, true);
            }
          } else {
            for (const [u, rec] of H.players.entries()) {
              if (u === H.crownUid || !rec.state || !rec.state.h) continue;
              if (rec.state.h.some(h => h[0] === 2 && h[9] === msg.e.holdId)) {
                hostTransferCrown(u, true); break;
              }
            }
          }
        }
      }
      // Instant zero-latency Hide & Seek slap-catch, active-phase Void fall-catch & timer +/- adjust!
      if (H.gameMode === 'hideseek' && msg.e) {
        if (msg.e.type === 'hnsAdjust' && msg.e.holdId) {
          hostAdjustHnsTimer(from, msg.e.holdId);
        } else if (msg.e.type === 'yoink' && H.hns.phase === 'seeking' && from === H.hns.seekerUid && msg.e.target) {
          hostCatchHider(msg.e.target, 'slap');
        } else if (msg.e.type === 'hnsFallCaught' && H.hns.phase === 'seeking' && from !== H.hns.seekerUid) {
          hostCatchHider(from, 'void');
        }
      }
      net.toAll({ t: 'ev', from, e: msg.e }, from);
      break;
    }
    case 'reseed': {
      if (H.gameMode !== 'endless') break;
      H.seed = Math.floor(100000 + Math.random() * 899999);
      net.toAll({ t: 'seed', seed: H.seed, time: 0 });
      break;
    }
  }
});

function hostHandleLeave(uidLeft) {
  if (!H.players.has(uidLeft)) return;
  H.players.delete(uidLeft);
  if (H.gameMode === 'tag') {
    // Keep departed player's name & score on the scoreboard (marked offline)!
    const sb = H.scoreboard.get(uidLeft);
    if (sb) sb.online = false;
  }
  net.toAll({ t: 'leave', uid: uidLeft });
  if (H.gameMode === 'tag') {
    hostEnsureCrown();
    net.toAll({ t: 'tagScores', scores: hostTagScores(), scoreboard: hostScoreboardList() });
  } else if (H.gameMode === 'hideseek') {
    const h = H.hns;
    const sb = H.hnsBoard.get(uidLeft);
    if (sb) sb.online = false;
    delete h.caught[uidLeft];
    h.readyUids = h.readyUids.filter(u => u !== uidLeft);
    if (h.phase === 'hiding' || h.phase === 'seeking') {
      if (uidLeft === h.seekerUid) {
        hostResetHnsLobby('Seeker left — returning to lobby!');
      } else if (h.phase === 'seeking' && H.players.size >= 2) {
        const remaining = [...H.players.keys()].filter(u => u !== h.seekerUid && !h.caught[u]);
        if (remaining.length === 0) {
          hostEndHnsRound('seeker');
        } else {
          net.toAll(hostHnsPayload());
        }
      } else {
        net.toAll(hostHnsPayload());
      }
    } else {
      net.toAll(hostHnsPayload());
    }
  }
}

net.on('peerLeft', uidLeft => hostHandleLeave(uidLeft));

function sanitizeProfile(p) {
  p = p || {};
  return {
    name: String(p.name || 'Swinger').slice(0, 16),
    color: COLORS.includes(p.color) ? p.color : COLORS[0],
    hat: HATS.some(h => h[0] === p.hat) ? p.hat : 'none',
  };
}

let hostSnapT = 0;
let hostPruneT = 0;
function hostTick(dt) {
  if (!net.isHost) return;
  // Award +1 point per second to whoever holds the Crown in TAG mode!
  if (H.gameMode === 'tag' && H.crownUid && H.players.size >= 2) {
    H.crownScoreAcc += dt;
    if (H.crownScoreAcc >= 1.0) {
      const gained = Math.floor(H.crownScoreAcc);
      H.crownScoreAcc -= gained;
      const cRec = H.players.get(H.crownUid);
      if (cRec) {
        cRec.score = (cRec.score || 0) + gained;
        const sb = H.scoreboard.get(H.crownUid);
        if (sb) sb.score = cRec.score;
        net.toAll({ t: 'tagScores', scores: hostTagScores(), scoreboard: hostScoreboardList() });
      }
    }
  }
  if (H.gameMode === 'hideseek') {
    hostCheckHideSeek(dt);
  }
  hostSnapT += dt;
  if (hostSnapT >= 0.083) {
    hostSnapT = 0;
    if (H.gameMode === 'tag') hostCheckTagRules();
    // Only broadcast snapshots over the relay when at least 1 remote player is in the lobby!
    if (H.players.size > 1) {
      const s = {};
      for (const p of H.players.values()) if (p.state) s[p.uid] = p.state;
      net.toAll({ t: 'snap', s });
    }
  }
  hostPruneT += dt;
  if (hostPruneT >= 1.0 && !net.offline) {
    hostPruneT = 0;
    const nowMs = Date.now();
    for (const [u, p] of [...H.players.entries()]) {
      if (u === S.myUid) continue;
      if (nowMs - (p.lastSeen || nowMs) > 6500) {
        hostHandleLeave(u);
      }
    }
  }
}

// =====================================================================
// CLIENT message handling
// =====================================================================
function applyTagState(msg, quiet = false) {
  const prevCrown = S.tag.crownUid;
  const newCrown = msg.crownUid !== undefined ? msg.crownUid : (msg.itUid || null);
  S.tag.crownUid = newCrown || null;
  S.tag.immuneUid = msg.immuneUid || null;
  S.tag.immuneUntil = msg.immuneMs ? (performance.now() + msg.immuneMs) : 0;
  if (msg.scores) S.tag.scores = Object.assign({}, msg.scores);
  if (Array.isArray(msg.scoreboard)) S.tag.scoreboard = msg.scoreboard;
  const iHaveCrown = S.tag.crownUid === S.myUid;
  document.body.classList.toggle('has-crown', S.gameMode === 'tag' && iHaveCrown);
  if (!quiet && S.tag.crownUid && S.tag.crownUid !== prevCrown) {
    // Play celebratory chime when YOU claim the crown, or playful alert when stolen from you!
    sfx.tagSwap(msg.byUid === S.myUid && !iHaveCrown);
    if (iHaveCrown) {
      bigText('👑 YOU HAVE THE CROWN!', msg.viaRock ? 'STOLEN VIA SHARED ROCK · +1 PT/SEC!' : '+1 PT/SEC — DON\'T GET TAGGED!', '#ffd93d', 1500);
      if (msg.byUid && msg.viaRock) unlockAchievement('tag_rock_steal');
    } else if (msg.byUid === S.myUid) {
      cam.shake = 0.42;
      bigText('CROWN STOLEN!', `${playerName(S.tag.crownUid, false)} HAS THE 👑!`, '#ff6b6b', 1350);
    }
    if (msg.byUid) {
      addFeed(`👑 ${playerName(S.tag.crownUid)} stole the <b>CROWN</b> from ${playerName(msg.byUid)}${msg.viaRock ? ' <b>(same rock!)</b>' : ''}!`);
    } else {
      addFeed(`👑 ${playerName(S.tag.crownUid)} claimed the <b>CROWN</b>!`);
    }
  }
  syncBestAndCrown(true);
  updatePlayerList();
}

function applyHnsState(msg, quiet = false) {
  const prevPhase = S.hns.phase;
  const prevCaught = S.hns.caught || {};
  S.hns.phase = msg.phase || 'lobby';
  S.hns.hideTime = Number(msg.hideTime) || 30;
  S.hns.gameTime = Number(msg.gameTime) || 180;
  S.hns.phaseEndLocal = msg.phaseRemMs ? (performance.now() + msg.phaseRemMs) : 0;
  S.hns.seekerUid = msg.seekerUid || null;
  S.hns.caught = msg.caught ? Object.assign({}, msg.caught) : {};
  S.hns.readyUids = Array.isArray(msg.readyUids) ? msg.readyUids : [];
  S.hns.winner = msg.winner || null;
  if (Array.isArray(msg.scoreboard)) S.hns.scoreboard = msg.scoreboard;

  applyHnsPhysicsLimits();
  syncHideSeekAvatars();

  const iAmSeeker = !!S.hns.seekerUid && S.hns.seekerUid === S.myUid;
  const iAmCaught = !!S.hns.caught[S.myUid];
  const justCaught = !prevCaught[S.myUid] && iAmCaught;

  if (justCaught && !quiet) {
    sfx.hnsCaught();
    S.speedHist.length = 0;
    S.haltSuppressUntil = performance.now() + 700;
    local.teleport(world.spawnPoint());
    cam.yaw = 0; cam.pitch = 0.08; cam.roll = 0;
    bigText('CAUGHT! 💥', 'Trapped on Main Island until next round!', S.hns.caught[S.myUid] || '#9ee8ff', 1900);
  }

  if (!quiet && S.hns.phase !== prevPhase) {
    if (S.hns.phase === 'hiding') {
      sfx.hnsCrystal();
      local.releaseAll();
      if (iAmSeeker) {
        local.teleport(world.spawnPoint());
        bigText('YOU ARE THE SEEKER! 👁️', `Wait ${S.hns.hideTime}s while Hiders scatter!`, '#e879f9', 2000);
        addFeed(`👁️ <b>${escapeHtml(S.profile.name)}</b> is the <b>SEEKER</b>!`);
      } else {
        bigText('HIDE!! 🌑', `${S.hns.hideTime}s to hide in the Void! (${S.hns.seekerUid ? playerName(S.hns.seekerUid, false) + ' is Seeker' : 'Solo Explore'})`, '#c084fc', 1900);
        if (S.hns.seekerUid) addFeed(`👁️ ${playerName(S.hns.seekerUid)} is the <b>SEEKER</b> — HIDE!`);
        else if (S.players.size === 0) unlockAchievement('lone_hider');
      }
    } else if (S.hns.phase === 'seeking') {
      sfx.hnsSeekStart();
      if (iAmSeeker) {
        local.frozen = false;
        bigText('GO HUNT!! 👁️', 'Slap every hider in the Void!', '#f0abfc', 1750);
      } else {
        bigText('SEEKER UNLEASHED!', 'Stay hidden in the dark!', '#ff6b9d', 1600);
      }
    } else if (S.hns.phase === 'ended') {
      sfx.challengeWin();
      if (S.hns.winner === 'seeker') {
        bigText('👁️ SEEKER WINS!', `${playerName(S.hns.seekerUid, false)} caught everyone!`, '#f0abfc', 3200);
        addFeed(`🏆 <b>SEEKER WINS!</b> ${playerName(S.hns.seekerUid)} caught everyone!`);
        if (iAmSeeker) unlockAchievement('hns_seeker_win');
      } else {
        bigText('🌑 HIDERS WIN!', 'Time ran out — hiders survived the Void!', '#9cf7dd', 3200);
        addFeed('🏆 <b>HIDERS WIN!</b> Time ran out!');
        if (S.hns.seekerUid && !iAmSeeker && !iAmCaught) unlockAchievement('hns_hider_win');
      }
    } else if (S.hns.phase === 'lobby') {
      local.frozen = false;
      local.teleport(world.spawnPoint());
      cam.yaw = 0; cam.pitch = 0.08; cam.roll = 0;
      if (msg.note) addFeed(`👁️ ${escapeHtml(msg.note)}`);
      bigText('NEXT ROUND!', 'Touch the Purple Crystal to start!', '#c084fc', 1400);
    }
  }
  syncBestAndCrown(true);
  updatePlayerList();
}

function handleWelcome(msg) {
  S.hostUid = msg.hostUid;
  const gm = (msg.gameMode === 'tag' || msg.gameMode === 'challenge' || msg.gameMode === 'hideseek') ? msg.gameMode : 'endless';
  const modeChanged = gm !== S.gameMode || world.gameMode !== gm;
  S.gameMode = gm;
  if (modeChanged || (msg.seed && msg.seed !== S.seed)) {
    S.seed = msg.seed || S.seed;
    world.time = Number(msg.time) || 0;
    world.setMode(S.gameMode, S.seed);
    applyGameModeUI();
    resetRun(false, true);
  }
  const seen = new Set([S.myUid]);
  for (const pl of (msg.players || [])) {
    seen.add(pl.uid);
    if (pl.uid === S.myUid) { S.myOrder = pl.order; continue; }
    addPlayer(pl.uid, pl.profile, pl.order, pl.best || 0, true);
  }
  for (const u of [...S.players.keys()]) if (!seen.has(u)) removePlayer(u, true);
  if (S.gameMode === 'tag' && (msg.crownUid !== undefined || msg.scores || msg.scoreboard)) {
    applyTagState({ crownUid: msg.crownUid, byUid: null, immuneUid: null, immuneMs: 0, viaRock: false, scores: msg.scores, scoreboard: msg.scoreboard }, true);
  }
  if (S.gameMode === 'hideseek' && msg.hns) {
    applyHnsState(msg.hns, true);
  }
  updatePlayerList();
}

net.on('message', msg => {
  if (!msg || S.mode !== 'play') return;
  switch (msg.t) {
    case 'welcome': handleWelcome(msg); break;
    case 'tagState': applyTagState(msg, false); break;
    case 'hnsState': applyHnsState(msg, false); break;
    case 'hnsCaught': {
      if (msg.viaVoid) {
        addFeed(`💀 ${playerName(msg.victimUid)} fell into the Void and is <b>CAUGHT</b>!`);
        if (msg.victimUid === S.myUid) {
          sfx.hnsCaught();
          bigText('CAUGHT! 💀', 'Fell into the Void — trapped on Main Island!', msg.color || '#9ee8ff', 1900);
        }
      } else {
        addFeed(`💥 ${playerName(msg.byUid)} caught ${playerName(msg.victimUid)}!`);
        if (msg.byUid === S.myUid) {
          sfx.hnsCaught();
          bigText('CAUGHT ONE! 💥', `${playerName(msg.victimUid, false)} sent to Main Island!`, msg.color || '#9ee8ff', 1100);
        }
      }
      break;
    }
    case 'tagScores': {
      if (msg.scores) S.tag.scores = Object.assign({}, msg.scores);
      if (Array.isArray(msg.scoreboard)) S.tag.scoreboard = msg.scoreboard;
      if (msg.resetBy) {
        S.tagWonAnnounced = false;
        addFeed(`🔄 Scoreboard reset — <b>${escapeHtml(msg.resetBy)}</b> joined!`);
      }
      if (S.gameMode === 'tag' && S.players.size >= 1 && (S.tag.scores[S.myUid] || 0) >= 60) {
        if (!S.tagWonAnnounced) {
          S.tagWonAnnounced = true;
          bigText('👑 TAG CHAMPION!', '60 POINTS WITH THE CROWN!', '#ffd93d', 2200);
          addFeed(`👑 ${playerName(S.myUid)} became <b>TAG CHAMPION</b> (60 pts)!`);
        }
        unlockAchievement('tag_winner');
      }
      syncBestAndCrown(true);
      updatePlayerList();
      break;
    }
    case 'seed': {
      S.seed = msg.seed;
      world.time = Number(msg.time) || 0;
      world.resetCourse(S.seed);
      resetRun(false, true);
      addFeed('🎲 Generated a brand-new endless course!');
      break;
    }
    case 'join': addPlayer(msg.uid, msg.profile, msg.order, msg.best || 0, false, !!msg.rejoined); break;
    case 'leave': removePlayer(msg.uid, false); break;
    case 'full': toast('That room is full! Try another code.'); setTimeout(leaveRoom, 800); break;
    case 'snap': {
      const now = performance.now();
      let bestChanged = false;
      for (const u in msg.s) {
        if (u === S.myUid) continue;
        const p = S.players.get(u);
        if (!p) continue;
        p.state = msg.s[u]; p.lastRecv = now;
        if (p.state.d !== undefined) p.dist = p.state.d;
        if (p.state.b !== undefined) {
          const nb = Math.max(p.best || 0, Math.floor(p.state.b));
          if (nb !== p.best) { p.best = nb; bestChanged = true; }
        }
        if (!p.hasPos) { p.dispPos.fromArray(p.state.p); p.hasPos = true; }
      }
      if (bestChanged) syncBestAndCrown();
      break;
    }
    case 'ev': handleEvent(msg.from, msg.e); break;
  }
});

function playerName(u, html = true) {
  if (u === S.myUid) return html ? `<b style="color:${S.profile.color}">${escapeHtml(S.profile.name)}</b>` : S.profile.name;
  const p = S.players.get(u);
  if (p) return html ? `<b style="color:${p.profile.color}">${escapeHtml(p.profile.name)}</b>` : p.profile.name;
  const sb = (S.tag && Array.isArray(S.tag.scoreboard)) ? S.tag.scoreboard.find(e => e.uid === u) : null;
  if (sb) return html ? `<b style="color:${sb.color}">${escapeHtml(sb.name)}</b>` : sb.name;
  const hsb = (S.hns && Array.isArray(S.hns.scoreboard)) ? S.hns.scoreboard.find(e => e.uid === u) : null;
  if (hsb) return html ? `<b style="color:${hsb.color}">${escapeHtml(hsb.name)}</b>` : hsb.name;
  return 'Someone';
}

function addPlayer(u, profile, order, best, quiet, rejoined = false) {
  if (u === S.myUid) return;
  let p = S.players.get(u);
  if (p) {
    p.order = order; p.best = Math.max(p.best || 0, best);
    if (JSON.stringify(p.profile) !== JSON.stringify(profile)) {
      p.avatar.dispose(); p.profile = profile; p.avatar = new Avatar(scene, profile, false);
    }
    syncBestAndCrown(quiet);
    return;
  }
  p = {
    uid: u, profile, order, best, dist: 0,
    avatar: new Avatar(scene, getHnsEffectiveProfile(u, profile), false),
    avatarKey: (() => { const e = getHnsEffectiveProfile(u, profile); return `${e.name}|${e.color}|${e.hat}`; })(),
    state: null, lastRecv: 0,
    dispPos: new THREE.Vector3(0, -999, 0), dispVel: new THREE.Vector3(), hasPos: false,
    prevClosing: 0, prevDist: 999, dopplerCD: 0,
    pitch: 1 + (hashStr(u) % 100) / 120 - 0.4,
  };
  p.avatar.setStealth(getHnsEffectiveProfile(u, profile).stealth);
  S.players.set(u, p);
  if (!quiet) { addFeed(`👋 ${playerName(u)} ${rejoined ? 'rejoined' : 'joined'}`); sfx.join(); }
  syncBestAndCrown(quiet);
  updatePlayerList();
}

function removePlayer(u, quiet) {
  const p = S.players.get(u);
  if (!p) return;
  if (!quiet) { addFeed(`👋 ${playerName(u)} left`); sfx.leave(); }
  sfx.honkStop(u, true);
  p.avatar.dispose();
  S.players.delete(u);
  for (const h of local.hooks) if (h.targetUid === u) { h.state = 'ret'; h.targetUid = null; }
  syncBestAndCrown(quiet);
  updatePlayerList();
}

function handleEvent(from, e) {
  if (!e || from === S.myUid) return;
  const p = S.players.get(from);
  const vol = p ? Math.max(0.05, 1 - p.dispPos.distanceTo(local.pos) / 95) : 0.5;
  switch (e.type) {
    case 'honk':
      if (!p) break;
      if (e.on === false) {
        p.honking = false;
        p.avatar.setHonkHeld(false);
        sfx.honkStop(from);
      } else if (e.on === true) {
        p.honking = true;
        p.avatar.setHonkHeld(true);
        sfx.honkStart(from, p.pitch, vol);
        popup('HONK', p.dispPos, '#ffd93d');
      } else {
        p.avatar.honk();
        sfx.honk(p.pitch, vol);
        popup('HONK', p.dispPos, '#ffd93d');
      }
      break;
    case 'death': {
      const dTxt = e.dist ? ` at <b>${e.dist}m</b>` : '';
      const line = e.by
        ? `${playerName(from)} ${yoinkDeathLine()} ${playerName(e.by)}${dTxt}`
        : `💀 ${playerName(from)} ${deathLine()}${dTxt}`;
      addFeed(line);
      if (e.by === S.myUid) popup('GOTCHA!', local.pos, '#ff5ad1');
      break;
    }
    case 'newBest':
      if (p && e.dist) { p.best = Math.max(p.best || 0, Math.floor(e.dist)); syncBestAndCrown(); }
      addFeed(`🏆 ${playerName(from)} set a new best: <b>${e.dist}m</b>!`);
      break;
    case 'yoink':
      if (e.target === S.myUid) addFeed(`🫳 ${playerName(from)} GRABBED ${playerName(S.myUid)}!`);
      else if (e.target) addFeed(`🫳 ${playerName(from)} grabbed ${playerName(e.target)}`);
      if (p) sfx.yoink(vol * 0.6);
      break;
    case 'boing': if (p) sfx.boing(vol * 0.6); break;
    case 'rocketCountdown':
      if (world.rocket) {
        if (world.rocket.state === 'exploded') world.resetRocket();
        if (world.rocket.state === 'docked') world.startRocketCountdown(0.08);
      }
      addFeed(`🚀 ${playerName(from)} ignited the <b>SECRET ROCKET</b> — 3s to grab on!`);
      break;
    case 'rocketLaunch':
      if (world.rocket && world.rocket.state === 'docked') world.launchRocket(true);
      addFeed(`🚀 ${playerName(from)} launched the <b>SECRET ROCKET</b>!`);
      break;
    case 'rocketExplode':
      addFeed(`💥 The Secret Rocket exploded at <b>1,200m</b>!`);
      break;
    case 'tagFreeze':
      addFeed(`❄️ ${playerName(from)} fell with the <b>👑 CROWN</b> &amp; is FROZEN on Main Island (10s)!`);
      break;
    case 'chalCp':
      if (p) p.dist = e.cp || 0;
      addFeed(`🚩 ${playerName(from)} reached <b>Checkpoint ${e.cp}/10</b>!`);
      updatePlayerList();
      break;
    case 'chalWin':
      if (p) p.dist = 10;
      addFeed(`🏆 ${playerName(from)} cleared the <b>CHALLENGE</b> in <b>${formatTime(e.ms || 0)}</b>!`);
      updatePlayerList();
      break;
  }
}

function doHonk(down = true) {
  if (!down) {
    if (myAvatar) myAvatar.setHonkHeld(false);
    sfx.honkStop(S.myUid);
    if (S.mode === 'play') sendEvent({ type: 'honk', on: false });
    return;
  }
  if (S.mode !== 'play') return;
  initAudio();
  myAvatar.setHonkHeld(true);
  sfx.honkStart(S.myUid, 1 + (hashStr(S.myUid) % 100) / 120 - 0.4, 1);
  sendEvent({ type: 'honk', on: true });
  S.sessionHonks++;
  if (S.sessionHonks >= 15) unlockAchievement('honk_maniac');
}
function sendEvent(e) { net.toHost({ t: 'ev', e }, S.myUid); }

// =====================================================================
// HUD helpers
// =====================================================================
function addFeed(html) {
  const f = $('feed');
  const d = document.createElement('div');
  d.className = 'feed-item'; d.innerHTML = html;
  f.prepend(d);
  while (f.children.length > 5) f.lastChild.remove();
  setTimeout(() => { d.style.transition = 'opacity .6s'; d.style.opacity = '0'; setTimeout(() => d.remove(), 700); }, 6500);
}

let bigTextTimer = 0;
function bigText(txt, sub = '', color = '#ffd93d', ms = 1100) {
  const b = $('bigText'), sb = $('subBanner');
  b.textContent = txt; b.style.color = color;
  b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  b.style.opacity = '1';
  sb.textContent = sub; sb.style.opacity = sub ? '1' : '0';
  clearTimeout(bigTextTimer);
  bigTextTimer = setTimeout(() => {
    b.style.transition = 'opacity .35s'; b.style.opacity = '0';
    sb.style.transition = 'opacity .35s'; sb.style.opacity = '0';
    setTimeout(() => { b.style.transition = ''; sb.style.transition = ''; }, 360);
  }, ms);
}

const popups = [];
function popup(text, pos, color = '#fff') {
  const el = document.createElement('div');
  el.className = 'popup'; el.textContent = text; el.style.color = color;
  $('popups').appendChild(el);
  popups.push({ el, pos: pos.clone().add(new THREE.Vector3(0, 1.5, 0)), t: 0 });
}
const _proj = new THREE.Vector3();
function updatePopups(dt) {
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    p.t += dt;
    if (p.t > 1.05) { p.el.remove(); popups.splice(i, 1); continue; }
    _proj.copy(p.pos).project(camera);
    if (_proj.z > 1) { p.el.style.display = 'none'; continue; }
    p.el.style.display = '';
    p.el.style.left = ((_proj.x + 1) / 2 * window.innerWidth) + 'px';
    p.el.style.top = ((1 - _proj.y) / 2 * window.innerHeight) + 'px';
  }
}

// Compute who currently holds the #1 Best Distance across everyone in the room
// and update every player's floating overhead best number + Champion Crown!
function getBestLeaderUid() {
  const all = [{ uid: S.myUid, best: Math.floor(S.bestDist || 0), dist: Math.floor(S.runMaxDist || 0), order: S.myOrder ?? -1 }]
    .concat([...S.players.values()].map(p => ({ uid: p.uid, best: Math.floor(p.best || 0), dist: Math.floor(p.dist || 0), order: p.order ?? 999 })));
  all.sort((a, b) => (b.best - a.best) || (b.dist - a.dist) || (a.order - b.order));
  return all.length && all[0].best > 0 ? all[0].uid : null;
}

function syncBestAndCrown(quiet = false) {
  if (S.gameMode === 'tag') {
    const crownUid = S.tag.crownUid;
    const scores = S.tag.scores || {};
    const myScore = Math.floor(scores[S.myUid] || 0);
    const myHasCrown = crownUid === S.myUid;
    const myFrozen = !!local.frozen;
    if (myAvatar) {
      const myBadge = myHasCrown
        ? (myFrozen ? `👑❄️ ${myScore} pts` : `👑 ${myScore} pts`)
        : (myFrozen ? `❄️ ${myScore} pts` : `${myScore} pts`);
      myAvatar.setBest(0, myHasCrown, myBadge, myHasCrown);
      myAvatar.setFrozen(myFrozen);
    }
    let leadName = S.profile.name, leadScore = myScore;
    for (const p of S.players.values()) {
      const pScore = Math.floor(scores[p.uid] || 0);
      const pCrown = p.uid === crownUid;
      const pFrozen = !!(p.state && p.state.f);
      const badge = pCrown
        ? (pFrozen ? `👑❄️ ${pScore} pts` : `👑 ${pScore} pts`)
        : (pFrozen ? `❄️ ${pScore} pts` : `${pScore} pts`);
      p.avatar.setBest(0, pCrown, badge, pCrown);
      p.avatar.setFrozen(pFrozen);
      if (pScore > leadScore) { leadScore = pScore; leadName = p.profile.name; }
    }
    for (const sb of (S.tag.scoreboard || [])) {
      const s = Math.floor(sb.score || 0);
      if (s > leadScore) { leadScore = s; leadName = sb.name; }
    }
    const sbCount = Math.max(S.players.size + 1, (S.tag.scoreboard || []).length);
    $('bestBadge').innerHTML = sbCount > 1
      ? `🏆 #1 ${escapeHtml(leadName)} <b>${leadScore} pts</b>`
      : `👑 SCORE <b>${myScore} pts</b>`;
    return;
  }
  if (S.gameMode === 'hideseek') {
    const h = S.hns;
    const total = S.players.size + 1;
    const hiderTotal = h.seekerUid ? Math.max(0, total - 1) : total;
    const caughtCount = Object.keys(h.caught || {}).length;
    const aliveHiders = Math.max(0, hiderTotal - caughtCount);
    if (myAvatar) {
      const myRole = h.seekerUid === S.myUid ? '👁️ SEEKER' : (h.caught[S.myUid] ? 'CAUGHT' : '');
      myAvatar.setBest(0, false, myRole, false);
    }
    for (const p of S.players.values()) {
      const isSeeker = h.seekerUid === p.uid;
      const isCaught = !!h.caught[p.uid];
      const badge = isSeeker ? '👁️ SEEKER' : (isCaught ? 'CAUGHT!' : '');
      p.avatar.setBest(0, false, badge, false);
      p.avatar.setStealth(!isSeeker && !isCaught && (h.phase === 'hiding' || h.phase === 'seeking'));
    }
    $('bestBadge').innerHTML = h.phase === 'lobby'
      ? `🔮 READY <b>${h.readyUids.length}/${total}</b>`
      : `🌑 HIDING <b>${aliveHiders}/${hiderTotal}</b>`;
    return;
  }
  if (S.gameMode === 'challenge') {
    if (myAvatar) myAvatar.setBest(0, false, `CP ${S.chal.cp}/10`, false);
    for (const p of S.players.values()) {
      const cp = Math.max(0, Math.min(10, Math.floor(p.dist || 0)));
      p.avatar.setBest(0, false, cp >= 10 ? '🏆 CLEAR' : `CP ${cp}/10`, false);
    }
    const bestTxt = S.chalBestMs > 0 ? formatTime(S.chalBestMs) : '--';
    $('bestBadge').innerHTML = `💀 ${S.chal.deaths} · BEST <b>${bestTxt}</b>`;
    return;
  }

  const leaderUid = getBestLeaderUid();
  if (myAvatar) myAvatar.setBest(S.bestDist, leaderUid === S.myUid);
  for (const p of S.players.values()) {
    p.avatar.setBest(p.best || 0, leaderUid === p.uid);
  }
  const crownPrefix = leaderUid === S.myUid ? '👑 ' : '';
  $('bestBadge').innerHTML = `${crownPrefix}BEST <b>${S.bestDist}m</b>`;

  if (!quiet && S.mode === 'play' && S.players.size > 0 && leaderUid && leaderUid !== S.leaderUid) {
    const leaderBest = leaderUid === S.myUid ? S.bestDist : (S.players.get(leaderUid)?.best || 0);
    addFeed(`👑 ${playerName(leaderUid)} claimed the crown (<b>${leaderBest}m</b>)!`);
  }
  S.leaderUid = leaderUid;
}

function updatePlayerList() {
  if (S.gameMode === 'tag') {
    const scores = S.tag.scores || {};
    let rows;
    if (Array.isArray(S.tag.scoreboard) && S.tag.scoreboard.length > 0) {
      rows = S.tag.scoreboard.map(sb => {
        const me = sb.uid === S.myUid;
        const peer = !me ? S.players.get(sb.uid) : null;
        return {
          uid: sb.uid,
          name: me ? S.profile.name : sb.name,
          color: me ? S.profile.color : sb.color,
          me,
          online: me ? true : (sb.online !== false && !!peer),
          hasCrown: S.tag.crownUid === sb.uid,
          score: Math.floor(sb.score ?? scores[sb.uid] ?? 0),
          frozen: me ? !!local.frozen : !!(peer && peer.state && peer.state.f),
          order: sb.order ?? 999,
        };
      });
    } else {
      rows = [{ uid: S.myUid, name: S.profile.name, color: S.profile.color, me: true, online: true, hasCrown: S.tag.crownUid === S.myUid, score: Math.floor(scores[S.myUid] || 0), frozen: !!local.frozen, order: S.myOrder ?? -1 }]
        .concat([...S.players.values()].map(p => ({ uid: p.uid, name: p.profile.name, color: p.profile.color, me: false, online: true, hasCrown: S.tag.crownUid === p.uid, score: Math.floor(scores[p.uid] || 0), frozen: !!(p.state && p.state.f), order: p.order ?? 999 })));
    }
    rows.sort((a, b) => (b.score - a.score) || ((b.hasCrown ? 1 : 0) - (a.hasCrown ? 1 : 0)) || ((b.online ? 1 : 0) - (a.online ? 1 : 0)) || (a.order - b.order));
    $('tagScoreboard').classList.toggle('hidden', S.mode !== 'play');
    $('tagScoreboardList').innerHTML = rows.map((r, i) => {
      const icons = `${r.hasCrown ? '👑' : ''}${r.frozen ? '❄️' : ''}`;
      const offTag = !r.online ? '<span class="sb-off">(left)</span>' : '';
      return `<div class="sb-row rank-${i + 1} ${r.me ? 'me' : ''} ${r.hasCrown ? 'has-crown' : ''} ${r.frozen ? 'is-frozen' : ''} ${!r.online ? 'is-left' : ''}">`
        + `<span class="sb-left"><span class="sb-rank">#${i + 1}</span><i class="sb-dot" style="background:${r.color}"></i><span class="sb-name">${escapeHtml(r.name)}</span>${offTag}</span>`
        + `<span class="sb-score">${icons ? icons + ' ' : ''}${r.score}</span></div>`;
    }).join('');
    syncBestAndCrown(true);
    return;
  }
  if (S.gameMode === 'hideseek') {
    const h = S.hns;
    const readySet = new Set(h.readyUids || []);
    const fmtHide = sec => {
      const s = Math.max(0, Math.floor(sec || 0));
      const m = Math.floor(s / 60), r = s % 60;
      return `${m}:${String(r).padStart(2, '0')}`;
    };
    let rows;
    if (Array.isArray(h.scoreboard) && h.scoreboard.length > 0) {
      rows = h.scoreboard.map(sb => {
        const me = sb.uid === S.myUid;
        const peer = !me ? S.players.get(sb.uid) : null;
        return {
          uid: sb.uid,
          name: me ? S.profile.name : sb.name,
          realColor: me ? S.profile.color : sb.color,
          me,
          online: me ? true : (sb.online !== false && !!peer),
          wins: Math.floor(sb.wins || 0),
          hideSec: Math.floor(sb.hideSec || 0),
          order: sb.order ?? 999,
        };
      });
    } else {
      rows = [{ uid: S.myUid, name: S.profile.name, realColor: S.profile.color, me: true, online: true, wins: 0, hideSec: 0, order: S.myOrder ?? -1 }]
        .concat([...S.players.values()].map(p => ({ uid: p.uid, name: p.profile.name, realColor: p.profile.color, me: false, online: true, wins: 0, hideSec: 0, order: p.order ?? 999 })));
    }
    rows.sort((a, b) => (b.wins - a.wins) || (b.hideSec - a.hideSec) || ((b.online ? 1 : 0) - (a.online ? 1 : 0)) || (a.order - b.order));

    let bestWinRow = rows[0] || null;
    let bestHideRow = rows[0] || null;
    for (const r of rows) {
      if (bestHideRow && r.hideSec > bestHideRow.hideSec) bestHideRow = r;
    }

    $('hnsScoreboard').classList.toggle('hidden', S.mode !== 'play');
    $('hnsScoreboardList').innerHTML = rows.map((r, i) => {
      const isSeeker = h.seekerUid === r.uid;
      const caughtCol = h.caught && h.caught[r.uid];
      const isReady = readySet.has(r.uid);
      const dotCol = isSeeker ? r.realColor : (caughtCol || '#000000');
      const roleIcon = !r.online ? '' : (h.phase === 'lobby'
        ? (isReady ? '🔮 ' : '')
        : (isSeeker ? '👁️ ' : (caughtCol ? '💥 ' : '🌑 ')));
      const offTag = !r.online ? '<span class="sb-off">(left)</span>' : '';
      const topHiderCls = bestHideRow && bestHideRow.hideSec > 0 && r.uid === bestHideRow.uid ? 'is-top-hider' : '';
      return `<div class="sb-row rank-${i + 1} ${r.me ? 'me' : ''} ${isSeeker ? 'is-seeker' : ''} ${caughtCol ? 'is-caught' : ''} ${!r.online ? 'is-left' : ''}">`
        + `<span class="sb-left"><span class="sb-rank">#${i + 1}</span><i class="sb-dot" style="background:${dotCol}"></i><span class="sb-name">${roleIcon}${escapeHtml(r.name)}</span>${offTag}</span>`
        + `<span class="hns-vals"><span class="hns-wins">🏆 ${r.wins}</span><span class="hns-time ${topHiderCls}">${fmtHide(r.hideSec)}</span></span></div>`;
    }).join('');

    const winSummary = bestWinRow && bestWinRow.wins > 0
      ? `🏆 Top Winner: <b>${escapeHtml(bestWinRow.name)}</b> (${bestWinRow.wins})`
      : '🏆 Top Winner: <b>—</b>';
    const hideSummary = bestHideRow && bestHideRow.hideSec > 0
      ? `🌑 Longest Hider: <b class="hns-top-t">${escapeHtml(bestHideRow.name)}</b> (${fmtHide(bestHideRow.hideSec)})`
      : '🌑 Longest Hider: <b class="hns-top-t">0:00</b>';
    $('hnsBoardSummary').innerHTML = `<div>${winSummary}</div><div>${hideSummary}</div>`;
    syncBestAndCrown(true);
    return;
  }
  if (S.gameMode === 'challenge') {
    const rows = [{ uid: S.myUid, profile: S.profile, me: true, cp: S.chal.cp, order: S.myOrder ?? -1 }]
      .concat([...S.players.values()].map(p => ({ uid: p.uid, profile: p.profile, me: false, cp: Math.min(10, Math.floor(p.dist || 0)), order: p.order ?? 999 })))
      .sort((a, b) => (b.cp - a.cp) || (a.order - b.order));
    $('playerList').innerHTML = rows.map(r =>
      `<div class="pl ${r.me ? 'me' : ''}"><span class="pl-left"><i style="background:${r.profile.color}"></i>${escapeHtml(r.profile.name)}</span><span class="pl-dist">${r.cp >= 10 ? '🏆' : `CP ${r.cp}/10`}</span></div>`
    ).join('');
    syncBestAndCrown(true);
    return;
  }
  const leaderUid = getBestLeaderUid();
  const rows = [{ uid: S.myUid, profile: S.profile, me: true, best: S.bestDist, dist: S.runMaxDist, order: S.myOrder ?? -1 }]
    .concat([...S.players.values()].map(p => ({ uid: p.uid, profile: p.profile, best: p.best || 0, dist: p.dist || 0, order: p.order ?? 999 })))
    .sort((a, b) => (b.best - a.best) || (b.dist - a.dist) || (a.order - b.order));
  $('playerList').innerHTML = rows.map(r =>
    `<div class="pl ${r.me ? 'me' : ''}"><span class="pl-left"><i style="background:${r.profile.color}"></i>${escapeHtml(r.profile.name)}${r.uid === leaderUid ? ' 👑' : ''}</span><span class="pl-dist">${r.best}m</span></div>`
  ).join('');
  syncBestAndCrown(true);
}

// Invite (builds an instant-join direct link carrying ?room=CODE!)
function inviteLink() {
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    const base = location.origin + location.pathname;
    return S.room && S.room !== 'SOLO' ? `${base}?room=${encodeURIComponent(S.room)}` : base;
  }
  return ITCH_URL;
}
async function copyInvite() {
  initAudio();
  const code = S.room && S.room !== 'SOLO' ? S.room : null;
  const link = inviteLink();
  const text = code
    ? `Join my SWUNG lobby!\n${link}\nRoom code: ${code}`
    : `Come play SWUNG with me!\n${link}`;
  if (input.touchMode && navigator.share) {
    const shareText = code ? `Join my SWUNG lobby! (Code: ${code})` : 'Come play SWUNG with me!';
    try { await navigator.share({ title: 'Join my SWUNG lobby', text: shareText, url: link }); return; } catch (e) { /* fall through */ }
  }
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    ta.remove();
  }
  toast(ok ? (code ? `Invite link copied! (${code})` : 'Invite link copied!') : `Room code: ${code || link}`, 3200);
}
$('btnInvite').onclick = copyInvite;
$('btnInvite2').onclick = copyInvite;

// Pause menu
function openPause() {
  if (S.mode !== 'play') return;
  $('pause').classList.remove('hidden');
  setWind(0);
  sfx.stopAllHonks();
  input.resetAll();
}
function closePause() {
  $('pause').classList.add('hidden');
  if (!input.touchMode) { pauseArmed = false; input.requestLock(); }
}
$('btnResume').onclick = closePause;
$('btnRestart').onclick = () => { closePause(); resetRun(false); };
$('btnRestartAll').onclick = () => {
  closePause();
  if (S.gameMode === 'challenge') {
    S.chal = { cp: 0, deaths: 0, startTime: performance.now(), finished: false, finishMs: 0, prevPos: new THREE.Vector3() };
    world.setMode('challenge', S.seed);
    resetRun(false, true);
    bigText('STAGE 1', CHALLENGE_STAGES[0].subtitle, '#7dd3fc', 1100);
  }
};
$('btnNewCourse').onclick = () => {
  closePause();
  if (net.isHost) {
    net.toHost({ t: 'reseed' }, S.myUid);
  } else {
    toast('Only the room host can change the course seed');
  }
};
$('btnLeave').onclick = () => { $('pause').classList.add('hidden'); leaveRoom(); };
$('btnPauseMobile').onclick = openPause;
$('sens').value = S.settings.sens; $('vol').value = S.settings.vol; $('musicVol').value = S.settings.musicVol; $('invertY').checked = S.settings.invertY; $('invertTilt').checked = !!S.settings.invertTilt; $('forceTouch').checked = !!S.settings.touch; $('hideBest').checked = !!S.settings.hideBest;
document.body.classList.toggle('hide-best', !!S.settings.hideBest);
input.invertTilt = !!S.settings.invertTilt;
$('sens').oninput = e => { S.settings.sens = +e.target.value; SS('settings', S.settings); };
$('vol').oninput = e => { S.settings.vol = +e.target.value; setVolume(S.settings.vol); SS('settings', S.settings); };
$('musicVol').oninput = e => { initAudio(); S.settings.musicVol = +e.target.value; setMusicVolume(S.settings.musicVol); SS('settings', S.settings); };
$('invertY').onchange = e => { S.settings.invertY = e.target.checked; SS('settings', S.settings); };
$('invertTilt').onchange = e => { S.settings.invertTilt = e.target.checked; input.invertTilt = S.settings.invertTilt; SS('settings', S.settings); };
$('btnWalkTilt').onclick = () => {
  initAudio(); sfx.click();
  S.settings.moveMode = 'tilt';
  S.settings.moveModeExplicit = true;
  SS('settings', S.settings);
  applyTouchLayout();
  input.enableTilt(true);
};
$('btnWalkStick').onclick = () => {
  initAudio(); sfx.click();
  S.settings.moveMode = 'stick';
  S.settings.moveModeExplicit = true;
  SS('settings', S.settings);
  applyTouchLayout();
};
$('btnSideLeft').onclick = () => {
  initAudio(); sfx.click();
  S.settings.swapTouch = false;
  SS('settings', S.settings);
  applyTouchLayout();
};
$('btnSideRight').onclick = () => {
  initAudio(); sfx.click();
  S.settings.swapTouch = true;
  SS('settings', S.settings);
  applyTouchLayout();
};
$('forceTouch').onchange = e => { S.touchExplicit = true; S.settings.touch = e.target.checked; SS('settings', S.settings); applyTouchMode(); };
$('hideBest').onchange = e => { S.settings.hideBest = e.target.checked; document.body.classList.toggle('hide-best', S.settings.hideBest); SS('settings', S.settings); };
setVolume(S.settings.vol);
setMusicVolume(S.settings.musicVol);
// Gently unlock WebAudio on first user gesture so subtle background music fades in seamlessly
const unlockAudioOnce = () => { initAudio(); };
window.addEventListener('pointerdown', unlockAudioOnce, { once: true, passive: true });
window.addEventListener('keydown', unlockAudioOnce, { once: true, passive: true });

// =====================================================================
// Distance Run / TAG Respawn / Challenge Checkpoint Respawn
// =====================================================================
function resetRun(fellInVoid, quiet = false, reason = 'void') {
  if (S.mode !== 'play') return;
  S.speedHist.length = 0;
  S.haltSuppressUntil = performance.now() + 700;

  // ---- MODE: TAG (Crown Tag!) ----
  if (S.gameMode === 'tag') {
    const nowMs = performance.now();
    const iHaveCrown = S.tag.crownUid === S.myUid;
    const myScore = Math.floor((S.tag.scores && S.tag.scores[S.myUid]) || 0);
    if (quiet) {
      S.tag.freezeUntil = 0;
      S.tag.wasFrozen = false;
      local.frozen = false;
      document.body.classList.remove('is-frozen');
    } else if (!fellInVoid && S.tag.freezeUntil > nowMs) {
      // Prevent pressing R to bypass or relocate during the 10-second Crown fall freeze!
      toast(`❄️ Frozen on Main Island (${Math.ceil((S.tag.freezeUntil - nowMs) / 1000)}s left)!`, 1200);
      return;
    }

    const sp = world.spawnPoint();
    // ONLY the Crown holder freezes on the Main Island for 10s when falling (and keeps the Crown!).
    // All other players respawn immediately without getting frozen so they can chase & steal the Crown!
    const shouldFreeze = !quiet && iHaveCrown;
    if (shouldFreeze) {
      sp.y = 0.64; // Stand solidly planted on the Main Island plaza deck while frozen
      local.teleport(sp);
      local.grounded = true;
      local.frozen = true;
      S.tag.freezeUntil = nowMs + 10000;
      S.tag.wasFrozen = true;
      document.body.classList.add('is-frozen');
      sfx.sadTrombone(0.75);
      bigText('FROZEN! ❄️', 'Kept the 👑 — stuck on Main Island for 10s!', '#7dd3fc', 1650);
      sendEvent({ type: 'tagFreeze' });
      unlockAchievement('tag_ice_king');
    } else {
      local.teleport(sp);
      local.frozen = false;
      S.tag.freezeUntil = 0;
      S.tag.wasFrozen = false;
      document.body.classList.remove('is-frozen');
      if (fellInVoid && !quiet) {
        bigText('RESPAWNED!', S.tag.crownUid ? 'Back on Main Island — CHASE THE 👑!' : 'Back on Main Island', '#6bff95', 900);
      }
    }
    if (fellInVoid) {
      S.stats.voidFalls = (S.stats.voidFalls || 0) + 1;
      SS('stats', S.stats);
      if (S.stats.voidFalls >= 10) unlockAchievement('void_diver');
    }
    S.runBoings = 0; S.doubleHangT = 0;

    local.lastYoinkBy = null;
    cam.yaw = 0; cam.pitch = 0.08; cam.roll = 0;
    $('distUnit').textContent = '';
    $('distNum').textContent = shouldFreeze ? '❄️ 10s' : (iHaveCrown ? `👑 ${myScore} pts` : (S.tag.crownUid ? `${myScore} pts` : '👑 TAG'));
    $('stageBadge').textContent = shouldFreeze
      ? '👑 FROZEN ON MAIN ISLAND'
      : (S.tag.crownUid ? `CHASE ${playerName(S.tag.crownUid, false)} FOR THE 👑!` : 'CROWN TAG · ARENA');
    $('stageBadge').style.color = shouldFreeze ? '#7dd3fc' : '#ffd93d';
    updatePlayerList();
    return;
  }

  // ---- MODE: HIDE & SEEK ----
  if (S.gameMode === 'hideseek') {
    local.teleport(world.spawnPoint());
    local.lastYoinkBy = null;
    S.runBoings = 0; S.doubleHangT = 0;
    cam.yaw = 0; cam.pitch = 0.08; cam.roll = 0;
    if (fellInVoid) {
      S.stats.voidFalls = (S.stats.voidFalls || 0) + 1;
      SS('stats', S.stats);
      if (S.stats.voidFalls >= 10) unlockAchievement('void_diver');
    }
    if (fellInVoid && !quiet) {
      sfx.sadTrombone(0.6);
      bigText('RESPAWNED!', 'Back on Main Island', '#c084fc', 850);
    }
    updatePlayerList();
    return;
  }

  // ---- MODE: CHALLENGE ----
  if (S.gameMode === 'challenge') {
    const cpIdx = Math.max(0, Math.min(CHALLENGE_STAGES.length - 1, S.chal.cp));
    S.runBoings = 0; S.doubleHangT = 0;
    if (fellInVoid) {
      S.chal.deaths++;
      if (reason === 'hazard') {
        sfx.hazardHit();
        cam.shake = 0.65;
        bigText('ZAP!', `Retry Stage ${Math.min(10, cpIdx + 1)}`, '#ff4d6d', 750);
      } else if (reason === 'niceTry') {
        sfx.sadTrombone(0.75);
        cam.shake = 0.35;
        bigText('NICE TRY!', 'Go THROUGH the needle — no going around! 😏', '#ffd93d', 1350);
        unlockAchievement('nice_try');
      } else {
        sfx.sadTrombone(0.65);
        bigText('FELL!', `Checkpoint ${cpIdx}`, '#ff9f43', 750);
        S.stats.voidFalls = (S.stats.voidFalls || 0) + 1;
        SS('stats', S.stats);
        if (S.stats.voidFalls >= 10) unlockAchievement('void_diver');
      }
    } else if (!quiet) {
      bigText(`CHECKPOINT ${cpIdx}`, CHALLENGE_STAGES[Math.min(10, cpIdx)].name, '#7dd3fc', 750);
    }
    local.teleport(world.spawnPoint(cpIdx));
    if (!S.chal.prevPos) S.chal.prevPos = new THREE.Vector3();
    S.chal.prevPos.copy(local.pos);
    local.lastYoinkBy = null;
    cam.yaw = 0; cam.pitch = 0.08; cam.roll = 0;
    const st = CHALLENGE_STAGES[Math.min(10, cpIdx)];
    $('distUnit').textContent = '';
    $('distNum').textContent = cpIdx >= 10 ? '🏆 CLEAR' : `STAGE ${cpIdx + 1}/10`;
    $('stageBadge').textContent = `${st.name} · ${formatTime(performance.now() - S.chal.startTime)}`;
    $('stageBadge').style.color = '#6bff95';
    updatePlayerList();
    return;
  }

  // ---- MODE: ENDLESS ----
  if (local.pos.z - START_Z <= -100) unlockAchievement('wrong_way');
  if (local.pos.z - START_Z <= -250) unlockAchievement('wrong_way_250');
  S.runBoings = 0; S.doubleHangT = 0; S.hyperSpeedDist = 0; S.hyperGraceT = 0; S.flowSpeedDist = 0; S.flowGraceT = 0; S.alwaysHeldStartZ = null; S.prevEndlessZ = 0;
  S.speedHist = []; S.haltSuppressUntil = performance.now() + 700;
  const distAchieved = Math.floor(S.runMaxDist);
  if (fellInVoid) {
    S.stats.voidFalls = (S.stats.voidFalls || 0) + 1;
    SS('stats', S.stats);
    if (S.stats.voidFalls >= 10) unlockAchievement('void_diver');
    const by = local.lastYoinkBy && performance.now() - local.lastYoinkBy.t < 6000 ? local.lastYoinkBy.uid : null;
    sendEvent({ type: 'death', by, dist: distAchieved });
    const isNewBest = S.runBeatBest && distAchieved >= 5;
    if (isNewBest) {
      S.bestDist = Math.max(S.bestDist, distAchieved);
      SS('bestDist', S.bestDist);
      world.setBestMarker(S.bestDist);
      sendEvent({ type: 'newBest', dist: S.bestDist });
      sfx.newBest();
      bigText(`${distAchieved}m!`, '★ NEW PERSONAL BEST! ★', '#ffd93d', 1650);
      addFeed(`🏆 New best distance: <b>${distAchieved}m</b>!`);
    } else {
      sfx.sadTrombone();
      const quip = by ? `${yoinkDeathLine()} ${playerName(by, false)}` : deathLine();
      bigText(distAchieved > 0 ? `${distAchieved}m` : 'SPLAT!', quip, '#ff6b6b', 1200);
      if (by) addFeed(`${playerName(S.myUid)} ${yoinkDeathLine()} ${playerName(by)} at <b>${distAchieved}m</b>`);
      else if (distAchieved > 0) addFeed(`💀 Reached <b>${distAchieved}m</b> — reset to start`);
    }
  } else if (!quiet) {
    bigText('RESET', 'Back to 0m — go!', '#7dd3fc', 750);
  }

  S.runDist = 0;
  S.runMaxDist = 0;
  S.runStartBest = S.bestDist;
  S.runBeatBest = false;
  S.runStageIdx = 0;
  S.runMaxStageIdx = 0;
  world.ensureAhead(0, 0);
  if (S.players.size === 0 || (world.rocket && world.rocket.state === 'exploded')) {
    world.resetRocket();
  }
  local.teleport(world.spawnPoint());
  local.lastYoinkBy = null;
  cam.yaw = 0;
  cam.pitch = 0.08;
  cam.roll = 0;
  $('distUnit').textContent = 'm';
  $('distNum').textContent = '0';
  $('stageBadge').textContent = `${BIOMES[0].roman} · ${BIOMES[0].name}`;
  $('stageBadge').style.color = BIOMES[0].accentColor;
  updatePlayerList();
}

// =====================================================================
// First-Person Aiming + 3D Surface Reticle
// =====================================================================
const _qRet = new THREE.Quaternion(), _zAxis = new THREE.Vector3(0, 0, 1);
function computeAim() {
  const o = camera.position, f = cam.fwd;
  aim.dir.copy(f);
  aim.point = null; aim.normal = null; aim.uid = null; aim.kind = null;
  const others = [...S.players.values()].filter(p => p.hasPos);

  const reach = local.reach;

  const tryRay = (d) => {
    let bestT = reach, uidHit = null;
    for (const p of others) {
      const vx = p.dispPos.x - o.x, vy = p.dispPos.y - o.y, vz = p.dispPos.z - o.z;
      const tca = vx * d.x + vy * d.y + vz * d.z;
      if (tca < 0.5) continue;
      const d2 = vx * vx + vy * vy + vz * vz - tca * tca;
      if (d2 < 1.35 * 1.35 && tca < bestT) { bestT = tca; uidHit = p.uid; }
    }
    const hit = world.raycast(o, d, bestT);
    if (hit && hit.t > ((hit.kind === 'rocket' || hit.kind === 'hnsInteractive') ? 0.5 : 2.2) && hit.point.distanceTo(local.pos) <= reach) {
      const kind = hit.kind === 'hazard' ? 'hazard' : (hit.kind === 'rocket' ? 'rocket' : (hit.kind === 'moving' ? 'moving' : (hit.kind === 'hnsInteractive' ? 'rocket' : 'world')));
      return { point: hit.point, normal: hit.normal, uid: null, kind };
    }
    if (uidHit) {
      const p = S.players.get(uidHit);
      const n = o.clone().sub(p.dispPos).normalize();
      return { point: p.dispPos.clone(), normal: n, uid: uidHit, kind: 'player' };
    }
    return null;
  };

  let r = tryRay(f);
  if (!r) {
    // Generous subtle cone aim-assist so grabbing boulders & moving platforms mid-swing feels awesome!
    const angles = input.touchMode ? [0.035, 0.075, 0.125, 0.175] : [0.022, 0.048, 0.08];
    const d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(f, up).normalize();
    const u2 = new THREE.Vector3().crossVectors(right, f).normalize();
    outer: for (const a of angles) {
      for (let k = 0; k < 10; k++) {
        const th = k / 10 * Math.PI * 2;
        d.copy(f).addScaledVector(right, Math.cos(th) * a).addScaledVector(u2, Math.sin(th) * a).normalize();
        r = tryRay(d);
        if (r) break outer;
      }
    }
  }

  if (r) {
    aim.point = r.point; aim.normal = r.normal; aim.uid = r.uid; aim.kind = r.kind;
    targetRing.visible = true;
    targetRing.position.copy(r.point).addScaledVector(r.normal, 0.08);
    _qRet.setFromUnitVectors(_zAxis, r.normal);
    targetRing.quaternion.copy(_qRet);
    const dScale = Math.max(0.75, Math.min(2.4, r.point.distanceTo(o) * 0.028));
    targetRing.scale.setScalar(dScale);
    const col = r.kind === 'hazard' ? '#ff2e55' : (r.kind === 'player' ? '#ff5ad1' : (r.kind === 'rocket' ? '#ff9f38' : (r.kind === 'moving' ? '#38e8ff' : '#6bff95')));
    targetRing.userData.outer.material.color.set(col);
  } else {
    targetRing.visible = false;
    aim.dir.copy(f);
  }

  const ch = $('crosshair');
  ch.classList.toggle('lock', aim.kind === 'world');
  ch.classList.toggle('moving', aim.kind === 'moving');
  ch.classList.toggle('rocket', aim.kind === 'rocket');
  ch.classList.toggle('player', aim.kind === 'player');
  ch.classList.toggle('hazard', aim.kind === 'hazard');
  ch.querySelector('.ch-l').classList.toggle('on', local.hooks[0].state === 'att');
  ch.querySelector('.ch-r').classList.toggle('on', local.hooks[1].state === 'att');
}

// =====================================================================
// Visual 360° Crown Pointer Indicator (tracks the Crown holder on & off screen!)
// =====================================================================
const _cpTarget = new THREE.Vector3();
const _cpRel = new THREE.Vector3();
const _cpProj = new THREE.Vector3();
const _cpInvQ = new THREE.Quaternion();

function updateCrownPointer() {
  const el = $('crownPointer');
  if (!el) return;
  if (S.mode !== 'play' || S.gameMode !== 'tag' || !S.tag.crownUid || S.tag.crownUid === S.myUid) {
    el.classList.add('hidden');
    return;
  }
  const crownP = S.players.get(S.tag.crownUid);
  if (!crownP || !crownP.hasPos) {
    el.classList.add('hidden');
    return;
  }

  const W = window.innerWidth, H = window.innerHeight;
  _cpTarget.set(crownP.dispPos.x, crownP.dispPos.y + 1.55, crownP.dispPos.z);
  const dist = Math.round(local.pos.distanceTo(crownP.dispPos));
  const isFrozen = !!(crownP.state && crownP.state.f);

  // Camera-local vector (+X = screen right, +Y = screen up, -Z = forward into view!)
  camera.updateMatrixWorld();
  _cpRel.copy(_cpTarget).sub(camera.position).applyQuaternion(_cpInvQ.copy(camera.quaternion).invert());
  const forward = -_cpRel.z;
  _cpProj.copy(_cpTarget).project(camera);

  const onScreen = forward > 0.25 && Math.abs(_cpProj.x) <= 0.88 && Math.abs(_cpProj.y) <= 0.84;
  el.classList.remove('hidden');
  el.classList.toggle('is-onscreen', onScreen);
  el.classList.toggle('is-frozen', isFrozen);
  $('cpIcon').textContent = isFrozen ? '👑❄️' : '👑';
  $('cpDist').textContent = `${dist}m`;
  const arrow = el.querySelector('.cp-arrow');

  if (onScreen) {
    const sx = Math.max(46, Math.min(W - 46, (_cpProj.x + 1) * 0.5 * W));
    const sy = Math.max(46, Math.min(H - 46, (1 - _cpProj.y) * 0.5 * H - 36));
    el.style.left = `${sx.toFixed(1)}px`;
    el.style.top = `${sy.toFixed(1)}px`;
    arrow.style.transform = 'rotate(0deg)';
  } else {
    // 2D screen direction (+dx = right, +dy = down in CSS pixels)
    let dx = _cpRel.x;
    let dy = -_cpRel.y;
    if (forward < 0) {
      // Target is behind the camera: unless steeply above/below, bias cleanly to the bottom edge
      // (universal "behind you!" indicator) while preserving exact left/right turn direction!
      const behindPush = -forward * 0.55 - Math.abs(_cpRel.y);
      if (behindPush > 0) dy = Math.max(dy, behindPush);
    }
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) { dx = 0; dy = 1; }
    else { dx /= len; dy /= len; }
    const rx = Math.max(80, W * 0.43);
    const ry = Math.max(70, H * 0.39);
    const sx = Math.max(66, Math.min(W - 66, W * 0.5 + dx * rx));
    const sy = Math.max(60, Math.min(H - 60, H * 0.5 + dy * ry));
    const deg = Math.atan2(dx, -dy) * (180 / Math.PI);
    // Orbit the arrow cleanly OUTSIDE the pill perimeter at every angle (zero text overlap!)
    const pillRx = (el.offsetWidth || 84) * 0.5 + 14;
    const pillRy = (el.offsetHeight || 34) * 0.5 + 14;
    const ax = dx * pillRx;
    const ay = dy * pillRy;
    el.style.left = `${sx.toFixed(1)}px`;
    el.style.top = `${sy.toFixed(1)}px`;
    arrow.style.transform = `translate(${ax.toFixed(1)}px, ${ay.toFixed(1)}px) rotate(${deg.toFixed(1)}deg)`;
  }
}

// =====================================================================
// Main Loop
// =====================================================================
let last = performance.now();
let acc = 0;
let sendT = 0;
let listT = 0;
const tmpV = new THREE.Vector3();
const moveV = new THREE.Vector3();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  world.update(dt);
  if (S.mode === 'play') playUpdate(dt, now);
  else menuUpdate(dt, now);

  updateParticles(dt);
  updatePopups(dt);
  skyMesh.position.copy(camera.position);
  renderer.render(scene, camera);
}

function menuUpdate(dt, now) {
  local.frozen = false;
  const isApp = appearance.isOpen;
  appearance.tick(dt);
  const bounce = Math.abs(Math.sin(now * 0.0032));
  const isNarrow = window.innerWidth <= 780;

  if (isApp) {
    // Frame the character cleanly in the interactive preview stage (left half on desktop, top 38% on mobile!)
    const px = isNarrow ? 0 : 1.72;
    const py = isNarrow ? (1.02 + bounce * 0.14) : (1.16 + bounce * 0.22);
    local.pos.set(px, py, -0.4);
    local.vel.set(0, Math.cos(now * 0.0032) * 1.8, 0);
    myAvatar.setFirstPerson(false);
    // Keep floating tag & #1 crown tucked away during appearance preview so every hat is 100% unobstructed!
    myAvatar.tag.visible = false;
    myAvatar.leaderCrown.visible = false;
    myAvatar.update(dt, local.pos, local.vel, appearance.previewYaw, local.hooks, null, camera.position);

    if (isNarrow) {
      // Pull back & pitch down so full body + tallest hats sit cleanly inside the top 38% portrait stage!
      camera.position.set(0, 1.48, -8.8);
      camera.lookAt(0, -0.82, -0.4);
      camera.fov = 55;
    } else {
      camera.position.set(0.15, 1.92, -4.65);
      camera.lookAt(0.15, 1.56, 10);
      camera.fov = 58;
    }
    camera.updateProjectionMatrix();
  } else {
    // Showcase your floppy character prominently in the OPEN LEFT HALF of the screen
    // (remember: facing +Z, +X is viewer's LEFT and -X is viewer's RIGHT where the menu card sits!)
    local.pos.set(1.65, 1.0 + bounce * 0.38, -0.4);
    local.vel.set(0, Math.cos(now * 0.0032) * 3.0, 0);
    myAvatar.setFirstPerson(false);
    myAvatar.leaderCrown.visible = S.leaderUid === S.myUid;
    myAvatar.update(dt, local.pos, local.vel, Math.PI + 0.25 + Math.sin(now * 0.0014) * 0.28, local.hooks, null, camera.position);

    const sway = Math.sin(now * 0.0005) * 0.35;
    camera.position.set(0.35 + sway, 2.08 + Math.sin(now * 0.0009) * 0.12, -5.15);
    camera.lookAt(0.2, 1.95, 12);
    camera.fov = 62; camera.updateProjectionMatrix();
  }
  sun.position.set(-28, 52, 24); sun.target.position.set(0, 4, 24);
  world.ensureAhead(0, 0);
  world.stepRocket(dt);
  updateAtmosphereAndWeather(local.pos, dt, now * 0.001);
  updateMusic(0, dt, 0.58, 'endless');
  updateClouds(40);
  for (const p of S.players.values()) p.avatar.setVisible(false);
}

function playUpdate(dt, now) {
  // ---- first-person camera look ----
  const [lx, ly] = input.consumeLook(dt);
  const sens = 0.0022 * S.settings.sens;
  const dYaw = -lx * sens;
  const dPitch = -ly * sens * (S.settings.invertY ? -1 : 1);
  cam.yaw += dYaw;
  cam.pitch = Math.max(-1.42, Math.min(1.42, cam.pitch + dPitch));
  cam.yawVel = dt > 1e-4 ? Math.max(-12, Math.min(12, dYaw / dt)) : 0;
  cam.pitchVel = dt > 1e-4 ? Math.max(-12, Math.min(12, dPitch / dt)) : 0;

  const cp = Math.cos(cam.pitch);
  cam.fwd.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp);
  cam.right.set(-Math.cos(cam.yaw), 0, Math.sin(cam.yaw));
  cam.up.crossVectors(cam.right, cam.fwd).normalize();

  // ---- remote players display & Doppler flyby swoosh detection ----
  const others = [];
  const pulls = [];
  const isPausedNow = !$('pause').classList.contains('hidden');
  let maxActiveZ = local.pos.z;
  for (const p of S.players.values()) {
    if (!p.state) { p.avatar.setVisible(false); continue; }
    const st = p.state;
    // Short extrapolation cap (45ms) + smooth velocity interpolation eliminates dead-reckoning tangent overshoot!
    const age = Math.min(0.045, Math.max(0, (now - p.lastRecv) / 1000));
    tmpV.set(st.p[0] + st.v[0] * age, st.p[1] + st.v[1] * age, st.p[2] + st.v[2] * age);
    const jumped = p.dispPos.distanceTo(tmpV) > 14;
    if (jumped) {
      p.dispPos.copy(tmpV);
      p.dispVel.set(st.v[0], st.v[1], st.v[2]);
    } else {
      const kPos = 1 - Math.exp(-14 * dt);
      p.dispPos.lerp(tmpV, kPos);
      p.dispVel.x += (st.v[0] - p.dispVel.x) * kPos;
      p.dispVel.y += (st.v[1] - p.dispVel.y) * kPos;
      p.dispVel.z += (st.v[2] - p.dispVel.z) * kPos;
    }
    p.avatar.setVisible(true);
    if (p.honking) {
      sfx.honkSetVol(p.uid, Math.max(0.05, 1 - p.dispPos.distanceTo(local.pos) / 95));
    }

    // Doppler flyby swoosh when a remote player zips rapidly past you!
    p.dopplerCD = Math.max(0, (p.dopplerCD || 0) - dt);
    const rdx = p.dispPos.x - local.pos.x;
    const rdy = p.dispPos.y - local.pos.y;
    const rdz = p.dispPos.z - local.pos.z;
    const rDist = Math.hypot(rdx, rdy, rdz);
    const rvx = p.dispVel.x - local.vel.x;
    const rvy = p.dispVel.y - local.vel.y;
    const rvz = p.dispVel.z - local.vel.z;
    const relSpeed = Math.hypot(rvx, rvy, rvz);
    const closing = rDist > 0.01 ? -(rdx * rvx + rdy * rvy + rdz * rvz) / rDist : 0;

    if (!isPausedNow && !jumped && p.dopplerCD <= 0 && relSpeed >= 22 && Math.abs(rDist - (p.prevDist ?? 999)) < 15) {
      const tCPA = (closing * rDist) / (relSpeed * relSpeed);
      const upcomingPass = tCPA > 0.02 && tCPA < 0.28 && closing > 8;
      const crossedPass = (p.prevClosing || 0) > 4 && closing <= 4 && rDist < 19;
      if (upcomingPass || crossedPass) {
        const dtUse = upcomingPass ? tCPA : 0;
        const cx = rdx + rvx * dtUse, cy = rdy + rvy * dtUse, cz = rdz + rvz * dtUse;
        const missDist = Math.hypot(cx, cy, cz);
        if (missDist < 18.5) {
          const invD = 1 / Math.max(0.5, rDist);
          const panStart = Math.max(-0.92, Math.min(0.92, (rdx * cam.right.x + rdz * cam.right.z) * invD));
          const ex = rdx + rvx * (dtUse + 0.34), ey = rdy + rvy * (dtUse + 0.34), ez = rdz + rvz * (dtUse + 0.34);
          const invE = 1 / Math.max(0.5, Math.hypot(ex, ey, ez));
          const panEnd = Math.max(-0.92, Math.min(0.92, (ex * cam.right.x + ez * cam.right.z) * invE));
          const closeness = Math.max(0.18, Math.min(1.0, 1 - missDist / 20));
          sfx.dopplerSwoosh(relSpeed, panStart, panEnd, closeness);
          p.dopplerCD = 1.35;
        }
      }
    }
    p.prevClosing = closing;
    p.prevDist = rDist;

    const rGrounded = !!st.g;
    const rAnchored = !!st.a;
    others.push({ uid: p.uid, pos: p.dispPos, vel: p.dispVel, grounded: rGrounded, worldAnchored: rAnchored });
    maxActiveZ = Math.max(maxActiveZ, p.dispPos.z);
    for (const h of st.h) {
      if (h[0] === 2 && h[5] === S.myUid) {
        pulls.push({ uid: p.uid, anchor: p.dispPos, vel: p.dispVel, len: h[4], grounded: rGrounded, worldAnchored: rAnchored });
      }
    }
  }

  // Stream endless 10km+ course smoothly around all active players (+ flying secret rocket!)
  let minActiveZ = local.pos.z;
  for (const p of S.players.values()) if (p.hasPos) minActiveZ = Math.min(minActiveZ, p.dispPos.z);
  const rkLeadZ = (world.rocket && world.rocket.state === 'flying') ? world.rocket.pos.z + 90 : maxActiveZ;
  world.ensureAhead(Math.max(maxActiveZ, rkLeadZ), minActiveZ);

  // ---- physics substeps ----
  const mv = input.move;
  moveV.set(0, 0, 0).addScaledVector(cam.right, mv.x).addScaledVector(tmpV.set(Math.sin(cam.yaw), 0, Math.cos(cam.yaw)), mv.y);
  const ctl = { move: moveV, jump: input.jump, reel: input.reel, slack: input.slack };
  acc += dt;
  const STEP = 1 / 120;
  let steps = 0;
  while (acc >= STEP && steps < 8) { local.step(STEP, ctl, others, pulls, S.myUid); acc -= STEP; steps++; }
  if (steps >= 8) acc = 0;

  // Handle gameplay events
  let hitHazard = false;
  for (const e of local.events) {
    if (e.type === 'attach') {
      spawnPuff(e.point, e.normal, '#fff8eb', 5);
      spawnSparks(e.point, e.normal, e.moving ? '#4ff2ff' : '#ffe35c', 9);
      myAvatar.impact(6);
      if (S.gameMode === 'tag' && e.holdId > 0) {
        sendEvent({ type: 'grabHold', holdId: e.holdId });
      } else if (S.gameMode === 'hideseek' && e.holdId > 0) {
        if (e.holdId === HNS_CRYSTAL_ID) {
          sfx.hnsCrystal(0.8);
          spawnSparks(e.point, e.normal, '#e879f9', 14);
          sendT = 1; // push immediate snapshot so host registers crystal hand with zero delay!
        } else if (
          e.holdId === HNS_HIDE_MINUS_ID || e.holdId === HNS_HIDE_PLUS_ID ||
          e.holdId === HNS_GAME_MINUS_ID || e.holdId === HNS_GAME_PLUS_ID
        ) {
          if (e.arm !== undefined) local.release(e.arm);
          if (S.hns.phase === 'lobby') {
            sfx.click();
            const isPlus = e.holdId === HNS_HIDE_PLUS_ID || e.holdId === HNS_GAME_PLUS_ID;
            const lbl = e.holdId === HNS_HIDE_MINUS_ID ? '-5s' : (e.holdId === HNS_HIDE_PLUS_ID ? '+5s' : (e.holdId === HNS_GAME_MINUS_ID ? '-30s' : '+30s'));
            spawnSparks(e.point, e.normal, isPlus ? '#52ff9a' : '#ff5268', 12);
            popup(lbl, e.point, isPlus ? '#52ff9a' : '#ff6b7a');
            sendEvent({ type: 'hnsAdjust', holdId: e.holdId });
          }
        }
      }
    } else if (e.type === 'hazardGrab') {
      spawnSparks(e.point, e.normal, '#ff2e55', 10);
      popup('ZAP!', e.point, '#ff4d6d');
      cam.shake = Math.max(cam.shake, 0.16);
    } else if (e.type === 'armBreak') {
      spawnSparks(e.point, e.normal, '#ffe066', 16);
      popup('SNAP! 🦴', e.point, '#ff6b6b');
      cam.shake = Math.max(cam.shake, 0.48);
      unlockAchievement('broke_arm');
    } else if (e.type === 'landScenic') {
      if (S.gameMode === 'endless') unlockAchievement('endless_out_island');
      else if (S.gameMode === 'hideseek') unlockAchievement('hns_out_island');
    } else if (e.type === 'deadHalt') {
      if (now > S.haltSuppressUntil) {
        if (e.peak >= 100) {
          popup('DEAD HALT! 💥', e.point || local.pos, '#ff9500');
          cam.shake = Math.max(cam.shake, 0.78);
          unlockAchievement('halt_60');
          unlockAchievement('halt_100');
        } else if (e.peak >= 60) {
          popup('SPLAT! 🛑', e.point || local.pos, '#ff4d6d');
          cam.shake = Math.max(cam.shake, 0.45);
          unlockAchievement('halt_60');
        }
      }
    } else if (e.type === 'hazardHit') {
      hitHazard = true;
      spawnExplosion(e.point);
    } else if (e.type === 'yoink') {
      popup('YOINK!', e.point || local.pos, '#ff5ad1');
      sendEvent({ type: 'yoink', target: e.target });
      unlockAchievement('yoink_master');
    } else if (e.type === 'yoinked') {
      popup('GRABBED!', local.pos, '#ff9f43');
      cam.shake = 0.18;
    } else if (e.type === 'bonk') {
      popup('BONK!', local.pos, '#4dd6ff');
      cam.shake = Math.min(0.8, e.speed / 32);
      myAvatar.impact(e.speed);
    } else if (e.type === 'boing') {
      spawnPuff(e.point || local.pos, new THREE.Vector3(0, 1, 0), '#ff6bd6', 10);
      myAvatar.impact(18);
      cam.dip = 0.35;
      sendEvent({ type: 'boing' });
      S.runBoings++;
      if (S.runBoings >= 3) unlockAchievement('bounce_triple');
    } else if (e.type === 'land') {
      myAvatar.impact(e.impact);
      cam.dip = Math.min(0.38, e.impact * 0.012);
      if (e.impact > 28) cam.shake = Math.min(0.45, e.impact / 85);
    } else if (e.type === 'rocketCountdownStart') {
      spawnSparks(e.point, new THREE.Vector3(0, 0, -1), '#ffae42', 14);
      addFeed('🚀 Ignited the <b>SECRET ROCKET</b> — 3s to grab on!');
      sendEvent({ type: 'rocketCountdown' });
    } else if (e.type === 'rocketCountdown') {
      const distToRk = e.point ? e.point.distanceTo(local.pos) : 0;
      if (e.holding || distToRk < 85) {
        const vol = e.holding ? 1 : Math.max(0.2, 1 - distToRk / 90);
        sfx.rocketCountdown(e.num, vol);
        cam.shake = Math.max(cam.shake, (e.holding ? 0.24 : 0.10) * (4 - e.num) * 0.45);
        spawnSparks(e.point, new THREE.Vector3(0, 0, -1), '#ffae42', 10);
      }
      if (e.holding || distToRk < 65) {
        const sub = e.holding ? 'HOLD ON!! 🚀' : 'GRAB THE ROCKET TO RIDE! 🚀';
        bigText(`${e.num}...`, sub, e.num === 1 ? '#ff7b38' : '#ffd93d', 1120);
      }
    } else if (e.type === 'rocketLaunch') {
      const distToRk = e.point ? e.point.distanceTo(local.pos) : 0;
      if (e.holding || distToRk < 110) {
        const vol = e.holding ? 1 : Math.max(0.15, 1 - distToRk / 115);
        sfx.rocketLaunch(vol);
        cam.shake = Math.max(cam.shake, e.holding ? 0.72 : 0.25);
        spawnPuff(e.point, new THREE.Vector3(0, 0, -1), '#fff2c2', 16);
        spawnSparks(e.point, new THREE.Vector3(0, 0, -1), '#ff8c2e', 20);
      }
      if (e.holding) {
        bigText('BLAST OFF! 🚀', 'HOLD ON TO 1,200m!!', '#ff9f38', 1650);
        addFeed('🚀 Riding the <b>SECRET ROCKET</b>!');
        sendEvent({ type: 'rocketLaunch' });
        unlockAchievement('rocket_rider');
        S.sessionRocketRides++;
        if (S.sessionRocketRides >= 15) unlockAchievement('rocket_cheater');
      }
    } else if (e.type === 'rocketWarn') {
      if (e.holding) {
        sfx.rocketWarn(1 + (e.panic || 0) * 0.65);
        cam.shake = Math.max(cam.shake, 0.16 + (e.panic || 0) * 0.25);
      }
    } else if (e.type === 'rocketExplode') {
      const distToRk = e.point ? e.point.distanceTo(local.pos) : 0;
      spawnExplosion(e.point);
      if (e.wasHolding || distToRk < 180) {
        const vol = e.wasHolding ? 1 : Math.max(0.15, 1 - distToRk / 190);
        sfx.rocketExplode(vol);
        cam.shake = Math.max(cam.shake, e.wasHolding ? 0.95 : 0.35 * vol);
      }
      if (e.wasHolding) {
        myAvatar.impact(22);
        bigText('KABOOM!', 'GRAB SOMETHING!! 💥', '#ff5252', 1450);
        addFeed('💥 The Secret Rocket exploded at <b>1,200m</b>!');
        sendEvent({ type: 'rocketExplode' });
      }
    }
  }
  local.events.length = 0;

  // Blazing rocket exhaust smoke & embers while flying or counting down!
  if (world.rocket && world.rocket.state === 'flying') {
    const rk = world.rocket;
    const nozzlePos = tmpV.set(0, 0, -3.6).applyQuaternion(rk.quat).add(rk.pos);
    const backDir = moveV.set(0, 0, -1).applyQuaternion(rk.quat);
    const sputtering = rk.pos.z >= 1075;
    spawnPuff(nozzlePos, backDir, sputtering ? '#ff6a2e' : (Math.random() < 0.55 ? '#ffaa38' : '#fff4db'), 2);
    if (sputtering || Math.random() < 0.55) {
      spawnSparks(nozzlePos, backDir, sputtering ? '#ff4229' : '#ffe35c', sputtering ? 4 : 2);
    }
    if (rk.handsHeld > 0) {
      cam.shake = Math.max(cam.shake, sputtering ? 0.22 : 0.08);
    }
  } else if (world.rocket && world.rocket.state === 'countdown' && Math.random() < 0.65) {
    const rk = world.rocket;
    const nozzlePos = tmpV.set(0, 0, -3.5).applyQuaternion(rk.quat).add(rk.pos);
    const backDir = moveV.set(0, 0, -1).applyQuaternion(rk.quat);
    spawnPuff(nozzlePos, backDir, '#fff2c8', 1);
    spawnSparks(nozzlePos, backDir, '#ffae42', 2);
  }

  // ---- Mode-Specific Progress, HUD, Atmosphere & Void/Hazard Reset ----
  const speed = local.vel.length();
  $('speedBadge').textContent = `${Math.round(speed)} m/s`;

  // Airborne double-arm hang achievement tracker (works in any mode!)
  if (!local.grounded && local.hooks[0].state === 'att' && local.hooks[1].state === 'att') {
    S.doubleHangT += dt;
    if (S.doubleHangT >= 12) unlockAchievement('double_grab_hang');
  } else {
    S.doubleHangT = 0;
  }

  // Rolling 550ms peak speed -> dead halt tracker (suppressed during resets, teleports, freezes & portals!)
  if (local.frozen || isPausedNow || now <= S.haltSuppressUntil) {
    S.speedHist.length = 0;
  } else {
    S.speedHist.push({ t: now, spd: speed });
    while (S.speedHist.length && now - S.speedHist[0].t > 550) S.speedHist.shift();
    if (speed <= 4.0 && S.speedHist.length > 1) {
      let peakSpd = 0;
      for (const h of S.speedHist) if (h.spd > peakSpd) peakSpd = h.spd;
      if (peakSpd >= 60) {
        unlockAchievement('halt_60');
        if (peakSpd >= 100) unlockAchievement('halt_100');
        S.speedHist.length = 0;
      }
    }
  }

  if (S.gameMode === 'tag') {
    const iHaveCrown = S.tag.crownUid === S.myUid;
    const myScore = Math.floor((S.tag.scores && S.tag.scores[S.myUid]) || 0);
    const freezeRem = S.tag.freezeUntil > now ? (S.tag.freezeUntil - now) / 1000 : 0;
    const isFrozen = freezeRem > 0;
    local.frozen = isFrozen;
    document.body.classList.toggle('is-frozen', isFrozen);
    document.body.classList.toggle('has-crown', iHaveCrown);
    if (!isFrozen && S.tag.wasFrozen) {
      S.tag.wasFrozen = false;
      S.tag.freezeUntil = 0;
      sfx.go();
      bigText('UNFROZEN!', iHaveCrown ? 'KEEP THE 👑 — RUN!! 💨' : 'GO STEAL THE 👑!', '#52ff9a', 800);
      updatePlayerList();
    }
    $('distUnit').textContent = '';
    if (isFrozen) {
      const sec = Math.ceil(freezeRem);
      $('distNum').textContent = `❄️ ${sec}s`;
      $('stageBadge').textContent = iHaveCrown ? `👑 FROZEN WITH CROWN · ${myScore} pts` : 'FROZEN ON MAIN ISLAND';
      $('stageBadge').style.color = '#7dd3fc';
    } else if (iHaveCrown) {
      $('distNum').textContent = `👑 ${myScore} pts`;
      $('stageBadge').textContent = 'YOU HAVE THE CROWN! +1 PT/SEC — ESCAPE!';
      $('stageBadge').style.color = '#ffd93d';
    } else {
      $('distNum').textContent = S.tag.crownUid ? `${myScore} pts` : '👑 TAG';
      $('stageBadge').textContent = S.tag.crownUid
        ? `TAG ${playerName(S.tag.crownUid, false)} OR THEIR ROCK FOR 👑!`
        : 'CROWN TAG · ARENA';
      $('stageBadge').style.color = S.tag.crownUid ? '#6bff95' : '#ffd93d';
    }
    updateAtmosphereAndWeather(tmpV.set(0, 0, 20), dt, now * 0.001);
    if (local.pos.y < world.getVoidY(0)) {
      resetRun(true);
    }
  } else if (S.gameMode === 'hideseek') {
    const h = S.hns;
    const iAmSeeker = !!h.seekerUid && h.seekerUid === S.myUid;
    const iAmCaught = !!(h.caught && h.caught[S.myUid]);
    const remSec = h.phaseEndLocal > now ? Math.max(0, (h.phaseEndLocal - now) / 1000) : 0;
    const fmtClock = sec => {
      const ss = Math.max(0, Math.ceil(sec));
      const m = Math.floor(ss / 60), r = ss % 60;
      return m > 0 ? `${m}:${String(r).padStart(2, '0')}` : `${r}s`;
    };

    // Seeker is frozen & blindfolded on Main Island during Hiding Phase!
    const seekerWaiting = h.phase === 'hiding' && iAmSeeker;
    local.frozen = seekerWaiting;
    $('hnsBlindfold').classList.toggle('hidden', !seekerWaiting);
    if (seekerWaiting) {
      $('bfTimer').textContent = fmtClock(remSec);
    }

    // Trapped on the extra-large Main Island during lobby, ended, seeker hiding, or once caught!
    const trappedOnMain = h.phase === 'lobby' || h.phase === 'ended' || seekerWaiting || (h.phase === 'seeking' && iAmCaught);
    if (trappedOnMain) {
      const horiz = Math.hypot(local.pos.x, local.pos.z);
      if (horiz > HNS_MAIN_ISLAND_R + 1.0 || local.pos.y < -6 || local.pos.y > 21) {
        local.teleport(world.spawnPoint());
        if (h.phase === 'lobby') toast('🔮 Touch the Purple Crystal with everyone to start!', 1400);
        else if (iAmCaught) toast('💥 You were caught! Wait on Main Island for next round!', 1400);
      }
    } else if (local.pos.y < world.getVoidY(0)) {
      if (h.phase === 'seeking' && h.seekerUid && !iAmSeeker && !iAmCaught) {
        // Falling into the Void during the active seeking phase immediately catches the hider!
        S.stats.voidFalls = (S.stats.voidFalls || 0) + 1;
        SS('stats', S.stats);
        if (S.stats.voidFalls >= 10) unlockAchievement('void_diver');
        local.teleport(world.spawnPoint());
        cam.yaw = 0; cam.pitch = 0.08; cam.roll = 0;
        sendEvent({ type: 'hnsFallCaught' });
      } else {
        resetRun(true);
      }
    }

    world.updateHnsDisplay({
      hideTime: h.hideTime,
      gameTime: h.gameTime,
      readyCount: (h.readyUids || []).length,
      totalCount: S.players.size + 1,
      phase: h.phase,
      remSec,
      barrierVisible: trappedOnMain,
    });

    $('distUnit').textContent = '';
    if (h.phase === 'lobby') {
      $('distNum').textContent = `🔮 ${(h.readyUids || []).length}/${S.players.size + 1}`;
      $('stageBadge').textContent = `HIDE ${h.hideTime}s · GAME ${fmtClock(h.gameTime)} · GRAB PURPLE CRYSTAL!`;
      $('stageBadge').style.color = '#d8b4fe';
    } else if (h.phase === 'hiding') {
      $('distNum').textContent = `🌑 ${fmtClock(remSec)}`;
      $('stageBadge').textContent = iAmSeeker ? '🙈 SEEKER WAITING — HIDERS SCATTERING!' : 'RUN & HIDE IN THE VOID!';
      $('stageBadge').style.color = '#c084fc';
    } else if (h.phase === 'seeking') {
      $('distNum').textContent = `👁️ ${fmtClock(remSec)}`;
      $('stageBadge').textContent = iAmSeeker
        ? 'SEEKER — SLAP EVERY HIDER!'
        : (iAmCaught ? 'CAUGHT! TRAPPED ON MAIN ISLAND' : 'STAY HIDDEN IN THE DARK!');
      $('stageBadge').style.color = iAmSeeker ? '#f0abfc' : (iAmCaught ? '#9ee8ff' : '#a78bfa');
    } else {
      $('distNum').textContent = h.winner === 'seeker' ? '👁️ SEEKER WINS' : '🌑 HIDERS WIN';
      $('stageBadge').textContent = `NEXT ROUND IN ${fmtClock(remSec)}…`;
      $('stageBadge').style.color = '#ffd93d';
    }
    // Pure Pitch-Black Void atmosphere (BIOMES[6])!
    updateAtmosphereAndWeather(tmpV.set(local.pos.x, local.pos.y, 11000), dt, now * 0.001);
  } else if (S.gameMode === 'challenge') {
    // Anti-bypass check: going around, over, or under any Needle window sends you back with "NICE TRY!"
    let bypassedNeedle = false;
    const prevP = S.chal.prevPos;
    if (prevP && local.pos.z > prevP.z && (local.pos.z - prevP.z) < 28) {
      for (const g of CHALLENGE_NEEDLES) {
        if (prevP.z < g.z && local.pos.z >= g.z) {
          const t = (g.z - prevP.z) / Math.max(1e-5, local.pos.z - prevP.z);
          const cx = prevP.x + (local.pos.x - prevP.x) * t;
          const cy = prevP.y + (local.pos.y - prevP.y) * t;
          if (Math.abs(cx - g.cx) > g.openW * 0.5 + 0.35 || Math.abs(cy - g.cy) > g.openH * 0.5 + 0.35) {
            bypassedNeedle = true;
            break;
          }
        }
      }
    }
    if (bypassedNeedle) {
      resetRun(true, false, 'niceTry');
    } else if (hitHazard) {
      resetRun(true, false, 'hazard');
    } else if (local.pos.y < world.getVoidY(local.pos.z)) {
      resetRun(true, false, 'void');
    } else {
      if (!S.chal.prevPos) S.chal.prevPos = new THREE.Vector3();
      S.chal.prevPos.copy(local.pos);
      // Check checkpoint island arrival!
      for (const cp of world.checkpoints) {
        if (cp.idx <= S.chal.cp) continue;
        const dh = Math.hypot(local.pos.x - cp.x, local.pos.z - cp.z);
        const dy = local.pos.y - cp.y;
        if (dh <= (cp.isFinish ? 9.2 : 6.8) && dy >= -1.2 && dy <= 7.5) {
          S.chal.cp = cp.idx;
          world.activateCheckpoint(cp.idx);
          spawnSparks(new THREE.Vector3(cp.x, cp.y + 1.5, cp.z), new THREE.Vector3(0, 1, 0), cp.isFinish ? '#ffe14d' : '#52ff9a', 20);
          if (cp.isFinish) {
            S.chal.finished = true;
            S.chal.finishMs = performance.now() - S.chal.startTime;
            sfx.challengeWin();
            const isBest = !S.chalBestMs || S.chal.finishMs < S.chalBestMs;
            if (isBest) { S.chalBestMs = Math.round(S.chal.finishMs); SS('chalBestMs', S.chalBestMs); }
            bigText('🏆 SUMMIT!', `${formatTime(S.chal.finishMs)} · ${S.chal.deaths} deaths${isBest ? ' ★ NEW BEST!' : ''}`, '#ffe14d', 3200);
            addFeed(`🏆 Cleared all 10 Challenge stages in <b>${formatTime(S.chal.finishMs)}</b> (${S.chal.deaths} deaths)!`);
            sendEvent({ type: 'chalWin', ms: S.chal.finishMs, deaths: S.chal.deaths });
            unlockAchievement('challenge_clear');
            if (S.chal.deaths <= 5) unlockAchievement('challenge_clean');
          } else {
            const st = CHALLENGE_STAGES[cp.idx];
            sfx.checkpoint();
            bigText(`CHECKPOINT ${cp.idx}!`, `Stage ${cp.idx + 1}: ${st.name} — ${st.subtitle}`, '#52ff9a', 1500);
            addFeed(`🚩 Reached <b>Stage ${cp.idx + 1} · ${st.name}</b>!`);
            sendEvent({ type: 'chalCp', cp: cp.idx });
          }
          syncBestAndCrown(true);
          updatePlayerList();
          break;
        }
      }
      const st = CHALLENGE_STAGES[Math.min(10, S.chal.cp)];
      const elapsed = S.chal.finished ? S.chal.finishMs : (performance.now() - S.chal.startTime);
      $('distUnit').textContent = '';
      $('distNum').textContent = S.chal.cp >= 10 ? '🏆 CLEAR' : `STAGE ${S.chal.cp + 1}/10`;
      $('stageBadge').textContent = `${st.name} · ${formatTime(elapsed)}`;
      $('stageBadge').style.color = S.chal.cp >= 10 ? '#ffe14d' : '#6bff95';
      // Progressive dramatic sunset -> twilight sky shift as you ascend the 10-stage gauntlet!
      const mappedZ = Math.max(0, Math.min(2400, (local.pos.z / 1068) * 1950));
      updateAtmosphereAndWeather(tmpV.set(local.pos.x, local.pos.y, mappedZ), dt, now * 0.001);
    }
  } else {
    // ---- MODE: ENDLESS ----
    const ridingRocket = !!(world.rocket && world.rocket.state === 'flying' && local.hooks.some(h => h.state === 'att' && h.bodyId === ROCKET_BODY_ID));
    const holdingIsland = !ridingRocket && local.hooks.some(h => h.state === 'att' && !h.targetUid && h.bodyId !== ROCKET_BODY_ID);
    const curZ = local.pos.z;
    if (ridingRocket) {
      S.hyperSpeedDist = 0;
      S.hyperGraceT = 0;
      S.flowSpeedDist = 0;
      S.flowGraceT = 0;
      S.alwaysHeldStartZ = null;
    } else {
      if (local.pos.y - world.estimateFloorY(curZ) >= 100) unlockAchievement('sky_high');
      if (speed >= 85) unlockAchievement('mach_swinger');
      const dz = Math.max(0, curZ - S.prevEndlessZ);
      if (speed >= 89) {
        S.hyperGraceT = 0.25;
        S.hyperSpeedDist += dz;
        if (S.hyperSpeedDist >= 800) unlockAchievement('hyper_bolt');
      } else {
        S.hyperGraceT = Math.max(0, S.hyperGraceT - dt);
        if (S.hyperGraceT <= 0) S.hyperSpeedDist = 0;
      }
      if (speed >= 60) {
        S.flowGraceT = 0.35;
        S.flowSpeedDist += dz;
        if (S.flowSpeedDist >= 3000) unlockAchievement('flow_state');
        if (S.flowSpeedDist >= 8000) unlockAchievement('solved_game');
      } else {
        S.flowGraceT = Math.max(0, S.flowGraceT - dt);
        if (S.flowGraceT <= 0) S.flowSpeedDist = 0;
      }
      if (holdingIsland) {
        if (S.alwaysHeldStartZ === null) S.alwaysHeldStartZ = curZ;
        const heldForward = curZ - S.alwaysHeldStartZ;
        if (heldForward >= 300) unlockAchievement('cautious');
        if (heldForward >= 1000) unlockAchievement('coward');
      } else {
        S.alwaysHeldStartZ = null;
      }
    }
    S.prevEndlessZ = curZ;

    // Secret Temple Portal inside the archway on the very first left-side out-island!
    if (world.secretPortal && now > S.portalCooldownUntil) {
      const pt = world.secretPortal;
      if (
        Math.abs(local.pos.x - pt.x) <= pt.halfW &&
        Math.abs(local.pos.y - pt.y) <= pt.halfH &&
        Math.abs(local.pos.z - pt.z) <= pt.halfD
      ) {
        const dest = world.getTemplePortalExit();
        if (dest) {
          S.portalCooldownUntil = now + 2600;
          S.haltSuppressUntil = now + 900;
          S.speedHist.length = 0;
          S.hyperSpeedDist = 0;
          S.hyperGraceT = 0;
          S.flowSpeedDist = 0;
          S.flowGraceT = 0;
          S.alwaysHeldStartZ = null;
          local.teleport(dest.spawnPos);
          local.vel.set(0, 2.5, 6.5);
          cam.yaw = 0; cam.pitch = 0.06; cam.roll = 0;
          cam.shake = 0.42;
          S.prevEndlessZ = local.pos.z;
          sfx.portalWarp();
          spawnSparks(dest.spawnPos, new THREE.Vector3(0, 0, 1), '#ffcf4d', 28);
          spawnPuff(dest.spawnPos, new THREE.Vector3(0, 1, 0), '#ff6b6b', 16);
          bigText('⛩️ TEMPLE PORTAL!', 'Warped straight to V · The Temples!', '#ffae52', 2200);
          addFeed('⛩️ Discovered the <b>SECRET TEMPLE PORTAL</b> to <b>The Temples</b>!');
        }
      }
    }

    const signedDist = Math.floor(local.pos.z - START_Z);
    if (local.pos.z - START_Z <= -100) unlockAchievement('wrong_way');
    if (local.pos.z - START_Z <= -250) unlockAchievement('wrong_way_250');

    S.runDist = Math.max(0, signedDist);
    if (S.runDist > S.runMaxDist) {
      S.runMaxDist = S.runDist;
      if (S.runMaxDist > S.bestDist) {
        if (!S.runBeatBest && S.runStartBest >= 15) {
          sfx.newBest();
          bigText('NEW BEST!', `Passed ${S.runStartBest}m!`, '#ffd93d', 900);
        }
        S.runBeatBest = true;
        const prevBest = S.bestDist;
        S.bestDist = S.runMaxDist;
        SS('bestDist', S.bestDist);
        for (const tier of UNLOCK_TIERS) {
          if (tier.minDist > 0 && prevBest < tier.minDist && S.bestDist >= tier.minDist) {
            addFeed(`🎁 Unlocked <b style="color:${tier.accent}">${tier.name}</b> colors &amp; hats!`);
          }
        }
        syncBestAndCrown();
      }
    }
    $('distUnit').textContent = 'm';
    $('distNum').textContent = String(signedDist);
    $('distNum').style.color = signedDist < 0 ? '#67e8f9' : '';

    // Smoothly blend sky, lighting, clouds, fog & weather across all 7 zones!
    updateAtmosphereAndWeather(local.pos, dt, now * 0.001);
    const curStage = atmoState.biomeIndex;
    if (curStage !== S.runStageIdx) {
      S.runStageIdx = curStage;
      const bm = BIOMES[curStage];
      $('stageBadge').textContent = `${bm.roman} · ${bm.name}`;
      $('stageBadge').style.color = bm.accentColor;
      if (curStage > S.runMaxStageIdx) {
        S.runMaxStageIdx = curStage;
        sfx.milestone();
        bigText(`${bm.roman} · ${bm.name.toUpperCase()}`, bm.subtitle, bm.accentColor, 1750);
        addFeed(`✨ Reached <b style="color:${bm.accentColor}">${bm.name}</b> (${S.runDist}m)!`);
      }
    }

    if (local.pos.y < world.getVoidY(local.pos.z)) {
      resetRun(true);
    }
  }

  // ---- First-person camera placement (inside character head!) ----
  cam.dip += (0 - cam.dip) * Math.min(1, dt * 11);
  // Subtle banking roll into sideways swing momentum
  const sideSpeed = local.vel.dot(cam.right);
  const targetRoll = local.anyAttached() ? Math.max(-0.11, Math.min(0.11, -sideSpeed * 0.0028)) : 0;
  cam.roll += (targetRoll - cam.roll) * Math.min(1, dt * 7);

  cam.pos.set(local.pos.x, local.pos.y + 0.56 - cam.dip, local.pos.z);
  camera.position.copy(cam.pos);
  if (cam.shake > 0) {
    cam.shake = Math.max(0, cam.shake - dt * 2.2);
    camera.position.add(tmpV.set((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(cam.shake * 0.45));
  }
  camera.up.copy(cam.up);
  // Apply subtle swing banking roll cleanly around camera forward axis
  if (Math.abs(cam.roll) > 0.0005) {
    camera.up.applyAxisAngle(cam.fwd, cam.roll);
  }
  camera.lookAt(tmpV.copy(camera.position).add(cam.fwd));
  const targetFov = 80 + Math.min(18, Math.max(0, speed - 14) * 0.34);
  cam.fov += (targetFov - cam.fov) * (1 - Math.exp(-5 * dt));
  camera.fov = cam.fov;
  camera.updateProjectionMatrix();
  const isPaused = !$('pause').classList.contains('hidden');
  const forwardSpeed = Math.max(0, local.vel.z);
  setWind(isPaused ? 0 : forwardSpeed, dt);
  updateMusic(local.pos.z, dt, isPaused ? 0.45 : 1.0, S.gameMode);

  // Aim reticle & Crown Tag directional pointer (computed from live FP camera!)
  computeAim();
  updateCrownPointer();

  // ---- Local first-person floppy body & visible left/right stretchy arms! ----
  cam.aspect = camera.aspect;
  myAvatar.setFirstPerson(true);
  myAvatar.update(dt, local.pos, local.vel, cam.yaw, local.hooks, cam);

  // ---- Remote players (with pupils tracking the closest other player!) ----
  const codes = ['idle', 'fly', 'att', 'ret'];
  const activePeers = [];
  for (const p of S.players.values()) if (p.state && p.hasPos) activePeers.push(p);
  const lookTargetV = tmpV;
  for (const p of activePeers) {
    const hooks = p.state.h.map(h => {
      const tip = new THREE.Vector3(h[1], h[2], h[3]);
      const grabbingMe = (h[0] === 2 && h[5] === S.myUid);
      if (h[0] === 2 && h[5]) {
        if (grabbingMe) tip.copy(local.pos);
        else { const t = S.players.get(h[5]); if (t) tip.copy(t.dispPos); }
      }
      const normal = h.length >= 9 ? new THREE.Vector3(h[6], h[7], h[8]) : new THREE.Vector3(0, 1, 0);
      return { state: codes[h[0]] || 'idle', tip, len: h[4] || 1, normal, grabbingMe };
    });

    // Find closest other player (local player or another peer) for pupil tracking!
    let bestD2 = p.dispPos.distanceToSquared(local.pos);
    lookTargetV.set(local.pos.x, local.pos.y + 0.56, local.pos.z);
    for (const q of activePeers) {
      if (q === p) continue;
      const d2 = p.dispPos.distanceToSquared(q.dispPos);
      if (d2 < bestD2) {
        bestD2 = d2;
        lookTargetV.set(q.dispPos.x, q.dispPos.y + 0.56, q.dispPos.z);
      }
    }
    p.avatar.setFrozen(!!(p.state && p.state.f));
    p.avatar.update(dt, p.dispPos, p.dispVel, p.state.y, hooks, null, lookTargetV);
  }

  // ---- Network send ----
  sendT += dt;
  if (sendT >= 0.083) {
    sendT = 0;
    const netDist = S.gameMode === 'challenge' ? S.chal.cp : S.runMaxDist;
    net.toHost({ t: 's', s: local.netState(cam.yaw, netDist, S.bestDist) }, S.myUid);
  }
  hostTick(dt);

  // Shadows & clouds track the player smoothly along the course (warm right-side sunset sun!)
  sun.position.set(local.pos.x - 36, local.pos.y + 58, local.pos.z + 32);
  sun.target.position.set(local.pos.x, local.pos.y, local.pos.z + 18);
  updateClouds(S.gameMode === 'tag' ? 0 : (S.gameMode === 'hideseek' ? 11000 : local.pos.z));

  listT += dt;
  if (listT > 0.5) { listT = 0; updatePlayerList(); }
}

// =====================================================================
// Boot
// =====================================================================
buildMenu();
applyTouchMode();
updatePlayerList();
const params = new URLSearchParams(location.search);
const hashMatch = (location.hash || '').match(/room=([A-Za-z0-9]+)/i);
const roomParam = (params.get('room') || (hashMatch ? hashMatch[1] : '') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
if (roomParam && roomParam !== 'SOLO') {
  $('codeInput').value = roomParam;
  if (roomParam === 'PUBLIC' || roomParam === 'PLAY') {
    startMatch('public', null, true);
  } else {
    startMatch('join', roomParam, true);
  }
}
requestAnimationFrame(frame);

// Debug / automated inspection hook
window.__swung = {
  S, H, net, local, world, cam, input, get myAvatar() { return myAvatar; }, appearance,
  startSolo, startMatch, leaveRoom, inviteLink, resetRun, addPlayer, unlockAchievement, doHonk,
  selectGameMode, applyTagState, applyHnsState, hostCheckTagRules, hostCheckHideSeek, hostTick, hostHandleLeave,
  hostStartHnsRound, hostCatchHider, hostEndHnsRound, hostAdjustHnsTimer, hostPickNextSeeker, syncHideSeekAvatars,
  syncBestAndCrown, updatePlayerList, updateCrownPointer, buildMenu,
  fireArm: (i, down) => input.cb.onWire(i, down),
  aimAt: (yaw, pitch) => { cam.yaw = yaw; cam.pitch = pitch; },
};
