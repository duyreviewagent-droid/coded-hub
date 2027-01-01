'use strict';
// Music + sound effects, all made live with Web Audio (no sound files).
// The music changes with how far you're zoomed: deep space drones, warm Earth chords,
// glassy micro-world arpeggios and a shimmering quantum fizz at the bottom.

const AU_ = { ctx: null, music: true, sfx: true };
const MUSIC = (() => {
  let ctx, master, musicBus, sfxBus, verb, zones = {}, next = 0, step = 0, windSrc, windFilt, windGain, started = false;
  const BPM = 72, S16 = 60 / BPM / 4;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  function impulse(sec, decay) {
    const n = ctx.sampleRate * sec, b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return b;
  }
  function noiseBuf(sec) { const n = ctx.sampleRate * sec, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return b; }

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); AU_.ctx = ctx;
    master = ctx.createDynamicsCompressor(); master.threshold.value = -14; master.ratio.value = 3;
    const out = ctx.createGain(); out.gain.value = 0.9; master.connect(out); out.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = AU_.music ? 0.55 : 0; musicBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = AU_.sfx ? 0.8 : 0; sfxBus.connect(master);
    verb = ctx.createConvolver(); verb.buffer = impulse(4.5, 2.6);
    const vg = ctx.createGain(); vg.gain.value = 0.6; verb.connect(vg); vg.connect(musicBus);
    for (const z of ['space', 'earth', 'micro', 'quantum']) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(musicBus);
      const send = ctx.createGain(); send.gain.value = z === 'earth' ? 0.35 : 0.7; g.connect(send); send.connect(verb);
      zones[z] = { g, w: 0 };
    }
    // the zoom wind
    windSrc = ctx.createBufferSource(); windSrc.buffer = noiseBuf(3); windSrc.loop = true;
    windFilt = ctx.createBiquadFilter(); windFilt.type = 'bandpass'; windFilt.Q.value = 1.2; windFilt.frequency.value = 600;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    windSrc.connect(windFilt); windFilt.connect(windGain); windGain.connect(sfxBus); windSrc.start();
  }
  function start() { init(); if (!ctx) return; if (ctx.state === 'suspended') ctx.resume(); if (!started) { started = true; next = ctx.currentTime + 0.1; setInterval(tick, 50); } }

  // ---------- instruments ----------
  function env(g, t, a, peak, d, sustainT) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + (sustainT || 0)); g.gain.exponentialRampToValueAtTime(0.0001, t + a + (sustainT || 0) + d); }
  function pad(dest, t, notes, dur, o = {}) {
    for (const m of notes) for (const det of [-7, 6]) {
      const osc = ctx.createOscillator(); osc.type = o.type || 'sawtooth'; osc.frequency.value = mtof(m); osc.detune.value = det;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.cut || 700; f.Q.value = 0.4;
      const g = ctx.createGain(); env(g, t, dur * 0.35, (o.vol || 0.03) / notes.length * 3, dur * 0.6, dur * 0.1);
      osc.connect(f); f.connect(g); g.connect(dest); osc.start(t); osc.stop(t + dur * 1.1);
    }
  }
  function bell(dest, t, m, vol = 0.06, dec = 3) {
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
    car.frequency.value = mtof(m); mod.frequency.value = mtof(m) * 3.5; mg.gain.setValueAtTime(mtof(m) * 2, t); mg.gain.exponentialRampToValueAtTime(1, t + dec);
    mod.connect(mg); mg.connect(car.frequency); car.connect(g); g.connect(dest);
    env(g, t, 0.005, vol, dec); car.start(t); mod.start(t); car.stop(t + dec + 0.1); mod.stop(t + dec + 0.1);
  }
  function pluck(dest, t, m, vol = 0.05, dec = 0.9, type = 'triangle') {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = type; o.frequency.value = mtof(m); f.type = 'lowpass'; f.frequency.setValueAtTime(3500, t); f.frequency.exponentialRampToValueAtTime(400, t + dec);
    o.connect(f); f.connect(g); g.connect(dest); env(g, t, 0.004, vol, dec); o.start(t); o.stop(t + dec + 0.05);
  }
  function sub(dest, t, m, dur, vol = 0.08) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = mtof(m); o.connect(g); g.connect(dest); env(g, t, dur * 0.3, vol, dur * 0.6, dur * 0.1); o.start(t); o.stop(t + dur * 1.05); }
  function blip(dest, t, m, vol = 0.03) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(mtof(m), t); o.frequency.exponentialRampToValueAtTime(mtof(m + 12), t + 0.08);
    o.connect(g); g.connect(dest); env(g, t, 0.003, vol, 0.12); o.start(t); o.stop(t + 0.2);
  }
  function fizz(dest, t, dur, vol = 0.02, freq = 4000) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf(dur + 0.1);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 8;
    const g = ctx.createGain(); env(g, t, dur * 0.5, vol, dur * 0.5);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t); s.stop(t + dur + 0.1);
  }

  // ---------- songs (one bar = 16 steps) ----------
  const SONG = {
    space: { chords: [[50, 57, 64, 65], [46, 53, 57, 62], [41, 48, 57, 64], [48, 55, 62, 67]], scale: [62, 64, 65, 69, 72, 74, 76, 81] },
    earth: { chords: [[48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 55, 59]], scale: [60, 62, 64, 67, 69, 72, 74, 76] },
    micro: { chords: [[52, 59, 63, 66], [48, 55, 62, 66], [50, 57, 61, 64], [47, 54, 59, 63]], scale: [64, 66, 68, 71, 73, 75, 78, 80] },
    quantum: { chords: [[48, 54, 58, 64], [50, 56, 60, 66], [46, 52, 56, 62], [44, 50, 54, 60]], scale: [72, 74, 76, 78, 80, 82, 84, 86] },
  };
  function tick() {
    if (!ctx) return;
    while (next < ctx.currentTime + 0.25) { play(step, next); step++; next += S16; }
  }
  function play(s, t) {
    const bar = Math.floor(s / 16), b = s % 16, chordI = Math.floor(bar / 2) % 4;
    for (const name in zones) {
      const z = zones[name]; if (z.w < 0.02) continue;
      const song = SONG[name], ch = song.chords[chordI], dest = z.g, R = Math.random;
      if (name === 'space') {
        if (b === 0 && bar % 2 === 0) { pad(dest, t, ch.slice(1), S16 * 32, { cut: 500, vol: 0.05 }); sub(dest, t, ch[0] - 12, S16 * 32, 0.09); }
        if (R() < 0.09) bell(dest, t, song.scale[(R() * song.scale.length) | 0] + 12, 0.035, 4);
      } else if (name === 'earth') {
        if (b === 0 && bar % 2 === 0) { pad(dest, t, ch, S16 * 32, { type: 'triangle', cut: 1400, vol: 0.05 }); sub(dest, t, ch[0] - 12, S16 * 32, 0.07); }
        const arp = [0, 2, 1, 3, 2, 1, 3, 2];
        if (b % 2 === 0) pluck(dest, t, ch[arp[(b / 2) % 8]] + 12, 0.04, 0.8);
        if ((b === 6 || b === 14) && R() < 0.6) pluck(dest, t, song.scale[(R() * song.scale.length) | 0] + 12, 0.03, 1.2, 'sine');
      } else if (name === 'micro') {
        if (b === 0 && bar % 2 === 0) pad(dest, t, ch.slice(1), S16 * 32, { type: 'sine', cut: 2000, vol: 0.045 });
        const arp = [0, 1, 2, 3, 2, 1];
        bell(dest, t, ch[arp[s % 6]] + 24, 0.022, 0.6);
        if (R() < 0.18) blip(dest, t + S16 * 0.5, song.scale[(R() * 8) | 0] + 12, 0.025);
      } else if (name === 'quantum') {
        if (b === 0 && bar % 2 === 0) pad(dest, t, ch, S16 * 32, { type: 'square', cut: 900, vol: 0.025 });
        if (b % 4 === 0) sub(dest, t, 36, S16 * 3, 0.1);
        if (R() < 0.35) bell(dest, t, song.scale[(R() * 8) | 0] + (R() < 0.5 ? 0 : 12), 0.018, 0.4);
        if (b % 8 === 4) fizz(dest, t, S16 * 6, 0.03, 2000 + R() * 6000);
      }
    }
  }

  // called every frame with log10(screen width in metres) and zoom speed (decades / second)
  function update(logW, vel) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const w = {
      space: smooth(clamp((logW - 7.5) / 2, 0, 1)),
      quantum: smooth(clamp((-11 - logW) / 2, 0, 1)),
    };
    w.earth = smooth(clamp((logW + 3.5) / 2, 0, 1)) * (1 - w.space);
    w.micro = (1 - w.space - w.earth - w.quantum); if (w.micro < 0) w.micro = 0;
    for (const z in zones) { zones[z].w = w[z]; zones[z].g.gain.setTargetAtTime(w[z], now, 0.4); }
    const sp = Math.min(1, Math.abs(vel) / 4);
    windGain.gain.setTargetAtTime(sp * 0.22, now, 0.08);
    windFilt.frequency.setTargetAtTime(vel < 0 ? 900 + sp * 2400 : 500 - sp * 250 + 200, now, 0.1);
  }

  // ---------- sound effects ----------
  function fx(fn) { if (!ctx || !AU_.sfx) return; fn(ctx.currentTime, sfxBus); }
  const SFX = {
    whoosh(dur, inward) { fx((t, d) => {
      const s = ctx.createBufferSource(); s.buffer = noiseBuf(dur + 0.3);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2;
      f.frequency.setValueAtTime(inward ? 300 : 3000, t); f.frequency.exponentialRampToValueAtTime(inward ? 3200 : 260, t + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + dur * 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.2);
      s.connect(f); f.connect(g); g.connect(d); s.start(t); s.stop(t + dur + 0.3);
    }); },
    click() { fx((t, d) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(1400, t + 0.05); o.connect(g); g.connect(d); env(g, t, 0.003, 0.12, 0.09); o.start(t); o.stop(t + 0.15); }); },
    tick() { fx((t, d) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = 2400; o.connect(g); g.connect(d); env(g, t, 0.001, 0.025, 0.03); o.start(t); o.stop(t + 0.05); }); },
    open() { fx((t, d) => { pluck(d, t, 76, 0.1, 0.5, 'sine'); pluck(d, t + 0.07, 83, 0.08, 0.7, 'sine'); }); },
    close() { fx((t, d) => { pluck(d, t, 79, 0.07, 0.3, 'sine'); pluck(d, t + 0.05, 72, 0.06, 0.4, 'sine'); }); },
    discover() { fx((t, d) => { [72, 76, 79, 84].forEach((m, i) => bell(d, t + i * 0.07, m, 0.07, 1.2)); }); },
    shutter() { fx((t, d) => {
      const s = ctx.createBufferSource(); s.buffer = noiseBuf(0.2);
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2000;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); g.gain.setValueAtTime(0.25, t + 0.09); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      s.connect(f); f.connect(g); g.connect(d); s.start(t); s.stop(t + 0.2);
    }); },
    arrive() { fx((t, d) => { bell(d, t, 79, 0.04, 1.5); }); },
    bump() { fx((t, d) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.15); o.connect(g); g.connect(d); env(g, t, 0.005, 0.2, 0.18); o.start(t); o.stop(t + 0.25); }); },
  };
  function setMusic(on) { AU_.music = on; if (musicBus) musicBus.gain.setTargetAtTime(on ? 0.55 : 0, ctx.currentTime, 0.2); }
  function setSfx(on) { AU_.sfx = on; if (sfxBus) sfxBus.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05); }
  return { start, update, SFX, setMusic, setSfx };
})();
const SFX = MUSIC.SFX;
