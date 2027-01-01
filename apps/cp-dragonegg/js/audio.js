// Dragon-Egg — every sound is made live with Web Audio (no files):
// forest air (wind, leaves, birds by day, crickets and an owl by night, the campfire, the pond),
// footsteps on grass / leaf litter / dirt / water, egg, hatching and dragon sounds,
// and a gentle folk score: plucked guitar and harp, a wooden flute, soft pads (a darker version at night).
let ctx = null, master, sfxBus, musicBus, ambBus, reverb, meter;
let noiseBuf = null, brownBuf = null, started = false, paused = false;
const S = { music: 0.7, sfx: 1 };
const L = { x: 0, z: 0, yaw: 0 };   // listener
let windG, windF, leafG, leafF, fireG, waterG, cricketG, droneG, droneF, heartT = 0;

const hz = m => 440 * Math.pow(2, (m - 69) / 12);
function makeNoise(seconds, brown) {
  const b = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; } }
  return b;
}
function makeForestIR(seconds) {   // open air under trees: sparse early reflections off trunks, short soft tail
  const sr = ctx.sampleRate, len = sr * seconds, b = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) { const t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 3.2) * 0.35 * (t < 0.02 ? t / 0.02 : 1); }
    for (let k = 0; k < 22; k++) { const at = Math.floor((0.02 + Math.random() * 0.25) * sr), g = (Math.random() - 0.5) * 0.5; for (let j = 0; j < 60; j++) d[at + j] += g * Math.exp(-j / 12); }
    let lp = 0; for (let i = 0; i < len; i++) { lp += (d[i] - lp) * 0.35; d[i] = lp; }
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
  const makeup = ctx.createGain(); makeup.gain.value = 4.2;   // HUMAN taught: aim for RMS ≈ 0.1
  const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -2; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.08;
  master.connect(comp).connect(makeup).connect(limit).connect(ctx.destination);
  meter = ctx.createAnalyser(); meter.fftSize = 2048; limit.connect(meter);
  reverb = ctx.createConvolver(); reverb.buffer = makeForestIR(2.4);
  const rv = ctx.createGain(); rv.gain.value = 0.5; reverb.connect(rv).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = S.sfx; sfxBus.connect(master);
  const sr = ctx.createGain(); sr.gain.value = 0.3; sfxBus.connect(sr).connect(reverb);
  ambBus = ctx.createGain(); ambBus.gain.value = S.sfx; ambBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = S.music * 1.9; musicBus.connect(master);
  const ms = ctx.createGain(); ms.gain.value = 0.6; musicBus.connect(ms).connect(reverb);
  noiseBuf = makeNoise(4, false); brownBuf = makeNoise(4, true);
}
const loopSrc = buf => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random(); return s; };
function chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }
function filt(type, f, q = 0.7) { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }
function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }

export function start() {
  if (started || !ctx) return; started = true;
  // wind through the canopy
  windF = filt('lowpass', 500, 0.5); windG = gain(0);
  chain(loopSrc(brownBuf), windF, windG, ambBus);
  // leaves hiss when the gusts come
  leafF = filt('bandpass', 3800, 0.6); leafG = gain(0);
  chain(loopSrc(noiseBuf), leafF, leafG, ambBus);
  // campfire roar (the crackles are scheduled)
  fireG = gain(0); chain(loopSrc(brownBuf), filt('lowpass', 300), fireG, ambBus);
  // pond lapping
  waterG = gain(0); chain(loopSrc(noiseBuf), filt('bandpass', 700, 2), waterG, ambBus);
  // crickets: a pulsing high tone
  cricketG = gain(0);
  { const o = ctx.createOscillator(); o.frequency.value = 4400; const am = ctx.createOscillator(); am.frequency.value = 28; const amg = gain(0.5); const dc = ctx.createConstantSource ? ctx.createConstantSource() : null;
    const cg = gain(0); am.connect(amg).connect(cg.gain); if (dc) { dc.offset.value = 0.5; dc.connect(cg.gain); dc.start(); }
    o.connect(cg).connect(cricketG).connect(ambBus); o.start(); am.start(); }
  // a low drone for the deep forest
  droneG = gain(0); droneF = filt('lowpass', 220, 2);
  for (const f of [55, 82.4, 110.3]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 10; o.connect(droneF); o.start(); }
  droneF.connect(droneG).connect(musicBus);
  music();
}
export function setMusic(v) { S.music = v; if (musicBus) musicBus.gain.setTargetAtTime(v * 1.9, ctx.currentTime, 0.3); }
export function setSfx(v) { S.sfx = v; if (sfxBus) { sfxBus.gain.setTargetAtTime(v, ctx.currentTime, 0.1); ambBus.gain.setTargetAtTime(v, ctx.currentTime, 0.1); } }
export function pause(p) { paused = p; if (ctx) master.gain.setTargetAtTime(p ? 0.25 : 0.95, ctx.currentTime, 0.15); }
export function listener(x, z, yaw) { L.x = x; L.z = z; L.yaw = yaw; }
// where a sound at (x,z) sits: quieter with distance, panned left/right of the camera
function place(p, range = 30) {
  if (!p) return { g: 1, pan: 0 };
  const dx = p.x - L.x, dz = p.z - L.z, d = Math.hypot(dx, dz);
  const right = Math.cos(L.yaw) * dx - Math.sin(L.yaw) * dz;
  return { g: 1 / (1 + (d / (range * 0.25)) ** 2), pan: Math.max(-0.85, Math.min(0.85, right / (d + 2))) };
}

// ---------- building blocks ----------
function burst(t, { f = 1000, q = 1, type = 'bandpass', a = 0.002, d = 0.05, g = 0.5, pan = 0, dest = sfxBus, buf = noiseBuf }) {
  const s = ctx.createBufferSource(); s.buffer = buf;
  const fl = filt(type, f, q);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  s.connect(fl).connect(e).connect(p).connect(dest); s.start(t, Math.random() * 3); s.stop(t + a + d + 0.05);
}
function tone(t, f, { type = 'sine', a = 0.005, d = 0.3, g = 0.3, f1 = null, pan = 0, dest = sfxBus, det = 0 } = {}) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = det;
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  o.connect(e).connect(p).connect(dest); o.start(t); o.stop(t + a + d + 0.05);
}
function bell(t, f, g = 0.2, pan = 0, dest = sfxBus, len = 1.6) {
  for (const [h, a] of [[1, 1], [2.76, 0.4], [5.4, 0.2], [8.9, 0.08]]) tone(t, f * h, { a: 0.002, d: len / Math.sqrt(h), g: g * a, pan, dest });
}
// plucked string (Karplus-Strong), cached per note
const ksCache = new Map();
function ks(m, bright = 0.5) {
  const key = m + ':' + bright; if (ksCache.has(key)) return ksCache.get(key);
  const sr = ctx.sampleRate, len = Math.floor(sr * 3), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
  const N = Math.max(2, Math.round(sr / hz(m))), line = new Float32Array(N);
  for (let i = 0; i < N; i++) line[i] = (Math.random() * 2 - 1) * (i < N * bright ? 1 : 0.4);
  let idx = 0, prev = 0; const damp = 0.996 - Math.max(0, 60 - m) * 0.00002;
  for (let i = 0; i < len; i++) { const cur = line[idx]; const nx = (cur + prev) * 0.5 * damp; prev = cur; line[idx] = nx; d[i] = cur; idx = (idx + 1) % N; }
  ksCache.set(key, b); return b;
}
function pluck(t, m, v = 0.2, pan = 0, dest = musicBus, bright = 0.5) {
  const s = ctx.createBufferSource(); s.buffer = ks(m, bright);
  const g = ctx.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  const lp = filt('lowpass', 2400 + bright * 3000);
  s.connect(lp).connect(g).connect(p).connect(dest); s.start(t); s.stop(t + 3);
}
function flute(t, m, dur, v = 0.08) {
  const f = hz(m), o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
  const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f;
  const vib = ctx.createOscillator(); vib.frequency.value = 5; const vg = gain(f * 0.006); vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v, t + 0.08); e.gain.setValueAtTime(v, t + dur * 0.7); e.gain.linearRampToValueAtTime(0, t + dur);
  const lp = filt('lowpass', f * 3);
  const mixg = gain(0.4); o.connect(mixg).connect(lp); o2.connect(lp); lp.connect(e).connect(musicBus);
  for (const n of [o, o2, vib]) { n.start(t); n.stop(t + dur + 0.1); }
  burst(t, { f: f * 2, q: 1, a: 0.05, d: dur * 0.8, g: v * 0.18, dest: musicBus });   // breath
}
function padChord(t, notes, dur, v = 0.012, dest = musicBus) {
  for (const m of notes) for (const det of [-7, 7]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
    const lp = filt('lowpass', 900, 0.3);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.35); g.gain.linearRampToValueAtTime(0, t + dur + 1.2);
    o.connect(lp).connect(g).connect(dest); o.start(t); o.stop(t + dur + 1.3);
  }
}

// ---------- footsteps ----------
// surface: 'grass' | 'leaves' | 'dirt' | 'water' | 'wood'
export function step({ surface = 'grass', speed = 1.4, run = 0, sneak = 0, pan = 0, soft = false }) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.005, r = () => 0.85 + Math.random() * 0.3;
  const loud = (0.5 + Math.min(speed, 5) * 0.16 + run * 0.3) * (1 - sneak * 0.6) * (soft ? 0.5 : 1) * r();
  tone(t, 80 * r(), { d: 0.07, g: loud * 0.5, f1: 40, pan });     // weight of the body
  if (surface === 'water') {
    burst(t, { f: 900 * r(), q: 0.8, a: 0.005, d: 0.18, g: loud * 0.9, pan });
    burst(t + 0.04, { f: 2600 * r(), q: 1.5, a: 0.02, d: 0.25, g: loud * 0.4, pan });
    for (let k = 0; k < 3; k++) tone(t + 0.05 + Math.random() * 0.15, 900 + Math.random() * 1400, { d: 0.05, g: loud * 0.08, f1: 2400, pan });
    return;
  }
  if (surface === 'leaves') {   // a crunchy scatter of tiny cracks
    const n = 6 + Math.floor(run * 6);
    for (let k = 0; k < n; k++) burst(t + Math.random() * 0.09, { f: 2500 + Math.random() * 4000, q: 2.5, a: 0.001, d: 0.012 + Math.random() * 0.02, g: loud * (0.25 + Math.random() * 0.3), pan });
    burst(t, { f: 1400, q: 0.7, a: 0.01, d: 0.12, g: loud * 0.35, pan });
    if (Math.random() < 0.15) burst(t + 0.03, { f: 1800, q: 6, a: 0.001, d: 0.02, g: loud * 0.6, pan });   // a twig snaps
  } else if (surface === 'dirt') {
    burst(t, { f: 700 * r(), q: 0.8, a: 0.002, d: 0.06, g: loud * 0.7, pan });
    burst(t + 0.05, { f: 2200, q: 0.9, a: 0.01, d: 0.06, g: loud * 0.2, pan });
  } else if (surface === 'wood') {
    tone(t, 220 * r(), { d: 0.09, g: loud * 0.3, pan }); burst(t, { f: 1200, q: 1.5, d: 0.05, g: loud * 0.4, pan });
  } else {   // grass: soft swish and a muffled thud
    burst(t, { f: 3200 * r(), q: 0.6, a: 0.02, d: 0.13, g: loud * 0.4, pan });
    burst(t, { f: 500, q: 0.7, a: 0.003, d: 0.06, g: loud * 0.35, pan });
  }
}
export function jump(run = 0) { if (!ctx || paused) return; const t = ctx.currentTime; burst(t, { f: 2400, q: 0.9, a: 0.004, d: 0.06, g: 0.4 + run * 0.3 }); burst(t + 0.02, { f: 750, q: 0.9, a: 0.02, d: 0.16, g: 0.2 }); }
export function land(impact = 3, surface = 'grass') {
  if (!ctx || paused) return;
  const k = Math.min(1.6, impact / 3), t = ctx.currentTime;
  tone(t, 110, { d: 0.12, g: 0.9 * k, f1: 40 });
  step({ surface, speed: 3, run: 1 });
  burst(t + 0.05, { f: 650, q: 0.9, a: 0.015, d: 0.18, g: 0.2 * k });
}
export function cloth(a = 1) { if (!ctx || paused) return; burst(ctx.currentTime, { f: 2800, q: 0.5, a: 0.06, d: 0.35, g: 0.3 * a }); }

// ---------- eggs ----------
export function eggPickup() { if (!ctx || paused) return; const t = ctx.currentTime; cloth(0.7); burst(t + 0.25, { f: 2400, q: 3, d: 0.03, g: 0.4 }); tone(t + 0.27, 1900, { d: 0.08, g: 0.06 }); }
export function eggPlace() { if (!ctx || paused) return; const t = ctx.currentTime; for (let k = 0; k < 8; k++) burst(t + k * 0.04, { f: 3000 + Math.random() * 2000, q: 1, a: 0.01, d: 0.06, g: 0.2 }); burst(t + 0.35, { f: 2000, q: 3, d: 0.03, g: 0.3 }); bell(t + 0.4, 880, 0.08); }
export function eggCrack(k = 0.5) {   // a little crack: tiny ticks and a creak
  if (!ctx || paused) return; const t = ctx.currentTime;
  for (let i = 0; i < 3 + k * 5; i++) burst(t + i * 0.018 + Math.random() * 0.01, { f: 3500 + Math.random() * 3000, q: 4, a: 0.0008, d: 0.012, g: 0.5 + k * 0.4 });
  tone(t, 1300, { type: 'triangle', d: 0.05, g: 0.08, f1: 900 });
}
export function eggBreak() {
  if (!ctx || paused) return; const t = ctx.currentTime;
  for (let i = 0; i < 14; i++) burst(t + Math.random() * 0.08, { f: 2000 + Math.random() * 5000, q: 3, a: 0.001, d: 0.02 + Math.random() * 0.03, g: 0.8 });
  burst(t + 0.06, { f: 500, q: 0.8, a: 0.01, d: 0.25, g: 0.8, type: 'lowpass' });   // the wet splat
  burst(t + 0.09, { f: 1200, q: 2, a: 0.02, d: 0.2, g: 0.3 });
  // a sad little falling phrase
  [74, 72, 69, 65].forEach((m, i) => pluck(t + 0.35 + i * 0.22, m, 0.18, 0, sfxBus, 0.3));
}
export function eggNear(p, rarity) {   // a faint shimmer that gives away an egg nearby
  if (!ctx || paused) return; const { g, pan } = place(p, 40), t = ctx.currentTime;
  const base = [1320, 1480, 1660, 1760, 1980, 2220, 2640][rarity];
  for (let i = 0; i < 3 + rarity; i++) bell(t + i * 0.07, base * [1, 1.25, 1.5, 2, 1.33, 1.78][i % 6], 0.05 * g * (1 + rarity * 0.2), pan, sfxBus, 0.8);
}
export function heartbeat(k) {   // the held egg is about to give
  if (!ctx || paused || k <= 0) return;
  const now = ctx.currentTime; if (now < heartT) return; heartT = now + 1.1 - k * 0.45;
  tone(now, 60, { d: 0.12, g: 0.5 * k, f1: 40, dest: musicBus }); tone(now + 0.2, 58, { d: 0.14, g: 0.38 * k, f1: 40, dest: musicBus });
}
export function luckySave() { if (!ctx || paused) return; const t = ctx.currentTime; [76, 81, 84, 88].forEach((m, i) => bell(t + i * 0.06, hz(m), 0.12)); }

// ---------- finding things ----------
export function rustle(p) { if (!ctx || paused) return; const t = ctx.currentTime, { g, pan } = place(p, 20); for (let k = 0; k < 18; k++) burst(t + k * 0.05 + Math.random() * 0.04, { f: 2500 + Math.random() * 3000, q: 0.8, a: 0.01, d: 0.07, g: 0.35 * g, pan }); }
export function found(kind = 'egg', rarity = 0) {
  if (!ctx || paused) return; const t = ctx.currentTime;
  if (kind === 'nothing') { tone(t, 330, { type: 'triangle', d: 0.12, g: 0.12 }); tone(t + 0.12, 262, { type: 'triangle', d: 0.2, g: 0.12 }); return; }
  if (kind === 'gold') { coin(); return; }
  const steps = kind === 'clover' ? [79, 83, 86, 91] : [72, 76, 79, 84, 88, 91].slice(0, 3 + rarity);
  steps.forEach((m, i) => bell(t + i * 0.08, hz(m), 0.13));
}
export function coin(n = 1) { if (!ctx || paused) return; const t = ctx.currentTime; for (let i = 0; i < Math.min(n, 6); i++) { tone(t + i * 0.06, 1975, { type: 'square', d: 0.05, g: 0.05 }); tone(t + i * 0.06 + 0.05, 2637, { type: 'square', d: 0.18, g: 0.05 }); } }
export function buy() { if (!ctx || paused) return; coin(3); const t = ctx.currentTime; [67, 71, 74, 79].forEach((m, i) => pluck(t + 0.1 + i * 0.07, m, 0.2, 0, sfxBus, 0.7)); }
export function error() { if (!ctx || paused) return; const t = ctx.currentTime; tone(t, 180, { type: 'sawtooth', d: 0.12, g: 0.08 }); tone(t + 0.13, 150, { type: 'sawtooth', d: 0.18, g: 0.08 }); }
export function click() { if (!ctx) return; burst(ctx.currentTime, { f: 3000, q: 3, d: 0.02, g: 0.15 }); }
export function levelUp() {
  if (!ctx || paused) return; const t = ctx.currentTime;
  [62, 66, 69, 74, 78, 81, 86].forEach((m, i) => { pluck(t + i * 0.07, m, 0.22, (i - 3) * 0.1, sfxBus, 0.8); bell(t + i * 0.07, hz(m + 12), 0.04); });
  padChord(t + 0.5, [62, 66, 69, 74], 1.5, 0.02, sfxBus);
}
export function wish() { if (!ctx || paused) return; const t = ctx.currentTime; tone(t, 1800, { type: 'triangle', d: 0.1, g: 0.1 }); tone(t + 0.6, 400, { d: 0.25, g: 0.3, f1: 200 }); burst(t + 0.6, { f: 900, q: 2, a: 0.01, d: 0.3, g: 0.4 }); [84, 88, 91, 96].forEach((m, i) => bell(t + 0.9 + i * 0.1, hz(m), 0.1)); }
export function thornwall() { if (!ctx || paused) return; const t = ctx.currentTime; for (let k = 0; k < 12; k++) burst(t + k * 0.03, { f: 1500 + Math.random() * 2500, q: 2, d: 0.05, g: 0.4 }); tone(t, 90, { type: 'sawtooth', d: 0.3, g: 0.1 }); }
export function wallOpen() { if (!ctx || paused) return; const t = ctx.currentTime; for (let k = 0; k < 40; k++) burst(t + k * 0.05, { f: 1000 + Math.random() * 3000, q: 1, d: 0.08, g: 0.3 }); [50, 57, 62, 66, 69].forEach((m, i) => pluck(t + 0.3 + i * 0.15, m, 0.25, 0, sfxBus, 0.6)); }

// ---------- hatching + dragons ----------
export function hatchTap(p) { if (!ctx || paused) return; const { g, pan } = place(p, 30), t = ctx.currentTime; burst(t, { f: 2600, q: 4, d: 0.02, g: 0.6 * g, pan }); tone(t, 900, { d: 0.04, g: 0.1 * g, pan }); }
export function hatchPop(p, rarity = 0) {
  if (!ctx || paused) return; const { g, pan } = place(p, 40), t = ctx.currentTime;
  for (let i = 0; i < 16; i++) burst(t + Math.random() * 0.06, { f: 2000 + Math.random() * 5000, q: 3, a: 0.001, d: 0.03, g: 0.7 * g, pan });
  // a magic swell that grows with rarity
  const ch = [[62, 66, 69, 74], [62, 66, 69, 74, 78], [61, 64, 69, 73, 76], [62, 65, 69, 74, 77, 81], [63, 67, 70, 75, 79, 82], [61, 65, 68, 73, 77, 80, 85], [60, 64, 67, 72, 76, 79, 84, 88, 91]][rarity];
  ch.forEach((m, i) => { pluck(t + 0.15 + i * 0.06, m, 0.22 * g, pan, sfxBus, 0.8); bell(t + 0.15 + i * 0.06, hz(m + 12), 0.05 * g * (1 + rarity * 0.3), pan); });
  padChord(t + 0.2, ch.slice(0, 4), 1.4 + rarity * 0.4, 0.018 * g, sfxBus);
}
// a baby dragon's chirp: bigger dragons sound lower, rare ones get a sparkly overtone
export function chirp(p, size = 1, kind = 0) {
  if (!ctx || paused) return; const { g, pan } = place(p, 25); if (g < 0.02) return;
  const t = ctx.currentTime, f = (900 + Math.random() * 400) / Math.sqrt(size);
  const o = ctx.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(f * 0.8, t); o.frequency.linearRampToValueAtTime(f * 1.3, t + 0.06); o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.22);
  const bp = filt('bandpass', f * 2, 3), bp2 = filt('bandpass', f * 3.4, 4);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.3 * g, t + 0.02); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
  const pp = ctx.createStereoPanner(); pp.pan.value = pan;
  o.connect(bp).connect(e); o.connect(bp2).connect(e); e.connect(pp).connect(sfxBus); o.start(t); o.stop(t + 0.3);
  if (Math.random() < 0.5) { const t2 = t + 0.25; tone(t2, f * 1.1, { type: 'triangle', d: 0.1, g: 0.08 * g, f1: f * 1.5, pan }); }
  if (kind >= 3) bell(t + 0.05, f * 3, 0.03 * g, pan);
}
export function roar(p, size = 1) {   // a baby's attempt at a roar
  if (!ctx || paused) return; const { g, pan } = place(p, 30), t = ctx.currentTime;
  burst(t, { f: 600 / Math.sqrt(size), q: 2, a: 0.05, d: 0.5, g: 0.5 * g, pan });
  tone(t, 300 / size, { type: 'sawtooth', a: 0.05, d: 0.45, g: 0.12 * g, f1: 180 / size, pan });
}
export function flap(p) { if (!ctx || paused) return; const { g, pan } = place(p, 20); burst(ctx.currentTime, { f: 400, q: 0.6, a: 0.02, d: 0.12, g: 0.35 * g, pan }); }
export function breath(p, kind) {
  if (!ctx || paused) return; const { g, pan } = place(p, 25), t = ctx.currentTime;
  if (kind === 'fire' || kind === 'ember') burst(t, { f: 900, q: 0.5, type: 'lowpass', a: 0.03, d: 0.4, g: 0.45 * g, pan, buf: brownBuf });
  else if (kind === 'frost') burst(t, { f: 6000, q: 0.8, a: 0.05, d: 0.5, g: 0.2 * g, pan });
  else if (kind === 'spark') for (let k = 0; k < 6; k++) burst(t + k * 0.03, { f: 4000 + Math.random() * 3000, q: 5, d: 0.01, g: 0.4 * g, pan });
  else bell(t, 1400 + Math.random() * 600, 0.05 * g, pan);
}

// ---------- ambience, called every frame ----------
let birdT = 0, owlT = 20, crackT = 0;
export function ambience({ dt, night, gust, fireDist, pondDist, zone, wind = 1 }) {
  if (!ctx || !started || paused) return;
  const now = ctx.currentTime;
  windF.frequency.setTargetAtTime(380 + gust * 500, now, 0.4);
  windG.gain.setTargetAtTime((0.08 + gust * 0.12) * wind, now, 0.5);
  leafG.gain.setTargetAtTime((0.004 + gust * gust * 0.03) * wind * (zone > 0 ? 1 : 0.6), now, 0.4);
  const fk = 1 / (1 + (fireDist / 5) ** 2);
  fireG.gain.setTargetAtTime(0.25 * fk, now, 0.3);
  waterG.gain.setTargetAtTime(0.025 / (1 + (pondDist / 6) ** 2), now, 0.4);
  cricketG.gain.setTargetAtTime(0.006 * night, now, 1);
  droneG.gain.setTargetAtTime(0.004 * Math.max(0, zone - 1), now, 2);
  // campfire crackles
  crackT -= dt; if (crackT <= 0 && fk > 0.02) { crackT = 0.05 + Math.random() * 0.25; for (let k = 0; k < 1 + Math.random() * 3; k++) burst(now + Math.random() * 0.05, { f: 2000 + Math.random() * 4000, q: 3, a: 0.001, d: 0.01 + Math.random() * 0.02, g: 0.5 * fk * Math.random(), pan: (Math.random() - 0.5) * 0.3, dest: ambBus }); }
  // birds by day
  birdT -= dt;
  if (birdT <= 0) { birdT = 1.2 + Math.random() * 4; if (night < 0.5 && zone < 4) bird(1 - night); }
  // an owl at night
  owlT -= dt; if (owlT <= 0) { owlT = 15 + Math.random() * 25; if (night > 0.6) owl(); }
}
function bird(k) {
  const t = ctx.currentTime, pan = (Math.random() - 0.5) * 1.6, kind = Math.floor(Math.random() * 4), g = (0.02 + Math.random() * 0.03) * k;
  const dest = ambBus;
  if (kind === 0) for (let i = 0; i < 3 + Math.random() * 4; i++) tone(t + i * 0.12, 3200 + Math.random() * 400, { d: 0.07, g, f1: 4200, pan, dest });      // chip-chip-chip
  else if (kind === 1) { tone(t, 2600, { d: 0.35, g, f1: 1900, pan, dest }); tone(t + 0.4, 2400, { d: 0.35, g, f1: 1700, pan, dest }); }            // two-note whistle
  else if (kind === 2) for (let i = 0; i < 8; i++) tone(t + i * 0.045, 4200 - i * 180, { d: 0.035, g: g * 0.8, f1: 5000 - i * 150, pan, dest });      // a trill
  else { tone(t, 1500, { d: 0.25, g, f1: 2300, pan, dest }); tone(t + 0.3, 2300, { d: 0.15, g, f1: 1500, pan, dest }); tone(t + 0.48, 1800, { d: 0.4, g, f1: 1700, pan, dest }); }
}
function owl() { const t = ctx.currentTime, pan = (Math.random() - 0.5) * 1.4; for (const [dt, d] of [[0, 0.3], [0.45, 0.15], [0.65, 0.5]]) tone(t + dt, 390, { a: 0.06, d, g: 0.05, f1: 360, pan, dest: ambBus }); }

// ---------- music ----------
const DAY = { bpm: 84, chords: [[50, 57, 62, 66, 69], [45, 57, 61, 64, 69], [47, 54, 59, 62, 66], [43, 55, 59, 62, 67], [50, 57, 62, 66, 69], [43, 55, 59, 62, 67], [40, 52, 55, 59, 64], [45, 52, 57, 61, 64]], scale: [62, 64, 66, 69, 71, 74, 76, 78, 81] };
const NIGHT = { bpm: 64, chords: [[50, 57, 62, 65, 69], [46, 53, 58, 62, 65], [41, 53, 57, 60, 65], [48, 55, 60, 64, 67], [50, 57, 62, 65, 69], [43, 55, 58, 62, 67], [45, 52, 57, 61, 64], [45, 52, 55, 61, 64]], scale: [62, 64, 65, 69, 72, 74, 76, 77, 81] };
let mus = { night: 0, zone: 0, mood: 0 };
export function setMood({ night, zone }) { mus.night = night; mus.zone = zone; }
let barT = 0, bar = 0, phrase = [];
function music() {
  barT = ctx.currentTime + 0.4;
  const tick = () => {
    if (!ctx) return;
    while (barT < ctx.currentTime + 1.5) {
      const M = mus.night > 0.5 ? NIGHT : DAY, beat = 60 / M.bpm, BAR = beat * 4, ch = M.chords[bar % M.chords.length];
      // soft pad under everything
      padChord(barT, ch.slice(1, 4), BAR, mus.night > 0.5 ? 0.01 : 0.007);
      // bass note
      pluck(barT, ch[0], 0.22, 0, musicBus, 0.3);
      if (mus.night <= 0.5) pluck(barT + beat * 2, ch[0] + (bar % 2 ? 7 : 0), 0.14, 0, musicBus, 0.3);
      // guitar / harp arpeggio
      const pat = mus.night > 0.5 ? [1, 2, 3, 4, 3, 2] : [1, 3, 2, 4, 3, 2, 4, 3];
      const n = pat.length, stepT = BAR / n;
      for (let i = 0; i < n; i++) {
        const m = ch[Math.min(pat[i], ch.length - 1)] + (mus.night > 0.5 ? 12 : 0);
        pluck(barT + i * stepT + (Math.random() - 0.5) * 0.012, m, (i % 2 ? 0.07 : 0.1) * (mus.night > 0.5 ? 0.8 : 1), (i % 2 ? 0.25 : -0.25), musicBus, mus.night > 0.5 ? 0.9 : 0.55);
      }
      // a melody every other pair of bars: wooden flute by day, celesta-like bells at night
      if (bar % 4 === 0) {
        phrase = [];
        let idx = 3 + Math.floor(Math.random() * 3), tt = 0;
        while (tt < 7.5) {
          const len = [1, 1, 2, 2, 3, 1.5][Math.floor(Math.random() * 6)];
          if (Math.random() < 0.18) { tt += len; continue; }
          idx = Math.max(0, Math.min(M.scale.length - 1, idx + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)]));
          phrase.push([tt, M.scale[idx], len]); tt += len;
        }
      }
      if (bar % 4 < 2 && bar % 8 >= 2) {
        for (const [tt, m, len] of phrase) {
          const off = (bar % 4) * 4; if (tt < off || tt >= off + 4) continue;
          const at = barT + (tt - off) * beat;
          if (mus.night > 0.5) bell(at, hz(m + 12), 0.035, 0.2, musicBus, 2.5);
          else flute(at, m + 12, len * beat * 0.95, 0.05);
        }
      }
      // soft shaker by day
      if (mus.night <= 0.5 && bar % 8 >= 4) for (let i = 0; i < 8; i++) burst(barT + i * beat / 2, { f: 7000, q: 1, a: 0.01, d: 0.05, g: i % 2 ? 0.02 : 0.035, dest: musicBus });
      barT += BAR; bar++;
    }
  };
  tick(); setInterval(tick, 300);
}

let peak = 0;
export function debugInfo() {
  if (!ctx) return 'no ctx';
  const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a);
  let r = 0, pk = 0; for (const v of a) { r += v * v; pk = Math.max(pk, Math.abs(v)); } peak = Math.max(peak * 0.9, pk);
  return `${ctx.state} rms=${Math.sqrt(r / a.length).toFixed(3)} peak=${peak.toFixed(2)}`;
}
