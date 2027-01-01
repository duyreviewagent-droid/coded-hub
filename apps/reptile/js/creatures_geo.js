// Reptile-Seek creature geometry helpers: seamless swept limb tubes (rebuilt each frame from hip/knee/ankle),
// static swept tubes for toes, and species feet (anole lamellae toes, frog discs + webbing, chameleon mitten
// bundles, Komodo clawed hands). Units = body lengths. Every geometry carries a vec4 'pat' attribute
// (x = fraction along, y = theta 0..1, z = part, w = arc around) and 'uv' for the scale normal maps.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V3 = THREE.Vector3;
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- static tube along a polyline
// pts: [V3], radii: [r] (same length), flat: vertical squash of the section, part: pat.z
export function tubeGeo(pts, radii, part, tileLen, { flat = 1, rv = 8, capEnd = true, capStart = false, up = new V3(0, 1, 0) } = {}) {
  const n = pts.length, pos = [], nor = [], pat = [], uv = [], idx = [];
  let N = new V3(), T = new V3(), B = new V3();
  let arc = 0; const tot = pts.reduce((a, p, i) => a + (i ? p.distanceTo(pts[i - 1]) : 0), 0) || 1;
  const rMax = Math.max(...radii), around = Math.max(1, Math.round(6.283 * rMax / tileLen));
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    if (i === 0) { N.copy(up).addScaledVector(T, -up.dot(T)); if (N.lengthSq() < 1e-6) N.set(1, 0, 0).addScaledVector(T, -T.x); N.normalize(); }
    else { N.addScaledVector(T, -N.dot(T)).normalize(); arc += p.distanceTo(pts[i - 1]); }
    B.crossVectors(T, N);
    for (let j = 0; j <= rv; j++) {
      const a = j / rv * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), r = radii[i];
      // N is "up" of the section; squash it by 'flat'
      pos.push(p.x + (B.x * ca + N.x * sa * flat) * r, p.y + (B.y * ca + N.y * sa * flat) * r, p.z + (B.z * ca + N.z * sa * flat) * r);
      const nx = B.x * ca * flat + N.x * sa, ny = B.y * ca * flat + N.y * sa, nz = B.z * ca * flat + N.z * sa, l = Math.hypot(nx, ny, nz) || 1;
      nor.push(nx / l, ny / l, nz / l);
      pat.push(arc / tot, j / rv, part, Math.min(a, 6.2832 - a) * r);
      uv.push(arc / tileLen, j / rv * around);
    }
  }
  const R = rv + 1;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < rv; j++) { const a = i * R + j, b = a + 1, c = a + R, d = c + 1; idx.push(a, c, b, b, c, d); }
  const addCap = (i, dirSign) => { // rounded cap: one extra pole vertex
    const p = pts[i], t = new V3().subVectors(pts[i], pts[i - dirSign]).normalize(), r = radii[i], base = pos.length / 3;
    pos.push(p.x + t.x * r * .8, p.y + t.y * r * .8, p.z + t.z * r * .8); nor.push(t.x, t.y, t.z); pat.push(dirSign > 0 ? 1 : 0, 0, part, 0); uv.push(arc / tileLen, 0);
    for (let j = 0; j < rv; j++) { const a = i * R + j, b = a + 1; if (dirSign > 0) idx.push(b, a, base); else idx.push(a, b, base); }
  };
  if (capEnd) addCap(n - 1, 1);
  if (capStart) addCap(0, -1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('pat', new THREE.Float32BufferAttribute(pat, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
export function ellipsoid(r, sx, sy, sz, part, tileLen, ws = 12, hs = 8) {
  const g = new THREE.SphereGeometry(r, ws, hs); g.scale(sx, sy, sz);
  const p = g.attributes.position, n = p.count, pat = new Float32Array(n * 4), uv = g.attributes.uv;
  const around = Math.max(1, Math.round(6.283 * r * Math.max(sx, sz) / tileLen));
  for (let i = 0; i < n; i++) { pat[i * 4] = .5 + p.getZ(i) / (2 * r * sz); pat[i * 4 + 1] = uv.getX(i); pat[i * 4 + 2] = part; pat[i * 4 + 3] = uv.getX(i) * 6.283 * r; uv.setXY(i, uv.getX(i) * around, uv.getY(i) * around * .5); }
  g.setAttribute('pat', new THREE.BufferAttribute(pat, 4));
  return g;
}
function std(g) { const ng = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv', 'pat'].includes(k)) ng.deleteAttribute(k); return ng; }

// a digit: starts at the origin, heads along +Z rotated by yaw, curls down by 'curl' (radians over its length)
function digit(len, r0, r1, yaw, { pitch = 0, curl = 0, segs = 5, tip = null, part = 2, tileLen = .01, flat = .8, mid = 0, clawLen = 2.6, clawCurl = .7 } = {}) {
  const pts = [], radii = []; let p = new V3(), a = pitch;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push(p.clone()); radii.push(lerp(r0, r1, t) * (1 + mid * Math.sin(t * Math.PI)));
    a += curl / segs; p = p.clone().add(new V3(0, -Math.sin(a), Math.cos(a)).multiplyScalar(len / segs));
  }
  const parts = [tubeGeo(pts, radii, part, tileLen, { flat, rv: 7 })];
  const end = pts[segs], dir = new V3().subVectors(pts[segs], pts[segs - 1]).normalize();
  if (tip === 'disc') { const s = ellipsoid(r1 * 2.2, 1, .45, 1.05, 4, tileLen, 12, 6); s.translate(end.x, end.y - r1 * .5, end.z + r1 * .7); parts.push(s); }
  if (tip === 'claw' || tip === 'bigclaw') { // curved, laterally flattened claw
    const cl = r1 * (tip === 'bigclaw' ? 3.6 : clawLen), cp = [], cr = []; let q = end.clone().addScaledVector(dir, -r1 * .3), ca = Math.atan2(-dir.y, dir.z) - .15;
    for (let i = 0; i <= 4; i++) { cp.push(q.clone()); cr.push(r1 * (tip === 'bigclaw' ? .95 : .8) * (1 - i / 4.4)); ca += clawCurl / 4; q = q.clone().add(new V3(0, -Math.sin(ca), Math.cos(ca)).multiplyScalar(cl / 4)); }
    parts.push(tubeGeo(cp, cr, 3, tileLen, { flat: 1.35, rv: 6 }));
  }
  const g = mergeGeometries(parts.map(std));
  g.rotateY(yaw);
  return g;
}

// feet built with origin at the ankle/wrist, +Z = toes forward, +Y up. Units = body length.
export function footGeometry(kind, fl, tileLen) {
  const parts = [], tl = tileLen;
  const palm = (w, l, h, z = 0) => { const s = ellipsoid(1, w, h, l, 2, tl, 12, 8); s.translate(0, -h * .15, z + l * .55); parts.push(s); };
  if (kind === 'lizardF' || kind === 'lizardH') { // anole: long slender digits with widened lamellar pads, tiny claws
    const hind = kind === 'lizardH', L = fl;
    palm(L * .15, L * .3, L * .06);
    const lens = hind ? [.3, .5, .7, 1, .55] : [.34, .58, .74, .68, .48];
    lens.forEach((t, i) => {
      const yaw = (i - 2) * (hind ? .3 : .38) + (hind ? -.18 : 0) * 1;
      const g = digit(L * t * .82, L * .042, L * .022, yaw, { pitch: -.12, curl: .3, tip: 'claw', tileLen: tl, mid: .35, flat: .6 });
      g.translate((i - 2) * L * .045, 0, L * .42); parts.push(g);
    });
  } else if (kind === 'frogF' || kind === 'frogH') { // tree frog: slender digits, big orange discs, hind feet half webbed
    const hind = kind === 'frogH', L = fl;
    if (hind) { // long tarsus then the sole
      parts.push(tubeGeo([new V3(0, 0, 0), new V3(0, -L * .01, L * .2), new V3(0, -L * .02, L * .42)], [L * .055, L * .048, L * .045], 2, tl, { flat: .7, capStart: true }));
      palm(L * .07, L * .12, L * .035, L * .36);
    } else palm(L * .13, L * .18, L * .07);
    const n = hind ? 5 : 4, base = hind ? L * .5 : L * .2;
    const lens = hind ? [.24, .32, .4, .46, .36] : [.42, .5, .6, .48];
    const tips = [];
    for (let i = 0; i < n; i++) {
      const yaw = (i - (n - 1) / 2) * (hind ? .3 : .52) + (hind ? 0 : 0);
      const len = L * lens[i];
      const g = digit(len, L * .03, L * .022, yaw, { pitch: -.05, curl: .1, tip: 'disc', tileLen: tl, flat: .75 });
      g.translate((i - (n - 1) / 2) * L * .02, 0, base); parts.push(g);
      tips.push([base, yaw, len, (i - (n - 1) / 2) * L * .02]);
    }
    // webbing between neighbouring digits (thin membrane reaching about half way, deeper on the hind feet)
    const wp = [], wpat = [], wuv = [], wn = [];
    const reach = hind ? .62 : .35;
    for (let i = 0; i < n - 1; i++) {
      const [b0, y0, l0, x0] = tips[i], [b1, y1, l1, x1] = tips[i + 1];
      const P = (x, yaw, l, f) => new V3(x + Math.sin(yaw) * l * f, -L * .01, b0 + Math.cos(yaw) * l * f);
      const A0 = P(x0, y0, l0, .05), A1 = P(x1, y1, l1, .05), M0 = P(x0, y0, l0, reach), M1 = P(x1, y1, l1, reach);
      const C = A0.clone().lerp(A1, .5).lerp(M0.clone().lerp(M1, .5), .45); // web edge dips in between the toes
      for (const tri of [[A0, M0, C], [A0, C, A1], [C, M1, A1]]) for (const v of tri) { wp.push(v.x, v.y, v.z); wn.push(0, 1, 0); wpat.push(.8, .5, 5, 0); wuv.push(v.x / tl, v.z / tl); }
    }
    if (wp.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(wn, 3)); g.setAttribute('pat', new THREE.Float32BufferAttribute(wpat, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2)); parts.push(g); }
  } else if (kind === 'chamF' || kind === 'chamH') { // zygodactyl "mittens": two opposed fused bundles that wrap around a perch
    const L = fl, hind = kind === 'chamH';
    palm(L * .22, L * .2, L * .16, -L * .05);
    // front: 3 inner + 2 outer;  hind: 2 inner + 3 outer
    const bundles = [[.62, hind ? 2 : 3], [-.62, hind ? 3 : 2]];
    for (const [yaw, nToes] of bundles) {
      const r = L * (.1 + nToes * .03);
      const g = digit(L * .8, r, r * .7, yaw, { pitch: .1, curl: 1.1, tip: null, tileLen: tl, flat: .65 });
      parts.push(g);
      // separate little claws at the bundle end
      for (let k = 0; k < nToes; k++) {
        const off = (k - (nToes - 1) / 2) * r * .9;
        const c = digit(L * .14, r * .3, r * .22, 0, { pitch: .9, curl: .3, tip: 'claw', tileLen: tl, clawLen: 2.2, part: 2 });
        // place at the curled tip of the bundle (approximate the curl end)
        let a = .1, p = new V3(); for (let i = 0; i < 5; i++) { a += 1.1 / 5; p.add(new V3(0, -Math.sin(a), Math.cos(a)).multiplyScalar(L * .8 / 5)); }
        c.rotateX(0); c.translate(off * Math.cos(yaw), p.y, p.z * .98); c.rotateY(yaw);
        parts.push(c);
      }
    }
  } else { // Komodo: short thick digits, heavy dark curved claws
    const L = fl, hind = kind === 'komodoH';
    palm(L * .3, L * .34, L * .12);
    [.5, .78, .95, .85, .55].forEach((t, i) => {
      const yaw = (i - 2) * .3 + (hind ? -.12 : .05);
      const g = digit(L * t * .5, L * .085, L * .06, yaw, { pitch: -.05, curl: .45, tip: 'bigclaw', tileLen: tl, flat: .8, mid: .12, clawCurl: 1 });
      g.translate((i - 2) * L * .06, -L * .01, L * .48); parts.push(g);
    });
  }
  return mergeGeometries(parts.map(std));
}

// ---------------------------------------------------------------- dynamic limb tube
// One seamless tube per leg: root (buried in the body) -> shoulder/hip -> elbow/knee -> wrist/ankle -> into the palm.
// Radii are relative to the species' bone radii with muscle bulges; the elbow/knee gets a bevelled double ring.
const RV = 10;
const PLAN = [ // [segment, t, radius key, radius factor]
  [0, 0, 'r1', 1.3], [0, .55, 'r1', 1.35], [1, 0, 'r1', 1.22], [1, .22, 'r1', 1.12], [1, .45, 'r1', 1.02], [1, .68, 'r1', .9], [1, .88, 'rk', 1],
  [2, 0, 'rk', 1.08], [2, .12, 'rk', .98], [2, .3, 'r2', 1.12], [2, .55, 'r2', 1.0], [2, .8, 'r2', .86], [2, 1, 'r2', .74], [3, 1, 'r2', .62],
];
export class LimbTube {
  constructor(L, mat, tileLen, part = 1, cfg = {}) {
    this.L = L; this.n = PLAN.length;
    this.rad = PLAN.map(([, , k, f], i) => (k === 'r1' ? L.r1 : k === 'r2' ? L.r2 : (L.r1 + L.r2) * .5 * .92) * f * (cfg.radMul && cfg.radMul[i] || 1));
    if (cfg.thigh) for (let i = 2; i <= 5; i++) this.rad[i] *= cfg.thigh;
    this.flat = cfg.flat || .88;
    const n = this.n, R = RV + 1, nv = n * R;
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), pat = new Float32Array(nv * 4), uv = new Float32Array(nv * 2), idx = [];
    const lens = [L.l1 * .5, L.l1, L.l2, L.r2 * 1.5]; let acc = 0; const segStart = [0]; for (let i = 0; i < 3; i++) segStart.push(segStart[i] + lens[i]);
    const tot = segStart[3] + lens[3], around = Math.max(1, Math.round(6.283 * L.r1 / tileLen));
    for (let i = 0; i < n; i++) {
      const [sg, t] = PLAN[i]; const along = (sg === 0 ? t * lens[0] : sg === 3 ? segStart[3] + lens[3] : segStart[sg] + t * lens[sg]);
      for (let j = 0; j < R; j++) { const k = i * R + j; pat[k * 4] = along / tot; pat[k * 4 + 1] = j / RV; pat[k * 4 + 2] = part; pat[k * 4 + 3] = Math.min(j, RV - j) / RV * 6.283 * this.rad[i]; uv[k * 2] = along / tileLen; uv[k * 2 + 1] = j / RV * around; }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < RV; j++) { const a = i * R + j, b = a + 1, c = a + R, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pat', new THREE.BufferAttribute(pat, 4)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.geo = g; this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false;
    this.P = Array.from({ length: n }, () => new V3()); this._T = new V3(); this._N = new V3(); this._B = new V3(); this._d = [new V3(), new V3(), new V3(), new V3()];
  }
  // P0 root inside body, A shoulder, B elbow, C wrist, D a point inside the palm; up = reference "up" for the section
  update(P0, A, B, C, D, up) {
    const segs = [[P0, A], [A, B], [B, C], [C, D]], P = this.P, n = this.n;
    for (let i = 0; i < n; i++) { const [sg, t] = PLAN[i]; P[i].lerpVectors(segs[sg][0], segs[sg][1], t); }
    const pos = this.geo.attributes.position.array, nor = this.geo.attributes.normal.array, R = RV + 1, T = this._T, N = this._N, Bv = this._B, fl = this.flat;
    for (let i = 0; i < n; i++) {
      T.subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]); if (T.lengthSq() < 1e-12) T.set(0, -1, 0); T.normalize();
      if (i === 0) { N.copy(up).addScaledVector(T, -up.dot(T)); if (N.lengthSq() < 1e-8) N.set(0, 0, 1).addScaledVector(T, -T.z); N.normalize(); }
      else { N.addScaledVector(T, -N.dot(T)); if (N.lengthSq() < 1e-10) N.copy(up); N.normalize(); }
      Bv.crossVectors(T, N);
      const r = this.rad[i], p = P[i];
      for (let j = 0; j < R; j++) {
        const a = j / RV * 6.283185, ca = Math.cos(a), sa = Math.sin(a), k = (i * R + j) * 3;
        pos[k] = p.x + (Bv.x * ca + N.x * sa * fl) * r; pos[k + 1] = p.y + (Bv.y * ca + N.y * sa * fl) * r; pos[k + 2] = p.z + (Bv.z * ca + N.z * sa * fl) * r;
        let nx = Bv.x * ca * fl + N.x * sa, ny = Bv.y * ca * fl + N.y * sa, nz = Bv.z * ca * fl + N.z * sa; const l = 1 / (Math.hypot(nx, ny, nz) || 1);
        nor[k] = nx * l; nor[k + 1] = ny * l; nor[k + 2] = nz * l;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
  }
}
