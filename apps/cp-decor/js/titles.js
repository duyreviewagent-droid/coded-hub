// Text → image (port of TitleRenderer in Render.swift). Cached canvases; drawn top-down in a 2D canvas.
import { fontCSS } from './model.js';

const cache = new Map();
const measureCv = document.createElement('canvas').getContext('2d');

export function hexColor(hex) {
  let h = String(hex || '').trim().replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const v = parseInt(h, 16);
  const n = isNaN(v) ? 0xFFFFFF : v;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/** Lay out text into centred lines (word wrap at maxWidth). Kerning is added after every glyph, like Core Text's kern. */
function layout(c, text, maxWidth, kern) {
  const charW = ch => c.measureText(ch).width + kern;
  const widthOf = s => {
    if (!kern) return c.measureText(s).width;
    let w = 0; for (const ch of s) w += charW(ch); return w;
  };
  const lines = [];
  for (const para of text.split('\n')) {
    const words = para.split(/(\s+)/);
    let line = '';
    for (const w of words) {
      const test = line + w;
      if (line && widthOf(test.trimEnd()) > maxWidth && w.trim()) {
        lines.push(line.trimEnd());
        line = w.trimStart();
        // a single word wider than the box: break it by characters
        while (widthOf(line) > maxWidth && line.length > 1) {
          let k = line.length - 1;
          while (k > 1 && widthOf(line.slice(0, k)) > maxWidth) k--;
          lines.push(line.slice(0, k));
          line = line.slice(k);
        }
      } else line = test;
    }
    lines.push(line.trimEnd());
  }
  return lines.map(s => ({ s, w: widthOf(s) }));
}

function drawLine(c, s, x, y, kern, limit) {
  // returns how many characters were drawn
  if (!kern && limit == null) { c.fillText(s, x, y); return [...s].length; }
  let n = 0;
  for (const ch of s) {
    if (limit != null && n >= limit) break;
    c.fillText(ch, x, y);
    x += c.measureText(ch).width + kern;
    n++;
  }
  return n;
}

export function titleImage(ti, H, maxWidth, chars, spacing) {
  const text = ti.text || '';
  if (!text.length || chars === 0) return null;
  const key = `${chars}|${ti.font}|${ti.size}|${ti.color}|${ti.shadow}|${ti.box}|${spacing}|${H}|${maxWidth}|${text}`;
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }

  const fs = Math.max(6, ti.size * H);
  const font = fontCSS(ti.font, fs);
  const kern = spacing * fs * 0.1;
  measureCv.font = font;
  const lines = layout(measureCv, text, maxWidth, kern);
  const lineH = fs * 1.22;
  const tw = Math.max(...lines.map(l => l.w)), th = lines.length * lineH;
  const pad = fs * (ti.font === 'neon' ? 0.7 : 0.45);
  const w = Math.ceil(tw + pad * 2 + 2), h = Math.ceil(th + pad * 2 + 2);
  if (w <= 2 || h <= 2) return null;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  const col = hexColor(ti.color);
  if (ti.box) {
    const rx = pad - fs * 0.35, ry = pad - fs * 0.12, rw = tw + 2 + fs * 0.7, rh = th + 1 + fs * 0.24, r = fs * 0.22;
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.beginPath();
    if (c.roundRect) c.roundRect(rx, ry, rw, rh, r); else c.rect(rx, ry, rw, rh);
    c.fill();
  }
  c.font = font;
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  const drawAll = () => {
    let left = chars;
    lines.forEach((l, i) => {
      if (left != null && left <= 0) return;
      const x = pad + 1 + (tw - l.w) / 2, y = pad + 1 + lineH * (i + 0.5);
      const n = drawLine(c, l.s, x, y, kern, left);
      if (left != null) left -= n + 1; // +1 for the line break / space
    });
  };
  if (ti.font === 'neon') {
    c.shadowColor = rgb(col, 0.95); c.shadowBlur = fs * 0.55; c.fillStyle = rgb(col);
    drawAll();
    c.shadowColor = rgb(col); c.shadowBlur = fs * 0.18;
    drawAll();
    c.shadowColor = 'transparent'; c.shadowBlur = 0;
    c.fillStyle = rgb(col.map(v => Math.round(v * 0.4 + 255 * 0.6)));
    drawAll();
  } else {
    if (ti.shadow) { c.shadowColor = 'rgba(0,0,0,0.65)'; c.shadowBlur = fs * 0.22; c.shadowOffsetY = fs * 0.04; }
    c.fillStyle = rgb(col);
    drawAll();
  }
  cache.set(key, cv);
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  return cv;
}
