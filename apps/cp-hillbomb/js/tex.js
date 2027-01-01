// Procedural PBR textures (ported from Textures.swift / Skins.swift). Everything is generated at load.
import * as THREE from 'three';
import { smoothstep, mixf, clampf, fbm, perlin, tperlin, tfbm, cell, RNG } from './util.js';

export const TexCfg = { aniso: 4 };

function dataTex(data, W, H, srgb, repeat = true) {
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = TexCfg.aniso;
  t.needsUpdate = true;
  return t;
}

const S = { r: 0.5, g: 0.5, b: 0.5, h: 0, rough: 0.8, metal: 0, er: 0, eg: 0, eb: 0 };
function reset(t) { t.r = t.g = t.b = 0.5; t.h = 0; t.rough = 0.8; t.metal = 0; t.er = t.eg = t.eb = 0; }
const b255 = v => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255) | 0);

/**
 * Generates albedo / normal / roughness+metal (G,B) / emission maps from one height field.
 * f(px, py, t) fills the sample t. Row py of the data is v = py/H (same orientation SceneKit used: v=0 at row 0).
 */
export function makePBR(W, H, opt, f) { return drain(pbrGen(W, H, opt, f)); }
export function drain(g) { let r = g.next(); while (!r.done) r = g.next(); return r.value; }
export function* pbrGen(W, H, opt, f) {
  const { bump = 1, metal = false, emission = false, repeat = true } = opt || {};
  const N = W * H;
  const hgt = new Float32Array(N);
  const alb = new Uint8Array(N * 4), rm = new Uint8Array(N * 4), nor = new Uint8Array(N * 4);
  const em = emission ? new Uint8Array(N * 4) : null;
  const t = S;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      reset(t);
      f(x, y, t);
      const i = y * W + x, o = i * 4;
      alb[o] = b255(t.r); alb[o + 1] = b255(t.g); alb[o + 2] = b255(t.b); alb[o + 3] = 255;
      rm[o] = 255; rm[o + 1] = b255(clampf(t.rough, 0.02, 1)); rm[o + 2] = b255(t.metal); rm[o + 3] = 255;
      if (em) { em[o] = b255(t.er); em[o + 1] = b255(t.eg); em[o + 2] = b255(t.eb); em[o + 3] = 255; }
      hgt[i] = t.h;
    }
    if ((y & 7) === 7) yield;
  }
  for (let y = 0; y < H; y++) {
    const yu = ((y + H - 1) % H) * W, yd = ((y + 1) % H) * W, yr = y * W;
    for (let x = 0; x < W; x++) {
      const xl = hgt[yr + (x + W - 1) % W], xr = hgt[yr + (x + 1) % W];
      let nx = -(xr - xl) * bump, ny = -(hgt[yd + x] - hgt[yu + x]) * bump, nz = 1;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const o = (yr + x) * 4;
      nor[o] = b255(nx * l * 0.5 + 0.5); nor[o + 1] = b255(ny * l * 0.5 + 0.5); nor[o + 2] = b255(nz * l * 0.5 + 0.5); nor[o + 3] = 255;
    }
  }
  return {
    map: dataTex(alb, W, H, true, repeat),
    normalMap: dataTex(nor, W, H, false, repeat),
    rmMap: dataTex(rm, W, H, false, repeat),
    emissiveMap: em ? dataTex(em, W, H, true, repeat) : null,
    hasMetal: metal,
  };
}

export function pbrMaterial(p, opt = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: p.map, normalMap: p.normalMap, roughnessMap: p.rmMap, roughness: 1,
    metalnessMap: p.hasMetal ? p.rmMap : null, metalness: p.hasMetal ? 1 : 0,
  });
  if (opt.normalScale != null) m.normalScale.set(opt.normalScale, opt.normalScale);
  if (p.emissiveMap) { m.emissiveMap = p.emissiveMap; m.emissive = new THREE.Color(1, 1, 1); m.emissiveIntensity = opt.emissiveIntensity ?? 1; }
  return m;
}

function pixelImage(W, H, f, repeat = true) {
  const d = new Uint8Array(W * H * 4);
  const c = [0, 0, 0, 0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    f(x, y, c);
    const o = (y * W + x) * 4;
    d[o] = b255(c[0]); d[o + 1] = b255(c[1]); d[o + 2] = b255(c[2]); d[o + 3] = b255(c[3]);
  }
  return dataTex(d, W, H, true, repeat);
}

const setA = (t, r, g, b) => { t.r = r; t.g = g; t.b = b; };

// ---------------------------------------------------------------- street surfaces

export function road() {
  const W = 512, H = 440;
  const mPerPx = 14 / W;
  const lanes = [-5.25, -1.75, 1.75, 5.25];
  return makePBR(W, H, { bump: 2.5 }, (px, py, t) => {
    const u = px / W, v = py / H;
    const x = (u - 0.5) * 14, z = v * 12;
    const big = tfbm(u, v, 3, 4, 11);
    const fine = tfbm(u, v, 32, 3, 12);
    const grain = cell(px, py, 3);
    let base = 0.105 + big * 0.02 + fine * 0.018 + (grain - 0.5) * 0.035;
    const stone = cell(px >> 1, py >> 1, 9);
    if (stone > 0.93) base += 0.07 * (stone - 0.93) / 0.07;
    let rough = 0.82 + fine * 0.08;
    for (const lane of lanes) for (const side of [-0.8, 0.8]) {
      const d = Math.abs(x - lane - side);
      const wp = Math.exp(-d * d * 3);
      base -= wp * 0.018; rough -= wp * 0.12;
    }
    const cr = tfbm(u, v, 6, 3, 21);
    const snake = smoothstep(0.018, 0.0, Math.abs(cr)) * smoothstep(0.1, 0.4, tfbm(u, v, 4, 2, 22));
    base = mixf(base, 0.045, snake * 0.85);
    rough = mixf(rough, 0.45, snake);
    let hgt = fine * 0.3 + (grain - 0.5) * 0.25 + snake * 0.25;
    const hc = tfbm(u, v, 12, 3, 23);
    const crack = smoothstep(0.012, 0.0, Math.abs(hc)) * smoothstep(0.2, 0.5, tfbm(u, v, 5, 2, 24));
    base -= crack * 0.05; hgt -= crack * 0.8;
    const oil = smoothstep(0.35, 0.7, tfbm(u, v, 8, 3, 25));
    for (const lane of lanes) base -= oil * Math.exp(-((x - lane) ** 2) * 1.5) * 0.035;
    let paint = 0, pr = 0.85, pg = 0.85, pb = 0.82;
    const wear = smoothstep(-0.25, 0.35, tfbm(u, v, 24, 3, 31) + 0.15);
    const lw = 0.1;
    if (Math.abs(Math.abs(x) - 0.1) < lw / 2 + mPerPx * 0.5) { paint = 1; pr = 0.95; pg = 0.72; pb = 0.12; }
    if (Math.abs(Math.abs(x) - 3.5) < 0.06 + mPerPx * 0.3 && (z % 12) < 3) paint = 1;
    if (Math.abs(Math.abs(x) - 6.85) < 0.075 + mPerPx * 0.3) paint = 1;
    if (paint > 0) {
      const p = paint * (0.35 + 0.65 * wear);
      const k = 0.85 + grain * 0.15;
      setA(t, mixf(base, pr * k, p), mixf(base, pg * k, p), mixf(base, pb * k, p));
      rough = mixf(rough, 0.55, p);
      hgt += p * 0.4;
    } else setA(t, base, base * 0.99, base * 0.98);
    t.rough = rough; t.h = hgt;
  });
}

export function asphalt() {
  const W = 384;
  return makePBR(W, W, { bump: 2.5 }, (px, py, t) => {
    const u = px / W, v = py / W;
    const big = tfbm(u, v, 3, 4, 41);
    const fine = tfbm(u, v, 24, 3, 42);
    const grain = cell(px, py, 5);
    let base = 0.11 + big * 0.025 + fine * 0.018 + (grain - 0.5) * 0.035;
    const stone = cell(px >> 1, py >> 1, 19);
    if (stone > 0.93) base += 0.07 * (stone - 0.93) / 0.07;
    const patch = (u > 0.2 && u < 0.45 && v > 0.55 && v < 0.8) ? 1 : 0;
    base = mixf(base, 0.08 + fine * 0.01, patch);
    const cr = tfbm(u, v, 5, 3, 43);
    const snake = smoothstep(0.02, 0.0, Math.abs(cr)) * smoothstep(0.1, 0.4, tfbm(u, v, 3, 2, 44));
    base = mixf(base, 0.045, snake * 0.85);
    setA(t, base, base * 0.99, base * 0.98);
    t.rough = 0.85 + fine * 0.06 - snake * 0.3 - patch * 0.05;
    t.h = fine * 0.3 + (grain - 0.5) * 0.25 + snake * 0.2 + patch * 0.15;
  });
}

export function crosswalk() {
  const W = 512, H = 128;
  const map = pixelImage(W, H, (px, py, c) => {
    const x = px / W * 12, y = py / H * 3;
    const bar = (x % 1.2) < 0.6 ? 1 : 0;
    const edge = (y > 0.15 && y < 2.85) ? 1 : 0;
    const wear = smoothstep(-0.3, 0.3, fbm(x * 3, y * 3, 4, 51) + 0.2);
    const scuff = smoothstep(0.1, 0.5, fbm(x * 0.8, y * 6, 3, 52));
    c[0] = 0.9; c[1] = 0.9; c[2] = 0.87; c[3] = bar * edge * wear * (1 - scuff * 0.4) * 0.92;
  }, false);
  return decalMat(map);
}
export function stopLine() {
  const map = pixelImage(256, 16, (px, py, c) => {
    const wear = smoothstep(-0.3, 0.3, fbm(px * 0.1, py * 0.4, 3, 53) + 0.25);
    c[0] = 0.9; c[1] = 0.9; c[2] = 0.87; c[3] = 0.9 * wear;
  });
  return decalMat(map);
}
function decalMat(map) {
  return new THREE.MeshStandardMaterial({ map, roughness: 0.6, metalness: 0, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

export function sidewalk() {
  const W = 256;
  return makePBR(W, W, { bump: 4 }, (px, py, t) => {
    const u = px / W, v = py / W;
    const x = u * 3, z = v * 3;
    const tone = cell((x / 1.5) | 0, (z / 1.5) | 0, 61) * 0.06;
    const n = tfbm(u, v, 8, 4, 62);
    const broom = tperlin(u * 4, v * 128, 4, 63) * 0.5;
    let base = 0.52 + tone + n * 0.05 + broom * 0.02;
    const jx = Math.min(x % 1.5, 1.5 - x % 1.5), jz = Math.min(z % 1.5, 1.5 - z % 1.5);
    const joint = smoothstep(0.03, 0.008, Math.min(jx, jz));
    base -= joint * 0.2;
    const gum = cell((px / 2) | 0, (py / 2) | 0, 64) > 0.996 ? 1 : 0;
    const stain = smoothstep(0.3, 0.7, tfbm(u, v, 4, 3, 65));
    base = base * (1 - stain * 0.18) - gum * 0.2;
    setA(t, base, base * 0.98, base * 0.95);
    t.rough = 0.9;
    t.h = n * 0.2 + broom * 0.15 - joint * 0.7;
  });
}
export function curb() {
  const W = 128;
  return makePBR(W, W, { bump: 2 }, (px, py, t) => {
    const u = px / W, v = py / W;
    const n = tfbm(u, v, 6, 4, 71);
    const chip = smoothstep(0.35, 0.6, tfbm(u, v, 16, 2, 72));
    const base = 0.62 + n * 0.06 - chip * 0.12;
    setA(t, base, base * 0.98, base * 0.95);
    t.rough = 0.85; t.h = n * 0.3 - chip * 0.4;
  });
}
export function roof() {
  const W = 128;
  return makePBR(W, W, { bump: 3 }, (px, py, t) => {
    const u = px / W, v = py / W;
    const g = cell(px, py, 81), n = tfbm(u, v, 4, 3, 82);
    const b = 0.2 + n * 0.05 + (g - 0.5) * 0.12;
    setA(t, b, b * 0.97, b * 0.93); t.rough = 0.95; t.h = g * 0.5;
  });
}
export function leaves() {
  const W = 128;
  return makePBR(W, W, { bump: 4 }, (px, py, t) => {
    const u = px / W, v = py / W;
    const clump = tfbm(u, v, 8, 4, 91), leaf = tfbm(u, v, 32, 2, 92);
    const lit = clampf(0.5 + clump * 1.3 + leaf * 0.4, 0, 1);
    const k = 0.9 + cell(px, py, 93) * 0.2;
    setA(t, mixf(0.03, 0.22, lit) * k, mixf(0.06, 0.34, lit) * k, mixf(0.02, 0.1, lit) * k);
    t.rough = 0.75; t.h = lit;
  });
}
export function bark() {
  const W = 64;
  return makePBR(W, W, { bump: 4 }, (px, py, t) => {
    const u = px / W, v = py / W;
    const ridge = tperlin(u * 10, v * 2, 10, 95) * 0.5 + tfbm(u, v, 8, 3, 96) * 0.5;
    const b = 0.16 + ridge * 0.08;
    setA(t, b, b * 0.85, b * 0.7); t.rough = 0.9; t.h = ridge;
  });
}
export function plywood() {
  return makePBR(128, 128, { bump: 2 }, (px, py, t) => {
    const u = px / 128, v = py / 128;
    const grain = tperlin(u * 3, v * 40, 3, 97) * 0.5 + tfbm(u, v, 4, 3, 98) * 0.5;
    const k = 0.85 + grain * 0.25;
    setA(t, 0.72 * k, 0.56 * k, 0.36 * k); t.rough = 0.8; t.h = grain;
  });
}
export function coinFace() {
  const W = 128;
  return makePBR(W, W, { bump: 5, metal: true, repeat: false }, (px, py, t) => {
    const x = (px + 0.5) / W * 2 - 1, y = (py + 0.5) / W * 2 - 1;
    const r = Math.sqrt(x * x + y * y), a = Math.atan2(y, x);
    const star = 0.45 + 0.2 * Math.cos(5 * a);
    let h = 0.2;
    if (r > 0.86) h = 1;
    if (r < star * 0.9) h = 0.8;
    if (r > 0.8 && r < 0.86) h = 0.05;
    h += r > 0.93 ? 0.3 * Math.sin(a * 80) : 0;
    t.h = h;
    const k = 0.9 + h * 0.1;
    setA(t, 1.0 * k, 0.78 * k, 0.3 * k);
    t.rough = 0.22 + (1 - h) * 0.1; t.metal = 1;
  });
}
export function stripe() {
  return pixelImage(64, 16, (x, _y, c) => {
    const s = ((x / 8) | 0) % 2 === 0;
    if (s) { c[0] = 0.95; c[1] = 0.4; c[2] = 0.05; } else { c[0] = 0.95; c[1] = 0.95; c[2] = 0.93; }
    c[3] = 1;
  });
}

// ---------------------------------------------------------------- facades

function glass(t, wx, wy, id, tr = 0.3, tg = 0.36, tb = 0.42) {
  const refl = 0.55 + 0.45 * (1 - wy);
  setA(t, tr * refl, tg * refl, tb * refl);
  t.metal = 0.85; t.rough = 0.06; t.h = -0.6;
  if (id > 0.72) {
    const cover = id > 0.86 ? 1 : smoothstep(0.02, 0, Math.abs(wx - 0.5) - (id - 0.72) * 3.2);
    if (cover > 0.5) {
      const fold = (0.85 + 0.15 * Math.sin(wx * 60)) * 0.7;
      setA(t, 0.78 * fold, 0.72 * fold, 0.6 * fold);
      t.metal = 0.25; t.rough = 0.35;
    }
  } else if (id < 0.1) {
    setA(t, 0.95, 0.72, 0.45);
    t.metal = 0.2; t.rough = 0.25;
    t.er = 0.55; t.eg = 0.35; t.eb = 0.15;
  }
}

/** Returns { material, tileW, tileH, style, trim:[r,g,b] } */
export function facade(style, base, seed) {
  const [br, bg, bb] = base;
  let p, tileW, tileH, trim;
  if (style === 'victorian') {
    const W = 256, H = 299; tileW = 6; tileH = 7;
    const tc = 0.9, tc3 = 0.86;
    trim = [0.9, 0.9, 0.86];
    p = makePBR(W, H, { bump: 3, metal: true, emission: true }, (px, py, t) => {
      const x = px / W * 6, y = py / H * 7;
      const bx = x % 3, fy = y % 3.5;
      const bay = (x / 3) | 0, floor = (y / 3.5) | 0;
      const board = ((y * 100) % 18) / 18;
      const n = fbm(x * 4, y * 4, 3, seed);
      const k = (0.92 + n * 0.06) * (board > 0.88 ? 0.72 : 1);
      setA(t, br * k, bg * k, bb * k);
      t.h = board * 0.4; t.rough = 0.6;
      if (fy < 0.28) { setA(t, tc * 0.95, tc * 0.95, tc3 * 0.95); t.h = 1; t.rough = 0.5; }
      if (fy > 0.28 && fy < 0.36) { setA(t, tc * 0.55, tc * 0.55, tc3 * 0.55); t.h = 0.6; }
      for (const cx of [0.95, 2.05]) {
        const wx = (bx - (cx - 0.38)) / 0.76, wy = (fy - 0.75) / 2.1;
        const fx = (bx - (cx - 0.52)) / 1.04, fyy = (fy - 0.6) / 2.45;
        if (fx > 0 && fx < 1 && fyy > 0 && fyy < 1) {
          const kk = 0.9 + n * 0.05;
          setA(t, tc * kk, tc * kk, tc3 * kk); t.h = 0.9; t.rough = 0.5; t.metal = 0;
          if (fyy < 0.08) { setA(t, tc * 0.75, tc * 0.75, tc3 * 0.75); t.h = 1.2; }
        }
        if (wx > 0 && wx < 1 && wy > 0 && wy < 1) {
          const id = cell(bay * 2 + (cx > 1.5 ? 1 : 0), floor, seed);
          glass(t, wx, wy, id);
          if (Math.abs(wy - 0.5) < 0.02) { setA(t, tc * 0.8, tc * 0.8, tc3 * 0.8); t.metal = 0; t.rough = 0.5; t.h = 0.5; t.er = t.eg = t.eb = 0; }
        }
      }
    });
  } else if (style === 'brick') {
    const W = 256, H = 299; tileW = 6; tileH = 7;
    trim = [0.72, 0.68, 0.6];
    p = makePBR(W, H, { bump: 2.5, metal: true, emission: true }, (px, py, t) => {
      const x = px / W * 6, y = py / H * 7;
      const bx = x % 3, fy = y % 3.5;
      const bay = (x / 3) | 0, floor = (y / 3.5) | 0;
      const course = (y / 0.075) | 0;
      const off = course % 2 === 0 ? 0 : 0.11;
      const bxI = ((x + off) / 0.22) | 0;
      const inX = (x + off) % 0.22, inY = y % 0.075;
      const mortar = inX < 0.02 || inY < 0.016;
      const bc = cell(bxI, course, seed);
      const n = fbm(x * 6, y * 6, 3, seed + 3);
      if (mortar) { const k = 0.9 + n * 0.1; setA(t, 0.55 * k, 0.52 * k, 0.48 * k); t.h = 0; t.rough = 0.95; }
      else { const k = 0.75 + bc * 0.35 + n * 0.08; setA(t, br * k, bg * k, bb * k); t.h = 0.5 + n * 0.1; t.rough = 0.85; }
      const wx = (bx - 0.85) / 1.3, wy = (fy - 0.9) / 1.9;
      if (bx > 0.75 && bx < 2.25 && fy > 0.62 && fy < 0.9) { const k = 0.95 + n * 0.1; setA(t, 0.72 * k, 0.68 * k, 0.6 * k); t.h = 0.8; t.rough = 0.8; }
      if (bx > 0.78 && bx < 2.22 && fy > 2.8 && fy < 2.92) { setA(t, 0.72, 0.68, 0.6); t.h = 0.9; t.rough = 0.8; }
      if (wx > -0.04 && wx < 1.04 && wy > -0.03 && wy < 1.03) {
        setA(t, 0.88, 0.87, 0.84); t.h = 0.3; t.rough = 0.45;
        if (wx > 0 && wx < 1 && wy > 0 && wy < 1) {
          glass(t, wx, wy, cell(bay, floor, seed + 9));
          if (Math.abs(wy - 0.5) < 0.025 || Math.abs(wx - 0.5) < 0.018) { setA(t, 0.85, 0.84, 0.8); t.metal = 0; t.rough = 0.45; t.h = 0.1; t.er = t.eg = t.eb = 0; }
        }
      }
    });
  } else if (style === 'stucco') {
    const W = 256, H = 220; tileW = 7; tileH = 6;
    trim = [br * 0.85, bg * 0.85, bb * 0.85];
    p = makePBR(W, H, { bump: 2, metal: true, emission: true }, (px, py, t) => {
      const x = px / W * 7, y = py / H * 6;
      const bx = x % 3.5, fy = y % 3;
      const bay = (x / 3.5) | 0, floor = (y / 3) | 0;
      const n = fbm(x * 3, y * 3, 5, seed);
      const streak = smoothstep(0.2, 0.8, fbm(x * 2, y * 0.3, 3, seed + 5)) * 0.1;
      const k = 0.94 + n * 0.08 - streak;
      setA(t, br * k, bg * k, bb * k); t.h = n * 0.3; t.rough = 0.9;
      const wx = (bx - 0.55) / 2.4, wy = (fy - 0.75) / 1.6;
      if (wx > -0.02 && wx < 1.02 && wy > -0.03 && wy < 1.03) {
        setA(t, 0.2, 0.2, 0.21); t.metal = 0.7; t.rough = 0.4; t.h = 0.1;
        if (wx > 0 && wx < 1 && wy > 0 && wy < 1) {
          glass(t, wx, wy, cell(bay, floor, seed + 7), 0.32, 0.36, 0.38);
          if (Math.abs(wx - 0.5) < 0.015) { setA(t, 0.2, 0.2, 0.21); t.metal = 0.7; t.rough = 0.4; t.h = 0; t.er = t.eg = t.eb = 0; }
        }
      }
      if (fy > 2.36 && fy < 2.45 && bx > 0.45 && bx < 3.05) { setA(t, br * 0.8, bg * 0.8, bb * 0.8); t.h = 0.6; }
    });
  } else if (style === 'office') {
    const W = 256, H = 162; tileW = 6; tileH = 3.8;
    trim = [br * 0.8, bg * 0.8, bb * 0.8];
    p = makePBR(W, H, { bump: 2, metal: true, emission: true }, (px, py, t) => {
      const x = px / W * 6, y = py / H * 3.8;
      const n = fbm(x * 3, y * 3, 4, seed);
      const k = 0.9 + n * 0.08;
      setA(t, br * k, bg * k, bb * k); t.rough = 0.8; t.h = 0.6 + n * 0.1;
      if (x % 3 < 0.03) { t.r *= 0.7; t.g *= 0.7; t.b *= 0.7; t.h = 0.2; }
      if (y > 1.1 && y < 3.1) {
        const mx = x % 1.5;
        if (mx < 0.07) { setA(t, 0.25, 0.26, 0.27); t.metal = 0.8; t.rough = 0.35; t.h = 0.2; }
        else glass(t, mx / 1.5, (y - 1.1) / 2, cell((x / 1.5) | 0, 0, seed + 3), 0.28, 0.33, 0.36);
      }
    });
  } else {
    const W = 128, H = 162; tileW = 3; tileH = 3.8;
    trim = [0.5, 0.52, 0.55];
    p = makePBR(W, H, { bump: 2, metal: true, emission: true }, (px, py, t) => {
      const x = px / W * 3, y = py / H * 3.8;
      const mx = x % 1.5;
      if (mx < 0.06 || y < 0.06) { setA(t, 0.6, 0.62, 0.64); t.metal = 1; t.rough = 0.3; t.h = 0.5; }
      else if (y > 3.0) { setA(t, br * 0.5, bg * 0.5, bb * 0.5); t.metal = 0.9; t.rough = 0.2; t.h = 0.2; }
      else {
        const wob = fbm(x * 0.7, y * 0.3, 2, seed) * 0.05;
        const k = 0.85 + wob;
        setA(t, br * k, bg * k, bb * k); t.metal = 0.95; t.rough = 0.04 + Math.abs(wob); t.h = 0;
        if (cell((x / 1.5) | 0, 0, seed) < 0.12) { t.er = 0.25; t.eg = 0.22; t.eb = 0.15; }
      }
    });
  }
  return { material: pbrMaterial(p), tileW, tileH, style, trim };
}

// ---------------------------------------------------------------- sky

/** World-space direction towards the sun (golden hour, right of the street, a little ahead). */
export const sunDir = (() => { const v = [0.72, 0.42, -0.55]; const l = Math.hypot(...v); return v.map(x => x / l); })();

const toLin = c => Math.pow(Math.max(0, c), 2.2);

/** HDR equirect sky in three.js's equirect layout (half-float, linear). */
export function sky() {
  const W = 1024, H = 512;
  const data = new Uint16Array(W * H * 4);
  const toH = THREE.DataUtils.toHalfFloat;
  const [sx, sy, sz] = sunDir;
  for (let r = 0; r < H; r++) {
    const v = (r + 0.5) / H;
    const lat = (v - 0.5) * Math.PI;
    const cl = Math.cos(lat), dy = Math.sin(lat);
    for (let c = 0; c < W; c++) {
      const u = (c + 0.5) / W;
      const lon = (u - 0.5) * 2 * Math.PI;
      const dx = cl * Math.cos(lon), dz = cl * Math.sin(lon);
      const cosSun = dx * sx + dy * sy + dz * sz;
      const up = Math.max(0, dy);
      const k = Math.pow(up, 0.45);
      let cr = mixf(0.9, 0.16, k), cg = mixf(0.86, 0.34, k), cb = mixf(0.8, 0.72, k);
      const sg = Math.pow(Math.max(0, cosSun), 6) * 0.55 * (1 - up * 0.6);
      cr = mixf(cr, 1.0, sg); cg = mixf(cg, 0.74, sg); cb = mixf(cb, 0.48, sg);
      const halo = Math.pow(Math.max(0, cosSun), 180) * 0.6;
      cr += halo; cg += halo * 0.85; cb += halo * 0.6;
      let boost = 0;
      if (cosSun > 0.9994) { cr = 1; cg = 0.98; cb = 0.9; boost = 30; }
      else if (cosSun > 0.998) boost = 3 * (cosSun - 0.998) / 0.0014;
      if (dy > 0) {
        const cx = dx / (dy + 0.15), cz = dz / (dy + 0.15);
        const n = fbm(cx * 1.2, cz * 1.2, 5, 5);
        const cover = smoothstep(0.08, 0.42, n) * smoothstep(0.0, 0.08, dy) * (1 - smoothstep(0.35, 0.8, dy));
        const lt = clampf(0.5 + cosSun * 0.6, 0, 1);
        const a = cover * 0.85;
        cr = mixf(cr, mixf(0.62, 1.0, lt), a); cg = mixf(cg, mixf(0.6, 0.9, lt), a); cb = mixf(cb, mixf(0.64, 0.8, lt), a);
      } else {
        const hz = smoothstep(0, 0.25, -dy);
        cr = mixf(0.9 * 0.95, 0.8, hz); cg = mixf(0.86 * 0.95, 0.81, hz); cb = mixf(0.8 * 0.95, 0.83, hz);
      }
      const o = (r * W + c) * 4;
      const m = 1 + boost;
      data[o] = toH(toLin(cr) * m); data[o + 1] = toH(toLin(cg) * m); data[o + 2] = toH(toLin(cb) * m); data[o + 3] = toH(1);
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export function softDot(size = 32, hardness = 0) {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x + 0.5) / size * 2 - 1, dy = (y + 0.5) / size * 2 - 1;
    let a = clampf(1 - Math.sqrt(dx * dx + dy * dy), 0, 1);
    a = Math.pow(a, 1.6 - hardness);
    const o = (y * size + x) * 4;
    d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = (a * 255) | 0;
  }
  const t = new THREE.DataTexture(d, size, size);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- ball skins

export const skins = [
  { name: 'Bowling Ball', price: 0, heavy: 1.35, bounce: 0.08, blurb: '16 lb of reactive resin' },
  { name: 'Basketball', price: 100, heavy: 0.7, bounce: 0.45, blurb: 'Pebbled leather, deep channels' },
  { name: 'Soccer Ball', price: 200, heavy: 0.6, bounce: 0.4, blurb: '32 stitched panels' },
  { name: 'Tennis Ball', price: 300, heavy: 0.45, bounce: 0.55, blurb: 'Optic yellow felt' },
  { name: 'Golf Ball', price: 450, heavy: 0.8, bounce: 0.5, blurb: '336 dimples' },
  { name: 'Baseball', price: 600, heavy: 0.85, bounce: 0.25, blurb: '108 double stitches' },
  { name: 'Eight Ball', price: 800, heavy: 1.1, bounce: 0.15, blurb: 'Phenolic resin, table polish' },
  { name: 'Beach Ball', price: 1000, heavy: 0.3, bounce: 0.6, blurb: 'Six vinyl gores' },
  { name: 'Watermelon', price: 1300, heavy: 1.2, bounce: 0.05, blurb: 'Seedless, probably' },
  { name: "Cat's-Eye Marble", price: 1700, heavy: 1.0, bounce: 0.2, blurb: 'Hand-pulled glass' },
  { name: 'Chrome', price: 2200, heavy: 1.3, bounce: 0.15, blurb: 'Mirror-polished steel' },
  { name: 'The Moon', price: 3000, heavy: 1.4, bounce: 0.1, blurb: 'Mare Imbrium included' },
  { name: 'Planet Earth', price: 4000, heavy: 1.5, bounce: 0.1, blurb: 'Please roll carefully' },
  { name: 'Disco Ball', price: 5500, heavy: 1.0, bounce: 0.1, blurb: 'Hundreds of little mirrors' },
  { name: 'Lava Rock', price: 7500, heavy: 1.5, bounce: 0.05, blurb: 'Still cooling' },
  { name: 'Eyeball', price: 10000, heavy: 0.6, bounce: 0.3, blurb: 'It sees the hill' },
  { name: 'Solid Gold', price: 15000, heavy: 1.6, bounce: 0.05, blurb: '24 karat, zero regrets' },
];

function n3(x, y, z, f, oct = 4, seed = 1) {
  return (fbm(x * f, y * f, oct, seed) + fbm(y * f + 17, z * f, oct, seed + 5) + fbm(z * f + 31, x * f, oct, seed + 9)) / 3;
}
const norm3 = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const dot3 = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
const acos1 = c => Math.acos(c > 1 ? 1 : c < -1 ? -1 : c);

let seamPts = null, icoVerts = null, dodVerts = null, fibPts = null;
function initSkinTables() {
  if (seamPts) return;
  seamPts = [];
  for (let i = 0; i < 400; i++) {
    const t = i / 400 * 2 * Math.PI, a = 0.75, b = 0.25;
    seamPts.push(norm3(a * Math.cos(t) + b * Math.cos(3 * t), a * Math.sin(t) - b * Math.sin(3 * t), 2 * Math.sqrt(a * b) * Math.sin(2 * t)));
  }
  const phi = (1 + Math.sqrt(5)) / 2;
  icoVerts = []; dodVerts = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    icoVerts.push(norm3(0, a, b * phi), norm3(a, b * phi, 0), norm3(b * phi, 0, a));
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) dodVerts.push(norm3(a, b, c));
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    dodVerts.push(norm3(0, a / phi, b * phi), norm3(a / phi, b * phi, 0), norm3(b * phi, 0, a / phi));
  }
  fibPts = [];
  for (let i = 0; i < 336; i++) {
    const y = 1 - (i + 0.5) / 336 * 2, r = Math.sqrt(1 - y * y), th = i * 2.39996;
    fibPts.push([Math.cos(th) * r, y, Math.sin(th) * r]);
  }
}
function seam(x, y, z) {
  let best = -2, bi = 0;
  for (let i = 0; i < seamPts.length; i++) { const p = seamPts[i]; const c = p[0] * x + p[1] * y + p[2] * z; if (c > best) { best = c; bi = i; } }
  return [acos1(best), bi];
}

/** Equirect sampler matching three.js SphereGeometry UVs: calls gen(dx,dy,dz,px,py,t). */
function sphereMaps(W, H, opt, gen) {
  return pbrGen(W, H, { ...opt, metal: true, repeat: true }, (px, py, t) => {
    const u = (px + 0.5) / W, v = (py + 0.5) / H;
    const phi = u * 2 * Math.PI, theta = (1 - v) * Math.PI;
    const st = Math.sin(theta);
    gen(-Math.cos(phi) * st, Math.cos(theta), Math.sin(phi) * st, px, py, t);
  });
}

const skinCache = new Map();
let cloudMat = null;

export function skinMaterial(i) {
  if (skinCache.has(i)) return skinCache.get(i);
  return drain(skinBuild(i));
}
/** Time-sliced skin generation: each next() does a few rows. */
export function* skinBuild(i) {
  if (skinCache.has(i)) return skinCache.get(i);
  initSkinTables();
  const W = 512, H = 256;
  let bump = 3, emissive = false, normalI = 1;
  let gen;
  switch (i) {
    case 0: {
      const holes = [norm3(0.12, 0.2, 1), norm3(-0.12, 0.2, 1), norm3(0, -0.2, 1)];
      gen = (x, y, z, px, py, t) => {
        const w = n3(x, y, z, 2.2, 5, 7);
        const swirl = Math.sin(x * 3 + w * 9) * 0.5 + 0.5;
        const s2 = swirl * swirl;
        const k = 0.75 + n3(x, y, z, 9, 4, 8) * 0.5;
        let r = mixf(0.02, 0.45, s2) * k, g = mixf(0.04, 0.1, s2) * k, b = mixf(0.3, 0.55, s2) * k;
        const hl = smoothstep(0.7, 0.95, swirl) * 0.4;
        setA(t, mixf(r, 0.6, hl), mixf(g, 0.65, hl), mixf(b, 0.95, hl));
        t.rough = 0.12;
        for (let k2 = 0; k2 < 3; k2++) {
          const a = acos1(dot3(holes[k2], x, y, z));
          const rr = k2 === 2 ? 0.075 : 0.062;
          if (a < rr) { setA(t, 0.01, 0.01, 0.01); t.h = -1; t.rough = 0.9; }
          else if (a < rr + 0.012) t.h = -0.5 * (1 - (a - rr) / 0.012);
        }
      };
      break;
    }
    case 1:
      bump = 5;
      gen = (x, y, z, px, py, t) => {
        const pebble = cell(px >> 1, py >> 1, 11);
        const k = 0.85 + pebble * 0.2 + n3(x, y, z, 5, 4, 12) * 0.1;
        setA(t, 0.8 * k, 0.3 * k, 0.07 * k); t.h = pebble * 0.5; t.rough = 0.72;
        const w = 0.022;
        const s = Math.min(Math.abs(y), Math.abs(x), Math.abs(Math.abs(z) - (0.62 + 0.3 * x * x)));
        if (s < w) { setA(t, 0.03, 0.02, 0.02); t.h = -1 * (1 - s / w); t.rough = 0.6; }
      };
      break;
    case 2:
      bump = 4;
      gen = (x, y, z, px, py, t) => {
        let b1 = -2, b2 = -2, pent = false;
        for (const v of icoVerts) { const c = dot3(v, x, y, z) * 0.985; if (c > b1) { b2 = b1; b1 = c; pent = true; } else if (c > b2) b2 = c; }
        for (const v of dodVerts) { const c = dot3(v, x, y, z); if (c > b1) { b2 = b1; b1 = c; pent = false; } else if (c > b2) b2 = c; }
        const edge = b1 - b2;
        const grain = cell(px, py, 13);
        if (pent) setA(t, 0.03, 0.03, 0.035); else { const k = 0.95 + grain * 0.05; setA(t, 0.9 * k, 0.9 * k, 0.88 * k); }
        t.rough = 0.45; t.h = Math.sqrt(Math.min(1, edge * 18));
        if (edge < 0.015) { t.r *= 0.5; t.g *= 0.5; t.b *= 0.5; t.rough = 0.7; }
      };
      break;
    case 3:
      bump = 3; normalI = 0.8;
      gen = (x, y, z, px, py, t) => {
        const fuzz = cell(px, py, 14);
        const k = 0.85 + fuzz * 0.2 + n3(x, y, z, 6, 4, 15) * 0.1;
        setA(t, 0.75 * k, 0.85 * k, 0.12 * k); t.rough = 0.98; t.h = fuzz;
        const s = seam(x, y, z)[0];
        if (s < 0.04) { const kk = 0.9 + fuzz * 0.1; setA(t, 0.95 * kk, 0.95 * kk, 0.9 * kk); t.h = -0.5; t.rough = 0.7; }
      };
      break;
    case 4:
      bump = 6;
      gen = (x, y, z, px, py, t) => {
        let best = -2;
        for (const p of fibPts) { const c = p[0] * x + p[1] * y + p[2] * z; if (c > best) best = c; }
        const a = acos1(best), r = 0.105;
        t.h = a < r ? -(1 - (a / r) * (a / r)) : 0;
        setA(t, 0.93, 0.93, 0.92); t.rough = 0.3;
      };
      break;
    case 5:
      bump = 4;
      gen = (x, y, z, px, py, t) => {
        const leather = n3(x, y, z, 14, 3, 16);
        const k = 0.92 + leather * 0.1;
        setA(t, 0.92 * k, 0.9 * k, 0.84 * k); t.rough = 0.6; t.h = leather * 0.3;
        const [s, idx] = seam(x, y, z);
        if (s < 0.015) { t.h = -0.8; t.r *= 0.8; t.g *= 0.8; t.b *= 0.8; }
        if (s > 0.02 && s < 0.07) {
          const ph = (idx % 4) / 4;
          const stitch = Math.abs(ph - (s - 0.02) / 0.05 * 0.5);
          if (stitch < 0.12) { setA(t, 0.75, 0.08, 0.06); t.h = 0.8; t.rough = 0.5; }
        }
      };
      break;
    case 6:
      gen = (x, y, z, px, py, t) => {
        setA(t, 0.015, 0.015, 0.018); t.rough = 0.08;
        const a = acos1(z);
        if (a < 0.42) {
          setA(t, 0.93, 0.92, 0.88);
          const xx = x / 0.42, yy = y / 0.42;
          const r1 = Math.sqrt(xx * xx + (yy - 0.28) ** 2), r2 = Math.sqrt(xx * xx + (yy + 0.3) ** 2);
          if (Math.abs(r1 - 0.2) < 0.075 || Math.abs(r2 - 0.25) < 0.08) setA(t, 0.02, 0.02, 0.02);
        }
      };
      break;
    case 7: {
      const cols = [[0.85, 0.08, 0.06], [0.98, 0.8, 0.05], [0.1, 0.35, 0.85], [0.95, 0.95, 0.93], [0.1, 0.62, 0.25], [0.98, 0.45, 0.05]];
      gen = (x, y, z, px, py, t) => {
        const lon = Math.atan2(x, z) + Math.PI;
        const seg = ((lon / (2 * Math.PI) * 6) | 0) % 6;
        const c = Math.abs(y) > 0.93 ? [0.95, 0.95, 0.93] : cols[seg];
        setA(t, c[0], c[1], c[2]);
        const edge = Math.abs((lon / (2 * Math.PI) * 6) % 1 - 0.5);
        t.h = edge > 0.485 ? -0.6 : 0; t.rough = 0.35;
      };
      break;
    }
    case 8:
      gen = (x, y, z, px, py, t) => {
        const lon = Math.atan2(x, z);
        const wob = n3(x, y, z, 3, 4, 17) * 1.2;
        const stripe = Math.sin(lon * 8 + wob * 3 + y * 1.5);
        const dark = smoothstep(-0.1, 0.3, stripe + n3(x, y, z, 12, 4, 18) * 0.5);
        const nn = n3(x, y, z, 20, 4, 19);
        const k = 0.9 + nn * 0.15;
        setA(t, mixf(0.45, 0.05, dark) * k, mixf(0.62, 0.2, dark) * k, mixf(0.25, 0.06, dark) * k);
        t.rough = 0.35; t.h = nn * 0.3;
        if (y > 0.97) setA(t, 0.45, 0.4, 0.2);
      };
      break;
    case 9:
      gen = (x, y, z, px, py, t) => {
        const tw = y * 2.2;
        const band = Math.abs(x * Math.cos(tw) + z * Math.sin(tw));
        const k = 0.7 + 0.6 * Math.max(0, y + 0.3);
        setA(t, 0.04 * k, 0.12 * k, 0.18 * k); t.metal = 0.5; t.rough = 0.02;
        if (band < 0.16) { const q = band / 0.16; setA(t, mixf(0.95, 1, q), mixf(0.35, 0.85, q), mixf(0.05, 0.2, q)); t.metal = 0.1; t.rough = 0.1; }
      };
      break;
    case 10:
      gen = (x, y, z, px, py, t) => {
        const smudge = smoothstep(0.2, 0.6, n3(x, y, z, 6, 4, 20));
        setA(t, 0.82, 0.83, 0.85); t.metal = 1; t.rough = 0.02 + smudge * 0.1;
      };
      break;
    case 11: {
      bump = 5;
      const rr = new RNG(21);
      const craters = [];
      for (let k = 0; k < 90; k++) craters.push([norm3(rr.range(-1, 1), rr.range(-1, 1), rr.range(-1, 1)), Math.pow(rr.float(), 2.5) * 0.35 + 0.025]);
      gen = (x, y, z, px, py, t) => {
        const mare = smoothstep(0.0, 0.2, n3(x, y, z, 1.6, 4, 22));
        const fine = n3(x, y, z, 18, 3, 23);
        let b = mixf(0.62, 0.3, mare) + fine * 0.08, h = fine * 0.2;
        for (const [c, r] of craters) {
          const a = acos1(dot3(c, x, y, z));
          if (a < r * 1.35) {
            const k = a / r;
            if (k < 1) { h -= (1 - k * k) * 0.8 * Math.min(1, r * 8); b *= 0.88; } else { h += (1.35 - k) * 1.5 * Math.min(1, r * 8); b *= 1.08; }
          }
        }
        setA(t, b, b * 0.98, b * 0.95); t.h = h; t.rough = 0.95;
      };
      break;
    }
    case 12:
      gen = (x, y, z, px, py, t) => {
        const land = n3(x, y, z, 1.8, 6, 24) + 0.04;
        const lat = Math.abs(y);
        if (lat > 0.9) { setA(t, 0.92, 0.94, 0.96); t.rough = 0.6; }
        else if (land > 0.06) {
          const dry = smoothstep(0.1, 0.35, n3(x, y, z, 3.5, 4, 25) + (0.5 - Math.abs(lat - 0.3)) * 0.3);
          let r = mixf(0.12, 0.62, dry), g = mixf(0.3, 0.5, dry), b = mixf(0.08, 0.3, dry);
          if (land > 0.3) { const q = smoothstep(0.3, 0.45, land); r = mixf(r, 0.45, q); g = mixf(g, 0.42, q); b = mixf(b, 0.38, q); }
          setA(t, r, g, b); t.rough = 0.85; t.h = land;
        } else {
          const depth = smoothstep(0.06, -0.2, land);
          setA(t, mixf(0.05, 0.01, depth), mixf(0.3, 0.06, depth), mixf(0.45, 0.2, depth)); t.rough = 0.12; t.h = 0;
        }
      };
      break;
    case 13:
      bump = 8;
      gen = (x, y, z, px, py, t) => {
        const lat = Math.asin(clampf(y, -1, 1)), lon = Math.atan2(x, z);
        const rows = 28;
        const ri = Math.floor((lat + Math.PI / 2) / Math.PI * rows);
        const fy = (lat + Math.PI / 2) / Math.PI * rows - ri;
        const ringLen = Math.max(1, Math.floor(Math.cos((ri + 0.5) / rows * Math.PI - Math.PI / 2) * rows * 2));
        const fx = (lon + Math.PI) / (2 * Math.PI) * ringLen;
        const ci = Math.floor(fx), fxx = fx - ci;
        const id = cell(ri, ci, 26);
        const grout = fy < 0.1 || fxx < 0.08;
        if (grout) setA(t, 0.08, 0.08, 0.08); else { const k = 0.85 + id * 0.15; setA(t, 0.9 * k, 0.9 * k, 0.92 * k); }
        t.metal = grout ? 0.2 : 1; t.rough = grout ? 0.8 : 0.02 + id * 0.06; t.h = grout ? 0 : 1;
      };
      break;
    case 14:
      emissive = true; bump = 5;
      gen = (x, y, z, px, py, t) => {
        const r = n3(x, y, z, 4, 5, 27);
        const crack = smoothstep(0.035, 0.0, Math.abs(r)) * (0.6 + 0.4 * n3(x, y, z, 9, 4, 28));
        const rough = n3(x, y, z, 16, 3, 29);
        const k = 0.8 + rough * 0.6;
        setA(t, 0.07 * k, 0.06 * k, 0.06 * k); t.h = rough * 0.6 - crack; t.rough = 0.9;
        if (crack > 0.05) {
          setA(t, mixf(t.r, 1, crack), mixf(t.g, 0.4, crack), mixf(t.b, 0.05, crack));
          t.er = crack; t.eg = 0.35 * crack; t.eb = 0.05 * crack;
        }
      };
      break;
    case 15:
      gen = (x, y, z, px, py, t) => {
        const a = acos1(z);
        setA(t, 0.93, 0.9, 0.86); t.rough = 0.15;
        const vein = smoothstep(0.02, 0.0, Math.abs(n3(x, y, z, 5, 4, 30))) * smoothstep(0.8, 2.4, a) * 0.8;
        setA(t, mixf(t.r, 0.7, vein), mixf(t.g, 0.08, vein), mixf(t.b, 0.06, vein));
        if (a < 0.42) {
          const ang = Math.atan2(y, x);
          const fib = 0.8 + 0.2 * Math.sin(ang * 60 + n3(x, y, z, 8, 4, 31) * 6);
          const q = a / 0.42;
          setA(t, mixf(0.1, 0.35, q) * fib, mixf(0.35, 0.6, q) * fib, mixf(0.55, 0.45, q) * fib);
          if (a > 0.39) { t.r *= 0.3; t.g *= 0.3; t.b *= 0.3; }
          t.h = -0.2;
        }
        if (a < 0.16) setA(t, 0.01, 0.01, 0.01);
        if (a < 0.05 && x > 0.02) setA(t, 0.9, 0.9, 0.9);
      };
      break;
    default:
      bump = 2;
      gen = (x, y, z, px, py, t) => {
        const ham = n3(x, y, z, 22, 2, 32);
        setA(t, 1.0, 0.76, 0.33); t.metal = 1; t.rough = 0.12 + ham * 0.05; t.h = ham;
      };
  }
  const p = yield* sphereMaps(W, H, { bump, emission: emissive }, gen);
  if (skinCache.has(i)) return skinCache.get(i);
  for (const tx of [p.map, p.normalMap, p.rmMap, p.emissiveMap]) if (tx) tx.wrapT = THREE.ClampToEdgeWrapping;
  const m = pbrMaterial(p, { normalScale: normalI, emissiveIntensity: emissive ? 3 : 1 });
  skinCache.set(i, m);
  return m;
}
export function skinReady(i) { return skinCache.has(i); }

export function cloudMaterial() {
  if (cloudMat) return cloudMat;
  const W = 512, H = 256;
  const d = new Uint8Array(W * H * 4);
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const u = (px + 0.5) / W, v = (py + 0.5) / H;
    const phi = u * 2 * Math.PI, theta = (1 - v) * Math.PI, st = Math.sin(theta);
    const x = -Math.cos(phi) * st, y = Math.cos(theta), z = Math.sin(phi) * st;
    const c = smoothstep(0.02, 0.3, n3(x, y, z, 3.2, 5, 404) + 0.05 * Math.sin(y * 12));
    const o = (py * W + px) * 4;
    d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = (c * 0.85 * 255) | 0;
  }
  const t = dataTex(d, W, H, true, true);
  t.wrapT = THREE.ClampToEdgeWrapping;
  cloudMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, metalness: 0, transparent: true, depthWrite: false });
  return cloudMat;
}
