// Time-controlSim — all sound is synthesised at load: footsteps per surface, creaks, crashes, glass, fire, gas, sparks,
// cars with doppler, trains, thunder, rain, the watch itself. Every one-shot also exists reversed, so when you rewind
// time the world's sounds play backwards. Music is rendered offline per level so it too can run in reverse.
const SR = 44100;
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);

// ---------------- tiny DSP kit on Float32Arrays ----------------
const buf = sec => new Float32Array(Math.max(1, Math.floor(sec * SR)));
function noise(n) { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = Math.random() * 2 - 1; return x; }
function biquad(x, type, f, q = 0.7, gainDb = 0) {
  const w = 2 * Math.PI * Math.min(f, SR * 0.45) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q); let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
/** time-varying one-pole lowpass: fc(t) */
function sweepLP(x, fc) { const y = new Float32Array(x.length); let v = 0; for (let i = 0; i < x.length; i++) { const a = 1 - Math.exp(-2 * Math.PI * fc(i / SR) / SR); v += (x[i] - v) * a; y[i] = v; } return y; }
function env(x, a, d, curve = 3) { const n = x.length, na = Math.max(1, a * SR | 0); for (let i = 0; i < n; i++) { const t = i < na ? i / na : Math.pow(Math.max(0, 1 - (i - na) / Math.max(1, d * SR)), curve); x[i] *= t; } return x; }
function add(dst, src, at = 0, g = 1) { const o = at * SR | 0; for (let i = 0; i < src.length && o + i < dst.length; i++) dst[o + i] += src[i] * g; return dst; }
function sine(sec, f, ph = 0) { const x = buf(sec); let p = ph; for (let i = 0; i < x.length; i++) { const ff = typeof f === 'function' ? f(i / SR) : f; p += 2 * Math.PI * ff / SR; x[i] = Math.sin(p); } return x; }
function norm(x, peak = 0.9) { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / m; return x; }
function fadeLoop(x, sec = 0.05) { const n = sec * SR | 0; for (let i = 0; i < n; i++) { const t = i / n; const a = x[i], b = x[x.length - n + i]; x[i] = a * t + b * (1 - t); } return x.subarray(0, x.length - n); }
/** inharmonic metal ring */
function ring(sec, freqs, decay) { const x = buf(sec); for (const [f, g, d] of freqs) { const ph = rand(6.28); for (let i = 0; i < x.length; i++) x[i] += Math.sin(ph + 2 * Math.PI * f * i / SR) * g * Math.exp(-i / SR / (d ?? decay)); } return x; }
function impulses(sec, rate, fn) { const x = buf(sec); let t = rand(0.5 / rate); while (t < sec) { const n = Math.floor(t * SR); const a = fn ? fn(t) : 1; x[n] += (Math.random() < 0.5 ? -1 : 1) * a; t += -Math.log(1 - Math.random()) / rate; } return x; }

// ---------------- the sound bank ----------------
const GEN = {
  // footsteps (3 variants each)
  step_wood: v => { const x = env(biquad(noise(SR * 0.12), 'bp', 700 + v * 90, 1.2), 0.002, 0.07); add(x, env(sine(0.12, 85 + v * 6), 0.002, 0.06), 0, 0.6); return norm(x, 0.5); },
  step_tile: v => { const x = env(biquad(noise(SR * 0.1), 'bp', 2600 + v * 200, 1.5), 0.001, 0.04); add(x, env(sine(0.1, 120), 0.001, 0.04), 0, 0.3); return norm(x, 0.45); },
  step_concrete: v => { const x = env(biquad(noise(SR * 0.14), 'bp', 1400 + v * 150, 0.8), 0.002, 0.07, 2); add(x, env(biquad(noise(SR * 0.14), 'hp', 4000), 0.01, 0.05), 0.01, 0.3); return norm(x, 0.45); },
  step_carpet: v => norm(env(biquad(noise(SR * 0.14), 'lp', 450 + v * 40), 0.01, 0.08), 0.35),
  step_wet: v => { const x = env(biquad(noise(SR * 0.22), 'bp', 1800 + v * 300, 0.6), 0.004, 0.14, 2); add(x, env(biquad(noise(SR * 0.2), 'hp', 3000), 0.03, 0.15), 0.03, 0.6); return norm(x, 0.5); },
  step_metal: v => { const x = ring(0.25, [[480 + v * 30, 0.6, 0.06], [1310, 0.3, 0.04], [2770, 0.2, 0.03]]); add(x, env(biquad(noise(SR * 0.05), 'bp', 2000), 0.001, 0.02)); return norm(x, 0.4); },
  step_gravel: v => { const x = impulses(0.18, 600, t => Math.exp(-t * 25)); return norm(env(biquad(x, 'bp', 2500 + v * 300, 0.7), 0.002, 0.15, 1), 0.5); },
  land: () => { const x = env(sine(0.25, t => 70 - t * 80), 0.002, 0.2); add(x, env(biquad(noise(SR * 0.15), 'lp', 900), 0.001, 0.1), 0, 0.5); return norm(x, 0.7); },
  jump: () => norm(env(biquad(noise(SR * 0.12), 'bp', 900, 0.8), 0.01, 0.08), 0.25),
  // home
  creak: () => { const x = impulses(1.4, 55, t => 0.6 + 0.4 * Math.sin(t * 9)); const y = biquad(biquad(x, 'bp', 520, 8), 'bp', 1100, 3); return norm(env(y, 0.2, 1.1, 1.2), 0.6); },
  crash_wood: () => { const x = env(sweepLP(noise(SR * 1.6), t => 4000 * Math.exp(-t * 3) + 200), 0.001, 1.4, 4); for (let i = 0; i < 14; i++) add(x, env(biquad(noise(SR * 0.08), 'bp', rand(300, 1500), 1.5), 0.001, 0.06), rand(0, 0.7), rand(0.3, 0.9)); add(x, env(sine(0.5, t => 60 - t * 40), 0.001, 0.4), 0, 1.3); return norm(x, 0.95); },
  crash_metal: () => { const fr = []; for (let i = 0; i < 14; i++) fr.push([rand(250, 5200), rand(0.2, 1), rand(0.15, 0.9)]); const x = ring(2, fr); add(x, env(biquad(noise(SR * 0.4), 'hp', 1500), 0.001, 0.25), 0, 2); add(x, env(sine(0.4, t => 90 - t * 80), 0.001, 0.3), 0, 2); return norm(x, 0.95); },
  glass: () => { const x = buf(1.6); for (let i = 0; i < 60; i++) add(x, ring(0.35, [[rand(2500, 9000), 1, rand(0.04, 0.2)]]), rand(0, 0.6) ** 1.5, rand(0.1, 0.5)); add(x, env(biquad(noise(SR * 0.5), 'hp', 3000), 0.001, 0.35), 0, 3); return norm(x, 0.9); },
  zap: () => { const x = buf(0.9); for (let h = 1; h < 12; h++) add(x, sine(0.9, 120 * h), 0, 1 / h); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 4) * (Math.random() < 0.97 ? 1 : 2); add(x, impulses(0.9, 300), 0, 3); return norm(env(biquad(x, 'hp', 200), 0.002, 0.8, 1), 0.85); },
  sparks: () => { const x = impulses(2.2, 40, () => rand(0.3, 1)); const y = biquad(x, 'hp', 2500); add(y, biquad(impulses(2.2, 900), 'bp', 4000, 2), 0, 0.15); return norm(fadeLoop(y), 0.7); },
  hum: () => { const x = buf(2.05); for (let h = 1; h < 8; h++) add(x, sine(2.05, 60 * h), 0, 0.5 / h); add(x, biquad(noise(x.length), 'bp', 120, 2), 0, 0.2); return norm(fadeLoop(x), 0.5); },
  hiss: () => { const x = biquad(biquad(noise(SR * 3.05), 'hp', 2500), 'lp', 9000); for (let i = 0; i < x.length; i++) x[i] *= 0.8 + 0.2 * Math.sin(i / SR * 7); return norm(fadeLoop(x), 0.5); },
  fire: () => { const r = biquad(noise(SR * 3.05), 'lp', 300); const c = biquad(impulses(3.05, 30, () => rand(0.2, 1)), 'bp', 2800, 1.2); const x = new Float32Array(r.length); for (let i = 0; i < x.length; i++) x[i] = r[i] * 2 + c[i] * 1.5 * (0.7 + 0.3 * Math.sin(i / SR * 3)); return norm(fadeLoop(x), 0.7); },
  whoomp: () => { const x = env(sweepLP(noise(SR * 1.4), t => 200 + 2000 * Math.exp(-t * 4)), 0.08, 1.2, 2); add(x, env(sine(1, t => 50 + 40 * Math.exp(-t * 5)), 0.05, 0.9), 0, 0.8); return norm(x, 0.9); },
  explosion: () => { const x = env(sweepLP(noise(SR * 4), t => 5000 * Math.exp(-t * 2) + 80), 0.003, 3.8, 2.5); add(x, env(sine(2.5, t => 55 * Math.exp(-t * 0.6) + 20), 0.002, 2.2, 2), 0, 1.6); for (let i = 0; i < 30; i++) add(x, env(biquad(noise(SR * 0.05), 'bp', rand(800, 4000), 2), 0.001, 0.04), rand(0.3, 2.5), rand(0.05, 0.25)); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 1.6); return norm(x, 0.98); },
  alarm: () => { const x = buf(1.0); for (let k = 0; k < 4; k++) add(x, env(sine(0.08, 2050), 0.002, 0.075, 0.3), k * 0.12, 0.6); return fadeLoop(x, 0.01); },
  knob: () => { const x = env(biquad(noise(SR * 0.05), 'bp', 3500, 3), 0.0005, 0.015); add(x, env(biquad(noise(SR * 0.05), 'bp', 2200, 4), 0.0005, 0.02), 0.06, 0.8); return norm(x, 0.5); },
  keys: () => { const x = buf(0.8); for (let i = 0; i < 18; i++) add(x, ring(0.25, [[rand(3000, 7500), 1, rand(0.03, 0.08)], [rand(5000, 9000), 0.5, 0.03]]), rand(0, 0.4), rand(0.2, 0.6)); return norm(x, 0.6); },
  door: () => { const x = env(biquad(noise(SR * 0.08), 'bp', 2500, 4), 0.0005, 0.03); add(x, env(biquad(impulses(0.9, 70), 'bp', 700, 6), 0.1, 0.6, 1), 0.08, 3); add(x, env(sine(0.3, 70), 0.002, 0.2), 0.75, 0.4); return norm(x, 0.6); },
  locked: () => { const x = buf(0.4); for (const t of [0, 0.15]) add(x, env(biquad(noise(SR * 0.06), 'bp', 1800, 5), 0.0005, 0.04), t, 1); add(x, env(sine(0.2, 160), 0.001, 0.08), 0, 0.5); return norm(x, 0.55); },
  splash: () => { const x = env(biquad(noise(SR * 0.6), 'bp', 1200, 0.5), 0.005, 0.5, 2); for (let i = 0; i < 12; i++) add(x, env(sine(0.06, t => rand(800, 2000) + t * 6000), 0.001, 0.05), rand(0.05, 0.4), 0.2); return norm(x, 0.6); },
  // street
  car: () => { const n = SR * 2; const x = new Float32Array(n); for (let h = 1; h < 10; h++) { const f = 32 * h; for (let i = 0; i < n; i++) x[i] += Math.sin(2 * Math.PI * f * i / SR + h) / (h * 0.8); } const rd = biquad(noise(n), 'lp', 900); for (let i = 0; i < n; i++) x[i] = x[i] * 0.25 * (1 + 0.15 * Math.sin(i / SR * 2 * Math.PI * 8)) + rd[i] * 1.6; return norm(fadeLoop(x), 0.7); },
  horn: () => { const x = buf(0.9); for (const f of [415, 520]) for (let h = 1; h < 8; h += 2) add(x, sine(0.9, f * h), 0, 1 / h); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 2); return norm(env(biquad(x, 'lp', 2500), 0.01, 0.85, 0.3), 0.8); },
  screech: () => { const x = sine(1.4, t => 1250 + 80 * Math.sin(t * 40) - t * 120); add(x, biquad(noise(SR * 1.4), 'bp', 2400, 3), 0, 0.6); return norm(env(x, 0.02, 1.35, 1), 0.7); },
  impact: () => { const x = env(sweepLP(noise(SR * 1.2), t => 3000 * Math.exp(-t * 6) + 150), 0.001, 1.1, 3); add(x, GEN.crash_metal(), 0, 0.5); add(x, env(sine(0.4, t => 60 - t * 40), 0.001, 0.3), 0, 2); return norm(x, 0.95); },
  thud: () => { const x = env(sine(0.6, t => 55 - t * 30), 0.001, 0.5); add(x, env(sweepLP(noise(SR * 0.6), t => 2500 * Math.exp(-t * 10) + 100), 0.001, 0.5), 0, 1.4); const fr = []; for (let i = 0; i < 8; i++) fr.push([rand(200, 2500), rand(0.2, 0.6), rand(0.1, 0.4)]); add(x, ring(0.6, fr), 0, 0.3); return norm(x, 0.95); },
  piano: () => { const x = buf(4.5); const notes = [36, 40, 43, 47, 50, 53, 55, 58, 61, 64, 67, 71, 74, 76, 79, 83]; for (const m of notes) { const f = 440 * Math.pow(2, (m - 69) / 12) * rand(0.99, 1.01); add(x, ring(4.5, [[f, 1, 2.2], [f * 2.003, 0.5, 1.4], [f * 3.01, 0.3, 0.8], [f * 4.02, 0.2, 0.5]]), rand(0, 0.05), rand(0.2, 0.5)); } add(x, GEN.crash_wood(), 0, 2.4); return norm(x, 0.98); },
  rope: () => { const x = env(biquad(noise(SR * 0.25), 'bp', 900, 2), 0.001, 0.2, 2); add(x, env(sine(0.2, t => 300 - t * 800), 0.001, 0.15), 0, 0.5); return norm(x, 0.6); },
  whoosh: () => { const x = env(biquad(noise(SR * 1.0), 'bp', 600, 1.2), 0.45, 0.5, 2); return norm(x, 0.5); },
  steam: () => { const x = env(biquad(noise(SR * 1.6), 'hp', 1800), 0.05, 1.5, 1.5); return norm(x, 0.6); },
  pop: () => { const x = env(sweepLP(noise(SR * 0.9), t => 6000 * Math.exp(-t * 6) + 200), 0.001, 0.8, 3); add(x, env(sine(0.5, t => 90 - t * 100), 0.001, 0.35), 0, 1.5); add(x, ring(1.2, [[420, 1, 0.5], [1130, 0.6, 0.3], [2210, 0.4, 0.2]]), 0.05, 0.5); return norm(x, 0.95); },
  beep: () => { const x = buf(1.2); add(x, env(sine(0.45, 1050), 0.005, 0.44, 0.1), 0, 0.5); return fadeLoop(x, 0.01); },
  // subway
  train: () => { const n = SR * 4; const x = biquad(noise(n), 'lp', 180); const y = biquad(noise(n), 'bp', 900, 0.8); for (let i = 0; i < n; i++) x[i] = x[i] * 3 + y[i] * 0.6; for (const t of [0.3, 0.42, 2.3, 2.42]) add(x, env(biquad(noise(SR * 0.08), 'bp', 600, 2), 0.001, 0.06), t, 2); return norm(fadeLoop(x), 0.8); },
  trainhorn: () => { const x = buf(1.8); for (const f of [311, 370, 466]) for (let h = 1; h < 9; h++) add(x, sine(1.8, f * h), 0, 1 / h); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 1.5); return norm(env(biquad(x, 'lp', 1800), 0.05, 1.7, 0.4), 0.9); },
  brakes: () => { const x = sine(3.2, t => 2900 + 300 * Math.sin(t * 7)); add(x, biquad(noise(SR * 3.2), 'bp', 3200, 6), 0, 1); add(x, biquad(noise(SR * 3.2), 'lp', 200), 0, 2); return norm(env(x, 0.3, 2.8, 1), 0.6); },
  // storm
  thunder: () => { const n = SR * 6; const x = biquad(noise(n), 'lp', 140); let a = 0; for (let i = 0; i < n; i++) { if (i % 2205 === 0) a = rand(0.3, 1); x[i] *= a * Math.exp(-i / SR * 0.5); } add(x, env(biquad(noise(SR * 0.3), 'hp', 1500), 0.001, 0.25), 0, 0.3); return norm(x, 0.95); },
  crack: () => { const x = env(biquad(noise(SR * 0.6), 'hp', 1200), 0.0005, 0.5, 4); add(x, env(sweepLP(noise(SR * 2.5), t => 2000 * Math.exp(-t * 2) + 60), 0.001, 2.4, 2), 0.02, 2); add(x, env(sine(1.4, t => 45 + 20 * Math.exp(-t * 4)), 0.001, 1.2), 0, 2); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 1.8); return norm(x, 0.99); },
  charge: () => { const x = biquad(impulses(1.3, 250, t => t / 1.3), 'hp', 3000); add(x, sine(1.3, t => 80 + t * 200), 0, 0.15); return norm(env(x, 1.0, 0.3, 1), 0.6); },
  rain: () => { const n = SR * 4; const x = biquad(noise(n), 'hp', 900); const l = biquad(noise(n), 'lp', 600); const d = biquad(impulses(4, 220, () => rand(0.2, 1)), 'bp', 3500, 1.5); for (let i = 0; i < n; i++) x[i] = x[i] * 0.6 + l[i] * 0.5 + d[i] * 0.5; return norm(fadeLoop(x), 0.7); },
  wind: () => { const n = SR * 6; const x = biquad(noise(n), 'bp', 400, 0.6); for (let i = 0; i < n; i++) x[i] *= 0.5 + 0.5 * Math.sin(i / SR * 1.05 + Math.sin(i / SR * 0.3) * 2); return norm(fadeLoop(x, 0.3), 0.6); },
  // ambience beds
  room: () => { const n = SR * 5; const x = biquad(noise(n), 'lp', 250); add(x, sine(5, 50), 0, 0.01); add(x, sine(5, 100), 0, 0.004); return norm(fadeLoop(x, 0.3), 0.25); },
  city: () => { const n = SR * 8; const x = biquad(noise(n), 'lp', 400); for (let i = 0; i < n; i++) x[i] *= 0.7 + 0.3 * Math.sin(i / SR * 0.8); for (let k = 0; k < 6; k++) { const t0 = rand(0.5, 7); add(x, env(sine(0.12, t => 3200 + Math.sin(t * 90) * 600 - t * 4000), 0.01, 0.1), t0, 0.012); add(x, env(sine(0.1, t => 4100 - t * 6000), 0.01, 0.08), t0 + 0.15, 0.01); } return norm(fadeLoop(x, 0.4), 0.45); },
  station: () => { const n = SR * 8; const x = biquad(noise(n), 'lp', 120); const h = biquad(noise(n), 'bp', 2000, 3); for (let i = 0; i < n; i++) x[i] = x[i] * 2 + h[i] * 0.05; add(x, sine(8, 120), 0, 0.01); return norm(fadeLoop(x, 0.4), 0.45); },
  // the watch
  rw_start: () => { const x = sine(0.7, t => 1400 * Math.exp(-t * 5) + 60); const nz = biquad(noise(SR * 0.7), 'bp', 1200, 1); for (let i = 0; i < x.length; i++) x[i] = x[i] * 0.6 + nz[i] * Math.exp(-i / SR * 3); return norm(env(x, 0.005, 0.68, 1.5), 0.6).reverse(); },
  rw_loop: () => { const n = SR * 2; const x = biquad(noise(n), 'bp', 900, 0.7); for (let i = 0; i < n; i++) { const t = i / SR; x[i] *= 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 11); } for (let k = 0; k < 8; k++) add(x, env(sine(0.25, t => 2000 - t * 5000), 0.2, 0.04, 1), k * 0.25, 0.15); return norm(fadeLoop(x), 0.45); },
  ff_loop: () => { const n = SR * 2; const x = buf(2); for (let k = 0; k < 32; k++) add(x, env(biquad(noise(SR * 0.03), 'bp', 4500, 4), 0.0005, 0.02), k / 16, 0.6); add(x, biquad(noise(n), 'bp', 2500, 1), 0, 0.12); for (let k = 0; k < 4; k++) add(x, env(sine(0.5, t => 500 + t * 1400), 0.05, 0.45, 1), k * 0.5, 0.12); return norm(fadeLoop(x), 0.45); },
  slow_start: () => { const x = sine(1.2, t => 300 * Math.exp(-t * 3) + 40); add(x, env(sweepLP(noise(SR * 1.2), t => 3000 * Math.exp(-t * 4) + 100), 0.005, 1.1), 0, 0.4); return norm(env(x, 0.01, 1.15, 1.5), 0.7); },
  slow_loop: () => { const x = buf(2.2); for (const t of [0, 0.28]) add(x, env(sine(0.18, t2 => 52 - t2 * 30), 0.005, 0.16), t, t ? 0.7 : 1); add(x, biquad(noise(x.length), 'lp', 90), 0, 0.3); return norm(fadeLoop(x, 0.02), 0.6); },
  glimpse: () => { const x = buf(1.6); for (const f of [880, 1318, 1760, 2637, 3520]) add(x, env(sine(1.6, f * rand(0.998, 1.002)), 0.2, 1.3, 2), 0, 0.2); add(x, env(biquad(noise(SR * 1.6), 'hp', 6000), 0.4, 1.0), 0, 0.3); return norm(x, 0.45); },
  empty: () => { const x = buf(0.5); for (const t of [0, 0.2]) add(x, env(sine(0.12, 330), 0.002, 0.11, 0.5), t, 0.6); return norm(x, 0.5); },
  tick: () => norm(env(biquad(noise(SR * 0.02), 'bp', 5000, 6), 0.0002, 0.01), 0.3),
  death: () => { const x = env(sine(2.4, t => 48 * Math.exp(-t * 0.4)), 0.003, 2.3, 2); add(x, env(sweepLP(noise(SR * 1.2), t => 1500 * Math.exp(-t * 4) + 60), 0.001, 1.1), 0, 1.2); add(x, env(sine(2.4, 3900), 0.3, 2.0, 1), 0, 0.05); return norm(x, 0.9); },
  heartbeat: () => { const x = buf(0.6); add(x, env(sine(0.15, t => 60 - t * 40), 0.004, 0.14), 0, 1); add(x, env(sine(0.15, t => 55 - t * 40), 0.004, 0.12), 0.22, 0.7); return norm(x, 0.8); },
  win: () => { const x = buf(3); [62, 66, 69, 74].forEach((m, i) => { const f = 440 * Math.pow(2, (m - 69) / 12); add(x, env(ring(3 - i * 0.15, [[f, 1, 1.5], [f * 2, 0.3, 0.8], [f * 3, 0.1, 0.4]]), 0.005, 2.5, 1.5), i * 0.15, 0.4); }); return norm(x, 0.7); },
  ui: () => norm(env(sine(0.05, 1800), 0.001, 0.04), 0.25),
};

const LOOPS = new Set(['sparks', 'hum', 'hiss', 'fire', 'alarm', 'car', 'train', 'rain', 'wind', 'room', 'city', 'station', 'rw_loop', 'ff_loop', 'slow_loop', 'beep']);

// ---------------- music: rendered offline, so it can be played backwards ----------------
const STYLES = {
  title: { bpm: 70, root: 50, prog: [[0, 3, 7, 10], [-4, 0, 3, 7], [-7, -3, 0, 5], [-2, 2, 5, 9]], keys: 1, bass: 0.6, tick: 1, pulse: 0, drum: 0, pad: 1, bars: 8 },
  apartment: { bpm: 84, root: 50, prog: [[0, 3, 7, 10], [-4, 0, 3, 7], [-2, 2, 5, 9], [-5, -2, 2, 5]], keys: 1, bass: 0.8, tick: 1, pulse: 0.4, drum: 0.3, pad: 0.8, bars: 16 },
  street: { bpm: 100, root: 52, prog: [[0, 3, 7, 10], [-4, 0, 3, 7], [-7, -3, 0, 5], [-5, -2, 2, 5]], keys: 0.5, bass: 1, tick: 1, pulse: 1, drum: 0.7, pad: 0.7, bars: 16 },
  subway: { bpm: 76, root: 49, prog: [[0, 3, 7, 11], [1, 5, 8, 12], [0, 3, 7, 10], [-1, 3, 6, 10]], keys: 0.4, bass: 1, tick: 1, pulse: 0.5, drum: 0.9, pad: 1, bars: 16, dark: 1 },
  storm: { bpm: 92, root: 45, prog: [[0, 3, 7, 12], [-4, 0, 3, 8], [-7, -3, 0, 5], [-5, -1, 2, 7]], keys: 0.3, bass: 1, tick: 1, pulse: 0.8, drum: 1, pad: 1.2, bars: 16, strings: 1 },
  ending: { bpm: 72, root: 50, prog: [[0, 4, 7, 11], [5, 9, 12, 16], [-3, 0, 4, 7], [7, 11, 14, 17]], keys: 1, bass: 0.6, tick: 0.3, pulse: 0, drum: 0, pad: 1, bars: 8 },
};
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

async function renderMusic(name) {
  const S = STYLES[name]; const beat = 60 / S.bpm, bar = beat * 4, dur = bar * S.bars;
  const C = new OfflineAudioContext(2, Math.ceil(SR * (dur + 0.01)), SR);
  const out = C.createGain(); out.gain.value = 0.5; out.connect(C.destination);
  const verb = C.createConvolver(); const ir = C.createBuffer(2, SR * 3, SR);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); }
  verb.buffer = ir; const vg = C.createGain(); vg.gain.value = 0.35; verb.connect(vg).connect(out);
  const nb = C.createBuffer(1, SR, SR); { const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  // everything is scheduled twice: once at t and once at t - dur, so the loop tail wraps seamlessly
  const at = (t, fn) => { fn(t); if (t + 4 > dur) fn(t - dur); };
  const osc = (type, f, t, d, g, dest, { a = 0.01, r = 0.3, lp = 0, det = 0, pan = 0 } = {}) => {
    if (t + d + r < 0) return; const o = C.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det;
    const e = C.createGain(); e.gain.setValueAtTime(0, Math.max(0, t)); e.gain.linearRampToValueAtTime(g, Math.max(0, t + a)); e.gain.setValueAtTime(g, Math.max(0, t + d)); e.gain.exponentialRampToValueAtTime(0.0001, Math.max(0.001, t + d + r));
    let n = o; if (lp) { const f2 = C.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = lp; f2.Q.value = 0.5; o.connect(f2); n = f2; }
    const p = C.createStereoPanner(); p.pan.value = pan; n.connect(e).connect(p); p.connect(dest); p.connect(verb);
    o.start(Math.max(0, t)); o.stop(Math.max(0.01, t + d + r + 0.05));
  };
  const nz = (t, d, g, f, q, type = 'bandpass') => { if (t + d < 0) return; const s = C.createBufferSource(); s.buffer = nb; const fl = C.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const e = C.createGain(); e.gain.setValueAtTime(g, Math.max(0, t)); e.gain.exponentialRampToValueAtTime(0.0001, Math.max(0.001, t + d)); s.connect(fl).connect(e).connect(out); s.start(Math.max(0, t), Math.random() * 0.5); s.stop(Math.max(0.01, t + d + 0.02)); };
  const kick = (t, g) => { if (t < 0) return; const o = C.createOscillator(); const e = C.createGain(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.4); o.connect(e).connect(out); o.start(t); o.stop(t + 0.45); };
  let seed = 7; const r = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let b = 0; b < S.bars; b++) {
    const ch = S.prog[b % S.prog.length], t0 = b * bar;
    // pad: detuned saws, slow attack
    for (const iv of ch) for (const det of [-9, 9]) at(t0, t => osc('sawtooth', mtof(S.root + 12 + iv), t, bar * 0.95, 0.03 * S.pad, out, { a: bar * 0.4, r: bar * 0.5, lp: S.dark ? 700 : 1100, det, pan: det / 20 }));
    if (S.strings) for (const iv of ch.slice(1)) at(t0, t => osc('sawtooth', mtof(S.root + 24 + iv), t, bar * 0.9, 0.02, out, { a: bar * 0.3, r: bar * 0.6, lp: 2200, det: r() * 14 - 7, pan: r() - 0.5 }));
    // bass
    for (let k = 0; k < 4; k++) { const t = t0 + k * beat; if (S.bass) at(t, tt => osc('triangle', mtof(S.root - 12 + ch[0]), tt, beat * (S.pulse ? 0.45 : 0.95), 0.18 * S.bass, out, { a: 0.005, r: 0.12, lp: 400 })); }
    if (S.pulse) for (let k = 0; k < 8; k++) at(t0 + k * beat / 2, tt => osc('sawtooth', mtof(S.root + ch[(k % 2) * 2]), tt, beat * 0.2, 0.035 * S.pulse, out, { a: 0.003, r: 0.08, lp: 900 + 500 * Math.sin(b + k), pan: (k % 2) - 0.5 }));
    // keys: arpeggio of the chord, soft electric piano (sine + octave)
    if (S.keys) for (let k = 0; k < 8; k++) { if (r() < 0.3) continue; const iv = ch[(k * 3 + b) % ch.length] + (k % 4 === 3 ? 12 : 0); at(t0 + k * beat / 2, t => { osc('sine', mtof(S.root + 24 + iv), t, 0.1, 0.06 * S.keys, out, { a: 0.003, r: 1.4, pan: r() - 0.5 }); osc('sine', mtof(S.root + 36 + iv), t, 0.05, 0.015 * S.keys, out, { a: 0.002, r: 0.5 }); }); }
    // ticking clock (the watch is always running)
    if (S.tick) for (let k = 0; k < 4; k++) at(t0 + k * beat, t => nz(t, 0.03, 0.12 * S.tick * (k % 2 ? 0.7 : 1), k % 2 ? 4200 : 3400, 8));
    if (S.drum) { for (const k of [0, 2.5]) at(t0 + k * beat, t => kick(t, 0.5 * S.drum)); if (b % 2) at(t0 + 3 * beat, t => nz(t, 0.25, 0.08 * S.drum, 1800, 0.8)); }
  }
  const rendered = await C.startRendering();
  { let pk = 0; for (let ch = 0; ch < 2; ch++) { const d = rendered.getChannelData(ch); for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); } const k = pk > 0 ? 0.8 / pk : 1; for (let ch = 0; ch < 2; ch++) { const d = rendered.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] *= k; } }
  const R = new AudioBuffer({ numberOfChannels: 2, length: rendered.length, sampleRate: SR });
  for (let ch = 0; ch < 2; ch++) { const s = rendered.getChannelData(ch), d = R.getChannelData(ch); for (let i = 0; i < s.length; i++) d[i] = s[s.length - 1 - i]; }
  return { fwd: rendered, rev: R, dur: rendered.duration };
}

// ---------------- runtime ----------------
export class Audio {
  constructor() { this.ctx = null; this.music = true; this.sfx = true; this.loops = new Map(); this.B = {}; this.R = {}; this.musicCache = {}; this.mus = null; this.rate = 1; this.musVol = 0.34; }
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: SR });
    this.master = C.createGain(); this.master.gain.value = 0.9;
    const comp = C.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.25;
    this.master.connect(comp).connect(C.destination);
    // time-distortion filter on the world: closes in slow-mo, opens in fast-forward
    this.world = C.createBiquadFilter(); this.world.type = 'lowpass'; this.world.frequency.value = 20000; this.world.connect(this.master);
    this.sfxBus = C.createGain(); this.sfxBus.gain.value = this.sfx ? 1 : 0; this.sfxBus.connect(this.world);
    this.ambBus = C.createGain(); this.ambBus.gain.value = this.sfx ? 0.8 : 0; this.ambBus.connect(this.world);
    this.uiBus = C.createGain(); this.uiBus.gain.value = this.sfx ? 0.9 : 0; this.uiBus.connect(this.master);
    this.musBus = C.createGain(); this.musBus.gain.value = this.music ? this.musVol : 0; this.musBus.connect(this.master);
    this.verb = C.createConvolver(); this.verbIn = C.createGain(); this.verbIn.gain.value = 0.25; this.verbIn.connect(this.verb).connect(this.world);
    this.setRoom(0.6, 3);
    for (const k in GEN) { const d = GEN[k](k.startsWith('step') ? 0 : 0); this.B[k] = this.toBuf(d); }
    for (const k of Object.keys(GEN).filter(k => k.startsWith('step_'))) this.B[k + '_v'] = [0, 1, 2].map(v => this.toBuf(GEN[k](v)));
    if (this.wantMusic) this.music_(this.wantMusic);
  }
  toBuf(d) { const b = this.ctx.createBuffer(1, d.length, SR); b.getChannelData(0).set(d); return b; }
  rev(name) { if (this.R[name]) return this.R[name]; const s = this.B[name]; const b = this.ctx.createBuffer(1, s.length, SR); const a = s.getChannelData(0), d = b.getChannelData(0); for (let i = 0; i < a.length; i++) d[i] = a[a.length - 1 - i]; return (this.R[name] = b); }
  setRoom(sec, decay) { if (!this.ctx) return; const C = this.ctx, n = Math.floor(SR * sec), b = C.createBuffer(2, n, SR); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); } this.verb.buffer = b; }
  setMusic(on) { this.music = on; if (this.musBus) this.musBus.gain.setTargetAtTime(on ? this.musVol : 0, this.ctx.currentTime, 0.3); }
  setSfx(on) { this.sfx = on; if (this.sfxBus) { const t = this.ctx.currentTime; this.sfxBus.gain.setTargetAtTime(on ? 1 : 0, t, 0.05); this.ambBus.gain.setTargetAtTime(on ? 0.8 : 0, t, 0.05); this.uiBus.gain.setTargetAtTime(on ? 0.9 : 0, t, 0.05); } }
  listener(cam) {
    if (!this.ctx) return; const L = this.ctx.listener, p = cam.position, t = this.ctx.currentTime;
    const f = cam.getWorldDirection(this._v || (this._v = cam.position.clone())); const u = cam.up;
    if (L.positionX) { L.positionX.setValueAtTime(p.x, t); L.positionY.setValueAtTime(p.y, t); L.positionZ.setValueAtTime(p.z, t); L.forwardX.setValueAtTime(f.x, t); L.forwardY.setValueAtTime(f.y, t); L.forwardZ.setValueAtTime(f.z, t); L.upX.setValueAtTime(0, t); L.upY.setValueAtTime(1, t); L.upZ.setValueAtTime(0, t); }
    else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }
  panner(pos, ref = 2, roll = 1.2) { const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 300; this.setPos(p, pos); return p; }
  setPos(p, pos) { const t = this.ctx.currentTime; if (p.positionX) { p.positionX.setValueAtTime(pos.x, t); p.positionY.setValueAtTime(pos.y, t); p.positionZ.setValueAtTime(pos.z, t); } else p.setPosition(pos.x, pos.y, pos.z); }
  /** one-shot. opts: pos (Vector3-like), gain, rate, reverse, bus ('sfx'|'ui'), ref, verb */
  play(name, o = {}) {
    if (!this.ctx || !this.B[name]) return null; const C = this.ctx;
    let b = this.B[name + '_v'] ? this.B[name + '_v'][Math.random() * 3 | 0] : this.B[name];
    if (o.reverse) b = this.rev(name);
    const s = C.createBufferSource(); s.buffer = b; s.playbackRate.value = Math.max(0.25, Math.min(3, (o.rate ?? 1) * (o.ui ? 1 : this.rate)));
    const g = C.createGain(); g.gain.value = o.gain ?? 1; s.connect(g);
    let last = g; if (o.pos) { const p = this.panner(o.pos, o.ref ?? 2); g.connect(p); last = p; }
    last.connect(o.ui ? this.uiBus : this.sfxBus); if (!o.ui && o.verb !== 0) { const vs = C.createGain(); vs.gain.value = o.verb ?? 1; last.connect(vs).connect(this.verbIn); }
    s.start(); return s;
  }
  /** keep a looping sound alive this frame (call every frame while it should play) */
  loop(key, name, o = {}) {
    if (!this.ctx || !this.B[name]) return; const C = this.ctx, t = C.currentTime;
    let L = this.loops.get(key);
    if (!L) {
      const s = C.createBufferSource(); s.buffer = this.B[name]; s.loop = true; const g = C.createGain(); g.gain.value = 0; s.connect(g);
      let last = g, p = null; if (o.pos) { p = this.panner(o.pos, o.ref ?? 3, o.roll ?? 1.2); g.connect(p); last = p; }
      last.connect(o.ui ? this.uiBus : o.amb ? this.ambBus : this.sfxBus);
      if (!o.ui && !o.amb) { const vs = C.createGain(); vs.gain.value = 0.6; last.connect(vs).connect(this.verbIn); }
      s.start(0, Math.random() * this.B[name].duration); L = { s, g, p, live: true, base: o.rate ?? 1 }; this.loops.set(key, L);
    }
    L.live = true; L.g.gain.setTargetAtTime(o.gain ?? 1, t, 0.05);
    const r = Math.max(0.2, Math.min(3, (o.rate ?? 1) * (o.ui ? 1 : this.rate))); L.s.playbackRate.setTargetAtTime(r, t, 0.05);
    if (L.p && o.pos) this.setPos(L.p, o.pos);
  }
  /** end of frame: fade out loops nobody refreshed */
  endFrame() {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    for (const [k, L] of this.loops) { if (!L.live) { L.g.gain.setTargetAtTime(0, t, 0.06); L.dead = (L.dead || 0) + 1; if (L.dead > 30) { try { L.s.stop(); } catch { } this.loops.delete(k); } } else L.dead = 0; L.live = false; }
  }
  stopAll() { for (const [, L] of this.loops) { try { L.s.stop(); } catch { } } this.loops.clear(); }
  /** world time scale → pitch of everything + filter */
  setTime(scale, mode) {
    this.rate = scale > 0 ? Math.max(0.45, Math.min(1.5, Math.pow(scale, 0.35))) : 1;
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.world.frequency.setTargetAtTime(mode === 'slow' ? 1400 : mode === 'rewind' ? 2600 : 20000, t, 0.08);
    this.setMusicRate(mode === 'rewind' ? -1.5 : mode === 'slow' ? 0.72 : mode === 'fast' ? 1.25 : mode === 'dead' ? 0.6 : 1);
  }
  async music_(name) {
    if (!this.ctx) return; if (!this.musicCache[name]) this.musicCache[name] = renderMusic(name);
    const m = await this.musicCache[name]; if (this.wantMusic !== name || (this.mus && this.mus.name === name)) return;
    this.stopMusic(); this.mus = { name, m, pos: 0, dir: 1, rate: 1, src: null, at: this.ctx.currentTime }; this.startMus();
  }
  playMusic(name) { this.wantMusic = name; this.music_(name); }
  prerender(names) { if (!this.ctx) return; for (const n of names) if (!this.musicCache[n]) this.musicCache[n] = renderMusic(n); }
  startMus() {
    const M = this.mus, C = this.ctx; if (!M) return;
    const s = C.createBufferSource(); s.buffer = M.dir > 0 ? M.m.fwd : M.m.rev; s.loop = true; s.playbackRate.value = M.rate;
    const g = C.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(1, C.currentTime, 0.05); s.connect(g).connect(this.musBus);
    const off = M.dir > 0 ? M.pos : M.m.dur - M.pos; s.start(0, ((off % M.m.dur) + M.m.dur) % M.m.dur); M.src = s; M.g = g; M.at = C.currentTime;
  }
  musPos() { const M = this.mus; if (!M) return 0; const el = (this.ctx.currentTime - M.at) * M.rate * M.dir; return (((M.pos + el) % M.m.dur) + M.m.dur) % M.m.dur; }
  setMusicRate(r) {
    const M = this.mus; if (!M) return; const dir = r < 0 ? -1 : 1, rate = Math.abs(r);
    if (dir === M.dir && Math.abs(rate - M.rate) < 1e-3) return;
    M.pos = this.musPos(); M.at = this.ctx.currentTime;
    if (dir !== M.dir) { const old = M.src, og = M.g; og.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03); setTimeout(() => { try { old.stop(); } catch { } }, 200); M.dir = dir; M.rate = rate; this.startMus(); }
    else { M.rate = rate; M.src.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.08); }
  }
  stopMusic() { const M = this.mus; if (!M) return; try { M.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2); const s = M.src; setTimeout(() => { try { s.stop(); } catch { } }, 900); } catch { } this.mus = null; }
}
export { LOOPS };
