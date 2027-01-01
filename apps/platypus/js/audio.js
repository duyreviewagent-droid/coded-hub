// Sound: real CC0 water/crunch recordings + everything else synthesised live (underwater hiss and rumble,
// Minnaert-pitch bubbles, swim strokes, the King's court, the shark), and generative music.
// Underwater, everything passes through a low-pass "ears full of water" filter; at the surface it opens up.

const FILES = ['bubble_0', 'splash_0', 'splash_1', 'splash_2', 'splash_3', 'splash_4', 'splash_5', 'slurp_0', 'slurp_1', 'slurp_2', 'slurp_3',
  'crunch_0', 'crunch_1', 'crunch_2', 'crunch_3', 'crunch_4', 'crunch_5', 'crunch_6', 'loop_water', 'amb_birds', 'amb_water'];
const rr = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

export class Audio {
  constructor() {
    this.ready = false; this.buf = {}; this.vol = { master: 0.85, music: 0.55, sfx: 0.9 };
    this.mood = 'creek'; this.under = 1; this.started = false;
  }
  async init() {
    if (this.ctx || this.failed) return;
    const C = window.AudioContext || window.webkitAudioContext;
    let ctx; try { ctx = this.ctx = new C(); } catch (e) { this.failed = true; return; }
    this.master = ctx.createGain(); this.master.gain.value = this.vol.master;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.25;
    this.master.connect(comp).connect(ctx.destination);
    // underwater filter for world sounds
    this.wet = ctx.createBiquadFilter(); this.wet.type = 'lowpass'; this.wet.frequency.value = 1100; this.wet.Q.value = 0.5;
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.vol.sfx; this.sfx.connect(this.wet).connect(this.master);
    this.dry = ctx.createGain(); this.dry.gain.value = this.vol.sfx; this.dry.connect(this.master);     // UI + cutscene, unfiltered
    this.verb = ctx.createConvolver(); this.verb.buffer = this.makeIR(3.2); this.verbIn = ctx.createGain(); this.verbIn.gain.value = 0.35; this.verbIn.connect(this.verb).connect(this.sfx);
    this.music = ctx.createGain(); this.music.gain.value = this.vol.music;
    this.musicVerb = ctx.createConvolver(); this.musicVerb.buffer = this.makeIR(4.5);
    const mv = ctx.createGain(); mv.gain.value = 0.55; this.music.connect(this.master); this.music.connect(mv); mv.connect(this.musicVerb).connect(this.master);
    this.noise = this.makeNoise();
    await Promise.all(FILES.map(async f => {
      try { const r = await fetch('sounds/' + f + '.mp3'); const ab = await r.arrayBuffer(); this.buf[f] = await ctx.decodeAudioData(ab); } catch (e) { /* synth fallback */ }
    }));
    this.ready = true; this.addLoops();
  }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); }
  setVol(k, v) { this.vol[k] = v; if (!this.ctx) return; const t = this.ctx.currentTime; if (k === 'master') this.master.gain.setTargetAtTime(v, t, 0.05); if (k === 'music') this.music.gain.setTargetAtTime(v, t, 0.05); if (k === 'sfx') { this.sfx.gain.setTargetAtTime(v, t, 0.05); this.dry.gain.setTargetAtTime(v, t, 0.05); } }

  makeNoise() {
    const ctx = this.ctx, n = ctx.sampleRate * 3, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5 * 0.6 + w * 0.4 * 0.15; }
    return b;
  }
  makeIR(secs) {
    const ctx = this.ctx, n = ctx.sampleRate * secs | 0, b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) { const t = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < 400 ? i / 400 : 1); } }
    return b;
  }
  env(t, a, peak, d, hold = 0) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a); g.gain.setValueAtTime(Math.max(peak, 0.0002), t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + d); return g; }
  play(name, o = {}) {
    if (!this.ctx || !this.buf[name]) return null;
    const s = this.ctx.createBufferSource(); s.buffer = this.buf[name]; s.playbackRate.value = o.rate ?? 1; s.loop = !!o.loop;
    const g = this.ctx.createGain(); g.gain.value = o.vol ?? 1;
    let node = g;
    if (o.lp) { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; g.connect(f); node = f; }
    s.connect(g);
    if (o.pan) { const p = this.ctx.createStereoPanner(); p.pan.value = o.pan; node.connect(p); node = p; }
    node.connect(o.out || this.sfx);
    if (o.verb) node.connect(this.verbIn);
    s.start(this.ctx.currentTime + (o.delay || 0));
    return { src: s, gain: g };
  }
  noiseBurst(t, o) {
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f0, t); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur); f.Q.value = o.q ?? 1;
    const g = this.env(t, o.a ?? 0.01, o.g ?? 0.3, o.dur, o.hold ?? 0);
    s.connect(f).connect(g); if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; g.connect(p).connect(o.out || this.sfx); } else g.connect(o.out || this.sfx);
    s.start(t, Math.random() * 2); s.stop(t + (o.a ?? 0.01) + (o.hold ?? 0) + o.dur + 0.05);
  }
  tone(t, o) {
    const ctx = this.ctx, s = ctx.createOscillator(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f, t); if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + (o.glide ?? o.dur));
    const g = this.env(t, o.a ?? 0.005, o.g ?? 0.2, o.dur, o.hold ?? 0);
    let n = s.connect(g); if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = o.q ?? 0.7; n = g.connect(f); }
    if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; n.connect(p); n = p; }
    n.connect(o.out || this.sfx); if (o.verb) n.connect(this.verbIn);
    s.start(t); s.stop(t + (o.a ?? 0.005) + (o.hold ?? 0) + o.dur + 0.05);
    return s;
  }

  // ---------------- world sounds ----------------
  startAmbience() {
    if (!this.ctx || this.amb) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const a = this.amb = {};
    // low pressure rumble + soft hiss of moving water, heard through water
    const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
    a.rumble = ctx.createGain(); a.rumble.gain.value = 0.0001; a.rumble.gain.setTargetAtTime(0.5, t, 2);
    s.connect(lp).connect(a.rumble).connect(this.sfx); s.start();
    const s2 = ctx.createBufferSource(); s2.buffer = this.noise; s2.loop = true; s2.playbackRate.value = 0.7;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.4;
    a.hiss = ctx.createGain(); a.hiss.gain.value = 0.05; s2.connect(bp).connect(a.hiss).connect(this.sfx); s2.start();
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 0.12; lfo.connect(lg).connect(a.rumble.gain); lfo.start();
    // surface ambience (birds, creek babble) fades in when the platypus has its head out
    a.surf = ctx.createGain(); a.surf.gain.value = 0; a.surf.connect(this.master);
    a.next = 0; a.loops = false; this.addLoops();
  }
  addLoops() {
    const a = this.amb; if (!a || a.loops || !this.buf.loop_water) return;
    a.loops = true;
    a.water = this.play('loop_water', { loop: true, vol: 0.12, lp: 500 });
    if (this.buf.amb_birds) this.play('amb_birds', { loop: true, vol: 0.6, out: a.surf });
    if (this.buf.amb_water) this.play('amb_water', { loop: true, vol: 0.5, out: a.surf });
  }
  stopAmbience() { /* ambience runs for the whole session; muted via setUnder/cutscenes */ }
  /** under: 1 head underwater, 0 head out. depth in m. */
  setUnder(under, depth, dt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.wet.frequency.setTargetAtTime(under ? 900 - Math.min(depth, 5) * 60 : 9000, t, 0.08);
    if (this.amb) {
      this.amb.surf.gain.setTargetAtTime(under ? 0 : 0.75 * this.vol.sfx, t, 0.1);
      this.amb.rumble.gain.setTargetAtTime(under ? 0.45 + Math.min(depth, 5) * 0.05 : 0.05, t, 0.3);
      this.amb.next -= dt;
      if (this.amb.next <= 0 && under) { this.amb.next = rr(0.6, 3.5); this.bubble(rr(0.004, 0.02), rr(-0.8, 0.8), rr(0.02, 0.07)); if (Math.random() < 0.15) this.distantClunk(); }
    }
  }
  bubble(radius = 0.008, pan = 0, vol = 0.08, when = 0) { // Minnaert resonance f ≈ 3.26 / r Hz, rising as it pinches off
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when, f = Math.min(3200, 3.26 / radius);
    this.tone(t, { f, f1: f * rr(1.3, 1.8), dur: rr(0.04, 0.09), g: vol, pan, glide: 0.06 });
  }
  bubbles(n = 6, spread = 0.4, vol = 0.07) { for (let i = 0; i < n; i++) this.bubble(rr(0.0025, 0.012), rr(-spread, spread), vol * rr(0.5, 1), rr(0, 0.5)); }
  distantClunk() { const t = this.ctx.currentTime; this.tone(t, { f: rr(70, 140), f1: rr(50, 80), dur: 0.4, g: 0.05, pan: rr(-0.7, 0.7), verb: true }); }
  stroke(strength = 0.5, pan = 0) { // a paddle stroke: water pushed by a webbed foot
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noiseBurst(t, { f0: rr(260, 360), f1: rr(140, 200), dur: 0.22, a: 0.05, g: 0.06 + strength * 0.1, q: 1.4, pan });
  }
  splash(big = false) { this.play(pick(big ? ['splash_0', 'splash_3', 'splash_4'] : ['splash_1', 'splash_2', 'splash_5']), { vol: big ? 0.6 : 0.4, rate: rr(0.85, 1.1), out: this.dry, lp: 4000 }); }
  biteSnap() { // the bill closing on nothing: a soft rubbery clack and a gulp of water
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noiseBurst(t, { f0: 1400, f1: 500, dur: 0.06, g: 0.18, q: 2 });
    this.tone(t + 0.02, { f: 180, f1: 90, dur: 0.12, g: 0.12 });
    if (this.buf.bubble_0) this.play('bubble_0', { vol: 0.25, rate: rr(1.1, 1.4) });
  }
  eat(kind) {
    if (!this.ctx) return;
    const crunchy = kind === 'yabby' || kind === 'caddis' || kind === 'dragonfly' || kind === 'gravel';
    this.play(crunchy ? pick(['crunch_0', 'crunch_1', 'crunch_2', 'crunch_3', 'crunch_4', 'crunch_5', 'crunch_6']) : pick(['slurp_0', 'slurp_1', 'slurp_2', 'slurp_3']), { vol: crunchy ? 0.7 : 0.55, rate: rr(0.75, 0.95), lp: 2400 });
    if (kind === 'yabby') this.play(pick(['crunch_1', 'crunch_4']), { vol: 0.6, rate: 0.7, delay: 0.25, lp: 2000 });
    this.bubbles(3, 0.2, 0.05);
  }
  gravel() { const t = this.ctx?.currentTime; if (t == null) return; for (let i = 0; i < 9; i++) this.noiseBurst(t + i * rr(0.012, 0.03), { f0: rr(1800, 4200), dur: 0.02, g: 0.12, q: 4 }); }
  thud(v = 0.5) { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(t, { f: 95, f1: 45, dur: 0.25, g: 0.25 * v }); this.noiseBurst(t, { f0: 400, f1: 150, dur: 0.12, g: 0.15 * v, type: 'lowpass' }); }
  hurt() { // platypus distress: a low growl through the bill
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.tone(t, { f: 150, f1: 110, dur: 0.5, g: 0.12, type: 'sawtooth', lp: 700, hold: 0.1 });
    const l = this.ctx.createOscillator(); l.frequency.value = 28; const lg = this.ctx.createGain(); lg.gain.value = 30; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + 0.7);
    this.thud(0.7);
  }
  growl() { // empty stomach
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) this.noiseBurst(t + i * 0.22, { f0: rr(90, 140), f1: rr(60, 90), dur: 0.3, a: 0.08, g: 0.25, q: 6, type: 'bandpass', out: this.dry });
  }
  heartbeat(rate = 1) { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(t, { f: 55, f1: 40, dur: 0.14, g: 0.35 * rate, out: this.dry }); this.tone(t + 0.22, { f: 50, f1: 38, dur: 0.16, g: 0.25 * rate, out: this.dry }); }
  chime() { // achievement
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [76, 81, 83, 88].forEach((m, i) => { this.tone(t + i * 0.08, { f: mtof(m), dur: 0.9, g: 0.09, out: this.dry, type: 'sine' }); this.tone(t + i * 0.08, { f: mtof(m) * 3.01, dur: 0.25, g: 0.02, out: this.dry }); });
  }
  click() { if (!this.ctx) return; this.tone(this.ctx.currentTime, { f: 1200, f1: 900, dur: 0.04, g: 0.05, out: this.dry }); }
  sense() { // electroreception "ping" (stylised — the real sense is silent)
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, { f: 420, f1: 840, dur: 0.6, g: 0.05, out: this.dry, glide: 0.5 });
    this.tone(t + 0.05, { f: 630, f1: 1260, dur: 0.5, g: 0.03, out: this.dry, glide: 0.45 });
  }
  surface() { this.splash(false); }

  // ---------------- the court ----------------
  horn() { // a low ceremonial horn (synth brass)
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [m, d] of [[38, 0], [45, 0.02], [50, 0.04]]) {
      for (const det of [-6, 0, 6]) {
        const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
        const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(200, t); f.frequency.linearRampToValueAtTime(900, t + 0.8); f.frequency.linearRampToValueAtTime(400, t + 2.6);
        const g = this.env(t + d, 0.4, 0.05, 1.8, 0.6); o.connect(f).connect(g).connect(this.dry); g.connect(this.verbIn); o.start(t); o.stop(t + 3.2);
      }
    }
  }
  drum(v = 1) { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(t, { f: 70, f1: 38, dur: 0.6, g: 0.5 * v, out: this.dry, glide: 0.3 }); this.noiseBurst(t, { f0: 220, f1: 80, dur: 0.3, g: 0.25 * v, type: 'lowpass', out: this.dry }); }
  murmur(dur = 3) { // the court whispering
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < dur * 6; i++) this.noiseBurst(t + i / 6 + rr(0, 0.1), { f0: rr(300, 700), f1: rr(250, 500), dur: rr(0.12, 0.3), a: 0.04, g: rr(0.02, 0.05), q: 5, pan: rr(-0.8, 0.8), out: this.dry });
  }
  kingVoice(ch) { // one syllable of the King's low grumble while his words appear
    if (!this.ctx || !/[a-z?!]/i.test(ch)) return;
    const t = this.ctx.currentTime, f = rr(85, 115) * (ch === '?' ? 1.4 : 1);
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * rr(0.85, 1.1), t + 0.09);
    const f1 = this.ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = rr(380, 700); f1.Q.value = 3;
    const g = this.env(t, 0.01, 0.07, 0.08); o.connect(f1).connect(g).connect(this.dry); g.connect(this.verbIn); o.start(t); o.stop(t + 0.14);
  }
  playerVoice(ch) { if (!this.ctx || !/[a-z]/i.test(ch)) return; const t = this.ctx.currentTime, f = rr(260, 330); this.tone(t, { f, f1: f * 0.9, dur: 0.05, g: 0.03, type: 'triangle', out: this.dry, lp: 1600 }); }
  gavel() { this.drum(1.2); setTimeout(() => this.drum(1), 380); setTimeout(() => this.drum(1.4), 760); }

  // ---------------- the shark ----------------
  sharkTheme(on) {
    if (!this.ctx) return;
    if (on) {
      if (this.shark) return;
      this.shark = { beat: 0.9, next: 0, gain: this.ctx.createGain() };
      this.shark.gain.gain.value = 0.9; this.shark.gain.connect(this.dry);
      const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 36; const g = this.ctx.createGain(); g.gain.value = 0.0001; g.gain.setTargetAtTime(0.25, this.ctx.currentTime, 1.5); o.connect(g).connect(this.shark.gain); o.start(); this.shark.drone = o;
    } else if (this.shark) { const s = this.shark; this.shark = null; s.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.3); setTimeout(() => { try { s.drone.stop(); } catch (e) { } }, 1500); }
  }
  sharkTick(dt, urgency) { // two low notes, closer together as it comes
    if (!this.shark) return;
    const s = this.shark; s.next -= dt;
    if (s.next <= 0) {
      s.flip = !s.flip; s.next = Math.max(0.16, 0.9 - urgency * 0.75);
      const t = this.ctx.currentTime, m = s.flip ? 28 : 29;
      for (const det of [-5, 5]) { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m + 12); o.detune.value = det; const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300 + urgency * 500; const g = this.env(t, 0.03, 0.12 + urgency * 0.12, 0.3); o.connect(f).connect(g).connect(s.gain); o.start(t); o.stop(t + 0.45); }
    }
  }
  chomp() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, { f: 60, f1: 25, dur: 1.2, g: 0.7, out: this.dry });
    this.noiseBurst(t, { f0: 2500, f1: 200, dur: 0.5, g: 0.4, type: 'lowpass', out: this.dry });
    this.play('crunch_1', { vol: 1, rate: 0.45, out: this.dry, lp: 1500 }); this.play('crunch_4', { vol: 1, rate: 0.38, out: this.dry, delay: 0.08, lp: 1200 });
    for (let i = 0; i < 30; i++) this.bubble(rr(0.002, 0.02), rr(-1, 1), 0.08, rr(0.1, 1.6));
  }

  // ---------------- music ----------------
  setMood(m) { this.mood = m; }
  startMusic() { if (!this.ctx || this.mus) return; this.mus = { bar: 0, next: this.ctx.currentTime + 0.5, chord: 0 }; }
  musicTick() {
    if (!this.mus || !this.ctx) return;
    const ctx = this.ctx, M = this.mus;
    if (M.next < ctx.currentTime) M.next = ctx.currentTime + 0.05;   // never catch up missed bars in a burst
    while (M.next < ctx.currentTime + 0.3) {
      const t = M.next;
      if (this.mood === 'creek' || this.mood === 'title') {
        // slow, warm, watery: Am9 - Fmaj7 - Cmaj9 - G6sus, pads + sparse kalimba
        const prog = [[45, 52, 59, 60, 64, 71], [41, 48, 55, 57, 64, 69], [48, 55, 59, 62, 64, 71], [43, 50, 55, 57, 62, 69]];
        const ch = prog[M.bar % 4], len = 6.4;
        ch.forEach((m, i) => this.pad(t, mtof(m), len, i < 2 ? 0.035 : 0.022));
        const scale = [57, 60, 62, 64, 67, 69, 72, 74, 76];
        const notes = 3 + (Math.random() * 4 | 0);
        for (let i = 0; i < notes; i++) this.kalimba(t + rr(0.3, len - 0.6), mtof(pick(scale)), rr(0.03, 0.06));
        M.next += len; M.bar++;
      } else if (this.mood === 'hungry') {
        const ch = M.bar % 2 ? [40, 47, 52, 55] : [41, 48, 52, 56];
        ch.forEach(m => this.pad(t, mtof(m), 4, 0.03));
        this.kalimba(t + 1, mtof(pick([64, 67, 68])), 0.04);
        M.next += 4; M.bar++;
      } else if (this.mood === 'court') {
        // low choir-like minor drone with a slow processional pulse
        const ch = M.bar % 2 ? [38, 45, 50, 53, 57] : [36, 43, 48, 51, 55];
        ch.forEach(m => this.pad(t, mtof(m), 4, 0.04, 'choir'));
        for (let i = 0; i < 2; i++) this.tone(t + i * 2, { f: mtof(26), f1: mtof(26) * 0.6, dur: 0.8, g: 0.18, out: this.music });
        M.next += 4; M.bar++;
      } else if (this.mood === 'trench') {
        this.pad(t, mtof(30), 6, 0.05, 'choir'); this.pad(t, mtof(37), 6, 0.03, 'choir'); this.pad(t + 3, mtof(42), 3, 0.02, 'choir');
        M.next += 6; M.bar++;
      } else { M.next += 1; }
    }
  }
  pad(t, f, len, g, kind = 'pad') {
    const ctx = this.ctx;
    const out = this.env(t, len * 0.35, g, len * 0.6, len * 0.1);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = kind === 'choir' ? 900 : 700; lp.Q.value = kind === 'choir' ? 4 : 0.6;
    lp.connect(out).connect(this.music);
    for (const det of [-9, 0, 8]) {
      const o = ctx.createOscillator(); o.type = kind === 'choir' ? 'sawtooth' : 'triangle'; o.frequency.value = f; o.detune.value = det + rr(-2, 2);
      const vib = ctx.createOscillator(); vib.frequency.value = rr(0.15, 0.4); const vg = ctx.createGain(); vg.gain.value = 3; vib.connect(vg).connect(o.detune);
      o.connect(lp); o.start(t); o.stop(t + len * 1.06); vib.start(t); vib.stop(t + len * 1.06);
    }
  }
  kalimba(t, f, g) {
    this.tone(t, { f, dur: 1.6, g, out: this.music });
    this.tone(t, { f: f * 4.2, dur: 0.12, g: g * 0.3, out: this.music });
    this.tone(t, { f: f * 2, dur: 0.6, g: g * 0.25, out: this.music });
  }
}
