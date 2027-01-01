// 2D overlay: title, shop, run-up, fall HUD, X-ray results, toasts, feed, floaters, and the touch controls.
// Drawn on a canvas in virtual units (about 1300 x 900), y down.
import { maps, heights, heightCosts, heightMult, upgrades, abilities, injuryLabel, injuryColor } from './data.js';
import { bones, byRegion, regionCenter, decorations, polysToPath2D } from './skeleton.js';
import { RNG, money, grouped, fmtG } from './util.js';

const FONT = '"Avenir Next", "AvenirNext-Medium", Avenir, "Helvetica Neue", Helvetica, Arial, sans-serif';
const HEAVY = 800, BOLD = 700, DEMI = 600, MED = 500;
const rgba = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
const white = (w, a = 1) => `rgba(${Math.round(w * 255)},${Math.round(w * 255)},${Math.round(w * 255)},${a})`;
const GREEN = [0.55, 1, 0.45], GOLD = [1, 0.84, 0.3], BLUE = [0.5, 0.85, 1], RED = [0.9, 0.45, 0.4];
const injCss = injuryColor.map((c) => rgba(c));

const bonePaths = bones.map((b) => polysToPath2D(b.polys));
const decoPaths = decorations.map((d) => polysToPath2D([d]));

function rrect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/// A lightbox with all 206 bones, each its own shape (skeleton coordinates, y up).
class XRay {
  constructor(title) {
    this.title = title;
    this.shown = new Int8Array(bones.length);
    this.flashUntil = new Float64Array(bones.length);
    this.markers = [];
  }
  set(states, flash, now) {
    for (let i = 0; i < bones.length; i++) {
      if (this.shown[i] === states[i]) continue;
      this.shown[i] = states[i];
      if (flash) this.flashUntil[i] = now + 0.35;
    }
  }
  reset() { this.shown.fill(0); this.flashUntil.fill(0); this.markers = []; }
  draw(ctx, cx, cy, sc, now) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);
    // background (in y-down local units: sk rect y -380..260 -> -260..380)
    rrect(ctx, -170, -260, 340, 640, 18);
    ctx.fillStyle = rgba([0.2, 0.31, 0.43], 0.94); ctx.fill();
    ctx.strokeStyle = rgba([0.7, 0.85, 1], 0.5); ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = white(1, 0.05);
    for (let k = 0; k < 12; k++) ctx.fillRect(-168, 378 - k * 53 - 1, 336, 1);
    if (this.title) {
      ctx.fillStyle = rgba([0.75, 0.9, 1], 0.8);
      ctx.textBaseline = 'middle';
      ctx.font = `${HEAVY} 15px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText('X-RAY  ·  206 BONES', -150, -236);
      ctx.font = `${HEAVY} 20px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('R', -145, 355); ctx.fillText('L', 145, 355);
    }
    ctx.scale(1, -1);
    for (let i = 0; i < bones.length; i++) {
      const s = this.shown[i];
      ctx.fillStyle = injCss[s];
      ctx.fill(bonePaths[i], bones[i].evenodd ? 'evenodd' : 'nonzero');
    }
    for (const d of decoPaths) { ctx.fillStyle = rgba([0.1, 0.13, 0.19]); ctx.fill(d); }
    for (let i = 0; i < bones.length; i++) {
      const s = this.shown[i];
      ctx.lineWidth = bones[i].lw;
      ctx.strokeStyle = now < this.flashUntil[i] ? rgba([1, 0.9, 0.3]) : (s === 4 ? rgba([1, 0.3, 0.25], 0.9) : white(1, 0.5));
      ctx.stroke(bonePaths[i]);
    }
    // markers (results)
    for (const m of this.markers) {
      const age = now - m.born - m.delay;
      if (age < 0) continue;
      const k = Math.min(1, 0.1 + 0.9 * age / 0.18);
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r * k, 0, Math.PI * 2);
      ctx.fillStyle = rgba([1, 0.85, 0.2], 0.12); ctx.fill();
      ctx.strokeStyle = rgba([1, 0.85, 0.2], 0.95); ctx.lineWidth = 2.5; ctx.stroke();
      if (m.count > 1 && k >= 1) {
        ctx.save(); ctx.scale(1, -1);
        ctx.font = `${HEAVY} 13px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillStyle = white(0, 0.65); ctx.fillText('×' + m.count, m.x + m.r + 2 + 1.5, -(m.y + m.r * 0.6) + 2);
        ctx.fillStyle = rgba([1, 0.9, 0.3]); ctx.fillText('×' + m.count, m.x + m.r + 2, -(m.y + m.r * 0.6));
        ctx.restore();
      }
    }
    ctx.restore();
  }
}

export class HUD {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mode = 'title';
    this.now = 0;
    this.W = 1300; this.H = 900; this.k = 1;
    this.touch = false;
    this.savedUntil = 0;
    this.toastText = ''; this.toastSub = ''; this.toastColor = [1, 1, 1]; this.toastStart = -9; this.toastDur = 1.2;
    this.feed = [];
    this.floaters = [];
    this.mini = new XRay(false);
    this.xray = new XRay(true);
    this.res = null; this.resShownAt = 0; this.resCashShown = 0; this.resCashTarget = 0;
    this.hits = [];
    this.controls = [];
  }

  resize(cssW, cssH, dpr) {
    this.canvas.width = Math.round(cssW * dpr); this.canvas.height = Math.round(cssH * dpr);
    this.canvas.style.width = cssW + 'px'; this.canvas.style.height = cssH + 'px';
    this.dpr = dpr;
    // virtual units: keep about 900 tall, never wider than needed for the 1000 px shop
    this.k = Math.min(1, cssH / 900, cssW / 1250);
    this.W = cssW / this.k; this.H = cssH / this.k;
    this.cssW = cssW; this.cssH = cssH;
  }
  /// CSS px -> virtual units
  toV(x, y) { return [x / this.k, y / this.k]; }

  setMode(m) {
    this.mode = m;
    if (m !== 'fall') { this.feed = []; this.floaters = []; }
  }
  flashSaved() { this.savedUntil = this.now + 1.5; }
  showToast(big, sub = '', color = [1, 1, 1], dur = 1.2) {
    this.toastText = big; this.toastSub = sub; this.toastColor = color; this.toastStart = this.now; this.toastDur = dur;
  }
  feedEvent(text, cash, color) { this.feed.unshift({ text, cash, color, born: this.now }); if (this.feed.length > 9) this.feed.length = 9; }
  floater(text, wp, color, size = 22) { const f = { text, wp, color, size, born: this.now, x: -1, y: -1, hidden: true }; this.floaters.push(f); return f; }

  showResults(r) {
    this.xray.reset();
    this.xray.set(r.states, false, this.now);
    const byReg = new Map();
    for (const h of r.hits) { const v = byReg.get(h.region) || [0, 0]; v[0]++; v[1] += h.severity; byReg.set(h.region, v); }
    const rng = new RNG(7);
    for (const [reg, v] of byReg) {
      const c = regionCenter[reg];
      const rad = Math.min(26, 7 + Math.sqrt(v[1]) * 1.2);
      this.xray.markers.push({ x: c[0] + rng.range(-4, 4), y: c[1] + rng.range(-4, 4), r: rad, count: v[0], born: this.now, delay: 0.3 + rng.range(0, 1.2) });
    }
    const counts = [0, 0, 0, 0, 0];
    for (const s of r.states) counts[s]++;
    this.res = { r, counts };
    this.resCashTarget = r.cash + r.bonus; this.resCashShown = 0; this.resShownAt = this.now;
    const lines = [];
    const line = (t, c, s = 18) => lines.push({ t, c, s });
    line(`${Math.round(r.height)} m cliff  ·  ${r.time.toFixed(1)} s  ·  top speed ${Math.round(r.topSpeed)} m/s`, [0.85, 0.85, 0.85], 16);
    line(`${counts[3] + counts[4]} of 206 bones broken`, [1, 1, 1], 22);
    line(`Shattered: ${counts[4]}     Broken: ${counts[3]}`, [1, 0.45, 0.4]);
    line(`Cracked: ${counts[2]}     Bruised: ${counts[1]}     Untouched: ${counts[0]}`, [1, 0.7, 0.65], 16);
    if (r.bestCombo > 1) line(`Best combo: ×${r.bestCombo}`, [1, 0.8, 0.2]);
    if (r.bonus > 0) line(`SKELETON BONUS  +${money(r.bonus)}`, [1, 0.85, 0.3]);
    const idx = Array.from(r.damage.keys()).sort((a, b) => r.damage[b] - r.damage[a]).slice(0, 4).filter((i) => r.damage[i] > 38);
    if (idx.length) {
      line('Worst:', [0.8, 0.8, 0.8], 14);
      for (const w of idx) line(`   ${bones[w].name} — ${injuryLabel[r.states[w]].toLowerCase()}`, [0.78, 0.78, 0.78], 14);
    }
    this.res.lines = lines;
  }

  // ------------------------------------------------------------ drawing helpers

  text(t, x, y, size, weight, color, align = 'center', shadow = true, alpha = 1) {
    if (!t) return 0;
    const c = this.ctx;
    c.font = `${weight} ${size}px ${FONT}`;
    c.textAlign = align; c.textBaseline = 'middle';
    if (shadow) { c.fillStyle = `rgba(0,0,0,${0.65 * alpha})`; c.fillText(t, x + size * 0.035 + 0.5, y + size * 0.05 + 0.5); }
    c.fillStyle = typeof color === 'string' ? color : rgba(color, alpha);
    c.fillText(t, x, y);
    return c.measureText(t).width;
  }
  hitRect(name, x, y, w, h) { this.hits.push({ name, x, y, w, h }); }
  hit(vx, vy) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (vx >= h.x && vx <= h.x + h.w && vy >= h.y && vy <= h.y + h.h) return h.name;
    }
    return null;
  }

  // ------------------------------------------------------------ touch controls layout

  /// Controls for the current phase, in virtual units: { id, x, y, r, label, kind, key }
  layoutControls(phase, s) {
    const W = this.W, H = this.H, out = [];
    if (!this.touch) return out;
    const btn = (id, x, y, r, label, o = {}) => out.push({ id, x, y, r, label, kind: 'btn', ...o });
    const pill = (id, x, y, w, h, label, o = {}) => out.push({ id, x, y, w, h, label, kind: 'pill', ...o });
    if (phase === 'title' || phase === 'shop' || phase === 'results') {
      pill('music', W - 96, H - 26, 160, 40, s.musicOn ? '♪  MUSIC ON' : '♪  MUSIC OFF', { small: true });
    }
    if (phase === 'shop') pill('title', 96, H - 26, 150, 40, '◀  TITLE', { small: true });
    if (phase === 'ready') {
      btn('left', 120, H - 150, 62, '◀', { hold: true });
      btn('right', 270, H - 150, 62, '▶', { hold: true });
      btn('run', W - 150, H - 170, 92, 'RUN', { hold: true, sub: 'hold' });
      btn('jump', W - 350, H - 120, 66, 'JUMP', { accent: true });
      pill('back', 120, H - 40, 170, 40, '◀  SHOP', { small: true });
    }
    if (phase === 'falling' || phase === 'resting') {
      out.push({ id: 'stick', kind: 'stick', x: 160, y: H - 165, r: 100, label: 'FLIP / ROLL' });
      btn('starfish', W - 140, H - 165, 82, 'STARFISH', { hold: true, small: true });
      btn('tuck', W - 310, H - 110, 56, 'TUCK', { hold: true, small: true });
      btn('fast', W - 130, H - 345, 52, '⏩', { hold: true, sub: 'fast' });
      btn('cam', W - 270, H - 280, 44, 'CAM', { small: true });
      pill('giveup', W / 2 + 230, H - 30, 150, 38, 'GIVE UP', { small: true });
    }
    if (phase === 'stuck') {
      btn('wriggle', W / 2 - 130, H - 220, 80, 'WRIGGLE', { accent: true, small: true });
      btn('finish', W / 2 + 130, H - 220, 66, 'FINISH', { small: true });
      out.push({ id: 'stick', kind: 'stick', x: 160, y: H - 165, r: 100, label: 'FLIP / ROLL' });
    }
    if (phase === 'results') {
      pill('again', W * 0.62, H - 92, 250, 60, 'FALL AGAIN', { accent: true });
      pill('toshop', W * 0.62 + 290, H - 92, 200, 60, 'SHOP');
    }
    return out;
  }

  drawControls(held, stick) {
    const c = this.ctx;
    for (const ct of this.controls) {
      const on = held.has(ct.id);
      if (ct.kind === 'stick') {
        c.beginPath(); c.arc(ct.x, ct.y, ct.r, 0, Math.PI * 2);
        c.fillStyle = white(0, 0.28); c.fill();
        c.strokeStyle = white(1, 0.35); c.lineWidth = 3; c.stroke();
        for (const [dx, dy, t] of [[0, -1, '▲'], [0, 1, '▼'], [-1, 0, '◀'], [1, 0, '▶']]) this.text(t, ct.x + dx * ct.r * 0.72, ct.y + dy * ct.r * 0.72, 18, HEAVY, white(1, 0.45), 'center', false);
        const kx = ct.x + (stick ? stick[0] : 0) * ct.r * 0.6, ky = ct.y + (stick ? stick[1] : 0) * ct.r * 0.6;
        c.beginPath(); c.arc(kx, ky, ct.r * 0.42, 0, Math.PI * 2);
        c.fillStyle = on ? white(1, 0.55) : white(1, 0.3); c.fill();
        c.strokeStyle = white(1, 0.7); c.lineWidth = 2; c.stroke();
        this.text(ct.label, ct.x, ct.y - ct.r - 16, 13, BOLD, white(1, 0.75));
      } else if (ct.kind === 'btn') {
        c.beginPath(); c.arc(ct.x, ct.y, ct.r, 0, Math.PI * 2);
        c.fillStyle = ct.accent ? rgba([0.85, 0.15, 0.1], on ? 0.95 : 0.75) : (on ? white(1, 0.45) : white(0, 0.38));
        c.fill();
        c.strokeStyle = ct.accent ? rgba([1, 0.8, 0.6], 0.9) : white(1, on ? 0.9 : 0.5); c.lineWidth = 3; c.stroke();
        const fs = ct.small ? Math.min(19, ct.r * 0.34) : Math.min(30, ct.r * 0.5);
        this.text(ct.label, ct.x, ct.y - (ct.sub ? 7 : 0), fs, HEAVY, [1, 1, 1]);
        if (ct.sub) this.text(ct.sub, ct.x, ct.y + fs * 0.75, 12, BOLD, white(1, 0.7), 'center', false);
      } else if (ct.kind === 'pill') {
        rrect(c, ct.x - ct.w / 2, ct.y - ct.h / 2, ct.w, ct.h, ct.h / 2);
        c.fillStyle = ct.accent ? rgba([0.85, 0.15, 0.1], on ? 1 : 0.85) : (on ? white(1, 0.4) : white(0, 0.5));
        c.fill();
        c.strokeStyle = ct.accent ? rgba([1, 0.8, 0.6]) : white(1, 0.45); c.lineWidth = 2; c.stroke();
        this.text(ct.label, ct.x, ct.y, ct.small ? 14 : 22, HEAVY, [1, 1, 1], 'center', !ct.small);
      }
    }
  }

  controlAt(vx, vy, slop = 1.15) {
    for (const ct of this.controls) {
      if (ct.kind === 'pill') { if (Math.abs(vx - ct.x) <= ct.w / 2 + 6 && Math.abs(vy - ct.y) <= ct.h / 2 + 6) return ct; } else if (Math.hypot(vx - ct.x, vy - ct.y) <= ct.r * slop) return ct;
    }
    // ability slots are touch targets too
    for (const h of this.hits) if (h.name.startsWith('slot:') && vx >= h.x && vx <= h.x + h.w && vy >= h.y && vy <= h.y + h.h) return { id: h.name, kind: 'slot' };
    return null;
  }

  // ------------------------------------------------------------ per frame

  draw(s, dt, project, held, stick) {
    this.now += dt;
    const c = this.ctx, W = this.W, H = this.H;
    c.setTransform(this.dpr * this.k, 0, 0, this.dpr * this.k, 0, 0);
    c.clearRect(0, 0, W, H);
    this.hits = [];
    this.controls = this.layoutControls(s.phase, s);
    const m = this.mode;
    // floaters under everything else
    if (m === 'fall') this.drawFloaters(project);
    if (m === 'title') this.drawTitle();
    else if (m === 'shop') this.drawShop(s);
    else if (m === 'ready') this.drawReady(s);
    else if (m === 'fall') this.drawFall(s);
    else if (m === 'results') this.drawResults(s);
    // common
    if (m !== 'title') this.text(money(s.money), 28, 42, 40, HEAVY, GREEN, 'left');
    if (m !== 'title' && m !== 'results') this.text(`${maps[s.mapIdx].name}  ·  ${grouped(heights[s.heightIdx])} m  ·  ×${fmtG(maps[s.mapIdx].mult)} cash`, 30, 76, 15, DEMI, white(0.92), 'left');
    const sa = Math.max(0, Math.min(1, (this.savedUntil - this.now) * 2));
    if (sa > 0) this.text('SAVED', W - 24, 28, 13, BOLD, [0.6, 1, 0.6], 'right', true, sa);
    if (!this.touch) this.text(`M  music ${s.musicOn ? 'on' : 'off'}`, W - 24, H - 20, 12, DEMI, white(0.8), 'right');
    if (s.prompt) {
      c.font = `${BOLD} 20px ${FONT}`;
      const w = c.measureText(s.prompt).width + 40;
      rrect(c, W / 2 - w / 2, H - 92 - 38, w, 38, 10); c.fillStyle = white(0, 0.55); c.fill();
      this.text(s.prompt, W / 2, H - 110, 20, BOLD, [1, 1, 1]);
    }
    if (s.controls && !this.touch) this.text(s.controls, W / 2, H - 30, 13, DEMI, white(0.85));
    const ta = this.now - this.toastStart;
    const a = ta < this.toastDur ? 1 : Math.max(0, 1 - (ta - this.toastDur) * 3);
    if (a > 0 && this.toastText) {
      const sc = ta < 0.15 ? 1.6 - 0.6 * (ta / 0.15) : 1;
      c.save(); c.translate(W / 2, H * 0.38); c.scale(sc, sc);
      this.text(this.toastText, 0, 0, 72, HEAVY, this.toastColor, 'center', true, a);
      c.restore();
      this.text(this.toastSub, W / 2, H * 0.38 + 56, 22, BOLD, [1, 1, 1], 'center', true, a);
    }
    this.drawControls(held, stick);
  }

  drawTitle() {
    const c = this.ctx, W = this.W, H = this.H;
    const ly = H * 0.36 - Math.sin(this.now * 1.3) * 6;
    c.save(); c.translate(W / 2, ly);
    c.font = `${HEAVY} 140px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const [dx, dy, col] of [[0, 12, rgba([0.3, 0.02, 0.03])], [0, 7, rgba([0.55, 0.05, 0.06])], [-4, 0, white(0.02)], [4, 0, white(0.02)], [0, -4, white(0.02)], [0, 4, white(0.02)]]) {
      c.fillStyle = col; c.fillText('BONEFALL', dx, dy);
    }
    c.fillStyle = rgba([0.96, 0.94, 0.86]); c.fillText('BONEFALL', 0, 0);
    c.beginPath(); c.moveTo(-40, -70);
    for (const [x, y] of [[-22, -38], [-36, -14], [-8, 6], [-20, 30], [4, 52], [-6, 72]]) c.lineTo(x, y);
    c.strokeStyle = white(0.02); c.lineWidth = 6; c.lineJoin = 'miter'; c.stroke();
    c.restore();
    this.text('Run. Jump. Break all 206 bones. Get paid.', W / 2, ly + 110, 24, BOLD, [1, 0.85, 0.7]);
    this.text(this.touch ? 'TAP TO START' : 'CLICK OR PRESS SPACE', W / 2, H * 0.78, 22, HEAVY, [1, 1, 1], 'center', true, 0.55 + 0.45 * Math.sin(this.now * 3));
  }

  drawShop(s) {
    const c = this.ctx, W = this.W, H = this.H;
    const ox = Math.max(30, W / 2 - 500), oy = 120;
    c.save(); c.translate(ox, oy);
    rrect(c, -24, -35, 1044, 690, 18);
    c.fillStyle = white(0.03, 0.74); c.fill(); c.strokeStyle = white(1, 0.15); c.lineWidth = 1.5; c.stroke();
    for (const [t, x] of [['CLIFFS', 4], ['HEIGHT', 404], ['UPGRADES', 654]]) this.text(t, x, 0, 20, HEAVY, [1, 0.8, 0.5], 'left');
    const row = (name, x, y, w, h, label, info, labelCol, infoCol, sel, cursor, hover) => {
      rrect(c, x, y - h / 2, w, h, 8);
      c.fillStyle = sel ? rgba([0.2, 0.45, 0.2], 0.6) : (cursor || hover ? white(1, 0.16) : white(0, 0.4));
      c.fill();
      c.strokeStyle = cursor ? rgba(GOLD) : white(1, 0.1); c.lineWidth = cursor ? 2.5 : 1; c.stroke();
      this.text(label, x + 12, y, 16, BOLD, labelCol, 'left', false);
      this.text(info, x + w - 10, y, 14, DEMI, infoCol, 'right', false);
      this.hitRect(name, ox + x, oy + y - h / 2, w, h);
    };
    for (let i = 0; i < maps.length; i++) {
      const mp = maps[i], owned = s.ownedMaps[i], sel = i === s.mapIdx;
      const mult = '×' + fmtG(mp.mult);
      row('map:' + i, 0, 36 + i * 34, 380, 30, `${i + 1}.  ${mp.name}`, owned ? (sel ? '✓  ' + mult : mult) : `${money(mp.cost)}  ${mult}`,
        owned ? [1, 1, 1] : [0.6, 0.6, 0.6], owned ? (sel ? GREEN : [0.8, 0.8, 0.8]) : (s.money >= mp.cost ? GOLD : RED),
        sel, s.cursorCol === 0 && s.cursorRow === i, s.hover === 'map:' + i);
    }
    for (let i = 0; i < heights.length; i++) {
      const owned = s.ownedHeights[i], sel = i === s.heightIdx;
      row('h:' + i, 400, 36 + i * 34, 230, 30, `${grouped(heights[i])} m`, owned ? (sel ? '✓' : '×' + heightMult(heights[i]).toFixed(1)) : money(heightCosts[i]),
        owned ? [1, 1, 1] : [0.6, 0.6, 0.6], owned ? (sel ? GREEN : [0.8, 0.8, 0.8]) : (s.money >= heightCosts[i] ? GOLD : RED),
        sel, s.cursorCol === 1 && s.cursorRow === i, s.hover === 'h:' + i);
    }
    for (let i = 0; i < upgrades.length; i++) {
      const u = upgrades[i], lvl = s.upLevels[i], maxed = lvl >= u.max, y = 38 + i * 41;
      row('up:' + i, 650, y, 340, 36, u.name, maxed ? 'MAX' : money(u.costs[lvl]), [1, 1, 1], maxed ? GREEN : (s.money >= u.costs[lvl] ? GOLD : RED),
        false, s.cursorCol === 2 && s.cursorRow === i, s.hover === 'up:' + i);
      for (let k = 0; k < u.max; k++) {
        rrect(c, 650 + 150 + k * 14, y - 4, 11, 8, 2);
        c.fillStyle = k < lvl ? rgba([0.4, 0.9, 0.35]) : white(1, 0.08); c.fill();
        c.strokeStyle = white(1, 0.3); c.lineWidth = 1; c.stroke();
      }
    }
    this.text(this.touch ? 'ABILITIES  (tap the slots while falling)' : 'ABILITIES  (keys 1-7 while falling)', 654, 38 + 5 * 41 - 4, 16, HEAVY, BLUE, 'left');
    for (let i = 0; i < abilities.length; i++) {
      const a = abilities[i], owned = !!s.ownedAbilities[i];
      row('ab:' + i, 650, 38 + 5 * 41 + 30 + i * 37, 340, 32, `${i + 1}  ${a.name}`, owned ? (i === 6 ? 'OWNED' : `OWNED ×${a.uses}`) : money(a.cost),
        owned ? [1, 1, 1] : [0.65, 0.65, 0.65], owned ? BLUE : (s.money >= a.cost ? GOLD : RED),
        owned, s.cursorCol === 2 && s.cursorRow === upgrades.length + i, s.hover === 'ab:' + i);
    }
    const mp = maps[s.cursorCol === 0 ? s.cursorRow : s.mapIdx];
    let blurb = `${mp.name}: ${mp.blurb}`;
    let focusUp = s.cursorCol === 2 ? s.cursorRow : null;
    if (s.hover && s.hover.startsWith('up:')) focusUp = +s.hover.slice(3);
    if (s.hover && s.hover.startsWith('ab:')) focusUp = upgrades.length + +s.hover.slice(3);
    if (focusUp !== null) {
      if (focusUp < upgrades.length) blurb = `${upgrades[focusUp].name}: ${upgrades[focusUp].desc}`;
      else { const a = abilities[focusUp - upgrades.length]; blurb = `${a.name} (${this.touch ? 'slot' : 'key'} ${focusUp - upgrades.length + 1}): ${a.desc}. ${a.uses} use${a.uses > 1 ? 's' : ''} per fall.`; }
    }
    const tags = [];
    if (mp.sharp > 0.4) tags.push('sharp rocks');
    if (mp.friction < 0.3) tags.push('slippery');
    if (mp.hardness > 1.2) tags.push('hard ground');
    if (mp.rockDensity > 0.15) tags.push('lots of boulders');
    this.text(blurb, 4, 36 + 15 * 34 + 4, 17, BOLD, [1, 1, 1], 'left');
    this.text(`Cash ×${fmtG(mp.mult)} per bone` + (tags.length ? '  ·  ' + tags.join(' · ') : '') + `   ·   height bonus ×${heightMult(heights[s.heightIdx]).toFixed(1)}`, 4, 36 + 15 * 34 + 30, 14, DEMI, white(0.85), 'left');
    this.text(`Falls: ${s.falls}   ·   Best fall: ${money(s.bestFall)}   ·   Bones broken all-time: ${s.totalBones}`, 4, 36 + 15 * 34 + 54, 13, DEMI, white(0.75), 'left');
    c.restore();
    // GO button
    const pulse = s.hover === 'jump' || s.cursorCol === 3 ? 1.08 : 1 + 0.03 * Math.sin(this.now * 4);
    c.save(); c.translate(W / 2, H - 76); c.scale(pulse, pulse);
    rrect(c, -150, -34, 300, 68, 16);
    c.fillStyle = rgba([0.85, 0.15, 0.1]); c.fill();
    c.strokeStyle = s.cursorCol === 3 ? rgba(GOLD) : rgba([1, 0.8, 0.6]); c.lineWidth = 3; c.stroke();
    this.text(this.touch ? 'GO!' : 'GO!  SPACE', 0, 0, 30, HEAVY, [1, 1, 1]);
    c.restore();
    this.hitRect('jump', W / 2 - 150, H - 76 - 34, 300, 68);
  }

  drawReady(s) {
    const c = this.ctx, W = this.W, H = this.H;
    const p = Math.min(1, s.runSpeed / Math.max(0.1, s.runMax));
    c.save(); c.translate(W / 2, H - 150);
    rrect(c, -200, -12, 400, 24, 12); c.fillStyle = white(0, 0.55); c.fill(); c.strokeStyle = white(1, 0.6); c.lineWidth = 2; c.stroke();
    rrect(c, -198, -10, Math.max(1, 396 * p), 20, 10); c.fillStyle = rgba([0.4 + 0.6 * p, 1 - 0.6 * p, 0.15]); c.fill();
    this.text(`SPEED ${s.runSpeed.toFixed(1)} m/s`, 0, -28, 14, HEAVY, [1, 1, 1]);
    c.restore();
    const e = s.toEdge;
    this.text(e < 4 && e > 0 ? 'JUMP!' : `${Math.round(Math.max(0, e))} m to the edge`, W / 2, H * 0.28, 30, HEAVY, [1, 0.85, 0.3], 'center', true, e < 4 ? 0.6 + 0.4 * Math.sin(this.now * 20) : 1);
  }

  drawFall(s) {
    const c = this.ctx, W = this.W, H = this.H;
    this.text('+' + money(s.fallCash), W / 2, 50, 46, HEAVY, GREEN);
    this.text(`${s.broken} of 206 bones broken  ·  ${s.shattered} shattered  ·  ${s.hurt} hurt`, W / 2, 90, 18, BOLD, [1, 1, 1]);
    if (s.combo > 1) this.text(`COMBO ×${s.combo}`, W / 2, 128, 28, HEAVY, [1, 0.8, 0.2]);
    this.text(s.effects, W / 2, 162, 20, HEAVY, BLUE);
    this.text(`${Math.round(s.speed)} m/s`, W - 28, 110, 26, HEAVY, [1, 1, 1], 'right');
    this.text((s.warp > 1.5 ? `⏩ ×${Math.round(s.warp)}   ` : '') + `${grouped(Math.max(0, s.altitude))} m above the rocks`, W - 28, 138, 15, DEMI, white(0.85), 'right');
    // ability bar
    const owned = s.abilities.filter((a) => a[0]).length;
    const sw = this.touch ? 96 : 124, sp = this.touch ? 102 : 132, by = this.touch ? H - 92 : H - 80;
    const bx = this.touch ? W / 2 : W / 2 + 60;
    let shown = 0;
    for (let i = 0; i < abilities.length; i++) {
      const [own, uses] = s.abilities[i] || [false, 0];
      if (!own) continue;
      const x = bx + shown * sp - (owned - 1) * sp / 2;
      shown++;
      const a = uses > 0 ? 1 : 0.5;
      rrect(c, x - sw / 2, by - 22, sw, 44, 8);
      c.fillStyle = white(0, 0.5 * a); c.fill(); c.strokeStyle = rgba(BLUE, 0.6 * a); c.lineWidth = 1.5; c.stroke();
      const nm = this.touch ? abilities[i].name : `${i + 1}  ${abilities[i].name}`;
      this.text(nm, x, by - 7, this.touch ? 11 : 12, BOLD, [1, 1, 1], 'center', false, a);
      const txt = i === 6 ? (uses > 0 ? `FUEL ${uses}%` : 'empty') : (uses > 0 ? `×${uses}` : 'used');
      this.text(txt, x, by + 10, 12, HEAVY, uses > 0 ? BLUE : [0.5, 0.5, 0.5], 'center', false, a);
      this.hitRect('slot:' + i, x - sw / 2, by - 22, sw, 44);
    }
    // feed
    this.feed.forEach((f, k) => {
      const age = this.now - f.born;
      const al = age < 5 ? 1 : Math.max(0, 1 - (age - 5));
      if (al <= 0) return;
      const sc = age < 0.12 ? 1.2 - 0.2 * age / 0.12 : 1;
      c.save(); c.translate(W - 28, 180 + k * 34); c.scale(sc, sc); c.globalAlpha = al;
      rrect(c, -380, -15, 380, 30, 7); c.fillStyle = white(0, 0.5); c.fill(); c.strokeStyle = rgba(f.color, 0.8); c.lineWidth = 1.5; c.stroke();
      const tc = f.color === injuryColor[4] || f.color === injuryColor[3] ? [1, 0.45, 0.4] : f.color;
      this.text(f.text, -368, 0, 14, BOLD, tc, 'left', false);
      this.text(f.cash, -10, 0, 15, HEAVY, GREEN, 'right', false);
      c.restore();
    });
    // mini x-ray
    const ms = Math.min(0.42, (H - 200) / 640 * 0.6);
    const mx = 20 + 170 * ms;
    const my = this.touch ? 100 + 260 * ms : H - (60 + 380 * ms) + 120 * ms;
    // XRay.draw takes the centre of the sk node: local y-down box spans -260..380
    this.mini.draw(c, mx, this.touch ? 100 + 260 * ms : H - 60 - 380 * ms, ms, this.now);
    void my;
  }

  drawFloaters(project) {
    const c = this.ctx;
    this.floaters = this.floaters.filter((f) => this.now - f.born < 1.22);
    for (const f of this.floaters) {
      const sp = project(f.wp);
      if (!sp) continue;
      const age = this.now - f.born;
      const sc = age < 0.12 ? 0.4 + 0.6 * age / 0.12 : 1;
      const al = age < 0.6 ? 1 : Math.max(0, 1 - (age - 0.6) / 0.5);
      const x = sp[0] / this.k, y = sp[1] / this.k - age * 60;
      c.save(); c.translate(x, y); c.scale(sc, sc);
      this.text(f.text, 0, 0, f.size, HEAVY, f.color, 'center', true, al);
      c.restore();
    }
  }

  drawResults(s) {
    const c = this.ctx, W = this.W, H = this.H;
    const sc = Math.min(1, (H - 60) / 660);
    const xx = Math.max(200 * sc, W * 0.3), xy = H / 2 - 50 * sc;
    const rx = xx + 210 * sc;
    const ry = H / 2 - 200;
    rrect(c, rx - 24, H / 2 - 250, Math.min(640, W - rx - 10), 540, 16);
    c.fillStyle = white(0.02, 0.6); c.fill(); c.strokeStyle = white(1, 0.12); c.lineWidth = 1; c.stroke();
    this.xray.draw(c, xx, xy, sc, this.now);
    if (!this.res) return;
    const r = this.res.r;
    const t = this.now - this.resShownAt;
    if (t > 0.4 && this.resCashShown < this.resCashTarget) this.resCashShown = Math.min(this.resCashTarget, this.resCashShown + Math.max(1, Math.floor(this.resCashTarget / 50)));
    this.text(r.record ? 'NEW RECORD FALL!' : 'X-RAY REPORT', rx, ry - 20, 30, HEAVY, [1, 0.85, 0.6], 'left');
    this.text('+' + money(this.resCashShown), rx, ry + 40, 64, HEAVY, GREEN, 'left');
    let y = ry + 100;
    for (const l of this.res.lines) { this.text(l.t, rx, y, l.s, BOLD, l.c, 'left'); y += l.s + 10; }
    for (let k = 0; k < 5; k++) {
      const lx = rx + k * 104, ly = ry + 410;
      rrect(c, lx, ly - 8, 26, 16, 4); c.fillStyle = injCss[k]; c.fill(); c.strokeStyle = white(1, 0.5); c.lineWidth = 1; c.stroke();
      this.text(injuryLabel[k], lx + 32, ly, 12, BOLD, white(0.9), 'left', false);
    }
    if (!this.touch) this.text('SPACE  fall again     ⏎  shop', rx, ry + 460, 18, BOLD, [1, 1, 1], 'left');
  }
}
