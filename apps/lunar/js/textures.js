// Procedurally generated textures (port of Textures.swift; no external assets)
import * as THREE from 'three';
import { clamp01, smoothstep, mix3, tileNoise, tileFbm, hash2, fbm, RNG } from './util.js';

export let TEX_SCALE = 1; // 0.5 on low-end devices
export function setTexScale(s) { TEX_SCALE = s; }

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

export function image(w, h, fn, alpha = false) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  const id = ctx.createImageData(w, h);
  const d = id.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const col = fn(x, y);
      const i = (y * w + x) * 4;
      d[i] = clamp01(col[0]) * 255 + 0.5; d[i + 1] = clamp01(col[1]) * 255 + 0.5; d[i + 2] = clamp01(col[2]) * 255 + 0.5;
      d[i + 3] = alpha ? clamp01(col[3]) * 255 + 0.5 : 255;
    }
  }
  ctx.putImageData(id, 0, 0);
  return c;
}

export function tex(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function normalMap(size, strength, hf) {
  const hgt = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) hgt[y * size + x] = hf(x / size, y / size);
  return image(size, size, (x, y) => {
    const l = hgt[y * size + (x - 1 + size) % size], r = hgt[y * size + (x + 1) % size];
    const u = hgt[((y - 1 + size) % size) * size + x], d = hgt[((y + 1) % size) * size + x];
    let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1;
    const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
    return [nx * 0.5 + 0.5, -ny * 0.5 + 0.5, nz * 0.5 + 0.5, 1];
  });
}

const S = n => Math.max(64, Math.round(n * TEX_SCALE));

export const Tex = {
  ground() {
    const s = S(512);
    const h = (u, v) => tileFbm(u, v, 8, 8, 5, 1) * 0.6 + tileNoise(u * 128, v * 128, 128, 128, 9) * 0.4;
    const a = image(s, s, (x, y) => {
      const u = x / s, v = y / s;
      const n = tileFbm(u, v, 6, 6, 5, 1);
      const sp = tileNoise(u * 160, v * 160, 160, 160, 4);
      const blade = tileNoise(u * 256, v * 40, 256, 40, 7);
      const l = 0.62 + 0.3 * n + 0.12 * (sp - 0.5) + 0.1 * (blade - 0.5);
      return [l, l * 0.98, l * 0.9, 1];
    });
    return [a, normalMap(s, 3.5, h)];
  },

  planks(vertical, count, paint, base, seed) {
    const s = S(512);
    const coords = (u, v) => vertical ? [u, v] : [v, u];
    const h = (u, v) => {
      const [a, l] = coords(u, v);
      const f = a * count;
      const edge = Math.min(f - Math.floor(f), 1 - (f - Math.floor(f)));
      const seam = smoothstep(0.0, 0.06, edge);
      const grain = tileNoise(a * 96, l * 6, 96, 6, seed);
      return seam * 0.8 + grain * 0.2;
    };
    const img = image(s, s, (x, y) => {
      const u = x / s, v = y / s;
      const [a, l] = coords(u, v);
      const f = a * count;
      const plank = Math.floor(f);
      const edge = Math.min(f - plank, 1 - (f - plank));
      const seam = smoothstep(0.0, 0.05, edge);
      const grain = tileNoise(a * 128, l * 5 + hash2(plank, 3, seed) * 3, 128, 5, seed);
      const knots = tileFbm(a, l, 12, 3, 3, seed + 5);
      const tone = 0.75 + 0.35 * hash2(plank, 1, seed);
      const k = tone * (0.72 + 0.45 * grain) * (0.8 + 0.25 * knots);
      let wood = [base[0] * k, base[1] * k, base[2] * k];
      if (paint) {
        const wear = smoothstep(0.6, 0.75, tileFbm(u, v, 5, 5, 5, seed + 2) + (grain - 0.5) * 0.3);
        const pk = (0.85 + 0.2 * knots) * (0.92 + 0.12 * grain);
        wood = mix3([paint[0] * pk, paint[1] * pk, paint[2] * pk], wood, wear);
      }
      const dirt = tileFbm(u, v, 3, 3, 4, seed + 9) * 0.25;
      const m = (1 - dirt * 0.6) * (0.35 + 0.65 * seam);
      return [wood[0] * m, wood[1] * m, wood[2] * m, 1];
    });
    return [img, normalMap(s, 4, h)];
  },

  concrete(streaks, seed) {
    const s = S(512);
    const fm = x => x - Math.floor(x);
    const h = (u, v) => {
      const pits = tileNoise(u * 200, v * 200, 200, 200, seed + 3);
      const gx = Math.min(fm(u * 2), 1 - fm(u * 2)), gy = Math.min(fm(v * 2), 1 - fm(v * 2));
      const seam = streaks ? 1 : smoothstep(0, 0.006, Math.min(gx, gy));
      return seam * 0.7 + smoothstep(0.75, 0.9, pits) * -0.3 + tileFbm(u, v, 16, 16, 3, seed) * 0.3;
    };
    const img = image(s, s, (x, y) => {
      const u = x / s, v = y / s;
      const n = tileFbm(u, v, 4, 4, 6, seed);
      const fine = tileNoise(u * 180, v * 180, 180, 180, seed + 1);
      let l = 0.52 + 0.22 * (n - 0.5) + 0.08 * (fine - 0.5);
      if (streaks) {
        const st = tileNoise(u * 48, v * 2, 48, 2, seed + 7);
        l *= 1 - smoothstep(0.45, 0.85, st) * 0.45;
      }
      const stain = smoothstep(0.55, 0.75, tileFbm(u, v, 3, 3, 5, seed + 11));
      let c = mix3([l, l * 0.99, l * 0.96], [0.28 * l * 1.4, 0.25 * l * 1.4, 0.18 * l * 1.4], stain * 0.6);
      const gx = Math.min(fm(u * 2), 1 - fm(u * 2)), gy = Math.min(fm(v * 2), 1 - fm(v * 2));
      const seam = streaks ? 1 : smoothstep(0, 0.006, Math.min(gx, gy));
      const k = 0.55 + 0.45 * seam;
      return [c[0] * k, c[1] * k, c[2] * k, 1];
    });
    return [img, normalMap(s, 3, h)];
  },

  metal(rust, corrugated, tint, seed) {
    const s = S(256);
    const h = (u, v) => {
      const r = smoothstep(0.5, 0.7, tileFbm(u, v, 4, 4, 5, seed)) * rust;
      const corr = corrugated ? (Math.sin(u * Math.PI * 2 * 12) * 0.5 + 0.5) : 0;
      return corr * 0.8 + r * tileNoise(u * 90, v * 90, 90, 90, seed + 4) * 0.5;
    };
    const img = image(s, s, (x, y) => {
      const u = x / s, v = y / s;
      const n = tileFbm(u, v, 4, 4, 5, seed);
      const r = smoothstep(0.48, 0.7, n + (tileNoise(u * 40, v * 40, 40, 40, seed + 2) - 0.5) * 0.2) * rust;
      const drip = tileNoise(u * 64, v * 3, 64, 3, seed + 8);
      const rk = 0.7 + 0.6 * tileNoise(u * 100, v * 100, 100, 100, seed + 3);
      const rustC = [0.36 * rk, 0.17 * rk, 0.07 * rk];
      const tk = 0.85 + 0.25 * n;
      let c = mix3([tint[0] * tk, tint[1] * tk, tint[2] * tk], rustC, Math.max(r, smoothstep(0.7, 0.95, drip) * rust * 0.6));
      if (corrugated) { const k = 0.8 + 0.2 * (Math.sin(u * Math.PI * 2 * 12) * 0.5 + 0.5); c = [c[0] * k, c[1] * k, c[2] * k]; }
      return [c[0], c[1], c[2], 1];
    });
    return [img, normalMap(s, corrugated ? 6 : 2, h)];
  },

  hay() {
    const s = S(256);
    return image(s, s, (x, y) => {
      const u = x / s, v = y / s;
      const a = tileNoise(u * 128, v * 8, 128, 8, 3);
      const b = tileNoise(u * 12, v * 96, 12, 96, 5);
      const l = 0.55 + 0.35 * Math.max(a, b) + 0.1 * tileFbm(u, v, 4, 4, 3, 2);
      return [0.78 * l, 0.62 * l, 0.3 * l, 1];
    });
  },

  bark() {
    const s = S(256);
    const h = (u, v) => tileNoise(u * 24, v * 3, 24, 3, 6) * 0.7 + tileNoise(u * 64, v * 16, 64, 16, 2) * 0.3;
    const img = image(s, s, (x, y) => { const l = 0.5 + 0.5 * h(x / s, y / s); return [0.28 * l, 0.22 * l, 0.17 * l, 1]; });
    return [img, normalMap(s, 5, h)];
  },

  rock() {
    const s = S(256);
    const h = (u, v) => tileFbm(u, v, 6, 6, 6, 13);
    const img = image(s, s, (x, y) => {
      const u = x / s, v = y / s;
      const n = h(u, v);
      const lichen = smoothstep(0.58, 0.7, tileFbm(u, v, 5, 5, 4, 21));
      const k = 0.6 + 0.7 * n;
      const c = mix3([0.42 * k, 0.41 * k, 0.39 * k], [0.35, 0.38, 0.2], lichen * 0.6);
      return [c[0], c[1], c[2], 1];
    });
    return [img, normalMap(s, 6, h)];
  },

  chainLink() {
    const s = 128;
    const fm = x => x - Math.floor(x);
    return image(s, s, (x, y) => {
      const u = x / s, v = y / s;
      const a = fm((u + v) * 8), b = fm((u - v + 1) * 8);
      const da = Math.min(a, 1 - a), db = Math.min(b, 1 - b);
      const wire = Math.max(1 - smoothstep(0.02, 0.06, da), 1 - smoothstep(0.02, 0.06, db));
      return [0.55, 0.57, 0.58, wire];
    }, true);
  },

  smokePuff() {
    const s = 128;
    return image(s, s, (x, y) => {
      const u = x / s, v = y / s;
      const dx = u - 0.5, dy = v - 0.5;
      const r = Math.sqrt(dx * dx + dy * dy) * 2;
      const n = fbm(u * 5, v * 5, 5, 77);
      const a = clamp01(1 - smoothstep(0.2, 1.0, r + (n - 0.5) * 0.6)) * (0.55 + 0.6 * n);
      const l = 0.8 + 0.2 * n;
      return [l, l, l, a];
    }, true);
  },

  glow() {
    const s = 64;
    return image(s, s, (x, y) => {
      const u = x / s, v = y / s;
      const r = Math.sqrt((u - 0.5) ** 2 + (v - 0.5) ** 2) * 2;
      return [1, 1, 1, Math.pow(clamp01(1 - r), 2.2)];
    }, true);
  },

  stripes() {
    return image(64, 256, (_, y) => (Math.floor(y / 32) % 2 === 0) ? [0.62, 0.08, 0.06, 1] : [0.75, 0.74, 0.7, 1]);
  },

  barrier() { return image(64, 16, (x) => (Math.floor(x / 8) % 2 === 0) ? [0.8, 0.1, 0.05, 1] : [0.85, 0.85, 0.8, 1]); },

  /** Text rendered onto a board (signs, labels, screens). Colors are css strings. */
  sign(lines, w, h, bg, fg, sizes, { font = 'Helvetica, Arial, sans-serif', weight = 'bold', border = null, grime = true } = {}) {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (border) { g.strokeStyle = border; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16); }
    let total = 0;
    for (let i = 0; i < lines.length; i++) total += sizes[Math.min(i, sizes.length - 1)];
    total *= 1.2;
    let top = h / 2 - total / 2;
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < lines.length; i++) {
      const sz = sizes[Math.min(i, sizes.length - 1)];
      g.font = `${weight} ${sz}px ${font}`;
      let tw = g.measureText(lines[i]).width;
      const sc = tw > w * 0.96 ? (w * 0.96) / tw : 1;
      g.save(); g.translate(w / 2, top + sz * 0.62); g.scale(sc, 1);
      g.fillText(lines[i], 0, 0); g.restore();
      top += sz * 1.2;
    }
    if (grime) {
      const r = new RNG(lines.join('').length + 7);
      for (let i = 0; i < 60; i++) {
        g.fillStyle = `rgba(64,46,25,${r.range(0.03, 0.12).toFixed(3)})`;
        const rr = r.range(4, 40);
        const ox = r.range(0, w), oy = r.range(0, h); // CG oval rect origin, bottom-up
        g.beginPath(); g.ellipse(ox + rr / 2, h - oy - rr / 2, rr / 2, rr / 2, 0, 0, Math.PI * 2); g.fill();
      }
    }
    return c;
  },
};
