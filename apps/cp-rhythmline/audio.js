'use strict';
// RHYTHM-LINE audio. Every sound is synthesized live with Web Audio: no sample files.
// The music runs on the audio clock, and the game reads the same clock, so notes stay locked to the beat.
const AU = (() => {
  let ctx = null, comp, master, musicVol, sfxVol, muffle, reverb, revIn, analyser, noiseBuf, shaper;
  const vol = { music: 0.8, sfx: 0.8, muted: false };
  const tracks = new Set();
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  function init() {
    if (ctx) { if (ctx.state === 'suspended' && !paused) ctx.resume().catch(() => {}); return ctx; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC({ latencyHint: 'interactive' });
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 3.5; comp.attack.value = 0.005; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = 0.85;
    analyser = ctx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.5;
    master.connect(comp); comp.connect(analyser); analyser.connect(ctx.destination);
    muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 20000; muffle.Q.value = 0.8;
    muffle.connect(master);
    musicVol = ctx.createGain(); musicVol.connect(muffle);
    sfxVol = ctx.createGain(); sfxVol.connect(master);
    reverb = ctx.createConvolver(); reverb.buffer = impulse(2.8, 2.4);
    revIn = ctx.createGain(); revIn.connect(reverb);
    const revOut = ctx.createGain(); revOut.gain.value = 0.34; reverb.connect(revOut); revOut.connect(muffle);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    shaper = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; shaper[i] = Math.tanh(x * 2.2) / Math.tanh(2.2); }
    applyVol();
    setInterval(pumpAll, 25);
    return ctx;
  }
  // A concert-hall style tail: stereo decaying noise with a few early reflections.
  function impulse(sec, decay) {
    const len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay) * (i < 90 ? i / 90 : 1);
      for (let r = 0; r < 6; r++) { const at = Math.floor(ctx.sampleRate * (0.011 + r * 0.017 + c * 0.004)); if (at < len) d[at] += (0.5 - r * 0.07) * (r % 2 ? -1 : 1); }
    }
    return b;
  }
  function applyVol() {
    if (!ctx) return;
    const t = ctx.currentTime;
    musicVol.gain.setTargetAtTime(vol.muted ? 0 : vol.music * vol.music, t, 0.03);
    sfxVol.gain.setTargetAtTime(vol.muted ? 0 : vol.sfx * vol.sfx, t, 0.03);
  }
  const now = () => ctx ? ctx.currentTime : performance.now() / 1000;
  const latency = () => ctx ? (ctx.outputLatency || 0) + (ctx.baseLatency || 0) : 0;
  let paused = false;
  function pause(p) { paused = p; if (!ctx) return; if (p) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {}); }

  // ---------- small helpers ----------
  const G = (v = 1, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  function osc(type, f, t, end) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(end); return o; }
  function noise(t, end, off) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(t, off ?? Math.random() * 1.5); s.stop(end); return s; }
  function filt(type, f, q = 0.7) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  function pan(p, to) { const s = ctx.createStereoPanner(); s.pan.value = p; s.connect(to); return s; }
  function decay(g, t, peak, len, atk = 0.002) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + atk); g.gain.exponentialRampToValueAtTime(0.0005, t + len); }

  // ---------- per-track bus: duck (sidechain), reverb send, ping-pong delay ----------
  function newBus(bpm) {
    const out = G(1, musicVol), duck = G(1, out), rev = G(1, revIn);
    const del = G(1), dl = ctx.createDelay(2), dr = ctx.createDelay(2), fb = G(0.36), damp = filt('lowpass', 3200);
    const dt = 60 / bpm * 0.75;
    dl.delayTime.value = dt; dr.delayTime.value = dt;
    del.connect(dl); dl.connect(pan(-0.75, out)); dl.connect(dr); dr.connect(pan(0.75, out)); dr.connect(damp); damp.connect(fb); fb.connect(dl);
    return {
      out, duck, rev, del,
      stop(fade = 0.08) {
        out.gain.setTargetAtTime(0, ctx.currentTime, fade);
        setTimeout(() => { try { out.disconnect(); rev.disconnect(); del.disconnect(); } catch { } }, fade * 6000 + 100);
      }
    };
  }

  // ---------- instruments ----------
  const I = {
    kick(b, t, v = 1) {
      const end = t + 0.55, o = osc('sine', 158, t, end), sh = ctx.createWaveShaper(), g = G(0);
      o.frequency.exponentialRampToValueAtTime(54, t + 0.085); o.frequency.exponentialRampToValueAtTime(41, t + 0.45);
      sh.curve = shaper; o.connect(sh); sh.connect(g); g.connect(b.out);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 0.95, t + 0.003); g.gain.exponentialRampToValueAtTime(v * 0.45, t + 0.14); g.gain.exponentialRampToValueAtTime(0.0005, end);
      const n = noise(t, t + 0.03), hp = filt('highpass', 2600), cg = G(0); n.connect(hp); hp.connect(cg); cg.connect(b.out); decay(cg, t, v * 0.22, 0.018, 0.001);
      b.duck.gain.setValueAtTime(0.28, t); b.duck.gain.setTargetAtTime(1, t + 0.03, 0.085);
    },
    snare(b, t, v = 1) {
      const end = t + 0.3, n = noise(t, end), bp = filt('bandpass', 1900, 0.7), g = G(0); n.connect(bp); bp.connect(g); g.connect(b.out); decay(g, t, v * 0.55, 0.2);
      const n2 = noise(t, end), hp = filt('highpass', 6000), g2 = G(0); n2.connect(hp); hp.connect(g2); g2.connect(b.out); decay(g2, t, v * 0.25, 0.09);
      const send = G(0.35); g.connect(send); send.connect(b.rev);
      const o = osc('triangle', 205, t, t + 0.15), og = G(0); o.frequency.exponentialRampToValueAtTime(150, t + 0.06); o.connect(og); og.connect(b.out); decay(og, t, v * 0.45, 0.11);
    },
    clap(b, t, v = 1) {
      const end = t + 0.35, n = noise(t, end), bp = filt('bandpass', 1150, 1.3), g = G(0); n.connect(bp); bp.connect(g); g.connect(b.out);
      g.gain.setValueAtTime(0, t);
      for (let k = 0; k < 3; k++) { const s = t + k * 0.011; g.gain.setValueAtTime(v * 0.6, s); g.gain.exponentialRampToValueAtTime(v * 0.08, s + 0.009); }
      g.gain.setValueAtTime(v * 0.5, t + 0.033); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.3);
      const send = G(0.5); g.connect(send); send.connect(b.rev);
    },
    hat(b, t, v = 1, open = false, p = 0.2) {
      const len = open ? 0.3 : 0.05, n = noise(t, t + len + 0.02), hp = filt('highpass', 7600), pk = filt('peaking', 10500, 1), g = G(0);
      pk.gain.value = 6; n.connect(hp); hp.connect(pk); pk.connect(g); g.connect(pan(p, b.out)); decay(g, t, v * (open ? 0.17 : 0.2), len, 0.001);
    },
    crash(b, t, v = 1) {
      const n = noise(t, t + 2.2), hp = filt('highpass', 4200), g = G(0); n.connect(hp); hp.connect(g); g.connect(b.out); decay(g, t, v * 0.3, 2.1, 0.003);
      const s = G(0.5); g.connect(s); s.connect(b.rev);
    },
    riser(b, t, dur, v = 1) {
      const n = noise(t, t + dur), bp = filt('bandpass', 300, 2.2), g = G(0); n.connect(bp); bp.connect(g); g.connect(b.out);
      bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(9000, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * 0.22, t + dur * 0.97); g.gain.linearRampToValueAtTime(0, t + dur);
      const s = G(0.6); g.connect(s); s.connect(b.rev);
    },
    impact(b, t, v = 1) {
      const o = osc('sine', 70, t, t + 1.4), g = G(0); o.frequency.exponentialRampToValueAtTime(28, t + 1.2); o.connect(g); g.connect(b.out); decay(g, t, v * 0.75, 1.3, 0.004);
      const n = noise(t, t + 1), lp = filt('lowpass', 900), g2 = G(0); n.connect(lp); lp.connect(g2); g2.connect(b.out); decay(g2, t, v * 0.35, 0.8);
      const s = G(0.7); g2.connect(s); s.connect(b.rev);
    },
    bass(b, t, m, dur, v = 1, reese = false) {
      const f = mtof(m), end = t + dur + 0.1, lp = filt('lowpass', 1600, reese ? 3 : 6), g = G(0);
      const o1 = osc('sawtooth', f, t, end), o2 = osc(reese ? 'sawtooth' : 'square', reese ? f : f / 2, t, end);
      if (reese) { o1.detune.value = -14; o2.detune.value = 14; const sub = osc('sine', f / 2, t, end), sg = G(0.7); sub.connect(sg); sg.connect(g); }
      const o2g = G(reese ? 0.8 : 0.55); o1.connect(lp); o2.connect(o2g); o2g.connect(lp); lp.connect(g); g.connect(b.duck);
      lp.frequency.setValueAtTime(reese ? 900 : 2200, t); lp.frequency.exponentialRampToValueAtTime(reese ? 420 : 260, t + Math.min(dur, reese ? 0.6 : 0.22));
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 0.36, t + 0.006); g.gain.setValueAtTime(v * 0.33, t + dur); g.gain.exponentialRampToValueAtTime(0.0005, end);
    },
    pad(b, t, ms, dur, v = 1) {
      const end = t + dur + 1.2, lp = filt('lowpass', 1300, 0.5), g = G(0); lp.connect(g); g.connect(b.duck);
      const s = G(0.55); g.connect(s); s.connect(b.rev);
      lp.frequency.setValueAtTime(700, t); lp.frequency.linearRampToValueAtTime(1700, t + dur * 0.6);
      for (const m of ms) for (const [d, p] of [[-9, -0.55], [0, 0], [9, 0.55]]) { const o = osc('sawtooth', mtof(m), t, end); o.detune.value = d; o.connect(pan(p, lp)); }
      const pk = v * 0.075 / Math.sqrt(ms.length);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(pk, t + Math.min(0.4, dur * 0.3)); g.gain.setValueAtTime(pk, t + dur); g.gain.exponentialRampToValueAtTime(0.0005, end);
    },
    lead(b, t, m, dur, v = 1, bright = 0) {
      const f = mtof(m), end = t + dur + 0.25, lp = filt('lowpass', 2400 + bright * 2200, 2), g = G(0);
      const o1 = osc('sawtooth', f, t, end), o2 = osc('square', f, t, end); o2.detune.value = 7;
      const lfo = osc('sine', 5.6, t, end), lg = G(0); lfo.connect(lg); lg.connect(o1.detune); lg.connect(o2.detune);
      lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(0, t + 0.16); lg.gain.linearRampToValueAtTime(9, t + 0.4);
      const g2 = G(0.45); o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(b.out);
      lp.frequency.setValueAtTime(5200 + bright * 2000, t); lp.frequency.exponentialRampToValueAtTime(2000 + bright * 1500, t + 0.18);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 0.12, t + 0.012); g.gain.setValueAtTime(v * 0.09, t + Math.max(0.02, dur)); g.gain.exponentialRampToValueAtTime(0.0005, end);
      const ds = G(0.3); g.connect(ds); ds.connect(b.del); const rs = G(0.3); g.connect(rs); rs.connect(b.rev);
    },
    pluck(b, t, m, v = 1) {
      const f = mtof(m), end = t + 0.4, lp = filt('lowpass', 4500, 3), g = G(0);
      const o1 = osc('triangle', f, t, end), o2 = osc('sawtooth', f * 2, t, end), g2 = G(0.25);
      o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(b.duck);
      lp.frequency.setValueAtTime(5000, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.16); decay(g, t, v * 0.085, 0.35);
      const ds = G(0.4); g.connect(ds); ds.connect(b.del); const rs = G(0.25); g.connect(rs); rs.connect(b.rev);
    },
  };

  // ---------- track playback: bars are scheduled just ahead of the audio clock ----------
  function play(track, t0, loop = false) {
    const pb = { track, t0, loop, bar: 0, barDur: 240 / track.bpm, bus: newBus(track.bpm), stopped: false };
    pb.stop = (fade) => { if (pb.stopped) return; pb.stopped = true; pb.bus.stop(fade); tracks.delete(pb); };
    tracks.add(pb); pump(pb);
    return pb;
  }
  function pump(pb) {
    const ahead = ctx.currentTime + 0.3, step = pb.barDur / 16;
    while (!pb.stopped && pb.t0 + pb.bar * pb.barDur < ahead) {
      const n = pb.track.bars.length;
      if (pb.bar >= n && !pb.loop) { pb.done = true; break; }
      const evs = pb.track.bars[pb.bar % n], bt = pb.t0 + pb.bar * pb.barDur;
      for (const e of evs) {
        const t = bt + e.s * step;
        if (t < ctx.currentTime - 0.01) continue;
        const d = (e.d || 1) * step;
        switch (e.i) {
          case 'kick': I.kick(pb.bus, t, e.v); break;
          case 'snare': I.snare(pb.bus, t, e.v); break;
          case 'clap': I.clap(pb.bus, t, e.v); break;
          case 'hat': I.hat(pb.bus, t, e.v, false, e.p); break;
          case 'ohat': I.hat(pb.bus, t, e.v, true, e.p); break;
          case 'crash': I.crash(pb.bus, t, e.v); break;
          case 'riser': I.riser(pb.bus, t, d, e.v); break;
          case 'impact': I.impact(pb.bus, t, e.v); break;
          case 'bass': I.bass(pb.bus, t, e.m, d, e.v, e.reese); break;
          case 'pad': I.pad(pb.bus, t, e.m, d, e.v); break;
          case 'lead': I.lead(pb.bus, t, e.m, d, e.v, e.bright); break;
          case 'pluck': I.pluck(pb.bus, t, e.m, e.v); break;
        }
      }
      pb.bar++;
    }
  }
  function pumpAll() { if (!ctx || ctx.state !== 'running') return; for (const pb of tracks) pump(pb); }

  // ---------- sound effects ----------
  function bell(f, t, v, len, partials = [[1, 1], [2.76, 0.32], [5.4, 0.12], [8.93, 0.05]]) {
    const g = G(0, sfxVol), s = G(0.35); g.connect(s); s.connect(revIn); decay(g, t, v, len, 0.002);
    for (const [r, a] of partials) { const o = osc('sine', f * r, t, t + len), og = G(a); o.connect(og); og.connect(g); }
  }
  const S = {
    hit(judge, m = 76) {
      if (!ctx) return; const t = ctx.currentTime;
      if (judge === 0) { bell(mtof(m + 12), t, 0.16, 0.7); bell(mtof(m + 24), t + 0.004, 0.05, 0.35); }
      else if (judge === 1) bell(mtof(m + 12), t, 0.12, 0.45, [[1, 1], [2, 0.25], [3.01, 0.08]]);
      else bell(mtof(m), t, 0.09, 0.25, [[1, 1], [2, 0.15]]);
      const n = noise(t, t + 0.03), hp = filt('highpass', 5000), g = G(0, sfxVol); n.connect(hp); hp.connect(g); decay(g, t, 0.05, 0.025, 0.001);
    },
    tick(m = 76) { if (!ctx) return; const t = ctx.currentTime; bell(mtof(m + 12), t, 0.025, 0.12, [[1, 1]]); },
    miss() {
      if (!ctx) return; const t = ctx.currentTime;
      const o = osc('sawtooth', 110, t, t + 0.25), lp = filt('lowpass', 500, 4), g = G(0, sfxVol); o.frequency.exponentialRampToValueAtTime(55, t + 0.2);
      o.connect(lp); lp.connect(g); decay(g, t, 0.13, 0.22);
    },
    wall() {
      if (!ctx) return; const t = ctx.currentTime;
      const n = noise(t, t + 0.4), bp = filt('bandpass', 800, 0.8), sh = ctx.createWaveShaper(), g = G(0, sfxVol); sh.curve = shaper;
      n.connect(bp); bp.connect(sh); sh.connect(g); decay(g, t, 0.45, 0.35, 0.001);
      const o = osc('square', 220, t, t + 0.5), og = G(0, sfxVol), lp = filt('lowpass', 1500); o.frequency.exponentialRampToValueAtTime(40, t + 0.45); o.connect(lp); lp.connect(og); decay(og, t, 0.16, 0.45);
      muffle.frequency.cancelScheduledValues(t); muffle.frequency.setValueAtTime(380, t); muffle.frequency.setTargetAtTime(20000, t + 0.15, 0.25);
    },
    combo(level) {
      if (!ctx) return; const t = ctx.currentTime;
      [0, 4, 7, 12].forEach((iv, k) => bell(mtof(72 + level * 2 + iv), t + k * 0.05, 0.06, 0.6, [[1, 1], [2, 0.2]]));
    },
    move() { if (!ctx) return; const t = ctx.currentTime, o = osc('sine', 1320, t, t + 0.06), g = G(0, sfxVol); o.connect(g); decay(g, t, 0.06, 0.05); },
    select() { if (!ctx) return; const t = ctx.currentTime; bell(880, t, 0.08, 0.3, [[1, 1], [2, 0.2]]); bell(1320, t + 0.06, 0.08, 0.4, [[1, 1], [2, 0.2]]); },
    back() { if (!ctx) return; const t = ctx.currentTime; bell(660, t, 0.07, 0.25, [[1, 1]]); bell(440, t + 0.05, 0.07, 0.3, [[1, 1]]); },
    buy() {
      if (!ctx) return; const t = ctx.currentTime;
      [1318.5, 1760, 2637].forEach((f, k) => bell(f, t + k * 0.07, 0.09, 0.8));
      const n = noise(t, t + 0.5), hp = filt('highpass', 8000), g = G(0, sfxVol); n.connect(hp); hp.connect(g); decay(g, t + 0.05, 0.05, 0.45, 0.02);
    },
    error() {
      if (!ctx) return; const t = ctx.currentTime;
      for (let k = 0; k < 2; k++) { const o = osc('square', 150, t + k * 0.12, t + k * 0.12 + 0.09), lp = filt('lowpass', 900), g = G(0, sfxVol); o.connect(lp); lp.connect(g); decay(g, t + k * 0.12, 0.08, 0.09); }
    },
    revive() {
      if (!ctx) return; const t = ctx.currentTime;
      const o = osc('sawtooth', 120, t, t + 1), lp = filt('lowpass', 600, 5), g = G(0, sfxVol); o.frequency.exponentialRampToValueAtTime(960, t + 0.8);
      lp.frequency.exponentialRampToValueAtTime(6000, t + 0.8); o.connect(lp); lp.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.7); g.gain.linearRampToValueAtTime(0, t + 1);
      bell(1760, t + 0.8, 0.12, 1.2);
    },
    // tape stop: everything pitches down and dies
    fail() {
      if (!ctx) return; const t = ctx.currentTime;
      muffle.frequency.cancelScheduledValues(t); muffle.frequency.setValueAtTime(muffle.frequency.value, t); muffle.frequency.exponentialRampToValueAtTime(120, t + 1.2);
      const o = osc('sawtooth', 300, t, t + 1.3), lp = filt('lowpass', 2000), g = G(0, sfxVol); o.frequency.exponentialRampToValueAtTime(30, t + 1.2);
      o.connect(lp); lp.connect(g); g.gain.setValueAtTime(0.12, t); g.gain.linearRampToValueAtTime(0, t + 1.25);
    },
    clear() { if (!ctx) return; const t = ctx.currentTime; [60, 64, 67, 72, 76].forEach((m, k) => bell(mtof(m + 12), t + k * 0.08, 0.08, 1.4)); },
    unmuffle() { if (!ctx) return; const t = ctx.currentTime; muffle.frequency.cancelScheduledValues(t); muffle.frequency.setValueAtTime(20000, t); },
  };

  // waveform of what is playing right now (the title screen draws the real signal, like a scope)
  let wave = null;
  function waveform() { if (!analyser) return null; if (!wave) wave = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(wave); return wave; }

  return { init, now, latency, pause, play, vol, applyVol, S, waveform, mtof, get ready() { return !!ctx; }, get running() { return ctx && ctx.state === 'running'; } };
})();
