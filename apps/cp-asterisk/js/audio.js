// * — all sound is made here with Web Audio: a pencil that scratches while you draw, UI blips, the ✱ whoosh
// and chime, countdown ticks, score arpeggios, and a lo-fi sketchbook loop whose layers follow the game phase.
// Everything ends in a compressor + soft clipper. No feedback loops anywhere.
let ctx = null, master, musicBus, sfxBus, noiseBuf, pencil, pencilGain, pencilFilter;
const vol = { music: 0.6, sfx: 0.8, muted: false };
try { Object.assign(vol, JSON.parse(localStorage.getItem('ast.vol') || '{}')); } catch {}

export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.2;
  const clip = ctx.createWaveShaper(); const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 1.3) / Math.tanh(1.3); }
  clip.curve = curve;
  master = ctx.createGain(); master.connect(comp); comp.connect(clip); clip.connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.connect(master);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  applyVolume();
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // pencil: looping noise through a bandpass, loudness follows how fast you move
  pencil = ctx.createBufferSource(); pencil.buffer = noiseBuf; pencil.loop = true;
  pencilFilter = ctx.createBiquadFilter(); pencilFilter.type = 'bandpass'; pencilFilter.frequency.value = 3200; pencilFilter.Q.value = 0.9;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
  pencilGain = ctx.createGain(); pencilGain.gain.value = 0;
  pencil.connect(hp); hp.connect(pencilFilter); pencilFilter.connect(pencilGain); pencilGain.connect(sfxBus); pencil.start();
  startMusic();
}
export function applyVolume() {
  try { localStorage.setItem('ast.vol', JSON.stringify(vol)); } catch {}
  if (!ctx) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(vol.muted ? 0 : 0.9, t, 0.05);
  musicBus.gain.setTargetAtTime(vol.music * 0.55, t, 0.05);
  sfxBus.gain.setTargetAtTime(vol.sfx, t, 0.05);
}
export const volume = vol;

// ---------------------------------------------------------------- building blocks
function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function tone(freq, t, { type = 'sine', a = 0.005, dec = 0.25, peak = 0.3, bus = sfxBus, detune = 0, slide = 0, pan = 0 } = {}) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + a + dec);
  env(g, t, a, peak, dec);
  let out = g;
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
  o.connect(g); out.connect(bus);
  o.start(t); o.stop(t + a + dec + 0.05);
}
function noise(t, { dur = 0.1, type = 'bandpass', f = 2000, f2 = 0, q = 1, peak = 0.3, a = 0.003, bus = sfxBus } = {}) {
  if (!ctx) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = ctx.createGain(); env(g, t, a, peak, dur);
  s.connect(fl); fl.connect(g); g.connect(bus);
  s.start(t, Math.random() * 1.5); s.stop(t + a + dur + 0.05);
}
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const T = () => ctx ? ctx.currentTime + 0.01 : 0;

// ---------------------------------------------------------------- sound effects
export const sfx = {
  pencil(speed) {                 // speed in page px per ms; 0 = lifted
    if (!ctx) return;
    const t = ctx.currentTime, v = speed <= 0 ? 0 : Math.min(0.3, 0.03 + speed * 0.13);
    pencilGain.gain.setTargetAtTime(v, t, speed <= 0 ? 0.03 : 0.02);
    pencilFilter.frequency.setTargetAtTime(2200 + Math.min(3000, speed * 1800), t, 0.05);
  },
  click() { const t = T(); tone(880, t, { type: 'triangle', dec: 0.06, peak: 0.18 }); tone(1320, t + 0.01, { dec: 0.05, peak: 0.08 }); },
  hover() { tone(1200, T(), { dec: 0.03, peak: 0.04 }); },
  color(i = 0) { tone(mtof(72 + [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26][i % 12]), T(), { type: 'triangle', dec: 0.12, peak: 0.16 }); },
  size(i = 0) { tone(300 + i * 90, T(), { type: 'sine', dec: 0.08, peak: 0.2, slide: 1.4 }); },
  eraser() { noise(T(), { dur: 0.12, f: 1400, q: 2, peak: 0.25 }); },
  undo() { tone(700, T(), { type: 'triangle', dec: 0.12, peak: 0.16, slide: 0.55 }); },
  clear() { const t = T(); for (let i = 0; i < 6; i++) noise(t + i * 0.035, { dur: 0.05, f: 800 + Math.random() * 2500, q: 1.5, peak: 0.28 }); },
  dot() { noise(T(), { dur: 0.03, f: 3500, q: 1, peak: 0.12 }); },
  join() { const t = T(); tone(mtof(72), t, { type: 'triangle', dec: 0.15, peak: 0.18 }); tone(mtof(79), t + 0.09, { type: 'triangle', dec: 0.22, peak: 0.18 }); },
  leave() { const t = T(); tone(mtof(76), t, { type: 'triangle', dec: 0.15, peak: 0.15 }); tone(mtof(69), t + 0.09, { type: 'triangle', dec: 0.2, peak: 0.15 }); },
  chat() { tone(1500, T(), { dec: 0.05, peak: 0.08 }); tone(2000, T() + 0.04, { dec: 0.05, peak: 0.06 }); },
  done() { const t = T(); [76, 83, 88].forEach((m, i) => tone(mtof(m), t + i * 0.06, { type: 'triangle', dec: 0.3, peak: 0.16 })); },
  otherDone() { tone(mtof(84), T(), { dec: 0.12, peak: 0.07, type: 'triangle' }); },
  tick(hi) { const t = T(); tone(hi ? 1600 : 1100, t, { type: 'square', dec: 0.025, peak: 0.07 }); noise(t, { dur: 0.02, f: 5000, q: 3, peak: 0.08 }); },
  timeUp() { const t = T(); tone(mtof(64), t, { type: 'sawtooth', dec: 0.25, peak: 0.1 }); tone(mtof(60), t + 0.18, { type: 'sawtooth', dec: 0.45, peak: 0.1 }); noise(t, { dur: 0.3, type: 'lowpass', f: 900, peak: 0.1 }); },
  // the ✱ arriving: a rising whoosh then a bell chord as it opens
  star() {
    const t = T();
    noise(t, { dur: 1.1, f: 300, f2: 5000, q: 2.5, peak: 0.35, a: 0.6 });
    tone(110, t, { type: 'sine', a: 0.5, dec: 0.9, peak: 0.25, slide: 2 });
    [79, 83, 86, 91, 95].forEach((m, i) => { tone(mtof(m), t + 1.05 + i * 0.07, { type: 'sine', dec: 1.4, peak: 0.12, pan: (i - 2) * 0.3 }); tone(mtof(m) * 2.01, t + 1.05 + i * 0.07, { dec: 0.6, peak: 0.03 }); });
  },
  // the ✱ taking the drawing away again
  wipe() { const t = T(); noise(t, { dur: 0.6, f: 6000, f2: 400, q: 2, peak: 0.3, a: 0.05 }); tone(660, t, { type: 'triangle', dec: 0.5, peak: 0.12, slide: 0.35 }); },
  go() { const t = T(); [72, 76, 79, 84].forEach((m, i) => tone(mtof(m), t + i * 0.05, { type: 'triangle', dec: 0.25, peak: 0.16 })); },
  score(pct) {
    const t = T(), n = 3 + Math.round(pct / 20), scale = [0, 2, 4, 7, 9, 12, 14, 16];
    for (let i = 0; i < n; i++) tone(mtof(67 + scale[i % 8] + 12 * Math.floor(i / 8)), t + i * 0.07, { type: 'triangle', dec: 0.3, peak: 0.14 });
    if (pct >= 80) [88, 91, 96].forEach((m, i) => tone(mtof(m), t + n * 0.07 + i * 0.05, { dec: 0.8, peak: 0.1 }));
    if (pct < 30) tone(180, t + n * 0.07, { type: 'sawtooth', dec: 0.3, peak: 0.06, slide: 0.7 });
  },
  flip() { noise(T(), { dur: 0.12, f: 2400, f2: 900, q: 0.8, peak: 0.22 }); },
  win() { const t = T(); [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => { tone(mtof(m), t + i * 0.09, { type: 'triangle', dec: 0.5, peak: 0.15 }); }); [72, 76, 79].forEach(m => tone(mtof(m), t + 0.7, { type: 'sine', a: 0.02, dec: 1.6, peak: 0.1 })); },
  saved() { tone(mtof(88), T(), { dec: 0.1, peak: 0.04 }); },
};

// ---------------------------------------------------------------- music
// 84 bpm, 16th-note grid. Fmaj7 – Em7 – Dm7 – Cmaj7 (+ a turnaround every 4th bar pair). Layers fade by mood.
const BPM = 84, STEP = 60 / BPM / 4;
const CHORDS = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]];
const BASS = [41, 40, 38, 36];
const MOODS = {
  title:  { keys: 1, bass: 0.9, kick: 0.8, hat: 0.5, brush: 0.7, bell: 0.8, pad: 0.3, tick: 0 },
  lobby:  { keys: 1, bass: 0.9, kick: 0.8, hat: 0.6, brush: 0.7, bell: 0.5, pad: 0.3, tick: 0 },
  draw:   { keys: 0.8, bass: 0.9, kick: 0.9, hat: 0.8, brush: 0.8, bell: 0.3, pad: 0.2, tick: 0 },
  peek:   { keys: 0, bass: 0.4, kick: 0, hat: 0, brush: 0, bell: 0, pad: 1, tick: 1 },
  redraw: { keys: 0.7, bass: 1, kick: 1, hat: 1, brush: 0.9, bell: 0, pad: 0.2, tick: 0.3, dbl: 1 },
  wait:   { keys: 0.6, bass: 0.6, kick: 0.4, hat: 0.3, brush: 0.4, bell: 0.2, pad: 0.4, tick: 0 },
  reveal: { keys: 1, bass: 1, kick: 0.9, hat: 0.7, brush: 0.8, bell: 1, pad: 0.4, tick: 0 },
};
let mood = MOODS.title, step = 0, nextT = 0, timer = 0, lay = {};
export function setMood(name) { mood = MOODS[name] || MOODS.title; if (!ctx) return; for (const k in lay) lay[k].gain.setTargetAtTime(mood[k] || 0, ctx.currentTime, 0.4); }
function startMusic() {
  for (const k of ['keys', 'bass', 'kick', 'hat', 'brush', 'bell', 'pad', 'tick']) { lay[k] = ctx.createGain(); lay[k].gain.value = mood[k] || 0; lay[k].connect(musicBus); }
  const warm = ctx.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 2600; warm.connect(lay.keys);
  lay.keysIn = warm;
  nextT = ctx.currentTime + 0.1;
  timer = setInterval(schedule, 40);
}
function keyNote(m, t, dur, peak) {
  const f = mtof(m);
  for (const [mul, pk, type, det] of [[1, peak, 'sine', -4], [1, peak * 0.6, 'triangle', 5], [2, peak * 0.18, 'sine', 0], [4, peak * 0.05, 'sine', 0]]) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f * mul; o.detune.value = det;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (mul > 1 ? 0.4 : 1));
    o.connect(g); g.connect(lay.keysIn); o.start(t); o.stop(t + dur + 0.05);
  }
}
function schedule() {
  if (!ctx) return;
  while (nextT < ctx.currentTime + 0.25) {
    const t = nextT, s = step % 16, bar = Math.floor(step / 16), ch = bar % 4, chord = CHORDS[ch];
    const swing = s % 2 ? STEP * 0.18 : 0, tt = t + swing;
    // keys: lazy strum on 1 and a pickup on the "and" of 3
    if (s === 0) chord.forEach((m, i) => keyNote(m + 12, t + i * 0.025, STEP * 11, 0.06));
    if (s === 10) keyNote(chord[2] + 12, tt, STEP * 4, 0.045), keyNote(chord[3] + 12, tt + 0.02, STEP * 4, 0.04);
    // bass
    if (s === 0 || s === 7 || s === 10) tone(mtof(BASS[ch] + (s === 7 ? 7 : 0)), s ? tt : t, { type: 'sine', a: 0.01, dec: STEP * (s === 0 ? 6 : 3), peak: 0.32, bus: lay.bass });
    // drums
    if (s === 0 || s === 9 || (s === 11 && bar % 2)) { tone(120, tt, { type: 'sine', a: 0.002, dec: 0.28, peak: 0.55, slide: 0.35, bus: lay.kick }); }
    if (s === 4 || s === 12) noise(t, { dur: 0.22, type: 'bandpass', f: 1800, q: 0.7, peak: 0.25, a: 0.004, bus: lay.brush });
    if (s % 2 === 0 || (mood.dbl && s % 2 === 1)) noise(tt, { dur: s % 4 === 2 ? 0.06 : 0.03, type: 'highpass', f: 7000, peak: s % 4 === 2 ? 0.12 : 0.06, bus: lay.hat });
    // music-box bell melody, sparse and a little random
    if ((s === 2 || s === 6 || s === 14) && Math.random() < 0.55) { const m = chord[Math.floor(Math.random() * 4)] + 24 + (Math.random() < 0.3 ? 2 : 0); tone(mtof(m), tt, { type: 'sine', dec: 0.9, peak: 0.07, bus: lay.bell, pan: Math.random() - 0.5 }); tone(mtof(m) * 3, tt, { dec: 0.2, peak: 0.012, bus: lay.bell }); }
    // tension pad for peeking: held fifths that swell each bar
    if (s === 0) for (const m of [chord[0], chord[0] + 7, chord[3] + 12]) tone(mtof(m), t, { type: 'triangle', a: STEP * 6, dec: STEP * 10, peak: 0.05, bus: lay.pad });
    // clock tick while memorising
    if (s % 4 === 0) tone(s === 0 ? 2100 : 1600, t, { type: 'square', dec: 0.015, peak: 0.03, bus: lay.tick });
    nextT += STEP; step++;
  }
}
// test hook: peak level of the master bus
export function meter() { if (!ctx) return null; const a = ctx.createAnalyser(); a.fftSize = 2048; master.connect(a); const buf = new Float32Array(2048); return () => { a.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v)); return m; }; }
