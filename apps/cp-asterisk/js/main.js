// * — client: screens, drawing tools, the ✱ moments, reveal, and the connection (solo in-page or online).
import { Room, PALETTE, SIZES, OPTIONS, SKILL_NAMES, IDEAS, W, H, hopsFor, inkCount, doodle, recall } from './core.js';
import { Pad, renderStrokes, replay } from './draw.js';
import { sfx, unlock, setMood, volume, applyVolume } from './audio.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const Q = new URLSearchParams(location.search);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DEFAULT_SERVER = 'https://asterisk-game.onrender.com';
const serverURL = () => Q.get('server') || window.AST_SERVER || (false ? location.origin : DEFAULT_SERVER);

// ---------------------------------------------------------------- saved stuff (autosaved every 30 s)
const save = { name: '', soloCpus: 0, games: 0, bestAvg: 0, bestChain: 0, totalRedraws: 0 };
try { Object.assign(save, JSON.parse(localStorage.getItem('ast.save') || '{}')); } catch {}
let dirty = false;
function persist(flash) {
  try { localStorage.setItem('ast.save', JSON.stringify(save)); } catch {}
  dirty = false;
  if (flash) { const s = $('#saved'); s.classList.add('show'); setTimeout(() => s.classList.remove('show'), 1100); }
}
setInterval(() => { if (dirty) persist(true); }, 30000);
addEventListener('beforeunload', () => persist());

// ---------------------------------------------------------------- state
const G = { net: null, myId: 0, room: null, phase: 'title', hop: 0, hops: 0, endsAt: 0, dur: 1, target: null, from: null, idea: '',
  submitted: false, lastScore: null, lastTick: -1, spec: false, reveal: null };
window.__ast = G;
if (window.AST_APP) document.body.classList.add('mac');

function show(id) {
  for (const s of $$('.screen')) s.classList.toggle('hidden', s.id !== id);
  document.body.classList.toggle('ingame', id === 'game');
  G.screen = id;
  if (id === 'game') requestAnimationFrame(layout);
}
function toast(text, ms = 2200) { const t = $('#toast'); t.textContent = text; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }
const me = () => G.room?.players.find(p => p.id === G.myId);
const isHost = () => G.room && G.room.hostId === G.myId;
const solo = () => !!G.room?.solo;

// ---------------------------------------------------------------- connections
function localConn(cpus) {
  const conn = { solo: true };
  const room = new Room({ code: 'SOLO', solo: true, send: (p, m) => setTimeout(() => onMsg(m), 0) });
  const player = { id: 1, name: myName() };
  conn.room = room;
  conn.send = m => room.msg(player, m);
  conn.close = () => clearInterval(conn.timer);
  conn.timer = setInterval(() => room.tick(), 100);
  G.myId = 1;
  room.join(player);
  for (let i = 0; i < cpus; i++) room.addCpu();
  if (Q.has('fast')) Object.assign(room.settings, { draw: 8, peek: 2, redraw: 8 });
  if (Q.has('hops')) room.settings.hops = +Q.get('hops');
  room.start();
  return conn;
}
function onlineConn(first) {
  const url = serverURL().replace(/^http/, 'ws').replace(/\/$/, '') + '/ws';
  const conn = { solo: false, open: false, queue: [first] };
  let ws;
  try { ws = new WebSocket(url); } catch { netStatus('Could not reach the online server.', true); return null; }
  conn.ws = ws;
  const slow = setTimeout(() => { if (!conn.open) netStatus('Waking up the online server… (the first join can take up to a minute)'); }, 2500);
  ws.onopen = () => { conn.open = true; clearTimeout(slow); netStatus('Connected.'); for (const m of conn.queue) ws.send(JSON.stringify(m)); conn.queue = []; };
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
  ws.onclose = () => {
    clearTimeout(slow);
    if (G.net !== conn) return;
    G.net = null;
    if (G.screen !== 'title') { toast('Lost connection to the server.'); toTitle(); }
    netStatus(conn.open ? 'Disconnected.' : 'Could not reach the online server. Solo still works!', true);
  };
  conn.send = m => { if (conn.open && ws.readyState === 1) ws.send(JSON.stringify(m)); else conn.queue.push(m); };
  conn.close = () => { try { ws.close(); } catch {} };
  return conn;
}
const send = m => G.net && G.net.send(m);
function netStatus(text, err) { const n = $('#netStatus'); n.textContent = text; n.classList.toggle('err', !!err); }
function myName() { const v = $('#name').value.trim().toUpperCase().replace(/[^A-Z0-9 _-]/g, '').slice(0, 14); return v || 'ARTIST'; }
function goOnline(msg) {
  unlock(); sfx.click();
  save.name = myName(); persist();
  if (G.net && !G.net.solo) G.net.close();
  G.net = null;
  const c = onlineConn({ ...msg, name: myName() });
  if (c) { G.net = c; netStatus('Connecting…'); }
}
function startSolo() {
  unlock(); sfx.go();
  save.name = myName(); persist();
  if (G.net) G.net.close();
  G.net = localConn(save.soloCpus);
}
function toTitle() {
  if (G.net) { if (!G.net.solo) G.net.send({ t: 'leave' }); G.net.close(); }
  G.net = null; G.room = null; G.phase = 'title';
  hideStar(); stopReveal();
  pad.enabled = false;
  setMood('title');
  renderStats();
  show('title');
}

// ---------------------------------------------------------------- messages
function onMsg(m) {
  switch (m.t) {
    case 'hello': G.myId = m.id; break;
    case 'room': onRoom(m); break;
    case 'phase': onPhase(m); break;
    case 'collect': submit(true); break;
    case 'done': case 'undone': {
      const p = G.room?.players.find(p => p.id === m.id);
      if (p) p.done = m.t === 'done';
      if (m.t === 'done' && m.id !== G.myId) sfx.otherDone();
      renderGamePlayers(); updateWait();
      break;
    }
    case 'scored': G.lastScore = m.score; save.totalRedraws++; dirty = true; break;
    case 'reveal': onReveal(m); break;
    case 'chat': addChat(m); break;
    case 'spectate': G.spec = true; break;
    case 'kicked': toast('The host removed you from the lobby.'); toTitle(); break;
    case 'left': break;
    case 'err': netStatus(m.text, true); toast(m.text); if (G.net && !G.room) { G.net.close(); G.net = null; } break;
  }
}
function onRoom(r) {
  const prev = G.room;
  G.room = r;
  if (prev && !r.solo && prev.code === r.code) {
    const before = new Set(prev.players.filter(p => !p.bot).map(p => p.id)), now = new Set(r.players.filter(p => !p.bot).map(p => p.id));
    if ([...now].some(id => !before.has(id))) sfx.join(); else if ([...before].some(id => !now.has(id))) sfx.leave();
  }
  if (r.phase === 'lobby' && !r.solo) {
    if (G.screen !== 'lobby') { show('lobby'); setMood('lobby'); stopReveal(); hideStar(); G.spec = false; }
    renderLobby();
  }
  renderGamePlayers();
  if (G.screen === 'reveal') renderRevealButtons();
}

// ---------------------------------------------------------------- lobby
function chipRow(key, values, label) {
  const cur = G.room.settings[key];
  return `<span>${label}</span><div class="chips" data-key="${key}">${values.map(v => `<button data-v="${v}" class="${v === cur ? 'on' : ''}">${fmt(key, v)}</button>`).join('')}</div>`;
}
function fmt(key, v) {
  if (key === 'hops') return v === 0 ? `auto (${hopsFor({ hops: 0 }, G.room.players.length)})` : v;
  if (key === 'cpuSkill') return SKILL_NAMES[v];
  return v + 's';
}
function renderLobby() {
  const r = G.room; if (!r) return;
  $('#lobbyCode').textContent = r.code;
  $('#lobbyPlayers').innerHTML = r.players.map(p => `<li class="${p.id === G.myId ? 'me' : ''}"><span class="dot" style="background:${p.color}">${p.cpu ? '🤖' : ''}</span>${esc(p.name)}
    ${p.host ? '<span class="tag">HOST</span>' : ''}${p.cpu ? '<span class="tag">CPU</span>' : ''}${p.id === G.myId ? '<span class="tag">YOU</span>' : ''}
    ${isHost() && p.id !== G.myId ? `<button class="kick" data-id="${p.id}" title="Remove">✕</button>` : ''}</li>`).join('');
  $('#lobbyCount').textContent = `${r.players.length}/${r.max} players`;
  const s = $('#settings');
  s.innerHTML = chipRow('draw', OPTIONS.draw, 'first drawing') + chipRow('peek', OPTIONS.peek, '✱ shows it for') + chipRow('redraw', OPTIONS.redraw, 'redraw time') +
    chipRow('hops', OPTIONS.hops, 'redraws') + chipRow('cpuSkill', OPTIONS.cpuSkill, 'CPU artists');
  s.classList.toggle('locked', !isHost());
  $('#addCpu').classList.toggle('hidden', !isHost() || r.players.length >= r.max);
  $('#start').classList.toggle('hidden', !isHost());
  $('#waitHost').classList.toggle('hidden', isHost());
  $('#start').textContent = r.players.length < 2 ? 'START (add a friend or CPU)' : `START WITH ${r.players.length}`;
  $('#start').disabled = r.players.length < 2;
}
$('#settings').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !isHost()) return;
  const key = b.parentElement.dataset.key, v = +b.dataset.v;
  sfx.click();
  send({ t: 'settings', settings: { ...G.room.settings, [key]: v } });
});
$('#lobbyPlayers').addEventListener('click', e => { const b = e.target.closest('.kick'); if (b) { sfx.click(); send({ t: 'kick', id: +b.dataset.id }); } });
$('#addCpu').onclick = () => { sfx.click(); send({ t: 'addcpu' }); };
$('#start').onclick = () => { sfx.go(); send({ t: 'start' }); };
$('#leaveLobby').onclick = () => { sfx.click(); toTitle(); };
$('#invite').onclick = () => {
  sfx.click();
  const base = location.protocol.startsWith('http') ? location.origin + location.pathname : serverURL().replace(/\/$/, '') + '/';
  const text = `Come draw with me in * — lobby code ${G.room.code}\n${base}?join=${G.room.code}`;
  if (window.AST_APP) prompt('Invite (copied):', text);
  else navigator.clipboard?.writeText(text).then(() => toast('Invite copied!'), () => prompt('Copy this invite:', text));
};

// ---------------------------------------------------------------- chat
function addChat(m) {
  for (const log of [$('#lobbyChat'), $('#gameChat')]) {
    const d = document.createElement('div');
    d.className = m.sys ? 'sys' : 'm';
    d.innerHTML = m.sys ? esc(m.text) : `<b style="color:${m.color || 'inherit'}">${esc(m.name)}</b> ${esc(m.text)}`;
    log.appendChild(d);
    while (log.children.length > 80) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
  }
  if (!m.sys && m.id !== G.myId) sfx.chat();
}
for (const f of $$('.chat-form')) f.addEventListener('submit', e => {
  e.preventDefault();
  const i = f.querySelector('input'), text = i.value.trim();
  if (text) send({ t: 'chat', text });
  i.value = ''; if (G.screen === 'game') i.blur();
});

// ---------------------------------------------------------------- drawing tools
const pad = new Pad($('#pad'), {
  onStroke: () => { G.inkDirty = true; },
  onPencil: (speed, eraser) => sfx.pencil(eraser ? speed * 0.5 : speed),
});
$('#swatches').innerHTML = PALETTE.map((c, i) => `<button data-i="${i}" style="background:${c}" title="${i < 9 ? 'key ' + (i + 1) : ''}"></button>`).join('');
$('#sizes').innerHTML = SIZES.map((s, i) => `<button data-i="${i}" title="size ${i + 1}  ( [ and ] )"><i style="width:${Math.min(30, s)}px;height:${Math.min(30, s)}px"></i></button>`).join('');
function setColor(i) { pad.color = i; pad.eraser = false; sfx.color(i); renderTools(); }
function setSize(i) { pad.size = Math.max(0, Math.min(SIZES.length - 1, i)); sfx.size(pad.size); renderTools(); }
function renderTools() {
  $$('#swatches button').forEach(b => b.classList.toggle('on', !pad.eraser && +b.dataset.i === pad.color));
  $$('#sizes button').forEach(b => { b.classList.toggle('on', +b.dataset.i === pad.size); b.querySelector('i').style.background = pad.eraser ? '#bbb' : PALETTE[pad.color]; });
  $('#toolEraser').classList.toggle('on', pad.eraser);
}
$('#swatches').onclick = e => { const b = e.target.closest('button'); if (b) setColor(+b.dataset.i); };
$('#sizes').onclick = e => { const b = e.target.closest('button'); if (b) setSize(+b.dataset.i); };
$('#toolEraser').onclick = () => { pad.eraser = !pad.eraser; sfx.eraser(); renderTools(); };
$('#toolUndo').onclick = () => { if (pad.enabled && pad.undo()) sfx.undo(); };
$('#toolClear').onclick = () => { if (pad.enabled && pad.clear()) sfx.clear(); };
renderTools();

function layout() {
  const board = $('.board'), foot = $('.board-foot'), sheet = $('#sheet');
  const aw = board.clientWidth, ah = board.clientHeight - foot.offsetHeight - 10;
  const w = Math.max(200, Math.min(aw, ah * W / H));
  sheet.style.width = w + 'px'; sheet.style.height = (w * H / W) + 'px'; sheet.style.flex = 'none';
  pad.resize(w);
  const pk = $('#peek'), dpr = Math.min(2, devicePixelRatio || 1);
  if (pk.width !== Math.round(w * dpr)) { pk.width = Math.round(w * dpr); pk.height = Math.round(w * dpr * H / W); if (G.target && G.phase === 'peek') renderStrokes(pk, G.target); }
}
addEventListener('resize', () => { if (G.screen === 'game') layout(); });

// ---------------------------------------------------------------- phases
const PHASE_TEXT = {
  draw: ['DRAW ANYTHING', 'This starts a chain. Someone else will have to redraw it from memory.'],
  star: ['✱', ''],
  peek: ['MEMORISE IT!', 'Look closely — it disappears in a moment.'],
  redraw: ['REDRAW IT FROM MEMORY', 'Match the shapes, the size, the spot on the page and the colours.'],
};
function onPhase(m) {
  const prevPhase = G.phase;
  Object.assign(G, { phase: m.phase, hop: m.hop, hops: m.hops, dur: Math.max(1, m.ms), endsAt: performance.now() + m.ms, lastTick: -1 });
  if (G.screen !== 'game') { stopReveal(); show('game'); }
  if (m.spec) G.spec = true;
  if (m.phase === 'draw') G.spec = !!m.spec;
  $('#specBox').classList.toggle('hidden', !G.spec);
  $('.side').classList.toggle('solo', solo());
  const [title, hint] = PHASE_TEXT[m.phase] || ['', ''];
  $('#phaseTitle').textContent = title;
  $('#phaseHint').textContent = hint;
  renderHopDots();
  if (m.phase === 'draw' || m.phase === 'redraw') {
    G.submitted = false;
    pad.set([]); pad.enabled = !G.spec; $('#pad').classList.toggle('off', G.spec);
    $('#peek').classList.add('hidden'); $('#peekLabel').classList.add('hidden'); $('#peekBar').classList.add('hidden');
    $('#done').disabled = G.spec; $('#done').classList.remove('hidden');
    updateWait();
    if (m.phase === 'draw') {
      G.idea = m.idea || IDEAS[0];
      $('#idea').classList.remove('hidden'); renderIdea();
      setMood('draw'); if (prevPhase !== 'draw') sfx.go();
    } else {
      $('#idea').classList.add('hidden');
      wipeStar();
      setMood('redraw');
      setTimeout(() => sfx.go(), 700);
      G.from && ($('#phaseHint').textContent = `You saw ${G.from.name}'s drawing. ` + hint);
    }
    auto();
  } else if (m.phase === 'star') {
    G.from = m.from; G.target = null;
    finishDrawing();
    pad.enabled = false; $('#pad').classList.add('off'); pad.set([]);
    $('#done').classList.add('hidden'); $('#idea').classList.add('hidden');
    $('#waitBox').classList.add('hidden');
    setMood('peek');
    const pts = G.lastScore;
    const who = m.from ? (m.from.name === me()?.name && solo() ? 'your own drawing' : `${esc(m.from.name)}'s drawing`) : 'a drawing';
    showStar(pts == null ? `here comes ${who}` : `you got <span class="pts">${pts}%</span>`, pts == null ? 'get ready to memorise it' : `next: ${who} · redraw ${m.hop} of ${m.hops}`, pts);
    G.lastScore = null;
  } else if (m.phase === 'peek') {
    G.target = m.target || [];
    if (m.from) G.from = m.from;
    hideStar();
    const pk = $('#peek'); pk.classList.remove('hidden'); renderStrokes(pk, G.target);
    const who = G.spec ? 'Memorising…' : G.from ? (solo() && G.from.name === me()?.name ? 'your drawing' : `drawn by ${G.from.name}`) : '';
    $('#peekLabel').textContent = `✱  ${who}  ✱`; $('#peekLabel').classList.remove('hidden');
    const bar = $('#peekBar'); bar.classList.remove('hidden');
    const i = bar.querySelector('i'); i.style.transition = 'none'; i.style.transform = 'scaleX(1)';
    requestAnimationFrame(() => requestAnimationFrame(() => { i.style.transition = `transform ${m.ms}ms linear`; i.style.transform = 'scaleX(0)'; }));
  }
}
function renderIdea() { $('#idea').innerHTML = `stuck? try <b>${esc(G.idea)}</b> &nbsp;↻`; }
$('#idea').onclick = () => { sfx.click(); let n; do n = IDEAS[Math.floor(Math.random() * IDEAS.length)]; while (n === G.idea); G.idea = n; renderIdea(); };
function renderHopDots() {
  const n = G.hops + 1;
  $('#hopDots').innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i === G.hop ? 'on' : i < G.hop ? 'past' : ''}" title="${i === 0 ? 'first drawing' : 'redraw ' + i}"></i>`).join('');
}
function finishDrawing() { pad.finish(); sfx.pencil(0); }
function submit(forced) {
  if (G.spec) return;
  finishDrawing();
  if (G.submitted && !forced) return;
  const strokes = pad.strokes;
  if (forced && !G.submitted) sfx.timeUp();
  G.submitted = true;
  pad.enabled = false; $('#pad').classList.add('off');
  send({ t: 'submit', strokes });
  updateWait();
}
$('#done').onclick = () => {
  if (!pad.enabled) return;
  if (!inkCount(pad.strokes)) { $('#sheet').classList.remove('shake'); void $('#sheet').offsetWidth; $('#sheet').classList.add('shake'); toast('Draw something first!'); return; }
  sfx.done(); submit(false);
};
$('#keepDrawing').onclick = () => {
  if (G.phase !== 'draw' && G.phase !== 'redraw') return;
  sfx.click(); G.submitted = false; pad.enabled = true; $('#pad').classList.remove('off'); send({ t: 'undone' }); updateWait();
};
function updateWait() {
  const drawing = G.phase === 'draw' || G.phase === 'redraw';
  const box = $('#waitBox');
  if (!drawing || !G.submitted || G.spec) { box.classList.add('hidden'); return; }
  const ps = G.room?.players.filter(p => !p.spec) || [];
  const done = ps.filter(p => p.done).length;
  box.classList.remove('hidden');
  $('#waitText').textContent = ps.length > 1 ? `Waiting for the others… ${done}/${ps.length} done` : 'Nice. Moving on…';
  $('#keepDrawing').classList.toggle('hidden', G.endsAt - performance.now() < 1500);
  if (G.submitted) setMood('wait');
}
function renderGamePlayers() {
  const r = G.room; if (!r) return;
  $('#gamePlayers').innerHTML = r.players.map(p => `<li class="${p.done ? 'done' : ''} ${p.id === G.myId ? 'me' : ''}"><span class="dot" style="background:${p.color}">${p.cpu ? '🤖' : ''}</span>${esc(p.name)}${p.left ? ' <span class="tag">LEFT</span>' : ''}
    <span class="state">${p.spec ? 'watching' : G.phase === 'draw' || G.phase === 'redraw' || G.phase === 'collect' ? (p.done ? '✓' : '✎') : p.total ? p.total : ''}</span></li>`).join('');
}

// the ✱ overlay
function showStar(l1, l2, pts) {
  const fx = $('#starFx');
  $('#starLine1').innerHTML = l1; $('#starLine2').innerHTML = l2;
  fx.classList.remove('hidden', 'wipe', 'in'); void fx.offsetWidth; fx.classList.add('in');
  sfx.star();
  if (pts != null) setTimeout(() => sfx.score(pts), 1000);
  clearTimeout(fx._h); fx._h = setTimeout(hideStar, 2700);
}
function wipeStar() {
  const fx = $('#starFx');
  $('#starLine1').innerHTML = ''; $('#starLine2').innerHTML = '';
  fx.classList.remove('hidden', 'wipe', 'in'); void fx.offsetWidth; fx.classList.add('wipe');
  sfx.wipe();
  clearTimeout(fx._h); fx._h = setTimeout(hideStar, 1150);
  setTimeout(() => { $('#peek').classList.add('hidden'); $('#peekLabel').classList.add('hidden'); $('#peekBar').classList.add('hidden'); }, 480);
}
function hideStar() { const fx = $('#starFx'); fx.classList.add('hidden'); fx.classList.remove('in', 'wipe'); }

// clock + ink streaming
let lastInk = 0;
function frame() {
  requestAnimationFrame(frame);
  if (G.screen !== 'game') return;
  const left = Math.max(0, G.endsAt - performance.now()), sec = Math.ceil(left / 1000);
  const timed = G.phase === 'draw' || G.phase === 'redraw' || G.phase === 'peek';
  $('#timerNum').textContent = timed ? sec : '';
  $('#timerArc').style.strokeDashoffset = timed ? 119.4 * (1 - left / G.dur) : 119.4;
  $('.timer').classList.toggle('low', timed && sec <= 5 && G.phase !== 'peek');
  if (timed && sec !== G.lastTick && left > 0) {
    G.lastTick = sec;
    if (G.phase === 'peek') sfx.tick(sec <= 1);
    else if (sec <= 5 && !G.submitted) sfx.tick(sec <= 3);
  }
  const now = performance.now();
  if (G.net && !G.net.solo && G.inkDirty && !G.submitted && (G.phase === 'draw' || G.phase === 'redraw') && now - lastInk > 2500) {
    lastInk = now; G.inkDirty = false; send({ t: 'ink', strokes: pad.strokes });
  }
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- reveal
let revealTimers = [], replayStops = [];
function stopReveal() { revealTimers.forEach(clearTimeout); revealTimers = []; replayStops.forEach(f => f()); replayStops = []; }
const scoreClass = s => s >= 65 ? 's-hi' : s >= 35 ? 's-mid' : 's-lo';
function onReveal(m) {
  G.reveal = m; G.phase = 'reveal';
  finishDrawing(); hideStar(); stopReveal();
  pad.enabled = false;
  show('reveal'); setMood('reveal');
  const host = $('#chains');
  host.innerHTML = '';
  const els = [];
  // your own chain first
  const chains = m.chains.slice().sort((a, b) => (b.owner === G.myId) - (a.owner === G.myId));
  for (const c of chains) {
    const div = document.createElement('div'); div.className = 'chain';
    div.innerHTML = `<div class="chain-head"><span style="color:${c.color}">●</span> ${c.owner === G.myId ? 'your chain' : esc(c.name) + "'s chain"} <span class="kept">— the last drawing kept ${c.kept}% of the first</span></div><div class="frames"></div>`;
    const row = div.querySelector('.frames');
    c.frames.forEach((f, i) => {
      if (i) { const a = document.createElement('div'); a.className = 'arrow'; a.textContent = '✱→'; row.appendChild(a); els.push({ el: a }); }
      const fr = document.createElement('div'); fr.className = 'frame'; fr.style.setProperty('--r', ((Math.random() - 0.5) * 3).toFixed(2) + 'deg');
      fr.innerHTML = `<div class="pic"><canvas width="368" height="276"></canvas></div><div class="cap"><span>${f.by === G.myId ? 'YOU' : esc(f.name)}</span>${i === 0 ? '<span class="orig">ORIGINAL</span>' : `<span class="score ${scoreClass(f.score)}">${f.score}%</span>`}</div>`;
      fr.onclick = () => zoom(f, i);
      row.appendChild(fr);
      els.push({ el: fr, canvas: fr.querySelector('canvas'), f, row });
    });
    host.appendChild(div);
  }
  const st = $('#standings'); st.classList.remove('show');
  const best = m.standings[0];
  const mine = m.standings.find(s => s.id === G.myId);
  st.innerHTML = `<h2>${m.standings.length > 1 ? (best.id === G.myId ? 'you win! ✱' : `${esc(best.name)} wins`) : 'your score'}</h2>
    <div class="winner">${m.standings.length > 1 ? `best memory: ${best.avg}% per redraw` : `${mine?.avg ?? 0}% average over ${m.hops} redraws`}</div>
    <ol>${m.standings.map((s, i) => `<li><span class="pos">${i + 1}</span><span class="dot" style="background:${s.color}"></span>${s.id === G.myId ? 'YOU' : esc(s.name)}${s.cpu ? ' 🤖' : ''}<span class="pts">${s.total}<div class="avg">${s.avg}% avg</div></span></li>`).join('')}</ol>
    <div class="best" id="bestLine"></div>`;
  if (mine && !Q.has('auto')) {   // self-playing test runs don't count
    save.games++;
    const newBest = mine.avg > save.bestAvg;
    if (newBest) save.bestAvg = mine.avg;
    const myChain = m.chains.find(c => c.owner === G.myId);
    if (myChain && myChain.kept > save.bestChain) save.bestChain = myChain.kept;
    persist(true);
    $('#bestLine').innerHTML = newBest && save.games > 1 ? `<b>new personal best!</b> ${save.bestAvg}% average` : `your best average: ${save.bestAvg}%<br>games played: ${save.games}`;
  }
  renderRevealButtons();
  // frames appear one after another, each one drawing itself
  let t = 400;
  const gap = els.length > 30 ? 450 : 800;
  for (const e of els) {
    revealTimers.push(setTimeout(() => {
      e.el.classList.add('show');
      if (e.canvas) {
        sfx.flip();
        replayStops.push(replay(e.canvas, e.f.strokes, 0.7));
        e.el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        if (e.f.score != null) setTimeout(() => sfx.score(e.f.score), 500);
      }
    }, t));
    t += e.canvas ? gap : 150;
  }
  revealTimers.push(setTimeout(finishReveal, t + 300));
  $('#skipReveal').classList.remove('hidden');
}
function finishReveal() {
  stopReveal();
  for (const fr of $$('#chains .frame, #chains .arrow')) fr.classList.add('show');
  if (G.reveal) { let k = 0; const frames = G.reveal.chains.slice().sort((a, b) => (b.owner === G.myId) - (a.owner === G.myId)).flatMap(c => c.frames); $$('#chains .frame canvas').forEach(c => renderStrokes(c, frames[k++].strokes)); }
  $('#standings').classList.add('show');
  $('#skipReveal').classList.add('hidden');
  $('#chains').scrollTo({ top: 0, behavior: 'smooth' });
  const st = G.reveal?.standings;
  if (st && st.length > 1 && st[0].id === G.myId) sfx.win(); else sfx.done();
}
function renderRevealButtons() {
  const host = solo() || isHost();
  $('#again').classList.toggle('hidden', !host);
  $('#toLobby').classList.toggle('hidden', solo() || !host);
}
$('#skipReveal').onclick = () => { sfx.click(); finishReveal(); };
$('#again').onclick = () => { sfx.go(); send({ t: 'again', start: true }); };
$('#toLobby').onclick = () => { sfx.click(); send({ t: 'lobby' }); };
$('#toMenu').onclick = () => { sfx.click(); toTitle(); };
$('#quitGame').onclick = () => { sfx.click(); toTitle(); };
let zoomStop = null;
function zoom(f, i) {
  sfx.flip();
  $('#zoom').classList.remove('hidden');
  $('#zoomCap').innerHTML = `${f.by === G.myId ? 'YOU' : esc(f.name)} — ${i === 0 ? 'the original' : `redraw ${i} · ${f.score}%`}`;
  zoomStop && zoomStop(); zoomStop = replay($('#zoomCanvas'), f.strokes, 2.2);
}
$('#zoom').onclick = () => { zoomStop && zoomStop(); zoomStop = null; $('#zoom').classList.add('hidden'); };

// ---------------------------------------------------------------- title + controls
$('#name').value = save.name || '';
$('#name').addEventListener('input', () => { save.name = myName(); dirty = true; });
function renderCpuChips() { $$('#soloCpus button').forEach(b => b.classList.toggle('on', +b.dataset.n === save.soloCpus)); }
$('#soloCpus').onclick = e => { const b = e.target.closest('button'); if (!b) return; unlock(); sfx.click(); save.soloCpus = +b.dataset.n; dirty = true; renderCpuChips(); };
renderCpuChips();
function renderStats() { $('#stats').textContent = save.games ? `games played ${save.games} · best average ${save.bestAvg}% · best chain kept ${save.bestChain}%` : ''; }
renderStats();
$('#solo').onclick = startSolo;
$('#quick').onclick = () => goOnline({ t: 'quick' });
$('#create').onclick = () => goOnline({ t: 'create', public: false });
$('#joinForm').addEventListener('submit', e => {
  e.preventDefault();
  const code = $('#code').value.trim().toUpperCase();
  if (code.length !== 4) { toast('Lobby codes are 4 letters.'); return; }
  goOnline({ t: 'join', code });
});
$('#code').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });

// sound controls
$('#volMusic').value = volume.music; $('#volSfx').value = volume.sfx;
const muteIcon = () => { $('#mute').textContent = volume.muted ? '🔇' : '🔊'; };
muteIcon();
$('#volMusic').oninput = e => { volume.music = +e.target.value; applyVolume(); };
$('#volSfx').oninput = e => { volume.sfx = +e.target.value; applyVolume(); };
$('#volSfx').onchange = () => sfx.click();
$('#mute').onclick = () => { unlock(); volume.muted = !volume.muted; applyVolume(); muteIcon(); };
addEventListener('pointerdown', () => unlock(), { once: false, capture: true });

addEventListener('keydown', e => {
  unlock();
  const typing = e.target.tagName === 'INPUT';
  if (typing) { if (e.key === 'Escape') e.target.blur(); return; }
  if (e.key === 'm' || e.key === 'M') { $('#mute').click(); return; }
  if (!$('#zoom').classList.contains('hidden') && e.key === 'Escape') { $('#zoom').click(); return; }
  if (G.screen === 'title' && e.key === 'Enter') { startSolo(); return; }
  if (G.screen !== 'game') return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (!pad.enabled) return; if (e.shiftKey ? pad.redoOne() : pad.undo()) sfx.undo(); return; }
  if (mod) return;
  if (e.key >= '1' && e.key <= '9') setColor(+e.key - 1);
  else if (e.key === '0') setColor(9);
  else if (e.key === '[') setSize(pad.size - 1);
  else if (e.key === ']') setSize(pad.size + 1);
  else if (e.key === 'e' || e.key === 'E') $('#toolEraser').click();
  else if (e.key === 'b' || e.key === 'B') { pad.eraser = false; renderTools(); }
  else if (e.key === 'Enter') $('#done').click();
  else if (e.key === 't' || e.key === 'T') { const i = $('#gameChat').nextElementSibling?.querySelector('input'); if (i && !solo()) { e.preventDefault(); i.focus(); } }
});

window.__astJoin = code => { if (G.screen !== 'title') toTitle(); goOnline({ t: 'join', code }); };   // Mac menu: Join Lobby by Code

// ---------------------------------------------------------------- test hooks
// ?solo=1&cpus=N&fast=1&auto=1 plays itself; ?join=CODE opens straight into a lobby; ?icon=1 renders the app icon
function auto() {
  if (!Q.has('auto') || G.spec) return;
  const phase = G.phase, target = G.target;
  setTimeout(() => {
    if (G.phase !== phase) return;
    pad.set(phase === 'draw' ? doodle() : recall(target, 0.8));
    if (Q.get('auto') !== 'wait') { sfx.done(); submit(false); }
  }, +(Q.get('autodelay') || 900));
}
if (Q.has('icon')) {
  document.body.classList.add('icon');
  document.body.innerHTML = `<canvas id="ic" width="1024" height="1024" style="position:fixed;left:0;top:0;width:1024px;height:1024px"></canvas>`;
  drawIcon($('#ic'));
} else {
  setMood('title');
  if (Q.has('cpus')) save.soloCpus = +Q.get('cpus');
  if (Q.has('solo')) startSolo();
  else if (Q.get('join')) { $('#code').value = Q.get('join').toUpperCase().slice(0, 4); goOnline({ t: 'join', code: $('#code').value }); }
  else if (Q.has('create')) goOnline({ t: 'create' });
}
function drawIcon(cv) {
  const c = cv.getContext('2d');
  // rounded paper square
  const r = 190, m = 70, s = 1024 - 2 * m;
  c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 40; c.shadowOffsetY = 18;
  c.beginPath(); c.roundRect(m, m, s, s, r); c.fillStyle = '#f7f1e3'; c.fill(); c.restore();
  c.save(); c.beginPath(); c.roundRect(m, m, s, s, r); c.clip();
  c.strokeStyle = 'rgba(47,111,214,.18)'; c.lineWidth = 4;
  for (let y = m + 90; y < m + s; y += 74) { c.beginPath(); c.moveTo(m, y); c.lineTo(m + s, y); c.stroke(); }
  c.strokeStyle = 'rgba(216,57,44,.3)'; c.beginPath(); c.moveTo(m + 150, m); c.lineTo(m + 150, m + s); c.stroke();
  // the asterisk: red offset print under black ink
  const arms = (dx, dy, col) => {
    c.strokeStyle = col; c.lineCap = 'round'; c.lineWidth = 118;
    c.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = -Math.PI / 2 + k * Math.PI / 3, L = 300, cx = 512 + dx, cy = 500 + dy;
      c.moveTo(cx - Math.cos(a) * L, cy - Math.sin(a) * L);
      c.quadraticCurveTo(cx + Math.cos(a + 0.5) * 14, cy + Math.sin(a + 0.5) * 14, cx + Math.cos(a) * L, cy + Math.sin(a) * L);
    }
    c.stroke();
  };
  arms(26, 24, '#d8392c'); arms(0, 0, '#1d1b19');
  // a pencil tucked in the corner
  c.translate(780, 800); c.rotate(-0.78);
  c.fillStyle = '#f4c430'; c.fillRect(-170, -30, 280, 60);
  c.fillStyle = '#e0a82a'; c.fillRect(-170, 8, 280, 22);
  c.fillStyle = '#e0609f'; c.fillRect(-220, -30, 50, 60);
  c.fillStyle = '#bbb'; c.fillRect(-180, -30, 14, 60);
  c.fillStyle = '#f1c09a'; c.beginPath(); c.moveTo(110, -30); c.lineTo(190, 0); c.lineTo(110, 30); c.fill();
  c.fillStyle = '#1d1b19'; c.beginPath(); c.moveTo(165, -10); c.lineTo(192, 0); c.lineTo(165, 10); c.fill();
  c.restore();
}
