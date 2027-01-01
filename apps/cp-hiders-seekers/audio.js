// Procedural Web Audio SFX + ambient music — no external sound files at all.
// Everything here is synthesized on the fly with oscillators/noise buffers.
const GameAudio = (() => {
  'use strict';
  let ctx = null;
  let masterGain, musicGain, sfxGain;
  let musicEnabled = true, sfxEnabled = true;
  let musicPlaying = false, musicTimer = null;

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      masterGain = ctx.createGain(); masterGain.gain.value = 1; masterGain.connect(ctx.destination);
      musicGain = ctx.createGain(); musicGain.gain.value = 0.22; musicGain.connect(masterGain);
      sfxGain = ctx.createGain(); sfxGain.gain.value = 0.8; sfxGain.connect(masterGain);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // ── low-level synth helpers ──────────────────────────────────────────
  function _tone(bus, { freq = 440, freqEnd = null, dur = 0.15, type = 'sine', gain = 0.25, delay = 0, attack = 0.005, decay = null }) {
    if (!ensureCtx()) return;
    const t0 = ctx.currentTime + delay;
    const end = decay || dur;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, freq), t0);
    if (freqEnd != null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + end);
    osc.connect(g); g.connect(bus);
    osc.start(t0); osc.stop(t0 + end + 0.05);
  }

  function _noise(bus, { dur = 0.2, gain = 0.3, delay = 0, filterFreq = 1500, filterType = 'lowpass' }) {
    if (!ensureCtx()) return;
    const t0 = ctx.currentTime + delay;
    const n = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const filt = ctx.createBiquadFilter(); filt.type = filterType; filt.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, gain), t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt); filt.connect(g); g.connect(bus);
    src.start(t0);
  }

  function sfxTone(opts) { if (sfxEnabled) _tone(sfxGain, opts); }
  function sfxNoise(opts) { if (sfxEnabled) _noise(sfxGain, opts); }

  // volume multiplier from 0 (far) to 1 (close) — used for shared world events like gunshots
  function proximityScale(dist, maxDist = 900) {
    return Math.max(0.08, 1 - Math.min(1, dist / maxDist));
  }

  // ── SFX library ───────────────────────────────────────────────────────
  let lastFootstepAt = 0;
  function footstep() {
    const now = performance.now();
    if (now - lastFootstepAt < 260) return;
    lastFootstepAt = now;
    sfxNoise({ dur: 0.06, gain: 0.1, filterFreq: 350, filterType: 'lowpass' });
  }

  function camoOn() {
    sfxTone({ freq: 220, freqEnd: 900, dur: 0.32, type: 'sine', gain: 0.22 });
    sfxTone({ freq: 440, freqEnd: 1300, dur: 0.28, type: 'triangle', gain: 0.1, delay: 0.05 });
  }
  function camoOff() {
    sfxTone({ freq: 900, freqEnd: 220, dur: 0.26, type: 'sine', gain: 0.2 });
  }

  function shoot(vol = 1) {
    sfxNoise({ dur: 0.12, gain: 0.32 * vol, filterFreq: 2800, filterType: 'lowpass' });
    sfxTone({ freq: 150, freqEnd: 60, dur: 0.12, type: 'square', gain: 0.22 * vol });
  }
  function shootMiss(vol = 1) { shoot(vol); }
  function shootHit(vol = 1) {
    shoot(vol);
    sfxTone({ freq: 700, dur: 0.1, type: 'square', gain: 0.2 * vol, delay: 0.06 });
    sfxTone({ freq: 1050, dur: 0.16, type: 'sine', gain: 0.22 * vol, delay: 0.13 });
    sfxTone({ freq: 1400, dur: 0.2, type: 'sine', gain: 0.18 * vol, delay: 0.2 });
  }

  function caughtStinger() {
    [660, 550, 440, 330].forEach((f, i) => sfxTone({ freq: f, dur: 0.2, type: 'sawtooth', gain: 0.14, delay: i * 0.1 }));
  }

  function phaseHunting() {
    sfxTone({ freq: 140, freqEnd: 90, dur: 0.5, type: 'sawtooth', gain: 0.28 });
    sfxNoise({ dur: 0.45, gain: 0.18, filterFreq: 700 });
  }
  function roundWinHiders() {
    [440, 554, 659, 880].forEach((f, i) => sfxTone({ freq: f, dur: 0.28, type: 'triangle', gain: 0.18, delay: i * 0.12 }));
  }
  function roundWinSeekers() {
    [220, 196, 174, 146].forEach((f, i) => sfxTone({ freq: f, dur: 0.32, type: 'sawtooth', gain: 0.18, delay: i * 0.12 }));
  }
  function uiClick() { sfxTone({ freq: 520, dur: 0.05, type: 'sine', gain: 0.1 }); }
  function noCover() { sfxTone({ freq: 200, freqEnd: 140, dur: 0.18, type: 'square', gain: 0.15 }); }

  // ── ambient music: a slow, chill generative loop — layered sine/triangle pad ──
  const SCALE = [130.81, 155.56, 164.81, 196.00, 233.08]; // C, Eb, E, G, Bb — moody minor-ish
  let stepIdx = 0;
  function musicStep() {
    if (!musicEnabled || !ctx) return;
    const note = SCALE[stepIdx % SCALE.length];
    _tone(musicGain, { freq: note, dur: 2.2, type: 'sine', gain: 0.05, attack: 0.5, decay: 2.2 });
    _tone(musicGain, { freq: note * 2, dur: 1.6, type: 'triangle', gain: 0.022, attack: 0.3, decay: 1.6, delay: 0.15 });
    if (stepIdx % 3 === 0) _tone(musicGain, { freq: note / 2, dur: 3, type: 'sine', gain: 0.035, attack: 0.8, decay: 3 });
    stepIdx++;
    musicTimer = setTimeout(musicStep, 1900);
  }
  function startMusic() {
    if (musicPlaying || !musicEnabled) return;
    if (!ensureCtx()) return;
    musicPlaying = true;
    musicStep();
  }
  function stopMusic() {
    musicPlaying = false;
    if (musicTimer) clearTimeout(musicTimer);
    musicTimer = null;
  }
  function setMusicEnabled(v) { musicEnabled = v; if (v) startMusic(); else stopMusic(); }
  function setSfxEnabled(v) { sfxEnabled = v; }
  function unlock() { ensureCtx(); }

  return {
    unlock, footstep, camoOn, camoOff, shootMiss, shootHit, caughtStinger,
    phaseHunting, roundWinHiders, roundWinSeekers, uiClick, noCover,
    startMusic, stopMusic, setMusicEnabled, setSfxEnabled, proximityScale,
    get musicEnabled() { return musicEnabled; },
    get sfxEnabled() { return sfxEnabled; },
  };
})();
