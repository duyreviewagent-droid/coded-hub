// Keyboard, mouse and multi-touch input (port of Input.swift + the iPad touch layer).
import { leverToThrottle } from './hud.js';

export class Input {
  constructor(canvas, hud, onFirstGesture) {
    this.hud = hud;
    this.down = new Set();
    this.presses = [];
    this.actions = [];
    this.mdx = 0; this.mdy = 0; this.scroll = 0;
    this.dragging = false;
    this.mouseFire = false;
    // touch state
    this.stick = { x: 0, y: 0 }; this.stickId = null; this.stickCenter = null;
    this.rudder = 0; this.rudderIds = new Map();
    this.fireId = null;
    this.thrId = null; this.throttleSet = null;
    this.looks = new Map();     // pointerId → [x, y]
    this.pinchDist = 0;
    this.onFirstGesture = onFirstGesture;
    this.gestured = false;

    const gesture = () => { this.onFirstGesture?.(); };
    window.addEventListener('keydown', (e) => {
      gesture();
      if (e.metaKey) return;
      const k = e.code || e.key;
      if (!e.repeat) this.presses.push(k);
      this.down.add(k);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Slash'].includes(k)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.down.delete(e.code || e.key); });
    window.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => { gesture(); this.pointerDown(e); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('pointermove', (e) => { this.pointerMove(e); e.preventDefault(); }, { passive: false });
    const up = (e) => { this.pointerUp(e); };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('lostpointercapture', up);
    canvas.addEventListener('wheel', (e) => { this.scroll += -e.deltaY * (e.deltaMode === 1 ? 0.25 : 0.02) * 0.5; e.preventDefault(); }, { passive: false });
    // stop iOS double-tap zoom / scroll gestures
    for (const t of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange']) {
      canvas.addEventListener(t, (e) => e.preventDefault(), { passive: false });
    }
  }

  clear() {
    this.down.clear(); this.mouseFire = false; this.dragging = false;
    this.stick.x = this.stick.y = 0; this.stickId = null; this.rudder = 0; this.rudderIds.clear(); this.fireId = null; this.thrId = null; this.throttleSet = null;
    this.looks.clear();
  }

  isDown(k) { return this.down.has(k); }
  get shift() { return this.down.has('ShiftLeft') || this.down.has('ShiftRight'); }
  get ctrl() { return this.down.has('ControlLeft') || this.down.has('ControlRight'); }
  drainPresses() { const p = this.presses; this.presses = []; return p; }
  drainActions() { const a = this.actions; this.actions = []; return a; }
  takeMouse() { const r = [this.mdx, this.mdy, this.scroll]; this.mdx = 0; this.mdy = 0; this.scroll = 0; return r; }
  get firing() { return this.mouseFire || this.fireId !== null; }

  pointerDown(e) {
    const touch = e.pointerType !== 'mouse';
    if (touch && !this.hud.touchUI) this.hud.touchUI = true;
    const r = this.hud.hit(e.clientX, e.clientY);
    try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (r) {
      switch (r.kind) {
        case 'button': this.actions.push(r.action); return;
        case 'block': return;
        case 'stick': this.stickId = e.pointerId; this.stickCenter = [r.x, r.y, r.r - 30]; this.moveStick(e); return;
        case 'rudL': this.rudderIds.set(e.pointerId, -1); this.updateRudder(); return;
        case 'rudR': this.rudderIds.set(e.pointerId, 1); this.updateRudder(); return;
        case 'fire': this.fireId = e.pointerId; return;
        case 'throttle': this.thrId = e.pointerId; this.thrLever = r.lever; this.moveThrottle(e); return;
      }
    }
    if (!touch) {
      if (e.button === 2) { this.dragging = true; this.lastMouse = [e.clientX, e.clientY]; this.dragId = e.pointerId; }
      else if (e.button === 0) { this.mouseFire = true; this.mouseFireId = e.pointerId; }
      return;
    }
    // touch on empty space: drag to look, two fingers to pinch-zoom
    this.looks.set(e.pointerId, [e.clientX, e.clientY]);
    this.dragging = true;
    if (this.looks.size === 2) { const [a, b] = [...this.looks.values()]; this.pinchDist = Math.hypot(a[0] - b[0], a[1] - b[1]); }
  }

  pointerMove(e) {
    const id = e.pointerId;
    if (id === this.stickId) { this.moveStick(e); return; }
    if (id === this.thrId) { this.moveThrottle(e); return; }
    if (this.rudderIds.has(id)) {
      // slide between the two rudder buttons
      const r = this.hud.hit(e.clientX, e.clientY);
      if (r && (r.kind === 'rudL' || r.kind === 'rudR')) { this.rudderIds.set(id, r.kind === 'rudL' ? -1 : 1); this.updateRudder(); }
      return;
    }
    if (this.dragging && e.pointerType === 'mouse' && id === this.dragId) {
      this.mdx += e.clientX - this.lastMouse[0]; this.mdy += e.clientY - this.lastMouse[1];
      this.lastMouse = [e.clientX, e.clientY];
      return;
    }
    if (this.looks.has(id)) {
      const prev = this.looks.get(id);
      if (this.looks.size >= 2) {
        this.looks.set(id, [e.clientX, e.clientY]);
        const [a, b] = [...this.looks.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (this.pinchDist > 0) this.scroll += Math.log(d / this.pinchDist) * 6;
        this.pinchDist = d;
      } else {
        this.mdx += (e.clientX - prev[0]) * 1.4; this.mdy += (e.clientY - prev[1]) * 1.4;
        this.looks.set(id, [e.clientX, e.clientY]);
      }
    }
  }

  pointerUp(e) {
    const id = e.pointerId;
    if (id === this.stickId) { this.stickId = null; this.stick.x = 0; this.stick.y = 0; }
    if (id === this.fireId) this.fireId = null;
    if (id === this.thrId) { this.thrId = null; this.throttleSet = null; }
    if (this.rudderIds.delete(id)) this.updateRudder();
    if (id === this.mouseFireId) { this.mouseFire = false; this.mouseFireId = null; }
    if (id === this.dragId) { this.dragging = false; this.dragId = null; }
    if (this.looks.delete(id)) { this.dragging = this.looks.size > 0; this.pinchDist = 0; }
  }

  moveStick(e) {
    const [x, y] = this.hud.toLocal(e.clientX, e.clientY);
    const [cx, cy, r] = this.stickCenter;
    let dx = (x - cx) / (r * 0.62), dy = (y - cy) / (r * 0.62);
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    this.stick.x = dx; this.stick.y = dy;
  }
  moveThrottle(e) {
    const [, y] = this.hud.toLocal(e.clientX, e.clientY);
    const t = this.thrLever;
    const u = (t.y + t.h - 12 - y) / (t.h - 24);
    this.throttleSet = leverToThrottle(u);
  }
  updateRudder() { let s = 0; for (const v of this.rudderIds.values()) s += v; this.rudder = Math.max(-1, Math.min(1, s)); }
}
