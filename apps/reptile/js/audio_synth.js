// Reptile-Seek audio: synthesis primitives, master chain, reverb IR and every synthesized sound voice.
// Everything here takes the AudioContext as an argument so it works in a live AudioContext *and* an
// OfflineAudioContext (used by audio_lab.html to measure levels). No DOM, no globals.
//
// Voice signature: fn(ctx, out, t, ...args) -> duration in seconds (approx). `out` is any AudioNode input.

export const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
export const rr = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[(Math.random() * a.length) | 0];
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ------------------------------------------------------------------ cached buffers (per context)
const CACHE = new WeakMap();
function cache(ctx) { let c = CACHE.get(ctx); if (!c) CACHE.set(ctx, c = {}); return c; }

export function noiseBuf(ctx, kind = 'white') {
  const c = cache(ctx);
  if (c[kind]) return c[kind];
  const sr = ctx.sampleRate, len = sr * 2, b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
  if (kind === 'brown') {
    let y = 0;
    for (let i = 0; i < len; i++) { y = (y + 0.02 * (Math.random() * 2 - 1)) * 0.998; d[i] = y * 1.6; }
  } else for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return (c[kind] = b);
}

function shaperCurve(ctx, drive) {
  const c = cache(ctx), k = 'sh' + drive;
  if (c[k]) return c[k];
  const n = 1024, cu = new Float32Array(n), norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; cu[i] = Math.tanh(x * drive) / norm; }
  return (c[k] = cu);
}
export function shaper(ctx, drive = 3) { const w = ctx.createWaveShaper(); w.curve = shaperCurve(ctx, drive); w.oversample = '2x'; return w; }

// ------------------------------------------------------------------ primitives
// envelope gain: 0 -> peak (linear, a) -> hold -> exponential decay (d)
export function envGain(ctx, t, a, peak, d, hold = 0) {
  const g = ctx.createGain(), p = g.gain;
  peak = Math.max(peak, 0.00011);
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + a);
  if (hold > 0) p.setValueAtTime(peak, t + a + hold);
  p.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
  p.setValueAtTime(0, t + a + hold + d + 0.005);
  return g;
}

// oscillator voice. o: {type,f,f2,fT,fc:[[dt,f],..],a,d,hold,g,filter:{type,f,q},fm:{f,depth},am:{f,depth},drive}
export function tone(ctx, out, t, o) {
  const a = o.a ?? 0.005, d = o.d ?? 0.2, hold = o.hold || 0, end = t + a + hold + d + 0.02;
  const osc = ctx.createOscillator(); osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(o.f, t);
  if (o.fc) for (const [dt, f] of o.fc) osc.frequency.linearRampToValueAtTime(f, t + dt);
  else if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.fT ?? (a + hold + d)));
  if (o.detune) osc.detune.value = o.detune;
  const nodes = [osc];
  if (o.fm) { const m = ctx.createOscillator(), mg = ctx.createGain(); m.frequency.value = o.fm.f; mg.gain.value = o.fm.depth; m.connect(mg); mg.connect(osc.frequency); m.start(t); m.stop(end); }
  if (o.vib) { const m = ctx.createOscillator(), mg = ctx.createGain(); m.frequency.value = o.vib.f; mg.gain.value = o.vib.depth; m.connect(mg); mg.connect(osc.detune); m.start(t); m.stop(end); }
  let head = osc;
  if (o.drive) { const w = shaper(ctx, o.drive); head.connect(w); head = w; }
  if (o.filter) { const f = biq(ctx, o.filter.type || 'lowpass', o.filter.f, o.filter.q ?? 0.7); if (o.filter.f2) f.frequency.exponentialRampToValueAtTime(o.filter.f2, t + a + hold + d); head.connect(f); head = f; }
  if (o.am) { const g = amGain(ctx, t, end, o.am.f, o.am.depth, o.am.type); head.connect(g); head = g; }
  const g = envGain(ctx, t, a, o.g ?? 0.2, d, hold);
  head.connect(g); g.connect(out);
  osc.start(t); osc.stop(end);
  return a + hold + d;
}

// filtered noise burst. o: {a,d,hold,g,ft,f,f2,q,brown,hp,am:{f,depth}}
export function burst(ctx, out, t, o) {
  const a = o.a ?? 0.002, d = o.d ?? 0.05, hold = o.hold || 0, dur = a + hold + d, end = t + dur + 0.02;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf(ctx, o.brown ? 'brown' : 'white');
  if (o.rate) src.playbackRate.value = o.rate;
  const f = biq(ctx, o.ft || 'bandpass', o.f, o.q ?? 1);
  f.frequency.setValueAtTime(o.f, t);
  if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + (o.fT ?? dur));
  src.connect(f); let head = f;
  if (o.hp) { const h = biq(ctx, 'highpass', o.hp, 0.7); head.connect(h); head = h; }
  if (o.am) { const g = amGain(ctx, t, end, o.am.f, o.am.depth, o.am.type); head.connect(g); head = g; }
  const g = envGain(ctx, t, a, o.g ?? 0.1, d, hold);
  head.connect(g); g.connect(out);
  src.start(t, Math.random() * 1.5); src.stop(end);
  return dur;
}

export function biq(ctx, type, f, q = 0.7) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }

// gain node whose gain swings (1-depth) +- depth at rate f (amplitude modulation)
export function amGain(ctx, t, end, f, depth, type = 'sine') {
  const g = ctx.createGain(); g.gain.value = 1 - depth;
  const l = ctx.createOscillator(); l.type = type; l.frequency.value = f;
  const lg = ctx.createGain(); lg.gain.value = depth;
  l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(end);
  return g;
}

// n tiny random clicks spread over `spread` seconds (leaf litter crackle)
export function crackle(ctx, out, t, n, spread, fLo, fHi, g) {
  for (let i = 0; i < n; i++) burst(ctx, out, t + Math.random() * spread, { ft: 'bandpass', f: rr(fLo, fHi), q: 2.5, a: 0.0005, d: rr(0.004, 0.016), g: g * rr(0.35, 1) });
  return spread + 0.02;
}

// tuned percussion: marimba / kalimba / bell
export function mallet(ctx, out, t, f, g, kind = 'marimba', decay) {
  const dec = decay ?? clamp(1.5 - (f - 250) / 700, 0.35, 1.4);
  if (kind === 'kalimba') {
    tone(ctx, out, t, { f, a: 0.002, d: dec * 1.1, g });
    tone(ctx, out, t, { f: f * 2.01, a: 0.001, d: dec * 0.25, g: g * 0.1 });
    tone(ctx, out, t, { f: f * 6.1, a: 0.001, d: 0.05, g: g * 0.12 });
  } else if (kind === 'bell') {
    tone(ctx, out, t, { f, a: 0.003, d: dec * 1.6, g });
    tone(ctx, out, t, { f: f * 2.76, a: 0.002, d: dec * 0.6, g: g * 0.22 });
    tone(ctx, out, t, { f: f * 5.4, a: 0.001, d: dec * 0.2, g: g * 0.08 });
  } else {
    tone(ctx, out, t, { f, a: 0.003, d: dec, g });
    tone(ctx, out, t, { f: f * 3.93, a: 0.001, d: 0.09, g: g * 0.16 });
    tone(ctx, out, t, { f: f * 9.2, a: 0.0005, d: 0.02, g: g * 0.04 });
  }
  return dec * 1.6;
}

// ------------------------------------------------------------------ master chain + reverb
export function makeIR(ctx, secs = 2.6, pre = 0.018) {
  const sr = ctx.sampleRate, len = Math.floor(sr * secs), b = ctx.createBuffer(2, len, sr), p0 = Math.floor(pre * sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let y = 0;
    for (let i = p0; i < len; i++) {
      const tt = (i - p0) / sr, amp = Math.exp(-6.9 * tt / (secs * 0.85));
      const k = 0.55 * Math.exp(-tt * 2.2) + 0.06; // darkens over time (foliage absorbs highs)
      y += k * ((Math.random() * 2 - 1) - y);
      d[i] = y * amp * (tt < 0.05 ? tt / 0.05 * 0.7 + 0.3 : 1);
    }
    // a few early reflections (tree trunks)
    for (let r = 0; r < 7; r++) { const i = p0 + Math.floor(sr * rr(0.004, 0.07)); if (i < len) d[i] += rr(-0.5, 0.5); }
  }
  return b;
}

function softClipCurve() {
  const n = 2048, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 4 - 2, ax = Math.abs(x); // input range -2..2
    c[i] = Math.sign(x) * (ax < 0.6 ? ax : 0.6 + 0.34 * Math.tanh((ax - 0.6) / 0.34)); // ceiling 0.94
  }
  return c;
}

// buses -> master -> mute -> glue compressor -> limiter -> soft clip -> destination
export function buildMaster(ctx, dest = ctx.destination) {
  const G = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const ch = {};
  ch.master = G(0.8);
  ch.music = G(0.5); ch.amb = G(0.7); ch.sfx = G(0.8); ch.ui = G(0.8);
  ch.musicSend = G(0.5); ch.sfxSend = G(0.8); // reverb sends (follow their bus volumes)
  ch.revIn = G(1);
  ch.conv = ctx.createConvolver(); ch.conv.buffer = makeIR(ctx);
  ch.revOut = G(0.55);
  ch.revIn.connect(ch.conv); ch.conv.connect(ch.revOut); ch.revOut.connect(ch.master);
  ch.musicSend.connect(ch.revIn); ch.sfxSend.connect(ch.revIn);
  for (const b of [ch.music, ch.amb, ch.sfx, ch.ui]) b.connect(ch.master);
  ch.comp = ctx.createDynamicsCompressor();
  ch.comp.threshold.value = -16; ch.comp.knee.value = 12; ch.comp.ratio.value = 2.5; ch.comp.attack.value = 0.012; ch.comp.release.value = 0.3;
  ch.trim = G(0.5); // undo the compressor's automatic makeup gain (~+6 dB)
  ch.lim = ctx.createDynamicsCompressor();
  ch.lim.threshold.value = -8; ch.lim.knee.value = 0; ch.lim.ratio.value = 20; ch.lim.attack.value = 0.002; ch.lim.release.value = 0.12;
  ch.clip = ctx.createWaveShaper(); ch.clip.curve = softClipCurve();
  ch.out = G(0.5); // shaper reads curve(2x); curve spans -2..2, so this makes it identity below 0.6 (see note)
  ch.mute = G(1); // visibility mute (kept separate from the user's master volume)
  ch.master.connect(ch.mute); ch.mute.connect(ch.comp); ch.comp.connect(ch.trim); ch.trim.connect(ch.lim);
  ch.lim.connect(ch.out); ch.out.connect(ch.clip); ch.clip.connect(dest);
  ch.setVolumes = (v, now = ctx.currentTime, tc = 0.05) => {
    const set = (p, x) => p.setTargetAtTime(clamp(x, 0, 1), now, tc);
    if (v.master != null) set(ch.master.gain, v.master);
    if (v.music != null) { set(ch.music.gain, v.music); set(ch.musicSend.gain, v.music); }
    if (v.sfx != null) { set(ch.sfx.gain, v.sfx); set(ch.sfxSend.gain, v.sfx); set(ch.ui.gain, v.ui ?? v.sfx); }
    if (v.ambience != null) set(ch.amb.gain, v.ambience);
  };
  return ch;
}
// NOTE on the clip stage: a WaveShaperNode maps input -1..1 across the whole curve. Our curve is defined on
// -2..2, so input x reads curve(2x). ch.out = 0.5 makes curve(2*0.5*x) = curve(x): identity below 0.6, soft knee
// to a 0.94 ceiling above it. Anything over 2.0 (never happens after the limiter) is held at the ceiling.

// ================================================================== player / creature sounds
const SP = s => (s === 'anole' ? 'lizard' : s);

export function footstep(ctx, out, t, sp, size, surf, v = 1) {
  sp = SP(sp); const k = rr(0.85, 1.18);
  const big = sp === 'komodo' || size > 1.2;
  if (surf === 'water') {
    const s = clamp(size / 0.6, 0.05, 2.5);
    burst(ctx, out, t, { ft: 'bandpass', f: 2600 * k / (1 + s * 0.6), f2: 800 * k / (1 + s * 0.6), q: 1.4, a: 0.003, d: 0.05 + 0.1 * s, g: (0.07 + 0.06 * s) * v });
    tone(ctx, out, t + 0.01, { f: 700 * k / (1 + s), f2: 1300 * k / (1 + s), a: 0.002, d: 0.05, g: 0.04 * v * Math.min(1, s + 0.3) });
    return 0.3;
  }
  if (big) {
    tone(ctx, out, t, { f: 78 * k, f2: 44 * k, a: 0.006, d: 0.2, g: 0.18 * v });
    burst(ctx, out, t, { brown: true, ft: 'lowpass', f: 380 * k, q: 0.8, a: 0.004, d: 0.13, g: 0.25 * v });
    if (surf === 'leaves') crackle(ctx, out, t + 0.01, 7, 0.1, 1800, 4200, 0.05 * v);
    else if (surf === 'ground') crackle(ctx, out, t + 0.01, 3, 0.06, 1200, 2600, 0.025 * v);
    if (surf === 'rock' || surf === 'wood' || Math.random() < 0.4) {
      const n = surf === 'rock' ? 3 : 2;
      for (let i = 0; i < n; i++) burst(ctx, out, t + rr(0.02, 0.11), { ft: 'bandpass', f: rr(3000, 4800), q: 5, a: 0.0005, d: 0.012, g: (surf === 'rock' ? 0.045 : 0.03) * v });
    }
    if (surf === 'wood') tone(ctx, out, t, { type: 'triangle', f: 160 * k, f2: 120 * k, a: 0.003, d: 0.12, g: 0.09 * v });
    return 0.3;
  }
  if (sp === 'chameleon') { // slow, careful grip-and-rustle
    burst(ctx, out, t, { ft: 'bandpass', f: 2200 * k, q: 0.8, a: 0.025, hold: 0.03, d: 0.09, g: 0.045 * v });
    if (surf === 'leaves') crackle(ctx, out, t + 0.02, 3, 0.08, 2500, 5000, 0.03 * v);
    if (surf === 'wood') tone(ctx, out, t + 0.01, { f: 900 * k, a: 0.002, d: 0.035, g: 0.025 * v });
    if (surf === 'rock') burst(ctx, out, t + 0.01, { ft: 'bandpass', f: 4200, q: 4, a: 0.0005, d: 0.007, g: 0.03 * v });
    return 0.2;
  }
  if (sp === 'frog') { // soft sticky pad "tack"
    burst(ctx, out, t, { ft: 'lowpass', f: 2600 * k, q: 0.7, a: 0.001, d: 0.012, g: 0.14 * v });
    if (surf === 'leaves') burst(ctx, out, t + 0.004, { ft: 'bandpass', f: 5200 * k, q: 3, a: 0.0005, d: 0.006, g: 0.08 * v });
    return 0.05;
  }
  // anole: tiny leaf ticks
  const f = surf === 'ground' ? 2600 : surf === 'rock' ? 6000 : 4400;
  burst(ctx, out, t, { ft: 'bandpass', f: f * k, q: 1.3, a: 0.0008, d: 0.012, g: 0.12 * v });
  if (surf === 'leaves') crackle(ctx, out, t + 0.003, 2, 0.025, 3000, 6000, 0.07 * v);
  if (surf === 'wood') tone(ctx, out, t, { f: 1250 * k, a: 0.001, d: 0.02, g: 0.05 * v });
  return 0.05;
}

const sizeK = size => clamp(Math.log2(Math.max(size, 0.03) / 0.19), -1.6, 3.8); // anole 0, frog -1.5, cham 1.2, komodo 3.8

export function jump(ctx, out, t, sp, size) {
  sp = SP(sp); const s = sizeK(size), f = 1500 / Math.pow(1.35, s);
  if (sp === 'frog') burst(ctx, out, t, { ft: 'lowpass', f: 2200, a: 0.001, d: 0.01, g: 0.07 }); // push-off tick
  burst(ctx, out, t, { ft: 'bandpass', f: f * 0.5, f2: f * 1.5, q: 1.2, a: 0.03, d: 0.14 + 0.03 * s, g: 0.09 + 0.01 * Math.max(0, s) });
  if (sp === 'komodo') burst(ctx, out, t, { brown: true, ft: 'lowpass', f: 700, q: 1, a: 0.03, hold: 0.05, d: 0.2, g: 0.35 }); // grunt/huff
  return 0.3;
}

export function land(ctx, out, t, sp, size, surf, air = 0.3) {
  sp = SP(sp); const imp = clamp(air / 0.45, 0.35, 1.6);
  if (surf === 'water') return splashSynth(ctx, out, t, size, imp);
  footstep(ctx, out, t, sp, size, surf, 1.3 * Math.min(imp, 1.15));
  if (sp === 'frog') burst(ctx, out, t, { ft: 'lowpass', f: 1800, q: 1, a: 0.001, d: 0.04, g: 0.11 * imp }); // wet slap
  else if (sp === 'komodo') { tone(ctx, out, t, { f: 60, f2: 36, a: 0.005, d: 0.35, g: 0.3 * imp }); }
  else burst(ctx, out, t, { ft: 'lowpass', f: 1400 / (1 + sizeK(size) * 0.3), a: 0.002, d: 0.05, g: 0.1 * imp });
  return 0.4;
}

// small synthesized splash (used for footsteps/landings when no file wanted)
export function splashSynth(ctx, out, t, size, v = 1) {
  const s = clamp(size / 0.6, 0.1, 3);
  burst(ctx, out, t, { ft: 'bandpass', f: 1800 / (1 + s * 0.4), f2: 600, q: 0.8, a: 0.004, d: 0.15 + 0.15 * s, g: 0.08 * v * Math.sqrt(s) });
  for (let i = 0; i < 3; i++) tone(ctx, out, t + rr(0.02, 0.15), { f: rr(500, 1100) / Math.sqrt(s), f2: rr(1200, 2000) / Math.sqrt(s), a: 0.002, d: 0.04, g: 0.02 * v });
  return 0.4;
}

export function tongue(ctx, out, t, sp, size) {
  sp = SP(sp);
  if (sp === 'chameleon') { // ballistic "thwip" out and elastic recoil
    burst(ctx, out, t, { ft: 'bandpass', f: 700, f2: 5200, q: 2.2, a: 0.004, d: 0.07, g: 0.22 });
    tone(ctx, out, t, { f: 1600, f2: 320, a: 0.002, d: 0.07, g: 0.09 });
    burst(ctx, out, t + 0.26, { ft: 'bandpass', f: 4500, f2: 900, q: 2, a: 0.004, d: 0.08, g: 0.1 });
    return 0.4;
  }
  if (sp === 'komodo') return flick(ctx, out, t);
  burst(ctx, out, t, { ft: 'bandpass', f: 1400, f2: 6500, q: 2, a: 0.002, d: 0.04, g: 0.13 });
  tone(ctx, out, t, { f: 2400, f2: 700, a: 0.001, d: 0.04, g: 0.05 });
  return 0.15;
}

export function flick(ctx, out, t) { // komodo tongue flick: two faint wet flutters
  for (let i = 0; i < 3; i++) burst(ctx, out, t + i * 0.07, { ft: 'bandpass', f: rr(2500, 3500), q: 1.5, a: 0.004, d: 0.025, g: 0.035 });
  return 0.25;
}

export function bite(ctx, out, t, sp, size) { // lunge whoosh then jaw snap at +0.15 s
  sp = SP(sp); const s = sizeK(size), big = sp === 'komodo';
  burst(ctx, out, t, { ft: 'bandpass', f: big ? 350 : 900, f2: big ? 1100 : 2600, q: 1, a: 0.06, d: 0.08, g: big ? 0.1 : 0.03 });
  const ts = t + 0.15;
  burst(ctx, out, ts, { ft: 'bandpass', f: big ? 2600 : 4800, q: 2, a: 0.0005, d: big ? 0.03 : 0.015, g: big ? 0.28 : 0.09 });
  burst(ctx, out, ts + 0.008, { ft: 'bandpass', f: big ? 3400 : 6000, q: 3, a: 0.0005, d: 0.01, g: big ? 0.15 : 0.05 });
  tone(ctx, out, ts, { f: big ? 420 : 1500 / Math.pow(1.2, s), f2: big ? 140 : 600, a: 0.001, d: big ? 0.06 : 0.03, g: big ? 0.18 : 0.05 });
  if (big) tone(ctx, out, ts, { f: 110, f2: 55, a: 0.003, d: 0.12, g: 0.3 });
  return 0.35;
}

export function hiss(ctx, out, t, sp, size) {
  sp = SP(sp);
  if (sp === 'komodo') {
    burst(ctx, out, t, { ft: 'bandpass', f: 900, f2: 1400, q: 0.7, a: 0.25, d: 0.12, g: 0.04 }); // inhale
    const th = t + 0.42;
    burst(ctx, out, th, { ft: 'bandpass', f: 4200, f2: 2600, q: 0.55, a: 0.07, hold: 0.75, d: 0.5, g: 0.18 });
    burst(ctx, out, th, { brown: true, ft: 'lowpass', f: 550, q: 0.8, a: 0.1, hold: 0.6, d: 0.45, g: 0.3 }); // breath body
    tone(ctx, out, th + 0.05, { type: 'sawtooth', f: 68, f2: 58, a: 0.12, hold: 0.55, d: 0.35, g: 0.045, filter: { type: 'lowpass', f: 320, q: 1.5 }, am: { f: 23, depth: 0.45 } }); // throaty growl
    return 1.8;
  }
  // chameleon: small, short, higher
  burst(ctx, out, t, { ft: 'bandpass', f: 5200, f2: 4000, q: 0.8, a: 0.03, hold: 0.18, d: 0.22, g: 0.085 });
  burst(ctx, out, t, { ft: 'bandpass', f: 3000, q: 3, a: 0.0005, d: 0.01, g: 0.03 }); // mouth-open click
  return 0.5;
}

export function dewlap(ctx, out, t) { // anole display: soft skin flutters in time with the push-ups
  for (let i = 0; i < 3; i++) burst(ctx, out, t + 0.12 + i * 0.45, { ft: 'bandpass', f: rr(1600, 2100), q: 1, a: 0.012, d: 0.05, g: 0.055 });
  return 1.4;
}

// ================================================================== animal voices
const A = {};
A.macaw = (ctx, out, t, v) => {
  const reps = 1 + ((Math.random() * 2.4) | 0); let tt = t;
  for (let r = 0; r < reps; r++) {
    const k = rr(0.85, 1.15), dur = rr(0.3, 0.45);
    tone(ctx, out, tt, { type: 'sawtooth', f: 850 * k, fc: [[dur * 0.3, 1250 * k], [dur, 780 * k]], fm: { f: rr(110, 160), depth: 380 }, drive: 4, filter: { type: 'bandpass', f: 1700, q: 0.9 }, a: 0.02, hold: dur - 0.12, d: 0.1, g: 0.36 * v });
    burst(ctx, out, tt, { ft: 'bandpass', f: 2600, q: 1, a: 0.02, hold: dur - 0.12, d: 0.1, g: 0.07 * v });
    tt += dur + rr(0.15, 0.35);
  }
  return tt - t;
};
A.parrot = (ctx, out, t, v) => {
  const n = 2 + ((Math.random() * 4) | 0); let tt = t;
  for (let i = 0; i < n; i++) {
    const dur = rr(0.08, 0.22), f = rr(1400, 2600);
    if (Math.random() < 0.5) tone(ctx, out, tt, { f, fc: [[dur * 0.5, f * rr(1.1, 1.4)], [dur, f * rr(0.7, 1)]], a: 0.01, hold: dur - 0.05, d: 0.04, g: 0.18 * v, vib: { f: 30, depth: 60 } });
    else tone(ctx, out, tt, { type: 'sawtooth', f: f * 0.6, fc: [[dur, f * 0.5]], fm: { f: rr(140, 220), depth: 300 }, drive: 3, filter: { type: 'bandpass', f: 2200, q: 1 }, a: 0.01, hold: dur - 0.05, d: 0.05, g: 0.3 * v });
    tt += dur + rr(0.06, 0.2);
  }
  return tt - t;
};
A.toucan = (ctx, out, t, v) => { // keel-billed toucan: rhythmic frog-like creaking "krrek"
  const n = 3 + ((Math.random() * 4) | 0), f0 = rr(360, 460);
  for (let i = 0; i < n; i++) tone(ctx, out, t + i * rr(0.28, 0.34), { type: 'sawtooth', f: f0, f2: f0 * 1.12, a: 0.01, hold: 0.07, d: 0.06, g: 0.4 * v, filter: { type: 'bandpass', f: 950, q: 1.6 }, am: { f: 42, depth: 0.5, type: 'square' } });
  return n * 0.32;
};
A.hummingbird = (ctx, out, t, v) => {
  const dur = rr(0.9, 1.6), f = rr(42, 52);
  tone(ctx, out, t, { type: 'triangle', f, fc: [[dur * 0.4, f * 1.18], [dur, f * 0.95]], a: 0.25, hold: dur - 0.45, d: 0.25, g: 0.35 * v, filter: { type: 'lowpass', f: 420, q: 1 } });
  tone(ctx, out, t, { type: 'sawtooth', f: f * 2, fc: [[dur * 0.4, f * 2.36], [dur, f * 1.9]], a: 0.25, hold: dur - 0.45, d: 0.25, g: 0.06 * v, filter: { type: 'bandpass', f: 1200, q: 0.8 } });
  const c = 2 + ((Math.random() * 3) | 0);
  for (let i = 0; i < c; i++) tone(ctx, out, t + rr(0.1, dur), { f: rr(6000, 7500), f2: rr(4500, 5500), a: 0.001, d: 0.03, g: 0.07 * v });
  return dur + 0.2;
};
A.monkey = (ctx, out, t, v) => {
  const n = 5 + ((Math.random() * 5) | 0); let tt = t, gap = 0.38;
  for (let i = 0; i < n; i++) {
    const f = 300 * Math.pow(1.09, i) * rr(0.95, 1.05), last = i >= n - 1 && Math.random() < 0.6;
    if (last) tone(ctx, out, tt, { type: 'sawtooth', f: f * 2.2, fc: [[0.1, f * 2.8], [0.35, f * 2]], a: 0.02, hold: 0.2, d: 0.12, g: 0.22 * v, drive: 2, filter: { type: 'bandpass', f: 1500, q: 1 }, vib: { f: 9, depth: 40 } });
    else {
      tone(ctx, out, tt, { type: 'triangle', f, fc: [[0.08, f * 1.14], [0.2, f * 0.92]], a: 0.03, hold: 0.05, d: 0.13, g: 0.4 * v, filter: { type: 'lowpass', f: 1100, q: 2 } });
      burst(ctx, out, tt, { ft: 'bandpass', f: 700, q: 1, a: 0.03, d: 0.12, g: 0.03 * v });
    }
    tt += gap; gap = Math.max(0.17, gap * 0.88);
  }
  return tt - t + 0.3;
};
A.boar = (ctx, out, t, v) => {
  const n = 2 + ((Math.random() * 3) | 0); let tt = t;
  for (let i = 0; i < n; i++) {
    const d = rr(0.12, 0.25), f = rr(90, 125);
    tone(ctx, out, tt, { type: 'sawtooth', f, f2: f * 0.75, a: 0.02, hold: d * 0.5, d: d * 0.6, g: 0.28 * v, filter: { type: 'lowpass', f: 520, q: 3 }, am: { f: rr(24, 32), depth: 0.4 } });
    burst(ctx, out, tt, { brown: true, ft: 'lowpass', f: 800, a: 0.02, hold: d * 0.4, d: d * 0.5, g: 0.2 * v });
    tt += d + rr(0.15, 0.4);
  }
  return tt - t;
};
A.deer = (ctx, out, t, v) => { // muntjac "barking deer"
  const n = Math.random() < 0.4 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const tt = t + i * rr(0.7, 1.1);
    tone(ctx, out, tt, { type: 'sawtooth', f: rr(480, 560), f2: 280, fT: 0.13, a: 0.005, hold: 0.04, d: 0.13, g: 0.45 * v, filter: { type: 'bandpass', f: 1100, q: 1.1 }, drive: 2 });
    burst(ctx, out, tt, { ft: 'bandpass', f: 1500, q: 0.8, a: 0.004, d: 0.1, g: 0.12 * v });
  }
  return n * 0.9;
};
A.owl = (ctx, out, t, v) => {
  const pat = Math.random() < 0.5 ? [0, 0.75, 1.0, 1.65] : [0, 0.55];
  const f0 = rr(340, 400);
  for (const dt of pat) {
    tone(ctx, out, t + dt, { f: f0, f2: f0 * 0.9, a: 0.06, hold: 0.14, d: 0.22, g: 0.35 * v, filter: { type: 'lowpass', f: 900 } });
    tone(ctx, out, t + dt, { f: f0 * 2, f2: f0 * 1.8, a: 0.06, hold: 0.1, d: 0.15, g: 0.03 * v });
    burst(ctx, out, t + dt, { ft: 'bandpass', f: 450, q: 1, a: 0.06, hold: 0.1, d: 0.15, g: 0.02 * v });
  }
  return pat[pat.length - 1] + 0.5;
};
A.woodpecker = (ctx, out, t, v) => {
  const n = 14 + ((Math.random() * 9) | 0), k = rr(0.85, 1.2); let tt = t, iv = rr(0.042, 0.052);
  for (let i = 0; i < n; i++) {
    const amp = (1 - i / n * 0.6) * v;
    burst(ctx, out, tt, { ft: 'bandpass', f: 1100 * k, q: 5, a: 0.0005, d: 0.018, g: 0.9 * amp });
    tone(ctx, out, tt, { f: 620 * k, a: 0.0008, d: 0.025, g: 0.24 * amp });
    tt += iv; iv *= 1.012;
  }
  return tt - t + 0.1;
};
A.cicada = (ctx, out, t, v) => {
  const hold = rr(1.5, 3.2), f = rr(3900, 4700);
  burst(ctx, out, t, { ft: 'bandpass', f: f * 0.85, f2: f, fT: 0.8, q: 7, a: 0.8, hold, d: 1.2, g: 0.55 * v, am: { f: rr(120, 170), depth: 0.5 } });
  burst(ctx, out, t, { ft: 'bandpass', f: f * 1.9, q: 6, a: 0.8, hold, d: 1.2, g: 0.15 * v, am: { f: 6, depth: 0.3 } });
  return 2 + hold;
};
A.tortoise = (ctx, out, t, v) => burst(ctx, out, t, { brown: true, ft: 'lowpass', f: 300, a: 0.12, d: 0.3, g: 0.1 * v });
A.snake = (ctx, out, t, v) => burst(ctx, out, t, { ft: 'bandpass', f: 4800, f2: 4000, q: 0.55, a: 0.05, hold: rr(0.4, 0.9), d: 0.3, g: 0.22 * v, hp: 1800 });
A.squirrel = (ctx, out, t, v) => {
  const n = 10 + ((Math.random() * 10) | 0), r = rr(12, 16), k = rr(0.9, 1.1);
  for (let i = 0; i < n; i++) tone(ctx, out, t + i / r + rr(0, 0.01), { type: 'triangle', f: 3600 * k * (1 - i / n * 0.25), f2: 2500 * k, a: 0.002, d: 0.03, g: 0.23 * v, filter: { type: 'bandpass', f: 3000, q: 1.5 } });
  return n / r + 0.1;
};
A.junglefowl = (ctx, out, t, v) => {
  if (Math.random() < 0.55) { // crow: 4 syllables, shorter and shriller than a farm rooster
    const k = rr(0.92, 1.08), syl = [[0, 0.11, 620, 720], [0.16, 0.13, 900, 1020], [0.34, 0.36, 1080, 920], [0.76, 0.22, 920, 560]];
    for (const [dt, d, f1, f2] of syl) {
      tone(ctx, out, t + dt, { type: 'sawtooth', f: f1 * k, fc: [[d * 0.4, Math.max(f1, f2) * k * 1.04], [d, f2 * k]], a: 0.015, hold: d - 0.04, d: 0.05, g: 0.32 * v, drive: 2.5, filter: { type: 'bandpass', f: 1500, q: 0.8 }, fm: { f: 32, depth: 25 } });
    }
    return 1.1;
  }
  const n = 3 + ((Math.random() * 3) | 0);
  for (let i = 0; i < n; i++) tone(ctx, out, t + i * rr(0.18, 0.26), { type: 'sawtooth', f: 330, f2: 250, a: 0.005, d: 0.07, g: 0.35 * v, filter: { type: 'bandpass', f: 800, q: 1.5 } });
  return n * 0.25;
};
A.bat = (ctx, out, t, v) => {
  const n = 6 + ((Math.random() * 7) | 0); let tt = t;
  for (let i = 0; i < n; i++) { tone(ctx, out, tt, { f: rr(10000, 12000), f2: 8500, a: 0.0008, d: 0.006, g: 0.06 * v }); tt += rr(0.05, 0.09); }
  if (Math.random() < 0.5) tone(ctx, out, tt, { f: 7000, f2: 8600, a: 0.003, d: 0.04, g: 0.04 * v });
  return tt - t + 0.1;
};
A.gecko = (ctx, out, t, v) => {
  const n = 5 + ((Math.random() * 4) | 0); let tt = t, iv = 0.12;
  for (let i = 0; i < n; i++) { tone(ctx, out, tt, { type: 'triangle', f: rr(2350, 2600), f2: 2100, a: 0.003, d: 0.04, g: 0.2 * v, filter: { type: 'bandpass', f: 2500, q: 2.5 } }); tt += iv; iv *= 1.08; }
  return tt - t;
};
A.crab = (ctx, out, t, v) => {
  const n = 3 + ((Math.random() * 6) | 0); let tt = t;
  for (let i = 0; i < n; i++) { burst(ctx, out, tt, { ft: 'bandpass', f: rr(2500, 3800), q: 6, a: 0.0003, d: 0.008, g: 0.25 * v }); tt += rr(0.05, 0.25); }
  return tt - t;
};
A.tapir = (ctx, out, t, v) => {
  const n = Math.random() < 0.4 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const tt = t + i * 0.75, f = rr(2100, 2400);
    tone(ctx, out, tt, { f, fc: [[0.15, f * 1.22], [0.5, f * 0.9]], a: 0.03, hold: 0.32, d: 0.15, g: 0.16 * v, vib: { f: 7, depth: 25 } });
    tone(ctx, out, tt, { f: f * 2, fc: [[0.15, f * 2.44], [0.5, f * 1.8]], a: 0.03, hold: 0.3, d: 0.12, g: 0.025 * v });
  }
  return n * 0.75;
};
A.iguana = (ctx, out, t, v) => burst(ctx, out, t, { ft: 'bandpass', f: 1800, q: 0.8, a: 0.1, d: 0.2, g: 0.04 * v }); // only a leaf rustle
export const ANIMALS = A;

// ================================================================== UI sounds (non-spatial)
export function ui(ctx, out, t, kind) {
  switch (kind) {
    case 'hover': return tone(ctx, out, t, { f: 1900, a: 0.002, d: 0.025, g: 0.035 });
    case 'click':
      tone(ctx, out, t, { f: 1150, f2: 900, a: 0.002, d: 0.045, g: 0.12 });
      return burst(ctx, out, t, { ft: 'bandpass', f: 4000, q: 2, a: 0.0005, d: 0.006, g: 0.03 });
    case 'select': mallet(ctx, out, t, mtof(81), 0.14, 'marimba', 0.4); mallet(ctx, out, t + 0.07, mtof(88), 0.12, 'marimba', 0.4); return 0.6;
    case 'start': [74, 77, 79, 81, 84, 86].forEach((m, i) => mallet(ctx, out, t + i * 0.085, mtof(m), 0.13, 'kalimba', 0.9)); return 1.4;
    case 'warn': // two soft-edged triangle tones: urgent, not harsh
      tone(ctx, out, t, { type: 'triangle', f: 880, a: 0.012, hold: 0.08, d: 0.1, g: 0.2, filter: { type: 'lowpass', f: 2600 } });
      tone(ctx, out, t + 0.19, { type: 'triangle', f: 698.5, a: 0.012, hold: 0.08, d: 0.14, g: 0.2, filter: { type: 'lowpass', f: 2600 } });
      return 0.45;
    case 'shrink':
      burst(ctx, out, t, { ft: 'lowpass', f: 1600, f2: 110, q: 3, a: 0.45, hold: 0.5, d: 1.6, g: 0.28 });
      burst(ctx, out, t, { brown: true, ft: 'lowpass', f: 300, a: 0.5, hold: 0.6, d: 1.4, g: 0.5 });
      tone(ctx, out, t + 0.1, { f: 92, f2: 34, fT: 2.2, a: 0.3, hold: 0.7, d: 1.3, g: 0.2 });
      return 2.6;
    case 'pickup': mallet(ctx, out, t, mtof(86), 0.13, 'bell', 0.5); mallet(ctx, out, t + 0.07, mtof(91), 0.11, 'bell', 0.6); tone(ctx, out, t + 0.07, { f: mtof(103), a: 0.002, d: 0.3, g: 0.02 }); return 0.9;
    case 'win':
      [74, 78, 81, 86].forEach((m, i) => mallet(ctx, out, t + i * 0.12, mtof(m), 0.13, 'marimba', 0.8));
      [62, 74, 78, 81, 86].forEach(m => mallet(ctx, out, t + 0.55, mtof(m), 0.05, 'bell', 1.6));
      return 2.8;
    case 'lose':
      [69, 65, 62].forEach((m, i) => mallet(ctx, out, t + i * 0.28, mtof(m), 0.14, 'marimba', 1.0));
      tone(ctx, out, t + 0.56, { type: 'triangle', f: mtof(38), a: 0.05, d: 1.5, g: 0.22 });
      return 2.2;
    case 'join': mallet(ctx, out, t, mtof(72), 0.11, 'bell', 0.7); mallet(ctx, out, t + 0.11, mtof(79), 0.11, 'bell', 0.9); return 1.2;
    case 'chat': tone(ctx, out, t, { f: 600, f2: 900, a: 0.004, d: 0.07, g: 0.09 }); tone(ctx, out, t + 0.07, { f: 1200, a: 0.003, d: 0.09, g: 0.06 }); return 0.25;
  }
  return 0;
}
