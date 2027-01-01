// One Life — sound. Real recordings only for effects and voices (see sounds/CREDITS*.txt), placed in 3D around the
// camera; the house muffles the outdoors when you're inside. Music is a real grand piano (Salamander samples) played
// live by a small composer whose mood follows your stage of life: a music-box lullaby for the baby, a playful tune
// for the little kid, restless minor arpeggios for the teen, warm open chords for adulthood, and sparse, slow,
// remembering phrases in old age (the lullaby comes back).
import * as THREE from 'three';

const A = { ctx: null, buf: new Map(), loading: new Map(), master: null, sfx: null, music: null, amb: null, voice: null, out: null, muffle: null, rev: null, ready: false, vol: { master: 1, music: 0.45, sfx: 1, amb: 0.8 } };
export const AUDIO = A;
const SAMPLE_SETS = {
  step: ['step0.wav', 'step1.wav', 'step2.wav', 'step3.wav', 'step4.wav'],
  babyCry: ['baby_cry_0', 'baby_cry_1', 'baby_cry_2', 'baby_cry_3'],
  babyLaugh: ['baby_laugh_0', 'baby_laugh_1', 'baby_laugh_2', 'baby_laugh_3'],
  babyCoo: ['baby_coo_0', 'baby_coo_1', 'baby_coo_2', 'baby_coo_3', 'baby_coo_4', 'baby_coo_5'],
  toddler: ['toddler_talk_0', 'toddler_talk_1', 'toddler_talk_2'],
  laughF: ['v_laugh_f_0', 'v_laugh_f_1'], laughM: ['v_laugh_m_0', 'v_laugh_m_1'],
  helloF: ['v_hello_f_0', 'v_hello_f_1'], helloM: ['v_hello_m_0', 'v_hey_m_0'],
  hurtM: ['v_hurt_m_0', 'v_hurt_m_1'], hurtF: ['v_hurt_f_0', 'v_hurt_f_1'],
  yawn: ['v_yawn_0', 'v_yawn_1'], sigh: ['v_sigh_0', 'v_sigh_f_0'], cough: ['v_cough_m_0', 'v_cough_m_1'],
  pant: ['v_pant_0', 'v_pant_1'], crunch: ['crunch_0', 'crunch_1', 'crunch_2', 'crunch_3'], fall: ['bodyfall_0', 'bodyfall_1', 'bodyfall_2'],
  doorOpen: ['door_open_0', 'door_open_1'], doorClose: ['door_close_0', 'door_close_1'],
  dog: ['dog_bark_0', 'dog_bark_1', 'dog_bark_2', 'dog_bark_3'], swing: ['swing_0', 'swing_1'], carPass: ['car_pass_0', 'car_pass_1'],
  page: ['page_0', 'page_1'], bounce: ['mp_bounce_0', 'mp_bounce_1', 'mp_bounce_2', 'mp_bounce_3'],
  tramp: ['mp_tramp_0', 'mp_tramp_1', 'mp_tramp_2', 'mp_tramp_3'], splash: ['j_splash_0', 'j_splash_1', 'w_splash_0', 'w_splash_1', 'w_splash_2', 'w_splash_3', 'w_splash_4', 'w_splash_5'], squish: ['squish_0', 'squish_1', 'squish_2', 'squish_3', 'squish_4', 'squish_5'], slurp: ['slurp_0', 'slurp_1', 'slurp_2', 'slurp_3'], plop: ['j_plop_0', 'j_plop_1'],
  metal: ['metal_hit_0', 'metal_hit_1', 'metal_hit_2', 'metal_hit_3', 'metal_hit_4'], gaspF: ['v_gasp_f_0'], crowd: ['v_crowd_0', 'v_crowd_1'],
  murmur: ['v_murmur_0', 'v_murmur_1'], honk: ['sd_horn_0', 'sd_horn_1'], cheer: ['sd_hurray', 'm_applause'], ohh: ['sd_ohh'],
};
const pick = a => a[(Math.random() * a.length) | 0];
const url = n => 'sounds/' + (n.includes('.') ? n : n + '.mp3');

export function initAudio() {
  if (A.ctx) { if (A.ctx.state !== 'running') A.ctx.resume(); return A; }
  const ctx = A.ctx = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.2;
  comp.connect(ctx.destination);
  A.master = ctx.createGain(); A.master.gain.value = A.vol.master; A.master.connect(comp);
  // reverb (a room for inside, a little air for outside)
  A.rev = ctx.createConvolver(); A.rev.buffer = impulse(ctx, 1.6, 2.6);
  const revG = ctx.createGain(); revG.gain.value = 0.28; A.rev.connect(revG); revG.connect(A.master);
  A.revSend = ctx.createGain(); A.revSend.gain.value = 0.25; A.revSend.connect(A.rev);
  A.sfx = ctx.createGain(); A.sfx.gain.value = A.vol.sfx; A.sfx.connect(A.master); A.sfx.connect(A.revSend);
  A.voice = ctx.createGain(); A.voice.gain.value = 1; A.voice.connect(A.sfx);
  // ambience goes through a low-pass that closes when you're indoors
  A.muffle = ctx.createBiquadFilter(); A.muffle.type = 'lowpass'; A.muffle.frequency.value = 18000;
  A.amb = ctx.createGain(); A.amb.gain.value = A.vol.amb; A.amb.connect(A.muffle); A.muffle.connect(A.master);
  // music has its own, longer hall
  A.music = ctx.createGain(); A.music.gain.value = A.vol.music;
  const mrev = ctx.createConvolver(); mrev.buffer = impulse(ctx, 3.2, 2.2);
  const mwet = ctx.createGain(); mwet.gain.value = 0.42; A.music.connect(mrev); mrev.connect(mwet); mwet.connect(A.master);
  const mdry = ctx.createGain(); mdry.gain.value = 0.8; A.music.connect(mdry); mdry.connect(A.master);
  A.ready = true;
  // preload the common ones
  for (const k of ['squish', 'slurp', 'sigh', 'cough', 'yawn', 'step', 'babyCoo', 'babyCry', 'babyLaugh', 'laughF', 'laughM', 'helloF', 'helloM', 'hurtM', 'hurtF', 'tramp', 'splash', 'plop', 'metal', 'gaspF', 'crowd', 'murmur', 'honk', 'cheer', 'ohh', 'bounce', 'fall', 'pant', 'carPass', 'doorOpen', 'doorClose', 'dog']) for (const n of SAMPLE_SETS[k]) load(n);
  for (const n of ['amb_birds_day', 'amb_crickets', 'amb_traffic', 'kids_play', 'amb_wind', 'church_bells', 'amb_fountain', 'loop_water', 'doorbell_0', 'cash_register', 'coins', 'd_pour', 'snore', 'microwave', 'flush_0', 'sd_shower', 'office_typing', 'ui/ping', 'crunch_0', 'crunch_1']) load(n);
  MUSIC.loadPiano();
  return A;
}
function impulse(ctx, secs, decay) {
  const n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
  return b;
}
export function load(name) {
  if (A.buf.has(name)) return Promise.resolve(A.buf.get(name));
  if (A.loading.has(name)) return A.loading.get(name);
  const p = fetch(url(name)).then(r => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); }).then(ab => A.ctx.decodeAudioData(ab)).then(b => { A.buf.set(name, b); return b; }).catch(e => { console.warn('sound', name, e.message); return null; });
  A.loading.set(name, p); return p;
}
export function setVolumes(v) {
  Object.assign(A.vol, v);
  if (!A.ready) return;
  const t = A.ctx.currentTime;
  A.master.gain.setTargetAtTime(A.vol.master, t, 0.05); A.music.gain.setTargetAtTime(A.vol.music, t, 0.05);
  A.sfx.gain.setTargetAtTime(A.vol.sfx, t, 0.05); A.amb.gain.setTargetAtTime(A.vol.amb * ambDuck, t, 0.05);
}
let ambDuck = 1;

// ---- listener follows the camera
export function setListener(cam) {
  if (!A.ready) return;
  A.lis = cam.position;
  const L = A.ctx.listener, p = cam.position, f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
  if (L.positionX) { const t = A.ctx.currentTime; L.positionX.setTargetAtTime(p.x, t, 0.02); L.positionY.setTargetAtTime(p.y, t, 0.02); L.positionZ.setTargetAtTime(p.z, t, 0.02); L.forwardX.setTargetAtTime(f.x, t, 0.02); L.forwardY.setTargetAtTime(f.y, t, 0.02); L.forwardZ.setTargetAtTime(f.z, t, 0.02); L.upX.setTargetAtTime(u.x, t, 0.02); L.upY.setTargetAtTime(u.y, t, 0.02); L.upZ.setTargetAtTime(u.z, t, 0.02); }
  else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
}

// ---- one-shot: play(name or set, { vol, rate, at: Vector3, bus, lp, delay })
export function play(name, o = {}) {
  if (!A.ready) return null;
  const n = SAMPLE_SETS[name] ? pick(SAMPLE_SETS[name]) : name;
  const b = A.buf.get(n);
  if (!b) { load(n); return null; }
  const ctx = A.ctx, src = ctx.createBufferSource(); src.buffer = b;
  src.playbackRate.value = (o.rate || 1) * (o.jitter === false ? 1 : 1 + (Math.random() - 0.5) * 0.06);
  const g = ctx.createGain(); g.gain.value = o.vol ?? 1;
  let node = src;
  let lp = o.lp;
  if (o.at && A.lis) { const d = A.lis.distanceTo(o.at); if (d > 8) lp = Math.min(lp || 22000, Math.max(900, 22000 * Math.exp(-(d - 8) / 40))); }
  if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node.connect(f); node = f; }
  if (o.hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = o.hp; node.connect(f); node = f; }
  node.connect(g);
  let out = g;
  if (o.at) {
    const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = o.ref || 3; p.rolloffFactor = o.roll || 1; p.maxDistance = 200;
    if (p.positionX) { p.positionX.value = o.at.x; p.positionY.value = o.at.y; p.positionZ.value = o.at.z; } else p.setPosition(o.at.x, o.at.y, o.at.z);
    g.connect(p); out = p;
  }
  out.connect(o.bus === 'amb' ? A.amb : o.bus === 'voice' ? A.voice : A.sfx);
  src.start(ctx.currentTime + (o.delay || 0));
  src.onended = () => { try { out.disconnect(); } catch { } };
  return { src, gain: g };
}

// ---- loops (ambience, the TV, the shower...): loop(id, name, vol, {at}) keeps one running; vol 0 fades it out
const loops = new Map();
export function loop(id, name, vol, o = {}) {
  if (!A.ready) return;
  let L = loops.get(id);
  if (!L) {
    if (vol <= 0.001) return;
    const b = A.buf.get(name); if (!b) { load(name); return; }
    const src = A.ctx.createBufferSource(); src.buffer = b; src.loop = true; src.playbackRate.value = o.rate || 1;
    const g = A.ctx.createGain(); g.gain.value = 0;
    let out = g;
    if (o.lp) { const f = A.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; src.connect(f); f.connect(g); } else src.connect(g);
    if (o.at) { const p = A.ctx.createPanner(); p.panningModel = 'equalpower'; p.refDistance = o.ref || 3; p.rolloffFactor = 1; if (p.positionX) { p.positionX.value = o.at.x; p.positionY.value = o.at.y; p.positionZ.value = o.at.z; } g.connect(p); out = p; L = { src, g, p }; }
    else L = { src, g };
    out.connect(o.bus === 'sfx' ? A.sfx : A.amb);
    src.start(0, Math.random() * b.duration);
    loops.set(id, L);
  }
  L.g.gain.setTargetAtTime(vol, A.ctx.currentTime, o.fade ?? 0.6);
  if (o.at && L.p && L.p.positionX) { L.p.positionX.value = o.at.x; L.p.positionY.value = o.at.y; L.p.positionZ.value = o.at.z; }
  if (vol <= 0.001) { clearTimeout(L.kill); L.kill = setTimeout(() => { if (L.g.gain.value < 0.003) { try { L.src.stop(); } catch { } loops.delete(id); } }, 4000); }
  else clearTimeout(L.kill);
}

// ---- the world's sound bed: birds by day, crickets by night, traffic by the road, kids at the playground
export function ambience(st) {
  if (!A.ready) return;
  const day = 1 - st.night;
  const muffled = st.inside;
  A.muffle.frequency.setTargetAtTime(muffled ? 1800 : 18000, A.ctx.currentTime, 0.3);
  ambDuck = muffled ? 0.8 : 1;
  A.amb.gain.setTargetAtTime(A.vol.amb * ambDuck, A.ctx.currentTime, 0.4);
  loop('birds', 'amb_birds_day', 0.5 * day * (0.6 + 0.4 * (st.morning || 0)));
  loop('crickets', 'amb_crickets', 0.35 * st.night);
  loop('wind', 'amb_wind', 0.12);
  const dRoad = Math.abs(st.z + 17);
  loop('traffic', 'amb_traffic', Math.min(0.32, 2.2 / (2 + dRoad)) * (0.4 + 0.6 * day));
  const dPark = Math.hypot(st.x - 10, st.z + 31);
  loop('kids', 'kids_play', st.kidsOut ? Math.min(0.5, 8 / (4 + dPark)) : 0, {});
}

// ---- footsteps by what you walk on and how big you are
export function footstep(surface, weight, at, crawl = false) {
  if (!A.ready) return;
  const big = Math.max(0.15, weight);
  const rate = 1.25 - Math.min(0.35, big * 0.35) + (crawl ? 0.35 : 0);
  const v = (crawl ? 0.55 : 0.5 + 0.6 * big);
  if (surface === 'grass') play('step', { vol: v * 0.55, rate: rate * 0.9, lp: 1400, at });
  else if (surface === 'carpet') play('step', { vol: v * 0.6, rate, lp: 900, at });
  else if (surface === 'sand') play('crunch', { vol: v * 0.35, rate: rate * 1.2, lp: 2500, at });
  else if (surface === 'tile') play('step', { vol: v * 0.8, rate: rate * 1.08, at });
  else play('step', { vol: v * 0.75, rate, at });
}

// ================================================================== music
const NOTE = { C: 0, Ds: 3, Fs: 6, A: 9 };
const PIANO = [];   // { midi, name }
for (let o = 0; o <= 8; o++) for (const [n, s] of Object.entries(NOTE)) { const midi = 12 * (o + 1) + s; if (midi >= 21 && midi <= 108) PIANO.push({ midi, name: `piano/${n}${o}.mp3` }); }
const MOODS = {
  // key root (midi), chords (scale degrees as semitones from root), bpm, pattern style
  baby: { root: 72, bpm: 66, meter: 3, prog: [[0, 4, 7], [9, 0, 4], [5, 9, 0], [7, 11, 2]], style: 'musicbox', vol: 0.5 },
  toddler: { root: 67, bpm: 96, meter: 4, prog: [[0, 4, 7], [5, 9, 0], [7, 11, 2], [0, 4, 7]], style: 'bouncy', vol: 0.45 },
  kid: { root: 65, bpm: 104, meter: 4, prog: [[0, 4, 7], [9, 0, 4], [2, 5, 9], [7, 11, 2]], style: 'bouncy', vol: 0.45 },
  teen: { root: 57, bpm: 84, meter: 4, prog: [[0, 3, 7], [8, 0, 3], [3, 7, 10], [10, 2, 5]], style: 'arp', vol: 0.45 },
  young: { root: 62, bpm: 78, meter: 4, prog: [[0, 4, 7, 11], [9, 0, 4, 7], [5, 9, 0, 4], [7, 11, 2, 5]], style: 'open', vol: 0.45 },
  adult: { root: 60, bpm: 70, meter: 4, prog: [[0, 4, 7, 14], [5, 9, 0, 4], [9, 0, 4, 7], [7, 11, 2, 5]], style: 'open', vol: 0.42 },
  senior: { root: 60, bpm: 56, meter: 3, prog: [[0, 4, 7], [9, 0, 4], [5, 9, 0], [7, 11, 2]], style: 'sparse', vol: 0.45 },
  death: { root: 72, bpm: 50, meter: 3, prog: [[0, 4, 7], [9, 0, 4], [5, 9, 0], [0, 4, 7]], style: 'musicbox', vol: 0.4 },
};
// the lullaby (scale degrees as semitones above root, durations in beats): comes back in old age
const LULLABY = [[7, 1], [4, 1], [7, 1], [9, 2], [7, 1], [4, 2], [0, 1], [2, 1], [4, 1], [5, 1], [4, 1], [2, 1], [0, 3]];
export const MUSIC = {
  mood: null, next: 0, bar: 0, beat: 0, on: true, loaded: false, melodyAt: 0,
  loadPiano() { if (this.loaded) return; this.loaded = true; for (const p of PIANO) load(p.name); },
  note(midi, t, vel = 0.5, dur = 2.5, dest = null) {
    if (!A.ready || !this.on) return;
    let best = null, bd = 99;
    for (const p of PIANO) { const d = Math.abs(p.midi - midi); if (d < bd && A.buf.get(p.name)) { bd = d; best = p; } }
    if (!best) return;
    const ctx = A.ctx, src = ctx.createBufferSource(); src.buffer = A.buf.get(best.name);
    src.playbackRate.value = Math.pow(2, (midi - best.midi) / 12);
    const g = ctx.createGain(); const v = vel * vel * 0.9;
    g.gain.setValueAtTime(v, t); g.gain.setTargetAtTime(0, t + dur, 0.4);
    // softer notes are darker, like hitting the key gently
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800 + vel * 7000;
    src.connect(f); f.connect(g); g.connect(dest || A.music);
    src.start(t); src.stop(t + dur + 3);
  },
  setMood(m) { if (this.mood !== m) { this.mood = m; this.bar = 0; this.beat = 0; this.melodyAt = 0; } },
  update() {
    if (!A.ready || !this.mood || !this.on) return;
    const ctx = A.ctx, M = MOODS[this.mood];
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.1;
    const spb = 60 / M.bpm;
    while (this.next < ctx.currentTime + 0.5) {
      const t = this.next, bar = this.bar, beat = this.beat;
      const ch = M.prog[bar % M.prog.length], r = M.root;
      const human = () => (Math.random() - 0.5) * 0.018;
      if (M.style === 'musicbox') {
        // high, delicate: bass note on 1, a lilting broken chord, a melody line over it every other phrase
        if (beat === 0) this.note(r - 12 + ch[0], t + human(), 0.32, spb * 3);
        this.note(r + 12 + ch[(beat + bar) % ch.length], t + human(), 0.3 + Math.random() * 0.06, spb * 1.5);
        if (beat === 1 && bar % 2 === 1) this.note(r + 19 + ch[1] % 12, t + spb * 0.5 + human(), 0.22, spb);
        if (this.mood === 'death' && bar >= 8) { this.mood = null; return; }
      } else if (M.style === 'bouncy') {
        if (beat === 0 || beat === 2) this.note(r - 12 + ch[0] + (beat === 2 ? 7 : 0), t + human(), 0.42, spb);
        if (beat === 1 || beat === 3) for (const c of ch) this.note(r + c, t + human(), 0.3, spb * 0.4);
        // a little tune in eighths
        if (Math.random() < 0.7) { const sc = [0, 2, 4, 7, 9, 12]; this.note(r + 12 + sc[(bar * 3 + beat * 2 + (Math.random() * 2 | 0)) % sc.length], t + human(), 0.36, spb * 0.5); }
        if (Math.random() < 0.35) { const sc = [0, 2, 4, 7, 9]; this.note(r + 12 + sc[(Math.random() * sc.length) | 0], t + spb / 2 + human(), 0.3, spb * 0.4); }
      } else if (M.style === 'arp') {
        // sixteenth arpeggios over a low octave, minor, driving but soft
        if (beat === 0) { this.note(r - 12 + ch[0], t, 0.45, spb * 4); this.note(r - 24 + ch[0], t, 0.3, spb * 4); }
        for (let k = 0; k < 4; k++) { const tones = [...ch, ch[0] + 12]; this.note(r + 12 + tones[(beat * 4 + k) % tones.length], t + k * spb / 4 + human(), 0.22 + (k === 0 ? 0.08 : 0), spb * 0.5); }
      } else if (M.style === 'open') {
        // wide, warm voicings rolled from the bottom, a slow melody on top
        if (beat === 0) { this.note(r - 24 + ch[0], t, 0.4, spb * 4); ch.forEach((c, i) => this.note(r - 12 + c + (i > 1 ? 12 : 0), t + i * 0.06 + human(), 0.3, spb * 4)); }
        if (beat === 2) this.note(r - 12 + ch[0] + 7, t + human(), 0.28, spb * 2);
        if ((beat === 0 || beat === 3) && Math.random() < 0.6) this.note(r + 12 + ch[(Math.random() * ch.length) | 0] % 12, t + human(), 0.34, spb * 2);
      } else if (M.style === 'sparse') {
        // old age: slow, room between the notes, and the lullaby from the start of life every few phrases
        if (beat === 0) { this.note(r - 12 + ch[0], t, 0.35, spb * 3); ch.forEach((c, i) => this.note(r + c, t + 0.08 * i + human(), 0.22, spb * 3)); }
        if (bar % 8 >= 4) {
          // play the lullaby across these bars
          const pos = (bar % 8 - 4) * M.meter + beat;
          let acc = 0; for (const [deg, len] of LULLABY) { if (acc === pos) this.note(r + 12 + deg, t + human(), 0.3, spb * len * 1.2); acc += len; }
        } else if (beat === 1 && Math.random() < 0.5) this.note(r + 12 + ch[1], t + human(), 0.25, spb * 2);
      }
      this.beat++;
      if (this.beat >= M.meter) { this.beat = 0; this.bar++; }
      this.next += spb;
    }
  },
};
export function musicVolume(stageVol) { if (A.ready) A.music.gain.setTargetAtTime(A.vol.music * stageVol, A.ctx.currentTime, 0.8); }

// a soft synth engine hum for cars on the street (the recorded pass-bys go on top when one is near)
export function engine(id, at, speed, on) {
  if (!A.ready) return;
  let E = engines.get(id);
  if (!E && !on) return;
  if (!E) {
    const ctx = A.ctx;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
    const o2 = ctx.createOscillator(); o2.type = 'triangle';
    const nb = ctx.createBufferSource(); nb.buffer = noiseBuf(); nb.loop = true;
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 500; nf.Q.value = 0.6;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const g = ctx.createGain(); g.gain.value = 0;
    const ng = ctx.createGain(); ng.gain.value = 0.5;
    o1.connect(lp); o2.connect(lp); nb.connect(nf); nf.connect(ng); ng.connect(g); lp.connect(g);
    const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.refDistance = 4; p.rolloffFactor = 1.4;
    g.connect(p); p.connect(A.sfx);
    o1.start(); o2.start(); nb.start();
    E = { o1, o2, g, p, nf }; engines.set(id, E);
  }
  const t = A.ctx.currentTime;
  const rpm = 28 + speed * 3.2;
  E.o1.frequency.setTargetAtTime(rpm, t, 0.1); E.o2.frequency.setTargetAtTime(rpm * 2, t, 0.1);
  E.nf.frequency.setTargetAtTime(300 + speed * 40, t, 0.2);
  E.g.gain.setTargetAtTime(on ? 0.05 + speed * 0.012 : 0, t, 0.2);
  if (E.p.positionX) { E.p.positionX.value = at.x; E.p.positionY.value = at.y; E.p.positionZ.value = at.z; }
  if (!on) { setTimeout(() => { try { E.o1.stop(); E.o2.stop(); } catch { } engines.delete(id); }, 800); }
}
const engines = new Map();
let NB = null;
function noiseBuf() { if (NB) return NB; const n = A.ctx.sampleRate * 2; NB = A.ctx.createBuffer(1, n, A.ctx.sampleRate); const d = NB.getChannelData(0); let b = 0; for (let i = 0; i < n; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 4; } return NB; }

// ---- synthesized one-offs: a car horn (two detuned square tones through a speaker-ish band-pass) and an electric zap
export function horn(at, secs = 0.7) {
  if (!A.ready) return;
  const ctx = A.ctx, t = ctx.currentTime, g = ctx.createGain(), bp = ctx.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 1.2;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.02); g.gain.setValueAtTime(0.35, t + secs); g.gain.linearRampToValueAtTime(0, t + secs + 0.05);
  for (const f of [415, 494]) { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(bp); o.start(t); o.stop(t + secs + 0.1); }
  bp.connect(g);
  let out = g;
  if (at) { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.refDistance = 6; if (p.positionX) { p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; } g.connect(p); out = p; }
  out.connect(A.sfx);
}
export function zap() {
  if (!A.ready) return;
  const ctx = A.ctx, t = ctx.currentTime, n = Math.floor(ctx.sampleRate * 0.5), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) { const u = i / n; d[i] = ((Math.random() * 2 - 1) * 0.6 + Math.sign(Math.sin(i / ctx.sampleRate * 2 * Math.PI * 120)) * 0.5) * Math.pow(1 - u, 2) * (Math.random() < 0.85 ? 1 : 0.2); }
  const s = ctx.createBufferSource(); s.buffer = b; const g = ctx.createGain(); g.gain.value = 0.5;
  s.connect(g); g.connect(A.sfx); s.start(t);
}

// ---- rain (generated: layered filtered noise plus random droplets) and thunder
function makeRain() {
  const ctx = A.ctx, sr = ctx.sampleRate, n = sr * 6, b = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.03; b1 = 0.96 * b1 + w * 0.2; b2 = 0.6 * b2 + w * 0.5;   // hiss + patter + spray
      d[i] = (b0 * 0.6 + b1 * 0.35 + b2 * 0.18) * 0.7;
    }
    // droplets on leaves and gutters
    for (let k = 0; k < 900; k++) { const at = (Math.random() * (n - 800)) | 0, amp = Math.random() * 0.35, f = 2000 + Math.random() * 4000; for (let j = 0; j < 600; j++) d[at + j] += Math.sin(j / sr * 2 * Math.PI * f) * amp * Math.exp(-j / 90); }
    // smooth the loop seam
    for (let i = 0; i < 2000; i++) { const u = i / 2000; d[n - 2000 + i] = d[n - 2000 + i] * (1 - u) + d[i] * u; }
  }
  A.buf.set('gen_rain', b);
}
export function rain(level, inside) {
  if (!A.ready) return;
  if (!A.buf.has('gen_rain')) makeRain();
  loop('rain', 'gen_rain', 0.55 * level, { lp: inside ? 2200 : 9000, fade: 1.5 });
}
export function thunder(dist = 1) {
  if (!A.ready) return;
  const ctx = A.ctx, sr = ctx.sampleRate, secs = 6, n = sr * secs, b = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let br = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n; br = (br + (Math.random() * 2 - 1) * 0.06) * 0.995;
      const crack = dist < 0.4 && i < sr * 0.25 ? (Math.random() * 2 - 1) * (1 - i / (sr * 0.25)) * 0.8 : 0;
      const rumble = br * (0.6 + 0.4 * Math.sin(u * 23 + ch)) * Math.pow(1 - u, 1.4) * Math.min(1, i / (sr * 0.08));
      d[i] = rumble * 3 + crack;
    }
  }
  const s = ctx.createBufferSource(); s.buffer = b; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300 + 1500 * (1 - dist);
  const g = ctx.createGain(); g.gain.value = 0.9 - 0.5 * dist;
  s.connect(f); f.connect(g); g.connect(A.amb); s.start(ctx.currentTime + dist * 2.5);
}

// ---- inside a shop / home: the street goes dull and far, the room gets its own short reverb
export function setInside(on) {
  if (!A.ready) return;
  const t = A.ctx.currentTime;
  A.muffle.frequency.setTargetAtTime(on ? 500 : 18000, t, 0.25);
  A.amb.gain.setTargetAtTime(A.vol.amb * (on ? 0.35 : 1), t, 0.3);
  A.revSend.gain.setTargetAtTime(on ? 0.5 : 0.25, t, 0.3);
}
function spatial(g, at, ref = 4) {
  if (!at) return g;
  const p = A.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.maxDistance = 400;
  if (p.positionX) { p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; } else p.setPosition(at.x, at.y, at.z);
  g.connect(p); return p;
}
// a distant emergency siren: wailing two oscillators, band-passed and dulled by distance, sweeping past
export function siren(at, secs = 9) {
  if (!A.ready) return;
  const ctx = A.ctx, t = ctx.currentTime, g = ctx.createGain(), lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 1600;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 2.5); g.gain.setValueAtTime(0.16, t + secs - 3); g.gain.linearRampToValueAtTime(0, t + secs);
  for (const [base, det] of [[720, 0], [726, 0.3]]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.22; lg.gain.value = 260; lfo.connect(lg); lg.connect(o.frequency);
    o.frequency.value = base; o.detune.value = det * 100;
    o.connect(lp); o.start(t); o.stop(t + secs); lfo.start(t); lfo.stop(t + secs);
  }
  lp.connect(g); spatial(g, at, 30).connect(A.amb);
}
// pigeon "coo-roo-coo": a breathy low tone with a wobble
export function coo(at) {
  if (!A.ready) return;
  const ctx = A.ctx, t = ctx.currentTime, g = ctx.createGain(), bp = ctx.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 3;
  const o = ctx.createOscillator(); o.type = 'triangle';
  const f0 = 330 + Math.random() * 60;
  o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 1.25, t + 0.18); o.frequency.linearRampToValueAtTime(f0 * 0.9, t + 0.5); o.frequency.linearRampToValueAtTime(f0 * 1.15, t + 0.75);
  const v = ctx.createOscillator(), vg = ctx.createGain(); v.frequency.value = 28; vg.gain.value = 18; v.connect(vg); vg.connect(o.frequency);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.06); g.gain.linearRampToValueAtTime(0.03, t + 0.3); g.gain.linearRampToValueAtTime(0.1, t + 0.42); g.gain.linearRampToValueAtTime(0, t + 0.85);
  o.connect(bp); bp.connect(g); o.start(t); o.stop(t + 0.9); v.start(t); v.stop(t + 0.9);
  spatial(g, at, 2).connect(A.sfx);
}
// wing flaps: a burst of soft low noise claps
export function flap(at, n = 8) {
  if (!A.ready) return;
  const ctx = A.ctx, t = ctx.currentTime, len = ctx.sampleRate * 0.05, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const out = ctx.createGain(); out.gain.value = 0.55; spatial(out, at, 3).connect(A.sfx);
  for (let k = 0; k < n; k++) {
    const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = 0.5 + Math.random() * 0.3;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900 + Math.random() * 600;
    const g = ctx.createGain(); g.gain.value = 0.25 + Math.random() * 0.35;
    s.connect(f); f.connect(g); g.connect(out); s.start(t + k * (0.06 + Math.random() * 0.03));
  }
}
// cutlery / cup clink
export function clink(at, vol = 0.12) {
  if (!A.ready) return;
  const ctx = A.ctx, t = ctx.currentTime, g = ctx.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.35);
  for (const f of [2600 + Math.random() * 1800, 4100 + Math.random() * 2000]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + 0.4); }
  spatial(g, at, 2).connect(A.sfx);
}
// cartoon "pfoomp" when the flattened baby pops back into shape
export function popBack(at) {
  if (!A.ready) return;
  const ctx = A.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(720, t + 0.18); o.frequency.exponentialRampToValueAtTime(520, t + 0.3);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
  o.connect(g); o.start(t); o.stop(t + 0.45); spatial(g, at, 3).connect(A.sfx);
}
