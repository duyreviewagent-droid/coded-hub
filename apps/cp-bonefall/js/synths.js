// DSP helpers, the ambience synth (wind, fall rush, gulls, lava rumble) and the 124 BPM score.
// Used inside an AudioWorklet (worklet.js) or, as a fallback, from a ScriptProcessor on the main thread.
import { RNG } from './util.js';

export function softClip(x) {
  const c = x < -3 ? -3 : x > 3 ? 3 : x;
  return c * (27 + c * c) / (27 + 9 * c * c);
}

export class Noise32 {
  constructor(s) { this.s = s >>> 0 || 1; }
  next() {
    let s = this.s;
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    this.s = s;
    return s / 2147483648 - 1;
  }
}

export const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/// Two-pole resonator (band-pass-ish). Output is roughly unity at the centre frequency.
export class Reso {
  constructor() { this.y1 = 0; this.y2 = 0; }
  run(x, f, q, sr) {
    const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr;
    const r = Math.max(0, 1 - w / (2 * q));
    const y = x * (1 - r) * 2 * Math.sin(w) + 2 * r * Math.cos(w) * this.y1 - r * r * this.y2;
    this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

export function equalPan(p) {
  const a = (Math.max(-1, Math.min(1, p)) + 1) * Math.PI / 4;
  return [Math.cos(a) * 1.414, Math.sin(a) * 1.414];
}

/// A voice: a buzzy glottal source through three formant resonators.
export class Voice {
  constructor() { this.ph = 0; this.r1 = new Reso(); this.r2 = new Reso(); this.r3 = new Reso(); this.n = new Noise32(0x5EED); this.lp = 0; }
  run(f0, f1, f2, f3, breath, sr) {
    this.ph += f0 / sr;
    if (this.ph > 1) this.ph -= 1;
    const ph = this.ph, open = 0.6;
    const g = ph < open ? 0.5 * (1 - Math.cos(Math.PI * ph / open)) : Math.max(0, Math.cos(Math.PI * (ph - open) / (2 * (1 - open))));
    const src = (g - 0.45) + this.n.next() * breath;
    this.lp += (src - this.lp) * 0.6;
    return this.r1.run(this.lp, f1, 7, sr) * 1.0 + this.r2.run(this.lp, f2, 10, sr) * 0.55 + this.r3.run(this.lp, f3, 14, sr) * 0.25;
  }
}

// ---------------------------------------------------------------- ambience

export class AmbientSynth {
  constructor(sr) {
    this.sr = sr;
    this.master = 1; this.rush = 0; this.gulls = false; this.rumble = false;
    this.sM = 0; this.sRush = 0;
    this.n = new Noise32(0xA11CE); this.n2 = new Noise32(0xB0B); this.n3 = new Noise32(0xC0FFEE);
    this.windL = 0; this.windR = 0; this.gust = 0.5; this.gustT = 0; this.gustPh = 0.5;
    this.whis1 = new Reso(); this.whis2 = new Reso(); this.rushHP = 0; this.rushLP = 0; this.rushLPR = 0;
    this.rng = new RNG(0xB1BD);
    this.gullT = 4; this.gullLeft = 0; this.gullCallT = 0; this.gullPh = 0; this.gullPan = 0; this.gullAmp = 0; this.gullGap = 0;
    this.gullF = new Reso();
    this.rumLP = 0; this.rumLP2 = 0;
  }
  render(frames, L, R) {
    const tp = 2 * Math.PI, sr = this.sr, inv = 1 / sr;
    const tM = this.master, tR = this.rush;
    const n = this.n, n2 = this.n2, n3 = this.n3, rng = this.rng;
    for (let i = 0; i < frames; i++) {
      this.sM += (tM - this.sM) * 0.0002;
      this.sRush += (tR - this.sRush) * 0.0006;
      this.gustT -= inv;
      if (this.gustT <= 0) { this.gustT = rng.range(2, 7); this.gust = rng.range(0.2, 1); }
      this.gustPh += (this.gust - this.gustPh) * 0.00004;
      const gp = this.gustPh;
      this.windL = this.windL * 0.996 + n.next() * 0.02;
      this.windR = this.windR * 0.996 + n2.next() * 0.02;
      const x = n3.next();
      let l = this.windL * (0.1 + 0.14 * gp);
      let r = this.windR * (0.1 + 0.14 * gp);
      l += this.whis1.run(x, 700 + 300 * gp, 25, sr) * 0.02 * gp * gp;
      r += this.whis2.run(x, 1040 + 200 * gp, 25, sr) * 0.012 * gp * gp;
      const sRush = this.sRush;
      if (sRush > 0.002) {
        const y = n.next();
        this.rushHP += (y - this.rushHP) * (0.02 + sRush * 0.05);
        const hp = y - this.rushHP;
        this.rushLP += (hp - this.rushLP) * (0.15 + sRush * 0.5);
        const y2 = n2.next();
        this.rushLPR += (y2 - this.rushLPR) * (0.15 + sRush * 0.5);
        const flutter = 1 + 0.25 * Math.sin(tp * gp * 7 + this.rushLP);
        l += this.rushLP * sRush * sRush * 0.5 * flutter;
        r += this.rushLPR * sRush * sRush * 0.35 * flutter;
      }
      if (this.gulls) {
        this.gullT -= inv;
        if (this.gullT <= 0 && this.gullLeft === 0) {
          this.gullLeft = 2 + rng.int(4); this.gullPan = rng.range(-0.8, 0.8); this.gullAmp = rng.range(0.01, 0.03);
          this.gullT = rng.range(4, 12); this.gullCallT = 0; this.gullGap = 0;
        }
        if (this.gullLeft > 0) {
          if (this.gullGap > 0) this.gullGap -= inv;
          else {
            this.gullCallT += inv;
            const u = this.gullCallT / 0.28;
            const f = 1500 + 700 * Math.sin(Math.PI * Math.min(1, u)) - 500 * u;
            this.gullPh += f * inv; if (this.gullPh > 1) this.gullPh -= 1;
            const saw = this.gullPh * 2 - 1;
            const s = this.gullF.run(saw, 2200, 2, sr) * Math.sin(Math.PI * Math.min(1, u)) * this.gullAmp;
            const [gl, gr] = equalPan(this.gullPan);
            l += s * gl; r += s * gr;
            if (u >= 1) { this.gullLeft -= 1; this.gullCallT = 0; this.gullGap = rng.range(0.06, 0.2); }
          }
        }
      }
      if (this.rumble) {
        this.rumLP += (n3.next() - this.rumLP) * 0.004;
        this.rumLP2 += (this.rumLP - this.rumLP2) * 0.004;
        l += this.rumLP2 * 1.4; r += this.rumLP2 * 1.4;
      }
      L[i] = l * this.sM; R[i] = r * this.sM;
    }
  }
}

// ---------------------------------------------------------------- score
// 124 BPM, E minor. Chill hub, a heartbeat on the ledge, a punk thrash for the fall, a game-show jingle for the results.

export const Mood = { menu: 0, ready: 1, fall: 2, results: 3, quiet: 4 };

const menuRoots = [40, 36, 45, 47];
const menuChords = [[64, 67, 71, 74], [64, 67, 71, 72], [64, 67, 69, 72], [63, 66, 69, 71]];
const fallRoots = [40, 40, 36, 38, 40, 40, 43, 45];
const fallLead = [76, 0, 79, 76, 74, 0, 71, 0, 72, 0, 74, 76, 79, 0, 81, 79];
const resRoots = [43, 48, 50, 43];
const resChords = [[67, 71, 74], [67, 72, 76], [66, 69, 74], [67, 71, 74]];
const resTune = [79, 83, 86, 83, 84, 0, 81, 0, 78, 81, 86, 84, 83, 0, 79, 0];
const menuBass = [0, -99, -99, 0, -99, -99, 7, -99, 12, -99, -99, 10, -99, 7, -99, -99];
const resBass = [0, -99, -99, -99, 7, -99, -99, -99, 12, -99, -99, -99, 7, -99, 5, -99];
const gRatios = [1, 1.4983, 2, 1.003];

export class MusicSynth {
  constructor(sr) {
    this.sr = sr;
    this.on = 1; this.mood = Mood.menu;
    this.sps = Math.floor(sr * 60 / 124 / 4);
    this.sc = 0; this.step = -1;
    this.rng = new RNG(0x5EED);
    this.n = new Noise32(0x9A11);
    this.lastMood = Mood.menu;
    this.kickT = 9; this.kickPh = 0; this.kickA = 1;
    this.snT = 9; this.snA = 1; this.snPh = 0;
    this.hatT = 9; this.hatA = 0; this.hatHP = 0; this.hatOpen = false;
    this.crT = 9; this.crHP = 0;
    this.bassF = 55; this.bassT = 9; this.bassPh = 0; this.bassPh2 = 0; this.bassLP = 0; this.bassA = 0; this.bassDecay = 6; this.bassDrive = 1;
    this.gF = 82; this.gT = 9; this.gA = 0; this.gMute = false; this.gPh = [0, 0, 0, 0]; this.gLP = 0; this.gLP2 = 0;
    this.notes = []; for (let i = 0; i < 14; i++) this.notes.push({ f: 0, t: 99, a: 0, pan: 0, kind: 0, gl: 1, gr: 1 });
    this.nNext = 0;
    this.padPh = [0, 0, 0, 0, 0, 0]; this.padLP = 0; this.padA = 0; this.padTA = 0; this.padCut = 0.01;
    this.padF = [82.4, 123.5, 164.8];
    this.ldF = 440; this.ldTF = 440; this.ldA = 0; this.ldTA = 0; this.ldPh = 0; this.ldVib = 0; this.ldLP = 0;
    this.sOn = 0;
  }
  note(midi, vel, pan, kind) {
    const v = this.notes[this.nNext];
    const [gl, gr] = equalPan(pan);
    v.f = midiHz(midi); v.t = 0; v.a = vel; v.pan = pan; v.kind = kind; v.gl = gl; v.gr = gr;
    this.nNext = (this.nNext + 1) % this.notes.length;
  }
  kick(a = 1) { this.kickT = 0; this.kickPh = 0; this.kickA = a; }
  snare(a) { this.snT = 0; this.snA = a; }
  hat(a, open = false) { this.hatT = 0; this.hatA = a; this.hatOpen = open; }

  tick() {
    this.step += 1;
    if (this.mood !== this.lastMood) { this.lastMood = this.mood; this.step = 0; if (this.mood === Mood.fall || this.mood === Mood.results) this.crT = 0; }
    const step = this.step, s16 = step % 16, bar = Math.floor(step / 16), rng = this.rng;
    this.padTA = 0;
    this.ldTA = this.mood === Mood.fall || this.mood === Mood.results ? this.ldTA : 0;
    switch (this.mood) {
      case Mood.menu: {
        const b = bar % 4, root = menuRoots[b], ch = menuChords[b];
        if (s16 === 0 || s16 === 10) this.kick(0.8);
        if (s16 === 4 || s16 === 12) this.snare(0.45);
        if (s16 % 2 === 0) this.hat(s16 % 4 === 2 ? 0.55 : 0.3);
        if (s16 === 14 && rng.chance(0.5)) this.hat(0.4, true);
        if (menuBass[s16] > -50) { this.bassF = midiHz(root - 12 + menuBass[s16] + 12); this.bassT = 0; this.bassA = 0.9; this.bassDecay = 5; this.bassDrive = 1; }
        if (s16 === 4 || s16 === 11) ch.forEach((m, k) => this.note(m - 12, 0.3, k * 0.25 - 0.4, 0));
        if (s16 % 4 === 2 && rng.chance(0.45)) this.note(ch[rng.int(4)] + 12, 0.18, rng.range(-0.6, 0.6), 1);
        break;
      }
      case Mood.ready:
        if (s16 === 0) this.kick(0.9);
        if (s16 === 2) this.kick(0.6);
        if (s16 === 8) this.kick(0.9);
        if (s16 === 10) this.kick(0.6);
        if (s16 % 4 === 0) this.hat(0.2);
        this.padTA = 1;
        this.padCut = Math.min(0.12, 0.01 + step * 0.0007);
        if (s16 === 0 && bar % 2 === 1) this.note(88, 0.12, 0.5, 1);
        break;
      case Mood.fall: {
        const b = bar % 8, root = fallRoots[b];
        if (s16 === 0 || s16 === 8 || s16 === 10) this.kick(1.1);
        if (s16 === 4 || s16 === 12) this.snare(0.95);
        if (s16 === 15 && b % 2 === 1) this.snare(0.6);
        if (s16 % 2 === 0) this.hat(0.6);
        if (s16 === 0 && b % 4 === 0) this.crT = 0;
        if (s16 % 2 === 0) {
          this.bassF = midiHz(root - 12); this.bassT = 0; this.bassA = 1; this.bassDecay = 9; this.bassDrive = 3;
          this.gF = midiHz(root); this.gT = 0; this.gA = 1;
          this.gMute = !(s16 === 0 || s16 === 6 || s16 === 12);
        }
        if (b >= 4) {
          const m = fallLead[s16];
          if (m > 0) { this.ldTF = midiHz(m + (b === 6 || b === 7 ? 3 : 0)); this.ldTA = 1; } else if (s16 % 4 === 3) this.ldTA = 0;
        } else this.ldTA = 0;
        break;
      }
      case Mood.results: {
        const b = bar % 4, root = resRoots[b], ch = resChords[b];
        if (s16 === 0 || s16 === 8) this.kick(0.9);
        if (s16 === 4 || s16 === 12) this.snare(0.6);
        if (s16 % 2 === 0) this.hat(0.4);
        if (resBass[s16] > -50) { this.bassF = midiHz(root - 12 + resBass[s16]); this.bassT = 0; this.bassA = 1; this.bassDecay = 7; this.bassDrive = 1; }
        if (s16 % 4 === 2) ch.forEach((m, k) => this.note(m, 0.2, k * 0.3 - 0.3, 1));
        const m = resTune[s16];
        if (bar % 8 >= 4) { if (m > 0) { this.ldTF = midiHz(m); this.ldTA = 0.6; } else this.ldTA = 0; } else this.ldTA = 0;
        break;
      }
      default: break;
    }
  }

  render(frames, L, R) {
    const tp = 2 * Math.PI, inv = 1 / this.sr;
    const target = this.on * (this.mood === Mood.quiet ? 0 : 1);
    const n = this.n, notes = this.notes, gPh = this.gPh, padPh = this.padPh, padF = this.padF;
    for (let i = 0; i < frames; i++) {
      if (this.sc === 0) this.tick();
      this.sc += 1; if (this.sc >= this.sps) this.sc = 0;
      this.sOn += (target - this.sOn) * 0.00008;
      if (this.sOn < 1e-5 && target === 0) { L[i] = 0; R[i] = 0; continue; }
      let l = 0, r = 0;
      if (this.kickT < 0.45) {
        this.kickT += inv;
        this.kickPh += (48 + 130 * Math.exp(-this.kickT * 30)) * inv;
        const k = Math.sin(tp * this.kickPh) * Math.exp(-this.kickT * 9) * 0.4 * this.kickA;
        l += k; r += k;
      }
      if (this.snT < 0.35) {
        this.snT += inv;
        this.snPh += 190 * inv;
        const s = (n.next() * 0.75 * Math.exp(-this.snT * 18) + Math.sin(tp * this.snPh) * 0.45 * Math.exp(-this.snT * 28)) * 0.14 * this.snA;
        l += s * 0.95; r += s * 1.05;
      }
      if (this.hatT < 0.4) {
        this.hatT += inv;
        const x = n.next();
        this.hatHP += (x - this.hatHP) * 0.6;
        const s = (x - this.hatHP) * Math.exp(-this.hatT * (this.hatOpen ? 12 : 80)) * 0.055 * this.hatA;
        l += s * 0.8; r += s * 1.2;
      }
      if (this.crT < 2.5) {
        this.crT += inv;
        const x = n.next();
        this.crHP += (x - this.crHP) * 0.5;
        const s = (x - this.crHP) * Math.exp(-this.crT * 2.2) * 0.06 * (this.mood === Mood.fall ? 1 : 0.6);
        l += s * 1.1; r += s * 0.9;
      }
      if (this.bassT < 1.2) {
        this.bassT += inv;
        this.bassPh += this.bassF * inv; if (this.bassPh > 1) this.bassPh -= 1;
        this.bassPh2 += this.bassF * 1.005 * inv; if (this.bassPh2 > 1) this.bassPh2 -= 1;
        const saw = (this.bassPh * 2 - 1) + (this.bassPh2 * 2 - 1) * 0.5;
        this.bassLP += (saw - this.bassLP) * (0.03 + 0.1 * Math.exp(-this.bassT * 20));
        const x = this.bassLP * this.bassDrive;
        const b = (this.bassDrive > 1 ? softClip(x) : x * 0.8 + Math.sin(tp * this.bassPh) * 0.4) * Math.exp(-this.bassT * this.bassDecay) * Math.min(1, this.bassT * 500) * 0.16 * this.bassA;
        l += b; r += b;
      }
      if (this.gT < 1) {
        this.gT += inv;
        let s = 0;
        for (let k = 0; k < 4; k++) {
          gPh[k] += this.gF * gRatios[k] * inv; if (gPh[k] > 1) gPh[k] -= 1;
          s += gPh[k] * 2 - 1;
        }
        const env = Math.exp(-this.gT * (this.gMute ? 22 : 4)) * Math.min(1, this.gT * 800) * this.gA;
        const d = softClip(s * 2.2 * env);
        this.gLP += (d - this.gLP) * (this.gMute ? 0.12 : 0.28);
        this.gLP2 += (this.gLP - this.gLP2) * 0.5;
        const out = this.gLP2 * 0.085;
        l += out * 1.15; r += out * 0.85;
      }
      for (let k = 0; k < notes.length; k++) {
        const v = notes[k];
        if (v.t >= 1.6) continue;
        v.t += inv;
        const t = v.t;
        let s;
        if (v.kind === 0) {
          const mod = Math.sin(tp * v.f * t) * 1.2 * Math.exp(-t * 8);
          s = Math.sin(tp * v.f * t + mod) * Math.exp(-t * 2.6) * Math.min(1, t * 400);
        } else {
          s = (Math.sin(tp * v.f * t) + 0.3 * Math.sin(tp * v.f * 3.99 * t) * Math.exp(-t * 25)) * Math.exp(-t * 7) * Math.min(1, t * 900);
        }
        s *= v.a * 0.2;
        l += s * v.gl; r += s * v.gr;
      }
      this.padA += (this.padTA - this.padA) * 0.00003;
      if (this.padA > 0.001) {
        let s = 0;
        for (let k = 0; k < 6; k++) {
          const f = padF[k % 3] * (k < 3 ? 1 : 1.006);
          padPh[k] += f * inv; if (padPh[k] > 1) padPh[k] -= 1;
          s += padPh[k] * 2 - 1;
        }
        this.padLP += (s - this.padLP) * this.padCut;
        const o = this.padLP * this.padA * 0.05;
        l += o; r += o;
      }
      this.ldF += (this.ldTF - this.ldF) * 0.006;
      this.ldA += (this.ldTA - this.ldA) * (this.ldTA > this.ldA ? 0.01 : 0.002);
      if (this.ldA > 0.001) {
        this.ldVib += 5.5 * inv; if (this.ldVib > 1) this.ldVib -= 1;
        this.ldPh += this.ldF * (1 + 0.008 * Math.sin(tp * this.ldVib)) * inv; if (this.ldPh > 1) this.ldPh -= 1;
        const sq = this.ldPh < 0.5 ? 1 : -1;
        this.ldLP += (sq - this.ldLP) * 0.12;
        const s = this.ldLP * this.ldA * 0.05;
        l += s * 0.9; r += s * 1.1;
      }
      L[i] = softClip(l * this.sOn * 1.2) * 0.8;
      R[i] = softClip(r * this.sOn * 1.2) * 0.8;
    }
  }
}

/// Renders both synths into one stereo stream: music goes out on channels 0/1, ambience on 2/3.
export class SynthPair {
  constructor(sr) { this.amb = new AmbientSynth(sr); this.mus = new MusicSynth(sr); }
  set(msg) {
    if ('rush' in msg) this.amb.rush = msg.rush;
    if ('gulls' in msg) this.amb.gulls = msg.gulls;
    if ('rumble' in msg) this.amb.rumble = msg.rumble;
    if ('mood' in msg) this.mus.mood = msg.mood;
    if ('on' in msg) this.mus.on = msg.on;
  }
}
