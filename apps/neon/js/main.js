// neon/seek — screens, input, networking and the frame loop.
import * as W from './world.js';
import { MAPS } from './maps.js';
import { world, move, sees, EYE, EYE_CROUCH, TAG_RANGE } from './sim.js';
import { Room, newPlayer, COLORS, ROLE, DIFF, HIDE_TIME } from './core.js';
import { sfx, unlockAudio, setMusic, setSfx, audioState, setMood, setSong, setEar, setAmbience } from './sfx.js';

const Q = new URLSearchParams(location.search);
if (Q.has('shim')) { let last = 0; window.requestAnimationFrame = cb => setTimeout(() => cb(last += 33), 33); }
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('ns.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ns.' + k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem('ns.' + k); } catch { } },
};
const prof = Object.assign({ name: '', color: COLORS[Math.floor(Math.random() * COLORS.length)], solo: {}, stats: {} }, store.get('prof', {}));
prof.solo = Object.assign({ role: 'seek', map: -1, cpus: 5, diff: 1, time: 150, seekers: 1 }, prof.solo);
prof.stats = Object.assign({ rounds: 0, tags: 0, wins: 0, found: 0 }, prof.stats);
const saveProf = () => store.set('prof', prof);
const MAC = !!window.webkit?.messageHandlers?.gp;
const SERVER = (window.__server || (location.protocol.startsWith('http') && !location.hostname.endsWith('github.io') ? location.origin : 'https://neon-seek.onrender.com')).replace(/\/$/, '');

W.initWorld($('view'));

// ================================================================ state
let local = null;          // PLAY SOLO: the whole game runs right here in the page
let ws = null, myId = 0, room = null, G = null, paused = false, screen = 'scr-title';
const keys = new Set();
let crouchToggle = false;
function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id);
  screen = id;
  if (id && G) releaseLock();
}
function toast(s, ms = 2400) { const t = $('toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms); }
function send(m) {
  if (local) { if (m.t === 'leave' || m.t === 'list') return; local.room.handle(local.p, m); return; }
  if (ws?.readyState === 1) ws.send(JSON.stringify(m));
}

// ================================================================ title
function drawTitle() {
  $('nm').value = prof.name;
  $('swatches').innerHTML = COLORS.map(c => `<i style="background:${c};color:${c}" data-c="${c}" class="${c === prof.color ? 'on' : ''}"></i>`).join('');
  const s = prof.solo;
  $('solo-sub').textContent = `${s.role === 'seek' ? 'you seek' : 'you hide'} · ${s.cpus} computer ${s.role === 'seek' ? 'hiders' : 'players'} · ${s.map < 0 ? 'random map' : MAPS[s.map].name.toLowerCase()} · starts right away`;
  const sv = store.get('solo', null);
  $('b-continue').classList.toggle('hidden', !sv);
  if (sv) { const me = sv.ps?.find(p => !p.bot); $('continue-sub').textContent = `round ${sv.round + 1} · you have ${me ? me.score : 0} points`; }
  const st = prof.stats;
  $('t-stats').textContent = st.rounds ? `${st.rounds} rounds · ${st.tags} hiders found · ${st.wins} wins` : '';
  drawAudio();
}
function drawAudio() { const a = audioState(); for (const id of ['b-music', 'p-music']) $(id).style.opacity = a.music ? 1 : 0.45; for (const id of ['b-sfx', 'p-sfx']) $(id).style.opacity = a.sfx ? 1 : 0.45; }
$('nm').addEventListener('input', () => { prof.name = $('nm').value.replace(/[<>]/g, '').slice(0, 14); saveProf(); });
$('swatches').addEventListener('click', e => { const c = e.target.dataset?.c; if (!c) return; prof.color = c; saveProf(); drawTitle(); sfx.click(); sendMe(); });
const myName = () => (prof.name || '').trim() || 'PLAYER';
function sendMe() { if (!local && ws?.readyState === 1) send({ t: 'me', name: myName(), color: prof.color }); }

document.addEventListener('pointerdown', () => unlockAudio(), { capture: true });
document.addEventListener('keydown', () => unlockAudio(), { capture: true });
document.addEventListener('click', e => { if (e.target.closest('button')) { if (e.target.closest('.back')) sfx.back(); else sfx.click(); } }, { capture: true });
for (const b of document.querySelectorAll('.back')) b.addEventListener('click', () => { if (helpFrom) { show(helpFrom); helpFrom = null; return; } show(G ? null : 'scr-title'); if (!G) drawTitle(); });
$('b-solo').addEventListener('click', () => startSolo(false));
$('b-continue').addEventListener('click', () => startSolo(true));
$('b-online').addEventListener('click', () => { show('scr-online'); connect(); });
$('b-soloopt').addEventListener('click', () => { drawSoloOpt(); show('scr-soloopt'); });
let helpFrom = null;
$('b-help').addEventListener('click', () => { helpFrom = 'scr-title'; show('scr-help'); });
$('p-help').addEventListener('click', () => { helpFrom = 'scr-pause'; show('scr-help'); });
const toggleMusic = () => { setMusic(!audioState().music); drawAudio(); };
const toggleSfx = () => { setSfx(!audioState().sfx); drawAudio(); };
$('b-music').addEventListener('click', toggleMusic); $('p-music').addEventListener('click', toggleMusic);
$('b-sfx').addEventListener('click', toggleSfx); $('p-sfx').addEventListener('click', toggleSfx);
$('b-fs').addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); });

function drawSoloOpt() {
  const s = prof.solo;
  $('so-map').innerHTML = `<option value="-1">Random</option>` + MAPS.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
  $('so-cpus').innerHTML = [2, 3, 4, 5, 6, 7, 8, 9].map(n => `<option value="${n}">${n}</option>`).join('');
  $('so-role').value = s.role; $('so-map').value = s.map; $('so-cpus').value = s.cpus; $('so-diff').value = s.diff; $('so-time').value = s.time; $('so-seekers').value = s.seekers;
}
for (const id of ['so-role', 'so-map', 'so-cpus', 'so-diff', 'so-time', 'so-seekers']) $(id).addEventListener('change', () => {
  const s = prof.solo; s.role = $('so-role').value; s.map = +$('so-map').value; s.cpus = +$('so-cpus').value; s.diff = +$('so-diff').value; s.time = +$('so-time').value; s.seekers = +$('so-seekers').value; saveProf();
});
$('so-go').addEventListener('click', () => startSolo(false));

// ================================================================ solo
function makeLocal() {
  const inbox = [];
  const r = new Room({ code: 'SOLO', solo: true, settings: { ...prof.solo }, out: (p, m) => inbox.push(m) });
  const p = newPlayer({ id: 1, name: myName(), color: prof.color });
  myId = 1;
  local = { room: r, p, inbox };
  return local;
}
function startSolo(cont) {
  closeWs();
  const L = makeLocal();
  const sv = cont ? store.get('solo', null) : null;
  if (sv) { try { L.room.restore(sv, L.p); } catch (e) { console.error(e); store.del('solo'); } }
  else store.del('solo');
  for (const k of ['role', 'map', 'cpus', 'diff']) if (Q.has(k)) L.room.settings[k] = k === 'role' ? Q.get(k) : +Q.get(k);
  L.room.join(L.p);
  pump();
  send({ t: 'start' });
  pump();
  if (Q.has('skip')) L.room.phaseT = 0.05;
}
function pump() { if (!local) return; for (const m of local.inbox.splice(0)) onMsg(m); }
function saveSolo(flash = true) {
  if (!local) return;
  store.set('solo', local.room.save());
  if (flash) { $('saved').classList.add('on'); sfx.saved(); setTimeout(() => $('saved').classList.remove('on'), 1100); }
}
setInterval(() => { if (local && G) saveSolo(); }, 30000);
addEventListener('beforeunload', () => { if (local) saveSolo(false); });

// ================================================================ online
function connect() {
  if (ws && ws.readyState <= 1) { send({ t: 'list' }); return; }
  $('on-status').textContent = `Connecting to ${SERVER.replace(/^https?:\/\//, '')}… (a sleeping free server can take ~30 s to wake up)`;
  try { ws = new WebSocket(SERVER.replace(/^http/, 'ws')); } catch { $('on-status').textContent = 'Could not reach the server.'; return; }
  ws.onopen = () => { $('on-status').textContent = 'Connected. Make a lobby, or join one.'; sendMe(); send({ t: 'list' }); if (pendingJoin) { send({ t: 'join', code: pendingJoin }); pendingJoin = null; } };
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (!local) onMsg(m); };
  ws.onclose = () => {
    if (local) return;
    $('on-status').textContent = 'Disconnected from the server. Press PLAY ONLINE to try again.';
    if (G || room) { leaveGame(); room = null; show('scr-title'); drawTitle(); toast('Lost connection to the server'); }
  };
}
function closeWs() { if (ws) { ws.onclose = null; try { ws.close(); } catch { } ws = null; } room = null; }
let pendingJoin = null;
$('on-pub').addEventListener('click', () => send({ t: 'create', public: true }));
$('on-priv').addEventListener('click', () => send({ t: 'create', public: false }));
$('on-join').addEventListener('click', () => { const c = $('on-code').value.toUpperCase().replace(/[^A-Z]/g, ''); if (c.length === 4) send({ t: 'join', code: c }); else toast('Lobby codes are 4 letters'); });
$('on-code').addEventListener('keydown', e => { if (e.key === 'Enter') $('on-join').click(); });
$('on-ref').addEventListener('click', () => send({ t: 'list' }));
$('rooms').addEventListener('click', e => { const c = e.target.closest('[data-code]')?.dataset.code; if (c) send({ t: 'join', code: c }); });
setInterval(() => { if (screen === 'scr-online' && !local) send({ t: 'list' }); }, 4000);
setInterval(() => { if (!local && ws?.readyState === 1) send({ t: 'ping', c: performance.now() }); }, 5000);
if (Q.get('room')) { pendingJoin = Q.get('room').toUpperCase().slice(0, 4); $('invite').textContent = `You were invited to lobby ${pendingJoin}. Pick a name, then press PLAY ONLINE.`; $('invite').classList.remove('hidden'); }

function renderRooms(list) {
  $('rooms').innerHTML = list.length ? list.map(r => `<div class="roomrow"><div><b>${esc(r.name)}</b><br><span class="tiny">${r.n}/${r.max} players · ${esc(r.map)} · ${r.phase === 'lobby' ? 'waiting' : 'playing'}</span></div><button class="mini cyan" data-code="${r.code}">JOIN</button></div>`).join('')
    : `<p class="tiny">No public lobbies right now — make one!</p>`;
}
const amHost = () => !!room?.players?.find(p => p.id === myId)?.host;
function renderLobby() {
  if (!room || local) return;
  $('lb-code').textContent = room.code;
  $('lb-kind').textContent = room.pub ? 'Public lobby — anyone can join from the list.' : 'Private lobby — share the code or the invite link.';
  $('lb-players').innerHTML = room.players.map(p => `<div class="pl"><span class="dot" style="background:${p.color};color:${p.color}"></span>${esc(p.name)}${p.bot ? ' <small>CPU</small>' : ''}${p.host ? ' <small>host</small>' : ''}${p.id === myId ? ' <small>(you)</small>' : ''}<span class="r">${Math.round(p.score)} pts</span></div>`).join('');
  const s = room.settings, h = amHost();
  const sel = (k, label, opts) => h ? `<label>${label}<select data-k="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(s[k]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`
    : `<label>${label}<b>${esc((opts.find(o => String(o[0]) === String(s[k])) || [0, '?'])[1])}</b></label>`;
  $('lb-set').innerHTML = sel('map', 'Map', [[-1, 'Random'], ...MAPS.map(m => [m.id, m.name])]) + sel('cpus', 'Computer players', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, n]))
    + sel('diff', 'Computers are', DIFF.map((d, i) => [i, d.name])) + sel('time', 'Round length', [[90, '1:30'], [120, '2:00'], [150, '2:30'], [180, '3:00'], [240, '4:00']])
    + sel('seekers', 'Seekers', [[1, 1], [2, 2], [3, 3]]) + sel('infect', 'Found hiders', [[false, 'watch'], [true, 'become seekers']]);
  $('lb-start').classList.toggle('hidden', !h);
  $('lb-wait').textContent = h ? (room.players.length < 2 ? 'Add computer players or wait for friends — you need at least 2 players.' : 'You are the host. Start whenever you like.') : room.phase === 'lobby' ? 'Waiting for the host to start…' : 'A round is on — you will join the next one.';
}
$('lb-set').addEventListener('change', e => { const k = e.target.dataset.k; if (!k) return; let v = e.target.value; v = k === 'infect' ? v === 'true' : +v; send({ t: 'set', k, v }); });
$('lb-start').addEventListener('click', () => send({ t: 'start' }));
$('lb-leave').addEventListener('click', () => { send({ t: 'leave' }); room = null; show('scr-online'); history.replaceState(null, '', location.pathname); });
const inviteURL = () => `${SERVER}/?room=${room?.code}`;
async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copied!`); } catch { prompt(`Copy this ${what.toLowerCase()}:`, text); }
}
$('lb-invite').addEventListener('click', () => copy(inviteURL(), 'Invite link'));
$('lb-copycode').addEventListener('click', () => copy(room?.code || '', 'Code'));
$('lb-chat').addEventListener('keydown', e => { if (e.key === 'Enter' && $('lb-chat').value.trim()) { send({ t: 'chat', s: $('lb-chat').value }); $('lb-chat').value = ''; } });
function addChat(m) {
  const line = m.sys ? `<div class="sys">${esc(m.s)}</div>` : `<div><b style="color:${esc(m.color)}">${esc(m.name)}</b>${esc(m.s)}</div>`;
  for (const id of ['lb-log', 'log']) { const el = $(id); el.insertAdjacentHTML('beforeend', line); while (el.children.length > 40) el.firstChild.remove(); el.scrollTop = 1e6; }
  if (!m.sys && m.id !== myId) sfx.chat();
}

// ================================================================ messages
function onMsg(m) {
  switch (m.t) {
    case 'hello': myId = m.id; break;
    case 'joined': myId = m.id; sfx.join(); $('lb-log').innerHTML = ''; $('log').innerHTML = ''; if (!m.solo) { show('scr-lobby'); if (location.protocol.startsWith('http')) history.replaceState(null, '', '?room=' + m.code); } break;
    case 'room': room = m; renderLobby(); if (G) drawBoard(); break;
    case 'list': renderRooms(m.rooms); break;
    case 'err': toast(m.msg, 3500); break;
    case 'chat': addChat(m); break;
    case 'round': startGame(m); break;
    case 'phase': if (G) { G.phase = m.phase; G.tl = m.tl; if (m.phase === 'seek') { sfx.go(); setMood(G.level > 0.5 ? 'flash' : 'dark'); toast(G.role === 'seek' ? 'GO! Find them.' : 'The seekers are coming…', 2000); } } break;
    case 'snap': if (G) onSnap(m); break;
    case 'warn': if (G) { G.warn = performance.now() / 1000; sfx.warn(m.in); } break;
    case 'flash': if (G) { G.warn = 0; G.lightT = 1; G.level = 1; sfx.flash(); setMood('flash'); $('flashfx').style.transition = 'none'; $('flashfx').style.opacity = 1; requestAnimationFrame(() => { $('flashfx').style.transition = 'opacity 0.5s'; $('flashfx').style.opacity = 0; }); } break;
    case 'dark': if (G) { G.lightT = 0; sfx.dark(); setMood(G.phase === 'hide' ? 'hide' : 'dark'); leaveGhosts(); } break;
    case 'lunge': if (G && m.id !== myId) { const f = G.figs.get(m.id); if (f) { f.lunge = 0.35; sfx.lunge(); } } break;
    case 'tag': if (G) onTag(m); break;
    case 'pos': if (G) { G.me.x = m.x; G.me.z = m.z; } break;
    case 'end': if (G) showEnd(m); break;
    case 'lobby': leaveGame(); show('scr-lobby'); renderLobby(); setSong('menu'); setMood('menu'); break;
  }
}

// ================================================================ the game
function startGame(m) {
  leaveGame(true);
  dropIdle();
  const map = MAPS[m.map];
  W.buildMap(m.map);
  G = { mapId: m.map, m: map, w: world(m.map), phase: m.phase, tl: m.tl, round: m.round, role: m.you.role,
    me: { x: m.you.x, z: m.you.z, yaw: m.you.yaw, pitch: 0, vx: 0, vz: 0, stam: 1, crouch: false, run: false },
    figs: new Map(), level: 0, lightT: 0, warn: 0, sendT: 0, stepAcc: 0, beatT: 0, lungeT: 0, tagCD: 0, spec: 0, specYaw: 0, bob: 0, eyeH: EYE, lastBlind: -1, feedN: 0 };
  if (Q.has('pos')) { const [x, z, y] = Q.get('pos').split(',').map(Number); G.me.x = x; G.me.z = z; if (isFinite(y)) G.me.yaw = y; }
  for (const [id, r] of m.roles) if (id !== myId) addFig(id, r);
  setSong(m.map); setMood(m.phase === 'hide' ? 'hide' : 'dark');
  $('hud').classList.remove('hidden'); $('board').classList.add('hidden');
  $('log').innerHTML = ''; $('feed').innerHTML = '';
  $('chat').classList.add('hidden');
  $('k-tag').parentElement.classList.toggle('hidden', false);
  show(null);
  crouchToggle = false;
  if (G.role === 'hide') toast(`HIDE! ${MAPS[m.map].name} — the seekers can't see yet`, 3000);
  else if (G.role === 'seek') toast(`You're the SEEKER — ${MAPS[m.map].name}`, 3000);
  else toast('A round is on — watching until the next one', 3000);
  requestLock();
}
function playerInfo(id) { return local ? local.room.players.get(id) : room?.players?.find(p => p.id === id); }
function addFig(id, role) {
  const p = playerInfo(id);
  const fig = new W.Figure(id, p?.color || '#ffffff');
  fig.setRole(role);
  G.figs.set(id, { fig, buf: [], cur: { x: 0, z: 0, yaw: 0, pitch: 0, crouch: false, run: false, moving: false, speed: 0 }, role, acc: 0, lx: null, lz: 0, lunge: 0, name: p?.name || '?', color: p?.color || '#fff' });
}
function leaveGame(keepScreens) {
  if (!G) return;
  for (const f of G.figs.values()) f.fig.dispose();
  W.clearMap();
  G = null;
  $('hud').classList.add('hidden'); $('blind').classList.add('hidden'); $('lockhint').classList.add('hidden');
  releaseLock();
  W.setLight(0, 0);
}
function onSnap(m) {
  G.phase = m.ph; G.tl = m.tl;
  const t = performance.now() / 1000;
  for (const [id, x, z, yaw, fl, role, pitch] of m.ps) {
    if (id === myId) { if (role !== ROLE[G.role] && role === 2) setMyRole('out'); continue; }
    let f = G.figs.get(id); if (!f) { addFig(id, role); f = G.figs.get(id); }
    if (f.role !== role) { f.role = role; f.fig.setRole(role); }
    f.buf.push({ t, x, z, yaw, pitch, crouch: !!(fl & 1), run: !!(fl & 2), moving: !!(fl & 4) });
    if (f.buf.length > 30) f.buf.shift();
  }
}
function setMyRole(r) { G.role = r; if (r === 'out') { const alive = specList(); G.spec = 0; G.specId = alive[0]?.[0]; } }
function onTag(m) {
  const who = m.who === myId ? 'you' : G.figs.get(m.who)?.name || playerInfo(m.who)?.name || '?';
  const by = m.by === myId ? 'You' : G.figs.get(m.by)?.name || playerInfo(m.by)?.name || '?';
  const f = G.figs.get(m.who);
  if (f) { f.role = m.role; f.fig.setRole(m.role); }
  feed(`<b style="color:#ff8094">${esc(by)}</b> found <b style="color:#9ff4ff">${esc(who)}</b> · ${m.left} left`);
  if (m.who === myId) { sfx.gotTagged(); setMyRole(m.role === 1 ? 'seek' : 'out'); toast(m.role === 1 ? 'FOUND! Now you seek too.' : 'FOUND! Watching the rest of the round…', 2600); }
  else if (m.by === myId) { sfx.tag(); prof.stats.tags++; saveProf(); toast(`Found ${who}! ${m.left} left`, 1600); }
  else { const fp = f?.cur; sfx.tag(fp?.x, fp?.z); }
}
function feed(html) { const d = document.createElement('div'); d.innerHTML = html; $('feed').appendChild(d); setTimeout(() => d.remove(), 6200); }
function leaveGhosts() {
  if (!G || G.role === 'hide') return;
  const m = G.m, eye = G.role === 'out' ? null : G.me;
  for (const f of G.figs.values()) {
    if (f.role !== 0) continue;
    const c = f.cur;
    if (eye && (!sees(m, eye.x, eye.z, EYE, c.x, c.z, c.crouch ? 0.7 : 1.2) || !W.inView(c.x, 1, c.z))) continue;
    W.ghost(c.x, c.z, c.crouch, f.color);
  }
}

// ---------------------------------------------------------------- end of a round
function showEnd(m) {
  const meR = m.res.find(r => r.id === myId);
  const iWon = meR && ((m.winner === 'seek' && meR.role === 'seek') || (m.winner === 'hide' && meR.role === 'hide'));
  $('end-h').innerHTML = `<span class="${m.winner === 'seek' ? 'win-seek' : 'win-hide'}">${m.winner === 'seek' ? 'SEEKERS WIN' : 'HIDERS WIN'}</span>`;
  $('end-sub').textContent = meR ? (meR.role === 'seek' ? `You found ${meR.tags} hider${meR.tags === 1 ? '' : 's'}.` : meR.role === 'hide' ? `You stayed hidden the whole round! +150` : `You were found after ${meR.got}s.`) + ` · ${MAPS[m.map].name} · round ${m.round}` : '';
  $('end-res').innerHTML = `<table><tr><th>PLAYER</th><th>ENDED AS</th><th class="r">FOUND</th><th class="r">HIDDEN FOR</th><th class="r">POINTS</th></tr>${m.res.map(r => `<tr class="${r.id === myId ? 'me' : ''}"><td><span class="dot" style="background:${esc(r.color)};color:${esc(r.color)}"></span> ${esc(r.name)}${r.bot ? ' <small>(CPU)</small>' : ''}</td><td>${r.role === 'seek' ? '<span class="red">seeker</span>' : r.role === 'hide' ? '<span class="cy">survived</span>' : 'found'}</td><td class="r">${r.tags}</td><td class="r">${r.surv}s</td><td class="r">${Math.round(r.score)}</td></tr>`).join('')}</table>`;
  (iWon ? sfx.win : sfx.lose)();
  setSong('end'); setMood('end');
  prof.stats.rounds++; if (iWon) prof.stats.wins++; saveProf();
  $('end-again').classList.toggle('hidden', !(local || amHost()));
  $('end-lobby').classList.toggle('hidden', !!local || !amHost());
  clearInterval(showEnd.iv);
  if (!local) { let n = 9; $('end-t').textContent = `Back to the lobby in ${n}…`; showEnd.iv = setInterval(() => { n--; $('end-t').textContent = n > 0 ? `Back to the lobby in ${n}…` : ''; if (n <= 0) clearInterval(showEnd.iv); }, 1000); }
  else { $('end-t').textContent = 'Your points carry over to the next round.'; saveSolo(false); }
  show('scr-end');
}
$('end-again').addEventListener('click', () => { send({ t: 'start' }); pump(); });
$('end-lobby').addEventListener('click', () => send({ t: 'lobby' }));
$('end-menu').addEventListener('click', quitToTitle);
function quitToTitle() {
  if (local) { saveSolo(false); local = null; }
  else if (ws) { send({ t: 'leave' }); closeWs(); }
  leaveGame(); room = null; paused = false;
  history.replaceState(null, '', location.pathname);
  setSong('menu'); setMood('menu');
  show('scr-title'); drawTitle();
}

// ---------------------------------------------------------------- pause menu
function openPause() {
  if (!G || screen === 'scr-end') return;
  paused = !!local;
  $('pause-sub').textContent = local ? 'Paused.' : 'The game keeps going online while you are in this menu!';
  show('scr-pause');
}
$('p-resume').addEventListener('click', resume);
function resume() { paused = false; show(null); requestLock(); }
$('p-quit').addEventListener('click', quitToTitle);

// ================================================================ input
let macLocked = false;
const locked = () => MAC ? macLocked : document.pointerLockElement === $('view');
function requestLock() {
  if (!G || screen) return;
  if (MAC) { window.webkit.messageHandlers.gp.postMessage('lock'); macLocked = true; $('lockhint').classList.add('hidden'); return; }
  try { const p = $('view').requestPointerLock?.(); p?.catch?.(() => { }); } catch { }
}
function releaseLock() { if (MAC) { if (macLocked) window.webkit.messageHandlers.gp.postMessage('unlock'); macLocked = false; } else if (document.pointerLockElement) document.exitPointerLock(); }
window.__look = (dx, dy) => look(dx, dy);
window.__mouse = (b, down) => { if (down && b === 0) primary(); };
window.__unlocked = () => { macLocked = false; if (G && !screen) openPause(); };
document.addEventListener('pointerlockchange', () => { if (!locked() && G && !screen && !chatting()) openPause(); });
$('view').addEventListener('mousedown', e => { if (!G || screen) return; if (!locked()) { requestLock(); return; } if (e.button === 0) primary(); });
document.addEventListener('mousemove', e => { if (!MAC && locked()) look(e.movementX, e.movementY); });
function look(dx, dy) {
  if (!G || screen) return;
  const s = 0.0022;
  if (G.role === 'out') { G.specYaw -= dx * s; return; }
  G.me.yaw -= dx * s; G.me.pitch = Math.max(-1.35, Math.min(1.35, G.me.pitch - dy * s));
}
function primary() {
  if (!G) return;
  if (G.role === 'out') { G.spec++; return; }
  if (G.role === 'seek' && G.phase === 'seek' && G.tagCD <= 0) { G.tagCD = 0.7; G.lungeT = 0.3; sfx.lunge(); send({ t: 'tag' }); }
}
const chatting = () => document.activeElement === $('chat');
addEventListener('keydown', e => {
  if (document.activeElement?.tagName === 'INPUT' && document.activeElement.id !== 'chat') return;
  if (chatting()) {
    if (e.key === 'Enter') { const s = $('chat').value.trim(); if (s) send({ t: 'chat', s }); $('chat').value = ''; $('chat').blur(); $('chat').classList.add('hidden'); $('hud').classList.remove('chatting'); requestLock(); }
    if (e.key === 'Escape') { $('chat').blur(); $('chat').classList.add('hidden'); $('hud').classList.remove('chatting'); requestLock(); }
    return;
  }
  if (e.code === 'Tab') { e.preventDefault(); if (G) { $('board').classList.remove('hidden'); drawBoard(); } return; }
  if (e.key === 'Escape') { if (screen === 'scr-pause') resume(); else if (G && !screen) openPause(); return; }
  if (!G || screen) return;
  if (e.key === 'Enter' && !local) { e.preventDefault(); $('chat').classList.remove('hidden'); $('hud').classList.add('chatting'); releaseLock(); setTimeout(() => $('chat').focus(), 0); return; }
  if (e.code === 'KeyC' && !e.repeat) { crouchToggle = !crouchToggle; if (G.role === 'hide') sfx.crouch(crouchToggle); }
  if (e.code === 'Space') { e.preventDefault(); primary(); }
  keys.add(e.code);
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Tab') $('board').classList.add('hidden'); });
addEventListener('blur', () => keys.clear());
function drawBoard() {
  if ($('board').classList.contains('hidden')) return;
  const ps = local ? [...local.room.players.values()].map(p => local.room.pub(p)) : room?.players || [];
  const rows = ps.slice().sort((a, b) => b.score - a.score);
  $('board').innerHTML = `<table><tr><th>PLAYER</th><th>NOW</th><th class="r">FOUND</th><th class="r">POINTS</th></tr>${rows.map(p => `<tr class="${p.id === myId ? 'me' : ''}"><td><span class="dot" style="background:${esc(p.color)};color:${esc(p.color)}"></span> ${esc(p.name)}${p.bot ? ' <small>(CPU)</small>' : ''}</td><td>${p.role === 'seek' ? '<span class="red">seeking</span>' : p.role === 'hide' ? '<span class="cy">hiding</span>' : 'found'}</td><td class="r">${p.tags}</td><td class="r">${Math.round(p.score)}</td></tr>`).join('')}</table><p class="tiny">${MAPS[G.mapId].name} · round ${G.round} · ${local ? 'solo' : 'lobby ' + esc(room?.code || '')}</p>`;
}

// ================================================================ frame loop
function specList() {
  if (!G) return [];
  return [...G.figs.entries()].filter(([, f]) => f.role !== 2);
}
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const t = performance.now(), dt = Math.min(0.1, (t - lastT) / 1000); lastT = t;
  if (local && !paused) { local.room.tick(dt); pump(); }
  if (G) step(dt);
  else idleScene(dt);
  W.draw();
}
function step(dt) {
  const m = G.m, me = G.me, T = performance.now() / 1000;
  if (local) {
    // read the room directly: smooth, no network in between
    const p = local.p;
    if (p.role !== G.role) setMyRole(p.role);
    G.phase = local.room.phase; G.tl = local.room.phaseT;
  }
  // ----- me
  const frozen = G.role === 'out' || (G.role === 'seek' && G.phase === 'hide') || G.phase === 'end' || paused || !!screen || chatting();
  const inp = { f: 0, s: 0, run: false, crouch: false };
  if (!frozen) {
    if (keys.has('KeyW') || keys.has('ArrowUp')) inp.f += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) inp.f -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) inp.s += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) inp.s -= 1;
    inp.run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    inp.crouch = G.role === 'hide' && (crouchToggle || keys.has('ControlLeft') || keys.has('ControlRight'));
  }
  if (G.role !== 'out') {
    const ox = me.x, oz = me.z;
    move(m, me, inp, dt, G.role === 'seek');
    const moved = Math.hypot(me.x - ox, me.z - oz);
    me.moving = moved > dt * 0.4;
    if (me.moving && !me.crouch) { G.stepAcc += moved; if (G.stepAcc > (me.run ? 1.7 : 1.3)) { G.stepAcc = 0; sfx.myStep(me.run); } }
    G.bob += moved * (me.run ? 2.2 : 2.6);
    G.sendT -= dt;
    if (G.sendT <= 0) { G.sendT = local ? 0 : 1 / 30; send({ t: 'in', x: me.x, z: me.z, yaw: me.yaw, pitch: me.pitch, cr: me.crouch ? 1 : 0, run: me.run ? 1 : 0, mv: me.moving ? 1 : 0 }); }
  }
  G.tagCD = Math.max(0, G.tagCD - dt); G.lungeT = Math.max(0, G.lungeT - dt);
  // ----- light
  if (G.lightT === 0) G.level = Math.max(0, G.level - dt / 0.35);
  if (Q.has('flash')) { G.level = +Q.get('flash'); G.warn = 0; }
  const flick = G.warn ? Math.min(1, (T - G.warn) / 1.0) : 0;
  W.setLight(G.level, flick, G.role === 'out');
  setAmbience(Math.max(G.level, flick * 0.5), G.mapId === 1);
  // ----- everybody else
  const rt = T - 0.1;
  let nearSeek = 1e9;
  for (const [id, f] of G.figs) {
    const c = f.cur;
    if (local) {
      const p = local.room.players.get(id);
      if (!p) { f.fig.dispose(); G.figs.delete(id); continue; }
      const r = ROLE[p.role]; if (r !== f.role) { f.role = r; f.fig.setRole(r); }
      c.x = p.x; c.z = p.z; c.yaw = p.yaw; c.pitch = p.pitch; c.crouch = p.crouch; c.run = p.run; c.moving = p.moving;
    } else if (f.buf.length) {
      let a = f.buf[0], b = f.buf[f.buf.length - 1];
      for (let i = 0; i < f.buf.length - 1; i++) if (f.buf[i].t <= rt && f.buf[i + 1].t >= rt) { a = f.buf[i]; b = f.buf[i + 1]; break; }
      const k = b.t > a.t ? Math.max(0, Math.min(1, (rt - a.t) / (b.t - a.t))) : 1;
      c.x = a.x + (b.x - a.x) * k; c.z = a.z + (b.z - a.z) * k;
      let dy = b.yaw - a.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      c.yaw = a.yaw + dy * k; c.pitch = b.pitch; c.crouch = b.crouch; c.run = b.run; c.moving = b.moving;
    }
    if (f.lx == null) { f.lx = c.x; f.lz = c.z; }
    const d = Math.hypot(c.x - f.lx, c.z - f.lz); f.lx = c.x; f.lz = c.z;
    c.speed = c.speed * 0.8 + (d / Math.max(dt, 1e-3)) * 0.2;
    f.lunge = Math.max(0, f.lunge - dt);
    f.fig.update(dt, c, G.level);
    if (f.lunge > 0) { const k = Math.sin((f.lunge / 0.35) * Math.PI) * 0.35; f.fig.g.position.x -= Math.sin(c.yaw) * k; f.fig.g.position.z -= Math.cos(c.yaw) * k; }
    // footsteps you can hear (crouching is silent)
    if (f.role !== 2 && d > 0.001 && !c.crouch && G.role !== 'out' && !(f.role === 1 && G.phase === 'hide')) {
      f.acc += d;
      if (f.acc > (c.run ? 1.7 : 1.3)) { f.acc = 0; sfx.step(c.x, c.z, c.run ? 2 : 1, !sees(m, me.x, me.z, 1.2, c.x, c.z, 1.0)); }
    }
    if (f.role === 1) nearSeek = Math.min(nearSeek, Math.hypot(c.x - me.x, c.z - me.z));
  }
  // ----- heartbeat when a seeker is close
  const danger = G.role === 'hide' && G.phase === 'seek' && nearSeek < 9;
  $('hud').classList.toggle('danger', G.role === 'hide' && G.phase === 'seek' && nearSeek < 4.5);
  if (danger) { G.beatT -= dt; if (G.beatT <= 0) { G.beatT = 0.38 + (nearSeek / 9) * 0.9; sfx.heartbeat(1 - nearSeek / 12); } }
  W.tickGhosts(dt); W.tickRain(dt);
  // ----- camera
  const cam = W.camera;
  if (G.role === 'out') {
    const list = specList();
    if (list.length) {
      const [id, f] = list[((G.spec % list.length) + list.length) % list.length];
      const c = f.cur, yaw = c.yaw + G.specYaw;
      const tx = c.x + Math.sin(yaw) * 3.4, tz = c.z + Math.cos(yaw) * 3.4;
      cam.position.set(cam.position.x + (tx - cam.position.x) * Math.min(1, dt * 6), 2.9, cam.position.z + (tz - cam.position.z) * Math.min(1, dt * 6));
      cam.lookAt(c.x, 1.1, c.z);
      $('spec').innerHTML = `WATCHING <b style="color:${esc(f.color)}">${esc(f.name)}</b> (${f.role === 1 ? 'seeker' : 'hider'}) · click to switch`;
      setEar(c.x, c.z, yaw);
    }
    W.setGlow(5, '#b9a8ff');
  } else {
    const eyeT = me.crouch ? EYE_CROUCH : EYE;
    G.eyeH += (eyeT - G.eyeH) * Math.min(1, dt * 10);
    const bob = me.moving ? Math.sin(G.bob) * (me.run ? 0.05 : 0.03) : 0;
    const lunge = G.lungeT > 0 ? Math.sin((G.lungeT / 0.3) * Math.PI) * 0.35 : 0;
    cam.position.set(me.x - Math.sin(me.yaw) * lunge, G.eyeH + bob, me.z - Math.cos(me.yaw) * lunge);
    cam.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
    const fov = (innerWidth / innerHeight < 1.2 ? 84 : 74) + (me.run ? 6 : 0) + lunge * 14;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 8); cam.updateProjectionMatrix(); }
    W.setGlow(G.role === 'seek' ? 3.0 : 2.6, G.role === 'seek' ? '#ffb3c0' : '#9fd8ff');
    setEar(me.x, me.z, me.yaw);
  }
  hud(dt, nearSeek);
}
function hud(dt, nearSeek) {
  const blind = G.role === 'seek' && G.phase === 'hide';
  $('blind').classList.toggle('hidden', !blind || !!screen);
  if (blind) { const n = Math.ceil(G.tl); if (n !== G.lastBlind) { G.lastBlind = n; $('blind-n').textContent = n; if (n <= 3 && n > 0) sfx.beep(false); } }
  if (G.role === 'hide' && G.phase === 'hide') { const n = Math.ceil(G.tl); if (n !== G.lastBlind) { G.lastBlind = n; if (n <= 3 && n > 0) sfx.beep(false); } }
  const tl = Math.max(0, G.tl), mm = Math.floor(tl / 60), ss = Math.floor(tl % 60);
  $('ph').textContent = G.phase === 'hide' ? 'HIDE' : G.phase === 'seek' ? 'SEEK' : 'ROUND OVER';
  $('tl').textContent = `${mm}:${String(ss).padStart(2, '0')}`;
  const ps = local ? [...local.room.players.values()] : null;
  const left = ps ? ps.filter(p => p.role === 'hide').length : [...G.figs.values()].filter(f => f.role === 0).length + (G.role === 'hide' ? 1 : 0);
  $('left').textContent = `${left} HIDER${left === 1 ? '' : 'S'} LEFT`;
  const rb = $('rolebadge'); rb.className = G.role; rb.textContent = G.role === 'seek' ? '● SEEKER' : G.role === 'hide' ? '● HIDER' : 'FOUND · WATCHING';
  $('spec').classList.toggle('hidden', G.role !== 'out');
  $('stam').style.opacity = G.me.stam < 0.99 && G.role !== 'out' ? 1 : 0;
  $('stam').firstElementChild.style.width = (G.me.stam * 100) + '%';
  // can I tag someone right now?
  let hot = false;
  if (G.role === 'seek' && G.phase === 'seek') {
    const me = G.me, fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
    for (const f of G.figs.values()) {
      if (f.role !== 0) continue;
      const dx = f.cur.x - me.x, dz = f.cur.z - me.z, d = Math.hypot(dx, dz);
      if (d < TAG_RANGE && (d < 0.7 || (dx * fx + dz * fz) / d > 0.25) && sees(G.m, me.x, me.z, 1.1, f.cur.x, f.cur.z, f.cur.crouch ? 0.6 : 1.1)) { hot = true; break; }
    }
  }
  $('xh').classList.toggle('hot', hot);
  $('prompt').textContent = hot ? 'CLICK TO TAG!' : G.role === 'hide' && G.phase === 'hide' ? `find a hiding spot · ${Math.ceil(G.tl)}` : '';
  $('xh').style.display = G.role === 'out' ? 'none' : '';
  $('lockhint').classList.toggle('hidden', locked() || !!screen || chatting() || MAC || blind);
  if (!$('board').classList.contains('hidden')) { G.boardT = (G.boardT || 0) - dt; if (G.boardT <= 0) { G.boardT = 0.5; drawBoard(); } }
}

// ---------------------------------------------------------------- the title backdrop: a slow drift through a flashing arena
let idle = null;
function idleScene(dt) {
  if (!idle) {
    W.buildMap(Q.has('tmap') ? +Q.get('tmap') : 0);
    idle = { t: 0, next: 3, lv: 0, figs: [] };
    const spots = [[-8.1, -7, '#ff2bd6'], [12, 6, '#22e8ff'], [-12, 14.5, '#b6ff2b'], [3, -14, '#ffb02b']];
    for (const [x, z, c] of spots) { const f = new W.Figure(0, c); f.setRole(0); f.update(0, { x, z, yaw: Math.random() * 6, crouch: Math.random() < 0.5 }, 0); idle.figs.push(f); }
    const s = new W.Figure(0, '#ff3b5c'); s.setRole(1); s.update(0, { x: 0, z: -15, yaw: 0, crouch: false }, 0); idle.figs.push(s); idle.seeker = s;
  }
  if (Q.has('icon')) {
    // the app icon: a seeker's red eyes in the dark arcade, a flash just fading
    const s = idle.seeker; s.update(dt, { x: -8.1, z: -6.2, yaw: Math.PI, crouch: false, pitch: 0 }, 0.25);
    for (const f of idle.figs) if (f !== s) f.g.visible = false;
    W.setLight(0.28, 0); W.setGlow(0);
    W.camera.position.set(-8.1 + 0.5, 1.45, -3.1); W.camera.lookAt(-8.1, 1.25, -6.2);
    W.camera.fov = 40; W.camera.updateProjectionMatrix();
    return;
  }
  idle.t += dt;
  idle.next -= dt;
  if (idle.next <= -2) { idle.next = 5 + Math.random() * 6; }
  const lit = idle.next < 0 || Q.has('flash');
  idle.lv = lit ? 1 : Math.max(0, idle.lv - dt / 0.35);
  if (lit && idle.next > -dt * 1.5 && idle.next < 0) { sfx.flash(); setMood('flash'); }
  if (!lit && idle.next > 5 - dt && idle.lastLit) setMood('menu');
  idle.lastLit = lit;
  const warn = idle.next > 0 && idle.next < 1 ? 1 - idle.next : 0;
  W.setLight(idle.lv, warn);
  const t = idle.t * 0.05;
  const s = idle.seeker; const sx = Math.sin(idle.t * 0.25) * 10, sz = -6 + Math.cos(idle.t * 0.18) * 6;
  s.update(dt, { x: sx, z: sz, yaw: idle.t * 0.25 + Math.PI, speed: 2.5 }, idle.lv);
  for (const f of idle.figs) if (f !== s) f.update(dt, { x: f.g.position.x, z: f.g.position.z, yaw: f.g.rotation.y, crouch: f.crouchK > 0.5 }, idle.lv);
  W.camera.position.set(Math.sin(t) * 16, 3.4, Math.cos(t) * 12 + 2);
  W.camera.lookAt(0, 1.2, -2);
  W.setGlow(0);
  W.tickGhosts(dt); W.tickRain(dt);
}
function dropIdle() { if (!idle) return; for (const f of idle.figs) f.dispose(); idle = null; }

// ================================================================ boot
drawTitle();
show(Q.has('icon') ? null : 'scr-title');
requestAnimationFrame(frame);
window.__ns = { get G() { return G; }, get local() { return local; }, W, sfx, startSolo, onMsg, keys };
if (Q.has('solo')) setTimeout(() => startSolo(false), 50);
if (Q.has('help')) show('scr-help');
if (Q.has('fakeend')) setTimeout(() => { startSolo(false); setTimeout(() => local.room.endRound('seek'), 100); }, 80);
