// All sound and music is synthesised live with WebAudio — nothing to download, and no feedback loops anywhere
// (every node graph is one-way, so nothing can run away and get loud). The music is a dark synthwave track that
// sits muffled under the dark, then the filter throws open and the drums and arpeggio crash in when the neon flashes.
let ctx = null, master = null, sfxBus = null, musicBus = null, musicLP = null, verbIn = null, hum = null, humGain = null, rainGain = null;
const layer = {};
const VOL = { music: 0.5, sfx: 1 };
let musicOn = true, sfxOn = true;
try { musicOn = localStorage.getItem('ns.music') !== '0'; sfxOn = localStorage.getItem('ns.sfx') !== '0'; } catch { }
const now = () => ctx ? ctx.currentTime : 0;
const midi = m => 440 * Math.pow(2, (m - 69) / 12);
const rnd = (a, b) => a + Math.random() * (b - a);

function build(c) {
  ctx = c;
  // master: gain → compressor → soft clipper → speakers
  const shaper = ctx.createWaveShaper(); const curve = new Float32Array(2048);
  for (let i = 0; i < 2048; i++) { const x = i / 1023.5 - 1; curve[i] = Math.tanh(x * 1.4) / Math.tanh(1.4); }
  shaper.curve = curve; shaper.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 6; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.18; comp.connect(shaper);
  master = ctx.createGain(); master.gain.value = 0.8; master.connect(comp);
  sfxBus = ctx.createGain(); sfxBus.gain.value = sfxOn ? VOL.sfx : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = musicOn ? VOL.music : 0; musicBus.connect(master);
  musicLP = ctx.createBiquadFilter(); musicLP.type = 'lowpass'; musicLP.frequency.value = 900; musicLP.Q.value = 0.9; musicLP.connect(musicBus);
  for (const k of ['bass', 'pad', 'arp', 'drums', 'hats', 'lead']) { layer[k] = ctx.createGain(); layer[k].connect(musicLP); }
  // reverb (a precomputed noise tail — a convolver, not a feedback loop)
  const verb = ctx.createConvolver(), len = Math.floor(ctx.sampleRate * 2.2), ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
  verb.buffer = ir; verbIn = ctx.createGain(); verbIn.connect(verb); const vg = ctx.createGain(); vg.gain.value = 0.3; verb.connect(vg); vg.connect(master);
  // the neon hum that never stops
  humGain = ctx.createGain(); humGain.gain.value = 0; humGain.connect(sfxBus);
  const hlp = ctx.createBiquadFilter(); hlp.type = 'lowpass'; hlp.frequency.value = 520; hlp.connect(humGain);
  for (const [f, v] of [[60, 0.5], [120, 0.35], [180, 0.12]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = f; g.gain.value = v; o.connect(g); g.connect(hlp); o.start(); }
  // rain bed (only up in the alley)
  rainGain = ctx.createGain(); rainGain.gain.value = 0; rainGain.connect(sfxBus);
  const rs = ctx.createBufferSource(); rs.buffer = nb(); rs.loop = true; const rf = ctx.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 1400;
  const rf2 = ctx.createBiquadFilter(); rf2.type = 'lowpass'; rf2.frequency.value = 7000; rs.connect(rf); rf.connect(rf2); rf2.connect(rainGain); rs.start();
  setMood('menu', true);
  setInterval(schedule, 25);
}
export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { build(new (window.AudioContext || window.webkitAudioContext)()); } catch (e) { console.warn(e); }
}
export const audioReady = () => !!ctx && ctx.state === 'running';
export function setMusic(on) { musicOn = on; try { localStorage.setItem('ns.music', on ? '1' : '0'); } catch { } if (musicBus) musicBus.gain.setTargetAtTime(on ? VOL.music : 0, now(), 0.1); }
export function setSfx(on) { sfxOn = on; try { localStorage.setItem('ns.sfx', on ? '1' : '0'); } catch { } if (sfxBus) sfxBus.gain.setTargetAtTime(on ? VOL.sfx : 0, now(), 0.05); }
export const audioState = () => ({ music: musicOn, sfx: sfxOn });

// ---------------------------------------------------------------- building blocks
let noiseBuf = null;
function nb() { if (!noiseBuf) { const n = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; } return noiseBuf; }
function env(g, t, vol, a, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
function send(node, amt) { if (!amt) return; const s = ctx.createGain(); s.gain.value = amt; node.connect(s); s.connect(verbIn); }
function tone(f, t, dur, { type = 'sine', vol = 0.2, a = 0.004, slide = 0, out = sfxBus, rev = 0, detune = 0, lp = 0, lpEnd = 0, q = 1 } = {}) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + dur);
  env(g, t, vol, a, dur);
  let n = o;
  if (lp) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(lp, t); fl.Q.value = q; if (lpEnd) fl.frequency.exponentialRampToValueAtTime(lpEnd, t + dur); o.connect(fl); n = fl; }
  n.connect(g); g.connect(out); send(g, rev);
  o.start(t); o.stop(t + dur + 0.05);
}
function noise(t, dur, { vol = 0.2, f = 2000, q = 1, type = 'bandpass', slide = 0, out = sfxBus, a = 0.002, rev = 0, rate = 1 } = {}) {
  if (!ctx) return;
  const s = ctx.createBufferSource(); s.buffer = nb(); s.playbackRate.value = rate;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (slide) fl.frequency.exponentialRampToValueAtTime(Math.max(40, f * slide), t + dur);
  const g = ctx.createGain(); env(g, t, vol, a, dur);
  s.connect(fl); fl.connect(g); g.connect(out); send(g, rev);
  s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}
// a positional output: pans and fades with distance from the listener, muffled through walls
const ear = { x: 0, z: 0, yaw: 0 };
export function setEar(x, z, yaw) { ear.x = x; ear.z = z; ear.yaw = yaw; }
function at(x, z, range = 22, muffle = false) {
  if (!ctx) return null;
  const dx = x - ear.x, dz = z - ear.z, d = Math.hypot(dx, dz);
  if (d > range) return null;
  // listener's right = (cos yaw, -sin yaw) when forward is (-sin yaw, -cos yaw)
  const right = d < 0.01 ? 0 : (dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw)) / d;
  const p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.95, Math.min(0.95, right * 0.9));
  const g = ctx.createGain(); g.gain.value = Math.pow(1 - d / range, 1.6);
  let head = g;
  if (muffle) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 650; f.connect(g); head = f; }
  g.connect(p); p.connect(sfxBus);
  return head;
}

// ---------------------------------------------------------------- sound effects
export const sfx = {
  click() { const t = now(); tone(1320, t, 0.05, { type: 'square', vol: 0.05, lp: 3000 }); tone(1980, t + 0.03, 0.05, { type: 'square', vol: 0.035, lp: 3000 }); },
  back() { const t = now(); tone(880, t, 0.06, { type: 'square', vol: 0.045, lp: 2500, slide: 0.6 }); },
  join() { const t = now(); [64, 67, 71, 76].forEach((m, i) => tone(midi(m), t + i * 0.06, 0.25, { type: 'triangle', vol: 0.09, rev: 0.3 })); },
  chat() { const t = now(); tone(1500, t, 0.07, { type: 'sine', vol: 0.06 }); tone(2250, t + 0.05, 0.08, { type: 'sine', vol: 0.05 }); },
  // the buzz before a flash: the tubes stutter and crackle
  warn(dur = 1) {
    if (!ctx) return; const t = now();
    const g = ctx.createGain(); g.connect(sfxBus); g.gain.setValueAtTime(0, t);
    for (let s = 0; s < dur; s += 0.045) g.gain.setValueAtTime(Math.random() < 0.55 ? 0.05 + 0.13 * (s / dur) : 0.004, t + s);
    g.gain.setValueAtTime(0, t + dur);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(400, t); lp.frequency.linearRampToValueAtTime(3200, t + dur); lp.connect(g);
    for (const f of [60, 120, 240]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(t); o.stop(t + dur + 0.05); }
    for (let i = 0; i < 9; i++) noise(t + Math.random() * dur, 0.03, { vol: 0.12, f: 3500 + Math.random() * 4000, q: 2 });
    // a rising riser under it
    noise(t, dur, { vol: 0.07, f: 600, slide: 8, q: 3, a: dur * 0.9 });
  },
  // FLASH: a big electric zap + a chord stab
  flash() {
    const t = now();
    noise(t, 0.35, { vol: 0.4, f: 5000, type: 'highpass', rev: 0.25 });
    noise(t, 0.12, { vol: 0.3, f: 1800, q: 0.7 });
    tone(110, t, 0.5, { type: 'sine', vol: 0.4, slide: 0.4 });
    for (const m of [57, 64, 69, 72, 76]) tone(midi(m), t, 1.1, { type: 'sawtooth', vol: 0.045, lp: 6000, lpEnd: 600, rev: 0.4, detune: rnd(-12, 12) });
    tone(midi(93), t + 0.02, 0.6, { type: 'triangle', vol: 0.06, rev: 0.5 });
  },
  dark() { const t = now(); tone(300, t, 0.6, { type: 'sawtooth', vol: 0.07, slide: 0.12, lp: 1400, lpEnd: 150 }); noise(t, 0.25, { vol: 0.05, f: 900, slide: 0.2 }); },
  step(x, z, loud, muffle) {
    const o = at(x, z, loud === 2 ? 26 : 12, muffle); if (!o) return;
    const t = now() + Math.random() * 0.01, v = loud === 2 ? 0.55 : 0.22;
    const s = ctx.createBufferSource(); s.buffer = nb(); s.playbackRate.value = rnd(0.8, 1.1);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = loud === 2 ? rnd(500, 750) : rnd(380, 520); f.Q.value = 1.4;
    const g = ctx.createGain(); env(g, t, v, 0.003, loud === 2 ? 0.12 : 0.08);
    s.connect(f); f.connect(g); g.connect(o); s.start(t, Math.random()); s.stop(t + 0.2);
    const o2 = ctx.createOscillator(), g2 = ctx.createGain(); o2.frequency.setValueAtTime(loud === 2 ? 95 : 80, t); o2.frequency.exponentialRampToValueAtTime(45, t + 0.08); env(g2, t, v * 0.6, 0.002, 0.09); o2.connect(g2); g2.connect(o); o2.start(t); o2.stop(t + 0.12);
  },
  myStep(run) { const t = now(); noise(t, run ? 0.09 : 0.06, { vol: run ? 0.07 : 0.035, f: run ? 650 : 450, q: 1.3 }); tone(70, t, 0.07, { vol: run ? 0.06 : 0.03, slide: 0.6 }); },
  crouch(down) { const t = now(); noise(t, 0.18, { vol: 0.05, f: down ? 1400 : 900, slide: down ? 0.5 : 1.8, q: 0.8 }); },
  lunge() { const t = now(); noise(t, 0.22, { vol: 0.16, f: 700, slide: 4, q: 1.2 }); },
  tag(x, z) {
    const t = now();
    const o = x == null ? sfxBus : at(x, z, 40) || sfxBus;
    [69, 76, 81, 88].forEach((m, i) => tone(midi(m), t + i * 0.045, 0.22, { type: 'square', vol: 0.07, lp: 5000, out: o, rev: 0.2 }));
    noise(t, 0.25, { vol: 0.2, f: 3000, slide: 0.3, q: 0.8, out: o });
    tone(55, t, 0.35, { type: 'sine', vol: 0.3, slide: 0.5, out: o });
  },
  gotTagged() {
    const t = now();
    [76, 72, 67, 60, 55].forEach((m, i) => tone(midi(m), t + i * 0.07, 0.25, { type: 'square', vol: 0.07, lp: 2400, rev: 0.3 }));
    for (let i = 0; i < 6; i++) noise(t + i * 0.05, 0.04, { vol: 0.12, f: rnd(800, 5000), q: 3 });
    tone(80, t, 0.8, { type: 'sawtooth', vol: 0.12, slide: 0.3, lp: 900 });
  },
  heartbeat(v = 1) { const t = now(); tone(58, t, 0.16, { vol: 0.32 * v, slide: 0.7 }); tone(52, t + 0.2, 0.2, { vol: 0.24 * v, slide: 0.7 }); },
  beep(hi) { const t = now(); tone(hi ? 1320 : 880, t, hi ? 0.4 : 0.14, { type: 'square', vol: 0.06, lp: 4000, rev: 0.2 }); },
  go() { const t = now(); for (const m of [45, 52, 57, 64]) tone(midi(m), t, 1.2, { type: 'sawtooth', vol: 0.06, lp: 3000, lpEnd: 400, rev: 0.4 }); noise(t, 0.6, { vol: 0.12, f: 8000, type: 'highpass', rev: 0.4 }); },
  win() { const t = now(); [[60, 0], [64, 0.12], [67, 0.24], [72, 0.36], [76, 0.5], [79, 0.5], [84, 0.5]].forEach(([m, d]) => tone(midi(m), t + d, 0.9, { type: 'triangle', vol: 0.08, rev: 0.5 })); },
  lose() { const t = now(); [[64, 0], [63, 0.25], [62, 0.5], [61, 0.75]].forEach(([m, d]) => tone(midi(m), t + d, 0.5, { type: 'sawtooth', vol: 0.05, lp: 1500, rev: 0.3 })); },
  saved() { const t = now(); tone(1760, t, 0.08, { type: 'sine', vol: 0.03 }); },
};

// hum level and rain follow the light
export function setAmbience(level, rain) {
  if (!ctx) return;
  humGain.gain.setTargetAtTime(0.01 + level * 0.045, now(), 0.05);
  rainGain.gain.setTargetAtTime(rain ? 0.05 : 0, now(), 0.5);
}

// ---------------------------------------------------------------- music
// chords are [root midi, minor?]; each song is 4 bars of 16 sixteenth steps
const SONGS = {
  menu: { bpm: 92, ch: [[57, 1], [53, 0], [48, 0], [55, 0]] },
  0: { bpm: 108, ch: [[57, 1], [53, 0], [60, 0], [55, 0]] },
  1: { bpm: 100, ch: [[50, 1], [46, 0], [53, 0], [48, 0]] },
  2: { bpm: 112, ch: [[52, 1], [48, 0], [55, 0], [50, 1]] },
  end: { bpm: 96, ch: [[53, 0], [55, 0], [57, 1], [57, 1]] },
};
const M = { song: SONGS.menu, mood: 'menu', step: 0, next: 0, bar: 0 };
export function setSong(k) { M.song = SONGS[k] || SONGS.menu; }
// mood: menu / hide / dark / flash / end — sets which layers play and how open the filter is
export function setMood(mood, instant = false) {
  M.mood = mood;
  if (!ctx) return;
  const L = { menu: { bass: 0.5, pad: 0.8, arp: 0.35, drums: 0, hats: 0.25, lead: 0.4, f: 2600 },
    hide: { bass: 0.6, pad: 0.6, arp: 0, drums: 0.0, hats: 0.5, lead: 0, f: 1100 },
    dark: { bass: 0.8, pad: 0.55, arp: 0.0, drums: 0.45, hats: 0.35, lead: 0, f: 750 },
    flash: { bass: 1, pad: 0.8, arp: 0.9, drums: 1, hats: 1, lead: 0.7, f: 9000 },
    end: { bass: 0.6, pad: 1, arp: 0.5, drums: 0.4, hats: 0.4, lead: 0.6, f: 4000 } }[mood];
  const tc = instant ? 0.01 : mood === 'flash' ? 0.03 : 0.35;
  for (const k in layer) layer[k].gain.setTargetAtTime(L[k], now(), tc);
  musicLP.frequency.setTargetAtTime(L.f, now(), tc);
}
function schedule() {
  if (!ctx) return;
  const spb = 60 / M.song.bpm / 4;
  if (M.next < now()) M.next = now() + 0.05;
  while (M.next < now() + 0.2) { playStep(M.step, M.next, spb); M.step = (M.step + 1) % 64; M.next += spb; }
}
const ARP = [0, 1, 2, 3, 2, 1, 2, 3, 0, 2, 1, 3, 2, 3, 1, 2];
const LEAD = [[0, 4, 12], [6, 2, 10], [8, 4, 7], [12, 3, 5]];   // [step, length, chord tone index into scale offsets]
function playStep(s, t, spb) {
  const bar = Math.floor(s / 16), st = s % 16, [root, minor] = M.song.ch[bar];
  const tri = [0, minor ? 3 : 4, 7, 12];
  // drums
  if (st % 4 === 0) { tone(150, t, 0.32, { vol: 0.55, slide: 0.28, out: layer.drums }); }
  if (st === 4 || st === 12) { noise(t, 0.18, { vol: 0.28, f: 1800, q: 0.8, out: layer.drums, rev: 0.15 }); tone(200, t, 0.1, { vol: 0.12, slide: 0.6, type: 'triangle', out: layer.drums }); }
  if (st % 2 === 0) noise(t, st % 4 === 2 ? 0.07 : 0.035, { vol: st % 4 === 2 ? 0.1 : 0.05, f: 9000, type: 'highpass', out: layer.hats });
  // bass: driving eighth notes on the root, octave pop on the off-beats
  if (st % 2 === 0) tone(midi(root - 12 + (st % 8 === 6 ? 12 : 0)), t, spb * 1.8, { type: 'sawtooth', vol: 0.16, lp: 900, lpEnd: 220, q: 4, out: layer.bass });
  // pad: one long chord per bar
  if (st === 0) for (const k of tri.slice(0, 3)) for (const d of [-9, 9]) tone(midi(root + k), t, spb * 16, { type: 'sawtooth', vol: 0.03, a: spb * 4, lp: 1600, detune: d, out: layer.pad, rev: 0.3 });
  // arpeggio
  tone(midi(root + 12 + tri[ARP[st]]), t, spb * 0.9, { type: 'square', vol: 0.04, lp: 3500, lpEnd: 900, out: layer.arp, rev: 0.25 });
  // lead hook
  for (const [ls, len, ti] of LEAD) if (st === ls && bar % 2 === 0) tone(midi(root + 24 + [0, 2, 3, 5, 7, 8, 10, 12][ti % 8] - (minor ? 0 : 0)), t, spb * len, { type: 'sawtooth', vol: 0.035, a: 0.02, lp: 4000, out: layer.lead, rev: 0.45, detune: 5 });
}
