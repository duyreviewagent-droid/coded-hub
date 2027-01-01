// All the sound: music is synthesized and pre-rendered at load (ambient drone, tension, chase, escape),
// SFX are a mix of real CC0 recordings (sounds/) and synthesis (metal footsteps, buzz, heartbeat).
const SR = 44100;
let ctx = null, master, musicBus, sfxBus, comp, verbSend, verb;
const buffers = {}, loops = {};
let muted = false;
export const A = { ready: false, vol: { master: 0.9, music: 0.7, sfx: 1 } };

function noiseBuf(c, secs, brown) {
  const b = c.createBuffer(2, Math.floor(secs * c.sampleRate), c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; } }
  return b;
}
// a real corridor: a few hard early echoes off the walls and the far ends, then a short tail that loses its highs first
function hallway(c) { const sr = c.sampleRate, n = Math.floor(sr * 1.5), b = c.createBuffer(2, n, sr); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr, k = Math.min(0.92, 0.25 + t * 0.9); lp = lp * k + (Math.random() * 2 - 1) * (1 - k); d[i] = lp * (t < 0.012 ? 0 : 1.5 * Math.exp(-t * 4.6)); } for (const [t, v] of [[0.0082, .55], [0.0165, .42], [0.0171, .38], [0.0247, .28], [0.033, .2], [0.061, .22], [0.094, .16], [0.137, .12]]) { const i = Math.floor((t + ch * 0.0007) * sr); for (let q = 0; q < 40; q++) d[i + q] += v * Math.exp(-q / 9) * (Math.random() * 1.2 - 0.35); } } return b; }
function impulse(c, secs, decay) {
  const b = c.createBuffer(2, Math.floor(secs * c.sampleRate), c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) { const t = i / d.length; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (t < 0.002 ? t / 0.002 : 1); } }
  return b;
}
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

// ------------------------------- music (offline render) -------------------------------
async function render(secs, fn) {
  const c = new OfflineAudioContext(2, Math.floor(secs * SR), SR);
  const out = c.createGain(); out.connect(c.destination);
  const rv = c.createConvolver(); rv.buffer = impulse(c, 4.5, 2.2); const rg = c.createGain(); rg.gain.value = 0.55; rv.connect(rg); rg.connect(out);
  fn(c, out, rv, secs);
  return await c.startRendering();
}
function tone(c, dest, type, f, t0, dur, vol, a = 0.01, r = 0.3, det = 0) {
  const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det;
  const g = c.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + a); g.gain.setValueAtTime(vol, t0 + Math.max(a, dur - r)); g.gain.linearRampToValueAtTime(0, t0 + dur);
  o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + dur + 0.05); return { o, g };
}
function metalRing(c, dest, t0, base, vol, decay) {
  const n = c.createBufferSource(); n.buffer = noiseBuf(c, 0.05, false);
  const g = c.createGain(); g.gain.value = vol;
  n.connect(g);
  for (const k of [1, 2.76, 5.4, 8.93]) {
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = base * k * (0.98 + Math.random() * 0.04); bp.Q.value = 90;
    const eg = c.createGain(); eg.gain.setValueAtTime(3 / k, t0); eg.gain.exponentialRampToValueAtTime(0.001, t0 + decay / Math.sqrt(k));
    g.connect(bp); bp.connect(eg); eg.connect(dest);
  }
  n.start(t0);
}
function boom(c, dest, t0, vol, f0 = 70) {
  const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f0 * 1.8, t0); o.frequency.exponentialRampToValueAtTime(f0 * 0.5, t0 + 0.6);
  const g = c.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.9);
  o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + 1);
  const n = c.createBufferSource(); n.buffer = noiseBuf(c, 0.3, true); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300;
  const ng = c.createGain(); ng.gain.setValueAtTime(vol * 0.8, t0); ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
  n.connect(lp); lp.connect(ng); ng.connect(dest); n.start(t0);
}

// a music box somewhere far down the corridor, slightly out of tune, over a drone that never settles
function pluck(c, dest, t, f, vol, dec) {
  for (const [k, v, d] of [[1, 1, 1], [2.01, 0.35, 0.6], [3.93, 0.22, 0.35], [6.8, 0.08, 0.15]]) {
    const o = c.createOscillator(); o.frequency.value = f * k; const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dec * d);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dec * d + 0.05);
  }
}
function drone(c, out, rv, L, freqs, cut, vol) {
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = 5;
  const lfo = c.createOscillator(); lfo.frequency.value = 3 / L; const lg = c.createGain(); lg.gain.value = cut * 0.45; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
  const g = c.createGain(); g.gain.value = vol; lp.connect(g); g.connect(out); g.connect(rv);
  for (const [f, d] of freqs) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; o.connect(lp); o.start(); }
}
function ambientMusic(c, out, rv, L) {
  drone(c, out, rv, L, [[36.7, 0], [36.7, 11], [55, -7], [73.4, 5], [77.8, -4]], 150, 0.2);
  const n = c.createBufferSource(); n.buffer = noiseBuf(c, L, true); const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 420; nf.Q.value = 0.7; const ng = c.createGain(); ng.gain.value = 0.05; n.connect(nf); nf.connect(ng); ng.connect(out); n.start();
  // the lullaby: it loses its way every time round
  const far = c.createBiquadFilter(); far.type = 'bandpass'; far.frequency.value = 1500; far.Q.value = 0.7; const fg = c.createGain(); fg.gain.value = 0.35; far.connect(fg); fg.connect(out); far.connect(rv);
  const tune = [[74, 1], [77, 1], [81, 2], [79, 1], [77, 1], [76, 2], [74, 1], [76, 1], [77, 1], [73, 1], [74, 4], [null, 2], [74, 1], [77, 1], [81, 2], [82, 1], [81, 1], [77, 2], [76, 1], [73, 1], [70, 2], [75, 5]];
  let t = 5; for (const [k, d] of tune) { if (k) pluck(c, far, t + Math.random() * 0.05, midi(k) * (1 + (Math.random() - 0.5) * 0.012), 0.10, 2.6); t += d * 0.62 * (1 + t * 0.006); }
  for (const q of [2, 13, 27, 36]) boom(c, rv, q, 0.22, 50);
  for (let q = 29; q < L - 6; q += 5) { const p = c.createStereoPanner(); p.pan.value = Math.random() * 2 - 1; p.connect(rv); metalRing(c, p, q, 90 + Math.random() * 160, 0.07, 5); }
  tone(c, rv, 'sine', midi(86), 26, 10, 0.012, 4, 4); tone(c, rv, 'sine', midi(87), 28, 9, 0.010, 4, 4);
}
// it is right behind you: strings scraping against each other and a slow pulse
function tensionMusic(c, out, rv, L) {
  for (const n of [62, 63, 68, 69, 74, 75, 81]) {
    const { o } = tone(c, rv, 'sawtooth', midi(n), 0, L, 0.013, 1.5, 0.01, (Math.random() - 0.5) * 30);
    const v = c.createOscillator(); v.frequency.value = 4 + Math.random() * 3; const vg = c.createGain(); vg.gain.value = 16; v.connect(vg); vg.connect(o.detune); v.start();
  }
  drone(c, out, rv, L, [[31, 0], [32.7, 6], [46.2, -8]], 210, 0.3);
  for (let t = 0; t < L; t += 1.6) { boom(c, out, t, 0.2, 44); boom(c, out, t + 0.28, 0.12, 40); }
}
// it is coming
function chaseMusic(c, out, rv, L) {
  const sp = 60 / 168 / 2, steps = Math.floor(L / sp);
  for (let i = 0; i < steps; i++) { const t = i * sp; boom(c, out, t, i % 4 === 0 ? 0.7 : 0.35, 52); if (i % 3 === 2) metalRing(c, out, t, 240 + (i % 5) * 60, 0.15, 0.4); }
  for (const n of [79, 80, 85, 86, 91, 92]) { const { o } = tone(c, rv, 'sawtooth', midi(n), 0, L, 0.018, 0.05, 0.05, Math.random() * 30); for (let t = 0; t < L; t += sp) o.detune.setValueAtTime((Math.random() - 0.5) * 160, t); }
  for (const n of [38, 39, 44]) tone(c, out, 'sawtooth', midi(n), 0, L, 0.09, 0.05, 0.05);
}
function escapeMusic(c, out, rv, L) {
  for (const n of [50, 57, 62, 65, 69, 76]) tone(c, rv, 'triangle', midi(n), 0.2, L - 0.2, 0.035, 4, 4, (Math.random() - 0.5) * 8);
  let t = 1; for (const k of [74, 77, 81, 79, 77, 76, 74]) { pluck(c, rv, t, midi(k), 0.06, 3); t += 1.1; }
}

// ------------------------------- runtime -------------------------------
const SOUNDS = { metal_hit: 5, metal_fall: 5, hit_bone: 10, v_pant: 11, bodyfall: 12, door_bang: 9, door_close: 6, door_open: 3, creak: 1, z_yell: 11, z_growl: 24, z_moan: 16, keys: 7, glass: 7, squish: 6, wood_break: 6, rummage: 12, v_cry_f: 6, v_laugh_f: 5, v_gasp_f: 6, hit_heavy: 10, whisper: 5, step: 5 };
async function loadSamples() {
  const jobs = [];
  for (const k in SOUNDS) for (let i = 0; i < SOUNDS[k]; i++) jobs.push(fetch(`sounds/${k}_${i}.mp3`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(buf => { (buffers[k] = buffers[k] || [])[i] = buf; }).catch(() => { }));
  await Promise.all(jobs);
}

export async function initAudio(mute) {
  muted = !!mute;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
  master = ctx.createGain(); master.gain.value = muted ? 0 : A.vol.master;
  comp.connect(master); master.connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.gain.value = A.vol.music; musicBus.connect(comp);
  sfxBus = ctx.createGain(); sfxBus.gain.value = A.vol.sfx; sfxBus.connect(comp);
  verb = ctx.createConvolver(); verb.buffer = hallway(ctx); // carpet, plaster and a long narrow shape
  verbSend = ctx.createGain(); verbSend.gain.value = 0.32; verbSend.connect(verb); verb.connect(sfxBus);
  const [amb, ten, cha, esc] = await Promise.all([render(48, ambientMusic), render(16, tensionMusic), render(60 / 168 / 2 * 48, chaseMusic), render(20, escapeMusic), loadSamples()]);
  for (const [k, b] of [['amb', amb], ['ten', ten], ['chase', cha], ['esc', esc]]) {
    const s = ctx.createBufferSource(); s.buffer = b; s.loop = true;
    const g = ctx.createGain(); g.gain.value = 0; s.connect(g); g.connect(musicBus); s.start();
    loops[k] = g;
  }
  // fluorescent buzz bed
  {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 120;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 240; bp.Q.value = 3;
    const g = ctx.createGain(); g.gain.value = 0; o.connect(bp); bp.connect(g); g.connect(sfxBus); o.start();
    loops.buzz = g;
  }
  // heavy breathing / wind noise bed for sprinting
  {
    const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 3, false); n.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.8;
    const g = ctx.createGain(); g.gain.value = 0; n.connect(bp); bp.connect(g); g.connect(sfxBus); n.start();
    loops.wind = g;
  }
  // ventilation: a low rumble of air through the ducts, with a 50 Hz motor hum under it
  {
    const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 4, true); n.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
    const o = ctx.createOscillator(); o.frequency.value = 50; const og = ctx.createGain(); og.gain.value = 0.25;
    const g = ctx.createGain(); g.gain.value = 0; n.connect(lp); lp.connect(g); o.connect(og); og.connect(g); g.connect(sfxBus); n.start(); o.start();
    loops.vent = g;
  }
  A.ready = true;
}
export function resume() { if (ctx && ctx.state !== 'running') ctx.resume(); }
export function setVolumes() { if (!ctx) return; master.gain.value = muted ? 0 : A.vol.master; musicBus.gain.value = A.vol.music; sfxBus.gain.value = A.vol.sfx; }
export function setLoop(k, v, ramp = 1) { if (!loops[k]) return; const g = loops[k].gain; g.cancelScheduledValues(ctx.currentTime); g.setTargetAtTime(v, ctx.currentTime, ramp / 3); }

export function listener(cam) {
  if (!ctx) return;
  const L = ctx.listener, p = cam.position, t = ctx.currentTime;
  const f = { x: 0, y: 0, z: -1 }; const e = cam.matrixWorld.elements;
  f.x = -e[8]; f.y = -e[9]; f.z = -e[10];
  if (L.positionX) { L.positionX.setValueAtTime(p.x, t); L.positionY.setValueAtTime(p.y, t); L.positionZ.setValueAtTime(p.z, t); L.forwardX.setValueAtTime(f.x, t); L.forwardY.setValueAtTime(f.y, t); L.forwardZ.setValueAtTime(f.z, t); L.upX.setValueAtTime(0, t); L.upY.setValueAtTime(1, t); L.upZ.setValueAtTime(0, t); }
  else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
}
function out3d(pos, { muffle = 0 } = {}) {
  if (!pos) return sfxBus;
  const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.5; p.rolloffFactor = 1.1; p.maxDistance = 60;
  p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
  if (muffle) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400 - muffle * 1900; lp.connect(p); p.connect(sfxBus); p.connect(verbSend); return lp; }
  p.connect(sfxBus); p.connect(verbSend);
  return p;
}
export function sample(k, { vol = 1, rate = 1, pos = null, muffle = 0, dist = 0 } = {}) {
  if (!ctx || !buffers[k]) return;
  const list = buffers[k].filter(Boolean); if (!list.length) return;
  const s = ctx.createBufferSource(); s.buffer = list[Math.floor(Math.random() * list.length)]; s.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
  const g = ctx.createGain(); g.gain.value = vol;
  let node = g;
  if (dist) { const ws = ctx.createWaveShaper(); const cu = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; cu[i] = Math.tanh(x * (1 + dist * 8)); } ws.curve = cu; g.connect(ws); node = ws; }
  s.connect(g); node.connect(out3d(pos, { muffle })); s.start();
  return s;
}

// a foot on old floorboards: soft heel thump, a dry knock, and now and then the board complains
export function step({ vol = 1, pos = null, heavy = 0 } = {}) {
  if (!ctx) return; const t = ctx.currentTime, dest = out3d(pos), g = ctx.createGain(); g.gain.value = vol; g.connect(dest);
  const o = ctx.createOscillator(); o.frequency.setValueAtTime(120 - heavy * 45, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
  const og = ctx.createGain(); og.gain.setValueAtTime(0.55 + heavy * 0.5, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.14 + heavy * 0.08); o.connect(og); og.connect(g); o.start(t); o.stop(t + 0.25);
  const n = ctx.createBufferSource(); n.buffer = stepNoise || (stepNoise = noiseBuf(ctx, 0.08, false)); const ng = ctx.createGain(); ng.gain.setValueAtTime(0.35, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.06); n.connect(ng);
  for (const f of [210, 430, 780]) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * (0.9 + Math.random() * 0.2) * (1 - heavy * 0.25); bp.Q.value = 7; ng.connect(bp); bp.connect(g); }
  n.start(t); sample('step', { vol: 0.5 * vol, rate: 0.8 - heavy * 0.2, pos }); if (!pos) sample('rummage', { vol: 0.035 * vol, rate: 1.5 }); // your coat
  if (Math.random() < 0.16 + heavy * 0.2) sample('creak', { vol: 0.16 * vol, rate: 1.1 + Math.random() * 0.8, pos });
}
let stepNoise = null;

export function heartbeat(vol) {
  if (!ctx) return; const t = ctx.currentTime;
  for (const [d, v] of [[0, 1], [0.16, 0.7]]) {
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(62, t + d); o.frequency.exponentialRampToValueAtTime(38, t + d + 0.12);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(vol * v, t + d + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.18);
    o.connect(g); g.connect(sfxBus); o.start(t + d); o.stop(t + d + 0.2);
  }
}
// a horror "sting": deep hit + screeching cluster
export function sting(vol = 1) {
  if (!ctx) return; const t = ctx.currentTime;
  boom(ctx, sfxBus, t, 0.9 * vol, 40);
  for (const n of [88, 89, 94]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(midi(n), t); o.frequency.linearRampToValueAtTime(midi(n - 3), t + 2.5);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 * vol, t + 0.04); g.gain.exponentialRampToValueAtTime(0.001, t + 2.6);
    o.connect(g); g.connect(sfxBus); g.connect(verbSend); o.start(t); o.stop(t + 2.7);
  }
}
export function screech(vol = 1) { // jump scare
  if (!ctx) return; const t = ctx.currentTime;
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 1.2, false);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(1800, t); bp.frequency.exponentialRampToValueAtTime(600, t + 1.1); bp.Q.value = 2;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.9 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
  n.connect(bp); bp.connect(g); g.connect(sfxBus); n.start(t);
  for (const f of [700, 740, 1110, 1480]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 1.1);
    const m = ctx.createOscillator(); m.frequency.value = 37; const mg = ctx.createGain(); mg.gain.value = f * 0.2; m.connect(mg); mg.connect(o.frequency); m.start(t); m.stop(t + 1.2);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.09 * vol, t); og.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
    o.connect(og); og.connect(sfxBus); o.start(t); o.stop(t + 1.2);
  }
  boom(ctx, sfxBus, t, 1.2 * vol, 35);
  sample('z_yell', { vol: 1.5 * vol, rate: 0.7, dist: 0.6 }); sample('z_growl', { vol: 1.3 * vol, rate: 0.6, dist: 0.7 }); sample('hit_bone', { vol: 1.2 * vol, rate: 0.6 });
}
export function zap(pos) { // a bulb popping
  if (!ctx) return; const t = ctx.currentTime, d = out3d(pos);
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 0.25, false); const g = ctx.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1500; n.connect(hp); hp.connect(g); g.connect(d); n.start(t);
}
export function uiBeep(f = 660, d = 0.08, v = 0.12, type = 'square') { if (!ctx) return; const t = ctx.currentTime; const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; const g = ctx.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + d + 0.02); }
export function flareHiss(pos, secs) {
  if (!ctx) return null; const t = ctx.currentTime;
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 2, false); n.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 0.7;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.25, t); g.gain.setValueAtTime(0.25, t + secs - 1); g.gain.linearRampToValueAtTime(0, t + secs);
  n.connect(bp); bp.connect(g); g.connect(out3d(pos)); n.start(t); n.stop(t + secs + 0.1);
}

// a wet, rattling croak: rapid throat clicks (the sound it makes while it watches or runs)
export function croak(pos, vol = 1, secs = 1.1) {
  if (!ctx) return; const t = ctx.currentTime, d = out3d(pos);
  const g = ctx.createGain(); g.gain.value = vol; g.connect(d);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 4; bp.connect(g);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500; lp.connect(g);
  const nb = noiseBuf(ctx, 0.02, false);
  let k = t, rate = 18 + Math.random() * 10;
  while (k < t + secs) {
    const n = ctx.createBufferSource(); n.buffer = nb; n.playbackRate.value = 0.6 + Math.random() * 0.5;
    const e = ctx.createGain(); const env = Math.sin(Math.PI * (k - t) / secs);
    e.gain.setValueAtTime(0.9 * env, k); e.gain.exponentialRampToValueAtTime(0.001, k + 0.018);
    n.connect(e); e.connect(bp); e.connect(lp); n.start(k);
    k += 1 / (rate + Math.sin((k - t) * 9) * 6);
  }
}
// slow, heavy breathing right next to you
export function breath(pos, vol = 1) {
  if (!ctx) return; const t = ctx.currentTime, d = out3d(pos);
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 3.2, false);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(500, t); bp.Q.value = 1.6;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
  // in ... out, with a rattle on the out
  g.gain.linearRampToValueAtTime(0.35 * vol, t + 0.9); g.gain.linearRampToValueAtTime(0.02, t + 1.3);
  bp.frequency.linearRampToValueAtTime(900, t + 0.9); bp.frequency.setValueAtTime(380, t + 1.4);
  g.gain.linearRampToValueAtTime(0.5 * vol, t + 1.7); g.gain.exponentialRampToValueAtTime(0.001, t + 3.1);
  n.connect(bp); bp.connect(g); g.connect(d); n.start(t);
  setTimeout(() => croak(pos, 0.5 * vol, 1.2), 1400);
}
// a deep warped stinger for when it is suddenly there
export function glitchHit(vol = 1) {
  if (!ctx) return; const t = ctx.currentTime;
  boom(ctx, sfxBus, t, 1.1 * vol, 32);
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 0.5, false);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.8;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.5 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  const am = ctx.createOscillator(); am.type = 'square'; am.frequency.value = 31; const ag = ctx.createGain(); ag.gain.value = 0.5 * vol; am.connect(ag); ag.connect(g.gain); am.start(t); am.stop(t + 0.5);
  n.connect(bp); bp.connect(g); g.connect(sfxBus); n.start(t);
  sample('hit_bone', { vol: 1.1 * vol, rate: 0.55 });
}
// a single drop of water landing in a puddle: tiny pitched plink with a long steel echo
export function drip(pos, vol = 1) {
  if (!ctx) return; const t = ctx.currentTime, d = out3d(pos);
  const o = ctx.createOscillator(); o.type = 'sine'; const f = 900 + Math.random() * 900;
  o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.2, t + 0.05);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  o.connect(g); g.connect(d); g.connect(verbSend); o.start(t); o.stop(t + 0.12);
}

// a foot coming down in standing water
export function splash(vol = 1) {
  if (!ctx) return; const t = ctx.currentTime;
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 0.35, false);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(2200, t); bp.frequency.exponentialRampToValueAtTime(700, t + 0.25); bp.Q.value = 1.2;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.32 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  n.connect(bp); bp.connect(g); g.connect(sfxBus); g.connect(verbSend); n.start(t);
  for (let i = 0; i < 3; i++) { const o = ctx.createOscillator(); const f = 700 + Math.random() * 900, d = 0.04 + Math.random() * 0.12; o.frequency.setValueAtTime(f, t + d); o.frequency.exponentialRampToValueAtTime(f * 1.8, t + d + 0.04); const og = ctx.createGain(); og.gain.setValueAtTime(0, t + d); og.gain.linearRampToValueAtTime(0.05 * vol, t + d + 0.004); og.gain.exponentialRampToValueAtTime(0.001, t + d + 0.07); o.connect(og); og.connect(sfxBus); o.start(t + d); o.stop(t + d + 0.1); }
}

// how loud is it around the player? Nothing is kept or played back: only one number is read each frame.
export async function micLevel() {
  if (!ctx || !navigator.mediaDevices?.getUserMedia) return null;
  try { const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } }), src = ctx.createMediaStreamSource(st), hp = ctx.createBiquadFilter(), an = ctx.createAnalyser(); hp.type = 'highpass'; hp.frequency.value = 140; an.fftSize = 1024; src.connect(hp); hp.connect(an); const b = new Float32Array(an.fftSize); // echo cancelling keeps the game's own screams out
    return { db() { an.getFloatTimeDomainData(b); let q = 0; for (const v of b) q += v * v; return 10 * Math.log10(q / b.length + 1e-9); }, stop() { st.getTracks().forEach(t => t.stop()); src.disconnect(); } };
  } catch { return null; }
}
