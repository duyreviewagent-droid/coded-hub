// Engine/wind synth and generative music (port of Synths.swift). Pure DSP: runs inside an AudioWorklet
// (or a ScriptProcessor fallback). Parameters are plain fields written from the game.

export function softClip(x) {
  const c = Math.max(-3, Math.min(3, x));
  return (c * (27 + c * c)) / (27 + 9 * c * c);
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

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const TAU = Math.PI * 2;

export class EngineSynth {
  constructor(sr) {
    this.sr = sr;
    this.rpm = 0; this.airspeed = 0; this.groundRoll = 0; this.stall = 0; this.alive = 1; this.cockpit = 0; this.volume = 1; this.rain = 0;
    this.sRain = 0; this.rainLP = 0;
    this.sRpm = 0; this.sAir = 0; this.sRoll = 0; this.sStall = 0; this.sAlive = 1; this.sVol = 0; this.sCock = 0;
    this.phase = 0; this.cam = 0; this.hornPh = 0; this.gustPh = 0;
    this.n = new Noise32(0x12345678); this.n2 = new Noise32(0x0badf00d);
    this.nlp = 0; this.wl1 = 0; this.wl2 = 0; this.wr1 = 0; this.wr2 = 0; this.brown = 0; this.outLP = 0;
  }
  render(frames, L, R) {
    const sr = this.sr, n = this.n, n2 = this.n2;
    const tRpm = this.rpm, tAir = this.airspeed, tRoll = this.groundRoll, tStall = this.stall, tAlive = this.alive, tVol = this.volume, tCock = this.cockpit;
    let { sRpm, sAir, sRoll, sStall, sAlive, sVol, sCock, phase, cam, hornPh, gustPh, nlp, wl1, wl2, wr1, wr2, brown, outLP, sRain, rainLP } = this;
    const rain = this.rain;
    for (let i = 0; i < frames; i++) {
      sRpm += (tRpm - sRpm) * 0.0006;
      sAir += (tAir - sAir) * 0.0004;
      sRoll += (tRoll - sRoll) * 0.002;
      sStall += (tStall - sStall) * 0.003;
      sAlive += (tAlive - sAlive) * 0.004;
      sVol += (tVol - sVol) * 0.0015;
      sCock += (tCock - sCock) * 0.002;
      const running = sRpm > 0.01 ? 1 : 0;
      const f0 = 15 + 66 * sRpm;
      phase += f0 / sr; if (phase >= 1) phase -= 1;
      cam += (f0 * 0.25) / sr; if (cam >= 1) cam -= 1;
      const p = phase * TAU;
      let eng = Math.sin(p) * 0.55 + Math.sin(2 * p + 0.4) * 0.42 + Math.sin(3 * p + 1.1) * 0.3
        + Math.sin(4 * p) * 0.2 + Math.sin(5 * p + 0.7) * 0.12 + Math.sin(7 * p + 2) * 0.07;
      const pp = Math.max(0, Math.sin(p));
      const pulse = pp * pp * pp * pp;
      const wn = n.next();
      nlp += (wn - nlp) * (0.06 + 0.3 * sRpm);
      eng += pulse * nlp * 2.6;
      eng *= 0.85 + 0.15 * Math.sin(cam * TAU);
      eng *= (0.07 + 0.26 * sRpm) * running * sAlive;
      const V = sAir;
      const k = Math.min(0.015 + V * 0.0011, 0.35);
      const a = n.next(), b = n2.next();
      wl1 += (a - wl1) * k; wl2 += (wl1 - wl2) * k;
      wr1 += (b - wr1) * k; wr2 += (wr1 - wr2) * k;
      gustPh += 0.23 / sr; if (gustPh > 1) gustPh -= 1;
      const gust = 0.78 + 0.22 * Math.sin(gustPh * TAU) * Math.sin(gustPh * TAU * 3.3 + 1);
      const wg = Math.min(1, (V / 70) * (V / 70)) * 1.6 * gust * (1 - 0.4 * sCock);
      brown = brown * 0.996 + n2.next() * 0.03;
      const rumble = brown * sRoll * 1.4;
      hornPh += 1650 / sr; if (hornPh >= 1) hornPh -= 1;
      const horn = (Math.sin(hornPh * TAU) + 0.35 * Math.sin(hornPh * TAU * 2)) * 0.16 * sStall;
      outLP += (eng - outLP) * 0.25;
      const engOut = eng * (1 - sCock) + outLP * sCock * 1.3;
      sRain += (rain - sRain) * 0.0002;
      const rn = n2.next();
      rainLP += (rn - rainLP) * 0.5;
      const drops = n.next() > 0.9993 ? n.next() * 0.6 : 0;
      const rainS = ((rn - rainLP) * 0.22 + drops) * sRain;
      const l = engOut + wl2 * wg + rumble + horn + rainS;
      const r = engOut * 0.96 + wr2 * wg + rumble + horn + rainS * 0.9;
      L[i] += softClip(l * 1.1) * sVol * 0.72;
      R[i] += softClip(r * 1.1) * sVol * 0.72;
    }
    Object.assign(this, { sRpm, sAir, sRoll, sStall, sAlive, sVol, sCock, phase, cam, hornPh, gustPh, nlp, wl1, wl2, wr1, wr2, brown, outLP, sRain, rainLP });
  }
}

export class MusicSynth {
  constructor(sr) {
    this.sr = sr;
    this.enabled = true; this.volume = 0.75; this.gain = 0;
    this.stepLen = Math.floor((sr * 60) / 84 / 4);
    this.sampleInStep = 0; this.step = -1;
    this.rng = new Noise32(0xc0ffee11);
    this.progA = [[57, 61, 64, 66, 38], [54, 57, 62, 64, 47], [54, 57, 59, 62, 43], [55, 57, 62, 64, 45]];
    this.progB = [[55, 59, 62, 66, 40], [54, 59, 62, 67, 43], [57, 61, 64, 66, 42], [57, 61, 64, 69, 45]];
    this.penta = [74, 76, 78, 81, 83, 86, 88, 90];
    const F = (v) => new Float32Array(8).fill(v);
    this.padF = F(220); this.padP1 = F(0); this.padP2 = F(0.3); this.padP3 = F(0.6); this.padA = F(0); this.padT = F(0);
    this.padSet = 0;
    this.lpL = 0; this.bpL = 0; this.lpR = 0; this.bpR = 0; this.lfo = 0;
    this.plF = F(440); this.plP = F(0); this.plM = F(0); this.plE = F(0); this.plV = F(0); this.plPan = F(0.5); this.plNext = 0;
    this.bassF = 73; this.bassP = 0; this.bassEnv = 0; this.bassAmp = 0;
    this.kickP = 0; this.kickEnv = 0; this.kickPEnv = 0;
    this.hatEnv = 0; this.hatVel = 0; this.hatLP = 0;
    this.snEnv = 0; this.snLP = 0; this.snP = 0;
    this.leadF = 587; this.leadCur = 587; this.leadP = 0; this.leadEnv = 0; this.leadAmp = 0; this.vib = 0; this.leadIdx = 3;
    this.arpPattern = 0;
    this.arpPatterns = [[0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 3, 2, 4, 3, 1], [4, 3, 2, 1, 0, 1, 2, 3]];
    this.padSlew = 1 / (sr * 0.9);
    this.pluckDecay = Math.exp(-1 / (sr * 0.42));
    this.bassDecay = Math.exp(-1 / (sr * 0.55));
    this.kickDecay = Math.exp(-1 / (sr * 0.26));
    this.kickPDecay = Math.exp(-1 / (sr * 0.035));
    this.hatDecay = Math.exp(-1 / (sr * 0.032));
    this.snDecay = Math.exp(-1 / (sr * 0.12));
    this.leadDecay = Math.exp(-1 / (sr * 1.0));
  }
  rand() { return this.rng.next() * 0.5 + 0.5; }
  onStep(s) {
    const bar = Math.floor(s / 16), st = s % 16, cb = bar % 32;
    const chord = cb < 16 ? this.progA[Math.floor(cb / 2) % 4] : this.progB[Math.floor(cb / 2) % 4];
    const arp = cb >= 4, drums = (cb >= 8 && cb < 24) || cb >= 28, bass = cb >= 6, lead = cb >= 16 && cb < 28, snare = cb >= 16 && cb < 24;
    if (st === 0 && bar % 2 === 0) {
      const old = this.padSet * 4;
      for (let v = 0; v < 4; v++) this.padT[old + v] = 0;
      this.padSet ^= 1;
      const nw = this.padSet * 4;
      for (let v = 0; v < 4; v++) { this.padF[nw + v] = midiHz(chord[v]); this.padT[nw + v] = 0.028; }
      this.arpPattern = Math.min(2, Math.floor(this.rand() * 3));
    }
    if (arp && st % 2 === 0 && this.rand() > 0.1) {
      const idx = this.arpPatterns[this.arpPattern][Math.floor(st / 2) % 8];
      let note = idx < 4 ? chord[idx] + 12 : chord[0] + 24;
      if (this.rand() > 0.9) note += 12;
      const v = this.plNext; this.plNext = (this.plNext + 1) % 8;
      this.plF[v] = midiHz(note); this.plP[v] = 0; this.plM[v] = 0;
      this.plE[v] = 1; this.plV[v] = 0.55 + 0.45 * this.rand();
      this.plPan[v] = 0.5 + 0.35 * Math.sin(s * 0.7);
    }
    if (bass && (st === 0 || st === 7 || st === 10 || (st === 14 && this.rand() > 0.6))) {
      this.bassF = midiHz(chord[4]) * (st === 14 ? 1.5 : 1);
      this.bassEnv = st === 0 ? 1 : 0.7;
    }
    if (drums) {
      if (st === 0 || st === 8 || (st === 11 && this.rand() > 0.55)) { this.kickP = 0; this.kickEnv = 1; this.kickPEnv = 1; }
      if (st % 4 === 2) { this.hatEnv = 1; this.hatVel = 0.9; }
      else if (st % 2 === 1 && this.rand() > 0.35) { this.hatEnv = 1; this.hatVel = 0.35; }
    }
    if (snare && (st === 4 || st === 12)) { this.snEnv = 1; this.snP = 0; }
    if (lead && st % 4 === 0 && this.rand() > 0.42) {
      this.leadIdx = Math.max(0, Math.min(this.penta.length - 1, this.leadIdx + Math.round(this.rand() * 4) - 2));
      this.leadF = midiHz(this.penta[this.leadIdx]);
      this.leadEnv = 1;
    }
  }
  render(frames, L, R) {
    const target = this.enabled ? this.volume : 0;
    const inv = 1 / this.sr;
    const { padF, padP1, padP2, padP3, padA, padT, plF, plP, plM, plE, plV, plPan } = this;
    for (let i = 0; i < frames; i++) {
      this.gain += (target - this.gain) * 0.00008;
      // the arrangement keeps moving while the music is off (as in the original); only the DSP is skipped
      if (this.sampleInStep === 0) { this.step++; this.onStep(this.step); }
      this.sampleInStep++;
      if (this.sampleInStep >= this.stepLen) this.sampleInStep = 0;
      if (this.gain < 1e-5 && target === 0) continue;
      let pl = 0, pr = 0;
      for (let v = 0; v < 8; v++) {
        padA[v] += (padT[v] - padA[v]) * this.padSlew * 3;
        if (padA[v] < 1e-5 && padT[v] === 0) continue;
        const f = padF[v];
        padP1[v] += f * inv; if (padP1[v] >= 1) padP1[v] -= 1;
        padP2[v] += f * 1.0041 * inv; if (padP2[v] >= 1) padP2[v] -= 1;
        padP3[v] += f * 0.9962 * inv; if (padP3[v] >= 1) padP3[v] -= 1;
        const s = padP1[v] * 2 - 1 + (padP2[v] * 2 - 1) + (padP3[v] * 2 - 1);
        const pan = v % 4 < 2 ? 0.3 : 0.7;
        pl += s * padA[v] * (1 - pan) * 1.4;
        pr += s * padA[v] * pan * 1.4;
      }
      this.lfo += 0.06 * inv; if (this.lfo >= 1) this.lfo -= 1;
      const fc = 700 + 450 * Math.sin(this.lfo * TAU);
      const ff = 2 * Math.sin(Math.PI * fc * inv);
      this.lpL += ff * this.bpL; const hpL = pl - this.lpL - 0.9 * this.bpL; this.bpL += ff * hpL;
      this.lpR += ff * this.bpR; const hpR = pr - this.lpR - 0.9 * this.bpR; this.bpR += ff * hpR;
      let outL = this.lpL, outR = this.lpR;
      for (let v = 0; v < 8; v++) {
        if (plE[v] <= 0.0005) continue;
        plP[v] += plF[v] * inv; if (plP[v] >= 1) plP[v] -= 1;
        plM[v] += plF[v] * 3.5 * inv; if (plM[v] >= 1) plM[v] -= 1;
        const mod = Math.sin(plM[v] * TAU) * plE[v] * 1.3;
        const s = Math.sin(plP[v] * TAU + mod) * plE[v] * plV[v] * 0.085;
        plE[v] *= this.pluckDecay;
        outL += s * (1 - plPan[v]) * 2;
        outR += s * plPan[v] * 2;
      }
      this.bassEnv *= this.bassDecay;
      this.bassAmp += (this.bassEnv - this.bassAmp) * 0.004;
      this.bassP += this.bassF * inv; if (this.bassP >= 1) this.bassP -= 1;
      const bs = (Math.sin(this.bassP * TAU) + 0.22 * Math.sin(this.bassP * TAU * 2)) * this.bassAmp * 0.3;
      outL += bs; outR += bs;
      if (this.kickEnv > 0.0005) {
        this.kickPEnv *= this.kickPDecay;
        this.kickEnv *= this.kickDecay;
        this.kickP += (42 + 110 * this.kickPEnv) * inv; if (this.kickP >= 1) this.kickP -= 1;
        const k = Math.sin(this.kickP * TAU) * this.kickEnv * 0.42;
        outL += k; outR += k;
      }
      const nz = this.rng.next();
      if (this.hatEnv > 0.001) {
        this.hatEnv *= this.hatDecay;
        this.hatLP += (nz - this.hatLP) * 0.4;
        const h = (nz - this.hatLP) * this.hatEnv * this.hatVel * 0.05;
        outL += h * 0.8; outR += h * 1.2;
      }
      if (this.snEnv > 0.001) {
        this.snEnv *= this.snDecay;
        this.snLP += (nz - this.snLP) * 0.25;
        this.snP += 190 * inv; if (this.snP >= 1) this.snP -= 1;
        const sn = ((nz - this.snLP) * 0.8 + Math.sin(this.snP * TAU) * 0.5) * this.snEnv * 0.07;
        outL += sn; outR += sn;
      }
      this.leadEnv *= this.leadDecay;
      this.leadAmp += (this.leadEnv - this.leadAmp) * 0.003;
      if (this.leadAmp > 0.0005) {
        this.leadCur += (this.leadF - this.leadCur) * 0.0015;
        this.vib += 5.2 * inv; if (this.vib >= 1) this.vib -= 1;
        this.leadP += this.leadCur * (1 + 0.004 * Math.sin(this.vib * TAU)) * inv; if (this.leadP >= 1) this.leadP -= 1;
        const ph = this.leadP * TAU;
        const s = (Math.sin(ph) + 0.18 * Math.sin(2 * ph) + 0.06 * Math.sin(3 * ph)) * this.leadAmp * 0.075;
        outL += s * 0.8; outR += s * 1.1;
      }
      L[i] += softClip(outL * 1.2) * this.gain;
      R[i] += softClip(outR * 1.2) * this.gain;
    }
  }
}
