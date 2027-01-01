// Skyline Blueprint — game rules for the browser version.
// A straight port of Sources/Sim.swift + the Escape city from Sources/Levels.swift,
// so the web city is the same city Mac and iPad players see in online rooms.

/** parts of each kind in your inventory (and blueprint) when a run starts */
export const START_PARTS = 5;

// ---------------------------------------------------------------- vectors
export const V = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const add = (a, b) => V(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a, b) => V(a.x - b.x, a.y - b.y, a.z - b.z);
export const mul = (a, s) => V(a.x * s, a.y * s, a.z * s);
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a) => Math.hypot(a.x, a.y, a.z);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const hlen = (a) => Math.hypot(a.x, a.z);
export const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const norm = (a) => { const l = len(a) || 1; return V(a.x / l, a.y / l, a.z / l); };
export const flat = (a) => V(a.x, 0, a.z);
export const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
export const approach = (v, t, s) => (v < t ? Math.min(v + s, t) : Math.max(v - s, t));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const v2 = (x, z) => ({ x, z });
const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function segDist(p, a, b) {
  const ab = sub(b, a), l2 = dot(ab, ab);
  const t = l2 < 1e-9 ? 0 : clamp(dot(sub(p, a), ab) / l2, 0, 1);
  return [dist(p, add(a, mul(ab, t))), t];
}

// ---------------------------------------------------------------- RNG (same xorshift as the Swift game)
const M64 = (1n << 64n) - 1n;
export class RNG {
  constructor(seed) { this.s = ((BigInt(seed) * 0x9E3779B97F4A7C15n) & M64) | 1n; }
  next() {
    let s = this.s;
    s ^= (s << 13n) & M64; s ^= s >> 7n; s ^= (s << 17n) & M64;
    this.s = s; return s;
  }
  f() { return Number(this.next() % 1000000n) / 1000000; }
  r(a, b) { return a + (b - a) * this.f(); }
  i(n) { return Number(this.next() % BigInt(Math.max(n, 1))); }
  chance(p) { return this.f() < p; }
}
const F = Math.fround;
const rnd = (x) => Math.sign(x) * Math.round(Math.abs(x)); // Swift .rounded(): half away from zero

// ---------------------------------------------------------------- parts
export const KIND = { beam: 0, walkway: 1, ladder: 2, zip: 3, platform: 4 };
export const KINDS = [
  { shopBase: 120, plural: "steel beams", title: "STEEL BEAM", perM: 150, base: 0, maxLen: 8, minLen: 0.75, width: 0.45, price: "$150/m · max 8 m", blurb: "Narrow red I-beam. Cheap and strong — mind your footing." },
  { shopBase: 180, plural: "walkways", title: "WALKWAY", perM: 240, base: 0, maxLen: 8, minLen: 0.75, width: 1.3, price: "$240/m · railings", blurb: "Wide steel deck with handrails. You can't fall off it." },
  { shopBase: 100, plural: "ladders", title: "LADDER", perM: 80, base: 0, maxLen: 10, minLen: 1, width: 0.56, price: "$80/m · max 10 m", blurb: "Climb walls. Put it against a wall. Ladders stack." },
  { shopBase: 300, plural: "zip lines", title: "ZIP LINE", perM: 15, base: 300, maxLen: 30, minLen: 2, width: 0.05, price: "$300 + $15/m", blurb: "Ride from a high point to a low one. Poles go up on roofs." },
  { shopBase: 160, plural: "wall platforms", title: "WALL PLATFORM", perM: 0, base: 380, maxLen: 0, minLen: 0, width: 2.0, price: "$380 · 2×2 m ledge", blurb: "A ledge bolted to a wall. Anchor beams and ladders to it." },
];
export const POWERS = [
  { title: "SPEED BOOST", blurb: "Run 60% faster", dur: 20, color: [0.25, 1.0, 0.4], glyph: "»" },
  { title: "SUPER JUMP", blurb: "Jump twice as high", dur: 20, color: [0.25, 0.6, 1.0], glyph: "▲" },
  { title: "FEATHER FALL", blurb: "Float down — no fall damage", dur: 25, color: [0.75, 0.55, 1.0], glyph: "~" },
  { title: "COIN MAGNET", blurb: "Coins fly to you from 7 m", dur: 30, color: [1.0, 0.25, 0.35], glyph: "U" },
  { title: "DOUBLE COINS", blurb: "Every coin counts twice", dur: 30, color: [1.0, 0.5, 0.05], glyph: "×2" },
];
export const PW = { speed: 0, jump: 1, feather: 2, magnet: 3, double: 4 };
export const G = { pad: 0, crate: 1, vending: 2 };
export const VEND_PRICE = 75, PAD_LAUNCH = 17;
export const LIFT_SPEED = 1.4, LIFT_WAIT = 3;
export const CLIMB_UP = 3.4, CLIMB_SLIDE = 6.0, LUNGE_SPEED = 9.0;
export const POLE_H = 3.0, HANG = 2.05, MAX_WALK_SLOPE = 50 * Math.PI / 180, CANTILEVER = 3.0, REACH = 25;

export class Box {
  constructor(minX, minZ, maxX, maxZ, top, style = 0, gameplay = true, bottom = 0) {
    Object.assign(this, { minX, minZ, maxX, maxZ, top, style, gameplay, bottom });
  }
  dist(p) {
    const dx = Math.max(this.minX - p.x, 0, p.x - this.maxX), dz = Math.max(this.minZ - p.z, 0, p.z - this.maxZ), dy = Math.max(this.bottom - p.y, 0, p.y - this.top);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  contains(p, inset) {
    return p.x > this.minX + inset && p.x < this.maxX - inset && p.z > this.minZ + inset && p.z < this.maxZ - inset && p.y < this.top - inset && p.y > this.bottom + inset;
  }
  get w() { return this.maxX - this.minX; }
  get d() { return this.maxZ - this.minZ; }
}

function axisAngle(axis, ang, v) { // rotate v around unit axis (Rodrigues)
  const c = Math.cos(ang), s = Math.sin(ang), k = axis;
  const cr = V(k.y * v.z - k.z * v.y, k.z * v.x - k.x * v.z, k.x * v.y - k.y * v.x);
  return add(add(mul(v, c), mul(cr, s)), mul(k, dot(k, v) * (1 - c)));
}

export class Part {
  constructor(id, kind, a, b) {
    this.id = id; this.kind = kind; this.a = a; this.b = b;
    this.n = V(-1, 0, 0); this.poleA = false; this.poleB = false;
    this.built = false; this.status = "ok"; this.comp = -1; this.load = 0; this.creaked = false; this.sag = 0; this.pivot = V();
    this.falling = false; this.gone = false; this.fixed = false; this.fallVel = V(); this.fallSpin = 0; this.fallAngle = 0; this.fallAxis = V(0, 0, 1); this.fallOff = V();
  }
  copy(id) { const p = new Part(id, this.kind, this.a, this.b); p.n = this.n; p.poleA = this.poleA; p.poleB = this.poleB; return p; }
  get K() { return KINDS[this.kind]; }
  get ra() { return add(this.a, V(0, this.poleA ? POLE_H : 0, 0)); }
  get rb() { return add(this.b, V(0, this.poleB ? POLE_H : 0, 0)); }
  get length() { return this.kind === KIND.zip ? dist(this.ra, this.rb) : this.kind === KIND.platform ? 2 : dist(this.a, this.b); }
  get sagDepth() { return this.kind === KIND.zip ? dist(this.ra, this.rb) * 0.02 : 0; }
  get active() { return this.built && !this.falling && !this.gone; }
  get center() { return this.kind === KIND.platform ? add(this.a, this.n) : mul(add(this.a, this.b), 0.5); }
  get tangent() { return V(-this.n.z, 0, this.n.x); }
  ropePoint(t) { const p = add(this.ra, mul(sub(this.rb, this.ra), t)); p.y -= this.sagDepth * 4 * t * (1 - t); return p; }
  ropeParam(p) {
    const ra = this.ra, rb = this.rb;
    const dx = rb.x - ra.x, dz = rb.z - ra.z, qx = p.x - ra.x, qz = p.z - ra.z;
    const l2 = dx * dx + dz * dz, t = (qx * dx + qz * dz) / Math.max(l2, 1e-6);
    return [t, Math.hypot(qx - dx * t, qz - dz * t)];
  }
  xf(p) {
    let q = V(p.x, p.y, p.z);
    if (this.sag !== 0) q.y -= this.sag * hdist(q, this.pivot);
    if (this.falling) { const c = this.center; q = add(add(c, axisAngle(this.fallAxis, this.fallAngle, sub(q, c))), this.fallOff); }
    return q;
  }
  get A() { return this.xf(this.a); }
  get B() { return this.xf(this.b); }
  get slopeAngle() { return Math.atan2(Math.abs(this.b.y - this.a.y), Math.max(hdist(this.a, this.b), 1e-4)); }
  get walkable() {
    if (!this.active) return false;
    if (this.kind === KIND.beam || this.kind === KIND.walkway) return this.slopeAngle <= MAX_WALK_SLOPE && hdist(this.a, this.b) > 0.3;
    return this.kind === KIND.platform;
  }
  get bottom() { return Math.min(this.A.y, this.B.y); }
  get top() { return Math.max(this.A.y, this.B.y); }
  get ladderStand() { return add(V(this.a.x, 0, this.a.z), mul(this.n, 0.35)); }
  surfaceY(x, z, margin) {
    if (this.kind === KIND.beam || this.kind === KIND.walkway) {
      const A = this.A, B = this.B;
      const dx = B.x - A.x, dz = B.z - A.z, qx = x - A.x, qz = z - A.z;
      const l2 = dx * dx + dz * dz;
      if (l2 <= 1e-4) return null;
      const t = (qx * dx + qz * dz) / l2;
      if (t < -0.03 || t > 1.03) return null;
      if (Math.hypot(qx - dx * t, qz - dz * t) > this.K.width / 2 + margin) return null;
      return A.y + (B.y - A.y) * clamp(t, 0, 1);
    }
    if (this.kind === KIND.platform) {
      const c = this.xf(this.center), q = sub(V(x, 0, z), c);
      const u = dot(q, this.n), w = dot(q, this.tangent);
      if (Math.abs(u) > 1 + margin || Math.abs(w) > 1 + margin) return null;
      return c.y;
    }
    return null;
  }
  bodyDist(p) {
    if (this.kind === KIND.platform) {
      const q = sub(p, this.center);
      const u = Math.max(Math.abs(dot(q, this.n)) - 1, 0), w = Math.max(Math.abs(dot(q, this.tangent)) - 1, 0), h = Math.abs(q.y);
      return Math.sqrt(u * u + w * w + h * h);
    }
    if (this.kind === KIND.zip) return segDist(p, this.ra, this.rb)[0];
    return segDist(p, this.a, this.b)[0];
  }
  get endpoints() { return this.kind === KIND.platform ? [this.a, add(this.center, this.n)] : [this.a, this.b]; }
}

// ---------------------------------------------------------------- the Escape city
export const LEVEL = (() => {
  const r = new RNG(20261114);
  const NX = 5, NZ = 5, BW = 56, BD = 48, ST = 14;
  const bs = [], blockOf = [], blocks = [];
  let towerIdx = -1, podiumIdx = -1;
  const cx = (NX - 1) / 2, cz = (NZ - 1) / 2;
  const B = (x, z, w, d, h, style) => ({ x, z, w, d, h, style });
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x0 = i * (BW + ST), z0 = j * (BD + ST), bi = blocks.length;
    blocks.push({ x: x0, z: z0, w: BW, d: BD });
    if (i === (NX >> 1) && j === (NZ >> 1)) {
      podiumIdx = bs.length; bs.push(B(x0, z0, BW, BD, 34, 3)); blockOf.push(bi);
      towerIdx = bs.length; bs.push(B(x0 + BW / 2 - 11, z0 + BD / 2 - 11, 22, 22, 190, 2)); blockOf.push(bi);
      continue;
    }
    const centre = F(1 - Math.min(1, F(F(Math.hypot(i - cx, j - cz)) / 3)));
    const base = F(F(26 + F(r.r(0, 16))) + F(centre * 22));
    const gapZ = [0, 0, 1.5, 2.5, 3.5];
    const gz = gapZ[r.i(gapZ.length)];
    const dF = rnd(F(r.r(18, 26)));
    const rows = [[z0, dF], [z0 + dF + gz, BD - dF - gz]];
    for (const [rz, rd] of rows) {
      let x = x0;
      let h = F(base + F(r.r(-5, 5)));
      while (x < x0 + BW - 0.1) {
        let w = rnd(F(r.r(9, 18)));
        if (x0 + BW - (x + w) < 7) w = x0 + BW - x;
        if (r.chance(0.25)) h = F(h + F(r.r(-8, 8))); else h = F(h + F(r.r(-3, 3)));
        h = Math.min(Math.max(h, 18), 80);
        let hh = h;
        if (r.chance(0.08)) hh = Math.min(F(h + F(r.r(12, 35))), 110);
        bs.push(B(x, rz, w, rd, rnd(F(hh * 2)) / 2, r.i(5))); blockOf.push(bi);
        const gaps = [0, 0, 0, 1.5, 2.5, 3.5, 4.5];
        x += w + gaps[r.i(gaps.length)];
        if (x0 + BW - x < 5) break;
      }
    }
  }
  const centerOf = (b) => v2(b.x + b.w / 2, b.z + b.d / 2);
  const inBlock = (k) => bs.map((_, i) => i).filter((i) => blockOf[i] === k);
  const first = inBlock(0).sort((a, b) => bs[a].h - bs[b].h);
  const sb = bs[first[first.length >> 1]];
  const start = centerOf(sb);
  const names = ["DOOR FRAME", "DOOR PANEL", "LOCK & HINGES"];
  const pieces = [];
  for (const [n, k] of [[0, NX - 1], [1, NX * (NZ - 1)], [2, NX * NZ - 1]]) {
    const ids = inBlock(k);
    let t = ids[0];
    for (const i of ids) if (bs[i].h > bs[t].h) t = i; // Swift max(by:) keeps the first of equal maxima
    const c = centerOf(bs[t]);
    pieces.push({ p: V(c.x, bs[t].h, c.z), name: names[n] });
  }
  const tw = bs[towerIdx];
  const doorSlot = V(tw.x + tw.w / 2, bs[podiumIdx].h, tw.z);
  const washers = [{ p: V(start.x, sb.h, start.z + 2.6), n: V(0, 0, -1) }];
  for (let k = 1; k < blocks.length; k++) {
    if (k === NX * (NZ >> 1) + (NX >> 1)) { washers.push({ p: V(doorSlot.x - 7, doorSlot.y, doorSlot.z - 6), n: V(0, 0, -1) }); continue; }
    const cands = inBlock(k).filter((i) => bs[i].w >= 9 && bs[i].d >= 9);
    if (!cands.length) continue;
    const b = bs[cands[r.i(cands.length)]];
    const dirs = [V(0, 0, -1), V(0, 0, 1), V(-1, 0, 0), V(1, 0, 0)];
    const n = dirs[r.i(4)];
    const c = centerOf(b);
    washers.push({ p: V(c.x - n.x * 1.5, b.h, c.z - n.z * 1.5), n });
  }
  const g = new RNG(4242);
  const powers = [], gadgets = [];
  const freeSpot = (p, d) => !washers.some((w) => d2(w.p, p) < 3.4) && !pieces.some((w) => d2(w.p, p) < 3) && d2(p, start) > 2.2
    && !powers.some((w) => d2(w.p, p) < d) && !gadgets.some((w) => d2(w.p, p) < d) && !(d2(p, doorSlot) < 8);
  const onRoof = (b, p, m = 1.6) => v2(Math.min(Math.max(p.x, b.x + m), b.x + b.w - m), Math.min(Math.max(p.z, b.z + m), b.z + b.d - m));
  const spot = (b, m) => v2(b.x + m + F(g.r(0, Math.max(b.w - 2 * m, 0))), b.z + m + F(g.r(0, Math.max(b.d - 2 * m, 0))));
  { const q = onRoof(sb, v2(start.x + 4, start.z - 1.6)); powers.push({ kind: PW.speed, p: V(q.x, sb.h + 1.1, q.z) }); }
  for (const [k, ox, oz] of [[G.crate, 3, -4.5], [G.vending, 7.5, 0], [G.pad, 2.5, 5.5]]) {
    const q = onRoof(sb, v2(start.x + ox, start.z + oz), k === G.pad ? 1.4 : 1.2);
    gadgets.push({ kind: k, p: V(q.x, sb.h, q.z), rot: k === G.vending ? 3 : 0, value: 60 });
  }
  const shuffled = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = g.i(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  for (let k = 0; k < blocks.length; k++) {
    const ids = inBlock(k).filter((i) => i !== towerIdx);
    const roomy = ids.filter((i) => bs[i].w > 7 && bs[i].d > 7);
    if (!roomy.length) continue;
    let placed = 0, tries = 0;
    while (placed < 2 && tries < 40) {
      tries++;
      const b = bs[roomy[g.i(roomy.length)]];
      const p = spot(b, 2.2);
      if (!freeSpot(p, 3.5) || powers.some((w) => d2(w.p, p) < 22)) continue;
      powers.push({ kind: g.i(5), p: V(p.x, b.h + 1.1, p.z) }); placed++;
    }
    let padDone = false;
    outer: for (const i of shuffled(ids)) {
      if (!(bs[i].w > 5 && bs[i].d > 5)) continue;
      for (const j of ids) {
        if (j === i) continue;
        const a = bs[i], b = bs[j], rise = b.h - a.h;
        if (!(rise > 2.5 && rise < 6.2)) continue;
        const zo0 = Math.max(a.z, b.z), zo1 = Math.min(a.z + a.d, b.z + b.d), xo0 = Math.max(a.x, b.x), xo1 = Math.min(a.x + a.w, b.x + b.w);
        let p = null;
        if (zo1 - zo0 > 3 && Math.abs(b.x - (a.x + a.w)) < 3) p = v2(a.x + a.w - 2.0, (zo0 + zo1) / 2);
        else if (zo1 - zo0 > 3 && Math.abs(a.x - (b.x + b.w)) < 3) p = v2(a.x + 2.0, (zo0 + zo1) / 2);
        else if (xo1 - xo0 > 3 && Math.abs(b.z - (a.z + a.d)) < 3) p = v2((xo0 + xo1) / 2, a.z + a.d - 2.0);
        else if (xo1 - xo0 > 3 && Math.abs(a.z - (b.z + b.d)) < 3) p = v2((xo0 + xo1) / 2, a.z + 2.0);
        if (p && freeSpot(p, 3.5)) { gadgets.push({ kind: G.pad, p: V(p.x, a.h, p.z), rot: 0, value: 0 }); padDone = true; break outer; }
      }
    }
    if (!padDone) {
      const b = bs[roomy[g.i(roomy.length)]];
      const p = spot(b, 2.2);
      if (freeSpot(p, 3.5)) gadgets.push({ kind: G.pad, p: V(p.x, b.h, p.z), rot: 0, value: 0 });
    }
    const want = [G.crate, G.crate, G.crate];
    if (k % 2 === 0) want.push(G.vending);
    for (const kind of want) {
      for (let t = 0; t < 12; t++) {
        const b = bs[roomy[g.i(roomy.length)]];
        const p = spot(b, 1.6);
        if (!freeSpot(p, 3.4)) continue;
        gadgets.push({ kind, p: V(p.x, b.h, p.z), rot: g.i(4), value: [40, 60, 80, 120, 150][g.i(5)] });
        break;
      }
    }
  }
  let coins = [];
  const clear = (p) => !washers.some((w) => d2(w.p, p) < 2.6) && !pieces.some((w) => d2(w.p, p) < 2) && d2(p, start) > 1.5
    && !powers.some((w) => d2(w.p, p) < 1.6) && !gadgets.some((w) => d2(w.p, p) < (w.kind === G.pad ? 1.4 : 1.5));
  bs.forEach((b, bi) => {
    if (bi === towerIdx) return;
    const area = b.w * b.d;
    const n = bi === podiumIdx ? 14 : Math.min(Math.max(Math.trunc(area / 45), 2), 9);
    const alongX = b.w >= b.d;
    const lane = F(r.r(0.3, 0.7));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const x = alongX ? b.x + 1.2 + (b.w - 2.4) * t : b.x + b.w * lane;
      const z = alongX ? b.z + b.d * lane : b.z + 1.2 + (b.d - 2.4) * t;
      if (!clear(v2(x, z))) continue;
      coins.push({ p: V(x, b.h + 1.0, z), value: r.chance(0.12) ? 25 : 10 });
    }
  });
  for (let i = 0; i < bs.length; i++) {
    if (i === towerIdx || i === podiumIdx) continue;
    for (let j = 0; j < bs.length; j++) {
      if (j === i || j === towerIdx) continue;
      const a = bs[i], b = bs[j];
      const zo0 = Math.max(a.z, b.z), zo1 = Math.min(a.z + a.d, b.z + b.d);
      const gx = b.x - (a.x + a.w);
      if (gx > 2 && gx < 15 && zo1 - zo0 > 3 && r.chance(gx > 8 ? 0.5 : 0.35))
        coins.push({ p: V(a.x + a.w + gx / 2, Math.max(a.h, b.h) + 1.3, (zo0 + zo1) / 2), value: gx > 8 ? 75 : 50 });
      const xo0 = Math.max(a.x, b.x), xo1 = Math.min(a.x + a.w, b.x + b.w);
      const gzz = b.z - (a.z + a.d);
      if (gzz > 2 && gzz < 15 && xo1 - xo0 > 3 && r.chance(gzz > 8 ? 0.5 : 0.35))
        coins.push({ p: V((xo0 + xo1) / 2, Math.max(a.h, b.h) + 1.3, a.z + a.d + gzz / 2), value: gzz > 8 ? 75 : 50 });
    }
  }
  coins = coins.filter((c) => !gadgets.some((gd) => gd.kind !== G.pad && d2(gd.p, c.p) < 1.7));
  const shop = [];
  const kinds = [0, 0, 0, 2, 2, 1, 4, 4, 3];
  blocks.forEach((bl, k) => {
    const sides = [0, 1, 2, 3];
    for (let n = 0; n < 2; n++) {
      const si = sides.splice(r.i(sides.length), 1)[0];
      const t = F(r.r(0.2, 0.8));
      let kind = kinds[r.i(kinds.length)];
      if (k === 0) kind = si % 2 === 0 ? KIND.beam : KIND.ladder;
      let p, face;
      // NB: the Swift block is SIMD4(x, z, w, d) and reads .x .y .z .w — so "bl.z" there is the width
      if (si === 0) { p = V(bl.x + bl.w * t, 0.18, bl.z - 1.7); face = V(0, 0, -1); }
      else if (si === 1) { p = V(bl.x + bl.w + 1.7, 0.18, bl.z + bl.d * t); face = V(1, 0, 0); }
      else if (si === 2) { p = V(bl.x + bl.w * t, 0.18, bl.z + bl.d + 1.7); face = V(0, 0, 1); }
      else { p = V(bl.x - 1.7, 0.18, bl.z + bl.d * t); face = V(-1, 0, 0); }
      shop.push({ kind, p, face });
    }
  });
  for (const bl of blocks) {
    const out = 1.8;
    const edges = [[V(bl.x, 0, bl.z - out), V(1, 0, 0), bl.w], [V(bl.x + bl.w + out, 0, bl.z), V(0, 0, 1), bl.d], [V(bl.x, 0, bl.z + bl.d + out), V(1, 0, 0), bl.w], [V(bl.x - out, 0, bl.z), V(0, 0, 1), bl.d]];
    for (const [o, d, len] of edges) {
      for (let t = 6; t < len - 3; t += 9) {
        const p = V(o.x + d.x * t, 0, o.z + d.z * t);
        if (!shop.some((it) => d2(it.p, p) < 2.8)) coins.push({ p: V(p.x, 1.18, p.z), value: 5 });
      }
    }
  }
  return {
    buildings: bs, start, goal: v2(doorSlot.x, doorSlot.z - 0.5), goalDir: V(0, 0, 1), budget: 400,
    coins, shop, pieces, washers, doorSlot, doorN: V(0, 0, -1), towerIdx, podiumIdx, blocks, powers, gadgets,
    mapMax: v2(NX * (BW + ST) - ST, NZ * (BD + ST) - ST), wind: V(),
  };
})();

// ---------------------------------------------------------------- simulation
export const MODE_LIST = ["ground", "air", "climb", "zip", "mantle", "stagger", "dead", "exit", "wash"];

export function defaultMods() { return { gravityK: 1, speedK: 1, deathDrop: 7.5, hardDrop: 4.2, priceK: 1, coinK: 1, infinite: false }; }

export class Sim {
  constructor() {
    const L = (this.level = LEVEL);
    this.mods = defaultMods();
    this.boxes = L.buildings.map((d) => new Box(d.x, d.z, d.x + d.w, d.z + d.d, d.h, d.style, true));
    this.propBoxes = []; this.roofProps = []; this.solids = []; this.walks = []; this.pileBoxes = []; this.spawn = null; this.spawnYaw = 0; this.stairs = []; this.lifts = []; this.cars = []; this.walls = []; this.washerTouched = false; this.lastWalk = null; this.lungeT = 0;
    this.owned = [START_PARTS, START_PARTS, START_PARTS, START_PARTS, START_PARTS]; this.purchases = 0; this.shopSpent = 0; this.stolen = 0;
    this.piecesGot = L.pieces.map(() => false); this.doorBuilt = false; this.checkpoint = 0; this.washT = 0;
    this.paidSum = [0, 0, 0, 0, 0]; this.boughtN = [0, 0, 0, 0, 0];
    this.powerCD = L.powers.map(() => 0); this.crateBroken = L.gadgets.map(() => false);
    this.padLift = 0; this.airJumps = 1; this.flipT = 0; this.padCD = 0; this.powerT = [0, 0, 0, 0, 0];
    this.parts = []; this.nextId = 1; this.bonus = 0; this.coinsTaken = L.coins.map(() => false);
    this.t = 0; this.events = []; this.deaths = 0;
    const gb = this.boxes.filter((b) => L.goal.x >= b.minX && L.goal.x <= b.maxX && L.goal.z >= b.minZ && L.goal.z <= b.maxZ).map((b) => b.top);
    this.goal = V(L.goal.x, gb.length ? Math.max(...gb) : 40, L.goal.z);
    this.goalDir = L.goalDir;
    this.r = 0.3; this.H = 1.75;
    this.pos = V(); this.vel = V(); this.mode = "ground"; this.yaw = Math.PI / 2;
    this.ground = { y: 0, metal: false, partId: -1 };
    this.coyote = 0; this.jumpBuf = 0; this.peakY = 0; this.ladderId = -1; this.zipId = -1;
    this.zipSpeed = 0; this.zipT = 0; this.zipAge = 0;
    this.mantleFrom = V(); this.mantleTo = V(); this.mantleT = 0; this.mantleDur = 0.4;
    this.staggerT = 0; this.deadT = 0; this.deathReason = ""; this.exitT = 0;
    this.stepDist = 0; this.climbDist = 0; this.runPhase = 0; this.climbPhase = 0; this.landKick = 0; this.elapsed = 0;
    this.genProps(); this.genGround(); this.genZips(); this.rebuildSolids(); this.resetPlayer();
  }
  // street level: sidewalks are safe, fire escapes climb the street face of a few buildings per block
  genGround() {
    const L = this.level;
    const mx = L.mapMax.x, mz = L.mapMax.z;
    this.walls.push(new Box(-12, -12, mx + 12, mz + 12, 0, 0, false, -1));
    this.walls.push(new Box(-13, -13, -12, mz + 13, 300, 0, false));
    this.walls.push(new Box(mx + 12, -13, mx + 13, mz + 13, 300, 0, false));
    this.walls.push(new Box(-13, -13, mx + 13, -12, 300, 0, false));
    this.walls.push(new Box(-13, mz + 12, mx + 13, mz + 13, 300, 0, false));
    const xs = [-7].concat([...new Set(L.blocks.map((b) => b.x))].sort((a, b) => a - b).map((x) => x + L.blocks[0].w + 7));
    const zs = [-7].concat([...new Set(L.blocks.map((b) => b.z))].sort((a, b) => a - b).map((z) => z + L.blocks[0].d + 7));
    let kk = 0;
    for (const [lines, alongX] of [[zs, true], [xs, false]]) {
      const lo = -40, hi = (alongX ? mx : mz) + 40;
      for (const line of lines) for (let lane = 0; lane < 2; lane++) {
        const dir = lane === 0 ? 1 : -1;
        for (let c = 0; c < 2; c++) {
          const speed = F(8 + ((kk * 37) % 50) / 10);
          const offset = (kk * 97 + c * 151) % Math.trunc(hi - lo);
          this.cars.push({ alongX, line: line + (lane === 0 ? 1.8 : -1.8) * (alongX ? 1 : -1), dir, speed, offset, lo, hi });
          kk++;
        }
      }
    }
    for (const it of L.shop) {
      const alongX = Math.abs(it.face.z) > 0.5, hw = alongX ? 1.2 : 0.7, hd = alongX ? 0.7 : 1.2;
      this.pileBoxes.push(new Box(F(it.p.x - hw), F(it.p.z - hd), F(it.p.x + hw), F(it.p.z + hd), 1.05, 0, false, 0.18));
    }
    for (const bl of L.blocks) this.walks.push(new Box(bl.x - 3, bl.z - 3, bl.x + bl.w + 3, bl.z + bl.d + 3, 0.18, 0, false));
    const startB = this.boxes.findIndex((b) => L.start.x >= b.minX && L.start.x <= b.maxX && L.start.z >= b.minZ && L.start.z <= b.maxZ);
    L.blocks.forEach((bl, k) => {
      const ids = this.boxes.map((_, i) => i).filter((i) => { const b = this.boxes[i]; return i !== L.towerIdx && b.minX >= bl.x - 0.01 && b.maxX <= bl.x + bl.w + 0.01 && b.minZ >= bl.z - 0.01 && b.maxZ <= bl.z + bl.d + 0.01; });
      if (!ids.length) return;
      const pick = [ids[0]];
      if (ids.length > 2) pick.push(ids[ids.length >> 1]);
      if (k === 0 && startB >= 0 && !pick.includes(startB)) pick.unshift(startB);
      for (const i of pick) {
        const at = this.fireEscape(i, bl);
        if (at && i === startB) { this.spawn = V(at.x + at.n.x * 1.6, 0.18, at.z + at.n.z * 1.6); this.spawnYaw = Math.atan2(-at.n.x, -at.n.z); }
      }
      const li = ids[ids.length - 1];
      if (ids.length >= 2 && !pick.includes(li)) this.addLift(li, bl, F(k * 7));
    });
    const used = new Set();
    for (const rp of this.roofProps) {
      if (rp.kind !== 6) continue;
      const bi = this.boxes.findIndex((b) => Math.abs(b.top - rp.p.y) < 0.01 && rp.p.x > b.minX && rp.p.x < b.maxX && rp.p.z > b.minZ && rp.p.z < b.maxZ);
      if (bi < 0 || used.has(bi)) continue;
      const b = this.boxes[bi];
      const bl = L.blocks.find((q) => b.minX >= q.x - 0.01 && b.maxX <= q.x + q.w + 0.01 && b.minZ >= q.z - 0.01 && b.maxZ <= q.z + q.d + 0.01);
      if (!bl) continue;
      const th = F(rp.rot * F(Math.PI / 2));
      const f = V(F(Math.sin(th)), 0, F(Math.cos(th)));
      const front = V(F(rp.p.x + F(f.x * 2)), rp.p.y, F(rp.p.z + F(f.z * 2)));
      if (!(front.x > b.minX + 0.4 && front.x < b.maxX - 0.4 && front.z > b.minZ + 0.4 && front.z < b.maxZ - 0.4)) continue;
      if (this.propBoxes.some((q) => q.contains(V(front.x, front.y + 0.5, front.z), -0.4))) continue;
      let n, edge;
      if (Math.abs(b.minZ - bl.z) < 0.01) { n = V(0, 0, -1); edge = b.minZ; } else if (Math.abs(b.maxZ - (bl.z + bl.d)) < 0.01) { n = V(0, 0, 1); edge = b.maxZ; } else continue;
      const x = Math.min(Math.max(rnd(F(rp.p.x * 2)) / 2, b.minX + 1.5), b.maxX - 1.5);
      if (this.parts.some((p) => p.fixed && Math.abs(p.a.x - x) < 2.5 && Math.abs(p.a.z - edge) < 1) || this.lifts.some((l) => Math.abs(l.x - x) < 3 && Math.abs(l.z - edge) < 1.5)) continue;
      if (L.shop.some((it) => Math.hypot(it.p.x - x, it.p.z - edge) < 3)) continue;
      used.add(bi);
      this.stairs.push({ roof: V(front.x, b.top, front.z), roofN: f, street: V(x, 0.18, edge + n.z * 1.2), streetN: n });
    }
  }
  genZips() {
    const L = this.level, NX = 5, boxes = this.boxes;
    const inBlock = (bl) => boxes.map((_, i) => i).filter((i) => i !== L.towerIdx && boxes[i].minX >= bl.x - 0.01 && boxes[i].maxX <= bl.x + bl.w + 0.01 && boxes[i].minZ >= bl.z - 0.01 && boxes[i].maxZ <= bl.z + bl.d + 0.01);
    const clearSpot = (p) => !this.propBoxes.some((q) => q.minX < p.x + 1 && q.maxX > p.x - 1 && q.minZ < p.z + 1 && q.maxZ > p.z - 1 && q.top > p.y - 0.5 && q.bottom < p.y + 3.5)
      && !L.gadgets.some((g) => hdist(g.p, p) < 2) && !L.washers.some((w) => hdist(w.p, p) < 3) && !L.powers.some((w) => hdist(w.p, p) < 1.5);
    const solid = boxes.concat(this.propBoxes);
    L.blocks.forEach((bl, k) => {
      for (const east of [true, false]) {
        const nk = east ? k + 1 : k + NX;
        if (east && k % NX === NX - 1) continue;
        if (nk >= L.blocks.length) continue;
        const nb = L.blocks[nk];
        const A = inBlock(bl).filter((i) => east ? Math.abs(boxes[i].maxX - (bl.x + bl.w)) < 0.01 : Math.abs(boxes[i].maxZ - (bl.z + bl.d)) < 0.01);
        const B = inBlock(nb).filter((i) => east ? Math.abs(boxes[i].minX - nb.x) < 0.01 : Math.abs(boxes[i].minZ - nb.z) < 0.01);
        let best = null;
        for (const i of A) for (const j of B) {
          const a = boxes[i], b = boxes[j];
          const o0 = east ? Math.max(a.minZ, b.minZ) : Math.max(a.minX, b.minX), o1 = east ? Math.min(a.maxZ, b.maxZ) : Math.min(a.maxX, b.maxX);
          if (!(o1 - o0 > 3)) continue;
          const dh = F(a.top - b.top);
          if (!(Math.abs(dh) >= 4)) continue;
          const c = rnd(F((o0 + o1) / 2 * 2)) / 2;
          const pa = east ? V(F(a.maxX - 1.2), a.top, c) : V(c, a.top, F(a.maxZ - 1.2));
          const pb = east ? V(F(b.minX + 1.5), b.top, c) : V(c, b.top, F(b.minZ + 1.5));
          const [hiP, loP] = dh > 0 ? [pa, pb] : [V(F(pb.x + (east ? -0.3 : 0)), pb.y, F(pb.z + (east ? 0 : -0.3))), V(F(pa.x + (east ? 0.3 : 0)), pa.y, F(pa.z + (east ? 0 : 0.3)))];
          if (!clearSpot(hiP) || !clearSpot(loP)) continue;
          const z = new Part(-1, KIND.zip, hiP, loP); z.poleA = true; z.poleB = true;
          let ok = true;
          for (let st = 1; st < 40 && ok; st++) { const q = z.ropePoint(st / 40); if (solid.some((bx) => bx.contains(q, -0.15))) ok = false; }
          if (!ok) continue;
          if (!best || Math.abs(dh) > best[0]) best = [Math.abs(dh), z];
        }
        if (best) { const p = best[1].copy(this.nextId++); p.built = true; p.fixed = true; this.parts.push(p); }
      }
    });
  }
  carPos(c) {
    const span = c.hi - c.lo;
    let u = (c.offset + c.speed * this.t) % span; if (u < 0) u += span;
    const s = c.dir > 0 ? c.lo + u : c.hi - u;
    return c.alongX ? V(s, 0, c.line) : V(c.line, 0, s);
  }
  addLift(i, bl, phase) {
    const b = this.boxes[i];
    let n, edge;
    if (Math.abs(b.minZ - bl.z) < 0.01) { n = V(0, 0, -1); edge = b.minZ; } else if (Math.abs(b.maxZ - (bl.z + bl.d)) < 0.01) { n = V(0, 0, 1); edge = b.maxZ; } else return;
    for (const t of [0.3, 0.7, 0.5]) {
      const x = Math.min(Math.max(rnd(F(b.minX + F(b.w * t)) * 2) / 2, b.minX + 1.6), b.maxX - 1.6);
      if (this.parts.some((p) => p.fixed && Math.abs(p.a.x - x) < 3.5 && Math.abs(p.a.z - edge) < 1)) continue;
      if (this.level.shop.some((it) => Math.abs(it.p.x - x) < 2.5 && Math.abs(it.p.z - edge) < 3)) continue;
      const z0 = n.z < 0 ? edge : edge - 2.2, z1 = n.z < 0 ? edge + 2.2 : edge;
      const clear = !this.propBoxes.some((q) => q.maxX > x - 1.6 && q.minX < x + 1.6 && q.maxZ > z0 && q.minZ < z1 && q.bottom < b.top + 0.5 && q.top > b.top - 0.5)
        && !this.level.gadgets.some((g) => Math.abs(g.p.x - x) < 2 && g.p.z > z0 - 0.6 && g.p.z < z1 + 0.6);
      if (!clear) continue;
      this.lifts.push({ x, z: edge, n, lo: 0.18, hi: b.top, phase });
      return;
    }
  }
  liftY(l) {
    const travel = (l.hi - l.lo) / LIFT_SPEED, cycle = 2 * travel + 2 * LIFT_WAIT;
    let u = (this.t + l.phase) % cycle; if (u < 0) u += cycle;
    if (u < LIFT_WAIT) return l.lo;
    if (u < LIFT_WAIT + travel) return l.lo + (u - LIFT_WAIT) * LIFT_SPEED;
    if (u < 2 * LIFT_WAIT + travel) return l.hi;
    return l.hi - (u - 2 * LIFT_WAIT - travel) * LIFT_SPEED;
  }
  stairsNear() {
    if (!(this.mode === "ground" || this.mode === "stagger")) return null;
    for (let i = 0; i < this.stairs.length; i++) {
      const st = this.stairs[i];
      if (hdist(st.roof, this.pos) < 1.3 && Math.abs(this.pos.y - st.roof.y) < 0.5) return [i, true];
      if (hdist(st.street, this.pos) < 1.3 && Math.abs(this.pos.y - st.street.y) < 0.5) return [i, false];
    }
    return null;
  }
  takeStairs(i, down) {
    const st = this.stairs[i];
    this.respawn(down ? st.street : st.roof);
    const f = down ? st.streetN : st.roofN;
    this.yaw = Math.atan2(f.x, f.z);
    this.emit({ t: "stairs", down });
  }
  fireEscape(i, bl) {
    const b = this.boxes[i];
    let n, zEdge;
    if (Math.abs(b.minZ - bl.z) < 0.01) { n = V(0, 0, -1); zEdge = b.minZ; }
    else if (Math.abs(b.maxZ - (bl.z + bl.d)) < 0.01) { n = V(0, 0, 1); zEdge = b.maxZ; }
    else return null;
    for (const t of [0.5, 0.3, 0.7, 0.15, 0.85]) {
      const x = Math.min(Math.max(rnd(F(b.minX + F(b.w * t)) * 2) / 2, b.minX + 1.2), b.maxX - 1.2);
      const z0 = n.z < 0 ? zEdge : zEdge - 2.2, z1 = n.z < 0 ? zEdge + 2.2 : zEdge;
      const clear = !this.propBoxes.some((q) => q.maxX > x - 1.3 && q.minX < x + 1.3 && q.maxZ > z0 && q.minZ < z1 && q.bottom < b.top + 0.5 && q.top > b.top - 0.5)
        && !this.level.gadgets.some((g) => Math.abs(g.p.x - x) < 1.8 && g.p.z > z0 - 0.6 && g.p.z < z1 + 0.6);
      if (!clear) continue;
      const z = F(zEdge + n.z * 0.32), h = F(b.top - 0.18), segs = Math.ceil(h / 9.5);
      for (let k = 0; k < segs; k++) {
        const y0 = F(0.18 + F(h * k / segs)), y1 = F(0.18 + F(h * (k + 1) / segs));
        const p = new Part(this.nextId++, KIND.ladder, V(x, y0, z), V(x, y1, z));
        p.n = n; p.built = true; p.fixed = true;
        this.parts.push(p);
      }
      return { x, z, n };
    }
    return null;
  }
  powered(k) { return this.powerT[k] > 0; }
  resetPlayer() {
    if (this.spawn) {
      this.pos = V(this.spawn.x, this.spawn.y, this.spawn.z); this.vel = V(); this.mode = "ground"; this.yaw = this.spawnYaw;
      this.peakY = this.pos.y; this.ladderId = -1; this.zipId = -1; this.deadT = 0; this.exitT = 0; this.elapsed = 0;
      this.ground = { y: this.pos.y, metal: false, partId: -1 };
      return;
    }
    const s = this.level.start;
    const ys = this.boxes.filter((b) => s.x >= b.minX && s.x <= b.maxX && s.z >= b.minZ && s.z <= b.maxZ).map((b) => b.top);
    const y = ys.length ? Math.max(...ys) : 40;
    this.pos = V(s.x, y, s.z); this.vel = V(); this.mode = "ground"; this.yaw = Math.atan2(1, 0);
    this.peakY = y; this.ladderId = -1; this.zipId = -1; this.deadT = 0; this.exitT = 0; this.elapsed = 0;
    this.ground = { y, metal: false, partId: -1 };
  }
  get budget() { return this.level.budget + this.bonus - this.shopSpent - this.stolen; }
  price(k) { return this.mods.infinite ? 0 : Math.round(KINDS[k].shopBase * Math.pow(1.2, this.purchases) * this.mods.priceK); }
  available(k) { return this.mods.infinite ? 99 : this.owned[k] - this.parts.filter((p) => p.kind === k && !p.gone && !p.falling && !p.fixed).length; }
  buy(k) {
    const pr = this.price(k);
    if (pr > this.budget) return false;
    this.shopSpent += pr; this.purchases++; this.owned[k]++; this.paidSum[k] += pr; this.boughtN[k]++;
    return true;
  }
  shopNear() {
    if (!(this.mode === "ground" || this.mode === "stagger")) return null;
    let best = null;
    this.level.shop.forEach((it, i) => { const d = hdist(it.p, this.pos); if (d < 17 && (!best || d < best[0])) best = [d, i]; });
    return best ? best[1] : null;
  }
  get allPieces() { return this.piecesGot.length > 0 && this.piecesGot.every(Boolean); }
  get canAssemble() {
    if (!this.allPieces || this.doorBuilt || this.mode !== "ground") return false;
    const L = this.level, front = add(L.doorSlot, L.doorN);
    return hdist(front, this.pos) < 2.2 && Math.abs(this.pos.y - L.doorSlot.y) < 0.4;
  }
  get washerIndex() { return Math.min(this.checkpoint, Math.max(this.level.washers.length - 1, 0)); }
  washRespawn() {
    if (!this.washerTouched) { this.respawn(this.spawn); this.yaw = this.spawnYaw; return -1; }
    const w = this.level.washers[this.washerIndex];
    const steal = Math.round(Math.max(this.budget, 0) * 0.01);
    this.stolen += steal;
    this.pos = add(w.p, V(0, 0.55, 0)); this.vel = V(); this.mode = "wash"; this.washT = 5;
    this.ladderId = -1; this.zipId = -1; this.deadT = 0; this.peakY = this.pos.y;
    this.yaw = Math.atan2(w.n.x, w.n.z);
    return steal;
  }
  gadgetBox(g) {
    let w, d, h;
    if (g.kind === G.pad) return null;
    if (g.kind === G.crate) [w, d, h] = [0.9, 0.9, 0.9];
    else [w, d, h] = g.rot % 2 === 1 ? [0.85, 1.05, 1.95] : [1.05, 0.85, 1.95];
    return new Box(g.p.x - w / 2, g.p.z - d / 2, g.p.x + w / 2, g.p.z + d / 2, g.p.y + h, 0, false, g.p.y);
  }
  rebuildSolids() {
    this.solids = this.boxes.concat(this.walks, this.pileBoxes, this.walls, this.propBoxes);
    this.level.gadgets.forEach((g, i) => { if (!(g.kind === G.crate && this.crateBroken[i])) { const b = this.gadgetBox(g); if (b) this.solids.push(b); } });
  }
  gadgetNear() {
    if (this.mode !== "ground") return null;
    let best = null;
    this.level.gadgets.forEach((g, i) => {
      if (g.kind === G.pad || (g.kind === G.crate && this.crateBroken[i]) || Math.abs(g.p.y - this.pos.y) >= 0.6) return;
      const b = this.gadgetBox(g);
      const dx = Math.max(b.minX - this.pos.x, 0, this.pos.x - b.maxX), dz = Math.max(b.minZ - this.pos.z, 0, this.pos.z - b.maxZ);
      const d = Math.hypot(dx, dz);
      if (d < 1.1 && (!best || d < best[0])) best = [d, i];
    });
    return best ? best[1] : null;
  }
  useGadget(i) {
    const g = this.level.gadgets[i];
    if (g.kind === G.crate) {
      if (this.crateBroken[i]) return false;
      this.crateBroken[i] = true; this.rebuildSolids();
      const v = g.value * (this.powered(PW.double) ? 2 : 1);
      this.bonus += v; this.emit({ t: "crate", i, v });
      return true;
    }
    if (g.kind === G.vending) {
      if (!(this.mods.infinite || this.budget >= VEND_PRICE)) return false;
      if (!this.mods.infinite) this.shopSpent += VEND_PRICE;
      const k = Math.floor(Math.random() * 5);
      this.powerT[k] = POWERS[k].dur;
      this.emit({ t: "vend", i, k });
      return true;
    }
    return false;
  }
  padUnder() {
    const gs = this.level.gadgets;
    for (let i = 0; i < gs.length; i++) {
      const g = gs[i];
      if (g.kind === G.pad && Math.abs(g.p.y - this.pos.y) < 0.15 && Math.abs(this.pos.x - g.p.x) < 0.85 && Math.abs(this.pos.z - g.p.z) < 0.85) return i;
    }
    return null;
  }
  snapshot() {
    return {
      checkpoint: this.checkpoint, coins: this.coinsTaken.map((t, i) => (t ? i : -1)).filter((i) => i >= 0), pieces: this.piecesGot,
      bonus: this.bonus, shopSpent: this.shopSpent, purchases: this.purchases, stolen: this.stolen, deaths: this.deaths,
      owned: this.owned, elapsed: this.elapsed, doorBuilt: this.doorBuilt, crates: this.crateBroken, touched: this.washerTouched,
      parts: this.parts.filter((p) => p.active && !p.fixed).map((p) => ({ k: p.kind, a: [p.a.x, p.a.y, p.a.z], b: [p.b.x, p.b.y, p.b.z], n: [p.n.x, p.n.y, p.n.z], pa: p.poleA, pb: p.poleB })),
    };
  }
  restore(s) {
    this.checkpoint = s.checkpoint; this.washerTouched = s.touched ?? true;
    for (const i of s.coins) if (i < this.coinsTaken.length) this.coinsTaken[i] = true;
    s.pieces.forEach((g, i) => { if (i < this.piecesGot.length) this.piecesGot[i] = g; });
    Object.assign(this, { bonus: s.bonus, shopSpent: s.shopSpent, purchases: s.purchases, stolen: s.stolen, deaths: s.deaths, elapsed: s.elapsed, doorBuilt: s.doorBuilt });
    if (s.owned?.length === 5) this.owned = s.owned.slice();
    if (s.crates?.length === this.crateBroken.length) { this.crateBroken = s.crates.slice(); this.rebuildSolids(); }
    for (const sp of s.parts) {
      const p = new Part(this.nextId++, sp.k, V(...sp.a), V(...sp.b));
      p.n = V(...sp.n); p.poleA = sp.pa; p.poleB = sp.pb; p.built = true;
      this.parts.push(p);
    }
    this.settle(); this.events = [];
    const w = this.level.washers[this.washerIndex];
    this.respawn(V(w.p.x + w.n.x * 1.4, w.p.y, w.p.z + w.n.z * 1.4));
    this.yaw = Math.atan2(w.n.x, w.n.z);
    if (!this.washerTouched) { this.respawn(this.spawn); this.yaw = this.spawnYaw; }
  }
  nearRoute(p) {
    const L = this.level;
    if (d2(p, L.start) < 3.5 || d2(p, L.doorSlot) < 8) return true;
    if (L.washers.some((w) => d2(w.p, p) < 3.6) || L.pieces.some((w) => d2(w.p, p) < 3.2)) return true;
    if (L.gadgets.some((w) => d2(w.p, p) < 3.0)) return true;
    return L.coins.some((c) => c.p.y > 5 && d2(c.p, p) < 2.6) || L.powers.some((c) => d2(c.p, p) < 2.6);
  }
  genProps() {
    const r = new RNG(10 * 31 + 5); // levelIndex of Escape = 10 (after the ten training levels)
    const add_ = (kind, p, rot, w, d, h, extra = {}) => {
      const [ww, dd] = rot % 2 === 1 ? [d, w] : [w, d];
      const b = new Box(p.x - ww / 2, p.z - dd / 2, p.x + ww / 2, p.z + dd / 2, p.y + h, 0, false, p.y);
      this.roofProps.push({ kind, p, rot, count: extra.count || 0, steam: extra.steam || [], box: b, n: extra.n || V() });
      this.propBoxes.push(b);
    };
    this.boxes.forEach((b, bi) => {
      if (bi === this.level.towerIdx || !(b.w > 5 && b.d > 5)) return;
      const placed = [];
      const tries = Math.trunc(b.w * b.d / 80);
      for (let t = 0; t < tries; t++) {
        const p = v2(F(r.r(b.minX + 2, b.maxX - 2)), F(r.r(b.minZ + 2, b.maxZ - 2)));
        if (this.nearRoute(p) || placed.some((q) => d2(q, p) < 3.4)) continue;
        placed.push(p);
        const kind = r.i(6), rot = r.i(4), at = V(p.x, b.top, p.z);
        if (kind === 0 || kind === 1) add_(0, at, rot, 1.6, 1.0, 1.05);
        else if (kind === 2) {
          const n = 1 + r.i(3), st = [];
          for (let k = 0; k < n; k++) st.push(r.chance(0.4));
          add_(2, at, rot, 0.6 * n, 0.4, 1.55, { count: n, steam: st });
        } else if (kind === 3) add_(3, at, rot, 3.0, 1.8, 1.68);
        else if (kind === 4) { if (b.style === 1 || b.style === 2) add_(4, at, rot, 0.22, 0.22, 8.1); else add_(5, at, 0, 3.1, 3.1, 6.1); }
        else add_(6, at, rot, 3.0, 2.6, 2.7);
      }
    });
    for (const w of this.level.washers) add_(7, w.p, Math.abs(w.n.x) > 0.5 ? 1 : 0, 1.8, 1.6, 2.3, { n: w.n });
  }
  part(id) { return this.parts.find((p) => p.id === id) || null; }
  emit(e) { this.events.push(e); }
  get hasPlanned() { return this.parts.some((p) => !p.built && !p.gone); }

  anchoredToBuilding(p, tol = 0.35) { return this.boxes.some((b) => b.dist(p) <= tol); }
  roofUnder(p) { return this.solids.find((b) => p.x >= b.minX - 0.05 && p.x <= b.maxX + 0.05 && p.z >= b.minZ - 0.05 && p.z <= b.maxZ + 0.05 && Math.abs(p.y - b.top) <= 0.35) || null; }
  insideBuilding(p, inset = 0.1) { return this.solids.some((b) => b.contains(p, inset)); }

  candidate(kind, a0, b0, normal) {
    let a = a0, b = b0;
    const p = new Part(-1, kind, a, b);
    if (kind === KIND.ladder) {
      let n = normal ? V(normal.x, 0, normal.z) : V(-1, 0, 0);
      if (len(n) < 0.5) n = V(-1, 0, 0);
      n = norm(n);
      const foot = a.y < b.y ? a : b, headY = Math.max(a.y, b.y);
      let base = V(foot.x, 0, foot.z);
      const probe = V(foot.x, headY - 0.5, foot.z);
      let wall = null;
      for (const bx of this.boxes) if (!wall || bx.dist(probe) < wall.dist(probe)) wall = bx;
      if (wall && wall.dist(V(foot.x, Math.min(headY, wall.top) - 0.3, foot.z)) < 0.9) {
        const q = V(clamp(foot.x, wall.minX, wall.maxX), 0, clamp(foot.z, wall.minZ, wall.maxZ));
        base = add(q, mul(n, 0.32));
      }
      p.n = n; p.a = V(base.x, Math.min(a.y, b.y), base.z); p.b = V(base.x, headY, base.z);
    } else if (kind === KIND.zip) {
      if (b.y > a.y) [a, b] = [b, a];
      p.a = V(a.x, a.y, a.z); p.b = V(b.x, b.y, b.z);
      const ra = this.roofUnder(a); if (ra) { p.poleA = true; p.a.y = ra.top; }
      const rb = this.roofUnder(b); if (rb) { p.poleB = true; p.b.y = rb.top; }
    } else if (kind === KIND.platform) {
      let n = normal ? V(normal.x, 0, normal.z) : V(1, 0, 0);
      if (len(n) < 0.5) return [p, "Tap a wall to bolt a platform to it"];
      n = norm(n); p.n = n;
      p.a = V(a.x, Math.round(a.y * 4) / 4, a.z); p.b = add(p.a, mul(n, 2));
      if (p.a.y < 1) return [p, "Too low"];
      if (!this.anchoredToBuilding(p.a)) return [p, "Platforms bolt onto walls"];
    }
    const K = KINDS[kind], L = p.length;
    if (kind !== KIND.platform) {
      if (L < K.minLen) return [p, "Too short"];
      if (L > K.maxLen) return [p, `Too long — max ${K.maxLen} m`];
    }
    if (kind === KIND.zip && hdist(p.a, p.b) < 2) return [p, "A zip line needs to run sideways"];
    if (kind === KIND.zip && p.ra.y - p.rb.y < 0.5) return [p, "A zip line has to run downhill"];
    const me = add(this.pos, V(0, 1, 0));
    if (dist(p.a, me) > REACH || dist(p.b, me) > REACH) return [p, "Out of reach — get closer"];
    const n = Math.trunc(L / 0.2) + 2;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (kind === KIND.beam || kind === KIND.walkway) {
        const d = L * t;
        if (d < 0.6 || d > L - 0.6) continue;
        if (this.insideBuilding(add(p.a, mul(sub(p.b, p.a), t)))) return [p, "Blocked by a building"];
      } else if (kind === KIND.ladder) {
        if (this.insideBuilding(add(p.a, mul(sub(p.b, p.a), t)), 0.05)) return [p, "Blocked by a building"];
      } else if (kind === KIND.zip) {
        if (t < 0.02 || t > 0.98) continue;
        if (this.insideBuilding(p.ropePoint(t), 0.05)) return [p, "Cable hits a building"];
      } else {
        const c = add(p.a, p.n);
        for (const [u, w] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8], [0, 0]])
          if (this.insideBuilding(add(add(add(c, mul(p.n, u)), mul(p.tangent, w)), V(0, 0.1, 0)))) return [p, "Blocked by a building"];
        break;
      }
    }
    if (this.available(kind) < 1) return [p, `No ${K.plural} left — buy one on the street`];
    return [p, null];
  }
  addPlanned(c) { const p = c.copy(this.nextId++); this.parts.push(p); return p; }
  salvage(p) {
    if (p.fixed) return 0;
    if (!(p.built && p.active)) { this.remove(p); return 0; }
    const k = p.kind;
    const refund = this.boughtN[k] > 0 ? Math.round(this.paidSum[k] / this.boughtN[k] * 0.9) : 0;
    if (!this.mods.infinite) this.shopSpent -= refund;
    this.startFall(p); p.fallVel = V(0, -1, 0);
    this.settle();
    this.emit({ t: "salvage", id: p.id, refund: this.mods.infinite ? 0 : refund });
    return refund;
  }
  remove(p) {
    this.parts = this.parts.filter((q) => q.id !== p.id);
    if ((this.mode === "climb" && this.ladderId === p.id) || (this.mode === "zip" && this.zipId === p.id)) { this.mode = "air"; this.peakY = this.pos.y; }
    this.settle();
  }
  analyze(list) {
    const st = list.filter((p) => p.kind !== KIND.zip);
    const parent = st.map((_, i) => i);
    const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const joined = (p, q) => p.endpoints.some((e) => q.bodyDist(e) <= 0.35) || q.endpoints.some((e) => p.bodyDist(e) <= 0.35);
    for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) if (joined(st[i], st[j])) parent[find(i)] = find(j);
    const groups = new Map();
    st.forEach((p, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(p); });
    const status = new Map(), comp = new Map(), pivot = new Map(), stable = [];
    for (const [root, members] of groups) {
      const anchors = [];
      for (const p of members) {
        if (p.kind === KIND.platform) { if (this.anchoredToBuilding(p.a)) anchors.push(p.a); }
        else if (p.kind === KIND.ladder) {
          const aa = this.anchoredToBuilding(p.a), ab = this.anchoredToBuilding(p.b);
          if (aa) anchors.push(p.a);
          if (ab) anchors.push(p.b);
          if (!aa && !ab && this.boxes.some((b) => { for (let k = 0; k <= 10; k++) if (b.dist(add(p.a, mul(sub(p.b, p.a), k / 10))) <= 0.45) return true; return false; })) anchors.push(p.b);
        } else {
          if (this.anchoredToBuilding(p.a)) anchors.push(p.a);
          if (this.anchoredToBuilding(p.b)) anchors.push(p.b);
        }
      }
      let spread = 0;
      for (let i = 0; i < anchors.length; i++) for (let j = i; j < anchors.length; j++) spread = Math.max(spread, dist(anchors[i], anchors[j]));
      let s;
      if (!anchors.length) s = "falls";
      else if (spread >= 1.0) s = "ok";
      else {
        const piv = anchors[0];
        let reach = 0;
        for (const p of members) if (p.kind === KIND.beam || p.kind === KIND.walkway) reach = Math.max(reach, hdist(p.a, piv), hdist(p.b, piv));
        s = reach <= CANTILEVER ? "ok" : "weak";
        pivot.set(root, piv);
      }
      for (const p of members) { status.set(p.id, s); comp.set(p.id, root); }
      if (s === "ok") stable.push(...members);
    }
    for (const z of list) if (z.kind === KIND.zip) {
      const held = (q) => this.anchoredToBuilding(q) || stable.some((s) => s.bodyDist(q) <= 0.35);
      status.set(z.id, held(z.a) && held(z.b) ? "ok" : "falls");
    }
    return { status, comp, pivot };
  }
  settle() {
    const built = this.parts.filter((p) => p.active && !p.fixed);
    const an = this.analyze(built);
    for (const p of built) {
      const s = an.status.get(p.id) || "ok";
      p.status = s; p.comp = an.comp.has(p.id) ? an.comp.get(p.id) : -1;
      if (s === "weak" && an.pivot.has(p.comp)) p.pivot = an.pivot.get(p.comp);
      if (s === "falls") this.startFall(p);
    }
  }
  buildPlanned() { const list = this.parts.filter((p) => !p.built && !p.gone); for (const p of list) p.built = true; return list; }
  startFall(p) {
    if (p.falling) return;
    p.falling = true;
    if (!this.mods.infinite && !p.fixed) this.owned[p.kind]--;
    p.fallVel = V(Math.random() * 1.2 - 0.6, 0, Math.random() * 1.2 - 0.6);
    p.fallSpin = Math.random() * 2.6 - 1.3;
    const d = norm(add(flat(sub(p.b, p.a)), V(0.001, 0, 0)));
    p.fallAxis = norm(V(-d.z, 0.2, d.x));
    this.emit({ t: "partFall", id: p.id });
    if ((this.mode === "climb" && this.ladderId === p.id) || (this.mode === "zip" && this.zipId === p.id)) { this.mode = "air"; this.vel = V(); this.peakY = this.pos.y; }
  }
  updateParts(dt) {
    let changed = false;
    for (const p of this.parts) if (p.falling && !p.gone) {
      p.fallVel.y -= 25 * dt;
      p.fallOff = add(p.fallOff, mul(p.fallVel, dt));
      p.fallAngle += p.fallSpin * dt;
      if (p.center.y + p.fallOff.y < 0.5) { p.gone = true; this.emit({ t: "crash", p: add(p.center, p.fallOff) }); }
    }
    const standing = this.mode === "ground" || this.mode === "stagger" ? this.ground.partId : -1;
    const sp = standing >= 0 ? this.part(standing) : null;
    const weakComp = sp && sp.status === "weak" ? sp.comp : -1;
    for (const p of this.parts) {
      if (!(p.active && p.status === "weak" && p.comp === weakComp)) continue;
      p.load += dt;
      if (p.load > 0.12 && !p.creaked) { p.creaked = true; this.emit({ t: "creak", id: p.id }); }
      p.sag = Math.min(Math.max(p.load - 0.12, 0) * 0.09, 0.07);
      if (p.load > 1.0) {
        this.emit({ t: "snap", id: p.id });
        for (const q of this.parts) if (q.active && q.comp === p.comp && q.kind !== KIND.zip) this.startFall(q);
        changed = true; break;
      }
    }
    if (changed) this.settle();
  }
  surfaces(x, z) {
    const out = [], m = 0.14;
    for (const b of this.solids) if (x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m) out.push({ y: b.top, metal: false, partId: -1 });
    for (const p of this.parts) if (p.walkable) { const y = p.surfaceY(x, z, 0.14); if (y !== null) out.push({ y, metal: true, partId: p.id }); }
    for (const l of this.lifts) {
      const cx = l.x + l.n.x * 0.75, cz = l.z + l.n.z * 0.75;
      const u = Math.abs((x - cx) * l.n.x + (z - cz) * l.n.z), w = Math.abs((x - cx) * l.n.z - (z - cz) * l.n.x);
      if (u <= 0.6 + m && w <= 1.2 + m) out.push({ y: this.liftY(l), metal: true, partId: -1 });
    }
    return out;
  }
  findGround(x, z, y, up, down) {
    let best = null;
    for (const s of this.surfaces(x, z)) if (s.y <= y + up && s.y >= y - down && (!best || s.y > best.y)) best = s;
    return best;
  }
  blocked(p) {
    return this.solids.some((b) => Math.hypot(clamp(p.x, b.minX, b.maxX) - p.x, clamp(p.z, b.minZ, b.maxZ) - p.z) < this.r && b.top > p.y + 0.02 && p.y + this.H > b.bottom);
  }
  moveH(dx, dz, stepUp) {
    let px = this.pos.x + dx, pz = this.pos.z + dz, hit = null;
    const r = this.r;
    for (let it = 0; it < 2; it++) {
      for (const b of this.solids) {
        if (b.top - this.pos.y <= stepUp || this.pos.y + this.H <= b.bottom) continue;
        const qx = clamp(px, b.minX, b.maxX), qz = clamp(pz, b.minZ, b.maxZ);
        const ex = px - qx, ez = pz - qz, d = Math.hypot(ex, ez);
        if (d >= r) continue;
        let nx, nz;
        if (d > 1e-5) { nx = ex / d; nz = ez / d; px = qx + nx * r; pz = qz + nz * r; }
        else {
          const dl = px - b.minX, dr = b.maxX - px, dn = pz - b.minZ, df = b.maxZ - pz, m = Math.min(dl, dr, dn, df);
          if (m === dl) { nx = -1; nz = 0; px = b.minX - r; } else if (m === dr) { nx = 1; nz = 0; px = b.maxX + r; }
          else if (m === dn) { nx = 0; nz = -1; pz = b.minZ - r; } else { nx = 0; nz = 1; pz = b.maxZ + r; }
        }
        const vn = this.vel.x * nx + this.vel.z * nz;
        if (vn < 0) { this.vel.x -= nx * vn; this.vel.z -= nz * vn; }
        hit = [b, nx, nz];
      }
    }
    this.pos.x = px; this.pos.z = pz;
    return hit;
  }
  ladderNear(tol = 0.65) {
    return this.parts.find((p) => p.kind === KIND.ladder && p.active && hdist(p.ladderStand, this.pos) < tol && this.pos.y >= p.bottom - 0.3 && this.pos.y <= p.top + 0.3) || null;
  }
  zipNear(tol) {
    for (const p of this.parts) {
      if (!(p.kind === KIND.zip && p.active)) continue;
      const [t, lat] = p.ropeParam(this.pos);
      if (!(t > 0.02 && t < 0.97 && lat < 0.7)) continue;
      const ry = p.ropePoint(t).y, hands = this.pos.y + HANG;
      if (hands <= ry + 0.2 && ry - hands <= tol) return p;
    }
    return null;
  }
  respawn(p) {
    this.pos = V(p.x, p.y, p.z); this.vel = V(); this.mode = "ground"; this.peakY = p.y; this.ladderId = -1; this.zipId = -1; this.deadT = 0; this.airJumps = 1; this.flipT = 0;
    this.ground = { y: p.y, metal: false, partId: -1 };
  }
  startClimb(L) { this.mode = "climb"; this.ladderId = L.id; this.vel = V(); this.emit({ t: "ladderGrab" }); }
  startZip(p) {
    this.mode = "zip"; this.zipId = p.id; this.zipAge = 0;
    this.zipT = p.ropeParam(this.pos)[0]; this.zipSpeed = Math.max(hlen(this.vel) * 0.6, 1.0); this.vel = V();
    this.emit({ t: "zipGrab" });
  }
  doJump() { this.vel.y = this.powered(PW.jump) ? 12.4 : 8.6; this.mode = "air"; this.jumpBuf = 0; this.coyote = 0; this.peakY = this.pos.y; this.emit({ t: "jump" }); }
  die(reason) {
    if (this.mode === "dead") return;
    this.mode = "dead"; this.deathReason = reason; this.deadT = 0; this.deaths++;
    this.emit({ t: "death", reason });
  }
  startMantle(b, nx, nz) {
    this.mode = "mantle"; this.mantleFrom = V(this.pos.x, this.pos.y, this.pos.z);
    this.mantleTo = V(this.pos.x - nx * (this.r + 0.35), b.top, this.pos.z - nz * (this.r + 0.35));
    this.mantleT = 0; this.mantleDur = 0.28 + 0.3 * clamp((b.top - this.pos.y) / 1.3, 0, 1);
    this.yaw = Math.atan2(-nx, -nz); this.vel = V();
    this.emit({ t: "mantle" });
  }
  land(s) {
    const drop = this.peakY - this.padLift - s.y;
    this.airJumps = 1; this.flipT = 0; this.padLift = 0;
    const speed = -this.vel.y;
    this.pos.y = s.y; this.vel.y = 0; this.ground = s;
    if (drop > this.mods.deathDrop) { this.die("fall"); return; }
    if (drop > this.mods.hardDrop && hlen(this.vel) > 3) {
      this.mode = "ground"; this.flipT = 0.5; this.vel.x *= 0.85; this.vel.z *= 0.85;
      this.emit({ t: "roll" });
      this.emit({ t: "land", hard: false, metal: s.metal, speed: speed * 0.5 });
    } else if (drop > this.mods.hardDrop) {
      this.mode = "stagger"; this.staggerT = 0.6; this.vel.x *= 0.2; this.vel.z *= 0.2;
      this.emit({ t: "land", hard: true, metal: s.metal, speed });
    } else { this.mode = "ground"; this.emit({ t: "land", hard: false, metal: s.metal, speed }); }
    this.landKick = Math.min(speed / 12, 1);
    this.peakY = s.y;
  }
  railClamp() {
    if (this.mode !== "ground") return;
    const p = this.part(this.ground.partId);
    if (!p || p.kind !== KIND.walkway) return;
    const A = p.A, B = p.B, dx = B.x - A.x, dz = B.z - A.z, l2 = dx * dx + dz * dz;
    if (l2 <= 1e-4) return;
    const qx = this.pos.x - A.x, qz = this.pos.z - A.z, t = (qx * dx + qz * dz) / l2;
    if (!(t > 0.02 && t < 0.98)) return;
    let lx = qx - dx * t, lz = qz - dz * t;
    const lim = p.K.width / 2 - this.r * 0.6, ll = Math.hypot(lx, lz);
    if (ll > lim) { lx = lx / ll * lim; lz = lz / ll * lim; this.pos.x = A.x + dx * t + lx; this.pos.z = A.z + dz * t + lz; }
  }

  step(dt, inp) {
    this.t += dt;
    if (this.mode !== "dead" && this.mode !== "exit") this.elapsed += dt;
    for (let k = 0; k < 5; k++) this.powerT[k] = Math.max(0, this.powerT[k] - dt);
    for (let i = 0; i < this.powerCD.length; i++) if (this.powerCD[i] > 0) this.powerCD[i] -= dt;
    this.padCD = Math.max(0, this.padCD - dt);
    this.flipT = Math.max(0, this.flipT - dt);
    if (this.mode === "climb" || this.mode === "zip" || this.mode === "mantle") this.airJumps = 1;
    if (this.mode !== "air") this.padLift = 0;
    if (this.mode === "ground" && this.padCD <= 0) {
      const i = this.padUnder();
      if (i !== null) {
        this.vel.y = PAD_LAUNCH * (this.powered(PW.jump) ? 1.2 : 1); this.mode = "air"; this.peakY = this.pos.y; this.padLift = 9; this.padCD = 0.25; this.coyote = 0;
        this.emit({ t: "bounce", i });
      }
    }
    this.landKick = Math.max(0, this.landKick - dt * 3);
    this.updateParts(dt);
    if (inp.jumpPressed) this.jumpBuf = 0.13; else this.jumpBuf -= dt;
    let mx = inp.mx, mz = inp.mz;
    const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    const moving = Math.hypot(mx, mz) > 0.1;
    const pos = this.pos;

    switch (this.mode) {
      case "ground": {
        if (moving) this.yaw = Math.atan2(mx, mz);
        const tgt = inp.walk ? 2.0 : (this.powered(PW.speed) ? 9.6 : 6.0) * this.mods.speedK;
        const acc = moving ? 45 : 38;
        let hx = this.vel.x, hz = this.vel.z;
        const ex = mx * tgt - hx, ez = mz * tgt - hz, dl = Math.hypot(ex, ez);
        if (dl > 0) { const s = Math.min(dl, acc * dt) / dl; hx += ex * s; hz += ez * s; }
        this.vel.x = hx; this.vel.z = hz;
        const hit = this.moveH(this.vel.x * dt, this.vel.z * dt, 0.45);
        if (hit && moving && (mx * -hit[1] + mz * -hit[2]) > 0.5) {
          const rel = hit[0].top - pos.y;
          if (rel > 0.45 && rel <= 1.3) { this.startMantle(hit[0], hit[1], hit[2]); return; }
        }
        this.railClamp();
        const s = this.findGround(pos.x, pos.z, pos.y, 0.45, 0.4);
        if (s) { pos.y = s.y; this.ground = s; }
        else { this.mode = "air"; this.coyote = 0.11; this.peakY = pos.y; this.vel.y = 0; break; }
        if (this.jumpBuf > 0) { this.doJump(); break; }
        const L = this.ladderNear();
        if (L) {
          const toward = (mx * -L.n.x + mz * -L.n.z) > 0.5;
          if ((toward || inp.grabPressed) && L.top > pos.y + 0.3) { this.startClimb(L); break; }
          if (inp.grabPressed && L.bottom < pos.y - 0.3) { this.startClimb(L); break; }
        }
        if (inp.grabPressed) { const z = this.zipNear(1.0); if (z) { this.startZip(z); break; } }
        const sp = hlen(this.vel);
        this.stepDist += sp * dt;
        this.runPhase += sp * dt * (2 * Math.PI / 1.7);
        if (sp > 0.4 && this.stepDist > (sp < 3 ? 0.6 : 0.85)) { this.stepDist = 0; this.emit({ t: "step", metal: this.ground.metal, walk: sp < 3 }); }
        if (sp < 0.3) this.runPhase = approach(this.runPhase % Math.PI, 0, dt * 4);
        this.level.washers.forEach((w, i) => {
          if (i === this.checkpoint && this.washerTouched) return;
          const front = add(w.p, mul(w.n, 1.4));
          if (hdist(front, pos) < 1.5 && Math.abs(pos.y - w.p.y) < 0.5) { this.checkpoint = i; this.washerTouched = true; this.emit({ t: "checkpoint", i }); }
        });
        if (Math.abs(pos.y - 0.18) < 0.02 && this.ground.partId === -1) this.lastWalk = V(pos.x, pos.y, pos.z);
        if (this.doorBuilt && hdist(pos, this.goal) < 0.8 && Math.abs(pos.y - this.goal.y) < 0.2) {
          this.mode = "exit"; this.exitT = 0; this.vel = V(); this.yaw = Math.atan2(this.goalDir.x, this.goalDir.z); this.emit({ t: "goal" });
        }
        break;
      }
      case "air": {
        if (moving) this.yaw = Math.atan2(mx, mz);
        let hx = this.vel.x, hz = this.vel.z;
        const tgt = (this.powered(PW.speed) ? 9.6 : 6.0) * this.mods.speedK;
        const ex = mx * tgt - hx, ez = mz * tgt - hz, dl = Math.hypot(ex, ez);
        const acc = moving ? 16 : 2;
        if (dl > 0) { const s = Math.min(dl, acc * dt) / dl; hx += ex * s; hz += ez * s; }
        this.vel.x = hx; this.vel.z = hz;
        let g = 25 * this.mods.gravityK;
        if (this.vel.y > 0 && !inp.jumpHeld && this.padLift === 0) g *= 2.2;
        this.vel.y = Math.max(this.vel.y - g * dt, this.powered(PW.feather) ? -5 : -42);
        if (this.powered(PW.feather) && this.vel.y <= 0) this.peakY = Math.min(this.peakY, pos.y + 2);
        this.coyote -= dt;
        if (this.coyote > 0 && this.jumpBuf > 0) { this.doJump(); break; }
        if (this.jumpBuf > 0 && this.airJumps > 0 && this.coyote <= 0) {
          this.airJumps--; this.jumpBuf = 0;
          this.vel.y = this.powered(PW.jump) ? 10.5 : 7.8;
          this.peakY = pos.y; this.padLift = 0; this.flipT = 0.5;
          this.emit({ t: "doubleJump" });
        }
        const hit = this.moveH(this.vel.x * dt, this.vel.z * dt, 0.02);
        if (hit && moving && (mx * -hit[1] + mz * -hit[2]) > 0.4) {
          const rel = hit[0].top - pos.y;
          if (rel > 0.02 && rel <= 1.3 && this.vel.y < 5) { this.startMantle(hit[0], hit[1], hit[2]); return; }
        }
        const ny = pos.y + this.vel.y * dt;
        if (this.vel.y <= 0) {
          let best = null;
          for (const s of this.surfaces(pos.x, pos.z)) if (s.y <= pos.y + 0.001 && s.y >= ny - 0.001 && (!best || s.y > best.y)) best = s;
          if (best) { this.land(best); break; }
        }
        pos.y = ny;
        this.peakY = Math.max(this.peakY, pos.y);
        const L = this.ladderNear();
        if (L && pos.y < L.top && (inp.grabPressed || (mx * -L.n.x + mz * -L.n.z) > 0.5)) { this.startClimb(L); break; }
        const z = this.zipNear(0.5);
        if (z) { this.startZip(z); break; }
        if (pos.y < -0.5) this.die("street");
        break;
      }
      case "climb": {
        const L = this.part(this.ladderId);
        if (!L || !L.active) { this.mode = "air"; this.peakY = pos.y; break; }
        const stand = L.ladderStand;
        pos.x = approach(pos.x, stand.x, 6 * dt); pos.z = approach(pos.z, stand.z, 6 * dt);
        this.yaw = Math.atan2(-L.n.x, -L.n.z);
        const v = clamp(inp.fwd, -1, 1);
        this.lungeT = Math.max(0, this.lungeT - dt);
        const rate = this.lungeT > 0 ? LUNGE_SPEED : v > 0 ? CLIMB_UP : CLIMB_SLIDE;
        const dy = (this.lungeT > 0 ? 1 : v) * rate * dt;
        pos.y += dy;
        this.climbPhase += Math.abs(dy);
        this.climbDist += Math.abs(dy);
        if (this.climbDist > 0.33) { this.climbDist = 0; this.emit({ t: "ladderStep" }); }
        const stacked = (above) => this.parts.find((q) => q.kind === KIND.ladder && q.active && q.id !== L.id && hdist(q.ladderStand, stand) < 0.4 &&
          (above ? q.bottom <= L.top + 0.35 && q.top > L.top + 0.2 : q.top >= L.bottom - 0.35 && q.bottom < L.bottom - 0.2));
        if (pos.y > L.top) { const L2 = stacked(true); if (L2) this.ladderId = L2.id; else pos.y = L.top; }
        if (pos.y < L.bottom) { const L2 = stacked(false); if (L2) this.ladderId = L2.id; else pos.y = L.bottom; }
        if (v < 0 && this.lungeT <= 0) { const s = this.findGround(pos.x, pos.z, pos.y, 0, 0.15); if (s) { pos.y = s.y; this.ground = s; this.mode = "ground"; this.peakY = pos.y; break; } }
        if ((v > 0 || this.lungeT > 0) && pos.y >= L.top - 0.05) {
          const tgt = sub(V(stand.x, pos.y, stand.z), mul(L.n, 0.95));
          const s = this.findGround(tgt.x, tgt.z, pos.y, 0.45, 0.45);
          if (s && !this.blocked(V(tgt.x, s.y, tgt.z))) {
            this.pos = V(tgt.x, s.y, tgt.z); this.ground = s; this.mode = "ground"; this.peakY = s.y;
            this.emit({ t: "step", metal: false, walk: true }); break;
          }
        }
        if (this.jumpBuf > 0 && inp.fwd > 0.3 && this.lungeT <= 0) {
          this.jumpBuf = 0; this.lungeT = 0.22; this.emit({ t: "ladderGrab" });
        } else if (this.jumpBuf > 0 && inp.fwd <= 0.3) {
          this.mode = "air"; this.jumpBuf = 0; this.peakY = pos.y;
          this.vel = add(mul(L.n, 4), V(0, 6.5, 0));
          this.yaw = Math.atan2(L.n.x, L.n.z);
          this.emit({ t: "jump" });
        }
        break;
      }
      case "zip": this.stepZip(dt); break;
      case "mantle": {
        this.mantleT += dt / this.mantleDur;
        const k = Math.min(this.mantleT, 1), f = this.mantleFrom, t = this.mantleTo;
        if (k < 0.6) this.pos = V(f.x, mix(f.y, t.y, smooth(0, 1, k / 0.6)), f.z);
        else { const e = smooth(0, 1, (k - 0.6) / 0.4); this.pos = V(mix(f.x, t.x, e), t.y, mix(f.z, t.z, e)); }
        if (this.mantleT >= 1) {
          this.mode = "ground";
          this.vel = mul(norm(add(flat(sub(t, f)), V(0.0001, 0, 0))), 1.5);
          this.peakY = this.pos.y; this.ground = { y: this.pos.y, metal: false, partId: -1 };
        }
        break;
      }
      case "stagger": {
        this.staggerT -= dt;
        this.vel.x = approach(this.vel.x, 0, 20 * dt); this.vel.z = approach(this.vel.z, 0, 20 * dt);
        this.moveH(this.vel.x * dt, this.vel.z * dt, 0.45);
        const s = this.findGround(pos.x, pos.z, pos.y, 0.45, 0.4);
        if (s) { pos.y = s.y; this.ground = s; } else { this.mode = "air"; this.peakY = pos.y; }
        if (this.staggerT <= 0 && this.mode === "stagger") this.mode = "ground";
        break;
      }
      case "dead": this.deadT += dt; break;
      case "wash": {
        this.washT -= dt;
        if (this.washT <= 0) {
          const w = this.level.washers[this.washerIndex];
          this.pos = V(w.p.x + w.n.x * 1.15, w.p.y + 0.9, w.p.z + w.n.z * 1.15);
          this.vel = add(mul(w.n, 3.2), V(0, 3.5, 0));
          this.mode = "air"; this.peakY = this.pos.y + 0.6;
          this.emit({ t: "popOut" });
        }
        break;
      }
      case "exit": {
        this.exitT += dt;
        const tgt = add(this.goal, mul(this.goalDir, 1.2));
        this.pos.x = approach(this.pos.x, tgt.x, 1.2 * dt); this.pos.z = approach(this.pos.z, tgt.z, 1.2 * dt);
        break;
      }
    }

    if (this.mode !== "dead" && this.mode !== "wash" && this.mode !== "exit" && this.pos.y < 1.6) {
      for (const c of this.cars) {
        const cp = this.carPos(c);
        const hl = c.alongX ? 2.1 + this.r : 0.95 + this.r, hw = c.alongX ? 0.95 + this.r : 2.1 + this.r;
        if (Math.abs(this.pos.x - cp.x) < hl && Math.abs(this.pos.z - cp.z) < hw) { this.die("car"); break; }
      }
    }
    if (this.mode !== "dead" && this.mode !== "wash") {
      const p = this.pos;
      const top = p.y + (this.mode === "zip" ? HANG + 0.3 : 2.0);
      const magnet = this.powered(PW.magnet);
      const L = this.level;
      for (let i = 0; i < L.coins.length; i++) {
        if (this.coinsTaken[i]) continue;
        const c = L.coins[i].p;
        const hit = magnet ? dist(c, add(p, V(0, 1, 0))) < 7 : hdist(c, p) < 0.8 && c.y > p.y - 0.35 && c.y < top;
        if (!hit) continue;
        const v = L.coins[i].value * (this.powered(PW.double) ? 2 : 1) * this.mods.coinK;
        this.coinsTaken[i] = true; this.bonus += v;
        this.emit({ t: "coin", i, v });
      }
      L.powers.forEach((pw, i) => {
        if (this.powerCD[i] <= 0 && hdist(pw.p, p) < 1.0 && pw.p.y > p.y - 0.35 && pw.p.y < top) {
          this.powerCD[i] = 90; this.powerT[pw.kind] = POWERS[pw.kind].dur; this.emit({ t: "power", i });
        }
      });
      L.pieces.forEach((pc, i) => {
        if (!this.piecesGot[i] && hdist(pc.p, p) < 1.3 && Math.abs(pc.p.y - p.y) < 1.2) { this.piecesGot[i] = true; this.emit({ t: "piece", i }); }
      });
    }
  }

  stepZip(dt) {
    const z = this.part(this.zipId);
    if (!z || !z.active) { this.mode = "air"; this.peakY = this.pos.y; return; }
    this.zipAge += dt;
    const L = Math.max(dist(z.ra, z.rb), 0.1);
    const p0 = z.ropePoint(this.zipT), p1 = z.ropePoint(Math.min(this.zipT + 0.01, 1));
    const dir = norm(sub(p1, p0)), sinA = -dir.y;
    const remaining = (1 - this.zipT) * L;
    this.zipSpeed += (25 * sinA - 0.25 * this.zipSpeed * this.zipSpeed - 0.5) * dt;
    if (remaining < 3.5) this.zipSpeed = approach(this.zipSpeed, 2.5, 9 * dt);
    this.zipSpeed = clamp(this.zipSpeed, 1.2, 14);
    this.zipT += this.zipSpeed * dt / L;
    this.pos = sub(z.ropePoint(Math.min(this.zipT, 1)), V(0, HANG, 0));
    this.yaw = Math.atan2(dir.x, dir.z);
    this.climbPhase += dt;
    const fd = flat(dir), fl = Math.max(hlen(fd), 0.01);
    const release = (up) => {
      this.mode = "air"; this.zipId = -1; this.peakY = this.pos.y;
      this.vel = add(mul(fd, Math.min(this.zipSpeed * fl, 3.5) / fl), V(0, -this.zipSpeed * sinA * 0.3 + up, 0));
      this.emit({ t: "zipRelease" });
    };
    const reachRoof = (ahead) => {
      const pos = this.pos;
      const prx = pos.x + fd.x * ahead, prz = pos.z + fd.z * ahead;
      for (const b of this.solids) {
        if (!(b.top > pos.y - 0.25 && b.top - pos.y <= HANG + 0.45 && pos.y + HANG + 0.2 > b.bottom)) continue;
        const over = pos.x > b.minX && pos.x < b.maxX && pos.z > b.minZ && pos.z < b.maxZ;
        if (over && !(this.zipAge > 0.4 && pos.y <= b.top + 0.02 && pos.y > b.top - 0.6)) continue;
        const qx = clamp(prx, b.minX, b.maxX), qz = clamp(prz, b.minZ, b.maxZ);
        if (!(over || (Math.hypot(qx - prx, qz - prz) < this.r + 0.05 && ((qx - pos.x) * fd.x + (qz - pos.z) * fd.z) > 0.02))) continue;
        this.zipId = -1; this.emit({ t: "zipRelease" });
        if (b.top - pos.y < 0.5) {
          pos.y = b.top; this.ground = { y: b.top, metal: false, partId: -1 };
          this.peakY = pos.y; this.mode = "ground"; this.vel = mul(fd, 2);
          this.emit({ t: "land", hard: false, metal: false, speed: 3 });
        } else {
          let nx = pos.x - qx, nz = pos.z - qz;
          if (Math.hypot(nx, nz) < 1e-3) { nx = -fd.x; nz = -fd.z; }
          const l = Math.hypot(nx, nz);
          this.startMantle(b, nx / l, nz / l);
        }
        return true;
      }
      return false;
    };
    if (reachRoof(0.15)) return;
    for (const b of this.solids) {
      const pos = this.pos;
      const qx = clamp(pos.x, b.minX, b.maxX), qz = clamp(pos.z, b.minZ, b.maxZ);
      if (Math.hypot(qx - pos.x, qz - pos.z) < this.r && pos.y + 0.7 < b.top && pos.y + HANG + 0.2 > b.bottom) {
        release(0);
        let ex = pos.x - qx + 0.0001, ez = pos.z - qz; const l = Math.hypot(ex, ez);
        pos.x = qx + ex / l * (this.r + 0.02); pos.z = qz + ez / l * (this.r + 0.02);
        break;
      }
    }
    if (this.mode !== "zip") return;
    if (remaining < 0.7) { if (reachRoof(0.9)) return; release(0); return; }
    if (this.jumpBuf > 0) { this.jumpBuf = 0; release(4.5); this.emit({ t: "jump" }); }
  }
}

/// Room settings → rules (same numbers as RoomSettings.mods() in Online.swift).
export function roomMods(s) {
  const m = defaultMods(); let bonus = 0;
  if (s.difficulty === "easy") { m.priceK = 0.7; m.deathDrop = 12; m.hardDrop = 7; bonus = 1500; }
  if (s.difficulty === "hard") { m.priceK = 1.3; m.deathDrop = 6; m.hardDrop = 3.5; bonus = -200; }
  if (s.difficulty === "master") { m.priceK = 1.6; m.deathDrop = 5; m.hardDrop = 3; bonus = -400; }
  if (s.speed) m.speedK = 1.45;
  if (s.lowGravity) { m.gravityK = 0.5; m.deathDrop *= 1.6; m.hardDrop *= 1.6; }
  if (s.oneHit) { m.deathDrop = 2.6; m.hardDrop = 2.5; }
  if (s.coinRush) m.coinK = 3;
  return [m, bonus];
}
