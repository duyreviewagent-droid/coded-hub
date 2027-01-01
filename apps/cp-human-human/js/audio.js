// HUMAN — all sound is made live with Web Audio (no files):
// shoe-on-concrete footsteps (heel + roll + toe scuff), breathing that follows how hard you've worked,
// clothes rustling with the arm swing, the hum of a big empty room, and a slow generative piano score.
let meter = null, ctx = null, master, sfxBus, musicBus, reverb, roomBus, comp;
let noiseBuf = null, brownBuf = null;
let breathF, breathG, clothF, clothG, roomG, started = false, paused = false;
const S = { music: 0.7, sfx: 1 };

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
// a big, bare hall: early reflections then a long dark tail
function makeHall(seconds) {
  const sr = ctx.sampleRate, len = sr * seconds, b = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2.1) * (t < 0.012 ? t / 0.012 : 1) * 0.6;
    }
    for (let k = 0; k < 14; k++) {
      const at = Math.floor((0.011 + Math.random() * 0.07) * sr), g = (Math.random() < 0.5 ? -1 : 1) * (0.5 - k * 0.025);
      for (let j = 0; j < 40; j++) d[at + j] += g * Math.exp(-j / 8);
    }
    let lp = 0;   // darker tail: walls swallow the highs
    for (let i = 0; i < len; i++) { const a = 0.5 - 0.42 * Math.min(1, i / len * 3); lp += (d[i] - lp) * a; d[i] = lp; }
  }
  return b;
}

export function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  const wake = () => { if (ctx.state !== 'running') ctx.resume(); };   // e.g. after the Mac sleeps
  addEventListener('keydown', wake); addEventListener('pointerdown', wake);
  master = ctx.createGain(); master.gain.value = 0.95;
  comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.25;
  const makeup = ctx.createGain(); makeup.gain.value = 2.4;   // the first mix sat around -38 dB: far too quiet
  const limit = ctx.createDynamicsCompressor();   // brick-wall-ish limiter: nothing ever clips
  limit.threshold.value = -2; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.08;
  master.connect(comp).connect(makeup).connect(limit).connect(ctx.destination);
  meter = ctx.createAnalyser(); meter.fftSize = 2048; limit.connect(meter);
  reverb = ctx.createConvolver(); reverb.buffer = makeHall(3.4);
  const rv = ctx.createGain(); rv.gain.value = 0.55; reverb.connect(rv).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = S.sfx; sfxBus.connect(master);
  roomBus = ctx.createGain(); roomBus.gain.value = 0.34; sfxBus.connect(roomBus).connect(reverb);
  musicBus = ctx.createGain(); musicBus.gain.value = S.music * 1.6; musicBus.connect(master);
  const ms = ctx.createGain(); ms.gain.value = 0.7; musicBus.connect(ms).connect(reverb);
  noiseBuf = makeNoise(4, false); brownBuf = makeNoise(4, true);
  // recorded shoe-on-concrete footsteps (Kenney, CC0); the synth steps stand in until they load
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
const loop = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random(); return s; };

export function start() {
  if (started || !ctx) return; started = true;
  // breathing: shaped noise through a mouth/throat-like band
  const bs = loop(noiseBuf);
  breathF = ctx.createBiquadFilter(); breathF.type = 'bandpass'; breathF.frequency.value = 900; breathF.Q.value = 0.8;
  const bl = ctx.createBiquadFilter(); bl.type = 'lowpass'; bl.frequency.value = 2600;
  breathG = ctx.createGain(); breathG.gain.value = 0;
  bs.connect(breathF).connect(bl).connect(breathG).connect(sfxBus); bs.start();
  // clothes: soft high rustle
  const cs = loop(noiseBuf);
  clothF = ctx.createBiquadFilter(); clothF.type = 'bandpass'; clothF.frequency.value = 3200; clothF.Q.value = 0.6;
  clothG = ctx.createGain(); clothG.gain.value = 0;
  cs.connect(clothF).connect(clothG).connect(sfxBus); cs.start();
  // room tone
  const rs = loop(brownBuf);
  const rl = ctx.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 180;
  roomG = ctx.createGain(); roomG.gain.value = 0.1;
  rs.connect(rl).connect(roomG).connect(sfxBus); rs.start();
  music();
}

export function setMusic(v) { S.music = v; if (musicBus) musicBus.gain.setTargetAtTime(v * 1.6, ctx.currentTime, 0.3); }
export function setSfx(v) { S.sfx = v; if (sfxBus) sfxBus.gain.setTargetAtTime(v, ctx.currentTime, 0.1); }
export function pause(p) {
  paused = p; if (!ctx) return;
  master.gain.setTargetAtTime(p ? 0.25 : 0.95, ctx.currentTime, 0.15);
  if (breathG) { breathG.gain.setTargetAtTime(0, ctx.currentTime, 0.05); clothG.gain.setTargetAtTime(0, ctx.currentTime, 0.05); }
}

// one noise burst through a filter with an envelope
function burst(t, { f = 1000, q = 1, type = 'bandpass', a = 0.002, d = 0.05, g = 0.5, pan = 0, dest = sfxBus }) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  s.connect(fl).connect(e).connect(p).connect(dest);
  s.start(t, Math.random() * 3); s.stop(t + a + d + 0.05);
}
function thump(t, f0, f1, d, g, pan = 0) {
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.003); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  o.connect(e).connect(p).connect(sfxBus); o.start(t); o.stop(t + d + 0.02);
}

// a sneaker on a hard floor: heel strike (body thud + click), the foot rolling, then a toe scuff on push-off
export function step({ speed = 1.4, run = 0, sneak = 0, side = 0, pan = 0, soft = false }) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.005, r = () => 0.85 + Math.random() * 0.3;
  const loud = 2.4 * (0.35 + Math.min(speed, 5) * 0.12 + run * 0.25) * (1 - sneak * 0.65) * (soft ? 0.55 : 1) * r();
  const tone = (1 + run * 0.35) * r();
  if (stepBufs) {
    // the real recording carries the step; a soft low thud under it gives the body's weight
    recorded(t, { gain: loud * 0.75, rate: (0.92 + run * 0.12) * (0.94 + Math.random() * 0.12) * (soft ? 0.9 : 1), pan, lp: sneak > 0.5 ? 2500 : 16000 });
    thump(t, 95 * tone, 45, 0.08, loud * 0.28, pan);
    return;
  }
  thump(t, 110 * tone, 45, 0.07 + run * 0.02, loud * 0.55, pan);
  burst(t, { f: 1700 * tone, q: 1.4, d: 0.025 + run * 0.01, g: loud * 0.5, pan });
  burst(t, { f: 420 * tone, q: 0.9, d: 0.06, g: loud * 0.35, pan });
  const roll = (run ? 0.045 : 0.085 + sneak * 0.06) * r();
  burst(t + roll, { f: 2600 * tone, q: 0.8, a: 0.008, d: 0.04, g: loud * 0.18, pan });
  if (Math.random() < 0.35 + run * 0.3) burst(t + roll + 0.03, { f: 5200 * r(), q: 2.5, a: 0.004, d: 0.03, g: loud * 0.06, pan });   // rubber squeak-scuff
}
// push-off: shoe scuff + a short breath out
export function jump(run = 0) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.003;
  burst(t, { f: 2400, q: 0.9, a: 0.004, d: 0.06, g: 0.5 + run * 0.3 });
  thump(t, 90, 50, 0.06, 0.5);
  burst(t + 0.02, { f: 750, q: 0.9, a: 0.02, d: 0.16, g: 0.22 + run * 0.1 });      // "hup"
  burst(t + 0.03, { f: 2800, q: 0.5, a: 0.04, d: 0.25, g: 0.25 });                 // clothes
}
// both feet come down, harder the further you fell; knees and clothes take it
export function land(impact = 3, run = 0) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.003, k = Math.min(1.6, impact / 3);
  for (const [dt, pan] of [[0, -0.12], [0.028 + Math.random() * 0.02, 0.12]]) {
    if (stepBufs) recorded(t + dt, { gain: 1.0 * k, rate: 0.82 + Math.random() * 0.08, pan });
    thump(t + dt, 120, 42, 0.11, 1.0 * k, pan);
    burst(t + dt, { f: 1500, q: 1.2, d: 0.035, g: 0.9 * k, pan });
    burst(t + dt, { f: 380, q: 0.8, d: 0.09, g: 0.7 * k, pan });
  }
  burst(t + 0.05, { f: 3000, q: 0.5, a: 0.03, d: 0.3, g: 0.3 * k });
  burst(t + 0.06, { f: 650, q: 0.9, a: 0.015, d: 0.18, g: 0.2 * k });               // breath knocked out
}
export function cloth(amount) {
  if (!ctx || paused) return;
  burst(ctx.currentTime, { f: 2800, q: 0.5, a: 0.06, d: 0.35, g: 0.35 * amount });
}

// called every frame: breathing + clothing follow the body
let breathPh = 0, lastT = 0;
export function body({ speed, run, exertion, phase, sneak }) {
  if (!ctx || !breathG || paused) return;
  const now = ctx.currentTime, dt = Math.min(0.1, now - lastT || 0.016); lastT = now;
  const rate = 0.23 + exertion * 0.62;                       // breaths per second
  breathPh = (breathPh + dt * rate) % 1;
  // inhale (0 – 0.42) is softer and brighter, exhale (0.45 – 0.9) is louder and lower
  let env, f;
  if (breathPh < 0.42) { env = Math.sin(breathPh / 0.42 * Math.PI) * 0.6; f = 1400; }
  else if (breathPh < 0.9) { env = Math.sin((breathPh - 0.42) / 0.48 * Math.PI); f = 750; }
  else { env = 0; f = 900; }
  const level = (0.012 + exertion * exertion * 0.3) * (1 - sneak * 0.5);
  breathG.gain.setTargetAtTime(env * level, now, 0.05);
  breathF.frequency.setTargetAtTime(f + exertion * 300, now, 0.08);
  // arms swing twice a stride
  const swing = Math.abs(Math.sin(phase * Math.PI * 2));
  clothG.gain.setTargetAtTime(Math.min(speed, 5) * (0.018 + run * 0.016) * (0.3 + swing * 0.7), now, 0.04);
  roomG.gain.setTargetAtTime(0.1, now, 1);
}

// ---------- music: slow, warm, generative piano over a soft pad ----------
const CHORDS = [   // D major-ish, lots of space: Dmaj9, Bm11, Gmaj7#11, Aadd9 / Em9
  [50, 57, 62, 64, 66, 69], [47, 54, 59, 62, 64, 66], [43, 50, 54, 57, 61, 62], [45, 52, 57, 59, 61, 64],
  [50, 57, 62, 64, 66, 69], [52, 59, 62, 66, 67, 71], [43, 50, 57, 59, 62, 66], [45, 52, 57, 61, 64, 69],
];
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
function piano(t, m, v) {
  const f = hz(m), out = ctx.createGain();
  out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(v, t + 0.006);
  out.gain.exponentialRampToValueAtTime(v * 0.35, t + 0.5); out.gain.exponentialRampToValueAtTime(0.0001, t + 4.5 + (72 - m) * 0.05);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(9000, f * 9), t); lp.frequency.exponentialRampToValueAtTime(f * 2.2, t + 2.5);
  const parts = [[1, 1], [2, 0.42], [3, 0.16], [4, 0.09], [5.02, 0.04]];
  for (const [h, a] of parts) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * h * (1 + (h - 1) * 0.0006); o.detune.value = (Math.random() - 0.5) * 4;
    const g = ctx.createGain(); g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(a * 0.02 + 0.0001, t + 3 / h);
    o.connect(g).connect(lp); o.start(t); o.stop(t + 6);
  }
  // hammer
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; const hf = ctx.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = f * 4; hf.Q.value = 1.5;
  const hg = ctx.createGain(); hg.gain.setValueAtTime(v * 0.05, t); hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  s.connect(hf).connect(hg).connect(musicBus); s.start(t, Math.random()); s.stop(t + 0.05);
  const p = ctx.createStereoPanner(); p.pan.value = (m - 62) / 30;
  lp.connect(out).connect(p).connect(musicBus);
}
function pad(t, notes, dur) {
  for (const m of notes.slice(0, 4)) {
    const f = hz(m + 12);
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 0.3;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.012, t + dur * 0.4); g.gain.linearRampToValueAtTime(0, t + dur + 1.5);
      o.connect(lp).connect(g).connect(musicBus); o.start(t); o.stop(t + dur + 1.6);
    }
  }
}
let barT = 0, bar = 0;
function music() {
  const BAR = 4.8;
  barT = ctx.currentTime + 0.5;
  const tick = () => {
    while (barT < ctx.currentTime + 1.2) {
      const ch = CHORDS[bar % CHORDS.length];
      pad(barT, ch, BAR);
      piano(barT, ch[0] - 12, 0.16);
      piano(barT + 0.02, ch[0], 0.1);
      // a sparse melody: a few notes per bar, chosen from the chord's upper voices
      const n = 2 + Math.floor(Math.random() * 3);
      let tt = barT + 0.6 + Math.random() * 0.5;
      for (let i = 0; i < n && tt < barT + BAR - 0.3; i++) {
        const top = ch.slice(2);
        piano(tt, top[Math.floor(Math.random() * top.length)] + (Math.random() < 0.4 ? 12 : 0), 0.07 + Math.random() * 0.05);
        tt += [0.6, 0.9, 1.2, 1.5][Math.floor(Math.random() * 4)];
      }
      barT += BAR; bar++;
    }
  };
  tick(); setInterval(tick, 300);
}

// debug: audio state + output level (shown with ?dbg=1)
let peak = 0;
export function debugInfo() {
  if (!ctx) return 'no ctx';
  const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a);
  let r = 0, pk = 0; for (const v of a) { r += v * v; pk = Math.max(pk, Math.abs(v)); } peak = Math.max(peak * 0.9, pk);
  return `${ctx.state} t=${ctx.currentTime.toFixed(1)} sr=${ctx.sampleRate} rms=${Math.sqrt(r / a.length).toFixed(3)} peak=${peak.toFixed(2)} started=${started} steps=${stepBufs ? stepBufs.length : 0}`;
}
