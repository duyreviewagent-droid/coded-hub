// Live audio: the playback clock, song stems, crowd recordings and synthesized sound effects.
const AC = window.AudioContext || window.webkitAudioContext;
export const ctx = new AC({ latencyHint: 'interactive' });
const master = ctx.createGain(); master.gain.value = 0.9;
const limiter = ctx.createDynamicsCompressor(); limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.1;
master.connect(limiter).connect(ctx.destination);
export const musicBus = ctx.createGain(); musicBus.connect(master);
const musicLP = ctx.createBiquadFilter(); musicLP.type = 'lowpass'; musicLP.frequency.value = 20000;
const musicIn = ctx.createGain(); musicIn.connect(musicLP).connect(musicBus);
export const analyser = ctx.createAnalyser(); analyser.fftSize = 512; analyser.smoothingTimeConstant = 0.7; musicBus.connect(analyser);
const sfxBus = ctx.createGain(); sfxBus.connect(master);
const crowdBus = ctx.createGain(); crowdBus.gain.value = 0.5; crowdBus.connect(master);
const room = ctx.createConvolver();
{ const len = ctx.sampleRate * 1.6, b = ctx.createBuffer(2, len, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); } room.buffer = b; }
const roomG = ctx.createGain(); roomG.gain.value = 0.25; room.connect(roomG).connect(sfxBus);

export function setVolumes(music, sfx) { musicBus.gain.value = music; sfxBus.gain.value = sfx; crowdBus.gain.value = 0.55 * sfx; }
export function unlock() { if (ctx.state !== 'running') ctx.resume(); }

const noise = (() => { const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();

// ---------------------------------------------------------------- recordings
const rec = {};
export async function loadSamples(onOne) {
  const names = ['applause', 'hurray', 'ohh', 'crowd_0', 'crowd_1', 'crowd_2'];
  await Promise.all(names.map(async n => {
    try { const r = await fetch(`sounds/${n}.mp3`); rec[n] = await ctx.decodeAudioData(await r.arrayBuffer()); } catch (e) { console.warn('sound', n, e); }
    onOne && onOne();
  }));
}
function playRec(name, gain = 1, rate = 1, dest = crowdBus, offset = 0, dur) {
  const b = rec[name]; if (!b) return null;
  const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
  const g = ctx.createGain(); g.gain.value = gain; s.connect(g).connect(dest);
  s.start(ctx.currentTime, offset, dur); return { s, g };
}

// crowd ambience bed: three murmur recordings layered and looped, level follows the crowd's mood
let bed = null;
export function crowdBed(level) {
  if (!bed) {
    bed = ctx.createGain(); bed.gain.value = 0; const lp = ctx.createBiquadFilter(); lp.frequency.value = 3500; bed.connect(lp).connect(crowdBus);
    ['crowd_0', 'crowd_1', 'crowd_2'].forEach((n, i) => {
      const b = rec[n]; if (!b) return;
      const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = 0.94 + i * 0.05;
      const p = ctx.createStereoPanner(); p.pan.value = (i - 1) * 0.6; const g = ctx.createGain(); g.gain.value = 0.5;
      s.connect(g).connect(p).connect(bed); s.start(ctx.currentTime + i * 0.37, Math.random() * b.duration);
    });
  }
  bed.gain.setTargetAtTime(level, ctx.currentTime, 0.4);
}
export function cheer(level = 1) {
  playRec('hurray', 0.55 * level, 0.95 + Math.random() * 0.1);
  playRec('applause', 0.6 * level, 1, crowdBus, Math.random() * 2, 3.5);
  const w = playRec('crowd_' + (Math.random() * 3 | 0), 0.7 * level, 1.06); if (w) { w.g.gain.setTargetAtTime(0, ctx.currentTime + 1.6, 0.4); }
}
export function applause(level = 1) { const a = playRec('applause', 0.9 * level); const h = playRec('hurray', 0.6 * level); return a; }
export function groan(level = 1) { playRec('ohh', 0.7 * level, 0.92 + Math.random() * 0.08); }

// ---------------------------------------------------------------- synthesized effects
function env(g, t, peak, dec, a = 0.001) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setTargetAtTime(0, t + a, dec); }
function tone(type, f, peak, dec, dest = sfxBus, t = ctx.currentTime, f2) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dec * 2);
  const g = ctx.createGain(); env(g, t, peak, dec); o.connect(g).connect(dest); o.start(t); o.stop(t + dec * 8 + 0.05); return g;
}
function burst(peak, dec, type, freq, q = 1, dest = sfxBus, t = ctx.currentTime) {
  const s = ctx.createBufferSource(); s.buffer = noise; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); env(g, t, peak, dec); s.connect(f).connect(g).connect(dest); s.start(t, Math.random()); s.stop(t + dec * 8 + 0.05); return f;
}
export const sfx = {
  hitSounds: true,
  hit(judge) {
    if (!this.hitSounds) return;
    // a drumstick tap on a practice pad
    burst(0.22, 0.012, 'bandpass', 3800, 1.6); tone('triangle', 1900, 0.09, 0.012);
    tone('sine', 420, 0.12, 0.02, sfxBus, ctx.currentTime, 300);
    if (judge === 'perfect') { const g = tone('sine', 2637, 0.03, 0.08); g.connect(room); }
  },
  miss() {
    // dead, muted string clunk
    const t = ctx.currentTime;
    for (const f of [82.4, 87.3, 123.5]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 0.97, t + 0.25);
      const lp = ctx.createBiquadFilter(); lp.frequency.setValueAtTime(1400, t); lp.frequency.setTargetAtTime(250, t, 0.05);
      const g = ctx.createGain(); env(g, t, 0.09, 0.09); o.connect(lp).connect(g).connect(sfxBus); o.start(t); o.stop(t + 0.8);
    }
    burst(0.25, 0.03, 'lowpass', 400, 0.7);
  },
  ghost() { burst(0.08, 0.01, 'bandpass', 2500, 2); },
  holdEnd() { const g = tone('sine', 1568, 0.05, 0.12); g.connect(room); tone('sine', 2093, 0.035, 0.15).connect(room); },
  move() { tone('sine', 1250, 0.05, 0.015); burst(0.04, 0.006, 'highpass', 6000); },
  select() { const t = ctx.currentTime; tone('triangle', 660, 0.08, 0.04, sfxBus, t); tone('triangle', 990, 0.08, 0.06, sfxBus, t + 0.06).connect(room); burst(0.05, 0.12, 'bandpass', 2000, 0.8); },
  back() { const t = ctx.currentTime; tone('triangle', 700, 0.07, 0.04, sfxBus, t); tone('triangle', 470, 0.07, 0.06, sfxBus, t + 0.05); },
  pyro() {
    const t = ctx.currentTime;
    const f = burst(0.5, 0.35, 'bandpass', 300, 0.8); f.frequency.setValueAtTime(250, t); f.frequency.exponentialRampToValueAtTime(1600, t + 0.25); f.frequency.exponentialRampToValueAtTime(500, t + 1);
    tone('sine', 70, 0.5, 0.22, sfxBus, t, 35);
  },
  whoosh() { const t = ctx.currentTime; const f = burst(0.25, 0.25, 'bandpass', 500, 1.2); f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(3000, t + 0.3); },
  milestone() { const t = ctx.currentTime;[784, 988, 1175, 1568].forEach((f, i) => tone('triangle', f, 0.05, 0.12, sfxBus, t + i * 0.055).connect(room)); },
  click(t, accent) { tone('square', accent ? 1760 : 1320, 0.12, 0.012, sfxBus, t); burst(0.12, 0.008, 'highpass', 5000, 1, sfxBus, t); },
};

// ---------------------------------------------------------------- song playback + clock
export const player = {
  srcs: [], gains: null, start: 0, est: 0, lastPerf: 0, playing: false, rate: 1,
  play(stems, at = 0) {
    this.stop();
    const g = [ctx.createGain(), ctx.createGain()]; g.forEach(x => x.connect(musicIn));
    const t0 = ctx.currentTime + 0.12;
    this.srcs = [stems.back, stems.tap].map((b, i) => { const s = ctx.createBufferSource(); s.buffer = b; s.connect(g[i]); s.start(t0, Math.max(0, at)); return s; });
    this.gains = g; this.start = t0 - at - (stems.from || 0); this.playing = true; this.est = null;
    musicLP.frequency.cancelScheduledValues(0); musicLP.frequency.value = 20000; musicIn.gain.value = 1;
    return t0;
  },
  stop() { for (const s of this.srcs) { try { s.stop(); } catch (e) { } } this.srcs = []; this.playing = false; },
  fadeOut(sec = 1) { musicIn.gain.setTargetAtTime(0, ctx.currentTime, sec / 3); setTimeout(() => { this.stop(); musicIn.gain.value = 1; }, sec * 1000 + 100); },
  tapStem(on) { if (this.gains) this.gains[1].gain.setTargetAtTime(on ? 1 : 0.12, ctx.currentTime, on ? 0.01 : 0.03); },
  tapeStop() {
    const t = ctx.currentTime;
    for (const s of this.srcs) { s.playbackRate.setValueAtTime(1, t); s.playbackRate.linearRampToValueAtTime(0.05, t + 1.4); }
    musicLP.frequency.setValueAtTime(20000, t); musicLP.frequency.exponentialRampToValueAtTime(300, t + 1.4);
    musicIn.gain.setTargetAtTime(0, t + 1.1, 0.15);
    setTimeout(() => { this.stop(); musicIn.gain.value = 1; }, 1700);
  },
  raw() {
    // song position that is being HEARD right now (accounts for output latency)
    const ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
    if (ts && ts.contextTime > 0 && ts.performanceTime > 0) return ts.contextTime + (performance.now() - ts.performanceTime) / 1000 - this.start;
    return ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) - this.start;
  },
  // smoothed clock, call once per frame
  tick() {
    const now = performance.now(), raw = this.raw();
    if (this.est == null || ctx.state !== 'running') this.est = raw;
    else { this.est += (now - this.lastPerf) / 1000; const err = raw - this.est; if (Math.abs(err) > 0.05) this.est = raw; else this.est += err * 0.08; }
    this.lastPerf = now; return this.est;
  },
  at(perfTime) { return this.est + (perfTime - this.lastPerf) / 1000; },
};
