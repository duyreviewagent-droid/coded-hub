// Song data, demo song, storage and the app model (port of Model.swift / Demo.swift / AppModel.swift).
import { AudioEngine, DSP, encodeWAV } from './audio.js';

export const KINDS = ['kick', 'snare', 'clap', 'hatClosed', 'hatOpen', 'tom', 'rim', 'cymbal', 'bass', 'sub', 'lead', 'pluck', 'pad', 'keys', 'bell', 'sampler'];
export const KIND_TITLE = { kick: 'Kick', snare: 'Snare', clap: 'Clap', hatClosed: 'Hi-Hat', hatOpen: 'Open Hat', tom: 'Tom', rim: 'Rim', cymbal: 'Crash',
  bass: 'Saw Bass', sub: '808 Sub', lead: 'Lead', pluck: 'Pluck', pad: 'Pad', keys: 'E-Keys', bell: 'Bell', sampler: 'Sampler' };
export const KIND_HUE = { kick: 0.0, snare: 0.07, clap: 0.12, hatClosed: 0.16, hatOpen: 0.16, tom: 0.04, rim: 0.1, cymbal: 0.18,
  bass: 0.75, sub: 0.75, lead: 0.55, pluck: 0.47, pad: 0.62, keys: 0.36, bell: 0.85, sampler: 0.3 };
export const isDrum = k => !!DSP.DRUMS[k];

export function uuid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID().toUpperCase();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }).toUpperCase();
}
export function noteName(n) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return names[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
}
export const clone = o => JSON.parse(JSON.stringify(o));

export function mkChannel(name, kind, hue) {
  return { id: uuid(), name, kind, hue, volume: 0.8, pan: 0, pitch: 0, mute: false, solo: false, attack: 0.005, release: 0.15,
    cutoff: 1.0, reverb: 0.0, delay: 0.0, samplePath: null, rootNote: 60 };
}
export function mkPattern(name, hue, bars = 1) { return { id: uuid(), name, hue, bars, steps: {}, notes: {} }; }
export function mkNote(start, length, pitch, velocity = 0.8) { return { id: uuid(), start, length, pitch, velocity }; }
export function mkClip(pattern, track, start, length) { return { id: uuid(), pattern, track, start, length }; }
export function mkProject() {
  return { name: 'Untitled', bpm: 128, swing: 0, masterVolume: 1.0, reverbSize: 0.5, delayTime: 3, delayFeedback: 0.4,
    channels: [], patterns: [], clips: [], trackCount: 12 };
}
export const lengthSteps = p => p.bars * 16;
export function stepRow(p, ch) {
  const r = (p.steps[ch] || []).slice(0, lengthSteps(p));
  while (r.length < lengthSteps(p)) r.push(0);
  return r;
}
export const songLengthSteps = p => DSP.songLengthSteps(p);

// MARK: demo

export function demoProject() {
  const p = mkProject();
  p.name = 'First Beat'; p.bpm = 124; p.swing = 0.12; p.masterVolume = 1.0;
  const ch = (k, f) => { const c = mkChannel(KIND_TITLE[k], k, KIND_HUE[k]); if (f) f(c); return c; };
  const kick = ch('kick', c => { c.volume = 0.9; });
  const clap = ch('clap', c => { c.reverb = 0.25; c.volume = 0.7; });
  const hat = ch('hatClosed', c => { c.volume = 0.55; c.pan = 0.2; });
  const ohat = ch('hatOpen', c => { c.volume = 0.45; c.pan = -0.2; });
  const sub = ch('sub', c => { c.rootNote = 36; c.volume = 0.75; c.release = 0.1; });
  const pad = ch('pad', c => { c.attack = 0.4; c.release = 1.0; c.reverb = 0.5; c.volume = 0.5; c.cutoff = 0.55; });
  const pluck = ch('pluck', c => { c.delay = 0.35; c.reverb = 0.25; c.volume = 0.6; c.cutoff = 0.7; });
  const lead = ch('lead', c => { c.delay = 0.25; c.reverb = 0.3; c.volume = 0.5; c.cutoff = 0.6; });
  p.channels = [kick, clap, hat, ohat, sub, pad, pluck, lead];
  const row = (on, n = 16, vel = 0.8) => Array.from({ length: n }, (_, i) => on.includes(i) ? vel : 0);

  const drums = mkPattern('Drums', 0.02);
  drums.steps[kick.id] = row([0, 4, 8, 12], 16, 0.9);
  drums.steps[clap.id] = row([4, 12]);
  const h = row([0, 2, 4, 6, 8, 10, 12, 14], 16, 0.45);
  for (const i of [3, 11]) h[i] = 0.3;
  drums.steps[hat.id] = h;
  drums.steps[ohat.id] = row([2, 6, 10, 14], 16, 0.5);

  const roots = [45, 41, 48, 43];
  const chords = [[57, 60, 64], [57, 60, 65], [55, 60, 64], [55, 59, 62]];
  const bass = mkPattern('Bassline', 0.75, 4);
  const bn = [];
  roots.forEach((r, b) => {
    const s = b * 16;
    bn.push(mkNote(s, 3, r - 12, 0.9), mkNote(s + 6, 2, r - 12, 0.7), mkNote(s + 10, 3, r - 12, 0.8), mkNote(s + 14, 2, r, 0.6));
  });
  bass.notes[sub.id] = bn;
  const chordsP = mkPattern('Chords', 0.62, 4);
  chordsP.notes[pad.id] = chords.flatMap((c, b) => c.map(n => mkNote(b * 16, 15.5, n, 0.6)));
  const arp = mkPattern('Arp', 0.47, 4);
  const order = [0, 1, 2, 3, 2, 1, 2, 3];
  arp.notes[pluck.id] = chords.flatMap((c, b) => {
    const tones = [...c, c[0] + 12];
    return order.map((k, i) => mkNote(b * 16 + i * 2, 2, tones[k] + 12, i % 2 === 0 ? 0.8 : 0.6));
  });
  const melody = mkPattern('Melody', 0.55, 4);
  const mel = [[0, 3, 76], [3, 3, 74], [6, 2, 72], [8, 6, 72], [14, 2, 71], [16, 3, 72], [19, 3, 74], [22, 2, 76], [24, 8, 77],
    [32, 3, 79], [35, 3, 76], [38, 2, 72], [40, 6, 76], [46, 2, 74], [48, 4, 74], [52, 4, 71], [56, 8, 67]];
  melody.notes[lead.id] = mel.map(m => mkNote(m[0], m[1], m[2], 0.75));
  p.patterns = [drums, bass, chordsP, arp, melody];
  const bar = 16;
  p.clips = [
    mkClip(chordsP.id, 0, 0, 16 * bar), mkClip(arp.id, 1, 0, 16 * bar), mkClip(drums.id, 2, 4 * bar, 12 * bar),
    mkClip(bass.id, 3, 4 * bar, 12 * bar), mkClip(melody.id, 4, 8 * bar, 8 * bar),
  ];
  return p;
}

// MARK: file format — the desktop app's .beatforge JSON (dictionaries keyed by UUID are [key, value, ...] arrays)

const dictToObj = d => {
  if (!d) return {};
  if (Array.isArray(d)) { const o = {}; for (let i = 0; i + 1 < d.length; i += 2) o[d[i]] = d[i + 1]; return o; }
  return d;
};
const objToDict = o => { const a = []; for (const k of Object.keys(o)) { a.push(k, o[k]); } return a; };

export function normalizeProject(raw) {
  const d = mkProject();
  const p = Object.assign(d, raw || {});
  p.channels = (p.channels || []).map(c => Object.assign(mkChannel(c.name || 'Channel', KINDS.includes(c.kind) ? c.kind : 'kick', 0), c));
  p.patterns = (p.patterns || []).map(pt => {
    const q = Object.assign(mkPattern(pt.name || 'Pattern', pt.hue || 0), pt);
    q.steps = dictToObj(pt.steps); q.notes = dictToObj(pt.notes);
    for (const k in q.notes) q.notes[k] = (q.notes[k] || []).map(n => (n.id && n.velocity != null) ? n : { ...n, id: n.id || uuid(), velocity: n.velocity == null ? 0.8 : n.velocity });
    q.bars = Math.max(1, Math.min(16, q.bars | 0 || 1));
    return q;
  });
  p.clips = (p.clips || []).map(c => Object.assign({ id: uuid() }, c));
  for (const k of ['bpm', 'swing', 'masterVolume', 'reverbSize', 'delayTime', 'delayFeedback']) if (typeof p[k] !== 'number' || !isFinite(p[k])) p[k] = d[k];
  return p;
}
export function toFile(project) {
  const p = clone(project);
  for (const c of p.channels) { if (c.samplePath == null) delete c.samplePath; }
  p.patterns = p.patterns.map(pt => ({ ...pt, steps: objToDict(pt.steps), notes: objToDict(pt.notes) }));
  return JSON.stringify(p, null, 2);
}

// MARK: storage (localStorage for songs & settings, IndexedDB for sample audio)

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
};
export const KEY_AUTOSAVE = 'beatforge.autosave', KEY_SONGS = 'beatforge.songs', KEY_UI = 'beatforge.ui';

const IDB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('no indexedDB'));
      const r = indexedDB.open('beatforge', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('samples');
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async put(key, val) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('samples', 'readwrite'); t.objectStore('samples').put(val, key); t.oncomplete = res; t.onerror = () => rej(t.error); }); },
  async get(key) { const db = await this.open(); return new Promise((res, rej) => { const r = db.transaction('samples').objectStore('samples').get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
};

// MARK: panels

export const PANELS = ['rack', 'piano', 'mixer', 'settings'];
export const PANEL_TITLE = { rack: 'Channel rack', piano: 'Piano roll', mixer: 'Mixer', settings: 'Channel settings' };
export const PANEL_DEFAULT = {
  rack: { x: 30, y: 40, w: 820, h: 390 }, piano: { x: 70, y: 90, w: 980, h: 470 },
  mixer: { x: 50, y: 250, w: 900, h: 420 }, settings: { x: 870, y: 40, w: 270, h: 380 },
};

// MARK: app model

export class AppModel {
  constructor({ persist = true } = {}) {
    this.persist = persist;
    this.listeners = [];
    this.engine = new AudioEngine();
    this.samples = {};          // channel id -> decoded {left,right,rate}
    this.undoStack = []; this.redoStack = [];
    const ui = persist ? LS.get(KEY_UI, {}) : {};
    let proj = null;
    if (persist) { const s = LS.get(KEY_AUTOSAVE, null); if (s) { try { proj = normalizeProject(s); } catch (e) { proj = null; } } }
    if (!proj) proj = demoProject();
    if (!proj.patterns.length) proj.patterns = [mkPattern('Pattern 1', 0.55)];
    this.project = proj;
    this.currentPattern = proj.patterns[0].id;
    this.selectedChannel = proj.channels[0] ? proj.channels[0].id : null;
    this.songMode = proj.clips.length > 0;
    this.playing = false;
    this.openPanels = new Set(ui.openPanels || ['rack']);
    this.panelOrder = ui.panelOrder && ui.panelOrder.length === 4 ? ui.panelOrder : ['mixer', 'piano', 'settings', 'rack'];
    this.panelFrames = Object.assign(clone(PANEL_DEFAULT), ui.panelFrames || {});
    this.showBrowser = ui.showBrowser != null ? ui.showBrowser : window.innerWidth >= 1000;
    this.fileName = ui.fileName || null;
    this.dirty = false;
    this.noteLength = 2; this.snap = ui.snap || 1;
    this.toast = null; this.hint = 'Welcome — tap Play (or press Space) to play';
    this.selectedClips = new Set();
    this.focus = 'playlist';
    this.pianoSel = new Set();
    this.saveTimer = null;
    this.pushState();
    this.reloadSamples();
  }

  on(f) { this.listeners.push(f); }
  changed(what = 'all') { for (const f of this.listeners) f(what); }

  // panels
  show(p) { this.openPanels.add(p); this.front(p); this.saveUI(); this.changed('panels'); }
  close(p) { this.openPanels.delete(p); this.saveUI(); this.changed('panels'); }
  toggle(p) { if (this.openPanels.has(p) && this.panelOrder[this.panelOrder.length - 1] === p) this.close(p); else this.show(p); }
  front(p) { if (this.panelOrder[this.panelOrder.length - 1] !== p) { this.panelOrder = this.panelOrder.filter(x => x !== p).concat([p]); this.changed('panels'); } }
  get pianoActive() { return this.openPanels.has('piano'); }
  saveUI() {
    if (!this.persist) return;
    LS.set(KEY_UI, { openPanels: [...this.openPanels], panelOrder: this.panelOrder, panelFrames: this.panelFrames, showBrowser: this.showBrowser, snap: this.snap, fileName: this.fileName });
  }

  // state plumbing — call after every edit of this.project
  projectChanged() {
    if (!this.project.patterns.some(p => p.id === this.currentPattern) && this.project.patterns[0]) this.currentPattern = this.project.patterns[0].id;
    if (this.selectedChannel && !this.chan(this.selectedChannel)) this.selectedChannel = this.project.channels[0] ? this.project.channels[0].id : null;
    this.dirty = true;
    this.pushState();
    this.scheduleAutosave();
    this.changed('project');
  }
  pushState() { this.engine.setState(this.project, this.songMode, this.currentPattern); }
  setCurrentPattern(id) { this.currentPattern = id; this.pushState(); this.changed('pattern'); }
  setSongMode(v) {
    if (this.songMode === v) return;
    this.songMode = v; this.pushState();
    if (this.playing) this.engine.send('seek', { pos: 0 });
    this.changed('mode');
  }
  selectChannel(id) { this.selectedChannel = id; this.changed('channel'); }

  scheduleAutosave() {
    if (!this.persist) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), 1000);
  }
  saveNow() { if (this.persist && !LS.set(KEY_AUTOSAVE, this.project)) this.flash('Storage is full — export your song to keep it'); }

  // undo
  pushUndo() { this.undoStack.push(clone(this.project)); if (this.undoStack.length > 300) this.undoStack.shift(); this.redoStack = []; }
  undo() { const p = this.undoStack.pop(); if (!p) return; this.redoStack.push(clone(this.project)); this.project = p; this.projectChanged(); }
  redo() { const p = this.redoStack.pop(); if (!p) return; this.undoStack.push(clone(this.project)); this.project = p; this.projectChanged(); }

  // lookups
  get pattern() { return this.project.patterns.find(p => p.id === this.currentPattern) || this.project.patterns[0]; }
  get patternIndex() { const i = this.project.patterns.findIndex(p => p.id === this.currentPattern); return i < 0 ? 0 : i; }
  chanIndex(id) { return this.project.channels.findIndex(c => c.id === id); }
  chan(id) { return this.project.channels.find(c => c.id === id) || null; }
  get channel() { return this.chan(this.selectedChannel); }
  patternByID(id) { return this.project.patterns.find(p => p.id === id) || null; }
  updatePattern(f) { f(this.pattern); this.projectChanged(); }
  updateChannel(id, f) { const c = this.chan(id); if (!c) return; f(c); this.projectChanged(); }

  // transport
  togglePlay() { this.playing ? this.stop() : this.play(); }
  play() { this.engine.unlock(); this.engine.send('seek', { pos: 0 }); this.engine.send('play'); this.engine.pos = 0; this.engine.posAt = performance.now(); this.playing = true; this.changed('transport'); }
  stop() { this.engine.send('stop'); this.playing = false; this.engine.pos = -1; this.changed('transport'); }
  seek(step) { this.engine.send('seek', { pos: Math.max(0, step) }); if (this.playing) { this.engine.pos = Math.max(0, step); this.engine.posAt = performance.now(); } }
  get loopLength() { return this.songMode ? songLengthSteps(this.project) : lengthSteps(this.pattern); }
  get position() { if (!this.playing) return null; const p = this.engine.position(this.loopLength); return p < 0 ? null : p; }

  // sounds
  preview(id, pitch = null, vel = 0.8) {
    const i = this.chanIndex(id); if (i < 0) return;
    const c = this.project.channels[i];
    this.engine.unlock();
    this.engine.send('noteOn', { ch: i, pitch: pitch == null ? c.rootNote : pitch, vel, gate: Math.floor(this.engine.sr * 0.25) });
  }
  liveNote(pitch, on) {
    const i = this.chanIndex(this.selectedChannel); if (i < 0) return;
    this.engine.unlock();
    this.engine.send(on ? 'noteOn' : 'noteOff', on ? { ch: i, pitch, vel: 0.85, gate: null } : { ch: i, pitch });
  }

  // step sequencer
  setStep(ch, i, v) {
    this.updatePattern(p => { const row = stepRow(p, ch); if (i >= row.length) return; row[i] = v; p.steps[ch] = row; });
  }

  // channels
  addChannel(kind, name = null) {
    this.pushUndo();
    const c = mkChannel(name || KIND_TITLE[kind], kind, KIND_HUE[kind]);
    if (kind === 'pad') { c.attack = 0.3; c.release = 0.8; c.reverb = 0.4; }
    if (kind === 'pluck') { c.delay = 0.25; c.reverb = 0.2; }
    if (kind === 'lead') { c.release = 0.25; c.delay = 0.2; }
    if (kind === 'bass' || kind === 'sub') c.rootNote = 36;
    if (kind === 'keys' || kind === 'bell') { c.release = 0.6; c.reverb = 0.25; }
    this.project.channels.push(c);
    this.selectedChannel = c.id;
    this.projectChanged();
    return c;
  }
  removeChannel(id) {
    const i = this.chanIndex(id); if (i < 0) return;
    this.pushUndo();
    this.project.channels.splice(i, 1);
    for (const p of this.project.patterns) { delete p.steps[id]; delete p.notes[id]; }
    if (this.selectedChannel === id) this.selectedChannel = this.project.channels[0] ? this.project.channels[0].id : null;
    this.projectChanged();
  }
  duplicateChannel(id) {
    const i = this.chanIndex(id); if (i < 0) return;
    this.pushUndo();
    const c = clone(this.project.channels[i]); const old = c.id;
    c.id = uuid(); c.name += ' 2';
    this.project.channels.splice(i + 1, 0, c);
    for (const p of this.project.patterns) {
      if (p.steps[old]) p.steps[c.id] = p.steps[old].slice();
      if (p.notes[old]) p.notes[c.id] = p.notes[old].map(n => ({ ...n, id: uuid() }));
    }
    if (this.samples[old]) { this.samples[c.id] = this.samples[old]; this.engine.setSample(c.id, this.samples[old]); }
    this.selectedChannel = c.id;
    this.projectChanged();
  }
  moveChannel(id, d) {
    const i = this.chanIndex(id), j = i + d;
    if (i < 0 || j < 0 || j >= this.project.channels.length) return;
    this.pushUndo();
    const a = this.project.channels; [a[i], a[j]] = [a[j], a[i]];
    this.projectChanged();
  }
  clearChannel(id) { this.pushUndo(); this.updatePattern(p => { delete p.steps[id]; delete p.notes[id]; }); }
  replaceInstrument(id, kind) { this.pushUndo(); this.updateChannel(id, c => { c.kind = kind; }); }

  // samples: the audio file is kept in IndexedDB, the channel stores "idb:<key>"
  async setSampleFile(file, id) {
    let data;
    try { const ab = await file.arrayBuffer(); data = await this.engine.decode(ab); var stored = ab; }
    catch (e) { this.flash("Couldn't read that audio file"); return false; }
    const key = uuid().slice(0, 8) + '-' + file.name;
    try { await IDB.put(key, stored); } catch (e) {}
    this.pushUndo();
    this.samples[id] = data;
    this.engine.setSample(id, data);
    this.updateChannel(id, c => { c.kind = 'sampler'; c.samplePath = 'idb:' + key; c.name = file.name.replace(/\.[^.]+$/, ''); });
    return true;
  }
  async importSampleFiles(files) {
    for (const f of files) {
      const c = this.addChannel('sampler', f.name.replace(/\.[^.]+$/, ''));
      await this.setSampleFile(f, c.id);
    }
  }
  async reloadSamples() {
    for (const c of this.project.channels) {
      if (c.kind !== 'sampler' || !c.samplePath || this.samples[c.id]) continue;
      if (!c.samplePath.startsWith('idb:')) continue;
      try {
        const ab = await IDB.get(c.samplePath.slice(4));
        if (!ab) continue;
        const d = await this.engine.decode(ab);
        this.samples[c.id] = d; this.engine.setSample(c.id, d);
      } catch (e) {}
    }
  }
  sampleLabel(c) {
    if (!c.samplePath) return 'No file loaded';
    const s = c.samplePath.replace(/^idb:[^-]+-/, '');
    return s.split('/').pop() + (this.samples[c.id] ? '' : ' (missing)');
  }

  // patterns
  addPattern() {
    this.pushUndo();
    const n = this.project.patterns.length + 1;
    const p = mkPattern('Pattern ' + n, ((n * 37) % 100) / 100);
    this.project.patterns.push(p);
    this.currentPattern = p.id;
    this.projectChanged();
  }
  clonePattern() {
    this.pushUndo();
    const p = clone(this.pattern);
    p.id = uuid(); p.name += ' copy'; p.hue = (p.hue + 0.13) % 1;
    for (const k in p.notes) p.notes[k] = p.notes[k].map(n => ({ ...n, id: uuid() }));
    this.project.patterns.splice(this.patternIndex + 1, 0, p);
    this.currentPattern = p.id;
    this.projectChanged();
  }
  deletePattern(id) {
    if (this.project.patterns.length <= 1) { this.flash('A song needs at least one pattern'); return; }
    this.pushUndo();
    this.project.patterns = this.project.patterns.filter(p => p.id !== id);
    this.project.clips = this.project.clips.filter(c => c.pattern !== id);
    this.projectChanged();
  }
  renamePattern(id, name) { const p = this.patternByID(id); if (!p || !name) return; this.pushUndo(); p.name = name; this.projectChanged(); }
  setBars(b) { this.pushUndo(); this.updatePattern(p => { p.bars = Math.max(1, Math.min(16, b)); }); }

  // piano roll notes
  get notes() { return (this.selectedChannel && this.pattern.notes[this.selectedChannel]) || []; }
  setNotes(n) {
    const ch = this.selectedChannel; if (!ch) return;
    this.updatePattern(p => {
      p.notes[ch] = n;
      const end = n.reduce((m, x) => Math.max(m, x.start + x.length), 0);
      if (end > lengthSteps(p)) p.bars = Math.min(16, Math.ceil(end / 16));
    });
  }
  deleteSelectedNotes() {
    if (!this.pianoSel.size) return false;
    this.pushUndo();
    this.setNotes(this.notes.filter(n => !this.pianoSel.has(n.id)));
    this.pianoSel = new Set();
    return true;
  }
  transposeSelected(d) {
    if (!this.pianoSel.size) return;
    this.pushUndo();
    this.setNotes(this.notes.map(n => this.pianoSel.has(n.id) ? { ...n, pitch: Math.max(24, Math.min(108, n.pitch + d)) } : n));
  }
  selectAllNotes() { this.pianoSel = new Set(this.notes.map(n => n.id)); this.changed('piano'); }

  // playlist
  addClip(track, start) {
    this.pushUndo();
    const c = mkClip(this.currentPattern, track, start, lengthSteps(this.pattern));
    this.project.clips.push(c);
    this.projectChanged();
    return c;
  }
  updateClip(id, f) { const c = this.project.clips.find(x => x.id === id); if (c) { f(c); this.projectChanged(); } }

  // delete key: whatever is selected in the area last touched
  deleteSelection() {
    if (this.focus === 'piano') {
      if (!this.deleteSelectedNotes()) this.flash('Tap a note first, then press Delete (or long-press / right-click a note)');
    } else if (this.focus === 'playlist') {
      if (!this.selectedClips.size) { this.flash('Tap a clip first, then press Delete (or long-press / right-click it)'); return; }
      this.pushUndo();
      this.project.clips = this.project.clips.filter(c => !this.selectedClips.has(c.id));
      this.selectedClips = new Set();
      this.projectChanged();
    } else if (this.focus === 'rack') {
      const c = this.channel;
      if (c) { this.removeChannel(c.id); this.flash(`Deleted ${c.name} — Undo to get it back`); }
    }
  }

  flash(s) {
    this.toast = s; this.changed('toast');
    setTimeout(() => { if (this.toast === s) { this.toast = null; this.changed('toast'); } }, 2500);
  }

  // files
  setProject(p, { songMode, fileName = null } = {}) {
    this.stop();
    this.pushUndo();
    this.project = p;
    if (!p.patterns.length) p.patterns = [mkPattern('Pattern 1', 0.5)];
    this.currentPattern = p.patterns[0].id;
    this.selectedChannel = p.channels[0] ? p.channels[0].id : null;
    this.songMode = songMode != null ? songMode : p.clips.length > 0;
    this.selectedClips = new Set(); this.pianoSel = new Set();
    this.fileName = fileName;
    this.projectChanged();
    this.dirty = false;
    this.saveUI();
    this.reloadSamples();
    this.changed('all');
  }
  newProject() {
    const p = mkProject();
    for (const k of ['kick', 'clap', 'hatClosed', 'snare', 'sub', 'pluck']) { const c = mkChannel(KIND_TITLE[k], k, KIND_HUE[k]); if (k === 'sub') c.rootNote = 36; p.channels.push(c); }
    p.patterns = [mkPattern('Pattern 1', 0.55)];
    this.setProject(p, { songMode: false });
  }
  loadDemo() { this.setProject(demoProject(), { songMode: true }); }

  savedSongs() { return LS.get(KEY_SONGS, {}); }
  saveAs(name) {
    name = (name || '').trim(); if (!name) return false;
    this.project.name = name;
    const all = this.savedSongs();
    all[name] = { savedAt: Date.now(), project: this.project };
    if (!LS.set(KEY_SONGS, all)) { this.flash('Save failed — storage is full'); return false; }
    this.fileName = name; this.dirty = false; this.saveUI(); this.saveNow();
    this.flash('Saved ' + name);
    this.changed('project');
    return true;
  }
  save() { if (this.fileName) return this.saveAs(this.fileName); return null; }
  openSaved(name) {
    const s = this.savedSongs()[name]; if (!s) { this.flash("Couldn't open that song"); return; }
    this.samples = {};
    this.setProject(normalizeProject(clone(s.project)), { fileName: name });
  }
  deleteSaved(name) { const all = this.savedSongs(); delete all[name]; LS.set(KEY_SONGS, all); }
  openText(text, fileName) {
    try {
      const p = normalizeProject(JSON.parse(text));
      if (fileName) p.name = fileName.replace(/\.[^.]+$/, '');
      this.samples = {};
      this.setProject(p, { fileName: null });
      this.flash('Opened ' + (fileName || p.name));
    } catch (e) { this.flash("Couldn't open that file"); }
  }
  projectFileBlob() { return new Blob([toFile(this.project)], { type: 'application/json' }); }

  async exportWAV(progress) {
    const sr = 44100;
    const job = DSP.render(this.project, this.samples, this.project.clips.length > 0 || this.songMode, this.currentPattern, sr);
    while (!job.done()) {
      const f = job.step(sr / 2);
      if (progress) progress(f);
      await new Promise(r => setTimeout(r, 0));
    }
    return encodeWAV(job.L, job.R, sr);
  }
}
