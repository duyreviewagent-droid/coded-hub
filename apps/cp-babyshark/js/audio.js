'use strict';
// All music and sound effects are made live with Web Audio. There are no sound files.
// The songs are original tunes (not the Pinkfong song). Nothing here uses feedback loops, and the master bus ends in a limiter and a soft clipper.
const SND = (() => {
  let ctx = null, master, music, sfx, noiseBuf;
  let musicVol = 0.6, sfxVol = 0.85;
  const S = { song: null, name: '', step: 0, nextT: 0, timer: null, pending: null, parsed: null };
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10];

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.2;
    const clip = ctx.createWaveShaper(), curve = new Float32Array(2048);
    for (let i = 0; i < 2048; i++) { const x = i / 1023.5 - 1; curve[i] = Math.tanh(x * 1.3) / Math.tanh(1.3); }
    clip.curve = curve;
    master = ctx.createGain(); master.gain.value = 0.85;
    master.connect(comp); comp.connect(clip); clip.connect(ctx.destination);
    music = ctx.createGain(); music.gain.value = musicVol; music.connect(master);
    sfx = ctx.createGain(); sfx.gain.value = sfxVol; sfx.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    ambience();
    if (S.pending) { const p = S.pending; S.pending = null; S.name = ''; play(p); }
  }

  // ---------- building blocks ----------
  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function osc(type, f, t, dest, vol, a, d, f2) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d * 0.8);
    const g = ctx.createGain(); env(g, t, a, vol, d);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + a + d + 0.05);
    return o;
  }
  function noise(t, dest, vol, a, d, type, freq, q, freq2) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q || 0.7;
    if (freq2) f.frequency.exponentialRampToValueAtTime(freq2, t + a + d);
    const g = ctx.createGain(); env(g, t, a, vol, d);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + a + d + 0.05);
  }

  // ---------- instruments ----------
  const INST = {
    marimba(m, t, len, v, dest) {
      const f = mtof(m);
      osc('sine', f, t, dest, v, 0.003, 0.55);
      osc('sine', f * 4, t, dest, v * 0.22, 0.002, 0.07);
      osc('sine', f * 2, t, dest, v * 0.12, 0.002, 0.25);
    },
    glock(m, t, len, v, dest) {
      const f = mtof(m + 12);
      osc('sine', f, t, dest, v * 0.6, 0.002, 1.1);
      osc('sine', f * 2.76, t, dest, v * 0.18, 0.002, 0.3);
      osc('sine', f * 5.4, t, dest, v * 0.07, 0.001, 0.1);
    },
    uke(m, t, len, v, dest) {
      const f = mtof(m);
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
      lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.3);
      const g = ctx.createGain(); env(g, t, 0.003, v * 0.55, 0.45);
      o.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.55);
      osc('triangle', f, t, dest, v * 0.5, 0.003, 0.5);
    },
    square(m, t, len, v, dest) {
      const f = mtof(m);
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2000; lp.Q.value = 0.4;
      const g = ctx.createGain(), end = t + Math.max(0.08, len - 0.03);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v * 0.28, t + 0.01);
      g.gain.setValueAtTime(v * 0.22, end); g.gain.exponentialRampToValueAtTime(0.0001, end + 0.08);
      o.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o.stop(end + 0.1);
    },
    pad(m, t, len, v, dest) {
      const f = mtof(m);
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = det;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v * 0.18, t + len * 0.3);
        g.gain.linearRampToValueAtTime(0.0001, t + len);
        o.connect(g); g.connect(dest); o.start(t); o.stop(t + len + 0.05);
      }
    },
    bass(m, t, len, v, dest) {
      const f = mtof(m);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.12, len));
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
      const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f;
      o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(dest);
      o1.start(t); o2.start(t); o1.stop(t + len + 0.05); o2.stop(t + len + 0.05);
    },
  };

  // A little "doo" voice: a buzzy tone shaped by two vowel filters (the "oo" sound).
  function doo(m, t, len, v, dest, vowel) {
    const f = mtof(m);
    const F = vowel === 'ah' ? [700, 1150] : vowel === 'ee' ? [300, 2200] : vowel === 'oh' ? [480, 850] : [330, 880];
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 0.93, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    const vib = ctx.createOscillator(); vib.frequency.value = 5.5;
    const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.014, t + 0.2);
    vib.connect(vg); vg.connect(o.frequency);
    const out = ctx.createGain(), end = t + Math.max(0.07, len);
    out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(v, t + 0.025);
    out.gain.setValueAtTime(v * 0.85, end); out.gain.exponentialRampToValueAtTime(0.0001, end + 0.1);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 5;
    f1.frequency.setValueAtTime(F[0] * 0.7, t); f1.frequency.linearRampToValueAtTime(F[0], t + 0.04);
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = F[1]; f2.Q.value = 7;
    const g1 = ctx.createGain(); g1.gain.value = 4.5;
    const g2 = ctx.createGain(); g2.gain.value = 2.2;
    o.connect(f1); f1.connect(g1); g1.connect(out);
    o.connect(f2); f2.connect(g2); g2.connect(out);
    const body = ctx.createOscillator(); body.type = 'sine'; body.frequency.value = f;
    const bg = ctx.createGain(); bg.gain.value = 0.35; body.connect(bg); bg.connect(out);
    out.connect(dest);
    o.start(t); vib.start(t); body.start(t);
    o.stop(end + 0.15); vib.stop(end + 0.15); body.stop(end + 0.15);
  }

  // ---------- drums ----------
  function kick(t, v, dest) { osc('sine', 150, t, dest, v, 0.002, 0.28, 42); }
  function snare(t, v, dest) { noise(t, dest, v * 0.7, 0.002, 0.14, 'bandpass', 1900, 0.8); osc('triangle', 200, t, dest, v * 0.4, 0.002, 0.07, 140); }
  function clap(t, v, dest) {
    for (let i = 0; i < 3; i++) noise(t + i * 0.011, dest, v * 0.5, 0.001, 0.02, 'bandpass', 1300, 1.2);
    noise(t + 0.033, dest, v * 0.6, 0.001, 0.13, 'bandpass', 1200, 1.0);
  }
  function hat(t, v, dest) { noise(t, dest, v * 0.35, 0.001, 0.035, 'highpass', 7500, 0.7); }
  function shaker(t, v, dest) { noise(t, dest, v * 0.25, 0.012, 0.05, 'highpass', 5200, 0.7); }
  function wood(t, v, dest) { osc('sine', 1250, t, dest, v * 0.4, 0.001, 0.05, 900); }

  // ---------- songs ----------
  // Melody: one string per bar, 8 slots (eighth notes). Numbers are scale steps (0 = key note, 7 = an octave up).
  // "-" holds the note, "." is a rest. Chords: semitone above the key + M (major) or m (minor).
  const THEME = ['4 . 4 5 4 . 2 .', '3 . 3 4 3 . 1 .', '2 . 2 3 2 . 0 1', '2 - - - . . . .',
                 '4 . 4 5 4 . 7 .', '6 . 6 5 4 . 3 .', '2 3 4 . 3 2 1 .', '0 - - - . . . .'];
  const KELP = ['0 . 2 4 . 2 0 .', '1 . 3 5 . 3 1 .', '3 . 5 7 . 5 3 .', '4 - - . 2 . 1 .',
                '0 . 2 4 . 7 6 .', '5 . 3 1 . 3 5 .', '4 . 3 . 2 . 1 .', '0 - - - . . . .'];
  const SHANTY = ['0 . 0 2 4 . 4 .', '4 3 2 . 0 . . .', '6 . 6 5 4 . 3 .', '1 - - . . . . .',
                  '0 . 2 . 4 . 7 .', '5 . 4 . 3 . 2 .', '3 2 1 . 4 . . .', '0 - - - . . . .'];
  const CITY = ['0 2 4 7 . 4 . 2', '5 . 4 . 2 0 . .', '3 5 7 . 9 . 7 5', '6 - 4 . 1 . . .',
                '0 2 4 7 . 9 . 7', '8 . 7 . 5 4 . .', '3 . 5 . 4 . 1 .', '0 - - - . 4 7 .'];
  const CAVE = ['4 . . . 7 . . .', '5 . . . 4 . 2 .', '2 . . . 4 . . .', '1 - - - . . . .',
                '4 . . . 9 . 8 .', '7 . . . 5 . 4 .', '2 . 3 . 4 . 1 .', '0 - - - . . . .'];
  const BOSS = ['0 0 7 0 6 0 4 .', '5 5 7 5 4 5 2 .', '6 6 8 6 4 6 3 .', '4 . 6 . 7 - - .',
                '0 0 7 0 6 0 4 .', '5 5 7 5 4 5 2 .', '3 3 4 3 2 3 1 .', '0 - - - 4 - - .'];
  const SONGS = {
    lagoon: { bpm: 116, key: 67, scale: MAJ, lead: 'uke', mel: THEME, chords: ['0M', '7M', '9m', '5M', '0M', '7M', '5M', '7M'], drums: 'bounce', doo: true },
    meadow: { bpm: 108, key: 62, scale: MAJ, lead: 'marimba', mel: KELP, chords: ['0M', '2m', '5M', '7M', '0M', '9m', '5M', '7M'], drums: 'soft', doo: true },
    ruins: { bpm: 112, key: 62, scale: MIN, lead: 'marimba', mel: SHANTY, chords: ['0m', '0m', '10M', '10M', '0m', '8M', '7M', '0m'], drums: 'shanty', doo: false },
    jelly: { bpm: 100, key: 64, scale: MAJ, lead: 'glock', mel: CITY, chords: ['0M', '9m', '5M', '7M'], drums: 'soft', doo: false, pad: true },
    ice: { bpm: 96, key: 69, scale: MAJ, lead: 'glock', mel: THEME, chords: ['0M', '7M', '9m', '5M', '0M', '7M', '5M', '7M'], drums: 'soft', doo: false, pad: true },
    volcano: { bpm: 132, key: 60, scale: MIN, lead: 'square', mel: SHANTY, chords: ['0m', '0m', '10M', '10M', '0m', '8M', '7M', '0m'], drums: 'drive', doo: false },
    deep: { bpm: 88, key: 55, scale: MIN, lead: 'glock', mel: CAVE, chords: ['0m', '8M', '3M', '7M'], drums: 'soft', doo: false, pad: true },
    highway: { bpm: 134, key: 65, scale: MAJ, lead: 'marimba', mel: CITY, chords: ['0M', '9m', '5M', '7M'], drums: 'funk', doo: true },
    boss2: { bpm: 146, key: 62, scale: MIN, lead: 'square', mel: BOSS, chords: ['0m', '8M', '10M', '7M'], drums: 'drive', doo: false },
    title: { bpm: 112, key: 60, scale: MAJ, lead: 'marimba', mel: THEME, chords: ['0M', '7M', '9m', '5M', '0M', '7M', '5M', '7M'], drums: 'bounce', doo: true },
    reef: { bpm: 120, key: 62, scale: MAJ, lead: 'marimba', mel: THEME, chords: ['0M', '7M', '9m', '5M', '0M', '7M', '5M', '7M'], drums: 'bounce', doo: true },
    kelp: { bpm: 104, key: 65, scale: MAJ, lead: 'uke', mel: KELP, chords: ['0M', '2m', '5M', '7M', '0M', '9m', '5M', '7M'], drums: 'soft', doo: false },
    ship: { bpm: 126, key: 57, scale: MIN, lead: 'square', mel: SHANTY, chords: ['0m', '0m', '10M', '10M', '0m', '8M', '7M', '0m'], drums: 'shanty', doo: false },
    city: { bpm: 128, key: 60, scale: MAJ, lead: 'glock', mel: CITY, chords: ['0M', '9m', '5M', '7M'], drums: 'funk', doo: true },
    cave: { bpm: 92, key: 57, scale: MIN, lead: 'glock', mel: CAVE, chords: ['0m', '8M', '3M', '7M'], drums: 'soft', doo: false, pad: true },
    boss: { bpm: 138, key: 57, scale: MIN, lead: 'square', mel: BOSS, chords: ['0m', '8M', '10M', '7M'], drums: 'drive', doo: false },
    rush: { bpm: 142, key: 62, scale: MAJ, lead: 'glock', mel: CITY, chords: ['0M', '9m', '5M', '7M'], drums: 'drive', doo: true },
    shop: { bpm: 100, key: 67, scale: MAJ, lead: 'glock', mel: KELP, chords: ['0M', '2m', '5M', '7M', '0M', '9m', '5M', '7M'], drums: 'soft', doo: false },
    party: { bpm: 126, key: 64, scale: MAJ, lead: 'marimba', mel: THEME, chords: ['0M', '7M', '9m', '5M', '0M', '7M', '5M', '7M'], drums: 'funk', doo: true },
  };

  function parse(song) {
    const bars = song.mel.map(b => b.trim().split(/\s+/));
    const notes = []; // per bar: list of {slot, len, n}
    for (const bar of bars) {
      const list = [];
      bar.forEach((tok, i) => {
        if (tok === '.' || tok === '-') return;
        let len = 1; while (bar[i + len] === '-') len++;
        list.push({ slot: i, len, n: +tok });
      });
      notes.push(list);
    }
    const chords = song.chords.map(c => ({ root: parseInt(c), minor: c.endsWith('m') }));
    return { notes, chords };
  }
  function degree(song, n) {
    const oct = Math.floor(n / 7), d = ((n % 7) + 7) % 7;
    return song.key + song.scale[d] + 12 * oct;
  }

  function play(name) {
    if (!ctx) { S.pending = name; return; }
    if (S.name === name) return;
    S.song = SONGS[name]; S.name = name; S.step = 0; S.nextT = ctx.currentTime + 0.12; S.parsed = parse(S.song);
    if (!S.timer) S.timer = setInterval(tick, 40);
  }
  function stop() { S.song = null; S.name = ''; }
  function tick() {
    if (!S.song || !ctx) return;
    const sp = 60 / S.song.bpm / 4;
    if (S.nextT < ctx.currentTime - 0.3) S.nextT = ctx.currentTime + 0.05;
    while (S.nextT < ctx.currentTime + 0.22) { schedule(S.step, S.nextT, sp); S.step++; S.nextT += sp; }
  }
  function schedule(step, t, sp) {
    const song = S.song, P = S.parsed, s = step % 16, bar = Math.floor(step / 16);
    const M = P.notes.length, pass = Math.floor(bar / M), mb = bar % M;
    const ch = P.chords[bar % P.chords.length];
    const root = song.key + ch.root, tones = [0, ch.minor ? 3 : 4, 7];
    let bassM = root; while (bassM > 47) bassM -= 12; while (bassM < 36) bassM += 12;
    let chordM = root; while (chordM > 64) chordM -= 12; while (chordM < 55) chordM += 12;
    const d = song.drums, v = 1;
    // drums
    if (d === 'bounce') {
      if (s === 0 || s === 8 || s === 10) kick(t, 0.9, music);
      if (s === 4 || s === 12) clap(t, 0.5, music);
      if (s % 2 === 1) shaker(t, 0.5, music);
    } else if (d === 'funk') {
      if (s === 0 || s === 6 || s === 10) kick(t, 0.9, music);
      if (s === 4 || s === 12) { snare(t, 0.55, music); clap(t, 0.3, music); }
      if (s % 2 === 0) hat(t, s % 4 === 2 ? 0.6 : 0.35, music);
    } else if (d === 'shanty') {
      if (s === 0 || s === 8) kick(t, 0.85, music);
      if (s === 4 || s === 12) clap(t, 0.45, music);
      if (s === 2 || s === 6 || s === 10 || s === 14) wood(t, 0.6, music);
    } else if (d === 'drive') {
      if (s % 4 === 0) kick(t, 0.95, music);
      if (s === 4 || s === 12) snare(t, 0.6, music);
      if (s % 2 === 0) hat(t, 0.4, music);
    } else if (d === 'soft') {
      if (s === 0 || s === 10) kick(t, 0.55, music);
      if (s === 8) clap(t, 0.25, music);
      if (s % 4 === 2) shaker(t, 0.45, music);
    }
    // bass
    const bassPat = d === 'drive' ? [0, 4, 8, 12] : d === 'funk' ? [0, 3, 6, 10, 12] : [0, 6, 8, 14];
    const bi = bassPat.indexOf(s);
    if (bi >= 0) {
      const m = bassM + (d === 'funk' && bi === 4 ? 12 : bi === 1 && d !== 'drive' ? 7 : 0);
      INST.bass(m, t, sp * 2.5, 0.42 * v, music);
    }
    // chords
    if (song.pad) {
      if (s === 0) for (const k of tones) INST.pad(chordM + k, t, sp * 16, 0.5, music);
    } else if (s === 2 || s === 6 || s === 10 || s === 14) {
      for (let i = 0; i < 3; i++) INST.uke(chordM + tones[i], t + i * 0.008, sp, 0.09, music);
    }
    // melody
    if (s % 2 === 0) {
      const slot = s / 2;
      for (const n of P.notes[mb]) if (n.slot === slot) {
        const m = degree(song, n.n) + (song.lead === 'marimba' ? 12 : song.lead === 'glock' ? 0 : song.lead === 'uke' ? 12 : 0);
        INST[song.lead](m, t, n.len * sp * 2, song.lead === 'square' ? 0.5 : 0.36, music);
      }
      // backing "doo doo" voices on every second time round
      if (song.doo && pass % 2 === 1 && [0, 2, 3, 5, 6].includes(slot)) {
        let vm = chordM + tones[slot === 3 || slot === 6 ? 1 : 2]; if (vm < 62) vm += 12;
        doo(vm, t, sp * (slot === 6 ? 3 : 1.4), 0.16, music);
      }
    }
  }

  // ---------- ambience ----------
  function ambience() {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
    const g = ctx.createGain(); g.gain.value = 0.05;
    s.connect(lp); lp.connect(g); g.connect(sfx); s.start();
    setInterval(() => { if (ctx.state === 'running' && Math.random() < 0.5) blub(0.05 + Math.random() * 0.05); }, 1300);
  }
  function blub(v) {
    const t = ctx.currentTime, f = 300 + Math.random() * 500;
    osc('sine', f, t, sfx, v, 0.004, 0.08, f * 2.2);
  }

  // ---------- sound effects ----------
  const fx = {
    bubble() { const t = ctx.currentTime; osc('sine', 260, t, sfx, 0.35, 0.004, 0.12, 900); noise(t, sfx, 0.08, 0.002, 0.05, 'bandpass', 2000, 2); },
    pop() { const t = ctx.currentTime; osc('sine', 1300, t, sfx, 0.3, 0.001, 0.06, 300); noise(t, sfx, 0.12, 0.001, 0.03, 'highpass', 3000); },
    coin() { const t = ctx.currentTime; osc('square', 988, t, sfx, 0.09, 0.002, 0.07); osc('square', 1319, t + 0.06, sfx, 0.09, 0.002, 0.18); osc('sine', 2637, t + 0.06, sfx, 0.05, 0.002, 0.2); },
    gem() { const t = ctx.currentTime; [1047, 1319, 1568, 2093].forEach((f, i) => osc('sine', f, t + i * 0.05, sfx, 0.18, 0.002, 0.25)); },
    hurt() { const t = ctx.currentTime; osc('sine', 520, t, sfx, 0.4, 0.004, 0.35, 140); osc('triangle', 260, t, sfx, 0.2, 0.004, 0.3, 90); },
    trap() { const t = ctx.currentTime; for (let i = 0; i < 4; i++) osc('sine', 300 + i * 120, t + i * 0.05, sfx, 0.22, 0.004, 0.1, 800 + i * 200); },
    happy() { const t = ctx.currentTime; [0, 4, 7, 12, 16].forEach((k, i) => INST.glock(72 + k, t + i * 0.07, 0.2, 0.5, sfx)); },
    free() { const t = ctx.currentTime; [0, 7, 12].forEach((k, i) => INST.marimba(79 + k, t + i * 0.08, 0.2, 0.5, sfx)); },
    checkpoint() { const t = ctx.currentTime; [0, 4, 7].forEach((k, i) => INST.glock(67 + k, t + i * 0.1, 0.3, 0.5, sfx)); },
    warn() { const t = ctx.currentTime; osc('square', 700, t, sfx, 0.08, 0.002, 0.06); osc('square', 700, t + 0.1, sfx, 0.08, 0.002, 0.06); },
    zoom() { const t = ctx.currentTime; noise(t, sfx, 0.25, 0.02, 0.4, 'bandpass', 600, 1.5, 2500); },
    click() { const t = ctx.currentTime; osc('sine', 900, t, sfx, 0.25, 0.001, 0.05, 1400); },
    buy() { const t = ctx.currentTime; for (let i = 0; i < 6; i++) osc('square', 1200 + i * 150, t + i * 0.045, sfx, 0.06, 0.002, 0.08); [0, 4, 7, 12].forEach((k, i) => INST.glock(72 + k, t + 0.3 + i * 0.06, 0.2, 0.5, sfx)); },
    nope() { const t = ctx.currentTime; osc('triangle', 300, t, sfx, 0.25, 0.004, 0.12); osc('triangle', 240, t + 0.13, sfx, 0.25, 0.004, 0.18); },
    heart() { const t = ctx.currentTime; [0, 5, 9, 12].forEach((k, i) => INST.marimba(72 + k, t + i * 0.06, 0.2, 0.5, sfx)); },
    splash() { const t = ctx.currentTime; noise(t, sfx, 0.3, 0.01, 0.5, 'lowpass', 3000, 0.7, 400); },
    grr() {
      const t = ctx.currentTime, o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(95, t); o.frequency.linearRampToValueAtTime(70, t + 0.9);
      const trem = ctx.createOscillator(); trem.frequency.value = 22; const tg = ctx.createGain(); tg.gain.value = 0.5;
      const g = ctx.createGain(); env(g, t, 0.06, 0.4, 0.9);
      const amp = ctx.createGain(); amp.gain.value = 0.5; trem.connect(tg); tg.connect(amp.gain);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
      o.connect(lp); lp.connect(amp); amp.connect(g); g.connect(sfx); o.start(t); trem.start(t); o.stop(t + 1.1); trem.stop(t + 1.1);
    },
    sing() {
      const t = ctx.currentTime, b = 0.16;
      const tune = [[72, 0, 1], [72, 1, 1], [74, 2, 1], [76, 3, 2], [74, 5, 1], [76, 6, 1], [79, 7, 3], [76, 11, 1], [79, 12, 1], [84, 13, 4]];
      for (const [m, at, l] of tune) doo(m, t + at * b, l * b * 0.9, 0.55, sfx);
      for (const [m, at, l] of tune) doo(m - 5, t + at * b, l * b * 0.9, 0.2, sfx, 'oh');
    },
    talk(pitch) {
      const t = ctx.currentTime, vow = ['oo', 'ah', 'ee', 'oh'][Math.floor(Math.random() * 4)];
      doo(pitch + Math.floor(Math.random() * 5), t, 0.06, 0.3, sfx, vow);
    },
    win() {
      const t = ctx.currentTime;
      [[60, 0], [64, 0.12], [67, 0.24], [72, 0.36], [67, 0.6], [72, 0.72]].forEach(([m, d]) => INST.marimba(m + 12, t + d, 0.2, 0.6, sfx));
      [60, 64, 67, 72].forEach(m => INST.glock(m, t + 0.95, 1, 0.45, sfx));
      [0, 0.12, 0.24, 0.36].forEach(d => kick(t + d * 2, 0.4, sfx));
      doo(79, t + 0.95, 0.6, 0.4, sfx, 'ah');
    },
    oops() { const t = ctx.currentTime; [67, 66, 65, 64].forEach((m, i) => INST.marimba(m, t + i * 0.2, 0.2, 0.5, sfx)); },
  };

  function sfxPlay(name, arg) { if (!ctx || ctx.state !== 'running') return; try { fx[name](arg); } catch (e) { } }
  function setVolumes(m, s) {
    musicVol = m; sfxVol = s;
    if (ctx) { music.gain.setTargetAtTime(m, ctx.currentTime, 0.05); sfx.gain.setTargetAtTime(s, ctx.currentTime, 0.05); }
  }
  return { init, play, stop, sfx: sfxPlay, setVolumes, get ctx() { return ctx; }, get songName() { return S.name; } };
})();
