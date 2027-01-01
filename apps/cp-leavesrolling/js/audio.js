// LEAVES-rolling — every sound is made live with Web Audio:
// garden ambience (wind, rustling canopy, birdsong), tree shakes, the rake, coins, the roll reel,
// digging, and a fingerpicked acoustic guitar (Karplus-Strong plucked strings) for music.
let ctx = null, master, sfxBus, musicBus, amb, reverb, meter;
let noise = null, brown = null, started = false, paused = false;
let windG, windF, rustleG, rustleF;
const S = { music: 0.6, sfx: 1 };

function mkNoise(sec, br) {
  const b = ctx.createBuffer(2, ctx.sampleRate * sec, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (br) { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; } }
  return b;
}
function mkRoom(sec) {   // an open garden: short soft reflections off the house and walls, no long tail
  const sr = ctx.sampleRate, n = sr * sec, b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) { const t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 4.5) * 0.5; }
    for (let k = 0; k < 8; k++) { const at = Math.floor((0.02 + Math.random() * 0.09) * sr), g = (Math.random() < 0.5 ? -1 : 1) * 0.3; for (let j = 0; j < 60; j++) d[at + j] += g * Math.exp(-j / 10); }
    let lp = 0; for (let i = 0; i < n; i++) { lp += (d[i] - lp) * 0.35; d[i] = lp; }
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
  const makeup = ctx.createGain(); makeup.gain.value = 2.2;
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
  master.connect(comp).connect(makeup).connect(lim).connect(ctx.destination);
  meter = ctx.createAnalyser(); meter.fftSize = 2048; lim.connect(meter);
  reverb = ctx.createConvolver(); reverb.buffer = mkRoom(1.6);
  const rv = ctx.createGain(); rv.gain.value = 0.5; reverb.connect(rv).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = S.sfx; sfxBus.connect(master);
  const sr = ctx.createGain(); sr.gain.value = 0.25; sfxBus.connect(sr).connect(reverb);
  amb = ctx.createGain(); amb.gain.value = 1; amb.connect(sfxBus);
  musicBus = ctx.createGain(); musicBus.gain.value = S.music; musicBus.connect(master);
  const mr = ctx.createGain(); mr.gain.value = 0.6; musicBus.connect(mr).connect(reverb);
  noise = mkNoise(4); brown = mkNoise(4, true);
}
const loop = b => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = Math.random(); return s; };
const ok = () => ctx && !paused;
function burst(t, { f = 1000, q = 1, type = 'bandpass', a = 0.002, d = 0.05, g = 0.5, pan = 0, dest = sfxBus, buf }) {
  const s = ctx.createBufferSource(); s.buffer = buf || noise;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
  s.connect(fl).connect(e).connect(p).connect(dest); s.start(t, Math.random() * 3); s.stop(t + a + d + 0.05);
  return fl;
}
function tone(t, f0, f1, d, g, { type = 'sine', pan = 0, a = 0.003, dest = sfxBus } = {}) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  o.connect(e).connect(p).connect(dest); o.start(t); o.stop(t + d + 0.02);
}

export function start() {
  if (started || !ctx) return; started = true;
  // wind: deep, slow; rustle: the canopy answering it
  let s = loop(brown); windF = ctx.createBiquadFilter(); windF.type = 'lowpass'; windF.frequency.value = 380; windG = ctx.createGain(); windG.gain.value = 0.12; s.connect(windF).connect(windG).connect(amb); s.start();
  s = loop(noise); rustleF = ctx.createBiquadFilter(); rustleF.type = 'bandpass'; rustleF.frequency.value = 3800; rustleF.Q.value = 0.5; rustleG = ctx.createGain(); rustleG.gain.value = 0.0; s.connect(rustleF).connect(rustleG).connect(amb); s.start();
  birds();
  music();
}
export function setMusic(v) { S.music = v; if (musicBus) musicBus.gain.setTargetAtTime(v, ctx.currentTime, 0.3); }
export function setSfx(v) { S.sfx = v; if (sfxBus) sfxBus.gain.setTargetAtTime(v, ctx.currentTime, 0.1); }
export function pause(p) { paused = p; if (ctx) master.gain.setTargetAtTime(p ? 0.3 : 0.95, ctx.currentTime, 0.15); }

// called every frame: wind strength 0..1+, how much canopy there is to rustle
export function ambience(wind, canopy) {
  if (!ctx || !windG) return;
  const t = ctx.currentTime;
  windG.gain.setTargetAtTime(0.07 + wind * 0.12, t, 0.4); windF.frequency.setTargetAtTime(250 + wind * 300, t, 0.5);
  rustleG.gain.setTargetAtTime(Math.min(0.12, canopy * 0.012) * (0.25 + wind * 0.9), t, 0.3);
}

// ---------- birds: a robin's warble, sparrow chirps, a far-off wood pigeon ----------
function birds() {
  const sing = () => {
    if (ctx && !paused && musicBus) {
      const t = ctx.currentTime + 0.05, pan = Math.random() * 1.6 - 0.8, k = Math.random();
      if (k < 0.45) {   // robin: a run of quick bright warbles
        let tt = t; const n = 5 + Math.floor(Math.random() * 6);
        for (let i = 0; i < n; i++) { const f = 2600 + Math.random() * 2600, d = 0.05 + Math.random() * 0.1; chirp(tt, f, f * (0.75 + Math.random() * 0.6), d, 0.035, pan); tt += d + 0.02 + Math.random() * 0.06; }
      } else if (k < 0.85) { // sparrow: "chip chip chip"
        for (let i = 0; i < 2 + Math.floor(Math.random() * 4); i++) chirp(t + i * 0.16, 4200, 3300, 0.05, 0.03, pan);
      } else {             // wood pigeon, far away: soft "coo-COO-coo coo"
        [[0, 0.35, 0.5], [0.45, 0.55, 0.9], [1.1, 0.3, 0.5], [1.5, 0.3, 0.45]].forEach(([dt, d, g]) => coo(t + dt, d, 0.025 * g, pan));
      }
    }
    setTimeout(sing, 1500 + Math.random() * 5500);
  };
  setTimeout(sing, 2000);
}
function chirp(t, f0, f1, d, g, pan) {
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
  const fm = ctx.createOscillator(); fm.frequency.value = 40 + Math.random() * 60; const fg = ctx.createGain(); fg.gain.value = f0 * 0.05; fm.connect(fg).connect(o.frequency);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.01); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  o.connect(e).connect(p).connect(amb); o.start(t); o.stop(t + d + 0.02); fm.start(t); fm.stop(t + d + 0.02);
}
function coo(t, d, g, pan) {
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(380, t); o.frequency.linearRampToValueAtTime(420, t + d * 0.4); o.frequency.linearRampToValueAtTime(360, t + d);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.06); e.gain.linearRampToValueAtTime(0, t + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  o.connect(lp).connect(e).connect(p).connect(amb); o.start(t); o.stop(t + d + 0.05);
}

// ---------- garden work ----------
export function shake(size = 1, pan = 0) {   // a trunk grabbed and shaken: wood creak + the whole crown hissing
  if (!ok()) return;
  const t = ctx.currentTime;
  const cr = burst(t, { f: 180, q: 9, a: 0.05, d: 0.5, g: 0.5 * size, pan, buf: brown }); cr.frequency.linearRampToValueAtTime(140, t + 0.5);
  for (let i = 0; i < 4; i++) burst(t + i * 0.11, { f: 3000 + Math.random() * 2500, q: 0.6, a: 0.04, d: 0.25, g: 0.35 * size, pan: pan + (Math.random() - 0.5) * 0.4 });
  burst(t, { f: 900, q: 0.5, a: 0.08, d: 0.7, g: 0.25 * size, pan });
}
let lastTick = 0;
export function leafLand(pan = 0) {   // a dry leaf touching down (throttled; dozens can land at once)
  if (!ok()) return;
  const t = ctx.currentTime; if (t - lastTick < 0.03) return; lastTick = t;
  burst(t, { f: 4000 + Math.random() * 3000, q: 1.5, d: 0.02, g: 0.05 + Math.random() * 0.05, pan });
}
let rakeT = 0;
export function rake(speed, pan = 0) {        // tines dragged over grass: scratchy noise grains
  if (!ok() || speed < 0.2) return;
  const t = ctx.currentTime; if (t - rakeT < 0.045) return; rakeT = t;
  const k = Math.min(1, speed / 4);
  burst(t, { f: 2200 + Math.random() * 2500, q: 0.8, a: 0.01, d: 0.06, g: 0.12 + k * 0.18, pan });
  if (Math.random() < 0.5) burst(t + 0.02, { f: 6000, q: 2, d: 0.02, g: 0.06 * k, pan });
}
let combo = 0, comboT = 0;
export function collect(n = 1, pan = 0) {     // leaves into the bag: crisp crunch + a rising little tick
  if (!ok()) return;
  const t = ctx.currentTime;
  combo = t - comboT < 0.6 ? Math.min(combo + 1, 24) : 0; comboT = t;
  burst(t, { f: 2500 + Math.random() * 1500, q: 1, d: 0.05, g: 0.18 + Math.min(n, 10) * 0.02, pan });
  tone(t, 880 * Math.pow(2, combo / 24), 900 * Math.pow(2, combo / 24), 0.08, 0.05, { type: 'triangle', pan });
}
export function sell(amount) {                // coins poured into a tin, then the till
  if (!ok()) return;
  const t = ctx.currentTime, n = Math.min(26, 4 + Math.log10(amount + 1) * 5 | 0);
  for (let i = 0; i < n; i++) {
    const tt = t + i * 0.035 + Math.random() * 0.03, f = 2400 + Math.random() * 2600;
    tone(tt, f, f * 0.995, 0.25, 0.05, { type: 'sine', pan: (Math.random() - 0.5) * 0.6 });
    tone(tt, f * 2.76, f * 2.75, 0.12, 0.02, { type: 'sine' });
    burst(tt, { f: 7000, q: 2, d: 0.015, g: 0.08 });
  }
  const te = t + n * 0.035 + 0.08;
  tone(te, 1568, 1568, 0.9, 0.09); tone(te, 2093, 2093, 0.9, 0.06); tone(te + 0.12, 2637, 2637, 1.0, 0.07);
}
export function plant() {                     // spade into soil, a turned clod, the sapling patted in
  if (!ok()) return;
  const t = ctx.currentTime;
  burst(t, { f: 700, q: 0.7, a: 0.005, d: 0.14, g: 0.6 }); tone(t, 110, 60, 0.12, 0.5);
  burst(t + 0.25, { f: 400, q: 0.6, a: 0.02, d: 0.25, g: 0.5, buf: brown });
  for (let i = 0; i < 6; i++) burst(t + 0.28 + Math.random() * 0.2, { f: 1500 + Math.random() * 2000, q: 1, d: 0.02, g: 0.12 });
  tone(t + 0.6, 90, 55, 0.08, 0.4); tone(t + 0.78, 90, 55, 0.08, 0.35);
}
export function digUp() {                     // roots tearing out
  if (!ok()) return;
  const t = ctx.currentTime;
  burst(t, { f: 600, q: 0.6, a: 0.005, d: 0.15, g: 0.6 });
  const f = burst(t + 0.15, { f: 250, q: 5, a: 0.1, d: 0.6, g: 0.5, buf: brown }); f.frequency.linearRampToValueAtTime(120, t + 0.75);
  for (let i = 0; i < 10; i++) burst(t + 0.2 + Math.random() * 0.5, { f: 900 + Math.random() * 3000, q: 1.2, d: 0.03, g: 0.18 });
}
export function buy() {                       // wooden counter knock + a bright chime
  if (!ok()) return;
  const t = ctx.currentTime;
  tone(t, 210, 160, 0.09, 0.5); burst(t, { f: 1200, q: 3, d: 0.04, g: 0.3 });
  [1047, 1319, 1568].forEach((f, i) => { tone(t + 0.06 + i * 0.07, f, f, 0.6, 0.08); tone(t + 0.06 + i * 0.07, f * 2, f * 2, 0.3, 0.02); });
}
export function nope() { if (ok()) { const t = ctx.currentTime; tone(t, 180, 150, 0.15, 0.25, { type: 'triangle' }); tone(t + 0.12, 150, 120, 0.2, 0.25, { type: 'triangle' }); } }
export function click() { if (ok()) { const t = ctx.currentTime; tone(t, 1800, 1500, 0.03, 0.08); burst(t, { f: 4000, q: 2, d: 0.01, g: 0.05 }); } }
export function blower(on) {                  // a leaf blower spinning up, then the leaves swept away
  if (!ok()) return;
  const t = ctx.currentTime;
  const f = burst(t, { f: 300, q: 1.2, a: 0.25, d: 1.2, g: 0.5 }); f.frequency.exponentialRampToValueAtTime(2200, t + 0.5);
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(240, t + 0.4);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.08, t + 0.2); e.gain.linearRampToValueAtTime(0, t + 1.3);
  o.connect(lp).connect(e).connect(sfxBus); o.start(t); o.stop(t + 1.4);
  void on;
}
export function gust() {                      // the breeze machine: a big gust through every tree
  if (!ok()) return;
  const t = ctx.currentTime;
  const f = burst(t, { f: 400, q: 0.5, a: 0.6, d: 1.6, g: 0.5, buf: brown }); f.frequency.linearRampToValueAtTime(900, t + 1);
  burst(t + 0.2, { f: 3500, q: 0.4, a: 0.5, d: 1.4, g: 0.25 });
}

// ---------- the roll ----------
export function reelTick(i) {                 // the reel's pawl clicking past each card
  if (!ok()) return;
  const t = ctx.currentTime;
  tone(t, 2200 + (i % 2) * 150, 1700, 0.025, 0.12, { type: 'triangle' }); burst(t, { f: 5000, q: 3, d: 0.008, g: 0.08 });
}
export function reveal(r, variant) {          // a chord that gets grander with rarity
  if (!ok()) return;
  const t = ctx.currentTime;
  const chords = [[67, 71, 74], [67, 71, 74, 79], [64, 67, 71, 76, 79], [62, 66, 69, 74, 78, 81], [60, 64, 67, 72, 76, 79, 84], [57, 61, 64, 69, 73, 76, 81, 85], [55, 59, 62, 67, 71, 74, 79, 83, 86]];
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  chords[r].forEach((m, i) => { pluckAt(t + i * (r >= 4 ? 0.07 : 0.04), m, 0.5, sfxBus); if (r >= 2) tone(t + i * 0.05, hz(m + 12), hz(m + 12), 1.4 + r * 0.2, 0.025, { type: 'sine' }); });
  if (r >= 3) for (let i = 0; i < 10 + r * 4; i++) { const f = 3000 + Math.random() * 5000; tone(t + 0.2 + Math.random() * (0.6 + r * 0.2), f, f, 0.18, 0.03); }   // sparkles
  if (r >= 4) { tone(t, 55, 40, 1.4, 0.6); burst(t, { f: 200, q: 0.5, type: 'lowpass', a: 0.01, d: 1.2, g: 0.6, buf: brown }); }       // boom for Legendary+
  if (variant === 'golden') [88, 91, 96].forEach((m, i) => tone(t + 0.5 + i * 0.12, hz(m), hz(m), 1.2, 0.05));
}

// ---------- music: fingerpicked steel-string guitar (Karplus-Strong) ----------
const plucks = new Map();
function pluckBuf(m) {
  if (plucks.has(m)) return plucks.get(m);
  const sr = ctx.sampleRate, f = 440 * Math.pow(2, (m - 69) / 12), N = Math.round(sr / f), len = Math.floor(sr * 3.2);
  const b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0), ring = new Float32Array(N);
  let lp = 0; for (let i = 0; i < N; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.55; ring[i] = lp; }   // a slightly soft pick
  const decay = 0.9962 + Math.min(0.0032, (72 - m) * 0.00008);
  let p = 0, prev = 0;
  for (let i = 0; i < len; i++) {
    const cur = ring[p], next = ring[(p + 1) % N];
    const v = (cur + next) * 0.5 * decay;
    ring[p] = v; d[i] = cur + 0.25 * (cur - prev); prev = cur;   // a touch of body brightness
    p = (p + 1) % N;
  }
  for (let i = 0; i < 400; i++) d[i] *= i / 400;   // no click at the start
  plucks.set(m, b); return b;
}
function pluckAt(t, m, v, dest = musicBus, pan = 0) {
  const s = ctx.createBufferSource(); s.buffer = pluckBuf(m);
  const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 220; body.gain.value = 5; body.Q.value = 1.2;   // the guitar's wooden body
  const g = ctx.createGain(); g.gain.value = v;
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  s.connect(body).connect(g).connect(p).connect(dest); s.start(t); s.stop(t + 3.2);
}
// G – Em – C – D, then Cadd9 – G/B – Am7 – D: open, sunny, unhurried
const PROG = [
  [43, 50, 55, 59, 62, 67], [40, 47, 52, 55, 59, 64], [48, 52, 55, 60, 64, 67], [50, 57, 62, 66, 69, 74],
  [48, 55, 60, 62, 64, 67], [47, 50, 55, 59, 62, 67], [45, 52, 55, 60, 64, 67], [50, 57, 62, 66, 69, 72],
];
let barT = 0, bar = 0;
function music() {
  // warm up the plucks we'll need
  for (const ch of PROG) for (const m of ch) pluckBuf(m);
  const BEAT = 60 / 74, BAR = BEAT * 4;
  barT = ctx.currentTime + 0.6;
  const go = () => {
    while (barT < ctx.currentTime + 1.5) {
      const ch = PROG[bar % PROG.length], sec = Math.floor(bar / 16) % 3;   // three moods that come round
      // Travis picking: thumb alternates bass strings on the beat, fingers fill the off-beats
      const pat = sec === 1 ? [0, 3, 1, 4, 0, 5, 1, 3] : [0, 4, 2, 3, 1, 5, 2, 4];
      for (let i = 0; i < 8; i++) {
        const s = pat[i], tt = barT + i * BEAT / 2 + (Math.random() - 0.5) * 0.012;
        const bass = s <= 1, m = ch[bass ? (i % 4 === 0 ? 0 : 1) : s];
        pluckAt(tt, m, (bass ? 0.36 : 0.22) * (0.85 + Math.random() * 0.3), musicBus, bass ? -0.1 : (s - 3) * 0.12);
      }
      // a lazy melody on top every other bar
      if (bar % 2 === 1 && sec !== 2) {
        const top = [ch[4], ch[5], ch[5] + 2, ch[4] + 3].map(m => m + 12);
        let tt = barT + BEAT * (0.5 + Math.floor(Math.random() * 2));
        for (let k = 0; k < 3; k++) { pluckAt(tt, top[Math.floor(Math.random() * top.length)], 0.17, musicBus, 0.25); tt += BEAT * (1 + Math.floor(Math.random() * 2)); }
      }
      barT += BAR; bar++;
    }
  };
  go(); setInterval(go, 300);
}

let peak = 0;
export function debugInfo() {
  if (!ctx) return 'no ctx';
  const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a);
  let r = 0, pk = 0; for (const v of a) { r += v * v; pk = Math.max(pk, Math.abs(v)); } peak = Math.max(peak * 0.9, pk);
  return `${ctx.state} rms=${Math.sqrt(r / a.length).toFixed(3)} peak=${peak.toFixed(2)}`;
}
