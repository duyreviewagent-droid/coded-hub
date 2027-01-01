// Infinite-ammo weapons with real projectiles (port of Weapons.swift).
import * as THREE from '../three/three.module.js';
import { Q, V } from './util.js';
import { KIND } from './targets.js';
import { bakeStatic } from './mesh.js';
import { pbr, srgb } from './aircraft.js';

export const WEAPONS = [
  { name: 'MACHINE GUN', short: 'GUN', interval: 0.055, blast: 0, damage: 14 },
  { name: 'AUTOCANNON', short: 'CANNON', interval: 0.2, blast: 8, damage: 90 },
  { name: 'ROCKETS', short: 'ROCKETS', interval: 0.25, blast: 22, damage: 450 },
  { name: 'HOMING MISSILES', short: 'MISSILES', interval: 0.9, blast: 26, damage: 700 },
  { name: 'BOMBS', short: 'BOMBS', interval: 0.55, blast: 48, damage: 2400 },
  { name: 'NUCLEAR BOMB', short: 'NUKE', interval: 14, blast: 1700, damage: 1e9 },
];
export const GUN = 0, CANNON = 1, ROCKETS = 2, MISSILES = 3, BOMBS = 4, NUKE = 5;
const LOCK_KINDS = new Set([KIND.aircraft, KIND.balloon, KIND.boat, KIND.vehicle, KIND.tower, KIND.structure, KIND.house]);

function projectileGeometry(w) {
  const g = new THREE.Group();
  const add = (geo, mat, pos, rot) => { const m = new THREE.Mesh(geo, mat); if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot); g.add(m); return m; };
  const olive = pbr([0.25, 0.28, 0.2], 0.6, 0.4), white = pbr([0.9, 0.9, 0.88], 0.4, 0.2), dark = pbr([0.15, 0.15, 0.16], 0.5, 0.5), yellow = pbr([0.95, 0.8, 0.1], 0.5);
  if (w === ROCKETS || w === MISSILES) {
    const r = w === ROCKETS ? 0.09 : 0.12, h = w === ROCKETS ? 1.6 : 2.4;
    add(new THREE.CylinderGeometry(r, r, h, 8), w === ROCKETS ? dark : white, null, [Math.PI / 2, 0, 0]);
    add(new THREE.CylinderGeometry(0, r, 0.35, 8), w === ROCKETS ? olive : dark, [0, 0, w === ROCKETS ? -0.97 : -1.37], [-Math.PI / 2, 0, 0]);
  } else {
    const big = w === NUKE ? 2.2 : 1;
    add(new THREE.CapsuleGeometry(0.22 * big, 1.9 * big - 0.44 * big, 4, 10), w === NUKE ? yellow : olive, null, [Math.PI / 2, 0, 0]);
    for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(0.02 * big, 0.5 * big, 0.4 * big), dark, [0, 0, 0.85 * big], [0, 0, (k * Math.PI) / 2]);
    if (w === NUKE) add(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 14), dark, null, [Math.PI / 2, 0, 0]);
  }
  const baked = bakeStatic(g, 0.5, 0.3);
  g.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  return baked;
}

export class WeaponSystem {
  constructor(parent, targets, terrain, effects) {
    this.targets = targets; this.terrain = terrain; this.effects = effects;
    this.current = GUN;
    this.lastShot = WEAPONS.map(() => -100);
    this.lockTarget = null;
    this.events = [];
    this.alternate = false;
    this.shots = [];
    this.root = new THREE.Group();
    parent.add(this.root);
    const caps = [80, 40, 40, 20, 24, 3];
    this.meshes = [];
    for (let w = 0; w < 6; w++) {
      let mesh;
      if (w === GUN || w === CANNON) {
        const len = w === GUN ? 9 : 6, th = w === GUN ? 0.14 : 0.25;
        const geo = new THREE.BoxGeometry(th, th, len); geo.translate(0, 0, len / 2);
        const col = w === GUN ? srgb(1, 0.8, 0.35) : srgb(1, 0.45, 0.15);
        mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: col.multiplyScalar(2.5), fog: false }), caps[w]);
      } else {
        const b = projectileGeometry(w);
        mesh = new THREE.InstancedMesh(b.geometry, b.material, caps[w]);
        mesh.castShadow = true;
      }
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.root.add(mesh);
      this.meshes.push(mesh);
    }
    const fg = new THREE.SphereGeometry(0.22, 8, 6); fg.scale(1, 1, 2.4);
    this.flames = new THREE.InstancedMesh(fg, new THREE.MeshBasicMaterial({ color: srgb(1, 0.7, 0.3).multiplyScalar(3) }), 60);
    this.flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flames.frustumCulled = false;
    this.flames.count = 0;
    this.root.add(this.flames);
    this._m = new THREE.Matrix4(); this._e = new THREE.Vector3(); this._t = new THREE.Vector3(); this._up = new THREE.Vector3(0, 1, 0);
    this._off = new THREE.Matrix4();
  }

  get alternateSide() { return this.alternate; }
  ready(now) { return now - this.lastShot[this.current] >= WEAPONS[this.current].interval; }
  cooldownLeft(w, now) { return Math.max(0, WEAPONS[w].interval - (now - this.lastShot[w])); }

  fire(fm, now) {
    if (!this.ready(now)) return;
    const w = this.current;
    if (w === NUKE && this.shots.some((s) => s.w === NUKE)) return;
    if (this.shots.filter((s) => s.w === w).length >= this.meshes[w].instanceMatrix.count) return;
    this.lastShot[w] = now;
    const q = fm.q, pos = fm.pos, vel = fm.vel;
    const fwd = Q.act(q, [0, 0, -1]);
    this.alternate = !this.alternate;
    const side = this.alternate ? 1 : -1;
    const spawn = (local, v, life, target = null) => {
      const lp = Q.act(q, local);
      const s = { w, pos: [pos[0] + lp[0], pos[1] + lp[1], pos[2] + lp[2]], vel: v, age: 0, life, target, trail: null };
      if (w === ROCKETS || w === MISSILES) {
        s.trail = this.effects.emit({ follow: () => (s.dead ? null : s.pos), rate: 70, life: w === ROCKETS ? 1.6 : 2.4, size: 0.7, vel: 1, spread: 180,
          tex: 'puff', color: [0.85, 0.85, 0.85, 0.45], sizeAnim: [1, 5], opacityAnim: [0.8, 0] });
      }
      this.shots.push(s);
    };
    const j = () => Math.random() * 2 - 1;
    const jitter = [j(), j(), j()];
    const along = (dir, k) => [vel[0] + dir[0] * k, vel[1] + dir[1] * k, vel[2] + dir[2] * k];
    switch (w) {
      case GUN: spawn([side * 1.7, -0.35, -2.2], along(V.add(fwd, V.scale(jitter, 0.006)), 950), 2.6); break;
      case CANNON: spawn([0, -0.5, -3.2], along(V.add(fwd, V.scale(jitter, 0.004)), 740), 3.5); break;
      case ROCKETS: spawn([side * 2.9, -0.6, -1.3], along(fwd, 90), 6); break;
      case MISSILES: {
        this.lockTarget = this.targets.nearestAlive(pos, fwd, 0.4, 4500, LOCK_KINDS);
        const dn = Q.act(q, [0, -6, 0]);
        spawn([side * 2.9, -0.7, -1.0], V.add(along(fwd, 40), dn), 12, this.lockTarget);
        break;
      }
      case BOMBS: spawn([0, -0.95, -1.1], V.add(vel, Q.act(q, [0, -3, 0])), 60); break;
      case NUKE: spawn([0, -1.3, -1.1], V.add(vel, Q.act(q, [0, -2, 0])), 180); break;
    }
    this.events.push({ type: 'fired', w });
  }

  updateLock(fm) {
    if (this.current !== MISSILES) { this.lockTarget = null; return; }
    this.lockTarget = this.targets.nearestAlive(fm.pos, Q.act(fm.q, [0, 0, -1]), 0.4, 4500, LOCK_KINDS);
  }

  groundHit(a, b) {
    const len = V.dist(a, b);
    const steps = Math.max(1, Math.floor(len / 6));
    let prev = a;
    const T = this.terrain;
    for (let k = 1; k <= steps; k++) {
      const f = k / steps;
      const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
      const g = T.height(p[0], p[2]);
      if (p[1] <= Math.max(g, 0)) {
        let lo = prev, hi = p;
        for (let i = 0; i < 6; i++) {
          const m = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
          if (m[1] <= Math.max(T.height(m[0], m[2]), 0)) hi = m; else lo = m;
        }
        return [hi, g < 0];
      }
      prev = p;
    }
    return null;
  }

  update(dt) {
    let i = 0;
    while (i < this.shots.length) {
      const s = this.shots[i];
      s.age += dt;
      const from = s.pos.slice();
      switch (s.w) {
        case GUN: case CANNON: s.vel[1] -= 9.81 * dt; break;
        case ROCKETS: {
          const d = V.norm(s.vel);
          if (s.age < 1.4) s.vel = V.add(s.vel, V.scale(d, 260 * dt));
          s.vel[1] -= 9.81 * dt * 0.4;
          break;
        }
        case MISSILES: {
          const spd = Math.min(V.len(s.vel) + 320 * dt, 620);
          let d = V.norm(s.vel);
          if (s.age > 0.35 && s.target !== null && this.targets.isAlive(s.target)) {
            const want = V.norm(V.sub(this.targets.list[s.target].pos, s.pos));
            const turn = Math.min(1, 3.2 * dt);
            d = V.norm(V.add(d, V.scale(V.sub(want, d), turn)));
          }
          s.vel = V.scale(d, spd);
          break;
        }
        case BOMBS: s.vel[1] -= 9.81 * dt; s.vel = V.scale(s.vel, 1 - 0.004 * dt); break;
        case NUKE: s.vel[1] -= 9.81 * dt; s.vel = V.scale(s.vel, 1 - 0.02 * dt); break;
      }
      s.pos = V.add(s.pos, V.scale(s.vel, dt));
      let done = s.age > s.life;
      let hitPos = null, water = false, onGround = false, hitTarget = null;
      const tHit = this.targets.segment(from, s.pos, s.w !== GUN);
      const gHit = this.groundHit(from, s.pos);
      if (tHit) {
        const f = tHit[1];
        const p = [from[0] + (s.pos[0] - from[0]) * f, from[1] + (s.pos[1] - from[1]) * f, from[2] + (s.pos[2] - from[2]) * f];
        if (!gHit || V.dist(from, p) < V.dist(from, gHit[0])) { hitPos = p; hitTarget = tHit[0]; }
      }
      if (!hitPos && gHit) { hitPos = gHit[0]; water = gHit[1]; onGround = true; }
      if (hitPos) { done = true; this.detonate(s.w, hitPos, water, onGround, hitTarget); }
      else if (done && s.w !== GUN && s.w !== CANNON) this.detonate(s.w, s.pos, false, false, null);
      if (done) { s.dead = true; this.shots.splice(i, 1); } else i++;
    }
    this.render();
  }

  render() {
    const counts = [0, 0, 0, 0, 0, 0];
    let fl = 0;
    const m = this._m;
    for (const s of this.shots) {
      const M = this.meshes[s.w];
      if (counts[s.w] >= M.instanceMatrix.count) continue;
      this._e.set(s.pos[0], s.pos[1], s.pos[2]);
      this._t.set(s.pos[0] + s.vel[0], s.pos[1] + s.vel[1], s.pos[2] + s.vel[2]);
      m.lookAt(this._e, this._t, this._up);
      m.setPosition(this._e);
      M.setMatrixAt(counts[s.w]++, m);
      if ((s.w === ROCKETS || s.w === MISSILES) && fl < 60) {
        this._off.makeTranslation(0, 0, s.w === ROCKETS ? 1.0 : 1.4);
        this._off.premultiply(m);
        this.flames.setMatrixAt(fl++, this._off);
      }
    }
    for (let w = 0; w < 6; w++) { this.meshes[w].count = counts[w]; this.meshes[w].instanceMatrix.needsUpdate = true; }
    this.flames.count = fl;
    this.flames.instanceMatrix.needsUpdate = true;
  }

  detonate(w, p, water, ground, direct) {
    if (w === GUN) {
      if (direct !== null) {
        const k = this.targets.list[direct].kind;
        if (this.targets.damage(direct, WEAPONS[w].damage)) this.events.push({ type: 'destroyed', kind: k });
        this.effects.impact(p, false, k !== KIND.tree);
      } else this.effects.impact(p, water, false);
      this.events.push({ type: 'bulletHit', pos: p });
    } else if (w === NUKE) {
      this.events.push({ type: 'nuke', pos: [p[0], Math.max(p[1], 0), p[2]] });
    } else {
      if (direct !== null) {
        const k = this.targets.list[direct].kind;
        if (this.targets.damage(direct, WEAPONS[w].damage * 0.5)) this.events.push({ type: 'destroyed', kind: k });
      }
      const n = ground ? this.terrain.normal(p[0], p[2]) : [0, 1, 0];
      this.effects.explosion(p, WEAPONS[w].blast, water, ground && !water, n);
      this.events.push({ type: 'explosion', pos: p, radius: WEAPONS[w].blast, water });
    }
  }

  predictImpact(fm, nuke) {
    let p = V.add(fm.pos, Q.act(fm.q, [0, -1, -1]));
    let v = fm.vel.slice();
    const dt = 0.1, T = this.terrain;
    for (let i = 0; i < 1200; i++) {
      v[1] -= 9.81 * dt;
      const k = 1 - (nuke ? 0.02 : 0.004) * dt;
      v = [v[0] * k, v[1] * k, v[2] * k];
      const np = [p[0] + v[0] * dt, p[1] + v[1] * dt, p[2] + v[2] * dt];
      if (np[1] <= Math.max(T.height(np[0], np[2]), 0)) return np;
      p = np;
    }
    return null;
  }

  get nukeInFlight() { const s = this.shots.find((x) => x.w === NUKE); return s ? s.pos : null; }

  clear() { for (const s of this.shots) s.dead = true; this.shots.length = 0; this.render(); }
}
