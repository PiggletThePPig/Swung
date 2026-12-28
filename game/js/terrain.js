import * as THREE from 'three';

// =========================================================================
// Sculpted island parts, all in unit space and shared by every chunk.
// The solid shape used for grabbing and landing (getTerracedBounds in level.js) is:
//   turf  = flat-topped disc, radius 1, y -0.5..0.5
//   cliff = lower half of an ellipsoid, radius 1 at y=0 down to y=-1
// These meshes follow that shape closely, so what you see is what you can grab.
// =========================================================================

function rng(a) {
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Builds a closed ring-by-ring shell. rings: [{ pts: [[x,y,z]...], shade }]
function shell(rings, topCenter, botCenter) {
  const pos = [], col = [], n = rings[0].pts.length;
  const tri = (a, b, c, s) => {
    pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) col.push(s[0], s[1], s[2]);
  };
  const first = rings[0], last = rings[rings.length - 1];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (topCenter) tri(topCenter, first.pts[j], first.pts[i], first.shade(i));
    for (let r = 0; r < rings.length - 1; r++) {
      const a = rings[r].pts, b = rings[r + 1].pts, s = rings[r + 1].shade(i);
      tri(a[i], a[j], b[i], s);
      tri(a[j], b[j], b[i], s);
    }
    if (botCenter) tri(botCenter, last.pts[i], last.pts[j], last.shade(i));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals(); // unindexed: crisp hand-cut facets
  return geo;
}

const VARIANTS = 6;
const turfs = [], cliffs = [], rocks = [], rockCaps = [];

function buildTurf(v) {
  const rnd = rng(5100 + v * 977), N = 30;
  const rim = [], drip = [];
  const p1 = rnd() * 6.28, p2 = rnd() * 6.28;
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2;
    rim.push(0.985 + 0.015 * Math.sin(a * 3 + p1));
    drip.push(-0.20 - 0.34 * Math.pow(0.5 + 0.5 * Math.sin(a * 5 + p2 + Math.sin(a * 2 + p1)), 1.4) - rnd() * 0.12);
  }
  const ring = (r, y) => rim.map((m, i) => {
    const a = i / N * Math.PI * 2;
    return [Math.cos(a) * m * r, typeof y === 'function' ? y(i) : y, Math.sin(a) * m * r];
  });
  const flat = s => () => [s, s, s];
  return shell([
    { pts: ring(0.90, 0.5), shade: flat(1) },
    { pts: ring(0.975, 0.45), shade: flat(1.10) },
    { pts: ring(1.0, 0.26), shade: flat(0.95) },
    { pts: ring(0.985, i => drip[i]), shade: flat(0.80) },
    { pts: ring(0.86, i => drip[i] + 0.10), shade: flat(0.52) },
  ], [0, 0.5, 0], [0, -0.1, 0]);
}

function buildCliff(v) {
  const rnd = rng(7700 + v * 1291), N = 13;
  // Chunky crags: each column gets its own depth, ledge height and tip, so no band runs right round
  const cols = [];
  for (let i = 0; i < N; i++) {
    const proud = (i + v) % 3 !== 0;
    cols.push({
      a: (i + (rnd() - 0.5) * 0.55) / N * Math.PI * 2,
      out: proud ? 1.0 + rnd() * 0.075 : 0.87 + rnd() * 0.05,
      ledge: -0.20 - rnd() * 0.26,
      knee: -0.60 - rnd() * 0.20,
      tint: 0.92 + rnd() * 0.16,
    });
  }
  const R = y => Math.sqrt(Math.max(0, 1 - Math.min(0, y) ** 2));
  const ring = (yOf, kOf, light) => ({
    pts: cols.map((c, i) => { const y = yOf(c, i), k = R(y) * kOf(c, i); return [Math.cos(c.a) * k, y, Math.sin(c.a) * k]; }),
    // Sunlit peach near the turf, cooler and deeper toward the underside
    shade: i => { const l = light * cols[i].tint; return [l, l * (0.99 - (1 - light) * 0.10), l * (0.98 + (1 - light) * 0.06)]; },
  });
  const tip = [(rnd() - 0.5) * 0.16, -1.03, (rnd() - 0.5) * 0.16];
  return shell([
    ring(() => 0.16, c => c.out * 0.98, 1),
    ring(() => -0.04, c => c.out, 0.84),
    ring(c => c.ledge, c => c.out * 1.045, 1.10),
    ring(c => c.ledge - 0.09, c => c.out * 0.965, 0.92),
    ring(c => c.knee, c => c.out * 1.05, 1.0),
    ring(c => c.knee - 0.08, c => c.out * 0.94, 0.80),
    ring((c, i) => -0.92 - (i % 2) * 0.04, c => c.out, 0.86),
  ], [0, 0.16, 0], tip);
}

function buildRock(v) {
  const rnd = rng(9001 + v * 1337);
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position, p = new THREE.Vector3(), col = [];
  // Slice flat planes off a ball: big readable facets, always close to the solid ellipsoid
  const cuts = [];
  for (let i = 0; i < 13; i++) {
    cuts.push([new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), 0.86 + rnd() * 0.08]);
  }
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).normalize().multiplyScalar(1.05);
    for (const [n, d] of cuts) { const over = p.dot(n) - d; if (over > 0) p.addScaledVector(n, -over); }
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const s = 0.90 + nor.getY(i) * 0.14;
    col.push(s, s * 0.98, s);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

// Turf draped over a round boulder, following the same ellipsoid
function buildRockCap(v) {
  const rnd = rng(3300 + v * 611), N = 22, ph = rnd() * 6.28;
  const ring = (y, k, wob) => ({
    pts: Array.from({ length: N }, (_, i) => {
      const a = i / N * Math.PI * 2;
      const yy = y - (wob ? 0.13 * (0.5 + 0.5 * Math.sin(a * 5 + ph)) + rnd() * 0.05 : 0);
      const r = Math.sqrt(Math.max(0, 1 - yy * yy)) * k;
      return [Math.cos(a) * r, yy * k, Math.sin(a) * r];
    }),
    shade: () => { const s = wob ? 0.82 : 0.9 + y * 0.12; return [s, s, s]; },
  });
  return shell([ring(0.93, 1.035, false), ring(0.80, 1.045, false), ring(0.60, 1.04, true), ring(0.50, 0.95, true)], [0, 1.03, 0], null);
}

function pool(list, build) {
  if (!list.length) for (let v = 0; v < VARIANTS; v++) list.push(build(v));
  return list;
}
const pick = (list, build, i) => pool(list, build)[Math.abs(Math.floor(i)) % VARIANTS];
export const getTurfGeo = i => pick(turfs, buildTurf, i);
export const getCliffGeo = i => pick(cliffs, buildCliff, i);
export const getRockGeo = i => pick(rocks, buildRock, i);
export const getRockCapGeo = i => pick(rockCaps, buildRockCap, i);

// Curved grass clump: five bent blades fanned around a centre, base at y=0, about 1 unit tall
let tuft = null;
export function getTuftGeo() {
  if (tuft) return tuft;
  const pos = [], col = [], rnd = rng(42);
  for (let b = 0; b < 6; b++) {
    const a = b / 6 * Math.PI * 2 + rnd() * 0.5, h = 0.62 + rnd() * 0.42, lean = 0.20 + rnd() * 0.22, w = 0.085;
    const dx = Math.cos(a), dz = Math.sin(a), sx = -dz * w, sz = dx * w;
    const at = (t, k) => { const o = 0.07 + lean * t * t; return [dx * o + sx * k, h * t, dz * o + sz * k]; };
    const L0 = at(0, -1), R0 = at(0, 1), L1 = at(0.55, -0.8), R1 = at(0.55, 0.8), T = at(1, 0);
    for (const [p, q, r, s] of [[L0, R0, L1, 0.70], [R0, R1, L1, 0.78], [L1, R1, T, 1.08]]) {
      pos.push(...p, ...q, ...r); for (let i = 0; i < 3; i++) col.push(s, s, s);
    }
  }
  tuft = new THREE.BufferGeometry();
  tuft.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  tuft.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // Upward normals: blades take the same light as the turf they grow from
  tuft.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return tuft;
}

// Five-petal flower, about 1 unit wide, facing up
let flower = null;
export function getFlowerGeo() {
  if (flower) return flower;
  const pos = [], col = [];
  const disc = (cx, cz, r, y, c) => {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * 6.2832, b = (i + 1) / 6 * 6.2832;
      pos.push(cx, y + 0.05, cz, cx + Math.cos(b) * r, y, cz + Math.sin(b) * r, cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
      for (let k = 0; k < 3; k++) col.push(...c);
    }
  };
  for (let p = 0; p < 5; p++) disc(Math.cos(p * 1.2566) * 0.3, Math.sin(p * 1.2566) * 0.3, 0.22, 0.2, [1, 1, 1]);
  disc(0, 0, 0.17, 0.27, [1, 0.62, 0.12]);
  flower = new THREE.BufferGeometry();
  flower.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  flower.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  flower.computeVertexNormals();
  return flower;
}

export function isSharedTerrainGeo(g) {
  return g === tuft || g === flower || turfs.includes(g) || cliffs.includes(g) || rocks.includes(g) || rockCaps.includes(g);
}
