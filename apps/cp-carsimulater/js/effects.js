// Particles, flying debris, fires and explosions (Effects.swift). Particles are GPU-instanced billboards in
// three pools (alpha smoke, additive fire, additive sparks), simulated on the CPU.
import * as THREE from '../three/three.module.js';
import { TexCache } from './textures.js';
import { srgb } from './carmodel.js';
import { rand, clamp, RNG } from './util.js';
import { MeshBuilder, M4 } from './mesh.js';

const VS = `
attribute vec3 iPos; attribute vec4 iCol; attribute vec2 iSR;
#ifdef STRETCH
attribute vec3 iVel; uniform float stretch;
#endif
varying vec2 vUv; varying vec4 vCol; varying float vFog;
uniform float fogNear, fogFar;
void main() {
  vUv = uv; vCol = iCol;
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  float c = cos(iSR.y), s = sin(iSR.y);
  vec2 p = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
#ifdef STRETCH
  // SceneKit stretchFactor: streak along the (screen-projected) velocity
  vec2 vv = (modelViewMatrix * vec4(iVel, 0.0)).xy;
  float L = length(vv);
  if (L > 1e-4) { vec2 dir = vv / L; p = vec2(-dir.y, dir.x) * position.x + dir * position.y * (1.0 + stretch * L / iSR.x); }
#endif
  mv.xy += p * iSR.x;
  // SceneKit fog: linear ramp raised to fogDensityExponent 1.4
  vFog = pow(clamp((-mv.z - fogNear) / (fogFar - fogNear), 0.0, 1.0), 1.4);
  gl_Position = projectionMatrix * mv;
}`;
const FS_ALPHA = `
uniform sampler2D map; uniform vec3 fogColor;
varying vec2 vUv; varying vec4 vCol; varying float vFog;
void main() {
  vec4 t = texture2D(map, vUv);
  float a = t.a * vCol.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(vCol.rgb * t.rgb, fogColor, vFog), a);
}`;
const FS_ADD = `
uniform sampler2D map;
varying vec2 vUv; varying vec4 vCol; varying float vFog;
void main() {
  vec4 t = texture2D(map, vUv);
  float a = t.a * vCol.a * (1.0 - vFog);
  gl_FragColor = vec4(vCol.rgb * t.rgb * a, 1.0);
}`;

class Pool {
  constructor(parent, map, additive, max, sort, stretch = 0) {
    this.max = max; this.n = 0; this.sort = sort; this.stretch = stretch;
    const F = k => new Float32Array(max * k);
    this.P = F(3); this.Vl = F(3); this.A = F(3); this.age = F(1); this.life = F(1); this.size = F(1); this.rot = F(1); this.rotV = F(1); this.damp = F(1);
    this.cfg = new Array(max);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iPos = new THREE.InstancedBufferAttribute(F(3), 3).setUsage(THREE.DynamicDrawUsage);
    this.iCol = new THREE.InstancedBufferAttribute(F(4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iSR = new THREE.InstancedBufferAttribute(F(2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.iPos); g.setAttribute('iCol', this.iCol); g.setAttribute('iSR', this.iSR);
    if (stretch > 0) { this.iVel = new THREE.InstancedBufferAttribute(F(3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iVel', this.iVel); }
    g.instanceCount = 0;
    this.uniforms = { map: { value: map }, fogColor: { value: new THREE.Color() }, fogNear: { value: 200 }, fogFar: { value: 3000 }, stretch: { value: stretch } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VS, defines: stretch > 0 ? { STRETCH: '' } : {}, fragmentShader: additive ? FS_ADD : FS_ALPHA,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 9 : 8;
    this.geo = g;
    parent.add(this.mesh);
    this.order = new Uint16Array(max); this.dist = new Float32Array(max);
  }
  spawn(x, y, z, vx, vy, vz, life, size, cfg) {
    let i;
    if (this.n < this.max) i = this.n++;
    else { i = (Math.random() * this.max) | 0; }
    const i3 = i * 3;
    this.P[i3] = x; this.P[i3 + 1] = y; this.P[i3 + 2] = z;
    this.Vl[i3] = vx; this.Vl[i3 + 1] = vy; this.Vl[i3 + 2] = vz;
    this.A[i3] = cfg.acc[0]; this.A[i3 + 1] = cfg.acc[1]; this.A[i3 + 2] = cfg.acc[2];
    this.age[i] = 0; this.life[i] = Math.max(0.02, life); this.size[i] = size;
    this.rot[i] = (Math.random() * 2 - 1) * (cfg.angleVar || 0) * Math.PI / 180;
    this.rotV[i] = ((cfg.angV || 0) + (Math.random() * 2 - 1) * (cfg.angVVar || 0)) * Math.PI / 180;
    this.damp[i] = cfg.damp || 0;
    this.cfg[i] = cfg;
  }
  kill(i) {
    const j = --this.n;
    if (i !== j) {
      this.P.copyWithin(i * 3, j * 3, j * 3 + 3); this.Vl.copyWithin(i * 3, j * 3, j * 3 + 3); this.A.copyWithin(i * 3, j * 3, j * 3 + 3);
      this.age[i] = this.age[j]; this.life[i] = this.life[j]; this.size[i] = this.size[j]; this.rot[i] = this.rot[j]; this.rotV[i] = this.rotV[j]; this.damp[i] = this.damp[j];
      this.cfg[i] = this.cfg[j];
    }
    this.cfg[j] = null;
  }
  shift(dx, dz) { for (let i = 0; i < this.n; i++) { this.P[i * 3] += dx; this.P[i * 3 + 2] += dz; } }
  clear() { this.n = 0; this.cfg.fill(null); }
  update(dt, cam) {
    const P = this.P, Vl = this.Vl, A = this.A;
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.kill(i); i--; continue; }
      const i3 = i * 3, dmp = Math.max(0, 1 - this.damp[i] * dt);
      Vl[i3] = (Vl[i3] + A[i3] * dt) * dmp; Vl[i3 + 1] = (Vl[i3 + 1] + A[i3 + 1] * dt) * dmp; Vl[i3 + 2] = (Vl[i3 + 2] + A[i3 + 2] * dt) * dmp;
      P[i3] += Vl[i3] * dt; P[i3 + 1] += Vl[i3 + 1] * dt; P[i3 + 2] += Vl[i3 + 2] * dt;
      this.rot[i] += this.rotV[i] * dt;
    }
    // order (back to front for alpha)
    const n = this.n, ord = this.order;
    for (let i = 0; i < n; i++) ord[i] = i;
    if (this.sort && n > 1) {
      const cx = cam.x, cy = cam.y, cz = cam.z, D = this.dist;
      for (let i = 0; i < n; i++) { const i3 = i * 3; D[i] = (P[i3] - cx) ** 2 + (P[i3 + 1] - cy) ** 2 + (P[i3 + 2] - cz) ** 2; }
      const arr = Array.from(ord.subarray(0, n)); arr.sort((a, b) => D[b] - D[a]);
      for (let i = 0; i < n; i++) ord[i] = arr[i];
    }
    const ip = this.iPos.array, ic = this.iCol.array, is = this.iSR.array, iv = this.iVel ? this.iVel.array : null;
    for (let k = 0; k < n; k++) {
      const i = ord[k], cfg = this.cfg[i], t = this.age[i] / this.life[i];
      ip[k * 3] = P[i * 3]; ip[k * 3 + 1] = P[i * 3 + 1]; ip[k * 3 + 2] = P[i * 3 + 2];
      if (iv) { iv[k * 3] = Vl[i * 3]; iv[k * 3 + 1] = Vl[i * 3 + 1]; iv[k * 3 + 2] = Vl[i * 3 + 2]; }
      let r = cfg.color[0], g = cfg.color[1], b = cfg.color[2], a = cfg.color[3];
      if (cfg.colorK) { const c = sampleK4(cfg.colorK, t); r = c[0]; g = c[1]; b = c[2]; a = c[3]; }
      if (cfg.opK) a *= sampleK(cfg.opK, t);
      let sz = this.size[i];
      if (cfg.sizeK) sz = sampleK(cfg.sizeK, t) * (sz / cfg.size);
      ic[k * 4] = r; ic[k * 4 + 1] = g; ic[k * 4 + 2] = b; ic[k * 4 + 3] = a;
      is[k * 2] = sz; is[k * 2 + 1] = this.rot[i];
    }
    this.geo.instanceCount = n;
    this.iPos.needsUpdate = true; this.iCol.needsUpdate = true; this.iSR.needsUpdate = true;
    this.iPos.clearUpdateRanges(); this.iPos.addUpdateRange(0, n * 3);
    this.iCol.clearUpdateRanges(); this.iCol.addUpdateRange(0, n * 4);
    this.iSR.clearUpdateRanges(); this.iSR.addUpdateRange(0, n * 2);
    if (this.iVel) { this.iVel.needsUpdate = true; this.iVel.clearUpdateRanges(); this.iVel.addUpdateRange(0, n * 3); }
  }
}
const _k4 = [0, 0, 0, 0];
function sampleK(K, t) {
  if (t <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (t <= K[i][0]) { const [t0, a] = K[i - 1], [t1, b] = K[i]; return a + (b - a) * (t - t0) / (t1 - t0); }
  return K[K.length - 1][1];
}
function sampleK4(K, t) {
  if (t <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (t <= K[i][0]) {
    const [t0, a] = K[i - 1], [t1, b] = K[i], u = (t - t0) / (t1 - t0);
    for (let j = 0; j < 4; j++) _k4[j] = a[j] + (b[j] - a[j]) * u;
    return _k4;
  }
  return K[K.length - 1][1];
}
// shader output is written straight to the sRGB canvas, so keep colours in sRGB
const lin = (r, g, b, a = 1) => [r, g, b, a];
const K3 = (vals, times) => vals.map((v, i) => [times[i], v]);

/// Particle system recipes (SceneKit SCNParticleSystem equivalents).
export const Recipes = {
  tireSmoke: () => ({ pool: 'smoke', birthRate: 0, loops: true, life: 2.6, lifeVar: 1.0, size: 0.6, sizeVar: 0.2, vel: 2.2, velVar: 1.2, spread: 60,
    dir: [0, 1, 0.25], acc: [0, 0.35, 0], damp: 1.2, angV: 30, angVVar: 60, angleVar: 180, color: lin(0.86, 0.86, 0.86),
    sizeK: K3([0.5, 2.2, 4.5], [0, 0.3, 1]), opK: K3([0, 0.5, 0.28, 0], [0, 0.08, 0.5, 1]) }),
  dust: () => ({ ...Recipes.tireSmoke(), color: lin(0.55, 0.48, 0.38), life: 2.0, vel: 2.5, acc: [0, -0.2, 0],
    sizeK: K3([0.4, 1.8, 3.2], [0, 0.3, 1]), opK: K3([0, 0.45, 0.2, 0], [0, 0.08, 0.5, 1]) }),
  backfire: () => ({ pool: 'fire', birthRate: 0, loops: true, life: 0.12, lifeVar: 0.05, size: 0.16, sizeVar: 0.06, vel: 6, velVar: 2, spread: 12,
    dir: [0, 0, 1], acc: [0, 0, 0], color: lin(1, 0.6, 0.15),
    colorK: K3([lin(0.6, 0.75, 1), lin(1, 0.6, 0.15), lin(0.8, 0.15, 0.02, 0)], [0, 0.3, 1]), sizeK: K3([0.1, 0.3, 0.12], [0, 0.4, 1]) }),
  engineSmoke: heavy => ({ pool: 'smoke', birthRate: heavy ? 40 : 18, loops: true, life: heavy ? 3.2 : 2.2, lifeVar: 0.8, size: 0.4, sizeVar: 0.15, vel: 1.4, velVar: 0.6, spread: 25,
    dir: [0, 1, 0], acc: [0, 0.8, 0], box: [1.0, 0.1, 0.8], angleVar: 180, angVVar: 40, color: heavy ? lin(0.12, 0.12, 0.12) : lin(0.55, 0.55, 0.55),
    sizeK: K3([0.4, 1.6, 3.5], [0, 0.4, 1]), opK: K3([0, 0.55, 0.3, 0], [0, 0.1, 0.5, 1]) }),
};

export class Emitter {
  constructor(fx, node, cfg, offset = null) {
    this.fx = fx; this.node = node; this.cfg = cfg; this.offset = offset;
    this.birthRate = cfg.birthRate; this.t = 0; this.carry = 0; this.dead = false;
    this.duration = cfg.duration ?? Infinity; this.idle = cfg.idle || 0;
  }
}

const _wp = new THREE.Vector3(), _wq = new THREE.Quaternion(), _d = new THREE.Vector3(), _o = new THREE.Vector3(), _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3();

export class Effects {
  constructor(scene, night, quality = 1) {
    this.night = night;
    this.root = new THREE.Group(); this.root.name = 'fx';
    scene.add(this.root);
    this.quality = quality;
    const max = quality < 1 ? 1200 : 2200;
    this.pools = {
      smoke: new Pool(this.root, TexCache.puff, false, max, true),
      fire: new Pool(this.root, TexCache.puff, true, max, false),
      spark: new Pool(this.root, TexCache.dot, true, max, false, 0.035),
      glass: new Pool(this.root, TexCache.dot, false, 600, false),
    };
    this.emitters = [];
    this.bursts = []; this.flashes = []; this.rings = []; this.scorches = []; this.debris = []; this.fires = [];
    this.lightRequests = [];
    this.pool = [];
    for (let i = 0; i < (quality < 1 ? 4 : 6); i++) {
      const l = new THREE.PointLight(0xffaa55, 0, 20, 1.6);
      l.position.set(0, -500, 0);
      this.root.add(l); this.pool.push(l);
    }
    this.mRing = new THREE.MeshBasicMaterial({ map: TexCache.ring, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.mScorch = new THREE.MeshStandardMaterial({ map: TexCache.scorch, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
    this.mCharred = new THREE.MeshStandardMaterial({ color: srgb(0.03, 0.028, 0.026), roughness: 0.95 });
    this.mMetal = new THREE.MeshStandardMaterial({ color: srgb(0.3, 0.3, 0.32), roughness: 0.5, metalness: 0.8 });
    this.mGlassBit = new THREE.MeshStandardMaterial({ color: srgb(0.5, 0.6, 0.65), roughness: 0.05, metalness: 0.2 });
    this.mTireBit = new THREE.MeshStandardMaterial({ color: srgb(0.03, 0.03, 0.03), roughness: 0.9 });
    this.paintMats = new Map();
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.tubeGeo = new THREE.LatheGeometry([new THREE.Vector2(0.2, -0.12), new THREE.Vector2(0.34, -0.12), new THREE.Vector2(0.34, 0.12), new THREE.Vector2(0.2, 0.12), new THREE.Vector2(0.2, -0.12)], 24);
    this.tubeGeo.computeVertexNormals();
    this.shardGeoms = [];
    const srng = new RNG(55);
    for (let i = 0; i < 8; i++) {
      const mb = new MeshBuilder();
      const w = srng.range(0.5, 1.3), h = srng.range(0.4, 1.0);
      mb.box(M4.mul(M4.rotZ(srng.range(-0.3, 0.3)), M4.rotX(srng.range(-0.3, 0.3))), w, 0.05, h);
      mb.box(M4.mul(M4.T(w * 0.35, 0.05, 0), M4.rotZ(0.5)), w * 0.4, 0.05, h * 0.8);
      this.shardGeoms.push(mb.geometry());
    }
    this.planeGeo = new THREE.PlaneGeometry(1, 1);
  }

  setFog(fog) { for (const k in this.pools) { const u = this.pools[k].uniforms; u.fogColor.value.copy(fog.color).convertLinearToSRGB(); u.fogNear.value = fog.near; u.fogFar.value = fog.far; } }

  dispose() { this.clear(); this.root.removeFromParent(); }

  clear() {
    for (const k in this.pools) this.pools[k].clear();
    this.emitters = [];
    for (const d of this.debris) d.node.removeFromParent();
    for (const r of this.rings) r.node.removeFromParent();
    for (const s of this.scorches) s.node.removeFromParent();
    for (const f of this.fires) f.node.removeFromParent();
    this.bursts = []; this.flashes = []; this.rings = []; this.scorches = []; this.debris = []; this.fires = [];
  }
  clearTransient() {
    for (const k in this.pools) this.pools[k].clear();
    this.emitters = this.emitters.filter(e => !e.burst);
    for (const r of this.rings) r.node.removeFromParent();
    for (const s of this.scorches) s.node.removeFromParent();
    for (const d of this.debris) d.node.removeFromParent();
    this.flashes = []; this.rings = []; this.scorches = []; this.debris = [];
  }
  shift(d) {
    for (const k in this.pools) this.pools[k].shift(d.x, d.z);
    const pm = new Set(Object.values(this.pools).map(q => q.mesh));
    for (const c of this.root.children) if (!c.isPointLight && !pm.has(c)) c.position.add(d);
    for (const e of this.emitters) if (e.pos) e.pos.add(d);
  }

  /// Attach a continuous emitter to a node (tyre smoke, dust, backfire, engine smoke, fires).
  attach(node, cfg) { const e = new Emitter(this, node, cfg); this.emitters.push(e); return e; }
  /// One-shot burst at a scene position.
  burst(pos, cfg) {
    const e = new Emitter(this, null, cfg);
    e.pos = pos.clone(); e.burst = true;
    this.emitters.push(e);
    return e;
  }

  emitFrom(e, dt) {
    const cfg = e.cfg;
    e.t += dt;
    if (e.t < e.idle) return;
    const active = (e.t - e.idle) <= e.duration;
    if (!active) { if (!cfg.loops) e.dead = true; return; }
    if (e.birthRate <= 0) return;
    e.carry += e.birthRate * dt * (this.quality < 1 ? 0.7 : 1);
    let n = Math.floor(e.carry);
    if (n <= 0) return;
    e.carry -= n;
    if (n > 400) n = 400;
    const pool = this.pools[cfg.pool];
    let wq = null;
    if (e.node) {
      if (!e.node.parent) { e.dead = true; return; }
      e.node.getWorldPosition(_wp); e.node.getWorldQuaternion(_wq); wq = _wq;
    } else _wp.copy(e.pos);
    const sp = (cfg.spread || 0) * Math.PI / 180;
    for (let i = 0; i < n; i++) {
      // birth location
      _o.set(0, 0, 0);
      if (cfg.box) _o.set((Math.random() - 0.5) * cfg.box[0], (Math.random() - 0.5) * cfg.box[1], (Math.random() - 0.5) * cfg.box[2]);
      else if (cfg.sphere) { randDir(_o); _o.multiplyScalar(cfg.sphere * Math.cbrt(Math.random())); }
      if (wq) _o.applyQuaternion(wq);
      // direction
      if (cfg.randomDir) randDir(_d);
      else {
        _d.set(cfg.dir[0], cfg.dir[1], cfg.dir[2]).normalize();
        if (wq && !cfg.worldDir) _d.applyQuaternion(wq);
        if (sp > 0) cone(_d, sp);
      }
      const v = (cfg.vel || 0) + (Math.random() * 2 - 1) * (cfg.velVar || 0);
      const life = cfg.life + (Math.random() * 2 - 1) * (cfg.lifeVar || 0);
      const size = cfg.size + (Math.random() * 2 - 1) * (cfg.sizeVar || 0);
      pool.spawn(_wp.x + _o.x, _wp.y + _o.y, _wp.z + _o.z, _d.x * v + (cfg.inherit ? cfg.inherit.x : 0), _d.y * v, _d.z * v + (cfg.inherit ? cfg.inherit.z : 0), life, Math.max(0.01, size), cfg);
    }
  }

  sparks(p, dir, count = 40, speed = 9) {
    const dd = dir.clone().add(new THREE.Vector3(0, 0.35, 0)).normalize();
    this.burst(p, { pool: 'spark', birthRate: count / 0.05, duration: 0.05, loops: false, life: 0.55, lifeVar: 0.35, size: 0.06, sizeVar: 0.02,
      vel: speed, velVar: speed * 0.6, spread: 38, dir: [dd.x, dd.y, dd.z], worldDir: true, acc: [0, -9.8, 0], color: lin(1, 0.8, 0.4),
      colorK: K3([lin(1, 0.95, 0.75), lin(1, 0.55, 0.1), lin(0.8, 0.15, 0, 0)], [0, 0.35, 1]) });
  }

  impact(p, normal, strength, paint) {
    const k = clamp(strength / 12, 0.2, 1.5);
    const up = normal.clone().add(new THREE.Vector3(0, 0.8, 0)).normalize();
    this.burst(p, { pool: 'glass', birthRate: 30 * k / 0.06, duration: 0.06, loops: false, life: 0.8, lifeVar: 0.3, size: 0.022, sizeVar: 0.008,
      vel: 2 + 3 * k, velVar: 1.5, spread: 80, dir: [up.x, up.y, up.z], worldDir: true, acc: [0, -9.8, 0], color: lin(0.75, 0.85, 0.9, 0.8),
      opK: K3([1, 0.8, 0], [0, 0.7, 1]) });
    const puffs = Recipes.dust();
    Object.assign(puffs, { birthRate: 18 * k / 0.1, duration: 0.1, loops: false, color: lin(0.6, 0.6, 0.6), spread: 180 });
    this.burst(p, puffs);
    this.sparks(p, normal, 30 * k, 7);
    const n = Math.floor(3 + 5 * k);
    for (let i = 0; i < n; i++) {
      const v = normal.clone().multiplyScalar(rand(2, 6) * k).add(new THREE.Vector3(rand(-2, 2), rand(1, 4) * k, rand(-2, 2)));
      this.spawnDebris(p.clone().add(new THREE.Vector3(0, 0.3, 0)), v, rand(0.08, 0.25), Math.random() < 0.5 ? this.paintMat(paint) : this.mTireBit, 0);
    }
  }

  paintMat(c) {
    if (!c) return this.mMetal;
    const key = c.getHex();
    if (!this.paintMats.has(key)) this.paintMats.set(key, new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.4 }));
    return this.paintMats.get(key);
  }

  spawnDebris(p, vel, size, material, burning, geometry = null) {
    const cap = this.quality < 1 ? 90 : 220;
    if (this.debris.length > cap) { const d = this.debris.shift(); d.node.removeFromParent(); if (d.ember) d.ember.dead = true; }
    let node;
    if (geometry) { node = new THREE.Mesh(geometry, material); node.scale.setScalar(size); }
    else { node = new THREE.Mesh(this.boxGeo, material); node.scale.set(size, size * 0.35, size * rand(0.6, 1.4)); }
    node.position.copy(p);
    node.quaternion.setFromAxisAngle(new THREE.Vector3(rand(-1, 1), 1, rand(-1, 1)).normalize(), rand(0, 6.28));
    node.castShadow = size > 0.3;
    this.root.add(node);
    const d = { node, vel: vel.clone(), spin: new THREE.Vector3(rand(-12, 12), rand(-12, 12), rand(-12, 12)), size, age: 0, resting: false, burning, ember: null };
    if (burning > 0) {
      d.ember = this.attach(node, { pool: 'fire', birthRate: 40, loops: true, life: 0.5, lifeVar: 0.2, size: size * 0.6 / Math.max(0.05, 1), vel: 0.8, dir: [0, 1, 0], worldDir: true,
        acc: [0, 2, 0], color: lin(1, 0.7, 0.3), colorK: K3([lin(1, 0.75, 0.3), lin(0.9, 0.25, 0.03, 0.7), lin(0.2, 0.05, 0, 0)], [0, 0.4, 1]) });
      d.ember.cfg.size = Math.max(0.15, size * 0.6);
    }
    this.debris.push(d);
  }

  adopt(node, center, vel) {
    const pivot = new THREE.Group();
    pivot.position.copy(center);
    this.root.add(pivot);
    pivot.updateMatrixWorld();
    pivot.attach(node);
    this.debris.push({ node: pivot, vel: vel.clone(), spin: new THREE.Vector3(rand(-6, 6), rand(-3, 3), rand(-6, 6)), size: 1.6, age: 0, resting: false, burning: 0, ember: null, adopted: true });
  }

  fire(parent, offset, k, life = 50) {
    const n = new THREE.Group();
    n.position.copy(offset);
    parent.add(n);
    const flames = this.attach(n, { pool: 'fire', birthRate: 45 * k, loops: true, life: 0.9, lifeVar: 0.35, size: 0.55 * k, sizeVar: 0.2 * k, vel: 1.2 * k, velVar: 0.6,
      spread: 20, dir: [0, 1, 0], worldDir: true, acc: [0, 3.5 * k, 0], box: [1.2 * k, 0.2, 1.4 * k], angleVar: 180, angVVar: 90, color: lin(1, 0.6, 0.1),
      colorK: K3([lin(1, 0.9, 0.55), lin(1, 0.5, 0.08, 0.9), lin(0.7, 0.12, 0.02, 0.5), lin(0.1, 0.02, 0, 0)], [0, 0.25, 0.6, 1]), sizeK: K3([0.6 * k, 0.9 * k, 0.3 * k], [0, 0.4, 1]) });
    const sm = new THREE.Group(); sm.position.set(0, 1.2 * k, 0); n.add(sm);
    const smoke = this.attach(sm, { pool: 'smoke', birthRate: 12 * k, loops: true, life: 6, lifeVar: 2, size: 1.0 * k, vel: 2.5 * k, velVar: 1, spread: 12,
      dir: [0, 1, 0], worldDir: true, acc: [0.4, 0.9, 0], sphere: 0.5 * k, angleVar: 180, angVVar: 30, color: lin(0.06, 0.06, 0.06),
      sizeK: K3([1.0 * k, 4 * k, 9 * k], [0, 0.35, 1]), opK: K3([0, 0.8, 0.45, 0], [0, 0.12, 0.6, 1]) });
    const f = { node: n, flames, smoke, lightI: 0, range: 18 * k + (this.night ? 10 : 0), intensity: 1, age: -life, scale: k, hidden: false };
    this.fires.push(f);
    return f;
  }

  explosion(p, ground, k, paint, carVel = new THREE.Vector3()) {
    const q = this.quality < 1 ? 0.7 : 1;
    this.burst(p, { pool: 'fire', birthRate: 150 * k * q / 0.12, duration: 0.12, loops: false, life: 1.1, lifeVar: 0.6, size: 1.4 * k, sizeVar: 0.8 * k,
      vel: 11 * k, velVar: 8 * k, randomDir: true, sphere: 1.2 * k, damp: 3.2, acc: [0, 4, 0], angleVar: 180, angVVar: 120, color: lin(1, 0.7, 0.2),
      colorK: K3([lin(1, 1, 0.85), lin(1, 0.7, 0.2), lin(0.95, 0.3, 0.05, 0.8), lin(0.25, 0.06, 0.02, 0)], [0, 0.15, 0.5, 1]), sizeK: K3([0.8 * k, 3.2 * k, 5.0 * k], [0, 0.3, 1]) });
    const sp = p.clone(); sp.y += 1.5 * k;
    this.burst(sp, { pool: 'smoke', birthRate: 55 * k * q / 0.8, duration: 0.8, idle: 0.35, loops: false, life: 7, lifeVar: 2.5, size: 2 * k, vel: 6 * k, velVar: 4 * k,
      spread: 55, dir: [0, 1, 0], worldDir: true, sphere: 1.5 * k, damp: 0.8, acc: [0.3, 2.6, 0], angleVar: 180, angVVar: 25, color: lin(0.05, 0.05, 0.05),
      sizeK: K3([2 * k, 5.5 * k, 9 * k], [0, 0.3, 1]), opK: K3([0, 0.7, 0.4, 0], [0, 0.15, 0.55, 1]) });
    this.burst(p, { pool: 'spark', birthRate: 110 * k * q / 0.1, duration: 0.1, loops: false, life: 1.8, lifeVar: 1, size: 0.09, sizeVar: 0.03, vel: 13 * k, velVar: 7 * k,
      randomDir: true, acc: [0, -9.8, 0], damp: 0.6, color: lin(1, 0.6, 0.2), colorK: K3([lin(1, 0.7, 0.3), lin(1, 0.45, 0.08), lin(0.6, 0.1, 0, 0)], [0, 0.4, 1]) });
    // flash
    this.flashes.push({ pos: p.clone().add(new THREE.Vector3(0, 2, 0)), age: 0, life: 0.9, peak: (this.night ? 900 : 500) * k, range: 35 * k });
    // pressure ring
    const rn = new THREE.Mesh(this.planeGeo, this.mRing.clone());
    rn.rotation.x = -Math.PI / 2;
    rn.position.set(p.x, ground + 0.15, p.z);
    rn.renderOrder = 7;
    this.root.add(rn);
    this.rings.push({ node: rn, age: 0, life: 0.55, size: 30 * k });
    // scorch
    const sn = new THREE.Mesh(this.planeGeo, this.mScorch);
    sn.scale.set(7 * k, 7 * k, 1);
    sn.rotation.set(-Math.PI / 2, 0, rand(0, 6.28));
    sn.position.set(p.x, ground + 0.03, p.z);
    sn.renderOrder = 4; sn.receiveShadow = true;
    this.root.add(sn);
    this.scorches.push({ node: sn, age: 0 });
    if (this.scorches.length > 12) this.scorches.shift().node.removeFromParent();
    // wreckage
    const pieces = Math.floor((14 * k + 8) * q);
    for (let i = 0; i < pieces; i++) {
      const dir = new THREE.Vector3(rand(-1, 1), rand(0.3, 1.4), rand(-1, 1)).normalize();
      const v = dir.clone().multiplyScalar(rand(6, 18) * Math.sqrt(k)).addScaledVector(carVel, 0.6);
      if (i < pieces / 3) this.spawnDebris(p.clone().add(dir), v, rand(0.5, 1.0) * Math.sqrt(k), this.mCharred, Math.random() < 0.6 ? 8 : 0, this.shardGeoms[(Math.random() * this.shardGeoms.length) | 0]);
      else {
        const mats = [this.paintMat(paint), this.mCharred, this.mMetal, this.mGlassBit, this.mTireBit];
        this.spawnDebris(p.clone().addScaledVector(dir, 0.6), v.multiplyScalar(1.2), rand(0.1, 0.35), mats[(Math.random() * mats.length) | 0], Math.random() < 0.25 ? 4 : 0);
      }
    }
    for (let i = 0; i < 1 + (Math.random() < 0.5 ? 1 : 0); i++) {
      const dir = new THREE.Vector3(rand(-1, 1), 1.2, rand(-1, 1)).normalize();
      this.spawnDebris(p.clone().add(dir), dir.clone().multiplyScalar(12 * Math.sqrt(k)).addScaledVector(carVel, 0.5), 1, this.mTireBit, 0, this.tubeGeo);
    }
  }

  /// Burnt paint everywhere and lamps off.
  char(rig) {
    rig.node.traverse(n => {
      if (['brake', 'sigL', 'sigR', 'rev', 'headbeam', 'lbR', 'lbB'].includes(n.name)) { n.visible = false; return; }
      if (n.isMesh && !n.userData.fx) n.material = Array.isArray(n.material) ? n.material.map(() => this.mCharred) : this.mCharred;
      if (n.isLight) n.visible = false;
    });
    rig.brakeGlow = []; rig.leftSig = []; rig.rightSig = []; rig.reverseGlow = []; rig.headGlow = [];
  }

  update(dt, cam, ground) {
    // emitters
    for (const e of this.emitters) if (!e.dead) this.emitFrom(e, dt);
    this.emitters = this.emitters.filter(e => !e.dead);
    for (const k in this.pools) this.pools[k].update(dt, cam);
    // flashes
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.age += dt;
      const t = f.age / f.life;
      if (t >= 1) { this.flashes.splice(i, 1); continue; }
      f.intensity = f.peak * Math.pow(1 - t, 2.5) * (0.8 + 0.2 * Math.random());
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      const t = r.age / r.life;
      if (t >= 1) { r.node.removeFromParent(); r.node.material.dispose(); this.rings.splice(i, 1); continue; }
      const s = 2 + r.size * (1 - Math.pow(1 - t, 2));
      r.node.scale.set(s, s, 1);
      r.node.material.opacity = 1 - t;
    }
    // fires flicker and burn down
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.age += dt;
      if (!f.node.parent) { f.flames.dead = true; f.smoke.dead = true; this.fires.splice(i, 1); continue; }
      const fade = f.age < 0 ? 1 : Math.max(0, 1 - f.age / 12);
      const on = !f.hidden;
      f.flames.birthRate = on ? 45 * f.scale * fade * f.intensity : 0;
      f.smoke.birthRate = on ? 12 * f.scale * Math.max(fade, 0.3) * f.intensity : 0;
      f.lightI = on ? (this.night ? 280 : 145) * f.scale * fade * f.intensity * rand(0.65, 1.1) : 0;
      if (fade <= 0 && f.age > 20) { f.node.removeFromParent(); f.flames.dead = true; f.smoke.dead = true; this.fires.splice(i, 1); }
    }
    // pooled lights
    const req = this.lightRequests;
    this.lightRequests = [];
    for (const f of this.flashes) req.push({ pos: f.pos, color: FLASH, intensity: f.intensity, range: f.range });
    for (const f of this.fires) if (f.lightI > 1) { const p = f.node.getWorldPosition(new THREE.Vector3()); p.y += 1.2; req.push({ pos: p, color: FIRE, intensity: f.lightI, range: f.range }); }
    req.sort((a, b) => b.intensity - a.intensity);
    this.pool.forEach((l, k) => {
      if (k < req.length) { l.position.copy(req[k].pos); l.color.copy(req[k].color); l.intensity = req[k].intensity; l.distance = req[k].range; }
      else if (l.intensity !== 0) l.intensity = 0;
    });
    // debris
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += dt;
      if (d.age > 45) { d.node.removeFromParent(); if (d.ember) d.ember.dead = true; this.debris.splice(i, 1); continue; }
      if (d.burning > 0) { d.burning -= dt; if (d.burning <= 0 && d.ember) d.ember.birthRate = 0; }
      if (d.resting) continue;
      d.vel.y -= 9.8 * dt;
      d.vel.multiplyScalar(1 - 0.15 * dt);
      const p = _t1.copy(d.node.position).addScaledVector(d.vel, dt);
      const g = ground(p) + d.size * 0.15;
      if (p.y < g) {
        p.y = g;
        if (d.vel.y < -1.5) { d.vel.y = -d.vel.y * 0.3; d.vel.x *= 0.55; d.vel.z *= 0.55; d.spin.multiplyScalar(0.5); }
        else {
          d.vel.y = 0;
          const f = Math.max(0, 1 - dt * 4); d.vel.x *= f; d.vel.z *= f;
          d.spin.multiplyScalar(Math.max(0, 1 - dt * 5));
          if (d.vel.length() < 0.2) d.resting = true;
        }
      }
      d.node.position.copy(p);
      const sl = d.spin.length();
      if (sl > 0.01) d.node.quaternion.premultiply(_q.setFromAxisAngle(_t2.copy(d.spin).divideScalar(sl), sl * dt));
    }
  }
}
const _q = new THREE.Quaternion();
const FLASH = srgb(1, 0.7, 0.35), FIRE = srgb(1, 0.55, 0.2);

function randDir(v) {
  const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
  return v.set(r * Math.cos(a), u, r * Math.sin(a));
}
function cone(d, ang) {
  // random direction within `ang` of d
  const cosA = 1 - Math.random() * (1 - Math.cos(ang));
  const sinA = Math.sqrt(1 - cosA * cosA), ph = Math.random() * Math.PI * 2;
  const t = Math.abs(d.y) < 0.9 ? _t1.set(0, 1, 0) : _t1.set(1, 0, 0);
  const u = _t2.crossVectors(d, t).normalize();
  const w = new THREE.Vector3().crossVectors(d, u);
  d.multiplyScalar(cosA).addScaledVector(u, sinA * Math.cos(ph)).addScaledVector(w, sinA * Math.sin(ph)).normalize();
}
