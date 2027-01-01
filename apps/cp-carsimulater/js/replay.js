// Rolling 45 s recording of every vehicle's transform plus effects and sounds (Replay.swift).
import * as THREE from '../three/three.module.js';

function pose(r, world) {
  const p = r.node.position;
  const w = r.wheels[0];
  return { x: p.x + world.ox, y: p.y, z: p.z + world.oz, q: r.node.quaternion.clone(), bq: r.body.quaternion.clone(), bp: r.body.position.y,
    spin: r.spinAngle, steer: w && w.front ? -w.pivot.rotation.y : 0 };
}

export function mixPose(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
    q: a.q.clone().slerp(b.q, t), bq: a.bq.clone().slerp(b.bq, t), bp: a.bp + (b.bp - a.bp) * t, spin: b.spin, steer: a.steer + (b.steer - a.steer) * t };
}

export class Recorder {
  constructor() { this.window = 45; this.enabled = true; this.clear(); }
  clear() { this.frames = []; this.events = []; this.rigs = new Map(); this.fireBirth = new Map(); this.acc = 0; }
  get start() { return this.frames.length ? this.frames[0].t : 0; }
  get end() { return this.frames.length ? this.frames[this.frames.length - 1].t : 0; }
  log(e, t) { if (this.enabled) this.events.push({ t, e }); }

  record(t, dt, world, player, car, s, traffic) {
    if (!this.enabled) return;
    this.acc += dt;
    if (this.acc < 1 / 30 && this.frames.length) return;
    this.acc = 0;
    const cars = new Map();
    const pp = player.node.position;
    for (const c of traffic.cars) {
      if (c.rig.node.position.distanceTo(pp) > 420) continue;
      cars.set(c.id, pose(c.rig, world));
      this.rigs.set(c.id, c.rig);
    }
    this.frames.push({ t, player: pose(player, world), s, rpm: car.rpm, throttle: car.throttle, speed: car.speed, skid: car.skid, cyl: car.t.cyl, cars });
    const cut = t - this.window;
    let i = this.frames.findIndex(f => f.t >= cut);
    if (i > 0) this.frames.splice(0, i);
    i = this.events.findIndex(e => e.t >= cut);
    if (i > 0) this.events.splice(0, i);
    if (this.frames.length % 90 === 0) {
      const live = new Set();
      for (const f of this.frames) for (const k of f.cars.keys()) live.add(k);
      for (const k of [...this.rigs.keys()]) if (!live.has(k)) this.rigs.delete(k);
    }
  }

  sample(t) {
    const F = this.frames;
    if (!F.length) return null;
    if (t <= F[0].t) return [F[0], F[0], 0];
    if (t >= F[F.length - 1].t) return [F[F.length - 1], F[F.length - 1], 0];
    let lo = 0, hi = F.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (F[m].t <= t) lo = m; else hi = m; }
    const a = F[lo], b = F[hi];
    return [a, b, (t - a.t) / Math.max(1e-6, b.t - a.t)];
  }

  get clipTimes() {
    const out = [];
    for (const { t, e } of this.events) {
      if (e.type === 'explosion' || e.type === 'impact') if (!out.length || t - out[out.length - 1] > 3) out.push(t);
    }
    return out;
  }
}
export const _unused = THREE;
