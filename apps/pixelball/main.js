// Pixel-Ball view: camera, world rendering, pixel-font UI panel and input.
'use strict';

// ---------- 5x7 pixel font ----------
const FONT_DEFS = [
  ['A', ' ### ,#   #,#   #,#####,#   #,#   #,#   #'], ['B', '#### ,#   #,#   #,#### ,#   #,#   #,#### '],
  ['C', ' ####,#    ,#    ,#    ,#    ,#    , ####'], ['D', '#### ,#   #,#   #,#   #,#   #,#   #,#### '],
  ['E', '#####,#    ,#    ,#### ,#    ,#    ,#####'], ['F', '#####,#    ,#    ,#### ,#    ,#    ,#    '],
  ['G', ' ####,#    ,#    ,#  ##,#   #,#   #, ####'], ['H', '#   #,#   #,#   #,#####,#   #,#   #,#   #'],
  ['I', '#####,  #  ,  #  ,  #  ,  #  ,  #  ,#####'], ['J', '  ###,   # ,   # ,   # ,#  # ,#  # , ##  '],
  ['K', '#   #,#  # ,# #  ,##   ,# #  ,#  # ,#   #'], ['L', '#    ,#    ,#    ,#    ,#    ,#    ,#####'],
  ['M', '#   #,## ##,# # #,# # #,#   #,#   #,#   #'], ['N', '#   #,##  #,# # #,#  ##,#   #,#   #,#   #'],
  ['O', ' ### ,#   #,#   #,#   #,#   #,#   #, ### '], ['P', '#### ,#   #,#   #,#### ,#    ,#    ,#    '],
  ['Q', ' ### ,#   #,#   #,#   #,# # #,#  # , ## #'], ['R', '#### ,#   #,#   #,#### ,# #  ,#  # ,#   #'],
  ['S', ' ####,#    ,#    , ### ,    #,    #,#### '], ['T', '#####,  #  ,  #  ,  #  ,  #  ,  #  ,  #  '],
  ['U', '#   #,#   #,#   #,#   #,#   #,#   #, ### '], ['V', '#   #,#   #,#   #,#   #,#   #, # # ,  #  '],
  ['W', '#   #,#   #,#   #,# # #,# # #,## ##,#   #'], ['X', '#   #,#   #, # # ,  #  , # # ,#   #,#   #'],
  ['Y', '#   #,#   #, # # ,  #  ,  #  ,  #  ,  #  '], ['Z', '#####,    #,   # ,  #  , #   ,#    ,#####'],
  ['0', ' ### ,#   #,#  ##,# # #,##  #,#   #, ### '], ['1', '  #  , ##  ,  #  ,  #  ,  #  ,  #  , ### '],
  ['2', ' ### ,#   #,    #,   # ,  #  , #   ,#####'], ['3', '#### ,    #,    #, ### ,    #,    #,#### '],
  ['4', '#   #,#   #,#   #,#####,    #,    #,    #'], ['5', '#####,#    ,#    ,#### ,    #,    #,#### '],
  ['6', ' ### ,#    ,#    ,#### ,#   #,#   #, ### '], ['7', '#####,    #,   # ,  #  ,  #  ,  #  ,  #  '],
  ['8', ' ### ,#   #,#   #, ### ,#   #,#   #, ### '], ['9', ' ### ,#   #,#   #, ####,    #,    #, ### '],
  ['.', '     ,     ,     ,     ,     , ##  , ##  '], [',', '     ,     ,     ,     , ##  ,  #  , #   '],
  [':', '     , ##  , ##  ,     , ##  , ##  ,     '], ['/', '    #,    #,   # ,  #  , #   ,#    ,#    '],
  ['+', '     ,  #  ,  #  ,#####,  #  ,  #  ,     '], ['-', '     ,     ,     ,#####,     ,     ,     '],
  ['$', '  #  , ####,# #  , ### ,  # #,#### ,  #  '], ['%', '##  #,##  #,   # ,  #  , #   ,#  ##,#  ##'],
  ['!', '  #  ,  #  ,  #  ,  #  ,  #  ,     ,  #  '], ['?', ' ### ,#   #,    #,   # ,  #  ,     ,  #  '],
  ['(', '   # ,  #  , #   , #   , #   ,  #  ,   # '], [')', ' #   ,  #  ,   # ,   # ,   # ,  #  , #   '],
  ['>', ' #   ,  #  ,   # ,    #,   # ,  #  , #   '], ['<', '   # ,  #  , #   ,#    , #   ,  #  ,   # '],
  ['[', ' ### , #   , #   , #   , #   , #   , ### '], [']', ' ### ,   # ,   # ,   # ,   # ,   # , ### '],
  ["'", '  #  ,  #  ,     ,     ,     ,     ,     '], ['=', '     ,     ,#####,     ,#####,     ,     '],
  ['*', '     ,# # #, ### ,#####, ### ,# # #,     '],
];
// Each glyph -> list of horizontal runs [col, row, len]
const GLYPHS = {};
for (const [c, s] of FONT_DEFS) {
  const runs = [];
  s.split(',').forEach((row, ry) => {
    let col = 0;
    while (col < 5) {
      if (row[col] === '#') { let end = col; while (end + 1 < 5 && row[end + 1] === '#') end++; runs.push([col, ry, end - col + 1]); col = end + 1; }
      else col++;
    }
  });
  GLYPHS[c] = runs;
}
const PF = {
  width(s, sc) { return s.length ? s.length * 6 * sc - sc : 0; },
  fill(ctx, s, x, y, sc) {
    let cx = x;
    for (const ch of s.toUpperCase()) {
      const g = GLYPHS[ch];
      if (g) for (const r of g) ctx.fillRect(cx + r[0] * sc, y + r[1] * sc, r[2] * sc, sc);
      cx += 6 * sc;
    }
  },
  draw(ctx, s, x, y, sc, color, shadow = true) {
    x = Math.round(x); y = Math.round(y);
    if (shadow) { ctx.fillStyle = 'rgba(0,0,0,0.65)'; this.fill(ctx, s, x + sc, y + sc, sc); }
    ctx.fillStyle = color; this.fill(ctx, s, x, y, sc);
  },
};
function cg(r, g, b, a = 1) { return a >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`; }
function cgu(c, a = 1) { return cg(c & 0xFF, (c >>> 8) & 0xFF, (c >>> 16) & 0xFF, a); }
const WHITE = '#fff';

// ---------- setup ----------
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const synth = new Synth();
const IS_TOUCH = ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
const MAX_ZOOM = 60;
const PANEL_W = 340;

const worldCanvas = document.createElement('canvas');
worldCanvas.width = WW; worldCanvas.height = WH;
const wctx = worldCanvas.getContext('2d');
let worldImage = null;

const V = {
  game: null, autoZoom: MAX_ZOOM, userZoom: 1, camX: 500, camY: 500, shakeX: 0, shakeY: 0,
  W: 1000, H: 800, dpr: 1, ui: 1,
  get zoom() { return Math.min(MAX_ZOOM, this.autoZoom * this.userZoom); },
  get area() { return { x: 0, y: 0, w: Math.max(100, this.W - PANEL_W), h: this.H }; },
  get fitScale() { const a = this.area; return Math.min(a.w, a.h) / 1000 * 0.97; },
  get scale() { return this.fitScale * this.zoom; },
  get origin() {
    const a = this.area, s = this.scale;
    return [Math.round(a.w / 2 - this.camX * s + this.shakeX), Math.round(a.h / 2 - this.camY * s + this.shakeY)];
  },
};

function setGame(g) {
  V.game = g; g.audio = synth;
  worldImage = new ImageData(new Uint8ClampedArray(g.pixBuf), WW, WH);
  g.markAllDirty();
  V.autoZoom = MAX_ZOOM; V.userZoom = 1; V.camX = 500; V.camY = 500;
}

function autoTarget() {
  const g = V.game;
  if (!g.hasMined) return [500, 500, MAX_ZOOM];
  const cx = (g.bMinX + g.bMaxX + 1) / 2, cy = (g.bMinY + g.bMaxY + 1) / 2;
  const a = V.area, mn = Math.max(1, Math.min(a.w, a.h));
  const aspect = a.w / mn, aspectY = a.h / mn;
  const half = Math.max((g.bMaxX - g.bMinX + 1) / 2 / aspect, (g.bMaxY - g.bMinY + 1) / 2 / aspectY);
  const want = half * 1.35 + 8;
  return [cx, cy, Math.min(MAX_ZOOM, Math.max(1, 500 / want))];
}
function updateCamera(dt) {
  const [tx, ty, tz] = autoTarget();
  const k = Math.min(1, dt * 1.6);
  V.autoZoom = Math.exp(Math.log(V.autoZoom) + (Math.log(tz) - Math.log(V.autoZoom)) * k);
  if (V.userZoom < 1.02) {
    V.userZoom = 1;
    V.camX += (tx - V.camX) * k; V.camY += (ty - V.camY) * k;
  }
  clampCam();
}
function clampCam() {
  const a = V.area, s = V.scale;
  const hx = a.w / 2 / s, hy = a.h / 2 / s;
  V.camX = hx >= 500 ? 500 : Math.min(Math.max(V.camX, hx), 1000 - hx);
  V.camY = hy >= 500 ? 500 : Math.min(Math.max(V.camY, hy), 1000 - hy);
}
function screenToWorld(px, py) { const [ox, oy] = V.origin, s = V.scale; return [(px - ox) / s, (py - oy) / s]; }
function zoomAt(factor, px, py) {
  const [wx, wy] = screenToWorld(px, py);
  V.userZoom = Math.min(MAX_ZOOM / V.autoZoom, Math.max(1, V.userZoom * factor));
  const a = V.area, s = V.scale;
  V.camX = wx - (px - a.w / 2) / s;
  V.camY = wy - (py - a.h / 2) / s;
  clampCam();
}

function resize() {
  const iw = window.innerWidth, ih = window.innerHeight;
  V.dpr = Math.min(3, window.devicePixelRatio || 1);
  V.ui = Math.min(1, iw / 980, ih / 830);
  V.W = iw / V.ui; V.H = ih / V.ui;
  canvas.width = Math.round(iw * V.dpr); canvas.height = Math.round(ih * V.dpr);
  canvas.style.width = iw + 'px'; canvas.style.height = ih + 'px';
  panelBg = null;
  if (V.game) clampCam();
}
window.addEventListener('resize', resize);

// ---------- sprites ----------
const sprites = {};
function sprite(kind, r) {
  const key = kind * 100 + r;
  if (sprites[key]) return sprites[key];
  const n = 2 * r + 1;
  const cv = document.createElement('canvas'); cv.width = n; cv.height = n;
  const c2 = cv.getContext('2d');
  const img = c2.createImageData(n, n);
  const buf = new Uint32Array(img.data.buffer);
  const [cr, cgc, cb] = ballColors[kind];
  const cells = disks[r].cells;
  for (let k = 0; k < cells.length; k += 2) {
    const dx = cells[k], dy = cells[k + 1];
    let f = 1;
    const s = (dx + dy) / Math.max(1, r);
    if (s < -0.7) f = 1.25; else if (s > 0.7) f = 0.7;
    let c = rgba(Math.trunc(cr * f), Math.trunc(cgc * f), Math.trunc(cb * f));
    if (r >= 2 && dx === -(r >> 1) && dy === -(r >> 1)) c = rgba(255, 255, 255);
    if (r >= 1 && kind === BOMB && dx === 0 && dy === 0) c = rgba(40, 20, 20);
    if (r >= 1 && kind === SEEKER && Math.abs(dx) + Math.abs(dy) === 0) c = rgba(255, 255, 255);
    if (r >= 1 && kind === DRILL && dx === dy) c = rgba(140, 70, 10);
    buf[(dy + r) * n + (dx + r)] = c;
  }
  c2.putImageData(img, 0, 0);
  sprites[key] = cv;
  return cv;
}

// ---------- UI state ----------
let buttons = [];
let hover = null;
let pressed = -1, pressedT = 0;
let confirmOpen = false;
let saveT = 0;
let panelBg = null;

function bevelBox(r, fill, light, dark, border) {
  ctx.fillStyle = border; ctx.fillRect(r.x, r.y, r.w, r.h);
  const x = r.x + 2, y = r.y + 2, w = r.w - 4, h = r.h - 4;
  ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = light; ctx.fillRect(x, y, w, 2); ctx.fillRect(x, y, 2, h);
  ctx.fillStyle = dark; ctx.fillRect(x, y + h - 2, w, 2); ctx.fillRect(x + w - 2, y, 2, h);
}
function inR(r, p) { return p && p[0] >= r.x && p[0] < r.x + r.w && p[1] >= r.y && p[1] < r.y + r.h; }
function hov(r) { return !IS_TOUCH && inR(r, hover); }

function getPanelBg() {
  const k = V.dpr * V.ui;
  if (panelBg && panelBg.h === V.H && panelBg.k === k) return panelBg.cv;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(PANEL_W * k); cv.height = Math.ceil(V.H * k);
  const c = cv.getContext('2d');
  c.scale(k, k);
  c.fillStyle = cg(20, 18, 36); c.fillRect(0, 0, PANEL_W, V.H);
  c.fillStyle = cg(255, 255, 255, 0.018);
  for (let yy = 0; yy < V.H; yy += 8) {
    for (let xx = (Math.floor(yy / 8) % 2 === 0 ? 0 : 8); xx < PANEL_W; xx += 16) c.fillRect(xx, yy, 8, 8);
  }
  c.fillStyle = cg(70, 58, 130); c.fillRect(0, 0, 4, V.H);
  c.fillStyle = cg(40, 34, 80); c.fillRect(4, 0, 2, V.H);
  panelBg = { cv, h: V.H, k };
  return cv;
}

// ---------- drawing ----------
function draw() {
  const g = V.game;
  const k = V.dpr * V.ui;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = cg(12, 10, 22); ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  if (!g) { drawLoading(); return; }

  const a = V.area, s = V.scale;
  const [ox, oy] = V.origin;

  ctx.save();
  ctx.beginPath(); ctx.rect(a.x, a.y, a.w, a.h); ctx.clip();
  ctx.fillStyle = cg(8, 7, 16); ctx.fillRect(a.x, a.y, a.w, a.h);

  // world bitmap (only the visible part)
  if (g.dirty && worldImage) {
    wctx.putImageData(worldImage, 0, 0, g.dx0, g.dy0, g.dx1 - g.dx0 + 1, g.dy1 - g.dy0 + 1);
    g.resetDirty();
  }
  const sx0 = Math.max(0, Math.floor(-ox / s)), sy0 = Math.max(0, Math.floor(-oy / s));
  const sx1 = Math.min(WW, Math.ceil((a.w - ox) / s)), sy1 = Math.min(WH, Math.ceil((a.h - oy) / s));
  if (sx1 > sx0 && sy1 > sy0) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(worldCanvas, sx0, sy0, sx1 - sx0, sy1 - sy0, ox + sx0 * s, oy + sy0 * s, (sx1 - sx0) * s, (sy1 - sy0) * s);
  }

  // particles
  const ps = Math.max(s, 1.5);
  for (const p of g.particles) {
    ctx.fillStyle = cgu(p.color, Math.min(1, p.life * 2));
    ctx.fillRect(ox + p.x * s - ps / 2, oy + p.y * s - ps / 2, ps, ps);
  }

  // balls, snapped to the world pixel grid
  const cell = Math.max(s, 2);
  const cellRect = (wx, wy, r) => {
    const w = (2 * r + 1) * cell;
    const cx = ox + (Math.floor(wx) + 0.5) * s, cy = oy + (Math.floor(wy) + 0.5) * s;
    return [Math.round(cx - w / 2), Math.round(cy - w / 2), Math.round(w), Math.round(w)];
  };
  for (const b of g.balls) {
    const r = g.radius(b.kind);
    const [cr, cgc, cb] = ballColors[b.kind];
    b.trail.forEach((t, kk) => {
      if (Math.trunc(t[0]) === Math.trunc(b.x) && Math.trunc(t[1]) === Math.trunc(b.y)) return;
      ctx.fillStyle = cg(cr, cgc, cb, 0.05 * (kk + 1));
      const q = cellRect(t[0], t[1], r); ctx.fillRect(q[0], q[1], q[2], q[3]);
    });
    const q = cellRect(b.x, b.y, r);
    ctx.drawImage(sprite(b.kind, r), q[0], q[1], q[2], q[3]);
  }

  // pixel grid when zoomed in close
  if (s >= 9) {
    ctx.fillStyle = cg(0, 0, 0, Math.min(0.35, (s - 9) / 30 + 0.12));
    const x0 = Math.max(0, Math.trunc((a.x - ox) / s)), x1 = Math.min(WW, Math.trunc((a.x + a.w - ox) / s) + 1);
    const y0 = Math.max(0, Math.trunc((a.y - oy) / s)), y1 = Math.min(WH, Math.trunc((a.y + a.h - oy) / s) + 1);
    for (let gx = x0; gx <= x1; gx++) ctx.fillRect(Math.round(ox + gx * s) - 1, a.y, 1, a.h);
    for (let gy = y0; gy <= y1; gy++) ctx.fillRect(a.x, Math.round(oy + gy * s) - 1, a.w, 1);
  }

  const midX = a.x + a.w / 2;
  if (!g.balls.length && !g.won) {
    const msg = IS_TOUCH ? 'TAP 1 TO BUY YOUR FIRST BALL!' : 'PRESS 1 TO BUY YOUR FIRST BALL!';
    const sc = 3, w = PF.width(msg, sc);
    const tx = midX - w / 2, ty = a.y + a.h - 70 + Math.round(Math.sin(g.clock * 4) * 3);
    ctx.fillStyle = cg(0, 0, 0, 0.6); ctx.fillRect(tx - 14, ty - 12, w + 28, 7 * sc + 24);
    PF.draw(ctx, msg, tx, ty, sc, cg(255, 215, 70));
  }
  if (g.endgame && !g.won) {
    const msg = 'ENDGAME! BALLS ARE HUNTING THE LAST PIXELS';
    const pulse = 0.6 + 0.4 * Math.sin(g.clock * 5);
    PF.draw(ctx, msg, midX - PF.width(msg, 2) / 2, 14, 2, cg(255, 120, 200, pulse));
  }
  if (V.userZoom > 1.01) {
    PF.draw(ctx, `ZOOM ${V.userZoom.toFixed(1)}X  ${IS_TOUCH ? '' : '[0] '}AUTO`, 12, a.h - (IS_TOUCH ? 92 : 26), 2, cg(200, 200, 220));
  }
  ctx.restore();

  buttons = [];
  if (IS_TOUCH && g.balls.length) drawTouchZoom(a);   // hidden until there is a ball: the hint sits there and the camera is already fully zoomed in
  drawPanel(g);
  if (g.won) drawWin(g, a);
  if (confirmOpen) drawConfirm(a);
}

function drawLoading() {
  const msg = 'GENERATING WORLD...';
  PF.draw(ctx, msg, V.W / 2 - PF.width(msg, 3) / 2, V.H / 2 - 10, 3, cg(255, 215, 70));
}

function drawTouchZoom(a) {
  const defs = [[200, '+'], [201, '-'], [202, 'AUTO']];
  let x = 12;
  const y = a.h - 64;
  for (const [id, label] of defs) {
    const w = label.length > 1 ? 84 : 52;
    const r = { x, y, w, h: 52 };
    buttons.push([id, r]);
    const isP = pressed === id && V.game.clock - pressedT < 0.12;
    bevelBox(r, isP ? cg(70, 64, 120) : cg(34, 31, 60, 0.92), cg(255, 255, 255, 0.10), cg(0, 0, 0, 0.35), cg(64, 58, 104));
    PF.draw(ctx, label, r.x + r.w / 2 - PF.width(label, 3) / 2, r.y + 16, 3, WHITE);
    x += w + 8;
  }
}

function drawPanel(g) {
  const pw = PANEL_W, px0 = V.W - pw;
  ctx.drawImage(getPanelBg(), px0, 0, pw, V.H);
  const x = px0 + 20, w = pw - 40;

  const title = 'PIXEL-BALL', ts = 4;
  let tx = px0 + (pw - PF.width(title, ts)) / 2;
  const rainbow = [[255, 90, 90], [255, 160, 60], [255, 225, 70], [120, 230, 90], [70, 200, 255],
                   [150, 120, 255], [255, 110, 200], [255, 90, 90], [255, 160, 60], [255, 225, 70]];
  const bob = g.clock * 4;
  for (let k = 0; k < title.length; k++) {
    const c = rainbow[k % rainbow.length];
    PF.draw(ctx, title[k], tx, 16 + Math.round(Math.sin(bob + k * 0.6) * 2), ts, cg(c[0], c[1], c[2]));
    tx += 6 * ts;
  }

  PF.draw(ctx, '$' + fmtNum(g.coins), x, 60, 3, cg(255, 215, 70));
  PF.draw(ctx, '+' + fmtNum(g.coinRate) + '/S', x, 88, 2, cg(110, 230, 130));
  const bt = 'BALLS ' + g.balls.length;
  PF.draw(ctx, bt, x + w - PF.width(bt, 2), 88, 2, cg(180, 180, 210));

  PF.draw(ctx, 'MINED', x, 114, 2, cg(170, 165, 200));
  const ms = commas(g.mined);
  PF.draw(ctx, ms, x + w - PF.width(ms, 2), 114, 2, WHITE);
  ctx.fillStyle = cg(90, 80, 150); ctx.fillRect(x, 134, w, 18);
  const ib = { x: x + 2, y: 136, w: w - 4, h: 14 };
  ctx.fillStyle = cg(10, 8, 20); ctx.fillRect(ib.x, ib.y, ib.w, ib.h);
  const frac = g.mined / TOTAL;
  const fw = Math.round(ib.w * frac);
  if (fw > 0) {
    ctx.fillStyle = cg(80, 210, 110); ctx.fillRect(ib.x, ib.y, fw, ib.h);
    ctx.fillStyle = cg(160, 255, 170); ctx.fillRect(ib.x, ib.y, fw, 3);
  }
  ctx.fillStyle = cg(10, 8, 20, 0.5);
  for (let sx = ib.x + 10; sx < ib.x + ib.w; sx += 12) ctx.fillRect(sx, ib.y, 2, ib.h);
  PF.draw(ctx, (frac * 100).toFixed(3) + '%', x, 158, 2, cg(110, 230, 130));
  const left = 'LEFT ' + commas(TOTAL - g.mined);
  PF.draw(ctx, left, x + w - PF.width(left, 2), 158, 2, cg(170, 165, 200));

  let y = 184;
  const bh = 50;
  for (let u = 0; u < upgradeDefs.length; u++) {
    const def = upgradeDefs[u];
    const r = { x: x - 6, y, w: w + 12, h: bh };
    buttons.push([u, r]);
    const afford = g.canBuy(u), maxed = g.isMaxed(u);
    const isP = pressed === u && g.clock - pressedT < 0.12;
    const fill = isP ? cg(70, 64, 120) : (hov(r) ? cg(48, 44, 84) : cg(34, 31, 60));
    bevelBox(r, fill, cg(255, 255, 255, 0.10), cg(0, 0, 0, 0.35), afford ? cg(90, 220, 120) : cg(64, 58, 104));
    const ic = { x: r.x + 10, y: r.y + 10, w: 30, h: 30 };
    ctx.fillStyle = cg(0, 0, 0, 0.6); ctx.fillRect(ic.x + 2, ic.y + 2, 30, 30);
    ctx.fillStyle = cg(def.color[0], def.color[1], def.color[2]); ctx.fillRect(ic.x, ic.y, 30, 30);
    ctx.fillStyle = cg(255, 255, 255, 0.35); ctx.fillRect(ic.x, ic.y, 30, 3);
    PF.draw(ctx, String(u + 1), ic.x + 10, ic.y + 8, 2, cg(20, 16, 30), false);
    const tx0 = r.x + 50;
    PF.draw(ctx, def.name, tx0, r.y + 9, 2, WHITE);
    const lv = maxed ? 'MAX' : 'LV' + g.levels[u];
    PF.draw(ctx, lv, r.x + r.w - 10 - PF.width(lv, 2), r.y + 9, 2, cg(160, 155, 195));
    const costS = maxed ? '-----' : '$' + fmtNum(g.cost(u));
    PF.draw(ctx, costS, tx0, r.y + 29, 2, maxed ? cg(120, 120, 140) : (afford ? cg(255, 215, 70) : cg(210, 90, 90)));
    const info = infoText(u, g);
    PF.draw(ctx, info, r.x + r.w - 10 - PF.width(info, 2), r.y + 29, 2, cg(140, 200, 255));
    y += bh + 6;
  }

  y += 6;
  const tw = (w + 12 - 8) / 2;
  const toggles = [[100, 'MUSIC', synth.musicOn], [101, 'SFX', synth.sfxOn]];
  toggles.forEach((t, k) => {
    const r = { x: x - 6 + k * (tw + 8), y, w: tw, h: 34 };
    buttons.push([t[0], r]);
    bevelBox(r, hov(r) ? cg(48, 44, 84) : cg(34, 31, 60), cg(255, 255, 255, 0.10), cg(0, 0, 0, 0.35),
      t[2] ? cg(70, 200, 255) : cg(64, 58, 104));
    const label = t[1] + (t[2] ? ' ON' : ' OFF');
    PF.draw(ctx, label, r.x + r.w / 2 - PF.width(label, 2) / 2, r.y + 10, 2, t[2] ? WHITE : cg(130, 125, 160));
  });
  y += 42;
  {
    const r = { x: x - 6, y, w: w + 12, h: 30 };
    buttons.push([105, r]);
    bevelBox(r, hov(r) ? cg(48, 44, 84) : cg(34, 31, 60), cg(255, 255, 255, 0.10), cg(0, 0, 0, 0.35), cg(64, 58, 104));
    const label = 'NEW GAME...';
    PF.draw(ctx, label, r.x + r.w / 2 - PF.width(label, 2) / 2, r.y + 8, 2, cg(200, 195, 230));
    y += 42;
  }
  const hints = IS_TOUCH
    ? ['ONLY BALLS CAN MINE PIXELS!', 'TAP 1-8: BUY UPGRADES', 'PINCH / + - : ZOOM', 'DRAG: MOVE CAMERA']
    : ['ONLY BALLS CAN MINE PIXELS!', '1-8: BUY   M/S: AUDIO', 'SCROLL/PINCH: ZOOM', 'DRAG: MOVE CAMERA'];
  for (const h of hints) { PF.draw(ctx, h, x, y, 2, cg(110, 105, 150)); y += 20; }
}

function infoText(u, g) {
  switch (u) {
    case U.ball: return 'OWNED ' + g.count(BASIC);
    case U.speed: return Math.trunc(g.speedBase) + ' PX/S';
    case U.power: return 'DMG ' + fmtNum(g.dmgBase);
    case U.size: return 'RADIUS ' + g.radiusBase;
    case U.value: return 'X' + (g.valueMult < 1000 ? g.valueMult.toFixed(2) : fmtNum(g.valueMult));
    case U.bomb: return 'OWNED ' + g.count(BOMB);
    case U.drill: return 'OWNED ' + g.count(DRILL);
    case U.seeker: return 'OWNED ' + g.count(SEEKER);
  }
  return '';
}

function drawWin(g, a) {
  ctx.fillStyle = cg(0, 0, 0, 0.55); ctx.fillRect(a.x, a.y, a.w, a.h);
  const cx = a.x + a.w / 2;
  let y = a.y + a.h / 2 - 120;
  const t1 = 'YOU WIN!';
  PF.draw(ctx, t1, cx - PF.width(t1, 9) / 2, y + Math.round(Math.sin(g.clock * 3) * 4), 9, cg(255, 215, 70));
  y += 90;
  const t2 = 'ALL 1,000,000 PIXELS MINED!';
  PF.draw(ctx, t2, cx - PF.width(t2, 3) / 2, y, 3, WHITE);
  y += 40;
  const s = Math.floor(g.playTime);
  const t3 = `TIME ${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  PF.draw(ctx, t3, cx - PF.width(t3, 3) / 2, y, 3, cg(140, 200, 255));
  y += 50;
  const r = { x: cx - 110, y, w: 220, h: 44 };
  buttons.push([102, r]);
  bevelBox(r, hov(r) ? cg(60, 120, 70) : cg(40, 90, 50), cg(255, 255, 255, 0.15), cg(0, 0, 0, 0.35), cg(110, 230, 130));
  PF.draw(ctx, 'NEW GAME', r.x + r.w / 2 - PF.width('NEW GAME', 3) / 2, r.y + 12, 3, WHITE);
}

function drawConfirm(a) {
  buttons = [];   // modal: only its own buttons are live
  ctx.fillStyle = cg(0, 0, 0, 0.6); ctx.fillRect(0, 0, V.W, V.H);
  const bw = 520, bhh = 190;
  const box = { x: Math.round(V.W / 2 - bw / 2), y: Math.round(V.H / 2 - bhh / 2), w: bw, h: bhh };
  bevelBox(box, cg(28, 25, 50), cg(255, 255, 255, 0.10), cg(0, 0, 0, 0.35), cg(90, 80, 150));
  const cx = box.x + bw / 2;
  const t1 = 'START A NEW GAME?';
  PF.draw(ctx, t1, cx - PF.width(t1, 3) / 2, box.y + 26, 3, cg(255, 215, 70));
  const t2 = 'ALL YOUR MINING PROGRESS AND';
  const t3 = 'UPGRADES WILL BE LOST.';
  PF.draw(ctx, t2, cx - PF.width(t2, 2) / 2, box.y + 66, 2, cg(200, 195, 230));
  PF.draw(ctx, t3, cx - PF.width(t3, 2) / 2, box.y + 86, 2, cg(200, 195, 230));
  const r1 = { x: cx - 210, y: box.y + 122, w: 200, h: 46 }, r2 = { x: cx + 10, y: box.y + 122, w: 200, h: 46 };
  buttons.push([103, r1], [104, r2]);
  bevelBox(r1, hov(r1) ? cg(60, 120, 70) : cg(40, 90, 50), cg(255, 255, 255, 0.15), cg(0, 0, 0, 0.35), cg(110, 230, 130));
  bevelBox(r2, hov(r2) ? cg(48, 44, 84) : cg(34, 31, 60), cg(255, 255, 255, 0.10), cg(0, 0, 0, 0.35), cg(64, 58, 104));
  PF.draw(ctx, 'NEW GAME', r1.x + 100 - PF.width('NEW GAME', 2) / 2, r1.y + 16, 2, WHITE);
  PF.draw(ctx, 'CANCEL', r2.x + 100 - PF.width('CANCEL', 2) / 2, r2.y + 16, 2, WHITE);
}

// ---------- actions ----------
function press(u) { if (V.game.buy(u)) { pressed = u; pressedT = V.game.clock; } }
function startNewGame(confirm) {
  if (confirm && !V.game.won) { confirmOpen = true; return; }
  confirmOpen = false;
  const g = new Game((Math.random() * 999999 | 0) + 1, true);
  setGame(g);
  g.save();
}
function zoomCenter(f) { const a = V.area; zoomAt(f, a.w / 2, a.h / 2); }
function handleButton(id) {
  if (id >= 0 && id < upgradeDefs.length) press(id);
  else if (id === 100) { synth.musicOn = !synth.musicOn; synth.click(); }
  else if (id === 101) { synth.toggleSfx(); synth.click(); }
  else if (id === 102) startNewGame(false);
  else if (id === 103) { synth.click(); startNewGame(false); }
  else if (id === 104) { synth.click(); confirmOpen = false; }
  else if (id === 105) { synth.click(); startNewGame(true); }
  else if (id >= 200 && id <= 202) {
    pressed = id; pressedT = V.game.clock;
    if (id === 200) zoomCenter(1.25); else if (id === 201) zoomCenter(0.8); else V.userZoom = 1;
  }
}

// ---------- input ----------
function toLogical(e) { const rc = canvas.getBoundingClientRect(); return [(e.clientX - rc.left) / V.ui, (e.clientY - rc.top) / V.ui]; }
const pointers = new Map();
let pinch = null;
function inWorld(p) { const a = V.area; return p[0] >= a.x && p[0] < a.x + a.w && p[1] >= a.y && p[1] < a.y + a.h; }
function pinchInfo() {
  const ps = [...pointers.values()].filter(q => q.pan).slice(0, 2);
  if (ps.length < 2) return null;
  const [p, q] = ps;
  return { d: Math.hypot(p.x - q.x, p.y - q.y), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 };
}

canvas.addEventListener('pointerdown', (e) => {
  synth.start();
  e.preventDefault();
  if (!V.game) return;
  const p = toLogical(e);
  hover = p;
  for (let i = buttons.length - 1; i >= 0; i--) {
    if (inR(buttons[i][1], p)) { handleButton(buttons[i][0]); return; }
  }
  if (confirmOpen) return;
  if (inWorld(p)) {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, { x: p[0], y: p[1], pan: true });
    pinch = pinchInfo();
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = toLogical(e);
  if (e.pointerType === 'mouse') hover = p;
  const st = pointers.get(e.pointerId);
  if (!st || !V.game) return;
  const dx = p[0] - st.x, dy = p[1] - st.y;
  st.x = p[0]; st.y = p[1];
  const pi = pinchInfo();
  if (pi && pinch) {
    if (pinch.d > 0 && pi.d > 0) zoomAt(pi.d / pinch.d, pi.mx, pi.my);
    if (V.userZoom < 1.05) V.userZoom = 1.05;
    V.camX -= (pi.mx - pinch.mx) / V.scale; V.camY -= (pi.my - pinch.my) / V.scale;
    clampCam();
    pinch = pi;
  } else if (!pi) {
    if (V.userZoom < 1.05) V.userZoom = 1.05;   // take over from the auto camera
    V.camX -= dx / V.scale; V.camY -= dy / V.scale;
    clampCam();
  }
});
function endPointer(e) { pointers.delete(e.pointerId); pinch = pinchInfo(); }
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hover = null; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (!V.game) return;
  const p = toLogical(e);
  if (!inWorld(p)) return;
  let dy = e.deltaY, dx = e.deltaX;
  if (e.deltaMode === 1) { dy *= 16; dx *= 16; }
  const mouseWheel = e.deltaMode === 1 || (dx === 0 && Math.abs(dy) >= 50 && Number.isInteger(dy));
  if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-dy * 0.01), p[0], p[1]);           // trackpad pinch
  else if (mouseWheel) zoomAt(Math.exp(-Math.sign(dy) * Math.min(3, Math.abs(dy) / 100) * 0.1 * 2), p[0], p[1]);
  else { V.camX += dx / V.scale; V.camY += dy / V.scale; clampCam(); }   // trackpad scroll pans
}, { passive: false });

// Safari gesture events (desktop trackpad pinch)
let gScale = 1;
window.addEventListener('gesturestart', (e) => { e.preventDefault(); gScale = 1; });
window.addEventListener('gesturechange', (e) => {
  e.preventDefault();
  if (!V.game || IS_TOUCH) return;
  const p = toLogical(e);
  zoomAt(e.scale / gScale, p[0], p[1]); gScale = e.scale;
});

window.addEventListener('keydown', (e) => {
  synth.start();
  if (!V.game || e.metaKey || e.ctrlKey || e.altKey) return;
  const ch = e.key.toLowerCase();
  if (confirmOpen) {
    if (ch === 'escape') confirmOpen = false;
    else if (ch === 'enter') startNewGame(false);
    return;
  }
  if (ch >= '1' && ch <= '8' && ch.length === 1) press(+ch - 1);
  else if (ch === 'm') { synth.musicOn = !synth.musicOn; synth.click(); }
  else if (ch === 's') { synth.toggleSfx(); synth.click(); }
  else if (ch === '=' || ch === '+') zoomCenter(1.25);
  else if (ch === '-') zoomCenter(0.8);
  else if (ch === '0') V.userZoom = 1;
  else return;
  e.preventDefault();
});

function saveNow() { if (V.game) V.game.save(); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
window.addEventListener('pagehide', saveNow);

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;
  const g = V.game;
  if (g) {
    g.update(dt);
    updateCamera(dt);
    if (g.shake > 0) { V.shakeX = Math.random() * 6 - 3; V.shakeY = Math.random() * 6 - 3; } else { V.shakeX = 0; V.shakeY = 0; }
    saveT += dt;
    if (saveT > 30) { saveT = 0; g.save(); }
  }
  draw();
  requestAnimationFrame(frame);
}

resize();
draw();
requestAnimationFrame(frame);
setTimeout(() => {
  const g = Game.load() || new Game((Math.random() * 999999 | 0) + 1, true);
  setGame(g);
  last = performance.now();
}, 30);

// Test / automation hooks
window.__pb = {
  get game() { return V.game; }, view: V, synth, handleButton, startNewGame,
  get buttons() { return buttons.map(([id, r]) => ({ id, x: r.x * V.ui, y: r.y * V.ui, w: r.w * V.ui, h: r.h * V.ui })); },
  get confirmOpen() { return confirmOpen; },
  // headless bot like the Mac PIXELBALL_SIM: buys the cheapest affordable upgrade every second
  sim(seconds) {
    const g = V.game, dt = 1 / 30;
    let t = 0, nextBuy = 0;
    while (t < seconds && !g.won) {
      g.update(dt); t += dt;
      if (t >= nextBuy) {
        nextBuy = t + 1;
        for (;;) {
          let best = -1, bc = Infinity;
          for (let u = 0; u < upgradeDefs.length; u++) if (g.canBuy(u) && g.cost(u) < bc) { bc = g.cost(u); best = u; }
          if (best < 0) break;
          g.buy(best);
        }
      }
    }
    for (let i = 0; i < 40; i++) updateCamera(1 / 30);
    return { mined: g.mined, coins: g.coins, balls: g.balls.length, won: g.won, levels: g.levels.slice() };
  },
};
