// Organic body builder: sweeps a superellipse cross-section along the local Z axis (tail at -z, head at +z).
// Keys give the half-width, half-height, vertical offset and "squareness" of the body at each z; they are
// interpolated with a smooth Catmull-Rom so bodies have no kinks. Optional bones give skin weights.
import * as THREE from 'three';

function cr(p0, p1, p2, p3, t) { // Catmull-Rom
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
export function profile(keys) {
  // keys: [{z, w, h, y=0, sq=2, belly=1, bend=0 (x offset)}] sorted by z ascending
  const K = keys.map(k => ({ y: 0, sq: 2, belly: 1, x: 0, ...k }));
  return (z) => {
    if (z <= K[0].z) return { ...K[0] };
    if (z >= K[K.length - 1].z) return { ...K[K.length - 1] };
    let i = 0; while (i < K.length - 2 && z > K[i + 1].z) i++;
    const a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], d = K[Math.min(K.length - 1, i + 2)];
    const t = (z - b.z) / (c.z - b.z);
    const o = { z };
    for (const f of ['w', 'h', 'y', 'sq', 'belly', 'x']) o[f] = cr(a[f], b[f], c[f], d[f], t);
    o.w = Math.max(o.w, 1e-4); o.h = Math.max(o.h, 1e-4);
    return o;
  };
}

/**
 * sweep({ keys, seg=64, rad=24, bones=[z...], noise=(x,y,z)=>offset }) -> BufferGeometry
 * Adds attribute `along` (0 tail .. 1 head).
 */
export function sweep(o) {
  const P = profile(o.keys);
  const z0 = o.keys[0].z, z1 = o.keys[o.keys.length - 1].z;
  const seg = o.seg || 64, rad = o.rad || 24;
  const pos = [], along = [], idx = [], sIdx = [], sW = [];
  const bones = o.bones;
  const weights = (z) => {
    if (!bones) return null;
    if (z <= bones[0]) return [0, 0, 1, 0];
    for (let i = 0; i < bones.length - 1; i++) {
      if (z <= bones[i + 1]) { const t = (z - bones[i]) / (bones[i + 1] - bones[i]); const s = t * t * (3 - 2 * t); return [i, i + 1, 1 - s, s]; }
    }
    return [bones.length - 1, 0, 1, 0];
  };
  const pushV = (x, y, z) => {
    pos.push(x, y, z); along.push((z - z0) / (z1 - z0));
    const w = weights(z); if (w) { sIdx.push(w[0], w[1], 0, 0); sW.push(w[2], w[3], 0, 0); }
  };
  // tail cap point
  const pa = P(z0); pushV(pa.x, pa.y, z0 - 1e-4);
  for (let i = 0; i <= seg; i++) {
    // denser near the ends so the rounded caps stay smooth
    const u = i / seg, tt = 0.5 - 0.5 * Math.cos(u * Math.PI);
    const z = z0 + (z1 - z0) * (0.35 * u + 0.65 * tt);
    const p = P(z);
    for (let j = 0; j < rad; j++) {
      const a = (j / rad) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a), e = 2 / p.sq;
      let x = p.w * Math.sign(c) * Math.pow(Math.abs(c), e);
      let y = p.h * Math.sign(s) * Math.pow(Math.abs(s), e);
      if (y < 0) y *= p.belly;
      let nx = x + p.x, ny = y + p.y, nz = z;
      if (o.noise) { const d = o.noise(nx, ny, nz, p); nx += d[0]; ny += d[1]; nz += d[2]; }
      pushV(nx, ny, nz);
    }
  }
  const pb = P(z1); pushV(pb.x, pb.y, z1 + 1e-4);
  const ring = (i) => 1 + i * rad;
  for (let j = 0; j < rad; j++) idx.push(0, ring(0) + (j + 1) % rad, ring(0) + j);
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) {
    const a = ring(i) + j, b = ring(i) + (j + 1) % rad, c = ring(i + 1) + j, d = ring(i + 1) + (j + 1) % rad;
    idx.push(a, b, d, a, d, c);
  }
  const last = pos.length / 3 - 1;
  for (let j = 0; j < rad; j++) idx.push(last, ring(seg) + j, ring(seg) + (j + 1) % rad);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  if (bones) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4)); }
  g.setIndex(idx);
  g.computeVertexNormals();
  fixNormals(g, (i, p, n) => {
    if (i === 0) return n.set(0, 0, -1);
    if (i === p.count - 1) return n.set(0, 0, 1);
    const ring = Math.floor((i - 1) / rad), pr = P(z0 + (z1 - z0) * (ring / seg));
    return n.set(p.getX(i) - pr.x, p.getY(i) - pr.y, 0.0001).normalize();
  });
  g.computeBoundingSphere();
  return g;
}
/** replace zero / NaN normals (degenerate triangles at pointed tips) so lighting never produces NaN */
export function fixNormals(g, fallback) {
  const n = g.attributes.normal, p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    v.fromBufferAttribute(n, i);
    const l = v.length();
    if (!(l > 0.5)) { fallback ? fallback(i, p, v) : v.set(0, 1, 0); if (!(v.length() > 0.5)) v.set(0, 1, 0); n.setXYZ(i, v.x, v.y, v.z); }
  }
  n.needsUpdate = true;
}

/** A tube along an arbitrary 3D path (legs, antennae, roots, whiskers). radius(t) in metres. */
export function tube(points, radius, seg = 12, rad = 8, closed = true) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => p.isVector3 ? p : new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(seg, false);
  const pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, c = curve.getPointAt(t), N = frames.normals[i], B = frames.binormals[i];
    const r = typeof radius === 'function' ? radius(t) : radius;
    for (let j = 0; j < rad; j++) {
      const a = j / rad * Math.PI * 2;
      pos.push(c.x + r * (Math.cos(a) * N.x + Math.sin(a) * B.x), c.y + r * (Math.cos(a) * N.y + Math.sin(a) * B.y), c.z + r * (Math.cos(a) * N.z + Math.sin(a) * B.z));
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) {
    const a = i * rad + j, b = i * rad + (j + 1) % rad, c = (i + 1) * rad + j, d = (i + 1) * rad + (j + 1) % rad;
    idx.push(a, b, d, a, d, c);
  }
  if (closed) {
    const s = curve.getPointAt(0), e = curve.getPointAt(1);
    const si = pos.length / 3; pos.push(s.x, s.y, s.z); const ei = si + 1; pos.push(e.x, e.y, e.z);
    for (let j = 0; j < rad; j++) { idx.push(si, (j + 1) % rad, j); idx.push(ei, seg * rad + j, seg * rad + (j + 1) % rad); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals(); fixNormals(g); g.computeBoundingSphere();
  return g;
}

/** Flat membrane between points (fins, webbing). pts: outline in local 2D (x,z) with thickness t. */
export function fin(outline, thick = 0.002, curl = null) {
  const shape = new THREE.Shape(outline.map(p => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.6, bevelSize: thick * 0.8, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -thick / 2);
  if (curl) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const d = curl(p.getX(i), p.getY(i)); p.setZ(i, p.getZ(i) + d); } g.computeVertexNormals(); }
  fixNormals(g, (i, p, v) => v.set(0, 0, 1));
  return g;
}

export const rand = (() => { let s = 12345; const f = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; f.seed = v => { s = v >>> 0; }; return f; })();
