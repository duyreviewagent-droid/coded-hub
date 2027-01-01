// Scalar helpers, deterministic RNG and gradient noise (ported from Util.swift).

export const smoothstep = (e0, e1, x) => { let t = (x - e0) / (e1 - e0); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
export const mixf = (a, b, t) => a + (b - a) * t;
export const clampf = (x, a, b) => (x < a ? a : x > b ? b : x);

// Street frame constants (World.swift / Models.swift)
export const grade = 30 * Math.PI / 180;
export const blockLen = 60;
export const interLen = 12;
export const roadHalf = 7;
export const walkOuter = 11;
export const curbH = 0.15;
export const humpA = 0.38;
export const laneX = [-5.25, -1.75, 1.75, 5.25];

export function humpHeight(zl) {
  if (!(zl <= 0 && zl >= -interLen)) return 0;
  const t = -zl / interLen;
  return humpA * (1 - Math.cos(2 * Math.PI * t)) * 0.5;
}
export function onWalk(x, zl) { return Math.abs(x) > roadHalf && !(zl < -2.5 && zl > -9.5); }

/** Small fast seeded RNG (sfc32-ish), API like the Swift RNG. */
export class RNG {
  constructor(seed) {
    seed = (seed >>> 0) || 1;
    this.a = seed ^ 0x9E3779B9; this.b = Math.imul(seed, 0x85EBCA6B) ^ 0x243F6A88; this.c = Math.imul(seed ^ (seed >>> 15), 0xC2B2AE35) | 1; this.d = 1;
    for (let i = 0; i < 12; i++) this.next();
  }
  next() {
    let { a, b, c, d } = this;
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (a + b | 0) + d | 0;
    d = d + 1 | 0;
    a = b ^ b >>> 9;
    b = c + (c << 3) | 0;
    c = (c << 21 | c >>> 11);
    c = c + t | 0;
    this.a = a; this.b = b; this.c = c; this.d = d;
    return t >>> 0;
  }
  float() { return this.next() / 4294967296; }
  range(a, b) { return a + (b - a) * this.float(); }
  chance(p) { return this.float() < p; }
  int(n) { return this.next() % n; }
  pick(arr) { return arr[this.int(arr.length)]; }
}

export function hashSeed(a, b) {
  let h = Math.imul(a | 0, 0x9E3779B1) ^ Math.imul(b | 0, 0x85EBCA77);
  h = Math.imul(h ^ (h >>> 16), 0x7FEB352D);
  h = Math.imul(h ^ (h >>> 15), 0x846CA68B);
  return (h ^ (h >>> 16)) >>> 0;
}

// ---- Gradient noise ----
export function nhash(x, y, seed) {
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
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);

export function perlin(x, y, seed = 1) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = fade(xf), v = fade(yf);
  const a = grad(nhash(xi, yi, seed), xf, yf);
  const b = grad(nhash(xi + 1, yi, seed), xf - 1, yf);
  const c = grad(nhash(xi, yi + 1, seed), xf, yf - 1);
  const d = grad(nhash(xi + 1, yi + 1, seed), xf - 1, yf - 1);
  const ab = a + (b - a) * u, cd = c + (d - c) * u;
  return (ab + (cd - ab) * v) * 0.75;
}
export function fbm(x, y, octaves, seed = 1) {
  let sum = 0, amp = 1, f = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * perlin(x * f, y * f, (seed + i * 17) | 0);
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return sum / norm;
}
const wrap = (a, p) => { const m = a % p; return m < 0 ? m + p : m; };
export function tperlin(x, y, period, seed = 1) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const ix = wrap(xi, period), iy = wrap(yi, period);
  const ix1 = wrap(ix + 1, period), iy1 = wrap(iy + 1, period);
  const u = fade(xf), v = fade(yf);
  const a = grad(nhash(ix, iy, seed), xf, yf);
  const b = grad(nhash(ix1, iy, seed), xf - 1, yf);
  const c = grad(nhash(ix, iy1, seed), xf, yf - 1);
  const d = grad(nhash(ix1, iy1, seed), xf - 1, yf - 1);
  const ab = a + (b - a) * u, cd = c + (d - c) * u;
  return (ab + (cd - ab) * v) * 0.75;
}
export function tfbm(u, v, freq, octaves, seed = 1, gain = 0.5) {
  let sum = 0, amp = 1, norm = 0, f = freq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * tperlin(u * f, v * f, f, (seed + i * 17) | 0);
    norm += amp; amp *= gain; f *= 2;
  }
  return sum / norm;
}
export function cell(x, y, seed = 7) { return (nhash(x | 0, y | 0, seed) & 0xFFFF) / 65535; }

export function grouped(v) { return Math.round(v).toLocaleString('en-US'); }
