// Built-in music (port of Synth in Media.swift). The function is self-contained so it can be
// stringified into a Web Worker; it returns stereo Float32Arrays at 44.1 kHz.

export function DECOR_SYNTH(id, bpm) {
  const sr = 44100;
  const TAU = 2 * Math.PI;
  let seed = 7;
  for (let i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) >>> 0;
  seed = (seed % 9999) + 11;
  function rnd() { // mulberry32 → -1…1
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  }
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);

  function Bus(n) { return { l: new Float32Array(n), r: new Float32Array(n) }; }
  function add(b, at, s, gain, pan = 0) {
    const gl = gain * (1 - Math.max(0, pan)), gr = gain * (1 + Math.min(0, pan));
    const n = b.l.length;
    const i0 = Math.max(0, -at), i1 = Math.min(s.length, n - at);
    for (let i = i0; i < i1; i++) { b.l[at + i] += s[i] * gl; b.r[at + i] += s[i] * gr; }
  }

  function kick(punch = 1) {
    const n = Math.floor(sr * 0.45), o = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const f = 45 + 110 * Math.exp(-t * 28) * punch;
      ph += TAU * f / sr;
      o[i] = Math.sin(ph) * Math.exp(-t * 7.5) + (i < 300 ? rnd() * 0.25 * (1 - i / 300) : 0);
    }
    return o;
  }
  function snare(tone = 190, decay = 14) {
    const n = Math.floor(sr * 0.35), o = new Float32Array(n);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const nz = rnd(); lp += 0.55 * (nz - lp);
      o[i] = Math.sin(TAU * tone * t) * Math.exp(-t * 30) * 0.5 + (nz - lp) * Math.exp(-t * decay) * 0.8;
    }
    return o;
  }
  function hat(open = false) {
    const n = Math.floor(sr * (open ? 0.3 : 0.06)), o = new Float32Array(n);
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const nz = rnd(); const hp = nz - prev; prev = nz;
      o[i] = hp * Math.exp(-t * (open ? 11 : 60)) * 0.5;
    }
    return o;
  }
  /** Soft electric piano. */
  function keys(note, dur) {
    const n = Math.floor(sr * (dur + 1.2)), f = midi(note), o = new Float32Array(n);
    const ed = Math.exp(-dur * 1.6);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = (t < dur ? Math.exp(-t * 1.6) : ed * Math.exp(-(t - dur) * 6)) * Math.min(1, t * 300);
      const trem = 1 + 0.12 * Math.sin(TAU * 4.5 * t);
      const s = Math.sin(TAU * f * t + 0.6 * Math.exp(-t * 4) * Math.sin(TAU * f * 2 * t)) + 0.22 * Math.sin(TAU * f * 3 * t) * Math.exp(-t * 5);
      o[i] = s * env * trem * 0.25;
    }
    return o;
  }
  /** Karplus–Strong pluck. */
  function pluck(note, dur, bright = 0.5) {
    const n = Math.floor(sr * (dur + 0.4)), p = Math.max(2, Math.floor(sr / midi(note)));
    const line = new Float32Array(p);
    for (let i = 0; i < p; i++) line[i] = rnd();
    const o = new Float32Array(n);
    const damp = 0.5 - (1 - bright) * 0.04;
    const durN = dur * sr;
    let idx = 0;
    for (let i = 0; i < n; i++) {
      const a = line[idx], b = line[(idx + 1) % p];
      line[idx] = (a + b) * damp * (i > durN ? 0.97 : 0.998);
      o[i] = a * 0.35;
      idx = (idx + 1) % p;
    }
    return o;
  }
  /** Detuned saw pad with slow attack, low-passed. */
  function pad(notes, dur, cutoff = 1400, attack = 0.8) {
    const n = Math.floor(sr * (dur + 1.5)), o = new Float32Array(n);
    const det = [0.997, 1.0, 1.004];
    const inc = [], ph = [];
    for (const nt of notes) for (const d of det) { inc.push(midi(nt) * d / sr); ph.push(0); }
    let lp1 = 0, lp2 = 0;
    const a = 1 - Math.exp(-TAU * cutoff / sr);
    const g = 0.06 / Math.max(1, notes.length) * 3;
    const m = inc.length;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let s = 0;
      for (let k = 0; k < m; k++) {
        let p2 = ph[k] + inc[k]; p2 -= Math.floor(p2); ph[k] = p2;
        s += p2 * 2 - 1;
      }
      lp1 += a * (s - lp1); lp2 += a * (lp1 - lp2);
      const env = Math.min(1, t / attack) * (t < dur ? 1 : Math.exp(-(t - dur) * 3));
      o[i] = lp2 * env * g;
    }
    return o;
  }
  function bass(note, dur, saw = false, cutoff = 600) {
    const n = Math.floor(sr * (dur + 0.05)), f = midi(note), o = new Float32Array(n);
    let ph = 0, lp = 0;
    const a = 1 - Math.exp(-TAU * cutoff / sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      ph += f / sr; ph -= Math.floor(ph);
      const raw = saw ? ph * 2 - 1 : Math.sin(TAU * ph) + 0.3 * Math.sin(2 * TAU * ph);
      lp += a * (raw - lp);
      const env = Math.min(1, t * 200) * (t < dur ? 1 : Math.max(0, 1 - (t - dur) * 20));
      o[i] = lp * env * 0.45;
    }
    return o;
  }
  function reverb(b, mix, size = 0.84) {
    function process(x, off) {
      const out = new Float32Array(x.length);
      for (const d0 of [1557, 1617, 1491, 1422]) {
        const d = d0 + off, buf = new Float32Array(d);
        let idx = 0, lp = 0;
        for (let i = 0; i < x.length; i++) {
          const y = buf[idx];
          lp = y * 0.6 + lp * 0.4;
          buf[idx] = x[i] + lp * size;
          idx = idx + 1 === d ? 0 : idx + 1;
          out[i] += y * 0.25;
        }
      }
      for (const d of [225, 556]) {
        const buf = new Float32Array(d);
        let idx = 0;
        for (let i = 0; i < out.length; i++) {
          const bo = buf[idx];
          const y = -out[i] + bo;
          buf[idx] = out[i] + bo * 0.5;
          idx = idx + 1 === d ? 0 : idx + 1;
          out[i] = y;
        }
      }
      return out;
    }
    const wl = process(b.l, 0), wr = process(b.r, 23);
    for (let i = 0; i < b.l.length; i++) { b.l[i] += wl[i] * mix; b.r[i] += wr[i] * mix; }
  }

  const beat = 60 / bpm;
  const bars = id === 'cinema' ? 12 : 16;
  const total = bars * 4 * beat + 2.5;
  const n = Math.floor(total * sr);
  const dry = Bus(n), wet = Bus(n);
  const at = b => Math.floor(b * beat * sr);
  const K = kick(), S = snare(), H = hat(), O = hat(true);

  if (id === 'lofi') {
    const prog = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]];
    const roots = [41, 40, 38, 36];
    for (let bar = 0; bar < bars; bar++) {
      const b0 = bar * 4, ch = prog[bar % 4];
      ch.forEach((nt, k) => add(wet, at(b0 + k * 0.03), keys(nt, beat * 3.6), 0.55, k * 0.15 - 0.2));
      if (bar % 2 === 1) add(wet, at(b0 + 2.5), keys(ch[3] + 12, beat * 1.2), 0.3, 0.3);
      add(dry, at(b0), bass(roots[bar % 4], beat * 1.6), 0.8);
      add(dry, at(b0 + 2.5), bass(roots[bar % 4] + 7, beat * 0.9), 0.6);
      if (bar < 1) continue;
      add(dry, at(b0), K, 0.85); add(dry, at(b0 + 2.6), K, 0.6);
      add(dry, at(b0 + 1), S, 0.45); add(dry, at(b0 + 3), S, 0.45);
      for (let e = 0; e < 8; e++) add(dry, at(b0 + e * 0.5 + (e % 2 === 1 ? 0.08 : 0)), H, e % 2 === 0 ? 0.35 : 0.22, 0.25);
    }
    for (let i = 0; i < n; i += 3) if (rnd() > 0.9993) { dry.l[i] += rnd() * 0.12; dry.r[i] += rnd() * 0.12; }
  } else if (id === 'drive') {
    const prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
    const roots = [45, 41, 36, 43];
    for (let bar = 0; bar < bars; bar++) {
      const b0 = bar * 4, ch = prog[bar % 4];
      add(wet, at(b0), pad(ch, beat * 4, 2200, 0.3), 0.45);
      for (let s = 0; s < 16; s++) {
        const nt = ch[[0, 1, 2, 1][s % 4]] + (s % 8 >= 4 ? 12 : 0);
        add(wet, at(b0 + s * 0.25), pluck(nt + 12, beat * 0.25, 0.7), 0.35, s % 2 === 0 ? -0.35 : 0.35);
      }
      for (let e = 0; e < 8; e++) add(dry, at(b0 + e * 0.5), bass(roots[bar % 4] + (e % 2 === 1 ? 12 : 0), beat * 0.42, false, 900), 0.65);
      if (bar < 2) continue;
      for (let q = 0; q < 4; q++) add(dry, at(b0 + q), K, 0.9);
      add(dry, at(b0 + 1), S, 0.45); add(dry, at(b0 + 3), S, 0.45);
      for (let q = 0; q < 4; q++) add(dry, at(b0 + q + 0.5), O, 0.25, 0.2);
    }
  } else if (id === 'cinema') {
    const prog = [[50, 57, 62, 65], [46, 53, 58, 62], [43, 50, 55, 58], [45, 52, 57, 61]];
    const melody = [74, 72, 69, 70, 74, 77, 76, 73, 74, 72, 70, 69];
    for (let bar = 0; bar < bars; bar++) {
      const b0 = bar * 4, ch = prog[bar % 4];
      add(wet, at(b0), pad(ch, beat * 4.2, 900 + bar * 90, 1.4), 0.85);
      add(dry, at(b0), bass(ch[0] - 12, beat * 3.8, false, 300), 0.55);
      add(wet, at(b0 + 0.02), keys(melody[bar % melody.length], beat * 2.5), 0.5, 0.1);
      if (bar >= 4) add(wet, at(b0 + 2), keys(melody[(bar + 5) % melody.length] - 12, beat * 1.5), 0.35, -0.2);
      if (bar % 4 === 0 && bar > 0) add(wet, at(b0), kick(0.4), 1.0);
    }
  } else {
    const prog = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]];
    const roots = [33, 29, 31, 28];
    const SN = snare(170, 9);
    for (let bar = 0; bar < bars; bar++) {
      const b0 = bar * 4, ch = prog[bar % 4];
      add(wet, at(b0), pad(ch.map(x => x + 12), beat * 4, 1800, 0.5), 0.5);
      for (let e = 0; e < 8; e++) add(dry, at(b0 + e * 0.5), bass(roots[bar % 4] + 12, beat * 0.4, true, 500 + 400 * (e % 4)), 0.55);
      if (bar >= 4) for (let s = 0; s < 8; s++) add(wet, at(b0 + s * 0.5 + 0.25), pluck(ch[s % 3] + 24, beat * 0.3, 0.9), 0.22, (s % 3) * 0.3 - 0.3);
      if (bar < 2) continue;
      add(dry, at(b0), K, 0.9); add(dry, at(b0 + 2), K, 0.9);
      add(wet, at(b0 + 1), SN, 0.6); add(wet, at(b0 + 3), SN, 0.6);
      for (let e = 0; e < 8; e++) add(dry, at(b0 + e * 0.5), H, 0.2, -0.2);
    }
  }
  reverb(wet, id === 'cinema' ? 0.55 : 0.32);
  const l = dry.l, r = dry.r;
  for (let i = 0; i < n; i++) { l[i] += wet.l[i]; r[i] += wet.r[i]; }
  if (id === 'lofi') {
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) { a += 0.32 * (l[i] - a); b += 0.32 * (r[i] - b); l[i] = a; r[i] = b; }
  }
  let peak = 0.001;
  for (let i = 0; i < n; i++) { const x = Math.abs(l[i]), y = Math.abs(r[i]); if (x > peak) peak = x; if (y > peak) peak = y; }
  const g = 0.89 / peak * 1.1;
  const fadeN = Math.floor(sr * 2.0);
  for (let i = 0; i < n; i++) {
    const f = i > n - fadeN ? (n - i) / fadeN : 1;
    l[i] = Math.tanh(l[i] * g) * f;
    r[i] = Math.tanh(r[i] * g) * f;
  }
  return { l, r, sr };
}
