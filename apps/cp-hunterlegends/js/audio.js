// The Hunter-Legends — every sound is made live with Web Audio (no files). Stone-room reverb, footsteps,
// steel, bowstrings, undead groans, spider chitter, magic, and an adaptive dark-fantasy score:
// low strings + choir while exploring, war drums + ostinato in combat, everything in a boss fight,
// and a warm harp-and-lute tune in the Hunter's Hall.
let ctx = null, master, sfxBus, musicBus, ambBus, reverb, meter;
let noiseBuf = null, brownBuf = null, started = false, paused = false;
const S = { music: 0.7, sfx: 1 };
const L = { x: 0, z: 0 };
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;

function makeNoise(seconds, brown) {
  const b = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; } }
  return b;
}
function makeHallIR(seconds) {   // a stone vault: dense early reflections, long dark tail
  const sr = ctx.sampleRate, len = sr * seconds, b = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) { const t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2.1) * 0.4 * (t < 0.01 ? t / 0.01 : 1); }
    for (let k = 0; k < 30; k++) { const at = Math.floor((0.008 + Math.random() * 0.12) * sr), g = (Math.random() - 0.5) * 0.7; for (let j = 0; j < 40; j++) d[at + j] += g * Math.exp(-j / 10); }
    let lp = 0; for (let i = 0; i < len; i++) { const t = i / sr; const a = 0.5 - Math.min(0.42, t * 0.15); lp += (d[i] - lp) * a; d[i] = lp; }
  }
  return b;
}
export function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  const wake = () => { if (ctx.state !== 'running') ctx.resume(); };
  addEventListener('keydown', wake); addEventListener('pointerdown', wake);
  master = ctx.createGain(); master.gain.value = 0.95;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.25;
  const makeup = ctx.createGain(); makeup.gain.value = 3.6;
  const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -2; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.08;
  master.connect(comp).connect(makeup).connect(limit).connect(ctx.destination);
  meter = ctx.createAnalyser(); meter.fftSize = 2048; limit.connect(meter);
  reverb = ctx.createConvolver(); reverb.buffer = makeHallIR(3.2);
  const rv = ctx.createGain(); rv.gain.value = 0.55; reverb.connect(rv).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = S.sfx; sfxBus.connect(master);
  const sr = ctx.createGain(); sr.gain.value = 0.32; sfxBus.connect(sr).connect(reverb);
  ambBus = ctx.createGain(); ambBus.gain.value = S.sfx; ambBus.connect(master);
  const ar = ctx.createGain(); ar.gain.value = 0.5; ambBus.connect(ar).connect(reverb);
  musicBus = ctx.createGain(); musicBus.gain.value = S.music * 1.6; musicBus.connect(master);
  const ms = ctx.createGain(); ms.gain.value = 0.55; musicBus.connect(ms).connect(reverb);
  noiseBuf = makeNoise(4, false); brownBuf = makeNoise(4, true);
}
const loopSrc = buf => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random(); return s; };
function filt(type, f, q = 0.7) { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }
function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
function panner(p) { const n = ctx.createStereoPanner(); n.pan.value = Math.max(-1, Math.min(1, p)); return n; }
const ok = () => ctx && !paused && ctx.state === 'running';

export function setMusic(v) { S.music = v; if (musicBus) musicBus.gain.setTargetAtTime(v * 1.6, ctx.currentTime, 0.3); }
export function setSfx(v) { S.sfx = v; if (sfxBus) { sfxBus.gain.setTargetAtTime(v, ctx.currentTime, 0.1); ambBus.gain.setTargetAtTime(v, ctx.currentTime, 0.1); } }
export function pause(p) { paused = p; if (ctx) master.gain.setTargetAtTime(p ? 0.3 : 0.95, ctx.currentTime, 0.15); }
export function listener(x, z) { L.x = x; L.z = z; }
function place(p, range = 26) {
  if (!p) return { g: 1, pan: 0 };
  const dx = p.x - L.x, dz = p.z - L.z, d = Math.hypot(dx, dz);
  return { g: Math.max(0, 1 - d / range) ** 1.4, pan: Math.max(-0.85, Math.min(0.85, dx / 10)) };
}
function burst(t, { f = 1000, q = 1, type = 'bandpass', a = 0.002, d = 0.05, g = 0.5, pan = 0, dest = sfxBus, buf = noiseBuf, f1 = null }) {
  const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const fl = filt(type, f, q); if (f1) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0005, t + a + d);
  s.connect(fl).connect(e).connect(panner(pan)).connect(dest); s.start(t, Math.random() * 3); s.stop(t + a + d + 0.05);
}
function tone(t, f, { type = 'sine', a = 0.005, d = 0.3, g = 0.3, f1 = null, pan = 0, dest = sfxBus, det = 0, lp = 0 } = {}) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = det;
  if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + a + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0005, t + a + d);
  let n = o; if (lp) { const fl = filt('lowpass', lp, 0.8); o.connect(fl); n = fl; }
  n.connect(e).connect(panner(pan)).connect(dest); o.start(t); o.stop(t + a + d + 0.05);
}
function bell(t, f, g = 0.2, pan = 0, dest = sfxBus, len = 1.6) {
  for (const [m, gg] of [[1, 1], [2.76, 0.4], [5.4, 0.18], [8.9, 0.08]]) tone(t, f * m, { d: len / m ** 0.5, g: g * gg, pan, dest });
}
const ksCache = new Map();
function ks(m, bright = 0.5) {   // Karplus-Strong plucked string, cached per note
  const key = m + '|' + bright; if (ksCache.has(key)) return ksCache.get(key);
  const sr = ctx.sampleRate, f = hz(m), N = Math.round(sr / f), len = Math.floor(sr * 2.4), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
  const buf = new Float32Array(N); for (let i = 0; i < N; i++) buf[i] = Math.random() * 2 - 1;
  let p = 0; const k = 0.5 - 0.004 * (1 - bright), damp = 0.996 + bright * 0.0025;
  for (let i = 0; i < len; i++) { const nx = (p + 1) % N; const v = (buf[p] * k + buf[nx] * (1 - k)) * damp; d[i] = buf[p]; buf[p] = v; p = nx; }
  ksCache.set(key, b); return b;
}
function pluck(t, m, v = 0.2, pan = 0, dest = musicBus, bright = 0.5) {
  const s = ctx.createBufferSource(); s.buffer = ks(m, bright);
  const e = ctx.createGain(); e.gain.value = v; s.connect(e).connect(panner(pan)).connect(dest); s.start(t); s.stop(t + 2.4);
}

// ------------------------------------------------------------------ SFX ------------------------------------------------------------------
export function step(k = 1, armor = 0) {   // boots on stone; armor adds a jingle
  if (!ok()) return; const t = ctx.currentTime;
  burst(t, { f: 260 + Math.random() * 80, q: 1.1, a: 0.002, d: 0.06, g: 0.22 * k, buf: brownBuf });
  burst(t + 0.004, { f: 2600 + Math.random() * 1500, q: 1.5, a: 0.001, d: 0.025, g: 0.07 * k });
  if (armor > 0.5) for (let i = 0; i < 3; i++) tone(t + 0.01 + i * 0.012, 3200 + Math.random() * 1800, { type: 'triangle', d: 0.05, g: 0.012 * armor });
}
export function swing(heavy = 0, pitch = 1) {
  if (!ok()) return; const t = ctx.currentTime;
  burst(t, { f: (900 + heavy * -400) * pitch, f1: (2600 - heavy * 1200) * pitch, q: 1.2, a: 0.05 + heavy * 0.05, d: 0.14 + heavy * 0.08, g: 0.32 + heavy * 0.15 });
  burst(t + 0.02, { f: 400 * pitch, q: 0.7, a: 0.04, d: 0.12, g: 0.1 + heavy * 0.12, buf: brownBuf });
}
export function hit(p, { armor = false, crit = false, heavy = 0, undead = true } = {}) {
  if (!ok()) return; const t = ctx.currentTime, { g, pan } = place(p);
  burst(t, { f: 180, q: 0.8, a: 0.002, d: 0.12 + heavy * 0.08, g: 0.6 * g, pan, buf: brownBuf });
  burst(t, { f: undead ? 900 : 1400, q: 1.5, a: 0.002, d: 0.07, g: 0.35 * g, pan });
  tone(t, 90 + heavy * -20, { d: 0.14, g: 0.25 * g, f1: 45, pan });
  if (armor) { for (const f of [1800, 2650, 3900]) tone(t, f + rnd(80), { type: 'triangle', d: 0.35, g: 0.05 * g, pan }); }
  if (crit) { burst(t + 0.01, { f: 4000, q: 2, d: 0.08, g: 0.3 * g, pan }); tone(t + 0.01, 1300, { type: 'square', d: 0.1, g: 0.05 * g, f1: 600, pan }); }
}
export function bowDraw(k = 1) { if (!ok()) return; const t = ctx.currentTime; for (let i = 0; i < 6; i++) burst(t + i * 0.05, { f: 600 + i * 180, q: 6, a: 0.01, d: 0.05, g: 0.05 * k }); }
export function bowShot(power = 1, cross = false) {
  if (!ok()) return; const t = ctx.currentTime;
  if (cross) { burst(t, { f: 1500, q: 1, d: 0.06, g: 0.5 }); tone(t, 210, { type: 'triangle', d: 0.18, g: 0.2, f1: 120 }); }
  else { tone(t, 120 + power * 40, { type: 'triangle', d: 0.22, g: 0.3, f1: 85 }); tone(t, 330, { type: 'sawtooth', d: 0.06, g: 0.05, lp: 1200 }); }
  burst(t + 0.01, { f: 2800, f1: 900, q: 1.2, a: 0.02, d: 0.22, g: 0.18 + power * 0.1 });
}
export function arrowHit(p, wall = false) {
  if (!ok()) return; const t = ctx.currentTime, { g, pan } = place(p);
  if (wall) { burst(t, { f: 2200, q: 2, d: 0.03, g: 0.4 * g, pan }); tone(t, 520, { type: 'triangle', d: 0.12, g: 0.08 * g, f1: 380, pan }); }
  else { burst(t, { f: 600, q: 1, d: 0.06, g: 0.5 * g, pan, buf: brownBuf }); tone(t, 140, { d: 0.08, g: 0.2 * g, f1: 70, pan }); }
}
export function roll() { if (!ok()) return; const t = ctx.currentTime; burst(t, { f: 700, f1: 300, q: 0.6, a: 0.05, d: 0.3, g: 0.35, buf: brownBuf }); burst(t + 0.05, { f: 3000, q: 0.6, a: 0.05, d: 0.25, g: 0.12 }); }
export function hurt() {   // the hunter takes a hit: a grunt (formant) + impact
  if (!ok()) return; const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(95, t + 0.2);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.18, t + 0.02); e.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
  const f1 = filt('bandpass', 650, 5), f2 = filt('bandpass', 1100, 6), mix = gain(1);
  o.connect(f1).connect(mix); o.connect(f2).connect(mix); mix.connect(e).connect(sfxBus); o.start(t); o.stop(t + 0.3);
  burst(t, { f: 200, q: 0.8, d: 0.12, g: 0.5, buf: brownBuf });
}
export function groan(p, kind = 'zombie', pitch = 1) {   // undead moans: a voiced buzz through moving vowel formants
  if (!ok()) return; const { g, pan } = place(p, 22); if (g < 0.02) return;
  const t = ctx.currentTime, dur = 0.7 + Math.random() * 0.8, f0 = (kind === 'brute' ? 62 : kind === 'cultist' ? 120 : 85) * pitch * (0.9 + Math.random() * 0.2);
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (0.8 + Math.random() * 0.15), t + dur);
  const lfo = ctx.createOscillator(), lg = gain(f0 * 0.04); lfo.frequency.value = 5 + Math.random() * 3; lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + dur + 0.1);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.13 * g, t + 0.15); e.gain.linearRampToValueAtTime(0.1 * g, t + dur * 0.7); e.gain.linearRampToValueAtTime(0, t + dur);
  const fa = filt('bandpass', 500, 4), fb = filt('bandpass', 900, 5), mix = gain(1);
  fa.frequency.setValueAtTime(400, t); fa.frequency.linearRampToValueAtTime(650, t + dur * 0.5); fa.frequency.linearRampToValueAtTime(380, t + dur);
  fb.frequency.setValueAtTime(800, t); fb.frequency.linearRampToValueAtTime(1050, t + dur * 0.5);
  const br = ctx.createBufferSource(); br.buffer = noiseBuf; const bf = filt('bandpass', 1200, 0.8), bg = gain(0.4); br.connect(bf).connect(bg).connect(fa);
  o.connect(fa).connect(mix); o.connect(fb).connect(mix); mix.connect(e).connect(panner(pan)).connect(sfxBus);
  o.start(t); o.stop(t + dur + 0.1); br.start(t, Math.random() * 3); br.stop(t + dur + 0.1);
}
export function chitter(p) { if (!ok()) return; const { g, pan } = place(p, 18); if (g < 0.02) return; const t = ctx.currentTime; for (let i = 0; i < 7; i++) burst(t + i * 0.035 + Math.random() * 0.01, { f: 3500 + Math.random() * 2500, q: 5, a: 0.001, d: 0.02, g: 0.25 * g, pan }); }
export function hiss(p) { if (!ok()) return; const { g, pan } = place(p, 20); burst(ctx.currentTime, { f: 5000, q: 0.8, a: 0.05, d: 0.4, g: 0.25 * g, pan }); }
export function enemyDie(p, kind = 'zombie') {
  if (!ok()) return; const t = ctx.currentTime, { g, pan } = place(p);
  if (kind === 'spider') { chitter(p); burst(t, { f: 900, q: 1, d: 0.2, g: 0.4 * g, pan }); return; }
  groan(p, kind, 0.8); burst(t + 0.5, { f: 150, q: 0.8, d: 0.25, g: 0.5 * g, pan, buf: brownBuf });
}
export function fireball(p) { if (!ok()) return; const { g, pan } = place(p); const t = ctx.currentTime; burst(t, { f: 400, f1: 1500, q: 0.7, a: 0.08, d: 0.35, g: 0.35 * g, pan, buf: brownBuf }); }
export function explode(p, big = 1) {
  if (!ok()) return; const { g, pan } = place(p, 40); const t = ctx.currentTime;
  burst(t, { f: 120, q: 0.6, a: 0.005, d: 0.9 * big, g: 0.9 * g, pan, buf: brownBuf, type: 'lowpass' });
  burst(t, { f: 1200, f1: 300, q: 0.6, a: 0.005, d: 0.5, g: 0.4 * g, pan });
  tone(t, 70, { d: 0.6 * big, g: 0.4 * g, f1: 30, pan });
}
export function lightning(p) { if (!ok()) return; const { g, pan } = place(p, 40); const t = ctx.currentTime; burst(t, { f: 5000, q: 0.5, a: 0.001, d: 0.15, g: 0.6 * g, pan, type: 'highpass' }); burst(t + 0.02, { f: 200, q: 0.5, d: 1.0, g: 0.6 * g, pan, buf: brownBuf, type: 'lowpass' }); }
export function horn() {
  if (!ok()) return; const t = ctx.currentTime;
  for (const [m, d] of [[0, 0], [7, 0.02], [12, 0.04]]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(hz(43 + m) * 0.94, t); o.frequency.linearRampToValueAtTime(hz(43 + m), t + 0.25); const f = filt('lowpass', 500, 2); f.frequency.linearRampToValueAtTime(1800, t + 0.3); f.frequency.linearRampToValueAtTime(700, t + 1.3); const e = gain(0); e.gain.linearRampToValueAtTime(0.14, t + 0.1 + d); e.gain.linearRampToValueAtTime(0, t + 1.4); o.connect(f).connect(e).connect(sfxBus); o.start(t); o.stop(t + 1.5); }
  burst(t + 0.05, { f: 150, q: 0.6, d: 0.6, g: 0.6, buf: brownBuf, type: 'lowpass' });
}
export function magic(kind = 'heal') {
  if (!ok()) return; const t = ctx.currentTime;
  const sets = { heal: [72, 76, 79, 84], frost: [84, 88, 91, 96, 100], spirit: [69, 72, 76, 81], haste: [76, 81, 84, 88], iron: [48, 55, 60], vortex: [60, 63, 67, 70], blades: [79, 83, 86] };
  (sets[kind] || sets.heal).forEach((m, i) => bell(t + i * 0.05, hz(m), 0.07, rnd(0.4)));
  if (kind === 'frost') burst(t, { f: 6000, q: 0.6, a: 0.02, d: 0.6, g: 0.25 });
  if (kind === 'iron') { tone(t, 110, { type: 'triangle', d: 1, g: 0.2 }); bell(t, hz(36), 0.15); }
  if (kind === 'vortex') burst(t, { f: 300, f1: 2000, q: 2, a: 0.3, d: 0.6, g: 0.3 });
}
export function potion() { if (!ok()) return; const t = ctx.currentTime; for (let i = 0; i < 3; i++) { tone(t + i * 0.16, 180, { d: 0.09, g: 0.15, f1: 120, lp: 600 }); burst(t + i * 0.16, { f: 500, q: 3, d: 0.06, g: 0.15 }); } [79, 84, 88].forEach((m, i) => bell(t + 0.55 + i * 0.07, hz(m), 0.08)); }
export function diamond(n = 1) { if (!ok()) return; const t = ctx.currentTime; for (let i = 0; i < Math.min(n, 5); i++) { bell(t + i * 0.045, hz(96 + (i % 3) * 3), 0.05, rnd(0.3), sfxBus, 0.8); } }
export function emerald() { if (!ok()) return; const t = ctx.currentTime; [88, 91, 95, 100].forEach((m, i) => bell(t + i * 0.06, hz(m), 0.07, 0, sfxBus, 1.2)); tone(t, hz(64), { type: 'triangle', d: 0.6, g: 0.05 }); }
export function orb(n = 1) { if (!ok()) return; const t = ctx.currentTime; burst(t, { f: 300, f1: 3000, q: 2, a: 0.15, d: 0.4, g: 0.25 }); [[72, 79], [74, 81], [79, 86]][Math.min(2, n - 1)].concat([91]).forEach((m, i) => bell(t + 0.1 + i * 0.08, hz(m), 0.08, 0, sfxBus, 1.8)); choir(t + 0.1, [60 + n * 2, 67 + n * 2], 1.6, 0.04, sfxBus); }
export function arrowsPick() { if (!ok()) return; const t = ctx.currentTime; for (let i = 0; i < 4; i++) burst(t + i * 0.03, { f: 1800 + i * 300, q: 4, d: 0.03, g: 0.18 }); }
export function loot(rar = 1) {   // gear drop: brighter and bigger with rarity, HUNTER gets a choir chord
  if (!ok()) return; const t = ctx.currentTime;
  const ladders = [[60], [67, 72], [67, 72, 76], [69, 72, 76, 81], [69, 73, 76, 81, 85], [72, 76, 79, 84, 88], [70, 74, 77, 82, 86, 89], [60, 67, 72, 76, 79, 84, 88, 91]];
  const L2 = ladders[rar] || ladders[1];
  if (rar === 0) { tone(t, 220, { type: 'triangle', d: 0.2, g: 0.08, f1: 160 }); return; }
  L2.forEach((m, i) => bell(t + i * (rar >= 6 ? 0.07 : 0.05), hz(m), 0.05 + rar * 0.012, rnd(0.4)));
  if (rar >= 5) { burst(t, { f: 6000, q: 0.5, a: 0.1, d: 1.2, g: 0.15 }); }
  if (rar >= 7) { choir(t + 0.2, [48, 55, 60, 64, 67], 3.5, 0.06, sfxBus); tone(t, 55, { d: 2.5, g: 0.3, f1: 50 }); }
}
export function chest() { if (!ok()) return; const t = ctx.currentTime; for (let i = 0; i < 10; i++) burst(t + i * 0.04, { f: 500 + i * 60, q: 10, a: 0.01, d: 0.05, g: 0.08 }); burst(t + 0.45, { f: 200, q: 1, d: 0.15, g: 0.4, buf: brownBuf }); [72, 76, 79, 84, 88].forEach((m, i) => bell(t + 0.5 + i * 0.06, hz(m), 0.06)); }
export function breakWood(p) { if (!ok()) return; const { g, pan } = place(p); const t = ctx.currentTime; for (let i = 0; i < 8; i++) burst(t + i * 0.015 + Math.random() * 0.02, { f: 600 + Math.random() * 1800, q: 2, a: 0.001, d: 0.06, g: 0.4 * g, pan }); burst(t, { f: 200, q: 1, d: 0.2, g: 0.5 * g, pan, buf: brownBuf }); }
export function breakPot(p) { if (!ok()) return; const { g, pan } = place(p); const t = ctx.currentTime; for (let i = 0; i < 12; i++) { burst(t + i * 0.012 + Math.random() * 0.03, { f: 2000 + Math.random() * 4000, q: 4, a: 0.001, d: 0.04, g: 0.3 * g, pan }); } tone(t, 700, { type: 'triangle', d: 0.1, g: 0.1 * g, pan }); }
export function powerup() { if (!ok()) return; const t = ctx.currentTime; for (let i = 0; i < 8; i++) tone(t + i * 0.035, hz(60 + i * 4), { type: 'triangle', d: 0.12, g: 0.06 }); tone(t, 150, { type: 'sawtooth', d: 0.5, g: 0.06, f1: 600, lp: 1500 }); }
export function levelUp() { if (!ok()) return; const t = ctx.currentTime; [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => bell(t + i * 0.07, hz(m), 0.08)); choir(t, [48, 55, 60, 64], 2.5, 0.05, sfxBus); }
export function bossRoar(p, pitch = 1) {
  if (!ok()) return; const t = ctx.currentTime;
  for (const f0 of [55, 58, 82]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * pitch, t); o.frequency.linearRampToValueAtTime(f0 * pitch * 0.7, t + 2); const f = filt('bandpass', 500, 2); f.frequency.linearRampToValueAtTime(300, t + 2); const e = gain(0); e.gain.linearRampToValueAtTime(0.25, t + 0.2); e.gain.linearRampToValueAtTime(0, t + 2.2); o.connect(f).connect(e).connect(sfxBus); o.start(t); o.stop(t + 2.3); }
  burst(t, { f: 400, q: 0.5, a: 0.2, d: 2, g: 0.5, buf: brownBuf });
}
export function slam(p) { explode(p, 0.6); }
// a perfect dodge: a reversed whoosh that sucks in, then a bright ring
export function perfect() { if (!ok()) return; const t = ctx.currentTime; burst(t, { f: 400, f1: 4000, q: 1.2, a: 0.22, d: 0.05, g: 0.3 }); [84, 91, 96].forEach((m, i) => bell(t + 0.2 + i * 0.04, hz(m), 0.07)); tone(t, 90, { type: 'sine', d: 0.6, g: 0.25, f1: 45 }); }
// spike traps: 0 = the click of the latch, 1 = spikes shooting up, 2 = grinding back down
export function trap(p, phase) {
  if (!ok()) return; const { g, pan } = place(p, 22); if (g < 0.02) return; const t = ctx.currentTime;
  if (phase === 0) { burst(t, { f: 2500, q: 6, a: 0.001, d: 0.03, g: 0.4 * g, pan }); burst(t + 0.09, { f: 1800, q: 6, a: 0.001, d: 0.03, g: 0.35 * g, pan }); }
  if (phase === 1) { burst(t, { f: 5200, q: 1.5, a: 0.001, d: 0.12, g: 0.55 * g, pan }); for (const [f, k] of [[1320, 0.06], [2210, 0.04], [3390, 0.03]]) tone(t, f + rnd(30), { type: 'triangle', d: 0.4, g: k * g, pan }); burst(t, { f: 160, q: 0.8, d: 0.15, g: 0.5 * g, pan, buf: brownBuf }); }
  if (phase === 2) { burst(t, { f: 900, f1: 500, q: 3, a: 0.05, d: 0.35, g: 0.15 * g, pan }); }
}
export function clang() { if (!ok()) return; const t = ctx.currentTime; for (const [f, g] of [[620, 0.2], [1490, 0.12], [2730, 0.08], [4100, 0.05]]) tone(t, f + rnd(10), { type: 'triangle', d: 1.4, g }); burst(t, { f: 3000, q: 1, d: 0.05, g: 0.5 }); }
export function salvage() { if (!ok()) return; const t = ctx.currentTime; clang(); for (let i = 0; i < 6; i++) bell(t + 0.15 + i * 0.05, hz(90 + i * 2), 0.04); }
export function buy() { if (!ok()) return; const t = ctx.currentTime; diamond(4); [67, 71, 74, 79].forEach((m, i) => pluck(t + 0.1 + i * 0.07, m, 0.2, 0, sfxBus, 0.7)); }
export function error() { if (!ctx) return; const t = ctx.currentTime; tone(t, 180, { type: 'sawtooth', d: 0.12, g: 0.08, lp: 900 }); tone(t + 0.13, 150, { type: 'sawtooth', d: 0.18, g: 0.08, lp: 900 }); }
export function click() { if (!ctx) return; burst(ctx.currentTime, { f: 3000, q: 3, d: 0.02, g: 0.15 }); }
export function hover() { if (!ctx) return; burst(ctx.currentTime, { f: 5000, q: 4, d: 0.012, g: 0.05 }); }
export function portal() { if (!ok()) return; const t = ctx.currentTime; burst(t, { f: 200, f1: 3000, q: 3, a: 0.5, d: 1.0, g: 0.3 }); choir(t, [50, 57, 62, 69], 3, 0.05, sfxBus); }
export function death() { if (!ok()) return; const t = ctx.currentTime; hurt(); [57, 53, 50, 45].forEach((m, i) => tone(t + 0.3 + i * 0.35, hz(m), { type: 'sawtooth', d: 0.8, g: 0.08, lp: 900 })); }
export function victory() { if (!ok()) return; const t = ctx.currentTime; [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79, 84]].forEach((ch, i) => ch.forEach(m => tone(t + i * 0.32, hz(m), { type: 'sawtooth', d: i === 3 ? 2.4 : 0.4, g: 0.05, lp: 2400 }))); timp(t, 36, 0.5); timp(t + 0.96, 36, 0.7); }

// ------------------------------------------------------------------ ambience ------------------------------------------------------------------
let droneG, windG, windF, crackG, dripT = 0, ambKind = 'crypt';
export function start() {
  if (started || !ctx) return; started = true;
  windF = filt('bandpass', 300, 0.8); windG = gain(0); windF.connect(windG).connect(ambBus);
  droneG = gain(0); for (const f of [41.2, 41.6, 61.7]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const fl = filt('lowpass', 160, 0.7); o.connect(fl).connect(droneG); o.start(); }
  droneG.connect(ambBus);
  crackG = gain(0); { const s = loopSrc(noiseBuf); const f = filt('highpass', 2500, 0.5); s.connect(f).connect(crackG).connect(ambBus); s.start(); }
  const ws = loopSrc(brownBuf); ws.connect(windF); ws.start();
  setInterval(music, 25);
}
// torchDist: nearest torch in metres; kind = theme id
export function ambience(dt, { torchDist = 20, kind = 'crypt', hall = false }) {
  if (!started) return;
  ambKind = kind;
  const t = ctx.currentTime;
  windG.gain.setTargetAtTime(hall ? 0.02 : 0.07, t, 0.5);
  windF.frequency.setTargetAtTime(220 + Math.sin(t * 0.13) * 90, t, 0.5);
  droneG.gain.setTargetAtTime(hall ? 0.0 : 0.025, t, 1);
  // torch crackle: random little ticks, louder close by
  const near = Math.max(0, 1 - torchDist / 7);
  crackG.gain.setTargetAtTime(0.0, t, 0.1);
  if (near > 0.05 && Math.random() < dt * 14 * near) burst(t, { f: 1500 + Math.random() * 3000, q: 2, a: 0.001, d: 0.01 + Math.random() * 0.03, g: 0.15 * near, dest: ambBus });
  if (near > 0.05 && Math.random() < dt * 2) burst(t, { f: 400, q: 0.5, a: 0.1, d: 0.3, g: 0.05 * near, buf: brownBuf, dest: ambBus });
  // water drips in the dungeon
  dripT -= dt;
  if (!hall && dripT <= 0) { dripT = 0.8 + Math.random() * 3; const f = 900 + Math.random() * 1400, p = rnd(0.8); tone(t, f, { d: 0.08, g: 0.03, f1: f * 1.6, pan: p, dest: ambBus }); }
  if (!hall && Math.random() < dt * 0.04) groan({ x: L.x + rnd(30), z: L.z + rnd(30) }, 'zombie', 0.8);
}

// ------------------------------------------------------------------ music ------------------------------------------------------------------
function choir(t, notes, dur, v = 0.04, dest = musicBus) {   // "aah" voices: saws through vowel formants
  for (const m of notes) for (const det of [-7, 6]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det + rnd(4);
    const vib = ctx.createOscillator(), vg = gain(3); vib.frequency.value = 4.5 + Math.random(); vib.connect(vg).connect(o.detune); vib.start(t); vib.stop(t + dur + 0.5);
    const f1 = filt('bandpass', 700, 6), f2 = filt('bandpass', 1150, 8), mx = gain(1);
    const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v, t + dur * 0.35); e.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(f1).connect(mx); o.connect(f2).connect(mx); mx.connect(e).connect(dest); o.start(t); o.stop(t + dur + 0.1);
  }
}
function strings(t, notes, dur, v = 0.02, bright = 900) {
  for (const m of notes) for (const det of [-9, 0, 8]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
    const f = filt('lowpass', bright, 0.6); const e = ctx.createGain();
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v, t + Math.min(1.2, dur * 0.3)); e.gain.setValueAtTime(v, t + dur * 0.75); e.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(f).connect(e).connect(musicBus); o.start(t); o.stop(t + dur + 0.05);
  }
}
function timp(t, m, v = 0.4, dest = musicBus) { tone(t, hz(m) * 1.5, { d: 0.9, g: v, f1: hz(m), dest }); const s = ctx.createBufferSource(); s.buffer = brownBuf; const f = filt('lowpass', 300, 1); const e = gain(0); e.gain.setValueAtTime(v * 0.8, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.3); s.connect(f).connect(e).connect(dest); s.start(t, Math.random()); s.stop(t + 0.35); }
function taiko(t, v = 0.4) { tone(t, 95, { d: 0.35, g: v, f1: 55 }); burst(t, { f: 180, q: 0.8, d: 0.12, g: v * 0.6, buf: brownBuf, dest: musicBus }); }
function snareRoll(t, v = 0.1) { for (let i = 0; i < 6; i++) burst(t + i * 0.035, { f: 2500, q: 0.7, d: 0.04, g: v * (0.5 + i / 10), dest: musicBus }); }
function lowBrass(t, m, dur, v = 0.06) { for (const det of [-5, 5]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det; const f = filt('lowpass', 300, 1.5); f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(1100, t + 0.15); f.frequency.linearRampToValueAtTime(500, t + dur); const e = gain(0); e.gain.linearRampToValueAtTime(v, t + 0.06); e.gain.setValueAtTime(v, t + dur * 0.8); e.gain.linearRampToValueAtTime(0, t + dur); o.connect(f).connect(e).connect(musicBus); o.start(t); o.stop(t + dur + 0.05); } }

const mus = { mode: 'title', inten: 0, target: 0, next: 0, step: 0, bar: 0 };
// keys: D minor for the dungeon, D dorian/major for the hall. intensity 0 calm → 1 combat → 2 boss
const DARK = { bpm: 92, chords: [[38, 50, 53, 57], [34, 46, 50, 53], [36, 48, 52, 55], [33, 45, 49, 52]], scale: [62, 64, 65, 67, 69, 70, 72, 74] };
const HALL = { bpm: 96, chords: [[38, 50, 54, 57], [43, 50, 55, 59], [45, 52, 57, 61], [43, 50, 55, 59]], scale: [62, 64, 66, 69, 71, 74, 76, 78] };
export function setMode(mode) { if (mus.mode !== mode) { mus.mode = mode; mus.step = 0; mus.bar = 0; } }
export function setIntensity(v) { mus.target = v; }
function music() {
  if (!ctx || !started || paused) return;
  const now = ctx.currentTime;
  mus.inten += (mus.target - mus.inten) * 0.01;
  const P = mus.mode === 'hall' || mus.mode === 'title' ? HALL : DARK;
  const boss = mus.mode === 'boss';
  const bpm = boss ? 132 : P.bpm + mus.inten * 30;
  const st = 60 / bpm / 2;   // eighth notes
  if (mus.next < now) mus.next = now + 0.05;
  while (mus.next < now + 0.15) {
    const t = mus.next, s = mus.step % 16, ch = P.chords[mus.bar % P.chords.length];
    const I = boss ? 2 : mus.inten;
    if (mus.mode === 'hall' || mus.mode === 'title') {
      // warm lute arpeggios and a soft pad
      if (s === 0) strings(t, ch.slice(1).map(m => m + 12), st * 16, 0.008, 1400);
      const arp = [0, 1, 2, 3, 2, 1, 2, 3];
      pluck(t, ch[arp[s % 8]] + 24, 0.13 + (s % 4 === 0 ? 0.05 : 0), rnd(0.3), musicBus, 0.6);
      if (s === 0 || s === 10) pluck(t, ch[0] + 12, 0.18, 0, musicBus, 0.3);
      if (mus.bar % 2 === 1 && (s === 4 || s === 6 || s === 12)) pluck(t, P.scale[Math.floor(Math.random() * P.scale.length)] + 12, 0.1, 0.3, musicBus, 0.8);
    } else {
      // dungeon: low strings drone and choir; drums and ostinato come in with intensity
      if (s === 0) { strings(t, [ch[0], ch[0] + 12], st * 16, 0.012 + I * 0.005, 500 + I * 300); if (mus.bar % 2 === 0) choir(t, ch.slice(1).map(m => m + 12), st * 32, 0.012 + I * 0.008); }
      if (I < 0.5 && s === 8 && Math.random() < 0.5) pluck(t, P.scale[Math.floor(Math.random() * P.scale.length)], 0.08, rnd(0.6), musicBus, 0.3);
      if (I > 0.35) {
        // ostinato: low strings chugging
        const ost = [0, 0, 12, 0, 0, 12, 0, 7];
        strings(t, [ch[0] + 12 + ost[s % 8]], st * 0.9, 0.012 * Math.min(1, I), 1200 + I * 400);
        if (s === 0 || s === 6 || s === 8 || (I > 1 && s === 12)) taiko(t, 0.25 + 0.15 * Math.min(1, I));
        if (s === 4 || s === 12) timp(t, ch[0], 0.15 * Math.min(1, I));
        if (I > 0.8 && s === 14) snareRoll(t, 0.06);
      }
      if (I > 1.2 || boss) {
        if (s === 0) lowBrass(t, ch[0] + 12, st * 6, 0.05);
        if (s === 8) lowBrass(t, ch[2] + 12, st * 6, 0.045);
        if (s % 2 === 1) burst(t, { f: 6000, q: 0.5, d: 0.03, g: 0.04, dest: musicBus });
      }
    }
    mus.step++; if (mus.step % 16 === 0) mus.bar++;
    mus.next += st;
  }
}
export function debugInfo() {
  if (!meter) return { rms: 0 };
  const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a); let s = 0, pk = 0; for (const v of a) { s += v * v; pk = Math.max(pk, Math.abs(v)); }
  return { rms: Math.sqrt(s / a.length), peak: pk, state: ctx.state };
}
