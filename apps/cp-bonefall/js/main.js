// Boot: renderer, HUD canvas, keyboard / mouse / touch input, main loop.
import * as THREE from 'three';
import { HUD } from './hud.js';
import { Game } from './game.js';
import { AudioSystem } from './audio.js';

const q = new URLSearchParams(location.search);
// SceneKit-style fog: ((d - start) / (end - start)) ^ 1.3 instead of three's smoothstep
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
  'float fogFactor = pow( clamp( ( vFogDepth - fogNear ) / ( fogFar - fogNear ), 0.0, 1.0 ), 1.3 );');
const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const isTouchDevice = (navigator.maxTouchPoints || 0) > 0 && (matchMedia('(pointer: coarse)').matches || /iPad|iPhone/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const lowPower = isTouchDevice || q.has('low');
const MAX_PR = Math.min(window.devicePixelRatio || 1, 2);
let pixelRatio = lowPower ? Math.min(MAX_PR, 1.5) : MAX_PR;

const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(pixelRatio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// ACES, then the Mac camera's colour grade (saturation 1.08, contrast 0.12), all in the output shader: no extra pass
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    vec3 c = ACESFilmicToneMapping( color );
    float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    c = max( mix( vec3( l ), c, 1.08 ), 0.0 );
    vec3 g = pow( c, vec3( 1.0 / 2.2 ) );
    g = clamp( ( g - 0.5 ) * 1.12 + 0.5, 0.0, 1.0 );
    return pow( g, vec3( 2.2 ) );
  }`);
renderer.toneMapping = THREE.CustomToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const hud = new HUD(hudCanvas);
hud.touch = isTouchDevice || q.has('touch');
const audio = new AudioSystem();
const opts = { lowPower, audio, autoplay: q.has('autoplay'), noSave: q.has('nosave') };
if (q.has('map')) { opts.map = +q.get('map'); opts.h = +(q.get('h') || 0); }
const game = new Game(renderer, hud, opts);
if (q.has('money')) game.save.money = +q.get('money');
window.__bf = game;

// ------------------------------------------------------------------ input

const KEYMAP = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Space: 'space',
  ShiftLeft: 'shift', ShiftRight: 'shift', KeyF: 'f', KeyC: 'c', KeyM: 'm', Escape: 'esc', Enter: 'enter', NumpadEnter: 'enter',
  Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4', Digit5: '5', Digit6: '6', Digit7: '7', Numpad1: '1', Numpad2: '2', Numpad3: '3', Numpad4: '4', Numpad5: '5', Numpad6: '6', Numpad7: '7' };
const keysHeld = new Set();
let presses = [];
let clicks = [];
let mouse = [-1, -1];
let mouseHeld = false;
let drag = [0, 0];
let scroll = 0;
const pointers = new Map();     // id -> { kind: 'control'|'empty', ctl, x, y, startX, startY }
const ctlHeld = new Map();      // control id -> count
let stick = null;               // [x, y] in -1..1 while the stick is held
let pinchDist = 0;

function unlockAudio() { audio.unlock(); }

addEventListener('keydown', (e) => {
  unlockAudio();
  if (e.metaKey || e.ctrlKey) return;
  const k = KEYMAP[e.code];
  if (!k) return;
  e.preventDefault();
  if (!e.repeat || ['up', 'down', 'left', 'right'].includes(k)) presses.push(k);
  keysHeld.add(k);
});
addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keysHeld.delete(k); });
addEventListener('blur', () => { keysHeld.clear(); ctlHeld.clear(); pointers.clear(); mouseHeld = false; stick = null; });

const TAP_KEYS = { jump: 'space', back: 'esc', cam: 'c', giveup: 'esc', wriggle: 'space', finish: 'enter', again: 'space', toshop: 'enter', music: 'm', title: 'esc' };
const HOLD_KEYS = { left: 'a', right: 'd', run: 'w', starfish: 'space', tuck: 'shift', fast: 'f' };

function cssPos(e) { const r = hudCanvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

function stickVec(ct, vx, vy) {
  let dx = (vx - ct.x) / (ct.r * 0.75), dy = (vy - ct.y) / (ct.r * 0.75);
  const l = Math.hypot(dx, dy);
  if (l > 1) { dx /= l; dy /= l; }
  return [dx, dy];
}

hudCanvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockAudio();
  const touchLike = e.pointerType === 'touch' || e.pointerType === 'pen';
  if (touchLike && !hud.touch) hud.touch = true;
  const [cx, cy] = cssPos(e);
  const [vx, vy] = hud.toV(cx, cy);
  try { hudCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  const ct = hud.controlAt(vx, vy);
  if (ct) {
    pointers.set(e.pointerId, { kind: 'control', ctl: ct, x: cx, y: cy });
    ctlHeld.set(ct.id, (ctlHeld.get(ct.id) || 0) + 1);
    if (ct.kind === 'stick') stick = stickVec(ct, vx, vy);
    if (TAP_KEYS[ct.id]) presses.push(TAP_KEYS[ct.id]);
    if (ct.kind === 'slot') presses.push(String(+ct.id.slice(5) + 1));
    return;
  }
  if (!touchLike && e.button !== 0 && e.button !== 2) return;
  pointers.set(e.pointerId, { kind: 'empty', x: cx, y: cy, button: e.button });
  const empties = [...pointers.values()].filter((p) => p.kind === 'empty');
  if (empties.length === 2) pinchDist = Math.hypot(empties[0].x - empties[1].x, empties[0].y - empties[1].y);
  if (e.button === 0 || touchLike) { if (empties.length === 1) clicks.push([vx, vy]); mouseHeld = true; }
  mouse = [vx, vy];
});
hudCanvas.addEventListener('pointermove', (e) => {
  const [cx, cy] = cssPos(e);
  const [vx, vy] = hud.toV(cx, cy);
  const p = pointers.get(e.pointerId);
  if (e.pointerType === 'mouse') mouse = [vx, vy];
  if (!p) return;
  e.preventDefault();
  if (p.kind === 'control') {
    if (p.ctl.kind === 'stick') stick = stickVec(p.ctl, vx, vy);
    p.x = cx; p.y = cy;
    return;
  }
  const empties = [...pointers.entries()].filter(([, q2]) => q2.kind === 'empty');
  if (empties.length >= 2) {
    p.x = cx; p.y = cy;
    const a = empties[0][1], b = empties[1][1];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist > 0) scroll += (d - pinchDist) * 0.06;
    pinchDist = d;
    return;
  }
  const k = e.pointerType === 'touch' ? 1.4 : 1;
  drag[0] += (cx - p.x) * k; drag[1] += (cy - p.y) * k;
  p.x = cx; p.y = cy;
  mouse = [vx, vy];
});
function release(e) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  if (p.kind === 'control') {
    const n = (ctlHeld.get(p.ctl.id) || 1) - 1;
    if (n <= 0) ctlHeld.delete(p.ctl.id); else ctlHeld.set(p.ctl.id, n);
    if (p.ctl.kind === 'stick') stick = null;
  } else {
    if (![...pointers.values()].some((q2) => q2.kind === 'empty')) mouseHeld = false;
    pinchDist = 0;
  }
}
hudCanvas.addEventListener('pointerup', release);
hudCanvas.addEventListener('pointercancel', release);
hudCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
hudCanvas.addEventListener('wheel', (e) => { e.preventDefault(); scroll += -e.deltaY * (e.deltaMode === 0 ? 0.1 : 1); }, { passive: false });
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());

function makeFrame() {
  const held = new Set(keysHeld);
  for (const id of ctlHeld.keys()) {
    if (HOLD_KEYS[id]) held.add(HOLD_KEYS[id]);
    if (id === 'slot:6') held.add('7');
  }
  if (stick) {
    if (stick[1] < -0.35) held.add('w');
    if (stick[1] > 0.35) held.add('s');
    if (stick[0] < -0.35) held.add('a');
    if (stick[0] > 0.35) held.add('d');
  }
  const pr = new Set(presses);
  const f = {
    held, presses: pr, clicks, mouse: mouse.slice(), mouseHeld, drag, scroll,
    down: (...ks) => ks.some((k) => held.has(k)),
    pressed: (...ks) => ks.some((k) => pr.has(k)),
  };
  presses = []; clicks = []; drag = [0, 0]; scroll = 0;
  return f;
}

// ------------------------------------------------------------------ layout and loop

let viewW = 0, viewH = 0;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (w === viewW && h === viewH) return;
  viewW = w; viewH = h;
  renderer.setSize(w, h, false);
  glCanvas.style.width = w + 'px'; glCanvas.style.height = h + 'px';
  hud.resize(w, h, MAX_PR);
  game.camera.aspect = w / h;
  game.camera.updateProjectionMatrix();
  game.viewW = w; game.viewH = h;
}
addEventListener('resize', resize);
resize();

const project = (wp) => game.screenPoint(wp);
const heldIds = new Set();
let last = performance.now();
let slowFrames = 0, frameCount = 0;
document.getElementById('loading')?.remove();

function frame(now) {
  requestAnimationFrame(frame);
  resize();
  const raw = (now - last) / 1000;
  last = now;
  const dt = Math.min(0.05, Math.max(0.001, raw));
  const f = makeFrame();
  game.step(dt, f);
  heldIds.clear();
  for (const id of ctlHeld.keys()) heldIds.add(id);
  hud.draw(game.hudState(), dt, project, heldIds, stick);
  const fovRad = game.camera.fov * Math.PI / 180;
  game.particles.setScale(viewH * pixelRatio / (2 * Math.tan(fovRad / 2)));
  if (game.world.weather) game.world.weather.setScale(viewH * pixelRatio / (2 * Math.tan(fovRad / 2)));
  renderer.render(game.scene, game.camera);
  // adaptive resolution: drop the pixel ratio if the device can't keep up
  frameCount++;
  if (frameCount > 120) {
    if (raw > 0.026) slowFrames++; else slowFrames = Math.max(0, slowFrames - 0.5);
    if (slowFrames > 90 && pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio - 0.25);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(viewW, viewH, false);
      slowFrames = 0;
    }
  }
}
requestAnimationFrame(frame);

const saveOnHide = () => game.saveNow();
addEventListener('pagehide', saveOnHide);
document.addEventListener('visibilitychange', () => { if (document.hidden) { saveOnHide(); keysHeld.clear(); } });
