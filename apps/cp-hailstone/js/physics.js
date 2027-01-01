// A small sphere solver standing in for SceneKit/Bullet: balls bounce on the sprung maple floor and
// inside the acrylic pen, and knock into each other. Sequential impulses with positional correction,
// sweep-and-prune broad phase along x, fixed sub-steps.
import { W } from './world.js';

export const CAT_FLOOR = 1, CAT_GLASS = 2;

export class Body {
  constructor(r, mass) {
    this.r = r; this.mass = mass; this.inv = 1 / mass;
    this.x = 0; this.y = 0; this.z = 0;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.wx = 0; this.wy = 0; this.wz = 0;
    // orientation quaternion
    this.qx = 0; this.qy = 0; this.qz = 0; this.qw = 1;
    this.alive = true;
    this.touch = 0;
    this.user = null;
  }
}

const G = 9.81;
// restitutions combine by multiplying, as in Bullet: resin 0.9, floor 0.9, acrylic 0.75
const E_BALL = 0.81;
const E_FLOOR = 0.81;
const E_GLASS = 0.675;
const H = 1 / 180;            // physics sub-step, like the original's timeStep

export class Physics {
  constructor() {
    this.bodies = [];
    this.acc = 0;
    this.events = [];
    this.speed = 1;
  }
  add(b) { this.bodies.push(b); }
  remove(b) { b.alive = false; const i = this.bodies.indexOf(b); if (i >= 0) this.bodies.splice(i, 1); }

  step(dt) {
    this.acc += dt * this.speed;
    let n = 0;
    while (this.acc >= H && n < 8) { this.sub(H); this.acc -= H; n++; }
    if (n === 8) this.acc = 0;
    return n;
  }

  emit(a, b, cat, s, x, y, z) {
    if (s < 0.25) return;
    this.events.push({ a, b, cat, s, x, y, z });
  }

  sub(h) {
    const bs = this.bodies, N = bs.length;
    const damp = 1 - 0.015 * h;
    for (let i = 0; i < N; i++) {
      const b = bs[i];
      b.vy -= G * h;
      b.vx *= damp; b.vy *= damp; b.vz *= damp;
      b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
      b.touch = 0;
    }
    // broad phase: keep sorted by min x (insertion sort, nearly sorted between steps)
    for (let i = 1; i < N; i++) {
      const b = bs[i], key = b.x - b.r;
      let j = i - 1;
      while (j >= 0 && bs[j].x - bs[j].r > key) { bs[j + 1] = bs[j]; j--; }
      bs[j + 1] = b;
    }
    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < N; i++) {
        const a = bs[i], maxX = a.x + a.r;
        for (let j = i + 1; j < N; j++) {
          const b = bs[j];
          if (b.x - b.r > maxX) break;
          const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
          const rr = a.r + b.r;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= rr * rr || d2 < 1e-12) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d;
          const pen = rr - d, im = a.inv + b.inv;
          const corr = Math.max(0, pen - 0.002) / im * 0.8;
          a.x -= nx * corr * a.inv; a.y -= ny * corr * a.inv; a.z -= nz * corr * a.inv;
          b.x += nx * corr * b.inv; b.y += ny * corr * b.inv; b.z += nz * corr * b.inv;
          const rvx = b.vx - a.vx, rvy = b.vy - a.vy, rvz = b.vz - a.vz;
          const vn = rvx * nx + rvy * ny + rvz * nz;
          a.touch++; b.touch++;
          if (vn < 0) {
            const e = vn < -0.5 ? E_BALL : 0;
            const j = -(1 + e) * vn / im;
            a.vx -= nx * j * a.inv; a.vy -= ny * j * a.inv; a.vz -= nz * j * a.inv;
            b.vx += nx * j * b.inv; b.vy += ny * j * b.inv; b.vz += nz * j * b.inv;
            // a little tangential friction so piles settle
            const tx = rvx - vn * nx, ty = rvy - vn * ny, tz = rvz - vn * nz;
            const f = Math.min(0.2 * -vn * (1 + e), Math.hypot(tx, ty, tz));
            const tl = Math.hypot(tx, ty, tz);
            if (tl > 1e-5) {
              const jt = f / im / tl * 0.5;
              a.vx += tx * jt * a.inv; a.vy += ty * jt * a.inv; a.vz += tz * jt * a.inv;
              b.vx -= tx * jt * b.inv; b.vy -= ty * jt * b.inv; b.vz -= tz * jt * b.inv;
            }
            if (it === 0) this.emit(a, b, 0, -vn, a.x + nx * a.r, a.y + ny * a.r, a.z + nz * a.r);
          }
        }
      }
      this.statics(bs, N, h, it === 0);
    }
    // settle: damp tiny jitter in resting contact, roll on the floor
    for (let i = 0; i < N; i++) {
      const b = bs[i];
      const sp2 = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
      if (b.touch > 0 && sp2 < 0.02) { b.vx *= 0.9; b.vy *= 0.9; b.vz *= 0.9; }
      // integrate orientation
      const wx = b.wx, wy = b.wy, wz = b.wz;
      const wl = Math.hypot(wx, wy, wz);
      if (wl > 1e-4) {
        const ang = wl * h * 0.5, s = Math.sin(ang) / wl, c = Math.cos(ang);
        const ax = wx * s, ay = wy * s, az = wz * s;
        const { qx, qy, qz, qw } = b;
        b.qx = c * qx + ax * qw + ay * qz - az * qy;
        b.qy = c * qy - ax * qz + ay * qw + az * qx;
        b.qz = c * qz + ax * qy - ay * qx + az * qw;
        b.qw = c * qw - ax * qx - ay * qy - az * qz;
        const ql = Math.hypot(b.qx, b.qy, b.qz, b.qw);
        b.qx /= ql; b.qy /= ql; b.qz /= ql; b.qw /= ql;
      }
      const ad = 1 - 0.12 * h;
      b.wx *= ad; b.wy *= ad; b.wz *= ad;
    }
  }

  statics(bs, N, h, emit) {
    const lx0 = W.penX, lz0 = W.penZ;
    for (let i = 0; i < N; i++) {
      const b = bs[i], r = b.r;
      // floor
      if (b.y < r) {
        b.y = r;
        b.touch++;
        if (b.vy < 0) {
          const s = -b.vy;
          if (emit) this.emit(b, null, CAT_FLOOR, s, b.x, 0, b.z);
          b.vy = s > 0.35 ? s * E_FLOOR : 0;
        }
        // rolling: horizontal friction and spin toward rolling without slipping
        const k = Math.min(1, 0.3 * h);
        b.vx *= 1 - k * 0.6; b.vz *= 1 - k * 0.6;
        const rate = Math.min(1, 12 * h);
        b.wx += (b.vz / r - b.wx) * rate;
        b.wz += (-b.vx / r - b.wz) * rate;
        b.wy *= 1 - rate * 0.2;
      }
      // pen walls (inner faces). Walls are tall enough that nothing gets over the rim.
      const lx = lx0 - r, lz = lz0 - r;
      if (b.x > lx || b.x < -lx) {
        const sgn = b.x > 0 ? 1 : -1;
        b.x = sgn * lx; b.touch++;
        if (b.vx * sgn > 0) {
          const s = Math.abs(b.vx);
          if (emit) this.emit(b, null, CAT_GLASS, s, sgn * lx0, b.y, b.z);
          b.vx = -sgn * (s > 0.3 ? s * E_GLASS : 0);
          b.vy *= 0.97; b.vz *= 0.97;
        }
      }
      if (b.z > lz || b.z < -lz) {
        const sgn = b.z > 0 ? 1 : -1;
        b.z = sgn * lz; b.touch++;
        if (b.vz * sgn > 0) {
          const s = Math.abs(b.vz);
          if (emit) this.emit(b, null, CAT_GLASS, s, b.x, b.y, sgn * lz0);
          b.vz = -sgn * (s > 0.3 ? s * E_GLASS : 0);
          b.vx *= 0.97; b.vy *= 0.97;
        }
      }
    }
  }
}
