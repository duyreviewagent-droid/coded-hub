// Reptile-Seek generative music. Original, procedurally composed every play: no fixed melody, no samples.
//
//   const m = new MusicEngine(ctx, dryOut, wetOut);   // works with AudioContext or OfflineAudioContext
//   m.start(t); m.stop(t); m.setMood(0..1 /* 0 calm, 1 tense */);
//   m.scheduleUntil(t)    // schedule every note up to context time t (live: call often with ~0.6 s lookahead;
//                         // offline: call with the render length, changing setMood between chunks)
//
// Calm: D dorian, 80 BPM, slow chord changes chosen by a weighted Markov walk (Dm9, G6, Cmaj9, Am7, Fmaj7, Em7),
//   warm detuned-saw pads through a breathing low-pass, marimba/kalimba motifs (a 2-bar motif that mutates every
//   4 bars and is regenerated every few sections), soft triangle bass, shaker + hand drums that come and go with
//   an "intensity" random walk (0..3, re-rolled every 8 bars), and an occasional breathy flute-like lead phrase.
// Tense: same tempo so the crossfade is musical; D minor/phrygian chords (Dm, Bb, Gm, A7b9, Eb), darker pads,
//   low taiko-like drums and a pulsing filtered-saw bass. Mood is smoothed per 16th note (~3 s crossfade) and baked
//   into note velocities, so it also works offline.
import { mtof, rr, pick, clamp, tone, burst, mallet, biq, noiseBuf } from './audio_synth.js';

const CALM = {
  Dm: { bass: 50, pad: [57, 60, 64, 65], pcs: [2, 5, 9, 0, 4], next: { G: 3, C: 3, Am: 2, F: 2, Em: 1 } },
  G: { bass: 43, pad: [55, 59, 62, 64], pcs: [7, 11, 2, 4], next: { Dm: 4, Am: 2, C: 2, Em: 1 } },
  C: { bass: 48, pad: [52, 55, 59, 62], pcs: [0, 4, 7, 11, 2], next: { Dm: 3, F: 2, Am: 2, G: 2 } },
  Am: { bass: 45, pad: [55, 60, 62, 64], pcs: [9, 0, 4, 7, 2], next: { Dm: 3, C: 2, F: 2, G: 1 } },
  F: { bass: 41, pad: [53, 57, 60, 64], pcs: [5, 9, 0, 4], next: { G: 3, C: 2, Dm: 3 } },
  Em: { bass: 40, pad: [55, 59, 62, 67], pcs: [4, 7, 11, 2], next: { F: 2, Am: 2, Dm: 2 } },
};
const TENSE = {
  Dm: { bass: 38, pad: [53, 57, 62, 65], pcs: [2, 5, 9], next: { Bb: 3, Gm: 2, Eb: 1, A: 1 } },
  Bb: { bass: 34, pad: [53, 58, 62, 65], pcs: [10, 2, 5], next: { A: 3, Gm: 2, Dm: 1 } },
  Gm: { bass: 43, pad: [55, 58, 62, 67], pcs: [7, 10, 2], next: { A: 3, Dm: 2 } },
  A: { bass: 45, pad: [55, 58, 61, 64], pcs: [9, 1, 4, 7, 10], next: { Dm: 4, Bb: 1 } },
  Eb: { bass: 39, pad: [55, 58, 63, 67], pcs: [3, 7, 10], next: { Dm: 2, A: 2 } },
};
const SCALE_CALM = [62, 64, 65, 67, 69, 72, 74, 76, 77, 79, 81, 84]; // D dorian minus B: pentatonic + E colour
const SCALE_TENSE = [62, 64, 65, 67, 69, 70, 73, 74, 77, 79, 81, 82];
const LEAD_CALM = [69, 72, 74, 76, 77, 79, 81, 84, 86];
const DRUMS = [
  [1, 0, 0, 3, 0, 0, 2, 0, 1, 0, 3, 0, 2, 0, 0, 3],
  [1, 0, 0, 0, 2, 0, 0, 2, 0, 0, 1, 0, 2, 0, 3, 0],
  [1, 0, 3, 0, 0, 2, 0, 0, 1, 0, 0, 2, 0, 0, 2, 3],
  [1, 0, 0, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 0, 0],
];
const TAIKO = [1, 0, 0, 0, 0, 0, 0.55, 0, 0, 0, 0.75, 0, 0, 0, 0, 0];

function wpick(obj) { let s = 0; for (const k in obj) s += obj[k]; let r = Math.random() * s; for (const k in obj) { r -= obj[k]; if (r <= 0) return k; } return Object.keys(obj)[0]; }

export class MusicEngine {
  constructor(ctx, dry, wet) {
    this.ctx = ctx;
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    this.fade = G(0, dry); this.fadeW = G(0, wet);
    this.dry = G(1, this.fade); this.wet = G(1, this.fadeW);
    // layer buses: dry level + reverb send each
    this.pad = this._bus(0.9, 0.55); this.keys = this._bus(0.8, 0.45); this.bass = this._bus(0.9, 0.08);
    this.perc = this._bus(0.8, 0.2); this.lead = this._bus(0.7, 0.7); this.tense = this._bus(0.9, 0.25);
    this.bpm = 80; this.stepDur = 60 / this.bpm / 4;
    this.on = false; this.nextT = 0; this.i = 0; this.bar = -1;
    this.m = 0; this.mTarget = 0; this.set = 'calm';
    this.chordName = 'Dm'; this.chord = CALM.Dm; this.chordLeft = 0;
    this.intensity = 1; this.timbre = 'marimba'; this.drum = DRUMS[0]; this.leadUntil = 0; this.bassAlt = false;
    this._newMotif();
  }
  _bus(lvl, send) {
    const c = this.ctx, g = c.createGain(); g.gain.value = 1;
    const d = c.createGain(); d.gain.value = lvl; g.connect(d); d.connect(this.dry);
    const s = c.createGain(); s.gain.value = send; g.connect(s); s.connect(this.wet);
    return g;
  }
  start(when) {
    if (this.on) return;
    const c = this.ctx, t = Math.max(when ?? c.currentTime, c.currentTime) + 0.05;
    this.on = true; this.nextT = t; this.i = 0; this.bar = -1; this.chordLeft = 0;
    for (const f of [this.fade.gain, this.fadeW.gain]) { f.cancelScheduledValues(t); f.setValueAtTime(f.value, t); f.linearRampToValueAtTime(1, t + 4); }
  }
  stop(when) {
    if (!this.on) return;
    const c = this.ctx, t = Math.max(when ?? c.currentTime, c.currentTime);
    this.on = false;
    for (const f of [this.fade.gain, this.fadeW.gain]) { f.cancelScheduledValues(t); f.setValueAtTime(f.value, t); f.linearRampToValueAtTime(0, t + 2.5); }
  }
  setMood(m) { this.mTarget = clamp(+m || 0, 0, 1); }

  scheduleUntil(tEnd) {
    if (!this.on) return;
    const now = this.ctx.currentTime;
    if (this.nextT < now - 0.02) { // fell behind (tab throttled): skip ahead to the next bar, don't burst
      const steps = Math.ceil((now + 0.05 - this.nextT) / this.stepDur);
      const toBar = (16 - ((this.i + steps) % 16)) % 16;
      this.i += steps + toBar; this.nextT += (steps + toBar) * this.stepDur;
    }
    while (this.nextT < tEnd) { this._step(this.i, this.nextT); this.i++; this.nextT += this.stepDur; }
  }

  // ---------------------------------------------------------------- composition
  _newMotif() { // 32 steps (2 bars) of {deg, vel} or null
    const dens = [0.45, 0.65, 0.85, 1][this.intensity] ?? 0.7;
    const m = new Array(32).fill(null); let deg = (4 + Math.random() * 4) | 0;
    for (let s = 0; s < 32; s++) {
      const p = (s % 8 === 0 ? 0.75 : s % 4 === 0 ? 0.5 : s % 2 === 0 ? 0.28 : 0.08) * dens;
      if (Math.random() < p) {
        deg = clamp(deg + pick([-2, -1, -1, 1, 1, 2, 0, 3, -3]), 0, SCALE_CALM.length - 1);
        m[s] = { deg, vel: (s % 4 === 0 ? 1 : 0.7) * rr(0.75, 1) };
      }
    }
    if (!m[0]) m[0] = { deg: 5, vel: 1 };
    this.motif = m;
  }
  _mutate(n) {
    for (let k = 0; k < n; k++) {
      const s = (Math.random() * 32) | 0;
      if (this.motif[s] && Math.random() < 0.4) this.motif[s] = null;
      else this.motif[s] = { deg: clamp((this.motif[s]?.deg ?? 5) + pick([-2, -1, 1, 2]), 0, 11), vel: rr(0.6, 0.95) };
    }
  }
  _noteFor(deg, strong) {
    const sc = this.set === 'tense' ? SCALE_TENSE : SCALE_CALM;
    let n = sc[clamp(deg, 0, sc.length - 1)];
    if (strong) { // snap to the nearest chord tone
      let best = n, bd = 99;
      for (const c of sc) if (this.chord.pcs.includes(c % 12) && Math.abs(c - n) < bd) { bd = Math.abs(c - n); best = c; }
      n = best;
    }
    return n;
  }

  _bar(t) {
    this.bar++;
    const bar = this.bar, barDur = this.stepDur * 16;
    const wantSet = this.m > 0.5 ? 'tense' : 'calm';
    if (bar % 8 === 0 && bar > 0) { // new section
      this.intensity = clamp(this.intensity + pick([-1, -1, 0, 1, 1, 1, -2, 2]), 0, 3);
      if (Math.random() < 0.35) this._newMotif(); else this._mutate(4);
      if (Math.random() < 0.4) this.timbre = this.timbre === 'marimba' ? 'kalimba' : 'marimba';
      this.drum = pick(DRUMS);
    } else if (bar % 4 === 0 && bar > 0) this._mutate(2);

    if (wantSet !== this.set) { this.set = wantSet; this.chordName = 'Dm'; this.chordLeft = 0; this.forceChord = true; }
    if (this.chordLeft <= 0) {
      const table = this.set === 'tense' ? TENSE : CALM;
      if (!this.forceChord && bar > 0) this.chordName = wpick(table[this.chordName]?.next || { Dm: 1 });
      this.forceChord = false;
      if (!table[this.chordName]) this.chordName = 'Dm';
      this.chord = table[this.chordName];
      const len = this.set === 'tense' ? pick([1, 2, 2]) : pick([2, 2, 2, 2, 4, 4, 1]);
      this.chordLeft = len;
      this._pad(t, len * barDur);
    }
    this.chordLeft--;

    // bass (calm): root on 1, sometimes the fifth on 3
    const calm = 1 - 0.9 * this.m;
    if (calm > 0.05 && (this.intensity > 0 || bar % 2 === 0)) {
      const b = this.chord.bass < 43 ? this.chord.bass + 12 : this.chord.bass;
      tone(this.ctx, this.bass, t, { type: 'triangle', f: mtof(b - 12), a: 0.03, d: 1.7, g: 0.32 * calm, filter: { type: 'lowpass', f: 380 } });
      if (this.intensity >= 2 && Math.random() < 0.6) tone(this.ctx, this.bass, t + this.stepDur * 10, { type: 'triangle', f: mtof(b - 12 + 7), a: 0.03, d: 1.0, g: 0.22 * calm, filter: { type: 'lowpass', f: 380 } });
    }
    // lead phrase
    if (this.set === 'calm' && t > this.leadUntil && this.intensity >= 1 && bar % 4 === 0 && Math.random() < 0.3) this._lead(t + this.stepDur * 4 * pick([0, 1, 2]));
  }

  _pad(t, dur) {
    const c = this.ctx, tense = this.set === 'tense', rel = 2.8, att = 1.8;
    const f0 = tense ? 520 : 850;
    const lp = biq(c, 'lowpass', f0, 0.6);
    lp.frequency.setValueAtTime(f0, t); lp.frequency.linearRampToValueAtTime(f0 * 1.7, t + dur * 0.55); lp.frequency.linearRampToValueAtTime(f0 * 0.9, t + dur + rel);
    const env = c.createGain(), L = 0.06;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(L, t + att); env.gain.setValueAtTime(L, t + dur); env.gain.linearRampToValueAtTime(0, t + dur + rel);
    lp.connect(env); env.connect(this.pad);
    const end = t + dur + rel + 0.1;
    this.chord.pad.forEach((n, i) => {
      const p = c.createStereoPanner(); p.pan.value = (i % 2 ? 0.4 : -0.4) * (i < 2 ? 0.6 : 1); p.connect(lp);
      for (const det of [-7, 7]) {
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = det + rr(-2, 2);
        const g = c.createGain(); g.gain.value = 0.5; o.connect(g); g.connect(p);
        o.start(t); o.stop(end);
      }
    });
    if (tense) { // low drone fifth for weight
      tone(c, this.pad, t, { type: 'sawtooth', f: mtof(this.chord.bass), a: att, hold: dur - att, d: rel, g: 0.05, filter: { type: 'lowpass', f: 200 } });
    }
  }

  _lead(t0) {
    const c = this.ctx, beat = this.stepDur * 4;
    const n = 4 + ((Math.random() * 4) | 0);
    const notes = []; let idx = (2 + Math.random() * 4) | 0, tt = t0, total = 0;
    for (let i = 0; i < n && total < 15; i++) {
      const d = pick([1, 1.5, 2, 2, 3, 4]); idx = clamp(idx + pick([-2, -1, -1, 1, 1, 2]), 0, LEAD_CALM.length - 1);
      notes.push([tt, mtof(LEAD_CALM[idx])]); tt += d * beat; total += d;
    }
    // end on a chord-ish tone (D or A)
    notes[notes.length - 1][1] = mtof(pick([74, 81, 76]));
    const tEnd = tt, L = 0.085;
    const o1 = c.createOscillator(), o2 = c.createOscillator(); o2.type = 'triangle';
    const mix = c.createGain(); const g2 = c.createGain(); g2.gain.value = 0.3;
    o1.connect(mix); o2.connect(g2); g2.connect(mix);
    const lp = biq(c, 'lowpass', 2800, 0.5); mix.connect(lp);
    const env = c.createGain(); lp.connect(env); env.connect(this.lead);
    const vib = c.createOscillator(); vib.frequency.value = 5.2; const vg = c.createGain(); vib.connect(vg); vg.connect(o1.detune); vg.connect(o2.detune);
    vg.gain.setValueAtTime(0, t0); vg.gain.linearRampToValueAtTime(12, t0 + 1.2); // cents
    const br = c.createBufferSource(); br.buffer = noiseBuf(c); br.loop = true;
    const bf = biq(c, 'bandpass', 1800, 0.7), bg = c.createGain(); br.connect(bf); bf.connect(bg); bg.connect(this.lead);
    env.gain.setValueAtTime(0, t0); bg.gain.setValueAtTime(0, t0);
    notes.forEach(([t, f], i) => {
      if (i === 0) { o1.frequency.setValueAtTime(f, t); o2.frequency.setValueAtTime(f, t); env.gain.linearRampToValueAtTime(L, t + 0.14); }
      else {
        o1.frequency.setTargetAtTime(f, t, 0.025); o2.frequency.setTargetAtTime(f, t, 0.025);
        env.gain.setTargetAtTime(L * 0.6, t - 0.04, 0.012); env.gain.setTargetAtTime(L, t + 0.02, 0.05);
      }
      bg.gain.setTargetAtTime(L * 0.25, t, 0.01); bg.gain.setTargetAtTime(L * 0.06, t + 0.06, 0.08); // breath puff then air
    });
    env.gain.setTargetAtTime(0, tEnd, 0.3); bg.gain.setTargetAtTime(0, tEnd, 0.2);
    const stop = tEnd + 2;
    for (const o of [o1, o2, vib]) { o.start(t0); o.stop(stop); }
    br.start(t0); br.stop(stop);
    this.leadUntil = tEnd + rr(8, 25);
  }

  _step(i, t) {
    const s = i % 16, c = this.ctx;
    if (s === 0) this._bar(t);
    this.m += (this.mTarget - this.m) * Math.min(1, this.stepDur / 2.5);
    if (Math.abs(this.mTarget - this.m) < 0.01) this.m = this.mTarget;
    const m = this.m, calm = 1 - 0.85 * m;
    const ts = t + (s % 2 ? this.stepDur * 0.12 : 0) + rr(0, 0.006); // light swing + humanize
    // keys motif (thinner when tense)
    const ev = this.motif[(this.bar % 2) * 16 + s];
    if (ev && Math.random() < (this.set === 'tense' ? 0.45 : 0.92)) {
      const note = this._noteFor(ev.deg, s % 8 === 0);
      const p = c.createStereoPanner(); p.pan.value = rr(-0.45, 0.45); p.connect(this.keys);
      mallet(c, p, ts, mtof(note), 0.15 * ev.vel * (this.set === 'tense' ? 0.8 : calm), this.set === 'tense' ? 'kalimba' : this.timbre);
    }
    // shaker
    if (calm > 0.1 && this.intensity >= 1 && (s % 2 === 0 || this.intensity >= 3)) {
      const acc = s % 4 === 0 ? 1 : s % 2 === 0 ? 0.55 : 0.35;
      burst(c, this.perc, ts, { ft: 'bandpass', f: 7500, q: 0.9, a: 0.012, d: 0.05, g: 0.06 * acc * calm });
    }
    // hand drums
    const dv = this.drum[s];
    if (calm > 0.1 && this.intensity >= 2 && dv) {
      const f = dv === 2 ? 285 : dv === 3 ? 230 : 175, g = (dv === 3 ? 0.07 : 0.2) * calm;
      tone(c, this.perc, ts, { f: f * 1.15, f2: f, fT: 0.05, a: 0.002, d: dv === 3 ? 0.1 : 0.3, g });
      burst(c, this.perc, ts, { ft: 'bandpass', f: 2200, q: 1, a: 0.0005, d: 0.012, g: g * 0.25 });
    }
    // tense layer
    if (m > 0.03) {
      let tv = TAIKO[s]; if (!tv && m > 0.7 && (s === 12 || s === 14)) tv = 0.5;
      if (tv) {
        tone(c, this.tense, t, { f: 72, f2: 40, fT: 0.16, a: 0.003, d: 0.75, g: 0.45 * tv * m });
        burst(c, this.tense, t, { brown: true, ft: 'lowpass', f: 420, a: 0.002, d: 0.16, g: 0.6 * tv * m });
      }
      if (s % 2 === 0) {
        const b = this.chord.bass < 40 ? this.chord.bass : this.chord.bass - 12;
        tone(c, this.tense, t, { type: 'sawtooth', f: mtof(b), a: 0.005, d: 0.2, g: (s % 4 === 0 ? 0.16 : 0.1) * m, filter: { type: 'lowpass', f: 260, q: 2 } });
      }
      if (s === 8 && Math.random() < 0.5 * m) burst(c, this.tense, t, { ft: 'bandpass', f: 5200, q: 3, a: 0.0005, d: 0.03, g: 0.06 * m }); // rim tick
    }
  }
}
