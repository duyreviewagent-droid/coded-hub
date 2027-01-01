// The world: terrain, barn, farmhouse, pump shed, nuclear plant, road props, vegetation, colliders (port of World.swift)
import * as THREE from 'three';
import { MeshBuilder, trs } from './mesh.js';
import { Tex, tex, image } from './textures.js';
import { Particles, fadeAnim } from './particles.js';
import { RNG, fbm, valueNoise, hash2, smoothstep, mixf, mix3, clamp01, clampf } from './util.js';

export const shared = { time: { value: 0 } };

export function srgb(r, g, b) { return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace); }
const cssOf = (r, g, b) => `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;

export class Box2 {
  constructor(minX, maxX, minZ, maxZ) { this.minX = minX; this.maxX = maxX; this.minZ = minZ; this.maxZ = maxZ; }
  contains(x, z) { return x >= this.minX && x <= this.maxX && z >= this.minZ && z <= this.maxZ; }
  expanded(e) { return new Box2(this.minX - e, this.maxX + e, this.minZ - e, this.maxZ + e); }
  get center() { return [(this.minX + this.maxX) / 2, (this.minZ + this.maxZ) / 2]; }
}

// wind sway for foliage (uv.y = sway weight)
function sway(m, speed, fx, fz, ax, az) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = shared.time;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float sw = uv.y;
      float ph = uTime * ${speed.toFixed(2)} + position.x * ${fx.toFixed(3)} + position.z * ${fz.toFixed(3)};
      transformed.x += sin(ph) * ${ax.toFixed(3)} * sw;
      transformed.z += cos(ph * 0.8) * ${az.toFixed(3)} * sw;`);
  };
  m.customProgramCacheKey = () => `sway${speed}${fx}${ax}${az}`;
  return m;
}

export class Materials {
  constructor() {
    const P = (img, nrm, rough, metal = 0) => {
      const m = new THREE.MeshStandardMaterial({ roughness: rough, metalness: metal });
      if (img instanceof THREE.Color) m.color = img;
      else if (img) m.map = tex(img);
      if (nrm) { m.normalMap = tex(nrm, { srgb: false }); }
      return m;
    };
    this.P = P;
    let [g, gn] = Tex.ground();
    this.ground = P(g, gn, 0.95);
    let [br, brn] = Tex.planks(true, 8, [0.3, 0.05, 0.035], [0.36, 0.31, 0.26], 3);
    this.barnRed = P(br, brn, 0.85);
    let [wg, wgn] = Tex.planks(false, 6, null, [0.42, 0.38, 0.33], 8);
    this.woodGrey = P(wg, wgn, 0.9);
    let [cb, cbn] = Tex.planks(false, 10, [0.78, 0.76, 0.7], [0.4, 0.36, 0.3], 12);
    this.clapboard = P(cb, cbn, 0.8);
    let [cc, ccn] = Tex.concrete(false, 4);
    this.concrete = P(cc, ccn, 0.9);
    let [tc, tcn] = Tex.concrete(true, 9);
    this.towerConcrete = P(tc, tcn, 0.92);
    let [mt, mtn] = Tex.metal(0.35, false, [0.42, 0.45, 0.47], 5);
    this.metal = P(mt, mtn, 0.55, 0.8);
    let [co, con] = Tex.metal(0.6, true, [0.5, 0.52, 0.53], 6);
    this.corrugated = P(co, con, 0.6, 0.7);
    let [ru, run] = Tex.metal(1.0, false, [0.3, 0.3, 0.3], 15);
    this.rust = P(ru, run, 0.75, 0.5);
    let [rt, rtn] = Tex.metal(0.8, true, [0.35, 0.35, 0.36], 22);
    this.roofTin = P(rt, rtn, 0.65, 0.6);
    this.hay = P(Tex.hay(), null, 1);
    let [bk, bkn] = Tex.bark();
    this.bark = P(bk, bkn, 0.95);
    this.foliage = sway(new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide, vertexColors: true }), 0.9, 0.05, 0.04, 0.05, 0.0);
    this.grass = sway(new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, vertexColors: true }), 1.6, 0.21, 0.17, 0.09, 0.06);
    let [rk, rkn] = Tex.rock();
    this.rock = P(rk, rkn, 0.9);
    this.chainImg = Tex.chainLink();
    this.chain = P(this.chainImg, null, 0.5, 0.8);
    this.chain.transparent = true; this.chain.side = THREE.DoubleSide; this.chain.alphaTest = 0.15; this.chain.depthWrite = true;
    this.black = P(srgb(0.03, 0.03, 0.03), null, 0.6);
    this.glass = P(srgb(0.05, 0.07, 0.08), null, 0.08, 0.2);
    this.stripes = P(Tex.stripes(), null, 0.8);
    this.deadWood = P(srgb(0.07, 0.07, 0.07), bkn, 0.95);
    this.wire = P(srgb(0.04, 0.04, 0.04), null, 0.5); this.wire.side = THREE.DoubleSide;
    this.rubber = P(srgb(0.04, 0.04, 0.04), null, 0.7);
    this.fungusTeal = P(srgb(0.1, 0.5, 0.4), null, 0.4);
    this.fungusTeal.emissive = srgb(0.2, 1.0, 0.75); this.fungusTeal.emissiveIntensity = 1.6;
    this.fungusViolet = P(srgb(0.4, 0.15, 0.5), null, 0.4);
    this.fungusViolet.emissive = srgb(0.8, 0.3, 1.0); this.fungusViolet.emissiveIntensity = 1.6;
    this.lampWarm = Materials.emissive(srgb(1, 0.75, 0.4), 6);
    this.lampCool = Materials.emissive(srgb(0.85, 0.95, 1), 5);
    this.lampRed = Materials.emissive(srgb(1, 0.08, 0.05), 8);
    this.lampAmber = Materials.emissive(srgb(1, 0.55, 0.05), 6);
    this.lampGreen = Materials.emissive(srgb(0.2, 1, 0.3), 6);
    this.lampOff = Materials.emissive(srgb(0.08, 0.08, 0.08), 1);
    this.smokeTex = tex(Tex.smokePuff(), { repeat: false });
    this.glowTex = tex(Tex.glow(), { repeat: false });
    this._vc = new Map();
    this._tiled = new Map();
  }
  static emissive(c, intensity) {
    const m = new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(intensity) });
    m.userData.base = c.clone(); m.userData.intensity = intensity;
    return m;
  }
  /** variant that multiplies by vertex colours (for MeshBuilder geometry) */
  vc(m) {
    if (m.vertexColors) return m;
    let v = this._vc.get(m);
    if (!v) { v = m.clone(); v.vertexColors = true; if (m.onBeforeCompile) { v.onBeforeCompile = m.onBeforeCompile; v.customProgramCacheKey = m.customProgramCacheKey; } this._vc.set(m, v); }
    return v;
  }
  /** copy with texture repeat (SceneKit contentsTransform scale) */
  tiled(m, sx, sy) {
    sx = Math.max(sx, 0.05); sy = Math.max(sy, 0.05);
    const key = m.uuid + ':' + sx.toFixed(2) + ':' + sy.toFixed(2);
    let c = this._tiled.get(key);
    if (c) return c;
    c = m.clone();
    for (const k of ['map', 'normalMap']) if (m[k]) { c[k] = m[k].clone(); c[k].repeat.set(sx, sy); c[k].needsUpdate = true; }
    this._tiled.set(key, c);
    return c;
  }
}

export class World {
  constructor(mats, opts = {}) {
    this.root = new THREE.Group();
    this.mats = mats;
    this.lite = !!opts.lite; // iPad: lighter geometry budget
    this.N = 400; this.x0 = -1000; this.z0 = -1500; this.extent = 2000; // same heightfield as the Mac app (iPad too)
    this.cell = this.extent / this.N;
    this.boxes = []; this.circles = []; this.floors = []; this.shelters = []; this.bushes = []; this.pads = [];
    this.road = [[0, -10], [4, -60], [-18, -130], [-50, -200], [-62, -262], [-45, -330], [0, -400], [45, -460], [60, -490], [45, -540], [15, -590], [0, -622], [0, -680]];
    this.pickupNodes = {}; this.valveWheels = []; this.valvePositions = []; this.valveLamps = []; this.steamSystems = [];
    this.smokeSystems = []; this.consoleScreens = []; this.emitterRings = []; this.blinkers = []; this.lights = [];
    this.turbineLights = []; this.floodLights = []; this.mutantMats = []; this.grassNodes = []; this.particles = [];
    this.buckets = new Map(); // material -> {mb, cast}
    this.fenceGate = [0, 0, -620];
    const raw = (x, z) => World.rawHeight(x, z);
    this.pads = [
      { c: [0, 0], r: 16, fall: 34, h: raw(0, 0) },
      { c: [-88, -262], r: 11, fall: 22, h: raw(-88, -262) },
      { c: [80, -490], r: 8, fall: 16, h: raw(80, -490) },
      { c: World.plantCenter, r: 225, fall: 140, h: raw(0, -760) },
    ];
    this.barnHeight = this.pads[0].h;
    this.steps = [
      () => this.buildTerrain(), () => this.buildBarn(), () => this.buildFarmhouse(), () => this.buildShed(),
      () => this.buildPlant(), () => this.buildRoadside(), () => this.buildVegetation(), () => this.flushBuckets(),
    ];
  }

  // ---------- Terrain ----------
  static rawHeight(x, z) {
    let h = (fbm(x / 420, z / 420, 4, 3) - 0.5) * 70;
    h += (fbm(x / 90, z / 90, 3, 7) - 0.5) * 7;
    const r2 = x * x + (z + 10) * (z + 10);
    h += 32 * Math.exp(-r2 / (160 * 160));
    const edge = Math.max(Math.abs(x) / 1000, Math.abs(z + 500) / 1000);
    h += smoothstep(0.55, 1.0, edge) * 190 * (0.4 + fbm(x / 160, z / 160, 4, 11));
    return h;
  }
  distToRoad(x, z) {
    let best = Infinity;
    const R = this.road;
    for (let i = 0; i < R.length - 1; i++) {
      const ax = R[i][0], az = R[i][1], bx = R[i + 1][0], bz = R[i + 1][1];
      const abx = bx - ax, abz = bz - az;
      const t = clamp01(((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz));
      best = Math.min(best, Math.hypot(x - (ax + abx * t), z - (az + abz * t)));
    }
    return best;
  }
  designHeight(x, z) {
    let h = World.rawHeight(x, z);
    for (const pd of this.pads) {
      const d = Math.hypot(x - pd.c[0], z - pd.c[1]);
      h = mixf(h, pd.h, 1 - smoothstep(pd.r, pd.r + pd.fall, d));
    }
    return h;
  }
  terrainHeight(x, z) {
    const N = this.N;
    const gx = clampf((x - this.x0) / this.cell, 0, N - 0.001), gz = clampf((z - this.z0) / this.cell, 0, N - 0.001);
    const i = Math.floor(gx), j = Math.floor(gz);
    const fx = gx - i, fz = gz - j;
    const W = N + 1, H = this.H;
    const h00 = H[j * W + i], h10 = H[j * W + i + 1], h01 = H[(j + 1) * W + i], h11 = H[(j + 1) * W + i + 1];
    if (fx + fz <= 1) return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
    return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }
  groundHeight(x, z) {
    let h = this.terrainHeight(x, z);
    for (const f of this.floors) if (f.box.contains(x, z)) h = Math.max(h, f.y);
    return h;
  }
  floorKind(x, z) { for (const f of this.floors) if (f.box.contains(x, z)) return f.kind; return 0; }

  buildTerrain() {
    const N = this.N, W = N + 1, cell = this.cell;
    const H = this.H = new Float32Array(W * W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) H[j * W + i] = this.designHeight(this.x0 + i * cell, this.z0 + j * cell);
    const pos = new Float32Array(W * W * 3), nor = new Float32Array(W * W * 3), uv = new Float32Array(W * W * 2), col = new Float32Array(W * W * 3);
    const fence = World.plantFence.expanded(12);
    for (let j = 0; j < W; j++) {
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        const x = this.x0 + i * cell, z = this.z0 + j * cell, h = H[k];
        const hl = H[j * W + Math.max(i - 1, 0)], hr = H[j * W + Math.min(i + 1, N)];
        const hd = H[Math.max(j - 1, 0) * W + i], hu = H[Math.min(j + 1, N) * W + i];
        let nx = hl - hr, ny = 2 * cell, nz = hd - hu; const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
        const g = fbm(x / 35, z / 35, 3, 21);
        let c = mix3([0.16, 0.25, 0.06], [0.28, 0.33, 0.1], g);
        const dry = smoothstep(0.52, 0.72, fbm(x / 140, z / 140, 4, 5));
        c = mix3(c, [0.42, 0.37, 0.18], dry * 0.7);
        const dp = Math.hypot(x - World.plantCenter[0], z - World.plantCenter[1]);
        c = mix3(c, [0.26, 0.22, 0.14], (1 - smoothstep(160, 460, dp)) * 0.85);
        c = mix3(c, [0.36, 0.34, 0.31], smoothstep(0.15, 0.35, 1 - ny));
        const dr = this.distToRoad(x, z);
        const rk = 0.85 + 0.3 * g;
        c = mix3(c, [0.36 * rk, 0.28 * rk, 0.19 * rk], 1 - smoothstep(2.2, 4.6, dr));
        if (fence.contains(x, z)) c = [0.33, 0.32, 0.3];
        const ao = 0.85 + 0.15 * smoothstep(-0.2, 0.3, fbm(x / 12, z / 12, 2, 2));
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
        nor[k * 3] = nx; nor[k * 3 + 1] = ny; nor[k * 3 + 2] = nz;
        uv[k * 2] = x / 5; uv[k * 2 + 1] = z / 5;
        col[k * 3] = c[0] * ao; col[k * 3 + 1] = c[1] * ao; col[k * 3 + 2] = c[2] * ao;
      }
    }
    const idx = new Uint32Array(N * N * 6);
    let p = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const m = this.mats.vc(this.mats.ground);
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = 'terrain';
    this.root.add(mesh);
  }

  // ---------- construction helpers ----------
  bucket(m, cast = true) {
    const key = m.uuid + (cast ? 'c' : 'n');
    let b = this.buckets.get(key);
    if (!b) { b = { m, mb: new MeshBuilder(), cast }; this.buckets.set(key, b); }
    return b.mb;
  }
  flushBuckets() {
    for (const { m, mb, cast } of this.buckets.values()) {
      if (mb.isEmpty) continue;
      const mesh = new THREE.Mesh(mb.geometry(), this.mats.vc(m));
      mesh.castShadow = cast; mesh.receiveShadow = true;
      this.root.add(mesh);
    }
    this.buckets.clear();
  }
  /** Box with SceneKit-style per-face texture tiling. Static boxes are merged; pass separate:true (or parent) for a standalone mesh. */
  addBox(size, center, m, { texM = 3, collide = true, parent = null, shadow = true, euler = null, separate = false, opacity = 1 } = {}) {
    const [sx, sy, sz] = size;
    const mb = new MeshBuilder();
    const h = [sx / 2, sy / 2, sz / 2];
    // face: normal, u axis, v axis, uv scale
    const faces = [
      [[1, 0, 0], [0, 0, -1], [0, 1, 0], sz / texM, sy / texM], [[-1, 0, 0], [0, 0, 1], [0, 1, 0], sz / texM, sy / texM],
      [[0, 1, 0], [1, 0, 0], [0, 0, -1], sx / texM, sz / texM], [[0, -1, 0], [1, 0, 0], [0, 0, 1], sx / texM, sz / texM],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0], sx / texM, sy / texM], [[0, 0, -1], [-1, 0, 0], [0, 1, 0], sx / texM, sy / texM],
    ];
    for (const [n, u, w, us, vs] of faces) {
      const usc = Math.max(us, 0.05), vsc = Math.max(vs, 0.05);
      const cc = [n[0] * h[0], n[1] * h[1], n[2] * h[2]];
      const uu = [u[0] * h[0], u[1] * h[1], u[2] * h[2]], ww = [w[0] * h[0], w[1] * h[1], w[2] * h[2]];
      const P = (a, b) => [cc[0] + uu[0] * a + ww[0] * b, cc[1] + uu[1] * a + ww[1] * b, cc[2] + uu[2] * a + ww[2] * b];
      const i0 = mb.v(P(-1, -1), n, [0, 0]), i1 = mb.v(P(1, -1), n, [usc, 0]), i2 = mb.v(P(1, 1), n, [usc, vsc]), i3 = mb.v(P(-1, 1), n, [0, vsc]);
      mb.tri(i0, i1, i2); mb.tri(i0, i2, i3);
    }
    let node = null;
    if (parent || separate || opacity < 1) {
      let mat = this.mats.vc(m);
      if (opacity < 1) { mat = mat.clone(); mat.transparent = true; mat.opacity = opacity; mat.depthWrite = false; }
      node = new THREE.Mesh(mb.geometry(), mat);
      node.position.set(...center);
      if (euler) node.rotation.set(euler[0], euler[1], euler[2], 'YXZ');
      node.castShadow = shadow; node.receiveShadow = true;
      (parent || this.root).add(node);
    } else {
      const mtx = trs(center, euler ? euler[1] : 0, euler ? euler[0] : 0, euler ? euler[2] : 0);
      this.bucket(m, shadow).append(mb, mtx);
    }
    if (collide) this.boxes.push(new Box2(center[0] - sx / 2, center[0] + sx / 2, center[2] - sz / 2, center[2] + sz / 2));
    return node;
  }
  /** add a builder's geometry merged into the material bucket */
  addMB(mb, m, cast = true, mtx = null) { this.bucket(m, cast).append(mb, mtx || new THREE.Matrix4()); }
  mesh(geo, mat, pos = null, { euler = null, cast = true, parent = null } = {}) {
    const n = new THREE.Mesh(geo, mat);
    if (pos) n.position.set(...pos);
    if (euler) n.rotation.set(euler[0], euler[1], euler[2], 'YXZ');
    n.castShadow = cast; n.receiveShadow = true;
    (parent || this.root).add(n);
    return n;
  }
  /** Wall along X (axisX) or Z with door/window openings */
  wall(axisX, a, b, fixed, base, height, thick, m, openings = [], texM = 3) {
    const seg = (s, e, y0, y1) => {
      if (e - s <= 0.01 || y1 - y0 <= 0.01) return;
      const mid = (s + e) / 2, len = e - s;
      const size = axisX ? [len, y1 - y0, thick] : [thick, y1 - y0, len];
      const ctr = axisX ? [mid, base + (y0 + y1) / 2, fixed] : [fixed, base + (y0 + y1) / 2, mid];
      this.addBox(size, ctr, m, { texM, collide: y0 < 0.01 });
    };
    let cur = a;
    for (const o of [...openings].sort((p, q) => p.c - q.c)) {
      const l = o.c - o.w / 2, r = o.c + o.w / 2;
      seg(cur, l, 0, height);
      if (o.bottom > 0) seg(l, r, 0, o.bottom);
      if (o.top < height) seg(l, r, o.top, height);
      cur = r;
    }
    seg(cur, b, 0, height);
  }
  roof(cx, cz, top, width, length, rise, ridgeAlongZ, m, gable, overhang = 0.6) {
    const half = width / 2 + overhang;
    const ang = Math.atan(rise / (width / 2));
    const panelW = half / Math.cos(ang);
    const ridgeY = top + rise;
    for (const side of [-1, 1]) {
      const geo = new THREE.BoxGeometry(panelW, 0.18, length + overhang * 2);
      const mat = this.mats.tiled(m, panelW / 2.5, (length + overhang * 2) / 2.5);
      const n = new THREE.Mesh(geo, mat);
      const off = side * half / 2;
      const y = ridgeY - (half / 2) * Math.tan(ang) + 0.09;
      const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -side * ang);
      if (ridgeAlongZ) { n.position.set(cx + off, y, cz); n.quaternion.copy(tilt); }
      else {
        n.position.set(cx, y, cz + off);
        n.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2).multiply(tilt);
      }
      n.castShadow = true; n.receiveShadow = true;
      this.root.add(n);
    }
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, 0); shape.lineTo(width / 2, 0); shape.lineTo(0, rise); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false });
    geo.translate(0, 0, -0.15);
    // ExtrudeGeometry UVs are in shape units: scale like tiled(gable, w/3, rise/3) over a [0,1] square
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3);
    for (const end of [-1, 1]) {
      const n = new THREE.Mesh(geo, gable);
      if (ridgeAlongZ) n.position.set(cx, top, cz + end * (length / 2 - 0.15));
      else { n.position.set(cx + end * (length / 2 - 0.15), top, cz); n.rotation.y = Math.PI / 2; }
      n.castShadow = true; n.receiveShadow = true;
      this.root.add(n);
    }
  }
  addLight(type, color, intensity, p, range, activation = 90, flicker = false) {
    const node = new THREE.Object3D();
    node.position.set(...p);
    this.root.add(node);
    const L = { node, type, color, pos: p, range, activation, base: intensity, flicker, intensity: 0, hidden: false, target: null, outer: 44, inner: 16 };
    this.lights.push(L);
    return L;
  }
  signNode(lines, w, h, p, yaw, bg, fg, sizes, { post = true, border = null } = {}) {
    const img = Tex.sign(lines, Math.round(w * 200), Math.round(h * 200), bg, fg, sizes, { border });
    const face = this.mats.P(img, null, 0.7);
    face.map.wrapS = face.map.wrapT = THREE.ClampToEdgeWrapping;
    const back = this.mats.metal;
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), [back, back, back, back, face, back]);
    board.position.set(...p); board.rotation.y = yaw;
    board.castShadow = true; board.receiveShadow = true;
    this.root.add(board);
    if (post) {
      const ground = this.terrainHeight(p[0], p[2]);
      const ph = p[1] - ground;
      for (const dx of [-w * 0.35, w * 0.35]) {
        const geo = new THREE.CylinderGeometry(0.05, 0.05, ph + h / 2, 12);
        const px = p[0] + Math.cos(yaw) * dx - Math.sin(yaw) * 0.05, pz = p[2] - Math.sin(yaw) * dx - Math.cos(yaw) * 0.05;
        this.mesh(geo, this.mats.woodGrey, [px, ground + (ph + h / 2) / 2, pz]);
        this.circles.push({ x: px, z: pz, r: 0.12 });
      }
    }
  }
  addParticles(ps, at) {
    const holder = new THREE.Object3D(); holder.position.set(...at); this.root.add(holder);
    ps.emitter = holder;
    this.particles.push(ps);
    this.root.add(ps.mesh);
    return ps;
  }

  // ---------- Barn (start, shelter) ----------
  buildBarn() {
    const M = this.mats;
    const y = this.pads[0].h;
    const cx = 0, cz = 0, w = 12, d = 18, hgt = 6, t = 0.3;
    const floorY = y + 0.3;
    this.addBox([w, 0.3, d], [cx, y + 0.15, cz], M.woodGrey, { collide: false });
    this.floors.push({ box: new Box2(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2), y: floorY, kind: 1 });
    const doorW = 4.2;
    this.wall(true, cx - w / 2, cx + w / 2, cz - d / 2, floorY, hgt, t, M.barnRed, [{ c: cx, w: doorW, bottom: 0, top: 4.4 }], 4);
    this.wall(true, cx - w / 2, cx + w / 2, cz + d / 2, floorY, hgt, t, M.barnRed, [{ c: cx, w: 1.2, bottom: 3.6, top: 4.6 }], 4);
    this.wall(false, cz - d / 2, cz + d / 2, cx - w / 2, floorY, hgt, t, M.barnRed, [{ c: cz + 3, w: 1.0, bottom: 1.6, top: 2.6 }], 4);
    this.wall(false, cz - d / 2, cz + d / 2, cx + w / 2, floorY, hgt, t, M.barnRed, [{ c: cz - 3, w: 1.0, bottom: 1.6, top: 2.6 }], 4);
    this.roof(cx, cz, floorY + hgt, w, d, 4.2, true, M.roofTin, M.barnRed);
    const trim = M.P(srgb(0.82, 0.82, 0.82), null, 0.8);
    this.addBox([0.25, 4.6, 0.4], [cx - doorW / 2 - 0.12, floorY + 2.3, cz - d / 2], trim, { collide: false });
    this.addBox([0.25, 4.6, 0.4], [cx + doorW / 2 + 0.12, floorY + 2.3, cz - d / 2], trim, { collide: false });
    this.addBox([doorW + 0.5, 0.25, 0.4], [cx, floorY + 4.5, cz - d / 2], trim, { collide: false });
    const dc = [cx - doorW - 0.4, floorY + 2.2, cz - d / 2 - 0.25];
    this.addBox([doorW, 4.3, 0.12], dc, M.barnRed, { collide: false });
    this.addBox([0.18, 5.6, 0.05], [dc[0], dc[1], dc[2] - 0.08], trim, { collide: false, euler: [0, 0, 0.75] });
    this.addBox([0.18, 5.6, 0.05], [dc[0], dc[1], dc[2] - 0.08], trim, { collide: false, euler: [0, 0, -0.75] });
    this.boxes.push(new Box2(cx - doorW * 1.5 - 0.4, cx - doorW / 2 - 0.4, cz - d / 2 - 0.4, cz - d / 2 - 0.1));
    for (const px of [-3, 3]) for (const pz of [-4.5, 0, 4.5]) this.addBox([0.3, hgt, 0.3], [cx + px, floorY + hgt / 2, cz + pz], M.woodGrey);
    for (const pz of [-4.5, 0, 4.5]) this.addBox([w, 0.3, 0.3], [cx, floorY + hgt - 0.2, cz + pz], M.woodGrey, { collide: false });
    this.addBox([w - 0.6, 0.2, 4.2], [cx, floorY + 3.6, cz + 6.8], M.woodGrey, { collide: false });
    const r = new RNG(42);
    for (let k = 0; k < 10; k++) {
      const bx = cx - 5 + (k % 5) * 1.25, bz = cz + 7.9 - Math.floor(k / 5) * 0.62;
      this.addBox([1.15, 0.55, 0.55], [bx, floorY + 3.7 + 0.28, bz], M.hay, { texM: 1, collide: false });
    }
    for (let k = 0; k < 7; k++) {
      const bx = cx - 4.8 + r.range(0, 1.6), bz = cz - 6 + k * 0.65, hh = k % 3;
      this.addBox([0.6, 0.55, 1.15], [bx + (k % 2 === 0 ? 0 : 0.7), floorY + 0.28 + (hh > 1 ? 0.55 : 0), bz], M.hay, { texM: 1 });
    }
    for (const pz of [1.5, 4.5]) this.addBox([3, 1.3, 0.12], [cx - 4.5, floorY + 0.65, cz + pz], M.woodGrey);
    const bench = [cx + 5.0, floorY, cz + 2.0];
    this.addBox([1.0, 0.08, 2.8], [bench[0], bench[1] + 0.95, bench[2]], M.woodGrey);
    for (const lx of [-0.4, 0.4]) for (const lz of [-1.25, 1.25]) this.addBox([0.08, 0.95, 0.08], [bench[0] + lx, bench[1] + 0.475, bench[2] + lz], M.woodGrey, { collide: false });
    this.addBox([0.05, 1.2, 2.8], [bench[0] + 0.48, bench[1] + 1.6, bench[2]], M.woodGrey, { collide: false });
    const top = bench[1] + 0.99;
    // flashlight
    const flash = new THREE.Group();
    this.mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.26, 12), M.black, null, { euler: [0, 0, Math.PI / 2], parent: flash });
    this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 12), M.metal, [0.15, 0, 0], { euler: [0, 0, Math.PI / 2], parent: flash });
    flash.position.set(bench[0] - 0.15, top + 0.05, bench[2] - 0.9); flash.rotation.y = 0.6;
    this.root.add(flash); this.pickupNodes.flashlight = flash;
    // toolkit
    const kit = new THREE.Group();
    const red = M.P(srgb(0.55, 0.05, 0.03), null, 0.4, 0.6);
    this.mesh(new THREE.BoxGeometry(0.5, 0.22, 0.25), red, null, { parent: kit });
    this.mesh(new THREE.BoxGeometry(0.3, 0.04, 0.04), M.black, [0, 0.14, 0], { parent: kit });
    kit.position.set(bench[0] - 0.1, top + 0.11, bench[2]); kit.rotation.y = Math.PI / 2 + 0.2;
    this.root.add(kit); this.pickupNodes.toolkit = kit;
    // gas mask
    const mask = new THREE.Group();
    const fn = this.mesh(new THREE.SphereGeometry(0.13, 24, 16), M.rubber, null, { parent: mask }); fn.scale.set(1, 1.15, 0.7);
    this.mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.09, 16), M.P(srgb(0.25, 0.3, 0.2), null, 0.6), [0, -0.06, 0.12], { euler: [Math.PI / 2, 0, 0], parent: mask });
    for (const ex of [-0.05, 0.05]) this.mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 16), M.glass, [ex, 0.04, 0.09], { euler: [Math.PI / 2, 0, 0], parent: mask });
    mask.position.set(bench[0] - 0.15, top + 0.1, bench[2] + 0.9); mask.rotation.set(-0.4, -Math.PI / 2, 0, 'YXZ');
    this.root.add(mask); this.pickupNodes.mask = mask;
    // radio
    const rn = this.mesh(new THREE.BoxGeometry(0.35, 0.2, 0.15), M.P(srgb(0.3, 0.22, 0.15), null, 0.5), [bench[0] + 0.2, top + 0.1, bench[2] + 0.4], { euler: [0, Math.PI / 2, 0] });
    this.mesh(new THREE.BoxGeometry(0.12, 0.06, 0.01), Materials.emissive(srgb(1, 0.7, 0.3), 2), [0, 0.03, 0.08], { parent: rn, cast: false });
    // hanging lantern
    const lantern = new THREE.Group();
    this.mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 16), M.lampWarm, null, { parent: lantern, cast: false });
    this.mesh(new THREE.CylinderGeometry(0.02, 0.12, 0.1, 16), M.black, [0, 0.15, 0], { parent: lantern });
    this.mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.2, 6), M.black, [0, 0.8, 0], { parent: lantern });
    lantern.position.set(cx + 2.5, floorY + 4.2, cz + 2.0);
    this.root.add(lantern);
    this.addLight('omni', srgb(1, 0.68, 0.38), 170, [cx + 2.5, floorY + 4.0, cz + 2.0], 18, 120, true);
    const shelterBox = new Box2(cx - w / 2 + t / 2, cx + w / 2 - t / 2, cz - d / 2 + t / 2, cz + d / 2 - t / 2);
    this.shelters.push({ name: 'BARN', box: shelterBox, spawn: [cx - 1, floorY, cz + 4], yaw: 0, door: [cx, floorY, cz - d / 2] });
    this.buildWindmill([16, this.terrainHeight(16, -16), -16]);
    for (let k = 0; k < 4; k++) {
      const hx = -11 - (k % 2) * 2.2, hz = -6 + Math.floor(k / 2) * 2.4 + k * 1.5;
      this.mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 24), M.hay, [hx, this.terrainHeight(hx, hz) + 0.72, hz], { euler: [0, k * 0.7, Math.PI / 2] });
      this.circles.push({ x: hx, z: hz, r: 0.8 });
    }
    const posts = [[8, -20], [40, -20], [40, 22], [8, 22]];
    for (let k = 0; k < 4; k++) this.fenceRun(posts[k], posts[(k + 1) % 4], k === 3 ? 0.5 : null);
    this.buildTruck([-10, 0, -15], 0.4);
  }

  fenceRun(a, b, gapAt = null) {
    const M = this.mats;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.floor(len / 3);
    const dir = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    let prev = null;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t;
      if (gapAt !== null && Math.abs(t - gapAt) < 0.06) { prev = null; continue; }
      const gy = this.terrainHeight(px, pz);
      const post = [px, gy + 0.65, pz];
      this.addBox([0.14, 1.3, 0.14], post, M.woodGrey, { texM: 1, collide: false });
      if (prev) {
        for (const ry of [0.45, 1.0]) {
          const mid = [(prev[0] + post[0]) / 2, (prev[1] + post[1]) / 2, (prev[2] + post[2]) / 2];
          const l = Math.hypot(post[0] - prev[0], post[1] - prev[1], post[2] - prev[2]);
          const mb = new MeshBuilder();
          mb.box([0, 0, 0], [l, 0.09, 0.05], [1, 1, 1, 1]);
          const uv = mb.t; for (let i = 0; i < uv.length; i += 2) { uv[i] *= l / 2; uv[i + 1] *= 0.1; }
          this.addMB(mb, M.woodGrey, true, trs([mid[0], mid[1] - 0.65 + ry, mid[2]], -Math.atan2(dir[1], dir[0]), 0, Math.atan((post[1] - prev[1]) / Math.max(l, 0.01))));
        }
        this.boxes.push(new Box2(Math.min(prev[0], post[0]) - 0.1, Math.max(prev[0], post[0]) + 0.1, Math.min(prev[2], post[2]) - 0.1, Math.max(prev[2], post[2]) + 0.1));
      }
      prev = post;
    }
  }

  buildWindmill(p) {
    const M = this.mats;
    const mb = new MeshBuilder();
    const hgt = 13, col = [0.35, 0.33, 0.3, 1];
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) mb.tube([[sx * 1.6, 0, sz * 1.6], [sx * 0.3, hgt, sz * 0.3]], 0.06, 4, col);
    for (let y = 2; y < hgt - 1; y += 2.5) {
      const r = 1.6 - 1.3 * y / hgt;
      mb.tube([[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r], [-r, y, -r]], 0.03, 3, col);
    }
    this.addMB(mb, M.rust, true, trs(p));
    this.circles.push({ x: p[0], z: p[2], r: 1.8 });
    const fan = new THREE.Group();
    for (let k = 0; k < 14; k++) {
      const a = k / 14 * 2 * Math.PI;
      this.mesh(new THREE.BoxGeometry(0.32, 1.6, 0.02), M.corrugated, [Math.sin(a) * 1.1, Math.cos(a) * 1.1, 0], { euler: [0, 0.35, -a], parent: fan });
    }
    this.mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.4, 12), M.rust, null, { euler: [Math.PI / 2, 0, 0], parent: fan });
    this.mesh(new THREE.BoxGeometry(0.05, 0.9, 2.0), M.corrugated, [0, 0, 1.4], { parent: fan });
    fan.position.set(p[0], p[1] + hgt + 0.3, p[2]); fan.rotation.set(0, 0.6, 0, 'YXZ');
    this.root.add(fan);
    this.windmillFan = fan;
  }

  buildTruck(q, yaw) {
    const M = this.mats;
    const g = this.terrainHeight(q[0], q[2]);
    const truck = new THREE.Group();
    this.addBox([1.9, 0.7, 4.8], [0, 0.95, 0], M.rust, { texM: 2, collide: false, parent: truck });
    this.addBox([1.85, 0.75, 1.6], [0, 1.65, 0.3], M.rust, { texM: 2, collide: false, parent: truck });
    this.addBox([1.7, 0.55, 0.05], [0, 1.68, -0.52], M.glass, { collide: false, parent: truck });
    this.addBox([1.9, 0.5, 1.9], [0, 1.45, -1.6], M.rust, { texM: 2, collide: false, parent: truck });
    for (const [wx, wz] of [[-0.95, -1.6], [0.95, -1.6], [-0.95, 1.5], [0.95, 1.5]]) this.mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 20), M.rubber, [wx, 0.42, wz], { euler: [0, 0, Math.PI / 2], parent: truck });
    truck.position.set(q[0], g - 0.08, q[2]); truck.rotation.set(0.02, yaw, 0.04, 'YXZ');
    this.root.add(truck);
    this.circles.push({ x: q[0], z: q[2], r: 1.6 });
    this.circles.push({ x: q[0] + Math.sin(yaw) * 1.6, z: q[2] + Math.cos(yaw) * 1.6, r: 1.2 });
    this.circles.push({ x: q[0] - Math.sin(yaw) * 1.6, z: q[2] - Math.cos(yaw) * 1.6, r: 1.2 });
  }

  // ---------- Farmhouse (shelter) ----------
  buildFarmhouse() {
    const M = this.mats;
    const pad = this.pads[1];
    const cx = pad.c[0], cz = pad.c[1], base = pad.h + 0.45;
    const w = 10, d = 8, hgt = 3.2, t = 0.25;
    this.addBox([w + 0.6, 0.5, d + 0.6], [cx, pad.h + 0.2, cz], M.concrete, { collide: false });
    this.addBox([w - 0.1, 0.1, d - 0.1], [cx, base - 0.03, cz], M.woodGrey, { collide: false });
    this.floors.push({ box: new Box2(cx - w / 2 - 0.3, cx + w / 2 + 0.3, cz - d / 2 - 0.3, cz + d / 2 + 0.3), y: base + 0.02, kind: 1 });
    this.addBox([1.0, 0.25, 2.0], [cx + w / 2 + 0.8, pad.h + 0.12, cz], M.concrete, { collide: false });
    this.floors.push({ box: new Box2(cx + w / 2 + 0.3, cx + w / 2 + 1.3, cz - 1, cz + 1), y: pad.h + 0.25, kind: 2 });
    this.wall(false, cz - d / 2, cz + d / 2, cx + w / 2, base, hgt, t, M.clapboard, [{ c: cz, w: 1.4, bottom: 0, top: 2.3 }, { c: cz - 2.6, w: 1.1, bottom: 1.0, top: 2.2 }]);
    this.wall(false, cz - d / 2, cz + d / 2, cx - w / 2, base, hgt, t, M.clapboard, [{ c: cz + 1.5, w: 1.1, bottom: 1.0, top: 2.2 }]);
    this.wall(true, cx - w / 2, cx + w / 2, cz - d / 2, base, hgt, t, M.clapboard, [{ c: cx - 2, w: 1.1, bottom: 1.0, top: 2.2 }, { c: cx + 2.5, w: 1.1, bottom: 1.0, top: 2.2 }]);
    this.wall(true, cx - w / 2, cx + w / 2, cz + d / 2, base, hgt, t, M.clapboard, [{ c: cx, w: 1.1, bottom: 1.0, top: 2.2 }]);
    this.wall(true, cx - w / 2, cx - 1, cz + 0.8, base, hgt, 0.15, M.clapboard, [{ c: cx - 2.5, w: 1.0, bottom: 0, top: 2.1 }]);
    this.addBox([w, 0.15, d], [cx, base + hgt + 0.07, cz], M.woodGrey, { collide: false });
    this.roof(cx, cz, base + hgt, d, w, 2.4, false, M.roofTin, M.clapboard);
    this.addBox([0.8, 3.5, 0.8], [cx - 3, base + hgt + 1.6, cz + 1.5], M.rock, { texM: 1, collide: false });
    this.addBox([1.6, 0.06, 0.9], [cx + 1.8, base + 0.78, cz - 1.8], M.woodGrey);
    this.addBox([0.06, 0.75, 0.06], [cx + 1.1, base + 0.38, cz - 1.4], M.woodGrey, { collide: false });
    this.addBox([2.0, 0.5, 1.0], [cx - 3.5, base + 0.25, cz + 2.6], M.P(srgb(0.3, 0.28, 0.35), null, 1));
    this.addBox([0.5, 1.9, 1.6], [cx - 4.6, base + 0.95, cz - 2.6], M.woodGrey);
    this.addBox([0.45, 0.06, 0.45], [cx + 0.5, base + 0.25, cz - 1.0], M.woodGrey, { collide: false, euler: [1.3, 0.4, 0] });
    for (const [gx, gz, alongX] of [[cx - 2, cz - d / 2, true], [cx + 2.5, cz - d / 2, true], [cx, cz + d / 2, true], [cx + w / 2, cz - 2.6, false], [cx - w / 2, cz + 1.5, false]]) {
      this.addBox(alongX ? [1.1, 1.2, 0.03] : [0.03, 1.2, 1.1], [gx, base + 1.6, gz], M.glass, { collide: false, shadow: false, opacity: 0.35 });
    }
    this.mesh(new THREE.SphereGeometry(0.12, 16, 12), M.lampWarm, [cx + 1.8, base + 2.7, cz - 1.8], { cast: false });
    this.addLight('omni', srgb(1, 0.7, 0.45), 120, [cx + 1.8, base + 2.5, cz - 1.8], 12, 120, true);
    const box = new Box2(cx - w / 2 + t / 2, cx + w / 2 - t / 2, cz - d / 2 + t / 2, cz + d / 2 - t / 2);
    this.shelters.push({ name: 'FARMHOUSE', box, spawn: [cx + 1, base, cz - 1.5], yaw: -Math.PI / 2, door: [cx + w / 2, base, cz] });
    this.signNode(['HALLORAN', 'FARM'], 1.4, 0.6, [cx + w / 2 + 6, this.terrainHeight(cx + w / 2 + 6, cz + 4) + 1.4, cz + 4], Math.PI / 2, cssOf(0.25, 0.18, 0.12), cssOf(0.85, 0.85, 0.85), [34, 34]);
    this.buildTruck([cx + 14, 0, cz + 7], 1.9);
  }

  // ---------- Pump shed (shelter) ----------
  buildShed() {
    const M = this.mats;
    const pad = this.pads[2];
    const cx = pad.c[0], cz = pad.c[1], base = pad.h + 0.15;
    const w = 6, d = 5, hgt = 2.9, t = 0.12;
    this.addBox([w, 0.3, d], [cx, pad.h, cz], M.concrete, { collide: false });
    this.floors.push({ box: new Box2(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2), y: base, kind: 2 });
    this.wall(false, cz - d / 2, cz + d / 2, cx - w / 2, base, hgt, t, M.corrugated, [{ c: cz, w: 1.5, bottom: 0, top: 2.2 }], 2);
    this.wall(false, cz - d / 2, cz + d / 2, cx + w / 2, base, hgt, t, M.corrugated, [], 2);
    this.wall(true, cx - w / 2, cx + w / 2, cz - d / 2, base, hgt, t, M.corrugated, [], 2);
    this.wall(true, cx - w / 2, cx + w / 2, cz + d / 2, base, hgt, t, M.corrugated, [{ c: cx + 1, w: 0.8, bottom: 1.4, top: 2.0 }], 2);
    this.addBox([w + 0.6, 0.1, d + 0.6], [cx, base + hgt + 0.2, cz], M.roofTin, { collide: false, euler: [0.06, 0, 0] });
    this.mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.2, 20), M.rust, [cx + 1.6, base + 0.6, cz - 1.2]);
    this.circles.push({ x: cx + 1.6, z: cz - 1.2, r: 0.65 });
    this.mesh(new THREE.CylinderGeometry(0.12, 0.12, 3, 12), M.rust, [cx + 1.6, base + 1.5, cz + 0.3], { euler: [Math.PI / 2, 0, 0] });
    this.mesh(new THREE.SphereGeometry(0.07, 12, 8), M.lampCool, [cx, base + hgt - 0.15, cz], { cast: false });
    this.addLight('omni', srgb(0.8, 0.9, 1), 90, [cx, base + hgt - 0.3, cz], 9, 110, true);
    const box = new Box2(cx - w / 2 + t, cx + w / 2 - t, cz - d / 2 + t, cz + d / 2 - t);
    this.shelters.push({ name: 'PUMP SHED', box, spawn: [cx + 0.5, base, cz + 0.8], yaw: Math.PI / 2, door: [cx - w / 2, base, cz] });
  }

  // ---------- Nuclear plant ----------
  buildPlant() {
    const M = this.mats;
    const gy = this.pads[3].h;
    const slabY = gy + 0.12;
    this.slabY = slabY;
    this.addBox([330, 0.4, 295], [0, gy - 0.08, -762.5], M.concrete, { texM: 6, collide: false });
    this.floors.push({ box: World.plantFence.expanded(4), y: slabY, kind: 2 });
    const f = World.plantFence;
    const fenceLine = (a, b) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
      const m = M.tiled(M.chain, len / 1.2, 3.2 / 1.2);
      this.mesh(new THREE.BoxGeometry(alongX ? len : 0.02, 3.2, alongX ? 0.02 : len), m, [mid[0], slabY + 1.6, mid[1]], { cast: false });
      this.boxes.push(new Box2(Math.min(a[0], b[0]) - 0.15, Math.max(a[0], b[0]) + 0.15, Math.min(a[1], b[1]) - 0.15, Math.max(a[1], b[1]) + 0.15));
      const mb = new MeshBuilder();
      const steps = Math.floor(len / 4);
      for (let s = 0; s <= steps; s++) {
        const k = s / Math.max(steps, 1);
        mb.box([a[0] + (b[0] - a[0]) * k, slabY + 1.75, a[1] + (b[1] - a[1]) * k], [0.09, 3.5, 0.09], [1, 1, 1, 1]);
      }
      for (let k = 0; k < 3; k++) { const yy = slabY + 3.3 + k * 0.15; mb.tube([[a[0], yy, a[1]], [b[0], yy, b[1]]], 0.012, 3); }
      this.addMB(mb, M.metal);
    };
    fenceLine([f.minX, f.maxZ], [-7, f.maxZ]);
    fenceLine([7, f.maxZ], [f.maxX, f.maxZ]);
    fenceLine([f.maxX, f.maxZ], [f.maxX, f.minZ]);
    fenceLine([f.maxX, f.minZ], [f.minX, f.minZ]);
    fenceLine([f.minX, f.minZ], [f.minX, f.maxZ]);
    this.mesh(new THREE.BoxGeometry(6, 3, 0.03), M.tiled(M.chain, 5, 2.5), [-10.5, slabY + 1.4, f.maxZ + 1.6], { euler: [0.2, 0.5, 0.05], cast: false });
    this.fenceGate = [0, slabY, f.maxZ];
    this.addBox([2.5, 2.6, 2.5], [11, slabY + 1.3, f.maxZ - 3], M.concrete);
    this.signNode(['LUNAR-SOLAR', 'NUCLEAR GENERATING STATION', 'AUTHORIZED PERSONNEL ONLY'], 4.4, 1.6, [-14, slabY + 2.2, f.maxZ + 3], 0, cssOf(0.05, 0.15, 0.35), '#fff', [72, 40, 30]);
    for (const sx of [-60, 50, 110]) this.signNode(['☢ DANGER', 'RADIATION AREA'], 1.0, 0.7, [sx, slabY + 1.8, f.maxZ + 0.08], 0, cssOf(0.95, 0.8, 0.1), '#000', [44, 26], { post: false });

    // reactor containment + emitter
    const rc = [-10, slabY, -765];
    const rb = new MeshBuilder();
    const prof = [[22, 0], [22, 36]];
    for (let k = 1; k <= 10; k++) { const a = k / 10 * Math.PI / 2; prof.push([22 * Math.cos(a) + 0.01, 36 + 22 * Math.sin(a)]); }
    rb.lathe(prof, 64, [1, 1, 1, 1], [9, 1 / 9]);
    this.addMB(rb, M.towerConcrete, true, trs(rc));
    this.circles.push({ x: rc[0], z: rc[2], r: 22.3 });
    const band = new THREE.CylinderGeometry(22.4, 22.4, 1.2, 64, 1, true);
    this.mesh(band, M.metal, [rc[0], rc[1] + 34, rc[2]]);
    const lat = new MeshBuilder();
    const towerBase = 56, towerTop = 100, col = [1, 1, 1, 1];
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) lat.tube([[sx * 6, towerBase, sz * 6], [sx * 1.6, towerTop, sz * 1.6]], 0.35, 6, col);
    let yy = towerBase + 4, flip = false;
    while (yy < towerTop - 2) {
      const r1 = 6 - 4.4 * (yy - towerBase) / (towerTop - towerBase);
      const r2 = 6 - 4.4 * (yy + 4 - towerBase) / (towerTop - towerBase);
      lat.tube([[-r1, yy, -r1], [r1, yy, -r1], [r1, yy, r1], [-r1, yy, r1], [-r1, yy, -r1]], 0.15, 4, col);
      const s = flip ? 1 : -1;
      lat.tube([[-r1, yy, s * r1], [r2, yy + 4, s * r2]], 0.1, 4, col);
      lat.tube([[s * r1, yy, -r1], [s * r2, yy + 4, r2]], 0.1, 4, col);
      flip = !flip; yy += 4;
    }
    this.addMB(lat, M.metal, true, trs(rc));
    this.emitterPos = [rc[0], rc[1] + towerTop + 4, rc[2]];
    const orbMat = Materials.emissive(srgb(0.75, 0.6, 1.0), 9);
    this.emitterOrb = this.mesh(new THREE.SphereGeometry(3, 48, 32), orbMat, this.emitterPos, { cast: false });
    for (let k = 0; k < 3; k++) {
      const ring = new THREE.TorusGeometry(4.5 + k * 1.4, 0.22, 10, 64);
      ring.rotateX(Math.PI / 2); // SceneKit torus lies in the XZ plane
      const rn = this.mesh(ring, k === 1 ? M.lampAmber : Materials.emissive(srgb(0.5, 0.85, 1), 5), this.emitterPos, { euler: [k * 0.9, 0, k * 0.5], cast: false });
      this.emitterRings.push(rn);
    }
    this.emitterLight = this.addLight('omni', srgb(0.7, 0.55, 1), 5000, this.emitterPos, 220, 10000);

    // disconnect lever panel
    const dp = [rc[0], slabY, rc[2] + 22.4];
    this.addBox([1.6, 2.2, 0.5], [dp[0], dp[1] + 1.1, dp[2]], M.metal, { collide: false });
    const warn = Tex.sign(['EMERGENCY', 'EMITTER DISCONNECT'], 300, 150, cssOf(0.9, 0.75, 0.1), '#000', [34, 26]);
    const wm = M.P(warn, null, 0.6);
    this.mesh(new THREE.BoxGeometry(1.4, 0.7, 0.02), wm, [dp[0], dp[1] + 1.85, dp[2] + 0.27]);
    const lever = new THREE.Group();
    this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 10), M.metal, [0, 0.4, 0], { parent: lever });
    this.mesh(new THREE.SphereGeometry(0.09, 14, 10), M.P(srgb(1, 0, 0), null, 0.4), [0, 0.82, 0], { parent: lever });
    lever.position.set(dp[0], dp[1] + 0.9, dp[2] + 0.3); lever.rotation.x = -0.6;
    this.root.add(lever);
    this.disconnectLever = lever;
    this.disconnectPos = [dp[0], dp[1] + 1.2, dp[2] + 0.5];

    // relief valves
    const valveDefs = [[[-46, -752], 'A'], [[26, -758], 'B'], [[-10, -805], 'C']];
    for (const [p2, label] of valveDefs) {
      const base = [p2[0], slabY, p2[1]];
      let ox = p2[0] - rc[0], oz = p2[1] - rc[2]; const ol = Math.hypot(ox, oz); ox /= ol; oz /= ol;
      const out = [ox, 0, oz];
      const reactorEdge = [rc[0] + ox * 22, slabY, rc[2] + oz * 22];
      const vb = [base[0] - ox * 0.6, slabY + 1.2, base[2] - oz * 0.6];
      const pm = new MeshBuilder();
      pm.tube([[reactorEdge[0], slabY + 1.2, reactorEdge[2]], vb], 0.35, 12, col);
      pm.tube([vb, [vb[0], vb[1] + 5, vb[2]]], 0.3, 12, col);
      for (let k = 0; k < 4; k++) {
        const al = k / 4;
        pm.box([reactorEdge[0] + (base[0] - reactorEdge[0]) * al, slabY + 0.4, reactorEdge[2] + (base[2] - reactorEdge[2]) * al], [0.5, 0.8, 0.5], col);
      }
      this.addMB(pm, M.rust);
      const segs = Math.floor(Math.hypot(base[0] - reactorEdge[0], base[2] - reactorEdge[2]) / 0.8);
      for (let k = 0; k <= segs; k++) {
        const tt = k / Math.max(segs, 1);
        this.circles.push({ x: reactorEdge[0] + (base[0] - ox * 0.6 - reactorEdge[0]) * tt, z: reactorEdge[2] + (base[2] - oz * 0.6 - reactorEdge[2]) * tt, r: 0.45 });
      }
      this.mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.7, 20), M.metal, vb);
      const wheel = new THREE.Group();
      const rimG = new THREE.TorusGeometry(0.42, 0.035, 8, 32); // XY plane = SceneKit torus rotated x by pi/2
      this.mesh(rimG, M.P(srgb(0.6, 0.08, 0.05), null, 0.5, 0.6), null, { parent: wheel });
      for (let k = 0; k < 4; k++) this.mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.84, 6), M.metal, null, { euler: [0, 0, k * Math.PI / 4], parent: wheel });
      this.mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8), M.metal, [0, 0, -0.25], { euler: [Math.PI / 2, 0, 0], parent: wheel });
      wheel.position.set(vb[0] + ox * 0.6, vb[1], vb[2] + oz * 0.6);
      wheel.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(ox, 0, oz));
      this.root.add(wheel);
      this.valveWheels.push(wheel);
      this.valvePositions.push([wheel.position.x, wheel.position.y, wheel.position.z]);
      const lamp = this.mesh(new THREE.SphereGeometry(0.12, 14, 10), M.lampAmber, [base[0] - ox * 0.3, slabY + 2.3, base[2] - oz * 0.3], { cast: false });
      this.valveLamps.push(lamp);
      const steam = new Particles({
        texture: M.smokeTex, birthRate: 40, lifeSpan: 3.0, lifeVar: 1, velocity: 9, velVar: 3, spread: 8, dir: [0, 1, 0],
        size: 0.5, sizeVar: 0.2, color: [0.79, 0.79, 0.79, 0.35], accel: [1.2, 0.5, 0], sort: true, sizeAnim: [0.4, 3.5], ...fadeAnim(0.5), max: 200, lit: true,
      });
      this.addParticles(steam, [vb[0], slabY + 6.3, vb[2]]);
      this.steamSystems.push(steam);
      this.signNode(['RELIEF VALVE ' + label], 1.1, 0.35, [base[0] - ox * 0.6 + ox * 0.5 + 0.8 * oz, slabY + 2.0, base[2] - oz * 0.6 + oz * 0.5 - 0.8 * ox],
        Math.atan2(ox, oz), cssOf(0.9, 0.75, 0.1), '#000', [40], { post: false });
    }

    // turbine hall
    const th = [60, slabY, -700];
    const tw = 50, td = 30, thh = 18;
    this.wall(false, th[2] - td / 2, th[2] + td / 2, th[0] - tw / 2, slabY, thh, 0.6, M.corrugated, [{ c: th[2], w: 8, bottom: 0, top: 8 }], 4);
    this.wall(false, th[2] - td / 2, th[2] + td / 2, th[0] + tw / 2, slabY, thh, 0.6, M.corrugated, [], 4);
    this.wall(true, th[0] - tw / 2, th[0] + tw / 2, th[2] - td / 2, slabY, thh, 0.6, M.corrugated, [], 4);
    this.wall(true, th[0] - tw / 2, th[0] + tw / 2, th[2] + td / 2, slabY, thh, 0.6, M.corrugated, [{ c: th[0] + 10, w: 6, bottom: 9, top: 12 }, { c: th[0] - 10, w: 6, bottom: 9, top: 12 }], 4);
    this.addBox([tw + 1, 0.5, td * 0.55], [th[0], slabY + thh + 0.25, th[2] - td * 0.225], M.roofTin, { texM: 4, collide: false });
    this.addBox([tw * 0.6, 0.5, td * 0.45 + 1], [th[0] - tw * 0.2, slabY + thh + 0.29, th[2] + td * 0.275], M.roofTin, { texM: 4, collide: false });
    this.addBox([tw * 0.35, 0.3, 8], [th[0] + 15, slabY + 3, th[2] + 8], M.roofTin, { texM: 4, collide: false, euler: [0.5, 0.2, 0.3] });
    this.floors.push({ box: new Box2(th[0] - tw / 2, th[0] + tw / 2, th[2] - td / 2, th[2] + td / 2), y: slabY, kind: 2 });
    const turbMat = M.P(srgb(0.15, 0.3, 0.25), null, 0.4, 0.7);
    for (let k = 0; k < 2; k++) {
      const tz = th[2] - 6 + k * 12;
      this.mesh(new THREE.CylinderGeometry(2.6, 2.6, 16, 32), turbMat, [th[0], slabY + 2.8, tz], { euler: [0, 0, Math.PI / 2] });
      this.boxes.push(new Box2(th[0] - 8, th[0] + 8, tz - 2.7, tz + 2.7));
      this.mesh(new THREE.BoxGeometry(6, 5, 5), M.metal, [th[0] + 11, slabY + 2.5, tz]);
      this.boxes.push(new Box2(th[0] + 8, th[0] + 14, tz - 2.5, tz + 2.5));
    }
    this.breakerPos = [th[0] + tw / 2 - 0.6, slabY + 1.4, th[2]];
    this.addBox([0.4, 2.4, 2.0], [th[0] + tw / 2 - 0.5, slabY + 1.2, th[2]], M.P(srgb(0.35, 0.4, 0.38), null, 0.5, 0.6), { texM: 1 });
    const bl = Tex.sign(['MAIN BREAKER', 'BUS 1 — CONTROL'], 300, 120, cssOf(0.9, 0.9, 0.9), '#000', [34, 24]);
    const blm = M.P(bl, null, 0.6); blm.map.wrapS = blm.map.wrapT = THREE.ClampToEdgeWrapping;
    this.mesh(new THREE.BoxGeometry(1.2, 0.5, 0.02), blm, [th[0] + tw / 2 - 0.75, slabY + 2.1, th[2]], { euler: [0, -Math.PI / 2, 0] });
    const blever = new THREE.Group();
    this.mesh(new THREE.BoxGeometry(0.08, 0.6, 0.08), M.black, [0, 0.3, 0], { parent: blever });
    this.mesh(new THREE.BoxGeometry(0.3, 0.08, 0.08), M.P(srgb(1, 0, 0), null, 0.5), [0, 0.62, 0], { euler: [0, Math.PI / 2, 0], parent: blever });
    blever.position.set(th[0] + tw / 2 - 0.75, slabY + 1.2, th[2]); blever.rotation.z = -0.9;
    this.root.add(blever);
    this.breakerLever = blever;
    for (let k = 0; k < 4; k++) {
      const ln = this.mesh(new THREE.BoxGeometry(3, 0.15, 0.4), M.lampOff, [th[0] - 18 + k * 12, slabY + thh - 1.5, th[2]], { cast: false });
      this.turbineLights.push(ln);
    }
    this.turbineHallLight = this.addLight('omni', srgb(0.6, 0.8, 1), 0, [th[0], slabY + 12, th[2]], 40, 160, true);
    this.addLight('omni', srgb(1, 0.1, 0.05), 60, [th[0] + 20, slabY + 3, th[2] - 10], 14, 160, true);
    this.signNode(['TURBINE HALL'], 3, 0.6, [th[0] - tw / 2 - 0.35, slabY + 9, th[2]], -Math.PI / 2, cssOf(0.9, 0.9, 0.9), cssOf(0.1, 0.1, 0.1), [60], { post: false });
    this.alarmPos = [th[0] - tw / 2, slabY + 10, th[2]];

    // control building (shelter)
    const cbp = [-62, slabY, -650];
    const cw = 16, cd = 10, ch = 4;
    this.wall(true, cbp[0] - cw / 2, cbp[0] + cw / 2, cbp[2] + cd / 2, slabY, ch, 0.4, M.concrete, [{ c: cbp[0], w: 1.6, bottom: 0, top: 2.4 }, { c: cbp[0] + 5, w: 2.5, bottom: 1.2, top: 2.4 }]);
    this.wall(true, cbp[0] - cw / 2, cbp[0] + cw / 2, cbp[2] - cd / 2, slabY, ch, 0.4, M.concrete);
    this.wall(false, cbp[2] - cd / 2, cbp[2] + cd / 2, cbp[0] - cw / 2, slabY, ch, 0.4, M.concrete);
    this.wall(false, cbp[2] - cd / 2, cbp[2] + cd / 2, cbp[0] + cw / 2, slabY, ch, 0.4, M.concrete);
    this.addBox([cw + 0.6, 0.4, cd + 0.6], [cbp[0], slabY + ch + 0.2, cbp[2]], M.concrete, { collide: false });
    this.addBox([2.5, 1.2, 0.04], [cbp[0] + 5, slabY + 1.8, cbp[2] + cd / 2], M.glass, { collide: false, shadow: false, opacity: 0.3 });
    this.signNode(['CONTROL'], 1.6, 0.4, [cbp[0], slabY + 2.9, cbp[2] + cd / 2 + 0.25], 0, cssOf(0.92, 0.92, 0.92), cssOf(0.1, 0.15, 0.4), [60], { post: false });
    const deskMat = M.P(srgb(0.55, 0.55, 0.5), null, 0.5, 0.3);
    for (let k = 0; k < 5; k++) {
      const kx = cbp[0] - 6 + k * 3;
      this.mesh(new THREE.BoxGeometry(2.6, 1.0, 1.0), deskMat, [kx, slabY + 0.5, cbp[2] - cd / 2 + 1.0]);
      this.boxes.push(new Box2(kx - 1.3, kx + 1.3, cbp[2] - cd / 2, cbp[2] - cd / 2 + 1.5));
      const lines = k === 2 ? ['EMITTER OUTPUT', '342%', 'LUNAR ϕ  LOCKED', 'SOLAR ϕ  LOCKED'] : ['CORE TEMP', `${610 + k * 37}°C`, 'COOLANT FLOW', 'LOW'];
      const scr = Tex.sign(lines, 360, 240, cssOf(0, 0.05, 0.02), cssOf(0.3, 1.0, 0.4), [30, 56, 26, 26], { font: 'Menlo, Monaco, monospace', grime: false });
      const t = tex(scr, { repeat: false });
      const sm = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.5, 1.5, 1.5) });
      const sn = this.mesh(new THREE.BoxGeometry(1.6, 1.0, 0.05), [M.black, M.black, M.black, M.black, sm, M.black], [kx, slabY + 1.75, cbp[2] - cd / 2 + 0.7], { euler: [-0.15, 0, 0] });
      sn.visible = false;
      this.consoleScreens.push(sn);
    }
    this.consolePos = [cbp[0], slabY + 1.2, cbp[2] - cd / 2 + 1.6];
    this.mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 16), M.lampRed, [cbp[0], slabY + 1.04, cbp[2] - cd / 2 + 1.2], { cast: false });
    this.mesh(new THREE.BoxGeometry(3, 0.08, 0.4), M.lampCool, [cbp[0], slabY + ch - 0.1, cbp[2]], { cast: false });
    this.addLight('omni', srgb(0.85, 0.95, 1), 260, [cbp[0], slabY + ch - 0.6, cbp[2]], 16, 160, true);
    this.floors.push({ box: new Box2(cbp[0] - cw / 2, cbp[0] + cw / 2, cbp[2] - cd / 2, cbp[2] + cd / 2), y: slabY, kind: 2 });
    const cbox = new Box2(cbp[0] - cw / 2 + 0.2, cbp[0] + cw / 2 - 0.2, cbp[2] - cd / 2 + 0.2, cbp[2] + cd / 2 - 0.2);
    this.shelters.push({ name: 'CONTROL ROOM', box: cbox, spawn: [cbp[0], slabY, cbp[2] + 1], yaw: 0, door: [cbp[0], slabY, cbp[2] + cd / 2] });

    // cooling towers
    const towerMat = M.towerConcrete.clone(); towerMat.side = THREE.DoubleSide;
    for (const tpos of [[-95, -850], [95, -855]]) {
      const Ht = 125, rw = 24, yw = 0.75 * Ht, bb = 70.3;
      const prof2 = [];
      for (let s = 0; s <= 24; s++) { const y = 6 + (Ht - 6) * s / 24; prof2.push([rw * Math.sqrt(1 + ((y - yw) / bb) ** 2), y]); }
      const mb = new MeshBuilder();
      mb.lathe(prof2, 72, [1, 1, 1, 1], [14, 1 / 14]);
      const r0 = rw * Math.sqrt(1 + ((6 - yw) / bb) ** 2);
      for (let s = 0; s < 36; s++) {
        const a = s / 36 * 2 * Math.PI, a2 = a + 0.08;
        mb.tube([[Math.cos(a) * r0, 0, Math.sin(a) * r0], [Math.cos(a2) * r0, 6.2, Math.sin(a2) * r0]], 0.5, 5, [0.8, 0.8, 0.8, 1]);
        mb.tube([[Math.cos(a2 + 0.08) * r0, 0, Math.sin(a2 + 0.08) * r0], [Math.cos(a2) * r0, 6.2, Math.sin(a2) * r0]], 0.5, 5, [0.8, 0.8, 0.8, 1]);
      }
      this.addMB(mb, towerMat, true, trs([tpos[0], slabY, tpos[1]]));
      this.circles.push({ x: tpos[0], z: tpos[1], r: 40 });
      const ps = new Particles({
        texture: M.smokeTex, birthRate: 9, lifeSpan: 34, lifeVar: 8, shape: { type: 'cyl', r: 20, h: 1 }, velocity: 7, velVar: 3,
        dir: [0, 1, 0], spread: 12, accel: [1.6, 0.25, 0.6], size: 22, sizeVar: 8, angleVar: 180, angVelVar: 8,
        color: [0.5, 0.5, 0.43, 0.6], colorVar: [0.02, 0.05, 0.05, 0.1], sort: true, sizeAnim: [18, 70], ...fadeAnim(0.85), max: 420,
      });
      this.addParticles(ps, [tpos[0], slabY + Ht - 2, tpos[1]]);
      this.smokeSystems.push([ps, 9]);
    }

    // exhaust stack
    const sp = [55, slabY, -800];
    const stripes = M.stripes.clone(); stripes.map = M.stripes.map.clone(); stripes.map.repeat.set(1, 6); stripes.map.needsUpdate = true;
    this.mesh(new THREE.CylinderGeometry(3.5, 3.5, 150, 32), stripes, [sp[0], sp[1] + 75, sp[2]]);
    this.circles.push({ x: sp[0], z: sp[2], r: 3.8 });
    for (const hgt of [75, 149]) for (let a = 0; a < 4; a++) {
      const ang = a * Math.PI / 2;
      this.blinkers.push(this.mesh(new THREE.SphereGeometry(0.5, 12, 8), M.lampRed, [sp[0] + Math.cos(ang) * 3.7, sp[1] + hgt, sp[2] + Math.sin(ang) * 3.7], { cast: false }));
    }
    const black = new Particles({
      texture: M.smokeTex, birthRate: 2.2, lifeSpan: 30, shape: { type: 'sphere', r: 2 }, velocity: 9, dir: [0, 1, 0], spread: 10,
      accel: [1.8, 0.2, 0.5], size: 8, color: [0.3, 0.29, 0.26, 0.4], sort: true, sizeAnim: [6, 24], ...fadeAnim(0.7), max: 120,
    });
    this.addParticles(black, [sp[0], sp[1] + 151, sp[2]]);
    this.smokeSystems.push([black, 3.5]);

    for (const tp of [[-120, -700], [-120, -730], [120, -760]]) {
      this.mesh(new THREE.CylinderGeometry(7, 7, 12, 40), M.tiled(M.metal, 4, 2), [tp[0], slabY + 6, tp[1]]);
      this.circles.push({ x: tp[0], z: tp[1], r: 7.2 });
    }
    const rack = new MeshBuilder();
    const rackPath = [[12, 9, -762], [30, 9, -762], [30, 9, -716]];
    for (const off of [-0.9, 0, 0.9]) rack.tube(rackPath.map(p => [p[0] + (p[0] > 29 ? off : 0), p[1] + off * 0.6 + slabY, p[2] + (p[0] > 29 ? 0 : off)]), 0.3, 10, col);
    for (let k = 0; k < 5; k++) {
      const z = -760 + k * 10;
      rack.box([30, slabY + 4.5, z], [0.3, 9, 0.3], col);
      this.circles.push({ x: 30, z, r: 0.3 });
    }
    this.addMB(rack, M.rust);
    for (const fp of [[-140, -640], [140, -640], [-140, -885], [140, -885], [-30, -690]]) {
      this.mesh(new THREE.CylinderGeometry(0.25, 0.25, 18, 10), M.metal, [fp[0], slabY + 9, fp[1]]);
      this.circles.push({ x: fp[0], z: fp[1], r: 0.3 });
      const hn = this.mesh(new THREE.BoxGeometry(2, 0.8, 0.5), M.lampCool, [fp[0], slabY + 18, fp[1]], { cast: false });
      hn.lookAt(0, slabY, -750);
      this.floodLights.push(hn);
    }
    const fl1 = this.addLight('spot', srgb(0.9, 0.95, 1), 700, [-30, slabY + 18, -690], 90, 400);
    fl1.outer = 100; fl1.inner = 40; fl1.target = [-10, slabY, -735];
    this.mutantMats = [M.fungusTeal, M.fungusViolet];
  }

  // ---------- road-side props ----------
  buildRoadside() {
    const M = this.mats;
    const poles = [];
    let acc = 0;
    let lastP = this.road[0];
    const mb = new MeshBuilder();
    const R = this.road;
    for (let i = 0; i < R.length - 2; i++) {
      const a = R[i], b = R[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dir = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const side = [-dir[1] * 6, dir[0] * 6];
      for (let t = 0; t < len; t += 2) {
        const pt = [a[0] + dir[0] * t, a[1] + dir[1] * t];
        if ((acc <= 0 && Math.hypot(pt[0] - lastP[0], pt[1] - lastP[1]) > 30) || poles.length === 0) {
          const pp = [pt[0] + side[0], pt[1] + side[1]];
          poles.push([pp[0], this.terrainHeight(pp[0], pp[1]), pp[1]]);
          acc = 42; lastP = pt;
        }
        acc -= 2;
      }
    }
    const tops = [];
    poles.forEach((p, k) => {
      const next = k + 1 < poles.length ? poles[k + 1] : poles[Math.max(k - 1, 0)];
      let dx = next[0] - p[0], dz = next[2] - p[2]; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      const across = [-dz, 0, dx];
      const lean = (hash2(k, 9, 1) - 0.5) * 0.05;
      mb.tube([p, [p[0] + lean, p[1] + 10.5, p[2]]], 0.16, 7);
      const top = [p[0] + lean, p[1] + 9.8, p[2]];
      mb.tube([[top[0] - across[0] * 1.2, top[1], top[2] - across[2] * 1.2], [top[0] + across[0] * 1.2, top[1], top[2] + across[2] * 1.2]], 0.07, 4);
      tops.push([[top[0] - across[0], top[1] + 0.15, top[2] - across[2]], [top[0] + across[0] * 0.1, top[1] + 0.15, top[2] + across[2] * 0.1], [top[0] + across[0], top[1] + 0.15, top[2] + across[2]]]);
      this.circles.push({ x: p[0], z: p[2], r: 0.25 });
    });
    this.addMB(mb, M.bark);
    const wires = new MeshBuilder();
    for (let k = 0; k < tops.length - 1; k++) for (let w = 0; w < 3; w++) {
      const a = tops[k][w], b = tops[k + 1][w];
      const pts = [];
      for (let s = 0; s <= 10; s++) { const t = s / 10, sag = 4 * t * (1 - t) * 0.9; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag, a[2] + (b[2] - a[2]) * t]); }
      wires.tube(pts, 0.018, 3);
    }
    this.addMB(wires, M.wire, false);
    this.signNode(['⚠ NUCLEAR PLANT', '2,400 FT ↑'], 1.6, 0.8, [5, this.terrainHeight(5, -22) + 1.6, -22], 0.2, cssOf(0.1, 0.35, 0.15), '#fff', [40, 52], { border: '#fff' });
    this.signNode(['ROAD CLOSED', 'EVACUATION ZONE'], 1.4, 0.7, [-40, this.terrainHeight(-40, -340) + 1.3, -340], -0.4, cssOf(0.9, 0.45, 0.05), '#000', [40, 32]);
    const barrier = M.P(Tex.barrier(), null, 0.6);
    this.addBox([5, 0.3, 0.1], [-2, this.terrainHeight(-2, -398) + 0.9, -398], barrier, { texM: 5, collide: false, euler: [0, 0.3, 0.08] });
  }

  // ---------- vegetation ----------
  pinePrototype(seed) {
    const r = new RNG(seed);
    const hgt = r.range(10, 17);
    const trunk = new MeshBuilder();
    trunk.lathe([[0.32, -0.5], [0.24, hgt * 0.35], [0.05, hgt]], 9, [1, 1, 1, 1], [1, 0.3]);
    for (let i = 0; i < trunk.count; i++) trunk.t[i * 2 + 1] = 0;
    const leaves = new MeshBuilder();
    leaves.lathe([[1.7, hgt * 0.22], [1.45, hgt * 0.45], [0.9, hgt * 0.7], [0.05, hgt * 0.97]], 9, [0.03, 0.06, 0.025, 1], [1, 0]);
    for (let i = 0; i < leaves.count; i++) leaves.t[i * 2 + 1] = 0;
    const cards = new MeshBuilder();
    let y = hgt * 0.2;
    while (y < hgt * 0.97) {
      const f = (y - hgt * 0.2) / (hgt * 0.77);
      const n = Math.floor(r.range(5, 7));
      const off = r.range(0, 6.28);
      for (let k = 0; k < n; k++) {
        const ang = off + k / n * 2 * Math.PI + r.range(-0.25, 0.25);
        const d = [Math.cos(ang), 0, Math.sin(ang)];
        const L = (1 - f) * r.range(2.6, 3.4) + 0.5;
        const p0 = [d[0] * 0.1, y, d[2] * 0.1];
        const drop = L * r.range(0.18, 0.38);
        const p1 = [p0[0] + d[0] * L, p0[1] - drop, p0[2] + d[2] * L];
        const width = L * 0.5 + 0.35;
        const upk = r.range(0.15, 0.45);
        // normalize(cross(d, up) + up * k) with up = (0,1,0)
        let sdir = [-d[2], upk, d[0]]; { const l = Math.hypot(...sdir); sdir = sdir.map(v => v / l); }
        const tint = r.range(0.8, 1.2);
        let nrm = [d[0] * 0.3, 1, d[2] * 0.3]; { const l = Math.hypot(...nrm); nrm = nrm.map(v => v / l); }
        const teeth = 5;
        const P = t => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t - Math.sin(t * Math.PI) * L * 0.06, p0[2] + (p1[2] - p0[2]) * t];
        for (let i = 0; i < teeth; i++) {
          const t0 = i / teeth, t1 = (i + 1) / teeth;
          const hw = width / 2 * (1 - 0.65 * t0);
          const a = P(t0), bb = P(t1), tipT = Math.min(1, t0 + 0.95 / teeth);
          const shade = 0.55 + 0.45 * t1;
          const col = [0.075 * tint * shade, 0.16 * tint * shade, 0.06 * tint * shade, 1];
          const ci = [0.03 * tint, 0.07 * tint, 0.03 * tint, 1];
          const pt = P(tipT);
          const va = cards.v(a, nrm, [0.5, t0], ci), vb = cards.v(bb, nrm, [0.5, t1], ci);
          const vl = cards.v([pt[0] + sdir[0] * hw - d[0] * 0.08, pt[1] + sdir[1] * hw, pt[2] + sdir[2] * hw - d[2] * 0.08], nrm, [0, tipT], col);
          const vr = cards.v([pt[0] - sdir[0] * hw - d[0] * 0.08, pt[1] - sdir[1] * hw, pt[2] - sdir[2] * hw - d[2] * 0.08], nrm, [1, tipT], col);
          cards.tri(va, vb, vl); cards.tri(va, vr, vb);
        }
      }
      y += r.range(1.0, 1.3);
    }
    cards.lathe([[0.45, hgt - 1.6], [0.25, hgt - 0.6], [0.02, hgt + 0.7]], 6, [0.04, 0.09, 0.035, 1], [1, 0]);
    return { trunk, leaves, cards };
  }

  deadTreePrototype(seed) {
    const r = new RNG(seed);
    const mb = new MeshBuilder();
    const hgt = r.range(6, 11);
    const trunkPts = [];
    let lx = 0, lz = 0;
    for (let s = 0; s <= 6; s++) { lx += r.range(-0.25, 0.25); lz += r.range(-0.25, 0.25); trunkPts.push([lx, hgt * s / 6, lz]); }
    mb.tube(trunkPts, 0.22, 6);
    for (let b = 0; b < 7; b++) {
      let p = trunkPts[2 + b % 4].slice();
      const pts = [p.slice()];
      const ang = r.range(0, 2 * Math.PI);
      const dir = [Math.cos(ang), r.range(0.3, 1.0), Math.sin(ang)];
      for (let i = 0; i < 4; i++) {
        let q = [dir[0] + r.range(-0.4, 0.4), dir[1] + r.range(-0.3, 0.3), dir[2] + r.range(-0.4, 0.4)];
        const l = Math.hypot(...q), s = r.range(0.6, 1.2);
        p = [p[0] + q[0] / l * s, p[1] + q[1] / l * s, p[2] + q[2] / l * s];
        pts.push(p.slice());
      }
      mb.tube(pts, 0.07, 4);
    }
    return mb;
  }

  buildVegetation() {
    const M = this.mats;
    const r = new RNG(2024);
    const pines = [0, 1, 2, 3].map(k => this.pinePrototype(100 + k));
    const deads = [0, 1, 2].map(k => this.deadTreePrototype(300 + k));
    const chunk = 250;
    const trunkC = new Map(), leafC = new Map(), deadC = new Map(), cardC = new Map();
    const key = (x, z) => Math.floor((x + 1000) / chunk) * 100 + Math.floor((z + 1500) / chunk);
    const get = (m, k) => { let b = m.get(k); if (!b) { b = new MeshBuilder(); m.set(k, b); } return b; };
    const keepOut = World.plantFence.expanded(25);
    let placed = 0;
    for (let it = 0; it < 16000; it++) {
      if (placed > 2200) break;
      const x = r.range(-940, 940), z = r.range(-1440, 440);
      const dense = fbm(x / 260, z / 260, 3, 44);
      if (!r.chance(dense > 0.52 ? 0.7 : 0.06)) continue;
      if (keepOut.contains(x, z)) continue;
      if (this.distToRoad(x, z) < 9) continue;
      let bad = false;
      for (const pd of this.pads) if (Math.hypot(x - pd.c[0], z - pd.c[1]) < pd.r + 14) { bad = true; break; }
      if (bad) continue;
      if (x * x + (z + 30) * (z + 30) < 80 * 80) continue;
      const gy = this.terrainHeight(x, z);
      const dp = Math.hypot(x - World.plantCenter[0], z - World.plantCenter[1]);
      const k = key(x, z);
      const yaw = r.range(0, 2 * Math.PI);
      if (dp < 470) {
        const s = r.range(0.8, 1.3);
        get(deadC, k).append(deads[r.int(deads.length)], trs([x, gy - 0.2, z], yaw, 0, 0, [s, s, s]));
        this.circles.push({ x, z, r: 0.3 });
      } else {
        const s = r.range(0.75, 1.35);
        const proto = pines[r.int(pines.length)];
        const m = trs([x, gy, z], yaw, 0, 0, [s, s * r.range(0.9, 1.15), s]);
        const tint = [r.range(0.85, 1.15), r.range(0.85, 1.15), r.range(0.85, 1.1), 1];
        get(trunkC, k).append(proto.trunk, m);
        get(leafC, k).append(proto.leaves, m, tint);
        get(cardC, k).append(proto.cards, m, tint);
        this.circles.push({ x, z, r: 0.35 * s });
      }
      placed++;
    }
    const add = (mb, mat, cast) => { const n = new THREE.Mesh(mb.geometry(), M.vc(mat)); n.castShadow = cast; n.receiveShadow = true; this.root.add(n); return n; };
    for (const mb of trunkC.values()) add(mb, M.bark, true);
    for (const mb of leafC.values()) add(mb, M.foliage, true);
    for (const mb of deadC.values()) add(mb, M.deadWood, true);
    for (const mb of cardC.values()) add(mb, M.foliage, false);

    // bushes (hiding spots)
    const bushMB = new MeshBuilder(), leafMB = new MeshBuilder();
    let bushCount = 0, tries = 0;
    const R = this.road;
    while (bushCount < 110 && tries < 5000) {
      tries++;
      const seg = r.int(R.length - 1);
      const a = R[seg], b = R[seg + 1];
      const t = r.float();
      const bx0 = a[0] + (b[0] - a[0]) * t, bz0 = a[1] + (b[1] - a[1]) * t;
      let dx = b[0] - a[0], dz = b[1] - a[1]; const dl = Math.hypot(dx, dz); dx /= dl; dz /= dl;
      const side = r.chance(0.5) ? 1 : -1;
      const off = r.range(8, 28) * side;
      const x = bx0 - dz * off, z = bz0 + dx * off;
      if (World.plantFence.expanded(6).contains(x, z)) continue;
      let bad = false;
      for (const pd of this.pads) if (Math.hypot(x - pd.c[0], z - pd.c[1]) < pd.r + 3 && pd.r < 100) { bad = true; break; }
      if (bad) continue;
      const gy = this.terrainHeight(x, z);
      const rad = r.range(1.3, 2.0);
      const dead = Math.hypot(x - World.plantCenter[0], z - World.plantCenter[1]) < 420;
      const seedv = bushCount;
      const baseC = dead ? [0.09, 0.07, 0.04] : [0.03, 0.06, 0.02];
      for (let blob = 0; blob < 3; blob++) {
        const bo = [r.range(-0.6, 0.6) * rad, 0, r.range(-0.6, 0.6) * rad];
        const br = rad * r.range(0.6, 0.9);
        bushMB.icosphere(3, [x + bo[0], gy + br * 0.45, z + bo[2]], [br, br * 0.75, br], [baseC[0], baseC[1], baseC[2], 1],
          v => (valueNoise(v[0] * 3 + seedv, v[2] * 3 + v[1] * 2, seedv + blob) - 0.5) * 0.45 + (valueNoise(v[0] * 11 + v[1] * 7, v[2] * 11, seedv + 9) - 0.5) * 0.35,
          v => { const l = (0.45 + 0.75 * (v[1] * 0.5 + 0.5)) * (0.55 + 0.9 * valueNoise(v[0] * 14, v[2] * 14 + v[1] * 9, seedv)); return [baseC[0] * l, baseC[1] * l, baseC[2] * l, 1]; });
      }
      for (let i = 0; i < 140; i++) {
        let dir = [r.range(-1, 1), r.range(-0.15, 1), r.range(-1, 1)]; { const l = Math.hypot(...dir) || 1; dir = dir.map(v => v / l); }
        const c = [x + dir[0] * rad * 0.95, gy + rad * 0.55 + dir[1] * rad * 0.65, z + dir[2] * rad * 0.95];
        const rv = [r.range(-1, 1), 1, r.range(-1, 1)];
        let t1 = [dir[1] * rv[2] - dir[2] * rv[1], dir[2] * rv[0] - dir[0] * rv[2], dir[0] * rv[1] - dir[1] * rv[0]]; { const l = Math.hypot(...t1) || 1; t1 = t1.map(v => v / l); }
        const t2 = [dir[1] * t1[2] - dir[2] * t1[1], dir[2] * t1[0] - dir[0] * t1[2], dir[0] * t1[1] - dir[1] * t1[0]];
        const len = r.range(0.14, 0.24), wid = len * 0.45;
        const g = r.range(0.7, 1.25);
        const bc = dead ? [0.16, 0.12, 0.06] : [0.05, 0.11, 0.03];
        const col = [bc[0] * g, bc[1] * g, bc[2] * g, 1];
        let nrm = [dir[0], dir[1] + 0.6, dir[2]]; { const l = Math.hypot(...nrm); nrm = nrm.map(v => v / l); }
        const A = leafMB.v([c[0] - t1[0] * len, c[1] - t1[1] * len, c[2] - t1[2] * len], nrm, [0, 0.6], col);
        const B = leafMB.v([c[0] + t2[0] * wid, c[1] + t2[1] * wid, c[2] + t2[2] * wid], nrm, [1, 0.6], col);
        const C = leafMB.v([c[0] + t1[0] * len, c[1] + t1[1] * len, c[2] + t1[2] * len], nrm, [1, 0.6], col);
        const D = leafMB.v([c[0] - t2[0] * wid, c[1] - t2[1] * wid, c[2] - t2[2] * wid], nrm, [0, 0.6], col);
        leafMB.tri(A, B, C); leafMB.tri(A, C, D);
      }
      this.bushes.push([x, z, rad + 0.4]);
      bushCount++;
    }
    for (let i = 0; i < bushMB.count; i++) bushMB.t[i * 2 + 1] = 0.6;
    add(bushMB, M.foliage, true);
    add(leafMB, M.foliage, false);

    // rocks
    const rockMB = new MeshBuilder();
    for (let k = 0; k < 260; k++) {
      const x = r.range(-700, 700), z = r.range(-1200, 300);
      if (World.plantFence.expanded(10).contains(x, z) || this.distToRoad(x, z) < 5) continue;
      let bad = false;
      for (const pd of this.pads) if (Math.hypot(x - pd.c[0], z - pd.c[1]) < pd.r + 6 && pd.r < 100) { bad = true; break; }
      if (bad) continue;
      const s = r.float() < 0.15 ? r.range(1.2, 2.6) : r.range(0.3, 0.9);
      const gy = this.terrainHeight(x, z);
      const sk = k;
      const sx = s * r.range(1, 1.6), sy = s * r.range(0.6, 1.0), sz = s * r.range(1, 1.5);
      rockMB.icosphere(2, [x, gy + s * 0.25, z], [sx, sy, sz], [1, 1, 1, 1], v => (fbm(v[0] * 2 + sk, v[1] * 2 + v[2] * 2, 3, sk) - 0.5) * 0.6);
      if (s > 0.4) this.circles.push({ x, z, r: (sx + sz) * 0.5 * 0.9 });
    }
    for (let i = 0; i < rockMB.t.length; i++) rockMB.t[i] *= 2;
    add(rockMB, M.rock, true);

    // grass clumps along the route + around the barn
    const grassC = new Map();
    const gkey = (x, z) => Math.floor((x + 1000) / 125) * 100 + Math.floor((z + 1500) / 125);
    let g = 0; tries = 0;
    const live0 = [0.03, 0.06, 0.015], live1 = [0.09, 0.16, 0.04], live2 = [0.2, 0.26, 0.08], dead1 = [0.2, 0.16, 0.08], dead2 = [0.36, 0.3, 0.16];
    const scratch = new MeshBuilder();
    while (g < 14000 && tries < 120000) {
      tries++;
      const seg = r.int(R.length - 1);
      const a = R[seg], b = R[seg + 1];
      const t = r.float();
      const x = a[0] + (b[0] - a[0]) * t + r.range(-38, 38), z = a[1] + (b[1] - a[1]) * t + r.range(-38, 38);
      if (this.distToRoad(x, z) < 3.2) continue;
      if (World.plantFence.expanded(3).contains(x, z)) continue;
      let inFloor = false;
      for (const f of this.floors) if (f.box.expanded(0.8).contains(x, z)) { inFloor = true; break; }
      if (inFloor) continue;
      const gy = this.terrainHeight(x, z);
      const dead = 1 - smoothstep(200, 450, Math.hypot(x - World.plantCenter[0], z - World.plantCenter[1]));
      const emit = !this.lite || g % 7 < 4; // iPad: lighter grass density, identical layout
      const mb = emit ? get(grassC, gkey(x, z)) : scratch;
      const blades = 16 + r.int(10);
      const tint = r.range(0.8, 1.2);
      for (let i = 0; i < blades; i++) {
        const ang = r.range(0, 2 * Math.PI), rr = Math.sqrt(r.float()) * 0.5;
        const bx = x + Math.cos(ang) * rr, bz = z + Math.sin(ang) * rr;
        const hgt = r.range(0.28, 0.75) * (1 - dead * 0.35);
        const w = r.range(0.014, 0.028);
        const face = r.range(0, Math.PI);
        const sdx = Math.cos(face) * w, sdz = Math.sin(face) * w;
        const lk = hgt * r.range(0.15, 0.45);
        const lx = r.range(-1, 1) * lk, lz = r.range(-1, 1) * lk;
        const y0 = gy - 0.03;
        const mid = [bx + lx * 0.35, y0 + hgt * 0.55, bz + lz * 0.35], tip = [bx + lx, y0 + hgt, bz + lz];
        const dry = r.chance(0.15) ? 1 : 0;
        const dd = Math.max(dead, dry);
        const k1 = mix3(live1, dead1, dd).map(v => v * tint), k2 = mix3(live2, dead2, dd).map(v => v * tint);
        const c0 = [live0[0], live0[1], live0[2], 1], c1 = [k1[0], k1[1], k1[2], 1], c2 = [k2[0], k2[1], k2[2], 1];
        let nrm = [Math.sin(face) * 0.25, 1, -Math.cos(face) * 0.25]; { const l = Math.hypot(...nrm); nrm = nrm.map(v => v / l); }
        const v0 = mb.v([bx - sdx, y0, bz - sdz], nrm, [0, 0], c0), v1 = mb.v([bx + sdx, y0, bz + sdz], nrm, [1, 0], c0);
        const v2 = mb.v([mid[0] + sdx * 0.7, mid[1], mid[2] + sdz * 0.7], nrm, [1, 0.55], c1), v3 = mb.v([mid[0] - sdx * 0.7, mid[1], mid[2] - sdz * 0.7], nrm, [0, 0.55], c1);
        const v4 = mb.v(tip, nrm, [0.5, 1], c2);
        mb.tri(v0, v1, v2); mb.tri(v0, v2, v3); mb.tri(v3, v2, v4);
      }
      if (!emit) { scratch.p.length = 0; scratch.n.length = 0; scratch.t.length = 0; scratch.c.length = 0; scratch.idx.length = 0; }
      g++;
    }
    for (const mb of grassC.values()) this.grassNodes.push(add(mb, M.grass, false));

    // mutated glowing fungus near the plant
    const teal = new MeshBuilder(), violet = new MeshBuilder();
    for (let k = 0; k < 240; k++) {
      const ang = r.range(0, 2 * Math.PI), dist = r.range(150, 420);
      let x = World.plantCenter[0] + Math.cos(ang) * dist * 1.1, z = World.plantCenter[1] + Math.sin(ang) * dist;
      if (k < 70) {
        const t = r.range(0.75, 1);
        const a = R[R.length - 5], b = R[R.length - 2];
        x = a[0] + (b[0] - a[0]) * t + r.range(-25, 25); z = a[1] + (b[1] - a[1]) * t + r.range(-25, 25);
        if (this.distToRoad(x, z) < 3) continue;
      }
      if (World.plantFence.contains(x, z)) continue;
      const gy = this.terrainHeight(x, z);
      const n = 2 + r.int(5);
      for (let i = 0; i < n; i++) {
        const cx = x + r.range(-0.8, 0.8), cz = z + r.range(-0.8, 0.8);
        const h = r.range(0.1, 0.5), capR = r.range(0.06, 0.18);
        const mb = r.chance(0.6) ? teal : violet;
        mb.lathe([[0.025, gy - 0.05], [0.02, gy + h]], 5, [0.8, 0.8, 0.8, 1], [1, 1], [cx, 0, cz]);
        mb.icosphere(1, [cx, gy + h, cz], [capR, capR * 0.55, capR], [1, 1, 1, 1]);
      }
    }
    for (let i = 0; i < teal.t.length; i += 2) teal.t[i + 1] = 0;
    for (let i = 0; i < violet.t.length; i += 2) violet.t[i + 1] = 0;
    if (!teal.isEmpty) add(teal, M.fungusTeal, false);
    if (!violet.isEmpty) add(violet, M.fungusViolet, false);
  }

  // ---------- queries ----------
  shelterIndex(x, z) { for (let i = 0; i < this.shelters.length; i++) if (this.shelters[i].box.contains(x, z)) return i; return null; }
  inShelterExclusion(x, z, margin) { for (let i = 0; i < this.shelters.length; i++) if (this.shelters[i].box.expanded(margin).contains(x, z)) return i; return null; }
  bushAt(x, z) { for (const b of this.bushes) if ((b[0] - x) ** 2 + (b[1] - z) ** 2 < b[2] * b[2]) return true; return false; }

  lineOfSight(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    for (const b of this.boxes) {
      let t0 = 0, t1 = 1, hit = true;
      for (const [p, dd, lo, hi] of [[ax, dx, b.minX, b.maxX], [az, dz, b.minZ, b.maxZ]]) {
        if (Math.abs(dd) < 1e-6) { if (p < lo || p > hi) { hit = false; break; } }
        else {
          let ta = (lo - p) / dd, tb = (hi - p) / dd;
          if (ta > tb) { const s = ta; ta = tb; tb = s; }
          t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
          if (t0 > t1) { hit = false; break; }
        }
      }
      if (hit) return false;
    }
    for (const c of this.bigCircles || (this.bigCircles = this.circles.filter(c => c.r > 1.5))) {
      const fx = ax - c.x, fz = az - c.z;
      const A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), C = fx * fx + fz * fz - c.r * c.r;
      const disc = B * B - 4 * A * C;
      if (disc < 0 || A < 1e-6) continue;
      const s = Math.sqrt(disc);
      const t1 = (-B - s) / (2 * A), t2 = (-B + s) / (2 * A);
      if ((t1 >= 0 && t1 <= 1) || (t2 >= 0 && t2 <= 1) || (t1 < 0 && t2 > 1)) return false;
    }
    return true;
  }

  /** Pushes a circle out of colliders. p = [x, z] (modified in place) */
  resolve(p, radius) {
    for (let it = 0; it < 2; it++) {
      for (const b of this.boxes) {
        if (p[0] < b.minX - radius || p[0] > b.maxX + radius || p[1] < b.minZ - radius || p[1] > b.maxZ + radius) continue;
        const cx = clampf(p[0], b.minX, b.maxX), cz = clampf(p[1], b.minZ, b.maxZ);
        const dx = p[0] - cx, dz = p[1] - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 > 1e-8) {
          if (d2 < radius * radius) { const d = Math.sqrt(d2); p[0] = cx + dx / d * radius; p[1] = cz + dz / d * radius; }
        } else {
          const l = p[0] - b.minX, rr = b.maxX - p[0], t = p[1] - b.minZ, bt = b.maxZ - p[1];
          const m = Math.min(l, rr, t, bt);
          if (m === l) p[0] = b.minX - radius; else if (m === rr) p[0] = b.maxX + radius; else if (m === t) p[1] = b.minZ - radius; else p[1] = b.maxZ + radius;
        }
      }
      for (const c of this.circles) {
        const dx = p[0] - c.x, dz = p[1] - c.z;
        if (Math.abs(dx) > c.r + radius || Math.abs(dz) > c.r + radius) continue;
        const rr = c.r + radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr) {
          if (d2 > 1e-8) { const d = Math.sqrt(d2); p[0] = c.x + dx / d * rr; p[1] = c.z + dz / d * rr; }
          else p[0] = c.x + rr;
        }
      }
    }
    p[0] = clampf(p[0], -900, 900);
    p[1] = clampf(p[1], -1400, 400);
    return p;
  }
}
World.plantFence = new Box2(-160, 160, -905, -620);
World.plantCenter = [0, -760];
