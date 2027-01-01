// All music and sound effects are synthesized in code (port of Audio.swift to WebAudio)
const SR = 44100;
const smoothstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const TWO_PI = Math.PI * 2;
// fast sin(2*pi*x) via table (synthesis loops call it tens of millions of times)
const TN = 8192, TAB = new Float32Array(TN + 1);
for (let i = 0; i <= TN; i++) TAB[i] = Math.sin(TWO_PI * i / TN);
function S(x) { x -= Math.floor(x); const f = x * TN, i = f | 0, fr = f - i; return TAB[i] + (TAB[i + 1] - TAB[i]) * fr; }
const sinf = Math.sin, expf = Math.exp, tanhf = Math.tanh;

class XRand {
  constructor(seed) { this.s = (seed >>> 0) || 0x1234567; }
  next() { let s = this.s; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; this.s = s; return s * (1 / 4294967296); }
  bi() { return this.next() * 2 - 1; }
}
class Biquad {
  constructor(k, f, q) { this.z1 = 0; this.z2 = 0; this.set(k, f, q); }
  set(k, f, q) {
    const w = TWO_PI * Math.min(Math.max(f, 10), SR * 0.45) / SR;
    const cw = Math.cos(w), al = Math.sin(w) / (2 * q);
    const A0 = 1 + al, A1 = -2 * cw, A2 = 1 - al;
    let B0, B1, B2;
    if (k === 'lp') { B0 = (1 - cw) / 2; B1 = 1 - cw; B2 = B0; }
    else if (k === 'bp') { B0 = al; B1 = 0; B2 = -al; }
    else { B0 = (1 + cw) / 2; B1 = -(1 + cw); B2 = B0; }
    this.b0 = B0 / A0; this.b1 = B1 / A0; this.b2 = B2 / A0; this.a1 = A1 / A0; this.a2 = A2 / A0;
  }
  run(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}
const lp = (f, q) => new Biquad('lp', f, q), bp = (f, q) => new Biquad('bp', f, q), hp = (f, q) => new Biquad('hp', f, q);
const N = sec => Math.floor(sec * SR);
const buf = n => new Float32Array(n);

function reverb(x, wet, room = 0.84, damp = 0.3, spread = 0) {
  const n = x.length;
  const out = new Float32Array(n);
  for (const L0 of [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]) {
    const L = L0 + spread, b = new Float32Array(L);
    let i = 0, store = 0;
    for (let k = 0; k < n; k++) {
      const y = b[i];
      store = y * (1 - damp) + store * damp;
      b[i] = x[k] * 0.015 + store * room;
      out[k] += y;
      if (++i === L) i = 0;
    }
  }
  for (const L0 of [556, 441, 341, 225]) {
    const L = L0 + spread, b = new Float32Array(L);
    let i = 0;
    for (let k = 0; k < n; k++) {
      const bv = b[i], y = -out[k] + bv;
      b[i] = out[k] + bv * 0.5;
      out[k] = y;
      if (++i === L) i = 0;
    }
  }
  const res = new Float32Array(n);
  for (let k = 0; k < n; k++) res[k] = x[k] * (1 - wet * 0.4) + out[k] * wet * 2.2;
  return res;
}
function reverbLoop(x, wet, room = 0.84, damp = 0.3, spread = 0) {
  const d = new Float32Array(x.length * 2); d.set(x); d.set(x, x.length);
  return reverb(d, wet, room, damp, spread).slice(x.length);
}
function normalize(x, peak) { let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); if (m > 0) { const g = peak / m; for (let i = 0; i < x.length; i++) x[i] *= g; } return x; }
function normalize2(l, r, peak) { let m = 0; for (const v of l) m = Math.max(m, Math.abs(v)); for (const v of r) m = Math.max(m, Math.abs(v)); if (m > 0) { const g = peak / m; for (let i = 0; i < l.length; i++) { l[i] *= g; r[i] *= g; } } }
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
function addWrapped(b, start, sig, gain = 1) { const n = b.length; for (let i = 0; i < sig.length; i++) b[(start + i) % n] += sig[i] * gain; }
function addAt(b, start, sig, gain = 1) { for (let i = 0; i < sig.length; i++) { const k = start + i; if (k >= 0 && k < b.length) b[k] += sig[i] * gain; } }

export const Synth = {
  wind(sec, seed) {
    const n = N(sec), r = new XRand(seed), l = lp(500, 0.7), b = bp(700, 6), out = buf(n);
    let brown = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, ph = t / sec * TWO_PI;
      if (i % 64 === 0) {
        l.set('lp', 350 + 300 * (0.5 + 0.5 * sinf(ph * 3 + seed % 7)) + 200 * sinf(ph * 7), 0.8);
        b.set('bp', 600 + 300 * sinf(ph * 5 + 1), 8);
      }
      const w = r.bi();
      brown = brown * 0.985 + w * 0.06;
      const gust = 0.55 + 0.45 * (0.5 + 0.5 * sinf(ph * 2 + 0.7)) * (0.6 + 0.4 * sinf(ph * 9));
      out[i] = (l.run(w) * 0.8 + brown * 0.6 + b.run(w) * 0.25 * gust) * gust;
    }
    return normalize(out, 0.8);
  },
  dayMusic() {
    const sec = 48, n = N(sec), L = buf(n), R = buf(n);
    const chords = [[50, 57, 60, 64, 65], [46, 53, 57, 60, 62], [41, 48, 57, 60, 64], [48, 55, 60, 62, 67]];
    chords.forEach((ch, ci) => {
      const start = N(ci * 12), len = N(15);
      ch.forEach((note, ni) => {
        for (let v = 0; v < 2; v++) {
          const f = midi(note) * Math.pow(2, (v === 0 ? -4 : 5) / 1200);
          const pan = v === 0 ? 0.3 : 0.7;
          const sig = buf(len);
          let ph = ni * 0.3;
          const inc = f / SR, amp = note < 52 ? 0.11 : 0.07;
          for (let i = 0; i < len; i++) {
            const t = i / SR;
            const env = smoothstep(0, 3.5, t) * (1 - smoothstep(10.5, 15, t));
            ph += inc; if (ph > 1) ph -= 1;
            sig[i] = (S(ph) + 0.35 * S(2 * ph) + 0.12 * S(3 * ph)) * env * amp;
          }
          addWrapped(L, start, sig, 1 - pan); addWrapped(R, start, sig, pan);
        }
      });
    });
    const r = new XRand(99);
    const scale = [62, 65, 67, 69, 72, 74, 77, 79];
    let t = 1;
    while (t < sec - 0.1) {
      const note = scale[Math.floor(r.next() * scale.length) % scale.length];
      const f = midi(note), len = N(3.5), sig = buf(len);
      for (let i = 0; i < len; i++) {
        const tt = i / SR, env = expf(-tt * 1.6) * Math.min(1, tt * 200), a = f * tt;
        sig[i] = (S(a) + 0.25 * S(2 * a) * expf(-tt * 4) + 0.08 * S(3.01 * a) * expf(-tt * 6)) * env * 0.12;
      }
      const pan = 0.3 + 0.4 * r.next();
      addWrapped(L, N(t), sig, 1 - pan); addWrapped(R, N(t), sig, pan);
      t += 1.4 + r.next() * 2.4;
    }
    const l1 = lp(2400, 0.7), l2 = lp(2400, 0.7);
    for (let i = 0; i < n; i++) { L[i] = l1.run(L[i]); R[i] = l2.run(R[i]); }
    const L2 = reverbLoop(L, 0.45, 0.88), R2 = reverbLoop(R, 0.45, 0.88, 0.3, 23);
    normalize2(L2, R2, 0.7);
    return [L2, R2];
  },
  nightMusic() {
    const sec = 40, n = N(sec), L = buf(n), R = buf(n), r = new XRand(7);
    const drones = [[55, 0.25], [77.78, 0.4], [41.2, 0.18], [110.3, 0.08]];
    const l = lp(600, 0.6), rumble = lp(120, 0.7);
    for (let i = 0; i < n; i++) {
      const t = i / SR, ph = t / sec * TWO_PI;
      let s = 0;
      for (let k = 0; k < 4; k++) {
        const f = drones[k][0], a = drones[k][1];
        const beat = 0.25 * (k + 1) / sec * Math.floor(sec);
        for (let h = 1; h <= 5; h++) s += a / (h * 1.3) * (S(f * h * t) + S((f + beat / 10 + 0.25) * h * t)) * 0.5;
      }
      const swell = 0.6 + 0.4 * sinf(ph * 2);
      const x = l.run(s) * swell + rumble.run(r.bi()) * 0.9;
      L[i] += x; R[i] += x;
    }
    for (const start of [6, 24]) {
      const len = N(10);
      [69, 70, 71.4, 75].forEach((note, j) => {
        const sig = buf(len), f = midi(note);
        let ph = 0;
        for (let i = 0; i < len; i++) {
          const t = i / SR;
          const env = smoothstep(0, 4, t) * (1 - smoothstep(6, 10, t));
          const vib = 1 + 0.004 * sinf(TWO_PI * 5.3 * t + j);
          ph += f * vib / SR; if (ph > 1) ph -= 1;
          const trem = 0.6 + 0.4 * sinf(TWO_PI * 11 * t + j);
          sig[i] = (2 * ph - 1) * env * trem * 0.05;
        }
        const f1 = lp(1800, 0.7); for (let i = 0; i < len; i++) sig[i] = f1.run(sig[i]);
        const pan = j / 3;
        addWrapped(L, N(start), sig, 1 - pan); addWrapped(R, N(start), sig, pan);
      });
    }
    for (const start of [14, 33]) {
      const len = N(6), base = 1700 + r.next() * 900, sig = buf(len);
      let ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / SR;
        const env = smoothstep(0, 2, t) * (1 - smoothstep(3.5, 6, t));
        const f = base * (1 + 0.03 * sinf(t * 0.9)) * (1 + 0.006 * sinf(TWO_PI * 6 * t));
        ph += f / SR; if (ph > 1) ph -= 1;
        sig[i] = (S(ph) + 0.4 * S(ph * 2.76)) * env * 0.05;
      }
      addWrapped(L, N(start), sig, 0.7); addWrapped(R, N(start), sig, 0.4);
    }
    for (const start of [0, 20]) {
      const len = N(4), sig = buf(len);
      for (let i = 0; i < len; i++) { const t = i / SR; sig[i] = (S((38 + 30 * expf(-t * 6)) * t) * expf(-t * 1.2) + r.bi() * expf(-t * 8) * 0.3) * 0.6; }
      addWrapped(L, N(start), sig); addWrapped(R, N(start), sig);
    }
    const L2 = reverbLoop(L, 0.6, 0.9), R2 = reverbLoop(R, 0.6, 0.9, 0.3, 31);
    normalize2(L2, R2, 0.75);
    return [L2, R2];
  },
  chaseMusic() {
    const beat = 60 / 150, sec = beat * 16, n = N(sec), L = buf(n), R = buf(n), r = new XRand(31);
    for (let b = 0; b < 16; b++) {
      const accent = b % 4 === 0, len = N(0.5), k = buf(len);
      for (let i = 0; i < len; i++) {
        const t = i / SR, f = 45 + 90 * expf(-t * 25);
        k[i] = sinf(TWO_PI * f * t) * expf(-t * (accent ? 5 : 9)) * (accent ? 1 : 0.6) + r.bi() * expf(-t * 60) * 0.2;
      }
      addWrapped(L, N(b * beat), k); addWrapped(R, N(b * beat), k);
      const hl = N(0.05), hs = buf(hl), h = hp(7000, 0.7);
      for (let i = 0; i < hl; i++) hs[i] = h.run(r.bi()) * expf(-i / SR * 80) * 0.25;
      addWrapped(L, N((b + 0.5) * beat), hs, 0.6); addWrapped(R, N((b + 0.5) * beat), hs, 0.9);
    }
    const pattern = [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1];
    pattern.forEach((on, e) => {
      if (on !== 1) return;
      [50, 51, 56, 62].forEach((note, j) => {
        const len = N(beat * 0.45), sig = buf(len);
        let ph = j * 0.2;
        const f = midi(note + (e >= 8 ? 1 : 0));
        for (let i = 0; i < len; i++) { const t = i / SR; ph += f / SR; if (ph > 1) ph -= 1; sig[i] = (2 * ph - 1) * expf(-t * 7) * Math.min(1, t * 300) * 0.07; }
        const l = lp(2200, 0.8); for (let i = 0; i < len; i++) sig[i] = l.run(sig[i]);
        const st = N(e * beat);
        addWrapped(L, st, sig, j % 2 === 0 ? 0.9 : 0.5); addWrapped(R, st, sig, j % 2 === 0 ? 0.5 : 0.9);
      });
    });
    const b2 = bp(400, 3);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      if (i % 64 === 0) b2.set('bp', 300 + 3000 * t * t, 4);
      const x = b2.run(r.bi()) * 0.25 * t;
      L[i] += x; R[i] += x;
    }
    const L2 = reverbLoop(L, 0.22, 0.7), R2 = reverbLoop(R, 0.22, 0.7, 0.3, 17);
    normalize2(L2, R2, 0.8);
    return [L2, R2];
  },
  birds() {
    const sec = 14; let out = buf(N(sec)); const r = new XRand(5);
    let t = 0.5;
    while (t < sec - 0.5) {
      const calls = 2 + Math.floor(r.next() * 5), base = 2600 + r.next() * 2400, up = r.next() > 0.5;
      let tt = t;
      for (let c = 0; c < calls; c++) {
        const d = 0.04 + r.next() * 0.07, len = N(d), sig = buf(len);
        let ph = 0;
        for (let i = 0; i < len; i++) { const x = i / len; const f = base * (up ? (0.8 + 0.5 * x) : (1.3 - 0.5 * x)); ph += f / SR; sig[i] = S(ph) * sinf(Math.PI * x) * 0.3; }
        addWrapped(out, N(tt), sig);
        tt += d + 0.03 + r.next() * 0.06;
      }
      t = tt + 0.6 + r.next() * 2.2;
    }
    out = reverbLoop(out, 0.35, 0.75);
    return normalize(out, 0.5);
  },
  heartbeat() {
    const out = buf(N(0.8));
    for (const [st, amp] of [[0, 1], [0.24, 0.7]]) {
      const len = N(0.25), sig = buf(len);
      for (let i = 0; i < len; i++) { const t = i / SR; sig[i] = (sinf(TWO_PI * 52 * t) + 0.5 * sinf(TWO_PI * 85 * t)) * expf(-t * 22) * Math.min(1, t * 400) * amp; }
      addWrapped(out, N(st), sig);
    }
    return normalize(out, 0.9);
  },
  breathing() {
    const out = buf(N(1.6)), r = new XRand(11), b1 = bp(1300, 1.2), b2 = bp(750, 1.0);
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      const inh = t < 0.6 ? sinf(Math.PI * t / 0.6) : 0;
      const exh = (t > 0.7 && t < 1.5) ? sinf(Math.PI * (t - 0.7) / 0.8) : 0;
      const w = r.bi();
      out[i] = b1.run(w) * inh * 0.8 + b2.run(w) * exh;
    }
    return normalize(out, 0.6);
  },
  footstep(kind, seed) {
    const r = new XRand((Math.imul(seed, 7919) + 3) >>> 0);
    const out = buf(N(kind === 1 ? 0.3 : 0.22));
    if (kind === 0) {
      const b = bp(1500 + r.next() * 1500, 0.8), l = lp(300, 0.7);
      for (let i = 0; i < out.length; i++) {
        const t = i / SR, grain = r.next() > 0.7 ? 1.6 : 0.6, env = Math.min(1, t * 300) * expf(-t * 20);
        out[i] = b.run(r.bi()) * env * grain + l.run(r.bi()) * expf(-t * 40) * 1.6;
      }
    } else if (kind === 1) {
      const b = bp(240 + r.next() * 60, 4), h = hp(2500, 0.7);
      for (let i = 0; i < out.length; i++) {
        const t = i / SR;
        out[i] = sinf(TWO_PI * (95 + r.next() * 3) * t) * expf(-t * 35) * 0.9 + b.run(r.bi()) * expf(-t * 18) * 1.5 + h.run(r.bi()) * expf(-t * 300) * 0.5;
      }
    } else {
      const h = hp(1800, 0.7), l = lp(200, 0.7);
      for (let i = 0; i < out.length; i++) { const t = i / SR; out[i] = h.run(r.bi()) * expf(-t * 45) * 0.8 + l.run(r.bi()) * expf(-t * 50) * 2; }
    }
    return normalize(out, 0.9);
  },
  geiger() {
    const out = buf(N(0.006)), h = hp(2000, 0.7), r = new XRand(3);
    for (let i = 0; i < out.length; i++) out[i] = h.run(r.bi() + (i < 8 ? 1 : 0)) * expf(-i / SR * 1200);
    return normalize(out, 0.9);
  },
  screech(seed) {
    const sec = 2.0; let out = buf(N(sec)); const r = new XRand(seed), b = bp(3000, 2);
    let ph1 = 0, ph2 = 0, mph = 0;
    const base = 650 + r.next() * 250;
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      const shape = smoothstep(0, 0.25, t) * (1 - smoothstep(1.0, 2.0, t));
      const f = base * (1 + 0.9 * smoothstep(0, 0.3, t) - 0.5 * smoothstep(0.6, 2, t)) * (1 + 0.02 * sinf(TWO_PI * 13 * t));
      mph += f * 1.41 / SR;
      const idx = 3.5 * (1 - t / sec) + 0.5;
      ph1 += f / SR; ph2 += f * 1.498 / SR;
      const s = sinf(TWO_PI * ph1 + idx * S(mph)) + 0.6 * sinf(TWO_PI * ph2 + idx * 0.7 * S(mph * 1.1));
      out[i] = tanhf((s + b.run(r.bi()) * 1.6) * shape * 2.5);
    }
    out = reverb(out, 0.35, 0.8);
    return normalize(out, 0.95);
  },
  clicks(seed) {
    const sec = 1.4; let out = buf(N(sec)); const r = new XRand(seed);
    let t = 0.02;
    while (t < sec - 0.05) {
      const len = N(0.012), b = bp(1800 + r.next() * 2200, 6), sig = buf(len);
      for (let i = 0; i < len; i++) sig[i] = b.run(i < 3 ? 1 : r.bi() * 0.2) * expf(-i / SR * 500);
      addAt(out, N(t), sig, 0.5 + r.next() * 0.5);
      t += 0.018 + r.next() * (r.next() > 0.85 ? 0.2 : 0.05);
    }
    out = reverb(out, 0.25, 0.6);
    return normalize(out, 0.9);
  },
  growl(seed) {
    let out = buf(N(2.2)); const r = new XRand(seed), b = bp(170, 2.5), b2 = bp(420, 4);
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      const env = smoothstep(0, 0.3, t) * (1 - smoothstep(1.4, 2.2, t));
      const rattle = 0.5 + 0.5 * sinf(TWO_PI * (26 + 6 * sinf(t * 3)) * t);
      const w = r.bi();
      out[i] = tanhf((b.run(w) * 3 + b2.run(w) * 1.5 + sinf(TWO_PI * 58 * t) * 0.3) * rattle * env * 2);
    }
    out = reverb(out, 0.25, 0.7);
    return normalize(out, 0.9);
  },
  whisper(seed) {
    let out = buf(N(2.4)); const r = new XRand(seed), b1 = bp(2500, 3), b2 = bp(1100, 3);
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      if (i % 128 === 0) { b1.set('bp', 1800 + 1400 * (0.5 + 0.5 * sinf(t * 9 + sinf(t * 23))), 4); b2.set('bp', 700 + 500 * (0.5 + 0.5 * sinf(t * 7 + 1)), 3); }
      const syll = Math.max(0, sinf(TWO_PI * 3.3 * t + sinf(t * 5)));
      const env = smoothstep(0, 0.3, t) * (1 - smoothstep(1.8, 2.4, t));
      const w = r.bi();
      out[i] = (b1.run(w) + b2.run(w) * 0.8) * syll * env;
    }
    out = reverb(out, 0.4, 0.8);
    return normalize(out, 0.8);
  },
  scratch(seed) {
    const sec = 2.6; let out = buf(N(sec)); const r = new XRand(seed);
    let t = 0.05;
    while (t < sec - 0.4) {
      const d = 0.18 + r.next() * 0.25, len = N(d), b = bp(2500 + r.next() * 2500, 2), sig = buf(len);
      for (let i = 0; i < len; i++) { const x = i / len, jag = r.next() > 0.6 ? 1 : 0.3; sig[i] = b.run(r.bi()) * sinf(Math.PI * x) * jag; }
      addAt(out, N(t), sig);
      if (r.next() > 0.6) {
        const kl = N(0.15), k = buf(kl);
        for (let i = 0; i < kl; i++) { const tt = i / SR; k[i] = sinf(TWO_PI * 110 * tt) * expf(-tt * 30) * 2; }
        addAt(out, N(t), k);
      }
      t += d + 0.05 + r.next() * 0.2;
    }
    out = reverb(out, 0.2, 0.6);
    return normalize(out, 0.9);
  },
  heavySteps() {
    const out = buf(N(0.42)), r = new XRand(77);
    for (const st of [0, 0.21]) {
      const len = N(0.18), l = lp(400, 0.7), sig = buf(len);
      for (let i = 0; i < len; i++) { const t = i / SR; sig[i] = sinf(TWO_PI * 70 * t) * expf(-t * 30) + l.run(r.bi()) * expf(-t * 25) * 2; }
      addWrapped(out, N(st), sig);
    }
    return normalize(out, 0.9);
  },
  chime() {
    let out = buf(N(1.2));
    for (const [st, f] of [[0, 880], [0.09, 1318.5]]) {
      const len = N(1.0), sig = buf(len);
      for (let i = 0; i < len; i++) { const t = i / SR; sig[i] = (sinf(TWO_PI * f * t) + 0.3 * sinf(TWO_PI * f * 2.01 * t) * expf(-t * 6)) * expf(-t * 4) * Math.min(1, t * 500); }
      addAt(out, N(st), sig, 0.5);
    }
    out = reverb(out, 0.3);
    return normalize(out, 0.6);
  },
  click() {
    const out = buf(N(0.06)), r = new XRand(2), b = bp(3200, 3);
    for (let i = 0; i < out.length; i++) { const t = i / SR; out[i] = b.run(r.bi()) * expf(-t * 160) + (t > 0.03 ? b.run(r.bi()) * expf(-(t - 0.03) * 200) * 0.6 : 0); }
    return normalize(out, 0.7);
  },
  ratchetLoop() {
    const sec = 0.96, out = buf(N(sec)), r = new XRand(41);
    for (let k = 0; k < 8; k++) {
      const len = N(0.06), sig = buf(len);
      for (let i = 0; i < len; i++) { const t = i / SR; let s = 0; for (const f of [2100, 3420, 5230, 7100]) s += sinf(TWO_PI * f * t); sig[i] = s * expf(-t * 90) * 0.3 + r.bi() * expf(-t * 400) * 0.4; }
      addWrapped(out, N(k * 0.12), sig);
    }
    let ph = 0;
    for (let i = 0; i < out.length; i++) { const t = i / SR; ph += (620 + 40 * sinf(TWO_PI * t / sec * 2)) / SR; out[i] += S(ph) * 0.06 * (0.5 + 0.5 * sinf(TWO_PI * t / sec)); }
    return normalize(out, 0.7);
  },
  clank() {
    let out = buf(N(1.8)); const r = new XRand(8);
    const fs = [180, 471, 1013, 1720, 2390];
    for (let i = 0; i < out.length; i++) {
      const t = i / SR; let s = 0;
      for (let k = 0; k < 5; k++) s += sinf(TWO_PI * fs[k] * t) * expf(-t * (2.5 + k * 1.5)) / (k + 1);
      out[i] = s + r.bi() * expf(-t * 60) * 0.8;
    }
    out = reverb(out, 0.35, 0.8);
    return normalize(out, 0.85);
  },
  lever() {
    let out = buf(N(2.5)); const r = new XRand(19), l = lp(300, 0.7);
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      const clunk = l.run(r.bi()) * expf(-t * 18) * 4 + sinf(TWO_PI * 80 * t) * expf(-t * 12);
      const humEnv = smoothstep(0.2, 1.2, t) * (1 - smoothstep(1.8, 2.5, t));
      const ph = (60 * t) % 1;
      const hum = ((2 * ph - 1) * 0.5 + sinf(TWO_PI * 120 * t) * 0.5) * humEnv * 0.4;
      const spark = (r.next() > 0.997 && t > 0.2 && t < 1.6) ? r.bi() * 3 : 0;
      out[i] = clunk + hum + spark;
    }
    out = reverb(out, 0.3, 0.8);
    return normalize(out, 0.9);
  },
  beep() {
    const out = buf(N(0.35));
    for (let i = 0; i < out.length; i++) {
      const t = i / SR, f = t < 0.15 ? 988 : 1318;
      out[i] = (sinf(TWO_PI * f * t) > 0 ? 0.3 : -0.3) * ((t < 0.14 || (t > 0.16 && t < 0.33)) ? 1 : 0);
    }
    const l = lp(3500, 0.7); for (let i = 0; i < out.length; i++) out[i] = l.run(out[i]);
    return normalize(out, 0.5);
  },
  siren() {
    let out = buf(N(11)); let ph = 0; const l = lp(1600, 0.7);
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      const rise = smoothstep(0, 4, t) * (1 - smoothstep(6, 10.5, t));
      const f = 220 + 420 * rise + 6 * sinf(TWO_PI * 5 * t);
      ph += f / SR; if (ph > 1) ph -= 1;
      const s = S(ph) + 0.4 * S(2 * ph) + 0.2 * S(3 * ph);
      out[i] = l.run(s) * (0.2 + 0.8 * rise) * smoothstep(0, 0.6, t) * (1 - smoothstep(10, 11, t));
    }
    out = reverb(out, 0.7, 0.92);
    return normalize(out, 0.8);
  },
  alarm() {
    const out = buf(N(1.2)), l = lp(2500, 0.7);
    for (let i = 0; i < out.length; i++) { const t = i / SR, f = t < 0.6 ? 740 : 920, s = sinf(TWO_PI * f * t); out[i] = l.run(s > 0 ? 0.5 : -0.5) * ((t % 0.6) < 0.55 ? 1 : 0); }
    return normalize(out, 0.6);
  },
  laserHum() {
    const out = buf(N(3)), r = new XRand(4), b = bp(3000, 2);
    for (let i = 0; i < out.length; i++) {
      const t = i / SR, p1 = (55 * t) % 1, p2 = (110.5 * t) % 1;
      const am = 0.8 + 0.2 * sinf(TWO_PI * 6 * t);
      const crack = r.next() > 0.996 ? r.bi() * 4 : 0;
      out[i] = ((2 * p1 - 1) * 0.5 + (2 * p2 - 1) * 0.3 + sinf(TWO_PI * 220 * t) * 0.3) * am + b.run(crack + r.bi() * 0.1) * 0.6;
    }
    const l = lp(1800, 0.7); for (let i = 0; i < out.length; i++) out[i] = l.run(out[i]);
    return normalize(out, 0.8);
  },
  zap() {
    let out = buf(N(1.2)); const r = new XRand(12); let ph = 0;
    for (let i = 0; i < out.length; i++) { const t = i / SR, f = 150 + 3200 * expf(-t * 7); ph += f / SR; out[i] = tanhf((S(ph) + r.bi() * expf(-t * 10) * 0.8) * 2) * expf(-t * 3); }
    out = reverb(out, 0.5, 0.88);
    return normalize(out, 0.9);
  },
  jumpscare() {
    let out = buf(N(2.4)); const r = new XRand(66), ph = [0, 0, 0, 0, 0], fs = [311, 466, 587, 659, 932];
    for (let i = 0; i < out.length; i++) {
      const t = i / SR; let s = 0;
      for (let k = 0; k < 5; k++) { ph[k] += fs[k] * (1 + 0.06 * sinf(TWO_PI * 9 * t + k)) / SR; s += 2 * (ph[k] % 1) - 1; }
      const boom = sinf(TWO_PI * (35 + 60 * expf(-t * 10)) * t) * expf(-t * 1.5) * 2;
      out[i] = tanhf((s * 0.5 + r.bi() * 1.5 * expf(-t * 2.5) + boom) * expf(-t * 0.9) * 3);
    }
    out = reverb(out, 0.3, 0.8);
    return normalize(out, 1.0);
  },
  stinger() {
    let out = buf(N(3)); const r = new XRand(51);
    [74, 75, 80, 86].forEach((note, k) => {
      const f = midi(note); let ph = k * 0.25;
      for (let i = 0; i < out.length; i++) { const t = i / SR; ph += f * (1 + 0.01 * sinf(TWO_PI * 7 * t)) / SR; if (ph > 1) ph -= 1; out[i] += (2 * ph - 1) * expf(-t * 1.8) * Math.min(1, t * 80) * 0.25; }
    });
    for (let i = 0; i < out.length; i++) { const t = i / SR; out[i] += sinf(TWO_PI * 40 * t) * expf(-t * 3) * 1.2 + r.bi() * expf(-t * 25) * 0.6; }
    const l = lp(4000, 0.7); for (let i = 0; i < out.length; i++) out[i] = l.run(out[i]);
    out = reverb(out, 0.45, 0.85);
    return normalize(out, 0.9);
  },
  victory() {
    const sec = 14, n = N(sec), L = buf(n), R = buf(n);
    const notes = [50, 57, 62, 66, 69, 74, 76];
    notes.forEach((note, k) => {
      const f = midi(note), start = N(k * 0.35), len = n - start, sig = buf(len);
      let ph = 0;
      for (let i = 0; i < len; i++) { const t = i / SR; ph += f / SR; if (ph > 1) ph -= 1; sig[i] = (S(ph) + 0.3 * S(2 * ph) + 0.1 * S(3 * ph)) * smoothstep(0, 2, t) * (1 - smoothstep(8, 13, t)) * 0.12; }
      const pan = k / notes.length;
      addAt(L, start, sig, 1 - pan); addAt(R, start, sig, pan);
    });
    const L2 = reverb(L, 0.5, 0.9), R2 = reverb(R, 0.5, 0.9, 0.3, 19);
    normalize2(L2, R2, 0.75);
    return [L2, R2];
  },
  rustle() {
    const out = buf(N(0.5)), r = new XRand(29), b = bp(2500, 0.9);
    for (let i = 0; i < out.length; i++) { const t = i / SR; out[i] = b.run(r.bi()) * sinf(Math.PI * t / 0.5) * (r.next() > 0.5 ? 1 : 0.4); }
    return normalize(out, 0.6);
  },
  rain(seed, roof) {
    let out = buf(N(8)); const r = new XRand(seed), h = hp(roof ? 300 : 1500, 0.7), l = lp(roof ? 1800 : 9000, 0.7);
    for (let i = 0; i < out.length; i++) out[i] = l.run(h.run(r.bi())) * 0.35;
    const drops = roof ? 900 : 2200;
    for (let d = 0; d < drops; d++) {
      const st = Math.floor(r.next() * out.length), f = roof ? 180 + r.next() * 500 : 2500 + r.next() * 4000;
      const len = N(roof ? 0.05 : 0.012), a = 0.2 + r.next() * 0.8;
      for (let k = 0; k < len; k++) { const t = k / SR; out[(st + k) % out.length] += sinf(TWO_PI * f * t) * expf(-t * (roof ? 90 : 400)) * a * (roof ? 0.9 : 0.35); }
    }
    out = reverbLoop(out, 0.2, 0.6);
    return normalize(out, 0.7);
  },
  thunder(seed) {
    let out = buf(N(7)); const r = new XRand(seed), l = lp(140, 0.8), l2 = lp(900, 0.7);
    let brown = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      brown = brown * 0.995 + r.bi() * 0.1;
      const crack = t < 0.35 ? l2.run(r.bi()) * expf(-t * 9) * 2.2 : 0;
      const roll = (0.6 + 0.4 * sinf(t * 3.1 + sinf(t * 7))) * expf(-t * 0.55) * smoothstep(0, 0.25, t);
      out[i] = l.run(brown * 3) * roll * 2.5 + crack;
    }
    out = reverb(out, 0.5, 0.9);
    return normalize(out, 1.0);
  },
  radioStatic() {
    const out = buf(N(2)), r = new XRand(91), b = bp(2000, 0.6);
    for (let i = 0; i < out.length; i++) { const t = i / SR; out[i] = b.run(r.bi()) * (0.5 + 0.5 * sinf(TWO_PI * 0.5 * t + sinf(t * 13))) + (r.next() > 0.999 ? r.bi() * 2 : 0); }
    return normalize(out, 0.5);
  },
};

/** Every sound, grouped into jobs; each returns [name, left, right?] entries. Shared with synthworker.js. */
export const JOBS = [
  S_ => [['dayMusic', ...S_.dayMusic()]], // the title music plays first, as on the Mac
  S_ => [['click', S_.click()], ['chime', S_.chime()], ['beep', S_.beep()], ['geiger', S_.geiger()], ['rustle', S_.rustle()]],
  S_ => { const o = []; for (let k = 0; k < 3; k++) for (let v = 0; v < 4; v++) o.push([`step${k}_${v}`, S_.footstep(k, k * 10 + v + 1)]); return o; },
  S_ => [['heart', S_.heartbeat()], ['breath', S_.breathing()], ['ratchet', S_.ratchetLoop()], ['static', S_.radioStatic()]],
  S_ => [['heavySteps', S_.heavySteps()], ['alarm', S_.alarm()], ['laserHum', S_.laserHum()]],
  S_ => [['stinger', S_.stinger()], ['jumpscare', S_.jumpscare()]],
  S_ => [0, 1, 2].map(v => [`screech${v}`, S_.screech(100 + v)]),
  S_ => [...[0, 1, 2].map(v => [`clicks${v}`, S_.clicks(200 + v)]), ...[0, 1].map(v => [`growl${v}`, S_.growl(300 + v)])],
  S_ => [...[0, 1].map(v => [`whisper${v}`, S_.whisper(400 + v)]), ['scratch', S_.scratch(9)]],
  S_ => [['clank', S_.clank()], ['lever', S_.lever()], ['zap', S_.zap()]],
  S_ => [['siren', S_.siren()]],
  S_ => [['wind', S_.wind(16, 3), S_.wind(16, 8)]],
  S_ => [['birds', S_.birds()]],
  S_ => [['rain', S_.rain(5, false), S_.rain(9, false)], ['rainRoof', S_.rain(13, true)]],
  S_ => [0, 1].map(v => [`thunder${v}`, S_.thunder(70 + v)]),
  S_ => [['nightMusic', ...S_.nightMusic()]],
  S_ => [['chase', ...S_.chaseMusic()]],
  S_ => [['victory', ...S_.victory()]],
];

const SPEECH_CODES = ['en-US', 'es-ES', 'fr-FR', 'de-DE', 'pt-BR', 'it-IT', 'ja-JP', 'zh-CN'];
const MUSIC = new Set(['dayMusic', 'nightMusic', 'chase']);
const LOOPS = ['dayMusic', 'nightMusic', 'chase', 'wind', 'birds', 'heart', 'breath', 'ratchet', 'static', 'rain', 'rainRoof'];

export class AudioManager {
  constructor() {
    this.buffers = {};
    this.loops = {}; this.loopVol = {};
    this.spatialLoops = {};
    this.sfx = []; this.ticks = [];
    this.masterMusic = 1;
    this.ready = false;
    this.genDone = false;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC({ sampleRate: SR });
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.9; // engine.mainMixerNode.outputVolume
    this.speechVolume = 1;
    this.spatial = [];
    this.master.connect(c.destination);
    this.musicBus = c.createGain(); this.fxBus = c.createGain();
    this.musicBus.connect(this.master); this.fxBus.connect(this.master);
    // shared hall reverb for positional sounds (AVAudioEnvironmentNode mediumHall)
    this.verb = c.createConvolver();
    const len = Math.floor(SR * 2.2), ir = c.createBuffer(2, len, SR);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); const r = new XRand(17 + ch); for (let i = 0; i < len; i++) d[i] = r.bi() * Math.exp(-i / SR * 2.6) * (i < 200 ? i / 200 : 1); }
    this.verb.buffer = ir;
    this.verbGain = c.createGain(); this.verbGain.gain.value = 0.4;
    this.verb.connect(this.verbGain); this.verbGain.connect(this.fxBus);
    this.ready = true;
  }

  resume() { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }

  makeBuffer(l, r = null) {
    const b = this.ctx.createBuffer(r ? 2 : 1, l.length, SR);
    b.copyToChannel(l, 0);
    if (r) b.copyToChannel(r, 1);
    return b;
  }
  put(name, l, r) { this.buffers[name] = this.makeBuffer(l, r); if (LOOPS.includes(name)) this.startLoop(name); if (name === 'laserHum' || name === 'alarm') this.startSpatialLoop(name); }

  /** Synthesizes every sound. On worker threads when possible (so the game never hitches while music is being made),
   *  else a job per tick on the main thread. Quick effects first, music last. */
  async generate(onProgress) {
    let done = 0;
    const finish = (res) => { for (const [name, l, r] of res) this.put(name, l, r); done++; if (onProgress) onProgress(done / JOBS.length); };
    const viaWorkers = await new Promise(resolve => {
      let workers = [];
      try {
        const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
        for (let i = 0; i < n; i++) workers.push(new Worker(new URL('./synthworker.js', import.meta.url), { type: 'module' }));
      } catch (e) { for (const w of workers) w.terminate(); resolve(false); return; }
      let next = 0, started = false, failed = false;
      const fail = () => { if (failed || started) return; failed = true; for (const w of workers) w.terminate(); resolve(false); };
      const timer = setTimeout(fail, 8000); // no answer at all: workers aren't usable here
      const feed = w => { if (next < JOBS.length) w.postMessage(next++); else { w.terminate(); if (done === JOBS.length) resolve(true); } };
      for (const w of workers) {
        w.onmessage = e => { if (!started) { started = true; clearTimeout(timer); } finish(e.data); feed(w); if (done === JOBS.length) resolve(true); };
        w.onerror = () => fail();
        feed(w);
      }
    });
    if (!viaWorkers) {
      done = 0;
      for (let i = 0; i < JOBS.length; i++) {
        finish(JOBS[i](Synth));
        await new Promise(r => setTimeout(r, 0));
      }
    }
    this.genDone = true;
  }

  startLoop(name) {
    if (this.loops[name]) return;
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.buffers[name]; src.loop = true;
    const g = c.createGain(); g.gain.value = 0;
    src.connect(g); g.connect(MUSIC.has(name) ? this.musicBus : this.fxBus);
    src.start();
    this.loops[name] = { src, g };
  }
  startSpatialLoop(name) {
    if (this.spatialLoops[name]) return;
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.buffers[name]; src.loop = true;
    const g = c.createGain(); g.gain.value = 0;
    const p = this.panner();
    src.connect(g); g.connect(p.node);
    src.start();
    this.spatialLoops[name] = { src, g, p, rev: 0.4 };
    p.send.gain.value = 0.4;
  }
  panner() {
    const c = this.ctx;
    const node = c.createPanner();
    node.panningModel = 'HRTF'; node.distanceModel = 'inverse';
    node.refDistance = 4; node.maxDistance = 600; node.rolloffFactor = 1.1;
    node.connect(this.fxBus);
    const send = c.createGain(); send.gain.value = 0.25;
    node.connect(send); send.connect(this.verb);
    return { node, send };
  }
  setPannerPos(node, p) {
    if (node.positionX) { node.positionX.value = p[0]; node.positionY.value = p[1]; node.positionZ.value = p[2]; }
    else node.setPosition(p[0], p[1], p[2]);
  }

  setVolumes(master, music, sfx) {
    this.master.gain.value = master * 0.95;
    this.musicBus.gain.value = music;
    this.fxBus.gain.value = sfx;
    this.speechVolume = master * sfx;
  }
  setLoop(name, vol) {
    const L = this.loops[name];
    if (!L) return;
    L.g.gain.value = vol * (MUSIC.has(name) ? this.masterMusic : 1);
  }
  setSpatialLoop(name, vol, pos) {
    const L = this.spatialLoops[name];
    if (!L) return;
    L.g.gain.value = vol;
    this.setPannerPos(L.p.node, pos);
  }
  _oneShot(name, vol, dest, pool, poolSize) {
    const b = this.buffers[name];
    if (!b || this.ctx.state !== 'running') return null;
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = b;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(g); g.connect(dest);
    src.start();
    if (pool) {
      pool.push(src);
      src.onended = () => { const i = pool.indexOf(src); if (i >= 0) pool.splice(i, 1); try { g.disconnect(); } catch (e) {} };
      if (pool.length > poolSize) { const old = pool.shift(); try { old.stop(); } catch (e) {} }
    }
    return { src, g };
  }
  play(name, vol = 1) { this._oneShot(name, vol, this.fxBus, this.sfx, 14); }
  tick(name, vol = 1) { this._oneShot(name, vol, this.fxBus, this.ticks, 8); }
  playStereo(name, vol = 1) { if (this.victorySrc) { try { this.victorySrc.stop(); } catch (e) {} } const r = this._oneShot(name, vol, this.musicBus, null, 0); if (r) this.victorySrc = r.src; }
  playAt(name, pos, vol = 1) {
    const b = this.buffers[name];
    if (!b || this.ctx.state !== 'running') return;
    const p = this.panner();
    this.setPannerPos(p.node, pos);
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = b;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(g); g.connect(p.node);
    src.onended = () => { const i = this.spatial.indexOf(src); if (i >= 0) this.spatial.splice(i, 1); try { p.node.disconnect(); p.send.disconnect(); g.disconnect(); } catch (e) {} };
    src.start();
    // 20 HRTF players in the Mac app: a 21st positional sound cuts off the oldest
    this.spatial.push(src);
    if (this.spatial.length > 20) { const old = this.spatial.shift(); try { old.stop(); } catch (e) {} }
  }
  listener(pos, fwd) {
    const L = this.ctx.listener;
    if (L.positionX) {
      L.positionX.value = pos[0]; L.positionY.value = pos[1]; L.positionZ.value = pos[2];
      L.forwardX.value = fwd[0]; L.forwardY.value = fwd[1]; L.forwardZ.value = fwd[2];
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else {
      L.setPosition(pos[0], pos[1], pos[2]);
      L.setOrientation(fwd[0], fwd[1], fwd[2], 0, 1, 0);
    }
  }

  /** Spoken lines (radio broadcast + the skinwalkers' mimicry), as AVSpeechSynthesizer in Audio.swift.
   *  WebKit maps utterance.pitch straight to AVSpeech pitchMultiplier and rate to rate * AVSpeechUtteranceDefaultSpeechRate (0.5),
   *  so Swift's (pitch 0.9, rate 0.47) / creepy (0.55, 0.36) become pitch 0.9 / 0.55 and rate 0.94 / 0.72. */
  say(text, creepy, vol = 0.8, langIndex = 0) {
    const S = window.speechSynthesis;
    if (!S || typeof SpeechSynthesisUtterance === 'undefined') return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = SPEECH_CODES[langIndex] || 'en-US';
      const voices = S.getVoices ? S.getVoices() : [];
      const v = voices.find(v => v.lang === u.lang) || voices.find(v => v.lang && v.lang.replace('_', '-').startsWith(u.lang.slice(0, 2)));
      if (v) u.voice = v;
      u.pitch = creepy ? 0.55 : 0.9;
      u.rate = (creepy ? 0.36 : 0.47) / 0.5;
      u.volume = Math.min(Math.max(vol * this.speechVolume, 0), 1);
      S.speak(u);
    } catch (e) {}
  }
  stopSpeech() { try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) {} }
}
