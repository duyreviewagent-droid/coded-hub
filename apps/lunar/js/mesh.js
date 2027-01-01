// MeshBuilder: accumulates vertices for custom geometry (port of Mesh.swift)
import * as THREE from 'three';
import { norm3, cross3, sub3, add3, mul3 } from './util.js';

export class MeshBuilder {
  constructor() { this.p = []; this.n = []; this.t = []; this.c = []; this.idx = []; }
  get count() { return this.p.length / 3; }
  get isEmpty() { return this.idx.length === 0; }

  v(pos, nor, uv = [0, 0], col = [1, 1, 1, 1]) {
    const i = this.count;
    this.p.push(pos[0], pos[1], pos[2]);
    this.n.push(nor[0], nor[1], nor[2]);
    this.t.push(uv[0], uv[1]);
    this.c.push(col[0], col[1], col[2], col[3] ?? 1);
    return i;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }

  /** Append another builder transformed by a THREE.Matrix4 (+ optional tint). */
  append(o, m, tint = [1, 1, 1, 1]) {
    const base = this.count;
    const e = m.elements;
    const P = this.p, N = this.n, T = this.t, C = this.c;
    for (let i = 0; i < o.count; i++) {
      const x = o.p[i * 3], y = o.p[i * 3 + 1], z = o.p[i * 3 + 2];
      P.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      const nx = o.n[i * 3], ny = o.n[i * 3 + 1], nz = o.n[i * 3 + 2];
      let ax = e[0] * nx + e[4] * ny + e[8] * nz, ay = e[1] * nx + e[5] * ny + e[9] * nz, az = e[2] * nx + e[6] * ny + e[10] * nz;
      const l = Math.hypot(ax, ay, az) || 1;
      N.push(ax / l, ay / l, az / l);
      T.push(o.t[i * 2], o.t[i * 2 + 1]);
      C.push(o.c[i * 4] * tint[0], o.c[i * 4 + 1] * tint[1], o.c[i * 4 + 2] * tint[2], o.c[i * 4 + 3] * tint[3]);
    }
    for (const k of o.idx) this.idx.push(k + base);
  }

  /** Surface of revolution around Y. profile = [[radius, y], ...]. */
  lathe(prof, seg, color, uvScale = [1, 1], offset = [0, 0, 0], jitter = null, colorFn = null) {
    const base = this.count;
    for (let i = 0; i < prof.length; i++) {
      const pr = prof[i];
      const a = prof[Math.max(i - 1, 0)], b = prof[Math.min(i + 1, prof.length - 1)];
      const dr = b[0] - a[0], dy = b[1] - a[1];
      let nx = dy, ny = -dr;
      const l = Math.hypot(nx, ny);
      if (l > 0) { nx /= l; ny /= l; } else { nx = 1; ny = 0; }
      for (let s = 0; s <= seg; s++) {
        const ang = s / seg * 2 * Math.PI;
        const dx = Math.cos(ang), dz = Math.sin(ang);
        const r = pr[0] * (1 + (jitter ? jitter(i, s % seg) : 0));
        const nor = norm3([nx * dx, ny, nx * dz]);
        this.v([offset[0] + dx * r, offset[1] + pr[1], offset[2] + dz * r], nor, [s / seg * uvScale[0], pr[1] * uvScale[1]], colorFn ? colorFn(i, s) : color);
      }
    }
    const row = seg + 1;
    for (let i = 0; i < prof.length - 1; i++) {
      for (let s = 0; s < seg; s++) {
        const a = base + i * row + s, b = a + 1, c = a + row, d = c + 1;
        this.tri(a, c, b); this.tri(b, c, d);
      }
    }
  }

  /** Thin tube along a polyline. */
  tube(pts, radius, seg = 5, color = [1, 1, 1, 1]) {
    if (pts.length < 2) return;
    const base = this.count;
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)];
      const dir = norm3(sub3(b, a));
      const up = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const u = norm3(cross3(dir, up)), w = cross3(dir, u);
      for (let s = 0; s <= seg; s++) {
        const ang = s / seg * 2 * Math.PI;
        const c = Math.cos(ang), sn = Math.sin(ang);
        const nor = [u[0] * c + w[0] * sn, u[1] * c + w[1] * sn, u[2] * c + w[2] * sn];
        this.v([pt[0] + nor[0] * radius, pt[1] + nor[1] * radius, pt[2] + nor[2] * radius], nor, [s / seg, i], color);
      }
    }
    const row = seg + 1;
    for (let i = 0; i < pts.length - 1; i++) {
      for (let s = 0; s < seg; s++) {
        const a = base + i * row + s, b = a + 1, c = a + row, d = c + 1;
        this.tri(a, b, c); this.tri(b, d, c);
      }
    }
  }

  icosphere(subdiv, center, scale, color, displace = null, colorFn = null) {
    const { v: verts, f: faces } = icosphere(subdiv);
    const base = this.count;
    const pos = verts.map(vv => {
      const d = 1 + (displace ? displace(vv) : 0);
      return [vv[0] * d * scale[0], vv[1] * d * scale[1], vv[2] * d * scale[2]];
    });
    const nor = pos.map(() => [0, 0, 0]);
    for (const f of faces) {
      const fn = cross3(sub3(pos[f[1]], pos[f[0]]), sub3(pos[f[2]], pos[f[0]]));
      for (const k of f) { nor[k][0] += fn[0]; nor[k][1] += fn[1]; nor[k][2] += fn[2]; }
    }
    for (let i = 0; i < pos.length; i++) {
      const nl = Math.hypot(...nor[i]);
      const nn = nl > 0 ? [nor[i][0] / nl, nor[i][1] / nl, nor[i][2] / nl] : verts[i];
      const col = colorFn ? colorFn(verts[i]) : color;
      this.v(add3(center, pos[i]), nn, [verts[i][0] * 0.5 + 0.5, verts[i][1] * 0.5 + 0.5], col);
    }
    for (const f of faces) this.tri(base + f[0], base + f[1], base + f[2]);
  }

  box(center, size, color, m = null) {
    const b = new MeshBuilder();
    const h = mul3(size, 0.5);
    const faces = [
      [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    for (const [nrm, u, w] of faces) {
      const cc = [nrm[0] * h[0], nrm[1] * h[1], nrm[2] * h[2]];
      const uu = [u[0] * h[0], u[1] * h[1], u[2] * h[2]], ww = [w[0] * h[0], w[1] * h[1], w[2] * h[2]];
      const P = (su, sw) => [center[0] + cc[0] + uu[0] * su + ww[0] * sw, center[1] + cc[1] + uu[1] * su + ww[1] * sw, center[2] + cc[2] + uu[2] * su + ww[2] * sw];
      const a = b.v(P(-1, -1), nrm, [0, 0], color), bb = b.v(P(1, -1), nrm, [1, 0], color);
      const c = b.v(P(1, 1), nrm, [1, 1], color), d = b.v(P(-1, 1), nrm, [0, 1], color);
      b.tri(a, bb, c); b.tri(a, c, d);
    }
    this.append(b, m || new THREE.Matrix4());
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 4));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const icoCache = {};
export function icosphere(sub) {
  if (icoCache[sub]) return icoCache[sub];
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm3);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < sub; s++) {
    const mid = new Map();
    const m = (a, b) => {
      const key = Math.min(a, b) * 100000 + Math.max(a, b);
      if (mid.has(key)) return mid.get(key);
      v.push(norm3(mul3(add3(v[a], v[b]), 0.5)));
      const i = v.length - 1; mid.set(key, i); return i;
    };
    const nf = [];
    for (const tr of f) {
      const a = m(tr[0], tr[1]), b = m(tr[1], tr[2]), c = m(tr[2], tr[0]);
      nf.push([tr[0], a, c], [tr[1], b, a], [tr[2], c, b], [a, b, c]);
    }
    f = nf;
  }
  return (icoCache[sub] = { v, f });
}

/** SceneKit-style euler (pitch x, yaw y, roll z) -> THREE.Euler. SceneKit composes yaw * pitch * roll. */
export function sceneEuler(x, y, z) { return new THREE.Euler(x, y, z, 'YXZ'); }
export function trs(t, yaw = 0, pitch = 0, roll = 0, s = [1, 1, 1]) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
  return new THREE.Matrix4().compose(new THREE.Vector3(...t), q, new THREE.Vector3(...s));
}
