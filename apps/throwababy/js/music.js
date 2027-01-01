// Throw_A_Baby_Simulator — the radio. Three original stations played live: synthesized drums and bass under the
// real grand-piano samples (sounds/piano, via audio.js MUSIC.note). Quieter on foot, full volume in a car.
//   STROLLER FM     — lo-fi hip-hop, swung, dusty
//   DIAPER DROP 101 — funky house
//   LULLABY TRAP    — half-time trap with a music-box hook and gliding 808s
import { AUDIO as A, MUSIC } from './audio.js';

const STATIONS = [
  { name: 'STROLLER FM', tag: 'lo-fi beats to burp to', bpm: 84, swing: 0.18, root: 50, prog: [[0, 3, 7, 10], [5, 8, 12, 15], [-2, 2, 5, 9], [3, 7, 10, 14]],
    kick: [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hat: [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0], bass: [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0], keys: 'lofi' },
  { name: 'DIAPER DROP 101', tag: 'non-stop funky house', bpm: 120, swing: 0.04, root: 53, prog: [[0, 4, 7, 11], [9, 12, 16, 19], [2, 5, 9, 12], [7, 11, 14, 17]],
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1], bass: [0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1], keys: 'stab' },
  { name: 'LULLABY TRAP', tag: 'hard beats, soft heads', bpm: 140, swing: 0, root: 48, prog: [[0, 3, 7], [8, 12, 15], [5, 8, 12], [7, 10, 14]],
    kick: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], hat: [1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1], bass: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0], keys: 'box' },
];
let NB = null;
function noise() { if (NB) return NB; const n = A.ctx.sampleRate; NB = A.ctx.createBuffer(1, n, A.ctx.sampleRate); const d = NB.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return NB; }

export const RADIO = {
  st: 0, step: 0, bar: 0, next: 0, on: true, level: 0.5, bus: null, crackle: null,
  get station() { return STATIONS[this.st]; },
  stations: STATIONS,
  ensure() {
    if (this.bus || !A.ready) return;
    const c = A.ctx;
    this.bus = c.createGain(); this.bus.gain.value = 0; this.bus.connect(A.music);
    // a radio-ish tone: gentle low cut, a touch of top roll-off
    this.hp = c.createBiquadFilter(); this.hp.type = 'highpass'; this.hp.frequency.value = 40; this.hp.connect(this.bus);
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 14000; this.lp.connect(this.hp);
    this.drum = c.createGain(); this.drum.gain.value = 0.9; this.drum.connect(this.lp);
  },
  next_() { this.st = (this.st + 1) % STATIONS.length; this.step = 0; this.bar = 0; return this.station; },
  setLevel(v) { this.level = v; if (this.bus) this.bus.gain.setTargetAtTime(this.on ? v : 0, A.ctx.currentTime, 0.4); },
  kick(t, v = 1) {
    const c = A.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.9 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    o.connect(g); g.connect(this.drum); o.start(t); o.stop(t + 0.4);
  },
  snare(t, v = 1, clap = false) {
    const c = A.ctx, s = c.createBufferSource(); s.buffer = noise();
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = clap ? 1400 : 2200; f.Q.value = clap ? 1.2 : 0.7;
    const g = c.createGain(); g.gain.setValueAtTime(0.5 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + (clap ? 0.22 : 0.18));
    s.connect(f); f.connect(g); g.connect(this.drum); s.start(t, Math.random() * 0.5); s.stop(t + 0.3);
    if (!clap) { const o = c.createOscillator(), og = c.createGain(); o.frequency.value = 190; og.gain.setValueAtTime(0.25 * v, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.1); o.connect(og); og.connect(this.drum); o.start(t); o.stop(t + 0.12); }
  },
  hat(t, v = 1, open = false) {
    const c = A.ctx, s = c.createBufferSource(); s.buffer = noise();
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7500;
    const g = c.createGain(); g.gain.setValueAtTime(0.16 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + (open ? 0.25 : 0.05));
    s.connect(f); f.connect(g); g.connect(this.drum); s.start(t, Math.random() * 0.5); s.stop(t + 0.3);
  },
  bass(t, midi, dur, glide = 0, sub = false) {
    const c = A.ctx, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = sub ? 'sine' : 'sawtooth'; f.type = 'lowpass'; f.frequency.value = sub ? 400 : 520; f.Q.value = 4;
    const hz = m => 440 * Math.pow(2, (m - 69) / 12);
    o.frequency.setValueAtTime(hz(midi + glide), t); if (glide) o.frequency.exponentialRampToValueAtTime(hz(midi), t + 0.12);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(sub ? 0.55 : 0.32, t + 0.01); g.gain.setTargetAtTime(0, t + dur, 0.05);
    o.connect(f); f.connect(g); g.connect(this.lp); o.start(t); o.stop(t + dur + 0.4);
  },
  update() {
    if (!A.ready || !this.on) return;
    this.ensure();
    const c = A.ctx, S = this.station, spb = 60 / S.bpm / 4;   // seconds per 16th
    if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.25) {
      const st = this.step, t = this.next + (st % 2 ? S.swing * spb : 0);
      const ch = S.prog[this.bar % S.prog.length], r = S.root;
      const fill = this.bar % 8 === 7 && st >= 12;
      if (S.kick[st]) this.kick(t);
      if (S.snare[st] || (fill && st % 2 === 0)) this.snare(t, fill ? 0.7 : 1, S.keys === 'stab');
      if (S.hat[st]) this.hat(t, st % 4 === 0 ? 1 : 0.6, S.keys === 'stab' && st % 4 === 2);
      if (S.keys === 'box' && st % 2 === 1 && Math.random() < 0.25) this.hat(t + spb / 2, 0.4);   // trap hat rolls
      if (S.bass[st]) {
        if (S.keys === 'box') this.bass(t, r - 12 + ch[0], spb * 6, Math.random() < 0.4 ? 5 : 0, true);
        else this.bass(t, r - 12 + ch[0] + (S.keys === 'stab' && st % 4 === 3 ? 12 : 0), spb * (S.keys === 'stab' ? 1.5 : 3.5));
      }
      // keys
      if (S.keys === 'lofi' && st === 0) ch.forEach((n, i) => MUSIC.note(r + 12 + n, t + i * 0.035, 0.32, spb * 15, this.lp));
      if (S.keys === 'lofi' && st === 10 && Math.random() < 0.6) MUSIC.note(r + 24 + ch[(Math.random() * ch.length) | 0], t, 0.28, spb * 4, this.lp);
      if (S.keys === 'stab' && (st === 2 || st === 7 || st === 10)) ch.forEach(n => MUSIC.note(r + 12 + n, t, 0.36, spb * 1.2, this.lp));
      if (S.keys === 'box' && st % 4 === 0) { const hook = [12, 15, 19, 15, 17, 15, 12, 10]; MUSIC.note(r + 24 + ch[0] + (hook[(this.bar * 4 + st / 4) % 8] - 12), t, 0.3, spb * 3, this.lp); }
      if (S.keys === 'box' && st === 0) ch.forEach(n => MUSIC.note(r + n, t, 0.22, spb * 15, this.lp));
      this.step++;
      if (this.step >= 16) { this.step = 0; this.bar++; }
      this.next += spb;
    }
  },
};
