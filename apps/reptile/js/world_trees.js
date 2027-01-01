// Reptile-Seek rainforest trees (used by world.js): emergent giants with plank buttresses, canopy trees, understory
// treelets, palms, lianas and a dense multi-layer foliage canopy built from instanced leaf-spray clusters.
//
// Geometry is merged per spatial chunk so frustum culling (and the small sun-shadow box) skip most of the forest.
// world.trees keeps its contract: {x,z,r,h,crownY,crownR,kind:'giant'|'mid'|'palm',perches:[Vector3]}. For giant/mid
// trees perches come in pairs (t=.6 and t=.85 of each main limb), and each main limb is the quadratic Bezier
//   p0 = (sx, startY, sz), p1 = p0 + dir*len*.4 + (0, len*rise*.2 + .5), p2 = p0 + dir*len + (0, len*rise + 1)
// with radius r*(giant ? .28 : .35)*(1 - .75t): animals.js rebuilds limbs from those two points.
// Mid-tree trunk radius profile r(y) = r0*(1 - .55 y/h)*(1 + .5 exp(-y/.5)) is relied on by climbing animals.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RNG, leafSpray, fernFrond } from './tex.js';

const V3 = THREE.Vector3;
const TAU = Math.PI * 2;

// --------------------------------------------------------------- geometry helpers (indexed: position, normal, uv, aG)
class GeoBuf {
  constructor() { this.p = []; this.n = []; this.uv = []; this.g = []; this.i = []; }
  get count() { return this.p.length / 3; }
  vert(x, y, z, nx, ny, nz, u, v, g) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.g.push(g); return this.count - 1; }
  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); geo.setAttribute('aG', new THREE.Float32BufferAttribute(this.g, 1)); geo.setIndex(this.i); return geo;
  }
}
// tapered tube along a curve; rFn(t) radius; gy ground height (for the moss attribute); uRep texture repeats around
function tube(B, curve, segs, radial, rFn, gy, uRep = 1, v0 = 0) {
  const frames = curve.computeFrenetFrames(segs, false), base = B.count; let len = 0; const prev = new V3(), P = new V3(), N = new V3();
  for (let s = 0; s <= segs; s++) {
    const t = s / segs; curve.getPoint(t, P); if (s) len += P.distanceTo(prev); prev.copy(P);
    const r = rFn(t), nn = frames.normals[s], bb = frames.binormals[s];
    for (let k = 0; k <= radial; k++) { const a = k / radial * TAU, ca = Math.cos(a), sa = Math.sin(a);
      N.set(nn.x * ca + bb.x * sa, nn.y * ca + bb.y * sa, nn.z * ca + bb.z * sa);
      B.vert(P.x + N.x * r, P.y + N.y * r, P.z + N.z * r, N.x, N.y, N.z, k / radial * uRep, v0 + len, P.y - gy); }
  }
  for (let s = 0; s < segs; s++) for (let k = 0; k < radial; k++) { const a = base + s * (radial + 1) + k, b = a + 1, c = a + radial + 1, d = c + 1; B.i.push(a, c, b, b, c, d); }
  return len;
}

// leaf cluster: nq cards spread over a unit sphere, facing outward, with radial (sphere-like) normals so a cluster
// shades as one soft foliage mass instead of flat crossed cards
function clusterGeometry(nq, seed) {
  const r = RNG(seed), geos = [], q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), Z = new V3(0, 0, 1);
  for (let i = 0; i < nq; i++) {
    const y = i === 0 ? 1 : -.35 + r() * 1.35, a = r() * TAU, rr = Math.sqrt(Math.max(0, 1 - y * y));
    const d = new V3(Math.cos(a) * rr, y, Math.sin(a) * rr).normalize();
    const pg = new THREE.PlaneGeometry(1.2, 1.2); q.setFromUnitVectors(Z, d); q2.setFromAxisAngle(d, r() * TAU); pg.applyQuaternion(q2.multiply(q));
    pg.translate(d.x * .4, d.y * .3, d.z * .4);
    const p = pg.attributes.position, n = pg.attributes.normal;
    for (let k = 0; k < p.count; k++) { const v = new V3(p.getX(k), p.getY(k) * 1.3, p.getZ(k)).normalize().multiplyScalar(.45).addScaledVector(d, .25).add(new V3(0, .55, 0)).normalize(); n.setXYZ(k, v.x, v.y, v.z); }
    geos.push(pg);
  }
  const g = mergeGeometries(geos); g.scale(1, .62, 1); return g;
}

// palm frond / fern frond as real geometry: arching rachis with drooping leaflets (no alpha, so no overdraw)
function frondGeometry(B, base, a, L, droop, nLeaf, leafL, leafW, seedR) {
  const dir = new V3(Math.cos(a), 0, Math.sin(a)), side = new V3(-dir.z, 0, dir.x);
  const pt = t => new V3(base.x + dir.x * L * t, base.y + Math.sin(t * Math.PI * .55) * L * .32 - t * t * droop * L * .55, base.z + dir.z * L * t);
  for (let i = 1; i <= nLeaf; i++) {
    const t = .08 + .92 * i / nLeaf, P = pt(t), P2 = pt(Math.min(1, t + .02)), tan = P2.clone().sub(P).normalize();
    const ll = leafL * (.35 + .65 * Math.sin(Math.min(1, t * 1.1) * Math.PI * .85)), ww = leafW * (.6 + .4 * (1 - t));
    for (const s of [-1, 1]) {
      const out = side.clone().multiplyScalar(s).addScaledVector(tan, .55).normalize();
      const tip = P.clone().addScaledVector(out, ll); tip.y -= ll * (.35 + seedR() * .3);
      const mid = P.clone().addScaledVector(out, ll * .5); mid.y -= ll * .08;
      const wv = tan.clone().multiplyScalar(ww * .5);
      const nrm = new V3().crossVectors(out, tan).multiplyScalar(s); if (nrm.y < 0) nrm.negate(); nrm.y += .6; nrm.normalize();
      const v0 = B.vert(P.x - wv.x * .3, P.y, P.z - wv.z * .3, nrm.x, nrm.y, nrm.z, 0, 0, t);
      const v1 = B.vert(mid.x - wv.x, mid.y, mid.z - wv.z, nrm.x, nrm.y, nrm.z, .5, 0, t);
      const v2 = B.vert(mid.x + wv.x, mid.y + .01, mid.z + wv.z, nrm.x, nrm.y, nrm.z, .5, 1, t);
      const v3 = B.vert(P.x + wv.x * .3, P.y, P.z + wv.z * .3, nrm.x, nrm.y, nrm.z, 0, 1, t);
      const v4 = B.vert(tip.x, tip.y, tip.z, nrm.x, nrm.y, nrm.z, 1, .5, t);
      B.i.push(v0, v1, v2, v0, v2, v3, v1, v4, v2);
    }
  }
}

// --------------------------------------------------------------- chunked merge
const TRUNK_EDGES = [-1e9, -45, 45, 1e9];             // 3x3; the centre chunk (|x|,|z| < 45) is added first (climbers)
const LEAF_CELL = 40;
function chunkKey3(x, z) { const f = v => v < -45 ? 0 : v < 45 ? 1 : 2; return f(x) * 3 + f(z); }

export function buildTrees(W, POND, MAP_HALF, terrainH) {
  const R = W.rand, sc = W.scene;
  const trunkB = new Map(), palmB = new Map(), vineB = new Map(), frondB = new Map();
  const getB = (m, k) => { let b = m.get(k); if (!b) m.set(k, b = new GeoBuf()); return b; };
  const leaves = [];      // {p, s, cell, tint, rot}
  const inGap = (x, z, k = 1) => { for (const g of W.gaps) if (Math.hypot(x - g.x, z - g.z) < g.r * k) return true; return false; };

  const addLeaves = (cx, cy, cz, n, spread, sMin, sMax, cell, flat = .45) => {
    for (let i = 0; i < n; i++) { const a = R() * TAU, d = Math.sqrt(R()) * spread;
      leaves.push({ x: cx + Math.cos(a) * d, y: cy + (R() - .35) * spread * flat, z: cz + Math.sin(a) * d, s: sMin + R() * (sMax - sMin), cell: typeof cell === 'function' ? cell() : cell, rot: R() * TAU, tint: R() }); }
  };

  const addTree = (x, z, kind) => {
    const gy = terrainH(x, z), ck = chunkKey3(x, z);
    if (kind === 'palm') {
      const h = 7 + R() * 8, r0 = .14 + R() * .07, lean = (R() - .5) * .5, la = R() * TAU;
      const path = []; for (let i = 0; i <= 12; i++) { const t = i / 12; path.push(new V3(x + Math.cos(la) * Math.sin(lean) * h * t * t, gy - .2 + (h + .2) * t, z + Math.sin(la) * Math.sin(lean) * h * t * t)); }
      const curve = new THREE.CatmullRomCurve3(path);
      tube(getB(palmB, ck), curve, 28, 10, t => r0 * (1.25 - t * .35 + .25 * Math.exp(-t * 30)), gy, 1);
      const top = path[12];
      const FB = getB(frondB, Math.floor(x / LEAF_CELL) + ',' + Math.floor(z / LEAF_CELL)), nF = 12 + (R() * 5 | 0);
      for (let f = 0; f < nF; f++) { const a = f / nF * TAU + R() * .25, up = f % 3 === 0; frondGeometry(FB, top, a, 2.6 + R() * 1.6, up ? .2 + R() * .3 : .6 + R() * .7, 30, .75 + R() * .2, .06, R); }
      W.addCollider(x, z, r0 + .05);
      W.trees.push({ x, z, r: r0, h, crownY: gy + h, crownR: 3, kind, perches: [top.clone()] });
      return;
    }
    if (kind === 'small') {   // understory treelet: thin curved stem, a few small branches, broad leaves (not in world.trees)
      const h = 3 + R() * 5, r0 = .04 + R() * .06, a0 = R() * TAU, bend = R() * .6;
      const pts = [0, .35, .7, 1].map(t => new V3(x + Math.cos(a0) * bend * t * t, gy - .1 + h * t, z + Math.sin(a0) * bend * t * t));
      const curve = new THREE.CatmullRomCurve3(pts); const B = getB(trunkB, ck);
      tube(B, curve, 8, 6, t => r0 * (1 - t * .6), gy, 1);
      const cell = R() < .6 ? 3 : 1;
      for (let b = 0; b < 4; b++) { const t = .45 + b * .14, p0 = curve.getPoint(t), a = b * 2.4 + R() * .8, L = .7 + R() * 1.2;
        const p2 = p0.clone().add(new V3(Math.cos(a) * L, L * .45, Math.sin(a) * L)); const bc = new THREE.QuadraticBezierCurve3(p0, p0.clone().lerp(p2, .5).add(new V3(0, .15, 0)), p2);
        tube(B, bc, 4, 4, t2 => r0 * .45 * (1 - t2 * .7), gy, 1); addLeaves(p2.x, p2.y, p2.z, 2, .6, 1.1, 1.8, cell, .25); }
      const tp = curve.getPoint(1); addLeaves(tp.x, tp.y, tp.z, 3, .9, 1.2, 2, cell, .25);
      W.addCollider(x, z, r0 + .03);
      return;
    }
    const giant = kind === 'giant';
    const h = giant ? 30 + R() * 12 : 15 + R() * 10, r0 = giant ? .9 + R() * .6 : .22 + R() * .25;
    const B = getB(trunkB, ck);
    // ---- trunk
    const seg = giant ? 26 : 14, rings = giant ? 30 : 22, lean = (R() - .5) * .08, la = R() * TAU, uRep = Math.max(1, Math.round(TAU * r0 * 1.25));
    const tb = B.count, ph = R() * 10;
    for (let j = 0; j <= rings; j++) {
      const t = j / rings, y = h * Math.pow(t, 1.25);   // denser rings low down (flare)
      const cx = x + Math.cos(la) * lean * y, cz = z + Math.sin(la) * lean * y;
      const base = giant ? r0 * (1 - t * .5) * (1 + .35 * Math.exp(-y / 1.6)) : r0 * (1 - t * .55) * (1 + .5 * Math.exp(-y / .5));
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const r = base * (1 + .05 * Math.sin(a * 3 + ph + y * .3) + .03 * Math.sin(a * 7 + y * 1.3) + .02 * Math.sin(a * 13 - y * 2));
        B.vert(cx + ca * r, gy + y - (j === 0 ? .35 : 0), cz + sa * r, ca, 0, sa, i / seg * uRep, y, y);
      }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = tb + j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; B.i.push(a, c, b, b, c, d); }
    W.addCollider(x, z, r0 * (giant ? 1.2 : 1.05));
    // ---- plank buttresses: thin, snaking fins whose top edge falls in a concave curve from the trunk to the ground
    if (giant) {
      const bN = 4 + (R() * 3 | 0), bPh = R() * TAU;
      for (let k = 0; k < bN; k++) {
        const af = bPh + k / bN * TAU + (R() - .5) * .5, Lb = r0 * (1.6 + R() * 1.6) + 1, Hb = 2.5 + R() * 3.5, th0 = .1 + r0 * .08, wig = R() * 6;
        const dir = new V3(Math.cos(af), 0, Math.sin(af)), side = new V3(-dir.z, 0, dir.x);
        const S = 14, prof = 9, fb = B.count;
        for (let s = 0; s <= S; s++) {
          const u = s / S, d = r0 * .7 + u * Lb, off = Math.sin(u * 3.2 + wig) * .35 * u * Lb * .25;
          const px = x + dir.x * d + side.x * off, pz = z + dir.z * d + side.z * off, g0 = terrainH(px, pz);
          const top = Math.max(.08, Hb * Math.pow(1 - u, 1.9) + (1 - u) * .15) + (g0 - gy) * 0, th = th0 * (1 - u * .55);
          // cross-section: up the left face, over the rounded top, down the right face
          for (let q = 0; q <= prof; q++) {
            const w = q / prof; let sx, sy, nx, ny;
            if (w < .4) { const f = w / .4; sx = -th; sy = -.3 + (top + .3) * f; nx = -1; ny = 0; }
            else if (w > .6) { const f = (w - .6) / .4; sx = th; sy = top - (top + .3) * f; nx = 1; ny = 0; }
            else { const f = (w - .4) / .2 * Math.PI; sx = -Math.cos(f) * th; sy = top + Math.sin(f) * th * .8; nx = -Math.cos(f); ny = Math.sin(f); }
            const wx = px + side.x * sx, wz = pz + side.z * sx, wy = g0 + sy * (1 - u * .1);
            B.vert(wx, wy, wz, side.x * nx, ny, side.z * nx, w * 1.5, d + sy * .3, Math.max(0, sy));
          }
          if (s % 3 === 1 && u > .15) W.addCollider(px, pz, Math.max(.12, th * 1.3));
        }
        for (let s = 0; s < S; s++) for (let q = 0; q < prof; q++) { const a = fb + s * (prof + 1) + q, b = a + 1, c = a + prof + 1, d = c + 1; B.i.push(a, b, c, b, d, c); }
      }
    }
    // ---- limbs (perch contract), secondary branches and foliage
    const perches = [], topY = gy + h, crown = giant ? 10 + R() * 5 : 5 + R() * 3;
    const nBr = giant ? 7 : 5, br0 = r0 * (giant ? .28 : .35);
    const cellPick = giant ? () => (R() < .5 ? 0 : 2) : (() => { const c = [0, 1, 2][(R() * 3) | 0]; return () => (R() < .8 ? c : 1); })();
    for (let b = 0; b < nBr; b++) {
      const a = b / nBr * TAU + R() * .6, startY = gy + h * (giant ? .7 + R() * .2 : .55 + R() * .3);
      const len = crown * (.7 + R() * .4), rise = giant ? .25 + R() * .3 : .35 + R() * .4;
      const sx = x + Math.cos(la) * lean * (startY - gy), sz = z + Math.sin(la) * lean * (startY - gy);
      const p0 = new V3(sx, startY, sz), p2 = new V3(sx + Math.cos(a) * len, startY + len * rise + 1, sz + Math.sin(a) * len);
      const p1 = new V3(sx + Math.cos(a) * len * .4, startY + len * rise * .2 + .5, sz + Math.sin(a) * len * .4);
      const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
      tube(B, curve, 12, giant ? 9 : 7, t => br0 * (1 - .75 * t), gy, Math.max(1, Math.round(TAU * br0 * 1.25)));
      perches.push(curve.getPoint(.6), curve.getPoint(.85));
      // secondary branches fork off toward the crown edge, then tertiary twigs carry the foliage
      const nS = giant ? 3 : 2;
      for (let k = 0; k < nS; k++) {
        const ts = .4 + k * (.5 / nS) + R() * .1, q0 = curve.getPoint(ts), sa = a + (k % 2 ? 1 : -1) * (.5 + R() * .6), sl = len * (.35 + R() * .25), sr = .2 + R() * .5;
        const q2 = q0.clone().add(new V3(Math.cos(sa) * sl, sl * sr + .3, Math.sin(sa) * sl)), q1 = q0.clone().lerp(q2, .45).add(new V3(0, sl * .15, 0));
        const c2 = new THREE.QuadraticBezierCurve3(q0, q1, q2); const rb = br0 * (1 - .75 * ts) * .62;
        tube(B, c2, 6, 5, t => rb * (1 - .7 * t), gy, 1);
        addLeaves(q2.x, q2.y + .4, q2.z, giant ? 8 : 5, crown * .28, giant ? 2.6 : 1.8, giant ? 4.2 : 3, cellPick, .4);
      }
      const tip = curve.getPoint(1); addLeaves(tip.x, tip.y + .5, tip.z, giant ? 9 : 6, crown * .3, giant ? 2.8 : 1.9, giant ? 4.4 : 3, cellPick, .4);
      // hanging lianas
      if (giant && R() < .7) { const vp = curve.getPoint(.5 + R() * .4), vlen = 6 + R() * (vp.y - gy - 3), pts = [];
        for (let i = 0; i <= 10; i++) pts.push(new V3(vp.x + Math.sin(i * .9) * .25, vp.y - vlen * i / 10, vp.z + Math.cos(i * .7) * .25));
        const vr = .03 + R() * .03; tube(getB(vineB, ck), new THREE.CatmullRomCurve3(pts), 16, 5, () => vr, gy, 1); }
    }
    // crown top / centre fill
    addLeaves(x + Math.cos(la) * lean * h, topY + crown * .1, z + Math.sin(la) * lean * h, giant ? 10 : 5, crown * .45, giant ? 2.5 : 1.6, giant ? 3.8 : 2.6, cellPick, .35);
    W.trees.push({ x, z, r: r0, h, crownY: topY, crownR: crown, kind, perches });
  };

  // ---- placement: giants spaced out, canopy trees fill, understory treelets under them, palms near water and gaps
  const place = (n, kind, minD, ok) => { for (let i = 0, k = 0; i < n * 25 && k < n; i++) { const x = (R() - .5) * MAP_HALF * 1.9, z = (R() - .5) * MAP_HALF * 1.9;
    if (Math.hypot(x, z) < 7) continue; if (!W.isFree(x, z, minD)) continue; if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 2) continue; if (ok && !ok(x, z)) continue; addTree(x, z, kind); k++; } };
  place(44, 'giant', 7, (x, z) => !inGap(x, z, 1.1));
  place(200, 'mid', 3, (x, z) => !inGap(x, z, .8));
  place(36, 'palm', 2);
  for (let i = 0; i < 12; i++) { const a = R() * TAU, r = POND.r + 2.5 + R() * 4; const x = POND.x + Math.cos(a) * r, z = POND.z + Math.sin(a) * r; if (W.isFree(x, z, 1)) addTree(x, z, 'palm'); }
  place(420, 'small', 1.2);

  // ---- materials
  const bk = W.tex.bark, u = W.uniforms;
  const trunkMat = new THREE.MeshStandardMaterial({ map: bk.map, normalMap: bk.normal, normalScale: new THREE.Vector2(1.3, 1.3), roughness: .9, envMapIntensity: .6 });
  barkShader(trunkMat, u, 1);
  const palmMat = new THREE.MeshStandardMaterial({ map: bk.map, normalMap: bk.normal, color: 0xb0a48c, roughness: .9, envMapIntensity: .6 }); barkShader(palmMat, u, .4);
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x4a4a2a, roughness: .85 });
  const addMeshes = (map, mat, cast) => { const keys = [...map.keys()].sort((a, b) => (a === 4 ? -1 : b === 4 ? 1 : 0)); const out = [];
    for (const k of keys) { const m = new THREE.Mesh(map.get(k).build(), mat); m.castShadow = cast; m.receiveShadow = true; sc.add(m); out.push(m); } return out; };
  W.trunkMeshes = addMeshes(trunkB, trunkMat, true);   // centre chunk first: animals.js measures climbable trunks from it
  addMeshes(palmB, palmMat, true); addMeshes(vineB, vineMat, true);
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x5c7a34, roughness: .62, side: THREE.DoubleSide, vertexColors: false });
  W.windMat(frondMat, .7); foliageLight(frondMat, W);
  addMeshes(frondB, frondMat, true);

  // ---- canopy foliage: instanced clusters per 40 m chunk
  const spray = W.tex.spray = leafSpray(41);
  const leafMat = new THREE.MeshStandardMaterial({ map: spray.map, normalMap: spray.normal, normalScale: new THREE.Vector2(.8, .8), alphaTest: .5, side: THREE.DoubleSide, roughness: .62, envMapIntensity: .7 });
  W.windMat(leafMat, 1); foliageLight(leafMat, W, true);
  const cg = clusterGeometry(10, 7), byChunk = new Map();
  for (const L of leaves) { const k = Math.floor(L.x / LEAF_CELL) + ',' + Math.floor(L.z / LEAF_CELL); let a = byChunk.get(k); if (!a) byChunk.set(k, a = []); a.push(L); }
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color(), group = new THREE.Group();
  for (const list of byChunk.values()) {
    const g = cg.clone(), cells = new Float32Array(list.length);
    const im = new THREE.InstancedMesh(g, leafMat, list.length);
    list.forEach((L, i) => { e.set((R() - .5) * .5, L.rot, (R() - .5) * .5); q.setFromEuler(e); M.compose(new V3(L.x, L.y, L.z), q, new V3(L.s * (.8 + R() * .5), L.s * (.75 + R() * .4), L.s * (.8 + R() * .5))); im.setMatrixAt(i, M);
      col.setHSL(.19 + L.tint * .08, .3 + L.tint * .25, .55 + R() * .25); im.setColorAt(i, col); cells[i] = L.cell; });
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 1));
    im.computeBoundingSphere(); im.castShadow = false; im.receiveShadow = true; group.add(im);
  }
  sc.add(group); W.canopy = group; W.leafCount = leaves.length;
  // canopy shade: one invisible shadow-casting sheet with sun flecks and open light gaps. Far cheaper than casting
  // shadows from thousands of alpha-tested foliage cards, and gives the dappled light of a closed forest.
  const dc = document.createElement('canvas'), DW = 1024; dc.width = dc.height = DW; const dx = dc.getContext('2d'), toPx = v => (v + MAP_HALF) / (MAP_HALF * 2) * DW;
  dx.fillStyle = '#fff'; dx.fillRect(0, 0, DW, DW);
  const dr = RNG(1717);
  for (let k = 0; k < 9000; k++) { const x = dr() * DW, y = dr() * DW, rr = .6 + dr() ** 3 * 4; dx.fillStyle = `rgba(0,0,0,${.5 + dr() * .5})`; dx.beginPath(); dx.ellipse(x, y, rr, rr * (.6 + dr() * .5), dr() * 3, 0, 7); dx.fill(); }
  for (const gp of W.gaps) { const cx = toPx(gp.x), cz = toPx(gp.z), pr = gp.r / (MAP_HALF * 2) * DW;
    for (let k = 0; k < 40; k++) { const a = dr() * TAU, d = Math.sqrt(dr()) * pr * .8, rr = pr * (.15 + dr() * .3); dx.fillStyle = '#000'; dx.beginPath(); dx.arc(cx + Math.cos(a) * d, cz + Math.sin(a) * d, rr, 0, 7); dx.fill(); } }
  const dt = new THREE.CanvasTexture(dc); dt.colorSpace = THREE.NoColorSpace;
  const sheetG = new THREE.PlaneGeometry(MAP_HALF * 2, MAP_HALF * 2); sheetG.rotateX(-Math.PI / 2);
  const sheet = new THREE.Mesh(sheetG, new THREE.MeshBasicMaterial({ alphaMap: dt, alphaTest: .5, colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  sheet.position.y = 24; sheet.castShadow = true; sheet.receiveShadow = false; sheet.renderOrder = -2; sheet.frustumCulled = false; sc.add(sheet); W.shadeSheet = sheet;
}

// moss and lichen on bark: thick moss low on the trunk and on the upper side of limbs, patchy higher up
function barkShader(mat, u, amount) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aG; varying float vG; varying vec3 vWPb; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvG = aG; vWPb = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying float vG; varying vec3 vWPb; varying vec3 vWN;
      float bh(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
      float bn(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f); return mix(mix(bh(i),bh(i+vec2(1,0)),u.x),mix(bh(i+vec2(0,1)),bh(i+vec2(1,1)),u.x),u.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float mn = bn(vWPb.xz * 2.3 + vWPb.y * .9) * .6 + bn(vWPb.xz * 9. - vWPb.y * 3.) * .4;
        float mossAmt = ${amount.toFixed(2)} * clamp(exp(-vG / 1.3) * .75 + smoothstep(.45, .9, vWN.y) * .55, 0., 1.);
        float moss = smoothstep(.78 - mossAmt * .45, .9 - mossAmt * .35, mn);
        vec3 mossC = vec3(.07, .11, .025) * (.6 + .8 * bn(vWPb.xz * 30. + vWPb.y * 20.));
        diffuseColor.rgb = mix(diffuseColor.rgb, mossC, moss * .9);
        diffuseColor.rgb *= .8 + .2 * smoothstep(0., 1.5, vG);       // damp dark base`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 1., moss);');
  };
}

// foliage lighting: light shining through leaves when looking toward the sun (translucency), and keeping
// alpha-tested coverage at a distance (mip levels average alpha down and clusters would thin out)
function foliageLight(mat, W, atlas) {
  const prev = mat.onBeforeCompile, sunU = { value: W.sunDir };
  mat.onBeforeCompile = (sh, r) => { prev && prev(sh, r); sh.uniforms.uSunW = sunU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying float vHt;${atlas ? '\nattribute float aCell;' : ''}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        { vec4 wq = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
          wq = instanceMatrix * wq;
          #endif
          vHt = smoothstep(6., 32., (modelMatrix * wq).y); }`);
    if (atlas) sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        vec2 cellO = vec2(mod(aCell, 2.), 1. - floor(aCell / 2.)) * .5; vMapUv = vMapUv * .5 + cellO;
        #ifdef USE_NORMALMAP
        vNormalMapUv = vMapUv;
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHt; uniform vec3 uSunW;')
      .replace('#include <alphatest_fragment>', `
        #ifdef USE_MAP
        { vec2 tsz = vec2(textureSize(map, 0)); vec2 ddx = dFdx(vMapUv * tsz), ddy = dFdy(vMapUv * tsz);
          float lod = .5 * log2(max(max(dot(ddx, ddx), dot(ddy, ddy)), 1e-6)); diffuseColor.a *= 1. + max(0., lod) * .3; }
        #endif
        #include <alphatest_fragment>`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 sunV = normalize((viewMatrix * vec4(uSunW, 0.)).xyz); float bl = max(0., dot(normalize(-vViewPosition), sunV));
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1., 1.08, .55) * pow(bl, 5.) * (.25 + 1.6 * vHt); }`);
  };
}

// --------------------------------------------------------------- ferns: textured fronds folded along the rachis
export function buildFerns(W, MAP_HALF, terrainH) {
  const R = W.rand, B = new GeoBuf();
  for (let f = 0; f < 9; f++) {
    const a = f / 9 * TAU + R() * .3, L = .75 + R() * .45, segs = 7, base = B.count;
    for (let i = 0; i <= segs; i++) { const t = i / segs, d = L * t, y = Math.sin(t * 2.1) * .42 * L - t * t * .35 * L, w = .26 * (1 - t * .45);
      for (const s of [-1, 0, 1]) { const sx = Math.cos(a) * d - Math.sin(a) * s * w, sz = Math.sin(a) * d + Math.cos(a) * s * w, sy = y + (s === 0 ? .03 * (1 - t) : -.025);
        const nx = -Math.sin(a) * s * .35, nz = Math.cos(a) * s * .35; B.vert(sx, sy, sz, nx * 1, 1, nz, (s + 1) / 2, t, 0); } }
    for (let i = 0; i < segs; i++) for (let s = 0; s < 2; s++) { const k = base + i * 3 + s; B.i.push(k, k + 1, k + 3, k + 1, k + 4, k + 3); }
  }
  const geo = B.build(); geo.deleteAttribute('aG');
  const nn = geo.attributes.normal; for (let i = 0; i < nn.count; i++) { const v = new V3(nn.getX(i), nn.getY(i), nn.getZ(i)).normalize(); nn.setXYZ(i, v.x, v.y, v.z); }
  W.tex.fern = fernFrond(11);
  const mat = new THREE.MeshStandardMaterial({ map: W.tex.fern, alphaTest: .45, side: THREE.DoubleSide, roughness: .7 }); W.windMat(mat, .35); W.fadeMat(mat);
  const N = 2200, I = new THREE.InstancedMesh(geo, mat, N), M = new THREE.Matrix4(), q = new THREE.Quaternion(); let k = 0;
  for (let i = 0; i < N * 4 && k < N; i++) { const x = (R() - .5) * MAP_HALF * 1.95, z = (R() - .5) * MAP_HALF * 1.95; if (W.inWater(x, z) || !W.isFree(x, z, .3)) continue; if (Math.hypot(x, z) < 2) continue;
    // ferns cluster in moist patches
    if (R() > .35 + .65 * (.5 + .5 * Math.sin(x * .11 + Math.cos(z * .07) * 2) * Math.sin(z * .09 + 1))) continue;
    const s = .35 + R() * 1.0; q.setFromAxisAngle(new V3(0, 1, 0), R() * TAU); M.compose(new V3(x, terrainH(x, z) - .02, z), q, new V3(s, s * (.8 + R() * .4), s)); I.setMatrixAt(k, M);
    I.setColorAt(k, new THREE.Color().setHSL(.22 + R() * .05, .35 + R() * .2, .55 + R() * .2)); k++; }
  I.count = k; I.castShadow = true; I.receiveShadow = true; I.computeBoundingSphere(); W.scene.add(I); W.ferns = I;
}
