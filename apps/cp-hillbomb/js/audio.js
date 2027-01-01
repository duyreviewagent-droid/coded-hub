// Audio: every sound is synthesised (Audio.swift / Synths.swift). The rolling ball, the city ambience and the
// score run per-sample in an AudioWorklet (ScriptProcessor fallback); one-shots are rendered into buffers at unlock.
import { RNG } from './util.js';

/* The synth engine. This function is stringified into the worklet, so it must be self-contained. */
function HB_SYNTH() {
  const PI = Math.PI;
  const softClip = x => { const c = x < -3 ? -3 : x > 3 ? 3 : x; return c * (27 + c * c) / (27 + 9 * c * c); };
  const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
  class N32 { constructor(s) { this.s = s >>> 0 || 1; } next() { let s = this.s; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; this.s = s; return s / 2147483648 - 1; } }
  class R { constructor(s) { this.n = new N32(s); } float() { return (this.n.next() + 1) * 0.5; } range(a, b) { return a + (b - a) * this.float(); } chance(p) { return this.float() < p; } int(n) { return Math.min(n - 1, Math.floor(this.float() * n)); } }
  class Reso { constructor() { this.y1 = 0; this.y2 = 0; } run(x, f, q, sr) { const w = 2 * PI * Math.min(f, sr * 0.45) / sr; const r = Math.max(0, 1 - w / (2 * q)); const y = x * (1 - r) * 2 * Math.sin(w) + 2 * r * Math.cos(w) * this.y1 - r * r * this.y2; this.y2 = this.y1; this.y1 = y; return y; } }
  class LP1 { constructor() { this.y = 0; } run(x, f, sr) { const a = 1 - Math.exp(-2 * PI * f / sr); this.y += (x - this.y) * a; return this.y; } }
  const equalPan = p => { const a = (Math.max(-1, Math.min(1, p)) + 1) * PI / 4; return [Math.cos(a) * 1.414, Math.sin(a) * 1.414]; };

  class RollSynth {
    constructor(sr) {
      this.sr = sr; this.speed = 0; this.ground = 0; this.surface = 0; this.heavy = 1; this.brake = 0; this.on = 1;
      this.n = new N32(0x0BA11); this.n2 = new N32(0x7AB);
      this.sp = 0; this.gr = 0; this.br = 0; this.sOn = 0;
      this.rum1 = new LP1(); this.rum2 = new LP1(); this.rum3 = new LP1();
      this.grit = new Reso(); this.grit2 = new Reso(); this.skid = new Reso();
      this.windL = new Reso(); this.windR = new Reso(); this.windLP = new LP1(); this.windLP2 = new LP1();
      this.gust = 0; this.gustT = 0; this.seamAcc = 0; this.seamT = 9; this.seamA = 0; this.seamPh = 0;
      this.crackleEnv = 0; this.crackleRes = new Reso(); this.rng = new R(0xB0B); this.nextSeam = 6;
    }
    render(frames, L, R_) {
      const sr = this.sr, inv = 1 / sr, tp = 2 * PI;
      // filter coefficient caches per block (cutoffs change slowly)
      for (let i = 0; i < frames; i++) {
        this.sp += (this.speed - this.sp) * 0.0006;
        this.gr += (this.ground - this.gr) * 0.004;
        this.br += (this.brake - this.br) * 0.002;
        this.sOn += (this.on - this.sOn) * 0.0005;
        if (this.sOn < 0.0005 && this.on === 0) { L[i] += 0; continue; }
        const v = Math.max(0, this.sp), vn = Math.min(1.4, v / 40), heavy = this.heavy, surface = this.surface, gr = this.gr;
        let l = 0, r = 0;
        const x = this.n.next();
        const lo = this.rum2.run(this.rum1.run(x, 45 + v * 4 * heavy, sr), 70 + v * 5, sr);
        const surfRough = surface === 1 ? 1.25 : surface === 2 ? 0.8 : surface === 3 ? 0.6 : 1;
        let body = lo * 9 * Math.sqrt(vn) * gr * heavy * surfRough;
        const gritF = surface === 3 ? 2400 : surface === 2 ? 700 : 900 + v * 22;
        let g = this.grit.run(x, gritF, surface === 3 ? 6 : 0.9, sr) * 0.55;
        g += this.grit2.run(this.n2.next(), 2600 + v * 30, 1.2, sr) * 0.12;
        if (this.rng.chance(v * 40 * inv)) this.crackleEnv = this.rng.range(0.3, 1);
        this.crackleEnv *= 0.992;
        g += this.crackleRes.run(x, 3200, 3, sr) * this.crackleEnv * 0.4;
        body += g * vn * gr * (surface === 1 ? 1.3 : 1);
        this.seamAcc += v * inv;
        const seamLen = surface === 1 ? 1.5 : surface === 2 ? 1.2 : surface === 3 ? 99 : this.nextSeam;
        if (this.seamAcc > seamLen) {
          this.seamAcc = 0; this.seamT = 0; this.seamPh = 0;
          this.seamA = (surface === 1 ? 0.9 : surface === 2 ? 0.6 : 0.7) * this.rng.range(0.6, 1);
          this.nextSeam = this.rng.range(3, 14);
        }
        if (this.seamT < 0.12) {
          this.seamT += inv;
          this.seamPh += (70 + 60 * Math.exp(-this.seamT * 60)) * inv;
          const th = Math.sin(tp * this.seamPh) * Math.exp(-this.seamT * 38) + x * Math.exp(-this.seamT * 400) * 0.6;
          body += th * this.seamA * gr * Math.min(1, 0.25 + vn) * 0.5 * heavy;
        }
        const rv = this.rum3.run(body, 6000, sr);
        l += rv; r += rv;
        if (this.br > 0.01) { const s = this.skid.run(this.n2.next(), 1300 + v * 10, 3, sr) * this.br * vn * gr * 0.35; l += s; r += s; }
        this.gustT -= inv;
        if (this.gustT < 0) { this.gustT = this.rng.range(0.4, 1.4); this.gust = this.rng.range(0.7, 1.3); }
        const wf = 250 + v * 38;
        const w2 = vn * vn * (0.6 + 0.4 * this.gust);
        const wl = this.windLP.run(this.windL.run(this.n.next(), wf, 0.7, sr), 3000, sr);
        const wr = this.windLP2.run(this.windR.run(this.n2.next(), wf * 1.07, 0.7, sr), 3000, sr);
        l += wl * w2 * 0.55; r += wr * w2 * 0.55;
        L[i] += softClip(l * this.sOn * 0.9) * 0.9;
        R_[i] += softClip(r * this.sOn * 0.9) * 0.9;
      }
    }
  }

  class CitySynth {
    constructor(sr) {
      this.sr = sr; this.level = 1; this.muffle = 0; this.on = 1;
      this.n = new N32(0xC17); this.rng = new R(0xC17C);
      this.hum1 = new LP1(); this.hum2 = new LP1(); this.hum3 = new LP1(); this.hiss = new Reso();
      this.lv = 0; this.mf = 0; this.outL = new LP1(); this.outR = new LP1();
      this.hornT = 99; this.hornDur = 0.3; this.hornF = 400; this.hornPh1 = 0; this.hornPh2 = 0; this.hornLP = new LP1(); this.hornPan = 0; this.hornA = 0; this.hornGap = 6; this.hornDouble = false;
      this.birdGap = 3; this.birdT = 99; this.birdPh = 0; this.birdF0 = 3000; this.birdLeft = 0; this.birdPan = 0; this.birdCall = 0.1;
      this.sirenGap = 40; this.sirenT = 99; this.sirenPh = 0; this.sirenLP = new LP1();
      this.bellGap = 25; this.bellT = 99; this.bellHits = 0; this.bellHitT = 0;
    }
    render(frames, L, R_) {
      const sr = this.sr, inv = 1 / sr, tp = 2 * PI, rng = this.rng;
      for (let i = 0; i < frames; i++) {
        this.lv += (this.level * this.on - this.lv) * 0.0002;
        this.mf += (this.muffle - this.mf) * 0.0005;
        let l = 0, r = 0;
        const x = this.n.next();
        const h = this.hum2.run(this.hum1.run(x, 180, sr), 260, sr);
        const slow = this.hum3.run(this.n.next(), 0.3, sr);
        l += h * 1.6 * (1 + slow * 30); r += h * 1.5 * (1 - slow * 30);
        const hs = this.hiss.run(x, 1800, 0.6, sr) * 0.012;
        l += hs; r += hs;
        this.hornGap -= inv;
        if (this.hornGap < 0) {
          this.hornGap = rng.range(5, 16); this.hornT = 0; this.hornDur = rng.range(0.15, 0.6); this.hornF = rng.range(330, 480);
          this.hornPan = rng.range(-0.9, 0.9); this.hornA = rng.range(0.25, 0.7); this.hornDouble = rng.chance(0.4);
        }
        if (this.hornT < this.hornDur * (this.hornDouble ? 2.4 : 1)) {
          this.hornT += inv;
          const on = this.hornDouble ? (this.hornT < this.hornDur || this.hornT > this.hornDur * 1.4) : true;
          this.hornPh1 += this.hornF * inv; if (this.hornPh1 > 1) this.hornPh1 -= 1;
          this.hornPh2 += this.hornF * 1.26 * inv; if (this.hornPh2 > 1) this.hornPh2 -= 1;
          const raw = (this.hornPh1 * 2 - 1) + (this.hornPh2 * 2 - 1);
          const s = this.hornLP.run(on ? raw : 0, 900, sr) * this.hornA * 0.05;
          const [gl, g2] = equalPan(this.hornPan);
          l += s * gl; r += s * g2;
        }
        this.birdGap -= inv;
        if (this.birdGap < 0 && this.birdLeft === 0) {
          this.birdGap = rng.range(2, 8); this.birdLeft = 2 + rng.int(5); this.birdT = 0; this.birdF0 = rng.range(2600, 4200); this.birdPan = rng.range(-1, 1); this.birdCall = rng.range(0.06, 0.14);
        }
        if (this.birdLeft > 0) {
          this.birdT += inv;
          const u = this.birdT / this.birdCall;
          if (u < 1) {
            const f = this.birdF0 * (1 + 0.35 * Math.sin(PI * u));
            this.birdPh += f * inv; if (this.birdPh > 1) this.birdPh -= 1;
            const s = Math.sin(tp * this.birdPh) * Math.sin(PI * u) * 0.012;
            const [gl, g2] = equalPan(this.birdPan);
            l += s * gl; r += s * g2;
          } else if (u > 1.6) { this.birdLeft -= 1; this.birdT = 0; }
        }
        this.sirenGap -= inv;
        if (this.sirenGap < 0) { this.sirenGap = rng.range(45, 110); this.sirenT = 0; }
        if (this.sirenT < 12) {
          this.sirenT += inv;
          const env = Math.sin(PI * this.sirenT / 12);
          const f = 950 + 350 * Math.sin(tp * 0.22 * this.sirenT);
          this.sirenPh += f * inv; if (this.sirenPh > 1) this.sirenPh -= 1;
          const tri = Math.abs(this.sirenPh * 4 - 2) - 1;
          const s = this.sirenLP.run(tri, 1400, sr) * env * env * 0.018;
          l += s * 0.6; r += s * 1.1;
        }
        this.bellGap -= inv;
        if (this.bellGap < 0) { this.bellGap = rng.range(25, 60); this.bellHits = 2 + rng.int(4); this.bellHitT = 0; this.bellT = 0; }
        if (this.bellHits > 0) { this.bellHitT += inv; if (this.bellHitT > 0.16) { this.bellHits -= 1; this.bellHitT = 0; this.bellT = 0; } }
        if (this.bellT < 1.5) {
          this.bellT += inv;
          const bt = this.bellT;
          const s = (Math.sin(tp * 1180 * bt) + 0.5 * Math.sin(tp * 2830 * bt) * Math.exp(-bt * 6)) * Math.exp(-bt * 3.5) * Math.min(1, bt * 2000) * 0.012;
          l += s * 1.1; r += s * 0.7;
        }
        const cut = 12000 - 11200 * this.mf;
        L[i] += this.outL.run(l, cut, sr) * this.lv;
        R_[i] += this.outR.run(r, cut, sr) * this.lv;
      }
    }
  }

  // moods: 0 menu, 1 run, 2 over, 3 quiet
  class MusicSynth {
    constructor(sr) {
      this.sr = sr; this.on = 1; this.mood = 0; this.intensity = 0; this.muffle = 0;
      this.sc = 0; this.step = -1; this.sps = 1; this.rng = new R(0x5EED); this.n = new N32(0x9A11); this.lastMood = 3;
      this.inten = 0; this.mf = 0;
      this.kickT = 9; this.kickPh = 0; this.kickA = 1;
      this.snT = 9; this.snA = 1; this.snPh = 0; this.clap = false; this.snLP = new LP1();
      this.hatT = 9; this.hatA = 0; this.hatHP = 0; this.hatOpen = false;
      this.crT = 9; this.crHP = 0;
      this.bassF = 55; this.bassT = 9; this.bassPh = 0; this.bassPh2 = 0; this.bassLP = 0; this.bassA = 0; this.bassDecay = 6; this.bassSine = false;
      this.notes = []; for (let i = 0; i < 20; i++) this.notes.push({ f: 0, t: 99, a: 0, pan: 0, kind: 0, lp: 0, gl: 1, gr: 1 });
      this.nNext = 0;
      this.padPh = new Float64Array(8); this.padLP = new LP1(); this.padLP2 = new LP1(); this.padA = 0; this.padTA = 0;
      this.padF = [220, 261.6, 329.6, 392];
      this.ldF = 440; this.ldTF = 440; this.ldA = 0; this.ldTA = 0; this.ldPh = 0; this.ldPh2 = 0; this.ldVib = 0; this.ldLP = new LP1();
      this.crackT = 0; this.sOn = 0; this.outL = new LP1(); this.outR = new LP1();
      this.echoL = new Float32Array(Math.ceil(sr)); this.echoR = new Float32Array(Math.ceil(sr)); this.echoI = 0;
      this.runRoots = [45, 41, 48, 43];
      this.runChords = [[60, 64, 67, 71], [57, 60, 64, 67], [60, 64, 67, 72], [59, 62, 67, 71]];
      this.runArp = [0, 1, 2, 3, 2, 1, 3, 2];
      this.runLead = [76, 0, 74, 76, 0, 79, 0, 76, 74, 0, 72, 0, 69, 0, 72, 74, 76, 0, 74, 76, 0, 79, 81, 0, 79, 0, 76, 0, 74, 72, 74, 0];
      this.menuRoots = [38, 43, 36, 45];
      this.menuChords = [[65, 69, 72, 76], [65, 69, 71, 76], [64, 67, 71, 74], [60, 64, 67, 72]];
      this.overTune = [76, 74, 72, 71, 69, 0, 0, 0, 72, 71, 69, 67, 64, 0, 0, 0];
      this.bp = [0, -99, 12, 0, -99, 0, 12, -99, 0, -99, 10, 12, -99, 7, -99, 12];
    }
    note(m, vel, pan, kind) { const n = this.notes[this.nNext]; n.f = midiHz(m); n.t = 0; n.a = vel; n.pan = pan; n.kind = kind; n.lp = 0; const [a, b] = equalPan(pan); n.gl = a; n.gr = b; this.nNext = (this.nNext + 1) % this.notes.length; }
    kick(a = 1) { this.kickT = 0; this.kickPh = 0; this.kickA = a; }
    snare(a, c = false) { this.snT = 0; this.snA = a; this.clap = c; }
    hat(a, open = false) { this.hatT = 0; this.hatA = a; this.hatOpen = open; }
    bass(m, a, decay, sine = false) { this.bassF = midiHz(m); this.bassT = 0; this.bassA = a; this.bassDecay = decay; this.bassSine = sine; }
    bpm(b) { return Math.floor(this.sr * 60 / b / 4); }
    tick() {
      this.step += 1;
      if (this.mood !== this.lastMood) { this.lastMood = this.mood; this.step = 0; if (this.mood === 1) this.crT = 0; }
      const s16 = this.step % 16, bar = Math.floor(this.step / 16);
      this.padTA = 0; this.ldTA = 0;
      const rng = this.rng;
      switch (this.mood) {
        case 0: {
          this.sps = this.bpm(84);
          const b = bar % 4, root = this.menuRoots[b], ch = this.menuChords[b];
          if (s16 === 0 || s16 === 7 || (s16 === 10 && b % 2 === 1)) this.kick(0.85);
          if (s16 === 4 || s16 === 12) this.snare(0.55);
          if (s16 % 2 === 0) this.hat(s16 % 4 === 2 ? 0.5 : 0.28);
          if (s16 === 0) this.bass(root, 0.9, 2.5, true);
          if (s16 === 7) this.bass(root + 7, 0.6, 4, true);
          if (s16 === 10) this.bass(root, 0.7, 3, true);
          if (s16 === 0 || s16 === 11) ch.forEach((m, k) => this.note(m - 12, s16 === 0 ? 0.32 : 0.2, k * 0.25 - 0.4, 0));
          if (s16 % 4 === 2 && rng.chance(0.3)) this.note(ch[rng.int(4)] + 12, 0.14, rng.range(-0.7, 0.7), 1);
          break;
        }
        case 1: {
          this.sps = this.bpm(124);
          const b = bar % 4, root = this.runRoots[b], ch = this.runChords[b], I = this.inten;
          if (s16 % 4 === 0) this.kick(1);
          if (I > 0.2 && (s16 === 4 || s16 === 12)) this.snare(0.8, true);
          if (I > 0.55 && s16 === 15 && b === 3) this.snare(0.5, true);
          if (I > 0.12) { if (s16 % 4 === 2) this.hat(0.7, true); else if (I > 0.4) this.hat(s16 % 2 === 0 ? 0.35 : 0.22); }
          if (s16 === 0 && b === 0 && I > 0.5) this.crT = 0;
          if (this.bp[s16] > -50) this.bass(root - 12 + this.bp[s16], s16 % 4 === 0 ? 1 : 0.8, 9);
          this.padTA = 0.8;
          this.padF = ch.map(m => midiHz(m - 12));
          if (s16 === 2 || s16 === 10) ch.forEach((m, k) => this.note(m, 0.16, k * 0.3 - 0.45, 2));
          if (I > 0.5 && s16 % 2 === 0) this.note(ch[this.runArp[(s16 / 2) % 8]] + 12, 0.16, s16 % 4 === 0 ? -0.5 : 0.5, 3);
          if (I > 0.8) {
            const m = this.runLead[(bar % 2) * 16 + s16];
            if (m > 0) { this.ldTF = midiHz(m); this.ldTA = 1; } else this.ldTA = this.step % 2 === 0 ? 0 : this.ldA > 0.5 ? 1 : 0;
          }
          break;
        }
        case 2: {
          this.sps = this.bpm(70);
          this.padTA = 0.9;
          this.padF = [midiHz(45), midiHz(52), midiHz(57), midiHz(60)];
          const m = this.overTune[s16];
          if (bar < 2 && m > 0) this.note(m - 12, 0.3, 0.2, 0);
          break;
        }
        default: this.sps = this.bpm(100);
      }
    }
    render(frames, L, R_) {
      const sr = this.sr, tp = 2 * PI, inv = 1 / sr;
      const target = this.on * (this.mood === 3 ? 0 : 1);
      const eN = this.echoL.length, echoLen = Math.floor(sr * 0.363);
      const n = this.n;
      for (let i = 0; i < frames; i++) {
        if (this.sc === 0) this.tick();
        this.sc += 1;
        const len = this.mood === 0 ? (this.step % 2 === 0 ? Math.floor(this.sps * 115 / 100) : Math.floor(this.sps * 85 / 100)) : this.sps;
        if (this.sc >= len) this.sc = 0;
        this.sOn += (target - this.sOn) * 0.00008;
        this.inten += (this.intensity - this.inten) * 0.00002;
        this.mf += (this.muffle - this.mf) * 0.0004;
        let l = 0, r = 0;
        if (this.kickT < 0.5) {
          this.kickT += inv;
          this.kickPh += (46 + 150 * Math.exp(-this.kickT * 28)) * inv;
          const k = (Math.sin(tp * this.kickPh) * Math.exp(-this.kickT * 8) + n.next() * Math.exp(-this.kickT * 300) * 0.3) * 0.42 * this.kickA;
          l += k; r += k;
        }
        if (this.snT < 0.4) {
          this.snT += inv;
          this.snPh += 185 * inv;
          let s;
          if (this.clap) {
            const bursts = this.snT < 0.03 ? (0.5 + 0.5 * Math.cos(tp * this.snT * 100)) : 1;
            s = this.snLP.run(n.next(), 2800, sr) * Math.exp(-this.snT * 16) * bursts * 1.3;
          } else s = n.next() * 0.7 * Math.exp(-this.snT * 17) + Math.sin(tp * this.snPh) * 0.45 * Math.exp(-this.snT * 26);
          s *= 0.13 * this.snA;
          l += s * 0.95; r += s * 1.05;
        }
        if (this.hatT < 0.4) {
          this.hatT += inv;
          const x = n.next();
          this.hatHP += (x - this.hatHP) * 0.6;
          const s = (x - this.hatHP) * Math.exp(-this.hatT * (this.hatOpen ? 14 : 70)) * 0.05 * this.hatA;
          l += s * 0.8; r += s * 1.2;
        }
        if (this.crT < 2.5) {
          this.crT += inv;
          const x = n.next();
          this.crHP += (x - this.crHP) * 0.5;
          const s = (x - this.crHP) * Math.exp(-this.crT * 2) * 0.05;
          l += s * 1.1; r += s * 0.9;
        }
        if (this.bassT < 1.5) {
          this.bassT += inv;
          this.bassPh += this.bassF * inv; if (this.bassPh > 1) this.bassPh -= 1;
          this.bassPh2 += this.bassF * 1.006 * inv; if (this.bassPh2 > 1) this.bassPh2 -= 1;
          let b;
          if (this.bassSine) b = (Math.sin(tp * this.bassPh) + 0.15 * Math.sin(tp * 2 * this.bassPh)) * 0.22;
          else {
            const saw = (this.bassPh * 2 - 1) + (this.bassPh2 * 2 - 1) * 0.6;
            this.bassLP += (saw - this.bassLP) * (0.02 + 0.2 * Math.exp(-this.bassT * 25));
            b = (this.bassLP * 0.9 + Math.sin(tp * this.bassPh) * 0.5) * 0.17;
          }
          b *= Math.exp(-this.bassT * this.bassDecay) * Math.min(1, this.bassT * 400) * this.bassA;
          l += b; r += b;
        }
        for (let k = 0; k < 20; k++) {
          const v = this.notes[k];
          if (v.t >= 2.2) continue;
          v.t += inv;
          const t = v.t;
          let s;
          switch (v.kind) {
            case 0: { const mod = Math.sin(tp * v.f * t) * 1.1 * Math.exp(-t * 7); s = Math.sin(tp * v.f * t + mod) * Math.exp(-t * 2.2) * Math.min(1, t * 400); break; }
            case 1: s = (Math.sin(tp * v.f * t) + 0.3 * Math.sin(tp * v.f * 3.99 * t) * Math.exp(-t * 25)) * Math.exp(-t * 6) * Math.min(1, t * 900); break;
            case 2: { const ft = v.f * t, ft2 = v.f * 1.008 * t; const raw = ((ft - Math.floor(ft)) * 2 - 1) + ((ft2 - Math.floor(ft2)) * 2 - 1); v.lp += (raw - v.lp) * (0.04 + 0.4 * Math.exp(-t * 18)); s = v.lp * Math.exp(-t * 9) * Math.min(1, t * 600) * 0.6; break; }
            default: { const ft = v.f * t; const raw = (ft - Math.floor(ft)) < 0.35 ? 1 : -1; v.lp += (raw - v.lp) * (0.05 + 0.5 * Math.exp(-t * 30)); s = v.lp * Math.exp(-t * 11) * Math.min(1, t * 900) * 0.5; }
          }
          s *= v.a * 0.2;
          l += s * v.gl; r += s * v.gr;
        }
        this.padA += (this.padTA - this.padA) * 0.00004;
        if (this.padA > 0.001) {
          let s = 0;
          for (let k = 0; k < 8; k++) {
            const f = this.padF[k & 3] * (k < 4 ? 1 : 1.007);
            let ph = this.padPh[k] + f * inv; if (ph > 1) ph -= 1; this.padPh[k] = ph;
            s += ph * 2 - 1;
          }
          const o = this.padLP2.run(this.padLP.run(s, 700 + 900 * this.inten, sr), 1400, sr) * this.padA * 0.035;
          l += o * 0.9; r += o * 1.1;
        }
        this.ldF += (this.ldTF - this.ldF) * 0.004;
        this.ldA += (this.ldTA - this.ldA) * (this.ldTA > this.ldA ? 0.01 : 0.0015);
        if (this.ldA > 0.001) {
          this.ldVib += 5.2 * inv; if (this.ldVib > 1) this.ldVib -= 1;
          const f = this.ldF * (1 + 0.006 * Math.sin(tp * this.ldVib));
          this.ldPh += f * inv; if (this.ldPh > 1) this.ldPh -= 1;
          this.ldPh2 += f * 1.005 * inv; if (this.ldPh2 > 1) this.ldPh2 -= 1;
          const raw = (this.ldPh * 2 - 1) + (this.ldPh2 * 2 - 1);
          const s = this.ldLP.run(raw, 2600, sr) * this.ldA * 0.035;
          l += s * 0.9; r += s * 1.1;
        }
        if (this.mood === 0) {
          this.crackT -= inv;
          if (this.crackT < 0) { this.crackT = this.rng.range(0.01, 0.25); const c = n.next() * 0.03; l += c; r += c * 0.8; }
          const hv = n.next() * 0.002; l += hv; r += hv;
        }
        const ei = (this.echoI + eN - echoLen) % eN;
        const el = this.echoL[ei], er = this.echoR[ei];
        this.echoL[this.echoI] = l * 0.5 + er * 0.3;
        this.echoR[this.echoI] = r * 0.5 + el * 0.3;
        this.echoI = (this.echoI + 1) % eN;
        l += el * 0.18; r += er * 0.18;
        const cut = 16000 - 15300 * this.mf;
        L[i] += this.outL.run(softClip(l * this.sOn * 1.25) * 0.8, cut, sr);
        R_[i] += this.outR.run(softClip(r * this.sOn * 1.25) * 0.8, cut, sr);
      }
    }
  }

  class Engine {
    constructor(sr) { this.roll = new RollSynth(sr); this.city = new CitySynth(sr); this.music = new MusicSynth(sr); }
    set(p) {
      const R = this.roll, C = this.city, M = this.music;
      if (p.roll) Object.assign(R, p.roll);
      if (p.city) Object.assign(C, p.city);
      if (p.music) Object.assign(M, p.music);
    }
    render(n, L, R) {
      L.fill(0); R.fill(0);
      this.roll.render(n, L, R);
      this.city.render(n, L, R);
      this.music.render(n, L, R);
    }
  }
  return Engine;
}

function HB_WORKLET(Engine) {
  class P extends AudioWorkletProcessor {
    constructor() { super(); this.e = new Engine(sampleRate); this.port.onmessage = ev => this.e.set(ev.data); }
    process(_in, outs) {
      const o = outs[0];
      const L = o[0], R = o[1] || o[0];
      this.e.render(L.length, L, R);
      if (o[1] && R === o[0]) { /* mono */ }
      return true;
    }
  }
  registerProcessor('hillbomb', P);
}

// --------------------------------------------------------------------- one-shot synthesis helpers

class N32 { constructor(s) { this.s = s >>> 0 || 1; } next() { let s = this.s; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; this.s = s; return s / 2147483648 - 1; } }
class Reso { constructor() { this.y1 = 0; this.y2 = 0; } run(x, f, q, sr) { const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr; const r = Math.max(0, 1 - w / (2 * q)); const y = x * (1 - r) * 2 * Math.sin(w) + 2 * r * Math.cos(w) * this.y1 - r * r * this.y2; this.y2 = this.y1; this.y1 = y; return y; } }
class LP1 { constructor() { this.y = 0; } run(x, f, sr) { const a = 1 - Math.exp(-2 * Math.PI * f / sr); this.y += (x - this.y) * a; return this.y; } }
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);

export class Audio {
  constructor() {
    this.ctx = null; this.node = null; this.engine = null; this.kind = 'none';
    this.buffers = {}; this.variants = {};
    this.muted = false;
    this.voices = [];
    this.params = { roll: { speed: 0, ground: 0, surface: 0, heavy: 1, brake: 0, on: 0 }, city: { level: 1, muffle: 0, on: 1 }, music: { on: 1, mood: 0, intensity: 0, muffle: 0 } };
    this.lastSend = 0;
    this.started = false;
  }

  /** Call from a user gesture (first tap / key). */
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    const ctx = this.ctx = new AC({ latencyHint: 'interactive' });
    try { const b = ctx.createBuffer(1, 1, ctx.sampleRate); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch (e) {}
    ctx.resume().catch(() => {});
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    // a gentle limiter so stacked crashes/horns never clip
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -4; lim.knee.value = 4; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.2;
    this.master.connect(lim); lim.connect(ctx.destination);
    // sfx bus: slap delay off building fronts, then a plate-ish reverb
    this.sfx = ctx.createGain();
    const dry = ctx.createGain(); dry.gain.value = 1;
    const delay = ctx.createDelay(0.5); delay.delayTime.value = 0.07;
    const fb = ctx.createGain(); fb.gain.value = 0.25;
    const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 3500;
    const dwet = ctx.createGain(); dwet.gain.value = 0.12;
    this.sfx.connect(dry); dry.connect(this.master);
    this.sfx.connect(delay); delay.connect(dlp); dlp.connect(fb); fb.connect(delay); dlp.connect(dwet); dwet.connect(this.master);
    const conv = ctx.createConvolver(); conv.buffer = this.makeIR(1.6);
    const rwet = ctx.createGain(); rwet.gain.value = 0.16;
    this.sfx.connect(conv); conv.connect(rwet); rwet.connect(this.master);
    try { this.buildBuffers(); } catch (e) { console.warn('sfx build failed', e); }
    this.buildSynth();
    this.started = true;
  }

  async buildSynth() {
    const ctx = this.ctx;
    if (ctx.audioWorklet && window.AudioWorkletNode) {
      try {
        const src = `${HB_SYNTH.toString()}\n${HB_WORKLET.toString()}\nHB_WORKLET(HB_SYNTH());\n`;
        const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
        await ctx.audioWorklet.addModule(url);
        const node = new AudioWorkletNode(ctx, 'hillbomb', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
        node.connect(this.master);
        this.node = node; this.kind = 'worklet';
        node.port.postMessage(this.params);
        return;
      } catch (e) { console.warn('worklet unavailable, using script processor', e); }
    }
    const Engine = HB_SYNTH();
    const eng = new Engine(ctx.sampleRate);
    eng.set(this.params);
    const sp = ctx.createScriptProcessor(2048, 0, 2);
    sp.onaudioprocess = ev => eng.render(ev.outputBuffer.length, ev.outputBuffer.getChannelData(0), ev.outputBuffer.getChannelData(1));
    sp.connect(this.master);
    this.engine = eng; this.node = sp; this.kind = 'script';
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.9; }

  /** Push synth parameters (throttled). */
  update(force = false) {
    const now = performance.now();
    if (!force && now - this.lastSend < 50) return;
    this.lastSend = now;
    if (this.kind === 'worklet') this.node.port.postMessage(this.params);
    else if (this.engine) this.engine.set(this.params);
  }

  play(name, volume = 1, pan = 0, jitter = 0.05, rate = 1) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    let key = name;
    if (this.variants[name]) key = name + '_' + Math.floor(Math.random() * this.variants[name]);
    const buf = this.buffers[key];
    if (!buf) return;
    const v = Math.max(0, Math.min(1.5, volume));
    if (v <= 0.004) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.max(0.25, Math.min(4, rate * (1 + (Math.random() * 2 - 1) * jitter)));
    const g = ctx.createGain(); g.gain.value = v;
    let last = g;
    src.connect(g);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); last = p; }
    last.connect(this.sfx);
    src.start();
    const voice = { src };
    this.voices.push(voice);
    src.onended = () => { const i = this.voices.indexOf(voice); if (i >= 0) this.voices.splice(i, 1); try { last.disconnect(); } catch (e) {} };
    while (this.voices.length > 24) { const o = this.voices.shift(); try { o.src.stop(); } catch (e) {} }
  }

  makeIR(dur) {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * dur);
    const b = this.ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      const nz = new N32(77 + c * 13);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        lp += (nz.next() - lp) * 0.5;
        d[i] = lp * Math.exp(-t * 4.2) * (i < sr * 0.012 ? i / (sr * 0.012) : 1) * 0.5;
      }
    }
    return b;
  }

  make(dur, norm, gen) {
    const sr = this.ctx.sampleRate;
    const n = Math.floor(dur * sr);
    const b = this.ctx.createBuffer(2, n, sr);
    const L = b.getChannelData(0), R = b.getChannelData(1);
    const out = [0, 0];
    for (let i = 0; i < n; i++) {
      out[0] = 0; out[1] = 0;
      gen(i / sr, out);
      L[i] = Number.isFinite(out[0]) && Math.abs(out[0]) < 1e6 ? out[0] : 0; R[i] = Number.isFinite(out[1]) && Math.abs(out[1]) < 1e6 ? out[1] : 0;
    }
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    const want = norm ?? Math.min(0.9, peak);
    if (peak > 0) { const g = want / peak; for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; } }
    const fade = Math.min(n, Math.floor(0.006 * sr));
    for (let k = 0; k < fade; k++) { const g = k / fade; L[n - 1 - k] *= g; R[n - 1 - k] *= g; }
    return b;
  }
  set(name, count, gen) { this.variants[name] = count; for (let i = 0; i < count; i++) this.buffers[name + '_' + i] = gen(i); }

  horn(dur, f, ratio, beeps) {
    const fsr = this.ctx.sampleRate;
    let p1 = 0, p2 = 0;
    const lp = new LP1(), body = new Reso();
    return this.make(dur, 0.7, (t, o) => {
      let on = 0;
      for (const [a, b] of beeps) if (t >= a && t < b) on = Math.min(1, (t - a) * 200) * Math.min(1, (b - t) * 100);
      p1 += f / fsr; if (p1 > 1) p1 -= 1;
      p2 += f * ratio / fsr; if (p2 > 1) p2 -= 1;
      const raw = (p1 < 0.3 ? 1 : -0.4) + (p2 < 0.3 ? 1 : -0.4);
      const s = (lp.run(raw, 2400, fsr) + body.run(raw, 700, 3, fsr) * 0.4) * on;
      o[0] = s; o[1] = s;
    });
  }

  buildBuffers() {
    const tau = 2 * Math.PI, fsr = this.ctx.sampleRate, B = this.buffers, exp = Math.exp, sin = Math.sin;
    B.coin = this.make(0.45, 0.45, (t, o) => {
      let s = 0;
      for (const [t0, f] of [[0, 1568], [0.055, 2349]]) {
        if (t < t0) continue;
        const d = t - t0;
        s += (sin(tau * f * d) + 0.35 * sin(tau * f * 2.76 * d) * exp(-d * 30) + 0.2 * sin(tau * f * 4.1 * d) * exp(-d * 50)) * exp(-d * 9) * Math.min(1, d * 1200);
      }
      o[0] = o[1] = s;
    });
    { const n = new N32(3), bp = new Reso();
      B.jump = this.make(0.35, 0.5, (t, o) => { const u = t / 0.35; o[0] = o[1] = bp.run(n.next(), 400 + 1200 * u, 2, fsr) * sin(Math.PI * u) * 0.8 + sin(tau * (180 - 60 * u) * t) * exp(-t * 30) * 0.6; }); }
    this.set('land', 3, v => {
      const n = new N32(55 + v), lp = new LP1(), rr = new RNG(300 + v);
      const f0 = rr.range(50, 70);
      return this.make(0.5, null, (t, o) => { const x = n.next(); const lo = lp.run(x, 500, fsr); o[0] = o[1] = sin(tau * (f0 + 70 * exp(-t * 25)) * t) * exp(-t * 9) + lo * exp(-t * 18) * 3 + x * exp(-t * 120) * 0.25; });
    });
    this.set('bump', 4, v => {
      const n = new N32(900 + v * 5), r1 = new Reso(), r2 = new Reso(), rr = new RNG(400 + v);
      const fs = rr.range(260, 420), fm = rr.range(1100, 1700);
      return this.make(0.4, null, (t, o) => {
        const x = n.next();
        const s = r1.run(x, fs, 6, fsr) * exp(-t * 22) * 2.4 + r2.run(x, fm, 10, fsr) * exp(-t * 30) * 0.9 + sin(tau * (90 + 40 * exp(-t * 30)) * t) * exp(-t * 16);
        o[0] = s; o[1] = s * 0.97;
      });
    });
    this.set('scrape', 3, v => {
      const n = new N32(600 + v), bp = new Reso(), bp2 = new Reso(), rr = new RNG(610 + v);
      return this.make(0.45, null, (t, o) => {
        const grit = rr.chance(0.03) ? rr.range(1, 2.5) : 1;
        const x = n.next();
        o[0] = o[1] = (bp.run(x, 1100 + v * 350, 1.4, fsr) + bp2.run(x, 3400, 4, fsr) * 0.4) * sin(Math.PI * t / 0.45) * grit;
      });
    });
    { const n = new N32(88), r1 = new Reso();
      B.curb = this.make(0.2, 0.55, (t, o) => { const x = n.next(); o[0] = o[1] = r1.run(x, 1900, 5, fsr) * exp(-t * 60) * 2 + sin(tau * 120 * t) * exp(-t * 35) * 0.7; }); }
    this.set('cone', 3, v => {
      const n = new N32(120 + v), r1 = new Reso(), r2 = new Reso(), rr = new RNG(130 + v);
      const f1 = rr.range(500, 700);
      return this.make(0.5, null, (t, o) => {
        const x = n.next();
        let s = r1.run(x, f1, 14, fsr) * exp(-t * 16) * 2.5 + r2.run(x, f1 * 2.7, 10, fsr) * exp(-t * 30);
        for (let k = 1; k < 4; k++) { const tt = k * 0.09 + v * 0.01; if (t > tt) s += r2.run(x, 1500, 4, fsr) * exp(-(t - tt) * 80) * 0.5; }
        o[0] = o[1] = s;
      });
    });
    this.set('can', 2, v => {
      const n = new N32(140 + v), rr = new RNG(150 + v);
      const modes = []; for (let i = 0; i < 6; i++) modes.push([rr.range(300, 3200), rr.range(4, 14)]);
      return this.make(1.2, null, (t, o) => {
        const x = n.next();
        let s = x * exp(-t * 90) * 0.6;
        for (const [f, d] of modes) s += sin(tau * f * t + sin(tau * 5 * t) * 0.3) * exp(-t * d) * 0.3;
        s += sin(tau * 80 * t) * exp(-t * 20) * 0.6;
        o[0] = s; o[1] = s * 0.95;
      });
    });
    this.set('box', 2, v => {
      const n = new N32(160 + v), lp = new LP1(), bp = new Reso();
      return this.make(0.35, null, (t, o) => { const x = n.next(); o[0] = o[1] = lp.run(x, 1200, fsr) * exp(-t * 25) * 2 + bp.run(x, 220, 3, fsr) * exp(-t * 20) * 1.5; });
    });
    { const n = new N32(170), r1 = new Reso(), r2 = new Reso();
      B.ramp = this.make(0.5, 0.6, (t, o) => { const x = n.next(); o[0] = o[1] = r1.run(x, 180, 8, fsr) * exp(-t * 8) * 2 + r2.run(x, 650, 6, fsr) * exp(-t * 20); }); }
    { const n = new N32(175), rr = new RNG(176);
      const modes = []; for (let i = 0; i < 8; i++) modes.push([rr.range(90, 900), rr.range(3, 9)]);
      B.roof = this.make(1.0, 0.7, (t, o) => { const x = n.next(); let s = x * exp(-t * 60) * 0.5; for (const [f, d] of modes) s += sin(tau * f * t) * exp(-t * d) * 0.25; o[0] = o[1] = s; }); }
    this.set('crash', 2, v => {
      const n = new N32(190 + v), rr = new RNG(191 + v), lp = new LP1(), lp2 = new LP1();
      const glassTicks = []; for (let i = 0; i < 60; i++) glassTicks.push([0.05 + Math.pow(rr.float(), 2) * 0.9, rr.range(2500, 7500), rr.range(0.2, 1), new Reso()]);
      const crumple = []; for (let i = 0; i < 18; i++) crumple.push([Math.pow(rr.float(), 1.5) * 0.5, rr.range(200, 1400), new Reso()]);
      return this.make(2.4, 0.9, (t, o) => {
        const x = n.next();
        let s = x * exp(-t * 35) * 1.2;
        s += lp.run(x, 900, fsr) * exp(-t * 4) * 3;
        s += lp2.run(x, 120, fsr) * exp(-t * 1.6) * 5;
        s += sin(tau * (38 + 60 * exp(-t * 7)) * t) * exp(-t * 3) * 1.1;
        for (const [tt, f, rz] of crumple) if (t > tt && t < tt + 0.12) s += rz.run(x, f, 7, fsr) * exp(-(t - tt) * 30) * 0.9;
        for (const [tt, f, a, rz] of glassTicks) if (t > tt && t < tt + 0.05) s += rz.run(x, f, 12, fsr) * exp(-(t - tt) * 90) * a * 1.4 * 3;
        o[0] = s; o[1] = s * 0.96;
      });
    });
    B.horn_0 = this.horn(0.5, 415, 1.26, [[0, 0.35]]);
    B.horn_1 = this.horn(0.7, 370, 1.19, [[0, 0.18], [0.28, 0.5]]);
    B.horn_2 = this.horn(1.3, 330, 1.25, [[0, 1.15]]);
    B.horn_3 = this.horn(1.0, 196, 1.5, [[0, 0.85]]);
    this.variants.horn = 3;
    { const n = new N32(200), r1 = new Reso(), r2 = new Reso();
      B.screech = this.make(1.1, 0.55, (t, o) => {
        const u = t / 1.1, f = 1800 + 400 * sin(tau * 11 * t) * 0.3;
        o[0] = o[1] = (r1.run(n.next(), f, 18, fsr) * 2 + r2.run(n.next(), f * 1.5, 12, fsr)) * sin(Math.PI * Math.min(1, u * 5)) * (1 - u);
      }); }
    this.set('whoosh', 3, v => {
      const n = new N32(210 + v), bp = new Reso(), eng = new LP1(), rr = new RNG(220 + v);
      let ph = 0;
      const ef = rr.range(90, 140), d = 0.9;
      return this.make(d, 0.6, (t, o) => {
        const u = t / d, env = exp(-Math.pow((u - 0.4) * 4.5, 2));
        const f = ef * (u < 0.4 ? 1.15 : 0.85);
        ph += f / fsr; if (ph > 1) ph -= 1;
        const engine = eng.run(ph * 2 - 1, 500, fsr) * 1.2;
        const s = (bp.run(n.next(), 500 + 900 * (1 - u), 1.2, fsr) * 1.4 + engine) * env;
        o[0] = s * (u < 0.4 ? 1.2 : 0.8); o[1] = s * (u < 0.4 ? 0.8 : 1.2);
      });
    });
    { const n = new N32(230), bp = new Reso();
      B.near = this.make(0.35, 0.45, (t, o) => { const u = t / 0.35; o[0] = o[1] = bp.run(n.next(), 2500 - 1800 * u, 3, fsr) * sin(Math.PI * u) + sin(tau * (1200 + 1200 * u) * t) * exp(-t * 18) * 0.4; }); }
    { const n = new N32(5);
      B.click = this.make(0.03, 0.35, (t, o) => { o[0] = o[1] = sin(tau * 2400 * t) * exp(-t * 400) * 0.4 + n.next() * exp(-t * 1500) * 0.2; }); }
    B.select = this.make(0.12, 0.4, (t, o) => { o[0] = o[1] = sin(tau * (900 + 900 * t / 0.12) * t) * exp(-t * 20); });
    { const n = new N32(12), bp = new Reso();
      B.buy = this.make(1.0, 0.6, (t, o) => {
        let s = 0;
        for (const [t0, f] of [[0, 1046.5], [0.07, 1318.5], [0.14, 1568], [0.21, 2093]]) {
          if (t < t0) continue;
          const d = t - t0;
          s += (sin(tau * f * d) + 0.4 * sin(tau * f * 2.4 * d) * exp(-d * 12)) * exp(-d * 5) * Math.min(1, d * 800);
        }
        s += bp.run(n.next(), 3000, 3, fsr) * exp(-t * 40) * 1.2;
        o[0] = o[1] = s;
      }); }
    { let ph = 0;
      B.nope = this.make(0.35, 0.4, (t, o) => { ph += 110 / fsr; if (ph > 1) ph -= 1; o[0] = o[1] = (ph < 0.5 ? 1 : -1) * 0.5 * (t < 0.14 || t > 0.18 ? 1 : 0) * (1 - t / 0.35); }); }
    B.best = this.make(1.4, 0.6, (t, o) => {
      let s = 0;
      [72, 76, 79, 84].forEach((m, k) => {
        const t0 = k * 0.11;
        if (t < t0) return;
        const d = t - t0, f = midiHz(m);
        let tone = 0;
        for (let h = 1; h <= 6; h++) tone += sin(tau * f * h * d) / h * (h > 2 ? exp(-d * 3) : 1);
        s += tone * exp(-d * (k === 3 ? 1.6 : 6)) * Math.min(1, d * 60);
      });
      o[0] = o[1] = s;
    });
    { const n = new N32(240), bp = new Reso();
      B.go = this.make(0.8, 0.55, (t, o) => { const u = t / 0.8; o[0] = o[1] = bp.run(n.next(), 200 + 1800 * u * u, 2, fsr) * sin(Math.PI * u) + sin(tau * 60 * t) * exp(-t * 8) * 0.5; }); }
  }
}
