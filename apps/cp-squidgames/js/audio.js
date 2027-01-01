// All sound is made here: synthesized music (original tunes) and SFX through a hall reverb, plus recorded
// voice clips (the announcer, and the doll's chant).
let ctx = null, master, musicBus, sfxBus, voiceBus, verb, verbSend, dry;
const clips = {};
export const A = { muted: false, musicVol: 0.55, sfxVol: 0.9 };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
  master.connect(comp); comp.connect(ctx.destination);
  verb = ctx.createConvolver(); verb.buffer = impulse(2.6, 2.4);
  const vg = ctx.createGain(); vg.gain.value = 0.32; verb.connect(vg); vg.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = A.musicVol;
  sfxBus = ctx.createGain(); sfxBus.gain.value = A.sfxVol;
  voiceBus = ctx.createGain(); voiceBus.gain.value = 1.0;
  for (const b of [musicBus, sfxBus, voiceBus]) { b.connect(master); }
  verbSend = ctx.createGain(); verbSend.gain.value = 1; verbSend.connect(verb);
  const ms = ctx.createGain(); ms.gain.value = 0.5; musicBus.connect(ms); ms.connect(verb);
  const vs = ctx.createGain(); vs.gain.value = 0.25; voiceBus.connect(vs); vs.connect(verb);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  setInterval(tick, 50);
}
export const now = () => ctx ? ctx.currentTime : 0;
export function setMuted(m) { A.muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05); }
function impulse(sec, decay) {
  const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay) * (i < 200 ? i / 200 : 1); }
  return b;
}
let noiseBuf;
function noise(t, dur, { f = 1000, q = 1, type = 'bandpass', g = 0.3, a = 0.002, out = sfxBus, rev = 0.2, f2, pan = 0 } = {}) {
  if (!ctx) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  s.connect(fl); fl.connect(e);
  const p = ctx.createStereoPanner(); p.pan.value = pan; e.connect(p); p.connect(out);
  if (rev) { const r = ctx.createGain(); r.gain.value = rev; p.connect(r); r.connect(verbSend); }
  s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function tone(t, freq, dur, { type = 'sine', g = 0.2, a = 0.005, out = sfxBus, f2, rev = 0.2, lp, detune = 0, pan = 0, release } = {}) {
  if (!ctx) return;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a);
  e.gain.exponentialRampToValueAtTime(0.0008, t + (release || dur));
  let n = o;
  if (lp) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); n = fl; }
  n.connect(e);
  const p = ctx.createStereoPanner(); p.pan.value = pan; e.connect(p); p.connect(out);
  if (rev) { const r = ctx.createGain(); r.gain.value = rev; p.connect(r); r.connect(verbSend); }
  o.start(t); o.stop(t + (release || dur) + 0.05);
}

// ---------------- voice clips ----------------
async function load(path) {
  if (clips[path] !== undefined) return clips[path];
  clips[path] = null;
  try { const r = await fetch(path); const b = await r.arrayBuffer(); clips[path] = await ctx.decodeAudioData(b); } catch (e) { clips[path] = null; }
  return clips[path];
}
export function preload(keys) { if (ctx) keys.forEach(k => load(k)); }
let voiceEnd = 0;
/** queue announcer lines (keys from tools/phrases.json). resolves when the last one ends */
export async function say(...keys) {
  if (!ctx) return;
  let t = Math.max(ctx.currentTime + 0.05, voiceEnd);
  for (const k of keys) {
    const b = await load(`voice/p/${k}.mp3`);
    if (!b) continue;
    t = Math.max(t, ctx.currentTime + 0.02);
    // announcer is a PA: band-limited, a touch of slapback
    const s = ctx.createBufferSource(); s.buffer = b;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 220;
    const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2400; pk.gain.value = 4;
    const g = ctx.createGain(); g.gain.value = 1.1;
    s.connect(hp); hp.connect(pk); pk.connect(g); g.connect(voiceBus);
    duck(t, b.duration);
    s.start(t); t += b.duration + 0.25;
  }
  voiceEnd = t;
  return new Promise(r => setTimeout(r, Math.max(0, (t - ctx.currentTime) * 1000)));
}
export function voiceBusy() { return ctx && voiceEnd > ctx.currentTime; }
function duck(t, d) { musicBus.gain.setTargetAtTime(A.musicVol * 0.35, t, 0.1); musicBus.gain.setTargetAtTime(A.musicVol, t + d, 0.4); }
const CHANTS = [95, 150, 220, 300, 380];
export function preloadChants() { CHANTS.forEach(r => load(`voice/k/chant${r}.m4a`)); }
/** the doll's chant. speed 0 (slow) .. 4 (very fast). returns duration in seconds */
export function chant(speed, rate = 1, pos = null) {
  const b = clips[`voice/k/chant${CHANTS[speed]}.m4a`];
  if (!ctx || !b) return 2.2 / rate;
  const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate * 1.08;
  // a big speaker on the doll: lots of hall
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 160;
  const g = ctx.createGain(); g.gain.value = 1.25;
  s.connect(hp); hp.connect(g); g.connect(voiceBus);
  const r = ctx.createGain(); r.gain.value = 0.9; g.connect(r); r.connect(verbSend);
  s.start();
  return b.duration / (rate * 1.08);
}

// ---------------- SFX ----------------
export const sfx = {
  click() { const t = now(); tone(t, 900, 0.05, { type: 'triangle', g: 0.12, rev: 0 }); },
  hover() { const t = now(); tone(t, 1500, 0.03, { g: 0.04, rev: 0 }); },
  step(sand = true, g = 0.1, pan = 0) { const t = now(); noise(t, 0.09, { f: sand ? 900 : 2200, q: 0.8, g, pan, rev: 0.05 }); noise(t, 0.05, { f: 220, q: 1, g: g * 0.8, type: 'lowpass', pan, rev: 0 }); },
  turn() { // the doll's head: servo whine + clunk
    const t = now();
    tone(t, 110, 0.55, { type: 'sawtooth', g: 0.08, f2: 180, lp: 900 }); tone(t, 220, 0.55, { type: 'square', g: 0.03, f2: 260, lp: 1200 });
    noise(t + 0.5, 0.25, { f: 160, q: 2, g: 0.6, type: 'lowpass', rev: 0.6 }); tone(t + 0.5, 70, 0.3, { g: 0.4, f2: 45 });
  },
  scan() { const t = now(); for (let i = 0; i < 3; i++) tone(t + i * 0.12, 2200, 0.06, { type: 'square', g: 0.05, lp: 4000 }); },
  zap(pan = 0) { // the doll's laser tag (no gunshots)
    const t = now();
    tone(t, 2400, 0.25, { type: 'sawtooth', g: 0.12, f2: 300, lp: 5000, pan, rev: 0.5 });
    tone(t, 1200, 0.3, { type: 'sine', g: 0.15, f2: 180, pan, rev: 0.4 });
    noise(t, 0.12, { f: 3000, q: 2, g: 0.15, pan });
  },
  thud(g = 0.5, pan = 0) { const t = now(); tone(t, 90, 0.35, { g, f2: 40, pan, rev: 0.3 }); noise(t, 0.3, { f: 400, type: 'lowpass', g: g * 0.6, pan, rev: 0.3 }); noise(t + 0.02, 0.6, { f: 1200, q: 0.5, g: g * 0.15, pan, rev: 0.2 }); },
  gasp() { const t = now(); for (let i = 0; i < 6; i++) noise(t + Math.random() * 0.15, 0.4 + Math.random() * 0.3, { f: 700 + Math.random() * 900, q: 4, g: 0.05, a: 0.06, rev: 0.6, pan: Math.random() * 2 - 1 }); },
  scream() { const t = now(); for (let i = 0; i < 4; i++) { const f = 500 + Math.random() * 400; tone(t + Math.random() * 0.2, f, 0.8, { type: 'sawtooth', g: 0.025, f2: f * 0.8, lp: 2200, a: 0.08, rev: 0.7, pan: Math.random() * 2 - 1 }); } },
  buzzer() { const t = now(); tone(t, 140, 1.2, { type: 'sawtooth', g: 0.18, lp: 1800, rev: 0.5 }); tone(t, 147, 1.2, { type: 'square', g: 0.08, lp: 1400 }); },
  bell() { const t = now(); for (const [f, g] of [[880, 0.2], [1760, 0.08], [2640, 0.05]]) tone(t, f, 2, { g, rev: 0.6 }); },
  beep(hi) { const t = now(); tone(t, hi ? 1320 : 880, 0.12, { type: 'square', g: 0.07, lp: 3000 }); },
  scratch(g = 0.05) { const t = now(); noise(t, 0.06, { f: 3500 + Math.random() * 2000, q: 3, g, rev: 0 }); },
  crack() { const t = now(); noise(t, 0.08, { f: 2500, q: 1, g: 0.5 }); tone(t, 900, 0.05, { type: 'square', g: 0.12, f2: 300 }); noise(t + 0.03, 0.25, { f: 900, q: 2, g: 0.2 }); },
  snap() { const t = now(); noise(t, 0.05, { f: 4000, q: 0.8, g: 0.35 }); tone(t, 1800, 0.04, { type: 'triangle', g: 0.1, f2: 600 }); },
  pop() { const t = now(); tone(t, 600, 0.12, { g: 0.25, f2: 1400 }); noise(t, 0.05, { f: 3000, g: 0.1 }); },
  glass() { // a pane shattering
    const t = now();
    noise(t, 0.4, { f: 5000, q: 0.7, g: 0.6, rev: 0.6 });
    for (let i = 0; i < 26; i++) tone(t + Math.random() * 0.6, 2500 + Math.random() * 5500, 0.08 + Math.random() * 0.25, { g: 0.04 + Math.random() * 0.05, rev: 0.6, pan: Math.random() * 2 - 1 });
    tone(t, 120, 0.3, { g: 0.3, f2: 50 });
  },
  tink() { const t = now(); tone(t, 3800, 0.4, { g: 0.06, rev: 0.6 }); tone(t, 5200, 0.25, { g: 0.03, rev: 0.6 }); },
  land() { const t = now(); tone(t, 120, 0.15, { g: 0.3, f2: 60 }); noise(t, 0.12, { f: 600, type: 'lowpass', g: 0.3 }); for (let i = 0; i < 3; i++) tone(t, 1800 + i * 900, 0.5, { g: 0.03, rev: 0.6 }); },
  whoosh(d = 1.2) { const t = now(); noise(t, d, { f: 300, f2: 2400, q: 1.2, g: 0.25, a: 0.2, rev: 0.3 }); },
  net() { const t = now(); tone(t, 80, 0.5, { g: 0.4, f2: 50 }); noise(t, 0.5, { f: 500, q: 1, g: 0.25, rev: 0.4 }); for (let i = 0; i < 6; i++) tone(t + i * 0.05, 300 - i * 20, 0.2, { type: 'triangle', g: 0.06 }); },
  splash() { const t = now(); noise(t, 1.2, { f: 1200, q: 0.5, g: 0.5, a: 0.01, rev: 0.6 }); noise(t, 0.4, { f: 300, type: 'lowpass', g: 0.5 }); },
  creak() { const t = now(); const f = 180 + Math.random() * 80; tone(t, f, 0.4, { type: 'sawtooth', g: 0.05, f2: f * 1.3, lp: 1500, rev: 0.4 }); },
  grunt(pan = 0) { const t = now(); const f = 110 + Math.random() * 60; tone(t, f, 0.22, { type: 'sawtooth', g: 0.06, f2: f * 0.8, lp: 900, pan, rev: 0.4 }); noise(t, 0.2, { f: 700, q: 3, g: 0.05, pan }); },
  heave() { const t = now(); tone(t, 60, 0.25, { g: 0.6, f2: 38 }); noise(t, 0.08, { f: 800, q: 1, g: 0.2 }); },
  marble() { const t = now(); for (let i = 0; i < 1 + Math.random() * 3; i++) { const f = 2600 + Math.random() * 2400; tone(t + i * 0.04 + Math.random() * 0.03, f, 0.18, { g: 0.06, rev: 0.4 }); } },
  rattle(n = 6) { const t = now(); for (let i = 0; i < n; i++) tone(t + Math.random() * 0.4, 2400 + Math.random() * 3000, 0.1, { g: 0.04, rev: 0.3 }); },
  win() { const t = now(); [523, 659, 784, 1047].forEach((f, i) => { tone(t + i * 0.12, f, 0.8, { type: 'triangle', g: 0.12, out: musicBus }); tone(t + i * 0.12, f * 2, 0.5, { g: 0.03, out: musicBus }); }); },
  lose() { const t = now(); [392, 370, 349, 262].forEach((f, i) => tone(t + i * 0.3, f, 0.9, { type: 'sawtooth', g: 0.06, lp: 1400, out: musicBus })); },
  coins() { const t = now(); for (let i = 0; i < 14; i++) tone(t + i * 0.05 + Math.random() * 0.03, 2000 + Math.random() * 2500, 0.3, { g: 0.05, rev: 0.5 }); },
  tick() { const t = now(); tone(t, 2000, 0.03, { type: 'square', g: 0.04, lp: 5000, rev: 0 }); },
  thump() { const t = now(); tone(t, 55, 0.4, { g: 0.6, f2: 35 }); noise(t, 0.2, { f: 180, type: 'lowpass', g: 0.4 }); },
  crowd(g = 0.04, d = 2) { const t = now(); for (let i = 0; i < 10; i++) noise(t + Math.random() * 0.4, d * (0.6 + Math.random() * 0.4), { f: 400 + Math.random() * 1400, q: 5, g, a: 0.2, rev: 0.6, pan: Math.random() * 2 - 1 }); },
};

// ---------------- music ----------------
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const hz = n => { const m = /^([A-G])(#|b)?(-?\d)$/.exec(n); const s = NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); return 440 * Math.pow(2, (s + (+m[3] + 1) * 12 - 69) / 12); };
const parse = s => s.replace(/\|/g, ' ').trim().split(/\s+/).map(tk => { const [n, b] = tk.split(':'); return [n, +b]; });

const INST = {
  recorder(t, f, d, v = 1) {
    const g = 0.09 * v, o = ctx.createOscillator(), o2 = ctx.createOscillator(); o.type = 'sine'; o2.type = 'triangle';
    o.frequency.value = f; o2.frequency.value = f * 2;
    const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 5.2; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.4, d)); vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.detune);
    const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.03); e.gain.setValueAtTime(g, t + d * 0.85); e.gain.linearRampToValueAtTime(0, t + d * 0.98);
    const e2 = ctx.createGain(); e2.gain.value = 0.12; o2.connect(e2); e2.connect(e);
    o.connect(e); e.connect(musicBus);
    [o, o2, vib].forEach(x => { x.start(t); x.stop(t + d + 0.05); });
    noise(t, 0.08, { f: f * 2, q: 2, g: 0.02 * v, out: musicBus, rev: 0 });
  },
  marimba(t, f, d, v = 1) { tone(t, f, 0.5, { g: 0.12 * v, out: musicBus, rev: 0 }); tone(t, f * 4, 0.08, { g: 0.03 * v, out: musicBus, rev: 0 }); },
  piano(t, f, d, v = 1) { tone(t, f, Math.max(0.6, d * 1.4), { type: 'triangle', g: 0.07 * v, out: musicBus, rev: 0, a: 0.004 }); tone(t, f * 2.002, Math.max(0.4, d), { g: 0.025 * v, out: musicBus, rev: 0 }); tone(t, f * 3.01, 0.2, { g: 0.01 * v, out: musicBus, rev: 0 }); },
  strings(t, f, d, v = 1) {
    const e = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800 + f; lp.Q.value = 0.5;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.035 * v, t + Math.min(0.25, d * 0.4)); e.gain.setValueAtTime(0.035 * v, t + d * 0.8); e.gain.linearRampToValueAtTime(0, t + d * 1.05);
    for (const dt of [-9, 0, 8]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = dt; o.connect(lp); o.start(t); o.stop(t + d * 1.1); }
    lp.connect(e); e.connect(musicBus);
  },
  brass(t, f, d, v = 1) {
    const e = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(1600 + f * 2, t + 0.06); lp.frequency.linearRampToValueAtTime(900 + f, t + d);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.06 * v, t + 0.04); e.gain.setValueAtTime(0.05 * v, t + d * 0.8); e.gain.linearRampToValueAtTime(0, t + d);
    for (const dt of [-5, 5]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = dt; o.connect(lp); o.start(t); o.stop(t + d + 0.05); }
    lp.connect(e); e.connect(musicBus);
  },
  bass(t, f, d, v = 1) { tone(t, f, d * 0.95, { type: 'triangle', g: 0.16 * v, out: musicBus, rev: 0 }); tone(t, f * 2, d * 0.5, { type: 'square', g: 0.012 * v, out: musicBus, rev: 0, lp: 600 }); },
  snare(t, f, d, v = 1) { noise(t, 0.16, { f: 1800, q: 0.7, g: 0.12 * v, out: musicBus, rev: 0 }); tone(t, 190, 0.08, { g: 0.06 * v, out: musicBus, rev: 0, f2: 150 }); },
  roll(t, f, d, v = 1) { for (let i = 0; i < d * 8; i++) noise(t + i / 16 * (60 / bpm) * 2, 0.08, { f: 1800, q: 0.7, g: (0.04 + 0.05 * i / (d * 8)) * v, out: musicBus, rev: 0 }); },
  kick(t, f, d, v = 1) { tone(t, 120, 0.25, { g: 0.35 * v, f2: 42, out: musicBus, rev: 0 }); },
  taiko(t, f, d, v = 1) { tone(t, 95, 0.6, { g: 0.45 * v, f2: 50, out: musicBus, rev: 0 }); noise(t, 0.12, { f: 300, type: 'lowpass', g: 0.3 * v, out: musicBus, rev: 0 }); },
  tick(t, f, d, v = 1) { tone(t, 2600, 0.025, { type: 'square', g: 0.025 * v, out: musicBus, rev: 0, lp: 6000 }); },
  hand(t, f, d, v = 1) { noise(t, 0.09, { f: f > 300 ? 1100 : 350, q: 1.5, g: 0.14 * v, out: musicBus, rev: 0 }); tone(t, f > 300 ? 300 : 160, 0.1, { g: 0.07 * v, out: musicBus, rev: 0, f2: 120 }); },
  pulse(t, f, d, v = 1) { tone(t, f, d * 0.9, { type: 'sawtooth', g: 0.035 * v, out: musicBus, rev: 0, lp: 500 + f }); },
};
const SONGS = {
  title: { bpm: 100, tracks: [
    ['recorder', 'D5:1 F5:.5 G5:.5 A5:1 A5:1 | G5:.5 F5:.5 E5:.5 F5:.5 D5:2 | C5:1 D5:.5 E5:.5 F5:1 A5:1 | G5:3 r:1 | A5:1 C6:.5 A5:.5 G5:1 F5:1 | E5:.5 F5:.5 G5:.5 E5:.5 C5:2 | D5:1 F5:.5 E5:.5 D5:.5 C5:.5 A4:1 | D5:3 r:1'],
    ['marimba', 'D4:.5 A4:.5 D5:.5 A4:.5 D4:.5 A4:.5 D5:.5 A4:.5 | D4:.5 A4:.5 D5:.5 A4:.5 D4:.5 A4:.5 D5:.5 A4:.5 | F4:.5 C5:.5 F5:.5 C5:.5 F4:.5 C5:.5 F5:.5 C5:.5 | C4:.5 G4:.5 C5:.5 G4:.5 C4:.5 G4:.5 C5:.5 G4:.5 | F4:.5 C5:.5 F5:.5 C5:.5 F4:.5 C5:.5 F5:.5 C5:.5 | C4:.5 G4:.5 C5:.5 G4:.5 C4:.5 G4:.5 C5:.5 G4:.5 | Bb3:.5 F4:.5 Bb4:.5 F4:.5 A3:.5 E4:.5 A4:.5 E4:.5 | D4:.5 A4:.5 D5:.5 A4:.5 D4:.5 A4:.5 D5:.5 A4:.5', 0.8],
    ['bass', 'D2:2 D2:2 | D2:2 A1:2 | F2:2 F2:2 | C2:2 C2:2 | F2:2 F2:2 | C2:2 C2:2 | Bb1:2 A1:2 | D2:4'],
    ['hand', 'C3:1 C5:.5 C5:.5 C3:1 C5:1'],
  ] },
  tension: { bpm: 96, tracks: [
    ['pulse', 'A2:.5 A2:.5 A3:.5 A2:.5 A2:.5 A2:.5 G3:.5 A2:.5 | A2:.5 A2:.5 A3:.5 A2:.5 A2:.5 A2:.5 C4:.5 A2:.5 | F2:.5 F2:.5 F3:.5 F2:.5 F2:.5 F2:.5 E3:.5 F2:.5 | E2:.5 E2:.5 E3:.5 E2:.5 E2:.5 G#2:.5 B2:.5 E3:.5'],
    ['strings', 'A4:4 | C5:4 | A4:4 | G#4:4 | E5:4 | D5:2 C5:2 | F5:4 | E5:4', 0.8],
    ['tick', 'x:1'],
    ['kick', 'x:1 r:1 x:1 r:.5 x:.5'],
    ['bass', 'A1:4 | A1:4 | F1:4 | E1:4'],
  ] },
  waltz: { bpm: 138, tracks: [
    ['piano', 'B4:2 D5:1 | G5:2 F#5:1 | E5:2 C5:1 | D5:3 | B4:2 D5:1 | G5:2 B5:1 | A5:1 G5:1 E5:1 | D5:3 | C5:2 E5:1 | A5:2 G5:1 | F#5:1 E5:1 D5:1 | B4:3 | C5:2 A4:1 | D5:2 F#5:1 | G5:3 | r:3'],
    ['piano', 'G2:1 B3:1 D4:1 | E2:1 G3:1 B3:1 | C3:1 E3:1 G3:1 | D3:1 F#3:1 C4:1 | G2:1 B3:1 D4:1 | B2:1 D4:1 G4:1 | A2:1 C4:1 E4:1 | D3:1 F#3:1 A3:1 | C3:1 E3:1 G3:1 | A2:1 C4:1 E4:1 | D3:1 F#3:1 A3:1 | B2:1 D3:1 F#3:1 | A2:1 C4:1 E4:1 | D3:1 F#3:1 C4:1 | G2:1 B3:1 D4:1 | G2:3', 0.7],
    ['strings', 'G3:6 | C4:3 D4:3 | G3:6 | D4:3 F#4:3 | C4:6 | D4:3 B3:3 | A3:3 D4:3 | G3:6', 0.6],
  ] },
  march: { bpm: 116, tracks: [
    ['brass', 'A4:.75 A4:.25 D5:1 D5:.5 E5:.5 F5:1 | E5:.75 E5:.25 C5:1 A4:2 | Bb4:.75 Bb4:.25 D5:1 G5:1 F5:1 | E5:.5 D5:.5 C#5:.5 E5:.5 A4:2 | A4:.75 A4:.25 D5:1 D5:.5 E5:.5 F5:1 | G5:.75 F5:.25 E5:1 C5:2 | Bb4:1 G4:.5 Bb4:.5 A4:1 C#5:1 | D5:3 r:1'],
    ['snare', 'x:.5 x:.25 x:.25 x:.5 x:.5 x:.5 x:.25 x:.25 x:1', 0.9],
    ['kick', 'x:1 x:1 x:1 x:1'],
    ['bass', 'D2:1 A1:1 D2:1 A1:1 | A1:1 E2:1 A1:1 E2:1 | G1:1 D2:1 G1:1 D2:1 | A1:1 E2:1 A1:1 C#2:1'],
  ] },
  final: { bpm: 100, tracks: [
    ['taiko', 'x:1 x:.5 x:.5 x:1 r:.5 x:.5 | x:1 r:1 x:.75 x:.25 x:1'],
    ['brass', 'D3:2 F3:1 G3:1 | A3:3 G3:.5 F3:.5 | E3:2 F3:1 E3:1 | D3:4 | D3:2 F3:1 A3:1 | C4:3 Bb3:.5 A3:.5 | G3:1 F3:1 E3:1 C#3:1 | D3:4', 0.9],
    ['strings', 'D4:2 D4:2 | E4:2 F4:2 | G4:2 A4:2 | D4:4', 0.6],
    ['tick', 'x:.5', 0.6],
  ] },
  mingle: { bpm: 168, tracks: [
    ['marimba', 'G5:1 E5:1 G5:1 | C6:2 B5:1 | A5:1 G5:1 E5:1 | G5:3 | F5:1 D5:1 F5:1 | B5:2 A5:1 | G5:1 F5:1 D5:1 | E5:3 | G5:1 E5:1 G5:1 | C6:2 D6:1 | E6:1 D6:1 C6:1 | A5:3 | F5:1 A5:1 G5:1 | F5:1 E5:1 D5:1 | C5:3 | r:3', 1.1],
    ['piano', 'C3:1 G3:1 E4:1 | C3:1 G3:1 E4:1 | F3:1 C4:1 A4:1 | C3:1 G3:1 E4:1 | G2:1 D3:1 B3:1 | G2:1 D3:1 B3:1 | G2:1 F3:1 B3:1 | C3:1 G3:1 E4:1 | C3:1 G3:1 E4:1 | A2:1 E3:1 C4:1 | F3:1 C4:1 A4:1 | F3:1 C4:1 A4:1 | D3:1 A3:1 F4:1 | G2:1 D3:1 B3:1 | C3:1 G3:1 E4:1 | C3:3', 0.7],
    ['hand', 'C3:1 C5:1 C5:1', 0.6],
  ] },
  bridge: { bpm: 72, tracks: [
    ['strings', 'D3:4 | Eb3:4 | D3:4 | C#3:4', 0.9],
    ['strings', 'A3:4 | Bb3:4 | A3:4 | G3:4', 0.7],
    ['piano', 'r:2 D6:1 r:1 | r:3 Eb6:1 | r:2 A5:1 r:1 | r:4', 0.6],
    ['kick', 'x:2 r:2'],
    ['tick', 'x:1', 0.6],
  ] },
};
let cur = null, bpm = 100, startT = 0, schedUntil = 0;
export function music(name, fade = 0.6) {
  if (!ctx) return;
  if (cur && cur.name === name) return;
  const g = musicBus.gain;
  if (!name) { cur = null; return; }
  const s = SONGS[name]; bpm = s.bpm;
  cur = { name, s, tracks: s.tracks.map(([inst, str, v]) => { const ev = parse(str); const len = ev.reduce((a, e) => a + e[1], 0); return { inst, ev, len, v: v ?? 1 }; }) };
  startT = ctx.currentTime + 0.1; schedUntil = startT;
  g.cancelScheduledValues(ctx.currentTime); g.setValueAtTime(0, ctx.currentTime); g.linearRampToValueAtTime(A.musicVol, ctx.currentTime + fade);
}
export function stopMusic() { cur = null; }
function tick() {
  if (!cur || A.muted && false) return;
  const ahead = ctx.currentTime + 0.25, spb = 60 / bpm;
  if (schedUntil >= ahead) return;
  const from = (schedUntil - startT) / spb, to = (ahead - startT) / spb;
  for (const tr of cur.tracks) {
    const loopStart = Math.floor(from / tr.len) * tr.len;
    for (let base = loopStart; base < to; base += tr.len) {
      let b = base;
      for (const [n, d] of tr.ev) {
        if (b >= from && b < to && n !== 'r') {
          const f = n === 'x' ? 0 : hz(n);
          INST[tr.inst](startT + b * spb, f, d * spb, tr.v);
        }
        b += d;
      }
    }
  }
  schedUntil = ahead;
}
/** play any recorded clip (e.g. the Korean numbers in Mingle) through the PA */
export async function clip(path, gain = 1.3) {
  if (!ctx) return 0;
  const b = await load(path); if (!b) return 0;
  const s = ctx.createBufferSource(); s.buffer = b;
  const g = ctx.createGain(); g.gain.value = gain; s.connect(g); g.connect(voiceBus);
  const r = ctx.createGain(); r.gain.value = 0.6; g.connect(r); r.connect(verbSend);
  s.start(); return b.duration;
}
