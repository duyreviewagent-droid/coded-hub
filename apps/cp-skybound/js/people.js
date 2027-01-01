// Pedestrians wandering towns and airports (they panic and run from explosions) and cars on the city streets (port of People.swift).
// Everything is instanced: a few draw calls for hundreds of figures.
import * as THREE from '../three/three.module.js';
import { RNG, clamp } from './util.js';
import { KIND } from './targets.js';
import { srgb } from './aircraft.js';

/** SCNBox with chamferRadius: a box whose edges and corners are rounded with radius r. */
export function roundedBox(w, h, d, r = 0, k = 2) {
  r = Math.min(r, w / 2, h / 2, d / 2);
  if (r <= 1e-4) return new THREE.BoxGeometry(w, h, d);
  const n = k * 2 + 1;
  const g = new THREE.BoxGeometry(2 * r, 2 * r, 2 * r, n, n, n);
  const P = g.attributes.position, N = g.attributes.normal;
  const half = [w / 2 - r, h / 2 - r, d / 2 - r], inner = r / n;
  const c = [0, 0, 0], sg = [0, 0, 0];
  for (let i = 0; i < P.count; i++) {
    const v = [P.getX(i), P.getY(i), P.getZ(i)];
    for (let a = 0; a < 3; a++) {
      sg[a] = v[a] >= 0 ? 1 : -1;
      c[a] = sg[a] * Math.max(0, Math.abs(v[a]) - inner) * n / (n - 1);   // middle strip → flat face
    }
    const l = Math.hypot(c[0], c[1], c[2]) || 1;
    const nx = c[0] / l, ny = c[1] / l, nz = c[2] / l;
    P.setXYZ(i, nx * r + sg[0] * half[0], ny * r + sg[1] * half[1], nz * r + sg[2] * half[2]);
    N.setXYZ(i, nx, ny, nz);
  }
  return g;
}

/** Per-instance fade (SceneKit node.opacity) as a screen-door dither, so instanced figures need no sorting. */
function fadeable(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aFade;\nvarying float vFade;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
    sh.fragmentShader = 'varying float vFade;\n' + sh.fragmentShader.replace('void main() {',
      'void main() {\n  if (vFade < 0.999 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > vFade) discard;');
  };
  mat.customProgramCacheKey = () => 'fadeable';
  return mat;
}

export class People {
  constructor(terrain, world, targets, effects) {
    this.root = new THREE.Group();
    this.terrain = terrain; this.targets = targets; this.effects = effects;
    this.areas = world.walkAreas;
    this.roads = world.roads;
    this.rng = new RNG(1234);
    this.now = 0;
    this.people = [];
    this.cars = [];
    this._m = new THREE.Matrix4(); this._m2 = new THREE.Matrix4(); this._m3 = new THREE.Matrix4();
    this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
    this.buildPeople();
    this.buildCars();
  }

  randomSpot(area) {
    const [c, r] = this.areas[area];
    for (let k = 0; k < 30; k++) {
      const a = this.rng.range(0, 6.28), d = Math.sqrt(this.rng.float()) * r;
      const p = [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d];
      if (this.terrain.height(p[0], p[1]) > 1) return p;
    }
    return c.slice();
  }

  inst(geo, mat, n) {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = true;
    m.frustumCulled = false;
    m.setColorAt(0, new THREE.Color(1, 1, 1));
    m.fade = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n)).fill(1), 1);
    m.fade.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFade', m.fade);
    m.count = 0;
    this.root.add(m);
    return m;
  }

  buildPeople() {
    const shirts = [[0.85, 0.2, 0.2], [0.2, 0.4, 0.8], [0.95, 0.85, 0.3], [0.2, 0.6, 0.35], [0.95, 0.95, 0.95], [0.6, 0.3, 0.7], [1, 0.55, 0.2]].map((c) => srgb(...c));
    const pants = [[0.15, 0.2, 0.35], [0.25, 0.22, 0.2], [0.1, 0.1, 0.1], [0.55, 0.5, 0.4]].map((c) => srgb(...c));
    const skins = [[0.95, 0.8, 0.68], [0.78, 0.58, 0.42], [0.55, 0.38, 0.26], [0.36, 0.24, 0.16]].map((c) => srgb(...c));
    this.areas.forEach((a, ai) => {
      const count = a[1] > 1000 ? 170 : a[1] > 400 ? 70 : 14;
      for (let k = 0; k < count; k++) {
        this.people.push({
          shirt: shirts[this.rng.int(shirts.length)], pant: pants[this.rng.int(pants.length)], skin: skins[this.rng.int(skins.length)],
          pos: this.randomSpot(ai), target: this.randomSpot(ai), phase: this.rng.range(0, 6), area: ai,
          fleeFrom: null, fleeUntil: 0, downAt: null, hdg: 0, sw: 0, armK: 0.8, armUp: 0,
        });
      }
    });
    const N = this.people.length;
    const cloth = fadeable(new THREE.MeshStandardMaterial({ roughness: 0.8 }));
    const skin = fadeable(new THREE.MeshStandardMaterial({ roughness: 0.6 }));
    const leg = roundedBox(0.16, 0.86, 0.16, 0.16 * 0.3, 1); leg.translate(0, -0.43, 0);
    const arm = roundedBox(0.11, 0.62, 0.11, 0.11 * 0.3, 1); arm.translate(0, -0.31, 0);
    this.torsoM = this.inst(roundedBox(0.46, 0.62, 0.26, 0.08), cloth, N);
    this.headM = this.inst(new THREE.SphereGeometry(0.13, 10, 8), skin, N);
    this.legM = this.inst(leg, cloth, N * 2);
    this.armM = this.inst(arm, cloth, N * 2);
  }

  /** Everyone near a blast runs; those caught in it are knocked flat (cartoon style) and later walk back in. */
  scare(c, radius, knock) {
    for (const p of this.people) {
      const d = Math.hypot(p.pos[0] - c[0], p.pos[1] - c[2]);
      if (d < knock && p.downAt === null) p.downAt = this.now;
      else if (d < radius) { p.fleeFrom = [c[0], c[2]]; p.fleeUntil = this.now + 8 + Math.random() * 6; }
    }
  }

  buildCars() {
    if (!this.roads.length) return;
    const paints = [[0.8, 0.1, 0.1], [0.1, 0.25, 0.7], [0.9, 0.9, 0.9], [0.1, 0.1, 0.1], [0.95, 0.75, 0.1], [0.5, 0.5, 0.52]].map((c) => srgb(...c));
    const N = 70;
    const paintMat = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.4 });
    this.bodyM = this.inst(roundedBox(1.8, 0.8, 4.4, 0.2), paintMat, N);
    this.busM = this.inst(roundedBox(2.5, 2.6, 11, 0.2), paintMat, N);
    this.cabinM = this.inst(roundedBox(1.6, 0.6, 2.2, 0.2), new THREE.MeshStandardMaterial({ color: srgb(0.1, 0.14, 0.18), roughness: 0.1, metalness: 0.8 }), N);
    const wg = new THREE.CylinderGeometry(0.35, 0.35, 0.25, 12); wg.rotateZ(Math.PI / 2);
    this.wheelM = this.inst(wg, new THREE.MeshStandardMaterial({ color: srgb(0.05, 0.05, 0.05), roughness: 0.9 }), N * 4);
    const fx = this.effects;
    for (let i = 0; i < N; i++) {
      const paint = paints[this.rng.int(paints.length)];
      const taxi = this.rng.chance(0.15), bus = this.rng.chance(0.08);
      const car = { paint: taxi ? srgb(1, 0.8, 0.05) : paint, bus, road: this.rng.int(this.roads.length), t: this.rng.float(), dir: this.rng.chance(0.5) ? 1 : -1, speed: this.rng.range(9, 15), deadUntil: null, visible: true };
      car.target = this.targets.add([0, 0, 0], { h: bus ? [1.3, 1.5, 5.6] : [0.95, 0.85, 2.3] }, {
        health: 35, kind: KIND.vehicle, dynamic: true, onDestroy: (p) => { car.visible = false; fx.explosion(p, 12, false, true); fx.fire(p, 3, 25); },
      });
      this.cars.push(car);
    }
  }

  update(dt, time, camera) {
    this.now = time;
    const T = this.terrain;
    const camHigh = camera[1] - Math.max(T.height(camera[0], camera[2]), 0);
    const m = this._m, mb = this._m2, ml = this._m3, q = this._q, e = this._e, v = this._v, s = this._s;
    let n = 0, nl = 0;
    const show = camHigh < 1200;
    for (const p of this.people) {
      const dist = Math.hypot(p.pos[0] - camera[0], p.pos[1] - camera[2]);
      const visible = show && dist < 1500;
      let tilt = 0, fade = 1;
      if (p.downAt !== null) {
        const t = time - p.downAt;
        tilt = -Math.min(t * 6, Math.PI / 2);
        fade = Math.max(0, 1 - Math.max(0, t - 4) / 2);
        if (t > 45) {
          p.downAt = null;
          p.pos = this.randomSpot(p.area); p.target = this.randomSpot(p.area);
          tilt = 0; fade = 1;
        }
      } else {
        let speed = 1.3, goal = p.target;
        if (p.fleeFrom && time < p.fleeUntil) {
          let ax = p.pos[0] - p.fleeFrom[0], az = p.pos[1] - p.fleeFrom[1];
          const l = Math.hypot(ax, az);
          if (l > 0.1) { ax /= l; az /= l; } else { ax = 1; az = 0; }
          goal = [p.pos[0] + ax * 30, p.pos[1] + az * 30];
          speed = 5.5;
        } else {
          p.fleeFrom = null;
          if (Math.hypot(p.pos[0] - p.target[0], p.pos[1] - p.target[1]) < 2) p.target = this.randomSpot(p.area);
        }
        const dx = goal[0] - p.pos[0], dz = goal[1] - p.pos[1], dl = Math.hypot(dx, dz);
        if (dl > 0.1) {
          const sx = (dx / dl) * speed * dt, sz = (dz / dl) * speed * dt;
          const nx = p.pos[0] + sx, nz = p.pos[1] + sz;
          if (T.height(nx, nz) > 0.5) { p.pos[0] = nx; p.pos[1] = nz; } else p.target = this.randomSpot(p.area);
          if (visible) {
            p.phase += dt * speed * 4.2;
            p.sw = Math.sin(p.phase) * Math.min(speed / 1.3, 1.6) * 0.5;
            p.armK = speed > 2 ? 1.6 : 0.8;
            p.armUp = speed > 2 ? -2.2 : 0;
            p.hdg = Math.atan2(sx, sz);
          }
        }
      }
      if (!visible || fade <= 0.01) continue;
      const h = Math.max(T.height(p.pos[0], p.pos[1]), 0) + (T.cityWeight(p.pos[0], p.pos[1]) > 0.6 ? 0.3 : 0);
      // node: position + heading; body: knock-down tilt; fade = node opacity (dithered)
      e.set(tilt, p.hdg, 0, 'YXZ');
      q.setFromEuler(e);
      v.set(p.pos[0], h, p.pos[1]);
      s.set(1, 1, 1);
      mb.compose(v, q, s);
      const part = (M, idx, x, y, z, rx, color) => {
        ml.makeRotationX(rx);
        ml.setPosition(x, y, z);
        m.multiplyMatrices(mb, ml);
        M.setMatrixAt(idx, m);
        M.setColorAt(idx, color);
        M.fade.setX(idx, fade);
      };
      part(this.torsoM, n, 0, 1.17, 0, 0, p.shirt);
      part(this.headM, n, 0, 1.64, 0, 0, p.skin);
      const sw = p.downAt !== null ? 0 : p.sw, armUp = p.downAt !== null ? 0 : p.armUp;
      part(this.legM, nl, -0.12, 0.86, 0, sw, p.pant);
      part(this.legM, nl + 1, 0.12, 0.86, 0, -sw, p.pant);
      part(this.armM, nl, -0.3, 1.45, 0, -sw * p.armK + armUp, p.shirt);
      part(this.armM, nl + 1, 0.3, 1.45, 0, sw * p.armK + armUp, p.shirt);
      n++; nl += 2;
    }
    for (const M of [this.torsoM, this.headM]) { M.count = n; M.instanceMatrix.needsUpdate = true; M.fade.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true; }
    for (const M of [this.legM, this.armM]) { M.count = nl; M.instanceMatrix.needsUpdate = true; M.fade.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true; }

    if (!this.cars.length) return;
    let nb = 0, nbus = 0, nc = 0, nw = 0;
    for (const c of this.cars) {
      if (!this.targets.isAlive(c.target)) {
        if (c.deadUntil === null) c.deadUntil = time + 40;
        if (time > c.deadUntil) {
          c.deadUntil = null;
          c.road = this.rng.int(this.roads.length);
          c.t = this.rng.float();
          this.targets.revive(c.target);
          c.visible = true;
        }
        continue;
      }
      const [a, b] = this.roads[c.road];
      const len = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), 1);
      c.t += (c.dir * c.speed * dt) / len;
      if (c.t > 1 || c.t < 0) {
        c.dir = -c.dir;
        c.t = clamp(c.t, 0, 1);
        if (this.rng.chance(0.5)) { c.road = this.rng.int(this.roads.length); c.t = this.rng.float(); }
      }
      const dx = ((b[0] - a[0]) / len) * c.dir, dz = ((b[1] - a[1]) / len) * c.dir;
      const px = a[0] + (b[0] - a[0]) * c.t - dz * 4.5, pz = a[1] + (b[1] - a[1]) * c.t + dx * 4.5;
      const h = Math.max(T.height(px, pz), 3) + 0.35;
      const yaw = Math.atan2(-dx, -dz);
      this.targets.move(c.target, [px, h + 0.85, pz], yaw);
      if (Math.hypot(px - camera[0], pz - camera[2]) > 3500) continue;
      e.set(0, yaw, 0);
      q.setFromEuler(e);
      v.set(px, h, pz); s.set(1, 1, 1);
      mb.compose(v, q, s);
      // body
      ml.makeTranslation(0, c.bus ? 1.6 : 0.75, 0);
      m.multiplyMatrices(mb, ml);
      if (c.bus) { this.busM.setMatrixAt(nbus, m); this.busM.setColorAt(nbus, c.paint); nbus++; }
      else { this.bodyM.setMatrixAt(nb, m); this.bodyM.setColorAt(nb, c.paint); nb++; }
      if (!c.bus) { ml.makeTranslation(0, 1.4, 0.2); m.multiplyMatrices(mb, ml); this.cabinM.setMatrixAt(nc++, m); }
      for (const [x, z] of [[-0.9, -1.4], [0.9, -1.4], [-0.9, 1.4], [0.9, 1.4]]) {
        ml.makeTranslation(x * (c.bus ? 1.3 : 1), 0.35, z * (c.bus ? 3 : 1));
        m.multiplyMatrices(mb, ml);
        this.wheelM.setMatrixAt(nw++, m);
      }
    }
    this.bodyM.count = nb; this.busM.count = nbus; this.cabinM.count = nc; this.wheelM.count = nw;
    for (const M of [this.bodyM, this.busM, this.cabinM, this.wheelM]) M.instanceMatrix.needsUpdate = true;
    for (const M of [this.bodyM, this.busM]) if (M.instanceColor) M.instanceColor.needsUpdate = true;
  }
}
