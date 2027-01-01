// Tiny chiptune synthesizer: square / triangle / noise / sine voices,
// a looping 8-bar song and sound effects. Runs in an AudioWorklet when
// possible (ScriptProcessor fallback).

class SynthCore {
  constructor(sr) {
    this.sr = sr;
    this.sfx = [];
    this.mus = [];
    for (let i = 0; i < 40; i++) this.sfx.push({ active: false });
    for (let i = 0; i < 24; i++) this.mus.push({ active: false });
    this.rng = 0x12345678;
    this.stepAcc = 0; this.step = 0; this.loopCount = 0;
    this.musicGain = 1; this.musicOn = true;
    this.bpm = 126;
    this.roots = [45, 41, 48, 43, 45, 41, 43, 40];
    this.tones = [[57, 60, 64], [57, 60, 65], [55, 60, 64], [55, 59, 62],
                  [57, 60, 64], [57, 60, 65], [55, 59, 62], [56, 59, 64]];
    this.leadNote = new Array(128).fill(-1);
    this.leadLen = new Array(128).fill(0);
    const melody = [
      [[0, 69, 2], [2, 72, 2], [4, 76, 4], [8, 74, 2], [10, 72, 2], [12, 71, 2], [14, 72, 2]],
      [[0, 69, 4], [4, 65, 2], [6, 69, 2], [8, 72, 4], [12, 69, 4]],
      [[0, 67, 2], [2, 72, 2], [4, 76, 2], [6, 79, 2], [8, 76, 4], [12, 74, 2], [14, 72, 2]],
      [[0, 74, 6], [6, 71, 2], [8, 67, 4], [12, 71, 2], [14, 74, 2]],
      [[0, 76, 2], [2, 74, 2], [4, 72, 2], [6, 74, 2], [8, 76, 4], [12, 81, 4]],
      [[0, 77, 4], [4, 76, 2], [6, 74, 2], [8, 72, 4], [12, 69, 4]],
      [[0, 71, 2], [2, 74, 2], [4, 79, 4], [8, 77, 2], [10, 76, 2], [12, 74, 4]],
      [[0, 76, 8], [8, 71, 4], [12, 68, 4]],
    ];
    melody.forEach((evs, bar) => {
      for (const [s, n, l] of evs) { this.leadNote[bar * 16 + s] = n; this.leadLen[bar * 16 + s] = l; }
    });
  }
  static mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  static V(wave, f0, f1, dur, vol, o) {
    o = o || {};
    return { active: true, wave, f0, f1, t: 0, dur, delay: o.delay || 0, vol,
             duty: o.duty == null ? 0.5 : o.duty, phase: 0, nz: 0, pan: o.pan || 0,
             curve: o.curve == null ? 1.5 : o.curve };
  }
  nextNoise() {
    let r = this.rng;
    r ^= r << 13; r >>>= 0; r ^= r >>> 17; r ^= r << 5; r >>>= 0;
    this.rng = r;
    return (r & 0xFFFF) / 32768 - 1;
  }
  add(v, pool) {
    let oldest = 0, oldT = -1;
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].active) { pool[i] = v; return; }
      if (pool[i].t > oldT) { oldT = pool[i].t; oldest = i; }
    }
    pool[oldest] = v;
  }
  addSfx(list) { for (const v of list) this.add(v, this.sfx); }
  sample(v, inv) {
    if (v.delay > 0) { v.delay -= inv; return 0; }
    v.t += inv;
    if (v.t >= v.dur) { v.active = false; return 0; }
    const p = v.t / v.dur;
    const f = v.f0 === v.f1 ? v.f0 : v.f0 * Math.pow(v.f1 / v.f0, p);
    v.phase += f * inv;
    if (v.phase >= 1) {
      v.phase -= Math.floor(v.phase);
      if (v.wave === 2) v.nz = this.nextNoise();
    }
    let s;
    switch (v.wave) {
      case 0: s = v.phase < v.duty ? 1 : -1; break;
      case 1: s = 4 * Math.abs(v.phase - 0.5) - 1; break;
      case 2: s = v.nz; break;
      default: s = Math.sin(2 * Math.PI * v.phase);
    }
    const att = Math.min(1, v.t / 0.003);
    return s * att * Math.pow(1 - p, v.curve) * v.vol;
  }
  musicStep(s) {
    const V = SynthCore.V, mtof = SynthCore.mtof, mp = this.mus;
    const bar = (s / 16) | 0, pos = s % 16;
    const sd = 60 / this.bpm / 4;
    const root = this.roots[bar], ch = this.tones[bar];
    if (pos % 2 === 0) {
      const pat = [0, 0, 12, 0, 0, 12, 7, 12];
      const m = root + pat[pos / 2];
      this.add(V(1, mtof(m), mtof(m), sd * 1.8, 0.26, { curve: 0.6 }), mp);
    }
    const ap = [0, 1, 2, 1];
    const am = ch[ap[pos % 4]] + 12;
    this.add(V(0, mtof(am), mtof(am), sd * 0.9, 0.03, { duty: 0.125, pan: pos % 2 === 0 ? -0.4 : 0.4 }), mp);
    if (pos === 0 || pos === 8 || (pos === 10 && bar % 2 === 1)) this.add(V(3, 160, 40, 0.14, 0.42, { curve: 1.5 }), mp);
    if (pos === 4 || pos === 12) this.add(V(2, 7000, 3000, 0.12, 0.12, { curve: 2 }), mp);
    if (pos % 2 === 1) this.add(V(2, 14000, 14000, 0.03, pos % 4 === 3 ? 0.04 : 0.02, { pan: 0.3, curve: 2 }), mp);
    if (this.loopCount % 3 !== 2 && this.leadNote[s] >= 0) {
      const f = mtof(this.leadNote[s]);
      this.add(V(0, f, f, this.leadLen[s] * sd * 0.95, 0.065, { duty: 0.5, curve: 0.45 }), mp);
    }
  }
  render(L, R, n) {
    const stepLen = this.sr * 60 / this.bpm / 4;
    const inv = 1 / this.sr;
    const target = this.musicOn ? 1 : 0;
    const mp = this.mus, sp = this.sfx;
    let acc = this.stepAcc, mg = this.musicGain;
    for (let f = 0; f < n; f++) {
      acc += 1;
      if (acc >= stepLen) {
        acc -= stepLen;
        if (mg > 0.001 || this.musicOn) this.musicStep(this.step);
        this.step++;
        if (this.step >= 128) { this.step = 0; this.loopCount++; }
      }
      mg += (target - mg) * 0.0004;
      let l = 0, r = 0;
      for (let i = 0; i < mp.length; i++) {
        const v = mp[i];
        if (!v.active) continue;
        const s = this.sample(v, inv) * mg;
        l += s * Math.min(1, 1 - v.pan); r += s * Math.min(1, 1 + v.pan);
      }
      for (let i = 0; i < sp.length; i++) {
        const v = sp[i];
        if (!v.active) continue;
        const s = this.sample(v, inv);
        l += s * Math.min(1, 1 - v.pan); r += s * Math.min(1, 1 + v.pan);
      }
      L[f] = Math.tanh(l * 1.1) * 0.85;
      if (R) R[f] = Math.tanh(r * 1.1) * 0.85;
    }
    this.stepAcc = acc; this.musicGain = mg;
  }
}

const WORKLET_SRC = `
class PBProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.core = new SynthCore(sampleRate);
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d.type === 'sfx') this.core.addSfx(d.voices);
      else if (d.type === 'music') this.core.musicOn = d.on;
    };
  }
  process(inputs, outputs) {
    const out = outputs[0];
    this.core.render(out[0], out[1] || null, out[0].length);
    return true;
  }
}
registerProcessor('pb-synth', PBProcessor);
`;

class Synth {
  constructor() {
    // like the Mac app: music and SFX start ON every launch (not saved)
    this._musicOn = true;
    this.sfxOn = true;
    this.ctx = null; this.node = null; this.core = null; this.ready = false;
  }
  get musicOn() { return this._musicOn; }
  set musicOn(v) {
    this._musicOn = v;
    this._send({ type: 'music', on: v });
  }
  toggleSfx() { this.sfxOn = !this.sfxOn; }
  // Must be called from a user gesture.
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    this.master = master;
    // A silent buffer unlocks iOS audio inside the gesture.
    try {
      const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
    } catch (e) {}
    ctx.resume();
    const fallback = () => {
      if (this.ready) return;
      const core = new SynthCore(ctx.sampleRate);
      core.musicOn = this._musicOn;
      const sp = ctx.createScriptProcessor(2048, 0, 2);
      sp.onaudioprocess = (e) => {
        const ob = e.outputBuffer;
        core.render(ob.getChannelData(0), ob.numberOfChannels > 1 ? ob.getChannelData(1) : null, ob.length);
      };
      sp.connect(master);
      this.core = core; this.node = sp; this.ready = true;
    };
    if (ctx.audioWorklet && window.Blob && window.URL) {
      let url;
      try {
        url = URL.createObjectURL(new Blob([SynthCore.toString() + '\n' + WORKLET_SRC], { type: 'application/javascript' }));
      } catch (e) { fallback(); return; }
      ctx.audioWorklet.addModule(url).then(() => {
        const n = new AudioWorkletNode(ctx, 'pb-synth', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
        n.connect(master);
        this.node = n; this.ready = true;
        n.port.postMessage({ type: 'music', on: this._musicOn });
      }).catch(fallback);
    } else fallback();
  }
  _send(msg) {
    if (!this.ready) return;
    if (this.core) {
      if (msg.type === 'sfx') this.core.addSfx(msg.voices); else this.core.musicOn = msg.on;
    } else this.node.port.postMessage(msg);
  }
  enqueue(vs) { if (this.sfxOn) this._send({ type: 'sfx', voices: vs }); }

  breakSound(m) {
    const f = 480 + m * 70 + Math.random() * 90;
    this.enqueue([SynthCore.V(0, f, f * 1.7, 0.05, 0.045, { duty: 0.25, pan: Math.random() - 0.5 })]);
  }
  buy() {
    const mtof = SynthCore.mtof;
    this.enqueue([72, 76, 79, 84].map((n, k) => SynthCore.V(0, mtof(n), mtof(n), 0.09, 0.09, { delay: k * 0.05, duty: 0.25, curve: 1 })));
  }
  deny() { this.enqueue([SynthCore.V(0, 190, 110, 0.18, 0.09, { duty: 0.5, curve: 0.8 })]); }
  click() { this.enqueue([SynthCore.V(0, 900, 1200, 0.03, 0.05, { duty: 0.25 })]); }
  boom() {
    this.enqueue([SynthCore.V(2, 4000, 150, 0.4, 0.22, { curve: 2 }), SynthCore.V(3, 110, 30, 0.35, 0.4, { curve: 1.2 })]);
  }
  win() {
    const mtof = SynthCore.mtof, V = SynthCore.V;
    const vs = [72, 76, 79, 84, 79, 84, 88, 91].map((n, k) => V(0, mtof(n), mtof(n), 0.14, 0.11, { delay: k * 0.12, duty: 0.5, curve: 0.7 }));
    vs.push(V(0, mtof(96), mtof(96), 1.2, 0.1, { delay: 0.96, duty: 0.25, curve: 1 }));
    vs.push(V(1, mtof(48), mtof(48), 1.4, 0.3, { delay: 0.96, curve: 1 }));
    this._send({ type: 'sfx', voices: vs });   // always plays, even with SFX off
  }
}
