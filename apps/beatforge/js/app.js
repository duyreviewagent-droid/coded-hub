// BeatForge UI (port of Views.swift + main.swift): top bar, browser, playlist, floating windows, menus, keyboard.
import { AppModel, KINDS, KIND_TITLE, KIND_HUE, isDrum, noteName, stepRow, lengthSteps, PANELS, PANEL_TITLE, PANEL_DEFAULT, clone } from './model.js';
import { Playlist, PianoRoll, hsb } from './grids.js';
import { IC, PANEL_ICON } from './icons.js';

const m = new AppModel({ persist: !/[?&]nosave/.test(location.search) });
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hue = (h, s = 0.55, b = 0.85) => hsb(h, s, b);
const ACCENT = '#FF9C3A', GREEN = '#9EF07B';
const SYNTHS = ['sub', 'bass', 'pluck', 'lead', 'pad', 'keys', 'bell'];
const DRUM_KINDS = ['kick', 'snare', 'clap', 'hatClosed', 'hatOpen', 'tom', 'rim', 'cymbal'];
const INSTR = KINDS.filter(k => k !== 'sampler');

const ui = {
  dragging: null,          // active knob/fader/step/panel drag
  pending: false, raf: 0,
  openDrums: true, openSynths: true,
  suppressClick: false,
  octave: 5, held: new Map(),
  meterVals: new Float32Array(258),
};
window.BF = { m, ui };

// MARK: value bindings for knobs and faders

function getVal(key) {
  const [scope, a, b] = key.split(':');
  if (scope === 'proj') return m.project[a];
  if (scope === 'ch') { const c = m.chan(a); return c ? c[b] : 0; }
  return 0;
}
function setVal(key, v) {
  const [scope, a, b] = key.split(':');
  if (scope === 'proj') { m.project[a] = v; m.projectChanged(); }
  else if (scope === 'ch') m.updateChannel(a, c => { c[b] = b === 'pitch' ? Math.round(v) : v; });
}

// MARK: controls

function arcPath(cx, cy, r, a0, a1) {
  const rad = d => d * Math.PI / 180;
  if (a1 - a0 < 0.5) return '';
  const x0 = cx + r * Math.cos(rad(a0)), y0 = cy + r * Math.sin(rad(a0)), x1 = cx + r * Math.cos(rad(a1)), y1 = cy + r * Math.sin(rad(a1));
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
function knobSVG(frac, size, color, bipolar) {
  const S = size + 6, c = S / 2, R = size / 2 + 3 - 1.25;
  let f0 = 0, f1 = frac * 0.75;
  if (bipolar) { f0 = Math.min(0.375, frac * 0.75); f1 = Math.max(0.375, frac * 0.75); }
  const arc = arcPath(c, c, R, 135 + f0 * 360, 135 + f1 * 360);
  const ang = -135 + frac * 270;
  const len = size * 0.3, off = size * 0.22;
  return `<svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">
    <circle cx="${c}" cy="${c}" r="${size / 2}" fill="url(#knobGrad)"/><circle cx="${c}" cy="${c}" r="${size / 2 - 0.5}" fill="none" stroke="rgba(0,0,0,0.55)"/>
    ${arc ? `<path d="${arc}" stroke="${color}" stroke-width="2.5" fill="none"/>` : ''}
    <rect x="${c - 1}" y="${c - off - len / 2}" width="2" height="${len}" rx="1" fill="rgba(255,255,255,0.95)" transform="rotate(${ang.toFixed(1)} ${c} ${c})"/></svg>`;
}
const KNOB_DEFS = {};
function knob(key, o = {}) {
  const def = Object.assign({ min: 0, max: 1, def: 0.5, label: null, size: 26, color: ACCENT, bipolar: false, fmt: null, title: '' }, o);
  KNOB_DEFS[key + '|' + def.size] = def;
  const v = getVal(key), frac = (v - def.min) / (def.max - def.min);
  const showVal = ui.dragging && ui.dragging.key === key;
  return `<div class="knob" data-knob="${key}" data-ks="${def.size}" title="${esc(def.title || def.label || '')}" ${o.hint ? `data-hint="${esc(o.hint)}"` : ''}>
    <div class="kface">${knobSVG(frac, def.size, def.color, def.bipolar)}</div>${def.label ? `<div class="klabel">${esc(showVal ? fmtKnob(def, v) : def.label)}</div>` : ''}</div>`;
}
function fmtKnob(def, v) { return def.fmt ? def.fmt(v) : `${Math.round((v - def.min) / (def.max - def.min) * 100)}%`; }
function refreshKnob(el) {
  const key = el.dataset.knob, def = KNOB_DEFS[key + '|' + el.dataset.ks]; if (!def) return;
  const v = getVal(key), frac = (v - def.min) / (def.max - def.min);
  el.querySelector('.kface').innerHTML = knobSVG(frac, def.size, def.color, def.bipolar);
  const l = el.querySelector('.klabel'); if (l) l.textContent = ui.dragging && ui.dragging.key === key ? fmtKnob(def, v) : def.label;
}
function fader(key, def) {
  const v = getVal(key);
  return `<div class="fader" data-fader="${key}" data-def="${def}"><div class="ftrack"></div><div class="fcap" style="bottom:calc((100% - 14px) * ${v})"></div></div>`;
}
const tiny = (title, on, act, arg = '', color = ACCENT, extra = '') =>
  `<button class="tiny ${on ? 'on' : ''}" style="--c:${color}" data-act="${act}" data-arg="${esc(arg)}" ${extra}>${title}</button>`;
const toolBtn = (icon, on, act, arg, hint) => `<button class="tool ${on ? 'on' : ''}" data-act="${act}" data-arg="${arg}" data-hint="${esc(hint)}" title="${esc(hint)}">${icon}</button>`;
const meter = (id, w = 5) => `<div class="meter" style="width:${w}px"><div class="mfill" data-meter="${id}"></div></div>`;

// MARK: layout skeleton

document.body.insertAdjacentHTML('afterbegin', `
<svg width="0" height="0" style="position:absolute"><defs><linearGradient id="knobGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6B767D"/><stop offset="1" stop-color="#3E464B"/></linearGradient></defs></svg>
<div id="app">
  <div id="top"></div>
  <div id="main">
    <div id="browser"></div>
    <div id="ws">
      <div id="plpanel"><div id="patlist"></div><div id="plhost"><div class="zoomer"><button data-act="plZoom" data-arg="0.8">${IC.zoomOut}</button><button data-act="plZoom" data-arg="1.25">${IC.zoomIn}</button></div></div></div>
      <div id="panels"></div>
    </div>
  </div>
  <div id="toast"></div>
  <div id="layer"></div>
  <input type="file" id="fileSound" accept="audio/*,.wav,.mp3,.m4a,.aif,.aiff,.caf,.ogg" multiple hidden>
  <input type="file" id="fileSong" accept=".beatforge,.json,application/json" hidden>
</div>`);

const playlist = new Playlist(m, $('#plhost'));
const panelsEl = $('#panels');
for (const p of PANELS) {
  panelsEl.insertAdjacentHTML('beforeend', `<div class="panel" id="panel-${p}" data-panel="${p}">
    <div class="ptitle" data-move="${p}"><span class="pic">${PANEL_ICON[p]}</span><span class="ptext"></span><button class="pclose" data-act="close" data-arg="${p}" title="Close">${IC.x}</button></div>
    <div class="pbody"></div><div class="presize" data-resize="${p}">${IC.resize}</div></div>`);
}
$('#panel-piano .pbody').innerHTML = `<div class="ptool" id="pianoTool"></div><div class="phost" id="pianoHost"></div>`;
const piano = new PianoRoll(m, $('#pianoHost'));

// MARK: top bar

function renderTop() {
  const p = m.project, pat = m.pattern;
  $('#top').innerHTML = `
    <div class="tmenus">
      <div class="trow"><span class="brand">${IC.brand}<b>BeatForge</b></span>
        ${['FILE', 'EDIT', 'ADD', 'PATTERNS', 'VIEW'].map(n => `<button class="mbtn" data-act="menu" data-arg="${n}">${n}</button>`).join('')}</div>
      <div class="hint" id="hint">${esc(m.hint)}</div>
    </div>
    <div class="tsep"></div>
    ${knob('proj:masterVolume', { def: 1.0, label: 'Master', size: 20, color: GREEN, hint: 'Master volume' })}
    ${knob('proj:swing', { min: 0, max: 0.6, def: 0, label: 'Swing', size: 20, hint: 'Swing — pushes every second 16th note later for a groovier feel' })}
    <div class="modes" data-hint="PAT plays only the selected pattern — SONG plays the whole playlist (L)">
      <button class="mode ${!m.songMode ? 'on' : ''}" data-act="mode" data-arg="0"><i></i>PAT</button>
      <button class="mode ${m.songMode ? 'on' : ''}" data-act="mode" data-arg="1"><i></i>SONG</button>
    </div>
    <div class="transport">
      <button class="tbtn play ${m.playing ? 'playing' : ''}" data-act="play" data-hint="Play / pause (Space)" id="playBtn">${m.playing ? IC.pause : IC.play}</button>
      <button class="tbtn" data-act="stop" data-hint="Stop">${IC.stop}</button>
    </div>
    <div class="lcd tempo" data-bpm="1" data-hint="Tempo — drag up/down, double-tap to type"><span id="bpm">${p.bpm.toFixed(3)}</span></div>
    <div class="lcd pos" data-hint="Song position — bar : beat : step"><span class="big" id="posA">1:01</span><span class="small" id="posB">:01</span><span class="bst">B:S:T</span></div>
    <div class="picker" data-hint="Pattern selector — pick which pattern you're editing">
      <button class="lcd pname" data-act="patMenu"><i style="background:${hue(pat.hue)}"></i><span>${esc(pat.name)}</span>${IC.chevD}</button>
      <button class="pplus" data-act="addPattern" title="New pattern">${IC.plus}</button>
    </div>
    <div class="tspace"></div>
    <div class="tools">
      ${toolBtn(IC.list, m.showBrowser, 'browser', '', 'Browser (F8)')}
      ${toolBtn(IC.keys, m.openPanels.has('piano'), 'toggle', 'piano', 'Piano roll (F7)')}
      ${toolBtn(IC.grid, m.openPanels.has('rack'), 'toggle', 'rack', 'Channel rack (F6)')}
      ${toolBtn(IC.sliders, m.openPanels.has('mixer'), 'toggle', 'mixer', 'Mixer (F9)')}
    </div>
    <div class="mmeters">${meter('L', 4)}${meter('R', 4)}</div>`;
}

// MARK: browser + pattern list

function renderBrowser() {
  const b = $('#browser');
  b.style.display = m.showBrowser ? '' : 'none';
  if (!m.showBrowser) return;
  const item = k => `<button class="bitem" data-act="addKind" data-arg="${k}" data-hint="Add ${KIND_TITLE[k]} to the Channel rack">
    <span class="bic" style="color:${hue(KIND_HUE[k])}">${isDrum(k) ? IC.wave : IC.keys}</span><span>${KIND_TITLE[k]}</span><span class="bplus">${IC.plus}</span></button>`;
  const folder = (name, open, act) => `<button class="bfolder" data-act="${act}"><span class="chev">${open ? IC.chevD : IC.chevR}</span><span class="fic">${IC.folder}</span><b>${name}</b></button>`;
  b.innerHTML = `<div class="bhead"><b>Browser</b><span>- All</span></div>
  <div class="bscroll" data-scroll="browser">
    ${folder('Drums', ui.openDrums, 'fDrums')}${ui.openDrums ? DRUM_KINDS.map(item).join('') : ''}
    ${folder('Synths', ui.openSynths, 'fSynths')}${ui.openSynths ? SYNTHS.map(item).join('') : ''}
    <button class="bfolder imp" data-act="importSound"><span class="fic dim">${IC.folder}</span><span>Import sound…</span></button>
    <div class="bnote">Tap a sound to add it to the Channel rack. You can also drop audio files onto the Channel rack.</div>
  </div>`;
}

function renderPatList() {
  $('#patlist').innerHTML = `<div class="plhead"><b>Patterns</b><button data-act="addPattern" title="New pattern">${IC.plus}</button></div>
  <div class="plscroll" data-scroll="patlist" data-hint="Tap a pattern, then tap in the playlist to paint it in">
    ${m.project.patterns.map(p => `<div class="prow ${p.id === m.currentPattern ? 'on' : ''}" data-act="selPattern" data-arg="${p.id}" data-ctx="pattern" data-id="${p.id}">
      <i style="background:${hue(p.hue, 0.35, 0.7)}"></i><span>${esc(p.name)}</span></div>`).join('')}
  </div>`;
}

// MARK: channel rack

const STEP_W = 22, ROW_H = 28;
function renderRack() {
  const pat = m.pattern, chans = m.project.channels;
  const L = lengthSteps(pat);
  const heads = chans.map((c, i) => {
    const sel = m.selectedChannel === c.id;
    return `<div class="chead" style="height:${ROW_H}px">
      <button class="led ${c.mute ? 'off' : ''}" data-act="mute" data-arg="${c.id}" title="${c.mute ? 'Unmute' : 'Mute'}"></button>
      ${knob(`ch:${c.id}:pan`, { min: -1, max: 1, def: 0, size: 14, bipolar: true, title: 'Pan' })}
      ${knob(`ch:${c.id}:volume`, { def: 0.8, size: 14, title: 'Volume' })}
      <span class="cnum" title="Mixer track">${i + 1}</span>
      <button class="cname ${sel ? 'sel' : ''}" data-act="openChannel" data-arg="${c.id}" data-ctx="channel" data-id="${c.id}">${esc(c.name)}</button>
      <button class="csel ${sel ? 'on' : ''}" data-act="selChannel" data-arg="${c.id}" title="Select"><i></i></button>
    </div>`;
  }).join('');
  const rows = chans.map(c => {
    const notes = pat.notes[c.id] || [];
    if (notes.length) {
      const lo = Math.min(...notes.map(n => n.pitch)) - 1, hi = Math.max(...notes.map(n => n.pitch)) + 1;
      const W = STEP_W * L, H = ROW_H, rh = H - 4;
      let s = `<svg width="${W}" height="${H}"><rect x="1.5" y="2.5" width="${W - 3}" height="${rh - 1}" rx="2" fill="#2A2F33" stroke="rgba(0,0,0,0.6)"/>`;
      for (const n of notes) {
        const y = 2 + rh - 3 - (n.pitch - lo) / Math.max(1, hi - lo) * (rh - 6);
        s += `<rect x="${n.start * STEP_W + 1}" y="${(y - 1.5).toFixed(1)}" width="${Math.max(2, n.length * STEP_W - 2)}" height="3" fill="#9EE08A"/>`;
      }
      for (let b = 16; b < L; b += 16) s += `<rect x="${b * STEP_W}" y="2" width="1" height="${rh}" fill="rgba(255,255,255,0.15)"/>`;
      return `<div class="nprev" data-act="pianoFor" data-arg="${c.id}" title="This channel uses the Piano roll — tap to edit" style="width:${W}px;height:${H}px">${s}</svg></div>`;
    }
    const row = stepRow(pat, c.id);
    return `<div class="steprow" data-ch="${c.id}" style="width:${STEP_W * L}px;height:${ROW_H}px">${row.map((v, i) => stepHTML(v, i)).join('')}</div>`;
  }).join('');
  $('#panel-rack .pbody').innerHTML = `
  <div class="rhead">
    <span class="dimb">All</span>${knob('proj:swing', { min: 0, max: 0.6, def: 0, size: 14, title: 'Swing' })}
    <span class="flex"></span><span class="dim">Steps</span>
    ${[1, 2, 4, 8].map(b => tiny(String(b * 16), pat.bars === b, 'bars', b)).join('')}
  </div>
  <div class="rscroll" data-scroll="rackV" data-hint="Channel rack — tap steps to make a beat · tap a name for its settings · long-press a name for more">
    <div class="rgrid">
      <div class="rheads">${heads}</div>
      <div class="rsteps" data-scroll="rackH"><div class="rinner">${rows}<div class="splay" id="stepPlayhead" style="width:${STEP_W}px;height:${chans.length * (ROW_H + 2)}px"></div></div></div>
    </div>
    <button class="radd" data-act="addMenu" title="Add a channel">${IC.plus}</button>
  </div>`;
}
function stepHTML(v, i) {
  const grp = Math.floor(i / 4) % 2 === 0 ? 'a' : 'b';
  return `<div class="step ${v > 0 ? 'on' : grp}" data-i="${i}" style="left:${i * STEP_W + 1}px;width:${STEP_W - 2}px">${v > 0 ? `<i style="width:${(STEP_W - 6) * v}px"></i>` : ''}</div>`;
}

// MARK: piano roll toolbar

function renderPianoTool() {
  const c = m.channel;
  const has = m.pianoSel.size > 0;
  $('#pianoTool').innerHTML = `
    <button class="lcd small" data-act="chanMenu">${esc(c ? c.name : 'Channel')} ${IC.chevD}</button>
    <span class="dim" style="margin-left:6px">Snap</span>
    ${[[0.5, '1/32'], [1, '1/16'], [2, '1/8'], [4, '1/4']].map(([v, t]) => tiny(t, m.snap === v, 'snap', v)).join('')}
    <span class="sep"></span>
    ${tiny(IC.marquee + ' Select', piano.selectMode, 'selMode', '', ACCENT, 'title="Select tool: drag a box around notes (or Shift-drag)"')}
    ${tiny(IC.up, false, 'transpose', 1, ACCENT, `title="Transpose up" ${has ? '' : 'disabled'}`)}
    ${tiny(IC.down, false, 'transpose', -1, ACCENT, `title="Transpose down" ${has ? '' : 'disabled'}`)}
    ${tiny(IC.trash, false, 'delNotes', '', ACCENT, `title="Delete selected notes" ${has ? '' : 'disabled'}`)}
    ${tiny(IC.zoomOut, false, 'prZoom', 0.8, ACCENT, 'title="Zoom out"')}${tiny(IC.zoomIn, false, 'prZoom', 1.25, ACCENT, 'title="Zoom in"')}
    <span class="flex"></span>
    <span class="dim hinttxt">Tap draw · drag move · drag end to resize · long-press / right-click erase · ⇧-drag select · ↑↓ transpose</span>`;
}

// MARK: channel settings

function renderSettings() {
  const c = m.channel;
  const body = $('#panel-settings .pbody');
  if (!c) { body.innerHTML = `<div class="dim pad">Select a channel</div>`; return; }
  const id = c.id;
  body.innerHTML = `<div class="insp" data-scroll="insp">
    <div class="irow"><button class="lcd small" data-act="kindMenu" data-arg="${id}">${KIND_TITLE[c.kind]} ${IC.chevD}</button><span class="flex"></span>
      <button class="icbtn acc" data-act="preview" data-arg="${id}" title="Preview sound">${IC.speaker}</button></div>
    ${c.kind === 'sampler' ? `<div class="dim small2">${esc(m.sampleLabel(c))}</div><button class="sbtn" data-act="loadSample" data-arg="${id}">Load sample…</button>` : ''}
    <div class="kgrid">
      ${knob(`ch:${id}:volume`, { def: 0.8, label: 'Volume' })}
      ${knob(`ch:${id}:pan`, { min: -1, max: 1, def: 0, label: 'Pan', bipolar: true, fmt: v => Math.abs(v) < 0.005 ? 'C' : `${Math.round(Math.abs(v) * 100)}${v < 0 ? 'L' : 'R'}` })}
      ${knob(`ch:${id}:pitch`, { min: -24, max: 24, def: 0, label: 'Pitch', bipolar: true, fmt: v => `${v >= 0 ? '+' : ''}${Math.round(v)} st` })}
      ${knob(`ch:${id}:cutoff`, { def: 1, label: 'Tone' })}
      ${knob(`ch:${id}:attack`, { min: 0.002, max: 1.5, def: 0.005, label: 'Attack', fmt: v => `${Math.round(v * 1000)} ms` })}
      ${knob(`ch:${id}:release`, { min: 0.01, max: 3, def: 0.15, label: 'Release', fmt: v => `${v.toFixed(2)} s` })}
      ${knob(`ch:${id}:reverb`, { def: 0, label: 'Reverb' })}
      ${knob(`ch:${id}:delay`, { def: 0, label: 'Delay' })}
    </div>
    <div class="irow" title="Which note the step sequencer plays for this channel"><span class="dim">Step note</span><span class="flex"></span>
      <button class="icbtn" data-act="root" data-arg="-1">${IC.minus}</button><b class="mono rootn">${noteName(c.rootNote)}</b><button class="icbtn" data-act="root" data-arg="1">${IC.plus}</button></div>
    <div class="irow">
      ${tiny('M', c.mute, 'mute', id, '#FF3B30')}${tiny('S', c.solo, 'solo', id, GREEN)}<span class="flex"></span>
      <button class="icbtn" data-act="pianoFor" data-arg="${id}" title="Piano roll">${IC.keys}</button>
      <button class="icbtn" data-act="dupChannel" data-arg="${id}" title="Clone channel">${IC.clone}</button>
      <button class="icbtn" data-act="delChannel" data-arg="${id}" title="Delete channel">${IC.trash}</button>
    </div></div>`;
}

// MARK: mixer

function delayName(t) { return ({ 2: '1/8', 3: '3/16', 4: '1/4', 6: '3/8' })[t] || String(t); }
function renderMixer() {
  const strips = m.project.channels.map((c, i) => {
    const sel = m.selectedChannel === c.id;
    return `<div class="strip">
      <span class="snum">${i + 1}</span>
      <button class="sname ${sel ? 'sel' : ''}" data-act="selChannel" data-arg="${c.id}">${esc(c.name)}</button>
      ${knob(`ch:${c.id}:reverb`, { def: 0, label: 'Rev', size: 18 })}
      ${knob(`ch:${c.id}:delay`, { def: 0, label: 'Dly', size: 18 })}
      ${knob(`ch:${c.id}:pan`, { min: -1, max: 1, def: 0, label: 'Pan', size: 18, bipolar: true })}
      <div class="fz">${fader(`ch:${c.id}:volume`, 0.8)}${meter(i)}</div>
      <div class="sfoot"><button class="led big ${c.mute ? 'off' : ''}" data-act="mute" data-arg="${c.id}" title="Mute"></button>${tiny('S', c.solo, 'solo', c.id, GREEN)}</div>
    </div>`;
  }).join('');
  $('#panel-mixer .pbody').innerHTML = `<div class="mixer" data-scroll="mixer" data-hint="Mixer — faders set volume, knobs set reverb / delay / pan">
    <div class="strip master">
      <span class="snum">M</span><div class="mname">Master</div>
      <div class="hk">${knob('proj:reverbSize', { def: 0.5, label: 'Room', size: 18, color: GREEN })}${knob('proj:delayFeedback', { min: 0, max: 0.85, def: 0.4, label: 'Echo', size: 18, color: GREEN })}</div>
      <button class="dmenu" data-act="delayMenu">Delay ${delayName(m.project.delayTime)} ${IC.chevD}</button>
      <div class="fz">${fader('proj:masterVolume', 1.0)}${meter('L')}${meter('R')}</div>
      <span class="dim small2">Out</span>
    </div>
    <div class="mdiv"></div>${strips}</div>`;
}

// MARK: panels

function panelTitle(p) {
  switch (p) {
    case 'rack': return `Channel rack — ${m.pattern.name}`;
    case 'piano': return `Piano roll — ${m.channel ? m.channel.name : ''}`;
    case 'settings': return `Channel settings — ${m.channel ? m.channel.name : ''}`;
    default: return 'Mixer';
  }
}
function wsSize() { const r = $('#ws').getBoundingClientRect(); return { w: r.width, h: r.height }; }
function clampFrame(f) {
  const { w, h } = wsSize();
  if (w < 50) return f;
  f.w = Math.max(260, Math.min(f.w, w - 4)); f.h = Math.max(180, Math.min(f.h, h - 4));
  f.x = Math.min(Math.max(-f.w + 80, f.x), w - 80); f.y = Math.min(Math.max(0, f.y), h - 30);
  return f;
}
// keep whole windows on screen when the screen is smaller than their saved frames (start-up / rotation)
function fitFrames() {
  const { w, h } = wsSize(); if (w < 50) return;
  for (const p of PANELS) {
    const f = m.panelFrames[p] || (m.panelFrames[p] = clone(PANEL_DEFAULT[p]));
    if (f.x + f.w > w) f.x = Math.max(0, w - f.w);
    if (f.y + f.h > h) f.y = Math.max(0, h - f.h);
    clampFrame(f);
  }
}
function layoutPanels() {
  m.panelOrder.forEach((p, i) => {
    const el = $('#panel-' + p);
    const open = m.openPanels.has(p);
    el.style.display = open ? '' : 'none';
    if (!open) return;
    const f = clampFrame(m.panelFrames[p] || clone(PANEL_DEFAULT[p]));
    el.style.left = f.x + 'px'; el.style.top = f.y + 'px'; el.style.width = f.w + 'px'; el.style.height = f.h + 'px';
    el.style.zIndex = 10 + i;
    el.querySelector('.ptext').textContent = panelTitle(p);
  });
}

// MARK: render loop

function saveScroll() {
  const s = {};
  document.querySelectorAll('[data-scroll]').forEach(e => { s[e.dataset.scroll] = [e.scrollLeft, e.scrollTop]; });
  return s;
}
function restoreScroll(s) {
  document.querySelectorAll('[data-scroll]').forEach(e => { const v = s[e.dataset.scroll]; if (v) { e.scrollLeft = v[0]; e.scrollTop = v[1]; } });
}
function renderAll() {
  const sc = saveScroll();
  renderTop(); renderBrowser(); renderPatList();
  if (m.openPanels.has('rack')) renderRack();
  if (m.openPanels.has('piano')) renderPianoTool();
  if (m.openPanels.has('settings')) renderSettings();
  if (m.openPanels.has('mixer')) renderMixer();
  layoutPanels();
  restoreScroll(sc);
  renderToast();
  playlist.dirty = true; piano.dirty = true;
}
function requestRender() { ui.pending = true; }
m.on(what => {
  playlist.dirty = true; piano.dirty = true;
  if (what === 'toast') { renderToast(); return; }
  if (what === 'piano' && !ui.dragging) { renderPianoTool(); return; }
  requestRender();
});

function renderToast() {
  const t = $('#toast');
  t.textContent = m.toast || '';
  t.classList.toggle('show', !!m.toast);
}

let lastPosStr = '';
function frame() {
  ui.raf = requestAnimationFrame(frame);
  if (ui.pending && !ui.dragging) { ui.pending = false; renderAll(); }
  else if (ui.pending && ui.dragging) {
    // keep dependent bits fresh during a drag without rebuilding the dragged control
    document.querySelectorAll('[data-knob]').forEach(el => { if (el.dataset.knob === ui.dragging.key) refreshKnob(el); });
    $('#bpm') && ($('#bpm').textContent = m.project.bpm.toFixed(3));
  }
  const pos = m.position;
  if (m.playing) { playlist.dirty = true; piano.dirty = true; }
  playlist.frame();
  if (m.openPanels.has('piano')) piano.frame();
  const s = Math.floor(pos || 0);
  const str = `${Math.floor(s / 16) + 1}:${String(Math.floor((s % 16) / 4) + 1).padStart(2, '0')}|:${String(s % 4 + 1).padStart(2, '0')}`;
  if (str !== lastPosStr) { lastPosStr = str; const [a, b] = str.split('|'); const A = $('#posA'), B = $('#posB'); if (A) { A.textContent = a; B.textContent = b; } }
  const ph = $('#stepPlayhead');
  if (ph) {
    if (!m.songMode && pos != null) { ph.style.display = 'block'; ph.style.transform = `translateX(${Math.floor(pos) * STEP_W}px)`; }
    else ph.style.display = 'none';
  }
  // meters (peaks reported by the audio thread, decayed here)
  const e = m.engine, mv = ui.meterVals, n = m.project.channels.length;
  for (let i = 0; i < n; i++) { mv[i] = Math.max(mv[i] * 0.85, e.meters[i]); e.meters[i] = 0; }
  mv[256] = Math.max(mv[256] * 0.85, e.ml); mv[257] = Math.max(mv[257] * 0.85, e.mr); e.ml = 0; e.mr = 0;
  document.querySelectorAll('[data-meter]').forEach(el => {
    const k = el.dataset.meter, v = k === 'L' ? mv[256] : k === 'R' ? mv[257] : mv[+k] || 0;
    el.style.height = (100 - Math.min(1, Math.sqrt(v)) * 100).toFixed(1) + '%';
  });
}

// MARK: menus, prompts, dialogs

function closeLayer() { $('#layer').innerHTML = ''; $('#layer').className = ''; }
function showMenu(items, x, y, { minW = 0 } = {}) {
  const layer = $('#layer');
  layer.className = 'on';
  layer.innerHTML = '';
  const back = document.createElement('div'); back.className = 'lback';
  back.addEventListener('pointerdown', e => { e.preventDefault(); closeLayer(); });
  layer.appendChild(back);
  openMenuAt(items, x, y, 0, minW);
}
function openMenuAt(items, x, y, depth, minW = 0) {
  const layer = $('#layer');
  layer.querySelectorAll('.menu').forEach(el => { if (+el.dataset.depth >= depth) el.remove(); });
  const el = document.createElement('div');
  el.className = 'menu'; el.dataset.depth = depth; el.style.minWidth = minW + 'px';
  items.forEach(it => {
    if (it === '-') { el.insertAdjacentHTML('beforeend', '<div class="msep"></div>'); return; }
    const b = document.createElement('button');
    b.className = 'mitem' + (it.sub ? ' hassub' : '') + (it.disabled ? ' dis' : '');
    b.innerHTML = `<span class="mchk">${it.check ? '✓' : ''}</span><span class="mlab">${esc(it.label)}</span>${it.key ? `<span class="mkey">${esc(it.key)}</span>` : ''}${it.sub ? `<span class="mkey">${IC.chevR}</span>` : ''}`;
    b.addEventListener('click', e => {
      e.stopPropagation();
      if (it.disabled) return;
      if (it.sub) { const r = b.getBoundingClientRect(); openMenuAt(it.sub, r.right - 2, r.top - 4, depth + 1); return; }
      closeLayer();
      it.act && it.act();
    });
    if (it.sub) b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { const r = b.getBoundingClientRect(); openMenuAt(it.sub, r.right - 2, r.top - 4, depth + 1); } });
    else b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') layer.querySelectorAll('.menu').forEach(x => { if (+x.dataset.depth > depth) x.remove(); }); });
    el.appendChild(b);
  });
  layer.appendChild(el);
  const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  el.style.left = Math.max(4, Math.min(x, W - r.width - 4)) + 'px';
  el.style.top = Math.max(4, Math.min(y, H - r.height - 4)) + 'px';
}
function menuBelow(btn, items) { const r = btn.getBoundingClientRect(); showMenu(items, r.left, r.bottom + 2, { minW: r.width }); }

function modal(html, onReady) {
  const layer = $('#layer');
  layer.className = 'on';
  layer.innerHTML = `<div class="lback dark"></div><div class="dialog">${html}</div>`;
  layer.querySelector('.lback').addEventListener('pointerdown', e => { e.preventDefault(); closeLayer(); });
  onReady && onReady(layer.querySelector('.dialog'));
}
function prompt2(title, value, ok, { label = 'OK', inputmode = 'text' } = {}) {
  modal(`<div class="dtitle">${esc(title)}</div><input class="dinput" type="text" inputmode="${inputmode}" value="${esc(value)}"><div class="dbtns"><button class="dbtn" data-d="cancel">Cancel</button><button class="dbtn pri" data-d="ok">${esc(label)}</button></div>`, d => {
    const inp = d.querySelector('input');
    setTimeout(() => { inp.focus(); inp.select(); }, 30);
    const done = v => { closeLayer(); if (v != null) { const s = v.trim(); if (s) ok(s); } };
    d.querySelector('[data-d=cancel]').onclick = () => done(null);
    d.querySelector('[data-d=ok]').onclick = () => done(inp.value);
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(inp.value); if (e.key === 'Escape') done(null); });
  });
}
function confirm2(title, text, ok, label = 'Continue') {
  modal(`<div class="dtitle">${esc(title)}</div><div class="dtext">${esc(text)}</div><div class="dbtns"><button class="dbtn" data-d="cancel">Cancel</button><button class="dbtn pri" data-d="ok">${esc(label)}</button></div>`, d => {
    d.querySelector('[data-d=cancel]').onclick = closeLayer;
    d.querySelector('[data-d=ok]').onclick = () => { closeLayer(); ok(); };
  });
}
function confirmDiscard(f) {
  if (!m.dirty) return f();
  confirm2('Start a new song?', 'Your current song will be replaced. You can still get it back with Undo.', f);
}
function openDialog() {
  const songs = m.savedSongs();
  const names = Object.keys(songs).sort((a, b) => (songs[b].savedAt || 0) - (songs[a].savedAt || 0));
  modal(`<div class="dtitle">Open song</div>
    <div class="dlist">${names.length ? names.map(n => `<div class="ditem"><button class="dopen" data-n="${esc(n)}"><b>${esc(n)}</b><span>${new Date(songs[n].savedAt || 0).toLocaleString()}</span></button><button class="ddel" data-del="${esc(n)}" title="Delete">${IC.trash}</button></div>`).join('') : '<div class="dim pad">No saved songs yet — use FILE › Save.</div>'}</div>
    <div class="dbtns"><button class="dbtn" data-d="file">Import file…</button><span class="flex"></span><button class="dbtn" data-d="cancel">Cancel</button></div>`, d => {
    d.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { closeLayer(); confirmDiscard(() => m.openSaved(b.dataset.n)); });
    d.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const n = b.dataset.del; closeLayer(); confirm2('Delete song?', `“${n}” will be removed from this device.`, () => { m.deleteSaved(n); openDialog(); }, 'Delete'); });
    d.querySelector('[data-d=cancel]').onclick = closeLayer;
    d.querySelector('[data-d=file]').onclick = () => { closeLayer(); $('#fileSong').click(); };
  });
}
function helpDialog() {
  modal(`<div class="dtitle">BeatForge shortcuts</div><div class="dtext pre">Space — play / pause
L — switch Pattern / Song mode
F6 Channel rack · F7 Piano roll · F8 Browser · F9 Mixer
Z S X D C V G B H N J M — play notes (lower octave)
Q 2 W 3 E R 5 T 6 Y 7 U I — play notes (upper octave)
− / = — keyboard octave down / up

Channel rack: tap or drag across steps to paint beats; tap a channel name for its settings, long-press it for more
Piano roll: tap to draw, drag to move, drag a note's end to resize, long-press or right-click to erase, Select tool or Shift-drag to select, ↑/↓ to transpose, Delete to remove
Playlist: tap to place the selected pattern, drag to move, drag the end to stretch, long-press or right-click to delete, double-tap a clip to edit it
Pinch, the zoom buttons or ⌘ + scroll — zoom · drag empty space with one finger — scroll
Windows: drag the title bar to move, drag the bottom-right corner to resize</div>
    <div class="dbtns"><span class="flex"></span><button class="dbtn pri" data-d="ok">OK</button></div>`, d => { d.querySelector('[data-d=ok]').onclick = closeLayer; });
}

async function shareOrDownload(blob, name) {
  try {
    const f = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [f] }) && /iPad|iPhone|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) {
      await navigator.share({ files: [f] }); return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function doSave() { if (m.save() === null) doSaveAs(); }
function doSaveAs() { prompt2('Save song as', m.project.name, n => m.saveAs(n), { label: 'Save' }); }
async function doExportWAV() {
  m.flash('Exporting…');
  try {
    const blob = await m.exportWAV(f => { m.toast = `Exporting… ${Math.round(f * 100)}%`; renderToast(); });
    m.flash('Exported ' + m.project.name + '.wav');
    await shareOrDownload(blob, m.project.name + '.wav');
  } catch (e) { m.flash('Export failed'); }
}

const menus = {
  FILE: () => [
    { label: 'New song', act: () => confirmDiscard(() => m.newProject()) },
    { label: 'Open…', act: openDialog },
    { label: 'Save', key: '⌘S', act: doSave },
    { label: 'Save as…', act: doSaveAs },
    '-',
    { label: 'Import song file…', act: () => $('#fileSong').click() },
    { label: 'Export song file…', act: () => shareOrDownload(m.projectFileBlob(), m.project.name + '.beatforge') },
    { label: 'Export song as WAV…', act: doExportWAV },
    { label: 'Load demo song', act: () => confirmDiscard(() => m.loadDemo()) },
    '-',
    { label: 'Keyboard shortcuts', act: helpDialog },
  ],
  EDIT: () => [
    { label: 'Undo', key: '⌘Z', act: () => m.undo(), disabled: !m.undoStack.length },
    { label: 'Redo', key: '⇧⌘Z', act: () => m.redo(), disabled: !m.redoStack.length },
    '-',
    { label: 'Delete selected', key: '⌫', act: () => m.deleteSelection() },
  ],
  ADD: () => [...INSTR.map(k => ({ label: KIND_TITLE[k], act: () => { m.addChannel(k); m.show('rack'); } })), '-', { label: 'Sample from file…', act: () => $('#fileSound').click() }],
  PATTERNS: () => patternOps(),
  VIEW: () => [
    { label: 'Channel rack', key: 'F6', check: m.openPanels.has('rack'), act: () => m.toggle('rack') },
    { label: 'Piano roll', key: 'F7', check: m.openPanels.has('piano'), act: () => m.toggle('piano') },
    { label: 'Browser', key: 'F8', check: m.showBrowser, act: toggleBrowser },
    { label: 'Mixer', key: 'F9', check: m.openPanels.has('mixer'), act: () => m.toggle('mixer') },
    { label: 'Channel settings', check: m.openPanels.has('settings'), act: () => m.toggle('settings') },
    '-',
    { label: 'Reset window positions', act: () => { m.panelFrames = clone(PANEL_DEFAULT); m.saveUI(); requestRender(); } },
  ],
};
function patternOps(id) {
  const pid = id || m.currentPattern;
  return [
    { label: 'New pattern', act: () => m.addPattern() },
    { label: 'Clone pattern', act: () => { m.setCurrentPattern(pid); m.clonePattern(); } },
    { label: 'Rename pattern…', act: () => renamePattern(pid) },
    { label: 'Delete pattern', act: () => m.deletePattern(pid) },
  ];
}
function renamePattern(id) { const p = m.patternByID(id); if (p) prompt2('Rename pattern', p.name, s => m.renamePattern(id, s)); }
function channelMenu(c) {
  return [
    { label: 'Piano roll', act: () => { m.selectChannel(c.id); m.show('piano'); } },
    { label: 'Channel settings', act: () => openChannel(c.id) },
    { label: 'Rename…', act: () => prompt2('Rename channel', c.name, s => { m.pushUndo(); m.updateChannel(c.id, x => { x.name = s; }); }) },
    { label: 'Replace instrument', sub: INSTR.map(k => ({ label: KIND_TITLE[k], check: c.kind === k, act: () => m.replaceInstrument(c.id, k) })) },
    { label: 'Load sample…', act: () => loadSampleInto(c.id) },
    '-',
    { label: 'Move up', act: () => m.moveChannel(c.id, -1) },
    { label: 'Move down', act: () => m.moveChannel(c.id, 1) },
    { label: 'Clone', act: () => m.duplicateChannel(c.id) },
    { label: 'Clear steps & notes', act: () => m.clearChannel(c.id) },
    { label: c.solo ? 'Unsolo' : 'Solo', act: () => m.updateChannel(c.id, x => { x.solo = !x.solo; }) },
    '-',
    { label: 'Delete', act: () => m.removeChannel(c.id) },
  ];
}
let sampleTarget = null;
function loadSampleInto(id) { sampleTarget = id; $('#fileSound').click(); }
function openChannel(id) { m.focus = 'rack'; m.selectChannel(id); m.preview(id); m.show('settings'); }
function toggleBrowser() { m.showBrowser = !m.showBrowser; m.saveUI(); requestRender(); }

$('#fileSound').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = '';
  if (!files.length) return;
  if (sampleTarget) { const id = sampleTarget; sampleTarget = null; await m.setSampleFile(files[0], id); }
  else { await m.importSampleFiles(files); m.show('rack'); }
});
$('#fileSong').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const t = await f.text();
  confirmDiscard(() => m.openText(t, f.name));
});

// MARK: actions (taps / clicks)

const actions = {
  menu: (a, el) => menuBelow(el, menus[a]()),
  mode: a => m.setSongMode(a === '1'),
  play: () => m.togglePlay(),
  stop: () => m.stop(),
  patMenu: (a, el) => menuBelow(el, [...m.project.patterns.map(p => ({ label: p.name, check: p.id === m.currentPattern, act: () => m.setCurrentPattern(p.id) })), '-', ...patternOps()]),
  addPattern: () => m.addPattern(),
  browser: () => toggleBrowser(),
  toggle: a => m.toggle(a),
  close: a => m.close(a),
  addKind: a => { m.addChannel(a); m.show('rack'); },
  fDrums: () => { ui.openDrums = !ui.openDrums; requestRender(); },
  fSynths: () => { ui.openSynths = !ui.openSynths; requestRender(); },
  importSound: () => { sampleTarget = null; $('#fileSound').click(); },
  selPattern: (a, el, e) => {
    const now = performance.now();
    if (ui.lastPatTap && ui.lastPatTap.id === a && now - ui.lastPatTap.t < 350) { ui.lastPatTap = null; renamePattern(a); return; }
    ui.lastPatTap = { id: a, t: now };
    m.setCurrentPattern(a);
  },
  bars: a => m.setBars(+a),
  mute: a => m.updateChannel(a, c => { c.mute = !c.mute; }),
  solo: a => m.updateChannel(a, c => { c.solo = !c.solo; }),
  openChannel: a => openChannel(a),
  selChannel: a => { m.selectChannel(a); m.focus = 'rack'; },
  pianoFor: a => { m.selectChannel(a); m.show('piano'); },
  addMenu: (a, el) => menuBelow(el, menus.ADD().map(it => it === '-' || !it.act ? it : it.label === 'Sample from file…' ? it : { ...it, act: () => m.addChannel(INSTR.find(k => KIND_TITLE[k] === it.label)) })),
  chanMenu: (a, el) => menuBelow(el, m.project.channels.map(c => ({ label: c.name, check: c.id === m.selectedChannel, act: () => m.selectChannel(c.id) }))),
  snap: a => { m.snap = +a; m.noteLength = Math.max(m.noteLength, +a); m.saveUI(); requestRender(); },
  selMode: () => { piano.selectMode = !piano.selectMode; renderPianoTool(); },
  transpose: a => m.transposeSelected(+a),
  delNotes: () => m.deleteSelectedNotes(),
  prZoom: a => piano.zoomBy(+a),
  plZoom: a => playlist.zoomBy(+a),
  kindMenu: (a, el) => { const c = m.chan(a); menuBelow(el, [...INSTR.map(k => ({ label: KIND_TITLE[k], check: c.kind === k, act: () => m.replaceInstrument(a, k) })), '-', { label: 'Load sample…', act: () => loadSampleInto(a) }]); },
  preview: a => m.preview(a),
  loadSample: a => loadSampleInto(a),
  root: a => { const id = m.selectedChannel; m.pushUndo(); m.updateChannel(id, c => { c.rootNote = Math.max(0, Math.min(127, c.rootNote + +a)); }); m.preview(id); },
  dupChannel: a => m.duplicateChannel(a),
  delChannel: a => m.removeChannel(a),
  delayMenu: (a, el) => menuBelow(el, [[2, '1/8'], [3, '3/16 (dotted)'], [4, '1/4'], [6, '3/8 (dotted)']].map(([v, t]) => ({ label: t, check: m.project.delayTime === v, act: () => { m.pushUndo(); m.project.delayTime = v; m.projectChanged(); } }))),
};

document.addEventListener('click', e => {
  if (ui.suppressClick) { ui.suppressClick = false; e.preventDefault(); e.stopPropagation(); return; }
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled || !$('#app').contains(el) || el.closest('#layer')) return;
  const f = actions[el.dataset.act];
  if (f) f(el.dataset.arg, el, e);
});

// MARK: pointer gestures: knobs, faders, steps, windows, tempo, long-press menus

function unlockAudio() { m.engine.unlock(); }
['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'].forEach(t => window.addEventListener(t, unlockAudio, { capture: true, passive: true }));

let longTimer = null;
function ctxMenuFor(el, x, y) {
  if (el.dataset.ctx === 'channel') { const c = m.chan(el.dataset.id); if (c) { m.selectChannel(c.id); m.focus = 'rack'; showMenu(channelMenu(c), x, y); } }
  else if (el.dataset.ctx === 'pattern') showMenu(patternOps(el.dataset.id), x, y);
}
document.addEventListener('contextmenu', e => {
  const el = e.target.closest('[data-ctx]');
  if (el || e.target.closest('#app')) e.preventDefault();
  if (el) ctxMenuFor(el, e.clientX, e.clientY);
});

document.addEventListener('pointerdown', e => {
  if (e.target.closest('#layer')) return;
  const t = e.target;
  const hintEl = t.closest('[data-hint]'); if (hintEl) setHint(hintEl.dataset.hint);
  const panel = t.closest('.panel');
  if (panel) { m.front(panel.dataset.panel); layoutPanels(); }
  const ctx = t.closest('[data-ctx]');
  if (ctx && e.pointerType !== 'mouse') {
    clearTimeout(longTimer);
    const x = e.clientX, y = e.clientY;
    longTimer = setTimeout(() => { longTimer = null; ui.suppressClick = true; ctxMenuFor(ctx, x, y); }, 520);
  }
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  const k = t.closest('[data-knob]');
  if (k) {
    const key = k.dataset.knob, def = KNOB_DEFS[key + '|' + k.dataset.ks];
    const now = performance.now();
    if (ui.lastKnob && ui.lastKnob.key === key && now - ui.lastKnob.t < 320) {   // double-tap: reset
      ui.lastKnob = null; m.pushUndo(); setVal(key, def.def); e.preventDefault(); return;
    }
    ui.lastKnob = { key, t: now };
    ui.dragging = { type: 'knob', key, def, y: e.clientY, start: getVal(key), began: false, id: e.pointerId };
    e.preventDefault(); return;
  }
  const fd = t.closest('[data-fader]');
  if (fd) {
    const key = fd.dataset.fader, now = performance.now();
    if (ui.lastFader && ui.lastFader.key === key && now - ui.lastFader.t < 320) { ui.lastFader = null; m.pushUndo(); setVal(key, +fd.dataset.def); e.preventDefault(); return; }
    ui.lastFader = { key, t: now };
    ui.dragging = { type: 'fader', key, el: fd, y: e.clientY, start: getVal(key), h: fd.getBoundingClientRect().height, began: false, id: e.pointerId };
    e.preventDefault(); return;
  }
  const st = t.closest('.step');
  if (st) {
    const row = st.parentElement, ch = row.dataset.ch, i = +st.dataset.i;
    const v = stepRow(m.pattern, ch)[i];
    m.pushUndo();
    m.selectedChannel = ch;
    const paint = v > 0 ? 0 : 0.8;
    ui.dragging = { type: 'step', ch, paint, last: i, id: e.pointerId };
    paintStep(row, ch, i, paint);
    return;
  }
  const mv = t.closest('[data-move]');
  if (mv && !t.closest('button')) {
    const p = mv.dataset.move;
    ui.dragging = { type: 'move', p, x: e.clientX, y: e.clientY, f: { ...clampFrame(m.panelFrames[p]) }, id: e.pointerId };
    e.preventDefault(); return;
  }
  const rs = t.closest('[data-resize]');
  if (rs) {
    const p = rs.dataset.resize;
    ui.dragging = { type: 'resize', p, x: e.clientX, y: e.clientY, f: { ...clampFrame(m.panelFrames[p]) }, id: e.pointerId };
    e.preventDefault(); return;
  }
  const bpm = t.closest('[data-bpm]');
  if (bpm) {
    const now = performance.now();
    if (ui.lastBpm && now - ui.lastBpm < 350) {
      ui.lastBpm = 0;
      prompt2('Tempo (BPM)', String(Math.round(m.project.bpm)), s => { const v = parseFloat(s); if (isFinite(v)) { m.pushUndo(); m.project.bpm = Math.min(240, Math.max(40, v)); m.projectChanged(); } }, { inputmode: 'decimal' });
      return;
    }
    ui.lastBpm = now;
    ui.dragging = { type: 'bpm', y: e.clientY, start: m.project.bpm, began: false, id: e.pointerId };
    e.preventDefault();
  }
});

function paintStep(row, ch, i, v) {
  m.setStep(ch, i, v);
  const el = row.querySelector(`.step[data-i="${i}"]`);
  if (!el) return;   // update in place: the element may be the captured touch target
  el.className = 'step ' + (v > 0 ? 'on' : (Math.floor(i / 4) % 2 === 0 ? 'a' : 'b'));
  el.innerHTML = v > 0 ? `<i style="width:${(STEP_W - 6) * v}px"></i>` : '';
}

window.addEventListener('pointermove', e => {
  if (longTimer && (Math.abs(e.movementX) + Math.abs(e.movementY) > 6)) { clearTimeout(longTimer); longTimer = null; }
  const d = ui.dragging; if (!d || d.id !== e.pointerId) return;
  switch (d.type) {
    case 'knob': {
      const dy = e.clientY - d.y;
      if (!d.began) { if (Math.abs(dy) < 2) return; d.began = true; m.pushUndo(); clearTimeout(longTimer); }
      const span = d.def.max - d.def.min, fine = e.shiftKey ? 0.2 : 1;
      setVal(d.key, Math.min(d.def.max, Math.max(d.def.min, d.start - dy / 140 * span * fine)));
      document.querySelectorAll(`[data-knob="${d.key}"]`).forEach(refreshKnob);
      break;
    }
    case 'fader': {
      const dy = e.clientY - d.y;
      if (!d.began) { if (Math.abs(dy) < 2) return; d.began = true; m.pushUndo(); }
      const v = Math.min(1, Math.max(0, d.start - dy / Math.max(1, d.h - 14)));
      setVal(d.key, v);
      document.querySelectorAll(`[data-fader="${d.key}"] .fcap`).forEach(c => { c.style.bottom = `calc((100% - 14px) * ${v})`; });
      break;
    }
    case 'step': {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const st = el && el.closest && el.closest('.step');
      if (!st) return;
      const row = st.parentElement;
      if (row.dataset.ch !== d.ch) return;
      const i = +st.dataset.i;
      if (i === d.last) return;
      d.last = i;
      paintStep(row, d.ch, i, d.paint);
      break;
    }
    case 'move': case 'resize': {
      const f = { ...d.f }, dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (d.type === 'move') { f.x += dx; f.y += dy; } else { f.w = Math.max(260, f.w + dx); f.h = Math.max(180, f.h + dy); }
      m.panelFrames[d.p] = clampFrame(f);
      layoutPanels();
      break;
    }
    case 'bpm': {
      const dy = e.clientY - d.y;
      if (!d.began) { if (Math.abs(dy) < 2) return; d.began = true; m.pushUndo(); }
      m.project.bpm = Math.min(240, Math.max(40, Math.round(d.start - dy / 3)));
      m.projectChanged();
      $('#bpm').textContent = m.project.bpm.toFixed(3);
      break;
    }
  }
  e.preventDefault();
}, { passive: false });

function endDrag(e) {
  clearTimeout(longTimer); longTimer = null;
  const d = ui.dragging; if (!d || (e && d.id !== e.pointerId)) return;
  ui.dragging = null;
  if (d.type === 'move' || d.type === 'resize') m.saveUI();
  requestRender();
}
window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);
// stop iOS from scrolling/zooming the page while dragging controls
document.addEventListener('touchmove', e => { if (ui.dragging) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());

function setHint(s) { if (s && m.hint !== s) { m.hint = s; const h = $('#hint'); if (h) h.textContent = s; } }
document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const el = e.target.closest('[data-hint]'); if (el) setHint(el.dataset.hint); });
$('#plhost').dataset.hint = 'Playlist — tap to place · tap a clip + Delete (or long-press / right-click) to remove · drag to move · pinch or ⌘-scroll to zoom';

// drop audio files on the channel rack (desktop)
const rackEl = $('#panel-rack');
rackEl.addEventListener('dragover', e => { e.preventDefault(); rackEl.classList.add('drop'); });
rackEl.addEventListener('dragleave', () => rackEl.classList.remove('drop'));
rackEl.addEventListener('drop', async e => {
  e.preventDefault(); rackEl.classList.remove('drop');
  const files = [...(e.dataTransfer.files || [])].filter(f => /audio|\.(wav|mp3|m4a|aif|aiff|ogg|caf)$/i.test(f.type + f.name));
  if (files.length) await m.importSampleFiles(files);
});

// MARK: keyboard (computer keyboard as a piano, F-keys, shortcuts)

const PIANO_KEYS = { KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11, Comma: 12,
  KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23, KeyI: 24 };
window.addEventListener('keydown', e => {
  if (e.target.closest && e.target.closest('input,textarea')) return;
  if ($('#layer').className === 'on') { if (e.key === 'Escape') closeLayer(); return; }
  const cmd = e.metaKey || e.ctrlKey;
  if (cmd) {
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); e.shiftKey ? m.redo() : m.undo(); }
    else if (k === 's') { e.preventDefault(); e.shiftKey ? doSaveAs() : doSave(); }
    else if (k === 'o') { e.preventDefault(); openDialog(); }
    else if (k === 'n') { e.preventDefault(); confirmDiscard(() => m.newProject()); }
    else if (k === 'p' && e.shiftKey) { e.preventDefault(); m.addPattern(); }
    else if (k === '.') { e.preventDefault(); m.stop(); }
    else if (k === 'a' && m.pianoActive) { e.preventDefault(); m.selectAllNotes(); }
    else if (k === 'd') { e.preventDefault(); m.clonePattern(); }
    else if (k === 'r') { e.preventDefault(); doExportWAV(); }
    else if (k === 'i') { e.preventDefault(); $('#fileSound').click(); }
    return;
  }
  if (e.altKey) return;
  switch (e.code) {
    case 'Space': e.preventDefault(); if (!e.repeat) m.togglePlay(); return;
    case 'F5': e.preventDefault(); m.close('rack'); m.close('piano'); m.close('mixer'); return;
    case 'F6': e.preventDefault(); m.toggle('rack'); return;
    case 'F7': e.preventDefault(); m.toggle('piano'); return;
    case 'F8': e.preventDefault(); toggleBrowser(); return;
    case 'F9': e.preventDefault(); m.toggle('mixer'); return;
    case 'Backspace': case 'Delete': e.preventDefault(); m.deleteSelection(); return;
    case 'ArrowUp': if (m.pianoActive) { e.preventDefault(); m.transposeSelected(e.shiftKey ? 12 : 1); } return;
    case 'ArrowDown': if (m.pianoActive) { e.preventDefault(); m.transposeSelected(e.shiftKey ? -12 : -1); } return;
    case 'Escape': m.pianoSel = new Set(); m.selectedClips = new Set(); m.changed('piano'); return;
  }
  if (e.code in PIANO_KEYS && !e.shiftKey) {
    e.preventDefault();
    if (!e.repeat && !ui.held.has(e.code)) { const p = ui.octave * 12 + PIANO_KEYS[e.code]; ui.held.set(e.code, p); m.liveNote(p, true); }
    return;
  }
  if (e.key === '-') { ui.octave = Math.max(1, ui.octave - 1); m.flash(`Keyboard octave ${ui.octave - 1}`); }
  else if (e.key === '=' || e.key === '+') { ui.octave = Math.min(8, ui.octave + 1); m.flash(`Keyboard octave ${ui.octave - 1}`); }
  else if (e.key === 'l' || e.key === 'L') m.setSongMode(!m.songMode);
});
window.addEventListener('keyup', e => { const p = ui.held.get(e.code); if (p != null) { ui.held.delete(e.code); m.liveNote(p, false); } });
window.addEventListener('blur', () => { for (const p of ui.held.values()) m.liveNote(p, false); ui.held.clear(); });

// save on leave
window.addEventListener('pagehide', () => m.saveNow());
document.addEventListener('visibilitychange', () => { if (document.hidden) m.saveNow(); });
window.addEventListener('resize', () => { fitFrames(); layoutPanels(); playlist.dirty = true; });

fitFrames();
renderAll();
frame();
