// audio.js — Base Brawl sound effects, 3D positional audio, loops, ambience and generative music.
//
// Recorded CC0 samples (web/sounds/) are used where they exist; everything else (explosions, rockets, lasers,
// flamethrower, jetpack, UI, music...) is synthesized with WebAudio from layered oscillators, filtered noise,
// Karplus-Strong strings and a procedurally generated convolution reverb.
//
// Every public method is a safe no-op before unlock() and never throws.

export const SOUND_NAMES = [
  'pistol', 'rifle', 'smg', 'shotgun', 'sniper', 'minigun', 'revolver', 'laser', 'plasma', 'railgun', 'paintball',
  'dart', 'bow', 'crossbow', 'rocket_launch', 'grenade_launch', 'grenade_throw', 'bounce', 'explosion_small',
  'explosion', 'explosion_big', 'nuke', 'flame_burst', 'zap', 'freeze', 'heal', 'shield', 'pickup', 'coin', 'gem',
  'chest_open', 'chest_epic', 'swing', 'hit_melee', 'hit_body', 'headshot', 'hit_wall', 'hit_metal', 'hurt', 'die',
  'footstep', 'jump', 'land', 'reload', 'empty', 'switch', 'beep', 'turret', 'click', 'ui', 'ui_back', 'countdown',
  'go', 'win', 'lose', 'core_hit', 'core_break', 'wall_break', 'splash', 'paint_splat', 'whistle', 'teleport',
  'alert', 'smoke', 'flashbang', 'water_gun', 'boing', 'magnet', 'buzz', 'impact', 'ricochet', 'whiz', 'shell',
];
export const LOOP_NAMES = ['flame', 'jetpack', 'fire', 'rocket_fly', 'minigun_spin', 'rain', 'wind', 'snow_wind', 'waves', 'crowd'];
export const MUSIC_THEMES = ['menu', 'nature', 'paintball', 'junkyard', 'town', 'canyon', 'winter', 'spring', 'summer', 'fall', 'victory', 'defeat'];

// ---- recorded samples: group -> file names ----
const SAMPLE_GROUPS = {
  gun_pistol: 4, gun_rifle: 2, gun_shotgun: 2, gun_far: 6, hit_punch: 10, hit_heavy: 5, bodyfall: 6, metal_hit: 5,
  metal_fall: 3, wood_break: 6, glass: 4, p_hurt: 5, p_death: 2, v_hurt_m: 10, v_die_m: 6, fire: 1, keys: 3, creak: 1,
  rummage: 4,
};
function sampleFiles() {
  const out = [];
  for (const g in SAMPLE_GROUPS) for (let i = 0; i < SAMPLE_GROUPS[g]; i++) out.push([g, `${g}_${i}.mp3`]);
  out.push(['coins', 'coins.mp3']);
  for (let i = 0; i < 5; i++) out.push(['step', `step${i}.wav`]);
  return out;
}

// ---- per-sound settings: cap = max simultaneous voices of that name, ref = panner refDistance, kind ----
const CONF = {
  pistol: { cap: 6, ref: 6, kind: 'gun' }, rifle: { cap: 6, ref: 7, kind: 'gun' }, smg: { cap: 6, ref: 6, kind: 'gun' },
  shotgun: { cap: 4, ref: 8, kind: 'gun' }, sniper: { cap: 3, ref: 12, kind: 'gun' }, minigun: { cap: 5, ref: 7, kind: 'gun' },
  revolver: { cap: 4, ref: 7, kind: 'gun' }, turret: { cap: 5, ref: 6, kind: 'gun' },
  explosion_small: { cap: 6, ref: 10, kind: 'boom' }, explosion: { cap: 6, ref: 14, kind: 'boom' },
  explosion_big: { cap: 4, ref: 22, kind: 'boom' }, nuke: { cap: 2, ref: 80, kind: 'boom' },
  core_break: { cap: 2, ref: 20, kind: 'boom' }, flashbang: { cap: 3, ref: 10, kind: 'boom' },
  rocket_launch: { cap: 4, ref: 8 }, grenade_launch: { cap: 4, ref: 6 }, railgun: { cap: 3, ref: 9 },
  footstep: { cap: 8, ref: 2 }, jump: { cap: 4, ref: 2 }, land: { cap: 4, ref: 2 }, hit_body: { cap: 6, ref: 3 },
  hit_wall: { cap: 6, ref: 3 }, hit_metal: { cap: 5, ref: 4 }, bounce: { cap: 4, ref: 3 }, whistle: { cap: 3, ref: 25 },
  alert: { cap: 1, ref: 20 }, hurt: { cap: 3, ref: 4 }, die: { cap: 4, ref: 5 }, coin: { cap: 4, ref: 3 },
  click: { cap: 4 }, ui: { cap: 3 }, ui_back: { cap: 3 }, buzz: { cap: 3, ref: 5 }, paint_splat: { cap: 6, ref: 3 },
  core_hit: { cap: 3, ref: 10 }, wall_break: { cap: 4, ref: 8 },
  impact: { cap: 8, ref: 3 }, ricochet: { cap: 3, ref: 5 }, whiz: { cap: 4, ref: 2 }, shell: { cap: 6, ref: 1.5 },
};
const DEFAULT_CONF = { cap: 5, ref: 4 };
const MAX_VOICES = 48;
const MAX_LOOPS = 20;

// ---- small helpers ----
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const E = 0.0001;

function env(param, t, a, peak, d, hold = 0) {
  param.setValueAtTime(E, t);
  param.linearRampToValueAtTime(Math.max(E, peak), t + Math.max(0.001, a));
  if (hold > 0) param.setValueAtTime(Math.max(E, peak), t + a + hold);
  param.exponentialRampToValueAtTime(E, t + a + hold + Math.max(0.005, d));
}

// ---- music definitions ----
const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10], MIX = [0, 2, 4, 5, 7, 9, 10];
const DOR = [0, 2, 3, 5, 7, 9, 10], HMIN = [0, 2, 3, 5, 7, 8, 11];
const THEMES = {
  menu: { bpm: 96, root: 50, scale: MIN, prog: [0, 5, 2, 6], pad: 0.55, lead: 'pluck', leadOct: 12, leadDen: 0.3,
    arp: '0.1.2.1.3.1.2.1.', arpInst: 'guitar', arpOct: 0, bassInst: 'saw', bass: 'r.......r...f...',
    kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', drumBase: 0.3, bassBase: 0.55 },
  nature: { bpm: 84, root: 55, scale: MAJ, prog: [0, 4, 5, 3], pad: 0.45, lead: 'flute', leadOct: 12, leadDen: 0.25,
    arp: '0.2.1.2.3.2.1.2.', arpInst: 'guitar', arpOct: -12, bassInst: 'sub', bass: 'r.......f.......',
    kick: 'x.......x.......', snare: '', hat: '', perc: '....x.......x...', percInst: 'rim', drumBase: 0.1, bassBase: 0.5 },
  paintball: { bpm: 120, root: 48, scale: MAJ, prog: [0, 5, 3, 4], pad: 0.3, lead: 'marimba', leadOct: 12, leadDen: 0.5,
    arp: '0...2...1...2...', arpInst: 'marimba', arpOct: 0, bassInst: 'pluckbass', bass: 'r..r..f.r..r.o..',
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', perc: '....x.......x..x', percInst: 'clap',
    drumBase: 0.45, bassBase: 0.6 },
  junkyard: { bpm: 104, root: 40, scale: DOR, prog: [0, 0, 5, 6], pad: 0.35, lead: 'pluck', leadOct: 12, leadDen: 0.28,
    arp: '', bassInst: 'dist', bass: 'r.r...r.r.r...f.', kick: 'x..x..x...x..x..', snare: '....x.......x...',
    hat: 'x.gxx.gxx.gxx.gx', perc: '..x.......x..x..', percInst: 'clank', drumBase: 0.35, bassBase: 0.55 },
  town: { bpm: 108, root: 53, scale: MAJ, prog: [0, 5, 1, 4], pad: 0.3, lead: 'bell', leadOct: 12, leadDen: 0.3,
    arp: '..c...c...c..c..', arpInst: 'epiano', arpOct: 0, bassInst: 'saw', bass: 'r...f...o...f...', swing: 0.14,
    kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', drumBase: 0.4, bassBase: 0.6 },
  canyon: { bpm: 88, root: 45, scale: HMIN, prog: [0, 0, 5, 4], pad: 0.4, lead: 'whistle', leadOct: 24, leadDen: 0.2,
    arp: '0..1..2..1..0...', arpInst: 'twang', arpOct: 12, bassInst: 'pluckbass', bass: 'r.....r.f.......',
    kick: 'x.......x.......', snare: '', hat: 'g...g...g...g...', perc: 'x.......x..x....', percInst: 'tom',
    drumBase: 0.3, bassBase: 0.55 },
  winter: { bpm: 96, root: 51, scale: MAJ, prog: [0, 5, 3, 4], pad: 0.5, lead: 'celesta', leadOct: 24, leadDen: 0.4,
    arp: '0.1.2.3.2.1.0.1.', arpInst: 'celesta', arpOct: 12, bassInst: 'sub', bass: 'r.......f.......',
    kick: 'x.......x.......', snare: '....x.......x...', hat: '', perc: 'x.x.x.x.x.x.x.x.', percInst: 'sleigh',
    drumBase: 0.22, bassBase: 0.5 },
  spring: { bpm: 104, root: 57, scale: MAJ, prog: [0, 3, 5, 4], pad: 0.35, lead: 'pluck', leadOct: 12, leadDen: 0.4,
    arp: '0.1.2.1.3.1.2.1.', arpInst: 'pluck', arpOct: 0, bassInst: 'pluckbass', bass: 'r.......f...r...',
    kick: 'x.......x.......', snare: '', hat: '..x...x...x...x.', perc: '....x.......x...', percInst: 'rim',
    drumBase: 0.2, bassBase: 0.5 },
  summer: { bpm: 116, root: 50, scale: MIX, prog: [0, 6, 3, 0], pad: 0.25, lead: 'steel', leadOct: 12, leadDen: 0.45,
    arp: '..c...c...c...c.', arpInst: 'guitar', arpOct: 0, bassInst: 'sub', bass: 'r..r..r.f..f..o.', swing: 0.1,
    kick: 'x.....x.x.......', snare: '....x.......x...', hat: '', perc: 'xgxgxgxgxgxgxgxg', percInst: 'shaker',
    drumBase: 0.5, bassBase: 0.65 },
  fall: { bpm: 80, root: 52, scale: MIN, prog: [0, 3, 6, 2], pad: 0.45, lead: 'guitar', leadOct: 12, leadDen: 0.2,
    arp: '0.2.3.2.1.2.3.2.', arpInst: 'guitar', arpOct: -12, bassInst: 'sub', bass: 'r.......f.......',
    kick: 'x.......x.......', snare: '', hat: '', perc: '....x.......x...', percInst: 'rim', drumBase: 0.15, bassBase: 0.5 },
};

// Ambience recipes: loop beds (with level) + random events (name, mean seconds between)
const AMBIENCE = {
  menu: { beds: [['wind', 0.35]], events: [] },
  nature: { beds: [['leaves', 0.6], ['wind', 0.25]], events: [['bird', 2.5], ['bird2', 6]] },
  paintball: { beds: [['wind', 0.3], ['crowd', 0.08]], events: [['bird', 7], ['far_pop', 9]] },
  junkyard: { beds: [['wind', 0.5]], events: [['creak', 9], ['clank', 7], ['fly', 12], ['crow', 18]] },
  town: { beds: [['traffic', 0.6], ['wind', 0.15]], events: [['car', 7], ['bird', 6], ['horn', 25], ['dog', 30]] },
  canyon: { beds: [['snow_wind', 0.35], ['wind', 0.4]], events: [['hawk', 16], ['pebbles', 10]] },
  winter: { beds: [['snow_wind', 0.6], ['wind', 0.4]], events: [['crow', 22], ['creak', 20]] },
  spring: { beds: [['leaves', 0.4], ['wind', 0.2]], events: [['bird', 1.6], ['bird2', 4], ['bee', 14]] },
  summer: { beds: [['waves', 0.8], ['wind', 0.2]], events: [['gull', 6], ['far_crowd', 18]] },
  beach: { beds: [['waves', 0.8], ['wind', 0.2]], events: [['gull', 6]] },
  fall: { beds: [['wind', 0.5], ['leaves', 0.5]], events: [['crow', 9], ['rustle', 5], ['bird2', 14]] },
};

export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.85, sfx: 0.9, music: 0.32 };
    this.buf = {};            // group -> AudioBuffer[]
    this.lastIdx = {};
    this.loaded = 0; this.total = 0; this.loading = false;
    this.voices = [];
    this.loops = new Map();
    this.lp = { x: 0, y: 0, z: 0 }; this.lf = { x: 0, y: 0, z: -1 };
    this._wantTheme = null; this._mus = null; this._oldMus = [];
    this._wantAmb = null; this._amb = null;
    this._intTarget = 0; this._int = 0;
    this._ks = new Map();
    this.errors = 0; this.lastError = null;
    this._timer = null;
  }

  // ------------------------------------------------------------------ setup
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC({ latencyHint: 'interactive' });
        this._build();
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      if (!this.loading) this._loadSamples();
      if (!this._timer) this._timer = setInterval(() => this._tick(), 25);
      if (this._wantTheme && !this._mus) this._startMusic(this._wantTheme);
      if (this._wantAmb && !this._amb) this._startAmb(this._wantAmb);
    } catch (e) { this._err(e); }
  }

  _err(e) { this.errors++; this.lastError = String(e && e.stack || e); }

  _build() {
    const c = this.ctx, sr = c.sampleRate;
    this.master = c.createGain(); this.master.gain.value = this.vol.master;
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -12; this.comp.knee.value = 8; this.comp.ratio.value = 5;
    this.comp.attack.value = 0.003; this.comp.release.value = 0.25;
    this.master.connect(this.comp); this.comp.connect(c.destination);
    this.analyser = c.createAnalyser(); this.analyser.fftSize = 2048; this.comp.connect(this.analyser);

    this.sfxBus = c.createGain(); this.sfxBus.gain.value = this.vol.sfx; this.sfxBus.connect(this.master);
    this.musicBus = c.createGain(); this.musicBus.gain.value = this.vol.music; this.musicBus.connect(this.master);
    this.ambBus = c.createGain(); this.ambBus.gain.value = 0.55; this.ambBus.connect(this.sfxBus);

    // noise buffers (2 s): white, pink, brown
    const n = sr * 2;
    const mk = () => c.createBuffer(1, n, sr);
    this.nb = { white: mk(), pink: mk(), brown: mk() };
    const w = this.nb.white.getChannelData(0), p = this.nb.pink.getChannelData(0), b = this.nb.brown.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const x = Math.random() * 2 - 1; w[i] = x;
      b0 = 0.99886 * b0 + x * 0.0555179; b1 = 0.99332 * b1 + x * 0.0750759; b2 = 0.969 * b2 + x * 0.153852;
      b3 = 0.8665 * b3 + x * 0.3104856; b4 = 0.55 * b4 + x * 0.5329522; b5 = -0.7616 * b5 - x * 0.016898;
      p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11; b6 = x * 0.115926;
      last = (last + 0.02 * x) / 1.02; b[i] = last * 3.5;
    }
    // crackle: sparse random clicks (fire, debris, ice, rain drops)
    this.nb.crackle = c.createBuffer(1, sr * 3, sr);
    const cr = this.nb.crackle.getChannelData(0);
    for (let k = 0; k < 900; k++) {
      const at = (Math.random() * (cr.length - 200)) | 0, amp = Math.pow(Math.random(), 2.5) * (Math.random() < 0.5 ? -1 : 1);
      const len = 8 + ((Math.random() * 60) | 0);
      for (let j = 0; j < len; j++) cr[at + j] += amp * Math.exp(-j / (len * 0.25)) * (Math.random() * 2 - 1);
    }
    // soft clip curve
    this.clipCurve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; this.clipCurve[i] = Math.tanh(x * 2.2) / Math.tanh(2.2); }
    this.distCurve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; this.distCurve[i] = Math.tanh(x * 6); }

    // procedural impulse response: early reflections + exponentially decaying filtered noise (stereo-decorrelated)
    const irLen = Math.floor(sr * 2.6), ir = c.createBuffer(2, irLen, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch); let lpz = 0;
      for (let i = 0; i < irLen; i++) {
        const tt = i / sr, decay = Math.exp(-tt * 2.6);
        const cut = 0.55 - 0.45 * Math.min(1, tt / 2); // darker as it decays
        lpz += cut * ((Math.random() * 2 - 1) - lpz);
        d[i] = lpz * decay * (tt < 0.012 ? tt / 0.012 : 1);
      }
      for (let k = 0; k < 14; k++) { // early reflections
        const at = Math.floor(sr * rnd(0.008, 0.09)); d[at] += rnd(-0.6, 0.6) * (1 - at / (sr * 0.1));
      }
    }
    this.sfxVerb = c.createConvolver(); this.sfxVerb.buffer = ir;
    this.verbIn = c.createGain(); this.verbIn.gain.value = 0.9;
    this.verbIn.connect(this.sfxVerb); this.sfxVerb.connect(this.sfxBus);
    // outdoor gunshot echo: a few dull slap-backs off terrain and tree lines, then a long thin rumble
    const eLen = Math.floor(sr * 3.2), eir = c.createBuffer(2, eLen, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = eir.getChannelData(ch);
      const taps = [[0.11, 0.5], [0.19, 0.35], [0.31, 0.42], [0.47, 0.26], [0.66, 0.3], [0.92, 0.16], [1.3, 0.1]];
      for (const [tt, a] of taps) {
        const at = Math.floor(sr * (tt + rnd(-0.025, 0.025))), L = Math.floor(sr * (0.006 + tt * 0.03));
        let z = 0; const k = 0.5 / (1 + tt * 3);     // later echoes are darker and more smeared
        for (let j = 0; j < L && at + j < eLen; j++) { z += k * ((Math.random() * 2 - 1) - z); d[at + j] += z * a * 2.2 * Math.exp(-j / (L * 0.35)); }
      }
      let lz = 0;
      for (let i = Math.floor(sr * 0.08); i < eLen; i++) { const tt = i / sr; lz += 0.08 * ((Math.random() * 2 - 1) - lz); d[i] += lz * 0.22 * Math.exp(-tt * 1.6) * Math.min(1, (tt - 0.08) * 6); }
    }
    this.echoIn = c.createGain(); this.echoIn.gain.value = 0.8;
    this.echoVerb = c.createConvolver(); this.echoVerb.buffer = eir;
    this.echoLP = c.createBiquadFilter(); this.echoLP.type = 'lowpass'; this.echoLP.frequency.value = 2600; this.echoLP.Q.value = 0.3;
    this.echoIn.connect(this.echoVerb); this.echoVerb.connect(this.echoLP); this.echoLP.connect(this.sfxBus);
    this.musVerb = c.createConvolver(); this.musVerb.buffer = ir;
    this.musVerbIn = c.createGain(); this.musVerbIn.gain.value = 0.6;
    this.musVerbIn.connect(this.musVerb); this.musVerb.connect(this.musicBus);
    this._applyListener();
  }

  _loadSamples() {
    this.loading = true;
    const files = sampleFiles(); this.total = files.length;
    for (const [g, f] of files) {
      let url;
      try { url = new URL('../sounds/' + f, import.meta.url).href; } catch (e) { url = 'sounds/' + f; }
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url); xhr.responseType = 'arraybuffer';
      xhr.onload = () => {
        if (!xhr.response || (xhr.status && xhr.status >= 400)) return;
        const done = (b) => { if (!b) return; (this.buf[g] || (this.buf[g] = [])).push(b); this.loaded++; };
        try {
          const pr = this.ctx.decodeAudioData(xhr.response, done, () => {});
          if (pr && pr.catch) pr.catch(() => {});
        } catch (e) { /* ignore */ }
      };
      xhr.onerror = () => {};
      try { xhr.send(); } catch (e) { /* ignore */ }
    }
  }

  setVolumes(v = {}) {
    try {
      for (const k of ['master', 'sfx', 'music']) if (typeof v[k] === 'number') this.vol[k] = clamp(v[k], 0, 1);
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
      this.sfxBus.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
      this.musicBus.gain.setTargetAtTime(this.vol.music, t, 0.05);
    } catch (e) { this._err(e); }
  }

  setListener(pos, fwd) {
    if (pos) { this.lp.x = +pos.x || 0; this.lp.y = +pos.y || 0; this.lp.z = +pos.z || 0; }
    if (fwd) { this.lf.x = +fwd.x || 0; this.lf.y = +fwd.y || 0; this.lf.z = +fwd.z || 0; }
    if (this.ctx) try { this._applyListener(); } catch (e) { this._err(e); }
  }

  _applyListener() {
    const L = this.ctx.listener, p = this.lp, f = this.lf;
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;
      L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z;
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else {
      L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0);
    }
  }

  _dist(pos) {
    const dx = pos.x - this.lp.x, dy = pos.y - this.lp.y, dz = pos.z - this.lp.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) || 0;
  }

  _makePanner(ref, hrtf) {
    const p = this.ctx.createPanner();
    p.panningModel = hrtf ? 'HRTF' : 'equalpower';
    p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1; p.maxDistance = 10000;
    return p;
  }
  _setPannerPos(p, pos) {
    if (p.positionX) { p.positionX.value = +pos.x || 0; p.positionY.value = +pos.y || 0; p.positionZ.value = +pos.z || 0; }
    else p.setPosition(+pos.x || 0, +pos.y || 0, +pos.z || 0);
  }
  _cutoff(d) { return clamp(19000 * Math.exp(-d / 55), 380, 19000); }

  // ------------------------------------------------------------------ one-shot playback
  play(name, pos = null, opts = {}) {
    if (!this.ctx || this.ctx.state === 'closed') return;
    try {
      opts = opts || {};
      let fn = this['_s_' + name];
      if (typeof fn !== 'function') { name = 'click'; fn = this._s_click; }
      const conf = CONF[name] || DEFAULT_CONF;
      const now = this.ctx.currentTime;
      this._purge(now);
      // per-name cap: steal oldest of the same name
      let same = 0, oldest = null;
      for (const v of this.voices) if (v.name === name && v.end > now) { same++; if (!oldest || v.start < oldest.start) oldest = v; }
      if (same >= conf.cap && oldest) this._kill(oldest, now);
      if (this.voices.length >= MAX_VOICES) {
        let o = this.voices[0];
        for (const v of this.voices) if (!v.dying && v.start < o.start) o = v;
        this._kill(o, now);
      }
      const d = pos ? this._dist(pos) : 0;
      const size = opts.size || 1;
      const ref = (conf.ref || 4) * (conf.kind === 'boom' ? Math.sqrt(size) : 1);
      const v = this._voice(name, pos, d, ref, (opts.vol == null ? 1 : opts.vol) * rnd(0.88, 1.04));
      v.rate = (opts.rate || 1) * rnd(0.95, 1.05);
      v.d = d; v.size = size; v.opts = opts; v.far = d / ref;
      let t = now + 0.005;
      if (pos && (conf.kind === 'gun' || conf.kind === 'boom') && d > 8) t += Math.min(0.6, d / 343); // speed of sound
      const dur = fn.call(this, v, t, opts) || 1;
      v.end = t + dur + 0.1;
    } catch (e) { this._err(e); }
  }

  _voice(name, pos, d, ref, vol) {
    const c = this.ctx;
    const v = { name, start: c.currentTime, end: c.currentTime + 2, dying: false, nodes: [] };
    v.in = c.createGain(); v.in.gain.value = vol;
    v.lp = c.createBiquadFilter(); v.lp.type = 'lowpass'; v.lp.Q.value = 0.4;
    v.lp.frequency.value = pos ? this._cutoff(d) : 20000;
    v.in.connect(v.lp);
    v.send = c.createGain();
    if (pos) {
      v.pan = this._makePanner(ref, this.voices.length < 20);
      this._setPannerPos(v.pan, pos);
      v.lp.connect(v.pan); v.pan.connect(this.sfxBus);
      v.send.gain.value = (0.1 + Math.min(0.55, d / 90)) * Math.sqrt(ref / (ref + d)) * 1.3;
    } else {
      v.lp.connect(this.sfxBus);
      v.send.gain.value = 0.08;
    }
    v.lp.connect(v.send); v.send.connect(this.verbIn);
    // guns and blasts also feed the outdoor echo, more of it the farther away they are
    const kind = (CONF[name] || DEFAULT_CONF).kind;
    if (kind === 'gun' || kind === 'boom') {
      v.echo = c.createGain(); v.echo.gain.value = (kind === 'boom' ? 0.45 : 0.3) + Math.min(0.5, d / 70);
      v.lp.connect(v.echo); v.echo.connect(this.echoIn);
    }
    this.voices.push(v);
    return v;
  }

  _kill(v, now) {
    if (v.dying) return;
    v.dying = true;
    try { v.in.gain.cancelScheduledValues(now); v.in.gain.setTargetAtTime(0, now, 0.015); } catch (e) { /* */ }
    v.end = now + 0.08;
  }

  _purge(now) {
    const vs = this.voices;
    for (let i = vs.length - 1; i >= 0; i--) {
      const v = vs[i];
      if (now > v.end + 0.2) {
        try { v.in.disconnect(); v.lp.disconnect(); v.send.disconnect(); if (v.pan) v.pan.disconnect(); if (v.echo) v.echo.disconnect(); } catch (e) { /* */ }
        vs.splice(i, 1);
      }
    }
  }

  // ------------------------------------------------------------------ synthesis primitives
  _osc(dest, t, o) {
    const c = this.ctx, s = c.createOscillator();
    s.type = o.type || 'sine';
    const f = Math.max(1, o.f);
    s.frequency.setValueAtTime(f, t);
    if (o.f2) s.frequency.exponentialRampToValueAtTime(Math.max(1, o.f2), t + (o.ft || o.d || 0.2));
    if (o.det) s.detune.value = o.det;
    let node = s;
    if (o.ftype) {
      const fl = c.createBiquadFilter(); fl.type = o.ftype; fl.frequency.value = o.ff || 1000; fl.Q.value = o.q || 0.7;
      s.connect(fl); node = fl;
    }
    const g = c.createGain();
    const a = o.a == null ? 0.003 : o.a, d = o.d == null ? 0.2 : o.d;
    env(g.gain, t, a, o.g == null ? 0.5 : o.g, d, o.hold || 0);
    node.connect(g); g.connect(dest);
    if (o.vib) { // vibrato / FM
      const l = c.createOscillator(), lg = c.createGain();
      l.type = o.vibType || 'sine'; l.frequency.value = o.vib; lg.gain.value = o.vibD || 5;
      if (o.vibD2 != null) { lg.gain.setValueAtTime(o.vibD, t); lg.gain.exponentialRampToValueAtTime(Math.max(0.01, o.vibD2), t + a + d); }
      l.connect(lg); lg.connect(s.frequency); l.start(t); l.stop(t + a + d + (o.hold || 0) + 0.05);
    }
    s.start(t); s.stop(t + a + d + (o.hold || 0) + 0.05);
    return s;
  }

  _noise(dest, t, o) {
    const c = this.ctx, s = c.createBufferSource();
    s.buffer = this.nb[o.buf || 'white']; s.loop = true;
    if (o.rate) s.playbackRate.value = o.rate;
    let node = s;
    if (o.type) {
      const fl = c.createBiquadFilter(); fl.type = o.type; fl.Q.value = o.q == null ? 0.7 : o.q;
      fl.frequency.setValueAtTime(Math.max(10, o.f), t);
      if (o.f2) fl.frequency.exponentialRampToValueAtTime(Math.max(10, o.f2), t + (o.ft || o.d || 0.2));
      if (o.f3) fl.frequency.exponentialRampToValueAtTime(Math.max(10, o.f3), t + (o.ft || 0.1) + (o.ft2 || 0.2));
      s.connect(fl); node = fl;
      if (o.type2) {
        const f2 = c.createBiquadFilter(); f2.type = o.type2; f2.frequency.value = o.ff2 || 1000; f2.Q.value = 0.7;
        fl.connect(f2); node = f2;
      }
    }
    const g = c.createGain();
    const a = o.a == null ? 0.002 : o.a, d = o.d == null ? 0.2 : o.d;
    env(g.gain, t, a, o.g == null ? 0.5 : o.g, d, o.hold || 0);
    node.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.8); s.stop(t + a + d + (o.hold || 0) + 0.05);
    return g;
  }

  // play a recorded sample from a group; returns duration or 0 if not loaded
  _smp(dest, t, group, o = {}) {
    const arr = this.buf[group];
    if (!arr || !arr.length) return 0;
    let i = (Math.random() * arr.length) | 0;
    if (arr.length > 1 && i === this.lastIdx[group]) i = (i + 1) % arr.length;
    this.lastIdx[group] = i;
    const b = arr[i], c = this.ctx, s = c.createBufferSource();
    s.buffer = b;
    const rate = (o.rate || 1) * rnd(0.97, 1.03);
    s.playbackRate.value = rate;
    let node = s;
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; node.connect(f); node = f; }
    if (o.hp) { const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = o.hp; node.connect(f); node = f; }
    const g = c.createGain();
    const gain = o.g == null ? 1 : o.g;
    const off = o.off || 0;
    let dur = (b.duration - off) / rate;
    if (o.dur && o.dur < dur) {
      dur = o.dur;
      g.gain.setValueAtTime(gain, t); g.gain.setValueAtTime(gain, t + dur * 0.7);
      g.gain.linearRampToValueAtTime(0, t + dur);
    } else g.gain.value = gain;
    node.connect(g); g.connect(dest);
    s.start(t, off); s.stop(t + dur + 0.02);
    return dur;
  }

  _shaper(dest, curve) {
    const ws = this.ctx.createWaveShaper(); ws.curve = curve || this.clipCurve; ws.connect(dest); return ws;
  }

  _clack(dest, t, f, g) { // small mechanical click
    this._noise(dest, t, { type: 'bandpass', f, q: 2.5, g, d: 0.035 });
    this._osc(dest, t, { type: 'triangle', f: f * 0.37, g: g * 0.4, d: 0.025 });
  }

  // synthesized gunshot (fallback + body layer)
  _gunSynth(dest, t, r, big, len) {
    const sh = this._shaper(dest);
    this._noise(sh, t, { type: 'lowpass', f: 9000 * r, f2: 900, ft: 0.08 * len, g: 0.9 * big, d: 0.14 * len });
    this._osc(sh, t, { f: 160 * r, f2: 45, ft: 0.12, g: 0.8 * big, d: 0.16 * len });
    this._noise(dest, t + 0.01, { buf: 'brown', type: 'lowpass', f: 500, g: 0.5 * big, a: 0.01, d: 0.6 * len });
  }

  _gun(v, t, group, o) {
    const r = v.rate;
    if (v.d > 60 && this.buf.gun_far) {
      return this._smp(v.in, t, 'gun_far', { rate: r * (o.farRate || 1), g: 1.3 * (o.farG || 1), dur: o.farDur || 2.5 }) || 1;
    }
    const dur = this._smp(v.in, t, group, { rate: r * (o.rate || 1), g: o.g || 1, dur: o.dur });
    if (!dur) { this._gunSynth(v.in, t, r * (o.rate || 1), o.big || 1, o.len || 1); return 0.8 * (o.len || 1); }
    // extra punch: low thump under the recording
    this._osc(v.in, t, { f: 120 * r, f2: 40, ft: 0.1, g: 0.35 * (o.big || 1), d: 0.14 });
    return dur;
  }

  // layered explosion
  _boom(v, t, size) {
    const r = v.rate, s = size, d = v.d;
    if (d > 110 || v.far > 7) { // distant: dull rumble and a far crack
      this._noise(v.in, t, { buf: 'brown', type: 'lowpass', f: 260, f2: 70, ft: 2 * s, g: 1.2 * Math.min(2, s), a: 0.05, d: 1.5 + 1.6 * s });
      this._osc(v.in, t, { f: 60 * r, f2: 25, ft: 0.6, g: 0.6, d: 0.8 * s });
      this._osc(v.in, t, { f: 42 * r, f2: 24, ft: 1.5 * s, g: 0.7 * Math.min(1.6, s), a: 0.04, d: 1.6 + s });
      if (this._smp(v.in, t, 'gun_far', { rate: 0.55 * r, g: 1.2 * Math.min(2, s), lp: 1200 })) { /* ok */ }
      return 2 + 1.6 * s;
    }
    const sh = this._shaper(v.in);
    // sub thump with pitch drop
    this._osc(sh, t, { f: (95 / Math.sqrt(s)) * r, f2: 26, ft: 0.35 * Math.sqrt(s), g: 1.1, a: 0.003, d: 0.45 + 0.35 * s });
    this._osc(sh, t, { type: 'triangle', f: 62 * r, f2: 30, ft: 0.5, g: 0.6, a: 0.005, d: 0.6 * s });
    // chest-thump sub-bass: clean (unclipped) low sine that rings on under the blast
    this._osc(v.in, t, { f: 52 * r, f2: 27, ft: 0.9 * Math.sqrt(s), g: 1.0 * Math.min(1.7, s), a: 0.006, d: 1.1 + 0.7 * s });
    this._osc(v.in, t + 0.01, { f: 34 * r, f2: 22, ft: 1.4 * s, g: 0.6 * Math.min(1.7, s), a: 0.03, d: 1.4 + 0.9 * s });
    // blast noise
    this._noise(sh, t, { type: 'lowpass', f: 7000 * r, f2: 260, ft: 0.4 * s, g: 1.2, a: 0.002, d: 0.5 * s + 0.2 });
    this._noise(sh, t, { type: 'bandpass', f: 1800 * r, q: 0.8, g: 0.6, d: 0.09 });
    // crackling debris
    this._noise(v.in, t + 0.04, { buf: 'crackle', type: 'bandpass', f: 2600, q: 0.6, g: 0.9 * Math.min(1.5, s), a: 0.02, d: 0.9 * s + 0.4, rate: rnd(0.8, 1.2) });
    // long rumble tail
    this._noise(v.in, t + 0.02, { buf: 'brown', type: 'lowpass', f: 320, f2: 70, ft: 2.5 * s, g: 1.0, a: 0.06, d: 1.8 + 1.6 * s });
    if (s >= 1) {
      const debris = Math.random() < 0.5 ? 'metal_fall' : 'wood_break';
      this._smp(v.in, t + rnd(0.25, 0.5), debris, { g: 0.25 * Math.min(2, s), lp: 3500, rate: rnd(0.8, 1) });
      this._smp(v.in, t + rnd(0.05, 0.2), 'gun_far', { rate: 0.5, g: 0.5 * s, lp: 900 });
    }
    return 1.2 + 1.8 * s;
  }

  // Karplus-Strong plucked string buffer (cached)
  _ksBuf(freq, bright, decay) {
    const key = ((freq * 4) | 0) + '_' + bright + '_' + decay;
    let b = this._ks.get(key);
    if (b) return b;
    const c = this.ctx, sr = c.sampleRate, len = Math.floor(sr * decay * 1.2);
    const N = Math.max(2, Math.round(sr / freq - 0.5));
    b = c.createBuffer(1, len, sr);
    const out = b.getChannelData(0), ring = new Float32Array(N);
    let prev = 0, mean = 0;
    for (let i = 0; i < N; i++) { prev += bright * ((Math.random() * 2 - 1) - prev); ring[i] = prev; mean += prev; }
    mean /= N; for (let i = 0; i < N; i++) ring[i] -= mean;
    const rho = Math.pow(0.001, N / (sr * decay)) * 1.0;
    let idx = 0, peak = 0;
    for (let i = 0; i < len; i++) {
      const a = ring[idx], nx = ring[idx + 1 === N ? 0 : idx + 1];
      out[i] = a; const aa = Math.abs(a); if (aa > peak) peak = aa;
      ring[idx] = rho * 0.5 * (a + nx) + (rho * 0.002) * (a - nx);
      idx = idx + 1 === N ? 0 : idx + 1;
    }
    if (peak > 0) for (let i = 0; i < len; i++) out[i] /= peak;
    if (this._ks.size > 160) this._ks.delete(this._ks.keys().next().value);
    this._ks.set(key, b);
    return b;
  }

  _string(dest, t, freq, g, bright, decay, lp) {
    const c = this.ctx, s = c.createBufferSource();
    s.buffer = this._ksBuf(freq, bright, decay);
    const gg = c.createGain(); gg.gain.value = g;
    let node = s;
    if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; s.connect(f); node = f; }
    node.connect(gg); gg.connect(dest);
    s.start(t); s.stop(t + s.buffer.duration);
    return gg;
  }

  _bell(dest, t, f, g, d, ratio = 3.5, idx = 2) {
    const c = this.ctx, car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), og = c.createGain();
    car.frequency.value = f; mod.frequency.value = f * ratio;
    mg.gain.setValueAtTime(f * idx, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + d);
    mod.connect(mg); mg.connect(car.frequency);
    env(og.gain, t, 0.002, g, d);
    car.connect(og); og.connect(dest);
    car.start(t); mod.start(t); car.stop(t + d + 0.05); mod.stop(t + d + 0.05);
  }

  // ------------------------------------------------------------------ SFX: guns
  _s_pistol(v, t) { return this._gun(v, t, 'gun_pistol', { big: 0.8 }); }
  _s_rifle(v, t) { return this._gun(v, t, 'gun_rifle', { big: 1, dur: 1.4 }); }
  _s_smg(v, t) { return this._gun(v, t, 'gun_pistol', { rate: 1.15, g: 0.75, dur: 0.6, big: 0.6, len: 0.6, farRate: 1.2, farG: 0.6, farDur: 1 }); }
  _s_shotgun(v, t) {
    const d = this._gun(v, t, 'gun_shotgun', { big: 1.4, len: 1.4 });
    if (v.d < 60) this._noise(v.in, t, { buf: 'brown', type: 'lowpass', f: 300, g: 0.6, d: 0.4 });
    return d;
  }
  _s_sniper(v, t) {
    const d = this._gun(v, t, 'gun_rifle', { rate: 0.78, big: 1.6, len: 1.8 });
    if (v.d < 60) {
      this._noise(v.in, t, { type: 'highpass', f: 2500, g: 0.5, d: 0.05 }); // supersonic crack
      this._noise(v.in, t + 0.01, { buf: 'brown', type: 'lowpass', f: 400, f2: 90, ft: 1.5, g: 0.8, d: 1.6 });
      this._clack(v.in, t + 0.55, 1900, 0.2); this._clack(v.in, t + 0.72, 1300, 0.25);
    }
    return Math.max(d, 1.8);
  }
  _s_minigun(v, t) { return this._gun(v, t, 'gun_rifle', { rate: 1.3, g: 0.55, dur: 0.22, big: 0.5, len: 0.4, farRate: 1.3, farG: 0.4, farDur: 0.6 }); }
  _s_revolver(v, t) {
    const d = this._gun(v, t, 'gun_pistol', { rate: 0.82, big: 1.3, len: 1.3 });
    if (v.d < 60) this._noise(v.in, t, { buf: 'brown', type: 'lowpass', f: 600, g: 0.5, d: 0.5 });
    return d;
  }
  _s_turret(v, t) {
    this._osc(v.in, t, { type: 'sawtooth', f: 220, f2: 330, ft: 0.15, g: 0.05, d: 0.18, ftype: 'lowpass', ff: 900 });
    return Math.max(0.3, this._gun(v, t + 0.02, 'gun_rifle', { rate: 1.2, g: 0.6, dur: 0.4, big: 0.6, len: 0.6 }));
  }

  // energy weapons
  _s_laser(v, t) {
    const r = v.rate;
    this._osc(v.in, t, { type: 'square', f: 2400 * r, f2: 160, ft: 0.17, g: 0.18, d: 0.2, ftype: 'lowpass', ff: 3500, vib: 70, vibD: 400, vibD2: 10 });
    this._osc(v.in, t, { type: 'sine', f: 1200 * r, f2: 90, ft: 0.2, g: 0.35, d: 0.22 });
    this._noise(v.in, t, { type: 'highpass', f: 5000, g: 0.12, d: 0.05 });
    return 0.3;
  }
  _s_plasma(v, t) {
    const r = v.rate;
    this._osc(v.in, t, { type: 'sawtooth', f: 900 * r, f2: 110, ft: 0.3, g: 0.22, d: 0.35, ftype: 'lowpass', ff: 2200, q: 6, vib: 35, vibD: 120 });
    this._osc(v.in, t, { f: 180 * r, f2: 50, ft: 0.25, g: 0.6, d: 0.3 });
    this._noise(v.in, t, { type: 'bandpass', f: 600, f2: 3000, ft: 0.25, q: 1.5, g: 0.35, d: 0.32 });
    return 0.45;
  }
  _s_railgun(v, t) {
    const r = v.rate;
    this._osc(v.in, t, { f: 300 * r, f2: 3600, ft: 0.22, g: 0.12, a: 0.18, d: 0.05 });
    const t2 = t + 0.22;
    const sh = this._shaper(v.in);
    this._noise(sh, t2, { type: 'highpass', f: 1200, g: 0.9, d: 0.12 });
    this._osc(sh, t2, { f: 140, f2: 35, ft: 0.25, g: 0.9, d: 0.35 });
    this._osc(v.in, t2, { f: 1800 * r, g: 0.12, d: 1.0 }); this._osc(v.in, t2, { f: 2710 * r, g: 0.08, d: 0.8 });
    this._noise(v.in, t2, { type: 'bandpass', f: 4000, f2: 600, ft: 0.6, q: 2, g: 0.3, d: 0.7 });
    return 1.3;
  }
  _s_paintball(v, t) {
    const r = v.rate;
    this._noise(v.in, t, { type: 'bandpass', f: 1300 * r, q: 1.2, g: 0.8, d: 0.04 });
    this._osc(v.in, t, { f: 210 * r, f2: 80, ft: 0.06, g: 0.6, d: 0.07 });
    this._noise(v.in, t + 0.01, { type: 'highpass', f: 3000, g: 0.25, a: 0.01, d: 0.18 });
    return 0.3;
  }
  _s_dart(v, t) {
    this._noise(v.in, t, { type: 'bandpass', f: 1500, q: 1, g: 0.6, d: 0.06 });
    this._osc(v.in, t, { f: 3100 * v.rate, f2: 2500, ft: 0.12, g: 0.05, d: 0.12 });
    return 0.25;
  }
  _s_bow(v, t) {
    this._string(v.in, t, 98 * v.rate, 0.6, 0.7, 0.5, 2200);
    this._osc(v.in, t, { f: 160, f2: 70, ft: 0.05, g: 0.4, d: 0.06 });
    this._noise(v.in, t + 0.02, { type: 'bandpass', f: 1200, f2: 500, ft: 0.3, q: 1.5, g: 0.35, a: 0.03, d: 0.3 });
    return 0.7;
  }
  _s_crossbow(v, t) {
    this._clack(v.in, t, 2200, 0.4);
    this._string(v.in, t, 150 * v.rate, 0.6, 0.6, 0.4, 2500);
    this._osc(v.in, t, { f: 220, f2: 70, ft: 0.08, g: 0.7, d: 0.1 });
    this._noise(v.in, t + 0.02, { type: 'bandpass', f: 1600, f2: 600, ft: 0.25, q: 1.5, g: 0.3, a: 0.02, d: 0.25 });
    return 0.6;
  }

  // launchers / throwables
  _s_rocket_launch(v, t) {
    const sh = this._shaper(v.in);
    this._noise(sh, t, { type: 'lowpass', f: 4000, f2: 700, ft: 0.4, g: 1.0, d: 0.5 });
    this._osc(sh, t, { f: 100 * v.rate, f2: 38, ft: 0.25, g: 0.9, d: 0.3 });
    this._noise(v.in, t + 0.05, { type: 'bandpass', f: 500, f2: 2400, ft: 0.8, q: 1.2, g: 0.5, a: 0.08, d: 0.8 });
    this._noise(v.in, t + 0.05, { buf: 'crackle', type: 'highpass', f: 1500, g: 0.5, a: 0.05, d: 0.7 });
    return 1.2;
  }
  _s_grenade_launch(v, t) {
    this._osc(v.in, t, { f: 150 * v.rate, f2: 55, ft: 0.12, g: 0.9, d: 0.16 });
    this._noise(v.in, t, { type: 'bandpass', f: 260, q: 4, g: 1.0, d: 0.18 });
    this._noise(v.in, t, { type: 'lowpass', f: 1500, g: 0.4, d: 0.06 });
    this._clack(v.in, t + 0.25, 1500, 0.15);
    return 0.5;
  }
  _s_grenade_throw(v, t) {
    this._osc(v.in, t, { f: 3300, g: 0.07, d: 0.25 }); this._osc(v.in, t, { f: 4950, g: 0.03, d: 0.15 }); // pin ping
    this._noise(v.in, t + 0.08, { type: 'bandpass', f: 900, f2: 300, ft: 0.25, q: 1.3, g: 0.45, a: 0.04, d: 0.25 });
    return 0.5;
  }
  _s_bounce(v, t) {
    if (!this._smp(v.in, t, 'metal_hit', { rate: 1.7 * v.rate, g: 0.3, dur: 0.25, hp: 400 })) {
      this._osc(v.in, t, { f: 1400 * v.rate, g: 0.15, d: 0.12 }); this._osc(v.in, t, { f: 2380 * v.rate, g: 0.08, d: 0.08 });
    }
    this._osc(v.in, t, { f: 180, f2: 90, ft: 0.05, g: 0.3, d: 0.06 });
    return 0.35;
  }

  // explosions
  _s_explosion_small(v, t) { return this._boom(v, t, 0.55 * v.size); }
  _s_explosion(v, t) { return this._boom(v, t, 1.0 * v.size); }
  _s_explosion_big(v, t) { return this._boom(v, t, 1.8 * v.size); }
  _s_nuke(v, t) {
    const s = 3.5 * v.size;
    const d = this._boom(v, t, s);
    // rising roar + long rolling thunder
    this._noise(v.in, t + 0.3, { buf: 'brown', type: 'lowpass', f: 150, f2: 600, ft: 2, g: 1.2, a: 1.5, d: 6 });
    this._noise(v.in, t + 0.5, { buf: 'pink', type: 'lowpass', f: 900, f2: 200, ft: 6, g: 0.4, a: 1.2, d: 6 });
    this._osc(v.in, t, { f: 38, f2: 22, ft: 4, g: 0.6, a: 0.2, d: 6 });
    return Math.max(d, 8);
  }
  _s_flame_burst(v, t) {
    this._noise(v.in, t, { type: 'bandpass', f: 400, f2: 1600, ft: 0.15, q: 0.6, g: 0.8, a: 0.03, d: 0.55 });
    this._noise(v.in, t, { buf: 'brown', type: 'lowpass', f: 500, g: 0.9, a: 0.02, d: 0.6 });
    this._noise(v.in, t + 0.05, { buf: 'crackle', type: 'highpass', f: 1200, g: 0.4, d: 0.6 });
    this._smp(v.in, t, 'fire', { g: 0.6, dur: 0.8, off: rnd(0, 1.5) });
    return 0.9;
  }

  // abilities / magic
  _s_zap(v, t) {
    const c = this.ctx, s = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    s.type = 'sawtooth'; f.type = 'highpass'; f.frequency.value = 500;
    for (let i = 0; i < 24; i++) s.frequency.setValueAtTime(rnd(50, 260) * v.rate, t + i * 0.015);
    env(g.gain, t, 0.002, 0.3, 0.35);
    s.connect(f); f.connect(g); g.connect(v.in); s.start(t); s.stop(t + 0.4);
    this._noise(v.in, t, { buf: 'crackle', type: 'highpass', f: 2500, g: 1.0, d: 0.35, rate: 2 });
    this._noise(v.in, t, { type: 'bandpass', f: 5000, q: 3, g: 0.2, d: 0.1 });
    return 0.45;
  }
  _s_freeze(v, t) {
    this._noise(v.in, t, { buf: 'crackle', type: 'highpass', f: 3500, g: 0.8, a: 0.01, d: 0.6, rate: 1.5 });
    this._noise(v.in, t, { type: 'highpass', f: 6000, g: 0.15, a: 0.05, d: 0.6 });
    this._smp(v.in, t + 0.05, 'glass', { rate: 1.4, g: 0.25, dur: 0.6 });
    for (const [f, g, dt] of [[2093, 0.06, 0], [2637, 0.05, 0.06], [3136, 0.04, 0.12], [4186, 0.03, 0.18]])
      this._osc(v.in, t + dt, { f: f * v.rate, g, d: 0.9 });
    return 1.1;
  }
  _s_heal(v, t) {
    const notes = [72, 76, 79, 84, 88];
    notes.forEach((m, i) => {
      this._osc(v.in, t + i * 0.07, { type: 'triangle', f: mtof(m) * v.rate, g: 0.09, a: 0.01, d: 0.7, vib: 5, vibD: 3 });
      this._osc(v.in, t + i * 0.07, { f: mtof(m) * 2.003 * v.rate, g: 0.03, d: 0.5 });
    });
    this._noise(v.in, t, { type: 'highpass', f: 4000, g: 0.08, a: 0.2, d: 0.6 });
    return 1.2;
  }
  _s_shield(v, t) {
    this._osc(v.in, t, { type: 'sawtooth', f: 110 * v.rate, g: 0.15, a: 0.05, d: 0.7, ftype: 'lowpass', ff: 1200, q: 8 });
    this._osc(v.in, t, { type: 'sawtooth', f: 165 * v.rate, g: 0.1, a: 0.05, d: 0.7, ftype: 'lowpass', ff: 1500, q: 8 });
    this._noise(v.in, t, { type: 'bandpass', f: 300, f2: 3000, ft: 0.3, f3: 800, ft2: 0.4, q: 3, g: 0.35, a: 0.05, d: 0.7 });
    this._osc(v.in, t, { f: 880 * v.rate, g: 0.05, a: 0.1, d: 0.6, vib: 7, vibD: 15 });
    return 0.9;
  }
  _s_teleport(v, t) {
    this._osc(v.in, t, { type: 'sawtooth', f: 150, f2: 2400, ft: 0.4, g: 0.12, a: 0.25, d: 0.25, ftype: 'bandpass', ff: 1500, q: 3 });
    this._noise(v.in, t, { type: 'bandpass', f: 200, f2: 6000, ft: 0.45, q: 4, g: 0.4, a: 0.35, d: 0.2 });
    [1047, 1319, 1568, 2093].forEach((f, i) => this._osc(v.in, t + 0.3 + i * 0.04, { f: f * v.rate, g: 0.05, d: 0.6 }));
    this._osc(v.in, t + 0.4, { f: 90, f2: 40, ft: 0.2, g: 0.5, d: 0.25 });
    return 1.1;
  }
  _s_magnet(v, t) {
    this._osc(v.in, t, { f: 110 * v.rate, f2: 160, ft: 1, g: 0.3, a: 0.1, d: 0.9, vib: 6, vibD: 4 });
    this._osc(v.in, t, { type: 'sawtooth', f: 55 * v.rate, g: 0.12, a: 0.1, d: 0.9, ftype: 'lowpass', ff: 400 });
    this._osc(v.in, t, { f: 220 * v.rate, f2: 330, ft: 1, g: 0.08, a: 0.1, d: 0.9 });
    return 1.1;
  }
  _s_smoke(v, t) {
    this._osc(v.in, t, { f: 140, f2: 60, ft: 0.08, g: 0.5, d: 0.1 });
    this._noise(v.in, t + 0.03, { type: 'highpass', f: 1500, g: 0.4, a: 0.1, d: 2.2, hold: 0.4 });
    this._noise(v.in, t + 0.03, { type: 'bandpass', f: 3000, f2: 1200, ft: 2.5, q: 0.8, g: 0.25, a: 0.2, d: 2.2 });
    return 3;
  }
  _s_flashbang(v, t) {
    const d = this._boom(v, t, 0.6);
    this._noise(v.in, t, { type: 'highpass', f: 2000, g: 1.0, d: 0.15 });
    if (v.d < 18) { // tinnitus ring (in the head: 2D)
      const g = this.ctx.createGain(); g.gain.value = 0.12 * (1 - v.d / 18); g.connect(this.sfxBus);
      this._osc(g, t + 0.05, { f: 3800 + rnd(-200, 200), g: 0.6, a: 0.05, d: 3.5 });
      setTimeout(() => { try { g.disconnect(); } catch (e) { /* */ } }, 4500);
    }
    return Math.max(d, 1.5);
  }

  // pickups / ui
  _s_pickup(v, t) {
    this._osc(v.in, t, { type: 'triangle', f: 880 * v.rate, g: 0.18, d: 0.1 });
    this._osc(v.in, t + 0.07, { type: 'triangle', f: 1320 * v.rate, g: 0.18, d: 0.25 });
    this._clack(v.in, t, 2500, 0.1);
    return 0.4;
  }
  _s_coin(v, t) {
    const r = v.rate;
    this._smp(v.in, t, 'coins', { g: 0.3, dur: 0.35, off: rnd(0, 1) });
    this._osc(v.in, t, { f: 1975 * r, g: 0.08, d: 0.5 }); this._osc(v.in, t, { f: 5280 * r, g: 0.04, d: 0.25 });
    this._osc(v.in, t + 0.07, { f: 2637 * r, g: 0.08, d: 0.6 }); this._osc(v.in, t + 0.07, { f: 7100 * r, g: 0.02, d: 0.2 });
    return 0.8;
  }
  _s_gem(v, t) {
    [84, 88, 91, 96].forEach((m, i) => this._bell(v.in, t + i * 0.06, mtof(m) * v.rate, 0.07, 0.9, 3.01, 1.2));
    this._noise(v.in, t, { buf: 'crackle', type: 'highpass', f: 6000, g: 0.4, d: 0.5 });
    return 1.2;
  }
  _s_chest_open(v, t) {
    if (!this._smp(v.in, t, 'creak', { g: 0.6, dur: 0.9, rate: rnd(1, 1.2) })) {
      const c = this.ctx, s = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      s.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 3;
      for (let i = 0; i < 30; i++) s.frequency.setValueAtTime(rnd(70, 110), t + i * 0.025);
      env(g.gain, t, 0.05, 0.3, 0.7); s.connect(f); f.connect(g); g.connect(v.in); s.start(t); s.stop(t + 0.8);
    }
    this._smp(v.in, t + 0.5, 'rummage', { g: 0.5, dur: 0.6 });
    this._osc(v.in, t + 0.75, { f: 120, f2: 70, ft: 0.08, g: 0.5, d: 0.12 });
    return 1.3;
  }
  _s_chest_epic(v, t) {
    this._s_chest_open(v, t);
    const t2 = t + 0.7;
    this._noise(v.in, t2 - 0.4, { type: 'bandpass', f: 300, f2: 5000, ft: 0.45, q: 2, g: 0.3, a: 0.4, d: 0.1 });
    for (const m of [60, 64, 67, 72, 76]) { // choir-ish pad
      this._osc(v.in, t2, { type: 'sawtooth', f: mtof(m), g: 0.04, a: 0.15, d: 1.6, ftype: 'bandpass', ff: 900, q: 1.5, vib: 5, vibD: 2 });
      this._osc(v.in, t2, { type: 'sawtooth', f: mtof(m) * 1.005, g: 0.03, a: 0.15, d: 1.6, ftype: 'lowpass', ff: 2200 });
    }
    [84, 88, 91, 96, 100].forEach((m, i) => this._bell(v.in, t2 + i * 0.08, mtof(m), 0.06, 1.2, 3.01, 1));
    this._osc(v.in, t2, { f: 80, f2: 40, ft: 0.3, g: 0.6, d: 0.4 });
    return 2.6;
  }
  _s_click(v, t) {
    this._noise(v.in, t, { type: 'highpass', f: 3000, g: 0.25, d: 0.012 });
    this._osc(v.in, t, { f: 1900 * v.rate, g: 0.1, d: 0.03 });
    return 0.1;
  }
  _s_ui(v, t) {
    this._string(v.in, t, 784 * v.rate, 0.25, 0.6, 0.5);
    this._osc(v.in, t, { f: 1568 * v.rate, g: 0.06, d: 0.12 });
    return 0.5;
  }
  _s_ui_back(v, t) {
    this._string(v.in, t, 587 * v.rate, 0.22, 0.5, 0.4);
    this._string(v.in, t + 0.06, 440 * v.rate, 0.2, 0.5, 0.4);
    return 0.5;
  }
  _s_beep(v, t) { this._osc(v.in, t, { f: 1500, g: 0.2, a: 0.004, d: 0.09, hold: 0.04 }); return 0.2; }
  _s_countdown(v, t) {
    this._osc(v.in, t, { f: 880, g: 0.25, d: 0.3, hold: 0.08 });
    this._osc(v.in, t, { type: 'square', f: 880, g: 0.05, d: 0.2, ftype: 'lowpass', ff: 2000 });
    return 0.5;
  }
  _s_go(v, t) {
    for (const f of [1047, 1319, 1568]) {
      this._osc(v.in, t, { f, g: 0.15, d: 0.7, hold: 0.15 });
      this._osc(v.in, t, { type: 'sawtooth', f, g: 0.04, d: 0.5, ftype: 'lowpass', ff: 3000 });
    }
    this._osc(v.in, t, { f: 100, f2: 45, ft: 0.15, g: 0.6, d: 0.2 });
    return 1;
  }
  _s_win(v, t) {
    [60, 64, 67, 72].forEach((m, i) => this._brass(v.in, t + i * 0.12, mtof(m), 0.12, 0.25));
    [60, 64, 67, 72, 76].forEach((m) => this._brass(v.in, t + 0.5, mtof(m), 0.1, 1.2));
    [84, 88, 91].forEach((m, i) => this._bell(v.in, t + 0.5 + i * 0.05, mtof(m), 0.05, 1.2, 3.01, 1));
    return 2;
  }
  _s_lose(v, t) {
    [67, 63, 60, 55].forEach((m, i) => this._osc(v.in, t + i * 0.28, { type: 'triangle', f: mtof(m), g: 0.2, a: 0.02, d: 0.5, vib: 5, vibD: 4 }));
    this._osc(v.in, t + 1.1, { type: 'sawtooth', f: mtof(43), g: 0.06, a: 0.1, d: 1.2, ftype: 'lowpass', ff: 500 });
    return 2.4;
  }
  _s_alert(v, t) {
    for (let i = 0; i < 3; i++) {
      this._osc(v.in, t + i * 0.5, { type: 'sawtooth', f: 700, g: 0.1, a: 0.01, d: 0.22, ftype: 'lowpass', ff: 2000 });
      this._osc(v.in, t + i * 0.5 + 0.25, { type: 'sawtooth', f: 950, g: 0.1, a: 0.01, d: 0.22, ftype: 'lowpass', ff: 2000 });
    }
    return 1.6;
  }

  // melee / impacts
  _s_swing(v, t) {
    this._noise(v.in, t, { type: 'bandpass', f: 350 * v.rate, f2: 1700 * v.rate, ft: 0.1, f3: 400, ft2: 0.15, q: 1.6, g: 0.55, a: 0.06, d: 0.18 });
    return 0.35;
  }
  _s_hit_melee(v, t) {
    if (!this._smp(v.in, t, 'hit_punch', { rate: v.rate, g: 0.9 })) this._noise(v.in, t, { type: 'lowpass', f: 1500, g: 0.8, d: 0.1 });
    this._osc(v.in, t, { f: 110, f2: 50, ft: 0.08, g: 0.6, d: 0.12 });
    return 0.6;
  }
  _s_hit_body(v, t) {
    if (!this._smp(v.in, t, 'hit_punch', { rate: v.rate * 1.1, g: 0.55, lp: 2600, dur: 0.3 })) this._noise(v.in, t, { type: 'lowpass', f: 1200, g: 0.6, d: 0.08 });
    this._noise(v.in, t, { type: 'lowpass', f: 700, g: 0.4, d: 0.07 });
    return 0.4;
  }
  _s_headshot(v, t) {
    this._smp(v.in, t, 'hit_heavy', { rate: v.rate * 1.1, g: 0.7, dur: 0.5 });
    this._osc(v.in, t, { f: 2450, g: 0.12, d: 0.35 }); this._osc(v.in, t, { f: 3690, g: 0.06, d: 0.25 });
    this._noise(v.in, t, { buf: 'crackle', type: 'bandpass', f: 1800, g: 0.6, d: 0.15, rate: 2 });
    return 0.6;
  }
  _s_hit_wall(v, t) {
    this._noise(v.in, t, { type: 'bandpass', f: 2400 * v.rate, q: 1, g: 0.5, d: 0.05 });
    this._osc(v.in, t, { f: 170 * v.rate, f2: 80, ft: 0.06, g: 0.35, d: 0.08 });
    this._noise(v.in, t + 0.02, { buf: 'crackle', type: 'highpass', f: 1500, g: 0.4, d: 0.25, rate: 1.5 });
    return 0.35;
  }
  _s_hit_metal(v, t) {
    if (!this._smp(v.in, t, 'metal_hit', { rate: v.rate * rnd(1, 1.4), g: 0.6, dur: 0.8 })) {
      for (const [f, g] of [[820, 0.12], [1370, 0.08], [2290, 0.05], [3410, 0.03]]) this._osc(v.in, t, { f: f * v.rate, g, d: 0.6 });
    }
    this._noise(v.in, t, { type: 'highpass', f: 3000, g: 0.3, d: 0.02 });
    return 0.8;
  }
  _s_wall_break(v, t) {
    if (!this._smp(v.in, t, 'wood_break', { rate: v.rate, g: 0.9 })) this._noise(v.in, t, { type: 'lowpass', f: 2500, f2: 400, g: 0.8, d: 0.5 });
    this._noise(v.in, t + 0.05, { buf: 'crackle', type: 'bandpass', f: 1800, g: 0.7, a: 0.02, d: 0.8 });
    this._noise(v.in, t, { buf: 'brown', type: 'lowpass', f: 300, g: 0.6, d: 0.9 });
    this._osc(v.in, t, { f: 90, f2: 40, ft: 0.15, g: 0.6, d: 0.2 });
    return 1.3;
  }
  _s_core_hit(v, t) {
    this._osc(v.in, t, { f: 58, f2: 45, ft: 0.4, g: 0.7, d: 0.6 });
    for (const [f, g] of [[440, 0.08], [697, 0.06], [1123, 0.04], [1760, 0.03]]) this._osc(v.in, t, { f: f * v.rate, g, d: 0.9, vib: 9, vibD: 6 });
    this._noise(v.in, t, { buf: 'crackle', type: 'highpass', f: 2000, g: 0.7, d: 0.3, rate: 2 });
    this._osc(v.in, t, { type: 'sawtooth', f: 140, g: 0.08, d: 0.3, ftype: 'lowpass', ff: 900, q: 6 });
    return 1.1;
  }
  _s_core_break(v, t) {
    const d = this._boom(v, t, 1.6);
    this._smp(v.in, t + 0.05, 'glass', { g: 0.8 }); this._smp(v.in, t + 0.2, 'glass', { g: 0.6, rate: 0.8 });
    this._osc(v.in, t, { type: 'sawtooth', f: 900, f2: 35, ft: 2.2, g: 0.15, a: 0.01, d: 2.3, ftype: 'lowpass', ff: 2500, q: 4 });
    this._osc(v.in, t, { f: 440, f2: 30, ft: 2, g: 0.15, d: 2.2 });
    return Math.max(d, 3);
  }

  // body / movement
  _s_hurt(v, t) {
    const g = v.pan ? 'v_hurt_m' : 'p_hurt';
    if (!this._smp(v.in, t, g, { rate: v.rate, g: 0.8 }) && !this._smp(v.in, t, 'v_hurt_m', { g: 0.8 }))
      this._osc(v.in, t, { type: 'sawtooth', f: 220, f2: 150, ft: 0.25, g: 0.15, d: 0.3, ftype: 'bandpass', ff: 800, q: 2 });
    return 1;
  }
  _s_die(v, t) {
    const g = v.pan ? 'v_die_m' : 'p_death';
    let d = this._smp(v.in, t, g, { rate: v.rate, g: 0.85 }) || this._smp(v.in, t, 'v_die_m', { g: 0.85 });
    if (!d) this._osc(v.in, t, { type: 'sawtooth', f: 260, f2: 90, ft: 0.7, g: 0.15, d: 0.8, ftype: 'bandpass', ff: 700, q: 2 });
    const tf = t + Math.min(0.9, (d || 0.6) * 0.6);
    if (!this._smp(v.in, tf, 'bodyfall', { g: 0.8 })) this._osc(v.in, tf, { f: 90, f2: 40, ft: 0.15, g: 0.6, d: 0.2 });
    return Math.max(1.6, d || 0);
  }
  _s_footstep(v, t, o) {
    const s = o.surface || 'dirt', r = v.rate;
    const step = (opt) => this._smp(v.in, t, 'step', opt);
    switch (s) {
      case 'grass':
        step({ g: 0.55, lp: 2500, rate: r * 0.9 });
        this._noise(v.in, t, { type: 'highpass', f: 2500, g: 0.12, a: 0.01, d: 0.12 });
        break;
      case 'sand':
        step({ g: 0.3, lp: 900, rate: r * 0.8 });
        this._noise(v.in, t, { type: 'bandpass', f: 1400, q: 0.8, g: 0.25, a: 0.02, d: 0.15 });
        break;
      case 'snow':
        step({ g: 0.35, lp: 800, rate: r * 0.8 });
        this._noise(v.in, t, { buf: 'crackle', type: 'bandpass', f: 1800, q: 0.7, g: 1.2, a: 0.01, d: 0.2, rate: 1.5 });
        this._noise(v.in, t, { type: 'bandpass', f: 1200, g: 0.1, a: 0.02, d: 0.15 });
        break;
      case 'wood':
        step({ g: 0.7, rate: r * 0.85 });
        this._noise(v.in, t, { type: 'bandpass', f: 280, q: 5, g: 0.6, d: 0.12 });
        break;
      case 'metal':
        step({ g: 0.6, rate: r * 1.05 });
        for (const [f, g] of [[620, 0.04], [1130, 0.03], [1790, 0.02]]) this._osc(v.in, t, { f: f * r, g, d: 0.18 });
        break;
      case 'stone':
        step({ g: 0.7, hp: 250, rate: r * 1.1 });
        this._noise(v.in, t, { type: 'highpass', f: 3500, g: 0.06, d: 0.03 });
        break;
      default:
        step({ g: 0.65, lp: 4000, rate: r });
    }
    if (!this.buf.step) this._noise(v.in, t, { type: 'lowpass', f: 600, g: 0.4, d: 0.07 });
    return 0.35;
  }
  _s_jump(v, t) {
    this._noise(v.in, t, { type: 'bandpass', f: 900, q: 1, g: 0.18, a: 0.02, d: 0.15 });
    this._smp(v.in, t, 'step', { g: 0.35, lp: 2000 });
    return 0.3;
  }
  _s_land(v, t) {
    if (!this._smp(v.in, t, 'bodyfall', { g: 0.35 * (v.opts.vol || 1), lp: 1800, rate: 1.2, dur: 0.4 })) this._smp(v.in, t, 'step', { g: 0.8 });
    this._osc(v.in, t, { f: 90, f2: 45, ft: 0.08, g: 0.35, d: 0.1 });
    return 0.5;
  }
  _s_reload(v, t) {
    this._clack(v.in, t, 1800, 0.35);
    this._noise(v.in, t + 0.12, { type: 'bandpass', f: 2200, f2: 1300, ft: 0.15, q: 2, g: 0.15, a: 0.02, d: 0.15 });
    this._smp(v.in, t + 0.25, 'keys', { g: 0.15, dur: 0.25 });
    this._clack(v.in, t + 0.55, 1200, 0.5); this._osc(v.in, t + 0.55, { f: 160, f2: 90, ft: 0.05, g: 0.3, d: 0.06 });
    this._noise(v.in, t + 0.78, { type: 'bandpass', f: 2600, f2: 1800, ft: 0.08, q: 3, g: 0.2, d: 0.08 });
    this._clack(v.in, t + 0.88, 2100, 0.45);
    return 1.1;
  }
  _s_empty(v, t) { this._clack(v.in, t, 3200, 0.35); this._clack(v.in, t + 0.012, 1700, 0.2); return 0.15; }
  _s_switch(v, t) {
    this._smp(v.in, t, 'rummage', { g: 0.2, dur: 0.25, off: rnd(0, 0.5) }) || this._noise(v.in, t, { type: 'bandpass', f: 1500, g: 0.15, d: 0.15 });
    this._clack(v.in, t + 0.18, 1600, 0.3);
    return 0.4;
  }

  // misc world
  _s_splash(v, t) {
    this._noise(v.in, t, { type: 'lowpass', f: 3000, f2: 500, ft: 0.5, g: 0.8, a: 0.01, d: 0.6 });
    this._noise(v.in, t, { type: 'highpass', f: 3000, g: 0.25, a: 0.02, d: 0.4 });
    for (let i = 0; i < 7; i++) {
      const f = rnd(500, 1300);
      this._osc(v.in, t + rnd(0.05, 0.5), { f, f2: f * rnd(1.6, 2.4), ft: 0.04, g: 0.05, d: 0.05 });
    }
    return 0.9;
  }
  _s_paint_splat(v, t) {
    this._noise(v.in, t, { type: 'lowpass', f: 1400 * v.rate, f2: 400, ft: 0.1, g: 0.7, d: 0.13 });
    this._osc(v.in, t, { f: 420 * v.rate, f2: 140, ft: 0.05, g: 0.3, d: 0.06 });
    this._noise(v.in, t + 0.03, { type: 'bandpass', f: 2500, q: 2, g: 0.15, d: 0.08 });
    return 0.3;
  }
  _s_water_gun(v, t) {
    const c = this.ctx, g = this._noise(v.in, t, { type: 'bandpass', f: 2600 * v.rate, q: 1.2, g: 0.35, a: 0.01, d: 0.3 });
    const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 28; lg.gain.value = 0.15;
    l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(t + 0.35);
    this._osc(v.in, t, { f: 700, f2: 1100, ft: 0.08, g: 0.06, d: 0.08 });
    return 0.4;
  }
  _s_whistle(v, t, o) {
    const dur = o.dur || 2.2;
    this._osc(v.in, t, { f: 2300 * v.rate, f2: 500, ft: dur, g: 0.12, a: dur * 0.85, d: 0.15, vib: 9, vibD: 12 });
    this._noise(v.in, t, { type: 'bandpass', f: 3000, f2: 900, ft: dur, q: 3, g: 0.08, a: dur * 0.9, d: 0.1 });
    return dur + 0.3;
  }
  _s_boing(v, t) {
    this._osc(v.in, t, { f: 170 * v.rate, f2: 330, ft: 0.45, g: 0.35, d: 0.5, vib: 14, vibD: 60, vibD2: 2 });
    this._osc(v.in, t, { type: 'triangle', f: 340 * v.rate, f2: 660, ft: 0.45, g: 0.08, d: 0.4 });
    return 0.6;
  }
  _s_buzz(v, t) {
    const c = this.ctx, g = c.createGain();
    g.connect(v.in);
    const am = c.createOscillator(), amg = c.createGain(); am.frequency.value = 42; amg.gain.value = 0.3;
    const base = c.createGain(); base.gain.value = 0.6; base.connect(g);
    am.connect(amg); amg.connect(base.gain);
    this._osc(base, t, { type: 'sawtooth', f: 165 * v.rate, g: 0.18, a: 0.08, d: 1.1, hold: 0.2, ftype: 'bandpass', ff: 700, q: 1.2, vib: 3, vibD: 4 });
    this._osc(base, t, { type: 'sawtooth', f: 331 * v.rate, g: 0.08, a: 0.08, d: 1.1, hold: 0.2, ftype: 'bandpass', ff: 1400, q: 2 });
    am.start(t); am.stop(t + 1.5);
    return 1.5;
  }

  // bullet hitting the world, by surface
  _s_impact(v, t, o) {
    const r = v.rate, s = o.surface || 'dirt';
    switch (s) {
      case 'metal': {
        const base = rnd(900, 1700) * r;
        for (const [m, g] of [[1, 0.1], [1.53, 0.07], [2.41, 0.05], [3.3, 0.03]]) this._osc(v.in, t, { f: base * m, g, d: rnd(0.15, 0.35) });
        this._noise(v.in, t, { type: 'highpass', f: 3500, g: 0.45, d: 0.025 });
        return 0.4;
      }
      case 'wood':
        this._noise(v.in, t, { type: 'bandpass', f: 650 * r, q: 3, g: 0.7, d: 0.07 });
        this._osc(v.in, t, { f: 240 * r, f2: 150, ft: 0.05, g: 0.35, d: 0.07 });
        this._noise(v.in, t + 0.01, { buf: 'crackle', type: 'bandpass', f: 2200, g: 0.6, d: 0.18, rate: 1.4 });
        return 0.3;
      case 'stone': case 'concrete':
        this._noise(v.in, t, { type: 'bandpass', f: 2600 * r, q: 1.1, g: 0.6, d: 0.04 });
        this._osc(v.in, t, { f: 190 * r, f2: 90, ft: 0.05, g: 0.3, d: 0.06 });
        this._noise(v.in, t + 0.015, { buf: 'crackle', type: 'highpass', f: 1800, g: 0.5, d: 0.3, rate: 1.6 }); // grit raining down
        return 0.4;
      case 'water':
        this._noise(v.in, t, { type: 'bandpass', f: 1400 * r, f2: 500, ft: 0.15, q: 1.2, g: 0.6, a: 0.004, d: 0.2 });
        for (let i = 0; i < 3; i++) { const f = rnd(700, 1400); this._osc(v.in, t + rnd(0.02, 0.15), { f, f2: f * 1.8, ft: 0.03, g: 0.04, d: 0.04 }); }
        return 0.35;
      case 'snow':
        this._noise(v.in, t, { type: 'lowpass', f: 1200, g: 0.35, d: 0.08 });
        return 0.2;
      default: // grass, dirt, sand: dull thud + a spray of grit
        this._noise(v.in, t, { type: 'lowpass', f: 900 * r, g: 0.6, d: 0.06 });
        this._osc(v.in, t, { f: 120 * r, f2: 60, ft: 0.05, g: 0.35, d: 0.07 });
        this._noise(v.in, t + 0.02, { buf: 'crackle', type: 'bandpass', f: s === 'sand' ? 2800 : 1600, g: 0.35, d: 0.22 });
        return 0.35;
    }
  }
  _s_ricochet(v, t) {
    const f = rnd(1800, 3200) * v.rate, d = rnd(0.25, 0.45);
    this._osc(v.in, t, { f, f2: f * rnd(0.45, 0.65), ft: d, g: 0.09, a: 0.005, d, vib: rnd(20, 40), vibD: 60 });
    this._noise(v.in, t, { type: 'bandpass', f: f * 1.3, f2: f * 0.6, ft: d, q: 6, g: 0.12, a: 0.005, d });
    return d + 0.1;
  }
  // a round passing by your head: supersonic N-wave crack, or a subsonic whiz with a doppler drop
  _s_whiz(v, t, o) {
    if (o.crack) {
      this._noise(v.in, t, { type: 'highpass', f: 2200, g: 1.0, a: 0.0005, d: 0.012 });
      this._osc(v.in, t, { type: 'square', f: 1400, f2: 700, ft: 0.01, g: 0.35, a: 0.0005, d: 0.012 });
      this._noise(v.in, t + 0.008, { type: 'bandpass', f: 3500, f2: 1200, ft: 0.12, q: 2, g: 0.25, a: 0.005, d: 0.12 });
      return 0.25;
    }
    const f = rnd(1600, 2600);
    this._noise(v.in, t, { type: 'bandpass', f, f2: f * 0.45, ft: 0.16, q: 5, g: 0.5, a: 0.05, d: 0.12 });
    this._osc(v.in, t, { f: f * 0.6, f2: f * 0.3, ft: 0.16, g: 0.05, a: 0.05, d: 0.12 });
    return 0.3;
  }
  // a spent casing landing: brass tinkle, or a plastic shotgun hull
  _s_shell(v, t, o) {
    if (o.kind === 'shell') {
      this._noise(v.in, t, { type: 'bandpass', f: 1100 * v.rate, q: 2, g: 0.35, d: 0.04 });
      this._osc(v.in, t, { f: 380 * v.rate, f2: 260, ft: 0.04, g: 0.15, d: 0.05 });
      return 0.2;
    }
    const big = o.kind === 'big' ? 0.75 : 1, f = rnd(3000, 4200) * big * v.rate;
    for (const [m, g, d] of [[1, 0.06, 0.12], [1.41, 0.04, 0.09], [2.13, 0.025, 0.06], [2.87, 0.015, 0.04]]) this._osc(v.in, t, { f: f * m, g, d });
    const t2 = t + rnd(0.07, 0.12);
    for (const [m, g, d] of [[1, 0.025, 0.08], [1.41, 0.015, 0.06]]) this._osc(v.in, t2, { f: f * m * 1.01, g, d });
    return 0.3;
  }

  _brass(dest, t, f, g, d) {
    const c = this.ctx, fl = c.createBiquadFilter(), gg = c.createGain();
    fl.type = 'lowpass'; fl.Q.value = 1.5;
    fl.frequency.setValueAtTime(300, t); fl.frequency.linearRampToValueAtTime(2800, t + 0.06);
    fl.frequency.exponentialRampToValueAtTime(1200, t + 0.3 + d * 0.3);
    env(gg.gain, t, 0.04, g, d * 0.6 + 0.15, d * 0.4);
    fl.connect(gg); gg.connect(dest);
    for (const det of [-7, 6]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      o.connect(fl); o.start(t); o.stop(t + d + 0.3);
    }
  }

  // ------------------------------------------------------------------ loops
  // Builds a continuous sound into `dest`; returns array of sources to stop later.
  _loopSynth(name, dest, rate = 1) {
    const c = this.ctx, srcs = [];
    const nz = (buf, type, f, q, g, r = 1) => {
      const s = c.createBufferSource(); s.buffer = this.nb[buf]; s.loop = true; s.playbackRate.value = r;
      const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const gg = c.createGain(); gg.gain.value = g;
      s.connect(fl); fl.connect(gg); gg.connect(dest); s.start(c.currentTime, Math.random() * 1.9); srcs.push(s);
      return { fl, gg };
    };
    const osc = (type, f, g, ftype, ff, q = 1) => {
      const o = c.createOscillator(); o.type = type; o.frequency.value = f;
      const gg = c.createGain(); gg.gain.value = g;
      let node = o;
      if (ftype) { const fl = c.createBiquadFilter(); fl.type = ftype; fl.frequency.value = ff; fl.Q.value = q; o.connect(fl); node = fl; }
      node.connect(gg); gg.connect(dest); o.start(); srcs.push(o);
      return { o, gg };
    };
    const lfo = (param, f, depth, type = 'sine') => {
      const o = c.createOscillator(); o.type = type; o.frequency.value = f;
      const g = c.createGain(); g.gain.value = depth; o.connect(g); g.connect(param); o.start(); srcs.push(o);
    };
    const sampleLoop = (group, g) => {
      const arr = this.buf[group]; if (!arr || !arr.length) return false;
      const s = c.createBufferSource(); s.buffer = arr[0]; s.loop = true;
      s.loopStart = 0.05; s.loopEnd = Math.max(0.2, arr[0].duration - 0.05);
      const gg = c.createGain(); gg.gain.value = g; s.connect(gg); gg.connect(dest);
      s.start(c.currentTime, Math.random() * arr[0].duration * 0.8); srcs.push(s); return true;
    };
    switch (name) {
      case 'flame': {
        const a = nz('brown', 'lowpass', 900, 0.7, 0.9);
        const b = nz('white', 'bandpass', 1700, 0.5, 0.25);
        lfo(b.gg.gain, 7.3, 0.12); lfo(a.fl.frequency, 3.1, 250);
        nz('crackle', 'highpass', 1500, 0.7, 0.35, rnd(0.9, 1.3));
        sampleLoop('fire', 0.45);
        break;
      }
      case 'jetpack': {
        const a = nz('white', 'lowpass', 1500 * rate, 0.8, 0.45);
        lfo(a.fl.frequency, 13, 300);
        nz('brown', 'lowpass', 320, 0.7, 0.9);
        osc('sawtooth', 56 * rate, 0.12, 'lowpass', 220);
        nz('crackle', 'bandpass', 2500, 0.8, 0.2, 2);
        break;
      }
      case 'fire': {
        if (!sampleLoop('fire', 0.9)) nz('crackle', 'highpass', 1200, 0.7, 0.5);
        const b = nz('brown', 'lowpass', 500, 0.7, 0.4); lfo(b.gg.gain, 0.6, 0.15);
        break;
      }
      case 'rocket_fly': {
        const a = nz('white', 'bandpass', 1600 * rate, 1, 0.5); lfo(a.fl.frequency, 6, 200);
        const w = osc('sine', 1100 * rate, 0.05); lfo(w.o.frequency, 5.5, 25);
        nz('brown', 'lowpass', 400, 0.7, 0.5);
        nz('crackle', 'bandpass', 3000, 1, 0.3, 2);
        break;
      }
      case 'minigun_spin': {
        const rat = c.createGain(); rat.gain.value = 0.6; rat.connect(dest);
        const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 72 * rate;
        const f1 = c.createBiquadFilter(); f1.type = 'lowpass'; f1.frequency.value = 600;
        const g1 = c.createGain(); g1.gain.value = 0.25; o1.connect(f1); f1.connect(g1); g1.connect(rat); o1.start(); srcs.push(o1);
        const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 430 * rate;
        const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 860 * rate; f2.Q.value = 6;
        const g2 = c.createGain(); g2.gain.value = 0.1; o2.connect(f2); f2.connect(g2); g2.connect(rat); o2.start(); srcs.push(o2);
        lfo(rat.gain, 36 * rate, 0.35, 'square');
        nz('white', 'bandpass', 3000, 2, 0.06);
        break;
      }
      case 'rain': {
        nz('pink', 'highpass', 600, 0.5, 0.6);
        const a = nz('crackle', 'highpass', 2000, 0.7, 0.6, 1.3); lfo(a.gg.gain, 0.2, 0.15);
        nz('white', 'lowpass', 9000, 0.5, 0.05);
        break;
      }
      case 'wind': {
        const a = nz('brown', 'bandpass', 380, 0.8, 1.5);
        lfo(a.fl.frequency, 0.13 + Math.random() * 0.05, 160); lfo(a.gg.gain, 0.071, 0.6);
        const b = nz('pink', 'bandpass', 800, 1.2, 0.12); lfo(b.fl.frequency, 0.09, 300);
        break;
      }
      case 'snow_wind': {
        const a = nz('brown', 'bandpass', 450, 0.8, 1.3); lfo(a.fl.frequency, 0.11, 200); lfo(a.gg.gain, 0.08, 0.5);
        const w = nz('white', 'bandpass', 1100, 7, 0.22); lfo(w.fl.frequency, 0.19, 350); lfo(w.gg.gain, 0.13, 0.15);
        const w2 = nz('white', 'bandpass', 1700, 9, 0.1); lfo(w2.fl.frequency, 0.23, 400);
        break;
      }
      case 'waves': {
        const a = nz('brown', 'lowpass', 520, 0.6, 1.0); lfo(a.gg.gain, 0.11, 0.8); lfo(a.fl.frequency, 0.11, 250);
        const b = nz('white', 'highpass', 1500, 0.5, 0.08); lfo(b.gg.gain, 0.11, 0.07);
        const d = nz('pink', 'bandpass', 700, 0.6, 0.25); lfo(d.gg.gain, 0.067, 0.2);
        break;
      }
      case 'crowd': {
        const a = nz('pink', 'bandpass', 550, 1.5, 0.9); lfo(a.gg.gain, 0.33, 0.35);
        const b = nz('pink', 'bandpass', 1500, 2.5, 0.5); lfo(b.gg.gain, 0.47, 0.25); lfo(b.fl.frequency, 0.21, 300);
        const d = nz('pink', 'bandpass', 2600, 3, 0.2); lfo(d.gg.gain, 0.61, 0.12);
        break;
      }
      // ambience-only beds
      case 'leaves': {
        const a = nz('pink', 'bandpass', 2400, 0.6, 0.35); lfo(a.gg.gain, 0.17, 0.25); lfo(a.fl.frequency, 0.07, 800);
        const b = nz('white', 'highpass', 5000, 0.5, 0.05); lfo(b.gg.gain, 0.23, 0.04);
        break;
      }
      case 'traffic': {
        const a = nz('brown', 'lowpass', 260, 0.7, 1.2); lfo(a.gg.gain, 0.05, 0.3);
        const b = nz('pink', 'bandpass', 900, 0.7, 0.08); lfo(b.gg.gain, 0.09, 0.05);
        osc('sawtooth', 48, 0.02, 'lowpass', 150);
        break;
      }
      default: nz('pink', 'bandpass', 800, 1, 0.3);
    }
    return srcs;
  }

  loop(key, name, pos, on, opts = {}) {
    if (!this.ctx) return;
    try {
      opts = opts || {};
      const c = this.ctx, now = c.currentTime;
      let L = this.loops.get(key);
      if (!on) {
        if (L && !L.dying) {
          L.dying = true; L.dieAt = now + 0.45;
          L.g.gain.cancelScheduledValues(now); L.g.gain.setTargetAtTime(0, now, 0.1);
        }
        return;
      }
      const vol = (opts.vol == null ? 1 : opts.vol) * (name === 'minigun_spin' ? 0.6 : 1);
      if (L && L.name !== name) { this._killLoop(key, L); L = null; }
      if (!L) {
        if (this.loops.size >= MAX_LOOPS) return;
        L = { name, dying: false, g: c.createGain(), lp: c.createBiquadFilter(), pan: null, srcs: null, vol: -1 };
        L.g.gain.value = 0;
        L.lp.type = 'lowpass'; L.lp.frequency.value = 20000; L.g.connect(L.lp);
        if (pos) {
          L.pan = this._makePanner(['wind', 'rain', 'waves', 'crowd', 'snow_wind'].includes(name) ? 12 : 4, true);
          L.lp.connect(L.pan); L.pan.connect(this.sfxBus);
        } else L.lp.connect(this.sfxBus);
        L.srcs = this._loopSynth(name, L.g, opts.rate || 1);
        this.loops.set(key, L);
      }
      if (L.dying) { L.dying = false; L.g.gain.cancelScheduledValues(now); L.vol = -1; }
      if (L.vol !== vol) { L.vol = vol; L.g.gain.setTargetAtTime(vol, now, 0.06); }
      if (pos && L.pan) {
        this._setPannerPos(L.pan, pos);
        L.lp.frequency.value = this._cutoff(this._dist(pos));
      }
    } catch (e) { this._err(e); }
  }

  _killLoop(key, L) {
    for (const s of L.srcs) { try { s.stop(); } catch (e) { /* */ } }
    try { L.g.disconnect(); L.lp.disconnect(); if (L.pan) L.pan.disconnect(); } catch (e) { /* */ }
    this.loops.delete(key);
  }

  // ------------------------------------------------------------------ ambience
  ambience(theme) {
    this._wantAmb = theme || null;
    if (!this.ctx) return;
    try { this._startAmb(theme); } catch (e) { this._err(e); }
  }

  _startAmb(theme) {
    const c = this.ctx, now = c.currentTime;
    if (this._amb && this._amb.theme === theme) return;
    if (this._amb) {
      const old = this._amb;
      old.out.gain.cancelScheduledValues(now); old.out.gain.setTargetAtTime(0, now, 0.6);
      setTimeout(() => { for (const s of old.srcs) { try { s.stop(); } catch (e) { /* */ } } try { old.out.disconnect(); } catch (e) { /* */ } }, 4000);
      this._amb = null;
    }
    const def = theme && AMBIENCE[theme];
    if (!def) return;
    const out = c.createGain(); out.gain.value = 0; out.connect(this.ambBus);
    out.gain.setTargetAtTime(1, now, 0.8);
    const srcs = [];
    for (const [bed, lvl] of def.beds) {
      const g = c.createGain(); g.gain.value = lvl; g.connect(out);
      srcs.push(...this._loopSynth(bed, g));
    }
    this._amb = { theme, out, srcs, events: def.events, next: def.events.map(([, m]) => now + rnd(0.5, m)) };
  }

  _ambTick(now) {
    const A = this._amb;
    if (!A) return;
    for (let i = 0; i < A.events.length; i++) {
      if (now >= A.next[i]) {
        const [ev, mean] = A.events[i];
        A.next[i] = now + mean * rnd(0.4, 1.8);
        try { this._ambEvent(ev, now + 0.05, A.out); } catch (e) { this._err(e); }
      }
    }
  }

  _ambEvent(ev, t, out) {
    const c = this.ctx;
    const pan = c.createStereoPanner(); pan.pan.value = rnd(-0.85, 0.85);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = rnd(2500, 9000);
    const g = c.createGain(); g.gain.value = rnd(0.35, 1);
    g.connect(lp); lp.connect(pan); pan.connect(out);
    const vs = c.createGain(); vs.gain.value = 0.25; pan.connect(vs); vs.connect(this.verbIn);
    let dur = 2;
    switch (ev) {
      case 'bird': { // song: run of quick chirps
        const n = 2 + ((Math.random() * 6) | 0), base = rnd(2600, 4500), dn = Math.random() < 0.5;
        for (let i = 0; i < n; i++) {
          const f = base * rnd(0.9, 1.15), tt = t + i * rnd(0.08, 0.14);
          this._osc(g, tt, { f: dn ? f * 1.3 : f * 0.8, f2: dn ? f * 0.8 : f * 1.3, ft: 0.06, g: 0.04, a: 0.008, d: 0.06, vib: 60, vibD: 200 });
        }
        dur = n * 0.14 + 0.2; break;
      }
      case 'bird2': { // two-note whistle (cuckoo/chickadee)
        const f = rnd(1800, 3200);
        this._osc(g, t, { f, f2: f * 0.98, ft: 0.2, g: 0.035, a: 0.03, d: 0.22 });
        this._osc(g, t + 0.3, { f: f * 0.8, f2: f * 0.78, ft: 0.25, g: 0.035, a: 0.03, d: 0.28 });
        dur = 0.8; break;
      }
      case 'gull': {
        for (let i = 0; i < 2 + ((Math.random() * 3) | 0); i++) {
          const tt = t + i * 0.32, f = rnd(1200, 1500);
          this._osc(g, tt, { type: 'sawtooth', f, f2: f * 0.6, ft: 0.25, g: 0.035, a: 0.03, d: 0.25, ftype: 'bandpass', ff: 1800, q: 2, vib: 30, vibD: 40 });
        }
        dur = 1.5; break;
      }
      case 'crow': {
        for (let i = 0; i < 2 + ((Math.random() * 2) | 0); i++) {
          const tt = t + i * 0.45;
          this._osc(g, tt, { type: 'sawtooth', f: 560, f2: 470, ft: 0.25, g: 0.05, a: 0.02, d: 0.28, ftype: 'bandpass', ff: 1100, q: 1.5, vib: 45, vibD: 30 });
          this._noise(g, tt, { type: 'bandpass', f: 1500, q: 2, g: 0.04, a: 0.02, d: 0.25 });
        }
        dur = 1.6; break;
      }
      case 'hawk': {
        this._osc(g, t, { type: 'sawtooth', f: 2600, f2: 1700, ft: 1.1, g: 0.035, a: 0.1, d: 1.1, ftype: 'bandpass', ff: 2600, q: 3, vib: 25, vibD: 50 });
        this._noise(g, t, { type: 'bandpass', f: 3000, q: 4, g: 0.03, a: 0.1, d: 1 });
        lp.frequency.value = 3500; dur = 1.6; break;
      }
      case 'car': { // passing car with doppler and pan sweep
        const d = rnd(3, 5), side = Math.random() < 0.5 ? -1 : 1;
        pan.pan.setValueAtTime(-0.9 * side, t); pan.pan.linearRampToValueAtTime(0.9 * side, t + d);
        this._noise(g, t, { buf: 'brown', type: 'lowpass', f: 400, g: 0.5, a: d / 2, d: d / 2 });
        this._osc(g, t, { type: 'sawtooth', f: 95, f2: 75, ft: d, g: 0.03, a: d / 2, d: d / 2, ftype: 'lowpass', ff: 400 });
        this._noise(g, t, { type: 'bandpass', f: 1200, q: 0.8, g: 0.05, a: d / 2, d: d / 2 });
        dur = d + 0.5; break;
      }
      case 'horn': {
        const d = rnd(0.2, 0.5);
        for (const f of [392, 494]) this._osc(g, t, { type: 'square', f, g: 0.02, a: 0.01, d: 0.05, hold: d, ftype: 'lowpass', ff: 1500 });
        lp.frequency.value = 1500; dur = 1; break;
      }
      case 'dog': {
        for (let i = 0; i < 2; i++) {
          this._osc(g, t + i * 0.35, { type: 'sawtooth', f: 520, f2: 330, ft: 0.12, g: 0.05, a: 0.01, d: 0.13, ftype: 'bandpass', ff: 900, q: 2 });
          this._noise(g, t + i * 0.35, { type: 'bandpass', f: 1200, q: 1.5, g: 0.05, d: 0.1 });
        }
        lp.frequency.value = 1600; dur = 1; break;
      }
      case 'creak': {
        if (!this._smp(g, t, 'creak', { g: 0.3, lp: 2500, rate: rnd(0.7, 1.1) })) this._s_chest_open({ in: g, rate: 1 }, t);
        dur = 3.5; break;
      }
      case 'clank': {
        if (!this._smp(g, t, 'metal_hit', { g: 0.15, lp: 2000, rate: rnd(0.6, 0.9) })) this._osc(g, t, { f: 500, g: 0.05, d: 0.5 });
        dur = 2; break;
      }
      case 'fly': {
        this._osc(g, t, { type: 'sawtooth', f: 210, g: 0.012, a: 0.4, d: 1.2, hold: 1, ftype: 'bandpass', ff: 600, q: 2, vib: 3, vibD: 25 });
        pan.pan.linearRampToValueAtTime(rnd(-0.9, 0.9), t + 2.4); dur = 3; break;
      }
      case 'bee': {
        this._osc(g, t, { type: 'sawtooth', f: 240, g: 0.01, a: 0.5, d: 1, hold: 0.8, ftype: 'bandpass', ff: 700, q: 2, vib: 4, vibD: 15 });
        dur = 3; break;
      }
      case 'pebbles': {
        for (let i = 0; i < 6; i++) this._clack(g, t + i * rnd(0.05, 0.15), rnd(1500, 3500), 0.05);
        dur = 1.2; break;
      }
      case 'rustle': {
        this._noise(g, t, { type: 'highpass', f: 3000, g: 0.08, a: 0.2, d: 0.8 });
        this._noise(g, t, { buf: 'crackle', type: 'highpass', f: 2500, g: 0.2, a: 0.1, d: 0.8 });
        dur = 1.2; break;
      }
      case 'far_pop': {
        for (let i = 0; i < 3; i++) this._noise(g, t + i * rnd(0.1, 0.3), { type: 'bandpass', f: 1000, q: 1, g: 0.08, d: 0.04 });
        dur = 1.2; break;
      }
      case 'far_crowd': {
        this._noise(g, t, { buf: 'pink', type: 'bandpass', f: 900, q: 1.5, g: 0.06, a: 0.5, d: 1.5 });
        dur = 2.2; break;
      }
    }
    setTimeout(() => { try { g.disconnect(); lp.disconnect(); pan.disconnect(); vs.disconnect(); } catch (e) { /* */ } }, (dur + 2) * 1000);
  }

  // ------------------------------------------------------------------ music
  music(theme) {
    this._wantTheme = theme || null;
    if (!this.ctx) return;
    try { this._startMusic(theme); } catch (e) { this._err(e); }
  }

  musicIntensity(x) { this._intTarget = clamp(+x || 0, 0, 1); }

  _startMusic(theme) {
    const c = this.ctx, now = c.currentTime;
    if (this._mus && this._mus.theme === theme && !this._mus.done) return;
    if (this._mus) {
      const old = this._mus;
      old.out.gain.cancelScheduledValues(now);
      old.out.gain.setValueAtTime(old.out.gain.value, now);
      old.out.gain.linearRampToValueAtTime(0, now + (theme === 'victory' || theme === 'defeat' ? 0.6 : 2.5));
      setTimeout(() => { try { old.out.disconnect(); } catch (e) { /* */ } }, 6000);
      this._mus = null;
    }
    if (!theme) return;
    const out = c.createGain(); out.connect(this.musicBus);
    const send = c.createGain(); send.gain.value = 0.35; out.connect(send); send.connect(this.musVerbIn);
    if (theme === 'victory' || theme === 'defeat') {
      out.gain.value = 1;
      this._mus = { theme, out, done: true };
      if (theme === 'victory') this._victory(now + 0.1, out); else this._defeat(now + 0.1, out);
      setTimeout(() => { if (this._mus && this._mus.out === out) { /* stinger finished: silence */ } }, 8000);
      return;
    }
    const def = THEMES[theme];
    if (!def) return;
    out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(1, now + 2.5);
    const layer = (g) => { const n = c.createGain(); n.gain.value = g; n.connect(out); return n; };
    const m = {
      theme, def, out, done: false,
      pad: layer(def.pad * 0.9), lead: layer(0.55), arp: layer(0.5),
      bass: layer(def.bassBase), drums: layer(def.drumBase),
      step: 0, next: now + 0.15, stepDur: 60 / def.bpm / 4, motif: null, phrase: -1,
    };
    this._mus = m;
  }

  _musTick(now) {
    // smooth intensity
    this._int += (this._intTarget - this._int) * 0.03;
    const m = this._mus;
    if (!m || m.done) return;
    const def = m.def;
    if (Math.abs(this._int - (m.appliedInt ?? -1)) > 0.01) {
      m.appliedInt = this._int;
      m.drums.gain.setTargetAtTime(def.drumBase + (1 - def.drumBase) * this._int, now, 0.5);
      m.bass.gain.setTargetAtTime(def.bassBase + (1 - def.bassBase) * Math.min(1, this._int * 1.3), now, 0.5);
    }
    if (m.next < now - 0.2) m.next = now + 0.05; // fell behind (tab hidden): skip, don't burst
    let guard = 0;
    while (m.next < now + 0.3 && guard++ < 32) {
      let t = m.next;
      if (def.swing && (m.step & 1)) t += def.swing * m.stepDur;
      try { this._musStep(m, t, m.step); } catch (e) { this._err(e); }
      m.step++; m.next += m.stepDur;
    }
  }

  _deg(def, d) { // scale degree -> midi
    const sc = def.scale, n = sc.length;
    const o = Math.floor(d / n), i = ((d % n) + n) % n;
    return def.root + sc[i] + 12 * o;
  }

  _genMotif(def) {
    const arr = new Array(32).fill(null);
    let deg = pick([0, 2, 4]);
    for (let i = 0; i < 32; i++) {
      const w = i % 4 === 0 ? 1.7 : i % 2 === 0 ? 0.9 : 0.3;
      if (i === 0 || Math.random() < def.leadDen * w) {
        deg += pick([-2, -1, -1, 0, 1, 1, 2, 3, -3]);
        deg = clamp(deg, -2, 9);
        arr[i] = deg;
      }
    }
    for (let i = 28; i < 32; i++) arr[i] = null; // breathe before the next phrase
    return arr;
  }

  _musStep(m, t, step) {
    const def = m.def, s = step % 16, bar = Math.floor(step / 16);
    const prog = def.prog, chordDeg = prog[bar % prog.length];
    const phrase = Math.floor(bar / prog.length);
    const I = this._int;
    if (phrase !== m.phrase) {
      m.phrase = phrase;
      if (!m.motif || phrase % 2 === 0) m.motif = this._genMotif(def);
      else m.motif = m.motif.map((d) => (d != null && Math.random() < 0.2 ? d + pick([-1, 1, 2]) : d));
      m.rest = phrase % 4 === 3 && Math.random() < 0.7; // occasional lead rest
    }
    const bd = m.stepDur * 16;
    const chord = [0, 2, 4, 7, 9].map((k) => this._deg(def, chordDeg + k));
    // pad on bar start
    if (s === 0) {
      const padNotes = [chord[0] - 12, chord[1], chord[2], chord[0]];
      for (const n of padNotes) this._padNote(m.pad, t, mtof(n), bd * 1.02);
    }
    // arp / comp
    if (def.arp) {
      const ch = def.arp[s];
      if (ch === 'c') {
        for (let k = 0; k < 3; k++) this._inst(def.arpInst, m.arp, t + k * 0.012, chord[k] + (def.arpOct || 0), m.stepDur * 2, 0.45, 0);
      } else if (ch && ch !== '.') {
        const k = +ch;
        const note = (k <= 2 ? chord[k] : k === 3 ? chord[0] + 12 : chord[1] + 12) + (def.arpOct || 0);
        this._inst(def.arpInst, m.arp, t, note, m.stepDur * 4, 0.55 * rnd(0.85, 1.05), (s % 4 - 1.5) * 0.25);
      }
    }
    // bass
    if (def.bass) {
      const ch = def.bass[s];
      if (ch && ch !== '.') {
        const root = chord[0] - 24;
        const note = ch === 'f' ? this._deg(def, chordDeg + 4) - 24 : ch === 'o' ? root + 12 : root;
        this._bassNote(def.bassInst, m.bass, t, note, m.stepDur * (ch === 'r' && s === 0 ? 6 : 3));
      } else if (I > 0.7 && s % 4 === 2) {
        this._bassNote(def.bassInst, m.bass, t, chord[0] - 24, m.stepDur * 1.5, 0.6);
      }
    }
    // lead melody
    if (!m.rest && def.lead) {
      const d = m.motif[(bar % 2) * 16 + s];
      if (d != null) {
        let len = 1; while (len < 8 && m.motif[(((bar % 2) * 16 + s + len) % 32)] == null) len++;
        const note = this._deg(def, chordDeg + d) + (def.leadOct || 12);
        this._inst(def.lead, m.lead, t, note, m.stepDur * len, 0.6 * rnd(0.85, 1.05), 0.15);
      }
    }
    // drums
    const kick = def.kick && def.kick[s], sn = def.snare && def.snare[s], hat = def.hat && def.hat[s], perc = def.perc && def.perc[s];
    if (kick === 'x' || (I > 0.65 && s === 14)) this._drum('kick', m.drums, t, 1);
    if (sn === 'x') this._drum('snare', m.drums, t, 0.8);
    if (I > 0.75 && bar % 4 === 3 && s >= 12) this._drum('snare', m.drums, t, 0.3 + (s - 12) * 0.15);
    if (hat && hat !== '.') this._drum(hat === 'o' ? 'ohat' : 'hat', m.drums, t, hat === 'g' ? 0.35 : 0.6);
    else if (I > 0.4 && s % 2 === 0) this._drum('hat', m.drums, t, 0.25 + I * 0.2);
    if (perc && perc !== '.') this._drum(def.percInst, m.drums, t, perc === 'g' ? 0.4 : 0.8);
  }

  _padNote(dest, t, f, d) {
    const c = this.ctx, fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'lowpass'; fl.Q.value = 0.8;
    fl.frequency.setValueAtTime(400, t); fl.frequency.linearRampToValueAtTime(1100 + this._int * 900, t + d * 0.5);
    fl.frequency.linearRampToValueAtTime(600, t + d);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.035, t + Math.min(0.6, d * 0.3));
    g.gain.setValueAtTime(0.035, t + d * 0.75); g.gain.linearRampToValueAtTime(0, t + d + 0.4);
    fl.connect(g); g.connect(dest);
    for (const det of [-9, 0, 8]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det + rnd(-2, 2);
      o.connect(fl); o.start(t); o.stop(t + d + 0.45);
    }
  }

  _inst(kind, dest, t, midi, dur, vel, panV) {
    const c = this.ctx, f = mtof(midi);
    let out = dest;
    if (panV) { const p = c.createStereoPanner(); p.pan.value = clamp(panV, -0.8, 0.8); p.connect(dest); out = p; }
    switch (kind) {
      case 'pluck': this._string(out, t, f, 0.22 * vel, 0.85, 1.4, 6000); break;
      case 'guitar': this._string(out, t, f, 0.26 * vel, 0.45, 2.2, 3200); break;
      case 'twang': this._string(out, t, f, 0.25 * vel, 0.95, 2.6, 5000); break;
      case 'celesta':
        this._osc(out, t, { f, g: 0.12 * vel, a: 0.002, d: 1.3 });
        this._osc(out, t, { f: f * 4, g: 0.03 * vel, a: 0.001, d: 0.25 });
        this._osc(out, t, { f: f * 2, g: 0.03 * vel, a: 0.001, d: 0.6 });
        break;
      case 'bell': this._bell(out, t, f, 0.1 * vel, 1.4, 3.5, 1.5); break;
      case 'marimba':
        this._osc(out, t, { f, g: 0.22 * vel, a: 0.002, d: 0.45 });
        this._osc(out, t, { f: f * 3.93, g: 0.05 * vel, a: 0.001, d: 0.06 });
        this._osc(out, t, { f: f * 9.9, g: 0.015 * vel, a: 0.001, d: 0.02 });
        break;
      case 'epiano': this._bell(out, t, f, 0.1 * vel, Math.min(1.6, dur + 0.6), 1, 1.8); this._osc(out, t, { f: f * 7, g: 0.01 * vel, d: 0.05 }); break;
      case 'steel':
        this._osc(out, t, { f: f * 1.01, f2: f, ft: 0.03, g: 0.17 * vel, a: 0.002, d: 0.8 });
        this._osc(out, t, { f: f * 2, g: 0.06 * vel, a: 0.002, d: 0.4 });
        this._osc(out, t, { f: f * 3.02, g: 0.03 * vel, a: 0.002, d: 0.2 });
        break;
      case 'flute': case 'whistle': {
        const d = Math.max(0.15, dur);
        this._osc(out, t, { f, g: (kind === 'flute' ? 0.12 : 0.08) * vel, a: 0.07, d: 0.25, hold: d * 0.8, vib: 5.2, vibD: f * 0.006 });
        this._osc(out, t, { type: 'triangle', f: f * 2, g: 0.015 * vel, a: 0.08, d: 0.2, hold: d * 0.7 });
        this._noise(out, t, { type: 'bandpass', f: f * 2, q: 3, g: 0.04 * vel, a: 0.04, d: 0.15, hold: d * 0.6 });
        break;
      }
      case 'brass': this._brass(out, t, f, 0.08 * vel, Math.max(0.3, dur)); break;
      default: this._osc(out, t, { type: 'triangle', f, g: 0.15 * vel, d: 0.5 });
    }
  }

  _bassNote(kind, dest, t, midi, dur, vel = 1) {
    const f = mtof(midi);
    switch (kind) {
      case 'sub':
        this._osc(dest, t, { f, g: 0.32 * vel, a: 0.01, d: dur + 0.1 });
        this._osc(dest, t, { type: 'triangle', f: f * 2, g: 0.06 * vel, a: 0.005, d: dur * 0.6 });
        break;
      case 'saw': {
        const c = this.ctx, fl = c.createBiquadFilter(), g = c.createGain(), o = c.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = f; fl.type = 'lowpass'; fl.Q.value = 3;
        fl.frequency.setValueAtTime(1400, t); fl.frequency.exponentialRampToValueAtTime(250, t + 0.25);
        env(g.gain, t, 0.005, 0.14 * vel, dur + 0.05);
        o.connect(fl); fl.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.1);
        this._osc(dest, t, { f, g: 0.2 * vel, a: 0.005, d: dur });
        break;
      }
      case 'pluckbass': this._string(dest, t, f, 0.45 * vel, 0.35, 1.2, 1500); this._osc(dest, t, { f, g: 0.15 * vel, d: dur }); break;
      case 'dist': {
        const c = this.ctx, o = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain();
        o.type = 'sawtooth'; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = 900;
        const ws = c.createWaveShaper(); ws.curve = this.distCurve;
        env(g.gain, t, 0.005, 0.07 * vel, dur);
        o.connect(ws); ws.connect(fl); fl.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
        this._osc(dest, t, { f, g: 0.18 * vel, d: dur });
        break;
      }
    }
  }

  _drum(kind, dest, t, vel) {
    switch (kind) {
      case 'kick':
        this._osc(dest, t, { f: 150, f2: 45, ft: 0.12, g: 0.55 * vel, a: 0.002, d: 0.35 });
        this._noise(dest, t, { type: 'lowpass', f: 3000, g: 0.08 * vel, d: 0.012 });
        break;
      case 'snare':
        this._noise(dest, t, { type: 'highpass', f: 1300, g: 0.22 * vel, d: 0.17 });
        this._osc(dest, t, { type: 'triangle', f: 200, f2: 160, ft: 0.05, g: 0.2 * vel, d: 0.09 });
        break;
      case 'hat': this._noise(dest, t, { type: 'highpass', f: 7500, g: 0.09 * vel, d: 0.035 }); break;
      case 'ohat': this._noise(dest, t, { type: 'highpass', f: 7000, g: 0.08 * vel, d: 0.25 }); break;
      case 'shaker': this._noise(dest, t, { type: 'bandpass', f: 6500, q: 1, g: 0.12 * vel, a: 0.012, d: 0.05 }); break;
      case 'rim':
        this._osc(dest, t, { f: 1750, g: 0.06 * vel, d: 0.025 });
        this._noise(dest, t, { type: 'bandpass', f: 2600, q: 3, g: 0.12 * vel, d: 0.02 });
        break;
      case 'clap':
        for (let i = 0; i < 3; i++) this._noise(dest, t + i * 0.011, { type: 'bandpass', f: 1300, q: 1.2, g: 0.2 * vel, d: 0.02 });
        this._noise(dest, t + 0.033, { type: 'bandpass', f: 1300, q: 1.2, g: 0.15 * vel, d: 0.13 });
        break;
      case 'tom':
        this._osc(dest, t, { f: 115, f2: 78, ft: 0.25, g: 0.4 * vel, d: 0.4 });
        this._noise(dest, t, { type: 'lowpass', f: 1200, g: 0.05 * vel, d: 0.04 });
        break;
      case 'sleigh':
        for (let i = 0; i < 4; i++) this._noise(dest, t + rnd(0, 0.025), { type: 'bandpass', f: rnd(5500, 9500), q: 9, g: 0.35 * vel, d: rnd(0.08, 0.18) });
        break;
      case 'clank':
        this._bell(dest, t, rnd(280, 330), 0.08 * vel, 0.3, 2.73, 4);
        this._noise(dest, t, { type: 'bandpass', f: 3000, q: 2, g: 0.08 * vel, d: 0.03 });
        break;
    }
  }

  _victory(t, out) {
    const C = [60, 64, 67, 72];
    this._drum('kick', out, t, 1.2);
    C.forEach((m, i) => this._brass(out, t + i * 0.13, mtof(m), 0.1, 0.22));
    const t2 = t + 0.6;
    for (const m of [53, 57, 60, 65]) this._brass(out, t2, mtof(m), 0.07, 0.35);
    for (const m of [55, 59, 62, 67]) this._brass(out, t2 + 0.4, mtof(m), 0.07, 0.35);
    const t3 = t2 + 0.8;
    for (const m of [48, 60, 64, 67, 72, 76]) this._brass(out, t3, mtof(m), 0.07, 2.2);
    for (let i = 0; i < 10; i++) this._drum('tom', out, t3 - 0.4 + i * 0.04, 0.5 + i * 0.05);
    this._drum('kick', out, t3, 1.3);
    this._noise(out, t3, { type: 'highpass', f: 5000, g: 0.15, a: 0.005, d: 2.5 }); // cymbal
    [84, 88, 91, 96].forEach((m, i) => this._bell(out, t3 + 0.1 + i * 0.07, mtof(m), 0.05, 2, 3.01, 1));
  }

  _defeat(t, out) {
    const mel = [67, 65, 63, 62];
    mel.forEach((m, i) => this._inst('flute', out, t + i * 0.6, m, 0.5, 0.9, 0));
    this._padNote(out, t, mtof(48), 1.2); this._padNote(out, t, mtof(55), 1.2); this._padNote(out, t, mtof(63), 1.2);
    this._padNote(out, t + 1.2, mtof(44), 1.2); this._padNote(out, t + 1.2, mtof(51), 1.2); this._padNote(out, t + 1.2, mtof(60), 1.2);
    const tE = t + 2.4;
    for (const m of [43, 50, 55, 59]) this._padNote(out, tE, mtof(m), 2.4);
    this._osc(out, tE, { f: mtof(31), g: 0.3, a: 0.01, d: 3 });
    this._bell(out, tE, mtof(55), 0.06, 3.5, 1.41, 3);
    this._drum('tom', out, tE, 0.8);
  }

  // ------------------------------------------------------------------ scheduler
  _tick() {
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      this._purge(now);
      for (const [k, L] of this.loops) if (L.dying && now > L.dieAt) this._killLoop(k, L);
      this._musTick(now);
      this._ambTick(now);
    } catch (e) { this._err(e); }
  }

  // debug helpers
  get voiceCount() { return this.voices.length; }
  level() { // current RMS of the master output (0..1)
    if (!this.analyser) return 0;
    const a = this._abuf || (this._abuf = new Float32Array(this.analyser.fftSize));
    this.analyser.getFloatTimeDomainData(a);
    let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i];
    return Math.sqrt(s / a.length);
  }
}

export default Audio;
