/**
 * guitar-song.js — the lo-fi guitar/drums/piano/sax loop from the clicker game,
 * pulled out into a standalone, drop-in reusable module for any future game.
 *
 * Everything is synthesized live with the Web Audio API — no audio files at all,
 * so this file is 100% self-contained. Just include the script and call start().
 *
 * Playback uses a lookahead scheduler (notes are scheduled ahead of time against
 * the audio hardware clock, audioCtx.currentTime) rather than relying on
 * setInterval to fire a note in real time. Browsers throttle setInterval/rAF in
 * background tabs to save battery, which would otherwise make the song visibly
 * slow down or stutter when you switch away and back — the audio clock itself
 * isn't throttled, so scheduling against it keeps tempo correct regardless.
 *
 * USAGE
 * -----
 *   <script src="guitar-song.js"></script>
 *   <script>
 *     // browsers block audio until a real user gesture, so start it from one —
 *     // a click/keydown handler you already have is perfect:
 *     window.addEventListener("mousedown", () => Song.start(), { once: true });
 *     window.addEventListener("keydown",   () => Song.start(), { once: true });
 *
 *     // a mute button:
 *     muteBtn.addEventListener("click", () => {
 *       const playing = Song.toggle();
 *       muteBtn.textContent = playing ? "🎵" : "🔇";
 *     });
 *
 *     // optional: tweak overall song volume, 0–1 (default 1)
 *     Song.setVolume(0.6);
 *   </script>
 *
 * API
 * ---
 *   Song.start()          — create the audio graph (if needed) and start the loop.
 *   Song.stop()            — stop the loop (audio graph stays alive, ready to resume).
 *   Song.toggle()           — flip start/stop; returns true if now playing.
 *   Song.isPlaying()         — current playing state.
 *   Song.setVolume(0–1)       — overall song volume (applied on top of each layer's own mix).
 *   Song.getStep()             — current step index (0..stepCount-1) in the loop.
 *   Song.seekTo(i)               — jump playback to step i; the next tick plays from there.
 *   Song.onStep(cb)                — cb(stepIndex) fires every step; returns an unsubscribe fn.
 *                                      use it to sync a UI (e.g. a scrollable timeline) to the music.
 *   Song.getPattern()                — { stepCount, stepMs, chordNames, guitarNotes, drums, sax }
 *                                        read-only snapshot of the song data, for building that UI.
 */
window.Song = (function(){
  "use strict";

  let audioCtx = null;
  let masterGain = null, songGain = null;
  let guitarGain = null, drumGain = null, pianoGain = null, saxGain = null, sax2Gain = null;
  let musicTimer = null;
  let musicStepIndex = 0;
  let nextNoteTime = 0; // audioCtx time the next step should play at
  let playing = false;
  const stepListeners = [];

  // how far ahead (in audio-clock seconds) we're willing to schedule notes, and
  // how often (in real ms) we check whether it's time to schedule more. If the
  // tab is backgrounded, this setInterval can fire late or rarely — but every
  // note it schedules still gets the CORRECT audioCtx.currentTime-based start
  // time, so playback stays on-tempo; a late check just schedules a small
  // catch-up burst instead of the song dragging.
  const SCHEDULE_AHEAD_S = 0.12;
  const LOOKAHEAD_MS = 25;

  function ensureAudio(){
    if(audioCtx) return;
    try{
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 1;
      masterGain.connect(audioCtx.destination);

      songGain = audioCtx.createGain(); // overall song volume, see setVolume()
      songGain.gain.value = 1;
      songGain.connect(masterGain);

      guitarGain = audioCtx.createGain();
      guitarGain.gain.value = 0.09;
      guitarGain.connect(songGain);

      drumGain = audioCtx.createGain();
      drumGain.gain.value = 0.35;
      drumGain.connect(songGain);

      pianoGain = audioCtx.createGain();
      pianoGain.gain.value = 0.05;
      pianoGain.connect(songGain);

      saxGain = audioCtx.createGain();
      saxGain.gain.value = 0.08;
      saxGain.connect(songGain);

      sax2Gain = audioCtx.createGain();
      sax2Gain.gain.value = 0.09; // the expressive lead — plays even more sparsely, so it can stand out
      sax2Gain.connect(songGain);
    }catch(e){
      audioCtx = null; // Web Audio unsupported — start()/stop() just no-op
    }
  }

  // ============================================================
  // The tune: Am7 – Fmaj7 – Cmaj7 – G7, one bar of 16 sixteenth-note steps
  // ============================================================
  const MUSIC_LOOP = [
    220.00, 261.63, 329.63, 392.00,
    174.61, 220.00, 261.63, 329.63,
    261.63, 329.63, 392.00, 493.88,
    196.00, 246.94, 293.66, 349.23
  ];
  const MUSIC_STEP_MS = 420;
  const MUSIC_NOTE_TAIL_S = 1.3; // longer than the step so guitar plucks ring/overlap naturally
  const CHORD_NAMES = ["Am7", "Fmaj7", "Cmaj7", "G7"]; // one per 4-step group

  // kick on 0/6/8/14, snare backbeat on 4/12 (the "2" and "4" over 16 steps), hats throughout
  const DRUM_PATTERN = [
    { kick:true,  hat:true },  { hat:true },               { hat:true },  { hat:true },
    { snare:true, hat:true },  { hat:true },               { kick:true, hat:true }, { hat:true },
    { kick:true,  hat:true },  { hat:true },               { hat:true },  { hat:true },
    { snare:true, hat:true },  { hat:true },               { kick:true, hat:true }, { hat:true }
  ];

  // a sparse smooth-jazz sax riff noodling around each chord's tones; null = rest
  const SAX_PATTERN = [
    null, null, { freq:329.63, dur:0.5 }, { freq:392.00, dur:0.4 },  // Am7: E4, G4
    null, null, { freq:440.00, dur:0.6 }, null,                     // Fmaj7: A4
    null, null, { freq:329.63, dur:0.5 }, { freq:392.00, dur:0.4 }, // Cmaj7: E4, G4
    null, null, { freq:293.66, dur:0.7 }, null                      // G7: D4, phrase-ender
  ];

  // a second, more expressive sax lead — a single 48-step (3-measure) phrase
  // that only fully repeats every 3 times through the chord loop, so it lands
  // on a different beat each measure instead of locking to the same 1-measure
  // cycle as everything else. Builds from sparse (measure 1) to a climax with
  // a big held note (measure 3) before looping back around.
  const EXPRESSIVE_SAX_LOOP_STEPS = 48;
  const EXPRESSIVE_SAX_PATTERN = (()=>{
    const p = new Array(EXPRESSIVE_SAX_LOOP_STEPS).fill(null);
    // measure 1 (steps 0-15): sparse intro phrase
    p[2]  = { freq:329.63, dur:0.6 };  // E4, over Am7
    p[7]  = { freq:523.25, dur:0.7 };  // C5, over Fmaj7
    p[11] = { freq:392.00, dur:0.5 };  // G4, over Cmaj7
    p[14] = { freq:293.66, dur:1.0 };  // D4, over G7 — held, a breath
    // measure 2 (steps 16-31): a bit busier
    p[18] = { freq:440.00, dur:0.5 };  // A4, over Am7
    p[22] = { freq:349.23, dur:0.4 };  // F4, over Fmaj7
    p[23] = { freq:440.00, dur:0.6 };  // A4, ascending
    p[27] = { freq:493.88, dur:0.5 };  // B4, over Cmaj7 (the 7th — a color tone)
    p[30] = { freq:392.00, dur:0.9 };  // G4, over G7, held
    // measure 3 (steps 32-47): the climax, then a big finishing note
    p[33] = { freq:523.25, dur:0.4 };  // C5
    p[34] = { freq:659.25, dur:0.5 };  // E5, over Am7, up an octave
    p[38] = { freq:440.00, dur:0.6 };  // A4, over Fmaj7
    p[39] = { freq:392.00, dur:0.4 };  // G4
    p[42] = { freq:659.25, dur:0.5 };  // E5, over Cmaj7
    p[43] = { freq:523.25, dur:0.4 };  // C5
    p[46] = { freq:293.66, dur:1.3 };  // D4, over G7 — the big phrase-ender before it loops
    return p;
  })();

  // ============================================================
  // Guitar: Karplus-Strong plucked-string synthesis — a burst of noise fed
  // through a decaying "leaky average" delay loop, the classic cheap way to
  // get a convincing plucked-string sound with no samples at all.
  // ============================================================
  function karplusStrongBuffer(freq, duration, decay){
    const sampleRate = audioCtx.sampleRate;
    const N = Math.max(2, Math.round(sampleRate / freq));
    const totalSamples = Math.floor(sampleRate * duration);
    const buffer = audioCtx.createBuffer(1, totalSamples, sampleRate);
    const data = buffer.getChannelData(0);
    const ring = new Float32Array(N);
    for(let i=0; i<N; i++) ring[i] = Math.random() * 2 - 1; // the "pluck"
    let idx = 0;
    for(let i=0; i<totalSamples; i++){
      const current = ring[idx];
      data[i] = current;
      ring[idx] = 0.5 * (current + ring[(idx+1) % N]) * decay; // leaky integrator = decay + damping
      idx = (idx+1) % N;
    }
    const attackSamples = Math.min(60, totalSamples);
    for(let i=0; i<attackSamples; i++) data[i] *= i / attackSamples; // soften the initial click
    const tailSamples = Math.min(Math.floor(sampleRate * 0.05), totalSamples);
    for(let i=0; i<tailSamples; i++){
      const p = totalSamples - tailSamples + i;
      data[p] *= 1 - (i / tailSamples); // guarantee a click-free end
    }
    return buffer;
  }

  const guitarBufferCache = new Map();
  function getGuitarBuffer(freq){
    const key = freq.toFixed(2);
    let buf = guitarBufferCache.get(key);
    if(!buf){
      buf = karplusStrongBuffer(freq, MUSIC_NOTE_TAIL_S, 0.996);
      guitarBufferCache.set(key, buf);
    }
    return buf;
  }

  // ============================================================
  // Drums
  // ============================================================
  function playKick(t0){
    const osc = audioCtx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(150, t0);
    osc.frequency.exponentialRampToValueAtTime(45, t0 + 0.12);
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.9, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
    osc.connect(g);
    g.connect(drumGain);
    osc.start(t0);
    osc.stop(t0 + 0.2);
  }

  function noiseBurstBuffer(duration){
    const totalSamples = Math.floor(audioCtx.sampleRate * duration);
    const buf = audioCtx.createBuffer(1, totalSamples, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for(let i=0; i<totalSamples; i++) data[i] = (Math.random()*2 - 1) * (1 - i/totalSamples);
    return buf;
  }

  function playSnare(t0){
    const noise = audioCtx.createBufferSource();
    noise.buffer = noiseBurstBuffer(0.15);
    const hp = audioCtx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1500;
    const ng = audioCtx.createGain();
    ng.gain.setValueAtTime(0.5, t0);
    ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(drumGain);
    noise.start(t0);
    noise.stop(t0 + 0.15);

    const osc = audioCtx.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = 180;
    const og = audioCtx.createGain();
    og.gain.setValueAtTime(0.35, t0);
    og.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09);
    osc.connect(og);
    og.connect(drumGain);
    osc.start(t0);
    osc.stop(t0 + 0.1);
  }

  function playHat(t0, accent){
    const noise = audioCtx.createBufferSource();
    noise.buffer = noiseBurstBuffer(0.05);
    const hp = audioCtx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7000;
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(accent ? 0.18 : 0.09, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.05);
    noise.connect(hp);
    hp.connect(g);
    g.connect(drumGain);
    noise.start(t0);
    noise.stop(t0 + 0.05);
  }

  // ============================================================
  // Piano: a few harmonics layered with a fast "hammer strike" attack, each
  // higher harmonic decaying faster than the fundamental, plus a lowpass
  // filter that darkens over the note's life — mimicking how a real piano
  // note loses its brightness quickly while the body tone rings on.
  // ============================================================
  function playPianoNote(freq, t0, duration){
    const filt = audioCtx.createBiquadFilter();
    filt.type = "lowpass";
    filt.frequency.setValueAtTime(5000, t0);
    filt.frequency.exponentialRampToValueAtTime(700, t0 + duration * 0.8);
    filt.connect(pianoGain);

    const harmonics = [
      { mult:1, gain:0.5,  decay:duration        },
      { mult:2, gain:0.25, decay:duration * 0.6  },
      { mult:3, gain:0.12, decay:duration * 0.4  },
      { mult:4, gain:0.06, decay:duration * 0.25 }
    ];
    harmonics.forEach(h=>{
      const osc = audioCtx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq * h.mult;
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(h.gain, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + h.decay);
      osc.connect(g);
      g.connect(filt);
      osc.start(t0);
      osc.stop(t0 + h.decay + 0.05);
    });
  }

  // ============================================================
  // Sax: a sawtooth (reed-like harmonics) through a resonant bandpass filter
  // for the "honk", with slow vibrato and a breathy swell-in attack — a
  // sustained wind-instrument tone, unlike the percussive guitar/piano notes.
  // ============================================================
  function playSaxNote(freq, t0, duration){
    const osc = audioCtx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, t0);

    const vibrato = audioCtx.createOscillator();
    vibrato.type = "sine";
    vibrato.frequency.value = 5.5;
    const vibratoGain = audioCtx.createGain();
    vibratoGain.gain.value = freq * 0.012;
    vibrato.connect(vibratoGain);
    vibratoGain.connect(osc.frequency);

    const filt = audioCtx.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.value = freq * 2.2;
    filt.Q.value = 3;

    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.55, t0 + 0.07);
    g.gain.setValueAtTime(0.55, t0 + duration * 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(filt);
    filt.connect(g);
    g.connect(saxGain);
    osc.start(t0);
    vibrato.start(t0);
    osc.stop(t0 + duration + 0.1);
    vibrato.stop(t0 + duration + 0.1);
  }

  // ============================================================
  // Expressive sax: same reed-through-bandpass idea, but with a pitch "scoop"
  // sliding up into each note, vibrato that starts flat and deepens over the
  // note's sustain (rather than being constant from the start), a dynamic
  // swell partway through, and a pitch "fall-off" at the tail — the kind of
  // phrasing nuances a player adds, versus the steadier main sax line.
  // ============================================================
  function playExpressiveSaxNote(freq, t0, duration){
    const osc = audioCtx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq * 0.94, t0);
    osc.frequency.exponentialRampToValueAtTime(freq, t0 + 0.09); // scoop up into pitch
    osc.frequency.setValueAtTime(freq, t0 + duration * 0.8);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.92, t0 + duration); // fall off at the tail

    const vibrato = audioCtx.createOscillator();
    vibrato.type = "sine";
    vibrato.frequency.value = 5.8;
    const vibratoGain = audioCtx.createGain();
    vibratoGain.gain.setValueAtTime(0, t0);
    vibratoGain.gain.linearRampToValueAtTime(freq * 0.018, t0 + 0.25); // vibrato deepens in, doesn't start constant
    vibrato.connect(vibratoGain);
    vibratoGain.connect(osc.frequency);

    const filt = audioCtx.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.value = freq * 2.4;
    filt.Q.value = 4; // a touch more resonant/honkier than the main sax

    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.5, t0 + 0.1);              // breathy swell-in
    g.gain.linearRampToValueAtTime(0.62, t0 + duration * 0.5);  // dynamic swell mid-note
    g.gain.setValueAtTime(0.62, t0 + duration * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(filt);
    filt.connect(g);
    g.connect(sax2Gain);
    osc.start(t0);
    vibrato.start(t0);
    osc.stop(t0 + duration + 0.15);
    vibrato.stop(t0 + duration + 0.15);
  }

  // ============================================================
  // The step sequencer — schedules guitar + drums + piano + sax together for
  // one step, at an explicit audio-clock time (see the lookahead scheduler below)
  // ============================================================
  function scheduleStep(step, t0, rawIndex){
    const src = audioCtx.createBufferSource();
    src.buffer = getGuitarBuffer(MUSIC_LOOP[step]);
    const g = audioCtx.createGain();
    g.gain.value = 1;
    src.connect(g);
    g.connect(guitarGain);
    src.start(t0);

    const beat = DRUM_PATTERN[step % DRUM_PATTERN.length];
    if(beat.kick) playKick(t0);
    if(beat.snare) playSnare(t0);
    if(beat.hat) playHat(t0, step % 4 === 0);

    if(step % 4 === 0){
      const chordDuration = (MUSIC_STEP_MS/1000) * 4 * 0.95;
      [MUSIC_LOOP[step], MUSIC_LOOP[step+1], MUSIC_LOOP[step+2]]
        .forEach(freq => playPianoNote(freq, t0, chordDuration));
    }

    const saxNote = SAX_PATTERN[step];
    if(saxNote) playSaxNote(saxNote.freq, t0, saxNote.dur);

    // the expressive sax runs on its own 48-step (3-measure) cycle, using the
    // unwrapped step count rather than the 16-step measure index — so it
    // lands on a different beat each time through the chord loop
    const sax2Note = EXPRESSIVE_SAX_PATTERN[rawIndex % EXPRESSIVE_SAX_LOOP_STEPS];
    if(sax2Note) playExpressiveSaxNote(sax2Note.freq, t0, sax2Note.dur);

    // notify UI listeners near the moment the step actually becomes audible
    // (t0 can be slightly ahead of "now" thanks to the lookahead scheduler)
    const delayMs = Math.max(0, (t0 - audioCtx.currentTime) * 1000);
    setTimeout(()=>{
      stepListeners.forEach(cb => { try{ cb(step); }catch(e){} });
    }, delayMs);
  }

  // schedules every step whose time falls within the lookahead window. Runs
  // off setInterval, which browsers may throttle in background tabs — but
  // each note it schedules still gets the correct audioCtx.currentTime-based
  // start time, so a late/rare check just schedules a catch-up burst instead
  // of the song audibly slowing down.
  function scheduler(){
    while(nextNoteTime < audioCtx.currentTime + SCHEDULE_AHEAD_S){
      const rawIndex = musicStepIndex;
      const step = rawIndex % MUSIC_LOOP.length;
      scheduleStep(step, nextNoteTime, rawIndex);
      nextNoteTime += MUSIC_STEP_MS / 1000;
      musicStepIndex++;
    }
  }

  // ============================================================
  // Public API
  // ============================================================
  function start(){
    ensureAudio();
    if(!audioCtx) return; // Web Audio unsupported
    if(audioCtx.state === "suspended") audioCtx.resume();
    if(playing) return;
    playing = true;
    nextNoteTime = audioCtx.currentTime + 0.05;
    scheduler();
    musicTimer = setInterval(scheduler, LOOKAHEAD_MS);
  }

  function stop(){
    playing = false;
    clearInterval(musicTimer);
    musicTimer = null;
  }

  function toggle(){
    if(playing) stop(); else start();
    return playing;
  }

  function isPlaying(){
    return playing;
  }

  function setVolume(v){
    ensureAudio();
    if(songGain) songGain.gain.value = Math.max(0, Math.min(1, v));
  }

  // jump playback to a specific step (0..stepCount-1) — the next scheduling
  // pass (at most LOOKAHEAD_MS away) picks it up from there.
  function seekTo(i){
    const n = MUSIC_LOOP.length;
    musicStepIndex = ((Math.round(i) % n) + n) % n;
  }

  function getStep(){
    return musicStepIndex % MUSIC_LOOP.length;
  }

  // fires cb(stepIndex) every time a step plays — use it to sync a UI (e.g.
  // highlighting the current step in a timeline) to the music.
  function onStep(cb){
    stepListeners.push(cb);
    return () => { // returns an unsubscribe function
      const i = stepListeners.indexOf(cb);
      if(i >= 0) stepListeners.splice(i, 1);
    };
  }

  // read-only snapshot of the song's data, for building a timeline/visualizer
  // without having to duplicate the patterns yourself
  function getPattern(){
    return {
      stepCount: MUSIC_LOOP.length,
      stepMs: MUSIC_STEP_MS,
      chordNames: CHORD_NAMES.slice(),
      guitarNotes: MUSIC_LOOP.slice(),
      drums: DRUM_PATTERN.map(b => Object.assign({}, b)),
      sax: SAX_PATTERN.map(n => n ? Object.assign({}, n) : null),
      // the expressive sax runs on its own longer cycle — 48 steps (3 measures)
      // rather than stepCount (1 measure) — so it's kept separate here
      sax2StepCount: EXPRESSIVE_SAX_LOOP_STEPS,
      sax2: EXPRESSIVE_SAX_PATTERN.map(n => n ? Object.assign({}, n) : null)
    };
  }

  return { start, stop, toggle, isPlaying, setVolume, seekTo, getStep, onStep, getPattern };
})();
