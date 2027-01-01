// Mine a Mountain — sound. Real recorded hits/crunches (CC0) layered with synthesized impacts,
// a reverb that opens up underground, ambience (wind, birds, crickets, cave drips, campfire) and
// procedural fingerpicked folk guitar music that turns darker inside the mountain.
const FILES = {
  heavy: 10, metal_hit: 5, metal_fall: 5, crunch: 7, wood_break: 6, glass: 7, keys: 7, bodyfall: 12, gun_far: 6, gun_shotgun: 2, fire: 1, rummage: 29,
};
const SR = 44100;

export class Audio {
  constructor() {
    this.ok = false; this.buf = {}; this.vol = { master: 0.9, music: 0.55, sfx: 0.9 };
    try { const s = JSON.parse(localStorage.getItem('mineamountain.audio') || 'null'); if (s) Object.assign(this.vol, s); } catch { }
    this.under = 0; this.night = 0; this.campNear = 0; this.last = {};
  }
  saveVol() { try { localStorage.setItem('mineamountain.audio', JSON.stringify(this.vol)); } catch { } this.applyVol(); }
  applyVol() {
    if (!this.ok) return;
    this.master.gain.value = this.vol.master;
    this.musicBus.gain.value = this.vol.music * 0.5;
    this.sfxBus.gain.value = this.vol.sfx;
  }
  async init() {
    if (this.ok) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);
    this.sfxBus = ctx.createGain(); this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.connect(this.master);
    this.ambBus = ctx.createGain(); this.ambBus.gain.value = 0.8; this.ambBus.connect(this.sfxBus);
    // reverb (a generated room/cave impulse)
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(3.2, 2.4);
    this.verbSend = ctx.createGain(); this.verbSend.gain.value = 0.15;
    this.verbSend.connect(this.verb).connect(this.master);
    this.musicVerb = ctx.createGain(); this.musicVerb.gain.value = 0.35; this.musicVerb.connect(this.verb);
    this.ok = true;
    this.applyVol();
    this.noise = this.makeNoise(2);
    const jobs = [];
    for (const [k, n] of Object.entries(FILES)) for (let i = 0; i < n; i++) {
      const name = (k === 'heavy' ? 'hit_heavy' : k) + '_' + i;
      jobs.push(fetch('sounds/' + name + '.mp3').then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(b => { (this.buf[k] ||= []).push(b); }).catch(() => { }));
    }
    for (let i = 0; i < 5; i++) jobs.push(fetch(`sounds/step${i}.wav`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(b => { (this.buf.step ||= []).push(b); }).catch(() => { }));
    await Promise.all(jobs);
    this.startAmbience();
    this.music = new Music(this);
  }
  impulse(sec, decay) {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * sec), b = this.ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay) * (i < 300 ? i / 300 : 1); }
    return b;
  }
  makeNoise(sec) { const n = SR * sec, b = this.ctx.createBuffer(1, n, SR), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return b; }
  // play a recorded sample
  sample(kind, { gain = 1, rate = 1, at = 0, verb = 0.2, pan = 0, out } = {}) {
    if (!this.ok) return;
    const list = this.buf[kind]; if (!list || !list.length) return;
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = list[Math.floor(Math.random() * list.length)];
    s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = gain;
    let node = s.connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
    node.connect(out || this.sfxBus);
    if (verb) { const vs = ctx.createGain(); vs.gain.value = verb; node.connect(vs).connect(this.verbSend); }
    s.start(ctx.currentTime + at);
    return s;
  }
  throttle(k, sec) { const t = performance.now() / 1000; if (this.last[k] && t - this.last[k] < sec) return true; this.last[k] = t; return false; }
  // a synthesized thump + click (the "body" of a rock impact)
  thud(f0 = 130, f1 = 50, dur = 0.18, gain = 0.6, at = 0) {
    const ctx = this.ctx, t = ctx.currentTime + at;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.sfxBus); o.start(t); o.stop(t + dur + 0.05);
  }
  noiseBurst({ freq = 2000, q = 1, dur = 0.08, gain = 0.4, at = 0, type = 'bandpass', verb = 0.2, attack = 0.002 } = {}) {
    const ctx = this.ctx, t = ctx.currentTime + at;
    const s = ctx.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.sfxBus);
    if (verb) { const v = ctx.createGain(); v.gain.value = verb; g.connect(v).connect(this.verbSend); }
    s.start(t, Math.random()); s.stop(t + dur + 0.1);
  }
  // ------------------------------------------------------------------ game sounds
  pickHit(hard = 2, jack = false) {
    if (!this.ok) return;
    const h = Math.min(1, hard / 12);
    if (jack) { this.noiseBurst({ freq: 900, q: 0.7, dur: 0.12, gain: 0.5 }); this.sample('metal_hit', { gain: 0.18, rate: 1.6 }); this.sample('crunch', { gain: 0.5, rate: 1.1 }); return; }
    this.sample('metal_hit', { gain: 0.12 + h * 0.2, rate: 1.25 + Math.random() * 0.3 - h * 0.15, verb: 0.3 });
    this.sample('crunch', { gain: 0.75, rate: 0.75 + Math.random() * 0.25, verb: 0.25 });
    this.sample('heavy', { gain: 0.35, rate: 0.9 + Math.random() * 0.2 });
    this.noiseBurst({ freq: 2600 + h * 1800, q: 1.4, dur: 0.05, gain: 0.35 + h * 0.2 });
    this.thud(150, 55, 0.15, 0.5);
    // gravel trickling down after the hit
    for (let i = 0; i < 6; i++) this.noiseBurst({ freq: 3000 + Math.random() * 3000, q: 4, dur: 0.02 + Math.random() * 0.03, gain: 0.05 + Math.random() * 0.06, at: 0.12 + Math.random() * 0.6, verb: 0.1 });
  }
  rubble(vol = 1) {
    if (!this.ok || this.throttle('rubble', 0.25)) return;
    this.sample('bodyfall', { gain: 0.25 * Math.min(1, vol), rate: 0.6 + Math.random() * 0.2, at: 0.15, verb: 0.3 });
    this.sample('crunch', { gain: 0.3 * Math.min(1, vol), rate: 0.6, at: 0.25 });
  }
  step(soft = false) {
    if (!this.ok) return;
    this.sample('step', { gain: soft ? 0.12 : 0.2, rate: 0.85 + Math.random() * 0.25, verb: 0.1 });
    this.noiseBurst({ freq: 4500, q: 2, dur: 0.04, gain: 0.03, verb: 0 });
  }
  bell(freq, at = 0, gain = 0.25, dur = 1.6) {
    const ctx = this.ctx, t = ctx.currentTime + at;
    for (const [m, a] of [[1, 1], [2.76, 0.35], [5.4, 0.15], [8.93, 0.06]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq * m;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain * a, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0005, t + dur / m ** 0.3);
      o.connect(g).connect(this.sfxBus);
      const v = ctx.createGain(); v.gain.value = 0.5; g.connect(v).connect(this.verbSend);
      o.start(t); o.stop(t + dur + 0.1);
    }
  }
  coin(at = 0, gain = 1) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime + at;
    for (const [f, d] of [[2093, 0], [2637, 0.06]]) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + d); g.gain.linearRampToValueAtTime(0.09 * gain, t + d + 0.004); g.gain.exponentialRampToValueAtTime(0.0005, t + d + 0.45);
      o.connect(g).connect(this.sfxBus); o.start(t + d); o.stop(t + d + 0.5);
    }
  }
  find(rarity) {
    if (!this.ok) return;
    const scale = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568, 2093];
    const n = { common: 1, uncommon: 2, rare: 3, epic: 5, legendary: 7 }[rarity] || 1;
    this.sample('glass', { gain: 0.08 + n * 0.02, rate: 1.6 + Math.random() * 0.4, verb: 0.3 });
    for (let i = 0; i < n; i++) this.bell(scale[i] * (rarity === 'common' ? 0.5 : 1), i * 0.085, 0.12 + (n > 3 ? 0.05 : 0), 1.2 + n * 0.25);
    if (rarity === 'legendary') { for (let i = 0; i < 12; i++) this.bell(2093 * (1 + Math.random()), 0.6 + i * 0.05, 0.04, 0.8); this.thud(80, 40, 1.2, 0.4, 0); }
  }
  sell(n = 3) { if (!this.ok) return; this.sample('keys', { gain: 0.35, rate: 1.1 }); for (let i = 0; i < Math.min(8, n); i++) this.coin(i * 0.07, 0.9); this.thud(90, 60, 0.12, 0.3, 0); }
  buy() { if (!this.ok) return; this.sell(4); this.bell(784, 0.25, 0.12, 1); this.bell(1175, 0.33, 0.12, 1.2); }
  click() { if (!this.ok) return; this.noiseBurst({ freq: 3200, q: 3, dur: 0.025, gain: 0.12, verb: 0 }); this.thud(400, 200, 0.04, 0.12); }
  pickup() { if (!this.ok) return; this.sample('rummage', { gain: 0.4 }); }
  fuseStart() {
    if (!this.ok) return;
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 3500;
    const g = ctx.createGain(); g.gain.value = 0.0; g.gain.linearRampToValueAtTime(0.13, ctx.currentTime + 0.2);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 23; const lg = ctx.createGain(); lg.gain.value = 0.05; lfo.connect(lg).connect(g.gain); lfo.start();
    s.connect(f).connect(g).connect(this.sfxBus); s.start();
    this.thud(900, 300, 0.05, 0.2);   // the match strike
    this.noiseBurst({ freq: 2500, q: 0.8, dur: 0.25, gain: 0.25 });
    this.fuseNode = { s, g, lfo };
  }
  fuseStop() { if (this.fuseNode) { const { s, g, lfo } = this.fuseNode; try { g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); s.stop(this.ctx.currentTime + 0.1); lfo.stop(this.ctx.currentTime + 0.1); } catch { } this.fuseNode = null; } }
  boom(dist = 8) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime, k = Math.max(0.35, Math.min(1, 12 / (dist + 4)));
    this.fuseStop();
    // crack
    this.sample('gun_shotgun', { gain: 0.9 * k, rate: 0.55, verb: 0.8 });
    this.sample('gun_far', { gain: 0.8 * k, rate: 0.5, verb: 0.9, at: 0.03 });
    // body: a long low roar
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(120, t + 2.6);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1.0 * k, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 3.2);
    s.connect(f).connect(g).connect(this.sfxBus); const vs = ctx.createGain(); vs.gain.value = 0.7; g.connect(vs).connect(this.verbSend);
    s.start(t); s.stop(t + 3.4);
    this.thud(70, 24, 1.6, 1.0 * k);
    this.thud(45, 20, 2.4, 0.8 * k);
    // debris raining down
    for (let i = 0; i < 26; i++) this.sample(Math.random() < 0.5 ? 'crunch' : 'bodyfall', { gain: (0.1 + Math.random() * 0.25) * k, rate: 0.6 + Math.random() * 0.6, at: 0.4 + Math.random() * 2.2, verb: 0.4 });
    for (let i = 0; i < 40; i++) this.noiseBurst({ freq: 2000 + Math.random() * 5000, q: 3, dur: 0.03, gain: 0.04 + Math.random() * 0.06, at: 0.5 + Math.random() * 2.5 });
  }
  levelUp() { if (!this.ok) return; [523, 659, 784, 1046].forEach((f, i) => this.bell(f, i * 0.12, 0.16, 2)); }
  // ------------------------------------------------------------------ ambience
  startAmbience() {
    const ctx = this.ctx;
    // wind
    const w = ctx.createBufferSource(); w.buffer = this.makeNoise(6); w.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.12;
    w.connect(wf).connect(this.windGain).connect(this.ambBus); w.start();
    this.windFilter = wf;
    // cave drone
    const d = ctx.createOscillator(); d.type = 'sine'; d.frequency.value = 52;
    const d2 = ctx.createOscillator(); d2.type = 'sine'; d2.frequency.value = 78.3;
    this.caveGain = ctx.createGain(); this.caveGain.gain.value = 0;
    d.connect(this.caveGain); d2.connect(this.caveGain); this.caveGain.connect(this.ambBus); d.start(); d2.start();
    // campfire crackle
    const fb = this.buf.fire?.[0];
    if (fb) { const f = ctx.createBufferSource(); f.buffer = fb; f.loop = true; this.fireGain = ctx.createGain(); this.fireGain.gain.value = 0; f.connect(this.fireGain).connect(this.ambBus); f.start(); }
    this.ambT = 0;
  }
  ambience(dt, { under, night, camp, height }) {
    if (!this.ok || !this.windGain) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.under += (under - this.under) * Math.min(1, dt * 1.5);
    const u = this.under;
    const gust = 0.5 + 0.5 * Math.sin(t * 0.23) * Math.sin(t * 0.071 + 1);
    this.windGain.gain.setTargetAtTime((0.05 + 0.12 * gust + Math.min(0.12, height / 250)) * (1 - u * 0.9), t, 0.3);
    this.windFilter.frequency.setTargetAtTime(300 + gust * 400, t, 0.5);
    this.caveGain.gain.setTargetAtTime(0.05 * u, t, 0.5);
    if (this.fireGain) this.fireGain.gain.setTargetAtTime(camp * 0.5 * (1 - u), t, 0.3);
    this.verbSend.gain.setTargetAtTime(0.12 + u * 0.55, t, 0.4);
    this.ambT -= dt;
    if (this.ambT <= 0) {
      this.ambT = 0.6 + Math.random() * 2.2;
      if (u > 0.6 && Math.random() < 0.6) this.drip();
      else if (u < 0.4 && night < 0.5 && Math.random() < 0.55) this.bird();
      else if (u < 0.4 && night > 0.5) this.cricket();
    }
    if (this.music) this.music.update(u);
  }
  drip() {
    const ctx = this.ctx, t = ctx.currentTime, f = 900 + Math.random() * 1500;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.2, t + 0.04);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.12);
    o.connect(g); g.connect(this.ambBus); const v = ctx.createGain(); v.gain.value = 1.4; g.connect(v).connect(this.verbSend);
    o.start(t); o.stop(t + 0.2);
  }
  bird() {
    const ctx = this.ctx, t0 = ctx.currentTime, base = 2600 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 4), pan = Math.random() * 2 - 1;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * (0.09 + Math.random() * 0.05);
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(base * (1 + Math.random() * 0.2), t); o.frequency.exponentialRampToValueAtTime(base * (0.7 + Math.random() * 0.6), t + 0.07);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.018, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0003, t + 0.08);
      const p = ctx.createStereoPanner(); p.pan.value = pan;
      o.connect(g).connect(p).connect(this.ambBus); o.start(t); o.stop(t + 0.1);
    }
  }
  cricket() {
    const ctx = this.ctx, t0 = ctx.currentTime, pan = Math.random() * 2 - 1;
    for (let i = 0; i < 3; i++) {
      const t = t0 + i * 0.13;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 4400 + Math.random() * 200;
      const am = ctx.createOscillator(); am.frequency.value = 55; const ag = ctx.createGain(); ag.gain.value = 0.5;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.012, t + 0.01); g.gain.linearRampToValueAtTime(0.0001, t + 0.08);
      am.connect(ag).connect(g.gain);
      const p = ctx.createStereoPanner(); p.pan.value = pan;
      o.connect(g).connect(p).connect(this.ambBus); o.start(t); o.stop(t + 0.1); am.start(t); am.stop(t + 0.1);
    }
  }
}

// ---------------------------------------------------------------------- music
// Fingerpicked steel-string guitar (Karplus-Strong), upright bass and a soft pad. 6/8 at a slow walk.
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);
const PROG_DAY = [   // [bass, chord tones...]
  [43, 55, 59, 62, 67], [42, 54, 57, 62, 66], [40, 52, 55, 59, 64], [36, 48, 55, 60, 64],
  [45, 57, 60, 64, 69], [36, 48, 55, 60, 64], [43, 55, 59, 62, 67], [38, 50, 57, 62, 66],
];
const PROG_CAVE = [
  [40, 52, 55, 59, 64], [36, 48, 55, 60, 64], [45, 57, 60, 64, 69], [47, 59, 63, 66, 71],
  [40, 52, 55, 59, 64], [43, 55, 59, 62, 67], [45, 57, 60, 64, 69], [47, 54, 59, 63, 66],
];
class Music {
  constructor(a) {
    this.a = a; this.ctx = a.ctx; this.cache = {};
    this.bpm = 76; this.step = 0; this.next = this.ctx.currentTime + 0.5; this.bar = 0;
    this.under = 0;
    this.timer = setInterval(() => this.schedule(), 40);
    this.melody = null;
  }
  ks(midi, dur = 2.6, bright = 0.5) {
    const k = midi + ':' + bright;
    if (this.cache[k]) return this.cache[k];
    const f = NOTE(midi), n = Math.floor(SR * dur), b = this.ctx.createBuffer(1, n, SR), d = b.getChannelData(0);
    const P = Math.round(SR / f), ring = new Float32Array(P);
    for (let i = 0; i < P; i++) ring[i] = Math.random() * 2 - 1;
    // pluck position comb (softens the attack)
    let prev = 0, idx = 0;
    const decay = 0.9985 - Math.max(0, (midi - 60)) * 0.00004;
    for (let i = 0; i < n; i++) {
      const cur = ring[idx], nxt = ring[(idx + 1) % P];
      const v = (cur * (0.5 + bright * 0.2) + nxt * (0.5 - bright * 0.2)) * decay;
      ring[idx] = v; d[i] = cur; idx = (idx + 1) % P;
    }
    for (let i = 0; i < 64; i++) d[i] *= i / 64;
    return (this.cache[k] = b);
  }
  pluck(midi, t, gain = 0.18, bright = 0.5, pan = 0) {
    const s = this.ctx.createBufferSource(); s.buffer = this.ks(midi, midi < 50 ? 3.2 : 2.6, bright);
    const g = this.ctx.createGain(); g.gain.value = gain;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400 + bright * 2400 - this.under * 1200;
    const p = this.ctx.createStereoPanner(); p.pan.value = pan;
    s.connect(f).connect(g).connect(p); p.connect(this.a.musicBus); p.connect(this.a.musicVerb);
    s.start(t);
  }
  pad(notes, t, dur) {
    for (const n of notes) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = NOTE(n); o.detune.value = (Math.random() - 0.5) * 12;
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500 + (1 - this.under) * 300; f.Q.value = 0.3;
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.012, t + dur * 0.4); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(f).connect(g); g.connect(this.a.musicBus); g.connect(this.a.musicVerb);
      o.start(t); o.stop(t + dur + 0.1);
    }
  }
  update(u) { this.under = u; }
  schedule() {
    const ctx = this.ctx;
    if (ctx.state !== 'running') return;
    const eighth = 60 / this.bpm / 2;
    while (this.next < ctx.currentTime + 0.25) {
      const t = this.next, s = this.step % 12;           // two 6/8 bars per chord
      const prog = this.under > 0.5 ? PROG_CAVE : PROG_DAY;
      const ch = prog[Math.floor(this.step / 12) % prog.length];
      const sw = (s % 2 ? eighth * 0.06 : 0) + (Math.random() - 0.5) * 0.012;  // a human feel
      if (s === 0) { this.pluck(ch[0], t, 0.3, 0.2, -0.1); this.pad(ch.slice(1, 4).map(n => n + 12), t, eighth * 12); }
      if (s === 6) this.pluck(ch[0] + (Math.random() < 0.5 ? 7 : 0), t, 0.24, 0.2, -0.1);
      // travis-ish picking pattern
      const pat = [null, 2, 3, 4, 3, 2, null, 2, 3, 4, 3, 2];
      if (pat[s] != null) this.pluck(ch[pat[s]] + (this.under > 0.5 ? 0 : 12), t + sw, 0.12 + (s === 3 || s === 9 ? 0.04 : 0), 0.55, 0.15);
      // a little melody now and then (pentatonic over the chord)
      if (this.bar % 4 >= 2 && (s === 0 || s === 4 || s === 9) && Math.random() < 0.65) {
        const scale = [67, 69, 71, 74, 76, 79, 81];
        const n = scale[Math.floor(Math.random() * scale.length)] - (this.under > 0.5 ? 3 : 0);
        this.pluck(n + 12, t + sw, 0.09, 0.8, 0.35);
      }
      this.step++; if (s === 11) this.bar++;
      this.next += eighth;
    }
  }
}
