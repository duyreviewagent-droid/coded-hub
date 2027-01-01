// Hoppy's Playroom — the app shell: title, the playroom (hub), stars and stickers, Hoppy himself,
// confetti, the grown-ups' corner (hold the gear for 3 seconds), the rest timer and saving.
import { A, init as initAudio, S, setVolumes, setMusic, startMusicIfWanted, note } from './audio.js';
import * as V from './voice.js';
import { STICKERS, LETTERS, pic } from './data.js';
import * as H3 from './hoppy3d.js';
import { GAMES } from './games.js';

const Q = new URLSearchParams(location.search);
const $ = s => document.querySelector(s);
const KEY = 'hoppy.v1';
const DEFAULT = { age: 'little', caseMode: 'upper', music: 0.4, sfx: 0.8, stars: 0, totalStars: 0, stickers: [], limit: 0, played: {} };
export const save = (() => {
  if (Q.has('fresh')) return { ...DEFAULT };
  try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULT }; }
})();
if (Q.get('age')) save.age = Q.get('age');
let dirty = false;
const markDirty = () => { dirty = true; };
function writeSave(flash = true) {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { }
  dirty = false;
  if (flash) { const s = $('#saved'); s.classList.remove('show'); void s.offsetWidth; s.classList.add('show'); }
}
setInterval(() => writeSave(true), 30000);         // auto-save every 30 s with a little SAVED flash
addEventListener('pagehide', () => writeSave(false));

// ---------- helpers ----------
export const rand = n => Math.floor(Math.random() * n);
export const pick = a => a[rand(a.length)];
export const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1);[a[i], a[j]] = [a[j], a[i]]; } return a; };
export const sample = (a, n) => shuffle(a).slice(0, n);
export const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const center = e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

// ---------- confetti & sparkles (one canvas over everything) ----------
const fx = $('#fx'), g = fx.getContext('2d');
let parts = [], fxOn = false;
function sizeFx() { const d = devicePixelRatio || 1; fx.width = innerWidth * d; fx.height = innerHeight * d; g.setTransform(d, 0, 0, d, 0, 0); }
addEventListener('resize', sizeFx); sizeFx();
const CONF = ['#ff4d4d', '#ffd43b', '#40c057', '#3d8bff', '#9b5de5', '#ff7eb6', '#ff922b', '#20c9b4'];
export function burst(x, y, n = 36, colors = CONF, power = 1) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = (3 + Math.random() * 7) * power;
    parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 4 * power, r: 5 + Math.random() * 7, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: pick(colors), star: Math.random() < 0.35, life: 1, decay: 0.008 + Math.random() * 0.01 });
  }
  if (!fxOn) { fxOn = true; requestAnimationFrame(fxLoop); }
}
function rain(n = 120) {
  for (let i = 0; i < n; i++) parts.push({ x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * 0.6, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3, r: 6 + Math.random() * 7, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: pick(CONF), star: Math.random() < 0.3, life: 1, decay: 0.003 });
  if (!fxOn) { fxOn = true; requestAnimationFrame(fxLoop); }
}
function starPath(c, r) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); }
function fxLoop() {
  g.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter(p => p.life > 0 && p.y < innerHeight + 40);
  for (const p of parts) {
    p.vy += 0.22; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life -= p.decay;
    g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha = Math.min(1, p.life * 2); g.fillStyle = p.c;
    if (p.star) { starPath(g, p.r); g.fill(); } else g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
    g.restore();
  }
  if (parts.length) requestAnimationFrame(fxLoop); else { fxOn = false; g.clearRect(0, 0, innerWidth, innerHeight); }
}

// ---------- Hoppy ----------
const hop = $('#hoppy'), bubble = $('#bubble');
let hopTimer = 0;
const has3D = !Q.has('flat') && H3.init();
if (has3D) { document.body.classList.add('h3d'); H3.mount(hop); }
export function hoppy(mood) {
  if (has3D) H3.setMood(mood);
  hop.classList.remove('cheer', 'think', 'sad', 'wave'); void hop.offsetWidth;
  if (mood) hop.classList.add(mood);
  clearTimeout(hopTimer);
  if (mood && mood !== 'think') hopTimer = setTimeout(() => hop.classList.remove(mood), 1600);
}
export function speak(html) { // Hoppy's speech bubble shows pictures (letters, colours, shapes), not sentences
  if (!html) { bubble.classList.remove('show'); return; }
  bubble.innerHTML = html; bubble.classList.remove('show'); void bubble.offsetWidth; bubble.classList.add('show');
}
// eyes follow the pointer
addEventListener('pointermove', e => {
  for (const p of hop.querySelectorAll('.pupil')) {
    const r = p.parentNode.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const dx = e.clientX - cx, dy = e.clientY - cy, d = Math.hypot(dx, dy) || 1, m = Math.min(7, d / 30);
    p.setAttribute('transform', `translate(${(dx / d * m).toFixed(1)} ${(dy / d * m).toFixed(1)})`);
  }
});
setInterval(() => { if (Math.random() < 0.5) { hop.classList.add('blink'); setTimeout(() => hop.classList.remove('blink'), 160); } }, 2600);
hop.addEventListener('pointerdown', () => { initAudio(); S.boing(); hoppy('cheer'); burst(center(hop).x, center(hop).y - 40, 14); });

// ---------- stars & stickers ----------
const meter = $('#meter');
function drawMeter() { meter.innerHTML = Array.from({ length: 5 }, (_, i) => `<span class="slot${i < save.stars ? ' on' : ''}">★</span>`).join(''); }
const PRAISE = ['YAY!', 'GREAT JOB!', 'WOW!', 'SUPER!', 'YOU DID IT!', 'HOORAY!', 'AWESOME!', 'WELL DONE!'];
function praise(text) {
  const p = $('#praise'); p.textContent = text || pick(PRAISE);
  p.style.color = pick(CONF); p.classList.remove('show'); void p.offsetWidth; p.classList.add('show');
}
function flyStar(from) {
  const slot = meter.children[Math.min(save.stars, 4)], to = center(slot);
  const s = el(`<div class="flystar">★</div>`); document.body.appendChild(s);
  s.style.left = from.x + 'px'; s.style.top = from.y + 'px';
  requestAnimationFrame(() => requestAnimationFrame(() => { s.style.left = to.x + 'px'; s.style.top = to.y + 'px'; s.style.transform = 'translate(-50%,-50%) scale(.6) rotate(360deg)'; }));
  return new Promise(r => setTimeout(() => { s.remove(); r(); }, 750));
}
let winning = false;
/** A correct answer: confetti, cheer, a star flies to the meter. Every 5th star opens a sticker present. */
async function win(target, { sayId, text, big } = {}) {
  if (winning) return; winning = true;
  const at = target && target.getBoundingClientRect ? center(target) : (target || { x: innerWidth / 2, y: innerHeight / 2 });
  S.yay(); burst(at.x, at.y, big ? 70 : 40); hoppy('cheer'); praise(text);
  V.sayList([sayId, V.cheerId()].filter(Boolean));   // e.g. "C" … "great job"
  await flyStar(at);
  S.star(); save.stars++; save.totalStars++; drawMeter(); markDirty();
  meter.children[save.stars - 1]?.classList.add('pop');
  if (save.stars >= 5) { await new Promise(r => setTimeout(r, 500)); await stickerPresent(); save.stars = 0; drawMeter(); writeSave(false); }
  winning = false;
}
function stickerPresent() {
  return new Promise(resolve => {
    const fresh = STICKERS.filter(s => !save.stickers.includes(s));
    const st = fresh.length ? fresh[0] : pick(STICKERS);
    if (fresh.length) save.stickers.push(st);
    const ov = el(`<div class="overlay present"><div class="gift"><div class="lid"></div><div class="box"></div><div class="bow">🎀</div></div><div class="won">${st}</div><div class="tapmsg">👆</div></div>`);
    document.body.appendChild(ov); S.gift();
    let opened = false;
    const open = () => {
      if (opened) { S.click(); ov.classList.add('bye'); setTimeout(() => { ov.remove(); resolve(); }, 350); return; }
      opened = true; ov.classList.add('open'); S.tada(); rain(140); hoppy('cheer'); V.say('sticker');
      setTimeout(() => ov.classList.add('ready'), 900);
    };
    ov.addEventListener('pointerdown', () => { if (!opened || ov.classList.contains('ready')) open(); });
    if (Q.has('auto')) setTimeout(open, 600), setTimeout(open, 2200);
  });
}

// ---------- hints for little ones: after a quiet while, the right answer gently glows ----------
let hintT = 0;
const clearHints = () => document.querySelectorAll('.hint').forEach(e => e.classList.remove('hint'));
document.addEventListener('pointerdown', clearHints, true); document.addEventListener('click', clearHints, true);
function hint(target, ms = 7000) { clearTimeout(hintT); clearHints(); if (target) hintT = setTimeout(() => { if (!target.isConnected) return; target.classList.add('hint'); demo(target); }, ms); }

// ---------- the demo hand: shows exactly what to do (tap here / drag this there / scribble) ----------
let demoing = null;
function demo(target, { to, kind = 'tap' } = {}) {
  if (!target || !target.isConnected) return Promise.resolve();
  if (demoing) demoing.remove();
  const hand = el(`<div class="hand"><span>👆</span></div>`); document.body.appendChild(hand); demoing = hand;
  const a = center(target), place = (p, ms) => { hand.style.transition = `left ${ms}ms cubic-bezier(.4,0,.2,1),top ${ms}ms cubic-bezier(.4,0,.2,1),opacity .3s`; hand.style.left = p.x + 'px'; hand.style.top = p.y + 'px'; };
  hand.style.left = (a.x + 140) + 'px'; hand.style.top = (a.y + 180) + 'px';
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const press = async () => { hand.classList.add('press'); target.classList.add('demo-press'); S.click(); await wait(260); hand.classList.remove('press'); target.classList.remove('demo-press'); };
  return (async () => {
    await wait(30); hand.classList.add('show'); place(a, 650); await wait(700);
    if (to && to.isConnected) {
      const r = target.getBoundingClientRect(), ghost = target.cloneNode(true);
      ghost.className += ' ghost'; Object.assign(ghost.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, transform: 'none' });
      document.body.appendChild(ghost); hand.classList.add('press'); await wait(250);
      const b = center(to); place(b, 1000);
      ghost.style.transition = 'left 1s cubic-bezier(.4,0,.2,1),top 1s cubic-bezier(.4,0,.2,1)'; ghost.style.left = (r.left + b.x - a.x) + 'px'; ghost.style.top = (r.top + b.y - a.y) + 'px';
      await wait(1100); hand.classList.remove('press'); to.classList.add('demo-press'); await wait(350); to.classList.remove('demo-press'); ghost.remove();
    } else if (kind === 'scribble') {
      for (let k = 0; k < 6; k++) { place({ x: a.x - 120 + k * 48, y: a.y + (k % 2 ? 50 : -50) }, 260); await wait(280); }
    } else { await press(); await wait(180); await press(); }
    await wait(250); hand.classList.remove('show'); await wait(350); hand.remove(); if (demoing === hand) demoing = null;
  })();
}

// ---------- screens ----------
const stage = $('#stage');
let current = null, runId = 0;
const timers = new Set();
function makeApi(id) {
  const my = ++runId;
  return {
    stage, save,
    get age() { return save.age; },
    get big() { return save.age === 'big'; },
    live: () => my === runId,
    win: (t, o) => win(t, o).then(() => my === runId),
    oops(target) { S.oops(); if (target) { target.classList.remove('wiggle'); void target.offsetWidth; target.classList.add('wiggle'); } hoppy('think'); setTimeout(() => hoppy(), 900); },
    burst, hoppy, speak, hint, demo, say: V.say, sayAny: V.sayAny, sayList: V.sayList, el, pick, shuffle, sample, rand,
    letter: l => save.caseMode === 'lower' ? l.toLowerCase() : l,
    after(ms, fn) { const t = setTimeout(() => { timers.delete(t); if (my === runId) fn(); }, ms); timers.add(t); return t; },
    music: m => setMusic(m),
    auto: Q.has('auto'),
  };
}
function clearRun() {
  runId++; for (const t of timers) clearTimeout(t); timers.clear(); clearTimeout(hintT);
  if (current?.stop) try { current.stop(); } catch (e) { console.error(e); }
  current = null; speak(''); stage.innerHTML = ''; stage.className = '';
}
function showHub() {
  clearRun(); document.body.dataset.screen = 'hub';
  setMusic('play');
  const hub = el(`<div class="hub"></div>`);
  GAMES.forEach((gm, i) => {
    const art = gm.tile.startsWith('<') ? gm.tile : pic(gm.tile, 'cut', 'tph');
    const t = el(`<button class="tile" style="--c:${gm.color};--d:${i * 50}ms"><span class="ticon">${art}</span><span class="tname">${gm.name}</span></button>`);
    t.addEventListener('pointerenter', () => { if (A.ctx) note('marimba', 72 + [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31][i % 14], undefined, 0.3); });
    t.addEventListener('click', () => { S.whoosh(); openGame(gm.id); });
    hub.appendChild(t);
  });
  stage.appendChild(hub);
  // one tile at a time does a little hop to invite a tap
  const wob = setInterval(() => { const ts = hub.querySelectorAll('.tile'); const t = pick([...ts]); if (!t) return; t.classList.remove('hop'); void t.offsetWidth; t.classList.add('hop'); }, 2200);
  timers.add(wob); current = { stop() { clearInterval(wob); } };
  speak('');
}
function openGame(id) {
  const gm = GAMES.find(x => x.id === id); if (!gm) return showHub();
  clearRun(); document.body.dataset.screen = 'game';
  stage.className = 'g-' + id; document.body.style.setProperty('--sky', gm.sky || '');
  save.played[id] = (save.played[id] || 0) + 1; markDirty();
  setMusic(gm.music === undefined ? 'play' : gm.music);
  current = gm.make(makeApi(id)) || {};
}
function showStickers() {
  clearRun(); document.body.dataset.screen = 'game'; setMusic('calm');
  const page = el(`<div class="book"><h2>${save.stickers.length} / ${STICKERS.length}</h2><div class="stickers"></div></div>`);
  const grid = page.querySelector('.stickers');
  STICKERS.forEach((s, i) => {
    const have = save.stickers.includes(s);
    const b = el(`<button class="sticker${have ? '' : ' locked'}">${have ? s : '?'}</button>`);
    b.addEventListener('click', () => {
      if (!have) { S.boing(); return; }
      S.pop(1 + (i % 5) * 0.12); burst(center(b).x, center(b).y, 18);
      b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin');
    });
    grid.appendChild(b);
  });
  stage.appendChild(page);
  speak(`<span class="bub-big">⭐ ${save.totalStars}</span>`);
}

// ---------- keyboard: little hands bash keys, so every letter or number key makes something happen ----------
let lastKey = 0;
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  const t = performance.now(); if (t - lastKey < 90) return; lastKey = t;   // a fist on the keyboard makes a few letters, not fifty
  if (document.body.dataset.screen === 'parent' || e.target.closest?.('input,select')) return;
  if (document.body.dataset.screen === 'title') { start(); return; }
  if (current?.key && current.key(e) !== false) return;
  const k = e.key.length === 1 ? e.key.toUpperCase() : '';
  if (/[A-Z0-9]/.test(k)) keyPop(k);
});
function keyPop(k) {
  initAudio();
  const L = LETTERS.find(x => x.l === k);
  const n = el(`<div class="keypop" style="left:${10 + Math.random() * 80}%;color:${pick(CONF)}">${save.caseMode === 'lower' ? k.toLowerCase() : k}${L ? `<small>${L.pic}</small>` : ''}</div>`);
  document.body.appendChild(n); setTimeout(() => n.remove(), 1800);
  S.chime(L ? LETTERS.indexOf(L) : +k);
}

// ---------- grown-ups' corner: press and hold the gear for 3 seconds ----------
const gear = $('#gear');
let holdT = 0, holdStart = 0, holdRaf = 0;
function holdDown(e) {
  e.preventDefault(); holdStart = performance.now(); gear.classList.add('holding');
  const tick = () => {
    const p = Math.min(1, (performance.now() - holdStart) / 3000);
    gear.style.setProperty('--p', p);
    if (p >= 1) { holdUp(); openParent(); return; }
    holdRaf = requestAnimationFrame(tick);
  };
  holdRaf = requestAnimationFrame(tick);
}
function holdUp() { cancelAnimationFrame(holdRaf); gear.classList.remove('holding'); gear.style.setProperty('--p', 0); }
gear.addEventListener('pointerdown', holdDown);
gear.addEventListener('pointerup', holdUp); gear.addEventListener('pointerleave', holdUp);
gear.addEventListener('click', () => { if (!$('.overlay.parent')) { gear.classList.remove('nudge'); void gear.offsetWidth; gear.classList.add('nudge'); } });

let prevScreen = 'hub';
function openParent() {
  initAudio(); prevScreen = document.body.dataset.screen; document.body.dataset.screen = 'parent';
  const resting = !!$('.overlay.rest');
  const ov = el(`<div class="overlay parent"><div class="panel">
    <h2>Grown-ups’ corner</h2>
    <div class="row"><label>Age</label><div class="seg" data-k="age"><button data-v="little">Little (2–3)</button><button data-v="big">Big (4–5)</button></div></div>
    <p class="note">Little: fewer choices, counting to 5, uppercase letters. Big: more choices, counting to 10, matching big and small letters, more shapes and colours.</p>
    <div class="row"><label>Letters</label><div class="seg" data-k="caseMode"><button data-v="upper">ABC</button><button data-v="lower">abc</button></div></div>
    <div class="row"><label>Music</label><input type="range" min="0" max="1" step="0.05" data-k="music"></div>
    <div class="row"><label>Sounds</label><input type="range" min="0" max="1" step="0.05" data-k="sfx"></div>
    <div class="row"><label>Rest timer</label><div class="seg" data-k="limit"><button data-v="0">Off</button><button data-v="15">15 min</button><button data-v="30">30 min</button><button data-v="45">45 min</button><button data-v="60">1 hr</button></div></div>
    <p class="note">When the timer runs out Hoppy goes to sleep with a lullaby. Hold the gear again to wake him.</p>
    <h3>Voice Studio</h3><div class="studio"></div>
    <details class="vgroup"><summary>Credits — real photos, sounds, instruments &amp; voices</summary><pre class="credits">…</pre></details>
    <div class="row end"><button class="danger" data-reset>Reset stars &amp; stickers</button><button class="go" data-close>${resting ? 'Wake Hoppy & play' : 'Back to playing'}</button></div>
  </div></div>`);
  document.body.appendChild(ov);
  const sync = () => {
    ov.querySelectorAll('.seg').forEach(s => s.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(save[s.dataset.k]) === b.dataset.v)));
    ov.querySelectorAll('input[type=range]').forEach(r => r.value = save[r.dataset.k]);
  };
  sync();
  ov.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const seg = b.closest('.seg');
    if (seg) { const k = seg.dataset.k; save[k] = k === 'limit' ? +b.dataset.v : b.dataset.v; if (k === 'limit') playStart = Date.now(); S.click(); sync(); markDirty(); }
    if (b.dataset.reset !== undefined && confirm('Reset all stars and stickers?')) { save.stars = 0; save.totalStars = 0; save.stickers = []; drawMeter(); writeSave(false); }
    if (b.dataset.close !== undefined) {
      ov.remove(); writeSave(false); document.body.dataset.screen = prevScreen;
      const rest = $('.overlay.rest'); if (rest) { rest.remove(); if (has3D) { H3.mount(hop); H3.setMood('cheer'); } playStart = Date.now(); showHub(); }
      else if (prevScreen === 'hub') setMusic('play');
    }
  });
  ov.addEventListener('input', e => { const r = e.target; if (r.dataset.k) { save[r.dataset.k] = +r.value; setVolumes(save.music, save.sfx); markDirty(); } });
  V.studio(ov.querySelector('.studio'));
  Promise.all(['CREDITS.txt', 'voice/CREDITS.txt'].map(u => fetch(u).then(r => r.ok ? r.text() : '').catch(() => ''))).then(t => { const p = ov.querySelector('.credits'); if (p) p.textContent = t.join('\n'); });
}

// ---------- rest timer ----------
let playStart = Date.now();
setInterval(() => {
  if (!save.limit || $('.overlay.rest') || document.body.dataset.screen === 'title' || document.body.dataset.screen === 'parent') return;
  if (Date.now() - playStart > save.limit * 60000) goRest();
}, 5000);
function goRest() {
  clearRun(); document.body.dataset.screen = 'hub';
  setMusic('calm'); S.lullaby(); V.say('bedtime');
  const ov = el(`<div class="overlay rest"><div class="moon">${pic('moon', 'cut', 'moonph')}</div><div class="zzz">z<span>z</span><span>Z</span></div><div class="sleepy">${has3D ? '' : $('#hoppy svg').outerHTML}</div></div>`);
  document.body.appendChild(ov);
  if (has3D) { H3.mount(ov.querySelector('.sleepy')); H3.setMood('sleep'); }
}

// ---------- start ----------
function start() {
  if (document.body.dataset.screen !== 'title') return;
  initAudio(); setVolumes(save.music, save.sfx); startMusicIfWanted();
  V.refresh().then(() => V.say('hello'));
  S.tada(); burst(innerWidth / 2, innerHeight / 2, 60);
  $('#title').classList.add('gone'); setTimeout(() => { $('#title').remove(); }, 600); if (has3D) H3.mount(hop);
  playStart = Date.now();
  if (Q.get('go') === 'stickers') showStickers(); else if (Q.get('go')) openGame(Q.get('go')); else showHub();
}
$('#home').addEventListener('click', () => { S.whoosh(false); writeSave(false); showHub(); });
$('#bookbtn').addEventListener('click', () => { S.flip(); showStickers(); });
$('#title').addEventListener('pointerdown', start);
document.addEventListener('pointerdown', () => { if (A.ctx && A.ctx.state !== 'running') A.ctx.resume(); }, true);
drawMeter();
setMusic('play');
if (has3D && !Q.has('go') && !Q.has('skip') && !Q.has('auto')) { H3.mount($('.tbig')); H3.setMood('wave'); }
if (Q.has('icon')) { document.body.classList.add('iconshot'); }
if (Q.has('go') || Q.has('auto') || Q.has('skip')) setTimeout(start, 50);
if (Q.has('dbg')) window.HOPPY = { save, openGame, showHub, showStickers, goRest, win, A, demo };
