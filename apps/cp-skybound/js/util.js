// Scalar helpers, deterministic RNG and gradient noise (ported from Util.swift).

export function smoothstep(e0, e1, x) {
  let t = (x - e0) / (e1 - e0);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}
export const mixf = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const len2 = (x, y) => Math.sqrt(x * x + y * y);
export const dist2 = (ax, ay, bx, by) => Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
export const dist3 = (a, b) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);

/** Deterministic RNG: the exact splitmix64 of Util.swift (shared with mesh.js), so every seeded layout matches the Mac. */
export { RNG64 as RNG } from './mesh.js';

// ---- Gradient noise (bit-exact port of the Swift hash so maps match the original) ----
function hash(x, y, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
function grad(h, x, y) {
  switch (h & 7) {
    case 0: return x + y;
    case 1: return -x + y;
    case 2: return x - y;
    case 3: return -x - y;
    case 4: return x * 1.4;
    case 5: return -x * 1.4;
    case 6: return y * 1.4;
    default: return -y * 1.4;
  }
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export function perlin(x, y, seed = 1) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const ix = xi | 0, iy = yi | 0;
  const u = fade(xf), v = fade(yf);
  const a = grad(hash(ix, iy, seed), xf, yf);
  const b = grad(hash((ix + 1) | 0, iy, seed), xf - 1, yf);
  const c = grad(hash(ix, (iy + 1) | 0, seed), xf, yf - 1);
  const d = grad(hash((ix + 1) | 0, (iy + 1) | 0, seed), xf - 1, yf - 1);
  const ab = a + (b - a) * u, cd = c + (d - c) * u;
  return (ab + (cd - ab) * v) * 0.75;
}

export function fbm(x, y, octaves, seed = 1) {
  let sum = 0, amp = 1, f = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * perlin(x * f, y * f, (seed + i * 17) | 0);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

export function ridged(x, y, octaves, seed = 1) {
  let sum = 0, amp = 0.55, f = 1, weight = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(perlin(x * f, y * f, (seed + i * 31) | 0) * 1.3);
    n = Math.max(n, 0);
    n *= n;
    n *= weight;
    weight = clamp(n * 1.8, 0, 1);
    sum += n * amp;
    f *= 2.05;
    amp *= 0.5;
  }
  return sum;
}

// ---- Double-precision quaternion helpers for the flight model: q = [x, y, z, w] ----
export const Q = {
  axisAngle(ax, ay, az, angle) {
    const s = Math.sin(angle / 2);
    return [ax * s, ay * s, az * s, Math.cos(angle / 2)];
  },
  mul(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
  },
  norm(q) {
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  },
  inv(q) { return [-q[0], -q[1], -q[2], q[3]]; },
  act(q, v) {
    const [x, y, z, w] = q;
    const vx = v[0], vy = v[1], vz = v[2];
    const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
    return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
  },
};

export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]),
  norm: (a) => { const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  dist: (a, b) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2),
};

export function fmtInt(n) { return Math.round(n).toLocaleString('en-US'); }
export function pad3(n) { return String(Math.round(n) % 360).padStart(3, '0'); }
export function capitalized(s) { return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()); }
