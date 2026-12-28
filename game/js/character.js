import * as THREE from 'three';
import { getColorInfo } from './util.js';

const sphereGeo = new THREE.SphereGeometry(1, 26, 18);

// Shared studio/sunset environment map applied ONLY to avatar clay/hat/crown materials
// (keeps all 7 terrain biomes & The Void lighting completely unaffected!)
let avatarEnvMap = null;
const activeEnvMats = new Set();

export function setAvatarEnvMap(envTex) {
  avatarEnvMap = envTex;
  for (const m of activeEnvMats) {
    m.envMap = envTex;
    m.needsUpdate = true;
  }
}

// Procedural tileable hand-sculpted polymer-clay micro-bump & subtle sheen-variation maps
let clayBumpTex = null;
let clayRoughTex = null;
function getClayMaps() {
  if (clayBumpTex) return { bump: clayBumpTex, rough: clayRoughTex };
  const S = 256;
  const bc = document.createElement('canvas'); bc.width = bc.height = S;
  const bg = bc.getContext('2d');
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, S, S);

  const rc = document.createElement('canvas'); rc.width = rc.height = S;
  const rg = rc.getContext('2d');
  rg.fillStyle = '#525252'; // ~0.32 base roughness
  rg.fillRect(0, 0, S, S);

  // Deterministic PRNG for soft organic sculpted thumb-dimples
  let seed = 7331;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

  const stampWrapped = (ctx, x, y, r, rgba0, rgba1) => {
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const px = x + ox, py = y + oy;
        if (px + r < 0 || px - r > S || py + r < 0 || py - r > S) continue;
        const gr = ctx.createRadialGradient(px, py, 0, px, py, r);
        gr.addColorStop(0, rgba0);
        gr.addColorStop(1, rgba1);
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  // Large gentle polymer-clay sculpting undulations
  for (let i = 0; i < 65; i++) {
    const x = rnd() * S, y = rnd() * S, r = 18 + rnd() * 34;
    const bright = rnd() < 0.5;
    stampWrapped(bg, x, y, r, bright ? 'rgba(165,165,165,0.16)' : 'rgba(92,92,92,0.16)', 'rgba(128,128,128,0)');
    stampWrapped(rg, x, y, r, bright ? 'rgba(66,66,66,0.18)' : 'rgba(96,96,96,0.18)', 'rgba(82,82,82,0)');
  }
  // Fine tactile micro-grain
  for (let i = 0; i < 160; i++) {
    const x = rnd() * S, y = rnd() * S, r = 4 + rnd() * 10;
    const bright = rnd() < 0.5;
    stampWrapped(bg, x, y, r, bright ? 'rgba(155,155,155,0.11)' : 'rgba(100,100,100,0.11)', 'rgba(128,128,128,0)');
  }

  clayBumpTex = new THREE.CanvasTexture(bc);
  clayBumpTex.wrapS = clayBumpTex.wrapT = THREE.RepeatWrapping;
  clayBumpTex.repeat.set(2.5, 2.5);

  clayRoughTex = new THREE.CanvasTexture(rc);
  clayRoughTex.wrapS = clayRoughTex.wrapT = THREE.RepeatWrapping;
  clayRoughTex.repeat.set(2.5, 2.5);
  return { bump: clayBumpTex, rough: clayRoughTex };
}

// Glossy Pixar sculpted toy-clay material (or pure reflection-free Vantablack for Void Pitch Black!)
function clayMat(color, extra = {}) {
  const hexStr = typeof color === 'string' ? color.toLowerCase() : '';
  const info = hexStr ? getColorInfo(hexStr) : null;
  if (extra.noReflect || (info && info.noReflect && hexStr === '#000000')) {
    // True pitch-black void silhouette — ZERO reflections, ZERO specular, ZERO envMap!
    return new THREE.MeshBasicMaterial({ color: '#000000' });
  }
  const c = new THREE.Color(color);
  const sheenCol = c.clone().lerp(new THREE.Color('#ffffff'), 0.25);
  const maps = getClayMaps();
  const isMetallic = !!(info && info.metallic);
  const glowHex = info && info.glow ? info.glow : null;
  const emissiveCol = glowHex ? new THREE.Color(glowHex) : c;
  const m = new THREE.MeshPhysicalMaterial({
    color: c,
    roughness: isMetallic ? 0.38 : (glowHex ? 0.56 : 0.94),
    roughnessMap: maps.rough,
    bumpMap: maps.bump,
    bumpScale: 0.009,
    metalness: isMetallic ? 0.50 : 0.02,
    clearcoat: glowHex ? 1.0 : (isMetallic ? 0.88 : 0.72),
    clearcoatRoughness: glowHex ? 0.09 : (isMetallic ? 0.13 : 0.17),
    sheen: glowHex ? 0.35 : (isMetallic ? 0.08 : 0.14),
    sheenRoughness: 0.45,
    sheenColor: glowHex ? new THREE.Color(glowHex) : sheenCol,
    emissive: emissiveCol,
    emissiveIntensity: glowHex ? 0.28 : (isMetallic ? 0.11 : 0.05),
    envMap: avatarEnvMap,
    envMapIntensity: glowHex ? 0.68 : (isMetallic ? 0.58 : 0.30),
    ...extra,
  });
  activeEnvMats.add(m);
  return m;
}

function mat(color, extra = {}) {
  const c = new THREE.Color(color);
  const m = new THREE.MeshPhysicalMaterial({
    color: c,
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
    emissive: c,
    emissiveIntensity: 0.04,
    envMap: avatarEnvMap,
    envMapIntensity: 0.34,
    ...extra,
  });
  activeEnvMats.add(m);
  return m;
}

const whiteEyeMat = mat('#ffffff', { roughness: 0.14, clearcoat: 0.95, clearcoatRoughness: 0.08, emissive: '#ffffff', emissiveIntensity: 0.10 });
const sparkleMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const pupilMat = mat('#151120', { roughness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.05, emissiveIntensity: 0 });
const mouthInsideMat = new THREE.MeshStandardMaterial({ color: '#330c1f', roughness: 0.85, emissive: '#1a0510', emissiveIntensity: 0.14, side: THREE.DoubleSide });
const tongueMat = clayMat('#ff6990', { clearcoat: 0.55, clearcoatRoughness: 0.22, emissiveIntensity: 0.14, bumpScale: 0.002, side: THREE.DoubleSide });
const comicSparkMat = new THREE.MeshBasicMaterial({ color: '#ffe64d', side: THREE.DoubleSide });

// Shared unified plump pear/teardrop bean torso+head geometry (zero snowman neck seam!)
const BEAN_Z_SCALE = 0.93;
const MOUTH_ORIGIN_Y = 0.365;
let sharedBeanGeo = null;
let beanProfileSamples = null;

function getBeanProfileSamples() {
  if (beanProfileSamples) return beanProfileSamples;
  const pts = [
    [0.001, -0.54],
    [0.14, -0.525],
    [0.27, -0.47],
    [0.37, -0.37],
    [0.44, -0.23],
    [0.475, -0.07],
    [0.47, 0.10],
    [0.44, 0.27],
    [0.40, 0.43],
    [0.372, 0.57],
    [0.348, 0.69],
    [0.30, 0.79],
    [0.22, 0.865],
    [0.11, 0.908],
    [0.001, 0.92],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const curve = new THREE.SplineCurve(pts);
  beanProfileSamples = curve.getPoints(64);
  return beanProfileSamples;
}

// Exact radial contour R(y) of the pear bean body so facial features hug the clay surface seamlessly!
function getBeanRadiusAtY(y) {
  const s = getBeanProfileSamples();
  if (y <= s[0].y) return s[0].x;
  if (y >= s[s.length - 1].y) return s[s.length - 1].x;
  for (let i = 0; i < s.length - 1; i++) {
    const a = s[i], b = s[i + 1];
    if (y >= a.y && y <= b.y) {
      const t = (b.y - a.y) > 1e-6 ? (y - a.y) / (b.y - a.y) : 0;
      return a.x + (b.x - a.x) * t;
    }
  }
  return 0.40;
}

function getBeanFrontZ(x, y) {
  const R = getBeanRadiusAtY(y);
  return BEAN_Z_SCALE * Math.sqrt(Math.max(0.004, R * R - x * x));
}

function getBeanBodyGeo() {
  if (sharedBeanGeo) return sharedBeanGeo;
  const pts = [
    [0.001, -0.54],
    [0.14, -0.525],
    [0.27, -0.47],
    [0.37, -0.37],
    [0.44, -0.23],
    [0.475, -0.07],
    [0.47, 0.10],
    [0.44, 0.27],
    [0.40, 0.43],
    [0.372, 0.57],
    [0.348, 0.69],
    [0.30, 0.79],
    [0.22, 0.865],
    [0.11, 0.908],
    [0.001, 0.92],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const curve = new THREE.SplineCurve(pts);
  const sampled = curve.getPoints(36);
  sharedBeanGeo = new THREE.LatheGeometry(sampled, 36);
  sharedBeanGeo.scale(1.0, 1.0, BEAN_Z_SCALE);
  sharedBeanGeo.computeVertexNormals();
  return sharedBeanGeo;
}

// Helper: builds a smooth parametric curved patch conformed directly onto the pear bean surface!
function buildCurvedFacePatch(uSegs, vSegs, evalXY, evalOffset) {
  const zOrigin = getBeanFrontZ(0, MOUTH_ORIGIN_Y);
  const verts = [];
  const indices = [];
  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = (iu / uSegs) * 2 - 1; // -1 .. +1
      const [x, dy] = evalXY(u, v);
      const wy = MOUTH_ORIGIN_Y + dy;
      const off = evalOffset(u, v);
      const z = getBeanFrontZ(x, wy) - zOrigin + off;
      verts.push(x, dy, z);
    }
  }
  const stride = uSegs + 1;
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Shared surface-conformed joyful open D-smile + nestled inner curved tongue!
let sharedSmileGeo = null;
let sharedSmileTongueGeo = null;
let sharedShockGeo = null;
let sharedShockTongueGeo = null;

function smileLipTop(u) {
  return 0.026 + 0.018 * u * u;
}
function smileLipBot(u) {
  const env = Math.pow(Math.max(0, 1 - u * u), 0.62);
  return smileLipTop(u) - 0.148 * env;
}

function getSmileGeo() {
  if (sharedSmileGeo) return sharedSmileGeo;
  sharedSmileGeo = buildCurvedFacePatch(
    26, 12,
    (u, v) => {
      const x = u * 0.168;
      const yT = smileLipTop(u);
      const yB = smileLipBot(u);
      return [x, yB + (yT - yB) * v];
    },
    (u, v) => {
      // Hugs the clay contour seamlessly from top lip to bottom lip with soft depth
      const edge = Math.min(1 - Math.abs(u), Math.min(v, 1 - v) * 2);
      return 0.0085 + Math.min(1, edge * 3) * 0.0025;
    },
  );
  return sharedSmileGeo;
}

function getSmileTongueGeo() {
  if (sharedSmileTongueGeo) return sharedSmileTongueGeo;
  sharedSmileTongueGeo = buildCurvedFacePatch(
    20, 10,
    (u, v) => {
      // Strictly tucked INSIDE the lower half of the dark smile cavity (never overflows the chin!)
      const uIn = u * 0.66;
      const x = uIn * 0.168;
      const yB = smileLipBot(uIn) + 0.007;
      const lobe = Math.pow(Math.max(0, 1 - u * u), 0.65) * (0.056 + 0.006 * Math.cos(u * Math.PI * 1.6));
      const yT = Math.min(smileLipTop(uIn) - 0.022, yB + lobe);
      return [x, yB + (yT - yB) * v];
    },
    (u, v) => {
      // Soft pillowy curve cleanly in front of dark cavity, feathering seamlessly at edges
      const dome = Math.sin(Math.max(0, Math.min(1, v)) * Math.PI) * Math.sqrt(Math.max(0, 1 - u * u));
      return 0.0115 + dome * 0.0095;
    },
  );
  return sharedSmileTongueGeo;
}

function getShockGeo() {
  if (sharedShockGeo) return sharedShockGeo;
  sharedShockGeo = buildCurvedFacePatch(
    22, 12,
    (u, v) => {
      const x = u * 0.095;
      const span = Math.sqrt(Math.max(0, 1 - u * u)) * 0.118;
      return [x, -0.025 + (v * 2 - 1) * span];
    },
    () => 0.009,
  );
  return sharedShockGeo;
}

function getShockTongueGeo() {
  if (sharedShockTongueGeo) return sharedShockTongueGeo;
  sharedShockTongueGeo = buildCurvedFacePatch(
    16, 8,
    (u, v) => {
      const uIn = u * 0.64;
      const x = uIn * 0.095;
      const span = Math.sqrt(Math.max(0, 1 - uIn * uIn)) * 0.118;
      const yB = -0.025 - span + 0.008;
      const yT = yB + Math.pow(Math.max(0, 1 - u * u), 0.65) * 0.045;
      return [x, yB + (yT - yB) * v];
    },
    (u, v) => 0.012 + Math.sin(v * Math.PI) * Math.sqrt(Math.max(0, 1 - u * u)) * 0.007,
  );
  return sharedShockTongueGeo;
}

// Shared sculpted glossy rubber-duck body lathe for the hero Duck hat!
let sharedDuckBodyGeo = null;
function getDuckBodyGeo() {
  if (sharedDuckBodyGeo) return sharedDuckBodyGeo;
  const pts = [
    [0.001, -0.16],
    [0.16, -0.15],
    [0.25, -0.09],
    [0.27, 0.01],
    [0.22, 0.10],
    [0.12, 0.15],
    [0.001, 0.165],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  sharedDuckBodyGeo = new THREE.LatheGeometry(pts, 24);
  sharedDuckBodyGeo.scale(1.0, 1.0, 1.26);
  sharedDuckBodyGeo.computeVertexNormals();
  return sharedDuckBodyGeo;
}

// Procedural Scottish tartan plaid canvas texture for the Scottish Golf Hat!
let plaidTex = null;
function getPlaidTex() {
  if (plaidTex) return plaidTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#1f5e3b'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(20, 35, 78, 0.72)';
  g.fillRect(0, 16, 128, 32); g.fillRect(16, 0, 32, 128);
  g.fillStyle = 'rgba(212, 54, 54, 0.85)';
  g.fillRect(0, 62, 128, 8); g.fillRect(62, 0, 8, 128);
  g.fillStyle = 'rgba(245, 206, 78, 0.9)';
  g.fillRect(0, 96, 128, 4); g.fillRect(96, 0, 4, 128);
  plaidTex = new THREE.CanvasTexture(c);
  plaidTex.colorSpace = THREE.SRGBColorSpace;
  plaidTex.wrapS = plaidTex.wrapT = THREE.RepeatWrapping;
  plaidTex.repeat.set(3, 2);
  return plaidTex;
}

// Procedural Yin-Yang medallion texture for the Zenith Flow hat!
let yinYangTex = null;
function getYinYangTex() {
  if (yinYangTex) return yinYangTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const R = 58, cx = 64, cy = 64;
  g.clearRect(0, 0, 128, 128);
  // Outer bright rose-gold ring + crisp yin/yang halves
  g.fillStyle = '#fff9f0';
  g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#1b1430';
  g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, Math.PI / 2); g.fill();
  g.beginPath(); g.arc(cx, cy - R / 2, R / 2, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff9f0';
  g.beginPath(); g.arc(cx, cy + R / 2, R / 2, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(cx, cy - R / 2, R / 6.5, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#1b1430';
  g.beginPath(); g.arc(cx, cy + R / 2, R / 6.5, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#ff77d4';
  g.lineWidth = 6;
  g.beginPath(); g.arc(cx, cy, R - 2, 0, Math.PI * 2); g.stroke();
  yinYangTex = new THREE.CanvasTexture(c);
  yinYangTex.colorSpace = THREE.SRGBColorSpace;
  return yinYangTex;
}

// Procedural octagonal STOP sign texture for the Stop Sign hat!
let stopSignTex = null;
function getStopSignTex() {
  if (stopSignTex) return stopSignTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#e01e2b';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 10;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = 64 + Math.cos(a) * 56, py = 64 + Math.sin(a) * 56;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath();
  g.stroke();
  g.fillStyle = '#ffffff';
  g.font = '900 34px "Arial Black", Impact, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('STOP', 64, 66);
  stopSignTex = new THREE.CanvasTexture(c);
  stopSignTex.colorSpace = THREE.SRGBColorSpace;
  return stopSignTex;
}

// Procedural woven bamboo hat texture
let bambooTex = null;
function getBambooTex() {
  if (bambooTex) return bambooTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#deb56a'; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    g.fillStyle = y % 16 === 0 ? 'rgba(155, 102, 38, 0.32)' : 'rgba(255, 238, 185, 0.28)';
    g.fillRect(0, y, 128, 3);
  }
  for (let x = 0; x < 128; x += 12) {
    g.fillStyle = 'rgba(130, 82, 28, 0.18)';
    g.fillRect(x, 0, 2, 128);
  }
  bambooTex = new THREE.CanvasTexture(c);
  bambooTex.colorSpace = THREE.SRGBColorSpace;
  bambooTex.wrapS = bambooTex.wrapT = THREE.RepeatWrapping;
  bambooTex.repeat.set(4, 2);
  return bambooTex;
}

function makeHat(type, color) {
  const g = new THREE.Group();
  const add = (geo, m, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.castShadow = true; g.add(mesh); return mesh;
  };
  switch (type) {
    case 'duck': {
      const y = clayMat('#ffc91a', { clearcoat: 0.80, clearcoatRoughness: 0.14, emissive: '#ff9500', emissiveIntensity: 0.06, bumpScale: 0.005 });
      const orange = clayMat('#ff6914', { clearcoat: 0.75, clearcoatRoughness: 0.16, bumpScale: 0.004 });
      add(getDuckBodyGeo(), y, 0, 0.10, -0.03);
      const tail = add(new THREE.ConeGeometry(0.11, 0.22, 12), y, 0, 0.18, -0.34);
      tail.rotation.x = -1.02; tail.scale.set(0.95, 1.0, 0.72);
      for (const s of [-1, 1]) {
        const wing = add(sphereGeo, y, s * 0.255, 0.11, -0.05);
        wing.scale.set(0.085, 0.11, 0.20); wing.rotation.set(0.15, -s * 0.12, -s * 0.28);
      }
      add(sphereGeo, y, 0, 0.32, 0.12).scale.set(0.195, 0.185, 0.195);
      add(sphereGeo, orange, 0, 0.295, 0.325).scale.set(0.105, 0.048, 0.115);
      add(sphereGeo, orange, 0, 0.265, 0.305).scale.set(0.085, 0.034, 0.09);
      for (const s of [-1, 1]) {
        add(sphereGeo, pupilMat, s * 0.105, 0.365, 0.265).scale.setScalar(0.036);
        add(sphereGeo, sparkleMat, s * 0.105 + 0.011, 0.378, 0.296).scale.setScalar(0.013);
      }
      break;
    }
    case 'party':
      add(new THREE.ConeGeometry(0.25, 0.66, 20), clayMat('#ff66b2', { clearcoat: 0.65 }), 0, 0.32, 0);
      add(new THREE.TorusGeometry(0.24, 0.035, 8, 20), clayMat('#47e5ff'), 0, 0.02, 0).rotation.x = Math.PI / 2;
      add(sphereGeo, clayMat('#ffd93d', { clearcoat: 0.7 }), 0, 0.66, 0).scale.setScalar(0.105);
      g.rotation.z = 0.22;
      break;
    case 'propeller': {
      add(new THREE.SphereGeometry(0.32, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), clayMat('#4dd6ff', { clearcoat: 0.65 }), 0, -0.04, 0);
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 10), mat('#ffd93d', { metalness: 0.35 }), 0, 0.34, 0);
      const blades = new THREE.Group(); blades.position.y = 0.45;
      blades.add(new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.032, 0.12), clayMat('#ff6b6b')));
      blades.add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.032, 0.80), clayMat('#ffd93d')));
      g.add(blades); g.userData.spinner = blades;
      break;
    }
    case 'viking': {
      const steel = mat('#95a3b8', { metalness: 0.48, roughness: 0.26, clearcoat: 0.55 });
      add(new THREE.SphereGeometry(0.33, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), steel, 0, -0.05, 0);
      const horn = new THREE.ConeGeometry(0.08, 0.44, 12);
      const hornMat = clayMat('#fff3d6', { clearcoat: 0.6 });
      const h1 = add(horn, hornMat, 0.34, 0.14, 0); h1.rotation.z = -1.0;
      const h2 = add(horn, hornMat, -0.34, 0.14, 0); h2.rotation.z = 1.0;
      break;
    }
    case 'top': {
      const dark = clayMat('#2a243d', { clearcoat: 0.55, bumpScale: 0.004 });
      add(new THREE.CylinderGeometry(0.42, 0.42, 0.055, 22), dark, 0, 0.02, 0);
      add(new THREE.CylinderGeometry(0.27, 0.25, 0.50, 22), dark, 0, 0.27, 0);
      add(new THREE.CylinderGeometry(0.265, 0.265, 0.095, 22), clayMat('#ff5978', { clearcoat: 0.65 }), 0, 0.09, 0);
      g.rotation.z = 0.08;
      break;
    }
    case 'antenna': {
      const glowCol = color === '#000000' ? '#b79cff' : color;
      for (const s of [-1, 1]) {
        const st = add(new THREE.CylinderGeometry(0.024, 0.024, 0.52, 8), mat('#333'), s * 0.13, 0.22, 0); st.rotation.z = -s * 0.35;
        add(sphereGeo, clayMat(glowCol, { emissive: glowCol, emissiveIntensity: 0.55, clearcoat: 0.85 }), s * 0.23, 0.48, 0).scale.setScalar(0.088);
      }
      break;
    }
    case 'cone': {
      // Actual high-visibility orange & white striped road Traffic Cone!
      const coneOrange = clayMat('#ff6a1a', { clearcoat: 0.72, bumpScale: 0.003 });
      const stripeW = clayMat('#f8fbff', { clearcoat: 0.85, emissive: '#ffffff', emissiveIntensity: 0.12, bumpScale: 0.002 });
      add(new THREE.BoxGeometry(0.62, 0.055, 0.62), coneOrange, 0, 0.01, 0);
      add(new THREE.CylinderGeometry(0.065, 0.25, 0.64, 20), coneOrange, 0, 0.34, 0);
      add(new THREE.CylinderGeometry(0.115, 0.155, 0.13, 20), stripeW, 0, 0.44, 0);
      add(new THREE.CylinderGeometry(0.175, 0.215, 0.12, 20), stripeW, 0, 0.21, 0);
      g.rotation.z = 0.12;
      break;
    }
    case 'plunger': {
      // Classic red rubber suction cup + wooden handle plunger!
      const cupMat = clayMat('#e84a3c', { clearcoat: 0.70, bumpScale: 0.004 });
      const wood = clayMat('#c99563', { clearcoat: 0.32, bumpScale: 0.005 });
      add(new THREE.SphereGeometry(0.28, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), cupMat, 0, -0.02, 0);
      add(new THREE.CylinderGeometry(0.050, 0.060, 0.74, 12), wood, 0, 0.43, 0);
      add(sphereGeo, wood, 0, 0.80, 0).scale.setScalar(0.068);
      g.rotation.z = 0.26;
      break;
    }
    case 'chef': {
      const whiteHat = clayMat('#fffdf8', { clearcoat: 0.32, clearcoatRoughness: 0.36, sheen: 0.45, bumpScale: 0.006, emissiveIntensity: 0.05 });
      const bandTrim = mat('#ede6db', { roughness: 0.45 });
      add(new THREE.CylinderGeometry(0.27, 0.25, 0.24, 22), whiteHat, 0, 0.10, 0);
      add(new THREE.TorusGeometry(0.255, 0.03, 10, 22), bandTrim, 0, 0.01, 0).rotation.x = Math.PI / 2;
      const puffs = [
        [0, 0.37, 0, 0.24, 0.22, 0.24],
        [0.19, 0.32, 0.07, 0.175, 0.165, 0.175],
        [-0.19, 0.32, 0.07, 0.175, 0.165, 0.175],
        [0.15, 0.31, -0.15, 0.17, 0.16, 0.17],
        [-0.15, 0.31, -0.15, 0.17, 0.16, 0.17],
        [0, 0.33, 0.19, 0.17, 0.155, 0.165],
        [0, 0.33, -0.18, 0.17, 0.16, 0.165],
      ];
      for (const [px, py, pz, sx, sy, sz] of puffs) {
        add(sphereGeo, whiteHat, px, py, pz).scale.set(sx, sy, sz);
      }
      g.rotation.z = -0.14;
      break;
    }
    case 'fisher': {
      // Storm yellow rain-slicker sou'wester / fisherman bucket hat with sloped rain brim!
      const slicker = clayMat('#f5be2c', { clearcoat: 0.85, clearcoatRoughness: 0.14, bumpScale: 0.003 });
      const strap = mat('#2a3b47', { roughness: 0.55 });
      const dome = add(new THREE.SphereGeometry(0.32, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), slicker, 0, 0.0, 0);
      dome.scale.set(1.0, 0.92, 1.05);
      // Wide sloped flared brim (longer in back like a classic storm sou'wester!)
      const brim = add(new THREE.CylinderGeometry(0.30, 0.54, 0.14, 24, 1, true), slicker, 0, 0.02, -0.05);
      brim.material.side = THREE.DoubleSide;
      brim.scale.set(1.0, 1.0, 1.15);
      add(new THREE.TorusGeometry(0.31, 0.028, 8, 22), strap, 0, 0.08, 0).rotation.x = Math.PI / 2;
      break;
    }
    case 'captain': {
      // Storm Sea Captain's peaked navy & white cap with gold anchor badge + glossy visor!
      const navy = clayMat('#1b2e47', { clearcoat: 0.45, bumpScale: 0.004 });
      const capTop = clayMat('#f7f8fa', { clearcoat: 0.40, bumpScale: 0.004 });
      const goldTrim = mat('#f5c542', { metalness: 0.58, roughness: 0.22, clearcoat: 0.8 });
      const visorMat = mat('#11131c', { roughness: 0.12, clearcoat: 1.0 });
      add(new THREE.CylinderGeometry(0.30, 0.28, 0.14, 22), navy, 0, 0.06, 0);
      const crown = add(new THREE.CylinderGeometry(0.39, 0.30, 0.16, 22), capTop, 0, 0.18, -0.02);
      crown.scale.set(1.0, 1.0, 1.08);
      add(new THREE.TorusGeometry(0.29, 0.026, 8, 22), goldTrim, 0, 0.12, 0).rotation.x = Math.PI / 2;
      // Front shiny black visor peak
      const visor = add(new THREE.CylinderGeometry(0.28, 0.30, 0.035, 18, 1, false, -Math.PI * 0.45, Math.PI * 0.9), visorMat, 0, 0.02, 0.16);
      visor.rotation.x = 0.22;
      // Golden front emblem
      add(sphereGeo, goldTrim, 0, 0.17, 0.33).scale.set(0.065, 0.075, 0.035);
      break;
    }
    case 'umbrella': {
      // Playful colorful storm Umbrella Hat!
      const headBand = mat('#2a3b47', { roughness: 0.5 });
      add(new THREE.TorusGeometry(0.26, 0.03, 8, 20), headBand, 0, 0.02, 0).rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.028, 0.028, 0.28, 8), mat('#cfd8e3', { metalness: 0.5 }), 0, 0.16, 0);
      const cols = ['#ff5964', '#ffd13b', '#38d6ff', '#4ce08a', '#ff8c42', '#a86cff'];
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * Math.PI * 2;
        const seg = add(new THREE.ConeGeometry(0.58, 0.22, 6, 1, true, a0, Math.PI / 3 + 0.02), clayMat(cols[i], { clearcoat: 0.65 }), 0, 0.34, 0);
        seg.material.side = THREE.DoubleSide;
      }
      add(sphereGeo, mat('#ffd13b', { metalness: 0.4 }), 0, 0.46, 0).scale.setScalar(0.048);
      break;
    }
    case 'bamboo': {
      // Wide iconic woven conical bamboo hat with crimson crown tie!
      const bamMat = new THREE.MeshPhysicalMaterial({
        map: getBambooTex(), roughness: 0.65, clearcoat: 0.18, envMap: avatarEnvMap, envMapIntensity: 0.25, side: THREE.DoubleSide,
      });
      activeEnvMats.add(bamMat);
      add(new THREE.ConeGeometry(0.68, 0.30, 26, 1, true), bamMat, 0, 0.16, 0);
      add(new THREE.TorusGeometry(0.68, 0.022, 8, 26), mat('#8c5c2e'), 0, 0.015, 0).rotation.x = Math.PI / 2;
      add(new THREE.ConeGeometry(0.11, 0.08, 12), clayMat('#d94640'), 0, 0.30, 0);
      break;
    }
    case 'golf': {
      // Classic Scottish plaid golf hat (Tam o' Shanter) with jaunty red pom-pom!
      const plaidMat = new THREE.MeshPhysicalMaterial({
        map: getPlaidTex(), roughness: 0.72, sheen: 0.45, sheenColor: new THREE.Color('#c8e6c9'),
        envMap: avatarEnvMap, envMapIntensity: 0.22,
      });
      activeEnvMats.add(plaidMat);
      add(new THREE.CylinderGeometry(0.28, 0.27, 0.09, 22), mat('#1c422c', { roughness: 0.7 }), 0, 0.02, 0);
      const beret = add(sphereGeo, plaidMat, 0.02, 0.17, 0);
      beret.scale.set(0.46, 0.17, 0.44);
      add(sphereGeo, clayMat('#e03e3e', { clearcoat: 0.25 }), 0.02, 0.35, 0).scale.setScalar(0.088);
      g.rotation.z = -0.14;
      break;
    }
    case 'bonsai': {
      // Mini autumn temple bonsai sprouting right out of a stoneware tray on your head!
      const pot = clayMat('#8a523e', { clearcoat: 0.35 });
      const bark = clayMat('#6e422e', { clearcoat: 0.2 });
      const leaf1 = clayMat('#eb6c34', { clearcoat: 0.45, emissive: '#d94814', emissiveIntensity: 0.12 });
      const leaf2 = clayMat('#ffae38', { clearcoat: 0.45, emissive: '#ff8800', emissiveIntensity: 0.12 });
      add(new THREE.CylinderGeometry(0.24, 0.20, 0.11, 14), pot, 0, 0.03, 0);
      const tr1 = add(new THREE.CylinderGeometry(0.045, 0.075, 0.28, 8), bark, -0.02, 0.18, 0);
      tr1.rotation.z = -0.35;
      const tr2 = add(new THREE.CylinderGeometry(0.032, 0.048, 0.22, 8), bark, 0.08, 0.34, 0.02);
      tr2.rotation.z = 0.42;
      add(sphereGeo, leaf1, 0.03, 0.47, 0).scale.set(0.24, 0.15, 0.22);
      add(sphereGeo, leaf2, 0.20, 0.42, 0.06).scale.set(0.16, 0.11, 0.15);
      add(sphereGeo, leaf1, -0.16, 0.38, -0.05).scale.set(0.16, 0.11, 0.15);
      break;
    }
    case 'halo': {
      // Glowing golden floating Angel Halo!
      const haloMat = new THREE.MeshStandardMaterial({
        color: '#fff2a6', emissive: '#ffcf38', emissiveIntensity: 0.95, roughness: 0.18, metalness: 0.35,
      });
      const bob = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.048, 12, 28), haloMat);
      ring.rotation.x = Math.PI / 2;
      bob.add(ring);
      bob.position.y = 0.26;
      bob.rotation.z = -0.12;
      g.add(bob);
      g.userData.bobber = bob;
      g.userData.bobBaseY = 0.26;
      break;
    }
    case 'horns': {
      // Curved glossy crimson Devil Horns!
      const hornMat = clayMat('#d92638', { clearcoat: 0.85, clearcoatRoughness: 0.12, emissive: '#8f0a1c', emissiveIntensity: 0.15 });
      for (const s of [-1, 1]) {
        const grp = new THREE.Group();
        grp.position.set(s * 0.21, 0.02, 0.03);
        const base = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.26, 12), hornMat);
        base.position.set(s * 0.04, 0.11, 0); base.rotation.z = -s * 0.42;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.24, 12), hornMat);
        tip.position.set(s * 0.12, 0.29, -0.02); tip.rotation.z = s * 0.25;
        grp.add(base, tip);
        g.add(grp);
      }
      break;
    }
    case 'cloud': {
      // Fluffy dreamy Floating Cloud gently hovering overhead!
      const clMat = clayMat('#f6e8ff', { clearcoat: 0.25, sheen: 0.55, emissive: '#d8b8ff', emissiveIntensity: 0.22, bumpScale: 0.004 });
      const bob = new THREE.Group();
      const puffs = [
        [0, 0.08, 0, 0.24, 0.20, 0.21],
        [-0.22, 0.01, 0.03, 0.17, 0.14, 0.16],
        [0.22, 0.02, -0.02, 0.165, 0.14, 0.16],
        [-0.10, 0.04, 0.14, 0.14, 0.12, 0.13],
        [0.11, 0.03, -0.13, 0.14, 0.12, 0.13],
      ];
      for (const [px, py, pz, sx, sy, sz] of puffs) {
        const m = new THREE.Mesh(sphereGeo, clMat);
        m.position.set(px, py, pz); m.scale.set(sx, sy, sz);
        bob.add(m);
      }
      bob.position.y = 0.34;
      g.add(bob);
      g.userData.bobber = bob;
      g.userData.bobBaseY = 0.34;
      break;
    }
    case 'void_eye': {
      // Eerie hovering Void Floating Eye with glowing spectral violet iris & orbiting shards!
      const bob = new THREE.Group();
      const orb = new THREE.Mesh(sphereGeo, whiteEyeMat);
      orb.scale.setScalar(0.24);
      bob.add(orb);

      const irisGroup = new THREE.Group();
      const irisMat = new THREE.MeshStandardMaterial({
        color: '#a87dff', emissive: '#8f5cff', emissiveIntensity: 0.85, roughness: 0.15,
      });
      const iris = new THREE.Mesh(sphereGeo, irisMat);
      iris.scale.set(0.12, 0.12, 0.06);
      iris.position.z = 0.21;
      const slit = new THREE.Mesh(sphereGeo, pupilMat);
      slit.scale.set(0.048, 0.095, 0.045);
      slit.position.z = 0.245;
      const glint = new THREE.Mesh(sphereGeo, sparkleMat);
      glint.scale.setScalar(0.026);
      glint.position.set(-0.045, 0.045, 0.26);
      irisGroup.add(iris, slit, glint);
      bob.add(irisGroup);

      // Orbiting dark obsidian + violet crystal shards around the floating eye!
      const orbit = new THREE.Group();
      const shardGeo = new THREE.OctahedronGeometry(0.055, 0);
      const shardMat = new THREE.MeshBasicMaterial({ color: '#b79cff' });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const sh = new THREE.Mesh(shardGeo, shardMat);
        sh.position.set(Math.cos(a) * 0.36, Math.sin(a * 2) * 0.06, Math.sin(a) * 0.36);
        orbit.add(sh);
      }
      bob.add(orbit);
      bob.position.y = 0.38;
      g.add(bob);
      g.userData.bobber = bob;
      g.userData.bobBaseY = 0.38;
      g.userData.spinner = orbit;
      g.userData.eyeLook = irisGroup;
      break;
    }
    case 'astronaut': {
      // Glossy white space dome perched cleanly with a pushed-up gold sun-visor & comms antenna!
      const shell = clayMat('#f4f7fc', { clearcoat: 0.90, clearcoatRoughness: 0.10, bumpScale: 0.002 });
      const collar = clayMat('#ff5a1f', { clearcoat: 0.75 });
      const goldVisor = mat('#ffbf24', { metalness: 0.78, roughness: 0.14, clearcoat: 1.0, emissive: '#e68a00', emissiveIntensity: 0.16 });
      const metal = mat('#aeb9cc', { metalness: 0.65, roughness: 0.22 });
      add(new THREE.TorusGeometry(0.32, 0.052, 10, 24), collar, 0, -0.01, 0).rotation.x = Math.PI / 2;
      add(new THREE.SphereGeometry(0.35, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.60), shell, 0, -0.02, -0.02);
      const visor = add(new THREE.SphereGeometry(0.365, 20, 12, -Math.PI * 0.34, Math.PI * 0.68, 0.22, 0.88), goldVisor, 0, -0.02, 0.02);
      visor.rotation.y = Math.PI * 0.5;
      add(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 12), metal, 0.34, 0.08, 0).rotation.z = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.016, 0.02, 0.34, 8), metal, 0.36, 0.24, 0);
      add(sphereGeo, clayMat('#38e8ff', { emissive: '#38e8ff', emissiveIntensity: 0.7 }), 0.36, 0.42, 0).scale.setScalar(0.044);
      break;
    }
    case 'aviator': {
      // Saddle-brown pilot flight cap with hanging earflaps & gleaming brass goggles!
      const leather = clayMat('#7c4a2d', { clearcoat: 0.38, bumpScale: 0.006 });
      const trim = clayMat('#e8d5b7', { clearcoat: 0.2 });
      const brass = mat('#e5b44c', { metalness: 0.72, roughness: 0.22, clearcoat: 0.75 });
      const glass = mat('#5ce1ff', { roughness: 0.10, clearcoat: 1.0, emissive: '#1fa8ff', emissiveIntensity: 0.25 });
      add(new THREE.SphereGeometry(0.33, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), leather, 0, -0.04, 0);
      add(new THREE.TorusGeometry(0.325, 0.032, 8, 22), trim, 0, -0.01, 0).rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) {
        const flap = add(sphereGeo, leather, s * 0.31, -0.08, -0.02);
        flap.scale.set(0.065, 0.15, 0.13);
        const rim = add(new THREE.TorusGeometry(0.105, 0.026, 10, 18), brass, s * 0.135, 0.13, 0.26);
        rim.rotation.y = s * 0.32;
        const lens = add(sphereGeo, glass, s * 0.135, 0.13, 0.255);
        lens.scale.set(0.095, 0.095, 0.04); lens.rotation.y = s * 0.32;
      }
      add(new THREE.BoxGeometry(0.08, 0.035, 0.03), brass, 0, 0.13, 0.29);
      break;
    }
    case 'lightning': {
      // Twin crackling golden-yellow electric thunderbolts!
      const boltMat = new THREE.MeshStandardMaterial({
        color: '#fff04d', emissive: '#ffbe0b', emissiveIntensity: 0.82, roughness: 0.20, metalness: 0.25,
      });
      const band = clayMat('#242048', { clearcoat: 0.65 });
      add(new THREE.TorusGeometry(0.28, 0.04, 8, 22), band, 0, 0.01, 0).rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) {
        const grp = new THREE.Group();
        grp.position.set(s * 0.14, 0.08, 0.04);
        grp.rotation.z = -s * 0.28;
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.26, 0.055), boltMat);
        b1.position.set(0, 0.11, 0); b1.rotation.z = s * 0.22;
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.24, 0.055), boltMat);
        b2.position.set(-s * 0.05, 0.30, 0); b2.rotation.z = -s * 0.38;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.24, 4), boltMat);
        tip.position.set(s * 0.03, 0.49, 0); tip.rotation.z = s * 0.18;
        grp.add(b1, b2, tip);
        g.add(grp);
      }
      break;
    }
    case 'jester': {
      // Classic 3-point jester cap with bright glossy gold bells!
      const cols = ['#8b44ff', '#ff5978', '#ffd13b'];
      const bellMat = mat('#ffcf38', { metalness: 0.65, roughness: 0.18, clearcoat: 0.85 });
      add(new THREE.TorusGeometry(0.29, 0.055, 10, 22), clayMat('#ffd13b'), 0, 0.01, 0).rotation.x = Math.PI / 2;
      const prongs = [
        { rx: -0.20, rz: 0.88, px: -0.18, py: 0.26, pz: 0.04, bx: -0.44, by: 0.36, bz: 0.08 },
        { rx: -0.20, rz: -0.88, px: 0.18, py: 0.26, pz: 0.04, bx: 0.44, by: 0.36, bz: 0.08 },
        { rx: -0.92, rz: 0.0, px: 0, py: 0.28, pz: -0.18, bx: 0, by: 0.38, bz: -0.46 },
      ];
      prongs.forEach((p, idx) => {
        const c = add(new THREE.ConeGeometry(0.145, 0.56, 14), clayMat(cols[idx], { clearcoat: 0.65 }), p.px, p.py, p.pz);
        c.rotation.set(p.rx, 0, p.rz);
        add(sphereGeo, bellMat, p.bx, p.by, p.bz).scale.setScalar(0.072);
      });
      break;
    }
    case 'wizard': {
      // Star-studded indigo arcane wizard hat with seamless crooked bent tip!
      const wiz = clayMat('#2b2070', { clearcoat: 0.45, sheen: 0.35 });
      const gold = mat('#ffd93d', { metalness: 0.5, roughness: 0.22, emissive: '#ffaa00', emissiveIntensity: 0.28 });
      add(new THREE.CylinderGeometry(0.54, 0.58, 0.045, 24), wiz, 0, 0.02, 0);
      add(new THREE.CylinderGeometry(0.115, 0.30, 0.42, 20), wiz, 0, 0.23, 0);
      add(new THREE.TorusGeometry(0.285, 0.036, 8, 22), gold, 0, 0.07, 0).rotation.x = Math.PI / 2;
      add(sphereGeo, wiz, 0, 0.44, 0).scale.set(0.115, 0.085, 0.115);
      const tip = add(new THREE.ConeGeometry(0.115, 0.36, 16), wiz, 0.10, 0.56, -0.04);
      tip.rotation.set(-0.20, 0, -0.62);
      for (const [sx, sy, sz] of [[0, 0.24, 0.23], [-0.18, 0.17, 0.16], [0.16, 0.32, 0.12], [0.04, 0.42, -0.11]]) {
        add(new THREE.OctahedronGeometry(0.042, 0), gold, sx, sy, sz);
      }
      break;
    }
    case 'archmage': {
      // Prestige upgraded Wizard Hat: luminous midnight-teal spire + glowing aqua rim + hovering orbiting rune crystals!
      const robe = clayMat('#132c42', { clearcoat: 0.72, sheen: 0.45, emissive: '#00a896', emissiveIntensity: 0.18 });
      const runeGlow = new THREE.MeshStandardMaterial({
        color: '#80ffea', emissive: '#00ffd5', emissiveIntensity: 1.15, roughness: 0.14, metalness: 0.35,
      });
      const goldTrim = mat('#ffe066', { metalness: 0.74, roughness: 0.18, emissive: '#ffaa00', emissiveIntensity: 0.32 });
      add(new THREE.CylinderGeometry(0.58, 0.64, 0.055, 26), robe, 0, 0.02, 0);
      add(new THREE.TorusGeometry(0.61, 0.024, 8, 28), runeGlow, 0, 0.02, 0).rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.12, 0.32, 0.46, 22), robe, 0, 0.25, 0);
      add(new THREE.TorusGeometry(0.305, 0.042, 8, 24), goldTrim, 0, 0.08, 0).rotation.x = Math.PI / 2;
      add(sphereGeo, robe, 0, 0.48, 0).scale.set(0.12, 0.09, 0.12);
      const tip = add(new THREE.ConeGeometry(0.12, 0.40, 18), robe, 0.12, 0.62, -0.05);
      tip.rotation.set(-0.22, 0, -0.66);
      // Glowing teal crystal star dangling off the bent arcane tip!
      add(new THREE.OctahedronGeometry(0.075, 0), runeGlow, 0.29, 0.72, -0.09);
      // Front golden crescent emblem on the hatband
      const cresc = add(new THREE.TorusGeometry(0.082, 0.022, 8, 16, Math.PI * 1.25), goldTrim, 0, 0.22, 0.27);
      cresc.rotation.z = 0.7;
      // Orbiting arcane crystal shards & glowing star ring spinning around the Archmage Hat!
      const orbit = new THREE.Group();
      orbit.position.y = 0.34;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.016, 8, 28), runeGlow);
      halo.rotation.x = Math.PI / 2 + 0.16;
      orbit.add(halo);
      const cGeo = new THREE.OctahedronGeometry(0.058, 0);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const sh = new THREE.Mesh(cGeo, i % 2 === 0 ? runeGlow : goldTrim);
        sh.position.set(Math.cos(a) * 0.48, Math.sin(a * 2) * 0.08, Math.sin(a) * 0.48);
        orbit.add(sh);
      }
      g.add(orbit);
      g.userData.spinner = orbit;
      break;
    }
    case 'spring': {
      // Coiled metallic silver spring topped with a bobbing bright pink star!
      const chrome = mat('#cfd8e8', { metalness: 0.78, roughness: 0.18, clearcoat: 0.9 });
      const starMat = clayMat('#ff3b9a', { emissive: '#ff2088', emissiveIntensity: 0.32, clearcoat: 0.85 });
      add(new THREE.CylinderGeometry(0.24, 0.26, 0.07, 18), mat('#3a3654', { metalness: 0.4 }), 0, 0.02, 0);
      const bob = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.026, 8, 20), chrome);
        ring.position.y = 0.09 + i * 0.095;
        ring.rotation.x = Math.PI / 2 + 0.18;
        bob.add(ring);
      }
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.145, 0), starMat);
      star.position.y = 0.60;
      star.scale.set(1.0, 1.0, 0.55);
      bob.add(star);
      bob.position.y = 0.0;
      g.add(bob);
      g.userData.bobber = bob;
      g.userData.bobBaseY = 0.0;
      g.userData.spinner = star;
      break;
    }
    case 'sprout': {
      // Cheerful curved green sprout with two leaves & a blooming white daisy!
      const green = clayMat('#49c65c', { clearcoat: 0.55 });
      const petal = clayMat('#fffdf8', { clearcoat: 0.65 });
      const sun = clayMat('#ffd426', { clearcoat: 0.75 });
      const stem = add(new THREE.CylinderGeometry(0.032, 0.048, 0.38, 10), green, 0, 0.17, 0);
      stem.rotation.z = -0.18;
      for (const s of [-1, 1]) {
        const lf = add(sphereGeo, green, s * 0.15, 0.16, 0.02);
        lf.scale.set(0.14, 0.045, 0.085); lf.rotation.z = s * 0.45;
      }
      const fl = new THREE.Group();
      fl.position.set(0.04, 0.38, 0.02);
      fl.rotation.x = 0.25;
      const ctr = new THREE.Mesh(sphereGeo, sun); ctr.scale.set(0.10, 0.065, 0.10); fl.add(ctr);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const p = new THREE.Mesh(sphereGeo, petal);
        p.position.set(Math.cos(a) * 0.135, 0, Math.sin(a) * 0.135);
        p.scale.set(0.072, 0.032, 0.056);
        p.rotation.y = -a;
        fl.add(p);
      }
      g.add(fl);
      break;
    }
    case 'bandage': {
      // Crisp cartoon head bandage wrap with comical pink bonk bump!
      const cloth = clayMat('#faf6ee', { clearcoat: 0.22, sheen: 0.45 });
      const cross = clayMat('#ff425e', { clearcoat: 0.5 });
      const bump = clayMat('#ff85a2', { clearcoat: 0.75 });
      add(new THREE.CylinderGeometry(0.325, 0.31, 0.16, 22), cloth, 0, 0.02, 0);
      const wrap = add(new THREE.TorusGeometry(0.28, 0.062, 10, 22), cloth, 0, 0.06, 0);
      wrap.rotation.set(0.62, 0.3, 0.2);
      add(new THREE.BoxGeometry(0.12, 0.036, 0.03), cross, 0, 0.04, 0.315);
      add(new THREE.BoxGeometry(0.036, 0.12, 0.03), cross, 0, 0.04, 0.315);
      add(sphereGeo, bump, 0.06, 0.20, 0.04).scale.set(0.115, 0.135, 0.115);
      break;
    }
    case 'ghost': {
      // Cute floating translucent Lil' Phantom hovering above your head!
      const gMat = new THREE.MeshPhysicalMaterial({
        color: '#f5f2ff', emissive: '#a78bfa', emissiveIntensity: 0.36,
        roughness: 0.22, clearcoat: 0.65, transparent: true, opacity: 0.88,
      });
      const bob = new THREE.Group();
      const body = new THREE.Mesh(sphereGeo, gMat);
      body.scale.set(0.22, 0.25, 0.21); body.position.y = 0.14; bob.add(body);
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.24, 0.22, 18), gMat);
      skirt.position.y = 0.02; bob.add(skirt);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const frill = new THREE.Mesh(sphereGeo, gMat);
        frill.scale.setScalar(0.065);
        frill.position.set(Math.cos(a) * 0.19, -0.09, Math.sin(a) * 0.19);
        bob.add(frill);
      }
      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(sphereGeo, pupilMat);
        eye.scale.set(0.036, 0.052, 0.025);
        eye.position.set(s * 0.075, 0.16, 0.195);
        bob.add(eye);
      }
      bob.position.y = 0.34;
      g.add(bob);
      g.userData.bobber = bob;
      g.userData.bobBaseY = 0.34;
      break;
    }
    case 'trophy': {
      // Gleaming golden Summit Champion Trophy cup!
      const gold = mat('#ffd233', { metalness: 0.72, roughness: 0.16, clearcoat: 0.92, emissive: '#e69500', emissiveIntensity: 0.18 });
      const plinth = clayMat('#2a2040', { clearcoat: 0.65 });
      add(new THREE.CylinderGeometry(0.21, 0.24, 0.10, 18), plinth, 0, 0.04, 0);
      add(new THREE.CylinderGeometry(0.065, 0.11, 0.16, 16), gold, 0, 0.16, 0);
      add(new THREE.CylinderGeometry(0.25, 0.14, 0.30, 20), gold, 0, 0.38, 0);
      add(new THREE.TorusGeometry(0.25, 0.026, 8, 22), gold, 0, 0.53, 0).rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) {
        const h = add(new THREE.TorusGeometry(0.11, 0.026, 8, 16, Math.PI * 1.15), gold, s * 0.22, 0.40, 0);
        h.rotation.z = s > 0 ? -Math.PI * 0.55 : Math.PI * 0.42;
      }
      break;
    }
    case 'kabuto': {
      // Lacquered crimson-black Samurai Kabuto helmet with sweeping golden crescent!
      const lacquer = clayMat('#241624', { clearcoat: 0.92, clearcoatRoughness: 0.12 });
      const crimson = clayMat('#b81d38', { clearcoat: 0.75 });
      const gold = mat('#ffca28', { metalness: 0.74, roughness: 0.18, clearcoat: 0.85, emissive: '#c27c00', emissiveIntensity: 0.16 });
      add(new THREE.SphereGeometry(0.34, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), lacquer, 0, -0.04, 0);
      const skirt = add(new THREE.CylinderGeometry(0.33, 0.48, 0.18, 20, 1, true, Math.PI * 0.25, Math.PI * 1.5), crimson, 0, -0.05, -0.04);
      skirt.material.side = THREE.DoubleSide;
      skirt.rotation.y = Math.PI * 0.5;
      add(new THREE.TorusGeometry(0.335, 0.028, 8, 22), gold, 0, 0.01, 0).rotation.x = Math.PI / 2;
      // Iconic sweeping golden crescent crest (maedate)
      const crest = add(new THREE.TorusGeometry(0.22, 0.036, 8, 20, Math.PI * 1.12), gold, 0, 0.34, 0.24);
      crest.rotation.z = Math.PI * 0.94;
      add(sphereGeo, gold, 0, 0.16, 0.28).scale.set(0.055, 0.055, 0.035);
      break;
    }
    case 'bandit': {
      // Striped burglar knit beanie with folded cuff & tiny gold pom!
      const dark = clayMat('#222430', { clearcoat: 0.22, sheen: 0.45 });
      const stripe = clayMat('#e6ebf2', { clearcoat: 0.22, sheen: 0.45 });
      const gold = clayMat('#ffb82e', { clearcoat: 0.7 });
      add(new THREE.TorusGeometry(0.30, 0.068, 10, 22), dark, 0, 0.01, 0).rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.295, 0.305, 0.10, 20), stripe, 0, 0.09, 0);
      add(new THREE.CylinderGeometry(0.275, 0.295, 0.09, 20), dark, 0, 0.18, 0);
      add(new THREE.CylinderGeometry(0.23, 0.275, 0.09, 20), stripe, 0, 0.26, 0);
      add(new THREE.SphereGeometry(0.23, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), dark, 0, 0.29, 0);
      add(sphereGeo, gold, 0, 0.54, 0).scale.setScalar(0.088);
      g.rotation.z = 0.12;
      break;
    }
    case 'royal_crown': {
      // Permanent wearable Jeweled Royal Mini Crown!
      const mini = makeLeaderCrown();
      mini.scale.setScalar(0.92);
      mini.position.y = 0.0;
      g.add(mini);
      break;
    }
    case 'ninja': {
      // Midnight ninja headband with steel front plate & flowing crimson tails!
      const cloth = clayMat('#1c1b29', { clearcoat: 0.28, sheen: 0.4 });
      const steel = mat('#cfd8e3', { metalness: 0.78, roughness: 0.18, clearcoat: 0.85 });
      const tailMat = clayMat('#e62e4d', { clearcoat: 0.35 });
      add(new THREE.CylinderGeometry(0.325, 0.315, 0.13, 22), cloth, 0, 0.02, 0);
      add(new THREE.BoxGeometry(0.26, 0.095, 0.045), steel, 0, 0.03, 0.31);
      for (const s of [-1, 1]) {
        const t = add(new THREE.BoxGeometry(0.075, 0.032, 0.46), tailMat, s * 0.10, -0.02, -0.46);
        t.rotation.set(-0.28, s * 0.28, s * 0.18);
      }
      break;
    }
    case 'snowman': {
      // Adorable tiny Snowman riding right on top of your head!
      const snow = clayMat('#f7fbff', { clearcoat: 0.45, sheen: 0.5 });
      const scarf = clayMat('#e63946', { clearcoat: 0.35 });
      const carrot = clayMat('#ff7a18', { clearcoat: 0.65 });
      const hatBlk = clayMat('#222030', { clearcoat: 0.45 });
      add(sphereGeo, snow, 0, 0.12, 0).scale.setScalar(0.19);
      add(new THREE.TorusGeometry(0.125, 0.034, 8, 16), scarf, 0, 0.27, 0).rotation.x = Math.PI / 2;
      add(sphereGeo, snow, 0, 0.37, 0).scale.setScalar(0.135);
      const nose = add(new THREE.ConeGeometry(0.028, 0.13, 10), carrot, 0, 0.37, 0.17);
      nose.rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) {
        add(sphereGeo, pupilMat, s * 0.05, 0.41, 0.12).scale.setScalar(0.02);
      }
      add(new THREE.CylinderGeometry(0.14, 0.14, 0.025, 16), hatBlk, 0, 0.49, 0);
      add(new THREE.CylinderGeometry(0.09, 0.085, 0.14, 16), hatBlk, 0, 0.56, 0);
      break;
    }
    case 'detective': {
      // Classic tweed Deerstalker detective cap with front & back visors + top bow!
      const tweed = clayMat('#8c6b48', { clearcoat: 0.25, sheen: 0.45 });
      const darkTrim = clayMat('#4f3a25', { clearcoat: 0.3 });
      const gold = mat('#ffd233', { metalness: 0.6, roughness: 0.2 });
      add(new THREE.SphereGeometry(0.32, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), tweed, 0, -0.02, 0);
      for (const s of [-1, 1]) {
        const brim = add(sphereGeo, darkTrim, 0, 0.01, s * 0.31);
        brim.scale.set(0.26, 0.035, 0.19); brim.rotation.x = s * 0.22;
        const flap = add(sphereGeo, tweed, s * 0.24, 0.17, 0);
        flap.scale.set(0.08, 0.14, 0.14); flap.rotation.z = s * 0.65;
      }
      add(new THREE.TorusGeometry(0.065, 0.018, 8, 16), gold, 0, 0.15, 0.30);
      add(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 8), darkTrim, 0.05, 0.09, 0.30).rotation.z = 0.6;
      break;
    }
    case 'bush': {
      // Hilariously obvious leafy Stealth Bush right on top of your head!
      const g1 = clayMat('#2f8f46', { clearcoat: 0.38 });
      const g2 = clayMat('#47b359', { clearcoat: 0.42 });
      const berry = clayMat('#ff3b5c', { clearcoat: 0.85 });
      const puffs = [
        [0, 0.18, 0, 0.27, 0.22, 0.25, g1],
        [-0.22, 0.11, 0.08, 0.19, 0.16, 0.18, g2],
        [0.22, 0.12, -0.06, 0.19, 0.16, 0.18, g2],
        [0.08, 0.24, 0.16, 0.16, 0.14, 0.15, g2],
        [-0.12, 0.22, -0.15, 0.17, 0.15, 0.16, g1],
        [0.16, 0.11, 0.18, 0.15, 0.13, 0.14, g1],
      ];
      for (const [px, py, pz, sx, sy, sz, m] of puffs) {
        add(sphereGeo, m, px, py, pz).scale.set(sx, sy, sz);
      }
      for (const [bx, by, bz] of [[0.14, 0.26, 0.24], [-0.18, 0.18, 0.21], [0.02, 0.35, 0.11]]) {
        add(sphereGeo, berry, bx, by, bz).scale.setScalar(0.044);
      }
      break;
    }
    case 'prism_crown': {
      // Ultimate "Solved the Game" reward: levitating iridescent crystal prism + 3-axis celestial gimbal rings!
      const prismMat = new THREE.MeshPhysicalMaterial({
        color: '#ffffff', emissive: '#7df9ff', emissiveIntensity: 0.95,
        roughness: 0.08, metalness: 0.45, clearcoat: 1.0,
      });
      const ringA = new THREE.MeshStandardMaterial({
        color: '#b8faff', emissive: '#00f0ff', emissiveIntensity: 1.15, roughness: 0.12, metalness: 0.5,
      });
      const ringB = new THREE.MeshStandardMaterial({
        color: '#ffd6f6', emissive: '#ff5ce6', emissiveIntensity: 1.10, roughness: 0.12, metalness: 0.5,
      });
      const ringC = new THREE.MeshStandardMaterial({
        color: '#fff4b8', emissive: '#ffd233', emissiveIntensity: 1.10, roughness: 0.12, metalness: 0.5,
      });
      const starMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      const bob = new THREE.Group();
      bob.position.y = 0.44;
      const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.185, 0), prismMat);
      diamond.scale.set(0.82, 1.32, 0.82);
      bob.add(diamond);
      const aura = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({
        color: '#7df9ff', transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      aura.scale.setScalar(0.28);
      bob.add(aura);

      const g1 = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.022, 8, 28), ringA);
      const g2 = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.020, 8, 28), ringB);
      const g3 = new THREE.Mesh(new THREE.TorusGeometry(0.50, 0.017, 8, 30), ringC);
      g1.rotation.set(0.5, 0.2, 0);
      g2.rotation.set(-0.7, 0.4, 0.5);
      g3.rotation.set(Math.PI * 0.48, -0.25, 0.2);
      bob.add(g1, g2, g3);

      const orbit = new THREE.Group();
      const sGeo = new THREE.OctahedronGeometry(0.050, 0);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const sh = new THREE.Mesh(sGeo, i % 3 === 0 ? ringA : (i % 3 === 1 ? ringB : starMat));
        sh.position.set(Math.cos(a) * 0.52, Math.sin(a * 2) * 0.14, Math.sin(a) * 0.52);
        orbit.add(sh);
      }
      bob.add(orbit);
      g.add(bob);
      g.userData.bobber = bob;
      g.userData.bobBaseY = 0.44;
      g.userData.spinner = orbit;
      g.userData.gimbals = [g1, g2, g3, diamond];
      g.userData.rainbowMats = [prismMat, ringA, ringB, ringC, aura.material];
      break;
    }
    case 'flow_halo': {
      // Prestige Zenith Flow: hovering luminous Yin-Yang core + twin counter-tilted rose/gold flow rings!
      const roseGlow = new THREE.MeshStandardMaterial({
        color: '#ff9ce6', emissive: '#ff4fd8', emissiveIntensity: 1.15, roughness: 0.14, metalness: 0.3,
      });
      const goldGlow = new THREE.MeshStandardMaterial({
        color: '#fff2a6', emissive: '#ffcf38', emissiveIntensity: 1.0, roughness: 0.16, metalness: 0.35,
      });
      const discMat = new THREE.MeshPhysicalMaterial({
        map: getYinYangTex(), roughness: 0.16, clearcoat: 1.0, emissive: '#ff85dd', emissiveIntensity: 0.18,
      });
      activeEnvMats.add(discMat);
      const bob = new THREE.Group();
      bob.position.y = 0.36;
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.055, 24), roseGlow);
      coin.rotation.x = Math.PI / 2;
      bob.add(coin);
      for (const s of [-1, 1]) {
        const face = new THREE.Mesh(new THREE.CircleGeometry(0.195, 24), discMat);
        face.position.z = s * 0.03;
        if (s < 0) face.rotation.y = Math.PI;
        bob.add(face);
      }
      const orbit = new THREE.Group();
      const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.024, 8, 28), roseGlow);
      r1.rotation.set(Math.PI * 0.44, 0.32, 0.15);
      const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.018, 8, 28), goldGlow);
      r2.rotation.set(Math.PI * 0.56, -0.35, -0.20);
      orbit.add(r1, r2);
      const orbGeo = new THREE.OctahedronGeometry(0.048, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const sh = new THREE.Mesh(orbGeo, i % 2 === 0 ? roseGlow : goldGlow);
        sh.position.set(Math.cos(a) * 0.45, Math.sin(a * 2) * 0.10, Math.sin(a) * 0.45);
        orbit.add(sh);
      }
      bob.add(orbit);
      g.add(bob);
      g.userData.bobber = bob;
      g.userData.bobBaseY = 0.36;
      g.userData.spinner = orbit;
      break;
    }
    case 'hard_hat': {
      // Classic bright yellow ribbed construction safety Hard Hat!
      const yellow = clayMat('#ffca1a', { clearcoat: 0.88, clearcoatRoughness: 0.12 });
      const stripe = clayMat('#f8fafc', { clearcoat: 0.9, emissive: '#ffffff', emissiveIntensity: 0.14 });
      add(new THREE.SphereGeometry(0.355, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), yellow, 0, -0.02, 0);
      // Front safety visor brim + perimeter lip
      add(new THREE.TorusGeometry(0.355, 0.034, 8, 24), yellow, 0, -0.01, 0).rotation.x = Math.PI / 2;
      const brim = add(sphereGeo, yellow, 0, 0.0, 0.28);
      brim.scale.set(0.30, 0.036, 0.22); brim.rotation.x = 0.12;
      // Top structural safety ridge ribs
      add(new THREE.BoxGeometry(0.085, 0.14, 0.56), yellow, 0, 0.30, -0.01);
      for (const s of [-1, 1]) {
        const rib = add(new THREE.BoxGeometry(0.042, 0.09, 0.48), yellow, s * 0.12, 0.27, -0.01);
        rib.rotation.z = -s * 0.28;
      }
      add(new THREE.BoxGeometry(0.22, 0.055, 0.03), stripe, 0, 0.14, 0.345);
      break;
    }
    case 'chicken': {
      // Hilarious sculpted white cartoon Chicken perched proudly on your head!
      const feather = clayMat('#fffdf6', { clearcoat: 0.72, bumpScale: 0.004 });
      const combRed = clayMat('#e62e3d', { clearcoat: 0.78 });
      const beakMat = clayMat('#ff9114', { clearcoat: 0.75 });
      add(getDuckBodyGeo(), feather, 0, 0.10, -0.03);
      // Perky layered tail feathers
      for (const [tx, ty, tz, rx] of [[0, 0.22, -0.35, -0.95], [-0.07, 0.20, -0.34, -0.82], [0.07, 0.20, -0.34, -0.82]]) {
        const tf = add(new THREE.ConeGeometry(0.085, 0.22, 10), feather, tx, ty, tz);
        tf.rotation.x = rx;
      }
      for (const s of [-1, 1]) {
        const w = add(sphereGeo, feather, s * 0.255, 0.11, -0.04);
        w.scale.set(0.085, 0.11, 0.20); w.rotation.set(0.15, -s * 0.12, -s * 0.30);
      }
      add(sphereGeo, feather, 0, 0.33, 0.12).scale.set(0.185, 0.18, 0.185);
      // Iconic bright red 3-lobe rooster comb on top + dangling wattle under beak!
      add(sphereGeo, combRed, 0, 0.51, 0.16).scale.set(0.048, 0.095, 0.072);
      add(sphereGeo, combRed, 0, 0.53, 0.08).scale.set(0.048, 0.115, 0.075);
      add(sphereGeo, combRed, 0, 0.49, 0.00).scale.set(0.046, 0.085, 0.068);
      add(sphereGeo, combRed, 0, 0.23, 0.28).scale.set(0.042, 0.065, 0.042);
      // Sharp perky orange chicken beak
      const beak = add(new THREE.ConeGeometry(0.056, 0.14, 10), beakMat, 0, 0.30, 0.34);
      beak.rotation.x = Math.PI / 2 + 0.12;
      for (const s of [-1, 1]) {
        add(sphereGeo, pupilMat, s * 0.105, 0.37, 0.255).scale.setScalar(0.036);
        add(sphereGeo, sparkleMat, s * 0.105 + 0.011, 0.382, 0.286).scale.setScalar(0.013);
      }
      break;
    }
    case 'stop_sign': {
      // Iconic red octagonal STOP road sign mounted on a gleaming mini pole!
      const pole = mat('#cfd8e3', { metalness: 0.72, roughness: 0.22 });
      const backRed = clayMat('#c91a26', { clearcoat: 0.75 });
      const faceMat = new THREE.MeshPhysicalMaterial({
        map: getStopSignTex(), roughness: 0.28, clearcoat: 0.85, envMap: avatarEnvMap, envMapIntensity: 0.35,
      });
      activeEnvMats.add(faceMat);
      add(new THREE.CylinderGeometry(0.036, 0.044, 0.36, 10), pole, 0, 0.16, 0);
      const oct = add(new THREE.CylinderGeometry(0.27, 0.27, 0.055, 8), backRed, 0, 0.44, 0);
      oct.rotation.x = Math.PI / 2;
      oct.rotation.y = Math.PI / 8;
      const front = add(new THREE.CircleGeometry(0.255, 8), faceMat, 0, 0.44, 0.03);
      front.rotation.z = Math.PI / 8;
      g.rotation.z = -0.10;
      break;
    }
    case 'impact_halo': {
      // Radiant supernova shockwave starburst ring + orbiting golden cartoon dizzy stars!
      const blaze = new THREE.MeshStandardMaterial({
        color: '#fff0a6', emissive: '#ff8c00', emissiveIntensity: 1.2, roughness: 0.14, metalness: 0.3,
      });
      const ember = new THREE.MeshStandardMaterial({
        color: '#ff5238', emissive: '#ff2e00', emissiveIntensity: 1.05, roughness: 0.18,
      });
      const shockAura = new THREE.MeshBasicMaterial({
        color: '#ffae2b', transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      const bob = new THREE.Group();
      bob.position.y = 0.32;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.034, 10, 28), blaze);
      ring.rotation.x = Math.PI / 2;
      bob.add(ring);
      const disc = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.48, 24), shockAura);
      disc.rotation.x = Math.PI / 2;
      bob.add(disc);
      const orbit = new THREE.Group();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.068, i % 2 === 0 ? 0.28 : 0.19, 4), i % 2 === 0 ? blaze : ember);
        spike.position.set(Math.cos(a) * 0.42, 0.02, Math.sin(a) * 0.42);
        spike.rotation.set(0, -a, -Math.PI * 0.38);
        orbit.add(spike);
        if (i % 2 === 0) {
          const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), blaze);
          star.position.set(Math.cos(a + 0.35) * 0.46, 0.14, Math.sin(a + 0.35) * 0.46);
          orbit.add(star);
        }
      }
      bob.add(orbit);
      g.add(bob);
      g.userData.bobber = bob;
      g.userData.bobBaseY = 0.32;
      g.userData.spinner = orbit;
      break;
    }
    case 'stunt_helmet': {
      // Glossy red-and-white daredevil stunt helmet with racing stripe & cracked visor!
      const white = clayMat('#f8fafc', { clearcoat: 0.92, clearcoatRoughness: 0.10 });
      const red = clayMat('#ef233c', { clearcoat: 0.88 });
      const visor = mat('#1a1b2e', { roughness: 0.12, clearcoat: 1.0, metalness: 0.4 });
      const crack = new THREE.MeshBasicMaterial({ color: '#ffd93d' });
      add(new THREE.SphereGeometry(0.355, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), white, 0, -0.04, 0);
      add(new THREE.BoxGeometry(0.11, 0.38, 0.62), red, 0, 0.15, -0.02);
      add(new THREE.TorusGeometry(0.35, 0.032, 8, 24), red, 0, -0.02, 0).rotation.x = Math.PI / 2;
      const v = add(new THREE.CylinderGeometry(0.34, 0.35, 0.13, 18, 1, true, -Math.PI * 0.34, Math.PI * 0.68), visor, 0, 0.08, 0.02);
      v.material.side = THREE.DoubleSide;
      // Comical yellow impact crack lines across the front visor!
      const c1 = add(new THREE.BoxGeometry(0.022, 0.11, 0.02), crack, 0.06, 0.10, 0.355); c1.rotation.z = 0.45;
      const c2 = add(new THREE.BoxGeometry(0.022, 0.09, 0.02), crack, 0.09, 0.05, 0.355); c2.rotation.z = -0.55;
      break;
    }
    case 'siren': {
      // Hilarious spinning red & blue glowing Police Siren rooftop beacon!
      const base = mat('#2a2d3d', { metalness: 0.65, roughness: 0.25 });
      const chrome = mat('#dbe4f0', { metalness: 0.82, roughness: 0.16 });
      const glass = new THREE.MeshPhysicalMaterial({
        color: '#ffffff', roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.34, depthWrite: false,
      });
      const redGlow = new THREE.MeshBasicMaterial({ color: '#ff1e42' });
      const blueGlow = new THREE.MeshBasicMaterial({ color: '#1e90ff' });
      add(new THREE.CylinderGeometry(0.26, 0.30, 0.10, 20), base, 0, 0.04, 0);
      add(new THREE.TorusGeometry(0.26, 0.026, 8, 20), chrome, 0, 0.09, 0).rotation.x = Math.PI / 2;
      const rotor = new THREE.Group();
      rotor.position.y = 0.24;
      const rBulb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.12), redGlow); rBulb.position.x = 0.09;
      const bBulb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.12), blueGlow); bBulb.position.x = -0.09;
      const rBeam = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#ff1e42', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      rBeam.rotation.z = Math.PI / 2; rBeam.position.x = 0.30;
      const bBeam = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#1e90ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      bBeam.rotation.z = -Math.PI / 2; bBeam.position.x = -0.30;
      rotor.add(rBulb, bBulb, rBeam, bBeam);
      g.add(rotor);
      g.userData.spinner = rotor;
      add(new THREE.CylinderGeometry(0.20, 0.23, 0.26, 20), glass, 0, 0.22, 0);
      add(new THREE.SphereGeometry(0.20, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass, 0, 0.35, 0);
      break;
    }
    case 'overdrive_bolts': {
      // Elite higher-tier Bolt upgrade: hovering glowing plasma storm ring + 6 orbiting cyan/gold bolts!
      const cyanBolt = new THREE.MeshStandardMaterial({
        color: '#80faff', emissive: '#00e5ff', emissiveIntensity: 1.25, roughness: 0.12, metalness: 0.3,
      });
      const goldBolt = new THREE.MeshStandardMaterial({
        color: '#fff480', emissive: '#ffcf1a', emissiveIntensity: 1.15, roughness: 0.14, metalness: 0.35,
      });
      const coreGlow = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      const auraMat = new THREE.MeshBasicMaterial({ color: '#00f0ff', transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false });
      const bob = new THREE.Group();
      bob.position.y = 0.30;
      const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.036, 10, 28), cyanBolt);
      haloRing.rotation.x = Math.PI / 2;
      bob.add(haloRing);
      const core = new THREE.Mesh(sphereGeo, coreGlow); core.scale.setScalar(0.11); bob.add(core);
      const coreAura = new THREE.Mesh(sphereGeo, auraMat); coreAura.scale.setScalar(0.21); bob.add(coreAura);

      const orbit = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const bGrp = new THREE.Group();
        const bm = i % 2 === 0 ? cyanBolt : goldBolt;
        const seg1 = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.22, 0.045), bm);
        seg1.position.y = 0.02; seg1.rotation.z = 0.28;
        const seg2 = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.24, 4), bm);
        seg2.position.set(-0.04, 0.21, 0); seg2.rotation.z = -0.26;
        bGrp.add(seg1, seg2);
        bGrp.position.set(Math.cos(a) * 0.42, 0.02, Math.sin(a) * 0.42);
        bGrp.rotation.y = -a;
        bGrp.rotation.x = 0.22;
        orbit.add(bGrp);
      }
      bob.add(orbit);
      g.add(bob);
      g.userData.bobber = bob;
      g.userData.bobBaseY = 0.30;
      g.userData.spinner = orbit;
      break;
    }
    case 'explorer': {
      // Classic safari pith Explorer Hat with rolled brim & gleaming brass compass emblem!
      const pith = clayMat('#e6d2a2', { clearcoat: 0.24, sheen: 0.4 });
      const strap = clayMat('#6b4423', { clearcoat: 0.38 });
      const brass = mat('#f5c542', { metalness: 0.75, roughness: 0.18, clearcoat: 0.85 });
      const dial = clayMat('#1a3a52', { clearcoat: 0.7 });
      const brim = add(new THREE.CylinderGeometry(0.32, 0.56, 0.10, 24), pith, 0, 0.03, 0);
      brim.scale.set(0.96, 1.0, 1.18);
      const dome = add(new THREE.SphereGeometry(0.33, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), pith, 0, 0.04, 0);
      dome.scale.set(0.96, 0.92, 1.08);
      add(sphereGeo, pith, 0, 0.34, 0).scale.set(0.07, 0.04, 0.07);
      const band = add(new THREE.CylinderGeometry(0.325, 0.335, 0.075, 22), strap, 0, 0.08, 0);
      band.scale.set(0.97, 1.0, 1.09);
      // Front brass compass badge
      add(new THREE.TorusGeometry(0.075, 0.022, 8, 16), brass, 0, 0.16, 0.34);
      add(sphereGeo, dial, 0, 0.16, 0.335).scale.set(0.068, 0.068, 0.025);
      add(new THREE.BoxGeometry(0.02, 0.095, 0.02), clayMat('#ff425e'), 0, 0.16, 0.355).rotation.z = 0.55;
      break;
    }
    case 'cosmic_crown': {
      // Floating glowing Cosmic Nebula Planet + dual luminous rings + orbiting star crystals!
      const planetMat = new THREE.MeshPhysicalMaterial({
        color: '#2a105c', emissive: '#7c3aed', emissiveIntensity: 0.58, roughness: 0.22, clearcoat: 0.95,
      });
      const ring1Mat = new THREE.MeshBasicMaterial({ color: '#e879f9', transparent: true, opacity: 0.85, side: THREE.DoubleSide });
      const ring2Mat = new THREE.MeshBasicMaterial({ color: '#67e8f9', transparent: true, opacity: 0.65, side: THREE.DoubleSide });
      const starMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
      const bob = new THREE.Group();
      bob.position.y = 0.38;
      const planet = new THREE.Mesh(sphereGeo, planetMat);
      planet.scale.setScalar(0.185);
      bob.add(planet);
      const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.028, 8, 28), ring1Mat);
      r1.rotation.set(Math.PI * 0.42, 0.28, 0.18);
      bob.add(r1);
      const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 8, 28), ring2Mat);
      r2.rotation.set(Math.PI * 0.58, -0.32, -0.22);
      bob.add(r2);
      const orbit = new THREE.Group();
      const sGeo = new THREE.OctahedronGeometry(0.048, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const st = new THREE.Mesh(sGeo, i % 2 === 0 ? starMat : ring2Mat);
        st.position.set(Math.cos(a) * 0.44, Math.sin(a * 2) * 0.12, Math.sin(a) * 0.44);
        orbit.add(st);
      }
      bob.add(orbit);
      g.add(bob);
      g.userData.bobber = bob;
      g.userData.bobBaseY = 0.38;
      g.userData.spinner = orbit;
      break;
    }
    case 'cowboy': {
      // Sculpted saddle-tan Cowboy Hat with curved side brim & gold-buckled leather band!
      const tan = clayMat('#c98b4b', { clearcoat: 0.30, sheen: 0.35 });
      const band = clayMat('#4a2b18', { clearcoat: 0.45 });
      const buckle = mat('#ffd233', { metalness: 0.72, roughness: 0.18 });
      const brim = add(new THREE.CylinderGeometry(0.56, 0.56, 0.045, 24), tan, 0, 0.03, 0);
      brim.scale.set(1.06, 1.0, 1.18);
      for (const s of [-1, 1]) {
        const curl = add(sphereGeo, tan, s * 0.50, 0.09, 0);
        curl.scale.set(0.13, 0.055, 0.36); curl.rotation.z = s * 0.52;
      }
      const crown = add(new THREE.CylinderGeometry(0.24, 0.29, 0.30, 20), tan, 0, 0.19, 0);
      crown.scale.set(0.95, 1.0, 1.12);
      const bnd = add(new THREE.CylinderGeometry(0.285, 0.295, 0.075, 20), band, 0, 0.09, 0);
      bnd.scale.set(0.96, 1.0, 1.13);
      add(new THREE.BoxGeometry(0.11, 0.075, 0.035), buckle, 0, 0.09, 0.32);
      g.rotation.x = -0.08;
      break;
    }
    default: break;
  }
  return g;
}

// Gleaming 3D Champion Crown awarded to the player with the highest best distance!
// Heights are relative to headAnchor (y = 0.85 inside body)
const HAT_CROWN_Y = {
  none: 0.05,
  duck: 0.58,
  party: 0.74,
  propeller: 0.56,
  viking: 0.46,
  top: 0.62,
  antenna: 0.58,
  cone: 0.72,
  plunger: 0.84,
  chef: 0.66,
  fisher: 0.46,
  captain: 0.42,
  umbrella: 0.56,
  bamboo: 0.42,
  golf: 0.46,
  bonsai: 0.68,
  halo: 0.48,
  horns: 0.52,
  cloud: 0.64,
  void_eye: 0.72,
  astronaut: 0.52,
  aviator: 0.42,
  lightning: 0.66,
  jester: 0.52,
  wizard: 0.82,
  archmage: 0.90,
  spring: 0.76,
  sprout: 0.54,
  bandage: 0.42,
  ghost: 0.70,
  trophy: 0.62,
  kabuto: 0.60,
  bandit: 0.66,
  royal_crown: 0.54,
  ninja: 0.30,
  snowman: 0.70,
  detective: 0.44,
  bush: 0.48,
  cowboy: 0.44,
  stunt_helmet: 0.46,
  siren: 0.62,
  overdrive_bolts: 0.72,
  flow_halo: 0.78,
  prism_crown: 0.90,
  hard_hat: 0.46,
  chicken: 0.64,
  stop_sign: 0.78,
  impact_halo: 0.68,
  explorer: 0.48,
  cosmic_crown: 0.76,
};

function makeLeaderCrown() {
  const g = new THREE.Group();
  const gold = mat('#ffca28', { metalness: 0.62, roughness: 0.20, clearcoat: 0.85, emissive: '#ff9800', emissiveIntensity: 0.18, envMapIntensity: 0.58 });
  const velvet = mat('#d92b5a', { roughness: 0.68, emissive: '#750c2a', emissiveIntensity: 0.14 });
  const gems = [
    mat('#ff3b73', { roughness: 0.12, clearcoat: 1.0, emissive: '#ff2b68', emissiveIntensity: 0.45 }),
    mat('#38d6ff', { roughness: 0.12, clearcoat: 1.0, emissive: '#22c8ff', emissiveIntensity: 0.45 }),
    mat('#4ff59b', { roughness: 0.12, clearcoat: 1.0, emissive: '#2be680', emissiveIntensity: 0.45 }),
  ];

  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.28, 0.22, 18, 1, true), gold);
  band.material.side = THREE.DoubleSide;
  band.position.y = 0.11;
  band.castShadow = true;
  g.add(band);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.034, 8, 20), gold);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.01;
  g.add(rim);

  const cushion = new THREE.Mesh(sphereGeo, velvet);
  cushion.scale.set(0.27, 0.15, 0.27);
  cushion.position.y = 0.11;
  g.add(cushion);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.24, 6), gold);
    spike.position.set(ca * 0.33, 0.295, sa * 0.33);
    spike.rotation.z = -ca * 0.18;
    spike.rotation.x = sa * 0.18;
    spike.castShadow = true;
    g.add(spike);

    const pearl = new THREE.Mesh(sphereGeo, gold);
    pearl.scale.setScalar(0.042);
    pearl.position.set(ca * 0.355, 0.425, sa * 0.355);
    g.add(pearl);

    const gem = new THREE.Mesh(sphereGeo, gems[i % gems.length]);
    gem.scale.set(0.048, 0.060, 0.040);
    gem.position.set(ca * 0.325, 0.11, sa * 0.325);
    gem.lookAt(ca * 1.5, 0.11, sa * 1.5);
    g.add(gem);
  }
  return g;
}

function drawOverheadTag(canvas, name, color, bestDist, isLeader, badgeOverride = null, hasCrownBeacon = false) {
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  g.clearRect(0, 0, W, H);

  const bestNum = Math.max(0, Math.floor(bestDist || 0));
  const isGold = !!(isLeader || hasCrownBeacon);
  const topLabel = badgeOverride !== null
    ? badgeOverride
    : `${isLeader ? '👑 ' : ''}${bestNum.toLocaleString('en-US')}m`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 72px "Arial Black", Impact, "Trebuchet MS", sans-serif';
  g.lineJoin = 'round';

  g.save();
  g.shadowColor = hasCrownBeacon ? 'rgba(255, 210, 45, 0.90)' : (isLeader ? 'rgba(255, 204, 40, 0.65)' : 'rgba(20, 12, 42, 0.55)');
  g.shadowBlur = isGold ? 20 : 10;
  g.shadowOffsetY = 4;
  g.lineWidth = 14;
  g.strokeStyle = hasCrownBeacon ? '#3d2400' : '#1d1440';
  g.strokeText(topLabel, W / 2, 54);
  g.restore();

  g.fillStyle = hasCrownBeacon ? '#ffe84d' : (isLeader ? '#ffe64d' : '#ffd86b');
  g.fillText(topLabel, W / 2, 54);

  g.font = 'bold 42px "Trebuchet MS", Arial, sans-serif';
  const pillW = Math.min(488, g.measureText(name).width + 46);
  const pillX = (W - pillW) / 2;
  g.fillStyle = hasCrownBeacon ? 'rgba(92, 58, 12, 0.90)' : (isLeader ? 'rgba(48, 30, 82, 0.86)' : 'rgba(30, 20, 58, 0.74)');
  g.beginPath();
  g.roundRect(pillX, 114, pillW, 68, 34);
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = isGold ? '#ffd93d' : color;
  g.stroke();
  g.fillStyle = '#ffffff';
  g.fillText(name, W / 2, 150);
}

function makeOverheadTag(name, color, bestDist = 0, isLeader = false) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 196;
  drawOverheadTag(c, name, color, bestDist, isLeader);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(3.2, 1.22, 1);
  sp.renderOrder = 10;
  return { sprite: sp, canvas: c, tex };
}

// =========================================================================
// Shared Cubic Bézier Tube Updater (used by both Flared Arms & Bendy Legs!)
// =========================================================================
const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _p3 = new THREE.Vector3();
const _pt = new THREE.Vector3(), _tan = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3();
const _prevPt = new THREE.Vector3(), _nextPt = new THREE.Vector3(), _upRef = new THREE.Vector3();
const _qLook = new THREE.Quaternion(), _qRoll = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1), _yAxis = new THREE.Vector3(0, 1, 0);

function evalCubic(p0, p1, p2, p3, t, out) {
  const it = 1 - t, it2 = it * it, t2 = t * t;
  const a = it2 * it, b = 3 * it2 * t, c = 3 * it * t2, d = t2 * t;
  return out.set(
    a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    a * p0.z + b * p1.z + c * p2.z + d * p3.z,
  );
}

function createTubeGeo(segs, rad) {
  const vCount = (segs + 1) * (rad + 1);
  const pos = new Float32Array(vCount * 3);
  const norm = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    for (let j = 0; j <= rad; j++) {
      const k = i * (rad + 1) + j;
      uv[k * 2] = j / rad;
      uv[k * 2 + 1] = i / segs;
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < rad; j++) {
      const a = i * (rad + 1) + j;
      const b = (i + 1) * (rad + 1) + j;
      const c = (i + 1) * (rad + 1) + (j + 1);
      const d = i * (rad + 1) + (j + 1);
      // Outward CCW winding matching (_u, _v, _tan) frame so front faces render solid clay!
      idx.push(a, d, b, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3);
  const normAttr = new THREE.BufferAttribute(norm, 3);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('normal', normAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return { geo, posAttr, normAttr };
}

function fillTubeGeo(posAttr, normAttr, segs, rad, p0, p1, p2, p3, radiusAt) {
  const posArr = posAttr.array;
  const normArr = normAttr.array;
  let prevU = null;

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    evalCubic(p0, p1, p2, p3, t, _pt);
    evalCubic(p0, p1, p2, p3, Math.max(0, t - 0.025), _prevPt);
    evalCubic(p0, p1, p2, p3, Math.min(1, t + 0.025), _nextPt);
    _tan.copy(_nextPt).sub(_prevPt);
    if (_tan.lengthSq() < 1e-8) _tan.set(0, -1, 0);
    else _tan.normalize();

    if (!prevU) {
      _upRef.set(0, 1, 0);
      if (Math.abs(_tan.dot(_upRef)) > 0.92) _upRef.set(1, 0, 0);
      _u.crossVectors(_tan, _upRef).normalize();
      prevU = _u.clone();
    } else {
      _u.copy(prevU).addScaledVector(_tan, -prevU.dot(_tan));
      if (_u.lengthSq() < 1e-6) {
        _upRef.set(0, 1, 0);
        if (Math.abs(_tan.dot(_upRef)) > 0.92) _upRef.set(1, 0, 0);
        _u.crossVectors(_tan, _upRef).normalize();
      } else {
        _u.normalize();
      }
      prevU.copy(_u);
    }
    _v.crossVectors(_tan, _u).normalize();

    const r = radiusAt(t);
    for (let j = 0; j <= rad; j++) {
      const ang = (j / rad) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const nx = _u.x * ca + _v.x * sa;
      const ny = _u.y * ca + _v.y * sa;
      const nz = _u.z * ca + _v.z * sa;
      const idx3 = (i * (rad + 1) + j) * 3;
      posArr[idx3] = _pt.x + nx * r;
      posArr[idx3 + 1] = _pt.y + ny * r;
      posArr[idx3 + 2] = _pt.z + nz * r;
      normArr[idx3] = nx;
      normArr[idx3 + 1] = ny;
      normArr[idx3 + 2] = nz;
    }
  }
  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
}

// =========================================================================
// Curved Bendy Clay Leg (flares seamlessly out of the lower pear body!)
// =========================================================================
const LEG_SEGS = 8;
const LEG_RAD = 10;

class BendyLeg {
  constructor(parent, side, bodyMat) {
    this.side = side;
    const tObj = createTubeGeo(LEG_SEGS, LEG_RAD);
    this.geo = tObj.geo;
    this.posAttr = tObj.posAttr;
    this.normAttr = tObj.normAttr;

    this.mesh = new THREE.Mesh(this.geo, bodyMat);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);

    this.foot = new THREE.Mesh(sphereGeo, bodyMat);
    this.foot.scale.set(0.115, 0.095, 0.145);
    this.foot.castShadow = true;
    parent.add(this.foot);

    this.swingX = 0; this.swingZ = 0;
    this.vx = 0; this.vz = 0;
  }

  update(dt, targetX, targetZ) {
    this.vx += ((targetX - this.swingX) * 58 - this.vx * 5.2) * dt;
    this.vz += ((targetZ - this.swingZ) * 58 - this.vz * 5.2) * dt;
    this.swingX = Math.max(-1.0, Math.min(1.0, this.swingX + this.vx * dt));
    this.swingZ = Math.max(-0.7, Math.min(0.7, this.swingZ + this.vz * dt));

    // Anchor slightly inside the plump pear base so flared hip blends seamlessly!
    const hx = this.side * 0.20, hy = -0.36, hz = 0.04;
    const len = 0.46;
    const fx = hx + this.side * 0.06 + Math.sin(this.swingZ) * len * 0.85;
    const fy = hy - Math.cos(this.swingX) * Math.cos(this.swingZ) * len;
    const fz = hz + Math.sin(this.swingX) * len * 0.95 + 0.04;

    _p0.set(hx, hy, hz);
    _p1.set(hx + this.side * 0.04, hy - len * 0.38, hz + this.swingX * 0.08);
    _p2.set((hx + fx) * 0.5 + this.side * 0.03, (hy + fy) * 0.5 - 0.04, (hz + fz) * 0.5 + 0.06);
    _p3.set(fx, fy, fz);

    fillTubeGeo(this.posAttr, this.normAttr, LEG_SEGS, LEG_RAD, _p0, _p1, _p2, _p3, t => {
      const hipFlare = 1 + Math.pow(1 - t, 2.6) * 0.42;
      return THREE.MathUtils.lerp(0.118, 0.095, t) * hipFlare;
    });

    this.foot.position.set(fx, fy, fz + 0.035);
    this.foot.rotation.set(this.swingX * 0.65, this.side * 0.15, -this.swingZ * 0.5);
  }

  dispose() {
    this.geo.dispose();
  }
}

// =========================================================================
// Stretchy Satin-Clay Arm — flared shoulder root + glossy mitt
// + gooey splayed-finger clay splat & comic impact sparks when attached!
// =========================================================================
const ARM_SEGS = 22;
const ARM_RAD = 14;

class StretchArm {
  constructor(scene, side, bodyMat, padMat) {
    this.scene = scene;
    this.side = side; // -1 left, +1 right
    this.bodyMat = bodyMat;
    this.padMat = padMat;
    this.ghostBodyMat = null;
    this.ghostPadMat = null;
    this.ghostSparkMat = null;
    this.isGhost = false;
    this.bodyMeshes = [];
    this.padMeshes = [];
    this.sparkMeshes = [];

    const tObj = createTubeGeo(ARM_SEGS, ARM_RAD);
    this.geo = tObj.geo;
    this.posAttr = tObj.posAttr;
    this.normAttr = tObj.normAttr;

    this.tube = new THREE.Mesh(this.geo, bodyMat);
    this.tube.castShadow = true;
    this.tube.receiveShadow = true;
    this.tube.frustumCulled = false;
    this.bodyMeshes.push(this.tube);
    scene.add(this.tube);

    this.shoulderCap = new THREE.Mesh(sphereGeo, bodyMat);
    this.shoulderCap.scale.setScalar(0.12);
    this.bodyMeshes.push(this.shoulderCap);
    scene.add(this.shoulderCap);

    // Seamless plump satin-clay mitt (+Z fingertips, +Y back of hand, -Y palm)
    this.hand = new THREE.Group();
    const palm = new THREE.Mesh(sphereGeo, bodyMat);
    palm.scale.set(0.132, 0.098, 0.148);
    palm.castShadow = true;
    this.bodyMeshes.push(palm);
    this.hand.add(palm);

    const palmPad = new THREE.Mesh(sphereGeo, padMat);
    palmPad.scale.set(0.088, 0.036, 0.092);
    palmPad.position.set(0, -0.074, 0.01);
    this.padMeshes.push(palmPad);
    this.hand.add(palmPad);

    for (let f = -1; f <= 1; f++) {
      const fin = new THREE.Mesh(sphereGeo, bodyMat);
      fin.scale.set(0.046, 0.044, 0.096);
      fin.position.set(f * 0.064, -0.016, 0.128 - Math.abs(f) * 0.014);
      fin.rotation.x = 0.22;
      fin.castShadow = true;
      this.bodyMeshes.push(fin);
      this.hand.add(fin);
    }

    const thumb = new THREE.Mesh(sphereGeo, bodyMat);
    thumb.scale.set(0.05, 0.046, 0.086);
    thumb.position.set(side * 0.11, -0.014, 0.036);
    thumb.rotation.y = side * 0.55;
    thumb.castShadow = true;
    this.bodyMeshes.push(thumb);
    this.hand.add(thumb);
    scene.add(this.hand);

    // Cover-art gooey splayed-finger clay splat + splash droplets + comic yellow impact spikes!
    this.splatDisc = new THREE.Group();
    const splatPalm = new THREE.Mesh(sphereGeo, bodyMat);
    splatPalm.scale.set(0.42, 0.36, 0.085);
    this.bodyMeshes.push(splatPalm);
    this.splatDisc.add(splatPalm);

    // 5 wide-spread splayed fingers with tapered stems, bulbous flattened tips & gooey webbing!
    const fingerAngles = [-1.22, -0.58, 0.0, 0.58, 1.28];
    const fingerLens = [0.36, 0.48, 0.54, 0.47, 0.34];
    for (let f = 0; f < fingerAngles.length; f++) {
      const a = fingerAngles[f];
      const len = fingerLens[f];
      const sinA = Math.sin(a), cosA = Math.cos(a);
      const stem = new THREE.Mesh(sphereGeo, bodyMat);
      stem.scale.set(0.11, len * 0.65, 0.072);
      stem.position.set(sinA * (len * 0.68), cosA * (len * 0.68), 0);
      stem.rotation.z = -a;
      this.bodyMeshes.push(stem);
      this.splatDisc.add(stem);

      const tipBulb = new THREE.Mesh(sphereGeo, bodyMat);
      tipBulb.scale.set(0.135, 0.145, 0.068);
      tipBulb.position.set(sinA * (len * 1.05), cosA * (len * 1.05), 0);
      tipBulb.rotation.z = -a;
      this.bodyMeshes.push(tipBulb);
      this.splatDisc.add(tipBulb);

      // Webbed clay fillet between adjacent fingers
      if (f < fingerAngles.length - 1) {
        const midA = (a + fingerAngles[f + 1]) * 0.5;
        const web = new THREE.Mesh(sphereGeo, bodyMat);
        web.scale.set(0.14, 0.16, 0.052);
        web.position.set(Math.sin(midA) * 0.34, Math.cos(midA) * 0.34, -0.01);
        web.rotation.z = -midA;
        this.bodyMeshes.push(web);
        this.splatDisc.add(web);
      }
    }

    // Little gooey clay splash droplets flung outside the splayed hand!
    const drops = [[-0.64, 0.44, 0.075], [0.66, 0.38, 0.068], [0.12, 0.78, 0.065], [-0.36, -0.44, 0.07], [0.44, -0.38, 0.06]];
    for (const [dx, dy, dr] of drops) {
      const drp = new THREE.Mesh(sphereGeo, bodyMat);
      drp.scale.set(dr * 1.15, dr * 0.9, 0.055);
      drp.position.set(dx, dy, 0.01);
      drp.rotation.z = Math.atan2(dy, dx);
      this.bodyMeshes.push(drp);
      this.splatDisc.add(drp);
    }

    // Sharp yellow comic impact spark bolts (like the cover art!)
    this.comicSparks = new THREE.Group();
    const boltGeo = new THREE.ConeGeometry(0.065, 0.38, 3);
    for (let k = 0; k < 5; k++) {
      const a = -1.6 + k * 0.78;
      const bolt = new THREE.Mesh(boltGeo, comicSparkMat);
      bolt.position.set(Math.sin(a) * 0.78, Math.cos(a) * 0.78, 0.06);
      bolt.rotation.z = -a;
      this.sparkMeshes.push(bolt);
      this.comicSparks.add(bolt);
    }
    this.splatDisc.add(this.comicSparks);

    const glowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.64, 24),
      new THREE.MeshBasicMaterial({ color: '#ffe57f', side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false }),
    );
    glowRing.position.z = 0.04;
    this.splatDisc.add(glowRing);
    this.splatGlow = glowRing;
    this.splatDisc.visible = false;
    scene.add(this.splatDisc);

    this.wobble = 0;
    this.wobbleV = 0;
    this.attachAge = 1;
    this.prevState = 'idle';
  }

  ensureGhostMats() {
    if (this.ghostBodyMat) return;
    const makeGhost = (src) => {
      const m = src.clone();
      m.transparent = true;
      m.opacity = src.isMeshBasicMaterial ? 0.30 : 0.28;
      m.depthWrite = false;
      if (m.isMeshPhysicalMaterial) {
        m.clearcoat = 0.22;
        activeEnvMats.add(m);
      }
      return m;
    };
    this.ghostBodyMat = makeGhost(this.bodyMat);
    this.ghostPadMat = makeGhost(this.padMat);
    this.ghostSparkMat = new THREE.MeshBasicMaterial({
      color: '#ffe866', transparent: true, opacity: 0.30, depthWrite: false,
    });
  }

  setGhost(on) {
    const ghost = !!on;
    if (ghost === this.isGhost) return;
    this.isGhost = ghost;
    if (ghost) this.ensureGhostMats();
    const bm = ghost ? this.ghostBodyMat : this.bodyMat;
    const pm = ghost ? this.ghostPadMat : this.padMat;
    const sm = ghost ? this.ghostSparkMat : comicSparkMat;
    for (const m of this.bodyMeshes) m.material = bm;
    for (const m of this.padMeshes) m.material = pm;
    for (const m of this.sparkMeshes) m.material = sm;
    this.tube.castShadow = !ghost;
    const ro = ghost ? 6 : 0;
    this.tube.renderOrder = ro;
    this.hand.renderOrder = ro;
    this.splatDisc.renderOrder = ro;
  }

  setVisible(v) {
    this.tube.visible = v;
    this.shoulderCap.visible = v;
    this.hand.visible = v;
    if (!v) this.splatDisc.visible = false;
  }

  update(shoulder, handPos, elbowBias, hook, dt, time, isFirstPerson) {
    const state = hook ? hook.state : 'idle';
    const ghost = !!(hook && hook.grabbingMe);
    this.setGhost(ghost);

    if (state !== this.prevState) {
      if (state === 'att') { this.wobbleV += 18; this.attachAge = 0; }
      else if (state === 'fly') this.wobbleV -= 14;
      else if (state === 'idle') this.wobbleV += 12;
      this.prevState = state;
    }
    this.attachAge = Math.min(2, this.attachAge + dt);
    this.wobbleV += (-this.wobble * 125 - this.wobbleV * 7.2) * dt;
    this.wobble += this.wobbleV * dt;

    _p0.copy(shoulder);
    _p3.copy(handPos);

    // When another player grabs YOU, seat their translucent splayed hand gently in front/side
    // pulled partway toward the grabber so you see the hand clearly without it filling your screen!
    if (ghost && state === 'att') {
      _tan.copy(_p0).sub(_p3);
      const gl = _tan.length();
      if (gl > 0.6) {
        _tan.divideScalar(gl);
        _p3.addScaledVector(_tan, Math.min(0.85, gl * 0.36));
      }
      _p3.y -= 0.24;
    }

    const dist = _p0.distanceTo(_p3);
    const stretch = Math.max(0, dist - 1.1);

    if (state === 'idle') {
      _p1.lerpVectors(_p0, _p3, 0.36).addScaledVector(elbowBias, 0.30);
      _p2.lerpVectors(_p0, _p3, 0.72).addScaledVector(elbowBias, 0.14);
      _p1.y += this.wobble * 0.01;
      _p2.y += this.wobble * 0.015;
    } else if (state === 'att') {
      const lockLen = hook.len || dist;
      const slack = Math.max(0, lockLen - dist);
      const sag = Math.min(dist * 0.4, slack * 0.65 + (dist > 2 ? 0.18 : 0));
      const twang = Math.sin(time * 24) * this.wobble * 0.024;
      _p1.lerpVectors(_p0, _p3, 0.32);
      _p2.lerpVectors(_p0, _p3, 0.68);
      _p1.y -= sag;
      _p2.y -= sag;
      if (isFirstPerson) _p1.addScaledVector(elbowBias, 0.22);
      _p1.x += twang; _p2.x -= twang * 0.6;
    } else {
      const wave = Math.sin(time * 28 + this.side) * Math.min(0.45, dist * 0.035);
      _p1.lerpVectors(_p0, _p3, 0.33);
      _p2.lerpVectors(_p0, _p3, 0.67);
      _p1.y -= Math.min(0.4, dist * 0.015) - wave;
      _p2.y -= Math.min(0.4, dist * 0.015) + wave;
      if (isFirstPerson) _p1.addScaledVector(elbowBias, 0.18);
    }

    const baseR = isFirstPerson ? (state === 'idle' ? 0.105 : 0.095) : 0.112;
    const midThin = Math.max(0.56, 1 / (1 + stretch * 0.022));
    const farBoost = state === 'idle' ? 1 : (ghost ? 1.0 : (1 + Math.min(0.9, stretch * 0.022)));
    const endCapR = (state === 'idle' ? 0.090 : 0.095 * Math.sqrt(midThin)) * farBoost;

    fillTubeGeo(this.posAttr, this.normAttr, ARM_SEGS, ARM_RAD, _p0, _p1, _p2, _p3, t => {
      const pinch = Math.sin(t * Math.PI);
      const rEnd = THREE.MathUtils.lerp(baseR, endCapR, t);
      let r = rEnd * THREE.MathUtils.lerp(1.0, midThin, pinch * 0.85);
      // Seamless flared clay shoulder root in 3rd-person!
      if (!isFirstPerson) r *= 1 + Math.pow(1 - t, 3.6) * 0.48;
      if (state === 'idle') r *= 1 + Math.sin(t * Math.PI) * 0.10;
      else r *= 1 + Math.sin(t * 14 - time * 18) * 0.04 * Math.min(1, Math.abs(this.wobble) * 0.1 + 0.25);
      return r;
    });

    this.shoulderCap.position.copy(_p0);
    this.shoulderCap.scale.setScalar(baseR * 0.88);
    this.shoulderCap.visible = isFirstPerson;

    this.hand.position.copy(_p3);
    const farHandBoost = state === 'idle' ? 1 : (ghost ? 0.62 : (1 + Math.min(1.4, dist * 0.032)));
    const handScale = (state === 'att' ? 1.15 : (state === 'fly' ? 1.15 : (isFirstPerson ? 0.92 : 0.94))) * farHandBoost;

    if (state === 'att' && hook && hook.normal && hook.normal.lengthSq() > 0.1) {
      // Hide normal fist mitt and reveal the splayed gooey clay hand gripping the surface/player!
      this.hand.visible = false;
      this.splatDisc.visible = this.tube.visible;
      if (ghost) {
        _tan.copy(_p0).sub(_p3);
        if (_tan.lengthSq() > 1e-4) _tan.normalize();
        else _tan.copy(hook.normal);
        this.splatDisc.position.copy(_p3);
        _qLook.setFromUnitVectors(_zAxis, _tan);
      } else {
        this.splatDisc.position.copy(_p3).addScaledVector(hook.normal, 0.035);
        _qLook.setFromUnitVectors(_zAxis, hook.normal);
      }
      this.splatDisc.quaternion.copy(_qLook);
      const pop = 1 + Math.exp(-this.attachAge * 10) * 0.28 + Math.abs(this.wobble) * 0.03;
      this.splatDisc.scale.setScalar(pop * farHandBoost);
      this.splatGlow.material.opacity = ghost
        ? (0.16 + Math.sin(time * 12) * 0.05)
        : (0.48 + Math.sin(time * 12) * 0.22);
      // Comic yellow impact sparks burst brightly on impact, then gently pulse!
      const sparkPop = Math.max(0.75, 1.35 - this.attachAge * 1.4);
      this.comicSparks.scale.setScalar(sparkPop);
      this.comicSparks.rotation.z = Math.sin(time * 6 + this.side) * 0.08;
    } else {
      this.hand.visible = this.tube.visible;
      this.splatDisc.visible = false;
      this.hand.scale.setScalar(handScale);
      _tan.copy(_p3).sub(_p2);
      if (_tan.lengthSq() < 1e-6) _tan.copy(_p3).sub(_p0);
      if (_tan.lengthSq() > 1e-6) {
        _tan.normalize();
        _qLook.setFromUnitVectors(_zAxis, _tan);
        if (isFirstPerson && state === 'idle') {
          _qRoll.setFromAxisAngle(_zAxis, -this.side * 0.56);
          _qLook.multiply(_qRoll);
        }
        this.hand.quaternion.copy(_qLook);
      }
    }
  }

  dispose() {
    this.scene.remove(this.tube, this.shoulderCap, this.hand, this.splatDisc);
    this.geo.dispose();
    this.splatGlow.material.dispose();
    if (this.ghostBodyMat) { activeEnvMats.delete(this.ghostBodyMat); this.ghostBodyMat.dispose(); }
    if (this.ghostPadMat) { activeEnvMats.delete(this.ghostPadMat); this.ghostPadMat.dispose(); }
    if (this.ghostSparkMat) this.ghostSparkMat.dispose();
  }
}

// =========================================================================
// Lightweight Speed Wind Trail Ribbon (1 draw call, zero per-frame GC!)
// Grows smoothly wider & brighter as players launch across the sky!
// =========================================================================
const TRAIL_N = 36;
const TRAIL_SAMPLE_DT = 0.022;

class WindTrail {
  constructor(scene, hexColor) {
    this.scene = scene;
    this.ptsX = new Float32Array(TRAIL_N);
    this.ptsY = new Float32Array(TRAIL_N);
    this.ptsZ = new Float32Array(TRAIL_N);
    this.ptsSpd = new Float32Array(TRAIL_N);
    this.inited = false;
    this.sampleAcc = 0;
    this.enabled = true;

    const vCount = TRAIL_N * 2;
    this.posArr = new Float32Array(vCount * 3);
    this.dirArr = new Float32Array(vCount * 3);
    this.sideArr = new Float32Array(vCount);
    this.widthArr = new Float32Array(vCount);
    this.alphaArr = new Float32Array(vCount);

    for (let i = 0; i < TRAIL_N; i++) {
      this.sideArr[i * 2] = -1;
      this.sideArr[i * 2 + 1] = 1;
    }

    const indices = [];
    for (let i = 0; i < TRAIL_N - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.posArr, 3);
    this.dirAttr = new THREE.BufferAttribute(this.dirArr, 3);
    this.widthAttr = new THREE.BufferAttribute(this.widthArr, 1);
    this.alphaAttr = new THREE.BufferAttribute(this.alphaArr, 1);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.dirAttr.setUsage(THREE.DynamicDrawUsage);
    this.widthAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);

    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('aDir', this.dirAttr);
    this.geo.setAttribute('aSide', new THREE.BufferAttribute(this.sideArr, 1));
    this.geo.setAttribute('aWidth', this.widthAttr);
    this.geo.setAttribute('aAlpha', this.alphaAttr);
    this.geo.setIndex(indices);

    const isVoidBlack = String(hexColor || '').toLowerCase() === '#000000';
    const baseCol = new THREE.Color(hexColor || '#48b8f0');
    const coreCol = isVoidBlack
      ? new THREE.Color('#f4f6ff')
      : new THREE.Color('#ffffff');
    const edgeCol = isVoidBlack
      ? new THREE.Color('#8c9cff')
      : baseCol.clone().lerp(new THREE.Color('#ffffff'), 0.14);

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uCoreColor: { value: coreCol },
        uEdgeColor: { value: edgeCol },
      },
      vertexShader: `
        attribute vec3 aDir;
        attribute float aSide;
        attribute float aWidth;
        attribute float aAlpha;
        varying float vAlpha;
        varying float vSide;
        void main() {
          vec3 toCam = cameraPosition - position;
          float cl = length(toCam);
          toCam = cl > 0.001 ? toCam / cl : vec3(0.0, 0.0, 1.0);
          vec3 right = cross(aDir, toCam);
          float rl = length(right);
          right = rl > 0.001 ? right / rl : vec3(1.0, 0.0, 0.0);
          vec3 worldPos = position + right * (aSide * aWidth);
          vAlpha = aAlpha;
          vSide = aSide;
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uCoreColor;
        uniform vec3 uEdgeColor;
        varying float vAlpha;
        varying float vSide;
        void main() {
          float absS = abs(vSide);
          float edge = 1.0 - absS;
          // Crisp sunlit central air-core + twin sleek wingtip slipstream streaks!
          float coreBand = smoothstep(0.54, 0.08, absS);
          float streak = smoothstep(0.18, 0.02, abs(absS - 0.68)) * 0.72;
          float body = pow(max(0.0, edge), 0.55) * 0.52;
          float shape = min(1.0, coreBand * 0.92 + streak + body);
          vec3 col = mix(uEdgeColor, uCoreColor, smoothstep(0.15, 0.78, coreBand));
          float alpha = vAlpha * shape;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  reset(pos) {
    const px = pos.x, py = pos.y + 0.15, pz = pos.z;
    for (let i = 0; i < TRAIL_N; i++) {
      this.ptsX[i] = px; this.ptsY[i] = py; this.ptsZ[i] = pz;
      this.ptsSpd[i] = 0;
    }
    this.inited = true;
    this.sampleAcc = 0;
    this.mesh.visible = false;
  }

  setVisible(v) {
    this.enabled = !!v;
    if (!this.enabled) this.mesh.visible = false;
  }

  update(dt, pos, vel) {
    if (!this.enabled) { this.mesh.visible = false; return; }
    const speed = vel.length();
    const headX = pos.x - (speed > 2 ? (vel.x / speed) * 0.30 : 0);
    const headY = pos.y + 0.15 - (speed > 2 ? (vel.y / speed) * 0.30 : 0);
    const headZ = pos.z - (speed > 2 ? (vel.z / speed) * 0.30 : 0);

    if (!this.inited) {
      this.reset(pos);
    } else {
      const dx = headX - this.ptsX[0], dy = headY - this.ptsY[0], dz = headZ - this.ptsZ[0];
      if (dx * dx + dy * dy + dz * dz > 225) {
        this.reset(pos);
      }
    }

    this.sampleAcc += dt;
    while (this.sampleAcc >= TRAIL_SAMPLE_DT) {
      this.sampleAcc -= TRAIL_SAMPLE_DT;
      for (let i = TRAIL_N - 1; i >= 1; i--) {
        this.ptsX[i] = this.ptsX[i - 1];
        this.ptsY[i] = this.ptsY[i - 1];
        this.ptsZ[i] = this.ptsZ[i - 1];
        this.ptsSpd[i] = this.ptsSpd[i - 1] * 0.986;
      }
    }
    this.ptsX[0] = headX;
    this.ptsY[0] = headY;
    this.ptsZ[0] = headZ;
    this.ptsSpd[0] = speed;

    let maxAlpha = 0;
    for (let i = 0; i < TRAIL_N; i++) {
      const u = i / (TRAIL_N - 1);
      const s = Math.max(0, Math.min(1, (this.ptsSpd[i] - 14) / 56));
      const prom = Math.pow(s, 1.05);
      const headFade = Math.min(1, u / 0.06);
      const tailFade = Math.pow(1 - u, 1.15);
      const alpha = prom * 0.90 * headFade * tailFade;
      if (alpha > maxAlpha) maxAlpha = alpha;

      const taper = (0.34 + 0.66 * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.84)) * (1 - u * 0.56);
      const halfW = (0.20 + prom * 1.25) * taper;

      // Tangent along the path
      const prev = i > 0 ? i - 1 : 0;
      const next = i < TRAIL_N - 1 ? i + 1 : TRAIL_N - 1;
      let tx = this.ptsX[prev] - this.ptsX[next];
      let ty = this.ptsY[prev] - this.ptsY[next];
      let tz = this.ptsZ[prev] - this.ptsZ[next];
      let tl = Math.hypot(tx, ty, tz);
      if (tl < 1e-4) {
        if (speed > 0.5) { tx = vel.x / speed; ty = vel.y / speed; tz = vel.z / speed; }
        else { tx = 0; ty = 0; tz = 1; }
      } else {
        tx /= tl; ty /= tl; tz /= tl;
      }

      const v0 = i * 2, v1 = v0 + 1;
      const p0 = v0 * 3, p1 = v1 * 3;
      this.posArr[p0] = this.ptsX[i]; this.posArr[p0 + 1] = this.ptsY[i]; this.posArr[p0 + 2] = this.ptsZ[i];
      this.posArr[p1] = this.ptsX[i]; this.posArr[p1 + 1] = this.ptsY[i]; this.posArr[p1 + 2] = this.ptsZ[i];
      this.dirArr[p0] = tx; this.dirArr[p0 + 1] = ty; this.dirArr[p0 + 2] = tz;
      this.dirArr[p1] = tx; this.dirArr[p1 + 1] = ty; this.dirArr[p1 + 2] = tz;
      this.widthArr[v0] = halfW; this.widthArr[v1] = halfW;
      this.alphaArr[v0] = alpha; this.alphaArr[v1] = alpha;
    }

    if (maxAlpha < 0.015) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    this.posAttr.needsUpdate = true;
    this.dirAttr.needsUpdate = true;
    this.widthAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
  }
}

// =========================================================================
// Unified Cover-Art Toy-Clay Avatar (pear bean body, Pixar eyes + expressions,
// glossy clearcoat clay, sculpted hats, bendy legs & flared stretchy arms!)
// =========================================================================
export class Avatar {
  constructor(scene, profile, isLocal = false) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.headAnchor = new THREE.Group(); // holds hat & floating 3D Champion Crown on top of bean
    this.root.add(this.body);
    this.body.add(this.headAnchor);
    this.isLocal = isLocal;
    this.firstPerson = false;
    this.stealth = false;

    this.color = new THREE.Color(profile.color);
    const isVoidBlack = String(profile.color || '').toLowerCase() === '#000000';
    const mainClay = clayMat(profile.color);
    const padClay = isVoidBlack
      ? clayMat('#000000', { noReflect: true })
      : clayMat(this.color.clone().lerp(new THREE.Color('#ffffff'), 0.22));
    this.ownedMats = [mainClay, padClay];

    // 1. Unified seamless pear/teardrop clay body (zero neck crease!)
    const beanMesh = new THREE.Mesh(getBeanBodyGeo(), mainClay);
    beanMesh.castShadow = true;
    beanMesh.receiveShadow = true;
    this.body.add(beanMesh);

    // 1b. Prestige Radiant Glow Aura & Orbiting Energy Motes (for elite achievement colors!)
    const colorInfo = getColorInfo(profile.color);
    this.isRainbow = !!(colorInfo && colorInfo.rainbow && !isVoidBlack);
    this.mainClay = mainClay;
    this.auraGroup = null;
    this.auraMotes = null;
    this.auraShellMat = null;
    this.auraMoteMat = null;
    if (colorInfo && colorInfo.glow && !isVoidBlack) {
      this.auraGroup = new THREE.Group();
      const auraShellMat = new THREE.MeshBasicMaterial({
        color: colorInfo.glow,
        transparent: true,
        opacity: this.isRainbow ? 0.28 : 0.24,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.auraShellMat = auraShellMat;
      const auraShell = new THREE.Mesh(getBeanBodyGeo(), auraShellMat);
      auraShell.scale.set(1.09, 1.06, 1.09);
      this.auraGroup.add(auraShell);

      this.auraMotes = new THREE.Group();
      const moteGeo = new THREE.OctahedronGeometry(0.052, 0);
      const moteMat = new THREE.MeshBasicMaterial({
        color: colorInfo.glow,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.auraMoteMat = moteMat;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const m = new THREE.Mesh(moteGeo, moteMat);
        m.position.set(Math.cos(a) * 0.66, -0.15 + (i % 4) * 0.30, Math.sin(a) * 0.66);
        m.userData.baseY = m.position.y;
        m.userData.ph = i * 1.1;
        this.auraMotes.add(m);
      }
      this.auraGroup.add(this.auraMotes);
      this.ownedMats.push(auraShellMat, moteMat);
      this.body.add(this.auraGroup);
    }

    // 2. Clean wide-eyed cartoon eyes with glossy catchlights (no eyelids!)
    this.eyes = [];
    for (const s of [-1, 1]) {
      const socket = new THREE.Group();
      const ex = s * 0.152, ey = 0.565;
      socket.position.set(ex, ey, getBeanFrontZ(ex, ey) - 0.012);
      socket.rotation.y = s * 0.22;

      const sclera = new THREE.Mesh(sphereGeo, whiteEyeMat);
      sclera.scale.set(0.136, 0.148, 0.095);
      socket.add(sclera);

      const pupilGroup = new THREE.Group();
      const pupil = new THREE.Mesh(sphereGeo, pupilMat);
      pupil.scale.set(0.068, 0.074, 0.044);
      pupilGroup.add(pupil);
      // Crisp primary + secondary specular catchlight sparkles
      const sp1 = new THREE.Mesh(sphereGeo, sparkleMat);
      sp1.scale.setScalar(0.023);
      sp1.position.set(-0.021, 0.025, 0.039);
      const sp2 = new THREE.Mesh(sphereGeo, sparkleMat);
      sp2.scale.setScalar(0.010);
      sp2.position.set(0.020, -0.021, 0.040);
      pupilGroup.add(sp1, sp2);
      pupilGroup.position.set(0, 0, 0.074);
      socket.add(pupilGroup);

      this.body.add(socket);
      this.eyes.push({ socket, pupilGroup, off: new THREE.Vector2(0, 0), side: s });
    }

    // 3. Surface-conformed joyful open D-smile + curved inner tongue + shocked "O" falling mouth!
    this.mouthGroup = new THREE.Group();
    this.mouthGroup.position.set(0, MOUTH_ORIGIN_Y, getBeanFrontZ(0, MOUTH_ORIGIN_Y));

    this.smileGroup = new THREE.Group();
    const smileCavity = new THREE.Mesh(getSmileGeo(), mouthInsideMat);
    const smileTongue = new THREE.Mesh(getSmileTongueGeo(), tongueMat);
    this.smileGroup.add(smileCavity, smileTongue);
    this.mouthGroup.add(this.smileGroup);

    this.shockMouth = new THREE.Group();
    const oCavity = new THREE.Mesh(getShockGeo(), mouthInsideMat);
    const oTongue = new THREE.Mesh(getShockTongueGeo(), tongueMat);
    this.shockMouth.add(oCavity, oTongue);
    this.shockMouth.visible = false;
    this.mouthGroup.add(this.shockMouth);

    this.body.add(this.mouthGroup);

    // 4. Sculpted hats & floating 3D Champion Crown seated cleanly atop the pear crown!
    this.headAnchor.position.set(0, 0.85, 0.0);
    this.profile = { name: profile.name, color: profile.color, hat: profile.hat };
    this.hat = makeHat(profile.hat, profile.color);
    this.headAnchor.add(this.hat);

    this.crownBaseY = HAT_CROWN_Y[profile.hat] ?? 0.56;
    this.crownFloats = profile.hat !== 'none' && profile.hat !== 'crown';
    this.leaderCrown = makeLeaderCrown();
    this.leaderCrown.position.set(0, this.crownBaseY, 0);
    this.leaderCrown.visible = false;
    this.headAnchor.add(this.leaderCrown);

    // 4b. TAG mode radiant pulsing Golden Crown beacon (unmistakable across the entire 3D sphere arena!)
    this.isIt = false;
    this.tagBadgeOverride = null;
    this.itBeacon = new THREE.Group();
    this.crownBeacon = this.itBeacon;
    const crownRingMat = new THREE.MeshBasicMaterial({ color: '#ffd93d', transparent: true, opacity: 0.92, side: THREE.DoubleSide });
    const crownOuterMat = new THREE.MeshBasicMaterial({ color: '#fff3a1', transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    const crownAuraMat = new THREE.MeshBasicMaterial({ color: '#ffbe24', transparent: true, opacity: 0.22, depthWrite: false });
    const crownRing = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.14, 8, 28), crownRingMat);
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.y = 0.25;
    const crownHalo = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.10, 8, 22), crownOuterMat);
    crownHalo.rotation.x = Math.PI / 2;
    crownHalo.position.y = this.crownBaseY + 1.05;
    const crownAura = new THREE.Mesh(sphereGeo, crownAuraMat);
    crownAura.scale.set(1.08, 1.38, 1.08);
    crownAura.position.y = 0.25;
    this.itBeacon.add(crownRing, crownHalo, crownAura);
    this.itBeacon.visible = false;
    this.ownedMats.push(crownRingMat, crownOuterMat, crownAuraMat);
    this.root.add(this.itBeacon);

    // 4c. TAG mode icy frost cube cage when a fallen runner is frozen on Main Island for 10s!
    this.isFrozen = false;
    this.freezeBlock = new THREE.Group();
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: '#9ee8ff',
      emissive: '#38bdf8',
      emissiveIntensity: 0.22,
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const iceEdgeMat = new THREE.LineBasicMaterial({ color: '#e6f9ff', transparent: true, opacity: 0.78 });
    const iceGeo = new THREE.BoxGeometry(1.55, 2.05, 1.55);
    const iceCube = new THREE.Mesh(iceGeo, iceMat);
    iceCube.position.y = 0.25;
    const iceWire = new THREE.LineSegments(new THREE.EdgesGeometry(iceGeo), iceEdgeMat);
    iceWire.position.y = 0.25;
    iceWire.scale.setScalar(1.008);
    this.freezeBlock.add(iceCube, iceWire);
    this.freezeBlock.visible = false;
    this.ownedMats.push(iceMat, iceEdgeMat);
    this.root.add(this.freezeBlock);

    // 5. Curved bendy clay legs flaring seamlessly out of the lower pear body!
    this.legs = [
      new BendyLeg(this.body, -1, mainClay),
      new BendyLeg(this.body, 1, mainClay),
    ];

    // 6. Flared stretchy arms emerging smoothly from the sides of the pear body!
    this.shoulders = [1, -1].map(s => {
      const m = new THREE.Object3D();
      m.position.set(s * 0.35, 0.16, 0.02);
      this.body.add(m);
      return m;
    });

    this.arms = [
      new StretchArm(scene, -1, mainClay, padClay),
      new StretchArm(scene, 1, mainClay, padClay),
    ];

    // 6b. Lightweight speed wind trail ribbon (visible on remote/3rd-person players soaring at speed!)
    this.trail = new WindTrail(scene, profile.color);

    // 7. Overhead floating Best Distance + Name Pill
    this.bestDist = 0;
    this.isLeader = false;
    const tagObj = makeOverheadTag(profile.name, profile.color, 0, false);
    this.tag = tagObj.sprite;
    this.tagCanvas = tagObj.canvas;
    this.tagTex = tagObj.tex;
    this.tagBaseY = Math.max(1.88, 0.85 + this.crownBaseY + 0.78);
    this.tag.position.y = this.tagBaseY;
    this.root.add(this.tag);
    if (isLocal) this.tag.visible = false;

    scene.add(this.root);

    this.yaw = 0;
    this.squash = 0; this.squashV = 0;
    this.swayYaw = 0; this.swayPitch = 0;
    this.prevVel = new THREE.Vector3();
    this.honkT = 0;
    this.honkHeld = false;
    this.tmp = new THREE.Vector3();
    this.tmp2 = new THREE.Vector3();
    this.tmp3 = new THREE.Vector3();
    this.fpHandLocal = [new THREE.Vector3(), new THREE.Vector3()];
    this.fpInited = false;
  }

  setVisible(v) {
    this.root.visible = v;
    for (const a of this.arms) a.setVisible(v);
    if (this.trail) this.trail.setVisible(v && !this.firstPerson && !this.stealth);
  }

  setFirstPerson(fp) {
    this.firstPerson = fp;
    // Hide unified body, overhead tag, crown beacon & wind trail in FP so camera never clips!
    this.body.visible = !fp;
    this.tag.visible = !fp && !this.stealth;
    if (this.itBeacon) this.itBeacon.visible = !fp && !this.stealth && this.isIt;
    if (this.freezeBlock) this.freezeBlock.visible = !fp && this.isFrozen;
    if (this.trail) this.trail.setVisible(this.root.visible && !fp && !this.stealth);
  }

  setStealth(on) {
    this.stealth = !!on;
    this.tag.visible = !this.firstPerson && !this.stealth;
    if (this.auraGroup) this.auraGroup.visible = !this.stealth;
    if (this.itBeacon) this.itBeacon.visible = !this.firstPerson && !this.stealth && this.isIt;
    if (this.trail) this.trail.setVisible(this.root.visible && !this.firstPerson && !this.stealth);
  }

  setFrozen(frozen) {
    this.isFrozen = !!frozen;
    if (this.freezeBlock) this.freezeBlock.visible = !this.firstPerson && this.isFrozen;
  }

  setBest(bestDist, isLeader = false, badgeOverride = null, hasCrownBeacon = false) {
    const cleanBest = Math.max(0, Math.floor(bestDist || 0));
    const crownFlag = !!hasCrownBeacon;
    const leader = !!isLeader || crownFlag;
    if (cleanBest !== this.bestDist || leader !== this.isLeader || badgeOverride !== this.tagBadgeOverride || crownFlag !== this.isIt) {
      this.bestDist = cleanBest;
      this.isLeader = leader;
      this.tagBadgeOverride = badgeOverride;
      this.isIt = crownFlag;
      drawOverheadTag(this.tagCanvas, this.profile.name, this.profile.color, cleanBest, leader, badgeOverride, crownFlag);
      this.tagTex.needsUpdate = true;
    }
    this.leaderCrown.visible = leader;
    if (this.itBeacon) this.itBeacon.visible = !this.firstPerson && crownFlag;
    if (this.profile.hat === 'crown') {
      this.hat.visible = !leader;
    }
    this.tag.position.y = (leader || crownFlag) ? Math.max(2.24, 0.85 + this.crownBaseY + 1.32) : this.tagBaseY;
  }

  honk() { this.honkT = 0.42; this.squashV += 10; }
  setHonkHeld(on) {
    this.honkHeld = !!on;
    if (on) { this.honkT = Math.max(this.honkT, 0.25); this.squashV += 10; }
    else { this.honkT = Math.max(this.honkT, 0.14); }
  }
  impact(s) { this.squashV -= Math.min(16, s * 0.48); }

  update(dt, pos, vel, faceYaw, hooks, fpCam = null, lookTarget = null) {
    const t = performance.now() * 0.001;
    this.root.position.copy(pos);

    let dy = faceYaw - this.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += dy * Math.min(1, dt * (fpCam ? 18 : 12));
    this.body.rotation.y = this.yaw;

    this.prevVel.copy(vel);
    const sp = Math.hypot(vel.x, vel.z);
    const totalSp = vel.length();
    const anyAtt = !!(hooks && ((hooks[0] && hooks[0].state === 'att') || (hooks[1] && hooks[1].state === 'att')));
    const cy = Math.cos(this.yaw), syaw = Math.sin(this.yaw);
    const localFwd = syaw * vel.x + cy * vel.z;
    const localSide = cy * vel.x - syaw * vel.z;

    const leanScale = fpCam ? 0.004 : 0.017;
    this.body.rotation.x = Math.max(-0.58, Math.min(0.58, localFwd * leanScale));
    this.body.rotation.z = Math.max(-0.48, Math.min(0.48, -localSide * leanScale));

    this.squashV += (-this.squash * 105 - this.squashV * 6.5) * dt;
    this.squash += this.squashV * dt;
    const stretch = Math.min(0.28, sp * 0.0024 + Math.abs(vel.y) * 0.0042);
    let sy = 1 + this.squash * 0.13 + stretch + Math.sin(t * 4.5) * 0.016;
    if (this.honkHeld) {
      sy *= 1 + Math.sin(t * 42) * 0.085;
    } else if (this.honkT > 0) {
      this.honkT -= dt;
      sy *= 1 + Math.sin(this.honkT * 42) * 0.10;
    }
    const sxz = 1 / Math.sqrt(Math.max(0.35, sy));
    this.body.scale.set(sxz, sy, sxz);
    this.body.position.set(0, 0, 0);
    this.root.updateMatrixWorld(true);

    if (!this.firstPerson) {
      // Dynamic clean facial expressions: happy laugh, wider honk grin, panicked falling "O"!
      const isFalling = vel.y < -22 && !anyAtt;

      if (isFalling) {
        this.smileGroup.visible = false;
        this.shockMouth.visible = true;
        const pulse = 1.0 + Math.sin(t * 28) * 0.08;
        this.shockMouth.scale.set(pulse, 1.08 * pulse, 1);
      } else {
        this.smileGroup.visible = true;
        this.shockMouth.visible = false;
        if (this.honkHeld || this.honkT > 0) {
          this.smileGroup.scale.set(1.12, 1.24, 1);
        } else {
          const joy = 1 + Math.min(0.18, totalSp * 0.005) + (anyAtt ? 0.05 : 0);
          this.smileGroup.scale.set(joy, 0.98 + (joy - 1) * 1.15, 1);
        }
      }

      // Pupils smoothly follow the closest other player (or center calmly if alone)!
      const trackK = 1 - Math.exp(-13 * dt);
      const maxOffX = 0.044, maxOffY = 0.048;
      for (const e of this.eyes) {
        let goalX = 0, goalY = 0;
        if (lookTarget) {
          this.tmp.copy(lookTarget);
          e.socket.worldToLocal(this.tmp);
          const len = this.tmp.length();
          if (len > 1e-4) {
            const dx = this.tmp.x / len;
            const dyLocal = this.tmp.y / len;
            const dz = this.tmp.z / len;
            if (dz >= 0.08) {
              goalX = dx * 0.064;
              goalY = dyLocal * 0.064;
            } else {
              // Target is beside/behind -> cheeky side-eye glance toward their side!
              const sideL = Math.hypot(dx, dyLocal) || 1;
              goalX = (dx / sideL) * maxOffX;
              goalY = (dyLocal / sideL) * maxOffY * 0.48;
            }
            const ell = Math.hypot(goalX / maxOffX, goalY / maxOffY);
            if (ell > 1) { goalX /= ell; goalY /= ell; }
          }
        }
        e.off.x += (goalX - e.off.x) * trackK;
        e.off.y += (goalY - e.off.y) * trackK;
        // Hug the sclera ellipsoid curvature seamlessly so pupil + catchlights never float or sink
        const zCurve = Math.sqrt(Math.max(0.24, 1 - (e.off.x / 0.136) ** 2 - (e.off.y / 0.148) ** 2)) * 0.072;
        e.pupilGroup.position.set(e.off.x, e.off.y, zCurve);
        e.socket.scale.setScalar(isFalling ? 1.10 : 1.0);
      }

      // Subtle joyful head-top hat bob + spinning propeller / siren / plasma bolts / floating Champion Crown!
      this.headAnchor.rotation.z = Math.max(-0.22, Math.min(0.22, -localSide * 0.008));
      this.headAnchor.rotation.x = Math.max(-0.22, Math.min(0.22, -localFwd * 0.006));
      if (this.hat.userData.spinner) {
        const spinSpd = this.profile.hat === 'void_eye' || this.profile.hat === 'cosmic_crown' || this.profile.hat === 'archmage' || this.profile.hat === 'flow_halo' || this.profile.hat === 'prism_crown'
          ? 2.0
          : (this.profile.hat === 'siren' ? 11.5 : ((this.profile.hat === 'overdrive_bolts' || this.profile.hat === 'impact_halo') ? 5.2 : (8 + sp * 0.8)));
        this.hat.userData.spinner.rotation.y += dt * spinSpd;
      }
      if (this.hat.userData.gimbals) {
        const [g1, g2, g3, dia] = this.hat.userData.gimbals;
        g1.rotation.x += dt * 1.65; g1.rotation.y += dt * 0.95;
        g2.rotation.y -= dt * 1.45; g2.rotation.z += dt * 1.15;
        g3.rotation.z -= dt * 1.10; g3.rotation.x += dt * 0.65;
        dia.rotation.y += dt * 2.4;
      }
      if (this.hat.userData.rainbowMats) {
        const rm = this.hat.userData.rainbowMats;
        const h0 = (t * 0.22) % 1;
        rm[0].emissive.setHSL(h0, 0.95, 0.62);
        rm[1].emissive.setHSL((h0 + 0.0) % 1, 0.95, 0.56);
        rm[2].emissive.setHSL((h0 + 0.33) % 1, 0.95, 0.58);
        rm[3].emissive.setHSL((h0 + 0.66) % 1, 0.95, 0.58);
        rm[4].color.setHSL(h0, 0.95, 0.65);
      }
      if (this.isRainbow && !this.stealth && this.mainClay && this.mainClay.emissive) {
        const hue = (t * 0.16) % 1;
        this.mainClay.color.setHSL(hue, 0.72, 0.78);
        this.mainClay.emissive.setHSL((hue + 0.12) % 1, 0.95, 0.58);
        if (this.auraShellMat) this.auraShellMat.color.setHSL((hue + 0.08) % 1, 0.98, 0.64);
        if (this.auraMoteMat) this.auraMoteMat.color.setHSL((hue + 0.35) % 1, 0.98, 0.72);
      }
      if (this.auraMotes && this.auraGroup && this.auraGroup.visible) {
        this.auraMotes.rotation.y += dt * 1.45;
        for (const m of this.auraMotes.children) {
          m.position.y = m.userData.baseY + Math.sin(t * 3.2 + m.userData.ph) * 0.10;
          m.rotation.x += dt * 2.2;
          m.rotation.z += dt * 1.8;
        }
      }
      if (this.hat.userData.bobber) {
        this.hat.userData.bobber.position.y = this.hat.userData.bobBaseY + Math.sin(t * 2.8) * 0.045;
      }
      if (this.hat.userData.eyeLook) {
        if (lookTarget) {
          this.tmp.copy(lookTarget);
          this.headAnchor.worldToLocal(this.tmp);
          this.hat.userData.eyeLook.rotation.y = Math.max(-0.65, Math.min(0.65, Math.atan2(this.tmp.x, Math.max(0.2, this.tmp.z))));
          this.hat.userData.eyeLook.rotation.x = Math.max(-0.4, Math.min(0.4, -Math.atan2(this.tmp.y - 0.35, Math.hypot(this.tmp.x, this.tmp.z) + 0.2)));
        } else {
          this.hat.userData.eyeLook.rotation.y = Math.sin(t * 1.3) * 0.42;
          this.hat.userData.eyeLook.rotation.x = Math.cos(t * 0.9) * 0.22;
        }
      }
      if (this.leaderCrown.visible) {
        if (this.crownFloats) {
          this.leaderCrown.rotation.y = t * 1.45;
          this.leaderCrown.rotation.z = Math.sin(t * 2.4) * 0.08;
          this.leaderCrown.position.y = this.crownBaseY + Math.sin(t * 3.8) * 0.05;
        } else {
          this.leaderCrown.rotation.y = Math.sin(t * 1.6) * 0.14;
          this.leaderCrown.rotation.z = -0.10;
          this.leaderCrown.position.y = this.crownBaseY + 0.02;
        }
      }

      if (this.itBeacon && this.itBeacon.visible) {
        const pulse = 1 + Math.sin(t * 10) * 0.14;
        this.itBeacon.scale.set(pulse, 1, pulse);
        this.itBeacon.rotation.y = t * 2.4;
      }

      // Update curved bendy clay legs!
      for (let i = 0; i < 2; i++) {
        const leg = this.legs[i];
        const kick = sp > 2
          ? Math.sin(t * 11 + i * Math.PI) * Math.min(0.58, sp * 0.032)
          : Math.sin(t * 3.6 + i * Math.PI) * 0.16;
        const targetX = Math.max(-0.92, Math.min(0.92, -localFwd * 0.026 + kick));
        const targetZ = Math.max(-0.62, Math.min(0.62, localSide * 0.024 + leg.side * 0.16));
        leg.update(dt, targetX, targetZ);
      }
    }

    this.root.updateMatrixWorld(true);

    if (fpCam) {
      this.swayYaw += ((fpCam.yawVel || 0) * 0.14 - this.swayYaw) * Math.min(1, dt * 10);
      this.swayPitch += ((fpCam.pitchVel || 0) * 0.12 - this.swayPitch) * Math.min(1, dt * 10);
      const bobX = Math.cos(t * 3.1) * 0.015;
      const bobY = Math.sin(t * 6.2) * 0.018 - Math.max(-0.12, Math.min(0.12, vel.y * 0.004));

      const aspect = fpCam.aspect || 1.6;
      const handSpreadX = Math.min(0.76, Math.max(0.28, aspect * 0.44));
      const shoulderSpreadX = handSpreadX + 0.16;

      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? -1 : 1;
        const h = hooks[i];
        const shoulder = this.tmp.copy(fpCam.pos)
          .addScaledVector(fpCam.right, s * shoulderSpreadX)
          .addScaledVector(fpCam.up, -0.58)
          .addScaledVector(fpCam.fwd, -0.06);

        const elbowBias = this.tmp2.copy(fpCam.right).multiplyScalar(s * 0.65)
          .addScaledVector(fpCam.up, -0.52)
          .addScaledVector(fpCam.fwd, 0.22);

        if (!h || h.state === 'idle') {
          // Smooth neutral hand in CAMERA-LOCAL coordinates so hands stay rock-steady even at 100+ m/s!
          const goalX = s * handSpreadX + this.swayYaw * 0.14 + bobX * s;
          const goalY = -0.44 + this.swayPitch * 0.12 + bobY + Math.sin(t * 2.8 + i * 1.4) * 0.02;
          const goalZ = 1.08;
          const loc = this.fpHandLocal[i];
          if (!this.fpInited) {
            loc.set(goalX, goalY, goalZ);
          } else {
            const k = 1 - Math.exp(-24 * dt);
            loc.x += (goalX - loc.x) * k;
            loc.y += (goalY - loc.y) * k;
            loc.z += (goalZ - loc.z) * k;
            // Clamp in front of camera near-plane so retract -> idle never clips behind view!
            if (loc.z < 0.48) loc.z = 0.48;
          }
          const handWorld = this.tmp3.copy(fpCam.pos)
            .addScaledVector(fpCam.right, loc.x)
            .addScaledVector(fpCam.up, loc.y)
            .addScaledVector(fpCam.fwd, loc.z);
          this.arms[i].update(shoulder, handWorld, elbowBias, { state: 'idle', len: 1.0 }, dt, t, true);
        } else {
          // Track active tip in camera-local space so finishing a retract glides cleanly into rest pose!
          const rel = this.tmp3.copy(h.tip).sub(fpCam.pos);
          this.fpHandLocal[i].set(
            Math.max(-1.6, Math.min(1.6, rel.dot(fpCam.right))),
            Math.max(-1.2, Math.min(1.2, rel.dot(fpCam.up))),
            Math.max(0.48, Math.min(2.2, rel.dot(fpCam.fwd))),
          );
          this.arms[i].update(shoulder, h.tip, elbowBias, h, dt, t, true);
        }
      }
      this.fpInited = true;
    } else {
      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? 1 : -1;
        const h = hooks[i];
        const shoulder = this.shoulders[i].getWorldPosition(this.tmp);
        const elbowBias = this.tmp2.set(cy * s * 0.82, -0.24, -syaw * s * 0.82);
        if (!h || h.state === 'idle') {
          const wave = Math.sin(t * 4.0 + i * Math.PI) * (0.24 + Math.min(0.32, sp * 0.015));
          const handPos = this.tmp3.copy(shoulder)
            .add(new THREE.Vector3(cy * s * 0.68 + syaw * (0.24 + wave), 0.18 + wave * 0.44, -syaw * s * 0.68 + cy * (0.24 + wave)));
          this.arms[i].update(shoulder, handPos, elbowBias, { state: 'idle', len: 0.9 }, dt, t, false);
        } else {
          this.arms[i].update(shoulder, h.tip, elbowBias, h, dt, t, false);
        }
      }
    }
    if (this.trail) {
      if (this.firstPerson || this.stealth) this.trail.setVisible(false);
      else this.trail.update(dt, pos, vel);
    }
  }

  dispose() {
    this.scene.remove(this.root);
    for (const a of this.arms) a.dispose();
    for (const l of this.legs) l.dispose();
    if (this.trail) this.trail.dispose();
    for (const m of this.ownedMats) { activeEnvMats.delete(m); m.dispose(); }
    this.tag.material.map.dispose();
  }
}

export { makeHat };
