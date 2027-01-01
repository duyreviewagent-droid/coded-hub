// hydralic-pressX-simulator — geometry + material + texture helpers the object catalog is written with.
// Every helper works in real centimetres; the catalog normalises the finished object to fit the chamber.
import * as THREE from '../vendor/three.module.js';
import { noise3 } from './deform.js';

// ---------------------------------------------------------------- textures (canvas)
export function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h); return c;
}
export function tex(c, srgb = true, rep = [1, 1]) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.anisotropy = 8;
  return t;
}
const hexRgb = h => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const shade = (hex, k) => { const [r, g, b] = hexRgb(hex); const f = x => Math.max(0, Math.min(255, Math.round(x * k))).toString(16).padStart(2, '0'); return '#' + f(r) + f(g) + f(b); };

// seamless-in-u noise (u wraps around lathes/spheres)
function wrapNoise(u, v, s, oct = 4, seed = 0) {
  let sum = 0, amp = 0.5, f = 1;
  for (let o = 0; o < oct; o++) {
    const a = u * Math.PI * 2, R = s * f / (Math.PI * 2);
    sum += amp * (noise3(Math.cos(a) * R + seed, Math.sin(a) * R + o * 17, v * s * f + seed * 3) * 0.5 + 0.5);
    amp *= 0.5; f *= 2.1;
  }
  return sum;
}
// colour mottled between two colours + optional speckles; returns {map, bump}
export function mottled(c1, c2, o = {}) {
  const W = o.w || 256, Hh = o.h || 256, s = o.scale || 6, sp = o.speck || 0, spc = o.speckColor || '#000000';
  const [r1, g1, b1] = hexRgb(c1), [r2, g2, b2] = hexRgb(c2), [r3, g3, b3] = hexRgb(spc);
  const img = new ImageData(W, Hh), bimg = new ImageData(W, Hh);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / Hh;
    let t = wrapNoise(u, v * (o.vs || 1), s, 4, o.seed || 0);
    t = Math.max(0, Math.min(1, (t - 0.25) * (o.contrast || 1.6)));
    if (o.stripes) t = Math.max(0, Math.min(1, t * 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(u * Math.PI * 2 * o.stripes + wrapNoise(u, v, 3, 2, 9) * 3))));
    let r = r1 + (r2 - r1) * t, g = g1 + (g2 - g1) * t, b = b1 + (b2 - b1) * t;
    const fine = wrapNoise(u, v, (o.fine || 60), 2, 5);
    let bump = 128 + (fine - 0.5) * 140 * (o.pores ?? 1);
    if (sp > 0) {
      const k = wrapNoise(u, v, 90, 1, 11);
      if (k > 1 - sp * 0.5) { const m = Math.min(1, (k - (1 - sp * 0.5)) * 8); r += (r3 - r) * m; g += (g3 - g) * m; b += (b3 - b) * m; bump -= 50 * m; }
    }
    const i = (y * W + x) * 4;
    img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
    bimg.data[i] = bimg.data[i + 1] = bimg.data[i + 2] = bump; bimg.data[i + 3] = 255;
  }
  const mc = canvas(W, Hh, g => g.putImageData(img, 0, 0)), bc = canvas(W, Hh, g => g.putImageData(bimg, 0, 0));
  return { map: tex(mc), bump: tex(bc, false) };
}
export function woodTex(light = '#c8955a', dark = '#7a4a22', o = {}) {
  const W = 512, Hh = 512, [r1, g1, b1] = hexRgb(light), [r2, g2, b2] = hexRgb(dark);
  const img = new ImageData(W, Hh), bimg = new ImageData(W, Hh);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / Hh;
    const n = noise3(u * 3, v * 1.5, 1.3) * 1.2 + noise3(u * 9, v * 4, 5) * 0.3;
    let ring = u * (o.rings || 14) + n * 2; ring -= Math.floor(ring);
    let t = Math.pow(Math.abs(Math.sin(ring * Math.PI)), 3) * 0.7 + (noise3(u * 2, v * 300, 3) * 0.5 + 0.5) * 0.25;
    const i = (y * W + x) * 4;
    img.data[i] = r1 + (r2 - r1) * t; img.data[i + 1] = g1 + (g2 - g1) * t; img.data[i + 2] = b1 + (b2 - b1) * t; img.data[i + 3] = 255;
    bimg.data[i] = bimg.data[i + 1] = bimg.data[i + 2] = 128 - t * 60; bimg.data[i + 3] = 255;
  }
  return { map: tex(canvas(W, Hh, g => g.putImageData(img, 0, 0))), bump: tex(canvas(W, Hh, g => g.putImageData(bimg, 0, 0)), false) };
}
// label/graphic texture drawn with canvas 2D
export function label(w, h, draw, rep) { return tex(canvas(w, h, draw), true, rep); }
export function grain(g, w, h, a = 0.06) {
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 255 * a; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
}
export function text(g, s, x, y, size, color, o = {}) {
  g.save(); g.font = `${o.weight || 800} ${size}px ${o.font || '"Avenir Next", "Helvetica Neue", Arial, sans-serif'}`;
  g.textAlign = o.align || 'center'; g.textBaseline = 'middle'; g.fillStyle = color;
  if (o.italic) { g.translate(x, y); g.transform(1, 0, -0.2, 1, 0, 0); g.fillText(s, 0, 0); }
  else if (o.stroke) { g.lineWidth = o.stroke; g.strokeStyle = o.strokeColor || '#000'; g.strokeText(s, x, y); g.fillText(s, x, y); }
  else g.fillText(s, x, y);
  g.restore();
}

// ---------------------------------------------------------------- materials
const PRESET = {
  alu: { c: '#d5d9de', m: 1, r: 0.3 }, steel: { c: '#b4b9bf', m: 1, r: 0.34 }, chrome: { c: '#f4f6f8', m: 1, r: 0.07 },
  iron: { c: '#4d5054', m: 0.85, r: 0.62 }, gold: { c: '#ffcc55', m: 1, r: 0.16 }, silver: { c: '#eceff2', m: 1, r: 0.14 },
  copper: { c: '#d9875a', m: 1, r: 0.28 }, brass: { c: '#d9b462', m: 1, r: 0.28 }, tungsten: { c: '#9a9da0', m: 1, r: 0.4 },
  lead: { c: '#7d8288', m: 0.8, r: 0.55 },
  glass: { c: '#ffffff', glass: true }, ceramic: { c: '#f3f1ec', r: 0.18, cc: 1 }, plastic: { c: '#e33', r: 0.38 },
  rubber: { c: '#222', r: 0.8 }, paint: { c: '#c22', m: 0.3, r: 0.35, cc: 0.8 }, cloth: { c: '#a87', r: 0.95, sheen: 1 },
  paper: { c: '#eee', r: 0.85 }, cardboard: { c: '#b98d5c', r: 0.9 }, food: { c: '#ca8', r: 0.6 }, wax: { c: '#eee', r: 0.45, cc: 0.2 },
};
export function mat(spec) {
  if (typeof spec === 'string') spec = { p: spec };
  const o = { ...(PRESET[spec.p] || {}), ...spec };
  const P = {
    color: new THREE.Color(o.c || '#ffffff'), metalness: o.m ?? 0, roughness: o.r ?? 0.5,
    clearcoat: o.cc ?? 0, clearcoatRoughness: o.ccr ?? 0.08, vertexColors: true,
  };
  if (o.map) P.map = o.map;
  if (o.bump) { P.bumpMap = o.bump; P.bumpScale = o.bs ?? 1.2; }
  if (o.rmap) P.roughnessMap = o.rmap;
  if (o.e) { P.emissive = new THREE.Color(o.e); P.emissiveIntensity = o.ei ?? 1; if (o.emap) P.emissiveMap = o.emap; }
  if (o.sheen) { P.sheen = o.sheen; P.sheenRoughness = 0.6; P.sheenColor = new THREE.Color(o.sheenColor || o.c || '#fff'); }
  if (o.glass) { P.transmission = o.tr ?? 1; P.thickness = o.th ?? 0.3; P.ior = o.ior ?? 1.5; P.roughness = o.r ?? 0.03; P.metalness = 0; P.attenuationColor = new THREE.Color(o.tint || '#ffffff'); P.attenuationDistance = o.ad ?? 2; P.specularIntensity = 1; }
  if (o.trans) { P.transmission = o.trans; P.thickness = o.th ?? 0.5; P.roughness = o.r ?? 0.3; }
  if (o.op != null) { P.transparent = true; P.opacity = o.op; P.depthWrite = false; }
  if (o.ss) { P.sheen = 0.4; P.sheenColor = new THREE.Color(o.c); }
  const m = new THREE.MeshPhysicalMaterial(P);
  m.side = THREE.DoubleSide;
  m.userData.glass = !!o.glass;
  m.userData.bruise = o.bruise || null;
  return m;
}

// ---------------------------------------------------------------- geometry
// A Part wraps a BufferGeometry + material; transform calls bake straight into the vertices.
class Part {
  constructor(geo, m) { this.geo = geo; this.m = m; }
  at(x, y, z) { this.geo.translate(x, y, z); return this; }
  rx(a) { this.geo.rotateX(a); return this; }
  ry(a) { this.geo.rotateY(a); return this; }
  rz(a) { this.geo.rotateZ(a); return this; }
  sc(x, y = x, z = x) { this.geo.scale(x, y, z); return this; }
  warp(fn) { // fn(x,y,z) → [x,y,z]
    const p = this.geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const r = fn(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, r[0], r[1], r[2]); }
    this.geo.computeVertexNormals(); return this;
  }
  bumpy(amp, freq, seed = 0) { // organic lumpiness along normals
    const p = this.geo.attributes.position; this.geo.computeVertexNormals(); const n = this.geo.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const d = noise3(x * freq + seed, y * freq, z * freq) * amp;
      p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
    }
    this.geo.computeVertexNormals(); return this;
  }
  flatShade() { this.geo = this.geo.toNonIndexed(); this.geo.computeVertexNormals(); return this; }
}

// polyline resampled by arc length so the lathe has even rings to deform
function resample(pts, n) {
  const d = [0];
  for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = d[d.length - 1], out = [];
  for (let k = 0; k <= n; k++) {
    const s = L * k / n; let i = 1; while (i < d.length - 1 && d[i] < s) i++;
    const t = (s - d[i - 1]) / Math.max(1e-9, d[i] - d[i - 1]);
    out.push(new THREE.Vector2(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t));
  }
  return out;
}
// smooth a profile with Chaikin passes (keeps the end points)
export function smooth(pts, passes = 2) {
  let p = pts;
  for (let k = 0; k < passes; k++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    q.push(p[p.length - 1]); p = q;
  }
  return p;
}

export const G = {
  // revolve a [r, y] profile about the y axis
  lathe(profile, m, o = {}) {
    const pts = resample(o.smooth ? smooth(profile, o.smooth) : profile, o.n || 56);
    for (const p of pts) p.x = Math.max(p.x, 1e-4);
    const g = new THREE.LatheGeometry(pts, o.segs || 64);
    return new Part(g, m);
  },
  cyl(r, h, m, o = {}) {
    const rt = o.rt ?? r, ch = o.chamfer ?? Math.min(r, h) * 0.04;
    return G.lathe([[0, 0], [r - ch, 0], [r, ch], [rt, h - ch], [rt - ch, h], [0, h]], m, { n: o.n || 60, segs: o.segs || 64 });
  },
  tube(r, h, m, o = {}) { // open side wall only
    return G.lathe([[r, 0], [o.rt ?? r, h]], m, { n: o.n || 40, segs: o.segs || 64 });
  },
  disc(r, m, y = 0, o = {}) { return G.lathe(o.down ? [[r, y], [0, y]] : [[0, y], [r, y]], m, { n: o.n || 14, segs: o.segs || 64 }); },
  sphere(r, m, o = {}) {
    const g = new THREE.SphereGeometry(r, o.ws || 56, o.hs || 40);
    if (o.s) g.scale(o.s[0], o.s[1], o.s[2]);
    return new Part(g, m);
  },
  box(w, h, d, m, o = {}) {
    const mx = Math.max(w, h, d), seg = v => Math.max(2, Math.min(o.maxSeg || 26, Math.round(v / mx * (o.res || 26))));
    const g = new THREE.BoxGeometry(w, h, d, seg(w), seg(h), seg(d));
    const r = Math.min(o.r || 0, w / 2, h / 2, d / 2);
    if (r > 0) {
      const p = g.attributes.position, hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const cx = Math.max(-hx, Math.min(hx, x)), cy = Math.max(-hy, Math.min(hy, y)), cz = Math.max(-hz, Math.min(hz, z));
        v.set(x - cx, y - cy, z - cz); if (v.lengthSq() > 0) v.setLength(r);
        p.setXYZ(i, cx + v.x, cy + v.y, cz + v.z);
      }
      g.computeVertexNormals();
    }
    g.translate(0, h / 2, 0);
    return new Part(g, m);
  },
  torus(R, r, m, o = {}) { return new Part(new THREE.TorusGeometry(R, r, o.rs || 32, o.ts || 96, o.arc || Math.PI * 2), m); },
  capsule(r, len, m, o = {}) { return new Part(new THREE.CapsuleGeometry(r, len, o.cs || 16, o.rs || 40), m); },
  cone(r, h, m, o = {}) { return G.lathe([[0, 0], [r, 0], [o.tip || 0.0001, h]], m, { n: o.n || 40 }); },
  // sweep a varying-radius tube along a path of [x,y,z] points; radius(t) → cm; ends close when radius → 0
  sweep(path, radius, m, o = {}) {
    const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)));
    const N = o.n || 80, R = o.radial || 40, sx = o.sx || 1;
    const frames = curve.computeFrenetFrames(N, false);
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, c = curve.getPointAt(t), rr = radius(t);
      const nrm = frames.normals[i], bin = frames.binormals[i];
      for (let j = 0; j <= R; j++) {
        const a = j / R * Math.PI * 2, ca = Math.cos(a) * sx, sa = Math.sin(a);
        pos.push(c.x + (nrm.x * ca + bin.x * sa) * rr, c.y + (nrm.y * ca + bin.y * sa) * rr, c.z + (nrm.z * ca + bin.z * sa) * rr);
        uv.push(j / R, t);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) {
      const a = i * (R + 1) + j, b = a + R + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return new Part(g, m);
  },
  // extrude a 2D shape (in x/y) by depth along z, with bevel
  extrude(shape, depth, m, o = {}) {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: o.bevel ?? depth * 0.15, bevelSize: o.bevel ?? depth * 0.15, bevelSegments: 3, curveSegments: o.cs || 24, steps: o.steps || 6 });
    g.translate(0, 0, -depth / 2);
    return new Part(densify(g, o.max || 0), m);
  },
};

// split long triangles so flat extrusions still bend smoothly (max = longest edge allowed, cm)
export function densify(g, max) {
  if (!max) return g;
  let geo = g.index ? g.toNonIndexed() : g;
  for (let pass = 0; pass < 5; pass++) {
    const p = geo.attributes.position.array, uvA = geo.attributes.uv?.array;
    const out = [], ouv = []; let split = false;
    const v = i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], t = i => uvA ? [uvA[i * 2], uvA[i * 2 + 1]] : [0, 0];
    const mid = (a, b) => a.map((x, k) => (x + b[k]) / 2);
    for (let i = 0; i < p.length / 3; i += 3) {
      const A = v(i), B = v(i + 1), C = v(i + 2), a = t(i), b = t(i + 1), c = t(i + 2);
      const lAB = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]), lBC = Math.hypot(B[0] - C[0], B[1] - C[1], B[2] - C[2]), lCA = Math.hypot(C[0] - A[0], C[1] - A[1], C[2] - A[2]);
      const L = Math.max(lAB, lBC, lCA);
      if (L <= max) { out.push(...A, ...B, ...C); ouv.push(...a, ...b, ...c); continue; }
      split = true;
      if (L === lAB) { const M = mid(A, B), mm = mid(a, b); out.push(...A, ...M, ...C, ...M, ...B, ...C); ouv.push(...a, ...mm, ...c, ...mm, ...b, ...c); }
      else if (L === lBC) { const M = mid(B, C), mm = mid(b, c); out.push(...A, ...B, ...M, ...A, ...M, ...C); ouv.push(...a, ...b, ...mm, ...a, ...mm, ...c); }
      else { const M = mid(C, A), mm = mid(c, a); out.push(...A, ...B, ...M, ...M, ...B, ...C); ouv.push(...a, ...b, ...mm, ...mm, ...b, ...c); }
    }
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(ouv, 2));
    if (!split) break;
  }
  // weld duplicate vertices so deformations keep the surface closed
  const { mergeVertices } = weld;
  geo = mergeVertices(geo);
  geo.computeVertexNormals();
  return geo;
}
// minimal vertex welding (position + uv)
const weld = {
  mergeVertices(geo) {
    const p = geo.attributes.position.array, uv = geo.attributes.uv.array, map = new Map(), np = [], nuv = [], idx = [];
    for (let i = 0; i < p.length / 3; i++) {
      const k = `${Math.round(p[i * 3] * 1e4)},${Math.round(p[i * 3 + 1] * 1e4)},${Math.round(p[i * 3 + 2] * 1e4)},${Math.round(uv[i * 2] * 1e3)},${Math.round(uv[i * 2 + 1] * 1e3)}`;
      let j = map.get(k);
      if (j === undefined) { j = np.length / 3; map.set(k, j); np.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); nuv.push(uv[i * 2], uv[i * 2 + 1]); }
      idx.push(j);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(np, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(nuv, 2));
    g.setIndex(idx); return g;
  },
};
export { Part };
