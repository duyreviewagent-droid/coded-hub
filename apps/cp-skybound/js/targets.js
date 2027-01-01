// Everything that can be shot, blown up or flown into, plus merged prop meshes (port of Destruction.swift).
import * as THREE from '../three/three.module.js';
import { MeshBuilder } from './mesh.js';
import { Terrain } from './terrain.js';

export const KIND = { tree: 0, house: 1, tower: 2, structure: 3, vehicle: 4, boat: 5, aircraft: 6, balloon: 7 };

// shape: { r } for a sphere, { h: [hx, hy, hz] } for a box rotated by yaw about +Y
function reach(shape) { return shape.r !== undefined ? shape.r : Math.hypot(shape.h[0], shape.h[1], shape.h[2]); }

export class Targets {
  constructor() {
    this.list = [];
    this.destroyedTotal = 0;
    this.grid = new Map();
    this.dynamics = [];
    this.cell = 160;
    this.largest = 20;
  }
  key(x, z) { return Math.floor(x / this.cell) * 100003 + Math.floor(z / this.cell); }

  add(pos, shape, { yaw = 0, health, kind, dynamic = false, onDestroy = null }) {
    const id = this.list.length;
    const t = { pos: pos.slice(), yaw, shape, health, maxHealth: health, alive: true, kind, dynamic, leader: id, onDestroy, reach: reach(shape) };
    this.list.push(t);
    if (dynamic) this.dynamics.push(id);
    else {
      const k = this.key(pos[0], pos[2]);
      let a = this.grid.get(k); if (!a) this.grid.set(k, (a = []));
      a.push(id);
      this.largest = Math.max(this.largest, t.reach);
    }
    return id;
  }

  addMember(pos, shape, yaw, leader) {
    const id = this.list.length;
    const l = this.list[leader];
    const t = { pos: pos.slice(), yaw, shape, health: l.health, maxHealth: l.maxHealth, alive: true, kind: l.kind, dynamic: false, leader, onDestroy: null, reach: reach(shape) };
    this.list.push(t);
    const k = this.key(pos[0], pos[2]);
    let a = this.grid.get(k); if (!a) this.grid.set(k, (a = []));
    a.push(id);
    this.largest = Math.max(this.largest, t.reach);
  }

  move(id, p, yaw) { const t = this.list[id]; t.pos[0] = p[0]; t.pos[1] = p[1]; t.pos[2] = p[2]; if (yaw !== undefined) t.yaw = yaw; }
  isAlive(id) { return this.list[this.list[id].leader].alive; }
  revive(id) { const t = this.list[id]; t.alive = true; t.health = t.maxHealth; }

  near(c, r, out = []) {
    out.length = 0;
    for (const d of this.dynamics) out.push(d);
    const reach = r + this.largest, cell = this.cell;
    const x0 = Math.floor((c[0] - reach) / cell), x1 = Math.floor((c[0] + reach) / cell);
    const z0 = Math.floor((c[2] - reach) / cell), z1 = Math.floor((c[2] + reach) / cell);
    if ((x1 - x0) * (z1 - z0) > 6000) return out;
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const ids = this.grid.get(ix * 100003 + iz);
        if (ids) for (const id of ids) out.push(id);
      }
    }
    return out;
  }

  toLocal(p, t) {
    const dx = p[0] - t.pos[0], dy = p[1] - t.pos[1], dz = p[2] - t.pos[2];
    const c = Math.cos(-t.yaw), s = Math.sin(-t.yaw);
    return [c * dx + s * dz, dy, -s * dx + c * dz];
  }

  intersect(a, b, t, inflate = 0) {
    if (t.shape.r !== undefined) {
      const r = t.shape.r + inflate;
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [a[0] - t.pos[0], a[1] - t.pos[1], a[2] - t.pos[2]];
      const A = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
      const C = f[0] * f[0] + f[1] * f[1] + f[2] * f[2] - r * r;
      if (C <= 0) return 0;
      if (A <= 1e-9) return null;
      const B = f[0] * d[0] + f[1] * d[1] + f[2] * d[2];
      const disc = B * B - A * C;
      if (disc < 0) return null;
      const th = (-B - Math.sqrt(disc)) / A;
      return th >= 0 && th <= 1 ? th : null;
    }
    const h = t.shape.h;
    const la = this.toLocal(a, t), lb = this.toLocal(b, t);
    let t0 = 0, t1 = 1;
    for (let k = 0; k < 3; k++) {
      const hk = h[k] + inflate, d = lb[k] - la[k];
      if (Math.abs(d) < 1e-7) {
        if (la[k] < -hk || la[k] > hk) return null;
      } else {
        let e0 = (-hk - la[k]) / d, e1 = (hk - la[k]) / d;
        if (e0 > e1) { const tt = e0; e0 = e1; e1 = tt; }
        t0 = Math.max(t0, e0); t1 = Math.min(t1, e1);
        if (t0 > t1) return null;
      }
    }
    return t0;
  }

  distance(p, t) {
    if (t.shape.r !== undefined) return Math.max(0, Math.hypot(p[0] - t.pos[0], p[1] - t.pos[1], p[2] - t.pos[2]) - t.shape.r);
    const l = this.toLocal(p, t), h = t.shape.h;
    const qx = Math.max(Math.abs(l[0]) - h[0], 0), qy = Math.max(Math.abs(l[1]) - h[1], 0), qz = Math.max(Math.abs(l[2]) - h[2], 0);
    return Math.hypot(qx, qy, qz);
  }

  /** First target hit by segment a→b: [id, fraction] or null. */
  segment(a, b, ignoreTrees = false, inflate = 0) {
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    let best = null;
    const ids = this.near(mid, len / 2 + inflate, this._tmp || (this._tmp = []));
    for (const id of ids) {
      const t = this.list[id];
      if (!this.list[t.leader].alive || (ignoreTrees && t.kind === KIND.tree)) continue;
      const dm = Math.hypot(mid[0] - t.pos[0], mid[1] - t.pos[1], mid[2] - t.pos[2]);
      if (dm > len / 2 + t.reach + inflate) continue;
      const f = this.intersect(a, b, t, inflate);
      if (f !== null && (best === null || f < best[1])) best = [id, f];
    }
    return best;
  }

  damage(hit, amount) {
    const id = this.list[hit].leader;
    const t = this.list[id];
    if (!t.alive) return false;
    t.health -= amount;
    if (t.health <= 0) {
      t.alive = false;
      this.destroyedTotal++;
      if (t.onDestroy) t.onDestroy(t.pos.slice());
      return true;
    }
    return false;
  }

  blast(c, r, dmg) {
    let destroyed = 0;
    const closest = new Map();
    for (const id of this.near(c, r, [])) {
      const t = this.list[id];
      if (!this.list[t.leader].alive) continue;
      if (Math.hypot(t.pos[0] - c[0], t.pos[1] - c[1], t.pos[2] - c[2]) > r + t.reach) continue;
      const d = this.distance(c, t);
      if (d < r) closest.set(t.leader, Math.min(closest.get(t.leader) ?? Infinity, d));
    }
    for (const [leader, d] of closest) {
      const fall = 1 - d / r;
      if (this.damage(leader, dmg * (0.25 + 0.75 * fall))) destroyed++;
    }
    return destroyed;
  }

  nearestAlive(p, dir, cone, range, kinds) {
    let best = null, bestScore = 1e9;
    const c = [p[0] + dir[0] * range * 0.5, p[1] + dir[1] * range * 0.5, p[2] + dir[2] * range * 0.5];
    for (const id of this.near(c, range * 0.5, this._tmp2 || (this._tmp2 = []))) {
      const t = this.list[id];
      if (t.leader !== id || !t.alive || !kinds.has(t.kind)) continue;
      const vx = t.pos[0] - p[0], vy = t.pos[1] - p[1], vz = t.pos[2] - p[2];
      const d = Math.hypot(vx, vy, vz);
      if (!(d > 30 && d < range)) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (vx * dir[0] + vy * dir[1] + vz * dir[2]) / d)));
      if (ang >= cone) continue;
      const score = ang * 1500 + d * 0.3;
      if (score < bestScore) { bestScore = score; best = id; }
    }
    return best;
  }
}

/** Static props merged into one mesh per chunk. Killing a prop re-meshes just its chunk. */
export class PropField {
  constructor(parent, chunks, material, shadows = true) {
    this.chunks = chunks;
    this.material = material;
    this.chunkSize = Terrain.size / chunks;
    this.props = [];
    this.chunkProps = Array.from({ length: chunks * chunks }, () => []);
    this.meshes = new Array(chunks * chunks).fill(null);
    this.root = new THREE.Group();
    this.dirty = new Set();
    this.shadows = shadows;
    parent.add(this.root);
  }
  add(p, draw) {
    const ci = Math.min(Math.max(Math.floor((p[0] + Terrain.size / 2) / this.chunkSize), 0), this.chunks - 1);
    const cj = Math.min(Math.max(Math.floor((p[2] + Terrain.size / 2) / this.chunkSize), 0), this.chunks - 1);
    const c = cj * this.chunks + ci;
    this.props.push({ chunk: c, alive: true, draw });
    this.chunkProps[c].push(this.props.length - 1);
    this.dirty.add(c);
    return this.props.length - 1;
  }
  kill(i) {
    const p = this.props[i];
    if (!p.alive) return;
    p.alive = false;
    this.dirty.add(p.chunk);
  }
  flush(max = Infinity) {
    let done = 0;
    for (const c of this.dirty) {
      if (done >= max) break;
      this.dirty.delete(c);
      done++;
      const mb = new MeshBuilder();
      for (const i of this.chunkProps[c]) if (this.props[i].alive) this.props[i].draw(mb);
      const old = this.meshes[c];
      if (old) { this.root.remove(old); old.geometry.dispose(); }
      this.meshes[c] = null;
      if (!mb.isEmpty) {
        const m = mb.mesh(this.material);
        m.castShadow = this.shadows;
        m.receiveShadow = true;
        this.root.add(m);
        this.meshes[c] = m;
      }
    }
  }
  buildAll() { this.flush(); }
  dispose() { for (const m of this.meshes) if (m) m.geometry.dispose(); }
}
