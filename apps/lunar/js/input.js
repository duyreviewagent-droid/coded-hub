// Keyboard / mouse (pointer lock) and touch (stick + look + buttons) input, collected per frame like InputState in GameView.swift
export const isTouch = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);

export class Input {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.keys = new Set(); this.pressed = new Set();
    this.dx = 0; this.dy = 0; this.clicked = false; this.focusLost = false;
    this.locked = false; this.wantLock = false;
    this.stick = { x: 0, y: 0 };
    this.touchHold = new Set(); // virtual keys held by touch buttons
    this.toggles = { run: false, crouch: false };
    window.addEventListener('keydown', e => {
      if (e.metaKey) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', e => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.focusLost = true; this.keys.clear(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.focusLost = true; this.keys.clear(); } });
    document.addEventListener('mousemove', e => {
      // pointer lock when available; otherwise drag-to-look (e.g. inside a WKWebView without pointer lock)
      if (this.locked || (this.wantLock && !isTouch && (e.buttons & 1))) { this.dx += e.movementX || 0; this.dy += e.movementY || 0; }
    });
    canvas.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      this.clicked = true;
      if (this.wantLock && !this.locked && !isTouch) this.lock();
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (was && !this.locked) this.focusLost = true; // Esc releases the pointer -> pause like the Mac app on resign
    });
    if (isTouch) this.setupTouch(ui);
  }
  lock() { try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
  capture(on) {
    this.wantLock = on;
    if (isTouch) { document.body.classList.toggle('playing', on); return; }
    if (on && !this.locked) this.lock();
    if (!on && this.locked) { this.suppressBlur = true; document.exitPointerLock(); }
  }

  setupTouch(ui) {
    document.body.classList.add('touch');
    const zone = ui.querySelector('#tzone');
    const stickBase = ui.querySelector('#stick'), knob = ui.querySelector('#knob');
    let stickId = null, lookId = null, sx = 0, sy = 0, lx = 0, ly = 0;
    const R = 60;
    const home = () => { stickBase.style.left = ''; stickBase.style.top = ''; stickBase.classList.remove('active'); knob.style.transform = ''; };
    zone.addEventListener('touchstart', e => {
      for (const t of e.changedTouches) {
        if (t.clientX < window.innerWidth * 0.42 && stickId === null) {
          stickId = t.identifier; sx = t.clientX; sy = t.clientY;
          stickBase.style.left = (sx - 70) + 'px'; stickBase.style.top = (sy - 70) + 'px'; stickBase.classList.add('active');
        } else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
        this.clicked = true;
      }
      e.preventDefault();
    }, { passive: false });
    zone.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) {
          let dx = t.clientX - sx, dy = t.clientY - sy;
          const l = Math.hypot(dx, dy);
          if (l > R) { dx *= R / l; dy *= R / l; }
          this.stick.x = dx / R; this.stick.y = -dy / R;
          knob.style.transform = `translate(${dx}px, ${dy}px)`;
        } else if (t.identifier === lookId) {
          this.dx += (t.clientX - lx) * 1.15; this.dy += (t.clientY - ly) * 1.15;
          lx = t.clientX; ly = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) { stickId = null; this.stick.x = 0; this.stick.y = 0; home(); }
        if (t.identifier === lookId) lookId = null;
      }
    };
    zone.addEventListener('touchend', end); zone.addEventListener('touchcancel', end);
    // action buttons: data-key = virtual key code, data-mode = hold | tap | toggle
    for (const b of ui.querySelectorAll('[data-key]')) {
      const code = b.dataset.key, mode = b.dataset.mode || 'tap';
      b.addEventListener('touchstart', e => {
        e.preventDefault(); e.stopPropagation();
        if (mode === 'toggle') {
          const name = b.dataset.toggle;
          this.toggles[name] = !this.toggles[name];
          b.classList.toggle('on', this.toggles[name]);
        } else {
          this.pressed.add(code);
          if (mode === 'hold') { this.touchHold.add(code); b.classList.add('on'); }
        }
      }, { passive: false });
      const up = e => { e.preventDefault(); if (mode === 'hold') { this.touchHold.delete(code); b.classList.remove('on'); } };
      b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
    }
  }
  setToggle(name, v) {
    this.toggles[name] = v;
    const b = document.querySelector(`[data-toggle="${name}"]`);
    if (b) b.classList.toggle('on', v);
  }

  take() {
    const keys = new Set(this.keys);
    for (const k of this.touchHold) keys.add(k);
    const f = {
      keys, pressed: this.pressed, dx: this.dx, dy: this.dy, clicked: this.clicked,
      focusLost: this.focusLost && !this.suppressBlur,
      shift: keys.has('ShiftLeft') || keys.has('ShiftRight') || this.toggles.run,
      ctrl: keys.has('ControlLeft') || keys.has('ControlRight'),
      crouchToggle: this.toggles.crouch,
      stick: { x: this.stick.x, y: this.stick.y },
    };
    this.pressed = new Set(); this.dx = 0; this.dy = 0; this.clicked = false; this.focusLost = false; this.suppressBlur = false;
    return f;
  }
}
