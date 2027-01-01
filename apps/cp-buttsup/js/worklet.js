// AudioWorklet: playground ambience (output 1) and the bouncy playground score (output 0). Port of Synths.swift.
const TAU = Math.PI * 2;
class Noise32 {
  constructor(s) { this.s = (s >>> 0) || 1; }
  next() { let s = this.s; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; this.s = s; return s / 2147483648 - 1; }
}
/** splitmix64, exactly as RNG in Util.swift, so seeded content (trees, bags, sounds) matches the Mac app. */
class RNG {
  constructor(seed) { this.s = BigInt.asUintN(64, BigInt(Math.floor(Number(seed)) || 0)); }
  next() {
    this.s = BigInt.asUintN(64, this.s + 0x9E3779B97F4A7C15n);
    let z = this.s;
    z = BigInt.asUintN(64, (z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n);
    z = BigInt.asUintN(64, (z ^ (z >> 27n)) * 0x94D049BB133111EBn);
    return z ^ (z >> 31n);
  }
  float() { return Number(this.next() >> 40n) / 16777216; }
  range(a, b) { return a + (b - a) * this.float(); }
  chance(p) { return this.float() < p; }
  int(n) { return Number(this.next() % BigInt(n)); }
}
class Reso {
  constructor() { this.y1 = 0; this.y2 = 0; }
  run(x, f, q, sr) {
    const w = TAU * Math.min(f, sr * 0.45) / sr, r = Math.max(0, 1 - w / (2 * q));
    const y = x * (1 - r) * 2 * Math.sin(w) + 2 * r * Math.cos(w) * this.y1 - r * r * this.y2;
    this.y2 = this.y1; this.y1 = y; return y;
  }
}
class Voice {
  constructor(seed) { this.ph = 0; this.r1 = new Reso(); this.r2 = new Reso(); this.r3 = new Reso(); this.n = new Noise32(seed); this.lp = 0; }
  run(f0, f1, f2, f3, breath, sr) {
    this.ph += f0 / sr; if (this.ph > 1) this.ph -= 1;
    const open = 0.6, ph = this.ph;
    const g = ph < open ? 0.5 * (1 - Math.cos(Math.PI * ph / open)) : Math.max(0, Math.cos(Math.PI * (ph - open) / (2 * (1 - open))));
    this.lp += ((g - 0.45) + this.n.next() * breath - this.lp) * 0.6;
    return this.r1.run(this.lp, f1, 7, sr) + this.r2.run(this.lp, f2, 10, sr) * 0.55 + this.r3.run(this.lp, f3, 14, sr) * 0.25;
  }
}
const equalPan = (p) => { const a = (Math.max(-1, Math.min(1, p)) + 1) * Math.PI / 4; return [Math.cos(a) * 1.414, Math.sin(a) * 1.414]; };
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const softClip = (x) => { const c = Math.max(-3, Math.min(3, x)); return c * (27 + c * c) / (27 + 9 * c * c); };

class AmbientSynth {
  constructor(sr) {
    this.sr = sr; this.sM = 0;
    this.n = new Noise32(0xA11CE); this.n2 = new Noise32(0xB0B); this.n3 = new Noise32(0xC0FFEE);
    this.windL = 0; this.windR = 0; this.gust = 0; this.gustT = 0; this.gustPh = 0; this.leafHP = 0;
    this.rng = new RNG(0xB1BD);
    this.birdT = 2; this.chirpLeft = 0; this.chirpT = 0; this.chirpDur = 0.08; this.chirpF0 = 4000; this.chirpF1 = 5000;
    this.chirpPh = 0; this.chirpGap = 0; this.birdPan = 0; this.birdAmp = 0;
    this.kids = [0, 1, 2].map((i) => new Voice(91 + i * 37));
    this.kidF0 = [320, 380, 290]; this.kidTF0 = [320, 380, 290]; this.kidF1 = [800, 700, 900]; this.kidF2 = [1500, 1900, 1300];
    this.kidAmp = [0, 0, 0]; this.kidTAmp = [0, 0, 0]; this.kidSyl = [0, 0, 0]; this.kidLP = 0; this.kidLPR = 0;
    this.carT = 25; this.carPos = -2; this.carPh = 0; this.carLP = 0;
  }
  render(L, R, frames) {
    const inv = 1 / this.sr, rng = this.rng;
    for (let i = 0; i < frames; i++) {
      this.sM += (1 - this.sM) * 0.0002;
      this.gustT -= inv;
      if (this.gustT <= 0) { this.gustT = rng.range(3, 9); this.gust = rng.range(0.2, 1); }
      this.gustPh += (this.gust - this.gustPh) * 0.00003;
      this.windL = this.windL * 0.997 + this.n.next() * 0.02;
      this.windR = this.windR * 0.997 + this.n2.next() * 0.02;
      const x = this.n3.next();
      this.leafHP += (x - this.leafHP) * 0.5;
      const leaves = (x - this.leafHP) * 0.012 * this.gustPh * this.gustPh;
      let l = this.windL * (0.08 + 0.1 * this.gustPh) + leaves;
      let r = this.windR * (0.08 + 0.1 * this.gustPh) + leaves * 0.8;
      // birds
      this.birdT -= inv;
      if (this.birdT <= 0 && this.chirpLeft === 0) {
        this.chirpLeft = 2 + rng.int(5); this.birdPan = rng.range(-0.8, 0.8); this.birdAmp = rng.range(0.004, 0.012);
        this.chirpF0 = rng.range(2800, 4800); this.chirpF1 = this.chirpF0 * rng.range(0.7, 1.5); this.chirpDur = rng.range(0.04, 0.12);
        this.chirpT = 0; this.chirpGap = 0; this.birdT = rng.range(2, 7);
      }
      if (this.chirpLeft > 0) {
        if (this.chirpGap > 0) this.chirpGap -= inv;
        else {
          this.chirpT += inv;
          const u = this.chirpT / this.chirpDur;
          const f = this.chirpF0 + (this.chirpF1 - this.chirpF0) * u + 300 * Math.sin(TAU * 38 * this.chirpT);
          this.chirpPh += f * inv; if (this.chirpPh > 1) this.chirpPh -= 1;
          const s = Math.sin(TAU * this.chirpPh) * Math.sin(Math.PI * Math.min(1, u)) * this.birdAmp;
          const [gl, gr] = equalPan(this.birdPan);
          l += s * gl; r += s * gr;
          if (u >= 1) {
            this.chirpLeft -= 1; this.chirpT = 0; this.chirpGap = rng.range(0.03, 0.14);
            this.chirpF0 *= rng.range(0.9, 1.1); this.chirpF1 = this.chirpF0 * rng.range(0.7, 1.5);
          }
        }
      }
      // distant kids babbling
      let kl = 0, kr = 0;
      for (let k = 0; k < 3; k++) {
        this.kidSyl[k] -= inv;
        if (this.kidSyl[k] <= 0) {
          this.kidSyl[k] = rng.range(0.08, 0.22);
          this.kidTAmp[k] = rng.chance(0.25) ? 0 : rng.range(0.4, 1);
          if (rng.chance(0.05)) { this.kidTAmp[k] = 1.6; this.kidTF0[k] = rng.range(420, 560); } else this.kidTF0[k] = rng.range(250, 420);
          const v = rng.int(5);
          this.kidF1[k] = [900, 650, 450, 400, 600][v]; this.kidF2[k] = [1500, 2300, 2900, 1000, 1100][v];
        }
        this.kidF0[k] += (this.kidTF0[k] - this.kidF0[k]) * 0.002;
        this.kidAmp[k] += (this.kidTAmp[k] - this.kidAmp[k]) * 0.004;
        const s = this.kids[k].run(this.kidF0[k], this.kidF1[k], this.kidF2[k], 3300, 0.08, this.sr) * this.kidAmp[k];
        if (k === 1) kr += s; else if (k === 0) kl += s; else { kl += s * 0.6; kr += s * 0.6; }
      }
      this.kidLP += (kl - this.kidLP) * 0.09; this.kidLPR += (kr - this.kidLPR) * 0.09;
      l += this.kidLP * 0.04; r += this.kidLPR * 0.04;
      // a car on the road beyond the fence
      this.carT -= inv;
      if (this.carT <= 0) { this.carT = rng.range(25, 60); this.carPos = -1.4; }
      if (this.carPos < 1.4) {
        this.carPos += inv * 0.18;
        const near = Math.max(0, 1 - this.carPos * this.carPos);
        this.carPh += 42 * (1 - 0.06 * this.carPos) * inv; if (this.carPh > 1) this.carPh -= 1;
        this.carLP += (this.n.next() * 0.5 + (this.carPh * 2 - 1) * 0.5 - this.carLP) * 0.04;
        const s = this.carLP * near * near * 0.05;
        const [gl, gr] = equalPan(this.carPos * 0.7);
        l += s * gl; r += s * gr;
      }
      L[i] = l * this.sM; R[i] = r * this.sM;
    }
  }
}

const CHORD_ROOTS = [48, 45, 41, 43, 48, 45, 38, 43];
const CHORDS = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62], [60, 64, 67], [57, 60, 64], [50, 53, 57], [55, 59, 62]];
const MELODY = [
  [76, 79, 84, 79, 76, 79, 84, -1], [81, 0, 79, 76, 72, -1, 76, -1], [77, 81, 84, 81, 86, 84, 81, 77], [79, 0, 83, 86, 83, -1, 79, -1],
  [84, -1, 84, 86, 88, 0, 84, -1], [88, 86, 84, 81, 0, -1, 76, 79], [74, 76, 77, 76, 74, 72, 69, -1], [71, 72, 74, 0, 79, -1, -1, -1],
];
const RACE_RIFF = [40, 40, 52, 40, 43, 40, 50, 40, 40, 40, 52, 40, 47, 46, 45, 43];
const BPAT = [0, -99, 12, -99, 7, -99, 12, 7, 0, -99, 12, -99, 7, -99, 5, 7];
const FAN = [72, 72, 72, 72, 77, 0, 81, 0, 84, 0, 0, 0, 81, 84, 0, 0, 89, 0, 0, 0, 0, 0, 0, -1];

class MusicSynth {
  constructor(sr) {
    this.sr = sr; this.on = 1; this.mood = 'title';
    this.sps = Math.floor(sr * 60 / 118 / 4);
    this.sc = 0; this.step = -1; this.rng = new RNG(0x5EED); this.victoryStep = -1;
    this.kickT = 9; this.kickPh = 0; this.kickA = 1; this.snT = 9; this.snA = 1; this.snPh = 0; this.hatT = 9; this.hatA = 0; this.hatHP = 0;
    this.bassF = 110; this.bassT = 9; this.bassPh = 0; this.bassLP = 0; this.bassA = 0; this.bassDecay = 5;
    this.mallets = Array.from({ length: 10 }, () => ({ f: 0, t: 99, a: 0, gl: 1, gr: 1 }));
    this.mNext = 0;
    this.whF = 880; this.whTF = 880; this.whA = 0; this.whTA = 0; this.whPh = 0; this.whVib = 0; this.whHeld = 0;
    this.rollA = 0; this.rollTA = 0; this.rollHP = 0; this.rollPh = 0;
    this.tubaF = 55; this.tubaT = 9; this.tubaPh = 0; this.tubaLP = 0;
    this.n = new Noise32(0x9A11); this.sOn = 0;
  }
  mallet(midi, vel, pan) {
    const [gl, gr] = equalPan(pan);
    this.mallets[this.mNext] = { f: midiHz(midi), t: 0, a: vel, gl, gr };
    this.mNext = (this.mNext + 1) % this.mallets.length;
  }
  tick() {
    this.step += 1;
    const s16 = this.step % 16, bar = Math.floor(this.step / 16) % 8;
    const e = s16 >> 1, onEighth = s16 % 2 === 0, m = this.mood, rng = this.rng;
    const chord = CHORDS[bar], root = CHORD_ROOTS[bar];
    this.rollTA = 0;
    if (m === 'title' || m === 'rally' || m === 'paused') {
      const light = m === 'rally';
      if (s16 === 0 || s16 === 8 || (s16 === 10 && !light)) { this.kickT = 0; this.kickPh = 0; this.kickA = 1; }
      if (s16 === 4 || s16 === 12) { this.snT = 0; this.snA = light ? 0.6 : 0.85; }
      if (onEighth) { this.hatT = 0; this.hatA = s16 % 4 === 2 ? 0.9 : 0.45; }
      if (BPAT[s16] > -50) { this.bassF = midiHz(root - 12 + BPAT[s16] + 12); this.bassT = 0; this.bassA = s16 % 4 === 0 ? 1 : 0.7; this.bassDecay = 9; }
      if (!onEighth || s16 % 4 === 0) {
        const tone = chord[(e + bar) % 3] + (s16 % 8 === 6 ? 12 : 0);
        this.mallet(tone, rng.range(0.35, 0.5) * (light ? 0.8 : 1), rng.range(-0.5, 0.5));
      }
      const leadOn = !light || Math.floor(this.step / 128) % 2 === 1;
      if (onEighth) {
        const note = MELODY[bar][e];
        if (!leadOn || note < 0) this.whTA = 0;
        else if (note > 0) { this.whTF = midiHz(note); this.whTA = light ? 0.7 : 1; this.whHeld = 0; }
      }
    } else if (m === 'race') {
      if (s16 % 4 === 0) { this.kickT = 0; this.kickPh = 0; this.kickA = 1.1; }
      if (s16 === 4 || s16 === 12 || (s16 === 14 && rng.chance(0.5)) || (s16 === 15 && rng.chance(0.3))) { this.snT = 0; this.snA = 0.8; }
      this.hatT = 0; this.hatA = s16 % 2 === 0 ? 0.8 : 0.5;
      this.bassF = midiHz(RACE_RIFF[s16]); this.bassT = 0; this.bassA = 0.9; this.bassDecay = 14;
      if (s16 === 0 || s16 === 6 || s16 === 12) for (const t of [64, 67, 71]) this.mallet(t + (bar % 2 === 1 ? 1 : 0), 0.35, rng.range(-0.3, 0.3));
      this.whTA = 0;
    } else if (m === 'buttsUp') {
      this.rollTA = 0.25 + 0.75 * s16 / 15;
      if (s16 === 0) { this.kickT = 0; this.kickPh = 0; this.kickA = 1.2; this.tubaF = midiHz(bar % 2 === 0 ? 36 : 35); this.tubaT = 0; }
      if (s16 === 8) { this.tubaF = midiHz(bar % 2 === 0 ? 43 : 41); this.tubaT = 0; }
      this.whTA = 0;
    } else if (m === 'victory') {
      this.victoryStep += 1;
      if (this.victoryStep < FAN.length) {
        const nt = FAN[this.victoryStep];
        if (nt > 0) { this.whTF = midiHz(nt); this.whTA = 1; this.mallet(nt - 12, 0.6, 0); if (this.victoryStep % 4 === 0) { this.kickT = 0; this.kickPh = 0; } }
        if (nt < 0) this.whTA = 0;
        if (this.victoryStep % 2 === 0) { this.hatT = 0; this.hatA = 0.6; }
      } else this.mood = 'title';
    }
    if (m !== 'victory') this.victoryStep = -1;
  }
  render(L, R, frames) {
    const inv = 1 / this.sr, target = this.on * (this.mood === 'paused' ? 0.35 : 1);
    for (let i = 0; i < frames; i++) {
      if (this.sc === 0) this.tick();
      this.sc += 1; if (this.sc >= this.sps) this.sc = 0;
      this.sOn += (target - this.sOn) * 0.00005;
      let l = 0, r = 0;
      if (this.kickT < 0.4) {
        this.kickT += inv;
        this.kickPh += (50 + 110 * Math.exp(-this.kickT * 28)) * inv;
        const k = Math.sin(TAU * this.kickPh) * Math.exp(-this.kickT * 11) * 0.34 * this.kickA;
        l += k; r += k;
      }
      if (this.snT < 0.3) {
        this.snT += inv; this.snPh += 185 * inv;
        const s = (this.n.next() * 0.7 * Math.exp(-this.snT * 22) + Math.sin(TAU * this.snPh) * 0.4 * Math.exp(-this.snT * 30)) * 0.12 * this.snA;
        l += s * 0.95; r += s * 1.05;
      }
      if (this.hatT < 0.1) {
        this.hatT += inv;
        const x = this.n.next(); this.hatHP += (x - this.hatHP) * 0.55;
        const s = (x - this.hatHP) * Math.exp(-this.hatT * 90) * 0.05 * this.hatA;
        l += s * 0.8; r += s * 1.2;
      }
      if (this.bassT < 1) {
        this.bassT += inv;
        this.bassPh += this.bassF * inv; if (this.bassPh > 1) this.bassPh -= 1;
        const sq = this.bassPh < 0.5 ? 1 : -1;
        this.bassLP += (sq - this.bassLP) * (0.02 + 0.12 * Math.exp(-this.bassT * 18));
        const b = (this.bassLP * 0.8 + Math.sin(TAU * this.bassPh) * 0.5) * Math.exp(-this.bassT * this.bassDecay) * Math.min(1, this.bassT * 400) * 0.13 * this.bassA;
        l += b; r += b;
      }
      for (let k = 0; k < 10; k++) {
        const v = this.mallets[k];
        if (v.t >= 1.2) continue;
        v.t += inv;
        const t = v.t;
        const s = (Math.sin(TAU * v.f * t) + 0.3 * Math.sin(TAU * v.f * 3.99 * t) * Math.exp(-t * 25) + 0.12 * Math.sin(TAU * v.f * 9.8 * t) * Math.exp(-t * 60))
          * Math.exp(-t * 6) * Math.min(1, t * 900) * v.a * 0.085;
        l += s * v.gl; r += s * v.gr;
      }
      this.whF += (this.whTF - this.whF) * 0.004;
      this.whA += (this.whTA - this.whA) * (this.whTA > this.whA ? 0.01 : 0.002);
      if (this.whA > 0.001) {
        this.whHeld += inv;
        this.whVib += 5.6 * inv; if (this.whVib > 1) this.whVib -= 1;
        const vib = 1 + 0.012 * Math.min(1, this.whHeld * 3) * Math.sin(TAU * this.whVib);
        this.whPh += this.whF * vib * inv; if (this.whPh > 1) this.whPh -= 1;
        const s = (Math.sin(TAU * this.whPh) + 0.08 * Math.sin(2 * TAU * this.whPh) + this.n.next() * 0.04) * this.whA * 0.07;
        l += s * 1.05; r += s * 0.95;
      }
      this.rollA += (this.rollTA - this.rollA) * 0.0008;
      if (this.rollA > 0.002) {
        this.rollPh += 28 * inv; if (this.rollPh > 1) this.rollPh -= 1;
        const x = this.n.next(); this.rollHP += (x - this.rollHP) * 0.5;
        const s = (x - this.rollHP) * (0.55 + 0.45 * Math.exp(-this.rollPh * 6)) * this.rollA * 0.09;
        l += s; r += s;
      }
      if (this.tubaT < 2) {
        this.tubaT += inv;
        this.tubaPh += this.tubaF * inv; if (this.tubaPh > 1) this.tubaPh -= 1;
        this.tubaLP += (this.tubaPh * 2 - 1 - this.tubaLP) * 0.05;
        const s = this.tubaLP * Math.min(1, this.tubaT * 20) * Math.exp(-this.tubaT * 1.4) * 0.22;
        l += s; r += s;
      }
      L[i] = softClip(l * this.sOn * 1.3) * 0.8;
      R[i] = softClip(r * this.sOn * 1.3) * 0.8;
    }
  }
}

class ButtsUpSynth extends AudioWorkletProcessor {
  constructor() {
    super();
    this.music = new MusicSynth(sampleRate);
    this.amb = new AmbientSynth(sampleRate);
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d.mood !== undefined) {
        // victory plays once, then the synth drops back to the title tune by itself
        if (d.mood !== this.lastMood) { this.music.mood = d.mood; this.lastMood = d.mood; }
      }
      if (d.on !== undefined) this.music.on = d.on;
    };
  }
  process(inputs, outputs) {
    const m = outputs[0], a = outputs[1];
    if (m && m[0]) this.music.render(m[0], m[1] || m[0], m[0].length);
    if (a && a[0]) this.amb.render(a[0], a[1] || a[0], a[0].length);
    return true;
  }
}
registerProcessor('buttsup-synth', ButtsUpSynth);
