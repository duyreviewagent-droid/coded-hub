// human-WAR — all sound. Recorded footsteps (Kenney CC0) and recorded voices (Kokoro, made offline by
// tools/voice.py) through a live mix; everything else is synthesised with Web Audio:
//  - gunshots built from layers (supersonic crack, chamber boom, action clatter) with a long outdoor tail
//    that echoes off the hills; far-away shots arrive late (sound travels 343 m/s) and dull;
//  - explosions with a sub drop, a roar, debris raining down, and ringing ears when one is close;
//  - bullets cracking past your head, impacts on dirt, metal, wood and brick, brass tinkling;
//  - magazines, bolts, pumps, grenade pins and spoons, the rocket's whoosh;
//  - wind, birds and distant artillery; and a score: calm at the range, a war theme on the battlefield that
//    swells with the fighting, and stings for flags, victory, defeat and a tie.
let ctx = null, master, sfxBus, musicBus, voiceBus, radioBus, reverb, farVerb, meter, duck, muffle;
let noiseBuf = null, brownBuf = null, started = false, paused = false;
let windG, windF, breathF, breathG, heartT = 0;
const S = { music: 0.7, sfx: 1 };
const L = { x: 0, y: 1.6, z: 0, yaw: 0 };
let mode = 'title';

function makeNoise(seconds, brown) {
  const b = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  }
  return b;
}
// open country: a short early slap, then echoes coming back off the hills over a couple of seconds
function makeOutdoor(seconds, echoes = 10, decay = 1.6) {
  const sr = ctx.sampleRate, len = sr * seconds, b = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) { const t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * decay) * 0.25 * (t < 0.01 ? t / 0.01 : 1); }
    for (let k = 0; k < echoes; k++) {
      const at = Math.floor((0.12 + Math.random() * (seconds * 0.6)) * sr), g = (0.5 - k * 0.035) * (Math.random() < 0.5 ? -1 : 1), w = 200 + Math.random() * 600;
      for (let j = 0; j < w && at + j < len; j++) d[at + j] += g * (Math.random() * 2 - 1) * Math.exp(-j / (w * 0.3));
    }
    let lp = 0; for (let i = 0; i < len; i++) { const a = 0.32 - 0.26 * Math.min(1, i / len * 2); lp += (d[i] - lp) * a; d[i] = lp; }
  }
  return b;
}

export function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  const wake = () => { if (ctx.state !== 'running') ctx.resume(); };
  addEventListener('keydown', wake); addEventListener('pointerdown', wake);
  master = ctx.createGain(); master.gain.value = 0.95;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.002; comp.release.value = 0.3;
  const makeup = ctx.createGain(); makeup.gain.value = 1.7;
  const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -2; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.1;
  master.connect(comp).connect(makeup).connect(limit).connect(ctx.destination);
  meter = ctx.createAnalyser(); meter.fftSize = 2048; limit.connect(meter);
  // everything except the music goes through "muffle": a blast close by dulls your hearing for a moment
  muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 20000; muffle.Q.value = 0.5;
  duck = ctx.createGain(); duck.gain.value = 1;
  muffle.connect(duck).connect(master);
  reverb = ctx.createConvolver(); reverb.buffer = makeOutdoor(2.2, 6, 2.4);
  const rv = ctx.createGain(); rv.gain.value = 0.45; reverb.connect(rv).connect(muffle);
  farVerb = ctx.createConvolver(); farVerb.buffer = makeOutdoor(3.4, 14, 1.2);
  const fv = ctx.createGain(); fv.gain.value = 0.55; farVerb.connect(fv).connect(muffle);
  sfxBus = ctx.createGain(); sfxBus.gain.value = S.sfx; sfxBus.connect(muffle);
  const sr = ctx.createGain(); sr.gain.value = 0.22; sfxBus.connect(sr).connect(reverb);
  musicBus = ctx.createGain(); musicBus.gain.value = S.music * 1.3; musicBus.connect(master);
  const mr = ctx.createGain(); mr.gain.value = 0.35; musicBus.connect(mr).connect(reverb);
  voiceBus = ctx.createGain(); voiceBus.gain.value = 1.4; voiceBus.connect(sfxBus);
  // the radio: a small speaker on your vest
  radioBus = ctx.createGain(); radioBus.gain.value = 1.0;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 380; hp.Q.value = 0.7;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3300; lp.Q.value = 0.9;
  const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1700; pk.gain.value = 6; pk.Q.value = 1.2;
  const ws = ctx.createWaveShaper(); const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 2.4) / Math.tanh(2.4); } ws.curve = curve;
  const rg = ctx.createGain(); rg.gain.value = 1.3;
  radioBus.connect(hp).connect(pk).connect(ws).connect(lp).connect(rg).connect(master);
  noiseBuf = makeNoise(4, false); brownBuf = makeNoise(4, true);
  Promise.all([0, 1, 2, 3, 4].map(i => fetch(`sounds/step${i}.wav`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))))
    .then(bs => { stepBufs = bs; }).catch(e => console.log('steps not loaded', e));
  loadVoices();
}
export const ready = () => !!ctx;
export const now = () => ctx ? ctx.currentTime : 0;

// ---------------------------------------------------------------- listener + positional sources
export function listener(x, y, z, yaw) {
  L.x = x; L.y = y; L.z = z; L.yaw = yaw;
  if (!ctx) return;
  const l = ctx.listener, t = ctx.currentTime;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  if (l.positionX) { l.positionX.setTargetAtTime(x, t, 0.02); l.positionY.setTargetAtTime(y, t, 0.02); l.positionZ.setTargetAtTime(z, t, 0.02); l.forwardX.setTargetAtTime(fx, t, 0.02); l.forwardY.setTargetAtTime(0, t, 0.02); l.forwardZ.setTargetAtTime(fz, t, 0.02); l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; }
  else { l.setPosition(x, y, z); l.setOrientation(fx, 0, fz, 0, 1, 0); }
}
function at(pos, dest = sfxBus, ref = 3, roll = 1) {
  if (!pos) return dest;
  const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 600;
  if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y ?? 1; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y ?? 1, pos.z);
  p.connect(dest); return p;
}
const dist = pos => pos ? Math.hypot(pos.x - L.x, pos.z - L.z) : 0;

// ---------------------------------------------------------------- building blocks
let stepBufs = null, lastStep = -1;
function recorded(t, { gain = 1, rate = 1, pan = 0, lp = 18000, pos = null }) {
  let i; do { i = Math.floor(Math.random() * stepBufs.length); } while (i === lastStep && stepBufs.length > 1);
  lastStep = i;
  const s = ctx.createBufferSource(); s.buffer = stepBufs[i]; s.playbackRate.value = rate;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp;
  const g = ctx.createGain(); g.gain.value = gain;
  if (pos) s.connect(f).connect(g).connect(at(pos));
  else { const p = ctx.createStereoPanner(); p.pan.value = pan; s.connect(f).connect(g).connect(p).connect(sfxBus); }
  s.start(t);
}
function out(pos, dest = sfxBus, pan = 0, ref = 3, roll = 1) { if (pos) return at(pos, dest, ref, roll); if (!pan) return dest; const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(dest); return p; }
function burst(t, { f = 1000, q = 1, type = 'bandpass', a = 0.002, d = 0.05, g = 0.5, pan = 0, dest = sfxBus, pos = null, sweep = 0, ref = 3, brown = false }) {
  const s = ctx.createBufferSource(); s.buffer = brown ? brownBuf : noiseBuf;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (sweep) fl.frequency.exponentialRampToValueAtTime(Math.max(30, f * sweep), t + a + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  s.connect(fl).connect(e).connect(out(pos, dest, pan, ref));
  s.start(t, Math.random() * 3); s.stop(t + a + d + 0.05);
  return e;
}
function thump(t, f0, f1, d, g, { pan = 0, pos = null, dest = sfxBus, type = 'sine', ref = 3 } = {}) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.003); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(e).connect(out(pos, dest, pan, ref)); o.start(t); o.stop(t + d + 0.02);
}
function tone(t, f, d, g, type = 'sine', dest = sfxBus, pos = null, a = 0.004) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(e).connect(pos ? at(pos, dest) : dest); o.start(t); o.stop(t + d + 0.03);
}
function click(t, f, g, pos, pan = 0) { burst(t, { f, q: 3, d: 0.012, g, pos, pan }); }

// ---------------------------------------------------------------- footsteps, body
const SURF = { grass: { lp: 3200, rate: 0.85, g: 0.8 }, dirt: { lp: 5200, rate: 0.9, g: 0.95 }, mud: { lp: 1800, rate: 0.75, g: 0.9 }, concrete: { lp: 16000, rate: 1, g: 1 }, gravel: { lp: 9000, rate: 1.05, g: 1.1 }, metal: { lp: 16000, rate: 1.2, g: 1 }, wood: { lp: 7000, rate: 0.9, g: 1 } };
export function step({ speed = 1.4, run = 0, crouch = 0, side = 0, pan = 0, pos = null, surface = 'grass', heavy = 1, mine = false }) {
  if (!ctx || paused) return;
  if (pos && dist(pos) > 45) return;
  const t = ctx.currentTime + 0.005, r = () => 0.85 + Math.random() * 0.3, sf = SURF[surface] || SURF.grass;
  const loud = (mine ? 2.0 : 2.4) * heavy * (0.35 + Math.min(speed, 5) * 0.12 + run * 0.25) * (1 - crouch * 0.55) * r() * sf.g;
  if (stepBufs) recorded(t, { gain: loud * 0.7, rate: sf.rate * (0.92 + run * 0.12) * (0.94 + Math.random() * 0.12), pan, lp: sf.lp, pos });
  thump(t, 90 * r(), 40, 0.08, loud * 0.3, { pan, pos });
  // kit rattle: mags in pouches, the sling
  if (run > 0.3 && Math.random() < 0.6) burst(t + 0.02, { f: 4200, q: 2, d: 0.03, g: loud * 0.08, pan, pos });
  if (surface === 'grass') burst(t, { f: 2600, q: 0.8, d: 0.09, g: loud * 0.12, pan, pos });
}
export function land(impact = 3, mine = true, pos = null) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.005, g = Math.min(1, impact / 5);
  if (stepBufs) { recorded(t, { gain: 1.1 * g + 0.3, rate: 0.85, pan: -0.1, lp: 6000, pos }); recorded(t + 0.03, { gain: g + 0.2, rate: 0.8, pan: 0.1, lp: 6000, pos }); }
  thump(t, 110, 36, 0.16, 0.5 * g + 0.15, { pos });
  burst(t + 0.01, { f: 3800, q: 1.5, d: 0.06, g: 0.12, pos });
}
export function bodyFall(pos, g = 1) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.01;
  thump(t, 120, 40, 0.2, 0.6 * g, { pos }); burst(t, { f: 700, q: 0.8, d: 0.15, g: 0.35 * g, pos }); burst(t + 0.06, { f: 4000, q: 2, d: 0.05, g: 0.12 * g, pos });
}
let breathPh = 0, lastT = 0;
export function body({ speed, exertion, hurt = 0 }) {
  if (!ctx || !breathG || paused) return;
  const nw = ctx.currentTime, dt = Math.min(0.1, nw - lastT || 0.016); lastT = nw;
  breathPh = (breathPh + dt * (0.24 + exertion * 0.6 + hurt * 0.3)) % 1;
  let env, f;
  if (breathPh < 0.42) { env = Math.sin(breathPh / 0.42 * Math.PI) * 0.6; f = 1400; } else if (breathPh < 0.9) { env = Math.sin((breathPh - 0.42) / 0.48 * Math.PI); f = 750; } else { env = 0; f = 900; }
  breathG.gain.setTargetAtTime(env * (0.01 + exertion * exertion * 0.22 + hurt * 0.12), nw, 0.05);
  breathF.frequency.setTargetAtTime(f + exertion * 300, nw, 0.08);
  // heartbeat when badly hurt
  if (hurt > 0.35) { heartT -= dt; if (heartT <= 0) { heartT = 0.85 - hurt * 0.3; thump(nw + 0.01, 60, 38, 0.14, 0.35 * hurt); thump(nw + 0.2, 55, 36, 0.12, 0.25 * hurt); } }
  void speed;
}

// ---------------------------------------------------------------- guns
// profiles: crack (high transient), boom (body), low (sub thump), mech (action), tail (how much echo)
const GUN = {
  pistol: { crack: 0.8, crackF: 2600, boom: 0.6, boomF: 900, low: 0.4, lowF: 140, d: 0.09, mech: 0.25, tail: 0.6 },
  rifle: { crack: 1.0, crackF: 3200, boom: 0.75, boomF: 700, low: 0.55, lowF: 120, d: 0.11, mech: 0.3, tail: 0.85 },
  ak: { crack: 0.9, crackF: 2700, boom: 0.95, boomF: 560, low: 0.7, lowF: 105, d: 0.13, mech: 0.32, tail: 0.95 },
  lmg: { crack: 0.95, crackF: 3000, boom: 0.85, boomF: 620, low: 0.6, lowF: 110, d: 0.11, mech: 0.22, tail: 0.85 },
  shotgun: { crack: 0.7, crackF: 2000, boom: 1.2, boomF: 420, low: 1.0, lowF: 85, d: 0.2, mech: 0.1, tail: 1.1 },
  sniper: { crack: 1.25, crackF: 3600, boom: 1.1, boomF: 480, low: 0.9, lowF: 90, d: 0.18, mech: 0.1, tail: 1.4 },
};
let lastGun = 0;
export function gun(kind, pos = null) {
  if (!ctx || paused) return;
  const nw = ctx.currentTime;
  if (kind === 'rpg') return rocketLaunch(pos);
  const P = GUN[kind] || GUN.rifle, d = dist(pos);
  if (pos && d > 260) return;
  // far shots arrive late and lose their top end
  const delay = pos ? d / 343 : 0, t = nw + 0.004 + delay;
  const far = pos ? Math.min(1, d / 120) : 0, mine = !pos;
  const v = (0.9 + Math.random() * 0.2) * (mine ? 1 : 1.25);
  const lpF = 20000 * Math.pow(0.08, far);
  const bus = ctx.createBiquadFilter(); bus.type = 'lowpass'; bus.frequency.value = lpF;
  const g = ctx.createGain(); g.gain.value = 1;
  bus.connect(g);
  if (pos) { const p = at(pos, sfxBus, 6, 0.9); g.connect(p); const fs = ctx.createGain(); fs.gain.value = 0.25 + far * 0.6; g.connect(fs).connect(at(pos, farVerb, 6, 0.6)); }
  else { g.connect(sfxBus); const fs = ctx.createGain(); fs.gain.value = 0.35 * P.tail; g.connect(fs).connect(farVerb); }
  const crack = ctx.createBufferSource(); crack.buffer = noiseBuf;
  const cf = ctx.createBiquadFilter(); cf.type = 'highpass'; cf.frequency.value = P.crackF; const ce = ctx.createGain();
  ce.gain.setValueAtTime(0, t); ce.gain.linearRampToValueAtTime(P.crack * v * 1.1, t + 0.0008); ce.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
  crack.connect(cf).connect(ce).connect(bus); crack.start(t, Math.random() * 3); crack.stop(t + 0.08);
  const boom = ctx.createBufferSource(); boom.buffer = noiseBuf;
  const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.setValueAtTime(P.boomF * 1.6, t); bf.frequency.exponentialRampToValueAtTime(P.boomF * 0.5, t + P.d); bf.Q.value = 0.7;
  const be = ctx.createGain(); be.gain.setValueAtTime(0, t); be.gain.linearRampToValueAtTime(P.boom * v * 1.2, t + 0.002); be.gain.exponentialRampToValueAtTime(0.0001, t + P.d * 1.6);
  boom.connect(bf).connect(be).connect(bus); boom.start(t, Math.random() * 3); boom.stop(t + P.d * 2);
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(P.lowF * 1.8, t); o.frequency.exponentialRampToValueAtTime(P.lowF * 0.4, t + P.d * 1.4);
  const oe = ctx.createGain(); oe.gain.setValueAtTime(0, t); oe.gain.linearRampToValueAtTime(P.low * v * (mine ? 1.1 : 0.7), t + 0.002); oe.gain.exponentialRampToValueAtTime(0.0001, t + P.d * 1.8);
  o.connect(oe).connect(bus); o.start(t); o.stop(t + P.d * 2);
  // saturate own shots a little: they should feel punchy
  if (mine && P.mech) { click(t + 0.02, 3800, P.mech * 0.5, null, 0.15); click(t + 0.045, 2600, P.mech * 0.35, null, 0.1); }
  lastGun = nw;
}
function rocketLaunch(pos) {
  const t = ctx.currentTime + 0.005 + (pos ? dist(pos) / 343 : 0);
  burst(t, { f: 300, type: 'lowpass', d: 0.4, g: 1.2, pos, brown: true, ref: 6 });
  burst(t, { f: 900, q: 0.6, d: 0.9, g: 0.9, pos, sweep: 3, ref: 6 });
  burst(t + 0.05, { f: 2500, q: 0.4, d: 1.4, g: 0.45, pos, sweep: 0.4, ref: 6 });
  thump(t, 90, 30, 0.4, 0.9, { pos, ref: 6 });
}
export function rocketFly(pos) { if (!ctx || paused) return; burst(ctx.currentTime, { f: 1500, q: 0.7, d: 0.25, g: 0.25, pos, sweep: 0.8, ref: 4 }); }
// a bullet cracking past your head, from the side it passed
export function whiz(pos, close = 1) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.002;
  burst(t, { f: 5200, type: 'highpass', d: 0.018, g: 0.9 * close, pos, ref: 1.5 });
  burst(t + 0.003, { f: 2400 + Math.random() * 1200, q: 3, d: 0.12, g: 0.3 * close, pos, sweep: 0.55, ref: 1.5 });
}
// ---- impacts ----
export function impact(pos, mat = 'dirt', loud = 1) {
  if (!ctx || paused) return;
  const d = dist(pos); if (d > 80) return;
  const t = ctx.currentTime + 0.003 + d / 343;
  if (mat === 'metal' || mat === 'barrel') { tone(t, 1800 + Math.random() * 1600, 0.25, 0.22 * loud, 'triangle', sfxBus, pos); burst(t, { f: 5000, q: 2, d: 0.03, g: 0.35 * loud, pos }); }
  else if (mat === 'wood' || mat === 'paper') { burst(t, { f: 900, q: 1.5, d: 0.05, g: 0.4 * loud, pos }); thump(t, 300, 120, 0.05, 0.2 * loud, { pos }); }
  else if (mat === 'concrete' || mat === 'brick' || mat === 'rock') { burst(t, { f: 2200, q: 1.2, d: 0.05, g: 0.45 * loud, pos }); burst(t + 0.01, { f: 6000, q: 1, d: 0.08, g: 0.12 * loud, pos }); }
  else if (mat === 'flesh') { thump(t, 160, 60, 0.08, 0.5 * loud, { pos }); burst(t, { f: 500, q: 1, d: 0.06, g: 0.4 * loud, pos }); }
  else if (mat === 'cloth' || mat === 'sand') { burst(t, { f: 600, q: 0.7, d: 0.08, g: 0.4 * loud, pos }); }
  else { burst(t, { f: 700, q: 0.6, d: 0.08, g: 0.45 * loud, pos }); burst(t, { f: 3000, q: 0.8, d: 0.04, g: 0.15 * loud, pos }); }
}
export function plateDing(pos, big = 1) { if (!ctx || paused) return; const t = ctx.currentTime + 0.003 + dist(pos) / 343; for (const [f, g, dd] of [[1180, 0.4, 1.4], [2950, 0.18, 0.9], [4410, 0.08, 0.5]]) tone(t, f / big, dd, g, 'sine', sfxBus, pos, 0.001); }
export function paperHit(pos) { if (!ctx || paused) return; const t = ctx.currentTime + 0.003 + dist(pos) / 343; burst(t, { f: 1800, q: 0.8, d: 0.03, g: 0.25, pos }); thump(t, 220, 90, 0.05, 0.12, { pos }); }
export function popClack(pos, up = true) { if (!ctx || paused) return; const t = ctx.currentTime + 0.005; thump(t, up ? 260 : 180, 80, 0.12, 0.3, { pos }); burst(t, { f: 1400, q: 1.5, d: 0.06, g: 0.3, pos }); }
export function bell() { if (!ctx) return; const t = ctx.currentTime + 0.01; for (const [f, g] of [[880, 0.35], [2215, 0.15], [3520, 0.06]]) tone(t, f, 2.2, g, 'sine', sfxBus, null, 0.001); }
export function hitmarker(kill = false, head = false) {
  if (!ctx) return;
  const t = ctx.currentTime + 0.01;
  tone(t, head ? 2600 : 1900, 0.06, 0.13, 'triangle');
  if (kill) { tone(t + 0.05, 1300, 0.12, 0.12, 'triangle'); tone(t + 0.1, 1700, 0.18, 0.1, 'triangle'); }
}
export function hurt(g = 1, dir = 0) {
  if (!ctx || paused) return;
  const t = ctx.currentTime + 0.005;
  thump(t, 140, 50, 0.18, 0.6 * g, { pan: dir * 0.6 }); burst(t, { f: 400, q: 0.7, d: 0.12, g: 0.4 * g, pan: dir * 0.6 });
  dull(0.12 + g * 0.2, 2500);
}
export function shellLand(pos, big = false) { if (!ctx || paused || dist(pos) > 14) return; const t = ctx.currentTime + 0.002; tone(t, (big ? 2400 : 5200) + Math.random() * 900, big ? 0.08 : 0.12, big ? 0.05 : 0.06, 'triangle', sfxBus, pos, 0.001); }

// ---- the weapon handling ----
export function mech(kind, pos = null) {
  if (!ctx || paused) return;
  if (pos && dist(pos) > 25) return;
  const t = ctx.currentTime + 0.005;
  switch (kind) {
    case 'magOut': click(t, 2200, 0.35, pos); burst(t + 0.03, { f: 900, q: 1, d: 0.06, g: 0.25, pos }); break;
    case 'magIn': click(t, 1800, 0.45, pos); thump(t, 400, 150, 0.04, 0.3, { pos }); click(t + 0.04, 3200, 0.3, pos); break;
    case 'charge': click(t, 2600, 0.4, pos); burst(t + 0.02, { f: 1600, q: 2, d: 0.05, g: 0.3, pos }); click(t + 0.11, 2000, 0.5, pos); thump(t + 0.11, 500, 180, 0.04, 0.25, { pos }); break;
    case 'bolt': click(t, 2400, 0.4, pos); burst(t + 0.05, { f: 1300, q: 2, d: 0.08, g: 0.35, pos }); click(t + 0.2, 1900, 0.45, pos); click(t + 0.32, 2600, 0.4, pos); break;
    case 'pump': burst(t, { f: 900, q: 1.5, d: 0.08, g: 0.45, pos }); click(t + 0.08, 1500, 0.5, pos); burst(t + 0.16, { f: 1100, q: 1.5, d: 0.07, g: 0.45, pos }); click(t + 0.23, 2100, 0.55, pos); break;
    case 'shell': click(t, 2000, 0.35, pos); burst(t + 0.02, { f: 700, q: 1, d: 0.05, g: 0.2, pos }); break;
    case 'dry': click(t, 3000, 0.4, pos); break;
    case 'switch': burst(t, { f: 1200, q: 0.8, d: 0.12, g: 0.18, pos }); click(t + 0.12, 2600, 0.25, pos); break;
    case 'pin': tone(t, 4200, 0.25, 0.08, 'sine', sfxBus, pos); click(t, 5000, 0.2, pos); break;
    case 'spoon': tone(t, 3100, 0.18, 0.08, 'triangle', sfxBus, pos); break;
    case 'bounce': click(t, 1600, 0.3, pos); thump(t, 300, 120, 0.05, 0.2, { pos }); break;
    case 'rocketIn': burst(t, { f: 600, q: 1, d: 0.15, g: 0.3, pos }); click(t + 0.15, 1400, 0.45, pos); break;
    case 'pickup': burst(t, { f: 1000, q: 0.8, d: 0.1, g: 0.25, pos }); click(t + 0.08, 2400, 0.3, pos); click(t + 0.2, 1800, 0.3, pos); break;
  }
}
// ---------------------------------------------------------------- explosions
export function explosion(pos, power = 1) {
  if (!ctx || paused) return;
  const d = dist(pos), delay = d / 343, t = ctx.currentTime + 0.005 + delay;
  const far = Math.min(1, d / 160);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000 * Math.pow(0.06, far);
  const g = ctx.createGain(); g.gain.value = 1.4 * power;
  const p = at(pos, sfxBus, 10, 0.8); lp.connect(g).connect(p);
  const fs = ctx.createGain(); fs.gain.value = 0.6 + far * 0.6; g.connect(fs).connect(at(pos, farVerb, 10, 0.5));
  // the crack of the blast, the roar, the sub drop
  const n1 = ctx.createBufferSource(); n1.buffer = noiseBuf; const e1 = ctx.createGain(); e1.gain.setValueAtTime(0, t); e1.gain.linearRampToValueAtTime(1, t + 0.002); e1.gain.exponentialRampToValueAtTime(0.0001, t + 0.12); n1.connect(e1).connect(lp); n1.start(t, Math.random() * 2); n1.stop(t + 0.2);
  const n2 = ctx.createBufferSource(); n2.buffer = brownBuf; const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.setValueAtTime(1600, t); f2.frequency.exponentialRampToValueAtTime(140, t + 2.2);
  const e2 = ctx.createGain(); e2.gain.setValueAtTime(0, t); e2.gain.linearRampToValueAtTime(1.8, t + 0.01); e2.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
  n2.connect(f2).connect(e2).connect(lp); n2.start(t, Math.random() * 1); n2.stop(t + 2.8);
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(80, t); o.frequency.exponentialRampToValueAtTime(22, t + 1.4);
  const oe = ctx.createGain(); oe.gain.setValueAtTime(0, t); oe.gain.linearRampToValueAtTime(1.3, t + 0.006); oe.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
  o.connect(oe).connect(lp); o.start(t); o.stop(t + 1.7);
  // debris raining back down
  for (let i = 0; i < 10 * power; i++) { const tt = t + 0.4 + Math.random() * 1.4; burst(tt, { f: 600 + Math.random() * 2500, q: 1.2, d: 0.03 + Math.random() * 0.05, g: 0.12 * (1 - far), pos: { x: pos.x + (Math.random() - 0.5) * 8, y: 0.2, z: pos.z + (Math.random() - 0.5) * 8 } }); }
  // close: your ears ring and the world goes dull for a moment
  if (d < 14 * power) { const k = 1 - d / (14 * power); dull(1.2 + k * 2.5, 600 + (1 - k) * 2000, t); tinnitus(k, t); }
}
function dull(dur, f, t = ctx.currentTime) {
  muffle.frequency.cancelScheduledValues(t); muffle.frequency.setValueAtTime(Math.min(muffle.frequency.value, f), t);
  muffle.frequency.setTargetAtTime(20000, t + dur * 0.4, dur * 0.35);
}
function tinnitus(k, t) { const o = ctx.createOscillator(); o.frequency.value = 3600 + Math.random() * 600; const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.05 * k, t + 0.05); e.gain.exponentialRampToValueAtTime(0.0001, t + 2.5 + k * 2); o.connect(e).connect(master); o.start(t); o.stop(t + 5); }
export function barrelBoom(pos) { explosion(pos, 1.1); }
export function fire(pos) { if (!ctx || paused) return; burst(ctx.currentTime, { f: 400, q: 0.5, d: 0.6, g: 0.06, pos, brown: true }); }

// ---------------------------------------------------------------- voices
const VB = {};
function loadVoices() {
  fetch('voice/index.json').then(r => r.json()).then(ids => {
    const order = ids.slice().sort((a, b) => (a[0] === 'r' || a[0] === 'c' ? 0 : 1) - (b[0] === 'r' || b[0] === 'c' ? 0 : 1));
    let i = 0;
    const next = () => { if (i >= order.length) return; const id = order[i++]; fetch(`voice/${id}.mp3`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(buf => { VB[id] = buf; }).catch(() => { }).finally(next); };
    for (let k = 0; k < 6; k++) next();
  }).catch(e => console.log('no voices', e));
}
export const hasVoice = id => !!VB[id];
export function say(id, { pos = null, gain = 1, rate = 1 } = {}) {
  if (!ctx || !VB[id] || paused) return 0;
  if (pos && dist(pos) > 60) return 0;
  const t = ctx.currentTime + 0.02;
  const s = ctx.createBufferSource(); s.buffer = VB[id]; s.playbackRate.value = rate;
  const g = ctx.createGain(); g.gain.value = gain;
  s.connect(g).connect(pos ? at(pos, voiceBus, 4) : voiceBus); s.start(t);
  return VB[id].duration / rate;
}
let radioUntil = 0;
export function radio(ids) {
  if (!ctx) return 0;
  let t = Math.max(ctx.currentTime + 0.05, radioUntil + 0.3);
  const t0 = t;
  squelch(t, true); t += 0.15;
  for (const id of ids) { const b = VB[id]; if (!b) continue; const s = ctx.createBufferSource(); s.buffer = b; const g = ctx.createGain(); g.gain.value = 1.1; s.connect(g).connect(radioBus); s.start(t); t += b.duration + 0.06; }
  squelch(t + 0.03, false);
  radioUntil = t + 0.25;
  return { start: t0 - ctx.currentTime, end: radioUntil - ctx.currentTime };
}
function squelch(t, open) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.5;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.005); g.gain.setValueAtTime(0.35, t + (open ? 0.05 : 0.12)); g.gain.exponentialRampToValueAtTime(0.001, t + (open ? 0.09 : 0.18));
  s.connect(f).connect(g).connect(radioBus); s.start(t, Math.random()); s.stop(t + 0.25);
}

// ---------------------------------------------------------------- ambience
export function start() {
  if (started || !ctx) return; started = true;
  const loop = buf => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; return s; };
  const ws = loop(brownBuf);
  windF = ctx.createBiquadFilter(); windF.type = 'bandpass'; windF.frequency.value = 400; windF.Q.value = 0.4;
  windG = ctx.createGain(); windG.gain.value = 0.18;
  ws.connect(windF).connect(windG).connect(sfxBus); ws.start(0, Math.random());
  const bs = loop(noiseBuf);
  breathF = ctx.createBiquadFilter(); breathF.type = 'bandpass'; breathF.frequency.value = 900; breathF.Q.value = 0.8;
  breathG = ctx.createGain(); breathG.gain.value = 0;
  bs.connect(breathF).connect(breathG).connect(sfxBus); bs.start(0, Math.random());
  setInterval(ambient, 700);
  music();
}
let ambT = 0;
function ambient() {
  if (!ctx || paused) return;
  const t = ctx.currentTime;
  windF.frequency.setTargetAtTime(300 + Math.sin(t * 0.13) * 120 + Math.sin(t * 0.37) * 80, t, 1.5);
  windG.gain.setTargetAtTime(0.13 + Math.sin(t * 0.21) * 0.05, t, 1.5);
  ambT -= 0.7;
  if (ambT > 0) return;
  if (mode === 'range' || mode === 'title') {
    // birds, and very far away someone else's range
    ambT = 2 + Math.random() * 5;
    if (Math.random() < 0.6) { const f = 2600 + Math.random() * 1800, p = { x: L.x + (Math.random() - 0.5) * 80, y: 6, z: L.z + (Math.random() - 0.5) * 80 }; for (let i = 0; i < 2 + Math.random() * 4; i++) { const tt = t + i * 0.12; const o = ctx.createOscillator(); o.frequency.setValueAtTime(f, tt); o.frequency.exponentialRampToValueAtTime(f * (1.2 + Math.random() * 0.3), tt + 0.07); const e = ctx.createGain(); e.gain.setValueAtTime(0, tt); e.gain.linearRampToValueAtTime(0.025, tt + 0.01); e.gain.exponentialRampToValueAtTime(0.0001, tt + 0.09); o.connect(e).connect(at(p, sfxBus, 8)); o.start(tt); o.stop(tt + 0.12); } }
  } else if (mode === 'war') {
    // the rest of the war, over the hills: artillery, machine guns, jets
    ambT = 1.5 + Math.random() * 4;
    const a = Math.random() * Math.PI * 2, r = 300 + Math.random() * 500, p = { x: L.x + Math.cos(a) * r, y: 5, z: L.z + Math.sin(a) * r };
    const k = Math.random();
    if (k < 0.45) explosionFar(p);
    else if (k < 0.85) { const n = 4 + Math.floor(Math.random() * 10), gap = 0.07 + Math.random() * 0.05; for (let i = 0; i < n; i++) { const tt = t + i * gap; burst(tt, { f: 500, q: 0.6, d: 0.1, g: 0.25, pos: p, ref: 60 }); } }
    else { burst(t, { f: 700, q: 0.4, d: 6, g: 0.12, pos: p, sweep: 0.3, ref: 80, brown: true }); }
  }
}
function explosionFar(p) { const t = ctx.currentTime; burst(t, { f: 200, type: 'lowpass', d: 2.4, g: 0.6, pos: p, brown: true, ref: 80 }); thump(t, 50, 20, 1.5, 0.35, { pos: p, ref: 80 }); }
export function setMode(m) { mode = m; }
export function setMusic(v) { S.music = v; if (musicBus) musicBus.gain.setTargetAtTime(v * 1.3, ctx.currentTime, 0.3); }
export function setSfx(v) { S.sfx = v; if (sfxBus) sfxBus.gain.setTargetAtTime(v, ctx.currentTime, 0.1); }
export function pause(p) {
  paused = p; if (!ctx) return;
  duck.gain.setTargetAtTime(p ? 0.15 : 1, ctx.currentTime, 0.1);
  if (breathG) breathG.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
}

// ---------------------------------------------------------------- music
// D minor. Range: a slow, steady march bed (pad, low pulse, soft snare rolls). Battlefield: low string
// ostinato, war drums and brass that rise with the fighting around you.
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
let bedG, warG, intensity = 0, intTarget = 0, step16 = 0, nextT = 0, musicOn = true, BPM = 92, SIX = 60 / 92 / 4;
const PROG = [[38, [50, 53, 57, 62]], [34, [50, 53, 58, 62]], [36, [48, 52, 55, 60]], [33, [49, 52, 57, 61]]];   // Dm Bb C A
export function setIntensity(x) { intTarget = Math.max(0, Math.min(1, x)); }
export function musicPlaying(on) { musicOn = on; }
function music() {
  bedG = ctx.createGain(); bedG.gain.value = 1; bedG.connect(musicBus);
  warG = ctx.createGain(); warG.gain.value = 0; warG.connect(musicBus);
  nextT = ctx.currentTime + 0.3;
  setInterval(() => {
    if (!ctx) return;
    intensity += (intTarget - intensity) * (intTarget > intensity ? 0.1 : 0.025);
    const war = mode === 'war';
    bedG.gain.setTargetAtTime(!musicOn ? 0 : paused ? 0.5 : war ? 0.55 * (1 - intensity * 0.5) : 0.9, ctx.currentTime, 0.5);
    warG.gain.setTargetAtTime(!musicOn || paused || !war ? 0 : 0.35 + intensity * 0.65, ctx.currentTime, 0.4);
    while (nextT < ctx.currentTime + 0.35) { sched(nextT, step16); nextT += SIX; step16++; }
  }, 90);
}
function sched(t, s) {
  const bar = Math.floor(s / 16), pos = s % 16, [root, ch] = PROG[Math.floor(bar / 2) % 4];
  if (!musicOn) return;
  // ---- the bed (always) ----
  if (pos === 0 && bar % 2 === 0) padChord(t, ch, SIX * 32, bedG, 0.022);
  if (pos === 0 || pos === 8) bass(t, root, SIX * 7, 0.12, bedG, 220);
  if (mode !== 'war' && bar % 4 === 3 && pos >= 12) snareSoft(t, 0.03 + (pos - 12) * 0.012, bedG);
  if (mode !== 'war' && (pos === 4 || pos === 12)) snareSoft(t, 0.02, bedG);
  // ---- war layer ----
  if (mode !== 'war') return;
  const W = warG, I = intensity;
  // string ostinato: eighths, octave jumps
  if (pos % 2 === 0) stringNote(t, root + 12 + [0, 0, 12, 0, 7, 0, 12, 10][pos / 2], SIX * 1.7, 0.035 + I * 0.03, W);
  // war drums
  if (pos === 0 || pos === 6 || pos === 10) drum(t, 0.5 + I * 0.4, W);
  if (I > 0.3 && (pos === 3 || pos === 13)) drum(t, 0.25 + I * 0.3, W, 1.4);
  if (pos === 4 || pos === 12) snare(t, 0.12 + I * 0.15, W);
  if (I > 0.55 && pos % 2 === 1) snare(t, 0.03 + I * 0.03, W);
  // brass: long chords, then stabs when it's hot
  if (pos === 0 && bar % 2 === 0) brass(t, ch.map(m => m - 12), SIX * 28, 0.03 + I * 0.05, W);
  if (I > 0.5 && pos === 14 && bar % 2 === 1) brass(t, ch, SIX * 2, 0.06 * I, W);
}
function padChord(t, notes, dur, dest, g = 0.02) {
  for (const m of notes) for (const det of [-6, 6]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(350, t); f.frequency.linearRampToValueAtTime(800, t + dur * 0.5); f.frequency.linearRampToValueAtTime(360, t + dur);
    const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + dur * 0.3); e.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(e).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
}
function bass(t, m, d, v, dest, cut = 300, type = 'triangle') {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz(m);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut;
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v, t + 0.01); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(f).connect(e).connect(dest); o.start(t); o.stop(t + d + 0.05);
}
function stringNote(t, m, d, v, dest) {
  for (const det of [-8, 0, 8]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; f.Q.value = 0.6;
    const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v / 2, t + 0.02); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(f).connect(e).connect(dest); o.start(t); o.stop(t + d + 0.05);
  }
}
function brass(t, notes, d, v, dest) {
  for (const m of notes) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(1500, t + Math.min(0.25, d * 0.3)); f.frequency.linearRampToValueAtTime(700, t + d); f.Q.value = 1.5;
    const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v, t + Math.min(0.12, d * 0.3)); e.gain.setValueAtTime(v, t + d * 0.7); e.gain.linearRampToValueAtTime(0.0001, t + d);
    o.connect(f).connect(e).connect(dest); o.start(t); o.stop(t + d + 0.05);
  }
}
function drum(t, v, dest, pitch = 1) {
  const o = ctx.createOscillator(); o.frequency.setValueAtTime(110 * pitch, t); o.frequency.exponentialRampToValueAtTime(42 * pitch, t + 0.35);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v, t + 0.004); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
  o.connect(e).connect(dest); o.start(t); o.stop(t + 0.65);
  burst(t, { f: 180 * pitch, q: 0.8, d: 0.25, g: v * 0.4, dest });
}
function snare(t, v, dest) { burst(t, { f: 2200, q: 0.6, d: 0.14, g: v, dest }); tone(t, 190, 0.08, v * 0.5, 'triangle', dest); }
function snareSoft(t, v, dest) { burst(t, { f: 2600, q: 0.7, d: 0.09, g: v, dest }); }
// stings: flags, victory, defeat, tie
export function sting(kind) {
  if (!ctx) return;
  const t = ctx.currentTime + 0.05, D = musicBus;
  const chord = (notes, at, d, v) => brass(t + at, notes, d, v, D);
  if (kind === 'capture') { chord([62, 66, 69], 0, 0.35, 0.07); chord([67, 71, 74], 0.3, 0.9, 0.08); drum(t, 0.5, D); }
  else if (kind === 'lost') { chord([62, 65, 69], 0, 0.4, 0.07); chord([61, 64, 68], 0.35, 1.0, 0.07); drum(t, 0.4, D, 0.8); }
  else if (kind === 'win') {
    for (let i = 0; i < 10; i++) drum(t + i * 0.07, 0.25 + i * 0.03, D, 1.2);
    chord([50, 57, 62, 66], 0.75, 0.5, 0.09); chord([55, 62, 67, 71], 1.25, 0.5, 0.09); chord([57, 64, 69, 73], 1.75, 0.5, 0.09); chord([50, 57, 62, 66, 69, 74], 2.25, 3.2, 0.1);
    drum(t + 2.25, 0.9, D); bass(t + 2.25, 38, 3, 0.25, D, 400);
  } else if (kind === 'lose') {
    chord([50, 53, 57], 0, 1.4, 0.07); chord([46, 50, 53], 1.3, 1.4, 0.07); chord([45, 49, 52], 2.6, 3.0, 0.08);
    drum(t, 0.6, D, 0.7); drum(t + 2.6, 0.7, D, 0.6); bass(t + 2.6, 33, 3, 0.25, D, 300);
  } else if (kind === 'tie') {
    chord([50, 55, 57], 0, 1.2, 0.07); chord([48, 53, 55], 1.1, 1.2, 0.07); chord([50, 55, 57, 62], 2.2, 2.8, 0.08);
    drum(t, 0.5, D); drum(t + 2.2, 0.5, D);
  } else if (kind === 'start') { drum(t, 0.7, D); drum(t + 0.3, 0.5, D); drum(t + 0.45, 0.5, D); chord([50, 57, 62], 0.6, 1.5, 0.08); }
  else if (kind === 'drill') { tone(t, 1200, 0.15, 0.1, 'square', D); }
}
export function debugInfo() {
  if (!meter) return 'audio off';
  const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a);
  let s = 0, pk = 0; for (const v of a) { s += v * v; pk = Math.max(pk, Math.abs(v)); }
  return `audio ${ctx.state} rms ${Math.sqrt(s / a.length).toFixed(3)} pk ${pk.toFixed(2)} int ${intensity.toFixed(2)}`;
}
