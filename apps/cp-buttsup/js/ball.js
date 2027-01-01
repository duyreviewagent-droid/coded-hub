// Tennis-ball flight: gravity, quadratic drag, bounces off asphalt, the brick wall and the fence (Ball.swift).
import * as THREE from '../three/three.module.js';
import { W } from './util.js';

export class BallSim {
  static r = 0.045;
  static g = 9.81;
  static drag = 0.014;

  constructor(p = new THREE.Vector3(0, 1, 8), v = new THREE.Vector3()) { this.p = p.clone(); this.v = v.clone(); }
  clone() { return new BallSim(this.p, this.v); }

  get resting() { return this.p.y <= BallSim.r + 0.001 && this.v.length() < 0.25; }

  /** Advances one step; pushes {type, s, pt} events: ground, wall, fence, gone. */
  step(dt, events) {
    const r = BallSim.r, p = this.p, v = this.v;
    const speed = v.length();
    v.y -= BallSim.g * dt;
    if (speed > 0.01) v.multiplyScalar(1 - speed * BallSim.drag * dt);
    const prevZ = p.z;
    p.addScaledVector(v, dt);
    if (p.z < r && prevZ >= r - 0.001 && Math.abs(p.x) <= W.wallHalf + r && p.y <= W.wallH + r) {
      const s = -v.z;
      p.z = r;
      v.z = -v.z * 0.72; v.x *= 0.88; v.y *= 0.88;
      events.push({ type: 'wall', s, pt: new THREE.Vector3(p.x, p.y, 0) });
    } else if (p.z < -0.5 && prevZ >= -0.5) {
      events.push({ type: 'gone' });
    }
    if (p.y < r) {
      p.y = r;
      if (v.y < -0.6) {
        const s = -v.y;
        v.y = -v.y * 0.7; v.x *= 0.86; v.z *= 0.86;
        events.push({ type: 'ground', s });
      } else {
        v.y = 0;
        const hs = Math.hypot(v.x, v.z);
        if (hs > 0) { const ns = Math.max(0, hs - 1.6 * dt); v.x *= ns / hs; v.z *= ns / hs; }
      }
    }
    if (p.z > W.fenceZ - r) { p.z = W.fenceZ - r; const s = Math.abs(v.z); v.z = -v.z * 0.25; v.x *= 0.5; events.push({ type: 'fence', s }); }
    if (Math.abs(p.x) > W.fenceX - r) { p.x = (W.fenceX - r) * (p.x > 0 ? 1 : -1); const s = Math.abs(v.x); v.x = -v.x * 0.25; v.z *= 0.5; events.push({ type: 'fence', s }); }
  }

  /** Launch velocity carrying a ball from `from` to `to` at `speed` on the low arc, allowing for drag. Null if out of reach. */
  static solve(from, to, speed) {
    const dx = to.x - from.x, dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.05) return null;
    const dirx = dx / dist, dirz = dz / dist;
    const g = BallSim.g, drag = BallSim.drag;
    const heightAt = (th) => {
      let px = 0, py = from.y, vx = Math.cos(th) * speed, vy = Math.sin(th) * speed;
      const dt = 1 / 240;
      for (let i = 0; i < 1200; i++) {
        const s = Math.hypot(vx, vy);
        vy -= g * dt;
        const k = 1 - s * drag * dt; vx *= k; vy *= k;
        const ppx = px, ppy = py;
        px += vx * dt; py += vy * dt;
        if (px >= dist) { const f = (dist - ppx) / Math.max(1e-5, px - ppx); return ppy + (py - ppy) * f; }
        if (py < -2 || vx <= 0.01) return -99;
      }
      return -99;
    };
    let lo = -0.6, hi = 0.85;
    if (heightAt(hi) < to.y) return null;
    if (heightAt(lo) > to.y) { hi = lo; lo = -1.2; }
    for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (heightAt(mid) < to.y) lo = mid; else hi = mid; }
    const th = (lo + hi) / 2;
    return new THREE.Vector3(dirx * Math.cos(th) * speed, Math.sin(th) * speed, dirz * Math.cos(th) * speed);
  }

  /** Future path sampled every dt up to `limit` s; counts bounces after the wall. */
  predict(limit, hitWall, bounces, dt = 1 / 120) {
    const b = this.clone();
    const out = [];
    let wall = hitWall, bn = bounces, t = 0;
    const ev = [];
    while (t < limit) {
      ev.length = 0;
      b.step(dt, ev);
      t += dt;
      for (const e of ev) {
        if (e.type === 'wall') wall = true;
        else if (e.type === 'ground') { if (wall) bn += 1; }
        else if (e.type === 'gone') return out;
      }
      out.push({ t, p: b.p.clone(), bounces: bn, hitWall: wall });
      if (b.resting) break;
    }
    return out;
  }
}
