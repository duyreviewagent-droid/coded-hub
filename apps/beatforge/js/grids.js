// Playlist and Piano roll canvases (port of Grids.swift), with mouse, touch, pinch and wheel input.
import { stepRow, lengthSteps, noteName, mkNote } from './model.js';

export function hsb(h, s = 0.62, b = 0.9, a = 1) {
  h = ((h % 1) + 1) % 1;
  const i = Math.floor(h * 6), f = h * 6 - i, p = b * (1 - s), q = b * (1 - f * s), t = b * (1 - (1 - f) * s);
  const [r, g, bl] = [[b, t, p], [q, b, p], [p, b, t], [p, q, b], [t, p, b], [b, p, q]][i % 6];
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(bl * 255)},${a})`;
}

export const Pal = {
  bg: '#32383D', rowA: '#3B4247', rowB: '#363C41', blackKeyRow: '#2E3439',
  line: 'rgba(0,0,0,0.22)', beat: 'rgba(0,0,0,0.35)', bar: 'rgba(0,0,0,0.6)',
  ruler: '#2A2F33', header: '#4A5258', text: '#D3D8DC', dim: '#9AA3AA', accent: '#FF9C3A', playhead: '#9EF07B',
};
const FONT = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif';

function text(g, s, x, y, size = 10, color = Pal.text, bold = false) {
  g.font = `${bold ? 600 : 400} ${size}px ${FONT}`;
  g.fillStyle = color; g.textBaseline = 'top';
  g.fillText(s, x, y + 1);
}
function rrect(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
}

// Shared canvas plumbing: hi-dpi sizing, redraw on demand, pointer/pinch handling.
class GridBase {
  constructor(m, host) {
    this.m = m; this.host = host;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'grid';
    host.appendChild(this.canvas);
    this.g = this.canvas.getContext('2d');
    this.w = 0; this.h = 0; this.dirty = true;
    this.pointers = new Map(); this.pinch = null;
    const c = this.canvas;
    c.addEventListener('pointerdown', e => this._down(e));
    c.addEventListener('pointermove', e => this._move(e));
    c.addEventListener('pointerup', e => this._up(e));
    c.addEventListener('pointercancel', e => this._up(e, true));
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('wheel', e => { e.preventDefault(); this.wheel(e); this.dirty = true; }, { passive: false });
    new ResizeObserver(() => { this.resize(); }).observe(host);
  }
  resize() {
    const r = this.host.getBoundingClientRect();
    const d = window.devicePixelRatio || 1;
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * d); this.canvas.height = Math.round(this.h * d);
    this.canvas.style.width = this.w + 'px'; this.canvas.style.height = this.h + 'px';
    this.dpr = d; this.dirty = true;
  }
  local(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  frame() {
    if (!this.w) this.resize();
    if (!this.dirty) return;
    this.dirty = false;
    const g = this.g; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.draw(g);
  }
  _down(e) {
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, this.local(e));
    if (this.pointers.size === 2) {
      this.cancelGesture();
      const [a, b] = [...this.pointers.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, pps: this.pps, sx: this.scrollX, sy: this.scrollY };
      return;
    }
    if (this.pointers.size > 2 || this.pinch) return;
    this.down(this.local(e), e);
    this.dirty = true;
  }
  _move(e) {
    if (!this.pointers.has(e.pointerId)) { if (e.pointerType === 'mouse') this.hover(this.local(e)); return; }
    this.pointers.set(e.pointerId, this.local(e));
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      const P = this.pinch;
      const step = (P.cx - this.originX + P.sx) / P.pps;
      this.pps = Math.max(this.minPPS, Math.min(this.maxPPS, P.pps * d / Math.max(10, P.d)));
      this.scrollX = Math.max(0, step * this.pps - (cx - this.originX));
      this.scrollY = this.clampY(P.sy - (cy - P.cy));
      this.dirty = true;
      return;
    }
    if (this.pinch) return;
    this.drag(this.local(e), e);
    this.dirty = true;
  }
  _up(e, cancel) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    if (this.pinch) { if (this.pointers.size === 0) this.pinch = null; return; }
    this.up(this.local(e), e, cancel);
    this.dirty = true;
  }
  zoomBy(f) {
    const cx = this.originX + (this.w - this.originX) / 2;
    const step = (cx - this.originX + this.scrollX) / this.pps;
    this.pps = Math.max(this.minPPS, Math.min(this.maxPPS, this.pps * f));
    this.scrollX = Math.max(0, step * this.pps - (cx - this.originX));
    this.dirty = true;
  }
  wheel(e) {
    const k = e.deltaMode === 1 ? 16 : 1;
    if (e.ctrlKey || e.metaKey || e.altKey) {
      const p = this.local(e); const s = (p.x - this.originX + this.scrollX) / this.pps;
      this.pps = Math.max(this.minPPS, Math.min(this.maxPPS, this.pps * Math.exp(-e.deltaY * k * 0.01)));
      this.scrollX = Math.max(0, s * this.pps - (p.x - this.originX));
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      this.scrollX = Math.max(0, this.scrollX + d * k);
    } else this.scrollY = this.clampY(this.scrollY + e.deltaY * k);
  }
  // long-press helper (touch: stands in for right-click)
  startLong(fn) { this.cancelLong(); this.longT = setTimeout(() => { this.longT = null; fn(); this.dirty = true; }, 520); }
  cancelLong() { if (this.longT) { clearTimeout(this.longT); this.longT = null; } }
  cancelGesture() { this.cancelLong(); this.gesture = null; this.dragS = null; }
}

// MARK: Playlist

export class Playlist extends GridBase {
  constructor(m, host) {
    super(m, host);
    this.pps = 5; this.scrollX = 0; this.scrollY = 0;
    this.rulerH = 26; this.trackH = 44; this.labelW = 96;
    this.originX = this.labelW; this.minPPS = 1.5; this.maxPPS = 40;
    this.dragS = null;
  }
  get tracks() { const p = this.m.project; return Math.max(p.trackCount, p.clips.reduce((a, c) => Math.max(a, c.track), 0) + 3); }
  clampY(y) { return Math.max(0, Math.min(Math.max(0, this.tracks * this.trackH - (this.h - this.rulerH)), y)); }
  stepAt(x) { return (x - this.labelW + this.scrollX) / this.pps; }
  xOf(s) { return s * this.pps - this.scrollX + this.labelW; }
  trackAt(y) { return Math.floor((y - this.rulerH + this.scrollY) / this.trackH); }
  yOf(t) { return t * this.trackH - this.scrollY + this.rulerH; }

  draw(g) {
    const m = this.m, p = m.project, W = this.w, H = this.h;
    g.fillStyle = Pal.bg; g.fillRect(0, 0, W, H);
    const tracks = this.tracks;
    for (let t = 0; t < tracks; t++) {
      const y = this.yOf(t);
      if (y > H || y + this.trackH < this.rulerH) continue;
      g.fillStyle = t % 2 === 0 ? Pal.rowA : Pal.rowB; g.fillRect(this.labelW, y, W, this.trackH);
      g.fillStyle = Pal.line; g.fillRect(this.labelW, y + this.trackH - 1, W, 1);
    }
    const firstBar = Math.max(0, Math.floor(this.scrollX / this.pps / 16));
    const lastBar = Math.floor((this.scrollX + W) / this.pps / 16) + 1;
    for (let b = firstBar; b <= lastBar; b++) for (let beat = 0; beat < 4; beat++) {
      const x = this.xOf(b * 16 + beat * 4);
      g.fillStyle = beat === 0 ? Pal.bar : Pal.line; g.fillRect(x, this.rulerH, 1, H);
    }
    // clips
    for (const c of p.clips) {
      const pat = m.patternByID(c.pattern); if (!pat) continue;
      const r = { x: this.xOf(c.start) + 1, y: this.yOf(c.track) + 1, w: c.length * this.pps - 1, h: this.trackH - 2 };
      if (r.x + r.w < this.labelW || r.x > W || r.y + r.h < this.rulerH || r.y > H) continue;
      g.save();
      g.beginPath(); g.rect(this.labelW, this.rulerH, W, H); g.clip();
      g.fillStyle = hsb(pat.hue, 0.32, 0.5, 0.92); rrect(g, r.x, r.y, r.w, r.h, 2); g.fill();
      g.fillStyle = hsb(pat.hue, 0.4, 0.36); g.fillRect(r.x, r.y, r.w, 14);
      const picked = m.selectedClips.has(c.id), sel = c.pattern === m.currentPattern;
      g.strokeStyle = picked ? '#fff' : sel ? hsb(pat.hue, 0.3, 0.95) : 'rgba(0,0,0,0.5)';
      g.lineWidth = picked ? 2.5 : sel ? 1.5 : 1;
      rrect(g, r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, 2); g.stroke();
      this.drawMini(g, pat, { x: r.x + 2, y: r.y + 16, w: r.w - 4, h: r.h - 18 }, c.length, p);
      g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
      text(g, pat.name, r.x + 4, r.y, 10, 'rgba(255,255,255,0.9)', true);
      const pl = lengthSteps(pat);
      for (let k = pl; k < c.length; k += pl) { g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(r.x + k * this.pps, r.y + 14, 1, r.h - 14); }
      g.restore();
    }
    // track headers
    for (let t = 0; t < tracks; t++) {
      const y = this.yOf(t);
      if (y > H || y + this.trackH < this.rulerH) continue;
      g.fillStyle = Pal.header; g.fillRect(0, y, this.labelW - 2, this.trackH - 1);
      g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(0, y, this.labelW - 2, 1);
      text(g, `Track ${t + 1}`, 8, y + this.trackH / 2 - 7, 10, Pal.text);
      g.fillStyle = Pal.playhead; g.beginPath(); g.arc(this.labelW - 12, y + this.trackH / 2, 4, 0, Math.PI * 2); g.fill();
    }
    // ruler
    g.fillStyle = Pal.ruler; g.fillRect(0, 0, W, this.rulerH);
    for (let b = firstBar; b <= lastBar; b++) {
      const x = this.xOf(b * 16);
      if (x < this.labelW - 1) continue;
      g.fillStyle = Pal.dim; g.fillRect(x, this.rulerH - 7, 1, 7);
      if (this.pps * 16 > 28 || b % 4 === 0) text(g, String(b + 1), x + 3, 5, 10, Pal.text, true);
    }
    text(g, 'Playlist', 6, 6, 10, Pal.dim, true);
    const pos = m.position;
    if (m.songMode && pos != null) {
      const x = this.xOf(pos);
      if (x >= this.labelW) {
        g.fillStyle = Pal.accent; g.fillRect(x, this.rulerH, 1.5, H);
        g.beginPath(); g.moveTo(x - 6, 8); g.lineTo(x + 7, 8); g.lineTo(x + 0.75, this.rulerH); g.fill();
      }
    }
  }

  drawMini(g, pat, r, clipLen, p) {
    if (r.h <= 4) return;
    const pl = lengthSteps(pat), sx = r.w / clipLen;
    let all = [];
    for (const c of p.channels) all = all.concat(pat.notes[c.id] || []);
    let lo = 60, hi = 60;
    if (all.length) { lo = Math.min(...all.map(n => n.pitch)); hi = Math.max(...all.map(n => n.pitch)); }
    lo -= 1; hi += 1;
    const drumChans = p.channels.filter(c => (pat.steps[c.id] || []).some(v => v !== 0));
    g.fillStyle = 'rgba(255,255,255,0.7)';
    for (let rep = 0; rep * pl < clipLen; rep++) {
      const base = rep * pl;
      for (const n of all) {
        if (rep * pl + Math.floor(n.start) >= clipLen) continue;
        const x = r.x + (base + n.start) * sx;
        const y = r.y + r.h - (n.pitch - lo) / Math.max(1, hi - lo) * r.h;
        g.fillRect(x, y - 1, Math.max(1, n.length * sx - 1), 2);
      }
      const h = r.h / Math.max(1, drumChans.length);
      drumChans.forEach((c, i) => {
        stepRow(pat, c.id).forEach((v, s) => {
          if (v > 0 && rep * pl + s < clipLen) g.fillRect(r.x + (base + s) * sx, r.y + i * h, Math.max(1, sx - 1), Math.max(1, h - 1));
        });
      });
    }
  }

  clipAt(pt) {
    const s = this.stepAt(pt.x), t = this.trackAt(pt.y);
    const cs = this.m.project.clips;
    for (let i = cs.length - 1; i >= 0; i--) { const c = cs[i]; if (c.track === t && c.start <= s && s < c.start + c.length) return c; }
    return null;
  }

  down(pt, e) {
    const m = this.m;
    m.focus = 'playlist';
    const touch = e.pointerType !== 'mouse';
    if (pt.y < this.rulerH) {
      if (pt.x > this.labelW) { m.setSongMode(true); m.seek(Math.max(0, Math.floor(this.stepAt(pt.x) / 4) * 4)); this.dragS = { type: 'seek' }; }
      return;
    }
    if (pt.x <= this.labelW) { this.dragS = { type: 'pan', x: pt.x, y: pt.y, sx: this.scrollX, sy: this.scrollY }; return; }
    if (e.button === 2 || (e.button === 0 && e.ctrlKey)) { this.eraseStart(pt); return; }
    const snap = e.altKey ? 1 : 4;
    const c = this.clipAt(pt);
    const now = performance.now();
    if (c) {
      m.setCurrentPattern(c.pattern);
      const dbl = this.lastTap && this.lastTap.id === c.id && now - this.lastTap.t < 350;
      this.lastTap = { id: c.id, t: now };
      if (dbl) { this.openClip(); this.dragS = null; return; }
      if (e.shiftKey) { if (m.selectedClips.has(c.id)) m.selectedClips.delete(c.id); else m.selectedClips.add(c.id); m.changed('clips'); return; }
      if (!m.selectedClips.has(c.id)) { m.selectedClips = new Set([c.id]); m.changed('clips'); }
      m.pushUndo();
      const edge = touch ? 18 : 8;
      if (this.xOf(c.start + c.length) - pt.x < edge && c.length * this.pps > edge * 1.5) this.dragS = { type: 'resize', id: c.id, snap };
      else this.dragS = { type: 'move', id: c.id, grab: this.stepAt(pt.x), orig: c.start, snap, sx: pt.x, sy: pt.y, moved: false };
      if (touch) this.startLong(() => { if (this.dragS && !this.dragS.moved) { this.m.undoStack.pop(); this.eraseStart(pt); this.dragS = null; } });
    } else {
      const t = this.trackAt(pt.y);
      if (t < 0) return;
      if (touch) {
        // touch: drag on empty space scrolls; a tap places the pattern
        this.dragS = { type: 'tapOrPan', x: pt.x, y: pt.y, sx: this.scrollX, sy: this.scrollY, snap, pt };
        return;
      }
      this.place(pt, snap);
    }
  }
  place(pt, snap) {
    const m = this.m, t = this.trackAt(pt.y);
    const st = Math.floor(this.stepAt(pt.x) / snap) * snap;
    const c = m.addClip(t, Math.max(0, st));
    m.selectedClips = new Set([c.id]);
    m.setSongMode(true);
    this.dragS = { type: 'move', id: c.id, grab: this.stepAt(pt.x), orig: c.start, snap, moved: true };
  }
  openClip() {
    const m = this.m, pat = m.pattern;
    const ch = m.project.channels.find(c => (pat.notes[c.id] || []).length);
    if (ch) { m.selectChannel(ch.id); m.show('piano'); } else m.show('rack');
  }
  eraseStart(pt) {
    const m = this.m;
    m.pushUndo();
    const c = this.clipAt(pt);
    if (c) { m.project.clips = m.project.clips.filter(x => x.id !== c.id); m.selectedClips.delete(c.id); m.projectChanged(); }
    this.dragS = { type: 'erase' };
  }
  drag(pt, e) {
    const m = this.m, d = this.dragS; if (!d) return;
    switch (d.type) {
      case 'seek': m.seek(Math.max(0, Math.floor(this.stepAt(pt.x) / 4) * 4)); break;
      case 'pan': case 'tapOrPan':
        if (d.type === 'tapOrPan' && Math.hypot(pt.x - d.x, pt.y - d.y) < 8) return;
        d.type = 'pan';
        this.scrollX = Math.max(0, d.sx - (pt.x - d.x)); this.scrollY = this.clampY(d.sy - (pt.y - d.y)); break;
      case 'move': {
        if (!d.moved && d.sx != null && Math.hypot(pt.x - d.sx, pt.y - d.sy) < 4) return;
        d.moved = true; this.cancelLong();
        const snap = e.altKey ? 1 : d.snap;
        const dd = Math.round((this.stepAt(pt.x) - d.grab) / snap) * snap;
        const t = Math.max(0, this.trackAt(pt.y));
        m.updateClip(d.id, c => { c.start = Math.max(0, d.orig + dd); c.track = t; });
        break;
      }
      case 'resize': {
        this.cancelLong();
        const snap = e.altKey ? 1 : d.snap;
        m.updateClip(d.id, c => { c.length = Math.max(snap, Math.round(this.stepAt(pt.x) / snap) * snap - c.start); });
        break;
      }
      case 'erase': {
        const c = this.clipAt(pt);
        if (c) { m.project.clips = m.project.clips.filter(x => x.id !== c.id); m.projectChanged(); }
        break;
      }
    }
  }
  up(pt, e, cancel) {
    this.cancelLong();
    const d = this.dragS; this.dragS = null;
    if (d && d.type === 'tapOrPan' && !cancel) this.place(d.pt, d.snap), this.dragS = null;
    if (d && d.type === 'move' && !d.moved && d.sx != null) this.m.undoStack.pop();   // plain tap: nothing changed
  }
  hover(pt) {
    const c = this.clipAt(pt);
    this.canvas.style.cursor = c && this.xOf(c.start + c.length) - pt.x < 8 ? 'ew-resize' : 'default';
  }
}

// MARK: Piano roll

export class PianoRoll extends GridBase {
  constructor(m, host) {
    super(m, host);
    this.pps = 22; this.scrollX = 0; this.scrollY = -1;
    this.keyW = 60; this.rulerH = 22; this.keyH = 14; this.lowPitch = 24; this.highPitch = 108;
    this.originX = this.keyW; this.minPPS = 5; this.maxPPS = 80;
    this.heldKey = null; this.lastKey = null; this.dragS = null;
    this.selectMode = false;
  }
  get selected() { return this.m.pianoSel; }
  set selected(v) { this.m.pianoSel = v; }
  clampY(y) { return Math.max(0, Math.min((this.highPitch - this.lowPitch + 1) * this.keyH - (this.h - this.rulerH), y)); }
  stepAt(x) { return (x - this.keyW + this.scrollX) / this.pps; }
  xOf(s) { return s * this.pps - this.scrollX + this.keyW; }
  pitchAt(y) { return this.highPitch - Math.floor((y - this.rulerH + this.scrollY) / this.keyH); }
  yOf(p) { return (this.highPitch - p) * this.keyH - this.scrollY + this.rulerH; }
  isBlack(p) { return [1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12); }

  centerOnNotes() {
    const m = this.m;
    if (this.h <= 50) return;
    const n = m.notes;
    const mid = n.length ? Math.floor((Math.min(...n.map(x => x.pitch)) + Math.max(...n.map(x => x.pitch))) / 2) : ((m.channel ? m.channel.rootNote : 60) + 6);
    this.scrollY = Math.max(0, (this.highPitch - mid) * this.keyH - (this.h - this.rulerH) / 2);
    this.scrollX = 0;
  }

  draw(g) {
    const m = this.m, W = this.w, H = this.h;
    const key = (m.selectedChannel || '') + m.currentPattern;
    if (this.scrollY < 0 || this.lastKey !== key) { if (this.lastKey !== null && this.lastKey !== key) this.selected = new Set(); this.lastKey = key; this.centerOnNotes(); }
    g.fillStyle = Pal.bg; g.fillRect(0, 0, W, H);
    const pat = m.pattern, len = lengthSteps(pat), ch = m.channel;
    if (!ch) { text(g, 'Pick a channel in the Channel rack to edit its notes', this.keyW + 20, 40, 13, Pal.dim); return; }
    for (let p = this.lowPitch; p <= this.highPitch; p++) {
      const y = this.yOf(p);
      if (y > H || y + this.keyH < this.rulerH) continue;
      g.fillStyle = this.isBlack(p) ? Pal.blackKeyRow : Pal.rowA; g.fillRect(this.keyW, y, W, this.keyH);
      g.fillStyle = Pal.line; g.fillRect(this.keyW, y + this.keyH - 1, W, 1);
      if (p % 12 === 0) { g.fillStyle = Pal.bar; g.fillRect(this.keyW, y + this.keyH - 1, W, 1); }
    }
    const s0 = Math.max(0, Math.floor(this.scrollX / this.pps)), s1 = Math.floor((this.scrollX + W) / this.pps) + 1;
    for (let s = s0; s <= s1; s++) {
      g.fillStyle = s % 16 === 0 ? Pal.bar : s % 4 === 0 ? Pal.beat : Pal.line;
      g.fillRect(this.xOf(s), this.rulerH, 1, H);
    }
    const ex = this.xOf(len);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(ex, this.rulerH, Math.max(0, W - ex), H);
    // ghost notes from other channels
    g.fillStyle = 'rgba(255,255,255,0.1)';
    for (const c of m.project.channels) {
      if (c.id === ch.id) continue;
      for (const n of pat.notes[c.id] || []) g.fillRect(this.xOf(n.start), this.yOf(n.pitch) + 1, n.length * this.pps - 1, this.keyH - 2);
    }
    stepRow(pat, ch.id).forEach((v, i) => {
      if (v > 0) { g.fillStyle = hsb(0.33, 0.4, 0.7, 0.4); g.fillRect(this.xOf(i) + 1, this.yOf(ch.rootNote) + 1, this.pps - 2, this.keyH - 2); }
    });
    for (const n of m.notes) {
      const r = { x: this.xOf(n.start) + 0.5, y: this.yOf(n.pitch) + 0.5, w: Math.max(3, n.length * this.pps - 1), h: this.keyH - 1 };
      if (r.x + r.w < this.keyW || r.x > W || r.y + r.h < this.rulerH || r.y > H) continue;
      const sel = this.selected.has(n.id);
      rrect(g, r.x, r.y, r.w, r.h, 2);
      g.fillStyle = sel ? '#FF8E8E' : hsb(0.3, 0.45, 0.55 + 0.38 * n.velocity); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1; g.stroke();
      if (r.w > 26) text(g, noteName(n.pitch), r.x + 3, r.y, 9, 'rgba(0,0,0,0.75)');
    }
    if (this.dragS && this.dragS.type === 'marquee') {
      const { a, b } = this.dragS;
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y));
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1; g.strokeRect(Math.min(a.x, b.x) + 0.5, Math.min(a.y, b.y) + 0.5, Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    }
    const pos = m.position;
    if (!m.songMode && pos != null) { const x = this.xOf(pos); if (x >= this.keyW) { g.fillStyle = Pal.accent; g.fillRect(x, 0, 1.5, H); } }
    for (let p = this.lowPitch; p <= this.highPitch; p++) {
      const y = this.yOf(p);
      if (y > H || y + this.keyH < this.rulerH) continue;
      g.fillStyle = this.heldKey === p ? Pal.accent : '#E6E8EA'; g.fillRect(0, y, this.keyW, this.keyH);
      if (this.isBlack(p)) { g.fillStyle = this.heldKey === p ? Pal.accent : '#23272B'; g.fillRect(0, y, this.keyW * 0.62, this.keyH); }
      g.fillStyle = 'rgb(140,140,140)'; g.fillRect(0, y + this.keyH - 0.5, this.keyW, 0.5);
      if (p % 12 === 0) text(g, noteName(p), this.keyW - 26, y + 0.5, 9, 'rgb(64,64,64)', true);
    }
    g.fillStyle = Pal.ruler; g.fillRect(0, 0, W, this.rulerH);
    for (let s = s0; s <= s1; s++) {
      if (s % 4) continue;
      const x = this.xOf(s); if (x < this.keyW) continue;
      g.fillStyle = Pal.dim; g.fillRect(x, this.rulerH - (s % 16 === 0 ? 9 : 4), 1, s % 16 === 0 ? 9 : 4);
      if (s % 16 === 0) text(g, String(s / 16 + 1), x + 3, 3, 10, Pal.text, true);
      else if (this.pps > 14) text(g, `${Math.floor(s / 16) + 1}.${(s % 16) / 4 + 1}`, x + 3, 5, 8, Pal.dim);
    }
    g.fillStyle = Pal.ruler; g.fillRect(0, 0, this.keyW, this.rulerH);
    text(g, ch.name, 6, 4, 10, Pal.accent, true);
  }

  noteAt(pt) {
    const s = this.stepAt(pt.x), pitch = this.pitchAt(pt.y), ns = this.m.notes;
    for (let i = ns.length - 1; i >= 0; i--) { const n = ns[i]; if (n.pitch === pitch && n.start <= s && s < n.start + n.length) return n; }
    return null;
  }

  down(pt, e) {
    const m = this.m, ch = m.selectedChannel;
    if (!ch) return;
    m.front('piano'); m.focus = 'piano';
    const touch = e.pointerType !== 'mouse';
    if (pt.y < this.rulerH) { if (!m.songMode) { m.seek(Math.max(0, Math.floor(this.stepAt(pt.x)))); this.dragS = { type: 'seek' }; } return; }
    if (pt.x < this.keyW) { this.heldKey = this.pitchAt(pt.y); m.liveNote(this.heldKey, true); this.dragS = { type: 'key' }; return; }
    if (e.button === 2 || (e.button === 0 && e.ctrlKey)) { this.eraseStart(pt); return; }
    const hit = this.noteAt(pt);
    if ((e.shiftKey || this.selectMode) && !hit) { this.dragS = { type: 'marquee', a: pt, b: pt }; return; }
    const snap = e.altKey ? 0.25 : m.snap;
    if (hit) {
      if (e.shiftKey || this.selectMode) { const s = new Set(this.selected); if (s.has(hit.id)) s.delete(hit.id); else s.add(hit.id); this.selected = s; m.changed('piano'); return; }
      if (!this.selected.has(hit.id)) { this.selected = new Set([hit.id]); m.changed('piano'); }
      m.pushUndo();
      const group = m.notes.filter(n => this.selected.has(n.id)).map(n => ({ ...n }));
      const edge = touch ? 14 : 7;
      if (this.xOf(hit.start + hit.length) - pt.x < edge && hit.length * this.pps > edge * 1.4) this.dragS = { type: 'resize', orig: group, grab: this.stepAt(pt.x), snap, moved: false };
      else { this.dragS = { type: 'move', gs: this.stepAt(pt.x), gp: this.pitchAt(pt.y), orig: group, snap, moved: false, sx: pt.x, sy: pt.y }; m.preview(ch, hit.pitch, hit.velocity); }
      m.noteLength = hit.length;
      if (touch) this.startLong(() => { if (this.dragS && !this.dragS.moved) { m.undoStack.pop(); this.eraseStart(pt); this.dragS = null; } });
    } else if (touch) {
      this.dragS = { type: 'tapOrPan', x: pt.x, y: pt.y, sx: this.scrollX, sy: this.scrollY, pt, snap };
    } else this.addNote(pt, snap);
  }
  addNote(pt, snap) {
    const m = this.m;
    m.pushUndo();
    const st = Math.max(0, Math.floor(this.stepAt(pt.x) / snap) * snap);
    const n = mkNote(st, m.noteLength, Math.max(this.lowPitch, Math.min(this.highPitch, this.pitchAt(pt.y))), 0.8);
    m.setNotes(m.notes.concat([n]));
    this.selected = new Set([n.id]);
    m.preview(m.selectedChannel, n.pitch);
    this.dragS = { type: 'move', gs: this.stepAt(pt.x), gp: n.pitch, orig: [{ ...n }], snap, moved: true };
  }
  eraseStart(pt) {
    const m = this.m;
    m.pushUndo();
    const n = this.noteAt(pt);
    if (n) m.setNotes(m.notes.filter(x => x.id !== n.id));
    this.dragS = { type: 'erase' };
  }
  drag(pt, e) {
    const m = this.m, d = this.dragS; if (!d) return;
    const snap = e.altKey ? 0.25 : (d.snap || m.snap);
    switch (d.type) {
      case 'seek': m.seek(Math.max(0, Math.floor(this.stepAt(pt.x)))); break;
      case 'key': { const k = this.pitchAt(pt.y); if (k !== this.heldKey) { m.liveNote(this.heldKey, false); this.heldKey = k; m.liveNote(k, true); } break; }
      case 'pan': case 'tapOrPan':
        if (d.type === 'tapOrPan' && Math.hypot(pt.x - d.x, pt.y - d.y) < 8) return;
        d.type = 'pan';
        this.scrollX = Math.max(0, d.sx - (pt.x - d.x)); this.scrollY = this.clampY(d.sy - (pt.y - d.y)); break;
      case 'move': {
        if (!d.moved && d.sx != null && Math.hypot(pt.x - d.sx, pt.y - d.sy) < 4) return;
        d.moved = true; this.cancelLong();
        const ds = Math.round((this.stepAt(pt.x) - d.gs) / snap) * snap;
        const dp = this.pitchAt(pt.y) - d.gp;
        const dd = Math.max(ds, -Math.min(...d.orig.map(n => n.start)));
        const ids = new Map(d.orig.map(n => [n.id, n]));
        let changedPitch = null;
        const notes = m.notes.map(n => {
          const o = ids.get(n.id); if (!o) return n;
          const np = Math.max(this.lowPitch, Math.min(this.highPitch, o.pitch + dp));
          if (n.pitch !== np && d.orig.length === 1) changedPitch = np;
          return { ...n, start: o.start + dd, pitch: np };
        });
        m.setNotes(notes);
        if (changedPitch != null) m.preview(m.selectedChannel, changedPitch);
        break;
      }
      case 'resize': {
        d.moved = true; this.cancelLong();
        const ds = Math.round((this.stepAt(pt.x) - d.grab) / snap) * snap;
        const ids = new Map(d.orig.map(n => [n.id, n]));
        const notes = m.notes.map(n => { const o = ids.get(n.id); return o ? { ...n, length: Math.max(snap, o.length + ds) } : n; });
        m.setNotes(notes);
        const f = notes.find(n => n.id === d.orig[0].id); if (f) m.noteLength = f.length;
        break;
      }
      case 'erase': { const n = this.noteAt(pt); if (n) m.setNotes(m.notes.filter(x => x.id !== n.id)); break; }
      case 'marquee': {
        d.b = pt;
        const a = d.a, x0 = Math.min(a.x, pt.x), y0 = Math.min(a.y, pt.y), x1 = Math.max(a.x, pt.x), y1 = Math.max(a.y, pt.y);
        this.selected = new Set(m.notes.filter(n => {
          const nx = this.xOf(n.start), ny = this.yOf(n.pitch), nw = n.length * this.pps;
          return nx < x1 && nx + nw > x0 && ny < y1 && ny + this.keyH > y0;
        }).map(n => n.id));
        m.changed('piano');
        break;
      }
    }
  }
  up(pt, e, cancel) {
    this.cancelLong();
    if (this.heldKey != null) { this.m.liveNote(this.heldKey, false); this.heldKey = null; }
    const d = this.dragS; this.dragS = null;
    if (d && d.type === 'tapOrPan' && !cancel) { this.addNote(d.pt, d.snap); this.dragS = null; }
    if (d && d.type === 'move' && !d.moved && d.sx != null) this.m.undoStack.pop();
  }
  hover(pt) {
    const n = this.noteAt(pt);
    this.canvas.style.cursor = n && this.xOf(n.start + n.length) - pt.x < 7 ? 'ew-resize' : 'default';
  }
}
