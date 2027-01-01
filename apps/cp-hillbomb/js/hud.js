// 2D overlay HUD (HUD.swift) plus on-screen touch controls.
import { skins } from './tex.js';
import { grouped } from './util.js';

const FONT = '"Avenir Next", "Avenir", "Helvetica Neue", "Segoe UI", system-ui, sans-serif';
const F = (w, px) => `${w} ${px}px ${FONT}`;
const HEAVY = 800, BOLD = 700, DEMI = 600;
const rgb = (r, g, b, a = 1) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
const GOLD = rgb(1, 0.86, 0.35), GREEN = rgb(0.55, 1, 0.5);

export class HUD {
  constructor(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.W = 1180; this.H = 820; this.dpr = 1;
    this.mode = 'title';
    this.now = 0;
    this.savedUntil = 0;
    this.toast = { big: '', sub: '', color: '#fff', start: -9, dur: 1.2 };
    this.floaters = [];
    this.over = null; this.overShownAt = 0;
    this.hits = [];
    this.s = {};
    this.touch = false;
    this.input = null;
    this.loading = 0;
  }

  layout(W, H, dpr) {
    this.W = W; this.H = H; this.dpr = dpr;
    this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
    this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px';
  }

  setMode(m) {
    this.mode = m;
    if (m !== 'run') this.floaters = [];
    if (m === 'over') this.overShownAt = this.now;
  }
  flashSaved() { this.savedUntil = this.now + 1.5; }
  showToast(big, sub = '', color = '#fff', dur = 1.2) { this.toast = { big, sub, color, start: this.now, dur }; }
  floater(text, x, y, color, size = 24) { this.floaters.push({ text, x, y, color, size, t0: this.now }); }
  showOver(d) { this.over = d; this.overShownAt = this.now; }

  hitTest(x, y) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (h.r) { if ((x - h.x) ** 2 + (y - h.y) ** 2 <= (h.r * 1.2) ** 2) return h; }
      else if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
    }
    return null;
  }

  // ---------------------------------------------------------------- drawing helpers
  text(t, x, y, size, weight, color = '#fff', align = 'center', shadow = true, alpha = 1) {
    const c = this.ctx;
    c.font = F(weight, size);
    c.textAlign = align; c.textBaseline = 'middle';
    c.globalAlpha = alpha;
    if (shadow) { c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillText(t, x + 1.5, y + 2); }
    c.fillStyle = color; c.fillText(t, x, y);
    c.globalAlpha = 1;
  }
  coinIcon(x, y, r) {
    const c = this.ctx;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = rgb(1, 0.78, 0.2); c.fill();
    c.lineWidth = 2.5; c.strokeStyle = rgb(0.75, 0.5, 0.05); c.stroke();
    c.beginPath(); c.arc(x, y, r * 0.5, 0, Math.PI * 2);
    c.lineWidth = 1.5; c.strokeStyle = rgb(0.8, 0.55, 0.1); c.stroke();
  }
  rrect(x, y, w, h, r) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  panel(x, y, w, h, r, fill, stroke) {
    const c = this.ctx;
    this.rrect(x, y, w, h, r);
    c.fillStyle = fill; c.fill();
    c.lineWidth = 1; c.strokeStyle = stroke; c.stroke();
  }
  /** A pill button; registers a hit box. */
  button(label, cx, cy, w, h, key, opt = {}) {
    const c = this.ctx;
    const x = cx - w / 2, y = cy - h / 2;
    this.rrect(x, y, w, h, h / 2);
    c.fillStyle = opt.fill || 'rgba(255,255,255,0.14)'; c.fill();
    c.lineWidth = 1.5; c.strokeStyle = opt.stroke || 'rgba(255,255,255,0.45)'; c.stroke();
    this.text(label, cx, cy + 1, opt.size || 18, HEAVY, opt.color || '#fff', 'center', false);
    if (opt.hint && !this.touch) this.text(opt.hint, cx, cy + h / 2 + 12, 11, BOLD, 'rgba(255,255,255,0.6)', 'center', false);
    this.hits.push({ x, y, w, h, key, hold: !!opt.hold });
  }
  roundBtn(label, cx, cy, r, key, pressed, opt = {}) {
    const c = this.ctx;
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fillStyle = pressed ? 'rgba(255,255,255,0.38)' : (opt.fill || 'rgba(20,20,30,0.32)'); c.fill();
    c.lineWidth = 2.5; c.strokeStyle = pressed ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.6)'; c.stroke();
    this.text(label, cx, cy + 1, opt.size || 18, HEAVY, '#fff', 'center', true);
    this.hits.push({ x: cx, y: cy, r, key, hold: !!opt.hold });
  }

  // ---------------------------------------------------------------- frame
  draw(s) {
    const c = this.ctx, W = this.W, H = this.H;
    this.s = s;
    this.hits = [];
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    if (this.mode === 'loading') { this.drawLoading(); return; }
    // vignette (SceneKit camera vignetting)
    const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.38)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);

    switch (this.mode) {
      case 'title': this.drawTitle(s); break;
      case 'shop': this.drawShop(s); break;
      case 'run': this.drawRun(s); break;
      case 'paused': this.drawRun(s, true); this.drawPause(s); break;
      case 'over': this.drawOver(s); break;
      default: break;
    }
    // common: bank, saved, toast
    if (this.mode !== 'run') {
      this.text(grouped(s.bank), W - 54, 38, 30, HEAVY, GOLD, 'right');
      this.coinIcon(W - 34, 38, 13);
    }
    if (!this.touch) this.text(s.musicOn ? 'M  music on' : 'M  music off', 20, H - 18, 12, DEMI, 'rgba(217,217,217,1)', 'left');
    const sa = Math.max(0, Math.min(1, (this.savedUntil - this.now) / 0.5));
    if (sa > 0) this.text('SAVED', W - 24, 70, 13, BOLD, rgb(0.6, 1, 0.6), 'right', true, sa);
    const ta = this.now - this.toast.start;
    const a = ta < this.toast.dur ? 1 : Math.max(0, 1 - (ta - this.toast.dur) / 0.35);
    if (a > 0) {
      const sc = ta < 0.15 ? 1.5 - ta / 0.15 * 0.5 : 1;
      this.text(this.toast.big, W / 2, H * 0.3, 64 * sc, HEAVY, this.toast.color, 'center', true, a);
      if (this.toast.sub) this.text(this.toast.sub, W / 2, H * 0.3 + 50, 22, BOLD, '#fff', 'center', true, a);
    }
  }

  drawLoading() {
    const c = this.ctx, W = this.W, H = this.H;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgb(0.3, 0.5, 0.85)); g.addColorStop(1, rgb(1, 0.72, 0.42));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    this.text('HILLBOMB', W / 2, H * 0.42, Math.min(120, W / 8), HEAVY);
    this.text('Building the hill…', W / 2, H * 0.42 + 80, 20, BOLD, rgb(1, 0.95, 0.85));
    const bw = Math.min(420, W - 80), bx = W / 2 - bw / 2, by = H * 0.42 + 120;
    this.rrect(bx, by, bw, 10, 5); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fill();
    this.rrect(bx, by, Math.max(10, bw * this.loading), 10, 5); c.fillStyle = '#fff'; c.fill();
  }

  drawTitle(s) {
    const W = this.W, H = this.H, now = this.now;
    this.text('HILLBOMB', W / 2, H * 0.28, Math.min(120, W / 8.5), HEAVY);
    this.text('A 30° street. No bottom. Don\'t hit anything.', W / 2, H * 0.28 + 72, 22, BOLD, rgb(1, 0.88, 0.7));
    const pa = 0.65 + 0.35 * Math.sin(now * 3);
    this.text(this.touch ? 'TAP TO ROLL' : 'PRESS SPACE TO ROLL', W / 2, H * 0.8, 26, HEAVY, '#fff', 'center', true, pa);
    const info = s.best > 0 ? `Best  ${grouped(s.best)} m      Ball  ${skins[s.equipped].name}` : `Ball  ${skins[s.equipped].name}`;
    this.text(info, W / 2, H * 0.8 + 40, 18, DEMI, 'rgba(242,242,242,1)');
    if (!this.touch) { this.text('S  skins      M  music', W / 2, H - 30, 15, DEMI, 'rgba(217,217,217,1)'); return; }
    const by = H - 46;
    this.button('ROLL', W / 2, by, 170, 50, 'enter', { fill: 'rgba(255,255,255,0.22)', size: 22 });
    this.button('SKINS', W / 2 - 200, by, 150, 46, 's');
    this.button(s.musicOn ? 'MUSIC ON' : 'MUSIC OFF', W / 2 + 200, by, 160, 46, 'm');
  }

  drawRun(s, paused = false) {
    const W = this.W, H = this.H, c = this.ctx;
    this.text(`${grouped(s.distance)} m`, W / 2, 56, 58, HEAVY);
    if (s.best > 0 && s.distance < s.best) this.text(`BEST ${grouped(s.best)} m`, W / 2, 100, 16, BOLD, 'rgba(230,230,230,1)');
    else if (s.best > 0) this.text('NEW BEST', W / 2, 100, 16, BOLD, GREEN);
    const kmh = Math.floor(s.speed * 3.6);
    const hot = kmh > 130;
    if (this.touch) {
      // the thumb buttons own the bottom-right corner on a touch screen
      if (!paused) {
        this.text(`${kmh}`, W - 34, 46, 52, HEAVY, hot ? rgb(1, 0.75, 0.4) : '#fff', 'right');
        this.text('KM/H', W - 36, 82, 16, BOLD, 'rgba(217,217,217,1)', 'right');
      }
    } else {
      this.text(`${kmh}`, W - 34, H - 58, 52, HEAVY, hot ? rgb(1, 0.75, 0.4) : '#fff', 'right');
      this.text('KM/H', W - 36, H - 24, 16, BOLD, 'rgba(217,217,217,1)', 'right');
    }
    // coins top-left as on the Mac, nudged right of the hub's Home button; on touch a pause button sits below
    const hub = !!window.__hubKit || this.touch;
    const cx = hub ? 66 : 42, cy = hub ? 36 : 42;
    this.coinIcon(cx, cy, 11);
    this.text(`${s.coinsRun}`, cx + 22, cy, 34, HEAVY, GOLD, 'left');
    if (this.touch && !paused) {
      const px = 36, py = 92;
      c.beginPath(); c.arc(px, py, 24, 0, Math.PI * 2); c.fillStyle = 'rgba(20,20,30,0.35)'; c.fill();
      c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,0.6)'; c.stroke();
      c.fillStyle = '#fff'; c.fillRect(px - 8, py - 10, 5, 20); c.fillRect(px + 3, py - 10, 5, 20);
      this.hits.push({ x: px, y: py, r: 26, key: 'p' });
    }
    if (s.showHints && !paused) {
      if (this.touch) {
        this.text('Drag on the left to steer      Tap the right side to jump', W / 2, H * 0.62, 18, BOLD);
        this.text('PUSH  speeds up      BRAKE  slows down', W / 2, H * 0.62 + 28, 16, DEMI, 'rgba(230,230,230,1)');
      } else {
        this.text('A / D  or  ← / →  steer      SPACE  jump', W / 2, H - 70, 18, BOLD);
        this.text('W  push      S  brake      P  pause', W / 2, H - 42, 16, DEMI, 'rgba(230,230,230,1)');
      }
    }
    // floaters
    for (const f of this.floaters) {
      const t = this.now - f.t0;
      const sc = t < 0.12 ? 0.4 + 0.6 * t / 0.12 : 1;
      const a = t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) / 0.4);
      this.text(f.text, f.x, f.y - 50 * Math.min(1, t / 0.9), f.size * sc, HEAVY, f.color, 'center', true, a);
    }
    this.floaters = this.floaters.filter(f => this.now - f.t0 < 0.95);
    if (this.touch && !paused) this.drawTouchControls();
  }

  drawTouchControls() {
    const c = this.ctx, W = this.W, H = this.H, inp = this.input;
    // steering stick
    const st = inp && inp.steerTouch;
    const ox = st ? st.ox : 140, oy = st ? st.oy : H - 130;
    c.globalAlpha = st ? 0.95 : 0.55;
    this.rrect(ox - 95, oy - 30, 190, 60, 30);
    c.fillStyle = 'rgba(20,20,30,0.3)'; c.fill();
    c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,0.55)'; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.75)';
    for (const sgn of [-1, 1]) {
      c.beginPath(); c.moveTo(ox + sgn * 82, oy); c.lineTo(ox + sgn * 66, oy - 12); c.lineTo(ox + sgn * 66, oy + 12); c.closePath(); c.fill();
    }
    const kx = st ? ox + Math.max(-60, Math.min(60, st.x - st.ox)) : ox;
    c.beginPath(); c.arc(kx, oy, 26, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
    c.globalAlpha = 1;
    if (!st) this.text('DRAG TO STEER', ox, oy - 48, 13, BOLD, 'rgba(255,255,255,0.8)');
    // action buttons
    const held = k => inp && inp.held.has(k);
    this.roundBtn('JUMP', W - 108, H - 118, 62, 'space', inp && inp.jumpFlash > 0, { size: 20 });
    this.roundBtn('PUSH', W - 250, H - 190, 42, 'w', held('w'), { hold: true, size: 15 });
    this.roundBtn('BRAKE', W - 262, H - 72, 40, 's', held('s'), { hold: true, size: 14 });
  }

  drawShop(s) {
    const W = this.W, H = this.H, c = this.ctx;
    const pw = Math.min(760, W - 40);
    const top = H - 250;
    this.panel(W / 2 - pw / 2, top, pw, 210, 18, 'rgba(5,5,5,0.55)', 'rgba(255,255,255,0.15)');
    const sk = skins[s.skin];
    this.text(`${s.skin + 1} / ${skins.length}`, W / 2, H - 226, 14, BOLD, 'rgba(191,191,191,1)');
    this.text(sk.name, W / 2, H - 190, 46, HEAVY);
    this.text(sk.blurb, W / 2, H - 150, 18, DEMI, 'rgba(217,217,217,1)');
    let price, pc, actionable = true;
    if (s.skin === s.equipped) { price = 'EQUIPPED'; pc = GREEN; actionable = false; }
    else if (s.owned) { price = this.touch ? 'OWNED — TAP TO EQUIP' : 'OWNED — ENTER TO EQUIP'; pc = '#fff'; }
    else {
      const can = s.bank >= sk.price;
      price = `● ${grouped(sk.price)}  —  ` + (can ? (this.touch ? 'TAP TO BUY' : 'ENTER TO BUY') : `need ${grouped(sk.price - s.bank)} more`);
      pc = can ? GOLD : rgb(1, 0.5, 0.45);
      actionable = can;
    }
    const py = H - 112;
    if (actionable && this.touch) {
      c.font = F(HEAVY, 26);
      const tw = c.measureText(price).width + 44;
      this.rrect(W / 2 - tw / 2, py - 19, tw, 38, 19);
      c.fillStyle = 'rgba(255,255,255,0.12)'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,255,255,0.35)'; c.stroke();
      this.hits.push({ x: W / 2 - tw / 2, y: py - 22, w: tw, h: 44, key: 'enter' });
    }
    this.text(price, W / 2, py, 26, HEAVY, pc);
    for (let i = 0; i < skins.length; i++) {
      const c2 = this.ctx;
      c2.beginPath(); c2.arc(W / 2 + (i - (skins.length - 1) / 2) * 14, H - 84, 4, 0, Math.PI * 2);
      c2.fillStyle = i === s.skin ? '#fff' : 'rgba(255,255,255,0.3)'; c2.fill();
    }
    this.text(this.touch ? 'Swipe or tap  ‹  ›  to browse' : '←  →  browse      ENTER  buy / equip      ESC  back', W / 2, H - 60, 15, DEMI, 'rgba(217,217,217,1)');
    const ay = H - 150;
    this.text('‹', W / 2 - pw / 2 + 40, ay - 4, 60, HEAVY, '#fff', 'center', true, s.skin > 0 ? 0.85 : 0.2);
    this.text('›', W / 2 + pw / 2 - 40, ay - 4, 60, HEAVY, '#fff', 'center', true, s.skin < skins.length - 1 ? 0.85 : 0.2);
    this.hits.push({ x: W / 2 - pw / 2 + 40, y: ay, r: 44, key: 'left' });
    this.hits.push({ x: W / 2 + pw / 2 - 40, y: ay, r: 44, key: 'right' });
    if (this.touch) this.button('‹  BACK', 80, 88, 120, 44, 'esc');
  }

  drawOver(s) {
    const W = this.W, H = this.H, d = this.over;
    if (!d) return;
    const ow = Math.min(620, W - 40), oh = 470;
    const top = H / 2 - oh / 2;
    this.panel(W / 2 - ow / 2, top, ow, oh, 20, 'rgba(5,5,5,0.62)', 'rgba(255,255,255,0.14)');
    const t = this.now - this.overShownAt;
    const sc = t < 0.18 ? 1.6 - 0.6 * t / 0.18 : 1;
    this.text('WRECKED', W / 2, top + 66, 76 * sc, HEAVY, rgb(1, 0.38, 0.3));
    this.text(`You hit ${d.cause}.`, W / 2, top + 118, 20, DEMI, 'rgba(230,230,230,1)');
    this.text(`${grouped(d.distance)} m`, W / 2, top + 186, 64, HEAVY);
    const la = Math.max(0, Math.min(1, (t - 0.35) / 0.3));
    let y = top + 250;
    const line = (a, b, col = '#fff') => {
      this.text(a, W / 2 - 12, y, 19, DEMI, 'rgba(217,217,217,1)', 'right', false, la);
      this.text(b, W / 2 + 12, y, 21, HEAVY, col, 'left', false, la);
      y += 34;
    };
    if (d.newBest) line('', 'NEW BEST!', rgb(0.5, 1, 0.5)); else line('Best', `${grouped(d.best)} m`);
    line('Coins', `+${d.coins}`, GOLD);
    line('Close calls', `${d.closeCalls}`);
    line('Top speed', `${Math.floor(d.topSpeed * 3.6)} km/h`);
    line('Bank', grouped(d.bank), GOLD);
    if (!this.touch) {
      if (t > 0.8) this.text('SPACE  roll again      S  skins      ESC  menu', W / 2, top + oh - 34, 17, BOLD, '#fff', 'center', true, 0.7 + 0.3 * Math.sin(this.now * 3));
    } else if (t > 0.6) {
      const by = top + oh - 40;
      this.ctx.globalAlpha = t > 0.8 ? 0.85 + 0.15 * Math.sin(this.now * 3) : 1;
      this.button('ROLL AGAIN', W / 2, by, 200, 48, 'enter', { fill: 'rgba(255,255,255,0.22)', size: 20 });
      this.button('SKINS', W / 2 - 190, by, 130, 44, 's');
      this.button('MENU', W / 2 + 190, by, 130, 44, 'esc');
      this.ctx.globalAlpha = 1;
    }
  }

  drawPause(s) {
    const W = this.W, H = this.H, c = this.ctx;
    c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(0, 0, W, H);
    this.text('PAUSED', W / 2, H / 2 - 20, 72, HEAVY);
    if (!this.touch) { this.text('P  resume      ESC  quit run      M  music', W / 2, H / 2 + 40, 18, BOLD, 'rgba(230,230,230,1)'); return; }
    const by = H / 2 + 60;
    this.button('RESUME', W / 2, by, 180, 52, 'p', { fill: 'rgba(255,255,255,0.22)', size: 20 });
    this.button('QUIT RUN', W / 2 - 210, by, 160, 46, 'esc');
    this.button(s.musicOn ? 'MUSIC ON' : 'MUSIC OFF', W / 2 + 210, by, 160, 46, 'm');
  }
}
