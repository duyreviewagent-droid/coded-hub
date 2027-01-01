// tex.js — procedural canvas textures (no image files): ground, wood, brick, metal, faces, soft particle sprites.
import * as THREE from 'three';

export function RNG(seed = 1) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

const cache = new Map();
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function finish(c, rep = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
const hex = c => '#' + new THREE.Color(c).getHexString();
function shade(c, k) { const col = new THREE.Color(c); col.multiplyScalar(k); return '#' + col.getHexString(); }

// value-noise speckle with a few octaves of blotches
function blotch(ctx, w, h, rnd, base, vari, count, rmin, rmax, alpha = .18) {
  for (let i = 0; i < count; i++) {
    const r = rmin + rnd() * (rmax - rmin);
    ctx.globalAlpha = alpha * (0.4 + rnd() * 0.6);
    ctx.fillStyle = shade(base, 1 + (rnd() - .5) * vari);
    const x = rnd() * w, y = rnd() * h;
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      if (x + dx + r < 0 || x + dx - r > w || y + dy + r < 0 || y + dy - r > h) continue;
      ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, 7); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function groundTex(kind, color, seed = 3) {
  const key = 'g' + kind + color + seed;
  if (cache.has(key)) return cache.get(key);
  const S = 512, c = canvas(S, S), x = c.getContext('2d'), rnd = RNG(seed);
  x.fillStyle = hex(color); x.fillRect(0, 0, S, S);
  blotch(x, S, S, rnd, color, .5, 220, 20, 90, .12);
  blotch(x, S, S, rnd, color, .7, 2500, 1, 4, .35);
  if (kind === 'grass') {
    // blades
    for (let i = 0; i < 9000; i++) {
      const px = rnd() * S, py = rnd() * S, l = 3 + rnd() * 7, a = -Math.PI / 2 + (rnd() - .5) * 1.2;
      x.strokeStyle = shade(color, .7 + rnd() * .7); x.globalAlpha = .55; x.lineWidth = 1;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
    }
  } else if (kind === 'sand' || kind === 'snow' || kind === 'dirt') {
    blotch(x, S, S, rnd, color, kind === 'snow' ? .12 : .4, 6000, .5, 1.6, .5);
    if (kind === 'dirt') blotch(x, S, S, rnd, shade(color, .7), .3, 120, 2, 6, .6);  // pebbles
  } else if (kind === 'concrete' || kind === 'asphalt') {
    blotch(x, S, S, rnd, color, .3, 9000, .4, 1.2, .5);
    x.globalAlpha = .25; x.strokeStyle = shade(color, .6);
    for (let i = 0; i < 6; i++) { x.beginPath(); let px = rnd() * S, py = rnd() * S; x.moveTo(px, py); for (let k = 0; k < 8; k++) { px += (rnd() - .5) * 40; py += (rnd() - .5) * 40; x.lineTo(px, py); } x.stroke(); }
  }
  x.globalAlpha = 1;
  const t = finish(c, 1); cache.set(key, t); return t;
}

export function plankTex(color = 0x8a6a45, seed = 5, boards = 4) {
  const key = 'p' + color + seed + boards; if (cache.has(key)) return cache.get(key);
  const S = 256, c = canvas(S, S), x = c.getContext('2d'), rnd = RNG(seed);
  const bh = S / boards;
  for (let b = 0; b < boards; b++) {
    const col = shade(color, .82 + rnd() * .3);
    x.fillStyle = col; x.fillRect(0, b * bh, S, bh);
    for (let i = 0; i < 40; i++) { x.globalAlpha = .18; x.strokeStyle = shade(color, .55 + rnd() * .3); x.beginPath(); const y = b * bh + rnd() * bh; x.moveTo(0, y); x.bezierCurveTo(S * .3, y + (rnd() - .5) * 6, S * .7, y + (rnd() - .5) * 6, S, y + (rnd() - .5) * 4); x.stroke(); }
    x.globalAlpha = .7; x.fillStyle = shade(color, .35); x.fillRect(0, b * bh, S, 2);
    const cut = rnd() * S; x.fillRect(cut, b * bh, 2, bh);
  }
  x.globalAlpha = 1;
  const t = finish(c); cache.set(key, t); return t;
}

export function brickTex(color = 0x9a4b36, mortar = 0xb8b0a0, seed = 7) {
  const key = 'b' + color + mortar; if (cache.has(key)) return cache.get(key);
  const S = 256, c = canvas(S, S), x = c.getContext('2d'), rnd = RNG(seed);
  x.fillStyle = hex(mortar); x.fillRect(0, 0, S, S);
  const rows = 8, bw = S / 4, bh = S / rows;
  for (let r = 0; r < rows; r++) for (let i = -1; i < 5; i++) {
    const ox = (r % 2) * bw / 2;
    x.fillStyle = shade(color, .75 + rnd() * .45);
    x.fillRect(i * bw + ox + 2, r * bh + 2, bw - 4, bh - 4);
  }
  blotch(x, S, S, rnd, color, .4, 3000, .5, 1.5, .25);
  const t = finish(c); cache.set(key, t); return t;
}

export function metalTex(color = 0x8a9096, rust = 0, seed = 9) {
  const key = 'm' + color + rust; if (cache.has(key)) return cache.get(key);
  const S = 256, c = canvas(S, S), x = c.getContext('2d'), rnd = RNG(seed);
  x.fillStyle = hex(color); x.fillRect(0, 0, S, S);
  for (let i = 0; i < 300; i++) { x.globalAlpha = .08; x.fillStyle = shade(color, .8 + rnd() * .4); x.fillRect(0, rnd() * S, S, 1 + rnd() * 2); }
  if (rust) blotch(x, S, S, rnd, 0x7a3b16, .5, 160 * rust, 3, 26, .35);
  blotch(x, S, S, rnd, color, .4, 2000, .5, 1.2, .2);
  x.globalAlpha = 1;
  const t = finish(c); cache.set(key, t); return t;
}

export function stoneTex(color = 0x8b8984, seed = 11) {
  const key = 's' + color + seed; if (cache.has(key)) return cache.get(key);
  const S = 256, c = canvas(S, S), x = c.getContext('2d'), rnd = RNG(seed);
  x.fillStyle = hex(color); x.fillRect(0, 0, S, S);
  blotch(x, S, S, rnd, color, .5, 300, 6, 30, .2);
  blotch(x, S, S, rnd, color, .7, 5000, .5, 2, .4);
  blotch(x, S, S, rnd, 0x5d6b3a, .3, 30, 4, 18, .15); // lichen
  const t = finish(c); cache.set(key, t); return t;
}

export function barkTex(color = 0x5a4430, seed = 13) {
  const key = 'k' + color + seed; if (cache.has(key)) return cache.get(key);
  const S = 128, c = canvas(S, S * 2), x = c.getContext('2d'), rnd = RNG(seed);
  x.fillStyle = hex(color); x.fillRect(0, 0, S, S * 2);
  for (let i = 0; i < 70; i++) { x.globalAlpha = .4; x.strokeStyle = shade(color, .45 + rnd() * .5); x.lineWidth = 1 + rnd() * 3; const px = rnd() * S; x.beginPath(); x.moveTo(px, 0); for (let y = 0; y <= S * 2; y += 16) x.lineTo(px + (rnd() - .5) * 6, y); x.stroke(); }
  x.globalAlpha = 1;
  const t = finish(c); cache.set(key, t); return t;
}

// the classic smiley block face
export function faceTex(style = 0) {
  const key = 'f' + style; if (cache.has(key)) return cache.get(key);
  const S = 256, c = canvas(S, S), x = c.getContext('2d');
  x.clearRect(0, 0, S, S);
  x.fillStyle = '#1a1a1a'; x.strokeStyle = '#1a1a1a'; x.lineCap = 'round';
  const eye = (cx, cy, rx, ry) => { x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); };
  if (style === 1) { // cool: sunglasses
    x.fillRect(58, 92, 60, 30); x.fillRect(138, 92, 60, 30); x.fillRect(110, 98, 36, 8);
    x.lineWidth = 9; x.beginPath(); x.moveTo(98, 172); x.quadraticCurveTo(140, 186, 168, 160); x.stroke();
  } else if (style === 2) { // grin
    eye(100, 104, 11, 18); eye(156, 104, 11, 18);
    x.beginPath(); x.moveTo(80, 150); x.quadraticCurveTo(128, 215, 176, 150); x.closePath(); x.fill();
    x.fillStyle = '#fff'; x.fillRect(96, 152, 64, 12);
  } else if (style === 3) { // determined
    eye(100, 112, 10, 13); eye(156, 112, 10, 13);
    x.lineWidth = 8; x.beginPath(); x.moveTo(82, 88); x.lineTo(118, 98); x.moveTo(174, 88); x.lineTo(138, 98); x.stroke();
    x.beginPath(); x.moveTo(104, 170); x.lineTo(152, 166); x.stroke();
  } else if (style === 4) { // happy closed eyes
    x.lineWidth = 8; x.beginPath(); x.arc(100, 112, 14, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); x.beginPath(); x.arc(156, 112, 14, Math.PI * 1.1, Math.PI * 1.9); x.stroke();
    x.lineWidth = 9; x.beginPath(); x.arc(128, 140, 40, .2, Math.PI - .2); x.stroke();
    x.globalAlpha = .25; x.fillStyle = '#e0505a'; eye(78, 146, 14, 9); eye(178, 146, 14, 9);
  } else { // classic smile
    eye(100, 106, 10, 17); eye(156, 106, 10, 17);
    x.lineWidth = 9; x.beginPath(); x.arc(128, 132, 46, .35, Math.PI - .35); x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  cache.set(key, t); return t;
}

export function softSprite(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', key = 'soft') {
  if (cache.has(key)) return cache.get(key);
  const S = 128, c = canvas(S, S), x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); cache.set(key, t); return t;
}

// puffy smoke sprite: several overlapping blobs, so the smoke has shape
export function smokeSprite() {
  if (cache.has('smoke')) return cache.get('smoke');
  const S = 128, c = canvas(S, S), x = c.getContext('2d'), rnd = RNG(42);
  for (let i = 0; i < 14; i++) {
    const cx = S / 2 + (rnd() - .5) * 46, cy = S / 2 + (rnd() - .5) * 46, r = 18 + rnd() * 26;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
  }
  const t = new THREE.CanvasTexture(c); cache.set('smoke', t); return t;
}

export function splatTex(color) {
  const key = 'sp' + color; if (cache.has(key)) return cache.get(key);
  const S = 128, c = canvas(S, S), x = c.getContext('2d'), rnd = RNG(color & 0xffff);
  x.fillStyle = hex(color);
  x.beginPath(); x.arc(64, 64, 26, 0, 7); x.fill();
  for (let i = 0; i < 16; i++) { const a = rnd() * 7, d = 24 + rnd() * 34, r = 3 + rnd() * 9; x.beginPath(); x.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; cache.set(key, t); return t;
}

export function labelTex(text, color = '#fff', bg = 'rgba(0,0,0,.45)') {
  const c = canvas(256, 64), x = c.getContext('2d');
  x.font = 'bold 30px "Avenir Next", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const w = Math.min(250, x.measureText(text).width + 26);
  x.fillStyle = bg; x.beginPath(); x.roundRect(128 - w / 2, 10, w, 44, 12); x.fill();
  x.fillStyle = color; x.fillText(text, 128, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
