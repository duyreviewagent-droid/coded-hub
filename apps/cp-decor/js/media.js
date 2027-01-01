// Media: the audio context, imported files (kept in IndexedDB so a project survives a reload), demo scenes,
// built-in music, thumbnails and waveforms. Port of MediaCache / MusicLibrary / AssetCache.
import { LIBRARY } from './model.js';
import { DECOR_SYNTH } from './synth.js';
import { SCENES, SCENE_W, SCENE_H, SCENE_DUR, drawScene, sceneFrameTime } from './scenes.js';

// MARK: audio context (must start inside a user gesture on iOS)

export const audio = { ctx: null, master: null };
export function unlockAudio() {
  if (audio.ctx) { if (audio.ctx.state !== 'running') audio.ctx.resume().catch(() => {}); return audio.ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  const ctx = new AC({ latencyHint: 'interactive' });
  try {
    const b = ctx.createBuffer(1, 1, ctx.sampleRate);
    const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
  } catch (e) {}
  ctx.resume().catch(() => {});
  audio.ctx = ctx;
  audio.master = ctx.createGain();
  audio.master.connect(ctx.destination);
  for (const f of onAudio) f(ctx);
  return ctx;
}
const onAudio = [];
export function whenAudio(f) { if (audio.ctx) f(audio.ctx); else onAudio.push(f); }

// MARK: IndexedDB file store

let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res) => {
    try {
      const r = indexedDB.open('decor-media', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
  return dbp;
}
async function idb(mode, f) {
  const d = await db();
  if (!d) return null;
  return new Promise(res => {
    try {
      const tx = d.transaction('files', mode);
      const req = f(tx.objectStore('files'));
      tx.oncomplete = () => res(req ? req.result : true);
      tx.onerror = () => res(null);
      tx.onabort = () => res(null);
    } catch (e) { res(null); }
  });
}
const idbPut = (id, v) => idb('readwrite', s => s.put(v, id));
const idbGet = id => idb('readonly', s => s.get(id));
export const idbDelete = id => idb('readwrite', s => s.delete(id));
export const idbClear = () => idb('readwrite', s => s.clear());

// MARK: registry

const files = new Map();   // 'idb:x' → { url, name, isAudio, duration, w, h, buffer? }
const lib = new Map();     // id → { l, r, sr, duration, buffer? }
const libPending = new Map();
let changeCb = () => {};
export function onMediaChange(f) { changeCb = f; }
let bumpT = 0;
function changed() {
  if (bumpT) return;
  bumpT = setTimeout(() => { bumpT = 0; changeCb(); }, 100);
}

export const isDemo = p => p.startsWith('demo:');
export const demoIndex = p => +p.slice(5);
export const isLib = p => p.startsWith('lib:');

export function available(path) {
  if (isDemo(path)) return demoIndex(path) >= 0 && demoIndex(path) < SCENES.length;
  if (isLib(path)) return LIBRARY.some(t => 'lib:' + t.id === path);
  return files.has(path);
}

function probeVideo(url) {
  return new Promise(res => {
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true; v.playsInline = true;
    let done = false;
    const fin = r => { if (done) return; done = true; v.removeAttribute('src'); try { v.load(); } catch (e) {} res(r); };
    v.onloadedmetadata = () => fin({ duration: isFinite(v.duration) ? v.duration : 0, w: v.videoWidth, h: v.videoHeight });
    v.onerror = () => fin(null);
    setTimeout(() => fin(null), 8000);
    v.src = url;
  });
}

async function decodeAudio(blob) {
  const ctx = audio.ctx || unlockAudio();
  if (!ctx) return null;
  try {
    const ab = await blob.arrayBuffer();
    return await new Promise((res, rej) => {
      const p = ctx.decodeAudioData(ab, res, rej);
      if (p && p.then) p.then(res, rej);
    });
  } catch (e) { return null; }
}

/** Bring one File in. Returns { path, name, duration, isAudio } or null. */
export async function importFile(file, idOverride) {
  const id = idOverride || ('idb:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
  const name = (file.name || 'Media').replace(/\.[^.]+$/, '');
  const url = URL.createObjectURL(file);
  const type = file.type || '';
  let info = null;
  if (!type.startsWith('audio/')) {
    const v = await probeVideo(url);
    if (v && v.w > 0 && v.duration > 0) info = { url, name, isAudio: false, duration: v.duration, w: v.w, h: v.h };
  }
  if (!info) {
    const buf = await decodeAudio(file);
    if (buf && buf.duration > 0) {
      info = { url, name, isAudio: true, duration: buf.duration, buffer: buf };
      info.wave = peaksOf([buf.getChannelData(0)], buf.sampleRate);
    }
  }
  if (!info) { URL.revokeObjectURL(url); return null; }
  files.set(id, info);
  if (!idOverride) idbPut(id, { name: file.name || name, type, blob: file });
  changed();
  return { path: id, name, duration: info.duration, isAudio: info.isAudio };
}

/** Re-open files a saved project points at. */
export async function restoreFiles(paths) {
  for (const p of paths) {
    if (files.has(p) || !p.startsWith('idb:')) continue;
    const rec = await idbGet(p);
    if (!rec || !rec.blob) continue;
    const f = rec.blob instanceof File ? rec.blob : new File([rec.blob], rec.name || 'Media', { type: rec.type || rec.blob.type });
    await importFile(f, p);
  }
}
export function forgetFile(path) {
  const f = files.get(path);
  if (!f) return;
  files.delete(path);
  URL.revokeObjectURL(f.url);
  idbDelete(path);
}

export function fileInfo(path) { return files.get(path) || null; }

export function mediaDuration(path) {
  if (isDemo(path)) return SCENE_DUR;
  if (isLib(path)) { const t = lib.get(path.slice(4)); return t ? t.duration : 0; }
  const f = files.get(path);
  return f ? f.duration : 0;
}

// MARK: built-in music

let workerOK = true;
function synthInWorker(id, bpm) {
  return new Promise((res, rej) => {
    if (!workerOK || typeof Worker === 'undefined') return rej(new Error('no worker'));
    let w;
    try {
      const src = `${DECOR_SYNTH.toString()}\nonmessage = e => { const r = DECOR_SYNTH(e.data.id, e.data.bpm); postMessage(r, [r.l.buffer, r.r.buffer]); };`;
      w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    } catch (e) { workerOK = false; return rej(e); }
    const to = setTimeout(() => { w.terminate(); rej(new Error('timeout')); }, 30000);
    w.onmessage = e => { clearTimeout(to); w.terminate(); res(e.data); };
    w.onerror = e => { clearTimeout(to); w.terminate(); workerOK = false; rej(e); };
    w.postMessage({ id, bpm });
  });
}

/** Makes the track if it isn't there yet. Resolves to { duration }. */
export function ensureLibrary(id) {
  if (lib.has(id)) return Promise.resolve(lib.get(id));
  if (libPending.has(id)) return libPending.get(id);
  const t = LIBRARY.find(x => x.id === id);
  if (!t) return Promise.resolve(null);
  const p = synthInWorker(id, t.bpm).catch(() => new Promise(r => setTimeout(() => r(DECOR_SYNTH(id, t.bpm)), 0))).then(r => {
    const e = { l: r.l, r: r.r, sr: r.sr, duration: r.l.length / r.sr, buffer: null };
    e.wave = peaksOf([r.l, r.r], r.sr);
    lib.set(id, e);
    libPending.delete(id);
    changed();
    return e;
  });
  libPending.set(id, p);
  return p;
}
export const libraryReady = id => lib.has(id);

/** An AudioBuffer for a music path (library or imported), or null. */
export function audioBuffer(path) {
  const ctx = audio.ctx;
  if (!ctx) return null;
  if (isLib(path)) {
    const e = lib.get(path.slice(4));
    if (!e) return null;
    if (!e.buffer) {
      const b = ctx.createBuffer(2, e.l.length, e.sr);
      b.copyToChannel ? (b.copyToChannel(e.l, 0), b.copyToChannel(e.r, 1)) : (b.getChannelData(0).set(e.l), b.getChannelData(1).set(e.r));
      e.buffer = b;
    }
    return e.buffer;
  }
  const f = files.get(path);
  return f && f.buffer ? f.buffer : null;
}

// MARK: waveforms (peak levels, 25 per second)

function peaksOf(chans, sr) {
  const hop = Math.max(1, Math.floor(sr / 25));
  const n = chans[0].length, out = new Float32Array(Math.ceil(n / hop));
  for (let k = 0, i = 0; i < n; i += hop, k++) {
    let pk = 0;
    const e = Math.min(n, i + hop);
    for (const ch of chans) for (let j = i; j < e; j += 4) { const v = Math.abs(ch[j]); if (v > pk) pk = v; }
    out[k] = pk;
  }
  return out;
}
export function wave(path) {
  if (isLib(path)) { const e = lib.get(path.slice(4)); return e ? e.wave : null; }
  const f = files.get(path);
  return f ? f.wave || null : null;
}

// MARK: thumbnails (quantized to 1/4 s, generated lazily)

const thumbs = new Map();
const grabbers = new Map();
export const THUMB_W = 160;

function demoThumb(n, t) {
  const k = THUMB_W / SCENE_W;
  const cv = document.createElement('canvas');
  cv.width = THUMB_W; cv.height = Math.round(SCENE_H * k);
  drawScene(n, cv.getContext('2d'), sceneFrameTime(t), k);
  return cv;
}

/** Thumbnail canvas of `path` at source second t, or a nearby one while it's being made, or null. */
export function thumb(path, t) {
  const q = Math.round(Math.max(0, t) * 4) / 4;
  const key = path + '@' + q;
  const hit = thumbs.get(key);
  if (hit) return hit;
  if (isDemo(path)) {
    const cv = demoThumb(demoIndex(path), q);
    thumbs.set(key, cv);
    return cv;
  }
  const f = files.get(path);
  if (!f || f.isAudio) return null;
  if (!thumbs.has(key)) {
    thumbs.set(key, null);
    grab(path, q, THUMB_W).then(cv => { if (cv) { thumbs.set(key, cv); changed(); } else thumbs.delete(key); });
  }
  for (let d = 0.25; d <= 3; d += 0.25) {
    const n = thumbs.get(path + '@' + (q - d)) || thumbs.get(path + '@' + (q + d));
    if (n) return n;
  }
  return null;
}

/** Exact frame of an imported video (async seek on a hidden element), as a canvas maxW wide. */
export function grab(path, t, maxW) {
  const f = files.get(path);
  if (!f || f.isAudio) return Promise.resolve(null);
  let g = grabbers.get(path);
  if (!g) {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.src = f.url;
    g = { v, chain: Promise.resolve() };
    grabbers.set(path, g);
  }
  const job = g.chain.then(() => new Promise(res => {
    const v = g.v;
    const draw = () => {
      try {
        const w = Math.min(maxW, v.videoWidth || maxW), h = Math.max(1, Math.round(w * (v.videoHeight || 9) / (v.videoWidth || 16)));
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(v, 0, 0, w, h);
        res(cv);
      } catch (e) { res(null); }
    };
    let done = false;
    const fin = ok => { if (done) return; done = true; v.removeEventListener('seeked', on); ok ? draw() : res(null); };
    const on = () => fin(true);
    const go = () => {
      v.addEventListener('seeked', on);
      const target = Math.min(Math.max(0, t), Math.max(0, (v.duration || f.duration) - 0.05));
      if (Math.abs(v.currentTime - target) < 0.001 && v.readyState >= 2) fin(true);
      else v.currentTime = target;
      setTimeout(() => fin(v.readyState >= 2), 3000);
    };
    if (v.readyState >= 1) go(); else { v.addEventListener('loadedmetadata', go, { once: true }); setTimeout(() => fin(false), 5000); }
  }));
  g.chain = job.catch(() => null);
  return job;
}

// MARK: live sources for the preview (one canvas / video element per slot)

const demoCanvases = new Map();
/** A drawable for a demo scene at source time t in slot `slot`. */
export function demoSource(path, t, slot) {
  let s = demoCanvases.get(slot);
  if (!s) {
    const cv = document.createElement('canvas');
    cv.width = SCENE_W; cv.height = SCENE_H;
    s = { cv, c: cv.getContext('2d'), key: null };
    demoCanvases.set(slot, s);
  }
  const n = demoIndex(path), ft = sceneFrameTime(t);
  const key = path + '@' + ft.toFixed(4);
  if (s.key !== key) { drawScene(n, s.c, ft); s.key = key; }
  return { img: s.cv, w: SCENE_W, h: SCENE_H, key: slot + ':' + key };
}

const videos = new Map(); // `${path}#${slot}` → { v, gain }
export function videoEl(path, slot) {
  const k = path + '#' + slot;
  let e = videos.get(k);
  if (e) return e;
  const f = files.get(path);
  if (!f || f.isAudio) return null;
  const v = document.createElement('video');
  v.playsInline = true; v.preload = 'auto'; v.setAttribute('playsinline', '');
  v.src = f.url;
  e = { v, gain: null, path, slot };
  const hook = ctx => {
    try {
      const src = ctx.createMediaElementSource(v);
      e.gain = ctx.createGain();
      e.gain.gain.value = 0;
      src.connect(e.gain).connect(audio.master);
    } catch (err) { e.gain = null; }
  };
  whenAudio(hook);
  videos.set(k, e);
  return e;
}
export function allVideos() { return [...videos.values()]; }
export function dropVideosFor(path) {
  for (const [k, e] of videos) if (e.path === path) { try { e.v.pause(); e.v.removeAttribute('src'); e.v.load(); } catch (err) {} videos.delete(k); }
  const g = grabbers.get(path);
  if (g) { g.v.removeAttribute('src'); grabbers.delete(path); }
}

export { SCENES };
