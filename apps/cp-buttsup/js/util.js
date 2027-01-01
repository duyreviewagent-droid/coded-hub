// Shared helpers: scalar maths, a small deterministic RNG and gradient noise (ported from Util.swift).

export const smoothstep = (e0, e1, x) => { const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1); return t * t * (3 - 2 * t); };
export const mixf = (a, b, t) => a + (b - a) * t;
export const clampf = (x, a, b) => Math.min(Math.max(x, a), b);
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The playground's dimensions. The wall's playing face is z = 0; the court runs toward +z. */
export const W = { wallHalf: 6, wallH: 3.6, lineY: 0.8, serveZ: 5, backZ: 13, fenceZ: 22, fenceX: 15.5 };

/** splitmix64, exactly as RNG in Util.swift, so seeded content (trees, bags, sounds) matches the Mac app. */
export class RNG {
  constructor(seed) { this.s = BigInt.asUintN(64, BigInt(Math.floor(Number(seed)) || 0)); }
  next() {
    this.s = BigInt.asUintN(64, this.s + 0x9E3779B97F4A7C15n);
    let z = this.s;
    z = BigInt.asUintN(64, (z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n);
    z = BigInt.asUintN(64, (z ^ (z >> 27n)) * 0x94D049BB133111EBn);
    return z ^ (z >> 31n);
  }
  float() { return Number(this.next() >> 40n) / 16777216; }
  range(a, b) { return a + (b - a) * this.float(); }
  chance(p) { return this.float() < p; }
  int(n) { return Number(this.next() % BigInt(n)); }
}

function hash(x, y, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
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

export const Noise = {
  perlin(x, y, seed = 1) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = fade(xf), v = fade(yf);
    const a = grad(hash(xi, yi, seed), xf, yf);
    const b = grad(hash(xi + 1, yi, seed), xf - 1, yf);
    const c = grad(hash(xi, yi + 1, seed), xf, yf - 1);
    const d = grad(hash(xi + 1, yi + 1, seed), xf - 1, yf - 1);
    return mixf(mixf(a, b, u), mixf(c, d, u), v) * 0.75;
  },
  fbm(x, y, octaves, seed = 1) {
    let sum = 0, amp = 1, f = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * Noise.perlin(x * f, y * f, seed + i * 17);
      norm += amp; amp *= 0.5; f *= 2.03;
    }
    return sum / norm;
  },
  tperlin(x, y, period, seed = 1) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const wrap = (a) => { const m = a % period; return m < 0 ? m + period : m; };
    const ix = wrap(xi), iy = wrap(yi), ix1 = wrap(ix + 1), iy1 = wrap(iy + 1);
    const u = fade(xf), v = fade(yf);
    const a = grad(hash(ix, iy, seed), xf, yf);
    const b = grad(hash(ix1, iy, seed), xf - 1, yf);
    const c = grad(hash(ix, iy1, seed), xf, yf - 1);
    const d = grad(hash(ix1, iy1, seed), xf - 1, yf - 1);
    return mixf(mixf(a, b, u), mixf(c, d, u), v) * 0.75;
  },
  /** Tileable fBm over u, v in 0..1. */
  tfbm(u, v, freq, octaves, seed = 1, gain = 0.5) {
    let sum = 0, amp = 1, norm = 0, f = freq;
    for (let i = 0; i < octaves; i++) {
      sum += amp * Noise.tperlin(u * f, v * f, f, seed + i * 17);
      norm += amp; amp *= gain; f *= 2;
    }
    return sum / norm;
  },
  cell(x, y, seed = 7) { return (hash(x | 0, y | 0, seed) & 0xFFFF) / 65535; },
};
