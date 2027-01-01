// Hoppy's sound engine. Everything you hear is a real recording:
//  • instruments — xylophone, glockenspiel, marimba, piano, hand chimes, drums and percussion from the
//    Versilian Community Sample Library (CC0), pitched from the nearest recorded note (sounds/inst/)
//  • animals, vehicles and effects — real field recordings from Wikimedia Commons (sounds/real/)
//  • voices — real people (voice/, see voice.js)
// The background songs are played live on those sampled instruments by a little sequencer.

export const A = { ctx: null, master: null, music: null, sfx: null, voice: null, vol: { music: 0.4, sfx: 0.8 }, ready: false };
const inst = {};     // name -> [{midi, buf}] or [buf, ...] for unpitched hits
const real = {};     // id -> AudioBuffer
let instIndex = null;

export function init() {
  if (A.ctx) { if (A.ctx.state !== 'running') A.ctx.resume(); return; }
  const ctx = A.ctx = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 3.5; comp.attack.value = 0.005; comp.release.value = 0.25;
  A.master = ctx.createGain(); A.master.gain.value = 0.9; A.master.connect(comp); comp.connect(ctx.destination);
  A.music = ctx.createGain(); A.music.connect(A.master);
  A.sfx = ctx.createGain(); A.sfx.connect(A.master);
  A.voice = ctx.createGain(); A.voice.connect(A.master);
  // a small warm room for the instruments
  A.room = ctx.createConvolver(); A.room.buffer = roomIR(ctx, 1.4); const rg = ctx.createGain(); rg.gain.value = 0.22; A.room.connect(rg); rg.connect(A.master);
  setVolumes(A.vol.music, A.vol.sfx);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx.state !== 'running') ctx.resume(); });
  loadAll();
}
function roomIR(ctx, secs) {
  const n = ctx.sampleRate * secs, b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
  return b;
}
async function buf(url) { const r = await fetch(url); if (!r.ok) throw new Error(url); return await A.ctx.decodeAudioData(await r.arrayBuffer()); }
async function loadAll() {
  try {
    instIndex = await (await fetch('sounds/inst/index.json')).json();
    const jobs = [];
    for (const [name, list] of Object.entries(instIndex)) {
      inst[name] = [];
      for (const e of list) jobs.push(Array.isArray(e)
        ? buf('sounds/inst/' + e[1]).then(b => inst[name].push({ midi: e[0], buf: b }))
        : buf('sounds/inst/' + e).then(b => inst[name].push(b)));
    }
    const realList = await (await fetch('sounds/real/index.json')).json();
    for (const id of realList) jobs.push(buf(`sounds/real/${id}.m4a`).then(b => real[id] = b));
    await Promise.allSettled(jobs);
    for (const k in inst) if (inst[k][0]?.midi !== undefined) inst[k].sort((a, b) => a.midi - b.midi);
  } catch (e) { console.warn('sound load', e); }
  A.ready = true;
}

export function setVolumes(music, sfx) {
  A.vol.music = music; A.vol.sfx = sfx;
  if (!A.ctx) return;
  A.music.gain.setTargetAtTime(music * 0.6 * duckLevel, A.ctx.currentTime, 0.05);
  A.sfx.gain.setTargetAtTime(sfx, A.ctx.currentTime, 0.05);
  A.voice.gain.setTargetAtTime(1.5 * Math.max(0.4, sfx), A.ctx.currentTime, 0.05);
}
let duckLevel = 1;
export function duck(on) {
  duckLevel = on ? 0.3 : 1;
  if (A.ctx) A.music.gain.setTargetAtTime(A.vol.music * 0.6 * duckLevel, A.ctx.currentTime, on ? 0.05 : 0.5);
}
const now = () => A.ctx.currentTime;

function play(b, { t = now(), vol = 1, rate = 1, dest = A.sfx, room = 0, maxDur = 0 } = {}) {
  if (!A.ctx || !b) return null;
  const s = A.ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
  const g = A.ctx.createGain(); g.gain.value = vol; s.connect(g); g.connect(dest);
  if (room) { const r = A.ctx.createGain(); r.gain.value = room; g.connect(r); r.connect(A.room); }
  s.start(t);
  if (maxDur) { g.gain.setValueAtTime(vol, t + maxDur - 0.08); g.gain.linearRampToValueAtTime(0.0001, t + maxDur); s.stop(t + maxDur + 0.02); }
  return s;
}
/** A pitched note on a real sampled instrument ('xylo' | 'glock' | 'marimba' | 'piano' | 'chime'). */
export function note(name, midi, t, vol = 0.6, dest, room = 0.5, maxDur = 0) {
  const list = inst[name]; if (!list || !list.length || !A.ctx) return;
  let best = list[0]; for (const e of list) if (Math.abs(e.midi - midi) < Math.abs(best.midi - midi)) best = e;
  play(best.buf, { t: t ?? now(), vol, rate: Math.pow(2, (midi - best.midi) / 12), dest, room, maxDur });
}
/** An unpitched real hit ('kick', 'snare', 'clap', 'tamb', 'triangle', 'shaker', 'cowbell', 'wood', 'cymbal', 'bongo', …). */
export function hit(name, vol = 0.7, rate = 1, t, dest, room = 0.2) {
  const list = inst[name]; if (!list || !list.length) return;
  play(list[Math.floor(Math.random() * list.length)], { t: t ?? now(), vol, rate: rate * (0.97 + Math.random() * 0.06), dest, room });
}
/** A real recorded sound (animals, vehicles, effects). Returns its length in seconds, or 0. */
export function sound(id, vol = 0.9, rate = 1, maxDur = 0) { const b = real[id]; if (!b) return 0; play(b, { vol, rate, maxDur }); return maxDur || b.duration / rate; }
export const hasSound = id => !!real[id];

// Kept for the older call sites: marimba(...) and bell(...) now play the real marimba and glockenspiel.
export const marimba = (midi, t, vol = 0.3, dest) => note('marimba', midi, t, vol * 2, dest);
export const bell = (midi, t, vol = 0.15, dest) => note('glock', midi, t, vol * 3, dest);

// ---- sound effects (real recordings + real instruments) -----------------------------------------
const PENT = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93];
let lastScribble = 0;
export const S = {
  click() { hit('wood', 0.35, 1.6); },
  pop(pitch = 1) { if (!sound('balloonpop', 0.7, pitch * (0.92 + Math.random() * 0.16))) hit('slapstick', 0.5, 1.4); },
  oops() { hit('wood', 0.4, 0.8); setTimeout(() => hit('wood', 0.3, 0.65), 140); },
  boing() { hit('flexatone', 0.35, 1.2); },
  chime(i = 0) { note('chime', PENT[((i % 10) + 10) % 10] - 12, undefined, 0.55); },
  sparkle() { hit('belltree', 0.4); },
  star() { const t = now(); note('glock', 88, t, 0.45); note('glock', 95, t + 0.09, 0.45); },
  yay() { const t = now(); [72, 76, 79, 84].forEach((m, i) => note('marimba', m, t + i * 0.08, 0.6)); note('glock', 96, t + 0.34, 0.35); sound('cheer', 0.35, 1, 2.2); },
  tada() {
    const t = now(); hit('cymbal', 0.4, 1, t + 0.5); hit('kick', 0.6, 1, t + 0.5);
    [60, 64, 67, 72, 76, 79].forEach((m, i) => note('xylo', m + 12, t + i * 0.07, 0.55));
    [84, 88, 91, 96].forEach((m, i) => note('glock', m, t + 0.5 + i * 0.07, 0.3));
    sound('partyhorn', 0.5); setTimeout(() => sound('applause', 0.45, 1, 3) || sound('cheer', 0.45), 400);
  },
  whoosh() { if (!sound('whoosh', 0.55)) hit('guiro', 0.4); },
  flip() { if (!sound('pageturn', 0.6, 1.1, 0.5)) hit('wood', 0.3, 2); },
  slide() { hit('ratchet', 0.25, 1.5); },
  thunk() { hit('tom', 0.6, 1.1); hit('wood', 0.5, 0.8); setTimeout(() => S.sparkle(), 60); },
  stamp() { hit('bongo', 0.55, 0.9 + Math.random() * 0.4); },
  scribble() {
    const b = real.pencil, t = performance.now(); if (!b || t - lastScribble < 90) return; lastScribble = t;
    const s = A.ctx.createBufferSource(); s.buffer = b; const g = A.ctx.createGain(); g.gain.value = 0.5; s.connect(g); g.connect(A.sfx);
    const off = Math.random() * Math.max(0.01, b.duration - 0.2); g.gain.setValueAtTime(0.5, now() + 0.12); g.gain.linearRampToValueAtTime(0, now() + 0.16); s.start(now(), off, 0.17);
  },
  gift() { if (!sound('paper', 0.6)) hit('shaker', 0.4); hit('sleigh', 0.3); },
  lullaby() { const t = now(); [79, 76, 74, 72, 67, 64, 60].forEach((m, i) => note('glock', m + 12, t + i * 0.36, 0.3)); hit('windchimes', 0.25, 1, t + 2.6); },
  giggle() { sound('giggle', 0.5); },
};

// ---- drums for the music room -------------------------------------------------------------------
export const DRUM = {
  kick: () => hit('kick', 0.9), snare: () => hit('snare', 0.7), clap: () => hit('clap', 0.7), tamb: () => hit('tamb', 0.6),
  triangle: () => hit('triangle', 0.5), shaker: () => hit('shaker', 0.7), cowbell: () => hit('cowbell', 0.5), wood: () => hit('wood', 0.6),
  cymbal: () => hit('cymbal', 0.5), bongo: () => hit('bongo', 0.7), bongolow: () => hit('bongolow', 0.7), sleigh: () => hit('sleigh', 0.5),
  gong: () => hit('gong', 0.45), timpani: () => hit('timpani', 0.6), whistle: () => hit('trainwhistle', 0.4), siren: () => hit('sirenwhistle', 0.35),
};

// ---- background songs, played live on the sampled instruments ------------------------------------
// Each song: tempo, key, chord loop, which instruments, and a seed for its tune (A A' B A, 16 bars).
const SONGS = {
  sunny: { bpm: 104, root: 60, prog: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], lead: 'marimba', comp: 'piano', bass: 'marimba', perc: 'shaker', seed: 7 },
  bouncy: { bpm: 116, root: 62, prog: [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]], lead: 'xylo', comp: 'marimba', bass: 'piano', perc: 'tamb', seed: 19 },
  stroll: { bpm: 96, root: 65, prog: [[0, 4, 7], [-3, 0, 4], [2, 5, 9], [7, 11, 14]], lead: 'glock', comp: 'piano', bass: 'piano', perc: 'shaker', seed: 31 },
  march: { bpm: 108, root: 58, prog: [[0, 4, 7], [7, 11, 14], [5, 9, 12], [7, 11, 14]], lead: 'xylo', comp: 'piano', bass: 'marimba', perc: 'snare', seed: 43 },
  calm: { bpm: 68, root: 53, prog: [[0, 4, 7], [5, 9, 12], [9, 12, 16], [7, 11, 14]], lead: 'glock', comp: 'piano', bass: 'piano', perc: null, seed: 3, calm: true },
  dream: { bpm: 60, root: 57, prog: [[0, 3, 7], [5, 8, 12], [3, 7, 10], [7, 10, 14]], lead: 'chime', comp: 'piano', bass: 'piano', perc: null, seed: 11, calm: true },
};
const PLAY_SONGS = ['sunny', 'bouncy', 'stroll', 'march'];
let song = null, seed = 1, timer = 0, nextT = 0, step = 0, melody = [], wanted = null;
function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
function buildMelody(S) {
  seed = S.seed;
  const pent = [0, 2, 4, 7, 9, 12, 14, 16];
  const bar = chord => {
    const rhythm = S.calm ? [[0, 8], [0, 6, 8], [0, 4, 8, 12], [0, 12]][Math.floor(rnd() * 4)] : [[0, 4, 8, 12], [0, 2, 4, 8, 12], [0, 4, 6, 8, 12], [0, 6, 8, 12, 14], [0, 8, 12]][Math.floor(rnd() * 5)];
    return rhythm.map(s => [s, ((s % 8 === 0) ? chord[Math.floor(rnd() * 3)] % 12 : pent[Math.floor(rnd() * pent.length)]) + (rnd() < 0.3 ? 12 : 0)]);
  };
  const A1 = S.prog.map(bar), A2 = A1.map((b, i) => i === 3 ? [[0, S.prog[0][0]], [8, S.prog[0][0]]] : b), B = S.prog.map(bar);
  melody = [...A1, ...A2, ...B, ...A1.slice(0, 3), [[0, 12], [8, 12]]];
}
/** 'play' picks one of the bouncy songs (a different one each time), 'calm' a lullaby, or a song name. null = silence. */
export function setMusic(m) {
  wanted = m;
  if (!A.ctx) return;
  clearInterval(timer); timer = 0; song = null;
  if (!m) return;
  const name = m === 'play' ? PLAY_SONGS[Math.floor(Math.random() * PLAY_SONGS.length)] : m === 'calm' ? (Math.random() < 0.5 ? 'calm' : 'dream') : m;
  song = SONGS[name] || SONGS.sunny; buildMelody(song);
  nextT = now() + 0.2; step = 0;
  timer = setInterval(tick, 30);
}
export function startMusicIfWanted() { if (wanted && !timer && A.ctx) setMusic(wanted); }
function tick() {
  if (!A.ctx || !song || !A.ready) return;
  const S = song, sp = 60 / S.bpm / 4, M = A.music;
  while (nextT < now() + 0.15) {
    const barN = Math.floor(step / 16) % 16, s = step % 16, chord = S.prog[barN % 4], t = nextT;
    if (!S.calm) {
      if (s === 0 || s === 8) note(S.bass, S.root - 24 + chord[0] + (s === 8 ? 7 : 0), t, 0.55, M, 0.2, sp * 7);
      if (s === 4 || s === 12) for (const c of chord) note(S.comp, S.root + c, t, 0.13, M, 0.4, sp * 4);
      if (S.perc === 'snare') { if (s === 4 || s === 12) hit('snare', 0.12, 1, t, M); }
      else if (S.perc && s % 2 === 0) hit(S.perc, s % 4 === 2 ? 0.22 : 0.1, 1, t, M);
      if (s === 0 && barN % 4 === 0) hit('kick', 0.25, 1, t, M);
      for (const [ms, n] of melody[barN]) if (ms === s) note(S.lead, S.root + 12 + n, t, S.lead === 'xylo' ? 0.28 : 0.4, M, 0.5);
    } else {
      if (s === 0) { note(S.bass, S.root - 12 + chord[0], t, 0.3, M, 0.6); for (const c of chord) note(S.comp, S.root + c, t + 0.02, 0.09, M, 0.8); }
      for (const [ms, n] of melody[barN]) if (ms === s) note(S.lead, S.root + 24 + n, t, 0.28, M, 0.8);
    }
    nextT += sp; step++;
  }
}

// ---- recorded voice clips ------------------------------------------------------------------------
const clips = new Map();
let current = null;
/** Plays a voice clip. Resolves with its length in seconds (0 if it couldn't play). */
export async function playClip(url, { interrupt = true } = {}) {
  if (!A.ctx) return 0;
  try {
    let b = clips.get(url);
    if (!b) { b = await buf(url); clips.set(url, b); }
    if (current && interrupt) try { current.stop(); } catch { }
    const s = A.ctx.createBufferSource(); s.buffer = b; s.connect(A.voice); s.start();
    current = s; duck(true);
    s.onended = () => { if (current === s) { current = null; duck(false); } };
    return b.duration;
  } catch { return 0; }
}
export function forgetClips() { clips.clear(); }
