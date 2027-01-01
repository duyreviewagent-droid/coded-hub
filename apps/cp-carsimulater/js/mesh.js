// Triangle accumulators (Mesh.swift) producing three.js BufferGeometry.
import * as THREE from '../three/three.module.js';
import { Noise } from './util.js';

export const M4 = {
  I: () => new THREE.Matrix4(),
  T: (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z),
  Tv: v => new THREE.Matrix4().makeTranslation(v.x, v.y, v.z),
  rotY: a => new THREE.Matrix4().makeRotationY(a),
  rotX: a => new THREE.Matrix4().makeRotationX(a),
  rotZ: a => new THREE.Matrix4().makeRotationZ(a),
  S: (x, y, z) => new THREE.Matrix4().makeScale(x, y, z),
  Q: q => new THREE.Matrix4().makeRotationFromQuaternion(q),
  mul: (...ms) => { const r = new THREE.Matrix4(); for (const m of ms) r.multiply(m); return r; },
};
export const V = (x, y, z) => new THREE.Vector3(x, y, z);

const _p = new THREE.Vector3(), _n = new THREE.Vector3();

export class MeshBuilder {
  constructor(colored = false) {
    this.p = []; this.n = []; this.uv = []; this.col = []; this.idx = [];
    this.colored = colored; this.tint = [1, 1, 1];
  }
  get isEmpty() { return this.idx.length === 0; }
  get count() { return this.p.length / 3; }
  v(x, y, z, nx, ny, nz, u = 0, w = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, w);
    if (this.colored) this.col.push(this.tint[0], this.tint[1], this.tint[2]);
    return this.p.length / 3 - 1;
  }
  vv(pos, nor, u = 0, w = 0) { return this.v(pos.x, pos.y, pos.z, nor.x, nor.y, nor.z, u, w); }
  /// transformed vertex: position by m, normal by m (normalized)
  vm(m, x, y, z, nx, ny, nz, u, w) {
    _p.set(x, y, z).applyMatrix4(m);
    _n.set(nx, ny, nz).transformDirection(m);
    return this.v(_p.x, _p.y, _p.z, _n.x, _n.y, _n.z, u, w);
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  pos(i) { return new THREE.Vector3(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]); }
  setN(i, v) { this.n[i * 3] = v.x; this.n[i * 3 + 1] = v.y; this.n[i * 3 + 2] = v.z; }

  flatQuad(a, b, c, d, uv0 = [0, 0], uv1 = [1, 1]) {
    const nn = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    const i0 = this.vv(a, nn, uv0[0], uv1[1]), i1 = this.vv(b, nn, uv1[0], uv1[1]), i2 = this.vv(c, nn, uv1[0], uv0[1]), i3 = this.vv(d, nn, uv0[0], uv0[1]);
    this.quad(i0, i1, i2, i3);
  }

  box(m, sx, sy, sz, uvScale = 0) {
    const h = [sx / 2, sy / 2, sz / 2];
    for (const [nn, u, w] of BOX_FACES) {
      const cx = nn[0] * h[0], cy = nn[1] * h[1], cz = nn[2] * h[2];
      const eu = [u[0] * h[0], u[1] * h[1], u[2] * h[2]], ew = [w[0] * h[0], w[1] * h[1], w[2] * h[2]];
      const su = uvScale > 0 ? Math.hypot(...eu) * 2 * uvScale : 1, sw = uvScale > 0 ? Math.hypot(...ew) * 2 * uvScale : 1;
      const P = (a, b) => [cx + eu[0] * a + ew[0] * b, cy + eu[1] * a + ew[1] * b, cz + eu[2] * a + ew[2] * b];
      const A = P(-1, -1), B = P(1, -1), C = P(1, 1), D = P(-1, 1);
      const i0 = this.vm(m, ...A, ...nn, 0, sw), i1 = this.vm(m, ...B, ...nn, su, sw);
      const i2 = this.vm(m, ...C, ...nn, su, 0), i3 = this.vm(m, ...D, ...nn, 0, 0);
      this.quad(i0, i1, i2, i3);
    }
  }

  /// Cylinder along +Y from 0 to h (cone/frustum when radii differ).
  cylinder(m, r0, r1, h, seg = 12, caps = true, vScale = 1) {
    const base = this.count;
    const slope = (r0 - r1) / h;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
      const l = Math.hypot(c, slope, s);
      this.vm(m, c * r0, 0, s * r0, c / l, slope / l, s / l, i / seg, h * vScale);
      this.vm(m, c * r1, h, s * r1, c / l, slope / l, s / l, i / seg, 0);
    }
    for (let i = 0; i < seg; i++) { const a = base + i * 2; this.quad(a, a + 1, a + 3, a + 2); }
    if (caps) {
      for (const [y, r, up] of [[0, r0, false], [h, r1, true]]) {
        if (r <= 0.001) continue;
        const ny = up ? 1 : -1;
        const c = this.vm(m, 0, y, 0, 0, ny, 0, 0.5, 0.5);
        const ring = [];
        for (let i = 0; i <= seg; i++) {
          const a = i / seg * 2 * Math.PI;
          ring.push(this.vm(m, Math.cos(a) * r, y, Math.sin(a) * r, 0, ny, 0, 0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5));
        }
        for (let i = 0; i < seg; i++) { if (up) this.tri(c, ring[i + 1], ring[i]); else this.tri(c, ring[i], ring[i + 1]); }
      }
    }
  }

  /// Lumpy low-poly ball displaced by noise.
  blob(m, r, seed, lump = 0.25, rings = 6, seg = 9) {
    const base = this.count;
    for (let j = 0; j <= rings; j++) {
      const th = j / rings * Math.PI;
      for (let i = 0; i <= seg; i++) {
        const ph = i / seg * 2 * Math.PI;
        const dx = Math.sin(th) * Math.cos(ph), dy = Math.cos(th), dz = Math.sin(th) * Math.sin(ph);
        const nz = lump ? Noise.perlin(dx * 1.7 + seed * 0.37, dy * 1.7 + dz * 1.3, seed) : 0;
        const rr = r * (1 + nz * lump) * (j === rings ? 0.85 : 1);
        const ny = dy + 0.25, nl = Math.hypot(dx, ny, dz);
        this.vm(m, dx * rr, dy * rr, dz * rr, dx / nl, ny / nl, dz / nl, i / seg * 2, j / rings * 2);
      }
    }
    const row = seg + 1;
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = base + j * row + i; this.quad(a, a + 1, a + row + 1, a + row); }
  }

  /// Cylinder between two points.
  limb(a, b, r0, r1, seg = 8) {
    const d = new THREE.Vector3().subVectors(b, a);
    const len = d.length();
    if (len < 1e-4) return;
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.divideScalar(len));
    this.cylinder(M4.mul(M4.Tv(a), M4.Q(q)), r0, r1, len, seg);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.colored) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
  mesh(mat) { return new THREE.Mesh(this.geometry(), mat); }
}
const BOX_FACES = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];

/// Several index lists sharing one vertex pool: one geometry with a group per part.
export class MultiMesh {
  constructor(parts) { this.mb = new MeshBuilder(); this.parts = Array.from({ length: parts }, () => []); }
  add(i, f) {
    const start = this.mb.idx.length;
    f(this.mb);
    const added = this.mb.idx.splice(start);
    for (const x of added) this.parts[i].push(x);
  }
  /// Returns { geo, used } where used[i] is the original part index of group i.
  geometry() {
    const g = new THREE.BufferGeometry();
    const mb = this.mb;
    g.setAttribute('position', new THREE.Float32BufferAttribute(mb.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(mb.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(mb.uv, 2));
    const all = [], used = [];
    this.parts.forEach((part, i) => {
      if (!part.length) return;
      g.addGroup(all.length, part.length, used.length);
      for (const x of part) all.push(x);
      used.push(i);
    });
    g.setIndex(mb.count > 65535 ? new THREE.Uint32BufferAttribute(all, 1) : new THREE.Uint16BufferAttribute(all, 1));
    g.computeBoundingSphere();
    return { geo: g, used };
  }
}
