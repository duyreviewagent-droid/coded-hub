// Audio (ported from Audio.swift + Synths.swift). Every sound is synthesised: one-shots are rendered into
// buffers with the original formulas; the hall ambience and the score run on WebAudio nodes.
import { RNG } from './util.js';

const TAU = Math.PI * 2;

class Noise32 {
  constructor(s) { this.s = (s >>> 0) || 1; }
  next() {
    let s = this.s;
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    this.s = s;
    return s / 2147483648 - 1;
  }
}
class Reso {
  constructor() { this.y1 = 0; this.y2 = 0; }
  run(x, f, q, sr) {
    const w = TAU * f / sr, r = 1 - w / (2 * q);
    const y = x * (1 - r) * 2 + 2 * r * Math.cos(w) * this.y1 - r * r * this.y2;
    this.y2 = this.y1; this.y1 = y;
    return y;
  }
}
const softClip = (x) => { const c = Math.max(-3, Math.min(3, x)); return c * (27 + c * c) / (27 + 9 * c * c); };
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export const BUCKETS = 6;
export const bucket = (r) => Math.max(0, Math.min(BUCKETS - 1, Math.floor((r - 0.07) / 0.09)));

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.running = false;
    this.buffers = {};
    this.variants = {};
    this.sfxLevel = 1;
    this.active = 0;
    this.volume = 0.9;
    this.musicOn = true;
    this.motor = 0; this.roll = 0; this.rollPitch = 0;
    this.queue = [];
  }

  /** Must be called from a user gesture (iOS). */
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    // unlock with a silent buffer in the same gesture
    const sil = ctx.createBufferSource(); sil.buffer = ctx.createBuffer(1, 1, 22050); sil.connect(ctx.destination); sil.start(0);
    if (ctx.state !== 'running') ctx.resume();
    this.sr = ctx.sampleRate;
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);
    this.buildBus();
    this.buildAmbient();
    this.buildMusic();
    this.running = true;
    // Render one-shots in slices so the first frame isn't held up.
    const jobs = this.bufferJobs();
    const work = () => {
      const t0 = performance.now();
      while (jobs.length && performance.now() - t0 < 12) jobs.shift()();
      if (jobs.length) setTimeout(work, 0);
    };
    work();
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  setMusic(on) { this.musicOn = on; if (this.musicGain) this.musicGain.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.5); }

  impulse(dur, decay, seed) {
    const ctx = this.ctx, n = Math.floor(dur * this.sr), b = ctx.createBuffer(2, n, this.sr);
    const nz = new Noise32(seed);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / this.sr;
        lp += (nz.next() - lp) * (0.5 - 0.35 * Math.min(1, t / dur));
        d[i] = lp * Math.exp(-t * decay) * (t < 0.01 ? t / 0.01 : 1);
      }
    }
    return b;
  }

  buildBus() {
    const ctx = this.ctx;
    // SFX: flutter-echo slap, then a big gym hall
    this.sfx = ctx.createGain();
    const slapIn = ctx.createGain(), slap = ctx.createDelay(1), slapFb = ctx.createGain(), slapLP = ctx.createBiquadFilter(), slapWet = ctx.createGain();
    slap.delayTime.value = 0.062; slapFb.gain.value = 0.32; slapLP.type = 'lowpass'; slapLP.frequency.value = 5000; slapWet.gain.value = 0.09 / 0.5;
    this.sfx.connect(slapIn);
    slapIn.connect(slap); slap.connect(slapLP); slapLP.connect(slapFb); slapFb.connect(slap); slapLP.connect(slapWet);
    const sfxOut = ctx.createGain();
    this.sfx.connect(sfxOut); slapWet.connect(sfxOut);
    const gym = ctx.createConvolver(); gym.buffer = this.impulse(3.0, 2.2, 1234);
    const gymWet = ctx.createGain(); gymWet.gain.value = 0.24 * 1.6;
    const gymDry = ctx.createGain(); gymDry.gain.value = 0.85;
    sfxOut.connect(gymDry); sfxOut.connect(gym); gym.connect(gymWet);
    gymDry.connect(this.master); gymWet.connect(this.master);
    // Music: delay and a hall
    this.musicIn = ctx.createGain();
    const clip = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023 * 2 - 1) * 2; curve[i] = softClip(x * 1.2) * 0.8; }
    clip.curve = curve;
    const pre = ctx.createGain(); pre.gain.value = 0.5; // curve input spans ±2
    this.musicGain = ctx.createGain(); this.musicGain.gain.value = this.musicOn ? 1 : 0;
    this.musicIn.connect(pre); pre.connect(clip); clip.connect(this.musicGain);
    const md = ctx.createDelay(2), mfb = ctx.createGain(), mlp = ctx.createBiquadFilter(), mwet = ctx.createGain();
    md.delayTime.value = 60 / 72 * 0.75; mfb.gain.value = 0.3; mlp.type = 'lowpass'; mlp.frequency.value = 3000; mwet.gain.value = 0.16;
    this.musicGain.connect(md); md.connect(mlp); mlp.connect(mfb); mfb.connect(md); mlp.connect(mwet);
    const mBus = ctx.createGain(); this.musicGain.connect(mBus); mwet.connect(mBus);
    const hall = ctx.createConvolver(); hall.buffer = this.impulse(2.6, 2.0, 999);
    const hWet = ctx.createGain(); hWet.gain.value = 0.3 * 1.5; const hDry = ctx.createGain(); hDry.gain.value = 0.8;
    mBus.connect(hDry); mBus.connect(hall); hall.connect(hWet);
    hDry.connect(this.master); hWet.connect(this.master);
  }

  noiseBuffer(sec, seed, brown = false) {
    const n = Math.floor(sec * this.sr), b = this.ctx.createBuffer(2, n, this.sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c), nz = new Noise32(seed + c * 77);
      let br = 0;
      for (let i = 0; i < n; i++) {
        if (brown) { br = br * 0.996 + nz.next() * 0.02; d[i] = br; } else d[i] = nz.next();
      }
      // crossfade the loop seam
      const f = Math.min(2000, n >> 3);
      for (let i = 0; i < f; i++) { const g = i / f; d[i] = d[i] * g + d[n - f + i] * (1 - g); }
    }
    return b;
  }

  loop(buf) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = buf.duration - 2000 / this.sr; s.start(); return s; }

  buildAmbient() {
    const ctx = this.ctx, out = ctx.createGain();
    out.gain.value = 1; out.connect(this.master);
    const white = this.noiseBuffer(4, 0xA11CE), brown = this.noiseBuffer(6, 0xB0B, true);
    // room tone
    const rt = this.loop(brown), rtG = ctx.createGain(); rtG.gain.value = 0.14; rt.connect(rtG); rtG.connect(out);
    // HVAC
    const hv = this.loop(white), bp = ctx.createBiquadFilter(), hvG = ctx.createGain();
    bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = 1.2; hvG.gain.value = 0.012 * 2.2;
    hv.connect(bp); bp.connect(hvG); hvG.connect(out);
    const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.05; lfoG.gain.value = 0.004 * 2.2; lfo.connect(lfoG); lfoG.connect(hvG.gain); lfo.start();
    const bp2 = ctx.createBiquadFilter(), hv2G = ctx.createGain(); bp2.type = 'bandpass'; bp2.frequency.value = 1400; bp2.Q.value = 2; hv2G.gain.value = 0.0025 * 2.5;
    hv.connect(bp2); bp2.connect(hv2G); hv2G.connect(out);
    // lamp buzz
    const buzz = ctx.createOscillator();
    buzz.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, 0, 0, 0, 0, 0]), new Float32Array([0, 0.5, 0, 0.3, 0, 0.15])));
    buzz.frequency.value = 120; const bzG = ctx.createGain(); bzG.gain.value = 0.0022; buzz.connect(bzG); bzG.connect(out); buzz.start();
    // rolling resin on maple
    const rl = this.loop(white), rlp = ctx.createBiquadFilter(), rlp2 = ctx.createBiquadFilter();
    rlp.type = rlp2.type = 'lowpass'; rlp.frequency.value = rlp2.frequency.value = 200; rlp.Q.value = rlp2.Q.value = 0.5;
    this.rollG = ctx.createGain(); this.rollG.gain.value = 0; this.rollLP = [rlp, rlp2];
    rl.connect(rlp); rlp.connect(rlp2); rlp2.connect(this.rollG); this.rollG.connect(out);
    // gantry servo whine and gear hum
    this.motorSaw = ctx.createOscillator(); this.motorSaw.type = 'sawtooth'; this.motorSaw.frequency.value = 90;
    const mlp = ctx.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 900;
    const mSawG = ctx.createGain(); mSawG.gain.value = 0.6;
    this.motorSin = ctx.createOscillator(); this.motorSin.frequency.value = 90 * 7.03;
    const mSinG = ctx.createGain(); mSinG.gain.value = 0.12;
    const mn = this.loop(white), mnG = ctx.createGain(); mnG.gain.value = 0.05;
    this.motorG = ctx.createGain(); this.motorG.gain.value = 0;
    this.motorSaw.connect(mlp); mlp.connect(mSawG); mSawG.connect(this.motorG);
    this.motorSin.connect(mSinG); mSinG.connect(this.motorG);
    mn.connect(mnG); mnG.connect(this.motorG);
    this.motorG.connect(out);
    this.motorSaw.start(); this.motorSin.start();
  }

  /** Called every frame with the game's ambient parameters. */
  updateAmbient() {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    const m = Math.max(0, Math.min(1, this.motor));
    const f = 90 + 260 * m;
    this.motorSaw.frequency.setTargetAtTime(f, t, 0.02);
    this.motorSin.frequency.setTargetAtTime(f * 7.03, t, 0.02);
    this.motorG.gain.setTargetAtTime(m * 0.09, t, 0.02);
    const r = Math.max(0, Math.min(1, this.roll));
    this.rollG.gain.setTargetAtTime(r * r * 1.6, t, 0.03);
    const cut = 90 + 230 * (1 - this.rollPitch);
    for (const l of this.rollLP) l.frequency.setTargetAtTime(cut, t, 0.05);
    this.scheduleMusic();
  }

  // ---------------- Music: slow electric piano in D whose melody is the hailstone sequence ----------------

  buildMusic() {
    const ctx = this.ctx;
    this.chords = [[50, 57, 61, 64, 66], [47, 54, 57, 61, 62], [43, 50, 54, 57, 59], [45, 52, 54, 59, 62]];
    this.roots = [38, 35, 31, 33];
    this.pent = [0, 2, 4, 7, 9];
    this.eighthDur = 60 / 72 / 2;
    this.eighth = -1;
    this.nextTick = ctx.currentTime + 0.1;
    this.mrng = new RNG(0x5EED);
    this.mnoise = this.noiseBuffer(1, 0x9A11);
    // pad: five voices, each a detuned pair, through a slowly breathing low-pass
    const padLP = ctx.createBiquadFilter(); padLP.type = 'lowpass'; padLP.frequency.value = 540; padLP.Q.value = 0.4;
    const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.06; lfoG.gain.value = 300; lfo.connect(lfoG); lfoG.connect(padLP.frequency); lfo.start();
    const padG = ctx.createGain(); padG.gain.value = 0; padG.gain.setTargetAtTime(0.028 * 0.9, ctx.currentTime, 2);
    padLP.connect(padG); padG.connect(this.musicIn);
    const wave = ctx.createPeriodicWave(new Float32Array([0, 0, 0]), new Float32Array([0, 1, 0.25]));
    this.pad = [];
    for (let k = 0; k < 5; k++) {
      const f = midiHz(this.chords[0][k]);
      const pair = [1.0016, 0.9984].map((d, side) => {
        const o = ctx.createOscillator(); o.setPeriodicWave(wave); o.frequency.value = f * d;
        const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (p) { p.pan.value = side ? 1 : -1; o.connect(p); p.connect(padLP); } else o.connect(padLP);
        o.start();
        return { o, d };
      });
      this.pad.push(pair);
    }
    this.bassWave = ctx.createPeriodicWave(new Float32Array([0, 0, 0, 0]), new Float32Array([0, 1, 0.35, 0.12]));
    this.bassSrc = null;
  }

  pushNote(idx) { this.queue.push(idx); if (this.queue.length > 32) this.queue.shift(); }

  scheduleMusic() {
    const ctx = this.ctx;
    if (ctx.currentTime > this.nextTick + 1) this.nextTick = ctx.currentTime + 0.05;   // after a suspend
    while (this.nextTick < ctx.currentTime + 0.15) {
      this.tick(this.nextTick);
      this.nextTick += this.eighthDur;
    }
  }

  tick(t) {
    const r = this.mrng;
    this.eighth++;
    const bar = Math.floor(this.eighth / 8), e = this.eighth % 8;
    const section = bar % 24;
    const drums = (section >= 4 && section < 16) || section >= 20;
    const ci = Math.floor(bar / 2) % 4;
    if (e === 0 && bar % 2 === 0) {
      for (let k = 0; k < 5; k++) for (const v of this.pad[k]) v.o.frequency.setTargetAtTime(midiHz(this.chords[ci][k]) * v.d, t, 0.35);
    }
    if (drums) {
      if (e === 0 || (e === 5 && r.chance(0.4))) this.bass(t, midiHz(this.roots[ci] + (e === 5 ? 7 : 0)), e === 0 ? 1 : 0.6);
      if (e === 0 || e === 4 || (e === 7 && r.chance(0.25))) this.kick(t);
      if (e === 2 || e === 6) this.rim(t);
      this.shaker(t, e % 2 === 1 ? 1 : 0.55);
    }
    const q = this.queue;
    if (q.length > 0) {
      if (q.length > 3) q.splice(0, q.length - 1);
      const i = Math.max(0, Math.min(13, q.shift()));
      this.ep(t, 62 + 12 * Math.floor(i / 5) + this.pent[i % 5], r.range(0.5, 0.7), r.range(-0.45, 0.45));
    } else if (e % 2 === 0 && r.chance(0.14)) {
      const c = this.chords[ci];
      this.ep(t, c[r.int(c.length)] + 12, r.range(0.28, 0.4), r.range(-0.45, 0.45));
    }
  }

  env(g, t, peak, attack, decayRate, dur) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0, t + attack, 1 / decayRate);
    g.gain.setValueAtTime(0, t + dur);
  }

  ep(t, midi, vel, pan) {
    if (!this.musicOn) return;
    const ctx = this.ctx, f = midiHz(midi), dur = 5;
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), modG = ctx.createGain();
    car.frequency.value = f; mod.frequency.value = f;
    modG.gain.setValueAtTime(f * 1.85, t); modG.gain.setTargetAtTime(f * 0.25, t, 0.2);
    mod.connect(modG); modG.connect(car.frequency);
    const g = ctx.createGain();
    this.env(g, t, vel * 0.16, 0.002, 1.3, dur);
    car.connect(g);
    const tine = ctx.createOscillator(), tg = ctx.createGain(); tine.frequency.value = f * 13.9;
    this.env(tg, t, vel * 0.16 * 0.1, 0.001, 40, 0.3);
    tine.connect(tg); tg.connect(g);
    let out = g;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    out.connect(this.musicIn);
    for (const o of [car, mod]) { o.start(t); o.stop(t + dur); }
    tine.start(t); tine.stop(t + 0.3);
  }

  bass(t, f, a) {
    const ctx = this.ctx;
    if (this.bassSrc) { try { this.bassSrc.g.gain.setTargetAtTime(0, t, 0.01); this.bassSrc.o.stop(t + 0.1); } catch (e) { /* already stopped */ } }
    const o = ctx.createOscillator(); o.setPeriodicWave(this.bassWave); o.frequency.value = f;
    const g = ctx.createGain(); this.env(g, t, a * 0.16, 0.005, 0.9, 4);
    o.connect(g); g.connect(this.musicIn); o.start(t); o.stop(t + 4);
    this.bassSrc = { o, g };
  }

  kick(t) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(118, t); o.frequency.setTargetAtTime(48, t, 1 / 30);
    this.env(g, t, 0.26, 0.001, 9, 0.5);
    o.connect(g); g.connect(this.musicIn); o.start(t); o.stop(t + 0.5);
  }

  rim(t) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(), ng = ctx.createGain();
    o.frequency.value = 1750;
    const n = ctx.createBufferSource(); n.buffer = this.mnoise; n.playbackRate.value = 1;
    const og = ctx.createGain(); og.gain.value = 0.6; ng.gain.value = 0.4;
    o.connect(og); og.connect(g); n.connect(ng); ng.connect(g);
    this.env(g, t, 0.045, 0.001, 55, 0.2);
    let out = g;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = 0.15; g.connect(p); out = p; }
    out.connect(this.musicIn);
    o.start(t); o.stop(t + 0.2); n.start(t, Math.random() * 0.5); n.stop(t + 0.2);
  }

  shaker(t, a) {
    const ctx = this.ctx, n = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = this.mnoise; hp.type = 'highpass'; hp.frequency.value = 4000;
    n.connect(hp); hp.connect(g);
    this.env(g, t, a * 0.035 * 1.4, 0.003, 45, 0.2);
    let out = g;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = -0.15; g.connect(p); out = p; }
    out.connect(this.musicIn);
    n.start(t, Math.random() * 0.5); n.stop(t + 0.2);
  }

  // ---------------- One-shots ----------------

  /** Plays a one-shot. Names with variants pick one at random. */
  play(name, volume = 1, pan = 0, distance = 3, jitter = 0.04) {
    if (!this.running) return;
    let key = name;
    const nv = this.variants[name];
    if (nv) key = `${name}_${Math.floor(Math.random() * nv)}`;
    const buf = this.buffers[key];
    if (!buf) return;
    const v = Math.max(0, Math.min(1.4, volume * this.sfxLevel));
    if (v <= 0.004 || this.active >= 28) return;
    const ctx = this.ctx;
    const s = ctx.createBufferSource(); s.buffer = buf;
    s.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.value = Math.max(2500, 18000 / (1 + Math.max(0, distance - 2) * 0.12));
    const g = ctx.createGain(); g.gain.value = v;
    s.connect(lp); lp.connect(g);
    let out = g;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); out = p; }
    out.connect(this.sfx);
    this.active++;
    s.onended = () => { this.active--; };
    s.start();
  }

  make(dur, gen) {
    const sr = this.sr, frames = Math.floor(dur * sr);
    const b = this.ctx.createBuffer(2, frames, sr);
    const L = b.getChannelData(0), R = b.getChannelData(1);
    let peak = 0;
    for (let i = 0; i < frames; i++) {
      const o = gen(i / sr);
      L[i] = o[0]; R[i] = o[1];
      const a = Math.max(Math.abs(o[0]), Math.abs(o[1])); if (a > peak) peak = a;
    }
    if (peak > 0.9) { const g = 0.9 / peak; for (let i = 0; i < frames; i++) { L[i] *= g; R[i] *= g; } }
    const fade = Math.min(frames, Math.floor(0.006 * sr));
    for (let k = 0; k < fade; k++) { const g = k / fade; L[frames - 1 - k] *= g; R[frames - 1 - k] *= g; }
    return b;
  }

  bufferJobs() {
    const jobs = [], fsr = this.sr, B = this.buffers;
    const set = (name, count, gen) => { this.variants[name] = count; for (let i = 0; i < count; i++) jobs.push(() => { B[`${name}_${i}`] = gen(i); }); };
    for (let b = 0; b < BUCKETS; b++) {
      set(`bounce_${b}`, 4, (v) => {
        const r = new RNG(1000 + b * 10 + v), n = new Noise32(77 + b * 13 + v * 101);
        const rc = 0.1 + 0.09 * b;
        const fBall = 2600 * Math.pow(0.1 / rc, 0.85) * r.range(0.93, 1.07);
        const fThump = (150 - 14 * b) * r.range(0.9, 1.1);
        const modes = [[r.range(280, 340), 30, 0.22], [r.range(480, 560), 45, 0.14], [r.range(820, 950), 70, 0.08], [r.range(1500, 1800), 110, 0.04]];
        const bodyW = 0.25 + 0.15 * b;
        let ph = 0, hp = 0, lp = 0; const mph = [0, 0, 0, 0];
        return this.make(0.45, (t) => {
          const x = n.next();
          hp += (x - hp) * 0.25;
          const click = (x - hp) * Math.exp(-t * 1600) * 0.7;
          lp += (x - lp) * 0.05;
          const slapN = lp * Math.exp(-t * 180) * 0.8 * bodyW;
          ph += fThump * (1 + 0.5 * Math.exp(-t * 45)) / fsr;
          const thump = Math.sin(TAU * ph) * Math.exp(-t * 24) * bodyW * 1.2;
          const ring = Math.sin(TAU * fBall * t) * Math.exp(-t * (95 - 9 * b)) * 0.32 + Math.sin(TAU * fBall * 2.41 * t) * Math.exp(-t * 190) * 0.1;
          let board = 0;
          for (let k = 0; k < 4; k++) { const m = modes[k]; mph[k] += m[0] / fsr; board += Math.sin(TAU * mph[k]) * Math.exp(-t * m[1]) * m[2]; }
          const s = click + slapN + thump + ring + board * (0.6 + 0.2 * b);
          return [s, s * 0.96 + board * 0.04];
        });
      });
      set(`clack_${b}`, 3, (v) => {
        const r = new RNG(5000 + b * 10 + v), n = new Noise32(3 + b * 7 + v * 31);
        const rc = 0.1 + 0.09 * b;
        const f = 3900 * Math.pow(0.1 / rc, 0.55) * r.range(0.94, 1.06);
        let hp = 0;
        return this.make(0.2, (t) => {
          const x = n.next();
          hp += (x - hp) * 0.35;
          const s = Math.sin(TAU * f * t) * Math.exp(-t * 260) * 0.55 + Math.sin(TAU * f * 1.53 * t) * Math.exp(-t * 330) * 0.25
            + Math.sin(TAU * f * 0.31 * t) * Math.exp(-t * 70) * 0.18 * (1 + b * 0.3) + (x - hp) * Math.exp(-t * 2600) * 0.7;
          return [s, s];
        });
      });
      const base = 1300 * Math.pow(0.1 / (0.1 + 0.09 * b), 0.5);
      jobs.push(() => {
        const n = new Noise32(91 + b), rs = new Reso(); let ph = 0;
        B[`pop_even_${b}`] = this.make(0.22, (t) => {
          ph += base * (1.25 - 0.45 * Math.min(1, t / 0.08)) / fsr;
          const s = Math.sin(TAU * ph) * Math.exp(-t * 32) * 0.45 + rs.run(n.next(), base * 1.8, 6, fsr) * Math.exp(-t * 60) * 1.6;
          return [s, s];
        });
      });
      jobs.push(() => {
        const n = new Noise32(191 + b), rs = new Reso(); let ph = 0, lp = 0;
        B[`pop_odd_${b}`] = this.make(0.42, (t) => {
          const rise = Math.min(1, t / 0.2);
          ph += base * (0.25 + 0.6 * rise * rise) / fsr;
          const swell = Math.sin(Math.PI * Math.min(1, t / 0.24));
          const tone = Math.sin(TAU * ph) * swell * Math.exp(-Math.max(0, t - 0.24) * 25) * 0.4;
          lp += (n.next() - lp) * (0.02 + 0.2 * rise);
          const whoosh = lp * swell * 0.9;
          const pt = t - 0.22;
          const pop = pt > 0 ? rs.run(n.next(), base * 2.2, 5, fsr) * Math.exp(-pt * 70) * 2.2 : 0;
          const s = tone + whoosh + pop;
          return [s * 0.95, s];
        });
      });
    }
    set('glass', 4, (v) => {
      const r = new RNG(900 + v), n = new Noise32(17 + v);
      const modes = [[r.range(85, 105), 10, 0.4], [r.range(180, 210), 13, 0.3], [r.range(330, 380), 18, 0.2],
        [r.range(610, 680), 26, 0.12], [r.range(1100, 1250), 40, 0.07], [r.range(2000, 2300), 70, 0.04]];
      let hp = 0;
      return this.make(0.7, (t) => {
        let s = 0;
        for (const m of modes) s += Math.sin(TAU * m[0] * t) * Math.exp(-t * m[1]) * m[2];
        const x = n.next();
        hp += (x - hp) * 0.3;
        s += (x - hp) * Math.exp(-t * 900) * 0.5;
        s += x * Math.exp(-t * 30) * 0.03 * (Math.sin(TAU * 38 * t) > 0.6 ? 1 : 0);
        return [s, s * 0.97];
      });
    });
    jobs.push(() => {
      const notes = [[587.33, 0], [880, 0.16], [1174.66, 0.32]];
      const partials = [[1, 1.0, 0.5], [2.76, 0.5, 1.2], [5.40, 0.3, 2.4], [8.93, 0.15, 4], [0.5, 0.18, 0.9]];
      const pans = [-0.3, 0.3, 0];
      B.one = this.make(4.5, (t) => {
        let l = 0, rr = 0;
        for (let k = 0; k < 3; k++) {
          const [f, t0] = notes[k];
          if (t < t0) continue;
          const dt = t - t0;
          let s = 0;
          for (const p of partials) s += Math.sin(TAU * f * p[0] * dt) * p[1] * Math.exp(-dt * p[2]);
          s *= Math.min(1, dt * 800) * 0.35;
          l += s * (1 - pans[k]); rr += s * (1 + pans[k]);
        }
        return [l, rr];
      });
    });
    jobs.push(() => {
      const n = new Noise32(4242), rs = new Reso(), rs2 = new Reso();
      B.drop = this.make(0.5, (t) => {
        const x = n.next();
        let s = rs.run(x, 2400, 8, fsr) * Math.exp(-t * 250) * 2.5;
        const t2 = t - 0.035;
        if (t2 > 0) s += rs2.run(x, 1500, 6, fsr) * Math.exp(-t2 * 300) * 2;
        s += Math.sin(TAU * 190 * t) * Math.exp(-t * 60) * 0.35;
        s += x * 0.22 * Math.exp(-t * 7) * Math.min(1, t * 40);
        return [s, s];
      });
    });
    jobs.push(() => {
      const n = new Noise32(999); let lp = 0;
      B.clear = this.make(1.6, (t) => {
        const e = Math.sin(Math.PI * Math.min(1, t / 1.6));
        lp += (n.next() - lp) * (0.02 + 0.12 * e);
        let s = lp * e * 1.4;
        if (t < 0.12) s += Math.sin(TAU * 70 * t) * Math.exp(-t * 25) * 0.6;
        return [s, s * 0.9];
      });
    });
    jobs.push(() => {
      const n = new Noise32(5);
      B.tick = this.make(0.03, (t) => { const s = Math.sin(TAU * 3200 * t) * Math.exp(-t * 500) * 0.35 + n.next() * Math.exp(-t * 1500) * 0.2; return [s, s]; });
    });
    jobs.push(() => {
      const n = new Noise32(77);
      B.gantry_stop = this.make(0.25, (t) => {
        const s = Math.sin(TAU * 140 * t) * Math.exp(-t * 40) * 0.4 + n.next() * Math.exp(-t * 120) * 0.15 + Math.sin(TAU * 2900 * t) * Math.exp(-t * 90) * 0.06;
        return [s, s];
      });
    });
    return jobs;
  }
}
