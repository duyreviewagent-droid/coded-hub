// Reptile-Seek props: 80+ kinds of natural "stuff" scattered through the rainforest (fungi, flowers, plants, debris,
// stones, ruins, explorer leftovers, ants, webs...).
//
//   import { Props } from './props.js';
//   const props = new Props(world, { quality });   // after World; uses world.rand() so every player gets the same map
//   props.update(dt, { player, camera, audio });    // per frame: distance-culls the small-detail chunks (+ ants are GPU animated)
//   Props.KINDS                                    // array of the kind names (props.kinds[name] = {count, verts, layer})
//   props.spots[name]                              // up to 40 sample positions [x,y,z,radius] per kind (debug / lab)
//   props.stats                                    // {buildMs, meshes, verts, kinds}
//
// How it is built: each kind makes a few template variants (props_geo.js Tpl: parts per material type) and places them
// with world.rand(). Placements are baked into world-space merged meshes per (layer, material, shadow, chunk):
//   layer 'far'  : bigger things (>~20 cm), 60 m chunks, casts shadows when the kind says so, always drawn (frustum culled)
//   layer 'near' : small detail, 30 m chunks, no shadows, only drawn within ~22-45 m of the camera (depends on player size)
// Materials (props_geo.js makeMat): solid (vertex colour + procedural micro bump + per-vertex roughness/metal/emissive/wind),
// rock (triplanar world rock texture + moss), bark (world bark texture + moss), leaf (alpha atlas, props_tex.js), water, web.
// Walkable things call world.addSurface, solid cores world.addCollider.
import * as THREE from 'three';
import { RNG } from './tex.js';
import { leafAtlas, webTexture } from './props_tex.js';
import { V3, Batch, makeMat } from './props_geo.js';
import STONE from './props_stone.js';
import GROUND from './props_ground.js';
import PLANTS from './props_plants.js';
import FUNGI from './props_fungi.js';

const DEFS = [...STONE, ...GROUND.filter(d => !d.late), ...PLANTS, ...FUNGI, ...GROUND.filter(d => d.late)];
const NEAR_CHUNK = 30, FAR_CHUNK = 60, HALF = 120;
const UP = new V3(0, 1, 0), ONE = [1, 1, 1];
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new V3(), _s = new V3(), _n = new V3();

export class Props {
  constructor(world, opts = {}) {
    const t0 = performance.now();
    this.world = world; this.R = world.rand; this.opts = opts;
    this.batches = new Map(); this.kinds = {}; this.spots = {}; this.near = []; this.antMeshes = []; this.rec = {};
    this.tex = { atlas: leafAtlas(), web: webTexture() };
    this.mats = {}; for (const k of ['solid', 'rock', 'bark', 'leaf', 'water', 'web']) this.mats[k] = makeMat(k, world, this.tex);
    this.group = new THREE.Group(); this.group.name = 'props'; world.scene.add(this.group);
    this.trees = world.trees.map(t => Object.assign(t, { gy: world.terrainH(t.x, t.z) }));
    this._trunkProfiles();
    this.timing = {};
    for (const d of DEFS) { const t = performance.now(); this.cur = this.kinds[d.name] = { name: d.name, layer: d.layer, shadow: !!d.shadow, count: 0, verts: 0 };
      try { d.fn(this); } catch (e) { console.error('props kind failed', d.name, e); } this.timing[d.name] = performance.now() - t; }
    let verts = 0, meshes = 0;
    for (const b of this.batches.values()) {
      const g = b.build(); verts += g.attributes.position.count; meshes++;
      const m = new THREE.Mesh(g, this.mats[b.mat]); m.castShadow = b.shadow; m.receiveShadow = true; m.matrixAutoUpdate = false;
      if (b.mat === 'water' || b.mat === 'web') m.renderOrder = 3;
      m.name = 'props:' + b.key; this.group.add(m);
      if (b.layer === 'near') this.near.push({ m, bb: g.boundingBox });
    }
    this.batches = null;
    this._buildAnts();
    this.stats = { buildMs: performance.now() - t0, meshes, verts, kinds: Object.keys(this.kinds).length };
  }

  // ------------------------------------------------------------------ placement API used by the kind files
  rand() { return this.R(); }
  rr(a, b) { return a + (b - a) * this.R(); }
  pick(a) { return a[Math.floor(this.R() * a.length)]; }
  gy(x, z) { return this.world.terrainH(x, z); }
  // surface normal of the walkable height (terrain + rocks/logs/props surfaces when surf)
  normal(x, z, surf = false, e = .12) {
    const h = surf ? (a, b) => this.world.height(a, b) : (a, b) => this.world.terrainH(a, b);
    return _n.set(h(x - e, z) - h(x + e, z), 2 * e, h(x, z - e) - h(x, z + e)).normalize().clone();
  }
  // quaternion: yaw about up, tilted toward ground normal by k (0..1)
  gq(x, z, yaw = 0, k = 1, surf = false) {
    const n = this.normal(x, z, surf); n.lerp(UP, 1 - k).normalize();
    return new THREE.Quaternion().setFromUnitVectors(UP, n).multiply(_q2.setFromAxisAngle(UP, yaw));
  }
  // random dry free spot; ~70% within maxR of the spawn, the rest anywhere on the map
  spot(rad = .3, o = {}) {
    const w = this.world, near = o.near ?? .7, maxR = o.maxR ?? 60;
    for (let k = 0; k < (o.tries || 40); k++) {
      let x, z;
      if (o.cx !== undefined) { const a = this.R() * 6.283, d = (o.rmin || 0) + Math.sqrt(this.R()) * ((o.rmax || 3) - (o.rmin || 0)); x = o.cx + Math.cos(a) * d; z = o.cz + Math.sin(a) * d; }
      else if (this.R() < near) { const a = this.R() * 6.283, d = Math.sqrt(this.R()) * maxR; x = Math.cos(a) * d; z = Math.sin(a) * d; }
      else { x = (this.R() - .5) * 224; z = (this.R() - .5) * 224; }
      if (Math.abs(x) > HALF - 7 || Math.abs(z) > HALF - 7) continue;
      if (!o.water && (w.inWater(x, z) || !w.isFree(x, z, rad))) continue;
      if (o.minR && Math.hypot(x, z) < o.minR) continue;
      if (o.test && !o.test(x, z)) continue;
      return { x, z, y: o.surf ? w.height(x, z) : w.terrainH(x, z) };
    }
    return null;
  }
  // pick a tree (kinds: array of 'giant'|'mid'|'palm'); biased toward the spawn area
  tree(kinds, maxR = 60, near = .7) {
    const list = this.trees.filter(t => kinds.includes(t.kind)); if (!list.length) return null;
    if (this.R() < near) { const n = list.filter(t => Math.hypot(t.x, t.z) < maxR); if (n.length) return n[Math.floor(this.R() * n.length)]; }
    return list[Math.floor(this.R() * list.length)];
  }
  // place a template. rot: yaw number or Quaternion; s: number or Vector3; tint: linear rgb multiplier
  put(tpl, x, y, z, rot = 0, s = 1, tint = ONE) {
    const k = this.cur, q = typeof rot === 'number' ? _q.setFromAxisAngle(UP, rot) : rot;
    const M = new THREE.Matrix4().compose(_p.set(x, y, z), q, typeof s === 'number' ? _s.set(s, s, s) : s);
    const cs = k.layer === 'near' ? NEAR_CHUNK : FAR_CHUNK, cx = Math.floor((x + HALF) / cs), cz = Math.floor((z + HALF) / cs);
    for (const mat in tpl.parts) {
      const part = tpl.parts[mat], sh = k.shadow && mat !== 'water' && mat !== 'web';
      const key = k.layer + '|' + mat + '|' + (sh ? 1 : 0) + '|' + cx + ',' + cz;
      let b = this.batches.get(key); if (!b) this.batches.set(key, b = new Batch(key, mat, k.layer, sh, cx, cz, cs));
      b.push(part, M, tint); k.verts += part.p.length / 3;
    }
    k.count++;
    const sp = this.spots[k.name] || (this.spots[k.name] = []);
    if (sp.length < 40) { const f = _p.set(0, 0, 1).applyQuaternion(q); sp.push([x, y, z, tpl.r * (typeof s === 'number' ? s : Math.max(s.x, s.y, s.z)), Math.atan2(f.z, f.x)]); }
  }
  remember(key, v) { (this.rec[key] || (this.rec[key] = [])).push(v); }

  // ------------------------------------------------------------------ tree trunk profiles (measured from the trunk mesh)
  // Radial extent of every (non-palm) trunk per 25 cm height band and 32 angle sectors, 0..10 m above the ground,
  // so things can sit exactly on the bark (buttresses and lean included).
  _trunkProfiles() {
    const w = this.world, HB = 40, AB = 32; this.HB = HB; this.AB = AB;
    const trees = this.trees.filter(t => t.kind !== 'palm'), grid = new Map();
    for (const t of trees) { t.prof = new Float32Array(HB * AB); const k = Math.floor(t.x / 4) + ',' + Math.floor(t.z / 4); (grid.get(k) || grid.set(k, []).get(k)).push(t); }
    let mesh = null; const bk = w.tex && w.tex.bark && w.tex.bark.map;
    w.scene.traverse(o => { if (!mesh && o.isMesh && o.material && o.material.map === bk && o.material.normalScale && o.material.normalScale.x > 1.3 && o.geometry.attributes.position.count > 50000) mesh = o; });
    if (mesh) {
      const P = mesh.geometry.attributes.position.array;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2], cx = Math.floor(x / 4), cz = Math.floor(z / 4);
        let done = false;
        for (let a = -1; a <= 1 && !done; a++) for (let b = -1; b <= 1 && !done; b++) { const L = grid.get((cx + a) + ',' + (cz + b)); if (!L) continue;
          for (const t of L) { const dx = x - t.x, dz = z - t.z, d2 = dx * dx + dz * dz, lim = t.r * 4.2 + .3; if (d2 > lim * lim) continue;
            const hb = Math.floor((y - t.gy) / .25); if (hb < 0 || hb >= HB || y - t.gy > t.h * .5) { done = true; break; }
            const yy = y - t.gy, giant = t.kind === 'giant', an = t.r * (1 - yy / t.h * .55) * (1 + .5 * Math.exp(-yy / (giant ? 1.2 : .5)));
            if (d2 > (an * (giant ? 3.4 : 1.6) + .1) ** 2) { done = true; break; }
            const ab = Math.floor(((Math.atan2(dz, dx) / 6.2832) + 1) % 1 * AB) % AB, d = Math.sqrt(d2);
            if (d > t.prof[hb * AB + ab]) t.prof[hb * AB + ab] = d; done = true; break; } }
      }
    }
    for (const t of trees) for (let h = 0; h < HB; h++) for (let a = 0; a < AB; a++) { const i = h * AB + a; if (t.prof[i] > 0) continue;
      const y = h * .25 + .12, giant = t.kind === 'giant'; t.prof[i] = t.r * (1 - y / t.h * .55) * (1 + .5 * Math.exp(-y / (giant ? 1.2 : .5))); }
  }
  // point on the bark of tree t at height h above its base, angle a. Returns {x,y,z,nx,nz,r}
  trunkPt(t, h, a) {
    if (!t.prof) { const r = t.r; return { x: t.x + Math.cos(a) * r, y: t.gy + h, z: t.z + Math.sin(a) * r, nx: Math.cos(a), nz: Math.sin(a), r }; }
    const hb = Math.max(0, Math.min(this.HB - 1, Math.floor(h / .25))), af = (((a / 6.2832) % 1) + 1) % 1 * this.AB, a0 = Math.floor(af) % this.AB, a1 = (a0 + 1) % this.AB, f = af - Math.floor(af);
    const r = t.prof[hb * this.AB + a0] * (1 - f) + t.prof[hb * this.AB + a1] * f;
    return { x: t.x + Math.cos(a) * r, y: t.gy + h, z: t.z + Math.sin(a) * r, nx: Math.cos(a), nz: Math.sin(a), r };
  }

  // ------------------------------------------------------------------ ants (GPU animated along trails)
  addAntTrail(pts) { (this._trails || (this._trails = [])).push(pts); }
  _buildAnts() {
    const trails = this._trails || []; if (!trails.length) return;
    const ant = this._antGeo, SAMP = 64;
    const data = new Float32Array(SAMP * trails.length * 4);
    trails.forEach((pts, row) => { const c = new THREE.CatmullRomCurve3(pts); for (let i = 0; i < SAMP; i++) { const p = c.getPointAt(i / (SAMP - 1)); const o = (row * SAMP + i) * 4; data[o] = p.x; data[o + 1] = this.world.height(p.x, p.z) + .001; data[o + 2] = p.z; data[o + 3] = 1; } });
    const tex = new THREE.DataTexture(data, SAMP, trails.length, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: 0 });
    const u = this.world.uniforms;
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = u.uTime; sh.uniforms.uPath = { value: tex };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 aAnt; uniform float uTime; uniform highp sampler2D uPath;
        vec3 antP(float s, int row){ float f = clamp(s, 0., 1.) * ${SAMP - 1}.; int i = int(floor(f)); int j = min(i + 1, ${SAMP - 1});
          return mix(texelFetch(uPath, ivec2(i, row), 0).xyz, texelFetch(uPath, ivec2(j, row), 0).xyz, fract(f)); }`)
        .replace('#include <beginnormal_vertex>', `
          int row = int(aAnt.x + .5); float sp = aAnt.z; float s = fract(aAnt.y + uTime * sp);
          if (sp < 0.) s = 1. - fract(aAnt.y - uTime * sp);
          float ds = sp < 0. ? -.004 : .004;
          vec3 P0 = antP(s, row), P1 = antP(s + ds, row); vec3 fw = P1 - P0; fw.y *= .5; fw = normalize(fw + vec3(1e-5, 0., 0.));
          vec3 sd = normalize(cross(vec3(0., 1., 0.), fw)); vec3 up = cross(fw, sd);
          mat3 B = mat3(sd, up, fw);
          vec3 objectNormal = B * normal;`)
        .replace('#include <begin_vertex>', `
          vec3 lp = position; if (position.y > .0005 && abs(position.x) > .0016) lp.z += sin(uTime * 38. + aAnt.y * 50. + position.z * 900.) * .0007;
          vec3 transformed = P0 + sd * aAnt.w + B * lp;`);
    };
    mat.customProgramCacheKey = () => 'props_ants';
    trails.forEach((pts, row) => {
      const len = new THREE.CatmullRomCurve3(pts).getLength();
      const n = Math.round(Math.min(260, 40 + len * 12)), g = new THREE.InstancedBufferGeometry(); g.index = ant.index; for (const k in ant.attributes) g.setAttribute(k, ant.attributes[k]);
      const A = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const ret = this.R() < .5; A[i * 4] = row; A[i * 4 + 1] = this.R(); A[i * 4 + 2] = (ret ? -1 : 1) * (.022 + this.R() * .012) / len; A[i * 4 + 3] = (this.R() - .5) * .025; }
      g.setAttribute('aAnt', new THREE.InstancedBufferAttribute(A, 4)); g.instanceCount = n;
      const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.name = 'props:ants' + row; this.group.add(m);
      const bb = new THREE.Box3().setFromPoints(pts); this.antMeshes.push({ m, bb });
    });
  }

  // ------------------------------------------------------------------ per frame
  update(dt, ctx = {}) {
    const cam = ctx.camera && ctx.camera.position; if (!cam) return;
    const S = (ctx.player && ctx.player.S) || .4, vis = Math.max(22, Math.min(45, S * 170)), v2 = vis * vis;
    for (let i = 0; i < this.near.length; i++) { const n = this.near[i], b = n.bb;
      const dx = Math.max(b.min.x - cam.x, 0, cam.x - b.max.x), dz = Math.max(b.min.z - cam.z, 0, cam.z - b.max.z); n.m.visible = dx * dx + dz * dz < v2; }
    for (let i = 0; i < this.antMeshes.length; i++) { const n = this.antMeshes[i], b = n.bb;
      const dx = Math.max(b.min.x - cam.x, 0, cam.x - b.max.x), dz = Math.max(b.min.z - cam.z, 0, cam.z - b.max.z); n.m.visible = dx * dx + dz * dz < 400; }
  }
  dispose() { this.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); for (const k in this.mats) this.mats[k].dispose(); this.world.scene.remove(this.group); }
}
Props.KINDS = DEFS.map(d => d.name);
