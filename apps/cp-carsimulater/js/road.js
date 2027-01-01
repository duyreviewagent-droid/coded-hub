// Freeway cross-section and the infinite centre line (ported from Road.swift).
import { RNG, Noise, smoothstep, clamp } from './util.js';

/// Cross-section (metres, positive = right of our direction of travel).
export const XS = {
  barrierHalf: 0.305,
  paveIn: 0.305,
  leftEdge: 1.8,
  laneW: 3.7,
  lanes: 4,
};
XS.rightEdge = XS.leftEdge + XS.laneW * XS.lanes; // 16.6
XS.rumble0 = XS.rightEdge + 0.35; XS.rumble1 = XS.rightEdge + 0.75;
XS.paveOut = XS.rightEdge + 3.0;                   // 19.6
XS.rail = 20.8;
XS.vergeOut = 22.5;
XS.paveW = XS.paveOut - XS.paveIn;
XS.laneCenter = i => XS.leftEdge + XS.laneW * (i + 0.5);
XS.lane = d => Math.floor((d - XS.leftEdge) / XS.laneW);

/// Centre line generated in 2 m steps from tangents, clothoids and arcs, with grades and banking.
export class RoadPath {
  static ds = 2;
  constructor(seed) {
    this.seed = seed;
    this.rng = new RNG(seed);
    this.pieces = [{ len: 600, k0: 0, k1: 0 }];
    this.pieceS = 0;
    this.x = 0; this.z = 0; this.heading = 0;
    this.sx = []; this.sz = []; this.sy = []; this.sh = []; this.sk = []; this.sb = [];
    this.push(0);
  }
  get count() { return this.sx.length; }

  height(s) {
    const sd = this.seed | 0;
    const a = Noise.perlin(s / 1600, 0.37, sd + 3) * 16;
    const b = Noise.perlin(s / 520, 3.3, sd + 4) * 3.2;
    return (a + b) * smoothstep(300, 900, s);
  }

  nextPiece() {
    if (this.pieces.length === 0) {
      const r = this.rng;
      const straight = r.range(350, 1400);
      this.pieces.push({ len: straight, k0: 0, k1: 0 });
      const rad = r.range(1500, 4200);
      const k = (r.chance(0.5) ? 1 : -1) / rad;
      const angle = r.range(0.12, 0.6);
      const spiral = r.range(160, 260);
      const arc = Math.max(80, angle * rad - spiral);
      this.pieces.push({ len: spiral, k0: 0, k1: k });
      this.pieces.push({ len: arc, k0: k, k1: k });
      this.pieces.push({ len: spiral, k0: k, k1: 0 });
    }
  }

  push(kappa) {
    const sNow = this.sx.length * RoadPath.ds;
    const e = clamp(kappa * 30 * 30 / 9.81 * 0.6, -0.05, 0.05);
    this.sx.push(this.x); this.sz.push(this.z); this.sy.push(this.height(sNow));
    this.sh.push(this.heading); this.sk.push(kappa); this.sb.push(e);
  }

  ensure(s) {
    const ds = RoadPath.ds;
    while ((this.sx.length - 1) * ds < s + 50) {
      this.nextPiece();
      const p = this.pieces[0];
      const t = Math.min(1, this.pieceS / p.len);
      const k = p.k0 + (p.k1 - p.k0) * t;
      const h0 = this.heading;
      this.heading += k * ds;
      const hm = (h0 + this.heading) / 2;
      this.x += Math.sin(hm) * ds;
      this.z -= Math.cos(hm) * ds;
      this.push(k);
      this.pieceS += ds;
      if (this.pieceS >= p.len) { this.pieceS -= p.len; this.pieces.shift(); }
    }
  }

  /// Interpolated sample at distance s. Returns a reused object unless `out` is given.
  at(s, out) {
    const sc = Math.max(0, s);
    this.ensure(sc);
    const f = sc / RoadPath.ds;
    const i = Math.min(Math.floor(f), this.sx.length - 2);
    const t = f - i;
    const o = out || {};
    o.x = this.sx[i] + (this.sx[i + 1] - this.sx[i]) * t;
    o.z = this.sz[i] + (this.sz[i + 1] - this.sz[i]) * t;
    o.y = this.sy[i] + (this.sy[i + 1] - this.sy[i]) * t;
    o.heading = this.sh[i] + (this.sh[i + 1] - this.sh[i]) * t;
    o.kappa = this.sk[i] + (this.sk[i + 1] - this.sk[i]) * t;
    o.bank = this.sb[i] + (this.sb[i + 1] - this.sb[i]) * t;
    return o;
  }

  grade(s) { return (this.at(s + 2, _ga).y - this.at(Math.max(0, s - 2), _gb).y) / 4; }

  /// World point for road coordinates (s, d); y is the pavement surface there.
  point(s, d, out) {
    const r = this.at(s, _pt);
    const o = out || {};
    o.x = r.x + Math.cos(r.heading) * d;
    o.y = r.y - d * r.bank;
    o.z = r.z + Math.sin(r.heading) * d;
    return o;
  }

  /// Project a world xz point to road coordinates from a nearby guess.
  project(px, pz, hint) {
    let s = Math.max(0, hint);
    const r = _pr;
    for (let k = 0; k < 4; k++) {
      this.at(s, r);
      const along = (px - r.x) * Math.sin(r.heading) + (pz - r.z) * -Math.cos(r.heading);
      s = Math.max(0, s + along);
      if (Math.abs(along) < 0.001) break;
    }
    this.at(s, r);
    const d = (px - r.x) * Math.cos(r.heading) + (pz - r.z) * Math.sin(r.heading);
    return { s, d };
  }
}
const _ga = {}, _gb = {}, _pt = {}, _pr = {};
