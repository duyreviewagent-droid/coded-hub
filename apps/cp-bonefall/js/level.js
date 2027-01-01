// Level generation: the cliff profile, collision slabs, and per-chunk rocks / obstacles / grass.
import { RNG, clampf, vadd, vsub, vmul, vnorm, vcross, add64, u64 } from './util.js';

export const PIECE = 40;

export class Level {
  constructor() { this.profile = []; this.boxes = []; this.baseZ = 0; this.height = 0; }
  /// Surface height at z (the profile is a function of z).
  surfaceY(z) {
    const p = this.profile;
    if (z <= p[0][0]) return p[0][1];
    let lo = 0, hi = p.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m][0] <= z) lo = m; else hi = m; }
    const a = p[lo], b = p[hi];
    const t = b[0] - a[0] < 1e-4 ? 1 : clampf((z - a[0]) / (b[0] - a[0]), 0, 1);
    return a[1] + (b[1] - a[1]) * t;
  }
  /// Distance from a point to the cliff surface in the z-y plane.
  surfaceDistance(pt) {
    const qx = pt[2], qy = pt[1];
    const p = this.profile;
    let best = 1e9;
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      if (Math.min(a[1], b[1]) > qy + best || Math.max(a[1], b[1]) < qy - best) continue;
      const abx = b[0] - a[0], aby = b[1] - a[1];
      let t = ((qx - a[0]) * abx + (qy - a[1]) * aby) / Math.max(abx * abx + aby * aby, 1e-6);
      t = clampf(t, 0, 1);
      const dx = a[0] + abx * t - qx, dy = a[1] + aby * t - qy;
      best = Math.min(best, Math.sqrt(dx * dx + dy * dy));
    }
    return best;
  }
  pieces(i) { const a = this.profile[i], b = this.profile[i + 1]; return Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / PIECE)); }
}

export function generateLevel(m, H) {
  const L = new Level();
  L.height = H;
  const rng = new RNG(m.seed * 7919 + Math.floor(H));
  const pts = [[-60, H], [0, H]];
  let y = H, z = 0, last = 0, first = true;
  while (y > 0.01) {
    let kind;
    if (first) { kind = 0; first = false; } else if (last === 2) kind = 0; else kind = rng.chance(m.slopeW === 0 ? 1 : 0.85) ? 2 : 0;
    const big = Math.exp(rng.range(Math.log(1.5), Math.log(H > 1000 ? 30 : 2)));
    if (kind === 0) {
      const ang = rng.range(86, 89.5) * Math.PI / 180;
      let dh = rng.range(m.segH[0], m.segH[1]) * (m.slopeW === 0 ? Math.min(big, 3) : big);
      dh = Math.min(dh, y);
      if (y - dh < 1.2) dh = y;
      z += dh / Math.tan(ang); y -= dh;
    } else {
      const len = m.slopeW === 0 ? rng.range(m.ledgeLen[0], m.ledgeLen[1]) : rng.range(2, 5);
      const tilt = rng.range(m.slopeW === 0 ? 10 : 28, m.slopeW === 0 ? 18 : 36) * Math.PI / 180;
      const dh = Math.min(y, len * Math.tan(tilt));
      z += len; y -= dh;
    }
    last = kind;
    pts.push([z, Math.max(0, y)]);
  }
  pts[pts.length - 1][1] = 0;
  L.baseZ = z;
  pts.push([z + Math.max(400, H * 0.3), 0]);
  L.profile = pts;

  const thick = 8;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dz = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.sqrt(dz * dz + dy * dy);
    if (len <= 0.01) continue;
    const d = [0, dy / len, dz / len];
    const n = [0, dz / len, -dy / len];
    const mid = [0, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2];
    const c = vsub(mid, vmul(n, thick / 2));
    L.boxes.push({ c, ax: [1, 0, 0], ay: n, az: d, h: [400, thick / 2, len / 2 + 0.04], bound: len / 2 + 450, rock: false });
  }
  return L;
}

const cap = (a, b, r, sharp = 0, hard = 1, wood = false) => ({ a, b, r, sharp, hard, wood });

/// Obstacle collision shapes (deterministic from the obstacle's seed; the visuals use the same numbers).
export function obstacleCapsules(o) {
  const r = new RNG(o.seed);
  const up = o.dir;
  const side = vnorm(vcross(up, Math.abs(up[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const fwd = vcross(side, up);
  const around = (a) => vadd(vmul(side, Math.cos(a)), vmul(fwd, Math.sin(a)));
  const out = [];
  const at = (h) => vadd(o.base, vmul(up, h));
  switch (o.kind) {
    case 'pine': {
      out.push(cap(o.base, at(o.len), o.r, 0, 0.9, true));
      const n = 5 + r.int(4);
      for (let k = 0; k < n; k++) {
        const h = 0.3 + 0.6 * k / n;
        const a = r.range(0, 6.28);
        const reach = (1 - h) * o.len * 0.32 + 0.3;
        const s = at(o.len * h);
        out.push(cap(s, vsub(vadd(s, vmul(around(a), reach)), vmul(up, reach * 0.25)), 0.07, 0.2, 0.8, true));
      }
      break;
    }
    case 'deadTree': {
      out.push(cap(o.base, at(o.len), o.r, 0, 0.95, true));
      const n = 4 + r.int(4);
      for (let k = 0; k < n; k++) {
        const h = r.range(0.35, 0.95);
        const a = r.range(0, 6.28);
        const reach = r.range(0.8, 2.2);
        const s = at(o.len * h);
        out.push(cap(s, vadd(s, vmul(vadd(vmul(around(a), 0.8), vmul(up, 0.6)), reach)), 0.06, 0.9, 0.9, true));
      }
      break;
    }
    case 'stake':
      out.push(cap(o.base, at(o.len), o.r, 1.6, 1, true));
      break;
    case 'cactus': {
      out.push(cap(o.base, at(o.len), o.r, 0.9, 0.7));
      const n = 1 + r.int(2);
      for (let k = 0; k < n; k++) {
        const a = r.range(0, 6.28) + k * 3;
        const h = r.range(0.35, 0.65) * o.len;
        const s = at(h);
        const e = vadd(s, vmul(around(a), o.r * 2.2));
        out.push(cap(s, e, o.r * 0.7, 0.9, 0.7));
        out.push(cap(e, vadd(e, vmul(up, r.range(0.8, 1.6))), o.r * 0.7, 0.9, 0.7));
      }
      break;
    }
    case 'icicle': case 'rockSpike':
      for (let k = 0; k < 3; k++) {
        const t0 = k / 3, t1 = (k + 1) / 3;
        out.push(cap(at(o.len * t0), at(o.len * t1), o.r * (1 - t0) * 0.85 + 0.03, k === 2 ? 1.5 : 0.6, o.kind === 'icicle' ? 1.3 : 1.2));
      }
      break;
    case 'crystal': {
      const n = 3 + r.int(3);
      for (let k = 0; k < n; k++) {
        const d = vnorm(vadd(up, vmul(around(r.range(0, 6.28)), k === 0 ? 0.1 : r.range(0.3, 0.8))));
        const len = o.len * (k === 0 ? 1 : r.range(0.4, 0.8));
        const rr = o.r * (k === 0 ? 1 : r.range(0.5, 0.8));
        out.push(cap(o.base, vadd(o.base, vmul(d, len * 0.8)), rr, 0.8, 1.4));
        out.push(cap(vadd(o.base, vmul(d, len * 0.8)), vadd(o.base, vmul(d, len)), rr * 0.4, 1.6, 1.4));
      }
      break;
    }
  }
  return out;
}

export const isGrassy = (c) => c[1] > c[0] * 1.12 && c[1] > c[2] * 1.2;

/// Rocks, obstacles and grass on one piece of one segment. Deterministic, so chunks can be rebuilt any time.
export function buildChunk(L, m, i, k) {
  const c = { rocks: [], obstacles: [], capsules: [], grass: [] };
  const p = L.profile;
  if (i < 0 || i >= p.length - 1) return c;
  const seed = m.seed * 31 + i * 1000003 + k * 7919 + Math.floor(L.height);
  const rng = new RNG(seed);
  const a = p[i], b = p[i + 1];
  const dz = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.sqrt(dz * dz + dy * dy);
  if (len <= 0.01) return c;
  const n = [0, dz / len, -dy / len];
  const t0 = k * PIECE / len, t1 = Math.min(1, (k + 1) * PIECE / len);
  const pl = (t1 - t0) * len;
  const isTop = i === 0, isGround = i === p.length - 2;
  const steep = Math.abs(dy) / len;
  const at = (t, x) => [x, a[1] + dy * t, a[0] + dz * t];
  const rock = (pp, r, embed) => {
    const ang = rng.range(0, 6.28);
    const ax = vnorm(vadd([rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)], [0, 0.01, 0]));
    const rp = { c: vadd(pp, vmul(n, r * embed)), r, variant: rng.int(6), axis: ax, angle: ang };
    c.rocks.push(rp);
    c.capsules.push(cap(rp.c, rp.c, r * 0.9, m.sharp, 1));
  };
  if (!isTop) {
    const dens = m.rockDensity * (isGround ? 1.2 : 1) * (steep > 0.95 ? 0.5 : 1);
    const nIn = Math.floor(pl * 20 * dens * 1.6 + rng.float());
    const nOut = Math.floor(pl * 60 * dens * 0.5 + rng.float());
    for (let j = 0; j < nIn + nOut; j++) {
      const x = j < nIn ? rng.range(-10, 10) : (rng.chance(0.5) ? 1 : -1) * rng.range(10, 40);
      const r = rng.range(m.rockSize[0], m.rockSize[1]) * (steep > 0.95 ? 0.8 : 1) * (j < nIn ? 1 : 1.3);
      // argument evaluation order matches Swift: position first, then radius, then embed
      const pos = at(rng.range(t0, t1), x);
      rock(pos, r, steep > 0.6 ? rng.range(-0.05, 0.25) : rng.range(0.1, 0.45));
    }
    if (steep > 0.8) {
      const cnt = Math.floor(pl * (0.4 + m.rockDensity * 3) + rng.float());
      for (let q = 0; q < cnt; q++) {
        const r = rng.range(0.8, 2.4);
        const t = rng.range(t0, t1), x = rng.range(-18, 18);
        rock(at(t, x), r, -rng.range(0.45, 0.7));
      }
    }
    for (const [kind, d] of m.obstacles) {
      if (steep > 0.85 && kind === 'cactus') continue;
      const onWall = steep > 0.85;
      const cnt = Math.floor(pl * 30 * d * (onWall ? 0.8 : 1) + rng.float());
      for (let q = 0; q < cnt; q++) {
        const x = rng.chance(0.75) ? rng.range(-9, 9) : rng.range(-25, 25);
        const base = at(rng.range(t0, t1), x);
        let dir, ln, r;
        switch (kind) {
          case 'pine': dir = vnorm(vadd([0, 1, 0], vmul(n, onWall ? 1.3 : 0.15))); ln = rng.range(onWall ? 4 : 6, onWall ? 9 : 13); r = rng.range(0.18, 0.32); break;
          case 'deadTree': dir = vnorm(vadd(vadd([0, 1, 0], vmul(n, onWall ? 1.3 : 0.25)), [rng.range(-0.2, 0.2), 0, 0])); ln = rng.range(4, 9); r = rng.range(0.14, 0.26); break;
          case 'stake': { const j1 = rng.range(-0.3, 0.3), j2 = rng.range(-0.2, 0.2); dir = vnorm(vadd(vadd(vmul(n, 0.8), [0, 0.6, 0]), [j1, 0, j2])); ln = rng.range(1.2, 2.4); r = rng.range(0.06, 0.1); break; }
          case 'cactus': dir = [0, 1, 0]; ln = rng.range(2.5, 5); r = rng.range(0.25, 0.4); break;
          case 'icicle': dir = vnorm(vadd(vadd(n, [0, 0.5, 0]), [rng.range(-0.3, 0.3), 0, 0])); ln = rng.range(2, 6); r = rng.range(0.3, 0.8); break;
          case 'rockSpike': dir = vnorm(vadd(vadd(n, [0, 0.4, 0]), [rng.range(-0.3, 0.3), 0, 0])); ln = rng.range(1.5, 4.5); r = rng.range(0.3, 0.8); break;
          case 'crystal': dir = vnorm(vadd(n, [0, 0.3, 0])); ln = rng.range(1.5, 4.5); r = rng.range(0.2, 0.5); break;
        }
        const yaw = rng.range(0, 6.28);
        const o = { kind, base: vsub(base, vmul(dir, 0.2)), dir, len: ln, r, yaw, seed: rng.next() };
        c.obstacles.push(o);
        for (const cc of obstacleCapsules(o)) c.capsules.push(cc);
      }
    }
  }
  const grassy = isGrassy(m.top), groundGrassy = isGrassy(m.ground);
  if (steep < 0.72 && ((isGround && groundGrassy) || (!isGround && grassy))) {
    const tint = isGround ? m.ground : m.top;
    const cnt = Math.floor(pl * 60 * (isTop ? 0.9 : 0.8));
    for (let q = 0; q < cnt; q++) {
      const x = rng.chance(0.7) ? rng.range(-14, 14) : rng.range(-30, 30);
      c.grass.push([vsub(at(rng.range(t0, t1), x), vmul(n, 0.02)), tint]);
    }
  }
  return c;
}

export { add64, u64 };
