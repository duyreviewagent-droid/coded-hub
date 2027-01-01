// WebAudio graph mirroring the Mac AVAudioEngine one. Every sound is synthesised at launch.
// music -> plate reverb -> out;  ambience -> out;  sfx voices -> canyon delay -> hall reverb -> out.
import { RNG, smoothstep, mixf } from './util.js';
import { Noise32, Reso, Voice, softClip, SynthPair, Mood } from './synths.js';

export { Mood };

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.variants = {};
    this.running = false;
    this.muted = false;
    this.voices = [];
    this.scream = null;
    this.params = { rush: 0, gulls: false, rumble: false, mood: Mood.menu, on: 1 };
    this.node = null;
    this.pair = null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* ignore */ }
    try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { this.ctx = null; return; }
    this.sr = this.ctx.sampleRate;
    this.buildGraph();
    this.buildBuffers();
    this.startSynths();
  }

  /// Call from a user gesture (iOS autoplay rule).
  unlock() {
    if (!this.ctx) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (!this.unlocked) {
      this.unlocked = true;
      // a silent buffer kicks iOS into playing
      try { const b = this.ctx.createBuffer(1, 1, this.sr); const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.ctx.destination); s.start(); } catch (e) { /* ignore */ }
    }
    this.running = true;
  }

  impulse(seconds, decay, damp) {
    const ctx = this.ctx, n = Math.floor(seconds * ctx.sampleRate);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const x = Math.random() * 2 - 1;
        lp += (x - lp) * (damp + (1 - damp) * (1 - i / n));
        d[i] = lp * Math.pow(1 - i / n, decay);
      }
    }
    return b;
  }

  buildGraph() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(ctx.destination);
    // music: plate reverb, 12% wet
    this.musicIn = ctx.createGain();
    const mDry = ctx.createGain(), mWet = ctx.createGain(), plate = ctx.createConvolver();
    plate.buffer = this.impulse(1.6, 2.6, 0.5);
    mDry.gain.value = 0.88; mWet.gain.value = 0.12 * 1.5;
    this.musicIn.connect(mDry); this.musicIn.connect(plate); plate.connect(mWet);
    mDry.connect(this.master); mWet.connect(this.master);
    // ambience straight out
    this.ambIn = ctx.createGain();
    this.ambIn.connect(this.master);
    // sfx: canyon delay (0.23 s, 18% feedback, 9% wet, LP 2500) then a large hall (8% wet)
    this.sfxIn = ctx.createGain();
    const cDry = ctx.createGain(), cWet = ctx.createGain(), delay = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter();
    delay.delayTime.value = 0.23; fb.gain.value = 0.18; lp.type = 'lowpass'; lp.frequency.value = 2500;
    cDry.gain.value = 0.91; cWet.gain.value = 0.09 * 1.4;
    const canyonOut = ctx.createGain();
    this.sfxIn.connect(cDry); cDry.connect(canyonOut);
    this.sfxIn.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(cWet); cWet.connect(canyonOut);
    const hDry = ctx.createGain(), hWet = ctx.createGain(), hall = ctx.createConvolver();
    hall.buffer = this.impulse(3.2, 2.2, 0.35);
    hDry.gain.value = 0.92; hWet.gain.value = 0.08 * 1.8;
    canyonOut.connect(hDry); canyonOut.connect(hall); hall.connect(hWet);
    hDry.connect(this.master); hWet.connect(this.master);
  }

  async startSynths() {
    const ctx = this.ctx;
    try {
      if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') throw new Error('no worklet');
      await ctx.audioWorklet.addModule(new URL('./worklet.js', import.meta.url).href);
      const node = new AudioWorkletNode(ctx, 'bonefall-synth', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 2] });
      node.connect(this.musicIn, 0); node.connect(this.ambIn, 1);
      this.node = node;
      node.port.postMessage(this.params);
    } catch (e) {
      // ScriptProcessor fallback on the main thread
      const sp = ctx.createScriptProcessor(4096, 0, 4);
      const pair = this.pair = new SynthPair(this.sr);
      pair.set(this.params);
      let a0 = new Float32Array(4096), a1 = new Float32Array(4096);
      sp.onaudioprocess = (ev) => {
        const ob = ev.outputBuffer, n = ob.length;
        if (a0.length !== n) { a0 = new Float32Array(n); a1 = new Float32Array(n); }
        const L = ob.getChannelData(0), R = ob.getChannelData(1);
        pair.mus.render(n, L, R);
        pair.amb.render(n, a0, a1);
        for (let i = 0; i < n; i++) { L[i] += a0[i]; R[i] += a1[i]; }
        if (ob.numberOfChannels > 2) { ob.getChannelData(2).fill(0); ob.getChannelData(3).fill(0); }
      };
      const merger = ctx.createChannelMerger(2);
      const split = ctx.createChannelSplitter(4);
      sp.connect(split); split.connect(merger, 0, 0); split.connect(merger, 1, 1);
      merger.connect(this.master);
      this.sp = sp;
    }
  }

  /// Synth parameters: rush, gulls, rumble, mood, on.
  set(p) {
    let changed = false;
    for (const k in p) if (this.params[k] !== p[k]) { this.params[k] = p[k]; changed = true; }
    if (!changed) return;
    if (this.node) this.node.port.postMessage(p);
    if (this.pair) this.pair.set(p);
  }
  set rush(v) { const q = Math.round(v * 100) / 100; this.set({ rush: q }); }
  set mood(m) { this.set({ mood: m }); }
  set musicOn(b) { this.set({ on: b ? 1 : 0 }); }

  /// Plays a one-shot. Names with variants ("crack") pick one at random.
  play(name, volume = 1, o = {}) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return null;
    const jitter = o.jitter === undefined ? 0.05 : o.jitter, rate = o.rate === undefined ? 1 : o.rate, pan = o.pan || 0;
    let key = name;
    const nv = this.variants[name];
    if (nv) key = name + '_' + Math.floor(Math.random() * nv);
    const buf = this.buffers[key];
    if (!buf) return null;
    const v = Math.max(0, Math.min(1.5, volume));
    if (v <= 0.004) return null;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
    const g = ctx.createGain(); g.gain.value = v;
    src.connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(this.sfxIn); } else g.connect(this.sfxIn);
    src.start();
    const voice = { src, g };
    this.voices.push(voice);
    src.onended = () => { const i = this.voices.indexOf(voice); if (i >= 0) this.voices.splice(i, 1); try { g.disconnect(); } catch (e) { /* ignore */ } };
    while (this.voices.length > 24) { const old = this.voices.shift(); try { old.src.stop(); } catch (e) { /* ignore */ } if (old === this.scream) this.scream = null; }
    return voice;
  }
  startScream() { this.scream = this.play('scream', 0.75, { jitter: 0.06 }); }
  stopScream() {
    const s = this.scream; this.scream = null;
    if (s) { try { s.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); s.src.stop(this.ctx.currentTime + 0.1); } catch (e) { /* ignore */ } }
  }

  // ------------------------------------------------------------ synthesis

  make(dur, norm, gen) {
    const sr = this.sr, frames = Math.floor(dur * sr);
    const L = new Float32Array(frames), R = new Float32Array(frames);
    const out = [0, 0];
    for (let i = 0; i < frames; i++) {
      gen(i / sr, out);
      L[i] = Number.isFinite(out[0]) ? out[0] : 0; R[i] = Number.isFinite(out[1]) ? out[1] : 0;
    }
    let peak = 0;
    for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    const want = norm == null ? Math.min(0.9, peak) : norm;
    if (peak > 0) { const g = want / peak; for (let i = 0; i < frames; i++) { L[i] *= g; R[i] *= g; } }
    const fade = Math.min(frames, Math.floor(0.006 * sr));
    for (let k = 0; k < fade; k++) { const g = k / fade; L[frames - 1 - k] *= g; R[frames - 1 - k] *= g; }
    const b = this.ctx.createBuffer(2, frames, sr);
    b.copyToChannel(L, 0); b.copyToChannel(R, 1);
    return b;
  }

  setVariants(name, count, gen) {
    this.variants[name] = count;
    for (let i = 0; i < count; i++) this.buffers[name + '_' + i] = gen(i);
  }

  /// A man's voice. `vowels` are [time, F1, F2, F3] keyframes; `pitch` is a curve over 0..1.
  shout(dur, f0, seed, vowels, pitch, amp, rasp = 0.12, norm = 0.8) {
    const v = new Voice();
    v.n = new Noise32(seed);
    const nz = new Noise32((seed + 99) >>> 0);
    const fsr = this.sr, D = dur;
    let jit = 0;
    return this.make(dur, norm, (t, o) => {
      const u = t / D;
      let k = 0;
      while (k < vowels.length - 2 && vowels[k + 1][0] < u) k++;
      const a = vowels[k], b = vowels[Math.min(k + 1, vowels.length - 1)];
      const w = smoothstep(a[0], Math.max(a[0] + 0.001, b[0]), u);
      jit += (nz.next() * 0.06 - jit) * 0.003;
      const f = f0 * pitch(u) * (1 + jit);
      const s = softClip(v.run(f, mixf(a[1], b[1], w), mixf(a[2], b[2], w), mixf(a[3], b[3], w), rasp, fsr) * 1.6) * amp(u);
      o[0] = s; o[1] = s;
    });
  }

  buildBuffers() {
    const tau = 2 * Math.PI, fsr = this.sr;
    const E = Math.exp, S = Math.sin;
    // Bone snap: a hard click, a woody resonant crack, splintering ticks, and a dull thunk.
    this.setVariants('crack', 5, (v) => {
      const r = new RNG(100 + v), n = new Noise32(7 + v * 13);
      let hp = 0;
      const wood = new Reso(), wood2 = new Reso();
      const f1 = r.range(1600, 2600), f2 = r.range(3200, 4800);
      const ticks = []; for (let k = 0; k < 5; k++) ticks.push([r.range(0.004, 0.06), r.range(0.3, 0.9)]);
      return this.make(0.35, null, (t, o) => {
        const x = n.next();
        hp += (x - hp) * 0.25;
        let click = (x - hp) * E(-t * 900) * 1.2;
        for (const [tt, a] of ticks) if (t > tt) click += (x - hp) * E(-(t - tt) * 1500) * a;
        const cr = wood.run(x, f1, 7, fsr) * E(-t * 45) * 2.2 + wood2.run(x, f2, 9, fsr) * E(-t * 70) * 1.2;
        const thunk = S(tau * (140 + 80 * E(-t * 40)) * t) * E(-t * 22) * 0.7;
        const s = click + cr + thunk;
        o[0] = s; o[1] = s * 0.95;
      });
    });
    // Shatter: a crunchy burst of many micro-cracks.
    this.setVariants('crunch', 3, (v) => {
      const r = new RNG(200 + v), n = new Noise32(31 + v * 7);
      let hp = 0, lp = 0;
      const res = new Reso();
      const ticks = []; for (let k = 0; k < 22; k++) ticks.push([Math.pow(r.float(), 1.5) * 0.3, r.range(0.3, 1), r.range(1200, 5000)]);
      return this.make(0.5, null, (t, o) => {
        const x = n.next();
        hp += (x - hp) * 0.3;
        let s = 0;
        for (const [tt, a] of ticks) if (t > tt && t < tt + 0.03) s += (x - hp) * E(-(t - tt) * 700) * a;
        lp += (x - lp) * 0.05;
        s += res.run(x, ticks[Math.floor(t * 60) % ticks.length][2], 5, fsr) * E(-t * 9) * 0.8;
        s += lp * E(-t * 12) * 2;
        s += S(tau * 95 * t) * E(-t * 18) * 0.6;
        o[0] = s; o[1] = s;
      });
    });
    // Body on dirt/grass: deep thump.
    this.setVariants('thud', 4, (v) => {
      const n = new Noise32(55 + v), rr = new RNG(300 + v);
      let lp = 0;
      const f0 = rr.range(70, 100);
      return this.make(0.4, null, (t, o) => {
        const x = n.next();
        lp += (x - lp) * 0.08;
        const s = S(tau * (f0 + 60 * E(-t * 30)) * t) * E(-t * 14) + lp * E(-t * 25) * 2.5;
        o[0] = s; o[1] = s;
      });
    });
    // Body on rock: a slap with a hard edge.
    this.setVariants('smack', 4, (v) => {
      const n = new Noise32(900 + v * 5), rr = new RNG(400 + v);
      let hp = 0;
      const r1 = new Reso(), r2 = new Reso();
      const fs = rr.range(700, 1100);
      return this.make(0.4, null, (t, o) => {
        const x = n.next();
        hp += (x - hp) * 0.15;
        const s = (x - hp) * E(-t * 200) * 1.2 + r1.run(x, fs, 2, fsr) * E(-t * 40) * 2.2 +
          S(tau * (95 + 60 * E(-t * 30)) * t) * E(-t * 16) * 0.9 + r2.run(x, 200, 1.5, fsr) * E(-t * 22) * 1.2;
        o[0] = s; o[1] = s * 0.97;
      });
    });
    // Body into a tree trunk or branch: a hollow woody knock.
    this.setVariants('wood', 3, (v) => {
      const n = new Noise32(700 + v), rr = new RNG(710 + v);
      const r1 = new Reso(), r2 = new Reso();
      const f1 = rr.range(320, 420), f2 = rr.range(900, 1200);
      return this.make(0.45, null, (t, o) => {
        const x = n.next();
        const s = r1.run(x, f1, 12, fsr) * E(-t * 18) * 3 + r2.run(x, f2, 6, fsr) * E(-t * 60) * 1.6 + S(tau * 110 * t) * E(-t * 20) * 0.6;
        o[0] = s; o[1] = s;
      });
    });
    // Grit sliding on stone.
    this.setVariants('scrape', 3, (v) => {
      const n = new Noise32(600 + v), rr = new RNG(610 + v), bp = new Reso();
      return this.make(0.3, null, (t, o) => {
        const grit = rr.chance(0.02) ? rr.range(0.5, 1.5) : 1;
        const s = bp.run(n.next(), 900 + v * 300, 1.3, fsr) * S(Math.PI * t / 0.3) * grit;
        o[0] = s; o[1] = s;
      });
    });
    {
      const n = new Noise32(77), bp = new Reso(), d = 0.5;
      this.buffers.whoosh = this.make(d, 0.6, (t, o) => {
        const u = t / d;
        const s = bp.run(n.next(), 300 + 1500 * u, 2.5, fsr) * S(Math.PI * u);
        o[0] = s * 0.9; o[1] = s;
      });
    }
    this.buffers.scream = this.shout(2.6, 190, 1000, [[0, 700, 1150, 2600], [0.08, 850, 1250, 2600], [0.9, 800, 1200, 2500], [1, 700, 1100, 2500]],
      (u) => 1.0 + 0.45 * Math.min(1, u * 6) + 0.05 * S(u * 60) - 0.25 * Math.max(0, u - 0.7),
      (u) => Math.min(1, u * 20) * (u < 0.85 ? 1 : Math.max(0, 1 - (u - 0.85) / 0.15)), 0.25, 0.8);
    this.variants.ow = 4;
    this.buffers.ow_0 = this.shout(0.45, 150, 1100, [[0, 750, 1150, 2500], [0.4, 700, 1100, 2500], [0.8, 380, 800, 2400], [1, 350, 750, 2400]],
      (u) => 1.35 - 0.5 * u, (u) => Math.min(1, u * 25) * (u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3));
    this.buffers.ow_1 = this.shout(0.3, 120, 1101, [[0, 450, 900, 2400], [0.5, 500, 950, 2400], [1, 450, 900, 2400]],
      (u) => 1.1 - 0.3 * u, (u) => Math.min(1, u * 20) * Math.max(0, 1 - u * 1.1), 0.3);
    this.buffers.ow_2 = this.shout(0.6, 170, 1102, [[0, 800, 1200, 2500], [0.5, 780, 1150, 2500], [1, 600, 1000, 2400]],
      (u) => 1.3 + 0.1 * S(u * 40) - 0.4 * u, (u) => Math.min(1, u * 15) * (1 - u), 0.35);
    this.buffers.ow_3 = this.shout(0.4, 135, 1103, [[0, 300, 2200, 2900], [0.3, 700, 1200, 2500], [1, 600, 1000, 2400]],
      (u) => 1.25 - 0.4 * u, (u) => Math.min(1, u * 20) * (1 - u), 0.2);
    this.buffers.groan = this.shout(1.4, 95, 1200, [[0, 500, 900, 2400], [0.5, 550, 950, 2400], [1, 380, 800, 2300]],
      (u) => 1.1 - 0.25 * u + 0.03 * S(u * 30), (u) => Math.min(1, u * 5) * (1 - u), 0.4, 0.6);
    this.buffers.hup = this.shout(0.2, 160, 1300, [[0, 400, 1000, 2400], [1, 600, 1100, 2400]],
      (u) => 1 + 0.2 * u, (u) => Math.min(1, u * 30) * (1 - u), 0.3, 0.55);
    {
      const n = new Noise32(12), bp = new Reso();
      this.buffers.cash = this.make(1.0, 0.6, (t, o) => {
        let s = 0;
        for (const [t0, f] of [[0.08, 2093], [0.16, 2637]]) {
          if (t < t0) continue;
          const d = t - t0;
          s += (S(tau * f * d) + 0.5 * S(tau * f * 2.4 * d) * E(-d * 12)) * E(-d * 5) * Math.min(1, d * 800);
        }
        s += bp.run(n.next(), 3000, 3, fsr) * E(-t * 40) * 1.5;
        s += n.next() * (t > 0.05 && t < 0.1 ? 0.3 : 0);
        o[0] = s; o[1] = s;
      });
    }
    this.buffers.coin = this.make(0.25, 0.4, (t, o) => {
      const f = t < 0.06 ? 1976 : 2637;
      const s = S(tau * f * t) * E(-t * 14) * Math.min(1, t * 900);
      o[0] = s; o[1] = s;
    });
    this.buffers.buy = this.make(0.8, 0.55, (t, o) => {
      let s = 0;
      [1046.5, 1318.5, 1568, 2093].forEach((f, k) => { const t0 = k * 0.07; if (t >= t0) { const d = t - t0; s += S(tau * f * d) * E(-d * 6) * Math.min(1, d * 600); } });
      o[0] = s; o[1] = s;
    });
    {
      let ph = 0;
      this.buffers.nope = this.make(0.35, 0.4, (t, o) => {
        ph += 110 / fsr; if (ph > 1) ph -= 1;
        const s = (ph < 0.5 ? 1 : -1) * 0.5 * (t < 0.14 || t > 0.18 ? 1 : 0) * (1 - t / 0.35);
        o[0] = s; o[1] = s;
      });
    }
    {
      const n = new Noise32(5);
      this.buffers.click = this.make(0.03, 0.35, (t, o) => {
        const s = S(tau * 2400 * t) * E(-t * 400) * 0.4 + n.next() * E(-t * 1500) * 0.2;
        o[0] = s; o[1] = s;
      });
    }
    this.buffers.select = this.make(0.12, 0.4, (t, o) => { const s = S(tau * (900 + 900 * t / 0.12) * t) * E(-t * 20); o[0] = s; o[1] = s; });
    {
      const n = new Noise32(44); let hp = 0;
      this.buffers.drumroll = this.make(1.5, 0.55, (t, o) => {
        const x = n.next();
        hp += (x - hp) * 0.5;
        const ph = t * 30 - Math.floor(t * 30);
        const s = (x - hp) * (0.5 + 0.5 * E(-ph * 5)) * (0.25 + 0.75 * t / 1.5);
        o[0] = s; o[1] = s;
      });
    }
    {
      const n = new Noise32(45); let hp = 0;
      this.buffers.crash = this.make(2.0, 0.55, (t, o) => {
        const x = n.next();
        hp += (x - hp) * 0.45;
        const s = (x - hp) * E(-t * 2.2) + S(tau * 60 * t) * E(-t * 12) * 0.4;
        o[0] = s; o[1] = s * 0.95;
      });
    }
    {
      const n = new Noise32(48), bp = new Reso(); let lp = 0;
      this.buffers.jet = this.make(0.32, 0.6, (t, o) => {
        const x = n.next();
        lp += (x - lp) * 0.12;
        const s = (lp * 2.5 + bp.run(x, 1400, 1.2, fsr) * 0.6) * S(Math.PI * t / 0.32);
        o[0] = s; o[1] = s * 0.95;
      });
    }
    {
      const n = new Noise32(47); let lp = 0, lp2 = 0;
      this.buffers.explode = this.make(2.4, 0.85, (t, o) => {
        const x = n.next();
        lp += (x - lp) * (0.02 + 0.3 * E(-t * 6));
        lp2 += (lp - lp2) * 0.05;
        const s = x * E(-t * 40) * 0.8 + lp * E(-t * 2.5) * 3 + lp2 * E(-t * 1.2) * 4 + S(tau * (40 + 30 * E(-t * 5)) * t) * E(-t * 2) * 0.8;
        o[0] = s; o[1] = s * 0.97;
      });
    }
    {
      const n = new Noise32(46); let lp = 0;
      this.buffers.boom = this.make(1.2, 0.7, (t, o) => {
        lp += (n.next() - lp) * 0.02;
        const s = S(tau * (45 + 40 * E(-t * 8)) * t) * E(-t * 3.5) + lp * E(-t * 4) * 3;
        o[0] = s; o[1] = s;
      });
    }
  }
}
