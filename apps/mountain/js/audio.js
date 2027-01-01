// Mountain-Of-Death? — all sound is made live with Web Audio (plus HUMAN's recorded footstep samples):
// boots crunching snow, wind gusting across the face, breathing that follows how hard you run, a heartbeat
// when you're in danger, the laser sight's lock-on beeps, rifle shots that echo off the mountains, bullets
// snapping past, reloads, and a dark adaptive score (low strings + war drums) that rises with the danger.
let ctx = null, master, sfx, musicBus, reverb, noise = null, brown = null, stepBufs = null, started = false;
let windF, windG, windF2, breathG, breathF;
const S = { music: 0.8, sfx: 1, intensity: 0.2 };

function makeNoise(sec, br) {
  const b = ctx.createBuffer(2, ctx.sampleRate * sec, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (br) { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; } }
  return b;
}
// open mountain air: sparse late reflections (cliff echoes) over a long soft tail
function makeValley(sec) {
  const sr = ctx.sampleRate, len = sr * sec, b = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) { const t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 1.4) * Math.min(1, t / 0.03) * 0.35; }
    let lp = 0; for (let i = 0; i < len; i++) { lp += (d[i] - lp) * 0.18; d[i] = lp; }
  }
  return b;
}

export function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const wake = () => { if (ctx.state !== 'running') ctx.resume(); };
  addEventListener('keydown', wake); addEventListener('pointerdown', wake);
  master = ctx.createGain(); master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.25;
  const makeup = ctx.createGain(); makeup.gain.value = 2.0;
  const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -2; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.08;
  master.connect(comp).connect(makeup).connect(limit).connect(ctx.destination);
  reverb = ctx.createConvolver(); reverb.buffer = makeValley(4.5);
  const rv = ctx.createGain(); rv.gain.value = 0.6; reverb.connect(rv).connect(master);
  sfx = ctx.createGain(); sfx.gain.value = S.sfx; sfx.connect(master);
  const send = ctx.createGain(); send.gain.value = 0.3; sfx.connect(send).connect(reverb);
  musicBus = ctx.createGain(); musicBus.gain.value = S.music; musicBus.connect(master);
  const ms = ctx.createGain(); ms.gain.value = 0.5; musicBus.connect(ms).connect(reverb);
  noise = makeNoise(4, false); brown = makeNoise(4, true);
  Promise.all([0, 1, 2, 3, 4].map(i => fetch(`sounds/step${i}.wav`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))))
    .then(bs => { stepBufs = bs; }).catch(() => { });
}

const loop = buf => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; return s; };
export function start() {
  if (started || !ctx) return; started = true;
  // wind: brown + white noise through moving filters, with gusts
  const w = loop(brown), w2 = loop(noise);
  windF = ctx.createBiquadFilter(); windF.type = 'lowpass'; windF.frequency.value = 500; windF.Q.value = 0.7;
  windF2 = ctx.createBiquadFilter(); windF2.type = 'bandpass'; windF2.frequency.value = 900; windF2.Q.value = 2.5;
  windG = ctx.createGain(); windG.gain.value = 0.25;
  const w2g = ctx.createGain(); w2g.gain.value = 0.05;
  w.connect(windF).connect(windG).connect(sfx);
  w2.connect(windF2).connect(w2g).connect(windG);
  w.start(); w2.start();
  // breathing
  const b = loop(noise);
  breathF = ctx.createBiquadFilter(); breathF.type = 'bandpass'; breathF.frequency.value = 850; breathF.Q.value = 0.9;
  breathG = ctx.createGain(); breathG.gain.value = 0;
  b.connect(breathF).connect(breathG).connect(sfx); b.start();
  music();
}
export function setMusic(v) { S.music = v; if (musicBus) musicBus.gain.setTargetAtTime(v, ctx.currentTime, 0.3); }
export function setSfx(v) { S.sfx = v; if (sfx) sfx.gain.setTargetAtTime(v, ctx.currentTime, 0.1); }
export function setIntensity(v) { S.intensity = v; }
export const state = S;

function burst(t, { f = 1000, q = 1, type = 'bandpass', a = 0.002, d = 0.05, g = 0.5, pan = 0, dest = sfx, sweep = 0 }) {
  const s = ctx.createBufferSource(); s.buffer = noise;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (sweep) fl.frequency.exponentialRampToValueAtTime(Math.max(40, sweep), t + a + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  s.connect(fl).connect(e).connect(p).connect(dest); s.start(t, Math.random() * 3); s.stop(t + a + d + 0.05);
}
function tone(t, f0, f1, d, g, { type = 'sine', pan = 0, a = 0.003, dest = sfx, lp = 0 } = {}) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  let n = o;
  if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); n = f; }
  n.connect(e).connect(p).connect(dest); o.start(t); o.stop(t + d + 0.03);
}
const now = () => ctx.currentTime + 0.004;

// boots in snow: a soft compressing crunch, the recorded heel under it, and the body's weight
export function step(run = 1) {
  if (!ctx) return;
  const t = now(), r = () => 0.85 + Math.random() * 0.3, pan = (Math.random() - 0.5) * 0.2;
  const g = (0.55 + run * 0.35) * r();
  burst(t, { f: 2400 * r(), q: 0.6, a: 0.004, d: 0.07, g: g * 0.55, pan });                 // crunch
  burst(t + 0.012, { f: 5200 * r(), q: 1.5, a: 0.002, d: 0.05, g: g * 0.25, pan });         // squeak of packed snow
  burst(t, { f: 380, q: 0.8, d: 0.08, g: g * 0.5, pan });
  tone(t, 95 * r(), 45, 0.08, g * 0.45, { pan });
  if (stepBufs) {
    const s = ctx.createBufferSource(); s.buffer = stepBufs[Math.floor(Math.random() * stepBufs.length)]; s.playbackRate.value = 0.8 + Math.random() * 0.1;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
    const gg = ctx.createGain(); gg.gain.value = g * 0.35; s.connect(f).connect(gg).connect(sfx); s.start(t);
  }
}
export function jump() {
  if (!ctx) return; const t = now();
  burst(t, { f: 2400, q: 0.7, d: 0.07, g: 0.6 }); tone(t, 90, 50, 0.06, 0.5);
  burst(t + 0.02, { f: 720, q: 0.9, a: 0.02, d: 0.17, g: 0.3 });   // "hup"
}
export function land(k = 1) {
  if (!ctx) return; const t = now();
  for (const [dt, pan] of [[0, -0.12], [0.03, 0.12]]) { tone(t + dt, 120, 40, 0.12, 0.9 * k, { pan }); burst(t + dt, { f: 2000, q: 0.6, d: 0.09, g: 0.8 * k, pan }); }
  burst(t + 0.06, { f: 650, q: 0.9, a: 0.015, d: 0.18, g: 0.22 * k });
}
export function slide() {
  if (!ctx) return; const t = now();
  burst(t, { f: 3200, q: 0.4, a: 0.05, d: 0.75, g: 0.45, sweep: 900 });
  burst(t, { f: 400, q: 0.6, a: 0.05, d: 0.6, g: 0.3 });
}
export function crash() {
  if (!ctx) return; const t = now();
  tone(t, 80, 30, 0.35, 1.2); burst(t, { f: 900, q: 0.6, d: 0.3, g: 1.0 }); burst(t, { f: 2600, q: 0.5, d: 0.18, g: 0.5 });
  burst(t + 0.04, { f: 600, q: 1.2, a: 0.01, d: 0.22, g: 0.35 });   // grunt
}
export function beep(k) { if (!ctx) return; tone(now(), 1900 + k * 700, 1900 + k * 700, 0.045, 0.12, { type: 'square', lp: 4000 }); }
export function gunshot(dist = 40) {
  if (!ctx) return; const t = now(), near = Math.max(0.35, Math.min(1, 30 / Math.max(10, dist)));
  burst(t, { f: 6000, q: 0.3, type: 'highpass', a: 0.001, d: 0.06, g: 1.6 * near });   // supersonic crack
  burst(t, { f: 1500, q: 0.4, a: 0.001, d: 0.3, g: 1.2 * near, sweep: 300 });
  tone(t, 70, 26, 0.7, 1.5 * near);
  // the shot rolls off the mountain walls
  for (const [d, g] of [[0.42, 0.42], [0.95, 0.24], [1.6, 0.13], [2.5, 0.07], [3.4, 0.035]]) {
    burst(t + d, { f: 900, q: 0.5, a: 0.02, d: 0.7, g: g * near, sweep: 250, pan: (Math.random() - 0.5) * 0.8 });
    tone(t + d, 60, 30, 0.6, g * 0.9 * near);
  }
}
export function whiz() {
  if (!ctx) return; const t = now(), pan = (Math.random() - 0.5) * 1.4;
  burst(t, { f: 7000, q: 2, a: 0.04, d: 0.18, g: 0.5, sweep: 1500, pan });
  tone(t, 3200, 800, 0.2, 0.06, { pan });
  burst(t + 0.1, { f: 700, q: 0.8, d: 0.25, g: 0.5 }); tone(t + 0.1, 140, 50, 0.2, 0.5);   // into the snow
}
export function bodyHit() {
  if (!ctx) return; const t = now();
  tone(t, 70, 26, 0.5, 1.4); burst(t, { f: 500, q: 0.7, d: 0.35, g: 1.0 }); burst(t + 0.05, { f: 900, q: 1.5, a: 0.02, d: 0.3, g: 0.35 });
}
export function heartbeat(k) {
  if (!ctx) return; const t = now(), g = 0.7 + 0.6 * k;
  tone(t, 60, 40, 0.14, g, { lp: 200 }); tone(t + 0.24, 55, 38, 0.14, g * 0.7, { lp: 200 });
}
export function reload() {
  if (!ctx) return; const t = now();
  for (const [d, f] of [[0, 2200], [0.25, 1400], [0.9, 2600], [1.05, 1800]]) burst(t + d, { f, q: 6, a: 0.001, d: 0.04, g: 0.35 });
}
export function fall() {
  if (!ctx) return; const t = now();
  burst(t, { f: 1200, q: 0.4, a: 0.3, d: 1.6, g: 0.6, sweep: 300 });   // air rushing
  tone(t + 1.6, 70, 20, 0.8, 1.4); burst(t + 1.6, { f: 600, q: 0.5, d: 0.6, g: 1.2 });
}
export function death() {
  if (!ctx) return; const t = now();
  tone(t, 55, 18, 2.6, 1.0); burst(t, { f: 400, q: 0.5, a: 0.05, d: 2.2, g: 0.4, sweep: 80 });
  tone(t, 73.4, 69.3, 3.0, 0.15, { type: 'sawtooth', lp: 600, a: 0.3, dest: musicBus });
}
export function sting() {
  if (!ctx) return; const t = now();
  tone(t, 73.4, 73.4, 1.6, 0.25, { type: 'sawtooth', lp: 1800, dest: musicBus }); tone(t, 70, 30, 1.0, 1.0);
}

// called every frame
let gT = 0, gTarget = 0.5, gust = 0.5;
export function body(dt, { run = 0, exertion = 0, phase = 0, alive = true }) {
  if (!ctx || !started) return;
  gT -= dt; if (gT <= 0) { gT = 1.5 + Math.random() * 3; gTarget = 0.2 + Math.random() * 0.8; }
  gust += (gTarget - gust) * Math.min(1, dt * 0.6);
  const ct = ctx.currentTime;
  windF.frequency.setTargetAtTime(260 + gust * 700, ct, 0.2);
  windF2.frequency.setTargetAtTime(600 + gust * 900, ct, 0.3);
  windG.gain.setTargetAtTime(0.16 + gust * 0.32, ct, 0.25);
  // breath: two breaths per stride cycle, in/out
  const br = alive ? (0.03 + exertion * 0.11) * run : 0;
  const shape = Math.pow(Math.max(0, Math.sin(phase * Math.PI * 2)), 2);
  breathG.gain.setTargetAtTime(br * (0.3 + shape), ct, 0.04);
  breathF.frequency.setTargetAtTime(700 + shape * 500, ct, 0.05);
}

// ---------------------------------------------------------------- score
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const CH = [[50, 53, 57], [46, 50, 53], [43, 46, 50], [45, 49, 52]];   // Dm Bb Gm A
function pad(t, notes, dur, I) {
  for (const n of notes) for (const det of [-6, 6]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(n - 12); o.detune.value = det;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500 + I * 900; f.Q.value = 0.4;
    const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.035, t + 1.4); e.gain.setValueAtTime(0.035, t + dur - 1); e.gain.linearRampToValueAtTime(0, t + dur + 0.6);
    o.connect(f).connect(e).connect(musicBus); o.start(t); o.stop(t + dur + 0.7);
  }
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(notes[0] - 24);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240;
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.14, t + 0.8); e.gain.linearRampToValueAtTime(0, t + dur + 0.4);
  o.connect(f).connect(e).connect(musicBus); o.start(t); o.stop(t + dur + 0.5);
}
function taiko(t, g) {
  tone(t, 120, 46, 0.45, g, { dest: musicBus });
  burst(t, { f: 900, q: 0.7, d: 0.09, g: g * 0.2, dest: musicBus });
}
let next = 0, stepN = 0;
function music() {
  const bpm = 84, s16 = 60 / bpm / 4;
  if (!next) next = ctx.currentTime + 0.1;
  const tick = () => {
    while (next < ctx.currentTime + 0.25) {
      const I = S.intensity, bar = Math.floor(stepN / 16), pos = stepN % 16, ch = CH[Math.floor(bar / 2) % 4];
      if (pos === 0 && bar % 2 === 0) pad(next, ch, s16 * 32, I);
      const toms = I > 0.6 ? [0, 3, 6, 8, 10, 12, 14] : I > 0.3 ? [0, 6, 8, 14] : [0, 8];
      if (toms.includes(pos)) taiko(next, (pos === 0 ? 0.9 : 0.6) * (0.5 + I * 0.6));
      if (I > 0.35 && pos % 2 === 0) tone(next, hz(ch[0] - 12 + (pos % 8 === 6 ? 7 : 0)), hz(ch[0] - 12), s16 * 1.8, 0.05 * I, { type: 'sawtooth', lp: 700 + I * 900, dest: musicBus });
      if (I > 0.7 && pos % 2 === 1) burst(next, { f: 8000, q: 1, d: 0.03, g: 0.05, dest: musicBus });
      if (I > 0.55 && pos % 4 === 0) tone(next, hz(ch[2] + 12), hz(ch[2] + 12.1), s16 * 4, 0.02 * I, { type: 'sawtooth', lp: 2400, a: 0.15, dest: musicBus });
      next += s16; stepN = (stepN + 1) % 128;
    }
  };
  setInterval(tick, 40); tick();
}
