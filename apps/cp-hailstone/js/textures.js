// Procedural textures (ported from Textures.swift / Balls.swift). Everything is drawn into canvases.
import { Noise, smoothstep, mix3, clampf, RNG } from './util.js';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function normalCanvas(w, h, H, strength) {
  const c = canvas(w, h), ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h), o = img.data;
  for (let y = 0; y < h; y++) {
    const yu = (y + h - 1) % h, yd = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xl = (x + w - 1) % w, xr = (x + 1) % w;
      const dx = (H[y * w + xr] - H[y * w + xl]) * strength;
      const dy = (H[yd * w + x] - H[yu * w + x]) * strength;
      // flip y: canvas rows go down while three's normal map v goes up
      let nx = -dx, ny = -dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const i = (y * w + x) * 4;
      o[i] = (nx * 0.5 + 0.5) * 255; o[i + 1] = (ny * 0.5 + 0.5) * 255; o[i + 2] = (nz * 0.5 + 0.5) * 255; o[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Varnished maple strip flooring. One tile covers meters × meters; strips run along +x. */
export function maple(w = 1024, meters = 4) {
  const rows = 70, pw = meters / rows;
  const dc = canvas(w, w), rc = canvas(w, w);
  const di = dc.getContext('2d').createImageData(w, w), ri = rc.getContext('2d').createImageData(w, w);
  const C = di.data, R = ri.data, Hh = new Float32Array(w * w);
  const grooveW = 0.0011 * Math.max(1, 2048 / w);   // keep seams visible at lower resolution
  for (let y = 0; y < w; y++) {
    const mz = (y + 0.5) / w * meters;
    const j = Math.min(rows - 1, Math.floor(mz / pw));
    const fy = mz / pw - j;
    const k = Noise.cell(j, 0, 3) < 0.5 ? 2 : 3;
    const L = meters / k;
    const off = Noise.cell(j, 1, 5) * meters;
    for (let x = 0; x < w; x++) {
      const mx = (x + 0.5) / w * meters;
      const bx = (mx + off) / L;
      const fx = bx - Math.floor(bx);
      const bi = Math.floor(bx) % k;
      const bid = j * 7 + bi;
      const seam = Math.min(Math.min(fx, 1 - fx) * L, Math.min(fy, 1 - fy) * pw);
      const groove = smoothstep(0.0, grooveW, seam);
      const tone = Noise.cell(bid, 2, 11);
      let base = mix3([0.83, 0.62, 0.39], [0.72, 0.49, 0.28], tone);
      if (Noise.cell(bid, 3, 13) > 0.86) base = mix3(base, [0.88, 0.71, 0.49], 0.7);
      if (Noise.cell(bid, 4, 17) < 0.07) base = mix3(base, [0.62, 0.40, 0.22], 0.6);
      const lx = fx * L;
      const g1 = Noise.fbm(lx * 1.3 + bid * 3.1, fy * 2.2 + bid * 1.7, 2, 3);
      const streak = 0.5 + 0.5 * Math.sin(fy * 38 + g1 * 9 + lx * 0.6);
      const fleck = Noise.perlin(lx * 40, fy * 30 + bid, 8);
      let g = 1 - 0.075 * streak - 0.05 * g1 - 0.03 * Math.max(0, fleck);
      const scuff = Noise.tfbm(mx / meters, mz / meters, 5, 3, 9);
      g *= 1 - 0.05 * scuff;
      const s = g * (0.5 + 0.5 * groove);
      const i = (y * w + x) * 4;
      C[i] = clampf(base[0] * s, 0, 1) * 255; C[i + 1] = clampf(base[1] * s, 0, 1) * 255; C[i + 2] = clampf(base[2] * s, 0, 1) * 255; C[i + 3] = 255;
      const r = clampf(0.16 + 0.12 * Math.max(0, scuff) + 0.05 * streak + (1 - groove) * 0.45, 0, 1) * 255;
      R[i] = r; R[i + 1] = r; R[i + 2] = r; R[i + 3] = 255;
      Hh[y * w + x] = groove + 0.04 * streak;
    }
  }
  dc.getContext('2d').putImageData(di, 0, 0); rc.getContext('2d').putImageData(ri, 0, 0);
  return { diffuse: dc, rough: rc, normal: normalCanvas(w, w, Hh, 2.2 * w / 2048) };
}

/** Painted concrete block, running bond, 400 × 200 mm units. One tile is 1.6 m square. */
export function blocks(paint, w = 512) {
  const meters = 1.6;
  const dc = canvas(w, w), rc = canvas(w, w);
  const di = dc.getContext('2d').createImageData(w, w), ri = rc.getContext('2d').createImageData(w, w);
  const C = di.data, R = ri.data, Hh = new Float32Array(w * w);
  const mScale = 1024 / w;
  for (let y = 0; y < w; y++) {
    const v = (y + 0.5) / w, my = v * meters;
    const row = Math.floor(my / 0.2), fy = my / 0.2 - row;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, mx = u * meters;
      const bx = mx / 0.4 + (row % 2 === 0 ? 0 : 0.5);
      const fx = bx - Math.floor(bx);
      const bid = row * 11 + Math.floor(bx);
      const m = Math.min(Math.min(fx, 1 - fx) * 0.4, Math.min(fy, 1 - fy) * 0.2);
      const mortar = smoothstep(0.004 * mScale * 0.6, 0.009 * mScale * 0.6, m);
      const pores = Noise.tfbm(u, v, 32, 2, 21);
      const blotch = Noise.tfbm(u, v, 4, 2, 5);
      const shade = 1 - 0.04 * Noise.cell(bid, 1, 9) - 0.03 * blotch - 0.035 * Math.max(0, pores);
      const s = shade * (0.82 + 0.18 * mortar);
      const i = (y * w + x) * 4;
      C[i] = clampf(paint[0] * s, 0, 1) * 255; C[i + 1] = clampf(paint[1] * s, 0, 1) * 255; C[i + 2] = clampf(paint[2] * s, 0, 1) * 255; C[i + 3] = 255;
      const r = clampf(0.55 + 0.15 * pores + (1 - mortar) * 0.2, 0, 1) * 255;
      R[i] = r; R[i + 1] = r; R[i + 2] = r; R[i + 3] = 255;
      Hh[y * w + x] = mortar * 0.8 + pores * 0.12;
    }
  }
  dc.getContext('2d').putImageData(di, 0, 0); rc.getContext('2d').putImageData(ri, 0, 0);
  return { diffuse: dc, rough: rc, normal: normalCanvas(w, w, Hh, 2.5 * w / 1024) };
}

/** Equirectangular lighting map of the hall: dark ceiling with lamps, cream and blue walls, maple floor.
 *  Returns linear float RGBA data (w × w/2) so the lamps can exceed 1. */
export function environment(w = 512) {
  const h = w / 2;
  const data = new Float32Array(w * h * 4);
  const lamps = [];
  for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) lamps.push([(i - 2) * 6, (k - 1) * 6]);
  const srgb = (c) => Math.pow(c, 2.2);
  for (let y = 0; y < h; y++) {
    const phi = (y + 0.5) / h * Math.PI;
    for (let x = 0; x < w; x++) {
      const theta = (x + 0.5) / w * 2 * Math.PI;
      // three's equirect lookup: u = atan(dir.z, dir.x) / 2π + 0.5, v = asin(dir.y)/π + 0.5 (v up, rows flipped below)
      const dx = Math.sin(phi) * Math.cos(theta), dy = Math.cos(phi), dz = Math.sin(phi) * Math.sin(theta);
      const ey = 1.5;
      let c = null, boost = 1;
      if (dy > 0.001) {
        const t = (8.4 - ey) / dy, px = dx * t, pz = dz * t;
        if (Math.abs(px) < 16 && Math.abs(pz) < 10) {
          c = [0.07, 0.075, 0.08];
          for (const l of lamps) {
            const r = Math.hypot(px - l[0], pz - l[1]);
            if (r < 0.45) { c = [1, 0.97, 0.9]; boost = 6; break; }
            const e = 0.18 * Math.exp(-(r - 0.45) * 3);
            c = [c[0] + e, c[1] + 0.95 * e, c[2] + 0.85 * e];
          }
          if (boost === 1 && Math.abs(px % 4) < 0.12) c = c.map(v => v * 0.5);
        }
      }
      if (!c && dy < -0.001) {
        const t = -ey / dy, px = dx * t, pz = dz * t;
        if (Math.abs(px) < 16 && Math.abs(pz) < 10) {
          const dist = Math.hypot(px, pz), k = 0.85 + 0.15 * Math.exp(-dist * 0.08);
          c = [0.62 * k, 0.44 * k, 0.26 * k];
        }
      }
      if (!c) {
        const tx = dx !== 0 ? ((dx > 0 ? 16 : -16)) / dx : 1e9;
        const tz = dz !== 0 ? ((dz > 0 ? 10 : -10)) / dz : 1e9;
        const t = Math.min(tx, tz), hy = ey + dy * t;
        c = hy < 2.4 ? [0.14, 0.24, 0.45] : [0.78, 0.75, 0.66];
        const k = 0.55 + 0.25 * smoothstep(8.5, 3, hy);
        c = c.map(v => v * k);
        if (hy > 5.2 && hy < 6.4 && tz < tx && dz < 0 && Math.abs(dx * t) < 2.2) c = [0.04, 0.04, 0.04];
      }
      // Map into three's equirect convention: our theta measured from +x toward +z.
      const u = ((Math.atan2(dz, dx) / (2 * Math.PI)) + 0.5);
      const col = Math.min(w - 1, Math.floor(u * w));
      const row = h - 1 - y;       // v up
      const i = (row * w + col) * 4;
      data[i] = srgb(c[0]) * boost; data[i + 1] = srgb(c[1]) * boost; data[i + 2] = srgb(c[2]) * boost; data[i + 3] = 1;
    }
  }
  return { data, w, h };
}

/** Stadium-style LED scoreboard face. */
export function drawScoreboard(cv, seed, step, total, now, peak) {
  const W = cv.width, H = cv.height, s = W / 1024;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = 'rgb(5,5,6)'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgb(128,128,133)'; ctx.lineWidth = 10 * s; ctx.strokeRect(14 * s, 14 * s, W - 28 * s, H - 28 * s);
  const text = (str, x, yFromBottom, size, color, align = 'left') => {
    ctx.font = `bold ${size * s}px Menlo, "Courier New", monospace`;
    ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x * s, H - yFromBottom * s);
  };
  const amber = 'rgb(255,158,26)', red = 'rgb(255,41,20)', white = 'rgb(242,242,230)';
  text('HAILSTONE', 512, 512 - 92, 56, white, 'center');
  text('SEED', 70, 512 - 170, 30, white);
  text('STEP', 1024 - 70, 512 - 170, 30, white, 'right');
  text(seed == null ? '--' : String(seed), 70, 512 - 260, 76, red);
  text(seed == null ? '--' : `${step}/${total}`, 1024 - 70, 512 - 260, 76, red, 'right');
  text('NOW', 512, 150, 30, white, 'center');
  text(now == null ? '--' : String(now), 512, 50, 96, amber, 'center');
  text(`PEAK ${peak > 0 ? peak : '--'}`, 70, 60, 28, white);
}

// ---- Balls ----

export const palette = [
  [0.86, 0.64, 0.12], [0.95, 0.76, 0.10], [0.07, 0.22, 0.62], [0.78, 0.08, 0.07], [0.33, 0.12, 0.50],
  [0.93, 0.40, 0.06], [0.05, 0.42, 0.20], [0.45, 0.08, 0.10], [0.06, 0.06, 0.07], [0.02, 0.50, 0.55],
  [0.88, 0.36, 0.55], [0.10, 0.12, 0.32], [0.46, 0.46, 0.12], [0.62, 0.02, 0.22], [0.35, 0.42, 0.50],
  [0.55, 0.30, 0.12], [0.20, 0.55, 0.85], [0.70, 0.70, 0.72],
];
export const rgbCss = (c) => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;

export const BALL_FONT = 'Futura, "Futura-Bold", "Avenir Next", "Trebuchet MS", Arial, sans-serif';

/** Equirectangular skin: solid for even, ivory with a wide band for odd, the number on two roundels. */
export function ballCanvas(n, r, tint) {
  const w = r < 0.14 ? 256 : (r < 0.3 ? 512 : 1024), h = w / 2;
  const cv = canvas(w, h), ctx = cv.getContext('2d');
  const odd = n % 2 === 1;
  const base = rgbCss(tint), ivory = 'rgb(240,235,217)';
  if (odd) {
    ctx.fillStyle = ivory; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = base; ctx.fillRect(0, h * 0.29, w, h * 0.42);
  } else { ctx.fillStyle = base; ctx.fillRect(0, 0, w, h); }
  const rng = new RNG(BigInt.asUintN(64, BigInt(n) * 2654435761n + 17n));
  for (let i = 0; i < 60; i++) {
    const x = rng.float() * w, y = rng.float() * h, s = rng.range(0.02, 0.08) * h;
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.025)';
    ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
  }
  const text = String(n);
  const digits = text.length, dr = h * 0.15;
  const rx = dr * Math.max(1, 0.72 + 0.2 * digits);
  const fontSize = Math.min(dr * 1.3, rx * 1.75 / (0.62 * digits));
  ctx.font = `bold ${fontSize}px ${BALL_FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tw = ctx.measureText(text).width;
  for (const cx of [w * 0.25, w * 0.75]) {
    ctx.fillStyle = ivory;
    ctx.beginPath(); ctx.ellipse(cx, h / 2, rx, dr, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgb(15,13,13)';
    ctx.fillText(text, cx, h / 2 + fontSize * 0.05);
    if ([6, 9, 66, 99, 68, 86, 89, 98].includes(n)) {
      ctx.fillRect(cx - tw * 0.4, h / 2 + fontSize * 0.42, tw * 0.8, fontSize * 0.07);
    }
  }
  return cv;
}

/** Shared clear-coat roughness: mostly glassy, with fine hairline scratches and a few dull scuffs
 *  from rolling on the floor (Balls.swift wear). */
let wearCv = null;
export function wearCanvas() {
  if (wearCv) return wearCv;
  const rng = new RNG(4242);
  const cv = canvas(1024, 512), ctx = cv.getContext('2d');
  const g = (v, a = 1) => `rgba(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)},${a})`;
  ctx.fillStyle = g(0.04); ctx.fillRect(0, 0, 1024, 512);
  ctx.lineCap = 'round';
  // CoreGraphics draws y-up; flip so the same seed lands the same marks
  ctx.setTransform(1, 0, 0, -1, 0, 512);
  for (let i = 0; i < 260; i++) {
    const x = rng.float() * 1024, y = rng.float() * 512;
    const a = rng.range(0, 6.28), l = rng.range(6, 50);
    ctx.strokeStyle = g(rng.range(0.15, 0.4));
    ctx.lineWidth = rng.range(0.5, 1.4);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  for (let i = 0; i < 40; i++) {
    const x = rng.float() * 1024, y = rng.float() * 512, r = rng.range(4, 22);
    ctx.fillStyle = g(0.22, 0.35);
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  }
  return (wearCv = cv);
}

/** Soft dark disc used for contact shadows under balls (alpha only). */
export function contactCanvas() {
  const S = 128, cv = canvas(S, S), ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x + 0.5) / 64 - 1, dy = (y + 0.5) / 64 - 1, r = Math.hypot(dx, dy);
    const a = clampf(Math.exp(-r * r * 7) * 0.9 + Math.exp(-r * r * 2.6) * 0.42 - 0.03, 0, 1) * smoothstep(1, 0.75, r);
    const i = (y * S + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = a * 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

export function softDotCanvas(size = 32) {
  const cv = canvas(size, size), ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return cv;
}

/** Alpha map for the acrylic: almost clear, with smears and scuffs. */
export function smudgesCanvas() {
  const rng = new RNG(777);
  const cv = canvas(1024, 256), ctx = cv.getContext('2d');
  ctx.fillStyle = 'rgb(14,14,14)'; ctx.fillRect(0, 0, 1024, 256);
  const g = ctx.createLinearGradient(0, 256, 0, 216);
  g.addColorStop(0, 'rgba(255,255,255,0.07)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 14; i++) {
    const x = rng.float() * 1024, y = 256 - rng.range(110, 175);
    for (let f = 0; f < 4; f++) {
      ctx.fillStyle = `rgba(255,255,255,${rng.range(0.03, 0.06)})`;
      ctx.beginPath(); ctx.ellipse(x + f * 2.2, y + 4, 1.6, rng.range(4, 12), 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (let i = 0; i < 40; i++) {
    const x = rng.float() * 1024, y = 256 - rng.range(5, 90), r = rng.range(3, 12);
    ctx.strokeStyle = `rgba(255,255,255,${rng.range(0.04, 0.1)})`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  }
  return cv;
}
