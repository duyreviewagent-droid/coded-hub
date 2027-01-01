// Remix Studio for the web: same editor as the Mac app (Studio/Timeline/Panels/Video .swift), on WebAudio + canvas.
'use strict';

// MARK: - Little helpers

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
function uuid() {
  try { if (crypto.randomUUID) return crypto.randomUUID().toUpperCase(); } catch (e) {}
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const x = Array.from(b, v => v.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`.toUpperCase();
}
const _rc = Element.prototype.replaceChildren;
Element.prototype.replaceChildren = function (...k) { return _rc.apply(this, k.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false)); };
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const ICONS = {
  play: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M9.5 7.5v9l7-4.5z" fill="#000" fill-opacity=".85"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M8.6 7.5h2.4v9H8.6zM13 7.5h2.4v9H13z" fill="#000" fill-opacity=".85"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><rect x="8" y="8" width="8" height="8" rx="1.3" fill="#000" fill-opacity=".85"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M11 6.5h2v4.5h4.5v2H13v4.5h-2V13H6.5v-2H11z" fill="#000" fill-opacity=".85"/></svg>',
};
const icon = (name, color) => { const s = h('span', { html: ICONS[name], style: { color: color || 'currentColor', display: 'inline-flex' } }); return s; };
function timeString(t) {
  t = Math.max(0, t);
  return `${Math.floor(t / 60)}:${String(Math.floor(t) % 60).padStart(2, '0')}.${Math.floor((t * 10) % 10)}`;
}
function emojify(text) {
  if (!text.includes(':')) return text;
  return text.replace(/:([a-zA-Z0-9_+\-]+):/g, (m, code) => EMOJI_CODES[code.toLowerCase()] || m);
}
const segmenter = window.Intl && Intl.Segmenter ? new Intl.Segmenter('en', { granularity: 'grapheme' }) : null;
const graphemes = s => segmenter ? Array.from(segmenter.segment(s), x => x.segment)
  : (s.match(/\p{RI}\p{RI}|\p{Extended_Pictographic}(\p{EMod}|️|⃣)*(‍\p{Extended_Pictographic}(\p{EMod}|️)*)*|[#*0-9]️?⃣|./gsu) || []);
const LANE_COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff375f', '#40c8e0', '#ffd60a', '#5e5cf6', '#66d4cf'];
const laneColor = i => LANE_COLORS[((i % 8) + 8) % 8];
function rgba(hex, a) { const v = parseInt(hex.slice(1), 16); return `rgba(${v >> 16 & 255},${v >> 8 & 255},${v & 255},${a})`; }
const safeName = s => (s || 'sound').replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 40) || 'sound';

// MARK: - Model (Model.swift)

const TRANSITIONS = [['Cut', '✂'], ['Crossfade', '◐'], ['Fade to Black', '☾'], ['Slide', '⇠'], ['Zoom', '⊕'], ['Wipe', '◧']];
const TITLE_STYLES = ['Big & Bold', 'Meme', 'Subtitle', 'Neon', 'Comic'];
const TITLE_ANIMS = ['Fade', 'Pop', 'Slide Up', 'Zoom In', 'Shake'];
const TITLE_POS = ['Top', 'Middle', 'Bottom'];
const MAX_STILL = 120;
const W = 1920, H = 1080;

function newProject(name = 'My Remix') {
  return { id: uuid(), name, visuals: [], titles: [], audio: [], lanes: ['Music', 'Voice', 'SFX', 'Beats'].map(n => ({ id: uuid(), name: n, muted: false })), modified: Date.now() };
}
const clipDur = c => c.length / c.fx.speed + fxTail(c.fx);
const clipEnd = c => c.start + clipDur(c);
const titleEnd = t => t.start + t.duration;
function overlap(p, i) {
  const v = p.visuals;
  if (i + 1 >= v.length || v[i].transition === 'Cut') return 0;
  return Math.min(v[i].transitionLength, v[i].length / 2, v[i + 1].length / 2);
}
function visualStarts(p) { const out = []; let t = 0; p.visuals.forEach((v, i) => { out.push(t); t += v.length - overlap(p, i); }); return out; }
function visualEnd(p) { if (!p.visuals.length) return 0; const s = visualStarts(p); return s[s.length - 1] + p.visuals[p.visuals.length - 1].length; }
function projDuration(p) {
  let d = visualEnd(p);
  for (const t of p.titles) d = Math.max(d, titleEnd(t));
  for (const c of p.audio) d = Math.max(d, clipEnd(c));
  return d;
}
function normalizeProject(p) {
  p.visuals = p.visuals || []; p.titles = p.titles || []; p.audio = p.audio || []; p.lanes = p.lanes || [];
  for (const c of p.audio) c.fx = Object.assign(DEFAULT_FX(), c.fx || {});
  return p;
}

// MARK: - Storage (IndexedDB, falls back to memory)

const DB = (() => {
  let dbp = null; const mem = { projects: new Map(), media: new Map() };
  function open() {
    if (dbp) return dbp;
    dbp = new Promise(res => {
      try {
        const r = indexedDB.open('remix-studio', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'id' }); r.result.createObjectStore('media'); };
        r.onsuccess = () => res(r.result);
        r.onerror = () => res(null);
      } catch (e) { res(null); }
    });
    return dbp;
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function store(name, mode) { const db = await open(); return db ? db.transaction(name, mode).objectStore(name) : null; }
  return {
    async allProjects() { const s = await store('projects', 'readonly'); const list = s ? await req(s.getAll()) : [...mem.projects.values()]; return list.map(normalizeProject).sort((a, b) => b.modified - a.modified); },
    async putProject(p) { const c = JSON.parse(JSON.stringify(p)); const s = await store('projects', 'readwrite'); if (s) await req(s.put(c)); else mem.projects.set(p.id, c); },
    async deleteProject(id) {
      const s = await store('projects', 'readwrite'); if (s) await req(s.delete(id)); else mem.projects.delete(id);
      const m = await store('media', 'readwrite');
      if (m) await req(m.delete(IDBKeyRange.bound(id + '/', id + '/￿'))); else for (const k of [...mem.media.keys()]) if (k.startsWith(id + '/')) mem.media.delete(k);
    },
    async putMedia(pid, file, blob) { const s = await store('media', 'readwrite'); if (s) await req(s.put(blob, pid + '/' + file)); else mem.media.set(pid + '/' + file, blob); },
    async getMedia(pid, file) { const s = await store('media', 'readonly'); return s ? await req(s.get(pid + '/' + file)) : mem.media.get(pid + '/' + file); },
  };
})();

// MARK: - State

const S = {
  project: newProject(), selection: null, picked: new Set(), currentTime: 0, isPlaying: false, pps: 60,
  status: null, busy: null, recording: false, recordLevel: 0, recordTime: 0, playAlong: true, clipboard: null,
  sideTab: localStorage.getItem('rs.tab') || 'memes', phonkMode: 0, funkMode: 0,
  beat: newBeat(), beatPlaying: false, phonk: newPhonk(), phonkPlaying: false, songPlaying: null, previewing: null,
  selectBox: null, searches: {},
};
const selKind = k => k.split(':')[0], selId = k => k.slice(k.indexOf(':') + 1);
const audioIndex = id => S.project.audio.findIndex(c => c.id === id);
const visualIndex = id => S.project.visuals.findIndex(c => c.id === id);
const titleIndex = id => S.project.titles.findIndex(c => c.id === id);
function selectedObj(k = S.selection) {
  if (!k) return null;
  const id = selId(k);
  return selKind(k) === 'audio' ? S.project.audio.find(c => c.id === id) : selKind(k) === 'visual' ? S.project.visuals.find(c => c.id === id) : S.project.titles.find(c => c.id === id);
}

// MARK: - Editing, undo, saving

let undoStack = [], redoStack = [], lastEdit = 0, saveTimer = null;
const snapshot = () => JSON.parse(JSON.stringify(S.project));
function edit(fn) {
  if (Date.now() - lastEdit > 800) { undoStack.push(snapshot()); if (undoStack.length > 100) undoStack.shift(); }
  fn(S.project);
  redoStack = []; lastEdit = Date.now();
  projectChanged();
}
function checkpoint() { lastEdit = 0; }
function projectChanged() { scheduleRebuild(); scheduleSave(); render(); }
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 800); }
function saveNow() { clearTimeout(saveTimer); S.project.modified = Date.now(); localStorage.setItem('rs.last', S.project.id); return DB.putProject(S.project); }
function undo() { const p = undoStack.pop(); if (!p) return; redoStack.push(snapshot()); S.project = p; lastEdit = 0; validateSelection(); projectChanged(); }
function redo() { const p = redoStack.pop(); if (!p) return; undoStack.push(snapshot()); S.project = p; lastEdit = 0; validateSelection(); projectChanged(); }
function validateSelection() { if (S.selection && !selectedObj()) S.selection = null; for (const k of [...S.picked]) if (!selectedObj(k)) S.picked.delete(k); }

let statusTimer = null;
function flash(s) { S.status = s; clearTimeout(statusTimer); statusTimer = setTimeout(() => { S.status = null; renderToast(); }, 4000); renderToast(); }
function setBusy(s) { S.busy = s; renderToast(); }
function renderToast() {
  const t = $('toast'), msg = S.busy || S.status;
  t.classList.toggle('hidden', !msg);
  t.replaceChildren(...(S.busy ? [h('span', { class: 'spinner' })] : []), h('span', null, msg || ''));
}
const nextPaint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

// MARK: - Audio engine

let AC = null, master = null;
function ac() {
  if (!AC) {
    const C = window.AudioContext || window.webkitAudioContext;
    try { AC = new C({ sampleRate: 44100 }); } catch (e) { AC = new C(); }
    master = AC.createGain(); master.connect(AC.destination);
  }
  return AC;
}
function unlockAudio() {
  const c = ac();
  if (c.state !== 'running') c.resume();
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  if (!unlockAudio.done) { unlockAudio.done = true; const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); }
}
document.addEventListener('pointerdown', unlockAudio, true);
document.addEventListener('keydown', unlockAudio, true);
['pointerup', 'touchend', 'click'].forEach(ev => document.addEventListener(ev, unlockAudio, true));

const decoded = new Map(), decoding = new Map(), peaksMap = new Map(), blobCache = new Map(), baked = new Map(), videoAudio = new Map();
function decodeAB(ab) { return new Promise((res, rej) => { try { const p = ac().decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); } catch (e) { rej(e); } }); }
async function mediaBlob(file, pid = S.project.id) {
  const key = pid + '/' + file;
  if (blobCache.has(key)) return blobCache.get(key);
  const b = await DB.getMedia(pid, file);
  if (b) blobCache.set(key, b);
  return b;
}
function ensureDecoded(file) {
  if (decoded.has(file)) return Promise.resolve(decoded.get(file));
  if (decoding.has(file)) return decoding.get(file);
  const p = (async () => {
    const blob = await mediaBlob(file);
    if (!blob) return null;
    const buf = await decodeAB(await blob.arrayBuffer());
    decoded.set(file, buf); peaksMap.set(file, computePeaks(buf));
    drawTimeline();
    return buf;
  })().catch(() => null).finally(() => decoding.delete(file));
  decoding.set(file, p);
  return p;
}
function computePeaks(buf) {
  const ch = buf.getChannelData(0), per = Math.max(1, Math.floor(buf.sampleRate / 100));
  const out = new Float32Array(Math.ceil(ch.length / per));
  for (let k = 0; k < out.length; k++) { let m = 0; const e = Math.min(ch.length, (k + 1) * per); for (let j = k * per; j < e; j++) { const a = Math.abs(ch[j]); if (a > m) m = a; } out[k] = Math.min(1, m); }
  return out;
}
const bakeKey = c => [c.file, c.trimIn, c.length, JSON.stringify(c.fx)].join('|');

let buildGen = 0, rebuildTimer = null;
function scheduleRebuild() { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuildNow, 250); }
async function rebuildNow() {
  const gen = ++buildGen;
  const ok = await prepare(gen);
  if (!ok || gen !== buildGen) return;
  if (S.isPlaying) startSources(currentPos());
}
/// Decodes every sound and adds effects where needed (Mac: build + bake).
async function prepare(gen = buildGen) {
  const p = S.project;
  try {
    for (const c of p.audio) {
      if (!p.lanes[c.lane] || p.lanes[c.lane].muted) continue;
      const src = await ensureDecoded(c.file);
      if (!src || fxNeutral(c.fx)) continue;
      const key = bakeKey(c);
      if (baked.has(key)) continue;
      setBusy(`Adding effects to “${c.name}”…`);
      await nextPaint();
      const out = await bakeClip(c, src, () => gen !== buildGen);
      if (gen !== buildGen) return false;
      baked.set(key, out);
      if (baked.size > 60) baked.delete(baked.keys().next().value);
    }
    for (const v of p.visuals) if (v.kind === 'video' && v.file && !videoAudio.has(v.file)) {
      videoAudio.set(v.file, null);
      const blob = await mediaBlob(v.file);
      if (blob) try { videoAudio.set(v.file, await decodeAB(await blob.arrayBuffer())); } catch (e) {}
    }
  } catch (e) { if (gen === buildGen) setBusy(null); return false; }
  if (gen === buildGen) setBusy(null);
  return gen === buildGen;
}

/// Schedules the whole project into any audio context (used for playing, WAV export and video export).
function scheduleProject(ctx, dest, from, t0, p = S.project) {
  const sources = [];
  const T = x => t0 + (x - from);
  function place(buf, srcOffset, dur, s, fullDur, vol, fadeIn, fadeOut) {
    if (!buf || dur <= 0) return;
    const e = s + dur;
    if (e <= from) return;
    const into = Math.max(0, from - s);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain();
    src.connect(g); g.connect(dest);
    const v = Math.min(1, vol), e2 = s + fullDur;
    const fi = Math.min(fadeIn, fullDur / 2), fo = Math.min(fadeOut, fullDur / 2);
    const gainAt = t => v * (fi > 0.01 ? clamp((t - s) / fi, 0, 1) : 1) * (fo > 0.01 ? clamp((e2 - t) / fo, 0, 1) : 1);
    const a = Math.max(s, from);
    g.gain.setValueAtTime(gainAt(a), T(a));
    if (fi > 0.01 && s + fi > a) g.gain.linearRampToValueAtTime(gainAt(s + fi), T(s + fi));
    if (fo > 0.01) {
      const fs = e2 - fo;
      if (fs > a) g.gain.setValueAtTime(gainAt(fs), T(fs));
      g.gain.linearRampToValueAtTime(0, T(e2));
    }
    src.start(T(a), srcOffset + into, Math.max(0.001, dur - into));
    sources.push(src);
  }
  for (const c of p.audio) {
    if (!p.lanes[c.lane] || p.lanes[c.lane].muted) continue;
    if (fxNeutral(c.fx)) {
      const buf = decoded.get(c.file); if (!buf) continue;
      place(buf, c.trimIn, Math.min(c.length, buf.duration - c.trimIn), c.start, c.length, c.volume, c.fadeIn, c.fadeOut);
    } else {
      const buf = baked.get(bakeKey(c)); if (!buf) continue;
      place(buf, 0, buf.duration, c.start, clipDur(c), c.volume, c.fadeIn, c.fadeOut);
    }
  }
  const starts = visualStarts(p);
  p.visuals.forEach((v, i) => {
    if (v.kind !== 'video' || !v.file || v.videoVolume <= 0) return;
    const buf = videoAudio.get(v.file); if (!buf) return;
    place(buf, v.trimIn, Math.min(v.length, buf.duration - v.trimIn), starts[i], v.length, v.videoVolume, 0, 0);
  });
  return sources;
}

let live = { sources: [], startCtx: 0, startPos: 0 };
function stopSources() { for (const s of live.sources) { try { s.stop(); } catch (e) {} try { s.disconnect(); } catch (e) {} } live.sources = []; }
function startSources(from) {
  stopSources();
  const c = ac(), t0 = c.currentTime + 0.04;
  live = { sources: scheduleProject(c, master, from, t0), startCtx: t0, startPos: from };
}
const currentPos = () => S.isPlaying ? Math.max(live.startPos, live.startPos + (ac().currentTime - live.startCtx)) : S.currentTime;

async function togglePlay() {
  if (S.isPlaying) { pause(); return; }
  const d = projDuration(S.project);
  if (S.currentTime >= d - 0.05) seek(0);
  if (d <= 0) { flash('Add some sounds or pictures first!'); return; }
  unlockAudio();
  S.isPlaying = true; render();
  clearTimeout(rebuildTimer);
  const gen = ++buildGen;
  if (!(await prepare(gen)) || gen !== buildGen || !S.isPlaying) { if (gen === buildGen && S.isPlaying) { S.isPlaying = false; render(); } return; }
  startSources(S.currentTime);
  loop();
}
function pause() {
  if (S.isPlaying) S.currentTime = Math.min(currentPos(), projDuration(S.project));
  S.isPlaying = false; stopSources(); syncVideos(S.currentTime, false); render();
}
function seek(t) {
  t = clamp(t, 0, Math.max(projDuration(S.project), 0));
  S.currentTime = t;
  if (S.isPlaying) startSources(t);
  render();
}
function loop() {
  if (!S.isPlaying) return;
  const d = projDuration(S.project);
  S.currentTime = currentPos();
  if (S.currentTime >= d) {
    S.currentTime = d; S.isPlaying = false; stopSources(); syncVideos(d, false);
    if (S.recording) toggleRecord();
    render(); return;
  }
  drawTimeline(); drawPreview(); refreshTop();
  requestAnimationFrame(loop);
}

// Sidebar previews ("tryOut")
let previewSrc = null, previewAudioEl = null;
function stopPreview() {
  if (previewSrc) { try { previewSrc.stop(); } catch (e) {} previewSrc = null; }
  if (previewAudioEl) { previewAudioEl.pause(); previewAudioEl = null; }
  S.previewing = null; S.songPlaying = null;
}
function samplesToBuffer(s) { const b = ac().createBuffer(1, Math.max(1, s.length), SR); b.getChannelData(0).set(s); return b; }
function tryOut(key, getSamples) {
  unlockAudio();
  const wasMe = S.previewing === key;
  stopPreview(); stopLoop();
  if (wasMe) { renderSidebar(); return; }
  const src = ac().createBufferSource(); src.buffer = samplesToBuffer(getSamples());
  src.connect(ac().destination); src.start();
  src.onended = () => { if (previewSrc === src) { previewSrc = null; S.previewing = null; S.songPlaying = null; renderSidebar(); } };
  previewSrc = src; S.previewing = key;
  renderSidebar();
}
function tryOutURL(key, url) {
  unlockAudio();
  const wasMe = S.previewing === key;
  stopPreview(); stopLoop();
  if (!wasMe) {
    let a = new Audio(url), proxied = false;
    const fail = () => {
      if (previewAudioEl !== a) return;
      if (!proxied && window.__hubProxy) { proxied = true; a.src = viaHub(url); a.play().catch(() => {}); return; }
      previewAudioEl = null; S.previewing = null; renderSidebar(); flash('Couldn’t play that sound. Check your internet.');
    };
    a.onerror = fail; a.play().catch(e => { if (e && e.name !== 'AbortError' && e.name !== 'NotAllowedError') fail(); });
    a.onended = () => { if (previewAudioEl === a) { previewAudioEl = null; S.previewing = null; renderSidebar(); } };
    previewAudioEl = a; S.previewing = key;
  }
  renderSidebar();
}

// Cached made sounds
const soundCache = new Map();
function sound(kind, name) {
  const key = kind + ':' + name;
  if (!soundCache.has(key)) {
    const f = { made: madeSamples, hit: phonkHitSamples, track: n => renderTrack(TRACKS.find(t => t.name === n)) }[kind];
    soundCache.set(key, normalizePeak(f(name)));
  }
  return soundCache.get(key);
}
async function withSound(kind, name, then) {
  if (!soundCache.has(kind + ':' + name) && kind === 'track') { setBusy(`Making “${name}”…`); await nextPaint(); }
  const s = sound(kind, name);
  if (kind === 'track') setBusy(null);
  return then(s);
}

// Looping previews (beat maker, phonk maker)
let loopSrc = null, loopInfo = null, loopTimer = null;
function stopLoop() { if (loopSrc) { try { loopSrc.stop(); } catch (e) {} loopSrc = null; } S.beatPlaying = false; S.phonkPlaying = false; }
function loopPreview(rendered, loopLen) {
  const s = rendered.slice(0, loopLen);
  for (let i = loopLen; i < rendered.length && i - loopLen < s.length; i++) s[i - loopLen] = Math.tanh(s[i - loopLen] + rendered[i]);
  normalizePeak(s);
  const c = ac(), buf = samplesToBuffer(s);
  let resume = 0;
  if (loopSrc && loopInfo) resume = ((c.currentTime - loopInfo.start) % loopInfo.dur + loopInfo.dur) % loopInfo.dur % buf.duration;
  if (loopSrc) { try { loopSrc.stop(); } catch (e) {} }
  const src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(c.destination);
  src.start(0, resume);
  loopSrc = src; loopInfo = { start: c.currentTime - resume, dur: buf.duration };
}
function toggleBeatPreview() { unlockAudio(); if (S.beatPlaying) { stopLoop(); renderSidebar(); return; } stopPreview(); startBeatPreview(); renderSidebar(); }
function startBeatPreview() { const b = { ...S.beat, bars: 1 }; loopPreview(renderBeat(b), Math.floor(16 * (60 / b.tempo / 4) * SR)); S.phonkPlaying = false; S.beatPlaying = true; }
function togglePhonkPreview() { unlockAudio(); if (S.phonkPlaying) { stopLoop(); renderSidebar(); return; } stopPreview(); startPhonkPreview(); renderSidebar(); }
function startPhonkPreview() { const p = { ...S.phonk, bars: 2 }; loopPreview(renderPhonk(p), Math.floor(32 * (60 / p.tempo / 4) * SR)); S.beatPlaying = false; S.phonkPlaying = true; }
function makersChanged() { clearTimeout(loopTimer); loopTimer = setTimeout(() => { if (S.beatPlaying) startBeatPreview(); if (S.phonkPlaying) startPhonkPreview(); }, 120); }

// MARK: - Adding things

function laneNamed(p, n) {
  let i = p.lanes.findIndex(l => l.name === n);
  if (i < 0) { p.lanes.push({ id: uuid(), name: n, muted: false }); i = p.lanes.length - 1; }
  return i;
}
async function storeMedia(blob, name) {
  const file = uuid().slice(0, 8) + '-' + name;
  await DB.putMedia(S.project.id, file, blob);
  blobCache.set(S.project.id + '/' + file, blob);
  return file;
}
async function addAudioBlob(blob, name, laneName, at) {
  const ext = (blob.name && blob.name.includes('.')) ? '' : '.wav';
  const file = await storeMedia(blob, safeName(blob.name || name) + ext);
  const buf = await ensureDecoded(file);
  if (!buf) { flash('Couldn’t read that sound.'); return null; }
  const d = buf.duration;
  let clip;
  checkpoint();
  edit(p => {
    const lane = Math.min(laneNamed(p, laneName), p.lanes.length - 1);
    clip = { id: uuid(), name, file, sourceDuration: d, lane, start: at ?? S.currentTime, trimIn: 0, length: d, volume: 1, fadeIn: 0, fadeOut: 0, fx: DEFAULT_FX() };
    p.audio.push(clip);
  });
  S.selection = 'audio:' + clip.id; S.picked.clear();
  flash(`Added “${name}” to ${S.project.lanes[clip.lane].name}.`);
  render();
  return clip;
}
function wavBlob(samples) { return new Blob([encodeWAV([samples], SR)], { type: 'audio/wav' }); }
function addSamples(samples, name, laneName) { return addAudioBlob(wavBlob(samples), name, laneName); }
const addMade = m => addSamples(sound('made', m.name), m.name, 'SFX');
const addBeat = b => addSamples(normalizePeak(renderBeat(b)), `Beat ${Math.round(b.tempo)} BPM`, 'Beats');
const addPhonk = p => addSamples(normalizePeak(renderPhonk(p)), phonkName(p), STYLES[p.style].real ? 'Funk' : 'Phonk');
const addPhonkHit = n => addSamples(sound('hit', n), n, 'Phonk');
const addPhonkSong = t => withSound('track', t.name, s => addSamples(s, `${t.emoji} ${t.name}`, STYLES[t.style].real ? 'Funk' : 'Phonk'));
function copySound(name, add) { S.clipboard = { sidebar: true, name, add }; flash(`Copied “${name}”. Move the red line and paste (${isMacLike() ? '⌘' : 'Ctrl+'}V).`); }
const isMacLike = () => /Mac|iPhone|iPad/.test(navigator.platform) || isTouch;

function kindOf(file) {
  const t = (file.type || '').toLowerCase(), ext = (file.name.split('.').pop() || '').toLowerCase();
  if (t.startsWith('video/') || ['mp4', 'mov', 'm4v', 'webm'].includes(ext)) return 'video';
  if (t.startsWith('audio/') || ['mp3', 'm4a', 'wav', 'aac', 'aif', 'aiff', 'caf', 'flac', 'ogg', 'opus'].includes(ext)) return 'audio';
  if (t.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'heic', 'webp', 'bmp'].includes(ext)) return 'image';
  return null;
}
async function importFiles(files) {
  for (const f of files) {
    const k = kindOf(f), base = f.name.replace(/\.[^.]+$/, '');
    if (k === 'video') await addVideo(f, base);
    else if (k === 'audio') { setBusy(`Adding “${base}”…`); await addAudioBlob(f, base, 'Music'); setBusy(null); }
    else if (k === 'image') await addPicture(f, base);
    else flash(`Remix Studio can’t use “${f.name}”.`);
  }
}
function loadImage(blob) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(blob); }); }
async function addPicture(f, name) {
  try { await loadImage(f); } catch (e) { flash(`Couldn’t open “${f.name}” as a picture.`); return; }
  const file = await storeMedia(f, safeName(f.name));
  const v = { id: uuid(), name, kind: 'image', file, colorHex: '#101018', sourceDuration: 60, trimIn: 0, length: 4, transition: 'Crossfade', transitionLength: 0.8, videoVolume: 1 };
  checkpoint(); edit(p => p.visuals.push(v)); select1('visual:' + v.id);
}
function videoDuration(blob) {
  return new Promise(res => {
    const el = document.createElement('video'); el.preload = 'metadata'; el.muted = true;
    el.onloadedmetadata = () => res(isFinite(el.duration) ? el.duration : 0); el.onerror = () => res(0);
    el.src = URL.createObjectURL(blob);
  });
}
async function addVideo(f, name) {
  setBusy(`Adding “${name}”…`);
  const d = await videoDuration(f);
  setBusy(null);
  if (!(d > 0)) { flash('Couldn’t read that video.'); return; }
  const file = await storeMedia(f, safeName(f.name));
  const v = { id: uuid(), name, kind: 'video', file, colorHex: '#101018', sourceDuration: d, trimIn: 0, length: d, transition: 'Crossfade', transitionLength: 0.8, videoVolume: 1 };
  checkpoint(); edit(p => p.visuals.push(v)); select1('visual:' + v.id);
}
function addColorCard() {
  const cols = ['#1E1B4B', '#7C3AED', '#DB2777', '#0EA5E9', '#F59E0B', '#111111'];
  const v = { id: uuid(), name: 'Color Card', kind: 'color', file: null, colorHex: cols[Math.floor(Math.random() * cols.length)], sourceDuration: 60, trimIn: 0, length: 3, transition: 'Crossfade', transitionLength: 0.8, videoVolume: 1 };
  checkpoint(); edit(p => p.visuals.push(v)); select1('visual:' + v.id);
}
function addTitle() {
  const t = { id: uuid(), text: 'Your Title', start: S.currentTime, duration: 3, style: 'Big & Bold', animation: 'Pop', position: 'Middle', colorHex: '#FFFFFF', size: 1 };
  checkpoint(); edit(p => p.titles.push(t)); select1('title:' + t.id);
}
function chooseFiles() { $('filePicker').value = ''; $('filePicker').click(); }

// MARK: - Selecting, clip actions (Studio.swift)

function select1(k) { S.selection = k; if (!(k && S.picked.has(k))) S.picked.clear(); if (document.activeElement && document.activeElement.blur && document.activeElement !== document.body && !document.activeElement.closest('#inspector')) document.activeElement.blur(); render(); }
const allSelected = () => { const a = new Set(S.picked); if (S.selection) a.add(S.selection); return a; };
const isSelected = k => S.selection === k || S.picked.has(k);
function click(k, e) {
  if (!(e && (e.shiftKey || e.metaKey || e.ctrlKey))) { select1(k); return; }
  const all = allSelected();
  if (all.has(k)) all.delete(k); else all.add(k);
  selectSet(all, all.has(k) ? k : null);
}
function menuSelect(k) { if (!isSelected(k)) select1(k); }
function selectSet(set, primary) {
  S.picked = set.size > 1 ? new Set(set) : new Set();
  S.selection = primary && set.has(primary) ? primary : (set.values().next().value || null);
  render();
}
function selectAll() {
  const p = S.project, all = new Set([...p.audio.map(c => 'audio:' + c.id), ...p.visuals.map(c => 'visual:' + c.id), ...p.titles.map(c => 'title:' + c.id)]);
  selectSet(all, S.selection);
  if (all.size) flash(`Selected all ${all.size} clips.`);
}
function deleteSelection() {
  const all = allSelected(); if (!all.size) return;
  checkpoint();
  edit(p => { p.audio = p.audio.filter(c => !all.has('audio:' + c.id)); p.visuals = p.visuals.filter(c => !all.has('visual:' + c.id)); p.titles = p.titles.filter(c => !all.has('title:' + c.id)); });
  S.selection = null; S.picked.clear();
  if (all.size > 1) flash(`Deleted ${all.size} clips. Undo brings them back.`);
  render();
}
function clearAll() {
  pause(); checkpoint();
  edit(p => { p.audio = []; p.visuals = []; p.titles = []; });
  S.selection = null; S.picked.clear(); seek(0);
  flash('Cleared everything. Press Undo to bring it back.');
}
const isEmptyProject = () => !S.project.audio.length && !S.project.visuals.length && !S.project.titles.length;

let groupOrig = null;
function beginGroupMove() {
  checkpoint();
  const all = allSelected(); groupOrig = { audio: new Map(), titles: new Map() };
  for (const c of S.project.audio) if (all.has('audio:' + c.id)) groupOrig.audio.set(c.id, { start: c.start, lane: c.lane });
  for (const t of S.project.titles) if (all.has('title:' + t.id)) groupOrig.titles.set(t.id, t.start);
}
function groupMove(dt, dl) {
  const g = groupOrig; if (!g) return;
  const starts = [...[...g.audio.values()].map(v => v.start), ...g.titles.values()];
  dt = Math.max(dt, -(starts.length ? Math.min(...starts) : 0));
  const lanes = [...g.audio.values()].map(v => v.lane);
  if (lanes.length) dl = clamp(dl, -Math.min(...lanes), S.project.lanes.length - 1 - Math.max(...lanes)); else dl = 0;
  edit(p => {
    for (const c of p.audio) { const o = g.audio.get(c.id); if (o) { c.start = o.start + dt; c.lane = o.lane + dl; } }
    for (const t of p.titles) { const o = g.titles.get(t.id); if (o !== undefined) t.start = o + dt; }
  });
}

function copySelection() {
  const all = allSelected();
  if (!all.size) { flash('Tap a clip first, then copy.'); return; }
  const p = S.project, clone = x => JSON.parse(JSON.stringify(x));
  const a = p.audio.filter(c => all.has('audio:' + c.id)).map(clone), v = p.visuals.filter(c => all.has('visual:' + c.id)).map(clone), t = p.titles.filter(c => all.has('title:' + c.id)).map(clone);
  S.clipboard = { audio: a, visuals: v, titles: t, from: p.id };
  const name = all.size === 1 ? `“${(a[0] && a[0].name) || (v[0] && v[0].name) || (t[0] && t[0].text) || 'clip'}”` : `${all.size} clips`;
  flash(`Copied ${name}. Move the red line and paste.`);
}
function cutSelection() { if (!S.selection) return; copySelection(); deleteSelection(); }
async function paste() {
  const cb = S.clipboard;
  if (!cb) { flash('Nothing copied yet. Tap a clip and copy it.'); return; }
  if (cb.sidebar) {
    const c = await cb.add();
    if (c) seek(clipEnd(c));
    return;
  }
  const p = S.project;
  async function bring(f) {
    if (cb.from === p.id) return f;
    const b = await DB.getMedia(cb.from, f); if (!b) return null;
    await DB.putMedia(p.id, f, b); blobCache.set(p.id + '/' + f, b); return f;
  }
  const base = Math.min(...cb.audio.map(c => c.start), ...cb.titles.map(t => t.start), Infinity);
  const shift = S.currentTime - (isFinite(base) ? base : 0);
  const fresh = new Set(); let end = S.currentTime;
  const newAudio = [], newVis = [], newTitles = [];
  for (const c0 of cb.audio) { const f = await bring(c0.file); if (!f) continue; const c = JSON.parse(JSON.stringify(c0)); c.file = f; c.id = uuid(); c.start += shift; c.lane = Math.min(c.lane, p.lanes.length - 1); newAudio.push(c); fresh.add('audio:' + c.id); end = Math.max(end, clipEnd(c)); }
  for (const t0 of cb.titles) { const t = JSON.parse(JSON.stringify(t0)); t.id = uuid(); t.start += shift; newTitles.push(t); fresh.add('title:' + t.id); end = Math.max(end, titleEnd(t)); }
  for (const v0 of cb.visuals) { const v = JSON.parse(JSON.stringify(v0)); if (v.file) { const f = await bring(v.file); if (!f) continue; v.file = f; } v.id = uuid(); newVis.push(v); fresh.add('visual:' + v.id); }
  if (!fresh.size) { flash('Couldn’t paste that.'); return; }
  checkpoint();
  edit(pp => {
    pp.audio.push(...newAudio); pp.titles.push(...newTitles);
    let at = S.selection && selKind(S.selection) === 'visual' ? visualIndex(selId(S.selection)) + 1 : pp.visuals.length;
    if (at <= 0) at = pp.visuals.length;
    pp.visuals.splice(at, 0, ...newVis);
  });
  selectSet(fresh, null);
  if (newAudio.length || newTitles.length) seek(end);
  if (fresh.size > 1) flash(`Pasted ${fresh.size} clips.`);
}
function duplicateSelection() {
  const k = S.selection; if (!k) return;
  checkpoint();
  const id = selId(k), nid = uuid();
  edit(p => {
    if (selKind(k) === 'audio') { const c = p.audio.find(x => x.id === id); if (!c) return; const d = JSON.parse(JSON.stringify(c)); d.id = nid; d.start = clipEnd(c); p.audio.push(d); }
    else if (selKind(k) === 'visual') { const i = p.visuals.findIndex(x => x.id === id); if (i < 0) return; const d = JSON.parse(JSON.stringify(p.visuals[i])); d.id = nid; p.visuals.splice(i + 1, 0, d); }
    else { const t = p.titles.find(x => x.id === id); if (!t) return; const d = JSON.parse(JSON.stringify(t)); d.id = nid; d.start = titleEnd(t); p.titles.push(d); }
  });
  select1(selKind(k) + ':' + nid);
}
function splitSelection() {
  const t = S.currentTime, k = S.selection;
  if (!k) { flash('Tap a clip first, then split.'); return; }
  const id = selId(k), nid = uuid();
  const o = selectedObj(k); if (!o) return;
  if (selKind(k) === 'audio') {
    const played = (t - o.start) * o.fx.speed;
    if (!(played > 0.05 && played < o.length - 0.05)) { flash('Move the red line onto the clip to split it.'); return; }
    checkpoint();
    edit(p => {
      const a = p.audio.find(x => x.id === id), b = JSON.parse(JSON.stringify(a));
      b.id = nid; b.start = t; b.fadeIn = 0; a.fadeOut = 0;
      if (a.fx.reverse) { b.trimIn = a.trimIn; b.length = a.length - played; a.trimIn = a.trimIn + a.length - played; a.length = played; }
      else { a.length = played; b.trimIn += played; b.length -= played; }
      p.audio.push(b);
    });
  } else if (selKind(k) === 'visual') {
    const i = visualIndex(id), s = visualStarts(S.project)[i], d = t - s;
    if (!(d > 0.1 && d < o.length - 0.1)) { flash('Move the red line onto the clip to split it.'); return; }
    checkpoint();
    edit(p => {
      const a = p.visuals[i], b = JSON.parse(JSON.stringify(a));
      b.id = nid; b.length = a.length - d; if (a.kind === 'video') b.trimIn += d;
      a.length = d; a.transition = 'Cut';
      p.visuals.splice(i + 1, 0, b);
    });
  } else {
    if (!(t > o.start + 0.1 && t < titleEnd(o) - 0.1)) { flash('Move the red line onto the title to split it.'); return; }
    checkpoint();
    edit(p => { const a = p.titles.find(x => x.id === id), b = JSON.parse(JSON.stringify(a)); b.id = nid; b.start = t; b.duration = titleEnd(a) - t; a.duration = t - a.start; p.titles.push(b); });
  }
  select1(selKind(k) + ':' + nid);
}
function moveVisual(id, d) {
  const i = visualIndex(id); if (i < 0 || i + d < 0 || i + d >= S.project.visuals.length) return;
  checkpoint(); edit(p => { const v = p.visuals; [v[i], v[i + d]] = [v[i + d], v[i]]; });
}

// MARK: - Projects

async function newProjectCmd() {
  pause(); await saveNow();
  const n = (await DB.allProjects()).length + 1;
  S.project = newProject(`My Remix ${n}`);
  undoStack = []; redoStack = []; S.selection = null; S.picked.clear(); S.currentTime = 0;
  await saveNow(); projectChanged();
}
async function openProject(p) {
  pause(); await saveNow();
  S.project = normalizeProject(p); undoStack = []; redoStack = []; S.selection = null; S.picked.clear(); S.currentTime = 0;
  localStorage.setItem('rs.last', p.id);
  projectChanged(); loadProjectMedia();
}
function loadProjectMedia() {
  for (const c of S.project.audio) ensureDecoded(c.file);
  for (const v of S.project.visuals) loadVisual(v);
}

// MARK: - Recording

let rec = null;
async function toggleRecord() {
  if (S.recording) {
    const r = rec; rec = null; S.recording = false;
    clearInterval(r.timer);
    try { r.proc.disconnect(); r.srcNode.disconnect(); } catch (e) {}
    r.stream.getTracks().forEach(t => t.stop());
    pause();
    const n = r.chunks.reduce((a, c) => a + c.length, 0);
    const d = n / r.sr;
    if (d < 0.2) { flash('Recording was too short.'); render(); return; }
    const all = new Float32Array(n); let o = 0; for (const c of r.chunks) { all.set(c, o); o += c.length; }
    const blob = new Blob([encodeWAV([all], r.sr)], { type: 'audio/wav' });
    const count = S.project.audio.filter(c => c.name.startsWith('Recording')).length + 1;
    const clip = await addAudioBlob(blob, `Recording ${count}`, 'Voice', r.start);
    if (clip) flash(`Recorded ${d.toFixed(1)} seconds.`);
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { flash('Recording needs a microphone, and this device doesn’t offer one here.'); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }); }
  catch (e) { flash('Remix Studio needs the microphone. Allow it in Settings, then try again.'); return; }
  unlockAudio();
  const c = ac(), srcNode = c.createMediaStreamSource(stream), proc = c.createScriptProcessor(4096, 1, 1), zero = c.createGain();
  zero.gain.value = 0;
  const r = { stream, srcNode, proc, chunks: [], sr: c.sampleRate, start: S.currentTime, level: 0 };
  proc.onaudioprocess = e => {
    const d = e.inputBuffer.getChannelData(0); r.chunks.push(new Float32Array(d));
    let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
    const db = 10 * Math.log10(s / d.length + 1e-12); r.level = clamp((db + 50) / 50, 0, 1);
  };
  srcNode.connect(proc); proc.connect(zero); zero.connect(c.destination);
  rec = r; S.recording = true;
  if (S.playAlong && projDuration(S.project) > S.currentTime + 0.1) togglePlay();
  r.timer = setInterval(() => {
    S.recordLevel = r.level; S.recordTime = r.chunks.length * 4096 / r.sr;
    if (!S.isPlaying) { S.currentTime = r.start + S.recordTime; drawTimeline(); }
    refreshTop();
  }, 50);
  render();
}

// MARK: - Export

const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
const canRecordVideo = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
function exportCmd() {
  const d = projDuration(S.project);
  if (d <= 0) { flash('Nothing to export yet.'); return; }
  pause();
  const hasVideo = S.project.visuals.length || S.project.titles.length;
  if (!hasVideo || !canRecordVideo()) { exportWAV(); return; }
  sheet(close => [
    h('h2', null, 'Export'),
    h('div', { class: 'caption' }, 'Save your remix as a song, or as a video with your pictures and titles.'),
    h('button', { class: 'big prominent', onclick: () => { close(); exportWAV(); } }, '🎵  Song (WAV)'),
    h('button', { class: 'big', onclick: () => { close(); exportVideo(); } }, '🎬  Video (plays through once while it records)'),
    h('div', { class: 'hstack' }, h('span', { class: 'grow' }), h('button', { onclick: close }, 'Cancel')),
  ]);
}
function showProgress(p, label = 'Exporting…') {
  const o = $('overlay');
  if (p === null) { if (o.dataset.kind === 'progress') { o.classList.add('hidden'); o.dataset.kind = ''; } return; }
  o.dataset.kind = 'progress'; o.classList.remove('hidden');
  o.replaceChildren(h('div', { class: 'sheet', style: { width: 'auto', alignItems: 'center' } },
    h('h2', null, label), h('div', { class: 'progress' }, h('i', { style: { width: `${Math.round(p * 100)}%` } })), h('div', { class: 'dim' }, `${Math.round(p * 100)}%`)));
}
async function renderMix(p = S.project) {
  const gen = ++buildGen;
  if (!(await prepare(gen))) throw new Error('Couldn’t prepare the sounds.');
  const d = projDuration(p), sr = 44100, len = Math.max(1, Math.ceil(d * sr));
  const off = new OAC(2, len, sr);
  scheduleProject(off, off.destination, 0, 0, p);
  const steps = 20;
  try {
    if (d > 1) for (let k = 1; k < steps; k++) off.suspend(Math.floor(d * k / steps * sr / 128) * 128 / sr).then(() => { showProgress(k / steps); off.resume(); }).catch(() => {});
  } catch (e) {}
  return await off.startRendering();
}
async function exportWAV() {
  showProgress(0);
  try {
    const buf = await renderMix();
    const blob = new Blob([encodeWAV(bufferChannels(buf), buf.sampleRate)], { type: 'audio/wav' });
    showProgress(null);
    window.__lastExport = { kind: 'wav', size: blob.size, duration: buf.duration, rms: rmsOf(buf) };
    deliver(blob, `${safeName(S.project.name)}.wav`);
  } catch (e) { showProgress(null); flash('Export failed: ' + (e.message || e)); }
}
function rmsOf(buf) { let s = 0, n = 0; for (const c of bufferChannels(buf)) for (let i = 0; i < c.length; i += 7) { s += c[i] * c[i]; n++; } return Math.sqrt(s / Math.max(1, n)); }
async function exportVideo() {
  const d = projDuration(S.project);
  showProgress(0, 'Exporting video…');
  const gen = ++buildGen;
  if (!(await prepare(gen))) { showProgress(null); flash('Export failed.'); return; }
  await Promise.all(S.project.visuals.map(loadVisual));
  unlockAudio();
  const c = ac(), dest = c.createMediaStreamDestination();
  const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720;
  const g = cv.getContext('2d');
  const stream = cv.captureStream(30);
  dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
  const mime = types.find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
  let mr;
  try { mr = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8e6 } : undefined); } catch (e) { showProgress(null); flash('This device can’t record video. Try the WAV export.'); return; }
  const chunks = []; mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const done = new Promise(r => { mr.onstop = r; });
  const t0 = c.currentTime + 0.15;
  const sources = scheduleProject(c, dest, 0, t0);
  mr.start(250);
  S.exporting = true;
  await new Promise(resolve => {
    function frame() {
      const t = c.currentTime - t0;
      syncVideos(Math.max(0, t), true);
      g.setTransform(1280 / W, 0, 0, 720 / H, 0, 0);
      drawFrame(g, Math.max(0, t));
      showProgress(clamp(t / d, 0, 1), 'Exporting video…');
      if (t >= d + 0.1) resolve(); else requestAnimationFrame(frame);
    }
    frame();
  });
  S.exporting = false;
  sources.forEach(s => { try { s.stop(); } catch (e) {} });
  syncVideos(S.currentTime, false);
  mr.stop(); await done;
  showProgress(null);
  const type = (mr.mimeType || mime || 'video/webm').split(';')[0];
  const blob = new Blob(chunks, { type });
  window.__lastExport = { kind: 'video', size: blob.size, type };
  deliver(blob, `${safeName(S.project.name)}.${type.includes('mp4') ? 'mp4' : 'webm'}`);
}
function deliver(blob, filename) {
  const url = URL.createObjectURL(blob);
  const file = (() => { try { return new File([blob], filename, { type: blob.type }); } catch (e) { return null; } })();
  const canShare = file && navigator.canShare && (() => { try { return navigator.canShare({ files: [file] }); } catch (e) { return false; } })();
  sheet(close => [
    h('h2', null, 'Ready!'),
    h('div', null, `“${filename}” · ${(blob.size / 1048576).toFixed(1)} MB`),
    h('div', { class: 'caption' }, isTouch ? 'Save it to the Files app, or share it.' : 'Save it to your computer.'),
    h('div', { class: 'hstack' },
      h('a', { href: url, download: filename, id: 'downloadLink', style: { textDecoration: 'none' }, onclick: () => setTimeout(close, 300) }, h('button', { class: 'prominent' }, '⬇︎ Save / Download')),
      canShare ? h('button', { onclick: () => navigator.share({ files: [file], title: filename }).catch(() => {}) }, 'Share…') : null,
      h('span', { class: 'grow' }), h('button', { onclick: close }, 'Done')),
  ]);
  flash(`Exported “${filename}”!`);
}

// MARK: - Pictures, videos and the preview (Video.swift)

const stills = new Map(), thumbs = new Map(), videoEls = new Map();
async function loadVisual(v) {
  if (!v.file) return;
  if (v.kind === 'image' && !stills.has(v.file)) {
    stills.set(v.file, null);
    const blob = await mediaBlob(v.file); if (!blob) return;
    try {
      const img = await loadImage(blob);
      stills.set(v.file, makeStill(img)); thumbs.set(v.file, img);
      drawTimeline(); drawPreview();
    } catch (e) {}
  }
  if (v.kind === 'video') await videoFor(v);
}
/// A full-frame picture: blurred zoomed copy behind (fills the bars), then the whole picture on top.
function makeStill(img) {
  const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720;
  const g = cv.getContext('2d'), iw = img.naturalWidth, ih = img.naturalHeight, CW = 1280, CH = 720;
  g.fillStyle = '#000'; g.fillRect(0, 0, CW, CH);
  const fill = Math.max(CW / iw, CH / ih), fit = Math.min(CW / iw, CH / ih);
  const small = document.createElement('canvas'); small.width = 40; small.height = 23;
  const sg = small.getContext('2d'); const sf = Math.max(40 / iw, 23 / ih);
  sg.drawImage(img, (40 - iw * sf) / 2, (23 - ih * sf) / 2, iw * sf, ih * sf);
  g.globalAlpha = 0.55; g.imageSmoothingQuality = 'high';
  g.drawImage(small, -CW * 0.05, -CH * 0.05, CW * 1.1, CH * 1.1);
  g.globalAlpha = 1;
  g.drawImage(img, (CW - iw * fit) / 2, (CH - ih * fit) / 2, iw * fit, ih * fit);
  void fill;
  return cv;
}
async function videoFor(v) {
  if (videoEls.has(v.id)) return videoEls.get(v.id);
  const blob = await mediaBlob(v.file); if (!blob) return null;
  if (videoEls.has(v.id)) return videoEls.get(v.id);
  const el = document.createElement('video');
  el.muted = true; el.playsInline = true; el.setAttribute('playsinline', ''); el.preload = 'auto';
  el.src = URL.createObjectURL(blob);
  el.addEventListener('seeked', () => { if (!S.isPlaying) drawPreview(); });
  el.addEventListener('loadeddata', () => {
    if (!thumbs.has(v.file)) {
      const grab = () => { const c = document.createElement('canvas'); c.width = 160; c.height = 90; try { c.getContext('2d').drawImage(el, 0, 0, 160, 90); thumbs.set(v.file, c); } catch (e) {} drawTimeline(); };
      grab();
    }
    drawPreview();
  });
  $('hiddenMedia').append(el);
  videoEls.set(v.id, el);
  return el;
}
function syncVideos(t, playing) {
  const p = S.project, starts = visualStarts(p);
  p.visuals.forEach((v, i) => {
    if (v.kind !== 'video') return;
    const el = videoEls.get(v.id); if (!el) { videoFor(v); return; }
    const s = starts[i], active = t >= s - 0.3 && t < s + v.length;
    const want = v.trimIn + clamp(t - s, 0, v.length);
    if (playing && active) {
      if (el.paused) { el.currentTime = want; el.play().catch(() => {}); }
      else if (Math.abs(el.currentTime - want) > 0.3) el.currentTime = want;
    } else {
      if (!el.paused) el.pause();
      if (active && Math.abs(el.currentTime - want) > 0.04 && !el.seeking) el.currentTime = want;
    }
  });
}

function titleFont(t) {
  const s = t.size;
  switch (t.style) {
    case 'Meme': return { size: 130 * s, font: `900 ${130 * s}px Impact, "Haettenschweiler", "Arial Narrow Bold", "Arial Black", sans-serif` };
    case 'Subtitle': return { size: 58 * s, font: `600 ${58 * s}px -apple-system, "SF Pro Display", "Helvetica Neue", Arial, sans-serif` };
    case 'Neon': return { size: 120 * s, font: `800 ${120 * s}px "Avenir Next", "Avenir", "Futura", "Trebuchet MS", sans-serif` };
    case 'Comic': return { size: 110 * s, font: `700 ${110 * s}px "Chalkboard SE", "Marker Felt", "Comic Sans MS", "Comic Neue", cursive` };
    default: return { size: 120 * s, font: `900 ${120 * s}px -apple-system, "SF Pro Display", "Helvetica Neue", "Arial Black", Arial, sans-serif` };
  }
}
function wrapLines(g, text, maxW) {
  const out = [];
  for (const para of text.split('\n')) {
    const words = para.split(' '); let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (g.measureText(test).width > maxW && line) { out.push(line); line = w; } else line = test;
    }
    out.push(line);
  }
  return out;
}
function keyframes(values, times, u) {
  if (u <= times[0]) return values[0];
  for (let i = 1; i < times.length; i++) if (u <= times[i]) { const k = (u - times[i - 1]) / Math.max(1e-6, times[i] - times[i - 1]); return values[i - 1] + (values[i] - values[i - 1]) * k; }
  return values[values.length - 1];
}
function drawTitle(g, t, now) {
  const u = (now - t.start) / t.duration; if (u < 0 || u > 1) return;
  const raw = emojify(t.text), text = t.style === 'Meme' ? raw.toUpperCase() : raw;
  const { size, font } = titleFont(t);
  g.save();
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  const maxW = W * 0.86, lines = wrapLines(g, text || ' ', maxW), lh = size * 1.2;
  const tw = Math.min(maxW, Math.max(...lines.map(l => g.measureText(l).width)) + 20), th = lines.length * lh + 12;
  const padX = t.style === 'Subtitle' ? 36 : 0, padY = t.style === 'Subtitle' ? 14 : 0;
  const bw = tw + padX * 2, bh = th + padY * 2;
  const cy = t.position === 'Top' ? bh / 2 + 70 : t.position === 'Bottom' ? H - bh / 2 - 70 : H / 2;
  const a = Math.min(0.25, 0.35 / Math.max(0.4, t.duration));
  let alpha = keyframes([0, 1, 1, 0], [0, a, 1 - a, 1], u), scale = 1, ty = 0, rot = 0;
  if (t.animation === 'Pop') scale = keyframes([0.2, 1.15, 1, 1, 0.85], [0, a * 0.7, a, 1 - a, 1], u);
  else if (t.animation === 'Slide Up') ty = -keyframes([-90, 0, 0, 40], [0, a, 1 - a, 1], u);
  else if (t.animation === 'Zoom In') scale = keyframes([3, 1, 1, 1.15], [0, a, 1 - a, 1], u);
  else if (t.animation === 'Shake') { const n = Math.max(8, Math.floor(t.duration * 12)); const vals = [], ts = []; for (let i = 0; i <= n; i++) { vals.push(i === 0 || i === n ? 0 : (i % 2 === 0 ? 0.07 : -0.07)); ts.push(i / n); } rot = -keyframes(vals, ts, u); }
  g.globalAlpha = clamp(alpha, 0, 1);
  g.translate(W / 2, cy + ty); g.rotate(rot); g.scale(scale, scale);
  if (t.style === 'Subtitle') { g.fillStyle = 'rgba(0,0,0,0.65)'; roundRect(g, -bw / 2, -bh / 2, bw, bh, 16); g.fill(); }
  const y0 = -(lines.length - 1) * lh / 2;
  const each = fn => lines.forEach((l, i) => fn(l, y0 + i * lh));
  g.fillStyle = t.colorHex; g.lineJoin = 'round';
  if (t.style === 'Neon') {
    g.shadowColor = t.colorHex; g.shadowBlur = 24 * (g.getTransform ? g.getTransform().a : 1);
    each((l, y) => g.fillText(l, 0, y)); each((l, y) => g.fillText(l, 0, y));
    g.shadowBlur = 0; g.shadowColor = 'transparent';
  } else if (t.style === 'Big & Bold' || t.style === 'Comic') {
    const k = g.getTransform ? g.getTransform().a : 1;
    g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 10 * k; g.shadowOffsetY = 4 * k;
  }
  if (t.style === 'Meme' || t.style === 'Comic') {
    g.strokeStyle = '#000'; g.lineWidth = size * 0.1;
    each((l, y) => g.strokeText(l, 0, y));
    g.shadowColor = 'transparent';
  }
  each((l, y) => g.fillText(l, 0, y));
  g.restore();
}
function roundRect(g, x, y, w, hh, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + hh, r); g.arcTo(x + w, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

function drawVisual(g, v, local, o = {}) {
  g.save();
  g.globalAlpha = o.alpha ?? 1;
  if (o.clipW !== undefined) { g.beginPath(); g.rect(0, 0, o.clipW, H); g.clip(); }
  if (o.tx) g.translate(o.tx, 0);
  if (o.scale !== undefined) { g.translate(W / 2, H / 2); g.scale(o.scale, o.scale); g.translate(-W / 2, -H / 2); }
  if (v.kind === 'color') { g.fillStyle = v.colorHex; g.fillRect(0, 0, W, H); }
  else if (v.kind === 'image') { const st = stills.get(v.file); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); if (st) g.drawImage(st, 0, 0, W, H); else loadVisual(v); }
  else {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    const el = videoEls.get(v.id);
    if (el && el.readyState >= 2 && el.videoWidth) {
      const f = Math.min(W / el.videoWidth, H / el.videoHeight), w = el.videoWidth * f, hh = el.videoHeight * f;
      try { g.drawImage(el, (W - w) / 2, (H - hh) / 2, w, hh); } catch (e) {}
    } else if (!el) videoFor(v);
  }
  g.restore();
}
function drawFrame(g, t) {
  const p = S.project;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const starts = visualStarts(p);
  let i = -1;
  for (let k = 0; k < p.visuals.length; k++) if (t >= starts[k] && t < starts[k] + p.visuals[k].length) i = k;
  if (i >= 0) {
    const v = p.visuals[i];
    const inOv = i > 0 ? overlap(p, i - 1) : 0;
    if (inOv > 0 && t < starts[i] + inOv) {
      const prev = p.visuals[i - 1], pr = (t - starts[i]) / inOv;
      const lp = t - starts[i - 1], lc = t - starts[i];
      switch (prev.transition) {
        case 'Crossfade': drawVisual(g, v, lc); drawVisual(g, prev, lp, { alpha: 1 - pr }); break;
        case 'Fade to Black': if (pr < 0.5) drawVisual(g, prev, lp, { alpha: 1 - pr * 2 }); else drawVisual(g, v, lc, { alpha: pr * 2 - 1 }); break;
        case 'Slide': drawVisual(g, prev, lp, { tx: -W * pr }); drawVisual(g, v, lc, { tx: W * (1 - pr) }); break;
        case 'Zoom': drawVisual(g, prev, lp); drawVisual(g, v, lc, { scale: 0.15 + 0.85 * pr, alpha: pr }); break;
        case 'Wipe': drawVisual(g, prev, lp); drawVisual(g, v, lc, { clipW: Math.max(1, W * pr) }); break;
        default: drawVisual(g, v, lc);
      }
    } else drawVisual(g, v, t - starts[i]);
  }
  for (const tt of p.titles) drawTitle(g, tt, t);
}
function drawPreview() {
  const cv = $('screen'), g = cv.getContext('2d');
  if (!S.exporting) syncVideos(S.currentTime, S.isPlaying);
  g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  drawFrame(g, S.currentTime);
}

// MARK: - Render scheduling

let renderQueued = false;
function render() {
  if (renderQueued) return; renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; refreshTop(); renderInspector(); renderHeaders(); drawTimeline(); drawPreview(); renderPreviewHint(); });
}
function renderPreviewHint() {
  const p = S.project, el = $('previewHint');
  const show = !p.visuals.length && !p.titles.length;
  el.classList.toggle('hidden', !show);
  if (show) el.replaceChildren(h('span', { class: 'big' }, p.audio.length ? '〰️' : '📺'),
    h('div', null, p.audio.length ? 'Audio only — add videos, pictures or titles to make a video.' : 'Search a meme sound, make a beat, record, or bring in music to start!'));
}

// MARK: - Controls

/// A slider you can drag anywhere on (touch or mouse), like SwiftUI's Slider.
function Slider(o) {
  const fill = h('div', { class: 'fill' }), thumb = h('div', { class: 'thumb' });
  const el = h('div', { class: 'slider', tabindex: 0, role: 'slider' }, h('div', { class: 'track' }, fill), thumb);
  const lab = h('span'), rangeOf = () => [typeof o.min === 'function' ? o.min() : o.min, typeof o.max === 'function' ? o.max() : o.max];
  let range = null;
  const toT = (v, r) => o.log ? (Math.log(v) - Math.log(r[0])) / (Math.log(r[1]) - Math.log(r[0])) : (v - r[0]) / (r[1] - r[0]);
  const fromT = (t, r) => o.log ? Math.exp(Math.log(r[0]) + t * (Math.log(r[1]) - Math.log(r[0]))) : r[0] + t * (r[1] - r[0]);
  function refresh() {
    const r = range || rangeOf(), v = o.get(), t = clamp(toT(v, r), 0, 1);
    const inset = isTouch ? 14 : 11;
    thumb.style.left = `calc(${inset}px + (100% - ${inset * 2}px) * ${t})`;
    fill.style.width = `${t * 100}%`;
    if (o.fmt) lab.textContent = o.fmt(v);
  }
  function setFrom(e) {
    const rect = el.getBoundingClientRect(), inset = isTouch ? 14 : 11;
    const t = clamp((e.clientX - rect.left - inset) / (rect.width - inset * 2), 0, 1);
    let v = fromT(t, range);
    if (o.step) v = Math.round(v / o.step) * o.step;
    v = clamp(v, range[0], range[1]);
    o.set(v); refresh();
  }
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); range = rangeOf(); el.setPointerCapture(e.pointerId); el.focus({ preventScroll: true });
    if (o.onStart) o.onStart();
    setFrom(e);
    const mv = ev => setFrom(ev), up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); range = null; if (o.onEnd) o.onEnd(); refresh(); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  el.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); e.stopPropagation();
    const r = rangeOf(), st = o.step || (r[1] - r[0]) / 50;
    o.set(clamp(o.get() + (e.key === 'ArrowRight' ? st : -st), r[0], r[1])); refresh();
  });
  refresh();
  const wrap = o.title ? h('div', { class: 'sliderRow' }, h('div', { class: 'top' }, h('span', null, o.title), lab), el) : el;
  return { el: wrap, refresh, label: lab };
}
function Toggle(label, get, set) {
  const box = h('span', { class: 'box' }), txt = h('span', null, label);
  const el = h('button', { class: 'toggle', onclick: () => { set(!get()); refresh(); } }, box, txt);
  const refresh = () => { el.classList.toggle('checked', !!get()); box.textContent = get() ? '✓' : ''; };
  refresh();
  return { el, refresh, txt };
}
function Seg(options, get, set) {
  const btns = options.map(([v, l]) => h('button', { onclick: () => { set(v); refresh(); } }, l));
  const el = h('div', { class: 'seg' }, btns);
  const refresh = () => btns.forEach((b, i) => b.classList.toggle('sel', options[i][0] === get()));
  refresh();
  return { el, refresh };
}
function Select(options, get, set) {
  const el = h('select', { onchange: () => set(options[el.selectedIndex][0]) }, options.map(([v, l]) => h('option', null, l)));
  const refresh = () => { const i = options.findIndex(x => x[0] === get()); if (i >= 0) el.selectedIndex = i; };
  refresh();
  return { el, refresh };
}
/// Right-click (mouse) or press-and-hold (touch) opens a menu.
function onLongPress(el, fn) {
  el.addEventListener('contextmenu', e => { e.preventDefault(); fn(e.clientX, e.clientY); });
  let timer = null, sx = 0, sy = 0;
  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    sx = e.clientX; sy = e.clientY;
    timer = setTimeout(() => { timer = null; el.dataset.longpressed = '1'; fn(sx, sy); }, 520);
  });
  const cancel = () => { clearTimeout(timer); timer = null; };
  el.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 8) cancel(); });
  el.addEventListener('pointerup', cancel); el.addEventListener('pointercancel', cancel);
  el.addEventListener('click', e => { if (el.dataset.longpressed) { delete el.dataset.longpressed; e.stopPropagation(); e.preventDefault(); } }, true);
}
function showMenu(x, y, items) {
  closeMenu();
  const shade = h('div', { class: 'menuShade', onpointerdown: e => { e.preventDefault(); closeMenu(); }, oncontextmenu: e => { e.preventDefault(); closeMenu(); } });
  const m = h('div', { class: 'menu' }, items.map(it => it === '-' ? h('div', { class: 'sep' })
    : h('button', { class: it.danger ? 'danger' : '', disabled: it.disabled, onclick: () => { closeMenu(); it.action(); } }, it.label)));
  document.body.append(shade, m);
  const r = m.getBoundingClientRect();
  m.style.left = `${clamp(x, 4, innerWidth - r.width - 4)}px`; m.style.top = `${clamp(y, 4, innerHeight - r.height - 4)}px`;
}
function closeMenu() { document.querySelectorAll('.menu, .menuShade').forEach(e => e.remove()); }
function sheet(build) {
  const o = $('overlay');
  const close = () => { o.classList.add('hidden'); o.replaceChildren(); o.dataset.kind = ''; };
  o.dataset.kind = 'sheet';
  o.replaceChildren(h('div', { class: 'sheet', onpointerdown: e => e.stopPropagation() }, build(close)));
  o.onpointerdown = e => { if (e.target === o) close(); };
  o.classList.remove('hidden');
  return close;
}
function confirmDialog(title, message, okLabel, ok) {
  sheet(close => [h('h2', null, title), h('div', { class: 'dim' }, message),
    h('div', { class: 'hstack' }, h('span', { class: 'grow' }), h('button', { onclick: close }, 'Cancel'), h('button', { class: 'prominent', style: { background: '#d70015' }, onclick: () => { close(); ok(); } }, okLabel))]);
}

// Emoji picker
const recentEmojis = () => { try { return JSON.parse(localStorage.getItem('rs.recentEmojis') || '[]'); } catch (e) { return []; } };
const emojiNames = (() => { const d = {}; for (const [c, e] of Object.entries(EMOJI_CODES)) (d[e] = d[e] || []).push(c); return d; })();
const emojiCats = EMOJI_CATS.map(([name, ic, s]) => ({ name, icon: ic, list: graphemes(s) }));
function EmojiButton(onPick) {
  return h('button', { class: 'plain icon', title: 'Add an emoji', style: { fontSize: '20px' }, onclick: e => openEmojiPicker(e.currentTarget, onPick) }, '😀');
}
function openEmojiPicker(anchor, onPick) {
  closeMenu();
  let cat = 0, q = '';
  const shade = h('div', { class: 'menuShade', onpointerdown: e => { e.preventDefault(); closeMenu(); } });
  const search = h('input', { placeholder: 'Search emojis (fire, skull, goat…)', oninput: () => { q = search.value; draw(); } });
  const body = h('div');
  const pop = h('div', { class: 'pop menu', style: { padding: '10px' } }, search, body);
  function grid(list) {
    return h('div', { class: 'egrid' }, list.map(e => h('button', { title: (emojiNames[e] || []).map(c => `:${c}:`).join(' ') || e, onclick: () => {
      const r = [e, ...recentEmojis().filter(x => x !== e)].slice(0, 24); localStorage.setItem('rs.recentEmojis', JSON.stringify(r));
      onPick(e); draw();
    } }, e)));
  }
  function draw() {
    const qq = q.trim().toLowerCase().replace(/:/g, '');
    if (qq) {
      const seen = new Set(), out = [];
      for (const code of Object.keys(EMOJI_CODES).sort()) if (code.includes(qq) && !seen.has(EMOJI_CODES[code])) { seen.add(EMOJI_CODES[code]); out.push(EMOJI_CODES[code]); }
      body.replaceChildren(h('div', { class: 'escroll' }, out.length ? grid(out) : h('div', { class: 'dim', style: { padding: '20px', textAlign: 'center' } }, 'No emojis found')));
      return;
    }
    const rec = recentEmojis();
    body.replaceChildren(
      h('div', { class: 'ecats' }, emojiCats.map((c, i) => h('button', { class: i === cat ? 'sel' : '', title: c.name, onclick: () => { cat = i; draw(); } }, c.icon))),
      rec.length ? h('div', { class: 'caption' }, 'Recent') : null, rec.length ? grid(rec) : null,
      h('div', { class: 'caption' }, emojiCats[cat].name),
      h('div', { class: 'escroll' }, grid(emojiCats[cat].list)));
  }
  draw();
  document.body.append(shade, pop);
  const r = anchor.getBoundingClientRect(), pr = pop.getBoundingClientRect();
  pop.style.left = `${clamp(r.left, 4, innerWidth - pr.width - 4)}px`;
  pop.style.top = `${r.bottom + 6 + pr.height > innerHeight ? Math.max(4, r.top - pr.height - 6) : r.bottom + 6}px`;
}
/// Text box that turns :codes: into emojis as you type.
function emojiInput(el, onChange) {
  el.addEventListener('input', () => {
    const e = emojify(el.value);
    if (e !== el.value) { el.value = e; el.setSelectionRange(e.length, e.length); }
    onChange(el.value);
  });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && el.tagName === 'INPUT') el.blur(); if (e.key === 'Escape') el.blur(); e.stopPropagation(); });
  return el;
}

// MARK: - Top bar

const TB = {};
function buildTop() {
  const name = h('input', { id: 'projName', placeholder: 'Project name', value: S.project.name });
  emojiInput(name, v => edit(p => { p.name = v; }));
  TB.name = name;
  TB.undo = h('button', { class: 'icon', title: 'Undo (⌘Z)', onclick: undo }, '↶');
  TB.redo = h('button', { class: 'icon', title: 'Redo (⇧⌘Z)', onclick: redo }, '↷');
  TB.clear = h('button', { class: 'danger', title: 'Remove every sound, picture and title', onclick: () => confirmDialog(`Clear everything in “${S.project.name}”?`, 'All sounds, pictures, videos and titles will be removed. You can press Undo to bring them back.', 'Clear All', clearAll) }, '🗑', h('span', { class: 'lblL' }, 'Clear All'));
  TB.play = h('button', { class: 'playBtn', title: 'Play / Pause (Space)', onclick: togglePlay });
  TB.time = h('span', { class: 'timeLabel' });
  TB.rec = h('button', { class: 'recBtn', title: 'Record from your microphone at the red line', onclick: toggleRecord });
  const zoom = Slider({ min: 8, max: 400, log: true, get: () => S.pps, set: v => { S.pps = v; drawTimeline(); } });
  TB.zoom = zoom;
  $('topbar').replaceChildren(
    h('div', { class: 'left' },
      h('div', { class: 'grp' },
        h('button', { class: 'icon', title: 'Your projects', onclick: showProjects, style: { fontSize: '19px' } }, '🗂'),
        name, (() => { const b = EmojiButton(e => { edit(p => { p.name += e; }); name.value = S.project.name; }); b.classList.add('wideOnly'); return b; })(),
        TB.undo, TB.redo, TB.clear),
      h('div', { class: 'grp' },
        h('button', { class: 'plain icon', title: 'Back to start', onclick: () => seek(0), style: { fontSize: '17px' } }, '⏮'), TB.play, TB.time)),
    h('div', { class: 'homeGap' }),
    h('div', { class: 'right' },
      h('div', { class: 'grp' }, TB.rec),
      h('div', { class: 'grp' },
        h('button', { title: 'Add a title at the red line', onclick: addTitle }, h('b', null, 'T'), h('span', { class: 'lbl' }, 'Title')),
        h('button', { title: 'Split the selected clip at the red line', onclick: splitSelection }, '✂', h('span', { class: 'lbl' }, 'Split')),
        h('div', { class: 'zoom', title: 'Zoom the timeline' }, '−', zoom.el, '+'),
        h('button', { class: 'prominent', title: 'Save as a song or video', onclick: exportCmd }, '⤴', ' Export'))));
}
function refreshTop() {
  if (!TB.play) return;
  if (document.activeElement !== TB.name && TB.name.value !== S.project.name) TB.name.value = S.project.name;
  TB.undo.disabled = !undoStack.length; TB.redo.disabled = !redoStack.length; TB.clear.disabled = isEmptyProject();
  const want = S.isPlaying ? 'pause' : 'play';
  if (TB.play.dataset.i !== want) { TB.play.dataset.i = want; TB.play.innerHTML = ICONS[want]; }
  TB.time.innerHTML = `${timeString(S.currentTime)}<span class="tot"> / ${timeString(projDuration(S.project))}</span>`;
  TB.zoom.refresh();
  const key = S.recording ? 'r' : 'n';
  if (TB.rec.dataset.k !== key) {
    TB.rec.dataset.k = key; TB.rec.classList.toggle('live', S.recording);
    TB.rec.replaceChildren(h('span', { class: 'dot' }), S.recording ? h('span', { class: 'rt' }) : h('span', null, 'Record'), S.recording ? h('span', { class: 'meter' }, h('i')) : null);
  }
  if (S.recording) { TB.rec.querySelector('.rt').textContent = S.recordTime.toFixed(1) + 's'; TB.rec.querySelector('.meter i').style.width = `${S.recordLevel * 100}%`; }
}

// MARK: - Projects sheet

async function showProjects() {
  await saveNow();
  const list = await DB.allProjects();
  const ago = ms => { const s = (Date.now() - ms) / 1000; return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} hr ago` : `${Math.floor(s / 86400)} days ago`; };
  sheet(close => [
    h('div', { class: 'hstack' }, h('h2', { class: 'grow' }, 'Your Projects'), h('button', { class: 'prominent', onclick: () => { close(); newProjectCmd(); } }, '＋ New Project')),
    h('div', { class: 'caption' }, 'Saved on this device, inside Remix Studio.'),
    h('div', { class: 'plist' }, list.map(p => h('div', { class: 'prow' },
      h('div', { class: 'info' }, h('div', null, p.name + (p.id === S.project.id ? '  (open)' : '')),
        h('div', { class: 'caption' }, `${p.audio.length} sounds · ${p.visuals.length} videos/pictures · ${p.titles.length} titles · ${timeString(projDuration(p))}`)),
      h('span', { class: 'caption' }, ago(p.modified)),
      h('button', { disabled: p.id === S.project.id, onclick: () => { close(); openProject(p); } }, 'Open'),
      h('button', { class: 'plain icon danger', disabled: p.id === S.project.id, title: 'Delete', onclick: () => confirmDialog(`Delete “${p.name}”?`, 'This can’t be undone.', 'Delete', async () => { await DB.deleteProject(p.id); showProjects(); }) }, '🗑')))),
    h('div', { class: 'hstack' }, h('span', { class: 'grow' }), h('button', { onclick: close }, 'Close')),
  ]);
}

// MARK: - Sidebar (Panels.swift)

const TABS = [['memes', '😂 Memes'], ['sounds', '🎛 Sounds'], ['beats', '🥁 Beats'], ['phonk', '🏎 Phonk'], ['funk', '🇧🇷 Funk'], ['media', '📁 Media']];
let sideScroll = {};
function renderSidebar() {
  const sb = $('sidebar');
  const old = sb.querySelector('.pane'); if (old) sideScroll[sb.dataset.tab] = old.scrollTop;
  const focusedSearch = document.activeElement && document.activeElement.dataset.search;
  const tabs = h('div', { class: 'tabs' }, TABS.map(([k, l]) => h('button', { class: S.sideTab === k ? 'sel' : '', onclick: () => { S.sideTab = k; localStorage.setItem('rs.tab', k); renderSidebar(); } }, l)));
  let pane;
  switch (S.sideTab) {
    case 'memes': pane = memesPane(); break;
    case 'sounds': pane = soundsPane(); break;
    case 'beats': pane = beatsPane(); break;
    case 'phonk': pane = phonkPane(false); break;
    case 'funk': pane = phonkPane(true); break;
    default: pane = mediaPane();
  }
  sb.dataset.tab = S.sideTab;
  sb.replaceChildren(tabs, ...[pane].flat());
  const np = sb.querySelector('.pane'); if (np && sideScroll[S.sideTab]) np.scrollTop = sideScroll[S.sideTab];
  if (focusedSearch) { const s = sb.querySelector(`[data-search="${focusedSearch}"]`); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }
}
function soundMenu(name, add) {
  return (x, y) => showMenu(x, y, [{ label: 'Copy (then paste at the red line)', action: () => copySound(name, add) }, { label: 'Add at Red Line', action: add }]);
}
function playBtn(on, onclick, color = 'var(--accent)') {
  return h('button', { class: 'circ', title: on ? 'Stop' : 'Listen', onclick }, icon(on ? 'stop' : 'play', on ? 'var(--red)' : color));
}
const addBtn = (onclick, title = 'Add at the red line') => h('button', { class: 'circ', title, onclick }, icon('plus', 'var(--green)'));

function memesPane() {
  return searchPane({ id: 'memes', start: '', placeholder: 'Search meme sounds…', lane: 'SFX',
    chips: ['vine boom', 'bruh', 'airhorn', 'oof', 'sad violin', 'bonk', 'wow', 'emotional damage', 'rizz', 'fart', 'nope', 'anime wow'] });
}
function soundsPane() {
  return h('div', { class: 'pane' },
    h('div', { class: 'caption' }, 'Sounds made right here — tap to hear, ＋ to add.'),
    h('div', { class: 'grid' }, MADE_SOUNDS.map(m => {
      const key = 'made:' + m.name, add = () => addMade(m);
      const t = h('div', { class: 'tile' + (S.previewing === key ? ' playing' : '') },
        h('button', { class: 'main', onclick: () => tryOut(key, () => sound('made', m.name)) }, h('span', { class: 'emo' }, m.emoji), h('span', null, m.name)),
        addBtn(add));
      onLongPress(t, soundMenu(m.name, add));
      return t;
    })));
}
function beatsPane() {
  const b = S.beat;
  const grid = h('div', { class: 'beatgrid' }, BEAT_ROWS.map((r, ri) => h('div', { class: 'beatrow' }, h('span', { class: 'e' }, BEAT_EMOJI[ri]),
    b.steps[ri].map((on, c) => h('i', { class: Math.floor(c / 4) % 2 ? 'q' : '', style: on ? { background: laneColor(ri) } : null, onpointerdown: e => { e.preventDefault(); b.steps[ri][c] = !b.steps[ri][c]; makersChanged(); renderSidebar(); } })))));
  const tempo = Slider({ min: 60, max: 180, step: 1, get: () => b.tempo, set: v => { b.tempo = v; tl.textContent = `${Math.round(v)} BPM`; makersChanged(); } });
  const tl = h('span', { style: { width: '70px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' } }, `${Math.round(b.tempo)} BPM`);
  const bars = Seg([[1, '1 bar'], [2, '2 bars'], [4, '4 bars'], [8, '8 bars']], () => b.bars, v => { b.bars = v; });
  return h('div', { class: 'pane' },
    h('div', { class: 'caption' }, 'Tap squares to build a beat.'), grid,
    h('div', { class: 'hstack', style: { flexWrap: 'nowrap' } }, h('span', { style: { width: '46px' } }, 'Speed'), tempo.el, tl),
    bars.el,
    h('div', { class: 'hstack', style: { flexWrap: 'nowrap' } },
      h('button', { class: 'grow', style: { minHeight: '48px' }, onclick: toggleBeatPreview }, S.beatPlaying ? '■ Stop' : '▶ Listen'),
      h('button', { class: 'grow prominent', style: { minHeight: '48px' }, onclick: () => addBeat(S.beat) }, '＋ Add to Timeline')),
    h('div', { class: 'hstack' },
      h('button', { onclick: () => { b.steps = b.steps.map(r => r.map(() => false)); makersChanged(); renderSidebar(); } }, 'Clear'),
      h('button', { onclick: () => { const odds = [0.3, 0.2, 0.6, 0.15, 0.2]; b.steps = odds.map(o => Array.from({ length: 16 }, () => Math.random() < o)); makersChanged(); renderSidebar(); } }, 'Random'),
      h('button', { onclick: () => { b.steps = classicBeatSteps(); makersChanged(); renderSidebar(); } }, 'Classic')));
}
function phonkPane(funk) {
  const mode = funk ? S.funkMode : S.phonkMode;
  const seg = Seg([[0, '🎵 Real Songs'], [1, '🔥 Clips'], [2, '🛠 Maker']], () => mode, v => { if (funk) S.funkMode = v; else S.phonkMode = v; renderSidebar(); });
  const head = h('div', { style: { padding: '8px 10px 0' } }, seg.el);
  if (mode === 0) return [head, searchPane(funk
    ? { id: 'funk-songs', start: 'brazilian funk', placeholder: 'Search real funk songs…', lane: 'Funk', songs: 'Funk', chips: ['brazilian funk', 'baile funk', 'funk mandelão', 'montagem', 'funk carioca', 'funk remix', 'funk automotivo', 'bruxaria', 'tamborzão', 'funk instrumental', 'beat funk'] }
    : { id: 'phonk-songs', start: 'phonk', placeholder: 'Search real phonk songs…', lane: 'Phonk', songs: 'Hip-Hop/Rap', chips: ['phonk', 'drift phonk', 'brazilian phonk', 'montagem', 'memphis phonk', 'phonk remix', 'aggressive phonk', 'slowed phonk', 'funk phonk', 'cowbell'] })];
  if (mode === 1) return [head, searchPane(funk
    ? { id: 'funk-clips', start: 'funk', placeholder: 'Search real funk (mandelão, automotivo, montagem…)', lane: 'Funk', chips: ['funk', 'funk mandelão', 'funk automotivo', 'montagem', 'bruxaria', 'baile funk', 'tamborzão', 'funk carioca', 'funk remix', 'bad piggies funk', 'chaxzer', 'funk bh', 'mtg', 'beat funk'] }
    : { id: 'phonk-clips', start: 'phonk', placeholder: 'Search real phonk & funk (montagem, bad piggies funk…)', lane: 'Phonk', chips: ['phonk', 'montagem', 'brazilian phonk', 'funk', 'tiki tiki', 'yara yara', 'aura phonk', 'drift phonk', 'matrix phonk', 'slowed phonk', 'phonk edit', 'jersey phonk', 'bad piggies funk', 'chaxzer', 'funk mandelão', 'automotivo', 'funk remix', 'brazilian funk'] })];
  return [head, phonkMakerPane(funk)];
}
function phonkMakerPane(funk) {
  const p = S.phonk;
  if (STYLES[p.style].real !== funk) setPhonkStyle(p, funk ? 'Funk Carioca' : 'Drift Phonk');
  const songs = TRACKS.filter(t => STYLES[t.style].real === funk);
  const melody = h('div', { class: 'melody' });
  const drawMelody = () => melody.replaceChildren(...p.melody.map((n, i) => h('i', { style: { height: n === null ? '4px' : `${10 + (n + 5) * 2}px`, background: n === null ? 'rgba(255,255,255,0.08)' : rgba('#bf5af2', Math.floor(i / 4) % 2 ? 0.75 : 1) } })));
  drawMelody();
  const tempoLab = h('span', { style: { width: '70px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' } }, `${Math.round(p.tempo)} BPM`);
  const tempo = Slider({ min: 90, max: 180, step: 1, get: () => p.tempo, set: v => { p.tempo = v; tempoLab.textContent = `${Math.round(v)} BPM`; makersChanged(); } });
  const key = Select(KEY_NAMES.map((k, i) => [i, k]), () => p.key, v => { p.key = v; makersChanged(); });
  const bars = Select([[2, '2 bars'], [4, '4 bars'], [8, '8 bars'], [16, '16 bars']], () => p.bars, v => { p.bars = v; });
  const hitNames = funk ? FUNK_HIT_NAMES : PHONK_HIT_NAMES;
  return h('div', { class: 'pane' },
    h('div', { class: 'headline' }, funk ? 'Made-in-app funk songs' : 'Made-in-app phonk songs'),
    h('div', { class: 'caption' }, 'Full tracks the app makes itself. ▶ to listen, ＋ to add.'),
    songs.map(t => {
      const on = S.songPlaying === t.name, add = () => addPhonkSong(t);
      const r = h('div', { class: 'songRow' + (on ? ' playing' : '') },
        playBtn(on, () => { if (on) { stopPreview(); renderSidebar(); return; } withSound('track', t.name, s => { tryOut('track:' + t.name, () => s); S.songPlaying = t.name; renderSidebar(); }); }, 'var(--purple)'),
        h('span', { style: { fontSize: '20px' } }, t.emoji),
        h('div', { class: 'info' }, h('div', null, t.name), h('div', null, trackInfo(t))), addBtn(add, 'Add to timeline'));
      onLongPress(r, soundMenu(t.name, add));
      return r;
    }),
    h('div', { class: 'hr' }),
    h('div', { class: 'headline' }, 'Make your own loop'),
    h('div', { class: 'caption' }, funk ? 'Pick a funk style, press Listen, then add it.' : 'Pick a phonk style, press Listen, then add it.'),
    h('div', { class: 'grid wide' }, (funk ? FUNK_STYLES : PHONK_STYLES).map(st => h('div', { class: 'tile' + (p.style === st ? ' sel' : '') },
      h('button', { class: 'main', onclick: () => { setPhonkStyle(p, st); makersChanged(); renderSidebar(); } }, h('span', { class: 'emo' }, STYLES[st].emoji), h('span', null, st))))),
    h('div', { class: 'hstack', style: { flexWrap: 'nowrap' } },
      h('button', { class: 'grow', style: { minHeight: '48px' }, onclick: togglePhonkPreview }, S.phonkPlaying ? '■ Stop' : '▶ Listen'),
      h('button', { class: 'grow prominent purple', style: { minHeight: '48px' }, onclick: () => addPhonk(S.phonk) }, '＋ Add to Timeline')),
    melody,
    h('div', { class: 'hstack' },
      h('button', { onclick: () => { newMelody(p); drawMelody(); makersChanged(); } }, '🎲 ' + (STYLES[p.style].isFunk ? 'New Funk Melody' : 'New Cowbell Melody')),
      h('button', { onclick: () => { p.melody = STYLES[p.style].melodyNotes.slice(); drawMelody(); makersChanged(); } }, 'Original')),
    h('div', { class: 'hstack', style: { gap: '4px' } },
      Toggle(leadName(p.style), () => p.cowbell, v => { p.cowbell = v; makersChanged(); }).el,
      Toggle('🎛️ 808', () => p.bass, v => { p.bass = v; makersChanged(); }).el,
      Toggle('🥁 Drums', () => p.drums, v => { p.drums = v; makersChanged(); }).el),
    h('div', { class: 'hstack', style: { flexWrap: 'nowrap' } }, h('span', { style: { width: '46px' } }, 'Speed'), tempo.el, tempoLab),
    h('div', { class: 'hstack', style: { flexWrap: 'nowrap' } }, h('span', { style: { width: '46px' } }, 'Key'), key.el, bars.el),
    h('div', { class: 'hr' }),
    h('div', { class: 'headline' }, funk ? 'Funk sounds' : 'Phonk sounds'),
    h('div', { class: 'grid wide' }, hitNames.map(n => {
      const hit = PHONK_HITS.find(x => x.name === n), k = 'hit:' + n, add = () => addPhonkHit(n);
      const t = h('div', { class: 'tile' + (S.previewing === k ? ' playing' : '') },
        h('button', { class: 'main', onclick: () => tryOut(k, () => sound('hit', n)) }, h('span', { class: 'emo' }, hit.emoji), h('span', null, n)), addBtn(add));
      onLongPress(t, soundMenu(n, add));
      return t;
    })));
}
// MARK: - Real sounds from the internet (Memes.swift): meme clips from myinstants.com, full songs from Audius

const viaHub = u => window.__hubProxy ? window.__hubProxy(u) : u;
const MEMES_BASE = 'https://www.myinstants.com';
function decodeEntities(s) {
  for (const [k, v] of [['&amp;', '&'], ['&quot;', '"'], ['&#39;', "'"], ['&#x27;', "'"], ['&lt;', '<'], ['&gt;', '>'], ['&nbsp;', ' ']]) s = s.split(k).join(v);
  return s;
}
function between(s, a, b) { const i = s.indexOf(a); if (i < 0) return null; const j = s.indexOf(b, i + a.length); return j < 0 ? null : s.slice(i + a.length, j); }
function parseMemes(html) {
  const out = [], seen = new Set();
  for (const block of html.split('<div class="instant">').slice(1)) {
    const path = between(block, "play('", "'"); if (path == null) continue;
    let url; try { url = new URL(path, MEMES_BASE).href; } catch (e) { continue; }
    if (seen.has(url)) continue; seen.add(url);
    let name = between(block, 'class="instant-link link-secondary">', '</a>');
    if (name == null) name = decodeURIComponent(url.split('/').pop().replace(/\.[^.]*$/, '')).replace(/-/g, ' ');
    out.push({ name: decodeEntities(name).trim(), url });
  }
  return out;
}
function withTimeout(ms) { const c = window.AbortController ? new AbortController() : null; if (c) setTimeout(() => c.abort(), ms); return c ? { signal: c.signal } : undefined; }
/// Searches meme sounds; an empty query gives what's trending.
async function searchMemes(query, page = 1) {
  const q = query.trim();
  const u = new URL(MEMES_BASE);
  if (!q) { u.pathname = '/en/index/us/'; if (page > 1) u.searchParams.set('page', page); }
  else { u.pathname = '/en/search/'; u.searchParams.set('name', q); if (page > 1) u.searchParams.set('page', page); }
  const r = await fetch(viaHub(u.href), withTimeout(20000));
  if (r.status === 404) return [];
  if (!r.ok) throw new Error('http ' + r.status);
  return parseMemes(await r.text());
}
/// Full-length songs from Audius; an empty query gives what's trending in that genre.
const AUDIUS = 'https://api.audius.co/v1', AUDIUS_APP = 'RemixStudio';
async function searchAudius(query, genre, page = 1) {
  const q = query.trim(), size = 25;
  const params = new URLSearchParams({ app_name: AUDIUS_APP, limit: size, offset: (page - 1) * size });
  if (q) params.set('query', q); else params.set('genre', genre);
  const r = await fetch(viaHub(`${AUDIUS}/tracks/${q ? 'search' : 'trending'}?${params}`), withTimeout(20000));
  const j = await r.json();
  return (j.data || []).filter(t => t.is_streamable !== false).map(t => ({
    name: t.title, url: `${AUDIUS}/tracks/${t.id}/stream?app_name=${AUDIUS_APP}`, secs: t.duration,
    detail: `${t.user && t.user.name} · ${Math.floor(t.duration / 60)}:${String(t.duration % 60).padStart(2, '0')}` }));
}

/// One search list (MemesPane in Panels.swift): meme clips, or full songs when cfg.songs is an Audius genre.
function searchPane(cfg) {
  const st = S.searches[cfg.id] = S.searches[cfg.id] || { query: '', results: [], page: 1, loading: false, error: null, searched: '' };
  if (!st.results.length && !st.loading && !st.error && !st.tried) { st.tried = true; setTimeout(() => runSearch(cfg, true), 0); }
  const input = h('input', { placeholder: cfg.placeholder, value: st.query, 'data-search': cfg.id, enterkeyhint: 'search',
    oninput: () => { st.query = input.value; }, onkeydown: e => { e.stopPropagation(); if (e.key === 'Enter') { input.blur(); runSearch(cfg, true); } } });
  const head = !st.searched || st.searched === cfg.start ? (cfg.start ? `🔥 Top ${cfg.start}` : '🔥 Trending') : `Results for “${st.searched}”`;
  const empty = cfg.songs ? 'No songs found. Try another word!' : 'No sounds found. Try another word!';
  return h('div', { class: 'pane' },
    h('div', { class: 'search' }, h('span', { class: 'dim' }, '🔍'), input, st.query ? h('button', { class: 'plain icon', onclick: () => { st.query = ''; runSearch(cfg, true); } }, '✕') : null),
    h('div', { class: 'chips' }, cfg.chips.map(c => h('button', { onclick: () => { st.query = c; runSearch(cfg, true); } }, c))),
    h('div', { class: 'caption', style: { fontWeight: 600 } }, head),
    st.loading && !st.results.length ? h('div', { style: { display: 'flex', justifyContent: 'center', padding: '30px' } }, h('span', { class: 'spinner' })) : null,
    st.error ? h('div', { class: 'dim', style: { padding: '24px 4px', textAlign: 'center' } }, st.error) : null,
    !st.loading && !st.error && !st.results.length ? h('div', { class: 'dim', style: { padding: '24px', textAlign: 'center' } }, empty) : null,
    h('div', { class: 'list' }, st.results.map(m => {
      const key = 'url:' + m.url, add = () => addMeme(m, cfg.lane);
      const row = h('div', { class: 'row', ondblclick: add },
        playBtn(S.previewing === key, () => tryOutURL(key, m.url)),
        h('div', { class: 'name' }, h('div', null, m.name), m.detail ? h('div', { class: 'caption' }, m.detail) : null),
        addBtn(add, `Add to the ${cfg.lane} track at the red line`));
      onLongPress(row, soundMenu(m.name, add));
      return row;
    })),
    st.results.length ? h('button', { disabled: st.loading, onclick: () => runSearch(cfg, false) }, st.loading ? 'Loading…' : 'Load More') : null,
    h('div', { class: 'caption2' }, cfg.songs ? '▶ to listen · ＋ adds the whole song at the red line · Real songs from Audius'
      : '▶ to listen · ＋ adds it at the red line · Sounds from myinstants.com'));
}
async function runSearch(cfg, reset) {
  const st = S.searches[cfg.id];
  if (reset) { st.page = 1; st.results = []; } else st.page++;
  const gen = st.gen = (st.gen || 0) + 1;
  st.loading = true; st.error = null; renderSidebar();
  const typed = st.query.trim(), q = typed || cfg.start;
  try {
    const found = cfg.songs ? await searchAudius(q, cfg.songs, st.page) : await searchMemes(q, st.page);
    if (gen !== st.gen) return;
    st.results = st.results.concat(found.filter(f => !st.results.some(x => x.url === f.url)));
    st.searched = q;
  } catch (e) {
    if (gen !== st.gen) return;
    st.error = cfg.songs ? 'Couldn’t reach Audius. Check your internet.' : 'Couldn’t reach the meme library. Check your internet.';
  }
  st.loading = false;
  renderSidebar();
}
/// Downloads a meme or song (through the hub app, like the Mac's URLSession) and adds it at the red line.
const MAX_SONG_SECS = 15 * 60;   // iPad only: decoding an hour-long mix would run the page out of memory
async function addMeme(m, lane = 'SFX') {
  if (m.secs > MAX_SONG_SECS) { flash(`“${m.name}” is too long to add on iPad (over 15 minutes). ▶ still plays it.`); return; }
  setBusy(m.detail ? `Downloading “${m.name}” (full song)…` : `Getting “${m.name}”…`);
  try {
    const r = await fetch(viaHub(m.url), withTimeout(120000)); if (!r.ok) throw new Error();
    const b = await r.blob();
    const ext = (m.url.split('?')[0].split('.').pop() || '').toLowerCase();
    const file = new File([b], `${safeName(m.name) || 'meme'}.${/^(mp3|wav|m4a|ogg|aac)$/.test(ext) ? ext : 'mp3'}`, { type: b.type && b.type !== 'application/octet-stream' ? b.type : 'audio/mpeg' });
    setBusy(null);
    await addAudioBlob(file, m.name, lane);
  } catch (e) { setBusy(null); flash('Couldn’t download that sound.'); }
}
function mediaPane() {
  const big = (label, fn) => h('button', { class: 'big', onclick: fn }, label);
  return h('div', { class: 'pane' },
    big('📥  Import Music, Videos or Pictures…', chooseFiles),
    big('🎙  Record Your Voice', toggleRecord),
    Toggle('Play the project while recording', () => S.playAlong, v => { S.playAlong = v; }).el,
    big('🔤  Add a Title', addTitle),
    big('🟪  Add a Color Card (for titles)', addColorCard),
    h('div', { class: 'hr' }),
    h('div', { class: 'caption' }, isTouch ? 'Import opens the Files app, so you can pick songs, videos or pictures saved on this iPad.' : 'Tip: you can also drag files straight onto the window.'),
    h('div', { class: 'caption' }, isTouch
      ? 'Touch: tap a clip to pick it · drag to move · drag its edges to trim · press and hold a clip for more · press and hold empty timeline space, then drag, to select many.'
      : 'Keys: Space play/pause · hold right-click + drag to select many · ⇧-click adds · ⌘A all · ⌘C copy · ⌘V paste · ⌘B split · ⌘D duplicate · Delete removes · ⌘Z undo · ← → skip'));
}

// MARK: - Inspector (Panels.swift)

let inspKey = null, inspRefs = [];
function renderInspector() {
  const k = S.selection, o = selectedObj();
  let key = 'none';
  if (o) {
    const kind = selKind(k);
    key = kind + ':' + o.id;
    if (kind === 'audio') key += `|${S.project.lanes.map(l => l.name).join(',')}`;
    if (kind === 'visual') { const i = visualIndex(o.id); key += `|${o.kind}|${o.transition === 'Cut'}|${i === S.project.visuals.length - 1}`; }
  }
  if (key === inspKey) { inspRefs.forEach(f => f()); return; }
  inspKey = key; inspRefs = [];
  const el = $('inspector');
  const scroll = el.scrollTop;
  if (!o) {
    el.replaceChildren(h('div', { class: 'headline' }, 'Nothing selected'), h('div', { class: 'dim' }, 'Tap a clip in the timeline to change its sound, effects, title or transition.'));
    return;
  }
  const kind = selKind(k);
  el.replaceChildren(...(kind === 'audio' ? audioInspector(o.id) : kind === 'visual' ? visualInspector(o.id) : titleInspector(o.id)));
  if (inspKey.split('|')[0] === (el.dataset.last || '')) el.scrollTop = scroll;
  el.dataset.last = inspKey.split('|')[0];
}
function group(title, ...kids) { return h('div', { class: 'group' }, h('div', { class: 'gt' }, title), ...kids); }
function slider(title, get, set, min, max, fmt, extra = {}) { const s = Slider({ title, get, set, min, max, fmt, ...extra }); inspRefs.push(s.refresh); return s.el; }
function nameField(get, set, multiline) {
  const el = h(multiline ? 'textarea' : 'input', { placeholder: multiline ? 'Type your title' : 'Name', rows: multiline ? 2 : undefined });
  el.value = get();
  emojiInput(el, v => set(v));
  inspRefs.push(() => { if (document.activeElement !== el && el.value !== get()) el.value = get(); });
  return h('div', { class: 'nameRow' }, el, EmojiButton(e => { set(get() + e); el.value = get(); }));
}
function infoLine(fn) { const d = h('div', { class: 'caption' }); const r = () => { d.textContent = fn(); }; r(); inspRefs.push(r); return d; }
function pickGrid(cls, options, isOn, pick) {
  const btns = options.map(o => h('button', { onclick: () => pick(o) }, typeof o === 'string' ? o : o.label));
  const r = () => btns.forEach((b, i) => b.classList.toggle('on', isOn(options[i])));
  r(); inspRefs.push(r);
  return h('div', { class: 'pgrid ' + cls }, btns);
}
function colorField(get, set) {
  const sw = ['#FFFFFF', '#FFD60A', '#FF453A', '#FF375F', '#BF5AF2', '#0A84FF', '#30D158', '#000000', '#1E1B4B', '#7C3AED', '#DB2777', '#0EA5E9', '#F59E0B', '#111111'];
  const input = h('input', { type: 'color', value: get().toLowerCase(), oninput: () => set(input.value.toUpperCase()) });
  const dots = sw.map(c => h('i', { style: { background: c }, onclick: () => { set(c); input.value = c.toLowerCase(); r(); } }));
  const r = () => { dots.forEach((d, i) => d.classList.toggle('sel', sw[i].toUpperCase() === get().toUpperCase())); if (document.activeElement !== input) input.value = get().toLowerCase(); };
  r(); inspRefs.push(r);
  return h('div', { class: 'labelRow', style: { alignItems: 'flex-start' } }, h('span', { style: { paddingTop: '6px' } }, 'Color'), h('div', { class: 'swatches', style: { justifyContent: 'flex-end', flex: 1 } }, dots, input));
}

function audioInspector(id) {
  const c = () => S.project.audio.find(x => x.id === id) || {};
  const set = fn => edit(() => { const x = S.project.audio.find(y => y.id === id); if (x) fn(x); });
  const fxS = (title, key, min, max, fmt) => slider(title, () => c().fx[key], v => set(x => { x.fx[key] = key === 'pitch' ? Math.round(v) : v; }), min, max, fmt);
  const voice = Select(VOICES.map(v => [v, v]), () => c().fx.voice, v => set(x => { x.fx.voice = v; })); inspRefs.push(voice.refresh);
  const rev = Toggle('Reverse (play backwards)', () => c().fx.reverse, v => set(x => { x.fx.reverse = v; })); inspRefs.push(rev.refresh);
  const lane = Select(S.project.lanes.map((l, i) => [i, l.name]), () => c().lane, v => set(x => { x.lane = v; })); inspRefs.push(lane.refresh);
  lane.el.style.width = '100%';
  return [
    nameField(() => c().name || '', v => set(x => { x.name = v; })),
    infoLine(() => `${timeString(c().start)} – ${timeString(clipEnd(c()))} on ${(S.project.lanes[c().lane] || {}).name || '?'}`),
    h('div', { class: 'btnrow' },
      h('button', { onclick: () => { seek(c().start); if (!S.isPlaying) togglePlay(); } }, '▶ Play'),
      h('button', { onclick: splitSelection }, '✂ Split'),
      h('button', { class: 'icon', title: 'Duplicate', onclick: duplicateSelection }, '⧉'),
      h('button', { class: 'icon danger', title: 'Delete', onclick: deleteSelection }, '🗑')),
    group('Sound',
      slider('Volume', () => c().volume, v => set(x => { x.volume = v; }), 0, 1, v => `${Math.round(v * 100)}%`),
      fxS('Louder (Boost)', 'gain', 0, 12, v => `+${Math.round(v)} dB`),
      slider('Fade In', () => c().fadeIn, v => set(x => { x.fadeIn = v; }), 0, 5, v => `${v.toFixed(1)}s`),
      slider('Fade Out', () => c().fadeOut, v => set(x => { x.fadeOut = v; }), 0, 5, v => `${v.toFixed(1)}s`)),
    group('Remix Presets', pickGrid('', PRESETS.map(p => ({ label: p.name, fx: p.fx })), o => fxEqual(c().fx, o.fx), o => { checkpoint(); set(x => { x.fx = JSON.parse(JSON.stringify(o.fx)); }); })),
    group('Effects',
      fxS('Speed', 'speed', 0.5, 2, v => `${v.toFixed(2)}x`),
      fxS('Pitch', 'pitch', -12, 12, v => { const r = Math.round(v); return (r > 0 ? '+' : '') + r; }),
      fxS('Reverb', 'reverb', 0, 100, v => `${Math.round(v)}%`),
      fxS('Echo', 'echo', 0, 100, v => `${Math.round(v)}%`),
      fxS('Distortion', 'distortion', 0, 100, v => `${Math.round(v)}%`),
      fxS('Bass Boost', 'bass', 0, 15, v => `+${Math.round(v)} dB`),
      h('div', { class: 'labelRow' }, h('span', null, 'Voice'), voice.el),
      rev.el,
      (() => { const b = h('button', { onclick: () => { checkpoint(); set(x => { x.fx = DEFAULT_FX(); }); } }, 'Remove All Effects'); const r = () => b.classList.toggle('hidden', fxNeutral(c().fx)); r(); inspRefs.push(r); return b; })()),
    group('Track', lane.el),
  ];
}
function visualInspector(id) {
  const v = () => S.project.visuals.find(x => x.id === id) || {};
  const set = fn => edit(() => { const x = S.project.visuals.find(y => y.id === id); if (x) fn(x); });
  const start = () => { const i = visualIndex(id); return i >= 0 ? visualStarts(S.project)[i] : 0; };
  const cur = v(), i = visualIndex(id);
  const maxLen = () => v().kind === 'video' ? Math.max(0.5, v().sourceDuration - v().trimIn) : MAX_STILL;
  const left = h('button', { class: 'icon', title: 'Move earlier', onclick: () => moveVisual(id, -1) }, '←');
  const right = h('button', { class: 'icon', title: 'Move later', onclick: () => moveVisual(id, 1) }, '→');
  inspRefs.push(() => { const k = visualIndex(id); left.disabled = k === 0; right.disabled = k === S.project.visuals.length - 1; });
  inspRefs[inspRefs.length - 1]();
  return [
    nameField(() => v().name || '', val => set(x => { x.name = val; })),
    infoLine(() => `${v().kind === 'video' ? 'Video' : v().kind === 'image' ? 'Picture' : 'Color card'} · ${timeString(start())} – ${timeString(start() + v().length)}`),
    h('div', { class: 'btnrow' },
      h('button', { onclick: () => { seek(start()); if (!S.isPlaying) togglePlay(); } }, '▶ Play'), left, right,
      h('button', { class: 'icon', title: 'Split at the red line', onclick: splitSelection }, '✂'),
      h('button', { class: 'icon', title: 'Duplicate', onclick: duplicateSelection }, '⧉'),
      h('button', { class: 'icon danger', title: 'Delete', onclick: deleteSelection }, '🗑')),
    group('Length',
      slider('Shows for', () => v().length, val => set(x => { x.length = val; }), 0.3, () => Math.max(0.31, Math.min(maxLen(), v().kind === 'video' ? maxLen() : 30)), val => `${val.toFixed(1)}s`),
      cur.kind === 'video' ? slider('Start inside video', () => v().trimIn, t => set(x => { x.trimIn = t; x.length = Math.min(x.length, x.sourceDuration - t); }), 0, () => Math.max(0.01, v().sourceDuration - 0.3), val => `${val.toFixed(1)}s`) : null,
      cur.kind === 'video' ? slider('Video’s own sound', () => v().videoVolume, val => set(x => { x.videoVolume = val; }), 0, 1, val => `${Math.round(val * 100)}%`) : null,
      cur.kind === 'color' ? colorField(() => v().colorHex, c => set(x => { x.colorHex = c; })) : null),
    group('Transition to Next',
      pickGrid('w120', TRANSITIONS.map(([n, ic]) => ({ label: `${ic}  ${n}`, n })), o => v().transition === o.n, o => set(x => { x.transition = o.n; })),
      cur.transition !== 'Cut' ? slider('Transition length', () => v().transitionLength, val => set(x => { x.transitionLength = val; }), 0.2, 2.5, val => `${val.toFixed(1)}s`) : null,
      i === S.project.visuals.length - 1 ? h('div', { class: 'caption' }, 'Add another video or picture after this to see the transition.') : null),
  ];
}
function titleInspector(id) {
  const t = () => S.project.titles.find(x => x.id === id) || {};
  const set = fn => edit(() => { const x = S.project.titles.find(y => y.id === id); if (x) fn(x); });
  const pos = Seg(TITLE_POS.map(p => [p, p]), () => t().position, v => set(x => { x.position = v; })); inspRefs.push(pos.refresh);
  return [
    h('div', { class: 'headline' }, 'Title'),
    nameField(() => t().text || '', v => set(x => { x.text = v; }), true),
    h('div', { class: 'caption' }, 'Tip: tap 😀 to pick emojis, or type codes like :fire: :skull: :goat: :moai:'),
    h('div', { class: 'btnrow' },
      h('button', { onclick: () => { seek(t().start); if (!S.isPlaying) togglePlay(); } }, '▶ Play'),
      h('button', { class: 'icon', title: 'Split at the red line', onclick: splitSelection }, '✂'),
      h('button', { class: 'icon', title: 'Duplicate', onclick: duplicateSelection }, '⧉'),
      h('button', { class: 'icon danger', title: 'Delete', onclick: deleteSelection }, '🗑')),
    group('Style',
      pickGrid('w120', TITLE_STYLES, s => t().style === s, s => set(x => { x.style = s; })),
      colorField(() => t().colorHex, c => set(x => { x.colorHex = c; })),
      slider('Size', () => t().size, v => set(x => { x.size = v; }), 0.4, 2, v => `${Math.round(v * 100)}%`),
      h('div', { class: 'labelRow' }, h('span', null, 'Where'), pos.el)),
    group('Animation', pickGrid('w90', TITLE_ANIMS, a => t().animation === a, a => set(x => { x.animation = a; }))),
    group('Timing',
      slider('Starts at', () => t().start, v => set(x => { x.start = v; }), 0, () => Math.max(1, projDuration(S.project) + 10), timeString),
      slider('Shows for', () => t().duration, v => set(x => { x.duration = v; }), 0.3, 20, v => `${v.toFixed(1)}s`)),
  ];
}

// MARK: - Timeline (Timeline.swift)

const LANE_H = 58, RULER = 26;
let headKey = null;
function renderHeaders() {
  const p = S.project, key = p.lanes.map(l => l.id + (l.muted ? 'm' : '')).join(',');
  const el = $('tlHeaders');
  if (key === headKey) {
    el.querySelectorAll('input[data-lane]').forEach(inp => { const l = p.lanes[+inp.dataset.lane]; if (l && document.activeElement !== inp && inp.value !== l.name) inp.value = l.name; });
    return;
  }
  headKey = key;
  el.replaceChildren(
    h('div', { class: 'ruler' }),
    h('div', { class: 'h' }, '🎬 Video'), h('div', { class: 'h' }, '🔤 Titles'),
    p.lanes.map((l, i) => {
      const inp = h('input', { 'data-lane': i, value: l.name, placeholder: 'Name' });
      emojiInput(inp, v => edit(pp => { if (pp.lanes[i]) pp.lanes[i].name = v; }));
      const row = h('div', { class: 'h' }, h('span', { class: 'ldot', style: { background: laneColor(i) } }), inp,
        h('button', { class: l.muted ? 'muted' : '', title: l.muted ? 'Unmute' : 'Mute this track', onclick: () => edit(pp => { pp.lanes[i].muted = !pp.lanes[i].muted; }) }, l.muted ? '🔇' : '🔊'));
      onLongPress(row, (x, y) => showMenu(x, y, [{ label: 'Delete Track (and its clips)', danger: true, action: () => deleteLane(i) }]));
      return row;
    }),
    h('button', { class: 'add', onclick: () => edit(pp => pp.lanes.push({ id: uuid(), name: `Track ${pp.lanes.length + 1}`, muted: false })) }, '＋ Add Track'));
}
function deleteLane(lane) {
  checkpoint();
  edit(p => {
    if (!p.lanes[lane]) return;
    p.audio = p.audio.filter(c => c.lane !== lane);
    for (const c of p.audio) if (c.lane > lane) c.lane--;
    p.lanes.splice(lane, 1);
  });
  validateSelection(); render();
}

function clipRects() {
  const p = S.project, out = [], starts = visualStarts(p), pps = S.pps;
  p.visuals.forEach((v, i) => out.push({ k: 'visual:' + v.id, x: starts[i] * pps, y: RULER + 4, w: Math.max(8, v.length * pps), h: LANE_H - 8 }));
  for (const t of p.titles) out.push({ k: 'title:' + t.id, x: t.start * pps, y: RULER + LANE_H + 7, w: Math.max(10, t.duration * pps), h: LANE_H - 14 });
  for (const c of p.audio) out.push({ k: 'audio:' + c.id, x: c.start * pps, y: RULER + 2 * LANE_H + c.lane * LANE_H + 4, w: Math.max(6, clipDur(c) * pps), h: LANE_H - 8 });
  return out;
}
const intersects = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
let drag = null;

function tlSize() {
  const p = S.project;
  const width = Math.max(1600, (projDuration(p) + 30) * S.pps, $('tlH').clientWidth);
  const height = RULER + LANE_H * (2 + p.lanes.length) + 60;
  return { width, height };
}
function drawTimeline() {
  const p = S.project, tlH = $('tlH'), content = $('tlContent'), cv = $('tlCanvas');
  if (!tlH.clientWidth) return;
  const { width, height } = tlSize();
  if (content.style.width !== width + 'px') content.style.width = width + 'px';
  if (content.style.height !== height + 'px') content.style.height = height + 'px';
  const vw = tlH.clientWidth, dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(vw * dpr) || cv.height !== Math.round(height * dpr)) { cv.width = Math.round(vw * dpr); cv.height = Math.round(height * dpr); cv.style.width = vw + 'px'; cv.style.height = height + 'px'; }
  const g = cv.getContext('2d'), sl = tlH.scrollLeft, pps = S.pps;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#171717'; g.fillRect(0, 0, vw, height);
  g.translate(-sl, 0);
  const x0 = sl, x1 = sl + vw;
  // Ruler
  g.fillStyle = '#212121'; g.fillRect(x0, 0, vw, RULER);
  const step = pps >= 90 ? 1 : pps >= 45 ? 2 : pps >= 20 ? 5 : 10, minor = step / (step >= 5 ? 5 : 2);
  g.font = '10px -apple-system, Helvetica, Arial, sans-serif'; g.textBaseline = 'middle';
  for (let t = Math.floor(x0 / pps / step) * step; t * pps < x1; t += minor) {
    const x = t * pps, major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
    g.fillStyle = major ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.25)';
    g.fillRect(x, major ? 12 : 18, 1, major ? 14 : 8);
    if (major) { g.fillStyle = 'rgba(235,235,245,0.6)'; g.fillText(`${Math.floor(t / 60)}:${String(Math.round(t) % 60).padStart(2, '0')}`, x + 3, 7); }
  }
  // Rows
  const rowLine = y => { g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(x0, y - 1, vw, 1); };
  rowLine(RULER + LANE_H); rowLine(RULER + 2 * LANE_H);
  p.lanes.forEach((l, i) => { const y = RULER + (2 + i) * LANE_H; if (i % 2 === 0) { g.fillStyle = 'rgba(255,255,255,0.025)'; g.fillRect(x0, y, vw, LANE_H); } rowLine(y + LANE_H); });
  g.font = '12px -apple-system, Helvetica, Arial, sans-serif';
  g.fillStyle = 'rgba(235,235,245,0.3)';
  if (!p.visuals.length) g.fillText(isTouch ? 'Bring in videos or pictures with 📁 Media' : 'Drop videos or pictures here, or use 📁 Media', x0 + 12, RULER + LANE_H / 2);
  if (!p.titles.length) g.fillText('Press “T Title” to add words on screen', x0 + 12, RULER + LANE_H * 1.5);

  const starts = visualStarts(p), rects = clipRects(), byKey = new Map(rects.map(r => [r.k, r]));
  const vis = r => r.x + r.w >= x0 - 20 && r.x <= x1 + 20;
  // Video row
  p.visuals.forEach((v, i) => {
    const r0 = byKey.get('visual:' + v.id), dx = drag && drag.op === 'reorder' && drag.id === v.id ? drag.dx : 0;
    const r = { ...r0, x: r0.x + dx }; if (!vis(r)) return;
    const sel = isSelected('visual:' + v.id);
    g.save();
    if (dx) { g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 8; }
    roundRect(g, r.x, r.y, r.w, r.h, 6); g.fillStyle = v.kind === 'color' ? v.colorHex : rgba('#bf5af2', 0.55); g.fill();
    g.shadowBlur = 0;
    const th = v.file && thumbs.get(v.file);
    if (th) { g.save(); roundRect(g, r.x, r.y, r.w, r.h, 6); g.clip(); g.globalAlpha = 0.85; const iw = th.naturalWidth || th.width, ih = th.naturalHeight || th.height, f = Math.max(r.w / iw, r.h / ih); g.drawImage(th, r.x + (r.w - iw * f) / 2, r.y + (r.h - ih * f) / 2, iw * f, ih * f); g.restore(); }
    else if (v.file) loadVisual(v);
    label(g, (v.kind === 'video' ? '🎞 ' : v.kind === 'image' ? '🖼 ' : '🎨 ') + v.name, r, 0.45);
    roundRect(g, r.x, r.y, r.w, r.h, 6); g.lineWidth = sel ? 2 : 1; g.strokeStyle = sel ? '#fff' : 'rgba(0,0,0,0.4)'; g.stroke();
    handle(g, r.x + r.w - 5, r.y + r.h / 2);
    g.restore();
  });
  p.visuals.forEach((v, i) => {
    if (i + 1 >= p.visuals.length) return;
    const x = (starts[i] + v.length - overlap(p, i) / 2) * pps, y = RULER + LANE_H / 2;
    if (x < x0 - 20 || x > x1 + 20) return;
    g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fillStyle = 'rgba(0,0,0,0.8)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 12px -apple-system, Helvetica, sans-serif'; g.textAlign = 'center'; g.fillText(TRANSITIONS.find(t => t[0] === v.transition)[1], x, y + 1); g.textAlign = 'left';
  });
  // Titles
  for (const t of p.titles) {
    const r = byKey.get('title:' + t.id); if (!vis(r)) continue;
    const gr = g.createLinearGradient(r.x, 0, r.x + r.w, 0); gr.addColorStop(0, rgba('#bf5af2', 0.8)); gr.addColorStop(1, rgba('#ff375f', 0.8));
    roundRect(g, r.x, r.y, r.w, r.h, 6); g.fillStyle = gr; g.fill();
    g.save(); roundRect(g, r.x, r.y, r.w, r.h, 6); g.clip();
    g.fillStyle = '#fff'; g.font = 'bold 11px -apple-system, Helvetica, sans-serif'; g.fillText('T  ' + emojify(t.text).replace(/\n/g, ' '), r.x + 6, r.y + r.h / 2);
    g.restore();
    if (isSelected('title:' + t.id)) { roundRect(g, r.x, r.y, r.w, r.h, 6); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); }
    handle(g, r.x + r.w - 5, r.y + r.h / 2);
  }
  // Audio
  for (const c of p.audio) {
    const r = byKey.get('audio:' + c.id); if (!vis(r)) continue;
    const col = laneColor(c.lane), sel = isSelected('audio:' + c.id), muted = p.lanes[c.lane] && p.lanes[c.lane].muted;
    g.save(); g.globalAlpha = muted ? 0.35 : 1;
    roundRect(g, r.x, r.y, r.w, r.h, 6); g.fillStyle = rgba(col, 0.35); g.fill();
    g.save(); roundRect(g, r.x, r.y, r.w, r.h, 6); g.clip();
    drawWave(g, c, r, col, x0, x1);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    if (c.fadeIn > 0) { g.beginPath(); g.moveTo(r.x, r.y); g.lineTo(r.x + c.fadeIn * pps, r.y); g.lineTo(r.x, r.y + r.h); g.fill(); }
    if (c.fadeOut > 0) { g.beginPath(); g.moveTo(r.x + r.w, r.y); g.lineTo(r.x + r.w - c.fadeOut * pps, r.y); g.lineTo(r.x + r.w, r.y + r.h); g.fill(); }
    label(g, c.name + (fxNeutral(c.fx) ? '' : '  ✨'), r, 0.35);
    g.restore();
    roundRect(g, r.x, r.y, r.w, r.h, 6); g.lineWidth = sel ? 2 : 1; g.strokeStyle = sel ? '#fff' : rgba(col, 0.9); g.stroke();
    handle(g, r.x + 5, r.y + r.h / 2); handle(g, r.x + r.w - 5, r.y + r.h / 2);
    g.restore();
  }
  // Playhead
  const px = S.currentTime * pps, ph = RULER + LANE_H * (2 + p.lanes.length);
  g.fillStyle = '#ff3b30'; g.fillRect(px - 1, 0, 2, ph);
  g.beginPath(); g.moveTo(px - 6, 0); g.lineTo(px + 6, 0); g.lineTo(px, 9); g.closePath(); g.fill();
  if (S.selectBox) { const b = S.selectBox; g.fillStyle = 'rgba(10,132,255,0.15)'; g.fillRect(b.x, b.y, b.w, b.h); g.strokeStyle = '#0a84ff'; g.lineWidth = 1; g.strokeRect(b.x + 0.5, b.y + 0.5, b.w, b.h); }
}
function label(g, text, r, bg) {
  g.font = 'bold 11px -apple-system, Helvetica, sans-serif';
  const maxW = Math.max(0, r.w - 14); if (maxW < 8) return;
  let t = text; while (t.length > 1 && g.measureText(t).width > maxW) t = t.slice(0, -2) + '…';
  const w = Math.min(maxW, g.measureText(t).width) + 10;
  g.fillStyle = `rgba(0,0,0,${bg})`; roundRect(g, r.x + 3, r.y + 3, w, 18, 4); g.fill();
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(t, r.x + 8, r.y + 12.5);
}
function handle(g, x, y) { g.fillStyle = 'rgba(255,255,255,0.7)'; roundRect(g, x - 1.5, y - 9, 3, 18, 1.5); g.fill(); }
function drawWave(g, c, r, col, x0, x1) {
  const peaks = peaksMap.get(c.file); if (!peaks) { ensureDecoded(c.file); return; }
  const a = Math.max(0, Math.floor(c.trimIn * 100)), b = Math.min(peaks.length, Math.floor((c.trimIn + c.length) * 100));
  if (b <= a) return;
  const mainW = r.w * (c.length / c.fx.speed) / clipDur(c), mid = r.y + r.h / 2 + 6;
  g.fillStyle = rgba(col, 0.95);
  const start = Math.max(0, Math.floor((x0 - r.x) / 2) * 2), end = Math.min(mainW, x1 - r.x);
  for (let x = start; x < end; x += 2) {
    let k = x / mainW * (b - a); if (c.fx.reverse) k = (b - a - 1) - k;
    const pk = peaks[Math.min(b - 1, a + Math.max(0, Math.floor(k)))] * Math.min(1, c.volume);
    const hh = Math.max(0.5, pk * (r.h - 16) / 2);
    g.fillRect(r.x + x, mid - hh, 1.2, hh * 2);
  }
}

// Timeline touch & mouse
function tlPoint(e) { const r = $('tlContent').getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function hitTest(x, y, touch) {
  if (y < RULER) return { type: 'ruler' };
  const p = S.project, rects = clipRects(), hw = touch ? 16 : 9;
  for (let i = rects.length - 1; i >= 0; i--) {
    const r = rects[i]; if (selKind(r.k) !== 'audio') continue;
    if (x >= r.x - (touch ? 4 : 0) && x <= r.x + r.w + (touch ? 4 : 0) && y >= r.y && y <= r.y + r.h) {
      const e = Math.min(hw, r.w / 3);
      if (x <= r.x + e) return { type: 'handle', k: r.k, side: 'left' };
      if (x >= r.x + r.w - e) return { type: 'handle', k: r.k, side: 'right' };
      return { type: 'clip', k: r.k };
    }
  }
  for (const r of rects.slice().reverse()) {
    if (selKind(r.k) !== 'title') continue;
    if (x >= r.x && x <= r.x + r.w + (touch ? 4 : 0) && y >= r.y && y <= r.y + r.h) return x >= r.x + r.w - Math.min(hw, r.w / 3) ? { type: 'handle', k: r.k, side: 'right' } : { type: 'clip', k: r.k };
  }
  const starts = visualStarts(p);
  for (let i = 0; i + 1 < p.visuals.length; i++) {
    const bx = (starts[i] + p.visuals[i].length - overlap(p, i) / 2) * S.pps, by = RULER + LANE_H / 2;
    if (Math.hypot(x - bx, y - by) <= (touch ? 16 : 12)) return { type: 'badge', k: 'visual:' + p.visuals[i].id };
  }
  for (const r of rects.slice().reverse()) {
    if (selKind(r.k) !== 'visual') continue;
    if (x >= r.x && x <= r.x + r.w + (touch ? 4 : 0) && y >= r.y && y <= r.y + r.h) return x >= r.x + r.w - Math.min(hw, r.w / 3) ? { type: 'handle', k: r.k, side: 'right' } : { type: 'clip', k: r.k };
  }
  return { type: 'empty' };
}
function clipMenu(k, x, y) {
  menuSelect(k);
  const kind = selKind(k), id = selId(k), pasteItem = { label: 'Paste at Red Line', action: paste, disabled: !S.clipboard };
  const common = [{ label: 'Copy', action: () => { menuSelect(k); copySelection(); } }, { label: 'Cut', action: () => { menuSelect(k); cutSelection(); } }];
  let items;
  if (kind === 'audio') items = [{ label: 'Play From Here', action: () => { const c = selectedObj(k); seek(c.start); if (!S.isPlaying) togglePlay(); } }, { label: 'Split at Red Line', action: () => { select1(k); splitSelection(); } }, ...common, pasteItem, { label: 'Duplicate', action: () => { select1(k); duplicateSelection(); } }, '-', { label: 'Delete', danger: true, action: () => { menuSelect(k); deleteSelection(); } }];
  else if (kind === 'visual') items = [{ label: 'Move Earlier', action: () => moveVisual(id, -1) }, { label: 'Move Later', action: () => moveVisual(id, 1) }, ...common, { label: 'Duplicate', action: () => { select1(k); duplicateSelection(); } }, '-', { label: 'Delete', danger: true, action: () => { menuSelect(k); deleteSelection(); } }];
  else items = [...common, pasteItem, { label: 'Duplicate', action: () => { select1(k); duplicateSelection(); } }, { label: 'Delete', danger: true, action: () => { menuSelect(k); deleteSelection(); } }];
  showMenu(x, y, items);
}
function startBox(pt) { drag = { op: 'box', x0: pt.x, y0: pt.y }; S.selectBox = { x: pt.x, y: pt.y, w: 0, h: 0 }; drawTimeline(); }
function tlPointerDown(e) {
  if (document.querySelector('.menu')) return;
  const touch = e.pointerType !== 'mouse', pt = tlPoint(e), hit = hitTest(pt.x, pt.y, touch);
  if (document.activeElement && document.activeElement.blur && document.activeElement !== document.body) document.activeElement.blur();
  if (e.button === 2) {
    e.preventDefault();
    if (hit.type === 'clip' || hit.type === 'handle') clipMenu(hit.k, e.clientX, e.clientY);
    else if (hit.type === 'empty') startBox(pt);
    return;
  }
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  if (hit.type === 'ruler') { drag = { op: 'scrub' }; seek(pt.x / S.pps); return; }
  drag = { op: 'press', hit, x0: pt.x, y0: pt.y, touch, mods: { shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey }, cx: e.clientX, cy: e.clientY };
  if (hit.type === 'empty' && !touch && e.shiftKey) startBox(pt);
  if (touch) drag.timer = setTimeout(() => {
    if (!drag || drag.op !== 'press') return;
    if (hit.type === 'clip' || hit.type === 'handle') { const d = drag; drag = null; clipMenu(d.hit.k, d.cx, d.cy); }
    else if (hit.type === 'empty') startBox({ x: drag.x0, y: drag.y0 });
  }, 480);
}
function beginOp(d) {
  const hit = d.hit, k = hit.k, kind = k && selKind(k), id = k && selId(k);
  if (hit.type === 'clip') {
    if (kind === 'visual') { select1(k); return { op: 'reorder', id, dx: 0 }; }
    if (S.picked.has(k)) { S.selection = k; beginGroupMove(); return { op: 'group' }; }
    checkpoint(); select1(k);
    return { op: kind === 'audio' ? 'moveAudio' : 'moveTitle', id, orig: JSON.parse(JSON.stringify(selectedObj(k))) };
  }
  if (hit.type === 'handle') {
    checkpoint(); select1(k);
    const orig = JSON.parse(JSON.stringify(selectedObj(k)));
    if (kind === 'audio') return { op: hit.side === 'left' ? 'trimLeft' : 'trimRight', id, orig };
    if (kind === 'title') return { op: 'resizeTitle', id, orig };
    return { op: 'visualLength', id, orig };
  }
  return null;
}
function tlPointerMove(e) {
  if (!drag) return;
  const pt = tlPoint(e);
  if (drag.op === 'scrub') { seek(pt.x / S.pps); return; }
  if (drag.op === 'box') {
    const b = { x: Math.min(drag.x0, pt.x), y: Math.min(drag.y0, pt.y), w: Math.abs(pt.x - drag.x0), h: Math.abs(pt.y - drag.y0) };
    S.selectBox = b;
    selectSet(new Set(clipRects().filter(r => intersects(r, b)).map(r => r.k)), null);
    return;
  }
  if (drag.op === 'press') {
    const dist = Math.hypot(pt.x - drag.x0, pt.y - drag.y0);
    if (dist < (drag.touch ? 6 : 3)) return;
    clearTimeout(drag.timer);
    if (drag.hit.type === 'empty' || drag.hit.type === 'badge') { drag.moved = true; return; }
    const op = beginOp(drag); if (!op) return;
    drag = Object.assign(op, { x0: drag.x0, y0: drag.y0 });
  }
  const dx = pt.x - drag.x0, dt = dx / S.pps, lanes = Math.round((pt.y - drag.y0) / LANE_H);
  const o = drag.orig;
  switch (drag.op) {
    case 'group': groupMove(dt, lanes); break;
    case 'reorder': drag.dx = dx; drawTimeline(); break;
    case 'moveAudio': edit(p => { const c = p.audio.find(x => x.id === drag.id); if (!c) return; c.start = Math.max(0, o.start + dt); c.lane = clamp(o.lane + lanes, 0, p.lanes.length - 1); }); break;
    case 'moveTitle': edit(p => { const t = p.titles.find(x => x.id === drag.id); if (t) t.start = Math.max(0, o.start + dt); }); break;
    case 'resizeTitle': edit(p => { const t = p.titles.find(x => x.id === drag.id); if (t) t.duration = Math.max(0.3, o.duration + dt); }); break;
    case 'visualLength': edit(p => { const v = p.visuals.find(x => x.id === drag.id); if (!v) return; const maxLen = v.kind === 'video' ? o.sourceDuration - o.trimIn : MAX_STILL; v.length = Math.min(maxLen, Math.max(0.3, o.length + dt)); }); break;
    case 'trimLeft': edit(p => {
      const c = p.audio.find(x => x.id === drag.id); if (!c) return;
      let d = dt * o.fx.speed;
      if (o.fx.reverse) { d = Math.min(d, o.length - 0.05); d = Math.max(d, -(o.sourceDuration - o.trimIn - o.length)); c.length = o.length - d; }
      else { d = clamp(d, -o.trimIn, o.length - 0.05); c.trimIn = o.trimIn + d; c.length = o.length - d; }
      c.start = Math.max(0, o.start + d / o.fx.speed);
    }); break;
    case 'trimRight': edit(p => {
      const c = p.audio.find(x => x.id === drag.id); if (!c) return;
      let d = dt * o.fx.speed;
      if (o.fx.reverse) { d = clamp(d, -(o.length - 0.05), o.trimIn); c.trimIn = o.trimIn - d; }
      else d = clamp(d, -(o.length - 0.05), o.sourceDuration - o.trimIn - o.length);
      c.length = o.length + d;
    }); break;
  }
}
function tlPointerUp(e) {
  if (!drag) return;
  const d = drag; drag = null;
  clearTimeout(d.timer);
  const cancelled = e.type === 'pointercancel';
  if (d.op === 'press' && !cancelled && !d.moved) {
    if (d.hit.type === 'badge') select1(d.hit.k);
    else if (d.hit.type === 'clip' || d.hit.type === 'handle') click(d.hit.k, d.mods);
    else if (d.hit.type === 'empty') { select1(null); seek(d.x0 / S.pps); }
  } else if (d.op === 'reorder') {
    const p = S.project, starts = visualStarts(p), i = visualIndex(d.id), v = p.visuals[i];
    if (v) {
      const center = starts[i] + v.length / 2 + d.dx / S.pps;
      let target = 0;
      p.visuals.forEach((w, k) => { if (w.id !== d.id && center > starts[k] + w.length / 2) target++; });
      if (target !== i) { checkpoint(); edit(pp => { const [m] = pp.visuals.splice(i, 1); pp.visuals.splice(Math.min(target, pp.visuals.length), 0, m); }); }
    }
    drawTimeline();
  } else if (d.op === 'box') {
    const b = S.selectBox; S.selectBox = null;
    if (!b || (b.w < 3 && b.h < 3)) select1(null);
    else if (S.picked.size > 1) flash(`Selected ${S.picked.size} clips. Copy · drag to move · Delete removes.`);
    drawTimeline();
  }
  groupOrig = null;
}

// MARK: - Keyboard

document.addEventListener('keydown', e => {
  const tgt = e.target, typing = tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable);
  if (e.key === 'Escape') { if (document.querySelector('.menu')) { closeMenu(); return; } if ($('overlay').dataset.kind === 'sheet') { $('overlay').classList.add('hidden'); $('overlay').dataset.kind = ''; return; } }
  if (typing) return;
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  if (mod && !e.altKey) {
    const map = {
      z: () => (e.shiftKey ? redo() : undo()), c: () => S.selection && copySelection(), x: () => S.selection && cutSelection(), v: () => S.clipboard && paste(), a: selectAll,
      b: splitSelection, d: duplicateSelection, t: addTitle, e: exportCmd, s: () => { saveNow(); flash('Saved inside Remix Studio.'); }, i: chooseFiles, o: showProjects, r: toggleRecord,
      '=': () => { S.pps = Math.min(400, S.pps * 1.4); render(); }, '+': () => { S.pps = Math.min(400, S.pps * 1.4); render(); }, '-': () => { S.pps = Math.max(8, S.pps / 1.4); render(); },
      enter: togglePlay, backspace: deleteSelection,
    };
    if (map[k]) { e.preventDefault(); map[k](); }
    return;
  }
  if (e.altKey) return;
  switch (e.key) {
    case ' ': e.preventDefault(); togglePlay(); break;
    case 'Escape': if (S.selection) { select1(null); } break;
    case 'Backspace': case 'Delete': e.preventDefault(); deleteSelection(); break;
    case 'ArrowLeft': e.preventDefault(); seek(S.currentTime - 1); break;
    case 'ArrowRight': e.preventDefault(); seek(S.currentTime + 1); break;
  }
});

// MARK: - Setup

function setupTimeline() {
  const c = $('tlContent');
  c.addEventListener('pointerdown', tlPointerDown);
  addEventListener('pointermove', tlPointerMove);
  addEventListener('pointerup', tlPointerUp);
  addEventListener('pointercancel', tlPointerUp);
  c.addEventListener('contextmenu', e => e.preventDefault());
  // A finger on a clip or the ruler drags it; on empty space it scrolls (until a long press starts a box).
  c.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0], pt = tlPoint(t), hit = hitTest(pt.x, pt.y, true);
    if (hit.type !== 'empty') e.preventDefault();
  }, { passive: false });
  c.addEventListener('touchmove', e => { if (drag && drag.op !== 'press') e.preventDefault(); else if (drag && drag.op === 'press' && drag.hit.type !== 'empty') e.preventDefault(); }, { passive: false });
  $('tlH').addEventListener('scroll', () => drawTimeline(), { passive: true });
  $('tlH').addEventListener('wheel', e => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const tlH = $('tlH'), rect = tlH.getBoundingClientRect(), mx = e.clientX - rect.left, t = (tlH.scrollLeft + mx) / S.pps;
    S.pps = clamp(S.pps * Math.exp(-e.deltaY * 0.01), 8, 400);
    drawTimeline(); tlH.scrollLeft = t * S.pps - mx; refreshTop();
  }, { passive: false });
  new ResizeObserver(() => { drawTimeline(); drawPreview(); }).observe($('timeline'));
}
function setupSplitter() {
  const sp = $('splitter'), saved = +localStorage.getItem('rs.tlh');
  const setH = v => { const max = innerHeight - 56 - 10 - 260; v = clamp(v, 160, Math.max(160, max)); document.documentElement.style.setProperty('--tlh', v + 'px'); return v; };
  if (saved) setH(saved); else setH(Math.round(innerHeight * 0.36));
  sp.addEventListener('pointerdown', e => {
    e.preventDefault(); sp.setPointerCapture(e.pointerId);
    const y0 = e.clientY, h0 = $('timeline').getBoundingClientRect().height;
    const mv = ev => { const v = setH(h0 - (ev.clientY - y0)); localStorage.setItem('rs.tlh', v); drawTimeline(); };
    const up = () => { sp.removeEventListener('pointermove', mv); sp.removeEventListener('pointerup', up); };
    sp.addEventListener('pointermove', mv); sp.addEventListener('pointerup', up);
  });
}
function setupDrop() {
  let depth = 0;
  const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  addEventListener('dragenter', e => { if (!hasFiles(e)) return; e.preventDefault(); depth++; $('dropHint').classList.remove('hidden'); });
  addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) $('dropHint').classList.add('hidden'); });
  addEventListener('drop', e => { e.preventDefault(); depth = 0; $('dropHint').classList.add('hidden'); if (e.dataTransfer && e.dataTransfer.files.length) importFiles(Array.from(e.dataTransfer.files)); });
  $('filePicker').addEventListener('change', e => { const f = Array.from(e.target.files || []); if (f.length) importFiles(f); });
}

async function init() {
  buildTop(); renderSidebar(); setupTimeline(); setupSplitter(); setupDrop();
  $('preview').addEventListener('click', e => { if (e.target.closest('#screen, #previewHint, #preview')) togglePlay(); });
  addEventListener('resize', () => render());
  addEventListener('pagehide', () => saveNow());
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
  let list = [];
  try { list = await DB.allProjects(); } catch (e) {}
  const last = localStorage.getItem('rs.last');
  const p = list.find(x => x.id === last) || list[0];
  if (p) S.project = p; else await saveNow();
  render(); loadProjectMedia();
}
window.RS = { S, edit, select1, seek, togglePlay, renderMix, exportWAV, projDuration };
init();
