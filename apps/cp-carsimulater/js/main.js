// Boot: renderer, input (keyboard, mouse, multi-touch on-screen controls), resize, adaptive resolution, loop.
import * as THREE from '../three/three.module.js';
import { preloadTextures } from './textures.js';
import { HUD, HAS_TOUCH } from './hud.js';
import { AudioSystem } from './audio.js';
import { Game } from './game.js';
import { Bloom } from './bloom.js';

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const loading = document.getElementById('loading');

const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const maxDpr = Math.min(window.devicePixelRatio || 1, 2);
let pixelRatio = HAS_TOUCH ? Math.min(maxDpr, 1.5) : maxDpr;

const hud = new HUD(hudCanvas);
const bloom = new Bloom(renderer);
const audio = new AudioSystem(false);

// ---------------- input ----------------
const ARROW_REPEAT = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const input = {
  held: new Set(), presses: [], actions: [], drag: { x: 0, y: 0 }, mouseHeld: false,
  pointers: new Map(),    // pointerId -> { ctl, x, y, lastX, lastY }
};
const HOLD_KEY = { horn: 'KeyH', back: 'KeyB', hand: 'Space' };
const TAP_KEY = { engine: 'KeyI', sigL: 'KeyQ', sigR: 'KeyE', hazard: 'KeyT', lights: 'KeyL', cam: 'KeyC', radio: 'KeyR', gearbox: 'KeyM', up: 'KeyX', down: 'KeyZ', siren: 'KeyK', pause: 'Escape' };

function unlockAudio() { audio.start(); }

window.addEventListener('keydown', e => {
  unlockAudio();
  if (e.metaKey) return;   // ⌘-shortcuts go to the system, as on the Mac
  const k = e.code;
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
  if (!e.repeat || ARROW_REPEAT.has(k)) input.presses.push(k);
  input.held.add(k);
});
window.addEventListener('keyup', e => { input.held.delete(e.code); });
window.addEventListener('blur', () => { input.held.clear(); input.pointers.clear(); hud.active.clear(); });

function localXY(e) { const r = hudCanvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

hudCanvas.addEventListener('pointerdown', e => {
  e.preventDefault();
  unlockAudio();
  if (e.pointerType === 'touch' && !hud.touchUI) hud.touchUI = true;
  try { hudCanvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  const [x, y] = localXY(e);
  const b = hud.hit(x, y);
  const p = { ctl: null, x, y, lastX: x, lastY: y };
  if (b) {
    if (b.id === 'steer' || b.id === 'gas' || b.id === 'brake' || b.hold) {
      p.ctl = b.id;
      if (HOLD_KEY[b.id]) input.held.add(HOLD_KEY[b.id]);
    } else if (TAP_KEY[b.id]) { input.presses.push(TAP_KEY[b.id]); p.ctl = 'tap:' + b.id; }
    else if (b.id === 'seekbar') { input.actions.push({ id: 'seekbar', u: (x - b.x) / b.w }); p.ctl = 'seek'; p.bar = b; }
    else { input.actions.push(b); p.ctl = 'tap:' + b.id; }
    if (p.ctl) hud.active.add(p.ctl.replace('tap:', ''));
  } else {
    p.ctl = 'look';
    if (e.pointerType === 'mouse') input.mouseHeld = true;
  }
  input.pointers.set(e.pointerId, p);
  updateSteer();
});
hudCanvas.addEventListener('pointermove', e => {
  const p = input.pointers.get(e.pointerId);
  if (!p) return;
  e.preventDefault();
  const [x, y] = localXY(e);
  if (p.ctl === 'look') { input.drag.x += x - p.lastX; input.drag.y += y - p.lastY; }
  if (p.ctl === 'seek') input.actions.push({ id: 'seekbar', u: (x - p.bar.x) / p.bar.w });
  p.lastX = x; p.lastY = y; p.x = x; p.y = y;
  updateSteer();
});
function endPointer(e) {
  const p = input.pointers.get(e.pointerId);
  if (!p) return;
  input.pointers.delete(e.pointerId);
  if (p.ctl === 'look' && e.pointerType === 'mouse') input.mouseHeld = false;
  if (HOLD_KEY[p.ctl] && ![...input.pointers.values()].some(q => q.ctl === p.ctl)) input.held.delete(HOLD_KEY[p.ctl]);
  if (p.ctl) {
    const id = p.ctl.replace('tap:', '');
    if (![...input.pointers.values()].some(q => q.ctl === p.ctl)) hud.active.delete(id);
  }
  updateSteer();
}
hudCanvas.addEventListener('pointerup', endPointer);
hudCanvas.addEventListener('pointercancel', endPointer);
hudCanvas.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

let touchSteer = null, touchGas = 0, touchBrake = 0;
function updateSteer() {
  touchSteer = null; touchGas = 0; touchBrake = 0;
  let lookTouches = 0;
  for (const p of input.pointers.values()) {
    if (p.ctl === 'steer' && hud.wheel) {
      const dx = p.x - hud.wheel.x;
      const v = Math.max(-1, Math.min(1, dx / (hud.wheel.r * 0.85)));
      touchSteer = Math.abs(v) < 0.06 ? 0 : v;
    }
    if (p.ctl === 'gas') touchGas = 1;
    if (p.ctl === 'brake') touchBrake = 1;
    if (p.ctl === 'look') lookTouches++;
  }
  // a finger resting on the look area keeps the view where it was dragged
  input.touchLook = lookTouches > 0;
}

function takeFrame() {
  const held = input.held, presses = input.presses;
  const f = {
    presses, held: new Set(held), actions: input.actions,
    drag: { ...input.drag }, mouseHeld: input.mouseHeld || input.touchLook,
    steer: touchSteer, throttle: touchGas, brake: touchBrake,
    pressed: (...ks) => ks.some(k => presses.includes(k)),
    down: (...ks) => ks.some(k => held.has(k)),
  };
  input.presses = []; input.actions = []; input.drag = { x: 0, y: 0 };
  return f;
}

// ---------------- sizing ----------------
let W = 0, H = 0;
function resize() {
  W = Math.max(320, window.innerWidth); H = Math.max(240, window.innerHeight);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(W, H, false);
  bloom.setSize(Math.round(W * pixelRatio), Math.round(H * pixelRatio));
  glCanvas.style.width = W + 'px'; glCanvas.style.height = H + 'px';
  hud.resize(W, H, maxDpr);
  if (game) { game.camera.aspect = W / H; game.camera.updateProjectionMatrix(); }
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));

// ---------------- boot ----------------
let game = null;
let last = performance.now();
let perfAcc = 0, perfFrames = 0, perfCheck = 0;

function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000;
  last = now;
  if (!(dt > 0)) dt = 1 / 60;
  const rawDt = dt;
  dt = Math.min(dt, 0.05);
  const f = takeFrame();
  hud.steerVis = touchSteer ?? (f.down('KeyA', 'ArrowLeft') ? -1 : f.down('KeyD', 'ArrowRight') ? 1 : 0) * (game && game.mode === 'drive' ? 1 : 0);
  game.frame(dt, f);
  // Mac camera: bloom 0.8 / threshold 0.7 at night, else 0.25 / 1.2
  bloom.intensity = game.tod === 2 ? 0.8 : 0.25; bloom.threshold = game.tod === 2 ? 0.7 : 1.2;
  bloom.render(game.scene, game.camera);
  hud.draw(dt);
  // adaptive resolution: drop the 3D pixel ratio if frames run long
  perfAcc += rawDt; perfFrames++; perfCheck += rawDt;
  if (perfCheck > 2.5) {
    const avg = perfAcc / perfFrames;
    if (avg > 1 / 42 && pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.25); resize(); }
    else if (avg < 1 / 58 && pixelRatio < maxDpr && !HAS_TOUCH) { pixelRatio = Math.min(maxDpr, pixelRatio + 0.25); resize(); }
    perfAcc = 0; perfFrames = 0; perfCheck = 0;
  }
}

function boot() {
  preloadTextures(renderer);
  resize();
  game = new Game(renderer, hud, audio);
  window.__game = game;
  resize();
  // compile shaders up front so the first frames don't hitch
  try { renderer.compile(game.scene, game.camera); } catch (e) { /* optional */ }
  loading.style.display = 'none';
  last = performance.now();
  requestAnimationFrame(loop);
}

document.addEventListener('visibilitychange', () => { audio.suspend(document.hidden); });
// let the loading text paint first
requestAnimationFrame(() => setTimeout(boot, 30));
