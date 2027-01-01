// What-simulator — loose objects. Each one is a box (its real scanned size) that falls, bounces, tumbles,
// rolls (if round), floats (if light) and comes to rest on one of its faces. Cheap and good enough to slap.
import * as THREE from 'three';
import { propInstance } from './assets.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const DOWN = new THREE.Vector3(0, -1, 0);
const AX = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m3 = new THREE.Matrix3(), m4 = new THREE.Matrix4();

export class Props {
  constructor(scene, world) { this.scene = scene; this.world = world; this.list = []; this.group = new THREE.Group(); scene.add(this.group); }
  // model: a loaded asset (from loadModel) or a ready Object3D whose origin is its bottom centre
  add(model, { x = 0, y, z = 0, yaw = 0, s = 1, fit, name = '', sound = 'wood', round = false, bounce = 0.3, density = 400, float = false, tag = '', breakable = false, mass, fric } = {}) {
    let g, size;
    if (model && model.isObject3D) { g = model; size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()); }
    else {
      if (!model) return null;
      if (fit) s = fit / Math.max(model.size.x, model.size.y, model.size.z);
      g = propInstance(model, s); size = g.userData.size.clone();
    }
    const outer = new THREE.Group();
    g.position.y = -size.y / 2; outer.add(g);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const half = size.clone().multiplyScalar(0.5).max(new THREE.Vector3(0.02, 0.02, 0.02));
    const gy = y ?? this.world.ground(x, 50, z, 0.05, 60).y;
    outer.position.set(x, gy + half.y, z); outer.rotation.y = yaw;
    this.group.add(outer);
    const vol = size.x * size.y * size.z * (round ? 0.52 : 0.6);
    const p = {
      mesh: outer, pos: outer.position, quat: outer.quaternion, vel: new THREE.Vector3(), ang: new THREE.Vector3(),
      half, r: Math.max(half.x, half.z), rp: Math.cbrt(half.x * half.y * half.z) * 1.15,
      mass: mass ?? clamp(vol * density, 0.05, 120), bounce, round, float, sound, name, tag, breakable, fric,
      sleep: true, still: 0, home: outer.position.clone(), hitBy: null, flightFrom: null, grounded: true, airT: 0, maxH: 0,
    };
    this.list.push(p);
    return p;
  }
  remove(p) { this.group.remove(p.mesh); this.list.splice(this.list.indexOf(p), 1); }
  // how far below its centre the lowest corner is, in its current orientation
  ext(p) {
    m3.setFromMatrix4(m4.makeRotationFromQuaternion(p.quat));
    const e = m3.elements;   // column-major: y components of the rotated x, y, z axes are e[1], e[4], e[7]
    return p.half.x * Math.abs(e[1]) + p.half.y * Math.abs(e[4]) + p.half.z * Math.abs(e[7]);
  }
  hit(p, vx, vy, vz, spin = 4, by = null) {
    const k = 1 / Math.sqrt(Math.max(0.2, p.mass));   // light things go far, heavy things barely move
    const kk = clamp(k * 2.2, 0.08, 2.4);
    p.vel.x += vx * kk; p.vel.y += vy * kk; p.vel.z += vz * kk;
    p.ang.x += (Math.random() - 0.5) * spin * kk * 3; p.ang.y += (Math.random() - 0.5) * spin * kk * 2; p.ang.z += (Math.random() - 0.5) * spin * kk * 3;
    p.sleep = false; p.still = 0; p.hitBy = by; p.flightFrom = p.pos.clone(); p.maxH = 0;
  }
  wake(p) { p.sleep = false; p.still = 0; }
  update(dt, ev) {
    const W = this.world, g = W.g;
    for (const p of this.list) {
      if (p.sleep) continue;
      const sp = p.vel.length();
      const n = Math.max(1, Math.min(8, Math.ceil(sp * dt / Math.max(0.05, Math.min(p.half.x, p.half.y, p.half.z)))));
      const h = dt / n;
      for (let i = 0; i < n; i++) this.stepOne(p, h, g, ev);
      // spin
      const w = p.ang.length();
      if (w > 1e-4) { q1.setFromAxisAngle(v1.copy(p.ang).divideScalar(w), w * dt); p.quat.premultiply(q1); }
      // asleep once it has been still for a moment
      if (p.grounded && sp < 0.06 && w < 0.15) { p.still += dt; if (p.still > 0.6) { p.sleep = true; p.vel.set(0, 0, 0); p.ang.set(0, 0, 0); if (p.flightFrom) { ev && ev('rest', p); p.flightFrom = null; } } }
      else p.still = 0;
      if (p.pos.y < -60) { p.pos.copy(p.home); p.vel.set(0, 0, 0); p.ang.set(0, 0, 0); p.sleep = true; }
    }
    // knock into each other
    const L = this.list;
    for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (a.sleep) continue;
      for (let j = 0; j < L.length; j++) {
        const b = L[j]; if (a === b || (j < i && !b.sleep)) continue;
        const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, dz = b.pos.z - a.pos.z, R = a.rp + b.rp;
        const d2 = dx * dx + dy * dy + dz * dz; if (d2 >= R * R || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, pen = R - d;
        const ma = a.mass, mb = b.mass, ta = mb / (ma + mb), tb = ma / (ma + mb);
        a.pos.x -= nx * pen * ta; a.pos.y -= ny * pen * ta; a.pos.z -= nz * pen * ta;
        b.pos.x += nx * pen * tb; b.pos.y += ny * pen * tb; b.pos.z += nz * pen * tb;
        const rv = (b.vel.x - a.vel.x) * nx + (b.vel.y - a.vel.y) * ny + (b.vel.z - a.vel.z) * nz;
        if (rv < 0) {
          const jj = -(1 + Math.min(a.bounce, b.bounce)) * rv / (1 / ma + 1 / mb);
          a.vel.x -= jj / ma * nx; a.vel.y -= jj / ma * ny; a.vel.z -= jj / ma * nz;
          b.vel.x += jj / mb * nx; b.vel.y += jj / mb * ny; b.vel.z += jj / mb * nz;
          if (-rv > 1.5) { ev && ev('clack', a, -rv, b); }
          if (b.sleep && -rv > 0.3) { b.sleep = false; b.still = 0; b.flightFrom ||= b.pos.clone(); b.hitBy ||= a.hitBy; }
          b.ang.x += (Math.random() - 0.5) * -rv * 2; b.ang.z += (Math.random() - 0.5) * -rv * 2;
        }
      }
    }
  }
  stepOne(p, h, g, ev) {
    const W = this.world;
    p.vel.y -= g * h;
    // water: light things bob on top, everything is slowed
    const wy = W.waterAt(p.pos.x, p.pos.z);
    const inWater = p.pos.y < wy;
    if (inWater) {
      const k = p.float ? 1 : 0.25;
      p.vel.y += g * h * (p.float ? 1.0 + clamp((wy - p.pos.y) / p.half.y, 0, 1) * 1.2 : 0.7);
      p.vel.multiplyScalar(1 - Math.min(1, (p.float ? 2.2 : 3.5) * h));
      p.ang.multiplyScalar(1 - Math.min(1, 2 * h));
      if (!p.wet && p.vel.y < -1.5) { p.wet = true; ev && ev('splash', p, -p.vel.y); }
      void k;
    } else p.wet = false;
    p.pos.addScaledVector(p.vel, h);
    if (p.flightFrom) p.maxH = Math.max(p.maxH, p.pos.y - p.flightFrom.y);
    const e = this.ext(p);
    const bottom = p.pos.y - e;
    const gr = W.ground(p.pos.x, bottom, p.pos.z, Math.min(p.r, 0.15), Math.min(0.25, e));
    p.grounded = false;
    if (bottom <= gr.y + 0.002) {
      p.pos.y = gr.y + e;
      p.grounded = true;
      if (gr.box && gr.box.bounce && p.vel.y < -1) { p.vel.y = Math.max(-p.vel.y * 0.9, gr.box.bounce * 0.6); ev && ev('boing', p); }
      else if (p.vel.y < 0) {
        const impact = -p.vel.y;
        if (impact > 1.2) { ev && ev('thud', p, impact, gr); p.vel.y = impact * p.bounce; p.ang.x += (Math.random() - 0.5) * impact; p.ang.z += (Math.random() - 0.5) * impact; }
        else p.vel.y = 0;
      }
      // friction: round things roll, flat things scrape to a stop
      const slip = gr.box && gr.box.slip ? 0.15 : 1;
      const f = (p.fric ?? (p.round ? 0.35 : 4.5)) * slip;
      const hs = Math.hypot(p.vel.x, p.vel.z);
      if (hs > 0) { const k = Math.max(0, 1 - f * h / Math.max(hs, 0.2)); p.vel.x *= k; p.vel.z *= k; }
      if (p.round) {   // roll without slipping
        const r = Math.max(p.half.y, 0.03);
        p.ang.set(p.vel.z / r, p.ang.y * 0.98, -p.vel.x / r);
      } else {
        p.ang.multiplyScalar(Math.max(0, 1 - 5 * h));
        // settle onto the face that is nearest to facing down
        if (hs < 1.2) {
          let best = null, bd = -2;
          for (const a of AX) { v1.copy(a).applyQuaternion(p.quat); const d = v1.dot(DOWN); if (d > bd) { bd = d; best = v1.clone(); } }
          if (bd < 0.9999) { q1.setFromUnitVectors(best, DOWN); const t = Math.min(1, 7 * h); q1.slerp(new THREE.Quaternion(), 1 - t); p.quat.premultiply(q1); }
        }
      }
    }
    // walls
    v2.set(p.pos.x, bottom, p.pos.z);
    const nrm = W.push(v2, Math.min(p.r, 0.5), e * 2, 0.08);
    if (nrm) {
      p.pos.x = v2.x; p.pos.z = v2.z;
      const vn = p.vel.x * nrm.x + p.vel.z * nrm.z;
      if (vn < 0) { p.vel.x -= (1 + p.bounce) * vn * nrm.x; p.vel.z -= (1 + p.bounce) * vn * nrm.z; if (-vn > 2) ev && ev('wall', p, -vn); }
    }
  }
  // everything within r of a point (for slaps and body-checks)
  near(pos, r) { return this.list.filter(p => p.pos.distanceToSquared(pos) < (r + p.rp) ** 2); }
}
