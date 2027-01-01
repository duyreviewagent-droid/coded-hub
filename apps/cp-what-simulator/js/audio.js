// What-simulator — every sound is made live with Web Audio, plus HUMAN's recorded footsteps (Kenney, CC0).
// SFX are cartoon-on-top-of-real: a real thud with a slide whistle on it. Each map has its own silly song:
// title = sneaky pizzicato, backyard = oompah polka, supermarket = muzak bossa, office = elevator jazz,
// beach = calypso steel drums, moon = B-movie theremin.
let ctx = null, master, sfxBus, musicBus, musicLP, reverb, revSend, sfxLP, meter;
let noiseBuf = null, started = false, paused = false;
const S = { music: 0.7, sfx: 1 };
const M = { song: 'title', bar: 0, step: 0, t: 0, motif: null, chordI: 0 };
let amb = [];

function makeNoise(seconds, brown) {
  const b = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  }
  return b;
}
function makeRoom(seconds, decay) {
  const sr = ctx.sampleRate, len = Math.floor(sr * seconds), b = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) { const t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * decay) * (t < 0.01 ? t / 0.01 : 1) * 0.5; }
    let lp = 0; for (let i = 0; i < len; i++) { lp += (d[i] - lp) * 0.45; d[i] = lp; }
  }
  return b;
}
let brownBuf;
export function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  const wake = () => { if (ctx.state !== 'running') ctx.resume(); };
  addEventListener('keydown', wake); addEventListener('pointerdown', wake);
  master = ctx.createGain(); master.gain.value = 0.95;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.25;
  const makeup = ctx.createGain(); makeup.gain.value = 2.4;   // HUMAN's lesson: without makeup gain the mix sits near -38 dB
  const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -2; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.08;
  master.connect(comp).connect(makeup).connect(limit).connect(ctx.destination);
  meter = ctx.createAnalyser(); meter.fftSize = 2048; limit.connect(meter);
  reverb = ctx.createConvolver(); reverb.buffer = makeRoom(1.6, 3.5);
  const rv = ctx.createGain(); rv.gain.value = 0.5; reverb.connect(rv).connect(master);
  sfxLP = ctx.createBiquadFilter(); sfxLP.type = 'lowpass'; sfxLP.frequency.value = 20000;
  sfxBus = ctx.createGain(); sfxBus.gain.value = S.sfx; sfxBus.connect(sfxLP).connect(master);
  revSend = ctx.createGain(); revSend.gain.value = 0.2; sfxLP.connect(revSend).connect(reverb);
  musicLP = ctx.createBiquadFilter(); musicLP.type = 'lowpass'; musicLP.frequency.value = 20000; musicLP.Q.value = 0.5;
  musicBus = ctx.createGain(); musicBus.gain.value = S.music * 1.25; musicLP.connect(musicBus).connect(master);
  const ms = ctx.createGain(); ms.gain.value = 0.25; musicBus.connect(ms).connect(reverb);
  noiseBuf = makeNoise(4, false); brownBuf = makeNoise(4, true);
  Promise.all([0, 1, 2, 3, 4].map(i => fetch(`sounds/step${i}.wav`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))))
    .then(bs => { stepBufs = bs; }).catch(e => console.log('steps not loaded', e));
}
export function start() { if (started || !ctx) return; started = true; music(); }
export function setMusic(v) { S.music = v; if (musicBus) musicBus.gain.setTargetAtTime(v * 1.25, ctx.currentTime, 0.3); }
export function setSfx(v) { S.sfx = v; if (sfxBus) sfxBus.gain.setTargetAtTime(v, ctx.currentTime, 0.1); }
export function pause(p) {
  paused = p; if (!ctx) return;
  master.gain.setTargetAtTime(p ? 0.3 : 0.95, ctx.currentTime, 0.15);
  musicLP.frequency.setTargetAtTime(p ? 900 : 20000, ctx.currentTime, 0.2);
  if (neck.g) neck.g.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
}
const ok = () => ctx && !paused;

let stepBufs = null, lastStep = -1;
function recorded(t, { gain = 1, rate = 1, pan = 0, lp = 18000 }) {
  let i; do { i = Math.floor(Math.random() * stepBufs.length); } while (i === lastStep && stepBufs.length > 1);
  lastStep = i;
  const s = ctx.createBufferSource(); s.buffer = stepBufs[i]; s.playbackRate.value = rate;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp;
  const g = ctx.createGain(); g.gain.value = gain;
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  s.connect(f).connect(g).connect(p).connect(sfxBus); s.start(t);
}
function burst(t, { f = 1000, q = 1, type = 'bandpass', a = 0.002, d = 0.05, g = 0.5, pan = 0, dest = sfxBus, buf, f1 }) {
  const s = ctx.createBufferSource(); s.buffer = buf || noiseBuf;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + a + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  s.connect(fl).connect(e).connect(p).connect(dest);
  s.start(t, Math.random() * 3); s.stop(t + a + d + 0.05);
  return fl;
}
function tone(t, f0, f1, d, g, { type = 'sine', pan = 0, a = 0.003, dest = sfxBus, vib = 0, vr = 6 } = {}) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + d);
  if (vib) { const l = ctx.createOscillator(); l.frequency.value = vr; const lg = ctx.createGain(); lg.gain.value = vib; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + d + 0.05); }
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  o.connect(e).connect(p).connect(dest); o.start(t); o.stop(t + d + 0.05);
  return o;
}
const r = (a = 0.9, b = 1.1) => a + Math.random() * (b - a);

// ---------- the body ----------
const SURF = {
  grass: { lp: 2400, rate: 0.85, g: 0.55, rustle: 0.22 }, sand: { lp: 1800, rate: 0.75, g: 0.5, crunch: 0.4 },
  tile: { lp: 16000, rate: 1.08, g: 0.95 }, carpet: { lp: 1100, rate: 0.8, g: 0.55 }, wood: { lp: 6000, rate: 0.88, g: 0.95 },
  stone: { lp: 12000, rate: 1, g: 0.9 }, metal: { lp: 14000, rate: 1.15, g: 0.9, ring: 1 }, moon: { lp: 600, rate: 0.6, g: 0.5, crunch: 0.2 },
  water: { lp: 3000, rate: 0.7, g: 0.3, splash: 1 },
};
export function step({ speed = 1.4, surface = 'grass', pan = 0, big = 1 }) {
  if (!ok()) return;
  const t = ctx.currentTime + 0.005, s = SURF[surface] || SURF.grass;
  const loud = 2.0 * (0.4 + Math.min(speed, 6) * 0.12) * s.g * r() * Math.min(1.8, big);
  if (stepBufs) recorded(t, { gain: loud * 0.75, rate: s.rate * r(0.94, 1.06) / Math.sqrt(big), pan, lp: s.lp });
  tone(t, 95 / Math.sqrt(big), 45, 0.08, loud * 0.25, { pan });
  if (s.rustle) burst(t, { f: 3500, q: 0.6, a: 0.01, d: 0.12, g: loud * s.rustle, pan });
  if (s.crunch) burst(t, { f: 1800, q: 0.8, a: 0.01, d: 0.09, g: loud * s.crunch, pan });
  if (s.ring) tone(t + 0.003, 1900 * r(), 1700, 0.12, loud * 0.03, { type: 'triangle', pan });
  if (s.splash) splash(0.25);
  if (big > 1.6) tone(t + 0.01, 70, 40, 0.15, loud * 0.4);   // clown feet slap down
}
export function jump() {
  if (!ok()) return;
  const t = ctx.currentTime + 0.003;
  burst(t, { f: 2400, q: 0.9, d: 0.06, g: 0.5 }); tone(t, 90, 50, 0.06, 0.45);
  burst(t + 0.03, { f: 2800, q: 0.5, a: 0.04, d: 0.25, g: 0.22 });
}
export function land(impact = 3, surface = 'grass') {
  if (!ok()) return;
  const t = ctx.currentTime + 0.003, k = Math.min(1.8, impact / 4);
  for (const [dt, pan] of [[0, -0.12], [0.03, 0.12]]) {
    if (stepBufs) recorded(t + dt, { gain: 1.0 * k, rate: 0.82 * (SURF[surface]?.rate || 1), pan, lp: SURF[surface]?.lp || 16000 });
    tone(t + dt, 120, 42, 0.11, 0.9 * k, { pan });
    burst(t + dt, { f: 380, q: 0.8, d: 0.09, g: 0.6 * k, pan });
  }
}
// the slap: a sharp skin crack, a meaty body under it, and a little cartoon "whap"
export function slap(power = 1, what = 'skin') {
  if (!ok()) return;
  const t = ctx.currentTime + 0.002, k = Math.min(1.6, 0.6 + power * 0.4);
  burst(t, { f: 3200, q: 0.7, a: 0.0008, d: 0.045, g: 1.6 * k });
  burst(t, { f: 1200, q: 1.2, a: 0.001, d: 0.07, g: 1.1 * k });
  tone(t, 210, 70, 0.12, 0.9 * k);
  if (what === 'skin') burst(t + 0.01, { f: 6000, q: 0.5, type: 'highpass', d: 0.12, g: 0.3 * k });
  tone(t + 0.02, 900, 1900, 0.09, 0.08 * k, { type: 'triangle' });
}
export function whiff(arm = 1) {
  if (!ok()) return;
  const t = ctx.currentTime;
  burst(t, { f: 500 / arm, f1: 1800, q: 1.5, a: 0.06, d: 0.16, g: 0.45 });
}
export function boing(k = 1) {
  if (!ok()) return;
  const t = ctx.currentTime;
  const o = tone(t, 120, 420 * k, 0.45, 0.8, { vib: 40, vr: 22 });
  tone(t, 60, 210 * k, 0.4, 0.5, { type: 'triangle' });
  void o;
}
// bulb horn: two reedy oscillators through a resonant body
export function honk() {
  if (!ok()) return;
  const t = ctx.currentTime;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 2.5;
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.8, t + 0.02); e.gain.setValueAtTime(0.8, t + 0.28); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
  for (const [f, ty] of [[330, 'sawtooth'], [347, 'square'], [165, 'sawtooth']]) {
    const o = ctx.createOscillator(); o.type = ty; o.frequency.setValueAtTime(f * 0.9, t); o.frequency.linearRampToValueAtTime(f, t + 0.05); o.frequency.linearRampToValueAtTime(f * 0.97, t + 0.4);
    o.connect(bp); o.start(t); o.stop(t + 0.5);
  }
  bp.connect(e).connect(sfxBus);
  burst(t, { f: 2000, q: 0.5, d: 0.3, g: 0.1 });
}
// slide whistle that follows the neck while you stretch it
const neck = { o: null, g: null };
export function neckSlide(on, len = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (on && !neck.o) {
    neck.o = ctx.createOscillator(); neck.o.type = 'sine';
    const l = ctx.createOscillator(); l.frequency.value = 5.5; const lg = ctx.createGain(); lg.gain.value = 9; l.connect(lg).connect(neck.o.frequency); l.start();
    neck.g = ctx.createGain(); neck.g.gain.value = 0;
    const h = ctx.createGain(); h.gain.value = 0.15; const o2 = ctx.createOscillator(); o2.type = 'triangle';
    neck.o2 = o2; o2.connect(h).connect(neck.g);
    neck.o.connect(neck.g).connect(sfxBus); neck.o.start(); o2.start(); neck.l = l;
  }
  if (!neck.o) return;
  const f = 380 + (len - 1) * 170;
  neck.o.frequency.setTargetAtTime(f, t, 0.03); neck.o2.frequency.setTargetAtTime(f * 2, t, 0.03);
  neck.g.gain.setTargetAtTime(on && ok() ? 0.32 : 0, t, on ? 0.02 : 0.05);
}
// WHAT?: a rubbery stretch + pop + sparkle as the body changes
export function mutate() {
  if (!ok()) return;
  const t = ctx.currentTime;
  tone(t, 200, 900, 0.25, 0.5, { type: 'triangle', vib: 30, vr: 18 });
  tone(t + 0.22, 900, 140, 0.25, 0.45, { type: 'sine' });
  burst(t + 0.24, { f: 1600, q: 2, d: 0.05, g: 0.9 });
  [84, 88, 91, 96].forEach((m, i) => bell(t + 0.3 + i * 0.05, m, 0.08, sfxBus));
}
// falling over: a body hitting the floor, with a cartoon flump
export function flop(impact = 4, surface = 'grass') {
  if (!ok()) return;
  const t = ctx.currentTime, k = Math.min(1.7, 0.5 + impact / 8);
  tone(t, 110, 38, 0.3, 1.2 * k);
  burst(t, { f: 260, q: 0.6, type: 'lowpass', d: 0.25, g: 1.1 * k, buf: brownBuf });
  if (stepBufs) { recorded(t, { gain: 1.2 * k, rate: 0.7, lp: SURF[surface]?.lp || 8000 }); recorded(t + 0.07, { gain: 0.8 * k, rate: 0.6, lp: SURF[surface]?.lp || 8000 }); }
  burst(t + 0.02, { f: 2400, q: 0.5, a: 0.02, d: 0.25, g: 0.25 * k });
  if (surface === 'water') splash(1.2);
}
let fallO = null, fallG = null;
export function fallWhistle(on) {   // descending slide whistle while you're sent flying
  if (!ctx) return;
  const t = ctx.currentTime;
  if (on && !fallO && ok()) {
    fallO = ctx.createOscillator(); fallO.type = 'sine'; fallG = ctx.createGain(); fallG.gain.value = 0;
    fallO.frequency.setValueAtTime(1500, t); fallO.frequency.exponentialRampToValueAtTime(300, t + 1.8);
    fallO.connect(fallG).connect(sfxBus); fallO.start(); fallG.gain.setTargetAtTime(0.12, t, 0.05);
  } else if (!on && fallO) { fallG.gain.setTargetAtTime(0, t, 0.04); const o = fallO; setTimeout(() => o.stop(), 300); fallO = null; }
}
export function splash(k = 1) {
  if (!ok()) return;
  const t = ctx.currentTime;
  burst(t, { f: 900, f1: 300, q: 0.6, a: 0.005, d: 0.35 * Math.min(2, k + 0.3), g: 0.9 * Math.min(1.5, k) });
  for (let i = 0; i < 6 * k; i++) burst(t + 0.05 + Math.random() * 0.4, { f: 2000 + Math.random() * 3000, q: 4, d: 0.03, g: 0.15 });
  tone(t, 500, 1300, 0.08, 0.15 * k);
}
// things hitting things, by what they're made of
export function knock(kind = 'wood', speed = 3, pan = 0, size = 0.3) {
  if (!ok()) return;
  const t = ctx.currentTime + 0.002, k = Math.min(1.4, speed / 6), lo = 1 / Math.max(0.5, Math.sqrt(size * 3));
  switch (kind) {
    case 'metal': for (const [f, a] of [[1, 1], [2.76, 0.5], [5.4, 0.3], [8.9, 0.15]]) tone(t, 420 * lo * f * r(), 420 * lo * f, 0.6, 0.14 * a * k, { type: 'sine', pan }); burst(t, { f: 3000, q: 1, d: 0.03, g: 0.5 * k, pan }); break;
    case 'plastic': burst(t, { f: 1800 * lo, q: 3, d: 0.04, g: 0.9 * k, pan }); tone(t, 700 * lo, 500 * lo, 0.06, 0.3 * k, { pan }); break;
    case 'fruit': burst(t, { f: 500, q: 0.8, type: 'lowpass', d: 0.1, g: 1.0 * k, pan }); tone(t, 240, 90, 0.12, 0.4 * k, { pan }); break;
    case 'rubber': tone(t, 900, 1500, 0.15, 0.35 * k, { pan, vib: 50, vr: 30 }); burst(t, { f: 900, q: 1, d: 0.04, g: 0.5 * k, pan }); break;
    case 'glass': for (const f of [2600, 3900, 5200]) tone(t, f * r(), f, 0.3, 0.07 * k, { pan }); burst(t, { f: 5000, q: 1, d: 0.12, g: 0.5 * k, pan }); break;
    case 'soft': burst(t, { f: 400, q: 0.6, type: 'lowpass', d: 0.08, g: 0.8 * k, pan }); break;
    case 'sand': burst(t, { f: 1400, q: 0.5, a: 0.01, d: 0.25, g: 0.6 * k, pan }); break;
    case 'ceramic': tone(t, 1800 * r(), 1750, 0.18, 0.15 * k, { pan }); burst(t, { f: 2600, q: 1.4, d: 0.05, g: 0.7 * k, pan }); break;
    default: burst(t, { f: 700 * lo, q: 2.2, d: 0.05, g: 1.0 * k, pan }); tone(t, 260 * lo, 200 * lo, 0.09, 0.4 * k, { pan });   // wood
  }
}
export function smash() {   // a sandcastle (or anything) breaking apart
  if (!ok()) return;
  const t = ctx.currentTime;
  burst(t, { f: 1200, q: 0.4, a: 0.005, d: 0.6, g: 1.0 });
  for (let i = 0; i < 10; i++) burst(t + Math.random() * 0.35, { f: 800 + Math.random() * 2500, q: 2, d: 0.03, g: 0.3 });
}
// a local sees you: record scratch
export function scratch() {
  if (!ok()) return;
  const t = ctx.currentTime;
  burst(t, { f: 2500, f1: 600, q: 3, a: 0.005, d: 0.12, g: 0.6 });
  burst(t + 0.13, { f: 900, f1: 3000, q: 3, a: 0.005, d: 0.1, g: 0.5 });
  musicLP.frequency.cancelScheduledValues(t);
  musicLP.frequency.setValueAtTime(400, t); musicLP.frequency.exponentialRampToValueAtTime(20000, t + 1.4);
}
export function ding(big = false) {     // task done
  if (!ctx) return;
  const t = ctx.currentTime;
  const notes = big ? [72, 76, 79, 84, 88, 91] : [79, 84, 88];
  notes.forEach((m, i) => { bell(t + i * 0.08, m, 0.22, sfxBus); xylo(t + i * 0.08, m - 12, 0.25, sfxBus); });
  burst(t, { f: 6000, q: 0.5, a: 0.1, d: 0.6, g: 0.1 });
}
export function points(n = 1) {   // little blip for WHAT points, higher with combos
  if (!ok()) return;
  xylo(ctx.currentTime, 84 + Math.min(12, n * 2), 0.12, sfxBus);
}
export function click() { if (ctx) tone(ctx.currentTime, 1400, 1200, 0.04, 0.12); }
export function pop() { if (ok()) { const t = ctx.currentTime; tone(t, 500, 1400, 0.07, 0.3); burst(t, { f: 2000, q: 2, d: 0.03, g: 0.3 }); } }
export function phoneRing() {
  if (!ok()) return;
  const t = ctx.currentTime;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 12; j++) tone(t + i * 0.5 + j * 0.035, 1250, 1250, 0.03, 0.04, { type: 'square' });
}
export function beep() { if (ok()) tone(ctx.currentTime, 1850, 1850, 0.09, 0.08, { type: 'square' }); }

// ---------- per-map sound: room + ambience ----------
const ROOMS = {
  title: { rev: 0.2, decay: 3, lp: 20000 }, backyard: { rev: 0.06, decay: 8, lp: 20000 }, market: { rev: 0.35, decay: 2.2, lp: 20000 },
  office: { rev: 0.2, decay: 4.5, lp: 20000 }, beach: { rev: 0.04, decay: 9, lp: 20000 }, moon: { rev: 0.02, decay: 10, lp: 2600 },
};
export function setMap(id) {
  if (!ctx) return;
  M.song = id; M.bar = 0; M.step = 0; M.motif = null;
  const R = ROOMS[id] || ROOMS.title, t = ctx.currentTime;
  reverb.buffer = makeRoom(R.decay > 6 ? 0.6 : 1.8, R.decay);
  revSend.gain.setTargetAtTime(R.rev, t, 0.2);
  sfxLP.frequency.setTargetAtTime(R.lp, t, 0.2);   // on the moon there's no air: everything is a muffled thump through your bones
  for (const a of amb) { try { a.stop(); } catch { } } amb = [];
  const bed = (buf, type, f, q, g) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const gg = ctx.createGain(); gg.gain.value = g; s.connect(fl).connect(gg).connect(master); s.start(); amb.push(s); return { fl, gg }; };
  if (id === 'backyard') bed(noiseBuf, 'bandpass', 1800, 0.4, 0.02);
  if (id === 'market') { bed(brownBuf, 'lowpass', 300, 0.5, 0.06); const o = ctx.createOscillator(); o.frequency.value = 120; const g = ctx.createGain(); g.gain.value = 0.006; o.connect(g).connect(master); o.start(); amb.push(o); }
  if (id === 'office') bed(brownBuf, 'lowpass', 500, 0.5, 0.08);
  if (id === 'beach') { const w = bed(noiseBuf, 'lowpass', 600, 0.5, 0.0); M.wave = w; }
  if (id === 'moon') bed(brownBuf, 'lowpass', 90, 0.5, 0.12);
}
let ambT = 0;
export function ambience(dt, map) {   // occasional sounds of the place
  if (!ok() || !map) return;
  ambT -= dt;
  const t = ctx.currentTime;
  if (map === 'beach' && M.wave) { const ph = (t % 7.5) / 7.5; M.wave.gg.gain.setTargetAtTime(0.03 + Math.pow(Math.sin(ph * Math.PI), 3) * 0.22, t, 0.4); M.wave.fl.frequency.setTargetAtTime(400 + Math.sin(ph * Math.PI) * 900, t, 0.4); }
  if (ambT > 0) return;
  ambT = 1.5 + Math.random() * 4;
  if (map === 'backyard') { for (let i = 0; i < 2 + Math.random() * 4; i++) { const f = 2800 + Math.random() * 2200; tone(t + i * 0.11, f, f * r(0.7, 1.3), 0.08, 0.04, { pan: Math.random() - 0.5 }); } }
  if (map === 'beach' && Math.random() < 0.6) { const f = 1300 + Math.random() * 300; tone(t, f, f * 0.6, 0.35, 0.04, { type: 'sawtooth', pan: Math.random() - 0.5, vib: 30, vr: 14 }); tone(t + 0.4, f, f * 0.7, 0.25, 0.03, { type: 'sawtooth', vib: 30, vr: 14 }); }
  if (map === 'market' && Math.random() < 0.6) beep();
  if (map === 'office') { if (Math.random() < 0.3) phoneRing(); else for (let i = 0; i < 6 + Math.random() * 10; i++) burst(t + i * r(0.07, 0.14), { f: 3500, q: 2, d: 0.015, g: 0.06, pan: 0.3 }); }
  if (map === 'moon' && Math.random() < 0.5) { tone(t, 1200, 1200, 0.08, 0.03, { type: 'square' }); tone(t + 0.12, 1600, 1600, 0.08, 0.03, { type: 'square' }); }
}

// ---------- instruments ----------
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const out = () => musicLP;
function env(t, a, d, s, rel, v, len) {
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a);
  g.gain.linearRampToValueAtTime(v * s, t + a + d); g.gain.setValueAtTime(v * s, t + Math.max(a + d, len)); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + d, len) + rel);
  return g;
}
function osc(t, type, f, end, dest, det = 0) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(dest); o.start(t); o.stop(end); return o; }
function bell(t, m, v, dest) {
  const f = hz(m);
  for (const [h, a, d] of [[1, 1, 1.6], [2.76, 0.35, 0.8], [5.4, 0.15, 0.4]]) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    osc(t, 'sine', f * h, t + d + 0.05, g); g.connect(dest);
  }
}
function xylo(t, m, v, dest = out()) {
  const f = hz(m);
  for (const [h, a, d] of [[1, 1, 0.35], [3.93, 0.25, 0.08], [9.2, 0.08, 0.03]]) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    osc(t, 'sine', f * h, t + d + 0.03, g); g.connect(dest);
  }
}
function tuba(t, m, len, v) {   // brassy low oompah
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(900, t + 0.04); lp.frequency.exponentialRampToValueAtTime(350, t + len); lp.Q.value = 2;
  const g = env(t, 0.02, 0.08, 0.6, 0.06, v, len);
  osc(t, 'sawtooth', hz(m), t + len + 0.1, lp); lp.connect(g).connect(out());
}
function squeeze(t, notes, len, v) {   // accordion chord: reedy, wobbly
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200; lp.Q.value = 0.7;
  const g = env(t, 0.01, 0.05, 0.7, 0.05, v, len); lp.connect(g).connect(out());
  for (const m of notes) for (const d of [-8, 8]) osc(t, 'sawtooth', hz(m), t + len + 0.08, lp, d);
}
function kazoo(t, m, len, v) {   // a buzzy little horn with a vowel in it (an instrument, not a voice)
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(hz(m) * 0.97, t); o.frequency.linearRampToValueAtTime(hz(m), t + 0.04);
  const l = ctx.createOscillator(); l.frequency.value = 6; const lg = ctx.createGain(); lg.gain.value = hz(m) * 0.012; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + len + 0.1);
  const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 700; f1.Q.value = 3;
  const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1500; f2.Q.value = 4;
  const g = env(t, 0.02, 0.05, 0.8, 0.05, v, len);
  o.connect(f1).connect(g); o.connect(f2).connect(g); g.connect(out()); o.start(t); o.stop(t + len + 0.1);
}
function ep(t, m, len, v) {   // electric piano (FM-ish tine)
  const f = hz(m), g = env(t, 0.003, 0.4, 0.3, 0.4, v, len);
  const car = ctx.createOscillator(); car.frequency.value = f;
  const mod = ctx.createOscillator(); mod.frequency.value = f * 7; const mg = ctx.createGain(); mg.gain.setValueAtTime(f * 1.2, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.3);
  mod.connect(mg).connect(car.frequency); car.connect(g).connect(out());
  car.start(t); mod.start(t); car.stop(t + len + 0.5); mod.stop(t + len + 0.5);
}
function vibes(t, m, len, v) {
  const f = hz(m), g = env(t, 0.003, 0.6, 0.4, 0.6, v, len);
  const trem = ctx.createGain(); trem.gain.value = 0.75; const l = ctx.createOscillator(); l.frequency.value = 5; const lg = ctx.createGain(); lg.gain.value = 0.25; l.connect(lg).connect(trem.gain);
  osc(t, 'sine', f, t + len + 0.7, trem); osc(t, 'sine', f * 4, t + len + 0.2, trem).frequency.value = f * 4.0; trem.connect(g).connect(out()); l.start(t); l.stop(t + len + 0.7);
}
function pluck(t, m, v, bright = 2000, d = 0.35) {   // pizzicato / upright bass
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(bright, t); lp.frequency.exponentialRampToValueAtTime(150, t + d); lp.Q.value = 1.5;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  osc(t, 'triangle', hz(m), t + d + 0.05, lp); osc(t, 'sawtooth', hz(m), t + d + 0.05, lp).detune.value = 4; lp.connect(g).connect(out());
}
function steel(t, m, v) {   // steel pan: bright inharmonic ring
  const f = hz(m);
  for (const [h, a, d] of [[1, 1, 0.9], [2, 0.5, 0.5], [3.01, 0.25, 0.3], [4.2, 0.12, 0.15]]) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    osc(t, 'sine', f * h, t + d + 0.05, g); g.connect(out());
  }
}
function bassoon(t, m, len, v) {   // nasal reed for the sneaky title tune
  const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = hz(m);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 1.2;
  const g = env(t, 0.02, 0.05, 0.7, 0.05, v, len);
  o.connect(bp).connect(g).connect(out()); o.start(t); o.stop(t + len + 0.1);
}
function theremin(t, m, len, v, prev) {
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(prev ? hz(prev) : hz(m), t); o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.15);
  const l = ctx.createOscillator(); l.frequency.value = 5.5; const lg = ctx.createGain(); lg.gain.value = hz(m) * 0.025; l.connect(lg).connect(o.frequency);
  const g = env(t, 0.08, 0.1, 0.85, 0.2, v, len);
  const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = hz(m) * 2; const g2 = ctx.createGain(); g2.gain.value = 0.15; o2.connect(g2).connect(g);
  o.connect(g).connect(out()); o.start(t); l.start(t); o2.start(t); o.stop(t + len + 0.3); l.stop(t + len + 0.3); o2.stop(t + len + 0.3);
}
function pad(t, notes, len, v, bright = 900) {
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = bright;
  const g = env(t, len * 0.3, 0.1, 1, 0.8, v, len); lp.connect(g).connect(out());
  for (const m of notes) for (const d of [-7, 7]) osc(t, 'sawtooth', hz(m), t + len + 0.9, lp, d);
}
function drum(t, kind, v) {
  if (kind === 'kick') { const g = ctx.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); const o = osc(t, 'sine', 110, t + 0.3, g); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.15); g.connect(out()); }
  if (kind === 'snare') { burst(t, { f: 1800, q: 0.6, d: 0.12, g: v, dest: out() }); tone(t, 220, 160, 0.06, v * 0.4, { dest: out() }); }
  if (kind === 'brush') burst(t, { f: 5000, q: 0.5, a: 0.02, d: 0.12, g: v, dest: out() });
  if (kind === 'hat') burst(t, { f: 8500, q: 1, type: 'highpass', d: 0.03, g: v, dest: out() });
  if (kind === 'shaker') burst(t, { f: 7000, q: 1.5, a: 0.01, d: 0.05, g: v, dest: out() });
  if (kind === 'bongo') tone(t, 330 * r(0.95, 1.05), 260, 0.12, v, { dest: out() });
  if (kind === 'bongoLo') tone(t, 220, 170, 0.15, v, { dest: out() });
  if (kind === 'clap') for (let i = 0; i < 3; i++) burst(t + i * 0.01, { f: 1400, q: 1, d: 0.06, g: v, dest: out() });
  if (kind === 'block') tone(t, 1100, 1000, 0.05, v, { type: 'triangle', dest: out() });
}

// ---------- songs: tempo, chords, a catchy repeating motif + parts per 16th step ----------
const SONGS = {
  title: { bpm: 112, swing: 0, scale: [0, 2, 3, 5, 7, 8, 11], root: 48, chords: [[0, 3, 7], [0, 3, 7], [5, 8, 12], [7, 11, 14]] },
  backyard: { bpm: 138, swing: 0, scale: [0, 2, 4, 5, 7, 9, 11], root: 53, chords: [[0, 4, 7], [7, 11, 14], [7, 11, 14], [0, 4, 7], [5, 9, 12], [0, 4, 7], [7, 11, 14], [0, 4, 7]] },
  market: { bpm: 122, swing: 0, scale: [0, 2, 4, 7, 9], root: 55, chords: [[0, 4, 7, 11], [2, 5, 9, 12], [7, 11, 14, 17], [0, 4, 7, 11], [9, 12, 16, 19], [2, 5, 9, 12], [7, 10, 14, 17], [0, 4, 7, 11]] },
  office: { bpm: 100, swing: 0.33, scale: [0, 2, 3, 5, 7, 9, 10], root: 50, chords: [[0, 3, 7, 10], [5, 9, 12, 15], [0, 3, 7, 10], [7, 10, 14, 17], [2, 5, 9, 12], [7, 11, 14, 17], [0, 3, 7, 10], [7, 11, 14, 17]] },
  beach: { bpm: 116, swing: 0.15, scale: [0, 2, 4, 5, 7, 9, 11], root: 55, chords: [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]] },
  moon: { bpm: 84, swing: 0, scale: [0, 1, 4, 5, 7, 8, 10], root: 45, chords: [[0, 4, 7], [1, 5, 8], [0, 4, 7], [-2, 2, 5]] },
};
function makeMotif(song) {   // a 2-bar tune in the song's scale, then varied each time round
  const sc = song.scale, notes = [];
  let deg = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < 32; i++) {
    const strong = i % 4 === 0, hit = strong ? Math.random() < 0.85 : Math.random() < (i % 2 === 0 ? 0.45 : 0.18);
    if (!hit) { notes.push(null); continue; }
    deg += Math.round((Math.random() - 0.5) * 3.2); deg = Math.max(0, Math.min(sc.length * 2, deg));
    const oct = Math.floor(deg / sc.length), m = song.root + 12 + sc[deg % sc.length] + oct * 12;
    let len = 1; while (i + len < 32 && len < 4 && Math.random() < 0.4) len++;
    notes.push({ m, len });
  }
  return notes;
}
function music() {
  let next = ctx.currentTime + 0.3;
  const go = () => {
    const song = SONGS[M.song] || SONGS.title;
    const sx = 60 / song.bpm / 4;
    if (!M.motif || M.motifFor !== M.song) { M.motif = makeMotif(song); M.motif2 = makeMotif(song); M.motifFor = M.song; M.step = 0; M.bar = 0; }
    while (next < ctx.currentTime + 0.25) {
      if (paused) { next = ctx.currentTime + 0.1; break; }
      const st = M.step % 16, bar = M.bar, i32 = (bar % 2) * 16 + st;
      const swingT = (st % 2 === 1) ? sx * song.swing : 0;
      const t = next + swingT;
      const chord = song.chords[Math.floor(bar / (M.song === 'beach' || M.song === 'title' || M.song === 'moon' ? 1 : 1)) % song.chords.length].map(x => x + song.root);
      const section = Math.floor(bar / 8) % 2;   // A / B: B uses a second motif
      const mot = section ? M.motif2 : M.motif, n = mot[i32];
      PARTS[M.song in PARTS ? M.song : 'title'](t, st, bar, chord, n, sx, song);
      next += sx; M.step++;
      if (st === 15) { M.bar++; if (M.bar % 16 === 0 && Math.random() < 0.5) M.motif2 = makeMotif(song); }
    }
  };
  go(); setInterval(go, 60);
}
const PARTS = {
  title(t, st, bar, ch, n, sx) {   // sneaky pizzicato + bassoon: "tip-toe" music
    if (st % 4 === 0) pluck(t, ch[0] - 12, 0.35, 1200);
    if (st % 4 === 2) pluck(t, ch[st % 8 === 2 ? 1 : 2] - 12 + (bar % 2 ? 12 : 0), 0.22, 1800);
    if (n && bar % 4 >= 1) bassoon(t, n.m - 12, n.len * sx * 0.85, 0.14);
    if (st === 14 && bar % 4 === 3) xylo(t, ch[0] + 24, 0.2);
  },
  backyard(t, st, bar, ch, n, sx) {   // oompah: tuba on the beat, accordion on the off-beat, kazoo tune
    if (st % 8 === 0) tuba(t, (st === 0 ? ch[0] : ch[0] + 7) - 24, sx * 2.5, 0.42);
    if (st % 8 === 4) squeeze(t, ch, sx * 1.4, 0.035);
    if (st % 4 === 2) squeeze(t, ch, sx * 0.9, 0.022);
    if (n) kazoo(t, n.m, n.len * sx * 0.9, 0.2);
    if (st % 4 === 0) drum(t, 'kick', st === 0 ? 0.45 : 0.3);
    if (st % 8 === 4) drum(t, 'snare', 0.18);
    if (st === 12 && bar % 4 === 3) { xylo(t, ch[2] + 12, 0.25); xylo(t + sx, ch[1] + 12, 0.25); xylo(t + sx * 2, ch[0] + 12, 0.25); }
  },
  market(t, st, bar, ch, n, sx) {   // muzak bossa: soft bass, EP comping, shaker, a bland nice melody
    const bass = [0, 3, 6, 8, 10, 14];
    if (bass.includes(st)) pluck(t, (st < 8 ? ch[0] : ch[0] + 7) - 24, 0.4, 600, 0.5);
    if ([0, 3, 6, 10, 12].includes(st)) for (const m of ch) ep(t, m, sx * 1.5, 0.035);
    drum(t, 'shaker', st % 2 ? 0.05 : 0.09);
    if (st === 0 || st === 8) drum(t, 'kick', 0.25);
    if ([3, 6, 10, 13].includes(st)) drum(t, 'block', 0.09);
    if (n) vibes(t, n.m + 12, n.len * sx, 0.07);
  },
  office(t, st, bar, ch, n, sx) {   // elevator jazz: walking bass, brushes, vibraphone
    if (st % 4 === 0) { const walk = [ch[0], ch[1], ch[2], ch[1] + 1][st / 4]; pluck(t, walk - 24, 0.45, 700, 0.6); }
    if (st % 4 === 0) drum(t, 'brush', 0.08); if (st % 8 === 4) drum(t, 'brush', 0.14);
    if (st % 4 === 2) drum(t, 'hat', 0.05);
    if (st === 6 || st === 14) for (const m of ch) ep(t, m, sx * 2, 0.03);
    if (n) vibes(t, n.m + 12, n.len * sx * 1.2, 0.09);
  },
  beach(t, st, bar, ch, n, sx) {   // calypso: bouncy bass, steel pan tune, bongos and shaker
    if ([0, 3, 8, 11].includes(st)) pluck(t, (st === 8 ? ch[2] : ch[0]) - 24, 0.45, 900, 0.3);
    if ([2, 6, 10, 14].includes(st)) for (const m of ch) steel(t, m, 0.05);
    drum(t, 'shaker', st % 2 ? 0.04 : 0.08);
    if ([3, 7, 11].includes(st)) drum(t, 'bongo', 0.18); if ([0, 10].includes(st)) drum(t, 'bongoLo', 0.22);
    if (n) steel(t, n.m + 12, 0.16);
  },
  moon(t, st, bar, ch, n, sx) {   // 50s sci-fi: theremin over a pad and bleeps
    if (st === 0) pad(t, ch.map(m => m + 12), sx * 16, 0.012, 700);
    if (st % 8 === 0) pluck(t, ch[0] - 24, 0.4, 400, 0.9);
    if (n && st % 2 === 0) { theremin(t, n.m + 12, n.len * sx * 1.6, 0.085, M.lastTh); M.lastTh = n.m + 12; }
    if (st % 4 === 3 && Math.random() < 0.3) tone(t, hz(ch[1] + 36), hz(ch[1] + 36), 0.05, 0.04, { type: 'square', dest: out() });
  },
};

let peak = 0;
export function debugInfo() {
  if (!ctx) return 'no ctx';
  const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a);
  let s = 0, pk = 0; for (const v of a) { s += v * v; pk = Math.max(pk, Math.abs(v)); } peak = Math.max(peak * 0.9, pk);
  return `${ctx.state} rms=${Math.sqrt(s / a.length).toFixed(3)} peak=${peak.toFixed(2)} song=${M.song} steps=${stepBufs ? stepBufs.length : 0}`;
}
