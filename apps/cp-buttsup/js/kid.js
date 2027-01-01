// A cartoon ten-year-old built from primitives, animated procedurally (Kid.swift).
// Local forward is +z; the butt faces local -z.
import * as THREE from '../three/three.module.js';
import { W, mixf, clampf } from './util.js';
import { pbr, srgb, darker } from './world.js';

const geoCache = new Map();
function cached(key, make) { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); }

const _v = new THREE.Vector3();

export class Kid {
  static legLen = 0.64;

  constructor(idx, look) {
    this.idx = idx;
    this.look = look;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.pelvis = new THREE.Group();
    this.spine = new THREE.Group();
    this.neck = new THREE.Group();
    this.shL = new THREE.Group(); this.shR = new THREE.Group(); this.elL = new THREE.Group(); this.elR = new THREE.Group();
    this.hipL = new THREE.Group(); this.hipR = new THREE.Group(); this.knL = new THREE.Group(); this.knR = new THREE.Group();
    this.handR = new THREE.Group();
    this.buttMark = new THREE.Group();
    this.hotButt = pbr(look.shorts, 0.8);
    this.hotButt.emissive = srgb(1, 0.15, 0.1);
    this.hotButt.emissiveIntensity = 0;

    this.pos = new THREE.Vector2(0, 8);
    this.vel = new THREE.Vector2();
    this.yaw = Math.PI;
    this.target = null;
    this.face = null;
    this.speed = 5.2;
    this.pose = 'idle';
    this.poseT = 0;
    this.reachAt = new THREE.Vector3(0, 1.2, 0);
    this.runPhase = 0;
    this.hopY = 0; this.hopV = 0;
    this.jolt = 0; this.sting = 0;
    this.lastStepSide = 0;
    this.onStep = null;
    this.cur = Kid.angles();
    this.build();
    this.root.scale.setScalar(look.scale);
  }

  static angles() {
    return { spineX: 0, spineZ: 0, neckX: 0, pelvisX: 0, shLX: 0, shLZ: 0.12, shRX: 0, shRZ: -0.12, elL: -0.2, elR: -0.2,
      hipLX: 0, hipRX: 0, hipLZ: 0, hipRZ: 0, knL: 0, knR: 0, drop: 0 };
  }

  mesh(geo, m, parent, p = [0, 0, 0], s = null) {
    const n = new THREE.Mesh(geo, m);
    n.position.set(p[0], p[1], p[2]);
    if (s) n.scale.set(s[0], s[1], s[2]);
    n.castShadow = true;
    n.receiveShadow = true;
    parent.add(n);
    return n;
  }
  capsule(r, len, m, parent, down = true, offset = [0, 0, 0]) {
    const g = cached(`cap${r.toFixed(4)}_${len}`, () => new THREE.CapsuleGeometry(r, len, 4, 12));
    return this.mesh(g, m, parent, [offset[0], offset[1] + (down ? -len / 2 : len / 2), offset[2]]);
  }
  sphere(r, m, p, parent, s = null) {
    const g = cached(`sph${r.toFixed(4)}`, () => new THREE.SphereGeometry(r, r > 0.08 ? 18 : 10, r > 0.08 ? 14 : 8));
    return this.mesh(g, m, parent, p, s);
  }

  build() {
    const L = this.look, g = L.girth;
    const shirt = pbr(L.shirt, 0.85), skin = pbr(L.skin, 0.55), hair = pbr(L.hair, 0.7);
    const shorts = this.hotButt, shoe = pbr(L.shoes, 0.6), sock = pbr(srgb(0.95, 0.95, 0.95), 0.9);
    this.root.add(this.body);
    this.pelvis.position.set(0, Kid.legLen + 0.04, 0);
    this.body.add(this.pelvis);

    // shorts and the all-important butt
    const sh = this.mesh(cached(`shorts${g}`, () => new THREE.CylinderGeometry(0.15 * g, 0.15 * g, 0.2, 18)), shorts, this.pelvis, [0, -0.02, 0], [1, 1, 0.8]);
    void sh;
    for (const s of [-1, 1]) this.sphere(0.095 * g, shorts, [0.068 * s * g, -0.06, -0.07 * g], this.pelvis);
    this.buttMark.position.set(0, -0.06, -0.14 * g);
    this.pelvis.add(this.buttMark);

    // legs
    for (const [hip, knee, s] of [[this.hipL, this.knL, 1], [this.hipR, this.knR, -1]]) {
      hip.position.set(0.075 * s * g, -0.07, 0);
      this.pelvis.add(hip);
      this.capsule(0.058 * g, 0.26, skin, hip);
      const legShort = this.capsule(0.07 * g, 0.08, shorts, hip);
      legShort.position.set(0, -0.05, 0);
      knee.position.set(0, -0.31, 0);
      hip.add(knee);
      this.capsule(0.05 * g, 0.24, skin, knee);
      const so = this.capsule(0.052 * g, 0.06, sock, knee);
      so.position.set(0, -0.24, 0);
      this.mesh(cached(`shoe${g}`, () => new THREE.BoxGeometry(0.1 * g, 0.07, 0.22)), shoe, knee, [0, -0.3, 0.04]);
    }

    // spine: torso, neck, head, arms
    this.spine.position.set(0, 0.04, 0);
    this.pelvis.add(this.spine);
    const torso = this.capsule(0.15 * g, 0.22, shirt, this.spine, false, [0, 0.04, 0]);
    torso.scale.set(1, 1, 0.78);
    this.neck.position.set(0, 0.44, 0);
    this.spine.add(this.neck);
    this.capsule(0.045, 0.04, skin, this.neck, false);
    const head = this.sphere(0.125, skin, [0, 0.15, 0.01], this.neck, [1, 1.05, 1]);
    this.head = head;
    const white = pbr(srgb(0.98, 0.98, 0.98), 0.3), black = pbr(srgb(0.04, 0.04, 0.04), 0.2);
    for (const s of [-1, 1]) {
      const eye = this.sphere(0.027, white, [0.045 * s, 0.015, 0.105], head);
      this.sphere(0.015, black, [0, 0, 0.018], eye);
      this.sphere(0.03, skin, [0.123 * s, 0, 0], head, [0.5, 1, 0.8]);
      this.mesh(cached('brow', () => new THREE.BoxGeometry(0.04, 0.01, 0.01)), hair, head, [0.045 * s, 0.055, 0.112]);
    }
    this.sphere(0.02, skin, [0, -0.015, 0.125], head);
    const mouth = this.mesh(cached('mouth', () => new THREE.CapsuleGeometry(0.009, 0.032, 2, 6)), pbr(srgb(0.45, 0.12, 0.12), 0.5), head, [0, -0.06, 0.108]);
    mouth.rotation.z = Math.PI / 2;
    switch (L.hairStyle) {
      case 1: // ponytail
        this.sphere(0.133, hair, [0, 0.03, -0.018], head, [1, 0.92, 1]);
        this.sphere(0.06, hair, [0, 0.02, -0.15], head, [0.9, 1.4, 0.9]);
        this.sphere(0.05, hair, [0, -0.07, -0.16], head, [0.8, 1.5, 0.8]);
        break;
      case 2: { // spiky
        this.sphere(0.131, hair, [0, 0.035, -0.02], head, [1, 0.85, 1]);
        const cone = cached('spike', () => new THREE.ConeGeometry(0.035, 0.09, 8));
        for (let i = 0; i < 7; i++) {
          const a = i / 7 * 2 * Math.PI;
          const c = this.mesh(cone, hair, head, [0.07 * Math.cos(a), 0.12, 0.07 * Math.sin(a) - 0.02]);
          c.rotation.set(0.5 * Math.sin(a), 0, -0.5 * Math.cos(a));
        }
        break;
      }
      case 3: { // backwards cap
        this.sphere(0.13, hair, [0, 0.02, -0.02], head, [1, 0.9, 1]);
        const capM = pbr(darker(L.shirt, 0.4), 0.7);
        this.sphere(0.134, capM, [0, 0.05, 0], head, [1, 0.72, 1]);
        this.mesh(cached('brim', () => new THREE.CylinderGeometry(0.09, 0.09, 0.012, 16)), capM, head, [0, 0.07, -0.14], [1, 1, 0.75]);
        break;
      }
      default: // messy mop
        this.sphere(0.134, hair, [0, 0.035, -0.015], head, [1.02, 0.9, 1]);
        for (let i = 0; i < 5; i++) this.sphere(0.045, hair, [(i - 2) * 0.04, 0.1, 0.07 - Math.abs(i - 2) * 0.01], head);
    }
    for (const [shN, el, s] of [[this.shL, this.elL, 1], [this.shR, this.elR, -1]]) {
      shN.position.set(0.19 * s * g, 0.38, 0);
      this.spine.add(shN);
      this.sphere(0.062 * g, shirt, [0, 0, 0], shN);
      const sleeve = this.capsule(0.056 * g, 0.08, shirt, shN);
      sleeve.position.set(0, -0.06, 0);
      this.capsule(0.042, 0.2, skin, shN);
      el.position.set(0, -0.24, 0);
      shN.add(el);
      this.capsule(0.038, 0.18, skin, el);
      this.sphere(0.046, skin, [0, -0.23, 0], el);
    }
    this.handR.position.set(0, -0.25, 0.04);
    this.elR.add(this.handR);
  }

  /** World positions (valid after update()). */
  get buttWorld() { return this.buttMark.getWorldPosition(new THREE.Vector3()); }
  get handWorld() { return this.handR.getWorldPosition(new THREE.Vector3()); }
  get headWorld() { return this.neck.getWorldPosition(new THREE.Vector3()).add(_v.set(0, 0.3 * this.look.scale, 0)); }
  get chestWorld() { return new THREE.Vector3(this.pos.x, 1.0 * this.look.scale, this.pos.y); }

  setPose(p) { if (this.pose !== p) { this.pose = p; this.poseT = 0; } }
  smack() { this.jolt = 1; this.sting = 1; this.hopV = 2.2; }

  /** Moves toward `target` and turns toward `face` (or the direction of travel). */
  update(dt) {
    this.poseT += dt;
    let dx = 0, dz = 0;
    if (this.target) {
      const tx = this.target.x - this.pos.x, tz = this.target.y - this.pos.y;
      const dist = Math.hypot(tx, tz);
      if (dist > 0.05) { const s = Math.min(this.speed, dist * 5); dx = tx / dist * s; dz = tz / dist * s; }
      else this.target = null;
    }
    const k = Math.min(1, dt * 10);
    this.vel.x += (dx - this.vel.x) * k; this.vel.y += (dz - this.vel.y) * k;
    this.pos.x += this.vel.x * dt; this.pos.y += this.vel.y * dt;
    this.pos.x = clampf(this.pos.x, -W.fenceX + 0.4, W.fenceX - 0.4);
    this.pos.y = clampf(this.pos.y, 0.3, W.fenceZ - 0.4);
    const sp = this.vel.length();
    let want = this.yaw;
    if (this.face) {
      const fx = this.face.x - this.pos.x, fz = this.face.y - this.pos.y;
      if (Math.hypot(fx, fz) > 0.05) want = Math.atan2(fx, fz);
    } else if (sp > 0.4) want = Math.atan2(this.vel.x, this.vel.y);
    let dy = want - this.yaw;
    while (dy > Math.PI) dy -= 2 * Math.PI;
    while (dy < -Math.PI) dy += 2 * Math.PI;
    this.yaw += dy * Math.min(1, dt * 9);

    this.hopV -= 9.8 * dt;
    this.hopY = Math.max(0, this.hopY + this.hopV * dt);
    if (this.hopY <= 0 && this.hopV < 0) this.hopV = 0;
    this.jolt = Math.max(0, this.jolt - dt * 3);
    this.sting = Math.max(0, this.sting - dt * 0.35);

    this.root.position.set(this.pos.x, 0, this.pos.y);
    this.root.rotation.set(0, this.yaw, 0);
    this.animate(dt, sp);
    this.root.updateMatrixWorld(true);
  }

  animate(dt, sp) {
    const a = Kid.angles();
    const t = this.poseT;
    const moving = sp > 0.35 && this.pose !== 'bent';
    const breathe = Math.sin(t * 2.4 + this.idx) * 0.02;
    switch (this.pose) {
      case 'idle':
        a.spineX = 0.04 + breathe; a.shLZ = 0.15; a.shRZ = -0.15; a.elL = -0.25; a.elR = -0.25; break;
      case 'ready':
        a.spineX = 0.3; a.drop = 0.07; a.hipLX = -0.35; a.hipRX = -0.35; a.knL = 0.6; a.knR = 0.6;
        a.shLX = -0.7; a.shRX = -0.7; a.shLZ = 0.25; a.shRZ = -0.25; a.elL = -0.6; a.elR = -0.6; a.neckX = -0.25; break;
      case 'reach': {
        const local = this.toLocal(this.reachAt);
        const pitch = -Math.atan2(local.y - 1.1, Math.max(0.1, local.z)) - Math.PI / 2;
        a.shLX = clampf(pitch, -3.0, -0.4); a.shRX = a.shLX;
        a.shLZ = 0.15; a.shRZ = -0.15; a.elL = -0.15; a.elR = -0.15;
        a.spineX = local.y < 0.8 ? 0.5 : 0.1;
        a.drop = local.y < 0.8 ? 0.12 : 0;
        a.knL = a.drop * 5; a.knR = a.drop * 5; a.hipLX = -a.drop * 3; a.hipRX = -a.drop * 3;
        break;
      }
      case 'hold':
        a.spineX = 0.05; a.shRX = -0.6; a.elR = -1.5; a.shRZ = -0.25; a.shLX = -0.3; a.shLZ = 0.2; a.elL = -0.5; break;
      case 'windup': {
        const u = Math.min(1, t / 0.3);
        a.spineX = -0.1 * u; a.spineZ = 0.15 * u;
        a.shRX = mixf(-0.6, -3.5, u); a.elR = mixf(-1.5, -1.9, u); a.shRZ = -0.3;
        a.shLX = mixf(-0.3, -1.4, u); a.shLZ = 0.3; a.elL = -0.3;
        a.hipLX = -0.35 * u; a.hipRX = 0.25 * u; a.knR = 0.2 * u;
        break;
      }
      case 'follow': {
        const u = Math.min(1, t / 0.18);
        a.spineX = 0.35 * u; a.spineZ = -0.15 * u;
        a.shRX = mixf(-3.5, -0.9, u); a.elR = mixf(-1.9, -0.3, u); a.shRZ = -0.2;
        a.shLX = mixf(-1.4, -0.2, u); a.shLZ = 0.4; a.elL = -0.4;
        a.hipLX = -0.4; a.hipRX = 0.3; a.knL = 0.3; a.knR = 0.1;
        break;
      }
      case 'bent': {
        a.pelvisX = 0.35; a.spineX = 1.15; a.neckX = -0.7;
        a.hipLX = -0.35; a.hipRX = -0.35; a.hipLZ = 0.12; a.hipRZ = -0.12; a.knL = 0.12; a.knR = 0.12;
        a.shLX = -2.0; a.shRX = -2.0; a.shLZ = 0.25; a.shRZ = -0.25; a.elL = -0.2; a.elR = -0.2;
        a.drop = 0.04;
        const wobble = Math.sin(t * 7) * 0.03 * this.sting;
        a.pelvisX += wobble - this.jolt * 0.5;
        a.spineX -= this.jolt * 0.4;
        break;
      }
      case 'touch':
        a.spineX = 0.2; a.shRX = -1.6; a.elR = -0.05; a.shRZ = -0.1; a.shLZ = 0.3; a.elL = -0.4; break;
      case 'cheer': {
        const b = Math.sin(t * 10);
        a.shLX = -2.9 + 0.2 * b; a.shRX = -2.9 - 0.2 * b; a.shLZ = 0.4; a.shRZ = -0.4; a.elL = -0.3; a.elR = -0.3;
        a.spineX = -0.1;
        break;
      }
      case 'rub':
        a.spineX = 0.25; a.shLX = 0.9; a.shRX = 0.9; a.elL = -1.2 + 0.3 * Math.sin(t * 14); a.elR = -1.2 + 0.3 * Math.sin(t * 14 + 1.5);
        a.shLZ = 0.35; a.shRZ = -0.35; a.neckX = -0.15; a.spineZ = 0.08 * Math.sin(t * 7);
        break;
      case 'sad':
        a.spineX = 0.25; a.neckX = 0.45; a.shLZ = 0.05; a.shRZ = -0.05; a.elL = -0.1; a.elR = -0.1; break;
      default: break;
    }
    if (moving) {
      this.runPhase += dt * (4.5 + sp * 1.25);
      const k = Math.min(1, sp / 5);
      const s = Math.sin(this.runPhase);
      const armsFree = this.pose === 'idle' || this.pose === 'run' || this.pose === 'sad' || this.pose === 'ready';
      a.hipLX += -0.75 * s * k; a.hipRX += 0.75 * s * k;
      a.knL += (0.25 + 0.9 * Math.max(0, -Math.cos(this.runPhase))) * k;
      a.knR += (0.25 + 0.9 * Math.max(0, Math.cos(this.runPhase))) * k;
      if (armsFree) {
        a.shLX = 0.8 * s * k; a.shRX = -0.8 * s * k;
        a.elL = -1.1 * k - 0.2; a.elR = -1.1 * k - 0.2;
        a.shLZ = 0.12; a.shRZ = -0.12;
      }
      a.spineX += 0.22 * k;
      a.drop += 0.03 * k - Math.abs(Math.cos(this.runPhase)) * 0.04 * k;
      const side = s > 0 ? 1 : -1;
      if (side !== this.lastStepSide) { this.lastStepSide = side; if (this.onStep) this.onStep(this); }
    }
    const r = Math.min(1, dt * 14), c = this.cur;
    for (const key in c) c[key] += (a[key] - c[key]) * r;

    this.body.position.set(0, this.hopY - c.drop, 0);
    this.pelvis.rotation.set(c.pelvisX, 0, 0);
    this.spine.rotation.set(c.spineX, 0, c.spineZ);
    this.neck.rotation.set(c.neckX, 0, 0);
    this.shL.rotation.set(c.shLX, 0, c.shLZ);
    this.shR.rotation.set(c.shRX, 0, c.shRZ);
    this.elL.rotation.set(c.elL, 0, 0);
    this.elR.rotation.set(c.elR, 0, 0);
    this.hipL.rotation.set(c.hipLX - c.pelvisX, 0, c.hipLZ);
    this.hipR.rotation.set(c.hipRX - c.pelvisX, 0, c.hipRZ);
    this.knL.rotation.set(c.knL, 0, 0);
    this.knR.rotation.set(c.knR, 0, 0);
    this.hotButt.emissiveIntensity = this.sting * 0.7;
  }

  toLocal(p) {
    const dx = p.x - this.pos.x, dz = p.z - this.pos.y;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    return { x: dx * c - dz * s, y: p.y / this.look.scale, z: dx * s + dz * c };
  }
}
