// WebAudio port of Audio.swift. Every one-shot is synthesised into an AudioBuffer when audio unlocks;
// the ambience and the music run in an AudioWorklet (worklet.js). Music goes through a light delay and a
// plate; one-shots through a short slap-back and a small outdoor room.
import { RNG, smoothstep, mixf } from './util.js';

const TAU = Math.PI * 2;

export class Noise32 {
  constructor(s) { this.s = (s >>> 0) || 1; }
  next() {
    let s = this.s;
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    this.s = s;
    return s / 2147483648 - 1;
  }
}
export const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
export class Reso {
  constructor() { this.y1 = 0; this.y2 = 0; }
  run(x, f, q, sr) {
    const w = TAU * Math.min(f, sr * 0.45) / sr;
    const r = Math.max(0, 1 - w / (2 * q));
    const y = x * (1 - r) * 2 * Math.sin(w) + 2 * r * Math.cos(w) * this.y1 - r * r * this.y2;
    this.y2 = this.y1; this.y1 = y;
    return y;
  }
}
export function equalPan(p) { const a = (Math.max(-1, Math.min(1, p)) + 1) * Math.PI / 4; return [Math.cos(a) * 1.414, Math.sin(a) * 1.414]; }
export class Voice {
  constructor(seed = 0x5EED) { this.ph = 0; this.r1 = new Reso(); this.r2 = new Reso(); this.r3 = new Reso(); this.n = new Noise32(seed); this.lp = 0; }
  run(f0, f1, f2, f3, breath, sr) {
    this.ph += f0 / sr; if (this.ph > 1) this.ph -= 1;
    const open = 0.6, ph = this.ph;
    const g = ph < open ? 0.5 * (1 - Math.cos(Math.PI * ph / open)) : Math.max(0, Math.cos(Math.PI * (ph - open) / (2 * (1 - open))));
    const src = (g - 0.45) + this.n.next() * breath;
    this.lp += (src - this.lp) * 0.6;
    return this.r1.run(this.lp, f1, 7, sr) + this.r2.run(this.lp, f2, 10, sr) * 0.55 + this.r3.run(this.lp, f3, 14, sr) * 0.25;
  }
}

export class AudioSystem {
  static voicePitch = [360, 430, 390, 300];

  constructor(muted = false) {
    this.muted = muted;
    this.running = false;
    this.ctx = null;
    this.buffers = {};
    this.variants = {};
    this._mood = 'title';
    this._musicOn = 1;
    this.node = null;
  }

  /** Must be called from inside a user gesture (iOS). */
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC({ latencyHint: 'interactive' });
    ctx.resume();
    // a silent blip to fully unlock iOS
    const b = ctx.createBuffer(1, 1, ctx.sampleRate), s = ctx.createBufferSource();
    s.buffer = b; s.connect(ctx.destination); s.start(0);
    this.sr = ctx.sampleRate;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);
    // one-shot bus: dry + slap-back + small room
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    const slap = ctx.createDelay(1); slap.delayTime.value = 0.085;
    const slapFb = ctx.createGain(); slapFb.gain.value = 0.12;
    const slapLp = ctx.createBiquadFilter(); slapLp.type = 'lowpass'; slapLp.frequency.value = 4000;
    const slapWet = ctx.createGain(); slapWet.gain.value = 0.14;
    this.sfxBus.connect(slap); slap.connect(slapLp); slapLp.connect(slapFb); slapFb.connect(slap); slapLp.connect(slapWet); slapWet.connect(this.master);
    const yard = ctx.createConvolver(); yard.buffer = this.impulse(0.7, 3.2, 11);
    const yardWet = ctx.createGain(); yardWet.gain.value = 0.12;
    this.sfxBus.connect(yard); yard.connect(yardWet); yardWet.connect(this.master);
    // music bus: dry + delay + plate
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.master);
    const md = ctx.createDelay(2); md.delayTime.value = 60 / 118 * 0.75;
    const mfb = ctx.createGain(); mfb.gain.value = 0.2;
    const mlp = ctx.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 3500;
    const mwet = ctx.createGain(); mwet.gain.value = 0.11;
    this.musicBus.connect(md); md.connect(mlp); mlp.connect(mfb); mfb.connect(md); mlp.connect(mwet); mwet.connect(this.master);
    const plate = ctx.createConvolver(); plate.buffer = this.impulse(1.6, 2.4, 23);
    const pwet = ctx.createGain(); pwet.gain.value = 0.16;
    this.musicBus.connect(plate); plate.connect(pwet); pwet.connect(this.master);
    this.ambBus = ctx.createGain();
    this.ambBus.connect(this.master);

    // build the one-shots off the gesture's critical path
    setTimeout(() => {
      try { this.buildBuffers(); this.running = true; } catch (e) { console.warn('ButtsUp audio buffers failed', e); }
    }, 0);
    if (ctx.audioWorklet) {
      ctx.audioWorklet.addModule(new URL('./worklet.js', import.meta.url)).then(() => {
        const node = new AudioWorkletNode(ctx, 'buttsup-synth', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 2] });
        node.connect(this.musicBus, 0);
        node.connect(this.ambBus, 1);
        this.node = node;
        this.sendMusic();
      }).catch((e) => console.warn('ButtsUp worklet unavailable', e));
    }
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else this.ctx.resume();
    });
  }

  impulse(dur, decay, seed) {
    const n = Math.floor(dur * this.sr), b = this.ctx.createBuffer(2, n, this.sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c), r = new Noise32(seed + c * 7);
      let lp = 0;
      for (let i = 0; i < n; i++) { lp += (r.next() - lp) * 0.5; d[i] = lp * Math.pow(1 - i / n, decay) * 0.6; }
    }
    return b;
  }

  set mood(m) { if (this._mood !== m) { this._mood = m; this.sendMusic(); } }
  get mood() { return this._mood; }
  set musicOn(v) { this._musicOn = v ? 1 : 0; this.sendMusic(); }
  sendMusic() { if (this.node) this.node.port.postMessage({ mood: this._mood, on: this._musicOn }); }

  /** Plays a one-shot. Names with variants pick one at random. */
  play(name, { volume = 1, pan = 0, distance = 3, jitter = 0.04, rate = 1 } = {}) {
    if (!this.running || this.muted || !this.ctx) return;
    let key = name;
    if (this.variants[name]) key = `${name}_${Math.floor(Math.random() * this.variants[name])}`;
    const buf = this.buffers[key];
    if (!buf) return;
    const v = Math.max(0, Math.min(1.5, volume));
    if (v <= 0.004) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.value = Math.max(2200, 18000 / (1 + Math.max(0, distance - 3) * 0.1));
    const g = ctx.createGain(); g.gain.value = v;
    let out = g;
    src.connect(lp); lp.connect(g);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); out = p; }
    out.connect(this.sfxBus);
    src.start();
  }

  // MARK: synthesis
  make(dur, norm, gen) {
    const sr = this.sr, frames = Math.floor(dur * sr);
    const b = this.ctx.createBuffer(2, frames, sr);
    const L = b.getChannelData(0), R = b.getChannelData(1);
    let peak = 0;
    for (let i = 0; i < frames; i++) {
      const [l, r] = gen(i / sr);
      L[i] = Number.isFinite(l) ? l : 0; R[i] = Number.isFinite(r) ? r : 0;
      peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    }
    const want = norm ?? Math.min(0.9, peak);
    if (peak > 0) { const g = want / peak; for (let i = 0; i < frames; i++) { L[i] *= g; R[i] *= g; } }
    const fade = Math.min(frames, Math.floor(0.006 * sr));
    for (let k = 0; k < fade; k++) { const g = k / fade; L[frames - 1 - k] *= g; R[frames - 1 - k] *= g; }
    return b;
  }
  set(name, count, gen) { this.variants[name] = count; for (let i = 0; i < count; i++) this.buffers[`${name}_${i}`] = gen(i); }

  shout(dur, f0, seed, vowels, pitch, amp, fric = null, norm = 0.8) {
    const v = new Voice(seed), nz = new Noise32(seed + 99), fr = new Reso(), sr = this.sr, D = dur;
    let jit = 0;
    return this.make(dur, norm, (t) => {
      const u = t / D;
      let k = 0;
      while (k < vowels.length - 2 && vowels[k + 1][0] < u) k++;
      const a = vowels[k], b = vowels[Math.min(k + 1, vowels.length - 1)];
      const w = smoothstep(a[0], Math.max(a[0] + 0.001, b[0]), u);
      jit += (nz.next() * 0.04 - jit) * 0.002;
      const f = f0 * pitch(u) * (1 + jit);
      let s = v.run(f, mixf(a[1], b[1], w), mixf(a[2], b[2], w), mixf(a[3], b[3], w), 0.12, sr) * amp(u);
      if (fric) s += fr.run(nz.next(), 3800, 3, sr) * fric(u) * 0.8;
      return [s, s];
    });
  }

  buildBuffers() {
    const sr = this.sr, E = Math.exp, S = Math.sin;
    this.set('bounce', 4, (v) => {
      const r = new RNG(100 + v), n = new Noise32(7 + v * 13), body = new Reso();
      let hp = 0;
      const f = r.range(260, 320), f2 = r.range(1100, 1400);
      return this.make(0.22, null, (t) => {
        const x = n.next(); hp += (x - hp) * 0.3;
        const tick = (x - hp) * E(-t * 900) * 0.5;
        const pok = S(TAU * f * (1 + 0.3 * E(-t * 60)) * t) * E(-t * 38) * 0.8;
        const shell = body.run(x, f2, 6, sr) * E(-t * 70) * 1.2;
        const s = tick + pok + shell; return [s, s];
      });
    });
    this.set('wall', 4, (v) => {
      const r = new RNG(200 + v), n = new Noise32(31 + v * 7), bp = new Reso();
      let hp = 0;
      const f = r.range(330, 390), ping = r.range(1400, 1700);
      return this.make(0.3, null, (t) => {
        const x = n.next(); hp += (x - hp) * 0.2;
        const s = (x - hp) * E(-t * 600) * 0.9 + S(TAU * f * t) * E(-t * 30) * 0.7 + bp.run(x, ping, 9, sr) * E(-t * 45) * 1.4 + S(TAU * 90 * t) * E(-t * 40) * 0.35;
        return [s, s];
      });
    });
    this.set('catch', 3, (v) => {
      const n = new Noise32(55 + v), r1 = new Reso(), r2 = new Reso(), rr = new RNG(300 + v);
      const f1 = rr.range(600, 800);
      return this.make(0.16, null, (t) => {
        const x = n.next();
        const s = r1.run(x, f1, 2.5, sr) * E(-t * 60) * 2.2 + r2.run(x, 220, 2, sr) * E(-t * 35) * 1.5 + S(TAU * 150 * t) * E(-t * 40) * 0.3;
        return [s, s];
      });
    });
    this.set('throw', 3, (v) => {
      const n = new Noise32(77 + v), bp = new Reso(), d = 0.26;
      return this.make(d, null, (t) => {
        const u = t / d;
        const s = bp.run(n.next(), 500 + 1600 * u, 3, sr) * S(Math.PI * u) * S(Math.PI * u);
        return [s * 0.9, s];
      });
    });
    this.set('smack', 3, (v) => {
      const n = new Noise32(900 + v * 5), r1 = new Reso(), r2 = new Reso(), rr = new RNG(400 + v);
      let hp = 0;
      const fs = rr.range(900, 1300);
      return this.make(0.5, null, (t) => {
        const x = n.next(); hp += (x - hp) * 0.15;
        const s = (x - hp) * E(-t * 140) * 1.4 + r1.run(x, fs, 2, sr) * E(-t * 45) * 2.5
          + S(TAU * (110 + 60 * E(-t * 30)) * t) * E(-t * 14) * 0.9 + S(TAU * 70 * t) * S(TAU * 9 * t) * E(-t * 8) * 0.25
          + r2.run(x, 180, 1.5, sr) * E(-t * 20) * 1.2;
        return [s, s * 0.97];
      });
    });
    AudioSystem.voicePitch.forEach((f0, k) => {
      const s = 1000 + k * 17;
      this.buffers[`ow${k}_0`] = this.shout(0.5, f0, s, [[0, 1000, 1500, 3200], [0.35, 950, 1400, 3100], [0.8, 450, 950, 2900], [1, 420, 900, 2900]],
        (u) => 1.25 - 0.45 * u, (u) => Math.min(1, u * 25) * (u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3));
      this.buffers[`ow${k}_1`] = this.shout(0.34, f0 * 0.92, s + 1, [[0, 450, 1000, 2900], [0.5, 520, 1100, 2900], [1, 480, 1000, 2900]],
        (u) => 1.1 - 0.25 * u, (u) => Math.min(1, u * 20) * (u < 0.55 ? 1 : Math.max(0, 1 - (u - 0.55) / 0.3)),
        (u) => u > 0.6 ? S(Math.PI * Math.min(1, (u - 0.6) / 0.4)) * 0.35 : 0);
      this.buffers[`ow${k}_2`] = this.shout(0.75, f0, s + 2, [[0, 380, 2900, 3500], [0.2, 900, 1600, 3100], [0.5, 1000, 1400, 3000], [0.72, 450, 950, 2900], [1, 420, 900, 2900]],
        (u) => 1.1 + 0.35 * S(Math.PI * Math.min(1, u * 1.4)) - 0.2 * u, (u) => Math.min(1, u * 18) * (u < 0.78 ? 1 : 0),
        (u) => u > 0.78 ? E(-(u - 0.78) * 14) : 0);
      this.variants[`ow${k}`] = 3;
      this.buffers[`aww${k}`] = this.shout(0.7, f0 * 0.95, s + 3, [[0, 700, 1150, 2900], [0.6, 750, 1100, 2900], [1, 650, 1000, 2800]],
        (u) => 1.15 - 0.4 * u, (u) => Math.min(1, u * 12) * (1 - u * 0.8), null, 0.6);
      this.buffers[`yes${k}`] = this.shout(0.45, f0 * 1.1, s + 4, [[0, 350, 2700, 3400], [0.25, 650, 2000, 3000], [0.7, 700, 1800, 3000], [1, 600, 1700, 3000]],
        (u) => 0.95 + 0.4 * u, (u) => Math.min(1, u * 14) * (u < 0.75 ? 1 : Math.max(0, 1 - (u - 0.75) / 0.25)),
        (u) => u > 0.72 ? S(Math.PI * Math.min(1, (u - 0.72) / 0.28)) * 0.4 : 0, 0.65);
    });
    // the other kids going "OOOOOH!"
    {
      const vs = [0, 1, 2, 3, 4].map((i) => new Voice(3000 + i));
      const f0s = [300, 360, 420, 330, 390], dly = [0, 0.04, 0.09, 0.02, 0.12], pans = [-0.6, 0.5, -0.2, 0.3, 0.8].map(equalPan);
      const D = 1.4;
      this.buffers.ooh = this.make(D, 0.75, (t) => {
        let l = 0, r = 0;
        for (let i = 0; i < 5; i++) {
          const tt = t - dly[i];
          if (tt <= 0) continue;
          const u = tt / (D - dly[i]);
          const p = 1 + 0.5 * S(Math.PI * Math.min(1, u * 1.1)) - 0.3 * u;
          const s = vs[i].run(f0s[i] * p, mixf(600, 420, u), mixf(1000, 850, u), 2800, 0.15, sr) * Math.min(1, tt * 10) * Math.max(0, 1 - u * u);
          l += s * pans[i][0]; r += s * pans[i][1];
        }
        return [l, r];
      });
    }
    {
      const vs = [0, 1, 2].map((i) => new Voice(3100 + i));
      const f0s = [380, 450, 330], rates = [7.5, 6.8, 8.2], pans = [-0.5, 0.5, 0].map(equalPan);
      this.buffers.laugh = this.make(1.1, 0.6, (t) => {
        let l = 0, r = 0;
        for (let i = 0; i < 3; i++) {
          const ph = t * rates[i] - Math.floor(t * rates[i]);
          const pulse = ph < 0.55 ? S(Math.PI * ph / 0.55) : 0;
          const s = vs[i].run(f0s[i] * (1.1 - 0.2 * t), 950, 1500, 3000, 0.35, sr) * pulse * (1 - t * 0.8);
          l += s * pans[i][0]; r += s * pans[i][1];
        }
        return [l, r];
      });
    }
    {
      const notes = [[0, 0.28, 58], [0.3, 0.28, 57], [0.6, 0.9, 56]];
      let ph = 0, lp = 0, vib = 0;
      this.buffers.letter = this.make(1.6, 0.7, (t) => {
        let f = 0, a = 0;
        for (const [t0, d, m] of notes) {
          if (t >= t0 && t < t0 + d + 0.05) {
            const u = (t - t0) / d;
            f = midiHz(m - (t0 > 0.5 ? 0.6 * Math.max(0, u - 0.3) : 0));
            a = Math.min(1, (t - t0) * 30) * (u < 1 ? 1 : Math.max(0, 1 - (u - 1) * 20));
          }
        }
        vib += (t > 0.8 ? 5.5 : 0) / sr;
        ph += f * (1 + 0.02 * S(TAU * vib)) / sr; if (ph > 1) ph -= 1;
        lp += (ph * 2 - 1 - lp) * (0.05 + 0.1 * a);
        const s = lp * a; return [s, s];
      });
    }
    this.buffers.safe = this.make(0.9, 0.55, (t) => {
      let s = 0;
      for (const [t0, f] of [[0, 1046.5], [0.12, 1568]]) {
        if (t < t0) continue;
        const d = t - t0;
        s += (S(TAU * f * d) + 0.4 * S(TAU * f * 2.76 * d) * E(-d * 8)) * E(-d * 4) * Math.min(1, d * 600);
      }
      return [s, s];
    });
    {
      let ph = 0, lp = 0, wph = 0;
      this.buffers.buttsup = this.make(1.8, 0.75, (t) => {
        const f = t < 0.25 ? midiHz(41) : midiHz(34 + 2 * E(-(t - 0.25) * 6));
        ph += f / sr; if (ph > 1) ph -= 1;
        const env = t < 0.2 ? Math.min(1, t * 30) : (t < 0.27 ? 0.2 : Math.min(1, (t - 0.27) * 20) * Math.max(0, 1 - (t - 0.3) / 1.2));
        lp += (ph * 2 - 1 - lp) * (0.04 + 0.06 * env);
        let s = lp * env * 1.3;
        if (t > 0.6) {
          const u = Math.min(1, (t - 0.6) / 0.9);
          wph += (600 + 1800 * u * u) / sr; if (wph > 1) wph -= 1;
          s += S(TAU * wph) * 0.35 * S(Math.PI * u);
        }
        return [s, s];
      });
    }
    {
      let ph = 0;
      this.buffers.slide = this.make(0.7, 0.45, (t) => {
        const u = t / 0.7;
        ph += (2200 - 1500 * u) / sr; if (ph > 1) ph -= 1;
        const s = S(TAU * ph) * S(Math.PI * u); return [s, s];
      });
    }
    {
      const n = new Noise32(12);
      let ph = 0;
      this.buffers.whistle = this.make(0.7, 0.5, (t) => {
        const trill = 0.65 + 0.35 * S(TAU * 32 * t);
        ph += 2900 * (1 + 0.015 * S(TAU * 32 * t)) / sr; if (ph > 1) ph -= 1;
        const env = Math.min(1, t * 40) * (t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.15));
        const s = (S(TAU * ph) * trill + n.next() * 0.12) * env; return [s, s];
      });
    }
    {
      const partials = [[1, 1], [2.32, 0.6], [4.25, 0.4], [6.63, 0.25], [9.38, 0.15]], f = 820;
      this.buffers.bell = this.make(2.4, 0.55, (t) => {
        const hitPh = t * 18 - Math.floor(t * 18);
        const ring = t < 1.7 ? 1 : Math.max(0, 1 - (t - 1.7) / 0.7);
        let s = 0;
        for (const p of partials) s += S(TAU * f * p[0] * t) * p[1];
        s *= (0.55 + 0.45 * E(-hitPh * 10)) * ring * Math.min(1, t * 50);
        return [s, s];
      });
    }
    this.set('step', 4, (v) => {
      const n = new Noise32(600 + v), bp = new Reso();
      return this.make(0.08, null, (t) => {
        const s = bp.run(n.next(), 1800 + v * 200, 1.5, sr) * E(-t * 70) + S(TAU * 120 * t) * E(-t * 60) * 0.15; return [s, s];
      });
    });
    {
      const n = new Noise32(88), bp = new Reso();
      this.buffers.tap = this.make(0.15, 0.7, (t) => { const s = bp.run(n.next(), 900, 2, sr) * E(-t * 70) + S(TAU * 160 * t) * E(-t * 50) * 0.3; return [s, s]; });
    }
    {
      const n = new Noise32(5);
      this.buffers.tick = this.make(0.03, 0.4, (t) => { const s = S(TAU * 3200 * t) * E(-t * 500) * 0.35 + n.next() * E(-t * 1500) * 0.2; return [s, s]; });
    }
    this.buffers.notch = this.make(0.05, 0.3, (t) => { const s = S(TAU * (1400 + 6000 * t) * t) * E(-t * 60); return [s, s]; });
    {
      let ph = 0;
      this.buffers.boing = this.make(0.55, 0.5, (t) => {
        ph += (180 + 90 * S(TAU * 14 * t) * E(-t * 4)) / sr; if (ph > 1) ph -= 1;
        const s = S(TAU * ph) * E(-t * 6) * Math.min(1, t * 200); return [s, s];
      });
    }
  }
}
