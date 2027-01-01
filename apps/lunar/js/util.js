// Math helpers + noise (ported from Noise.swift; hash functions are bit-exact 32-bit ports)
export const clamp01 = x => Math.min(Math.max(x, 0), 1);
export const clampf = (x, a, b) => Math.min(Math.max(x, a), b);
export function smoothstep(a, b, x) { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
export const mixf = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const approach = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
export const randf = (a, b) => a + Math.random() * (b - a);
export const randi = n => Math.floor(Math.random() * n);
export function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}
export const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// 64-bit helpers on (hi, lo) uint32 pairs, for a bit-exact port of the Swift splitmix64 RNG
function mulhiu(a, b) {
  const a0 = a & 0xffff, a1 = a >>> 16, b0 = b & 0xffff, b1 = b >>> 16;
  const t = a0 * b0;
  const m1 = a1 * b0 + (t >>> 16);
  const m2 = a0 * b1 + (m1 & 0xffff);
  return (a1 * b1 + Math.floor(m1 / 65536) + Math.floor(m2 / 65536)) >>> 0;
}
function mul64(ah, al, bh, bl) { // low 64 bits of a*b -> [hi, lo]
  return [(mulhiu(al, bl) + Math.imul(al, bh) + Math.imul(ah, bl)) >>> 0, Math.imul(al, bl) >>> 0];
}
function add64(ah, al, bh, bl) { const lo = al + bl; return [(ah + bh + (lo > 0xffffffff ? 1 : 0)) >>> 0, lo >>> 0]; }
const GH = 0x9E3779B9, GL = 0x7F4A7C15;

/** Deterministic PRNG: exact port of Noise.swift's 64-bit splitmix (same seeds give the same world as the Mac app). */
export class RNG {
  constructor(seed) {
    seed = Math.max(0, Math.floor(seed));
    const sh = Math.floor(seed / 4294967296) >>> 0, sl = seed >>> 0;
    const [mh, ml] = mul64(sh, sl, GH, GL);
    [this.h, this.l] = add64(mh, ml, 0x14057B7E, 0xF767814F);
  }
  /** returns [hi, lo] of the next 64-bit output */
  next64() {
    [this.h, this.l] = add64(this.h, this.l, GH, GL);
    let h = this.h, l = this.l;
    // z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9
    [h, l] = mul64(h ^ (h >>> 30), (l ^ ((l >>> 30) | (h << 2))) >>> 0, 0xBF58476D, 0x1CE4E5B9);
    // z = (z ^ (z >> 27)) * 0x94D049BB133111EB
    [h, l] = mul64(h ^ (h >>> 27), (l ^ ((l >>> 27) | (h << 5))) >>> 0, 0x94D049BB, 0x133111EB);
    // z ^ (z >> 31)
    return [(h ^ (h >>> 31)) >>> 0, (l ^ ((l >>> 31) | (h << 1))) >>> 0];
  }
  next() { return this.next64()[0]; }
  float() { return (this.next64()[0] >>> 8) / 16777216; }
  range(a, b) { return a + (b - a) * this.float(); }
  int(n) {
    n = Math.max(n, 1);
    const [h, l] = this.next64();
    return ((h % n) * (4294967296 % n) + (l % n)) % n;
  }
  chance(p) { return this.float() < p; }
}

export function hash2(x, y, seed = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) >>> 0;
  h = Math.imul((h ^ (h >>> 13)) >>> 0, 1274126177) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return (h & 0xFFFFFF) / 0xFFFFFF;
}
export function hash3(x, y, z) {
  return hash2((Math.imul(x | 0, 7919) + Math.imul(z | 0, 104729)) | 0, y, Math.imul(z | 0, 31) | 0);
}

export function valueNoise(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x, y, octaves = 5, seed = 0) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x * f, y * f, (seed + o * 31) | 0);
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return sum / norm;
}

export function tileNoise(x, y, px, py, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const w = (v, p) => ((v % p) + p) % p;
  const x0 = w(xi, px), x1 = w(xi + 1, px), y0 = w(yi, py), y1 = w(yi + 1, py);
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function tileFbm(u, v, fx, fy, octaves, seed) {
  let sum = 0, amp = 0.5, norm = 0, px = fx, py = fy;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tileNoise(u * px, v * py, px, py, (seed + o * 17) | 0);
    norm += amp; amp *= 0.5; px *= 2; py *= 2;
  }
  return sum / norm;
}

// small vec3 helpers on arrays
export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
export const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len3 = a => Math.hypot(a[0], a[1], a[2]);
export const norm3 = a => { const l = len3(a); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; };
export const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
