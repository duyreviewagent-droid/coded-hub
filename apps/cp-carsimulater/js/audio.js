// Audio graph (Audio.swift): four continuous synths in one AudioWorklet (ScriptProcessor fallback)
// plus synthesised one-shot buffers. Nothing is loaded from disk. Starts on the first user gesture.
import { CSDSP_FACTORY, CSDSP_WORKLET } from './dsp.js';

const F = CSDSP_FACTORY();
export const STATIONS = F.STATIONS;

// --- tiny DSP helpers for building buffers (main thread) ---
class N32 { constructor(s) { this.s = s >>> 0 || 1; } next() { let s = this.s; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; this.s = s; return s / 2147483648 - 1; } }
class Reso { constructor() { this.y1 = 0; this.y2 = 0; } run(x, f, q, sr) { const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, r = Math.max(0, 1 - w / (2 * q)); const y = x * (1 - r) * 2 * Math.sin(w) + 2 * r * Math.cos(w) * this.y1 - r * r * this.y2; this.y2 = this.y1; this.y1 = y; return y; } }
class LP1 { constructor() { this.y = 0; } run(x, f, sr) { this.y += (x - this.y) * (1 - Math.exp(-2 * Math.PI * f / sr)); return this.y; } }
/// splitmix64, bit-exact with Util.swift's RNG, so seeded buffers (crash partials) match the Mac app.
class SRNG {
  constructor(seed) { this.s = BigInt.asUintN(64, BigInt(seed)); }
  next() {
    const M = 0xFFFFFFFFFFFFFFFFn;
    this.s = (this.s + 0x9E3779B97F4A7C15n) & M;
    let z = this.s;
    z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & M;
    z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & M;
    return z ^ (z >> 31n);
  }
  float() { return Number(this.next() >> 40n) / 16777216; }
  range(a, b) { return a + (b - a) * this.float(); }
}
const softClip = x => { const c = x < -3 ? -3 : x > 3 ? 3 : x; return c * (27 + c * c) / (27 + 9 * c * c); };
const TAU = Math.PI * 2;

/// Live parameters mirrored to the worklet every frame.
class Params {
  constructor() {
    this.motor = { rpm: 0, load: 0, on: false, crank: false, cyl: 6, diesel: false, interior: 0, damage: 0, redline: 6800, bike: false, volume: 1 };
    this.road = { speed: 0, gravel: 0, rumble: 0, skid: 0, scrape: 0, interior: 0, horn: false, hornF: 420, fire: 0, siren: 0, sirenPan: 0, sirenPitch: 1, sirenYelp: false, volume: 1 };
    this.traffic = Array.from({ length: 6 }, () => ({ gain: 0, pan: 0, pitch: 1, truck: false, speed: 0 }));
    this.trafficInterior = 0; this.trafficVolume = 1;
    this.station = 0; this.radioInterior = 1;
    this.kickV = 0; this.pop = false;
  }
}

export class AudioSystem {
  constructor(muted = false) {
    this.muted = muted;
    this.running = false;
    this.ctx = null;
    this.p = new Params();
    this.songTitle = '';
    this.buffers = {}; this.variants = {};
    this.motor = this.p.motor; this.road = this.p.road;
    const self = this;
    this.radio = { get station() { return self.p.station; }, set station(v) { self.p.station = v; }, get songTitle() { return self.songTitle; }, set interior(v) { self.p.radioInterior = v; } };
    this.road.kick = a => { this.p.kickV = Math.max(this.p.kickV, a); };
    this.motor.popNowFn = () => { this.p.pop = true; };
    this.traffic = { voices: this.p.traffic, set: (i, gain, pan, pitch, truck, speed) => Object.assign(this.p.traffic[i], { gain, pan, pitch, truck, speed }),
      set interior(v) { self.p.trafficInterior = v; }, set volume(v) { self.p.trafficVolume = v; } };
  }

  /// Must be called from a user gesture.
  async start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let ctx;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
    this.ctx = ctx;
    ctx.resume().catch(() => {});
    this.sr = ctx.sampleRate;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 1; this.sfxBus.connect(this.master);
    this.buildBuffers();
    // synths
    let node = null;
    try {
      if (ctx.audioWorklet && window.AudioWorkletNode) {
        const src = `const F = (${CSDSP_FACTORY.toString()})();\n(${CSDSP_WORKLET.toString()})(F);`;
        const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
        await ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        node = new AudioWorkletNode(ctx, 'carsim', { numberOfInputs: 0, numberOfOutputs: 3, outputChannelCount: [2, 2, 2] });
        node.port.onmessage = e => { if (e.data.type === 'title') this.songTitle = e.data.title; };
        this.post = m => node.port.postMessage(m);
      }
    } catch (e) { node = null; }
    if (!node) {
      const host = new F.Host(ctx.sampleRate);
      const sp = ctx.createScriptProcessor(1024, 0, 2);
      sp.onaudioprocess = ev => {
        const L = ev.outputBuffer.getChannelData(0), R = ev.outputBuffer.getChannelData(1);
        host.process(L.length, [[L, R], [L, R], [L, R]], m => { if (m.type === 'title') this.songTitle = m.title; });
      };
      node = sp;
      this.post = m => host.handle(m);
    }
    this.synthNode = node;
    if (node.numberOfOutputs >= 3) {
      // Audio.swift: engine+road straight to the mixer; traffic through an outdoor plate (7% wet);
      // radio through a small-room cabin reverb (8% wet).
      node.connect(this.master, 0);
      this.reverbSend(node, 1, 'plate', 0.07);
      this.reverbSend(node, 2, 'room', 0.08);
    } else node.connect(this.master);
    this.running = true;
  }

  /// Push the frame's synth parameters.
  flush() {
    if (!this.running) return;
    const p = this.p;
    const { popNowFn, ...motor } = p.motor;
    const { kick, ...road } = p.road;
    this.post({ type: 'p', motor, road, traffic: p.traffic, trafficInterior: p.trafficInterior, trafficVolume: p.trafficVolume,
      station: p.station, radioInterior: p.radioInterior, master: 1, kick: p.kickV, pop: p.pop });
    p.kickV = 0; p.pop = false;
  }

  /// AVAudioUnitReverb stand-in: dry/wet crossfade through a synthesised impulse response.
  reverbSend(node, out, kind, wet) {
    const ctx = this.ctx, sr = ctx.sampleRate;
    const dry = ctx.createGain(); dry.gain.value = 1 - wet;
    node.connect(dry, out); dry.connect(this.master);
    const len = Math.floor(sr * (kind === 'plate' ? 2.2 : 0.6));
    const rt60 = kind === 'plate' ? 1.8 : 0.45;
    const ir = ctx.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c), nz = new N32(kind === 'plate' ? 811 + c : 433 + c), lp = new LP1();
      const cut = kind === 'plate' ? 9000 : 4500;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        let x = nz.next() * Math.pow(10, -3 * t / rt60);
        // small room: a few discrete early reflections
        if (kind === 'room' && (i === Math.floor(sr * (0.004 + c * 0.0013)) || i === Math.floor(sr * (0.011 + c * 0.002)) || i === Math.floor(sr * 0.019))) x += 0.6;
        d[i] = lp.run(x, cut, sr) * Math.min(1, t * 2000);
      }
    }
    const conv = ctx.createConvolver(); conv.normalize = true; conv.buffer = ir;
    const wg = ctx.createGain(); wg.gain.value = wet;
    node.connect(conv, out); conv.connect(wg); wg.connect(this.master);
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.02); }
  suspend(on) { if (!this.ctx) return; if (on) this.ctx.suspend().catch(() => {}); else this.ctx.resume().catch(() => {}); }

  play(name, volume = 1, pan = 0, jitter = 0.04, rate = 1) {
    if (!this.running || this.muted) return -1;
    let key = name;
    if (this.variants[name]) key = `${name}_${(Math.random() * this.variants[name]) | 0}`;
    const buf = this.buffers[key];
    if (!buf) return -1;
    const v = Math.max(0, Math.min(1.5, volume));
    if (v <= 0.004) return -1;
    const ctx = this.ctx;
    // Audio.swift: 20 player nodes used round-robin; a new sound interrupts whatever that player had.
    if (!this.slots) { this.slots = new Array(20).fill(null); this.nextPlayer = 0; }
    const slot = this.nextPlayer;
    this.nextPlayer = (this.nextPlayer + 1) % this.slots.length;
    const prev = this.slots[slot];
    if (prev) { try { prev.stop(); } catch (e) { /* already ended */ } }
    const src = ctx.createBufferSource();
    this.slots[slot] = src;
    src.onended = () => { if (this.slots[slot] === src) this.slots[slot] = null; };
    src.buffer = buf;
    src.playbackRate.value = Math.max(0.25, Math.min(4, rate * (1 + (Math.random() * 2 - 1) * jitter)));
    const g = ctx.createGain(); g.gain.value = v;
    let last = g;
    src.connect(g);
    if (ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(pn); last = pn; }
    last.connect(this.sfxBus);
    src.start();
    return slot;
  }

  make(dur, norm, gen) {
    const sr = this.sr, n = Math.floor(dur * sr);
    const b = this.ctx.createBuffer(2, n, sr);
    const L = b.getChannelData(0), R = b.getChannelData(1);
    for (let i = 0; i < n; i++) { const [l, r] = gen(i / sr); L[i] = isFinite(l) ? l : 0; R[i] = isFinite(r) ? r : 0; }
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    const want = norm ?? Math.min(0.9, peak);
    if (peak > 0) { const g = want / peak; for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; } }
    const fade = Math.min(n, Math.floor(0.006 * sr));
    for (let k = 0; k < fade; k++) { const g = k / fade; L[n - 1 - k] *= g; R[n - 1 - k] *= g; }
    return b;
  }
  set(name, count, gen) { this.variants[name] = count; for (let i = 0; i < count; i++) this.buffers[`${name}_${i}`] = gen(i); }
  horn(dur, f, ratio, beeps) {
    let p1 = 0, p2 = 0; const lp = new LP1(), body = new Reso(), sr = this.sr;
    return this.make(dur, 0.7, t => {
      let on = 0;
      for (const [a, b] of beeps) if (t >= a && t < b) on = Math.min(1, (t - a) * 200) * Math.min(1, (b - t) * 100);
      p1 += f / sr; if (p1 > 1) p1 -= 1;
      p2 += f * ratio / sr; if (p2 > 1) p2 -= 1;
      const raw = (p1 < 0.3 ? 1 : -0.4) + (p2 < 0.3 ? 1 : -0.4);
      const s = (lp.run(raw, 2400, sr) + body.run(raw, 700, 3, sr) * 0.4) * on;
      return [s, s];
    });
  }

  buildBuffers() {
    const sr = this.sr, B = this.buffers;
    this.set('crash', 3, v => {
      const rng = new SRNG(300 + v), noise = new N32(1000 + v);
      const partials = Array.from({ length: 9 }, () => [rng.range(260, 3200), rng.range(3, 12)]);
      const lp = new LP1(), lp2 = new LP1(), res = new Reso(), res2 = new Reso();
      const tinkles = Array.from({ length: 26 }, () => [rng.range(0.08, 1.2), rng.range(2500, 7500)]).sort((a, b) => a[0] - b[0]);
      return this.make(1.8, 0.9, t => {
        const n = noise.next();
        const thump = Math.sin(TAU * (48 + 60 * Math.exp(-t * 20)) * t) * Math.exp(-t * 9) * 1.2;
        let metal = 0;
        for (const [f, d] of partials) metal += Math.sin(TAU * f * t + n * 0.3) * Math.exp(-t * d);
        metal *= 0.16 * (0.6 + 0.4 * Math.abs(n));
        const crunch = res.run(n, 900 + 600 * Math.sin(t * 23), 1.5, sr) * Math.exp(-t * 6) * 1.4;
        const grind = res2.run(n, 2200, 2, sr) * Math.exp(-t * 3) * 0.35;
        let glass = 0;
        for (const [t0, f] of tinkles) if (t > t0 && t < t0 + 0.25) glass += Math.sin(TAU * f * (t - t0)) * Math.exp(-(t - t0) * 30) * 0.2;
        const s = lp2.run(lp.run(thump + metal + crunch + grind, 6000, sr), 9000, sr) + glass;
        return [s, s * 0.95 + glass * 0.1];
      });
    });
    this.set('bump', 3, v => {
      const noise = new N32(2000 + v), res = new Reso(), f = 140 + v * 40;
      return this.make(0.35, 0.6, t => { const s = Math.sin(TAU * f * t) * Math.exp(-t * 25) + res.run(noise.next(), 1400, 2, sr) * Math.exp(-t * 30) * 0.8; return [s, s]; });
    });
    for (const [name, f, dcy] of [['tick', 2600, 260], ['tock', 1900, 300]]) {
      const noise = new N32(77), res = new Reso();
      B[name] = this.make(0.05, 0.35, t => { const s = res.run(noise.next() * Math.exp(-t * dcy), f, 6, sr) + Math.sin(TAU * f * 0.5 * t) * Math.exp(-t * 400) * 0.3; return [s, s]; });
    }
    { const noise = new N32(99), lp = new LP1(); B.shift = this.make(0.2, 0.3, t => { const s = Math.sin(TAU * 70 * t) * Math.exp(-t * 40) + lp.run(noise.next(), 800, sr) * Math.exp(-t * 60) * 0.5; return [s, s]; }); }
    { const noise = new N32(5), res = new Reso(); B.key = this.make(0.25, 0.4, t => { let s = 0; for (const t0 of [0, 0.07, 0.15]) if (t > t0) s += res.run(noise.next(), 3500, 5, sr) * Math.exp(-(t - t0) * 120); return [s, s]; }); }
    B.chime = this.make(1.6, 0.3, t => { let s = 0; for (const t0 of [0, 0.8]) if (t > t0) { const d = t - t0; s += (Math.sin(TAU * 1320 * d) + 0.4 * Math.sin(TAU * 2640 * d) + 0.2 * Math.sin(TAU * 3960 * d)) * Math.exp(-d * 5); } return [s, s]; });
    this.set('honk', 4, v => {
      const f = [390, 440, 330, 510];
      const pat = [[[0, 0.5]], [[0, 0.18], [0.26, 0.9]], [[0, 1.1]], [[0, 0.14], [0.2, 0.34], [0.42, 0.56]]];
      return this.horn(1.3, f[v], 1.26, pat[v]);
    });
    { const ph = [0, 0, 0], lp = new LP1(); B.airhorn = this.make(1.4, 0.75, t => { const on = Math.min(1, t * 30) * Math.min(1, (1.3 - t) * 20); let s = 0; [185, 233, 277].forEach((f, k) => { ph[k] += f / sr; if (ph[k] > 1) ph[k] -= 1; s += ph[k] * 2 - 1; }); s = lp.run(softClip(s * 1.3), 2200, sr) * on; return [s, s]; }); }
    this.set('boom', 2, v => {
      const noise = new N32(4000 + v), noise2 = new N32(4100 + v);
      const lpL = new LP1(), lpR = new LP1(), lp2L = new LP1(), lp2R = new LP1(), crk = new Reso();
      let ph = 0, crackle = 0;
      return this.make(4.5, 0.95, t => {
        const f = 30 + 55 * Math.exp(-t * 6);
        ph += f / sr;
        const sub = Math.sin(ph * TAU) * Math.exp(-t * 2.2) * 1.4;
        const cut = 200 + 7000 * Math.exp(-t * 3.5);
        const env = Math.min(1, t * 400) * Math.exp(-t * 1.3);
        const bl = lp2L.run(lpL.run(noise.next(), cut, sr), cut * 1.5, sr) * env * 1.6;
        const br = lp2R.run(lpR.run(noise2.next(), cut, sr), cut * 1.5, sr) * env * 1.6;
        if (t > 0.3 && noise.next() > 1 - 0.004 * Math.exp(-(t - 0.3) * 0.8)) crackle = 0.5 + Math.abs(noise2.next()) * 0.5;
        crackle *= 0.99;
        const c = crk.run(noise.next() * crackle, 2200, 2, sr) * 0.5;
        return [softClip(sub + bl + c), softClip(sub + br + c * 0.8)];
      });
    });
    { const noise = new N32(88), res = new Reso(); B.whoosh = this.make(1.0, 0.55, t => { const s = res.run(noise.next(), 300 + 900 * t, 1.2, sr) * Math.sin(Math.min(1, t) * Math.PI); return [s, s]; }); }
    { const noise = new N32(61), lp = new LP1(), hp = new LP1(); B.airbrake = this.make(1.1, 0.5, t => { let s = lp.run(noise.next(), 7000, sr); s -= hp.run(s, 1500, sr); const env = Math.min(1, t * 60) * Math.exp(-t * 2.8); return [s * env, s * env]; }); }
    { let ph = 0; const res = new Reso(); B.chirp = this.make(0.7, 0.6, t => { const f = 600 + 1100 * Math.sin(Math.min(1, t / 0.6) * Math.PI); ph += f / sr; if (ph > 1) ph -= 1; const s = res.run(ph < 0.5 ? 1 : -1, 1300, 1.5, sr) * Math.min(1, (0.7 - t) * 20); return [s, s]; }); }
    B.click = this.make(0.06, 0.3, t => { const s = Math.sin(TAU * 1800 * t) * Math.exp(-t * 90); return [s, s]; });
    { const noise = new N32(12), lp = new LP1(); B.stall = this.make(1.0, 0.5, t => { const f = 40 * (1 - t * 0.8); const s = lp.run(Math.sin(TAU * f * t) * (0.6 + 0.4 * noise.next()), 300, sr) * Math.exp(-t * 3); return [s, s]; }); }
  }
}
