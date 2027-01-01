// Procedural textures (ported from Textures.swift), generated into canvases at load.
import * as THREE from '../three/three.module.js';
import { Noise, smoothstep, mixf, mix3, clampf } from './util.js';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function tex(c, srgb, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Fills colour, roughness and height per pixel (u, v in 0..1, wrapping) and packs them into maps. */
function surface(w, normalStrength, f) {
  const cc = canvas(w, w), rc = canvas(w, w), nc = canvas(w, w);
  const cx = cc.getContext('2d'), rx = rc.getContext('2d'), nx = nc.getContext('2d');
  const C = cx.createImageData(w, w), R = rx.createImageData(w, w), N = nx.createImageData(w, w);
  const H = new Float32Array(w * w);
  for (let y = 0; y < w; y++) {
    for (let x = 0; x < w; x++) {
      const [c, r, h] = f((x + 0.5) / w, (y + 0.5) / w);
      const i = (y * w + x) * 4;
      C.data[i] = clampf(c[0], 0, 1) * 255; C.data[i + 1] = clampf(c[1], 0, 1) * 255; C.data[i + 2] = clampf(c[2], 0, 1) * 255; C.data[i + 3] = 255;
      const rr = clampf(r, 0, 1) * 255;
      R.data[i] = rr; R.data[i + 1] = rr; R.data[i + 2] = rr; R.data[i + 3] = 255;
      H[y * w + x] = h;
    }
  }
  for (let y = 0; y < w; y++) {
    for (let x = 0; x < w; x++) {
      const xl = (x + w - 1) % w, xr = (x + 1) % w, yu = (y + w - 1) % w, yd = (y + 1) % w;
      const dx = (H[y * w + xr] - H[y * w + xl]) * normalStrength;
      const dy = (H[yd * w + x] - H[yu * w + x]) * normalStrength;
      let nx_ = -dx, ny = dy, nz = 1;
      const l = Math.hypot(nx_, ny, nz); nx_ /= l; ny /= l; nz /= l;
      const i = (y * w + x) * 4;
      N.data[i] = (nx_ * 0.5 + 0.5) * 255; N.data[i + 1] = (ny * 0.5 + 0.5) * 255; N.data[i + 2] = (nz * 0.5 + 0.5) * 255; N.data[i + 3] = 255;
    }
  }
  cx.putImageData(C, 0, 0); rx.putImageData(R, 0, 0); nx.putImageData(N, 0, 0);
  return { diffuse: tex(cc, true), rough: tex(rc, false), normal: tex(nc, false) };
}

function pixelCanvas(w, h, f) {
  const c = canvas(w, h), x = c.getContext('2d'), D = x.createImageData(w, h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const [r, g, b, a] = f(i, j);
      const k = (j * w + i) * 4;
      D.data[k] = clampf(r, 0, 1) * 255; D.data[k + 1] = clampf(g, 0, 1) * 255; D.data[k + 2] = clampf(b, 0, 1) * 255; D.data[k + 3] = clampf(a, 0, 1) * 255;
    }
  }
  x.putImageData(D, 0, 0);
  return c;
}

export const Tex = {
  /** One brick tile is 1.8 x 1.8 m: 24 courses, 8 bricks per course, stretcher bond. */
  brickTile: 1.8,
  brick(w = 1024, tint = [0.56, 0.24, 0.16]) {
    const courses = 24, perRow = 8;
    return surface(w, 3, (u, v) => {
      const cy = v * courses;
      const row = Math.floor(cy);
      const fy = cy - row;
      const bxF = u * perRow + (row % 2 === 0 ? 0 : 0.5);
      const bx = Math.floor(bxF) % perRow;
      const fx = bxF - Math.floor(bxF);
      const bid = row * 31 + bx;
      const mx = Math.min(fx, 1 - fx) * 0.225, my = Math.min(fy, 1 - fy) * 0.075;
      const m = Math.min(mx, my);
      const brickMask = smoothstep(0.004, 0.0065, m);
      const tone = Noise.cell(bid, 1, 5);
      let c = [tint[0] * (0.78 + 0.4 * tone), tint[1] * (0.78 + 0.4 * tone), tint[2] * (0.78 + 0.4 * tone)];
      if (Noise.cell(bid, 2, 9) > 0.85) c = mix3(c, [0.3, 0.13, 0.1], 0.55);
      if (Noise.cell(bid, 3, 11) < 0.1) c = mix3(c, [0.7, 0.42, 0.3], 0.5);
      const grain = Noise.tfbm(u, v, 48, 3, 13);
      const blot = Noise.tfbm(u, v, 6, 3, 3);
      const k = 1 - 0.12 * grain - 0.06 * blot;
      c = [c[0] * k, c[1] * k, c[2] * k];
      const mt = 0.9 + 0.15 * Noise.tfbm(u, v, 90, 2, 4);
      const mortar = [0.62 * mt, 0.6 * mt, 0.55 * mt];
      const col = mix3(mortar, c, brickMask);
      const r = mixf(0.95, 0.72 + 0.12 * grain, brickMask);
      const h = brickMask * 0.6 + grain * 0.08 * brickMask;
      return [col, r, h];
    });
  },

  /** Playground asphalt: dark binder, pale chips, hairline cracks and bleached patches. 4 m tile. */
  asphalt(w = 1024) {
    return surface(w, 1.8, (u, v) => {
      const fine = Noise.tfbm(u, v, 256, 2, 7);
      const chips = Noise.tfbm(u, v, 180, 2, 19);
      const chip = smoothstep(0.28, 0.42, chips);
      const bleach = Noise.tfbm(u, v, 3, 4, 23);
      const crackN = Math.abs(Noise.tfbm(u, v, 5, 4, 31));
      const crack = (1 - smoothstep(0.0, 0.006, crackN)) * smoothstep(0.1, 0.4, Noise.tfbm(u, v, 3, 2, 37) + 0.3);
      const stain = smoothstep(0.35, 0.6, Noise.tfbm(u, v, 4, 3, 41));
      const base = 0.2 + 0.05 * bleach + 0.025 * fine;
      let c = [base, base * 0.99, base * 1.02];
      const ch = 0.8 + 0.3 * fine;
      c = mix3(c, [0.46 * ch, 0.44 * ch, 0.41 * ch], chip * 0.75);
      const k = (1 - 0.35 * stain * 0.4) * (1 - 0.3 * crack);
      c = [c[0] * k, c[1] * k, c[2] * k];
      const r = 0.86 + 0.08 * fine - 0.1 * chip;
      const h = chip * 0.5 + fine * 0.2 - crack * 0.8;
      return [c, r, h];
    });
  },

  /** Short summer grass beyond the fence. 3 m tile. */
  grass(w = 512) {
    return surface(w, 2, (u, v) => {
      const f = Noise.tfbm(u, v, 128, 3, 51);
      const p = Noise.tfbm(u, v, 4, 3, 53);
      const c = mix3([0.18, 0.36, 0.1], [0.36, 0.48, 0.16], clampf(0.5 + p + f * 0.6, 0, 1));
      return [c, 0.9, f];
    });
  },

  /** Chain-link diamond mesh with alpha. One tile is 0.6 m. */
  chainLink(w = 256) {
    const c = pixelCanvas(w, w, (x, y) => {
      const u = (x + 0.5) / w * 10, v = (y + 0.5) / w * 10;
      const a = u + v, b = u - v;
      const da = Math.abs(a - Math.round(a)), db = Math.abs(b - Math.round(b));
      const wire = Math.max(1 - smoothstep(0.03, 0.07, da), 1 - smoothstep(0.03, 0.07, db));
      const shade = 0.55 + 0.3 * Math.sin(a * 6.28);
      return [shade, shade * 1.02, shade * 1.05, wire];
    });
    return tex(c, true);
  },

  /** Canopy leaf clumps: dappled greens. */
  leaves(w = 512) {
    const c = pixelCanvas(w, w, (x, y) => {
      const u = x / w, v = y / w;
      const n = Noise.tfbm(u, v, 24, 4, 61);
      const m = Noise.tfbm(u, v, 6, 3, 67);
      const k = clampf(0.5 + n * 1.2 + m * 0.5, 0, 1);
      return [mixf(0.12, 0.35, k), mixf(0.26, 0.5, k), mixf(0.07, 0.16, k), 1];
    });
    return tex(c, true);
  },

  sunDir: new THREE.Vector3(-0.45, 0.62, 0.55).normalize(),
  /** Equirectangular summer sky in three.js's mapping: blue zenith, hazy horizon, warm sun, cumulus. */
  sky(w = 2048) {
    const h = w / 2, sd0 = Tex.sunDir;
    const c = pixelCanvas(w, h, (x, y) => {
      const phi = ((x + 0.5) / w - 0.5) * 2 * Math.PI;
      const lat = Math.PI / 2 - (y + 0.5) / h * Math.PI;
      const dx = Math.cos(lat) * Math.cos(phi), dy = Math.sin(lat), dz = Math.cos(lat) * Math.sin(phi);
      const up = Math.max(0, dy);
      let c = mix3([0.78, 0.86, 0.95], [0.28, 0.5, 0.88], Math.pow(up, 0.55));
      const sd = dx * sd0.x + dy * sd0.y + dz * sd0.z;
      const sun = Math.pow(Math.max(0, sd), 600) * 3 + Math.pow(Math.max(0, sd), 12) * 0.25;
      c = [c[0] + sun, c[1] + 0.9 * sun, c[2] + 0.7 * sun];
      if (dy > 0.02) {
        const px = dx / (dy + 0.15), pz = dz / (dy + 0.15);
        const cl = Noise.fbm(px * 0.9 + 3, pz * 0.9, 5, 71);
        const cover = smoothstep(0.08, 0.38, cl) * smoothstep(0.02, 0.2, dy);
        const lit = 0.85 + 0.25 * Math.max(0, sd);
        const sh = smoothstep(0.3, 0.6, cl);
        const cloud = [lit - 0.18 * sh, 0.98 * lit - 0.16 * sh, 0.96 * lit - 0.12 * sh];
        c = mix3(c, cloud, cover * 0.9);
      }
      if (dy < 0) {
        const g = Math.min(1, -dy * 6);
        c = mix3([0.62, 0.66, 0.6], [0.24, 0.3, 0.18], g);
      }
      return [c[0], c[1], c[2], 1];
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.mapping = THREE.EquirectangularReflectionMapping;
    return t;
  },
};
