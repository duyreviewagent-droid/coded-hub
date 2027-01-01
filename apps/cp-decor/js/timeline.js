// The timeline (port of Timeline.swift + the box-select / right-click parts of Selection.swift), drawn on one canvas.
// Touch: tap to select / seek, drag blocks to move, drag edges to trim, drag empty space to scroll,
// pinch to zoom, long-press for the options menu. Mouse: drag empty space draws a selection box, wheel scrolls.
import { clipLength, transitionLength, timecode, TRANS, MOM, ASPECT, sourceTime, clamp } from './model.js';
import { thumb, wave } from './media.js';
import { icon } from './icons.js';

export const TL = { ruler: 24, video: 72, small: 26, music: 46, gap: 5 };
TL.videoY = 2 + TL.ruler + TL.gap;
TL.momentY = TL.videoY + TL.video + TL.gap;
TL.textY = TL.momentY + TL.small + TL.gap;
TL.musicY = TL.textY + TL.small + TL.gap;
TL.total = TL.musicY + TL.music + 6;

const C = {
  panel: '#16171b', raised: '#202126', text: '#edebe6', dim: '#99999e', faint: '#66666e',
  accent: '#e8c27a', accent2: '#fa8c73', clipA: '#3b4d6b', moment: '#db619e', title: '#6b9ef2', music: '#5cbf94',
};
const rgbaHex = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// SVG icons as images for the canvas
const iconImgs = new Map();
function iconImg(name, color, size = 12) {
  const k = name + color + size;
  let im = iconImgs.get(k);
  if (!im) {
    im = new Image();
    const svg = icon(name, size * 2, 2.2).replace('class="ic"', 'xmlns="http://www.w3.org/2000/svg"').replace(/currentColor/g, color);
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    im.onload = () => Timeline.current?.invalidate();
    iconImgs.set(k, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

function rr(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

export class Timeline {
  constructor(st, wrap, { onMenu }) {
    Timeline.current = this;
    this.st = st;
    this.wrap = wrap;
    this.onMenu = onMenu;
    this.cv = document.createElement('canvas');
    this.cv.className = 'tlcanvas';
    wrap.appendChild(this.cv);
    this.c = this.cv.getContext('2d');
    this.scrollX = 0;
    this.viewW = 800; this.viewH = TL.total + 10;
    this.drag = null;
    this.marquee = null;
    this.pointers = new Map();
    this.selectMode = false;
    this.need = true;
    this.cv.addEventListener('pointerdown', e => this.down(e));
    this.cv.addEventListener('pointermove', e => this.move(e));
    this.cv.addEventListener('pointerup', e => this.up(e));
    this.cv.addEventListener('pointercancel', e => this.up(e, true));
    this.cv.addEventListener('contextmenu', e => e.preventDefault());
    this.cv.addEventListener('wheel', e => this.wheel(e), { passive: false });
    new ResizeObserver(() => this.resize()).observe(wrap);
    this.resize();
  }

  invalidate() { this.need = true; }
  get contentW() { return Math.max(this.viewW, (this.st.duration + 4) * this.st.pps); }
  clampScroll() { this.scrollX = clamp(this.scrollX, 0, Math.max(0, this.contentW - this.viewW)); }
  resize() {
    const r = this.wrap.getBoundingClientRect();
    this.viewW = Math.max(100, r.width); this.viewH = Math.max(50, r.height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.width = Math.round(this.viewW * dpr); this.cv.height = Math.round(this.viewH * dpr);
    this.cv.style.width = this.viewW + 'px'; this.cv.style.height = this.viewH + 'px';
    this.dpr = dpr;
    this.need = true;
  }
  fit() {
    this.st.pps = Math.max(8, (this.viewW - 30) / Math.max(1, this.st.duration));
    this.scrollX = 0;
    this.st.emit('zoom');
  }
  setPPS(v, anchorX = null) {
    const old = this.st.pps;
    const nv = clamp(v, 8, 512);
    const ax = anchorX ?? (this.st.time * old - this.scrollX);
    const tAt = (ax + this.scrollX) / old;
    this.st.pps = nv;
    this.scrollX = tAt * nv - ax;
    this.clampScroll();
    this.st.emit('zoom');
  }
  follow() {
    if (!this.st.playing) return;
    const x = this.st.time * this.st.pps;
    if (x > this.scrollX + this.viewW - 60 || x < this.scrollX) { this.scrollX = Math.max(0, x - 80); this.clampScroll(); this.need = true; }
  }

  // MARK: geometry

  layout() {
    const st = this.st, p = st.project, pps = st.pps;
    const s = st.starts;
    const items = [];
    p.clips.forEach((c, i) => items.push({ kind: 'clip', id: c.id, i, x: s[i] * pps, w: Math.max(6, clipLength(c) * pps), y: TL.videoY + 2, h: TL.video - 4, obj: c, start: s[i] }));
    p.moments.forEach(m => items.push({ kind: 'moment', id: m.id, x: m.start * pps, w: Math.max(14, m.duration * pps), y: TL.momentY + 2, h: TL.small - 4, obj: m, start: m.start }));
    p.titles.forEach(t => items.push({ kind: 'title', id: t.id, x: t.start * pps, w: Math.max(14, t.duration * pps), y: TL.textY + 2, h: TL.small - 4, obj: t, start: t.start }));
    p.music.forEach(m => items.push({ kind: 'music', id: m.id, x: m.start * pps, w: Math.max(14, m.duration * pps), y: TL.musicY + 2, h: TL.music - 4, obj: m, start: m.start }));
    const badges = [];
    for (let i = 0; i + 1 < p.clips.length; i++) {
      const d = transitionLength(p, i);
      badges.push({ i, x: (s[i + 1] + d / 2) * pps, y: TL.videoY + TL.video / 2, kind: p.clips[i].transition.kind });
    }
    return { items, badges };
  }

  hit(x, y, touch) {
    const cx = x + this.scrollX;
    const { items, badges } = this.layout();
    const slop = touch ? 6 : 2;
    for (const b of badges) if (Math.hypot(cx - b.x, y - b.y) < (touch ? 17 : 13)) return { type: 'badge', b };
    if (y < TL.ruler + 2) return { type: 'ruler' };
    if (this.st.project.music.length === 0 && y >= TL.musicY && y < TL.musicY + TL.music && cx - 4 >= 0 && cx < 4 + 104) return { type: 'addMusic' };
    // later items draw on top: search backwards, prefer selected
    const cand = items.filter(it => cx >= it.x - slop && cx <= it.x + it.w + slop && y >= it.y - slop && y <= it.y + it.h + slop);
    cand.sort((a, b) => (this.st.isSelected(b.id) ? 1 : 0) - (this.st.isSelected(a.id) ? 1 : 0));
    const it = cand[0];
    if (!it) return { type: 'empty', lane: this.laneAt(y) };
    const edge = touch ? 16 : 9;
    let part = 'body';
    if (it.kind === 'clip' || it.kind === 'music') {
      if (cx < it.x + edge && it.w > edge * 2.2) part = 'left';
      else if (cx > it.x + it.w - edge && it.w > edge * 2.2) part = 'right';
      else if (it.w <= edge * 2.2 && touch) part = cx > it.x + it.w / 2 ? 'right' : 'body';
    } else if (cx > it.x + it.w - edge && it.w > edge * 1.5) part = 'right';
    return { type: 'item', it, part };
  }
  laneAt(y) {
    if (y >= TL.videoY && y < TL.videoY + TL.video) return 'video';
    if (y >= TL.momentY && y < TL.momentY + TL.small) return 'moment';
    if (y >= TL.textY && y < TL.textY + TL.small) return 'text';
    if (y >= TL.musicY && y < TL.musicY + TL.music) return 'music';
    return null;
  }
  boxHits(r) {
    const { items } = this.layout();
    const hits = [];
    const lanes = { clip: [TL.videoY, TL.video], moment: [TL.momentY, TL.small], title: [TL.textY, TL.small], music: [TL.musicY, TL.music] };
    for (const it of items) {
      const [ly, lh] = lanes[it.kind];
      if (r.x < it.x + it.w && r.x + r.w > it.x && r.y < ly + lh && r.y + r.h > ly) hits.push({ kind: it.kind, id: it.id });
    }
    return hits;
  }

  // MARK: input

  pos(e) { const r = this.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  down(e) {
    e.preventDefault();
    try { this.cv.setPointerCapture(e.pointerId); } catch (err) {}
    const { x, y } = this.pos(e);
    this.pointers.set(e.pointerId, { x, y });
    const touch = e.pointerType !== 'mouse';
    if (this.pointers.size === 2) { // pinch zoom
      clearTimeout(this.lpT);
      this.cancelDrag();
      const [a, b] = [...this.pointers.values()];
      this.drag = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), pps0: this.st.pps, mid: (a.x + b.x) / 2 };
      return;
    }
    if (this.pointers.size > 2) return;
    if (e.button === 2) { this.contextAt(x, y, e); return; }
    if (e.button === 0 && e.ctrlKey && !touch) { this.contextAt(x, y, e); return; }
    const additive = e.shiftKey || e.metaKey || (touch && this.selectMode);
    const h = this.hit(x, y, touch);
    this.drag = { type: 'press', h, x0: x, y0: y, x, y, moved: false, touch, additive, scroll0: this.scrollX, pid: e.pointerId };
    if (touch) {
      clearTimeout(this.lpT);
      this.lpT = setTimeout(() => {
        if (this.drag && this.drag.type === 'press' && !this.drag.moved) { const d = this.drag; this.drag = null; this.contextAt(d.x, d.y, e); }
      }, 520);
    }
    if (h.type === 'ruler') { this.st.pause(); this.st.seek(Math.max(0, x + this.scrollX) / this.st.pps); this.drag.type = 'scrub'; }
    else if (h.type === 'item' && h.part !== 'body') this.beginTrim(h);
  }

  beginTrim(h) {
    const st = this.st, it = h.it;
    const d = this.drag;
    d.type = 'trim'; d.it = it; d.left = h.part === 'left'; d.orig = JSON.parse(JSON.stringify(it.obj));
    if (!st.isSelected(it.id)) st.select({ kind: it.kind, id: it.id });
    if (it.kind === 'moment') st.tab = 'frames';
    if (it.kind === 'title') st.tab = 'text';
  }

  move(e) {
    const pt = this.pointers.get(e.pointerId);
    if (!pt) return;
    const { x, y } = this.pos(e);
    pt.x = x; pt.y = y;
    const d = this.drag;
    if (!d) return;
    if (d.type === 'pinch') {
      if (this.pointers.size < 2) return;
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      this.setPPS(d.pps0 * dist / Math.max(10, d.d0), d.mid);
      return;
    }
    if (e.pointerId !== d.pid) return;
    d.x = x; d.y = y;
    const dx = x - d.x0, dy = y - d.y0;
    if (!d.moved && Math.hypot(dx, dy) > (d.touch ? 8 : 4)) {
      d.moved = true;
      clearTimeout(this.lpT);
      if (d.type === 'press') {
        const h = d.h;
        if (h.type === 'item' && h.part === 'body') {
          d.type = 'move'; d.it = h.it; d.orig = JSON.parse(JSON.stringify(h.it.obj));
          const st = this.st;
          if (!st.isSelected(h.it.id)) st.select({ kind: h.it.kind, id: h.it.id });
          if (h.it.kind === 'moment') st.tab = 'frames';
          if (h.it.kind === 'title') st.tab = 'text';
          if (h.it.kind === 'music') st.tab = 'music';
        } else if (h.type === 'empty' || h.type === 'addMusic' || h.type === 'badge') {
          if (!d.touch || this.selectMode) { d.type = 'box'; d.base = d.additive ? new Set(this.st.selectedIDs) : new Set(); }
          else d.type = 'pan';
        } else d.type = 'pan';
      }
    }
    if (!d.moved && d.type !== 'scrub') return;
    const st = this.st, pps = st.pps;
    switch (d.type) {
      case 'scrub': st.seek(Math.max(0, x + this.scrollX) / pps); break;
      case 'pan': this.scrollX = d.scroll0 - dx; this.clampScroll(); this.need = true; break;
      case 'box': {
        const r = { x: Math.min(d.x0, x) + this.scrollX, y: Math.min(d.y0, y), w: Math.abs(dx), h: Math.abs(dy) };
        this.marquee = r;
        this.autoScroll(x);
        st.boxSelect(this.boxHits(r), d.base);
        this.need = true;
        break;
      }
      case 'move': this.dragMove(d, dx); break;
      case 'trim': this.dragTrim(d, dx); break;
    }
  }
  autoScroll(x) {
    if (x > this.viewW - 20) this.scrollX += 8; else if (x < 20) this.scrollX -= 8;
    this.clampScroll();
  }

  dragMove(d, dx) {
    const st = this.st, it = d.it, o = d.orig, dt = dx / st.pps;
    if (it.kind === 'clip') { d.offset = dx; this.need = true; return; }
    if (it.kind === 'moment') st.modifyMoment(it.id, 'Move moment', m => { m.start = Math.max(0, st.snap(o.start + dt)); });
    else if (it.kind === 'title') st.modifyTitle(it.id, 'Move text', t => { t.start = Math.max(0, st.snap(o.start + dt)); });
    else if (it.kind === 'music') st.modifyMusic(it.id, 'Move music', m => { m.start = Math.max(0, st.snap(o.start + dt)); });
  }
  dragTrim(d, dx) {
    const st = this.st, it = d.it, o = d.orig, dt = dx / st.pps;
    if (it.kind === 'clip') {
      st.modifyClipId(it.id, d.left ? 'Trim start' : 'Trim end', true, c => {
        if (o.freeze != null) c.freeze = Math.max(0.1, o.freeze + (d.left ? -dt : dt));
        else if (d.left) c.sourceIn = clamp(o.sourceIn + dt * o.speed, 0, o.sourceOut - 0.1);
        else c.sourceOut = clamp(o.sourceOut + dt * o.speed, o.sourceIn + 0.1, o.mediaDuration);
      });
    } else if (it.kind === 'music') {
      st.modifyMusic(it.id, d.left ? 'Trim music start' : 'Trim music end', x => {
        if (d.left) {
          const k = clamp(dt, -Math.min(o.start, o.offset), o.duration - 0.5);
          x.start = o.start + k; x.offset = o.offset + k; x.duration = o.duration - k;
        } else {
          const maxLen = o.loop ? 3600 : o.mediaDuration - o.offset;
          x.duration = clamp(o.duration + dt, 0.5, maxLen);
        }
      });
    } else if (it.kind === 'moment') {
      st.modifyMoment(it.id, 'Moment length', m => { m.duration = Math.max(0.05, st.snap(o.start + o.duration + dt) - o.start); });
    } else if (it.kind === 'title') {
      st.modifyTitle(it.id, 'Text length', t => { t.duration = Math.max(0.3, st.snap(o.start + o.duration + dt) - o.start); });
    }
  }

  up(e, cancel = false) {
    this.pointers.delete(e.pointerId);
    clearTimeout(this.lpT);
    const d = this.drag;
    if (!d) return;
    if (d.type === 'pinch') { if (this.pointers.size === 0) this.drag = null; return; }
    if (e.pointerId !== d.pid) return;
    this.drag = null;
    if (cancel) { this.marquee = null; this.need = true; return; }
    const st = this.st;
    if (d.type === 'move' && d.it.kind === 'clip') {
      const it = d.it;
      const center = it.start + clipLength(it.obj) / 2 + (d.offset || 0) / st.pps;
      const s = st.starts;
      let target = 0;
      st.project.clips.forEach((c, j) => { if (c.id !== it.id && s[j] + clipLength(c) / 2 < center) target++; });
      st.moveClip(it.id, target);
    } else if (d.type === 'box') {
      this.marquee = null;
      const n = st.selectedIDs.size;
      if (n > 0) st.flash(`Selected ${n} item${n === 1 ? '' : 's'} — ${d.touch ? 'long-press' : 'right-click'} for options`);
    } else if (d.type === 'press' && !d.moved) this.tap(d);
    this.need = true;
  }
  cancelDrag() { this.drag = null; this.marquee = null; }

  tap(d) {
    const st = this.st, h = d.h;
    if (h.type === 'badge') { this.transitionMenu(h.b, d); return; }
    if (h.type === 'addMusic') { st.tab = 'music'; st.emit(); return; }
    if (h.type === 'empty') { if (!d.additive) st.select(null); return; }
    if (h.type !== 'item') return;
    const it = h.it, sel = { kind: it.kind, id: it.id };
    if (d.additive) { st.click(sel, true); return; }
    st.select(sel);
    if (it.kind === 'clip') { st.pause(); st.seek(it.start + (d.x0 + this.scrollX - it.x) / st.pps); }
    else if (it.kind === 'moment') st.tab = 'frames';
    else if (it.kind === 'title') st.tab = 'text';
    else if (it.kind === 'music') st.tab = 'music';
    st.emit();
  }

  transitionMenu(b, d) {
    const st = this.st;
    const items = Object.values(TRANS).map(k => ({
      label: k.label, icon: k.icon, on: k.id === b.kind,
      action: () => st.edit('Transition', p => { p.clips[b.i].transition.kind = k.id; }),
    }));
    const r = this.cv.getBoundingClientRect();
    this.onMenu(items, r.left + b.x - this.scrollX, r.top + b.y + 14);
  }

  contextAt(x, y, e) {
    const touch = e.pointerType !== 'mouse';
    const h = this.hit(x, y, touch);
    const t = Math.max(0, x + this.scrollX) / this.st.pps;
    let sel = null;
    if (h.type === 'item') sel = { kind: h.it.kind, id: h.it.id };
    if (h.type === 'badge') { this.transitionMenu(h.b, {}); return; }
    const r = this.cv.getBoundingClientRect();
    this.onMenu(null, r.left + x, r.top + y, { sel, t });
  }

  wheel(e) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) { this.setPPS(this.st.pps * Math.exp(-e.deltaY * 0.01), this.pos(e).x); return; }
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    this.scrollX += d;
    this.clampScroll();
    this.need = true;
  }

  // MARK: drawing

  draw() {
    if (!this.need) return;
    this.need = false;
    this.clampScroll();
    const c = this.c, st = this.st, p = st.project, pps = st.pps, W = this.viewW, H = this.viewH;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = C.panel; c.fillRect(0, 0, W, H);
    c.save();
    c.translate(-this.scrollX, 0);
    const x0 = this.scrollX, x1 = this.scrollX + W;
    this.drawRuler(c, x0, x1);
    const { items, badges } = this.layout();
    const dragging = this.drag && this.drag.type === 'move' && this.drag.it.kind === 'clip' ? this.drag : null;
    // video lane
    for (const it of items) if (it.kind === 'clip' && !(dragging && dragging.it.id === it.id)) this.drawClip(c, it, x0, x1, 0);
    for (const b of badges) this.drawBadge(c, b);
    if (dragging) {
      const it = items.find(i => i.id === dragging.it.id);
      if (it) { c.save(); c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 12; this.drawClip(c, it, x0 - 2000, x1 + 2000, dragging.offset || 0); c.restore(); }
    }
    for (const it of items) if (it.kind === 'moment' || it.kind === 'title') this.drawSpan(c, it);
    if (!p.music.length) {
      c.save();
      c.setLineDash([4, 3]); c.strokeStyle = rgbaHex(C.music, 0.5); c.lineWidth = 1;
      rr(c, 4.5, TL.musicY + 4.5, 104, TL.music - 9, 6); c.stroke();
      c.restore();
      const im = iconImg('plus', C.music, 11);
      if (im) c.drawImage(im, 14, TL.musicY + TL.music / 2 - 5.5, 11, 11);
      c.fillStyle = C.music; c.font = '600 10.5px -apple-system, system-ui, sans-serif'; c.textBaseline = 'middle';
      c.fillText('Add music', 30, TL.musicY + TL.music / 2);
    }
    for (const it of items) if (it.kind === 'music') this.drawMusic(c, it);
    if (this.marquee) {
      const r = this.marquee;
      c.fillStyle = rgbaHex(C.accent, 0.12); c.fillRect(r.x, r.y, r.w, r.h);
      c.save(); c.setLineDash([4, 3]); c.strokeStyle = C.accent; c.lineWidth = 1; c.strokeRect(r.x + 0.5, r.y + 0.5, r.w, r.h); c.restore();
    }
    // playhead
    const px = st.time * pps;
    c.fillStyle = C.accent;
    c.fillRect(px - 1, 2, 2, TL.total - 4);
    c.beginPath(); c.moveTo(px - 7, 0); c.lineTo(px + 7, 0); c.lineTo(px, 9); c.closePath(); c.fill();
    c.restore();
    // scrollbar
    const cw = this.contentW;
    if (cw > W + 1) {
      const tw = Math.max(30, W * W / cw), tx = (W - tw) * this.scrollX / (cw - W);
      c.fillStyle = 'rgba(255,255,255,0.16)';
      rr(c, tx + 2, H - 7, tw - 4, 4, 2); c.fill();
    }
  }

  drawRuler(c, x0, x1) {
    const st = this.st, pps = st.pps, fps = st.project.fps;
    c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(x0, 2, x1 - x0, TL.ruler);
    const steps = [1 / fps, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120];
    const major = steps.find(s => s * pps >= 70) || 120;
    const minor = major / 5;
    let i = Math.max(0, Math.floor(x0 / (minor * pps)) - 1);
    i -= i % 5;
    c.font = '500 9.5px ui-monospace, Menlo, monospace'; c.textBaseline = 'middle';
    for (; ; i++) {
      const t = i * minor, x = t * pps;
      if (x > x1) break;
      const isMajor = i % 5 === 0;
      c.fillStyle = `rgba(255,255,255,${isMajor ? 0.35 : 0.15})`;
      c.fillRect(x, isMajor ? 14 : 20, 1, isMajor ? 12 : 6);
      if (isMajor) {
        const label = major < 1 ? t.toFixed(2) : (t >= 60 ? `${Math.floor(t / 60)}:${String(Math.floor(t) % 60).padStart(2, '0')}` : `${Math.round(t)}s`);
        c.fillStyle = C.dim; c.fillText(label, x + 3, 8);
      }
    }
  }

  drawClip(c, it, x0, x1, off) {
    const st = this.st, clip = it.obj, sel = st.isSelected(it.id);
    const x = it.x + off, y = it.y, w = it.w, h = it.h;
    if (x + w < x0 || x > x1) return;
    c.save();
    rr(c, x, y, w, h, 6); c.clip();
    c.fillStyle = C.clipA; c.fillRect(x, y, w, h);
    const ratio = ASPECT[st.project.aspect].ratio;
    const tileW = Math.max(30, h * ratio);
    const k0 = Math.max(0, Math.floor((x0 - x) / tileW)), k1 = Math.min(Math.ceil(w / tileW), Math.ceil((x1 - x) / tileW) + 1);
    for (let k = k0; k < k1; k++) {
      const local = (k + 0.5) * tileW / st.pps;
      const im = thumb(clip.path, sourceTime(clip, local));
      if (!im) continue;
      const tx = x + k * tileW;
      const s = Math.max(tileW / im.width, h / im.height);
      const dw = im.width * s, dh = im.height * s;
      c.save(); c.beginPath(); c.rect(tx, y, tileW, h); c.clip();
      c.drawImage(im, tx + (tileW - dw) / 2, y + (h - dh) / 2, dw, dh);
      c.restore();
    }
    const g = c.createLinearGradient(0, y, 0, y + h / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x, y, w, h / 2);
    // label
    let lx = x + 6;
    c.textBaseline = 'middle';
    const ly = y + 10;
    if (clip.freeze != null) { const im = iconImg('snowflake', '#fff', 10); if (im) c.drawImage(im, lx, ly - 5, 10, 10); lx += 13; }
    c.font = '600 10px -apple-system, system-ui, sans-serif'; c.fillStyle = '#fff';
    c.fillText(clip.name, lx, ly); lx += c.measureText(clip.name).width + 4;
    if (clip.speed !== 1 && clip.freeze == null) {
      c.font = '800 9.5px -apple-system, system-ui, sans-serif'; c.fillStyle = C.accent;
      const s = `${+clip.speed.toFixed(2)}×`; c.fillText(s, lx, ly); lx += c.measureText(s).width + 4;
    }
    if (clip.preset) { c.font = '500 9.5px -apple-system, system-ui, sans-serif'; c.fillStyle = rgbaHex(C.accent, 0.9); c.fillText('· ' + clip.preset, lx, ly); }
    for (const k of clip.keys) {
      const kx = x + k.t * st.pps, ky = y + h - 8;
      c.fillStyle = 'rgba(0,0,0,0.8)';
      c.beginPath(); c.moveTo(kx, ky - 6); c.lineTo(kx + 6, ky); c.lineTo(kx, ky + 6); c.lineTo(kx - 6, ky); c.closePath(); c.fill();
      c.fillStyle = C.accent;
      c.beginPath(); c.moveTo(kx, ky - 4.5); c.lineTo(kx + 4.5, ky); c.lineTo(kx, ky + 4.5); c.lineTo(kx - 4.5, ky); c.closePath(); c.fill();
    }
    c.restore();
    c.lineWidth = sel ? 2 : 1;
    c.strokeStyle = sel ? C.accent : 'rgba(255,255,255,0.12)';
    rr(c, x + 0.5, y + 0.5, w - 1, h - 1, 6); c.stroke();
    // trim handles
    if (w > 16) {
      c.fillStyle = sel ? C.accent : 'rgba(255,255,255,0.35)';
      rr(c, x + 2.5, y + h / 2 - 13, 5, 26, 2); c.fill();
      rr(c, x + w - 7.5, y + h / 2 - 13, 5, 26, 2); c.fill();
    }
  }

  drawBadge(c, b) {
    const cut = b.kind === 'cut';
    c.beginPath(); c.arc(b.x, b.y, 11, 0, Math.PI * 2);
    c.fillStyle = cut ? C.raised : C.accent; c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 1; c.stroke();
    const im = iconImg(TRANS[b.kind].icon, cut ? C.dim : '#000', 11);
    if (im) c.drawImage(im, b.x - 5.5, b.y - 5.5, 11, 11);
  }

  drawSpan(c, it) {
    const st = this.st, sel = st.isSelected(it.id);
    const col = it.kind === 'moment' ? C.moment : C.title;
    const ic = it.kind === 'moment' ? MOM[it.obj.kind].icon : 'text';
    const label = it.kind === 'moment' ? MOM[it.obj.kind].label : it.obj.text;
    const { x, y, w, h } = it;
    rr(c, x, y, w, h, 5);
    c.fillStyle = rgbaHex(col, sel ? 0.55 : 0.32); c.fill();
    c.lineWidth = sel ? 1.5 : 1; c.strokeStyle = sel ? col : rgbaHex(col, 0.5); c.stroke();
    c.save(); rr(c, x, y, w, h, 5); c.clip();
    const im = iconImg(ic, '#fff', 9);
    if (im) c.drawImage(im, x + 6, y + h / 2 - 4.5, 9, 9);
    c.fillStyle = '#fff'; c.font = '600 10px -apple-system, system-ui, sans-serif'; c.textBaseline = 'middle';
    c.fillText(label.replace(/\n/g, ' '), x + 19, y + h / 2);
    c.restore();
  }

  drawMusic(c, it) {
    const st = this.st, m = it.obj, sel = st.isSelected(it.id);
    const { x, y, w, h } = it;
    c.save();
    rr(c, x, y, w, h, 6); c.clip();
    c.fillStyle = rgbaHex(C.music, sel ? 0.34 : 0.2); c.fillRect(x, y, w, h);
    const wv = wave(m.path);
    if (wv && wv.length) {
      c.fillStyle = rgbaHex(C.music, 0.85);
      const vx0 = Math.max(0, this.scrollX - x), vx1 = Math.min(w, this.scrollX + this.viewW - x);
      for (let xx = Math.floor(vx0 / 3) * 3; xx < vx1; xx += 3) {
        let t = m.offset + xx / st.pps;
        if (m.loop && m.mediaDuration > 0.5) t %= m.mediaDuration;
        const idx = Math.floor(t * 25);
        const v = idx >= 0 && idx < wv.length ? wv[idx] : 0;
        const bh = Math.max(1, v * (h - 16));
        c.fillRect(x + xx, y + h / 2 + 5 - bh / 2, 1.5, bh);
      }
    }
    const im = iconImg('music', '#fff', 9);
    if (im) c.drawImage(im, x + 6, y + 4, 9, 9);
    c.fillStyle = '#fff'; c.font = '600 10px -apple-system, system-ui, sans-serif'; c.textBaseline = 'middle';
    c.fillText(m.name, x + 19, y + 9);
    if (m.loop) { const li = iconImg('repeat', '#fff', 9); if (li) c.drawImage(li, x + 23 + c.measureText(m.name).width, y + 4.5, 9, 9); }
    c.restore();
    c.lineWidth = sel ? 1.5 : 1; c.strokeStyle = sel ? C.music : rgbaHex(C.music, 0.4);
    rr(c, x + 0.5, y + 0.5, w - 1, h - 1, 6); c.stroke();
  }
}
