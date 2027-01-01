// Shared materials, a quad/part mesh builder, and the street furniture / vehicle models (Models.swift).
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../three/addons/geometries/RoundedBoxGeometry.js';
import * as T from './tex.js';
import { grade, RNG } from './util.js';

const _c = new THREE.Color();
/** sRGB components -> linear (vertex colours are linear). */
export function col(r, g, b) { _c.setRGB(r, g, b, THREE.SRGBColorSpace); return [_c.r, _c.g, _c.b]; }
const WHITE = [1, 1, 1];

// ------------------------------------------------------------------ materials

export const Mats = { ready: false };

export const PAINTS = [[0.72, 0.73, 0.75], [0.92, 0.92, 0.9], [0.02, 0.02, 0.025], [0.06, 0.12, 0.3], [0.55, 0.04, 0.04], [0.3, 0.31, 0.33],
  [0.62, 0.56, 0.45], [0.08, 0.2, 0.12], [0.3, 0.05, 0.08], [0.12, 0.3, 0.5]].map(c => col(...c));

/** Build every shared material. `step` is awaited between heavy textures so a loading bar can update. */
export async function initMats(step) {
  const M = Mats;
  M.road = T.pbrMaterial(T.road()); await step(0.12);
  M.asphalt = T.pbrMaterial(T.asphalt()); await step(0.18);
  M.sidewalk = T.pbrMaterial(T.sidewalk());
  M.curb = T.pbrMaterial(T.curb());
  M.roof = T.pbrMaterial(T.roof());
  M.leaves = T.pbrMaterial(T.leaves());
  M.bark = T.pbrMaterial(T.bark());
  M.plywood = T.pbrMaterial(T.plywood());
  M.crosswalk = T.crosswalk();
  M.stopLine = T.stopLine();
  M.stripe = new THREE.MeshStandardMaterial({ map: T.stripe(), roughness: 0.45 });
  await step(0.25);
  // vertex-coloured classes (cuts draw calls: one mesh per class per chunk)
  M.matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0 });
  M.plastic = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0 });
  M.metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.65 });
  M.shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 1 });
  M.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.5 });
  M.glass = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...col(0.06, 0.07, 0.08)), roughness: 0.05, metalness: 0.9 });
  M.glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  M.sigOn = [
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...col(1, 0.12, 0.06)) }),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...col(1, 0.65, 0.08)) }),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...col(0.15, 1, 0.6)) }),
  ];
  M.sigOff = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...col(0.05, 0.05, 0.05)), roughness: 0.2 });
  const cf = T.coinFace();
  M.coin = T.pbrMaterial(cf);
  M.coin.color = new THREE.Color().setRGB(...col(1.0, 0.77, 0.3));
  M.coin.map = null;
  M.coin.emissiveMap = null;
  M.coin.emissive = new THREE.Color().setRGB(...col(0.25, 0.16, 0.02));
  M.coinEdge = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...col(1.0, 0.77, 0.3)), roughness: 0.3, metalness: 1,
    emissive: new THREE.Color().setRGB(...col(0.2, 0.13, 0.02)) });
  const cg = new THREE.CylinderGeometry(0.3, 0.3, 0.05, 32);
  M.coinGeo = cg;
  M.coinMats = [M.coinEdge, M.coin, M.coin];
  await step(0.3);
  // districts: 0 residential, 1 mixed, 2 downtown
  let seed = 300;
  const fac = [];
  const f = (s, c) => { seed += 7; const r = T.facade(s, c, seed); r.key = 'fac' + fac.length; fac.push(r); M[r.key] = r.material; return r; };
  const list = [];
  const vic = [[0.62, 0.74, 0.62], [0.55, 0.7, 0.82], [0.95, 0.85, 0.55], [0.9, 0.62, 0.55], [0.72, 0.64, 0.8], [0.92, 0.9, 0.84]];
  const stu = [[0.9, 0.85, 0.74], [0.82, 0.55, 0.42], [0.9, 0.75, 0.72], [0.78, 0.8, 0.76]];
  const bri = [[0.5, 0.2, 0.14], [0.42, 0.24, 0.18], [0.6, 0.35, 0.24]];
  const off = [[0.72, 0.7, 0.66], [0.55, 0.52, 0.5]];
  const gla = [[0.3, 0.42, 0.5], [0.35, 0.45, 0.42], [0.42, 0.44, 0.48]];
  const total = vic.length + stu.length + bri.length + off.length + gla.length;
  let done = 0;
  const mk = async (s, arr) => { const out = []; for (const c of arr) { out.push(f(s, c)); done++; await step(0.3 + 0.6 * done / total); } return out; };
  const victorian = await mk('victorian', vic);
  const stucco = await mk('stucco', stu);
  const brick = await mk('brick', bri);
  const office = await mk('office', off);
  const glassT = await mk('glass', gla);
  M.facadeList = fac;
  M.facades = [victorian.concat(stucco), stucco.concat(brick, victorian.slice(0, 2), office.slice(0, 1)), office.concat(glassT, brick)];
  void list;
  M.ready = true;
}

export function matFor(key) {
  const m = Mats[key];
  if (!m) throw new Error('no material ' + key);
  return m;
}

// ------------------------------------------------------------------ builder

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();

/** Accumulates triangles per material key; builds one mesh per key. */
export class Builder {
  constructor() { this.L = new Map(); }
  list(key) {
    let l = this.L.get(key);
    if (!l) { l = { p: [], n: [], u: [], c: [] }; this.L.set(key, l); }
    return l;
  }
  _push(l, p, n, u, c) { l.p.push(p[0], p[1], p[2]); l.n.push(n[0], n[1], n[2]); l.u.push(u[0], u[1]); l.c.push(c[0], c[1], c[2]); }
  /** Quad a,b,c,d counter-clockwise from outside, with UVs. Optional per-vertex normals. */
  quad(key, a, b, c, d, ua, ub, uc, ud, color = WHITE, ns = null) {
    const l = this.list(key);
    let n = null;
    if (!ns) {
      const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
      const e2x = d[0] - a[0], e2y = d[1] - a[1], e2z = d[2] - a[2];
      let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      const len = Math.hypot(nx, ny, nz) || 1;
      n = [nx / len, ny / len, nz / len];
    }
    const N = ns || [n, n, n, n];
    this._push(l, a, N[0], ua, color); this._push(l, b, N[1], ub, color); this._push(l, c, N[2], uc, color);
    this._push(l, a, N[0], ua, color); this._push(l, c, N[2], uc, color); this._push(l, d, N[3], ud, color);
  }
  tri(key, a, b, c, ua, ub, uc, color = WHITE) {
    const l = this.list(key);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const len = Math.hypot(...n) || 1; n = n.map(x => x / len);
    this._push(l, a, n, ua, color); this._push(l, b, n, ub, color); this._push(l, c, n, uc, color);
  }
  /** Appends a non-indexed geometry transformed by matrix m. */
  geo(key, g, m, color = WHITE) {
    const l = this.list(key);
    const P = g.attributes.position.array, Nn = g.attributes.normal.array, U = g.attributes.uv ? g.attributes.uv.array : null;
    _nm.getNormalMatrix(m);
    const cnt = P.length / 3;
    for (let i = 0; i < cnt; i++) {
      _v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(m);
      _n.set(Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]).applyMatrix3(_nm).normalize();
      l.p.push(_v.x, _v.y, _v.z); l.n.push(_n.x, _n.y, _n.z);
      if (U) l.u.push(U[i * 2], U[i * 2 + 1]); else l.u.push(0, 0);
      l.c.push(color[0], color[1], color[2]);
    }
  }
  geometries() {
    const out = [];
    for (const [key, l] of this.L) {
      if (!l.p.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(l.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(l.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(l.u, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(l.c, 3));
      g.computeBoundingSphere();
      out.push([key, g]);
    }
    return out;
  }
  /** Builds meshes into `parent`. `special(key, geo)` may return a mesh for keys it handles. */
  build(parent, { cast = false, receive = true, special = null } = {}) {
    const meshes = [];
    for (const [key, g] of this.geometries()) {
      let mesh = special ? special(key, g) : null;
      if (!mesh) mesh = new THREE.Mesh(g, matFor(key));
      mesh.castShadow = cast; mesh.receiveShadow = receive;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      parent.add(mesh);
      meshes.push(mesh);
    }
    return meshes;
  }
}

// ------------------------------------------------------------------ geometry helpers

/** Flat strip in the street frame (y up from the road) with UVs in tiles. z1 < z0. */
export function plane(b, key, x0, x1, z0, z1, y, tileX, tileZ, uOff = 0, vOff = 0) {
  const u0 = x0 / tileX + uOff, u1 = x1 / tileX + uOff;
  const v0 = -z0 / tileZ + vOff, v1 = -z1 / tileZ + vOff;
  b.quad(key, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
}

/** Axis-aligned box with UVs in metres / tile. sideKey for walls, topKey for the top (or null). */
export function box(b, lo, hi, tile, sideKey, topKey, color = WHITE, m = null) {
  const [x0, y0, z0] = lo, [x1, y1, z1] = hi;
  const uv = (a, c) => [a / tile, c / tile];
  const tr = m ? (p => { _v.set(p[0], p[1], p[2]).applyMatrix4(m); return [_v.x, _v.y, _v.z]; }) : (p => p);
  const Q = (key, a, bb, c, d, ua, ub, uc, ud) => b.quad(key, tr(a), tr(bb), tr(c), tr(d), ua, ub, uc, ud, color);
  Q(sideKey, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], uv(x0, -y0), uv(x1, -y0), uv(x1, -y1), uv(x0, -y1));
  Q(sideKey, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], uv(-x1, -y0), uv(-x0, -y0), uv(-x0, -y1), uv(-x1, -y1));
  Q(sideKey, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], uv(-z1, -y0), uv(-z0, -y0), uv(-z0, -y1), uv(-z1, -y1));
  Q(sideKey, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], uv(z0, -y0), uv(z1, -y0), uv(z1, -y1), uv(z0, -y1));
  if (topKey) Q(topKey, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], uv(x0, z1), uv(x1, z1), uv(x1, z0), uv(x0, z0));
}

/** Building in world-upright node coords (+Y up, +Z uphill), facade UVs per floor from the roofline down. m = node matrix. */
export function building(b, halfX, halfZ, yBot, yTop, fac, m) {
  const tw = fac.tileW, th = fac.tileH;
  const v = y => (yTop - y) / th;
  const x0 = -halfX, x1 = halfX, z0 = -halfZ, z1 = halfZ;
  const tr = p => { _v.set(p[0], p[1], p[2]).applyMatrix4(m); return [_v.x, _v.y, _v.z]; };
  const k = fac.key;
  b.quad(k, tr([x0, yBot, z1]), tr([x1, yBot, z1]), tr([x1, yTop, z1]), tr([x0, yTop, z1]), [x0 / tw, v(yBot)], [x1 / tw, v(yBot)], [x1 / tw, v(yTop)], [x0 / tw, v(yTop)]);
  b.quad(k, tr([x1, yBot, z0]), tr([x0, yBot, z0]), tr([x0, yTop, z0]), tr([x1, yTop, z0]), [-x1 / tw, v(yBot)], [-x0 / tw, v(yBot)], [-x0 / tw, v(yTop)], [-x1 / tw, v(yTop)]);
  b.quad(k, tr([x1, yBot, z1]), tr([x1, yBot, z0]), tr([x1, yTop, z0]), tr([x1, yTop, z1]), [-z1 / tw, v(yBot)], [-z0 / tw, v(yBot)], [-z0 / tw, v(yTop)], [-z1 / tw, v(yTop)]);
  b.quad(k, tr([x0, yBot, z0]), tr([x0, yBot, z1]), tr([x0, yTop, z1]), tr([x0, yTop, z0]), [z0 / tw, v(yBot)], [z1 / tw, v(yBot)], [z1 / tw, v(yTop)], [z0 / tw, v(yTop)]);
  b.quad('roof', tr([x0, yTop, z1]), tr([x1, yTop, z1]), tr([x1, yTop, z0]), tr([x0, yTop, z0]), [x0 / 4, z1 / 4], [x1 / 4, z1 / 4], [x1 / 4, z0 / 4], [x0 / 4, z0 / 4]);
}

/** Wedge ramp: rises from 0 at z0 (uphill end) to h at z1 (downhill end). */
export function ramp(b, x0, x1, z0, z1, h) {
  const len = z0 - z1, k = 'plywood';
  b.quad(k, [x0, 0.02, z0], [x1, 0.02, z0], [x1, h, z1], [x0, h, z1], [0, 0], [(x1 - x0) / 2.4, 0], [(x1 - x0) / 2.4, len / 2.4], [0, len / 2.4]);
  b.quad(k, [x1, 0, z1], [x0, 0, z1], [x0, h, z1], [x1, h, z1], [0, 0], [1, 0], [1, h / 2.4], [0, h / 2.4]);
  b.tri(k, [x1, 0, z0], [x1, 0, z1], [x1, h, z1], [0, 0], [len / 2.4, 0], [len / 2.4, h / 2.4]);
  b.tri(k, [x0, 0, z1], [x0, 0, z0], [x0, h, z1], [0, 0], [len / 2.4, 0], [0, h / 2.4]);
}

// unit primitive cache (non-indexed)
const prim = new Map();
function P(key, mk) { let g = prim.get(key); if (!g) { g = mk(); if (g.index) g = g.toNonIndexed(); prim.set(key, g); } return g; }
const gBox = () => P('box', () => new THREE.BoxGeometry(1, 1, 1));
const gCyl = (seg = 16) => P('cyl' + seg, () => new THREE.CylinderGeometry(1, 1, 1, seg));
const gCone = (t, bt, h, seg) => P(`cone${t},${bt},${h},${seg}`, () => new THREE.CylinderGeometry(t, bt, h, seg));
const gSph = (seg = 16) => P('sph' + seg, () => new THREE.SphereGeometry(1, seg, Math.max(6, seg >> 1)));
const gIco = () => P('ico', () => new THREE.IcosahedronGeometry(1, 2));
const gRBox = (w, h, l, r) => P(`rb${w.toFixed(2)},${h.toFixed(2)},${l.toFixed(2)},${r}`, () => new RoundedBoxGeometry(w, h, l, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, l / 2 - 0.001)));

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
function mat(px, py, pz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(px, py, pz); _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

/** A part list: [{key, g, m, c}] in model space. */
class Parts {
  constructor() { this.a = []; }
  box(key, w, h, l, x, y, z, c = WHITE, ch = 0, rot = null) {
    if (ch >= 0.08) this.a.push({ key, g: gRBox(w, h, l, ch), m: mat(x, y, z, ...(rot || [0, 0, 0])), c });
    else this.a.push({ key, g: gBox(), m: mat(x, y, z, ...(rot || [0, 0, 0]), w, h, l), c });
  }
  cyl(key, r, h, x, y, z, c = WHITE, seg = 16, rot = null) { this.a.push({ key, g: gCyl(seg), m: mat(x, y, z, ...(rot || [0, 0, 0]), r, h, r), c }); }
  cone(key, top, bot, h, x, y, z, c = WHITE, seg = 16) { this.a.push({ key, g: gCone(top, bot, h, seg), m: mat(x, y, z), c }); }
  sph(key, r, x, y, z, c = WHITE, seg = 16, sc = [1, 1, 1]) { this.a.push({ key, g: gSph(seg), m: mat(x, y, z, 0, 0, 0, r * sc[0], r * sc[1], r * sc[2]), c }); }
  ico(key, r, x, y, z, sc = [1, 1, 1]) { this.a.push({ key, g: gIco(), m: mat(x, y, z, 0, 0, 0, r * sc[0], r * sc[1], r * sc[2]), c: WHITE }); }
}

/** Appends a part list into a builder under transform m. keyMap can rename keys. */
export function bake(b, parts, m, keyMap = null) {
  const mm = new THREE.Matrix4();
  for (const p of parts.a) {
    mm.multiplyMatrices(m, p.m);
    b.geo(keyMap && keyMap[p.key] ? keyMap[p.key] : p.key, p.g, mm, p.c);
  }
}

const groupCache = new Map();
/** A Group of merged meshes (one per material) for a cached part list; geometries are shared. */
export function groupOf(name, partsFn, { cast = true } = {}) {
  let tpl = groupCache.get(name);
  if (!tpl) {
    const b = new Builder();
    bake(b, partsFn(), new THREE.Matrix4());
    tpl = b.geometries();
    groupCache.set(name, tpl);
  }
  const g = new THREE.Group();
  for (const [key, geo] of tpl) {
    const mesh = new THREE.Mesh(geo, matFor(key));
    mesh.castShadow = cast; mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}

// ------------------------------------------------------------------ vehicles

export const CarType = { sedan: 0, suv: 1, van: 2, taxi: 3, hatch: 4, bus: 5, truck: 6, cable: 7 };
export function carDims(t) {
  switch (t) {
    case CarType.sedan: case CarType.taxi: return { len: 4.7, wid: 1.84, hgt: 1.45 };
    case CarType.hatch: return { len: 4.0, wid: 1.76, hgt: 1.48 };
    case CarType.suv: return { len: 4.85, wid: 1.95, hgt: 1.78 };
    case CarType.van: return { len: 5.3, wid: 2.0, hgt: 2.15 };
    case CarType.bus: return { len: 12, wid: 2.55, hgt: 3.1 };
    case CarType.truck: return { len: 7.4, wid: 2.4, hgt: 3.4 };
    default: return { len: 8.6, wid: 2.4, hgt: 3.3 };
  }
}
export function carName(t) {
  switch (t) {
    case CarType.bus: return 'bus';
    case CarType.truck: return 'box truck';
    case CarType.cable: return 'cable car';
    case CarType.van: return 'van';
    case CarType.taxi: return 'taxi';
    case CarType.suv: return 'SUV';
    default: return 'car';
  }
}

const C = {
  tire: col(0.025, 0.025, 0.025), black: col(0.03, 0.03, 0.035), rim: col(0.7, 0.7, 0.72), chrome: col(0.9, 0.9, 0.9),
  head: col(1, 0.98, 0.9), tail: col(0.85, 0.05, 0.04), plate: col(0.9, 0.9, 0.85), white: col(0.92, 0.92, 0.9),
  taxi: col(0.95, 0.72, 0.05), busRed: col(0.7, 0.07, 0.05), cable: col(0.5, 0.08, 0.06), cream: col(0.9, 0.84, 0.66), wood: col(0.35, 0.2, 0.1),
  busSign: col(1, 0.6, 0.1),
};

const carPartCache = new Map();
export function carParts(t, paint) {
  const key = t + '-' + (paint % 10);
  if (carPartCache.has(key)) return carPartCache.get(key);
  const p = new Parts();
  const d = carDims(t);
  const pc = t === CarType.taxi ? C.taxi : t === CarType.bus ? PAINTS[1] : t === CarType.cable ? C.cable : PAINTS[paint % PAINTS.length];
  const pk = t === CarType.cable ? 'matte' : 'paint';
  const L = d.len, W = d.wid, H = d.hgt;
  const big = t === CarType.bus || t === CarType.truck || t === CarType.cable;
  const wr = big ? 0.5 : 0.34;
  const axles = t === CarType.bus ? [-L / 2 + 2.6, L / 2 - 3.2] : t === CarType.cable ? [-L / 2 + 1.6, L / 2 - 1.6] : [-L / 2 + 0.85 * (L / 4.7), L / 2 - 0.9 * (L / 4.7)];
  for (const z of axles) for (const s of [-1, 1]) {
    p.cyl('matte', wr, 0.24, s * (W / 2 - 0.14), wr, z, C.tire, 16, [0, 0, Math.PI / 2]);
    p.cyl(t === CarType.cable ? 'matte' : 'shiny', wr * 0.62, 0.25, s * (W / 2 - 0.13), wr, z, t === CarType.cable ? C.black : C.rim, 12, [0, 0, Math.PI / 2]);
  }
  switch (t) {
    case CarType.sedan: case CarType.taxi: case CarType.hatch: case CarType.suv: {
      const clear = t === CarType.suv ? 0.38 : 0.25;
      const bodyH = t === CarType.suv ? 0.85 : 0.66;
      p.box(pk, W, bodyH, L, 0, clear + bodyH / 2, 0, pc, 0.16);
      const cabL = t === CarType.hatch ? L * 0.6 : t === CarType.suv ? L * 0.62 : L * 0.48;
      const cabZ = t === CarType.hatch ? L * 0.12 : t === CarType.suv ? L * 0.1 : L * 0.04;
      const cabH = H - clear - bodyH;
      p.box('glass', W * 0.86, cabH, cabL, 0, clear + bodyH + cabH / 2 - 0.02, cabZ, WHITE, 0.18);
      p.box(pk, W * 0.84, 0.07, cabL * 0.8, 0, H - 0.04, cabZ, pc);
      for (const s of [-1, 1]) p.box(pk, 0.07, cabH, 0.12, s * W * 0.43, clear + bodyH + cabH / 2, cabZ, pc);
      p.box('plastic', W * 0.98, 0.22, 0.14, 0, clear + 0.12, -L / 2 + 0.05, C.black);
      p.box('plastic', W * 0.98, 0.22, 0.14, 0, clear + 0.12, L / 2 - 0.05, C.black);
      p.box('plastic', W * 0.4, 0.14, 0.04, 0, clear + bodyH * 0.62, -L / 2 - 0.005, C.black);
      for (const s of [-1, 1]) {
        p.box('glow', 0.36, 0.12, 0.05, s * W * 0.34, clear + bodyH * 0.66, -L / 2 + 0.01, C.head);
        p.box('glow', 0.3, 0.13, 0.05, s * W * 0.36, clear + bodyH * 0.7, L / 2 - 0.01, C.tail);
        p.box(pk, 0.12, 0.06, 0.18, s * (W / 2 + 0.04), clear + bodyH + 0.08, cabZ - cabL / 2 + 0.1, pc);
      }
      p.box('matte', 0.5, 0.12, 0.02, 0, clear + 0.32, L / 2 + 0.03, C.plate);
      if (t === CarType.taxi) p.box('matte', 0.7, 0.2, 0.28, 0, H + 0.1, cabZ, C.white);
      break;
    }
    case CarType.van:
      p.box(pk, W, H - 0.3, L, 0, 0.3 + (H - 0.3) / 2, 0, pc, 0.2);
      p.box('glass', W * 0.9, 0.6, 0.1, 0, H - 0.55, -L / 2 + 0.02);
      for (const s of [-1, 1]) {
        p.box('glass', 0.05, 0.55, 1.2, s * (W / 2 + 0.005), H - 0.6, -L / 2 + 1.0);
        p.box('glow', 0.36, 0.14, 0.05, s * W * 0.36, 0.75, -L / 2 - 0.01, C.head);
        p.box('glow', 0.2, 0.3, 0.05, s * W * 0.42, 0.95, L / 2 + 0.01, C.tail);
      }
      p.box('plastic', W, 0.2, 0.12, 0, 0.42, -L / 2, C.black);
      p.box('plastic', W, 0.2, 0.12, 0, 0.42, L / 2, C.black);
      break;
    case CarType.bus:
      p.box(pk, W, H - 0.35, L, 0, 0.35 + (H - 0.35) / 2, 0, pc, 0.22);
      p.box('paint', W + 0.01, 0.35, L - 0.2, 0, 0.75, 0, C.busRed);
      p.box('glass', W + 0.02, 1.0, L - 1.4, 0, 2.05, 0.3);
      p.box('glass', W - 0.2, 1.3, 0.06, 0, 1.95, -L / 2 - 0.01);
      p.box('glow', W - 0.4, 0.28, 0.05, 0, 2.8, -L / 2 - 0.02, C.busSign);
      for (const s of [-1, 1]) {
        p.box('glow', 0.3, 0.16, 0.05, s * W * 0.36, 0.7, -L / 2 - 0.01, C.head);
        p.box('glow', 0.25, 0.3, 0.05, s * W * 0.4, 0.9, L / 2 + 0.01, C.tail);
      }
      break;
    case CarType.truck:
      p.box(pk, W, 1.9, 2.1, 0, 0.5 + 0.95, -L / 2 + 1.05, pc, 0.15);
      p.box('glass', W * 0.9, 0.7, 0.08, 0, 1.95, -L / 2 - 0.01);
      p.box('matte', W + 0.05, H - 0.6, L - 2.3, 0, 0.6 + (H - 0.6) / 2, 1.1, C.white);
      p.box('plastic', W * 0.95, 0.3, L - 0.2, 0, 0.55, 0, C.black);
      for (const s of [-1, 1]) {
        p.box('glow', 0.3, 0.16, 0.05, s * W * 0.36, 0.85, -L / 2 - 0.01, C.head);
        p.box('glow', 0.2, 0.3, 0.05, s * W * 0.42, 0.9, L / 2 + 0.01, C.tail);
      }
      break;
    default: // cable car
      p.box(pk, W, 0.9, L, 0, 0.95, 0, pc);
      p.box('matte', W - 0.1, 1.1, L * 0.55, 0, 1.95, 0, C.cream);
      p.box('glass', W - 0.08, 0.7, L * 0.55 - 0.3, 0, 2.0, 0);
      p.box('matte', W + 0.2, 0.22, L + 0.3, 0, 3.1, 0, C.wood);
      p.box(pk, W - 0.4, 0.3, L * 0.9, 0, 3.3, 0, pc);
      for (const z of [-L / 2 + 0.3, L / 2 - 0.3, -L * 0.3, L * 0.3]) for (const s of [-1, 1]) p.box('shiny', 0.08, 1.7, 0.08, s * (W / 2 - 0.1), 2.2, z, C.chrome);
      p.box('glow', 0.3, 0.2, 0.05, 0, 1.1, -L / 2 - 0.01, C.head);
  }
  carPartCache.set(key, p);
  return p;
}
export function carGroup(t, paint) { return groupOf('car' + t + '-' + (paint % 10), () => carParts(t, paint)); }

// ------------------------------------------------------------------ street furniture (world-upright)

const K = {
  pole: col(0.2, 0.22, 0.22), lampGlass: col(0.95, 0.9, 0.75), soil: col(0.13, 0.1, 0.07), hyd: col(0.9, 0.9, 0.86), hydCap: col(0.1, 0.3, 0.7),
  sigBody: col(0.12, 0.12, 0.1), orange: col(0.95, 0.35, 0.03), white: col(0.92, 0.92, 0.9), concrete: col(0.62, 0.61, 0.58),
  dumpster: col(0.1, 0.28, 0.16), canGreen: col(0.12, 0.22, 0.15), cardboard: col(0.62, 0.46, 0.28), bag: col(0.02, 0.02, 0.025),
  rooftop: col(0.55, 0.56, 0.56), tank: col(0.35, 0.25, 0.17), tire: col(0.025, 0.025, 0.025),
};
export { K as PropColors };

const propCache = new Map();
function cached(key, fn) { if (!propCache.has(key)) propCache.set(key, fn()); return propCache.get(key); }

export const lampParts = armDir => cached('lamp' + armDir, () => {
  const p = new Parts();
  p.cyl('metal', 0.085, 7.6, 0, 3.8, 0, K.pole, 10);
  p.cyl('metal', 0.17, 0.7, 0, 0.35, 0, K.pole, 12);
  p.box('metal', 1.8, 0.08, 0.08, armDir * 0.9, 7.5, 0, K.pole);
  p.box('metal', 0.7, 0.12, 0.32, armDir * 1.75, 7.48, 0, K.pole);
  p.box('glow', 0.6, 0.04, 0.26, armDir * 1.75, 7.4, 0, K.lampGlass);
  return p;
});

export const treeParts = seed => cached('tree' + (seed % 4), () => {
  const r = new RNG(seed % 4 + 50);
  const p = new Parts();
  const h = r.range(2.6, 3.4);
  const tr = new Parts();
  p.a.push({ key: 'bark', g: gCyl(10), m: mat(0, h / 2, 0, 0, 0, 0, 0.13, h, 0.13), c: WHITE });
  p.box('matte', 1.2, 0.04, 1.2, 0, 0, 0, K.soil);
  for (let i = 0; i < 5; i++) {
    const rad = r.range(1.0, 1.6);
    const x = r.range(-0.8, 0.8), y = h + r.range(0.3, 1.8), z = r.range(-0.8, 0.8);
    p.ico('leaves', rad, x, y, z, [1, r.range(0.75, 0.95), 1]);
  }
  void tr;
  return p;
});

export const hydrantParts = () => cached('hyd', () => {
  const p = new Parts();
  p.cyl('matte', 0.13, 0.6, 0, 0.3, 0, K.hyd, 12);
  p.sph('matte', 0.14, 0, 0.62, 0, K.hydCap, 10);
  p.cyl('matte', 0.05, 0.42, 0, 0.42, 0, K.hyd, 8, [0, 0, Math.PI / 2]);
  return p;
});

/** Signal on a mast arm, heads facing uphill (+z). Lamps use keys sig0/sig1/sig2 (red/yellow/green). */
export const signalParts = armDir => cached('sig' + armDir, () => {
  const p = new Parts();
  p.cyl('metal', 0.12, 6.2, 0, 3.1, 0, K.pole, 10);
  p.box('metal', 6, 0.12, 0.12, armDir * 3, 5.9, 0, K.pole);
  for (const hx of [armDir * 3.2, armDir * 5.6, 0]) {
    const y = hx === 0 ? 3.2 : 5.2;
    p.box('metal', 0.36, 1.0, 0.28, hx, y, 0, K.sigBody);
    for (let k = 0; k < 3; k++) p.sph('sig' + k, 0.1, hx, y + 0.3 - k * 0.3, 0.12, WHITE, 10);
  }
  return p;
});

// ------------------------------------------------------------------ obstacles (street frame)

export const coneParts = () => cached('cone', () => {
  const p = new Parts();
  p.box('matte', 0.38, 0.04, 0.38, 0, 0.02, 0, K.orange);
  p.cone('matte', 0.03, 0.15, 0.7, 0, 0.39, 0, K.orange, 14);
  p.cone('matte', 0.075, 0.1, 0.12, 0, 0.42, 0, K.white, 14);
  return p;
});
export const barricadeParts = () => cached('barr', () => {
  const p = new Parts();
  for (const y of [0.55, 0.95]) p.a.push({ key: 'stripe', g: gBox(), m: mat(0, y, 0, 0, 0, 0, 1.9, 0.22, 0.04), c: WHITE });
  for (const x of [-0.8, 0.8]) for (const z of [-0.25, 0.25]) p.box('matte', 0.06, 1.15, 0.06, x, 0.55, z * 0.5, K.white, 0, [z > 0 ? 0.25 : -0.25, 0, 0]);
  return p;
});
export const jerseyParts = () => cached('jersey', () => {
  const p = new Parts();
  p.box('matte', 3.0, 0.3, 0.6, 0, 0.15, 0, K.concrete);
  p.box('matte', 3.0, 0.52, 0.3, 0, 0.56, 0, K.concrete);
  return p;
});
export const dumpsterParts = () => cached('dump', () => {
  const p = new Parts();
  p.box('metal', 1.9, 1.2, 1.1, 0, 0.72, 0, K.dumpster);
  p.box('plastic', 2.0, 0.08, 1.2, 0, 1.36, 0, col(0.03, 0.03, 0.035));
  for (const x of [-0.8, 0.8]) p.cyl('matte', 0.06, 0.05, x, 0.06, 0.4, K.tire, 8, [0, 0, Math.PI / 2]);
  return p;
});
export const trashCanParts = () => cached('can', () => {
  const p = new Parts();
  p.cyl('metal', 0.28, 0.95, 0, 0.475, 0, K.canGreen, 16);
  p.cyl('metal', 0.3, 0.08, 0, 0.98, 0, K.pole, 16);
  return p;
});
export const cardboardParts = () => cached('card', () => {
  const p = new Parts();
  p.box('matte', 0.6, 0.45, 0.5, 0, 0.225, 0, K.cardboard);
  p.box('matte', 0.45, 0.35, 0.4, 0.05, 0.62, 0, K.cardboard, 0, [0, 0.4, 0]);
  return p;
});
export const trashBagParts = () => cached('bag', () => {
  const p = new Parts();
  p.sph('plastic', 0.32, 0, 0.28, 0, K.bag, 12, [1, 0.85, 0.9]);
  p.sph('plastic', 0.26, 0.35, 0.22, 0.1, K.bag, 12);
  return p;
});

export function rooftopParts(isTank) {
  return cached('roof' + isTank, () => {
    const p = new Parts();
    if (isTank) p.cyl('matte', 1.4, 2.6, 0, 0, 0, K.tank, 14);
    else p.box('metal', 2.2, 1.2, 1.6, 0, 0, 0, K.rooftop);
    return p;
  });
}

export { mat as composeMat, grade };
