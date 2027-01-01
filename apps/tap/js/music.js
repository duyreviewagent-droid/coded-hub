// Music engine: song data → timed events → studio-style render in an OfflineAudioContext (two stems:
// the backing band and the part you are tapping, which drops out when you miss) → tap chart.
export const SR = 44100;
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], mixo: [0, 2, 4, 5, 7, 9, 10] };

function degMidi(song, deg, base) {
  const sc = SCALES[song.scale];
  const sharp = deg % 1 !== 0 ? 1 : 0, d = Math.floor(deg);
  const oct = Math.floor(d / 7), i = ((d % 7) + 7) % 7;
  return base + oct * 12 + sc[i] + sharp;
}
function parseChord(tok) {
  const m = /^(\d)(\^)?(7)?(\^)?$/.exec(tok);
  return { deg: +m[1], raise: !!(m[2] || m[4]), seventh: !!m[3] };
}
// chord tones as midi numbers around `center`, voice-led into one octave span
function voicing(song, ch, center) {
  const degs = [ch.deg, ch.deg + 2, ch.deg + 4]; if (ch.seventh) degs.push(ch.deg + 6);
  const out = degs.map((d, i) => {
    let m = degMidi(song, d, song.key) + (i === 1 && ch.raise ? 1 : 0);
    while (m < center - 6) m += 12; while (m >= center + 6) m -= 12; return m;
  });
  return out.sort((a, b) => a - b);
}

// ---------------------------------------------------------------- composer
export function compose(song) {
  if (song._ev) return song._ev;
  const sd = 60 / song.bpm / 4, bar = sd * 16, sw = song.swing || 0;
  const T = st => (st + (st % 2 ? sw : 0)) * sd;
  const ev = [], marks = [];
  for (let b = 0; b < 4; b++) ev.push({ t: T(b * 4), step: b * 4, part: 'stick', inst: 'stick', vel: b ? 0.8 : 1, stem: 0 });
  let barNo = 1;
  const DEF_FILL = { k: 'x.......x.......', s: '....X.....g.XXXX', t: '........1.2.3...' };
  for (const sec of song.sections) {
    const tap = new Set(sec.tap || []);
    if (tap.has('snare')) tap.add('tom');
    const add = e => { e.stem = tap.has(e.part) ? 1 : 0; e.sec = sec.n; ev.push(e); return e; };
    const prog = song.chords[sec.prog || 'main'], cb = sec.chordBars || song.chordBars || 1;
    marks.push({ n: sec.n, t: T(barNo * 16), end: T((barNo + sec.bars) * 16), energy: sec.drums ? (sec.lead || sec.gtr === 'big' || sec.impact ? 1 : 0.7) : (sec.roll ? 0.8 : 0.35) });
    const chordAt = b => parseChord(prog[Math.floor(b / cb) % prog.length]);
    if (sec.impact) add({ t: T(barNo * 16), step: barNo * 16, part: 'fx', inst: 'impact', vel: 1 });
    if (sec.roll) add({ t: T(barNo * 16), step: barNo * 16, part: 'fx', inst: 'riser', dur: sec.bars * bar, vel: 1 });
    for (let b = 0; b < sec.bars; b++) {
      const s0 = (barNo + b) * 16, ch = chordAt(b), last = b === sec.bars - 1;
      // drums
      if (sec.drums) {
        let pat = song.drums[sec.drums];
        if (last && sec.fill) pat = song.fill || DEF_FILL;
        for (const [key, inst] of [['k', 'kick'], ['s', 'snare'], ['h', 'hat'], ['o', 'ohat'], ['r', 'ride'], ['t', 'tom']]) {
          let str = pat[key]; if (!str) continue; if (Array.isArray(str)) str = str[b % str.length];
          for (let i = 0; i < 16; i++) {
            const c = str[i]; if (!c || c === '.') continue;
            const vel = c === 'X' ? 1.1 : c === 'g' ? 0.3 : 1;
            const part = inst === 'kick' ? 'kick' : inst === 'snare' ? 'snare' : inst === 'tom' ? 'tom' : 'cym';
            add({ t: T(s0 + i), step: s0 + i, part, inst: inst === 'tom' ? 'tom' + c : inst, vel, ghost: c === 'g' });
          }
        }
        if (b === 0 && sec.crash !== false) add({ t: T(s0), step: s0, part: 'cym', inst: 'crash', vel: 1 });
      }
      // bass
      if (sec.bass) {
        let str = song.bass[sec.bass]; if (Array.isArray(str)) str = str[b % str.length];
        const root = degMidi(song, ch.deg, song.bassBase);
        for (let i = 0; i < 16; i++) {
          const c = str[i]; if (c === '.' || c === '-') continue;
          let j = i + 1; while (j < 16 && str[j] === '-') j++;
          const midi = c === 'o' ? root + 12 : c === '5' ? degMidi(song, ch.deg + 4, song.bassBase) : c === '3' ? degMidi(song, ch.deg + 2, song.bassBase) : root;
          add({ t: T(s0 + i), step: s0 + i, part: 'bass', inst: song.bassInst, midi, dur: (j - i) * sd * 0.92, vel: c === 'o' ? 0.9 : 1, pop: c === 'o' });
        }
      }
      // pads
      if (sec.pad && b % cb === 0) add({ t: T(s0), step: s0, part: 'pad', inst: song.padInst || 'synthPad', midis: voicing(song, ch, 62), dur: bar * Math.min(cb, sec.bars - b), vel: 1 });
      // chord comping (Rhodes, clav)
      if (sec.comp) {
        const str = song.comp[sec.comp], mids = voicing(song, ch, 64);
        for (let i = 0; i < 16; i++) {
          const c = str[i]; if (c === '.' || c === '-') continue;
          let j = i + 1; while (j < 16 && str[j] === '-') j++;
          add({ t: T(s0 + i), step: s0 + i, part: 'comp', inst: song.compInst, midis: mids, dur: c === 'g' ? sd * 0.45 : (j - i) * sd * 0.95, vel: c === 'g' ? 0.45 : 1, ghost: c === 'g' });
        }
      }
      // arpeggio
      if (sec.arp) {
        const v = voicing(song, ch, 66), tones = [v[0], v[1], v[2], v[0] + 12];
        const order = [0, 1, 2, 3, 2, 1, 2, 3];
        for (let i = 0; i < 16; i++) add({ t: T(s0 + i), step: s0 + i, part: 'arp', inst: song.arpInst, midi: tones[order[i % 8]], dur: sd * 0.9, vel: i % 4 === 0 ? 1 : 0.7, pan: i % 2 ? 0.3 : -0.3 });
      }
      // rhythm guitar
      if (sec.gtr) {
        const str = song.gtr[sec.gtr], root = degMidi(song, ch.deg, song.gtrBase);
        for (let i = 0; i < 16; i++) {
          const c = str[i]; if (c === '.' || c === '-') continue;
          let j = i + 1; while (j < 16 && str[j] === '-') j++;
          const palm = c === 'p';
          add({ t: T(s0 + i), step: s0 + i, part: 'gtr', inst: 'power', midi: root, dur: palm ? sd * 0.9 : (j - i) * sd * 0.97, vel: palm ? 0.8 : 1, palm, ghost: false });
        }
      }
      // snare roll build-up
      if (sec.roll) {
        const left = sec.bars - b, div = left > 2 ? 4 : left === 2 ? 2 : 1;
        for (let i = 0; i < 16; i += div) add({ t: T(s0 + i), step: s0 + i, part: 'snare', inst: 'snare', vel: 0.45 + 0.55 * ((b * 16 + i) / (sec.bars * 16)) });
      }
    }
    // melodies (lead line or guitar riff), looped over the section
    const melKey = sec.lead || sec.riff;
    if (melKey) {
      const mel = song.lead[melKey], loop = Math.ceil(Math.max(...mel.map(n => n[0] + n[1])) / 16);
      const riff = !!sec.riff, base = riff ? song.gtrBase : song.leadBase;
      for (let rep = 0; rep * loop < sec.bars; rep++) for (const [st, len, deg] of mel) {
        const s = (barNo + rep * loop) * 16 + st; if (s >= (barNo + sec.bars) * 16) continue;
        const midi = degMidi(song, deg, base);
        const harm = (sec.harm || []).map(h => degMidi(song, deg + h, base));
        add({ t: T(s), step: s, part: riff ? 'gtr' : 'lead', inst: riff ? 'power' : (sec.leadInst || song.leadInst), midi, midis: harm, dur: len * sd * 0.94, vel: 1, palm: riff && len <= 2 });
      }
    }
    barNo += sec.bars;
    if (sec.end) {
      const s = barNo * 16, t = T(s);
      tap.add('final');
      add({ t, step: s, part: 'final', inst: 'kick', vel: 1.1 });
      add({ t, step: s, part: 'final', inst: 'crash', vel: 1.1 });
      add({ t, step: s, part: 'final', inst: song.bassInst, midi: degMidi(song, 0, song.bassBase), dur: 3, vel: 1 });
      const endInst = song.endInst || song.padInst || 'synthPad';
      if (endInst === 'power') add({ t, step: s, part: 'final', inst: 'power', midi: degMidi(song, 0, song.gtrBase), dur: 3.2, vel: 1, hold: true });
      else add({ t, step: s, part: 'final', inst: endInst, midis: voicing(song, parseChord('0'), 62), dur: 3.4, vel: 1, hold: true });
      if (song.leadInst && endInst !== 'power') add({ t, step: s, part: 'final', inst: song.leadInst === 'bell' ? 'bell' : song.leadInst, midi: degMidi(song, 7, song.leadBase - 12), dur: 2.6, vel: 0.8 });
      if (endInst === 'power') add({ t, step: s, part: 'final', inst: 'leadGtr', midi: degMidi(song, 7, song.leadBase), dur: 3, vel: 0.9 });
    }
  }
  ev.sort((a, b) => a.t - b.t);
  const length = T(barNo * 16) + 4;
  song._ev = { ev, marks, length, sd, bar, beat: sd * 4, firstBeat: 0 };
  return song._ev;
}

// ---------------------------------------------------------------- chart
const HOLDABLE = new Set(['lead', 'pad', 'comp', 'gtr', 'final']);
export const DIFFS = {
  easy: { label: 'Easy', gap: 0.5, holdMin: 0.9 },
  normal: { label: 'Normal', gap: 0.28, holdMin: 0.5 },
  hard: { label: 'Hard', gap: 0.16, holdMin: 0.4 },
  expert: { label: 'Expert', gap: 0.07, holdMin: 0.35 },
};
export function buildChart(song, diff) {
  const { ev, beat } = compose(song), D = DIFFS[diff];
  let c = ev.filter(e => e.stem === 1 && !e.ghost && e.part !== 'fx' && e.part !== 'cym' && (e.vel ?? 1) >= 0.5)
    .map(e => ({ t: e.t, dur: e.dur || 0, part: e.part, step: e.step, hold: HOLDABLE.has(e.part) || e.hold }));
  c.sort((a, b) => a.t - b.t);
  const merged = [];
  for (const n of c) {
    const p = merged[merged.length - 1];
    if (p && n.t - p.t < 0.035) { if (n.hold && n.dur > p.dur) { p.dur = n.dur; p.hold = true; } if (n.part === 'final') p.part = 'final'; continue; }
    merged.push({ ...n });
  }
  for (const n of merged) {
    n.len = n.hold && n.dur >= Math.max(D.holdMin, beat * 0.95) ? n.dur - Math.min(0.15, beat * 0.25) : 0;
    if (n.part === 'final') n.len = Math.max(n.len ? beat * 2 : 0, beat * 2);
    const st = n.step % 16;
    n.strength = (st === 0 ? 4 : st % 4 === 0 ? 3 : st % 2 === 0 ? 2 : 1) + (n.len ? 0.5 : 0) + (n.part === 'final' ? 10 : 0);
    n.sub = st % 4 === 0 ? 4 : st % 2 === 0 ? 8 : 16;
  }
  // keep the strongest notes that are at least `gap` seconds apart from each other
  const order = merged.slice().sort((a, b) => b.strength - a.strength || a.t - b.t), kept = [];
  for (const n of order) {
    const ok = kept.every(k => n.t >= k.t + k.len + D.gap - 1e-6 || k.t >= n.t + n.len + D.gap - 1e-6);
    if (ok) kept.push(n);
  }
  kept.sort((a, b) => a.t - b.t);
  return kept.map((n, i) => ({ i, t: n.t, len: n.len, sub: n.sub, final: n.part === 'final' }));
}

// ---------------------------------------------------------------- synthesis helpers
const curves = new Map();
function shaperCurve(k) {
  if (curves.has(k)) return curves.get(k);
  const n = 2048, c = new Float32Array(n), d = Math.tanh(k);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x) / d; }
  curves.set(k, c); return c;
}
function noiseBuf(ac, secs = 2) {
  const b = ac.createBuffer(1, Math.floor(SR * secs), SR), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function makeIR(ac, secs, decay) {
  const len = Math.floor(SR * secs), b = ac.createBuffer(2, len, SR);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let lp = 0;
    for (let i = 0; i < len; i++) {
      const x = i / len, a = 0.15 + 0.8 * x;              // darker as it decays (air absorption)
      lp += (Math.random() * 2 - 1 - lp) * (1 - a * 0.9);
      const pre = i < SR * 0.012 ? 0 : 1;
      d[i] = lp * Math.pow(1 - x, decay) * pre * (i < SR * 0.08 && Math.random() < 0.004 ? 3 : 1);
    }
  }
  return b;
}
function adsr(p, t, dur, a, d, s, r, peak) {
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + a);
  p.setTargetAtTime(peak * s, t + a, d);
  const rel = t + Math.max(dur, a + 0.001);
  p.setTargetAtTime(0, rel, r);
  return rel + r * 6;
}
function voice(ac, out, t, dur, f, o) {
  const g = ac.createGain(), flt = ac.createBiquadFilter();
  flt.type = 'lowpass'; flt.Q.value = o.q ?? 0.7;
  const c0 = o.cut ?? 5000, cp = o.cutPeak ?? c0;
  if (o.swell) { flt.frequency.setValueAtTime(c0, t); flt.frequency.linearRampToValueAtTime(cp, t + o.swell); flt.frequency.setTargetAtTime(c0 * 1.6, t + o.swell, 0.3); }
  else { flt.frequency.setValueAtTime(Math.min(cp, 18000), t); flt.frequency.setTargetAtTime(c0, t + 0.002, o.fd ?? 0.15); }
  const end = adsr(g.gain, t, dur, o.a ?? 0.005, o.d ?? 0.3, o.s ?? 0.7, o.r ?? 0.1, o.vel ?? 0.2);
  let lfoG = null;
  if (o.vib) {
    const lfo = ac.createOscillator(); lfo.frequency.value = 5.3 + Math.random() * 0.6;
    lfoG = ac.createGain(); lfoG.gain.setValueAtTime(0, t); lfoG.gain.linearRampToValueAtTime(o.vib, t + Math.min(0.5, dur * 0.7) + 0.05);
    lfo.connect(lfoG); lfo.start(t); lfo.stop(end);
  }
  if (o.wob) {
    const l = ac.createOscillator(); l.frequency.value = o.wob[0]; const lg = ac.createGain(); lg.gain.value = o.wob[1];
    l.connect(lg).connect(flt.frequency); l.start(t); l.stop(end);
  }
  for (const [type, mult, det, lvl] of o.osc) {
    const os = ac.createOscillator(); os.type = type; os.frequency.value = f * mult; os.detune.value = det + (Math.random() - 0.5) * 3;
    const og = ac.createGain(); og.gain.value = lvl;
    os.connect(og).connect(flt); if (lfoG) lfoG.connect(os.detune);
    os.start(t); os.stop(end);
  }
  let node = flt;
  if (o.drive) { const sh = ac.createWaveShaper(); sh.curve = shaperCurve(o.drive); flt.connect(sh); node = sh; }
  if (o.hp) { const h = ac.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = o.hp; node.connect(h); node = h; }
  node.connect(g);
  if (o.pan) { const p = ac.createStereoPanner(); p.pan.value = o.pan; g.connect(p).connect(out); } else g.connect(out);
  return end;
}

const INST = {
  synthPad: { osc: [['sawtooth', 1, -10, 0.5], ['sawtooth', 1, 10, 0.5], ['triangle', 0.5, 0, 0.5]], cut: 1500, q: 0.5, a: 0.45, d: 1, s: 0.85, r: 0.8, vel: 0.16 },
  warmPad: { osc: [['sawtooth', 1, -7, 0.35], ['triangle', 1, 7, 0.7]], cut: 1000, a: 0.8, d: 1, s: 0.9, r: 1.1, vel: 0.196 },
  organ: { osc: [['sine', 1, 0, 0.6], ['sine', 2, 0, 0.4], ['sine', 3, 0, 0.25], ['sine', 4, 2, 0.12]], cut: 5000, a: 0.02, d: 1, s: 1, r: 0.08, vel: 0.13, vib: 6 },
  arpPluck: { osc: [['sawtooth', 1, -5, 0.6], ['square', 1, 5, 0.3]], cut: 700, cutPeak: 4200, fd: 0.08, a: 0.003, d: 0.15, s: 0.2, r: 0.08, vel: 0.195 },
  synthLead: { osc: [['sawtooth', 1, -7, 0.5], ['sawtooth', 1, 7, 0.5], ['square', 0.5, 0, 0.25]], cut: 2600, cutPeak: 5200, fd: 0.2, q: 1.4, a: 0.01, d: 0.3, s: 0.8, r: 0.15, vel: 0.288, vib: 18 },
  pluck: { osc: [['sawtooth', 1, -4, 0.5], ['triangle', 2, 3, 0.3], ['square', 1, 4, 0.2]], cut: 900, cutPeak: 6500, fd: 0.12, a: 0.002, d: 0.35, s: 0.15, r: 0.25, vel: 0.345 },
  supersaw: { osc: [-24, -15, -7, 0, 7, 15, 24].map(d => ['sawtooth', 1, d, 0.2]), cut: 2600, cutPeak: 7500, fd: 0.25, a: 0.005, d: 0.4, s: 0.7, r: 0.2, vel: 0.15 },
  synthBass: { osc: [['sawtooth', 1, 0, 0.6], ['square', 1, -6, 0.3], ['sine', 1, 0, 0.6]], cut: 320, cutPeak: 1700, fd: 0.07, q: 2.5, a: 0.003, d: 0.2, s: 0.6, r: 0.05, vel: 0.48 },
  subBass: { osc: [['sine', 1, 0, 1], ['triangle', 1, 0, 0.18]], cut: 900, a: 0.006, d: 0.7, s: 0.7, r: 0.08, vel: 0.7, drive: 1.6 },
  houseBass: { osc: [['sawtooth', 1, 0, 0.55], ['sine', 1, 0, 0.7]], cut: 280, cutPeak: 1500, fd: 0.06, q: 4, a: 0.003, d: 0.15, s: 0.5, r: 0.05, vel: 0.495 },
  reese: { osc: [['sawtooth', 1, -18, 0.5], ['sawtooth', 1, 18, 0.5], ['sine', 1, 0, 0.9]], cut: 420, q: 2, a: 0.02, d: 1, s: 1, r: 0.12, vel: 0.448, wob: [0.7, 240], drive: 1.8 },
  rockBass: { osc: [['sawtooth', 1, 0, 0.55], ['triangle', 1, 0, 0.7]], cut: 650, cutPeak: 2400, fd: 0.05, a: 0.002, d: 0.3, s: 0.7, r: 0.05, vel: 0.528, drive: 1.8 },
  slap: { osc: [['triangle', 1, 0, 0.8], ['sawtooth', 1, 0, 0.45]], cut: 450, cutPeak: 4500, fd: 0.045, q: 2, a: 0.002, d: 0.22, s: 0.4, r: 0.05, vel: 0.57 },
  clav: { osc: [['sawtooth', 1, 0, 0.5], ['square', 1, 0, 0.45]], cut: 2200, cutPeak: 6500, fd: 0.05, q: 4, a: 0.001, d: 0.1, s: 0.25, r: 0.04, vel: 0.13, hp: 500 },
  brass: { osc: [['sawtooth', 1, -8, 0.5], ['sawtooth', 1, 8, 0.5], ['square', 1, 0, 0.12]], cut: 700, cutPeak: 3400, swell: 0.07, a: 0.025, d: 0.3, s: 0.8, r: 0.1, vel: 0.253, vib: 9 },
};

function playInst(ac, k, e, buses) {
  const t = e.t, vel = e.vel ?? 1;
  const mids = e.midis && e.midis.length ? (e.midi != null ? [e.midi, ...e.midis] : e.midis) : [e.midi];
  switch (e.inst) {
    case 'ep': return mids.forEach((m, i) => ep(ac, buses.harm, t, e.dur, mtof(m), 0.22 * vel, i % 2 ? 0.18 : -0.18));
    case 'bell': return mids.forEach(m => bell(ac, buses.lead, t, e.dur, mtof(m), 0.4 * vel));
    case 'power': return power(ac, e.part === 'gtr' || e.part === 'final' ? buses.gtr : buses.harm, t, e.dur, mtof(e.midi), vel, e.palm);
    case 'leadGtr': return leadGtr(ac, buses.lead, t, e.dur, mtof(e.midi), vel);
    case 'brassChord': return mids.forEach((m, i) => voice(ac, buses.harm, t, e.dur, mtof(m), { ...INST.brass, vel: 0.16 * vel, pan: (i - 1) * 0.3 }));
    case 'riser': return riser(ac, k, buses.fx, t, e.dur);
    case 'impact': return impact(ac, k, buses.fx, t);
  }
  const ins = INST[e.inst];
  if (!ins) return;
  const bus = e.part === 'bass' || e.inst.endsWith('Bass') || e.inst === 'reese' || e.inst === 'slap' ? buses.bass
    : e.part === 'lead' || e.part === 'final' && /lead|pluck|saw|bell|brass/i.test(e.inst) ? buses.lead : buses.harm;
  mids.forEach((m, i) => {
    const o = { ...ins, vel: ins.vel * vel * (i ? 0.55 : 1) };
    if (e.inst === 'slap' && e.pop) { o.cutPeak = 7500; o.vel *= 1.05; }
    if (e.pan != null) o.pan = e.pan; else if (mids.length > 2) o.pan = (i / (mids.length - 1) - 0.5) * 0.6;
    if (e.inst === 'synthPad' || e.inst === 'warmPad') o.osc = ins.osc.map(([ty, mu, de, lv]) => [ty, mu, de + (i - 1) * 3, lv]);
    voice(ac, bus, t, e.dur || 0.2, mtof(m), o);
  });
}

function ep(ac, out, t, dur, f, vel, pan) {   // Rhodes-style electric piano (FM)
  const end = t + dur + 1.2;
  const car = ac.createOscillator(); car.frequency.value = f;
  const mod = ac.createOscillator(); mod.frequency.value = f; const mg = ac.createGain();
  mg.gain.setValueAtTime(f * 2.4, t); mg.gain.setTargetAtTime(f * 0.35, t, 0.35);
  mod.connect(mg).connect(car.frequency);
  const tine = ac.createOscillator(); tine.frequency.value = f * 7.02; const tg = ac.createGain();
  tg.gain.setValueAtTime(0.25, t); tg.gain.setTargetAtTime(0, t, 0.025);
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.004); g.gain.setTargetAtTime(vel * 0.3, t + 0.004, 0.9); g.gain.setTargetAtTime(0, t + dur, 0.14);
  const trem = ac.createOscillator(); trem.frequency.value = 4.8; const trg = ac.createGain(); trg.gain.value = 0.35;
  const p = ac.createStereoPanner(); p.pan.value = 0; trem.connect(trg).connect(p.pan);
  car.connect(g); tine.connect(tg).connect(g); g.connect(p).connect(out);
  for (const o of [car, mod, tine, trem]) { o.start(t); o.stop(end); }
}
function bell(ac, out, t, dur, f, vel) {      // vibraphone
  const end = t + Math.max(dur, 0.3) + 2;
  const car = ac.createOscillator(); car.frequency.value = f;
  const mod = ac.createOscillator(); mod.frequency.value = f * 4; const mg = ac.createGain();
  mg.gain.setValueAtTime(f * 1.4, t); mg.gain.setTargetAtTime(0, t, 0.12); mod.connect(mg).connect(car.frequency);
  const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.003); g.gain.setTargetAtTime(0, t + 0.003, 0.7);
  const trem = ac.createGain(); const lfo = ac.createOscillator(); lfo.frequency.value = 5.5; const lg = ac.createGain(); lg.gain.value = 0.3;
  lfo.connect(lg).connect(trem.gain); trem.gain.value = 0.8;
  car.connect(g).connect(trem).connect(out);
  for (const o of [car, mod, lfo]) { o.start(t); o.stop(end); }
}
function power(ac, out, t, dur, f, vel, palm) { // distorted rhythm guitar, double-tracked left/right
  for (const side of [-0.65, 0.65]) {
    const t0 = t + (side > 0 ? 0.007 : 0), end = t0 + dur + 0.4;
    const sum = ac.createGain(); sum.gain.value = 0.35;
    for (const [mult, lvl] of [[1, 1], [1.4983, 0.8], [2, 0.6]]) for (const det of [-6, 6]) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * mult; o.detune.value = det + side * 3 + (Math.random() - 0.5) * 4;
      const og = ac.createGain(); og.gain.value = lvl * 0.5; o.connect(og).connect(sum); o.start(t0); o.stop(end);
    }
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 95;
    const sh = ac.createWaveShaper(); sh.curve = shaperCurve(9); sh.oversample = '2x';
    const pk = ac.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1700; pk.gain.value = 4; pk.Q.value = 0.9;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = palm ? 1200 : 3600; lp.Q.value = 0.8;
    const g = ac.createGain(); const pv = 0.34 * vel;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(pv, t0 + 0.003);
    g.gain.setTargetAtTime(palm ? 0 : pv * 0.7, t0 + 0.003, palm ? 0.07 : 0.6); g.gain.setTargetAtTime(0, t0 + dur, 0.05);
    const p = ac.createStereoPanner(); p.pan.value = side;
    sum.connect(hp).connect(sh).connect(pk).connect(lp).connect(g).connect(p).connect(out);
  }
}
function leadGtr(ac, out, t, dur, f, vel) {
  const end = t + dur + 0.6;
  const sum = ac.createGain(); sum.gain.value = 0.5;
  const lfo = ac.createOscillator(); lfo.frequency.value = 5.6; const lg = ac.createGain();
  lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(dur > 0.3 ? 28 : 0, t + Math.min(dur, 0.35)); lfo.connect(lg); lfo.start(t); lfo.stop(end);
  for (const [type, det, lvl] of [['sawtooth', -5, 0.6], ['sawtooth', 5, 0.6], ['square', 0, 0.3]]) {
    const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det;
    // pick bend-in: start a touch flat and slide up, like a real player
    o.detune.setValueAtTime(det - 60, t); o.detune.linearRampToValueAtTime(det, t + 0.045);
    lg.connect(o.detune);
    const og = ac.createGain(); og.gain.value = lvl; o.connect(og).connect(sum); o.start(t); o.stop(end);
  }
  const sh = ac.createWaveShaper(); sh.curve = shaperCurve(14); sh.oversample = '2x';
  const pk = ac.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 900; pk.gain.value = 5;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3800;
  const g = ac.createGain(); const pv = 0.24 * vel;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(pv, t + 0.006); g.gain.setTargetAtTime(pv * 0.8, t + 0.01, 0.4); g.gain.setTargetAtTime(0, t + dur, 0.08);
  sum.connect(sh).connect(pk).connect(lp).connect(g).connect(out);
}
function riser(ac, k, out, t, dur) {
  const n = ac.createBufferSource(); n.buffer = k.noise; n.loop = true;
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.5;
  bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(9000, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
  n.connect(bp).connect(g).connect(out); n.start(t); n.stop(t + dur + 0.1);
  const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(880, t + dur);
  const lp = ac.createBiquadFilter(); lp.frequency.value = 1500; const og = ac.createGain();
  og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.035, t + dur); og.gain.linearRampToValueAtTime(0, t + dur + 0.03);
  o.connect(lp).connect(og).connect(out); o.start(t); o.stop(t + dur + 0.1);
}
function impact(ac, k, out, t) {
  const o = ac.createOscillator(); o.frequency.setValueAtTime(75, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.9);
  const g = ac.createGain(); g.gain.setValueAtTime(0.8, t); g.gain.setTargetAtTime(0, t, 0.45);
  o.connect(g).connect(out); o.start(t); o.stop(t + 3);
  const n = ac.createBufferSource(); n.buffer = k.noise; const lp = ac.createBiquadFilter(); lp.frequency.setValueAtTime(3000, t); lp.frequency.exponentialRampToValueAtTime(200, t + 1);
  const ng = ac.createGain(); ng.gain.setValueAtTime(0.35, t); ng.gain.setTargetAtTime(0, t, 0.3);
  n.connect(lp).connect(ng).connect(out); n.start(t); n.stop(t + 2);
}

// ---------------------------------------------------------------- drum kits (each sound rendered once)
const KITS = {
  synth: { kick: [150, 48, 0.055, 0.5, 2.2, 0.25], snare: [200, 0.34, 900, 3200, 0.9], hat: 0.045, room: 0.5 },
  boom: { kick: [115, 50, 0.05, 0.5, 1.6, 0.18], snare: [185, 0.22, 500, 2300, 0.7], hat: 0.05, lofi: 1 },
  house: { kick: [160, 47, 0.04, 0.42, 2.4, 0.3], snare: null, clap: 1, hat: 0.04 },
  funk: { kick: [125, 52, 0.04, 0.3, 1.4, 0.3], snare: [210, 0.16, 1000, 4200, 0.8], hat: 0.035 },
  rock: { kick: [135, 50, 0.045, 0.38, 1.8, 0.35], snare: [195, 0.24, 800, 3600, 1], hat: 0.04, room: 0.7 },
  dnb: { kick: [170, 52, 0.035, 0.32, 2, 0.35], snare: [235, 0.2, 900, 3800, 1], hat: 0.028 },
};
const kitCache = {};
async function rend(secs, fn, ch = 1) {
  const c = new OfflineAudioContext(ch, Math.ceil(SR * secs), SR);
  fn(c, c.destination, noiseBuf(c, secs));
  return c.startRendering();
}
function metal(c, out, t, dec, hp = 7000, lvl = 0.5, ratio = 1) {
  const sum = c.createGain(); sum.gain.value = 0.18;
  for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f * 1.8 * ratio; o.connect(sum); o.start(t); o.stop(t + dec * 8); }
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 10000; bp.Q.value = 0.6;
  const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp;
  const g = c.createGain(); g.gain.setValueAtTime(lvl, t); g.gain.setTargetAtTime(0, t + 0.001, dec);
  sum.connect(bp).connect(h).connect(g).connect(out);
  return g;
}
async function getKit(kind) {
  if (kitCache[kind]) return kitCache[kind];
  const P = KITS[kind], k = {};
  k.kick = await rend(1.4, (c, out) => {
    const [f0, f1, sw, dec, drive, click] = P.kick;
    const o = c.createOscillator(); o.frequency.setValueAtTime(f0, 0); o.frequency.exponentialRampToValueAtTime(f1, sw); o.frequency.exponentialRampToValueAtTime(f1 * 0.85, dec * 2);
    const g = c.createGain(); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(1, 0.002); g.gain.setTargetAtTime(0, 0.01, dec / 3);
    const sh = c.createWaveShaper(); sh.curve = shaperCurve(drive);
    o.connect(g).connect(sh).connect(out); o.start(0);
    const n = c.createBufferSource(); n.buffer = noiseBuf(c, 0.1); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3500; bp.Q.value = 0.8;
    const ng = c.createGain(); ng.gain.setValueAtTime(click, 0); ng.gain.setTargetAtTime(0, 0, 0.004); n.connect(bp).connect(ng).connect(out); n.start(0);
  });
  const snareFn = (P2) => (c, out, nb) => {
    const [tone, dec, hp, bpf, lvl] = P2;
    for (const [f, d, l] of [[tone, 0.06, 0.55], [tone * 1.78, 0.04, 0.3]]) {
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(f * 1.2, 0); o.frequency.exponentialRampToValueAtTime(f, 0.02);
      const g = c.createGain(); g.gain.setValueAtTime(l, 0); g.gain.setTargetAtTime(0, 0.002, d); o.connect(g).connect(out); o.start(0);
    }
    const n = c.createBufferSource(); n.buffer = nb;
    const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp;
    const b = c.createBiquadFilter(); b.type = 'peaking'; b.frequency.value = bpf; b.gain.value = 6; b.Q.value = 0.7;
    const lp = c.createBiquadFilter(); lp.frequency.value = P.lofi ? 6000 : 12000;
    const g = c.createGain(); g.gain.setValueAtTime(lvl * 0.7, 0); g.gain.setTargetAtTime(0, 0.003, dec / 3.2);
    n.connect(h).connect(b).connect(lp).connect(g).connect(out); n.start(0);
  };
  const clapFn = (c, out, nb) => {
    const n = c.createBufferSource(); n.buffer = nb;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1150; bp.Q.value = 1.1;
    const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 600;
    const g = c.createGain(); g.gain.setValueAtTime(0, 0);
    for (const s of [0, 0.011, 0.022]) { g.gain.setValueAtTime(0.9, s); g.gain.setTargetAtTime(0.1, s + 0.001, 0.004); }
    g.gain.setValueAtTime(0.75, 0.031); g.gain.setTargetAtTime(0, 0.032, 0.06);
    n.connect(bp).connect(h).connect(g).connect(out); n.start(0);
  };
  k.snare = await rend(0.9, P.snare ? snareFn(P.snare) : clapFn);
  if (P.clap) k.snare2 = await rend(0.9, snareFn([200, 0.16, 1200, 4200, 0.5]));
  k.hat = await rend(0.4, (c, out, nb) => {
    metal(c, out, 0, P.hat, 7000, 0.5);
    const n = c.createBufferSource(); n.buffer = nb; const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 8000;
    const g = c.createGain(); g.gain.setValueAtTime(0.22, 0); g.gain.setTargetAtTime(0, 0.001, P.hat * 0.8); n.connect(h).connect(g).connect(out); n.start(0);
  });
  k.ohat = await rend(1.2, (c, out, nb) => {
    metal(c, out, 0, 0.25, 6500, 0.45);
    const n = c.createBufferSource(); n.buffer = nb; const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 7000;
    const g = c.createGain(); g.gain.setValueAtTime(0.2, 0); g.gain.setTargetAtTime(0, 0.002, 0.2); n.connect(h).connect(g).connect(out); n.start(0);
  });
  k.ride = await rend(3, (c, out, nb) => {
    metal(c, out, 0, 0.9, 4000, 0.32, 1.37);
    const o = c.createOscillator(); o.frequency.value = 3150; const g = c.createGain(); g.gain.setValueAtTime(0.06, 0); g.gain.setTargetAtTime(0, 0, 0.4); o.connect(g).connect(out); o.start(0);
    const n = c.createBufferSource(); n.buffer = nb; const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 6000;
    const ng = c.createGain(); ng.gain.setValueAtTime(0.06, 0); ng.gain.setTargetAtTime(0, 0, 0.5); n.connect(h).connect(ng).connect(out); n.start(0);
  });
  k.crash = await rend(4, (c, out, nb) => {
    metal(c, out, 0, 1.1, 3500, 0.35, 1.13);
    const n = c.createBufferSource(); n.buffer = nb; const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 3000;
    const g = c.createGain(); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.45, 0.004); g.gain.setTargetAtTime(0, 0.005, 0.9);
    n.connect(h).connect(g).connect(out); n.start(0);
  });
  for (const [name, f] of [['tom1', 200], ['tom2', 150], ['tom3', 105]]) k[name] = await rend(1.2, (c, out, nb) => {
    const o = c.createOscillator(); o.frequency.setValueAtTime(f * 1.5, 0); o.frequency.exponentialRampToValueAtTime(f, 0.04); o.frequency.exponentialRampToValueAtTime(f * 0.85, 0.6);
    const g = c.createGain(); g.gain.setValueAtTime(0.9, 0); g.gain.setTargetAtTime(0, 0.003, 0.22); const sh = c.createWaveShaper(); sh.curve = shaperCurve(1.5);
    o.connect(g).connect(sh).connect(out); o.start(0);
    const n = c.createBufferSource(); n.buffer = nb; const lp = c.createBiquadFilter(); lp.frequency.value = 2500;
    const ng = c.createGain(); ng.gain.setValueAtTime(0.25, 0); ng.gain.setTargetAtTime(0, 0, 0.03); n.connect(lp).connect(ng).connect(out); n.start(0);
  });
  k.stick = await rend(0.3, (c, out, nb) => {
    for (const [f, l] of [[2450, 0.5], [3900, 0.25], [1250, 0.3]]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f; const g = c.createGain(); g.gain.setValueAtTime(l, 0); g.gain.setTargetAtTime(0, 0, 0.018); o.connect(g).connect(out); o.start(0); }
    const n = c.createBufferSource(); n.buffer = nb; const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 2000;
    const g = c.createGain(); g.gain.setValueAtTime(0.4, 0); g.gain.setTargetAtTime(0, 0, 0.006); n.connect(h).connect(g).connect(out); n.start(0);
  });
  kitCache[kind] = k; return k;
}

// ---------------------------------------------------------------- mix & render
function makeStem(ac, song, ir, k) {
  const beat = 60 / song.bpm;
  const master = ac.createGain();
  const make = ac.createGain(); make.gain.value = 1;
  master.connect(make);
  const rev = ac.createConvolver(); rev.buffer = ir; const revRet = ac.createGain(); revRet.gain.value = 1;
  rev.connect(revRet).connect(master);
  const dly = ac.createDelay(2); dly.delayTime.value = beat * 0.75; const fb = ac.createGain(); fb.gain.value = 0.3;
  const dlp = ac.createBiquadFilter(); dlp.frequency.value = 2600; dly.connect(dlp).connect(fb).connect(dly);
  const dWet = ac.createGain(); dWet.gain.value = 0.22; dlp.connect(dWet).connect(master); dWet.connect(rev);
  const bus = (lvl, verb, delay = 0, duck = false) => {
    const g = ac.createGain(); g.gain.value = lvl; let o = g;
    if (duck) { const d = ac.createGain(); g.connect(d); o = d; o.isDuck = true; }
    o.connect(master);
    if (verb) { const s = ac.createGain(); s.gain.value = verb; o.connect(s).connect(rev); }
    if (delay) { const s = ac.createGain(); s.gain.value = delay; o.connect(s).connect(dly); }
    return { in: g, out: o };
  };
  const v = song.verb || 0.25;
  const b = {
    drums: bus(0.95, 0), drumVerb: null, bass: bus(1, 0, 0, true), harm: bus(0.9, v * 1.3, 0, true),
    lead: bus(0.95, v, 0.9), gtr: bus(0.9, v * 0.5), fx: bus(0.8, v * 1.5),
  };
  const sv = ac.createGain(); sv.gain.value = v * (KITS[song.kit].room || 0.35); sv.connect(rev); b.snareSend = sv;
  return { master, out: make, buses: { drums: b.drums.in, bass: b.bass.in, harm: b.harm.in, lead: b.lead.in, gtr: b.gtr.in, fx: b.fx.in, snareSend: sv }, ducks: [b.bass.out, b.harm.out] };
}

const DRUM_PAN = { hat: 0.25, ohat: 0.25, ride: -0.35, crash: -0.2, tom1: 0.3, tom2: -0.05, tom3: -0.35 };
function playDrum(ac, k, e, buses, kitKind) {
  let name = e.inst; let buf = k[name]; if (!buf) return;
  const s = ac.createBufferSource(); s.buffer = buf;
  const human = e.part === 'cym' ? (Math.random() - 0.5) * 0.006 : 0;
  let vel = e.vel ?? 1; if (e.part === 'cym' && name === 'hat') vel *= 0.85 + Math.random() * 0.25;
  if (e.ghost) vel *= 0.9;
  const lv = { kick: 1, snare: 0.7, hat: 0.2, ohat: 0.16, ride: 0.2, crash: 0.3, tom1: 0.6, tom2: 0.6, tom3: 0.65, stick: 0.5 }[name] ?? 0.5;
  const g = ac.createGain(); g.gain.value = lv * vel;
  s.playbackRate.value = 1 + (Math.random() - 0.5) * 0.02;
  let node = s.connect(g);
  if (DRUM_PAN[name]) { const p = ac.createStereoPanner(); p.pan.value = DRUM_PAN[name]; node = node.connect(p); }
  node.connect(buses.drums);
  if (name === 'snare' || name.startsWith('tom') || name === 'stick') node.connect(buses.snareSend);
  s.start(Math.max(0, e.t + human));
  if (name === 'snare' && k.snare2 && !e.ghost) { const s2 = ac.createBufferSource(); s2.buffer = k.snare2; const g2 = ac.createGain(); g2.gain.value = 0.35 * vel; s2.connect(g2).connect(buses.drums); s2.start(e.t); }
}

function vinyl(ac, out, len) {
  const b = ac.createBuffer(1, SR * 4, SR), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.012 + (Math.random() < 0.0006 ? (Math.random() - 0.5) * 0.9 : 0);
  const s = ac.createBufferSource(); s.buffer = b; s.loop = true;
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2500; bp.Q.value = 0.4;
  const g = ac.createGain(); g.gain.value = 0.5; s.connect(bp).connect(g).connect(out); s.start(0); s.stop(len);
}

/**
 * Render a song (or the window [from, to) of it) to two stereo buffers: { back, tap }.
 * Rendered in short overlapping chunks (all linear, so the chunks just add up), several at once,
 * then glued with one bus compressor so both stems share the same gain riding.
 */
export async function renderSong(song, live, from = 0, to = Infinity, onProgress) {
  const comp = compose(song);
  const partial = to < comp.length;
  to = Math.min(to, comp.length);
  const total = Math.ceil((to - from + (partial ? 0.5 : 0)) * SR);
  const out = [0, 1, 2, 3].map(() => new Float32Array(total));
  const k = { ...(await getKit(song.kit)), noise: noiseBuf(live, 3) };
  const ir = song._ir || (song._ir = makeIR(live, 2.6, 3.2));
  const CH = 5, chunks = [];
  for (let a = from; a < to - 1e-6; a += CH) chunks.push([a, Math.min(to, a + CH)]);
  let done = 0, next = 0;
  const worker = async () => {
    while (next < chunks.length) {
      const [a, b] = chunks[next++];
      const buf = await renderChunk(song, comp, a, b, k, ir);
      const off = Math.round((a - from) * SR);
      for (let ch = 0; ch < 4; ch++) {
        const src = buf.getChannelData(ch), dst = out[ch], n = Math.min(src.length, total - off);
        for (let i = 0; i < n; i++) dst[off + i] += src[i];
      }
      done++; onProgress && onProgress(done / chunks.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  // bus compressor (-14 dB, 3:1, 5 ms / 160 ms) driven by the full mix, applied to both stems
  const thr = Math.pow(10, -14 / 20), ratio = 3, at = Math.exp(-1 / (0.005 * SR)), rl = Math.exp(-1 / (0.16 * SR));
  let env = 0, peak = 0;
  const [bl, br, tl, tr] = out;
  const gainAt = new Float32Array(total);
  // pre-scale so the compressor sees a consistent level whatever the synth gains add up to
  let rms = 0; for (let i = 0; i < total; i += 7) { const s = bl[i] + tl[i]; rms += s * s; } rms = Math.sqrt(rms / (total / 7)) || 1;
  const pre = 0.22 / rms;
  for (let i = 0; i < total; i++) {
    const x = Math.max(Math.abs(bl[i] + tl[i]), Math.abs(br[i] + tr[i])) * pre;
    env = x > env ? at * env + (1 - at) * x : rl * env + (1 - rl) * x;
    const g = env > thr ? Math.pow(env / thr, 1 / ratio - 1) : 1;
    gainAt[i] = g * pre;
    const m = Math.max(Math.abs(bl[i] + tl[i]), Math.abs(br[i] + tr[i])) * gainAt[i]; if (m > peak) peak = m;
  }
  const sc = peak > 0 ? 0.92 / peak : 1;
  const back = live.createBuffer(2, total, SR), tap = live.createBuffer(2, total, SR);
  const A = [back.getChannelData(0), back.getChannelData(1)], B = [tap.getChannelData(0), tap.getChannelData(1)];
  for (let i = 0; i < total; i++) { const g = gainAt[i] * sc; A[0][i] = bl[i] * g; A[1][i] = br[i] * g; B[0][i] = tl[i] * g; B[1][i] = tr[i] * g; }
  return { back, tap, from, length: total / SR };
}

async function renderChunk(song, comp, a, b, k, ir) {
  const evs = comp.ev.filter(e => e.t >= a - 0.001 && e.t < b - 0.001);
  let end = b;
  for (const e of evs) end = Math.max(end, e.t + (e.dur || 0.6));
  end += 3;
  const ac = new OfflineAudioContext(4, Math.ceil((end - a) * SR), SR);
  const stems = [makeStem(ac, song, ir, k), makeStem(ac, song, ir, k)];
  const merger = ac.createChannelMerger(4);
  stems.forEach((st, i) => { const sp = ac.createChannelSplitter(2); st.out.connect(sp); sp.connect(merger, 0, i * 2); sp.connect(merger, 1, i * 2 + 1); });
  merger.connect(ac.destination);
  if (song.vinyl) vinyl(ac, stems[0].master, b - a);
  const beat = comp.beat;
  if (song.duck) for (const e of comp.ev) {
    if (e.inst !== 'kick' || e.t < a || e.t >= end) continue;
    for (const s2 of stems) for (const d of s2.ducks) { d.gain.setValueAtTime(1 - song.duck, e.t - a); d.gain.setTargetAtTime(1, e.t - a + 0.015, beat * 0.16); }
  }
  for (const e0 of evs) {
    const e = { ...e0, t: Math.max(0, e0.t - a) };
    const st = stems[e.stem];
    if (['kick', 'snare', 'hat', 'ohat', 'ride', 'crash', 'stick', 'tom1', 'tom2', 'tom3'].includes(e.inst)) playDrum(ac, k, e, st.buses, song.kit);
    else playInst(ac, k, e, st.buses);
  }
  return ac.startRendering();
}
