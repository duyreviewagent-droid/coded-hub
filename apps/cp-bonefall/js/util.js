// Scalar + vector helpers, deterministic RNG (splitmix64 on 32-bit halves) and gradient noise.

export const smoothstep = (e0, e1, x) => { let t = (x - e0) / (e1 - e0); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
export const mixf = (a, b, t) => a + (b - a) * t;
export const clampf = (x, a, b) => (x < a ? a : x > b ? b : x);

// ---- small vec3 helpers on plain arrays
export const V = (x = 0, y = 0, z = 0) => [x, y, z];
export const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vmul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const vlen = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const vlen2 = (a) => a[0] * a[0] + a[1] * a[1] + a[2] * a[2];
export const vnorm = (a) => { const l = vlen(a); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; };
export const vmix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const vneg = (a) => [-a[0], -a[1], -a[2]];

// ---- 64-bit helpers (hi, lo as uint32)
function mul64(ah, al, bh, bl) {
  const a0 = al & 0xffff, a1 = al >>> 16, a2 = ah & 0xffff, a3 = ah >>> 16;
  const b0 = bl & 0xffff, b1 = bl >>> 16, b2 = bh & 0xffff, b3 = bh >>> 16;
  const r0 = a0 * b0;
  const r1 = a1 * b0 + a0 * b1;
  const r2 = a2 * b0 + a1 * b1 + a0 * b2;
  const r3 = a3 * b0 + a2 * b1 + a1 * b2 + a0 * b3;
  const w0 = r0 % 65536; let c = Math.floor(r0 / 65536);
  const t1 = r1 + c; const w1 = t1 % 65536; c = Math.floor(t1 / 65536);
  const t2 = r2 + c; const w2 = t2 % 65536; c = Math.floor(t2 / 65536);
  const t3 = r3 + c; const w3 = t3 % 65536;
  return [((w3 << 16) | w2) >>> 0, ((w1 << 16) | w0) >>> 0];
}
const TWO32 = 4294967296;
export function u64(n) { // non-negative integer (< 2^53) to [hi, lo]
  return [Math.floor(n / TWO32) >>> 0, (n % TWO32) >>> 0];
}
export function add64(a, b) {
  const lo = a[1] + b[1];
  return [(a[0] + b[0] + (lo >= TWO32 ? 1 : 0)) >>> 0, lo >>> 0];
}
export function mod64(a, n) { return ((a[0] % n) * (TWO32 % n) + (a[1] % n)) % n; }

export class RNG {
  constructor(seed) {
    const s = Array.isArray(seed) ? seed : u64(Math.floor(seed));
    this.hi = s[0] >>> 0; this.lo = s[1] >>> 0;
  }
  next() {
    // s += golden
    const lo = this.lo + 0x7F4A7C15;
    this.hi = (this.hi + 0x9E3779B9 + (lo >= TWO32 ? 1 : 0)) >>> 0;
    this.lo = lo >>> 0;
    let h = this.hi, l = this.lo;
    // z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9
    let xl = (l >>> 30) | (h << 2), xh = h >>> 30;
    [h, l] = mul64((h ^ xh) >>> 0, (l ^ xl) >>> 0, 0xBF58476D, 0x1CE4E5B9);
    xl = (l >>> 27) | (h << 5); xh = h >>> 27;
    [h, l] = mul64((h ^ xh) >>> 0, (l ^ xl) >>> 0, 0x94D049BB, 0x133111EB);
    xl = (l >>> 31) | (h << 1); xh = h >>> 31;
    return [(h ^ xh) >>> 0, (l ^ xl) >>> 0];
  }
  float() { return (this.next()[0] >>> 8) / 16777216; }
  range(a, b) { return a + (b - a) * this.float(); }
  chance(p) { return this.float() < p; }
  int(n) { return mod64(this.next(), n); }
}

// ---- gradient noise (matches the Swift Int32 / UInt32 wrapping)
export function hash(x, y, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h >>>= 0;
  h = Math.imul((h ^ (h >>> 13)) >>> 0, 1274126177) >>> 0;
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
  return mixf(mixf(a, b, u), mixf(c, d, u), v) * 0.75;
}
export function fbm(x, y, octaves, seed = 1) {
  let sum = 0, amp = 1, f = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * perlin(x * f, y * f, (seed + i * 17) | 0);
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return sum / norm;
}
export function ridged(x, y, octaves, seed = 1) {
  let sum = 0, amp = 0.55, f = 1, weight = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(perlin(x * f, y * f, (seed + i * 31) | 0) * 1.3);
    n = Math.max(n, 0); n *= n; n *= weight;
    weight = clampf(n * 1.8, 0, 1);
    sum += n * amp; f *= 2.05; amp *= 0.5;
  }
  return sum;
}
const wrap = (a, p) => { const m = a % p; return m < 0 ? m + p : m; };
export function tperlin(x, y, period, seed = 1) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const ix = wrap(xi | 0, period), iy = wrap(yi | 0, period);
  const ix1 = wrap(ix + 1, period), iy1 = wrap(iy + 1, period);
  const u = fade(xf), v = fade(yf);
  const a = grad(hash(ix, iy, seed), xf, yf);
  const b = grad(hash(ix1, iy, seed), xf - 1, yf);
  const c = grad(hash(ix, iy1, seed), xf, yf - 1);
  const d = grad(hash(ix1, iy1, seed), xf - 1, yf - 1);
  return mixf(mixf(a, b, u), mixf(c, d, u), v) * 0.75;
}
export function tfbm(u, v, freq, octaves, seed = 1, gain = 0.5) {
  let sum = 0, amp = 1, norm = 0, f = freq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * tperlin(u * f, v * f, f, (seed + i * 17) | 0);
    norm += amp; amp *= gain; f *= 2;
  }
  return sum / norm;
}
export const cell = (x, y, seed = 7) => (hash(x | 0, y | 0, seed) & 0xffff) / 65535;

// ---- formatting
export const grouped = (v) => Math.trunc(v).toLocaleString('en-US');
export const money = (v) => '$' + grouped(v);
export const fmtG = (x) => String(+x.toFixed(6)); // like %g for our multipliers

// ---- canvas pixel image (per-pixel fn returning [r,g,b,a] 0..1)
export function pixelCanvas(w, h, f) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = f(x, y);
      const i = (y * w + x) * 4;
      d[i] = clampf(p[0], 0, 1) * 255; d[i + 1] = clampf(p[1], 0, 1) * 255; d[i + 2] = clampf(p[2], 0, 1) * 255;
      d[i + 3] = clampf(p[3] === undefined ? 1 : p[3], 0, 1) * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function softDotCanvas(size = 64, hardness = 0) {
  return pixelCanvas(size, size, (x, y) => {
    const dx = (x + 0.5) / size * 2 - 1, dy = (y + 0.5) / size * 2 - 1;
    let a = clampf(1 - Math.sqrt(dx * dx + dy * dy), 0, 1);
    a = Math.pow(a, 1.6 - hardness);
    return [1, 1, 1, a];
  });
}
