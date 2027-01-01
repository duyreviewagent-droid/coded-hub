// Platypus In Water — game shell: renderer, camera, input, rules (hunger/health), HUD, screens.
import * as THREE from 'three';
import { World, WATER_Y } from './world.js';
import { U } from './shaders.js';
import { Critters, SPECIES } from './critters.js';
import { Player, Wild, MAX_SPEED } from './swimmers.js';
import { Ceremony } from './king.js';
import { Audio } from './audio.js';
import { Achievements, ACH } from './achievements.js';
import { Post } from './post.js';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const NOSAVE = Q.has('nosave');
const HUNGER_MAX = 12, HUNGER_STEP = 72; // one platypus every 1.2 minutes

// ------------------------------------------------------------------ settings
const SKEY = 'platypusinwater.settings';
const S = Object.assign({ q: 'high', master: 0.85, music: 0.55, sfx: 0.9, sens: 1, inv: false, ui: 1 }, (() => { try { return NOSAVE ? {} : JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch (e) { return {}; } })());
if (Q.get('q')) S.q = Q.get('q');
const saveSettings = () => { if (!NOSAVE) try { localStorage.setItem(SKEY, JSON.stringify(S)); } catch (e) { } };
const QUAL = { low: { pr: 0.75, shadow: 0, shells: 3, wildShells: 0 }, medium: { pr: 1, shadow: 1024, shells: 5, wildShells: 2 }, high: { pr: 1.25, shadow: 2048, shells: 6, wildShells: 3 }, ultra: { pr: 2, shadow: 2048, shells: 8, wildShells: 4 } };
const QL = () => QUAL[S.q] || QUAL.high;
document.documentElement.style.setProperty('--ui', S.ui);

// ------------------------------------------------------------------ renderer + scene
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QL().pr));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = QL().shadow > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const FOG_TOP = new THREE.Color('#6a8c68').convertSRGBToLinear(), FOG_DEEP = new THREE.Color('#2c4632').convertSRGBToLinear(), FOG_DARK = new THREE.Color('#0f2522').convertSRGBToLinear();
const fogCol = FOG_TOP.clone();
scene.fog = new THREE.FogExp2(fogCol, 0.075); scene.background = fogCol;
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.01, 70);
const hemi = new THREE.HemisphereLight(0xcfe6d4, 0x3a3222, 1.15); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d4, 2.7); scene.add(sun); scene.add(sun.target);
sun.castShadow = QL().shadow > 0;
if (sun.castShadow) { sun.shadow.mapSize.set(QL().shadow, QL().shadow); const c = sun.shadow.camera; c.left = c.bottom = -7; c.right = c.top = 7; c.near = 0.5; c.far = 40; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; }
const post = new Post(renderer);

// ------------------------------------------------------------------ game objects
const audio = new Audio(); audio.vol = { master: S.master, music: S.music, sfx: S.sfx };
const ach = new Achievements(NOSAVE, a => { toast(a); audio.chime(); });
let world, critters, player, wilds = [], cer;
const G = { state: 'loading', t: 0, hp: 100, hunger: HUNGER_MAX, hClock: HUNGER_STEP, eaten: 0, kinds: {}, lowSeen: 12, hurtT: 99, noHurt: true, senseCd: 0, senseT: 0, senseUses: 0, surfaces: 0, social: new Set(), maxDepth: 0, cause: null, wrongWhat: null, beat: 0, death: 0 };
window.PIW = { G, S, scene, camera, renderer, get world() { return world; }, get critters() { return critters; }, get player() { return player; }, get wilds() { return wilds; }, get cer() { return cer; }, audio, ach };

// ------------------------------------------------------------------ input
const keys = new Set();
const TOUCH = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
if (TOUCH) document.documentElement.classList.add('touch');
const TS = { f: 0, turn: 0, up: false, down: false };
const cam = { yaw: 0, pitch: -0.25, dist: 0.95, drag: false, lastLook: 0 };
addEventListener('keydown', e => {
  if (e.metaKey) return;
  if (G.state !== 'paused') audio.resume();
  if (cer && cer.active) { if (cer.key(e)) e.preventDefault(); return; }
  if (G.state === 'paused' && e.code !== 'Escape') return;
  if (e.code === 'Escape') { if (G.state === 'play') pause(true); else if (G.state === 'paused' && !anyOverlay()) pause(false); closeOverlays(); return; }
  keys.add(e.code);
  if (G.state !== 'play') return;
  if (e.code === 'KeyE') bite();
  if (e.code === 'KeyQ') sense();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); cam.drag = false; if (G.state === 'play') pause(true); });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousedown', e => {
  audio.resume();
  if (G.state !== 'play') return;
  if (e.button === 2) { cam.drag = true; return; }
  if (e.button === 0) { if (!isLocked() && G.canLock !== false && !TOUCH) { lockMouse(); return; } bite(); }
});
const NATIVE = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.platypus;
const isLocked = () => !!(document.pointerLockElement || G.nativeLocked);
window.__look = (dx, dy) => { if (G.state === 'play') lookBy(dx, dy); };
window.__unlocked = () => { G.nativeLocked = false; if (G.state === 'play') pause(true); };
function lockMouse() { if (TOUCH) return; if (NATIVE) { NATIVE.postMessage({ lock: true }); G.nativeLocked = true; return; } if (!canvas.requestPointerLock) { G.canLock = false; return; } setTimeout(() => { if (!document.pointerLockElement && G.state === 'play') G.canLock = false; }, 400); try { const p = canvas.requestPointerLock && canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
document.addEventListener('pointerlockerror', () => { G.canLock = false; });
const unlockMouse = () => { if (G.nativeLocked) { NATIVE.postMessage({ lock: false }); G.nativeLocked = false; } if (document.pointerLockElement) document.exitPointerLock(); };
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && G.state === 'play') pause(true); });
addEventListener('mouseup', e => { if (e.button === 2) cam.drag = false; });
addEventListener('mousemove', e => {
  if (G.nativeLocked) return;                 // the Mac app sends raw movement through __look
  if (!(cam.drag || document.pointerLockElement) || G.state !== 'play') return;
  lookBy(e.movementX, e.movementY);
});
function lookBy(dx, dy, k = 0.0032) {
  cam.yaw -= dx * k * S.sens;
  cam.pitch = clamp(cam.pitch - dy * k * S.sens * (S.inv ? -1 : 1), -1.35, 1.2);
  cam.lastLook = performance.now();
}
canvas.addEventListener('wheel', e => { if (G.state === 'play') cam.dist = clamp(cam.dist * (1 + Math.sign(e.deltaY) * 0.1), 0.45, 2.6); }, { passive: true });

// ------------------------------------------------------------------ touch controls
if (TOUCH) {
  const joy = $('joy'), knob = $('knob'); let joyId = null, lookId = null, lx = 0, ly = 0;
  const setJoy = t => {
    const b = joy.getBoundingClientRect(), R = b.width / 2;
    let dx = t.clientX - (b.left + R), dy = t.clientY - (b.top + R); const L = Math.hypot(dx, dy); if (L > R) { dx *= R / L; dy *= R / L; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const nx = dx / R, ny = -dy / R, dz = v => Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85;
    TS.f = dz(ny); TS.turn = -dz(nx) * 0.9;
  };
  const endJoy = () => { joyId = null; TS.f = TS.turn = 0; knob.style.transform = ''; };
  joy.addEventListener('touchstart', e => { e.preventDefault(); audio.resume(); const t = e.changedTouches[0]; joyId = t.identifier; setJoy(t); }, { passive: false });
  const hold = (id, on, off) => { const el = $(id);
    el.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); audio.resume(); el.classList.add('down'); on(); }, { passive: false });
    const up = e => { e.preventDefault(); el.classList.remove('down'); off && off(); };
    el.addEventListener('touchend', up, { passive: false }); el.addEventListener('touchcancel', up, { passive: false }); };
  hold('tBite', () => bite()); hold('tSense', () => sense()); hold('tPause', () => pause(true));
  hold('tUp', () => TS.up = true, () => TS.up = false); hold('tDown', () => TS.down = true, () => TS.down = false);
  // drag anywhere else to look
  canvas.addEventListener('touchstart', e => { e.preventDefault(); audio.resume(); for (const t of e.changedTouches) if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; } }, { passive: false });
  addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) setJoy(t);
      else if (t.identifier === lookId) { if (G.state === 'play') lookBy(t.clientX - lx, t.clientY - ly, 0.0055); lx = t.clientX; ly = t.clientY; }
    }
    if (G.state === 'play') e.preventDefault();
  }, { passive: false });
  const end = e => { for (const t of e.changedTouches) { if (t.identifier === joyId) endJoy(); if (t.identifier === lookId) lookId = null; } };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  window.__touchReset = () => { endJoy(); lookId = null; TS.up = TS.down = false; document.querySelectorAll('.tbtn.down').forEach(b => b.classList.remove('down')); };
}

// ------------------------------------------------------------------ UI helpers
function show(id, on) { $(id).classList.toggle('on', on); }
const OVERLAYS = ['settings', 'achScr', 'help'];
const anyOverlay = () => OVERLAYS.some(o => $(o).classList.contains('on'));
function closeOverlays() { OVERLAYS.forEach(o => show(o, false)); }
function toast(a) {
  const d = document.createElement('div'); d.className = 'toast';
  d.innerHTML = `<span class="ic">${a.ic}</span><div><b>ACHIEVEMENT</b>${a.name}</div>`;
  $('toasts').appendChild(d); setTimeout(() => d.remove(), 4300);
}
function popAt(text, pos, color) {
  const p = pos.clone().project(camera); if (p.z > 1) return;
  const d = document.createElement('div'); d.className = 'pop'; d.textContent = text; if (color) d.style.color = color;
  d.style.left = ((p.x + 1) / 2 * innerWidth) + 'px'; d.style.top = ((1 - p.y) / 2 * innerHeight) + 'px';
  $('pops').appendChild(d); setTimeout(() => d.remove(), 1500);
}
const fmt = s => { s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const ICON = (fill) => `<svg viewBox="0 0 200 80"><use href="#plat" fill="${fill}" stroke="rgba(255,255,255,.5)" stroke-width="5"/></svg>`;
const ICON_HALF = `<svg viewBox="0 0 200 80"><defs><clipPath id="hc"><rect x="0" y="0" width="100" height="80"/></clipPath></defs><use href="#plat" fill="rgba(0,0,0,.35)" stroke="rgba(255,255,255,.5)" stroke-width="5"/><use href="#plat" fill="#e8b860" clip-path="url(#hc)"/></svg>`;
let lastIcons = '';
function drawHunger() {
  let html = '';
  for (let i = 0; i < HUNGER_MAX; i++) {
    const v = G.hunger - i;
    html += v >= 1 ? ICON(G.hunger < 2 ? '#ff6a4f' : G.hunger < 5 ? '#f0a050' : '#e8b860') : v >= 0.5 ? ICON_HALF : ICON('rgba(0,0,0,.35)');
  }
  if (html !== lastIcons) { $('hIcons').innerHTML = html; lastIcons = html; }
  setTxt('hTimer', '−1 in ' + fmt(G.hClock));
  const slow = G.hunger < 2 ? 'Starving — swimming 50% slower' : G.hunger < 5 ? 'Hungry — swimming 20% slower' : '';
  if (_w.slow !== slow) { _w.slow = slow; $('slow').style.display = slow ? 'block' : 'none'; $('slow').textContent = slow; }
}
const _w = {};
function setTxt(id, v, html) { if (_w[id] === v) return; _w[id] = v; html ? ($(id).innerHTML = v) : ($(id).textContent = v); }
function drawHP() {
  if (_w.hp === Math.ceil(G.hp)) return; _w.hp = Math.ceil(G.hp);
  $('hpRect').setAttribute('width', (200 * clamp(G.hp, 0, 100) / 100).toFixed(1));
  $('hpNum').innerHTML = Math.ceil(G.hp) + '<small>HEALTH</small>';
}
function refreshTitle() {
  $('achCount').textContent = `${ach.count()}/${ACH.length}`;
  $('bestTime').textContent = ach.data.best ? fmt(ach.data.best) : '—';
}
function drawAch() {
  $('achGrid').innerHTML = ACH.map(a => `<div class="ach ${ach.has(a.id) ? 'got' : ''}"><span class="ic">${a.ic}</span><div><b>${a.name}</b><small>${a.desc}</small></div></div>`).join('');
  $('achCount2').textContent = `${ach.count()} / ${ACH.length}`;
}

// ------------------------------------------------------------------ boot
async function boot() {
  const bar = $('loadBar'), msg = $('loadMsg');
  const step = async (p, m) => { bar.style.width = p + '%'; msg.textContent = m; await new Promise(r => setTimeout(r, 16)); };
  try {
    await step(5, 'Filling the creek…');
    world = new World(scene, S.q === 'low' ? 'low' : 'high');
    await step(35, 'Waking up the yabbies…');
    critters = new Critters(scene, world);
    await step(55, 'Finding a platypus…');
    player = new Player(scene, world, QL().shells);
    for (let i = 0; i < 8; i++) wilds.push(new Wild(scene, world, QL().wildShells, i));
    await step(65, 'Summoning the court…');
    cer = new Ceremony({ scene, audio, setCreekVisible, onEnd: (tg) => die('banished', tg) });
    cer.build();
    await step(75, 'Tuning the sound…');
    await Promise.race([audio.init().catch(() => { }), new Promise(r => setTimeout(r, 4000))]);
    await step(85, 'Warming up the water…');
    placeForTitle();
    cer.court.visible = cer.trench.visible = true;
    try { renderer.compile(scene, camera); } catch (e) { }
    post.render(scene, camera, 0.016, 1, { dof: true });
    cer.court.visible = cer.trench.visible = false;
    await step(100, 'Ready');
  } catch (e) { $('loadErr').textContent = 'Could not start: ' + (e && e.stack || e); console.error(e); return; }
  show('load', false);
  if (audio.ctx) { audio.startAmbience(); audio.startMusic(); }
  if (Q.get('play') || Q.get('king')) startGame(); else toTitle();
  if (Q.get('king')) setTimeout(() => wrongBite({ id: Q.get('king'), name: (SPECIES[Q.get('king')] || { name: 'platypus' }).name, article: (SPECIES[Q.get('king')] || {}).article || 'a' }), 300);
  if (!Q.has('manual')) requestAnimationFrame(loop);
}

function setCreekVisible(v) {
  world.group.visible = v; critters.group.visible = v;
  for (const w of wilds) w.model.group.visible = v;
}

function placeForTitle() {
  const p = new THREE.Vector3(6, -1.4, 1.5);
  p.y = Math.max(world.bedY(p.x, p.z) + 0.5, -1.6);
  player.reset(p, 0.6);
}

// ------------------------------------------------------------------ states
function toTitle() {
  player.model.group.visible = true; unlockMouse();
  G.state = 'title'; show('hud', false); show('title', true); show('dead', false); show('pause', false); closeOverlays();
  placeForTitle(); setCreekVisible(true); U.uDark.value = 0;
  audio.setMood('title'); refreshTitle();
}
function startGame() {
  player.model.group.visible = true; lockMouse();
  audio.resume();
  if (audio.ctx) { audio.startAmbience(); audio.startMusic(); }
  Object.assign(G, { state: 'play', t: 0, hp: 100, hunger: HUNGER_MAX, hClock: HUNGER_STEP, eaten: 0, kinds: {}, lowSeen: 12, hurtT: 99, noHurt: true, senseCd: 0, senseT: 0, surfaces: 0, social: new Set(), maxDepth: 0, cause: null, wrongWhat: null, death: 0, dying: 0, wasLow: false });
  if (Q.get('hunger')) G.hunger = +Q.get('hunger');
  if (Q.get('t')) G.t = +Q.get('t');
  const spawn = new THREE.Vector3(-4, 0, 0); spawn.y = Math.max(world.bedY(spawn.x, spawn.z) + 0.6, -1.2);
  player.reset(spawn, Math.PI / 2);
  camTarget.copy(player.pos); camTarget.y += 0.07; $('vign').style.opacity = 0;
  cam.yaw = Math.PI / 2; cam.pitch = -0.34; cam.dist = 1.0;
  setCreekVisible(true); U.uDark.value = 0;
  show('title', false); show('dead', false); show('pause', false); show('hud', true); closeOverlays();
  $('hint').style.opacity = 1; clearTimeout(G.hintT); G.hintT = setTimeout(() => { $('hint').style.opacity = 0.0; }, 14000);
  audio.setMood('creek');
  ach.data.lives = (ach.data.lives || 0) + 1; ach.save();
  _w.hp = -1; drawHP(); drawHunger();
}
function pause(on) {
  if (on && G.state !== 'play') return;
  G.state = on ? 'paused' : 'play'; show('pause', on); keys.clear(); cam.drag = false; window.__touchReset && window.__touchReset();
  if (on) unlockMouse(); else lockMouse();
  if (audio.ctx) on ? audio.ctx.suspend() : audio.ctx.resume();
}
function die(cause, what) {
  if (G.state === 'dead') return;
  unlockMouse();
  G.state = 'dead'; G.cause = cause;
  show('hud', false); show('court', false);
  const T = { drowned: ['DROWNED', 'Your hunger ran out. Too weak to keep paddling, you sank to the bottom of the creek.'], hurt: ['OVERCOME', 'You were too badly hurt to keep swimming.'], banished: ['BANISHED', `Sacrificed to the shark for eating ${what ? what.article + ' ' + what.name : 'the wrong animal'}.`] }[cause];
  $('deadTitle').textContent = T[0]; $('deadWhy').textContent = T[1];
  const kinds = Object.entries(G.kinds).map(([k, n]) => `${n} ${SPECIES[k].name}${n > 1 ? (k === 'shrimp' ? '' : k === 'mayfly' || k === 'dragonfly' ? '' : 's') : ''}`).join(', ') || 'nothing';
  $('deadStats').innerHTML = `<span>Survived</span><b>${fmt(G.t)}</b><span>Eaten</span><b>${G.eaten}</b><span>Menu</span><b style="max-width:300px">${kinds}</b><span>Deepest dive</span><b>${G.maxDepth.toFixed(1)} m</b>`;
  if (G.t > (ach.data.best || 0)) { ach.data.best = Math.floor(G.t); ach.save(); }
  if (cause === 'drowned') ach.unlock('drowned');
  if (cause === 'banished') { ach.unlock('banished'); if (Object.keys(ach.data.wrong || {}).length >= 5) setTimeout(() => ach.unlock('disgrace'), 900); }
  setTimeout(() => { show('dead', true); $('fade').style.opacity = 0; }, cause === 'banished' ? 300 : 600);
  audio.setMood(cause === 'banished' ? 'trench' : 'hungry');
}

// ------------------------------------------------------------------ actions
// the electric sense in the bill picks the nearest living thing in front of it (food or not!)
function senseTarget() {
  const bs = player.biteSpheres(), tip = bs[0].c, back = bs[3].c;
  const fwd = tip.clone().sub(back).normalize();
  let best = null, bd = 0.2;
  // lock on to a specific hit sphere and follow it while it moves; food is preferred, so near-misses don't anger the King
  const consider = (h, get, food) => { const d = h.c.distanceTo(tip) - h.r; if (d > 0.2) return; const dir = h.c.clone().sub(back).normalize(); const dot = dir.dot(fwd); if (dot < 0.2 && d > 0.03) return; const score = d - (food ? 0.1 : 0) - dot * 0.03; if (score < bd) { bd = score; best = get; } };
  for (const c of critters.list) { if (!c.obj.visible || c.pos.distanceTo(tip) > c.len + 0.3) continue; c.hits().forEach((h, i) => consider(h, () => c.alive ? c.hits()[i].c : null, c.sp.food)); }
  for (const w of wilds) { if (!w.model.group.visible || w.pos.distanceTo(tip) > 0.6) continue; w.model.hitSpheres(hitsTmp).forEach((h, i) => consider(h, () => w.model.hitSpheres([])[i].c, false)); }
  return best;
}
function bite() {
  if (G.state !== 'play' || G.dying) return;
  if (player.startBite(senseTarget())) audio.biteSnap();
}
function sense() {
  if (G.senseCd > 0 || G.dying) return;
  G.senseCd = 6; G.senseT = 4; G.senseUses++; audio.sense();
  if (G.senseUses >= 10) ach.unlock('sense10');
}
function eat(c) {
  const sp = c.sp;
  critters.remove(c);
  const before = G.hunger;
  G.hunger = Math.min(HUNGER_MAX, G.hunger + sp.value);
  G.eaten++; G.kinds[c.id] = (G.kinds[c.id] || 0) + 1;
  player.model.chew = 1.4;
  audio.eat(c.id);
  popAt(`${sp.name} +${sp.value === 0.5 ? '½' : sp.value}`, c.pos, '#ffe39a');
  ach.unlock('first_bite');
  const larva = (G.kinds.caddis || 0) + (G.kinds.mayfly || 0) + (G.kinds.dragonfly || 0);
  if ((G.kinds.yabby || 0) >= 5) ach.unlock('yabby5');
  if (larva >= 20) ach.unlock('larva20');
  if ((G.kinds.worm || 0) >= 5) ach.unlock('worm5');
  if ((G.kinds.shrimp || 0) >= 10) ach.unlock('shrimp10');
  if (['caddis', 'mayfly', 'dragonfly', 'worm', 'shrimp', 'yabby'].every(k => G.kinds[k])) ach.unlock('gourmet');
  if (G.eaten >= 50) ach.unlock('eat50');
  if (G.hunger >= HUNGER_MAX && G.lowSeen < 9) ach.unlock('full');
  if (G.hunger >= 8 && G.wasLow) ach.unlock('comeback');
  if (before < 5 && G.hunger >= 5) audio.setMood('creek');
}
function wrongBite(target) {
  if (G.state !== 'play') return;
  G.state = 'ceremony'; G.wrongWhat = target;
  show('hud', false); keys.clear(); cam.drag = false;
  ach.data.wrong = ach.data.wrong || {}; ach.data.wrong[target.id] = 1; ach.save();
  unlockMouse(); window.__touchReset && window.__touchReset(); player.model.group.visible = true; cer.start(target, player);
}
function hurt(dmg, from) {
  if (G.dying || dmg <= 0) return;
  G.hp = Math.max(0, G.hp - dmg); G.hurtT = 0; G.noHurt = false;
  audio.hurt(); $('vign').style.opacity = 1; setTimeout(() => $('vign').style.opacity = G.hp < 30 ? 0.5 : 0, 250);
  if (from) popAt(`−${Math.round(dmg)}`, player.pos, '#ff8a70');
  if (G.hp <= 0) { G.dying = 1; G.dieCause = 'hurt'; }
}

// ------------------------------------------------------------------ per-frame game rules
const BITE = { checked: false };
const tmpV = new THREE.Vector3(), camFwd = new THREE.Vector3(), camRight = new THREE.Vector3();
const hitsTmp = [];
const predCd = new Map();
function play(dt) {
  G.t += dt;
  // --- hunger: 12 platypuses, one gone every 72 s
  G.hClock -= dt;
  if (G.hClock <= 0) { G.hClock += HUNGER_STEP; G.hunger = Math.max(0, G.hunger - 1); audio.growl(); }
  G.lowSeen = Math.min(G.lowSeen, G.hunger);
  if (G.hunger < 2) G.wasLow = true;
  if (G.hunger <= 0 && !G.dying) { G.dying = 1; G.dieCause = 'drowned'; }
  const mult = G.hunger < 2 ? 0.5 : G.hunger < 5 ? 0.8 : 1;            // not added together: 50% is the most
  if (G.hunger < 5) audio.setMood('hungry');
  if (G.hunger < 2) { G.beat -= dt; if (G.beat <= 0) { G.beat = 0.85; audio.heartbeat(1); } }
  // --- health
  G.hurtT += dt;
  if (G.hurtT > 6 && G.hunger >= 6 && G.hp < 100) G.hp = Math.min(100, G.hp + dt * 0.8);
  // --- move
  let f = 0, s = 0, u = 0, turn = 0, pitchIn = 0;
  if (!G.dying) {
    if (keys.has('KeyW')) f += 1; if (keys.has('KeyS')) f -= 1;
    if (keys.has('KeyA')) turn += 1; if (keys.has('KeyD')) turn -= 1;
    if (keys.has('Space')) u += 1; if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyC')) u -= 1;
    if (keys.has('ArrowLeft')) turn += 1; if (keys.has('ArrowRight')) turn -= 1;
    if (keys.has('ArrowUp')) pitchIn += 1; if (keys.has('ArrowDown')) pitchIn -= 1;
    f += TS.f; turn += TS.turn; if (TS.up) u += 1; if (TS.down) u -= 1;
    f = clamp(f, -1, 1); turn = clamp(turn, -1, 1);
  }
  cam.yaw += turn * dt * 1.6 * S.sens;
  cam.pitch = clamp(cam.pitch + pitchIn * dt * 1.4 * S.sens * (S.inv ? -1 : 1), -1.35, 1.2);
  if (pitchIn) cam.lastLook = performance.now();
  const swimPitch = clamp(cam.pitch * 0.75, -1.1, 1.0);   // swim a bit flatter than the view, so you don't nose into the bed
  camFwd.set(Math.sin(cam.yaw) * Math.cos(swimPitch), Math.sin(swimPitch), Math.cos(cam.yaw) * Math.cos(swimPitch));
  camRight.set(-Math.cos(cam.yaw), 0, Math.sin(cam.yaw));
  if (G.dying) { // sinking or limp
    player.vel.y -= dt * 0.3; f = s = u = 0;
  }
  const wasSurf = player.surfaced;
  const impact = player.update(dt, { f, s, u, slow: f < 0 }, camFwd, camRight, mult, audio);
  if (impact > 0.8 && !G.dying) hurt((impact - 0.8) * 28, true), audio.thud(1);
  else if (impact > 0.35) audio.thud(impact);
  if (player.surfaced && !wasSurf) { G.surfaces++; audio.surface(); if (G.surfaces >= 20) ach.unlock('surface20'); }
  if (!player.surfaced && wasSurf) audio.bubbles(5, 0.3, 0.06);
  const depth = Math.max(0, WATER_Y - player.pos.y);
  G.maxDepth = Math.max(G.maxDepth, depth);
  if (player.onBed && player.pos.y < -4.0) ach.unlock('deep');
  // --- bite resolution: whatever the bill tip touches during the snap
  if (player.biteClock >= 0.04 && (player.biteClock <= 0.22 || player.biteLast <= 0.22) && !player.biteDone) {
    const bs = player.biteSpheres();
    let hit = null;
    for (const b of bs) { const r = critters.biteTest(b.c, b.r); if (r && (!hit || r.dist < hit.dist)) hit = r; }
    // wild platypuses are animals too
    let wildHit = null;
    for (const w of wilds) { if (!w.model.group.visible) continue; if (w.pos.distanceTo(player.pos) > 0.8) continue; for (const h of w.model.hitSpheres(hitsTmp)) for (const b of bs) if (h.c.distanceTo(b.c) < h.r + b.r) wildHit = w; }
    if (wildHit) { player.biteDone = true; wrongBite({ id: 'platypus', name: 'platypus', article: 'a' }); return; }
    if (hit) {
      player.biteDone = true;
      if (hit.critter.sp.food) eat(hit.critter);
      else { audio.biteSnap(); wrongBite({ id: hit.critter.id, name: hit.critter.sp.name, article: hit.critter.sp.article || 'a' }); return; }
    } else {
      const tip = bs[0].c;
      if (player.biteClock > 0.17 && tip.y - world.bedY(tip.x, tip.z) < bs[0].r + 0.006) { player.biteDone = true; audio.gravel(); ach.unlock('gravel'); popAt('gravel', tip, '#cfc6b0'); }
    }
  }
  // --- predators: a Murray cod or eel will bite a platypus that blunders into its face; turtles snap
  for (const c of critters.list) {
    if (!(c.id === 'cod' || c.id === 'eel' || c.id === 'turtle') || !c.obj.visible) continue;
    if (c.pos.distanceTo(player.pos) > 1.2) continue;
    const head = c.hits()[0];
    let d = 1; for (const h of player.model.hitSpheres(hitsTmp)) d = Math.min(d, head.c.distanceTo(h.c) - head.r - h.r);
    const cd = predCd.get(c) || 0;
    if (d < 0.01 && performance.now() > cd && !G.dying) {
      predCd.set(c, performance.now() + 2500);
      hurt(c.id === 'cod' ? 14 : c.id === 'eel' ? 9 : 6, true);
      tmpV.subVectors(player.pos, c.pos).normalize(); player.vel.addScaledVector(tmpV, 0.8);
      c.fleeT = 2;
    }
  }
  // --- social
  for (const w of wilds) if (w.pos.distanceTo(player.pos) < 1) { G.social.add(w.i); if (G.social.size >= 6) ach.unlock('social'); }
  // --- timed achievements
  if (G.t > 300) ach.unlock('survive5');
  if (G.t > 900) ach.unlock('survive15');
  if (G.t > 300 && G.noHurt) ach.unlock('untouched');
  // --- dying
  if (G.dying) { G.dying += dt; if (G.dying > 2.6) die(G.dieCause); }
  // --- sense
  G.senseCd = Math.max(0, G.senseCd - dt); G.senseT = Math.max(0, G.senseT - dt);
}

// ------------------------------------------------------------------ camera
const camTarget = new THREE.Vector3(), CAM_DIR = new THREE.Vector3(), CAM_BACK = new THREE.Vector3(), CAM_P = new THREE.Vector3(), CAM_B = new THREE.Vector3();
let camYawSmooth = 0;
function updateCamera(dt) {
  if (G.camOverride) { const o = G.camOverride; camera.position.copy(o.pos); camera.lookAt(o.look); return; }
  if (G.state === 'title' || G.state === 'loading') {
    const t = performance.now() * 0.00008;
    camTarget.copy(player.pos);
    camera.position.set(player.pos.x + Math.sin(t) * 1.1, player.pos.y + 0.18 + Math.sin(t * 1.7) * 0.08, player.pos.z + Math.cos(t) * 1.1);
    camera.lookAt(player.pos.x, player.pos.y + 0.02, player.pos.z);
    return;
  }
  tmpV.copy(player.pos); tmpV.y += 0.07; camTarget.lerp(tmpV, 1 - Math.exp(-dt * 12));
  const dir = CAM_DIR.set(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
  const back = CAM_BACK.copy(dir).negate();
  // the desired spot first gets the surface/bed limits, then the obstacle ray decides how close we must come
  const want = CAM_P.copy(camTarget).addScaledVector(back, cam.dist);
  want.y = Math.min(want.y, WATER_Y - 0.035); want.y = Math.max(want.y, world.bedY(want.x, want.z) + 0.05);
  const toW = CAM_B.subVectors(want, camTarget), L = toW.length(); toW.divideScalar(L || 1);
  const block = world.rayBlock(camTarget, toW, L, 0.04);
  const d = Math.max(0.02, Math.min(L, block - 0.02));
  camera.position.copy(camTarget).addScaledVector(toW, d);
  player.model.group.visible = d > 0.12;            // squeezed right up behind: don't look through our own fur
  camera.lookAt(camTarget.x + dir.x * 0.5, camTarget.y + dir.y * 0.5, camTarget.z + dir.z * 0.5);
}

// ------------------------------------------------------------------ HUD per frame
const markPool = [];
function updateHUD() {
  if (G.state !== 'play') return;
  drawHP(); drawHunger();
  setTxt('clock', fmt(G.t)); setTxt('eaten', `${G.eaten} eaten`);
  setTxt('depthTxt', player.surfaced ? 'at the surface' : `${Math.max(0, -player.pos.y).toFixed(1)} m deep`);
  setTxt('senseCd', G.senseCd > 0 ? Math.ceil(G.senseCd) + 's' : 'ready');
  if (TOUCH) setTxt('tSense', G.senseCd > 0 ? Math.ceil(G.senseCd) + 's' : 'SENSE');
  // bill reticle: exactly where the bite lands
  const tip = player.model.billTip(tmpV).project(camera);
  const r = $('reticle');
  if (tip.z < 1) { r.style.display = 'block'; r.style.left = ((tip.x + 1) / 2 * innerWidth) + 'px'; r.style.top = ((1 - tip.y) / 2 * innerHeight) + 'px'; }
  else r.style.display = 'none';
  const bs = player.biteSpheres(); let near = false;
  for (const c of critters.list) { if (c.sp.food && c.obj.visible && c.pos.distanceTo(bs[0].c) < 0.2) { near = true; break; } }
  r.classList.toggle('near', near); $('biteTip').style.opacity = near ? 1 : 0; if (TOUCH) $('tBite').classList.toggle('ready', near);
  // electric sense marks
  const marks = $('marks'); let n = 0;
  if (G.senseT > 0) {
    const list = [];
    for (const c of critters.list) { if (!c.obj.visible) continue; const d = c.pos.distanceTo(player.pos); if (d < 5) list.push([d, c.pos, c.sp.food, c.sp.name]); }
    for (const w of wilds) { const d = w.pos.distanceTo(player.pos); if (d < 5) list.push([d, w.pos, false, 'platypus']); }
    list.sort((a, b) => a[0] - b[0]);
    for (const [d, pos, food, name] of list.slice(0, 22)) {
      const p = pos.clone().project(camera); if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) continue;
      let m = markPool[n]; if (!m) { m = document.createElement('div'); markPool.push(m); marks.appendChild(m); }
      m.className = 'mark ' + (food ? 'food' : 'bad'); m.innerHTML = `<i></i>${d < 2.5 ? name : ''}`;
      m.style.left = ((p.x + 1) / 2 * innerWidth) + 'px'; m.style.top = ((1 - p.y) / 2 * innerHeight) + 'px'; m.style.display = 'block'; m.style.opacity = Math.min(1, G.senseT);
      n++;
    }
  }
  for (let i = n; i < markPool.length; i++) markPool[i].style.display = 'none';
  if (G.hp < 30) $('vign').style.opacity = 0.5 * (0.6 + 0.4 * Math.sin(performance.now() * 0.006)); else if (G.hurtT > 0.4) $('vign').style.opacity = 0;
}

// ------------------------------------------------------------------ debug: hit boxes
const dbg = Q.has('hitbox') ? { pool: [], mat: new THREE.MeshBasicMaterial({ color: 0x00ff88, wireframe: true }), bite: new THREE.MeshBasicMaterial({ color: 0xff2222, wireframe: true }) } : null;
function drawHitboxes() {
  if (!dbg) return; let i = 0;
  const put = (c, r, m) => { let s = dbg.pool[i]; if (!s) { s = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), dbg.mat); scene.add(s); dbg.pool.push(s); } s.material = m; s.position.copy(c); s.scale.setScalar(r); s.visible = true; i++; };
  for (const c of critters.list) { if (!c.obj.visible || c.pos.distanceTo(player.pos) > 3) continue; for (const h of c.hits()) put(h.c, h.r, dbg.mat); }
  for (const w of wilds) { if (w.pos.distanceTo(player.pos) > 3) continue; for (const h of w.model.hitSpheres(hitsTmp)) put(h.c, h.r, dbg.mat); }
  for (const b of player.biteSpheres()) put(b.c, b.r, dbg.bite);
  for (; i < dbg.pool.length; i++) dbg.pool[i].visible = false;
}

// ------------------------------------------------------------------ main loop
let last = performance.now(), fpsAcc = 0, fpsN = 0;
const fpsEl = Q.has('fps') ? Object.assign(document.body.appendChild(document.createElement('div')), { style: 'position:fixed;right:8px;bottom:40px;z-index:99;font:12px monospace;color:#0f0' }) : null;
function frame(dt) {
  U.uTime.value += dt;
  if (G.state === 'play' || G.state === 'title') {          // creatures move first, so bites test where they are drawn
    critters.update(dt, player);
    for (const w of wilds) w.update(dt, player, wilds, camera.position);
  }
  if (G.state === 'play') play(dt);
  if (G.state === 'title') { player.model.animate(dt, { stroke: 0.35, eyes: 0, look: Math.sin(performance.now() * 0.001) * 0.2 }); }
  if (G.state === 'ceremony') cer.update(dt, camera);
  else updateCamera(dt);
  // water colour darkens with depth; the trench is near black
  const cd = Math.max(0, WATER_Y - camera.position.y);
  fogCol.copy(FOG_TOP).lerp(FOG_DEEP, clamp(cd / 7, 0, 1)).lerp(FOG_DARK, U.uDark.value);
  scene.fog.density = 0.1 + U.uDark.value * 0.06;
  world.update(dt, camera, fogCol, scene.fog.density);
  // sun + its shadow box follow the action
  const tgt = (G.state === 'ceremony' && cer.sunTarget) ? cer.sunTarget : player.pos;
  sun.target.position.copy(tgt); sun.position.copy(tgt).addScaledVector(U.uSunDir.value, 18);
  sun.intensity = 2.7 * (1 - U.uDark.value * 0.8); hemi.intensity = 1.15 * (1 - U.uDark.value * 0.7);
  // sound
  if (audio.ctx) {
    audio.setUnder(G.state === 'play' ? !player.surfaced : true, cd, dt);
    audio.musicTick();
  }
  updateHUD(); drawHitboxes();
  // render (macro depth of field focused on the platypus)
  const focus = G.camOverride ? camera.position.distanceTo(G.camOverride.look) : G.state === 'ceremony' ? (cer.phase === 'shark' ? 1.2 : 1.6) : camera.position.distanceTo(player.pos);
  post.render(scene, camera, dt, focus, { dof: S.q !== 'low', blur: 6, vignette: 0.42, grain: 0.03 });
}
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (G.state !== 'paused') frame(dt);
  if (fpsEl) { fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fpsEl.textContent = Math.round(fpsN / fpsAcc) + ' fps'; fpsAcc = 0; fpsN = 0; } }
  requestAnimationFrame(loop);
}
window.PIW.step = (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) frame(dt); };
window.PIW.start = startGame; window.PIW.wrongBite = wrongBite; window.PIW.eat = eat; window.PIW.hurt = hurt;
window.PIW.keys = keys; window.PIW.cam = cam; window.PIW.bite = bite;

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); post.setSize();
});

// ------------------------------------------------------------------ menus
const click = (id, fn) => $(id).addEventListener('click', () => { if (G.state !== 'paused') { audio.resume(); audio.init().then(() => audio.click()).catch(() => { }); } fn(); });
click('bPlay', () => startGame());
click('bHelp', () => show('help', true)); click('bHelp2', () => show('help', true)); click('bHelpDone', () => show('help', false));
click('bAch', () => { drawAch(); show('achScr', true); }); click('bAch2', () => { drawAch(); show('achScr', true); }); click('bAchDone', () => show('achScr', false));
click('bSet', () => openSettings()); click('bSet2', () => openSettings()); click('bSetDone', () => { show('settings', false); });
click('bResume', () => pause(false));
click('bQuit', () => { pause(false); toTitle(); });
click('bAgain', () => startGame());
click('bTitle', () => toTitle());
function openSettings() {
  $('sQ').value = S.q; $('sMaster').value = S.master; $('sMusic').value = S.music; $('sSfx').value = S.sfx; $('sSens').value = S.sens; $('sInv').checked = S.inv; $('sUi').value = S.ui;
  show('settings', true);
}
$('sQ').onchange = e => { S.q = e.target.value; saveSettings(); if (confirm('Graphics quality changes after a restart. Restart now?')) location.reload(); };
$('sMaster').oninput = e => { S.master = +e.target.value; audio.setVol('master', S.master); saveSettings(); };
$('sMusic').oninput = e => { S.music = +e.target.value; audio.setVol('music', S.music); saveSettings(); };
$('sSfx').oninput = e => { S.sfx = +e.target.value; audio.setVol('sfx', S.sfx); saveSettings(); };
$('sSens').oninput = e => { S.sens = +e.target.value; saveSettings(); };
$('sInv').onchange = e => { S.inv = e.target.checked; saveSettings(); };
$('sUi').oninput = e => { S.ui = +e.target.value; document.documentElement.style.setProperty('--ui', S.ui); saveSettings(); };

boot();
