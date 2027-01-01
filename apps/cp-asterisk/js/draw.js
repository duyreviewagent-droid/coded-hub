// * — the drawing pad (pointer input, undo, eraser) and stroke rendering for thumbnails and replays.
import { W, H, PALETTE, SIZES } from './core.js';

export function strokePath(ctx, p, upto = p.length) {
  ctx.beginPath();
  if (upto <= 2) { ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + 0.01, p[1]); return; }
  ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < upto - 2; i += 2) ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
  ctx.lineTo(p[upto - 2], p[upto - 1]);
}
export function drawStroke(ctx, st, upto) {
  ctx.globalCompositeOperation = st.c < 0 ? 'destination-out' : 'source-over';
  ctx.strokeStyle = st.c < 0 ? '#000' : PALETTE[st.c];
  ctx.lineWidth = st.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  strokePath(ctx, st.p, upto); ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
}
// draws strokes onto a transparent canvas of any size (the page sits behind it in CSS)
export function renderStrokes(canvas, strokes, frac = 1) {
  const c = canvas.getContext('2d'), s = canvas.width / W;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height);
  c.setTransform(s, 0, 0, s, 0, 0);
  const total = strokes.reduce((n, st) => n + st.p.length, 0);
  let left = frac >= 1 ? Infinity : Math.floor(total * frac);
  for (const st of strokes) {
    if (left <= 0) break;
    const upto = left >= st.p.length ? st.p.length : left - (left % 2);
    if (upto >= 2) drawStroke(c, st, upto);
    left -= st.p.length;
  }
}
// animates strokes being drawn over `sec` seconds; returns a stop function
export function replay(canvas, strokes, sec = 2.2, onEnd) {
  let start = 0, raf = 0, stopped = false;
  const step = ts => {
    if (stopped) return;
    if (!start) start = ts;
    const f = Math.min(1, (ts - start) / 1000 / sec);
    renderStrokes(canvas, strokes, f);
    if (f < 1) raf = requestAnimationFrame(step); else onEnd && onEnd();
  };
  raf = requestAnimationFrame(step);
  return () => { stopped = true; cancelAnimationFrame(raf); renderStrokes(canvas, strokes); };
}

export class Pad {
  constructor(canvas, { onStroke, onPencil } = {}) {
    Object.assign(this, { canvas, strokes: [], redo: [], cur: null, enabled: false, color: 0, size: 1, eraser: false, onStroke, onPencil, last: null });
    this.ctx = canvas.getContext('2d');
    this.base = document.createElement('canvas');   // finished strokes, so a long drawing stays fast
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(ev, e => this.up(e));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
  }
  resize(cssW) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(cssW * dpr), h = Math.round(w * H / W);
    if (this.canvas.width === w) return;
    this.canvas.width = this.base.width = w; this.canvas.height = this.base.height = h;
    this.rebuild();
  }
  pt(e) { const r = this.canvas.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * W), Math.round((e.clientY - r.top) / r.height * H)]; }
  down(e) {
    if (!this.enabled || (e.button !== 0 && e.pointerType === 'mouse')) return;
    e.preventDefault();
    this.canvas.setPointerCapture(e.pointerId);
    const [x, y] = this.pt(e);
    this.cur = { c: this.eraser ? -1 : this.color, w: SIZES[this.eraser ? Math.max(this.size, 2) : this.size], p: [x, y] };
    this.last = { x, y, t: performance.now() };
    this.redo = [];
    this.paint();
  }
  move(e) {
    if (!this.cur) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) {
      const [x, y] = this.pt(ev), p = this.cur.p;
      if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 2.2) continue;
      if (p.length < 6000) p.push(x, y);
    }
    const p = this.cur.p, now = performance.now(), x = p[p.length - 2], y = p[p.length - 1];
    const dt = Math.max(8, now - this.last.t), speed = Math.hypot(x - this.last.x, y - this.last.y) / dt;
    this.last = { x, y, t: now };
    this.onPencil && this.onPencil(speed, this.cur.c < 0);
    this.paint();
  }
  up() {
    if (!this.cur) return;
    this.strokes.push(this.cur);
    this.commit(this.cur);
    this.cur = null;
    this.onPencil && this.onPencil(0);
    this.paint();
    this.onStroke && this.onStroke();
  }
  commit(st) { const c = this.base.getContext('2d'), s = this.base.width / W; c.setTransform(s, 0, 0, s, 0, 0); drawStroke(c, st); }
  rebuild() { renderStrokes(this.base, this.strokes); this.paint(); }
  paint() {
    const c = this.ctx; c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.drawImage(this.base, 0, 0);
    if (this.cur) {
      const s = this.canvas.width / W; c.setTransform(s, 0, 0, s, 0, 0);
      drawStroke(c, this.cur);
    }
  }
  undo() { if (!this.strokes.length) return false; this.redo.push(this.strokes.pop()); this.rebuild(); this.onStroke && this.onStroke(); return true; }
  redoOne() { if (!this.redo.length) return false; this.strokes.push(this.redo.pop()); this.rebuild(); this.onStroke && this.onStroke(); return true; }
  clear() { if (!this.strokes.length) return false; this.strokes = []; this.redo = []; this.cur = null; this.rebuild(); this.onStroke && this.onStroke(); return true; }
  set(strokes) { this.strokes = strokes.map(s => ({ ...s, p: s.p.slice() })); this.redo = []; this.cur = null; this.rebuild(); }
  finish() { if (this.cur) this.up(); return this.strokes; }
}
