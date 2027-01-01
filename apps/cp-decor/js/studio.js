// Studio: the editing model (port of Studio.swift + Selection.swift).
import {
  uid, clone, clamp, newProject, fixProject, newClip, newMusic, newTitle, newLook, NEUTRAL, COLOR_KEYS, EFFECT_KEYS,
  clipLength, lookAt, sourceTime, starts, videoDuration, clipIndex, splitProject, withStyle, lerpLook, presetNamed, PRESETS,
  TITLE_STYLES, LIBRARY, MOM, aspectSize, fmtNum, transitionLength,
} from './model.js';
import * as media from './media.js';

const SAVE_KEY = 'decor.project.v1';

export class Studio {
  constructor() {
    this.project = newProject();
    this.selection = null;          // { kind: 'clip'|'moment'|'title'|'music', id }
    this.multi = new Set();
    this.clipboard = { clips: [], moments: [], titles: [], music: [], anchor: 0 };
    this.tab = 'looks';
    this.compareOn = false;
    this.compareX = 0.5;
    this.pps = 80;
    this.presetThumbs = {};
    this.thumbsKey = '';
    this.frameStrip = [];
    this.savedAt = 0;
    this.toast = null;
    this.lookClipboard = null;
    this.previewingTrack = null;
    this.preparingTrack = null;
    this.time = 0;
    this.undoStack = []; this.redoStack = [];
    this.lastEdit = ['', 0];
    this.dirty = false;
    this.persist = !/[?&]nosave/.test(location.search);
    this.listeners = [];
    this.player = null;
    this.ui = null;                 // set by the UI: { confirm, pickFiles, pickSong, download }
    this.previewSrc = null;
    this.exportJob = null;
    setInterval(() => this.autosave(), 30000);
  }

  on(f) { this.listeners.push(f); }
  emit(kind = 'ui') { for (const f of this.listeners) f(kind); }

  // MARK: derived

  get duration() { return videoDuration(this.project); }
  get fps() { return this.project.fps; }
  get frameDur() { return 1 / this.project.fps; }
  get playing() { return !!(this.player && this.player.playing); }
  get starts() { return starts(this.project); }
  get targetIndex() {
    const p = this.project;
    if (this.selection?.kind === 'clip') { const i = p.clips.findIndex(c => c.id === this.selection.id); if (i >= 0) return i; }
    return clipIndex(p, this.time);
  }
  get targetClip() { const i = this.targetIndex; return i == null ? null : this.project.clips[i]; }
  localTime(i) { return clamp(this.time - this.starts[i], 0, clipLength(this.project.clips[i])); }
  get currentLook() {
    const i = this.targetIndex;
    if (i == null) return newLook();
    return lookAt(this.project.clips[i], this.localTime(i));
  }
  get frameNumber() { return Math.floor(this.time * this.fps + 1e-6); }

  // MARK: editing + undo

  edit(name, coalesce, f) {
    if (typeof coalesce === 'function') { f = coalesce; coalesce = false; }
    const now = performance.now();
    if (!(coalesce && this.lastEdit[0] === name && now - this.lastEdit[1] < 1200)) {
      this.undoStack.push(this.project);
      if (this.undoStack.length > 300) this.undoStack.shift();
      this.redoStack = [];
    }
    this.lastEdit = [name, now];
    const p = clone(this.project);
    f(p);
    this.setProject(p);
    this.dirty = true;
  }
  setProject(p) {
    const old = this.project;
    this.project = p;
    this.projectChanged(old);
  }
  undo() {
    const p = this.undoStack.pop();
    if (!p) { this.flash('Nothing to undo'); return; }
    this.redoStack.push(this.project);
    this.lastEdit = ['', 0];
    this.setProject(p);
    this.dirty = true;
    this.fixSelection();
  }
  redo() {
    const p = this.redoStack.pop();
    if (!p) return;
    this.undoStack.push(this.project);
    this.lastEdit = ['', 0];
    this.setProject(p);
    this.dirty = true;
    this.fixSelection();
  }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  fixSelection() {
    if (this.selection && !this.selFor(this.selection.id)) this.selection = null;
    for (const id of [...this.multi]) if (!this.selFor(id)) this.multi.delete(id);
    this.emit();
  }

  flash(s) {
    this.toast = s;
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => { if (this.toast === s) { this.toast = null; this.emit('toast'); } }, 2200);
    this.emit('toast');
  }

  structureKey(p) {
    let s = `${p.aspect}|${p.fps}|${p.videoVolume}|`;
    for (const c of p.clips) s += `${c.id}${c.path}${c.sourceIn}${c.sourceOut}${c.speed}${c.freeze}${c.volume}${c.muted}${c.transition.kind}${c.transition.duration};`;
    for (const m of p.music) s += `${m.path}${m.start}${m.offset}${m.duration}${m.volume}${m.fadeIn}${m.fadeOut}${m.loop};`;
    return s;
  }

  projectChanged(old) {
    const pl = this.player;
    if (this.time > this.duration) this.time = Math.max(0, this.duration - this.frameDur * 0.5);
    if (pl) {
      pl.dirty = true;
      if (this.structureKey(old) !== this.structureKey(this.project)) pl.resync();
    }
    this.scheduleLookThumbs();
    this.scheduleFrameStrip();
    this.emit('project');
  }

  // MARK: playback

  togglePlay() {
    const pl = this.player;
    if (!pl || !this.project.clips.length) return;
    if (pl.playing) { this.pause(); return; }
    if (this.time >= this.duration - this.frameDur * 1.5) this.seek(0);
    pl.play();
    this.emit();
  }
  pause() {
    if (this.player?.playing) { this.player.pause(); this.scheduleLookThumbs(); this.scheduleFrameStrip(); this.emit(); }
  }
  seek(t) {
    this.time = clamp(t, 0, Math.max(0, this.duration - this.frameDur * 0.5));
    if (this.player) this.player.resync();
    if (!this.playing) { this.scheduleLookThumbs(); this.scheduleFrameStrip(); }
    this.emit('time');
  }
  step(frames) {
    this.pause();
    const f = Math.round(this.time * this.fps) + frames;
    this.seek(f / this.fps + 0.0001);
  }
  /** Pull `t` onto the playhead / clip edges when it's within a few pixels. */
  snap(t) {
    const tol = 8 / this.pps;
    let best = t, bd = tol;
    for (const c of [this.time, this.duration, ...this.starts]) if (Math.abs(c - t) < bd) { bd = Math.abs(c - t); best = c; }
    return best;
  }
  jumpClip(dir) {
    const s = [...this.starts, this.duration], t = this.time;
    if (dir > 0) { const n = s.find(x => x > t + this.frameDur * 0.5); if (n != null) this.seek(n); }
    else { const n = s.filter(x => x < t - this.frameDur * 0.5).pop(); if (n != null) this.seek(n); }
  }
  jumpKeyframe(dir) {
    const st = this.starts, all = [];
    this.project.clips.forEach((c, i) => c.keys.forEach(k => all.push(st[i] + k.t)));
    all.sort((a, b) => a - b);
    const t = this.time;
    const n = dir > 0 ? all.find(x => x > t + this.frameDur * 0.5) : all.filter(x => x < t - this.frameDur * 0.5).pop();
    if (n != null) this.seek(n); else this.flash('No more keyframes that way');
  }

  // MARK: import

  importPanel() { this.ui?.pickFiles(files => this.importFiles(files)); }

  async importFiles(list) {
    let added = 0;
    for (const f of list) {
      const r = await media.importFile(f);
      if (!r) continue;
      if (!r.isAudio) {
        this.edit('Import', p => {
          if (!p.media.some(m => m.path === r.path)) p.media.push({ id: uid(), path: r.path, name: r.name, duration: r.duration, isAudio: false });
          p.clips.push(newClip({ path: r.path, name: r.name, mediaDuration: r.duration, sourceOut: r.duration }));
        });
      } else {
        this.addMusic(r.path, r.name, r.duration);
        this.edit('Import', p => {
          if (!p.media.some(m => m.path === r.path)) p.media.push({ id: uid(), path: r.path, name: r.name, duration: r.duration, isAudio: true });
        });
      }
      added++;
    }
    if (!added) this.flash("Couldn't read those files");
    else this.flash(`Added ${added} file${added === 1 ? '' : 's'}`);
  }

  addFromBin(m) {
    if (m.isAudio) { this.addMusic(m.path, m.name, m.duration); return; }
    const t = this.time;
    this.edit('Add clip', p => {
      const c = newClip({ path: m.path, name: m.name, mediaDuration: m.duration, sourceOut: m.duration });
      const i = clipIndex(p, t);
      if (i != null && p.clips.length) p.clips.splice(i + 1, 0, c); else p.clips.push(c);
    });
  }
  removeFromBin(m) { this.edit('Remove media', p => { p.media = p.media.filter(x => x.id !== m.id); }); }

  // MARK: clip operations

  splitAtPlayhead() {
    if (!this.project.clips.length) return;
    const t = this.time;
    this.edit('Split', p => { splitProject(p, t, this.frameDur); });
    const i = clipIndex(this.project, t);
    if (i != null) this.select({ kind: 'clip', id: this.project.clips[i].id });
    this.flash('Split ✂︎');
  }
  duplicateClip() {
    const i = this.targetIndex;
    if (i == null) return;
    const c = clone(this.project.clips[i]);
    c.id = uid();
    c.keys.forEach(k => { k.id = uid(); });
    this.edit('Duplicate', p => { p.clips.splice(i + 1, 0, c); });
    this.select({ kind: 'clip', id: c.id });
  }
  moveClip(id, newIndex) {
    const i = this.project.clips.findIndex(c => c.id === id);
    if (i < 0) return;
    const j = clamp(newIndex, 0, this.project.clips.length - 1);
    if (i === j) return;
    this.edit('Move clip', p => { const [c] = p.clips.splice(i, 1); p.clips.splice(j, 0, c); });
  }
  modifyClip(name, coalesce, f) {
    const i = this.targetIndex;
    if (i == null) return;
    this.edit(name, coalesce, p => f(p.clips[i]));
  }
  modifyClipId(id, name, coalesce, f) {
    const i = this.project.clips.findIndex(c => c.id === id);
    if (i < 0) return;
    this.edit(name, coalesce, p => f(p.clips[i]));
  }
  /** Change the look at the playhead. With keyframes on, the change lands on a keyframe here. */
  updateLook(name, f) {
    const i = this.targetIndex;
    if (i == null) { this.flash('Add a video first'); return; }
    const lt = this.localTime(i), tol = this.frameDur * 0.6;
    this.edit(name, true, p => {
      const c = p.clips[i];
      if (!c.keys.length) f(c.look);
      else {
        const k = c.keys.find(k => Math.abs(k.t - lt) < tol);
        if (k) f(k.look);
        else {
          const l = clone(lookAt(c, lt));
          f(l);
          c.keys.push({ id: uid(), t: lt, look: l });
          c.keys.sort((a, b) => a.t - b.t);
        }
      }
    });
  }
  applyPreset(pr, amount, toAll = false) {
    const style = pr ? lerpLook(newLook(), pr.look, amount) : newLook();
    const ap = c => {
      c.look = withStyle(c.look, style);
      c.keys.forEach(k => { k.look = withStyle(k.look, style); });
      c.preset = pr ? pr.name : null;
      c.presetAmount = amount;
    };
    if (toAll) {
      this.edit('Look on all', p => p.clips.forEach(ap));
      this.flash(`“${pr ? pr.name : 'Original'}” on every clip`);
    } else {
      const i = this.targetIndex;
      if (i == null) { this.flash('Add a video first'); return; }
      this.edit('Look', true, p => ap(p.clips[i]));
    }
  }
  copyLook() { this.lookClipboard = clone(this.currentLook); this.flash('Look copied'); }
  pasteLook(toAll = false) {
    const l = this.lookClipboard;
    if (!l) { this.flash('Copy a look first'); return; }
    const ap = c => { c.look = withStyle(c.look, l); c.keys.forEach(k => { k.look = withStyle(k.look, l); }); };
    if (toAll) this.edit('Paste look on all', p => p.clips.forEach(ap));
    else this.modifyClip('Paste look', false, ap);
    this.flash('Look pasted');
  }
  resetLook(colorOnly) {
    this.modifyClip('Reset', false, c => {
      const r = l => { if (colorOnly) { for (const k of COLOR_KEYS) l[k] = NEUTRAL[k]; } else Object.assign(l, withStyle(l, NEUTRAL)); };
      r(c.look);
      c.keys.forEach(k => r(k.look));
      if (!colorOnly) c.preset = null;
    });
  }

  // MARK: frames

  freezeFrame(hold) {
    const p0 = this.project;
    const i0 = clipIndex(p0, this.time);
    if (i0 == null) return;
    const t = this.time;
    const src = p0.clips[i0];
    const local = t - starts(p0)[i0];
    const f = clone(src);
    f.id = uid();
    f.freeze = hold;
    f.sourceIn = sourceTime(src, local);
    f.sourceOut = f.sourceIn + 0.04;
    f.look = clone(lookAt(src, local));
    f.keys = [];
    f.transition = { kind: 'cut', duration: 0.6 };
    f.preset = src.preset;
    f.name = 'Freeze · ' + src.name;
    this.edit('Freeze frame', p => {
      const r = splitProject(p, t, this.frameDur);
      if (r != null) p.clips.splice(r, 0, f); else p.clips.push(f);
    });
    this.select({ kind: 'clip', id: f.id });
    this.flash(`Froze this frame for ${fmtNum(hold)} s`);
  }
  removeFrame() {
    if (clipIndex(this.project, this.time) == null) return;
    const fd = this.frameDur;
    const t = Math.floor(this.time * this.fps + 1e-6) / this.fps;
    this.edit('Remove frame', p => {
      const r = splitProject(p, t, fd * 0.5);
      if (r == null) return;
      if (clipLength(p.clips[r]) <= fd * 1.5) { p.clips.splice(r, 1); return; }
      const t2 = starts(p)[r] + fd;
      const r2 = splitProject(p, t2, fd * 0.5);
      if (r2 != null && r2 > r) p.clips.splice(r2 - 1, 1);
    });
    this.flash('Removed 1 frame');
  }
  addKeyframe() {
    const i = this.targetIndex;
    if (i == null) return;
    const lt = this.localTime(i), fd = this.frameDur;
    this.edit('Add keyframe', p => {
      const c = p.clips[i];
      const l = clone(lookAt(c, lt));
      if (!c.keys.length) c.keys = [{ id: uid(), t: lt, look: l }];
      else if (!c.keys.some(k => Math.abs(k.t - lt) < fd * 0.6)) c.keys.push({ id: uid(), t: lt, look: l });
      c.keys.sort((a, b) => a.t - b.t);
    });
    this.flash('Keyframe set — changes now animate');
  }
  deleteKeyframeHere() {
    const i = this.targetIndex;
    if (i == null) return;
    const lt = this.localTime(i), fd = this.frameDur;
    this.modifyClip('Delete keyframe', false, c => {
      const k = c.keys.findIndex(k => Math.abs(k.t - lt) < fd * 0.6);
      if (k >= 0) {
        const l = c.keys[k].look;
        c.keys.splice(k, 1);
        if (!c.keys.length) c.look = l;
      }
    });
  }
  clearKeyframes() {
    const l = clone(this.currentLook);
    this.modifyClip('Clear keyframes', false, c => { c.keys = []; c.look = l; });
  }
  get keyframeHere() {
    const i = this.targetIndex;
    if (i == null) return false;
    const lt = this.localTime(i);
    return this.project.clips[i].keys.some(k => Math.abs(k.t - lt) < this.frameDur * 0.6);
  }
  kenBurns() {
    if (this.targetIndex == null) return;
    this.modifyClip('Ken Burns', false, c => {
      const a = clone(lookAt(c, 0)), b = clone(lookAt(c, clipLength(c)));
      a.zoom = 1.0; a.panX = -0.3; a.panY = 0;
      b.zoom = 1.25; b.panX = 0.3; b.panY = 0.15;
      c.keys = [{ id: uid(), t: 0, look: a }, { id: uid(), t: clipLength(c), look: b }];
    });
    this.flash('Slow push-in added (2 keyframes)');
  }

  // MARK: moments + titles

  addMoment(kind) {
    if (this.duration <= 0) { this.flash('Add a video first'); return; }
    const m = { id: uid(), kind, start: this.time, duration: Math.min(MOM[kind].def, Math.max(0.1, this.duration - this.time)), strength: 0.8 };
    this.edit('Add moment', p => p.moments.push(m));
    this.select({ kind: 'moment', id: m.id });
  }
  modifyMoment(id, name, f) {
    const i = this.project.moments.findIndex(m => m.id === id);
    if (i < 0) return;
    this.edit(name, true, p => f(p.moments[i]));
  }
  addTitle(style) {
    if (this.duration <= 0) { this.flash('Add a video first'); return; }
    const ti = clone(style);
    ti.id = uid();
    ti.start = Math.min(this.time, Math.max(0, this.duration - 0.5));
    ti.duration = Math.min(3, Math.max(0.5, this.duration - ti.start));
    this.edit('Add text', p => p.titles.push(ti));
    this.select({ kind: 'title', id: ti.id });
  }
  modifyTitle(id, name, f) {
    const i = this.project.titles.findIndex(t => t.id === id);
    if (i < 0) return;
    this.edit(name, true, p => f(p.titles[i]));
  }

  // MARK: music

  addMusic(path, name, mediaDuration, replacing = null) {
    const p0 = this.project;
    if (replacing) {
      const i = p0.music.findIndex(m => m.id === replacing);
      if (i >= 0) {
        const dur = this.duration;
        this.edit('Change music', p => {
          const m = p.music[i];
          m.path = path; m.name = name; m.mediaDuration = mediaDuration; m.offset = 0;
          if (!m.loop) m.duration = Math.min(m.duration, mediaDuration);
          if (m.duration < 1) m.duration = Math.min(mediaDuration, Math.max(1, dur));
        });
        this.flash(`Music changed to “${name}”`);
        return;
      }
    }
    const dur = this.duration;
    const start = p0.music.length ? Math.min(this.time, Math.max(0, dur - 1)) : 0;
    const len = dur > 0 ? Math.min(mediaDuration, dur - start) : mediaDuration;
    const m = newMusic({ path, name, start, duration: Math.max(1, len), mediaDuration });
    this.edit('Add music', p => p.music.push(m));
    this.select({ kind: 'music', id: m.id });
    this.flash(`Music added — “${name}”`);
  }
  useLibrary(t, replacing) {
    this.preparingTrack = t.id; this.emit();
    media.ensureLibrary(t.id).then(e => {
      this.preparingTrack = null;
      if (!e) { this.flash("Couldn't make that track"); return; }
      this.addMusic('lib:' + t.id, t.name, e.duration, replacing);
    });
  }
  previewLibrary(t) {
    const ctx = media.unlockAudio();
    if (this.previewingTrack === t.id) { this.stopPreview(); return; }
    this.preparingTrack = t.id; this.emit();
    media.ensureLibrary(t.id).then(() => {
      this.preparingTrack = null;
      this.stopPreview();
      const buf = media.audioBuffer('lib:' + t.id);
      if (!buf || !ctx) { this.emit(); return; }
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf; g.gain.value = 0.8;
      src.connect(g).connect(media.audio.master);
      src.onended = () => { if (this.previewNode === src) { this.previewNode = null; this.previewingTrack = null; this.emit(); } };
      src.start();
      this.previewNode = src;
      this.previewingTrack = t.id;
      this.emit();
    });
  }
  stopPreview() {
    if (this.previewNode) { try { this.previewNode.stop(); } catch (e) {} this.previewNode = null; }
    this.previewingTrack = null;
    this.emit();
  }
  changeMusicPanel(replacing) {
    this.ui?.pickSong(async files => {
      const f = files[0];
      if (!f) return;
      const r = await media.importFile(f);
      if (!r) { this.flash('That file has no sound'); return; }
      if (!r.isAudio) { this.flash('That file has no sound'); return; }
      this.addMusic(r.path, r.name, r.duration, replacing);
    });
  }
  modifyMusic(id, name, f) {
    const i = this.project.music.findIndex(m => m.id === id);
    if (i < 0) return;
    this.edit(name, true, p => f(p.music[i]));
  }
  fitMusic(id) {
    const dur = this.duration;
    this.modifyMusic(id, 'Fit music', m => { m.start = 0; m.duration = dur; m.loop = m.mediaDuration - m.offset < dur; });
    this.flash('Music now runs the whole video');
  }

  // MARK: look previews + frame strip

  scheduleLookThumbs() {
    if (this.tab !== 'looks') return;
    clearTimeout(this.thumbsT);
    this.thumbsT = setTimeout(() => this.makeLookThumbs(), 250);
  }
  makeLookThumbs() {
    if (this.playing || !this.player) return;
    const i = this.targetIndex;
    if (i == null) return;
    const c = this.project.clips[i];
    const local = this.localTime(i);
    const base = lookAt(c, local);
    const src = sourceTime(c, local);
    const key = `${c.path}|${Math.round(src * 10)}|${c.fit}|${base.zoom}${base.panX}${base.panY}${base.rotate}${base.flipH}${base.flipV}|${this.project.aspect}`;
    if (key === this.thumbsKey) return;
    let s;
    if (media.isDemo(c.path)) s = media.demoSource(c.path, src, 'thumb');
    else {
      const e = media.videoEl(c.path, i % 2);
      if (!e || e.v.readyState < 2 || Math.abs(e.v.currentTime - src) > 0.1) { this.thumbsT = setTimeout(() => this.makeLookThumbs(), 400); return; }
      s = { img: e.v, w: e.v.videoWidth, h: e.v.videoHeight, key: null };
    }
    this.thumbsKey = key;
    const { w, h } = aspectSize(this.project.aspect, 120);
    const styles = PRESETS.map(p => [p.name, withStyle(NEUTRAL, p.look)]);
    try {
      const cvs = this.player.r.lookThumbs(s, c.fit, base, styles, w, h, this.time);
      const out = {};
      for (const [k, cv] of Object.entries(cvs)) out[k] = cv.toDataURL('image/jpeg', 0.82);
      this.presetThumbs = out;
    } catch (e) { console.error(e); }
    this.player.dirty = true;
    this.emit('thumbs');
  }

  scheduleFrameStrip() {
    if (this.tab !== 'frames') return;
    clearTimeout(this.stripT);
    this.stripT = setTimeout(() => this.makeFrameStrip(), 300);
  }
  async makeFrameStrip() {
    if (this.playing || !this.player || !this.project.clips.length) return;
    const center = Math.floor(this.time * this.fps + 1e-6);
    const times = [];
    for (let k = -3; k <= 3; k++) { const t = (center + k) / this.fps + 0.0001; if (t >= 0 && t < this.duration) times.push(t); }
    const p = this.project;
    const st = starts(p);
    // exact source frames for imported videos (async seeks), demo frames are drawn directly
    const frames = new Map();
    for (const t of times) {
      for (let idx = 0; idx < p.clips.length; idx++) {
        const c = p.clips[idx];
        const local = t - st[idx];
        if (local < -0.001 || local > clipLength(c) + 0.001 || media.isDemo(c.path)) continue;
        const k = c.path + '@' + sourceTime(c, local).toFixed(3);
        if (!frames.has(k)) frames.set(k, await media.grab(c.path, sourceTime(c, local), 320));
      }
    }
    if (this.playing || center !== Math.floor(this.time * this.fps + 1e-6)) return;
    const { w, h } = aspectSize(p.aspect, 160);
    const get = (clip, srcT, idx) => {
      if (media.isDemo(clip.path)) return media.demoSource(clip.path, srcT, 's' + (idx % 2));
      const cv = frames.get(clip.path + '@' + srcT.toFixed(3));
      return cv ? { img: cv, w: cv.width, h: cv.height, key: null } : null;
    };
    const out = [];
    for (const t of times) {
      try {
        const img = this.player.r.frame(p, t, w, h, get, { slotPrefix: 's' });
        out.push({ t, img: this.player.r.readCanvas(img).toDataURL('image/jpeg', 0.8) });
      } catch (e) { console.error(e); }
    }
    this.player.dirty = true;
    this.frameStrip = out;
    this.emit('thumbs');
  }

  // MARK: stills + export

  exportFrame() {
    if (!this.player || !this.project.clips.length) return;
    const cv = this.player.still(1080);
    cv.toBlob(b => { if (b) this.ui?.download(b, `Decor frame ${this.frameNumber}.png`); else this.flash("Couldn't save the frame"); }, 'image/png');
  }

  // MARK: saving

  autosave(force = false) {
    if (!this.persist || !(this.dirty || force) || this.exportJob) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.project));
      this.dirty = false;
      this.savedAt = Date.now();
      this.emit('saved');
    } catch (e) {}
  }
  async restore() {
    if (!this.persist) return false;
    let p = null;
    try { p = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) {}
    if (!p) return false;
    const q = fixProject(p);
    const paths = [...q.clips.map(c => c.path), ...q.music.map(m => m.path), ...q.media.map(m => m.path)];
    await media.restoreFiles(paths);
    for (const m of q.music) if (media.isLib(m.path)) await media.ensureLibrary(m.path.slice(4));
    this.load(q);
    return true;
  }
  load(p) {
    const q = clone(p);
    const n0 = q.clips.length;
    q.clips = q.clips.filter(c => media.available(c.path));
    q.music = q.music.filter(m => media.available(m.path));
    q.media = q.media.filter(m => media.available(m.path));
    this.undoStack = []; this.redoStack = [];
    this.time = 0;
    this.setProject(q);
    if (q.clips.length < n0) this.flash('Some videos were moved or deleted');
  }
  async newProject() {
    if (!(await this.ui.confirm('Start a new project?', 'This clears the timeline. You can still Undo.', 'New Project'))) return;
    this.pause();
    this.edit('New project', p => { const a = p.aspect, f = p.fps; Object.assign(p, newProject({ aspect: a, fps: f })); });
    this.select(null);
    this.seek(0);
  }
  /** Wipes the whole project: clips, text, moments, music and the media list. One Undo brings it all back. */
  async deleteEverything() {
    const p0 = this.project;
    if (!p0.clips.length && !p0.titles.length && !p0.moments.length && !p0.music.length && !p0.media.length) { this.flash('Already empty'); return; }
    const ok = await this.ui.confirm('Delete everything?',
      'This removes every clip, text, moment, song and imported file from Decor. Your original video files are NOT touched.\n\nYou can bring it all back with Undo.',
      'Delete Everything', true);
    if (!ok) return;
    this.pause();
    this.stopPreview();
    this.compareOn = false;
    this.ui.closeFullScreen?.();
    this.edit('Delete everything', p => { const a = p.aspect, f = p.fps; Object.assign(p, newProject({ aspect: a, fps: f })); });
    this.select(null);
    this.time = 0;
    this.presetThumbs = {}; this.thumbsKey = '';
    this.frameStrip = [];
    this.autosave(true);
    this.flash('Everything deleted — Undo to bring it back');
  }

  async openDemo() {
    this.flash('Making demo clips…');
    const e = await media.ensureLibrary('drive');
    const p = newProject();
    const looks = ['Golden Film', 'Teal & Orange', 'Vivid'];
    media.SCENES.forEach((name, k) => {
      const path = 'demo:' + k;
      p.media.push({ id: uid(), path, name, duration: 6, isAudio: false });
      p.clips.push(newClip({ path, name, mediaDuration: 6, sourceOut: 6 }));
    });
    p.clips.forEach((c, k) => {
      if (k < looks.length) { c.look = withStyle(c.look, presetNamed(looks[k]).look); c.preset = looks[k]; }
    });
    if (p.clips.length >= 3) {
      p.clips[0].transition = { kind: 'crossfade', duration: 0.6 };
      p.clips[1].transition = { kind: 'flash', duration: 0.4 };
    }
    const ti = clone(TITLE_STYLES[1].style);
    ti.id = uid(); ti.text = 'Summer Days'; ti.start = 0.4; ti.duration = 2.8;
    p.titles.push(ti);
    const s1 = p.clips.length > 1 ? starts(p)[1] : 1;
    p.moments.push({ id: uid(), kind: 'zoomPunch', start: s1 + 0.8, duration: 0.5, strength: 0.8 });
    if (e) p.music.push(newMusic({ path: 'lib:drive', name: 'Golden Drive', duration: videoDuration(p), mediaDuration: e.duration }));
    this.pause();
    this.load(p);
    this.select(null);
    this.dirty = true;
    this.toast = null;
    this.emit('toast');
    this.emit();
  }

  // MARK: selection (Selection.swift)

  get selectedIDs() {
    const s = new Set(this.multi);
    if (this.selection) s.add(this.selection.id);
    return s;
  }
  isSelected(id) { return this.selection?.id === id || this.multi.has(id); }
  selFor(id) {
    const p = this.project;
    if (p.clips.some(c => c.id === id)) return { kind: 'clip', id };
    if (p.moments.some(m => m.id === id)) return { kind: 'moment', id };
    if (p.titles.some(t => t.id === id)) return { kind: 'title', id };
    if (p.music.some(m => m.id === id)) return { kind: 'music', id };
    return null;
  }
  select(s) {
    const changed = (s?.id ?? null) !== (this.selection?.id ?? null);
    this.multi = new Set();
    this.selection = s;
    if (changed) this.scheduleLookThumbs();
    this.emit();
  }
  /** Plain click picks just this one; additive click adds / removes it. */
  click(s, additive) {
    if (!additive) { this.select(s); return; }
    if (this.isSelected(s.id)) {
      if (this.selection?.id === s.id) {
        const next = [...this.multi][0];
        this.multi.delete(next ?? s.id);
        this.selection = next ? this.selFor(next) : null;
      } else this.multi.delete(s.id);
    } else if (!this.selection) this.selection = s;
    else this.multi.add(s.id);
    this.emit();
  }
  selectAll() {
    const p = this.project;
    const all = [...p.clips.map(c => ({ kind: 'clip', id: c.id })), ...p.moments.map(m => ({ kind: 'moment', id: m.id })),
      ...p.titles.map(t => ({ kind: 'title', id: t.id })), ...p.music.map(m => ({ kind: 'music', id: m.id }))];
    if (!all.length) return;
    this.selection = all[0];
    this.multi = new Set(all.slice(1).map(s => s.id));
    this.flash(`Selected ${all.length} item${all.length === 1 ? '' : 's'}`);
    this.emit();
  }
  deselectAll() { this.select(null); }
  /** Select everything a box touches (geometry from the timeline). `hits` = ordered list of Sel. */
  boxSelect(hits, base) {
    const ids = new Set(base);
    for (const h of hits) ids.add(h.id);
    const primary = hits[0] || ([...base][0] ? this.selFor([...base][0]) : null);
    if (!primary) { if (this.selection || this.multi.size) this.select(null); return; }
    ids.delete(primary.id);
    this.selection = primary;
    this.multi = ids;
    this.emit();
  }

  gather(ids) {
    const p = this.project;
    const cb = {
      clips: clone(p.clips.filter(c => ids.has(c.id))), moments: clone(p.moments.filter(m => ids.has(m.id))),
      titles: clone(p.titles.filter(t => ids.has(t.id))), music: clone(p.music.filter(m => ids.has(m.id))), anchor: 0,
    };
    const ss = [...cb.moments, ...cb.titles, ...cb.music].map(x => x.start);
    cb.anchor = ss.length ? Math.min(...ss) : 0;
    return cb;
  }
  cbCount(cb) { return cb.clips.length + cb.moments.length + cb.titles.length + cb.music.length; }
  cbLabel(cb) {
    if (this.cbCount(cb) === 1) return cb.clips.length ? 'Clip' : cb.moments.length ? 'Moment' : cb.titles.length ? 'Text' : 'Music';
    return `${this.cbCount(cb)} Items`;
  }
  copySelection() {
    const cb = this.gather(this.selectedIDs);
    if (!this.cbCount(cb)) { this.flash('Select something first'); return; }
    this.clipboard = cb;
    this.flash(`Copied ${this.cbLabel(cb).toLowerCase()}`);
  }
  cutSelection() {
    const cb = this.gather(this.selectedIDs);
    if (!this.cbCount(cb)) { this.flash('Select something first'); return; }
    this.clipboard = cb;
    this.deleteSelection(true);
    this.flash(`Cut ${this.cbLabel(cb).toLowerCase()} — paste it anywhere`);
  }
  deleteSelection(quiet = false) {
    const ids = this.selectedIDs;
    if (!ids.size) return;
    this.edit('Delete', p => {
      p.clips = p.clips.filter(c => !ids.has(c.id));
      p.moments = p.moments.filter(m => !ids.has(m.id));
      p.titles = p.titles.filter(t => !ids.has(t.id));
      p.music = p.music.filter(m => !ids.has(m.id));
    });
    this.select(null);
    if (this.time > this.duration) this.seek(Math.max(0, this.duration - this.frameDur));
    if (!quiet && ids.size > 1) this.flash(`Deleted ${ids.size} items`);
  }
  paste(t = this.time, cb = this.clipboard) {
    if (!this.cbCount(cb)) { this.flash('Nothing copied yet'); return; }
    const fresh = [];
    const fd = this.frameDur;
    this.edit('Paste', p => {
      if (cb.clips.length) {
        let at = p.clips.length;
        if (p.clips.length && t < videoDuration(p) - fd) { const r = splitProject(p, t, fd); if (r != null) at = r; }
        cb.clips.forEach((c0, k) => {
          const c = clone(c0); c.id = uid(); c.keys.forEach(x => { x.id = uid(); });
          p.clips.splice(at + k, 0, c);
          fresh.push({ kind: 'clip', id: c.id });
        });
      }
      const off = t - cb.anchor;
      for (const m0 of cb.moments) { const m = clone(m0); m.id = uid(); m.start = Math.max(0, m.start + off); p.moments.push(m); fresh.push({ kind: 'moment', id: m.id }); }
      for (const t0 of cb.titles) { const x = clone(t0); x.id = uid(); x.start = Math.max(0, x.start + off); p.titles.push(x); fresh.push({ kind: 'title', id: x.id }); }
      for (const m0 of cb.music) { const m = clone(m0); m.id = uid(); m.start = Math.max(0, m.start + off); p.music.push(m); fresh.push({ kind: 'music', id: m.id }); }
    });
    this.selection = fresh[0] || null;
    this.multi = new Set(fresh.slice(1).map(s => s.id));
    this.flash(`Pasted ${this.cbLabel(cb).toLowerCase()}`);
  }
  duplicateSelection() {
    const cb = this.gather(this.selectedIDs);
    if (!this.cbCount(cb)) { this.duplicateClip(); return; }
    const p = this.project;
    let t;
    const ids = cb.clips.map(c => c.id);
    let last = -1;
    p.clips.forEach((c, i) => { if (ids.includes(c.id)) last = i; });
    if (last >= 0) t = last + 1 < p.clips.length ? this.starts[last + 1] : this.duration;
    else {
      const ends = [...cb.moments, ...cb.titles, ...cb.music].map(x => x.start + x.duration);
      t = ends.length ? Math.max(...ends) : this.time;
    }
    if (!cb.clips.length) t = Math.min(t, Math.max(0, this.duration - 0.1));
    this.paste(t, cb);
  }
  get selectedClipIndices() { return this.project.clips.map((c, i) => this.isSelected(c.id) ? i : -1).filter(i => i >= 0); }
  forSelectedClips(name, f) {
    const idx = this.selectedClipIndices;
    if (!idx.length) { this.modifyClip(name, false, f); return; }
    this.edit(name, p => idx.forEach(i => f(p.clips[i])));
  }
  presetOnSelected(pr) {
    const style = pr ? withStyle(newLook(), pr.look) : newLook();
    this.forSelectedClips('Look', c => {
      c.look = withStyle(c.look, style);
      c.keys.forEach(k => { k.look = withStyle(k.look, style); });
      c.preset = pr ? pr.name : null;
      c.presetAmount = 1;
    });
    const n = Math.max(1, this.selectedClipIndices.length);
    this.flash(`“${pr ? pr.name : 'Original'}” on ${n} clip${n === 1 ? '' : 's'}`);
  }
  pasteLookOnSelected() {
    const l = this.lookClipboard;
    if (!l) return;
    this.forSelectedClips('Paste look', c => { c.look = withStyle(c.look, l); c.keys.forEach(k => { k.look = withStyle(k.look, l); }); });
    this.flash('Look pasted');
  }
}

export { transitionLength };
