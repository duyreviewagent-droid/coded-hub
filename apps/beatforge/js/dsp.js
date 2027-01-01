// BeatForge sound engine: sequencer + 15 synth voices + sampler + reverb/delay + limiter.
// A sample-accurate port of the desktop renderer. The factory is plain code (no imports) so it can
// run on the page (offline export / fallback) and be stringified into an AudioWorklet.

export function BFDSP_FACTORY() {
  const TAU = 2 * Math.PI;
  const hatFreqs = [205.3, 304.4, 369.6, 522.7];
  const cymFreqs = [245.0, 367.5, 431.3, 563.0];
  const bassDetune = [0.997, 1.003];
  const padDetune = [0.993, 0.998, 1.002, 1.007];
  const DRUMS = { kick: 1, snare: 1, clap: 1, hatClosed: 1, hatOpen: 1, tom: 1, rim: 1, cymbal: 1 };

  function polyBlep(t, dt) {
    if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
    if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
    return 0;
  }

  class SVF {
    constructor() { this.ic1 = 0; this.ic2 = 0; this.low = 0; this.band = 0; this.high = 0; }
    run(x, fc, res, sr) {
      const g = Math.tan(Math.PI * Math.min(fc, sr * 0.45) / sr);
      const k = 2 - 2 * Math.min(res, 0.98);
      const a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
      const v3 = x - this.ic2;
      const v1 = a1 * this.ic1 + a2 * v3;
      const v2 = this.ic2 + a2 * this.ic1 + a3 * v3;
      this.ic1 = 2 * v1 - this.ic1; this.ic2 = 2 * v2 - this.ic2;
      this.low = v2; this.band = v1; this.high = x - k * v1 - v2;
    }
  }

  class Voice {
    constructor() {
      this.active = false; this.ch = 0; this.kind = 'kick'; this.freq = 440; this.ratio = 1; this.vel = 1;
      this.t = 0; this.gate = 0; this.liveKey = -1; this.released = false; this.relLevel = 0; this.relT = 0;
      this.ph = new Float64Array(4); this.f1 = new SVF(); this.seed = 22222; this.spos = 0;
      this.attack = 0.005; this.release = 0.15; this.cutoff = 1;
    }
    reset() {
      this.t = 0; this.released = false; this.relLevel = 0; this.relT = 0; this.spos = 0;
      this.f1.ic1 = this.f1.ic2 = this.f1.low = this.f1.band = this.f1.high = 0;
    }
    noise() {
      let s = this.seed;
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      this.seed = s;
      return s / 2147483648.0 - 1;
    }
    adsr(sr, decay, sustain) {
      const ts = this.t / sr;
      let e;
      if (ts < this.attack) e = ts / this.attack;
      else e = sustain + (1 - sustain) * Math.exp(-(ts - this.attack) / decay);
      if (!this.released && this.t >= this.gate) { this.released = true; this.relLevel = e; this.relT = this.t; }
      if (this.released) {
        const r = (this.t - this.relT) / sr;
        e = this.relLevel * Math.exp(-r / Math.max(this.release, 0.005) * 4);
        if (r > this.release * 1.2 + 0.02) this.active = false;
      }
      return e;
    }
    next(sr, sample) {
      const ts = this.t / sr;
      const ph = this.ph, f1 = this.f1, ratio = this.ratio, freq = this.freq, cutoff = this.cutoff;
      let s = 0;
      switch (this.kind) {
        case 'kick': {
          const f = (48 + 160 * Math.exp(-ts / 0.028)) * ratio;
          ph[0] += f / sr; if (ph[0] > 1) ph[0] -= 1;
          s = Math.sin(TAU * ph[0]) * Math.exp(-ts / 0.38) * 1.15 + this.noise() * Math.exp(-ts / 0.0025) * 0.25;
          s = Math.tanh(s * 1.4);
          if (ts > 1.2) this.active = false;
          break;
        }
        case 'snare':
          ph[0] += 185 * ratio / sr; if (ph[0] > 1) ph[0] -= 1;
          f1.run(this.noise(), 1800 * ratio, 0.2, sr);
          s = Math.sin(TAU * ph[0]) * Math.exp(-ts / 0.07) * 0.55 + f1.high * Math.exp(-ts / 0.16) * 0.75;
          if (ts > 0.7) this.active = false;
          break;
        case 'clap': {
          f1.run(this.noise(), 1250 * ratio, 0.55, sr);
          let e = 0;
          for (let k = 0; k < 3; k++) { const d = ts - k * 0.011; if (d >= 0 && d < 0.011) e = Math.max(e, Math.exp(-d / 0.004)); }
          if (ts >= 0.022) e = Math.max(e, Math.exp(-(ts - 0.022) / 0.13));
          s = f1.band * e * 2.2;
          if (ts > 0.8) this.active = false;
          break;
        }
        case 'hatClosed': case 'hatOpen': {
          let m = 0;
          for (let k = 0; k < 4; k++) { ph[k] += hatFreqs[k] * 2 * ratio / sr; if (ph[k] > 1) ph[k] -= 1; m += ph[k] < 0.5 ? 1 : -1; }
          f1.run(m * 0.25 + this.noise() * 0.8, 7500 * ratio, 0.3, sr);
          const d = this.kind === 'hatClosed' ? 0.045 : 0.33;
          s = f1.high * Math.exp(-ts / d) * 0.7;
          if (ts > d * 7) this.active = false;
          break;
        }
        case 'tom': {
          const f = (105 + 80 * Math.exp(-ts / 0.05)) * ratio;
          ph[0] += f / sr; if (ph[0] > 1) ph[0] -= 1;
          s = Math.sin(TAU * ph[0]) * Math.exp(-ts / 0.3) + this.noise() * Math.exp(-ts / 0.004) * 0.2;
          if (ts > 1.5) this.active = false;
          break;
        }
        case 'rim':
          ph[0] += 1700 * ratio / sr; if (ph[0] > 1) ph[0] -= 1;
          f1.run(this.noise(), 3000, 0.6, sr);
          s = (Math.sin(TAU * ph[0]) * 0.6 + f1.band * 0.8) * Math.exp(-ts / 0.018);
          if (ts > 0.2) this.active = false;
          break;
        case 'cymbal': {
          let m = 0;
          for (let k = 0; k < 4; k++) { ph[k] += cymFreqs[k] * 3 * ratio / sr; if (ph[k] > 1) ph[k] -= 1; m += ph[k] < 0.5 ? 1 : -1; }
          f1.run(m * 0.2 + this.noise(), 5000 * ratio, 0.2, sr);
          s = f1.high * Math.exp(-ts / 0.9) * 0.55;
          if (ts > 5) this.active = false;
          break;
        }
        case 'bass': {
          const e = this.adsr(sr, 0.25, 0.75);
          let o = 0;
          for (let k = 0; k < 2; k++) {
            const dt = freq * bassDetune[k] / sr;
            ph[k] += dt; if (ph[k] >= 1) ph[k] -= 1;
            o += 2 * ph[k] - 1 - polyBlep(ph[k], dt);
          }
          ph[2] += freq * 0.5 / sr; if (ph[2] >= 1) ph[2] -= 1;
          o = o * 0.4 + Math.sin(TAU * ph[2]) * 0.5;
          const fc = 120 + cutoff * cutoff * 2600 * (1 + 2.5 * Math.exp(-ts / 0.12));
          f1.run(o, fc, 0.35, sr);
          s = f1.low * e;
          break;
        }
        case 'sub': {
          const e = this.adsr(sr, 0.9, 0.55);
          const f = freq * (1 + 0.6 * Math.exp(-ts / 0.025));
          ph[0] += f / sr; if (ph[0] >= 1) ph[0] -= 1;
          s = Math.tanh(Math.sin(TAU * ph[0]) * (1.2 + cutoff * 2)) * e * 0.9;
          break;
        }
        case 'lead': {
          const e = this.adsr(sr, 0.4, 0.8);
          const vib = 1 + 0.004 * Math.sin(TAU * 5.5 * ts) * Math.min(1, Math.max(0, ts - 0.25) * 3);
          const f = freq * vib;
          const dt1 = f * 1.004 / sr, dt2 = f * 0.996 / sr;
          ph[0] += dt1; if (ph[0] >= 1) ph[0] -= 1;
          ph[1] += dt2; if (ph[1] >= 1) ph[1] -= 1;
          const saw = 2 * ph[0] - 1 - polyBlep(ph[0], dt1);
          let sq = ph[1] < 0.5 ? 1.0 : -1.0;
          sq += polyBlep(ph[1], dt2) - polyBlep((ph[1] + 0.5) % 1, dt2);
          f1.run(saw * 0.5 + sq * 0.35, 500 + cutoff * cutoff * 8000, 0.25, sr);
          s = f1.low * e * 0.8;
          break;
        }
        case 'pluck': {
          const e = this.adsr(sr, 0.35, 0.0);
          const dt = freq / sr;
          ph[0] += dt; if (ph[0] >= 1) ph[0] -= 1;
          ph[1] += dt * 1.006; if (ph[1] >= 1) ph[1] -= 1;
          const o = (2 * ph[0] - 1 - polyBlep(ph[0], dt)) + (2 * ph[1] - 1 - polyBlep(ph[1], dt * 1.006));
          f1.run(o * 0.5, 200 + cutoff * 7000 * Math.exp(-ts / 0.09) + freq, 0.3, sr);
          s = f1.low * e;
          break;
        }
        case 'pad': {
          const e = this.adsr(sr, 1.5, 0.9);
          let o = 0;
          for (let k = 0; k < 4; k++) {
            const dt = freq * padDetune[k] * (k === 3 ? 2 : 1) / sr;
            ph[k] += dt; if (ph[k] >= 1) ph[k] -= 1;
            o += 2 * ph[k] - 1 - polyBlep(ph[k], dt);
          }
          const lfo = 1 + 0.25 * Math.sin(TAU * 0.3 * ts);
          f1.run(o * 0.25, (400 + cutoff * cutoff * 3500) * lfo, 0.2, sr);
          s = f1.low * e * 0.8;
          break;
        }
        case 'keys': {
          const e = this.adsr(sr, 1.1, 0.25);
          ph[0] += freq / sr; if (ph[0] >= 1) ph[0] -= 1;
          ph[1] += freq / sr; if (ph[1] >= 1) ph[1] -= 1;
          ph[2] += freq * 14 / sr; if (ph[2] >= 1) ph[2] -= 1;
          const idx = (0.6 + cutoff * 1.6) * Math.exp(-ts / 0.5) * this.vel;
          s = (Math.sin(TAU * ph[0] + idx * Math.sin(TAU * ph[1])) + 0.15 * Math.sin(TAU * ph[2]) * Math.exp(-ts / 0.05)) * e * 0.7;
          break;
        }
        case 'bell': {
          const e = this.adsr(sr, 1.8, 0.0);
          ph[0] += freq / sr; if (ph[0] >= 1) ph[0] -= 1;
          ph[1] += freq * 3.5 / sr; if (ph[1] >= 1) ph[1] -= 1;
          const idx = (1 + cutoff * 3) * Math.exp(-ts / 0.8);
          s = Math.sin(TAU * ph[0] + idx * Math.sin(TAU * ph[1])) * e * 0.6;
          break;
        }
        case 'sampler': {
          if (!sample || !sample.left || sample.left.length === 0) { this.active = false; return 0; }
          const e = this.adsr(sr, 10, 1);
          const i = Math.floor(this.spos);
          if (i + 1 >= sample.left.length) { this.active = false; return 0; }
          const fr = this.spos - i;
          const L = sample.left, R = sample.right;
          const l = L[i] * (1 - fr) + L[i + 1] * fr;
          const r = R[i] * (1 - fr) + R[i + 1] * fr;
          this.spos += ratio * sample.rate / sr;
          s = (l + r) * 0.5 * e;
          break;
        }
        default: this.active = false; return 0;
      }
      this.t += 1;
      return s * this.vel;
    }
  }

  class Comb {
    constructor(n) { this.buf = new Float32Array(Math.max(1, n)); this.i = 0; this.store = 0; }
    run(x, fb, damp) {
      const y = this.buf[this.i];
      this.store = y * (1 - damp) + this.store * damp;
      this.buf[this.i] = x + this.store * fb;
      this.i += 1; if (this.i >= this.buf.length) this.i = 0;
      return y;
    }
  }
  class Allpass {
    constructor(n) { this.buf = new Float32Array(Math.max(1, n)); this.i = 0; }
    run(x) {
      const b = this.buf[this.i];
      this.buf[this.i] = x + b * 0.5;
      this.i += 1; if (this.i >= this.buf.length) this.i = 0;
      return b - x;
    }
  }
  class Reverb {
    constructor(sr) {
      const s = sr / 44100;
      const c = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
      const a = [556, 441, 341, 225];
      this.combsL = c.map(v => new Comb(Math.floor(v * s)));
      this.combsR = c.map(v => new Comb(Math.floor((v + 23) * s)));
      this.apL = a.map(v => new Allpass(Math.floor(v * s)));
      this.apR = a.map(v => new Allpass(Math.floor((v + 23) * s)));
      this.outL = 0; this.outR = 0;
    }
    run(x, size) {
      const fb = 0.7 + size * 0.28;
      let l = 0, r = 0;
      for (let k = 0; k < 8; k++) { l += this.combsL[k].run(x, fb, 0.3); r += this.combsR[k].run(x, fb, 0.3); }
      for (let k = 0; k < 4; k++) { l = this.apL[k].run(l); r = this.apR[k].run(r); }
      this.outL = l * 0.12; this.outR = r * 0.12;
    }
  }

  // Immutable snapshot of the song for the audio thread.
  function makeState(project, samples, songMode, patternID) {
    const chans = [], chanIDs = [];
    const anySolo = project.channels.some(c => c.solo);
    for (const c of project.channels) {
      const v = c.volume * c.volume;
      const a = (c.pan + 1) * Math.PI / 4;
      chanIDs.push(c.id);
      chans.push({
        kind: c.kind, gainL: v * Math.cos(a) * 1.414, gainR: v * Math.sin(a) * 1.414,
        rev: c.reverb, del: c.delay, pitch: c.pitch | 0, attack: c.attack, release: c.release, cutoff: c.cutoff,
        rootNote: c.rootNote, audible: !c.mute && (!anySolo || c.solo), sample: samples ? samples[c.id] || null : null,
      });
    }
    const patterns = {};
    for (const p of project.patterns) patterns[p.id] = p;
    const st = { project, chans, chanIDs, patterns, songMode, patternID };
    st.loopLength = songMode ? songLengthSteps(project) : ((patterns[patternID] && patterns[patternID].bars * 16) || 16);
    return st;
  }

  function songLengthSteps(p) {
    let end = 0;
    for (const c of p.clips) end = Math.max(end, c.start + c.length);
    return Math.max(16, Math.ceil(end / 16) * 16);
  }

  class Renderer {
    constructor(sr, state) {
      this.sr = sr; this.state = state; this.playing = false; this.position = 0;
      this.voices = []; for (let i = 0; i < 96; i++) this.voices.push(new Voice());
      this.reverb = new Reverb(sr);
      this.dl = new Float32Array(Math.floor(sr * 3)); this.dr = new Float32Array(Math.floor(sr * 3)); this.di = 0;
      this.chanPeak = new Float32Array(256);
      this.masterPeakL = 0; this.masterPeakR = 0;
      this.seedCounter = 1; this.limGain = 1;
      this.limRel = 1 - Math.exp(-1 / (0.08 * sr));
      this.evs = [];
      this.triggered = 0;   // voices started (stats for tests)
    }
    get stepsPerSample() { return this.state.project.bpm / 60 * 4 / this.sr; }

    trigger(ch, pitch, vel, gate, liveKey = -1) {
      const st = this.state;
      if (ch >= st.chans.length) return;
      const c = st.chans[ch];
      let slot = -1;
      for (let i = 0; i < this.voices.length; i++) if (!this.voices[i].active) { slot = i; break; }
      if (slot < 0) {
        let best = 0, bt = -1;
        for (let i = 0; i < this.voices.length; i++) if (this.voices[i].t > bt) { bt = this.voices[i].t; best = i; }
        slot = best;
      }
      if (c.kind === 'hatClosed') {
        for (const v of this.voices) if (v.active && v.kind === 'hatOpen') v.active = false;
      }
      const p = pitch + c.pitch;
      const v = this.voices[slot];
      v.reset();
      v.active = true; v.ch = ch; v.kind = c.kind;
      v.freq = 440 * Math.pow(2, (p - 69) / 12);
      v.ratio = Math.pow(2, (p - c.rootNote) / 12);
      v.vel = vel; v.gate = gate; v.liveKey = liveKey;
      v.attack = Math.max(0.002, c.attack); v.release = c.release; v.cutoff = c.cutoff;
      if (c.kind === 'pad') v.attack = Math.max(v.attack, 0.15);
      this.seedCounter = (Math.imul(this.seedCounter, 1664525) + 1013904223) >>> 0;
      v.seed = (this.seedCounter | 1) >>> 0;
      v.ph[0] = 0; v.ph[1] = 0.25; v.ph[2] = 0.5; v.ph[3] = 0.75;
      this.triggered++;
    }
    release(ch, liveKey) {
      for (const v of this.voices) if (v.active && v.ch === ch && v.liveKey === liveKey) { v.gate = Math.min(v.gate, v.t); v.liveKey = -2; }
    }
    allNotesOff() { for (const v of this.voices) v.active = false; }

    swingShift(t) {
      const r = Math.round(t);
      if (Math.abs(t - r) < 0.001 && (((r % 2) + 2) % 2) === 1) return this.state.project.swing * 0.5;
      return 0;
    }

    patternEvents(p, base, a, b, limit, startSample, sps, evs) {
      const st = this.state;
      const stepGate = Math.floor(1 / sps * 0.9);
      const len = p.bars * 16;
      for (let ci = 0; ci < st.chanIDs.length; ci++) {
        const cid = st.chanIDs[ci], c = st.chans[ci];
        const row = p.steps[cid];
        if (row) {
          const n = Math.min(row.length, len);
          for (let i = 0; i < n; i++) {
            if (!(row[i] > 0)) continue;
            const lt = i + this.swingShift(i);
            const t = base + lt;
            if (lt < limit && t >= a && t < b) evs.push({ offset: Math.floor(startSample + (t - a) / sps), ch: ci, pitch: c.rootNote, vel: row[i], gate: stepGate });
          }
        }
        const notes = p.notes[cid];
        if (notes) {
          for (const nt of notes) {
            const lt = nt.start + this.swingShift(nt.start);
            const t = base + lt;
            if (lt < limit && t >= a && t < b)
              evs.push({ offset: Math.floor(startSample + (t - a) / sps), ch: ci, pitch: nt.pitch, vel: nt.velocity, gate: Math.max(1, Math.floor(nt.length / sps * 0.98)) });
          }
        }
      }
    }

    gather(a, b, startSample, sps, evs) {
      const st = this.state;
      if (st.songMode) {
        for (const clip of st.project.clips) {
          const cs = clip.start, ce = clip.start + clip.length;
          const p = st.patterns[clip.pattern];
          if (!(cs < b && ce > a) || !p) continue;
          const pl = p.bars * 16;
          const la = Math.max(0, a - cs), lb = Math.min(clip.length, b - cs);
          let k = Math.floor(la / pl);
          while (k * pl < lb) {
            const base = cs + k * pl;
            this.patternEvents(p, base, a, b, Math.min(pl, ce - base), startSample, sps, evs);
            k += 1;
          }
        }
      } else {
        const p = st.patternID != null ? st.patterns[st.patternID] : null;
        if (p) this.patternEvents(p, 0, a, b, p.bars * 16, startSample, sps, evs);
      }
    }

    // Renders `frames` samples into outL/outR starting at index `off`.
    render(frames, outL, outR, off = 0) {
      const evs = this.evs; evs.length = 0;
      const st = this.state;
      const sps = this.stepsPerSample;
      if (this.playing) {
        const L = st.loopLength;
        if (this.position >= L) this.position = this.position % L;
        const span = frames * sps;
        if (this.position + span <= L) {
          this.gather(this.position, this.position + span, 0, sps, evs);
        } else {
          this.gather(this.position, L, 0, sps, evs);
          const o = (L - this.position) / sps;
          this.gather(0, this.position + span - L, o, sps, evs);
        }
        if (evs.length > 1) evs.sort((x, y) => x.offset - y.offset);
        this.position += span;
        if (this.position >= L) this.position -= L;
      }
      let ei = 0;
      const proj = st.project;
      const size = proj.reverbSize;
      const dl = this.dl, dr = this.dr, dlenMax = dl.length;
      const dlen = Math.max(1, Math.min(dlenMax - 1, Math.floor(proj.delayTime / sps)));
      const fb = proj.delayFeedback;
      const mv = proj.masterVolume * 2.6;
      const chans = st.chans, voices = this.voices, nv = voices.length, sr = this.sr, chanPeak = this.chanPeak;
      const rev = this.reverb;
      let pkL = 0, pkR = 0;
      for (let f = 0; f < frames; f++) {
        while (ei < evs.length && evs[ei].offset <= f) {
          const e = evs[ei];
          this.trigger(e.ch, e.pitch, e.vel, e.gate);
          ei += 1;
        }
        let l = 0, r = 0, rs = 0, ds = 0;
        for (let i = 0; i < nv; i++) {
          const v = voices[i];
          if (!v.active) continue;
          const ch = v.ch;
          if (ch >= chans.length) { v.active = false; continue; }
          const c = chans[ch];
          const s = v.next(sr, c.sample);
          if (!c.audible) continue;
          const vl = s * c.gainL, vr = s * c.gainR;
          l += vl; r += vr;
          const m = (vl + vr) * 0.5;
          rs += m * c.rev; ds += m * c.del;
          const am = Math.abs(m); if (am > chanPeak[ch]) chanPeak[ch] = am;
        }
        let rd = this.di - dlen; if (rd < 0) rd += dlenMax;
        const yl = dl[rd], yr = dr[rd];
        dl[this.di] = ds + yr * fb;
        dr[this.di] = yl * fb;
        this.di += 1; if (this.di >= dlenMax) this.di = 0;
        rev.run(rs + (yl + yr) * 0.15, size);
        l = (l + yl + rev.outL) * mv;
        r = (r + yr + rev.outR) * mv;
        const pk = Math.max(Math.abs(l), Math.abs(r));
        const target = pk > 0.9 ? 0.9 / pk : 1;
        if (target < this.limGain) this.limGain = target; else this.limGain += (target - this.limGain) * this.limRel;
        l *= this.limGain; r *= this.limGain;
        l = l > 0.9 ? 0.9 + 0.1 * Math.tanh((l - 0.9) / 0.1) : (l < -0.9 ? -0.9 + 0.1 * Math.tanh((l + 0.9) / 0.1) : l);
        r = r > 0.9 ? 0.9 + 0.1 * Math.tanh((r - 0.9) / 0.1) : (r < -0.9 ? -0.9 + 0.1 * Math.tanh((r + 0.9) / 0.1) : r);
        outL[off + f] = l; outR[off + f] = r;
        const al = Math.abs(l), ar = Math.abs(r);
        if (al > pkL) pkL = al; if (ar > pkR) pkR = ar;
      }
      if (pkL > this.masterPeakL) this.masterPeakL = pkL;
      if (pkR > this.masterPeakR) this.masterPeakR = pkR;
    }

    activeVoices() { let n = 0; for (const v of this.voices) if (v.active) n++; return n; }
  }

  // Command handling shared by the worklet and the ScriptProcessor fallback.
  class Host {
    constructor(sr) {
      this.sr = sr;
      this.samples = {};
      this.proj = null; this.songMode = false; this.patternID = null;
      this.r = new Renderer(sr, makeState({ bpm: 128, swing: 0, masterVolume: 1, reverbSize: 0.5, delayTime: 3, delayFeedback: 0.4, channels: [], patterns: [], clips: [] }, {}, false, null));
      this.sinceReport = 0;
    }
    rebuild() { if (this.proj) this.r.state = makeState(this.proj, this.samples, this.songMode, this.patternID); }
    handle(msg) {
      const r = this.r;
      switch (msg.type) {
        case 'state': this.proj = msg.project; this.songMode = msg.songMode; this.patternID = msg.patternID; this.rebuild(); break;
        case 'sample':
          if (msg.left) this.samples[msg.id] = { left: msg.left, right: msg.right, rate: msg.rate };
          else delete this.samples[msg.id];
          this.rebuild(); break;
        case 'play': r.playing = true; break;
        case 'stop': r.playing = false; r.allNotesOff(); break;
        case 'seek': r.position = msg.pos; break;
        case 'noteOn': r.trigger(msg.ch, msg.pitch, msg.vel, msg.gate == null ? Infinity : msg.gate, msg.gate == null ? msg.pitch : -1); break;
        case 'noteOff': r.release(msg.ch, msg.pitch); break;
        case 'allOff': r.allNotesOff(); break;
      }
    }
    process(frames, L, R, post) {
      this.r.render(frames, L, R, 0);
      this.sinceReport += frames;
      if (this.sinceReport >= this.sr / 40) {
        this.sinceReport = 0;
        const r = this.r;
        const n = Math.min(256, r.state.chans.length);
        const meters = new Float32Array(n);
        for (let i = 0; i < n; i++) { meters[i] = r.chanPeak[i]; r.chanPeak[i] = 0; }
        post({ type: 'status', pos: r.playing ? r.position : -1, meters, ml: r.masterPeakL, mr: r.masterPeakR, voices: r.activeVoices(), triggered: r.triggered });
        r.masterPeakL = 0; r.masterPeakR = 0;
      }
    }
  }

  function render(project, samples, songMode, patternID, sr) {
    // Offline export, exactly like the desktop exporter. Returns a generator so the UI can stay responsive.
    const st = makeState(project, samples, songMode, patternID);
    const rend = new Renderer(sr, st);
    rend.playing = true;
    const songSamples = Math.floor(st.loopLength / rend.stepsPerSample);
    const tail = Math.floor(sr * 2.5);
    const total = songSamples + tail;
    const L = new Float32Array(total), R = new Float32Array(total);
    let pos = 0;
    const block = 512;
    return {
      L, R, total,
      step(maxSamples) {
        const end = Math.min(total, pos + maxSamples);
        while (pos < end) {
          const n = Math.min(block, total - pos);
          if (pos >= songSamples) rend.playing = false;
          else if (pos + n > songSamples) { const m = songSamples - pos; rend.render(m, L, R, pos); pos += m; continue; }
          rend.render(n, L, R, pos);
          pos += n;
        }
        return pos / total;
      },
      done() { return pos >= total; },
    };
  }

  return { Renderer, Host, makeState, songLengthSteps, render, DRUMS };
}

// Registers the AudioWorklet processor (runs inside the worklet scope).
export function BFDSP_WORKLET(lib) {
  class BeatForgeProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.host = new lib.Host(sampleRate);
      this.port.onmessage = e => { const m = e.data; if (Array.isArray(m)) m.forEach(x => this.host.handle(x)); else this.host.handle(m); };
    }
    process(inputs, outputs) {
      const out = outputs[0];
      const L = out[0], R = out[1] || out[0];
      this.host.process(L.length, L, R, m => this.port.postMessage(m));
      return true;
    }
  }
  registerProcessor('beatforge', BeatForgeProcessor);
}
