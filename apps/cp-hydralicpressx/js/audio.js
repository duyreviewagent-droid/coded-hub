// hydralic-pressX-simulator — every sound is synthesised live: the hydraulic power unit (motor, pump whine, oil
// flow, frame groan), contact clunks, material crunches (tin, steel, plastic, paper, wood, glass, squish...),
// pops, fizz, sparks, fire — plus an industrial lo-fi soundtrack.
export class Audio {
  constructor() { this.ctx = null; this.music = true; this.sfx = true; this.musicVol = 0.32; this.sfxVol = 0.9; }

  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = C.createGain(); this.master.gain.value = 0.9;
    const comp = C.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master.connect(comp).connect(C.destination);
    this.sfxBus = C.createGain(); this.sfxBus.gain.value = this.sfx ? this.sfxVol : 0; this.sfxBus.connect(this.master);
    this.musBus = C.createGain(); this.musBus.gain.value = this.music ? this.musicVol : 0; this.musBus.connect(this.master);
    // a big concrete-and-steel workshop reverb
    this.verb = C.createConvolver(); this.verb.buffer = this.impulse(2.6, 2.4);
    this.verbIn = C.createGain(); this.verbIn.gain.value = 0.32; this.verbIn.connect(this.verb).connect(this.master);
    // white noise
    const nb = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    this.buildMachine();
    this.startMusic();
  }
  impulse(sec, decay) {
    const C = this.ctx, n = Math.floor(C.sampleRate * sec), b = C.createBuffer(2, n, C.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) { const t = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < C.sampleRate * 0.012 ? 0.3 : 1); } }
    return b;
  }
  setMusic(on) { this.music = on; if (this.musBus) this.musBus.gain.setTargetAtTime(on ? this.musicVol : 0, this.ctx.currentTime, 0.3); }
  setSfx(on) { this.sfx = on; if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(on ? this.sfxVol : 0, this.ctx.currentTime, 0.05); }

  // ---------------------------------------------------------------- helpers
  noise(t, dur, { type = 'bandpass', f = 1000, q = 1, gain = 0.5, a = 0.002, f2 = null, verb = 0.3, pan = 0, dest } = {}) {
    const C = this.ctx, s = C.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const fl = C.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = C.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = C.createStereoPanner(); p.pan.value = pan;
    s.connect(fl).connect(g).connect(p); p.connect(dest || this.sfxBus); if (verb) { const v = C.createGain(); v.gain.value = verb; p.connect(v).connect(this.verbIn); }
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  tone(t, dur, { f = 440, f2 = null, type = 'sine', gain = 0.3, a = 0.003, verb = 0.3, pan = 0, dest, curve = 'exp' } = {}) {
    const C = this.ctx, o = C.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = C.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + a);
    if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + dur); else g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const p = C.createStereoPanner(); p.pan.value = pan;
    o.connect(g).connect(p); p.connect(dest || this.sfxBus); if (verb) { const v = C.createGain(); v.gain.value = verb; p.connect(v).connect(this.verbIn); }
    o.start(t); o.stop(t + dur + 0.05);
  }
  get now() { return this.ctx.currentTime; }
  ok() { return this.ctx && this.ctx.state === 'running'; }

  // ---------------------------------------------------------------- the hydraulic power unit (continuous)
  buildMachine() {
    const C = this.ctx;
    const mk = (type, f) => { const o = C.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    // electric motor: 50 Hz hum + harmonics
    this.motorG = C.createGain(); this.motorG.gain.value = 0;
    const mlp = C.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 420;
    this.m1 = mk('sawtooth', 49.5); this.m2 = mk('sawtooth', 99.8); this.m3 = mk('sine', 150);
    const g2 = C.createGain(); g2.gain.value = 0.5; const g3 = C.createGain(); g3.gain.value = 0.35;
    this.m1.connect(mlp); this.m2.connect(g2).connect(mlp); this.m3.connect(g3).connect(mlp);
    mlp.connect(this.motorG).connect(this.sfxBus);
    // gear pump whine (rises with pressure)
    this.whineG = C.createGain(); this.whineG.gain.value = 0;
    this.w1 = mk('triangle', 320); this.w2 = mk('sine', 640);
    const wl = mk('sine', 5.3), wlg = C.createGain(); wlg.gain.value = 4; wl.connect(wlg); wlg.connect(this.w1.frequency);
    const wbp = C.createBiquadFilter(); wbp.type = 'bandpass'; wbp.frequency.value = 700; wbp.Q.value = 0.7; this.wbp = wbp;
    const w2g = C.createGain(); w2g.gain.value = 0.4;
    this.w1.connect(wbp); this.w2.connect(w2g).connect(wbp); wbp.connect(this.whineG).connect(this.sfxBus);
    // oil rushing through the valves
    this.flowG = C.createGain(); this.flowG.gain.value = 0;
    const fs = C.createBufferSource(); fs.buffer = this.noiseBuf; fs.loop = true; fs.start();
    const fbp = C.createBiquadFilter(); fbp.type = 'bandpass'; fbp.frequency.value = 900; fbp.Q.value = 0.9; this.fbp = fbp;
    fs.connect(fbp).connect(this.flowG).connect(this.sfxBus);
    // the frame groaning under load
    this.groanG = C.createGain(); this.groanG.gain.value = 0;
    this.gr = mk('sawtooth', 42); const grl = mk('sine', 0.7), grlg = C.createGain(); grlg.gain.value = 6; grl.connect(grlg).connect(this.gr.frequency);
    const glp = C.createBiquadFilter(); glp.type = 'lowpass'; glp.frequency.value = 220; glp.Q.value = 6;
    this.gr.connect(glp).connect(this.groanG); this.groanG.connect(this.sfxBus); const gv = C.createGain(); gv.gain.value = 0.4; this.groanG.connect(gv).connect(this.verbIn);
    // fire roar
    this.fireG = C.createGain(); this.fireG.gain.value = 0;
    const frs = C.createBufferSource(); frs.buffer = this.noiseBuf; frs.loop = true; frs.start(0, 0.7);
    const flp = C.createBiquadFilter(); flp.type = 'lowpass'; flp.frequency.value = 700;
    frs.connect(flp).connect(this.fireG).connect(this.sfxBus);
    // hiss (fizz / aerosol escaping)
    this.hissG = C.createGain(); this.hissG.gain.value = 0;
    const hs = C.createBufferSource(); hs.buffer = this.noiseBuf; hs.loop = true; hs.start(0, 1.1);
    const hhp = C.createBiquadFilter(); hhp.type = 'highpass'; hhp.frequency.value = 3500;
    hs.connect(hhp).connect(this.hissG).connect(this.sfxBus);
  }
  // called every frame: motion 0..1 (how fast rams move), load 0..1 (force / capacity), stalled, fire 0..1, hiss 0..1
  machine(motion, load, stalled, fire = 0, hiss = 0) {
    if (!this.ok()) return;
    const t = this.now, s = (p, v, k = 0.08) => p.setTargetAtTime(v, t, k);
    const run = Math.min(1, motion * 1.5 + load * 0.8 + (stalled ? 0.8 : 0));
    s(this.motorG.gain, 0.025 + 0.11 * run);
    const mf = 49.5 * (1 - 0.06 * load);              // motor slows a touch under load
    s(this.m1.frequency, mf); s(this.m2.frequency, mf * 2.016); s(this.m3.frequency, mf * 3.03);
    s(this.whineG.gain, 0.012 * run + 0.05 * load + (stalled ? 0.04 : 0));
    s(this.w1.frequency, 300 + load * 520 + motion * 90); s(this.w2.frequency, (300 + load * 520 + motion * 90) * 2.01); s(this.wbp.frequency, 600 + load * 900);
    s(this.flowG.gain, 0.05 * Math.min(1, motion * 1.4) + 0.01 * load);
    s(this.fbp.frequency, 700 + motion * 900);
    s(this.groanG.gain, stalled ? 0.16 : load > 0.6 ? (load - 0.6) * 0.25 : 0, 0.15);
    s(this.gr.frequency, 36 + load * 18);
    s(this.fireG.gain, fire * (0.18 + Math.random() * 0.12), 0.05);
    s(this.hissG.gain, hiss * 0.14, 0.05);
  }

  // ---------------------------------------------------------------- one-shots
  click() { if (!this.ok()) return; this.tone(this.now, 0.04, { f: 1800, f2: 900, gain: 0.08, verb: 0 }); }
  valve() { if (!this.ok()) return; const t = this.now; this.noise(t, 0.35, { type: 'highpass', f: 2600, gain: 0.08, a: 0.01, verb: 0.2 }); this.tone(t, 0.09, { f: 140, f2: 70, gain: 0.12, verb: 0.1 }); }
  clunk(v = 1) {
    if (!this.ok()) return; const t = this.now, g = Math.min(1, v);
    this.tone(t, 0.35, { f: 95, f2: 42, gain: 0.5 * g, verb: 0.5 });
    this.noise(t, 0.18, { type: 'lowpass', f: 900, f2: 200, gain: 0.35 * g, verb: 0.5 });
    for (const [f, k] of [[412, 1], [1093, 0.5], [2310, 0.25]]) this.tone(t, 0.9, { f, gain: 0.03 * g * k, verb: 0.6 });
  }
  thud(v = 1) { if (!this.ok()) return; const t = this.now; this.tone(t, 0.25, { f: 70, f2: 40, gain: 0.4 * Math.min(1, v), verb: 0.4 }); this.noise(t, 0.12, { type: 'lowpass', f: 600, gain: 0.25 * Math.min(1, v) }); }
  // material deformation: amount = strain this frame; schedules grains so a fast crush sounds denser
  deform(kind, amount, dt) {
    if (!this.ok() || amount <= 0) return;
    this.acc = (this.acc || 0) + amount * ({ tin: 900, steel: 260, plastic: 600, paper: 1100, wood: 400, crunch: 900, squish: 260, rubber: 90, soft: 200, glass: 300, ceramic: 300, stone: 300 }[kind] || 400);
    let n = Math.min(12, Math.floor(this.acc)); this.acc -= n;
    const t = this.now;
    for (let i = 0; i < n; i++) this.grain(kind, t + Math.random() * dt * 1.5, Math.min(1, 0.4 + amount * 30));
  }
  grain(kind, t, v) {
    const r = Math.random, pan = (r() - 0.5) * 0.5;
    switch (kind) {
      case 'tin': this.noise(t, 0.02 + r() * 0.05, { f: 1800 + r() * 4000, q: 2 + r() * 4, gain: 0.25 * v, pan, verb: 0.25 }); if (r() < 0.35) this.tone(t, 0.12 + r() * 0.2, { f: 1400 + r() * 3200, gain: 0.03 * v, pan, verb: 0.4 }); if (r() < 0.12) this.tone(t, 0.1, { f: 180 + r() * 120, f2: 90, gain: 0.12 * v, type: 'triangle', verb: 0.3 }); break;
      case 'steel': this.tone(t, 0.15 + r() * 0.3, { f: 50 + r() * 70, f2: 35 + r() * 30, type: 'sawtooth', gain: 0.05 * v, verb: 0.5 }); this.noise(t, 0.06, { f: 500 + r() * 900, q: 3, gain: 0.08 * v, verb: 0.3 }); if (r() < 0.25) this.tone(t, 0.6, { f: 700 + r() * 1800, gain: 0.02 * v, verb: 0.5 }); break;
      case 'plastic': this.noise(t, 0.008 + r() * 0.025, { f: 1200 + r() * 2600, q: 3, gain: 0.32 * v, pan, verb: 0.2 }); if (r() < 0.2) this.noise(t, 0.04, { f: 600, q: 2, gain: 0.15 * v }); break;
      case 'paper': this.noise(t, 0.006 + r() * 0.03, { type: 'highpass', f: 1800 + r() * 3000, gain: 0.18 * v, pan, verb: 0.1 }); break;
      case 'crunch': this.noise(t, 0.01 + r() * 0.04, { f: 900 + r() * 2500, q: 1.5, gain: 0.3 * v, pan, verb: 0.15 }); break;
      case 'wood': this.noise(t, 0.02 + r() * 0.05, { f: 500 + r() * 1400, q: 2.5, gain: 0.3 * v, pan, verb: 0.35 }); if (r() < 0.3) this.tone(t, 0.08, { f: 200 + r() * 200, f2: 90, gain: 0.12 * v, verb: 0.2 }); break;
      case 'squish': this.noise(t, 0.06 + r() * 0.12, { type: 'lowpass', f: 300 + r() * 600, f2: 120 + r() * 200, q: 4, gain: 0.3 * v, pan, verb: 0.15 }); if (r() < 0.4) this.tone(t, 0.05 + r() * 0.05, { f: 180 + r() * 380, f2: 600 + r() * 600, gain: 0.05 * v, verb: 0.1 }); break;
      case 'rubber': this.tone(t, 0.06 + r() * 0.12, { f: 500 + r() * 700, f2: 700 + r() * 900, type: 'sawtooth', gain: 0.025 * v, verb: 0.2 }); this.noise(t, 0.08, { type: 'lowpass', f: 400, gain: 0.08 * v }); break;
      case 'soft': this.noise(t, 0.08 + r() * 0.1, { type: 'lowpass', f: 350 + r() * 300, gain: 0.18 * v, pan, verb: 0.1 }); break;
      default: this.noise(t, 0.02 + r() * 0.04, { f: 1500 + r() * 3000, q: 2, gain: 0.25 * v, pan, verb: 0.3 });
    }
  }
  shatter(kind, v = 1) {
    if (!this.ok()) return; const t = this.now, r = Math.random;
    if (kind === 'glass' || kind === 'ice') {
      this.noise(t, 0.5, { type: 'highpass', f: 2200, gain: 0.55 * v, a: 0.001, verb: 0.5 });
      this.noise(t, 0.12, { f: 900, q: 1, gain: 0.4 * v, a: 0.001, verb: 0.3 });
      for (let i = 0; i < 46; i++) this.tone(t + Math.pow(r(), 2) * 1.4, 0.05 + r() * 0.25, { f: 2800 + r() * 6500, gain: 0.04 + r() * 0.05, pan: (r() - 0.5), verb: 0.6 });
    } else if (kind === 'ceramic') {
      this.noise(t, 0.35, { f: 2200, q: 0.8, gain: 0.55 * v, a: 0.001, verb: 0.45 });
      this.tone(t, 0.2, { f: 160, f2: 70, gain: 0.3 * v, verb: 0.3 });
      for (let i = 0; i < 30; i++) this.tone(t + Math.pow(r(), 2) * 1.0, 0.04 + r() * 0.12, { f: 1600 + r() * 3200, gain: 0.04 + r() * 0.04, pan: r() - 0.5, verb: 0.45 });
    } else if (kind === 'wood') {
      this.noise(t, 0.25, { f: 800, q: 1.2, gain: 0.7 * v, a: 0.001, verb: 0.5 }); this.tone(t, 0.18, { f: 140, f2: 60, gain: 0.35 * v, verb: 0.4 });
      for (let i = 0; i < 12; i++) this.noise(t + r() * 0.5, 0.03, { f: 1000 + r() * 2000, q: 3, gain: 0.2, verb: 0.3 });
    } else if (kind === 'plastic' || kind === 'crunch') {
      this.noise(t, 0.15, { f: 1800, q: 1, gain: 0.6 * v, a: 0.001, verb: 0.4 });
      for (let i = 0; i < 18; i++) this.noise(t + r() * 0.4, 0.015, { f: 1500 + r() * 3000, q: 3, gain: 0.2, verb: 0.2 });
    } else { // stone / brick / concrete
      this.noise(t, 0.45, { type: 'lowpass', f: 2500, f2: 300, gain: 0.8 * v, a: 0.001, verb: 0.6 });
      this.tone(t, 0.3, { f: 90, f2: 40, gain: 0.5 * v, verb: 0.5 });
      for (let i = 0; i < 22; i++) this.noise(t + r() * 0.9, 0.03 + r() * 0.05, { f: 600 + r() * 2000, q: 2, gain: 0.12, verb: 0.4 });
    }
  }
  pop(v = 1) {
    if (!this.ok()) return; const t = this.now;
    this.noise(t, 0.4, { type: 'lowpass', f: 6000, f2: 300, gain: 0.95 * v, a: 0.0005, verb: 0.9 });
    this.tone(t, 0.3, { f: 120, f2: 35, gain: 0.7 * v, verb: 0.6 });
  }
  boom(v = 1) { if (!this.ok()) return; this.pop(v); const t = this.now; this.noise(t, 1.6, { type: 'lowpass', f: 900, f2: 80, gain: 0.6 * v, a: 0.003, verb: 1 }); }
  crack(v = 1) { if (!this.ok()) return; const t = this.now; this.noise(t, 0.07, { f: 3000, q: 0.7, gain: 0.5 * v, a: 0.0005, verb: 0.4 }); this.tone(t, 0.25, { f: 3600, gain: 0.04, verb: 0.5 }); }
  sparkle(n = 8) { if (!this.ok()) return; const t = this.now; for (let i = 0; i < n; i++) this.noise(t + Math.random() * 0.4, 0.008, { type: 'highpass', f: 4000, gain: 0.25, verb: 0.15 }); }
  squirt(v = 1) { if (!this.ok()) return; const t = this.now; this.noise(t, 0.25, { type: 'bandpass', f: 1300, f2: 500, q: 1.5, gain: 0.25 * v, verb: 0.2 }); this.tone(t, 0.12, { f: 260, f2: 120, gain: 0.08 * v, verb: 0.1 }); }
  drip() { if (!this.ok()) return; const t = this.now; this.tone(t, 0.06, { f: 900 + Math.random() * 900, f2: 1600 + Math.random() * 1000, gain: 0.025, verb: 0.3 }); }
  squeak() { if (!this.ok()) return; const t = this.now; this.tone(t, 0.35, { f: 1100, f2: 1600, type: 'square', gain: 0.05, verb: 0.2 }); this.tone(t, 0.35, { f: 1650, f2: 2350, gain: 0.04, verb: 0.2 }); }
  alarm() { if (!this.ok()) return; const t = this.now; for (let i = 0; i < 3; i++) this.tone(t + i * 0.16, 0.1, { f: 880, type: 'square', gain: 0.05, curve: 'lin', verb: 0.2 }); }
  saved() { if (!this.ok()) return; const t = this.now; this.tone(t, 0.08, { f: 1320, gain: 0.03, verb: 0.2 }); this.tone(t + 0.07, 0.12, { f: 1760, gain: 0.03, verb: 0.2 }); }
  load() { if (!this.ok()) return; const t = this.now; this.thud(0.5); this.noise(t, 0.2, { type: 'lowpass', f: 1200, gain: 0.08 }); }

  // ---------------------------------------------------------------- music: industrial lo-fi, A minor
  startMusic() {
    const C = this.ctx;
    this.bpm = 94; this.step = 0; this.nextT = C.currentTime + 0.1;
    const dl = C.createDelay(1); dl.delayTime.value = 60 / this.bpm * 0.75; const fb = C.createGain(); fb.gain.value = 0.35; const dlf = C.createBiquadFilter(); dlf.type = 'lowpass'; dlf.frequency.value = 2200;
    dl.connect(dlf).connect(fb).connect(dl); dlf.connect(this.musBus); this.delay = dl;
    this.mVerb = C.createGain(); this.mVerb.gain.value = 0.5; this.mVerb.connect(this.verbIn);
    // chords (A minor: Am F C G / Am F Dm E)
    this.prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62], [57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]];
    this.timer = setInterval(() => this.schedule(), 40);
  }
  schedule() {
    const C = this.ctx; if (C.state !== 'running') return;
    const spb = 60 / this.bpm / 4;
    while (this.nextT < C.currentTime + 0.15) { this.playStep(this.step, this.nextT); this.nextT += spb * (this.step % 2 ? 0.92 : 1.08); this.step++; }
  }
  mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  playStep(s, t) {
    const bar = Math.floor(s / 16), st = s % 16, chord = this.prog[bar % 8], D = this.musBus, part = Math.floor(bar / 8) % 4;
    const r = Math.random;
    // kick
    if (st === 0 || st === 10 || (st === 7 && part > 0 && r() < 0.5)) { this.tone(t, 0.42, { f: 120, f2: 38, gain: 0.55, dest: D, verb: 0 }); this.noise(t, 0.02, { type: 'lowpass', f: 2000, gain: 0.12, dest: D, verb: 0 }); }
    // snare / clap on 2 and 4
    if (st === 4 || st === 12) { this.noise(t, 0.22, { f: 1800, q: 0.7, gain: 0.26, dest: D, verb: 0 }); this.tone(t, 0.1, { f: 210, f2: 160, gain: 0.12, dest: D, verb: 0 }); const v = this.ctx.createGain(); void v; }
    // hats, a little swung
    if (st % 2 === 0 || (part >= 2 && r() < 0.4)) this.noise(t, st % 4 === 2 ? 0.08 : 0.03, { type: 'highpass', f: 7500, gain: st % 4 === 2 ? 0.07 : 0.045, dest: D, verb: 0 });
    // metallic clank (like a hammer on a pipe) — industrial flavour
    if ((st === 6 || st === 14) && part !== 0 && r() < 0.7) { for (const [f, k] of [[523, 1], [1347, 0.6], [2610, 0.3]]) this.tone(t, 0.5, { f: f * (st === 14 ? 0.75 : 1), gain: 0.03 * k, dest: D, verb: 0 }); }
    // bass: root on 1, octave pickups
    if (st === 0 || st === 3 || st === 8 || st === 11 || (st === 14 && r() < 0.5)) {
      const n = chord[0] - 24 + (st === 11 ? 12 : 0) + (st === 14 ? 7 : 0);
      this.bassNote(t, this.mtof(n), st === 0 ? 0.5 : 0.22);
    }
    // pad on every bar
    if (st === 0) for (const n of chord) this.padNote(t, this.mtof(n), 60 / this.bpm * 4);
    // arpeggio pluck from the second section onward
    if (part >= 1 && st % 2 === 0 && r() < 0.85) {
      const n = chord[(st / 2) % 3] + 12 + (st % 8 === 6 ? 12 : 0);
      this.pluck(t, this.mtof(n));
    }
  }
  bassNote(t, f, dur) {
    const C = this.ctx, o = C.createOscillator(), o2 = C.createOscillator(); o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = f; o2.frequency.value = f * 0.5;
    const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(160, t + dur); lp.Q.value = 4;
    const g = C.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const g2 = C.createGain(); g2.gain.value = 0.5;
    o.connect(lp); o2.connect(g2).connect(lp); lp.connect(g).connect(this.musBus);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  padNote(t, f, dur) {
    const C = this.ctx, g = C.createGain(), lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.03, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.05);
    for (const d of [-7, 6]) { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; o.connect(lp); o.start(t); o.stop(t + dur * 1.1); }
    lp.connect(g); g.connect(this.musBus); g.connect(this.mVerb);
  }
  pluck(t, f) {
    const C = this.ctx, o = C.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const g = C.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g); g.connect(this.musBus); g.connect(this.delay); o.start(t); o.stop(t + 0.4);
  }
}
