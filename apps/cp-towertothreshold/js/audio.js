// Tower, To, Threshold — all sound is made live with Web Audio, plus HUMAN's recorded footsteps (Kenney, CC0).
// Music climbs with you: sparse piano at the bottom, a pulse joins in TO, strings and a heartbeat in THRESHOLD.
let meter = null, ctx = null, master, sfxBus, musicBus, musicLP, reverb, roomBus;
let noiseBuf = null, brownBuf = null;
let windF, windG, fallG, fallF, roomG, gustG, gustF, started = false, paused = false;
const S = { music: 0.7, sfx: 1 };
const M = { sec: 0, frac: 0, duck: 0, ended: false };

function makeNoise(seconds, brown) {
  const b = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
  }
  return b;
}
// a tall, empty concrete shaft: early slaps then a long dark tail
function makeHall(seconds) {
  const sr = ctx.sampleRate, len = sr * seconds, b = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 1.7) * (t < 0.015 ? t / 0.015 : 1) * 0.6;
    }
    for (let k = 0; k < 16; k++) {
      const at = Math.floor((0.013 + Math.random() * 0.09) * sr), g = (Math.random() < 0.5 ? -1 : 1) * (0.5 - k * 0.025);
      for (let j = 0; j < 40; j++) d[at + j] += g * Math.exp(-j / 8);
    }
    let lp = 0;
    for (let i = 0; i < len; i++) { const a = 0.5 - 0.42 * Math.min(1, i / len * 3); lp += (d[i] - lp) * a; d[i] = lp; }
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
  const makeup = ctx.createGain(); makeup.gain.value = 2.4;   // HUMAN's lesson: without this the mix sits near -38 dB
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -2; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.08;
  master.connect(comp).connect(makeup).connect(limit).connect(ctx.destination);
  meter = ctx.createAnalyser(); meter.fftSize = 2048; limit.connect(meter);
  reverb = ctx.createConvolver(); reverb.buffer = makeHall(4.2);
  const rv = ctx.createGain(); rv.gain.value = 0.55; reverb.connect(rv).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = S.sfx; sfxBus.connect(master);
  roomBus = ctx.createGain(); roomBus.gain.value = 0.36; sfxBus.connect(roomBus).connect(reverb);
  musicLP = ctx.createBiquadFilter(); musicLP.type = 'lowpass'; musicLP.frequency.value = 20000; musicLP.Q.value = 0.5;
  musicBus = ctx.createGain(); musicBus.gain.value = S.music * 2.0; musicLP.connect(musicBus).connect(master);
  const ms = ctx.createGain(); ms.gain.value = 0.7; musicBus.connect(ms).connect(reverb);
  noiseBuf = makeNoise(4, false); brownBuf = makeNoise(4, true);
  Promise.all([0, 1, 2, 3, 4].map(i => fetch(`sounds/step${i}.wav`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))))
    .then(bs => { stepBufs = bs; }).catch(e => console.log('steps not loaded', e));
}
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
const loop = buf => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random(); return s; };
const noiseLayer = (buf, type, f, q, dest = sfxBus) => {
  const s = loop(buf), fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = ctx.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(dest); s.start(); return [fl, g];
};

export function start() {
  if (started || !ctx) return; started = true;
  [windF, windG] = noiseLayer(noiseBuf, 'bandpass', 500, 0.6);        // wind round the tower, stronger the higher you are
  [fallF, fallG] = noiseLayer(noiseBuf, 'bandpass', 700, 0.5);        // air rushing past while you fall
  [gustF, gustG] = noiseLayer(noiseBuf, 'bandpass', 380, 0.9);        // gusts that shove you
  const [, rg] = noiseLayer(brownBuf, 'lowpass', 160, 0.5); roomG = rg; roomG.gain.value = 0.09;
  music();
}

export function setMusic(v) { S.music = v; if (musicBus) musicBus.gain.setTargetAtTime(v * 2.0, ctx.currentTime, 0.3); }
export function setSfx(v) { S.sfx = v; if (sfxBus) sfxBus.gain.setTargetAtTime(v, ctx.currentTime, 0.1); }
export function pause(p) {
  paused = p; if (!ctx) return;
  master.gain.setTargetAtTime(p ? 0.25 : 0.95, ctx.currentTime, 0.15);
  if (fallG) for (const g of [fallG, gustG]) g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
}

function burst(t, { f = 1000, q = 1, type = 'bandpass', a = 0.002, d = 0.05, g = 0.5, pan = 0, dest = sfxBus, buf }) {
  const s = ctx.createBufferSource(); s.buffer = buf || noiseBuf;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  s.connect(fl).connect(e).connect(p).connect(dest);
  s.start(t, Math.random() * 3); s.stop(t + a + d + 0.05);
  return fl;
}
function tone(t, f0, f1, d, g, { type = 'sine', pan = 0, a = 0.003, dest = sfxBus } = {}) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  o.connect(e).connect(p).connect(dest); o.start(t); o.stop(t + d + 0.02);
}
const ok = () => ctx && !paused;

// ---------- the body ----------
export function step({ speed = 1.4, run = 0, side = 0, pan = 0, soft = false, surface = 'stone' }) {
  if (!ok()) return;
  const t = ctx.currentTime + 0.005, r = () => 0.85 + Math.random() * 0.3;
  const loud = 2.4 * (0.35 + Math.min(speed, 5) * 0.12 + run * 0.25) * (soft ? 0.55 : 1) * r();
  if (stepBufs) {
    recorded(t, { gain: loud * 0.75, rate: (0.92 + run * 0.12) * (0.94 + Math.random() * 0.12) * (surface === 'metal' ? 1.15 : 1), pan, lp: surface === 'ice' ? 6000 : 16000 });
    tone(t, 95, 45, 0.08, loud * 0.28, { pan });
  } else {
    tone(t, 110, 45, 0.08, loud * 0.55, { pan });
    burst(t, { f: 1700, q: 1.4, d: 0.03, g: loud * 0.5, pan });
  }
  if (surface === 'metal') tone(t + 0.003, 1900 * r(), 1700, 0.12, loud * 0.025, { type: 'triangle', pan });   // a little ring off the steel
  if (surface === 'ice') burst(t + 0.01, { f: 6500, q: 3, d: 0.03, g: loud * 0.12, pan });                  // squeak on glassy ice
  void side;
}
export function jump(big = 0) {
  if (!ok()) return;
  const t = ctx.currentTime + 0.003;
  burst(t, { f: 2400, q: 0.9, a: 0.004, d: 0.06, g: 0.55 });
  tone(t, 90, 50, 0.06, 0.5);
  burst(t + 0.02, { f: 750, q: 0.9, a: 0.02, d: 0.16, g: 0.24 + big * 0.1 });     // "hup" (a breath, not a voice)
  burst(t + 0.03, { f: 2800, q: 0.5, a: 0.04, d: 0.25, g: 0.25 });               // clothes
}
export function land(impact = 3, surface = 'stone') {
  if (!ok()) return;
  const t = ctx.currentTime + 0.003, k = Math.min(1.8, impact / 4);
  for (const [dt, pan] of [[0, -0.12], [0.028 + Math.random() * 0.02, 0.12]]) {
    if (stepBufs) recorded(t + dt, { gain: 1.0 * k, rate: 0.82 + Math.random() * 0.08, pan });
    tone(t + dt, 120, 42, 0.11, 1.0 * k, { pan });
    burst(t + dt, { f: 1500, q: 1.2, d: 0.035, g: 0.9 * k, pan });
    burst(t + dt, { f: 380, q: 0.8, d: 0.09, g: 0.7 * k, pan });
  }
  if (surface === 'metal') tone(t, 620, 560, 0.5, 0.06 * k, { type: 'triangle' });
  burst(t + 0.05, { f: 3000, q: 0.5, a: 0.03, d: 0.3, g: 0.3 * k });
  burst(t + 0.06, { f: 650, q: 0.9, a: 0.015, d: 0.18, g: 0.2 * k });
}

// ---------- the tower ----------
export function crack() {   // a crumbling slab starts to go: grinding, gritty crackle
  if (!ok()) return;
  const t = ctx.currentTime;
  for (let i = 0; i < 9; i++) burst(t + i * 0.06 + Math.random() * 0.04, { f: 900 + Math.random() * 2500, q: 2, d: 0.02 + Math.random() * 0.03, g: 0.35 + Math.random() * 0.3, pan: (Math.random() - 0.5) * 0.4 });
  burst(t, { f: 220, q: 0.7, a: 0.05, d: 0.6, g: 0.5, buf: brownBuf });
}
export function crumble() { // and drops away
  if (!ok()) return;
  const t = ctx.currentTime;
  burst(t, { f: 160, q: 0.5, type: 'lowpass', a: 0.01, d: 1.4, g: 1.3, buf: brownBuf });
  tone(t, 70, 32, 0.6, 0.6);
  for (let i = 0; i < 14; i++) burst(t + Math.random() * 0.8, { f: 600 + Math.random() * 3000, q: 1.5, d: 0.04, g: 0.25 * Math.random(), pan: (Math.random() - 0.5) * 0.8 });
}
export function blinkOff(dist = 2) {   // a phasing slab switches off: soft electric drop
  if (!ok() || dist > 9) return;
  const t = ctx.currentTime, k = 1 / (1 + dist * 0.4);
  tone(t, 880, 110, 0.28, 0.22 * k, { type: 'sawtooth' });
  burst(t, { f: 4000, q: 1, d: 0.12, g: 0.2 * k });
}
export function boing() {   // bounce pad: a deep rubbery spring
  if (!ok()) return;
  const t = ctx.currentTime;
  tone(t, 140, 420, 0.32, 0.9, { type: 'sine' });
  tone(t, 70, 210, 0.3, 0.6, { type: 'triangle' });
  burst(t, { f: 1200, q: 0.8, d: 0.08, g: 0.5 });
}
export function whoosh(dist) {   // sweeper arm passing close by
  if (!ok() || dist > 5) return;
  const t = ctx.currentTime, k = 1 / (1 + dist * 0.8);
  const f = burst(t, { f: 400, q: 1.2, a: 0.08, d: 0.22, g: 0.5 * k });
  f.frequency.exponentialRampToValueAtTime(1600, t + 0.25);
}
export function thwack() {      // ...and hitting you
  if (!ok()) return;
  const t = ctx.currentTime;
  tone(t, 180, 60, 0.18, 1.2);
  burst(t, { f: 1100, q: 0.9, d: 0.08, g: 1.1 });
  tone(t, 520, 480, 0.6, 0.12, { type: 'triangle' });      // the steel arm rings
  burst(t + 0.04, { f: 700, q: 0.9, a: 0.01, d: 0.2, g: 0.35 });   // breath knocked out
}
export function gustWarn() {    // the wind gathers before it shoves
  if (!ok()) return;
  const t = ctx.currentTime;
  gustG.gain.cancelScheduledValues(t); gustG.gain.setValueAtTime(gustG.gain.value, t);
  gustG.gain.linearRampToValueAtTime(0.25, t + 1);
  gustF.frequency.setValueAtTime(250, t); gustF.frequency.linearRampToValueAtTime(600, t + 1);
}
export function gust(on) {
  if (!ctx || !gustG) return;
  const t = ctx.currentTime;
  gustG.gain.cancelScheduledValues(t); gustG.gain.setValueAtTime(gustG.gain.value, t);
  gustG.gain.linearRampToValueAtTime(on ? 0.9 : 0, t + (on ? 0.15 : 0.8));
  gustF.frequency.linearRampToValueAtTime(on ? 900 : 300, t + 0.6);
}
export function checkpoint(n) {   // a clear bell chord
  if (!ok()) return;
  const t = ctx.currentTime;
  const notes = n === 1 ? [62, 69, 74, 78] : [64, 71, 76, 80];
  notes.forEach((m, i) => bell(t + i * 0.09, m, 0.22, sfxBus));
  burst(t, { f: 5000, q: 0.5, a: 0.2, d: 1.2, g: 0.15 });
}
export function fail() {          // you messed up: the world drops away from under the music
  if (!ctx) return;
  const t = ctx.currentTime;
  M.duck = 1;
  musicLP.frequency.cancelScheduledValues(t); musicLP.frequency.setValueAtTime(musicLP.frequency.value, t);
  musicLP.frequency.exponentialRampToValueAtTime(260, t + 1.2);
  tone(t, 220, 55, 1.6, 0.35, { type: 'sawtooth', dest: sfxBus });
  tone(t, 233, 58, 1.6, 0.25, { type: 'sawtooth', dest: sfxBus });
}
export function impact() {        // hitting the bottom
  if (!ok()) return;
  const t = ctx.currentTime;
  tone(t, 90, 28, 0.9, 1.6);
  burst(t, { f: 300, q: 0.6, type: 'lowpass', d: 0.7, g: 1.4, buf: brownBuf });
  burst(t, { f: 1600, q: 0.9, d: 0.06, g: 1 });
}
export function respawn() {       // back at the bottom: a reversed swell and the music comes back
  if (!ctx) return;
  const t = ctx.currentTime;
  M.duck = 0;
  musicLP.frequency.cancelScheduledValues(t); musicLP.frequency.setValueAtTime(Math.max(200, musicLP.frequency.value), t);
  musicLP.frequency.exponentialRampToValueAtTime(20000, t + 2.5);
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(3000, t + 0.9); f.Q.value = 1.4;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.85); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
  s.connect(f).connect(g).connect(sfxBus); s.start(t); s.stop(t + 1.1);
}
export function win() {
  if (!ctx) return;
  const t = ctx.currentTime;
  M.ended = true;
  [50, 57, 62, 66, 69, 74, 78, 81].forEach((m, i) => { bell(t + i * 0.12, m, 0.2, musicLP); piano(t + i * 0.12, m - 12, 0.12); });
  burst(t, { f: 3000, q: 0.3, a: 1.5, d: 4, g: 0.25 });
}
export function click() { if (ctx) tone(ctx.currentTime, 1400, 1200, 0.04, 0.12); }

// called every frame
export function world({ height, fallSpeed, falling, gustOn }) {
  if (!ctx || !windG || paused) return;
  const now = ctx.currentTime, h = Math.max(0, height);
  windG.gain.setTargetAtTime(0.02 + Math.min(0.2, h * 0.0022), now, 0.5);
  windF.frequency.setTargetAtTime(350 + h * 4 + Math.sin(now * 0.3) * 80, now, 0.6);
  const fs = Math.max(0, fallSpeed - 4);
  fallG.gain.setTargetAtTime(Math.min(1.0, fs * 0.07) * (falling ? 1.3 : 0.7), now, 0.08);
  fallF.frequency.setTargetAtTime(500 + fs * 90, now, 0.1);
  void gustOn;
}
export function setStage(sec, frac) { M.sec = sec; M.frac = frac; }
export function reset() { M.ended = false; }

// ---------- music ----------
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
function piano(t, m, v) {
  const f = hz(m), out = ctx.createGain();
  out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(v, t + 0.006);
  out.gain.exponentialRampToValueAtTime(v * 0.35, t + 0.5); out.gain.exponentialRampToValueAtTime(0.0001, t + 4 + (72 - m) * 0.05);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(9000, f * 9), t); lp.frequency.exponentialRampToValueAtTime(f * 2.2, t + 2.5);
  for (const [h, a] of [[1, 1], [2, 0.42], [3, 0.16], [4, 0.09], [5.02, 0.04]]) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * h * (1 + (h - 1) * 0.0006); o.detune.value = (Math.random() - 0.5) * 4;
    const g = ctx.createGain(); g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(a * 0.02 + 0.0001, t + 3 / h);
    o.connect(g).connect(lp); o.start(t); o.stop(t + 5.5);
  }
  const p = ctx.createStereoPanner(); p.pan.value = (m - 62) / 30;
  lp.connect(out).connect(p).connect(musicLP);
}
function bell(t, m, v, dest) {
  const f = hz(m);
  for (const [h, a, d] of [[1, 1, 2.5], [2.76, 0.35, 1.2], [5.4, 0.15, 0.6], [8.9, 0.06, 0.3]]) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * h;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(dest); o.start(t); o.stop(t + d + 0.05);
  }
}
function pad(t, notes, dur, bright) {
  for (const m of notes) {
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500 + bright * 900; lp.Q.value = 0.3;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.011, t + dur * 0.4); g.gain.linearRampToValueAtTime(0, t + dur + 1.2);
      o.connect(lp).connect(g).connect(musicLP); o.start(t); o.stop(t + dur + 1.3);
    }
  }
}
function pulse(t, m, v) {   // a soft low synth pluck (TO's heartbeat bass line)
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(120, t + 0.25); lp.Q.value = 4;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  o.connect(lp).connect(g).connect(musicLP); o.start(t); o.stop(t + 0.4);
}
function tick(t, v) { burst(t, { f: 8000, q: 1, type: 'highpass', d: 0.03, g: v, dest: musicLP }); }
function heart(t, v) { // THRESHOLD's kick: a muffled heartbeat (lub-dub)
  for (const [dt, k] of [[0, 1], [0.17, 0.65]]) {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(75, t + dt); o.frequency.exponentialRampToValueAtTime(38, t + dt + 0.18);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t + dt); g.gain.linearRampToValueAtTime(v * k, t + dt + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.25);
    o.connect(g).connect(musicLP); o.start(t + dt); o.stop(t + dt + 0.3);
  }
}
function strings(t, m, dur, v) {   // bowed ostinato: detuned saws, slow attack, vibrato
  for (const det of [-9, 0, 9]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
    const vib = ctx.createOscillator(); vib.frequency.value = 5.2; const vg = ctx.createGain(); vg.gain.value = 6; vib.connect(vg).connect(o.detune);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.35); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(lp).connect(g).connect(musicLP); o.start(t); o.stop(t + dur + 0.05); vib.start(t); vib.stop(t + dur + 0.05);
  }
}
// D minor, uneasy: Dm(add9) · B♭maj7 · Gm9 · A7sus→A
const CHORDS = [[50, 57, 62, 65, 69, 64], [46, 53, 58, 62, 65, 69], [43, 50, 55, 58, 62, 65], [45, 52, 57, 61, 64, 67]];
let barT = 0, bar = 0;
function music() {
  barT = ctx.currentTime + 0.4;
  const go = () => {
    while (barT < ctx.currentTime + 1.2) {
      if (M.ended) { barT = ctx.currentTime + 1.2; break; }
      const sec = M.sec, BAR = [4.8, 3.6, 3.0][sec], ch = CHORDS[bar % CHORDS.length];
      const lift = sec + M.frac;   // 0 … 3: how tense it gets
      pad(barT, ch.slice(0, 4).map(m => m + 12), BAR, Math.min(1, lift / 3));
      piano(barT, ch[0] - 12, 0.15);
      // melody: sparse at the bottom, busier the higher you are
      const n = 2 + Math.floor(Math.random() * 2) + sec;
      let tt = barT + 0.4 + Math.random() * 0.3;
      const top = ch.slice(2);
      for (let i = 0; i < n && tt < barT + BAR - 0.25; i++) {
        piano(tt, top[Math.floor(Math.random() * top.length)] + (Math.random() < 0.3 + sec * 0.15 ? 12 : 0), 0.06 + Math.random() * 0.05);
        tt += BAR / (n + 1) * (0.7 + Math.random() * 0.6);
      }
      if (sec >= 1) {   // TO: an eighth-note pulse and a ticking clock
        const e = BAR / 8;
        for (let i = 0; i < 8; i++) {
          pulse(barT + i * e, ch[0] - (i % 4 === 3 ? 5 : 0), (i % 2 ? 0.07 : 0.11) * (0.6 + 0.4 * Math.min(1, lift - 1)));
          tick(barT + i * e, i % 2 ? 0.025 : 0.05);
        }
      }
      if (sec >= 2) {   // THRESHOLD: strings rising, a heartbeat that gets faster near the top
        strings(barT, ch[2] + 12, BAR, 0.009);
        strings(barT, ch[3] + 12 + (M.frac > 0.5 ? 12 : 0), BAR, 0.006);
        const beats = M.frac > 0.6 ? 4 : 2;
        for (let i = 0; i < beats; i++) heart(barT + i * BAR / beats, 0.55);
      }
      barT += BAR; bar++;
    }
  };
  go(); setInterval(go, 250);
}

let peak = 0;
export function debugInfo() {
  if (!ctx) return 'no ctx';
  const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a);
  let r = 0, pk = 0; for (const v of a) { r += v * v; pk = Math.max(pk, Math.abs(v)); } peak = Math.max(peak * 0.9, pk);
  return `${ctx.state} rms=${Math.sqrt(r / a.length).toFixed(3)} peak=${peak.toFixed(2)} sec=${M.sec} steps=${stepBufs ? stepBufs.length : 0}`;
}
