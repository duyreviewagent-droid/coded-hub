// 2D overlay (HUD.swift): title menu, instrument cluster, radio, hints, toasts, pause, licence screen,
// replay chrome, plus the on-screen touch controls (steering wheel, pedals, buttons).
// SpriteKit's y-up layout is converted to canvas y-down (y = H - ySK).

export const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
export const COND = '"HelveticaNeue-CondensedBlack", "Helvetica Neue Condensed Black", "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
export const MONO = 'Menlo, "SF Mono", Monaco, Consolas, monospace';
const YEL = 'rgb(255,217,77)';
const PAUSE_NAMES = ['RESUME', 'END DRIVE · GET LICENSE', 'RESTART DRIVE', 'MAIN MENU'];

export const HAS_TOUCH = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;

function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

export class HUD {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 1180; this.H = 820; this.dpr = 1;
    this.mode = 'title';
    this.now = 0;
    this.toastBig = ''; this.toastSub = ''; this.toastColor = '#fff'; this.toastUntil = 0;
    this.savedUntil = 0;
    this.title = { rows: [], selected: 4, info: '' };
    this.pauseSel = 0;
    this.over = { title: '', color: '#fff', lines: [], card: null };
    this.replay = null;
    this.state = null;
    this.buttons = [];        // current frame's hit areas
    this.active = new Set();  // control ids currently held (for highlight)
    this.touchUI = HAS_TOUCH;
    this.steerVis = 0;
    this.extra = { police: false, manual: false, siren: false };
  }

  resize(W, H, dpr) {
    this.W = W; this.H = H; this.dpr = dpr;
    this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
    this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px';
  }

  setMode(m) { this.mode = m; }
  toast(big, sub = '', color = '#fff', dur = 2) { this.toastBig = big; this.toastSub = sub; this.toastColor = color; this.toastUntil = this.now + dur; }
  flashSaved() { this.savedUntil = this.now + 1.5; }
  setTitle(rows, selected, info) { this.title = { rows, selected, info }; }
  setPause(sel) { this.pauseSel = sel; }
  showOver(title, color, lines, card) { this.over = { title, color, lines, card }; }
  setReplay(r) { this.replay = r; }

  // --- hit testing for touch / mouse ---
  hit(x, y) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (b.circle) { if (Math.hypot(x - b.cx, y - b.cy) <= b.r) return b; }
      else if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
    }
    return null;
  }
  btn(id, x, y, w, h, extra = {}) { const b = { id, x, y, w, h, ...extra }; this.buttons.push(b); return b; }

  // ------------------------------------------------------------------
  draw(dt) {
    this.now += dt;
    const ctx = this.ctx, W = this.W, H = this.H;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    this.buttons = [];
    const m = this.mode;
    if (m === 'title') this.drawTitle(ctx, W, H);
    if (m === 'drive' || m === 'pause') this.drawDrive(ctx, W, H);
    if (m === 'pause') { this.buttons = []; this.drawPause(ctx, W, H); }   // driving controls are inert behind the pause menu
    if (m === 'totaled') { if (this.over.title) this.drawOver(ctx, W, H); else this.drawDrive(ctx, W, H, true); }
    if (m === 'replay') this.drawReplay(ctx, W, H);
    // toast
    const ta = Math.max(0, Math.min(1, (this.toastUntil - this.now) * 2));
    if (ta > 0 && this.toastBig) {
      ctx.globalAlpha = ta;
      this.label(this.toastBig, W / 2, H * 0.38, 44, this.toastColor, 'center', COND, '900');
      if (this.toastSub) this.label(this.toastSub, W / 2, H * 0.38 + 34, 18, 'rgba(255,255,255,0.85)', 'center', FONT, 'bold');
      ctx.globalAlpha = 1;
    }
    const sa = Math.max(0, Math.min(1, (this.savedUntil - this.now) * 2));
    if (sa > 0) { ctx.globalAlpha = sa; this.label('SAVED', W - 24, H - 20, 14, 'rgb(128,255,153)', 'right'); ctx.globalAlpha = 1; }
  }

  label(s, x, y, size, color = '#fff', align = 'left', family = FONT, weight = 'bold', shadow = false) {
    const ctx = this.ctx;
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
    if (shadow) { ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 1; }
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
    if (shadow) { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
    return ctx.measureText(s).width;
  }

  // ---------------- title ----------------
  drawTitle(ctx, W, H) {
    const px = 60;
    const T = this.title;
    // scale the menu down on short screens
    const sc = Math.min(1, H / 820, W / 1000);
    ctx.save();
    ctx.scale(sc, sc);
    const h = H / sc;
    const top = 0;   // Mac layout is anchored to the top edge
    ctx.translate(0, top);
    this.label('CAR SIMULATER', px, 120, 76, '#fff', 'left', COND, '900');
    this.label('Merge onto the interstate. Drive as far as you like.', px + 4, 152, 20, 'rgba(255,255,255,0.8)', 'left', FONT, 'normal');
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
    rr(ctx, px - 20, 180, 470, 345, 14); ctx.fill(); ctx.stroke();
    const sb = (id, x, y, w, hh, extra) => this.btn(id, x * sc, (y + top) * sc, w * sc, hh * sc, extra);
    T.rows.forEach(([lab, val], i) => {
      const y = 212 + i * 66;
      const sel = i === T.selected;
      this.label(lab.toUpperCase(), px, y, 17, 'rgba(255,255,255,0.55)', 'left');
      const txt = (sel ? '◀  ' : '') + val + (sel ? '  ▶' : '');
      const tw = this.label(txt, px, y + 31, 26, sel ? YEL : '#fff', 'left');
      // whole row selects it; on the selected row the ◀ / ▶ glyphs (generous tap zones) change the value
      sb('rowsel', px - 20, y - 22, 470, 64, { row: i });
      if (sel) {
        sb('row', px - 20, y - 8, 70, 56, { row: i, delta: -1 });
        sb('row', px + tw - 40, y - 8, Math.max(70, 450 - tw), 56, { row: i, delta: 1 });
      }
    });
    this.label(T.info, px, 508, 16, 'rgba(255,255,255,0.75)', 'left', FONT, 'normal');
    const pulse = 0.85 + 0.15 * Math.sin(this.now * 4);
    const bx = px + 130 - 150, by = 590 - 34;
    ctx.fillStyle = `rgba(${Math.round(25 * pulse)},${Math.round(153 * pulse)},${Math.round(82 * pulse)},0.95)`;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
    rr(ctx, bx, by, 300, 68, 12); ctx.fill(); ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.font = `bold 30px ${FONT}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.fillText('▶  DRIVE', bx + 150, by + 35);
    ctx.textBaseline = 'alphabetic';
    sb('drive', bx, by, 300, 68);
    const help = this.touchUI ? [
      'Wheel  steer      GAS / BRAKE  pedals (hold BRAKE when stopped to reverse)      HANDBRAKE',
      'ENGINE  start engine      ◀ SIGNAL / SIGNAL ▶  turn signals      HAZARD  hazards      HORN  horn      LIGHTS  headlights',
      'CAMERA  camera      LOOK BACK  look back      drag  look around      tap radio panel  radio      AUTO / MANUAL  gears (GEAR + / −)',
      'II  pause (mph / km/h, sound)',
    ] : [
      'W / ↑  gas      S / ↓  brake · reverse      A D / ← →  steer      SPACE  handbrake',
      'I  start engine      Q / E  turn signals      T  hazards      H  horn      L  headlights',
      'C  camera      B  look back      mouse drag  look around      R  radio      M  manual gears (Z / X shift)',
      'U  mph / km/h      ESC  pause',
    ];
    help.forEach((l, i) => this.label(l, px, h - top - 110 + i * 22, 14, 'rgba(255,255,255,0.7)', 'left', FONT, 'normal'));
    ctx.restore();
  }

  // ---------------- drive ----------------
  drawDrive(ctx, W, H, noControls = false) {
    const s = this.state;
    if (!s) return;
    const T = this.touchUI;
    // top-left: camera name and trip line (HUD.swift: y = H-34, H-58)
    this.label(s.camName, 24, 34, 13, 'rgba(255,255,255,0.6)', 'left', FONT, 'normal');
    const mins = Math.floor(s.elapsed / 60), secs = Math.floor(s.elapsed) % 60;
    const trip = s.metric ? `${(s.trip / 1000).toFixed(1)} km` : `${(s.trip / 1609.34).toFixed(1)} mi`;
    const tripText = `TRIP ${trip}   ${mins}:${String(secs).padStart(2, '0')}   ${s.lane}   ${s.scoreText}`;
    let tsz = 14;
    if (T) {   // keep clear of the centred hint / pause button on narrower screens
      ctx.font = `bold 14px ${MONO}`;
      const maxW = W - 24 - 200, tw = ctx.measureText(tripText).width;
      if (tw > maxW) tsz = Math.max(9, 14 * maxW / tw);
    }
    this.label(tripText, 24, 58, tsz, 'rgba(255,255,255,0.85)', 'left', MONO, 'bold');
    // radio panel: bottom-left on the Mac; on touch the steering wheel lives there, so it sits under the trip line
    const rpx = 24, rpy = T ? 70 : H - 24 - 58, rpw = 330;
    ctx.fillStyle = 'rgba(5,10,13,0.78)'; ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1;
    rr(ctx, rpx, rpy, rpw, 58, 8); ctx.fill(); ctx.stroke();
    if (!s.radio) { this.label('RADIO OFF', rpx + 14, rpy + 25, 17, 'rgb(89,217,255)', 'left', MONO); this.label(T ? 'tap here to tune in' : 'press R to tune in', rpx + 14, rpy + 46, 13, 'rgba(255,255,255,0.75)', 'left', FONT, 'normal'); }
    else { this.label(s.radio, rpx + 14, rpy + 25, 17, 'rgb(89,217,255)', 'left', MONO); this.label('♪ ' + s.song, rpx + 14, rpy + 46, 13, 'rgba(255,255,255,0.75)', 'left', FONT, 'normal'); }
    if (!noControls) this.btn('radio', rpx, rpy, rpw, 58);
    // damage bar (Mac: 24, H-104)
    if (s.damage > 0.001) {
      const dmg = Math.min(1, s.damage);
      const by = T ? 150 : H - 110;
      this.label('DAMAGE', 24, by - 4, 11, 'rgba(255,255,255,0.7)');
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(24, by, 120, 6);
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1; ctx.strokeRect(24, by, 120, 6);
      ctx.fillStyle = `rgb(${Math.round((0.6 + 0.4 * dmg) * 255)},${Math.round(0.8 * (1 - dmg) * 255)},26)`;
      ctx.fillRect(24, by, 120 * dmg, 6);
    }
    // speed limit sign (top right)
    {
      const cx = W - 50, cy = 60;
      ctx.fillStyle = 'rgba(247,247,247,0.95)'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2.5;
      rr(ctx, cx - 26, cy - 34, 52, 68, 5); ctx.fill(); ctx.stroke();
      this.label('SPEED', cx, cy - 20, 9, '#000', 'center'); this.label('LIMIT', cx, cy - 10, 9, '#000', 'center');
      this.label(`${s.limitMph}`, cx, cy + 26, 28, '#000', 'center');
    }
    // pause button (touch stands in for ESC)
    if (T && !noControls) {
      const x = W - 140, y = 30, w = 54, h = 48;
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
      rr(ctx, x, y, w, h, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(x + 19, y + 14, 6, 20); ctx.fillRect(x + 30, y + 14, 6, 20);
      this.btn('pause', x - 6, y - 6, w + 12, h + 12);
    }
    // hint (Mac: baseline H-70 from the top → y 70; touch: below the radio panel row)
    if (s.hint) {
      ctx.font = `bold 19px ${FONT}`;
      let size = 19;
      let w = ctx.measureText(s.hint).width;
      const maxw = W - 2 * 110;
      if (w > maxw) { size = Math.max(12, 19 * maxw / w); ctx.font = `bold ${size}px ${FONT}`; w = ctx.measureText(s.hint).width; }
      const y = T ? 160 : 70;
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; rr(ctx, W / 2 - (w + 36) / 2, y - 24, w + 36, 36, 10); ctx.fill();
      this.label(s.hint, W / 2, y, size, '#fff', 'center');
    }
    // police banner (Mac: y 125)
    if (s.pursuit) {
      const flash = Math.floor(this.now * 6) % 2 === 0;
      const txt = `🚨  POLICE — PULL OVER AND STOP  (${Math.floor(s.pursuitDist)} m)`;
      ctx.font = `900 26px ${COND}`;
      const w = ctx.measureText(txt).width + 40;
      const y = T ? 212 : 125;
      ctx.fillStyle = 'rgba(26,0,0,0.6)'; rr(ctx, W / 2 - w / 2, y - 30, w, 40, 10); ctx.fill();
      this.label(txt, W / 2, y, 26, flash ? 'rgb(255,64,51)' : 'rgb(89,140,255)', 'center', COND, '900');
    }
    this.drawCluster(ctx, s, W, H);
    if (T && !noControls) this.drawTouch(ctx, W, H, s);
  }
  drawCluster(ctx, s, W, H) {
    const dialR = 92;
    const sc = this.touchUI ? Math.min(0.85, (W - 640) / 400) : 1;
    const cx = this.touchUI ? W / 2 : W - 250, cy = H - (this.touchUI ? 132 : 120);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(Math.max(0.55, sc), Math.max(0.55, sc));
    const ang = f => { const c = Math.min(Math.max(f, 0), 1.02); return Math.PI * 0.75 - c * Math.PI * 1.5; };
    // canvas angle: y-down, so negate SK angle
    const P = (a, r) => [Math.cos(a) * r, -Math.sin(a) * r];
    const maxK = Math.ceil(s.redline / 1000) + 1;
    for (const [dx, isTach] of [[-100, true], [100, false]]) {
      ctx.save(); ctx.translate(dx, 0);
      ctx.fillStyle = 'rgba(5,5,5,0.72)'; ctx.strokeStyle = 'rgba(191,191,191,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, dialR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const angle = f => Math.PI * 1.25 - f * Math.PI * 1.5;
      if (isTach) {
        for (let k = 0; k <= maxK * 2; k++) {
          const f = k / (maxK * 2), a = angle(f), major = k % 2 === 0;
          const red = k / 2 * 1000 >= s.redline;
          const r0 = dialR - (major ? 16 : 9), r1 = dialR - 4;
          ctx.strokeStyle = red ? 'rgb(255,51,38)' : 'rgba(255,255,255,0.9)'; ctx.lineWidth = major ? 3 : 1.5;
          ctx.beginPath(); ctx.moveTo(...P(a, r0)); ctx.lineTo(...P(a, r1)); ctx.stroke();
          if (major) {
            ctx.font = `bold 15px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = red ? 'rgb(255,77,51)' : '#fff';
            const [lx, ly] = P(a, dialR - 30); ctx.fillText(`${k / 2}`, lx, ly);
          }
        }
        const f0 = (s.redline / 1000) / maxK;
        ctx.strokeStyle = 'rgba(230,26,20,0.8)'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(0, 0, dialR - 6, -angle(f0), -angle(1)); ctx.stroke();
        ctx.textBaseline = 'alphabetic';
        this.label('RPM × 1000', 0, 60, 11, 'rgba(255,255,255,0.6)', 'center', FONT, 'normal');
      } else {
        const maxS = s.metric ? 260 : 160, step = s.metric ? 20 : 10;
        for (let v = 0; v <= maxS; v += step / 2) {
          const f = v / maxS, a = angle(f), major = v % step === 0;
          const r0 = dialR - (major ? 15 : 8), r1 = dialR - 4;
          ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = major ? 2.5 : 1.2;
          ctx.beginPath(); ctx.moveTo(...P(a, r0)); ctx.lineTo(...P(a, r1)); ctx.stroke();
          if (major && v % (step * 2) === 0) {
            ctx.font = `bold ${s.metric ? 12 : 13}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
            const [lx, ly] = P(a, dialR - 29); ctx.fillText(`${v}`, lx, ly);
          }
        }
        ctx.textBaseline = 'alphabetic';
        const conv = s.metric ? 3.6 : 2.23694, disp = s.speed * conv;
        this.label(`${Math.round(disp)}`, 0, 48, 26, '#fff', 'center', MONO);
        this.label(s.metric ? 'km/h' : 'mph', 0, 64, 12, 'rgba(255,255,255,0.6)', 'center', FONT, 'normal');
      }
      // needle
      const f = isTach ? (s.rpm / 1000) / maxK : (s.speed * (s.metric ? 3.6 : 2.23694)) / (s.metric ? 260 : 160);
      const a = ang(f);
      ctx.save();
      ctx.rotate(-a);
      ctx.fillStyle = 'rgb(255,77,26)';
      ctx.beginPath(); ctx.moveTo(-3, 12); ctx.lineTo(3, 12); ctx.lineTo(1, -(dialR - 12)); ctx.lineTo(-1, -(dialR - 12)); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgb(51,51,51)'; ctx.strokeStyle = 'rgb(128,128,128)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    this.label(s.gear, 0, 84, 40, 'rgb(102,230,255)', 'center', MONO);
    const odo = s.metric ? s.odo / 1000 : s.odo / 1609.34;
    this.label(`ODO ${String(Math.round(odo)).padStart(6, '0')}`, 0, 110, 12, 'rgba(255,255,255,0.7)', 'center', MONO);
    // tell-tales
    const arrow = (x, y, left, on) => {
      const sgn = left ? -1 : 1;
      ctx.globalAlpha = on ? 1 : 0.1;
      ctx.fillStyle = 'rgb(51,255,77)';
      ctx.beginPath();
      const pts = [[sgn * 14, 0], [0, 11], [0, 5], [-sgn * 12, 5], [-sgn * 12, -5], [0, -5], [0, -11]];
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(x + px, y - py) : ctx.moveTo(x + px, y - py)));
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    };
    arrow(-30, -70, true, s.sigL); arrow(30, -70, false, s.sigR);
    ctx.globalAlpha = s.hazard ? 1 : 0.12;
    ctx.strokeStyle = 'rgb(255,51,38)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-11, -70 + 8); ctx.lineTo(11, -70 + 8); ctx.lineTo(0, -70 - 11); ctx.closePath(); ctx.stroke();
    ctx.globalAlpha = s.lights ? 1 : 0.12; this.label('≣D', -26, -30, 15, 'rgb(77,230,102)', 'center');
    ctx.globalAlpha = s.handbrake ? 1 : 0.12; this.label('(P)', 26, -30, 15, 'rgb(255,64,51)', 'center');
    ctx.globalAlpha = 1;
    if (s.checkEngine) this.label('CHECK ENGINE', 0, -5, 13, 'rgb(255,166,26)', 'center');
    ctx.restore();
  }

  // ---------------- touch controls ----------------
  drawTouch(ctx, W, H, s) {
    const A = this.active;
    const button = (id, x, y, w, h, label, on = false, sub = '') => {
      const pressed = A.has(id);
      ctx.fillStyle = pressed ? 'rgba(255,217,77,0.45)' : on ? 'rgba(60,200,110,0.42)' : 'rgba(0,0,0,0.38)';
      ctx.strokeStyle = on ? 'rgba(120,255,160,0.8)' : 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
      rr(ctx, x, y, w, h, 12); ctx.fill(); ctx.stroke();
      const sz = label.length > 6 ? 12 : 14;
      this.label(label, x + w / 2, y + h / 2 + (sub ? 0 : 5), sz, '#fff', 'center');
      if (sub) this.label(sub, x + w / 2, y + h / 2 + 15, 10, 'rgba(255,255,255,0.65)', 'center', FONT, 'normal');
      this.btn(id, x - 4, y - 4, w + 8, h + 8, { hold: id === 'horn' || id === 'back' || id === 'hand' });
    };
    const bw = 78, bh = 50, gap = 9, top = 172;
    const L = 14, R = W - 14 - bw;
    const left = [['engine', 'ENGINE', s.engineOn], ['sigL', '◀ SIGNAL', s.sigLOn], ['hazard', 'HAZARD', s.hazard], ['lights', 'LIGHTS', s.lights]];
    if (this.extra.police) left.push(['siren', 'SIREN', this.extra.siren]);
    left.forEach(([id, lab, on], i) => button(id, L, top + i * (bh + gap), bw, bh, lab, on));
    const right = [['sigR', 'SIGNAL ▶', s.sigROn], ['horn', 'HORN', false], ['cam', 'CAMERA', false], ['back', 'LOOK BACK', false], ['gearbox', this.extra.manual ? 'MANUAL' : 'AUTO', this.extra.manual]];
    right.forEach(([id, lab, on], i) => button(id, R, top + i * (bh + gap), bw, bh, lab, on));
    if (this.extra.manual) {
      button('up', R - bw - 10, top + 4 * (bh + gap) - (bh + gap), bw, bh, 'GEAR +');
      button('down', R - bw - 10, top + 4 * (bh + gap), bw, bh, 'GEAR −');
    }
    // steering wheel
    const wr = Math.min(118, H * 0.15), wx = 34 + wr, wy = H - 36 - wr;
    const steer = this.steerVis;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.globalAlpha = A.has('steer') ? 0.9 : 0.6;
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(0, 0, wr + 14, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(steer * 1.6);
    ctx.strokeStyle = 'rgba(235,235,235,0.9)'; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(0, 0, wr - 8, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 10;
    for (const a of [Math.PI / 2, Math.PI * 7 / 6, -Math.PI / 6]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * (wr - 8), Math.sin(a) * (wr - 8)); ctx.stroke(); }
    ctx.fillStyle = 'rgba(40,40,40,0.95)'; ctx.beginPath(); ctx.arc(0, 0, wr * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgb(255,217,77)'; ctx.fillRect(-4, -(wr - 2), 8, 12);
    ctx.restore();
    ctx.globalAlpha = 1;
    this.label('STEER', wx, wy + wr + 28, 11, 'rgba(255,255,255,0.6)', 'center');
    this.buttons.push({ id: 'steer', circle: true, cx: wx, cy: wy, r: wr + 40, hold: true });
    this.wheel = { x: wx, y: wy, r: wr };
    // pedals
    const pw = 104, gx = W - 16 - pw, gh = Math.min(250, H * 0.31), gy = H - 24 - gh;
    const bx = gx - 14 - pw, bhh = gh * 0.66, by = H - 24 - bhh;
    const pedal = (id, x, y, w, h, lab, col) => {
      const on = A.has(id);
      ctx.fillStyle = on ? col.replace('A', '0.75') : col.replace('A', '0.35');
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2;
      rr(ctx, x, y, w, h, 16); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 3;
      for (let k = 1; k < 6; k++) { const yy = y + h * k / 6; ctx.beginPath(); ctx.moveTo(x + 16, yy); ctx.lineTo(x + w - 16, yy); ctx.stroke(); }
      this.label(lab, x + w / 2, y + h - 18, 16, '#fff', 'center', FONT, 'bold', true);
      this.btn(id, x - 6, y - 10, w + 12, h + 16, { hold: true });
    };
    pedal('gas', gx, gy, pw, gh, 'GAS', 'rgba(40,190,90,A)');
    pedal('brake', bx, by, pw, bhh, 'BRAKE', 'rgba(220,60,50,A)');
    button('hand', bx, by - 12 - 46, pw, 46, 'HANDBRAKE');
    this.label(this.touchUI ? 'hold BRAKE when stopped to reverse' : '', (bx + gx + pw) / 2, H - 6, 10, 'rgba(255,255,255,0.45)', 'center', FONT, 'normal');
  }

  // ---------------- pause ----------------
  drawPause(ctx, W, H) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, W, H);
    // HUD.swift: title y 170, items 250 + 46i, help 420 + 22i (from the top)
    const off = H < 700 ? -60 : 0;
    const y0 = 170 + off;
    this.label('PAUSED', W / 2, y0, 54, '#fff', 'center', COND, '900');
    PAUSE_NAMES.forEach((n, i) => {
      const y = y0 + 80 + i * 46, sel = i === this.pauseSel;
      this.label((sel ? '▸ ' : '') + n, W / 2, y, 26, sel ? YEL : '#fff', 'center');
      this.btn('pauseItem', W / 2 - 240, y - 33, 480, 44, { index: i });
    });
    const help = ['W / ↑  accelerate', 'S / ↓  brake (hold when stopped to reverse)', 'A D / ← →  steer', 'SPACE  handbrake',
      'I  engine     Q / E  signals     T  hazards', 'H  horn     L  lights     R  radio station', 'C  camera     B  look back     drag  look',
      'M  manual/auto     Z / X  gear down/up', 'K  siren (police)     U  units     N  mute     ESC  resume'];
    const touchHelp = ['GAS  accelerate', 'BRAKE  brake (hold when stopped to reverse)', 'wheel  steer', 'HANDBRAKE  handbrake',
      'ENGINE  engine     ◀ SIGNAL / SIGNAL ▶  signals     HAZARD  hazards', 'HORN  horn     LIGHTS  lights     radio panel  radio station', 'CAMERA  camera     LOOK BACK  look back     drag  look',
      'AUTO / MANUAL  manual/auto     GEAR − / GEAR +  gear down/up', 'SIREN  siren (police)     buttons below  units · mute     RESUME  resume'];
    const lines = this.touchUI ? touchHelp : help;
    const hy = y0 + 250;
    lines.forEach((l, i) => this.label(l, W / 2, hy + i * 22, 15, 'rgba(255,255,255,0.75)', 'center', FONT, 'normal'));
    // touch stands in for U (units) and N (mute)
    if (this.touchUI) {
      const by = Math.min(H - 60, hy + lines.length * 22 + 6);
      for (const [id, lab, x] of [['units', this.state && this.state.metric ? 'UNITS: KM/H' : 'UNITS: MPH', W / 2 - 140 - 8], ['mute', this.extra.muted ? 'SOUND: OFF' : 'SOUND: ON', W / 2 + 8]]) {
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1;
        rr(ctx, x, by, 140, 44, 10); ctx.fill(); ctx.stroke();
        this.label(lab, x + 70, by + 28, 14, '#fff', 'center');
        this.btn(id, x, by, 140, 44);
      }
    }
  }

  // ---------------- licence screen ----------------
  drawOver(ctx, W, H) {
    ctx.fillStyle = 'rgba(38,0,0,0.55)'; ctx.fillRect(0, 0, W, H);
    const O = this.over;
    if (!O.title) return;
    const cw = Math.min(W * 0.58, (H - 250) * 1000 / 630, 760), ch = cw * 0.63;
    this.label(O.title, W / 2, 80, 56, O.color, 'center', COND, '900');
    const cy = 110;
    if (O.card) ctx.drawImage(O.card, W / 2 - cw / 2, cy, cw, ch);
    const below = cy + ch;
    O.lines.forEach((l, i) => {
      ctx.font = `bold 17px ${FONT}`;
      let sz = 17; const w = ctx.measureText(l).width;
      if (w > W - 40) sz = Math.max(11, 17 * (W - 40) / w);
      this.label(l, W / 2, below + 34 + i * 25, sz, '#fff', 'center', FONT, 'bold');
    });
    // HUD.swift prompt: one yellow 22px line "R  watch replay        ENTER  drive again        ESC  main menu"
    const py = Math.min(H - 24, below + 34 + 4 * 25 + 16);
    const items = this.touchUI ? [['replay', 'WATCH REPLAY'], ['again', 'DRIVE AGAIN'], ['menu', 'MAIN MENU']]
      : [['replay', 'R  watch replay'], ['again', 'ENTER  drive again'], ['menu', 'ESC  main menu']];
    ctx.font = `bold 22px ${FONT}`;
    const sep = ctx.measureText('        ').width;
    const ws = items.map(([, l]) => ctx.measureText(l).width);
    const total = ws.reduce((a, b) => a + b, 0) + sep * 2;
    let x = W / 2 - total / 2;
    items.forEach(([id, lab], i) => {
      if (this.touchUI) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.strokeStyle = 'rgba(255,217,77,0.45)'; ctx.lineWidth = 1.5;
        rr(ctx, x - 16, py - 30, ws[i] + 32, 44, 10); ctx.fill(); ctx.stroke();
      }
      this.label(lab, x, py, 22, YEL, 'left');
      this.btn(id, x - sep / 2, py - 34, ws[i] + sep, 52);
      x += ws[i] + sep;
    });
  }

  // ---------------- replay ----------------
  drawReplay(ctx, W, H) {
    const r = this.replay;
    if (!r) return;
    const band = 60, bot = this.touchUI ? 110 : 60;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, band); ctx.fillRect(0, H - bot, W, bot);
    const g2 = v => (v === 0.125 ? '0.12' : String(+v.toPrecision(2)));   // printf %.2g
    const spdTxt = r.speed !== 1 ? `   ${r.speed < 1 ? g2(r.speed) : Math.trunc(r.speed)}×` : '';
    const recTxt = r.paused ? '❚❚ PAUSED' : (Math.floor(this.now * 2) % 2 === 0 ? '● REPLAY' : '  REPLAY') + spdTxt;
    this.label(recTxt, 30, 42, 26, 'rgb(255,64,51)', 'left', COND, '900');
    this.label(r.cam, W - 30, 40, 16, 'rgba(255,255,255,0.85)', 'right');
    this.label(r.speedText, W - 30, H - bot - 18, 20, '#fff', 'right', MONO, 'bold');
    const bw = W - 120, bx = 60, by = H - bot + 18;
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; rr(ctx, bx, by, bw, 6, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,77,51,0.9)'; rr(ctx, bx, by, Math.max(6, bw * r.progress), 6, 3); ctx.fill();
    ctx.fillStyle = YEL;
    for (const c of r.clips) ctx.fillRect(bx + bw * c - 2, by - 5, 4, 16);
    this.btn('seekbar', bx, by - 14, bw, 34);
    if (this.touchUI) {
      const items = [['rp_pause', r.paused ? '▶ PLAY' : '❚❚ PAUSE'], ['rp_back', '◀◀ 5s'], ['rp_fwd', '5s ▶▶'], ['rp_slow', 'SLOW'], ['rp_fast', 'FAST'], ['rp_clip', 'NEXT CLIP'], ['rp_cam', 'CAMERA'], ['rp_exit', 'BACK']];
      const n = items.length, gap = 8, w = Math.min(120, (W - 40 - gap * (n - 1)) / n), total = n * w + (n - 1) * gap;
      items.forEach(([id, lab], i) => {
        const x = W / 2 - total / 2 + i * (w + gap), y = H - 58;
        ctx.fillStyle = 'rgba(255,255,255,0.14)'; rr(ctx, x, y, w, 44, 10); ctx.fill();
        this.label(lab, x + w / 2, y + 28, w < 90 ? 12 : 14, '#fff', 'center');
        this.btn(id, x, y, w, 44);
      });
    } else {
      this.label('SPACE pause · ← → skip · ↑ ↓ slow-mo · TAB next clip · C camera · ESC back', W / 2, H - 12, 14, 'rgba(255,255,255,0.75)', 'center', FONT, 'normal');
    }
  }
}
