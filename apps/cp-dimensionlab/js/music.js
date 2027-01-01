// Procedural music. Every dimension gets its own song, built from its number:
//  negative → backwards swells and falling arpeggios, 0D → one unchanging note, fractals → Cantor rhythms,
//  1D/2D/3D… → one more instrument per dimension, ∞D → a Shepard tone that rises forever, −∞D → one that falls forever.
'use strict';
const MUS = { theme: null, step: 0, next: 0, muted: false, bus: null, shep: 0 };
try { MUS.muted = localStorage.getItem('dimlab.mute') === '1'; } catch (e) {}
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

function themeFor(n) {
  if (n == null || n === 'hub') return { kind: 'hub', bpm: 84, root: 60, scale: [0, 2, 4, 6, 7, 9, 11], prog: [0, 3, 5, 4], layers: 3 };
  if (n === Infinity) return { kind: 'shep', dir: 1, bpm: 96 };
  if (n === -Infinity) return { kind: 'shep', dir: -1, bpm: 70 };
  if (n < 0) return { kind: 'neg', bpm: 72 - Math.min(20, -n * 2), root: 57 + Math.max(-12, n), scale: [0, 1, 3, 5, 6, 8, 10], prog: [0, 5, 3, 6], arpLen: Math.min(8, -n + 1) };
  if (n === 0) return { kind: 'zero', bpm: 60, root: 69 };
  if (n % 1) return { kind: 'frac', bpm: 100, root: 62, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 3, 4], d: n };
  const scales = [[0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 9, 10], [0, 2, 4, 7, 9], [0, 2, 4, 6, 7, 9, 11]];
  return { kind: 'pos', n, bpm: Math.min(150, 82 + n * 6), root: 48 + (n % 5) * 2, scale: scales[n % 4], prog: [[0, 4, 5, 3], [0, 5, 3, 4], [0, 3, 4, 4], [5, 3, 0, 4]][n % 4], layers: n };
}
function music(n) {
  MUS.theme = themeFor(n); MUS.step = 0;
  if (AU.ctx) MUS.next = AU.ctx.currentTime + 0.15;
}
function setMuted(m) {
  MUS.muted = m; try { localStorage.setItem('dimlab.mute', m ? '1' : '0'); } catch (e) {}
  if (MUS.bus) MUS.bus.gain.setTargetAtTime(m ? 0 : 1, AU.ctx.currentTime, 0.1);
  toast(m ? 'Music off' : 'Music on', 'press M to switch');
}
addEventListener('keydown', e => { if (e.key === 'm' || e.key === 'M') setMuted(!MUS.muted); });

function bus() {
  if (!MUS.bus) {
    const a = AU.ctx; MUS.bus = a.createGain(); MUS.bus.gain.value = MUS.muted ? 0 : 1;
    // a simple feedback delay gives the lab its echo
    const dl = a.createDelay(1), fb = a.createGain(), wet = a.createGain();
    dl.delayTime.value = 0.33; fb.gain.value = 0.32; wet.gain.value = 0.28;
    MUS.bus.connect(AU.master); MUS.bus.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(AU.master);
  }
  return MUS.bus;
}
// one note: inst = 'pluck' | 'pad' | 'bass' | 'swell' (reversed envelope) | 'bell' | 'sine'
function note(midi, t, dur, inst, vol = 0.1, freq) {
  const a = AU.ctx, out = bus();
  const g = a.createGain(), f = a.createBiquadFilter(); f.type = 'lowpass';
  const hz = freq || mtof(midi);
  const types = { pluck: 'triangle', pad: 'sawtooth', bass: 'sawtooth', swell: 'sawtooth', bell: 'sine', sine: 'sine' };
  const oscs = [];
  const voices = inst === 'pad' || inst === 'swell' ? [-7, 7] : [0];
  for (const det of voices) { const o = a.createOscillator(); o.type = types[inst]; o.frequency.value = hz; o.detune.value = det; o.connect(f); oscs.push(o); }
  if (inst === 'bell') { const o = a.createOscillator(); o.type = 'sine'; o.frequency.value = hz * 2.76; const og = a.createGain(); og.gain.value = 0.3; o.connect(og); og.connect(f); oscs.push(o); }
  f.connect(g); g.connect(out);
  const gg = g.gain; gg.setValueAtTime(0.0001, t);
  if (inst === 'swell') {                       // backwards: fades in, then cuts off
    f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(2400, t + dur);
    gg.exponentialRampToValueAtTime(vol, t + dur * 0.92); gg.linearRampToValueAtTime(0.0001, t + dur);
  } else if (inst === 'pad') {
    f.frequency.value = 1100; gg.linearRampToValueAtTime(vol, t + dur * 0.3); gg.linearRampToValueAtTime(0.0001, t + dur);
  } else if (inst === 'bass') {
    f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(160, t + dur);
    gg.linearRampToValueAtTime(vol, t + 0.01); gg.exponentialRampToValueAtTime(0.0001, t + dur);
  } else {
    f.frequency.value = inst === 'pluck' ? 3200 : 6000;
    gg.linearRampToValueAtTime(vol, t + 0.005); gg.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  for (const o of oscs) { o.start(t); o.stop(t + dur + 0.05); }
}
function drum(kind, t, vol = 0.3) {
  const a = AU.ctx, out = bus(), g = a.createGain(); g.connect(out);
  if (kind === 'kick') {
    const o = a.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.connect(g); o.start(t); o.stop(t + 0.32);
  } else {
    if (!MUS.noise) { const b = a.createBuffer(1, a.sampleRate * 0.5, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; MUS.noise = b; }
    const s = a.createBufferSource(); s.buffer = MUS.noise; const f = a.createBiquadFilter();
    f.type = kind === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'hat' ? 7000 : 1800;
    const len = kind === 'hat' ? 0.05 : 0.16;
    g.gain.setValueAtTime(vol * (kind === 'hat' ? 0.35 : 0.6), t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f); f.connect(g); s.start(t); s.stop(t + len + 0.02);
  }
}
const deg = (th, d, oct = 0) => { const sc = th.scale, L = sc.length; const o = Math.floor(d / L); return th.root + sc[((d % L) + L) % L] + 12 * (o + oct); };
function cantorStep(i) { for (let k = 0; k < 4; k++) { if (i % 3 === 1) return false; i = Math.floor(i / 3); } return true; }

function playStep(th, s, t, sd) {             // s = 16th-note index, sd = length of a 16th
  const bar = Math.floor(s / 16), beat = s % 16, chord = th.prog ? th.prog[bar % th.prog.length] : 0;
  if (th.kind === 'hub') {
    if (beat === 0) [0, 2, 4].forEach(i => note(deg(th, chord + i, -1), t, sd * 16, 'pad', 0.035));
    if (beat % 2 === 0) note(deg(th, chord + [0, 2, 4, 6, 4, 2, 7, 4][(s / 2) % 8 | 0], 1), t, 0.4, 'pluck', 0.05);
    if (beat === 0 || beat === 8) note(deg(th, chord, -2), t, sd * 7, 'bass', 0.08);
    if (beat % 4 === 2) drum('hat', t, 0.2);
  } else if (th.kind === 'zero') {
    if (beat % 4 === 0) note(th.root, t, 1.2, 'bell', 0.07);          // nothing can change, so nothing changes
  } else if (th.kind === 'neg') {
    if (beat === 0) [0, 2, 4].forEach(i => note(deg(th, chord + i, -1), t, sd * 16, 'swell', 0.04));
    const L = th.arpLen;                                              // falling arpeggio, longer the more negative
    if (beat % 2 === 0) note(deg(th, chord + (L - 1 - (s / 2 % L | 0)) * 2 % 9, 1), t, sd * 3, 'swell', 0.035);
    if (beat === 0) note(deg(th, chord, -2), t, sd * 14, 'swell', 0.06);
  } else if (th.kind === 'frac') {
    if (cantorStep(s % 81)) note(deg(th, chord + [0, 4, 2, 6, 3][s % 5], 1), t, 0.25, 'pluck', 0.05);
    if (cantorStep(Math.floor(s / 3) % 81) && s % 3 === 0) note(deg(th, chord, -1), t, sd * 3, 'bass', 0.07);
    if (beat === 0) [0, 2, 4].forEach(i => note(deg(th, chord + i), t, sd * 16, 'pad', 0.02 + 0.01 * (th.d % 1)));
  } else if (th.kind === 'pos') {
    const n = th.layers;
    // 1D: one melody line
    const mel = [0, 2, 4, 2, 5, 4, 2, 1][(s / 2 | 0) % 8];
    if (beat % 2 === 0) note(deg(th, chord + mel, 1), t, sd * 2.5, n >= 4 ? 'pluck' : 'bell', 0.05);
    if (n >= 2 && (beat === 0 || beat === 6 || beat === 10)) note(deg(th, chord, -1), t, sd * 5, 'bass', 0.08);   // 2D: + bass
    if (n >= 3 && beat === 0) [0, 2, 4].forEach(i => note(deg(th, chord + i), t, sd * 16, 'pad', 0.025));         // 3D: + chords
    if (n >= 3) { if (beat % 8 === 0) drum('kick', t); if (beat % 8 === 4) drum('snare', t, 0.25); }
    if (n >= 4) { const L = n + 1; note(deg(th, chord + (s % L) * 2 % 7, 2), t, 0.12, 'pluck', 0.025); }          // 4D+: an arpeggio n+1 long
    if (n >= 5 && beat % 2 === 1) drum('hat', t, 0.16);
    if (n >= 8 && beat % 4 === 3) note(deg(th, chord + 4, 2), t, 0.5, 'bell', 0.03);
  } else if (th.kind === 'shep') {
    // Shepard tone: octave-spaced voices slide one step per beat; loudness is a bell curve over pitch, so it never ends
    if (beat % 4 === 0) {
      MUS.shep = (MUS.shep + th.dir + 12) % 12;
      for (let o = 0; o < 8; o++) {
        const m = 24 + MUS.shep + o * 12, x = (m - 66) / 22, amp = Math.exp(-x * x * 2.2) * 0.06;
        note(m, t, sd * 4.4, 'sine', amp);
      }
      if (MUS.shep % 4 === 0) [0, 7].forEach(i => note(48 + MUS.shep + i, t, sd * 16, 'pad', 0.015));
    }
  }
}
setInterval(() => {
  const a = AU.ctx, th = MUS.theme; if (!a || !th || paused) { if (a) MUS.next = a.currentTime + 0.1; return; }
  if (MUS.next < a.currentTime) MUS.next = a.currentTime + 0.05;
  const sd = 60 / th.bpm / 4;
  while (MUS.next < a.currentTime + 0.25) { playStep(th, MUS.step, MUS.next, sd); MUS.next += sd; MUS.step++; }
}, 60);
