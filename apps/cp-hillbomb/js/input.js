// Keyboard + pointer/touch input. Keys are tracked by name; the HUD's on-screen buttons inject the same names.

const KEYMAP = {
  KeyA: 'a', KeyD: 'd', KeyW: 'w', KeyS: 's', KeyR: 'r', KeyP: 'p', KeyM: 'm',
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  Space: 'space', Enter: 'enter', NumpadEnter: 'enter', Escape: 'esc',
};

export class Input {
  constructor(el, hud) {
    this.el = el; this.hud = hud;
    this.held = new Set();
    this.presses = [];
    // on-screen controls show on a touch screen; typing on a real keyboard switches to the Mac's key hints
    this.touchMode = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && 'ontouchend' in document);
    this.steerTouch = null;          // { id, ox, oy, x, y }
    this.btnHeld = new Map();        // pointerId -> key name held by an on-screen button
    this.swipe = new Map();
    this.onFirstGesture = null;
    this.phase = 'title';

    window.addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey) return;
      const k = KEYMAP[e.code];
      this.gesture();
      if (e.isTrusted && k) this.touchMode = false;
      if (!k) return;
      e.preventDefault();
      const arrow = k === 'left' || k === 'right' || k === 'up' || k === 'down';
      if (!e.repeat || arrow) this.presses.push(k);
      this.held.add(k);
    });
    window.addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) this.held.delete(k); });
    window.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });

    const opts = { passive: false };
    el.addEventListener('pointerdown', e => this.down(e), opts);
    el.addEventListener('pointermove', e => this.move(e), opts);
    el.addEventListener('pointerup', e => this.up(e), opts);
    el.addEventListener('pointercancel', e => this.up(e), opts);
    el.addEventListener('contextmenu', e => e.preventDefault());
    for (const t of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange']) {
      el.addEventListener(t, e => { e.preventDefault(); if (t === 'touchstart') this.touchMode = true; }, opts);
    }
  }

  gesture() { if (this.onFirstGesture) this.onFirstGesture(); }

  down(e) {
    e.preventDefault();
    this.gesture();
    if (e.pointerType === 'touch' || e.pointerType === 'pen') this.touchMode = true;
    try { this.el.setPointerCapture(e.pointerId); } catch (err) {}
    const x = e.clientX, y = e.clientY;
    const hit = this.hud.hitTest(x, y);
    if (hit) {
      if (hit.hold) { this.btnHeld.set(e.pointerId, hit.key); this.held.add(hit.key); }
      this.presses.push(hit.key);
      if (hit.key === 'space' || hit.hold) return;
      return;
    }
    if (this.phase === 'run' && this.touchMode) {
      if (x < window.innerWidth * 0.5) { this.steerTouch = { id: e.pointerId, ox: x, oy: y, x, y }; return; }
      // anywhere else on the right half: jump
      this.presses.push('space');
      return;
    }
    if (this.phase === 'title') { this.presses.push('click'); return; }
    if (this.phase === 'shop' || this.phase === 'over') this.swipe.set(e.pointerId, { x, y, t: performance.now() });
  }
  move(e) {
    const st = this.steerTouch;
    if (st && st.id === e.pointerId) { st.x = e.clientX; st.y = e.clientY; }
  }
  up(e) {
    const st = this.steerTouch;
    if (st && st.id === e.pointerId) this.steerTouch = null;
    const k = this.btnHeld.get(e.pointerId);
    if (k) { this.btnHeld.delete(e.pointerId); if (![...this.btnHeld.values()].includes(k)) this.held.delete(k); }
    const sw = this.swipe.get(e.pointerId);
    if (sw) {
      this.swipe.delete(e.pointerId);
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if (this.phase === 'shop' && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && performance.now() - sw.t < 700) this.presses.push(dx < 0 ? 'right' : 'left');
    }
  }

  /** Analog steering from the touch stick, -1..1. */
  touchSteer() {
    const st = this.steerTouch;
    if (!st) return 0;
    const d = st.x - st.ox;
    const v = Math.max(-1, Math.min(1, d / 60));
    return Math.abs(v) < 0.08 ? 0 : v;
  }

  frame() {
    const f = { presses: this.presses, held: new Set(this.held) };
    this.presses = [];
    f.pressed = (...ks) => ks.some(k => f.presses.includes(k));
    f.down = (...ks) => ks.some(k => f.held.has(k));
    return f;
  }
  clear() { this.held.clear(); this.presses = []; this.steerTouch = null; this.btnHeld.clear(); }
}
