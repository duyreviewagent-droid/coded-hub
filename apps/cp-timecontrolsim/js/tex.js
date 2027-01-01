// Time-controlSim — procedural PBR textures. Every surface is painted at real-world scale (metres per tile) with a
// colour map, a roughness map and a normal map derived from a height field, so light rakes across grain, grout and
// aggregate like it does on the real thing.
import * as THREE from 'three';

let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
export const srand = s => { seed = Math.max(1, Math.floor(s) % 2147483646); };

// tileable value noise (period p cells)
function makeNoise(p, s) {
  srand(s); const g = new Float32Array(p * p); for (let i = 0; i < g.length; i++) g[i] = rnd();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const i0 = ((xi % p) + p) % p, j0 = ((yi % p) + p) % p, i1 = (i0 + 1) % p, j1 = (j0 + 1) % p;
    const a = g[j0 * p + i0], b = g[j0 * p + i1], c = g[j1 * p + i0], d = g[j1 * p + i1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
// fractal noise in 0..1 over unit square (u,v in 0..1), tileable
function fbm(base, oct, s) {
  const ns = []; for (let o = 0; o < oct; o++) ns.push(makeNoise(base << o, s + o * 101));
  return (u, v) => { let a = 0, amp = 0.5, t = 0; for (let o = 0; o < oct; o++) { const f = base << o; a += ns[o](u * f, v * f) * amp; t += amp; amp *= 0.5; } return a / t; };
}

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;

/** Build textures from a per-pixel shader fn(u,v,out) that writes out.r,g,b (0..1), out.h (height 0..1), out.ro (roughness) */
function build(name, size, fn, { normal = 2, repeat = 1 } = {}) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d'); const img = ctx.createImageData(size, size);
  const rc = document.createElement('canvas'); rc.width = rc.height = size;
  const rctx = rc.getContext('2d'); const rimg = rctx.createImageData(size, size);
  const H = new Float32Array(size * size); const o = { r: 0, g: 0, b: 0, h: 0.5, ro: 0.8 };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    o.h = 0.5; o.ro = 0.8; fn(x / size, y / size, o);
    const i = (y * size + x), k = i * 4;
    img.data[k] = clamp(o.r) * 255; img.data[k + 1] = clamp(o.g) * 255; img.data[k + 2] = clamp(o.b) * 255; img.data[k + 3] = 255;
    // roughness goes in G (three reads roughness from the green channel)
    rimg.data[k] = 255; rimg.data[k + 1] = clamp(o.ro) * 255; rimg.data[k + 2] = 0; rimg.data[k + 3] = 255;
    H[i] = o.h;
  }
  ctx.putImageData(img, 0, 0); rctx.putImageData(rimg, 0, 0);
  const nc = document.createElement('canvas'); nc.width = nc.height = size;
  const nctx = nc.getContext('2d'); const nimg = nctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const xl = (x - 1 + size) % size, xr = (x + 1) % size, yu = (y - 1 + size) % size, yd = (y + 1) % size;
    const dx = (H[y * size + xr] - H[y * size + xl]) * normal * size / 256;
    const dy = (H[yd * size + x] - H[yu * size + x]) * normal * size / 256;
    const l = Math.hypot(dx, dy, 1), k = (y * size + x) * 4;
    nimg.data[k] = (-dx / l * 0.5 + 0.5) * 255; nimg.data[k + 1] = (dy / l * 0.5 + 0.5) * 255; nimg.data[k + 2] = (1 / l * 0.5 + 0.5) * 255; nimg.data[k + 3] = 255;
  }
  nctx.putImageData(nimg, 0, 0);
  const mk = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.name = name; return t; };
  return { map: mk(cv, true), roughnessMap: mk(rc), normalMap: mk(nc), canvas: cv };
}

const cache = {};
/** texture set by name; `m` = metres one tile covers */
export function tex(name) {
  if (cache[name]) return cache[name];
  const f = GEN[name]; if (!f) throw new Error('no texture ' + name);
  return (cache[name] = f());
}

const hex = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];

const GEN = {
  // 2 m × 2 m of oak floor: 11 planks across, staggered butt joints, grain, knots, gaps
  wood() {
    const n = fbm(4, 5, 11), g = fbm(2, 4, 12); const planks = 11, P = [];
    srand(77); for (let i = 0; i < planks; i++) P.push({ off: rnd(), tone: rnd(), len: 0.5 + rnd() * 0.4 });
    const base = [0.55, 0.37, 0.22], dark = [0.33, 0.2, 0.11];
    const out = build('wood', 1024, (u, v, o) => {
      const pi = Math.floor(u * planks), pu = u * planks - pi, p = P[pi];
      const vv = (v + p.off) % 1, seg = Math.floor(vv / p.len), sv = (vv % p.len) / p.len;
      const gap = pu < 0.025 || pu > 0.975 || sv < 0.006 || sv > 0.994;
      const grain = Math.sin((pu * 9 + n(u * 0.2 + pi * 0.37, vv * 0.05 + seg) * 6) * Math.PI * 2 + n(u, v) * 9) * 0.5 + 0.5;
      const fine = n(u * 8 + pi, v * 0.6);
      const t = clamp(p.tone * 0.5 + grain * 0.35 + fine * 0.25 + (seg % 2) * 0.08 - 0.1);
      o.r = lerp(base[0], dark[0], t); o.g = lerp(base[1], dark[1], t); o.b = lerp(base[2], dark[2], t);
      const wear = g(u, v); o.r *= 0.9 + wear * 0.2; o.g *= 0.9 + wear * 0.2; o.b *= 0.9 + wear * 0.2;
      o.h = gap ? 0.1 : 0.55 + grain * 0.06; o.ro = gap ? 0.95 : 0.38 + fine * 0.25 + (1 - wear) * 0.1;
      if (gap) { o.r *= 0.35; o.g *= 0.35; o.b *= 0.35; }
    }, { normal: 3 });
    out.m = 2; return out;
  },
  plaster() {
    const n = fbm(8, 6, 21), b = fbm(2, 3, 22);
    const out = build('plaster', 512, (u, v, o) => {
      const a = n(u, v), c = b(u, v); const t = 0.9 + c * 0.06 + a * 0.04;
      o.r = 0.86 * t; o.g = 0.84 * t; o.b = 0.8 * t; o.h = a; o.ro = 0.82 + a * 0.1;
    }, { normal: 0.6 });
    out.m = 2; return out;
  },
  paintWarm() {
    const n = fbm(8, 6, 23);
    const out = build('paintWarm', 512, (u, v, o) => { const a = n(u, v); o.r = 0.74 + a * 0.03; o.g = 0.66 + a * 0.03; o.b = 0.55 + a * 0.03; o.h = a; o.ro = 0.75; }, { normal: 0.4 });
    out.m = 2; return out;
  },
  // white 30 cm ceramic bathroom tiles
  tile() { return tiles('tile', 4, 4, [0.88, 0.89, 0.9], [0.62, 0.62, 0.6], 0.035, 1.2, 0.12); },
  tileFloor() { return tiles('tileFloor', 4, 4, [0.42, 0.44, 0.46], [0.25, 0.25, 0.24], 0.03, 1.2, 0.35, 41); },
  // classic bevelled subway tiles 15 × 7.5 cm (rows offset)
  subwayTile() {
    const n = fbm(8, 4, 31); const cols = 8, rows = 16;
    const out = build('subwayTile', 1024, (u, v, o) => {
      const r = Math.floor(v * rows), uu = u * cols + (r % 2) * 0.5, c = Math.floor(uu), fu = uu - c, fv = v * rows - r;
      const e = Math.min(fu, 1 - fu, fv * 0.5, (1 - fv) * 0.5) * 2; const grout = e < 0.035;
      const bev = clamp(e / 0.12); const k = (c * 7 + r * 13) % 5; const dirt = n(u, v);
      const t = grout ? 0.55 : 0.86 - k * 0.012 - dirt * 0.08;
      o.r = t; o.g = t * 0.99; o.b = t * 0.96;
      if (grout) { o.r = 0.42; o.g = 0.41; o.b = 0.38; }
      o.h = grout ? 0 : 0.4 + bev * 0.5; o.ro = grout ? 0.9 : 0.12 + dirt * 0.25;
    }, { normal: 4 });
    out.m = 1.2; return out;
  },
  asphalt() {
    const n = fbm(16, 6, 51), b = fbm(2, 4, 52), sp = makeNoise(256, 53), cr = fbm(4, 5, 54);
    const out = build('asphalt', 1024, (u, v, o) => {
      const a = n(u, v), s = sp(u * 256, v * 256), c = b(u, v);
      let t = 0.17 + a * 0.08 + (s > 0.8 ? (s - 0.8) * 1.2 : 0) - (s < 0.15 ? 0.05 : 0) + c * 0.05;
      const crack = Math.abs(cr(u, v) - 0.5) < 0.006 && c > 0.5;
      if (crack) t *= 0.4;
      o.r = t; o.g = t; o.b = t * 1.04; o.h = crack ? 0.1 : 0.4 + a * 0.3 + (s > 0.8 ? 0.2 : 0); o.ro = 0.86 - c * 0.15;
    }, { normal: 2.5 });
    out.m = 4; return out;
  },
  wetAsphalt() {
    const n = fbm(16, 6, 51), b = fbm(2, 4, 55), sp = makeNoise(256, 53);
    const out = build('wetAsphalt', 1024, (u, v, o) => {
      const a = n(u, v), s = sp(u * 256, v * 256), c = b(u, v);
      const puddle = c > 0.55; const t = (0.11 + a * 0.06 + (s > 0.82 ? 0.08 : 0)) * (puddle ? 0.7 : 1);
      o.r = t; o.g = t; o.b = t * 1.06; o.h = puddle ? 0.3 : 0.4 + a * 0.3 + (s > 0.8 ? 0.2 : 0); o.ro = puddle ? 0.03 : 0.35 + a * 0.2;
    }, { normal: 2 });
    out.m = 5; return out;
  },
  concrete() {
    const n = fbm(8, 6, 61), b = fbm(2, 4, 62), sp = makeNoise(128, 63);
    const out = build('concrete', 1024, (u, v, o) => {
      const a = n(u, v), c = b(u, v), s = sp(u * 128, v * 128);
      const t = 0.5 + a * 0.12 + c * 0.1 - (s > 0.92 ? 0.15 : 0);
      o.r = t; o.g = t * 0.98; o.b = t * 0.94; o.h = a * 0.6 + (s > 0.92 ? -0.3 : 0); o.ro = 0.85 + a * 0.1;
    }, { normal: 1.5 });
    out.m = 3; return out;
  },
  // 1.5 m sidewalk slabs with scored joints
  sidewalk() {
    const n = fbm(8, 6, 71), b = fbm(2, 3, 72);
    const out = build('sidewalk', 1024, (u, v, o) => {
      const fu = (u * 2) % 1, fv = (v * 2) % 1; const j = Math.min(fu, 1 - fu, fv, 1 - fv) < 0.008;
      const a = n(u, v), c = b(u, v), slab = (Math.floor(u * 2) + Math.floor(v * 2) * 2) * 0.02;
      const t = j ? 0.33 : 0.6 + a * 0.1 + c * 0.08 - slab;
      o.r = t; o.g = t * 0.98; o.b = t * 0.93; o.h = j ? 0 : 0.5 + a * 0.2; o.ro = 0.88;
    }, { normal: 2 });
    out.m = 3; return out;
  },
  brick() {
    const n = fbm(8, 5, 81), b = fbm(2, 3, 82); const rows = 14, cols = 4;
    srand(83); const tones = []; for (let i = 0; i < 400; i++) tones.push(rnd());
    const out = build('brick', 1024, (u, v, o) => {
      const r = Math.floor(v * rows), uu = u * cols + (r % 2) * 0.5, c = Math.floor(uu), fu = uu - c, fv = v * rows - r;
      const mortar = fu < 0.03 || fu > 0.97 || fv < 0.08 || fv > 0.92;
      const t = tones[(c % cols + cols) % cols + r * cols], a = n(u, v);
      if (mortar) { const m = 0.56 + a * 0.1; o.r = m; o.g = m * 0.97; o.b = m * 0.9; o.h = 0.2; o.ro = 0.95; }
      else { o.r = 0.48 + t * 0.15 + a * 0.1; o.g = 0.22 + t * 0.06 + a * 0.06; o.b = 0.15 + a * 0.05; o.h = 0.6 + a * 0.3; o.ro = 0.85; if (b(u, v) > 0.65) { o.r *= 0.8; o.g *= 0.8; o.b *= 0.8; } }
    }, { normal: 3 });
    out.m = 3; return out;
  },
  fabric() { return weave('fabric', [0.36, 0.38, 0.42], 91); },
  fabricBeige() { return weave('fabricBeige', [0.66, 0.6, 0.5], 92); },
  linen() { return weave('linen', [0.9, 0.9, 0.88], 93); },
  rug() {
    const n = fbm(64, 3, 101), b = fbm(4, 4, 102);
    const out = build('rug', 512, (u, v, o) => {
      const a = n(u, v), c = b(u, v); const border = Math.min(u, 1 - u, v, 1 - v) < 0.08; const stripe = Math.floor(v * 10) % 2;
      const col = border ? [0.42, 0.14, 0.12] : stripe ? [0.72, 0.62, 0.5] : [0.6, 0.48, 0.38];
      o.r = col[0] * (0.8 + a * 0.3); o.g = col[1] * (0.8 + a * 0.3); o.b = col[2] * (0.8 + a * 0.3) * (0.95 + c * 0.1); o.h = a; o.ro = 0.98;
    }, { normal: 2 });
    out.m = 2.4; return out;
  },
  marble() {
    const n = fbm(4, 6, 111);
    const out = build('marble', 1024, (u, v, o) => {
      const a = n(u, v); const vein = Math.pow(1 - Math.abs(Math.sin((u * 3 + v * 2 + a * 4) * Math.PI)), 12);
      const t = 0.9 - vein * 0.35 - a * 0.05; o.r = t; o.g = t; o.b = t * 1.01; o.h = 0.5; o.ro = 0.12 + vein * 0.1;
    }, { normal: 0.2 });
    out.m = 1.5; return out;
  },
  granite() {
    const sp = makeNoise(256, 121), n = fbm(16, 4, 122);
    const out = build('granite', 512, (u, v, o) => {
      const s = sp(u * 256, v * 256), a = n(u, v); const t = 0.12 + a * 0.08 + (s > 0.75 ? 0.25 : 0) + (s < 0.1 ? -0.05 : 0);
      o.r = t; o.g = t * 0.97; o.b = t * 0.95; o.h = 0.5; o.ro = 0.15;
    }, { normal: 0.2 });
    out.m = 1; return out;
  },
  brushed() {
    const n = fbm(4, 3, 131), l = makeNoise(512, 132);
    const out = build('brushed', 512, (u, v, o) => { const s = l(u * 4, v * 512) * 0.6 + l(u * 16, v * 512) * 0.4; const t = 0.62 + s * 0.12 + n(u, v) * 0.05; o.r = t; o.g = t; o.b = t * 1.02; o.h = s; o.ro = 0.25 + s * 0.15; }, { normal: 0.4 });
    out.m = 1; return out;
  },
  rust() {
    const n = fbm(8, 6, 141), b = fbm(4, 4, 142);
    const out = build('rust', 512, (u, v, o) => {
      const a = n(u, v), c = b(u, v); const r = c > 0.48;
      if (r) { o.r = 0.4 + a * 0.2; o.g = 0.2 + a * 0.08; o.b = 0.1; o.ro = 0.9; o.h = 0.5 + a * 0.4; }
      else { o.r = 0.32; o.g = 0.34; o.b = 0.36; o.ro = 0.55; o.h = 0.45; }
    }, { normal: 2 });
    out.m = 2; return out;
  },
  ballast() {
    const n = makeNoise(96, 151), m = makeNoise(48, 152), b = fbm(4, 3, 153);
    const out = build('ballast', 1024, (u, v, o) => {
      const s = Math.max(n(u * 96, v * 96), m(u * 48, v * 48)); const a = b(u, v);
      const t = 0.18 + s * 0.22 - a * 0.05; o.r = t; o.g = t * 0.95; o.b = t * 0.9; o.h = s; o.ro = 0.95;
    }, { normal: 6 });
    out.m = 2.5; return out;
  },
  ceilingTile() {
    const n = makeNoise(256, 161), b = fbm(4, 3, 162);
    const out = build('ceilingTile', 512, (u, v, o) => {
      const fu = (u * 2) % 1, fv = (v * 2) % 1; const j = Math.min(fu, 1 - fu, fv, 1 - fv) < 0.012;
      const t = j ? 0.55 : 0.82 - n(u * 256, v * 256) * 0.08 - (b(u, v) > 0.7 ? 0.12 : 0);
      o.r = t; o.g = t; o.b = t * 0.96; o.h = j ? 0 : 0.4 + n(u * 256, v * 256) * 0.2; o.ro = 0.95;
    }, { normal: 2 });
    out.m = 1.2; return out;
  },
  wallpaper() {
    const n = fbm(8, 4, 171);
    const out = build('wallpaper', 512, (u, v, o) => {
      const s = Math.abs(Math.sin(u * Math.PI * 24)) > 0.92; const a = n(u, v); const t = 0.66 + a * 0.04;
      o.r = s ? t * 0.85 : t * 0.93; o.g = s ? t * 0.86 : t * 0.9; o.b = s ? t * 0.8 : t * 0.82; o.h = s ? 0.6 : 0.5; o.ro = 0.8;
    }, { normal: 0.6 });
    out.m = 1.2; return out;
  },
  leather() {
    const n = fbm(32, 4, 181);
    const out = build('leather', 512, (u, v, o) => { const a = n(u, v); const c = Math.abs(a - 0.5) < 0.02; const t = 0.18 + a * 0.06; o.r = t * 1.5; o.g = t * 1.0; o.b = t * 0.75; o.h = c ? 0.3 : 0.5 + a * 0.2; o.ro = 0.55 + a * 0.2; }, { normal: 2 });
    out.m = 0.6; return out;
  },
  grassy() {
    const n = fbm(32, 5, 191), b = fbm(4, 3, 192);
    const out = build('grassy', 512, (u, v, o) => { const a = n(u, v), c = b(u, v); o.r = 0.18 + a * 0.12 + c * 0.1; o.g = 0.28 + a * 0.2; o.b = 0.1 + a * 0.06; o.h = a; o.ro = 0.95; }, { normal: 3 });
    out.m = 3; return out;
  },
};

function tiles(name, nx, ny, col, grout, gw, bevel, ro, s = 33) {
  const n = fbm(8, 4, s);
  const out = build(name, 1024, (u, v, o) => {
    const fu = (u * nx) % 1, fv = (v * ny) % 1; const e = Math.min(fu, 1 - fu, fv, 1 - fv);
    const a = n(u, v); const g = e < gw * 0.5;
    if (g) { o.r = grout[0]; o.g = grout[1]; o.b = grout[2]; o.h = 0; o.ro = 0.9; }
    else { const k = (Math.floor(u * nx) * 3 + Math.floor(v * ny) * 5) % 4 * 0.012; o.r = col[0] - k - a * 0.03; o.g = col[1] - k - a * 0.03; o.b = col[2] - k - a * 0.03; o.h = 0.4 + clamp((e - gw * 0.5) * 20 / bevel) * 0.5; o.ro = ro + a * 0.1; }
  }, { normal: 3 });
  out.m = 1.2; return out;
}
function weave(name, col, s) {
  const n = fbm(16, 4, s);
  const out = build(name, 512, (u, v, o) => {
    const wx = Math.sin(u * Math.PI * 256), wy = Math.sin(v * Math.PI * 256); const w = (wx * wy) * 0.5 + 0.5; const a = n(u, v);
    const t = 0.85 + w * 0.12 + a * 0.12; o.r = col[0] * t; o.g = col[1] * t; o.b = col[2] * t; o.h = w * 0.6 + a * 0.4; o.ro = 0.96;
  }, { normal: 1.5 });
  out.m = 0.5; return out;
}

// ---------------- materials ----------------
const mcache = {};
/** PBR material from a texture set; m overrides metres per tile. extra: other MeshStandardMaterial params */
export function mat(name, extra = {}) {
  const key = name + JSON.stringify(extra, (k, v) => v && v.isColor ? v.getHex() : v);
  if (mcache[key]) return mcache[key];
  const t = tex(name);
  const M = extra.physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const p = { ...extra }; delete p.physical;
  const ns = p.normalScale ?? 1; delete p.normalScale;
  const m = new M({ map: t.map, roughnessMap: t.roughnessMap, normalMap: t.normalMap, normalScale: new THREE.Vector2(ns, ns), roughness: 1, ...p });
  m.userData.tileM = t.m;
  return (mcache[key] = m);
}
/** plain coloured PBR material */
export function solid(color, rough = 0.6, metal = 0, extra = {}) {
  const key = `s${color}|${rough}|${metal}|${JSON.stringify(extra)}`;
  if (mcache[key]) return mcache[key];
  const M = extra.physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const p = { ...extra }; delete p.physical;
  return (mcache[key] = new M({ color, roughness: rough, metalness: metal, ...p }));
}

/** canvas painter for one-off textures (signs, screens, posters). Returns a CanvasTexture */
export function paint(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); fn(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** building facade: rows of windows with frames and reflections; night=true lights some windows */
export function facade(seedN, { floors = 8, bays = 6, wall = '#8a7f72', glass = '#2b3440', night = false, shop = true } = {}) {
  srand(seedN); const W = 512, H = 1024;
  const win = []; for (let f = 0; f < floors; f++) for (let b = 0; b < bays; b++) win.push({ f, b, lit: night && rnd() < 0.35, blind: rnd() < 0.5 ? 0.2 + rnd() * 0.6 : 0, a: 0.5 + rnd() * 0.4 });
  const fh = H / floors, bw = W / bays;
  const col = paint(W, H, (g) => {
    g.fillStyle = wall; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.05})`; g.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 6, 2 + rnd() * 6); }
    for (let f = 0; f < floors; f++) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, f * fh, W, 5); }
    for (const { f, b, lit, blind, a } of win) {
      if (shop && f === floors - 1) continue;
      const x = b * bw + bw * 0.18, y = f * fh + fh * 0.2, w = bw * 0.64, h = fh * 0.58;
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x - 3, y + h, w + 6, 4);
      const gr = g.createLinearGradient(x, y, x + w, y + h);
      if (lit) { gr.addColorStop(0, '#ffd9a0'); gr.addColorStop(1, '#c9955a'); }
      else { gr.addColorStop(0, '#6c7f93'); gr.addColorStop(0.5, glass); gr.addColorStop(1, '#151a20'); }
      g.fillStyle = '#222'; g.fillRect(x - 2, y - 2, w + 4, h + 4); g.fillStyle = gr; g.fillRect(x, y, w, h);
      if (!lit && blind) { g.fillStyle = `rgba(230,225,210,${a})`; g.fillRect(x, y, w, h * blind); }
      g.fillStyle = '#2a2a2a'; g.fillRect(x + w / 2 - 1, y, 2, h);
    }
    if (shop) {
      const y = (floors - 1) * fh + fh * 0.12; g.fillStyle = '#1b2026'; g.fillRect(8, y, W - 16, fh * 0.88);
      const gr = g.createLinearGradient(0, y, 0, H); gr.addColorStop(0, night ? '#e8c890' : '#8aa0b2'); gr.addColorStop(1, '#202830');
      g.fillStyle = gr; g.fillRect(14, y + 8, W - 28, fh * 0.8);
      g.fillStyle = '#111'; for (let x = 14; x < W - 14; x += 64) g.fillRect(x, y + 8, 4, fh * 0.8);
    }
  });
  const em = night ? paint(W, H, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    for (const { f, b, lit } of win) { if (lit && !(shop && f === floors - 1)) { g.fillStyle = '#ffcc88'; g.fillRect(b * bw + bw * 0.18, f * fh + fh * 0.2, bw * 0.64, fh * 0.58); } }
    if (shop) { g.fillStyle = '#d0a060'; g.fillRect(14, (floors - 1) * fh + fh * 0.12 + 8, W - 28, fh * 0.8); }
  }) : null;
  // roughness (G) + metalness (B): glass is smooth and mirror-like, the wall is matte
  const rm = paint(W, H, (g) => {
    g.fillStyle = 'rgb(0,220,0)'; g.fillRect(0, 0, W, H);
    for (const { f, b, lit, blind } of win) { if (shop && f === floors - 1) continue; const x = b * bw + bw * 0.18, y = f * fh + fh * 0.2, w = bw * 0.64, h = fh * 0.58; g.fillStyle = lit ? 'rgb(0,120,0)' : 'rgb(0,18,170)'; g.fillRect(x, y, w, h); if (!lit && blind) { g.fillStyle = 'rgb(0,200,0)'; g.fillRect(x, y, w, h * blind); } }
    if (shop) { g.fillStyle = 'rgb(0,14,190)'; g.fillRect(14, (floors - 1) * fh + fh * 0.12 + 8, W - 28, fh * 0.8); }
  });
  rm.colorSpace = THREE.NoColorSpace;
  return { map: col, emissiveMap: em, rmMap: rm };
}
