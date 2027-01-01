// UP GO — every sound is synthesised live with Web Audio (no files): ascender clicks, fireball whooshes,
// lava rumble, wind, the hit + fall, and a dark cinematic score that builds with altitude.
let ctx = null, master, sfxBus, musicBus, reverb, comp;
let noiseBuf = null, brownBuf = null;
const S = { music: true, sfx: true, intensity: 0, started: false };
let fireLoop, lavaLoop, windLoop, heatLoop;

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
function makeImpulse(seconds, decay) {
  const len = ctx.sampleRate * seconds, b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return b;
}

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.9;
  comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
  master.connect(comp).connect(ctx.destination);
  reverb = ctx.createConvolver(); reverb.buffer = makeImpulse(3.2, 2.6);
  const rvGain = ctx.createGain(); rvGain.gain.value = 0.32; reverb.connect(rvGain).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = S.sfx ? 1 : 0; sfxBus.connect(master);
  const sfxSend = ctx.createGain(); sfxSend.gain.value = 0.25; sfxBus.connect(sfxSend).connect(reverb);
  musicBus = ctx.createGain(); musicBus.gain.value = S.music ? 0.55 : 0; musicBus.connect(master);
  const musSend = ctx.createGain(); musSend.gain.value = 0.6; musicBus.connect(musSend).connect(reverb);
  noiseBuf = makeNoise(4, false); brownBuf = makeNoise(4, true);

  fireLoop = loop(noiseBuf, 'bandpass', 700, 0.6);
  lavaLoop = loop(brownBuf, 'lowpass', 140, 0.7);
  windLoop = loop(noiseBuf, 'bandpass', 380, 1.2);
  heatLoop = loop(noiseBuf, 'highpass', 3500, 0.5);
  startMusic();
  S.started = true;
}

function loop(buf, type, freq, q) {
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = 0;
  const p = ctx.createStereoPanner();
  src.connect(f).connect(g).connect(p).connect(sfxBus); src.start();
  return { f, g, p };
}
const ramp = (param, v, t = 0.12) => param.setTargetAtTime(v, ctx.currentTime, t);

export function setMusic(on) { S.music = on; if (ctx) ramp(musicBus.gain, on ? 0.55 : 0, 0.3); }
export function setSfx(on) { S.sfx = on; if (ctx) ramp(sfxBus.gain, on ? 1 : 0, 0.05); }
export function setPaused(p) { if (!ctx) return; p ? ctx.suspend() : ctx.resume(); }
export const audioState = S;

// ---- continuous beds -------------------------------------------------------------------------
// fire: 0..1 nearby-fireball roar, firePan -1..1; lava: 0..1 proximity; alt: metres; heat 0..1
export function updateAmbience(fire, firePan, lava, alt, heat) {
  if (!ctx) return;
  ramp(fireLoop.g.gain, Math.min(0.55, fire * 0.55), 0.05);
  ramp(fireLoop.p.pan, Math.max(-1, Math.min(1, firePan)), 0.05);
  ramp(fireLoop.f.frequency, 500 + fire * 900, 0.1);
  ramp(lavaLoop.g.gain, 0.12 + lava * 0.9, 0.3);
  ramp(lavaLoop.f.frequency, 90 + lava * 160, 0.3);
  const w = Math.min(0.32, 0.06 + alt / 900);
  ramp(windLoop.g.gain, w * (0.7 + 0.3 * Math.sin(ctx.currentTime * 0.37) * Math.sin(ctx.currentTime * 0.13)), 0.4);
  ramp(windLoop.f.frequency, 300 + 160 * Math.sin(ctx.currentTime * 0.21), 0.5);
  ramp(heatLoop.g.gain, heat * 0.08, 0.2);
  // random lava bubble pops & fire crackles
  if (Math.random() < 0.015 + lava * 0.12) bubble(lava);
  if (Math.random() < fire * 0.5) crackle(firePan, fire);
}

function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function noiseHit({ type = 'bandpass', freq = 1000, q = 1, peak = 0.5, a = 0.002, d = 0.1, pan = 0, rate = 1, endFreq = null, dest = null, at = 0 }) {
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = rate;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, t + a + d);
  const g = ctx.createGain(); env(g, t, a, peak, d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  s.connect(f).connect(g).connect(p).connect(dest || sfxBus);
  s.start(t, Math.random() * 3); s.stop(t + a + d + 0.05);
  return p;
}
function tone({ type = 'sine', freq = 440, endFreq = null, peak = 0.3, a = 0.003, d = 0.2, pan = 0, dest = null, at = 0 }) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + a + d);
  const g = ctx.createGain(); env(g, t, a, peak, d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  o.connect(g).connect(p).connect(dest || sfxBus); o.start(t); o.stop(t + a + d + 0.05);
}

// ---- one-shots ---------------------------------------------------------------------------------
let stepN = 0;
export function sfxStep() {
  if (!ctx) return;
  stepN++;
  // ascender cam biting the rope: sharp metallic tick + spring ring + rope zip + boot scuff on rock
  noiseHit({ type: 'highpass', freq: 4200, peak: 0.35, d: 0.018 });
  tone({ type: 'triangle', freq: 2650 + Math.random() * 300, endFreq: 2200, peak: 0.07, d: 0.09 });
  tone({ type: 'sine', freq: 5200, peak: 0.03, d: 0.05 });
  noiseHit({ type: 'bandpass', freq: 1900, q: 2.5, peak: 0.12, a: 0.02, d: 0.12, endFreq: 1100, rate: 0.7 });
  noiseHit({ type: 'lowpass', freq: 700, peak: 0.2, a: 0.004, d: 0.07, pan: stepN % 2 ? -0.25 : 0.25, at: 0.07 });
  tone({ type: 'sine', freq: 110, endFreq: 70, peak: 0.12, d: 0.06, at: 0.07 });
  // gravel trickle now and then
  if (Math.random() < 0.3) for (let i = 0; i < 4; i++) noiseHit({ type: 'bandpass', freq: 2500 + Math.random() * 3000, q: 4, peak: 0.04, d: 0.03, pan: (Math.random() - 0.5) * 0.6, at: 0.12 + i * 0.05 + Math.random() * 0.04 });
  // breath every few moves
  if (stepN % 3 === 0) noiseHit({ type: 'bandpass', freq: 650, q: 1.4, peak: 0.05, a: 0.05, d: 0.28, endFreq: 420, rate: 0.6 });
}

export function sfxSwap(dir) {
  if (!ctx) return;
  // unclip, swing across to the other line, clip in: carabiner gate + rope swish + boots scraping
  noiseHit({ type: 'highpass', freq: 3800, peak: 0.25, d: 0.02, pan: -dir * 0.3 });
  tone({ type: 'triangle', freq: 2900, endFreq: 2400, peak: 0.05, d: 0.08 });
  noiseHit({ type: 'bandpass', freq: 800, q: 1, peak: 0.14, a: 0.06, d: 0.14, endFreq: 1600, pan: dir * 0.3, rate: 0.7, at: 0.03 });
  noiseHit({ type: 'lowpass', freq: 900, peak: 0.15, a: 0.01, d: 0.1, pan: dir * 0.4, at: 0.14 });
  noiseHit({ type: 'highpass', freq: 4200, peak: 0.3, d: 0.02, pan: dir * 0.4, at: 0.16 });
  tone({ type: 'triangle', freq: 2650, endFreq: 2200, peak: 0.06, d: 0.09, pan: dir * 0.4, at: 0.16 });
}
export function sfxBump() { if (ctx) noiseHit({ type: 'lowpass', freq: 500, peak: 0.12, d: 0.06 }); }
export function sfxDown() {
  if (!ctx) return;
  // releasing the cam and sliding a metre: rope zipping through the device, then the catch
  noiseHit({ type: 'bandpass', freq: 1400, q: 1.8, peak: 0.22, a: 0.02, d: 0.16, endFreq: 650, rate: 0.9 });
  noiseHit({ type: 'highpass', freq: 3000, peak: 0.08, a: 0.01, d: 0.14 });
  noiseHit({ type: 'highpass', freq: 4200, peak: 0.3, d: 0.02, at: 0.15 });
  tone({ type: 'triangle', freq: 2300, endFreq: 1700, peak: 0.07, d: 0.1, at: 0.15 });
  tone({ type: 'sine', freq: 95, endFreq: 60, peak: 0.12, d: 0.08, at: 0.15 });
}
export function sfxBombWhistle(dur, from, big) {
  if (!ctx) return;
  if (big) { const np = noiseHit({ type: 'lowpass', freq: 160, peak: 0.6, a: dur * 0.9, d: 0.3, endFreq: 600, rate: 0.4 }); np.pan.setValueAtTime(from * 0.8, ctx.currentTime); np.pan.linearRampToValueAtTime(0, ctx.currentTime + dur); }
  // a heavy rock tearing through the air: falling whistle + growing rumble, sweeping across
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(380, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.1);
  const p = ctx.createStereoPanner(); p.pan.setValueAtTime(from * 0.9, t); p.pan.linearRampToValueAtTime(-from * 0.3, t + dur);
  o.connect(g).connect(p).connect(sfxBus); o.start(t); o.stop(t + dur + 0.2);
  const np = noiseHit({ type: 'bandpass', freq: 300, q: 0.9, peak: 0.35, a: dur * 0.9, d: 0.4, endFreq: 900, rate: 0.6 });
  np.pan.setValueAtTime(from * 0.9, t); np.pan.linearRampToValueAtTime(-from * 0.5, t + dur + 0.3);
}
export function sfxBombBoom(pan, vol) {
  if (!ctx) return;
  tone({ type: 'sine', freq: 75, endFreq: 30, peak: 0.85 * vol, a: 0.003, d: 0.9 });
  noiseHit({ type: 'lowpass', freq: 3000, peak: 0.8 * vol, a: 0.003, d: 0.7, endFreq: 150, pan });
  for (let i = 0; i < 10; i++) noiseHit({ type: 'bandpass', freq: 2000 + Math.random() * 3000, q: 3, peak: 0.08 * vol, d: 0.03, pan: pan + (Math.random() - 0.5) * 0.5, at: 0.15 + Math.random() * 0.8 }); // rubble
}
export function sfxAsteroidLaunch() {
  if (!ctx) return;
  // far-off volcanic cannon blast
  tone({ type: 'sine', freq: 40, endFreq: 22, peak: 0.7, a: 0.05, d: 2.5 });
  noiseHit({ type: 'lowpass', freq: 300, peak: 0.6, a: 0.05, d: 2.2, pan: 0.7, rate: 0.4 });
  noiseHit({ type: 'bandpass', freq: 900, q: 0.6, peak: 0.15, a: 0.3, d: 1.5, endFreq: 2200, pan: 0.7 });
}
export function sfxAsteroidImpact(pan) {
  if (!ctx) return;
  tone({ type: 'sine', freq: 55, endFreq: 18, peak: 1.0, a: 0.002, d: 2.2 });
  tone({ type: 'triangle', freq: 110, endFreq: 35, peak: 0.5, a: 0.002, d: 0.8 });
  noiseHit({ type: 'lowpass', freq: 5000, peak: 1.0, a: 0.002, d: 1.4, endFreq: 90, pan });
  noiseHit({ type: 'lowpass', freq: 220, peak: 0.8, a: 0.2, d: 3.5, rate: 0.4 });             // the whole cliff rumbling
  for (let i = 0; i < 40; i++) noiseHit({ type: 'bandpass', freq: 1200 + Math.random() * 4000, q: 3, peak: 0.1, d: 0.03 + Math.random() * 0.04, pan: (Math.random() - 0.5) * 1.6, at: 0.1 + Math.random() * 2.5 }); // falling rubble
}
export function sfxBats(dir, dur, vol) {
  if (!ctx) return;
  // a cloud of squeaks + leathery wingbeats sweeping past
  const n = Math.round(30 * dur);
  for (let i = 0; i < n; i++) {
    const at = Math.random() * dur, pan = Math.max(-1, Math.min(1, -dir + (at / dur) * 2 * dir));
    const f = 3500 + Math.random() * 3500;
    tone({ type: 'sine', freq: f, endFreq: f * (0.7 + Math.random() * 0.2), peak: 0.035 * vol, a: 0.004, d: 0.03 + Math.random() * 0.03, pan, at });
    if (i % 2) noiseHit({ type: 'bandpass', freq: 900, q: 1.2, peak: 0.05 * vol, a: 0.01, d: 0.04, pan, at: at + 0.02 });
  }
}
export function sfxKnock(dir) {
  if (!ctx) return;
  tone({ type: 'sine', freq: 120, endFreq: 50, peak: 0.6, d: 0.3 });
  noiseHit({ type: 'lowpass', freq: 1500, peak: 0.5, d: 0.2, pan: dir * 0.3 });
  sfxBats(dir, 0.8, 1.2);
  noiseHit({ type: 'highpass', freq: 5000, peak: 0.4, d: 0.03, at: 0.12 });
}
export function sfxWhoosh(dir, dur, vol, size) {
  // fireball flying past: roaring band of noise that sweeps across the stereo field with a doppler drop
  if (!ctx) return;
  const t = ctx.currentTime, pk = Math.min(0.9, vol);
  const p = noiseHit({ type: 'bandpass', freq: 380 / size, q: 0.9, peak: pk, a: dur * 0.5, d: dur * 0.6, endFreq: 1500, rate: 0.8 });
  p.pan.setValueAtTime(-dir * 0.9, t); p.pan.linearRampToValueAtTime(dir * 0.9, t + dur * 1.1);
  const s = ctx.createBufferSource(); s.buffer = brownBuf;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(520, t + dur * 0.5); f.frequency.linearRampToValueAtTime(160, t + dur * 1.1);
  const g = ctx.createGain(); env(g, t, dur * 0.5, pk * 1.4, dur * 0.7);
  const pp = ctx.createStereoPanner(); pp.pan.setValueAtTime(-dir * 0.7, t); pp.pan.linearRampToValueAtTime(dir * 0.7, t + dur);
  s.connect(f).connect(g).connect(pp).connect(sfxBus); s.start(t, Math.random() * 3); s.stop(t + dur * 1.4);
}
function crackle(pan, amt) {
  noiseHit({ type: 'highpass', freq: 2500 + Math.random() * 4000, peak: 0.04 + amt * 0.12, d: 0.008 + Math.random() * 0.02, pan: pan + (Math.random() - 0.5) * 0.4 });
}
function bubble(lava) {
  const f = 60 + Math.random() * 90;
  tone({ type: 'sine', freq: f, endFreq: f * 2.4, peak: 0.05 + lava * 0.3, a: 0.01, d: 0.09 + Math.random() * 0.1, pan: (Math.random() - 0.5) * 1.4 });
  if (lava > 0.3) noiseHit({ type: 'lowpass', freq: 400, peak: lava * 0.2, a: 0.01, d: 0.25, pan: (Math.random() - 0.5) });
}
export function sfxMilestone(big) {
  if (!ctx) return;
  // carabiner chime: inharmonic metal partials
  const base = big ? 880 : 1320;
  [1, 2.76, 5.4, 8.93].forEach((m, i) => tone({ type: 'sine', freq: base * m, peak: 0.08 / (i + 1), a: 0.002, d: big ? 2.2 : 1.1 }));
  if (big) [0, 0.12, 0.24].forEach((at, i) => tone({ type: 'triangle', freq: [293.66, 349.23, 440][i] * 2, peak: 0.07, a: 0.01, d: 1.4, at }));
}
export function sfxHit(dir) {
  if (!ctx) return;
  // fireball impact: concussive thump, flame burst, rope snapping
  tone({ type: 'sine', freq: 90, endFreq: 32, peak: 0.95, a: 0.003, d: 0.7 });
  noiseHit({ type: 'lowpass', freq: 2400, peak: 0.9, a: 0.004, d: 0.6, endFreq: 200, pan: dir * 0.3 });
  noiseHit({ type: 'bandpass', freq: 900, q: 0.7, peak: 0.6, a: 0.05, d: 1.4, endFreq: 300, rate: 0.6 });
  for (let i = 0; i < 18; i++) crackle((Math.random() - 0.5), 1);
  noiseHit({ type: 'highpass', freq: 5000, peak: 0.4, d: 0.03, at: 0.18 });
  tone({ type: 'sawtooth', freq: 1800, endFreq: 300, peak: 0.08, d: 0.25, at: 0.18 });
}
export function sfxFall(dur) {
  if (!ctx) return;
  noiseHit({ type: 'bandpass', freq: 300, q: 0.8, peak: 0.45, a: dur * 0.8, d: 0.3, endFreq: 1400, rate: 0.7 });
}
export function sfxSplash() {
  if (!ctx) return;
  tone({ type: 'sine', freq: 70, endFreq: 28, peak: 0.9, a: 0.005, d: 1.2 });
  noiseHit({ type: 'lowpass', freq: 900, peak: 0.8, a: 0.01, d: 1.0, endFreq: 120 });
  noiseHit({ type: 'highpass', freq: 3000, peak: 0.35, a: 0.05, d: 2.5, rate: 0.9 }); // sizzle
  for (let i = 0; i < 10; i++) bubbleAt(i * 0.12 + Math.random() * 0.1);
}
function bubbleAt(at) { const f = 50 + Math.random() * 70; tone({ type: 'sine', freq: f, endFreq: f * 2.8, peak: 0.25, a: 0.01, d: 0.15, at, pan: (Math.random() - 0.5) * 1.5 }); }
export function sfxLavaBurn() {
  if (!ctx) return;
  noiseHit({ type: 'highpass', freq: 2500, peak: 0.6, a: 0.02, d: 1.8 });
  tone({ type: 'sine', freq: 80, endFreq: 30, peak: 0.8, d: 0.9 });
}
export function sfxEruption(pan) {
  if (!ctx) return;
  tone({ type: 'sine', freq: 48, endFreq: 26, peak: 0.35, a: 0.08, d: 2.4 });
  noiseHit({ type: 'lowpass', freq: 220, peak: 0.35, a: 0.1, d: 2.8, pan, rate: 0.5 });
}
export function sfxTick() { if (ctx) { tone({ type: 'triangle', freq: 1250, endFreq: 1100, peak: 0.05, d: 0.04 }); noiseHit({ type: 'highpass', freq: 5000, peak: 0.05, d: 0.01 }); } }
export function sfxUi() { if (ctx) tone({ type: 'triangle', freq: 660, endFreq: 990, peak: 0.08, d: 0.12 }); }

// ---- music -------------------------------------------------------------------------------------
// D minor, 92 bpm. Layers enter as intensity (0..4) rises: drone → taiko → low-string ostinato → choir → brass.
const BPM = 92, SPB = 60 / BPM, S16 = SPB / 4;
let nextT = 0, step16 = 0, musTimer = null;
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const CHORDS = [[50, 53, 57], [46, 50, 53], [41, 45, 48, 53], [48, 52, 55]]; // Dm  Bb  F  C (2 bars each)
const OST = [38, 38, 50, 38, 41, 38, 45, 43];
let droneNodes = null;

function startMusic() {
  // drone: detuned saws through a slowly breathing low-pass
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 3;
  const g = ctx.createGain(); g.gain.value = 0.16;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 120; lfo.connect(lg).connect(f.frequency); lfo.start();
  [[26, -6], [26, 7], [33, 3], [38, -3]].forEach(([m, det]) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det; o.connect(f); o.start(); });
  f.connect(g).connect(musicBus);
  droneNodes = { f, g };
  nextT = ctx.currentTime + 0.1;
  musTimer = setInterval(schedule, 25);
}
export function setIntensity(v) { S.intensity = v; }

function schedule() {
  if (!ctx || ctx.state !== 'running') return;
  while (nextT < ctx.currentTime + 0.15) { playStep(step16, nextT); nextT += S16; step16++; }
}
function mNote(type, freq, t, peak, a, d, filt, q = 1, endFilt) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(filt, t); f.Q.value = q;
  if (endFilt) f.frequency.exponentialRampToValueAtTime(endFilt, t + a + d);
  const g = ctx.createGain(); env(g, t, a, peak, d);
  o.connect(f).connect(g).connect(musicBus); o.start(t); o.stop(t + a + d + 0.05);
  return o;
}
function taiko(t, peak, pitch = 1) {
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(140 * pitch, t); o.frequency.exponentialRampToValueAtTime(48 * pitch, t + 0.25);
  const g = ctx.createGain(); env(g, t, 0.002, peak, 0.55);
  o.connect(g).connect(musicBus); o.start(t); o.stop(t + 0.7);
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 * pitch; f.Q.value = 0.8;
  const g2 = ctx.createGain(); env(g2, t, 0.001, peak * 0.4, 0.08);
  s.connect(f).connect(g2).connect(musicBus); s.start(t, Math.random() * 3); s.stop(t + 0.15);
}
function playStep(n, t) {
  const I = S.intensity, s = n % 16, bar = Math.floor(n / 16), chord = CHORDS[Math.floor(bar / 2) % 4];
  if (droneNodes) droneNodes.g.gain.setTargetAtTime(0.12 + Math.min(I, 3) * 0.02, t, 1);
  // taiko: heartbeat on 1 and the "and" of 2, fills at higher intensity
  if (I >= 0.6) {
    if (s === 0) taiko(t, 0.7);
    if (s === 6) taiko(t, 0.45, 1.1);
    if (s === 8 && I >= 1.5) taiko(t, 0.55, 0.9);
    if (I >= 2.5 && (s === 12 || s === 14 || s === 15)) taiko(t, 0.3, 1.4);
    if (I >= 3.2 && s % 2 === 1) taiko(t, 0.12, 2.2);
  }
  // low strings ostinato in 8ths
  if (I >= 1.2 && s % 2 === 0) {
    const m = OST[(s / 2) % 8] + (chord[0] === 46 ? -4 : chord[0] === 41 ? -9 + 12 : chord[0] === 48 ? -2 : 0);
    mNote('sawtooth', hz(m), t, 0.09, 0.01, S16 * 1.6, 1400 + I * 300, 2, 300);
    mNote('sawtooth', hz(m) * 1.005, t, 0.05, 0.01, S16 * 1.6, 900, 1, 200);
  }
  // choir pad: formant-filtered saws, a chord every 2 bars
  if (I >= 2 && s === 0 && bar % 2 === 0) {
    chord.forEach(m => {
      [[700, 0.06], [1150, 0.035]].forEach(([fm, pk]) => {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m + 12); o.detune.value = (Math.random() - 0.5) * 14;
        const vib = ctx.createOscillator(); vib.frequency.value = 5; const vg = ctx.createGain(); vg.gain.value = 4; vib.connect(vg).connect(o.detune);
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fm; f.Q.value = 5;
        const g = ctx.createGain(); const d = SPB * 8;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + 1.2); g.gain.setValueAtTime(pk, t + d - 1); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.4);
        o.connect(f).connect(g).connect(musicBus); o.start(t); o.stop(t + d + 0.5); vib.start(t); vib.stop(t + d + 0.5);
      });
    });
  }
  // brass stabs
  if (I >= 3 && (s === 0 || s === 3) && bar % 2 === 1) {
    chord.forEach(m => mNote('sawtooth', hz(m), t, 0.07, 0.03, 0.35, 600, 4, 2200));
  }
  // high tension string at the very top intensity
  if (I >= 3.6 && s === 0) mNote('triangle', hz(chord[2] + 24), t, 0.05, 0.4, SPB * 4, 4000);
}
