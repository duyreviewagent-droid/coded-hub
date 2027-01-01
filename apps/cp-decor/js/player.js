// Playback: clock, preview rendering, video-element sync and music scheduling (the AVPlayer side of Studio.swift).
import { Renderer } from './gl.js';
import { starts, clipIndex, clipLength, transitionLength, sourceTime, aspectSize, videoDuration, clamp } from './model.js';
import { audio, isDemo, demoSource, videoEl, allVideos, audioBuffer, unlockAudio } from './media.js';

export class Player {
  constructor(st, canvas) {
    this.st = st;
    this.canvas = canvas;
    this.r = new Renderer(canvas);
    this.playing = false;
    this.t0 = 0; this.c0 = 0; this.clockAudio = false;
    this.dirty = true;
    this.lastFrame = -1;
    this.music = [];         // scheduled { src, gain }
    this.exporting = null;
    this.onTime = () => {};
    this.onEnd = () => {};
    this.displayScale = 1;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); });
  }

  get p() { return this.st.project; }
  now() { return this.clockAudio && audio.ctx ? audio.ctx.currentTime : performance.now() / 1000; }
  renderSize() { return this.exporting ? this.exporting.size : aspectSize(this.p.aspect, 720); }

  // MARK: transport

  play() {
    if (this.playing) return;
    unlockAudio();
    const dur = videoDuration(this.p);
    if (dur <= 0) return;
    this.clockAudio = !!(audio.ctx && audio.ctx.state === 'running');
    this.t0 = this.st.time;
    this.c0 = this.now();
    this.playing = true;
    this.scheduleMusic();
    this.syncVideos(true);
    this.dirty = true;
  }
  pause() {
    if (!this.playing) return;
    this.playing = false;
    this.stopMusic();
    for (const e of allVideos()) { try { e.v.pause(); } catch (err) {} if (e.gain) e.gain.gain.value = 0; }
    this.syncVideos(false);
    this.dirty = true;
  }
  /** Restart audio + videos from the current time (after a seek or an edit while playing). */
  resync() {
    if (!this.playing) { this.syncVideos(false); this.dirty = true; return; }
    this.t0 = this.st.time; this.c0 = this.now();
    this.stopMusic(); this.scheduleMusic();
    this.syncVideos(true);
    this.dirty = true;
  }

  tick() {
    if (this.playing) {
      const dur = videoDuration(this.p);
      let t = this.t0 + (this.now() - this.c0);
      if (t >= dur) {
        t = Math.max(0, dur - 1 / this.p.fps * 0.5);
        this.st.time = t;
        this.pause();
        this.onEnd();
      } else this.st.time = t;
      this.syncVideos(true);
      this.onTime();
    }
    const frame = Math.floor(this.st.time * this.p.fps + 1e-6);
    if (this.dirty || (this.playing && frame !== this.lastFrame)) {
      this.lastFrame = frame;
      this.dirty = false;
      this.renderPreview();
    }
  }

  // MARK: rendering

  source(slotPrefix) {
    return (clip, srcT, idx) => {
      const slot = idx % 2;
      if (isDemo(clip.path)) return demoSource(clip.path, srcT, slotPrefix + slot);
      const e = videoEl(clip.path, slot);
      if (!e) return null;
      const v = e.v;
      if (!this.playing && Math.abs(v.currentTime - srcT) > 0.02 && !v.seeking) { try { v.currentTime = srcT; } catch (err) {} }
      if (v.readyState < 2 || !v.videoWidth) return null;
      return { img: v, w: v.videoWidth, h: v.videoHeight, key: null };
    };
  }

  renderPreview() {
    const { w, h } = this.renderSize();
    const cmp = this.st.compareOn && !this.exporting ? this.st.compareX : null;
    try {
      const img = this.r.frame(this.p, this.st.time, w, h, this.source('p'), { compare: cmp });
      this.r.present(img);
    } catch (e) { console.error(e); }
  }

  /** Full-quality still of the current frame as a canvas. */
  still(short = 1080) {
    const { w, h } = aspectSize(this.p.aspect, short);
    const img = this.r.frame(this.p, this.st.time, w, h, this.source('p'));
    const cv = this.r.readCanvas(img);
    this.dirty = true;
    return cv;
  }

  /** Size the preview canvas backing store to its on-screen size (DPR capped at 2). */
  fitCanvas(cssW, cssH) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const { w, h } = this.renderSize();
    const bw = Math.max(2, Math.min(Math.round(cssW * dpr), w)), bh = Math.max(2, Math.round(bw * h / w));
    if (this.exporting) return;
    if (this.canvas.width !== bw || this.canvas.height !== bh) { this.canvas.width = bw; this.canvas.height = bh; this.dirty = true; }
  }

  // MARK: video elements

  parts(t) {
    const p = this.p;
    if (!p.clips.length) return [];
    const st = starts(p);
    const i = clipIndex(p, t, st);
    const out = [i];
    if (i > 0 && t < st[i] + transitionLength(p, i - 1)) out.unshift(i - 1);
    return out.map(idx => ({ idx, clip: p.clips[idx], start: st[idx] }));
  }

  syncVideos(playing) {
    const p = this.p, t = this.st.time;
    const parts = this.parts(t);
    const used = new Set();
    for (const { idx, clip, start } of parts) {
      if (isDemo(clip.path)) continue;
      const e = videoEl(clip.path, idx % 2);
      if (!e) continue;
      used.add(e);
      const len = clipLength(clip), local = t - start;
      const target = sourceTime(clip, Math.min(local, len));
      const v = e.v;
      const frozen = clip.freeze != null;
      if (playing && !frozen) {
        const rate = clamp(clip.speed, 0.0625, 16);
        if (Math.abs(v.playbackRate - rate) > 0.001) try { v.playbackRate = rate; } catch (err) {}
        if (Math.abs(v.currentTime - target) > 0.3) try { v.currentTime = target; } catch (err) {}
        if (v.paused) v.play().catch(() => {});
      } else {
        if (!v.paused) v.pause();
        if (Math.abs(v.currentTime - target) > 0.02) try { v.currentTime = target; } catch (err) {}
      }
      // clip sound with the fades the transitions make
      let g = frozen || clip.muted ? 0 : clip.volume * p.videoVolume;
      const dIn = transitionLength(p, idx - 1), dOut = transitionLength(p, idx);
      if (dIn > 0 && local < dIn) g *= clamp(local / dIn, 0, 1);
      if (dOut > 0 && local > len - dOut) g *= clamp((len - local) / dOut, 0, 1);
      if (!playing || this.exporting?.silentVideo) g = 0;
      if (e.gain) e.gain.gain.value = g;
      else v.volume = clamp(g, 0, 1);
      if (!e.hooked) {
        e.hooked = true;
        const poke = () => { if (!this.playing) this.dirty = true; };
        v.addEventListener('seeked', poke); v.addEventListener('loadeddata', poke);
      }
    }
    // warm up the next clip so the cut is clean
    if (playing && parts.length) {
      const last = parts[parts.length - 1];
      const ni = last.idx + 1;
      if (ni < p.clips.length && last.start + clipLength(last.clip) - t < 1.2 && !isDemo(p.clips[ni].path)) {
        const e = videoEl(p.clips[ni].path, ni % 2);
        if (e && !used.has(e)) {
          used.add(e);
          if (!e.v.paused) e.v.pause();
          if (Math.abs(e.v.currentTime - p.clips[ni].sourceIn) > 0.05) try { e.v.currentTime = p.clips[ni].sourceIn; } catch (err) {}
          if (e.gain) e.gain.gain.value = 0;
        }
      }
    }
    for (const e of allVideos()) if (!used.has(e)) { if (!e.v.paused) e.v.pause(); if (e.gain) e.gain.gain.value = 0; }
  }

  // MARK: music (Builder's music tracks: chunks for looping, fade in / out ramps)

  musicPlan(m, vidEnd) {
    const mediaDur = m.mediaDuration;
    const end = Math.min(m.start + m.duration, vidEnd);
    const chunks = [];
    if (end - m.start <= 0.05) return { chunks, realEnd: m.start };
    let at = m.start, src = clamp(m.offset, 0, Math.max(0, mediaDur - 0.1));
    while (at < end - 0.01) {
      const chunk = Math.min(end - at, mediaDur - src);
      if (chunk <= 0.01) break;
      chunks.push({ at, src, len: chunk });
      at += chunk;
      if (!m.loop) break;
      src = 0;
    }
    return { chunks, realEnd: at };
  }

  scheduleMusic() {
    const ctx = audio.ctx;
    if (!ctx) return;
    const p = this.p, T = this.st.time, vidEnd = videoDuration(p);
    const now = ctx.currentTime;
    const lead = this.clockAudio ? 0 : 0.0;
    for (const m of p.music) {
      const buf = audioBuffer(m.path);
      if (!buf) continue;
      const { chunks, realEnd } = this.musicPlan(m, vidEnd);
      if (!chunks.length || realEnd <= T) continue;
      const gain = ctx.createGain();
      gain.connect(audio.master);
      const v = m.volume, len = realEnd - m.start;
      const fi = Math.min(m.fadeIn, len * 0.45), fo = Math.min(m.fadeOut, len * 0.45);
      const pts = [[m.start, fi > 0.01 ? 0 : v]];
      if (fi > 0.01) pts.push([m.start + fi, v]);
      if (fo > 0.01) { pts.push([realEnd - fo, v]); pts.push([realEnd, 0]); }
      const at = x => {
        if (x <= pts[0][0]) return pts[0][1];
        for (let i = 0; i < pts.length - 1; i++) if (x >= pts[i][0] && x <= pts[i + 1][0]) {
          const s = pts[i + 1][0] - pts[i][0];
          return s <= 0 ? pts[i + 1][1] : pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (x - pts[i][0]) / s;
        }
        return pts[pts.length - 1][1];
      };
      const g = gain.gain;
      g.setValueAtTime(at(T), now + lead);
      for (const [x, val] of pts) if (x > T) g.linearRampToValueAtTime(val, now + lead + (x - T));
      for (const c of chunks) {
        const ce = c.at + c.len;
        if (ce <= T) continue;
        const s0 = Math.max(c.at, T);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = 1;
        src.connect(gain);
        const off = c.src + (s0 - c.at);
        try { src.start(now + lead + (s0 - T), off, ce - s0); } catch (e) { continue; }
        this.music.push({ src, gain });
      }
    }
  }
  stopMusic() {
    for (const m of this.music) { try { m.src.stop(); } catch (e) {} try { m.gain.disconnect(); } catch (e) {} }
    this.music = [];
  }
}
