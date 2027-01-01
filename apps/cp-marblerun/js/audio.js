// Marble Run Simulator — sound. Every sample is synthesised once into an AudioBuffer when the game starts;
// nothing here feeds back into itself, and the master bus ends in a limiter and a soft clipper so it can never blast.
let ctx = null, master, musicBus, sfxBus, rollBus, outNode, B = {}, ready = false;
export const settings = { music: 0.55, sfx: 0.85, muted: false };
try { Object.assign(settings, JSON.parse(localStorage.getItem('mrs.audio') || '{}')); } catch { }

const SR = 44100;
function buf(sec, fn, ch = 1) {
  const n = Math.floor(sec * SR), b = ctx.createBuffer(ch, n, SR);
  for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); fn(d, n, c); }
  return b;
}
function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// modal impact: a few decaying partials plus a short noise transient
function modal(sec, partials, noise = 0.3, noiseDecay = 0.004, seed = 1, lp = 0) {
  const r = rnd(seed);
  return buf(sec, (d, n) => {
    let lpS = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      let v = 0;
      for (const [f, a, dec] of partials) v += a * Math.sin(2 * Math.PI * f * t + f) * Math.exp(-t / dec);
      let nz = (r() * 2 - 1) * noise * Math.exp(-t / noiseDecay);
      if (lp) { lpS += (nz - lpS) * lp; nz = lpS; }
      d[i] = (v + nz) * Math.min(1, t * SR / 8);
    }
    norm(d);
  });
}
function norm(d, peak = 0.9) { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / m; }
const jit = (r, f, j = 0.06) => f * (1 + (r() * 2 - 1) * j);

function build() {
  const r = rnd(7);
  B.glass = [0, 1, 2, 3].map(k => modal(0.09, [[jit(r, 3150), 1, 0.012], [jit(r, 4980), 0.7, 0.008], [jit(r, 7300), 0.45, 0.005], [jit(r, 10400), 0.25, 0.003]], 0.5, 0.0012, 11 + k));
  B.wood = [0, 1, 2, 3].map(k => modal(0.16, [[jit(r, 540, 0.12), 1, 0.03], [jit(r, 1250, 0.1), 0.55, 0.016], [jit(r, 2350), 0.3, 0.008], [jit(r, 165), 0.7, 0.02]], 0.6, 0.0025, 21 + k, 0.45));
  B.acrylic = [0, 1, 2].map(k => modal(0.18, [[jit(r, 1380), 1, 0.04], [jit(r, 2620), 0.6, 0.025], [jit(r, 4150), 0.4, 0.014], [jit(r, 6100), 0.2, 0.008]], 0.45, 0.0015, 31 + k));
  B.metal = [0, 1].map(k => modal(0.9, [[jit(r, 1660, 0.02), 1, 0.35], [jit(r, 4520, 0.02), 0.5, 0.18], [jit(r, 8350, 0.02), 0.25, 0.07], [jit(r, 2810, 0.02), 0.3, 0.22]], 0.35, 0.002, 41 + k));
  B.table = [0, 1].map(k => modal(0.22, [[jit(r, 210, 0.1), 1, 0.045], [jit(r, 470), 0.6, 0.03], [jit(r, 980), 0.25, 0.012], [jit(r, 95), 0.6, 0.05]], 0.5, 0.004, 51 + k, 0.25));
  B.floor = [modal(0.35, [[120, 1, 0.07], [260, 0.7, 0.05], [610, 0.3, 0.02]], 0.7, 0.006, 61, 0.2)];
  // xylophone: C-major pentatonic, real bar partials (1 : 3.93 : 9.6)
  const NOTES = [72, 74, 76, 79, 81, 84, 86, 88, 91].map(m => 440 * Math.pow(2, (m - 69) / 12));
  B.xylo = NOTES.map((f, k) => modal(1.6, [[f, 1, 0.5], [f * 3.93, 0.35, 0.12], [f * 9.6, 0.12, 0.03], [f * 2, 0.05, 0.3]], 0.25, 0.002, 71 + k));
  B.chime = [0, 1, 2, 3, 4, 5].map(k => { const f = 880 * Math.pow(2, [0, 4, 7, 12, 16, 19][k] / 12); return modal(2.4, [[f, 1, 0.9], [f * 2.76, 0.4, 0.4], [f * 5.4, 0.2, 0.15], [f * 0.5, 0.15, 1.1]], 0.1, 0.002, 81 + k); });
  B.clack = [modal(0.12, [[880, 1, 0.02], [1960, 0.7, 0.012], [3400, 0.4, 0.006]], 0.8, 0.002, 91)];
  B.tick = [modal(0.06, [[2400, 1, 0.006], [5200, 0.5, 0.003]], 0.5, 0.001, 93)];
  B.place = [0, 1, 2].map(k => modal(0.25, [[jit(r, 310, 0.1), 1, 0.05], [jit(r, 760), 0.55, 0.03], [jit(r, 1500), 0.3, 0.012], [jit(r, 120), 0.8, 0.04]], 0.5, 0.003, 101 + k, 0.4));
  B.pop = [buf(0.18, (d, n) => { const rr = rnd(5); for (let i = 0; i < n; i++) { const t = i / SR, f = 900 - 2600 * t; d[i] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.05) * 0.8 + (rr() * 2 - 1) * Math.exp(-t / 0.01) * 0.3; } norm(d); })];
  B.ui = [modal(0.05, [[1800, 1, 0.01], [3600, 0.3, 0.005]], 0.2, 0.001, 111)];
  B.error = [buf(0.25, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; d[i] = (Math.sin(2 * Math.PI * 160 * t) + 0.5 * Math.sin(2 * Math.PI * 240 * t)) * Math.exp(-t / 0.08) * 0.5; } norm(d, 0.6); })];
  // loops
  B.noise = buf(2, (d, n) => { const rr = rnd(9); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < n; i++) { const w = rr() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; } });
  B.motor = buf(2, (d, n) => { const rr = rnd(13); let lp = 0; for (let i = 0; i < n; i++) { const t = i / SR; lp += ((rr() * 2 - 1) - lp) * 0.08; const tick = Math.exp(-((t * 15) % 1) * 30); d[i] = Math.sin(2 * Math.PI * 100 * t) * 0.25 + Math.sin(2 * Math.PI * 200 * t) * 0.12 + Math.sin(2 * Math.PI * 300 * t + 1) * 0.06 + lp * 0.25 + tick * 0.35 * Math.sin(2 * Math.PI * 2600 * t); } norm(d, 0.6); });
  B.crackle = buf(4, (d, n) => { const rr = rnd(17); let lp = 0; for (let i = 0; i < n; i++) { lp += ((rr() * 2 - 1) - lp) * 0.02; d[i] = lp * 0.4 + (rr() < 0.0007 ? (rr() * 2 - 1) * 0.8 : 0); } });
  // drum one-shots
  B.kick = buf(0.4, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR, f = 48 + 70 * Math.exp(-t / 0.03); d[i] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.16); } norm(d); });
  B.brush = buf(0.5, (d, n) => { const rr = rnd(3); let a = 0, bq = 0; for (let i = 0; i < n; i++) { const t = i / SR, w = rr() * 2 - 1; a += (w - a) * 0.35; bq += (a - bq) * 0.5; d[i] = (a - bq) * Math.exp(-t / 0.12) * Math.min(1, t / 0.01); } norm(d); });
  B.hat = buf(0.08, (d, n) => { const rr = rnd(4); let p = 0; for (let i = 0; i < n; i++) { const t = i / SR, w = rr() * 2 - 1; d[i] = (w - p) * Math.exp(-t / 0.018); p = w; } norm(d); });
  B.rim = [modal(0.08, [[1700, 1, 0.012], [820, 0.6, 0.02]], 0.6, 0.002, 7)];
}

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -9; comp.knee.value = 6; comp.ratio.value = 14; comp.attack.value = 0.002; comp.release.value = 0.2;
  const clip = ctx.createWaveShaper(), curve = new Float32Array(2048);
  for (let i = 0; i < 2048; i++) { const x = i / 1023.5 - 1; curve[i] = Math.tanh(x * 1.2) / Math.tanh(1.2); }
  clip.curve = curve; clip.oversample = '2x';
  master.connect(comp).connect(clip).connect(ctx.destination);
  outNode = clip;
  musicBus = ctx.createGain(); musicBus.connect(master);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  rollBus = ctx.createGain(); rollBus.gain.value = 1; rollBus.connect(sfxBus);
  build();
  applyVolumes();
  ready = true;
}
export function applyVolumes() {
  if (!ctx) return;
  const m = settings.muted ? 0 : 1;
  musicBus.gain.setTargetAtTime(settings.music * 0.55 * m, ctx.currentTime, 0.05);
  sfxBus.gain.setTargetAtTime(settings.sfx * m, ctx.currentTime, 0.05);
  try { localStorage.setItem('mrs.audio', JSON.stringify(settings)); } catch { }
}

function play(b, { gain = 1, rate = 1, pan = 0, when = 0, bus = sfxBus } = {}) {
  if (!ready || !b) return;
  const s = ctx.createBufferSource(); s.buffer = Array.isArray(b) ? b[Math.floor(Math.random() * b.length)] : b;
  s.playbackRate.value = rate;
  const g = ctx.createGain(); g.gain.value = gain;
  const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
  s.connect(g).connect(p).connect(bus);
  s.start(when || ctx.currentTime);
  return s;
}

// recent-hit limiter so a pile of marbles can't machine-gun the same sample
let budget = 0, lastT = 0;
function allow(cost = 1) {
  const t = ctx ? ctx.currentTime : 0;
  budget = Math.max(0, budget - (t - lastT) * 60); lastT = t;
  if (budget > 26) return false;
  budget += cost; return true;
}

export const sfx = {
  // s = change in speed (cm/s), mat = what it hit, near = 0..1 loudness from distance
  hit(mat, s, pan, near = 1, kind = 'glass') {
    if (!ready || near < 0.03) return;
    const loud = Math.min(1, Math.pow(s / 160, 0.9)) * near;
    if (loud < 0.012 || !allow(loud > 0.2 ? 1 : 0.5)) return;
    const steel = kind === 'steel';
    const b = mat === 'marble' ? B.glass : mat === 'acrylic' ? B.acrylic : mat === 'metal' ? B.metal : mat === 'table' ? B.table : mat === 'floor' ? B.floor : mat === 'gate' ? B.clack : B.wood;
    const rate = (steel ? 0.82 : 1) * (0.94 + Math.random() * 0.12) * (mat === 'marble' && steel ? 0.7 : 1);
    play(b, { gain: loud * (mat === 'marble' ? 0.7 : mat === 'metal' ? 0.35 : 0.85), rate, pan });
  },
  note(k, v, pan, near = 1) { if (!ready) return; play(B.xylo[Math.max(0, Math.min(B.xylo.length - 1, k))], { gain: Math.min(1, 0.25 + v / 120) * 0.7 * near, pan }); },
  chime(n, pan) { if (!ready) return; play(B.chime[n % B.chime.length], { gain: 0.42, pan }); },
  clack(pan, near = 1) { if (ready && allow(0.5)) play(B.clack, { gain: 0.5 * near, rate: 0.9 + Math.random() * 0.2, pan }); },
  tick(pan, near = 1) { if (ready) play(B.tick, { gain: 0.35 * near, rate: 0.9 + Math.random() * 0.2, pan }); },
  place() { if (ready) play(B.place, { gain: 0.8, rate: 0.92 + Math.random() * 0.16 }); },
  remove() { if (ready) play(B.pop, { gain: 0.5 }); },
  ui() { if (ready) play(B.ui, { gain: 0.35 }); },
  error() { if (ready) play(B.error, { gain: 0.5 }); },
  fanfare() {
    if (!ready) return;
    const t = ctx.currentTime;
    [0, 1, 2, 3, 4, 5].forEach((k, i) => play(B.chime[k], { gain: 0.35, when: t + i * 0.11 }));
  },
};

// ---------------------------------------------------------------- rolling (continuous voices)
const voices = [];
function voice() {
  const s = ctx.createBufferSource(); s.buffer = B.noise; s.loop = true; s.loopStart = Math.random();
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3000; lp.Q.value = 0.5;
  const g = ctx.createGain(); g.gain.value = 0;
  const p = ctx.createStereoPanner();
  s.connect(bp).connect(lp).connect(g).connect(p).connect(rollBus);
  s.start();
  return { s, bp, lp, g, p };
}
// list = [{ speed, mat, pan, near, steel }] sorted loudest first (8 voices max)
export function rolling(list) {
  if (!ready) return;
  while (voices.length < 8) voices.push(voice());
  const t = ctx.currentTime;
  voices.forEach((v, i) => {
    const m = list[i];
    let gain = 0;
    if (m && m.mat && m.mat !== 'lift') {
      const sp = Math.min(260, m.speed);
      let f, q, lpF, k;
      if (m.mat === 'acrylic') { f = 600 + sp * 10; q = 1.1; lpF = 6000; k = 0.17; }
      else if (m.mat === 'metal') { f = 1600 + sp * 8; q = 2; lpF = 7000; k = 0.08; }
      else if (m.mat === 'table' || m.mat === 'floor') { f = 160 + sp * 2.2; q = 0.7; lpF = 1200; k = 0.3; }
      else if (m.mat === 'marble') { f = 2500; q = 2; lpF = 8000; k = 0.03; }
      else { f = 170 + sp * 3.4; q = 0.75; lpF = 1800 + sp * 10; k = 0.32; }   // wood
      if (m.steel) { f *= 1.25; k *= 1.15; }
      gain = Math.pow(Math.min(1, sp / 140), 1.4) * k * m.near;
      v.bp.frequency.setTargetAtTime(f, t, 0.03); v.bp.Q.setTargetAtTime(q, t, 0.05); v.lp.frequency.setTargetAtTime(lpF, t, 0.05);
      v.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, m.pan)), t, 0.05);
    }
    v.g.gain.setTargetAtTime(gain, t, gain > v.g.gain.value ? 0.015 : 0.06);
  });
}

// lift motor hum, on while any lift is running
let motor = null;
export function motorOn(on, near = 1) {
  if (!ready) return;
  if (on && !motor) {
    const s = ctx.createBufferSource(); s.buffer = B.motor; s.loop = true;
    const g = ctx.createGain(); g.gain.value = 0; s.connect(g).connect(sfxBus); s.start();
    motor = { s, g };
  }
  if (motor) motor.g.gain.setTargetAtTime(on ? 0.1 * near : 0, ctx.currentTime, 0.2);
}

// ---------------------------------------------------------------- music: a slow, warm lo-fi jazz loop, generated live
// Electric piano (FM), upright bass, brushed drums, a vibraphone line and a little vinyl crackle.
const midi = m => 440 * Math.pow(2, (m - 69) / 12);
const SONG = [
  // [root, chord tones (semitones above root)] — two 8-bar sections in D major
  [[55, [0, 4, 7, 11, 14]], [54, [0, 3, 7, 10, 14]], [52, [0, 3, 7, 10, 14]], [57, [0, 4, 7, 10, 13]], [55, [0, 4, 7, 11, 14]], [54, [0, 3, 7, 10]], [59, [0, 3, 7, 10, 14]], [57, [0, 5, 7, 10, 14]]],
  [[50, [0, 4, 7, 11, 14]], [59, [0, 3, 7, 10]], [55, [0, 4, 7, 11, 18]], [57, [0, 4, 7, 10, 14]], [52, [0, 3, 7, 10, 14]], [57, [0, 4, 7, 10, 13]], [50, [0, 4, 7, 11, 14]], [57, [0, 5, 7, 10, 14]]],
];
const BPM = 78, SPB = 60 / BPM;
let mus = null;
function ep(t, f, vel, dur) {
  const o = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
  o.frequency.value = f; mod.frequency.value = f * 1.0; mg.gain.setValueAtTime(f * 1.6 * vel, t); mg.gain.exponentialRampToValueAtTime(f * 0.08, t + 0.6);
  mod.connect(mg).connect(o.frequency);
  const trem = ctx.createOscillator(), tg = ctx.createGain(); trem.frequency.value = 4.6; tg.gain.value = 0.12;
  const amp = ctx.createGain(); amp.gain.value = 0.88; trem.connect(tg).connect(amp.gain);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.085 * vel, t + 0.008); g.gain.exponentialRampToValueAtTime(0.03 * vel, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(amp).connect(g).connect(mus.epBus);
  for (const x of [o, mod, trem]) { x.start(t); x.stop(t + dur + 0.05); }
}
function bass(t, f, dur) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f; lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(260, t + 0.25);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32, t + 0.012); g.gain.exponentialRampToValueAtTime(0.12, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(lp); o2.connect(lp); lp.connect(g).connect(musicBus);
  for (const x of [o, o2]) { x.start(t); x.stop(t + dur + 0.05); }
}
function vibe(t, f, dur) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain();
  o.frequency.value = f; o2.frequency.value = f * 4; g2.gain.value = 0.08;
  const trem = ctx.createOscillator(), tg = ctx.createGain(), amp = ctx.createGain(); trem.frequency.value = 5.5; tg.gain.value = 0.3; amp.gain.value = 0.7; trem.connect(tg).connect(amp.gain);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(amp); o2.connect(g2).connect(amp); amp.connect(g).connect(mus.verbIn);
  for (const x of [o, o2, trem]) { x.start(t); x.stop(t + dur + 0.05); }
}
function drum(b, t, gain, rate = 1, hp = 0) {
  const s = ctx.createBufferSource(); s.buffer = Array.isArray(b) ? b[0] : b; s.playbackRate.value = rate;
  const g = ctx.createGain(); g.gain.value = gain;
  let node = s;
  if (hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; s.connect(f); node = f; }
  node.connect(g).connect(mus.drumBus); s.start(t);
}
function scheduleBar(bar, t0) {
  const sec = SONG[Math.floor(bar / 8) % SONG.length], [root, tones] = sec[bar % 8];
  const next = sec[(bar + 1) % 8][0], swing = 0.62;
  const r = mus.r;
  // EP: chord on 1 and a push on the "and" of 2; voice it around middle C
  const voicing = tones.slice(1).map(s => { let m = root + 12 + s; while (m > 74) m -= 12; while (m < 58) m += 12; return m; });
  const hits = r() < 0.5 ? [[0, 1.9], [1.5 + swing - 0.5, 2.4]] : [[0, 1.4], [2.5 + (swing - 0.5), 1.4], [3.5, 0.6]];
  for (const [beat, len] of hits) voicing.forEach((m, i) => ep(t0 + beat * SPB + i * 0.012, midi(m), 0.55 + r() * 0.25, len * SPB + 0.6));
  // walking-ish bass
  const steps = [root - 12, root - 12 + (r() < 0.5 ? 7 : tones[2]), root - 12 + tones[1], next - 12 + (r() < 0.5 ? -1 : 2)];
  steps.forEach((m, i) => bass(t0 + i * SPB, midi(m), SPB * 0.95));
  // brushes
  for (let i = 0; i < 4; i++) {
    const b = t0 + i * SPB;
    if (i === 0 || (i === 2 && r() < 0.7)) drum(B.kick, b, 0.55);
    if (i % 2 === 1) drum(B.brush, b, 0.32);
    drum(B.hat, b, 0.10, 1, 5000); drum(B.hat, b + SPB * swing, 0.07, 1.1, 5000);
    if (r() < 0.12) drum(B.rim, b + SPB * swing, 0.12);
  }
  // vibraphone: a sparse line from the chord, every other bar
  if (bar % 2 === 0 || r() < 0.3) {
    const n = 1 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) { const m = root + 24 + tones[Math.floor(r() * tones.length)]; vibe(t0 + (i * 1.5 + (r() < 0.5 ? 0.5 : swing)) * SPB, midi(m > 88 ? m - 12 : m), 1.8); }
  }
}
export function startMusic() {
  if (!ready || mus) return;
  const r = rnd(Date.now() & 0xffff);
  const epBus = ctx.createGain(); epBus.gain.value = 1;
  const warm = ctx.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 3200; epBus.connect(warm).connect(musicBus);
  const drumBus = ctx.createGain(); drumBus.gain.value = 0.8; drumBus.connect(musicBus);
  // "room": a few fixed echoes (no feedback)
  const verbIn = ctx.createGain(); verbIn.connect(musicBus);
  for (const [d, g] of [[0.19, 0.25], [0.37, 0.14], [0.61, 0.07]]) { const dl = ctx.createDelay(1); dl.delayTime.value = d; const gg = ctx.createGain(); gg.gain.value = g; verbIn.connect(dl).connect(gg).connect(musicBus); }
  const cr = ctx.createBufferSource(); cr.buffer = B.crackle; cr.loop = true; const cg = ctx.createGain(); cg.gain.value = 0.05; cr.connect(cg).connect(musicBus); cr.start();
  mus = { r, epBus, drumBus, verbIn, cr, bar: 0, next: ctx.currentTime + 0.2 };
  mus.timer = setInterval(() => {
    while (mus && mus.next < ctx.currentTime + 0.6) { scheduleBar(mus.bar, mus.next); mus.bar++; mus.next += 4 * SPB; }
  }, 120);
}
export function stopMusic() { if (!mus) return; clearInterval(mus.timer); try { mus.cr.stop(); } catch { } mus = null; }
export const audioReady = () => ready;
// test hook: peak / RMS of what actually reaches the speakers, per bus
export function meter() {
  const mk = node => { const an = ctx.createAnalyser(); an.fftSize = 2048; node.connect(an); return an; };
  const taps = { out: mk(outNode), music: mk(musicBus), sfx: mk(sfxBus) }, buf = new Float32Array(2048), stats = {};
  for (const k in taps) stats[k] = { peak: 0, sum: 0, n: 0 };
  const id = setInterval(() => { for (const k in taps) { taps[k].getFloatTimeDomainData(buf); const s = stats[k]; for (const v of buf) { s.peak = Math.max(s.peak, Math.abs(v)); s.sum += v * v; s.n++; } } }, 40);
  return () => { clearInterval(id); const o = {}; for (const k in stats) o[k] = { peak: +stats[k].peak.toFixed(3), rms: +Math.sqrt(stats[k].sum / Math.max(1, stats[k].n)).toFixed(4) }; return o; };
}
