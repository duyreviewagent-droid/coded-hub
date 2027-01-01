'use strict';
// RHYTHM-LINE: you are a glowing line on black. Aim it through the target lines as they reach you on the beat.
const Q = new URLSearchParams(location.search);
const cv = document.getElementById('c'), cx = cv.getContext('2d');
const scene = document.createElement('canvas'), sx = scene.getContext('2d');
const mk = () => { const c = document.createElement('canvas'); return { c, x: c.getContext('2d') }; };
const blur = [mk(), mk(), mk(), mk()];          // 1/2, 1/4, 1/8, 1/16 resolution: the bloom chain
const vig = mk(), grain = mk();
const HAS_FILTER = 'filter' in CanvasRenderingContext2D.prototype;
let W = 0, H = 0, DPR = 1;
const FONT = '"SF Pro Display","Helvetica Neue",Helvetica,Arial,sans-serif';
const MONO = '"SF Mono",ui-monospace,Menlo,monospace';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, f) => a + (b - a) * f;

// ---------------------------------------------------------------- shop catalogue
const COLORS = [
  { id: 'cyan', name: 'Cyan', c: '#29e7ff', price: 0 },
  { id: 'magenta', name: 'Magenta', c: '#ff3ee8', price: 150 },
  { id: 'lime', name: 'Lime', c: '#9bff3a', price: 200 },
  { id: 'amber', name: 'Amber', c: '#ffae2b', price: 250 },
  { id: 'violet', name: 'Ultraviolet', c: '#a066ff', price: 350 },
  { id: 'ice', name: 'Ice White', c: '#d9f3ff', price: 500 },
  { id: 'gold', name: 'Gold Leaf', c: '#ffd45a', price: 800 },
  { id: 'rainbow', name: 'Spectrum', c: 'rainbow', price: 1500 },
  { id: 'plasma', name: 'Plasma', c: 'plasma', price: 2200 },
];
const TRAILS = [
  { id: 'tube', name: 'Neon Tube', desc: 'A clean glass neon tube.', price: 0 },
  { id: 'ribbon', name: 'Light Ribbon', desc: 'A soft band of light under your line.', price: 300 },
  { id: 'sparks', name: 'Sparks', desc: 'Throws hot sparks when it moves.', price: 600 },
  { id: 'echo', name: 'Echo', desc: 'Three fading afterimages follow you.', price: 900 },
  { id: 'helix', name: 'Helix', desc: 'Two strands twist around your line.', price: 1400 },
];
const UPGRADES = [
  { id: 'hp', name: 'Thicker Glass', desc: '+20 max health per level.', max: 3, base: 250 },
  { id: 'aim', name: 'Wide Lens', desc: 'Hit windows 8% wider per level.', max: 3, base: 300 },
  { id: 'speed', name: 'Fast Current', desc: 'Your line moves 8% faster per level.', max: 3, base: 300 },
  { id: 'coin', name: 'Coin Magnet', desc: '+15% coins per level.', max: 3, base: 350 },
  { id: 'revive', name: 'Second Spark', desc: 'Once per song, come back from 0 health.', max: 1, base: 1200 },
];
const upPrice = (u, lvl) => Math.round(u.base * (1 + lvl * 0.9) / 10) * 10;

// ---------------------------------------------------------------- save
const KEY = 'rhythmline-save-v1';
function defaults() {
  return {
    coins: 0, owned: { color: ['cyan'], trail: ['tube'] }, eq: { color: 'cyan', trail: 'tube' },
    up: { hp: 0, aim: 0, speed: 0, coin: 0, revive: 0 }, bought: [], cleared: {}, best: {},
    tutorialDone: false, diff: 1, lastSong: 0, plays: 0,
    settings: { music: 0.8, sfx: 0.8, offset: 0, afterglow: true, bloom: true, shake: true },
  };
}
function merge(dst, src) { for (const k in src) { if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && dst[k] && typeof dst[k] === 'object') merge(dst[k], src[k]); else dst[k] = src[k]; } return dst; }
let save = defaults();
try { if (!Q.has('fresh')) { const s = JSON.parse(localStorage.getItem(KEY)); if (s) merge(save, s); } } catch { }
if (Q.has('coins')) save.coins = +Q.get('coins');
if (Q.has('all')) { save.owned.color = COLORS.map(c => c.id); save.owned.trail = TRAILS.map(c => c.id); SONGS.forEach(s => save.bought.push(s.id)); }
if (Q.has('color')) save.eq.color = Q.get('color');
if (Q.has('trail')) save.eq.trail = Q.get('trail');
if (Q.has('diff')) save.diff = +Q.get('diff');
let savedFlash = 0;
function writeSave(flash) {
  if (Q.has('nosave')) return;
  try { localStorage.setItem(KEY, JSON.stringify(save)); if (flash) savedFlash = 1.8; } catch { }
}
setInterval(() => writeSave(true), 30000);
addEventListener('beforeunload', () => writeSave());
function applyAudioSettings() { AU.vol.music = save.settings.music; AU.vol.sfx = save.settings.sfx; AU.applyVol(); }
applyAudioSettings();

// ---------------------------------------------------------------- colour helpers
const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const whiten = (c, f) => c.map(v => v + (255 - v) * f);
function hsl(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360; const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}
function lineRGB(id, ph = 0) {
  const c = (COLORS.find(k => k.id === id) || COLORS[0]).c;
  if (c === 'rainbow') return hsl(ph * 140, 1, 0.6);
  if (c === 'plasma') { const f = 0.5 + 0.5 * Math.sin(ph * 4); return [lerp(255, 40, f), lerp(60, 220, f), 255]; }
  return hexRgb(c);
}
const animated = id => { const c = (COLORS.find(k => k.id === id) || COLORS[0]).c; return c === 'rainbow' || c === 'plasma'; };
const GOLD = [255, 222, 120], WHITE = [225, 238, 255], RED = [255, 38, 70], LAV = [190, 160, 255], DIM = [140, 165, 255];
const JC = [GOLD, null, [160, 185, 210], RED];   // judgement colours (great uses your line colour)
const JN = ['PERFECT', 'GREAT', 'GOOD', 'MISS'];

// ---------------------------------------------------------------- canvas
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  scene.width = cv.width; scene.height = cv.height;
  blur.forEach((b, i) => { b.c.width = Math.max(1, cv.width >> (i + 1)); b.c.height = Math.max(1, cv.height >> (i + 1)); });
  vig.c.width = cv.width; vig.c.height = cv.height;
  const g = vig.x.createRadialGradient(cv.width / 2, cv.height / 2, Math.min(cv.width, cv.height) * 0.35, cv.width / 2, cv.height / 2, Math.hypot(cv.width, cv.height) * 0.6);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.6)');
  vig.x.fillStyle = g; vig.x.fillRect(0, 0, cv.width, cv.height);
  clearScene();
}
function clearScene() { sx.setTransform(1, 0, 0, 1, 0, 0); sx.globalCompositeOperation = 'source-over'; sx.globalAlpha = 1; sx.fillStyle = '#000'; sx.fillRect(0, 0, scene.width, scene.height); }
grain.c.width = grain.c.height = 256;
{ const id = grain.x.createImageData(256, 256); for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; } grain.x.putImageData(id, 0, 0); }
let grainPat = null;
addEventListener('resize', resize);
resize();

// The scene canvas holds everything that glows; it is bloomed, and the crisp HUD is drawn on top.
function post(opts = {}) {
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = 1; cx.filter = 'none';
  cx.drawImage(scene, 0, 0);
  if (save.settings.bloom) {
    let src = scene;
    blur.forEach((b, i) => {
      b.x.globalCompositeOperation = 'copy'; b.x.imageSmoothingEnabled = true;
      if (HAS_FILTER && i > 0) b.x.filter = 'blur(1.5px)';
      b.x.drawImage(src, 0, 0, b.c.width, b.c.height); b.x.filter = 'none'; src = b.c;
    });
    cx.globalCompositeOperation = 'lighter'; cx.imageSmoothingEnabled = true;
    cx.globalAlpha = 0.5; cx.drawImage(blur[1].c, 0, 0, cv.width, cv.height);
    cx.globalAlpha = 0.6; cx.drawImage(blur[2].c, 0, 0, cv.width, cv.height);
    cx.globalAlpha = 0.7; cx.drawImage(blur[3].c, 0, 0, cv.width, cv.height);
    // glossy floor: a blurred, fading reflection of the field under the bottom rail
    if (opts.floor) {
      const by = Math.round(opts.floor * DPR), hh = cv.height - by, src2 = blur[0].c, k = src2.width / cv.width;
      const strips = 10;
      for (let s = 0; s < strips; s++) {
        const y0 = by + hh * s / strips, y1 = by + hh * (s + 1) / strips, sy0 = 2 * by - y1;
        cx.globalAlpha = 0.2 * Math.pow(1 - s / strips, 1.6);
        cx.save(); cx.translate(0, y0 + y1); cx.scale(1, -1);
        cx.drawImage(src2, 0, sy0 * k, src2.width, (y1 - y0) * k, 0, y0, cv.width, y1 - y0);
        cx.restore();
      }
    }
  }
  cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = 1;
  cx.drawImage(vig.c, 0, 0);
  if (!grainPat) grainPat = cx.createPattern(grain.c, 'repeat');
  cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = 0.03;
  cx.save(); cx.translate(Math.random() * 256, Math.random() * 256); cx.fillStyle = grainPat; cx.fillRect(-256, -256, cv.width + 512, cv.height + 512); cx.restore();
  cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = 1;
  cx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

// ---------------------------------------------------------------- drawing helpers
function neonPts(g, pts, rgb, w, a = 1, from = 0, to = pts.length) {
  if (to - from < 4) return;
  g.beginPath(); g.moveTo(pts[from], pts[from + 1]);
  for (let i = from + 2; i < to; i += 2) g.lineTo(pts[i], pts[i + 1]);
  stroke3(g, rgb, w, a);
}
function stroke3(g, rgb, w, a) {
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = rgba(rgb, 0.14 * a); g.lineWidth = w * 5; g.stroke();
  g.strokeStyle = rgba(rgb, 0.5 * a); g.lineWidth = w * 2.2; g.stroke();
  g.strokeStyle = rgba(whiten(rgb, 0.72), a); g.lineWidth = w; g.stroke();
}
function seg(g, x1, y1, x2, y2, rgb, w, a = 1) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); stroke3(g, rgb, w, a); }
function txt(g, s, x, y, size, color, align = 'left', weight = 600, font = FONT) {
  g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y);
}
// neon sign lettering: a coloured tube outline with a hot white core
function neonText(g, s, x, y, size, rgb, align = 'center', a = 1, weight = 700) {
  g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if (size < 40) {   // small lettering: solid, so it stays readable
    g.strokeStyle = rgba(rgb, 0.35 * a); g.lineWidth = size * 0.12; g.strokeText(s, x, y);
    g.fillStyle = rgba(whiten(rgb, 0.55), a); g.fillText(s, x, y); return;
  }
  // big lettering is bent glass tube: dark glass, coloured glow, white-hot core
  g.fillStyle = rgba(rgb, 0.06 * a); g.fillText(s, x, y);
  g.strokeStyle = rgba(rgb, 0.22 * a); g.lineWidth = size * 0.09; g.strokeText(s, x, y);
  g.strokeStyle = rgba(rgb, 0.85 * a); g.lineWidth = size * 0.035; g.strokeText(s, x, y);
  g.strokeStyle = rgba(whiten(rgb, 0.9), a); g.lineWidth = Math.max(1.2, size * 0.012); g.strokeText(s, x, y);
}
function headGlow(g, x, y, rgb, k = 1) {
  const r = 30 * k, gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(whiten(rgb, 0.5), 0.9)); gr.addColorStop(0.25, rgba(rgb, 0.45)); gr.addColorStop(1, rgba(rgb, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  const hz = g.createRadialGradient(x, y, 0, x, y, 220 * k);   // light scattering in the air around the head
  hz.addColorStop(0, rgba(rgb, 0.025)); hz.addColorStop(1, rgba(rgb, 0));
  g.fillStyle = hz; g.beginPath(); g.arc(x, y, 220 * k, 0, 7); g.fill();
  const L = 150 * k, st = g.createLinearGradient(x - L, 0, x + L, 0);   // anamorphic lens streak
  st.addColorStop(0, rgba(rgb, 0)); st.addColorStop(0.5, rgba(whiten(rgb, 0.6), 0.32 * Math.min(1.5, k))); st.addColorStop(1, rgba(rgb, 0));
  g.fillStyle = st; g.fillRect(x - L, y - 1, L * 2, 2);
  g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 3.3, 0, 7); g.fill();
}

// ---------------------------------------------------------------- particles + popups
const parts = [];
function burst(x, y, rgb, n, spd, life = 0.55, opt = {}) {
  for (let i = 0; i < n; i++) {
    const a = opt.dir != null ? opt.dir + (Math.random() - 0.5) * (opt.spread ?? 1.2) : Math.random() * Math.PI * 2, s = spd * (0.3 + Math.random() * 0.9);
    parts.push({ x, y, vx: Math.cos(a) * s + (opt.vx || 0), vy: Math.sin(a) * s, life: life * (0.5 + Math.random() * 0.7), max: 0, rgb, w: opt.w || 1.6, grav: opt.grav ?? 900 });
    parts[parts.length - 1].max = parts[parts.length - 1].life;
  }
}
function updParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; }
    const dr = Math.exp(-2.2 * dt); p.vx *= dr; p.vy = p.vy * dr + p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt;
  }
}
function drawParts(g) {
  g.lineCap = 'round';
  for (const p of parts) {
    const f = p.life / p.max, hot = whiten(p.rgb, f * 0.8);
    g.strokeStyle = rgba(hot, Math.min(1, f * 1.4)); g.lineWidth = p.w;
    g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025); g.stroke();
  }
}

// ---------------------------------------------------------------- trails (shared by gameplay + shop preview)
// hist: [{t,u}] oldest first. X(t) and Y(u) map into screen space.
function drawTrail(g, hist, X, Y, eq, now, scale = 1) {
  const pts = [], ts = [];
  for (const h of hist) { const x = X(h.t); if (x < -30) continue; pts.push(x, Y(h.u)); ts.push(h.t); }
  if (pts.length < 4) return;
  const w = 3 * scale, anim = animated(eq.color), base = lineRGB(eq.color, now);
  const draw = (P, a, ww) => {
    if (!anim) { neonPts(g, P, base, ww, a); return; }
    const CH = 16;
    for (let i = 0; i < P.length - 2; i += CH) neonPts(g, P, lineRGB(eq.color, ts[i >> 1] * 1.0), ww, a, i, Math.min(P.length, i + CH + 2));
  };
  if (eq.trail === 'ribbon') {
    g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = rgba(base, 0.06); g.lineWidth = 34 * scale; g.stroke();
    g.strokeStyle = rgba(base, 0.08); g.lineWidth = 16 * scale; g.stroke();
  }
  if (eq.trail === 'echo') for (let k = 3; k >= 1; k--) { const P = pts.map((v, i) => i % 2 ? v : v - k * 16 * scale); draw(P, 0.32 / k, w * 0.8); }
  if (eq.trail === 'helix') {
    for (const sgn of [1, -1]) {
      const P = pts.map((v, i) => i % 2 ? v + sgn * 8 * scale * Math.sin(ts[i >> 1] * 9) : v);
      draw(P, 0.75, w * 0.55);
    }
    draw(pts, 0.6, w * 0.6);
    return;
  }
  draw(pts, 1, w);
}

// ---------------------------------------------------------------- input
const keys = new Set();
const isUp = c => c === 'ArrowUp' || c === 'KeyW', isDown = c => c === 'ArrowDown' || c === 'KeyS';
const isLeft = c => c === 'ArrowLeft' || c === 'KeyA', isRight = c => c === 'ArrowRight' || c === 'KeyD';
const isOk = c => c === 'Enter' || c === 'Space' || c === 'NumpadEnter', isBack = c => c === 'Escape' || c === 'Backspace';
addEventListener('keydown', e => {
  if (e.metaKey) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'KeyM' && !e.repeat) { AU.vol.muted = !AU.vol.muted; AU.applyVol(); toast(AU.vol.muted ? 'SOUND OFF' : 'SOUND ON'); return; }
  SCENES[SC].key?.(e.code, e.repeat);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); if (SC === 'play' && P && !P.paused && !P.failed) pauseGame(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { writeSave(); if (SC === 'play' && P && !P.paused && !P.failed) pauseGame(true); } });
const mouse = { x: -1, y: -1, moved: false };
let regions = [];
cv.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = true; });
cv.addEventListener('mousedown', e => {
  if (SC === 'boot') { SCENES.boot.key('Enter'); return; }
  const r = regions.find(r => e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h);
  if (r) r.act(); else SCENES[SC].click?.(e.clientX, e.clientY);
});
function hoverRegions() {
  if (!mouse.moved) return;
  mouse.moved = false;
  const r = regions.find(r => r.hover && mouse.x >= r.x && mouse.x <= r.x + r.w && mouse.y >= r.y && mouse.y <= r.y + r.h);
  if (r) r.hover();
}

let toastMsg = '', toastT = 0;
function toast(m) { toastMsg = m; toastT = 2; }

// ---------------------------------------------------------------- music
const builtCache = new Map();
function built(def) { if (!builtCache.has(def)) builtCache.set(def, buildSong(def)); return builtCache.get(def); }
let musicPB = null, musicKind = '';
function menuMusic() {
  if (!AU.ready || (musicKind === 'menu' && musicPB && !musicPB.stopped)) return;
  stopMusic(); musicPB = AU.play(built(MENU_TRACK), AU.now() + 0.15, true); musicKind = 'menu';
}
function stopMusic(f) { if (musicPB) musicPB.stop(f); musicPB = null; musicKind = ''; }

// ---------------------------------------------------------------- scenes
let SC = 'boot', sceneT = 0, sel = 0;
function go(s, keepSel) { SC = s; sceneT = 0; if (!keepSel) sel = 0; parts.length = 0; clearScene(); SCENES[s].enter?.(); }
const unlocked = i => i === 0 || save.bought.includes(SONGS[i].id) || !!save.cleared[SONGS[i - 1].id];

// a vertical list of neon menu items; returns nothing, registers mouse regions
function menuList(items, x, y, gap, size, onAct, opt = {}) {
  items.forEach((it, i) => {
    const on = i === sel, yy = y + i * gap, label = typeof it === 'string' ? it : it.label;
    const col = opt.color || lineRGB(save.eq.color, sceneT);
    if (on) {
      neonText(sx, label, x, yy, size, col, opt.align || 'center', 1);
      sx.font = `700 ${size}px ${FONT}`; const tw = sx.measureText(label).width;
      const lx = opt.align === 'left' ? x : x - tw / 2;
      seg(sx, lx - 34, yy, lx - 18, yy, col, 2); seg(sx, lx + tw + 18, yy, lx + tw + 34, yy, col, 2);
    } else txt(sx, label, x, yy, size, 'rgba(200,210,235,0.55)', opt.align || 'center', 600);
    if (it.badge) { sx.font = `700 ${size}px ${FONT}`; txt(sx, it.badge, x + sx.measureText(label).width / 2 + 46, yy, 11, '#ffde78', 'left', 800); }
    sx.font = `700 ${size}px ${FONT}`; const tw = sx.measureText(label).width + 80;
    regions.push({ x: opt.align === 'left' ? x - 40 : x - tw / 2, y: yy - gap / 2, w: tw, h: gap, hover: () => { if (sel !== i) { sel = i; AU.S.move(); } }, act: () => { sel = i; onAct(i); } });
  });
}
function navList(code, n, onAct, onBack) {
  if (isUp(code)) { sel = (sel + n - 1) % n; AU.S.move(); }
  else if (isDown(code)) { sel = (sel + 1) % n; AU.S.move(); }
  else if (isOk(code)) onAct(sel);
  else if (isBack(code) && onBack) onBack();
}
function coinsHUD() {
  txt(cx, Math.floor(save.coins).toLocaleString(), W - 28, 34, 22, '#ffde78', 'right', 700, MONO);
  cx.fillStyle = '#ffd04a'; cx.beginPath(); cx.arc(W - 36 - cx.measureText(Math.floor(save.coins).toLocaleString()).width - 10, 34, 8, 0, 7); cx.fill();
  cx.strokeStyle = '#a07a10'; cx.lineWidth = 1.5; cx.stroke();
}
function footer(s) { txt(cx, s, W / 2, H - 26, 13, 'rgba(180,195,225,0.5)', 'center', 500); }

function drawLogo(y, size, a = 1) {
  const col = lineRGB(save.eq.color, sceneT);
  const flick = 0.92 + 0.08 * Math.sin(sceneT * 37) * Math.sin(sceneT * 11.3);   // a neon sign never burns perfectly steady
  sx.font = `700 ${size}px ${FONT}`;
  const w1 = sx.measureText('RHYTHM').width, w2 = sx.measureText('LINE').width, gap = size * 0.5, x0 = W / 2 - (w1 + gap + w2) / 2;
  neonText(sx, 'RHYTHM', x0, y, size, col, 'left', a * flick, 700);
  neonText(sx, 'LINE', x0 + w1 + gap, y, size, WHITE, 'left', a, 700);
  seg(sx, x0 + w1 + gap * 0.22, y, x0 + w1 + gap * 0.78, y, col, size * 0.03, a * flick);
}
// the title screen line is the real music signal, triggered on a rising edge like an oscilloscope
function scope(y, amp, rgb) {
  const w = AU.waveform(), pts = [];
  if (w) {
    let s = 0; for (let i = 1; i < 900; i++) if (w[i - 1] < 0 && w[i] >= 0) { s = i; break; }
    const n = 1024;
    for (let i = 0; i < n; i++) pts.push(i / (n - 1) * W, y - (w[s + i] || 0) * amp);
  } else for (let i = 0; i <= 200; i++) pts.push(i / 200 * W, y + Math.sin(i * 0.2 + sceneT * 3) * 4);
  neonPts(sx, pts, rgb, 2.2, 0.9);
}

const SCENES = {};
SCENES.boot = {
  draw() {
    drawLogo(H * 0.42, Math.min(110, W * 0.09), Math.min(1, sceneT * 1.5));
    const a = 0.45 + 0.4 * Math.sin(sceneT * 3);
    txt(sx, 'PRESS ANY KEY', W / 2, H * 0.62, 18, `rgba(220,230,255,${a})`, 'center', 600);
  },
  key() { AU.init(); applyAudioSettings(); AU.S.select(); go('title'); },
};
SCENES.title = {
  enter() { menuMusic(); },
  items() { return [{ label: 'PLAY' }, { label: 'TUTORIAL', badge: save.tutorialDone ? '' : 'START HERE' }, { label: 'SHOP' }, { label: 'SETTINGS' }]; },
  act(i) {
    AU.S.select();
    if (i === 0) go('select'); else if (i === 1) startTutorial(); else if (i === 2) go('shop'); else go('settings');
  },
  draw() {
    const col = lineRGB(save.eq.color, sceneT);
    scope(H * 0.5, H * 0.22, col);
    drawLogo(H * 0.25, Math.min(110, W * 0.09));
    menuList(this.items(), W / 2, H * 0.63, 52, 26, i => this.act(i));
  },
  hud() { coinsHUD(); footer('↑ ↓  or  W S  to choose     ENTER  select     M  mute'); },
  key(c) { navList(c, 4, i => this.act(i)); },
};

// ---------------------------------------------------------------- song select
let diffSel = save.diff, buyConfirm = -1;
const chartCache = new Map();
function chartFor(si, d) { const k = si + ':' + d; if (!chartCache.has(k)) chartCache.set(k, buildChart(built(SONGS[si]), d)); return chartCache.get(k); }
SCENES.select = {
  enter() { sel = save.lastSong || 0; buyConfirm = -1; diffSel = save.diff; menuMusic(); },
  act(i) {
    if (!unlocked(i)) {
      const s = SONGS[i];
      if (save.coins < s.price) { AU.S.error(); toast(`Clear ${SONGS[i - 1].name} or earn ${s.price} coins`); return; }
      if (buyConfirm !== i) { buyConfirm = i; AU.S.move(); return; }
      save.coins -= s.price; save.bought.push(s.id); AU.S.buy(); writeSave(true); buyConfirm = -1; return;
    }
    save.lastSong = i; save.diff = diffSel; AU.S.select(); startSong(i, diffSel);
  },
  draw() {
    const col = lineRGB(save.eq.color, sceneT);
    neonText(sx, 'SELECT A SONG', W * 0.08, 52, 30, col, 'left', 1, 800);
    const x0 = W * 0.08, y0 = H * 0.2, rh = Math.min(70, H * 0.1);
    SONGS.forEach((s, i) => {
      const y = y0 + i * rh, on = i === sel, lock = !unlocked(i);
      if (on) { sx.fillStyle = rgba(col, 0.07); sx.fillRect(x0 - 16, y - rh / 2 + 4, W * 0.38, rh - 8); seg(sx, x0 - 16, y - rh / 2 + 6, x0 - 16, y + rh / 2 - 6, col, 2.5); }
      txt(sx, String(i + 1).padStart(2, '0'), x0, y, 14, on ? rgba(col, 1) : 'rgba(160,175,210,0.5)', 'left', 600, MONO);
      txt(sx, s.name, x0 + 38, y - 9, 21, lock ? 'rgba(150,160,185,0.45)' : on ? '#fff' : 'rgba(210,220,240,0.75)', 'left', 700);
      txt(sx, `${s.mood} · ${s.bpm} BPM`, x0 + 38, y + 13, 12, 'rgba(160,175,210,0.55)', 'left', 500);
      const b = save.best[s.id + ':' + diffSel];
      if (lock) txt(sx, 'LOCKED', x0 + W * 0.36 - 20, y, 12, 'rgba(255,120,140,0.7)', 'right', 800);
      else if (b) txt(sx, b.grade, x0 + W * 0.36 - 20, y, 24, b.grade === 'S' ? '#ffde78' : '#fff', 'right', 800);
      regions.push({ x: x0 - 16, y: y - rh / 2, w: W * 0.38, h: rh, hover: () => { if (sel !== i) { sel = i; buyConfirm = -1; AU.S.move(); } }, act: () => { if (sel === i) this.act(i); else { sel = i; AU.S.move(); } } });
    });
    // detail panel
    const s = SONGS[sel], px = W * 0.54, pw = W * 0.38, lock = !unlocked(sel), ch = chartFor(sel, diffSel);
    neonText(sx, s.name, px, H * 0.2, Math.min(48, W * 0.04), lock ? [150, 160, 190] : col, 'left', 1, 800);
    const len = built(s).length;
    txt(sx, `${s.mood}   ·   ${s.bpm} BPM   ·   ${Math.floor(len / 60)}:${String(Math.round(len % 60)).padStart(2, '0')}`, px, H * 0.2 + 42, 15, 'rgba(190,205,235,0.7)', 'left', 500);
    // chart preview, drawn like a strip-chart recorder
    const by = H * 0.33, bh = H * 0.2;
    sx.strokeStyle = 'rgba(140,165,255,0.18)'; sx.lineWidth = 1; sx.strokeRect(px, by, pw, bh);
    const tx = t => px + 6 + (t / len) * (pw - 12), uy = u => by + bh - 6 - u * (bh - 12);
    sx.fillStyle = rgba(col, 0.85);
    for (const n of ch.taps) sx.fillRect(tx(n.t) - 0.75, uy(n.u) - 0.75, 1.5, 1.5);
    for (const p of ch.paths) { const P2 = []; for (let t = p.t0; t <= p.t1; t += 0.1) P2.push(tx(t), uy(pathU(p, t))); neonPts(sx, P2, LAV, 1.2, 0.8); }
    sx.fillStyle = rgba(RED, 0.7);
    for (const w of ch.walls) sx.fillRect(tx(w.t) - 0.5, by + 3, 1, 6);
    txt(sx, `${ch.taps.length} target lines   ${ch.paths.length} paths   ${ch.walls.length} red walls`, px, by + bh + 18, 13, 'rgba(170,185,215,0.6)', 'left', 500);
    // difficulty
    const dy = H * 0.66;
    txt(sx, 'DIFFICULTY', px, dy - 30, 12, 'rgba(170,185,215,0.6)', 'left', 700);
    DIFFS.forEach((d, i) => {
      const x = px + i * (pw / 3), on = i === diffSel;
      if (on) neonText(sx, d.name, x, dy, 22, i === 2 ? [255, 90, 110] : i === 0 ? [120, 255, 170] : col, 'left', 1, 800);
      else txt(sx, d.name, x, dy, 22, 'rgba(180,190,215,0.4)', 'left', 700);
      regions.push({ x, y: dy - 18, w: pw / 3 - 10, h: 36, act: () => { diffSel = i; AU.S.move(); } });
      const b = save.best[s.id + ':' + i];
      txt(sx, b ? `${b.grade}  ${b.score.toLocaleString()}  ${b.acc.toFixed(1)}%` : '—', x, dy + 26, 12, 'rgba(180,195,225,0.6)', 'left', 500, MONO);
    });
    if (lock) {
      const msg = buyConfirm === sel ? `PRESS ENTER AGAIN TO BUY FOR ${s.price}` : `Clear ${SONGS[sel - 1].name} to unlock, or buy for ${s.price} coins`;
      txt(sx, msg, px, H * 0.82, 16, buyConfirm === sel ? '#ffde78' : 'rgba(255,150,165,0.85)', 'left', 600);
    } else {
      const a = 0.6 + 0.4 * Math.sin(sceneT * 4);
      neonText(sx, 'ENTER  —  PLAY', px, H * 0.82, 24, col, 'left', a, 700);
      regions.push({ x: px, y: H * 0.82 - 20, w: 260, h: 40, act: () => this.act(sel) });
    }
  },
  hud() { coinsHUD(); footer('↑ ↓  song     ← →  difficulty     ENTER  play     ESC  back'); },
  key(c) {
    if (isLeft(c)) { diffSel = (diffSel + 2) % 3; AU.S.move(); return; }
    if (isRight(c)) { diffSel = (diffSel + 1) % 3; AU.S.move(); return; }
    const old = sel;
    navList(c, SONGS.length, i => this.act(i), () => { AU.S.back(); save.diff = diffSel; go('title'); });
    if (sel !== old) buyConfirm = -1;
  },
};

// ---------------------------------------------------------------- shop
let shopTab = 0;
const TABS = ['COLORS', 'TRAILS', 'UPGRADES', 'SONGS'];
const preview = { hist: [], t: 0 };
function shopItems() { return [COLORS, TRAILS, UPGRADES, SONGS.slice(1)][shopTab]; }
function shopState(it) {   // -> {label, price, can}
  if (shopTab === 0 || shopTab === 1) {
    const kind = shopTab === 0 ? 'color' : 'trail';
    if (save.eq[kind] === it.id) return { label: 'EQUIPPED', price: 0 };
    if (save.owned[kind].includes(it.id)) return { label: 'EQUIP', price: 0, can: true };
    return { label: `BUY  ${it.price}`, price: it.price, can: save.coins >= it.price };
  }
  if (shopTab === 2) { const l = save.up[it.id]; if (l >= it.max) return { label: 'MAXED', price: 0 }; const p = upPrice(it, l); return { label: `BUY  ${p}`, price: p, can: save.coins >= p }; }
  const i = SONGS.indexOf(it);
  if (unlocked(i)) return { label: 'OWNED', price: 0 };
  return { label: `BUY  ${it.price}`, price: it.price, can: save.coins >= it.price };
}
function shopAct(i) {
  const it = shopItems()[i], st = shopState(it);
  if (!st.can) { if (st.price) { AU.S.error(); toast('NOT ENOUGH COINS'); } return; }
  if (shopTab <= 1) {
    const kind = shopTab === 0 ? 'color' : 'trail';
    if (!save.owned[kind].includes(it.id)) { save.coins -= it.price; save.owned[kind].push(it.id); AU.S.buy(); }
    else AU.S.select();
    save.eq[kind] = it.id;
  } else if (shopTab === 2) { save.coins -= st.price; save.up[it.id]++; AU.S.buy(); }
  else { save.coins -= it.price; save.bought.push(it.id); AU.S.buy(); }
  writeSave(true);
}
SCENES.shop = {
  enter() { menuMusic(); preview.hist = []; },
  draw(dt) {
    const col = lineRGB(save.eq.color, sceneT);
    neonText(sx, 'SHOP', W * 0.08, 52, 30, col, 'left', 1, 800);
    TABS.forEach((t, i) => {
      const x = W * 0.08 + i * 150, y = 110, on = i === shopTab;
      if (on) { neonText(sx, t, x, y, 17, col, 'left', 1, 800); sx.font = `800 17px ${FONT}`; seg(sx, x, y + 16, x + sx.measureText(t).width, y + 16, col, 2); }
      else txt(sx, t, x, y, 17, 'rgba(180,190,215,0.45)', 'left', 700);
      regions.push({ x: x - 6, y: y - 16, w: 140, h: 34, act: () => { shopTab = i; sel = 0; AU.S.move(); } });
    });
    const items = shopItems(), x0 = W * 0.08, y0 = 170, rh = Math.min(58, (H - 250) / items.length);
    items.forEach((it, i) => {
      const y = y0 + i * rh + rh / 2, on = i === sel, st = shopState(it);
      if (on) { sx.fillStyle = rgba(col, 0.07); sx.fillRect(x0 - 16, y - rh / 2 + 3, W * 0.4, rh - 6); seg(sx, x0 - 16, y - rh / 2 + 5, x0 - 16, y + rh / 2 - 5, col, 2.5); }
      if (shopTab === 0) { const c = lineRGB(it.id, sceneT); seg(sx, x0, y, x0 + 26, y, c, 2.5); }
      txt(sx, it.name, x0 + (shopTab === 0 ? 40 : 0), y, 19, on ? '#fff' : 'rgba(210,220,240,0.7)', 'left', 700);
      if (shopTab === 2) for (let l = 0; l < it.max; l++) { sx.fillStyle = l < save.up[it.id] ? rgba(col, 0.95) : 'rgba(150,165,200,0.25)'; sx.fillRect(x0 + W * 0.2 + l * 18, y - 5, 12, 10); }
      const owned = st.label === 'EQUIPPED' || st.label === 'OWNED' || st.label === 'MAXED' || st.label === 'EQUIP';
      txt(sx, st.label, x0 + W * 0.4 - 30, y, 14, owned ? 'rgba(150,240,190,0.8)' : st.can ? '#ffde78' : 'rgba(255,140,150,0.6)', 'right', 800, MONO);
      regions.push({ x: x0 - 16, y: y - rh / 2, w: W * 0.4, h: rh, hover: () => { if (sel !== i) { sel = i; AU.S.move(); } }, act: () => { if (sel === i) shopAct(i); else { sel = i; AU.S.move(); } } });
    });
    // preview window: a live line using what you're looking at
    const it = items[sel] || items[0], bx = W * 0.56, by = 170, bw = W * 0.36, bh = Math.min(300, H * 0.42);
    sx.strokeStyle = 'rgba(140,165,255,0.16)'; sx.lineWidth = 1; sx.strokeRect(bx, by, bw, bh);
    preview.t += dt;
    const pt = preview.t, pu = 0.5 + 0.28 * Math.sin(pt * 2.1) + 0.12 * Math.sin(pt * 5.3 + 1);
    preview.hist.push({ t: pt, u: pu }); while (preview.hist.length && preview.hist[0].t < pt - 3) preview.hist.shift();
    const eq = { color: shopTab === 0 ? it.id : save.eq.color, trail: shopTab === 1 ? it.id : save.eq.trail };
    const hx = bx + bw * 0.72, X = t => hx + (t - pt) * bw * 0.32, Y = u => by + bh - 20 - u * (bh - 40);
    sx.save(); sx.beginPath(); sx.rect(bx, by, bw, bh); sx.clip();
    sx.globalCompositeOperation = 'lighter';
    drawTrail(sx, preview.hist, X, Y, eq, pt);
    headGlow(sx, hx, Y(pu), lineRGB(eq.color, pt), 0.8);
    if (eq.trail === 'sparks' && Math.random() < 0.6) burst(hx, Y(pu), lineRGB(eq.color, pt), 1, 140, 0.4, { vx: -120, grav: 500, w: 1.3 });
    drawParts(sx); sx.globalCompositeOperation = 'source-over'; sx.restore();
    const desc = shopTab === 0 ? 'Your line glows this colour.' : shopTab === 1 ? it.desc : shopTab === 2 ? `${it.desc}   Level ${save.up[it.id]} / ${it.max}` : `${it.mood} · ${it.bpm} BPM. Or unlock it free by clearing ${SONGS[SONGS.indexOf(it) - 1].name}.`;
    txt(sx, it.name, bx, by + bh + 30, 24, '#fff', 'left', 700);
    wrap(sx, desc, bx, by + bh + 60, bw, 15, 'rgba(190,205,235,0.75)');
  },
  hud() { coinsHUD(); footer('← →  tab     ↑ ↓  item     ENTER  buy / equip     ESC  back'); },
  key(c) {
    if (isLeft(c)) { shopTab = (shopTab + 3) % 4; sel = 0; AU.S.move(); return; }
    if (isRight(c)) { shopTab = (shopTab + 1) % 4; sel = 0; AU.S.move(); return; }
    navList(c, shopItems().length, shopAct, () => { AU.S.back(); go('title'); });
  },
};
function wrap(g, s, x, y, w, size, color) {
  g.font = `500 ${size}px ${FONT}`; const words = s.split(' '); let line = '', yy = y;
  for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (g.measureText(t).width > w && line) { txt(g, line, x, yy, size, color, 'left', 500); line = wd; yy += size * 1.5; } else line = t; }
  if (line) txt(g, line, x, yy, size, color, 'left', 500);
}

// ---------------------------------------------------------------- settings
let resetConfirm = false;
SCENES.settings = {
  enter() { menuMusic(); resetConfirm = false; },
  rows() {
    const s = save.settings, pct = v => `${Math.round(v * 100)}%`, on = v => v ? 'ON' : 'OFF';
    return [
      { label: 'MUSIC VOLUME', val: pct(s.music), bar: s.music, adj: d => { s.music = clamp(Math.round((s.music + d * 0.1) * 10) / 10, 0, 1); applyAudioSettings(); } },
      { label: 'SOUND EFFECTS', val: pct(s.sfx), bar: s.sfx, adj: d => { s.sfx = clamp(Math.round((s.sfx + d * 0.1) * 10) / 10, 0, 1); applyAudioSettings(); AU.S.hit(0); } },
      { label: 'AUDIO OFFSET', val: `${s.offset > 0 ? '+' : ''}${s.offset} ms`, adj: d => { s.offset = clamp(s.offset + d * 10, -200, 200); } },
      { label: 'PHOSPHOR AFTERGLOW', val: on(s.afterglow), adj: () => { s.afterglow = !s.afterglow; } },
      { label: 'BLOOM', val: on(s.bloom), adj: () => { s.bloom = !s.bloom; } },
      { label: 'SCREEN SHAKE', val: on(s.shake), adj: () => { s.shake = !s.shake; } },
      { label: resetConfirm ? 'PRESS ENTER AGAIN TO ERASE EVERYTHING' : 'RESET PROGRESS', val: '', act: () => { if (!resetConfirm) { resetConfirm = true; AU.S.error(); return; } save = defaults(); writeSave(true); applyAudioSettings(); resetConfirm = false; toast('PROGRESS ERASED'); } },
      { label: 'BACK', val: '', act: () => { AU.S.back(); writeSave(true); go('title'); } },
    ];
  },
  draw() {
    const col = lineRGB(save.eq.color, sceneT), rows = this.rows(), x0 = W / 2 - 300, y0 = H * 0.24, rh = 54;
    neonText(sx, 'SETTINGS', W / 2, H * 0.12, 34, col, 'center', 1, 800);
    rows.forEach((r, i) => {
      const y = y0 + i * rh, on = i === sel;
      if (on) { sx.fillStyle = rgba(col, 0.07); sx.fillRect(x0 - 20, y - rh / 2 + 4, 640, rh - 8); seg(sx, x0 - 20, y - rh / 2 + 6, x0 - 20, y + rh / 2 - 6, col, 2.5); }
      txt(sx, r.label, x0, y, 18, on ? '#fff' : 'rgba(200,210,235,0.65)', 'left', 700);
      if (r.bar != null) { sx.fillStyle = 'rgba(150,165,200,0.2)'; sx.fillRect(x0 + 330, y - 3, 180, 6); sx.fillStyle = rgba(col, 0.95); sx.fillRect(x0 + 330, y - 3, 180 * r.bar, 6); }
      if (r.val) txt(sx, r.val, x0 + 600, y, 16, on ? rgba(col, 1) : 'rgba(200,210,235,0.6)', 'right', 700, MONO);
      regions.push({ x: x0 - 20, y: y - rh / 2, w: 640, h: rh, hover: () => { if (sel !== i) { sel = i; AU.S.move(); } }, act: () => { sel = i; this.ok(r); } });
    });
    if (rows[sel].label === 'AUDIO OFFSET') wrap(sx, 'If target lines feel late compared with the music, raise this; if they feel early, lower it.', x0, y0 + rows.length * rh + 10, 600, 14, 'rgba(180,195,225,0.6)');
  },
  ok(r) { if (r.act) r.act(); else { r.adj(1); AU.S.move(); } },
  hud() { footer('↑ ↓  choose     ← →  change     ENTER  toggle     ESC  back'); },
  key(c) {
    const rows = this.rows(), r = rows[sel];
    if ((isLeft(c) || isRight(c)) && r.adj) { r.adj(isLeft(c) ? -1 : 1); AU.S.move(); return; }
    if (sel !== 6) resetConfirm = false;
    navList(c, rows.length, i => this.ok(rows[i]), () => { AU.S.back(); writeSave(true); go('title'); });
  },
};

// ---------------------------------------------------------------- gameplay
let P = null;
function newPlay(o) {
  const hpMax = 100 + 20 * save.up.hp;
  return Object.assign({
    u: 0.5, v: 0, t: -9, prevT: -9, prevU: 0.5, ti: 0, ki: 0, wi: 0, score: 0, combo: 0, maxCombo: 0, hp: hpMax, hpMax,
    counts: [0, 0, 0, 0], ticksHit: 0, ticksTotal: 0, wallsHit: 0, wallsDodged: 0, accSum: 0, accW: 0, coins: 0,
    hist: [], pops: [], failed: false, failT: 0, revived: false, done: false, flash: 0, redFlash: 0, shake: 0, comboPop: 0,
    paused: false, pauseSel: 0, endT: 0,
  }, o, { D: DIFFS[o.diff ?? 1] });
}
function startSong(si, diff) {
  stopMusic(0.05); AU.S.unmuffle();
  const song = built(SONGS[si]);
  P = newPlay({ mode: 'song', si, song, chart: buildChart(song, diff), diff });
  P.t0 = AU.now() + 1.0;
  P.pb = AU.play(song, P.t0, false);
  go('play');
}
function startTutorial() {
  stopMusic(0.05); AU.S.unmuffle();
  const tr = built(TUTOR_TRACK);
  P = newPlay({ mode: 'tutorial', song: tr, chart: { taps: [], paths: [], ticks: [], walls: [], step: tr.barDur / 16, length: Infinity }, diff: 0 });
  P.t0 = AU.now() + 0.3;
  P.pb = AU.play(tr, P.t0, true);
  P.tut = { step: 0, up: 0, down: 0, hits: 0, perf: 0, dodged: 0, lastSpawn: 0, path: null, stepT: 0 };
  go('play');
}
const songTime = () => AU.now() - P.t0 - save.settings.offset / 1000 - AU.latency();
const winMul = () => P.D.win * (1 + 0.08 * save.up.aim);
function uAt(t) { if (P.t <= P.prevT) return P.u; return P.prevU + (P.u - P.prevU) * clamp((t - P.prevT) / (P.t - P.prevT), 0, 1); }
function lay() { const top = H * (P.tut ? 0.22 : 0.15), bot = H * 0.85, px = W * 0.24, speed = W * P.D.scroll; return { top, bot, px, speed, Y: u => bot - u * (bot - top), X: t => px + (t - P.t) * speed }; }
function pop(s, rgb, big = 1) { const L = lay(); P.pops.push({ s, rgb, t: 0, x: L.px + 46, y: L.Y(P.u) - 34, big }); if (P.pops.length > 6) P.pops.shift(); }
function addCoins(x) { if (P.mode === 'song') P.coins += x * P.D.coin * (1 + 0.15 * save.up.coin); }
function damage(x) {
  if (P.mode === 'tutorial') { P.hp = Math.max(P.hpMax * 0.25, P.hp - x * P.D.drain); return; }
  P.hp -= x * P.D.drain;
  if (P.hp <= 0) die();
}
function die() {
  if (save.up.revive && !P.revived) { P.revived = true; P.hp = P.hpMax * 0.5; AU.S.revive(); P.flash = 1.5; pop('SECOND SPARK', GOLD, 1.3); return; }
  P.hp = 0; P.failed = true; P.failT = 0; AU.S.fail(); P.pb.stop(0.35);
}
function judgeTap(n) {
  const L = lay(), d = Math.abs(uAt(n.t) - n.u), w = winMul();
  const j = d <= WIN.perfect * w ? 0 : d <= WIN.great * w ? 1 : d <= WIN.good * w ? 2 : 3;
  n.j = j; P.accW += 1;
  const col = j === 1 ? lineRGB(save.eq.color, P.t) : JC[j], y = L.Y(n.u);
  if (j < 3) {
    P.combo++; P.maxCombo = Math.max(P.maxCombo, P.combo); P.counts[j]++;
    P.score += Math.round([300, 200, 100][j] * (1 + Math.min(P.combo, 100) / 50));
    P.hp = Math.min(P.hpMax, P.hp + [1.5, 1, 0.3][j]); addCoins([1, 0.7, 0.4][j]); P.accSum += [1, 0.75, 0.4][j];
    AU.S.hit(j, n.m || 76);
    burst(L.px, y, col, j === 0 ? 22 : 12, j === 0 ? 420 : 300, 0.55, { vx: -L.speed * 0.25 });
    if (j === 0) P.flash = Math.max(P.flash, 0.7);
    pop(JN[j], col);
    if (P.combo % 50 === 0) { AU.S.combo(Math.min(6, P.combo / 50)); P.comboPop = 1; pop(`${P.combo} COMBO`, GOLD, 1.3); }
    if (P.tut) { P.tut.hits++; if (j === 0) P.tut.perf++; }
  } else {
    P.counts[3]++; P.combo = 0; damage(10); AU.S.miss(); pop('MISS', RED);
  }
  P.comboPop = Math.max(P.comboPop, j < 3 ? 0.35 : 0);
}
function judgeTick(k) {
  const L = lay(), p = k.path, pu = pathU(p, k.t), ok = Math.abs(uAt(k.t) - pu) <= WIN.good * winMul() * 1.15;
  k.ok = ok; P.ticksTotal++; P.accW += 0.25;
  if (ok) {
    p.hit++; P.ticksHit++; P.score += 20; addCoins(0.15); P.hp = Math.min(P.hpMax, P.hp + 0.4); P.accSum += 0.25;
    burst(L.px, L.Y(pu), lineRGB(save.eq.color, P.t), 2, 160, 0.35, { vx: -L.speed * 0.3, grav: 300 });
    if ((p.ticks.indexOf(k) & 1) === 0) AU.S.tick(p.pts[0].m || 76);
  } else damage(1.5);
}
function judgeWall(w) {
  const L = lay(), u = uAt(w.t), m = 0.012;
  if (u >= w.lo - m && u <= w.hi + m) { w.ok = true; P.wallsDodged++; if (P.tut) P.tut.dodged++; return; }
  w.ok = false; P.wallsHit++; P.combo = 0; damage(18); AU.S.wall(); P.redFlash = 1; P.shake = 1;
  burst(L.px, L.Y(u), RED, 26, 380, 0.6); pop('OUCH', RED);
}
function pauseGame(p) {
  if (!P || P.failed || P.done) return;
  P.paused = p; P.pauseSel = 0; AU.pause(p); keys.clear();
}
function quitPlay() { if (P?.pb) P.pb.stop(0.1); AU.pause(false); AU.S.unmuffle(); P = null; go('title'); }

// tutorial: notes are spawned live, a few beats ahead, until each lesson is passed
const TUT = [
  { title: 'Move your line', sub: 'Hold  ↑ / W  to go up and  ↓ / S  to go down.' },
  { title: 'Aim through the target lines', sub: 'They arrive on the beat. Be at their height when they reach you.  Hit 5.' },
  { title: 'Dead centre is PERFECT', sub: 'The bright gold notch in the middle of each target scores the most.  Get 3 PERFECT.' },
  { title: 'Follow the path', sub: 'Keep your line on the glowing path for as long as it lasts.' },
  { title: 'Red walls hurt', sub: 'Slip through the gap in each red wall.  Dodge 4.' },
  { title: 'You\'re ready', sub: 'Hits earn coins. Spend them in the SHOP on colours, trails and upgrades.   ENTER to finish.' },
];
function tutUpdate(dt) {
  const T = P.tut, L = lay(), beat = 60 / P.song.bpm, lead = (W - L.px) / L.speed + 0.25, ch = P.chart;
  const nextBeat = t => Math.ceil(t / beat) * beat;
  T.stepT += dt;
  const advance = () => { T.step++; T.stepT = 0; T.hits = 0; T.perf = 0; T.dodged = 0; AU.S.select(); P.flash = 1; };
  const lastU = () => ch.taps.length ? ch.taps[ch.taps.length - 1].u : P.u;
  if (T.step === 0) { if (P.dir > 0) T.up += dt; if (P.dir < 0) T.down += dt; if (T.up > 0.35 && T.down > 0.35) advance(); }
  if (T.step === 1 || T.step === 2) {
    const tt = Math.max(T.lastSpawn + beat * 2, nextBeat(P.t + lead));
    if (tt < P.t + lead + 0.05) {
      let u = 0.15 + Math.random() * 0.7; const lim = BASE_V * 0.5 * beat * 2; u = clamp(u, lastU() - lim, lastU() + lim);
      ch.taps.push({ t: tt, u, m: [69, 72, 74, 76, 79, 81][Math.floor(u * 5.99)] }); T.lastSpawn = tt;
    }
    if (T.step === 1 && T.hits >= 5) advance();
    else if (T.step === 2 && T.perf >= 3) advance();
  }
  if (T.step === 3) {
    if (!T.path || (P.t > T.path.t1 + 0.3 && T.path.hit / T.path.total < 0.6)) {
      if (T.path) toast('KEEP ON THE PATH — AGAIN');
      const t0 = Math.max(nextBeat(P.t + lead), T.lastSpawn + beat * 2), pts = [];
      let u = clamp(P.u, 0.25, 0.75);
      for (let b = 0; b <= 8; b += 2) { pts.push({ t: t0 + b * beat, u, m: 74 }); u = clamp(u + (Math.random() < 0.5 ? -1 : 1) * (0.15 + Math.random() * 0.2), 0.15, 0.85); }
      const p = { pts, t0, t1: pts[pts.length - 1].t, hit: 0, total: 0, ticks: [] };
      for (let t = t0; t <= p.t1 + 1e-6; t += ch.step * 2) { const k = { t, path: p }; ch.ticks.push(k); p.ticks.push(k); p.total++; }
      ch.paths.push(p); T.path = p; T.lastSpawn = p.t1;
    } else if (P.t > T.path.t1 + 0.3) advance();
  }
  if (T.step === 4) {
    const tt = Math.max(T.lastSpawn + beat * 2, nextBeat(P.t + lead));
    if (tt < P.t + lead + 0.05) {
      const c = 0.2 + Math.random() * 0.6, h = 0.22;
      ch.walls.push({ t: tt, lo: c - h, hi: c + h }); T.lastSpawn = tt;
    }
    if (T.dodged >= 4) advance();
  }
}

function autoplay() {   // ?auto=1: a bot steers by the same keys a player would
  const ch = P.chart, t = P.t;
  let target = null, tt = Infinity;
  const tap = ch.taps[P.ti]; if (tap) { target = tap.u; tt = tap.t; }
  const w = ch.walls[P.wi]; if (w && w.t < tt) { target = (w.lo + w.hi) / 2; tt = w.t; }
  const k = ch.ticks[P.ki]; if (k && k.t < tt + 0.05 && k.t - t < 0.6) { target = pathU(k.path, t + 0.06); tt = k.t; }
  if (target == null) return 0;
  const d = target - P.u;
  if (Math.abs(d) < 0.01 + Math.abs(P.v) * 0.03) return 0;
  return d > 0 ? 1 : -1;
}

function updatePlay(dt) {
  if (P.paused) return;
  const ch = P.chart;
  P.prevT = P.t; P.prevU = P.u; P.t = songTime();
  if (P.prevT < -8) { P.prevT = P.t; }
  // movement: quick but smooth acceleration, like a needle with a little mass
  let dir = (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0) - (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0);
  if (Q.has('auto')) dir = P.tut && P.tut.step === 0 ? (P.t % 1 < 0.5 ? 1 : -1) : autoplay();
  P.dir = dir;
  const vmax = BASE_V * (1 + 0.08 * save.up.speed);
  if (P.failed) { P.v -= 2.5 * dt; P.failT += dt; }
  else P.v += (dir * vmax - P.v) * (1 - Math.exp(-dt / 0.045));
  P.u += P.v * dt;
  if (P.u < 0) { P.u = 0; P.v = Math.max(0, P.v) * (P.failed ? -0.3 : 0); } if (P.u > 1) { P.u = 1; P.v = Math.min(0, P.v); }
  P.hist.push({ t: P.t, u: P.u });
  while (P.hist.length > 2 && P.hist[0].t < P.t - 3) P.hist.shift();
  if (save.eq.trail === 'sparks' && !P.failed) { const L = lay(); if (Math.random() < dt * (14 + Math.abs(P.v) * 50)) burst(L.px, L.Y(P.u), lineRGB(save.eq.color, P.t), 1, 160, 0.45, { vx: -L.speed * 0.5, grav: 600, w: 1.3 }); }
  if (!P.failed) {
    while (P.ti < ch.taps.length && ch.taps[P.ti].t <= P.t) judgeTap(ch.taps[P.ti++]);
    while (P.ki < ch.ticks.length && ch.ticks[P.ki].t <= P.t) judgeTick(ch.ticks[P.ki++]);
    while (P.wi < ch.walls.length && ch.walls[P.wi].t <= P.t) judgeWall(ch.walls[P.wi++]);
  }
  if (P.tut) tutUpdate(dt);
  if (P.mode === 'song' && !P.failed && !P.done && P.t > ch.length + 0.3) { P.done = true; P.endT = P.t; AU.S.clear(); P.pb.stop(1.2); }
  if ((P.failed && P.failT > 2) || (P.done && P.t > P.endT + 1.6)) { finishSong(); return; }
  P.flash = Math.max(0, P.flash - dt * 2.5); P.redFlash = Math.max(0, P.redFlash - dt * 2.2); P.shake = Math.max(0, P.shake - dt * 3); P.comboPop = Math.max(0, P.comboPop - dt * 3);
  for (const p of P.pops) p.t += dt; while (P.pops.length && P.pops[0].t > 0.9) P.pops.shift();
}
// path tick lists for song charts (tutorial builds them as it goes)
function ensureTicks(ch) { if (ch._t) return; ch._t = 1; for (const p of ch.paths) p.ticks = []; for (const k of ch.ticks) k.path.ticks.push(k); }

let RESULT = null;
function finishSong() {
  const acc = P.accW ? P.accSum / P.accW * 100 : 0;
  const grade = P.failed ? 'F' : acc >= 95 ? 'S' : acc >= 90 ? 'A' : acc >= 80 ? 'B' : acc >= 70 ? 'C' : 'D';
  const cm = P.D.coin * (1 + 0.15 * save.up.coin);
  const bonus = P.failed ? 0 : Math.round((30 + ({ S: 60, A: 40, B: 25, C: 10, D: 0 })[grade]) * cm);
  const coins = Math.round(P.coins) + bonus, s = SONGS[P.si], key = s.id + ':' + P.diff, old = save.best[key];
  const newBest = !P.failed && (!old || P.score > old.score);
  if (newBest) save.best[key] = { score: P.score, acc, grade, combo: P.maxCombo };
  let unlockMsg = '';
  if (!P.failed) { const was = SONGS[P.si + 1] && unlocked(P.si + 1); save.cleared[s.id] = true; if (SONGS[P.si + 1] && !was) unlockMsg = `NEW SONG UNLOCKED: ${SONGS[P.si + 1].name}`; }
  save.coins += coins; save.plays++; writeSave(true);
  RESULT = { si: P.si, diff: P.diff, acc, grade, coins, bonus, newBest, unlockMsg, score: P.score, combo: P.maxCombo, counts: P.counts.slice(), ticks: [P.ticksHit, P.ticksTotal], walls: [P.wallsDodged, P.wallsDodged + P.wallsHit], failed: P.failed, name: s.name };
  P = null; AU.S.unmuffle(); go('results');
}

function drawPlay() {
  const L = lay(), { top, bot, px, speed, X, Y } = L, g = sx, t = P.t, ch = P.chart;
  ensureTicks(ch);
  const col = lineRGB(save.eq.color, t), beat = 60 / P.song.bpm;
  const tMin = t - px / speed - 0.2, tMax = t + (W - px) / speed + 0.2;
  const sh = save.settings.shake ? P.shake * 9 : 0;
  g.save(); g.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
  g.globalCompositeOperation = 'lighter';
  // beat grid: faint lines that scroll with the music
  for (let b = Math.ceil(tMin / beat); b * beat < tMax; b++) {
    const x = X(b * beat), bar = b % 4 === 0;
    g.strokeStyle = rgba(DIM, bar ? 0.09 : 0.035); g.lineWidth = 1; g.beginPath(); g.moveTo(x, top - 14); g.lineTo(x, bot + 14); g.stroke();
  }
  // rails
  const ph = ((t / beat) % 1 + 1) % 1, pulse = Math.exp(-ph * 5);
  for (const y of [top, bot]) seg(g, 0, y, W, y, DIM, 1, 0.22 + 0.1 * pulse);
  // hit line
  const hg = g.createLinearGradient(0, top, 0, bot); hg.addColorStop(0, rgba(col, 0)); hg.addColorStop(0.5, rgba(col, 0.18 + 0.25 * pulse)); hg.addColorStop(1, rgba(col, 0));
  g.fillStyle = hg; g.fillRect(px - 1, top, 2, bot - top);
  // paths
  const tol = WIN.good * winMul() * 1.15;
  for (const p of ch.paths) {
    if (p.t1 < tMin || p.t0 > tMax) continue;
    const a0 = Math.max(p.t0, tMin), a1 = Math.min(p.t1, tMax), dtS = 5 / speed, up = [], dn = [], fut = [];
    for (let tt = a0; tt <= a1 + dtS; tt += dtS) { const q = Math.min(tt, a1), u = pathU(p, q); up.push(X(q), Y(u + tol)); dn.push(X(q), Y(u - tol)); if (q >= t) fut.push(X(q), Y(u)); }
    g.beginPath(); g.moveTo(up[0], up[1]); for (let i = 2; i < up.length; i += 2) g.lineTo(up[i], up[i + 1]);
    for (let i = dn.length - 2; i >= 0; i -= 2) g.lineTo(dn[i], dn[i + 1]); g.closePath();
    g.fillStyle = rgba(LAV, 0.05); g.fill();
    neonPts(g, up, LAV, 0.8, 0.25); neonPts(g, dn, LAV, 0.8, 0.25);
    neonPts(g, fut, LAV, 2, 0.85);
    for (const k of p.ticks) {   // traced part: lit in your colour where you held it, red where you slipped
      if (k.ok === undefined || k.t < tMin) continue;
      const k2 = Math.min(k.t + ch.step * 2, p.t1), P2 = [];
      for (let tt = k.t; tt <= k2 + 1e-6; tt += dtS) P2.push(X(tt), Y(pathU(p, tt)));
      if (P2.length >= 4) neonPts(g, P2, k.ok ? col : RED, 2.2, k.ok ? 0.9 : 0.5);
    }
  }
  // red walls
  for (const w of ch.walls) {
    if (w.t < tMin || w.t > tMax) continue;
    const x = X(w.t), passed = w.ok !== undefined, fl = 0.85 + 0.15 * Math.sin(t * 60 + w.t * 13), a = passed ? (w.ok ? 0.3 : 0.6) : fl;
    for (const [u0, u1] of [[0, w.lo], [w.hi, 1]]) {
      if (u1 - u0 < 0.005) continue;
      const y0 = Y(u1), y1 = Y(u0);
      g.fillStyle = rgba(RED, 0.1 * a); g.fillRect(x - 9, y0, 18, y1 - y0);
      seg(g, x, y0, x, y1, RED, 3.5, a);
    }
    if (w.lo > 0.005) seg(g, x - 10, Y(w.lo), x + 10, Y(w.lo), RED, 2.5, a);
    if (w.hi < 0.995) seg(g, x - 10, Y(w.hi), x + 10, Y(w.hi), RED, 2.5, a);
  }
  // target lines
  const wm = winMul();
  let nextTap = null;
  for (const n of ch.taps) {
    if (n.t < tMin - 0.6) continue; if (n.t > tMax) break;
    const x = X(n.t), y = Y(n.u);
    if (n.j === undefined) {
      if (!nextTap) nextTap = n;
      const fade = clamp((W - x) / (W * 0.12), 0, 1);
      seg(g, x, Y(n.u + WIN.good * wm), x, Y(n.u - WIN.good * wm), WHITE, 1.8, 0.6 * fade);
      seg(g, x, Y(n.u + WIN.perfect * wm), x, Y(n.u - WIN.perfect * wm), GOLD, 3.2, fade);
      seg(g, x - 9, y, x + 9, y, GOLD, 1.6, fade);
      for (const s of [1, -1]) seg(g, x - 4, Y(n.u + s * WIN.good * wm), x + 4, Y(n.u + s * WIN.good * wm), WHITE, 1.2, 0.5 * fade);
    } else if (n.j < 3) {
      const age = t - n.t; if (age > 0.4) continue;
      const r = 8 + age * 140, c = n.j === 1 ? col : JC[n.j];
      g.strokeStyle = rgba(c, 0.8 * (1 - age / 0.4)); g.lineWidth = 2.5 * (1 - age / 0.4) + 0.5; g.beginPath(); g.arc(px, y, r, 0, 7); g.stroke();
    } else {
      const age = t - n.t; if (age > 0.7) continue;
      seg(g, x, Y(n.u + WIN.good * wm), x, Y(n.u - WIN.good * wm), RED, 1.8, 0.7 * (1 - age / 0.7));
    }
  }
  // tutorial aiming guide: a dotted line at the next target's height
  if (P.tut && nextTap && P.tut.step <= 2) {
    g.setLineDash([3, 7]); g.strokeStyle = rgba(GOLD, 0.35); g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(px, Y(nextTap.u)); g.lineTo(X(nextTap.t), Y(nextTap.u)); g.stroke(); g.setLineDash([]);
  }
  // you
  drawTrail(g, P.hist, X, Y, save.eq, t);
  const fa = P.failed ? Math.max(0, 1 - P.failT * 0.7) * (Math.random() < 0.3 ? 0.3 : 1) : 1;
  if (fa > 0) headGlow(g, px, Y(P.u), col, (1 + P.flash * 0.6) * fa);
  drawParts(g);
  // judgement pops
  for (const p of P.pops) {
    const a = 1 - p.t / 0.9, s = (p.big ? 22 : 18) * p.big * (1 + Math.max(0, 0.15 - p.t) * 2);
    neonText(g, p.s, p.x, p.y - p.t * 30, s, p.rgb, 'left', a, 800);
  }
  g.restore();
  g.globalCompositeOperation = 'source-over';
}

function drawPlayHUD() {
  const t = P.t, col = lineRGB(save.eq.color, t), g = cx;
  if (P.redFlash > 0) { const gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.6); gr.addColorStop(0, 'rgba(255,0,40,0)'); gr.addColorStop(1, `rgba(255,0,40,${0.35 * P.redFlash})`); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  if (!P.tut) {
    txt(g, 'SCORE', 28, 22, 11, 'rgba(170,185,215,0.55)', 'left', 700);
    txt(g, P.score.toLocaleString(), 26, 48, 30, '#fff', 'left', 600, MONO);
    const acc = P.accW ? P.accSum / P.accW * 100 : 100;
    txt(g, `${acc.toFixed(2)}%`, 28, 80, 15, 'rgba(200,215,240,0.75)', 'left', 600, MONO);
  }
  if (P.combo > 1) {
    txt(g, 'COMBO', W - 28, 22, 11, 'rgba(170,185,215,0.55)', 'right', 700);
    txt(g, `×${P.combo}`, W - 26, 50, 30 * (1 + P.comboPop * 0.25), P.combo >= 50 ? '#ffde78' : '#fff', 'right', 700, MONO);
  }
  if (P.mode === 'song') {
    const s = SONGS[P.si], pw = Math.min(320, W * 0.3), prog = clamp(t / P.chart.length, 0, 1);
    txt(g, `${s.name}  ·  ${P.D.name}`, W / 2, 22, 13, 'rgba(200,210,235,0.7)', 'center', 600);
    g.fillStyle = 'rgba(150,165,200,0.18)'; g.fillRect(W / 2 - pw / 2, 38, pw, 3);
    g.fillStyle = rgba(col, 0.9); g.fillRect(W / 2 - pw / 2, 38, pw * prog, 3);
  }
  // health: an LED segment meter
  const segs = 24, sw = 9, gap = 3, hx = 28, hy = H - 40, f = P.hp / P.hpMax;
  txt(g, 'HEALTH', hx, hy - 16, 11, 'rgba(170,185,215,0.55)', 'left', 700);
  for (let i = 0; i < segs; i++) {
    const on = i < Math.ceil(f * segs), c = f < 0.25 ? [255, 60, 80] : f < 0.5 ? [255, 180, 60] : [90, 255, 160];
    g.fillStyle = on ? rgba(c, f < 0.25 && Math.sin(t * 20) > 0 ? 0.6 : 0.95) : 'rgba(120,135,170,0.15)';
    g.fillRect(hx + i * (sw + gap), hy, sw, 14);
  }
  if (P.mode === 'song' && t < 2.2) {
    const a = clamp(Math.min(t + 1, 2.2 - t) * 1.5, 0, 1);
    txt(g, SONGS[P.si].name, W / 2, H * 0.4, 44, `rgba(255,255,255,${a})`, 'center', 800);
    txt(g, `${SONGS[P.si].mood} · ${SONGS[P.si].bpm} BPM · ${P.D.name}`, W / 2, H * 0.4 + 44, 16, `rgba(200,215,240,${a * 0.8})`, 'center', 500);
  }
  if (P.tut) {
    const T = TUT[P.tut.step], y = H * 0.08;
    txt(g, `LESSON ${P.tut.step + 1} / ${TUT.length}`, W / 2, y - 26, 11, 'rgba(170,185,215,0.6)', 'center', 800);
    txt(g, T.title, W / 2, y + 2, 26, '#fff', 'center', 700);
    txt(g, T.sub, W / 2, y + 32, 15, 'rgba(200,215,240,0.8)', 'center', 500);
    const prog = [null, P.tut.hits / 5, P.tut.perf / 3, P.tut.path ? P.tut.path.hit / Math.max(1, P.tut.path.total) / 0.6 : 0, P.tut.dodged / 4][P.tut.step];
    if (prog != null) { g.fillStyle = 'rgba(150,165,200,0.18)'; g.fillRect(W / 2 - 100, y + 52, 200, 3); g.fillStyle = rgba(col, 0.9); g.fillRect(W / 2 - 100, y + 52, 200 * clamp(prog, 0, 1), 3); }
    if (P.tut.step === 0) {
      const kx = W / 2, ky = H * 0.85 + 42, up = keys.has('ArrowUp') || keys.has('KeyW'), dn = keys.has('ArrowDown') || keys.has('KeyS');
      keyCap(g, kx - 30, ky, '↑', up); keyCap(g, kx + 30, ky, '↓', dn);
    }
  }
  txt(g, 'ESC  pause', W - 28, H - 26, 12, 'rgba(170,185,215,0.4)', 'right', 600);
  if (P.paused) drawPause();
}
function keyCap(g, x, y, s, on) {
  g.fillStyle = on ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.1)'; g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.5;
  rr(g, x - 20, y - 20, 40, 40, 7); g.fill(); g.stroke();
  txt(g, s, x, y + 1, 20, on ? '#000' : '#fff', 'center', 700);
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const pauseItems = () => P.mode === 'tutorial' ? ['RESUME', 'RESTART LESSONS', 'SKIP TUTORIAL'] : ['RESUME', 'RESTART', 'QUIT TO MENU'];
function pauseAct(i) {
  AU.pause(false);
  if (i === 0) { pauseGame(false); return; }
  if (i === 1) { const m = P.mode, si = P.si, d = P.diff; P.pb.stop(0.05); P = null; if (m === 'tutorial') startTutorial(); else startSong(si, d); return; }
  if (P.mode === 'tutorial') { save.tutorialDone = true; writeSave(); }
  quitPlay();
}
function drawPause() {
  const g = cx; g.fillStyle = 'rgba(0,0,0,0.72)'; g.fillRect(0, 0, W, H);
  txt(g, 'PAUSED', W / 2, H * 0.34, 44, '#fff', 'center', 800);
  pauseItems().forEach((s, i) => {
    const y = H * 0.48 + i * 52, on = i === P.pauseSel;
    txt(g, on ? `—  ${s}  —` : s, W / 2, y, 22, on ? '#fff' : 'rgba(200,210,235,0.5)', 'center', 700);
    regions.push({ x: W / 2 - 160, y: y - 24, w: 320, h: 48, hover: () => { P.pauseSel = i; }, act: () => pauseAct(i) });
  });
}
SCENES.play = {
  update(dt) { updatePlay(dt); },
  draw() { if (P) drawPlay(); },
  hud() { if (P) drawPlayHUD(); },
  floor() { return H * 0.85; },
  key(c, rep) {
    if (!P) return;
    if (P.paused) {
      const n = pauseItems().length;
      if (isUp(c)) P.pauseSel = (P.pauseSel + n - 1) % n; else if (isDown(c)) P.pauseSel = (P.pauseSel + 1) % n;
      else if (isOk(c)) pauseAct(P.pauseSel); else if ((isBack(c) || c === 'KeyP') && !rep) pauseAct(0);
      return;
    }
    if ((isBack(c) || c === 'KeyP') && !rep) { pauseGame(true); return; }
    if (P.tut && P.tut.step === TUT.length - 1 && isOk(c)) {
      const first = !save.tutorialDone; save.tutorialDone = true;
      if (first) { save.coins += 100; toast('+100 COINS FOR FINISHING THE TUTORIAL'); }
      writeSave(true); AU.S.buy(); quitPlay();
    }
  },
};

// ---------------------------------------------------------------- results
SCENES.results = {
  enter() { setTimeout(() => { if (SC === 'results') menuMusic(); }, 1500); },
  act(i) { AU.S.select(); if (i === 0) startSong(RESULT.si, RESULT.diff); else go('select'); },
  draw() {
    const R = RESULT, col = lineRGB(save.eq.color, sceneT), k = clamp(sceneT / 1.2, 0, 1), e = 1 - Math.pow(1 - k, 3);
    txt(sx, `${R.name}  ·  ${DIFFS[R.diff].name}`, W / 2, H * 0.1, 16, 'rgba(200,210,235,0.7)', 'center', 600);
    if (R.failed) neonText(sx, 'FAILED', W / 2, H * 0.24, 80, RED, 'center', Math.min(1, sceneT * 2), 800);
    else neonText(sx, R.grade, W / 2, H * 0.25, 130, R.grade === 'S' ? GOLD : col, 'center', Math.min(1, sceneT * 2), 800);
    const L = W / 2 - 300, Rr = W / 2 + 300; let y = H * 0.38;
    const row = (a, b, c = '#fff') => { txt(sx, a, L, y, 16, 'rgba(180,195,225,0.7)', 'left', 600); txt(sx, b, Rr, y, 18, c, 'right', 600, MONO); y += 30; };
    row('SCORE', Math.round(R.score * e).toLocaleString(), R.newBest ? '#ffde78' : '#fff');
    row('ACCURACY', `${(R.acc * e).toFixed(2)}%`);
    row('MAX COMBO', `×${R.combo}`);
    row('PERFECT  ·  GREAT  ·  GOOD  ·  MISS', R.counts.join('  ·  '));
    if (R.ticks[1]) row('PATH TRACED', `${Math.round(R.ticks[0] / R.ticks[1] * 100)}%`);
    if (R.walls[1]) row('RED WALLS DODGED', `${R.walls[0]} / ${R.walls[1]}`);
    row('COINS EARNED', `+${Math.round(R.coins * e)}${R.bonus ? `  (clear bonus ${R.bonus})` : ''}`, '#ffde78');
    if (R.newBest) neonText(sx, 'NEW BEST', W / 2, y + 8, 20, GOLD, 'center', 0.6 + 0.4 * Math.sin(sceneT * 6), 800);
    if (R.unlockMsg) txt(sx, R.unlockMsg, W / 2, y + 40, 16, 'rgba(150,240,190,0.9)', 'center', 700);
    menuList(['RETRY', 'SONG SELECT'], W / 2, H * 0.86, 44, 22, i => this.act(i));
  },
  hud() { coinsHUD(); },
  key(c) { navList(c, 2, i => this.act(i), () => { AU.S.back(); go('select'); }); },
};

// ---------------------------------------------------------------- app icon art (?icon=1)
function drawIcon() {
  clearScene(); sx.setTransform(DPR, 0, 0, DPR, 0, 0); sx.globalCompositeOperation = 'lighter';
  const s = Math.min(W, H), ox = (W - s) / 2, oy = (H - s) / 2, col = hexRgb('#29e7ff');
  const Y = u => oy + s * (0.8 - u * 0.6), pts = [];
  for (let i = 0; i <= 200; i++) { const f = i / 200, x = ox + s * (0.08 + f * 0.6); const u = 0.5 + 0.32 * Math.sin(f * 7.2 - 0.6) * Math.min(1, f * 2.2); pts.push(x, Y(u)); }
  for (let k = 0; k < 2; k++) {
    const x = ox + s * (0.78 + k * 0.12), u = k ? 0.32 : 0.62;
    seg(sx, x, Y(u + 0.12), x, Y(u - 0.12), WHITE, s * 0.006, 0.7); seg(sx, x, Y(u + 0.035), x, Y(u - 0.035), GOLD, s * 0.011, 1);
  }
  neonPts(sx, pts, col, s * 0.012, 1);
  headGlow(sx, pts[pts.length - 2], pts[pts.length - 1], col, s / 300);
  sx.globalCompositeOperation = 'source-over';
  post();
}

// ---------------------------------------------------------------- main loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; sceneT += dt;
  const S = SCENES[SC];
  S.update?.(dt);
  updParts(dt);
  // the scene canvas fades rather than clears during play: phosphor afterglow
  sx.setTransform(1, 0, 0, 1, 0, 0); sx.globalCompositeOperation = 'source-over'; sx.globalAlpha = 1;
  const keep = SC === 'play' && save.settings.afterglow ? Math.pow(0.16, dt * 60) : 0;
  sx.fillStyle = `rgba(0,0,0,${1 - keep})`; sx.fillRect(0, 0, scene.width, scene.height);
  sx.setTransform(DPR, 0, 0, DPR, 0, 0);
  regions = [];
  S.draw?.(dt);
  post({ floor: S.floor?.() });
  S.hud?.();
  hoverRegions();
  if (toastT > 0) { toastT -= dt; txt(cx, toastMsg, W / 2, H - 70, 16, `rgba(255,222,120,${Math.min(1, toastT * 2)})`, 'center', 700); }
  if (savedFlash > 0) { savedFlash -= dt; txt(cx, 'SAVED ✓', W - 28, H - 54, 13, `rgba(120,255,170,${Math.min(1, savedFlash)})`, 'right', 700); }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot
if (Q.has('icon')) { setTimeout(drawIcon, 50); }
else {
  const qs = Q.get('scene');
  if (qs) {
    AU.init(); applyAudioSettings();
    if (qs === 'play') startSong(+(Q.get('song') || 0), save.diff);
    else if (qs === 'tutorial') startTutorial();
    else if (qs === 'results') { RESULT = { si: 0, diff: 1, acc: 96.4, grade: 'S', coins: 212, bonus: 135, newBest: true, unlockMsg: 'NEW SONG UNLOCKED: Neon Drift', score: 48210, combo: 131, counts: [120, 18, 4, 2], ticks: [30, 32], walls: [14, 16], failed: false, name: 'First Light' }; go('results'); }
    else { if (Q.has('tab')) shopTab = +Q.get('tab'); go(qs); }
  }
  requestAnimationFrame(frame);
}
