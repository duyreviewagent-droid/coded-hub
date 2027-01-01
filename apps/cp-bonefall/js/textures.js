// Procedural, tileable textures drawn into canvases (grayscale detail maps; colour comes from vertex tints).
import { tfbm, fbm, cell, clampf, smoothstep, pixelCanvas, RNG, mixf } from './util.js';

const cache = new Map();
const cached = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };

export function rockHeight(style, u, v) {
  switch (style) {
    case 1: {
      const warp = tfbm(u, v, 4, 3, 5) * 0.08;
      const band = Math.sin((v + warp) * 2 * Math.PI * 9) * 0.5 + 0.5;
      const fine = tfbm(u, v, 16, 4, 9);
      return clampf(0.45 + band * 0.3 + fine * 0.35, 0, 1);
    }
    case 2: {
      const base = tfbm(u, v, 6, 5, 12);
      const crack = Math.abs(tfbm(u, v, 5, 2, 31));
      return clampf(0.62 + base * 0.25 - (crack < 0.03 ? 0.3 : 0), 0, 1);
    }
    case 3: {
      const base = tfbm(u, v, 3, 4, 41);
      const crack = Math.abs(tfbm(u, v, 6, 3, 43));
      return clampf(0.7 + base * 0.2 - Math.max(0, 0.04 - crack) * 8, 0, 1);
    }
    case 4: {
      const cx = u * 8, cy = v * 8;
      let best = 9, second = 9;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const ix = Math.floor(cx) + ox, iy = Math.floor(cy) + oy;
        const wx = ((ix % 8) + 8) % 8, wy = ((iy % 8) + 8) % 8;
        const px = ix + cell(wx, wy, 3), py = iy + cell(wx, wy, 4);
        const d = Math.hypot(cx - px, cy - py);
        if (d < best) { second = best; best = d; } else if (d < second) second = d;
      }
      const edge = second - best;
      const fine = tfbm(u, v, 20, 3, 51);
      return clampf(0.35 + smoothstep(0, 0.12, edge) * 0.4 + fine * 0.2, 0, 1);
    }
    case 5: {
      const r = 1 - Math.abs(tfbm(u, v, 5, 5, 61, 0.55)) * 2.2;
      const fine = tfbm(u, v, 24, 3, 63);
      return clampf(r * 0.7 + fine * 0.25 + 0.1, 0, 1);
    }
    default: {
      const base = tfbm(u, v, 5, 6, 71);
      const speck = cell(Math.trunc(u * 512), Math.trunc(v * 512), 9) > 0.93 ? 0.12 : 0;
      return clampf(0.5 + base * 0.4 + speck, 0, 1);
    }
  }
}

export function groundHeight(style, u, v) {
  switch (style) {
    case 0: {
      const blades = tfbm(u, v, 64, 2, 81);
      const patch = tfbm(u, v, 4, 3, 83);
      return clampf(0.55 + blades * 0.3 + patch * 0.25, 0, 1);
    }
    case 1: {
      const warp = tfbm(u, v, 3, 2, 91) * 0.1;
      const rip = Math.sin((v + warp) * 2 * Math.PI * 24) * 0.5 + 0.5;
      return clampf(0.55 + rip * 0.15 + tfbm(u, v, 32, 2, 93) * 0.2, 0, 1);
    }
    case 2: {
      const cx = u * 24, cy = v * 24;
      let best = 9;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const ix = Math.floor(cx) + ox, iy = Math.floor(cy) + oy;
        const wx = ((ix % 24) + 24) % 24, wy = ((iy % 24) + 24) % 24;
        const px = ix + cell(wx, wy, 13), py = iy + cell(wx, wy, 14);
        best = Math.min(best, Math.hypot(cx - px, cy - py));
      }
      return clampf(1 - best * 1.2 + tfbm(u, v, 16, 2, 95) * 0.15, 0, 1);
    }
    case 3: return clampf(0.8 + tfbm(u, v, 4, 4, 101) * 0.15, 0, 1);
    case 4: {
      const c = Math.abs(tfbm(u, v, 6, 3, 111));
      return clampf(0.45 + tfbm(u, v, 16, 3, 113) * 0.25 - (c < 0.035 ? 0.35 : 0), 0, 1);
    }
    default: {
      const g = cell(Math.trunc(u * 256), Math.trunc(v * 256), 17);
      return clampf(0.5 + tfbm(u, v, 8, 5, 121) * 0.3 + (g > 0.85 ? 0.15 : 0), 0, 1);
    }
  }
}

const SIZE = 512;
function heightImage(size, hf) {
  return pixelCanvas(size, size, (x, y) => { const h = hf(x / size, y / size); return [h, h, h, 1]; });
}
export const rockH = (style) => cached('rockH' + style, () => heightImage(SIZE, (u, v) => rockHeight(style, u, v)));
export const groundH = (style) => cached('groundH' + style, () => heightImage(SIZE, (u, v) => groundHeight(style, u, v)));

export const lavaGlow = () => cached('lava', () => pixelCanvas(256, 256, (x, y) => {
  const u = x / 256, v = y / 256;
  const c = Math.abs(tfbm(u, v, 6, 3, 111));
  const g = c < 0.035 ? (1 - c / 0.035) : 0;
  return [g, g * 0.35, g * 0.05, 1];
}));

/// A clump of grass blades on a transparent background (bases at the bottom of the image).
export const grassBlades = () => cached('blades', () => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  const r = new RNG(42);
  ctx.translate(0, 256); ctx.scale(1, -1); // CG coordinates: y up from the bottom
  for (let k = 0; k < 34; k++) {
    const x0 = r.range(10, 118), h = r.range(120, 250), lean = r.range(-40, 40), w = r.range(3, 7);
    const t = r.range(0.7, 1.15);
    ctx.beginPath();
    ctx.moveTo(x0 - w, 0);
    ctx.quadraticCurveTo(x0 - w * 0.5 + lean * 0.2, h * 0.6, x0 + lean, h);
    ctx.quadraticCurveTo(x0 + w * 0.5 + lean * 0.2, h * 0.6, x0 + w, 0);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, 0, h);
    const col = (a, b, cc) => `rgb(${Math.min(255, a * t * 255)},${Math.min(255, b * t * 255)},${Math.min(255, cc * t * 255)})`;
    g.addColorStop(0, col(0.55, 0.6, 0.45)); g.addColorStop(1, col(0.95, 1.0, 0.75));
    ctx.fillStyle = g; ctx.fill();
  }
  return c;
});

const mix3 = (a, b, t) => [mixf(a[0], b[0], t), mixf(a[1], b[1], t), mixf(a[2], b[2], t)];

/// Sky colour for a world direction: gradient, sun disc with glow, fbm clouds, hazy horizon.
function skyColor(m, sunDir, d, x, y) {
  const el = Math.max(0, d[1]);
  let c = mix3(m.skyHorizon, m.skyTop, Math.pow(el, 0.55));
  if (d[1] < 0) c = mix3(m.skyHorizon, [m.fog[0] * 0.85, m.fog[1] * 0.85, m.fog[2] * 0.85], smoothstep(0, 0.25, -d[1]));
  const sd = Math.max(0, d[0] * sunDir[0] + d[1] * sunDir[1] + d[2] * sunDir[2]);
  const g = Math.pow(sd, 8) * 0.25 + Math.pow(sd, 64) * 0.5;
  c = [c[0] + m.sun[0] * g, c[1] + m.sun[1] * g, c[2] + m.sun[2] * g];
  if (sd > 0.9995) c = mix3(c, [1.6, 1.5, 1.3], 0.95);
  if (d[1] > 0.04) {
    const px = d[0] / (d[1] + 0.35), pz = d[2] / (d[1] + 0.35);
    const n = fbm(px * 2.2 + 3, pz * 2.2, 6, m.seed | 0);
    const cov = smoothstep(0.05, 0.4, n + (m.extra === 'lava' ? 0.15 : 0));
    const fade = smoothstep(0.04, 0.3, d[1]);
    const lit = 0.8 + 0.35 * sd;
    const base = [m.skyHorizon[0] * 0.9 + 0.12, m.skyHorizon[1] * 0.9 + 0.12, m.skyHorizon[2] * 0.9 + 0.12];
    const cl = mix3(base, [1, 1, 1], 0.5);
    c = mix3(c, [cl[0] * lit, cl[1] * lit, cl[2] * lit], cov * fade * 0.85);
  }
  const dither = (cell(x, y, 5) - 0.5) / 128;
  return [c[0] + dither, c[1] + dither, c[2] + dither, 1];
}

/// Sky in the UV layout of THREE.SphereGeometry (seen from inside).
export function skyDome(m, sunDir) {
  return cached('dome' + m.name, () => {
    const W = 1024, H = 512;
    return pixelCanvas(W, H, (x, y) => {
      const phi = (x + 0.5) / W * 2 * Math.PI, th = (y + 0.5) / H * Math.PI;
      const d = [-Math.cos(phi) * Math.sin(th), Math.cos(th), Math.sin(phi) * Math.sin(th)];
      return skyColor(m, sunDir, d, x, y);
    });
  });
}

/// Woven cloth tint for the clothes.
export function fabric(c, seed, weave) {
  return cached('fab' + seed, () => pixelCanvas(128, 128, (x, y) => {
    const u = x / 128, v = y / 128;
    const n = tfbm(u, v, 8, 3, seed) * 0.08;
    const w = Math.sin(u * 2 * Math.PI * 64) * Math.sin(v * 2 * Math.PI * 64) * weave;
    const k = 1 + n + w;
    return [c[0] * k, c[1] * k, c[2] * k, 1];
  }));
}
