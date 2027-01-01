// Sound effects and music, all made in code with Web Audio (no sound files to download).

export class Audio {
  constructor() {
    this.ctx = null; this.master = null; this.sfx = null; this.music = null;
    this.vol = { master: 0.9, music: 0.45 };
    this.noiseBuf = null; this.musicOn = false;
  }
  /// Browsers only allow audio after a tap/click, so this is called from the first input.
  unlock() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain(); this.master.gain.value = this.vol.master;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = this.vol.music; this.music.connect(this.master);
    const n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = b;
    // a quiet city bed: wind + far-off traffic
    const w = c.createBufferSource(); w.buffer = b; w.loop = true;
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 380;
    const wg = c.createGain(); wg.gain.value = 0.035;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07; const lg = c.createGain(); lg.gain.value = 0.03; lfo.connect(lg); lg.connect(wg.gain); lfo.start();
    w.connect(lp); lp.connect(wg); wg.connect(this.master); w.start();
    this.startMusic();
  }
  setVolumes(master, music) {
    this.vol.master = master; this.vol.music = music;
    if (this.master) { this.master.gain.value = master; this.music.gain.value = music; }
  }
  get t() { return this.ctx.currentTime; }

  osc(type, f0, f1, dur, vol, at = 0, dest = this.sfx) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = this.t + at;
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur, vol, type = "bandpass", f = 1200, q = 1, at = 0, f1 = null) {
    const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), t = this.t + at;
    s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(this.sfx); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  metal(f, vol, dur) { for (const k of [1, 2.76, 5.4, 8.93]) this.osc("sine", f * k, f * k * 0.995, dur / Math.sqrt(k), vol / k); }

  play(name, vol = 1) {
    if (!this.ctx || this.ctx.state !== "running") return;
    // no grunts, and nothing machine-guns: the same sound waits a moment before it can play again
    if (name === "hup" || name === "oof") return;
    const now = this.ctx.currentTime, gap = { coin: 0.07, step: 0.12, stepm: 0.12, rung: 0.1, click: 0.05, land: 0.1 }[name] ?? 0.03;
    this.last = this.last || {};
    if (this.last[name] && now - this.last[name] < gap) return;
    this.last[name] = now;
    const v = vol * (0.85 + Math.random() * 0.15);
    switch (name) {
      // a heel thump plus a soft scuff, a bit different every time
      case "step": this.noise(0.05, 0.16 * v, "lowpass", 260 + Math.random() * 80, 0.7); this.noise(0.08, 0.05 * v, "bandpass", 1800 + Math.random() * 900, 0.8, 0.02); break;
      case "stepm": this.noise(0.05, 0.12 * v, "lowpass", 300, 0.7); this.metal(380 + Math.random() * 80, 0.025 * v, 0.2); break;
      case "jump": this.noise(0.18, 0.08 * v, "bandpass", 700, 0.8, 0, 1500); break;
      case "hup": this.osc("triangle", 260, 190, 0.12, 0.08 * v); break;
      case "land": this.noise(0.14, 0.3 * v, "lowpass", 380); this.osc("sine", 80, 45, 0.12, 0.18 * v); break;
      case "landHard": this.noise(0.3, 0.45 * v, "lowpass", 500); this.osc("sine", 70, 35, 0.3, 0.35 * v); break;
      case "oof": this.osc("triangle", 200, 120, 0.22, 0.15 * v); break;
      case "mantle": this.noise(0.2, 0.18 * v, "bandpass", 1300, 0.8); break;
      case "rung": this.metal(520 + Math.random() * 60, 0.035 * v, 0.22); this.noise(0.03, 0.06 * v, "bandpass", 2500, 2); break;
      case "zipGrab": this.noise(0.5, 0.16 * v, "bandpass", 3000, 2, 0, 1200); this.metal(900, 0.04 * v, 0.3); break;
      case "creak": this.osc("sawtooth", 70, 50, 0.9, 0.06 * v); this.osc("sawtooth", 93, 71, 0.8, 0.04 * v, 0.1); break;
      case "snap": this.noise(0.4, 0.8 * v, "highpass", 900); this.metal(300, 0.2 * v, 0.6); break;
      case "crash": this.noise(0.9, 0.7 * v, "lowpass", 1400); this.metal(180, 0.2 * v, 1.0); this.metal(260, 0.12 * v, 0.8); break;
      case "coin": this.osc("sine", 1318, 1318, 0.12, 0.06 * v); this.osc("sine", 1760, 1760, 0.35, 0.05 * v, 0.06); this.osc("sine", 3520, 3520, 0.1, 0.008 * v, 0.06); break;
      case "piece": [523, 659, 784, 1046].forEach((f, i) => this.osc("triangle", f, f, 0.4, 0.15 * v, i * 0.09)); break;
      case "ding": this.osc("sine", 1568, 1568, 0.9, 0.18 * v); this.osc("sine", 2349, 2349, 0.6, 0.06 * v); break;
      case "power": [523, 659, 784, 1046].forEach((f, i) => this.osc("triangle", f, f, 0.3, 0.06 * v, i * 0.06)); break;
      case "pop": this.osc("sine", 300, 900, 0.12, 0.25 * v); this.noise(0.1, 0.2 * v, "highpass", 2000); break;
      case "wash": for (let i = 0; i < 5; i++) this.noise(0.5, 0.18 * v, "bandpass", 300 + i * 120, 2, i * 0.35, 900); break;
      case "death": this.osc("sawtooth", 300, 60, 1.1, 0.12 * v); this.noise(0.8, 0.25 * v, "lowpass", 900, 1, 0, 200); break;
      case "register": this.metal(2200, 0.1 * v, 0.5); this.osc("square", 1046, 1046, 0.1, 0.05 * v, 0.08); this.noise(0.15, 0.2 * v, "highpass", 4000, 1, 0.02); break;
      case "rivet": for (let i = 0; i < 4; i++) this.noise(0.04, 0.35 * v, "bandpass", 3000, 3, i * 0.07); break;
      case "weld": this.noise(0.6, 0.15 * v, "highpass", 5000, 1); break;
      case "clang": this.metal(240 + Math.random() * 40, 0.22 * v, 1.2); break;
      case "twang": this.osc("sawtooth", 180, 150, 0.6, 0.08 * v); this.metal(500, 0.06 * v, 0.6); break;
      case "error": this.osc("triangle", 220, 210, 0.12, 0.08 * v); this.osc("triangle", 175, 165, 0.16, 0.08 * v, 0.1); break;
      case "click": this.osc("sine", 1800, 1200, 0.04, 0.08 * v); break;
      case "paperOpen": this.noise(0.3, 0.2 * v, "highpass", 2500, 0.7); break;
      case "paperClose": this.noise(0.22, 0.15 * v, "highpass", 2000, 0.7); break;
      case "door": this.osc("sawtooth", 110, 80, 1.0, 0.05 * v); this.noise(0.8, 0.15 * v, "lowpass", 600); break;
      case "bounce": this.osc("sine", 180, 720, 0.25, 0.3 * v); this.metal(330, 0.05 * v, 0.4); break;
      case "smash": this.noise(0.35, 0.6 * v, "bandpass", 900, 0.7); this.osc("triangle", 140, 60, 0.2, 0.3 * v); break;
      case "vend": this.osc("triangle", 660, 660, 0.08, 0.05 * v); this.osc("triangle", 880, 880, 0.08, 0.05 * v, 0.1); this.noise(0.25, 0.3 * v, "lowpass", 400, 1, 0.3); break;
      case "flap": for (let i = 0; i < 6; i++) this.noise(0.05, 0.15 * v, "bandpass", 1800 + Math.random() * 800, 1.5, i * 0.045); break;
      case "victory": [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.osc("triangle", f, f, 0.5, 0.14 * v, i * 0.13)); break;
    }
  }

  // ---- music: a slow, warm loop that changes chords every bar
  startMusic() {
    if (this.musicOn) return;
    this.musicOn = true;
    const c = this.ctx;
    const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]];
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const bar = 4.2;
    let next = c.currentTime + 0.5, i = 0;
    const verb = c.createConvolver();
    const n = c.sampleRate * 2.5, ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let k = 0; k < n; k++) d[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / n, 3); }
    verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.5; verb.connect(vg); vg.connect(this.music);
    const pad = (f, t, dur, vol) => {
      for (const det of [-6, 6]) {
        const o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
        o.type = "sawtooth"; o.frequency.value = f; o.detune.value = det;
        lp.type = "lowpass"; lp.frequency.value = 900;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 1.2); g.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(lp); lp.connect(g); g.connect(this.music); g.connect(verb); o.start(t); o.stop(t + dur + 0.1);
      }
    };
    const pluck = (f, t, vol) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = "triangle"; o.frequency.value = f;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(g); g.connect(this.music); g.connect(verb); o.start(t); o.stop(t + 1);
    };
    const kick = (t) => {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
      g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g); g.connect(this.music); o.start(t); o.stop(t + 0.35);
    };
    const hat = (t, v) => {
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noiseBuf; f.type = "highpass"; f.frequency.value = 7000;
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      s.connect(f); f.connect(g); g.connect(this.music); s.start(t, Math.random()); s.stop(t + 0.06);
    };
    const schedule = () => {
      while (next < c.currentTime + 2) {
        const ch = chords[i % chords.length];
        for (const m of ch) pad(hz(m), next, bar + 0.6, 0.012);
        const bass = c.createOscillator(), bg = c.createGain();
        bass.type = "sine"; bass.frequency.value = hz(ch[0] - 12);
        bg.gain.setValueAtTime(0.0001, next); bg.gain.linearRampToValueAtTime(0.12, next + 0.05); bg.gain.linearRampToValueAtTime(0.0001, next + bar);
        bass.connect(bg); bg.connect(this.music); bass.start(next); bass.stop(next + bar + 0.1);
        const beat = bar / 8;
        const pattern = [0, 2, 1, 3, 2, 1, 3, 2];
        for (let k = 0; k < 8; k++) {
          if (i >= 2) hat(next + k * beat, k % 2 ? 0.02 : 0.035);
          if (i >= 4 && (k === 0 || k === 4 || (k === 6 && i % 2))) kick(next + k * beat);
          if ((k + i) % 3 !== 1) pluck(hz(ch[pattern[k]] + 12), next + k * beat, 0.035);
        }
        next += bar; i++;
      }
    };
    schedule();
    setInterval(schedule, 500);
  }
}
