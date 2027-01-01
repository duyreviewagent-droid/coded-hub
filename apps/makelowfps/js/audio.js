// MAKE LOW FPS — sound.
// Recorded CC0 sounds (sounds/), an ORIGINAL lo-fi soundtrack rendered once at load (two stems: "chill" and
// "overclock", crossfaded by how laggy the room is), plus live synth: PC fan, coil whine, rain, thunder.
// Music is pre-rendered into buffers on purpose: it keeps playing smoothly even when the game runs at 3 FPS.

let ctx = null, master, musicBus, sfxBus, comp;
const buffers = {};
const SAMPLE_LIST = [
  'step0.wav', 'step1.wav', 'step2.wav', 'step3.wav', 'step4.wav',
  'ui_click.mp3', 'ui_toggle.mp3', 'ui_level.mp3', 'ui_ping.mp3', 'ui_open.mp3', 'ui_close.mp3', 'ui_no.mp3', 'ui_hover.mp3',
  'glass_0.mp3', 'glass_1.mp3', 'metal_fall_0.mp3', 'metal_fall_1.mp3', 'hit_heavy_0.mp3', 'hit_heavy_1.mp3',
  'keys_0.mp3', 'keys_1.mp3', 'keys_2.mp3', 'rummage_0.mp3', 'rummage_1.mp3', 'fire_0.mp3',
  'v_omg_m_0.mp3', 'v_laugh_m_0.mp3', 'v_laugh_m_1.mp3', 'v_sigh_0.mp3',
  'sd_hurray.mp3', 'm_applause.mp3', 'mp_bounce_0.mp3', 'mp_bounce_1.mp3', 'mp_bounce_2.mp3', 'mp_bounce_3.mp3',
  'creak_0.mp3', 'j_match_0.mp3', 'm_shutter_0.mp3',
];
export const vol = { music: 0.7, sfx: 0.9 };
const QS = new URLSearchParams(location.search);
const MUTE = QS.has('mute');

export function context() { return ctx; }

export async function init(onProgress) {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
  master = ctx.createGain(); master.gain.value = MUTE ? 0 : 1;
  musicBus = ctx.createGain(); musicBus.gain.value = vol.music;
  sfxBus = ctx.createGain(); sfxBus.gain.value = vol.sfx;
  musicBus.connect(comp); sfxBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
  let done = 0;
  const total = SAMPLE_LIST.length + 2;
  await Promise.all(SAMPLE_LIST.map(async f => {
    try {
      const r = await fetch('sounds/' + f);
      buffers[f.replace(/\.(wav|mp3)$/, '')] = await ctx.decodeAudioData(await r.arrayBuffer());
    } catch (e) { console.warn('sound', f, e); }
    onProgress && onProgress(++done / total);
  }));
  const [chill, over] = await Promise.all([renderSong(false), renderSong(true)]);
  onProgress && onProgress(1);
  startMusic(chill, over);
  startAmbience();
}

export function resume() { if (ctx && ctx.state !== 'running') ctx.resume(); }
export function setVolumes(m, s) {
  vol.music = m; vol.sfx = s;
  if (!ctx) return;
  musicBus.gain.setTargetAtTime(m, ctx.currentTime, 0.05);
  sfxBus.gain.setTargetAtTime(s, ctx.currentTime, 0.05);
}

// ---------- 3D listener ----------
export function setListener(pos, fwd) {
  if (!ctx) return;
  const L = ctx.listener, t = ctx.currentTime;
  if (L.positionX) {
    L.positionX.setTargetAtTime(pos.x, t, 0.02); L.positionY.setTargetAtTime(pos.y, t, 0.02); L.positionZ.setTargetAtTime(pos.z, t, 0.02);
    L.forwardX.setTargetAtTime(fwd.x, t, 0.02); L.forwardY.setTargetAtTime(fwd.y, t, 0.02); L.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
    L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
  } else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
}
function panner(pos) {
  const p = ctx.createPanner();
  p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.2; p.rolloffFactor = 1.1;
  if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
  return p;
}

/** play('glass', {pos, vol, rate, loop}) — name may be a prefix with variants (glass_0, glass_1 …). */
export function play(name, o = {}) {
  if (!ctx) return null;
  let b = buffers[name];
  if (!b) {
    const vs = Object.keys(buffers).filter(k => k.startsWith(name + '_') || (name === 'step' && /^step\d$/.test(k)));
    if (!vs.length) return null;
    b = buffers[vs[(Math.random() * vs.length) | 0]];
  }
  const s = ctx.createBufferSource(); s.buffer = b;
  s.playbackRate.value = (o.rate || 1) * (o.jitter === false ? 1 : 0.94 + Math.random() * 0.12);
  s.loop = !!o.loop;
  const g = ctx.createGain(); g.gain.value = o.vol == null ? 1 : o.vol;
  s.connect(g);
  if (o.pos) { const p = panner(o.pos); g.connect(p); p.connect(sfxBus); } else g.connect(sfxBus);
  s.start(ctx.currentTime + (o.delay || 0), o.offset || 0);
  return { src: s, gain: g };
}
export const ui = n => play('ui_' + n, { vol: 0.55, jitter: false });

// ---------- live machine noise: PC fan, coil whine, rain, fire ----------
let fan, fanF, whine, rain, rainF, fire;
function noiseBuffer(sec, brown) {
  const b = ctx.createBuffer(2, ctx.sampleRate * sec, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  }
  return b;
}
function startAmbience() {
  const nb = noiseBuffer(4, false), brown = noiseBuffer(4, true);
  // fan: pink-ish noise through a band-pass; spins up as the PC suffers
  const fs = ctx.createBufferSource(); fs.buffer = brown; fs.loop = true;
  fanF = ctx.createBiquadFilter(); fanF.type = 'bandpass'; fanF.frequency.value = 260; fanF.Q.value = 0.6;
  fan = ctx.createGain(); fan.gain.value = 0.05;
  const hum = ctx.createOscillator(); hum.frequency.value = 118; const hg = ctx.createGain(); hg.gain.value = 0.006;
  hum.connect(hg); hg.connect(fan);
  fs.connect(fanF); fanF.connect(fan);
  const fp = panner({ x: 1.15, y: 0.3, z: -2.55 }); fp.refDistance = 2.5; fan.connect(fp); fp.connect(sfxBus);
  fs.start(); hum.start();
  // coil whine: the real high whistle GPUs make when they work flat out
  const w = ctx.createOscillator(); w.type = 'sine'; w.frequency.value = 8200;
  const w2 = ctx.createOscillator(); w2.type = 'sine'; w2.frequency.value = 11; const w2g = ctx.createGain(); w2g.gain.value = 600;
  w2.connect(w2g); w2g.connect(w.frequency);
  whine = ctx.createGain(); whine.gain.value = 0;
  w.connect(whine); const wp = panner({ x: 1.15, y: 0.3, z: -2.55 }); whine.connect(wp); wp.connect(sfxBus); w.start(); w2.start();
  // rain outside the window
  const rs = ctx.createBufferSource(); rs.buffer = nb; rs.loop = true;
  rainF = ctx.createBiquadFilter(); rainF.type = 'lowpass'; rainF.frequency.value = 2400;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300;
  rain = ctx.createGain(); rain.gain.value = 0;
  rs.connect(hp); hp.connect(rainF); rainF.connect(rain);
  const rp = panner({ x: -3.6, y: 1.5, z: 0 }); rp.refDistance = 3; rain.connect(rp); rp.connect(sfxBus); rs.start();
}
/** load 0..1 (how hard the PC works), storm 0..3, candles count */
export function setMachine(load, storm, candles) {
  if (!ctx || !fan) return;
  const t = ctx.currentTime;
  fan.gain.setTargetAtTime(0.05 + load * 0.5, t, 0.6);
  fanF.frequency.setTargetAtTime(240 + load * 900, t, 0.8);
  whine.gain.setTargetAtTime(load > 0.55 ? (load - 0.55) * 0.012 : 0, t, 0.4);
  rain.gain.setTargetAtTime([0, 0.25, 0.5, 0.85][storm] || 0, t, 0.8);
  rainF.frequency.setTargetAtTime(1600 + storm * 1200, t, 0.5);
  if (candles > 0 && !fire) { fire = play('fire_0', { pos: { x: -1.2, y: 0.5, z: 0.6 }, vol: 0, loop: true }); }
  if (fire) fire.gain.gain.setTargetAtTime(Math.min(0.5, candles * 0.012), t, 0.5);
}
export function thunder(dist) {
  if (!ctx) return;
  const len = 4 + Math.random() * 3, b = ctx.createBuffer(2, ctx.sampleRate * len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let last = 0;
    for (let i = 0; i < d.length; i++) {
      const tt = i / ctx.sampleRate;
      const env = (tt < 0.06 ? tt / 0.06 : Math.exp(-(tt - 0.06) * (0.9 + Math.random() * 0.02))) * (0.6 + 0.4 * Math.sin(tt * 7 + c));
      last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04; d[i] = last * 6 * env;
    }
  }
  const s = ctx.createBufferSource(); s.buffer = b;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900 - dist * 500;
  const g = ctx.createGain(); g.gain.value = 1.1 - dist * 0.5;
  s.connect(f); f.connect(g); g.connect(sfxBus); s.start(ctx.currentTime + dist * 1.2);
}

// ---------- music ----------
let chillG, overG;
function startMusic(chill, over) {
  const t = ctx.currentTime + 0.1;
  const mk = (buf, v) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; const g = ctx.createGain(); g.gain.value = v; s.connect(g); g.connect(musicBus); s.start(t); return g; };
  chillG = mk(chill, 0.9); overG = mk(over, 0.0);
}
/** 0 = calm lo-fi, 1 = full overclock */
export function setIntensity(x) {
  if (!ctx || !chillG) return;
  const t = ctx.currentTime;
  chillG.gain.setTargetAtTime(0.9 * Math.cos(x * Math.PI / 2) + 0.15, t, 1.2);
  overG.gain.setTargetAtTime(0.85 * Math.sin(x * Math.PI / 2), t, 1.2);
}
export function duckMusic(on) { if (ctx) musicBus.gain.setTargetAtTime(on ? vol.music * 0.15 : vol.music, ctx.currentTime, 0.3); }

// An original 16-bar progression in A minor at 84 BPM (swung).
const BPM = 84, BEAT = 60 / BPM, BARS = 16, LEN = BARS * 4 * BEAT;
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
// each bar: [bass root, chord tones]
const PROG = [
  [41, [57, 60, 64, 67]],   // Fmaj9-ish
  [40, [55, 59, 62, 67]],   // Em7
  [45, [55, 60, 64, 71]],   // Am9
  [43, [55, 59, 64, 69]],   // Am/G
  [38, [53, 57, 60, 64]],   // Dm9
  [43, [53, 57, 59, 64]],   // G13
  [36, [55, 59, 62, 64]],   // Cmaj9
  [40, [56, 59, 62, 65]],   // E7b9
];
const MELODY = [ // [bar, beat, midi, length in beats] — plays in bars 8..15
  [8, 0, 76, 1.5], [8, 1.5, 74, 0.5], [8, 2, 72, 1], [8, 3, 71, 1], [9, 0, 72, 2], [9, 2.5, 67, 1.5],
  [10, 0, 69, 1], [10, 1, 72, 1], [10, 2, 76, 2], [11, 0, 74, 1.5], [11, 1.5, 72, 0.5], [11, 2, 71, 2],
  [12, 0, 69, 1.5], [12, 1.5, 72, 0.5], [12, 2, 74, 1], [12, 3, 76, 1], [13, 0, 74, 2], [13, 2.5, 71, 1.5],
  [14, 0, 72, 1], [14, 1, 71, 1], [14, 2, 67, 2], [15, 0, 68, 1.5], [15, 1.5, 71, 0.5], [15, 2, 74, 2],
];
const swing = (beat16) => (beat16 % 2 === 1 ? 0.09 : 0);

async function renderSong(overclock) {
  const sr = 44100;
  const oc = new OfflineAudioContext(2, Math.ceil(sr * LEN), sr);
  const out = oc.createGain(); out.gain.value = 0.55;
  // a little room: two short feedback delays
  const verbIn = oc.createGain(); verbIn.gain.value = 0.18;
  for (const [dt, fb, pan] of [[0.137, 0.42, -0.5], [0.191, 0.38, 0.5]]) {
    const d = oc.createDelay(1); d.delayTime.value = dt; const g = oc.createGain(); g.gain.value = fb;
    const lp = oc.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2500;
    const p = oc.createStereoPanner(); p.pan.value = pan;
    verbIn.connect(d); d.connect(lp); lp.connect(g); g.connect(d); lp.connect(p); p.connect(out);
  }
  out.connect(oc.destination);
  const noise = (() => { const b = oc.createBuffer(1, sr, sr), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
  const env = (g, t, a, peak, dec, sus = 0, rel = 0.1, len = 0) => {
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(sus * peak, t + a, dec);
    if (len) { g.gain.setTargetAtTime(0, t + len, rel); }
  };
  const kick = (t, v = 1) => {
    const o = oc.createOscillator(), g = oc.createGain();
    o.frequency.setValueAtTime(overclock ? 150 : 120, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + (overclock ? 0.45 : 0.35));
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.5);
  };
  const snare = (t, v = 0.5) => {
    const s = oc.createBufferSource(); s.buffer = noise; const f = oc.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.7;
    const g = oc.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    s.connect(f); f.connect(g); g.connect(out); g.connect(verbIn); s.start(t, Math.random() * 0.5); s.stop(t + 0.3);
    const o = oc.createOscillator(); o.frequency.value = 190; const og = oc.createGain(); og.gain.setValueAtTime(v * 0.5, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.12);
  };
  const hat = (t, v = 0.12, open = false) => {
    const s = oc.createBufferSource(); s.buffer = noise; const f = oc.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7500;
    const g = oc.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + (open ? 0.25 : 0.05));
    const p = oc.createStereoPanner(); p.pan.value = 0.25;
    s.connect(f); f.connect(g); g.connect(p); p.connect(out); s.start(t, Math.random() * 0.5); s.stop(t + 0.3);
  };
  // electric piano: FM bell tone with soft attack and tremolo
  const ep = (t, n, len, v = 0.09) => {
    const f = midi(n), c = oc.createOscillator(), m = oc.createOscillator(), mg = oc.createGain(), g = oc.createGain();
    c.frequency.value = f; m.frequency.value = f; mg.gain.setValueAtTime(f * 2.2, t); mg.gain.exponentialRampToValueAtTime(f * 0.15, t + 0.6);
    m.connect(mg); mg.connect(c.frequency); c.connect(g);
    env(g, t, 0.008, v, 0.9, 0.35, 0.25, len);
    const p = oc.createStereoPanner(); p.pan.value = (n % 7) / 7 - 0.4;
    g.connect(p); p.connect(out); p.connect(verbIn);
    c.start(t); m.start(t); c.stop(t + len + 1.2); m.stop(t + len + 1.2);
  };
  const bass = (t, n, len, v = 0.32) => {
    const o = oc.createOscillator(); o.type = overclock ? 'sawtooth' : 'triangle'; o.frequency.value = midi(n);
    const lp = oc.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = overclock ? 420 : 600;
    const g = oc.createGain(); env(g, t, 0.01, v, 0.3, 0.6, 0.06, len);
    o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.4);
  };
  const lead = (t, n, len, v = 0.07) => {
    const o = oc.createOscillator(); o.type = 'triangle'; o.frequency.value = midi(n);
    const vib = oc.createOscillator(); vib.frequency.value = 5.2; const vg = oc.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(midi(n) * 0.006, t + 0.4);
    vib.connect(vg); vg.connect(o.frequency);
    const g = oc.createGain(); env(g, t, 0.05, v, 0.5, 0.7, 0.15, len * BEAT);
    o.connect(g); g.connect(out); g.connect(verbIn); o.start(t); vib.start(t); o.stop(t + len * BEAT + 1); vib.stop(t + len * BEAT + 1);
  };
  const arp = (t, n, v = 0.05) => {
    const o = oc.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(n);
    const lp = oc.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 6;
    lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.14);
    const g = oc.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    const p = oc.createStereoPanner(); p.pan.value = Math.sin(t * 3) * 0.6;
    o.connect(lp); lp.connect(g); g.connect(p); p.connect(out); p.connect(verbIn); o.start(t); o.stop(t + 0.25);
  };

  for (let bar = 0; bar < BARS; bar++) {
    const [root, chord] = PROG[bar % 8], t0 = bar * 4 * BEAT;
    if (!overclock) {
      // lo-fi: lazy chords, walking-ish bass, dusty swung drums
      for (const n of chord) ep(t0 + 0.012 * (n % 3), n, BEAT * 1.6);
      for (const n of chord) ep(t0 + BEAT * 2.5 + swing(1) * BEAT, n + (n === chord[3] ? 2 : 0), BEAT * 1.2, 0.06);
      bass(t0, root, BEAT * 1.4); bass(t0 + BEAT * 1.5 + swing(1) * BEAT, root, BEAT * 0.4, 0.22); bass(t0 + BEAT * 2.5, root + 7, BEAT * 1.2, 0.26);
      for (let s = 0; s < 16; s++) {
        const t = t0 + (s / 4 + swing(s % 2 ? 1 : 0) * (s % 2)) * BEAT;
        if (s === 0 || s === 10 || (s === 7 && bar % 2)) kick(t, s === 0 ? 0.9 : 0.7);
        if (s === 4 || s === 12) snare(t, 0.38);
        if (s % 2 === 0) hat(t, s % 4 === 0 ? 0.08 : 0.05); else if (Math.random() < 0.35) hat(t, 0.03);
      }
      for (const [b, bt, n, l] of MELODY) if (b === bar) lead(t0 + bt * BEAT, n, l);
    } else {
      // overclock: four-on-the-floor, 16th arps, saw bass — same chords so the two stems blend
      for (let q = 0; q < 4; q++) kick(t0 + q * BEAT, 1);
      snare(t0 + BEAT, 0.42); snare(t0 + BEAT * 3, 0.42);
      for (let s = 0; s < 16; s++) {
        const t = t0 + s / 4 * BEAT;
        hat(t, s % 4 === 2 ? 0.14 : 0.06, s % 4 === 2);
        const pat = [0, 1, 2, 3, 2, 1, 3, 2];
        arp(t, chord[pat[s % 8]] + 12);
        if (s % 2 === 0) bass(t, root - (s % 4 === 2 ? 0 : 12) + 12, BEAT * 0.22, 0.2);
      }
      for (const n of chord) ep(t0, n, BEAT * 3.5, 0.04);
    }
  }
  return oc.startRendering();
}
