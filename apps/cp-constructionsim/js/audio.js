// Construction Simulator — every sound is synthesised live with Web Audio:
// wind at height (rumble, gust roar, cable whistle), the city far below (traffic bed, horns, sirens, a jackhammer),
// rain, steel footsteps, the carabiner, impact wrench, torque wrench, stick welder, sledge on drift pins, the tower
// crane, radio squelch, heartbeat — and a tense industrial soundtrack whose layers follow the pressure you're under.
export class Audio {
  constructor() {
    this.ctx = null; this.music = true; this.sfx = true; this.musicVol = 0.34; this.sfxVol = 0.95;
    this.amb = { wind: 0.3, gust: 0, height: 60, rain: 0, night: 0, city: 1, onSite: false };
    this.intensity = 0; this.mood = 'title'; this.loops = {};
  }

  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = C.createGain(); this.master.gain.value = 0.9;
    const comp = C.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.25;
    this.master.connect(comp).connect(C.destination);
    this.sfxBus = C.createGain(); this.sfxBus.gain.value = this.sfx ? this.sfxVol : 0; this.sfxBus.connect(this.master);
    this.musBus = C.createGain(); this.musBus.gain.value = this.music ? this.musicVol : 0; this.musBus.connect(this.master);
    this.ambBus = C.createGain(); this.ambBus.gain.value = this.sfx ? 1 : 0; this.ambBus.connect(this.master);
    // open-air slap-back (the city's walls) and a long hall for the music
    this.verb = C.createConvolver(); this.verb.buffer = this.impulse(1.8, 3.2);
    this.verbIn = C.createGain(); this.verbIn.gain.value = 0.22; this.verbIn.connect(this.verb).connect(this.sfxBus);
    this.mverb = C.createConvolver(); this.mverb.buffer = this.impulse(3.4, 2.2);
    this.mverbIn = C.createGain(); this.mverbIn.gain.value = 0.38; this.mverbIn.connect(this.mverb).connect(this.musBus);
    const nb = C.createBuffer(1, C.sampleRate * 3, C.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    const bb = C.createBuffer(1, C.sampleRate * 3, C.sampleRate), b = bb.getChannelData(0);
    let last = 0; for (let i = 0; i < b.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.brownBuf = bb;
    this.buildAmbience();
    this.startMusic();
  }
  impulse(sec, decay) {
    const C = this.ctx, n = Math.floor(C.sampleRate * sec), b = C.createBuffer(2, n, C.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) { const t = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay); } }
    return b;
  }
  get t() { return this.ctx.currentTime; }
  setMusic(v) { this.musicVol = v; this.music = v > 0; if (this.musBus) this.musBus.gain.setTargetAtTime(v, this.t, 0.2); }
  setSfx(v) { this.sfxVol = v; this.sfx = v > 0; if (this.sfxBus) { this.sfxBus.gain.setTargetAtTime(v, this.t, 0.1); this.ambBus.gain.setTargetAtTime(v > 0 ? v / 0.95 : 0, this.t, 0.1); } }

  // ------------------------------------------------------------ building blocks
  noise(buf = this.noiseBuf, loop = true) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = loop; s.loopStart = Math.random(); return s; }
  filt(type, f, q = 0.7) { const n = this.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }
  gain(v = 0) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  pan(p) { const n = this.ctx.createStereoPanner(); n.pan.value = Math.max(-1, Math.min(1, p)); return n; }
  out(node, { verb = 0.25, p = 0 } = {}) {
    const pn = this.pan(p); node.connect(pn); pn.connect(this.sfxBus);
    if (verb) { const v = this.gain(verb); pn.connect(v); v.connect(this.verbIn); }
    return pn;
  }
  env(g, t, a, peak, dec, end = 0.0001) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end, t + a + dec); }
  burst({ t = this.t, dur = 0.1, type = 'bandpass', f = 1000, q = 1, vol = 0.5, a = 0.002, verb = 0.2, p = 0, f2 = null, buf } = {}) {
    if (!this.ctx) return;
    const s = this.noise(buf || this.noiseBuf, false), fl = this.filt(type, f, q), g = this.gain();
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    s.connect(fl).connect(g); this.out(g, { verb, p });
    this.env(g, t, a, vol, dur); s.start(t, Math.random() * 1.5); s.stop(t + a + dur + 0.05);
  }
  tone({ t = this.t, f = 440, f2 = null, type = 'sine', dur = 0.2, vol = 0.3, a = 0.003, verb = 0.2, p = 0, lp = 0 } = {}) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(), g = this.gain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    let n = o; if (lp) { const fl = this.filt('lowpass', lp); o.connect(fl); n = fl; }
    n.connect(g); this.out(g, { verb, p }); this.env(g, t, a, vol, dur); o.start(t); o.stop(t + a + dur + 0.05);
  }
  // struck steel: a handful of inharmonic partials ringing out
  ring({ t = this.t, f = 600, vol = 0.25, dur = 0.8, verb = 0.35, p = 0, ratios = [1, 2.76, 5.4, 8.93], damp = 1.6 } = {}) {
    if (!this.ctx) return;
    ratios.forEach((r, i) => this.tone({ t, f: f * r * (1 + (Math.random() - 0.5) * 0.01), dur: dur / (1 + i * damp * 0.5), vol: vol / (1 + i * 0.9), a: 0.001, verb, p }));
  }

  // ------------------------------------------------------------ ambience
  buildAmbience() {
    const C = this.ctx, L = this.loops;
    const mk = (buf, filters, vol, p = 0) => {
      const s = this.noise(buf); let n = s; for (const f of filters) { n.connect(f); n = f; }
      const g = this.gain(0), pn = this.pan(p); n.connect(g).connect(pn).connect(this.ambBus); s.start(); return { s, g, f: filters, pn, vol };
    };
    L.windLow = mk(this.brownBuf, [this.filt('lowpass', 220, 0.5)], 0);
    L.windMid = mk(this.noiseBuf, [this.filt('bandpass', 700, 0.5), this.filt('lowpass', 2200)], 0, -0.3);
    L.windMid2 = mk(this.noiseBuf, [this.filt('bandpass', 520, 0.6), this.filt('lowpass', 1800)], 0, 0.35);
    L.whistle = mk(this.noiseBuf, [this.filt('bandpass', 1650, 30), this.filt('bandpass', 1650, 12)], 0, 0.15);
    L.whistle2 = mk(this.noiseBuf, [this.filt('bandpass', 2380, 28), this.filt('bandpass', 2380, 10)], 0, -0.4);
    L.city = mk(this.brownBuf, [this.filt('lowpass', 420, 0.6), this.filt('highshelf', 1200)], 0);
    L.cityHiss = mk(this.noiseBuf, [this.filt('bandpass', 1400, 0.4), this.filt('lowpass', 2500)], 0);
    L.rain = mk(this.noiseBuf, [this.filt('highpass', 1200, 0.5), this.filt('lowpass', 7500)], 0);
    L.rainLow = mk(this.brownBuf, [this.filt('lowpass', 600)], 0);
    // heartbeat timer and random-event timer are driven from update()
    this.nextEvent = 3; this.nextBeat = 0; this.nextDrop = 0; this.windPhase = 0;
  }
  // called every frame with the world state
  update(dt, s) {
    if (!this.ctx) return;
    Object.assign(this.amb, s);
    const A = this.amb, L = this.loops, t = this.t, tc = 0.12;
    const hk = Math.min(1, (A.height - 10) / 260);              // higher = windier and the city fades
    const w = Math.min(1.4, A.wind * (0.55 + 0.6 * hk) + A.gust * 0.9);
    this.windPhase += dt * (0.3 + w);
    const wob = 0.5 + 0.5 * Math.sin(this.windPhase * 1.3) * Math.sin(this.windPhase * 0.37);
    L.windLow.g.gain.setTargetAtTime(0.22 + w * 0.65, t, tc);
    L.windMid.g.gain.setTargetAtTime(0.02 + w * w * 0.22 * (0.6 + 0.4 * wob), t, tc);
    L.windMid.f[0].frequency.setTargetAtTime(380 + w * 900 + wob * 250, t, 0.3);
    L.windMid2.g.gain.setTargetAtTime(0.02 + w * w * 0.18 * (1 - 0.4 * wob), t, tc);
    L.windMid2.f[0].frequency.setTargetAtTime(300 + w * 700 + (1 - wob) * 200, t, 0.3);
    const wh = Math.max(0, w - 0.45) * (A.onSite ? 1 : 0.4);
    L.whistle.g.gain.setTargetAtTime(wh * 0.5 * wob, t, 0.2);
    L.whistle.f[0].frequency.setTargetAtTime(1400 + w * 500 + wob * 160, t, 0.25); L.whistle.f[1].frequency.setTargetAtTime(1400 + w * 500 + wob * 160, t, 0.25);
    L.whistle2.g.gain.setTargetAtTime(wh * 0.3 * (1 - wob), t, 0.2);
    const city = A.city * (1 - hk * 0.7) * (A.night ? 0.6 : 1);
    L.city.g.gain.setTargetAtTime(0.32 * city, t, 0.4);
    L.cityHiss.g.gain.setTargetAtTime(0.03 * city, t, 0.4);
    L.rain.g.gain.setTargetAtTime(A.rain * 0.16, t, 0.5);
    L.rainLow.g.gain.setTargetAtTime(A.rain * 0.25, t, 0.5);
    if (A.rain > 0 && Math.random() < dt * 30 * A.rain) this.burst({ dur: 0.012, f: 3000 + Math.random() * 4000, q: 2, vol: 0.02 + Math.random() * 0.05, verb: 0, p: Math.random() * 2 - 1 });
    // distant city life
    this.nextEvent -= dt;
    if (this.nextEvent <= 0) { this.nextEvent = 3 + Math.random() * 7; this.cityEvent(city); }
    // heartbeat when your balance is going
    const fear = s.fear || 0;
    if (fear > 0.35) {
      this.nextBeat -= dt;
      if (this.nextBeat <= 0) { const bpm = 80 + fear * 90; this.nextBeat = 60 / bpm; this.heartbeat(Math.min(1, (fear - 0.3) * 1.6)); }
    }
    // music intensity follows the pressure
    this.intensity += ((s.intensity ?? 0) - this.intensity) * Math.min(1, dt * 1.5);
  }
  cityEvent(city) {
    const t = this.t, r = Math.random(), far = 0.4 + Math.random() * 0.6, p = Math.random() * 1.6 - 0.8;
    const vol = city * (1 - far * 0.6);
    if (vol < 0.05) return;
    if (r < 0.38) {           // car horn (two detuned squares, heavily low-passed by distance)
      const f = 360 + Math.random() * 120, dur = 0.12 + Math.random() * 0.4, n = Math.random() < 0.4 ? 2 : 1;
      for (let i = 0; i < n; i++) { this.tone({ t: t + i * (dur + 0.12), f, type: 'square', dur, vol: 0.035 * vol, lp: 900, verb: 0.8, p }); this.tone({ t: t + i * (dur + 0.12), f: f * 1.26, type: 'square', dur, vol: 0.025 * vol, lp: 900, verb: 0.8, p }); }
    } else if (r < 0.5) {     // siren sweeping somewhere
      const o = this.ctx.createOscillator(), g = this.gain(), lp = this.filt('lowpass', 1400); o.type = 'triangle';
      const len = 4 + Math.random() * 3;
      for (let k = 0; k < len; k += 0.9) { o.frequency.setValueAtTime(650, t + k); o.frequency.linearRampToValueAtTime(1350, t + k + 0.45); o.frequency.linearRampToValueAtTime(650, t + k + 0.9); }
      o.connect(lp).connect(g); this.out(g, { verb: 1, p });
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.025 * vol, t + len * 0.5); g.gain.linearRampToValueAtTime(0.0001, t + len);
      o.start(t); o.stop(t + len + 0.1);
    } else if (r < 0.62) {    // jackhammer on a street below
      const n = 18 + Math.floor(Math.random() * 30);
      for (let i = 0; i < n; i++) this.burst({ t: t + i * 0.055, dur: 0.03, type: 'bandpass', f: 500, q: 1.5, vol: 0.06 * vol, verb: 0.7, p });
    } else if (r < 0.72) {    // a truck downshifting / bus brakes hiss
      if (Math.random() < 0.5) this.burst({ dur: 0.9, type: 'highpass', f: 3000, vol: 0.03 * vol, a: 0.02, verb: 0.8, p });
      else { const o = this.ctx.createOscillator(), g = this.gain(), lp = this.filt('lowpass', 300); o.type = 'sawtooth'; o.frequency.setValueAtTime(45, t); o.frequency.linearRampToValueAtTime(70, t + 1.4); o.frequency.linearRampToValueAtTime(40, t + 1.6); o.frequency.linearRampToValueAtTime(62, t + 3); o.connect(lp).connect(g); this.out(g, { verb: 0.6, p }); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 * vol, t + 0.4); g.gain.linearRampToValueAtTime(0.0001, t + 3.2); o.start(t); o.stop(t + 3.3); }
    } else if (r < 0.84 && !this.amb.night && !this.amb.rain) { // pigeons / gulls up here
      const k = 2 + Math.floor(Math.random() * 3), f0 = 1700 + Math.random() * 700;
      for (let i = 0; i < k; i++) this.tone({ t: t + i * 0.16, f: f0, f2: f0 * 0.7, type: 'sine', dur: 0.12, vol: 0.02, verb: 0.5, p });
    } else if (r < 0.92 && this.amb.onSite) { // site noise: someone hammering on a lower floor
      const n = 3 + Math.floor(Math.random() * 4), f = 900 + Math.random() * 500;
      for (let i = 0; i < n; i++) this.ring({ t: t + i * 0.42, f, vol: 0.03, dur: 0.4, verb: 0.8, p });
    } else if (this.amb.onSite) { // the hoist rattling up the side of the building
      const o = this.ctx.createOscillator(), g = this.gain(), lp = this.filt('bandpass', 180, 2); o.type = 'sawtooth'; o.frequency.value = 52;
      o.connect(lp).connect(g); this.out(g, { verb: 0.5, p }); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + 1); g.gain.linearRampToValueAtTime(0.0001, t + 5); o.start(t); o.stop(t + 5.1);
    }
  }
  heartbeat(v) { const t = this.t; this.tone({ t, f: 62, f2: 40, dur: 0.12, vol: 0.4 * v, verb: 0 }); this.tone({ t: t + 0.17, f: 55, f2: 36, dur: 0.14, vol: 0.28 * v, verb: 0 }); }
  gustWarn(v) { this.burst({ dur: 1.4, type: 'bandpass', f: 300, f2: 1300, q: 0.8, vol: 0.12 * v, a: 0.8, verb: 0.1 }); }

  // ------------------------------------------------------------ you
  step(surface, hard = 1) {
    const t = this.t, p = (Math.random() - 0.5) * 0.3;
    if (surface === 'beam') {     // boot on a solid steel flange: dull thump + short ring
      this.burst({ t, dur: 0.05, type: 'lowpass', f: 900, vol: 0.32 * hard, verb: 0.15, p });
      this.ring({ t, f: 340 + Math.random() * 60, vol: 0.05 * hard, dur: 0.35, verb: 0.3, p, ratios: [1, 2.3, 3.9] });
      this.burst({ t: t + 0.01, dur: 0.03, type: 'highpass', f: 3500, vol: 0.06, verb: 0, p });  // grit
    } else if (surface === 'deck') { // hollow corrugated deck: boom + rattle
      this.burst({ t, dur: 0.09, type: 'lowpass', f: 380, vol: 0.4 * hard, verb: 0.2, p });
      this.burst({ t: t + 0.008, dur: 0.07, type: 'bandpass', f: 1600, q: 3, vol: 0.06 * hard, verb: 0.1, p });
      this.tone({ t, f: 120, f2: 80, dur: 0.12, vol: 0.12 * hard, verb: 0.1 });
    } else {
      this.burst({ t, dur: 0.06, type: 'lowpass', f: 700, vol: 0.3 * hard, verb: 0.1, p });
    }
  }
  scuff() { this.burst({ dur: 0.18, type: 'bandpass', f: 2600, f2: 1400, q: 1.5, vol: 0.12, a: 0.01 }); }
  clip() { const t = this.t; this.ring({ t, f: 2400, vol: 0.06, dur: 0.12, verb: 0.1, ratios: [1, 1.7, 2.9] }); this.burst({ t, dur: 0.008, type: 'highpass', f: 4000, vol: 0.4, verb: 0 }); this.burst({ t: t + 0.07, dur: 0.008, type: 'highpass', f: 3200, vol: 0.5, verb: 0 }); this.ring({ t: t + 0.07, f: 1900, vol: 0.05, dur: 0.2, verb: 0.1, ratios: [1, 2.2] }); }
  unclip() { const t = this.t; this.burst({ t, dur: 0.01, type: 'highpass', f: 3000, vol: 0.4, verb: 0 }); this.ring({ t, f: 2100, vol: 0.04, dur: 0.15, verb: 0.1, ratios: [1, 1.8] }); }
  lanyardTaut() { this.burst({ dur: 0.12, type: 'bandpass', f: 500, q: 3, vol: 0.2, verb: 0.05 }); this.tone({ f: 180, f2: 140, dur: 0.1, vol: 0.06, type: 'triangle' }); }
  slip() { this.scuff(); this.burst({ dur: 0.25, type: 'bandpass', f: 1800, f2: 900, q: 2, vol: 0.18, a: 0.01, verb: 0.1 }); this.tone({ f: 200, f2: 120, dur: 0.15, vol: 0.12, type: 'triangle' }); }
  grab() { const t = this.t; this.burst({ t, dur: 0.06, type: 'lowpass', f: 600, vol: 0.5, verb: 0.1 }); this.ring({ t, f: 300, vol: 0.12, dur: 0.5, verb: 0.3 }); }
  climb() { this.burst({ dur: 0.07, type: 'bandpass', f: 1200, q: 1.5, vol: 0.18, verb: 0.05 }); }
  fall() {
    const t = this.t, s = this.noise(), f = this.filt('bandpass', 400, 0.7), g = this.gain();
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2600, t + 3);
    s.connect(f).connect(g); this.out(g, { verb: 0 });
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 2.6); g.gain.linearRampToValueAtTime(0.0001, t + 3.2);
    s.start(t); s.stop(t + 3.3);
  }
  harnessCatch() { const t = this.t; this.burst({ t, dur: 0.18, type: 'lowpass', f: 300, vol: 0.9, verb: 0.2 }); this.burst({ t, dur: 0.3, type: 'bandpass', f: 700, q: 4, vol: 0.3, verb: 0.1 }); this.ring({ t: t + 0.02, f: 1300, vol: 0.12, dur: 0.6, ratios: [1, 1.6, 2.4] }); this.tone({ t, f: 90, f2: 50, dur: 0.3, vol: 0.4 }); }

  // ------------------------------------------------------------ tools
  // impact wrench: brushless motor whine + hammer mechanism rattling ~ 30 blows a second
  wrench(dur = 0.6, load = 1) {
    if (!this.ctx) return; const t = this.t;
    const o = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), g = this.gain(), lp = this.filt('bandpass', 1800, 1.2);
    o.type = 'sawtooth'; o2.type = 'square'; o.frequency.setValueAtTime(260, t); o.frequency.linearRampToValueAtTime(340, t + 0.15); o.frequency.linearRampToValueAtTime(300 - 60 * load, t + dur);
    o2.frequency.value = 610; o.connect(lp); o2.connect(lp); lp.connect(g); this.out(g, { verb: 0.15 });
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.04); g.gain.setValueAtTime(0.07, t + dur - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    o.start(t); o2.start(t); o.stop(t + dur + 0.1); o2.stop(t + dur + 0.1);
    const rate = 24 + 10 * load;
    for (let k = 0.12; k < dur; k += 1 / rate) { this.burst({ t: t + k, dur: 0.018, type: 'bandpass', f: 2600, q: 1.2, vol: 0.13 * load, verb: 0.1 }); if (Math.random() < 0.4) this.ring({ t: t + k, f: 900 + Math.random() * 200, vol: 0.02, dur: 0.06, verb: 0, ratios: [1, 2.7] }); }
  }
  wrenchFail() { const t = this.t; this.wrench(0.35, 0.3); this.burst({ t: t + 0.1, dur: 0.45, type: 'bandpass', f: 3800, f2: 2200, q: 6, vol: 0.2, verb: 0.1 }); this.tone({ t: t + 0.12, f: 1900, f2: 1400, dur: 0.4, type: 'sawtooth', vol: 0.04, lp: 3000 }); }
  ratchet(i = 0) { this.burst({ dur: 0.012, type: 'highpass', f: 2500, vol: 0.25 + 0.05 * (i % 2), verb: 0 }); this.ring({ f: 2800, vol: 0.02, dur: 0.05, verb: 0, ratios: [1] }); }
  torqueClick() { const t = this.t; this.burst({ t, dur: 0.01, type: 'highpass', f: 1800, vol: 0.8, verb: 0.1 }); this.ring({ t, f: 1500, vol: 0.12, dur: 0.25, verb: 0.2, ratios: [1, 2.4] }); }
  snap() { const t = this.t; this.burst({ t, dur: 0.04, type: 'highpass', f: 1000, vol: 0.9, verb: 0.2 }); this.ring({ t, f: 2600, vol: 0.12, dur: 0.6, ratios: [1, 1.5, 2.3] }); this.tone({ t: t + 0.3, f: 1300, f2: 800, dur: 0.08, vol: 0.04 }); this.ring({ t: t + 0.9, f: 1700, vol: 0.02, dur: 0.3, verb: 0.9 }); }
  // stick welder: DC hum + bacon-fry crackle; level is 0..1 (how well you hold the arc)
  weldOn() {
    if (!this.ctx || this.loops.weld) return; const t = this.t;
    const s = this.noise(), hp = this.filt('highpass', 1800, 0.7), g = this.gain(0), crack = this.gain(0);
    s.connect(hp).connect(crack).connect(g);
    const hum = this.ctx.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 120; const hl = this.filt('lowpass', 500); const hg = this.gain(0.05); hum.connect(hl).connect(hg).connect(g);
    this.out(g, { verb: 0.1 }); g.gain.setTargetAtTime(0.55, t, 0.03); s.start(t); hum.start(t);
    this.loops.weld = { s, g, crack, hum, hp, lvl: 1 };
  }
  weldSet(level) {
    const w = this.loops.weld; if (!w) return; w.lvl = level;
    // crackle: random amplitude spikes (scheduled jitter on the crackle gain)
    const t = this.t;
    for (let i = 0; i < 4; i++) w.crack.gain.setValueAtTime((0.1 + Math.random() * 0.5) * (0.4 + 0.6 * level), t + i * 0.012);
    w.hp.frequency.setTargetAtTime(level > 0.5 ? 1800 : 900, t, 0.05);
    if (level < 0.4 && Math.random() < 0.3) this.burst({ dur: 0.03, type: 'highpass', f: 2000, vol: 0.25, verb: 0 });
  }
  weldOff() { const w = this.loops.weld; if (!w) return; const t = this.t; w.g.gain.setTargetAtTime(0, t, 0.02); w.s.stop(t + 0.2); w.hum.stop(t + 0.2); this.loops.weld = null; }
  grind(dur = 0.8) { const t = this.t; const s = this.noise(), f = this.filt('bandpass', 3200, 3), g = this.gain(); s.connect(f).connect(g); this.out(g, { verb: 0.1 }); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.1); g.gain.setValueAtTime(0.25, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.2); s.start(t); s.stop(t + dur + 0.3); this.tone({ t, f: 180, f2: 210, dur, type: 'sawtooth', vol: 0.04, lp: 800 }); }
  // sledgehammer on a drift pin / steel
  hammer(power = 1, good = true) {
    const t = this.t;
    this.burst({ t, dur: 0.05, type: 'lowpass', f: 2000, vol: 0.6 * power, verb: 0.3 });
    this.ring({ t, f: good ? 520 : 760, vol: 0.18 * power, dur: good ? 1.3 : 0.5, verb: 0.45, ratios: [1, 2.41, 3.87, 5.3] });
    if (!good) this.ring({ t: t + 0.02, f: 2100, vol: 0.08, dur: 0.3, ratios: [1, 1.3] });
  }
  clang(big = 1, p = 0) {
    const t = this.t;
    this.burst({ t, dur: 0.12, type: 'lowpass', f: 800, vol: 0.9 * big, verb: 0.4, p });
    this.ring({ t, f: 140 + Math.random() * 30, vol: 0.3 * big, dur: 2.2, verb: 0.6, p, ratios: [1, 2.13, 3.31, 4.9, 6.7], damp: 0.8 });
    this.tone({ t, f: 70, f2: 45, dur: 0.4, vol: 0.5 * big });
  }
  creak(p = 0) { const t = this.t; const o = this.ctx.createOscillator(), g = this.gain(), bp = this.filt('bandpass', 900, 8); o.type = 'sawtooth'; o.frequency.setValueAtTime(70 + Math.random() * 40, t); o.frequency.linearRampToValueAtTime(110 + Math.random() * 50, t + 0.5); o.connect(bp).connect(g); this.out(g, { verb: 0.4, p }); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + 0.15); g.gain.linearRampToValueAtTime(0.0001, t + 0.6); o.start(t); o.stop(t + 0.7); }
  // tower crane slewing/hoisting: electric motor whine + gearbox
  craneOn() {
    if (!this.ctx || this.loops.crane) return; const t = this.t;
    const o = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), g = this.gain(0), f = this.filt('lowpass', 900);
    o.type = 'sawtooth'; o.frequency.value = 95; o2.type = 'sine'; o2.frequency.value = 760;
    const g2 = this.gain(0.15); o2.connect(g2).connect(f); o.connect(f); f.connect(g); this.out(g, { verb: 0.5, p: 0.3 });
    g.gain.setTargetAtTime(0.06, t, 0.4); o.start(t); o2.start(t);
    this.loops.crane = { o, o2, g };
  }
  craneOff() { const c = this.loops.crane; if (!c) return; const t = this.t; c.g.gain.setTargetAtTime(0, t, 0.3); c.o.stop(t + 1.5); c.o2.stop(t + 1.5); this.loops.crane = null; this.burst({ dur: 0.3, type: 'lowpass', f: 300, vol: 0.15, verb: 0.5, p: 0.3 }); }
  // two-way radio: key-up chirp, squelch tail
  radio(on = true) {
    const t = this.t;
    if (on) { this.burst({ t, dur: 0.08, type: 'bandpass', f: 2200, q: 1, vol: 0.18, verb: 0 }); this.tone({ t: t + 0.05, f: 1350, dur: 0.06, vol: 0.05, type: 'square', lp: 3000, verb: 0 }); }
    else { this.burst({ t, dur: 0.22, type: 'bandpass', f: 2500, q: 0.8, vol: 0.2, verb: 0 }); }
  }
  // radio-ish voice texture under the foreman's subtitles when speech isn't available
  mumble(sec) {
    const t = this.t; const n = Math.floor(sec * 7);
    for (let i = 0; i < n; i++) { const f = 140 + Math.random() * 60; this.tone({ t: t + i / 7, f, f2: f * (0.9 + Math.random() * 0.2), type: 'sawtooth', dur: 0.1, vol: 0.03, lp: 1400, verb: 0 }); this.burst({ t: t + i / 7, dur: 0.08, type: 'bandpass', f: 900 + Math.random() * 900, q: 3, vol: 0.05, verb: 0 }); }
  }
  airHorn() { const t = this.t; for (const f of [233, 294, 349]) this.tone({ t, f, type: 'sawtooth', dur: 1.4, vol: 0.06, lp: 2400, a: 0.03, verb: 0.8 }); }
  // ------------------------------------------------------------ UI
  tick(hi = false) { this.tone({ f: hi ? 1760 : 1320, dur: 0.03, vol: 0.06, type: 'square', lp: 4000, verb: 0 }); }
  ok() { const t = this.t; this.tone({ t, f: 880, dur: 0.12, vol: 0.12, type: 'triangle', verb: 0.1 }); this.tone({ t: t + 0.08, f: 1318, dur: 0.2, vol: 0.12, type: 'triangle', verb: 0.2 }); }
  bad() { const t = this.t; this.tone({ t, f: 180, dur: 0.28, vol: 0.14, type: 'square', lp: 1200, verb: 0.1 }); this.tone({ t, f: 190, dur: 0.28, vol: 0.1, type: 'square', lp: 1200, verb: 0.1 }); }
  strike() { const t = this.t; this.tone({ t, f: 220, dur: 0.18, vol: 0.18, type: 'sawtooth', lp: 1500 }); this.tone({ t: t + 0.22, f: 165, dur: 0.5, vol: 0.18, type: 'sawtooth', lp: 1500 }); }
  click() { this.tone({ f: 2000, dur: 0.02, vol: 0.05, type: 'square', lp: 5000, verb: 0 }); }
  taskDone() { const t = this.t; [523, 659, 784, 1046].forEach((f, i) => this.tone({ t: t + i * 0.07, f, dur: 0.35, vol: 0.09, type: 'triangle', verb: 0.3 })); }

  // ------------------------------------------------------------ music
  // D minor, 88 bpm. Layers: pad (always), bass + kick (on shift), metal percussion, tension strings (high pressure).
  startMusic() {
    const C = this.ctx;
    this.lay = {}; for (const k of ['pad', 'bass', 'perc', 'metal', 'tense', 'arp']) { this.lay[k] = this.gain(0); this.lay[k].connect(this.musBus); this.lay[k].connect(this.mverbIn); }
    this.bpm = 88; this.step16 = 0; this.nextT = C.currentTime + 0.2;
    this.prog = [[50, 53, 57, 62], [46, 50, 53, 58], [41, 45, 48, 53], [48, 52, 55, 60], [50, 53, 57, 62], [43, 46, 50, 55], [46, 50, 53, 58], [45, 49, 52, 57]]; // Dm Bb F C Dm Gm Bb A
    this.timer = setInterval(() => this.schedule(), 25);
  }
  setMood(m) { this.mood = m; }
  layerTargets() {
    const I = this.intensity, m = this.mood;
    if (m === 'title') return { pad: 0.5, bass: 0.0, perc: 0, metal: 0.25, tense: 0, arp: 0.45 };
    if (m === 'end') return { pad: 0.6, bass: 0.35, perc: 0.3, metal: 0.2, tense: 0, arp: 0.5 };
    if (m === 'fall') return { pad: 0.2, bass: 0, perc: 0, metal: 0, tense: 0.6, arp: 0 };
    if (m === 'quiet') return { pad: 0.35, bass: 0, perc: 0, metal: 0, tense: 0, arp: 0 };
    return { pad: 0.45, bass: 0.35 + 0.25 * I, perc: 0.15 + 0.6 * I, metal: 0.2 + 0.4 * I, tense: Math.max(0, I - 0.45) * 1.4, arp: 0.25 * (1 - I) };
  }
  mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  schedule() {
    const C = this.ctx; if (!C || C.state !== 'running') return;
    const T = this.layerTargets(); for (const k in T) this.lay[k].gain.setTargetAtTime(T[k], C.currentTime, 0.8);
    const sp = 60 / this.bpm / 4;
    while (this.nextT < C.currentTime + 0.12) { this.playStep(this.step16, this.nextT, sp); this.nextT += sp; this.step16++; }
  }
  playStep(s, t, sp) {
    const bar = Math.floor(s / 16), st = s % 16, ch = this.prog[bar % 8];
    const L = this.lay;
    if (st === 0) { // pad chord for the bar: detuned saws through a slowly breathing low-pass
      const dur = sp * 16;
      for (const n of ch) for (const d of [-7, 6]) {
        const o = this.ctx.createOscillator(), g = this.gain(), f = this.filt('lowpass', 700, 0.9); o.type = 'sawtooth'; o.frequency.value = this.mtof(n); o.detune.value = d;
        f.frequency.setValueAtTime(400, t); f.frequency.linearRampToValueAtTime(1100, t + dur * 0.5); f.frequency.linearRampToValueAtTime(500, t + dur);
        o.connect(f).connect(g).connect(L.pad); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.022, t + 0.6); g.gain.setValueAtTime(0.022, t + dur - 0.3); g.gain.linearRampToValueAtTime(0, t + dur + 0.2);
        o.start(t); o.stop(t + dur + 0.3);
      }
      // low drone
      const o = this.ctx.createOscillator(), g = this.gain(); o.type = 'sine'; o.frequency.value = this.mtof(ch[0] - 12);
      o.connect(g).connect(L.pad); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.08, t + 0.3); g.gain.linearRampToValueAtTime(0, t + sp * 16 + 0.2); o.start(t); o.stop(t + sp * 16 + 0.3);
    }
    // bass: driving eighths with a push on the last 16th
    if (st % 2 === 0 || st === 15) {
      const n = ch[0] - 12 + (st === 6 || st === 14 ? 12 : 0) + (st === 15 ? 7 : 0);
      const o = this.ctx.createOscillator(), g = this.gain(), f = this.filt('lowpass', 300, 4); o.type = 'sawtooth'; o.frequency.value = this.mtof(n);
      f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(160, t + sp * 1.6);
      o.connect(f).connect(g).connect(L.bass); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + sp * 1.8); o.start(t); o.stop(t + sp * 2);
    }
    // kick + snare + hats
    if (st === 0 || st === 8 || st === 10) { const o = this.ctx.createOscillator(), g = this.gain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); o.connect(g).connect(L.perc); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.6, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); o.start(t); o.stop(t + 0.4); }
    if (st === 4 || st === 12) { const s = this.noise(this.noiseBuf, false), f = this.filt('bandpass', 1800, 0.8), g = this.gain(); s.connect(f).connect(g).connect(L.perc); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); s.start(t, Math.random()); s.stop(t + 0.25); const o = this.ctx.createOscillator(), g2 = this.gain(); o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08); o.connect(g2).connect(L.perc); g2.gain.setValueAtTime(0.0001, t); g2.gain.exponentialRampToValueAtTime(0.2, t + 0.003); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.12); o.start(t); o.stop(t + 0.15); }
    if (st % 2 === 1 || (this.intensity > 0.6)) { const s = this.noise(this.noiseBuf, false), f = this.filt('highpass', 7000), g = this.gain(); s.connect(f).connect(g).connect(L.perc); const v = st % 4 === 2 ? 0.07 : 0.035; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); s.start(t, Math.random()); s.stop(t + 0.07); }
    // metal: struck-girder hits on an off-beat pattern (FM-ish inharmonic partials)
    const metalHits = [3, 7, 11, 14];
    if (metalHits.includes(st) && (bar % 2 === 1 || st !== 14)) {
      const f0 = this.mtof(ch[(st >> 2) % 4] + 12);
      for (const r of [1, 2.76, 4.1]) { const o = this.ctx.createOscillator(), g = this.gain(); o.frequency.value = f0 * r; o.connect(g).connect(L.metal); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05 / r, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5 / r + 0.1); o.start(t); o.stop(t + 0.7); }
    }
    // arpeggio (title / calm moments): plucked, guitar-like
    if (st % 2 === 0) {
      const seq = [0, 1, 2, 3, 2, 1, 3, 2]; const n = ch[seq[(st / 2) % 8]] + 12;
      const o = this.ctx.createOscillator(), g = this.gain(), f = this.filt('lowpass', 2400, 1); o.type = 'triangle'; o.frequency.value = this.mtof(n);
      f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(600, t + 0.4);
      o.connect(f).connect(g).connect(L.arp); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9); o.start(t); o.stop(t + 1);
    }
    // tension: tremolo strings high up
    if (st % 4 === 0) {
      for (const n of [ch[2] + 12, ch[3] + 12]) {
        const o = this.ctx.createOscillator(), g = this.gain(), f = this.filt('lowpass', 2500); o.type = 'sawtooth'; o.frequency.value = this.mtof(n);
        o.connect(f).connect(g).connect(L.tense);
        for (let k = 0; k < 4; k++) { g.gain.setValueAtTime(0.0001, t + k * sp); g.gain.linearRampToValueAtTime(0.025, t + k * sp + 0.01); g.gain.linearRampToValueAtTime(0.004, t + k * sp + sp * 0.9); }
        g.gain.linearRampToValueAtTime(0, t + 4 * sp); o.start(t); o.stop(t + 4 * sp + 0.05);
      }
    }
  }
}

// every sound call is a no-op until the first click/key starts the audio context
for (const k of Object.getOwnPropertyNames(Audio.prototype)) {
  if (['constructor', 'start', 'setMusic', 'setSfx', 'setMood', 't'].includes(k)) continue;
  const d = Object.getOwnPropertyDescriptor(Audio.prototype, k);
  if (typeof d.value !== 'function') continue;
  const f = d.value;
  Audio.prototype[k] = function (...a) { if (!this.ctx) return; return f.apply(this, a); };
}
