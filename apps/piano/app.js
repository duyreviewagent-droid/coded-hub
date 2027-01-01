(() => {
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const noteName = (m) => NAMES[m % 12] + (Math.floor(m / 12) - 1);
  const isBlack = (m) => [1, 3, 6, 8, 10].includes(m % 12);
  const RANGES = { 88: [21, 108], 61: [36, 96], 49: [36, 84], 25: [48, 72] };

  let W = 0, H = 0, DPR = 1, keyTop = 0, keyH = 0;
  let lo = 21, hi = 108, keys = new Map();

  // ---------- state ----------
  const sources = new Map();   // midi -> Set of sources holding it
  const keyGlow = new Map();   // midi -> 0..1 flash amount
  const bars = [];             // rising glow columns
  const sparks = [];
  let showSpec = false;

  const hue = (m) => 265 - ((m - 21) / 87) * 290; // violet (bass) → cyan → green → amber/pink (treble)

  // ---------- layout ----------
  function pickDefaultRange() {
    const w = innerWidth;
    return w < 520 ? 25 : w < 820 ? 49 : w < 1100 ? 61 : 88;
  }
  function setRange(n) {
    [lo, hi] = RANGES[n];
    $('range').value = String(n);
    layout();
  }
  function layout() {
    DPR = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    keyH = Math.max(90, Math.min(H * 0.24, 220, (W / countWhite()) * 6.5));
    keyTop = H - keyH;
    keys.clear();
    const nW = countWhite(), ww = W / nW;
    let wi = 0;
    for (let m = lo; m <= hi; m++) {
      if (!isBlack(m)) { keys.set(m, { x: wi * ww, w: ww, black: false }); wi++; }
    }
    const bw = ww * 0.6;
    for (let m = lo; m <= hi; m++) {
      if (isBlack(m)) {
        const left = keys.get(m - 1);
        if (!left) continue;
        // nudge black keys slightly like a real keyboard
        const off = { 1: -0.1, 3: 0.1, 6: -0.12, 8: 0, 10: 0.12 }[m % 12] * bw;
        keys.set(m, { x: left.x + ww - bw / 2 + off, w: bw, black: true });
      }
    }
  }
  function countWhite() { let n = 0; for (let m = lo; m <= hi; m++) if (!isBlack(m)) n++; return n; }

  // ---------- note on / off (merged across sources) ----------
  let noteOn = function (m, vel, src) {
    let s = sources.get(m);
    if (!s) { s = new Set(); sources.set(m, s); }
    const wasOn = s.size > 0;
    s.add(src);
    if (wasOn && src !== 'mic-retrigger') return;
    keyGlow.set(m, 1);
    const k = keys.get(m);
    if (!k) return;
    // detach any still-attached bar for this key (re-strike)
    for (const b of bars) if (b.midi === m && !b.released) b.released = true;
    bars.push({ midi: m, x: k.x, w: k.w, black: k.black, top: keyTop, bottom: keyTop, released: false, vel: vel || 0.8, h: hue(m), born: performance.now() });
    for (let i = 0; i < 14 * (vel || 0.8); i++) spawnSpark(m, k, 1.6);
    updateNotesLabel();
  }
  let noteOff = function (m, src) {
    const s = sources.get(m);
    if (!s) return;
    s.delete(src);
    if (src === 'mic') s.delete('mic-retrigger');
    if (s.size > 0) return;
    sources.delete(m);
    for (const b of bars) if (b.midi === m) b.released = true;
    updateNotesLabel();
  }
  const isOn = (m) => { const s = sources.get(m); return !!s && s.size > 0; };

  function updateNotesLabel() {
    const on = [...sources.keys()].filter(isOn).sort((a, b) => a - b);
    $('notes').textContent = on.slice(0, 8).map(noteName).join(' ') + (on.length > 8 ? ' …' : '');
  }

  function spawnSpark(m, k, burst = 1) {
    sparks.push({
      x: k.x + k.w * (0.2 + Math.random() * 0.6), y: keyTop - 2,
      vx: (Math.random() - 0.5) * 40 * burst, vy: -(60 + Math.random() * 160) * burst,
      life: 1, decay: 0.7 + Math.random() * 0.9, r: 1 + Math.random() * 2.2, h: hue(m) + (Math.random() - 0.5) * 30,
    });
  }

  // ---------- render ----------
  let last = performance.now(), audioAcc = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    // analyse at a steady ~60 Hz even on 120 Hz displays (the detector is tuned for it)
    if (audio) {
      audioAcc += dt;
      if (audioAcc >= 1 / 62) { pumpAudio(Math.min(0.05, audioAcc)); audioAcc = 0; }
    }
    draw(dt, now);
    requestAnimationFrame(frame);
  }

  function draw(dt, now) {
    // background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#05040a'); bg.addColorStop(1, '#0d0b1a');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    // octave guide lines
    ctx.lineWidth = 1;
    for (let m = lo; m <= hi; m++) {
      if (m % 12 !== 0) continue;
      const k = keys.get(m); if (!k) continue;
      ctx.strokeStyle = 'rgba(255,255,255,0.045)';
      ctx.beginPath(); ctx.moveTo(k.x + 0.5, 0); ctx.lineTo(k.x + 0.5, keyTop); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.font = '10px ui-sans-serif, -apple-system, sans-serif';
      ctx.fillText(noteName(m), k.x + 4, keyTop - 8);
    }

    if (showSpec && audio) drawSpectrum();

    // rising bars
    const speed = Math.max(140, H * 0.32);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = bars.length - 1; i >= 0; i--) {
      const b = bars[i];
      b.top -= speed * dt;
      if (b.released) b.bottom -= speed * dt;
      if (b.bottom < -40) { bars.splice(i, 1); continue; }
      const pad = b.black ? 1 : Math.max(1.5, b.w * 0.12);
      const x = b.x + pad, w = b.w - pad * 2;
      const top = b.top, bot = b.bottom, h = Math.max(2, bot - top);
      const L = 55 + b.vel * 15;
      const g = ctx.createLinearGradient(0, top, 0, bot);
      g.addColorStop(0, `hsla(${b.h},100%,${L}%,0.05)`);
      g.addColorStop(Math.min(0.9, 60 / h), `hsla(${b.h},100%,${L}%,0.55)`);
      g.addColorStop(1, `hsla(${b.h},100%,${L + 15}%,0.95)`);
      ctx.shadowColor = `hsla(${b.h},100%,60%,0.9)`;
      ctx.shadowBlur = 18 + 14 * b.vel;
      ctx.fillStyle = g;
      roundRect(x, top, w, h, Math.min(w / 2, 6));
      ctx.fill();
      // bright core
      ctx.shadowBlur = 0;
      ctx.fillStyle = `hsla(${b.h},100%,92%,${0.35 + 0.3 * b.vel})`;
      const cw = Math.max(1.5, w * 0.22);
      ctx.fillRect(x + (w - cw) / 2, top + 6, cw, Math.max(0, h - 6));
    }

    // sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life -= p.decay * dt; if (p.life <= 0) { sparks.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy *= 0.985;
      ctx.fillStyle = `hsla(${p.h},100%,70%,${p.life})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.6 + p.life), 0, Math.PI * 2); ctx.fill();
    }
    // continuous sparks for held keys
    for (const m of sources.keys()) {
      const k = keys.get(m);
      if (k && isOn(m) && Math.random() < 0.5) spawnSpark(m, k, 0.7);
    }

    // horizon glow line over keys
    const hz = ctx.createLinearGradient(0, keyTop - 30, 0, keyTop);
    hz.addColorStop(0, 'rgba(143,123,255,0)'); hz.addColorStop(1, 'rgba(143,123,255,0.10)');
    ctx.fillStyle = hz; ctx.fillRect(0, keyTop - 30, W, 30);
    ctx.restore();

    drawKeys(dt);
  }

  function drawKeys(dt) {
    const r = Math.min(6, keys.get(lo).w * 0.12);
    // white keys
    for (const [m, k] of keys) {
      if (k.black) continue;
      const on = isOn(m), fl = keyGlow.get(m) || 0;
      const g = ctx.createLinearGradient(0, keyTop, 0, H);
      if (on || fl > 0.01) {
        const a = on ? 1 : fl;
        g.addColorStop(0, `hsla(${hue(m)},100%,${72 + 10 * a}%,1)`);
        g.addColorStop(1, `hsla(${hue(m)},90%,${55 + 10 * a}%,1)`);
      } else {
        g.addColorStop(0, '#f4f3fa'); g.addColorStop(0.85, '#e4e2ee'); g.addColorStop(1, '#cfccdc');
      }
      ctx.fillStyle = g;
      roundRect(k.x + 0.75, keyTop + (on ? 2 : 0), k.w - 1.5, keyH - (on ? 2 : 0), r, true);
      ctx.fill();
    }
    // black keys
    const bh = keyH * 0.62;
    for (const [m, k] of keys) {
      if (!k.black) continue;
      const on = isOn(m), fl = keyGlow.get(m) || 0;
      const g = ctx.createLinearGradient(0, keyTop, 0, keyTop + bh);
      if (on || fl > 0.01) {
        const a = on ? 1 : fl;
        g.addColorStop(0, `hsla(${hue(m)},100%,${45 + 15 * a}%,1)`);
        g.addColorStop(1, `hsla(${hue(m)},100%,${30 + 15 * a}%,1)`);
      } else {
        g.addColorStop(0, '#2a2838'); g.addColorStop(1, '#0e0d16');
      }
      ctx.fillStyle = g;
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
      roundRect(k.x, keyTop - 1, k.w, bh + (on ? 1 : 0), Math.min(4, k.w * 0.18), true);
      ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      if (!on) { ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(k.x + k.w * 0.18, keyTop + 2, k.w * 0.64, bh * 0.82); }
    }
    // glow on top edge of pressed keys
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const [m, k] of keys) {
      const on = isOn(m);
      let fl = keyGlow.get(m) || 0;
      if (!on && fl <= 0.01) continue;
      const a = on ? Math.max(0.6, fl) : fl;
      const cx = k.x + k.w / 2, rad = k.w * 2.2;
      const rg = ctx.createRadialGradient(cx, keyTop, 0, cx, keyTop, rad);
      rg.addColorStop(0, `hsla(${hue(m)},100%,75%,${0.75 * a})`);
      rg.addColorStop(1, `hsla(${hue(m)},100%,60%,0)`);
      ctx.fillStyle = rg;
      ctx.fillRect(cx - rad, keyTop - rad, rad * 2, rad * 2);
      keyGlow.set(m, Math.max(0, fl - dt * 2.2));
    }
    ctx.restore();
    // top shadow line
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, keyTop - 1, W, 2);
  }

  function roundRect(x, y, w, h, r, bottomOnly) {
    ctx.beginPath();
    if (bottomOnly) {
      ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.closePath();
    } else if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
  }

  // ---------- microphone ----------
  let audio = null; // {ctx, analyser, db, det, trk}
  async function startMic() {
    const AC = window.AudioContext || window.webkitAudioContext;
    const actx = synthCtx || new AC();
    synthCtx = actx;
    await actx.resume();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const src = actx.createMediaStreamSource(stream);
    const analyser = actx.createAnalyser();
    analyser.fftSize = 8192;
    analyser.smoothingTimeConstant = 0;
    analyser.minDecibels = -140; analyser.maxDecibels = 0;
    src.connect(analyser);
    audio = {
      actx, analyser, db: new Float32Array(analyser.frequencyBinCount),
      det: PianoDetect.createDetector({ sampleRate: actx.sampleRate, fftSize: analyser.fftSize }),
      trk: PianoDetect.createTracker(),
    };
    $('dot').classList.add('live');
  }

  let lvlSmooth = 0;
  function pumpAudio(dt) {
    const a = audio;
    a.analyser.getFloatFrequencyData(a.db);
    const dets = a.det.analyze(a.db, dt, +$('sens').value, a.trk.active());
    for (const e of a.trk.update(dets, dt, $('pianoOnly').checked)) {
      if (e.type === 'on') {
        if (isOn(e.midi) && sources.get(e.midi).has('mic')) noteOn(e.midi, e.vel, 'mic-retrigger');
        else noteOn(e.midi, e.vel, 'mic');
      } else noteOff(e.midi, 'mic');
    }
    const lv = Math.min(1, Math.max(0, (20 * Math.log10(a.det.level + 1e-9) + 60) / 50));
    lvlSmooth += (lv - lvlSmooth) * 0.3;
    $('lvl').style.width = (lvlSmooth * 100).toFixed(0) + '%';
  }

  function drawSpectrum() {
    const db = audio.db, binHz = audio.actx.sampleRate / audio.analyser.fftSize;
    ctx.save();
    ctx.strokeStyle = 'rgba(63,224,208,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath();
    let started = false;
    for (let m = lo; m <= hi + 0.99; m += 0.1) {
      const k = keyXForMidi(m); if (k == null) continue;
      const f = PianoDetect.noteFreq(m), bin = Math.round(f / binHz);
      const v = Math.max(0, (db[bin] + 110) / 90);
      const y = keyTop - 20 - v * (keyTop * 0.5);
      if (!started) { ctx.moveTo(k, y); started = true; } else ctx.lineTo(k, y);
    }
    ctx.stroke();
    ctx.restore();
  }
  function keyXForMidi(mf) {
    const m = Math.floor(mf), frac = mf - m;
    const k = keys.get(m); if (!k) return null;
    return k.x + k.w * frac;
  }

  // ---------- MIDI ----------
  async function startMidi() {
    if (!navigator.requestMIDIAccess) return;
    try {
      const access = await navigator.requestMIDIAccess();
      const hook = () => {
        let n = 0;
        access.inputs.forEach((inp) => { n++; inp.onmidimessage = onMidi; });
        $('dot').classList.toggle('midi', n > 0 && !audio);
      };
      access.onstatechange = hook; hook();
    } catch (e) { /* no MIDI permission — fine */ }
  }
  function onMidi(e) {
    const [st, note, vel] = e.data;
    const cmd = st & 0xf0;
    if (cmd === 0x90 && vel > 0) { if (isOn(note) && sources.get(note).has('midi')) noteOff(note, 'midi'); noteOn(note, vel / 127, 'midi'); }
    else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) noteOff(note, 'midi');
  }

  // ---------- computer keyboard + pointer (with a soft synth) ----------
  let synthCtx = null;
  const voices = new Map();
  function synthOn(m) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!synthCtx) synthCtx = new AC();
    synthCtx.resume();
    const t = synthCtx.currentTime, f = PianoDetect.noteFreq(m);
    const g = synthCtx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.05, t + 1.2);
    const o1 = synthCtx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f;
    const o2 = synthCtx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2;
    const g2 = synthCtx.createGain(); g2.gain.value = 0.25;
    o1.connect(g); o2.connect(g2).connect(g); g.connect(synthCtx.destination);
    o1.start(t); o2.start(t);
    voices.set(m, { g, o1, o2 });
  }
  function synthOff(m) {
    const v = voices.get(m); if (!v) return;
    const t = synthCtx.currentTime;
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setValueAtTime(v.g.gain.value, t);
    v.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    v.o1.stop(t + 0.3); v.o2.stop(t + 0.3);
    voices.delete(m);
  }
  const KEYMAP = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16, "'": 17 };
  let octave = 60;
  const kbHeld = new Map();
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
    const key = e.key.toLowerCase();
    if (key === 'z') { octave = Math.max(24, octave - 12); return; }
    if (key === 'x') { octave = Math.min(96, octave + 12); return; }
    if (key in KEYMAP && !kbHeld.has(key)) {
      const m = octave + KEYMAP[key];
      kbHeld.set(key, m); synthOn(m); noteOn(m, 0.8, 'kb');
    }
  });
  addEventListener('keyup', (e) => {
    const key = e.key.toLowerCase();
    const m = kbHeld.get(key);
    if (m != null) { kbHeld.delete(key); synthOff(m); noteOff(m, 'kb'); }
  });

  const pointers = new Map();
  function keyAt(x, y) {
    if (y < keyTop) return null;
    if (y < keyTop + keyH * 0.62) for (const [m, k] of keys) if (k.black && x >= k.x && x < k.x + k.w) return m;
    for (const [m, k] of keys) if (!k.black && x >= k.x && x < k.x + k.w) return m;
    return null;
  }
  canvas.addEventListener('pointerdown', (e) => {
    const m = keyAt(e.clientX, e.clientY); if (m == null) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, m); synthOn(m); noteOn(m, 0.8, 'ptr' + e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const m = keyAt(e.clientX, e.clientY), old = pointers.get(e.pointerId);
    if (m === old) return;
    if (old != null) { synthOff(old); noteOff(old, 'ptr' + e.pointerId); }
    pointers.set(e.pointerId, m);
    if (m != null) { synthOn(m); noteOn(m, 0.8, 'ptr' + e.pointerId); }
  });
  const ptrUp = (e) => {
    const m = pointers.get(e.pointerId);
    if (m != null) { synthOff(m); noteOff(m, 'ptr' + e.pointerId); }
    pointers.delete(e.pointerId);
  };
  canvas.addEventListener('pointerup', ptrUp);
  canvas.addEventListener('pointercancel', ptrUp);

  // ---------- UI ----------
  $('range').addEventListener('change', (e) => setRange(+e.target.value));
  $('spec').addEventListener('click', () => { showSpec = !showSpec; $('spec').style.borderColor = showSpec ? 'var(--accent2)' : ''; });
  try { const s = localStorage.getItem('gp-sens'); if (s) $('sens').value = s; } catch (e) {}
  try { const p = localStorage.getItem('gp-piano-only'); if (p) $('pianoOnly').checked = p === '1'; } catch (e) {}
  $('pianoOnly').addEventListener('change', (e) => { try { localStorage.setItem('gp-piano-only', e.target.checked ? '1' : '0'); } catch (er) {} });

  // ---------- keep the screen awake while playing ----------
  let wakeLock = null;
  async function keepAwake() {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch (e) { /* not allowed (e.g. low battery mode) — nothing else to do */ }
  }
  // the lock is dropped when the tab is hidden; take it again when we come back
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });
  $('sens').addEventListener('input', (e) => { try { localStorage.setItem('gp-sens', e.target.value); } catch (er) {} });

  $('go').addEventListener('click', async () => {
    $('err').textContent = '';
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('This browser can\'t use the microphone here (needs HTTPS).');
      await startMic();
      $('start').classList.add('hide');
    } catch (err) {
      $('err').innerHTML = (err && err.name === 'NotAllowedError')
        ? 'Microphone permission was blocked. Allow it in your browser\'s address bar and try again.'
        : (err.message || String(err));
      $('go').textContent = '🎤 Try again';
      if (!$('skip')) {
        const b = document.createElement('button');
        b.id = 'skip'; b.className = 'small'; b.style.marginTop = '12px'; b.textContent = 'Continue without mic';
        b.onclick = () => $('start').classList.add('hide');
        $('err').after(b);
      }
    }
    startMidi();
    keepAwake();
  });
  // any tap also (re)acquires it, for browsers that need a user gesture
  addEventListener('pointerdown', keepAwake, { passive: true });
  addEventListener('keydown', keepAwake);

  addEventListener('resize', layout);
  setRange(pickDefaultRange());
  // demo shimmer on the start screen so the page isn't static
  let demoI = 0;
  const demo = setInterval(() => {
    if ($('start').classList.contains('hide')) { clearInterval(demo); return; }
    const chord = [[48, 55, 64, 67], [45, 52, 60, 69], [41, 48, 57, 65], [43, 50, 59, 67]][demoI++ % 4];
    chord.forEach((m, i) => setTimeout(() => { noteOn(m, 0.7, 'demo'); setTimeout(() => noteOff(m, 'demo'), 900); }, i * 90));
  }, 1400);

  // test hook: ?autostart starts the mic immediately and logs note events to #log
  if (location.search.includes('autostart')) {
    const log = document.createElement('pre'); log.id = 'log'; log.style.display = 'none'; document.body.appendChild(log);
    const t0 = performance.now();
    const on0 = noteOn, off0 = noteOff;
    noteOn = (m, v, src) => { if (src.startsWith('mic')) log.textContent += `${((performance.now() - t0) / 1000).toFixed(2)} on ${noteName(m)}\n`; on0(m, v, src); };
    noteOff = (m, src) => { if (src === 'mic') log.textContent += `${((performance.now() - t0) / 1000).toFixed(2)} off ${noteName(m)}\n`; off0(m, src); };
    $('go').click();
  }
  // test hook: ?selftest plays a chord without mic
  if (location.search.includes('selftest')) {
    $('start').style.display = 'none'; $('start').classList.add('hide');
    [60, 64, 67, 72].forEach((m) => noteOn(m, 0.9, 'test'));
    // fast-forward the simulation so a static screenshot shows rising glow
    for (let i = 0; i < 45; i++) draw(1 / 60, 0);
    noteOff(64, 'test'); noteOn(43, 0.6, 'test'); noteOn(79, 1, 'test'); noteOn(70, 0.8, 'test');
    for (let i = 0; i < 40; i++) draw(1 / 60, 0);
    noteOff(60, 'test');
    for (let i = 0; i < 25; i++) draw(1 / 60, 0);
  }
  requestAnimationFrame(frame);
})();
