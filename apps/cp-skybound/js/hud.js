// Canvas HUD (port of HUD.swift) plus the on-screen touch controls for iPad.
// Coordinates: CSS pixels, y down. The original's SpriteKit layout (y up) is converted where it's drawn.
import { MAPS } from './terrain.js';
import { WEAPONS, NUKE } from './weapons.js';
import { Terrain } from './terrain.js';

const MONO = (s) => `bold ${s}px Menlo, "SF Mono", Monaco, Consolas, monospace`;
const AV = (s, w = 700) => `${w} ${s}px "Avenir Next", "Avenir", "Helvetica Neue", Arial, sans-serif`;
const rgb = (r, g, b, a = 1) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
const WHITE = '#fff';
const CYAN = rgb(0.5, 0.9, 1);
const AMBER = rgb(1, 0.75, 0.1);
const DIM = (a) => `rgba(255,255,255,${a})`;
export const colorOf = (c) => (typeof c === 'string' ? c : rgb(c[0], c[1], c[2]));

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function panel(ctx, x, y, w, h, r = 14, a = 0.42) {
  rrect(ctx, x, y, w, h, r);
  ctx.fillStyle = `rgba(5,5,5,${a})`; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1; ctx.stroke();
}
function text(ctx, s, x, y, font, color, align = 'left', base = 'middle') {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base;
  ctx.fillText(s, x, y);
}

export const TITLE_KEYS = [
  ['W / S  or  ↑ / ↓', 'pitch (nose up / down)'], ['A / D  or  ← / →', 'roll'], ['Q / E', 'rudder & steering'],
  ['SHIFT / CTRL', 'throttle: reverse · 100% · boost to 10000%'], ['SPACE  or  CLICK', 'fire  (brakes on the ground)'],
  ['1 – 6  /  TAB', 'gun · cannon · rockets · missiles · bombs · NUKE'], ['F / V   ·   G', 'flaps   ·   landing gear'],
  ['C', 'change camera'], ['right-drag / scroll', 'look around / zoom'], ['H', 'all controls'],
];
export const TITLE_TOUCH = [
  ['LEFT STICK', 'pitch & roll  (pull down = nose up)'], ['◀ RUD  RUD ▶', 'rudder & nose-wheel steering'],
  ['THROTTLE LEVER', 'slide: reverse · 100% · boost to 10000%'], ['FIRE', 'fire  (BRAKE while on the ground)'],
  ['WEAPON LIST', 'tap: gun · cannon · rockets · missiles · bombs · NUKE'], ['FLAP+ FLAP−  ·  GEAR', 'flaps   ·   landing gear'],
  ['CAM', 'change camera'], ['DRAG  /  PINCH', 'look around / zoom'], ['MENU', 'jobs · logbook · weather · time · more'],
];
const HELP_KEYS = [
  ['W S / ↑ ↓', 'pitch: nose up / down'], ['A D / ← →', 'roll'], ['Q E', 'rudder / nose-wheel'], ['SHIFT CTRL  or  = -', 'throttle · pauses at 0% / 100%, hold on for REV / boost'],
  ['F / V', 'flaps extend / retract'], ['G', 'gear up / down'], ['SPACE / click', 'fire (brakes on the ground)'], ['1–6 · TAB', 'select / cycle weapon'], ['C', 'camera: chase · cockpit · fly-by · orbit'],
  ['right-drag · scroll', 'look around · zoom'], ['J / O / K', 'job board · logbook · weather'], ['X', 'air-show smoke'], ['T', 'time of day'], ['M', 'music on / off'],
  ['L', 'wing leveller (off by default)'], ['I', 'invert pitch'], ['R', 'restart at the main airport'], ['[ / ]', 'elevator trim down / up'], ['Y / U', 'air start: cruise / mountain approach'],
  ['P / ESC', 'pause'],
];
const HELP_TOUCH = [
  ['LEFT STICK', 'pitch & roll — pull down for nose up'], ['◀ RUD  RUD ▶', 'rudder / nose-wheel steering'], ['THROTTLE LEVER', 'bottom = reverse, middle = 0–100%, top = boost'],
  ['FIRE', 'fire the selected weapon (BRAKE on the ground)'], ['WEAPON LIST', 'tap a weapon to select it'], ['GEAR', 'gear up / down'], ['FLAP+ / FLAP−', 'flaps extend / retract'],
  ['CAM', 'camera: chase · cockpit · fly-by · orbit'], ['SMOKE', 'air-show smoke'], ['drag the view', 'look around'], ['pinch', 'zoom'],
  ['MENU → JOBS / LOGBOOK', 'job board · pilot logbook'], ['MENU → WEATHER / TIME', 'change weather · time of day'], ['MENU → LEVELLER', 'wing leveller (off by default)'],
  ['MENU → INVERT', 'invert pitch'], ['MENU → RESTART', 'restart at the main airport'], ['MENU → TRIM ▲ ▼', 'elevator trim'], ['MENU → AIR START', 'cruise / mountain approach'],
  ['keyboard', 'all Mac keys work too (H on a keyboard)'],
];
export const MENU_ITEMS = [
  ['resume', 'RESUME'], ['jobs', 'JOB BOARD'], ['logbook', 'LOGBOOK'], ['weather', 'WEATHER'],
  ['time', 'TIME OF DAY'], ['music', 'MUSIC'], ['leveller', 'LEVELLER'], ['invert', 'INVERT PITCH'],
  ['restart', 'RESTART'], ['airCruise', 'AIR START'], ['airSummit', 'APPROACH'], ['help', 'CONTROLS'],
  ['trimDown', 'TRIM ▼'], ['trimUp', 'TRIM ▲'], ['camera', 'CAMERA'], ['smoke', 'SMOKE'],
];

export class HUD {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 0; this.H = 0; this.scale = 1;
    this.toastText = ''; this.toastSub = ''; this.toastColor = WHITE; this.toastUntil = 0;
    this.missionLines = [];
    this.dest = null;
    this.landmarks = [];
    this.mapImage = null; this.mapAirports = [];
    this.overlay = null;       // {title, lines, footer, kind}
    this.titleVisible = true;
    this.helpVisible = false;
    this.pauseVisible = false;
    this.titleMap = 0; this.titleLoading = false;
    this.flashKeys = null; this.flashT0 = 0;
    this.savedUntil = 0;
    this.regions = [];
    this.touchUI = false;
    this.input = null;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = window.innerWidth, ch = window.innerHeight;
    this.canvas.width = Math.round(cw * dpr); this.canvas.height = Math.round(ch * dpr);
    this.canvas.style.width = cw + 'px'; this.canvas.style.height = ch + 'px';
    // lay out on a virtual canvas at least ~1180×760 so everything fits on small windows
    this.scale = Math.min(1, cw / 1100, ch / 740);
    this.W = cw / this.scale; this.H = ch / this.scale;
    this.dpr = dpr;
  }

  showToast(t, sub = '', color = WHITE, duration = 3, now = 0) {
    this.toastText = t; this.toastSub = sub; this.toastColor = colorOf(color); this.toastUntil = now + duration; this.toastNow = now;
  }
  setMission(lines) { this.missionLines = lines; }
  setMapDestination(p) { this.dest = p; }
  setLandmarks(items) { this.landmarks = items; }
  setMap(img, airports) { this.mapImage = img; this.mapAirports = airports; }
  setTitleMap(id, loading) { this.titleMap = id; this.titleLoading = loading; }
  showOverlay(title, lines, footer = '', kind = 0) { this.overlay = { title, lines, footer, kind }; }
  hideOverlay() { this.overlay = null; }
  get overlayVisible() { return !!this.overlay; }
  flashNuke(strength, now) { this.flashT0 = now; this.flashKeys = [[0, 0], [0.03, strength], [0.43, strength], [3.93, 0]]; }
  flashLightning(now) { this.flashT0 = now; this.flashKeys = [[0, 0], [0.04, 0.55], [0.12, 0.1], [0.17, 0.4], [0.67, 0]]; }
  flashSaved(now) { this.savedUntil = now + 1.4; }

  reg(r) { this.regions.push(r); }
  /** Topmost region under (x, y) in CSS pixels. */
  hit(cx, cy) {
    const x = cx / this.scale, y = cy / this.scale;
    for (let i = this.regions.length - 1; i >= 0; i--) {
      const r = this.regions[i];
      if (r.r !== undefined) { if (Math.hypot(x - r.x, y - r.y) <= r.r) return r; }
      else if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
    }
    return null;
  }
  toLocal(cx, cy) { return [cx / this.scale, cy / this.scale]; }

  // ---------------------------------------------------------------------------------------------
  draw(st, now, mode, game) {
    const ctx = this.ctx;
    const s = this.dpr * this.scale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    this.regions = [];
    const W = this.W, H = this.H;
    const flying = mode !== 'title';
    const touch = this.touchUI;

    if (flying) {
      this.drawInstruments(st, now, touch);
      this.drawTape(st);
      this.drawMap(st, now);
      this.drawWeapons(st, touch);
      if (this.missionLines.length) this.drawMission();
      this.drawMarkers(st, now);
      // warnings
      let w = '', wc = rgb(1, 0.25, 0.2);
      if (st.stall > 0.5 && !st.onGround) w = 'STALL';
      else if (!st.onGround && st.aglFt < 400 && st.vsFpm < -2200) w = 'PULL UP';
      else if (!st.onGround && st.aglFt < 300 && !st.gearDown && st.speedKts < 95 && st.vsFpm < -200) w = 'GEAR UP!';
      if (!w && st.advisory) { w = st.advisory; wc = rgb(1, 0.7, 0.15); }
      if (w) {
        ctx.globalAlpha = Math.floor(now * 4) % 2 === 0 ? 1 : 0.35;
        let size = 34;
        ctx.font = AV(size);
        while (ctx.measureText(w).width > W - 40 && size > 14) { size -= 2; ctx.font = AV(size); }
        ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 6;
        text(ctx, w, W / 2, H * 0.38, AV(size), wc, 'center');
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      }
      if (!touch) text(ctx, `J jobs · O logbook · K weather · H controls · M music ${st.musicOn ? 'on' : 'off'}`, W - 20, H - 20, MONO(11), DIM(0.5), 'right', 'alphabetic');
      if (now < this.savedUntil) {
        ctx.globalAlpha = Math.min(1, (this.savedUntil - now) / 0.5);
        text(ctx, 'SAVED', touch ? W - 110 : W - 20, touch ? 250 : H - 40, MONO(11), rgb(0.5, 1, 0.6), 'right', 'alphabetic');
        ctx.globalAlpha = 1;
      }
      if (touch && mode === 'flying' && !this.overlay && !this.helpVisible) this.drawTouchControls(st, game);
    }
    // toast
    if (this.toastUntil > 0) {
      const left = this.toastUntil - now;
      const a = Math.max(0, Math.min(1, left / 0.6));
      if (left <= 0) this.toastUntil = 0;
      if (a > 0) {
        ctx.globalAlpha = a;
        ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8;
        let size = 30; ctx.font = AV(size);
        while (ctx.measureText(this.toastText).width > W - 40 && size > 14) { size -= 2; ctx.font = AV(size); }
        text(ctx, this.toastText, W / 2, H * 0.26, AV(size), this.toastColor, 'center');
        if (this.toastSub) {
          let ss = 17; ctx.font = AV(ss, 600);
          while (ctx.measureText(this.toastSub).width > W - 40 && ss > 10) { ss -= 1; ctx.font = AV(ss, 600); }
          text(ctx, this.toastSub, W / 2, H * 0.26 + 32, AV(ss, 600), WHITE, 'center');
        }
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      }
    }
    if (mode === 'title' && this.titleVisible) this.drawTitle(now, game);
    if (this.pauseVisible) this.drawPause(game);
    if (this.overlay) this.drawOverlay();
    if (this.helpVisible) this.drawHelp();
    // flash (nuke / lightning)
    if (this.flashKeys) {
      const t = now - this.flashT0;
      const k = this.flashKeys;
      let a = 0;
      if (t >= k[k.length - 1][0]) { this.flashKeys = null; }
      else for (let i = 0; i < k.length - 1; i++) if (t >= k[i][0] && t < k[i + 1][0]) { const f = (t - k[i][0]) / (k[i + 1][0] - k[i][0]); a = k[i][1] + (k[i + 1][1] - k[i][1]) * f; break; }
      if (a > 0) { ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fillRect(0, 0, W, H); }
    }
  }

  // ---- instruments panel (560 × 176 in the original) ----
  drawInstruments(st, now, touch) {
    const ctx = this.ctx;
    const sc = touch ? 0.85 : 1;
    const pw = 560, ph = 176;
    const px = touch ? (this.W - pw * sc) / 2 : 18, py = this.H - 18 - ph * sc;
    this.instrRect = [px, py, pw * sc, ph * sc];
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(sc, sc);
    panel(ctx, 0, 0, pw, ph);
    const Y = (y) => ph - y;   // SpriteKit y-up → canvas
    // attitude indicator
    const r = 70, cx = 88, cy = Y(88);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-st.rollDeg * Math.PI / 180);
    ctx.translate(0, Math.max(-80, Math.min(80, st.pitchDeg)) * 2.4);
    ctx.fillStyle = rgb(0.18, 0.45, 0.85); ctx.fillRect(-300, -600, 600, 600);
    ctx.fillStyle = rgb(0.5, 0.33, 0.16); ctx.fillRect(-300, 0, 600, 600);
    ctx.fillStyle = WHITE; ctx.fillRect(-300, -1, 600, 2);
    for (let deg = -30; deg <= 30; deg += 10) {
      if (deg === 0) continue;
      const w = deg % 20 === 0 ? 50 : 30;
      ctx.fillRect(-w / 2, -deg * 2.4 - 0.75, w, 1.5);
      if (deg % 20 === 0) text(ctx, String(Math.abs(deg)), 36, -deg * 2.4, MONO(9), WHITE, 'center');
    }
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.strokeStyle = DIM(0.7); ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 40, cy); ctx.lineTo(cx - 14, cy); ctx.lineTo(cx, cy + 9); ctx.lineTo(cx + 14, cy); ctx.lineTo(cx + 40, cy);
    ctx.strokeStyle = AMBER; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-st.rollDeg * Math.PI / 180);
    ctx.beginPath(); ctx.moveTo(0, -(r - 2)); ctx.lineTo(-6, -(r - 13)); ctx.lineTo(6, -(r - 13)); ctx.closePath(); ctx.fillStyle = WHITE; ctx.fill();
    ctx.restore();
    // readouts
    const c1 = 178, c2 = 372;
    text(ctx, 'AIRSPEED', c1, Y(152), MONO(10), DIM(0.55));
    text(ctx, `${st.speedKts.toFixed(0).padStart(3)} kt`, c1, Y(128), MONO(30), WHITE);
    text(ctx, 'ALTITUDE', c2, Y(152), MONO(10), DIM(0.55));
    text(ctx, `${st.altFt.toFixed(0).padStart(5)} ft`, c2, Y(128), MONO(30), WHITE);
    const vs = Math.round(st.vsFpm / 10) * 10;
    text(ctx, `V/S ${(vs >= 0 ? '+' : '-') + Math.abs(vs).toFixed(0).padStart(4)} fpm`, c2, Y(102), MONO(13), st.vsFpm < -1500 ? rgb(1, 0.4, 0.3) : WHITE);
    if (st.aglFt < 2500) text(ctx, `RADAR ${Math.max(st.aglFt, 0).toFixed(0).padStart(4)} ft`, c2, Y(84), MONO(13), DIM(0.7));
    text(ctx, st.windText, c1, Y(66), MONO(12), rgb(0.6, 0.9, 1, 0.9));
    text(ctx, `GS ${st.gsKts.toFixed(0).padStart(3)} kt`, c2, Y(66), MONO(12), DIM(0.7));
    text(ctx, `G ${st.gLoad >= 0 ? '+' : '-'}${Math.abs(st.gLoad).toFixed(1)}`, c1, Y(102), MONO(13), st.gLoad > 4 || st.gLoad < -1 ? rgb(1, 0.5, 0.3) : WHITE);
    text(ctx, `HDG ${String(Math.round(st.heading) % 360).padStart(3, '0')}°`, c1, Y(84), MONO(13), DIM(0.7));
    // throttle bar
    const t = st.throttle;
    const frac = t < 0 ? -t * 0.5 : t <= 1 ? t * 0.5 : 0.5 + (Math.log10(t) / 2) * 0.5;
    ctx.fillStyle = DIM(0.12); ctx.fillRect(530 - 7, Y(34) - 120, 14, 120);
    ctx.fillStyle = t < 0 ? rgb(1, 0.3, 0.25) : t > 1 ? rgb(1, 0.6, 0.1) : rgb(0.3, 0.9, 1);
    const fh = Math.max(1, 120 * frac);
    ctx.fillRect(530 - 7, Y(34) - fh, 14, fh);
    ctx.fillStyle = DIM(0.6); ctx.fillRect(520, Y(94) - 0.75, 20, 1.5);
    text(ctx, t < 0 ? `REV ${(-t * 100).toFixed(0)}%` : `${(t * 100).toFixed(0)}%`, 530, Y(20), MONO(10),
      t < 0 ? rgb(1, 0.4, 0.3) : t > 1 ? rgb(1, 0.7, 0.2) : DIM(0.7), 'center');
    // status row
    text(ctx, `FLAPS ${st.flaps * 10}°`, c1, Y(50), MONO(12), st.flaps > 0 ? CYAN : WHITE);
    const moving = st.gearPos > 0.02 && st.gearPos < 0.98;
    ctx.beginPath(); ctx.arc(c1 + 110, Y(50), 6, 0, Math.PI * 2);
    ctx.fillStyle = moving ? rgb(1, 0.7, 0.1) : st.gearPos >= 0.98 ? rgb(0.2, 0.95, 0.3) : 'rgb(102,102,102)'; ctx.fill();
    text(ctx, moving ? 'GEAR IN TRANSIT' : st.gearPos >= 0.98 ? 'GEAR DOWN' : 'GEAR UP', c1 + 122, Y(50), MONO(12), WHITE);
    if (st.brake) text(ctx, 'BRAKES', c1 + 290, Y(50), MONO(12), rgb(1, 0.4, 0.3));
    if (!moving || true) text(ctx, Math.abs(st.trim) < 0.001 ? 'TRIM 0' : `TRIM ${st.trim > 0 ? '▲' : '▼'}${(Math.abs(st.trim) * 100).toFixed(0)}`, c1 + 214, Y(50), MONO(12), DIM(0.7));
    text(ctx, st.engineOn ? `RPM ${(600 + st.rpm * 2100).toFixed(0).padStart(4)}` : 'ENGINE OFF', c1, Y(26), MONO(12), DIM(0.7));
    text(ctx, `${st.camName} · ${st.timeName}${st.assist ? ' · LEVELLER' : ''}`, c1 + 122, Y(26), MONO(11), DIM(0.5));
    ctx.restore();
  }

  drawTape(st) {
    const ctx = this.ctx;
    const w = 420, h = 40, cx = this.W / 2, cy = 36;
    ctx.save();
    rrect(ctx, cx - w / 2, cy - h / 2, w, h, 10);
    ctx.fillStyle = 'rgba(5,5,5,0.4)'; ctx.fill();
    ctx.beginPath(); ctx.rect(cx - w / 2, cy - h / 2, w, h); ctx.clip();
    for (let deg = 0; deg < 360; deg += 5) {
      let d = deg - st.heading;
      while (d > 180) d -= 360;
      while (d < -180) d += 360;
      if (Math.abs(d) > 70) continue;
      const x = cx + d * 3.2;
      const th = deg % 10 === 0 ? 10 : 5;
      ctx.fillStyle = DIM(0.8); ctx.fillRect(x - 0.75, cy + 14 - th / 2, 1.5, th);
      if (deg % 30 === 0) {
        const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
        const nm = names[deg];
        text(ctx, nm || String(deg / 10).padStart(2, '0'), x, cy - 4, MONO(nm ? 16 : 12), nm ? rgb(1, 0.8, 0.3) : WHITE, 'center');
      }
    }
    ctx.beginPath(); ctx.moveTo(cx, cy + h / 2 - 12); ctx.lineTo(cx - 6, cy + h / 2); ctx.lineTo(cx + 6, cy + h / 2); ctx.closePath();
    ctx.fillStyle = AMBER; ctx.fill();
    ctx.restore();
  }

  mapPoint(p) { const ms = 210; return [(p[0] / Terrain.size) * ms, (p[1] / Terrain.size) * ms]; }

  drawMap(st, now) {
    const ctx = this.ctx, ms = 210;
    const cx = this.W - ms / 2 - 26, cy = ms / 2 + 26;
    panel(ctx, cx - ms / 2 - 8, cy - ms / 2 - 8, ms + 16, ms + 16);
    if (this.mapImage) ctx.drawImage(this.mapImage, cx - ms / 2, cy - ms / 2, ms, ms);
    ctx.save();
    ctx.beginPath(); ctx.rect(cx - ms / 2 - 8, cy - ms / 2 - 8, ms + 16, ms + 16); ctx.clip();
    for (const [p, code] of this.mapAirports) {
      const [x, y] = this.mapPoint(p);
      text(ctx, code, cx + x + 16, cy + y + 3, MONO(9), WHITE, 'center', 'alphabetic');
    }
    for (const [p, found] of this.landmarks) {
      const [x, y] = this.mapPoint(p);
      text(ctx, found ? '★' : '?', cx + x, cy + y, MONO(12), found ? rgb(1, 0.85, 0.3) : DIM(0.6), 'center');
    }
    if (this.dest) {
      const [x, y] = this.mapPoint(this.dest);
      ctx.beginPath(); ctx.arc(cx + x, cy + y, 6 * (1 + 0.3 * Math.sin(now * 5)), 0, Math.PI * 2);
      ctx.strokeStyle = rgb(0.2, 1, 0.95); ctx.lineWidth = 2; ctx.stroke();
    }
    const [x, y] = this.mapPoint(st.mapPos);
    ctx.translate(cx + x, cy + y);
    ctx.rotate(st.heading * Math.PI / 180);
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(-5, 6); ctx.lineTo(0, 3); ctx.lineTo(5, 6); ctx.closePath();
    ctx.fillStyle = rgb(1, 0.9, 0.2); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }

  drawWeapons(st, touch) {
    const ctx = this.ctx;
    const ax = touch ? this.W - 104 : this.W - 18, ay = touch ? 410 : this.H - 44;
    panel(ctx, ax - 236, ay - 142, 236, 150, 12);
    for (let i = 0; i < 6; i++) {
      const w = WEAPONS[i];
      const sel = i === st.weapon;
      const cd = sel ? st.weaponReady : 0;
      const label = (sel ? '▶ ' : '  ') + `${i + 1} ${w.short}` + (sel ? (cd > 0.3 ? `  ${Math.ceil(cd)}s` : '  ∞') : '');
      const y = ay - (128 - i * 21);
      text(ctx, label, ax - 224, y, MONO(13), sel ? (i === NUKE ? rgb(1, 0.8, 0.2) : rgb(0.4, 1, 0.5)) : DIM(0.5));
      if (touch) this.reg({ x: ax - 236, y: y - 10.5, w: 236, h: 21, kind: 'button', action: 'weapon:' + i });
    }
    if (st.destroyed > 0) text(ctx, `DESTROYED ${st.destroyed}`, ax - 10, ay - 150, MONO(12), rgb(1, 0.7, 0.3), 'right');
  }

  drawMission() {
    const ctx = this.ctx;
    let w = 200;
    this.missionLines.forEach((l, i) => { ctx.font = i === 0 ? AV(15) : MONO(12); w = Math.max(w, ctx.measureText(l).width + 30); });
    const n = Math.min(4, this.missionLines.length);
    const h = Math.max(n, 1) * 20 + 18;
    const top = this.touchUI ? 44 : 18;   // stay clear of the hub's home button on iPad
    panel(ctx, 18, top, w, h, 12);
    for (let i = 0; i < n; i++) {
      text(ctx, this.missionLines[i], 32, top + 20 + i * 20 + (i > 0 ? 4 : 0), i === 0 ? AV(15) : MONO(12), i === 0 ? rgb(1, 0.8, 0.35) : WHITE);
    }
  }

  drawMarkers(st, now) {
    const ctx = this.ctx;
    if (st.reticle) {
      const [x, y] = st.reticle;
      ctx.strokeStyle = rgb(0.4, 1, 0.5, 0.85); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.moveTo(x - 22, y); ctx.lineTo(x - 12, y); ctx.moveTo(x + 12, y); ctx.lineTo(x + 22, y);
      ctx.moveTo(x, y - 22); ctx.lineTo(x, y - 12); ctx.moveTo(x, y + 12); ctx.lineTo(x, y + 22);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 1.5, 0, Math.PI * 2); ctx.fillStyle = rgb(0.4, 1, 0.5); ctx.fill();
    }
    if (st.pipper) {
      const [x, y] = st.pipper;
      const s = st.pipperNuke ? 2.2 + 0.2 * Math.sin(now * 6) : 1;
      ctx.beginPath(); ctx.arc(x, y, 14 * s, 0, Math.PI * 2);
      ctx.strokeStyle = st.pipperNuke ? rgb(1, 0.85, 0.2) : rgb(1, 0.6, 0.2, 0.95); ctx.lineWidth = 2; ctx.stroke();
    }
    if (st.lock) {
      const [x, y] = st.lock;
      ctx.save(); ctx.translate(x, y); ctx.rotate(-now * 2);
      ctx.strokeStyle = rgb(1, 0.25, 0.2, 0.95); ctx.lineWidth = 2; ctx.strokeRect(-20, -20, 40, 40);
      ctx.restore();
    }
  }

  // ---- touch controls ----
  touchLayout() {
    const W = this.W, H = this.H;
    return {
      stick: { x: 175, y: H - 215, r: 95 },
      rudL: { x: 34, y: H - 86, w: 120, h: 60 },
      rudR: { x: 196, y: H - 86, w: 120, h: 60 },
      fire: { x: W - 182, y: H - 112, r: 64 },
      thr: { x: W - 86, y: 448, w: 62, h: H - 448 - 26 },
    };
  }

  drawTouchControls(st, game) {
    const ctx = this.ctx;
    const L = this.touchLayout();
    const inp = this.input;
    // joystick
    const s = L.stick;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10,10,10,0.28)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(s.x - s.r + 12, s.y); ctx.lineTo(s.x + s.r - 12, s.y); ctx.moveTo(s.x, s.y - s.r + 12); ctx.lineTo(s.x, s.y + s.r - 12); ctx.stroke();
    text(ctx, game.invertPitch ? 'NOSE UP' : 'NOSE DOWN', s.x, s.y - s.r - 12, AV(10, 600), DIM(0.45), 'center');
    text(ctx, game.invertPitch ? 'NOSE DOWN' : 'NOSE UP', s.x, s.y + s.r + 12, AV(10, 600), DIM(0.45), 'center');
    const kx = s.x + inp.stick.x * s.r * 0.62, ky = s.y + inp.stick.y * s.r * 0.62;
    ctx.beginPath(); ctx.arc(kx, ky, 40, 0, Math.PI * 2);
    ctx.fillStyle = inp.stickId !== null ? 'rgba(120,220,255,0.55)' : 'rgba(255,255,255,0.28)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.stroke();
    this.reg({ x: s.x, y: s.y, r: s.r + 30, kind: 'stick' });
    // rudder
    for (const [k, lab, dir] of [['rudL', '◀ RUD', -1], ['rudR', 'RUD ▶', 1]]) {
      const b = L[k];
      const on = inp.rudder === dir;
      rrect(ctx, b.x, b.y, b.w, b.h, 14);
      ctx.fillStyle = on ? 'rgba(120,220,255,0.45)' : 'rgba(10,10,10,0.32)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1.5; ctx.stroke();
      text(ctx, lab, b.x + b.w / 2, b.y + b.h / 2, AV(16), WHITE, 'center');
      this.reg({ ...b, kind: k });
    }
    // fire / brake
    const f = L.fire;
    const brake = st.onGround;
    const held = inp.fireId !== null;
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fillStyle = brake ? (held ? 'rgba(255,170,60,0.75)' : 'rgba(200,120,30,0.45)') : held ? 'rgba(255,80,60,0.85)' : 'rgba(210,40,30,0.55)';
    ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2.5; ctx.stroke();
    text(ctx, brake ? 'BRAKE' : 'FIRE', f.x, f.y - 6, AV(22, 800), WHITE, 'center');
    text(ctx, brake ? 'hold' : WEAPONS[st.weapon].short, f.x, f.y + 18, AV(11, 600), DIM(0.85), 'center');
    this.reg({ x: f.x, y: f.y, r: f.r + 12, kind: 'fire' });
    // throttle lever
    const t = L.thr;
    rrect(ctx, t.x, t.y, t.w, t.h, 14);
    ctx.fillStyle = 'rgba(10,10,10,0.35)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1.5; ctx.stroke();
    const u = throttleToLever(st.throttle);
    const yOf = (uu) => t.y + t.h - 12 - uu * (t.h - 24);
    // zones
    ctx.fillStyle = 'rgba(255,80,60,0.18)'; ctx.fillRect(t.x + 4, yOf(0.15), t.w - 8, yOf(0) - yOf(0.15));
    ctx.fillStyle = 'rgba(255,160,40,0.16)'; ctx.fillRect(t.x + 4, yOf(1), t.w - 8, yOf(0.6) - yOf(1));
    for (const [uu, lab] of [[0, 'REV'], [0.15, '0'], [0.375, '50'], [0.6, '100'], [0.8, '1K'], [1, '10K']]) {
      const y = yOf(uu);
      ctx.fillStyle = DIM(0.4); ctx.fillRect(t.x + 6, y - 0.75, 12, 1.5);
      text(ctx, lab, t.x + 22, y, AV(10, 600), DIM(0.55));
    }
    const hy = yOf(u);
    rrect(ctx, t.x - 6, hy - 14, t.w + 12, 28, 10);
    ctx.fillStyle = st.throttle < 0 ? 'rgba(255,90,70,0.9)' : st.throttle > 1 ? 'rgba(255,170,40,0.9)' : 'rgba(110,220,255,0.9)'; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, st.throttle < 0 ? 'REV' : `${Math.round(st.throttle * 100)}%`, t.x + t.w / 2, hy, AV(12, 800), '#000', 'center');
    text(ctx, 'THROTTLE', t.x + t.w / 2, t.y - 12, AV(10, 700), DIM(0.6), 'center');
    this.reg({ x: t.x - 20, y: t.y - 20, w: t.w + 40, h: t.h + 40, kind: 'throttle', lever: t });
    // button row above the instruments
    const ir = this.instrRect;
    const btns = [['gear', st.gearDown ? 'GEAR ▲' : 'GEAR ▼'], ['flapsDown', 'FLAP+'], ['flapsUp', 'FLAP−'], ['camera', 'CAM'], ['smoke', 'SMOKE'], ['menu', 'MENU']];
    const bw = (ir[2] - 5 * 8) / 6, by = ir[1] - 54;
    btns.forEach(([a, lab], i) => {
      const bx = ir[0] + i * (bw + 8);
      rrect(ctx, bx, by, bw, 44, 12);
      ctx.fillStyle = a === 'menu' ? 'rgba(255,200,80,0.35)' : 'rgba(10,10,10,0.4)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1.2; ctx.stroke();
      text(ctx, lab, bx + bw / 2, by + 22, AV(13, 700), WHITE, 'center');
      this.reg({ x: bx, y: by, w: bw, h: 44, kind: 'button', action: a });
    });
  }

  // ---- screens ----
  drawTitle(now, game) {
    const ctx = this.ctx, W = this.W, H = this.H;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2 - 40;
    const Y = (y) => cy - y;
    const touch = this.touchUI;
    ctx.font = AV(84, 800);
    text(ctx, 'S K Y B O U N D', cx, Y(130), AV(84, 800), WHITE, 'center', 'alphabetic');
    text(ctx, 'FLIGHT SIMULATOR', cx, Y(92), AV(20, 600), rgb(1, 0.8, 0.45), 'center', 'alphabetic');
    const id = this.titleMap, M = MAPS[id];
    const mapText = this.titleLoading ? `LOADING  ${M.name}…` : `◀   MAP ${id + 1} / ${MAPS.length}:  ${M.name}   ▶`;
    text(ctx, mapText, cx, Y(44), AV(26, 800), CYAN, 'center', 'alphabetic');
    const blurb = this.titleLoading ? 'building the world…' : M.blurb + (touch ? '   ·   tap ◀ / ▶ to change' : '   ·   ← / → or 1–4 to change');
    text(ctx, blurb, cx, Y(22), AV(14, 500), DIM(0.75), 'center', 'alphabetic');
    if (!this.titleLoading) {
      ctx.font = AV(26, 800);
      const tw = ctx.measureText(mapText).width;
      this.reg({ x: cx - tw / 2 - 60, y: Y(44) - 40, w: 120, h: 56, kind: 'button', action: 'mapPrev' });
      this.reg({ x: cx + tw / 2 - 60, y: Y(44) - 40, w: 120, h: 56, kind: 'button', action: 'mapNext' });
    }
    const lines = touch ? TITLE_TOUCH : TITLE_KEYS;
    lines.forEach(([k, v], i) => {
      text(ctx, k, cx - 14, Y(-18 - i * 22), MONO(15), CYAN, 'right', 'alphabetic');
      text(ctx, v, cx + 14, Y(-18 - i * 22), AV(15, 500), WHITE, 'left', 'alphabetic');
    });
    const a = 0.675 + 0.325 * Math.cos((now * Math.PI) / 0.8);
    const go = touch ? 'TAP  HERE  TO  START  THE  ENGINE' : 'PRESS  SPACE  TO  START  THE  ENGINE';
    ctx.globalAlpha = a;
    if (touch) {
      ctx.font = AV(22);
      const gw = ctx.measureText(go).width + 60;
      rrect(ctx, cx - gw / 2, Y(-268) - 34, gw, 48, 24);
      ctx.fillStyle = 'rgba(255,215,80,0.18)'; ctx.fill(); ctx.strokeStyle = rgb(1, 0.85, 0.3); ctx.lineWidth = 2; ctx.stroke();
      this.reg({ x: cx - gw / 2, y: Y(-268) - 34, w: gw, h: 48, kind: 'button', action: 'start' });
    }
    text(ctx, go, cx, Y(-268), AV(22), rgb(1, 0.85, 0.3), 'center', 'alphabetic');
    ctx.globalAlpha = 1;
    const tip = touch ? 'No boundaries — fly anywhere. MENU has jobs, your logbook and the weather.' : 'No boundaries — fly anywhere. J for jobs, O for your logbook, K to change the weather.';
    text(ctx, tip, cx, Y(-300), AV(14, 500), DIM(0.7), 'center', 'alphabetic');
    if (touch) {
      const items = [['time', 'TIME: ' + game.timeName], ['music', game.musicOn ? 'MUSIC ON' : 'MUSIC OFF'], ['help', 'CONTROLS']];
      const bw = 170, gap = 14, tot = items.length * bw + (items.length - 1) * gap;
      items.forEach(([act, lab], i) => {
        const bx = cx - tot / 2 + i * (bw + gap), by = Y(-300) + 16;
        rrect(ctx, bx, by, bw, 38, 19);
        ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1; ctx.stroke();
        text(ctx, lab, bx + bw / 2, by + 19, AV(13, 700), WHITE, 'center');
        this.reg({ x: bx, y: by, w: bw, h: 38, kind: 'button', action: act });
      });
    }
  }

  drawHelp() {
    const ctx = this.ctx, cx = this.W / 2, cy = this.H / 2;
    this.reg({ x: 0, y: 0, w: this.W, h: this.H, kind: 'button', action: 'closeHelp' });
    rrect(ctx, cx - 340, cy - 265, 680, 540, 18);
    ctx.fillStyle = 'rgba(5,5,5,0.8)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, 'CONTROLS', cx, cy - 205, AV(24), WHITE, 'center', 'alphabetic');
    const rows = this.touchUI ? HELP_TOUCH : HELP_KEYS;
    rows.forEach(([k, v], i) => {
      text(ctx, k, cx - 20, cy - 170 + i * 21.5, MONO(13), CYAN, 'right', 'alphabetic');
      text(ctx, v, cx, cy - 170 + i * 21.5, AV(13, 500), WHITE, 'left', 'alphabetic');
    });
    text(ctx, this.touchUI ? 'tap anywhere to close' : 'H to close', cx, cy + 262, AV(12, 500), DIM(0.5), 'center', 'alphabetic');
  }

  drawPause(game) {
    const ctx = this.ctx, W = this.W, H = this.H, cx = W / 2, cy = H / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, W, H);
    this.reg({ x: 0, y: 0, w: W, h: H, kind: 'block' });
    if (!this.touchUI) {
      text(ctx, 'PAUSED', cx, cy - 10, AV(60, 800), WHITE, 'center', 'alphabetic');
      text(ctx, 'P to resume  ·  H for controls', cx, cy + 30, AV(17, 500), DIM(0.7), 'center', 'alphabetic');
      return;
    }
    text(ctx, 'PAUSED', cx, cy - 170, AV(54, 800), WHITE, 'center', 'alphabetic');
    const cols = 4, bw = 190, bh = 58, gap = 14;
    const labels = {
      music: game.musicOn ? 'MUSIC: ON' : 'MUSIC: OFF', leveller: game.assist ? 'LEVELLER: ON' : 'LEVELLER: OFF',
      invert: game.invertPitch ? 'PITCH: INVERTED' : 'PITCH: NORMAL', smoke: game.smokeOn ? 'SMOKE: ON' : 'SMOKE: OFF',
      weather: 'WX: ' + game.weatherName, time: game.timeOnly, camera: 'CAM: ' + game.camName.replace(' CAM', ''),
      trimDown: `TRIM ▼  (${Math.round(game.trim * 100)}%)`, trimUp: `TRIM ▲  (${Math.round(game.trim * 100)}%)`,
    };
    const tot = cols * bw + (cols - 1) * gap;
    MENU_ITEMS.forEach(([act, lab], i) => {
      const c = i % cols, r = Math.floor(i / cols);
      const bx = cx - tot / 2 + c * (bw + gap), by = cy - 130 + r * (bh + gap);
      rrect(ctx, bx, by, bw, bh, 14);
      ctx.fillStyle = act === 'resume' ? 'rgba(80,220,120,0.35)' : 'rgba(255,255,255,0.1)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1.2; ctx.stroke();
      let l = labels[act] || lab;
      let size = 15; ctx.font = AV(size);
      while (ctx.measureText(l).width > bw - 14 && size > 10) { size--; ctx.font = AV(size); }
      text(ctx, l, bx + bw / 2, by + bh / 2, AV(size), WHITE, 'center');
      this.reg({ x: bx, y: by, w: bw, h: bh, kind: 'button', action: 'menu:' + act });
    });
  }

  drawOverlay() {
    const ctx = this.ctx, o = this.overlay, cx = this.W / 2, cy = this.H / 2;
    const all = o.footer ? [...o.lines, '', o.footer] : o.lines;
    const n = Math.min(all.length, 26);
    ctx.font = MONO(13);
    let w = 640;
    for (const l of all) w = Math.max(w, ctx.measureText(l).width + 60);
    w = Math.min(w, this.W - 20);
    const h = n * 20 + 90;
    this.reg({ x: 0, y: 0, w: this.W, h: this.H, kind: 'block' });
    rrect(ctx, cx - w / 2, cy - h / 2, w, h, 18);
    ctx.fillStyle = 'rgba(5,5,5,0.85)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, o.title, cx, cy - h / 2 + 40, AV(24), WHITE, 'center', 'alphabetic');
    for (let i = 0; i < n; i++) {
      const l = all[i];
      const y = cy - h / 2 + 75 + i * 20;
      const tappable = /^\[(\d)\]/.exec(l);
      if (tappable && this.touchUI) {
        rrect(ctx, cx - w / 2 + 18, y - 10, w - 36, 40, 8);
        ctx.fillStyle = 'rgba(120,220,255,0.08)'; ctx.fill();
        this.reg({ x: cx - w / 2 + 18, y: y - 10, w: w - 36, h: tappable[1] === '0' ? 20 : 40, kind: 'button', action: 'board:' + tappable[1] });
      }
      text(ctx, l, cx - w / 2 + 30, y, MONO(13), l.startsWith('[') ? CYAN : WHITE);
    }
    // close button
    const bx = cx + w / 2 - 50, by = cy - h / 2 + 12;
    rrect(ctx, bx, by, 38, 38, 19);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
    text(ctx, '✕', bx + 19, by + 20, AV(18), WHITE, 'center');
    this.reg({ x: bx - 10, y: by - 10, w: 58, h: 58, kind: 'button', action: 'closeOverlay' });
  }
}

/** Throttle value → lever position 0…1 (bottom 15% reverse, then 0–100% up to 0.6, log boost above). */
export function throttleToLever(t) {
  if (t < 0) return 0.15 * (1 + t);
  if (t <= 1) return 0.15 + 0.45 * t;
  return 0.6 + 0.4 * Math.min(1, Math.log10(t) / 2);
}
export function leverToThrottle(u) {
  u = Math.max(0, Math.min(1, u));
  if (u < 0.15) { const t = -(1 - u / 0.15); return t > -0.06 ? 0 : t; }
  if (u <= 0.6) { const t = (u - 0.15) / 0.45; return t < 0.02 ? 0 : t > 0.97 ? 1 : t; }
  const t = Math.pow(10, ((u - 0.6) / 0.4) * 2);
  return t < 1.08 ? 1 : t;
}
