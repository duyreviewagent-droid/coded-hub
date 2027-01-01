// Dimension Lab — core: canvas, input, save, audio, n-D maths, the HUD and the main loop.
'use strict';
const C = document.getElementById('c'), X = C.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  C.width = Math.round(W * DPR); C.height = Math.round(H * DPR);
  X.setTransform(DPR, 0, 0, DPR, 0, 0);
}
addEventListener('resize', resize); resize();

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

// ---------- save (auto-saves every 30 s, flashes SAVED) ----------
const SAVE_KEY = 'dimlab.v1';
let save = { done: {}, seen: {} };
try { if (Q.get('fresh') !== '1') save = Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) {}
function saveNow(flash = true) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {}
  if (flash) { const s = $('saved'); s.style.opacity = 1; setTimeout(() => s.style.opacity = 0, 1200); }
}
setInterval(() => saveNow(true), 30000);
addEventListener('beforeunload', () => saveNow(false));

// ---------- audio (procedural: each dimension hums with as many voices as it has directions) ----------
const AU = { ctx: null, drone: null, master: null };
function audioOn() {
  if (AU.ctx) { if (AU.ctx.state === 'suspended') AU.ctx.resume(); return; }
  try {
    AU.ctx = new (window.AudioContext || window.webkitAudioContext)();
    AU.master = AU.ctx.createGain(); AU.master.gain.value = 0.7; AU.master.connect(AU.ctx.destination);
    music(cur ? cur.n : 'hub');
  } catch (e) {}
}
function drone(n) { music(n); }
function sfx(kind) {
  const a = AU.ctx; if (!a) return;
  const t = a.currentTime, g = a.createGain(); g.connect(AU.master);
  const tone = (freq, at, dur, type = 'sine', vol = 0.15, slide) => {
    const o = a.createOscillator(), og = a.createGain(); o.type = type;
    o.frequency.setValueAtTime(freq, t + at); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + at + dur);
    og.gain.setValueAtTime(0, t + at); og.gain.linearRampToValueAtTime(vol, t + at + 0.01);
    og.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
    o.connect(og); og.connect(g); o.start(t + at); o.stop(t + at + dur + 0.05);
  };
  if (kind === 'pass') { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.5, 'triangle', 0.14)); }
  else if (kind === 'blip') tone(880, 0, 0.08, 'square', 0.05);
  else if (kind === 'bump') tone(140, 0, 0.18, 'sine', 0.3, 60);
  else if (kind === 'no') { tone(220, 0, 0.12, 'square', 0.06); tone(180, 0.12, 0.18, 'square', 0.06); }
  else if (kind === 'whoosh') tone(200, 0, 0.6, 'sawtooth', 0.05, 1400);
  else if (kind === 'down') tone(1200, 0, 0.5, 'sawtooth', 0.05, 180);
  else if (kind === 'gem') { [1319, 1568, 2093].forEach((f, i) => tone(f, i * 0.06, 0.4, 'sine', 0.12)); }
  else if (kind === 'portal') { tone(110, 0, 0.9, 'sawtooth', 0.06, 880); tone(165, 0.05, 0.9, 'sine', 0.08, 1320); }
}

// ---------- input ----------
const keys = {};
const mouse = { x: -1, y: -1, down: false, btn: 0, inside: false, moved: 0 };
function overHud(e) { return e.target !== C; }
addEventListener('keydown', e => {
  audioOn();
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'Tab') e.preventDefault();
  if (keys[k]) { return; }
  keys[k] = true;
  if (k === 'p' && cur) { togglePause(); return; }
  if (k === 'Escape') { if (paused) togglePause(); else if (cur) goHub(); return; }
  if (paused) return;
  if (cur && cur.keydown) cur.keydown(k, e); else if (!cur) HUB.keydown(k, e);
});
addEventListener('keyup', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; keys[k] = false; if (cur && cur.keyup) cur.keyup(k); });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; });
C.addEventListener('mousedown', e => {
  audioOn(); mouse.down = true; mouse.btn = e.button; mouse.x = e.clientX; mouse.y = e.clientY;
  if (paused) return;
  if (cur) { cur.mousedown && cur.mousedown(e.clientX, e.clientY, e); } else HUB.click(e.clientX, e.clientY);
});
addEventListener('mouseup', () => { mouse.down = false; if (cur && cur.mouseup) cur.mouseup(); });
addEventListener('mousemove', e => {
  const dx = e.clientX - mouse.x, dy = e.clientY - mouse.y;
  if (mouse.x >= 0) mouse.moved += Math.hypot(dx, dy);
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true;
  if (!paused && cur && cur.mousemove) cur.mousemove(e.clientX, e.clientY, dx, dy, e);
});
document.addEventListener('mouseleave', () => { mouse.inside = false; });
C.addEventListener('wheel', e => { e.preventDefault(); if (!paused && cur && cur.wheel) cur.wheel(e.deltaY, e.clientX, e.clientY); }, { passive: false });
C.addEventListener('contextmenu', e => e.preventDefault());

// ---------- n-D maths ----------
// Rotate every point (array of length m) in the (i, j) plane.
function rotPlane(pts, i, j, a) {
  const c = Math.cos(a), s = Math.sin(a);
  for (const p of pts) { const u = p[i], v = p[j]; p[i] = u * c - v * s; p[j] = u * s + v * c; }
}
function hypercube(n) {        // vertices ±1 and edges between vertices that differ in one coordinate
  const V = [], E = [];
  for (let m = 0; m < (1 << n); m++) { const p = []; for (let k = 0; k < n; k++) p.push(m >> k & 1 ? 1 : -1); V.push(p); }
  for (let m = 0; m < (1 << n); m++) for (let k = 0; k < n; k++) if (!(m >> k & 1)) E.push([m, m | 1 << k, k]);
  return { V, E, m: n };
}
function simplex(n) {          // n+1 corners: the standard basis of R^(n+1), centred and scaled
  const V = [], E = [];
  for (let i = 0; i <= n; i++) { const p = []; for (let k = 0; k <= n; k++) p.push((k === i ? 1 : 0) - 1 / (n + 1)); V.push(p.map(v => v * 2.2)); }
  for (let i = 0; i <= n; i++) for (let j = i + 1; j <= n; j++) E.push([i, j, (i + j) % (n + 1)]);
  return { V, E, m: n + 1 };
}
function orthoplex(n) {        // ±e_k; every pair is joined except opposites
  const V = [], E = [];
  for (let k = 0; k < n; k++) for (const s of [1, -1]) { const p = new Array(n).fill(0); p[k] = s * 1.5; V.push(p); }
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) if ((i >> 1) !== (j >> 1)) E.push([i, j, i >> 1]);
  return { V, E, m: n };
}
function binom(n, k) { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); }
const FACE_NAMES = ['corners', 'edges', 'faces', 'cells', '4-faces', '5-faces', '6-faces', '7-faces', '8-faces', '9-faces'];
function fvector(shape, n) {   // number of k-dimensional parts, k = 0..n-1
  const f = [];
  for (let k = 0; k < n; k++) {
    if (shape === 'cube') f.push(binom(n, k) * Math.pow(2, n - k));
    else if (shape === 'simplex') f.push(binom(n + 1, k + 1));
    else f.push(Math.pow(2, k + 1) * binom(n, k + 1));
  }
  return f;
}
function fmt(v) {
  if (!isFinite(v)) return '∞';
  if (Math.abs(v) < 1e7) return Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v).toLocaleString('en-US') : v.toPrecision(4);
  const e = Math.floor(Math.log10(Math.abs(v))); return (v / Math.pow(10, e)).toFixed(2) + '×10^' + e;
}

// ---------- dimensions, HUD, toast ----------
const DIMS = [];
let cur = null, paused = false, T = 0;
// H = hold still: every shape that spins by itself stops, so you can look at it (dragging still turns it)
let still = false;
try { still = localStorage.getItem('dimlab.still') === '1'; } catch (e) {}
addEventListener('keydown', e => {
  if ((e.key === 'h' || e.key === 'H') && cur) {
    still = !still; try { localStorage.setItem('dimlab.still', still ? '1' : '0'); } catch (e) {}
    sfx('blip'); toast(still ? 'Holding still' : 'Moving again', still ? 'press H to let it move — you can still drag it around' : 'press H to hold it still');
  }
});
function dim(def) { def.tests = def.tests || []; DIMS.push(def); return def; }
function isDone(d, id) { return !!(save.done[d.id] && save.done[d.id][id]); }
function doneCount(d) { return d.tests.filter(t => isDone(d, t[0])).length; }
function pass(id) {
  const d = cur; if (!d || isDone(d, id)) return;
  const t = d.tests.find(t => t[0] === id); if (!t) return;
  (save.done[d.id] = save.done[d.id] || {})[id] = true;
  saveNow(false);
  sfx('pass');
  toast('✓ TEST PASSED — ' + t[1], doneCount(d) === d.tests.length ? `All ${d.label} tests done!` : t[2] || '');
  renderTests();
}
let toastT = 0;
function toast(msg, small = '') {
  const el = $('toast'); el.innerHTML = msg + (small ? `<small>${small}</small>` : '');
  el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 3200);
}
function renderTests() {
  if (!cur) return;
  $('tlist').innerHTML = cur.tests.map(t => `<div class="t ${isDone(cur, t[0]) ? 'done' : ''}"><div class="box"></div><div>${t[1]}</div></div>`).join('');
}
function setFacts(html) { $('facts').innerHTML = html; $('facts').classList.toggle('hidden', !html || !!save.factsHidden); }
// the free middle of the screen, between the tests panel and the facts panel
function midX() { return (Math.min(430, W * 0.3) + W - (save.factsHidden ? 20 : Math.min(340, W * 0.27))) / 2; }
addEventListener('keydown', e => { if ((e.key === 'i' || e.key === 'I') && cur) { save.factsHidden = !save.factsHidden; setFacts(cur.facts ? cur.facts() : ''); toast(save.factsHidden ? 'Facts hidden' : 'Facts shown', 'press I to switch'); } });
function setTools(list) {      // list of [label, fn, isOn?]
  const box = $('tools'); box.innerHTML = '';
  for (const [label, fn, on] of list) {
    const b = document.createElement('button'); b.className = 'btn' + (on ? ' on' : ''); b.textContent = label;
    b.onclick = () => { audioOn(); sfx('blip'); fn(); }; box.appendChild(b);
  }
}
function showHud(on) {
  for (const id of ['top', 'back', 'facts', 'tools', 'keys']) $(id).classList.toggle('hidden', !on);
  if (on && cur) setFacts(cur.facts ? cur.facts() : '');
}
function enter(d) {
  if (cur && cur.exit) cur.exit();
  cur = d; save.seen[d.id] = true;
  $('dlabel').textContent = d.label; $('dname').textContent = d.name; $('dblurb').textContent = d.blurb || '';
  $('keys').innerHTML = d.keys || '';
  setTools([]); renderTests(); showHud(true);
  if (d.enter) d.enter();
  setFacts(d.facts ? d.facts() : '');
  drone(d.n); sfx('portal');
}
function goHub() { if (cur && cur.exit) cur.exit(); cur = null; showHud(false); drone(null); HUB.enter(); saveNow(false); }
function togglePause() { paused = !paused; $('pause').style.display = paused ? 'flex' : 'none'; }
$('backBtn').onclick = () => goHub();

// text that floats up and fades (used by several dimensions)
const floaters = [];
function floatText(x, y, text, color = '#fff', size = 18, life = 2.2) { floaters.push({ x, y, text, color, size, life, t: 0 }); }
function drawFloaters(dt) {
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i]; f.t += dt; if (f.t > f.life) { floaters.splice(i, 1); continue; }
    X.globalAlpha = clamp(1 - f.t / f.life, 0, 1) * clamp(f.t * 6, 0, 1);
    X.fillStyle = f.color; X.font = `600 ${f.size}px -apple-system,sans-serif`; X.textAlign = 'center';
    X.fillText(f.text, f.x, f.y - f.t * 26);
  }
  X.globalAlpha = 1; X.textAlign = 'left';
}

// ---------- main loop (?timerloop=1 drives it with timers so it still runs when the screen is locked) ----------
let last = performance.now();
function frame() {
  const now = performance.now(); let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (paused) dt = 0;
  T += dt;
  X.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (cur) { cur.update && cur.update(dt); cur.draw(dt); } else HUB.draw(dt);
  if (cur && still) {
    X.font = '700 12px -apple-system,sans-serif'; X.textAlign = 'center';
    X.fillStyle = 'rgba(10,13,22,.8)'; X.beginPath(); X.roundRect(W / 2 - 92, 8, 184, 24, 12); X.fill();
    X.fillStyle = '#ffd27a'; X.fillText('❚❚  HOLDING STILL  ·  H', W / 2, 24); X.textAlign = 'left';
  }
  drawFloaters(dt);
  schedule();
}
const schedule = Q.get('timerloop') === '1' ? () => setTimeout(frame, 16) : () => requestAnimationFrame(frame);
function boot() {
  HUB.enter(); showHud(false);
  const go = Q.get('go');
  if (go) { const d = DIMS.find(d => d.id === go); if (d) { enter(d); if (Q.get('demo') && d.demo) d.demo(Q.get('demo')); } }
  schedule();
}
