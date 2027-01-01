// Scalar helpers, deterministic RNG and gradient noise (ported from Util.swift).

export const smoothstep = (e0, e1, x) => { let t = (x - e0) / (e1 - e0); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const rand = (a, b) => a + Math.random() * (b - a);
export const randBool = () => Math.random() < 0.5;
export const pick = a => a[(Math.random() * a.length) | 0];

// 64-bit helpers on (hi, lo) uint32 pairs, so the RNG matches the Mac app's splitmix64 exactly.
function mul32(a, b) {          // full 64-bit product of two uint32 -> [hi, lo]
  const a0 = a & 0xffff, a1 = a >>> 16, b0 = b & 0xffff, b1 = b >>> 16;
  const p00 = a0 * b0, p01 = a0 * b1, p10 = a1 * b0, p11 = a1 * b1;
  const mid = (p00 >>> 16) + (p01 & 0xffff) + (p10 & 0xffff);
  const lo = (((mid & 0xffff) << 16) | (p00 & 0xffff)) >>> 0;
  const hi = (p11 + (p01 >>> 16) + (p10 >>> 16) + Math.floor(mid / 65536)) >>> 0;
  return [hi, lo];
}
function mul64(ah, al, bh, bl) {
  const [h, l] = mul32(al, bl);
  return [(h + Math.imul(ah, bl) + Math.imul(al, bh)) >>> 0, l];
}
function shr64(h, l, n) { return [h >>> n, ((l >>> n) | (h << (32 - n))) >>> 0]; } // 0 < n < 32

/// Deterministic RNG: splitmix64, bit-for-bit the same sequence as Util.swift's RNG.
export class RNG {
  constructor(seed) {
    const n = Math.max(0, Math.floor(Number(seed) || 0));
    this.hi = Math.floor(n / 4294967296) >>> 0;
    this.lo = n >>> 0;
  }
  /// Next 64-bit value as [hi, lo].
  next64() {
    // s &+= 0x9E3779B97F4A7C15
    const lo = this.lo + 0x7F4A7C15;
    this.lo = lo >>> 0;
    this.hi = (this.hi + 0x9E3779B9 + (lo > 0xffffffff ? 1 : 0)) >>> 0;
    let h = this.hi, l = this.lo, sh;
    sh = shr64(h, l, 30); [h, l] = mul64((h ^ sh[0]) >>> 0, (l ^ sh[1]) >>> 0, 0xBF58476D, 0x1CE4E5B9);
    sh = shr64(h, l, 27); [h, l] = mul64((h ^ sh[0]) >>> 0, (l ^ sh[1]) >>> 0, 0x94D049BB, 0x133111EB);
    sh = shr64(h, l, 31);
    return [(h ^ sh[0]) >>> 0, (l ^ sh[1]) >>> 0];
  }
  /// High 32 bits of the next value.
  next() { return this.next64()[0]; }
  float() { return (this.next64()[0] >>> 8) / 16777216; }
  range(a, b) { return a + (b - a) * this.float(); }
  chance(p) { return this.float() < p; }
  int(n) {
    const [h, l] = this.next64();
    return ((h % n) * (4294967296 % n) + (l % n)) % n;
  }
  pick(a) { return a[this.int(a.length)]; }
}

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
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);

export const Noise = {
  hash,
  perlin(x, y, seed = 1) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = fade(xf), v = fade(yf);
    const a = grad(hash(xi, yi, seed), xf, yf);
    const b = grad(hash(xi + 1, yi, seed), xf - 1, yf);
    const c = grad(hash(xi, yi + 1, seed), xf, yf - 1);
    const d = grad(hash(xi + 1, yi + 1, seed), xf - 1, yf - 1);
    return mix(mix(a, b, u), mix(c, d, u), v) * 0.75;
  },
  fbm(x, y, octaves, seed = 1) {
    let sum = 0, amp = 1, f = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * Noise.perlin(x * f, y * f, (seed + i * 17) | 0);
      norm += amp; amp *= 0.5; f *= 2.03;
    }
    return sum / norm;
  },
  ridged(x, y, octaves, seed = 1) {
    let sum = 0, amp = 0.55, f = 1, weight = 1;
    for (let i = 0; i < octaves; i++) {
      let n = 1 - Math.abs(Noise.perlin(x * f, y * f, (seed + i * 31) | 0) * 1.3);
      n = Math.max(n, 0); n *= n; n *= weight;
      weight = clamp(n * 1.8, 0, 1);
      sum += n * amp; f *= 2.05; amp *= 0.5;
    }
    return sum;
  },
  tperlin(x, y, period, seed = 1) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const w = a => ((a % period) + period) % period;
    const ix = w(xi), iy = w(yi), ix1 = w(ix + 1), iy1 = w(iy + 1);
    const u = fade(xf), v = fade(yf);
    const a = grad(hash(ix, iy, seed), xf, yf);
    const b = grad(hash(ix1, iy, seed), xf - 1, yf);
    const c = grad(hash(ix, iy1, seed), xf, yf - 1);
    const d = grad(hash(ix1, iy1, seed), xf - 1, yf - 1);
    return mix(mix(a, b, u), mix(c, d, u), v) * 0.75;
  },
  tfbm(u, v, freq, octaves, seed = 1, gain = 0.5) {
    let sum = 0, amp = 1, norm = 0, f = freq;
    for (let i = 0; i < octaves; i++) {
      sum += amp * Noise.tperlin(u * f, v * f, f, (seed + i * 17) | 0);
      norm += amp; amp *= gain; f *= 2;
    }
    return sum / norm;
  },
  cell(x, y, seed = 7) { return (hash(x | 0, y | 0, seed) & 0xffff) / 65535; },
};

export function softClip(x) { const c = x < -3 ? -3 : x > 3 ? 3 : x; return c * (27 + c * c) / (27 + 9 * c * c); }

export function fmtInt(n) { return Math.round(n).toLocaleString('en-US'); }
