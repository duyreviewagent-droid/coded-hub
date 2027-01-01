// Continuous synths (Synths.swift): engine, tyres/wind/road, passing traffic and the car radio.
// The whole factory is stringified into an AudioWorklet (ScriptProcessor fallback), so it must be self-contained.
export function CSDSP_FACTORY() {
  const softClip = x => { const c = x < -3 ? -3 : x > 3 ? 3 : x; return c * (27 + c * c) / (27 + 9 * c * c); };
  const clampf = (x, a, b) => (x < a ? a : x > b ? b : x);
  const mixf = (a, b, t) => a + (b - a) * t;
  const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
  const TAU = Math.PI * 2;
  class Noise32 { constructor(s) { this.s = s >>> 0 || 1; } next() { let s = this.s; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; this.s = s; return s / 2147483648 - 1; } }
  class Reso {
    constructor() { this.y1 = 0; this.y2 = 0; }
    run(x, f, q, sr) {
      const w = TAU * Math.min(f, sr * 0.45) / sr;
      const r = Math.max(0, 1 - w / (2 * q));
      const y = x * (1 - r) * 2 * Math.sin(w) + 2 * r * Math.cos(w) * this.y1 - r * r * this.y2;
      this.y2 = this.y1; this.y1 = y;
      return y;
    }
  }
  class LP1 { constructor() { this.y = 0; } run(x, f, sr) { const a = 1 - Math.exp(-TAU * f / sr); this.y += (x - this.y) * a; return this.y; } }
  const equalPan = p => { const a = (clampf(p, -1, 1) + 1) * Math.PI / 4; return [Math.cos(a) * 1.414, Math.sin(a) * 1.414]; };
  const polyBlep = (t, dt) => { if (t < dt) { const x = t / dt; return x + x - x * x - 1; } if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; } return 0; };
  class RNG {
    constructor(seed) { this.s = (seed >>> 0) || 1; }
    next() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0); }
    float() { return this.next() / 4294967296; }
    range(a, b) { return a + (b - a) * this.float(); }
    chance(p) { return this.float() < p; }
    int(n) { return Math.floor(this.float() * n); }
    pick(a) { return a[this.int(a.length)]; }
  }

  // ---------------- engine ----------------
  class EngineSynth {
    constructor(sr) {
      this.sr = sr;
      Object.assign(this, { rpm: 0, load: 0, on: false, crank: false, cyl: 6, diesel: false, interior: 0, damage: 0, redline: 6800, bike: false, volume: 1, popNow: false });
      this.sRPM = 0; this.sLoad = 0; this.sGain = 0; this.sInt = 0; this.sCrank = 0;
      this.phase = 0; this.lastSlot = -1; this.pulseT = 1; this.pulseAmp = 0; this.pulseW = 0.003;
      this.r1 = new Reso(); this.r2 = new Reso(); this.r3 = new Reso(); this.r4 = new Reso(); this.rc = new Reso(); this.rIn = new Reso();
      this.lpMain = new LP1(); this.lpA = new LP1(); this.lpB = new LP1(); this.lpBoom = new LP1(); this.lpPop = new LP1(); this.lpS = new LP1();
      this.noise = new Noise32(0x2545F491);
      this.whinePh = 0; this.turboPh = 0; this.starterPh = 0; this.popEnv = 0; this.clatEnv = 0;
      this.pattern = []; this.setPattern();
    }
    setPattern() {
      this.pattern = this.cyl === 8 ? [1.0, 0.72, 1.08, 0.9, 0.78, 1.1, 0.86, 1.02] : this.cyl === 4 ? [1.0, 0.95, 1.03, 0.97] : [1.0, 0.93, 1.04, 0.97, 1.02, 0.95];
    }
    render(n, L, R) {
      const sr = this.sr, dt = 1 / sr;
      if (this.pattern.length !== this.cyl) this.setPattern();
      const cyl = this.cyl, noise = this.noise;
      for (let i = 0; i < n; i++) {
        this.sRPM += (this.rpm - this.sRPM) * 0.0025;
        this.sLoad += (this.load - this.sLoad) * 0.0015;
        this.sInt += (this.interior - this.sInt) * 0.0005;
        this.sCrank += ((this.crank ? 1 : 0) - this.sCrank) * 0.002;
        const target = (this.on || this.crank) ? 1 : (this.sRPM > 60 ? this.sRPM / 800 : 0);
        this.sGain += (Math.min(1, target) - this.sGain) * 0.0008;
        if (this.sGain < 0.0005 && !this.on && !this.crank && this.popEnv < 0.001) { L[i] += 0; continue; }
        const cycleHz = Math.max(0, this.sRPM) / 120;
        this.phase += cycleHz * dt;
        if (this.phase >= 1) this.phase -= 1;
        const slot = Math.floor(this.phase * cyl) % Math.max(1, cyl);
        if (slot !== this.lastSlot) {
          this.lastSlot = slot;
          const fireRate = cycleHz * cyl;
          this.pulseW = clampf(0.4 / Math.max(fireRate, 1), 0.0007, 0.007) * (1 - this.sLoad * 0.3);
          const combust = this.on ? (0.28 + 0.72 * this.sLoad) : 0.22 * this.sCrank;
          const rough = 1 + noise.next() * (0.06 + this.damage * 0.5);
          const miss = this.damage > 0.6 && noise.next() > 1.4 - this.damage ? 0.1 : 1;
          this.pulseAmp = combust * this.pattern[slot % this.pattern.length] * rough * miss;
          this.pulseT = 0;
          if (this.diesel) this.clatEnv = 0.6 + this.sLoad * 0.4;
        }
        let exc = 0;
        if (this.pulseT < this.pulseW) exc = Math.sin(Math.PI * this.pulseT / this.pulseW) * this.pulseAmp;
        this.pulseT += dt;
        const nz = noise.next();
        const base = this.diesel ? 0.72 : (this.bike ? 1.8 : 1);
        let y = exc * 0.5;
        y += this.r1.run(exc, 78 * base, 1.4, sr) * 1.1;
        y += this.r2.run(exc, 170 * base, 2.4, sr) * 0.7;
        y += this.r3.run(exc + nz * exc * 0.4, 390 * base, 3, sr) * 0.4;
        y += this.r4.run(exc * (0.3 + this.sLoad), 1050 * base, 2, sr) * 0.25;
        y = this.lpMain.run(y, 380 + this.sLoad * 2400 + this.sRPM * 0.35, sr);
        y += this.rIn.run(nz * (Math.abs(exc) * 2 + 0.05) * this.sLoad * this.sLoad, 700 + this.sRPM * 0.35, 1.2, sr) * 0.5;
        if (this.diesel) {
          this.clatEnv *= 0.9985;
          y += this.rc.run(nz * this.clatEnv, 3200, 2.5, sr) * 0.07;
          this.turboPh += (1800 + this.sLoad * this.sRPM * 2.4) * dt;
          if (this.turboPh > 1) this.turboPh -= Math.floor(this.turboPh);
          y += Math.sin(this.turboPh * TAU) * 0.012 * this.sLoad * Math.min(1, this.sRPM / 1500);
        }
        this.whinePh += this.sRPM / 60 * 3.1 * dt;
        if (this.whinePh > 1) this.whinePh -= 1;
        y += Math.sin(this.whinePh * TAU) * 0.006 * Math.min(1, this.sRPM / 3000);
        if (this.popNow) { this.popNow = false; this.popEnv = 0.6 + Math.abs(nz) * 0.5; }
        if (this.popEnv > 0.001) { y += this.lpPop.run(noise.next() * this.popEnv, 1800, sr) * 0.9; this.popEnv *= 0.992; }
        if (this.sCrank > 0.01) {
          this.starterPh += 190 * dt;
          if (this.starterPh > 1) this.starterPh -= 1;
          const sw = Math.sin(this.starterPh * TAU) + 0.4 * Math.sin(this.starterPh * 3 * TAU) + 0.25 * nz;
          y += this.lpS.run(sw, 1400, sr) * 0.12 * this.sCrank;
        }
        y = softClip(y * 1.6) * 0.42;
        const a2 = this.lpB.run(this.lpA.run(y, 850, sr), 850, sr);
        const boom = this.lpBoom.run(y, 140, sr);
        const out = mixf(y, a2 * 1.25 + boom * 0.6, this.sInt) * this.sGain * this.volume;
        L[i] += out; R[i] += out;
      }
    }
  }

  // ---------------- road ----------------
  class RoadSynth {
    constructor(sr) {
      this.sr = sr;
      Object.assign(this, { speed: 0, gravel: 0, rumble: 0, skid: 0, scrape: 0, interior: 0, horn: false, hornF: 420, fire: 0, siren: 0, sirenPan: 0, sirenPitch: 1, sirenYelp: false, volume: 1 });
      this.sSiren = 0; this.sSirenPan = 0; this.sirenT = 0; this.sirenPh = 0; this.rSir = new Reso(); this.rSir2 = new Reso();
      this.sFire = 0; this.crk = 0; this.lpFire = new LP1(); this.rCrk = new Reso();
      this.sSpeed = 0; this.sGravel = 0; this.sRumble = 0; this.sSkid = 0; this.sScrape = 0; this.sInt = 0; this.sHorn = 0;
      this.noise = new Noise32(0x9E3779B9); this.noise2 = new Noise32(0x7F4A7C15);
      this.lpTire = new LP1(); this.lpTire2 = new LP1(); this.hpTire = new LP1(); this.lpWind = new LP1(); this.hpWind = new LP1(); this.lpR = new LP1(); this.lpG = new LP1(); this.lpIntW = new LP1();
      this.rSq = new Reso(); this.rSq2 = new Reso(); this.rScr = new Reso(); this.rH1 = new Reso(); this.rH2 = new Reso(); this.rBody = new Reso(); this.rThump = new Reso();
      this.rumPh = 0; this.sqPh = 0; this.wob = 0; this.h1 = 0; this.h2 = 0; this.grit = 0; this.thump = 0; this.gustT = 0; this.gust = 1;
    }
    kick(a) { this.thump = Math.max(this.thump, a); }
    render(n, L, R) {
      const sr = this.sr, dt = 1 / sr;
      for (let i = 0; i < n; i++) {
        this.sSpeed += (this.speed - this.sSpeed) * 0.002;
        this.sGravel += (this.gravel - this.sGravel) * 0.002;
        this.sRumble += (this.rumble - this.sRumble) * 0.01;
        this.sSkid += (this.skid - this.sSkid) * 0.004;
        this.sScrape += (this.scrape - this.sScrape) * 0.01;
        this.sInt += (this.interior - this.sInt) * 0.0005;
        this.sHorn += ((this.horn ? 1 : 0) - this.sHorn) * 0.01;
        const v = Math.max(0, this.sSpeed);
        const nn = this.noise.next(), n2 = this.noise2.next();
        const tf = 250 + v * 22;
        let tire = this.lpTire2.run(this.lpTire.run(nn, tf, sr), tf * 1.6, sr);
        tire -= this.hpTire.run(tire, 60, sr);
        let y = tire * Math.pow(Math.min(v / 30, 2.2), 1.25) * 0.55 * (1 - this.sGravel * 0.5);
        this.gustT -= dt;
        if (this.gustT <= 0) { this.gustT = 0.5 + Math.abs(n2) * 1.5; this.gust = 0.8 + Math.abs(this.noise2.next()) * 0.4; }
        let w = this.lpWind.run(n2, 700 + v * 55, sr);
        w -= this.hpWind.run(w, 180, sr);
        y += w * Math.pow(v / 35, 2) * 0.35 * this.gust;
        if (this.sRumble > 0.01) {
          this.rumPh += Math.max(1, v) / 0.3 * dt;
          if (this.rumPh > 1) this.rumPh -= Math.floor(this.rumPh);
          y += this.lpR.run(this.rumPh < 0.55 ? 1 : -1, 420, sr) * 0.45 * this.sRumble * Math.min(1, v / 8);
        }
        if (this.sGravel > 0.01) {
          if (nn > 1 - 0.02 * Math.min(1, v / 5)) this.grit = 0.6 + Math.abs(n2) * 0.6;
          this.grit *= 0.985;
          y += this.lpG.run(n2 * this.grit, 2500, sr) * this.sGravel * 0.8;
        }
        if (this.sSkid > 0.01) {
          this.wob += this.noise.next() * 0.002; this.wob *= 0.9995;
          this.sqPh += (880 + this.wob * 1800 + v * 3) * dt;
          if (this.sqPh > 1) this.sqPh -= Math.floor(this.sqPh);
          const tone = Math.sin(this.sqPh * TAU) * 0.6 + this.rSq.run(nn, 1200 + this.wob * 2000, 14, sr) * 2.5;
          y += (tone + this.rSq2.run(n2, 2600, 6, sr) * 0.8) * this.sSkid * this.sSkid * 0.3;
        }
        if (this.sScrape > 0.01) {
          const grain = Math.abs(nn) > 0.6 ? 1 : 0.35;
          y += this.rScr.run(n2 * grain, 2400 + Math.abs(nn) * 2000, 4, sr) * this.sScrape * 0.9;
        }
        if (this.thump > 0.001) { y += this.rThump.run(nn * this.thump, 55, 2.5, sr) * 2.4; this.thump *= 0.9993; }
        this.sFire += (this.fire - this.sFire) * 0.001;
        if (this.sFire > 0.005) {
          y += this.lpFire.run(n2, 380, sr) * this.sFire * 0.9;
          if (nn > 1 - 0.0015 * this.sFire) this.crk = 0.4 + Math.abs(n2) * 0.8;
          this.crk *= 0.993;
          y += this.rCrk.run(nn * this.crk, 1600 + Math.abs(n2) * 1500, 2, sr) * this.sFire * 1.2;
        }
        y = mixf(y, this.lpIntW.run(y, 1100, sr) * 1.1, this.sInt * 0.8);
        if (this.sHorn > 0.001) {
          this.h1 += this.hornF * dt; if (this.h1 > 1) this.h1 -= 1;
          this.h2 += this.hornF * 1.26 * dt; if (this.h2 > 1) this.h2 -= 1;
          const raw = (this.h1 < 0.32 ? 1 : -0.47) + (this.h2 < 0.32 ? 1 : -0.47);
          const hs = this.rH1.run(raw, 650, 1.8, sr) * 0.55 + this.rH2.run(raw, 2300, 2.5, sr) * 0.25 + this.rBody.run(raw, 420, 3, sr) * 0.3;
          y += softClip(hs * 1.5) * 0.3 * this.sHorn * (1 - this.sInt * 0.3);
        }
        const out = softClip(y * this.volume * 1.1) * 0.8;
        let oL = out, oR = out;
        this.sSiren += (this.siren - this.sSiren) * 0.002;
        this.sSirenPan += (this.sirenPan - this.sSirenPan) * 0.002;
        if (this.sSiren > 0.002) {
          this.sirenT += dt;
          const per = this.sirenYelp ? 0.32 : 4.2;
          const ph = (this.sirenT % per) / per;
          const sweep = this.sirenYelp ? ph : (0.5 - 0.5 * Math.cos(ph * TAU));
          const f = (650 + 800 * sweep) * this.sirenPitch;
          this.sirenPh += f * dt; if (this.sirenPh > 1) this.sirenPh -= 1;
          const sq = this.sirenPh < 0.5 ? 1 : -1;
          const tone = this.rSir.run(sq, 1300, 1.5, sr) * 0.6 + this.rSir2.run(sq, 2600, 3, sr) * 0.25 + sq * 0.08;
          const s = softClip(tone * 1.5) * 0.35 * this.sSiren * (1 - this.sInt * 0.4);
          const [pl, pr] = equalPan(this.sSirenPan);
          oL += s * pl; oR += s * pr;
        }
        L[i] += oL; R[i] += oR;
      }
    }
  }

  // ---------------- traffic ----------------
  class TrafficSynth {
    constructor(sr) {
      this.sr = sr; this.interior = 0; this.volume = 1; this.sInt = 0;
      this.voices = [];
      for (let k = 0; k < 6; k++) this.voices.push({ gain: 0, pan: 0, pitch: 1, truck: false, speed: 0, sGain: 0, sPan: 0, sPitch: 1, lp1: new LP1(), lp2: new LP1(), hp: new LP1(), lpE: new LP1(), ph: 0, ph2: 0 });
      this.noise = new Noise32(0x1B873593); this.lpInt = new LP1(); this.lpIntR = new LP1();
    }
    render(n, L, R) {
      const sr = this.sr, dt = 1 / sr, V = this.voices;
      let any = false;
      for (const v of V) if (v.gain > 0.0005 || v.sGain > 0.0005) any = true;
      if (!any) return;
      for (let i = 0; i < n; i++) {
        this.sInt += (this.interior - this.sInt) * 0.0005;
        let l = 0, r = 0;
        const nz = this.noise.next();
        for (let k = 0; k < V.length; k++) {
          const v = V[k];
          v.sGain += (v.gain - v.sGain) * 0.0015;
          v.sPan += (v.pan - v.sPan) * 0.002;
          v.sPitch += (v.pitch - v.sPitch) * 0.002;
          if (v.sGain < 0.0005) continue;
          const sp = Math.max(5, v.speed);
          const tf = (300 + sp * 20) * v.sPitch * (v.truck ? 0.75 : 1);
          let t = v.lp2.run(v.lp1.run(nz, tf, sr), tf * 2, sr);
          t -= v.hp.run(t, 80, sr);
          const ef = (v.truck ? 34 : 52) * (0.7 + sp / 60) * v.sPitch;
          v.ph += ef * dt; if (v.ph > 1) v.ph -= 1;
          v.ph2 += ef * 2.01 * dt; if (v.ph2 > 1) v.ph2 -= 1;
          const saw = (v.ph * 2 - 1) + 0.5 * (v.ph2 * 2 - 1);
          const eng = v.lpE.run(saw, v.truck ? 260 : 420, sr) * (v.truck ? 0.7 : 0.25);
          const s = (t * (v.truck ? 1.3 : 0.9) + eng) * v.sGain;
          const [pl, pr] = equalPan(v.sPan);
          l += s * pl; r += s * pr;
        }
        l *= 0.45; r *= 0.45;
        const il = this.lpInt.run(l, 1200, sr), ir = this.lpIntR.run(r, 1200, sr);
        l = mixf(l, il * 0.9, this.sInt * 0.85); r = mixf(r, ir * 0.9, this.sInt * 0.85);
        L[i] += softClip(l * this.volume * 1.2) * 0.8; R[i] += softClip(r * this.volume * 1.2) * 0.8;
      }
    }
  }

  // ---------------- radio ----------------
  const STATIONS = [
    { freq: '101.5', call: 'KDRV', name: 'Night Drive', style: 0 },
    { freq: '88.3', call: 'WLFM', name: 'Late Night Lo-Fi', style: 1 },
    { freq: '97.1', call: 'KROK', name: 'Classic Rock', style: 2 },
  ];
  class RadioSynth {
    constructor(sr) {
      this.sr = sr; this.station = 0; this.volume = 0.8; this.interior = 1; this.songTitle = '';
      this.playing = -2; this.staticT = 0; this.sVol = 0;
      this.bpm = 100; this.swing = 0; this.stepLen = 0; this.stepPos = 0; this.step = 0;
      this.rng = new RNG(1); this.prog = []; this.motif = []; this.keyOff = 0; this.bars = 72; this.gap = 0;
      this.notes = []; for (let i = 0; i < 28; i++) this.notes.push(this.blank());
      this.nextNote = 0;
      this.kickT = 9; this.kickA = 0; this.kickPh = 0; this.snT = 9; this.snA = 0; this.hatT = 9; this.hatA = 0; this.hatOpen = false; this.crT = 9; this.crA = 0;
      this.noise = new Noise32(0x68E31DA4);
      this.lpSn = new LP1(); this.hpHat = new LP1(); this.hpCr = new LP1(); this.crackle = 0; this.lpCrk = new LP1();
      const sc = sr / 44100;
      this.combs = [1557, 1617, 1491, 1422].map(n => new Float32Array(Math.floor(n * sc)));
      this.combIdx = [0, 0, 0, 0]; this.combLP = [0, 0, 0, 0];
      this.aps = [556, 441].map(n => new Float32Array(Math.floor(n * sc))); this.apIdx = [0, 0];
      this.spkHP = new LP1(); this.spkLP = new LP1(); this.spkLP2 = new LP1(); this.spkHPr = new LP1(); this.spkLPr = new LP1(); this.spkLP2r = new LP1();
      this.stLP = new Reso();
      this.onTitle = null;
    }
    blank() { return { kind: 0, f: 0, t: 99, dur: 0, vel: 0, pan: 0, ph: [0, 0, 0], fm: 0, lp1: new LP1(), lp2: new LP1() }; }
    newSong() {
      const rng = this.rng = new RNG((Math.random() * 4294967295) >>> 0);
      const st = STATIONS[Math.max(0, this.station)].style;
      this.step = 0; this.stepPos = 0;
      if (st === 0) {
        this.bpm = rng.range(96, 112); this.swing = 0; this.keyOff = rng.int(5) - 2;
        this.prog = rng.pick([
          [[57, [0, 3, 7]], [53, [0, 4, 7]], [48, [0, 4, 7]], [55, [0, 4, 7]]],
          [[57, [0, 3, 7]], [55, [0, 4, 7]], [53, [0, 4, 7]], [52, [0, 4, 7]]],
          [[53, [0, 4, 7]], [55, [0, 4, 7]], [57, [0, 3, 7]], [57, [0, 3, 7]]],
          [[50, [0, 3, 7]], [58, [0, 4, 7]], [53, [0, 4, 7]], [48, [0, 4, 7]]]]);
        this.bars = 64 + rng.int(3) * 8;
        this.songTitle = rng.pick(['Neon Mile', 'Headlights', 'Overdrive Heart', 'Chrome Horizon', 'Exit 88', 'Midnight Merge', 'Afterglow Highway', 'Cruise Control']);
      } else if (st === 1) {
        this.bpm = rng.range(72, 86); this.swing = 0.16; this.keyOff = rng.int(5) - 2;
        this.prog = rng.pick([
          [[50, [0, 3, 7, 10, 14]], [43, [0, 4, 10, 14, 21]], [48, [0, 4, 7, 11, 14]], [45, [0, 4, 7, 10, 13]]],
          [[53, [0, 4, 7, 11]], [52, [0, 3, 7, 10]], [50, [0, 3, 7, 10]], [48, [0, 4, 7, 11, 14]]],
          [[45, [0, 3, 7, 10, 14]], [50, [0, 3, 7, 10]], [43, [0, 4, 7, 10, 14]], [48, [0, 4, 7, 11]]]]);
        this.bars = 48 + rng.int(3) * 8;
        this.songTitle = rng.pick(['rain on the windshield', '3am rest stop', 'slow lane', 'dashboard glow', 'mile marker 40', 'coffee & cruise', 'passenger seat', 'tail lights']);
      } else {
        this.bpm = rng.range(118, 134); this.swing = 0; this.keyOff = rng.int(3) - 1;
        this.prog = rng.pick([
          [[40, [0, 7, 12]], [43, [0, 7, 12]], [45, [0, 7, 12]], [45, [0, 7, 12]]],
          [[45, [0, 7, 12]], [43, [0, 7, 12]], [38, [0, 7, 12]], [45, [0, 7, 12]]],
          [[40, [0, 7, 12]], [38, [0, 7, 12]], [45, [0, 7, 12]], [40, [0, 7, 12]]]]);
        this.bars = 64 + rng.int(2) * 8;
        this.songTitle = rng.pick(['Highway Thunder', 'Four Wheels Free', 'Open Road Blues', 'Diesel Heart', 'Long Haul', 'Radar Love Letter', 'Gasoline Sky', "Burnin' Rubber"]);
      }
      if (this.onTitle) this.onTitle(this.songTitle);
      this.stepLen = Math.floor(this.sr * 60 / this.bpm / 4);
      this.motif = [];
      let p = 0;
      while (p < 32) {
        const len = rng.pick(st === 1 ? [2, 4, 6] : [2, 2, 4, 1, 3]);
        if (rng.chance(st === 1 ? 0.55 : 0.72)) this.motif.push({ pos: p, deg: rng.int(7) - 1, len });
        p += len;
      }
    }
    scaleNote(deg, root, minor) {
      const sc = minor ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9];
      const o = Math.floor(deg / 5), i = ((deg % 5) + 5) % 5;
      return root + o * 12 + sc[i];
    }
    play(kind, midi, vel, dur, pan = 0) {
      const nt = this.notes[this.nextNote];
      nt.kind = kind; nt.f = midiHz(midi + this.keyOff); nt.t = 0; nt.dur = dur; nt.vel = vel; nt.pan = pan;
      nt.ph[0] = Math.random(); nt.ph[1] = Math.random(); nt.ph[2] = Math.random(); nt.fm = 0; nt.lp1.y = 0; nt.lp2.y = 0;
      this.nextNote = (this.nextNote + 1) % this.notes.length;
    }
    tick() {
      const st = STATIONS[Math.max(0, this.station)].style;
      const bar = Math.floor(this.step / 16), pos = this.step % 16;
      if (bar >= this.bars) { this.gap = Math.floor(this.sr * 1.2); this.newSong(); return; }
      let section;
      if (bar < 8) section = 0; else if (bar < 24) section = 1; else if (bar < 40) section = 2; else if (bar < 48) section = 3;
      else section = bar >= this.bars - 8 ? 4 : 2;
      const [root, iv] = this.prog[bar % this.prog.length];
      const spb = 60 / this.bpm / 4;
      const full = section === 2;
      if (st === 0) {
        if (section !== 3 || pos % 8 === 0) { if (pos === 0 || pos === 8 || (full && (pos === 4 || pos === 12))) this.kick(0.95); }
        if (section >= 1 && section !== 3 && (pos === 4 || pos === 12)) this.snare(0.8);
        if (section >= 1 && pos % 2 === 0) this.hat(pos % 4 === 2 ? 0.35 : 0.18, pos % 8 === 6);
        if (pos === 0 && bar % 8 === 0 && section >= 1) this.crash(0.5);
        if (pos === 0) iv.forEach((s, k) => this.play(0, root + 12 + s, 0.22, 16 * spb, (k - 1) * 0.5));
        if (section >= 1 && section !== 3) this.play(2, root - 12 + (pos % 4 === 2 ? 12 : 0), 0.5, spb * 1.6);
        if (section !== 0 || bar >= 4) {
          const arp = [0, 1, 2, 1, 2, 3, 2, 1];
          const k = arp[pos % 8] % iv.length;
          this.play(1, root + 24 + iv[k] + (arp[pos % 8] === 3 ? 12 : 0), 0.16, spb * 1.2, pos % 2 === 0 ? -0.4 : 0.4);
        }
        if (full || section === 4) this.melody(bar, pos, root, iv[1] === 3, 3, 24, 0.24, spb);
      } else if (st === 1) {
        const k2 = pos === 0 || pos === 10 || (bar % 2 === 1 && pos === 7);
        if (section >= 1 && k2) this.kick(0.7);
        if (section >= 1 && (pos === 4 || pos === 12)) this.snare(0.45);
        if (pos % 2 === 0) this.hat(0.12 + this.rng.float() * 0.1);
        if (pos === 0 || (pos === 7 && bar % 2 === 0)) for (const s of iv) this.play(4, root + 12 + s, pos === 0 ? 0.2 : 0.12, spb * (pos === 0 ? 9 : 6));
        if (section >= 1 && (pos === 0 || pos === 6 || pos === 10)) this.play(2, root - 12 + (pos === 10 ? 7 : 0), 0.45, spb * 3.5);
        if (section >= 1 && section !== 3) this.melody(bar, pos, root, iv[1] === 3, 4, 24, 0.16, spb);
      } else {
        if (section >= 1) {
          if (pos === 0 || pos === 6 || pos === 8 || (full && pos === 10)) this.kick(0.95);
          if (pos === 4 || pos === 12) this.snare(0.95);
          if (pos % 2 === 0) this.hat(pos % 4 === 0 ? 0.3 : 0.2, full && pos % 4 === 2);
          if (pos === 0 && bar % 4 === 0) this.crash(0.6);
        } else if (pos % 4 === 0) this.hat(0.25);
        if (pos % 2 === 0) {
          const mute = section === 1 || section === 0;
          const accent = pos % 8 === 0 ? 1 : 0.75;
          if (!(section === 0 && pos % 8 !== 0)) for (const s of iv) this.play(5, root + 12 + s, 0.16 * accent, mute ? spb * 1.1 : spb * 2.2);
        }
        if (section >= 1 && pos % 2 === 0) this.play(2, root, 0.5, spb * 1.8);
        if (section === 3 || (full && bar % 16 >= 8)) this.melody(bar, pos, root + 24, true, 6, 0, 0.2, spb);
      }
      this.step++;
    }
    melody(bar, pos, root, minor, kind, oct, vel, spb) {
      const p = (bar % 2) * 16 + pos;
      for (const m of this.motif) if (m.pos === p) {
        const deg = m.deg + (bar % 4 === 3 ? 2 : 0);
        this.play(kind, this.scaleNote(deg, (root % 12) + 48 + oct, minor), vel, m.len * spb * 0.95, 0.1);
      }
    }
    kick(a) { this.kickT = 0; this.kickA = a; this.kickPh = 0; }
    snare(a) { this.snT = 0; this.snA = a; }
    hat(a, open = false) { this.hatT = 0; this.hatA = a; this.hatOpen = open; }
    crash(a) { this.crT = 0; this.crA = a; }
    render(n, L, R) {
      const sr = this.sr, dt = 1 / sr;
      if (this.station !== this.playing) {
        if (this.playing !== -2) this.staticT = 0.45;
        this.playing = this.station;
        if (this.station >= 0) { this.newSong(); this.step = Math.floor(Math.floor(Math.random() * (this.bars * 16 / 2)) / 16) * 16; }
      }
      if (this.station < 0 && this.sVol < 0.0005 && this.staticT <= 0) { this.sVol = 0; return; }
      const noise = this.noise;
      for (let i = 0; i < n; i++) {
        let l = 0, r = 0;
        const on = this.station >= 0;
        this.sVol += ((on ? this.volume : 0) - this.sVol) * 0.001;
        if (on && this.gap <= 0) {
          if (this.stepPos <= 0) {
            this.tick();
            const swingOff = (this.step % 2 === 1) ? Math.floor(this.stepLen * this.swing) : -Math.floor(this.stepLen * this.swing);
            this.stepPos = this.stepLen + swingOff;
          }
          this.stepPos--;
        } else if (this.gap > 0) this.gap--;
        if (on) {
          const st = STATIONS[this.station].style;
          const nz = noise.next();
          let dry = 0, rev = 0;
          if (this.kickT < 0.5) {
            const f = 48 + 140 * Math.exp(-this.kickT * 38);
            this.kickPh += f * dt;
            const k = Math.sin(this.kickPh * TAU) * Math.exp(-this.kickT * (st === 1 ? 9 : 7)) * this.kickA;
            dry += softClip(k * 1.6) * 0.55;
            this.kickT += dt;
          }
          if (this.snT < 0.5) {
            const body = Math.sin(this.snT * 190 * TAU) * Math.exp(-this.snT * 30);
            const rattle = this.lpSn.run(nz, st === 1 ? 3500 : 7000, sr) * Math.exp(-this.snT * (st === 1 ? 22 : 14));
            const s = (body * 0.5 + rattle) * this.snA * 0.45;
            dry += s; rev += s * (st === 0 ? 1.4 : 0.5);
            this.snT += dt;
          }
          if (this.hatT < 0.4) {
            dry += (nz - this.hpHat.run(nz, 7000, sr)) * Math.exp(-this.hatT * (this.hatOpen ? 12 : 55)) * this.hatA * 0.35;
            this.hatT += dt;
          }
          if (this.crT < 2) {
            const c = (nz - this.hpCr.run(nz, 4500, sr)) * Math.exp(-this.crT * 2.2) * this.crA * 0.22;
            dry += c; rev += c * 0.3;
            this.crT += dt;
          }
          for (let k = 0; k < this.notes.length; k++) {
            const nt = this.notes[k];
            if (nt.t >= nt.dur + 1.5) continue;
            const t = nt.t;
            const rel = t > nt.dur ? Math.exp(-(t - nt.dur) * 6) : 1;
            if (rel < 0.001) { nt.t = 99; continue; }
            let s = 0;
            switch (nt.kind) {
              case 0: {
                const env = Math.min(1, t / 0.35) * rel;
                let sum = 0;
                const det = [0.996, 1.0, 1.005];
                for (let j = 0; j < 3; j++) {
                  const inc = nt.f * det[j] * dt;
                  let p = nt.ph[j] + inc; if (p >= 1) p -= 1;
                  nt.ph[j] = p;
                  sum += 2 * p - 1 - polyBlep(p, inc);
                }
                s = nt.lp2.run(nt.lp1.run(sum, 1400, sr), 2200, sr) * env * 0.35;
                break;
              }
              case 1: {
                const inc = nt.f * dt;
                let p = nt.ph[0] + inc; if (p >= 1) p -= 1; nt.ph[0] = p;
                s = nt.lp1.run(2 * p - 1 - polyBlep(p, inc), 600 + 5000 * Math.exp(-t * 14), sr) * Math.exp(-t * 7) * rel;
                break;
              }
              case 2: {
                const inc = nt.f * dt;
                let p = nt.ph[0] + inc; if (p >= 1) p -= 1; nt.ph[0] = p;
                if (st === 1) s = (Math.sin(p * TAU) + 0.25 * Math.sin(p * 2 * TAU)) * Math.min(1, t * 80) * Math.exp(-t * 1.5) * rel * 0.9;
                else s = nt.lp2.run(nt.lp1.run(2 * p - 1 - polyBlep(p, inc), 250 + 900 * Math.exp(-t * 18), sr), 900, sr) * Math.min(1, t * 200) * rel * 1.1;
                break;
              }
              case 3: {
                const vib = 1 + 0.006 * Math.sin(t * 5.5 * TAU) * Math.min(1, t * 3);
                const inc = nt.f * vib * dt;
                let p = nt.ph[0] + inc; if (p >= 1) p -= 1; nt.ph[0] = p;
                let sq = p < 0.5 ? 1 : -1;
                sq += polyBlep(p, inc); sq -= polyBlep((p + 0.5) % 1, inc);
                s = nt.lp1.run(sq, 2600, sr) * Math.min(1, t * 60) * rel * 0.5;
                break;
              }
              case 4: {
                const inc = nt.f * dt;
                let p = nt.ph[0] + inc; if (p >= 1) p -= 1; nt.ph[0] = p;
                nt.fm += nt.f * dt; if (nt.fm >= 1) nt.fm -= 1;
                const idx = 1.6 * Math.exp(-t * 5);
                const trem = 1 + 0.18 * Math.sin(t * 4.2 * TAU);
                s = Math.sin((p + idx * Math.sin(nt.fm * TAU) / TAU) * TAU) * Math.exp(-t * 1.2) * Math.min(1, t * 150) * rel * trem * 0.6;
                break;
              }
              case 5: {
                const inc = nt.f * dt;
                let p = nt.ph[0] + inc; if (p >= 1) p -= 1; nt.ph[0] = p;
                let p2 = nt.ph[1] + inc * 1.004; if (p2 >= 1) p2 -= 1; nt.ph[1] = p2;
                const d = softClip(((2 * p - 1) + (2 * p2 - 1)) * 5) * 0.5;
                s = nt.lp2.run(nt.lp1.run(d, 2800, sr), 3800, sr) * Math.min(1, t * 300) * rel * Math.exp(-t * 0.8);
                break;
              }
              default: {
                const vib = 1 + 0.01 * Math.sin(t * 6 * TAU) * Math.min(1, t * 2);
                const inc = nt.f * vib * dt;
                let p = nt.ph[0] + inc; if (p >= 1) p -= 1; nt.ph[0] = p;
                s = nt.lp1.run(softClip((2 * p - 1) * 7) * 0.45, 3200, sr) * Math.min(1, t * 200) * rel;
              }
            }
            nt.t += dt;
            const v = s * nt.vel;
            const [pl, pr] = equalPan(nt.pan * 0.6);
            l += v * pl; r += v * pr;
            rev += v * (nt.kind === 0 || nt.kind === 3 || nt.kind === 6 ? 0.5 : 0.2);
          }
          l += dry; r += dry;
          if (st === 1) {
            if (nz > 0.9992) this.crackle = 0.3 + Math.abs(noise.next()) * 0.5;
            this.crackle *= 0.9;
            const c = this.lpCrk.run(noise.next() * this.crackle, 5000, sr) * 0.3 + noise.next() * 0.004;
            l += c; r += c;
          }
          let wet = 0;
          for (let c = 0; c < 4; c++) {
            const buf = this.combs[c], idx = this.combIdx[c];
            const o = buf[idx];
            this.combLP[c] = o + (this.combLP[c] - o) * 0.3;
            buf[idx] = rev * 0.25 + this.combLP[c] * 0.8;
            this.combIdx[c] = (idx + 1) % buf.length;
            wet += o;
          }
          for (let a = 0; a < 2; a++) {
            const buf = this.aps[a], idx = this.apIdx[a];
            const o = buf[idx];
            const x = wet + o * 0.5;
            buf[idx] = x;
            wet = o - x * 0.5;
            this.apIdx[a] = (idx + 1) % buf.length;
          }
          l += wet * 0.5; r += wet * 0.45;
        }
        if (this.staticT > 0) {
          const nz = noise.next();
          const s = this.stLP.run(nz, 1800 + 1200 * Math.sin(this.staticT * 40), 0.8, sr) * 0.5 + nz * 0.08;
          l = l * 0.2 + s; r = r * 0.2 + s;
          this.staticT -= dt;
        }
        l -= this.spkHP.run(l, 70, sr); r -= this.spkHPr.run(r, 70, sr);
        l = this.spkLP2.run(this.spkLP.run(l, 9000, sr), 12000, sr);
        r = this.spkLP2r.run(this.spkLPr.run(r, 9000, sr), 12000, sr);
        const g = this.sVol * (0.35 + 0.65 * this.interior) + (this.staticT > 0 ? 0.6 : 0);
        L[i] += softClip(l * g * 1.2) * 0.8; R[i] += softClip(r * g * 1.2) * 0.8;
      }
    }
  }

  class Host {
    constructor(sr) {
      this.sr = sr;
      this.motor = new EngineSynth(sr); this.road = new RoadSynth(sr); this.traffic = new TrafficSynth(sr); this.radio = new RadioSynth(sr);
      this.master = 1; this.title = ''; this.titleDirty = false;
      this.radio.onTitle = t => { this.title = t; this.titleDirty = true; };
    }
    handle(m) {
      if (m.type === 'p') {
        Object.assign(this.motor, m.motor);
        Object.assign(this.road, m.road);
        if (m.traffic) { m.traffic.forEach((t, i) => Object.assign(this.traffic.voices[i], t)); this.traffic.interior = m.trafficInterior; this.traffic.volume = m.trafficVolume; }
        this.radio.station = m.station; this.radio.interior = m.radioInterior;
        this.master = m.master;
        if (m.kick) this.road.kick(m.kick);
        if (m.pop) this.motor.popNow = true;
      }
    }
    /// outs: [[L, R] engine+road (dry), [L, R] traffic (-> outdoor plate), [L, R] radio (-> cabin room)].
    /// The same arrays may repeat (ScriptProcessor fallback mixes everything into one pair).
    process(n, outs, post) {
      for (const [L, R] of outs) { L.fill(0); R.fill(0); }
      const [a, b, c] = outs;
      this.motor.render(n, a[0], a[1]);
      this.road.render(n, a[0], a[1]);
      this.traffic.render(n, b[0], b[1]);
      this.radio.render(n, c[0], c[1]);
      const g = this.master;
      if (g !== 1) {
        const seen = new Set();
        for (const [L, R] of outs) for (const X of [L, R]) { if (seen.has(X)) continue; seen.add(X); for (let i = 0; i < n; i++) X[i] *= g; }
      }
      if (this.titleDirty) { this.titleDirty = false; post({ type: 'title', title: this.title }); }
    }
  }
  return { Host, STATIONS };
}

export function CSDSP_WORKLET(F) {
  class P extends AudioWorkletProcessor {
    constructor() {
      super();
      this.host = new F.Host(sampleRate);
      this.port.onmessage = e => this.host.handle(e.data);
    }
    process(inputs, outputs) {
      const outs = outputs.map(o => [o[0], o[1] || o[0]]);
      while (outs.length < 3) outs.push(outs[0]);
      this.host.process(outs[0][0].length, outs, m => this.port.postMessage(m));
      return true;
    }
  }
  registerProcessor('carsim', P);
}
