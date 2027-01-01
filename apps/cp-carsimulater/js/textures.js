// Procedural textures (Textures.swift): albedo + normal maps from height fields, sky, signs, sprites.
import * as THREE from '../three/three.module.js';
import { Noise, smoothstep, mix, clamp } from './util.js';
import { XS } from './road.js';

const sample = { r: 0.5, g: 0.5, b: 0.5, h: 0, a: 1, rough: 0.8, metal: 0 };

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/// Albedo + normal (+ roughness/metal) canvases generated from a per-pixel function writing into `sample`
/// (makePBR in Textures.swift). `orm` adds a packed map: G = roughness, B = metalness (three.js layout).
function makePBR(w, h, bump, f, orm = false) {
  const hgt = new Float32Array(w * h);
  const ca = canvas(w, h), cx = ca.getContext('2d');
  const img = cx.createImageData(w, h), d = img.data;
  let oc = null, ox = null, oi = null, od = null;
  if (orm) { oc = canvas(w, h); ox = oc.getContext('2d'); oi = ox.createImageData(w, h); od = oi.data; }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      sample.r = 0.5; sample.g = 0.5; sample.b = 0.5; sample.h = 0; sample.rough = 0.8; sample.metal = 0;
      f(x, y, sample);
      const i = y * w + x, o = i * 4;
      d[o] = clamp(sample.r, 0, 1) * 255; d[o + 1] = clamp(sample.g, 0, 1) * 255; d[o + 2] = clamp(sample.b, 0, 1) * 255; d[o + 3] = 255;
      if (od) { od[o] = 255; od[o + 1] = clamp(sample.rough, 0.02, 1) * 255; od[o + 2] = clamp(sample.metal, 0, 1) * 255; od[o + 3] = 255; }
      hgt[i] = sample.h;
    }
  }
  cx.putImageData(img, 0, 0);
  if (ox) ox.putImageData(oi, 0, 0);
  let nc = null;
  if (bump > 0) {
    nc = canvas(w, h);
    const nx = nc.getContext('2d'), ni = nx.createImageData(w, h), nd = ni.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const xl = hgt[y * w + (x + w - 1) % w], xr = hgt[y * w + (x + 1) % w];
        const yu = hgt[((y + h - 1) % h) * w + x], yd = hgt[((y + 1) % h) * w + x];
        let vx = -(xr - xl) * bump, vy = (yd - yu) * bump, vz = 1;
        const l = Math.hypot(vx, vy, vz); vx /= l; vy /= l; vz /= l;
        const o = (y * w + x) * 4;
        nd[o] = (vx * 0.5 + 0.5) * 255; nd[o + 1] = (-vy * 0.5 + 0.5) * 255; nd[o + 2] = (vz * 0.5 + 0.5) * 255; nd[o + 3] = 255;
      }
    }
    nx.putImageData(ni, 0, 0);
  }
  return { map: ca, normal: nc, orm: oc };
}

function pixelCanvas(w, h, f) {
  const c = canvas(w, h), cx = c.getContext('2d');
  const img = cx.createImageData(w, h), d = img.data;
  const px = [0, 0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    f(x, y, px);
    const o = (y * w + x) * 4;
    d[o] = clamp(px[0], 0, 1) * 255; d[o + 1] = clamp(px[1], 0, 1) * 255; d[o + 2] = clamp(px[2], 0, 1) * 255; d[o + 3] = clamp(px[3], 0, 1) * 255;
  }
  cx.putImageData(img, 0, 0);
  return c;
}

export function tex(c, { repeat = true, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = aniso;
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
/// { map, normal, rough }: `rough` is the packed roughness (G) / metalness (B) map, or null when the
/// Swift texture's roughness is constant (then the material's roughness value carries it).
function pbrTex(p, opts) {
  return { map: tex(p.map, opts), normal: p.normal ? tex(p.normal, { ...opts, srgb: false }) : null,
           rough: p.orm ? tex(p.orm, { ...opts, srgb: false }) : null };
}

// ---------- surfaces ----------

// Sizes follow Textures.swift unless noted; RS scales the big road/grass maps (1 = Mac size).
const RS = 0.75;   // 1152x720 road, 768 grass: same look, ~half the iPad load time

function roadTex() {
  const W = Math.round(1536 * RS), H = Math.round(960 * RS);
  const pxW = XS.paveW / W;
  return makePBR(W, H, 3.2, (px, py, t) => {
    const u = px / W, v = py / H;
    const d = XS.paveIn + u * XS.paveW, z = v * 12;
    const big = Noise.tfbm(u, v, 3, 4, 11);
    const fine = Noise.tfbm(u * 2, v, 64, 3, 12);
    const grain = Noise.cell(px, py, 3);
    let base = 0.13 + big * 0.02 + fine * 0.02 + (grain - 0.5) * 0.04;
    const stone = Noise.cell(px >> 1, py >> 1, 9);
    if (stone > 0.92) base += 0.08 * (stone - 0.92) / 0.08;
    let rough = 0.86 + fine * 0.06;
    const inLanes = d > XS.leftEdge && d < XS.rightEdge;
    if (inLanes) {
      const oil = smoothstep(0.3, 0.75, Noise.tfbm(u, v, 8, 3, 25));
      for (let i = 0; i < XS.lanes; i++) {
        const c = XS.laneCenter(i);
        for (const side of [-0.85, 0.85]) { const q = d - c - side; const wp = Math.exp(-q * q * 2.6); base -= wp * 0.022; rough -= wp * 0.14; }
        base -= oil * Math.exp(-((d - c) ** 2) * 1.8) * 0.03;
      }
    } else base += 0.018 + Noise.tfbm(u, v, 6, 3, 27) * 0.02;
    const cr = Noise.tfbm(u, v, 6, 3, 21);
    const snake = smoothstep(0.016, 0.0, Math.abs(cr)) * smoothstep(0.1, 0.4, Noise.tfbm(u, v, 4, 2, 22));
    base = mix(base, 0.05, snake * 0.85);
    rough = mix(rough, 0.45, snake);
    let hgt = fine * 0.3 + (grain - 0.5) * 0.25 + snake * 0.25;
    if (d > XS.rumble0 && d < XS.rumble1) {
      const ph = (z % 0.3) / 0.3;
      const dip = ph < 0.6 ? Math.sin(ph / 0.6 * Math.PI) : 0;
      hgt -= dip * 1.2; base -= dip * 0.02;
    }
    let paint = 0, pr = 0.88, pg = 0.88, pb = 0.85;
    if (Math.abs(d - (XS.leftEdge - 0.08)) < 0.08 + pxW * 0.5) { paint = 1; pr = 0.95; pg = 0.74; pb = 0.14; }
    if (Math.abs(d - (XS.rightEdge + 0.08)) < 0.08 + pxW * 0.5) paint = 1;
    for (let i = 1; i < XS.lanes; i++) {
      const x = XS.leftEdge + XS.laneW * i;
      if (Math.abs(d - x) < 0.075 && z % 12 < 3) paint = 1;
    }
    if (paint > 0) {
      const wear = smoothstep(-0.3, 0.3, Noise.tfbm(u, v, 24, 3, 31) + 0.2);
      const p = paint * (0.45 + 0.55 * wear), k = 0.85 + grain * 0.15;
      t.r = mix(base, pr * k, p); t.g = mix(base, pg * k, p); t.b = mix(base, pb * k, p);
      rough = mix(rough, 0.5, p);
      hgt += p * 0.5;
    } else { t.r = base; t.g = base * 0.99; t.b = base * 0.975; }
    t.rough = rough;
    t.h = hgt;
  }, true);
}

/// Crushed gravel verge, 4 x 4 m tile.
function gravelTex() {
  const W = 512;
  return makePBR(W, W, 5, (px, py, t) => {
    const u = px / W, v = py / W;
    const pebble = Noise.tfbm(u, v, 48, 2, 51);
    const big = Noise.tfbm(u, v, 4, 3, 52);
    const g = Noise.cell(px, py, 53);
    const b = 0.28 + pebble * 0.12 + big * 0.05 + (g - 0.5) * 0.06;
    const grass = smoothstep(0.1, 0.35, Noise.tfbm(u, v, 6, 3, 54)) * 0.8;
    const k = 0.7 + g * 0.4;
    t.r = mix(b, 0.2 * k, grass); t.g = mix(b * 0.96, 0.26 * k, grass); t.b = mix(b * 0.9, 0.1 * k, grass);
    t.rough = 0.95;
    t.h = pebble * 0.8 + g * 0.2;
  });
}

/// Roadside meadow, 8 x 8 m tile.
function grassTex(dry) {
  const W = Math.round(1024 * RS);
  return makePBR(W, W, 3, (px, py, t) => {
    const u = px / W, v = py / W;
    const big = Noise.tfbm(u, v, 3, 4, 61);
    const mid = Noise.tfbm(u, v, 12, 3, 62);
    const blade = Noise.tfbm(u, v, 128, 2, 63);
    const g = Noise.cell(px, py, 64);
    const m1 = smoothstep(-0.2, 0.3, mid);
    let r = mix(0.16, 0.1, m1), gg = mix(0.25, 0.2, m1), b = mix(0.07, 0.05, m1);
    const m2 = smoothstep(0.05, 0.4, big + dry * 0.3) * 0.7;
    r = mix(r, 0.42, m2); gg = mix(gg, 0.37, m2); b = mix(b, 0.2, m2);
    const k = 0.75 + blade * 0.5 + (g - 0.5) * 0.25;
    r *= k; gg *= k; b *= k;
    const dirt = smoothstep(0.35, 0.55, Noise.tfbm(u, v, 8, 3, 65)) * 0.6;
    t.r = mix(r, 0.25, dirt); t.g = mix(gg, 0.2, dirt); t.b = mix(b, 0.14, dirt);
    t.rough = 0.95;
    t.h = blade * 0.9 + g * 0.3;
  });
}

/// Board-formed concrete, 4 x 4 m tile.
function concreteTex() {
  const W = 512;
  return makePBR(W, W, 2, (px, py, t) => {
    const u = px / W, v = py / W;
    const big = Noise.tfbm(u, v, 4, 4, 71);
    const fine = Noise.tfbm(u, v, 64, 2, 72);
    const g = Noise.cell(px, py, 73);
    let b = 0.52 + big * 0.06 + fine * 0.03 + (g - 0.5) * 0.04;
    b -= Math.max(0, Noise.tfbm(u * 8, v * 0.5, 4, 2, 74)) * 0.08;
    b -= smoothstep(0.6, 1.0, v) * 0.12;
    if (u < 0.004 || u > 0.996) b -= 0.15;
    t.r = b; t.g = b * 0.99; t.b = b * 0.96; t.rough = 0.9; t.h = fine * 0.4 + g * 0.2;
  });
}

function barkTex() {
  const W = 256;
  return makePBR(W, W, 4, (px, py, t) => {
    const u = px / W, v = py / W;
    const ridges = Noise.tfbm(u, v * 0.25, 16, 3, 81);
    const b = 0.2 + ridges * 0.08;
    t.r = b; t.g = b * 0.85; t.b = b * 0.7; t.rough = 0.95; t.h = ridges;
  });
}

function leavesTex() {
  const W = 512;
  return makePBR(W, W, 4, (px, py, t) => {
    const u = px / W, v = py / W;
    const cl = Noise.tfbm(u, v, 16, 3, 91);
    const leaf = Noise.tfbm(u, v, 64, 2, 92);
    const lit = smoothstep(-0.25, 0.3, cl), k = 0.85 + leaf * 0.35;
    t.r = mix(0.09, 0.36, lit) * k; t.g = mix(0.14, 0.5, lit) * k; t.b = mix(0.05, 0.16, lit) * k;
    t.rough = 0.8;
    t.h = cl + leaf * 0.3;
  });
}

/// Galvanised steel (guardrail, poles, gantries): per-pixel roughness and metalness.
function steelTex() {
  const W = 256;
  return makePBR(W, W, 0.6, (px, py, t) => {
    const u = px / W, v = py / W;
    const sp = Noise.tfbm(u, v, 16, 3, 101);
    const g = Noise.cell((px / 3) | 0, (py / 3) | 0, 102);
    const b = 0.6 + sp * 0.08 + (g - 0.5) * 0.06;
    t.r = b; t.g = b; t.b = b * 1.02;
    t.rough = 0.42 + sp * 0.12 + g * 0.08;
    t.metal = 0.85;
    t.h = sp * 0.3;
  }, true);
}

/// White trailer panels with vertical logistics ribs and grime.
function trailerTex() {
  const W = 512;
  return makePBR(W, W, 3, (px, py, t) => {
    const u = px / W, v = py / W;
    const rib = Math.abs(Math.sin(u * Math.PI * 8));
    const grime = smoothstep(0.55, 1.0, v) * 0.15 + Math.max(0, Noise.tfbm(u * 6, v * 0.5, 4, 2, 151)) * 0.08;
    const b = 0.68 - grime;
    t.r = b; t.g = b; t.b = b * 0.98; t.rough = 0.5; t.h = rib < 0.1 ? 1 : 0;
  });
}

function tireTex() {
  return makePBR(512, 64, 3, (px, py, t) => {
    const tread = ((px / 6) | 0) % 3 === 0 && py > 26 && py < 38 ? 1 : 0;
    const b = 0.035 + Noise.cell(px, py, 131) * 0.012;
    t.r = t.g = t.b = b; t.rough = 0.9 - tread * 0.05; t.h = -tread;
  }, true);
}

function rimTex() {
  const W = 256;
  return makePBR(W, W, 6, (px, py, t) => {
    const x = (px + 0.5) / W * 2 - 1, y = (py + 0.5) / W * 2 - 1;
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    const sp = Math.abs(Math.sin(a * 2.5));
    const isSpoke = sp < 0.3 + 0.25 * (1 - r) || r < 0.3 || r > 0.86;
    if (isSpoke) { t.r = 0.72; t.g = 0.73; t.b = 0.75; t.metal = 0.9; t.rough = 0.22; t.h = r > 0.86 ? 0.2 : r < 0.3 ? 0.4 : 0.3; }
    else { t.r = 0.06; t.g = 0.06; t.b = 0.065; t.metal = 0.2; t.rough = 0.6; t.h = -0.5; }
    if (r < 0.12) { t.r = t.g = 0.3; t.b = 0.32; t.h = 0.6; }
    for (let k = 0; k < 5; k++) {
      const la = k / 5 * 2 * Math.PI + Math.PI / 5;
      const dx = x - Math.cos(la) * 0.2, dy = y - Math.sin(la) * 0.2;
      if (dx * dx + dy * dy < 0.0012) { t.r = t.g = 0.8; t.b = 0.82; t.h = 0.9; }
    }
  }, true);
}

function dashTex() {
  return makePBR(256, 256, 2, (px, py, t) => {
    const g = Noise.tfbm(px / 256, py / 256, 64, 2, 141);
    const b = 0.045 + g * 0.01;
    t.r = b; t.g = b; t.b = b * 1.05; t.rough = 0.85; t.h = g;
  });
}

// ---------- sprites ----------

export function puffCanvas() {
  return pixelCanvas(64, 64, (x, y, p) => {
    const dx = (x + 0.5) / 32 - 1, dy = (y + 0.5) / 32 - 1;
    const r = Math.hypot(dx, dy);
    const n = Noise.tfbm(x / 64, y / 64, 4, 3, 311);
    const a = clamp(1 - r * (1.05 - n * 0.35), 0, 1);
    p[0] = p[1] = p[2] = 1; p[3] = Math.pow(a, 1.4) * (0.75 + n * 0.5);
  });
}
export function dotCanvas() {
  return pixelCanvas(32, 32, (x, y, p) => {
    const dx = (x + 0.5) / 16 - 1, dy = (y + 0.5) / 16 - 1;
    const a = clamp(1 - Math.hypot(dx, dy), 0, 1);
    p[0] = p[1] = p[2] = 1; p[3] = Math.pow(a, 0.8);
  });
}
function ringCanvas() {
  return pixelCanvas(128, 128, (x, y, p) => {
    const dx = (x + 0.5) / 64 - 1, dy = (y + 0.5) / 64 - 1;
    const r = Math.hypot(dx, dy);
    const a = Math.exp(-(((r - 0.8) / 0.09) ** 2));
    p[0] = 1; p[1] = 0.85; p[2] = 0.6; p[3] = a;
  });
}
function scorchCanvas() {
  return pixelCanvas(128, 128, (x, y, p) => {
    const dx = (x + 0.5) / 64 - 1, dy = (y + 0.5) / 64 - 1;
    const r = Math.hypot(dx, dy);
    const n = Noise.tfbm(x / 128, y / 128, 5, 3, 321);
    const a = clamp((1 - r * (1 + n * 0.6)) * 1.6, 0, 1);
    p[0] = 0.02; p[1] = 0.018; p[2] = 0.015; p[3] = a * 0.92;
  });
}
function poolCanvas() {
  return pixelCanvas(256, 256, (x, y, p) => {
    const dx = (x + 0.5) / 128 - 1, dy = (y + 0.5) / 128 - 1;
    const a = Math.pow(clamp(1 - Math.hypot(dx, dy), 0, 1), 1.8);
    p[0] = 1 * a; p[1] = 0.82 * a; p[2] = 0.55 * a; p[3] = 1;
  });
}
function beamCanvas() {
  return pixelCanvas(256, 256, (x, y, p) => {
    const u = (x + 0.5) / 256 * 2 - 1, v = (y + 0.5) / 256;
    const spread = 0.15 + (1 - v) * 0.85;
    const a = Math.pow(clamp(1 - Math.abs(u) / spread, 0, 1) * smoothstep(0, 0.35, 1 - v) * smoothstep(0, 0.1, v), 1.2) * (0.4 + 0.6 * v);
    p[0] = 0.95 * a; p[1] = 0.95 * a; p[2] = a; p[3] = 1;
  });
}

// ---------- sky ----------

export const TOD = { day: 0, sunset: 1, night: 2 };
export const todName = t => ['MIDDAY', 'GOLDEN HOUR', 'NIGHT'][t];
export function sunDir(t) {
  const v = t === 0 ? [0.45, 0.85, -0.35] : t === 1 ? [-0.55, 0.12, -0.83] : [0.35, 0.55, -0.75];
  return new THREE.Vector3(...v).normalize();
}

const STARS_IN_TEXTURE = false; // stars are drawn as crisp points instead (world.js)
function skyCanvas(tod) {
  const W = 1024, H = 512;
  const sd = sunDir(tod);
  return pixelCanvas(W, H, (px, py, out) => {
    const lon = (px + 0.5) / W * 2 * Math.PI - Math.PI;
    const lat = Math.PI / 2 - (py + 0.5) / H * Math.PI;
    const dx = Math.sin(lon) * Math.cos(lat), dy = Math.sin(lat), dz = -Math.cos(lon) * Math.cos(lat);
    const cosSun = dx * sd.x + dy * sd.y + dz * sd.z;
    const up = Math.max(0, dy);
    let r, g, b;
    if (tod === 0) {
      const k = Math.pow(up, 0.5);
      r = mix(0.72, 0.2, k); g = mix(0.82, 0.42, k); b = mix(0.92, 0.82, k);
      const s = Math.pow(Math.max(0, cosSun), 12) * 0.25; r += s; g += s * 0.95; b += s * 0.85;
      if (cosSun > 0.9996) { r = 1; g = 1; b = 0.97; }
    } else if (tod === 1) {
      const k = Math.pow(up, 0.4);
      r = mix(1.0, 0.16, k); g = mix(0.62, 0.26, k); b = mix(0.36, 0.52, k);
      const glow = Math.pow(Math.max(0, cosSun), 5) * 0.6 * (1 - up);
      r = mix(r, 1.0, glow); g = mix(g, 0.55, glow); b = mix(b, 0.25, glow);
      const s = Math.pow(Math.max(0, cosSun), 90) * 0.8; r += s; g += s * 0.7; b += s * 0.4;
      if (cosSun > 0.9993) { r = 1; g = 0.92; b = 0.75; }
    } else {
      const k = Math.pow(up, 0.5);
      r = mix(0.05, 0.008, k); g = mix(0.06, 0.012, k); b = mix(0.09, 0.03, k);
      const cg = Math.pow(1 - up, 12) * 0.8; r += 0.12 * cg; g += 0.08 * cg; b += 0.04 * cg;
      const st = Noise.cell(px, py, 111);
      if (STARS_IN_TEXTURE && st > 0.9975 && dy > 0.05) { const s = (st - 0.9975) / 0.0025 * 0.8 * smoothstep(0.05, 0.3, dy); r += s; g += s; b += s; }
      if (cosSun > 0.99985) { r = 0.95; g = 0.94; b = 0.88; }
      const m = Math.pow(Math.max(0, cosSun), 400) * 0.6; r += 0.25 * m; g += 0.27 * m; b += 0.32 * m;
    }
    if (dy > 0) {
      const cx = dx / (dy + 0.12), cz = dz / (dy + 0.12);
      const cl = Noise.fbm(cx * 1.1 + 3, cz * 1.1, 6, 5);
      const wisps = Noise.fbm(cx * 0.4, cz * 3, 4, 6);
      const cover = smoothstep(0.1, 0.45, cl) * smoothstep(0.0, 0.1, dy) * (1 - smoothstep(0.4, 0.9, dy));
      const cirrus = smoothstep(0.15, 0.5, wisps) * smoothstep(0.1, 0.4, dy) * 0.35;
      let lr, lg, lb;
      if (tod === 0) { const k = clamp(0.5 + cosSun * 0.5, 0, 1); lr = mix(0.7, 1, k); lg = mix(0.72, 1, k); lb = mix(0.76, 1, k); }
      else if (tod === 1) { const k = clamp(0.4 + cosSun * 0.7, 0, 1); lr = mix(0.45, 1, k); lg = mix(0.32, 0.68, k); lb = mix(0.38, 0.45, k); }
      else { lr = 0.04; lg = 0.045; lb = 0.06; }
      const m = Math.min(1, cover * 0.85 + cirrus);
      r = mix(r, lr, m); g = mix(g, lg, m); b = mix(b, lb, m);
    } else {
      const hz = tod === 0 ? [0.55, 0.6, 0.62] : tod === 1 ? [0.5, 0.38, 0.32] : [0.02, 0.022, 0.03];
      const m = smoothstep(0, 0.15, -dy);
      r = mix(r, hz[0], m); g = mix(g, hz[1], m); b = mix(b, hz[2], m);
    }
    out[0] = r; out[1] = g; out[2] = b; out[3] = 1;
  });
}

// ---------- signs (Core Graphics style coordinates: y up from the bottom) ----------

export function drawCanvas(w, h, f) {
  const c = canvas(w, h), ctx = c.getContext('2d');
  f(ctx, w, h);
  return c;
}
export function text(ctx, H, s, x, y, size, color, center = true, bold = true) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px Helvetica, "Helvetica Neue", Arial, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = center ? 'center' : 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, x, H - y);
}
const GREEN = 'rgb(0,107,61)';
function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

export const Signs = {
  guide(exit, lines, distance, arrowDown) {
    return drawCanvas(512, 256, (ctx, W, H) => {
      ctx.fillStyle = GREEN; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; rrect(ctx, 7, 7, W - 14, H - 14, 15); ctx.stroke();
      if (exit > 0) {
        ctx.fillStyle = '#fff'; ctx.fillRect(W - 165, 19, 145, 36);
        text(ctx, H, `EXIT ${exit}`, W - 92, H - 47, 27, GREEN);
      }
      lines.forEach((l, i) => text(ctx, H, l, W / 2, H - 100 - i * 46, 42, '#fff'));
      if (arrowDown) {
        ctx.fillStyle = '#fff';
        for (const x of [W * 0.3, W * 0.7]) {
          ctx.fillRect(x - 7, H - 70, 14, 35);
          ctx.beginPath(); ctx.moveTo(x - 21, H - 40); ctx.lineTo(x + 21, H - 40); ctx.lineTo(x, H - 15); ctx.closePath(); ctx.fill();
        }
      } else text(ctx, H, distance, W / 2, 25, 32, '#fff');
    });
  },
  speedLimit(mph) {
    return drawCanvas(128, 160, (ctx, W, H) => {
      ctx.fillStyle = '#f7f7f7'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#0d0d0d'; ctx.lineWidth = 4; rrect(ctx, 5, 5, W - 10, H - 10, 8); ctx.stroke();
      text(ctx, H, 'SPEED', W / 2, H - 40, 25, '#0d0d0d');
      text(ctx, H, 'LIMIT', W / 2, H - 67, 25, '#0d0d0d');
      text(ctx, H, `${mph}`, W / 2, 20, 65, '#0d0d0d');
    });
  },
  mileMarker(n) {
    return drawCanvas(64, 128, (ctx, W, H) => {
      ctx.fillStyle = GREEN; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeRect(4, 4, W - 8, H - 8);
      text(ctx, H, 'MILE', W / 2, H - 35, 15, '#fff');
      text(ctx, H, `${n}`, W / 2, 25, n >= 100 ? 25 : 35, '#fff');
    });
  },
  plate() {
    return drawCanvas(128, 64, (ctx, W, H) => {
      ctx.fillStyle = '#f2f2f2'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgb(26,51,128)'; ctx.fillRect(0, 0, W, 13);
      const chars = 'ABCDEFGHJKLMNPRSTUVWXYZ';
      let s = '';
      for (let i = 0; i < 7; i++) s += i === 3 ? '-' : i < 3 ? chars[(Math.random() * chars.length) | 0] : String((Math.random() * 10) | 0);
      text(ctx, H, s, W / 2, 11, 32, 'rgb(26,38,102)');
    });
  },
  doorDecal() {
    return drawCanvas(256, 80, (ctx, W, H) => {
      ctx.fillStyle = '#f2f2f2'; ctx.fillRect(0, 0, W, H);
      const cx = 35, cy = H / 2;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * 2 * Math.PI - Math.PI / 2, r = i % 2 === 0 ? 26 : 11;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fillStyle = 'rgb(204,158,38)'; ctx.fill();
      text(ctx, H, 'HIGHWAY', 155, 44, 27, 'rgb(13,26,77)');
      text(ctx, H, 'PATROL', 155, 15, 27, 'rgb(13,26,77)');
    });
  },
};

// ---------- cache ----------

export const TexCache = {};
export function preloadTextures(renderer) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const o = { aniso };
  Object.assign(TexCache, {
    road: pbrTex(roadTex(), { aniso: Math.min(16, renderer.capabilities.getMaxAnisotropy()) }),
    gravel: pbrTex(gravelTex(), o), grass: pbrTex(grassTex(0.35), o), concrete: pbrTex(concreteTex(), o),
    bark: pbrTex(barkTex(), o), leaves: pbrTex(leavesTex(), o), steel: pbrTex(steelTex(), o),
    trailer: pbrTex(trailerTex(), o), tire: pbrTex(tireTex(), o), rim: pbrTex(rimTex(), { repeat: false, aniso }), dash: pbrTex(dashTex(), o),
    pool: tex(poolCanvas(), { repeat: false }), beam: tex(beamCanvas(), { repeat: false }),
    ring: tex(ringCanvas(), { repeat: false }), scorch: tex(scorchCanvas(), { repeat: false }),
    puff: tex(puffCanvas(), { repeat: false }), dot: tex(dotCanvas(), { repeat: false }),
  });
  TexCache.skies = {};
}
export function skyTexture(tod) {
  if (!TexCache.skies[tod]) {
    const t = tex(skyCanvas(tod), { repeat: false, aniso: 1 });
    t.mapping = THREE.EquirectangularReflectionMapping; t.flipY = true;
    t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    TexCache.skies[tod] = t;
  }
  return TexCache.skies[tod];
}
