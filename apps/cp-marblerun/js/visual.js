// Marble Run Simulator — everything you see: procedural textures, the room and table, piece meshes, marbles.
import * as THREE from '../vendor/three.module.js';
import { RG, HW, BODY, W, GX, GZ, STEP, MR, JN, JTOP, FUNNEL, CUP, XYLO_BARS, add, sub, mul, norm, cross, dot, lerp } from './geom.js';

// ---------------------------------------------------------------- noise + canvas textures
function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, o = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); a *= 0.5; f *= 2.03; } return s; }
const mix = (a, b, t) => a + (b - a) * t;

// wood grain running along u (x). light/dark are [r,g,b] 0-255
function woodCanvas(w, h, light, dark, o = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  const rough = new Uint8ClampedArray(w * h);
  const rings = o.rings ?? 9, warp = o.warp ?? 2.2, streak = o.streak ?? 0.12, seed = o.seed ?? 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h;
    const n = fbm(u * 3 + seed, v * 6 + seed * 3, 4);
    let ring = v * rings + n * warp + Math.sin(u * 6.283 * 1.0 + seed) * 0.15;
    ring = ring - Math.floor(ring);
    let t = Math.pow(Math.abs(Math.sin(ring * Math.PI)), o.sharp ?? 4) * 0.8 + fbm(u * 2 + 9, v * 2, 3) * 0.25;
    const fine = vnoise(u * 900 + seed * 7, v * 40) * streak;            // pores / fibres
    t = Math.min(1, t * 0.75 + fine + fbm(u * 40, v * 3, 2) * 0.12);
    const k = (y * w + x) * 4;
    d[k] = mix(light[0], dark[0], t); d[k + 1] = mix(light[1], dark[1], t); d[k + 2] = mix(light[2], dark[2], t); d[k + 3] = 255;
    rough[y * w + x] = 150 + t * 80;
  }
  g.putImageData(img, 0, 0);
  const rc = document.createElement('canvas'); rc.width = w; rc.height = h;
  const rg = rc.getContext('2d'), ri = rg.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { ri.data[i * 4] = ri.data[i * 4 + 1] = ri.data[i * 4 + 2] = rough[i]; ri.data[i * 4 + 3] = 255; }
  rg.putImageData(ri, 0, 0);
  return [cv, rc];
}
function tex(cv, srgb = true, rep = [1, 1]) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function planksCanvas() {
  const w = 1024, h = 1024, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  const rows = 8;
  for (let r = 0; r < rows; r++) {
    const [c] = woodCanvas(512, 128, [176, 128, 84], [118, 78, 46], { rings: 4, warp: 3, seed: r * 3.1 });
    let x = -((r * 397) % 600);
    while (x < w) { const L = 520 + ((r * 131 + x) % 300); g.drawImage(c, 0, 0, 512, 128, x, r * h / rows, L, h / rows); g.fillStyle = 'rgba(40,24,12,.55)'; g.fillRect(x, r * h / rows, 3, h / rows); x += L; }
    g.fillStyle = 'rgba(40,24,12,.6)'; g.fillRect(0, r * h / rows, w, 3);
  }
  return cv;
}
function plasterCanvas() {
  const s = 512, cv = document.createElement('canvas'); cv.width = cv.height = s;
  const g = cv.getContext('2d'), img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const n = fbm(x / 40, y / 40, 4) * 0.6 + vnoise(x / 3, y / 3) * 0.15; const k = (y * s + x) * 4; img.data[k] = 222 + n * 24; img.data[k + 1] = 212 + n * 22; img.data[k + 2] = 196 + n * 20; img.data[k + 3] = 255; }
  g.putImageData(img, 0, 0);
  return cv;
}
function checkerCanvas() {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 40; const g = cv.getContext('2d');
  for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4'; g.fillRect(x * 8, y * 8, 8, 8); }
  return cv;
}

// ---------------------------------------------------------------- materials
export function makeMaterials(renderer) {
  const [wc, wr] = woodCanvas(1024, 512, [236, 208, 164], [212, 172, 122], { rings: 13, warp: 1.1, seed: 2, streak: 0.16 });
  const woodMap = tex(wc), woodRough = tex(wr, false);
  const [tc] = woodCanvas(2048, 1024, [126, 80, 50], [101, 62, 38], { rings: 26, warp: 1.4, seed: 5, streak: 0.3 });
  const tableMap = tex(tc, true, [1, 1]);
  const pl = tex(planksCanvas(), true, [6, 6]);
  const wall = tex(plasterCanvas(), true, [6, 3]);
  const lacquer = (hex, rough = 0.32) => new THREE.MeshPhysicalMaterial({ color: hex, map: woodMap, roughness: rough, clearcoat: 0.7, clearcoatRoughness: 0.25, metalness: 0 });
  const M = {
    wood: new THREE.MeshPhysicalMaterial({ map: woodMap, roughnessMap: woodRough, roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5, color: 0xffffff }),
    woodDark: new THREE.MeshStandardMaterial({ map: woodMap, color: 0xc49a6c, roughness: 0.62 }),
    red: lacquer(0xd8463a), blue: lacquer(0x3f7fd6), green: lacquer(0x4aa35a), yellow: lacquer(0xf0bf3e), purple: lacquer(0x8a5bc9),
    acrylic: new THREE.MeshPhysicalMaterial({ color: 0xeef6ff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.6, specularIntensity: 1 }),
    acrylicEdge: new THREE.MeshPhysicalMaterial({ color: 0xdfefff, roughness: 0.1, transparent: true, opacity: 0.5, depthWrite: false, envMapIntensity: 1.5 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc89a45, metalness: 1, roughness: 0.3 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xd6d9de, metalness: 1, roughness: 0.18 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x3a3d44, metalness: 0.8, roughness: 0.35 }),
    plastic: new THREE.MeshPhysicalMaterial({ color: 0xf2c14a, roughness: 0.38, clearcoat: 0.4 }),
    plasticDark: new THREE.MeshStandardMaterial({ color: 0x2b2e35, roughness: 0.5 }),
    table: new THREE.MeshPhysicalMaterial({ map: tableMap, roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.35 }),
    tableEdge: new THREE.MeshStandardMaterial({ map: tableMap, roughness: 0.5, color: 0xdddddd }),
    floor: new THREE.MeshStandardMaterial({ map: pl, roughness: 0.55, metalness: 0 }),
    wall: new THREE.MeshStandardMaterial({ map: wall, roughness: 0.95 }),
    trim: new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.6 }),
    flag: new THREE.MeshStandardMaterial({ map: tex(checkerCanvas()), side: THREE.DoubleSide, roughness: 0.8 }),
    bars: ['#e8463c', '#f08a2c', '#f2c933', '#6cc04a', '#2fb5a0', '#3b8ee0', '#5d63d8', '#9a56c8', '#d94f9b'].map(c => new THREE.MeshStandardMaterial({ color: c, metalness: 0.65, roughness: 0.28 })),
    ghostOk: new THREE.MeshStandardMaterial({ color: 0x6fe08a, transparent: true, opacity: 0.45, depthWrite: false, roughness: 0.5, emissive: 0x1d6a30, emissiveIntensity: 0.35 }),
    ghostBad: new THREE.MeshStandardMaterial({ color: 0xff5a4e, transparent: true, opacity: 0.45, depthWrite: false, roughness: 0.5, emissive: 0x7a1a14, emissiveIntensity: 0.4 }),
    hover: new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.22, depthWrite: false }),
  };
  for (const k of ['acrylic', 'ghostOk', 'ghostBad']) if (k === 'acrylic') M[k].onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
      float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.5);
      gl_FragColor.a = clamp(gl_FragColor.a + fres * 0.55, 0.0, 0.85);`);
  };
  M.woodMap = woodMap;
  return M;
}
export const PIECE_COLOR = { start: 'red', drop: 'blue', lift: 'yellow', funnel: 'green', switch: 'blue', loop: 'red', jump: 'yellow', finish: 'wood' };

// ---------------------------------------------------------------- geometry builder (one buffer per material)
class GB {
  constructor() { this.p = []; this.n = []; this.uv = []; }
  // triangle with explicit normals; flips winding to agree with the normal
  tri(a, b, c, na, nb, nc, ua, ub, uc) {
    const gn = cross(sub(b, a), sub(c, a));
    if (dot(gn, add(add(na, nb), nc)) < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; [ub, uc] = [uc, ub]; }
    this.p.push(...a, ...b, ...c); this.n.push(...na, ...nb, ...nc); this.uv.push(...(ua || [0, 0]), ...(ub || [0, 0]), ...(uc || [0, 0]));
  }
  quad(a, b, c, d, na, nb, nc, nd, ua, ub, uc, ud) { this.tri(a, b, c, na, nb, nc, ua, ub, uc); this.tri(b, d, c, nb, nd, nc, ub, ud, uc); }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
  get empty() { return !this.p.length; }
}

// cross-section of the wooden track, as polylines in (lateral, up) with their normals
const BEV = 0.08, OUT = 1.5;
function arcPts(cx, cy, r, a0, a1, n) { const o = []; for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; o.push([[cx + r * Math.sin(a), cy - r * Math.cos(a)], [-Math.sin(a), Math.cos(a)]]); } return o; }
const WOOD_PROFILE = [
  [[[-OUT, HW - BEV], [-1, 0]], [[-OUT, -BODY], [-1, 0]]],
  [[[-OUT, -BODY], [0, -1]], [[OUT, -BODY], [0, -1]]],
  [[[OUT, -BODY], [1, 0]], [[OUT, HW - BEV], [1, 0]]],
  [[[OUT, HW - BEV], [0.7, 0.7]], [[OUT - BEV, HW], [0.7, 0.7]]],
  [[[OUT - BEV, HW], [0, 1]], [[RG + BEV, HW], [0, 1]]],
  [[[RG + BEV, HW], [-0.7, 0.7]], [[RG, HW - BEV], [-0.7, 0.7]]],
  [[[RG, HW - BEV], [-1, 0]], [[RG, RG], [-1, 0]]],
  arcPts(0, RG, RG, 90, -90, 18),
  [[[-RG, RG], [1, 0]], [[-RG, HW - BEV], [1, 0]]],
  [[[-RG, HW - BEV], [0.7, 0.7]], [[-RG - BEV, HW], [0.7, 0.7]]],
  [[[-RG - BEV, HW], [0, 1]], [[-OUT + BEV, HW], [0, 1]]],
  [[[-OUT + BEV, HW], [-0.7, 0.7]], [[-OUT, HW - BEV], [-0.7, 0.7]]],
];
const RAIL_PROFILE = side => [                    // xylophone side rails
  [[[side * RG, 0.55], [-side, 0]], [[side * RG, HW], [-side, 0]]],
  [[[side * RG, HW], [0, 1]], [[side * OUT, HW], [0, 1]]],
  [[[side * OUT, HW], [side, 0]], [[side * OUT, 0.55], [side, 0]]],
  [[[side * OUT, 0.55], [0, -1]], [[side * RG, 0.55], [0, -1]]],
];

function sweep(gb, path, fr, segOk, profile, uScale = 1 / 9, skip = null) {
  const P = path.pts;
  let vacc = 0;
  for (const poly of profile) {
    const v0 = vacc;
    const vs = [0]; for (let k = 1; k < poly.length; k++) vs.push(vs[k - 1] + Math.hypot(poly[k][0][0] - poly[k - 1][0][0], poly[k][0][1] - poly[k - 1][0][1]));
    vacc += vs[vs.length - 1];
    for (let i = 0; i < P.length - 1; i++) {
      if (!segOk(path.seg[i])) continue;
      for (let k = 0; k < poly.length - 1; k++) {
        const V = (j, kk) => { const [[x, y]] = poly[kk]; return add(add(P[j], mul(fr.N[j], x)), mul(fr.B[j], y)); };
        if (skip && skip(mul(add(add(V(i, k), V(i, k + 1)), add(V(i + 1, k), V(i + 1, k + 1))), 0.25))) continue;
        const Nn = (j, kk) => { const [, [nx, ny]] = poly[kk]; return norm(add(mul(fr.N[j], nx), mul(fr.B[j], ny))); };
        const U = (j, kk) => [fr.S[j] * uScale, (v0 + vs[kk]) * uScale];
        gb.quad(V(i, k), V(i, k + 1), V(i + 1, k), V(i + 1, k + 1), Nn(i, k), Nn(i, k + 1), Nn(i + 1, k), Nn(i + 1, k + 1), U(i, k), U(i, k + 1), U(i + 1, k), U(i + 1, k + 1));
      }
    }
  }
}
// end caps where a stretch of wooden track starts/stops (not at ports, where the next piece continues it)
function cap(gb, path, fr, i, dirSign) {
  const p = path.pts[i], b = fr.B[i], nn = fr.N[i], t = mul(fr.T[i], dirSign);
  const shape = new THREE.Shape();
  const outline = [[-OUT, -BODY], [OUT, -BODY], [OUT, HW], [RG, HW], [RG, RG]];
  for (let a = 90; a >= -90; a -= 10) { const r = a * Math.PI / 180; outline.push([RG * Math.sin(r), RG - RG * Math.cos(r)]); }
  outline.push([-RG, RG], [-RG, HW], [-OUT, HW]);
  outline.forEach(([x, y], k) => k ? shape.lineTo(x, y) : shape.moveTo(x, y));
  const pts = shape.getPoints(), tris = THREE.ShapeUtils.triangulateShape(pts, []);
  const W3 = q => add(add(p, mul(nn, q.x)), mul(b, q.y));
  for (const [a0, a1, a2] of tris) gb.tri(W3(pts[a0]), W3(pts[a1]), W3(pts[a2]), t, t, t, [pts[a0].x / 9, pts[a0].y / 9], [pts[a1].x / 9, pts[a1].y / 9], [pts[a2].x / 9, pts[a2].y / 9]);
}
function tube(gb, path, fr, rOut = RG + 0.12) {
  const P = path.pts, n = 28;
  for (let i = 0; i < P.length - 1; i++) {
    if (path.seg[i] !== 'tube') continue;
    for (let k = 0; k < n; k++) {
      const pt = (j, kk) => { const a = kk / n * Math.PI * 2, c = add(P[j], mul(fr.B[j], RG)); const d = add(mul(fr.N[j], Math.cos(a)), mul(fr.B[j], Math.sin(a))); return [add(c, mul(d, rOut)), d]; };
      const [a, na] = pt(i, k), [b, nb] = pt(i, k + 1), [c, nc] = pt(i + 1, k), [d, nd] = pt(i + 1, k + 1);
      gb.quad(a, b, c, d, na, nb, nc, nd);
    }
  }
}
function ringAt(gb, path, fr, i, r0, r1, w) {               // a collar round the tube
  const p = path.pts[i], c = add(p, mul(fr.B[i], RG)), t = fr.T[i], n = 28;
  for (let k = 0; k < n; k++) {
    const d = kk => { const a = kk / n * Math.PI * 2; return add(mul(fr.N[i], Math.cos(a)), mul(fr.B[i], Math.sin(a))); };
    const d0 = d(k), d1 = d(k + 1);
    const o = s => add(c, mul(t, s));
    gb.quad(add(o(-w), mul(d0, r1)), add(o(-w), mul(d1, r1)), add(o(w), mul(d0, r1)), add(o(w), mul(d1, r1)), d0, d1, d0, d1);
    gb.quad(add(o(-w), mul(d0, r0)), add(o(-w), mul(d1, r0)), add(o(-w), mul(d0, r1)), add(o(-w), mul(d1, r1)), mul(t, -1), mul(t, -1), mul(t, -1), mul(t, -1));
    gb.quad(add(o(w), mul(d0, r0)), add(o(w), mul(d1, r0)), add(o(w), mul(d0, r1)), add(o(w), mul(d1, r1)), t, t, t, t);
  }
}
function box(gb, cx, cy, cz, sx, sy, sz, uvs = 1 / 9) {
  const h = [sx / 2, sy / 2, sz / 2];
  const F = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
  for (const [n, u, v] of F) {
    const c = [cx + n[0] * h[0], cy + n[1] * h[1], cz + n[2] * h[2]];
    const hu = Math.abs(u[0] * h[0] + u[1] * h[1] + u[2] * h[2]), hv = Math.abs(v[0] * h[0] + v[1] * h[1] + v[2] * h[2]);
    const P = (a, b) => add(c, add(mul(u, a * hu), mul(v, b * hv)));
    gb.quad(P(-1, -1), P(1, -1), P(-1, 1), P(1, 1), n, n, n, n, [-hu * uvs, -hv * uvs], [hu * uvs, -hv * uvs], [-hu * uvs, hv * uvs], [hu * uvs, hv * uvs]);
  }
}
function cylinder(gb, x, y0, y1, z, r, n = 16, caps = true) {
  for (let k = 0; k < n; k++) {
    const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, d0 = [Math.cos(a0), 0, Math.sin(a0)], d1 = [Math.cos(a1), 0, Math.sin(a1)];
    gb.quad([x + d0[0] * r, y0, z + d0[2] * r], [x + d1[0] * r, y0, z + d1[2] * r], [x + d0[0] * r, y1, z + d0[2] * r], [x + d1[0] * r, y1, z + d1[2] * r], d0, d1, d0, d1, [k / n * 2, y0 / 9], [(k + 1) / n * 2, y0 / 9], [k / n * 2, y1 / 9], [(k + 1) / n * 2, y1 / 9]);
    if (caps) gb.tri([x, y1, z], [x + d0[0] * r, y1, z + d0[2] * r], [x + d1[0] * r, y1, z + d1[2] * r], [0, 1, 0], [0, 1, 0], [0, 1, 0], [0.5, 0.5], [0.5 + d0[0] * r / 9, 0.5 + d0[2] * r / 9], [0.5 + d1[0] * r / 9, 0.5 + d1[2] * r / 9]);
  }
}
// a surface of revolution from a 2D outline [[r, y], …] (with normals computed from the outline)
function lathe(gb, cx, cz, prof, n = 48, skip = null) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
    const dr = r1 - r0, dy = y1 - y0, L = Math.hypot(dr, dy) || 1, nr = -dy / L, ny = dr / L;   // outline normal: faces the axis on the way out and up, away from it on the way back
    for (let k = 0; k < n; k++) {
      const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      if (skip && skip([cx + (r0 + r1) / 2 * Math.cos((a0 + a1) / 2), (y0 + y1) / 2, cz + (r0 + r1) / 2 * Math.sin((a0 + a1) / 2)])) continue;
      gb.quad([cx + r0 * c0, y0, cz + r0 * s0], [cx + r0 * c1, y0, cz + r0 * s1], [cx + r1 * c0, y1, cz + r1 * s0], [cx + r1 * c1, y1, cz + r1 * s1],
        [nr * c0, ny, nr * s0], [nr * c1, ny, nr * s1], [nr * c0, ny, nr * s0], [nr * c1, ny, nr * s1], [k / n * 4, r0 / 6], [(k + 1) / n * 4, r0 / 6], [k / n * 4, r1 / 6], [(k + 1) / n * 4, r1 / 6]);
    }
  }
}

// ---------------------------------------------------------------- one piece
// Built in the piece's local frame; the returned group carries the placement transform.
export function pieceGroup(inst, M, ghostMat = null) {
  const loc = inst.loc, type = inst.p.type, def = inst.def;
  const bodyMat = M[PIECE_COLOR[type]] || M.wood;
  const parts = new Map();
  const gb = key => { if (!parts.has(key)) parts.set(key, new GB()); return parts.get(key); };
  const ports = new Set(loc.ports.map(q => Math.round(q.x * 10) + ',' + Math.round(q.z * 10)));
  const atPort = p => ports.has(Math.round(p[0] * 10) + ',' + Math.round(p[2] * 10));

  if (def.junction) {
    // carved block
    const g = gb('body'), H = loc.field, P = (ix, iz) => [-3 + 6 * ix / (JN - 1), H[iz * JN + ix], -3 + 6 * iz / (JN - 1)];
    const Nrm = (ix, iz) => {
      const hx = H[iz * JN + Math.min(JN - 1, ix + 1)] - H[iz * JN + Math.max(0, ix - 1)], hz = H[Math.min(JN - 1, iz + 1) * JN + ix] - H[Math.max(0, iz - 1) * JN + ix];
      return norm([-hx / (12 / (JN - 1)), 1, -hz / (12 / (JN - 1))]);
    };
    for (let iz = 0; iz < JN - 1; iz++) for (let ix = 0; ix < JN - 1; ix++) {
      const a = P(ix, iz), b = P(ix + 1, iz), c = P(ix, iz + 1), d = P(ix + 1, iz + 1);
      g.quad(a, b, c, d, Nrm(ix, iz), Nrm(ix + 1, iz), Nrm(ix, iz + 1), Nrm(ix + 1, iz + 1), [a[0] / 9, a[2] / 9], [b[0] / 9, b[2] / 9], [c[0] / 9, c[2] / 9], [d[0] / 9, d[2] / 9]);
    }
    const yb = -0.5 - BODY;
    for (const [fix, dir] of [[0, [0, 0, -1]], [JN - 1, [0, 0, 1]]]) for (let i = 0; i < JN - 1; i++) {
      const a = P(i, fix), b = P(i + 1, fix);
      g.quad(a, b, [a[0], yb, a[2]], [b[0], yb, b[2]], dir, dir, dir, dir, [a[0] / 9, a[1] / 9], [b[0] / 9, b[1] / 9], [a[0] / 9, yb / 9], [b[0] / 9, yb / 9]);
    }
    for (const [fix, dir] of [[0, [-1, 0, 0]], [JN - 1, [1, 0, 0]]]) for (let i = 0; i < JN - 1; i++) {
      const a = P(fix, i), b = P(fix, i + 1);
      g.quad(a, b, [a[0], yb, a[2]], [b[0], yb, b[2]], dir, dir, dir, dir, [a[2] / 9, a[1] / 9], [b[2] / 9, b[1] / 9], [a[2] / 9, yb / 9], [b[2] / 9, yb / 9]);
    }
    g.quad([-3, yb, -3], [3, yb, -3], [-3, yb, 3], [3, yb, 3], [0, -1, 0], [0, -1, 0], [0, -1, 0], [0, -1, 0]);
  } else {
    loc.paths.forEach((path, i) => {
      const fr = loc.frames[i], c = (loc.carve || []).includes(i) ? loc.clip : null;
      // the chute stops at the bowl's rim (its far wall would otherwise poke in over the bowl)
      const skip = c ? (q, centre) => Math.hypot(q[0] - c.x, q[2] - c.z) < (centre ? c.r + 1.2 : c.r + 0.2) : null;
      sweep(gb('body'), path, fr, s => s === 'open', WOOD_PROFILE, 1 / 9, skip);
      sweep(gb('body'), path, fr, s => s === 'walls' || s === 'xylo', [...RAIL_PROFILE(-1), ...RAIL_PROFILE(1)]);
      tube(gb('acrylic'), path, fr);
      // caps where wood ends without a neighbour, collars where tubes start/stop
      const n = path.pts.length;
      const cut = k => skip && k >= 0 && k < n - 1 && skip(lerp(path.pts[k], path.pts[k + 1], 0.5), true);
      for (let k = 0; k < n; k++) {
        const segB = path.seg[k - 1], segA = path.seg[k];
        const woodB = (segB === 'open' || segB === 'xylo') && !cut(k - 1), woodA = (segA === 'open' || segA === 'xylo') && !cut(k);
        if (woodA && !woodB && !(k === 0 && atPort(path.pts[0]))) cap(gb('body'), path, fr, k, -1);
        if (woodB && !woodA && !(k === n - 1 && atPort(path.pts[n - 1]))) cap(gb('body'), path, fr, k, 1);
        if ((segB === 'tube') !== (segA === 'tube')) ringAt(gb('edge'), path, fr, k, RG + 0.06, RG + 0.24, 0.12);
      }
    });
  }
  // extras
  for (const e of loc.extras || []) {
    if (e.type === 'board') {
      const yTop = e.top, yBot = -inst.X.oy;                 // stands on the table
      box(gb('wood2'), (e.x0 + e.x1) / 2, (yTop + yBot) / 2, (e.z0 + e.z1) / 2, e.x1 - e.x0, yTop - yBot, e.z1 - e.z0);
    }
    if (e.type === 'plank') box(gb('wood2'), (e.x0 + e.x1) / 2, (e.top + e.y0) / 2, (e.z0 + e.z1) / 2, e.x1 - e.x0, e.top - e.y0, e.z1 - e.z0);
    if (e.type === 'magazine') {
      const g = gb('acrylic'), top = e.y + e.h;
      cylinder(g, e.x, e.y, top, e.z, 1.0, 24, false);
      ringAt(gb('edge'), { pts: [[e.x, top - 1.05, e.z]] }, { B: [[0, 1, 0]], N: [[1, 0, 0]], T: [[0, 1, 0]] }, 0, 0.9, 1.15, 0.15);
      box(gb('body'), e.x - 0.15, 0.1 - 0.6, 0, 2.6, 1.0, 3.0);                       // gate housing
      box(gb('dark'), e.x + 0.95, 1.4, 0, 0.18, 1.2, 2.0);                            // the gate
    }
    if (e.type === 'lift') {
      const top = e.top;
      cylinder(gb('acrylic'), 0, -0.9, top + 1.6, 0, 2.05, 32, false);
      box(gb('body'), 0, -0.9 - 0.5, 0, 5.0, 1.0, 5.0);
      box(gb('plastic'), 0, top + 2.4, 0, 4.6, 1.8, 4.6);                         // motor housing
      cylinder(gb('dark'), 0, top + 3.3, top + 3.6, 0, 1.2, 20);
      // supports at the back corners
      for (const s of [-1, 1]) box(gb('wood2'), -2.35, (top + 1.5 - inst.X.oy) / 2, s * 2.35, 0.7, top + 1.5 + inst.X.oy, 0.7);
    }
    if (e.type === 'bowl') {
      const F = FUNNEL, prof = e.prof, outline = [];
      for (const [r, y] of prof) outline.push([r, y]);
      outline.push([F.R + 0.35, F.rim + 3.0], [F.R + 0.8, F.rim + 3.0], [F.R + 0.8, F.rim - 0.4]);
      for (let i = prof.length - 1; i >= 0; i--) outline.push([prof[i][0] + 0.35, prof[i][1] - 0.38]);
      outline.push([F.hole, prof[0][1] - 0.38], [F.hole, prof[0][1]]);
      lathe(gb('body'), F.cx, F.cz, outline, 96, notch(loc.paths[0], F.rim));
    }
    if (e.type === 'cup') {
      const C = CUP, outline = [...e.prof.map(([r, y]) => [r, y]), [C.R, C.rim + 2.1], [C.R + 0.3, C.rim + 2.1], [C.R + 0.3, C.bottom - 0.3], [0.01, C.bottom - 0.3]];
      lathe(gb('brass'), C.cx, C.cz, outline, 64, notch(loc.paths[0], C.rim));
      cylinder(gb('dark'), C.cx + C.R + 0.6, C.bottom - 0.3, C.rim + 6.5, C.cz - 1.6, 0.09, 8);
      const fl = gb('flag'), x = C.cx + C.R + 0.6, z = C.cz - 1.6, y1 = C.rim + 6.4, y0 = y1 - 2.0;
      fl.quad([x, y0, z], [x, y0, z - 3.0], [x, y1, z], [x, y1, z - 3.0], [1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0], [0, 0], [1, 0], [0, 1], [1, 1]);
    }
    if (e.type === 'spokes') {
      for (let k = 0; k < e.k * 4 + 1; k++) {
        const a = -Math.PI / 2 + k * Math.PI / 2, y = -0.5 - 3 * (k / 4) - BODY - 0.3;
        const g = gb('wood2'), cx = 3 + Math.cos(a) * 1.9, cz = 3 + Math.sin(a) * 1.9;
        const len = 2.6, d = [Math.cos(a), 0, Math.sin(a)];
        // a short radial arm from the post to under the track
        const p0 = [3 + d[0] * 0.6, y, 3 + d[2] * 0.6], p1 = [3 + d[0] * 3.2, y, 3 + d[2] * 3.2];
        armBox(g, p0, p1, 0.5, 0.4);
      }
    }
  }
  for (const r of loc.bars || []) {
    const k = r.bar, g = gb('bar' + k), len = 5.2 - k * 0.3;
    armBox(g, [r.a[0], r.a[1], -len / 2], [r.b[0], r.b[1], len / 2], 0.85, 0.42, true);
    // felt-padded rails under the bars
  }
  if (loc.bars) for (const s of [-1, 1]) armBox(gb('dark'), [-2.0, -0.62, s * 0.95], [8.4, -3.22, s * 0.95], 0.35, 0.3);
  if (loc.bars) armBox(gb('dark'), [-2.0, -0.95, 0], [8.4, -3.55, 0], 2.0, 0.25);          // felt under the bars
  if (loc.beh?.type === 'switch') { /* the blade is a separate, moving mesh */ }

  const grp = new THREE.Group();
  const matOf = k => ghostMat || ({ body: bodyMat, wood2: M.woodDark, acrylic: M.acrylic, edge: M.acrylicEdge, dark: M.darkMetal, plastic: M.plastic, brass: M.brass, flag: M.flag }[k] || (k.startsWith('bar') ? M.bars[+k.slice(3)] : M.wood));
  for (const [k, b] of parts) {
    if (b.empty) continue;
    const mesh = new THREE.Mesh(b.geo(), matOf(k));
    const clear = k === 'acrylic' || k === 'edge';
    mesh.castShadow = !ghostMat && !clear; mesh.receiveShadow = !ghostMat;
    if (clear) mesh.renderOrder = 2;
    mesh.userData.part = k;
    grp.add(mesh);
  }
  // moving parts
  if (loc.beh?.type === 'switch') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(loc.beh.len, 1.5, 0.2), ghostMat || M.red);
    blade.geometry.translate(loc.beh.len / 2 - 0.1, 0.9, 0);
    blade.position.set(...loc.beh.pivot);
    blade.rotation.y = Math.PI - loc.beh.ang * Math.PI / 180;
    blade.castShadow = !ghostMat;
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.9, 14), ghostMat || M.brass);
    hinge.position.set(loc.beh.pivot[0], 0.95, 0);
    grp.add(blade, hinge);
    grp.userData.blade = blade;
  }
  if (loc.beh?.type === 'lift') {
    const top = loc.beh.top, screw = new THREE.Group();
    const g = new GB(), turns = Math.max(1, (top + 1.2) / 3), segs = Math.ceil(turns * 36);
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs, a0 = t0 * turns * Math.PI * 2, a1 = t1 * turns * Math.PI * 2, y0 = -0.6 + t0 * (top + 1.2), y1 = -0.6 + t1 * (top + 1.2);
      const P = (a, y, r) => [Math.cos(a) * r, y, Math.sin(a) * r];
      const n0 = norm([Math.sin(a0) * 0.5, 1, -Math.cos(a0) * 0.5]), n1 = norm([Math.sin(a1) * 0.5, 1, -Math.cos(a1) * 0.5]);
      g.quad(P(a0, y0, 0.35), P(a1, y1, 0.35), P(a0, y0, 1.85), P(a1, y1, 1.85), n0, n1, n0, n1);
      g.quad(P(a0, y0 - 0.12, 0.35), P(a1, y1 - 0.12, 0.35), P(a0, y0 - 0.12, 1.85), P(a1, y1 - 0.12, 1.85), mul(n0, -1), mul(n1, -1), mul(n0, -1), mul(n1, -1));
    }
    const sm = new THREE.Mesh(g.geo(), ghostMat || M.plastic); sm.castShadow = !ghostMat;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, top + 2.4, 12), ghostMat || M.steel);
    shaft.position.y = (top + 2.4) / 2 - 0.8;
    screw.add(sm, shaft);
    grp.add(screw);
    grp.userData.screw = screw;
  }
  if (loc.beh?.type === 'start') grp.userData.magazine = loc.extras.find(e => e.type === 'magazine');
  // placement
  grp.position.set(inst.X.ox, inst.X.oy, inst.X.oz);
  grp.rotation.y = inst.X.angle;
  if (inst.X.m < 0) grp.scale.z = -1;
  return grp;
}
// a gap in a bowl's collar where the chute comes in (the physics carves the same gap)
function notch(path, rim) {
  return q => {
    if (q[1] < rim + 0.05) return false;
    const P = path.pts;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz || 1;
      const t = ((q[0] - a[0]) * dx + (q[2] - a[2]) * dz) / l2;
      if (t < 0 || t > 1.6) continue;
      if (Math.hypot(a[0] + dx * t - q[0], a[2] + dz * t - q[2]) < 1.2) return true;
    }
    return false;
  };
}
function armBox(gb, p0, p1, w, h, round = false) {
  const d = sub(p1, p0), L = Math.hypot(d[0], d[1], d[2]), t = mul(d, 1 / L);
  const side = norm(cross(t, [0, 1, 0])), up = norm(cross(side, t));
  const c = lerp(p0, p1, 0.5);
  const P = (a, b, s) => add(add(add(c, mul(t, a * L / 2)), mul(side, b * w / 2)), mul(up, s * h / 2));
  const faces = [[side, [1, 0, 0]], [mul(side, -1), [-1, 0, 0]], [up, [0, 1, 0]], [mul(up, -1), [0, -1, 0]], [t, [0, 0, 1]], [mul(t, -1), [0, 0, -1]]];
  // quads by axis
  const q = (n, a, b, c2, d2) => gb.quad(a, b, c2, d2, n, n, n, n);
  q(side, P(-1, 1, -1), P(1, 1, -1), P(-1, 1, 1), P(1, 1, 1));
  q(mul(side, -1), P(-1, -1, -1), P(1, -1, -1), P(-1, -1, 1), P(1, -1, 1));
  q(up, P(-1, -1, 1), P(1, -1, 1), P(-1, 1, 1), P(1, 1, 1));
  q(mul(up, -1), P(-1, -1, -1), P(1, -1, -1), P(-1, 1, -1), P(1, 1, -1));
  q(t, P(1, -1, -1), P(1, 1, -1), P(1, -1, 1), P(1, 1, 1));
  q(mul(t, -1), P(-1, -1, -1), P(-1, 1, -1), P(-1, -1, 1), P(-1, 1, 1));
}

// posts and crossbars for the whole layout (world space)
export function supportsMesh(sup, M) {
  const posts = new GB(), bars = new GB();
  for (const p of sup.posts) cylinder(posts, p.x, p.y0, p.y1, p.z, p.r, p.r > 0.6 ? 20 : 12);
  for (const b of sup.bars) armBox(bars, b.a, b.b, 0.7, 0.55);
  for (const k of sup.blocks || []) { const c = Math.cos(k.yaw), s = Math.sin(k.yaw), d = [c, 0, -s]; armBox(bars, [k.x - d[0] * 1.1, (k.y0 + k.y1) / 2, k.z - d[2] * 1.1], [k.x + d[0] * 1.1, (k.y0 + k.y1) / 2, k.z + d[2] * 1.1], 3.0, k.y1 - k.y0); }
  const g = new THREE.Group();
  for (const [gb, mat] of [[posts, M.woodDark], [bars, M.woodDark]]) if (!gb.empty) { const m = new THREE.Mesh(gb.geo(), mat); m.castShadow = m.receiveShadow = true; g.add(m); }
  return g;
}

// ---------------------------------------------------------------- the room
export function buildRoom(scene, M) {
  const room = new THREE.Group();
  const TY = 0;                               // table top
  const top = new THREE.Mesh(new THREE.BoxGeometry(W * GX + 6, 3, W * GZ + 6), [M.tableEdge, M.tableEdge, M.table, M.tableEdge, M.tableEdge, M.tableEdge]);
  top.position.y = TY - 1.5; top.receiveShadow = true; top.castShadow = true;
  room.add(top);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(W * GX - 10, 9, W * GZ - 10), M.tableEdge);
  apron.position.y = -7.5; apron.castShadow = true; room.add(apron);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(6, 73, 6), M.tableEdge);
    leg.position.set(sx * (W * GX / 2 - 6), -3 - 36.5, sz * (W * GZ / 2 - 6)); leg.castShadow = true; room.add(leg);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), M.floor);
  floor.rotation.x = -Math.PI / 2; floor.position.y = -76; floor.receiveShadow = true; room.add(floor);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(260, 190), new THREE.MeshStandardMaterial({ color: 0x6d2f2a, roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.y = -75.8; rug.receiveShadow = true; room.add(rug);
  const wallH = 270;
  for (const [x, z, ry] of [[0, -320, 0], [-320, 0, Math.PI / 2], [320, 0, -Math.PI / 2], [0, 320, Math.PI]]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(640, wallH), M.wall);
    w.position.set(x, -76 + wallH / 2, z); w.rotation.y = ry; w.receiveShadow = true; room.add(w);
    const base = new THREE.Mesh(new THREE.BoxGeometry(640, 12, 2), M.trim);
    base.position.set(x, -70, z); base.rotation.y = ry; base.translateZ(1); room.add(base);
  }
  // a window on the left wall that the sunlight comes through
  const win = new THREE.Mesh(new THREE.PlaneGeometry(150, 120), new THREE.MeshBasicMaterial({ color: 0xfff6e0 }));
  win.position.set(-319, 70, -40); win.rotation.y = Math.PI / 2; room.add(win);
  for (const [w, h, y, z] of [[160, 6, 133, -40], [160, 6, 7, -40], [6, 126, 70, -118], [6, 126, 70, 38], [6, 120, 70, -40], [150, 4, 70, -40]]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(4, h, w === 160 || w === 150 ? w : w), M.trim);
    f.scale.set(1, 1, 1); f.geometry = new THREE.BoxGeometry(4, h, w); f.position.set(-317, y, z); room.add(f);
  }
  scene.add(room);
  // build grid on the table
  const pts = [];
  for (let i = 0; i <= GX; i++) { const x = (i - GX / 2) * W; pts.push(x, 0.03, -GZ / 2 * W, x, 0.03, GZ / 2 * W); }
  for (let j = 0; j <= GZ; j++) { const z = (j - GZ / 2) * W; pts.push(-GX / 2 * W, 0.03, z, GX / 2 * W, 0.03, z); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const grid = new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0xf4d9b0, transparent: true, opacity: 0.16, depthWrite: false }));
  scene.add(grid);
  return { room, grid };
}

// ---------------------------------------------------------------- marbles
export const MARBLE_STYLES = [
  { id: 'cats', name: "Cat's-eye glass" },
  { id: 'clear', name: 'Tinted glass' },
  { id: 'swirl', name: 'Swirl' },
  { id: 'steel', name: 'Steel balls' },
  { id: 'mixed', name: 'Mixed bag' },
];
const VANE_COLORS = [0xe8402e, 0x2d7fe6, 0x2fbf5a, 0xf2c12e, 0xf07a1e, 0x9b4fd6, 0xffffff, 0x22c3d6];
const TINTS = [0x3aa0ff, 0x46d27a, 0xff6a4a, 0xffd04a, 0xb57bff, 0x55e0e0];
export class MarbleFactory {
  constructor(M) {
    this.M = M;
    this.geo = new THREE.SphereGeometry(MR, 40, 28);
    this.vane = (() => {            // a twisted ribbon through the middle: the classic cat's-eye
      const g = new GB(), n = 14, w = 0.42, R0 = 0.5;
      for (let i = 0; i < n; i++) {
        const y0 = -R0 + 2 * R0 * i / n, y1 = -R0 + 2 * R0 * (i + 1) / n, a0 = y0 * 2.2, a1 = y1 * 2.2;
        const r0 = Math.sqrt(Math.max(0.01, R0 * R0 - y0 * y0)) * 0.55, r1 = Math.sqrt(Math.max(0.01, R0 * R0 - y1 * y1)) * 0.55;
        const P = (a, y, r) => [Math.cos(a) * r, y, Math.sin(a) * r];
        const nn = a => [-Math.sin(a), 0, Math.cos(a)];
        g.quad(P(a0, y0, -r0 * w / 0.42), P(a1, y1, -r1 * w / 0.42), P(a0, y0, r0), P(a1, y1, r1), nn(a0), nn(a1), nn(a0), nn(a1));
      }
      return g.geo();
    })();
    this.swirlTex = [];
  }
  styleFor(style, i) {
    if (style === 'mixed') return ['cats', 'clear', 'swirl', 'steel', 'cats'][(i * 7 + 3) % 5];
    return style;
  }
  kindFor(style, i) { return this.styleFor(style, i) === 'steel' ? 'steel' : 'glass'; }
  swirl(i) {
    if (this.swirlTex[i % 6]) return this.swirlTex[i % 6];
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d'), img = g.createImageData(256, 128);
    const c1 = new THREE.Color(VANE_COLORS[i % 8]), c2 = new THREE.Color(VANE_COLORS[(i + 3) % 8]);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
      const u = x / 256, v = y / 128, n = fbm(u * 4 + i, v * 3, 4), s = Math.sin((u * 3 + n * 2.6 + v * 1.4) * Math.PI * 2) * 0.5 + 0.5;
      const t = Math.pow(s, 2.2), k = (y * 256 + x) * 4, base = 0.94;
      img.data[k] = (mix(base, c1.r, t) * (1 - n * 0.2) + c2.r * Math.pow(1 - s, 8) * 0.8) * 255; img.data[k + 1] = (mix(base, c1.g, t) * (1 - n * 0.2) + c2.g * Math.pow(1 - s, 8) * 0.8) * 255; img.data[k + 2] = (mix(base, c1.b, t) * (1 - n * 0.2) + c2.b * Math.pow(1 - s, 8) * 0.8) * 255; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const t = tex(cv); t.wrapT = THREE.ClampToEdgeWrapping;
    return (this.swirlTex[i % 6] = t);
  }
  make(style, i) {
    const s = this.styleFor(style, i), grp = new THREE.Group();
    let m;
    if (s === 'steel') m = new THREE.Mesh(this.geo, this.M.steel);
    else if (s === 'swirl') m = new THREE.Mesh(this.geo, new THREE.MeshPhysicalMaterial({ map: this.swirl(i), roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 }));
    else {
      const tint = s === 'clear' ? TINTS[i % TINTS.length] : 0xffffff;
      m = new THREE.Mesh(this.geo, new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, thickness: 1.4, ior: 1.52, roughness: 0.02, attenuationColor: tint, attenuationDistance: s === 'clear' ? 2.4 : 8, specularIntensity: 1, envMapIntensity: 1.3 }));
      if (s === 'cats') {
        const col = VANE_COLORS[(i * 3) % VANE_COLORS.length], vm = new THREE.MeshStandardMaterial({ color: col, roughness: 0.4, side: THREE.DoubleSide, emissive: col, emissiveIntensity: 0.12 });
        for (let k = 0; k < 3; k++) { const v = new THREE.Mesh(this.vane, vm); v.rotation.y = k * Math.PI / 3; v.rotation.z = 0.2; grp.add(v); }
      }
    }
    m.castShadow = true;
    grp.add(m);
    grp.userData.style = s;
    return grp;
  }
}
