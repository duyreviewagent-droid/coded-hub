// world.js — builds a map from its definition (maps.js) and answers physics questions.
// Units are metres, y is up. The arena is 2*HALF wide, centred on 0,0. All solid things are axis-aligned boxes
// (world.boxes) kept in a 4 m grid; the ground is a height function. Bases sit in the corners.
//
//   world.ground(x,z)                terrain height
//   world.support(x,z,y,r)           highest walkable top under a circle (terrain or box tops ≤ y + STEP)
//   world.pushOut(p, r, h)           moves p (feet) out of boxes sideways; returns true if it hit something
//   world.ray(o, d, max, skip)       -> { t, x,y,z, nx,ny,nz, box } | null     d must be unit length
//   world.queryBoxes(minx,minz,maxx,maxz, cb)
//   world.damageBlocks(p, radius, dmg) -> blocks destroyed (base walls are destructible)
//   world.bases[i] = { i, x, z, y, color, core:{ hp, max, mesh, pos }, spawn:{x,z}, face }
//   world.chests = [{ i, x,y,z, rarity, open, t, mesh, lid }]  world.treasures = [{ i, x,y,z, kind, taken, mesh }]
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RNG } from './tex.js';
import { pbr, ptex } from './pbr.js';
import { terrainMaterial } from './terrain.js';
import { Forest, Grass, wind } from './trees.js';
import { model, SIZES } from './models.js';

export const HALF = 80;
export const STEP = 0.55;
const CELL = 4, GN = Math.ceil((HALF * 2 + 16) / CELL), GO = HALF + 8;
export const TEAM_COLORS = [0xe23b3b, 0x2f7fe8, 0x37b24d, 0xf2c12e];
export const TEAM_NAMES = ['Red', 'Blue', 'Green', 'Yellow'];
export const BASE_SPOTS = [[-60, -60], [60, 60], [60, -60], [-60, 60]];   // 2 players use opposite corners
export const RARITY = [
  { name: 'Common', color: 0x9aa4ad }, { name: 'Uncommon', color: 0x46c35a }, { name: 'Rare', color: 0x3c8cff },
  { name: 'Epic', color: 0xa64dff }, { name: 'Legendary', color: 0xffb21e },
];

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

export class World {
  constructor(scene, def, { seed = 1, nBases = 4, quality = 'high' } = {}) {
    this.scene = scene; this.def = def; this.seed = seed;
    this.rand = RNG(seed * 7919 + def.id.length * 31);
    this.group = new THREE.Group(); scene.add(this.group);
    this.boxes = []; this.grid = Array.from({ length: GN * GN }, () => []); this._stamp = 0;
    this.buckets = new Map(); this.mats = new Map();
    this.chests = []; this.treasures = []; this.bases = []; this.waterLevel = def.water ?? -99;
    this.anim = [];                       // things to tick (flags, water, spinning treasures)
    this.surface = def.surface || 'grass';
    this.quality = quality;
    this.nBases = nBases;
    this.baseSpots = BASE_SPOTS.slice(0, nBases).map(([x, z]) => ({ x, z }));
    for (const b of this.baseSpots) b.y = def.height(b.x, b.z);
    this.forest = new Forest();
    this._buildTerrain();
    const K = this.kit();
    def.build(K, this.rand);
    this._buildBases(K);
    this._scatterLoot(K, def.chests ?? 24, def.treasures ?? 36);
    this._finalize();
    this.forest.build(this.group);
    this._grass();
  }

  // ---------------- terrain ----------------
  ground(x, z) {
    let h = this.def.height(x, z);
    for (const b of this.baseSpots) {
      const d = Math.hypot(x - b.x, z - b.z);
      if (d < 22) { const k = d < 13 ? 1 : 1 - smooth((d - 13) / 9); h = h + (b.y - h) * k; }
    }
    const e = Math.max(Math.abs(x), Math.abs(z));      // rim hills keep everyone in
    if (e > HALF - 6) h += Math.min(9, (e - (HALF - 6)) * 1.1) + Math.max(0, e - HALF - 4) * .25;
    return h;
  }
  _buildTerrain() {
    const def = this.def, N = this.quality === 'low' ? 120 : def.id === 'town' ? 260 : 200, S = (HALF + 30) * 2;
    const g = new THREE.PlaneGeometry(S, S, N, N); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), lw = new Float32Array(pos.count * 3);
    const T = def.terrain, out = [0, 0, 0];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = this.ground(x, z);
      pos.setY(i, y);
      const e = .7, slope = Math.hypot(this.ground(x + e, z) - this.ground(x - e, z), this.ground(x, z + e) - this.ground(x, z - e)) / (2 * e);
      out[0] = out[1] = out[2] = 0;
      T.mix(x, z, y, slope, out);
      // the rim hills and base pads
      const rim = Math.max(Math.abs(x), Math.abs(z)) - (HALF - 5);
      if (rim > 0 && T.rim != null) out[T.rim] = Math.max(out[T.rim], smooth(rim / 5));
      for (const b of this.baseSpots) { const d = Math.max(Math.abs(x - b.x), Math.abs(z - b.z)); if (d < 14 && T.pad != null) { out[0] *= smooth((d - 11) / 3); out[1] *= smooth((d - 11) / 3); out[2] *= smooth((d - 11) / 3); if (T.pad >= 0) out[T.pad] = Math.max(out[T.pad], 1 - smooth((d - 11.5) / 2.5)); } }
      lw[i * 3] = out[0]; lw[i * 3 + 1] = out[1]; lw[i * 3 + 2] = out[2];
      const v = .92 + this._n2(x * .05, z * .05) * .16;
      col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('lw', new THREE.BufferAttribute(lw, 3));
    g.computeVertexNormals();
    const m = terrainMaterial(T);
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.name = 'terrain';
    this.group.add(mesh); this.terrain = mesh;
    if (def.water != null) {
      const wg = new THREE.PlaneGeometry(S, S, 1, 1); wg.rotateX(-Math.PI / 2);
      const nm = new THREE.TextureLoader().load('assets/tex/water/normals.jpg'); nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.repeat.set(S / 9, S / 9);
      const wm = new THREE.MeshPhysicalMaterial({ color: def.waterColor ?? 0x2a6a7a, roughness: .04, metalness: 0, transparent: true, opacity: .86, normalMap: nm, normalScale: new THREE.Vector2(.35, .35), envMapIntensity: 1.2, ior: 1.33, specularIntensity: 1 });
      const w = new THREE.Mesh(wg, wm); w.position.y = def.water; w.receiveShadow = true; this.group.add(w); this.water = w;
      if (def.ice) { wm.color.set(0xd6eaf4); wm.opacity = .94; wm.roughness = .12; wm.normalScale.set(.05, .05); nm.repeat.set(S / 30, S / 30); }
      else this.anim.push((t) => { nm.offset.set(t * .012, t * .007); });
    }
  }
  _n2(x, z) { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; const a = Math.sin(x * 1.7 + Math.cos(z * 1.3)) * .5 + .5, b = Math.sin(z * 2.1 + Math.cos(x * .9)) * .5 + .5; return (a + b) * .5 * .85 + (s - Math.floor(s)) * .15; }
  inWater(x, z, y) { return this.def.water != null && !this.def.ice && y < this.def.water - .2 && this.ground(x, z) < this.def.water - .1; }

  // ---------------- collision grid ----------------
  addBox(minx, miny, minz, maxx, maxy, maxz, kind = 'static', ref = null) {
    const b = { min: { x: minx, y: miny, z: minz }, max: { x: maxx, y: maxy, z: maxz }, kind, ref, id: this.boxes.length, dead: false, stamp: 0 };
    this.boxes.push(b);
    this._cells(minx, minz, maxx, maxz, cell => cell.push(b));
    return b;
  }
  removeBox(b) {
    if (b.dead) return; b.dead = true;
    this._cells(b.min.x, b.min.z, b.max.x, b.max.z, cell => { const i = cell.indexOf(b); if (i >= 0) cell.splice(i, 1); });
  }
  _cells(minx, minz, maxx, maxz, fn) {
    const x0 = clampi(Math.floor((minx + GO) / CELL)), x1 = clampi(Math.floor((maxx + GO) / CELL));
    const z0 = clampi(Math.floor((minz + GO) / CELL)), z1 = clampi(Math.floor((maxz + GO) / CELL));
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) fn(this.grid[gx * GN + gz]);
  }
  queryBoxes(minx, minz, maxx, maxz, cb) {
    const st = ++this._stamp;
    this._cells(minx, minz, maxx, maxz, cell => { for (const b of cell) { if (b.stamp === st) continue; b.stamp = st; if (b.max.x >= minx && b.min.x <= maxx && b.max.z >= minz && b.min.z <= maxz) cb(b); } });
  }
  support(x, z, y, r = .3) {
    let h = this.ground(x, z);
    if (this.def.ice && this.def.water != null) h = Math.max(h, this.def.water);
    this.queryBoxes(x - r, z - r, x + r, z + r, b => { if (b.kind === 'pass') return; if (b.max.y <= y + STEP && b.max.y > h) h = b.max.y; });
    return h;
  }
  // push a standing cylinder (feet p, radius r, height h) out of every box it overlaps
  pushOut(p, r, h) {
    let hit = false;
    this.queryBoxes(p.x - r, p.z - r, p.x + r, p.z + r, b => {
      if (b.kind === 'pass') return;
      if (b.max.y <= p.y + STEP || b.min.y >= p.y + h) return;
      const cx = Math.max(b.min.x, Math.min(p.x, b.max.x)), cz = Math.max(b.min.z, Math.min(p.z, b.max.z));
      let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) return;
      hit = true;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
      else { // centre inside the box: leave by the nearest side
        const o = [p.x - b.min.x + r, b.max.x - p.x + r, p.z - b.min.z + r, b.max.z - p.z + r], m = Math.min(...o);
        if (m === o[0]) p.x = b.min.x - r; else if (m === o[1]) p.x = b.max.x + r; else if (m === o[2]) p.z = b.min.z - r; else p.z = b.max.z + r;
      }
    });
    const lim = HALF - 1; p.x = Math.max(-lim, Math.min(lim, p.x)); p.z = Math.max(-lim, Math.min(lim, p.z));
    return hit;
  }
  // head bump: lowest box bottom above y within the circle
  ceiling(x, z, y, r = .3) {
    let c = Infinity;
    this.queryBoxes(x - r, z - r, x + r, z + r, b => { if (b.kind !== 'pass' && b.min.y >= y - .05 && b.min.y < c) c = b.min.y; });
    return c;
  }
  blocked(x, z, y, h = 1.6, r = .35) {   // is a standing body at (x,z) with feet y inside something?
    let hit = false;
    this.queryBoxes(x - r, z - r, x + r, z + r, b => { if (!hit && b.kind !== 'pass' && b.max.y > y + STEP && b.min.y < y + h) hit = true; });
    return hit;
  }

  ray(o, d, max = 200, ignoreKind = null) {
    let best = null, bt = max;
    // boxes along the ray: walk the grid cells it crosses
    const st = ++this._stamp;
    const steps = Math.ceil(max / (CELL * .5));
    const len = Math.min(max, steps * CELL * .5);
    for (let s = 0; s <= steps; s++) {
      const t = Math.min(len, s * CELL * .5);
      if (t > bt + CELL) break;
      const x = o.x + d.x * t, z = o.z + d.z * t;
      const gx = Math.floor((x + GO) / CELL), gz = Math.floor((z + GO) / CELL);
      for (let ax = gx - 1; ax <= gx + 1; ax++) for (let az = gz - 1; az <= gz + 1; az++) {
        if (ax < 0 || az < 0 || ax >= GN || az >= GN) continue;
        for (const b of this.grid[ax * GN + az]) {
          if (b.stamp === st) continue; b.stamp = st;
          if (b.kind === 'pass' || b.kind === ignoreKind) continue;
          const r = rayBox(o, d, b, bt);
          if (r && r.t < bt) { bt = r.t; best = r; best.box = b; }
        }
      }
    }
    // ground: march, then refine
    const tg = this._rayGround(o, d, bt);
    if (tg != null && tg < bt) {
      bt = tg; const x = o.x + d.x * tg, z = o.z + d.z * tg;
      const e = .4, nx = this.ground(x - e, z) - this.ground(x + e, z), nz = this.ground(x, z - e) - this.ground(x, z + e);
      const n = new THREE.Vector3(nx, 2 * e, nz).normalize();
      best = { t: tg, x, y: this.ground(x, z), z, nx: n.x, ny: n.y, nz: n.z, box: null, ground: true };
    }
    if (best) { best.x = o.x + d.x * best.t; best.y = o.y + d.y * best.t; best.z = o.z + d.z * best.t; }
    return best;
  }
  _rayGround(o, d, max) {
    let prev = 0, step = .6;
    if (o.y < this.ground(o.x, o.z)) return 0;
    for (let t = step; t <= max + step; t += step) {
      const tt = Math.min(t, max), x = o.x + d.x * tt, y = o.y + d.y * tt, z = o.z + d.z * tt;
      if (y < this.ground(x, z)) {
        let a = prev, b = tt;
        for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (o.y + d.y * m < this.ground(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
        return b;
      }
      prev = tt; if (tt >= max) break;
      if (t > 20) step = 1.2;
    }
    return null;
  }
  // straight-line visibility (for bots and explosions)
  clear(a, b, ignoreKind = null) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz);
    if (L < .01) return true;
    const h = this.ray(a, { x: dx / L, y: dy / L, z: dz / L }, L, ignoreKind);
    return !h || h.t >= L - .15;
  }

  // ---------------- building kit ----------------
  M(key, opt) {    // shared material
    if (this.mats.has(key)) return this.mats.get(key);
    const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: .85, metalness: 0 }, opt));
    m.name = key; this.mats.set(key, m); return m;
  }
  _add(geo, mat, matrix, shadow = true) {
    geo = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    geo.applyMatrix4(matrix);
    const tile = mat.userData.tile;
    if (tile) {    // project UVs from the dominant axis in world space: real-world texture scale on every box
      const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
        let u, v;
        if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i) * Math.sign(n.getX(i)); v = p.getY(i); } else { u = -p.getX(i) * Math.sign(n.getZ(i)); v = p.getY(i); }
        uv.setXY(i, u / tile, v / tile);
      }
    }
    const key = mat.uuid + (shadow ? 's' : '');
    let b = this.buckets.get(key); if (!b) this.buckets.set(key, b = { mat, geos: [], shadow });
    b.geos.push(geo);
  }
  _finalize() {
    for (const b of this.buckets.values()) {
      // split large buckets so frustum culling still helps
      const chunks = [];
      for (let i = 0; i < b.geos.length; i += 400) chunks.push(b.geos.slice(i, i + 400));
      for (const ch of chunks) {
        const g = mergeGeometries(ch, false); if (!g) continue;
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, b.mat); mesh.castShadow = b.shadow; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
      }
    }
    this.buckets.clear();
  }
  kit() {
    const W = this, rnd = this.rand;
    const GEO = {
      box: new THREE.BoxGeometry(1, 1, 1),
      cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
      cyl6: new THREE.CylinderGeometry(1, 1, 1, 7),
      cone: new THREE.ConeGeometry(1, 1, 9),
      ball: new THREE.IcosahedronGeometry(1, 1),
      ball2: new THREE.IcosahedronGeometry(1, 2),
      sphere: new THREE.SphereGeometry(1, 14, 10),
    };
    // lumpy foliage blob geometry (vertex jitter, cached per seed)
    const blobs = [];
    for (let i = 0; i < 6; i++) {
      const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, r = RNG(100 + i);
      const seen = new Map();
      for (let k = 0; k < p.count; k++) { const key = `${p.getX(k).toFixed(3)},${p.getY(k).toFixed(3)},${p.getZ(k).toFixed(3)}`; let s = seen.get(key); if (s == null) { s = .82 + r() * .3; seen.set(key, s); } p.setXYZ(k, p.getX(k) * s, p.getY(k) * s * .85, p.getZ(k) * s); }
      g.computeVertexNormals(); blobs.push(g);
    }
    const rocks = [];
    for (let i = 0; i < 6; i++) {
      const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, r = RNG(300 + i);
      const f = [r() * 9, r() * 9, r() * 9], seen = new Map();
      for (let k = 0; k < p.count; k++) {
        const key = `${p.getX(k).toFixed(3)},${p.getY(k).toFixed(3)},${p.getZ(k).toFixed(3)}`;
        let v = seen.get(key);
        if (!v) {
          const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
          let d = 1 + Math.sin(x * 2.1 + f[0]) * Math.sin(y * 2.3 + f[1]) * Math.sin(z * 1.9 + f[2]) * .22 + Math.sin(x * 5.3 + y * 4.1 + f[1]) * .05 + Math.sin(z * 6.1 - x * 3.3) * .04;
          // a few flat fracture planes
          for (let c = 0; c < 3; c++) { const nx = Math.cos(f[c] * 3), nz = Math.sin(f[c] * 3), ny = .4 * (c - 1), L = Math.hypot(nx, ny, nz), dot = (x * nx + y * ny + z * nz) / L; if (dot > .72) d *= .72 / dot; }
          v = [x * d, Math.max(-.35, y * d), z * d]; seen.set(key, v);
        }
        p.setXYZ(k, v[0], v[1], v[2]);
      }
      g.computeVertexNormals(); rocks.push(g);
    }
    const mat = (key, opt) => W.M(key, opt);
    const T = {
      wood: () => pbr('brown_planks_05', { grey: true, color: lift(0x8a6a45), tile: 2.4 }),
      plank: c => pbr(c === 0xc8a874 || c === 0xa88a60 ? 'plywood' : 'brown_planks_05', { grey: true, color: lift(c), tile: c === 0xc8a874 ? 2.4 : 2 }),
      brick: (c = 0x9a4b36) => pbr('red_brick_03', { color: rel(c, 0x9a4b36, .4), tile: 2.2 }),
      metal: (c = 0x8a9096, rust = 0) => {
        if (rust >= .6) return pbr('rusty_metal_02', { color: rel(c, 0x7a6a5a, .5), tile: 2.5, rough: 1 });
        if (sat(c) < .12 && rust < .3) return mat('bare' + c, { color: c, roughness: .38, metalness: .9, normalMap: ptex('corrugated_iron', 'nor'), normalScale: new THREE.Vector2(.15, .15) });
        return pbr(rust > .2 ? 'green_metal_rust' : 'blue_metal_plate', { grey: true, color: lift(c, 1.05), tile: 2.5, ns: .6 });
      },
      corr: c => pbr('corrugated_iron', { grey: true, color: lift(c, 1.05), tile: 2.4 }),
      stone: (c = 0x8b8984) => pbr('stone_wall', { grey: true, color: lift(c, 1.1), tile: 2.2 }),
      rockM: (c = 0x8b8984) => pbr(W.def.terrain.rockTex || 'rock_face_03', { color: rel(c, 0x8b8984, .6), tile: 2.5 }),
      bark: (c = 0x5a4430) => pbr('bark_brown_02', { color: rel(c, 0x5a4430, .5), tile: 1.5 }),
      color: (c, rough = .8, metal = 0) => rough >= .8 && !metal ? pbr('plastered_wall', { grey: true, color: lift(c, .95), tile: 3, ns: .35, rough }) : mat('c' + c + rough + metal, { color: c, roughness: rough, metalness: metal }),
      leaf: c => mat('leaf' + c, { color: c, roughness: .9, flatShading: false }),
      glow: c => mat('glow' + c, { color: c, emissive: c, emissiveIntensity: 1.4, roughness: .4 }),
      glass: () => mat('glass', { color: 0x8a98a6, roughness: .05, metalness: 1, envMapIntensity: 1.3 }),
    };
    const place = (geo, m, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0, shadow = true) => {
      _e.set(rx, ry, rz); _q.setFromEuler(_e); _s.set(sx, sy, sz); _p.set(x, y, z);
      _m.compose(_p, _q, _s); W._add(geo, m, _m, shadow);
    };
    const K = {
      W, rnd, T, GEO, HALF,
      h: (x, z) => W.ground(x, z),
      R: (a, b) => a + rnd() * (b - a),
      // a solid box: x,z centre, y = bottom (null = on the ground), w,h,d sizes
      box(x, y, z, w, h, d, m, o = {}) {
        if (y == null) y = Math.min(W.ground(x - w / 2, z - d / 2), W.ground(x + w / 2, z + d / 2), W.ground(x, z)) - (o.sink ?? .05);
        place(GEO.box, m, x, y + h / 2, z, w, h, d, o.ry || 0, 0, 0, o.shadow !== false);
        if (o.collide !== false) {
          if (o.ry && Math.abs(Math.sin(o.ry * 2)) > .05) { const r = Math.max(w, d) * .5 * Math.SQRT1_2 + Math.min(w, d) * .25; W.addBox(x - r, y, z - r, x + r, y + h, z + r); }
          else if (o.ry && Math.abs(Math.sin(o.ry)) > .7) W.addBox(x - d / 2, y, z - w / 2, x + d / 2, y + h, z + w / 2);
          else W.addBox(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2);
        }
        return y + h;
      },
      cyl(x, y, z, r, h, m, o = {}) {
        if (y == null) y = W.ground(x, z) - .1;
        place(o.seg === 7 ? GEO.cyl6 : GEO.cyl, m, x, y + h / 2, z, r, h, r, o.ry || 0, o.rx || 0, o.rz || 0, o.shadow !== false);
        if (o.collide !== false) { const q = r * .85; W.addBox(x - q, y, z - q, x + q, y + h, z + q); }
        return y + h;
      },
      mesh(geo, m, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0, shadow = true) { place(geo, m, x, y, z, sx, sy, sz, ry, rx, rz, shadow); },
      collider(minx, miny, minz, maxx, maxy, maxz, kind) { return W.addBox(minx, miny, minz, maxx, maxy, maxz, kind); },
      // wall between two points (axis aligned), thickness t
      wall(x1, z1, x2, z2, h, t, m, y = null) {
        const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2, w = Math.abs(x2 - x1) || t, d = Math.abs(z2 - z1) || t;
        return K.box(cx, y, cz, w + (x1 !== x2 ? t : 0), h, d + (z1 !== z2 ? t : 0), m);
      },
      free(x, z, r) { let ok = true; W.queryBoxes(x - r, z - r, x + r, z + r, () => { ok = false; }); if (ok) for (const b of W.baseSpots) if (Math.hypot(x - b.x, z - b.z) < 17 + r) ok = false; return ok && Math.abs(x) < HALF - 5 && Math.abs(z) < HALF - 5; },
      blob(x, y, z, s, m, sy = 1) { place(blobs[(rnd() * 6) | 0], m, x, y, z, s, s * sy, s, rnd() * 6); },
      tree(x, z, kind = 'oak', s = 1) {
        const y = W.ground(x, z) - .15;
        const tpl = W.forest.add(kind, x, y, z, s, rnd() * 6.283, rnd);
        const rr = kind === 'pine' || kind === 'snowpine' ? .32 : kind === 'birch' ? .22 : kind === 'palm' ? .26 : .34;
        W.addBox(x - rr * s, y, z - rr * s, x + rr * s, y + tpl.h * s * .75, z + rr * s);
      },
      rock(x, z, s = 1, c = 0x8b8984) {
        const y = W.ground(x, z);
        place(rocks[(rnd() * rocks.length) | 0], T.rockM(c), x, y + s * .12, z, s, s * (.55 + rnd() * .3), s * (.8 + rnd() * .4), rnd() * 6, (rnd() - .5) * .3, (rnd() - .5) * .3);
        if (s > .7) W.addBox(x - s * .7, y - 1, z - s * .7, x + s * .7, y + s * .75, z + s * .7);
      },
      bush(x, z, s = 1, c = 0x3e6b2c) { const y = W.ground(x, z); W.forest.add('bush', x, y - .05, z, s * 1.15, rnd() * 6.283, rnd, W.def.leaf?.bush || 'bush'); },
      crate(x, z, s = 1.2, y = null, c = 0x8a6a45) { return K.box(x, y, z, s, s, s, T.plank(c), { ry: 0 }); },
      barrel(x, z, c = 0x2e5d8a, y = null) {
        const name = c === 0x8a5a2a ? 'wood_barrel' : rnd() < .5 ? 'barrel' : 'barrel_blue';
        if (!model(name)) return K.cyl(x, y, z, .42, 1.05, T.metal(c, .3));
        return K.prop(name, x, z, { s: 1.15, y, ry: rnd() * 6.28 });
      },
      // a real scanned prop (models.js), merged into the static world; collides with its bounding box unless collide:false
      prop(name, x, z, o = {}) {
        const src = model(name); if (!src) return null;
        const s = o.s ?? 1, ry = o.ry ?? 0, y = o.y ?? W.ground(x, z) - (o.sink ?? .02);
        const root = new THREE.Group(); root.add(src); root.position.set(x, y, z); root.rotation.set(o.rx || 0, ry, 0); root.scale.setScalar(s); root.updateMatrixWorld(true);
        src.traverse(m => { if (m.isMesh) W._add(m.geometry, m.material, m.matrixWorld, o.shadow !== false); });
        const sz = SIZES[name] || [1, 1, 1], c = Math.abs(Math.cos(ry)), sn = Math.abs(Math.sin(ry));
        const hx = (sz[0] * c + sz[2] * sn) * s / 2, hz = (sz[0] * sn + sz[2] * c) * s / 2;
        if (o.collide !== false && sz[1] * s > .35) W.addBox(x - hx * .9, y, z - hz * .9, x + hx * .9, y + sz[1] * s, z + hz * .9);
        return y + sz[1] * s;
      },
      log(x, z, len = 5, along = 'x') {
        const y = W.ground(x, z);
        place(GEO.cyl, T.bark(), x, y + .35, z, .38, len, .38, along === 'x' ? 0 : Math.PI / 2, 0, Math.PI / 2);
        if (along === 'x') W.addBox(x - len / 2, y - .2, z - .38, x + len / 2, y + .7, z + .38); else W.addBox(x - .38, y - .2, z - len / 2, x + .38, y + .7, z + len / 2);
      },
      fence(x1, z1, x2, z2, c = 0x7a5c3a) {
        const L = Math.hypot(x2 - x1, z2 - z1), n = Math.ceil(L / 2.4), ax = Math.abs(x2 - x1) > Math.abs(z2 - z1);
        for (let i = 0; i <= n; i++) { const x = x1 + (x2 - x1) * i / n, z = z1 + (z2 - z1) * i / n; K.box(x, null, z, .16, 1.2, .16, T.plank(c), { collide: false }); }
        for (let i = 0; i < n; i++) {
          const xa = x1 + (x2 - x1) * i / n, za = z1 + (z2 - z1) * i / n, xb = x1 + (x2 - x1) * (i + 1) / n, zb = z1 + (z2 - z1) * (i + 1) / n;
          const y = (W.ground(xa, za) + W.ground(xb, zb)) / 2;
          for (const hy of [.45, .9]) place(GEO.box, T.plank(c), (xa + xb) / 2, y + hy, (za + zb) / 2, ax ? L / n : .06, .12, ax ? .06 : L / n);
        }
        const t = .15; W.addBox(Math.min(x1, x2) - t, W.ground((x1 + x2) / 2, (z1 + z2) / 2) - .5, Math.min(z1, z2) - t, Math.max(x1, x2) + t, W.ground((x1 + x2) / 2, (z1 + z2) / 2) + 1.15, Math.max(z1, z2) + t);
      },
      // a simple building: walls with a door gap on one side, flat roof you can stand on, window holes
      house(x, z, w, d, h, m, roofM, door = 's', o = {}) {
        const y = Math.min(W.ground(x - w / 2, z - d / 2), W.ground(x + w / 2, z + d / 2), W.ground(x + w / 2, z - d / 2), W.ground(x - w / 2, z + d / 2)) - .1;
        const t = .3, dw = 1.8, dh = 2.4;
        const side = (s, x1, z1, x2, z2) => {
          if (door.includes(s)) {
            const ax = z1 === z2, L = ax ? x2 - x1 : z2 - z1, mid = ax ? (x1 + x2) / 2 : (z1 + z2) / 2, half = (L - dw) / 2;
            if (ax) { K.box(x1 + half / 2, y, z1, half, h, t, m); K.box(x2 - half / 2, y, z1, half, h, t, m); K.box(mid, y + dh, z1, dw, h - dh, t, m); }
            else { K.box(x1, y, z1 + half / 2, t, h, half, m); K.box(x1, y, z2 - half / 2, t, h, half, m); K.box(x1, y + dh, mid, t, h - dh, dw, m); }
          } else {
            const ax = z1 === z2;
            if (ax) K.box((x1 + x2) / 2, y, z1, Math.abs(x2 - x1) + t, h, t, m); else K.box(x1, y, (z1 + z2) / 2, t, h, Math.abs(z2 - z1) + t, m);
            // windows: dark glass panes on the outside
            const L = Math.abs(ax ? x2 - x1 : z2 - z1), n = Math.floor(L / 3.2);
            const fr = mat('frame', { color: 0xe8e4dc, roughness: .6 });
            for (let i = 0; i < n; i++) {
              const f = (i + .5) / n, out = (s === 'w' || s === 'n') ? -1 : 1, wx = ax ? x1 + (x2 - x1) * f : x1 + out * t * .55, wz = ax ? z1 + out * t * .55 : z1 + (z2 - z1) * f, wy = y + h * .55;
              place(GEO.box, T.glass(), wx, wy, wz, ax ? 1.3 : .05, 1.2, ax ? .05 : 1.3, 0, 0, 0, false);
              // frame, cross bar and sill
              const fx = ax ? 1 : 0, fz = ax ? 0 : 1, ox = ax ? 0 : out * .04, oz = ax ? out * .04 : 0;
              for (const sgn of [-1, 1]) {
                place(GEO.box, fr, wx + fx * sgn * .68 + ox, wy, wz + fz * sgn * .68 + oz, ax ? .08 : .1, 1.3, ax ? .1 : .08, 0, 0, 0, false);
                place(GEO.box, fr, wx + ox, wy + sgn * .64, wz + oz, ax ? 1.44 : .1, .08, ax ? .1 : 1.44, 0, 0, 0, false);
              }
              place(GEO.box, fr, wx + ox, wy, wz + oz, ax ? .05 : .08, 1.2, ax ? .08 : .05, 0, 0, 0, false);
              place(GEO.box, fr, wx + ox * 2.5, wy - .7, wz + oz * 2.5, ax ? 1.6 : .22, .07, ax ? .22 : 1.6, 0, 0, 0, false);
            }
          }
        };
        side('n', x - w / 2, z - d / 2, x + w / 2, z - d / 2); side('s', x - w / 2, z + d / 2, x + w / 2, z + d / 2);
        side('w', x - w / 2, z - d / 2, x - w / 2, z + d / 2); side('e', x + w / 2, z - d / 2, x + w / 2, z + d / 2);
        K.box(x, y + h, z, w + .6, .3, d + .6, roofM);
        K.box(x, y, z, w, .12, d, o.floor || T.plank(0x7a6048), { collide: false });
        if (o.ladder !== false) {  // stairs block outside so roofs are reachable
          const sx = x + w / 2 + .8, sz = z - d / 2 + 1.2;
          const st = Math.ceil(h / .5);
          for (let i = 0; i < st; i++) K.box(sx + (st - i) * 0 , y, sz + i * .8, 1.4, (i + 1) * (h + .3) / st, .8, T.plank(0x6b5238));
        }
        return y;
      },
      chest(x, z, rarity = null, y = null) { W._chestSpot(x, y, z, rarity); },
      treasure(x, z, kind = null, y = null) { W._treasureSpot(x, y, z, kind); },
      animate(fn) { W.anim.push(fn); },
    };
    return K;
  }

  // ---------------- bases ----------------
  _buildBases(K) {
    const blockGeo = new RoundedBoxGeometry(1.2, 1.2, 1.2, 2, .05);
    for (let i = 0; i < this.baseSpots.length; i++) {
      const s = this.baseSpots[i], col = TEAM_COLORS[i];
      const fx = -Math.sign(s.x), fz = -Math.sign(s.z);    // faces the map centre
      const y = s.y;
      // floor pad
      K.box(s.x, y - .4, s.z, 22, .5, 22, pbr('concrete_pavement', { tile: 3 }), { collide: false });
      // destructible walls: a square ring of blocks with an opening towards the middle (two openings)
      const mat = pbr('castle_brick_07', { grey: true, tile: 1 });
      const trim = new THREE.Color(col).lerp(new THREE.Color(0xffffff), .35);
      const spots = [];
      const R = 8, B = 1.2, n = Math.round(R * 2 / B);
      for (let k = 0; k <= n; k++) {
        const a = -R + k * B;
        for (const [bx, bz, side] of [[a, -R, 'n'], [a, R, 's'], [-R, a, 'w'], [R, a, 'e']]) {
          if ((side === 'n' || side === 's') && (k === 0 || k === n)) continue;
          // gaps: centre of the two sides facing the middle
          const facing = (side === 'e' && fx > 0) || (side === 'w' && fx < 0) || (side === 's' && fz > 0) || (side === 'n' && fz < 0);
          // the entrance is the corner that faces the middle of the map, plus a small side door
          if (facing && a * (side === 'e' || side === 'w' ? fz : fx) > R - 4.4) continue;
          if (!facing && Math.abs(a) < 1) continue;
          for (let l = 0; l < 3; l++) spots.push([s.x + bx, y + B / 2 + l * B, s.z + bz, l]);
        }
      }
      const inst = new THREE.InstancedMesh(blockGeo, mat, spots.length);
      inst.castShadow = inst.receiveShadow = true;
      const blocks = [];
      const c = new THREE.Color();
      spots.forEach(([bx, by, bz, l], k) => {
        _m.makeTranslation(bx, by, bz); inst.setMatrixAt(k, _m);
        c.set(l === 2 ? trim : 0xbdb8ae).multiplyScalar(.85 + this.rand() * .2); inst.setColorAt(k, c);
        const box = this.addBox(bx - B / 2, by - B / 2, bz - B / 2, bx + B / 2, by + B / 2, bz + B / 2, 'block');
        const blk = { k, x: bx, y: by, z: bz, hp: 160, box, base: i, inst };
        box.ref = blk; blocks.push(blk);
      });
      this.group.add(inst);
      // core: glowing crystal on a plinth
      const cg = new THREE.Group(); cg.position.set(s.x, y, s.z);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, .8, 8), pbr('stone_wall', { grey: true, color: 0x8a8680, tile: 1.5 }));
      plinth.position.y = .4; plinth.castShadow = plinth.receiveShadow = true; cg.add(plinth);
      const cm = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.6, roughness: .15, metalness: .2, transparent: true, opacity: .92 });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), cm);
      crystal.scale.set(.85, 1.5, .85); crystal.position.y = 2.4; crystal.castShadow = true; cg.add(crystal);
      const ringM = new THREE.MeshStandardMaterial({ color: 0xd8d2c0, metalness: .8, roughness: .3 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, .08, 8, 40), ringM); ring.rotation.x = Math.PI / 2; ring.position.y = 2.4; cg.add(ring);
      this.group.add(cg);
      const coreBox = this.addBox(s.x - 1.3, y, s.z - 1.3, s.x + 1.3, y + 3.7, s.z + 1.3, 'core');
      // flag
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 7, 6), ringM); pole.position.set(s.x + 6.2 * -fx, y + 3.5, s.z + 6.2 * -fz); pole.castShadow = true; this.group.add(pole);
      const fg = new THREE.PlaneGeometry(2.2, 1.3, 10, 4); fg.translate(1.1, 0, 0);
      const flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide, roughness: .9 }));
      flag.position.set(pole.position.x, y + 6.2, pole.position.z); flag.castShadow = true; this.group.add(flag);
      const fp = fg.attributes.position, base0 = Float32Array.from(fp.array);
      this.anim.push(t => { for (let k = 0; k < fp.count; k++) { const x0 = base0[k * 3]; fp.setZ(k, Math.sin(t * 4 + x0 * 2.2 + i) * .18 * (x0 / 2.2)); } fp.needsUpdate = true; flag.rotation.y = Math.sin(t * .3 + i) * .4; });
      const base = { i, x: s.x, z: s.z, y, color: col, fx, fz, blocks, inst, spawn: { x: s.x + fx * 3.5, z: s.z + fz * 3.5 },
        core: { hp: 1000, max: 1000, group: cg, crystal, ring, mat: cm, pos: new THREE.Vector3(s.x, y + 2.4, s.z), box: coreBox, dead: false } };
      coreBox.ref = base;
      this.bases.push(base);
      this.anim.push(t => { if (!base.core.dead) { crystal.rotation.y = t * .8; crystal.position.y = 2.4 + Math.sin(t * 1.7) * .12; ring.rotation.z = t * .5; cm.emissiveIntensity = 1.2 + Math.sin(t * 3) * .3 + (base.core.flash || 0); base.core.flash = Math.max(0, (base.core.flash || 0) - .05); } });
      // starter chest in every base + ammo crate
      this._chestSpot(s.x - fx * 4.2, null, s.z + fz * 4.2, 0, true);
    }
  }
  breakBlock(blk) {
    if (blk.hp <= -1e8) return false;
    blk.hp = -1e9;
    _m.makeScale(0, 0, 0); blk.inst.setMatrixAt(blk.k, _m); blk.inst.instanceMatrix.needsUpdate = true;
    this.removeBox(blk.box);
    // blocks above with nothing under them fall too
    const b = this.bases[blk.base];
    for (const o of b.blocks) if (o.hp > 0 && Math.abs(o.x - blk.x) < .1 && Math.abs(o.z - blk.z) < .1 && o.y > blk.y) o.hp = Math.min(o.hp, 1);
    return true;
  }
  damageBlocks(p, radius, dmg, out = []) {
    for (const b of this.bases) for (const blk of b.blocks) {
      if (blk.hp <= 0) continue;
      const d = Math.hypot(blk.x - p.x, blk.y - p.y, blk.z - p.z);
      if (d > radius + .6) continue;
      blk.hp -= dmg * (1 - Math.min(1, d / (radius + .6)) * .6);
      if (blk.hp <= 0) { this.breakBlock(blk); out.push(blk); }
    }
    for (const b of this.bases) for (const blk of b.blocks) if (blk.hp > 0 && blk.hp <= 1) {
      const under = b.blocks.find(o => o.hp > 0 && o !== blk && Math.abs(o.x - blk.x) < .1 && Math.abs(o.z - blk.z) < .1 && o.y < blk.y);
      if (!under) { this.breakBlock(blk); out.push(blk); } else blk.hp = 160;
    }
    return out;
  }

  // ---------------- chests & treasure ----------------
  _scatterLoot(K, nc, nt) {
    let tries = 0;
    for (let i = 0; i < nc && tries < 4000; tries++) {
      const x = (this.rand() - .5) * (HALF * 2 - 14), z = (this.rand() - .5) * (HALF * 2 - 14);
      if (!K.free(x, z, 1.4) || this.inWater(x, z, this.ground(x, z) + .1) || this.chests.some(c => Math.hypot(c.x - x, c.z - z) < 12)) continue;
      this._chestSpot(x, null, z, null); i++;
    }
    tries = 0;
    for (let i = 0; i < nt && tries < 4000; tries++) {
      const x = (this.rand() - .5) * (HALF * 2 - 12), z = (this.rand() - .5) * (HALF * 2 - 12);
      if (!K.free(x, z, .6) || this.inWater(x, z, this.ground(x, z) + .1) || this.treasures.some(c => Math.hypot(c.x - x, c.z - z) < 7)) continue;
      this._treasureSpot(x, null, z, null); i++;
    }
  }
  _chestSpot(x, y, z, rarity, starter = false) {
    if (y == null) y = this.support(x, z, 50, .5);
    if (rarity == null) { const r = this.rand(); rarity = r < .42 ? 0 : r < .7 ? 1 : r < .87 ? 2 : r < .97 ? 3 : 4; }
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = Math.round(this.rand() * 4) * Math.PI / 2;
    const wood = pbr('weathered_planks', { color: 0xc89a70, tile: 1 });
    const trimM = this.M('chesttrim' + rarity, { color: RARITY[rarity].color, metalness: .85, roughness: .3, emissive: RARITY[rarity].color, emissiveIntensity: rarity >= 3 ? .35 : .08 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, .6, .7), wood); body.position.y = .3; g.add(body);
    for (const sx of [-.5, .5]) { const band = new THREE.Mesh(new THREE.BoxGeometry(.08, .62, .72), trimM); band.position.set(sx, .3, 0); g.add(band); }
    const lid = new THREE.Group(); lid.position.set(0, .6, -.35); g.add(lid);
    const lg = new THREE.CylinderGeometry(.35, .35, 1.1, 12, 1, false, 0, Math.PI); lg.rotateZ(Math.PI / 2);
    const lm = new THREE.Mesh(lg, wood); lm.position.z = .35; lid.add(lm);
    for (const sx of [-.5, .5]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.36, .36, .08, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), trimM); b.position.set(sx, 0, .35); lid.add(b); }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(.18, .22, .06), trimM); lock.position.set(0, .5, .36); g.add(lock);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.group.add(g);
    const ch = { i: this.chests.length, x, y, z, rarity, open: false, t: 0, mesh: g, lid, starter, lock };
    this.chests.push(ch);
    this.addBox(x - .55, y, z - .55, x + .55, y + .62, z + .55, 'chest').ref = ch;
    return ch;
  }
  setChestOpen(ch, open) {
    ch.open = open; ch.t = open ? 0 : ch.t;
  }
  _treasureSpot(x, y, z, kind) {
    if (y == null) y = this.support(x, z, 50, .3);
    const kinds = ['coins', 'gem', 'gold_bar', 'crown', 'ruby', 'pearl'];
    if (!kind) { const r = this.rand(); kind = r < .4 ? 'coins' : r < .62 ? 'gem' : r < .78 ? 'gold_bar' : r < .88 ? 'ruby' : r < .96 ? 'pearl' : 'crown'; }
    const g = new THREE.Group(); g.position.set(x, y + .45, z);
    const gold = this.M('gold', { color: 0xffc23a, metalness: 1, roughness: .22, emissive: 0x4a3000, emissiveIntensity: .4 });
    if (kind === 'coins') { for (let k = 0; k < 6; k++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .04, 16), gold); c.position.set((k % 3 - 1) * .12, -.3 + Math.floor(k / 3) * .05 + k * .02, (k % 2) * .1); g.add(c); } }
    else if (kind === 'gem') g.add(new THREE.Mesh(new THREE.OctahedronGeometry(.22), this.M('gem', { color: 0x3fe0ff, emissive: 0x0a6a80, emissiveIntensity: .8, metalness: .2, roughness: .05, transparent: true, opacity: .85 })));
    else if (kind === 'ruby') g.add(new THREE.Mesh(new THREE.OctahedronGeometry(.2), this.M('ruby', { color: 0xff2a4a, emissive: 0x6a0010, emissiveIntensity: .9, roughness: .05, transparent: true, opacity: .88 })));
    else if (kind === 'pearl') g.add(new THREE.Mesh(new THREE.SphereGeometry(.17, 16, 12), this.M('pearl', { color: 0xf6f0ea, roughness: .15, metalness: .3, emissive: 0x302820, emissiveIntensity: .5 })));
    else if (kind === 'gold_bar') { const b = new THREE.Mesh(new THREE.BoxGeometry(.42, .14, .2), gold); g.add(b); const b2 = b.clone(); b2.position.set(.05, .14, .02); b2.rotation.y = .3; g.add(b2); }
    else { const c = new THREE.Mesh(new THREE.CylinderGeometry(.24, .2, .22, 8, 1, true), gold); g.add(c); for (let k = 0; k < 8; k++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(.05, .14, 4), gold); sp.position.set(Math.cos(k / 8 * 6.28) * .22, .17, Math.sin(k / 8 * 6.28) * .22); g.add(sp); } }
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.group.add(g);
    const tr = { i: this.treasures.length, x, y, z, kind, taken: false, mesh: g, t: 0 };
    this.treasures.push(tr);
  }

  // instanced grass blades near the camera
  _grass() {
    const def = this.def; if (!def.tufts || this.quality === 'low') return;
    this.grass = new Grass(this, def.tufts, this.quality === 'ultra' ? 2.6 : this.quality === 'medium' ? 1.2 : 1.9, (x, z, y) => !def.tuftOk || def.tuftOk(x, z, y));
  }
  setCamera(p) { if (this.grass) this.grass.update(p); }

  update(dt, t) {
    wind.value = t;
    for (const f of this.anim) f(t, dt);
    for (const ch of this.chests) {
      if (ch.open) { ch.t += dt; ch.lid.rotation.x = -Math.min(1.9, ch.t * 6); }
      else if (ch.lid.rotation.x < 0) ch.lid.rotation.x = Math.min(0, ch.lid.rotation.x + dt * 3);
    }
    for (const tr of this.treasures) { if (tr.taken) continue; tr.mesh.rotation.y = t * 1.6 + tr.i; tr.mesh.position.y = tr.y + .45 + Math.sin(t * 2 + tr.i) * .08; }
  }
  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  }
}

function lift(c, k = 1.15) { const col = new THREE.Color(c); col.r = Math.min(1, col.r * k); col.g = Math.min(1, col.g * k); col.b = Math.min(1, col.b * k); return col; }
function rel(c, ref, amt = 1) { const a = new THREE.Color(c), b = new THREE.Color(ref); const f = (x, y) => 1 + (Math.max(.3, Math.min(2.2, x / Math.max(.02, y))) - 1) * amt; return new THREE.Color(f(a.r, b.r), f(a.g, b.g), f(a.b, b.b)); }
function sat(c) { const h = {}; new THREE.Color(c).getHSL(h); return h.s * (1 - Math.abs(2 * h.l - 1)); }
function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
function clampi(v) { return v < 0 ? 0 : v >= GN ? GN - 1 : v; }
function rayBox(o, d, b, max) {
  let t0 = 0, t1 = max, n = 0, s = 0;
  for (let a = 0; a < 3; a++) {
    const k = a === 0 ? 'x' : a === 1 ? 'y' : 'z', od = d[k], oo = o[k];
    if (Math.abs(od) < 1e-9) { if (oo < b.min[k] || oo > b.max[k]) return null; continue; }
    let ta = (b.min[k] - oo) / od, tb = (b.max[k] - oo) / od, sg = -1;
    if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; sg = 1; }
    if (ta > t0) { t0 = ta; n = a; s = sg; }
    if (tb < t1) t1 = tb;
    if (t0 > t1) return null;
  }
  if (t0 <= 0) return null;  // starting inside: ignore
  return { t: t0, nx: n === 0 ? s : 0, ny: n === 1 ? s : 0, nz: n === 2 ? s : 0 };
}
export { smooth };
