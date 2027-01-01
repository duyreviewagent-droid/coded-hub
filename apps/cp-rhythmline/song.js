'use strict';
// Songs are composed from a seed: chord progression, drum style and melodies. The chart (target lines,
// paths and red walls) is derived from the same score, so every target lands on a real note of the lead.
const SCALE = [0, 2, 3, 5, 7, 8, 10];   // natural minor
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const idxMidi = (key, i) => key + SCALE[((i % 7) + 7) % 7] + 12 * Math.floor(i / 7);

const STYLES = {
  chill: { kick: 'x.........x.....', snare: '....x.......x...', hat: '..x...x...x...x.', ohat: '', bass: 'x.....x...x.....', sn: 'snare' },
  synth: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', ohat: '', bass: 'x.x.x.x.x.x.x.x.', sn: 'snare' },
  house: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: '.x.x.x.x.x.x.x.x', ohat: '..x...x...x...x.', bass: '..x...x...x...x.', sn: 'clap' },
  breaks: { kick: 'x.....x...x.....', snare: '....x.......x..x', hat: 'x.xxx.x.x.xxx.x.', ohat: '', bass: 'x.....x...x...x.', sn: 'snare' },
  dnb: { kick: 'x.........x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', ohat: '......x.......x.', bass: 'x.......x.......', sn: 'snare', reese: true },
};

const SONGS = [
  { id: 'first-light', name: 'First Light', bpm: 92, key: 57, style: 'chill', prog: [0, 5, 3, 4], seed: 3, form: 'I4 V8 C8 B4 D8 O4', price: 0, mood: 'Chill' },
  { id: 'neon-drift', name: 'Neon Drift', bpm: 106, key: 53, style: 'synth', prog: [0, 5, 2, 6], seed: 21, form: 'I4 V8 C8 B4 D8 C4 O4', price: 300, mood: 'Synthwave' },
  { id: 'glass-city', name: 'Glass City', bpm: 122, key: 61, style: 'house', prog: [0, 3, 5, 4], seed: 7, form: 'I4 V8 C8 B4 D8 D4 O4', price: 600, mood: 'House' },
  { id: 'afterglow', name: 'Afterglow', bpm: 128, key: 62, style: 'synth', prog: [5, 3, 0, 4], seed: 44, form: 'I4 V8 C8 B8 D8 C8 O4', price: 900, mood: 'Electro' },
  { id: 'voltage', name: 'Voltage', bpm: 140, key: 52, style: 'breaks', prog: [0, 6, 5, 6], seed: 9, form: 'I4 V8 C8 B4 D8 D8 O4', price: 1300, mood: 'Breakbeat' },
  { id: 'event-horizon', name: 'Event Horizon', bpm: 168, key: 55, style: 'dnb', prog: [0, 5, 3, 6], seed: 77, form: 'I8 V8 C8 B8 D16 O4', price: 1800, mood: 'Drum & Bass' },
];
// looping beds for the menus and the tutorial
const MENU_TRACK = { bpm: 96, key: 62, style: 'chill', prog: [0, 5, 3, 6], seed: 5, form: 'M8' };
const TUTOR_TRACK = { bpm: 96, key: 57, style: 'chill', prog: [0, 5, 3, 4], seed: 12, form: 'T8' };

const RHY = [
  'x--x--x-x-x-x---x--x--x-x---x---',
  'x-x-x---x-x-x---x-x-x-x-x-------',
  'x---x--xx---x---x---x--xx-x-x---',
  'x--x--x-----x-x-x--x--x-----x---',
  'x-x---x-x-x---x-x-x---x-x---x---',
  'x--x--x---x-x---x--x--x---x--x--',
];
function parseRhy(str) {
  const out = [];
  for (let s = 0; s < str.length; s++) if (str[s] === 'x') { let d = 1; while (s + d < str.length && str[s + d] === '-') d++; out.push({ s, d }); }
  return out;
}

// A 4-bar phrase that spans the whole chord progression, so it can be repeated anywhere in the song.
function makePhrase(R, prog, lo, hi, rhyA, rhyB) {
  const notes = [], rh = [...parseRhy(rhyA), ...parseRhy(rhyB).map(n => ({ s: n.s + 32, d: n.d }))];
  let cur = Math.round((lo + hi) / 2);
  rh.forEach((n, k) => {
    const deg = prog[Math.floor(n.s / 16) % 4];
    const strong = n.s % 4 === 0, lastNote = k === rh.length - 1;
    if (strong || lastNote) {
      const tones = [];
      for (let i = lo; i <= hi; i++) if ([0, 2, 4].includes(((i - deg) % 7 + 7) % 7)) tones.push(i);
      if (lastNote) { const roots = tones.filter(i => ((i - deg) % 7 + 7) % 7 === 0); tones.length = 0; tones.push(...roots); }
      tones.sort((a, b) => Math.abs(a - cur) - Math.abs(b - cur));
      const pick = tones[Math.min(tones.length - 1, Math.floor(R() * R() * 3.2))];
      cur = pick;
    } else {
      const steps = [-2, -1, -1, 1, 1, 2, 3, -3];
      cur = Math.max(lo, Math.min(hi, cur + steps[Math.floor(R() * steps.length)]));
    }
    notes.push({ s: n.s, d: Math.min(n.d, 6), idx: cur });
  });
  return notes;
}
function vary(R, phrase, prog, lo, hi) {   // same rhythm, the last bar answers differently
  return phrase.map(n => {
    if (n.s < 48 || n.s % 4 === 0 && R() < 0.5) return { ...n };
    return { ...n, idx: Math.max(lo, Math.min(hi, n.idx + [-2, -1, 1, 2][Math.floor(R() * 4)])) };
  });
}

function buildSong(def) {
  const R = rng(def.seed * 7919 + 1), st = STYLES[def.style], key = def.key, prog = def.prog;
  const secs = [];
  def.form.split(' ').forEach(tok => { const k = tok[0], n = +tok.slice(1); for (let i = 0; i < n; i++) secs.push({ k, i, n }); });
  const pickR = () => RHY[Math.floor(R() * RHY.length)];
  const vr = [pickR(), pickR()], hr = [pickR(), pickR()];
  const verse = makePhrase(R, prog, 7, 15, vr[0], vr[1]), verse2 = vary(R, verse, prog, 7, 15);
  const hook = makePhrase(R, prog, 9, 18, hr[0], hr[1]), hook2 = vary(R, hook, prog, 9, 18);
  const pat = (str, s) => str && str[s] === 'x';
  const bars = secs.map((sec, bi) => {
    const ev = [], deg = prog[bi % 4], k = sec.k, last = sec.i === sec.n - 1, half = sec.i >= sec.n / 2;
    const chord = [0, 2, 4].map(o => idxMidi(key, deg + o));
    const full = k === 'V' || k === 'C' || k === 'D';
    const drums = full || k === 'T' || (k === 'I' && half) || (k === 'O' && !half) || k === 'M';
    const kickOn = full || k === 'T' || k === 'I' || k === 'O' || k === 'M';
    if (drums) for (let s = 0; s < 16; s++) {
      const hv = 0.55 + 0.45 * ((s * 7 + bi * 3) % 5) / 4;     // humanized hat velocity
      if (kickOn && pat(st.kick, s)) ev.push({ s, i: 'kick', v: k === 'D' ? 1 : k === 'M' ? 0.6 : 0.85 });
      if ((full || k === 'T') && pat(st.snare, s)) ev.push({ s, i: st.sn, v: k === 'V' ? 0.8 : 1 });
      if (pat(st.hat, s) && (k !== 'I' || s % 4 === 2)) ev.push({ s, i: 'hat', v: hv * (k === 'M' ? 0.6 : 1), p: s % 2 ? 0.25 : -0.15 });
      if ((k === 'C' || k === 'D') && pat(st.ohat, s)) ev.push({ s, i: 'ohat', v: 0.8, p: 0.3 });
    }
    if (k === 'B' && !last) for (let s = 2; s < 16; s += 4) ev.push({ s, i: 'hat', v: 0.4, p: 0.3 });
    // bass
    if (full || k === 'T' || k === 'M' || (k === 'O' && !half)) {
      const root = idxMidi(key, deg) - 24;
      if (st.reese) { ev.push({ s: 0, i: 'bass', m: root, d: 7, v: 0.9, reese: true }); ev.push({ s: 8, i: 'bass', m: root + (bi % 2 ? 12 : 0), d: 6, v: 0.9, reese: true }); }
      else for (let s = 0; s < 16; s++) if (pat(st.bass, s)) ev.push({ s, i: 'bass', m: root + (s === 14 && def.style === 'breaks' ? 12 : 0), d: st.bass[s + 1] === 'x' ? 1 : 2, v: k === 'M' ? 0.6 : 1 });
    }
    // pads
    if (k !== 'V' || half) ev.push({ s: 0, i: 'pad', m: [...chord.map(m => m - 12), chord[0]], d: 16, v: k === 'B' || k === 'I' || k === 'M' ? 1.1 : 0.75 });
    // arp
    if (k === 'C' || k === 'D' || k === 'M') {
      const arp = [0, 1, 2, 1, 2, 3, 2, 1];
      for (let s = 0; s < 16; s += k === 'M' ? 2 : 1) { const a = arp[(s / (k === 'M' ? 2 : 1)) % 8]; ev.push({ s, i: 'pluck', m: idxMidi(key, deg + a * 2) + 12, v: k === 'M' ? 0.8 : (s % 4 ? 0.55 : 0.9) }); }
    }
    // lead
    const pb = bi % 4;
    if (k === 'V' || k === 'C' || k === 'D') {
      const src = k === 'V' ? (sec.i >= 4 ? verse2 : verse) : (sec.i >= 4 ? hook2 : hook);
      for (const n of src) if (Math.floor(n.s / 16) === pb) ev.push({ s: n.s - pb * 16, i: 'lead', m: idxMidi(key, n.idx), d: n.d, v: 1, bright: k === 'D' ? 1 : k === 'C' ? 0.5 : 0, chart: true });
    }
    if (k === 'B' && !(last && sec.n > 2)) {   // long held notes over the break: these become the path
      for (const s of [0, 8]) {
        const tones = [0, 2, 4, 7].map(o => deg + o).filter(i => i >= 7 && i <= 16);
        const idx = tones[Math.floor(R() * tones.length)] ?? deg + 7;
        ev.push({ s, i: 'lead', m: idxMidi(key, idx), d: 7.5, v: 0.8, bright: 0, path: true });
      }
    }
    // transitions
    if (sec.i === 0 && (k === 'C' || k === 'D')) ev.push({ s: 0, i: 'crash', v: 1 });
    if (sec.i === 0 && k === 'D') ev.push({ s: 0, i: 'impact', v: 1 });
    const next = secs[bi + 1];
    if (last && next && (next.k === 'D' || next.k === 'C') && k !== 'I') ev.push({ s: 0, i: 'riser', d: 16, v: 1 });
    if (last && k === 'I') ev.push({ s: 8, i: 'riser', d: 8, v: 0.7 });
    if (last && next && next.k === 'D') ev.push({ s: 12, i: st.sn, v: 0.7 }, { s: 13, i: st.sn, v: 0.8 }, { s: 14, i: st.sn, v: 0.9 }, { s: 15, i: st.sn, v: 1 });
    return ev.sort((a, b) => a.s - b.s);
  });
  return { def, bpm: def.bpm, bars, secs, barDur: 240 / def.bpm, length: bars.length * 240 / def.bpm };
}

const DIFFS = [
  { name: 'EASY', grid: 4, minGap: 0.40, scroll: 0.34, win: 1.25, wallSteps: [8], wallGap: 0.5, coin: 1, drain: 0.7 },
  { name: 'NORMAL', grid: 2, minGap: 0.22, scroll: 0.44, win: 1, wallSteps: [4, 12], wallGap: 0.4, coin: 1.5, drain: 1 },
  { name: 'HARD', grid: 1, minGap: 0.125, scroll: 0.56, win: 0.85, wallSteps: [4, 12], wallGap: 0.31, coin: 2.2, drain: 1.25 },
];
const BASE_V = 1.9;            // field heights per second, before the Fast Current upgrade
const WIN = { perfect: 0.035, great: 0.07, good: 0.115 };

// Cosine interpolation through path points.
function pathU(p, t) {
  const pts = p.pts;
  if (t <= pts[0].t) return pts[0].u;
  for (let i = 1; i < pts.length; i++) if (t <= pts[i].t) {
    const a = pts[i - 1], b = pts[i], f = (t - a.t) / (b.t - a.t);
    return a.u + (b.u - a.u) * (1 - Math.cos(f * Math.PI)) / 2;
  }
  return pts[pts.length - 1].u;
}

function buildChart(song, diff) {
  const D = DIFFS[diff], step = song.barDur / 16, vmax = BASE_V * 0.72;
  const leads = [], pathNotes = [];
  song.bars.forEach((evs, bi) => evs.forEach(e => {
    if (e.i !== 'lead') return;
    const n = { t: (bi * 16 + e.s) * step, m: e.m, d: e.d * step, s: e.s, bi, sec: song.secs[bi].k };
    if (e.chart) leads.push(n); else if (e.path) pathNotes.push(n);
  }));
  const all = [...leads, ...pathNotes];
  const lo = Math.min(...all.map(n => n.m)), hi = Math.max(...all.map(n => n.m));
  const toU = m => 0.12 + 0.76 * (m - lo) / Math.max(1, hi - lo);
  // taps
  const taps = [];
  let prev = null;
  for (const n of leads) {
    if (n.s % D.grid !== 0) continue;
    if (prev && n.t - prev.t < D.minGap) continue;
    let u = toU(n.m);
    if (prev) { const lim = vmax * (n.t - prev.t); u = Math.max(prev.u - lim, Math.min(prev.u + lim, u)); }
    const tap = { t: n.t, u, m: n.m, bi: n.bi };
    taps.push(tap); prev = tap;
  }
  // paths: groups of consecutive break bars
  const paths = [];
  let cur = null;
  for (const n of pathNotes) {
    if (!cur || n.bi > cur.lastBi + 1) { cur = { pts: [], lastBi: n.bi, m: n.m }; paths.push(cur); }
    cur.lastBi = n.bi;
    let u = toU(n.m);
    const p = cur.pts[cur.pts.length - 1];
    if (p) { const lim = vmax * 0.55 * (n.t - p.t); u = Math.max(p.u - lim, Math.min(p.u + lim, u)); }
    cur.pts.push({ t: n.t, u, m: n.m });
    cur.pts.push({ t: n.t + n.d * 0.55, u, m: n.m });   // hold the pitch, then glide to the next
  }
  const ticks = [];
  for (const p of paths) {
    p.t0 = p.pts[0].t; p.t1 = p.pts[p.pts.length - 1].t; p.hit = 0; p.total = 0;
    for (let t = p.t0; t <= p.t1 + 1e-6; t += step * 2) { ticks.push({ t, path: p }); p.total++; }
  }
  // walls on the snare hits of the drops, with the gap where the melody is
  const walls = [];
  const uNear = t => {
    let a = null, b = null;
    for (const tp of taps) { if (tp.t <= t) a = tp; else { b = tp; break; } }
    if (a && b) return a.u + (b.u - a.u) * (t - a.t) / (b.t - a.t);
    return (a || b || { u: 0.5 }).u;
  };
  song.secs.forEach((sec, bi) => {
    if (sec.k !== 'D') return;
    for (const s of D.wallSteps) {
      const t = (bi * 16 + s) * step;
      if (walls.length && t - walls[walls.length - 1].t < 0.3) continue;
      const c = uNear(t), h = D.wallGap / 2;
      let lo2 = c - h, hi2 = c + h;
      if (lo2 < 0) { hi2 -= lo2; lo2 = 0; } if (hi2 > 1) { lo2 -= hi2 - 1; hi2 = 1; }
      walls.push({ t, lo: lo2, hi: hi2 });
    }
  });
  ticks.sort((a, b) => a.t - b.t);
  return { taps, paths, ticks, walls, step, length: song.length, total: taps.length };
}
