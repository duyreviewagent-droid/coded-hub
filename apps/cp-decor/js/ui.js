// Decor UI (port of Views.swift, Inspector.swift, Theme.swift, FullScreen.swift, App.swift menus + keys).
import {
  clamp, clone, ASPECTS, aspectSize, timecode, pct, secs, signed, fmtNum, LOOK_GROUPS, PRESETS, presetNamed, TRANSITIONS, TRANS,
  MOMENTS, MOM, FONTS, fontCSS, ANIMS, TITLE_STYLES, SWATCHES, LIBRARY, FITS, COLOR_KEYS, EFFECT_KEYS, NEUTRAL, clipLength, starts, videoDuration,
} from './model.js';
import { icon } from './icons.js';
import { Player } from './player.js';
import { Timeline, TL } from './timeline.js';
import * as media from './media.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

// MARK: action / slider registries (positional ids survive re-renders, so a tap that spans a redraw still lands)

const reg = {};
let cur = null;
function begin(name) { cur = reg[name] = { name, acts: [], sliders: [], wheels: [] }; }
const A = fn => `data-a="${cur.name}:${cur.acts.push(fn) - 1}"`;

// MARK: drawn controls (Theme.swift)

function sectionHeader(t, trailing = '') {
  return `<div class="sh"><span>${esc(t.toUpperCase())}</span><span class="flex"></span>${trailing}</div>`;
}
const card = inner => `<div class="card">${inner}</div>`;
function slider(o) {
  const { label, value, min, max, def = 0, fmt = signed, tint = null, set } = o;
  const id = cur.sliders.push({ min, max, def, set }) - 1;
  const span = max - min;
  const f = (clamp(value, min, max) - min) / span * 100, f0 = (def - min) / span * 100;
  const changed = Math.abs(value - def) > 0.0001;
  const reset = changed && label ? `<button class="slreset" ${A(() => set(def))}>${icon('uturn', 9, 2.6)}</button>` : '';
  return `<div class="sl">${label !== '' ? `<div class="slh"><span class="sll">${esc(label)}</span><span class="flex"></span>${reset}<span class="slv${changed ? ' on' : ''}">${esc(fmt(value))}</span></div>` : ''}
    <div class="slt" data-s="${cur.name}:${id}"><div class="sltr"></div><div class="slf" style="left:${Math.min(f, f0)}%;width:${Math.abs(f - f0)}%;${tint ? 'background:' + tint : ''}"></div><div class="slk" style="left:${f}%"></div></div></div>`;
}
function chip(label, { ic = null, on = false, act, cls = '' } = {}) {
  return `<button class="chip${on ? ' on' : ''} ${cls}" ${A(act)}>${ic ? icon(ic, 10, 2.2) : ''}<span>${esc(label)}</span></button>`;
}
function toolBtn(ic, label, act, { tint = null, prominent = false, title = '', cls = '', dis = false } = {}) {
  return `<button class="tool${prominent ? ' prom' : ''}${label ? '' : ' sq'} ${cls}" ${dis ? 'style="opacity:.4"' : ''} title="${esc(title || label || '')}" ${A(act)} ${tint ? `style="color:${tint}"` : ''}>${icon(ic, 13, 2.1)}${label ? `<span>${esc(label)}</span>` : ''}</button>`;
}
function bigAction(ic, label, act, tint = 'var(--accent)', extra = '') {
  return `<button class="big ${extra}" ${A(act)}><span style="color:${tint}">${icon(ic, 17, 2)}</span><span class="bl">${esc(label)}</span></button>`;
}
function wheel(label, x, y, set) {
  const id = cur.wheels.push({ set }) - 1;
  const reset = x || y ? `<button class="slreset" ${A(() => set(0, 0))}>${icon('uturn', 8, 2.6)}</button>` : '';
  return `<div class="wheel"><div class="wh" data-w="${cur.name}:${id}"><div class="whp" style="left:${50 + x * 50}%;top:${50 - y * 50}%"></div></div>
    <div class="whl">${esc(label)}${reset}</div></div>`;
}

const thumbURLs = new WeakMap();
function thumbURL(path, t) {
  const cv = media.thumb(path, t);
  if (!cv) return null;
  let u = thumbURLs.get(cv);
  if (!u) { u = cv.toDataURL('image/jpeg', 0.8); thumbURLs.set(cv, u); }
  return u;
}

// MARK: the app

export function startUI(st) {
  const ui = {};
  document.body.innerHTML = `
  <div id="app">
    <div id="top"></div>
    <div id="main">
      <div id="bin"></div>
      <div id="center">
        <div id="preview"><div id="pvbox"><canvas id="pv"></canvas><div id="pvover"></div></div></div>
        <div id="transport"></div>
      </div>
      <div id="insp"><div id="tabs"></div><div id="ibody"></div></div>
    </div>
    <div id="tl"><div id="tltool"></div><div id="tlrow"><div id="tllabels"></div><div id="tlwrap"></div></div></div>
  </div>
  <div id="toast"></div>
  <div id="layer"></div>
  <div id="fs"><div id="fsvid"></div><div id="fsui"></div></div>
  <input id="filein" type="file" multiple accept="video/*,audio/*,.mov,.mp4,.m4v,.m4a,.mp3,.wav,.aac" hidden>
  <input id="songin" type="file" accept="audio/*,video/*,.m4a,.mp3,.wav,.aac" hidden>
  <input id="projin" type="file" accept=".decor,.json,application/json" hidden>`;

  const canvas = $('#pv');
  let player;
  try { player = new Player(st, canvas); }
  catch (e) {
    document.body.innerHTML = `<div class="fatal">${icon('tv', 40)}<h2>Decor needs WebGL 2</h2><p>${esc(e.message)}</p></div>`;
    return;
  }
  st.player = player;
  window.DECOR = { st, player };

  // MARK: hooks the Studio calls back into
  st.ui = {
    pickFiles(cb) { const i = $('#filein'); i.value = ''; i.onchange = () => cb([...i.files]); i.click(); },
    pickSong(cb) { const i = $('#songin'); i.value = ''; i.onchange = () => cb([...i.files]); i.click(); },
    confirm: (title, text, ok, destructive = false) => modal(title, text, ok, destructive),
    download: (blob, name) => readySheet(blob, name),
    closeFullScreen: () => fsClose(),
  };

  const timeline = new Timeline(st, $('#tlwrap'), { onMenu: (items, x, y, ctx) => openMenu(items || contextItems(ctx), x, y) });
  $('#tllabels').innerHTML = [['', '', '', TL.ruler], ['Video', 'film', 'var(--accent)', TL.video], ['Moments', 'sparkle', 'var(--moment)', TL.small],
    ['Text', 'text', 'var(--title)', TL.small], ['Music', 'music', 'var(--music)', TL.music]]
    .map(([t, ic, c, h], i) => `<div class="lane" style="height:${h}px;margin-top:${i ? TL.gap : 2}px">${t ? `<span style="color:${c}">${icon(ic, 11, 2.2)}</span><b>${t.toUpperCase()}</b>` : ''}</div>`).join('');

  // MARK: render scheduling

  const dirty = new Set(['top', 'bin', 'preview', 'transport', 'insp', 'tltool', 'tabs']);
  let lastInspTime = 0;
  st.on(kind => {
    timeline.invalidate();
    if (kind === 'toast') { renderToast(); return; }
    if (kind === 'saved') { dirty.add('top'); return; }
    if (kind === 'thumbs') { dirty.add('insp'); return; }
    if (kind === 'zoom') { dirty.add('tltool'); return; }
    if (kind === 'time') { dirty.add('transport'); dirty.add('insp'); dirty.add('tltool'); return; }
    for (const s of ['top', 'bin', 'preview', 'transport', 'insp', 'tltool', 'tabs']) dirty.add(s);
  });
  media.onMediaChange(() => { dirty.add('bin'); dirty.add('insp'); timeline.invalidate(); });
  player.onTime = () => { dirty.add('transport'); timeline.follow(); timeline.invalidate(); if (performance.now() - lastInspTime > 220) dirty.add('insp'); };
  player.onEnd = () => { if (exportRun) exportRun.finish(); for (const s of ['transport', 'insp', 'tltool']) dirty.add(s); scheduleIdle(); };
  function scheduleIdle() { st.scheduleLookThumbs(); st.scheduleFrameStrip(); }

  function loop() {
    requestAnimationFrame(loop);
    player.tick();
    if (dirty.has('top')) renderTop();
    if (dirty.has('bin')) renderBin();
    if (dirty.has('preview')) renderPreviewOverlay();
    if (dirty.has('transport')) renderTransport();
    if (dirty.has('tabs')) renderTabs();
    if (dirty.has('insp')) renderInspector();
    if (dirty.has('tltool')) renderTLTool();
    if (fsOpen) renderFS();
    timeline.draw();
    if (exportRun) exportRun.progress();
  }

  // MARK: top bar

  function renderTop() {
    dirty.delete('top');
    begin('top');
    const p = st.project;
    const aspects = ASPECTS.map(a => {
      const on = p.aspect === a.id;
      const w = a.ratio >= 1 ? 12.8 : 12.8 * a.ratio, h = a.ratio >= 1 ? 12.8 / a.ratio : 12.8;
      return `<button class="asp${on ? ' on' : ''}" title="Make the video ${a.label}" ${A(() => st.edit('Aspect', q => { q.aspect = a.id; }))}>
        <i style="width:${w}px;height:${h}px"></i><span>${a.label}</span></button>`;
    }).join('');
    const saved = st.savedAt && Date.now() - st.savedAt < 2200 ? '<span class="saved">SAVED</span>' : '';
    if (saved) setTimeout(() => dirty.add('top'), 2300);
    $('#top').innerHTML = `
      <div class="tleft">
        <div class="logo">${icon('sparkles', 15)}<span>Decor</span></div>
      </div>
      <span class="flex"></span>
      <div class="tmid">
        <div class="asps">${aspects}</div>
        <button class="fpsb" title="Frames per second" ${A(e => fpsMenu(e))}>${p.fps} fps ${icon('chevDown', 9, 2.4)}</button>
      </div>
      <span class="flex"></span>
      <div class="tright">
        ${saved}
        ${toolBtn('trash', 'Delete All', () => st.deleteEverything(), { tint: 'var(--accent2)', title: 'Delete everything — Undo brings it back' })}
        ${toolBtn('undo', '', () => st.undo(), { title: 'Undo (⌘Z)', dis: !st.canUndo })}
        ${toolBtn('redo', '', () => st.redo(), { title: 'Redo (⇧⌘Z)', dis: !st.canRedo })}
        ${toolBtn('plus', 'Import', () => st.importPanel(), { title: 'Bring in videos or music (⌘I)' })}
        ${toolBtn('share', 'Export', () => exportSheet(), { prominent: true, title: 'Save the finished video (⌘E)' })}
        ${toolBtn('more', '', e => mainMenu(e), { title: 'More', cls: 'morebtn' })}
      </div>`;
  }
  function fpsMenu(e) {
    const r = e.target.closest('button').getBoundingClientRect();
    openMenu([24, 25, 30, 60].map(f => ({
      label: `${f} fps${f === 24 ? ' — film look' : f === 60 ? ' — super smooth' : ''}`, on: st.project.fps === f,
      action: () => st.edit('FPS', q => { q.fps = f; }),
    })), r.left, r.bottom + 4);
  }
  function mainMenu(e) {
    const r = e.target.closest('button').getBoundingClientRect();
    const sp = v => () => st.modifyClip('Speed', false, c => { c.speed = v; });
    openMenu([
      { header: 'FILE' },
      { label: 'New Project', icon: 'plus', key: '⌘N', action: () => st.newProject() },
      { label: 'Import Videos or Music…', icon: 'plus', key: '⌘I', action: () => st.importPanel() },
      { label: 'Open Demo Clips', icon: 'wand', action: () => st.openDemo() },
      { label: 'Open Project…', icon: 'folder', key: '⌘O', action: () => openProject() },
      { label: 'Save Project As…', icon: 'share', key: '⇧⌘S', action: () => saveProjectAs() },
      { label: 'Save', icon: 'check', key: '⌘S', action: () => { st.autosave(true); st.flash('Saved'); } },
      { label: 'Delete Everything…', icon: 'trash', key: '⇧⌘⌫', action: () => st.deleteEverything() },
      { sep: true },
      { label: 'Export Video (1080p)…', icon: 'share', key: '⌘E', action: () => quickExport(1080, false) },
      { label: 'Export Video (4K)…', icon: 'share', key: '⇧⌘E', action: () => quickExport(2160, true) },
      { label: 'Save This Frame as PNG…', icon: 'photo', key: '⌥⌘E', action: () => st.exportFrame() },
      { sep: true },
      { label: 'Edit', icon: 'copy', sub: [
        { label: 'Undo', icon: 'undo', key: '⌘Z', action: () => st.undo() },
        { label: 'Redo', icon: 'redo', key: '⇧⌘Z', action: () => st.redo() },
        { sep: true },
        { label: 'Cut', icon: 'scissors', key: '⌘X', action: () => st.cutSelection() },
        { label: 'Copy', icon: 'copy', key: '⌘C', action: () => st.copySelection() },
        { label: 'Paste', icon: 'paste', key: '⌘V', action: () => st.paste() },
        { label: 'Duplicate', icon: 'duplicate', key: '⌘D', action: () => st.duplicateSelection() },
        { label: 'Delete Selected', icon: 'trash', key: '⌫', action: () => st.deleteSelection() },
        { label: 'Select All', icon: 'checklist', key: '⌘A', action: () => st.selectAll() },
        { label: 'Deselect All', icon: 'xcircle', key: '⇧⌘A', action: () => st.deselectAll() },
        { sep: true },
        { label: 'Copy Look', icon: 'palette', key: '⇧⌘C', action: () => st.copyLook() },
        { label: 'Paste Look', icon: 'brush', key: '⇧⌘V', action: () => st.pasteLook() },
        { label: 'Paste Look on All Clips', icon: 'stack', key: '⌥⇧⌘V', action: () => st.pasteLook(true) },
      ] },
      { label: 'Clip', icon: 'film', sub: [
        { label: 'Split at Playhead', icon: 'scissors', key: '⌘B', action: () => st.splitAtPlayhead() },
        { label: 'Freeze Frame (1 s)', icon: 'freeze', key: '⇧⌘F', action: () => st.freezeFrame(1) },
        { label: 'Drop This Frame', icon: 'minusSquare', action: () => st.removeFrame() },
        { sep: true },
        { label: 'Add Keyframe', icon: 'plusDiamond', key: 'K', action: () => st.addKeyframe() },
        { label: 'Delete Keyframe Here', icon: 'minusDiamond', key: '⇧⌘K', action: () => st.deleteKeyframeHere() },
        { label: 'Slow Push-In (Ken Burns)', icon: 'expand', action: () => st.kenBurns() },
        { sep: true },
        { label: 'Half Speed', icon: 'speed', action: sp(0.5) },
        { label: 'Normal Speed', icon: 'speed', action: sp(1) },
        { label: 'Double Speed', icon: 'speed', action: sp(2) },
      ] },
      { label: 'View', icon: 'tv', sub: [
        { label: 'Play / Pause', icon: 'play', key: 'Space', action: () => st.togglePlay() },
        { label: 'Full-Screen Preview', icon: 'expand', key: '⌘F', action: () => fsOpenView() },
        { label: 'Before / After', icon: 'split', key: '\\', action: () => toggleCompare() },
        { sep: true },
        ...[['looks', 'Looks'], ['adjust', 'Adjust'], ['effects', 'Effects'], ['frames', 'Frames'], ['clip', 'Clip'], ['text', 'Text'], ['music', 'Music']]
          .map(([id, l], i) => ({ label: l, key: '⌘' + (i + 1), on: st.tab === id, action: () => setTab(id) })),
        { sep: true },
        { label: 'Zoom In Timeline', icon: 'zoomIn', key: '⌘=', action: () => timeline.setPPS(st.pps * 1.5) },
        { label: 'Zoom Out Timeline', icon: 'zoomOut', key: '⌘−', action: () => timeline.setPPS(st.pps / 1.5) },
        { label: 'Fit Whole Video', icon: 'fitWidth', action: () => timeline.fit() },
      ] },
    ], r.right - 270, r.bottom + 4);
  }

  // MARK: media bin

  function renderBin() {
    dirty.delete('bin');
    begin('bin');
    const p = st.project;
    let body = '';
    if (!p.media.length) {
      body = `<div class="binempty">${icon('filmstack', 28, 1.6)}<p>Drop videos anywhere<br>or press Import</p>
        <button class="pill" ${A(() => st.openDemo())}>Try demo clips</button></div>`;
    }
    for (const m of p.media) {
      let th;
      if (m.isAudio) th = `<div class="mthumb aud">${icon('music', 22)}</div>`;
      else {
        const u = thumbURL(m.path, Math.min(1, m.duration / 3));
        th = `<div class="mthumb" ${u ? `style="background-image:url(${u})"` : ''}></div>`;
      }
      body += `<div class="mcard" ${A(() => st.addFromBin(m))} data-m="${esc(m.id)}">
        <div class="mtwrap">${th}<span class="mdur">${secs(m.duration)}</span><span class="madd">${icon('plus', 11, 2.6)} Add</span></div>
        <div class="mname">${esc(m.name)}</div></div>`;
    }
    $('#bin').innerHTML = `<div class="binh"><span>MEDIA</span><span class="flex"></span>
      <button class="binadd" title="Import videos or music" ${A(() => st.importPanel())}>${icon('plusCircle', 18)}</button></div>
      <div class="binlist">${body}</div>`;
  }

  // MARK: preview + transport

  const pvbox = $('#pvbox');
  function layoutPreview() {
    const area = $('#preview').getBoundingClientRect();
    const r = clamp(aspectSize(st.project.aspect, 100).w / aspectSize(st.project.aspect, 100).h, 0.3, 4);
    const availW = area.width - 40, availH = area.height - 36;
    const w = Math.max(10, Math.min(availW, availH * r)), h = w / r;
    pvbox.style.width = w + 'px'; pvbox.style.height = h + 'px';
    pvbox.style.marginTop = Math.max(0, (area.height - h) / 2) + 'px';
    if (!fsOpen) player.fitCanvas(w, h);
  }
  new ResizeObserver(layoutPreview).observe($('#preview'));
  let lastAspect = null;

  function renderPreviewOverlay() {
    dirty.delete('preview');
    begin('preview');
    if (lastAspect !== st.project.aspect) { lastAspect = st.project.aspect; layoutPreview(); }
    const ov = $('#pvover');
    if (!st.project.clips.length) {
      ov.className = 'empty';
      ov.innerHTML = `<div class="emptyp"><span class="gold">${icon('tv', 44, 1.3)}</span>
        <h3>Drop a video here to start</h3><p>Then pick a Look, grade the colour, add music and text.</p>
        <div class="row">${toolBtn('plus', 'Import Videos', () => st.importPanel(), { prominent: true })}${toolBtn('wand', 'Try Demo Clips', () => st.openDemo())}</div></div>`;
    } else if (st.compareOn) {
      ov.className = 'cmp';
      ov.innerHTML = `<span class="cl">ORIGINAL</span><span class="cr">DECOR</span>
        <div class="cmph" style="left:${st.compareX * 100}%">${icon('fitWidth', 13, 2.4)}</div>`;
    } else { ov.className = ''; ov.innerHTML = ''; }
  }
  // drag the before/after split
  $('#pvover').addEventListener('pointerdown', e => {
    if (!st.compareOn || !st.project.clips.length) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const set = ev => {
      const r = el.getBoundingClientRect();
      st.compareX = clamp((ev.clientX - r.left) / r.width, 0.02, 0.98);
      player.dirty = true;
      const h = el.querySelector('.cmph'); if (h) h.style.left = st.compareX * 100 + '%';
    };
    set(e);
    const mv = ev => set(ev);
    const upf = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', upf); el.removeEventListener('pointercancel', upf); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', upf); el.addEventListener('pointercancel', upf);
  });
  // tap the preview to play / pause, double-tap for full screen
  let lastPvTap = 0;
  $('#pvover').addEventListener('click', e => {
    if (st.compareOn || !st.project.clips.length || e.target.closest('button')) return;
    const now = performance.now();
    if (now - lastPvTap < 320) { lastPvTap = 0; fsOpenView(); return; }
    lastPvTap = now;
    st.togglePlay();
  });

  function toggleCompare() { st.compareOn = !st.compareOn; player.dirty = true; st.emit(); }

  function renderTransport() {
    dirty.delete('transport');
    const p = st.project, playing = st.playing;
    const tEl = $('#transport');
    if (!tEl.firstChild || tEl.dataset.play !== String(playing) || tEl.dataset.cmp !== String(st.compareOn)) {
      begin('transport');
      tEl.dataset.play = String(playing); tEl.dataset.cmp = String(st.compareOn);
      tEl.innerHTML = `<div class="tc"><b id="tcbig"></b><span id="tcsmall"></span></div><span class="flex"></span>
        ${toolBtn('backEnd', '', () => st.jumpClip(-1), { title: 'Previous clip (↑)' })}
        ${toolBtn('left', '', () => st.step(-1), { title: 'Back 1 frame (←)' })}
        <button class="playb" title="Play / Pause (Space)" ${A(() => st.togglePlay())}>${icon(playing ? 'pause' : 'play', 18)}</button>
        ${toolBtn('right', '', () => st.step(1), { title: 'Forward 1 frame (→)' })}
        ${toolBtn('fwdEnd', '', () => st.jumpClip(1), { title: 'Next clip (↓)' })}
        ${toolBtn('expand', '', () => fsOpenView(), { title: 'Full-screen preview (⌘F)' })}
        <span class="flex"></span>
        <div class="baw"><button class="ba${st.compareOn ? ' on' : ''}" title="Compare with the original (\\)" ${A(() => toggleCompare())}>${icon('split', 13)}<span>Before / After</span></button></div>`;
    }
    $('#tcbig').textContent = timecode(st.time, p.fps);
    $('#tcsmall').textContent = `frame ${st.frameNumber}  ·  ${timecode(st.duration, p.fps)}`;
  }

  // MARK: inspector

  const TABS = [['looks', 'Looks', 'filters'], ['adjust', 'Adjust', 'sliders'], ['effects', 'Effects', 'sparkles'], ['frames', 'Frames', 'filmstack'],
    ['clip', 'Clip', 'croprotate'], ['text', 'Text', 'text'], ['music', 'Music', 'music']];
  function setTab(id) { st.tab = id; st.scheduleLookThumbs(); st.scheduleFrameStrip(); st.emit(); }
  function renderTabs() {
    dirty.delete('tabs');
    begin('tabs');
    $('#tabs').innerHTML = TABS.map(([id, l, ic]) => `<button class="tab${st.tab === id ? ' on' : ''}" ${A(() => setTab(id))}>${icon(ic, 14, 2)}<span>${l}</span></button>`).join('');
  }

  let lastInspHTML = '';
  let inspPending = false;
  function renderInspector() {
    const body = $('#ibody');
    const ae = document.activeElement;
    if (ae && body.contains(ae) && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && ae.type !== 'color'))) { inspPending = true; dirty.delete('insp'); return; }
    dirty.delete('insp');
    lastInspTime = performance.now();
    begin('insp');
    let h = '';
    switch (st.tab) {
      case 'looks': h = looksTab(); break;
      case 'adjust': h = adjustTab(); break;
      case 'effects': h = effectsTab(); break;
      case 'frames': h = framesTab(); break;
      case 'clip': h = clipTab(); break;
      case 'text': h = textTab(); break;
      case 'music': h = musicTab(); break;
    }
    if (h !== lastInspHTML) { body.innerHTML = h; lastInspHTML = h; }
  }
  $('#ibody').addEventListener('focusout', () => setTimeout(() => { if (inspPending) { inspPending = false; dirty.add('insp'); } }, 0));

  const noClip = () => `<div class="noclip">${icon('film', 26, 1.6)}<p>Add a video to start styling it.</p>${toolBtn('plus', 'Import', () => st.importPanel(), { prominent: true })}</div>`;

  function clipHeader() {
    const i = st.targetIndex;
    if (i == null) return '';
    const c = st.project.clips[i];
    const u = thumbURL(c.path, c.sourceIn + 0.5);
    return `<div class="chead">${u ? `<img src="${u}">` : ''}<div class="chn"><b>${esc(c.name)}</b>
      <span>Clip ${i + 1} of ${st.project.clips.length}${c.preset ? '  ·  ' + esc(c.preset) : ''}</span></div><span class="flex"></span>
      ${c.keys.length ? `<span class="kcount" title="This clip has keyframes — looks animate between them">${icon('diamondFill', 10)}${c.keys.length}</span>` : ''}</div>`;
  }
  function keyBanner() {
    const c = st.targetClip;
    if (!c || !c.keys.length) return '';
    const here = st.keyframeHere;
    return `<div class="kban">${icon(here ? 'diamondFill' : 'diamond', 12)}<span>${here ? 'Editing the keyframe on this frame' : 'Changes add a keyframe on this frame'}</span></div>`;
  }
  const lookSlider = (label, key, min, max, def = 0, fmt = signed, tint = null) => slider({
    label, value: st.currentLook[key], min, max, def, fmt, tint, set: v => st.updateLook(label, l => { l[key] = v; }),
  });

  function looksTab() {
    const c = st.targetClip;
    if (!c) return noClip();
    const th = st.presetThumbs;
    const tile = (name, img, on, act) => `<button class="ptile${on ? ' on' : ''}" ${A(act)}><div class="pimg" ${img ? `style="background-image:url(${img})"` : ''}></div><span>${esc(name)}</span></button>`;
    let h = clipHeader();
    const pr = presetNamed(c.preset);
    if (pr) h += card(slider({ label: `${pr.name} strength`, value: c.presetAmount, min: 0, max: 1, def: 1, fmt: pct, set: v => st.applyPreset(pr, v) }));
    h += `<div class="pgrid">${tile('Original', th.__original, !c.preset, () => st.applyPreset(null, 1))}</div>`;
    for (const g of LOOK_GROUPS) {
      h += sectionHeader(g) + `<div class="pgrid">${PRESETS.filter(p => p.group === g).map(p =>
        tile(p.name, th[p.name], c.preset === p.name, () => st.applyPreset(p, c.preset === p.name ? c.presetAmount : 1))).join('')}</div>`;
    }
    h += sectionHeader('Share this look') + `<div class="brow">
      ${bigAction('copy', 'Copy', () => st.copyLook())}${bigAction('paste', 'Paste', () => st.pasteLook())}
      ${bigAction('stack', 'All clips', () => st.applyPreset(presetNamed(c.preset), c.presetAmount, true))}
      ${bigAction('reset', 'Remove', () => st.resetLook(false), 'var(--accent2)')}</div>
      <p class="tip">Tip: drag Before / After on the preview to compare. Fine-tune in Adjust and Effects.</p>`;
    return h;
  }

  function adjustTab() {
    if (!st.targetClip) return noClip();
    const l = st.currentLook;
    const f2 = v => (v >= 0 ? '+' : '') + v.toFixed(2);
    const deg = v => (v >= 0 ? '+' : '') + v.toFixed(0) + '°';
    const wheelSet = (name, kx, ky) => (x, y) => st.updateLook(name, q => { q[kx] = x; q[ky] = y; });
    return clipHeader() + keyBanner() +
      sectionHeader('Light') + card(
        lookSlider('Exposure', 'exposure', -2, 2, 0, f2) + lookSlider('Contrast', 'contrast', -1, 1) + lookSlider('Highlights', 'highlights', -1, 1) +
        lookSlider('Shadows', 'shadows', -1, 1) + lookSlider('Fade', 'fade', 0, 1, 0, pct)) +
      sectionHeader('Colour') + card(
        lookSlider('Temperature', 'temperature', -1, 1, 0, signed, 'linear-gradient(90deg,#3fd0e0,#ff9b2f)') +
        lookSlider('Tint', 'tint', -1, 1, 0, signed, 'linear-gradient(90deg,#39d353,#ff6fb5)') +
        lookSlider('Saturation', 'saturation', -1, 1) + lookSlider('Vibrance', 'vibrance', -1, 1) + lookSlider('Hue', 'hue', -180, 180, 0, deg)) +
      sectionHeader('Colour wheels', `<button class="link" ${A(() => st.updateLook('Wheels reset', q => { q.shadowX = 0; q.shadowY = 0; q.midX = 0; q.midY = 0; q.highX = 0; q.highY = 0; }))}>Reset</button>`) +
      card(`<div class="wheels">${wheel('Shadows', l.shadowX, l.shadowY, wheelSet('Shadow wheel', 'shadowX', 'shadowY'))}
        ${wheel('Midtones', l.midX, l.midY, wheelSet('Mid wheel', 'midX', 'midY'))}${wheel('Highlights', l.highX, l.highY, wheelSet('High wheel', 'highX', 'highY'))}</div>
        <p class="tip">Drag a dot toward a colour to tint that part of the picture.</p>`) +
      `<div class="row">${toolBtn('reset', 'Reset colour', () => st.resetLook(true))}</div>`;
  }

  function effectsTab() {
    if (!st.targetClip) return noClip();
    return clipHeader() + keyBanner() +
      sectionHeader('Lens') + card(lookSlider('Sharpen', 'sharpen', 0, 1, 0, pct) + lookSlider('Soft blur', 'blur', 0, 1, 0, pct) +
        lookSlider('Dreamy glow', 'dreamy', 0, 1, 0, pct) + lookSlider('Chromatic edges', 'chroma', 0, 1, 0, pct) + lookSlider('Vignette', 'vignette', 0, 1, 0, pct)) +
      sectionHeader('Glow') + card(lookSlider('Bloom', 'bloom', 0, 1, 0, pct) + lookSlider('Halation (film red glow)', 'halation', 0, 1, 0, pct)) +
      sectionHeader('Film + retro') + card(lookSlider('Grain', 'grain', 0, 1, 0, pct) + lookSlider('Grain size', 'grainSize', 0, 1, 0.3, pct) +
        lookSlider('Light leak', 'lightLeak', 0, 1, 0, pct) + lookSlider('VHS tape', 'vhs', 0, 1, 0, pct)) +
      sectionHeader('Frame') + card(lookSlider('Cinema bars', 'letterbox', 0, 1, 0, pct)) +
      `<div class="row">${toolBtn('reset', 'Clear effects', () => st.updateLook('Clear effects', l => { for (const k of EFFECT_KEYS) l[k] = NEUTRAL[k]; }))}</div>`;
  }

  function framesTab() {
    const c = st.targetClip, i = st.targetIndex;
    if (!c) return noClip();
    const p = st.project;
    let h = `<div class="fhead"><b>Frame ${st.frameNumber}</b><span class="flex"></span><span class="mono dim">${timecode(st.time, p.fps)}</span></div>`;
    h += `<div class="strip">${st.frameStrip.map(f => {
      const center = Math.abs(f.t - st.time) < st.frameDur * 0.5;
      return `<button class="sf${center ? ' on' : ''}" ${A(() => { st.pause(); st.seek(f.t); })} style="background-image:url(${f.img})"></button>`;
    }).join('')}</div>`;
    h += `<div class="row">${toolBtn('backEnd', '', () => st.jumpClip(-1), { title: 'Previous clip' })}${toolBtn('left2', '10', () => st.step(-10))}
      ${toolBtn('left', '1', () => st.step(-1))}${toolBtn('right', '1', () => st.step(1))}${toolBtn('right2', '10', () => st.step(10))}
      ${toolBtn('fwdEnd', '', () => st.jumpClip(1), { title: 'Next clip' })}</div>`;
    h += sectionHeader('This frame') + card(`<div class="row"><span class="lbl">Freeze for</span>${[0.5, 1, 2, 3].map(x => chip(fmtNum(x) + 's', { ic: x === 0.5 ? 'pause' : null, act: () => st.freezeFrame(x) })).join('')}</div>
      <div class="brow">${bigAction('scissors', 'Split here', () => st.splitAtPlayhead())}${bigAction('minusSquare', 'Drop frame', () => st.removeFrame(), 'var(--accent2)')}
      ${bigAction('photo', 'Save frame', () => st.exportFrame())}</div>`);
    const here = st.keyframeHere;
    let keys = '';
    if (c.keys.length) {
      const s0 = st.starts[i];
      keys = `<div class="kchips">${c.keys.map(k => chip(timecode(s0 + k.t, p.fps), { ic: 'diamondFill', on: Math.abs(s0 + k.t - st.time) < st.frameDur * 0.6, act: () => { st.pause(); st.seek(s0 + k.t); } })).join('')}</div>`;
    }
    h += sectionHeader('Keyframes — animate the look') + card(`<p class="tip">Set a keyframe, move to another frame, change any slider. The look glides between them.</p>
      <div class="brow">${bigAction(here ? 'diamondFill' : 'plusDiamond', here ? 'Keyframe ✓' : 'Add here', () => st.addKeyframe())}
      ${bigAction('minusDiamond', 'Delete', () => st.deleteKeyframeHere(), 'var(--accent2)')}${bigAction('expand', 'Slow push', () => st.kenBurns())}</div>
      <div class="row">${toolBtn('left', '◆', () => st.jumpKeyframe(-1), { title: 'Previous keyframe' })}${toolBtn('right', '◆', () => st.jumpKeyframe(1), { title: 'Next keyframe' })}
      <span class="flex"></span>${c.keys.length ? toolBtn('trash', 'Clear all', () => st.clearKeyframes(), { tint: 'var(--accent2)' }) : ''}</div>${keys}`);
    h += sectionHeader('Moments — hit an effect on this frame') + `<div class="g3">${MOMENTS.map(k => bigAction(k.icon, k.label, () => st.addMoment(k.id), 'var(--moment)')).join('')}</div>`;
    h += momentEditor();
    return h;
  }
  function momentEditor() {
    if (st.selection?.kind !== 'moment') return '';
    const m = st.project.moments.find(x => x.id === st.selection.id);
    if (!m) return '';
    const id = m.id;
    return card(`<div class="row"><span style="color:var(--moment)">${icon(MOM[m.kind].icon, 14)}</span><b class="ttl">${MOM[m.kind].label}</b><span class="flex"></span>
      <span class="mono dim">at ${timecode(m.start, st.fps)}</span></div>
      ${slider({ label: 'Strength', value: m.strength, min: 0, max: 1, def: 0.8, fmt: pct, set: v => st.modifyMoment(id, 'Strength', x => { x.strength = v; }) })}
      ${slider({ label: 'Length', value: m.duration, min: 0.05, max: 4, def: MOM[m.kind].def, fmt: secs, set: v => st.modifyMoment(id, 'Length', x => { x.duration = v; }) })}
      <div class="row">${toolBtn('toLine', 'Move to playhead', () => st.modifyMoment(id, 'Move', x => { x.start = st.time; }))}<span class="flex"></span>
      ${toolBtn('trash', 'Delete', () => st.deleteSelection(), { tint: 'var(--accent2)' })}</div>`);
  }

  function clipTab() {
    const c = st.targetClip, i = st.targetIndex;
    if (!c) return noClip();
    const p = st.project;
    let h = clipHeader();
    if (c.freeze != null) {
      h += sectionHeader('Freeze frame') + card(slider({ label: 'Hold for', value: c.freeze, min: 0.1, max: 8, def: 1, fmt: secs, set: v => st.modifyClip('Hold', true, x => { x.freeze = v; }) }));
    } else {
      h += sectionHeader('Trim') + card(
        slider({ label: 'Start in video', value: c.sourceIn, min: 0, max: Math.max(0.1, c.mediaDuration), def: 0, fmt: secs, set: v => st.modifyClip('Trim in', true, x => { x.sourceIn = Math.min(v, x.sourceOut - 0.1); }) }) +
        slider({ label: 'End in video', value: c.sourceOut, min: 0, max: Math.max(0.1, c.mediaDuration), def: c.mediaDuration, fmt: secs, set: v => st.modifyClip('Trim out', true, x => { x.sourceOut = Math.max(v, x.sourceIn + 0.1); }) }));
      h += sectionHeader('Speed') + card(`<div class="row wrap">${[0.25, 0.5, 1, 1.5, 2, 4].map(s => chip(fmtNum(s) + '×', { on: Math.abs(c.speed - s) < 0.001, act: () => st.modifyClip('Speed', false, x => { x.speed = s; }) })).join('')}</div>
        ${slider({ label: 'Speed', value: Math.log2(c.speed), min: -2, max: 2, def: 0, fmt: v => Math.pow(2, v).toFixed(2) + '×', set: v => st.modifyClip('Speed', true, x => { x.speed = Math.pow(2, v); }) })}`);
      h += sectionHeader('Sound') + card(slider({ label: 'Clip volume', value: c.volume, min: 0, max: 2, def: 1, fmt: pct, set: v => st.modifyClip('Volume', true, x => { x.volume = v; }) }) +
        `<div class="row">${chip(c.muted ? 'Muted' : 'Mute this clip', { ic: c.muted ? 'speakerOff' : 'speaker', on: c.muted, act: () => st.modifyClip('Mute', false, x => { x.muted = !x.muted; }) })}</div>`);
    }
    h += sectionHeader('Fit in frame') + `<div class="row">${FITS.map(f => chip(f.label, { on: c.fit === f.id, act: () => st.modifyClip('Fit', false, x => { x.fit = f.id; }) })).join('')}</div>`;
    const l = st.currentLook;
    h += sectionHeader('Framing') + card(keyBanner() +
      lookSlider('Zoom', 'zoom', 1, 3, 1, v => v.toFixed(2) + '×') + lookSlider('Move left / right', 'panX', -1, 1) + lookSlider('Move up / down', 'panY', -1, 1) +
      lookSlider('Rotate', 'rotate', -180, 180, 0, v => (v >= 0 ? '+' : '') + v.toFixed(0) + '°') +
      `<div class="row">${chip('Flip ↔', { on: l.flipH, act: () => st.updateLook('FlipH', q => { q.flipH = !q.flipH; }) })}${chip('Flip ↕', { on: l.flipV, act: () => st.updateLook('FlipV', q => { q.flipV = !q.flipV; }) })}
      <span class="flex"></span>${chip('Slow push-in', { ic: 'expand', act: () => st.kenBurns() })}</div>`);
    const hasNext = i + 1 < p.clips.length;
    h += sectionHeader(hasNext ? 'Transition into next clip' : 'Transition (add another clip first)');
    h += `<div class="g3" style="opacity:${hasNext ? 1 : 0.45}">${TRANSITIONS.map(k => bigAction(k.icon, k.label, () => st.modifyClip('Transition', false, x => { x.transition.kind = k.id; }),
      c.transition.kind === k.id ? 'var(--accent)' : 'var(--dim)', c.transition.kind === k.id ? 'sel' : '')).join('')}</div>`;
    if (c.transition.kind !== 'cut') h += slider({ label: 'Transition length', value: c.transition.duration, min: 0.1, max: 2.5, def: 0.6, fmt: secs, set: v => st.modifyClip('Transition length', true, x => { x.transition.duration = v; }) });
    h += sectionHeader('Arrange') + `<div class="brow">${bigAction('arrowLeft', 'Move left', () => st.moveClip(c.id, i - 1))}${bigAction('arrowRight', 'Move right', () => st.moveClip(c.id, i + 1))}
      ${bigAction('duplicate', 'Duplicate', () => st.duplicateClip())}${bigAction('trash', 'Delete', () => { st.select({ kind: 'clip', id: c.id }); st.deleteSelection(); }, 'var(--accent2)')}</div>`;
    return h;
  }

  function textTab() {
    let h = sectionHeader('Add text at the playhead') + `<div class="g2">${TITLE_STYLES.map(({ name, style }) => {
      const col = style.color.toUpperCase() === '#FFFFFF' ? 'var(--text)' : style.color;
      const glow = style.font === 'neon' ? `text-shadow:0 0 6px ${style.color};` : '';
      return `<button class="tstyle" ${A(() => st.addTitle(style))}><span style="${esc(`font:${fontCSS(style.font, 15)};color:${col};${glow}`)}">${esc(name)}</span></button>`;
    }).join('')}</div>`;
    const sel = st.selection?.kind === 'title' ? st.project.titles.find(t => t.id === st.selection.id) : null;
    if (sel) h += titleEditor(sel);
    else if (st.project.titles.length) {
      h += sectionHeader('On the timeline') + st.project.titles.map(t => `<button class="lrow" ${A(() => { st.select({ kind: 'title', id: t.id }); st.seek(t.start + 0.6); })}>
        <span style="color:var(--title)">${icon('text', 13)}</span><span class="ln">${esc(t.text)}</span><span class="flex"></span><span class="mono dim">${timecode(t.start, st.fps)}</span></button>`).join('');
    } else h += `<p class="tip">Pick a style above. Tap text on the timeline to edit it.</p>`;
    return h;
  }
  function titleEditor(ti) {
    const id = ti.id;
    const mt = (name, f) => st.modifyTitle(id, name, f);
    let h = sectionHeader('Edit text');
    h += card(`<textarea class="tin" rows="2" data-title="${esc(id)}" placeholder="Type your text">${esc(ti.text)}</textarea>
      <div class="g4">${FONTS.map(f => `<button class="fbtn${ti.font === f.id ? ' on' : ''}" title="${f.label}" ${A(() => mt('Font', t => { t.font = f.id; }))}><span style="${esc('font:' + fontCSS(f.id, 15))}">Aa</span></button>`).join('')}</div>
      ${slider({ label: 'Size', value: ti.size, min: 0.03, max: 0.25, def: 0.09, fmt: pct, set: v => mt('Size', t => { t.size = v; }) })}
      ${slider({ label: 'Letter spacing', value: ti.spacing, min: -0.2, max: 1.2, def: 0, fmt: pct, set: v => mt('Spacing', t => { t.spacing = v; }) })}
      <div class="row swrow">${SWATCHES.map(hex => `<button class="sw${ti.color.toUpperCase() === hex ? ' on' : ''}" style="background:${hex}" ${A(() => mt('Colour', t => { t.color = hex; }))}></button>`).join('')}
        <label class="cpick" style="background:${esc(ti.color)}"><input type="color" value="${esc(ti.color.length === 7 ? ti.color : '#ffffff')}" data-color="${esc(id)}"></label></div>
      <div class="row">${chip('Shadow', { on: ti.shadow, act: () => mt('Shadow', t => { t.shadow = !t.shadow; }) })}${chip('Box behind', { on: ti.box, act: () => mt('Box', t => { t.box = !t.box; }) })}</div>`);
    h += sectionHeader('Position') + card(`<div class="posrow"><div class="pgrid9">${[0.15, 0.5, 0.85].map(y => [0.2, 0.5, 0.8].map(x => {
      const on = Math.abs(ti.x - x) < 0.02 && Math.abs(ti.y - y) < 0.02;
      return `<button class="p9${on ? ' on' : ''}" ${A(() => mt('Position', t => { t.x = x; t.y = y; }))}></button>`;
    }).join('')).join('')}</div><div class="flexcol">
      ${slider({ label: 'Across', value: ti.x, min: 0, max: 1, def: 0.5, fmt: pct, set: v => mt('X', t => { t.x = v; }) })}
      ${slider({ label: 'Down', value: ti.y, min: 0, max: 1, def: 0.5, fmt: pct, set: v => mt('Y', t => { t.y = v; }) })}</div></div>`);
    h += sectionHeader('Animation') + card(`<div class="row wrap">${ANIMS.map(a => chip(a.label, { on: ti.anim === a.id, act: () => mt('Anim', t => { t.anim = a.id; }) })).join('')}</div>
      ${slider({ label: 'On screen for', value: ti.duration, min: 0.3, max: 12, def: 3, fmt: secs, set: v => mt('Duration', t => { t.duration = v; }) })}
      <div class="row">${toolBtn('toLine', 'Start at playhead', () => mt('Move', t => { t.start = st.time; }))}<span class="flex"></span>
      ${toolBtn('trash', 'Delete', () => st.deleteSelection(), { tint: 'var(--accent2)' })}</div>`);
    return h;
  }
  $('#ibody').addEventListener('input', e => {
    const ta = e.target.closest('[data-title]');
    if (ta) st.modifyTitle(ta.dataset.title, 'Type', t => { t.text = ta.value; });
    const cp = e.target.closest('[data-color]');
    if (cp) { st.modifyTitle(cp.dataset.color, 'Colour', t => { t.color = cp.value.toUpperCase(); }); cp.parentElement.style.background = cp.value; }
  });

  function musicTab() {
    const p = st.project;
    const selM = st.selection?.kind === 'music' ? p.music.find(m => m.id === st.selection.id) : null;
    let h = sectionHeader("Video's own sound") + card(
      slider({ label: 'Original sound', value: p.videoVolume, min: 0, max: 1.5, def: 1, fmt: pct, set: v => st.edit('Video volume', true, q => { q.videoVolume = v; }) }) +
      `<div class="row">${chip(p.videoVolume === 0 ? 'Muted — music only' : 'Mute all clips', { ic: 'speakerOff', on: p.videoVolume === 0, act: () => st.edit('Mute all', q => { q.videoVolume = q.videoVolume === 0 ? 1 : 0; }) })}</div>`);
    if (selM) h += musicEditor(selM);
    h += sectionHeader('Built-in music');
    for (const t of LIBRARY) {
      const prep = st.preparingTrack === t.id, playing = st.previewingTrack === t.id;
      h += `<div class="lib"><button class="libplay" title="Listen" ${A(() => st.previewLibrary(t))}>${prep ? '<i class="spin"></i>' : icon(playing ? 'stop' : 'play', 12)}</button>
        <div class="libt"><b>${esc(t.name)}</b><span>${esc(t.mood)} · ${t.bpm} bpm</span></div><span class="flex"></span>
        ${selM ? chip('Swap in', { on: selM.name === t.name, act: () => st.useLibrary(t, selM.id) }) : chip('Use', { ic: 'plus', act: () => st.useLibrary(t, null) })}</div>`;
    }
    h += `<div class="row">${toolBtn('folder', selM ? 'Swap for your own song…' : 'Add your own song…', () => st.changeMusicPanel(selM ? selM.id : null))}</div>`;
    if (!selM && p.music.length) {
      h += sectionHeader('On the timeline') + p.music.map(m => `<button class="lrow" ${A(() => st.select({ kind: 'music', id: m.id }))}>
        <span style="color:var(--music)">${icon('music', 13)}</span><span class="ln">${esc(m.name)}</span><span class="flex"></span><span class="mono dim">${secs(m.duration)}</span></button>`).join('');
    }
    return h;
  }
  function musicEditor(m) {
    const id = m.id, mm = (n, f) => st.modifyMusic(id, n, f), tint = 'var(--music)';
    return sectionHeader('Selected music') + card(`<div class="row"><span style="color:var(--music)">${icon('music', 14)}</span><b class="ttl">${esc(m.name)}</b></div>
      ${slider({ label: 'Volume', value: m.volume, min: 0, max: 1.5, def: 0.9, fmt: pct, tint, set: v => mm('Music volume', x => { x.volume = v; }) })}
      ${slider({ label: 'Start the song from', value: m.offset, min: 0, max: Math.max(0.1, m.mediaDuration - 1), def: 0, fmt: secs, tint, set: v => mm('Song start', x => { x.offset = v; }) })}
      ${slider({ label: 'Fade in', value: m.fadeIn, min: 0, max: 5, def: 0.5, fmt: secs, tint, set: v => mm('Fade in', x => { x.fadeIn = v; }) })}
      ${slider({ label: 'Fade out', value: m.fadeOut, min: 0, max: 8, def: 1.5, fmt: secs, tint, set: v => mm('Fade out', x => { x.fadeOut = v; }) })}
      <div class="row">${chip('Loop', { ic: 'repeat', on: m.loop, act: () => mm('Loop', x => { x.loop = !x.loop; if (!x.loop) x.duration = Math.min(x.duration, x.mediaDuration - x.offset); }) })}
      ${chip('Fit to video', { ic: 'fitWidth', act: () => st.fitMusic(id) })}<span class="flex"></span>${toolBtn('trash', '', () => st.deleteSelection(), { tint: 'var(--accent2)' })}</div>`);
  }

  // MARK: timeline toolbar

  function renderTLTool() {
    dirty.delete('tltool');
    begin('tltool');
    const z = Math.log2(st.pps);
    $('#tltool').innerHTML = `
      ${toolBtn('scissors', 'Split', () => st.splitAtPlayhead(), { title: 'Split at the playhead (⌘B)' })}
      ${toolBtn('trash', '', () => st.deleteSelection(), { title: 'Delete selected (⌫)' })}
      ${toolBtn('duplicate', '', () => st.duplicateClip(), { title: 'Duplicate clip (⌘D)' })}
      <i class="vsep"></i>
      ${toolBtn('freeze', 'Freeze', () => st.freezeFrame(1), { title: 'Hold this frame for 1 second' })}
      ${toolBtn(st.keyframeHere ? 'diamondFill' : 'plusDiamond', 'Keyframe', () => st.addKeyframe(), { title: 'Keyframe the look on this frame (K)' })}
      ${toolBtn('text', 'Text', () => { st.addTitle(TITLE_STYLES[0].style); setTab('text'); }, { title: 'Add text here' })}
      ${toolBtn('sparkle', 'Moment', () => { st.addMoment('flash'); setTab('frames'); }, { title: 'Add a Flash moment here' })}
      ${toolBtn('music', 'Music', () => setTab('music'), { title: 'Add or change music' })}
      <i class="vsep"></i>
      ${toolBtn('select', 'Select', () => { timeline.selectMode = !timeline.selectMode; dirty.add('tltool'); st.flash(timeline.selectMode ? 'Select mode: drag a box, tap to add items' : 'Select mode off'); }, { title: 'Drag a box to select several items', cls: timeline.selectMode ? 'onb' : '' })}
      <span class="flex"></span>
      <span class="dimi">${icon('zoomOut', 14)}</span>
      <div class="zoomsl">${slider({ label: '', value: z, min: 3, max: 9, def: Math.log2(80), set: v => timeline.setPPS(Math.pow(2, v)) })}</div>
      <span class="dimi">${icon('zoomIn', 14)}</span>
      ${toolBtn('fitWidth', 'Fit', () => timeline.fit(), { title: 'Fit the whole video' })}`;
  }

  // MARK: toast

  function renderToast() {
    const t = $('#toast');
    if (st.toast) { t.textContent = st.toast; t.classList.add('show'); }
    else t.classList.remove('show');
  }

  // MARK: pointer handling for actions, sliders and wheels

  let press = null;
  document.addEventListener('pointerdown', e => {
    media.unlockAudio();
    const sEl = e.target.closest('[data-s]');
    if (sEl) { startSlider(e, sEl); return; }
    const wEl = e.target.closest('[data-w]');
    if (wEl) { startWheel(e, wEl); return; }
    const a = e.target.closest('[data-a]');
    press = a ? { id: a.dataset.a, x: e.clientX, y: e.clientY, pid: e.pointerId, ev: e } : null;
  }, true);
  document.addEventListener('pointermove', e => {
    if (press && press.pid === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 12) press = null;
  }, true);
  document.addEventListener('pointercancel', () => { press = null; }, true);
  document.addEventListener('pointerup', e => {
    if (!press || press.pid !== e.pointerId) return;
    const pr = press; press = null;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const a = el && el.closest('[data-a]');
    if (!a || a.dataset.a !== pr.id) return;
    const [sec, i] = pr.id.split(':');
    const fn = reg[sec] && reg[sec].acts[+i];
    if (fn) { e.preventDefault(); fn({ target: a, clientX: e.clientX, clientY: e.clientY }); }
  }, true);
  // a click that follows a handled pointerup must not double-fire anything (we never rely on click for data-a)

  function lookup(attr, el, kind) {
    const [sec, i] = el.dataset[attr].split(':');
    return reg[sec] && reg[sec][kind][+i];
  }
  function startSlider(e, el) {
    const spec = lookup('s', el, 'sliders');
    if (!spec) return;
    e.preventDefault();
    const root = document.body;
    const rect = el.getBoundingClientRect();
    const span = spec.max - spec.min;
    const set = ev => {
      const v = spec.min + clamp((ev.clientX - rect.left) / Math.max(1, rect.width), 0, 1) * span;
      spec.set(Math.abs(v - spec.def) < span * 0.012 ? spec.def : v);
    };
    set(e);
    const pid = e.pointerId;
    try { root.setPointerCapture(pid); } catch (err) {}
    const mv = ev => { if (ev.pointerId === pid) set(ev); };
    const upf = ev => { if (ev.pointerId !== pid) return; root.removeEventListener('pointermove', mv); root.removeEventListener('pointerup', upf); root.removeEventListener('pointercancel', upf); };
    root.addEventListener('pointermove', mv); root.addEventListener('pointerup', upf); root.addEventListener('pointercancel', upf);
  }
  function startWheel(e, el) {
    const spec = lookup('w', el, 'wheels');
    if (!spec) return;
    e.preventDefault();
    const root = document.body;
    const rect = el.getBoundingClientRect();
    const set = ev => {
      const s = rect.width / 2;
      let dx = (ev.clientX - rect.left - s) / s, dy = -(ev.clientY - rect.top - s) / s;
      const m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      if (m < 0.06) { dx = 0; dy = 0; }
      spec.set(dx, dy);
    };
    set(e);
    const pid = e.pointerId;
    try { root.setPointerCapture(pid); } catch (err) {}
    const mv = ev => { if (ev.pointerId === pid) set(ev); };
    const upf = ev => { if (ev.pointerId !== pid) return; root.removeEventListener('pointermove', mv); root.removeEventListener('pointerup', upf); root.removeEventListener('pointercancel', upf); };
    root.addEventListener('pointermove', mv); root.addEventListener('pointerup', upf); root.addEventListener('pointercancel', upf);
  }

  // media card: long-press / right-click for Add / Remove
  $('#bin').addEventListener('contextmenu', e => {
    const c = e.target.closest('[data-m]');
    if (!c) return;
    e.preventDefault();
    binMenu(c.dataset.m, e.clientX, e.clientY);
  });
  let binLP = null;
  $('#bin').addEventListener('pointerdown', e => {
    const c = e.target.closest('[data-m]');
    if (!c || e.pointerType === 'mouse') return;
    const x = e.clientX, y = e.clientY;
    binLP = setTimeout(() => { press = null; binMenu(c.dataset.m, x, y); }, 550);
  });
  const clearLP = () => clearTimeout(binLP);
  $('#bin').addEventListener('pointerup', clearLP); $('#bin').addEventListener('pointercancel', clearLP);
  $('#bin').addEventListener('pointermove', e => { if (binLP && e.pointerType !== 'mouse') { /* small moves are fine */ } });
  function binMenu(id, x, y) {
    const m = st.project.media.find(q => q.id === id);
    if (!m) return;
    openMenu([{ label: 'Add to timeline', icon: 'plus', action: () => st.addFromBin(m) }, { label: 'Remove from media', icon: 'trash', action: () => st.removeFromBin(m) }], x, y);
  }

  // MARK: menus (the right-click / long-press menu = Studio.rightClick)

  function contextItems({ sel, t }) {
    if (sel && !st.isSelected(sel.id)) st.select(sel);
    const n = st.selectedIDs.size;
    const what = n > 1 ? `${n} Items` : sel ? { clip: 'Clip', moment: 'Moment', title: 'Text', music: 'Music' }[sel.kind] : '';
    const cb = st.clipboard, cbN = st.cbCount(cb);
    const items = [];
    if (sel) {
      items.push({ label: `Cut ${what}`, icon: 'scissors', key: '⌘X', action: () => st.cutSelection() });
      items.push({ label: `Copy ${what}`, icon: 'copy', key: '⌘C', action: () => st.copySelection() });
    }
    items.push({ label: cbN ? `Paste ${st.cbLabel(cb)} Here` : 'Paste', icon: 'paste', key: '⌘V', enabled: cbN > 0, action: () => st.paste(t) });
    if (sel) {
      items.push({ label: `Duplicate ${what}`, icon: 'duplicate', key: '⌘D', action: () => st.duplicateSelection() });
      items.push({ label: `Delete ${what}`, icon: 'trash', action: () => st.deleteSelection() });
    }
    items.push({ sep: true });
    const at = f => () => { st.pause(); st.seek(t); f(); };
    switch (sel?.kind) {
      case 'clip': {
        items.push({ label: 'Split Here', icon: 'scissors', action: at(() => st.splitAtPlayhead()) });
        items.push({ label: 'Freeze This Frame (1 s)', icon: 'freeze', action: at(() => st.freezeFrame(1)) });
        items.push({ label: 'Add Keyframe Here', icon: 'diamond', action: at(() => st.addKeyframe()) });
        items.push({ sep: true });
        items.push({ label: 'Copy Look', icon: 'palette', action: () => st.copyLook() });
        items.push({ label: n > 1 ? `Paste Look on ${st.selectedClipIndices.length} Clips` : 'Paste Look', icon: 'brush', enabled: !!st.lookClipboard, action: () => st.pasteLookOnSelected() });
        const looks = [{ label: 'Original (no look)', action: () => st.presetOnSelected(null) }];
        for (const g of LOOK_GROUPS) { looks.push({ header: g.toUpperCase() }); for (const p of PRESETS.filter(x => x.group === g)) looks.push({ label: p.name, action: () => st.presetOnSelected(p) }); }
        items.push({ label: 'Look', icon: 'filters', sub: looks });
        items.push({ label: 'Speed', icon: 'speed', sub: [0.25, 0.5, 1, 1.5, 2, 4].map(v => ({ label: fmtNum(v) + '×', action: () => st.forSelectedClips('Speed', c => { c.speed = v; }) })) });
        items.push({ label: 'Transition', icon: 'swap', sub: TRANSITIONS.map(k => ({ label: k.label, icon: k.icon, action: () => st.forSelectedClips('Transition', c => { c.transition.kind = k.id; }) })) });
        items.push({ label: 'Fit in Frame', icon: 'aspect', sub: FITS.map(f => ({ label: f.label, action: () => st.forSelectedClips('Fit', c => { c.fit = f.id; }) })) });
        items.push({ label: 'Mute / Unmute', icon: 'speakerOff', action: () => st.forSelectedClips('Mute', c => { c.muted = !c.muted; }) });
        break;
      }
      case 'moment': {
        const id = sel.id;
        items.push({ label: 'Move to Playhead', icon: 'toLine', action: () => st.modifyMoment(id, 'Move', m => { m.start = st.time; }) });
        items.push({ label: 'Change Effect', icon: 'sparkle', sub: MOMENTS.map(k => ({ label: k.label, icon: k.icon, action: () => st.modifyMoment(id, 'Effect', m => { m.kind = k.id; }) })) });
        break;
      }
      case 'title': {
        const id = sel.id;
        items.push({ label: 'Edit Text…', icon: 'text', action: () => { st.select({ kind: 'title', id }); setTab('text'); } });
        items.push({ label: 'Move to Playhead', icon: 'toLine', action: () => st.modifyTitle(id, 'Move', x => { x.start = st.time; }) });
        items.push({ label: 'Font', icon: 'character', sub: FONTS.map(f => ({ label: f.label, action: () => st.modifyTitle(id, 'Font', x => { x.font = f.id; }) })) });
        items.push({ label: 'Animation', icon: 'wand', sub: ANIMS.map(a => ({ label: a.label, action: () => st.modifyTitle(id, 'Anim', x => { x.anim = a.id; }) })) });
        break;
      }
      case 'music': {
        const id = sel.id;
        items.push({ label: 'Change Song…', icon: 'music', action: () => { st.select({ kind: 'music', id }); setTab('music'); } });
        items.push({ label: 'Fit to Video', icon: 'fitWidth', action: () => st.fitMusic(id) });
        items.push({ label: 'Loop On / Off', icon: 'repeat', action: () => st.modifyMusic(id, 'Loop', m => { m.loop = !m.loop; }) });
        break;
      }
      default:
        items.push({ label: 'Add Text Here', icon: 'text', action: at(() => { st.addTitle(TITLE_STYLES[0].style); setTab('text'); }) });
        items.push({ label: 'Add Flash Here', icon: 'sun', action: at(() => st.addMoment('flash')) });
        items.push({ label: 'Import Videos or Music…', icon: 'plus', action: () => st.importPanel() });
    }
    items.push({ sep: true });
    items.push({ label: 'Select All', icon: 'checklist', key: '⌘A', action: () => st.selectAll() });
    if (n > 0) items.push({ label: 'Deselect', icon: 'xcircle', action: () => st.deselectAll() });
    return items;
  }

  let menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  function openMenu(items, x, y) {
    closeMenu();
    const stack = [items];
    const el = document.createElement('div');
    el.className = 'menu';
    menuEl = el;
    const draw = () => {
      begin('menu');
      const list = stack[stack.length - 1];
      let h = stack.length > 1 ? `<button class="mi back" ${A(() => { stack.pop(); draw(); })}>${icon('left', 12, 2.4)}<span>Back</span></button><div class="msep"></div>` : '';
      for (const it of list) {
        if (it.sep) { h += '<div class="msep"></div>'; continue; }
        if (it.header) { h += `<div class="mh">${esc(it.header)}</div>`; continue; }
        const dis = it.enabled === false;
        h += `<button class="mi${dis ? ' dis' : ''}${it.on ? ' on' : ''}" ${dis ? '' : A(() => {
          if (it.sub) { stack.push(it.sub); draw(); return; }
          closeMenu(); it.action && it.action();
        })}><span class="mic">${it.on ? icon('check', 12, 2.6) : it.icon ? icon(it.icon, 13) : ''}</span><span class="ml">${esc(it.label)}</span>
          ${it.sub ? icon('right', 11, 2.4) : it.key ? `<span class="mk">${esc(it.key)}</span>` : ''}</button>`;
      }
      el.innerHTML = h;
      // keep it on screen
      const r = el.getBoundingClientRect();
      const nx = clamp(x, 6, innerWidth - r.width - 6), ny = clamp(y, 6, innerHeight - r.height - 6);
      el.style.left = nx + 'px'; el.style.top = ny + 'px';
    };
    el.style.left = '-9999px';
    document.body.appendChild(el);
    draw();
  }
  document.addEventListener('pointerdown', e => { if (menuEl && !menuEl.contains(e.target)) { closeMenu(); } }, true);

  // MARK: modals

  function modal(title, text, ok, destructive) {
    return new Promise(res => {
      begin('modal');
      const lay = $('#layer');
      const done = v => { lay.innerHTML = ''; lay.className = ''; res(v); };
      lay.className = 'on';
      lay.innerHTML = `<div class="scrim" ${A(() => done(false))}></div><div class="sheet small"><h3>${esc(title)}</h3><p>${esc(text).replace(/\n/g, '<br>')}</p>
        <div class="row end">${toolBtn('xmark', 'Cancel', () => done(false))}${destructive ? `<button class="tool danger" ${A(() => done(true))}>${icon('trash', 13)}<span>${esc(ok)}</span></button>` : toolBtn('check', ok, () => done(true), { prominent: true })}</div></div>`;
    });
  }

  // Export sheet (ExportSheet in Views.swift): Quality 720p / 1080p HD / 4K, Format H.264 / HEVC, Cancel · Export MP4.
  function exportSheet() {
    if (!st.project.clips.length) { st.flash('Add a video first'); return; }
    st.pause();
    let res = 1080, hevc = false;
    const lay = $('#layer');
    const close = () => { lay.innerHTML = ''; lay.className = ''; };
    const draw = () => {
      begin('modal');
      const p = st.project, sz = aspectSize(p.aspect, res);
      const can = !!(window.MediaRecorder && canvas.captureStream) && !!pickMime(false);
      const hevcOK = !!pickMime(true, true);
      lay.className = 'on';
      lay.innerHTML = `<div class="scrim" ${A(() => close())}></div><div class="sheet exp"><h3>Export Video</h3>
        <p class="mono dim">${sz.w} × ${sz.h}  ·  ${p.fps} fps  ·  ${timecode(st.duration, p.fps)}</p>
        ${sectionHeader('Quality')}<div class="row">${[[720, '720p'], [1080, '1080p HD'], [2160, '4K']].map(([r, l]) => chip(l, { on: res === r, act: () => { res = r; draw(); } })).join('')}</div>
        ${sectionHeader('Format')}<div class="row">${chip('H.264 — plays everywhere', { on: !hevc, act: () => { hevc = false; draw(); } })}${chip('HEVC — smaller file', { on: hevc, cls: hevcOK ? '' : 'na', act: () => { if (hevcOK) { hevc = true; draw(); } else st.flash("This iPad can't record HEVC here — H.264 it is"); } })}</div>
        ${can ? '' : '<p class="tip">This browser cannot record video. You can still save single frames as PNG.</p>'}
        <div class="row end">${toolBtn('xmark', 'Cancel', () => close())}
        ${can ? toolBtn('share', 'Export MP4', () => { close(); runExport(res, hevc); }, { prominent: true }) : toolBtn('photo', 'Save Frame', () => { close(); st.exportFrame(); }, { prominent: true })}</div></div>`;
    };
    draw();
  }
  /** File menu: Export Video (1080p)… / (4K)… go straight to the export, like the Mac menu items. */
  function quickExport(short, hevc) {
    if (!st.project.clips.length) { st.flash('Add a video first'); return; }
    if (!(window.MediaRecorder && canvas.captureStream && pickMime(false))) { exportSheet(); return; }
    runExport(short, hevc);
  }
  /** Best recorder format: MP4 (H.264, or HEVC when asked and possible), WebM only as a last resort. */
  function pickMime(hevc, strict = false) {
    if (!window.MediaRecorder) return null;
    const h264 = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4'];
    const h265 = ['video/mp4;codecs=hvc1.1.6.L150.B0,mp4a.40.2', 'video/mp4;codecs=hvc1,mp4a.40.2', 'video/mp4;codecs=hvc1', 'video/mp4;codecs=hev1'];
    const list = hevc ? (strict ? h265 : [...h265, ...h264]) : h264;
    for (const m of [...list, ...(strict ? [] : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'])]) {
      try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) {}
    }
    return null;
  }

  let exportRun = null;
  function runExport(short, hevc = false) {
    const p = st.project;
    const mime = pickMime(hevc);
    if (!mime) return;
    fsClose();
    st.pause();
    const size = aspectSize(p.aspect, short);
    player.exporting = { size };
    canvas.width = size.w; canvas.height = size.h;
    const stream = canvas.captureStream(p.fps);
    const ctx = media.unlockAudio();
    let dest = null;
    if (ctx) {
      try { dest = ctx.createMediaStreamDestination(); media.audio.master.connect(dest); dest.stream.getAudioTracks().forEach(t => stream.addTrack(t)); } catch (e) { dest = null; }
    }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: short >= 2160 ? (hevc ? 30e6 : 45e6) : short >= 1080 ? (hevc ? 8e6 : 12e6) : 6e6 });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    let cancelled = false;
    const lay = $('#layer');
    const cleanup = () => {
      player.exporting = null;
      if (dest) { try { media.audio.master.disconnect(dest); } catch (e) {} }
      exportRun = null; st.exportJob = null;
      lay.innerHTML = ''; lay.className = '';
      layoutPreview(); player.dirty = true;
    };
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const wasCancelled = cancelled;
      cleanup();
      if (wasCancelled) { st.flash('Export cancelled'); return; }
      const blob = new Blob(chunks, { type: mime.split(';')[0] });
      readySheet(blob, 'My Decor video.' + (mime.includes('mp4') ? 'mp4' : 'webm'));
    };
    begin('modal');
    lay.className = 'on';
    lay.innerHTML = `<div class="scrim"></div><div class="sheet small center"><h3>Exporting ${short}p…</h3>
      <div class="pbar"><i id="pfill"></i></div><p class="mono dim" id="ppct">0%</p>
      ${toolBtn('xmark', 'Cancel', () => { cancelled = true; st.pause(); try { rec.stop(); } catch (e) { cleanup(); } })}</div>`;
    st.exportJob = { cancel: () => {} };
    st.time = 0;
    player.dirty = true;
    player.renderPreview();
    rec.start(250);
    setTimeout(() => { st.seek(0); player.play(); }, 120);
    exportRun = {
      progress() {
        const f = st.duration > 0 ? clamp(st.time / st.duration, 0, 1) : 0;
        const el = $('#pfill'); if (el) el.style.width = (f * 100).toFixed(1) + '%';
        const pp = $('#ppct'); if (pp) pp.textContent = Math.round(f * 100) + '%';
      },
      finish() { setTimeout(() => { try { rec.stop(); } catch (e) { cleanup(); } }, 200); },
    };
  }

  function readySheet(blob, name) {
    begin('modal');
    const lay = $('#layer');
    const url = URL.createObjectURL(blob);
    const close = () => { lay.innerHTML = ''; lay.className = ''; setTimeout(() => URL.revokeObjectURL(url), 60000); };
    const file = new File([blob], name, { type: blob.type });
    const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
    lay.className = 'on';
    const isImg = blob.type.startsWith('image/');
    lay.innerHTML = `<div class="scrim" ${A(() => close())}></div><div class="sheet"><h3>${isImg ? 'Frame ready' : 'Your video is ready'}</h3>
      <div class="readyprev">${isImg ? `<img src="${url}">` : `<video src="${url}" controls playsinline preload="metadata"></video>`}</div>
      <p class="mono dim">${esc(name)}  ·  ${(blob.size / 1048576).toFixed(1)} MB</p>
      <div class="row end">${toolBtn('xmark', 'Close', () => close())}
      ${canShare ? toolBtn('share', 'Share / Save…', () => { navigator.share({ files: [file] }).catch(() => {}); }) : ''}
      <a class="tool prom" href="${url}" download="${esc(name)}">${icon('share', 13)}<span>Download</span></a></div></div>`;
  }

  function saveProjectAs() {
    const blob = new Blob([JSON.stringify(st.project, null, 2)], { type: 'application/json' });
    st.autosave(true);
    readySheet(blob, 'My Project.decor');
  }
  function openProject() {
    const i = $('#projin'); i.value = '';
    i.onchange = async () => {
      const f = i.files[0];
      if (!f) return;
      try {
        const { fixProject } = await import('./model.js');
        const q = fixProject(JSON.parse(await f.text()));
        await media.restoreFiles([...q.clips.map(c => c.path), ...q.music.map(m => m.path), ...q.media.map(m => m.path)]);
        for (const m of q.music) if (media.isLib(m.path)) await media.ensureLibrary(m.path.slice(4));
        st.load(q); st.dirty = true;
      } catch (e) { st.flash("Couldn't open that project"); }
    };
    i.click();
  }

  // MARK: full-screen preview

  let fsOpen = false, fsLast = 0, fsShow = false, fsOpened = 0;
  const fs = $('#fs');
  function fsOpenView() {
    if (!st.project.clips.length) { st.flash('Add a video first'); return; }
    if (fsOpen) return;
    fsOpen = true; fsOpened = performance.now();
    fs.dataset.cmp = st.compareOn ? '1' : '';
    st.compareOn = false;
    fs.classList.add('on');
    $('#fsvid').appendChild(canvas);
    fsLayout();
    fsShow = false;
    st.emit();
  }
  function fsClose() {
    if (!fsOpen) return;
    fsOpen = false;
    fs.classList.remove('on');
    pvbox.insertBefore(canvas, pvbox.firstChild);
    canvas.style.width = ''; canvas.style.height = '';
    if (fs.dataset.cmp) st.compareOn = true;
    layoutPreview();
    player.dirty = true;
    st.emit();
  }
  ui.fsToggle = () => fsOpen ? fsClose() : fsOpenView();
  function fsLayout() {
    const r = aspectSize(st.project.aspect, 100);
    const ar = r.w / r.h;
    const W = innerWidth, H = innerHeight;
    const w = Math.min(W, H * ar), h = w / ar;
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const { w: rw, h: rh } = player.renderSize();
    const bw = Math.max(2, Math.min(Math.round(w * dpr), rw * 1.5)), bh = Math.round(bw * rh / rw);
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    player.dirty = true;
  }
  addEventListener('resize', () => { if (fsOpen) fsLayout(); });
  function fsPoke() { if (performance.now() - fsOpened < 500) return; fsLast = performance.now(); fsShow = true; }
  fs.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') fsPoke(); });
  let fsTapT = 0, fsTapTimer = null;
  fs.addEventListener('pointerup', e => {
    if (e.target.closest('#fsui .ctl')) return;
    const now = performance.now();
    if (now - fsTapT < 300) { clearTimeout(fsTapTimer); fsTapT = 0; fsClose(); return; }
    fsTapT = now;
    fsTapTimer = setTimeout(() => { st.togglePlay(); fsLast = performance.now(); fsShow = true; }, 260);
  });
  let fsBuilt = false;
  function renderFS() {
    const ui2 = $('#fsui');
    if (!fsBuilt || ui2.dataset.play !== String(st.playing)) {
      fsBuilt = true;
      begin('fs');
      ui2.dataset.play = String(st.playing);
      ui2.innerHTML = `<button class="ctl fsexit" ${A(() => fsClose())}>${icon('collapse', 13)}<span>Exit Full Screen</span></button>
        <div class="ctl fsbar"><div class="fsscrub" id="fsscrub"><i id="fsfill"></i><b id="fsknob"></b></div>
        <div class="row"><span class="mono" id="fstc"></span><span class="flex"></span>
        ${toolBtn('left', '', () => { st.step(-1); fsPoke(); })}
        <button class="playb big2" ${A(() => { st.togglePlay(); fsPoke(); })}>${icon(st.playing ? 'pause' : 'play', 20)}</button>
        ${toolBtn('right', '', () => { st.step(1); fsPoke(); })}<span class="flex"></span><span class="mono dim" id="fsdur"></span></div></div>`;
    }
    const idle = performance.now() - fsLast > 2000;
    if (idle && fsShow && st.playing) fsShow = false;
    ui2.style.opacity = fsShow || !st.playing ? 1 : 0;
    const f = st.duration > 0 ? clamp(st.time / st.duration, 0, 1) : 0;
    $('#fsfill').style.width = f * 100 + '%';
    $('#fsknob').style.left = f * 100 + '%';
    $('#fstc').textContent = timecode(st.time, st.fps);
    $('#fsdur').textContent = timecode(st.duration, st.fps);
  }
  fs.addEventListener('pointerdown', e => {
    const sc = e.target.closest('#fsscrub');
    if (!sc) return;
    e.preventDefault(); e.stopPropagation();
    const set = ev => { const r = sc.getBoundingClientRect(); st.pause(); st.seek(clamp((ev.clientX - r.left) / r.width, 0, 1) * st.duration); fsPoke(); };
    set(e);
    sc.setPointerCapture(e.pointerId);
    const mv = ev => set(ev);
    const upf = () => { sc.removeEventListener('pointermove', mv); sc.removeEventListener('pointerup', upf); };
    sc.addEventListener('pointermove', mv); sc.addEventListener('pointerup', upf);
  });

  // MARK: keyboard (KeyHandler + menu shortcuts)

  addEventListener('keydown', e => {
    media.unlockAudio();
    const tgt = e.target;
    const typing = tgt && (tgt.tagName === 'TEXTAREA' || (tgt.tagName === 'INPUT' && tgt.type !== 'color' && tgt.type !== 'file'));
    const cmd = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (cmd) {
      if (typing && ['z', 'x', 'c', 'v', 'a'].includes(k) && !e.shiftKey) return;
      let handled = true;
      if (k === 'z') e.shiftKey ? st.redo() : st.undo();
      else if (k === 'n') st.newProject();
      else if (k === 'i') st.importPanel();
      else if (k === 'o') openProject();
      else if (k === 's') e.shiftKey ? saveProjectAs() : (st.autosave(true), st.flash('Saved'));
      else if (k === 'e') e.altKey ? st.exportFrame() : e.shiftKey ? quickExport(2160, true) : exportSheet();
      else if (k === 'x') st.cutSelection();
      else if (k === 'c') e.shiftKey ? st.copyLook() : st.copySelection();
      else if (k === 'v') e.shiftKey ? st.pasteLook(e.altKey) : st.paste();
      else if (k === 'd') st.duplicateSelection();
      else if (k === 'a') e.shiftKey ? st.deselectAll() : st.selectAll();
      else if (k === 'b') st.splitAtPlayhead();
      else if (k === 'k') e.shiftKey ? st.deleteKeyframeHere() : st.addKeyframe();
      else if (k === 'f') e.shiftKey ? st.freezeFrame(1) : ui.fsToggle();
      else if (k === '\\') toggleCompare();
      else if (k === '=' || k === '+') timeline.setPPS(st.pps * 1.5);
      else if (k === '-') timeline.setPPS(st.pps / 1.5);
      else if (k >= '1' && k <= '7') setTab(TABS[+k - 1][0]);
      else if (k === 'backspace' && e.shiftKey) st.deleteEverything();
      else handled = false;
      if (handled) e.preventDefault();
      return;
    }
    if (typing || e.altKey) return;
    if ($('#layer').className === 'on') { if (k === 'escape') { $('#layer').innerHTML = ''; $('#layer').className = ''; } return; }
    let handled = true;
    switch (e.key) {
      case ' ': st.togglePlay(); break;
      case 'ArrowLeft': e.shiftKey ? st.step(-st.fps) : st.step(-1); break;
      case 'ArrowRight': e.shiftKey ? st.step(st.fps) : st.step(1); break;
      case 'ArrowUp': st.jumpClip(-1); break;
      case 'ArrowDown': st.jumpClip(1); break;
      case 'Backspace': case 'Delete': st.deleteSelection(); break;
      case 'Escape':
        if (menuEl) { closeMenu(); break; }
        if (fsOpen) { fsClose(); break; }
        st.selection = null; st.multi = new Set(); st.compareOn = false; player.dirty = true; st.emit(); break;
      case 'Home': st.pause(); st.seek(0); break;
      case 'End': st.pause(); st.seek(st.duration); break;
      default:
        if (k === '\\') toggleCompare();
        else if (k === 'k') st.addKeyframe();
        else if (k === 's') st.splitAtPlayhead();
        else if (k === 'f') st.freezeFrame(1);
        else handled = false;
    }
    if (handled) e.preventDefault();
  });

  // drag & drop files (Mac browsers)
  addEventListener('dragover', e => { e.preventDefault(); });
  addEventListener('drop', e => {
    e.preventDefault();
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length) st.importFiles(files);
  });

  // save on the way out
  document.addEventListener('visibilitychange', () => { if (document.hidden) { st.autosave(); st.pause(); } });
  addEventListener('pagehide', () => st.autosave());

  requestAnimationFrame(loop);
  return ui;
}
