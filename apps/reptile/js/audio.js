// Reptile-Seek audio (Web Audio API; works in WKWebView/Safari and Chromium).
//
// Contract API (CONTRACT.md):
//   const a = new Audio(); await a.init();            // after a user gesture; loads web/sounds/*.mp3
//   a.setVolumes({ master, music, sfx, ambience })    // 0..1 (defaults .8 / .5 / .8 / .7)
//   a.setCaptions(fn)                                  // fn(text, worldPos|null); rate-limited (same text 3 s, any 0.35 s)
//   a.update(dt, { pos, fwd, playerPos, species, size, nearWater, swimming, outside, danger })
//   a.footstep(species, size, surface, pos)   a.jump(species, size, pos)   a.land(species, size, surface, pos, airTime)
//   a.eat(pos)  a.tongue(species, pos)  a.bite(species, pos)  a.call(species, pos)  a.splash(size, pos)
//   a.animal(kind, pos, vol = 1)   a.ui(kind)   a.music(on)   a.setMusicMood('calm' | 'tense')
//   species: 'lizard' (alias 'anole') | 'frog' | 'chameleon' | 'komodo'.  Positions: any {x,y,z} (THREE.Vector3 ok).
//
// Extras (not in the contract):
//   a.eat(pos, species?)        with 'frog'/'chameleon' adds a tongue slurp before the crunch; size picks crunch pitch
//   a.bite(species, pos, size?) a.tongue(species, pos, size?) a.call(species, pos, size?)  optional size override
//   a.flick(pos)                 Komodo tongue flick (very faint)
//   a.slurp(pos, size?)          wet tongue-catch slurp (real recording)
//   a.handleEvents(creature, { surface, swimming })   plays everything in creature.events (step, jump, land, tongue,
//                                tongueHit, bite, croak, hiss, display, flick). 'chomp' is ignored: bite() already
//                                schedules its jaw snap 0.15 s after the lunge, which matches the bite animation.
//   a.state                      'off' | 'loading' | 'running' | 'suspended' ...
//   a.dispose()
//   new Audio({ context })       use an existing (e.g. Offline) AudioContext: no gesture/visibility hooks, no timers.
//
// Behaviour notes:
//   - Nothing is created before init(). A suspended context is resumed on the next pointer/key/touch gesture.
//   - The page going hidden ramps output to silence and suspends the context; visible again resumes it.
//   - Boundary: while update() reports outside=true a soft two-tone warning repeats (faster with danger). ui('warn')
//     shares that timer, so main.js may also call it without doubling. Music turns 'tense' automatically while
//     outside, when danger > ~.5, and for 10 s after ui('shrink'); setMusicMood('tense') forces it.
//   - Ambience: forest + birds + crickets + wind loops (seamless: 2 s equal-power crossfade baked into the buffer,
//     each layer played twice at different offsets, panned wide), water loops follow nearWater/swimming, random real
//     bird calls in the canopy around the listener (HRTF), rare distant synthesized calls. No captions for ambience.
//   - Master: buses -> glue compressor -> limiter -> soft clipper (ceiling 0.94), forest reverb on music + sfx sends.
import { buildMaster, footstep as synthStep, jump as synthJump, land as synthLand, tongue as synthTongue, bite as synthBite,
  hiss as synthHiss, dewlap as synthDewlap, flick as synthFlick, splashSynth, ANIMALS, ui as synthUi, rr, pick, clamp } from './audio_synth.js';
import { MusicEngine } from './audio_music.js';

const SOUND_DIR = new URL('../sounds/', import.meta.url).href;
const LOOPS = { amb_forest: 2, amb_birds: 2, amb_crickets: 2, amb_wind: 2, amb_water: 2, loop_water: 0.5 }; // name: crossfade s
const SHOTS = ['bird_0', 'bird_1', 'bird_2', 'bubble_0', 'frog_s', 'croak_0', 'croak_1', 'croak_2', 'croak_3', 'ribbit_0', 'ribbit_1', 'ribbit_2',
  'crunch_0', 'crunch_1', 'crunch_2', 'crunch_3', 'crunch_4', 'crunch_5', 'crunch_6', 'slurp_0', 'slurp_1', 'slurp_2', 'slurp_3',
  'splash_0', 'splash_1', 'splash_2', 'splash_3', 'splash_4', 'splash_5'];
const SIZES = { lizard: 0.19, frog: 0.065, chameleon: 0.45, komodo: 2.6 };
const spId = s => (s === 'anole' ? 'lizard' : s || 'lizard');

const ANIMAL_CAP = {
  macaw: '[Macaw squawks]', parrot: '[Parrot squawks]', toucan: '[Toucan croaks]', hummingbird: '[Hummingbird buzzes]',
  monkey: '[Monkey hoots]', boar: '[Boar grunts]', deer: '[Deer barks]', bird: '[Bird sings]', owl: '[Owl hoots]',
  woodpecker: '[Woodpecker drums]', cicada: '[Cicada buzzes]', frog: '[Frog croaks]', snake: '[Snake hisses]',
  squirrel: '[Squirrel chatters]', junglefowl: '[Junglefowl calls]', bat: '[Bat clicks]', gecko: '[Gecko chirps]',
  crab: '[Crab clicks]', tapir: '[Tapir whistles]', tortoise: null, iguana: null,
};
// per-kind spatial settings: ref = distance (m) at which the call plays at full level, max = cull distance
const ANIMAL_SP = {
  macaw: [6, 110], parrot: [4, 90], toucan: [5, 100], hummingbird: [0.8, 12], monkey: [6, 110], boar: [3, 60], deer: [5, 100],
  bird: [3, 80], owl: [5, 100], woodpecker: [5, 100], cicada: [3, 70], frog: [1.5, 40], tortoise: [0.6, 8], snake: [1, 15],
  squirrel: [2, 40], junglefowl: [5, 100], bat: [1.5, 25], gecko: [2, 35], crab: [0.6, 10], tapir: [4, 80], iguana: [0.8, 10],
};

function decode(ctx, ab) {
  return new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
}
async function fetchAB(url) {
  try { const r = await fetch(url); if (!r.ok && r.status !== 0) throw new Error(r.status); return await r.arrayBuffer(); }
  catch (e) { // custom-scheme fallback
    return await new Promise((res, rej) => { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer'; x.onload = () => (x.response ? res(x.response) : rej(new Error('empty'))); x.onerror = rej; x.send(); });
  }
}
function setPos(node, p) {
  if (node.positionX) { node.positionX.value = p.x; node.positionY.value = p.y; node.positionZ.value = p.z; }
  else node.setPosition(p.x, p.y, p.z);
}

export class Audio {
  constructor(opts = {}) {
    this.opts = opts;
    this.ready = false; this.ctx = null; this.buf = {}; this.norm = {};
    this.vol = { master: 0.8, music: 0.5, sfx: 0.8, ambience: 0.7 };
    this.capFn = null; this.capLast = new Map(); this.capT = -9;
    this.lis = { x: 0, y: 0, z: 0 }; this.hasLis = false;
    this.st = { nearWater: 0, swimming: false, outside: false, danger: 0 };
    this.musicWanted = false; this.manualMood = 'calm'; this.shrinkUntil = -1;
    this.voices = 0; this.lastStep = new WeakMap(); this.lastStepSp = {}; this.lastKind = {}; this.lastFile = {};
    this.warnT = 0; this.lastWarn = -9; this.birdT = 3; this.farT = 25; this.windT = 0;
    this.tOverride = null; this.hidden = false;
  }
  get state() { return this.ctx ? this.ctx.state : (this._init ? 'loading' : 'off'); }
  now() { return this.tOverride ?? this.ctx.currentTime; }

  init() { return this._init || (this._init = this._doInit()); }
  async _doInit() {
    const ext = this.opts.context;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!ext && !AC) return false;
    if (ext) this.ctx = ext;
    else { try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { this.ctx = new AC(); } }
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    this.offline = !!ext && !!OAC && ext instanceof OAC;
    const c = this.ctx;
    this.ch = buildMaster(c);
    this.ch.setVolumes(this.vol, c.currentTime, 0.01);
    this.mus = new MusicEngine(c, this.ch.music, this.ch.musicSend);
    this._buildAmbience();
    this.ready = true;
    if (!ext) {
      this._gest = () => { if (this.ctx.state !== 'running' && !document.hidden) this.ctx.resume().catch(() => {}); };
      for (const ev of ['pointerdown', 'mousedown', 'keydown', 'touchend']) window.addEventListener(ev, this._gest, { capture: true, passive: true });
      this._vis = () => this._onVisibility();
      document.addEventListener('visibilitychange', this._vis);
      this._timer = setInterval(() => this._tick(), 100);
      try { await c.resume(); } catch (e) { /* resumed on next gesture */ }
      if (document.hidden) this._onVisibility();
    }
    if (this.musicWanted) this.mus.start(this.now());
    await this._loadAll();
    this._startAmbience();
    return true;
  }

  dispose() {
    if (!this.ctx) return;
    clearInterval(this._timer);
    if (this._gest) for (const ev of ['pointerdown', 'mousedown', 'keydown', 'touchend']) window.removeEventListener(ev, this._gest, { capture: true });
    if (this._vis) document.removeEventListener('visibilitychange', this._vis);
    if (!this.opts.context) this.ctx.close().catch(() => {});
    this.ready = false;
  }

  _onVisibility() {
    const c = this.ctx, hid = document.hidden; this.hidden = hid;
    const g = this.ch.mute.gain; g.cancelScheduledValues(c.currentTime);
    if (hid) {
      g.setTargetAtTime(0, c.currentTime, 0.05);
      clearTimeout(this._susT); this._susT = setTimeout(() => { if (document.hidden) c.suspend().catch(() => {}); }, 350);
    } else {
      clearTimeout(this._susT);
      c.resume().catch(() => {});
      g.setTargetAtTime(1, c.currentTime, 0.12);
    }
  }

  // ------------------------------------------------------------------ loading
  async _loadAll() {
    const c = this.ctx;
    const one = async name => {
      try {
        const b = await decode(c, await fetchAB(SOUND_DIR + name + '.mp3'));
        if (name in LOOPS) this.buf[name] = this._makeLoop(b, LOOPS[name]);
        else { this.buf[name] = b; this.norm[name] = this._peakNorm(b); }
      } catch (e) { console.warn('[audio] could not load', name, e); }
    };
    await Promise.all([...Object.keys(LOOPS), ...SHOTS].map(one));
  }
  _peakNorm(b) { // one-shots: normalise peak to ~0.9 (files range from -35 dB to 0 dB peak), max +30 dB
    let pk = 1e-6; for (let ch = 0; ch < b.numberOfChannels; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > pk) pk = v; } }
    return Math.min(0.9 / pk, 31.6);
  }
  // seamless loop: trim mp3 padding, bake an equal-power crossfade of the tail into the head, normalise RMS to -20 dBFS
  _makeLoop(b, xf) {
    const c = this.ctx, sr = b.sampleRate, nch = b.numberOfChannels, trim = Math.round(0.06 * sr);
    const start = trim, L = b.length - 2 * trim, N = Math.min(Math.round(xf * sr), Math.floor(L / 4));
    let sum = 0, pk = 1e-6; const d0 = b.getChannelData(0);
    for (let i = start; i < start + L; i++) { const v = d0[i]; sum += v * v; if (Math.abs(v) > pk) pk = Math.abs(v); }
    const rms = Math.sqrt(sum / L) || 1e-6;
    const g = Math.min(0.1 / rms, 0.9 / pk, 31.6);
    const out = c.createBuffer(nch, L - N, sr);
    for (let ch = 0; ch < nch; ch++) {
      const s = b.getChannelData(ch), d = out.getChannelData(ch);
      for (let i = 0; i < N; i++) { const w = (i / N) * Math.PI / 2; d[i] = (s[start + i] * Math.sin(w) + s[start + L - N + i] * Math.cos(w)) * g; }
      for (let i = N; i < L - N; i++) d[i] = s[start + i] * g;
    }
    return out;
  }

  // ------------------------------------------------------------------ ambience
  _buildAmbience() {
    const c = this.ctx, G = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.ambIn = G(0, this.ch.amb); // fades in once loaded
    this.windLP = c.createBiquadFilter(); this.windLP.type = 'lowpass'; this.windLP.frequency.value = 1400; this.windLP.connect(this.ambIn);
    this.amb = {
      amb_forest: G(0.55, this.ambIn), amb_birds: G(0.3, this.ambIn), amb_crickets: G(0.16, this.ambIn),
      amb_wind: G(0.22, this.windLP), amb_water: G(0, this.ambIn), loop_water: G(0, this.ambIn),
    };
  }
  _startAmbience() {
    const c = this.ctx, t = this.now();
    for (const name in this.amb) {
      const b = this.buf[name]; if (!b) continue;
      const pans = name === 'loop_water' ? [0] : [-0.7, 0.7];
      pans.forEach((pan, k) => {
        const s = c.createBufferSource(); s.buffer = b; s.loop = true;
        const p = c.createStereoPanner(); p.pan.value = pan;
        const g = c.createGain(); g.gain.value = pans.length > 1 ? 0.72 : 1;
        s.connect(p); p.connect(g); g.connect(this.amb[name]);
        s.start(t, (b.duration * (k * 0.5 + rr(0, 0.25))) % b.duration);
      });
    }
    this.ambIn.gain.setValueAtTime(0, t); this.ambIn.gain.linearRampToValueAtTime(1, t + 3);
  }

  // ------------------------------------------------------------------ public: settings
  setVolumes(v = {}) {
    Object.assign(this.vol, v);
    if (this.ready) this.ch.setVolumes(this.vol, this.now());
  }
  setCaptions(fn) { this.capFn = typeof fn === 'function' ? fn : null; }
  music(on) {
    this.musicWanted = !!on;
    if (!this.ready) return;
    if (on) this.mus.start(this.now()); else this.mus.stop(this.now());
  }
  setMusicMood(m) { this.manualMood = m === 'tense' ? 'tense' : 'calm'; this._mood(); }
  _mood() {
    if (!this.ready) return;
    const st = this.st, t = this.now();
    let m = this.manualMood === 'tense' || st.outside || t < this.shrinkUntil ? 1 : clamp((st.danger - 0.35) / 0.3, 0, 1);
    this.mus.setMood(m);
  }

  _cap(text, pos) {
    if (!this.capFn || !text) return;
    const t = performance.now() / 1000;
    if (t - (this.capLast.get(text) ?? -99) < 3 || t - this.capT < 0.35) return;
    this.capLast.set(text, t); this.capT = t;
    try { this.capFn(text, pos ? (pos.clone ? pos.clone() : { x: pos.x, y: pos.y, z: pos.z }) : null); } catch (e) { console.warn(e); }
  }

  // ------------------------------------------------------------------ per-frame
  update(dt, o = {}) {
    if (!this.ready) return;
    const c = this.ctx, t = this.now();
    if (o.pos) {
      const L = c.listener, p = o.pos; this.lis.x = p.x; this.lis.y = p.y; this.lis.z = p.z; this.hasLis = true;
      if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; } else L.setPosition(p.x, p.y, p.z);
      if (o.fwd) {
        let fx = o.fwd.x, fy = o.fwd.y, fz = o.fwd.z; const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
        // up = right x fwd, right = fwd x worldUp
        let rx = -fz, rz = fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
        const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
        if (L.forwardX) { L.forwardX.value = fx; L.forwardY.value = fy; L.forwardZ.value = fz; L.upX.value = ux; L.upY.value = uy; L.upZ.value = uz; }
        else L.setOrientation(fx, fy, fz, ux, uy, uz);
      }
    }
    const st = this.st;
    st.nearWater = clamp(o.nearWater ?? st.nearWater, 0, 1); st.swimming = !!o.swimming; st.outside = !!o.outside; st.danger = clamp(o.danger ?? 0, 0, 1);
    if (o.species) st.species = o.species; if (o.size) st.size = o.size;
    dt = Math.min(dt || 0, 0.25);

    // ambience levels
    const nw = st.swimming ? 1 : st.nearWater;
    this.amb.amb_water.gain.setTargetAtTime(0.03 + 0.6 * nw, t, 0.6);
    this.amb.loop_water.gain.setTargetAtTime(st.swimming ? 0.35 : 0.3 * Math.max(0, nw - 0.5) * 2, t, 0.4);
    this.amb.amb_birds.gain.setTargetAtTime(0.3 * (1 - 0.6 * st.danger), t, 1);
    if ((this.windT -= dt) <= 0) { // gusts
      this.windT = rr(3, 9);
      this.amb.amb_wind.gain.setTargetAtTime(rr(0.1, 0.42), t, this.windT / 3);
      this.windLP.frequency.setTargetAtTime(rr(500, 2600), t, this.windT / 3);
    }
    // canopy bird calls (real recordings) all around
    if ((this.birdT -= dt) <= 0) {
      this.birdT = rr(2.5, 8) * (1 + st.danger);
      const name = pick(['bird_0', 'bird_1', 'bird_2', 'bird_2']);
      const a = Math.random() * Math.PI * 2, r = rr(10, 40), p = { x: this.lis.x + Math.cos(a) * r, y: this.lis.y + rr(5, 18), z: this.lis.z + Math.sin(a) * r };
      this._play(p, { bus: this.ch.amb, ref: 6, rev: 0.4, hrtf: true, max: 200, v: name === 'bird_2' ? 0.45 : 0.3 }, (out, tt) => this._file(name, out, tt, { rate: rr(0.85, 1.2) }));
    }
    // rare distant synthesized calls for depth (ambience, uncaptioned)
    if ((this.farT -= dt) <= 0) {
      this.farT = rr(18, 45);
      const kind = pick(['toucan', 'parrot', 'monkey', 'cicada', 'woodpecker', 'macaw', 'cicada']);
      const a = Math.random() * Math.PI * 2, r = rr(35, 60), p = { x: this.lis.x + Math.cos(a) * r, y: this.lis.y + rr(4, 20), z: this.lis.z + Math.sin(a) * r };
      this._play(p, { bus: this.ch.amb, ref: 6, rev: 0.6, hrtf: true, max: 200, v: 0.5 }, (out, tt) => ANIMALS[kind](this.ctx, out, tt, 1));
    }
    // boundary warning
    if (st.outside) { if ((this.warnT -= dt) <= 0) { this.warnT = 1.25 - 0.55 * st.danger; this.ui('warn'); } }
    else this.warnT = 0;
    this._mood();
    this._tick();
  }
  _tick() { if (this.ready && this.mus.on) this.mus.scheduleUntil(this.now() + 0.7); }

  // ------------------------------------------------------------------ voice plumbing
  _dist(p) { return this.hasLis ? Math.hypot(p.x - this.lis.x, p.y - this.lis.y, p.z - this.lis.z) : 0; }
  // fn(outNode, startTime) -> duration. o: {pos, ref, roll, max, hrtf, rev, bus, v, delay, prio}
  _play(pos, o, fn) {
    if (!this.ready || this.hidden) return 0;
    if (this.voices > (o.prio ? 72 : 48)) return 0;
    const c = this.ctx, t = this.now() + 0.005 + (o.delay || 0);
    const d = pos ? this._dist(pos) : 0, ref = o.ref ?? 2;
    if (pos && d > (o.max ?? 90)) return 0;
    const inG = c.createGain(); inG.gain.value = o.v ?? 1;
    const nodes = [inG]; let head = inG;
    if (pos) {
      if (d > 14) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = clamp(16000 * Math.exp(-(d - 14) / 28), 1400, 16000); head.connect(lp); head = lp; nodes.push(lp); }
      const p = c.createPanner(); p.panningModel = o.hrtf ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse';
      p.refDistance = ref; p.rolloffFactor = o.roll ?? 1; p.maxDistance = 10000; setPos(p, pos);
      head.connect(p); head = p; nodes.push(p);
    }
    head.connect(o.bus || this.ch.sfx);
    if (o.rev) {
      const s = c.createGain(); s.gain.value = o.rev * (pos ? Math.sqrt(ref / Math.max(d, ref)) : 1);
      inG.connect(s); s.connect(this.ch.sfxSend); nodes.push(s);
    }
    let dur = 1;
    try { dur = fn(inG, t) || 1; } catch (e) { console.warn('[audio]', e); }
    this.voices++;
    if (!this.offline) setTimeout(() => { this.voices--; for (const n of nodes) { try { n.disconnect(); } catch (e) { } } }, (dur + (o.delay || 0) + 0.8) * 1000);
    return dur;
  }
  _file(name, out, t, o = {}) {
    const b = this.buf[name]; if (!b) return 0;
    const s = this.ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = o.rate || 1;
    const g = this.ctx.createGain(); g.gain.value = (o.g ?? 1) * (this.norm[name] || 1);
    s.connect(g); g.connect(out); s.start(t);
    return b.duration / (o.rate || 1);
  }
  _pickFile(group, names) { // never the same file twice in a row
    let n, k = 0; do { n = pick(names); } while (n === this.lastFile[group] && ++k < 6 && names.length > 1);
    this.lastFile[group] = n; return n;
  }
  _playerOpts(species, size, extra) { // sounds made by a reptile: full level near the camera, fades for remote players
    return Object.assign({ ref: Math.max(0.6, size * 3), max: Math.max(12, size * 30), hrtf: false, rev: 0.06 }, extra);
  }

  // ------------------------------------------------------------------ public: creature sounds
  footstep(species, size, surface = 'ground', pos) {
    if (!this.ready) return;
    const sp = spId(species); size = size || SIZES[sp] || 0.2;
    const t = this.now(), key = pos && typeof pos === 'object' ? pos : null;
    const last = key ? (this.lastStep.get(key) ?? -9) : (this.lastStepSp[sp] ?? -9);
    const minIv = { frog: 0.06, lizard: 0.045, chameleon: 0.1, komodo: 0.09 }[sp] ?? 0.06;
    const gap = t - last;
    if (gap < minIv) return;
    if (sp !== 'komodo' && gap < 0.11 && Math.random() < 0.45) return; // thin out scurrying so it never machine-guns
    if (key) this.lastStep.set(key, t); else this.lastStepSp[sp] = t;
    const v = rr(0.65, 1);
    this._play(pos, this._playerOpts(sp, size), (out, tt) => synthStep(this.ctx, out, tt, sp, size, surface, v));
    if (surface === 'water' && size > 0.8 && Math.random() < 0.5)
      this._play(pos, this._playerOpts(sp, size), (out, tt) => this._file(this._pickFile('sp', ['splash_1', 'splash_2', 'splash_5']), out, tt, { rate: rr(1.2, 1.5), g: 0.12 }));
  }
  jump(species, size, pos) {
    if (!this.ready) return; const sp = spId(species); size = size || SIZES[sp];
    this._play(pos, this._playerOpts(sp, size), (out, t) => synthJump(this.ctx, out, t, sp, size));
  }
  land(species, size, surface = 'ground', pos, airTime = 0.3) {
    if (!this.ready) return; const sp = spId(species); size = size || SIZES[sp];
    if (surface === 'water') return this.splash(size * clamp(airTime / 0.4, 0.5, 1.5), pos);
    this._play(pos, this._playerOpts(sp, size, { prio: 1 }), (out, t) => synthLand(this.ctx, out, t, sp, size, surface, airTime));
  }
  eat(pos, species) {
    if (!this.ready) return;
    const sp = species ? spId(species) : null, size = SIZES[sp] || 0.4;
    const rate = clamp(1.25 - Math.log2(size / 0.19) * 0.1, 0.78, 1.35) * rr(0.94, 1.06);
    const tongueEater = sp === 'frog' || sp === 'chameleon';
    if (tongueEater) this.slurp(pos, size);
    this._play(pos, this._playerOpts(sp, size, { prio: 1, delay: tongueEater ? 0.12 : 0, rev: 0.05 }),
      (out, t) => this._file(this._pickFile('crunch', ['crunch_0', 'crunch_1', 'crunch_2', 'crunch_3', 'crunch_4', 'crunch_5', 'crunch_6']), out, t, { rate, g: { frog: 0.2, lizard: 0.26, chameleon: 0.32, komodo: 0.6 }[sp] ?? 0.35 }));
    this._cap('[Crunch]', pos);
  }
  slurp(pos, size = 0.3) {
    if (!this.ready) return;
    this._play(pos, this._playerOpts(null, size), (out, t) => this._file(this._pickFile('slurp', ['slurp_0', 'slurp_1', 'slurp_2', 'slurp_3']), out, t, { rate: size < 0.1 ? 1.35 : 1.1, g: 0.22 }));
  }
  tongue(species, pos, size) {
    if (!this.ready) return; const sp = spId(species); size = size || SIZES[sp];
    this._play(pos, this._playerOpts(sp, size), (out, t) => synthTongue(this.ctx, out, t, sp, size));
  }
  flick(pos) { if (this.ready) this._play(pos, this._playerOpts('komodo', 2.6), (out, t) => synthFlick(this.ctx, out, t)); }
  bite(species, pos, size) {
    if (!this.ready) return; const sp = spId(species); size = size || SIZES[sp];
    this._play(pos, this._playerOpts(sp, size, { prio: 1, rev: 0.1 }), (out, t) => synthBite(this.ctx, out, t, sp, size));
    if (sp === 'komodo') this._cap('[Jaws snap]', pos);
  }
  call(species, pos, size) {
    if (!this.ready) return; const sp = spId(species); size = size || SIZES[sp];
    const o = this._playerOpts(sp, size, { prio: 1, rev: 0.25, max: 60, ref: Math.max(2, size * 3) });
    if (sp === 'frog') {
      const name = this._pickFile('frogcall', ['croak_0', 'croak_2', 'croak_3', 'ribbit_0', 'ribbit_1', 'ribbit_2']);
      this._play(pos, o, (out, t) => this._file(name, out, t, { rate: rr(1.1, 1.3), g: 0.5 }));
      this._cap('[Frog croaks]', pos);
    } else if (sp === 'komodo') { this._play(pos, o, (out, t) => synthHiss(this.ctx, out, t, sp, size)); this._cap('[Komodo hisses]', pos); }
    else if (sp === 'chameleon') { this._play(pos, o, (out, t) => synthHiss(this.ctx, out, t, sp, size)); this._cap('[Chameleon hisses]', pos); }
    else this._play(pos, o, (out, t) => synthDewlap(this.ctx, out, t));
  }
  splash(size = 0.3, pos) {
    if (!this.ready) return;
    const small = size < 0.3, big = size > 1;
    const name = this._pickFile('splash', small ? ['splash_1', 'splash_2', 'splash_5'] : big ? ['splash_0', 'splash_3', 'splash_4'] : ['splash_1', 'splash_3', 'splash_5', 'splash_2']);
    const rate = small ? rr(1.3, 1.6) : big ? rr(0.75, 0.9) : rr(1, 1.15), g = small ? 0.2 : big ? 0.7 : 0.4;
    const o = { ref: Math.max(1, size * 4), max: 60, hrtf: false, rev: 0.15, prio: 1 };
    this._play(pos, o, (out, t) => this._file(name, out, t, { rate, g }));
    if (small) this._play(pos, o, (out, t) => this._file('bubble_0', out, t + 0.08, { rate: rr(1.2, 1.6), g: 0.08 }));
    this._cap('[Splash]', pos);
  }

  // ------------------------------------------------------------------ public: wildlife
  animal(kind, pos, vol = 1) {
    if (!this.ready || !(kind in ANIMAL_SP)) return;
    const t = this.now();
    if (t - (this.lastKind[kind] ?? -9) < 0.3) return; // don't stack identical calls
    this.lastKind[kind] = t;
    const [ref, max] = ANIMAL_SP[kind];
    const o = { ref, max, hrtf: true, rev: 0.3, v: clamp(vol, 0, 2) };
    let dur = 0;
    if (kind === 'bird') dur = this._play(pos, o, (out, tt) => this._file(this._pickFile('bird', ['bird_0', 'bird_1', 'bird_2']), out, tt, { rate: rr(0.9, 1.15), g: 0.45 }));
    else if (kind === 'frog') dur = this._play(pos, o, (out, tt) => this._file(this._pickFile('afrog', ['croak_0', 'croak_1', 'croak_2', 'croak_3', 'ribbit_0', 'ribbit_1', 'ribbit_2', 'frog_s']), out, tt, { rate: rr(0.9, 1.2), g: 0.45 }));
    else dur = this._play(pos, o, (out, tt) => ANIMALS[kind](this.ctx, out, tt, 1));
    if (dur && ANIMAL_CAP[kind]) this._cap(ANIMAL_CAP[kind], pos);
  }

  // ------------------------------------------------------------------ public: UI / boundary
  ui(kind) {
    if (!this.ready) return;
    const t = this.now();
    if (kind === 'warn') { if (t - this.lastWarn < 0.8) return; this.lastWarn = t; this._cap('[Boundary warning]', null); }
    if (kind === 'shrink') { this.shrinkUntil = t + 10; this._cap('[Boundary shrinks]', null); this._mood(); }
    if (kind === 'join') this._cap('[Player joined]', null);
    this._play(null, { bus: this.ch.ui, rev: kind === 'shrink' || kind === 'win' || kind === 'lose' ? 0.5 : kind === 'warn' ? 0.12 : 0.05, prio: 1 },
      (out, tt) => synthUi(this.ctx, out, tt, kind));
  }

  // ------------------------------------------------------------------ helper for main.js
  handleEvents(cr, o = {}) {
    if (!this.ready || !cr || !cr.events || !cr.events.length) return;
    const sp = cr.id || cr.sp?.id, S = cr.S || SIZES[sp], pos = cr.pos, surf = o.swimming ? 'water' : (o.surface || 'leaves');
    for (const e of cr.events) {
      switch (e[0]) {
        case 'step': this.footstep(sp, S, surf, pos); break;
        case 'jump': this.jump(sp, S, pos); break;
        case 'land': this.land(sp, S, e[1] === 'water' ? 'water' : surf, pos, e[2] || 0.3); break;
        case 'tongue': this.tongue(sp, pos, S); break;
        case 'tongueHit': if (e[1]) this.slurp(pos, S); break;
        case 'bite': this.bite(sp, pos, S); break;
        case 'croak': case 'hiss': case 'display': this.call(sp, pos, S); break;
        case 'flick': this.flick(pos); break;
      }
    }
  }
}
