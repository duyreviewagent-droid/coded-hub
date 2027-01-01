// Bootstrap: renderer, input (keyboard, mouse, touch joystick/aim/action) and the frame loop.
import * as THREE from '../three/three.module.js';
import { AudioSystem } from './audio.js';
import { HUD } from './hud.js';
import { Game, SaveData } from './game.js';

const params = new URLSearchParams(location.search);
const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const loading = document.getElementById('loading');

/** Keyboard/mouse/touch state, collected between frames. */
class Input {
  constructor() {
    this.held = new Set(); this.presses = [];
    this.actionHeld = false; this.downs = 0; this.ups = 0; this.sources = new Set();
    this.mouse = { x: -1, y: -1 };
    this.stick = { x: 0, y: 0 };
  }
  press(src) { this.sources.add(src); if (!this.actionHeld) { this.actionHeld = true; this.downs += 1; } }
  release(src) { this.sources.delete(src); if (this.actionHeld && this.sources.size === 0) { this.actionHeld = false; this.ups += 1; } }
  frame() {
    const f = { presses: this.presses, held: new Set(this.held), actionHeld: this.actionHeld, actionDown: this.downs > 0, actionUp: this.ups > 0,
      mouse: { ...this.mouse }, stick: { ...this.stick } };
    this.presses = []; this.downs = 0; this.ups = 0;
    return f;
  }
  clear() { this.held.clear(); this.presses = []; this.sources.clear(); if (this.actionHeld) { this.actionHeld = false; this.ups += 1; } this.stick = { x: 0, y: 0 }; }
}

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const audio = new AudioSystem(params.has('mute'));
  const hud = new HUD(hudCanvas);
  const game = new Game(audio, hud);
  if (params.has('autoplay')) game.autoplay = true;
  if (params.has('nosave')) SaveData.disabled = true;
  game.touchMode = (navigator.maxTouchPoints || 0) > 0 && !window.matchMedia('(pointer: fine)').matches;
  window.__game = game;

  // image-based lighting from the generated sky
  const pmrem = new THREE.PMREMGenerator(renderer);
  game.scene.environment = pmrem.fromEquirectangular(game.skyTex).texture;
  game.scene.environmentIntensity = 0.55;
  pmrem.dispose();

  const input = new Input();
  let W = 1, H = 1, dpr = 1;
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    glCanvas.style.width = W + 'px'; glCanvas.style.height = H + 'px';
    hudCanvas.width = Math.round(W * dpr); hudCanvas.height = Math.round(H * dpr);
    hudCanvas.style.width = W + 'px'; hudCanvas.style.height = H + 'px';
    game.resize(W, H);
  }
  window.addEventListener('resize', resize);
  resize();

  // keyboard
  const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey) return;
    audio.unlock();
    game.touchMode = false;
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!e.repeat) input.presses.push(e.code);
    input.held.add(e.code);
    if (e.code === 'Space' && !e.repeat) input.press('space');
  });
  window.addEventListener('keyup', (e) => {
    input.held.delete(e.code);
    if (e.code === 'Space') input.release('space');
  });
  window.addEventListener('blur', () => input.clear());

  // pointers: buttons first, then joystick (touch, bottom-left), the action button, or aim + action
  const AIM_LIFT = 56; // touch aim sits a little above the finger so the reticle stays visible
  const ptrs = new Map(); // pointerId -> role
  function pos(e) { const r = hudCanvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  hudCanvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    const touch = e.pointerType !== 'mouse';
    game.touchMode = touch;
    const p = pos(e);
    const btn = hud.hit(p.x, p.y);
    if (btn) {
      if (btn === 'help' && hud.helpVisible) hud.toggleHelp();
      else game.command(btn);
      ptrs.set(e.pointerId, 'button');
      return;
    }
    try { hudCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const st = { playing: !game.demo && !game.paused && game.phase !== 'matchOver' };
    if (touch && st.playing) {
      const a = hud.actionButton();
      if (Math.hypot(p.x - a.x, p.y - a.y) < a.r + 14) {
        ptrs.set(e.pointerId, 'action'); hud.actionPressed = true; input.press(e.pointerId); return;
      }
      if (hud.inStickZone(p.x, p.y) && ![...ptrs.values()].includes('stick')) {
        ptrs.set(e.pointerId, 'stick');
        hud.stick = { bx: p.x, by: p.y, kx: p.x, ky: p.y };
        input.stick = { x: 0, y: 0 };
        return;
      }
    }
    ptrs.set(e.pointerId, 'aim');
    input.mouse = { x: p.x, y: touch ? Math.max(0, p.y - AIM_LIFT) : p.y };
    input.press(e.pointerId);
  });
  hudCanvas.addEventListener('pointermove', (e) => {
    const p = pos(e);
    const role = ptrs.get(e.pointerId);
    if (e.pointerType === 'mouse' && (!role || role === 'aim')) { input.mouse = { x: p.x, y: p.y }; return; }
    if (role === 'stick' && hud.stick) {
      const R = 66, s = hud.stick;
      let dx = p.x - s.bx, dy = p.y - s.by;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      s.kx = s.bx + dx; s.ky = s.by + dy;
      input.stick = { x: dx / R, y: dy / R };
    } else if (role === 'aim') {
      input.mouse = { x: p.x, y: Math.max(0, p.y - AIM_LIFT) };
    }
  });
  function up(e) {
    const role = ptrs.get(e.pointerId);
    ptrs.delete(e.pointerId);
    if (role === 'stick') { hud.stick = null; input.stick = { x: 0, y: 0 }; }
    else if (role === 'action') { hud.actionPressed = false; input.release(e.pointerId); }
    else if (role === 'aim') input.release(e.pointerId);
  }
  hudCanvas.addEventListener('pointerup', up);
  hudCanvas.addEventListener('pointercancel', up);
  hudCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  window.addEventListener('pagehide', () => game.saveNow());
  document.addEventListener('visibilitychange', () => { if (document.hidden) { game.saveNow(); input.clear(); } });

  loading.style.display = 'none';
  let last = performance.now();
  const hctx = hudCanvas.getContext('2d');
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    game.step(dt, input.frame());
    renderer.render(game.scene, game.camera);
    hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    hud.draw(game.hudState(), game.simTime, W, H);
  }
  requestAnimationFrame(frame);
}

// let the loading text paint before the procedural textures are generated
requestAnimationFrame(() => setTimeout(() => {
  try { start(); } catch (e) { loading.textContent = 'Could not start: ' + e.message; throw e; }
}, 30));
