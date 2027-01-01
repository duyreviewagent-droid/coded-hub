// SPELLDOWN audio: procedural sound effects, a jazzy game-show loop, and the word announcer.
// Everything is one-shot nodes into a limited master bus (no feedback loops anywhere).
let ctx = null, master, musicBus, sfxBus, voiceBus, voiceAn, noiseBuf;
const vol = { music: 0.5, sfx: 0.8 };
try { const s = JSON.parse(localStorage.getItem('sd.vol') || 'null'); if (s) Object.assign(vol, s); } catch {}
const saveVol = () => { try { localStorage.setItem('sd.vol', JSON.stringify(vol)); } catch {} };

export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -8; comp.knee.value = 6; comp.ratio.value = 16; comp.attack.value = 0.002; comp.release.value = 0.15;
  const clip = ctx.createWaveShaper();
  const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; c[i] = Math.tanh(x * 1.2) / Math.tanh(1.2); }
  clip.curve = c;
  master = ctx.createGain(); master.gain.value = 0.9;
  master.connect(comp); comp.connect(clip); clip.connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.gain.value = vol.music * 0.5; musicBus.connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = vol.sfx; sfxBus.connect(master);
  voiceBus = ctx.createGain(); voiceBus.gain.value = 1.15; voiceBus.connect(master);
  voiceAn = ctx.createAnalyser(); voiceAn.fftSize = 512; voiceBus.connect(voiceAn);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startMusic();
}
export const getVol = () => ({ ...vol });
export function setVol(k, v) {
  vol[k] = Math.max(0, Math.min(1, v)); saveVol();
  if (!ctx) return;
  if (k === 'music') duck(false, 0.1); else sfxBus.gain.setTargetAtTime(vol.sfx, ctx.currentTime, 0.05);
}

// ---------------------------------------------------------------- building blocks
function tone(freq, t, dur, { type = 'sine', gain = 0.3, attack = 0.005, bus = sfxBus, slide = 0, lp = 0, detune = 0 } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let out = o;
  if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.7; o.connect(f); out = f; }
  out.connect(g); g.connect(bus);
  o.start(t); o.stop(t + dur + 0.05);
}
function noise(t, dur, { gain = 0.2, type = 'bandpass', freq = 2000, q = 1, bus = sfxBus, attack = 0.001 } = {}) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(bus);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

// ---------------------------------------------------------------- sound effects
export const sfx = {
  key() { if (!ctx) return; const t = ctx.currentTime, p = 0.9 + Math.random() * 0.25; noise(t, 0.035, { gain: 0.35, freq: 3200 * p, q: 2.5 }); tone(1800 * p, t, 0.03, { gain: 0.06, type: 'square', lp: 4000 }); noise(t + 0.012, 0.05, { gain: 0.12, freq: 700, q: 1.5 }); },
  back() { if (!ctx) return; const t = ctx.currentTime; noise(t, 0.05, { gain: 0.3, freq: 1300, q: 2 }); tone(500, t, 0.05, { gain: 0.06, type: 'triangle' }); },
  submit() { if (!ctx) return; const t = ctx.currentTime; noise(t, 0.18, { gain: 0.18, type: 'highpass', freq: 2500, attack: 0.05 }); tone(600, t, 0.12, { gain: 0.08, slide: 2 }); },
  correct() {
    if (!ctx) return; const t = ctx.currentTime;
    [[76, 0], [83, 0.09]].forEach(([n, d]) => { tone(midi(n), t + d, 0.9, { gain: 0.14 }); tone(midi(n) * 2.01, t + d, 0.4, { gain: 0.03 }); tone(midi(n - 12), t + d, 0.9, { gain: 0.06, type: 'triangle' }); });
    noise(t, 0.4, { gain: 0.05, type: 'highpass', freq: 7000, attack: 0.01 });
  },
  wrong() {
    if (!ctx) return; const t = ctx.currentTime;
    tone(155, t, 0.28, { type: 'sawtooth', gain: 0.2, lp: 900 }); tone(158, t, 0.28, { type: 'square', gain: 0.1, lp: 700 });
    tone(116, t + 0.3, 0.5, { type: 'sawtooth', gain: 0.22, lp: 800 }); tone(118, t + 0.3, 0.5, { type: 'square', gain: 0.1, lp: 600 });
  },
  tick(hi) { if (!ctx) return; const t = ctx.currentTime; tone(hi ? 1400 : 1000, t, 0.06, { gain: 0.18, type: 'triangle' }); noise(t, 0.02, { gain: 0.1, freq: 3000, q: 4 }); },
  myTurn() { if (!ctx) return; const t = ctx.currentTime; [72, 76, 79, 84].forEach((n, i) => tone(midi(n), t + i * 0.09, 0.4, { gain: 0.13, type: 'triangle' })); },
  otherTurn() { if (!ctx) return; const t = ctx.currentTime; tone(midi(79), t, 0.2, { gain: 0.08 }); tone(midi(84), t + 0.08, 0.3, { gain: 0.07 }); },
  levelUp() { if (!ctx) return; const t = ctx.currentTime; [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => tone(midi(n), t + i * 0.06, 0.5, { gain: 0.1, type: 'square', lp: 3000 })); },
  win() {
    if (!ctx) return; const t = ctx.currentTime;
    const seq = [[67, 0], [72, 0.15], [76, 0.3], [79, 0.45], [76, 0.65], [79, 0.8]];
    seq.forEach(([n, d]) => { tone(midi(n), t + d, 0.5, { gain: 0.14, type: 'square', lp: 2600 }); tone(midi(n - 12), t + d, 0.5, { gain: 0.08, type: 'triangle' }); });
    [72, 76, 79, 84].forEach(n => tone(midi(n), t + 1.0, 1.4, { gain: 0.09, type: 'triangle' }));
    noise(t + 1.0, 1.2, { gain: 0.08, type: 'highpass', freq: 6000, attack: 0.01 });
  },
  lose() { if (!ctx) return; const t = ctx.currentTime; [[57, 0], [53, 0.35], [52, 0.7]].forEach(([n, d], i) => { tone(midi(n - 12), t + d, i === 2 ? 1.6 : 0.5, { type: 'sawtooth', gain: 0.12, lp: 700 }); tone(midi(n), t + d, i === 2 ? 1.6 : 0.5, { gain: 0.06 }); }); },
  chat() { if (!ctx) return; const t = ctx.currentTime; tone(1200, t, 0.06, { gain: 0.07 }); tone(1600, t + 0.05, 0.07, { gain: 0.06 }); },
  join() { if (!ctx) return; const t = ctx.currentTime; tone(500, t, 0.15, { gain: 0.1, slide: 2.2 }); },
  click() { if (!ctx) return; const t = ctx.currentTime; tone(900, t, 0.04, { gain: 0.08, type: 'triangle' }); noise(t, 0.02, { gain: 0.08, freq: 4000, q: 3 }); },
  count(go) { if (!ctx) return; const t = ctx.currentTime; tone(go ? 1320 : 880, t, go ? 0.5 : 0.18, { gain: 0.15, type: 'square', lp: 3000 }); },
  buzz() { if (!ctx) return; const t = ctx.currentTime; for (let i = 0; i < 3; i++) tone(210 + i * 7, t, 0.5, { type: 'sawtooth', gain: 0.025, lp: 600, detune: i * 12 }); },
};

// ---------------------------------------------------------------- music: a late-night minor-key groove
// A minor: Am9 – Fmaj7 – Dm9 – E7. Each bar: [bass root midi, chord tones].
const BARS = [
  [45, [57, 60, 64, 67, 71]], [41, [57, 60, 64, 65]], [38, [57, 60, 62, 65, 69]], [40, [56, 59, 62, 65]],
  [45, [57, 60, 64, 67, 71]], [41, [57, 60, 64, 65, 69]], [38, [57, 60, 62, 65]], [40, [56, 59, 62, 64, 68]],
];
const SCALE = [69, 72, 74, 76, 79, 81, 84];
let mood = 'menu', nextBeat = 0, beat = 0, musicTimer = null, duckLevel = 1, seed = 1;
const bpm = () => mood === 'tense' ? 116 : mood === 'game' ? 92 : 84;
const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export function setMood(m) { mood = m; }

function startMusic() {
  nextBeat = ctx.currentTime + 0.1;
  musicTimer = setInterval(scheduleMusic, 25);
}
function scheduleMusic() {
  if (!ctx || ctx.state !== 'running') return;
  while (nextBeat < ctx.currentTime + 0.25) { playBeat(beat, nextBeat); beat++; nextBeat += 60 / bpm() / 4; } // sixteenths
}
function playBeat(b, t) {
  const bus = musicBus, st = b % 16, bar = Math.floor(b / 16) % BARS.length, [root, chord] = BARS[bar];
  const sixteenth = 60 / bpm() / 4;
  t += st % 2 ? sixteenth * 0.22 : 0;             // lazy swing
  const tense = mood === 'tense', menu = mood === 'menu';
  // kick: 1, the "and" of 2, 3 (sometimes)
  if (st === 0 || st === 6 || (st === 10 && bar % 2)) tone(58, t, 0.45, { gain: 0.6, slide: 0.5, bus });
  // snare / clap on 2 and 4
  if (st === 4 || st === 12) { noise(t, 0.2, { gain: 0.2, freq: 1500, q: 0.7, bus }); noise(t + 0.01, 0.08, { gain: 0.12, freq: 3200, q: 1.2, bus }); }
  // hats
  if (st % 2 === 0 || tense) noise(t, 0.035, { gain: st % 4 === 2 ? 0.06 : 0.035, type: 'highpass', freq: 8000, bus });
  if (st === 14 && bar % 4 === 3) noise(t, 0.25, { gain: 0.05, type: 'highpass', freq: 6000, bus });   // open hat
  // sub bass
  if (st === 0) tone(midi(root), t, sixteenth * 7, { type: 'sine', gain: 0.4, bus });
  if (st === 10) tone(midi(root + (bar % 2 ? 7 : 12)), t, sixteenth * 4, { type: 'sine', gain: 0.28, bus });
  // warm keys: a soft chord at the top of the bar, a ghost stab on the offbeat
  if (st === 0) chord.forEach((n, i) => { tone(midi(n), t + i * 0.012, sixteenth * 14, { gain: 0.03, attack: 0.03, bus, lp: 1800 }); tone(midi(n) * 2.001, t, sixteenth * 6, { gain: 0.006, bus }); });
  if (!menu && st === 7) chord.slice(1, 4).forEach(n => tone(midi(n), t, sixteenth * 2, { gain: 0.02, bus, lp: 1400 }));
  // a sparse lead
  if (st % 4 === 0) seed = 11 + bar * 131 + st * 7 + (Math.floor(b / 128) % 2) * 977;
  if (st % 2 === 0 && rng() < (menu ? 0.12 : tense ? 0.3 : 0.18)) {
    const n = SCALE[Math.floor(rng() * SCALE.length)] - (tense ? 0 : 12);
    tone(midi(n), t, 0.6, { gain: 0.04, type: 'triangle', bus, lp: 2200 });
  }
}

function duck(on, tc = 0.12) {
  if (!ctx) return;
  duckLevel = on ? 0.25 : 1;
  musicBus.gain.setTargetAtTime(vol.music * 0.5 * duckLevel, ctx.currentTime, tc);
}

// ---------------------------------------------------------------- the TV host
// Every word, definition and sentence is a pre-recorded clip (voice/w|d|s/<word>.mp3, voice/p/<phrase>.mp3, made with
// Kokoro by tools/voice.py). If a clip is missing, the Mac app's system voice or the browser's speechSynthesis reads it.
const clips = new Map();
function clip(path) {
  if (!ctx) return Promise.resolve(null);
  if (!clips.has(path)) clips.set(path, fetch('voice/' + path + '.mp3').then(r => r.ok ? r.arrayBuffer() : null).then(b => b && ctx.decodeAudioData(b)).catch(() => null));
  return clips.get(path);
}
const slug = w => String(w).toLowerCase();
export function prefetchWord(w) { if (!w) return; clip('w/' + slug(w)); clip('d/' + slug(w)); clip('s/' + slug(w)); }
export function prefetchPhrases() { for (const k of Object.values(PHR).flat()) clip('p/' + k); }
const PHR = {
  intro: ['intro1', 'intro2', 'intro3', 'intro4', 'intro5'], correct: ['correct1', 'correct2', 'correct3', 'correct4', 'correct5', 'correct6'],
  wrong: ['wrong1', 'wrong2', 'wrong3', 'wrong4'], timeup: ['timeup1', 'timeup2'], level: ['level1', 'level2', 'level3'], over: ['over1', 'over2'],
  best: ['best1'], win: ['win1'], youwin: ['youwin1'], out: ['out1'], welcome: ['welcome1'], start: ['start1', 'start2'], up: ['up1', 'up2', 'up3'], fast: ['blazing1'],
};
const PHR_TEXT = { intro: 'Your word is', correct: 'Correct.', wrong: 'Sorry, that is incorrect.', timeup: "Time's up.", level: 'Level up.', over: 'Game over.', best: 'New personal best!', win: 'We have a winner!', youwin: 'Congratulations, you win!', out: "And that's an elimination.", welcome: 'Welcome to Spelldown.', start: "Let's begin.", up: 'Next up.', fast: 'Wow. That was fast.' };
// lines: [{ word: 'necessary', kind: 'w'|'d'|'s' } | { phrase: 'intro' } | { text } | { gap: seconds }]
export function speak(lines, then, fallbackText = {}) {
  sayQueue.push({ lines, then, fallbackText });
  if (!saying) nextSay();
}
export function phraseLine(group) { const g = PHR[group]; return { phrase: group, key: g[Math.floor(Math.random() * g.length)] }; }
export function getVoiceLevel() {
  if (!voiceAn || !saying) return 0;
  const d = new Uint8Array(voiceAn.fftSize); voiceAn.getByteTimeDomainData(d);
  let sum = 0; for (let i = 0; i < d.length; i++) { const v = (d[i] - 128) / 128; sum += v * v; }
  return Math.sqrt(sum / d.length);
}

let sayId = 0, sayQueue = [], saying = false, voice = null, current = null, gen = 0;
const cbs = new Map();
const native = () => window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.say;
window.__sayDone = id => { const f = cbs.get(id); cbs.delete(id); f && f(); };
function pickVoice() {
  if (!window.speechSynthesis) return;
  const vs = speechSynthesis.getVoices().filter(v => /^en(-|_|$)/i.test(v.lang));
  const pref = ['Premium', 'Enhanced', 'Natural', 'Google US English', 'Microsoft Aria', 'Samantha'];
  voice = pref.map(n => vs.find(v => v.name.includes(n))).find(Boolean) || vs.find(v => /en-US/i.test(v.lang)) || vs[0] || null;
}
if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

// kept for callers that just want a sentence read out
export function say(text, { then } = {}) { speak([{ text }], then); }
export function shush() {
  gen++; sayQueue = []; saying = false; cbs.clear();
  if (current) { try { current.stop(); } catch {} current = null; }
  if (native()) native().postMessage({ stop: true });
  else if (window.speechSynthesis) speechSynthesis.cancel();
  duck(false);
}
async function nextSay() {
  const item = sayQueue.shift();
  if (!item) { saying = false; duck(false, 0.3); return; }
  saying = true; duck(true);
  const my = gen;
  for (const line of item.lines) {
    if (my !== gen) return;
    if (line.gap) { await new Promise(r => setTimeout(r, line.gap * 1000)); continue; }
    const path = line.phrase ? 'p/' + line.key : line.word ? line.kind + '/' + slug(line.word) : null;
    const buf = path ? await Promise.race([clip(path), new Promise(r => setTimeout(() => r(null), 2500))]) : null;
    if (my !== gen) return;
    if (buf) await playBuf(buf);
    else await speakText(line.text || (line.phrase ? PHR_TEXT[line.phrase] : line.kind === 'w' ? line.word : item.fallbackText[line.kind] || line.word), line.kind === 'w' ? 0.8 : 0.95);
  }
  if (my !== gen) return;
  item.then && item.then();
  nextSay();
}
function playBuf(buf) {
  return new Promise(res => {
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(voiceBus);
    current = s;
    s.onended = () => { if (current === s) current = null; res(); };
    s.start();
  });
}
function speakText(text, rate) {
  return new Promise(res => {
    if (!text) return res();
    let done = false;
    const finish = () => { if (!done) { done = true; res(); } };
    setTimeout(finish, 1500 + text.length * 110);   // never let a stuck speech engine block the game
    if (native()) { const id = ++sayId; cbs.set(id, finish); native().postMessage({ id, text, rate }); return; }
    if (!window.speechSynthesis) return setTimeout(finish, 300);
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = 'en-US'; u.rate = rate; u.onend = finish; u.onerror = finish;
    speechSynthesis.speak(u);
  });
}
