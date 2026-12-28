import * as THREE from 'three';

// =========================================================================
// Sculpting toolkit: shapes are described as blended distance fields and meshed once
// (surface nets), so clay parts melt together with no visible seams between them.
// Every result is a plain shared BufferGeometry: one draw call, zero per-frame cost.
// =========================================================================

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
// Capsule whose radius tapers from ra (at a) to rb (at b)
const cap = (x, y, z, a, b, ra, rb) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = clamp01((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
};
const ell = (x, y, z, c, r) => {
  const px = x - c[0], py = y - c[1], pz = z - c[2];
  const k0 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
  const k1 = Math.hypot(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2]));
  return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : k0 * (k0 - 1) / k1;
};

export function meshField(f, min, max, h) {
  const n = [0, 1, 2].map(i => Math.ceil((max[i] - min[i]) / h) + 1);
  const [nx, ny, nz] = n;
  const at = (i, j, k) => i + nx * (j + ny * k);
  const val = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    val[at(i, j, k)] = f(min[0] + i * h, min[1] + j * h, min[2] + k * h);
  }
  const vid = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [], nor = [], uv = [], idx = [];
  const e = h * 0.5;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, sx = 0, sy = 0, sz = 0;
    const edge = (ax, ay, az, bx, by, bz) => {
      const va = val[at(i + ax, j + ay, k + az)], vb = val[at(i + bx, j + by, k + bz)];
      if ((va < 0) === (vb < 0)) return;
      const t = va / (va - vb);
      sx += ax + (bx - ax) * t; sy += ay + (by - ay) * t; sz += az + (bz - az) * t; c++;
    };
    edge(0, 0, 0, 1, 0, 0); edge(0, 1, 0, 1, 1, 0); edge(0, 0, 1, 1, 0, 1); edge(0, 1, 1, 1, 1, 1);
    edge(0, 0, 0, 0, 1, 0); edge(1, 0, 0, 1, 1, 0); edge(0, 0, 1, 0, 1, 1); edge(1, 0, 1, 1, 1, 1);
    edge(0, 0, 0, 0, 0, 1); edge(1, 0, 0, 1, 0, 1); edge(0, 1, 0, 0, 1, 1); edge(1, 1, 0, 1, 1, 1);
    if (!c) continue;
    let x = min[0] + (i + sx / c) * h, y = min[1] + (j + sy / c) * h, z = min[2] + (k + sz / c) * h;
    let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
    const gl = Math.hypot(gx, gy, gz) || 1;
    gx /= gl; gy /= gl; gz /= gl;
    const d = f(x, y, z); // settle the vertex exactly onto the surface
    x -= gx * d; y -= gy * d; z -= gz * d;
    vid[at(i, j, k)] = pos.length / 3;
    pos.push(x, y, z); nor.push(gx, gy, gz); uv.push(x * 1.3 + z * 0.6, y * 1.3 + z * 0.6);
  }
  const quad = (a, b, c, d, flip) => {
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = val[at(i, j, k)] < 0;
    if (s !== (val[at(i + 1, j, k)] < 0)) quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], !s);
    if (s !== (val[at(i, j + 1, k)] < 0)) quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], !s);
    if (s !== (val[at(i, j, k + 1)] < 0)) quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], !s);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

// Relaxed open hand: +Z fingertips, +Y back of hand, thumb toward `side`
const handGeos = {};
export function getHandGeo(side) {
  if (handGeos[side]) return handGeos[side];
  const fingers = [-1, 0, 1].map(f => [
    [f * 0.056, 0.004, 0.075],
    [f * 0.082, 0.004, 0.150 - Math.abs(f) * 0.008],
    [f * 0.096, -0.026, 0.222 - Math.abs(f) * 0.022],
  ]);
  handGeos[side] = meshField((x, y, z) => {
    let d = cap(x, y, z, [0, 0, -0.13], [0, 0, -0.02], 0.080, 0.080);
    d = smin(d, ell(x, y, z, [0, 0, 0.018], [0.118, 0.076, 0.118]), 0.05);
    for (const [a, b, c] of fingers) {
      d = smin(d, cap(x, y, z, a, b, 0.037, 0.036), 0.030);
      d = smin(d, cap(x, y, z, b, c, 0.036, 0.042), 0.012);
    }
    const s = x * side;
    d = smin(d, cap(s, y, z, [0.060, -0.004, -0.020], [0.132, -0.010, 0.036], 0.044, 0.038), 0.036);
    return smin(d, cap(s, y, z, [0.132, -0.010, 0.036], [0.164, -0.024, 0.088], 0.038, 0.043), 0.012);
  }, [-0.24, -0.14, -0.24], [0.24, 0.14, 0.30], 0.0125);
  return handGeos[side];
}

// Gooey grab: splayed fingers, webbing, drips and flung droplets, flattened onto a surface facing +Z
let splatGeo = null;
export function getSplatGeo() {
  if (splatGeo) return splatGeo;
  const angles = [-1.30, -0.62, 0.0, 0.60, 1.26];
  const lens = [0.48, 0.63, 0.70, 0.62, 0.46];
  const fingers = angles.map((a, i) => {
    const s = Math.sin(a), c = Math.cos(a), l = lens[i];
    return [[s * 0.18, c * 0.18, 0], [s * l * 0.78, c * l * 0.78, 0], [s * l, c * l, 0]];
  });
  const drips = [[-0.24, -0.46, 0.055], [-0.04, -0.66, 0.070], [0.19, -0.40, 0.050]];
  const drops = [[-0.70, 0.40, 0.070], [0.74, 0.33, 0.062], [0.27, 0.86, 0.055], [-0.42, -0.42, 0.058], [0.46, -0.30, 0.064], [-0.33, 0.80, 0.045]];
  splatGeo = meshField((x, y, zz) => {
    const z = zz * 1.55;
    let d = ell(x, y, z, [0, 0, 0], [0.33, 0.31, 0.13]);
    d = smin(d, ell(x, y, z, [0, 0, 0.08], [0.17, 0.17, 0.17]), 0.14);
    for (const [a, b, c] of fingers) {
      d = smin(d, cap(x, y, z, a, b, 0.115, 0.078), 0.10);
      d = smin(d, cap(x, y, z, b, c, 0.080, 0.112), 0.05);
    }
    for (const [dx, dy, r] of drips) {
      d = smin(d, cap(x, y, z, [dx * 0.8, -0.16, 0], [dx, dy, 0], 0.085, r * 0.72), 0.09);
      d = smin(d, ell(x, y, z, [dx, dy, 0], [r, r * 1.25, r]), 0.04);
    }
    for (const [dx, dy, r] of drops) d = Math.min(d, ell(x, y, z, [dx, dy, 0], [r, r, r]));
    return d;
  }, [-0.90, -0.84, -0.14], [0.90, 1.00, 0.26], 0.025);
  return splatGeo;
}

// Rubber duck: body, neck, head, upturned tail and wings as one smooth vinyl shape
let duckGeo = null;
export function getDuckGeo() {
  if (duckGeo) return duckGeo;
  duckGeo = meshField((x, y, z) => {
    const s = Math.abs(x);
    let d = ell(x, y, z, [0, 0.085, -0.02], [0.275, 0.165, 0.335]);
    d = smin(d, cap(x, y, z, [0, 0.12, -0.24], [0, 0.265, -0.395], 0.10, 0.030), 0.10);
    d = smin(d, ell(x, y, z, [0, 0.375, 0.105], [0.200, 0.190, 0.195]), 0.075);
    d = smin(d, ell(s, y, z, [0.255, 0.120, -0.05], [0.060, 0.090, 0.180]), 0.030);
    return smin(d, cap(s, y, z, [0.275, 0.140, -0.13], [0.290, 0.205, -0.235], 0.045, 0.024), 0.040);
  }, [-0.38, -0.12, -0.46], [0.38, 0.60, 0.36], 0.021);
  return duckGeo;
}
