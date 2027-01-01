// hydralic-pressX-simulator — the squish engine. Pure maths on Float32Arrays (no three.js), so node tests can drive it.
//
// The chamber is a box of plates. Every plate is a plane with an outward unit normal u (centre → ram) and a face
// distance h: nothing may sit where dot(p, u) > h. A pressing plate lowers h. Whatever it overlaps is first slid
// across the chamber (until it meets the opposite plate), then compressed: squashed along u with a profile that
// can concentrate near the plate (hollow cans fold from the end that is hit), spread sideways by a Poisson-like
// factor with a barrel profile (friction holds the contact faces), and crumpled with noise for shells.
// Elastic materials keep a "plastic" copy of the shape and spring back towards it when the plate lets go.

export const H = 0.85;                       // home distance of every plate from the chamber centre
export const PLATE_T = 0.08;                 // plate thickness
export const AXES = {
  top: [0, 1, 0], bottom: [0, -1, 0], left: [-1, 0, 0], right: [1, 0, 0], front: [0, 0, 1], back: [0, 0, -1],
};

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

// ---------------------------------------------------------------- value noise (deterministic, for crumples)
function h3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 1440662683) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
}
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let xf = x - xi, yf = y - yi, zf = z - zi;
  xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(h3(xi, yi, zi), h3(xi + 1, yi, zi), xf), l(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), xf), yf),
    l(l(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), xf), l(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), xf), yf), zf);
}

// ---------------------------------------------------------------- behaviours (how a material reacts)
// sigma: effective crush stress (MPa) over the object's real cross-section → yield force
// ey: strain where the force curve reaches yield, hard: work hardening, dens: densification (hollow → solid lump)
// nu: sideways spread (0.5 = keeps its volume), barrel: bulge in the middle, localize: >1 folds near the plate
// crumple: wrinkle amount (shells), elastic: 0..1 springs back, relax: spring-back rate, minFrac: thinnest it gets
// breakAt: brittle strain (shatters), sound: which crunch family plays
export const BEH = {
  metalShell:  { sigma: 0.35, ey: 0.02, hard: 0.6, dens: 0.012, nu: 0.12, barrel: 0.3, localize: 2.4, crumple: 0.22, cf: 7, elastic: 0, minFrac: 0.05, sound: 'tin' },
  metalThick:  { sigma: 6, ey: 0.03, hard: 1.0, dens: 0.02, nu: 0.25, barrel: 0.4, localize: 1.6, crumple: 0.08, cf: 4, elastic: 0, minFrac: 0.08, sound: 'steel' },
  metalSolid:  { sigma: 60, ey: 0.01, hard: 1.4, dens: 0.0, nu: 0.5, barrel: 0.6, localize: 1, crumple: 0.0, cf: 0, elastic: 0, minFrac: 0.12, sound: 'steel' },
  softMetal:   { sigma: 12, ey: 0.01, hard: 0.8, dens: 0.0, nu: 0.5, barrel: 0.7, localize: 1, crumple: 0.0, cf: 0, elastic: 0, minFrac: 0.06, sound: 'steel' },
  superHard:   { sigma: 1600, ey: 0.006, hard: 2.0, dens: 0.0, nu: 0.5, barrel: 0.5, localize: 1, crumple: 0, cf: 0, elastic: 0, minFrac: 0.2, sound: 'steel' },
  rubber:      { sigma: 0.25, ey: 0.15, hard: 0.6, dens: 0.05, nu: 0.48, barrel: 0.5, localize: 1, crumple: 0, cf: 0, elastic: 1, relax: 9, minFrac: 0.12, sound: 'rubber' },
  pressurized: { sigma: 0.08, ey: 0.1, hard: 2.0, dens: 0.0, nu: 0.45, barrel: 0.3, localize: 1, crumple: 0, cf: 0, elastic: 1, relax: 12, minFrac: 0.2, sound: 'rubber' },
  foam:        { sigma: 0.02, ey: 0.05, hard: 0.2, dens: 0.03, nu: 0.04, barrel: 0.2, localize: 1.3, crumple: 0.02, cf: 9, elastic: 0.9, relax: 3, minFrac: 0.07, sound: 'soft' },
  bread:       { sigma: 0.015, ey: 0.05, hard: 0.2, dens: 0.04, nu: 0.08, barrel: 0.3, localize: 1.4, crumple: 0.04, cf: 8, elastic: 0.25, relax: 1.5, minFrac: 0.07, sound: 'soft' },
  plush:       { sigma: 0.01, ey: 0.1, hard: 0.3, dens: 0.04, nu: 0.2, barrel: 0.5, localize: 1, crumple: 0.03, cf: 6, elastic: 0.7, relax: 2, minFrac: 0.1, sound: 'soft' },
  jelly:       { sigma: 0.004, ey: 0.1, hard: 0.2, dens: 0.0, nu: 0.5, barrel: 0.8, localize: 1, crumple: 0, cf: 0, elastic: 0.85, relax: 5, minFrac: 0.06, sound: 'squish' },
  soft:        { sigma: 0.25, ey: 0.04, hard: 0.3, dens: 0.0, nu: 0.48, barrel: 0.8, localize: 1, crumple: 0.03, cf: 5, elastic: 0.05, relax: 3, minFrac: 0.05, sound: 'squish' },
  clay:        { sigma: 0.15, ey: 0.03, hard: 0.2, dens: 0.0, nu: 0.5, barrel: 0.9, localize: 1, crumple: 0.0, cf: 0, elastic: 0, minFrac: 0.04, sound: 'squish' },
  wax:         { sigma: 1.2, ey: 0.03, hard: 0.4, dens: 0.0, nu: 0.5, barrel: 0.7, localize: 1, crumple: 0.02, cf: 5, elastic: 0, minFrac: 0.05, sound: 'crunch' },
  plasticShell:{ sigma: 0.3, ey: 0.04, hard: 0.5, dens: 0.02, nu: 0.15, barrel: 0.3, localize: 1.8, crumple: 0.18, cf: 6, elastic: 0.15, relax: 2, minFrac: 0.05, sound: 'plastic' },
  plasticHard: { sigma: 8, ey: 0.03, hard: 0.6, dens: 0.0, nu: 0.35, barrel: 0.4, localize: 1.3, crumple: 0.05, cf: 5, elastic: 0, minFrac: 0.1, breakAt: 0.28, sound: 'plastic' },
  paper:       { sigma: 0.12, ey: 0.03, hard: 0.5, dens: 0.03, nu: 0.08, barrel: 0.3, localize: 1.8, crumple: 0.2, cf: 9, elastic: 0, minFrac: 0.04, sound: 'paper' },
  wood:        { sigma: 9, ey: 0.03, hard: 0.2, dens: 0.0, nu: 0.15, barrel: 0.2, localize: 1, crumple: 0.02, cf: 4, elastic: 0, minFrac: 0.15, breakAt: 0.07, sound: 'wood' },
  glass:       { sigma: 25, ey: 0.012, hard: 0, dens: 0.0, nu: 0.1, barrel: 0, localize: 1, crumple: 0, cf: 0, elastic: 0, minFrac: 0.3, breakAt: 0.012, sound: 'glass' },
  ceramic:     { sigma: 40, ey: 0.01, hard: 0, dens: 0.0, nu: 0.1, barrel: 0, localize: 1, crumple: 0, cf: 0, elastic: 0, minFrac: 0.3, breakAt: 0.01, sound: 'ceramic' },
  stone:       { sigma: 30, ey: 0.01, hard: 0, dens: 0.0, nu: 0.1, barrel: 0, localize: 1, crumple: 0, cf: 0, elastic: 0, minFrac: 0.3, breakAt: 0.01, sound: 'stone' },
  ice:         { sigma: 4, ey: 0.01, hard: 0, dens: 0.0, nu: 0.1, barrel: 0, localize: 1, crumple: 0, cf: 0, elastic: 0, minFrac: 0.3, breakAt: 0.01, sound: 'glass' },
  gem:         { sigma: 5000, ey: 0.004, hard: 0, dens: 0.0, nu: 0.1, barrel: 0, localize: 1, crumple: 0, cf: 0, elastic: 0, minFrac: 0.3, breakAt: 0.004, sound: 'glass' },
  shellEgg:    { sigma: 0.15, ey: 0.02, hard: 0, dens: 0.0, nu: 0.1, barrel: 0, localize: 1, crumple: 0, cf: 0, elastic: 0, minFrac: 0.3, breakAt: 0.03, sound: 'ceramic' },
  crisp:       { sigma: 0.6, ey: 0.02, hard: 0.1, dens: 0.0, nu: 0.15, barrel: 0.1, localize: 1, crumple: 0.05, cf: 6, elastic: 0, minFrac: 0.2, breakAt: 0.05, sound: 'crunch' },
};

// Force on a plate (tonnes) for a strain along it.
export function forceCurve(beh, Fy, eps) {
  if (eps <= 0) return 0;
  const base = Math.min(1, eps / beh.ey);
  const dens = beh.dens ? beh.dens * Math.pow(eps / Math.max(0.03, 1 - eps), 2) : 0;
  return Fy * (base + beh.hard * eps + dens);
}

// ---------------------------------------------------------------- plates
export class Plate {
  constructor(id, u, axis = true) {
    this.id = id; this.u = u.slice(); this.axis = axis;
    this.h = H; this.home = H; this.enabled = id === 'top' || id === 'bottom' ? true : false;
    this.cmd = 0;          // +1 press, -1 retract, 0 hold
    this.speed = 0;        // current inward speed (units/s, + = closing)
    this.contact = false; this.force = 0; this.stalled = false; this.bottomed = false;
    this.Fy = 1; this.restExt = 1; this.eps = 0;
  }
  setDir(u) { const l = Math.hypot(u[0], u[1], u[2]); this.u = [u[0] / l, u[1] / l, u[2] / l]; }
}

// ---------------------------------------------------------------- bodies
// part: { p: live positions (the geometry's own array), q: plastic shape, r: rest shape, a: per-vertex strain }
export class Body {
  constructor(parts, beh, o = {}) {
    this.parts = parts.map(p => ({ p: p.p, q: p.q || Float32Array.from(p.p), r: p.r || Float32Array.from(p.p), a: p.a || new Float32Array(p.p.length / 3), dirty: true, ...p.extra }));
    this.beh = beh; this.rigid = !!o.rigid; this.v = [0, 0, 0]; this.w = [0, 0, 0];
    this.c = [0, 0, 0]; this.sleep = false; this.active = true; this.relaxLeft = 0;
    this.ext = null; this.alive = true; this.tag = o.tag || '';
    this.count = 0; for (const p of this.parts) this.count += p.p.length / 3;
    if (this.rigid) this.centroid();
  }
  centroid() {
    let x = 0, y = 0, z = 0, n = 0;
    for (const { p } of this.parts) for (let i = 0; i < p.length; i += 3) { x += p[i]; y += p[i + 1]; z += p[i + 2]; n++; }
    this.c = [x / n, y / n, z / n];
  }
  translate(dx, dy, dz, plasticToo = true) {
    for (const pt of this.parts) {
      const { p, q } = pt;
      for (let i = 0; i < p.length; i += 3) { p[i] += dx; p[i + 1] += dy; p[i + 2] += dz; }
      if (plasticToo) for (let i = 0; i < q.length; i += 3) { q[i] += dx; q[i + 1] += dy; q[i + 2] += dz; }
      pt.dirty = true;
    }
    this.c[0] += dx; this.c[1] += dy; this.c[2] += dz;
  }
  // max/min of dot(p,u) for every plate, plus the axis bounding box
  extents(plates) {
    const n = plates.length, mx = new Float64Array(n).fill(-1e9), mn = new Float64Array(n).fill(1e9);
    const U = plates.map(pl => pl.u), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const { p } of this.parts) {
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i], y = p[i + 1], z = p[i + 2];
        if (x < lo[0]) lo[0] = x; if (x > hi[0]) hi[0] = x;
        if (y < lo[1]) lo[1] = y; if (y > hi[1]) hi[1] = y;
        if (z < lo[2]) lo[2] = z; if (z > hi[2]) hi[2] = z;
        for (let k = 0; k < n; k++) {
          const u = U[k], d = x * u[0] + y * u[1] + z * u[2];
          if (d > mx[k]) mx[k] = d; if (d < mn[k]) mn[k] = d;
        }
      }
    }
    return this.ext = { mx, mn, lo, hi };
  }
}

// ---------------------------------------------------------------- the simulation
export class Sim {
  constructor() {
    this.plates = Object.entries(AXES).map(([id, u]) => new Plate(id, u));
    this.angle = new Plate('angle', [0.7071, 0.7071, 0], false); this.angle.enabled = false;
    this.bodies = []; this.main = null;
    this.capacity = 150;          // press rating (tonnes)
    this.approach = 1.1;          // units/s when nothing is in the way
    this.pressSpeed = 0.14;       // units/s while squeezing (scaled by the speed slider)
    this.retractSpeed = 0.7;
    this.speedMul = 1;
    this.g = 20;                  // gravity in chamber units (depends on the object's real size)
    this.minGap = 0.012;
    this.stats = { deform: 0, clamp: 0, fragHit: 0, impact: 0 };
  }
  get all() { return this.angle.enabled ? [...this.plates, this.angle] : this.plates; }
  plate(id) { return id === 'angle' ? this.angle : this.plates.find(p => p.id === id); }
  opposite(pl) { return this.plates.find(o => o.u[0] === -pl.u[0] && o.u[1] === -pl.u[1] && o.u[2] === -pl.u[2]); }

  // lowest h a plate may reach (opposite plate face + gap; the angle ram stops a little short of the centre)
  minH(pl) {
    if (!pl.axis) return -0.25;
    const o = this.opposite(pl);
    return -o.h + this.minGap;
  }

  step(dt) {
    const s = this.stats; s.deform = 0; s.clamp = 0; s.fragHit = 0; s.impact = 0;
    const n = Math.max(1, Math.ceil(dt / (1 / 60) - 0.01));
    for (let k = 0; k < n; k++) this.sub(dt / n);
    this.bodies = this.bodies.filter(b => b.alive);
  }

  sub(dt) {
    const plates = this.all, main = this.main && this.main.alive ? this.main : null;
    // ---- 1. move the plates
    for (const pl of plates) {
      pl.speed = 0; pl.stalled = false; pl.bottomed = false;
      const cmd = pl.enabled ? pl.cmd : -1;
      if (cmd > 0) {
        let v = (pl.contact ? this.pressSpeed : this.approach) * this.speedMul;
        let step = v * dt;
        if (pl.contact && main && !main.rigid) {
          const epsNext = pl.eps + step / Math.max(1e-4, pl.restExt);
          if (epsNext > 1 - main.beh.minFrac) { step = 0; pl.bottomed = true; }
          else if (forceCurve(main.beh, pl.Fy, epsNext) > this.capacity) { step = 0; pl.stalled = true; }
        }
        // a pile of shards can still be squeezed but fights back
        if (pl.contact && !main && this.fragLoad(pl) > this.capacity) { step = 0; pl.stalled = true; }
        const mh = this.minH(pl);
        if (pl.h - step < mh) { step = Math.max(0, pl.h - mh); if (step === 0) pl.bottomed = true; }
        pl.h -= step; pl.speed = step / dt;
      } else if (cmd < 0 && pl.h < pl.home) {
        const step = Math.min(pl.home - pl.h, this.retractSpeed * this.speedMul * dt);
        pl.h += step; pl.speed = -step / dt;
      }
    }
    // ---- 2. the main (unbroken) object
    if (main) this.stepMain(main, plates, dt);
    // ---- 3. loose pieces (shards, fragments)
    for (const b of this.bodies) if (b.rigid && b.alive) this.stepRigid(b, plates, dt);
    // ---- 4. contacts + forces for the next step
    for (const pl of plates) { pl.contact = false; pl.force = 0; pl.eps = 0; }
    if (main) {
      const e = main.extents(plates);
      plates.forEach((pl, k) => {
        pl.contact = e.mx[k] >= pl.h - 3e-4;
        pl.eps = Math.max(0, 1 - (e.mx[k] - e.mn[k]) / pl.restExt);
        pl.force = pl.contact ? forceCurve(main.beh, pl.Fy, pl.eps) : 0;
      });
      // the bed always carries the object's weight even when nothing presses (no force shown for that)
      for (const pl of plates) if (pl.contact && !this.isLoaded(pl, plates, e)) pl.force = 0;
    } else {
      for (const pl of plates) {
        let touching = 0;
        for (const b of this.bodies) if (b.rigid && b.ext) { const k = plates.indexOf(pl); if (k >= 0 && b.ext.mx[k] >= pl.h - 2e-3) touching++; }
        pl.contact = touching > 0;
        pl.force = touching ? this.fragLoad(pl) : 0;
      }
    }
  }

  // a plate only carries load when something is pushing back against it from the other side
  isLoaded(pl, plates, e) {
    for (let j = 0; j < plates.length; j++) {
      const o = plates[j]; if (o === pl) continue;
      const c = pl.u[0] * o.u[0] + pl.u[1] * o.u[1] + pl.u[2] * o.u[2];
      if (c < -0.3 && e.mx[j] >= o.h - 3e-4) return true;
    }
    return false;
  }

  fragLoad(pl) {
    let n = 0; const k = this.all.indexOf(pl);
    for (const b of this.bodies) if (b.rigid && b.ext && k >= 0 && b.ext.mx[k] >= pl.h - 2e-3) n++;
    return (this.fragFy || 1) * 0.004 * n;
  }

  stepMain(b, plates, dt) {
    const beh = b.beh, e1 = 1 - (beh.elastic || 0);
    // spring back towards the plastic shape
    if (beh.elastic > 0) {
      const k = 1 - Math.exp(-(beh.relax || 4) * dt);
      for (const pt of b.parts) {
        const { p, q } = pt; let mv = 0;
        for (let i = 0; i < p.length; i++) { const d = (q[i] - p[i]) * k; p[i] += d; if (d > mv) mv = d; else if (-d > mv) mv = -d; }
        if (mv > 2e-6) pt.dirty = true;
      }
    }
    // gravity: drop onto the bed unless two opposite plates grip it
    let e = b.extents(plates);
    const bi = plates.findIndex(p => p.id === 'bottom');
    const bed = plates[bi];
    const gap = bed.h - e.mx[bi];
    let gripped = false;
    for (let i = 0; i < plates.length && !gripped; i++) for (let j = i + 1; j < plates.length; j++) {
      const a = plates[i], c = plates[j];
      if (a.u[0] * c.u[0] + a.u[1] * c.u[1] + a.u[2] * c.u[2] < -0.5 && a.u[1] > -0.5 && c.u[1] > -0.5 && e.mx[i] >= a.h - 1e-3 && e.mx[j] >= c.h - 1e-3) { gripped = true; break; }
    }
    if (gap > 1e-4 && !gripped) {
      b.v[1] -= this.g * dt;
      const dy = Math.max(-gap, b.v[1] * dt);
      b.translate(0, dy, 0);
      if (-dy >= gap - 1e-6) { this.stats.impact = Math.max(this.stats.impact, -b.v[1]); b.v[1] = 0; }
      e = b.extents(plates);
    } else b.v[1] = 0;

    // every plate that overlaps the object pushes it, then squeezes it
    for (let i = 0; i < plates.length; i++) {
      const pl = plates[i];
      const pen = e.mx[i] - pl.h;
      if (pen <= 1e-7) continue;
      let room = Infinity;
      for (let j = 0; j < plates.length; j++) {
        if (j === i) continue;
        const o = plates[j], c = pl.u[0] * o.u[0] + pl.u[1] * o.u[1] + pl.u[2] * o.u[2];
        if (c < -0.3) room = Math.min(room, (o.h - e.mx[j]) / -c);
      }
      // things resting on the bed only slide sideways (friction) — they never get pushed down through it
      const move = clamp(Math.min(pen, room), 0, pen);
      if (move > 1e-7) b.translate(-pl.u[0] * move, -pl.u[1] * move, -pl.u[2] * move);
      const rem = pen - move;
      if (rem > 1e-7) { this.compress(b, pl, e.mx[i] - move, e.mn[i] - move, rem, e1); this.stats.deform += rem / Math.max(1e-3, pl.restExt); }
      e = b.extents(plates);
    }
    // finally nothing may poke through any plate (squeezes material flat against the walls)
    let cl = 0;
    const U = plates.map(p => p.u), Hh = plates.map(p => p.h);
    for (const pt of b.parts) {
      const { p, q } = pt;
      for (let i = 0; i < p.length; i += 3) {
        for (let k = 0; k < U.length; k++) {
          const u = U[k], d = p[i] * u[0] + p[i + 1] * u[1] + p[i + 2] * u[2] - Hh[k];
          if (d > 0) {
            p[i] -= u[0] * d; p[i + 1] -= u[1] * d; p[i + 2] -= u[2] * d;
            q[i] -= u[0] * d * e1; q[i + 1] -= u[1] * d * e1; q[i + 2] -= u[2] * d * e1;
            cl += d; pt.dirty = true;
          }
        }
      }
    }
    this.stats.clamp += cl / Math.max(1, b.count);
  }

  // squash body b by `del` along plate pl. b = current max dot, a = current min dot (the anchored side)
  compress(body, pl, b, a, del, e1) {
    const beh = body.beh, u = pl.u, L = b - a;
    if (L < 1e-5) return;
    const k = Math.max(1, Math.min(beh.localize || 1, 0.45 * L / del));
    const ex = body.ext, cx = (ex.lo[0] + ex.hi[0]) / 2, cy = (ex.lo[1] + ex.hi[1]) / 2, cz = (ex.lo[2] + ex.hi[2]) / 2;
    const nu = beh.nu, barrel = beh.barrel, cr = beh.crumple || 0, cf = beh.cf || 6;
    for (const pt of body.parts) {
      const { p, q, r, a: acc } = pt;
      // crumple noise only depends on the rest shape, so it's worked out once per vertex
      if (cr > 0 && !pt.nz) {
        const nv = p.length / 3; pt.nz = new Float32Array(nv); pt.nz2 = new Float32Array(nv);
        for (let i = 0, vi = 0; vi < nv; i += 3, vi++) {
          const R0 = r[i] * cf, R1 = r[i + 1] * cf, R2 = r[i + 2] * cf;
          pt.nz[vi] = noise3(R0, R1, R2) * 0.75 + noise3(R0 * 2.3 + 7, R1 * 2.3, R2 * 2.3) * 0.35;
          pt.nz2[vi] = noise3(R1 + 3, R2, R0) * 0.25;
        }
      }
      const NZ = pt.nz, NZ2 = pt.nz2;
      for (let i = 0, vi = 0; i < p.length; i += 3, vi++) {
        const x = p[i], y = p[i + 1], z = p[i + 2];
        const d = x * u[0] + y * u[1] + z * u[2];
        const t = clamp((d - a) / L, 0, 1);
        const w = k === 1 ? t : Math.pow(t, k);
        const dl = del * k * (k === 1 ? 1 : Math.pow(t, k - 1)) / L;      // local strain increment
        let nx = x - u[0] * del * w, ny = y - u[1] * del * w, nz = z - u[2] * del * w;
        // sideways spread around the axis through the centre
        let rx = x - cx, ry = y - cy, rz = z - cz;
        const ru = rx * u[0] + ry * u[1] + rz * u[2];
        rx -= u[0] * ru; ry -= u[1] * ru; rz -= u[2] * ru;
        const s = nu * dl * (1 + barrel * (1.5 * (1 - (2 * t - 1) * (2 * t - 1)) - 1));
        nx += rx * s; ny += ry * s; nz += rz * s;
        if (cr > 0 && dl > 0) {
          const rl = Math.hypot(rx, ry, rz);
          if (rl > 1e-5) {
            const nn = NZ[vi] + 0.45 * Math.sin((r[i] * u[0] + r[i + 1] * u[1] + r[i + 2] * u[2]) * cf * 2.1);
            const m = cr * dl * nn * 0.6 / rl;
            nx += rx * m; ny += ry * m; nz += rz * m;
            // a little out-of-plane wrinkle along the axis too
            const m2 = cr * dl * NZ2[vi];
            nx += u[0] * m2; ny += u[1] * m2; nz += u[2] * m2;
          }
        }
        q[i] += (nx - x) * e1; q[i + 1] += (ny - y) * e1; q[i + 2] += (nz - z) * e1;
        p[i] = nx; p[i + 1] = ny; p[i + 2] = nz;
        acc[vi] += dl;
      }
      pt.dirty = true;
    }
  }

  // loose fragments: gravity, spin, bounce off plates, get flattened when trapped
  stepRigid(b, plates, dt) {
    let e = b.ext || b.extents(plates);
    // wake when a closing plate reaches it
    if (b.sleep) {
      let woke = false;
      plates.forEach((pl, k) => { if (pl.speed > 0 && e.mx[k] >= pl.h - 1e-3) woke = true; if (e.mx[k] > pl.h) woke = true; });
      const bi = plates.findIndex(p => p.id === 'bottom');
      if (plates[bi].h - e.mx[bi] > 2e-3) woke = true;            // bed dropped away
      if (!woke) return;
      b.sleep = false;
    }
    b.v[1] -= this.g * dt;
    const dx = b.v[0] * dt, dy = b.v[1] * dt, dz = b.v[2] * dt;
    const ang = Math.hypot(b.w[0], b.w[1], b.w[2]) * dt;
    // rotate about the centroid (Rodrigues)
    if (ang > 1e-6) {
      const l = ang / dt, ax = b.w[0] / l, ay = b.w[1] / l, az = b.w[2] / l, cs = Math.cos(ang), sn = Math.sin(ang), oc = 1 - cs;
      const m = [cs + ax * ax * oc, ax * ay * oc - az * sn, ax * az * oc + ay * sn,
        ay * ax * oc + az * sn, cs + ay * ay * oc, ay * az * oc - ax * sn,
        az * ax * oc - ay * sn, az * ay * oc + ax * sn, cs + az * az * oc];
      const [cx, cy, cz] = b.c;
      for (const pt of b.parts) {
        const { p, n } = pt;
        for (let i = 0; i < p.length; i += 3) {
          const x = p[i] - cx, y = p[i + 1] - cy, z = p[i + 2] - cz;
          p[i] = cx + m[0] * x + m[1] * y + m[2] * z; p[i + 1] = cy + m[3] * x + m[4] * y + m[5] * z; p[i + 2] = cz + m[6] * x + m[7] * y + m[8] * z;
        }
        if (n) for (let i = 0; i < n.length; i += 3) {
          const x = n[i], y = n[i + 1], z = n[i + 2];
          n[i] = m[0] * x + m[1] * y + m[2] * z; n[i + 1] = m[3] * x + m[4] * y + m[5] * z; n[i + 2] = m[6] * x + m[7] * y + m[8] * z;
        }
        pt.dirty = true; pt.nrot = true;
      }
    }
    b.translate(dx, dy, dz, false);
    e = b.extents(plates);
    let onBed = false, squeezed = false;
    for (let k = 0; k < plates.length; k++) {
      const pl = plates[k], pen = e.mx[k] - pl.h;
      if (pen <= 0) continue;
      const u = pl.u;
      b.translate(-u[0] * pen, -u[1] * pen, -u[2] * pen, false);
      for (let j = 0; j < plates.length; j++) { const c = u[0] * plates[j].u[0] + u[1] * plates[j].u[1] + u[2] * plates[j].u[2]; e.mx[j] -= pen * c; e.mn[j] -= pen * c; }
      const vn = b.v[0] * u[0] + b.v[1] * u[1] + b.v[2] * u[2];
      const rel = vn + Math.max(0, pl.speed);
      if (rel > 0) {
        if (rel > 0.4) this.stats.fragHit += rel;
        const rest = rel > 1 ? 0.25 : 0;
        b.v[0] -= u[0] * rel * (1 + rest); b.v[1] -= u[1] * rel * (1 + rest); b.v[2] -= u[2] * rel * (1 + rest);
      }
      const f = Math.exp(-dt * 7);            // friction against the steel
      const vn2 = b.v[0] * u[0] + b.v[1] * u[1] + b.v[2] * u[2];
      for (let a = 0; a < 3; a++) b.v[a] = u[a] * vn2 + (b.v[a] - u[a] * vn2) * f;
      b.w[0] *= f; b.w[1] *= f; b.w[2] *= f;
      if (pl.id === 'bottom') onBed = true;
      if (pl.speed > 0) squeezed = true;
    }
    // still poking through (trapped between closing plates) → flatten it
    let cl = 0;
    for (const pt of b.parts) {
      const { p } = pt;
      for (let i = 0; i < p.length; i += 3) for (const pl of plates) {
        const u = pl.u, d = p[i] * u[0] + p[i + 1] * u[1] + p[i + 2] * u[2] - pl.h;
        if (d > 0) { p[i] -= u[0] * d; p[i + 1] -= u[1] * d; p[i + 2] -= u[2] * d; cl += d; pt.dirty = true; pt.flat = true; }
      }
    }
    if (cl > 0) { this.stats.clamp += cl * 0.002; b.centroid(); b.extents(plates); }
    if (onBed && !squeezed && Math.hypot(b.v[0], b.v[1], b.v[2]) < 0.04 && Math.hypot(b.w[0], b.w[1], b.w[2]) < 0.3) { b.v = [0, 0, 0]; b.w = [0, 0, 0]; b.sleep = true; }
  }
}
