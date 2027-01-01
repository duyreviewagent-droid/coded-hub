'use strict';
// Overlay (web) — record sounds in layers that play over each other, then edit them.
// Same idea as the Mac app: each Record makes a new layer while the others play.

const SR = 48000, BIN = 256, ROWH = 96;
const PALETTE = ['#ff6b61', '#ffb34d', '#fae05c', '#73e08c', '#4dd1e6', '#6b94ff', '#b880ff', '#ff7acc'];
const PNAMES = ['Coral', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Purple', 'Pink'];
const MINPPS = 4, MAXPPS = 800;
const $ = id => document.getElementById(id);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id' + Math.random().toString(36).slice(2) + Date.now());
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const Q = new URLSearchParams(location.search);
const NOSAVE = Q.has('nosave');

function fmtTime(t, ms = true) {
  t = Math.max(0, t);
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  if (!ms) return `${m}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}.${String(Math.floor((t % 1) * 100)).padStart(2, '0')}`;
}

// ───────────────────────── storage (IndexedDB) ─────────────────────────
const DB = {
  db: null,
  open() {
    if (NOSAVE) return Promise.resolve();
    return new Promise(res => {
      const r = indexedDB.open('overlay', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'id' }); r.result.createObjectStore('audio', { keyPath: 'id' }); };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => res();
    });
  },
  req(store, mode, fn) {
    if (!this.db) return Promise.resolve(null);
    return new Promise(res => {
      const tx = this.db.transaction(store, mode), st = tx.objectStore(store);
      const r = fn(st);
      tx.oncomplete = () => res(r && r.result);
      tx.onerror = () => res(null);
    });
  },
  allProjects() { return this.req('projects', 'readonly', s => s.getAll()).then(a => a || []); },
  putProject(p) { return this.req('projects', 'readwrite', s => s.put(p)); },
  getProject(id) { return this.req('projects', 'readonly', s => s.get(id)); },
  delProject(id) { return this.req('projects', 'readwrite', s => s.delete(id)); },
  putAudio(a) { return this.req('audio', 'readwrite', s => s.put(a)); },
  getAudio(id) { return this.req('audio', 'readonly', s => s.get(id)); },
  delAudio(id) { return this.req('audio', 'readwrite', s => s.delete(id)); },
  allAudioKeys() { return this.req('audio', 'readonly', s => s.getAllKeys()).then(a => a || []); },
};

// ───────────────────────── sources ─────────────────────────
class Source {
  constructor(id, channels) {
    this.id = id; this.channels = channels.slice(0, 2); this.frames = this.channels[0].length;
    const nb = Math.ceil(this.frames / BIN), p = new Float32Array(nb);
    for (const ch of this.channels) for (let b = 0; b < nb; b++) {
      let m = 0; const e = Math.min(this.frames, (b + 1) * BIN);
      for (let i = b * BIN; i < e; i++) { const v = Math.abs(ch[i]); if (v > m) m = v; }
      if (m > p[b]) p[b] = m;
    }
    this.peaks = p; this._buf = null;
  }
  get duration() { return this.frames / SR; }
  peak(t0, t1) {
    const a = Math.max(0, Math.floor(t0 * SR / BIN)), b = Math.min(this.peaks.length, Math.max(a + 1, Math.floor(t1 * SR / BIN) + 1));
    let m = 0; for (let i = a; i < b; i++) if (this.peaks[i] > m) m = this.peaks[i];
    return m;
  }
  buffer(ctx) {
    if (!this._buf || this._buf.context !== ctx) {
      const b = ctx.createBuffer(this.channels.length, Math.max(1, this.frames), SR);
      this.channels.forEach((c, i) => b.copyToChannel(c, i));
      this._buf = b;
    }
    return this._buf;
  }
}

// ───────────────────────── state ─────────────────────────
const S = {
  projects: [], doc: null, sources: new Map(),
  sel: null, selTrack: null, pps: 60, scrollX: 0, snap: true, metro: false, countIn: false,
  undo: [], redo: [], recTrack: null, armTrack: null, recNew: false,
};
const newDoc = name => ({ id: uid(), name, bpm: 120, tracks: [], modified: Date.now() });
const endTime = d => Math.max(0, ...d.tracks.flatMap(t => t.clips.map(c => c.start + c.length)));
function findClip(id) {
  for (const t of S.doc.tracks) { const c = t.clips.find(c => c.id === id); if (c) return { t, c }; }
  return null;
}
const trackById = id => S.doc.tracks.find(t => t.id === id);

function pushUndo() {
  S.undo.push(JSON.stringify(S.doc)); if (S.undo.length > 200) S.undo.shift();
  S.redo = [];
}
function undo() { if (!S.undo.length) return; S.redo.push(JSON.stringify(S.doc)); S.doc = JSON.parse(S.undo.pop()); afterUndo(); }
function redo() { if (!S.redo.length) return; S.undo.push(JSON.stringify(S.doc)); S.doc = JSON.parse(S.redo.pop()); afterUndo(); }
function afterUndo() { if (S.sel && !findClip(S.sel)) S.sel = null; changed(true); }

let saveT = 0;
function changed(structural = true) {
  S.doc.modified = Date.now();
  clearTimeout(saveT);
  saveT = setTimeout(saveDoc, 400);
  Audio.refresh(structural);
  renderAll();
}
function saveDoc() {
  if (NOSAVE) return;
  DB.putProject(JSON.parse(JSON.stringify(S.doc)));
  const p = S.projects.find(p => p.id === S.doc.id);
  if (p && p.name !== S.doc.name) { p.name = S.doc.name; renderProjects(); }
}
function storeSource(src) {
  if (NOSAVE) return;
  DB.putAudio({ id: src.id, project: S.doc.id, channels: src.channels });
}

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200);
}

// ───────────────────────── audio ─────────────────────────
const Audio = {
  ctx: null, master: null, nodes: new Map(), srcs: [], playing: false,
  startCtx: 0, startPos: 0, pos: 0, clickUntil: -1e9, nextBeat: 0, schedT: 0, restartT: 0,
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return this.ctx; }
    const AC = window.AudioContext || window.webkitAudioContext;
    try { this.ctx = new AC({ sampleRate: SR, latencyHint: 'interactive' }); } catch { this.ctx = new AC(); }
    this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
    return this.ctx;
  },
  position() { return this.playing ? this.startPos + (this.ctx.currentTime - this.startCtx) : this.pos; },
  trackNode(t) {
    let n = this.nodes.get(t.id);
    if (!n) {
      const g = this.ctx.createGain(), p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      if (p) { g.connect(p); p.connect(this.master); } else g.connect(this.master);
      n = { g, p }; this.nodes.set(t.id, n);
    }
    return n;
  },
  levels() {
    if (!this.ctx) return;
    const solo = S.doc.tracks.some(t => t.solo);
    for (const t of S.doc.tracks) {
      const n = this.trackNode(t), on = !t.mute && (!solo || t.solo);
      n.g.gain.setTargetAtTime(on ? t.volume : 0, this.ctx.currentTime, 0.01);
      if (n.p) n.p.pan.setTargetAtTime(t.pan, this.ctx.currentTime, 0.01);
    }
  },
  // Schedules every clip in a context (live or offline) starting at timeline time `from`.
  schedule(ctx, from, when, dest, list) {
    for (const t of S.doc.tracks) {
      const out = dest(t);
      for (const c of t.clips) {
        const s = S.sources.get(c.sourceId); if (!s) continue;
        const end = c.start + c.length; if (end <= from) continue;
        const skip = Math.max(0, from - c.start);
        const at = when + Math.max(0, c.start - from);
        const src = ctx.createBufferSource(); src.buffer = s.buffer(ctx);
        const g = ctx.createGain(); src.connect(g); g.connect(out);
        const gn = c.gain, fi = c.fadeIn, fo = c.fadeOut, rel0 = skip;
        const env = r => { let v = 1; if (fi > 0 && r < fi) v = r / fi; const rem = c.length - r; if (fo > 0 && rem < fo) v = Math.min(v, rem / fo); return Math.max(0, v) * gn; };
        g.gain.setValueAtTime(env(rel0), at);
        if (fi > 0 && rel0 < fi) g.gain.linearRampToValueAtTime(gn, at + (fi - rel0));
        if (fo > 0) {
          const foStart = c.length - fo;
          if (rel0 < foStart) g.gain.setValueAtTime(gn, at + (foStart - rel0));
          g.gain.linearRampToValueAtTime(0, at + (c.length - rel0));
        }
        src.start(at, c.offset + skip, c.length - skip);
        list && list.push(src);
      }
    }
  },
  play(from, clickUntil = -1e9) {
    const ctx = this.ensure();
    this.stopSources();
    this.levels();
    this.startCtx = ctx.currentTime + 0.06; this.startPos = from; this.playing = true;
    this.clickUntil = clickUntil;
    this.schedule(ctx, from, this.startCtx, t => this.trackNode(t).g, this.srcs);
    const beat = 60 / S.doc.bpm;
    this.nextBeat = Math.ceil((from - 1e-6) / beat);
    clearInterval(this.schedT);
    this.schedT = setInterval(() => this.clicks(), 25); this.clicks();
  },
  clicks() {
    if (!this.playing) return;
    const ctx = this.ctx, beat = 60 / S.doc.bpm, ahead = this.position() + 0.15;
    while (this.nextBeat * beat < ahead) {
      const tl = this.nextBeat * beat;
      if (S.metro || tl < this.clickUntil - 1e-6) {
        const at = this.startCtx + (tl - this.startPos);
        if (at >= ctx.currentTime - 0.01) {
          const o = ctx.createOscillator(), g = ctx.createGain(), down = ((this.nextBeat % 4) + 4) % 4 === 0;
          o.frequency.value = down ? 1760 : 1175;
          g.gain.setValueAtTime(down ? 0.5 : 0.32, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.04);
          o.connect(g); g.connect(this.master); o.start(at); o.stop(at + 0.05);
        }
      }
      this.nextBeat++;
    }
  },
  stopSources() { for (const s of this.srcs) { try { s.stop(); } catch {} } this.srcs = []; },
  stop() {
    if (this.playing) this.pos = Math.max(0, this.position());
    this.playing = false; this.stopSources(); clearInterval(this.schedT);
  },
  seek(t) {
    t = Math.max(0, t);
    if (this.playing) this.play(t); else this.pos = t;
  },
  // Called after any edit: live changes for volume/mute, restart for clip changes.
  refresh(structural) {
    if (!this.ctx) return;
    this.levels();
    if (structural && this.playing && !Rec.active) {
      clearTimeout(this.restartT);
      this.restartT = setTimeout(() => { if (this.playing && !Rec.active) this.play(this.position()); }, 60);
    }
  },
};

// ───────────────────────── recording ─────────────────────────
const WORKLET = `class Cap extends AudioWorkletProcessor {
  process(inputs) { const i = inputs[0]; if (i && i[0]) { const n = i[0].length, o = new Float32Array(n);
    if (i.length > 1) for (let k = 0; k < n; k++) o[k] = (i[0][k] + i[1][k]) * 0.5; else o.set(i[0]);
    this.port.postMessage({ f: currentFrame, d: o }, [o.buffer]); } return true; } }
registerProcessor('overlay-cap', Cap);`;

const Rec = {
  active: false, stream: null, node: null, srcNode: null, chunks: [], count: 0, peaks: [], binMax: 0, binN: 0,
  firstPos: null, level: 0, start: 0, lat: 0, loaded: false,
  async begin() {
    const ctx = Audio.ensure();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('This browser can\'t record. Try Chrome, Safari or Firefox.'); return; }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      modal(`<h3>Overlay needs your microphone</h3><p>Allow microphone access for this site (click the icon in the address bar), then press Record again.</p>`, [['OK']]);
      return;
    }
    if (!this.loaded) {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url); this.loaded = true;
    }
    Audio.stop();
    this.start = Audio.pos;
    pushUndo();
    // Record into the armed lane if there is one, otherwise stack a brand-new layer on top.
    let tr = trackById(S.armTrack);
    S.recNew = !tr;
    if (!tr) {
      const n = S.doc.tracks.length + 1;
      tr = { id: uid(), name: `Layer ${n}`, color: (n - 1) % PALETTE.length, volume: 0.9, pan: 0, mute: false, solo: false, clips: [] };
      S.doc.tracks.push(tr);
    }
    S.recTrack = tr.id; S.selTrack = tr.id;
    Object.assign(this, { stream, chunks: [], count: 0, peaks: [], binMax: 0, binN: 0, firstPos: null, level: 0, active: true });
    const set = stream.getAudioTracks()[0].getSettings ? stream.getAudioTracks()[0].getSettings() : {};
    this.lat = (ctx.baseLatency || 0) + (ctx.outputLatency || 0) + (typeof set.latency === 'number' ? set.latency : 0.01);
    this.srcNode = ctx.createMediaStreamSource(stream);
    this.node = new AudioWorkletNode(ctx, 'overlay-cap');
    const mute = ctx.createGain(); mute.gain.value = 0;
    this.srcNode.connect(this.node); this.node.connect(mute); mute.connect(ctx.destination);
    this.node.port.onmessage = e => this.onData(e.data.f, e.data.d);
    const ci = S.countIn ? 4 * 60 / S.doc.bpm : 0;
    Audio.play(this.start - ci, ci > 0 ? this.start : -1e9);
    changed(false);
  },
  onData(frame, d) {
    if (!this.active) return;
    if (this.firstPos === null) {
      this.firstPos = Audio.startPos + (frame / Audio.ctx.sampleRate - Audio.startCtx) - this.lat;
    }
    this.chunks.push(d); this.count += d.length;
    let lv = 0;
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]); if (a > this.binMax) this.binMax = a; if (a > lv) lv = a;
      if (++this.binN === BIN) { this.peaks.push(this.binMax); this.binMax = 0; this.binN = 0; }
    }
    this.level = Math.max(lv, this.level * 0.85);
  },
  stop() {
    if (!this.active) return;
    this.active = false;
    Audio.stop();
    try { this.srcNode.disconnect(); this.node.disconnect(); } catch {}
    this.stream.getTracks().forEach(t => t.stop());
    const tr = trackById(S.recTrack); S.recTrack = null;
    const removeTrack = msg => { if (S.recNew) S.doc.tracks = S.doc.tracks.filter(t => t !== tr); toast(msg); changed(); };
    if (!tr) return changed();
    if (!this.count || this.firstPos === null) return removeTrack('Nothing was recorded.');
    const all = new Float32Array(this.count); let o = 0;
    for (const c of this.chunks) { all.set(c, o); o += c.length; }
    this.chunks = [];
    const src = new Source(uid(), [all]);
    S.sources.set(src.id, src); storeSource(src);
    const first = this.firstPos, start = Math.max(this.start, first), offset = start - first, length = src.duration - offset;
    if (length < 0.05) return removeTrack('Recording was too short.');
    const clip = { id: uid(), sourceId: src.id, name: tr.name, start, offset, length, gain: autoGain(src.peak(offset, offset + length)), fadeIn: 0.005, fadeOut: 0.01 };
    carve(tr, start, start + length);
    tr.clips.push(clip); S.sel = clip.id;
    Audio.pos = start;
    changed();
  },
};

function togglePlay() {
  if (Rec.active) return Rec.stop();
  if (Audio.playing) Audio.stop();
  else {
    let from = Audio.pos; const e = endTime(S.doc);
    if (e > 0 && from >= e - 0.05) from = 0;
    Audio.play(from);
  }
  renderTransport();
}
function toggleRecord() { Rec.active ? Rec.stop() : Rec.begin(); }
function seek(t) { if (Rec.active) return; Audio.seek(t); drawAll(); }

// ───────────────────────── editing ─────────────────────────
function snapTime(t) {
  if (!S.snap) return t;
  const g = 60 / S.doc.bpm / 4, s = Math.round(t / g) * g;
  return Math.abs(s - t) * S.pps < 12 ? s : t;
}
// A new take replaces whatever it covers in its own lane, so clips never end up buried under each other.
function carve(tr, s, e) {
  const out = [];
  for (const c of tr.clips) {
    const ce = c.start + c.length;
    if (ce <= s + 1e-6 || c.start >= e - 1e-6) { out.push(c); continue; }
    if (c.start < s) out.push({ ...c, length: s - c.start, fadeOut: Math.min(c.fadeOut, 0.01) });
    if (ce > e) out.push({ ...c, id: c.start < s ? uid() : c.id, start: e, offset: c.offset + (e - c.start), length: ce - e, fadeIn: Math.min(c.fadeIn, 0.01) });
  }
  out.forEach(fixFades);
  tr.clips = out;
}
function toggleArm(id) { S.armTrack = S.armTrack === id ? null : id; renderAll(); }
function fixFades(c) { c.fadeIn = clamp(c.fadeIn, 0, c.length); c.fadeOut = clamp(c.fadeOut, 0, c.length - c.fadeIn); }
function split(id, t) {
  const f = findClip(id); if (!f) return;
  const { t: tr, c } = f;
  if (!(t > c.start + 0.01 && t < c.start + c.length - 0.01)) return toast('Move the playhead over the clip to split it.');
  pushUndo();
  const b = { ...c, id: uid(), start: t, offset: c.offset + (t - c.start), length: c.start + c.length - t, fadeIn: 0.005 };
  c.length = t - c.start; c.fadeOut = 0.005; fixFades(c); fixFades(b);
  tr.clips.splice(tr.clips.indexOf(c) + 1, 0, b);
  S.sel = b.id; changed();
}
function duplicate(id) {
  const f = findClip(id); if (!f) return;
  pushUndo(); const c = { ...f.c, id: uid(), start: f.c.start + f.c.length };
  f.t.clips.push(c); S.sel = c.id; changed();
}
function delClip(id) {
  const f = findClip(id); if (!f) return;
  pushUndo(); f.t.clips = f.t.clips.filter(c => c.id !== id);
  if (S.sel === id) S.sel = null; changed();
}
function reverse(id) {
  const f = findClip(id); if (!f) return;
  const s = S.sources.get(f.c.sourceId); if (!s) return;
  pushUndo();
  const r = new Source(uid(), s.channels.map(ch => ch.slice().reverse()));
  S.sources.set(r.id, r); storeSource(r);
  const c = f.c;
  c.sourceId = r.id; c.offset = Math.max(0, s.duration - (c.offset + c.length));
  [c.fadeIn, c.fadeOut] = [c.fadeOut, c.fadeIn];
  changed();
}
// Mic recordings usually come in very quiet, so new takes are boosted until their loudest point is near full volume (up to +24 dB).
function autoGain(p) { return p < 1e-4 ? 1 : Math.max(1, Math.min(16, 0.9 / p)); }
function normalize(id) {
  const f = findClip(id); if (!f) return;
  const s = S.sources.get(f.c.sourceId); if (!s) return;
  const p = s.peak(f.c.offset, f.c.offset + f.c.length); if (p < 1e-4) return;
  pushUndo(); f.c.gain = Math.min(16, 0.95 / p); changed();
}
function moveClip(id, start, dTrack) {
  const f = findClip(id); if (!f) return;
  pushUndo();
  f.c.start = Math.max(0, start);
  const ti = S.doc.tracks.indexOf(f.t), nt = clamp(ti + dTrack, 0, S.doc.tracks.length - 1);
  if (nt !== ti) { f.t.clips = f.t.clips.filter(c => c !== f.c); S.doc.tracks[nt].clips.push(f.c); S.selTrack = S.doc.tracks[nt].id; }
  changed();
}
function trimLeft(c, o, ns) {
  const src = S.sources.get(c.sourceId);
  ns = clamp(ns, Math.max(0, o.start - o.offset), o.start + o.length - 0.02);
  c.start = ns; c.offset = o.offset + (ns - o.start); c.length = o.start + o.length - ns; fixFades(c);
}
function trimRight(c, o, ne) {
  const src = S.sources.get(c.sourceId);
  const maxEnd = o.start + ((src ? src.duration : o.offset + o.length) - o.offset);
  c.length = Math.max(0.02, Math.min(maxEnd, ne) - o.start); fixFades(c);
}
function addTrack() {
  pushUndo(); const n = S.doc.tracks.length + 1;
  const t = { id: uid(), name: `Layer ${n}`, color: (n - 1) % PALETTE.length, volume: 0.9, pan: 0, mute: false, solo: false, clips: [] };
  S.doc.tracks.push(t); S.selTrack = t.id; changed();
}
function delTrack(id) {
  if (id === S.recTrack) return;
  pushUndo();
  const t = trackById(id); if (t && t.clips.some(c => c.id === S.sel)) S.sel = null;
  S.doc.tracks = S.doc.tracks.filter(t => t.id !== id); changed();
}
function moveTrack(id, d) {
  const i = S.doc.tracks.findIndex(t => t.id === id), j = i + d;
  if (i < 0 || j < 0 || j >= S.doc.tracks.length) return;
  pushUndo(); const a = S.doc.tracks; [a[i], a[j]] = [a[j], a[i]]; changed();
}

async function decodeFile(file) {
  const ctx = Audio.ensure();
  const ab = await file.arrayBuffer();
  const buf = await new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
  let b = buf;
  if (buf.sampleRate !== SR) {
    const off = new OfflineAudioContext(Math.min(2, buf.numberOfChannels), Math.ceil(buf.duration * SR), SR);
    const s = off.createBufferSource(); s.buffer = buf; s.connect(off.destination); s.start();
    b = await off.startRendering();
  }
  const chs = [];
  for (let i = 0; i < Math.min(2, b.numberOfChannels); i++) chs.push(new Float32Array(b.getChannelData(i)));
  return chs;
}
async function importFiles(files, trackId = null, at = null) {
  let added = 0, t0 = at ?? Audio.position();
  for (const f of files) {
    try {
      const chs = await decodeFile(f);
      if (!chs[0] || !chs[0].length) continue;
      const src = new Source(uid(), chs); S.sources.set(src.id, src); storeSource(src);
      if (!added) pushUndo();
      const name = f.name.replace(/\.[^.]+$/, '');
      const clip = { id: uid(), sourceId: src.id, name, start: Math.max(0, t0), offset: 0, length: src.duration, gain: 1, fadeIn: 0, fadeOut: 0 };
      const tr = trackId && !added ? trackById(trackId) : null;
      if (tr) tr.clips.push(clip);
      else S.doc.tracks.push({ id: uid(), name, color: S.doc.tracks.length % PALETTE.length, volume: 0.9, pan: 0, mute: false, solo: false, clips: [clip] });
      S.sel = clip.id; added++;
    } catch (e) { toast(`Couldn't open ${f.name}.`); }
  }
  if (added) { toast(`Imported ${added} file${added === 1 ? '' : 's'}.`); changed(); }
}

function encodeWav(buf) {
  const n = buf.length, ch = 2, bytes = 44 + n * ch * 2, v = new DataView(new ArrayBuffer(bytes));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, bytes - 8, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, buf.sampleRate, true);
  v.setUint32(28, buf.sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * ch * 2, true);
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
  let o = 44;
  for (let i = 0; i < n; i++) {
    v.setInt16(o, clamp(L[i], -1, 1) * 32767, true); v.setInt16(o + 2, clamp(R[i], -1, 1) * 32767, true); o += 4;
  }
  return new Blob([v], { type: 'audio/wav' });
}
async function renderMix() {
  const len = Math.ceil((endTime(S.doc) + 0.25) * SR);
  const off = new OfflineAudioContext(2, len, SR);
  const solo = S.doc.tracks.some(t => t.solo);
  const outs = new Map();
  const dest = t => {
    if (!outs.has(t.id)) {
      const g = off.createGain(), p = off.createStereoPanner();
      g.gain.value = !t.mute && (!solo || t.solo) ? t.volume : 0; p.pan.value = t.pan;
      g.connect(p); p.connect(off.destination); outs.set(t.id, g);
    }
    return outs.get(t.id);
  };
  Audio.schedule(off, 0, 0, dest, null);
  return off.startRendering();
}
async function exportMix() {
  if (endTime(S.doc) <= 0) return toast('Record something first.');
  toast('Exporting…');
  const buf = await renderMix();
  const blob = encodeWav(buf);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = (S.doc.name || 'Overlay') + '.wav';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast(`Exported ${a.download}`);
}

// ───────────────────────── projects ─────────────────────────
async function loadSources(doc) {
  S.sources = new Map();
  const ids = new Set(doc.tracks.flatMap(t => t.clips.map(c => c.sourceId)));
  for (const id of ids) {
    const a = await DB.getAudio(id);
    if (a) S.sources.set(id, new Source(id, a.channels));
  }
}
async function cleanAudio() {
  // Remove recordings that no project uses any more.
  const used = new Set();
  for (const p of await DB.allProjects()) for (const t of p.tracks) for (const c of t.clips) used.add(c.sourceId);
  for (const t of S.doc.tracks) for (const c of t.clips) used.add(c.sourceId);
  for (const k of await DB.allAudioKeys()) if (!used.has(k)) DB.delAudio(k);
}
async function openProject(id) {
  if (S.doc && id === S.doc.id) return;
  if (Rec.active) Rec.stop();
  Audio.stop(); clearTimeout(saveT); if (S.doc) saveDoc();
  const d = await DB.getProject(id); if (!d) return;
  await loadSources(d);
  Object.assign(S, { doc: d, sel: null, selTrack: null, armTrack: null, undo: [], redo: [], scrollX: 0 });
  Audio.pos = 0; Audio.nodes.clear();
  $('bpm').value = d.bpm;
  renderAll(); renderProjects();
  if (innerWidth < 760) $('side').classList.add('closed');
}
async function newProject() {
  if (Rec.active) Rec.stop();
  Audio.stop(); clearTimeout(saveT); if (S.doc) saveDoc();
  let n = 1; const names = new Set(S.projects.map(p => p.name));
  while (names.has(`Overlay ${n}`)) n++;
  const d = newDoc(`Overlay ${n}`);
  Object.assign(S, { doc: d, sources: new Map(), sel: null, selTrack: null, armTrack: null, undo: [], redo: [], scrollX: 0 });
  Audio.pos = 0;
  S.projects.unshift({ id: d.id, name: d.name, modified: d.modified });
  await DB.putProject(d);
  $('bpm').value = d.bpm;
  renderAll(); renderProjects();
}
async function deleteProject(id) {
  const p = S.projects.find(p => p.id === id);
  const ok = await modal(`<h3>Delete “${esc(p ? p.name : 'project')}”?</h3><p>This removes the project and its recordings from this browser. You can't undo this.</p>`, [['Cancel'], ['Delete', 'danger']]);
  if (ok !== 1) return;
  await DB.delProject(id);
  S.projects = S.projects.filter(p => p.id !== id);
  if (S.doc.id === id) {
    S.doc = null;
    if (S.projects.length) await openProject(S.projects[0].id); else await newProject();
  }
  cleanAudio(); renderProjects();
}
function renameProject(id, name) {
  name = name.trim(); if (!name) return;
  if (id === S.doc.id) { S.doc.name = name; saveDoc(); }
  else DB.getProject(id).then(d => { if (d) { d.name = name; DB.putProject(d); } });
  const p = S.projects.find(p => p.id === id); if (p) p.name = name;
  renderProjects();
}

// ───────────────────────── UI helpers ─────────────────────────
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function modal(html, buttons) {
  return new Promise(res => {
    $('modalBox').innerHTML = html + '<div class="btns">' + buttons.map((b, i) => `<button class="tb ${b[1] || (i === buttons.length - 1 ? 'prom' : '')}" data-i="${i}">${b[0]}</button>`).join('') + '</div>';
    $('modal').classList.remove('hidden');
    $('modalBox').querySelectorAll('button[data-i]').forEach(b => b.onclick = () => { $('modal').classList.add('hidden'); res(+b.dataset.i); });
  });
}
function showMenu(x, y, items) {
  const m = $('menu');
  m.innerHTML = '';
  for (const it of items) {
    if (it === '-') { m.appendChild(document.createElement('hr')); continue; }
    if (it.html) { const d = document.createElement('div'); d.innerHTML = it.html; it.bind && it.bind(d); m.appendChild(d); continue; }
    const b = document.createElement('button');
    b.innerHTML = `<span>${esc(it.label)}</span>${it.key ? `<kbd>${it.key}</kbd>` : ''}`;
    if (it.disabled) b.disabled = true;
    b.onclick = () => { hideMenu(); it.fn(); };
    m.appendChild(b);
  }
  m.classList.remove('hidden');
  const r = m.getBoundingClientRect();
  m.style.left = clamp(x, 4, innerWidth - r.width - 4) + 'px';
  m.style.top = clamp(y, 4, innerHeight - r.height - 4) + 'px';
}
function hideMenu() { $('menu').classList.add('hidden'); }
addEventListener('pointerdown', e => { if (!$('menu').contains(e.target)) hideMenu(); }, true);

function setRangeFill(r) {
  const f = (r.value - r.min) / (r.max - r.min) * 100;
  r.style.setProperty('--f', f + '%');
}

// ───────────────────────── rendering: sidebar, headers, inspector ─────────────────────────
function renderProjects() {
  const L = $('projList'); L.innerHTML = '';
  for (const p of S.projects) {
    const cur = p.id === S.doc.id;
    const d = document.createElement('div');
    d.className = 'proj' + (cur ? ' cur' : '');
    d.innerHTML = `<span class="wv">▍▌▍</span><span class="n">${esc(cur ? S.doc.name : p.name)}</span><button class="more">⋯</button>`;
    d.onclick = e => { if (!e.target.closest('.more') && !d.querySelector('input')) openProject(p.id); };
    const rename = () => {
      const n = d.querySelector('.n'), inp = document.createElement('input');
      inp.value = cur ? S.doc.name : p.name; n.replaceWith(inp); inp.focus(); inp.select();
      let done = false;
      const fin = ok => { if (done) return; done = true; if (ok) renameProject(p.id, inp.value); else renderProjects(); };
      inp.onkeydown = e => { if (e.key === 'Enter') fin(true); if (e.key === 'Escape') fin(false); e.stopPropagation(); };
      inp.onblur = () => fin(true);
    };
    d.ondblclick = rename;
    const menu = e => { e.preventDefault(); e.stopPropagation(); showMenu(e.clientX, e.clientY, [{ label: 'Rename', fn: rename }, '-', { label: 'Delete…', fn: () => deleteProject(p.id) }]); };
    d.querySelector('.more').onclick = menu; d.oncontextmenu = menu;
    L.appendChild(d);
  }
}

function renderHeads() {
  const H = $('heads'); H.innerHTML = '';
  const tracks = S.doc.tracks;
  $('layerCount').textContent = `${tracks.length} LAYER${tracks.length === 1 ? '' : 'S'}`;
  tracks.forEach((t, i) => {
    const d = document.createElement('div');
    d.className = 'head' + (S.selTrack === t.id ? ' sel' : '') + (t.mute ? ' muted' : '');
    d.style.top = i * (ROWH + 1) + 'px';
    d.innerHTML = `<i class="bar" style="background:${PALETTE[t.color]}"></i>
      <div class="r1"><button class="cdot" style="background:${PALETTE[t.color]}" title="Change colour"></button>
        <input class="nm" value="${esc(t.name)}" spellcheck="false"><button class="arm ${S.armTrack === t.id ? 'on' : ''} ${S.recTrack === t.id ? 'live' : ''}" title="Record into this lane (click again to go back to new layers)"></button><button class="dots" title="More">⋯</button></div>
      <div class="r2"><button class="ms m ${t.mute ? 'on' : ''}" title="Mute this layer">M</button><button class="ms s ${t.solo ? 'on' : ''}" title="Solo: hear only soloed layers">S</button>
        <span class="lbl">🔊</span><input type="range" class="vol" min="0" max="140" value="${Math.round(t.volume * 100)}" title="Volume"></div>
      <div class="r3"><span class="lbl">L</span><input type="range" class="pan" min="-100" max="100" value="${Math.round(t.pan * 100)}" title="Pan (double-click to centre)"><span class="lbl">R</span></div>`;
    d.onpointerdown = () => { if (S.selTrack !== t.id) { S.selTrack = t.id; H.querySelectorAll('.head').forEach((h, k) => h.classList.toggle('sel', k === i)); drawLanes(); } };
    const nm = d.querySelector('.nm');
    nm.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') nm.blur(); if (e.key === 'Escape') { nm.value = t.name; nm.blur(); } };
    nm.onchange = () => { const v = nm.value.trim(); if (v && v !== t.name) { pushUndo(); t.name = v; changed(false); } else nm.value = t.name; };
    d.querySelector('.cdot').onclick = e => showMenu(e.clientX, e.clientY, [{
      html: `<div class="swatches">${PALETTE.map((c, k) => `<i style="background:${c}" title="${PNAMES[k]}" data-k="${k}"></i>`).join('')}</div>`,
      bind: el => el.querySelectorAll('i').forEach(s => s.onclick = () => { hideMenu(); pushUndo(); t.color = +s.dataset.k; changed(false); }),
    }]);
    d.querySelector('.dots').onclick = e => showMenu(e.clientX, e.clientY, [
      { label: 'Move Up', disabled: i === 0, fn: () => moveTrack(t.id, -1) },
      { label: 'Move Down', disabled: i === tracks.length - 1, fn: () => moveTrack(t.id, 1) },
      '-', { label: 'Delete Layer', fn: () => delTrack(t.id) }]);
    d.querySelector('.arm').onclick = () => { if (!Rec.active) toggleArm(t.id); };
    d.querySelector('.m').onclick = () => { pushUndo(); t.mute = !t.mute; changed(false); };
    d.querySelector('.s').onclick = () => { pushUndo(); t.solo = !t.solo; changed(false); };
    const vol = d.querySelector('.vol'), pan = d.querySelector('.pan');
    for (const [r, key, k, def] of [[vol, 'volume', 100, 90], [pan, 'pan', 100, 0]]) {
      setRangeFill(r);
      r.onpointerdown = () => pushUndo();
      r.oninput = () => { let v = +r.value; if (Math.abs(v - def) < 3) v = def; r.value = v; t[key] = v / k; setRangeFill(r); Audio.levels(); clearTimeout(saveT); saveT = setTimeout(saveDoc, 400); };
      r.ondblclick = () => { pushUndo(); r.value = def; t[key] = def / k; setRangeFill(r); changed(false); };
    }
    H.appendChild(d);
  });
}

function renderInspector() {
  const I = $('insp');
  const f = S.sel && findClip(S.sel);
  if (!f) {
    I.innerHTML = `<span class="hint">👆 Click a clip to edit it. Drag to move (even onto another layer), drag its edges to trim, right-click for more.</span>
      <span class="keys">Space play · R record · S split · ⌫ delete · ⌘Z undo</span>`;
    return;
  }
  const { t, c } = f;
  const db = c.gain <= 1e-5 ? -30 : 20 * Math.log10(c.gain);
  const fmax = Math.max(0.01, Math.min(10, c.length / 2));
  I.innerHTML = `<i class="cdot" style="background:${PALETTE[t.color]}"></i>
    <input class="cname" value="${esc(c.name)}" spellcheck="false">
    <div class="f"><small>START</small><span class="v">${fmtTime(c.start)}</span></div>
    <div class="f"><small>LENGTH</small><span class="v">${fmtTime(c.length)}</span></div>
    <div class="f"><small>VOLUME</small><div class="row"><input type="range" id="iGain" min="-30" max="24" step="0.1" value="${db.toFixed(1)}" style="width:110px"><span class="db">${(db >= 0 ? '+' : '') + db.toFixed(1)} dB</span></div></div>
    <div class="f"><small>FADE IN</small><input type="range" id="iFi" min="0" max="${fmax}" step="0.001" value="${c.fadeIn}" style="width:70px"></div>
    <div class="f"><small>FADE OUT</small><input type="range" id="iFo" min="0" max="${fmax}" step="0.001" value="${c.fadeOut}" style="width:70px"></div>
    <span class="grow" style="flex:1"></span>
    <button class="tb" id="iSplit" title="Cut at the playhead (S)">✂︎ Split</button>
    <button class="tb" id="iDup" title="⌘D">⧉ Duplicate</button>
    <button class="tb" id="iRev">↺ Reverse</button>
    <button class="tb danger" id="iDel" title="Delete (⌫)">🗑</button>`;
  const nm = I.querySelector('.cname');
  nm.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') nm.blur(); };
  nm.onchange = () => { const v = nm.value.trim(); if (v && v !== c.name) { pushUndo(); c.name = v; changed(false); } };
  const live = (id, fn, def) => {
    const r = $(id); setRangeFill(r);
    r.onpointerdown = () => pushUndo();
    r.oninput = () => { fn(+r.value); fixFades(c); setRangeFill(r); if (id === 'iGain') I.querySelector('.db').textContent = `${(+r.value >= 0 ? '+' : '') + (+r.value).toFixed(1)} dB`; drawLanes(); };
    r.onchange = () => changed(true);
    r.ondblclick = () => { pushUndo(); r.value = def; fn(def); fixFades(c); changed(true); };
  };
  live('iGain', v => c.gain = v <= -29.9 ? 0 : Math.pow(10, v / 20), 0);
  live('iFi', v => c.fadeIn = v, 0);
  live('iFo', v => c.fadeOut = v, 0);
  $('iSplit').onclick = () => split(c.id, Audio.position());
  $('iDup').onclick = () => duplicate(c.id);
  $('iRev').onclick = () => reverse(c.id);
  $('iDel').onclick = () => delClip(c.id);
}

function renderTransport() {
  const playing = Audio.playing && !Rec.active;
  $('playIcon').innerHTML = playing ? '<path d="M3 2h4v12H3zM9 2h4v12H9z"/>' : '<path d="M4 2l10 6-10 6z"/>';
  $('recBtn').classList.toggle('on', Rec.active);
  $('recLabel').textContent = Rec.active ? 'Stop' : 'Record';
  const arm = trackById(S.armTrack); if (!arm) S.armTrack = null;
  $('recBtn').title = Rec.active ? 'Stop recording (R)' : arm ? `Record into "${arm.name}" (R)` : 'Record a new layer on top of everything (R)';
  $('meter').classList.toggle('hidden', !Rec.active);
  $('metroBtn').classList.toggle('on', S.metro);
  $('countBtn').classList.toggle('on', S.countIn);
  $('snapBtn').classList.toggle('on', S.snap);
  const z = $('zoom'); z.value = Math.round((Math.log(S.pps) - Math.log(MINPPS)) / (Math.log(MAXPPS) - Math.log(MINPPS)) * 1000); setRangeFill(z);
}

function renderAll() {
  if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#heads, #insp')) {
    // Don't rebuild a field the user is typing in.
    const a = document.activeElement;
    if (a.tagName === 'INPUT' && a.type !== 'range') { drawAll(); renderTransport(); return; }
  }
  renderHeads(); renderInspector(); renderTransport(); layout(); drawAll();
  $('empty').classList.toggle('hidden', S.doc.tracks.length > 0);
}

// ───────────────────────── canvases ─────────────────────────
const lanes = $('lanes'), ruler = $('ruler');
let laneW = 800, DPR = 1;
function layout() {
  DPR = Math.max(1, Math.min(3, devicePixelRatio || 1));
  const rows = $('rows');
  laneW = Math.max(10, rows.clientWidth - lanes.offsetLeft);
  const contentH = S.doc.tracks.length * (ROWH + 1);
  const h = Math.max(rows.clientHeight, contentH + 90);
  $('rowsInner').style.height = h + 'px';
  for (const [c, w, hh] of [[lanes, laneW, h], [ruler, ruler.clientWidth, 28]]) {
    if (c.width !== Math.round(w * DPR) || c.height !== Math.round(hh * DPR)) { c.width = Math.round(w * DPR); c.height = Math.round(hh * DPR); }
    c.style.width = w + 'px'; c.style.height = hh + 'px';
  }
}
addEventListener('resize', () => { layout(); drawAll(); });

function drawAll() { drawRuler(); drawLanes(); drawScroller(); drawClock(); }

function drawRuler() {
  const g = ruler.getContext('2d'), W = ruler.width / DPR, H = 28;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.fillStyle = '#1b1c22'; g.fillRect(0, 0, W, H);
  const steps = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const step = steps.find(s => s * S.pps >= 70) || 600, minor = step / 5;
  g.font = '10px ui-monospace, Menlo, monospace'; g.textBaseline = 'middle';
  let i = Math.floor(S.scrollX / minor);
  const tEnd = S.scrollX + W / S.pps;
  for (; i * minor <= tEnd; i++) {
    const t = i * minor, x = Math.round((t - S.scrollX) * S.pps) + 0.5, major = i % 5 === 0;
    g.fillStyle = major ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.15)';
    g.fillRect(x - 0.5, H - (major ? 10 : 5), 1, major ? 10 : 5);
    if (major) {
      const tr = Math.round(t * 100) / 100;
      const label = step < 1 ? `${Math.floor(tr / 60)}:${(tr % 60).toFixed(2).padStart(5, '0')}` : fmtTime(Math.round(tr), false);
      g.fillStyle = 'rgba(255,255,255,.55)'; g.fillText(label, x + 4, 9);
    }
  }
  const px = (Audio.position() - S.scrollX) * S.pps;
  if (px >= -6 && px <= W + 6) {
    g.fillStyle = Rec.active ? '#ff454d' : '#fff';
    g.beginPath(); g.moveTo(px - 6, H - 9); g.lineTo(px + 6, H - 9); g.lineTo(px, H - 1); g.fill();
  }
}

function rr(g, x, y, w, h, r) {
  w = Math.max(0, w); h = Math.max(0, h);
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

let drag = null;   // current pointer interaction on the lanes
function drawLanes() {
  const g = lanes.getContext('2d'), W = laneW, H = lanes.height / DPR, pps = S.pps;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, W, H);
  const tracks = S.doc.tracks, rowStep = ROWH + 1;
  // rows + grid
  tracks.forEach((t, i) => {
    if (S.selTrack === t.id) { g.fillStyle = 'rgba(255,255,255,.025)'; g.fillRect(0, i * rowStep, W, ROWH); }
    g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, i * rowStep + ROWH, W, 1);
  });
  const beat = 60 / S.doc.bpm, bpx = beat * pps;
  if (bpx > 3) {
    for (let b = Math.floor(S.scrollX / beat); b * beat <= S.scrollX + W / pps; b++) {
      const bar = b % 4 === 0; if (!bar && bpx < 14) continue;
      g.fillStyle = bar ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.03)';
      g.fillRect(Math.round((b * beat - S.scrollX) * pps), 0, 1, H);
    }
  }
  if (drag && drag.drop) { g.fillStyle = 'rgba(107,148,255,.1)'; g.fillRect(0, drag.drop * rowStep, W, ROWH); }
  // clips (dragged one last)
  const list = [];
  tracks.forEach((t, i) => t.clips.forEach(c => list.push([t, i, c])));
  list.sort((a, b) => (drag && drag.c === a[2] ? 1 : 0) - (drag && drag.c === b[2] ? 1 : 0) || (a[2].id === S.sel) - (b[2].id === S.sel));
  for (const [t, i, c] of list) drawClip(g, t, i, c, W);
  // live recording
  if (Rec.active && S.recTrack) {
    const i = tracks.findIndex(t => t.id === S.recTrack);
    if (i >= 0 && Rec.firstPos !== null) {
      const len = Rec.peaks.length * BIN / SR, x = (Rec.firstPos - S.scrollX) * pps, w = len * pps;
      const y = i * rowStep + 5, h = ROWH - 10;
      const x0 = Math.max(x, -4), x1 = Math.min(x + w, W + 4);
      if (x1 > x0) {
        rr(g, x0, y, x1 - x0, h, 6); g.fillStyle = 'rgba(255,69,77,.14)'; g.fill(); g.strokeStyle = 'rgba(255,69,77,.7)'; g.stroke();
        g.fillStyle = 'rgba(255,69,77,.9)';
        const bpp = SR / BIN / pps, mid = y + h / 2;
        for (let px = 0; px < x1 - x0; px++) {
          const t0 = (x0 - x + px) * bpp, b0 = Math.floor(t0), b1 = Math.max(b0 + 1, Math.floor(t0 + bpp));
          let m = 0; for (let b = b0; b < Math.min(b1, Rec.peaks.length); b++) m = Math.max(m, Rec.peaks[b]);
          const a = Math.min(1, m) * (h / 2 - 4);
          g.fillRect(x0 + px, mid - a, 1, Math.max(1, a * 2));
        }
        g.font = 'bold 10px -apple-system, sans-serif'; g.fillText('● REC', x0 + 6, y + 13);
      }
    }
  }
  // playhead
  const px = (Audio.position() - S.scrollX) * pps;
  if (px >= 0 && px <= W) { g.fillStyle = Rec.active ? '#ff454d' : '#fff'; g.fillRect(Math.round(px) - 0.75, 0, 1.5, H); }
}

function clipGeom(c, i, dx = 0, dy = 0) {
  return { x: (c.start - S.scrollX) * S.pps + dx, w: Math.max(2, c.length * S.pps), y: i * (ROWH + 1) + 5 + dy, h: ROWH - 10 };
}

function drawClip(g, t, i, c, W) {
  let dx = 0, dy = 0;
  if (drag && drag.c === c && drag.mode === 'move' && drag.moved) { dx = (drag.newStart - c.start) * S.pps; dy = drag.dTrack * (ROWH + 1); }
  const { x, w, y, h } = clipGeom(c, i, dx, dy);
  const x0 = Math.max(x, -8), x1 = Math.min(x + w, W + 8);
  if (x1 <= x0) return;
  const col = PALETTE[t.color], sel = S.sel === c.id, src = S.sources.get(c.sourceId);
  g.save();
  if (dx || dy) { g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 12; g.shadowOffsetY = 3; }
  rr(g, x0, y, x1 - x0, h, 6);
  g.fillStyle = col + (sel ? '52' : '33'); g.fill();
  g.restore();
  g.save(); rr(g, x0, y, x1 - x0, h, 6); g.clip();
  // waveform
  if (src) {
    g.fillStyle = col + 'f2';
    const mid = y + h / 2, half = h / 2 - 3;
    for (let px = Math.floor(x0); px < x1; px++) {
      const rel = (px - x) / S.pps; if (rel < 0 || rel > c.length) continue;
      const t0 = c.offset + rel;
      let m = src.peak(t0, t0 + 1 / S.pps) * c.gain;
      if (c.fadeIn > 0 && rel < c.fadeIn) m *= rel / c.fadeIn;
      const rem = c.length - rel; if (c.fadeOut > 0 && rem < c.fadeOut) m *= Math.max(0, rem) / c.fadeOut;
      const a = Math.min(1, m) * half;
      g.fillRect(px, mid - a, 1, Math.max(0.6, a * 2));
    }
  }
  // fades
  const fi = c.fadeIn * S.pps, fo = c.fadeOut * S.pps;
  g.fillStyle = 'rgba(0,0,0,.35)'; g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1;
  if (fi > 0.5) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + fi, y); g.lineTo(x, y + h); g.fill(); g.beginPath(); g.moveTo(x, y + h); g.lineTo(x + fi, y); g.stroke(); }
  if (fo > 0.5) { const e = x + w; g.beginPath(); g.moveTo(e - fo, y); g.lineTo(e, y); g.lineTo(e, y + h); g.fill(); g.beginPath(); g.moveTo(e - fo, y); g.lineTo(e, y + h); g.stroke(); }
  // name
  g.font = '600 10.5px -apple-system, BlinkMacSystemFont, sans-serif';
  const lx = Math.max(x0, x) + 4, tw = g.measureText(c.name).width;
  if (x1 - lx > 16) {
    g.fillStyle = 'rgba(0,0,0,.25)'; rr(g, lx, y + 4, Math.min(tw + 12, x1 - lx - 4), 18, 4); g.fill();
    g.fillStyle = 'rgba(255,255,255,.92)'; g.fillText(c.name, lx + 6, y + 16.5);
  }
  g.restore();
  rr(g, x0 + 0.5, y + 0.5, x1 - x0 - 1, h - 1, 6);
  g.strokeStyle = sel ? '#fff' : col + 'cc'; g.lineWidth = sel ? 2 : 1; g.stroke(); g.lineWidth = 1;
  if (sel) { // fade knobs
    g.fillStyle = '#fff';
    for (const kx of [x + fi + 6, x + w - fo - 6]) if (kx > x0 && kx < x1) { g.beginPath(); g.arc(kx, y + 6.5, 4.5, 0, 7); g.fill(); }
  }
}

function drawScroller() {
  const visible = laneW / S.pps, total = Math.max(endTime(S.doc) + visible * 0.5, visible, S.scrollX + visible);
  const w = $('hscroll').clientWidth, tw = Math.max(30, w * visible / total);
  const tx = (w - tw) * S.scrollX / Math.max(1e-4, total - visible);
  const th = $('thumb'); th.style.width = tw + 'px'; th.style.left = clamp(tx, 0, w - tw) + 'px';
  drawScroller.total = total; drawScroller.tw = tw;
}

function drawClock() {
  const t = Audio.position();
  $('time').textContent = fmtTime(t);
  const b = Math.floor(Math.max(0, t) / (60 / S.doc.bpm));
  $('bars').textContent = `Bar ${Math.floor(b / 4) + 1} · Beat ${b % 4 + 1}`;
}

// ───────────────────────── lane interaction ─────────────────────────
function hit(x, y) {
  const i = Math.floor(y / (ROWH + 1)), t = S.doc.tracks[i];
  if (!t) return { i, t: null };
  // topmost first: selected clip, then later clips
  const cs = [...t.clips].sort((a, b) => (a.id === S.sel) - (b.id === S.sel)).reverse();
  for (const c of cs) {
    const gm = clipGeom(c, i);
    if (x >= gm.x - 3 && x <= gm.x + gm.w + 3 && y >= gm.y && y <= gm.y + gm.h) {
      const edge = Math.min(8, gm.w / 4);
      let part = 'move';
      if (S.sel === c.id && y < gm.y + 14) {
        if (Math.abs(x - (gm.x + c.fadeIn * S.pps + 6)) < 8) part = 'fadeIn';
        else if (Math.abs(x - (gm.x + gm.w - c.fadeOut * S.pps - 6)) < 8) part = 'fadeOut';
      }
      if (part === 'move') { if (x < gm.x + edge) part = 'left'; else if (x > gm.x + gm.w - edge) part = 'right'; }
      return { i, t, c, part };
    }
  }
  return { i, t };
}
function lanePt(e) { const r = lanes.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

lanes.addEventListener('pointerdown', e => {
  if (e.button === 2) return;
  hideMenu();
  const p = lanePt(e), h = hit(p.x, p.y);
  lanes.setPointerCapture(e.pointerId);
  if (h.c) {
    S.sel = h.c.id; S.selTrack = h.t.id;
    drag = { mode: h.part, c: h.c, t: h.t, i: h.i, x0: p.x, y0: p.y, orig: { ...h.c }, moved: false, newStart: h.c.start, dTrack: 0, pushed: false };
    renderHeads(); renderInspector(); drawLanes();
  } else {
    drag = { mode: 'empty', x0: p.x, y0: p.y, sx: S.scrollX, moved: false, t: h.t };
  }
});
lanes.addEventListener('pointermove', e => {
  const p = lanePt(e);
  if (!drag) {
    const h = hit(p.x, p.y);
    lanes.style.cursor = h.c ? (h.part === 'left' || h.part === 'right' ? 'ew-resize' : h.part.startsWith('fade') ? 'col-resize' : 'grab') : 'default';
    return;
  }
  const dx = p.x - drag.x0, dy = p.y - drag.y0;
  if (!drag.moved && Math.hypot(dx, dy) < 3) return;
  drag.moved = true;
  const d = dx / S.pps, c = drag.c, o = drag.orig;
  const once = () => { if (!drag.pushed) { pushUndo(); drag.pushed = true; } };
  switch (drag.mode) {
    case 'empty': if (e.pointerType !== 'mouse') { S.scrollX = Math.max(0, drag.sx - d); drawAll(); } break;
    case 'move':
      drag.newStart = snapTime(Math.max(0, o.start + d));
      drag.dTrack = clamp(Math.round(dy / (ROWH + 1)), -drag.i, S.doc.tracks.length - 1 - drag.i);
      lanes.style.cursor = 'grabbing'; drawLanes(); break;
    case 'left': once(); trimLeft(c, o, snapTime(o.start + d)); drawLanes(); break;
    case 'right': once(); trimRight(c, o, snapTime(o.start + o.length + d)); drawLanes(); break;
    case 'fadeIn': once(); c.fadeIn = clamp(o.fadeIn + d, 0, c.length - c.fadeOut); drawLanes(); break;
    case 'fadeOut': once(); c.fadeOut = clamp(o.fadeOut - d, 0, c.length - c.fadeIn); drawLanes(); break;
  }
});
function endDrag(e) {
  if (!drag) return;
  const dd = drag; drag = null;
  const p = lanePt(e);
  if (dd.mode === 'empty') {
    if (!dd.moved) {
      S.sel = null; if (dd.t) S.selTrack = dd.t.id;
      seek(S.scrollX + p.x / S.pps); renderHeads(); renderInspector();
    }
  } else if (dd.mode === 'move') {
    if (dd.moved && (Math.abs(dd.newStart - dd.c.start) > 1e-4 || dd.dTrack)) moveClip(dd.c.id, dd.newStart, dd.dTrack);
    else drawLanes();
  } else if (dd.pushed) changed(true);
  lanes.style.cursor = 'default';
}
lanes.addEventListener('pointerup', endDrag);
lanes.addEventListener('pointercancel', endDrag);
lanes.addEventListener('dblclick', e => { const p = lanePt(e), h = hit(p.x, p.y); if (h.c) seek(h.c.start); });
lanes.addEventListener('contextmenu', e => {
  e.preventDefault();
  const p = lanePt(e), h = hit(p.x, p.y);
  if (!h.c) return;
  S.sel = h.c.id; renderInspector(); drawLanes();
  const id = h.c.id;
  showMenu(e.clientX, e.clientY, [
    { label: 'Split at Playhead', key: 'S', fn: () => split(id, Audio.position()) },
    { label: 'Duplicate', key: '⌘D', fn: () => duplicate(id) },
    { label: 'Reverse', fn: () => reverse(id) },
    { label: 'Normalize (make loud)', fn: () => normalize(id) },
    { label: 'Remove Fades', fn: () => { pushUndo(); h.c.fadeIn = 0; h.c.fadeOut = 0; changed(); } },
    '-', { label: 'Delete', key: '⌫', fn: () => delClip(id) }]);
});

function zoomAt(f, x) {
  if (x == null) x = clamp((Audio.position() - S.scrollX) * S.pps, 0, laneW);
  const t = S.scrollX + x / S.pps;
  S.pps = clamp(S.pps * f, MINPPS, MAXPPS);
  S.scrollX = Math.max(0, t - x / S.pps);
  renderTransport(); drawAll();
}
for (const el of [lanes, ruler]) el.addEventListener('wheel', e => {
  const k = e.deltaMode === 1 ? 16 : 1, dx = e.deltaX * k, dy = e.deltaY * k;
  if (e.ctrlKey || e.metaKey || e.altKey) { e.preventDefault(); zoomAt(Math.exp(-dy * 0.01), e.clientX - el.getBoundingClientRect().left); return; }
  if (e.shiftKey || Math.abs(dx) > Math.abs(dy)) { e.preventDefault(); S.scrollX = Math.max(0, S.scrollX + (dx || dy) / S.pps); drawAll(); }
}, { passive: false });

ruler.addEventListener('pointerdown', e => {
  ruler.setPointerCapture(e.pointerId);
  const go = ev => seek(S.scrollX + (ev.clientX - ruler.getBoundingClientRect().left) / S.pps);
  go(e); ruler.onpointermove = go;
  ruler.onpointerup = () => { ruler.onpointermove = null; };
});
$('hscroll').addEventListener('pointerdown', e => {
  const el = $('hscroll'); el.setPointerCapture(e.pointerId);
  const x0 = e.clientX, s0 = S.scrollX;
  el.onpointermove = ev => {
    const visible = laneW / S.pps, total = drawScroller.total, w = el.clientWidth - drawScroller.tw;
    S.scrollX = clamp(s0 + (ev.clientX - x0) * (total - visible) / Math.max(1, w), 0, Math.max(0, total - visible));
    drawAll();
  };
  el.onpointerup = () => { el.onpointermove = null; };
});

// files dropped on the timeline
$('rows').addEventListener('dragover', e => { e.preventDefault(); });
$('rows').addEventListener('drop', e => {
  e.preventDefault();
  const files = [...(e.dataTransfer.files || [])]; if (!files.length) return;
  const p = lanePt(e), i = Math.floor(p.y / (ROWH + 1)), t = S.doc.tracks[i];
  importFiles(files, t ? t.id : null, snapTime(Math.max(0, S.scrollX + Math.max(0, p.x) / S.pps)));
});

// ───────────────────────── controls ─────────────────────────
$('playBtn').onclick = () => togglePlay();
$('recBtn').onclick = () => toggleRecord();
$('homeBtn').onclick = () => { seek(0); S.scrollX = 0; drawAll(); };
$('sideBtn').onclick = () => { $('side').classList.toggle('closed'); layout(); drawAll(); };
$('metroBtn').onclick = () => { S.metro = !S.metro; renderTransport(); };
$('countBtn').onclick = () => { S.countIn = !S.countIn; renderTransport(); };
$('snapBtn').onclick = () => { S.snap = !S.snap; renderTransport(); };
$('bpm').onchange = () => { const v = clamp(Math.round(+$('bpm').value || 120), 30, 300); $('bpm').value = v; if (v !== S.doc.bpm) { pushUndo(); S.doc.bpm = v; changed(true); } };
$('bpm').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') $('bpm').blur(); };
$('zoom').oninput = () => {
  const z = +$('zoom').value / 1000;
  zoomAt(Math.exp(Math.log(MINPPS) + z * (Math.log(MAXPPS) - Math.log(MINPPS))) / S.pps);
};
$('importBtn').onclick = () => $('fileIn').click();
$('fileIn').onchange = () => { importFiles([...$('fileIn').files]); $('fileIn').value = ''; };
$('exportBtn').onclick = () => exportMix();
$('addTrack').onclick = () => addTrack();
$('newProj').onclick = () => newProject();
$('aboutLink').onclick = e => {
  e.preventDefault();
  modal(`<h3>Overlay</h3><p>Record sounds in layers that play over each other, then edit them. Projects are saved in this browser. Export makes a WAV of the whole mix.</p>
  <table><tr><td>Space</td><td>Play / pause</td></tr><tr><td>R</td><td>Record / stop. Records a new layer, or into the lane whose ● is on</td></tr><tr><td>S</td><td>Split clip at playhead</td></tr>
  <tr><td>⌫</td><td>Delete clip</td></tr><tr><td>⌘Z / ⇧⌘Z</td><td>Undo / redo</td></tr><tr><td>⌘D</td><td>Duplicate clip</td></tr>
  <tr><td>Return</td><td>Go to start</td></tr><tr><td>← →</td><td>Move playhead (Shift = 5 s)</td></tr><tr><td>+ / −, ⌘ scroll, pinch</td><td>Zoom</td></tr></table>`, [['Close']]);
};

addEventListener('keydown', e => {
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' && a.type !== 'range' || a.isContentEditable)) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); if (S.sel) duplicate(S.sel); return; }
  if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); if (S.sel) split(S.sel, Audio.position()); return; }
  if (mod || e.altKey) return;
  switch (e.key) {
    case ' ': e.preventDefault(); togglePlay(); break;
    case 'Enter': case 'Home': seek(0); S.scrollX = 0; drawAll(); break;
    case 'Backspace': case 'Delete': if (S.sel) { e.preventDefault(); delClip(S.sel); } break;
    case 'ArrowLeft': e.preventDefault(); seek(Audio.position() - (e.shiftKey ? 5 : 1)); break;
    case 'ArrowRight': e.preventDefault(); seek(Audio.position() + (e.shiftKey ? 5 : 1)); break;
    case 'Escape': S.sel = null; renderInspector(); drawLanes(); hideMenu(); break;
    case 'r': case 'R': toggleRecord(); break;
    case 's': case 'S': if (S.sel) split(S.sel, Audio.position()); else toast('Select a clip to split.'); break;
    case 'm': case 'M': { const t = trackById(S.selTrack); if (t) { pushUndo(); t.mute = !t.mute; changed(false); } break; }
    case '=': case '+': zoomAt(1.4); break;
    case '-': zoomAt(1 / 1.4); break;
  }
});

// ───────────────────────── frame loop ─────────────────────────
let lastPlaying = false;
function frame() {
  requestAnimationFrame(frame);
  if (Audio.playing) {
    const pos = Audio.position();
    if (!Rec.active && pos > endTime(S.doc) + 0.5) { Audio.stop(); }
    const visible = laneW / S.pps;
    if (Audio.playing && (pos > S.scrollX + visible * 0.92 || pos < S.scrollX - 0.01) && pos >= 0) S.scrollX = Math.max(0, pos - visible * 0.08);
    drawAll();
    if (Rec.active) { $('meter').firstElementChild.style.width = Math.min(100, Math.sqrt(Rec.level) * 100) + '%'; Rec.level *= 0.8; }
  }
  if (lastPlaying !== Audio.playing) { lastPlaying = Audio.playing; renderTransport(); drawAll(); }
}

// ───────────────────────── demo (for screenshots: ?demo) ─────────────────────────
function demo() {
  const tone = (secs, f) => { const n = Math.floor(secs * SR), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i / SR); return o; };
  const drums = tone(8, t => { const b = t % 0.5, hb = t % 0.25; return Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-b * 30)) * b) * Math.exp(-b * 9) * 0.9 + (Math.random() * 2 - 1) * Math.exp(-hb * 60) * 0.25; });
  const bass = tone(8, t => { const f = [55, 55, 65.4, 49][Math.floor(t / 2) % 4], b = t % 0.5; return Math.sin(2 * Math.PI * f * t) * (0.35 + 0.25 * Math.exp(-b * 6)) * 0.8; });
  const voice = tone(6, t => { const f = 330 * (1 + 0.01 * Math.sin(2 * Math.PI * 5 * t)), env = Math.abs(Math.sin(Math.PI * t / 1.5)) * (0.4 + 0.3 * Math.sin(t * 1.7)); return (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t)) * env * 0.7; });
  const guitar = tone(4, t => { const b = t % 1; return (Math.sin(2 * Math.PI * 196 * t) + 0.5 * Math.sin(2 * Math.PI * 247 * t) + 0.4 * Math.sin(2 * Math.PI * 294 * t)) * Math.exp(-b * 2.5) * 0.45; });
  const d = newDoc('Late Night Jam');
  const add = (name, ch, color, starts, vol = 0.9) => {
    const s = new Source(uid(), [ch]); S.sources.set(s.id, s);
    d.tracks.push({ id: uid(), name, color, volume: vol, pan: 0, mute: false, solo: false,
      clips: starts.map(([st, off, len], k) => ({ id: uid(), sourceId: s.id, name: k ? `${name} ${k + 1}` : name, start: st, offset: off, length: len, gain: 1, fadeIn: 0.01, fadeOut: 0.3 })) });
  };
  add('Beat', drums, 0, [[0, 0, 8], [8, 0, 8]]);
  add('Bass line', bass, 4, [[2, 0, 8], [10, 2, 6]], 0.8);
  add('Vocal take', voice, 6, [[4, 0, 6], [11.5, 1, 4.5]]);
  add('Guitar', guitar, 2, [[6, 0, 4]], 0.7);
  S.doc = d; S.projects = [{ id: d.id, name: d.name }, { id: uid(), name: 'Bedroom Demo' }, { id: uid(), name: 'Podcast Intro' }];
  S.sel = d.tracks[2].clips[0].id; S.selTrack = d.tracks[2].id; Audio.pos = 7.25;
}

// ───────────────────────── start ─────────────────────────
async function boot() {
  await DB.open();
  if (Q.has('demo')) demo();
  else {
    S.projects = (await DB.allProjects()).sort((a, b) => (b.modified || 0) - (a.modified || 0)).map(p => ({ id: p.id, name: p.name, modified: p.modified }));
    if (S.projects.length) {
      const d = await DB.getProject(S.projects[0].id);
      await loadSources(d); S.doc = d;
    } else {
      S.doc = newDoc('My First Overlay');
      S.projects = [{ id: S.doc.id, name: S.doc.name, modified: S.doc.modified }];
      DB.putProject(S.doc);
    }
    cleanAudio();
  }
  $('bpm').value = S.doc.bpm;
  if (innerWidth < 760) $('side').classList.add('closed');
  renderProjects(); renderAll();
  requestAnimationFrame(frame);
  window.__ov = { S, Audio, Rec, carve, toggleArm, split, duplicate, delClip, reverse, moveClip, trimLeft, trimRight, renderMix, endTime, undo, redo, changed, Source, importFiles };
}
addEventListener('beforeunload', () => { if (Rec.active) Rec.stop(); clearTimeout(saveT); if (S.doc) saveDoc(); });
boot();
