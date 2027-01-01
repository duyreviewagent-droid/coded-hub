// human-Police — all sound. Recorded concrete footsteps (Kenney CC0) and recorded voices (Kokoro, made
// offline: tools/voice.py) through a live mix; everything else is synthesised with Web Audio:
// police radio (band-limited, slightly driven, squelch tails), handcuff ratchets, tackles, a patrol car
// siren with Doppler, the hum of a city at night, breathing, and a score that moves from a slow patrol
// bed into a driving chase when a suspect runs.
let ctx = null, master, sfxBus, musicBus, voiceBus, radioBus, reverb, meter;
let noiseBuf = null, brownBuf = null, started = false, paused = false;
let breathF, breathG, clothF, clothG, cityG, cityF;
const S = { music: 0.7, sfx: 1 };
const L = { x: 0, y: 1.6, z: 0 };   // listener

function makeNoise(seconds, brown) {
  const b = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  }
  return b;
}
// open night air: a short slap off distant buildings, then a long soft tail
function makeSpace(seconds) {
  const sr = ctx.sampleRate, len = sr * seconds, b = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) { const t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2.6) * (t < 0.02 ? t / 0.02 : 1) * 0.5; }
    for (let k = 0; k < 8; k++) { const at = Math.floor((0.06 + Math.random() * 0.25) * sr), g = (Math.random() < 0.5 ? -1 : 1) * (0.35 - k * 0.03); for (let j = 0; j < 60; j++) d[at + j] += g * Math.exp(-j / 12); }
    let lp = 0; for (let i = 0; i < len; i++) { const a = 0.45 - 0.38 * Math.min(1, i / len * 2.5); lp += (d[i] - lp) * a; d[i] = lp; }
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
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.25;
  const makeup = ctx.createGain(); makeup.gain.value = 1.9;
  const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -2; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.08;
  master.connect(comp).connect(makeup).connect(limit).connect(ctx.destination);
  meter = ctx.createAnalyser(); meter.fftSize = 2048; limit.connect(meter);
  reverb = ctx.createConvolver(); reverb.buffer = makeSpace(2.6);
  const rv = ctx.createGain(); rv.gain.value = 0.5; reverb.connect(rv).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = S.sfx; sfxBus.connect(master);
  const sr = ctx.createGain(); sr.gain.value = 0.28; sfxBus.connect(sr).connect(reverb);
  musicBus = ctx.createGain(); musicBus.gain.value = S.music * 1.4; musicBus.connect(master);
  const mr = ctx.createGain(); mr.gain.value = 0.5; musicBus.connect(mr).connect(reverb);
  // voices of people around you (dry-ish, a little space)
  voiceBus = ctx.createGain(); voiceBus.gain.value = 1.5; voiceBus.connect(sfxBus);
  // the radio: a small speaker on your shoulder — telephone band, a little crunch
  radioBus = ctx.createGain(); radioBus.gain.value = 1.0;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 420; hp.Q.value = 0.7;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3100; lp.Q.value = 0.9;
  const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1700; pk.gain.value = 6; pk.Q.value = 1.2;
  const ws = ctx.createWaveShaper(); const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 2.6) / Math.tanh(2.6); } ws.curve = curve;
  const rg = ctx.createGain(); rg.gain.value = 1.25;
  const rp = ctx.createStereoPanner(); rp.pan.value = -0.18;   // left shoulder
  radioBus.connect(hp).connect(pk).connect(ws).connect(lp).connect(rg).connect(rp).connect(sfxBus);
  noiseBuf = makeNoise(4, false); brownBuf = makeNoise(4, true);
  Promise.all([0, 1, 2, 3, 4].map(i => fetch(`sounds/step${i}.wav`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))))
    .then(bs => { stepBufs = bs; }).catch(e => console.log('steps not loaded', e));
  loadVoices();
}
export const ready = () => !!ctx;
export const now = () => ctx ? ctx.currentTime : 0;

// ---------------------------------------------------------------- listener + positional sources
export function listener(x, y, z, yaw) {
  L.x = x; L.y = y; L.z = z; L.yaw = yaw;
  if (!ctx) return;
  const l = ctx.listener, t = ctx.currentTime;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);   // camera looks along -Z rotated by yaw
  if (l.positionX) { l.positionX.setTargetAtTime(x, t, 0.02); l.positionY.setTargetAtTime(y, t, 0.02); l.positionZ.setTargetAtTime(z, t, 0.02); l.forwardX.setTargetAtTime(fx, t, 0.02); l.forwardY.setTargetAtTime(0, t, 0.02); l.forwardZ.setTargetAtTime(fz, t, 0.02); l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; }
  else { l.setPosition(x, y, z); l.setOrientation(fx, 0, fz, 0, 1, 0); }
}
function at(pos, dest = sfxBus, ref = 2.5) {
  if (!pos) return dest;
  const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; p.maxDistance = 200;
  if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y ?? 1; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y ?? 1, pos.z);
  p.connect(dest); return p;
}
const dist = pos => pos ? Math.hypot(pos.x - L.x, pos.z - L.z) : 0;

// ---------------------------------------------------------------- recorded footsteps
let stepBufs = null, lastStep = -1;
function recorded(t, { gain = 1, rate = 1, pan = 0, lp = 18000, pos = null }) {
  let i; do { i = Math.floor(Math.random() * stepBufs.length); } while (i === lastStep && stepBufs.length > 1);
  lastStep = i;
  const s = ctx.createBufferSource(); s.buffer = stepBufs[i]; s.playbackRate.value = rate;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp;
  const g = ctx.createGain(); g.gain.value = gain;
  if (pos) { s.connect(f).connect(g).connect(at(pos)); }
  else { const p = ctx.createStereoPanner(); p.pan.value = pan; s.connect(f).connect(g).connect(p).connect(sfxBus); }
  s.start(t);
}
function burst(t, { f = 1000, q = 1, type = 'bandpass', a = 0.002, d = 0.05, g = 0.5, pan = 0, dest = sfxBus, pos = null }) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  if (pos) s.connect(fl).connect(e).connect(at(pos, dest));
  else { const p = ctx.createStereoPanner(); p.pan.value = pan; s.connect(fl).connect(e).connect(p).connect(dest); }
  s.start(t, Math.random() * 3); s.stop(t + a + d + 0.05);
}
function thump(t, f0, f1, d, g, pan = 0, pos = null) {
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.003); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  if (pos) o.connect(e).connect(at(pos)); else { const p = ctx.createStereoPanner(); p.pan.value = pan; o.connect(e).connect(p).connect(sfxBus); }
  o.start(t); o.stop(t + d + 0.02);
}
function tone(t, f, d, g, type = 'sine', dest = sfxBus, pos = null) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.004); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(e).connect(pos ? at(pos, dest) : dest); o.start(t); o.stop(t + d + 0.03);
}

// a step: yours (pan) or someone else's (pos). Others are heard from where they are; far ones are quiet.
export function step({ speed = 1.4, run = 0, sneak = 0, side = 0, pan = 0, soft = false, pos = null, heavy = 1 }) {
  if (!ctx || paused) return;
  if (pos && dist(pos) > 60) return;
  const t = ctx.currentTime + 0.005, r = () => 0.85 + Math.random() * 0.3;
  const loud = 2.4 * heavy * (0.35 + Math.min(speed, 5) * 0.12 + run * 0.25) * (1 - sneak * 0.65) * (soft ? 0.55 : 1) * r();
  const tn = (1 + run * 0.35) * r();
  if (stepBufs) {
    recorded(t, { gain: loud * 0.75, rate: (0.92 + run * 0.12) * (0.94 + Math.random() * 0.12) * (soft ? 0.9 : 1), pan, lp: sneak > 0.5 ? 2500 : 16000, pos });
    thump(t, 95 * tn, 45, 0.08, loud * 0.28, pan, pos);
    return;
  }
  thump(t, 110 * tn, 45, 0.07 + run * 0.02, loud * 0.55, pan, pos);
  burst(t, { f: 1700 * tn, q: 1.4, d: 0.025 + run * 0.01, g: loud * 0.5, pan, pos });
}
export function jump(run = 0) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.003;
  burst(t, { f: 2400, q: 0.9, a: 0.004, d: 0.06, g: 0.5 + run * 0.3 });
  thump(t, 90, 50, 0.06, 0.5);
  burst(t + 0.02, { f: 750, q: 0.9, a: 0.02, d: 0.16, g: 0.22 + run * 0.1 });
  burst(t + 0.03, { f: 2800, q: 0.5, a: 0.04, d: 0.25, g: 0.25 });
  keys(t + 0.01, 0.6);
}
export function land(impact = 3, run = 0) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.003, k = Math.min(1.6, impact / 3);
  for (const [dt, pan] of [[0, -0.12], [0.028 + Math.random() * 0.02, 0.12]]) {
    if (stepBufs) recorded(t + dt, { gain: 1.0 * k, rate: 0.82 + Math.random() * 0.08, pan });
    thump(t + dt, 120, 42, 0.11, 1.0 * k, pan);
    burst(t + dt, { f: 1500, q: 1.2, d: 0.035, g: 0.9 * k, pan });
  }
  burst(t + 0.05, { f: 3000, q: 0.5, a: 0.03, d: 0.3, g: 0.3 * k });
  keys(t + 0.03, k);
}
// the duty belt: keys and kit jingling
function keys(t, k = 1) {
  for (let i = 0; i < 4; i++) tone(t + i * 0.012 + Math.random() * 0.02, 3200 + Math.random() * 2600, 0.05 + Math.random() * 0.05, 0.03 * k, 'sine');
}
export function cloth(amount, pos = null) {
  if (!ctx || paused) return;
  burst(ctx.currentTime, { f: 2800, q: 0.5, a: 0.06, d: 0.35, g: 0.35 * amount, pos });
}

// ---------------------------------------------------------------- the arrest
// a body taken down onto concrete
export function tackle(pos) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.01;
  burst(t, { f: 1800, q: 0.6, a: 0.01, d: 0.25, g: 0.6, pos });              // clothes grabbed
  thump(t + 0.32, 140, 38, 0.22, 1.6, 0, pos);                                 // hits the ground
  burst(t + 0.32, { f: 500, q: 0.7, d: 0.14, g: 1.0, pos });
  burst(t + 0.34, { f: 2600, q: 0.5, a: 0.02, d: 0.3, g: 0.4, pos });
  if (stepBufs) recorded(t + 0.31, { gain: 1.6, rate: 0.7, pos });
}
// ratchet: the single bar swings through the cuff, click-click-click, then the double lock
export function cuffs(pos, which = 0) {
  if (!ctx || paused) return;
  let t = ctx.currentTime + 0.02;
  tone(t, 2400, 0.25, 0.08, 'triangle', sfxBus, pos); tone(t, 3710, 0.2, 0.05, 'sine', sfxBus, pos);   // the steel rings
  const n = 7 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    const tt = t + 0.05 + i * (0.022 + i * 0.002);
    burst(tt, { f: 4200 + Math.random() * 900, q: 4, a: 0.001, d: 0.012, g: 0.7, pos });
    burst(tt, { f: 1500, q: 2, a: 0.001, d: 0.01, g: 0.25, pos });
  }
  t += 0.05 + n * 0.03 + 0.12;
  burst(t, { f: 3000, q: 3, a: 0.001, d: 0.02, g: 0.6, pos }); burst(t + 0.05, { f: 3400, q: 3, a: 0.001, d: 0.02, g: 0.5, pos });
  tone(t, 5200, 0.12, 0.03, 'sine', sfxBus, pos);
}
export function bagDrop(pos) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.01;
  thump(t, 90, 40, 0.16, 0.9, 0, pos); burst(t, { f: 900, q: 0.6, d: 0.12, g: 0.7, pos }); burst(t, { f: 3000, q: 0.5, a: 0.01, d: 0.2, g: 0.25, pos });
  for (let i = 0; i < 6; i++) tone(t + 0.01 + Math.random() * 0.08, 2500 + Math.random() * 3500, 0.12, 0.05, 'sine', sfxBus, pos);   // coins inside
}
export function pickup() {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.01;
  burst(t, { f: 2200, q: 0.6, a: 0.02, d: 0.2, g: 0.45 });
  for (let i = 0; i < 5; i++) tone(t + 0.05 + Math.random() * 0.1, 2800 + Math.random() * 3000, 0.1, 0.04);
}
export function torchClick(on) {
  if (!ctx) return;
  const t = ctx.currentTime + 0.005;
  burst(t, { f: on ? 3600 : 3000, q: 5, a: 0.001, d: 0.015, g: 0.5 }); burst(t + 0.03, { f: 2200, q: 4, a: 0.001, d: 0.012, g: 0.25 });
}
export function uiTick(f = 1800, g = 0.12) { if (!ctx) return; tone(ctx.currentTime + 0.005, f, 0.06, g, 'sine'); }
// a short warning tone when a suspect has been seen (the "you've been spotted" moment)
export function spotted(pos) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.01;
  burst(t, { f: 2600, q: 0.5, a: 0.03, d: 0.3, g: 0.3, pos });
  thump(t, 70, 40, 0.5, 0.5);
}

// ---------------------------------------------------------------- the patrol car
export class Siren {
  constructor() {
    this.o = ctx.createOscillator(); this.o.type = 'sawtooth';
    this.o2 = ctx.createOscillator(); this.o2.type = 'square';
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.6;
    this.g = ctx.createGain(); this.g.gain.value = 0;
    this.p = ctx.createPanner(); this.p.panningModel = 'HRTF'; this.p.distanceModel = 'inverse'; this.p.refDistance = 6; this.p.rolloffFactor = 1.1;
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    this.o.connect(f); this.o2.connect(g2).connect(f); f.connect(this.g).connect(this.p).connect(sfxBus);
    this.o.start(); this.o2.start(); this.mode = 'off'; this.t = 0; this.last = null;
  }
  set(mode) { this.mode = mode; }
  update(dt, pos, vel) {
    this.t += dt;
    const tt = ctx.currentTime;
    let base;
    if (this.mode === 'wail') base = 700 + 600 * (0.5 - 0.5 * Math.cos(this.t * Math.PI * 2 / 4.2));
    else if (this.mode === 'yelp') base = 700 + 650 * (0.5 - 0.5 * Math.cos(this.t * Math.PI * 2 / 0.32));
    else if (this.mode === 'chirp') base = this.t % 1.6 < 0.25 ? 700 + 1600 * (this.t % 1.6) : 0;
    else base = 0;
    // Doppler from the car's speed towards or away from you
    const dx = L.x - pos.x, dz = L.z - pos.z, d = Math.hypot(dx, dz) || 1;
    const vr = (vel.x * dx + vel.z * dz) / d;
    const dop = 343 / (343 - vr);
    const f = Math.max(20, base * dop);
    this.o.frequency.setTargetAtTime(f, tt, 0.01); this.o2.frequency.setTargetAtTime(f * 1.005, tt, 0.01);
    this.g.gain.setTargetAtTime(base > 0 && !paused ? 0.32 : 0, tt, 0.03);
    if (this.p.positionX) { this.p.positionX.setTargetAtTime(pos.x, tt, 0.02); this.p.positionY.value = 1.5; this.p.positionZ.setTargetAtTime(pos.z, tt, 0.02); }
    else this.p.setPosition(pos.x, 1.5, pos.z);
  }
}
let siren = null;
export function getSiren() { if (!ctx) return null; return siren ||= new Siren(); }
// engine of the patrol car
export class Engine {
  constructor() {
    this.o = ctx.createOscillator(); this.o.type = 'sawtooth'; this.o.frequency.value = 40;
    const n = ctx.createBufferSource(); n.buffer = brownBuf; n.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    this.g = ctx.createGain(); this.g.gain.value = 0;
    this.p = ctx.createPanner(); this.p.panningModel = 'equalpower'; this.p.distanceModel = 'inverse'; this.p.refDistance = 5;
    const og = ctx.createGain(); og.gain.value = 0.25;
    this.o.connect(og).connect(f); n.connect(f); f.connect(this.g).connect(this.p).connect(sfxBus);
    this.o.start(); n.start(); this.f = f;
  }
  update(pos, rpm, on) {
    const t = ctx.currentTime;
    this.o.frequency.setTargetAtTime(32 + rpm * 70, t, 0.1); this.f.frequency.setTargetAtTime(200 + rpm * 500, t, 0.1);
    this.g.gain.setTargetAtTime(on && !paused ? 0.5 + rpm * 0.6 : 0, t, 0.2);
    if (this.p.positionX) { this.p.positionX.setTargetAtTime(pos.x, t, 0.02); this.p.positionY.value = 0.6; this.p.positionZ.setTargetAtTime(pos.z, t, 0.02); } else this.p.setPosition(pos.x, 0.6, pos.z);
  }
}
let engine = null;
export function getEngine() { if (!ctx) return null; return engine ||= new Engine(); }
export function doorSlam(pos) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.01;
  thump(t, 110, 50, 0.16, 1.2, 0, pos); burst(t, { f: 700, q: 0.8, d: 0.12, g: 0.8, pos }); burst(t + 0.005, { f: 3000, q: 2, d: 0.04, g: 0.3, pos });
}

// ---------------------------------------------------------------- voices
const VB = {}; let voiceIndex = [];
function loadVoices() {
  fetch('voice/index.json').then(r => r.json()).then(ids => {
    voiceIndex = ids;
    // radio and your own lines first: they're needed soonest
    const order = ids.slice().sort((a, b) => (a[0] === 'd' || a[0] === 'o' ? 0 : 1) - (b[0] === 'd' || b[0] === 'o' ? 0 : 1));
    let i = 0;
    const next = () => {
      if (i >= order.length) return;
      const id = order[i++];
      fetch(`voice/${id}.mp3`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(buf => { VB[id] = buf; }).catch(() => { }).finally(next);
    };
    for (let k = 0; k < 6; k++) next();
  }).catch(e => console.log('no voices', e));
}
export const hasVoice = id => !!VB[id];
export const voiceLen = id => VB[id] ? VB[id].duration : 0;
// someone says a line: from where they stand (pos) or close to you (pos = null)
export function say(id, { pos = null, gain = 1, rate = 1 } = {}) {
  if (!ctx || !VB[id]) return 0;
  const t = ctx.currentTime + 0.02;
  const s = ctx.createBufferSource(); s.buffer = VB[id]; s.playbackRate.value = rate;
  const g = ctx.createGain(); g.gain.value = gain;
  s.connect(g).connect(pos ? at(pos, voiceBus, 3) : voiceBus); s.start(t);
  return VB[id].duration / rate;
}
// radio transmission: squelch, the phrases joined like a dispatcher reading them, squelch tail
let radioUntil = 0;
export function radio(ids, { gap = 0.06 } = {}) {
  if (!ctx) return 0;
  let t = Math.max(ctx.currentTime + 0.05, radioUntil + 0.35);
  const t0 = t;
  squelch(t, true); t += 0.16;
  for (const id of ids) {
    const b = VB[id]; if (!b) continue;
    const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = 1.0;
    const g = ctx.createGain(); g.gain.value = 1.1;
    s.connect(g).connect(radioBus); s.start(t);
    t += b.duration + gap;
  }
  hiss(t0, t + 0.05);
  squelch(t + 0.03, false);
  radioUntil = t + 0.25;
  return { start: t0 - ctx.currentTime, end: radioUntil - ctx.currentTime };
}
export const radioBusy = () => ctx && ctx.currentTime < radioUntil;
function squelch(t, open) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.5;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.005); g.gain.setValueAtTime(0.5, t + (open ? 0.06 : 0.14)); g.gain.exponentialRampToValueAtTime(0.001, t + (open ? 0.1 : 0.2));
  s.connect(f).connect(g).connect(radioBus); s.start(t, Math.random()); s.stop(t + 0.25);
  if (open) tone(t, 1250, 0.08, 0.12, 'sine', radioBus);   // talk-permit chirp
}
function hiss(t0, t1) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2000; f.Q.value = 0.4;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.022, t0 + 0.05); g.gain.setValueAtTime(0.022, t1 - 0.05); g.gain.linearRampToValueAtTime(0, t1);
  s.connect(f).connect(g).connect(radioBus); s.start(t0, Math.random()); s.stop(t1 + 0.05);
}
// your own key-up on the shoulder mic, then your line goes out over the air too
export function keyUp() { if (ctx) { squelch(ctx.currentTime + 0.01, true); } }

// ---------------------------------------------------------------- ambience
export function start() {
  if (started || !ctx) return; started = true;
  const loop = buf => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; return s; };
  // breathing
  const bs = loop(noiseBuf);
  breathF = ctx.createBiquadFilter(); breathF.type = 'bandpass'; breathF.frequency.value = 900; breathF.Q.value = 0.8;
  const bl = ctx.createBiquadFilter(); bl.type = 'lowpass'; bl.frequency.value = 2600;
  breathG = ctx.createGain(); breathG.gain.value = 0;
  bs.connect(breathF).connect(bl).connect(breathG).connect(sfxBus); bs.start(0, Math.random());
  // uniform rustle + belt kit
  const cs = loop(noiseBuf);
  clothF = ctx.createBiquadFilter(); clothF.type = 'bandpass'; clothF.frequency.value = 3200; clothF.Q.value = 0.6;
  clothG = ctx.createGain(); clothG.gain.value = 0;
  cs.connect(clothF).connect(clothG).connect(sfxBus); cs.start(0, Math.random());
  // the city at night: distant traffic rumble, the odd far-off car
  const rs = loop(brownBuf);
  cityF = ctx.createBiquadFilter(); cityF.type = 'lowpass'; cityF.frequency.value = 320;
  cityG = ctx.createGain(); cityG.gain.value = 0.16;
  rs.connect(cityF).connect(cityG).connect(sfxBus); rs.start(0, Math.random());
  setInterval(distantEvent, 3000);
  music();
}
function distantEvent() {
  if (!ctx || paused || Math.random() > 0.35) return;
  const t = ctx.currentTime + 0.1, r = Math.random();
  const pan = Math.random() * 2 - 1;
  if (r < 0.45) {   // a car passing a few streets away
    const s = ctx.createBufferSource(); s.buffer = brownBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 300; f.Q.value = 0.7;
    const g = ctx.createGain(); const d = 3 + Math.random() * 3;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + d * 0.5); g.gain.linearRampToValueAtTime(0, t + d);
    f.frequency.setValueAtTime(380, t); f.frequency.linearRampToValueAtTime(240, t + d);
    const p = ctx.createStereoPanner(); p.pan.setValueAtTime(pan, t); p.pan.linearRampToValueAtTime(-pan, t + d);
    s.connect(f).connect(g).connect(p).connect(sfxBus); s.start(t, Math.random()); s.stop(t + d + 0.1);
  } else if (r < 0.6) {   // a siren somewhere across town
    const o = ctx.createOscillator(); o.type = 'triangle'; const d = 5;
    for (let k = 0; k < 5; k++) { o.frequency.setValueAtTime(650, t + k); o.frequency.linearRampToValueAtTime(1150, t + k + 0.5); o.frequency.linearRampToValueAtTime(650, t + k + 1); }
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.012, t + 1.5); g.gain.linearRampToValueAtTime(0, t + d);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    o.connect(f).connect(g).connect(p).connect(sfxBus); o.connect(f); o.start(t); o.stop(t + d + 0.1);
    const rvs = ctx.createGain(); rvs.gain.value = 0.5; g.connect(rvs).connect(reverb);
  } else if (r < 0.75) {   // a dog barking far off
    for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k++) {
      const tt = t + k * (0.35 + Math.random() * 0.2);
      burst(tt, { f: 700, q: 3, a: 0.01, d: 0.12, g: 0.06, pan }); tone(tt, 420 + Math.random() * 60, 0.1, 0.02, 'sawtooth', sfxBus);
    }
  } else {   // a car horn
    const d = 0.25 + Math.random() * 0.3;
    for (const fr of [415, 520]) { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = fr; const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.008, t + 0.02); g.gain.setValueAtTime(0.008, t + d); g.gain.linearRampToValueAtTime(0, t + d + 0.05); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; const p = ctx.createStereoPanner(); p.pan.value = pan; o.connect(f).connect(g).connect(p).connect(sfxBus); const rr = ctx.createGain(); rr.gain.value = 1; g.connect(rr).connect(reverb); o.start(t); o.stop(t + d + 0.1); }
  }
}

export function setMusic(v) { S.music = v; if (musicBus) musicBus.gain.setTargetAtTime(v * 1.4, ctx.currentTime, 0.3); }
export function setSfx(v) { S.sfx = v; if (sfxBus) sfxBus.gain.setTargetAtTime(v, ctx.currentTime, 0.1); }
export function pause(p) {
  paused = p; if (!ctx) return;
  master.gain.setTargetAtTime(p ? 0.25 : 0.95, ctx.currentTime, 0.15);
  if (breathG) { breathG.gain.setTargetAtTime(0, ctx.currentTime, 0.05); clothG.gain.setTargetAtTime(0, ctx.currentTime, 0.05); }
}

let breathPh = 0, lastT = 0;
export function body({ speed, run, exertion, phase, sneak }) {
  if (!ctx || !breathG || paused) return;
  const nw = ctx.currentTime, dt = Math.min(0.1, nw - lastT || 0.016); lastT = nw;
  const rate = 0.23 + exertion * 0.62;
  breathPh = (breathPh + dt * rate) % 1;
  let env, f;
  if (breathPh < 0.42) { env = Math.sin(breathPh / 0.42 * Math.PI) * 0.6; f = 1400; }
  else if (breathPh < 0.9) { env = Math.sin((breathPh - 0.42) / 0.48 * Math.PI); f = 750; }
  else { env = 0; f = 900; }
  const level = (0.012 + exertion * exertion * 0.3) * (1 - sneak * 0.5);
  breathG.gain.setTargetAtTime(env * level, nw, 0.05);
  breathF.frequency.setTargetAtTime(f + exertion * 300, nw, 0.08);
  const swing = Math.abs(Math.sin(phase * Math.PI * 2));
  clothG.gain.setTargetAtTime(Math.min(speed, 5) * (0.02 + run * 0.02) * (0.3 + swing * 0.7), nw, 0.04);
  cityG.gain.setTargetAtTime(0.16, nw, 1);
}

// ---------------------------------------------------------------- music
// D minor, 96 bpm. Patrol: a dark pad, a slow bass pulse, soft ticking. Chase: driving sixteenth bass,
// kick and snare, a string ostinato. The two cross-fade with the tension of the moment.
const BPM = 96, SIX = 60 / BPM / 4;
const PROG = [[38, [50, 53, 57, 62]], [34, [50, 53, 58, 62]], [31, [50, 55, 58, 62]], [33, [49, 52, 57, 61]]];   // Dm  Bb  Gm  A
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
let patrolG, chaseG, intensity = 0, intTarget = 0, step16 = 0, nextT = 0, stinger = null;
export function setTension(x) { intTarget = Math.max(0, Math.min(1, x)); }
function music() {
  patrolG = ctx.createGain(); patrolG.gain.value = 1; patrolG.connect(musicBus);
  chaseG = ctx.createGain(); chaseG.gain.value = 0; chaseG.connect(musicBus);
  nextT = ctx.currentTime + 0.3;
  setInterval(() => {
    if (!ctx) return;
    intensity += (intTarget - intensity) * (intTarget > intensity ? 0.12 : 0.03);
    patrolG.gain.setTargetAtTime(paused ? 0.6 : 1 - intensity * 0.75, ctx.currentTime, 0.4);
    chaseG.gain.setTargetAtTime(paused ? 0 : intensity, ctx.currentTime, 0.25);
    while (nextT < ctx.currentTime + 0.35) { sched(nextT, step16); nextT += SIX; step16++; }
  }, 90);
}
function sched(t, s) {
  const bar = Math.floor(s / 16), pos = s % 16, [root, ch] = PROG[Math.floor(bar / 2) % 4];
  // ---- patrol layer ----
  if (pos === 0 && bar % 2 === 0) padChord(t, ch, SIX * 32, patrolG);
  if (pos === 0 || pos === 10) bass(t, root, SIX * (pos ? 5 : 9), 0.16, patrolG, 240);
  if (pos % 4 === 2) tick(t, 0.012, patrolG);
  if (pos === 8 && Math.random() < 0.45) bell(t, ch[1 + Math.floor(Math.random() * 3)] + 12, 0.05, patrolG);
  // ---- chase layer (only built while it can be heard) ----
  if (intensity < 0.02) return;
  const C = chaseG;
  const bl = [0, 0, 12, 0, 0, 12, 0, 10, 0, 0, 12, 0, 7, 0, 10, 12][pos];
  bass(t, root + bl, SIX * 0.9, 0.2, C, 700 + 900 * intensity, 'sawtooth');
  if (pos % 4 === 0) kick(t, C);
  if (pos === 4 || pos === 12) snare(t, C);
  if (pos % 2 === 0) tick(t, pos % 4 === 2 ? 0.05 : 0.025, C);
  if (pos % 2 === 0) stringNote(t, ch[[3, 2, 3, 1, 3, 2, 3, 0][pos / 2]] + 12, SIX * 1.8, 0.05, C);
  if (pos === 0 && bar % 2 === 0) stab(t, ch, C);
}
function padChord(t, notes, dur, dest) {
  for (const m of notes) for (const det of [-7, 7]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det + (Math.random() - 0.5) * 4;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(380, t); f.frequency.linearRampToValueAtTime(900, t + dur * 0.5); f.frequency.linearRampToValueAtTime(400, t + dur); f.Q.value = 0.5;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.011, t + 1.6); g.gain.setValueAtTime(0.011, t + dur - 1); g.gain.linearRampToValueAtTime(0, t + dur + 0.8);
    o.connect(f).connect(g).connect(dest); o.start(t); o.stop(t + dur + 1);
  }
}
function bass(t, m, d, v, dest, cut = 300, type = 'triangle') {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz(m);
  const s = ctx.createOscillator(); s.type = 'sine'; s.frequency.value = hz(m - 12);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(Math.max(80, cut * 0.3), t + d); f.Q.value = 3;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  const sg = ctx.createGain(); sg.gain.value = 0.7;
  o.connect(f).connect(g).connect(dest); s.connect(sg).connect(g); o.start(t); s.start(t); o.stop(t + d + 0.05); s.stop(t + d + 0.05);
}
function tick(t, v, dest) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
  const g = ctx.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
  s.connect(f).connect(g).connect(dest); s.start(t, Math.random() * 3); s.stop(t + 0.06);
}
function kick(t, dest) {
  const o = ctx.createOscillator(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
  o.connect(g).connect(dest); o.start(t); o.stop(t + 0.35);
}
function snare(t, dest) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.7;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.28, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  s.connect(f).connect(g).connect(dest); s.start(t, Math.random() * 3); s.stop(t + 0.2);
  const o = ctx.createOscillator(); o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
  const og = ctx.createGain(); og.gain.setValueAtTime(0.15, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(og).connect(dest); o.start(t); o.stop(t + 0.12);
}
function stringNote(t, m, d, v, dest) {
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(f).connect(g).connect(dest); o.start(t); o.stop(t + d + 0.05);
}
function stab(t, ch, dest) {
  for (const m of ch) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.6); const g = ctx.createGain(); g.gain.setValueAtTime(0.03, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7); o.connect(f).connect(g).connect(dest); o.start(t); o.stop(t + 0.75); }
}
function bell(t, m, v, dest) {
  for (const [h, a] of [[1, 1], [2.76, 0.4], [5.4, 0.15]]) {
    const o = ctx.createOscillator(); o.frequency.value = hz(m) * h;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 3 / h);
    o.connect(g).connect(dest); o.start(t); o.stop(t + 3.2);
  }
}
// short musical moments: a resolving chord for an arrest, a low drop when one gets away
export function sting(kind) {
  if (!ctx) return;
  const t = ctx.currentTime + 0.05;
  if (kind === 'arrest') { for (const [i, m] of [62, 66, 69, 74].entries()) bell(t + i * 0.07, m, 0.07, musicBus); padChord(t, [50, 57, 62, 66], 3, musicBus); }
  else if (kind === 'escape') { bass(t, 26, 2.5, 0.3, musicBus, 200, 'sawtooth'); bell(t, 61, 0.05, musicBus); }
  else if (kind === 'call') { bell(t, 69, 0.04, musicBus); bell(t + 0.18, 74, 0.04, musicBus); }
  else if (kind === 'shift') { for (const [i, m] of [50, 57, 62, 65, 69].entries()) bell(t + i * 0.12, m, 0.06, musicBus); }
}

export function debugInfo() {
  if (!ctx) return 'no ctx';
  const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a);
  let r = 0, pk = 0; for (const v of a) { r += v * v; pk = Math.max(pk, Math.abs(v)); }
  return `${ctx.state} rms=${Math.sqrt(r / a.length).toFixed(3)} peak=${pk.toFixed(2)} voices=${Object.keys(VB).length}/${voiceIndex.length} tension=${intensity.toFixed(2)}`;
}
