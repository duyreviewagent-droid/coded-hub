// Sounds, beats and phonk/funk songs made from scratch (port of Audio.swift + Phonk.swift).
'use strict';
const SR = 44100;
const TAU = Math.PI * 2;
const rnd = () => Math.random() * 2 - 1;
const frac = p => p - Math.floor(p);
const saw = p => 2 * frac(p) - 1;
const square = p => (frac(p) < 0.5 ? 1 : -1);

function make(seconds, f) {
  const n = Math.floor(seconds * SR), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = f(i / SR, i);
  return out;
}
function concat(...parts) {
  let n = 0; for (const p of parts) n += p.length;
  const out = new Float32Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const silence = s => new Float32Array(Math.floor(s * SR));
const mapArr = (a, f) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = f(a[i], i); return o; };

// MARK: - Sound Maker
const MADE_SOUNDS = [
  ['Air Horn', '📯'], ['Bass Drop', '🔊'], ['Laser', '🔫'], ['Riser', '🚀'], ['Whoosh', '💨'],
  ['Boing', '🦘'], ['Explosion', '💥'], ['8-bit Coin', '🪙'], ['Power Up', '⭐️'], ['Censor Beep', '🤬'],
  ['Sad Trombone', '😢'], ['Dun Dun Dunnn', '😱'], ['Ding', '🔔'], ['Record Scratch', '💿'],
  ['Kick', '🥁'], ['Snare', '🪘'], ['Hi-Hat', '🎩'], ['Clap', '👏'], ['808 Bass', '🎛️'], ['Drum Roll', '🥁'],
].map(([name, emoji]) => ({ name, emoji }));

function madeSamples(name) {
  switch (name) {
    case 'Kick': { let ph = 0; return make(0.6, t => { ph += (45 + 120 * Math.exp(-t * 30)) / SR; return Math.sin(TAU * ph) * Math.exp(-t * 6); }); }
    case 'Snare': return make(0.3, t => rnd() * Math.exp(-t * 18) * 0.6 + Math.sin(TAU * 185 * t) * Math.exp(-t * 20) * 0.5);
    case 'Hi-Hat': { let prev = 0; return make(0.12, t => { const n = rnd(); const v = (n - prev) * 0.5 * Math.exp(-t * 45); prev = n; return v; }); }
    case 'Clap': {
      let lp = 0;
      return make(0.4, t => {
        const bursts = (t < 0.01 || (t > 0.012 && t < 0.022) || (t > 0.025 && t < 0.035)) ? 1 : 0;
        const env = Math.max(bursts, Math.exp(-(t - 0.035) * 14) * (t > 0.035 ? 1 : 0));
        const n = rnd(); lp += (n - lp) * 0.35;
        return (n - lp) * env * 0.9;
      });
    }
    case '808 Bass': { let ph = 0; return make(1.3, t => { ph += (52 + 30 * Math.exp(-t * 12)) / SR; return Math.tanh(2.2 * Math.sin(TAU * ph)) * Math.exp(-t * 2.2) * 0.8; }); }
    case 'Drum Roll': {
      const snare = madeSamples('Snare');
      const out = new Float32Array(Math.floor(1.6 * SR));
      let t = 0, k = 0;
      while (t < 1.3) {
        const gain = 0.3 + 0.7 * t / 1.3, at = Math.floor(t * SR);
        for (let i = 0; i < snare.length && at + i < out.length; i++) out[at + i] += snare[i] * gain * 0.7;
        t += 0.055 - Math.min(0.02, k * 0.0008); k++;
      }
      return out;
    }
    case 'Bass Drop': {
      let ph = 0;
      return make(3, t => { ph += (30 + 140 * Math.exp(-t * 1.4)) / SR; const env = Math.min(1, t * 20) * Math.exp(-t * 0.6); return Math.tanh(3 * Math.sin(TAU * ph)) * env * 0.8; });
    }
    case 'Laser': { let ph = 0; return make(0.45, t => { ph += (250 + 2200 * Math.exp(-t * 9)) / SR; return square(ph) * 0.35 * Math.exp(-t * 4); }); }
    case 'Riser': {
      let ph = 0, lp = 0;
      return make(3.2, t => {
        ph += (180 + 1800 * Math.pow(t / 3.2, 2)) / SR;
        const a = 0.05 + 0.6 * t / 3.2;
        lp += (rnd() - lp) * (0.02 + 0.5 * t / 3.2);
        return (saw(ph) * 0.35 + lp * 0.8) * a;
      });
    }
    case 'Whoosh': { let lp = 0; return make(0.9, t => { const env = Math.sin(Math.PI * t / 0.9); lp += (rnd() - lp) * (0.03 + 0.25 * env); return lp * env * 1.6; }); }
    case 'Boing': { let ph = 0; return make(0.9, t => { ph += (220 + 160 * Math.sin(TAU * 11 * t) * Math.exp(-t * 3) + 120 * t) / SR; return Math.sin(TAU * ph) * Math.exp(-t * 3.5) * 0.8; }); }
    case 'Explosion': {
      let lp = 0, lp2 = 0;
      return make(2.6, t => { lp += (rnd() - lp) * 0.08; lp2 += (lp - lp2) * 0.15; return Math.tanh(lp2 * 6 * Math.exp(-t * 1.8) + (t < 0.05 ? rnd() * 0.6 : 0)) * 0.9; });
    }
    case '8-bit Coin': { let ph = 0; return make(0.5, t => { ph += (t < 0.08 ? 988 : 1319) / SR; return square(ph) * 0.25 * (t < 0.08 ? 1 : Math.exp(-(t - 0.08) * 6)); }); }
    case 'Power Up': {
      let ph = 0; const notes = [523, 659, 784, 1047, 784, 1047, 1319];
      return make(0.7, t => { ph += notes[Math.min(notes.length - 1, Math.floor(t / 0.1))] / SR; return square(ph) * 0.22 * (t > 0.6 ? Math.exp(-(t - 0.6) * 30) : 1); });
    }
    case 'Censor Beep': return make(0.8, t => Math.sin(TAU * 1000 * t) * 0.5 * Math.min(1, t * 200) * Math.min(1, (0.8 - t) * 200));
    case 'Sad Trombone': {
      let ph = 0; const notes = [233, 220, 208, 196];
      return make(2.6, t => {
        const i = Math.min(3, Math.floor(t / 0.45)), local = t - i * 0.45;
        let f = notes[i];
        if (i === 3) f *= 1 + 0.02 * Math.sin(TAU * 6 * local);
        ph += f / SR;
        const env = i < 3 ? Math.min(1, local * 30) * (local < 0.38 ? 1 : Math.exp(-(local - 0.38) * 40)) : Math.min(1, local * 30) * Math.exp(-local * 0.9);
        return (saw(ph) * 0.6 + saw(ph * 2) * 0.2) * env * 0.5;
      });
    }
    case 'Dun Dun Dunnn': {
      let ph = 0; const starts = [0, 0.35, 0.7], freqs = [196, 196, 185], lens = [0.25, 0.25, 1.8];
      return make(2.6, t => {
        let i = -1; for (let k = 0; k < 3; k++) if (t >= starts[k]) i = k;
        if (i < 0) return 0;
        const local = t - starts[i];
        if (local >= lens[i]) return 0;
        ph += freqs[i] / SR;
        const env = Math.min(1, local * 25) * (local > lens[i] - 0.1 ? (lens[i] - local) / 0.1 : 1);
        return Math.tanh((saw(ph) + saw(ph * 1.5) * 0.5 + saw(ph * 0.5) * 0.6) * 1.2) * env * 0.5;
      });
    }
    case 'Ding': return make(2.2, t => (Math.sin(TAU * 1320 * t) * 0.5 + Math.sin(TAU * 3640 * t) * 0.25 + Math.sin(TAU * 7120 * t) * 0.12) * Math.exp(-t * 2.4));
    case 'Record Scratch': {
      let ph = 0, lp = 0;
      return make(0.6, t => { const speed = Math.sin(TAU * 6 * t); ph += (300 * speed) / SR; lp += (rnd() - lp) * 0.3; return (saw(ph) * 0.4 + lp * Math.abs(speed)) * 0.7 * Math.min(1, (0.6 - t) * 20); });
    }
    case 'Air Horn': {
      let p1 = 0, p2 = 0, p3 = 0; const blasts = [[0, 0.16], [0.22, 0.38], [0.45, 1.5]];
      return make(1.6, t => {
        const on = blasts.some(b => t >= b[0] && t < b[1]);
        const vib = 1 + 0.006 * Math.sin(TAU * 5 * t);
        p1 += 440 * vib / SR; p2 += 554 * vib / SR; p3 += 659 * vib / SR;
        return on ? Math.tanh((saw(p1) + saw(p2) + saw(p3)) * 0.9) * 0.6 : 0;
      });
    }
  }
  return new Float32Array(1);
}

// MARK: - Beat Maker
const BEAT_ROWS = ['Kick', 'Snare', 'Hi-Hat', 'Clap', '808 Bass'];
const BEAT_EMOJI = ['🥁', '🪘', '🎩', '👏', '🎛️'];
function classicBeatSteps() {
  const r = s => s.split('').map(c => c === 'x');
  return [r('x.......x.x.....'), r('....x.......x...'), r('x.x.x.x.x.x.x.xx'), r('............x...'), r('x......x..x.....')];
}
function newBeat() { return { steps: classicBeatSteps(), tempo: 100, bars: 2 }; }
function renderBeat(b) {
  const step = 60 / b.tempo / 4;
  const len = Math.floor(16 * b.bars * step * SR) + Math.floor(1.3 * SR);
  const out = new Float32Array(len);
  BEAT_ROWS.forEach((name, r) => {
    const s = madeSamples(name);
    for (let bar = 0; bar < b.bars; bar++) for (let st = 0; st < 16; st++) {
      if (!b.steps[r][st]) continue;
      const at = Math.floor((bar * 16 + st) * step * SR);
      for (let i = 0; i < s.length && at + i < len; i++) out[at + i] += s[i] * 0.7;
    }
  });
  for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i]);
  return out;
}

// MARK: - Phonk Maker
const notes = s => s.split(' ').filter(x => x.length).map(x => (x === '.' ? null : parseInt(x, 10)));
const KEY_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const STYLES = {
  'Drift Phonk': { emoji: '🏎', tempo: 140, melody: '0 0 12 0 0 10 0 8  0 0 7 0 8 7 5 3  0 0 12 0 0 10 0 8  0 0 7 8 10 8 7 5', drums: ['x.........x.....', '........x.......', 'x.x.x.x.x.x.x.rr'], drive: 1.6 },
  'Brazilian Phonk': { emoji: '🇧🇷', tempo: 130, melody: '0 . . 0 . . 3 . 0 . 5 . 3 . . .  0 . . 0 . . 7 . 8 . 7 . 5 . 3 .', drums: ['x..x..x...x.x...', '....x.......x...', '..x...x...x...x.'], drive: 1.8 },
  'Memphis': { emoji: '📼', tempo: 128, melody: '0 . 0 . 3 . . 0 . 0 . 1 . . . .  0 . 0 . 3 . . 0 . 5 . 3 . 1 . .', drums: ['x.....x...x.....', '....x.......x...', 'x.xxx.x.x.xxx.x.'], drive: 1.3 },
  'Night Drive': { emoji: '🌃', tempo: 118, melody: '0 . 3 . 7 . 3 . 0 . 3 . 8 . 7 .  -2 . 3 . 7 . 3 . -4 . 3 . 7 . 5 .', drums: ['x.........x.....', '........x.......', 'x...x...x...x...'], drive: 1.0 },
  'Rage Phonk': { emoji: '😈', tempo: 160, melody: '0 0 0 12 0 0 10 0 0 0 8 0 7 0 5 0  0 0 0 12 0 0 10 0 13 12 10 8 7 5 3 1', drums: ['x.x.......x.x...', '........x.......', 'xrx.xrx.xrx.xrrr'], drive: 2.6 },
  'Funk Phonk': { emoji: '🐷', tempo: 130, melody: '0 . 4 . 7 . 4 5 7 . 9 . 7 . 4 .  0 . 4 . 7 . 9 . 12 . 9 7 5 4 2 .', drums: ['x..x..x.x..x.x..', '....x.......x..x', '..x...x...x...rr'], perc: '...l..h...l...h.', drive: 2.3, lead: 'toy', scale: [0, 2, 4, 5, 7, 9, 10, 12] },
  'Funk Carioca': { emoji: '🪘', tempo: 130, melody: '0 . . 0 . . 3 . . 0 . . 5 . 3 .  0 . . 0 . . 7 . . 5 . . 3 . 2 .', drums: ['x..x..x...x..x..', '....x.......x...', 'x.x.x.x.x.x.x.x.'], perc: '..h..l.h..h..l.h', drive: 1.8, lead: 'stab', real: true },
  'Mandelão': { emoji: '🔊', tempo: 130, melody: '0 . . . . . 0 . . . 3 . . . . .  0 . . . . . 0 . . . 5 . 3 . . .', drums: ['x.....x...x.....', '....x.......x...', '.......x.......x'], perc: 'l..h..l...h..l..', drive: 3.0, lead: 'stab', real: true },
  'Automotivo': { emoji: '🚗', tempo: 135, melody: '12 . 12 . 15 . 12 . 10 . 12 . . . 7 .  12 . 12 . 15 . 17 . 15 . 12 . 10 . 7 .', drums: ['x..x..x.x..x..x.', '....x.......x...', '..x...x...x...x.'], perc: '...h.....h...h..', drive: 2.4, lead: 'bright', real: true },
  'Bruxaria': { emoji: '🧙', tempo: 140, melody: '0 1 0 . 7 . 6 . 0 1 0 . 8 . 7 .  0 1 0 . 7 . 6 . 3 . 1 . 0 . . .', drums: ['x..x..x...x.x...', '....x.......x..x', 'x.xrx.x.x.xrx.x.'], perc: '..h.....l.h.....', drive: 2.2, real: true, scale: [0, 1, 3, 6, 7, 8, 10, 12] },
  'Montagem': { emoji: '🗣️', tempo: 130, melody: '0 . 0 . 3 . 0 . 5 . 3 . 0 . . .  0 . 0 . 3 . 7 . 5 . 3 . 2 . 0 .', drums: ['x..x..x...x..x..', '....x.......x...', '..x...x...x...x.'], perc: 'l.....h...l.....', drive: 2.0, lead: 'vox', real: true },
};
for (const [name, s] of Object.entries(STYLES)) {
  s.name = name;
  s.melodyNotes = notes(s.melody);
  s.lead = s.lead || 'cowbell';
  s.real = !!s.real;
  s.isFunk = name === 'Funk Phonk' || s.real;
  if (!s.scale) s.scale = s.real ? [0, 2, 3, 5, 7, 8, 10, 12] : [0, 1, 3, 5, 7, 8, 10, 12];
}
const PHONK_STYLES = Object.keys(STYLES).filter(k => !STYLES[k].real);
const FUNK_STYLES = Object.keys(STYLES).filter(k => STYLES[k].real);
const leadName = st => ({ cowbell: '🔔 Cowbell', toy: '🐷 Toy Lead', stab: '🎹 Synth', bright: '🎹 Synth', vox: '🗣️ Vocal Chops' })[STYLES[st].lead];

function newPhonk(style = 'Drift Phonk') {
  return { style, tempo: STYLES[style].tempo, key: 1, bars: 4, melody: STYLES[style].melodyNotes.slice(), cowbell: true, bass: true, drums: true, hatsOnly: false };
}
function setPhonkStyle(p, style) { if (p.style !== style) { p.style = style; p.tempo = STYLES[style].tempo; p.melody = STYLES[style].melodyNotes.slice(); } }
const phonkName = p => `${p.style} ${Math.round(p.tempo)} BPM`;
function newMelody(p) {
  const st = STYLES[p.style], scale = st.scale;
  const busy = p.style === 'Drift Phonk' || p.style === 'Rage Phonk' ? 0.75 : st.isFunk ? 0.6 : 0.45;
  const pick = () => scale[Math.floor(Math.random() * scale.length)];
  const half = []; for (let i = 0; i < 16; i++) half.push(i === 0 ? 0 : (Math.random() < busy ? pick() : null));
  const second = half.slice(); for (let i = 10; i < 16; i++) second[i] = Math.random() < busy ? pick() : null;
  p.melody = half.concat(second);
}

function renderPhonk(p) {
  const st = STYLES[p.style];
  const stepLength = 60 / p.tempo / 4;
  const step = Math.floor(stepLength * SR);
  const total = 16 * p.bars;
  const len = total * step + Math.floor(1.3 * SR);
  const out = new Float32Array(len);
  const add = (s, at, gain) => { for (let i = 0; i < s.length && at + i < len; i++) out[at + i] += s[i] * gain; };
  const d = st.drums;
  const hit = (pat, i) => pat[i % 16];
  const keyShift = p.key >= 6 ? p.key - 12 : p.key;
  const cowbellHz = semi => 523.25 * Math.pow(2, (keyShift + semi) / 12);
  const bassHz = semi => { let s = semi % 12; if (s > 5) s -= 12; if (s < -6) s += 12; return 65.41 * Math.pow(2, (keyShift + s) / 12); };

  if (p.drums) {
    const kick = mapArr(madeSamples('Kick'), v => Math.tanh(v * 2.4));
    const sn = madeSamples('Snare'), cl = madeSamples('Clap');
    const snare = new Float32Array(Math.min(sn.length, cl.length)); for (let i = 0; i < snare.length; i++) snare[i] = sn[i] + cl[i] * 0.8;
    const hat = madeSamples('Hi-Hat');
    for (let i = 0; i < total; i++) {
      const at = i * step;
      if (!p.hatsOnly && hit(d[0], i) === 'x') add(kick, at, 0.9);
      if (!p.hatsOnly && hit(d[1], i) === 'x') add(snare, at, 0.6);
      const h = hit(d[2], i);
      if (h === 'x') add(hat, at, i % 2 === 0 ? 0.45 : 0.3);
      else if (h === 'r') for (let k = 0; k < 3; k++) add(hat, at + Math.floor(k * step / 3), 0.35 - k * 0.06);
    }
    if (st.perc) {
      const hi = tambor(260), lo = tambor(170);
      for (let i = 0; i < total; i++) {
        const c = hit(st.perc, i);
        if (c === 'h') add(hi, i * step, 0.5); else if (c === 'l') add(lo, i * step, 0.55);
      }
    }
  }

  if (p.cowbell) {
    const ln = stepLength;
    const vowels = ['ey', 'ah', 'oh', 'ah'];
    for (let i = 0; i < total; i++) {
      const n = p.melody[i % p.melody.length];
      if (n === null || n === undefined) continue;
      const accent = i % 4 === 0 ? 1 : 0.78;
      switch (st.lead) {
        case 'cowbell': add(cowbell(cowbellHz(n)), i * step, 0.5 * accent); break;
        case 'toy':
          add(toyLead(cowbellHz(n), ln * 1.6), i * step, 0.42 * accent);
          if (i % 4 === 2) add(cowbell(cowbellHz(n) * 2), i * step, 0.12);
          break;
        case 'stab': add(stab(cowbellHz(n) / 2, ln * 1.2), i * step, 0.4 * accent); break;
        case 'bright': add(stab(cowbellHz(n), ln * 0.8, true), i * step, 0.32 * accent); break;
        case 'vox': add(vox(vowels[Math.floor(i / 2) % 4], cowbellHz(n) / 2, ln * 1.5, 0.015), i * step, 0.45 * accent); break;
      }
    }
  }

  if (st.isFunk && p.drums && !p.hatsOnly) {
    const hey = phonkHitSamples('Funk Hey!'), ah = vox('ah', 165, 0.22);
    for (let bar = 0; bar < p.bars; bar++) {
      if (bar % 2 === 0) add(hey, bar * 16 * step, 0.5); else add(ah, (bar * 16 + 11) * step, 0.4);
    }
  }

  if (p.bass) {
    const freq = new Float32Array(len), amp = new Float32Array(len);
    const hits = []; let lastNote = 0;
    for (let i = 0; i < total; i++) {
      const n = p.melody[i % p.melody.length];
      if (n !== null && n !== undefined) lastNote = n;
      if (hit(d[0], i) === 'x') hits.push({ at: i * step, hz: bassHz(i % 16 === 0 ? 0 : lastNote) });
    }
    hits.forEach((h, k) => {
      const end = Math.min(len, k + 1 < hits.length ? hits[k + 1].at : len);
      const from = k > 0 ? hits[k - 1].hz : h.hz;
      for (let i = h.at; i < end; i++) {
        const t = (i - h.at) / SR;
        freq[i] = t < 0.06 ? from + (h.hz - from) * (t / 0.06) : h.hz;
        amp[i] = Math.min(1, t / 0.004) * Math.exp(-t * 1.6);
      }
    });
    let ph = 0;
    for (let i = 0; i < len; i++) if (amp[i] > 0) { ph += freq[i] / SR; out[i] += Math.tanh(3 * Math.sin(TAU * ph)) * amp[i] * 0.55; }
  }

  if (p.style === 'Night Drive') {
    let lp = 0; const phases = [0, 0, 0, 0];
    for (let bar = 0; bar < p.bars; bar++) {
      const root = p.melody[(bar * 16) % p.melody.length] ?? 0;
      const hz = [0, 3, 7, 12].map(x => cowbellHz(root + x) / 4);
      for (let i = bar * 16 * step; i < Math.min(len, (bar + 1) * 16 * step); i++) {
        let s = 0;
        for (let v = 0; v < 4; v++) { phases[v] += hz[v] * (v % 2 === 0 ? 1.003 : 0.997) / SR; s += 2 * frac(phases[v]) - 1; }
        lp += (s - lp) * 0.04;
        out[i] += lp * 0.09;
      }
    }
  }

  for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i] * st.drive);
  if (p.style === 'Memphis') tape(out);
  return out;
}

function cowbell(hz) {
  let p1 = 0, p2 = 0, lp = 0, low = 0;
  return make(0.32, t => {
    p1 += hz / SR; p2 += hz * 1.48 / SR;
    const s = (frac(p1) < 0.5 ? 1 : -1) * 0.6 + (frac(p2) < 0.5 ? 1 : -1) * 0.4;
    lp += (s - lp) * 0.45; low += (lp - low) * 0.03;
    const env = Math.min(1, t / 0.002) * (0.7 * Math.exp(-t * 30) + 0.3 * Math.exp(-t * 7));
    return (lp - low) * env;
  });
}
function toyLead(hz, length) {
  let ph = 0, ph2 = 0, lp = 0;
  return make(length + 0.12, t => {
    const blip = 1 + 0.06 * Math.exp(-t * 60);
    const wobble = 1 + 0.008 * Math.sin(TAU * 6 * t) * Math.min(1, t / 0.1);
    ph += hz * blip * wobble / SR; ph2 += hz * 2 * blip * wobble / SR;
    const pulse = frac(ph) < 0.25 ? 1 : -0.33;
    const s = pulse * 0.7 + Math.sin(TAU * ph2) * 0.35;
    lp += (s - lp) * 0.35;
    const env = Math.min(1, t / 0.003) * (t < length ? Math.exp(-t * 3) : Math.exp(-length * 3) * Math.exp(-(t - length) * 40));
    return lp * env;
  });
}
function tambor(hz) {
  let ph = 0, hp = 0, prev = 0;
  return make(0.22, t => {
    ph += hz * (1 + 0.6 * Math.exp(-t * 60)) / SR;
    const n = rnd(); hp = 0.7 * (hp + n - prev); prev = n;
    return Math.sin(TAU * ph) * Math.exp(-t * 16) * 0.9 + hp * Math.exp(-t * 70) * 0.35;
  });
}
function stab(hz, length, bright = false) {
  const ph = [0, 0.33, 0.66], det = [0.992, 1, 1.009]; let lp = 0;
  return make(length + 0.08, t => {
    const bend = bright ? 1 + 0.03 * Math.sin(TAU * 7 * t) : 1;
    let s = 0;
    for (let v = 0; v < 3; v++) { ph[v] += hz * det[v] * bend / SR; s += 2 * frac(ph[v]) - 1; }
    const cut = (bright ? 0.25 : 0.06) + 0.45 * Math.exp(-t * (bright ? 8 : 18));
    lp += (s / 3 - lp) * Math.min(cut, 0.95);
    const env = Math.min(1, t / 0.003) * (t < length ? Math.exp(-t * 4) : Math.exp(-length * 4) * Math.exp(-(t - length) * 50));
    return lp * env * 1.4;
  });
}
function voxBand(f, q) {
  const w = TAU * f / SR, al = Math.sin(w) / (2 * q), n = 1 + al;
  const a0 = al / n, a2 = -al / n, b1 = -2 * Math.cos(w) / n, b2 = (1 - al) / n;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => { const y = a0 * x + a2 * x2 - b1 * y1 - b2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
function vox(vowel, pitch, length, breath = 0.06) {
  const f = { ey: [480, 2000, 2700], ah: [750, 1200, 2600], oh: [500, 850, 2500] }[vowel];
  const b = [voxBand(f[0], 6), voxBand(f[1], 9), voxBand(f[2], 10)];
  let ph = 0;
  const raw = make(length, t => {
    const hz = pitch * (1.08 - 0.15 * t / length);
    ph += hz / SR;
    const sw = 2 * frac(ph) - 1;
    const air = rnd() * (t < breath ? 1 : 0.15);
    const src = t < breath ? air : sw + air * 0.3;
    const v = b[0](src) + b[1](src) * 0.7 + b[2](src) * 0.3;
    const env = Math.min(1, t / 0.01) * Math.min(1, (length - t) / 0.06);
    return v * env;
  });
  let peak = 0.0001; for (const v of raw) peak = Math.max(peak, Math.abs(v));
  return mapArr(raw, v => Math.tanh(v / peak * 1.8) * 0.8);
}
function tape(s) {
  let held = 0, lp = 0;
  for (let i = 0; i < s.length; i++) {
    if (i % 3 === 0) held = Math.round(s[i] * 24) / 24;
    lp += (held - lp) * 0.3;
    const crackle = Math.floor(Math.random() * 9000) === 0 ? (Math.random() - 0.5) : 0;
    s[i] = lp + crackle + (Math.random() * 0.016 - 0.008);
  }
}

const PHONK_HITS = [
  ['Phonk Cowbell', '🔔'], ['808 Slide', '🎛️'], ['Phonk Kick', '🥾'], ['Hat Roll', '🎩'], ['Funk Hey!', '🗣️'], ['Baile Whistle', '😙'],
  ['Tuin Bass', '📉'], ['Toy Lead Riff', '🐷'], ['Funk Ohh', '😮'], ['Tamborzão Loop', '🪘'], ['Funk Stab', '🎹'], ['Automotivo Synth', '🚗'], ['Montagem Chop', '🎤'],
].map(([name, emoji]) => ({ name, emoji }));
const PHONK_HIT_NAMES = ['Phonk Cowbell', '808 Slide', 'Phonk Kick', 'Hat Roll', 'Toy Lead Riff', 'Funk Hey!', 'Tuin Bass'];
const FUNK_HIT_NAMES = ['Funk Hey!', 'Funk Ohh', 'Baile Whistle', 'Tuin Bass', 'Tamborzão Loop', 'Funk Stab', 'Automotivo Synth', 'Montagem Chop'];

function phonkHitSamples(name) {
  switch (name) {
    case 'Phonk Cowbell': return concat(cowbell(554), mapArr(cowbell(554), v => v * 0.5));
    case '808 Slide': { let ph = 0; return make(1.6, t => { ph += (t < 0.25 ? 98 : 98 - 40 * Math.min(1, (t - 0.25) / 0.2)) / SR; return Math.tanh(3 * Math.sin(TAU * ph)) * Math.min(1, t / 0.004) * Math.exp(-t * 1.4) * 0.8; }); }
    case 'Phonk Kick': return mapArr(madeSamples('Kick'), v => Math.tanh(v * 3));
    case 'Hat Roll': {
      const hat = madeSamples('Hi-Hat'), out = new Float32Array(Math.floor(0.9 * SR));
      for (let k = 0; k < 12; k++) { const at = Math.floor(k * 0.06 * SR); for (let i = 0; i < hat.length && at + i < out.length; i++) out[at + i] += hat[i] * (0.4 + k * 0.05); }
      return out;
    }
    case 'Funk Hey!': return vox('ey', 210, 0.32);
    case 'Funk Ohh': return vox('oh', 150, 0.6, 0.03);
    case 'Baile Whistle': {
      const parts = [];
      for (const [len, gap] of [[0.32, 0.08], [0.12, 0.06], [0.14, 0.2]]) {
        let ph = 0;
        parts.push(make(len, t => {
          const trill = 0.55 + 0.45 * Math.sin(TAU * 32 * t);
          ph += (2900 + 120 * Math.sin(TAU * 32 * t)) / SR;
          const env = Math.min(1, t / 0.01) * Math.min(1, (len - t) / 0.02);
          return Math.sin(TAU * ph) * trill * env * 0.5 + (Math.random() * 0.08 - 0.04) * env;
        }));
        parts.push(silence(gap));
      }
      return concat(...parts);
    }
    case 'Tuin Bass': { let ph = 0; return make(0.9, t => { ph += (60 + 260 * Math.exp(-t * 5)) / SR; return Math.tanh(4 * Math.sin(TAU * ph)) * Math.min(1, t / 0.003) * Math.exp(-t * 2.2) * 0.75; }); }
    case 'Toy Lead Riff': { const p = newPhonk('Funk Phonk'); p.bars = 2; p.drums = false; p.bass = false; return renderPhonk(p); }
    case 'Tamborzão Loop': { const p = newPhonk('Funk Carioca'); p.bars = 2; p.cowbell = false; p.bass = false; return renderPhonk(p); }
    case 'Funk Stab': return mapArr(stab(196, 0.25), v => Math.tanh(v * 2));
    case 'Automotivo Synth': { const p = newPhonk('Automotivo'); p.bars = 1; p.drums = false; p.bass = false; return renderPhonk(p); }
    case 'Montagem Chop': return concat(vox('ah', 220, 0.18, 0.01), silence(0.05), vox('ey', 247, 0.18, 0.01), silence(0.05), vox('oh', 196, 0.35, 0.01));
  }
  return new Float32Array(1);
}

// MARK: - Phonk Songs (full tracks)
const TRACKS = [
  ['Midnight Drift', '🏎', 'Drift Phonk', 140, 1, '0 0 7 0 0 8 0 7 0 0 5 0 3 . 1 .  0 0 7 0 0 8 0 10 12 . 10 . 8 7 5 3', '12 . 12 10 . 8 . 7 . 8 . 7 5 . 3 .  12 . 12 10 . 8 . 7 . 5 . 3 1 . 0 .'],
  ['Cowbell Cartel', '🔔', 'Drift Phonk', 145, 7, '0 . 0 3 . 5 . 3 0 . 0 7 . 8 7 5  0 . 0 3 . 5 . 3 0 . 12 10 8 7 5 3', '8 8 7 . 5 5 3 . 1 1 0 . 1 3 5 .  8 8 7 . 5 5 3 . 1 . 3 . 1 . 0 .'],
  ['Favela Engine', '🇧🇷', 'Brazilian Phonk', 130, 5, '0 . . 0 . . 7 . 0 . 8 . 7 . . .  0 . . 0 . . 10 . 8 . 7 . 5 . 3 .', '12 . . 12 . . 10 . 8 . . 7 . . 5 .  3 . . 3 . . 5 . 7 . 8 . 7 . . .'],
  ['Samba Sinistro', '🌴', 'Brazilian Phonk', 132, 10, '0 . 0 . . 3 . 0 . 5 . . 3 . 1 .  0 . 0 . . 3 . 0 . 7 . . 8 . 7 .', '12 . 10 . . 8 . 7 . 8 . . 7 . 5 .  3 . 5 . . 7 . 8 . 7 . . 5 . 3 .'],
  ['Cassette Ghost', '📼', 'Memphis', 128, 9, '0 . 0 . 1 . . 0 . 0 . 3 . . . .  0 . 0 . 1 . . 0 . 5 . 3 . 1 . .', '7 . 7 . 8 . . 7 . 5 . 3 . . . .  0 . 0 . 1 . . 3 . 1 . 0 . . . .'],
  ['Graveyard Shift', '💀', 'Memphis', 124, 6, '0 . . 0 3 . . 0 . . 1 . 0 . . .  0 . . 0 3 . . 5 . . 3 . 1 . 0 .', '8 . . 7 . . 5 . 3 . . 1 . . 0 .  8 . . 7 . . 10 . 8 . 7 . 5 . 3 .'],
  ['Neon Overpass', '🌃', 'Night Drive', 118, 2, '0 . 3 . 7 . 10 . 8 . 7 . 3 . 7 .  -2 . 3 . 7 . 8 . 7 . 5 . 3 . 1 .', '-4 . 0 . 3 . 7 . 5 . 3 . 0 . 3 .  -5 . -2 . 3 . 5 . 3 . 1 . 0 . . .'],
  ['Demon Mode', '😈', 'Rage Phonk', 160, 4, '0 0 0 12 0 0 13 0 0 0 12 0 10 0 8 0  0 0 0 12 0 0 13 0 15 13 12 10 8 7 5 1', '12 12 . 10 10 . 8 8 . 7 7 . 5 . 3 .  1 1 . 0 0 . 1 1 . 3 3 . 5 . 7 .'],
  ['Junkyard Contraption', '🐷', 'Funk Phonk', 130, 0, '0 . 4 . 7 . 4 5 7 . 9 . 7 . 4 .  0 . 4 . 7 . 9 . 12 . 9 7 5 4 2 .', '9 . 9 7 . 5 . 4 5 . 4 2 . 0 . .  9 . 9 7 . 5 . 4 7 . 5 4 2 . 0 .'],
  ['Wobbly Wheels', '🛞', 'Funk Phonk', 128, 5, '0 0 . 7 . 5 4 . 2 . 4 . 0 . . .  0 0 . 7 . 9 10 . 9 . 7 . 5 . 4 .', '12 . 10 . 9 . 7 . 9 . 7 . 5 4 2 .  0 . 2 . 4 . 5 . 7 . 4 . 2 . 0 .'],
  ['Mandelão Turbo', '🔊', 'Funk Phonk', 135, 9, '0 . 0 . 10 . 0 . 7 . 0 . 5 4 . .  0 . 0 . 10 . 12 . 10 . 9 . 7 . 5 .', '7 7 . 5 5 . 4 . 2 . 4 . 5 . 7 .  10 10 . 9 9 . 7 . 5 . 4 . 2 . 0 .'],
  ['Toy Box Montagem', '🧸', 'Funk Phonk', 130, 3, '0 . 2 4 . 7 . 4 . 2 0 . -3 . 0 .  0 . 2 4 . 7 . 9 . 7 4 . 2 . 0 .', '12 . . 9 . . 7 . 9 . 7 . 4 . 2 .  4 . . 2 . . 0 . 2 . 4 . 7 . . .'],
  ['Pig Engine Bounce', '🚜', 'Funk Phonk', 140, 7, '0 4 7 . 4 7 9 . 7 9 12 . 9 7 4 .  0 4 7 . 4 7 9 . 10 9 7 5 4 2 0 .', '5 . 5 4 . 2 . 0 2 . 4 . 5 . 7 .  9 . 9 7 . 5 . 4 5 . 4 2 . 0 . .'],
  ['Baile da Quebrada', '🪘', 'Funk Carioca', 130, 2, '0 . . 0 . . 3 . . 0 . . 5 . 3 .  0 . . 0 . . 7 . . 5 . . 3 . 2 .', '7 . . 7 . . 8 . . 7 . . 5 . 3 .  3 . . 3 . . 5 . . 3 . . 2 . 0 .'],
  ['Paredão Pesado', '🔊', 'Mandelão', 130, 0, '0 . . . . . 0 . . . 3 . . . . .  0 . . . . . 0 . . . 5 . 3 . . .', '7 . . . . . 7 . . . 8 . . . . .  5 . . . . . 3 . . . 2 . 0 . . .'],
  ['Automotivo Neon', '🚗', 'Automotivo', 135, 5, '12 . 12 . 15 . 12 . 10 . 12 . . . 7 .  12 . 12 . 15 . 17 . 15 . 12 . 10 . 7 .', '15 . 15 . 14 . 12 . 10 . 12 . . . 14 .  15 . 17 . 15 . 14 . 12 . 10 . 7 . . .'],
  ['Bruxaria da Meia-Noite', '🧙', 'Bruxaria', 140, 8, '0 1 0 . 7 . 6 . 0 1 0 . 8 . 7 .  0 1 0 . 7 . 6 . 3 . 1 . 0 . . .', '12 . 13 . 12 . 6 . 7 . 8 . 7 . 6 .  0 1 0 . 3 . 1 . 0 . 1 . 0 . . .'],
  ['Montagem do Morro', '🗣️', 'Montagem', 130, 9, '0 . 0 . 3 . 0 . 5 . 3 . 0 . . .  0 . 0 . 3 . 7 . 5 . 3 . 2 . 0 .', '7 . 7 . 8 . 7 . 5 . 3 . 2 . . .  3 . 3 . 5 . 3 . 2 . 0 . -2 . 0 .'],
].map(([name, emoji, style, tempo, key, hook, answer]) => ({ name, emoji, style, tempo, key, hook: notes(hook), answer: notes(answer) }));
const ARRANGEMENT = [['intro', 4], ['build', 4], ['drop', 8], ['dropB', 8], ['breakdown', 4], ['roll', 2], ['drop', 8], ['dropB', 8], ['outro', 4]];
const trackDuration = t => ARRANGEMENT.reduce((a, b) => a + b[1], 0) * 240 / t.tempo;
function trackInfo(t) {
  const d = Math.round(trackDuration(t));
  return `${t.style} · ${t.tempo} BPM · ${KEY_NAMES[t.key]} · ${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')}`;
}

function renderTrack(t) {
  const barLen = Math.floor(60 / t.tempo / 4 * SR) * 16;
  const totalBars = ARRANGEMENT.reduce((a, b) => a + b[1], 0);
  const songEnd = totalBars * barLen;
  const out = new Float32Array(songEnd + Math.floor(2 * SR));
  const add = (s, at, gain = 1) => { for (let i = 0; i < s.length; i++) { const k = at + i; if (k >= 0 && k < out.length) out[k] += s[i] * gain; } };
  const riser = madeSamples('Riser'), impact = madeSamples('Bass Drop');
  const whistle = phonkHitSamples('Baile Whistle'), ohh = phonkHitSamples('Funk Ohh'), tuin = phonkHitSamples('Tuin Bass');
  const isFunk = STYLES[t.style].isFunk;
  let bar = 0, previous = null;
  for (const [part, bars] of ARRANGEMENT) {
    const p = newPhonk(t.style);
    p.tempo = t.tempo; p.key = t.key; p.bars = bars;
    p.melody = part === 'dropB' || part === 'breakdown' ? t.answer : t.hook;
    let muffle = null, gain = 1;
    switch (part) {
      case 'intro': p.bass = false; p.drums = false; muffle = 0.06; break;
      case 'build': p.bass = false; p.hatsOnly = true; muffle = 0.18; break;
      case 'breakdown': p.drums = false; muffle = 0.25; gain = 0.5; break;
      case 'roll': p.bass = false; p.hatsOnly = true; break;
      case 'outro': p.drums = false; break;
    }
    const s = renderPhonk(p);
    if (muffle !== null) { let lp = 0; for (let i = 0; i < s.length; i++) { lp += (s[i] - lp) * muffle; s[i] = lp * 1.4; } }
    const at = bar * barLen;
    add(s, at, gain);
    const end = at + bars * barLen;
    if (part === 'build' || part === 'roll') add(riser, end - riser.length, 0.35);
    if (part === 'drop' && (previous === 'build' || previous === 'roll')) add(impact, at, 0.45);
    if (isFunk) {
      if (part === 'drop' || part === 'dropB') add(whistle, at, 0.35);
      if (part === 'build' || part === 'roll') add(ohh, end - barLen, 0.45);
      if (part === 'drop' || part === 'dropB') for (let b = 3; b < bars; b += 4) add(tuin, at + b * barLen + Math.floor(barLen * 3 / 4), 0.4);
    }
    previous = part; bar += bars;
  }
  const outroStart = songEnd - 4 * barLen;
  for (let i = outroStart; i < songEnd; i++) out[i] *= 1 - 0.6 * (i - outroStart) / (songEnd - outroStart);
  const stopStart = songEnd - barLen;
  const stopped = tapeStop(out.subarray(stopStart, songEnd));
  for (let i = stopStart; i < out.length; i++) out[i] = i - stopStart < stopped.length ? stopped[i - stopStart] : 0;
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 1.05) * 0.95;
  return out;
}
function tapeStop(s) {
  const out = []; let pos = 0, rate = 1;
  const slow = 1 / s.length;
  while (rate > 0.02 && Math.floor(pos) + 1 < s.length) {
    const i = Math.floor(pos), f = pos - i;
    out.push(s[i] * (1 - f) + s[i + 1] * f);
    pos += rate; rate -= slow * 1.6;
  }
  const fade = Math.min(out.length, 2000);
  for (let k = 0; k < fade; k++) out[out.length - 1 - k] *= k / fade;
  return Float32Array.from(out);
}

/// Like the Mac's writeWAV: keep peaks under 0.98.
function normalizePeak(s) {
  let peak = 0; for (let i = 0; i < s.length; i++) { const a = Math.abs(s[i]); if (a > peak) peak = a; }
  if (peak > 0.98) { const g = 0.98 / peak; for (let i = 0; i < s.length; i++) s[i] *= g; }
  return s;
}
