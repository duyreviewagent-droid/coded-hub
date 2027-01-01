// Crystalize — every surface texture is painted here on canvases at load time (no image files):
// facades (albedo + roughness/metal + normal + lit-window emissive), shopfronts with signs, asphalt,
// sidewalk slabs, grass, roof membranes, car paint details. All seeded, so a city looks the same each visit.
import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

let MAX_ANISO = 8;
export function setAniso(a) { MAX_ANISO = a; }

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function tex(c, srgb, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = MAX_ANISO;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// height canvas (grey) → tangent-space normal map
function normalFrom(hc, strength = 2) {
  const w = hc.width, h = hc.height;
  const src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = canvas(w, h), og = out.getContext('2d'), img = og.createImageData(w, h), d = img.data;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  return out;
}

// fine grain noise over a canvas (multiplicative-ish)
function grain(g, w, h, amt, r, size = 1) {
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let y = 0; y < h; y += size) for (let x = 0; x < w; x += size) {
    const n = (r() - 0.5) * amt;
    for (let yy = 0; yy < size && y + yy < h; yy++) for (let xx = 0; xx < size && x + xx < w; xx++) {
      const i = ((y + yy) * w + x + xx) * 4;
      d[i] = Math.max(0, Math.min(255, d[i] + n)); d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n)); d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
  }
  g.putImageData(img, 0, 0);
}
// soft blotches (weathering / stains)
function blotches(g, w, h, n, r, color, maxR, alpha) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = maxR * (0.3 + r());
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, color.replace('A', (alpha * r()).toFixed(3))); gr.addColorStop(1, color.replace('A', '0'));
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}
// vertical rain streaks below windows/sills
function streaks(g, w, h, n, r, alpha) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, len = 20 + r() * 120;
    const gr = g.createLinearGradient(0, y, 0, y + len);
    gr.addColorStop(0, `rgba(30,28,25,${alpha * r()})`); gr.addColorStop(1, 'rgba(30,28,25,0)');
    g.fillStyle = gr; g.fillRect(x, y, 1 + r() * 3, len);
  }
}

const hsl = (h, s, l) => `hsl(${h},${s}%,${l}%)`;

// ---- facades --------------------------------------------------------------------------------------
// One tile = BAYS bays × FLOORS floors. A bay is BAY_W metres wide, a floor FLOOR_H metres tall.
export const BAY_W = 3, FLOOR_H = 3.5, BAYS = 8, FLOORS = 8;
const FW = 1024, FH = 1024, bw = FW / BAYS, fh = FH / FLOORS;

const STYLES = {
  glass: { wall: '#2a3540', glass: [205, 22, 52], frame: '#3b4248', curtain: true, mull: 5, spandrel: 0.2, rough: 0.07, metal: 0.92 },
  bronze: { wall: '#2b2620', glass: [32, 28, 42], frame: '#141210', curtain: true, mull: 7, spandrel: 0.24, rough: 0.08, metal: 0.9 },
  teal: { wall: '#24383a', glass: [182, 26, 50], frame: '#c9cdd0', curtain: true, mull: 4, spandrel: 0.16, rough: 0.06, metal: 0.92 },
  office: { wall: '#a8a59e', glass: [210, 16, 40], frame: '#56595c', winW: 0.62, winH: 0.56, recess: true, rough: 0.08, metal: 0.82, conc: true },
  panel: { wall: '#d6d8d8', glass: [205, 18, 42], frame: '#7c8184', ribbon: true, winH: 0.46, rough: 0.07, metal: 0.85, panels: true },
  brick: { wall: '#7a3e2c', glass: [210, 12, 30], frame: '#e8e4dc', winW: 0.46, winH: 0.6, brick: true, sill: '#c9c2b4', rough: 0.1, metal: 0.7 },
  brick2: { wall: '#9a6b4f', glass: [210, 12, 30], frame: '#2a2a2a', winW: 0.5, winH: 0.58, brick: true, sill: '#b9b0a0', rough: 0.1, metal: 0.7 },
  stone: { wall: '#cdbf9f', glass: [210, 12, 32], frame: '#3d3a33', winW: 0.42, winH: 0.66, stone: true, cornice: true, sill: '#ddd2b8', rough: 0.1, metal: 0.7 },
  stucco: { wall: '#d8b98f', glass: [30, 12, 28], frame: '#5a3a22', winW: 0.38, winH: 0.5, stucco: true, shutters: true, rough: 0.12, metal: 0.6 },
};
export const STYLE_NAMES = Object.keys(STYLES);

export function facade(name, seed, warm = 0.5) {
  const S = STYLES[name], r = rng(seed);
  const A = canvas(FW, FH), Hc = canvas(FW, FH), O = canvas(FW, FH), E = canvas(FW, FH);
  const a = A.getContext('2d'), h = Hc.getContext('2d'), o = O.getContext('2d'), e = E.getContext('2d');
  // wall base
  a.fillStyle = S.wall; a.fillRect(0, 0, FW, FH);
  h.fillStyle = '#808080'; h.fillRect(0, 0, FW, FH);
  o.fillStyle = `rgb(0,${S.curtain ? 120 : 225},0)`; o.fillRect(0, 0, FW, FH);
  e.fillStyle = '#000'; e.fillRect(0, 0, FW, FH);

  if (S.brick) {
    const bh = 7, bwid = 22;
    for (let y = 0; y < FH; y += bh) {
      const off = (y / bh) % 2 ? bwid / 2 : 0;
      for (let x = -bwid; x < FW + bwid; x += bwid) {
        const l = r() * 14 - 7;
        a.fillStyle = `rgba(${l > 0 ? 255 : 0},${l > 0 ? 220 : 0},${l > 0 ? 200 : 0},${Math.abs(l) / 60})`;
        a.fillRect(x + off, y, bwid - 2, bh - 2);
      }
      a.fillStyle = 'rgba(200,190,175,0.35)'; a.fillRect(0, y + bh - 2, FW, 2);
      h.fillStyle = '#6a6a6a'; h.fillRect(0, y + bh - 2, FW, 2);
      for (let x = -bwid; x < FW + bwid; x += bwid) { a.fillRect(x + off - 2, y, 2, bh); h.fillRect(x + off - 2, y, 2, bh); }
    }
  }
  if (S.stone) {
    for (let y = 0; y < FH; y += 32) {
      const off = (y / 32) % 2 ? 40 : 0;
      a.fillStyle = 'rgba(90,80,60,0.25)'; a.fillRect(0, y, FW, 1.5);
      h.fillStyle = '#707070'; h.fillRect(0, y, FW, 1.5);
      for (let x = off; x < FW; x += 80) { a.fillRect(x, y, 1.5, 32); h.fillRect(x, y, 1.5, 32); }
    }
  }
  if (S.conc) {
    // precast panel joints, one per bay + floor
    for (let i = 0; i <= BAYS; i++) { a.fillStyle = 'rgba(60,60,60,0.35)'; a.fillRect(i * bw - 1, 0, 2, FH); h.fillStyle = '#6c6c6c'; h.fillRect(i * bw - 1, 0, 2, FH); }
  }
  if (S.panels) {
    for (let i = 0; i <= BAYS * 2; i++) { a.fillStyle = 'rgba(80,85,90,0.4)'; a.fillRect(i * bw / 2 - 1, 0, 2, FH); h.fillStyle = '#6e6e6e'; h.fillRect(i * bw / 2 - 1, 0, 2, FH); }
  }
  grain(a, FW, FH, S.curtain ? 6 : 22, r, 2);
  if (S.stucco) blotches(a, FW, FH, 60, r, 'rgba(120,80,40,A)', 90, 0.12);
  else if (!S.curtain) blotches(a, FW, FH, 40, r, 'rgba(40,36,30,A)', 80, 0.1);

  // windows
  for (let f = 0; f < FLOORS; f++) for (let b = 0; b < BAYS; b++) {
    const x0 = b * bw, y0 = f * fh;
    let wx, wy, ww, wh;
    if (S.curtain) { wx = x0 + S.mull / 2; ww = bw - S.mull; wy = y0 + fh * S.spandrel; wh = fh * (1 - S.spandrel) - S.mull / 2; }
    else if (S.ribbon) { wx = x0; ww = bw; wh = fh * S.winH; wy = y0 + fh * 0.3; }
    else { ww = bw * S.winW; wh = fh * S.winH; wx = x0 + (bw - ww) / 2; wy = y0 + fh * 0.22; }

    const [gh, gs, gl] = S.glass;
    const lit = r() < 0.46, blinds = r() < 0.28, light = 0.78 + r() * 0.22;
    // glass: dark, a little variation pane to pane, reflective
    const pl = gl + (r() - 0.5) * 6;
    const gg = a.createLinearGradient(0, wy, 0, wy + wh);
    gg.addColorStop(0, hsl(gh, gs, pl + 6)); gg.addColorStop(1, hsl(gh, gs, pl - 3));
    a.fillStyle = gg; a.fillRect(wx, wy, ww, wh);
    if (blinds) { // half-drawn blinds read through the glass
      const bhh = wh * (0.2 + r() * 0.6);
      a.fillStyle = `rgba(220,214,200,${S.curtain ? 0.18 : 0.3})`; a.fillRect(wx, wy, ww, bhh);
      for (let yy = wy; yy < wy + bhh; yy += 4) { a.fillStyle = 'rgba(0,0,0,0.06)'; a.fillRect(wx, yy, ww, 1); }
    }
    h.fillStyle = S.recess || !S.curtain ? '#4a4a4a' : '#7a7a7a'; h.fillRect(wx, wy, ww, wh);
    o.fillStyle = `rgb(0,${Math.round(S.rough * 255 + (blinds ? 40 : 0))},${Math.round(S.metal * 255)})`; o.fillRect(wx, wy, ww, wh);
    // frame
    a.strokeStyle = S.frame; a.lineWidth = S.curtain ? S.mull : 4; a.strokeRect(wx, wy, ww, wh);
    if (!S.curtain && !S.ribbon) { a.lineWidth = 3; a.beginPath(); a.moveTo(wx + ww / 2, wy); a.lineTo(wx + ww / 2, wy + wh); a.stroke(); }
    if (S.ribbon) { a.lineWidth = 3; a.beginPath(); a.moveTo(wx + ww / 2, wy); a.lineTo(wx + ww / 2, wy + wh); a.stroke(); }
    o.strokeStyle = 'rgb(0,140,200)'; o.lineWidth = S.curtain ? S.mull : 4; o.strokeRect(wx, wy, ww, wh);
    h.strokeStyle = '#a0a0a0'; h.lineWidth = 3; h.strokeRect(wx, wy, ww, wh);
    // sills / lintels
    if (S.sill) {
      a.fillStyle = S.sill; a.fillRect(wx - 6, wy + wh, ww + 12, 7); a.fillRect(wx - 4, wy - 8, ww + 8, 8);
      h.fillStyle = '#c8c8c8'; h.fillRect(wx - 6, wy + wh, ww + 12, 7); h.fillRect(wx - 4, wy - 8, ww + 8, 8);
      o.fillStyle = 'rgb(0,230,0)'; o.fillRect(wx - 6, wy + wh, ww + 12, 7);
    }
    if (S.shutters) {
      a.fillStyle = '#4a6b5a'; a.fillRect(wx - ww * 0.32, wy, ww * 0.3, wh); a.fillRect(wx + ww + 2, wy, ww * 0.3, wh);
      for (let yy = wy; yy < wy + wh; yy += 5) { a.fillStyle = 'rgba(0,0,0,0.2)'; a.fillRect(wx - ww * 0.32, yy, ww * 0.3, 1); a.fillRect(wx + ww + 2, yy, ww * 0.3, 1); }
    }
    // lit interior for night: warm or cool, brighter toward the top (ceiling lights), with silhouettes
    if (lit) {
      const warmW = r() < warm;
      const col = warmW ? [255, 196, 120] : [205, 225, 255];
      const eg = e.createLinearGradient(0, wy, 0, wy + wh);
      eg.addColorStop(0, `rgba(${col},${light})`); eg.addColorStop(1, `rgba(${col},${light * 0.55})`);
      e.fillStyle = eg; e.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      if (blinds) { e.fillStyle = 'rgba(0,0,0,0.5)'; for (let yy = wy; yy < wy + wh * 0.6; yy += 4) e.fillRect(wx, yy, ww, 1.5); }
      if (r() < 0.25) { e.fillStyle = 'rgba(0,0,0,0.75)'; const px = wx + r() * ww * 0.7; e.fillRect(px, wy + wh * 0.35, ww * 0.12, wh * 0.65); e.beginPath(); e.arc(px + ww * 0.06, wy + wh * 0.3, ww * 0.06, 0, 7); e.fill(); }
      if (r() < 0.3) { e.fillStyle = 'rgba(0,0,0,0.6)'; e.fillRect(wx + ww * 0.1, wy + wh * 0.7, ww * 0.8, wh * 0.3); }
      e.strokeStyle = '#000'; e.lineWidth = S.curtain ? S.mull : 5; e.strokeRect(wx, wy, ww, wh);
    }
  }
  // floor slab lines and cornices
  for (let f = 0; f < FLOORS; f++) {
    const y = f * fh;
    if (S.cornice) {
      a.fillStyle = '#e2d7bd'; a.fillRect(0, y, FW, 9); a.fillStyle = 'rgba(0,0,0,0.25)'; a.fillRect(0, y + 9, FW, 3);
      h.fillStyle = '#d8d8d8'; h.fillRect(0, y, FW, 9);
    } else if (S.curtain) {
      a.fillStyle = S.frame; a.fillRect(0, y, FW, 3);
    }
  }
  if (!S.curtain) streaks(a, FW, FH, 160, r, 0.18);
  return {
    map: tex(A, true), orm: tex(O, false), normal: tex(normalFrom(Hc, S.curtain ? 1.2 : 3), false), emissive: tex(E, true),
    tileW: BAYS * BAY_W, tileH: FLOORS * FLOOR_H,
  };
}

// ---- shopfronts: 8 bays × one 4.5 m storey; awnings + signs + big glass ----------------------------
const SHOPS = ['CAFÉ', 'BAKERY', 'PHARMACY', 'BOOKS', 'DELI', 'FLOWERS', 'NOODLES', 'BANK', 'OPTICIAN', 'PIZZA', 'GROCERY', 'TAILOR', 'HARDWARE', 'RAMEN', 'GALLERY', 'BARBER', 'MARKET', 'TEA', 'SHOES', 'RECORDS', 'DINER', 'HOTEL', 'BIKES', 'SUSHI', 'LAUNDRY', 'BISTRO', 'JEWELRY', 'TOYS'];
export const SHOP_H = 4.5;
export function shopfront(seed) {
  const r = rng(seed), W = 1024, H = 256;
  const A = canvas(W, H), Hc = canvas(W, H), O = canvas(W, H), E = canvas(W, H);
  const a = A.getContext('2d'), h = Hc.getContext('2d'), o = O.getContext('2d'), e = E.getContext('2d');
  a.fillStyle = '#2c2a28'; a.fillRect(0, 0, W, H); h.fillStyle = '#808080'; h.fillRect(0, 0, W, H);
  o.fillStyle = 'rgb(0,200,0)'; o.fillRect(0, 0, W, H); e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  // shops 2 bays wide each (6 m)
  const sw = W / 4;
  for (let s = 0; s < 4; s++) {
    const x0 = s * sw, hue = Math.floor(r() * 360), dark = r() < 0.5;
    const name = SHOPS[Math.floor(r() * SHOPS.length)];
    // pilasters
    const pil = dark ? '#1e1d1c' : hsl(hue, 10, 70);
    a.fillStyle = pil; a.fillRect(x0, 0, sw, H);
    // sign band
    const signC = hsl(hue, 45 + r() * 30, dark ? 25 : 40);
    a.fillStyle = signC; a.fillRect(x0 + 6, 18, sw - 12, 46);
    h.fillStyle = '#a0a0a0'; h.fillRect(x0 + 6, 18, sw - 12, 46);
    a.font = `bold ${30}px Helvetica, Arial`; a.textAlign = 'center'; a.textBaseline = 'middle';
    a.fillStyle = '#f4efe6'; a.fillText(name, x0 + sw / 2, 42);
    e.font = a.font; e.textAlign = 'center'; e.textBaseline = 'middle';
    e.fillStyle = r() < 0.5 ? `hsl(${hue},90%,65%)` : '#fff2d0'; e.fillText(name, x0 + sw / 2, 42);
    // glass + door
    const gx = x0 + 14, gy = 80, gw = sw - 28, gh = H - 90;
    const gr = a.createLinearGradient(0, gy, 0, gy + gh); gr.addColorStop(0, '#2d3a44'); gr.addColorStop(1, '#141a1f');
    a.fillStyle = gr; a.fillRect(gx, gy, gw, gh);
    // interior hints: shelves / tables, warm
    for (let k = 0; k < 4; k++) { a.fillStyle = `rgba(${150 + r() * 80},${120 + r() * 60},${90 + r() * 40},0.25)`; a.fillRect(gx + r() * gw * 0.8, gy + gh * 0.45 + r() * gh * 0.4, 20 + r() * 50, 8 + r() * 30); }
    o.fillStyle = 'rgb(0,18,220)'; o.fillRect(gx, gy, gw, gh);
    h.fillStyle = '#5a5a5a'; h.fillRect(gx, gy, gw, gh);
    const eg = e.createLinearGradient(0, gy, 0, gy + gh); eg.addColorStop(0, 'rgba(255,215,160,0.95)'); eg.addColorStop(1, 'rgba(255,190,120,0.5)');
    e.fillStyle = eg; e.fillRect(gx, gy, gw, gh);
    const dx = gx + (r() < 0.5 ? 6 : gw - 56);
    a.strokeStyle = '#111'; a.lineWidth = 5; a.strokeRect(gx, gy, gw, gh); a.strokeRect(dx, gy + 6, 50, gh - 6);
    e.strokeStyle = '#000'; e.lineWidth = 5; e.strokeRect(gx, gy, gw, gh); e.fillStyle = 'rgba(0,0,0,0.4)'; e.fillRect(dx, gy + 6, 50, gh - 6);
    a.fillStyle = '#999'; a.fillRect(dx + 40, gy + gh * 0.5, 4, 14);
    // stall riser
    a.fillStyle = pil; a.fillRect(gx, H - 12, gw, 12); e.fillStyle = '#000'; e.fillRect(gx, H - 12, gw, 12);
  }
  grain(a, W, H, 10, r, 1);
  return { map: tex(A, true), orm: tex(O, false), normal: tex(normalFrom(Hc, 2), false), emissive: tex(E, true), tileW: 24, tileH: SHOP_H };
}

// ---- awning stripes (fabric) -----------------------------------------------------------------------
export function awning(seed) {
  const r = rng(seed), c = canvas(256, 64), g = c.getContext('2d');
  for (let i = 0; i < 8; i++) { const hue = Math.floor(r() * 360); g.fillStyle = hsl(hue, 55, 38); g.fillRect(i * 32, 0, 32, 64); g.fillStyle = '#eee8dc'; for (let k = 0; k < 2; k++) g.fillRect(i * 32 + 8 + k * 12, 0, 6, 64); }
  grain(g, 256, 64, 18, r);
  return tex(c, true);
}

// ---- ground surfaces ------------------------------------------------------------------------------
export function asphalt(seed, wet = 0) {
  const r = rng(seed), N = 512;
  const A = canvas(N, N), Hc = canvas(N, N), O = canvas(N, N);
  const a = A.getContext('2d'), h = Hc.getContext('2d'), o = O.getContext('2d');
  a.fillStyle = '#3a3b3d'; a.fillRect(0, 0, N, N); h.fillStyle = '#808080'; h.fillRect(0, 0, N, N);
  grain(a, N, N, 34, r, 1); grain(h, N, N, 90, r, 1);
  blotches(a, N, N, 30, r, 'rgba(20,20,22,A)', 70, 0.35);
  blotches(a, N, N, 20, r, 'rgba(90,90,92,A)', 50, 0.2);
  // cracks / patch seams
  a.strokeStyle = 'rgba(15,15,15,0.5)'; h.strokeStyle = '#555';
  for (let i = 0; i < 6; i++) {
    let x = r() * N, y = r() * N; a.beginPath(); h.beginPath(); a.moveTo(x, y); h.moveTo(x, y);
    for (let k = 0; k < 10; k++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; a.lineTo(x, y); h.lineTo(x, y); }
    a.lineWidth = 1.2; h.lineWidth = 1.5; a.stroke(); h.stroke();
  }
  // roughness: dry 0.9, wet puddles near 0.05
  const img = o.createImageData(N, N), d = img.data, ad = a.getImageData(0, 0, N, N).data;
  const pud = [];
  for (let i = 0; i < 14; i++) pud.push([r() * N, r() * N, 20 + r() * 60]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    let rough = 0.82 + (r() - 0.5) * 0.12;
    if (wet) {
      let p = 0; for (const [px, py, pr] of pud) { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { const dd = Math.hypot(x - px - ox, y - py - oy) / pr; if (dd < 1) p = Math.max(p, 1 - dd * dd); } }
      rough = rough * (1 - wet * 0.55) * (1 - Math.min(1, p * 2.5)) + 0.04;
    }
    d[i] = 0; d[i + 1] = Math.max(0, Math.min(255, rough * 255)); d[i + 2] = 0; d[i + 3] = 255;
  }
  o.putImageData(img, 0, 0);
  if (wet) { const ia = a.getImageData(0, 0, N, N); for (let i = 0; i < ia.data.length; i += 4) { ia.data[i] *= 0.62; ia.data[i + 1] *= 0.62; ia.data[i + 2] *= 0.64; } a.putImageData(ia, 0, 0); }
  return { map: tex(A, true), orm: tex(O, false), normal: tex(normalFrom(Hc, 1.4), false) };
}

export function sidewalk(seed, tint = '#a9a59c') {
  const r = rng(seed), N = 512, tiles = 4;
  const A = canvas(N, N), Hc = canvas(N, N);
  const a = A.getContext('2d'), h = Hc.getContext('2d');
  a.fillStyle = tint; a.fillRect(0, 0, N, N); h.fillStyle = '#808080'; h.fillRect(0, 0, N, N);
  const t = N / tiles;
  for (let i = 0; i < tiles; i++) for (let j = 0; j < tiles; j++) {
    const l = (r() - 0.5) * 18; a.fillStyle = `rgba(${l > 0 ? '255,255,255' : '0,0,0'},${Math.abs(l) / 100})`; a.fillRect(i * t, j * t, t, t);
  }
  grain(a, N, N, 26, r, 1); grain(h, N, N, 40, r, 1);
  blotches(a, N, N, 18, r, 'rgba(40,38,34,A)', 50, 0.25);
  for (let i = 0; i <= tiles; i++) { a.fillStyle = 'rgba(40,40,40,0.55)'; a.fillRect(i * t - 1.5, 0, 3, N); a.fillRect(0, i * t - 1.5, N, 3); h.fillStyle = '#3c3c3c'; h.fillRect(i * t - 2, 0, 4, N); h.fillRect(0, i * t - 2, N, 4); }
  // gum spots
  for (let i = 0; i < 30; i++) { a.fillStyle = 'rgba(50,50,50,0.4)'; a.beginPath(); a.arc(r() * N, r() * N, 1 + r() * 2.5, 0, 7); a.fill(); }
  return { map: tex(A, true), normal: tex(normalFrom(Hc, 2.5), false) };
}

export function grass(seed, dry = 0, snow = 0) {
  const r = rng(seed), N = 512, A = canvas(N, N), a = A.getContext('2d'), Hc = canvas(N, N), h = Hc.getContext('2d');
  a.fillStyle = snow ? '#e9edf2' : dry ? '#8d8a55' : '#4c6b2e'; a.fillRect(0, 0, N, N); h.fillStyle = '#808080'; h.fillRect(0, 0, N, N);
  for (let i = 0; i < 26000; i++) {
    const x = r() * N, y = r() * N, l = r();
    a.fillStyle = snow ? `rgba(${200 + l * 55},${210 + l * 45},${225 + l * 30},0.5)` : dry ? `hsla(${45 + l * 20},${30 + l * 20}%,${30 + l * 25}%,0.6)` : `hsla(${80 + l * 30},${35 + l * 25}%,${18 + l * 22}%,0.7)`;
    a.fillRect(x, y, 1, 2 + r() * 4);
    h.fillStyle = `rgba(255,255,255,${l * 0.3})`; h.fillRect(x, y, 1, 3);
  }
  blotches(a, N, N, 20, r, snow ? 'rgba(170,185,205,A)' : 'rgba(60,50,20,A)', 60, 0.25);
  return { map: tex(A, true), normal: tex(normalFrom(Hc, 1.5), false) };
}

export function roof(seed, snow = 0) {
  const r = rng(seed), N = 512, A = canvas(N, N), a = A.getContext('2d'), Hc = canvas(N, N), h = Hc.getContext('2d');
  a.fillStyle = snow ? '#e6ebf0' : '#5d5c58'; a.fillRect(0, 0, N, N); h.fillStyle = '#808080'; h.fillRect(0, 0, N, N);
  grain(a, N, N, snow ? 10 : 40, r, 1); grain(h, N, N, 80, r, 1);
  if (!snow) { for (let i = 0; i <= 8; i++) { a.fillStyle = 'rgba(30,30,30,0.3)'; a.fillRect(0, i * 64, N, 2); h.fillStyle = '#9a9a9a'; h.fillRect(0, i * 64, N, 3); } blotches(a, N, N, 30, r, 'rgba(25,25,20,A)', 70, 0.3); }
  return { map: tex(A, true), normal: tex(normalFrom(Hc, 2), false) };
}

export function concrete(seed, base = '#9d9a93') {
  const r = rng(seed), N = 256, A = canvas(N, N), a = A.getContext('2d');
  a.fillStyle = base; a.fillRect(0, 0, N, N); grain(a, N, N, 22, r, 1); blotches(a, N, N, 12, r, 'rgba(40,38,34,A)', 40, 0.25);
  return tex(A, true);
}

export function bark(seed) {
  const r = rng(seed), A = canvas(128, 256), a = A.getContext('2d');
  a.fillStyle = '#4a3b2e'; a.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 300; i++) { a.fillStyle = `rgba(${r() < 0.5 ? '20,15,10' : '110,95,80'},${r() * 0.4})`; a.fillRect(r() * 128, r() * 256, 1 + r() * 3, 10 + r() * 50); }
  return tex(A, true);
}

// foliage card: clustered leaves on transparent background
export function leaves(seed, hue = 95, snow = 0) {
  const r = rng(seed), N = 256, A = canvas(N, N), a = A.getContext('2d');
  for (let i = 0; i < 1400; i++) {
    const ang = r() * 6.283, rad = Math.pow(r(), 0.6) * N * 0.46;
    const x = N / 2 + Math.cos(ang) * rad, y = N / 2 + Math.sin(ang) * rad;
    const l = 18 + r() * 26 + (y < N / 2 ? 8 : 0);
    a.fillStyle = snow && r() < 0.35 ? `hsl(210,20%,${85 + r() * 10}%)` : `hsl(${hue + r() * 25 - 12},${35 + r() * 25}%,${l}%)`;
    a.beginPath(); a.ellipse(x, y, 3 + r() * 4, 2 + r() * 2.5, r() * 3, 0, 7); a.fill();
  }
  const t = tex(A, true, false); return t;
}

// soft radial sprite (glows, sparkles, smoke)
export function radial(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', N = 128) {
  const A = canvas(N, N), a = A.getContext('2d'), g = a.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  g.addColorStop(0, inner); g.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.45)')); g.addColorStop(1, outer);
  a.fillStyle = g; a.fillRect(0, 0, N, N); return tex(A, true, false);
}

// rippled water normals (tiling)
export function waterNormal(seed) {
  const r = rng(seed), N = 256, Hc = canvas(N, N), h = Hc.getContext('2d');
  h.fillStyle = '#808080'; h.fillRect(0, 0, N, N);
  const img = h.getImageData(0, 0, N, N), d = img.data;
  const waves = []; for (let i = 0; i < 14; i++) waves.push([Math.floor(1 + r() * 6) * (r() < 0.5 ? -1 : 1), Math.floor(1 + r() * 6) * (r() < 0.5 ? -1 : 1), r() * 6.28, 0.3 + r() * 0.7]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0; for (const [kx, ky, p, amp] of waves) v += Math.sin((kx * x + ky * y) / N * 6.283 + p) * amp / Math.hypot(kx, ky);
    const i = (y * N + x) * 4; d[i] = d[i + 1] = d[i + 2] = 128 + v * 30; d[i + 3] = 255;
  }
  h.putImageData(img, 0, 0);
  return tex(normalFrom(Hc, 2.5), false);
}

// cast-iron manhole cover with a waffle pattern and a rusty rim
export function manhole(seed) {
  const r = rng(seed + 71), N = 128, A = canvas(N, N), g = A.getContext('2d');
  g.fillStyle = '#3a3836'; g.fillRect(0, 0, N, N);
  g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fillStyle = '#4a3f36'; g.fill();
  g.beginPath(); g.arc(64, 64, 55, 0, 7); g.fillStyle = '#2e2d2c'; g.fill();
  g.save(); g.beginPath(); g.arc(64, 64, 52, 0, 7); g.clip();
  g.strokeStyle = '#4b4a48'; g.lineWidth = 3;
  for (let k = -64; k < 192; k += 10) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k - 64, 128); g.stroke(); g.beginPath(); g.moveTo(k - 64, 0); g.lineTo(k, 128); g.stroke(); }
  g.restore();
  g.fillStyle = '#2a2928'; g.fillRect(34, 56, 60, 16); g.fillStyle = '#55524e'; g.font = 'bold 12px Helvetica'; g.textAlign = 'center'; g.fillText('SEWER', 64, 68);
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${90 + r() * 60},${60 + r() * 30},40,${r() * 0.25})`; g.fillRect(r() * N, r() * N, 2, 2); }
  return tex(A, true);
}
