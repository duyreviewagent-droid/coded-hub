// MeshBuilder: accumulates vertex-coloured triangles into one BufferGeometry (port of MeshBuilder.swift).
import * as THREE from '../three/three.module.js';

// ---- Bit-exact port of Util.swift's splitmix64 RNG (64-bit state kept as two uint32 halves) ----
function mulhi32(a, b) {
  const a0 = a & 0xffff, a1 = a >>> 16, b0 = b & 0xffff, b1 = b >>> 16;
  const p00 = a0 * b0, p01 = a0 * b1, p10 = a1 * b0, p11 = a1 * b1;
  const mid = (p00 >>> 16) + (p01 & 0xffff) + (p10 & 0xffff);
  return (p11 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16)) >>> 0;
}
const f32 = Math.fround;
/** Same sequence as the Mac app's RNG, so trees, towns, landmarks and clouds sit in the same places. */
export class RNG64 {
  /** seed: a non-negative number, a BigInt, or another RNG64's next() result. */
  constructor(seed) {
    if (typeof seed === 'bigint') { this.h = Number((seed >> 32n) & 0xffffffffn); this.l = Number(seed & 0xffffffffn); }
    else { const s = Math.max(0, Math.floor(seed)) || 0; this.h = Math.floor(s / 4294967296) >>> 0; this.l = s >>> 0; }
    this.zh = 0; this.zl = 0;
  }
  step() {
    // s &+= 0x9E3779B97F4A7C15
    let l = this.l + 0x7f4a7c15;
    const carry = l > 0xffffffff ? 1 : 0;
    l >>>= 0;
    const h = (this.h + 0x9e3779b9 + carry) >>> 0;
    this.h = h; this.l = l;
    let zh = h, zl = l;
    // z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
    zl = (zl ^ ((zl >>> 30) | (zh << 2))) >>> 0; zh = (zh ^ (zh >>> 30)) >>> 0;
    let nl = Math.imul(zl, 0x1ce4e5b9) >>> 0;
    let nh = (mulhi32(zl, 0x1ce4e5b9) + Math.imul(zl, 0xbf58476d) + Math.imul(zh, 0x1ce4e5b9)) >>> 0;
    zl = nl; zh = nh;
    // z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
    zl = (zl ^ ((zl >>> 27) | (zh << 5))) >>> 0; zh = (zh ^ (zh >>> 27)) >>> 0;
    nl = Math.imul(zl, 0x133111eb) >>> 0;
    nh = (mulhi32(zl, 0x133111eb) + Math.imul(zl, 0x94d049bb) + Math.imul(zh, 0x133111eb)) >>> 0;
    zl = nl; zh = nh;
    // z ^ (z >> 31)
    this.zl = (zl ^ ((zl >>> 31) | (zh << 1))) >>> 0; this.zh = (zh ^ (zh >>> 31)) >>> 0;
  }
  /** Full 64-bit value (BigInt) — only used as a seed for another RNG64. */
  next() { this.step(); return (BigInt(this.zh) << 32n) | BigInt(this.zl); }
  float() { this.step(); return f32((this.zh >>> 8) / 16777216); }
  range(a, b) { return f32(a + f32(f32(b - a) * this.float())); }
  chance(p) { return this.float() < p; }
  int(n) { this.step(); return ((this.zh % n) * (4294967296 % n) + (this.zl % n)) % n; }
}

/** Translation + yaw/pitch/roll (R = Ry·Rx·Rz) + scale → 12-number affine [m00 m01 m02 m10 m11 m12 m20 m21 m22 tx ty tz]. */
export function xform(p, yaw = 0, pitch = 0, roll = 0, scale = null) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  // Ry * Rx
  const a00 = cy, a01 = sy * sp, a02 = sy * cp;
  const a10 = 0, a11 = cp, a12 = -sp;
  const a20 = -sy, a21 = cy * sp, a22 = cy * cp;
  // (Ry*Rx) * Rz
  let m00 = a00 * cr + a01 * sr, m01 = -a00 * sr + a01 * cr, m02 = a02;
  let m10 = a10 * cr + a11 * sr, m11 = -a10 * sr + a11 * cr, m12 = a12;
  let m20 = a20 * cr + a21 * sr, m21 = -a20 * sr + a21 * cr, m22 = a22;
  if (scale) {
    m00 *= scale[0]; m10 *= scale[0]; m20 *= scale[0];
    m01 *= scale[1]; m11 *= scale[1]; m21 *= scale[1];
    m02 *= scale[2]; m12 *= scale[2]; m22 *= scale[2];
  }
  return [m00, m01, m02, m10, m11, m12, m20, m21, m22, p[0], p[1], p[2]];
}
export function xf(m, x, y, z) {
  return [m[0] * x + m[1] * y + m[2] * z + m[9], m[3] * x + m[4] * y + m[5] * z + m[10], m[6] * x + m[7] * y + m[8] * z + m[11]];
}

const T = (1 + Math.sqrt(5)) / 2;
const ICO = [[-1, T, 0], [1, T, 0], [-1, -T, 0], [1, -T, 0], [0, -1, T], [0, 1, T], [0, -1, -T], [0, 1, -T], [T, 0, -1], [T, 0, 1], [-T, 0, -1], [-T, 0, 1]]
  .map((v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; });
const ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];

export class MeshBuilder {
  constructor() { this.p = []; this.n = []; this.c = []; this.idx = []; this.count = 0; }
  get isEmpty() { return this.idx.length === 0; }

  vertex(p, n, c) {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.c.push(c[0], c[1], c[2]);
    return this.count++;
  }

  tri(a, b, c, col, center = null) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    let vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    if (center) {
      const mx = (a[0] + b[0] + c[0]) / 3 - center[0], my = (a[1] + b[1] + c[1]) / 3 - center[1], mz = (a[2] + b[2] + c[2]) / 3 - center[2];
      if (nx * mx + ny * my + nz * mz < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
    }
    const n = [nx, ny, nz];
    const i = this.vertex(a, n, col);
    this.vertex(b, n, col);
    this.vertex(c, n, col);
    this.idx.push(i, i + 1, i + 2);
  }

  quad(a, b, c, d, col, center = null) { this.tri(a, b, c, col, center); this.tri(a, c, d, col, center); }

  cone(m, radius, height, segments, color, rng, jitter = 0, base = true) {
    const apex = xf(m, rng.range(-jitter, jitter) * radius, height, rng.range(-jitter, jitter) * radius);
    const center = xf(m, 0, height * 0.3, 0);
    const bc = xf(m, 0, 0, 0);
    const ring = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const r = radius * (1 + rng.range(-jitter, jitter));
      ring.push(xf(m, Math.cos(a) * r, rng.range(-jitter, jitter) * height * 0.2, Math.sin(a) * r));
    }
    const dark = [color[0] * 0.6, color[1] * 0.6, color[2] * 0.6];
    for (let i = 0; i < segments; i++) {
      const p0 = ring[i], p1 = ring[(i + 1) % segments];
      this.tri(p0, p1, apex, color, center);
      if (base) this.tri(p0, p1, bc, dark, center);
    }
  }

  cylinder(m, radius, height, segments, color, topRadius = null, cap = true) {
    const tr = topRadius ?? radius;
    const center = xf(m, 0, height * 0.5, 0);
    const top = xf(m, 0, height, 0);
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const b0 = xf(m, c0 * radius, 0, s0 * radius), b1 = xf(m, c1 * radius, 0, s1 * radius);
      const t0 = xf(m, c0 * tr, height, s0 * tr), t1 = xf(m, c1 * tr, height, s1 * tr);
      this.quad(b0, b1, t1, t0, color, center);
      if (cap) this.tri(t0, t1, top, color, center);
    }
  }

  box(m, s, color, top = null, bottom = false) {
    const hx = s[0] / 2, hy = s[1] / 2, hz = s[2] / 2;
    const p = (x, y, z) => xf(m, x * hx, y * hy, z * hz);
    const c = xf(m, 0, 0, 0);
    const k = (f) => [color[0] * f, color[1] * f, color[2] * f];
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), color, c);
    this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, 1, -1), p(-1, 1, -1), k(0.85), c);
    this.quad(p(1, -1, -1), p(1, -1, 1), p(1, 1, 1), p(1, 1, -1), k(0.92), c);
    this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), k(0.8), c);
    this.quad(p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1), top || color, c);
    if (bottom) this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), color, c);
  }

  roof(m, s, color) {
    const hx = s[0] / 2, hz = s[2] / 2;
    const p = (x, y, z) => xf(m, x, y, z);
    const c = xf(m, 0, s[1] * 0.3, 0);
    const e = 0.6;
    const a = p(-hx - e, 0, -hz - e), b = p(hx + e, 0, -hz - e);
    const cc = p(hx + e, 0, hz + e), d = p(-hx - e, 0, hz + e);
    const r0 = p(-hx - e, s[1], 0), r1 = p(hx + e, s[1], 0);
    this.quad(a, b, r1, r0, color, c);
    this.quad(d, cc, r1, r0, [color[0] * 0.8, color[1] * 0.8, color[2] * 0.8], c);
    const wall = [0.85, 0.82, 0.75];
    this.tri(p(-hx, 0, -hz), p(-hx, 0, hz), p(-hx, s[1] * 0.92, 0), wall, c);
    this.tri(p(hx, 0, -hz), p(hx, 0, hz), p(hx, s[1] * 0.92, 0), wall, c);
  }

  blob(m, radius, color, rng, jitter = 0.18, shadeVar = 0.12) {
    const pts = ICO.map((v) => {
      const k = 1 + rng.range(-jitter, jitter);
      return xf(m, v[0] * radius[0] * k, v[1] * radius[1] * k, v[2] * radius[2] * k);
    });
    const c = xf(m, 0, 0, 0);
    for (const f of ICO_F) {
      const s = 1 + rng.range(-shadeVar, shadeVar);
      this.tri(pts[f[0]], pts[f[1]], pts[f[2]], [color[0] * s, color[1] * s, color[2] * s], c);
    }
  }

  /** Smooth lofted surface from rings of points (shared vertices). */
  tube(rings, colors, capStart = true, capEnd = true) {
    const nr = rings.length, np = rings[0].length;
    const base = this.count;
    const cent = rings.map((r) => {
      const s = [0, 0, 0];
      for (const p of r) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; }
      return [s[0] / r.length, s[1] / r.length, s[2] / r.length];
    });
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const len = (a) => Math.hypot(a[0], a[1], a[2]);
    const normals = [];
    for (let r = 0; r < nr; r++) {
      for (let p = 0; p < np; p++) {
        const prevR = rings[Math.max(r - 1, 0)][p], nextR = rings[Math.min(r + 1, nr - 1)][p];
        const prevP = rings[r][(p - 1 + np) % np], nextP = rings[r][(p + 1) % np];
        let n = cross(sub(nextR, prevR), sub(nextP, prevP));
        const out = sub(rings[r][p], cent[r]);
        if (len(n) < 1e-7) n = out;
        const l = len(n) || 1;
        n = [n[0] / l, n[1] / l, n[2] / l];
        if (dot(n, out) < 0) n = [-n[0], -n[1], -n[2]];
        normals.push(n);
        this.vertex(rings[r][p], n, colors[r][p]);
      }
    }
    const P = (i) => rings[Math.floor(i / np)][i % np];
    for (let r = 0; r < nr - 1; r++) {
      for (let p = 0; p < np; p++) {
        const ia = r * np + p, ib = r * np + ((p + 1) % np), ic = (r + 1) * np + p, id = (r + 1) * np + ((p + 1) % np);
        const fn = cross(sub(P(ib), P(ia)), sub(P(ic), P(ia)));
        const na = normals[ia], nd = normals[id];
        const a = base + ia, b = base + ib, c = base + ic, d = base + id;
        if (dot(fn, [na[0] + nd[0], na[1] + nd[1], na[2] + nd[2]]) >= 0) this.idx.push(a, b, c, b, d, c);
        else this.idx.push(a, c, b, b, c, d);
      }
    }
    const cap = (r, other) => {
      const ctr = cent[r];
      let n = sub(ctr, cent[other]);
      const l = len(n);
      if (l < 1e-7) return;
      n = [n[0] / l, n[1] / l, n[2] / l];
      const col = colors[r][0];
      for (let p = 0; p < np; p++) {
        const a = rings[r][p], b = rings[r][(p + 1) % np];
        const fn = cross(sub(b, a), sub(ctr, a));
        if (len(fn) < 1e-9) continue;
        const i = this.vertex(a, n, col);
        if (dot(fn, n) >= 0) { this.vertex(b, n, col); this.vertex(ctr, n, col); } else { this.vertex(ctr, n, col); this.vertex(b, n, col); }
        this.idx.push(i, i + 1, i + 2);
      }
    };
    if (capStart) cap(0, 1);
    if (capEnd) cap(nr - 1, nr - 2);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    const n = new Int8Array(this.n.length);
    for (let i = 0; i < n.length; i++) n[i] = Math.round(Math.max(-1, Math.min(1, this.n[i])) * 127);
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true));
    const c = new Uint8Array(this.c.length);
    for (let i = 0; i < c.length; i++) c[i] = Math.round(Math.max(0, Math.min(1, this.c[i])) * 255);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3, true));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }

  mesh(material) { return new THREE.Mesh(this.geometry(), material); }
}

/** Bakes a static group of meshes into one vertex-coloured mesh (one draw call). */
export function bakeStatic(root, roughness = 0.5, metalness = 0) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const P = [], N = [], C = [];
  const v = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Matrix4(), nm = new THREE.Matrix3();
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (let q = o; q && q !== root; q = q.parent) if (!q.visible) return;
    m.multiplyMatrices(inv, o.matrixWorld);
    nm.getNormalMatrix(m);
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color;
    const mc = o.material.color || new THREE.Color(1, 1, 1);
    const vc = o.material.vertexColors && col;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z);
      const r = vc ? col.getX(i) : 1, gg = vc ? col.getY(i) : 1, b = vc ? col.getZ(i) : 1;
      C.push(mc.r * r, mc.g * gg, mc.b * b);
    }
    if (g !== o.geometry) g.dispose();
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const ni = new Int8Array(N.length); for (let i = 0; i < N.length; i++) ni[i] = Math.round(N[i] * 127);
  g.setAttribute('normal', new THREE.BufferAttribute(ni, 3, true));
  const ci = new Uint8Array(C.length); for (let i = 0; i < C.length; i++) ci[i] = Math.round(Math.max(0, Math.min(1, C[i])) * 255);
  g.setAttribute('color', new THREE.BufferAttribute(ci, 3, true));
  g.computeBoundingSphere();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness }));
}
