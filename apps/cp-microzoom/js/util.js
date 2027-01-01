'use strict';
// Small helpers shared by every drawing: random numbers, noise, glows, shaded balls, cached sprites.
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// value noise on a 256 grid, wrapped
const NOISE = (() => {
  const R = rng(1234), g = new Float32Array(256 * 256);
  for (let i = 0; i < g.length; i++) g[i] = R();
  return g;
})();
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const a = NOISE[(yi & 255) * 256 + (xi & 255)], b = NOISE[(yi & 255) * 256 + ((xi + 1) & 255)];
  const c = NOISE[((yi + 1) & 255) * 256 + (xi & 255)], d = NOISE[((yi + 1) & 255) * 256 + ((xi + 1) & 255)];
  const u = smooth(xf), v = smooth(yf);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, y, oct = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f); a *= 0.5; f *= 2.03; } return s / (1 - Math.pow(0.5, oct)); }

const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];

// soft round glow. Drawn from a cached picture per colour (scaling an image is far cheaper than a big gradient)
const GLOWS = new Map();
function glowSprite(col) {
  const key = (col[0] | 0) + ',' + (col[1] | 0) + ',' + (col[2] | 0);
  let s = GLOWS.get(key);
  if (!s) {
    if (GLOWS.size > 600) GLOWS.clear();
    s = document.createElement('canvas'); s.width = s.height = 128;
    const g = s.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(0.35, rgba(col, 0.45)); gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    GLOWS.set(key, s);
  }
  return s;
}
function glow(c, x, y, r, col, a = 1) {
  if (!(r > 0) || !(a > 0)) return;
  const ga = c.globalAlpha;
  c.globalAlpha = ga * Math.min(1, a);
  c.translate(x, y); blit(c, glowSprite(col), r); c.translate(-x, -y);
  c.globalAlpha = ga;
}
// a lit ball: base colour, highlight, shadow
function ball(c, x, y, r, base, hi, lo, lx = -0.4, ly = -0.45) {
  if (!(r > 0)) return;
  const g = c.createRadialGradient(x + lx * r, y + ly * r, r * 0.05, x, y, r);
  g.addColorStop(0, rgba(hi)); g.addColorStop(0.5, rgba(base)); g.addColorStop(1, rgba(lo));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
}
function disc(c, x, y, r, col) { c.fillStyle = col; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fill(); }
function ring(c, x, y, r, col, w) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.stroke(); }
// smooth closed shape through points [[x,y],...]
function blob(c, pts) {
  const n = pts.length; c.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n], q = pts[(i + 1) % n], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    if (i === 0) c.moveTo(mx, my); else c.quadraticCurveTo(p[0], p[1], mx, my);
  }
  c.closePath();
}
function wobblyCircle(r, n, amt, R, phase = 0) {
  const pts = [], o = [];
  for (let i = 0; i < 4; i++) o.push(R() * TAU);
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    const k = 1 + amt * (Math.sin(a * 2 + o[0] + phase) * 0.5 + Math.sin(a * 3 + o[1]) * 0.3 + Math.sin(a * 5 + o[2] - phase) * 0.2);
    pts.push([Math.cos(a) * r * k, Math.sin(a) * r * k]);
  }
  return pts;
}
// cached square sprite drawn once, centred, radius px/2
function sprite(n, key, px, fn) {
  n._sp = n._sp || {};
  let s = n._sp[key];
  if (!s) {
    s = document.createElement('canvas'); s.width = s.height = px;
    const g = s.getContext('2d'); g.translate(px / 2, px / 2); fn(g, px / 2); if (n.lens) feather(g, px / 2); n._sp[key] = s;
  }
  return s;
}
function blit(c, s, r, k = 1) {
  const R = r * k, m = c.getTransform(), W2 = c.canvas.width, H2 = c.canvas.height;
  // when hugely magnified, only copy the part of the picture that is actually on screen (much faster)
  if (m.b === 0 && m.c === 0 && R * 2 * Math.abs(m.a) > 2 * Math.max(W2, H2)) {
    const xa = -m.e / m.a, xb = (W2 - m.e) / m.a, ya = -m.f / m.d, yb = (H2 - m.f) / m.d;
    const x0 = Math.max(-R, Math.min(xa, xb)), x1 = Math.min(R, Math.max(xa, xb));
    const y0 = Math.max(-R, Math.min(ya, yb)), y1 = Math.min(R, Math.max(ya, yb));
    if (x1 <= x0 || y1 <= y0) return;
    const sc = s.width / (2 * R);
    c.drawImage(s, (x0 + R) * sc, (y0 + R) * sc, Math.max(0.01, (x1 - x0) * sc), Math.max(0.01, (y1 - y0) * sc), x0, y0, x1 - x0, y1 - y0);
    return;
  }
  c.drawImage(s, -R, -R, 2 * R, 2 * R);
}
// soft edge so a "lens" scene melts into what's around it
function rim(c, r, col, inner = 0.82) {
  const g = c.createRadialGradient(0, 0, r * inner, 0, 0, r);
  g.addColorStop(0, rgba(col, 0)); g.addColorStop(1, rgba(col, 1));
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
}
// fade a sprite's edge to transparent (used by "lens" scenes so they melt into the view around them)
function feather(g, R, inner = 0.72) {
  g.save(); g.globalCompositeOperation = 'destination-in';
  const gr = g.createRadialGradient(0, 0, R * inner, 0, 0, R * 0.995);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(-R, -R, 2 * R, 2 * R); g.restore();
}
function clipCircle(c, r) { c.beginPath(); c.arc(0, 0, r, 0, TAU); c.clip(); }

// ---------- formatting ----------
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const sup = n => String(n).split('').map(ch => SUP[ch] || ch).join('');
function sci(m) {
  const e = Math.floor(Math.log10(m)), k = m / Math.pow(10, e);
  return (Math.abs(k - 1) < 0.05 ? '' : k.toFixed(1) + ' × ') + '10' + sup(e) + ' m';
}
function nice(v) { return v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? v.toFixed(1).replace(/\.0$/, '') : v.toFixed(2).replace(/\.?0+$/, ''); }
function fmtLen(m) {
  const LY = 9.4607e15;
  if (m >= LY * 1e9) return nice(m / LY / 1e9) + ' billion light-years';
  if (m >= LY * 1e6) return nice(m / LY / 1e6) + ' million light-years';
  if (m >= LY * 0.5) return nice(m / LY) + ' light-years';
  if (m >= 1.496e11 * 0.5) return nice(m / 1.496e11) + ' AU (Earth–Sun distances)';
  if (m >= 1e3) return nice(m / 1e3) + ' km';
  if (m >= 1) return nice(m) + ' m';
  if (m >= 1e-2) return nice(m * 100) + ' cm';
  if (m >= 1e-3) return nice(m * 1e3) + ' mm';
  if (m >= 1e-6) return nice(m * 1e6) + ' µm (micrometres)';
  if (m >= 1e-9) return nice(m * 1e9) + ' nm (nanometres)';
  if (m >= 1e-12) return nice(m * 1e12) + ' pm (picometres)';
  if (m >= 1e-15) return nice(m * 1e15) + ' fm (femtometres)';
  return sci(m);
}
function fmtShort(m) { return fmtLen(m).replace(/ \(.*\)$/, ''); }
