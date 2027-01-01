// Polyphonic piano note detector working on FFT magnitude frames.
// Works in the browser (window.PianoDetect) and in Node (module.exports) for tests.
(function (root) {
  const LO = 21, HI = 108; // A0 .. C8
  let PK_LO = 5, PK_HI = 7;   // how far a partial must stand above the background

  function noteFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function createDetector(opts) {
    const sr = opts.sampleRate, N = opts.fftSize, bins = N / 2, binHz = sr / N;
    const maxF = Math.min(sr * 0.45, 7000);
    const cents = (c) => Math.pow(2, c / 1200);

    // Precompute harmonic search windows for each note.
    const notes = [];
    for (let m = LO; m <= HI; m++) {
      const f = noteFreq(m);
      const B = m < 45 ? 0.00015 : m < 72 ? 0.0004 : 0.001; // rough string inharmonicity
      const harms = [];
      const sub = [];
      for (let h = 1; h <= 16; h++) {
        const fh = h * f * Math.sqrt(1 + B * h * h);
        if (fh > maxF) break;
        const tol = h === 1 ? 30 : h > 8 ? 35 : 25;
        let lo = Math.floor((fh * cents(-tol)) / binHz);
        let hi = Math.ceil((fh * cents(tol)) / binHz);
        lo = Math.max(1, lo); hi = Math.min(bins - 2, Math.max(hi, lo));
        const hh = { h, lo, hi, w: 1 / Math.sqrt(h) };
        sub.push(hh);
        if (h <= 8) harms.push(hh);
      }
      notes.push({ midi: m, f, harms, sub });
    }
    const NN = notes.length;

    const mag = new Float32Array(bins);
    const nf = new Float32Array(bins).fill(-1); // per-bin noise floor (min tracker)
    const work = new Float32Array(bins);
    const allSal = new Float32Array(NN);
    // semitone bands for the onset detector (robust to vibrato / pitch wobble)
    const bands = [];
    for (let m = 28; m <= 112; m++) {
      const f = noteFreq(m);
      const lo = Math.max(1, Math.floor(f * Math.pow(2, -0.5 / 12) / binHz));
      const hi = Math.min(bins - 1, Math.max(lo, Math.ceil(f * Math.pow(2, 0.5 / 12) / binHz)));
      bands.push([lo, hi]);
    }
    const NB = bands.length;
    const bandNow = new Float32Array(NB), band1 = new Float32Array(NB), band2 = new Float32Array(NB), bandFl = new Float32Array(NB);
    const fluxHist = [];
    let fluxPrev = 0, fluxPrev2 = 0, frames = 0;

    const csum = new Float64Array(bins + 1);
    const vmin = new Float32Array(bins);
    const sal = new Float32Array(NN);
    const noiseSal = new Float32Array(NN);
    const taken = new Uint8Array(NN);
    const amps = new Float32Array(16);
    const work0 = new Float32Array(bins);
    const recent = new Float32Array(NN); // decaying memory of recently accepted notes
    let prevAcc = new Map();              // notes accepted in the previous frame

    function peakIn(arr, lo, hi) {
      let p = 0;
      for (let k = lo; k <= hi; k++) if (arr[k] > p) p = arr[k];
      return p;
    }
    function salience(arr, i) {
      const hs = notes[i].harms; let s = 0;
      for (let j = 0; j < hs.length; j++) s += hs[j].w * peakIn(arr, hs[j].lo, hs[j].hi);
      return s;
    }
    function present(arr, i) { // how many of the first 4 partials have energy
      const hs = notes[i].harms; let c = 0;
      for (let j = 0; j < hs.length && j < 4; j++) if (peakIn(arr, hs[j].lo, hs[j].hi) > 0) c++;
      return c;
    }

    function fundOk(i, strict) {
      const hs = notes[i].harms;
      let hmax = 0;
      for (let j = 0; j < hs.length; j++) hmax = Math.max(hmax, peakIn(work, hs[j].lo, hs[j].hi));
      const f1 = peakIn(work, hs[0].lo, hs[0].hi);
      const f2 = hs.length > 1 ? peakIn(work, hs[1].lo, hs[1].hi) : 0;
      return hmax > 0 && (notes[i].midi >= 48 || strict ? f1 >= 0.12 * hmax : Math.max(f1, f2) >= 0.12 * hmax);
    }

    // An octave above note i makes i's even partials stand out from its odd ones.
    function evenBoost(i) {
      const hs = notes[i].harms, r = [];
      const A = (j) => peakIn(work0, hs[j].lo, hs[j].hi);
      for (let j = 1; j + 1 < hs.length && j <= 5; j += 2) { // h = 2, 4, 6
        const a = A(j - 1), b = A(j), c = A(j + 1);
        // bass fundamentals are weak, so judge h2 against h3 only
        const ref = j === 1 && notes[i].midi < 52 ? 1.3 * c : Math.sqrt(a * c);
        r.push(b / (ref + 1e-3 * b + 1e-12));
      }
      if (!r.length) return 0;
      r.sort((x, y) => x - y);
      return r[r.length >> 1];
    }

    // Subtract a note's partials (smoothed, so partials shared with other notes survive).
    function subtract(c) {
      const hs = notes[c].sub;
      for (let j = 0; j < hs.length; j++) amps[j] = peakIn(work, hs[j].lo, hs[j].hi);
      for (let j = 0; j < hs.length; j++) {
        const a = amps[j];
        const prev = j > 0 ? amps[j - 1] : a, next = j + 1 < hs.length ? amps[j + 1] : a;
        const smooth = Math.min(a, ((prev + a + next) / 3) * 1.3);
        const lo = Math.max(1, hs[j].lo - 3), hi = Math.min(bins - 1, hs[j].hi + 3);
        for (let k = lo; k <= hi; k++) { const v = work[k] - smooth; work[k] = v > 0 ? v : 0; }
      }
    }

    // Bass notes often have a weak fundamental. Accept one as the "real" note
    // under an overtone if its odd partials (3rd and 5th) are clearly there too,
    // which a virtual root made of other notes' overtones usually lacks.
    function bassOk(i, bestSal) {
      if (notes[i].midi >= 52) return false;
      const hs = notes[i].harms; if (hs.length < 5) return false;
      let hmax = 0; for (const h of hs) hmax = Math.max(hmax, peakIn(work, h.lo, h.hi));
      const A = (j) => peakIn(work, hs[j].lo, hs[j].hi);
      return salience(work, i) >= 0.7 * bestSal && Math.max(A(0), A(1)) >= 0.12 * hmax &&
        A(2) >= 0.08 * hmax && A(4) >= 0.08 * hmax;
    }

    // Fine pitch (in cents, relative to the note) of the note's strongest low
    // partial, from a parabolic fit on the log spectrum. Pianos hold pitch
    // rock-steady; voices drift and wobble.
    function centsOf(i) {
      const hs = notes[i].harms; let bk = -1, bv = 0, bh = 1;
      for (let j = 0; j < hs.length && j < 4; j++) for (let k = hs[j].lo; k <= hs[j].hi; k++) if (mag[k] > bv) { bv = mag[k]; bk = k; bh = hs[j].h; }
      if (bk < 1 || bk >= bins - 1) return 0;
      const a = Math.log(mag[bk - 1] + 1e-12), b = Math.log(mag[bk] + 1e-12), c = Math.log(mag[bk + 1] + 1e-12);
      const den = a - 2 * b + c, off = den < 0 ? 0.5 * (a - c) / den : 0;
      const f = (bk + off) * binHz / bh;
      return 1200 * Math.log2(f / notes[i].f);
    }

    let level = 0, prevLevel = 0;
    const levelHist = [];

    // db: Float32Array of dB magnitudes (AnalyserNode.getFloatFrequencyData)
    // sensitivity: ~1 (strict) .. 10 (very sensitive)
    function analyze(db, dt, sensitivity, held) {
      const K = 14 / Math.max(0.5, sensitivity); // noise multiple a note must clear
      const rise = Math.pow(1.35, dt);
      let energy = 0;
      const out = [];
      for (let k = 0; k < bins; k++) {
        const d = db[k];
        const m = d > -200 && isFinite(d) ? Math.pow(10, d / 20) : 0;
        mag[k] = m; energy += m * m;
        if (nf[k] < 0) nf[k] = m;
        else if (m < nf[k]) nf[k] += (m - nf[k]) * 0.25;
        else nf[k] *= rise;
        if (nf[k] < 3e-7) nf[k] = 3e-7; // ~ -130 dB: never trust digital silence as the noise floor
      }
      prevLevel = level;
      level = Math.sqrt(energy);
      if (level < 1e-5) { out.transient = true; out.energy = allSal.fill(0); prevAcc = new Map(); return out; } // muted / silent input
      // While the level is shooting up, the attack sits at the edge of the
      // analysis window and the spectrum is smeared: flag it as a transient.
      // Releases (dampers) smear the spectrum too.
      const recentMax = levelHist.length ? Math.max(...levelHist) : 0;
      out.transient = level > 1.5 * prevLevel + 1e-6 || level < 0.6 * prevLevel || level < 0.55 * recentMax;
      levelHist.push(level); if (levelHist.length > 8) levelHist.shift();
      // Keep only genuine spectral peaks: local max that stands out from its
      // neighbourhood. Kills the smeared energy of attacks/releases.
      // Background level = local mean of a min-filtered spectrum, so that other
      // notes' partials nearby (chords!) don't raise the bar for this one.
      for (let k = 0; k < bins; k++) {
        let v = mag[k];
        for (let q = Math.max(0, k - 4); q <= Math.min(bins - 1, k + 4); q++) if (mag[q] < v) v = mag[q];
        vmin[k] = v;
      }
      csum[0] = 0;
      for (let k = 0; k < bins; k++) csum[k + 1] = csum[k] + vmin[k];
      const R = 12;
      for (let k = 0; k < bins; k++) {
        work[k] = 0;
        const m = mag[k];
        if (k < 2 || k >= bins - 2) continue;
        if (m < mag[k - 1] || m < mag[k + 1] || m < mag[k - 2] || m < mag[k + 2]) continue;
        const a = Math.max(0, k - R), b = Math.min(bins, k + R + 1);
        const mean = (csum[b] - csum[a]) / (b - a);
        // a real partial is a narrow spike (~7x its surroundings for a pure tone);
        // noise / clicks make lots of small bumps. Be stricter up high.
        if (m < (k * binHz > 800 ? PK_HI : PK_LO) * mean) continue;
        const c = m - 4 * nf[k];
        if (c > 0) work[k] = c;
      }


      // Onset detector: spectral flux over semitone bands (SuperFlux-style max
      // filter so vibrato doesn't count). Hammer strikes give a sharp spike.
      for (let j = 0; j < NB; j++) {
        let p = 0, q = 0;
        for (let k = bands[j][0]; k <= bands[j][1]; k++) { if (mag[k] > p) p = mag[k]; if (nf[k] > q) q = nf[k]; }
        bandNow[j] = p; bandFl[j] = 4 * q;
      }
      let flux = 0;
      for (let j = 0; j < NB; j++) {
        let ref = 0;
        for (let jj = Math.max(0, j - 1); jj <= Math.min(NB - 1, j + 1); jj++) ref = Math.max(ref, band1[jj], band2[jj]);
        const dd = Math.log((bandNow[j] + bandFl[j]) / (ref + bandFl[j]));
        if (dd > 0) flux += dd;
      }
      flux /= NB;
      band2.set(band1); band1.set(bandNow); frames++;
      const sorted = fluxHist.slice().sort((a, b) => a - b);
      const med = sorted.length ? sorted[sorted.length >> 1] : 0;
      out.onset = frames > 3 && fluxPrev >= flux && fluxPrev > fluxPrev2 && fluxPrev > Math.max(0.08, 2 * med + 0.02);
      out.flux = fluxPrev;
      fluxHist.push(flux); if (fluxHist.length > 30) fluxHist.shift();
      fluxPrev2 = fluxPrev; fluxPrev = flux;

      work0.set(work);
      for (let i = 0; i < NN; i++) { noiseSal[i] = salience(nf, i) * 4; taken[i] = 0; }
      allSal.fill(0);
      const accSal = new Map();

      // Continuity: notes that were sounding last frame claim their partials first
      // (low to high), so a held bass note can't be mistaken for its overtones.
      for (let i = 0; i < NN; i++) allSal[i] = salience(work, i);
      let firstMax = 0;
      // (only notes the tracker has confirmed as playing: `held` = list of midi)
      const sticky = (held || []).map(m => m - LO).filter(i => prevAcc.has(i)).sort((a, b) => a - b);
      for (const i of sticky) {
        const sNow = salience(work, i);
        if (sNow > K * noiseSal[i] && sNow >= 0.3 * prevAcc.get(i) && present(work, i) >= 1) {
          taken[i] = 1; firstMax = Math.max(firstMax, sNow);
          out.push({ midi: notes[i].midi, sal: sNow, snr: sNow / (noiseSal[i] + 1e-12), cents: centsOf(i) });
          accSal.set(i, sNow);
          subtract(i);
        }
      }
      for (let iter = 0; iter < 10; iter++) {
        let best = -1, bs = 0;
        for (let i = 0; i < NN; i++) {
          if (taken[i]) { sal[i] = 0; continue; }
          sal[i] = salience(work, i);
          if (sal[i] > bs) { bs = sal[i]; best = i; }
        }
        if (best < 0) break;
        if (iter === 0) firstMax = Math.max(firstMax, bs);
        if (bs < firstMax * 0.15) break;

        // If a lower note (octave / twelfth / two octaves down) is itself a
        // plausible note, take it first: this candidate may just be its overtone.
        let c = best;
        for (const iv of [24, 19, 12]) {
          const lower = best - iv;
          if (lower < 0 || taken[lower]) continue;
          if (sal[lower] >= 0.5 * sal[best] && sal[lower] > K * noiseSal[lower] && (fundOk(lower, true) || bassOk(lower, sal[best]))) { c = lower; break; }
        }

        const s = sal[c];
        const midiC = notes[c].midi;
        // high notes have few partials, so clicks/hiss can fake them: demand more
        const okNoise = s > K * noiseSal[c] * (midiC >= 84 ? 1 + (midiC - 84) / 8 : 1);
        const okShape = notes[c].harms.length <= 2 ? present(work, c) >= 1 : present(work, c) >= 2;
        // A real note needs its own fundamental (bass: fundamental or 2nd partial);
        // otherwise it's a "virtual" note made of other notes' overtones.
        const okFund = fundOk(c);
        // Octave / twelfth / double-octave above an accepted note: what's left after
        // subtracting the lower note must be strong on its own.
        let okOver = true;
        // right next to a note we already have: needs strong evidence of its own
        for (const nb of [c - 1, c + 1]) {
          if (nb < 0 || nb >= NN) continue;
          const ns = Math.max(accSal.get(nb) || 0, recent[nb]);
          if (ns && s < 0.5 * ns) okOver = false;
        }
        for (const iv of [12, 19, 24, 28, 31, 34, 36, 38, 40, 42, 43, 44, 46, 47, 48]) {
          if (c - iv < 0) continue;
          const ls = Math.max(accSal.get(c - iv) || 0, recent[c - iv]);
          if (!ls) continue;
          const need = iv === 12 ? 0.4 : iv <= 24 ? 0.3 : 0.25;
          if (s < need * ls && !(iv === 12 && s >= 0.25 * ls && evenBoost(c - 12) > 2.1)) okOver = false;
        }
        taken[c] = 1;
        if (!(okNoise && okShape && okFund && okOver)) {
          if (c === best && !okNoise) break; // strongest candidate failed: nothing else will pass
          continue;
        }
        out.push({ midi: notes[c].midi, sal: s, snr: s / (noiseSal[c] + 1e-12), cents: centsOf(c) });
        accSal.set(c, s);

        subtract(c);
      }
      const dec = Math.exp(-dt / 0.15);
      for (let i = 0; i < NN; i++) recent[i] *= dec;
      for (const [i, v] of accSal) if (v > recent[i]) recent[i] = v;
      prevAcc = accSal;
      out.energy = allSal; // per-note salience before subtraction (index = midi - 21)
      return out;
    }

    return { analyze, get level() { return level; }, binHz, bins };
  }

  // Turns frame-by-frame detections into clean note on/off events.
  //
  // pianoOnly applies two things every piano note does and voices, whistling,
  // humming, talking etc. don't:
  //   1. ATTACK: the note's own energy jumps from (near) nothing to full in
  //      well under ~0.13 s (hammer strike). Slow swells are rejected.
  //   2. DECAY: after the attack it only fades. A note that holds steady or
  //      swells is switched off and that pitch is ignored until it goes quiet.
  const HARM_IV = [12, 19, 24, 28, 31, 36];

  function createTracker() {
    const st = new Map();
    for (let m = LO; m <= HI; m++) st.set(m, {
      on: false, onCount: 0, offCount: 0, peak: 0, refr: 0, hist: [],
      onAt: 0, peakE: 0, peakUntil: 0, checkFrom: 0, minE: Infinity, minFrom: 0,
      blocked: false, quietFor: 0, cents: [],
    });
    let time = 0;
    const onsets = []; // times of detected attacks (any key)

    const histMin = (h, t0, t1) => { let m = Infinity; for (const p of h) if (p.t >= t0 && p.t <= t1 && p.e < m) m = p.e; return m; };
    const histMax = (h, t0, t1) => { let m = 0; for (const p of h) if (p.t >= t0 && p.t <= t1 && p.e > m) m = p.e; return m; };

    // Look back over this note's energy and describe its most recent attack:
    // the current run of rising energy, how big the jump is, how fast it rose.
    function attackOf(h) {
      const n = h.length; if (n < 3) return null;
      const now = h[n - 1];
      // the peak within the last ~0.15 s (a strike may have peaked a moment ago,
      // e.g. while we were waiting out another key's release)
      let kp = n - 1;
      for (let q = n - 1; q >= 0 && now.t - h[q].t <= 0.15; q--) if (h[q].e > h[kp].e) kp = q;
      const emax = h[kp].e;
      let k = kp;
      // walk back through the rising run (allowing a little jitter)
      while (k > 0 && h[k - 1].e < h[k].e * 1.03 && now.t - h[k - 1].t < 0.5) k--;
      const base = h[k].e;
      if (emax < 1.5 * base + 1e-9) return { none: true };
      const lo = base + 0.1 * (emax - base), hi85 = base + 0.85 * (emax - base);
      let k10 = k; while (k10 < n - 1 && h[k10].e < lo) k10++;
      const startT = h[Math.max(k, k10 - 1)].t;
      let k85 = k10; while (k85 < kp && h[k85].e < hi85) k85++;
      return { startT, rise: h[k85].t - startT, rising: now.e > 1.06 * h[n - 2].e, base, emax };
    }

    function freshStrike(s) {
      const a = attackOf(s.hist);
      return !!a && !a.none && !a.rising && a.rise <= 0.13 && time - a.startT < 0.3 &&
        onsets.some(o => o >= a.startT - 0.06 && o <= a.startT + 0.16);
    }

    function update(dets, dt, pianoOnly = true) {
      time += dt;
      if (dets.onset) onsets.push(time - dt); // onset was peak-picked one frame late
      while (onsets.length && onsets[0] < time - 0.6) onsets.shift();
      const onsetNear = (t0, t1) => onsets.some(o => o >= t0 && o <= t1);
      const ev = [];
      const E = dets.energy || new Float32Array(HI - LO + 1);
      const cur = new Map();
      for (const d of dets) cur.set(d.midi, d);

      // energy history + sharp re-attack candidates
      const jumps = new Map();
      for (const [m, s] of st) {
        const e = E[m - LO];
        s.hist.push({ t: time, e });
        while (s.hist.length && s.hist[0].t < time - 0.6) s.hist.shift();
        if (s.on && cur.has(m)) {
          const pre = histMin(s.hist, time - 0.15, time - 0.03);
          const prevE = s.hist.length > 1 ? s.hist[s.hist.length - 2].e : 0;
          // must still be rising right now (not the tail of an earlier jump)
          if (pre < Infinity && e > 1.8 * pre + 1e-9 && e > 1.1 * prevE) jumps.set(m, e / (pre + 1e-9));
        }
      }

      let anyStart = false;
      for (const [m, s] of st) {
        const e = E[m - LO];
        const d = cur.get(m);
        const v = d ? d.sal : 0;
        s.refr = Math.max(0, s.refr - dt);

        if (s.blocked) {
          s.quietFor = v > 0 ? 0 : s.quietFor + dt;
          if (s.quietFor >= 0.3) { s.blocked = false; s.onCount = 0; }
          else if (!(v > 0 && pianoOnly && freshStrike(s))) continue;  // a new hammer strike lifts the block
          else { s.blocked = false; s.onCount = 1; }
        }

        if (!s.on) {
          if (dets.transient) continue;            // smeared attack frame: hold
          if (v <= 0) { s.onCount = 0; continue; }
          if (++s.onCount < 2) continue;
          if (!pianoOnly) { if (s.onCount >= 3) { start(m, s, d, e); ev.push({ type: 'on', midi: m, vel: velOf(d.snr) }); anyStart = true; } continue; }
          const a = attackOf(s.hist);
          if (!a || a.none) continue;                          // no attack: wait
          if (a.rising && time - a.startT < 0.22) continue;   // still swelling: wait and see
          const aligned = onsetNear(a.startT - 0.06, a.startT + 0.16);
          if (a.rise <= 0.13 && time - a.startT < 0.4 && aligned) {
            start(m, s, d, e); ev.push({ type: 'on', midi: m, vel: velOf(d.snr) }); anyStart = true;
          }                                                   // else: slow swell / no clear strike, keep waiting
          continue;
        }

        // ---- note is on ----
        if (v > s.peak) s.peak = v;
        if (v === 0 || v < 0.1 * s.peak) {
          if (++s.offCount >= 4) { s.on = false; s.onCount = 0; ev.push({ type: 'off', midi: m }); }
          continue;
        }
        s.offCount = 0;

        // re-strike: this note's energy jumps, and the jump isn't just a
        // harmonically related note being struck
        const j = jumps.get(m);
        if (j && !dets.transient && s.refr === 0 && time - s.onAt > 0.1 && (!pianoOnly || onsetNear(time - 0.15, time))) {
          let explained = false;
          for (const iv of HARM_IV) for (const n of [m - iv, m + iv]) {
            const jn = jumps.get(n) || 0;
            const sn = st.get(n);
            const fresh = sn && !sn.on && cur.has(n) && E[n - LO] > 3 * (histMin(sn.hist, time - 0.15, time - 0.03) + 1e-9);
            if (jn > 1.5 * j || fresh) explained = true;
          }
          if (!explained) {
            ev.push({ type: 'off', midi: m });
            ev.push({ type: 'on', midi: m, vel: velOf(d.snr) });
            start(m, s, d, e); anyStart = true;
            continue;
          }
        }

        if (pianoOnly) {
          // 3. PITCH: a piano string holds its pitch to a cent or two; voices drift
          if (d && d.cents !== undefined && !dets.transient) s.cents.push({ t: time, c: d.cents });
          while (s.cents.length && s.cents[0].t < time - 0.22) s.cents.shift();
          if (s.cents.length >= 6 && time - s.onAt < 1.5) {
            let lo = Infinity, hi = -Infinity;
            for (const p of s.cents) { if (p.c < lo) lo = p.c; if (p.c > hi) hi = p.c; }
            if (hi - lo > 10) {
              s.on = false; s.blocked = true; s.quietFor = 0;
              ev.push({ type: 'off', midi: m, reason: 'pitch-drift' });
              continue;
            }
          }
          const eMean = meanE(s.hist, time - 0.1);
          if (time < s.peakUntil) s.peakE = Math.max(s.peakE, eMean);
          else if (time >= s.minFrom) s.minE = Math.min(s.minE, eMean);
          const flat = time >= s.checkFrom && time < s.checkFrom + 0.3 && eMean > 0.94 * s.peakE;
          const swelling = s.minE < Infinity && time > s.minFrom + 0.2 && eMean > 1.6 * s.minE;
          if (flat || swelling) {
            s.on = false; s.blocked = true; s.quietFor = 0;
            ev.push({ type: 'off', midi: m, reason: flat ? 'sustained' : 'swelling' });
          }
        }
      }
      // another key was struck: energy of ringing notes may legitimately jump
      // (shared partials), so restart their decay bookkeeping
      if (anyStart) for (const s of st.values()) if (s.on && s.onAt < time) {
        s.peakE = 0; s.peakUntil = time + 0.18; s.checkFrom = time + 0.3; s.minE = Infinity; s.minFrom = time + 0.18;
      }
      return ev;
    }
    function meanE(h, t0) { let a = 0, n = 0; for (const p of h) if (p.t >= t0) { a += p.e; n++; } return n ? a / n : 0; }
    function start(m, s, d, e) {
      s.on = true; s.peak = d.sal; s.offCount = 0; s.refr = 0.12; s.onAt = time; s.cents = [];
      s.peakE = e; s.peakUntil = time + 0.18; s.checkFrom = time + 0.3;
      s.minE = Infinity; s.minFrom = time + 0.18;
    }
    function velOf(snr) { return Math.max(0.15, Math.min(1, Math.log10(Math.max(1, snr)) / 2.5)); }
    function active() { const a = []; for (const [m, s] of st) if (s.on) a.push(m); return a; }
    return { update, active };
  }

  const api = { createDetector, createTracker, noteFreq, LO, HI, _tune(a, b) { PK_LO = a; PK_HI = b; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PianoDetect = api;
})(typeof window !== 'undefined' ? window : globalThis);
