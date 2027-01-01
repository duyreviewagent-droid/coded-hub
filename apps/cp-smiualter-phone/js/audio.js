'use strict';
// Procedural audio: one-shot sfx plus a tiny step sequencer for music loops.
const AudioX = (() => {
  let ac = null, master, sfxG, musG, noiseBuf;
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    master = ac.createGain(); master.connect(ac.destination);
    sfxG = ac.createGain(); sfxG.connect(master);
    musG = ac.createGain(); musG.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    applyVolume();
  }
  function applyVolume() {
    if (!ac) return;
    master.gain.value = Settings.sound ? 0.8 * (Settings.volume == null ? 1 : Settings.volume) : 0;
    musG.gain.value = Settings.music ? 0.45 : 0;
    sfxG.gain.value = 0.9;
  }
  function T() { return ac.currentTime; }
  function tone(freq, dur, o = {}) {
    if (!ac) return;
    const t = T() + (o.when || 0);
    const osc = ac.createOscillator(), g = ac.createGain();
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * o.slide), t + dur);
    const v = o.vol == null ? 0.25 : o.vol;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.filter) { const f = ac.createBiquadFilter(); f.type = o.filter; f.frequency.value = o.ff || 1000; osc.connect(f); node = f; }
    node.connect(g); g.connect(o.dest || sfxG);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  function noise(dur, o = {}) {
    if (!ac) return;
    const t = T() + (o.when || 0);
    const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = o.filter || 'lowpass'; f.frequency.setValueAtTime(o.freq || 2000, t); f.Q.value = o.q || 0.7;
    if (o.slide) f.frequency.exponentialRampToValueAtTime(Math.max(30, (o.freq || 2000) * o.slide), t + dur);
    const g = ac.createGain(); const v = o.vol == null ? 0.2 : o.vol;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(o.dest || sfxG);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  const SFX = {
    click: () => tone(900, 0.04, { type: 'square', vol: 0.06 }),
    tap: () => tone(600, 0.03, { type: 'triangle', vol: 0.08 }),
    pop: () => tone(500, 0.08, { slide: 2.2, vol: 0.15 }),
    ding: () => { tone(1320, 0.25, { vol: 0.12 }); tone(1760, 0.3, { vol: 0.1, when: 0.08 }); },
    msg: () => { tone(1046, 0.09, { vol: 0.12, type: 'triangle' }); tone(1568, 0.14, { vol: 0.1, type: 'triangle', when: 0.09 }); },
    buzz: () => { for (let i = 0; i < 3; i++) tone(90, 0.12, { type: 'sawtooth', vol: 0.12, when: i * 0.16, filter: 'lowpass', ff: 300 }); },
    ring: () => { for (let i = 0; i < 4; i++) { tone(880, 0.1, { vol: 0.18, when: i * 0.2 }); tone(660, 0.1, { vol: 0.18, when: i * 0.2 + 0.1 }); } },
    door: () => { noise(0.25, { freq: 400, vol: 0.6 }); tone(70, 0.4, { slide: 0.5, vol: 0.5 }); },
    slam: () => { noise(0.4, { freq: 600, vol: 0.9 }); tone(55, 0.5, { slide: 0.5, vol: 0.7, type: 'triangle' }); },
    knock: () => { for (let i = 0; i < 3; i++) { noise(0.06, { freq: 700, vol: 0.5, when: i * 0.22 }); tone(120, 0.08, { vol: 0.4, when: i * 0.22 }); } },
    step: () => { noise(0.07, { freq: 300, vol: 0.35 }); tone(80, 0.07, { vol: 0.2 }); },
    stepsoft: () => { noise(0.06, { freq: 250, vol: 0.12 }); },
    keys: () => { for (let i = 0; i < 6; i++) tone(3000 + Math.random() * 2000, 0.05, { vol: 0.05, when: i * 0.05, type: 'triangle' }); },
    car: () => { noise(2.5, { freq: 120, vol: 0.3, attack: 0.5 }); tone(55, 2.5, { type: 'sawtooth', vol: 0.06, attack: 0.5, filter: 'lowpass', ff: 200 }); },
    jump: () => tone(300, 0.08, { slide: 2, type: 'square', vol: 0.05 }),
    die: () => { noise(0.5, { freq: 2500, slide: 0.1, vol: 0.4 }); tone(200, 0.4, { slide: 0.2, type: 'square', vol: 0.12 }); },
    win: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, { when: i * 0.12, type: 'square', vol: 0.1 })); },
    scrub: () => noise(0.06, { freq: 3000 + Math.random() * 2000, filter: 'bandpass', q: 2, vol: 0.08 }),
    splash: () => { noise(0.5, { freq: 1500, slide: 0.3, vol: 0.3 }); },
    squirt: () => { noise(0.2, { freq: 800, filter: 'bandpass', q: 3, vol: 0.25, slide: 2 }); },
    shatter: () => { noise(0.6, { freq: 6000, filter: 'highpass', vol: 0.5 }); for (let i = 0; i < 6; i++) tone(2000 + Math.random() * 3000, 0.1, { when: Math.random() * 0.3, vol: 0.06, type: 'triangle' }); },
    sparkle: () => { [1568, 2093, 2637].forEach((f, i) => tone(f, 0.15, { when: i * 0.05, vol: 0.06 })); },
    place: () => { tone(900, 0.05, { vol: 0.1, type: 'triangle' }); noise(0.05, { freq: 2000, vol: 0.08 }); },
    bad: () => tone(160, 0.25, { type: 'square', vol: 0.1, slide: 0.7 }),
    good: () => { tone(880, 0.08, { vol: 0.1, type: 'triangle' }); tone(1320, 0.12, { vol: 0.1, type: 'triangle', when: 0.07 }); },
    fold: () => noise(0.12, { freq: 1200, filter: 'bandpass', vol: 0.15, slide: 0.6 }),
    thud: () => { tone(90, 0.2, { slide: 0.5, vol: 0.35 }); noise(0.1, { freq: 300, vol: 0.3 }); },
    bark: () => { tone(420, 0.1, { type: 'sawtooth', slide: 0.6, vol: 0.2, filter: 'lowpass', ff: 1500 }); tone(380, 0.12, { type: 'sawtooth', slide: 0.6, vol: 0.2, filter: 'lowpass', ff: 1500, when: 0.18 }); },
    whine: () => tone(900, 0.5, { slide: 1.3, vol: 0.08, type: 'triangle' }),
    sneeze: () => { noise(0.3, { freq: 1200, vol: 0.15, attack: 0.25 }); noise(0.25, { freq: 3500, vol: 0.7, when: 0.3 }); tone(300, 0.2, { when: 0.3, slide: 0.5, type: 'sawtooth', vol: 0.15 }); },
    gasp: () => noise(0.5, { freq: 1800, filter: 'bandpass', q: 1, vol: 0.35, attack: 0.05, slide: 0.5 }),
    breath: () => noise(1.2, { freq: 700, filter: 'bandpass', q: 0.8, vol: 0.05, attack: 0.5 }),
    heart: () => { tone(55, 0.12, { vol: 0.4, type: 'sine' }); tone(50, 0.12, { vol: 0.3, when: 0.18 }); },
    creak: () => { tone(160, 0.6, { type: 'sawtooth', slide: 1.4, vol: 0.06, filter: 'bandpass', ff: 600 }); },
    crunch: () => { for (let i = 0; i < 4; i++) noise(0.05, { freq: 3000, filter: 'highpass', vol: 0.3, when: i * 0.07 }); },
    vacuum: () => { noise(3, { freq: 900, filter: 'bandpass', q: 0.5, vol: 0.35, attack: 0.3 }); tone(180, 3, { type: 'sawtooth', vol: 0.03, attack: 0.3, filter: 'lowpass', ff: 500 }); },
    clank: () => { tone(1800 + Math.random() * 800, 0.3, { vol: 0.07, type: 'triangle' }); tone(2600 + Math.random() * 800, 0.2, { vol: 0.05, type: 'triangle', when: 0.02 }); },
    meow: () => tone(700, 0.35, { slide: 1.4, type: 'sawtooth', vol: 0.08, filter: 'lowpass', ff: 1800 }),
    boing: () => tone(200, 0.3, { slide: 3, vol: 0.15, type: 'triangle' }),
    wrong: () => { tone(220, 0.15, { type: 'square', vol: 0.08 }); tone(180, 0.2, { type: 'square', vol: 0.08, when: 0.15 }); },
    cash: () => { tone(2000, 0.08, { vol: 0.1, type: 'square' }); tone(2600, 0.2, { vol: 0.1, when: 0.08 }); },
    rain: () => noise(4, { freq: 3000, filter: 'highpass', vol: 0.08, attack: 0.5 }),
    swoosh: () => noise(0.25, { freq: 800, slide: 4, filter: 'bandpass', vol: 0.15 }),
    zip: () => tone(400, 0.12, { slide: 3, type: 'sawtooth', vol: 0.05 }),
    // ---- foley ----
    mouse: () => { noise(0.012, { freq: 4500, filter: 'highpass', vol: 0.22 }); tone(2400, 0.01, { type: 'square', vol: 0.03 }); },
    mouseup: () => noise(0.01, { freq: 3500, filter: 'highpass', vol: 0.12 }),
    key: () => { noise(0.018, { freq: 2500 + Math.random() * 1500, filter: 'bandpass', q: 1.5, vol: 0.18 }); tone(180 + Math.random() * 60, 0.02, { vol: 0.05 }); },
    space: () => { noise(0.03, { freq: 1400, filter: 'bandpass', q: 1, vol: 0.2 }); tone(120, 0.03, { vol: 0.08 }); },
    phonekey: () => tone(1800 + Math.random() * 200, 0.012, { type: 'triangle', vol: 0.04 }),
    haptic: () => tone(150, 0.03, { type: 'sine', vol: 0.12 }),
    hover: () => tone(2400, 0.008, { type: 'sine', vol: 0.015 }),
    winopen: () => { noise(0.12, { freq: 600, slide: 3, filter: 'bandpass', vol: 0.06 }); tone(880, 0.06, { vol: 0.03, type: 'triangle', when: 0.05 }); },
    winclose: () => { noise(0.1, { freq: 1800, slide: 0.3, filter: 'bandpass', vol: 0.06 }); },
    shutter: () => { noise(0.02, { freq: 5000, filter: 'highpass', vol: 0.4 }); noise(0.04, { freq: 3000, filter: 'highpass', vol: 0.25, when: 0.06 }); },
    chirp: () => { const f = 2600 + Math.random() * 1400; for (let i = 0; i < 2 + (Math.random() * 3 | 0); i++) tone(f * (1 + i * 0.05), 0.07, { slide: 1.35, vol: 0.02 + Math.random() * 0.02, when: i * 0.11 }); },
    tick: () => noise(0.008, { freq: 5000, filter: 'highpass', vol: 0.05 }),
    drip: () => tone(1200 + Math.random() * 500, 0.06, { slide: 2.2, vol: 0.05 }),
    water: () => { noise(1.1, { freq: 1300, filter: 'bandpass', q: 0.6, vol: 0.28, attack: 0.05 }); noise(1.1, { freq: 4500, filter: 'highpass', vol: 0.06, attack: 0.05 }); },
    squish: () => { noise(0.09, { freq: 700 + Math.random() * 400, filter: 'bandpass', q: 3, vol: 0.12, slide: 0.5 }); },
    clink: () => { const f = 2200 + Math.random() * 1600; tone(f, 0.35, { vol: 0.05, type: 'sine' }); tone(f * 2.76, 0.18, { vol: 0.02, type: 'sine' }); noise(0.02, { freq: 6000, filter: 'highpass', vol: 0.08 }); },
    ceramic: () => { tone(1500 + Math.random() * 400, 0.2, { vol: 0.06, type: 'triangle' }); noise(0.04, { freq: 2500, filter: 'bandpass', vol: 0.15 }); tone(90, 0.06, { vol: 0.1 }); },
    rustle: () => { for (let i = 0; i < 4; i++) noise(0.07, { freq: 2500 + Math.random() * 3000, filter: 'bandpass', q: 0.8, vol: 0.07, when: i * 0.05 }); },
    bag: () => { for (let i = 0; i < 6; i++) noise(0.05, { freq: 3000 + Math.random() * 4000, filter: 'highpass', vol: 0.09, when: i * 0.04 + Math.random() * 0.03 }); },
    rip: () => { noise(0.35, { freq: 2500, slide: 2, filter: 'bandpass', q: 0.7, vol: 0.4 }); },
    lid: () => { tone(110, 0.25, { vol: 0.25, slide: 0.7 }); noise(0.15, { freq: 500, vol: 0.3 }); },
    lidclose: () => { tone(80, 0.3, { vol: 0.35, slide: 0.6 }); noise(0.2, { freq: 400, vol: 0.4 }); },
    can: () => { tone(900, 0.2, { vol: 0.06, type: 'triangle' }); tone(1350, 0.15, { vol: 0.04 }); noise(0.05, { freq: 3000, filter: 'bandpass', vol: 0.12 }); },
    glassclink: () => { tone(3200, 0.5, { vol: 0.05 }); tone(4700, 0.3, { vol: 0.03 }); },
    paper: () => { for (let i = 0; i < 3; i++) noise(0.05, { freq: 1500 + Math.random() * 1500, filter: 'bandpass', vol: 0.1, when: i * 0.06 }); },
    stepgrass: () => { noise(0.1, { freq: 1800, filter: 'bandpass', q: 0.6, vol: 0.12 }); noise(0.05, { freq: 250, vol: 0.12 }); },
    stepconcrete: () => { noise(0.05, { freq: 900, filter: 'bandpass', vol: 0.2 }); tone(90, 0.05, { vol: 0.15 }); },
    stepcarpet: () => { noise(0.09, { freq: 220, vol: 0.22 }); tone(60, 0.08, { vol: 0.12 }); },
    stepwood: () => { noise(0.05, { freq: 600, filter: 'bandpass', vol: 0.3 }); tone(110, 0.07, { vol: 0.18 }); if (Math.random() < 0.3) tone(300, 0.2, { type: 'sawtooth', vol: 0.02, slide: 1.2, filter: 'bandpass', ff: 700 }); },
    pant: () => { for (let i = 0; i < 4; i++) noise(0.12, { freq: 1200, filter: 'bandpass', q: 1.2, vol: 0.06, when: i * 0.22 }); },
    chew: () => { for (let i = 0; i < 3; i++) noise(0.06, { freq: 800 + Math.random() * 600, filter: 'bandpass', q: 2, vol: 0.08, when: i * 0.16 }); },
    fork: () => { tone(3400, 0.18, { vol: 0.03 }); noise(0.02, { freq: 5000, filter: 'highpass', vol: 0.08 }); },
    pencil: () => { noise(0.05 + Math.random() * 0.05, { freq: 5000, filter: 'highpass', vol: 0.05 }); },
    page: () => { noise(0.3, { freq: 2200, slide: 0.4, filter: 'bandpass', q: 0.5, vol: 0.12 }); },
    sprinkler: () => { for (let i = 0; i < 5; i++) noise(0.02, { freq: 3000, filter: 'highpass', vol: 0.07, when: i * 0.12 }); },
    orb: () => { tone(660, 0.12, { slide: 2, type: 'triangle', vol: 0.08 }); tone(990, 0.1, { vol: 0.05, when: 0.03 }); },
    pad: () => { tone(220, 0.25, { slide: 4, type: 'square', vol: 0.05 }); noise(0.1, { freq: 1500, vol: 0.1 }); },
    unlock: () => { tone(1500, 0.05, { vol: 0.06, type: 'square' }); tone(2200, 0.08, { vol: 0.06, type: 'triangle', when: 0.06 }); },
    tv: () => { for (let i = 0; i < 7; i++) noise(0.08 + Math.random() * 0.1, { freq: 500 + Math.random() * 900, filter: 'bandpass', q: 2, vol: 0.02 + Math.random() * 0.02, when: i * 0.14 }); },
    fridge: () => { tone(58, 2.5, { vol: 0.02, attack: 0.4 }); },
    thump: () => { tone(70, 0.15, { vol: 0.12, slide: 0.6 }); noise(0.08, { freq: 200, vol: 0.08 }); },
    doorcreak: () => { tone(220, 0.8, { type: 'sawtooth', slide: 1.6, vol: 0.04, filter: 'bandpass', ff: 800 }); tone(330, 0.6, { type: 'sawtooth', slide: 0.8, vol: 0.02, filter: 'bandpass', ff: 900, when: 0.3 }); },
    carpass: () => { noise(3, { freq: 300, slide: 2, vol: 0.05, attack: 1.2 }); },
    wind: () => noise(4, { freq: 400, slide: 1.8, vol: 0.05, attack: 1.5 }),
    microwave: () => { tone(1000, 0.5, { type: 'square', vol: 0.03 }); tone(1000, 0.5, { type: 'square', vol: 0.03, when: 0.8 }); tone(1000, 0.5, { type: 'square', vol: 0.03, when: 1.6 }); },
  };
  function sfx(n) { if (!ac || !Settings.sound) return; const f = SFX[n]; if (f) try { f(); } catch (e) {} }
  const BLIP = { mom: 520, dad: 260, grandma: 700, you: 620, jayden: 380, mia: 660, henderson: 220 };
  let lastBlip = 0;
  function blip(who) { if (!ac || Settings.voice) return; const now = performance.now(); if (now - lastBlip < 50) return; lastBlip = now; tone((BLIP[who] || 440) * (0.9 + Math.random() * 0.2), 0.04, { type: 'square', vol: 0.03 }); }
  return { init, sfx, tone, noise, blip, applyVolume, get ctx() { return ac; }, get musicOut() { return musG; }, get sfxOut() { return sfxG; } };
})();
const sfx = n => AudioX.sfx(n);

// ---------------- ambience: a looping room tone + random background events per scene ----------------
const Ambience = (() => {
  let nodes = [], iv = null, cur = null, tickT = 0;
  const DEF = {
    pc: { beds: [['bandpass', 420, 0.8, 0.018], ['lowpass', 160, 0.7, 0.02]], hum: [[60, 0.004], [120, 0.003]], ev: [['chirp', 0.05], ['carpass', 0.012], ['creak', 0.01], ['tv', 0.006]] },
    kitchen: { beds: [['lowpass', 140, 0.7, 0.03], ['bandpass', 900, 0.5, 0.006]], hum: [[58, 0.01], [116, 0.004]], clock: 1, ev: [['drip', 0.12], ['chirp', 0.03], ['fridge', 0.02], ['tv', 0.01]] },
    bedroom: { beds: [['lowpass', 180, 0.7, 0.018]], hum: [[60, 0.002]], clock: 1, ev: [['chirp', 0.04], ['carpass', 0.01], ['creak', 0.012], ['tv', 0.012]] },
    underbed: { beds: [['lowpass', 110, 0.7, 0.03]], hum: [[50, 0.004]], clock: 0.5, ev: [['creak', 0.03], ['tv', 0.01], ['carpass', 0.006]] },
    outdoor: { beds: [['lowpass', 500, 0.5, 0.03], ['highpass', 5000, 0.5, 0.004]], hum: [], ev: [['chirp', 0.35], ['carpass', 0.03], ['wind', 0.04], ['bark', 0.004], ['sprinkler', 0.06]] },
    dining: { beds: [['lowpass', 170, 0.7, 0.022]], hum: [[58, 0.004]], clock: 1, ev: [['fork', 0.08], ['chirp', 0.02], ['glassclink', 0.02], ['fridge', 0.01]] },
    laundry: { beds: [['lowpass', 180, 0.7, 0.02]], hum: [[60, 0.002]], clock: 1, ev: [['thump', 0.15], ['chirp', 0.03], ['tv', 0.01]] },
    study: { beds: [['lowpass', 170, 0.7, 0.02]], hum: [[58, 0.003]], clock: 1, ev: [['chirp', 0.02], ['microwave', 0.004], ['fork', 0.01]] },
  };
  function start(name) {
    if (cur === name) return; stop(); AudioX.init(); const ac = AudioX.ctx; if (!ac || !DEF[name]) return;
    cur = name; const D = DEF[name];
    const buf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); const d = buf.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = (Math.random() * 2 - 1) * 0.5 + last * 8; }
    for (const [type, f, q, v] of D.beds) {
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const g = ac.createGain(); g.gain.setValueAtTime(0, ac.currentTime); g.gain.linearRampToValueAtTime(v, ac.currentTime + 1.5);
      src.connect(fl); fl.connect(g); g.connect(AudioX.sfxOut); src.start(); nodes.push(src, g);
    }
    for (const [f, v] of D.hum) { const o = ac.createOscillator(); o.frequency.value = f; const g = ac.createGain(); g.gain.value = v; o.connect(g); g.connect(AudioX.sfxOut); o.start(); nodes.push(o, g); }
    tickT = 0;
    iv = setInterval(() => {
      if (G.paused) return;
      if (D.clock) { tickT += 0.25; if (tickT >= D.clock) { tickT = 0; sfx('tick'); } }
      for (const [n, rate] of D.ev) if (Math.random() < rate * 0.25) sfx(n);
    }, 250);
  }
  function stop() { clearInterval(iv); iv = null; for (const n of nodes) { try { n.stop ? n.stop() : n.disconnect(); } catch (e) {} } nodes = []; cur = null; }
  return { start, stop, get current() { return cur; } };
})();

// ---------------- music sequencer ----------------
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);
const Music = (() => {
  let song = null, step = 0, nextT = 0, iv = null, suspended = false;
  const inst = {
    kick: (t) => { const ac = AudioX.ctx; const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.connect(g); g.connect(AudioX.musicOut); o.start(t); o.stop(t + 0.3); },
    snare: (t) => nz(t, 0.15, 'highpass', 1500, 0.35),
    hat: (t) => nz(t, 0.04, 'highpass', 7000, 0.15),
    clap: (t) => { nz(t, 0.12, 'bandpass', 1200, 0.35); },
    bass: (t, n, d) => osc(t, NOTE(n), d, 'sawtooth', 0.22, 'lowpass', 600),
    lead: (t, n, d) => osc(t, NOTE(n), d, 'square', 0.08, 'lowpass', 3000),
    pluck: (t, n, d) => osc(t, NOTE(n), Math.min(d, 0.25), 'triangle', 0.14),
    pad: (t, n, d) => osc(t, NOTE(n), d, 'sine', 0.06, null, 0, 0.3),
    keys: (t, n, d) => { osc(t, NOTE(n), d, 'triangle', 0.07, 'lowpass', 1400, 0.02); osc(t, NOTE(n + 12), d * .6, 'sine', 0.03); },
    drone: (t, n, d) => osc(t, NOTE(n), d, 'sawtooth', 0.03, 'lowpass', 300, 0.8),
  };
  function nz(t, d, type, f, v) { const ac = AudioX.ctx; AudioX.noise(d, { when: t - ac.currentTime, filter: type, freq: f, vol: v, dest: AudioX.musicOut }); }
  function osc(t, f, d, type, v, filt, ff, att) { const ac = AudioX.ctx; AudioX.tone(f, d, { when: t - ac.currentTime, type, vol: v, filter: filt, ff, attack: att || 0.005, dest: AudioX.musicOut }); }
  function tick() {
    const ac = AudioX.ctx; if (!ac || !song || suspended) return;
    const spb = 60 / song.bpm / 4;
    if (nextT < ac.currentTime - 0.2) nextT = ac.currentTime + 0.05;
    while (nextT < ac.currentTime + 0.12) {
      for (const tr of song.tracks) {
        const L = tr.p.length; const c = tr.p[step % L];
        if (tr.notes) {
          if (c !== '.' && c !== '-') {
            const idx = parseInt(c, 36); const n = tr.notes[idx % tr.notes.length] + (tr.oct || 0);
            let len = 1; while (tr.p[(step + len) % L] === '-' && len < L) len++;
            inst[tr.i](nextT, n, len * spb * 0.95);
          }
        } else if (c === 'x') inst[tr.i](nextT);
      }
      step++; nextT += spb;
    }
  }
  function play(s) {
    AudioX.init(); if (!AudioX.ctx) return;
    song = s; step = 0; nextT = AudioX.ctx.currentTime + 0.05; suspended = false;
    clearInterval(iv); iv = setInterval(tick, 25);
  }
  function stop() { song = null; clearInterval(iv); iv = null; }
  return { play, stop, suspend() { suspended = true; }, resume() { suspended = false; }, get playing() { return song; } };
})();

const SONGS = {
  gd1: { bpm: 140, tracks: [
    { i: 'kick', p: 'x...x...x...x...' }, { i: 'hat', p: '..x...x...x...xx' }, { i: 'snare', p: '....x.......x...' },
    { i: 'bass', notes: [40, 40, 43, 45, 36, 38], p: '0.0.1.0.2.3.4.5.' },
    { i: 'lead', notes: [64, 67, 69, 71, 72, 74, 76], p: '0.2.1.3-4.3.2.1.0-2.4.5.6-5.4.2.' } ] },
  gd2: { bpm: 150, tracks: [
    { i: 'kick', p: 'x..x..x.x..x..x.' }, { i: 'hat', p: 'x.x.x.x.x.x.x.x.' }, { i: 'clap', p: '....x.......x...' },
    { i: 'bass', notes: [38, 41, 43, 36], p: '0000111122223333' },
    { i: 'lead', notes: [62, 65, 69, 72, 74, 77], p: '0.1.2.3.4-3.2.1.2.3.5-4.3.2.1.0.' } ] },
  gd3: { bpm: 165, tracks: [
    { i: 'kick', p: 'x.x.x.x.x.x.x.xx' }, { i: 'hat', p: '.x.x.x.x.x.x.x.x' }, { i: 'snare', p: '....x..x....x.x.' },
    { i: 'bass', notes: [33, 36, 40, 31, 35], p: '0.00.0.01.11.1.12.22.2.23.33.4.4' },
    { i: 'lead', notes: [69, 72, 76, 79, 81, 84], p: '0120123412345432' } ] },
  gd4: { bpm: 128, tracks: [
    { i: 'kick', p: 'x...x...x...x...' }, { i: 'hat', p: '.xx..xx..xx..xx.' }, { i: 'clap', p: '....x.......x..x' },
    { i: 'bass', notes: [45, 45, 48, 43], p: '0.0.0.0.1.1.1.1.2.2.2.2.3.3.3.3.' },
    { i: 'pluck', notes: [69, 72, 76, 74, 71, 67], p: '0.1.2.1.3.4.3.5.' } ] },
  gd5: { bpm: 175, tracks: [
    { i: 'kick', p: 'x.x.x.x.x.x.x.x.' }, { i: 'hat', p: 'xxxxxxxxxxxxxxxx' }, { i: 'snare', p: '....x.......x.xx' },
    { i: 'bass', notes: [29, 32, 34, 27], p: '0000000011111111222222223333333' + '3' },
    { i: 'lead', notes: [65, 68, 70, 72, 75, 77], p: '0.2.4.5.4.2.3.1.' } ] },
  menu: { bpm: 96, tracks: [
    { i: 'keys', notes: [60, 64, 67, 71, 57, 60, 64, 67], p: '0---1---2---3---4---5---6---7---' },
    { i: 'bass', notes: [48, 45, 41, 43], p: '0-------1-------2-------3-------' },
    { i: 'hat', p: '..x...x...x...x.' }, { i: 'kick', p: 'x.......x..x....' } ] },
  lofi: { bpm: 78, tracks: [
    { i: 'kick', p: 'x.....x...x.....' }, { i: 'snare', p: '....x.......x...' }, { i: 'hat', p: 'x.x.x.x.x.x.x.xx' },
    { i: 'keys', notes: [62, 65, 69, 72, 60, 64, 67, 71], p: '0-1-2-3-........4-5-6-7-........' },
    { i: 'bass', notes: [38, 36, 41, 43], p: '0-------1-------2-------3-------' } ] },
  stealth: { bpm: 60, tracks: [
    { i: 'drone', notes: [33, 34], p: '0---------------1---------------' },
    { i: 'pluck', notes: [57, 60, 58], p: '0.......1.......2...............' } ] },
  phone: { bpm: 104, tracks: [
    { i: 'kick', p: 'x...x...x...x...' }, { i: 'hat', p: '..x...x...x...x.' }, { i: 'clap', p: '....x.......x...' },
    { i: 'pluck', notes: [67, 71, 74, 76, 72, 69], p: '0.1.2.3.4.2.1.5.' }, { i: 'bass', notes: [43, 40, 36, 38], p: '0---1---2---3---' } ] },
  chores: { bpm: 112, tracks: [
    { i: 'kick', p: 'x.......x.......' }, { i: 'hat', p: '..x...x...x...x.' },
    { i: 'pluck', notes: [60, 62, 64, 67, 69, 72], p: '0.2.4.2.3.1.5.3.' }, { i: 'bass', notes: [48, 53, 55, 50], p: '0-..1-..2-..3-..' } ] },
  tense: { bpm: 90, tracks: [
    { i: 'kick', p: 'x.......x.......' }, { i: 'drone', notes: [38, 39], p: '0-------1-------' }, { i: 'pluck', notes: [62, 63, 65], p: '0...1...0...2...' } ] },
  dinner: { bpm: 88, tracks: [
    { i: 'keys', notes: [60, 64, 67, 72, 65, 69, 72, 77, 62, 65, 69, 74, 67, 71, 74, 79], p: '0123456789abcdef' },
    { i: 'bass', notes: [48, 53, 50, 55], p: '0---1---2---3---' } ] },
};
