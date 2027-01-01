// Geometry toolkit + batching + materials for props.js.
// Every prop is built as a template (Tpl) of parts, one per material type; placements are baked into world-space
// merged meshes per (layer, material, shadow, chunk) so that 80 kinds cost only a few dozen draw calls.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const V3 = THREE.Vector3;
const _c = new THREE.Color();

// ------------------------------------------------------------------ noise (JS)
function hash3(x, y, z) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let xf = x - xi, yf = y - yi, zf = z - zi;
  xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), xf), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), xf), yf),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), xf), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), xf), yf), zf);
}
export function fbm3(x, y, z, o = 3) { let s = 0, a = .5, t = 0; for (let i = 0; i < o; i++) { s += a * noise3(x, y, z); t += a; a *= .5; x *= 2.03; y *= 2.03; z *= 2.03; } return s / t; }

// ------------------------------------------------------------------ colours
export function col(hex) { _c.set(hex); return [_c.r, _c.g, _c.b]; } // linear
export function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
export function mulc(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }

// ------------------------------------------------------------------ primitive builders (all return indexed BufferGeometry)
export function lathe(prof, segs = 14, phi0 = 0, len = Math.PI * 2) {
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), segs, phi0, len);
  g.computeVertexNormals(); return g;
}
// tube along points / curve with radius function rad(t); uv = (t, around)
export function tube(pts, rad, tubular = 12, radial = 6) {
  const curve = pts.getPointAt ? pts : new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, tubular, 1, radial, false), p = g.attributes.position, c = new V3();
  for (let j = 0; j <= tubular; j++) { const t = j / tubular; curve.getPointAt(t, c); const r = typeof rad === 'function' ? rad(t) : rad;
    for (let k = 0; k <= radial; k++) { const i = j * (radial + 1) + k; p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r); } }
  g.computeVertexNormals(); return g;
}
// deformed sphere
export function blob(sx, sy, sz, detail = 2, amp = .15, seed = 0, freq = 1.6, flatBottom = null) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + amp * (fbm3(x * freq + seed, y * freq + seed * 1.3, z * freq - seed, 3) - .5) * 2;
    x *= n * sx; y *= n * sy; z *= n * sz; if (flatBottom !== null && y < flatBottom * sy) y = flatBottom * sy + (y - flatBottom * sy) * .15;
    p.setXYZ(i, x, y, z); uv[i * 2] = Math.atan2(z, x) / 6.283 + .5; uv[i * 2 + 1] = y; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
export function sphere(r, w = 8, h = 6) { return new THREE.SphereGeometry(r, w, h); }
export function ico(r, d = 0) { let g = new THREE.IcosahedronGeometry(r, d); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g); g.computeVertexNormals(); return g; }
// rounded / chipped box
export function rbox(w, h, d, seg = 3, chip = .08, seed = 0) {
  let g = new THREE.BoxGeometry(w, h, d, seg, seg, seg); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const p = g.attributes.position, m = Math.min(w, h, d);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const e = (Math.abs(x) / (w / 2) > .99) + (Math.abs(y) / (h / 2) > .99) + (Math.abs(z) / (d / 2) > .99);
    const n = (fbm3(x * 4 + seed, y * 4, z * 4 - seed, 3) - .5) * chip * m * (e >= 2 ? 2.2 : 1);
    const l = Math.hypot(x, y, z) || 1; p.setXYZ(i, x + x / l * n, y + y / l * n, z + z / l * n); }
  const uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) + p.getZ(i); uv[i * 2 + 1] = p.getY(i); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
// curved leaf strip textured with an atlas cell. Base at origin, grows along +z, up is +y.
// rise: initial pitch (rad), droop: pitch change along length (rad), fold: V-fold (edges up, fraction of width), twist (rad)
export function leaf(uvr, L, Wd, o = {}) {
  const segs = o.segs || 6, rise = o.rise ?? .5, droop = o.droop ?? 1, fold = o.fold ?? .15, twist = o.twist || 0, curl = o.curl || 0;
  const pos = [], uv = [], aw = [], idx = []; let y = 0, z = 0;
  for (let i = 0; i <= segs; i++) { const t = i / segs, th = rise - droop * t;
    if (i) { const st = L / segs; y += Math.sin(th) * st; z += Math.cos(th) * st; }
    const ct = Math.cos(twist * t), stw = Math.sin(twist * t);
    for (let s = -1; s <= 1; s++) { let x = s * Wd / 2, yy = Math.abs(s) * fold * Wd * .5 - (s ? curl * Wd * .5 * t : 0);
      const X = x * ct - yy * stw, Y = x * stw + yy * ct;
      pos.push(X, y + Y, z); uv.push(uvr.u0 + (uvr.u1 - uvr.u0) * (s + 1) / 2, uvr.v0 + (uvr.v1 - uvr.v0) * t); aw.push(t); } }
  for (let i = 0; i < segs; i++) for (let s = 0; s < 2; s++) { const a = i * 3 + s, b = a + 1, c = a + 3, d = a + 4; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aw', new THREE.Float32BufferAttribute(aw, 1)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// flat card in the XZ plane (faces +y), centred; cup >0 lifts the rim
export function card(uvr, w, h = w, cup = 0, seg = 2) {
  const g = new THREE.PlaneGeometry(w, h, seg, seg); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, cup * ((x / (w / 2)) ** 2 + (z / (h / 2)) ** 2) * Math.min(w, h) * .25);
    uv.setXY(i, uvr.u0 + (uvr.u1 - uvr.u0) * uv.getX(i), uvr.v0 + (uvr.v1 - uvr.v0) * uv.getY(i)); }
  g.computeVertexNormals(); return g;
}
// vertical card (faces +z), bottom at y=0
export function vcard(uvr, w, h, seg = 1) {
  const g = new THREE.PlaneGeometry(w, h, 1, seg); g.translate(0, h / 2, 0); const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uvr.u0 + (uvr.u1 - uvr.u0) * uv.getX(i), uvr.v0 + (uvr.v1 - uvr.v0) * uv.getY(i));
  return g;
}
// solid leaf / petal with an outline function (no texture): wf(t) = half width
export function solidLeaf(L, wf, o = {}) {
  const segs = o.segs || 8, across = o.across || 4, rise = o.rise ?? .3, droop = o.droop ?? .6, fold = o.fold ?? .1;
  const pos = [], idx = []; let y = 0, z = 0;
  for (let i = 0; i <= segs; i++) { const t = i / segs, th = rise - droop * t; if (i) { y += Math.sin(th) * L / segs; z += Math.cos(th) * L / segs; }
    const hw = wf(t); for (let s = 0; s <= across; s++) { const u = s / across * 2 - 1; pos.push(u * hw, y + Math.abs(u) * fold * hw, z); } }
  for (let i = 0; i < segs; i++) for (let s = 0; s < across; s++) { const a = i * (across + 1) + s, b = a + 1, c = a + across + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// thin 4-sided pyramid wedge pointing +z (pine-cone scales etc.)
export function wedge(w, h, l) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, 0, w / 2, 0, 0, w / 2, h, 0, -w / 2, h, 0, 0, h * .4, l], 3));
  g.setIndex([0, 2, 1, 0, 3, 2, 0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]); g.computeVertexNormals(); return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new V3(), _p = new V3();
export function mx(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, order = 'YXZ') {
  _e.set(rx, ry, rz, order); _q.setFromEuler(_e); _p.set(x, y, z); if (typeof s === 'number') _s.set(s, s, s); else _s.copy(s);
  return new THREE.Matrix4().compose(_p, _q, _s);
}
// matrix that maps +z to direction d (normalized), with a roll, at position p
export function mxDir(p, d, roll = 0, s = 1) {
  const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 0, 1), d.clone().normalize());
  if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), roll));
  return new THREE.Matrix4().compose(p, q, typeof s === 'number' ? new V3(s, s, s) : s);
}

// ------------------------------------------------------------------ template
class Part { constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.m = []; this.i = []; } }
export class Tpl {
  constructor() { this.parts = {}; this.r = .5; }
  // o: c colour ([r,g,b] linear | hex | fn(x,y,z,nx,ny,nz,u,v)->[r,g,b]), a (bump / moss amount 0..1), r roughness, met metalness,
  // e emissive, w wind weight (number, or multiplied with geometry attribute 'aw'), m Matrix4 applied first, uvs uv scale
  add(mat, geo, o = {}) {
    if (o.m) geo.applyMatrix4(o.m);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const P = this.parts[mat] || (this.parts[mat] = new Part()), base = P.p.length / 3;
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, aw = geo.attributes.aw;
    const cf = typeof o.c === 'function' ? o.c : null, cc = cf ? null : (Array.isArray(o.c) ? o.c : col(o.c ?? 0xffffff));
    const a = o.a ?? .5, r = o.r ?? .8, met = o.met ?? 0, e = o.e ?? 0, w = o.w ?? 0, us = o.uvs || 1, wf = typeof w === 'function' ? w : null;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
      const u = uv ? uv.getX(i) : 0, v = uv ? uv.getY(i) : 0;
      P.p.push(x, y, z); P.n.push(nx, ny, nz); P.uv.push(u * us, v * us);
      const C = cf ? cf(x, y, z, nx, ny, nz, u, v) : cc; P.c.push(C[0], C[1], C[2], C[3] ?? a);
      P.m.push(r, met, e, wf ? wf(x, y, z) : (aw ? (o.w0 || 0) + aw.getX(i) * w : w));
    }
    if (geo.index) { const ix = geo.index.array; for (let k = 0; k < ix.length; k++) P.i.push(ix[k] + base); }
    else for (let k = 0; k < pos.count; k++) P.i.push(base + k);
    geo.dispose();
    return this;
  }
  done() { // freeze to typed arrays
    let rmax = 0;
    for (const k in this.parts) { const P = this.parts[k];
      P.p = new Float32Array(P.p); P.n = new Float32Array(P.n); P.uv = new Float32Array(P.uv); P.c = new Float32Array(P.c); P.m = new Float32Array(P.m); P.i = new Uint32Array(P.i);
      for (let i = 0; i < P.p.length; i += 3) rmax = Math.max(rmax, Math.hypot(P.p[i], P.p[i + 1], P.p[i + 2])); }
    this.r = rmax; return this;
  }
  get verts() { let n = 0; for (const k in this.parts) n += this.parts[k].p.length / 3; return n; }
}

// ------------------------------------------------------------------ batches
export class Batch {
  constructor(key, mat, layer, shadow, cx, cz, size) { Object.assign(this, { key, mat, layer, shadow, cx, cz, size }); this.items = []; this.nv = 0; this.ni = 0; }
  push(part, M, tint) { this.items.push(part, M, tint); this.nv += part.p.length / 3; this.ni += part.i.length; }
  build() {
    const nv = this.nv, P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = new Uint16Array(nv * 4), A = new Uint8Array(nv * 4);
    const I = nv > 65535 ? new Uint32Array(this.ni) : new Uint16Array(this.ni), nm = new THREE.Matrix3();
    let v = 0, ii = 0;
    for (let k = 0; k < this.items.length; k += 3) {
      const part = this.items[k], M = this.items[k + 1], t = this.items[k + 2], e = M.elements; nm.getNormalMatrix(M); const n = nm.elements;
      const pc = part.p.length / 3;
      for (let i = 0; i < pc; i++) {
        const x = part.p[i * 3], y = part.p[i * 3 + 1], z = part.p[i * 3 + 2];
        P[(v + i) * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[(v + i) * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[(v + i) * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        const a = part.n[i * 3], b = part.n[i * 3 + 1], c = part.n[i * 3 + 2];
        let nx = n[0] * a + n[3] * b + n[6] * c, ny = n[1] * a + n[4] * b + n[7] * c, nz = n[2] * a + n[5] * b + n[8] * c; const l = Math.hypot(nx, ny, nz) || 1;
        N[(v + i) * 3] = nx / l; N[(v + i) * 3 + 1] = ny / l; N[(v + i) * 3 + 2] = nz / l;
        U[(v + i) * 2] = part.uv[i * 2]; U[(v + i) * 2 + 1] = part.uv[i * 2 + 1];
        for (let q = 0; q < 3; q++) C[(v + i) * 4 + q] = Math.min(65535, Math.max(0, part.c[i * 4 + q] * t[q] * 65535));
        C[(v + i) * 4 + 3] = Math.min(65535, Math.max(0, part.c[i * 4 + 3] * 65535));
        for (let q = 0; q < 4; q++) A[(v + i) * 4 + q] = Math.min(255, Math.max(0, part.m[i * 4 + q] * 255));
      }
      for (let q = 0; q < part.i.length; q++) I[ii++] = part.i[q] + v;
      v += pc;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.setAttribute('color', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aMat', new THREE.BufferAttribute(A, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); this.items = null; return g;
  }
}

// ------------------------------------------------------------------ materials
const FRAG_COMMON = /* glsl */`
varying vec4 vMat; varying vec3 vWP; varying vec3 vWN; varying vec2 vUv2; uniform float uTime;
float ps_h(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ps_n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(ps_h(i), ps_h(i + vec3(1,0,0)), f.x), mix(ps_h(i + vec3(0,1,0)), ps_h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(ps_h(i + vec3(0,0,1)), ps_h(i + vec3(1,0,1)), f.x), mix(ps_h(i + vec3(0,1,1)), ps_h(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
const BUMP = /* glsl */`
#include <normal_fragment_maps>
{ float fadeB = 1. - smoothstep(1.2, 8., length(vViewPosition)); float hh = hgt * fadeB;
  vec3 sp = -vViewPosition; vec3 sx = dFdx(sp), sy = dFdy(sp); vec2 dH = vec2(dFdx(hh), dFdy(hh));
  vec3 R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1) * faceDirection;
  vec3 gr = sign(det) * (dH.x * R1 + dH.y * R2); normal = normalize(abs(det) * normal - gr); }
`;
const COLOR = {
  solid: `diffuseColor.rgb *= vColor.rgb; float bA = vColor.a;
    float dn = ps_n(vWP * 55.) * .55 + ps_n(vWP * 210.) * .45;
    diffuseColor.rgb *= 1. + (dn - .5) * .5 * bA; float hgt = dn * bA * .0016;`,
  rock: `vec3 bw = pow(abs(vWN), vec3(4.)); bw /= dot(bw, vec3(1.)); float ts = 1.3;
    vec3 tc = texture2D(map, vWP.zy * ts).rgb * bw.x + texture2D(map, vWP.xz * ts).rgb * bw.y + texture2D(map, vWP.xy * ts).rgb * bw.z;
    vec3 colr = tc * vColor.rgb * 1.7;
    float mz = vColor.a * smoothstep(.3, .95, vWN.y + (ps_n(vWP * 2.1) - .5) * 1.3 + (ps_n(vWP * 9.) - .5) * .5);
    float moss = smoothstep(.3, .6, mz);
    vec3 mc = mix(vec3(.045, .07, .012), vec3(.12, .15, .035), ps_n(vWP * 23.)) * (.75 + .5 * ps_n(vWP * 160.));
    mc = mix(mc, vec3(.11, .09, .04), smoothstep(.6, .8, ps_n(vWP * 4.3)) * .6);
    diffuseColor.rgb = mix(colr, mc, moss);
    float hgt = dot(tc, vec3(.33)) * .009 * (1. - moss) + moss * (ps_n(vWP * 140.) * .0025 + ps_n(vWP * 420.) * .0012);`,
  bark: `float mz = vColor.a * smoothstep(.1, .9, vWN.y + (ps_n(vWP * 3.) - .5) * 1.3);
    float moss = smoothstep(.3, .6, mz);
    vec3 mc = mix(vec3(.045, .075, .012), vec3(.12, .16, .035), ps_n(vWP * 23.)) * (.75 + .5 * ps_n(vWP * 160.));
    diffuseColor.rgb = mix(diffuseColor.rgb * vColor.rgb * 1.5, mc, moss); float hgt = moss * ps_n(vWP * 160.) * .003;`,
  leaf: `if (vColor.a > .75) diffuseColor.rgb = vec3(dot(sampledDiffuseColor.rgb, vec3(.3, .59, .11))) * 1.8 * vColor.rgb; else diffuseColor.rgb *= vColor.rgb; float hgt = dot(sampledDiffuseColor.rgb, vec3(.3, .6, .1)) * .0012;`,
  water: `float flow = vMat.y * 6.; float foam = vMat.z;
    float f1 = ps_n(vec3(vUv2.x * 26., vUv2.y * 7. + uTime * flow * 4., uTime * .4)) ;
    float f2 = ps_n(vec3(vWP.xz * 12., uTime * .5)) * .6 + ps_n(vec3(vWP.xz * 31., uTime * .9)) * .4;
    float hgt = flow > .01 ? f1 * .006 : f2 * .0012;
    float fm = clamp(foam * (.35 + f1 * .9) + (flow > .01 ? smoothstep(.55, .8, f1) * .6 : 0.), 0., 1.);
    diffuseColor.rgb = mix(vColor.rgb, vec3(.78, .82, .8), fm); diffuseColor.a = clamp(vColor.a + fm * .4, 0., 1.);`,
  web: `diffuseColor *= vec4(vColor.rgb, 1.); float hgt = 0.;`,
};
export function makeMat(type, world, tex) {
  const opts = { vertexColors: true, roughness: 1, metalness: 0 };
  if (type === 'rock') opts.map = world.tex.rock.map;
  if (type === 'bark') { opts.map = world.tex.bark.map; opts.normalMap = world.tex.bark.normal; opts.normalScale = new THREE.Vector2(1.2, 1.2); }
  if (type === 'leaf') Object.assign(opts, { map: tex.atlas, alphaTest: .5, side: THREE.DoubleSide });
  if (type === 'water') Object.assign(opts, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  if (type === 'web') Object.assign(opts, { map: tex.web, transparent: true, depthWrite: false, side: THREE.DoubleSide, alphaTest: .01 });
  const m = new THREE.MeshStandardMaterial(opts), u = world.uniforms;
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = u.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMat; varying vec4 vMat; varying vec3 vWP; varying vec3 vWN; varying vec2 vUv2; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMat = aMat; vUv2 = uv;
        float wv = aMat.w;
        if (wv > 0.) { vec3 w0 = (modelMatrix * vec4(position, 1.)).xyz; float ph = w0.x * .8 + w0.z * .6;
          transformed.x += (sin(uTime * 1.7 + ph) * .6 + sin(uTime * 3.3 + ph * 2.1) * .25) * wv * .07;
          transformed.z += cos(uTime * 1.4 + ph * 1.3) * .5 * wv * .05;
          transformed.y += sin(uTime * 2.3 + ph) * wv * .012; }
        vWP = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);`);
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_COMMON);
    if (type === 'rock') f = f.replace('#include <map_fragment>', '');
    f = f.replace('#include <color_fragment>', COLOR[type])
      .replace('#include <roughnessmap_fragment>', type === 'rock' ? 'float roughnessFactor = mix(vMat.x, .95, moss);' : 'float roughnessFactor = max(.02, vMat.x);')
      .replace('#include <metalnessmap_fragment>', type === 'water' ? 'float metalnessFactor = 0.;' : 'float metalnessFactor = vMat.y;')
      .replace('#include <normal_fragment_maps>', BUMP)
      .replace('#include <emissivemap_fragment>', type === 'solid' ? 'totalEmissiveRadiance += vColor.rgb * vMat.z * 2.2 * (.78 + .22 * sin(uTime * 1.1 + vWP.x * 4. + vWP.z * 3.));'
        : type === 'leaf' ? 'totalEmissiveRadiance += diffuseColor.rgb * .07;' : type === 'web' ? 'totalEmissiveRadiance += diffuseColor.rgb * .22;' : '');
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'props_' + type;
  return m;
}
