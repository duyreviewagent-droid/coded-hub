// Procedural textures (all generated at start-up, tileable): rock, grass, bark, planks, and the normal maps.
import * as THREE from 'three';
import { rng } from './world.js';

function periodicNoise(size, seed) {
  const R = rng(seed);
  const lat = {};
  const get = (p, x, y) => { x = ((x % p) + p) % p; y = ((y % p) + p) % p; const k = p * 1000 + y * p + x; return lat[k] ?? (lat[k] = R()); };
  return (u, v, p) => {   // u,v in [0,1), p = lattice period
    const x = u * p, y = v * p, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = get(p, xi, yi), b = get(p, xi + 1, yi), c = get(p, xi, yi + 1), d = get(p, xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
// cellular (Worley) distance, tileable — for cracks and pebbles
function worley(size, seed, cells) {
  const R = rng(seed), pts = [];
  for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) pts.push([(x + R()) / cells, (y + R()) / cells]);
  return (u, v) => {
    const cx = Math.floor(u * cells), cy = Math.floor(v * cells);
    let d1 = 9, d2 = 9;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const gx = (cx + dx + cells) % cells, gy = (cy + dy + cells) % cells, p = pts[gy * cells + gx];
      let px = p[0] + Math.floor((cx + dx) / cells) * 1, py = p[1] + Math.floor((cy + dy) / cells) * 1;
      const d = Math.hypot(u - px, v - py);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    return [d1 * cells, d2 * cells];
  };
}

function makeTex(size, fn, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, gg, b] = fn(x / size, y / size, x, y), o = (y * size + x) * 4;
    d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
function heightToNormal(size, H, strength) {
  return makeTex(size, (u, v, x, y) => {
    const h = (xx, yy) => H[((yy + size) % size) * size + ((xx + size) % size)];
    const dx = (h(x + 1, y) - h(x - 1, y)) * strength, dy = (h(x, y + 1) - h(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    return [(-dx / l * 0.5 + 0.5) * 255, (-dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255];
  }, false);
}

export function rockTextures(size = 512) {
  const n = periodicNoise(size, 11), m = periodicNoise(size, 12), w2 = worley(size, 9, 14);
  const H = new Float32Array(size * size), A = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    let f = 0, a = 0.5;
    for (const p of [4, 8, 16, 32, 64, 128, 256]) { f += n(u, v, p) * a; a *= 0.52; }
    // fractures: thin lines where a warped noise crosses its mid value
    const wu = u + (m(u, v, 8) - 0.5) * 0.08, wv = v + (m(u + 0.3, v, 8) - 0.5) * 0.08;
    const c1 = Math.abs(n(wu, wv, 6) - 0.5), c2 = Math.abs(m(wu, wv, 12) - 0.5);
    const crack = Math.min(1, c1 / 0.012) * (0.6 + 0.4 * Math.min(1, c2 / 0.01));
    const [e1, e2] = w2(u, v);
    const facets = Math.min(1, (e2 - e1) * 3) * 0.12;      // soft blocky facets
    const strata = Math.sin(v * Math.PI * 2 * 9 + m(u, v, 4) * 5) * 0.06;
    H[y * size + x] = f * 0.85 + facets + strata - (1 - crack) * 0.35;
    A[y * size + x] = f + strata * 1.5 - (1 - crack) * 0.4 + (m(u, v, 64) > 0.8 ? 0.12 : 0) - (m(u, v, 32) < 0.2 ? 0.1 : 0);
  }
  const albedo = makeTex(size, (u, v, x, y) => {
    const g = Math.max(0.05, Math.min(1, 0.22 + A[y * size + x] * 0.62)) * 255;
    return [g, g * 0.985, g * 0.965];
  });
  const normal = heightToNormal(size, H, 4.5);
  return { albedo, normal };
}

export function grassTexture(size = 512) {
  const n = periodicNoise(size, 23);
  const H = new Float32Array(size * size);
  const tex = makeTex(size, (u, v, x, y) => {
    let f = 0, a = 0.5;
    for (const p of [4, 8, 16, 64, 128, 256]) { f += n(u, v, p) * a; a *= 0.5; }
    const blades = n(u, v, 256) * 0.6 + n(u, v, 128) * 0.4;
    const dry = n(u, v, 6);
    H[y * size + x] = blades;
    const r = 52 + f * 40 + dry * 45 + blades * 22, g = 78 + f * 52 + blades * 34 + dry * 12, b = 30 + f * 18;
    const dirt = Math.max(0, n(u, v, 12) - 0.72) * 3;
    return [r + dirt * 40, g - dirt * 10, b + dirt * 8];
  });
  return { albedo: tex, normal: heightToNormal(size, H, 3) };
}

export function woodTexture(size = 256, tint = [150, 108, 70]) {
  const n = periodicNoise(size, 41);
  return makeTex(size, (u, v) => {
    const plank = Math.floor(v * 4), pv = (v * 4) % 1;
    const grain = n(u * 1, (v + plank * 0.37) % 1, 64) * 0.5 + Math.sin((u * 30 + n(u, v, 8) * 6) + plank) * 0.1;
    const seam = pv < 0.035 || pv > 0.965 ? 0.45 : 1;
    const k = (0.7 + grain * 0.6) * seam * (0.85 + 0.3 * n(u, (plank * 0.21) % 1, 4));
    return [tint[0] * k, tint[1] * k, tint[2] * k];
  });
}
export function barkTexture(size = 256) {
  const n = periodicNoise(size, 77);
  return makeTex(size, (u, v) => {
    const f = n(u * 1, v, 32) * 0.4 + n(u, v, 8) * 0.4 + n(u, v * 0.2, 64) * 0.4;
    const k = 0.45 + f * 0.6;
    return [92 * k, 70 * k, 52 * k];
  });
}
