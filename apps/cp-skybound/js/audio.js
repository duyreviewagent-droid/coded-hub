// Audio graph: engine synth (dry), music (delay → reverb), synthesized one-shot SFX, speech callouts (port of Audio.swift).
import { EngineSynth, MusicSynth, Noise32, softClip } from './synths.js';
import { smoothstep } from './util.js';

function impulse(ctx, secs, decay) {
  const n = Math.floor(ctx.sampleRate * secs);
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  const nz = new Noise32(777);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate;
      lp += (nz.next() - lp) * (0.6 - 0.45 * (t / secs));
      d[i] = lp * Math.pow(1 - t / secs, decay) * (t < 0.01 ? t / 0.01 : 1);
    }
  }
  return b;
}

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.running = false;
    this.muted = false;
    this.buffers = {};
    this.voices = [];
    // parameter mirrors (sent to the worklet ~20×/s)
    this.synth = { rpm: 0, airspeed: 0, groundRoll: 0, stall: 0, alive: 1, cockpit: 0, volume: 1, rain: 0 };
    this.music = { enabled: true, volume: 0.75 };
    this.lastSend = 0;
    this.unlockT = 0;
    this.pending = {};
    // iOS / WKWebView only count touchend / click (not pointerdown) as an audio-unlocking gesture:
    // resume (or create) the context on those too, and come back after interruptions.
    const kick = () => this.unlock();
    for (const t of ['touchend', 'pointerup', 'click', 'keydown']) window.addEventListener(t, kick, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); });
  }

  /** Must be called from a user gesture (iOS). Safe to call repeatedly. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') { this.unlockT = performance.now(); this.ctx.resume().catch(() => {}); this.primeSpeech(); }
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    // iOS: play a silent buffer inside the gesture to fully unlock output
    const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);
    ctx.resume().catch(() => {});
    this.unlockT = performance.now();
    this.primeSpeech();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);
    // music chain: delay (dotted eighth) → large hall reverb
    this.musicIn = ctx.createGain();
    const delay = ctx.createDelay(2); delay.delayTime.value = (60 / 84) * 0.75;
    const fb = ctx.createGain(); fb.gain.value = 0.32;
    const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 3200;
    const dWet = ctx.createGain(); dWet.gain.value = 0.16;
    const musicSum = ctx.createGain();
    const dDry = ctx.createGain(); dDry.gain.value = 0.84;
    this.musicIn.connect(dDry); dDry.connect(musicSum);
    this.musicIn.connect(delay); delay.connect(dlp); dlp.connect(fb); fb.connect(delay); dlp.connect(dWet); dWet.connect(musicSum);
    const verb = ctx.createConvolver(); verb.buffer = impulse(ctx, 3.2, 2.2);
    const vWet = ctx.createGain(); vWet.gain.value = 0.3;
    const vDry = ctx.createGain(); vDry.gain.value = 0.7;
    musicSum.connect(vDry); vDry.connect(this.master);
    musicSum.connect(verb); verb.connect(vWet); vWet.connect(this.master);
    // sfx: small room
    this.sfx = ctx.createGain();
    const room = ctx.createConvolver(); room.buffer = impulse(ctx, 0.6, 3);
    const rWet = ctx.createGain(); rWet.gain.value = 0.08;   // mediumRoom, wetDryMix 8
    const rDry = ctx.createGain(); rDry.gain.value = 0.92;
    this.sfx.connect(rDry); rDry.connect(this.master); this.sfx.connect(room); room.connect(rWet); rWet.connect(this.master);
    this.engineIn = ctx.createGain();
    this.engineIn.connect(this.master);
    this.startSynths().catch(() => this.startFallback());
    this.buildBuffers();
    this.running = true;
  }

  async startSynths() {
    const ctx = this.ctx;
    if (!ctx.audioWorklet) throw new Error('no worklet');
    await ctx.audioWorklet.addModule(new URL('./worklet.js', import.meta.url));
    const node = new AudioWorkletNode(ctx, 'skybound-synths', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 2] });
    node.connect(this.engineIn, 0);
    node.connect(this.musicIn, 1);
    this.node = node;
    this.send(true);
  }

  startFallback() {
    const ctx = this.ctx;
    this.fbEngine = new EngineSynth(ctx.sampleRate);
    this.fbMusic = new MusicSynth(ctx.sampleRate);
    const mk = (synth, dest) => {
      const sp = ctx.createScriptProcessor(2048, 0, 2);
      sp.onaudioprocess = (e) => {
        const L = e.outputBuffer.getChannelData(0), R = e.outputBuffer.getChannelData(1);
        L.fill(0); R.fill(0);
        synth.render(L.length, L, R);
      };
      sp.connect(dest);
      return sp;
    };
    this.sp1 = mk(this.fbEngine, this.engineIn);
    this.sp2 = mk(this.fbMusic, this.musicIn);
  }

  /** Push synth parameters (throttled). */
  send(force = false) {
    if (!this.ctx) return;
    const now = performance.now();
    if (!force && now - this.lastSend < 50) return;
    this.lastSend = now;
    if (this.node) this.node.port.postMessage({ engine: this.synth, music: this.music });
    if (this.fbEngine) { Object.assign(this.fbEngine, this.synth); Object.assign(this.fbMusic, this.music); }
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.9; }

  play(name, volume = 1) {
    if (!this.running || this.ctx.state === 'closed') return;
    // a context that is still resuming right after the unlocking tap plays the sound as soon as it runs
    if (this.ctx.state !== 'running' && performance.now() - this.unlockT > 1500) return;
    if (!this.buffers[name] && this.pending[name]) { const f = this.pending[name]; delete this.pending[name]; f(); }
    const buf = this.buffers[name];
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain(); g.gain.value = volume;
    src.connect(g); g.connect(this.sfx);
    src.start();
    const v = { src, g };
    this.voices.push(v);
    src.onended = () => { const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1); g.disconnect(); };
    if (this.voices.length > 16) { const old = this.voices.shift(); try { old.src.stop(); } catch (e) { /* already stopped */ } }
  }

  /** A sound emitted `d` metres away: quieter with range, delayed by the speed of sound. */
  playAt(name, d, volume = 1, loudness = 400) {
    const v = volume / (1 + d / loudness);
    if (v <= 0.02) return;
    const delay = d / 343;
    if (delay < 0.05) this.play(name, v); else setTimeout(() => this.play(name, v), delay * 1000);
  }

  /** iOS only lets speech start from a gesture once: speak an empty utterance inside it. */
  primeSpeech() {
    if (this.speechPrimed || !window.speechSynthesis) return;
    this.speechPrimed = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) { /* no speech */ }
  }

  voice() {
    if (this.v !== undefined && this.v) return this.v;
    const vs = speechSynthesis.getVoices();
    this.v = vs.find((v) => v.lang === 'en-US' && v.localService && /Samantha/.test(v.name))
      || vs.find((v) => v.lang === 'en-US' && v.localService) || vs.find((v) => v.lang === 'en-US') || vs.find((v) => /^en/.test(v.lang)) || null;
    return this.v;
  }

  say(text, interrupt = true) {
    if (this.muted || !window.speechSynthesis) return;
    try {
      if (interrupt && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      // AVSpeechUtterance rate 0.56 (default 0.5) · pitch 0.8 · volume 0.85, en-US voice
      u.lang = 'en-US'; u.rate = 1.12; u.pitch = 0.8; u.volume = 0.85;
      const v = this.voice(); if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch (e) { /* speech unavailable */ }
  }

  // ---- synthesized one-shots ----
  make(dur, gen) {
    const sr = this.ctx.sampleRate;
    const frames = Math.floor(dur * sr);
    const b = this.ctx.createBuffer(2, frames, sr);
    const L = b.getChannelData(0), R = b.getChannelData(1);
    const out = [0, 0];
    for (let i = 0; i < frames; i++) { gen(i / sr, out); L[i] = out[0]; R[i] = out[1]; }
    const fade = Math.min(frames, Math.floor(0.01 * sr));
    for (let k = 0; k < fade; k++) { const g = k / fade; L[frames - 1 - k] *= g; R[frames - 1 - k] *= g; }
    return b;
  }

  buildBuffers() {
    const tau = Math.PI * 2, sr = this.ctx.sampleRate;
    const n = new Noise32(99);
    const sin = Math.sin, exp = Math.exp;
    const jobs = [];
    const def = (name, dur, factory) => {
      const job = () => { if (this.pending[name] === job) delete this.pending[name]; if (!this.buffers[name]) this.buffers[name] = this.make(dur, factory()); };
      this.pending[name] = job;
      jobs.push(job);
    };
    const mono = (f) => (t, o) => { const s = f(t); o[0] = s; o[1] = s; };
    def('click', 0.06, () => mono((t) => n.next() * exp(-t * 320) * 0.5 + sin(tau * 2400 * t) * exp(-t * 180) * 0.25));
    def('blip', 0.18, () => mono((t) => sin(tau * (t < 0.07 ? 880 : 1320) * t) * exp(-t * 14) * 0.3));
    def('gear', 2.4, () => {
      let lp = 0, ph = 0;
      return (t, o) => {
        const env = smoothstep(0, 0.15, t) * (1 - smoothstep(1.9, 2.05, t));
        const f = 150 + 40 * sin(t * 2.2) + 30 * t;
        ph += f / sr;
        const motor = ((ph % 1) * 2 - 1) * 0.12 + sin(ph * tau * 2) * 0.08;
        lp += (n.next() - lp) * 0.08;
        const ct = t - 2.0;
        const clunk = ct > 0 ? (sin(tau * 70 * ct) * 0.6 + n.next() * 0.4) * exp(-ct * 22) : 0;
        const s = (motor + lp * 0.25) * env + clunk * 0.8;
        o[0] = s; o[1] = s * 0.95;
      };
    });
    def('flaps', 1.3, () => {
      let ph2 = 0;
      return mono((t) => {
        const env = smoothstep(0, 0.1, t) * (1 - smoothstep(0.95, 1.1, t));
        ph2 += 260 / sr;
        const motor = ((ph2 % 1) * 2 - 1) * 0.07 + sin(ph2 * tau * 3) * 0.05;
        const ct = t - 1.1;
        return motor * env + (ct > 0 ? n.next() * exp(-ct * 60) * 0.4 : 0);
      });
    });
    const bell = (t, f) => (t <= 0 ? 0 : (sin(tau * f * t) * exp(-t * 3.5) + sin(tau * f * 2.76 * t) * 0.35 * exp(-t * 7) + sin(tau * f * 5.4 * t) * 0.12 * exp(-t * 12)) * 0.22);
    def('chime', 1.6, () => (t, o) => {
      const a = bell(t, 1318.5), b = bell(t - 0.07, 1661.2), c = bell(t - 0.14, 1975.5);
      o[0] = a + b * 0.6 + c; o[1] = a + b + c * 0.6;
    });
    def('fanfare', 3.2, () => (t, o) => {
      const notes = [587.3, 740, 880, 1174.7, 1480, 1760];
      let l = 0, r = 0;
      notes.forEach((f, i) => { const v = bell(t - i * 0.12, f); l += v * (i % 2 === 0 ? 1 : 0.6); r += v * (i % 2 === 0 ? 0.6 : 1); });
      o[0] = l * 0.8; o[1] = r * 0.8;
    });
    def('touch', 0.45, () => {
      let bp1 = 0, bp2 = 0;
      return (t, o) => {
        const x = n.next();
        bp1 += (x - bp1) * 0.35; bp2 += (bp1 - bp2) * 0.35;
        const band = (bp1 - bp2) * 2;
        const squeal = sin(tau * (1750 + 200 * sin(t * 60)) * t) * 0.25;
        const chirp = (band * 0.5 + squeal) * exp(-t * 11);
        const thump = sin(tau * 85 * t) * exp(-t * 24) * 0.7;
        o[0] = chirp + thump; o[1] = chirp * 0.9 + thump;
      };
    });
    def('thud', 0.4, () => mono((t) => (sin(tau * 60 * t) * 0.8 + n.next() * 0.3) * exp(-t * 14)));
    def('scrape', 0.6, () => { let sc = 0; return mono((t) => { sc += (n.next() - sc) * 0.5; return (n.next() - sc) * 0.4 * exp(-t * 5); }); });
    def('crash', 4.0, () => {
      let clp = 0, clp2 = 0, crackle = 0;
      return (t, o) => {
        const boom = sin(tau * (58 - 22 * Math.min(t, 1)) * t) * exp(-t * 1.6) * 0.9;
        const cut = 0.05 + 0.4 * exp(-t * 2.5);
        const x = n.next();
        clp += (x - clp) * cut; clp2 += (clp - clp2) * cut;
        const rumble = clp2 * 2.2 * exp(-t * 0.9);
        if (n.next() > 0.9985) crackle = 1;
        crackle *= 0.97;
        const crk = crackle * n.next() * 0.5 * exp(-t * 0.6);
        const metal = (sin(tau * 331 * t) + sin(tau * 587 * t) * 0.7 + sin(tau * 1129 * t) * 0.4) * exp(-t * 3.2) * 0.12;
        const s = boom + rumble + crk + metal;
        o[0] = s * 0.95; o[1] = s;
      };
    });
    def('splash', 3.0, () => {
      let wlp = 0;
      return (t, o) => {
        wlp += (n.next() - wlp) * (0.08 + 0.3 * exp(-t * 3));
        const body = wlp * 1.6 * smoothstep(0, 0.03, t) * exp(-t * 1.4);
        const bub = sin(tau * (400 + 900 * ((t * 7.3) % 1)) * t) * 0.05 * exp(-t * 1.5) * ((t * 13) % 1 < 0.2 ? 1 : 0);
        const thump = sin(tau * 50 * t) * exp(-t * 8) * 0.8;
        const s = body + bub + thump;
        o[0] = s; o[1] = s * 0.95;
      };
    });
    def('starter', 1.5, () => {
      let sph = 0;
      return mono((t) => {
        const crank = (0.5 + 0.5 * sin(tau * 7 * t)) * (1 - smoothstep(1.0, 1.2, t));
        sph += (180 + 60 * t) / sr;
        const whine = (sin(sph * tau) * 0.1 + n.next() * 0.06) * crank;
        const ct = t - 1.05;
        return whine + (ct > 0 ? (n.next() * 0.5 + sin(tau * 45 * ct) * 0.6) * exp(-ct * 9) : 0);
      });
    });
    def('thunder', 6.0, () => {
      let tl1 = 0, tl2 = 0;
      return (t, o) => {
        const crack = t < 0.25 ? n.next() * (1 - t / 0.25) * 0.5 : 0;
        tl1 += (n.next() - tl1) * 0.02; tl2 += (tl1 - tl2) * 0.02;
        const roll = tl2 * 9 * (0.6 + 0.4 * sin(t * 3.1) * sin(t * 1.7)) * smoothstep(0, 0.3, t) * exp(-t * 0.55);
        o[0] = crack + roll; o[1] = (crack + roll) * 0.9;
      };
    });
    let gl = 0;
    def('gun', 0.09, () => (t, o) => {
      const x = n.next();
      gl += (x - gl) * 0.5;
      const s = ((x * 0.6 + gl * 0.8) * exp(-t * 60) + sin(tau * 95 * t) * exp(-t * 45) * 0.6) * 0.55;
      o[0] = s; o[1] = s * 0.9;
    });
    def('cannon', 0.35, () => mono((t) => { gl += (n.next() - gl) * 0.25; return (gl * 1.2 * exp(-t * 18) + sin(tau * (70 - 30 * t) * t) * exp(-t * 12) * 0.9) * 0.6; }));
    let rl = 0;
    def('rocket', 1.4, () => (t, o) => {
      const x = n.next();
      rl += (x - rl) * (0.08 + 0.3 * exp(-t * 3));
      const s = (rl * 1.8 + x * 0.15) * smoothstep(0, 0.03, t) * exp(-t * 1.6) * 0.7;
      o[0] = s; o[1] = s * 0.95;
    });
    def('missile', 2.0, () => mono((t) => {
      rl += (n.next() - rl) * 0.12;
      const env = smoothstep(0, 0.05, t) * exp(-t * 1.1);
      return (rl * 1.6 * env + sin(tau * (900 + 500 * t) * t) * 0.05 * env) * 0.7;
    }));
    def('release', 0.4, () => mono((t) => n.next() * exp(-t * 40) * 0.4 + sin(tau * 140 * t) * exp(-t * 20) * 0.4));
    def('whistle', 3.2, () => mono((t) => sin(tau * (1400 - (700 * t) / 3.2) * t) * 0.06 * smoothstep(0, 0.3, t) * (1 - smoothstep(2.9, 3.2, t))));
    def('switch', 0.12, () => mono((t) => (sin(tau * 1600 * t) * 0.15 + n.next() * 0.2) * exp(-t * 60)));
    const boom = (low, decay, gain) => () => {
      let a = 0, b = 0, c = 0;
      return (t, o) => {
        const x = n.next();
        const cut = 0.03 + 0.5 * exp(-t * 6);
        a += (x - a) * cut; b += (a - b) * cut; c += (b - c) * 0.02;
        const thump = sin(tau * (low + 50 * exp(-t * 8)) * t) * exp(-t * decay * 1.4);
        const crack = t < 0.05 ? x * (1 - t / 0.05) : 0;
        const s = (b * 2.2 * exp(-t * decay) + c * 6 * exp(-t * decay * 0.5) + thump * 0.9 + crack * 0.6) * gain;
        o[0] = s; o[1] = s * 0.95;
      };
    };
    def('boomS', 1.2, boom(60, 4.5, 0.7));
    def('boomM', 2.8, boom(45, 2.0, 0.9));
    def('boomL', 4.5, boom(35, 1.1, 1.0));
    def('warn', 0.5, () => mono((t) => (sin(tau * (t < 0.25 ? 740 : 587) * t) > 0 ? 0.12 : -0.12) * (1 - smoothstep(0.45, 0.5, t))));
    def('nuke', 14, () => {
      let na = 0, nb = 0, nc = 0;
      return (t, o) => {
        const x = n.next();
        na += (x - na) * (0.02 + 0.2 * exp(-t * 1.5)); nb += (na - nb) * 0.03; nc += (nb - nc) * 0.01;
        const crack = t < 0.3 ? x * (1 - t / 0.3) * 0.9 : 0;
        const rumble = (nb * 5 + nc * 14) * smoothstep(0, 0.2, t) * exp(-t * 0.22);
        const sub = sin(tau * (22 + 10 * exp(-t)) * t) * exp(-t * 0.3) * 0.8;
        const s = softClip((crack + rumble + sub) * 1.2) * 0.95;
        o[0] = s; o[1] = s * 0.97;
      };
    });
    // spread the work over a few frames so the first tap doesn't hitch
    const run = () => { const t0 = performance.now(); while (jobs.length && performance.now() - t0 < 12) jobs.shift()(); if (jobs.length) setTimeout(run, 16); };
    run();
  }
}
