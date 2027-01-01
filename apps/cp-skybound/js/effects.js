// Particle effects: explosions, impacts, fires, debris, muzzle flashes and the nuclear detonation (port of Effects.swift).
import * as THREE from '../three/three.module.js';
import { Billboards, pixelCanvas } from './billboards.js';
import { smoothstep, clamp, fbm, mixf, RNG } from './util.js';
import { srgb } from './aircraft.js';

const TEX = { dot: 0, hard: 1, puff: 2, cloud: 3 };

function makeAtlas() {
  const S = 128;
  const cv = document.createElement('canvas'); cv.width = cv.height = S * 2;
  const ctx = cv.getContext('2d');
  const soft = pixelCanvas(S, S, (x, y) => {
    const dx = ((x + 0.5) / S) * 2 - 1, dy = ((y + 0.5) / S) * 2 - 1;
    const a = Math.pow(clamp(1 - Math.hypot(dx, dy), 0, 1), 1.6);
    return [1, 1, 1, a];
  });
  const hard = pixelCanvas(S, S, (x, y) => {
    const dx = ((x + 0.5) / S) * 2 - 1, dy = ((y + 0.5) / S) * 2 - 1;
    const a = Math.pow(clamp(1 - Math.hypot(dx, dy), 0, 1), 0.7);
    return [1, 1, 1, a];
  });
  const puff = pixelCanvas(S, S, (x, y) => {
    const dx = x / (S / 2) - 1, dy = y / (S / 2) - 1;
    const r = Math.hypot(dx, dy);
    const n = fbm(x * 0.06, y * 0.06, 4, 71) * 0.5;
    const a = clamp((1 - r) * 1.4 + n, 0, 1);
    return [1, 1, 1, a * a];
  });
  const cloud = pixelCanvas(S, S, (x, y) => {
    const u = x / (S / 2) - 1, v = y / (S / 2) - 1;
    const r = Math.hypot(u, v);
    const n = fbm(x * 0.052, y * 0.052, 5, 81);
    const a = clamp((1 - r) * 1.9 + n * 0.45 - 0.05, 0, 1);
    const shade = clamp(mixf(1.0, 0.6, smoothstep(-0.3, 0.9, v)) + n * 0.1, 0.45, 1);
    return [shade, shade * 0.97, shade * 0.95, smoothstep(0, 1, a) * 0.96];
  });
  ctx.drawImage(soft, 0, 0); ctx.drawImage(hard, S, 0); ctx.drawImage(puff, 0, S); ctx.drawImage(cloud, S, S);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function scorchTexture() {
  const cv = pixelCanvas(128, 128, (x, y) => {
    const dx = x / 64 - 1, dy = y / 64 - 1, r = Math.hypot(dx, dy);
    const n = fbm(x * 0.06, y * 0.06, 4, 72);
    const a = clamp(1 - smoothstep(0.35 + n * 0.3, 1.0, r), 0, 1);
    return [0.05, 0.04, 0.035, a * 0.85];
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// keyframe evaluation (values spread evenly over the particle's life)
function kf(arr, t) {
  if (!arr) return 1;
  const n = arr.length - 1;
  if (n <= 0) return arr[0];
  const f = Math.min(t * n, n - 1e-6), i = Math.floor(f), k = f - i;
  return arr[i] + (arr[i + 1] - arr[i]) * k;
}
function kfc(arr, t, out) {
  const n = arr.length - 1;
  const f = Math.min(t * n, n - 1e-6), i = Math.floor(f), k = f - i;
  const a = arr[i], b = arr[i + 1];
  out[0] = a[0] + (b[0] - a[0]) * k; out[1] = a[1] + (b[1] - a[1]) * k; out[2] = a[2] + (b[2] - a[2]) * k;
}

const DEG = Math.PI / 180;

/** CPU particle pool rendered as instanced billboards. */
class ParticlePool {
  constructor(capacity, tex, additive) {
    this.bb = new Billboards(capacity, tex, { additive, renderOrder: additive ? 12 : 11 });
    this.cap = capacity;
    this.n = 0;
    const F = (k) => new Float32Array(capacity * k);
    this.p = F(3); this.v = F(3); this.age = F(1); this.life = F(1); this.size = F(1); this.rot = F(1); this.rv = F(1);
    this.spec = new Array(capacity);
  }
  spawn(spec, x, y, z, vx, vy, vz, life, size) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.size[i] = size;
    this.rot[i] = Math.random() * 6.28; this.rv[i] = spec.spinRate ? (Math.random() - 0.5) * spec.spinRate : 0;
    this.spec[i] = spec;
  }
  update(dt) {
    let i = 0;
    const c = [0, 0, 0];
    while (i < this.n) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        const j = --this.n;
        if (i !== j) {
          for (let k = 0; k < 3; k++) { this.p[i * 3 + k] = this.p[j * 3 + k]; this.v[i * 3 + k] = this.v[j * 3 + k]; }
          this.age[i] = this.age[j]; this.life[i] = this.life[j]; this.size[i] = this.size[j]; this.rot[i] = this.rot[j]; this.rv[i] = this.rv[j];
          this.spec[i] = this.spec[j];
        }
        continue;
      }
      const s = this.spec[i];
      const o = i * 3;
      if (s.damping) { const d = Math.exp(-s.damping * dt); this.v[o] *= d; this.v[o + 1] *= d; this.v[o + 2] *= d; }
      if (s.gravity) this.v[o + 1] -= 9.81 * dt;
      if (s.accel) { this.v[o] += s.accel[0] * dt; this.v[o + 1] += s.accel[1] * dt; this.v[o + 2] += s.accel[2] * dt; }
      this.p[o] += this.v[o] * dt; this.p[o + 1] += this.v[o + 1] * dt; this.p[o + 2] += this.v[o + 2] * dt;
      this.rot[i] += this.rv[i] * dt;
      const t = this.age[i] / this.life[i];
      const sz = this.size[i] * kf(s.sizeAnim, t);
      let a = s.color[3] * kf(s.opacityAnim, t);
      if (s.colorAnim) kfc(s.colorAnim, t, c); else { c[0] = s.color[0]; c[1] = s.color[1]; c[2] = s.color[2]; }
      this.bb.set(i, this.p[o], this.p[o + 1], this.p[o + 2], sz, sz, c[0], c[1], c[2], a, this.rot[i], s.tex);
      i++;
    }
    this.bb.commit(this.n);
  }
  clear() { this.n = 0; this.bb.commit(0); }
}

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.atlas = makeAtlas();
    this.alpha = new ParticlePool(9000, this.atlas, false);
    this.add = new ParticlePool(5000, this.atlas, true);
    this.root.add(this.alpha.bb.mesh, this.add.bb.mesh);
    this.emitters = [];
    this.anims = [];
    this.suppressed = false;
    this.activeFires = 0;
    this.scorchMat = new THREE.MeshBasicMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.scorchGeo = new THREE.PlaneGeometry(1, 1);
    this.scorches = []; this.scorchNext = 0;
    // flash lights (fixed pool so the light count — and the shaders — never change)
    this.lights = [0, 1].map(() => { const l = new THREE.PointLight(0xffb060, 0, 100, 1.2); this.root.add(l); return { l, t: 0, dur: 0, i0: 0 }; });
    this.nextLight = 0;
    // debris: instanced boxes
    this.debrisCap = 360;
    const dm = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    this.debrisMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), dm, this.debrisCap);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.castShadow = true;
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.count = 0;
    this.debrisColors = [[0.18, 0.16, 0.15], [0.4, 0.38, 0.36], [0.35, 0.22, 0.12], [0.7, 0.68, 0.65]].map((c) => srgb(...c));
    this.debrisMesh.setColorAt(0, this.debrisColors[0]);
    this.root.add(this.debrisMesh);
    this.debris = [];
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._e = new THREE.Euler();
    this.camPos = new THREE.Vector3();
    this.nukes = [];
    this.mushroomBB = new Billboards(320, this.atlas, { renderOrder: 13 });
    this.root.add(this.mushroomBB.mesh);
    this.groundAt = () => 0;
  }

  // ---- emitters ----
  /**
   * spec: rate, duration (Infinity = until stopped), life, lifeVar, vel, velVar, dir, spread (deg), gravity, damping, accel,
   * size, sizeVar, sizeAnim, color [r,g,b,a] (sRGB), colorAnim, opacityAnim, tex, additive, sphere (emitter radius), box [w,h,l]
   * at: [x,y,z] or follow: () => [x,y,z]
   */
  emit(spec) {
    spec.tex = TEX[spec.tex || 'dot'];
    spec.color = spec.color || [1, 1, 1, 1];
    if (spec.color.length === 3) spec.color = [...spec.color, 1];
    const e = { spec, acc: 0, t: 0, dead: false, rate: spec.rate, at: spec.at, follow: spec.follow };
    this.emitters.push(e);
    return e;
  }

  spawnFrom(e, n, x, y, z) {
    const s = e.spec;
    const pool = s.additive ? this.add : this.alpha;
    const dir = s.dir || [0, 1, 0];
    const spread = (s.spread ?? 180) * DEG;
    for (let k = 0; k < n; k++) {
      // random direction within the cone around dir
      let vx, vy, vz;
      if (spread >= Math.PI - 1e-3) {
        const u = Math.random() * 2 - 1, th = Math.random() * 6.2832, r = Math.sqrt(1 - u * u);
        vx = r * Math.cos(th); vy = u; vz = r * Math.sin(th);
      } else {
        const cosT = 1 - Math.random() * (1 - Math.cos(spread)), sinT = Math.sqrt(1 - cosT * cosT), ph = Math.random() * 6.2832;
        // basis around dir
        const d = dir, ax = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        let ux = ax[1] * d[2] - ax[2] * d[1], uy = ax[2] * d[0] - ax[0] * d[2], uz = ax[0] * d[1] - ax[1] * d[0];
        const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
        const wx = d[1] * uz - d[2] * uy, wy = d[2] * ux - d[0] * uz, wz = d[0] * uy - d[1] * ux;
        const a = sinT * Math.cos(ph), b = sinT * Math.sin(ph);
        vx = d[0] * cosT + ux * a + wx * b; vy = d[1] * cosT + uy * a + wy * b; vz = d[2] * cosT + uz * a + wz * b;
      }
      const sp = (s.vel || 0) + (s.velVar ? (Math.random() * 2 - 1) * s.velVar : 0);
      let px = x, py = y, pz = z;
      if (s.sphere) {
        const u = Math.random() * 2 - 1, th = Math.random() * 6.2832, r = Math.sqrt(1 - u * u), rr = s.sphere * Math.cbrt(Math.random());
        px += r * Math.cos(th) * rr; py += u * rr; pz += r * Math.sin(th) * rr;
      } else if (s.box) {
        px += (Math.random() - 0.5) * s.box[0]; py += (Math.random() - 0.5) * s.box[1]; pz += (Math.random() - 0.5) * s.box[2];
      }
      const life = Math.max(0.05, s.life + (s.lifeVar ? (Math.random() * 2 - 1) * s.lifeVar : 0));
      const size = Math.max(0.02, s.size + (s.sizeVar ? (Math.random() * 2 - 1) * s.sizeVar : 0));
      const bv = s.baseVel;
      pool.spawn(s, px, py, pz, vx * sp + (bv ? bv[0] : 0), vy * sp + (bv ? bv[1] : 0), vz * sp + (bv ? bv[2] : 0), life, size);
    }
  }

  update(dt, camPos) {
    if (camPos) this.camPos.copy(camPos);
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i];
      if (e.dead) { this.emitters.splice(i, 1); continue; }
      const s = e.spec;
      const prevT = e.t, end = s.duration ?? Infinity;
      e.t += dt;
      const eff = Math.min(e.t, end) - prevT;
      if (eff <= 0) { this.emitters.splice(i, 1); continue; }
      if (e.rate <= 0) continue;
      const p = e.follow ? e.follow() : e.at;
      if (!p) { this.emitters.splice(i, 1); continue; }
      // emitters far from the camera are culled (their particles would be sub-pixel)
      if (s.cullDist && this.camPos.distanceToSquared(this._p.set(p[0], p[1], p[2])) > s.cullDist * s.cullDist) { e.acc = 0; continue; }
      e.acc += e.rate * eff;
      const n = Math.floor(e.acc);
      if (n > 0) { e.acc -= n; this.spawnFrom(e, Math.min(n, 2000), p[0], p[1], p[2]); }
    }
    this.alpha.update(dt);
    this.add.update(dt);
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      if (a.fn(k, dt, a.t) === false || k >= 1) { this.anims.splice(i, 1); if (a.done) a.done(); }
    }
    for (const L of this.lights) {
      if (L.t < L.dur) { L.t += dt; L.l.intensity = L.i0 * Math.max(0, 1 - L.t / L.dur); } else L.l.intensity = 0;
    }
    this.updateDebris(dt);
    this.updateNukes(dt);
  }

  anim(dur, fn, done) { this.anims.push({ t: 0, dur, fn, done }); }

  flashLight(p, intensity, radius, dur, color = [1, 0.7, 0.35]) {
    const L = this.lights[this.nextLight++ % this.lights.length];
    L.l.position.set(p[0], p[1], p[2]);
    L.l.color.copy(srgb(...color));
    L.l.distance = radius;
    L.i0 = intensity; L.t = 0; L.dur = dur;
    L.l.intensity = intensity;
  }

  // ---- explosions ----
  explosion(p, r, water, ground, normal = [0, 1, 0]) {
    if (this.suppressed) return;
    const s = r;
    if (water) {
      this.emit({ at: p, rate: Math.min(9000, 300 * r), duration: 0.12, life: 1.4 + s * 0.02, lifeVar: 0.6,
        vel: 8 + s * 1.3, velVar: 6 + s * 0.6, dir: [0, 1, 0], spread: 28, gravity: true, size: 0.6 + s * 0.06, sizeVar: 0.3 + s * 0.03,
        color: [1, 1, 1, 0.8], sizeAnim: [1, 3], opacityAnim: [1, 0.8, 0] });
      this.emit({ at: p, rate: 40, duration: 0.4, life: 5, vel: 2 + s * 0.1, spread: 90, dir: [0, 1, 0], size: s * 0.4, tex: 'puff',
        color: [0.95, 0.95, 0.95, 0.45], sizeAnim: [1, 3], opacityAnim: [0.7, 0] });
      return;
    }
    this.flashLight(p, Math.min(400, 9 * r), s * 8, 0.35 + r * 0.006);
    this.emit({ at: p, rate: Math.min(6000, 180 * r), duration: 0.09, life: 0.5 + s * 0.012, lifeVar: 0.35, vel: 4 + s * 1.1, velVar: 3 + s * 0.8,
      spread: 180, damping: 3, size: 0.8 + s * 0.14, sizeVar: s * 0.08, additive: true, color: [1, 0.75, 0.3, 1], sizeAnim: [0.6, 1.8, 2.4],
      colorAnim: [[1, 1, 0.8], [1, 0.6, 0.15], [0.6, 0.15, 0.02], [0, 0, 0]] });
    this.emit({ at: p, rate: Math.min(3000, 70 * r), duration: 0.1, life: 0.9 + s * 0.02, lifeVar: 0.8, vel: 12 + s * 2.2, velVar: 10 + s,
      dir: normal, spread: ground ? 75 : 180, gravity: true, size: 0.25 + s * 0.012, tex: 'hard', additive: true, color: [1, 0.8, 0.35, 1], opacityAnim: [1, 1, 0] });
    this.emit({ at: p, rate: Math.min(260, 12 * r), duration: 0.35, life: 4 + s * 0.08, lifeVar: 2, vel: 2 + s * 0.35, velVar: 1 + s * 0.2, spread: 180,
      damping: 1.2, accel: [0.8, 1.2 + s * 0.03, 0.3], size: 1.2 + s * 0.22, sizeVar: s * 0.08, tex: 'puff', color: [0.14, 0.14, 0.14, 0.8],
      sizeAnim: [0.7, 2.6], opacityAnim: [0.95, 0.55, 0] });
    if (ground) {
      this.emit({ at: p, rate: Math.min(900, 30 * r), duration: 0.1, life: 2.5 + s * 0.03, vel: 6 + s * 0.9, velVar: 2 + s * 0.2, dir: [0, 1, 0], spread: 88,
        damping: 2, size: 0.8 + s * 0.12, tex: 'puff', color: [0.55, 0.47, 0.36, 0.7], sizeAnim: [1, 3], opacityAnim: [0.8, 0] });
      this.emit({ at: p, rate: Math.min(1500, 40 * r), duration: 0.08, life: 1.6 + s * 0.02, vel: 10 + s * 1.2, velVar: 6 + s * 0.4, dir: normal, spread: 40,
        gravity: true, size: 0.25 + s * 0.01, tex: 'hard', color: [0.22, 0.17, 0.12, 1] });
      this.scorch(p, r * 0.9, normal);
    }
    if (r >= 15) this.spawnDebris(p, Math.floor(Math.min(24, r / 2)), 10 + r * 0.4, 0.4 + r * 0.02);
  }

  spawnDebris(p, count, speed, size) {
    if (this.suppressed) return;
    const rng = new RNG(Math.abs(p[0] * 13 + p[2] * 7) + count);
    for (let k = 0; k < count; k++) {
      if (this.debris.length >= this.debrisCap) this.debris.shift();
      const f = speed * rng.range(0.5, 1.2);
      const v = [rng.range(-1, 1) * f, rng.range(0.4, 1.4) * f, rng.range(-1, 1) * f];
      const d = {
        p: p.slice(), v, rot: [0, 0, 0], rv: [rng.range(-9, 9), rng.range(-9, 9), rng.range(-9, 9)],
        sc: [size * rng.range(0.5, 2), size * rng.range(0.3, 1), size * rng.range(0.5, 1.8)],
        color: this.debrisColors[rng.int(4)], age: 0, flying: true, rest: 0,
      };
      this.debris.push(d);
      if (rng.chance(0.3)) {
        this.emit({ follow: () => (d.flying ? d.p : null), rate: 30, duration: 2 * v[1] / 9.81 + 0.3, life: 1.6, size: size * 1.5, tex: 'puff',
          color: [0.2, 0.2, 0.2, 0.5], sizeAnim: [1, 3], opacityAnim: [0.7, 0] });
      }
    }
  }

  updateDebris(dt) {
    const M = this.debrisMesh;
    let n = 0;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += dt;
      if (d.flying) {
        d.v[1] -= 9.81 * dt;
        d.p[0] += d.v[0] * dt; d.p[1] += d.v[1] * dt; d.p[2] += d.v[2] * dt;
        d.rot[0] += d.rv[0] * dt; d.rot[1] += d.rv[1] * dt; d.rot[2] += d.rv[2] * dt;
        const g = this.groundAt(d.p[0], d.p[2]);
        if (d.p[1] <= g && d.v[1] < 0) { d.p[1] = g; d.flying = false; }
        if (d.age > 12) d.flying = false;
      } else d.rest += dt;
      if (d.rest > 5.5) { this.debris.splice(i, 1); continue; }
    }
    for (const d of this.debris) {
      const fade = d.rest > 4 ? Math.max(0.01, 1 - (d.rest - 4) / 1.5) : 1;
      this._e.set(d.rot[0], d.rot[1], d.rot[2]);
      this._q.setFromEuler(this._e);
      this._s.set(d.sc[0] * fade, d.sc[1] * fade, d.sc[2] * fade);
      this._p.set(d.p[0], d.p[1], d.p[2]);
      this._m.compose(this._p, this._q, this._s);
      M.setMatrixAt(n, this._m);
      M.setColorAt(n, d.color);
      n++;
    }
    M.count = n;
    M.instanceMatrix.needsUpdate = true;
    if (M.instanceColor) M.instanceColor.needsUpdate = true;
  }

  scorch(p, r, normal) {
    let m;
    if (this.scorches.length < 70) {
      m = new THREE.Mesh(this.scorchGeo, this.scorchMat);
      m.renderOrder = 3;
      this.root.add(m);
      this.scorches.push(m);
    } else m = this.scorches[this.scorchNext++ % this.scorches.length];
    m.position.set(p[0] + normal[0] * 0.4, p[1] + normal[1] * 0.4, p[2] + normal[2] * 0.4);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...normal));
    m.rotateZ(Math.random() * 6.28);
    m.scale.setScalar(r * 2);
  }

  impact(p, water, metal) {
    if (water) {
      this.emit({ at: p, rate: 400, duration: 0.05, life: 0.8, vel: 7, velVar: 3, spread: 15, dir: [0, 1, 0], gravity: true, size: 0.25, color: [1, 1, 1, 0.7], cullDist: 2500 });
      return;
    }
    this.emit({ at: p, rate: 60, duration: 0.05, life: 1.4, vel: 2.5, spread: 60, dir: [0, 1, 0], size: 0.9, tex: 'puff',
      color: metal ? [0.3, 0.3, 0.3, 0.6] : [0.5, 0.42, 0.32, 0.7], sizeAnim: [0.5, 2], opacityAnim: [0.8, 0], cullDist: 2500 });
    this.emit({ at: p, rate: metal ? 500 : 250, duration: 0.04, life: 0.35, vel: 14, velVar: 8, spread: 70, dir: [0, 1, 0], gravity: true,
      size: 0.14, tex: 'hard', additive: true, color: metal ? [1, 0.85, 0.5, 1] : [0.35, 0.28, 0.2, 1], cullDist: 2500 });
  }

  treeBurst(p, burnt) {
    if (this.suppressed) return;
    // the original varies each leaf's hue/saturation/brightness: three shades approximate that
    const base = burnt ? [0.12, 0.1, 0.08] : [0.22, 0.42, 0.12];
    for (const [k, h] of [[1, 0], [0.8, 0.04], [1.2, -0.03]]) {
      const c = [Math.min(1, base[0] * k + h), Math.min(1, base[1] * k), Math.min(1, base[2] * k - h * 0.5)];
      this.emit({ at: p, rate: 300, duration: 0.08, life: 2.5, lifeVar: 1, vel: 6, velVar: 4, spread: 180, accel: [0, -2.5, 0], damping: 1.5,
        size: 0.22, sizeVar: 0.1, tex: 'hard', color: [...c, 1], spinRate: 6, cullDist: 3000 });
    }
  }

  fire(p, size, duration) {
    if (this.suppressed || this.activeFires >= 40) return;
    this.activeFires++;
    this.anim(duration + 9, () => true, () => { this.activeFires--; });
    const s = size;
    this.emit({ at: p, rate: 30 + s * 6, duration, life: 0.9, vel: 1.5 + s * 0.2, dir: [0, 1, 0], spread: 25, sphere: s * 0.5,
      size: 0.6 + s * 0.22, sizeVar: s * 0.1, additive: true, color: [1, 0.55, 0.15, 1], sizeAnim: [1, 0.3],
      colorAnim: [[1, 0.9, 0.5], [1, 0.4, 0.05], [0.3, 0.05, 0]], cullDist: 6000 });
    this.emit({ at: p, rate: 6 + s * 1.2, duration, life: 9, vel: 3 + s * 0.3, dir: [0, 1, 0], spread: 12, accel: [1.4, 0.8, 0.5],
      size: 1.5 + s * 0.35, tex: 'puff', color: [0.12, 0.12, 0.12, 0.65], sizeAnim: [1, 5], opacityAnim: [0.8, 0.45, 0], cullDist: 9000 });
    this.emit({ at: p, rate: 8 + s, duration, life: 3, vel: 4, velVar: 2, dir: [0, 1, 0], spread: 30, accel: [0.5, 1, 0],
      size: 0.12, tex: 'hard', additive: true, color: [1, 0.6, 0.2, 1], opacityAnim: [1, 0], cullDist: 3000 });
  }

  muzzleFlash(p, dir, big, baseVel) {
    this.emit({ at: p, rate: big ? 600 : 250, duration: 0.03, life: 0.06, vel: big ? 25 : 12, spread: 15, dir, baseVel,
      size: big ? 0.5 : 0.25, tex: 'hard', additive: true, color: [1, 0.8, 0.4, 1] });
  }

  tyreSmoke(p, amount) {
    this.emit({ at: p, rate: 60 * amount, duration: 0.25, life: 2.2, vel: 1.5, spread: 80, dir: [0, 1, 0], size: 0.9, tex: 'puff',
      color: [0.9, 0.9, 0.9, 0.5], sizeAnim: [1, 4], opacityAnim: [0.7, 0] });
  }

  collapseDust(base, w, h, duration) {
    if (this.suppressed) return;
    const s = w;
    this.emit({ at: base, rate: Math.min(260, 40 + h), duration, life: 16, lifeVar: 5, box: [s, 2, s], vel: 9 + s * 0.2, velVar: 5, spread: 80,
      dir: [0, 1, 0], damping: 0.6, accel: [0.8, 0.8, 0.3], size: 8 + s * 0.35, sizeVar: s * 0.1, tex: 'puff', color: [0.66, 0.62, 0.56, 0.75],
      sizeAnim: [0.6, 2.2, 3], opacityAnim: [0, 0.9, 0.6, 0] });
  }

  dust(p, water, strength) {
    this.emit({ at: p, rate: 40 + 80 * strength, duration: 0.08, life: 2.5, vel: 6, velVar: 3, spread: 70, dir: [0, 1, 0],
      size: 2.5, sizeVar: 1, tex: 'puff', color: water ? [1, 1, 1, 0.5] : [0.62, 0.54, 0.42, 0.5], sizeAnim: [0.6, 3], opacityAnim: [0.8, 0] });
  }

  // ---- the nuclear detonation ----
  nuke(p) {
    this.flashLight(p, 60000, 30000, 4, [1, 0.92, 0.8]);
    const n = { p: p.slice(), t: 0, puffs: [], rings: [], riseY: 0 };
    // fireball
    const fbMat = new THREE.MeshBasicMaterial({ color: srgb(1, 0.85, 0.5), transparent: true, depthWrite: false, fog: false });
    const fb = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 18), fbMat);
    fb.position.set(p[0], p[1], p[2]);
    fb.scale.setScalar(10);
    fb.renderOrder = 14;
    this.root.add(fb);
    n.fb = fb; n.fbMat = fbMat;
    // churning fire inside the rising head
    this.emit({ follow: () => [p[0], p[1] + n.riseY, p[2]], rate: 70, duration: 9, life: 5, lifeVar: 2, sphere: 330, vel: 25, spread: 180,
      size: 260, sizeVar: 80, tex: 'puff', additive: true, color: [1, 0.6, 0.2, 1], sizeAnim: [0.7, 1.3],
      colorAnim: [[1, 0.9, 0.6], [1, 0.45, 0.1], [0.5, 0.12, 0.03], [0, 0, 0]] });
    // embers
    this.emit({ at: p, rate: 2500, duration: 0.5, life: 6, lifeVar: 3, vel: 260, velVar: 140, spread: 180, gravity: true, damping: 0.4,
      size: 4, tex: 'hard', additive: true, color: [1, 0.65, 0.2, 1], opacityAnim: [1, 1, 0] });
    const rng = new RNG(Date.now() & 0xffffff);
    for (let k = 0; k < 34; k++) {
      const a = (k / 34) * 6.28 + rng.range(-0.1, 0.1);
      const ring = k < 26;
      const r = ring ? rng.range(300, 470) : rng.range(0, 250);
      const y = ring ? rng.range(-120, 110) : rng.range(120, 260);
      n.puffs.push({ kind: 0, o: [Math.cos(a) * r, y, Math.sin(a) * r], size: rng.range(480, 700), rot: rng.range(0, 6.28) });
    }
    for (let k = 0; k < 22; k++) n.puffs.push({ kind: 1, f: k / 22, o: [rng.range(-70, 70), 0, rng.range(-70, 70)], size: rng.range(300, 430), rot: rng.range(0, 6.28) });
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * 6.28;
      n.puffs.push({ kind: 2, a, out: rng.range(1800, 2600), size: rng.range(260, 380), rot: rng.range(0, 6.28) });
    }
    // shockwave ring along the ground + condensation ring aloft
    for (const [y, col, dur, maxR] of [[8, [0.9, 0.85, 0.8], 7, 3400], [700, [1, 1, 1], 5, 2200]]) {
      const m = new THREE.MeshBasicMaterial({ color: srgb(...col), transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 8, 96), m);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(p[0], p[1] + y, p[2]);
      this.root.add(ring);
      n.rings.push({ ring, m, y, dur, maxR });
    }
    this.nukes.push(n);
  }

  updateNukes(dt) {
    const BB = this.mushroomBB;
    let count = 0;
    for (let i = this.nukes.length - 1; i >= 0; i--) {
      const n = this.nukes[i];
      n.t += dt;
      const t = n.t, p = n.p;
      // fireball
      if (n.fb) {
        const sc = t < 1.4 ? 10 + (520 - 10) * (t / 1.4) : Math.min(600, 520 + (80 * (t - 1.4)) / 4);
        n.fb.scale.setScalar(sc);
        const k = Math.min(1, t / 6);
        const c = [1 + (0.6 - 1) * Math.min(1, k * 1.6), 0.9 + (0.12 - 0.9) * Math.min(1, k * 1.6), 0.6 + (0.03 - 0.6) * Math.min(1, k * 1.6)];
        const inten = 6 * (1 - k) + 0.6;
        n.fbMat.color.copy(srgb(Math.min(1, c[0] * inten / 2), Math.min(1, c[1] * inten / 2), Math.min(1, c[2] * inten / 2)));
        n.fbMat.opacity = t < 1.8 ? 1 : Math.max(0, 1 - (t - 1.8) / 4.5);
        n.fb.position.set(p[0], p[1] + n.riseY, p[2]);
        if (t > 6.5) { this.root.remove(n.fb); n.fb.geometry.dispose(); n.fbMat.dispose(); n.fb = null; }
      }
      // the head climbs 2800 m over 28 s (ease out) after 1.2 s
      const ct = clamp((t - 1.2) / 28, 0, 1);
      n.riseY = 2800 * (1 - (1 - ct) * (1 - ct));
      // rings
      for (let r = n.rings.length - 1; r >= 0; r--) {
        const R = n.rings[r];
        const k = Math.min(1, t / R.dur);
        const rr = 20 + (R.maxR - 20) * (1 - Math.pow(1 - k, 2));
        R.ring.scale.set(rr, rr, (rr * (R.y > 100 ? 0.08 : 0.9)) / 40 + 5);
        R.m.opacity = 0.7 * (k < 0.4 ? 1 : Math.max(0, 1 - (k - 0.4) / 0.6));
        if (k >= 1) { this.root.remove(R.ring); R.ring.geometry.dispose(); R.m.dispose(); n.rings.splice(r, 1); }
      }
      // mushroom colours: incandescent orange → dusty brown → ash grey
      const k = Math.min(1, t / 40);
      const capC = k < 0.15 ? lerp3([1, 0.75, 0.45], [0.85, 0.45, 0.28], k / 0.15) : lerp3([0.85, 0.45, 0.28], [0.5, 0.46, 0.44], Math.min(1, (k - 0.15) / 0.5));
      const capI = k < 0.1 ? 2.2 - k * 12 : 1;
      const stemC = lerp3([0.8, 0.55, 0.4], [0.55, 0.5, 0.46], Math.min(1, k * 2));
      const surgeC = [0.7, 0.62, 0.52];
      const fadeAll = t > 50 ? Math.max(0, 1 - (t - 50) / 22) : 1;
      const capScale = 0.35 + (1.45 - 0.35) * (1 - Math.pow(1 - Math.min(1, t / 26), 2));
      const top = n.riseY;
      for (const pf of n.puffs) {
        if (count >= BB.capacity) break;
        let x, y, z, s = pf.size, c, a = 0.96 * fadeAll;
        if (pf.kind === 0) {
          x = p[0] + pf.o[0] * capScale; y = p[1] + top + pf.o[1] * capScale; z = p[2] + pf.o[2] * capScale; s *= capScale;
          c = [Math.min(1, capC[0] * capI), Math.min(1, capC[1] * capI), Math.min(1, capC[2] * capI)];
        } else if (pf.kind === 1) {
          x = p[0] + pf.o[0] * (1 - pf.f * 0.5); y = p[1] + top * pf.f * 0.92; z = p[2] + pf.o[2] * (1 - pf.f * 0.5);
          c = stemC;
        } else {
          const kk = Math.min(1, t / 14), e = 1 - (1 - kk) * (1 - kk);
          x = p[0] + Math.cos(pf.a) * (120 + pf.out * e); y = p[1] + 60 + 80 * e; z = p[2] + Math.sin(pf.a) * (120 + pf.out * e);
          s *= 1 + 0.8 * kk;
          a *= t < 14 ? 1 : Math.max(0, 1 - (t - 14) / 12);
          c = surgeC;
          if (a <= 0.004) continue;
        }
        BB.set(count++, x, y, z, s, s, c[0], c[1], c[2], a, pf.rot, 3);
      }
      if (t > 75) {
        for (const R of n.rings) { this.root.remove(R.ring); }
        this.nukes.splice(i, 1);
      }
    }
    BB.commit(count);
  }

  clear() {
    this.emitters.length = 0;
    this.alpha.clear(); this.add.clear();
    this.debris.length = 0;
    this.updateDebris(0);
    for (const n of this.nukes) { if (n.fb) this.root.remove(n.fb); for (const R of n.rings) this.root.remove(R.ring); }
    this.nukes.length = 0;
    this.mushroomBB.commit(0);
    for (const m of this.scorches) this.root.remove(m);
    this.scorches.length = 0;
    this.anims.length = 0;
    this.activeFires = 0;
  }
}

function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
