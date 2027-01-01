// Crystalize — all sound is synthesised live with Web Audio (no files).
// Music: a generative score in each city's own key/mode/tempo that gains a layer for every crystal you hold
// (pad → bass → arpeggio → drums → melody → shimmer). SFX: hover hum, jumps, landings, pads, pickups, car
// engines with panning, horns, impacts, the portal. Ambience per city: traffic, birds, gulls & waves, rain &
// thunder, wind, crickets, sirens.
let ctx = null, master, sfxBus, musicBus, ambBus, reverb, comp, delay, delayFb, delayBus;
let noiseBuf, brownBuf;
const S = { music: 0.8, sfx: 0.9, started: false, layers: 0, layerT: [0, 0, 0, 0, 0, 0], title: true };
let stage = null;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

function makeNoise(sec, brown) {
  const b = ctx.createBuffer(2, ctx.sampleRate * sec, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; } }
  return b;
}
function makeImpulse(sec, decay) {
  const len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
  return b;
}
const ramp = (p, v, t = 0.1) => p.setTargetAtTime(v, ctx.currentTime, t);

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 1;
  comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3.5; comp.attack.value = 0.005; comp.release.value = 0.25;
  const makeup = ctx.createGain(); makeup.gain.value = 1.6;
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -2; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
  master.connect(comp).connect(makeup).connect(lim).connect(ctx.destination);
  reverb = ctx.createConvolver(); reverb.buffer = makeImpulse(3.4, 2.4);
  const rv = ctx.createGain(); rv.gain.value = 0.35; reverb.connect(rv).connect(master);
  delay = ctx.createDelay(1.5); delayFb = ctx.createGain(); delayFb.gain.value = 0.38; const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 3200;
  delayBus = ctx.createGain(); delayBus.gain.value = 0.32; delay.delayTime.value = 0.45;
  delayBus.connect(delay); delay.connect(dlp).connect(delayFb).connect(delay); dlp.connect(master); dlp.connect(reverb);
  sfxBus = ctx.createGain(); sfxBus.gain.value = S.sfx; sfxBus.connect(master);
  const sfxSend = ctx.createGain(); sfxSend.gain.value = 0.18; sfxBus.connect(sfxSend).connect(reverb);
  ambBus = ctx.createGain(); ambBus.gain.value = S.sfx; ambBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = S.music * 0.5; musicBus.connect(master);
  const musSend = ctx.createGain(); musSend.gain.value = 0.55; musicBus.connect(musSend).connect(reverb);
  noiseBuf = makeNoise(4, false); brownBuf = makeNoise(4, true);
  buildBeds(); buildVoices(); buildMusic();
  S.started = true;
  if (stage) applyStage();
}
export function setVolumes(music, sfx) {
  S.music = music; S.sfx = sfx;
  if (!ctx) return; ramp(musicBus.gain, music * 0.5, 0.2); ramp(sfxBus.gain, sfx, 0.05); ramp(ambBus.gain, sfx, 0.2);
}
export function setPaused(p) { if (!ctx) return; p ? ctx.suspend() : ctx.resume(); }
export const audioState = S;

// ---- helpers ------------------------------------------------------------------------------------------
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function noiseHit({ type = 'bandpass', freq = 1000, q = 1, peak = 0.5, a = 0.002, d = 0.1, pan = 0, rate = 1, endFreq = null, dest = null, at = 0, brown = false }) {
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(); s.buffer = brown ? brownBuf : noiseBuf; s.playbackRate.value = rate;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, t + a + d);
  const g = ctx.createGain(); env(g, t, a, peak, d);
  const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
  s.connect(f).connect(g).connect(p).connect(dest || sfxBus); s.start(t, Math.random() * 3); s.stop(t + a + d + 0.1);
}
function tone({ type = 'sine', freq = 440, endFreq = null, peak = 0.3, a = 0.003, d = 0.2, pan = 0, dest = null, at = 0, detune = 0 }) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + a + d);
  const g = ctx.createGain(); env(g, t, a, peak, d);
  const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
  o.connect(g).connect(p).connect(dest || sfxBus); o.start(t); o.stop(t + a + d + 0.1);
  return o;
}
function bell(freq, peak, at = 0, d = 1.6, dest = null, pan = 0) {
  // two-operator FM-ish bell from detuned partials
  for (const [mul, amp, dd] of [[1, 1, 1], [2.756, 0.4, 0.5], [5.404, 0.18, 0.3], [2, 0.25, 0.7]]) tone({ freq: freq * mul, peak: peak * amp, a: 0.002, d: d * dd, at, dest, pan });
}
function loopSrc(buf, type, freq, q, dest) {
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = 0; const p = ctx.createStereoPanner();
  src.connect(f).connect(g).connect(p).connect(dest); src.start();
  return { src, f, g, p };
}

// ---- continuous beds & voices ---------------------------------------------------------------------------
let beds = {}, hover, engines = [], chime;
function buildBeds() {
  beds.traffic = loopSrc(brownBuf, 'lowpass', 260, 0.5, ambBus);
  beds.city = loopSrc(noiseBuf, 'bandpass', 600, 0.4, ambBus);   // far city hiss
  beds.rain = loopSrc(noiseBuf, 'highpass', 1400, 0.4, ambBus);
  beds.rain2 = loopSrc(noiseBuf, 'bandpass', 4200, 0.8, ambBus);
  beds.wind = loopSrc(noiseBuf, 'bandpass', 420, 1.4, ambBus);
  beds.waves = loopSrc(brownBuf, 'lowpass', 600, 0.6, ambBus);
  beds.portal = loopSrc(noiseBuf, 'bandpass', 900, 6, sfxBus);
  beds.water = loopSrc(noiseBuf, 'bandpass', 1900, 0.6, sfxBus);   // open hydrants, wading
}
function buildVoices() {
  // hover hum: two sines + air
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), o3 = ctx.createOscillator(); o1.frequency.value = 98; o2.frequency.value = 196.6; o3.type = 'triangle'; o3.frequency.value = 294;
  const hg = ctx.createGain(); hg.gain.value = 0; const hf = ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 900;
  const trem = ctx.createOscillator(); trem.frequency.value = 5.5; const tg = ctx.createGain(); tg.gain.value = 0.25; const tremG = ctx.createGain(); tremG.gain.value = 0.75;
  trem.connect(tg).connect(tremG.gain);
  const g3 = ctx.createGain(); g3.gain.value = 0.25;
  o1.connect(hf); o2.connect(hf); o3.connect(g3).connect(hf); hf.connect(tremG).connect(hg).connect(sfxBus);
  [o1, o2, o3, trem].forEach(o => o.start());
  const air = loopSrc(noiseBuf, 'bandpass', 700, 0.8, sfxBus);
  hover = { o1, o2, o3, hg, hf, air };
  // engines: 4 voices that follow the nearest moving cars
  for (let i = 0; i < 4; i++) {
    const a = ctx.createOscillator(), b = ctx.createOscillator(); a.type = 'sawtooth'; b.type = 'square';
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; f.Q.value = 2;
    const g = ctx.createGain(); g.gain.value = 0; const bg = ctx.createGain(); bg.gain.value = 0.5;
    const p = ctx.createStereoPanner();
    a.connect(f); b.connect(bg).connect(f); f.connect(g).connect(p).connect(ambBus); a.start(); b.start();
    const tyre = loopSrc(noiseBuf, 'bandpass', 700, 0.9, ambBus);
    engines.push({ a, b, f, g, p, tyre, car: null });
  }
  // crystal resonance: nearest crystal sings its note
  const c1 = ctx.createOscillator(), c2 = ctx.createOscillator(); c2.type = 'triangle';
  const cg = ctx.createGain(); cg.gain.value = 0; const cp = ctx.createStereoPanner(); const cg2 = ctx.createGain(); cg2.gain.value = 0.3;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 3.1; const lg = ctx.createGain(); lg.gain.value = 0.35; const am = ctx.createGain(); am.gain.value = 0.65; lfo.connect(lg).connect(am.gain);
  c1.connect(am); c2.connect(cg2).connect(am); am.connect(cg).connect(cp).connect(sfxBus);
  const cs = ctx.createGain(); cs.gain.value = 0.5; cp.connect(cs).connect(delayBus);
  [c1, c2, lfo].forEach(o => o.start());
  chime = { c1, c2, cg, cp };
}

// ---- stage setup ---------------------------------------------------------------------------------------
const MODES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11], phrygian: [0, 1, 3, 5, 7, 8, 10] };
export function startStage(st, title = false) { stage = st; S.title = title; if (ctx) applyStage(); }
function applyStage() {
  const a = stage.amb;
  ramp(beds.traffic.g.gain, 0.16 * (a.traffic || 0), 1);
  ramp(beds.city.g.gain, 0.025 * (a.traffic || 0), 1);
  ramp(beds.rain.g.gain, a.rain ? 0.12 : 0, 1); ramp(beds.rain2.g.gain, a.rain ? 0.05 : 0, 1);
  ramp(beds.wind.g.gain, 0.1 * (a.wind || 0), 1);
  ramp(beds.waves.g.gain, 0, 0.5);
  M.mode = MODES[stage.music.mode]; M.root = stage.music.root; M.bpm = stage.music.bpm; M.prog = stage.music.prog;
  M.step = 0; M.next = ctx.currentTime + 0.2; M.motif = null;
  delay.delayTime.setTargetAtTime(60 / M.bpm * 0.75, ctx.currentTime, 0.1);
  // crystal notes (scale degrees)
}
export function scaleNote(deg, oct = 0) { const m = M.mode || MODES.major; const o = Math.floor(deg / 7); return (M.root || 60) + m[((deg % 7) + 7) % 7] + 12 * (o + oct); }

// ---- per-frame update ----------------------------------------------------------------------------------
// info: { speed, air, hover (0..1), cars: [{dist, pan, v}], crystal: {dist, pan, kind} | null, coast (0..1 near water), portal (0..1), t }
let tAmb = 0;
export function update(dt, info) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  // hover hum
  const sp = clamp(info.speed / 14, 0, 1.4);
  ramp(hover.hg.gain, 0, 0.08);   // you're a person now: no hum, just air rushing past when you fall or fly
  ramp(hover.o1.frequency, 92 + sp * 40 + (info.air ? 18 : 0), 0.1); ramp(hover.o2.frequency, 184.7 + sp * 80 + (info.air ? 36 : 0), 0.1); ramp(hover.o3.frequency, 276 + sp * 120, 0.1);
  ramp(hover.hf.frequency, 600 + sp * 1600, 0.1);
  const fall = clamp((info.fall || 0) / 20, 0, 1);
  ramp(hover.air.g.gain, info.title ? 0 : (info.air ? 0.015 + fall * 0.09 : 0) + sp * 0.006, 0.12); ramp(hover.air.f.frequency, 500 + sp * 600 + fall * 1400, 0.1);
  ramp(beds.water.g.gain, (info.water || 0) * 0.16, 0.15); ramp(beds.water.f.frequency, 1500 + (info.water || 0) * 900, 0.2);
  // engines
  engines.forEach((e, i) => {
    const c = info.cars && info.cars[i];
    if (!c) { ramp(e.g.gain, 0, 0.2); ramp(e.tyre.g.gain, 0, 0.2); return; }
    const near = clamp(1 - c.dist / 55, 0, 1), vol = near * near;
    const rpm = 28 + c.v * 4.2 + (c.bus ? -8 : 0);
    ramp(e.a.frequency, rpm, 0.15); ramp(e.b.frequency, rpm * 0.5, 0.15);
    ramp(e.f.frequency, 180 + c.v * 30 + near * 300, 0.15);
    ramp(e.g.gain, vol * (0.05 + c.v * 0.006) * (c.bus ? 1.6 : 1), 0.1);
    ramp(e.p.pan, clamp(c.pan, -0.95, 0.95), 0.08);
    ramp(e.tyre.g.gain, vol * c.v * 0.012 * (stage && stage.wet ? 2.2 : 1), 0.1); ramp(e.tyre.f.frequency, stage && stage.wet ? 2400 : 700 + c.v * 40, 0.2); ramp(e.tyre.p.pan, clamp(c.pan, -0.95, 0.95), 0.08);
  });
  // crystal song
  if (info.crystal) {
    const k = info.crystal.kind, f = mtof(scaleNote([0, 2, 4, 6, 8][k], 1));
    ramp(chime.c1.frequency, f, 0.05); ramp(chime.c2.frequency, f * 2.003, 0.05);
    const near = clamp(1 - info.crystal.dist / 80, 0, 1);
    ramp(chime.cg.gain, near * near * 0.12, 0.2); ramp(chime.cp.pan, clamp(info.crystal.pan, -0.9, 0.9), 0.1);
  } else ramp(chime.cg.gain, 0, 0.3);
  // portal hum
  ramp(beds.portal.g.gain, (info.portal || 0) * 0.12, 0.3); ramp(beds.portal.f.frequency, 600 + (info.portal || 0) * 500 + Math.sin(t * 0.8) * 150, 0.2);
  // waves when near the harbor
  if (stage && stage.amb.waves) { const c = info.coast || 0; ramp(beds.waves.g.gain, (0.04 + c * 0.2) * (0.6 + 0.4 * Math.sin(t * 0.45) * Math.sin(t * 0.17 + 1)), 0.3); }
  if (stage && stage.amb.wind) ramp(beds.wind.f.frequency, 320 + 180 * Math.sin(t * 0.21) + 80 * Math.sin(t * 0.07), 0.4);
  // random ambient events
  tAmb -= dt;
  if (tAmb <= 0 && stage && !info.title) {
    tAmb = 0.25;
    const a = stage.amb;
    if (a.birds && Math.random() < 0.18) bird();
    if (a.gulls && Math.random() < 0.06) gull();
    if (a.crickets && Math.random() < 0.3) cricket();
    if (a.sirens && Math.random() < 0.004) siren();
    if ((a.traffic || 0) > 0.4 && Math.random() < 0.012) farHorn();
    if (a.rain && Math.random() < 0.5) noiseHit({ type: 'bandpass', freq: 2500 + Math.random() * 4000, q: 6, peak: 0.02 + Math.random() * 0.03, d: 0.03, pan: Math.random() * 2 - 1, dest: ambBus });
  }
  for (let i = 0; i < 6; i++) S.layerT[i] += ((i <= S.layers ? 1 : 0) - S.layerT[i]) * Math.min(1, dt * 0.8);
}

function bird() {
  const pan = Math.random() * 1.6 - 0.8, base = 2600 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 5);
  for (let i = 0; i < n; i++) tone({ freq: base * (1 + Math.random() * 0.3), endFreq: base * (0.7 + Math.random() * 0.8), peak: 0.018, a: 0.005, d: 0.05 + Math.random() * 0.06, at: i * (0.08 + Math.random() * 0.05), pan, dest: ambBus });
}
function gull() {
  const pan = Math.random() * 1.6 - 0.8, n = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) {
    const t = ctx.currentTime + i * 0.32, o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(1300, t); o.frequency.exponentialRampToValueAtTime(700, t + 0.25);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = 4;
    const g = ctx.createGain(); env(g, t, 0.02, 0.03, 0.25); const p = ctx.createStereoPanner(); p.pan.value = pan;
    o.connect(f).connect(g).connect(p).connect(ambBus); o.start(t); o.stop(t + 0.35);
  }
}
function cricket() { const pan = Math.random() * 2 - 1, f = 4200 + Math.random() * 600; for (let i = 0; i < 3; i++) tone({ freq: f, peak: 0.01, a: 0.004, d: 0.025, at: i * 0.045, pan, dest: ambBus }); }
function farHorn() { const pan = Math.random() * 2 - 1, f = 330 + Math.random() * 120; for (const m of [1, 1.26]) tone({ type: 'sawtooth', freq: f * m, peak: 0.012, a: 0.02, d: 0.35 + Math.random() * 0.3, pan, dest: ambBus }); }
function siren() {
  const t = ctx.currentTime, o = ctx.createOscillator(); o.type = 'triangle';
  for (let k = 0; k < 8; k++) { o.frequency.setValueAtTime(650, t + k * 1.1); o.frequency.linearRampToValueAtTime(1350, t + k * 1.1 + 0.55); o.frequency.linearRampToValueAtTime(650, t + k * 1.1 + 1.1); }
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.025, t + 2.5); g.gain.linearRampToValueAtTime(0.025, t + 6); g.gain.linearRampToValueAtTime(0, t + 8.8);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800; const p = ctx.createStereoPanner(); p.pan.setValueAtTime(-0.8, t); p.pan.linearRampToValueAtTime(0.8, t + 8.8);
  o.connect(f).connect(g).connect(p).connect(ambBus); o.start(t); o.stop(t + 9);
}

// ---- one-shots ----------------------------------------------------------------------------------------
export function sfxJump(second) {
  if (!ctx) return;
  const b = second ? 1.5 : 1;
  noiseHit({ type: 'bandpass', freq: 600 * b, q: 1.2, peak: 0.18, a: 0.01, d: 0.22, endFreq: 2400 * b, rate: 0.8 });
  tone({ type: 'sine', freq: 330 * b, endFreq: 660 * b, peak: 0.12, a: 0.005, d: 0.18 });
  tone({ type: 'triangle', freq: 990 * b, peak: 0.04, a: 0.002, d: 0.25, at: 0.03, dest: delayBus });
  if (second) bell(mtof(scaleNote(4, 2)), 0.05, 0.02, 0.8);
}
export function sfxLand(v) {
  if (!ctx) return;
  const k = clamp(v / 18, 0.15, 1);
  noiseHit({ type: 'lowpass', freq: 400 + k * 500, peak: 0.3 * k, a: 0.003, d: 0.12 + k * 0.1, brown: true, rate: 1 });
  tone({ type: 'sine', freq: 120, endFreq: 55, peak: 0.25 * k, a: 0.003, d: 0.14 });
  // glass clink of the prism
  tone({ type: 'sine', freq: 2400 + Math.random() * 300, peak: 0.05 * k, a: 0.001, d: 0.25 });
  tone({ type: 'sine', freq: 3710, peak: 0.025 * k, a: 0.001, d: 0.18 });
}
let stepN = 0;
export function sfxStep(run, surf) {
  if (!ctx) return;
  stepN++; const pan = stepN % 2 ? -0.12 : 0.12, k = 0.7 + run * 0.5;
  if (surf === 'snow') { noiseHit({ type: 'bandpass', freq: 1400, q: 0.8, peak: 0.1 * k, a: 0.01, d: 0.12, endFreq: 700, pan }); return; }
  // crystal sole on pavement: soft thud + a tiny glassy tick
  noiseHit({ type: 'lowpass', freq: 650, peak: 0.12 * k, a: 0.002, d: 0.06, pan, brown: true });
  tone({ type: 'sine', freq: 140, endFreq: 80, peak: 0.07 * k, a: 0.002, d: 0.05, pan });
  tone({ type: 'sine', freq: 2900 + Math.random() * 500, peak: 0.012 * k, a: 0.001, d: 0.07, pan });
  if (surf === 'wet') noiseHit({ type: 'highpass', freq: 2500, peak: 0.07 * k, a: 0.003, d: 0.09, pan });
}
export function sfxPad() {
  if (!ctx) return;
  noiseHit({ type: 'bandpass', freq: 300, q: 0.8, peak: 0.4, a: 0.01, d: 0.6, endFreq: 3500, rate: 0.7 });
  tone({ type: 'sawtooth', freq: 110, endFreq: 880, peak: 0.08, a: 0.01, d: 0.45 });
  tone({ type: 'sine', freq: 60, endFreq: 30, peak: 0.35, a: 0.002, d: 0.25 });
  for (let i = 0; i < 4; i++) bell(mtof(scaleNote(i * 2, 1)), 0.035, i * 0.06, 0.6);
}
export function sfxPickup(kind, count) {
  if (!ctx) return;
  // rising arpeggio in the stage key, longer when you have more
  const n = 4 + count;
  for (let i = 0; i < n; i++) bell(mtof(scaleNote([0, 2, 4, 7, 9, 11, 14][i % 7] + kind, 1)), 0.08, i * 0.07, 1.4, null, (i / n - 0.5) * 0.8);
  noiseHit({ type: 'highpass', freq: 5000, peak: 0.12, a: 0.01, d: 0.9, rate: 1.2 });
  tone({ type: 'sine', freq: mtof(scaleNote(0, -1)), peak: 0.2, a: 0.01, d: 1.2 });
  for (let i = 0; i < 10; i++) tone({ freq: 3000 + Math.random() * 5000, peak: 0.015, a: 0.001, d: 0.12, at: 0.2 + Math.random() * 0.8, pan: Math.random() * 2 - 1, dest: delayBus });
}
export function sfxHit(pan) {
  if (!ctx) return;
  noiseHit({ type: 'lowpass', freq: 1200, peak: 0.6, a: 0.002, d: 0.3, brown: true, pan });
  tone({ type: 'sine', freq: 90, endFreq: 40, peak: 0.5, a: 0.002, d: 0.3 });
  for (let i = 0; i < 6; i++) tone({ type: 'sine', freq: 1800 + Math.random() * 3000, peak: 0.04, a: 0.001, d: 0.3 + Math.random() * 0.3, at: Math.random() * 0.05, pan: pan + (Math.random() - 0.5) * 0.4 });
  horn(pan, 1);
}
export function horn(pan = 0, near = 1, long = false) {
  if (!ctx) return;
  const d = long ? 0.9 : 0.35;
  for (const f of [349, 440]) tone({ type: 'sawtooth', freq: f, peak: 0.05 * near, a: 0.01, d, pan });
}
export function sfxSplash() {
  if (!ctx) return;
  noiseHit({ type: 'lowpass', freq: 2500, peak: 0.5, a: 0.005, d: 0.6, endFreq: 400 });
  for (let i = 0; i < 12; i++) tone({ freq: 600 + Math.random() * 1500, endFreq: 1500 + Math.random() * 2000, peak: 0.03, a: 0.002, d: 0.05, at: 0.1 + Math.random() * 0.5 });
}
export function sfxThunder(dist = 1) {
  if (!ctx) return;
  noiseHit({ type: 'lowpass', freq: 900, peak: 0.5 * dist, a: 0.02, d: 0.5, brown: true, dest: ambBus });
  noiseHit({ type: 'lowpass', freq: 200, peak: 0.7 * dist, a: 0.3, d: 4.5, brown: true, at: 0.2 + Math.random() * 0.6, rate: 0.6, dest: ambBus });
}
export function sfxPortalBuild() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(55, t); o.frequency.exponentialRampToValueAtTime(220, t + 5);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(3000, t + 5);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14, t + 4.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 6);
  o.connect(f).connect(g).connect(sfxBus); o.start(t); o.stop(t + 6.1);
  for (let k = 0; k < 5; k++) bell(mtof(scaleNote([0, 2, 4, 6, 8][k], 1)), 0.1, 0.6 + k * 0.7, 2.2);
  noiseHit({ type: 'bandpass', freq: 400, q: 0.7, peak: 0.25, a: 4, d: 1.2, endFreq: 6000 });
  [0, 4, 7, 11, 14].forEach((s, i) => bell(mtof(M.root + s + 12), 0.07, 4.8 + i * 0.03, 3));
}
export function sfxPortalEnter() {
  if (!ctx) return;
  noiseHit({ type: 'bandpass', freq: 200, q: 0.6, peak: 0.6, a: 0.5, d: 1.6, endFreq: 9000, rate: 0.6 });
  tone({ type: 'sine', freq: 110, endFreq: 1760, peak: 0.25, a: 0.4, d: 1.5 });
  for (let i = 0; i < 12; i++) bell(mtof(scaleNote(i, 1)), 0.05, i * 0.08, 1.5, null, (i % 2 ? 1 : -1) * 0.5);
}
export function sfxUi(sel) {
  if (!ctx) return;
  if (sel) { bell(1320, 0.06, 0, 0.5); bell(1760, 0.05, 0.06, 0.6); } else tone({ type: 'triangle', freq: 1500, peak: 0.04, a: 0.001, d: 0.05 });
}
export function sfxSaved() { if (ctx) tone({ freq: 2100, peak: 0.025, a: 0.002, d: 0.12 }); }
export function sfxBump() { if (ctx) noiseHit({ type: 'lowpass', freq: 500, peak: 0.12, d: 0.06 }); }

// ---- generative music -------------------------------------------------------------------------------------
const M = { step: 0, next: 0, bpm: 90, root: 60, mode: null, prog: [0, 4, 5, 3], motif: null, lead: 0 };
let layerG = [];
function buildMusic() {
  for (let i = 0; i < 6; i++) { const g = ctx.createGain(); g.gain.value = 0; g.connect(musicBus); layerG.push(g); }
  for (const i of [2, 4, 5]) { const send = ctx.createGain(); send.gain.value = 0.6; layerG[i].connect(send).connect(delayBus); }
  setInterval(schedule, 25);
}
export function setLayers(n) { S.layers = n; }
function chordDeg() { const bar = Math.floor(M.step / 16); return M.prog[Math.floor(bar / 2) % M.prog.length]; }
function schedule() {
  if (!ctx || !M.mode || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  if (M.next < now - 0.5) M.next = now + 0.05;
  for (let i = 0; i < 6; i++) { const on = S.title ? (i === 0 || i === 2 ? 0.8 : 0) : (i <= S.layers ? 1 : 0); layerG[i].gain.setTargetAtTime(on * [1, 0.9, 0.55, 0.8, 0.6, 0.6][i], now, 1.2); }
  const sx = 60 / M.bpm / 4;
  while (M.next < now + 0.15) { playStep(M.step, M.next, sx); M.step++; M.next += sx; }
}
function voice(type, freq, t, a, d, peak, dest, detune = 0, filt = 0) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  if (filt) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(filt, t); f.frequency.exponentialRampToValueAtTime(Math.max(200, filt * 0.25), t + a + d); o.connect(f).connect(g); } else o.connect(g);
  g.connect(dest); o.start(t); o.stop(t + a + d + 0.05);
}
function playStep(step, t, sx) {
  const s16 = step % 16, bar = Math.floor(step / 16), deg = chordDeg();
  const chord = [0, 2, 4, 6].map(k => scaleNote(deg + k));
  // L0 pad: re-voice on every chord change (every 2 bars)
  if (s16 === 0 && bar % 2 === 0) {
    const dur = sx * 32;
    chord.forEach((m, i) => { for (const dt of [-7, 7]) voice('sawtooth', mtof(m - 12 + (i === 3 ? 12 : 0)), t, 1.6, dur, 0.018, layerG[0], dt, 1400); });
    voice('sine', mtof(chord[0] - 24), t, 1.2, dur, 0.06, layerG[0]);
  }
  // L1 bass
  if ([0, 6, 8, 11, 14].includes(s16) && (s16 !== 11 || bar % 2)) {
    const m = s16 === 14 ? chord[2] - 24 : chord[0] - 24;
    voice('triangle', mtof(m), t, 0.01, sx * (s16 === 0 ? 5 : 2.5), 0.16, layerG[1], 0, 900);
    voice('sine', mtof(m - 12), t, 0.01, sx * 3, 0.12, layerG[1]);
  }
  // L2 arpeggio (8ths, 16ths at night) through the delay
  const arpRate = stage && stage.night ? 1 : 2;
  if (s16 % arpRate === 0) {
    const pat = [0, 1, 2, 3, 2, 1, 3, 2], k = pat[(s16 / arpRate) % 8], m = chord[k] + 12 + (Math.floor(step / 8) % 2 ? 12 : 0);
    voice('triangle', mtof(m), t, 0.003, sx * 2.4, 0.05, layerG[2]);
    voice('sine', mtof(m + 12), t, 0.003, sx * 1.4, 0.02, layerG[2]);
  }
  // L3 drums
  if (S.layers >= 3 && !S.title) {
    const night = stage && stage.night;
    if (s16 === 0 || s16 === 8 || (night && s16 === 10)) kick(t);
    if (s16 === 4 || s16 === 12) snare(t);
    if (s16 % 2 === 0 || (night && s16 % 2)) hat(t, s16 % 4 === 2 ? 0.05 : 0.025);
  }
  // L4 lead motif: 2-bar phrase made from the scale, repeated with variation
  if (!M.motif || (s16 === 0 && bar % 8 === 0)) M.motif = makeMotif();
  const note = M.motif[(step % 32)];
  if (note != null) { voice('sine', mtof(scaleNote(note + deg, 1)), t, 0.02, sx * 3.5, 0.07, layerG[4]); voice('triangle', mtof(scaleNote(note + deg, 1)), t, 0.02, sx * 2.5, 0.025, layerG[4], 6); }
  // L5 shimmer: high bells on chord tones
  if (s16 % 4 === 0 && Math.random() < 0.6) { const m = chord[Math.floor(Math.random() * 4)] + 24; voice('sine', mtof(m), t, 0.002, 1.2, 0.03, layerG[5]); voice('sine', mtof(m) * 2.756, t, 0.002, 0.4, 0.01, layerG[5]); }
}
function makeMotif() {
  const out = new Array(32).fill(null); let n = Math.floor(Math.random() * 3) * 2;
  for (let i = 0; i < 32; i += 2) {
    if (Math.random() < 0.55 || i === 0) { out[i] = n; n += [-2, -1, -1, 1, 1, 2, 0, 3][Math.floor(Math.random() * 8)]; n = clamp(n, -2, 7); }
  }
  for (let i = 16; i < 32; i++) if (out[i - 16] != null && Math.random() < 0.7) out[i] = out[i - 16];
  return out;
}
function kick(t) {
  const o = ctx.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.45, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  o.connect(g).connect(layerG[3]); o.start(t); o.stop(t + 0.4);
}
function snare(t) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  s.connect(f).connect(g).connect(layerG[3]); s.start(t, Math.random()); s.stop(t + 0.25);
  const o = ctx.createOscillator(); o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08); const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.08, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(g2).connect(layerG[3]); o.start(t); o.stop(t + 0.12);
}
function hat(t, v) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7500;
  const g = ctx.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  s.connect(f).connect(g).connect(layerG[3]); s.start(t, Math.random() * 3); s.stop(t + 0.07);
}

// ---- city-life one-shots ------------------------------------------------------------------------------------
// a little formant "voice" (no words): used for people talking and reacting
function voiceBlip(f0, vowel, at, d, pan, peak = 0.05) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0 * 1.08, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.9, t + d);
  const g = ctx.createGain(); env(g, t, 0.015, peak, d); const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -0.9, 0.9);
  const F = [[730, 1090], [530, 1840], [300, 2300], [570, 840], [440, 1020]][vowel % 5];
  for (const [f, q, k] of [[F[0], 6, 1], [F[1], 9, 0.5]]) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; const kg = ctx.createGain(); kg.gain.value = k; o.connect(bp).connect(kg).connect(g); }
  g.connect(p).connect(sfxBus); o.start(t); o.stop(t + d + 0.05);
}
export function sfxOof(pan = 0, high = Math.random() < 0.5) {
  if (!ctx) return; const f = high ? 230 : 130;
  voiceBlip(f * 1.3, 3, 0, 0.16, pan, 0.08); voiceBlip(f, 0, 0.12, 0.2, pan, 0.06);
  noiseHit({ type: 'lowpass', freq: 600, peak: 0.12, d: 0.08, pan, brown: true });
}
export function sfxTalk(pan = 0, high = Math.random() < 0.5, n = 6) {
  if (!ctx) return; const f = high ? 220 : 125;
  for (let i = 0; i < n; i++) voiceBlip(f * (0.9 + Math.random() * 0.3), Math.floor(Math.random() * 5), i * 0.13 + Math.random() * 0.03, 0.09 + Math.random() * 0.05, pan, 0.035);
}
export function sfxFlutter(pan = 0, n = 6) {
  if (!ctx) return;
  const k = Math.min(1, 0.4 + n * 0.08);
  for (let i = 0; i < 14; i++) noiseHit({ type: 'bandpass', freq: 900 + Math.random() * 900, q: 1.2, peak: 0.07 * k * (1 - i / 16), a: 0.004, d: 0.035, at: i * 0.05 + Math.random() * 0.015, pan: pan + (Math.random() - 0.5) * 0.3 });
}
export function sfxCoo(pan = 0) {
  if (!ctx) return; const t0 = Math.random() * 0.05;
  for (const [f, at, d] of [[420, 0, 0.18], [380, 0.2, 0.26], [400, 0.5, 0.14]]) { tone({ type: 'sine', freq: f, endFreq: f * 0.85, peak: 0.02, a: 0.03, d, at: at + t0, pan, dest: ambBus }); tone({ type: 'sine', freq: f * 2.02, peak: 0.004, a: 0.03, d, at: at + t0, pan, dest: ambBus }); }
}
export function sfxProp(kind, v = 5, pan = 0) {
  if (!ctx) return; const k = clamp(v / 10, 0.2, 1);
  if (kind === 'cone') { noiseHit({ type: 'bandpass', freq: 900, q: 2, peak: 0.16 * k, d: 0.07, pan }); tone({ type: 'triangle', freq: 310, endFreq: 240, peak: 0.08 * k, d: 0.1, pan }); }
  else if (kind === 'box') { noiseHit({ type: 'lowpass', freq: 380, peak: 0.25 * k, d: 0.09, pan, brown: true }); noiseHit({ type: 'bandpass', freq: 1400, q: 1, peak: 0.05 * k, d: 0.05, pan }); }
  else if (kind === 'bag') { noiseHit({ type: 'highpass', freq: 2500, peak: 0.08 * k, a: 0.01, d: 0.18, pan }); noiseHit({ type: 'lowpass', freq: 300, peak: 0.12 * k, d: 0.08, pan, brown: true }); }
  else if (kind === 'bin') { for (const [f, p] of [[420, 1], [655, 0.7], [1180, 0.4], [1730, 0.25]]) tone({ type: 'sine', freq: f * (0.97 + Math.random() * 0.06), peak: 0.07 * k * p, a: 0.001, d: 0.5 + p * 0.3, pan }); noiseHit({ type: 'lowpass', freq: 900, peak: 0.25 * k, d: 0.1, pan, brown: true }); }
  else if (kind === 'ball') { tone({ type: 'sine', freq: 210, endFreq: 120, peak: 0.2 * k, a: 0.001, d: 0.09, pan }); noiseHit({ type: 'bandpass', freq: 1200, q: 2, peak: 0.05 * k, d: 0.03, pan }); }
}
export function sfxSpill(pan = 0) {
  if (!ctx) return;
  for (let i = 0; i < 9; i++) { noiseHit({ type: 'bandpass', freq: 1500 + Math.random() * 2500, q: 3, peak: 0.05, d: 0.04, at: 0.05 + Math.random() * 0.5, pan }); if (i % 3 === 0) tone({ type: 'sine', freq: 2000 + Math.random() * 2000, peak: 0.02, d: 0.15, at: Math.random() * 0.5, pan }); }
}
export function sfxAlarm(pan = 0, dur = 6.5) {
  if (!ctx) return;
  const t = ctx.currentTime, o = ctx.createOscillator(); o.type = 'square';
  for (let k = 0; k < dur / 0.5; k++) { const tk = t + k * 0.5; if (Math.floor(k / 4) % 2 === 0) { o.frequency.setValueAtTime(750, tk); o.frequency.linearRampToValueAtTime(1500, tk + 0.48); } else { o.frequency.setValueAtTime(k % 2 ? 1100 : 820, tk); } }
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 0.8;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + 0.02); g.gain.setValueAtTime(0.045, t + dur - 0.1); g.gain.linearRampToValueAtTime(0, t + dur);
  const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -0.9, 0.9);
  o.connect(f).connect(g).connect(p).connect(sfxBus); o.start(t); o.stop(t + dur + 0.05);
}
export function sfxShutter(pan = 0) {
  if (!ctx) return;
  noiseHit({ type: 'highpass', freq: 3000, peak: 0.1, d: 0.02, pan }); noiseHit({ type: 'bandpass', freq: 2200, q: 3, peak: 0.08, d: 0.03, at: 0.06, pan });
}
export function sfxButton() {
  if (!ctx) return;
  noiseHit({ type: 'bandpass', freq: 1800, q: 4, peak: 0.12, d: 0.02 });
  for (let i = 0; i < 2; i++) tone({ type: 'square', freq: 1046, peak: 0.03, a: 0.002, d: 0.1, at: 0.08 + i * 0.2 });
}
export function sfxWalkChirp(pan = 0) {
  if (!ctx) return;
  for (let i = 0; i < 6; i++) tone({ type: 'sine', freq: 2700, endFreq: 1700, peak: 0.03, a: 0.002, d: 0.06, at: i * 0.33, pan });
}
export function sfxCoin() {
  if (!ctx) return;
  for (let i = 0; i < 5; i++) tone({ type: 'sine', freq: 3900 + i * 120, peak: 0.04 / (i + 1), a: 0.001, d: 0.4, at: i * 0.07 });
  noiseHit({ type: 'bandpass', freq: 900, q: 1.5, peak: 0.12, d: 0.15, at: 0.75 }); tone({ type: 'sine', freq: 600, endFreq: 1400, peak: 0.05, d: 0.08, at: 0.76 });
  bell(mtof(scaleNote(4, 2)), 0.05, 1.0, 1.5); bell(mtof(scaleNote(7, 2)), 0.04, 1.15, 1.6);
}
export function sfxBuy() {
  if (!ctx) return;
  bell(2093, 0.06, 0, 0.8); bell(2637, 0.05, 0.09, 0.9);
  noiseHit({ type: 'bandpass', freq: 600, q: 1, peak: 0.05, a: 0.05, d: 0.3, at: 0.45, rate: 0.7 });
}
export function sfxBuffEnd() { if (ctx) { tone({ freq: 880, endFreq: 660, peak: 0.04, d: 0.25 }); } }
export function sfxClimb() {
  if (!ctx) return;
  noiseHit({ type: 'bandpass', freq: 700, q: 0.8, peak: 0.12, a: 0.02, d: 0.18 });
  tone({ type: 'sine', freq: 2600 + Math.random() * 300, peak: 0.03, a: 0.001, d: 0.2, at: 0.05 });
}
export function sfxSit() { if (ctx) { noiseHit({ type: 'lowpass', freq: 500, peak: 0.12, d: 0.08, brown: true }); tone({ type: 'sine', freq: 3100, peak: 0.02, d: 0.15 }); } }
export function sfxWave() { if (ctx) { bell(mtof(scaleNote(4, 2)), 0.04, 0, 0.7); bell(mtof(scaleNote(6, 2)), 0.035, 0.08, 0.8); } }
export function sfxSplashStep(pan = 0) { if (ctx) { noiseHit({ type: 'bandpass', freq: 1200, q: 0.8, peak: 0.12, a: 0.004, d: 0.14, endFreq: 500, pan }); noiseHit({ type: 'highpass', freq: 3500, peak: 0.05, d: 0.1, at: 0.03, pan }); } }
