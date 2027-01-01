// All sound is made live with Web Audio: mechanical key clicks, monster noises, and a dark adaptive score.
const Sound = (() => {
  let ctx = null, master, sfxBus, musicBus, noiseBuf, verb;
  let musicOn = true, sfxOn = true, danger = 0, playing = false, nextBeat = 0, beat = 0, mode = "menu";

  function init() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createDynamicsCompressor(); master.threshold.value = -14; master.ratio.value = 4;
    master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = musicOn ? 0.42 : 0; musicBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // small dark room reverb
    verb = ctx.createConvolver();
    const len = ctx.sampleRate * 2.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); for (let i = 0; i < len; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    verb.buffer = ir; const vg = ctx.createGain(); vg.gain.value = 0.28; verb.connect(vg); vg.connect(master);
    setInterval(schedule, 40);
  }

  const now = () => ctx.currentTime;
  function noise(t, dur, { type = "bandpass", f = 2000, q = 1, gain = 0.3, attack = 0.001, bus = sfxBus, wet = 0 } = {}) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(bus); if (wet) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w); w.connect(verb); }
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    return fl;
  }
  function tone(t, f, dur, { type = "sine", gain = 0.2, attack = 0.005, bus = sfxBus, slide = 0, wet = 0, lp = 0 } = {}) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let last = o; if (lp) { const fl = ctx.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = lp; o.connect(fl); last = fl; }
    last.connect(g); g.connect(bus); if (wet) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w); w.connect(verb); }
    o.start(t); o.stop(t + dur + 0.05);
  }

  // A mechanical switch: plastic tick on the way down, a bottom-out thock, and a softer return click.
  function key(space) {
    if (!ctx || !sfxOn) return; const t = now(), v = 0.85 + Math.random() * 0.3;
    if (space) {
      noise(t, 0.05, { f: 1800, q: 0.9, gain: 0.22 * v });
      tone(t, 150 + Math.random() * 20, 0.09, { gain: 0.22 * v, type: "triangle", slide: 0.6 });
      noise(t + 0.004, 0.08, { f: 520, q: 2, gain: 0.18 * v });       // stabilizer rattle
      noise(t + 0.075, 0.03, { f: 3000, q: 1.5, gain: 0.07 * v });
    } else {
      noise(t, 0.022, { f: 4200 + Math.random() * 900, q: 1.2, gain: 0.2 * v });
      tone(t + 0.003, 260 + Math.random() * 60, 0.05, { gain: 0.16 * v, type: "triangle", slide: 0.55 });
      noise(t + 0.003, 0.04, { f: 900, q: 1.4, gain: 0.12 * v });
      noise(t + 0.07 + Math.random() * 0.02, 0.018, { f: 5200, q: 2, gain: 0.05 * v });
    }
  }
  function miss() {
    if (!ctx || !sfxOn) return; const t = now();
    tone(t, 92, 0.22, { type: "square", gain: 0.09, lp: 420, slide: 0.7 });
    noise(t, 0.12, { type: "lowpass", f: 300, gain: 0.25 });
  }
  function hit(big) {
    if (!ctx || !sfxOn) return; const t = now();
    noise(t, big ? 0.35 : 0.12, { type: "lowpass", f: big ? 900 : 1600, gain: big ? 0.4 : 0.14, wet: 0.4 });
    tone(t, big ? 70 : 140, big ? 0.4 : 0.1, { type: "sine", gain: big ? 0.45 : 0.12, slide: 0.5 });
  }
  function growl(power = 1) {
    if (!ctx || !sfxOn) return; const t = now(), d = 0.7 + power * 0.6;
    const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(58 + Math.random() * 20, t);
    o.frequency.linearRampToValueAtTime(42, t + d);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 23 + Math.random() * 9; const lg = ctx.createGain(); lg.gain.value = 18; lfo.connect(lg); lg.connect(o.frequency);
    const fl = ctx.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.setValueAtTime(300, t); fl.frequency.linearRampToValueAtTime(900, t + d * 0.3); fl.frequency.linearRampToValueAtTime(250, t + d);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32 * power, t + 0.12); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(fl); fl.connect(g); g.connect(sfxBus); const w = ctx.createGain(); w.gain.value = 0.5; g.connect(w); w.connect(verb);
    o.start(t); lfo.start(t); o.stop(t + d + 0.1); lfo.stop(t + d + 0.1);
    noise(t, d, { f: 700, q: 3, gain: 0.12 * power, attack: 0.1, wet: 0.3 });
  }
  function roarDeath() {
    if (!ctx || !sfxOn) return; growl(1.6); const t = now();
    noise(t + 0.3, 1.4, { type: "lowpass", f: 600, gain: 0.35, attack: 0.05, wet: 0.6 });
    tone(t + 0.25, 55, 1.2, { gain: 0.4, slide: 0.5 });
  }
  function star(i) {
    if (!ctx || !sfxOn) return; const t = now();
    const f = [659, 784, 988, 1175, 1319][i % 5];
    tone(t, f, 0.9, { type: "triangle", gain: 0.13, wet: 0.7 }); tone(t, f * 2, 0.5, { gain: 0.04, wet: 0.7 });
    noise(t, 0.4, { type: "highpass", f: 7000, gain: 0.05, wet: 0.5 });
  }
  function win() {
    if (!ctx || !sfxOn) return; const t = now();
    [[220, 0], [277, 0.12], [330, 0.24], [440, 0.4]].forEach(([f, d]) => { tone(t + d, f, 1.6, { type: "sawtooth", gain: 0.05, lp: 1800, wet: 0.6 }); tone(t + d, f / 2, 1.6, { type: "triangle", gain: 0.08, wet: 0.4 }); });
  }
  function lose() {
    if (!ctx || !sfxOn) return; const t = now(); growl(1.4);
    [[196, 0], [185, 0.3], [147, 0.6]].forEach(([f, d]) => tone(t + d, f, 1.4, { type: "sawtooth", gain: 0.06, lp: 900, wet: 0.6 }));
    hit(true);
  }
  // a heavy footfall: chest-felt thump, then gravel crunch; louder and deeper as it gets close
  function step(vol, boss) {
    if (!ctx || !sfxOn) return; const t = now(), v = Math.min(1, vol) * (boss ? 1.25 : 1);
    tone(t, boss ? 42 : 55, 0.35, { gain: 0.5 * v, slide: 0.55, wet: 0.25 * v });
    noise(t, 0.12, { type: "lowpass", f: 260, gain: 0.35 * v });
    noise(t + 0.01, 0.18, { f: 1800 + Math.random() * 800, q: 0.8, gain: 0.08 * v, attack: 0.01 });           // gravel
  }
  // slow wet breathing when it is near: a filtered noise swell in, then out
  function breath(vol) {
    if (!ctx || !sfxOn) return; const t = now(), v = Math.min(1, vol);
    const f = noise(t, 1.1, { f: 500, q: 2.5, gain: 0.16 * v, attack: 0.5, wet: 0.3 }); f.frequency.linearRampToValueAtTime(800, t + 1);
    const f2 = noise(t + 1.2, 1.3, { type: "lowpass", f: 420, gain: 0.2 * v, attack: 0.15, wet: 0.3 }); f2.frequency.linearRampToValueAtTime(220, t + 2.4);
  }
  function chomp() { if (!ctx || !sfxOn) return; const t = now(); growl(1.8); noise(t + 0.35, 0.25, { type: "lowpass", f: 900, gain: 0.6 }); tone(t + 0.35, 80, 0.3, { gain: 0.5, slide: 0.4 }); }
  function click() { if (!ctx || !sfxOn) return; const t = now(); noise(t, 0.03, { f: 2600, q: 2, gain: 0.12 }); tone(t, 520, 0.06, { gain: 0.05 }); }
  function count(go) { if (!ctx || !sfxOn) return; const t = now(); tone(t, go ? 880 : 440, go ? 0.5 : 0.18, { type: "triangle", gain: 0.14, wet: 0.4 }); }

  // Music: A minor/Phrygian drone, slow toms and a pulse that tightens as the monster gets closer.
  const PROG = [[45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 58], [40, 47, 52, 56]];
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function schedule() {
    if (!ctx || !playing) return;
    const bpm = mode === "game" ? 84 + danger * 40 : 66, spb = 60 / bpm / 2;
    if (nextBeat < now()) nextBeat = now() + 0.05;
    while (nextBeat < now() + 0.25) {
      const t = nextBeat, step = beat % 16, bar = Math.floor(beat / 16) % PROG.length, ch = PROG[bar];
      if (step === 0) ch.forEach((m, i) => tone(t, midi(m), spb * 16 * 1.05, { type: i ? "sawtooth" : "triangle", gain: i ? 0.022 : 0.07, attack: 0.8, lp: 700 + danger * 900, bus: musicBus, wet: 0.5 }));
      if (step === 0 || step === 10) tone(t, midi(ch[0] - 12), spb * 6, { type: "sine", gain: 0.2, attack: 0.02, bus: musicBus });
      if (mode === "game") {
        if (step % 8 === 0) { tone(t, 62, 0.35, { gain: 0.35, slide: 0.45, bus: musicBus }); noise(t, 0.08, { type: "lowpass", f: 200, gain: 0.2, bus: musicBus }); }
        if (step % 8 === 4 || (danger > 0.5 && step % 8 === 6)) noise(t, 0.25, { f: 1400, q: 0.7, gain: 0.09, bus: musicBus, wet: 0.5 });
        if (danger > 0.25 && step % 2 === 1) noise(t, 0.03, { type: "highpass", f: 8000, gain: 0.03 + danger * 0.03, bus: musicBus });
        if (danger > 0.6 && step % 4 === 2) tone(t, midi(ch[3] + 12), spb * 1.5, { type: "square", gain: 0.02, lp: 2400, bus: musicBus, wet: 0.4 });
      } else if (step % 4 === 2 && Math.random() < 0.5) tone(t, midi(pick2(ch) + 24), 1.2, { type: "triangle", gain: 0.025, bus: musicBus, wet: 0.8 });
      nextBeat += spb; beat++;
    }
  }
  const pick2 = (a) => a[Math.floor(Math.random() * a.length)];

  return {
    init, key, miss, hit, growl, step, breath, chomp, roarDeath, star, win, lose, click, count,
    music(m) { mode = m; playing = true; },
    stopMusic() { playing = false; },
    setDanger(d) { danger = Math.max(0, Math.min(1, d)); },
    toggleMusic() { musicOn = !musicOn; if (musicBus) musicBus.gain.value = musicOn ? 0.42 : 0; return musicOn; },
    toggleSfx() { sfxOn = !sfxOn; return sfxOn; },
    get musicOn() { return musicOn; }, get sfxOn() { return sfxOn; },
    setPrefs(m, s) { musicOn = m; sfxOn = s; if (musicBus) musicBus.gain.value = musicOn ? 0.42 : 0; },
  };
})();
