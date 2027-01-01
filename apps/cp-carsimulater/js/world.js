// The freeway and its surroundings, built in 100 m chunks around the player with a floating origin (World.swift).
import * as THREE from '../three/three.module.js';
import { RNG, Noise, smoothstep, mix } from './util.js';
import { XS, RoadPath } from './road.js';
import { MeshBuilder, M4, V } from './mesh.js';
import { TexCache, Signs, tex, skyTexture, sunDir } from './textures.js';
import { srgb } from './carmodel.js';

export const TOWNS = ['Maple Ridge', 'Cedar Hollow', 'Riverton', 'Oak Valley', 'Fairview', 'Lakeside', 'Brookfield', 'Millbrook',
  'Stony Creek', 'Harbor City', 'Westfield', 'Granite Falls', 'Willow Bend', 'Copper Hill', 'Ashford', 'Red Mesa',
  'Silver Lake', 'Northgate', 'Elk Grove', 'Clearwater', 'Bayview', 'Pinecrest', 'Hollister', 'Iron Springs'];

function pbrMat(t, normalScale = 1, extra = {}) {
  const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal || null, roughness: 0.9, metalness: 0, ...extra });
  // per-pixel roughness (G) / metalness (B) like Textures.swift's makePBR
  if (t.rough) { m.roughnessMap = t.rough; m.roughness = 1; m.metalnessMap = t.rough; m.metalness = 1; }
  if (t.normal) m.normalScale.set(normalScale, normalScale);
  return m;
}

// SceneKit fog uses fogDensityExponent 1.4: factor = ((d - start) / (end - start))^1.4
if (!THREE.ShaderChunk.fog_fragment.includes('pow(')) {
  THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace(
    'float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
    'float fogFactor = pow( clamp( ( vFogDepth - fogNear ) / ( fogFar - fogNear ), 0.0, 1.0 ), 1.4 );');
}

export class World {
  static chunkLen = 100;
  constructor(scene, tod, seed = 7, opts = {}) {
    this.scene = scene; this.tod = tod; this.seed = seed;
    this.road = new RoadPath(seed);
    this.root = new THREE.Group(); this.root.name = 'world';
    this.ox = 0; this.oz = 0;
    this.chunks = new Map();
    this.quality = opts.quality ?? 1;
    const night = tod === 2;
    this.mRoad = pbrMat(TexCache.road, 0.8, { roughness: 0.88 });
    this.mGravel = pbrMat(TexCache.gravel, 0.9, { roughness: 0.95 });
    this.mGrass = pbrMat(TexCache.grass, 0.8, { roughness: 0.95, vertexColors: true });
    this.mConcrete = pbrMat(TexCache.concrete, 0.6, { roughness: 0.9 });
    this.mBark = pbrMat(TexCache.bark, 1, { roughness: 0.95 });
    this.mLeaves = pbrMat(TexCache.leaves, 0.9, { roughness: 0.8, vertexColors: true });
    this.mSteel = pbrMat(TexCache.steel, 0.3, { roughness: 0.45, metalness: 0.75 });
    this.mPost = new THREE.MeshStandardMaterial({ color: srgb(0.35, 0.35, 0.36), roughness: 0.5, metalness: 0.7 });
    this.mSignBack = new THREE.MeshStandardMaterial({ color: srgb(0.55, 0.56, 0.58), roughness: 0.45, metalness: 0.8 });
    this.mLamp = new THREE.MeshStandardMaterial({ color: srgb(0.2, 0.2, 0.2), roughness: 0.4, metalness: 0.3 });
    if (night) { this.mLamp.emissive = srgb(1.0, 0.8, 0.55); this.mLamp.emissiveIntensity = 6; }
    this.mPool = new THREE.MeshBasicMaterial({ map: TexCache.pool, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.32 });
    this.mDeck = new THREE.MeshStandardMaterial({ map: deckTexture(), roughness: 0.88 });
    this.signCache = new Map();
    scene.add(this.root);
    this.setupSky();
  }

  setupSky() {
    const tod = this.tod, scene = this.scene;
    const sky = skyTexture(tod);
    scene.background = sky;
    const light = new THREE.DirectionalLight(0xffffff, 3);
    let fog;
    if (tod === 0) { light.intensity = 3.2; light.color = srgb(1.0, 0.97, 0.92); this.envIntensity = 0.9; fog = srgb(0.7, 0.78, 0.86); }
    else if (tod === 1) { light.intensity = 3.0; light.color = srgb(1.0, 0.7, 0.45); this.envIntensity = 0.7; fog = srgb(0.85, 0.6, 0.45); }
    else { light.intensity = 0.25; light.color = srgb(0.6, 0.7, 1.0); this.envIntensity = 0.25; fog = srgb(0.02, 0.025, 0.035); }
    light.castShadow = tod !== 2;
    const sz = 2048;
    light.shadow.mapSize.set(sz, sz);
    const c = light.shadow.camera;
    c.left = -55; c.right = 55; c.top = 55; c.bottom = -55; c.near = 1; c.far = 400;
    light.shadow.bias = -0.0006; light.shadow.normalBias = 0.04;
    this.sun = light;
    this.sunDir = sunDir(tod);
    scene.add(light); scene.add(light.target);
    scene.fog = new THREE.Fog(fog, tod === 2 ? 60 : 220, tod === 2 ? 900 : 3200);
    this.fogColor = fog;
    if (tod === 2) {
      // crisp star points (a 1k sky texture would smear them into blobs); same hash field as the sky texture
      const pos = [], col = [];
      const rng = new RNG(111);
      for (let i = 0; i < 1400; i++) {
        const u = rng.float(), a = rng.float() * Math.PI * 2;
        const dy = 0.05 + Math.pow(u, 0.8) * 0.95, r = Math.sqrt(1 - dy * dy);
        pos.push(Math.cos(a) * r * 4000, dy * 4000, Math.sin(a) * r * 4000);
        const b = (0.35 + rng.float() * 0.65) * smoothstep(0.05, 0.3, dy);
        col.push(b, b, b * 1.05);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const m = new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false, transparent: true });
      this.stars = new THREE.Points(g, m);
      this.stars.frustumCulled = false;
      this.stars.renderOrder = -1;
      scene.add(this.stars);
    }
  }

  /// Keep the shadow frustum centred on the player.
  updateSun(center) {
    const L = this.sun;
    L.target.position.copy(center);
    L.position.copy(center).addScaledVector(this.sunDir, 200);
    L.target.updateMatrixWorld();
  }

  dispose() {
    this.root.removeFromParent();
    this.scene.remove(this.sun); this.scene.remove(this.sun.target);
    if (this.stars) { this.scene.remove(this.stars); this.stars.geometry.dispose(); }
    for (const [, c] of this.chunks) disposeTree(c.node);
    this.chunks.clear();
  }

  local(x, y, z, out) { const o = out || new THREE.Vector3(); return o.set(x - this.ox, y, z - this.oz); }
  pos(s, d, lift = 0, out) { const p = this.road.point(s, d, _pp); return this.local(p.x, p.y + lift, p.z, out); }

  rebase(x, z) {
    const nx = Math.round(x / 500) * 500, nz = Math.round(z / 500) * 500;
    const shift = new THREE.Vector3(this.ox - nx, 0, this.oz - nz);
    this.ox = nx; this.oz = nz;
    for (const [, c] of this.chunks) c.node.position.set(c.ax - this.ox, 0, c.az - this.oz);
    return shift;
  }

  update(s, budget = 1, behind = 300, ahead = 1500) {
    const lo = Math.max(0, Math.floor((s - behind) / World.chunkLen)), hi = Math.floor((s + ahead) / World.chunkLen);
    for (const [k, c] of this.chunks) if (k < lo || k > hi) { c.node.removeFromParent(); disposeTree(c.node); this.chunks.delete(k); }
    const here = Math.floor(s / World.chunkLen);
    const need = [];
    for (let k = lo; k <= hi; k++) if (!this.chunks.has(k)) need.push(k);
    need.sort((a, b) => Math.abs(a - here) - Math.abs(b - here));
    for (const k of need.slice(0, budget)) this.build(k);
  }
  get chunkCount() { return this.chunks.size; }

  natural(x, z, far) {
    const fx = x % 200000, fz = z % 200000;
    const s32 = this.seed | 0;
    let h = Noise.fbm(fx / 520, fz / 520, 4, s32 + 11) * 14;
    h += Noise.fbm(fx / 90, fz / 90, 2, s32 + 12) * 1.2;
    const mtn = Noise.ridged(fx / 2400, fz / 2400, 5, s32 + 13);
    return h + far * (40 + mtn * 260);
  }

  groundY(s, d) {
    const r = this.road.at(s, _gy);
    const ad = Math.abs(d);
    const px = r.x + Math.cos(r.heading) * d, pz = r.z + Math.sin(r.heading) * d;
    const edge = r.y - d * r.bank - 0.12;
    const far = smoothstep(250, 1000, ad);
    const nat = this.natural(px, pz, far);
    const blend = smoothstep(XS.vergeOut, 75, ad);
    const ditch = -0.7 * Math.exp(-((ad - 27.5) ** 2) / 5) * (1 - smoothstep(40, 60, ad));
    return mix(edge, nat, blend) + ditch;
  }

  build(k) {
    const road = this.road;
    const s0 = k * World.chunkLen;
    const a = road.at(s0, {});
    const ax = a.x, az = a.z;
    const node = new THREE.Group();
    node.name = 'chunk' + k;
    const rng = new RNG(this.seed * 1000 + k);
    const P = (s, d, lift = 0) => { const p = road.point(s, d, _bp); return V(p.x - ax, p.y + lift, p.z - az); };
    const rows = World.chunkLen / RoadPath.ds;
    const q = this.quality;

    // pavement both carriageways + gravel verges
    const pave = new MeshBuilder(), verge = new MeshBuilder();
    const vBase = s0 % 1200;
    const r = {};
    for (const side of [1, -1]) {
      let pL = 0, pR = 0, pV0 = 0, pV1 = 0;
      for (let j = 0; j <= rows; j++) {
        const s = s0 + j * RoadPath.ds;
        road.at(s, r);
        const fwd = P(s + 1, 0).sub(P(s - 1, 0));
        const right = V(Math.cos(r.heading), -r.bank, Math.sin(r.heading));
        const nrm = new THREE.Vector3().crossVectors(right, fwd).normalize();
        const v = (vBase + j * RoadPath.ds) / 12;
        const i0 = pave.vv(P(s, XS.paveIn * side), nrm, 0, -v);
        const i1 = pave.vv(P(s, XS.paveOut * side), nrm, 1, -v);
        const vv = (vBase + j * RoadPath.ds) / 4;
        const g0 = verge.vv(P(s, XS.paveOut * side, -0.02), nrm, 0, vv);
        const g1 = verge.vv(P(s, XS.vergeOut * side, -0.12), nrm, (XS.vergeOut - XS.paveOut) / 4, vv);
        if (j > 0) {
          if (side > 0) { pave.quad(pL, pR, i1, i0); verge.quad(pV0, pV1, g1, g0); }
          else { pave.quad(pR, pL, i0, i1); verge.quad(pV1, pV0, g0, g1); }
        }
        pL = i0; pR = i1; pV0 = g0; pV1 = g1;
      }
    }
    const pm = pave.mesh(this.mRoad); pm.receiveShadow = true; node.add(pm);
    const vm = verge.mesh(this.mGravel); vm.receiveShadow = true; node.add(vm);

    // median barrier and guardrails
    const jersey = [[0.305, 0], [0.305, 0.075], [0.18, 0.33], [0.075, 0.81], [-0.075, 0.81], [-0.18, 0.33], [-0.305, 0.075], [-0.305, 0]];
    const barrier = new MeshBuilder();
    this.extrude(barrier, jersey, s0, rows, 0.25, P);
    const bm = barrier.mesh(this.mConcrete); bm.receiveShadow = true; bm.castShadow = true; node.add(bm);
    const rail = new MeshBuilder();
    const beam = [[0, 0.84], [0.07, 0.79], [0.07, 0.74], [0, 0.69], [0.07, 0.64], [0.07, 0.585], [0, 0.535]];
    for (const side of [1, -1]) {
      let prof = beam.map(([d, y]) => [side * (XS.rail + d), y]);
      if (side < 0) prof.reverse();
      this.extrude(rail, prof, s0, rows, 0.5, P);
      let back = beam.map(([d, y]) => [side * (XS.rail + 0.09 + d * 0.2), y]);
      if (side > 0) back.reverse();
      this.extrude(rail, back, s0, rows, 0.5, P);
      for (let j = 0; j < rows; j += 2) {
        const s = s0 + j * RoadPath.ds + 1;
        road.at(s, r);
        const p = P(s, side * (XS.rail + 0.2), -0.25);
        rail.box(M4.mul(M4.T(p.x, p.y + 0.5, p.z), M4.rotY(-r.heading)), 0.15, 1.0, 0.1);
      }
    }
    const rm = rail.mesh(this.mSteel); rm.castShadow = true; rm.receiveShadow = true; node.add(rm);

    // terrain
    const cols = [XS.vergeOut, 25, 28, 32, 38, 47, 60, 80, 110, 150, 210, 300, 430, 620, 880, 1250];
    const terr = new MeshBuilder(true);
    const tRows = World.chunkLen / 10;
    const s32 = this.seed | 0;
    const G = (ss, dd) => { const qq = road.point(ss, dd, _g); return V(qq.x - ax, Math.abs(dd) <= XS.vergeOut ? P(ss, dd, -0.12).y : this.groundY(ss, dd), qq.z - az); };
    for (const side of [1, -1]) {
      const grid = [];
      for (let j = 0; j <= tRows; j++) {
        const s = s0 + j * 10;
        const row = [];
        const ry = road.at(s, _ry).y;
        cols.forEach((c, ci) => {
          const d = c * side;
          const y = ci === 0 ? P(s, d, -0.12).y : this.groundY(s, d);
          const p = road.point(s, d, {});
          const pos = V(p.x - ax, y, p.z - az);
          const e = Math.max(1, c * 0.05);
          const n = new THREE.Vector3().crossVectors(G(s, d + e).sub(G(s, d - e)), G(s + e, d).sub(G(s - e, d))).normalize();
          if (n.y < 0) n.negate();
          const wx = p.x % 100000, wz = p.z % 100000;
          const patch = Noise.fbm(wx / 180, wz / 180, 3, s32 + 21);
          let cr = 1, cg = 1, cb = 1;
          const m1 = smoothstep(0.05, 0.3, patch) * smoothstep(60, 120, c);
          cr = mix(cr, 0.55, m1); cg = mix(cg, 0.7, m1); cb = mix(cb, 0.5, m1);
          const m2 = smoothstep(-0.1, -0.35, patch) * 0.6;
          cr = mix(cr, 1.25, m2); cg = mix(cg, 1.1, m2); cb = mix(cb, 0.8, m2);
          const steep = 1 - n.y;
          const m3 = smoothstep(0.25, 0.5, steep) * smoothstep(300, 600, c);
          cr = mix(cr, 1.5, m3); cg = mix(cg, 1.45, m3); cb = mix(cb, 1.4, m3);
          const m4 = smoothstep(150, 240, y - ry) * smoothstep(0.3, 0.8, Noise.perlin(wx / 60, wz / 60, 5) + 0.5);
          cr = mix(cr, 1.9, m4); cg = mix(cg, 1.9, m4); cb = mix(cb, 1.9, m4);
          terr.tint = [cr, cg, cb];
          row.push(terr.vv(pos, n, (p.x % 800) / 8, (p.z % 800) / 8));
        });
        grid.push(row);
      }
      for (let j = 0; j < tRows; j++) for (let c = 0; c < cols.length - 1; c++) {
        const a0 = grid[j][c], a1 = grid[j][c + 1], b0 = grid[j + 1][c], b1 = grid[j + 1][c + 1];
        if (side > 0) terr.quad(a0, a1, b1, b0); else terr.quad(a1, a0, b0, b1);
      }
    }
    const tm = terr.mesh(this.mGrass); tm.receiveShadow = true; node.add(tm);

    // trees and bushes
    const bark = new MeshBuilder(), leaves = new MeshBuilder(true), woods = new MeshBuilder(true);
    const near = Math.round(70 * q), farN = Math.round(60 * q);
    for (let t = 0; t < near; t++) {
      const s = s0 + rng.range(0, World.chunkLen);
      const side = rng.chance(0.5) ? 1 : -1;
      const dd = 28 + Math.pow(rng.float(), 1.6) * 220;
      const d = side * dd;
      road.at(s, r);
      const px = r.x + Math.cos(r.heading) * d, pz = r.z + Math.sin(r.heading) * d;
      const dens = Noise.fbm((px % 100000) / 150, (pz % 100000) / 150, 3, s32 + 21);
      if (!rng.chance(0.15 + smoothstep(0.0, 0.3, dens) * 0.85)) continue;
      const y = this.groundY(s, d);
      const conifer = rng.chance(0.55);
      const h = rng.range(7, 16) * (dd < 40 ? 0.7 : 1);
      const tf = M4.mul(M4.T(px - ax, y - 0.2, pz - az), M4.rotY(rng.range(0, 6.28)), M4.rotZ(rng.range(-0.04, 0.04)));
      const tv = rng.range(0.75, 1.2);
      if (conifer) {
        bark.cylinder(tf, 0.22 * h / 12, 0.05, h * 0.9, 6, false, 0.5);
        leaves.tint = [0.55 * tv, 0.75 * tv, 0.55 * tv];
        for (let l = 0; l < 4; l++) {
          const f = l / 4;
          const y0 = h * (0.22 + f * 0.6), rr = h * (0.32 - f * 0.2) * rng.range(0.85, 1.1);
          leaves.cylinder(M4.mul(tf, M4.T(0, y0, 0)), rr, 0.02, h * 0.42, 8, true, 0.3);
        }
      } else {
        bark.cylinder(tf, 0.25 * h / 12, 0.1, h * 0.55, 6, false, 0.5);
        leaves.tint = [0.9 * tv, 1.0 * tv, 0.75 * tv];
        const n = 3 + rng.int(3);
        for (let b = 0; b < n; b++) {
          const an = b / n * 6.28 + rng.range(0, 1);
          leaves.blob(M4.mul(tf, M4.T(Math.cos(an) * h * 0.14, h * rng.range(0.55, 0.8), Math.sin(an) * h * 0.14)), h * rng.range(0.2, 0.28), rng.int(1000), 0.18, 7, 11);
        }
        leaves.blob(M4.mul(tf, M4.T(0, h * 0.85, 0)), h * 0.22, rng.int(1000), 0.18, 7, 11);
      }
    }
    for (let t = 0; t < farN; t++) {
      const s = s0 + rng.range(0, World.chunkLen);
      const side = rng.chance(0.5) ? 1 : -1;
      const d = side * rng.range(160, 700);
      road.at(s, r);
      const px = r.x + Math.cos(r.heading) * d, pz = r.z + Math.sin(r.heading) * d;
      const dens = Noise.fbm((px % 100000) / 220, (pz % 100000) / 220, 3, s32 + 21);
      if (dens < 0.02) continue;
      const y = this.groundY(s, d);
      if (y - r.y > 160) continue;
      const h = rng.range(9, 17);
      const tf = M4.mul(M4.T(px - ax, y - 0.5, pz - az), M4.rotY(rng.range(0, 6.28)));
      const tv = rng.range(0.7, 1.1);
      woods.tint = [0.5 * tv, 0.7 * tv, 0.5 * tv];
      if (rng.chance(0.6)) woods.cylinder(tf, h * 0.3, 0.05, h, 6, false, 0.3);
      else {
        woods.tint = [0.8 * tv, 0.95 * tv, 0.65 * tv];
        woods.blob(M4.mul(tf, M4.T(0, h * 0.55, 0), M4.S(1, 0.85, 1)), h * 0.4, rng.int(1000), 0.2, 4, 6);
      }
    }
    for (let t = 0; t < 14; t++) {
      const s = s0 + rng.range(0, World.chunkLen);
      const side = rng.chance(0.5) ? 1 : -1;
      const d = side * rng.range(24, 34);
      const y = this.groundY(s, d);
      const p = road.point(s, d, {});
      leaves.tint = [0.95, 1.1, 0.7];
      const rr = rng.range(0.6, 1.4);
      leaves.blob(M4.mul(M4.T(p.x - ax, y + rr * 0.4, p.z - az), M4.S(1.3, 0.7, 1.3)), rr, rng.int(1000), 0.35, 4, 7);
    }
    if (!bark.isEmpty) { const m = bark.mesh(this.mBark); m.castShadow = true; node.add(m); }
    if (!leaves.isEmpty) { const m = leaves.mesh(this.mLeaves); m.castShadow = true; m.receiveShadow = true; node.add(m); }
    if (!woods.isEmpty) { const m = woods.mesh(this.mLeaves); m.receiveShadow = true; node.add(m); }

    // median light poles every 60 m
    const poles = new MeshBuilder(), heads = new MeshBuilder(), pools = new MeshBuilder();
    let sp = Math.ceil(s0 / 60) * 60;
    while (sp < s0 + World.chunkLen) {
      road.at(sp, r);
      const base = P(sp, 0, 0.81);
      const rot = M4.rotY(-r.heading);
      poles.cylinder(M4.Tv(base), 0.14, 0.09, 12, 10, true);
      for (const side of [1, -1]) {
        poles.cylinder(M4.mul(M4.T(base.x, base.y + 11.6, base.z), rot, M4.rotZ(side > 0 ? -1.45 : 1.45)), 0.06, 0.05, 2.8, 6, false);
        const hp = P(sp, side * 2.8, 0);
        heads.box(M4.mul(M4.T(hp.x, base.y + 11.75, hp.z), rot), 0.7, 0.14, 0.32);
        if (this.tod === 2) {
          const c = P(sp, side * 4.2, 0.04);
          const f = P(sp + 1, 0).sub(P(sp - 1, 0)).normalize(), rt = new THREE.Vector3().crossVectors(f, V(0, 1, 0)).normalize();
          const R = 11;
          const A = c.clone().addScaledVector(rt, -R).addScaledVector(f, R), B = c.clone().addScaledVector(rt, R).addScaledVector(f, R);
          const C = c.clone().addScaledVector(rt, R).addScaledVector(f, -R), D = c.clone().addScaledVector(rt, -R).addScaledVector(f, -R);
          pools.flatQuad(A, B, C, D);
        }
      }
      sp += 60;
    }
    if (!poles.isEmpty) { const m = poles.mesh(this.mSteel); m.castShadow = true; node.add(m); }
    if (!heads.isEmpty) node.add(heads.mesh(this.mLamp));
    if (!pools.isEmpty) { const pn = pools.mesh(this.mPool); pn.renderOrder = 5; node.add(pn); }

    // gantries, overpasses, speed limits, mile markers
    const gK = Math.ceil((s0 - 1500) / 2400), gS = gK * 2400 + 1500;
    if (gK >= 0 && gS >= s0 && gS < s0 + World.chunkLen) this.gantry(node, gS, gK + 1, P);
    const oK = Math.ceil((s0 - 2200) / 3700), oS = oK * 3700 + 2200;
    if (oK >= 0 && oS >= s0 && oS < s0 + World.chunkLen) this.overpass(node, oS, P, ax, az);
    let sl = Math.ceil(s0 / 3200) * 3200 + 250;
    if (sl >= s0 && sl < s0 + World.chunkLen) this.postSign(node, sl, 22.0, 0.75, 0.94, 2.6, this.signMat('sl65', () => Signs.speedLimit(65)), P);
    sl = Math.ceil(s0 / 1609.34) * 1609.34;
    if (sl >= s0 && sl < s0 + World.chunkLen && sl > 1) {
      const n = Math.floor(sl / 1609.34 + 0.5) + 12;
      this.postSign(node, sl, 21.6, 0.3, 0.6, 1.5, this.signMat('mm' + n, () => Signs.mileMarker(n)), P);
    }

    node.position.set(ax - this.ox, 0, az - this.oz);
    node.matrixAutoUpdate = true;
    this.root.add(node);
    this.chunks.set(k, { node, ax, az });
  }

  signMat(key, make) {
    if (this.signCache.has(key)) return this.signCache.get(key);
    const t = tex(make(), { repeat: false });
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0 });
    if (this.tod === 2) { m.emissiveMap = t; m.emissive = new THREE.Color(0xffffff); m.emissiveIntensity = 0.35; }
    this.signCache.set(key, m);
    return m;
  }

  extrude(mb, profile, s0, rows, uvScale, P) {
    const r = {};
    for (let k = 0; k < profile.length - 1; k++) {
      const [d0, y0] = profile[k], [d1, y1] = profile[k + 1];
      const td = d1 - d0, ty = y1 - y0, segLen = Math.hypot(td, ty);
      let pA = 0, pB = 0;
      for (let j = 0; j <= rows; j++) {
        const s = s0 + j * RoadPath.ds;
        this.road.at(s, r);
        const rx = Math.cos(r.heading), rz = Math.sin(r.heading);
        const n2 = V(rx * ty, -td, rz * ty).normalize();
        const A = P(s, d0, y0), B = P(s, d1, y1);
        const v = j * RoadPath.ds * uvScale;
        const ia = mb.vv(A, n2, 0, v), ib = mb.vv(B, n2, segLen * uvScale * 4, v);
        if (j > 0) mb.quad(pA, ia, ib, pB);
        pA = ia; pB = ib;
      }
    }
  }

  postSign(node, s, d, w, h, top, mat, P) {
    const r = this.road.at(s, {});
    const ground = P(s, d, -0.1);
    const post = new MeshBuilder();
    post.box(M4.mul(M4.T(ground.x, ground.y + top / 2, ground.z), M4.rotY(-r.heading)), 0.08, top, 0.08);
    node.add(post.mesh(this.mPost));
    const f = P(s + 1, 0, 0).sub(P(s - 1, 0, 0)).normalize(), rt = new THREE.Vector3().crossVectors(f, V(0, 1, 0)).normalize();
    const c = ground.clone().add(V(0, top - h / 2, 0)).addScaledVector(f, -0.06);
    const hw = rt.clone().multiplyScalar(w / 2), hh = V(0, h / 2, 0);
    const face = new MeshBuilder();
    face.flatQuad(c.clone().sub(hw).sub(hh), c.clone().add(hw).sub(hh), c.clone().add(hw).add(hh), c.clone().sub(hw).add(hh));
    node.add(face.mesh(mat));
    const back = new MeshBuilder();
    const cb = c.clone().addScaledVector(f, 0.01);
    back.flatQuad(cb.clone().add(hw).sub(hh), cb.clone().sub(hw).sub(hh), cb.clone().sub(hw).add(hh), cb.clone().add(hw).add(hh));
    node.add(back.mesh(this.mSignBack));
  }

  gantry(node, s, index, P) {
    const rng = new RNG(index * 7919 + this.seed);
    const r = this.road.at(s, {});
    const rot = M4.rotY(-r.heading);
    const steel = new MeshBuilder();
    const f = P(s + 1, 0, 0).sub(P(s - 1, 0, 0)).normalize(), rt = new THREE.Vector3().crossVectors(f, V(0, 1, 0)).normalize();
    const H = 7.2;
    const left = P(s, 0, 0.81), rightP = P(s, XS.rail + 1.2, -0.1);
    const topY = Math.max(left.y, rightP.y) + H - 0.81;
    for (const b of [left, rightP]) for (const dz of [-0.45, 0.45]) {
      const base = b.clone().addScaledVector(f, dz);
      steel.cylinder(M4.Tv(base), 0.16, 0.16, topY - base.y + 0.6, 10);
    }
    const span = Math.hypot(rightP.x - left.x, rightP.z - left.z);
    const dir = V(rightP.x - left.x, 0, rightP.z - left.z).normalize();
    const yaw = Math.atan2(-dir.z, dir.x);
    for (const [dy, dz] of [[0, -0.45], [0, 0.45], [1.1, -0.45], [1.1, 0.45]]) {
      const a = V(left.x, topY + dy, left.z).addScaledVector(f, dz);
      steel.cylinder(M4.mul(M4.Tv(a), M4.rotY(yaw), M4.rotZ(-Math.PI / 2)), 0.09, 0.09, span, 8, false);
    }
    for (let t = 0; t < span - 1; t += 1.1) {
      const a = V(left.x, topY, left.z).addScaledVector(dir, t);
      const len = Math.hypot(1.1, 1.1);
      for (const dz of [-0.45, 0.45]) steel.cylinder(M4.mul(M4.Tv(a.clone().addScaledVector(f, dz)), M4.rotY(yaw), M4.rotZ(-Math.PI / 4)), 0.04, 0.04, len, 5, false);
    }
    const sm = steel.mesh(this.mSteel); sm.castShadow = true; node.add(sm);
    const exitNo = 20 + index * 3;
    const town1 = rng.pick(TOWNS), town2 = rng.pick(TOWNS.filter(t => t !== town1));
    const route = 10 + rng.int(80), dist = ['1 MILE', '1/2 MILE', '2 MILES'][rng.int(3)];
    const signs = [
      [XS.laneCenter(0) + 1.7, 7.0, `g${index}a`, () => Signs.guide(0, [`I-${80 + (this.seed % 5) * 5} WEST`, town1], '', true)],
      [XS.laneCenter(3) - 0.2, 6.2, `g${index}b`, () => Signs.guide(exitNo, [town2, `Route ${route}`], dist, false)],
    ];
    for (const [d, w, key, img] of signs) {
      const m = this.signMat(key, img);
      const hgt = w * 0.5;
      const pp = P(s, d, 0);
      const c = V(pp.x, topY + 0.55, pp.z).addScaledVector(f, -0.6);
      const hw = rt.clone().multiplyScalar(w / 2), hh = V(0, hgt / 2, 0);
      const face = new MeshBuilder();
      face.flatQuad(c.clone().sub(hw).sub(hh), c.clone().add(hw).sub(hh), c.clone().add(hw).add(hh), c.clone().sub(hw).add(hh));
      node.add(face.mesh(m));
      const back = new MeshBuilder();
      const cb = c.clone().addScaledVector(f, 0.05);
      back.box(M4.mul(M4.Tv(cb), rot), w, hgt, 0.08);
      const bm = back.mesh(this.mSignBack); bm.castShadow = true; node.add(bm);
    }
  }

  overpass(node, s, P, ax, az) {
    const r = this.road.at(s, {});
    const f = P(s + 1, 0, 0).sub(P(s - 1, 0, 0)).normalize(), rt = new THREE.Vector3().crossVectors(f, V(0, 1, 0)).normalize();
    const c0 = P(s, 0, 0);
    const deckY = c0.y + 6.8;
    const conc = new MeshBuilder(), earth = new MeshBuilder(true);
    const rot = M4.rotY(-r.heading);
    const halfW = 6.5, span = 27;
    conc.box(M4.mul(M4.T(c0.x, deckY - 0.75, c0.z), rot), span * 2 + 4, 1.5, halfW * 2);
    for (const side of [-1, 1]) {
      const p = V(c0.x, deckY + 0.5, c0.z).addScaledVector(f, side * (halfW - 0.2));
      conc.box(M4.mul(M4.Tv(p), rot), span * 2 + 4, 1.0, 0.35);
    }
    for (const side of [-1, 1]) {
      const a = P(s, side * (span - 1), 0);
      conc.box(M4.mul(M4.T(a.x, (deckY - 1.5 + a.y - 1) / 2, a.z), rot), 1.6, deckY - 1.5 - a.y + 1, halfW * 2 + 1);
    }
    for (const dz of [-3.5, 0, 3.5]) {
      const a = c0.clone().addScaledVector(f, dz).add(V(0, 0.81, 0));
      conc.cylinder(M4.Tv(a), 0.45, 0.45, deckY - 1.5 - a.y, 12);
    }
    const deckTop = new MeshBuilder();
    const ext = 140;
    const pt = (along, across, y) => c0.clone().addScaledVector(rt, along).addScaledVector(f, across).setY(y);
    const rampY = aa => {
      const ad = Math.abs(aa);
      if (ad <= span + 1) return deckY;
      const q = this.road.project(c0.x + rt.x * aa + ax, c0.z + rt.z * aa + az, s);
      const g = this.groundY(q.s, q.d) + 0.2;
      return mix(deckY, g, smoothstep(span + 1, ext, ad));
    };
    let prev = null;
    const up = V(0, 1, 0);
    const earthRows = [];
    for (let aa = -ext; aa <= ext + 0.01; aa += 4) {
      const y = rampY(aa);
      const i0 = deckTop.vv(pt(aa, -halfW + 0.4, y + 0.01), up, aa / 12, 0);
      const i1 = deckTop.vv(pt(aa, halfW - 0.4, y + 0.01), up, aa / 12, 1);
      if (prev) deckTop.quad(prev[0], i0, i1, prev[1]);
      prev = [i0, i1];
      if (Math.abs(aa) > span - 0.5) {
        const g0 = y - 0.2;
        const row = [];
        for (const side of [-1, 1]) {
          const ep = pt(aa, side * 14, 0);
          const q = this.road.project(ep.x + ax, ep.z + az, s);
          const gy = this.groundY(q.s, q.d) - 0.3;
          earth.tint = [0.9, 1, 0.8];
          row.push(earth.vv(pt(aa, side * halfW, g0), up, aa / 8, 0), earth.vv(pt(aa, side * 14, gy), up, aa / 8, 1));
        }
        earthRows.push({ aa, row });
      }
    }
    for (let i = 0; i < earthRows.length - 1; i++) {
      const A = earthRows[i], B = earthRows[i + 1];
      if (B.aa - A.aa > 6) continue;
      const b = A.row, nb = B.row;
      earth.quad(b[0], nb[0], nb[1], b[1]);
      earth.quad(b[3], nb[3], nb[2], b[2]);
    }
    const cm = conc.mesh(this.mConcrete); cm.castShadow = true; cm.receiveShadow = true; node.add(cm);
    const dm = deckTop.mesh(this.mDeck); dm.receiveShadow = true; node.add(dm);
    if (!earth.isEmpty) {
      if (!this.mEarth) { this.mEarth = this.mGrass.clone(); this.mEarth.side = THREE.DoubleSide; }
      const em = earth.mesh(this.mEarth); em.receiveShadow = true; node.add(em);
    }
  }
}

let _deck = null;
function deckTexture() {
  if (_deck) return _deck;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), img = x.createImageData(256, 256);
  for (let py = 0; py < 256; py++) for (let px = 0; px < 256; px++) {
    const u = px / 256, v = py / 256;
    const n = Noise.tfbm(u, v, 16, 3, 121), g = Noise.cell(px, py, 122);
    let b = 0.14 + n * 0.02 + (g - 0.5) * 0.04, r = b, gg = b;
    if (Math.abs(v - 0.5) < 0.012 && (u % 0.5) < 0.25) { r = 0.9; gg = 0.72; b = 0.15; }
    const i = (py * 256 + px) * 4;
    img.data[i] = Math.pow(r, 1 / 2.2) * 255; img.data[i + 1] = Math.pow(gg, 1 / 2.2) * 255; img.data[i + 2] = Math.pow(b, 1 / 2.2) * 255; img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  _deck = tex(c);
  return _deck;
}

function disposeTree(n) {
  n.traverse(o => { if (o.geometry) o.geometry.dispose(); });
}
const _pp = {}, _gy = {}, _bp = {}, _g = {}, _ry = {};
