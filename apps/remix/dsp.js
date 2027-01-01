// Effects processing (port of Audio.swift's bake): reverse, speed/pitch, EQ, distortion, voices, echo, reverb.
'use strict';

const DEFAULT_FX = () => ({ speed: 1, pitch: 0, reverb: 0, echo: 0, distortion: 0, bass: 0, gain: 0, voice: 'None', reverse: false });
const VOICES = ['None', 'Robot', 'Alien', 'Phone / Radio'];
const fxNeutral = fx => fx.speed === 1 && fx.pitch === 0 && fx.reverb === 0 && fx.echo === 0 && fx.distortion === 0 && fx.bass === 0 && fx.gain === 0 && fx.voice === 'None' && !fx.reverse;
const fxTail = fx => (fx.reverb > 0 || fx.echo > 0 ? 1.5 : 0);
const fxEqual = (a, b) => ['speed', 'pitch', 'reverb', 'echo', 'distortion', 'bass', 'gain', 'voice', 'reverse'].every(k => a[k] === b[k]);

const PRESETS = [
  ['Normal', {}], ['Chipmunk', { pitch: 9, speed: 1.15 }], ['Deep Voice', { pitch: -6, bass: 6 }], ['Robot', { voice: 'Robot', pitch: -2 }],
  ['Alien', { voice: 'Alien', pitch: 4 }], ['Phone Call', { voice: 'Phone / Radio' }], ['Big Room', { reverb: 55 }], ['Echo Canyon', { echo: 60 }],
  ['Slowed + Reverb', { speed: 0.8, pitch: -3, reverb: 45 }], ['Sped Up', { speed: 1.3, pitch: 3 }], ['Bass Boosted', { bass: 15, distortion: 15, gain: 3 }],
  ['Loud & Crunchy', { distortion: 85, bass: 10, gain: 6 }], ['Reversed', { reverse: true }],
].map(([name, o]) => ({ name, fx: Object.assign(DEFAULT_FX(), o) }));

// MARK: WAV

function encodeWAV(channels, sampleRate) {
  const nch = channels.length, n = channels[0].length;
  const buf = new ArrayBuffer(44 + n * nch * 2), v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * nch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nch, true); v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * nch * 2, true); v.setUint16(32, nch * 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * nch * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nch; c++) {
    const s = Math.max(-1, Math.min(1, channels[c][i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
  }
  return buf;
}
const bufferChannels = b => Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));

// MARK: Speed and pitch (WSOLA time-stretch + resample, like AVAudioUnitTimePitch)

const tick = () => new Promise(r => setTimeout(r, 0));

/// Stretches the sound to `factor` times its length without changing its pitch.
async function wsola(chs, factor, shouldStop) {
  const N = 2048, Hs = N / 2, tol = 384;
  const inLen = chs[0].length, outLen = Math.max(1, Math.round(inLen * factor));
  const Ha = Hs / factor;
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  // Mono copy for finding the best-matching spot.
  const mono = new Float32Array(inLen);
  for (const c of chs) for (let i = 0; i < inLen; i++) mono[i] += c[i] / chs.length;
  const outs = chs.map(() => new Float32Array(outLen + N));
  const norm = new Float32Array(outLen + N);
  let prev = 0; // input position of the last frame used
  const frames = Math.ceil(outLen / Hs) + 1;
  for (let k = 0; k < frames; k++) {
    const outPos = k * Hs;
    let best = Math.round(k * Ha);
    if (k > 0) {
      const natural = prev + Hs; // what would follow the last frame seamlessly
      const nominal = Math.round(k * Ha);
      let bestScore = -Infinity, bestPos = nominal;
      const L = 512;
      for (let d = -tol; d <= tol; d += 4) {
        const p = nominal + d;
        if (p < 0 || p + L >= inLen || natural + L >= inLen) continue;
        let s = 0;
        for (let i = 0; i < L; i += 2) s += mono[natural + i] * mono[p + i];
        if (s > bestScore) { bestScore = s; bestPos = p; }
      }
      best = bestPos;
    }
    best = Math.max(0, Math.min(inLen - 1, best));
    for (let c = 0; c < chs.length; c++) {
      const src = chs[c], dst = outs[c];
      for (let i = 0; i < N; i++) { const j = best + i; if (j >= inLen) break; dst[outPos + i] += src[j] * win[i]; }
    }
    for (let i = 0; i < N; i++) norm[outPos + i] += win[i];
    prev = best;
    if (k % 400 === 399) { await tick(); if (shouldStop && shouldStop()) throw new Error('stopped'); }
  }
  return outs.map(o => { const r = new Float32Array(outLen); for (let i = 0; i < outLen; i++) r[i] = norm[i] > 0.05 ? o[i] / norm[i] : o[i]; return r; });
}

/// Plays the sound `rate` times faster (higher and shorter), with cubic interpolation.
function resample(chs, rate) {
  const inLen = chs[0].length, outLen = Math.max(1, Math.floor(inLen / rate));
  return chs.map(src => {
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const x = i * rate, k = Math.floor(x), f = x - k;
      const y0 = src[Math.max(0, k - 1)], y1 = src[k] || 0, y2 = src[Math.min(inLen - 1, k + 1)] || 0, y3 = src[Math.min(inLen - 1, k + 2)] || 0;
      out[i] = y1 + 0.5 * f * (y2 - y0 + f * (2 * y0 - 5 * y1 + 4 * y2 - y3 + f * (3 * (y1 - y2) + y3 - y0)));
    }
    return out;
  });
}

// MARK: Rooms and curves

const irCache = {};
/// A big concert hall: two seconds and a half of decaying, darkening noise.
function hallImpulse(ctx) {
  const sr = ctx.sampleRate;
  if (irCache[sr]) return irCache[sr];
  const len = Math.floor(sr * 2.8), b = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const pre = t < 0.02 ? 0 : 1;
      lp += (Math.random() * 2 - 1 - lp) * (0.9 - 0.75 * Math.min(1, t / 2.5));
      d[i] = lp * Math.exp(-t * 2.4) * pre;
    }
  }
  irCache[sr] = b;
  return b;
}
function curve(f, n = 2048) { const c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = f(i / (n - 1) * 2 - 1); return c; }
/// Cubic "multi distorted" clipping.
const cubicCurve = curve(x => { const y = Math.max(-1, Math.min(1, x)); return (1.5 * y - 0.5 * y * y * y); });
const hardCurve = curve(x => Math.max(-0.6, Math.min(0.6, x * 1.8)) / 0.6 * 0.8);

/// Dry + wet mix block: returns [input, output] nodes.
function wetDry(ctx, wet, build) {
  const input = ctx.createGain(), output = ctx.createGain(), dry = ctx.createGain(), wg = ctx.createGain();
  dry.gain.value = 1 - wet; wg.gain.value = wet;
  input.connect(dry).connect(output);
  const [a, b] = build(input);
  input.connect(a); b.connect(wg).connect(output);
  return [input, output];
}

/// The effect chain (player → EQ → distortion → voice → echo → reverb), built inside any audio context.
function buildChain(ctx, fx) {
  const nodes = [];
  const gain = ctx.createGain(); gain.gain.value = Math.pow(10, fx.gain / 20); nodes.push([gain, gain]);
  if (fx.bass > 0) { const ls = ctx.createBiquadFilter(); ls.type = 'lowshelf'; ls.frequency.value = 90; ls.gain.value = fx.bass; nodes.push([ls, ls]); }
  if (fx.voice === 'Phone / Radio') {
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 450;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    hp.connect(lp); nodes.push([hp, lp]);
  }
  if (fx.distortion > 0) {
    nodes.push(wetDry(ctx, fx.distortion / 100, input => {
      const pre = ctx.createGain(); pre.gain.value = Math.pow(10, (-6 + fx.distortion * 0.12) / 20) * 4;
      const ws = ctx.createWaveShaper(); ws.curve = cubicCurve; ws.oversample = '2x';
      const post = ctx.createGain(); post.gain.value = 0.7;
      pre.connect(ws).connect(post);
      return [pre, post];
    }));
  }
  if (fx.voice === 'Robot') {
    nodes.push(wetDry(ctx, 1, () => {
      // Metallic comb + 50 Hz ring modulation.
      const inG = ctx.createGain(), comb = ctx.createDelay(0.1), fb = ctx.createGain(), sum = ctx.createGain();
      comb.delayTime.value = 0.009; fb.gain.value = 0.55;
      inG.connect(sum); inG.connect(comb); comb.connect(fb).connect(comb); comb.connect(sum);
      const ring = ctx.createGain(); ring.gain.value = 0;
      const osc = ctx.createOscillator(); osc.frequency.value = 50; osc.connect(ring.gain); osc.start(0);
      const out = ctx.createGain(); out.gain.value = 0.9;
      sum.connect(ring).connect(out);
      return [inG, out];
    }));
  } else if (fx.voice === 'Alien') {
    nodes.push(wetDry(ctx, 1, () => {
      // Ring modulation with a wobbling carrier: chattering, other-worldly.
      const inG = ctx.createGain(), ring = ctx.createGain(); ring.gain.value = 0;
      const osc = ctx.createOscillator(); osc.frequency.value = 420;
      const lfo = ctx.createOscillator(), depth = ctx.createGain(); lfo.frequency.value = 7; depth.gain.value = 260;
      lfo.connect(depth).connect(osc.frequency); osc.connect(ring.gain); osc.start(0); lfo.start(0);
      const mix = ctx.createGain(), dry = ctx.createGain(); dry.gain.value = 0.35;
      inG.connect(ring).connect(mix); inG.connect(dry).connect(mix);
      return [inG, mix];
    }));
  } else if (fx.voice === 'Phone / Radio') {
    nodes.push(wetDry(ctx, 0.35, input => { const ws = ctx.createWaveShaper(); ws.curve = hardCurve; return [ws, ws]; }));
  }
  if (fx.echo > 0) {
    nodes.push(wetDry(ctx, fx.echo * 0.6 / 100, () => {
      const d = ctx.createDelay(1); d.delayTime.value = 0.28;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000;
      const fb = ctx.createGain(); fb.gain.value = 0.45;
      d.connect(lp).connect(fb).connect(d);
      return [d, d];
    }));
  }
  if (fx.reverb > 0) {
    nodes.push(wetDry(ctx, fx.reverb * 0.8 / 100, () => {
      const cv = ctx.createConvolver(); cv.buffer = hallImpulse(ctx);
      const g = ctx.createGain(); g.gain.value = 0.9;
      cv.connect(g);
      return [cv, g];
    }));
  }
  for (let i = 0; i + 1 < nodes.length; i++) nodes[i][1].connect(nodes[i + 1][0]);
  return [nodes[0][0], nodes[nodes.length - 1][1]];
}

/// Renders a clip's slice of its source with its effects into a new buffer.
async function bakeClip(clip, src, shouldStop) {
  const fx = clip.fx, sr = src.sampleRate;
  const a = Math.min(src.length, Math.floor(clip.trimIn * sr));
  const n = Math.max(1, Math.min(src.length - a, Math.floor(clip.length * sr)));
  let chs = bufferChannels(src).slice(0, 2).map(c => c.slice(a, a + n));
  if (fx.reverse) chs.forEach(c => c.reverse());
  if (fx.speed !== 1 || fx.pitch !== 0) {
    const r = Math.pow(2, fx.pitch / 12);
    const factor = r / fx.speed;
    if (Math.abs(factor - 1) > 0.001) chs = await wsola(chs, factor, shouldStop);
    if (r !== 1) chs = resample(chs, r);
  }
  if (shouldStop && shouldStop()) throw new Error('stopped');
  const total = Math.max(1, Math.ceil((clip.length / fx.speed + fxTail(fx)) * sr));
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const off = new OAC(2, total, sr);
  const inBuf = off.createBuffer(chs.length, chs[0].length, sr);
  chs.forEach((c, i) => inBuf.getChannelData(i).set(c));
  const player = off.createBufferSource(); player.buffer = inBuf;
  const [head, tail] = buildChain(off, fx);
  player.connect(head); tail.connect(off.destination);
  player.start(0);
  return await off.startRendering();
}
