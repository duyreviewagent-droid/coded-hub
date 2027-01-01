// Marble Run Simulator — piece geometry. Pure maths (no three.js, no Rapier): the page and the node tests share it.
// Units are centimetres. A table cell is 6 cm, heights go in 0.5 cm steps, marbles are 16 mm glass.
//
// Every track is a "path" of sample points: the spot where the marble's bottom touches the groove floor.
// Physics never uses triangle meshes for grooves — each groove is a bundle of capsule "rails" laid along the path,
// so the marble rolls over perfectly smooth, seam-free surfaces (capsule chains join on their round caps).

export const W = 6, STEP = 0.5, MR = 0.8, RG = 1.05, CR = 0.3, HW = 1.7, BODY = 0.9;
export const GX = 26, GZ = 18, MAXH = 120;
const D2R = Math.PI / 180;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dist = (a, b) => len(sub(a, b));
const smooth = t => t * t * (3 - 2 * t);
function rotAxis(v, k, a) {           // Rodrigues: rotate v about unit axis k by angle a
  const c = Math.cos(a), s = Math.sin(a), kv = cross(k, v), kd = dot(k, v);
  return [v[0] * c + kv[0] * s + k[0] * kd * (1 - c), v[1] * c + kv[1] * s + k[1] * kd * (1 - c), v[2] * c + kv[2] * s + k[2] * kd * (1 - c)];
}

// ---------------------------------------------------------------- grid ↔ world
export const cellX = gx => (gx - GX / 2 + 0.5) * W;
export const cellZ = gz => (gz - GZ / 2 + 0.5) * W;
export const gridX = x => Math.round(x / W + GX / 2 - 0.5);
export const gridZ = z => Math.round(z / W + GZ / 2 - 0.5);
export const inGrid = (gx, gz) => gx >= 0 && gz >= 0 && gx < GX && gz < GZ;

// ---------------------------------------------------------------- paths
// seg[i] is the profile of the stretch from sample i to i+1: 'open' groove, closed 'tube', or 'walls' (side walls only).
export class Path {
  constructor(o = {}) { this.pts = []; this.seg = []; this.sup = []; this.hint = []; this.mode = o.mode || 'up'; this.b0 = o.b0 || null; this.bank = o.bank ?? 0.55; }
  push(p, type, sup, hint = null) {
    if (this.pts.length) { if (dist(p, this.pts[this.pts.length - 1]) < 1e-5) return this; this.seg.push(type); this.sup.push(sup); }
    this.pts.push(p); this.hint.push(hint); return this;
  }
  line(a, b, n = 1, type = 'open', sup = true) { for (let i = 0; i <= n; i++) this.push(lerp(a, b, i / n), type, sup); return this; }
  arc(cx, cz, R, f0, f1, y0, y1, n, type = 'open', sup = true) {
    for (let i = 0; i <= n; i++) { const t = i / n, f = (f0 + (f1 - f0) * t) * D2R; this.push([cx + R * Math.cos(f), y0 + (y1 - y0) * t, cz + R * Math.sin(f)], type, sup); }
    return this;
  }
  bez(p0, p1, p2, p3, n, type = 'open', sup = true) {
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      this.push(add(add(mul(p0, u * u * u), mul(p1, 3 * u * u * t)), add(mul(p2, 3 * u * t * t), mul(p3, t * t * t))), type, sup);
    }
    return this;
  }
  // hint(t, p) → which way "groove up" should point (e.g. at a loop's centre)
  fn(f, n, type = 'open', sup = true, hint = null) { for (let i = 0; i <= n; i++) { const p = f(i / n); this.push(p, type, sup, hint ? hint(i / n, p) : null); } return this; }
}

// Tangent (T), groove-up (B) and lateral (N) for every sample. 'up' mode keeps the groove upright (with banking on
// bends), 'transport' carries the frame round loops so "up" points at the loop centre.
export function frames(path) {
  const P = path.pts, n = P.length, T = [], B = [], N = [], S = [0];
  for (let i = 0; i < n; i++) T.push(norm(sub(P[Math.min(i + 1, n - 1)], P[Math.max(i - 1, 0)])));
  for (let i = 1; i < n; i++) S.push(S[i - 1] + dist(P[i], P[i - 1]));
  const L = S[n - 1] || 1;
  const upProj = t => { const b = sub([0, 1, 0], mul(t, t[1])); return len(b) > 0.2 ? norm(b) : null; };
  let b = upProj(T[0]) || norm(sub(path.b0 || [1, 0, 0], mul(T[0], dot(path.b0 || [1, 0, 0], T[0]))));
  for (let i = 0; i < n; i++) {
    const t = T[i];
    const h = path.hint[i];
    let nb = h ? norm(sub(h, mul(t, dot(h, t)))) : path.mode === 'up' ? upProj(t) : null;
    if (!h && (!nb || Math.abs(t[1]) > 0.98)) nb = norm(sub(b, mul(t, dot(b, t))));      // parallel transport
    b = nb; B.push(b);
  }
  if (path.mode === 'transport') {          // spread any end twist evenly so the far end sits upright
    const want = upProj(T[n - 1]);
    if (want) {
      const t = T[n - 1], cur = B[n - 1];
      const ang = Math.atan2(dot(cross(cur, want), t), dot(cur, want));
      for (let i = 0; i < n; i++) B[i] = norm(rotAxis(B[i], T[i], ang * S[i] / L));
    }
  }
  // banking: lean the groove into horizontal bends, fading to level at both ends so ports always match
  for (let i = 1; i < n - 1; i++) {
    if (path.mode !== 'up' || path.seg[Math.min(i, n - 2)] !== 'open' || !path.bank || path.hint[i]) continue;
    const ds = (S[i + 1] - S[i - 1]) || 1, k = mul(sub(T[i + 1], T[i - 1]), 1 / ds);
    k[1] = 0;
    const fade = Math.sin(Math.PI * S[i] / L);
    B[i] = norm(add(B[i], mul(k, path.bank * fade)));
  }
  // path ends sit on cell edges: give them an exactly upright cross-section so neighbouring pieces' grooves weld
  for (const i of [0, n - 1]) if (Math.abs(T[i][1]) < 0.7 && !path.hint[i]) B[i] = [0, 1, 0];
  for (let i = 0; i < n; i++) N.push(norm(cross(T[i], B[i])));
  return { T, B, N, S, L };
}

// ---------------------------------------------------------------- rails
const OPEN = [-90, -60, -30, 0, 30, 60, 90].map(a => ({ a })).concat([{ w: -1, y: 1.55 }, { w: 1, y: 1.55 }]);
const TUBE = Array.from({ length: 12 }, (_, i) => ({ a: i * 30 - 180 }));
const WALLS = [{ a: -90 }, { a: 90 }, { w: -1, y: 1.55 }, { w: 1, y: 1.55 }];
const PROFILE = { open: OPEN, tube: TUBE, walls: WALLS, xylo: OPEN };
const railKey = r => r.w ? 'w' + r.w : 'a' + ((r.a + 360) % 360);
function railPos(p, b, nn, r) {
  // (wall-top caps sit a hair outside the wall face, so a marble riding the wall touches only the smooth mesh)
  if (r.w) return add(add(p, mul(nn, r.w * (RG + CR + 0.025))), mul(b, r.y));
  const a = r.a * D2R, c = add(p, mul(b, RG));
  return add(c, mul(add(mul(nn, Math.sin(a)), mul(b, -Math.cos(a))), RG + CR));
}
// Capsule segments [a, b] for one path; consecutive segments of the same rail share endpoints → smooth joins.
export function pathRails(path, fr) {
  const out = [], P = path.pts;
  for (let i = 0; i < P.length - 1; i++) {
    const type = path.seg[i], mat = type === 'tube' ? 'acrylic' : 'wood';
    for (const r of PROFILE[type]) out.push({ a: railPos(P[i], fr.B[i], fr.N[i], r), b: railPos(P[i + 1], fr.B[i + 1], fr.N[i + 1], r), r: CR, mat, key: railKey(r), seg: type });
  }
  return out;
}

// The groove's inner surface as triangles (open groove: walls + semicircle; tube: full circle), each facing the
// marble. Physics welds every piece's triangles into one mesh so the marble rolls over joins without a bump.
const SEMI = Array.from({ length: 13 }, (_, j) => -90 + 15 * j), CIRC = Array.from({ length: 24 }, (_, j) => -180 + 15 * j);
function ring(p, b, nn, type) {
  const c = add(p, mul(b, RG)), at = a => { const r = a * D2R; return add(c, mul(add(mul(nn, Math.sin(r)), mul(b, -Math.cos(r))), RG)); };
  if (type === 'tube') return CIRC.map(at);
  return [add(add(p, mul(nn, -RG)), mul(b, HW)), ...SEMI.map(at), add(add(p, mul(nn, RG)), mul(b, HW))];
}
export function grooveTris(path, fr, out = []) {
  const P = path.pts;
  for (let i = 0; i < P.length - 1; i++) {
    const type = path.seg[i] === 'xylo' ? 'open' : path.seg[i];
    if (type === 'walls') continue;
    const A = ring(P[i], fr.B[i], fr.N[i], type), B = ring(P[i + 1], fr.B[i + 1], fr.N[i + 1], type);
    const c0 = add(P[i], mul(fr.B[i], RG));
    const m = type === 'tube' ? A.length : A.length - 1;
    for (let j = 0; j < m; j++) {
      const j1 = (j + 1) % A.length, a = A[j], b = A[j1], c = B[j], d = B[j1];
      const nrm = cross(sub(b, a), sub(c, a)), flip = dot(nrm, sub(c0, a)) < 0;
      if (flip) out.push(a, c, b, b, c, d); else out.push(a, b, c, b, d, c);
    }
  }
  return out;
}

// Junction blocks (switch, merge, crossing) are a solid wooden block with every groove carved into its top: a height
// field, used both for drawing and as the physics surface. JN×JN grid over the 6 cm cell.
export const JN = 61, JTOP = HW - 0.25;
export function junctionHeights(paths) {
  const H = new Float32Array(JN * JN);
  for (let iz = 0; iz < JN; iz++) for (let ix = 0; ix < JN; ix++) {
    const x = -3 + 6 * ix / (JN - 1), z = -3 + 6 * iz / (JN - 1);
    let h = JTOP;
    for (const p of paths) {
      const P = p.pts;
      for (let i = 0; i < P.length - 1; i++) {
        const ax = P[i][0], az = P[i][2], dx = P[i + 1][0] - ax, dz = P[i + 1][2] - az, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const d = Math.hypot(x - ax - dx * t, z - az - dz * t), y = P[i][1] + (P[i + 1][1] - P[i][1]) * t;
        let g;
        if (d < RG) g = y + RG - Math.sqrt(RG * RG - d * d);
        else if (d < RG + 0.14) g = y + RG + (JTOP - y - RG) * smooth((d - RG) / 0.14);
        else continue;
        if (g < h) h = g;
      }
    }
    H[iz * JN + ix] = h;
  }
  return H;
}
function junctionTris(H, out) {
  const P = (ix, iz) => [-3 + 6 * ix / (JN - 1), H[iz * JN + ix], -3 + 6 * iz / (JN - 1)];
  for (let iz = 0; iz < JN - 1; iz++) for (let ix = 0; ix < JN - 1; ix++) {
    const a = P(ix, iz), b = P(ix + 1, iz), c = P(ix, iz + 1), d = P(ix + 1, iz + 1);
    out.push(a, c, b, b, c, d);                      // facing up
  }
  return out;
}

// Is point q inside the space a marble can occupy in this groove? (used to carve junctions and bowl rims)
export function inGroove(q, path, fr, ext = 0.5) {
  const P = path.pts, lim = RG + CR - 0.06;
  for (let i = 0; i < P.length - 1; i++) {
    const d = sub(P[i + 1], P[i]), L2 = dot(d, d) || 1;
    let s = dot(sub(q, P[i]), d) / L2;
    const segLen = Math.sqrt(L2);
    if (s < (i === 0 ? -ext / segLen : 0) || s > (i === P.length - 2 ? 1 + ext / segLen : 1)) continue;
    const t = Math.min(1, Math.max(0, s));
    const p = lerp(P[i], P[i + 1], s), b = norm(lerp(fr.B[i], fr.B[i + 1], t)), nn = norm(lerp(fr.N[i], fr.N[i + 1], t));
    const rel = sub(q, p), x = dot(rel, nn), y = dot(rel, b);
    if (path.seg[i] === 'tube') { if (Math.hypot(x, y - RG) < lim) return true; continue; }
    if (Math.abs(x) < lim && y > RG - Math.sqrt(Math.max(0, lim * lim - x * x)) && y < 3.2) return true;
  }
  return false;
}

// A closed (or open) ring of capsules, e.g. a bowl's rim wall
function ringRails(cx, cz, R, y, n, mat, closed = true) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
    out.push({ a: [cx + R * Math.cos(a0), y, cz + R * Math.sin(a0)], b: [cx + R * Math.cos(a1), y, cz + R * Math.sin(a1)], r: CR, mat });
  }
  return out;
}
// Surface of revolution as a triangle mesh (bowls, cups). prof = [[radius, y], …] inner surface, centre outwards.
export function lathe(cx, cz, prof, seg) {
  const v = [], idx = [];
  for (const [r, y] of prof) for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2; v.push(cx + r * Math.cos(a), y, cz + r * Math.sin(a)); }
  for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + (j + 1) % seg, c = (i + 1) * seg + j, d = (i + 1) * seg + (j + 1) % seg;
    idx.push(a, b, c, b, d, c);          // normals face up/inwards, towards the marbles
  }
  return { v, idx };
}

// ---------------------------------------------------------------- the pieces
// Local frame: anchor cell centred at the origin, marbles flow towards +x, the main entry is the -x edge at h 0.
// Ports: x,z on a cell edge, dx,dz pointing out of the piece, h in steps relative to the piece, kind in/out/air.
const port = (x, z, dx, dz, h, kind) => ({ x, z, dx, dz, h, kind });
const IN_W = port(-3, 0, -1, 0, 0, 'in');

export const FUNNEL = { cx: 3, cz: 3, R: 5.5, rim: -0.35, depth: 2.25, hole: 2.1, throat: 1.06, throatY: -4.1 };
export const funnelY = r => FUNNEL.rim - FUNNEL.depth * (1 / r - 1 / FUNNEL.R) / (1 / FUNNEL.hole - 1 / FUNNEL.R);
export const CUP = { cx: 0.6, cz: 0, R: 2.35, rim: -0.3, bottom: -3.6 };
const CUP_PROF = [[0.02, -3.6], [0.6, -3.6], [1.2, -3.58], [1.6, -3.5], [1.9, -3.3], [2.1, -3.0], [2.25, -2.6], [2.33, -2.0], [2.35, -1.2], [2.35, -0.3]];
export const XYLO_BARS = 9;

export const CATALOG = {
  start: {
    name: 'Start Gate', key: 'start', blurb: 'Holds the marbles and lets them go one by one when you press TEST.', color: 'red',
    build() {
      return {
        paths: [new Path().line([-2.6, 0.45, 0], [3, 0, 0], 1)],
        ports: [port(3, 0, 1, 0, 0, 'out')],
        stops: [{ a: [-2.75, 0.85, -1.2], b: [-2.75, 0.85, 1.2] }],
        boxes: [[-2.9, -0.3, -1.5, 1.5, 0, 15]],
        beh: { type: 'start', spawn: [-1.6, 1.21, 0], dir: [1, 0, 0] },
        extras: [{ type: 'magazine', x: -1.6, z: 0, y: 0.4, h: 13.5 }],
      };
    },
  },
  straight: {
    name: 'Straight', key: 'straight', blurb: 'A plain wooden groove. [ and ] change the slope.', size: { min: 0, max: 8, def: 1, label: 'slope' },
    build(s) {
      const d = s * STEP;
      return { paths: [new Path().line([-3, 0, 0], [3, -d, 0], 1)], ports: [IN_W, port(3, 0, 1, 0, -s, 'out')] };
    },
  },
  curve: {
    name: 'Curve', key: 'curve', blurb: 'A banked quarter turn. M mirrors it left/right.', size: { min: 0, max: 4, def: 1, label: 'drop' }, mirror: true,
    build(s) {
      return { paths: [new Path().arc(-3, 3, 3, -90, 0, 0, -s * STEP, 18)], ports: [IN_W, port(0, 3, 0, 1, -s, 'out')] };
    },
  },
  uturn: {
    name: 'U-Turn', key: 'uturn', blurb: 'Turns the marble right round into the next lane.', size: { min: 0, max: 6, def: 2, label: 'drop' }, mirror: true,
    build(s) {
      const d = s * STEP, tot = 1.5 + Math.PI * 3 + 1.5, y1 = -d * 1.5 / tot, y2 = -d * (1.5 + Math.PI * 3) / tot;
      return {
        paths: [new Path().line([-3, 0, 0], [-1.5, y1, 0], 1).arc(-1.5, 3, 3, -90, 90, y1, y2, 36).line([-1.5, y2, 6], [-3, -d, 6], 1)],
        ports: [IN_W, port(-3, 6, -1, 0, -s, 'out')],
      };
    },
  },
  drop: {
    name: 'Drop Tower', key: 'drop', blurb: 'A clear tube the marble falls straight down. [ ] sets the height.', size: { min: 12, max: 116, def: 'auto', label: 'height' }, color: 'blue',
    build(s) {
      // The tube leans very slightly forward, so a falling marble ends up riding the tube's floor and the bottom
      // bend turns its fall into speed instead of a dead stop (that's how real drop towers are built).
      const yo = -s * STEP, R1 = 1.2, R2 = 2.6, x3 = 2.6, y3 = yo + 0.02;
      let lam = 0.1, Ll = 1;
      for (let k = 0; k < 30; k++) {
        const a = 2.2 + x3 - (R1 + R2) * Math.cos(lam), H = -0.067 - (R1 + R2) * (1 - Math.sin(lam)) - y3;
        lam = Math.atan2(a, H); Ll = Math.hypot(a, H);
      }
      const sl = Math.sin(lam), cl = Math.cos(lam), a1 = Math.PI / 2 - lam, c1 = [-2.2, -0.067 - R1];
      const e1 = [c1[0] + R1 * cl, c1[1] + R1 * sl], e2 = [e1[0] + Ll * sl, e1[1] - Ll * cl], c2 = [e2[0] + R2 * cl, e2[1] + R2 * sl];
      const p = new Path()
        .line([-3, 0, 0], [-2.2, -0.067, 0], 1, 'open', false)
        .fn(t => [c1[0] + R1 * Math.sin(t * a1), c1[1] + R1 * Math.cos(t * a1), 0], 8, 'tube', false)
        .line([e1[0], e1[1], 0], [e2[0], e2[1], 0], 1, 'tube', false)
        .fn(t => { const th = -a1 * (1 - t); return [c2[0] + R2 * Math.sin(th), c2[1] - R2 * Math.cos(th), 0]; }, 14, 'tube', false)
        .line([x3, y3, 0], [3, yo, 0], 1, 'open', false);
      return {
        paths: [p], ports: [IN_W, port(3, 0, 1, 0, -s, 'out')], lean: lam,
        extras: [{ type: 'board', x0: -2.6, x1: 2.9, z0: -2.55, z1: -1.95, top: 1.2 }],
      };
    },
  },
  lift: {
    name: 'Screw Lift', key: 'lift', blurb: 'An Archimedes screw that carries marbles back up. [ ] sets the height.', size: { min: 8, max: 116, def: 20, label: 'height' }, color: 'yellow',
    build(s) {
      const top = s * STEP;
      return {
        paths: [new Path().line([-3, 0, 0], [-0.9, -0.175, 0], 1), new Path().line([0.9, top + 0.175, 0], [3, top, 0], 1)],
        ports: [IN_W, port(3, 0, 1, 0, s, 'out')],
        stops: [{ a: [-0.75, 0.3, -1.3], b: [-0.75, 0.3, 1.3] }, { a: [0.75, top + 0.6, -1.3], b: [0.75, top + 0.6, 1.3] }],
        boxes: [[-2.3, 2.3, -2.3, 2.3, -0.9, top + 3.4]],
        beh: { type: 'lift', capture: [-1.8, 0.65, 0], top, release: [1.35, top + 0.06 + MR + 0.05, 0] },
        extras: [{ type: 'lift', top }],
      };
    },
  },
  funnel: {
    name: 'Vortex Funnel', key: 'funnel', blurb: 'Marbles spiral round and round, then drop out the bottom. Catches jumps too.', mirror: true, color: 'green',
    build() {
      const F = FUNNEL, prof = [];
      // a cone throat (marbles line up single file) under a wide gravity-well bowl
      for (let i = 0; i < 5; i++) { const t = i / 5; prof.push([F.throat + (F.hole - F.throat) * t, F.throatY + (funnelY(F.hole) - F.throatY) * t]); }
      for (let i = 0; i <= 22; i++) { const r = F.hole + (F.R - F.hole) * Math.pow(i / 22, 1.6); prof.push([r, funnelY(r)]); }
      prof.push([F.R + 0.35, F.rim]);
      const bowl = lathe(F.cx, F.cz, prof, 64);
      const exit = new Path({ b0: [1, 0, 0] })
        .line([1.95, F.throatY, 3], [1.95, -4.6, 3], 1, 'tube', false)
        .fn(t => { const a = t * Math.PI / 2; return [4.55 - 2.6 * Math.cos(a), -4.6 - 2.6 * Math.sin(a), 3]; }, 12, 'tube', false)
        .bez([4.55, -7.2, 3], [6.4, -7.25, 3], [7.2, -7.35, 0], [9, -7.5, 0], 14);
      const entry = new Path().line([-3, 0, 0], [-1.5, -0.125, 0], 8);
      return {
        paths: [entry, exit], ports: [IN_W, port(9, 0, 1, 0, -15, 'out')],
        rings: [0.5, 1.2, 1.9, 2.6].flatMap(y => ringRails(F.cx, F.cz, F.R + 0.35 + CR, F.rim + y, 48, 'wood')),      // a tall collar catches jumpers
        carve: [0], clip: { x: F.cx, z: F.cz, r: F.R },
        meshes: [{ ...bowl, mat: 'wood' }],
        boxes: [[F.cx - F.R - 0.3, F.cx + F.R + 0.3, F.cz - F.R - 0.3, F.cz + F.R + 0.3, -3.8, 2.7]],
        legs: [60, 180, 290].map(a => [F.cx + 5.0 * Math.cos(a * D2R), F.cz + 5.0 * Math.sin(a * D2R), funnelY(5.0) - 0.45]),
        extras: [{ type: 'bowl', prof }],
      };
    },
  },
  helix: {
    name: 'Spiral', key: 'helix', blurb: 'A corkscrew round a centre post. [ ] sets the number of turns.', size: { min: 1, max: 4, def: 2, label: 'turns' }, mirror: true,
    build(k) {
      const yE = -0.5 - 3 * k;
      return {
        paths: [new Path().line([-3, 0, 0], [3, -0.5, 0], 1).arc(3, 3, 3, -90, -90 + 360 * k, -0.5, yE, 72 * k, 'open', false).line([3, yE, 0], [9, yE - 0.5, 0], 1)],
        ports: [IN_W, port(9, 0, 1, 0, -(2 + 6 * k), 'out')],
        column: { x: 3, z: 3, r: 0.7, top: 0.6 },
        extras: [{ type: 'spokes', k }],
      };
    },
  },
  switch: {
    name: 'Switch', key: 'switch', blurb: 'A flipper that sends marbles left, right, left, right…', junction: true, color: 'blue',
    build() {
      return {
        paths: [new Path().arc(-3, 3, 3, -90, 0, 0, -0.5, 16), new Path().arc(-3, -3, 3, 90, 0, 0, -0.5, 16)],
        ports: [IN_W, port(0, 3, 0, 1, -1, 'out'), port(0, -3, 0, -1, -1, 'out')],
        beh: { type: 'switch', pivot: [-0.4, 0, 0], len: 2.42, ang: 24.4 },     // a blade hinged at the fork, like a railway point
      };
    },
  },
  merge: {
    name: 'Merge', key: 'merge', blurb: 'Two tracks come together into one.', junction: true, mirror: true,
    build() {
      return {
        paths: [new Path().line([-3, 0, 0], [3, -0.5, 0], 16), new Path().arc(3, -3, 3, 180, 90, 0, -0.5, 16)],
        ports: [IN_W, port(0, -3, 0, -1, 0, 'in'), port(3, 0, 1, 0, -1, 'out')],
      };
    },
  },
  cross: {
    name: 'Crossing', key: 'cross', blurb: 'Two tracks cross on the level. Watch out for crashes!', junction: true,
    build() {
      return {
        paths: [new Path().line([-3, 0, 0], [3, -0.5, 0], 16), new Path().line([0, 0, -3], [0, -0.5, 3], 16)],
        ports: [IN_W, port(0, -3, 0, -1, 0, 'in'), port(3, 0, 1, 0, -1, 'out'), port(0, 3, 0, 1, -1, 'out')],
      };
    },
  },
  xylo: {
    name: 'Xylophone', key: 'xylo', blurb: 'Nine metal bars that play a tune as the marble rattles down.', color: 'rainbow',
    build() {
      // the bars stand a hair proud of a smooth (hidden) floor: every bar rings, but no marble can get trapped between two
      const bars = [];
      for (let k = 0; k < XYLO_BARS; k++) { const x = -1.6 + 1.2 * k, y = -0.25 * (x + 3) + 0.022 - 0.25; bars.push({ a: [x, y, -0.9], b: [x, y, 0.9], r: 0.25, mat: 'metal', bar: k }); }
      return {
        paths: [new Path().line([-3, 0, 0], [-2.0, -0.25, 0], 1).line([-2.0, -0.25, 0], [8.4, -2.85, 0], 1, 'xylo').line([8.4, -2.85, 0], [9, -3, 0], 1)],
        ports: [IN_W, port(9, 0, 1, 0, -6, 'out')],
        bars,
      };
    },
  },
  loop: {
    name: 'Loop', key: 'loop', blurb: 'A clear loop-the-loop. Needs a good fast run-up!', color: 'red',
    build() {
      const p = new Path()
        .line([-3, 0, 0], [2, -0.4, 0], 1)
        .fn(t => { const f = (-90 + 360 * t) * D2R; return [2 + 3.5 * Math.cos(f), 3.1 + 3.5 * Math.sin(f), 2.9 * smooth(t)]; }, 144, 'tube', true, (t, p) => [2 - p[0], 3.1 - p[1], 0])
        .bez([2, -0.4, 2.9], [6, -0.55, 2.9], [9, -0.85, 0], [15, -1.0, 0], 16);
      return {
        paths: [p], ports: [IN_W, port(15, 0, 1, 0, -2, 'out')],
        extras: [{ type: 'plank', x0: -1.4, x1: 5.4, z0: -2.45, z1: -1.85, y0: -1.6, top: 6.6 }],
        legs: [[-0.9, -2.15, -1.6], [4.9, -2.15, -1.6]],
      };
    },
  },
  jump: {
    name: 'Jump', key: 'jump', blurb: 'A kicker that throws the marble into the air. Aim it at a funnel!', color: 'yellow',
    build() {
      const c = [-0.6, 3.8];
      return {
        paths: [new Path({ bank: 0 }).line([-3, 0, 0], [-0.6, -0.2, 0], 1).fn(t => { const a = t * 32 * D2R; return [c[0] + 4 * Math.sin(a), c[1] - 4 * Math.cos(a), 0]; }, 8)],
        ports: [IN_W, port(3, 0, 1, 0, 1, 'air')],
      };
    },
  },
  finish: {
    name: 'Finish Cup', key: 'finish', blurb: 'Catches marbles and counts them in.', color: 'gold',
    build() {
      const C = CUP, cup = lathe(C.cx, C.cz, CUP_PROF, 40);
      return {
        paths: [new Path().line([-3, 0, 0], [-1.7, -0.11, 0], 6)],
        ports: [IN_W],
        rings: [0.2, 0.9, 1.6].flatMap(y => ringRails(C.cx, C.cz, C.R + CR, y, 32, 'metal')),
        carve: [0], clip: { x: C.cx, z: C.cz, r: C.R },
        meshes: [{ ...cup, mat: 'metal' }],
        boxes: [[C.cx - C.R - 0.5, C.cx + C.R + 0.5, -C.R - 0.5, C.R + 0.5, C.bottom - 0.4, 2.1]],
        pedestal: { x: C.cx, z: C.cz, r: 1.1, top: C.bottom - 0.35 },
        beh: { type: 'finish', center: [C.cx, C.bottom, C.cz], r: C.R, top: C.rim + MR },
        extras: [{ type: 'cup', prof: CUP_PROF }],
      };
    },
  },
};
export const ORDER = ['start', 'straight', 'curve', 'uturn', 'drop', 'funnel', 'helix', 'switch', 'merge', 'cross', 'xylo', 'loop', 'jump', 'lift', 'finish'];

// ---------------------------------------------------------------- placing a piece
// piece = { type, gx, gz, h, r (0-3 quarter turns), m (mirror 0/1), s (size) }
export function sizeOf(p) {
  const def = CATALOG[p.type];
  if (!def.size) return 0;
  if (p.s != null) return Math.max(def.size.min, Math.min(def.size.max, p.s));
  if (def.size.def === 'auto') return Math.max(def.size.min, Math.min(def.size.max, p.h - 2));
  return def.size.def;
}
export function xform(p) {
  const ox = cellX(p.gx), oz = cellZ(p.gz), oy = p.h * STEP, m = p.m ? -1 : 1, r = ((p.r % 4) + 4) % 4;
  const dir = v => { let x = v[0], z = v[2] * m; for (let i = 0; i < r; i++) [x, z] = [-z, x]; return [x, v[1], z]; };
  return { dir, pt: v => { const d = dir(v); return [d[0] + ox, d[1] + oy, d[2] + oz]; }, ox, oy, oz, m, r, angle: -r * Math.PI / 2 };
}

const cache = new Map();
function localBuild(type, s) {
  const k = type + ':' + s;
  if (cache.has(k)) return cache.get(k);
  const b = CATALOG[type].build(s);
  b.frames = b.paths.map(frames);
  // Ordinary pieces: welded groove surface + capsule caps on the wall tops. Junctions: a carved block (height field).
  const rails = [];
  b.tris = [];
  b.paths.forEach((p, i) => {
    if (!CATALOG[type].junction) {
      // a chute that reaches over a bowl stops at the rim: nothing of it may hang over the bowl (marbles would wedge)
      const c = (b.carve || []).includes(i) ? b.clip : null, over = q => c && Math.hypot(q[0] - c.x, q[2] - c.z) < c.r;
      const t = grooveTris(p, b.frames[i], []);
      for (let k = 0; k < t.length; k += 3) if (!over(mul(add(add(t[k], t[k + 1]), t[k + 2]), 1 / 3))) b.tris.push(t[k], t[k + 1], t[k + 2]);
      for (const r of pathRails(p, b.frames[i])) if ((r.key[0] === 'w' || r.seg === 'walls') && !over(r.a) && !over(r.b)) rails.push(r);
      return;
    }
  });
  if (CATALOG[type].junction) { b.field = junctionHeights(b.paths); junctionTris(b.field, b.tris); }
  for (const r of b.rings || []) {
    const mid = lerp(r.a, r.b, 0.5);
    if ((b.carve || []).some(j => inGroove(mid, b.paths[j], b.frames[j], 0.8))) continue;
    rails.push(r);
  }
  for (const s of b.stops || []) rails.push({ ...s, r: CR, mat: 'wood' });
  for (const bar of b.bars || []) rails.push(bar);
  b.rails = rails;
  cache.set(k, b);
  return b;
}

// Everything about one placed piece, in world coordinates.
export function instance(p) {
  const def = CATALOG[p.type], s = sizeOf(p), loc = localBuild(p.type, s), X = xform(p);
  const inst = { p, def, s, loc, X, cells: new Map(), ports: [], valid: true };
  inst.rails = loc.rails.map(r => ({ ...r, a: X.pt(r.a), b: X.pt(r.b) }));
  inst.tris = loc.tris.map(X.pt);
  if (X.m < 0) for (let i = 0; i < inst.tris.length; i += 3) { const t = inst.tris[i + 1]; inst.tris[i + 1] = inst.tris[i + 2]; inst.tris[i + 2] = t; }
  inst.paths = loc.paths.map((path, i) => {
    const f = loc.frames[i];
    return { pts: path.pts.map(X.pt), seg: path.seg, sup: path.sup, T: f.T.map(X.dir), B: f.B.map(X.dir), N: f.N.map(X.dir), S: f.S, L: f.L };
  });
  for (const q of loc.ports) {
    const pos = X.pt([q.x, q.h * STEP, q.z]), d = X.dir([q.dx, 0, q.dz]);
    inst.ports.push({ x: pos[0], z: pos[2], y: pos[1], dx: Math.round(d[0]), dz: Math.round(d[2]), h: p.h + q.h, kind: q.kind, open: true });
  }
  // occupied cells with their height ranges
  const mark = (x, z, y0, y1) => {
    const gx = gridX(x), gz = gridZ(z), k = gx + ',' + gz, c = inst.cells.get(k);
    if (!c) inst.cells.set(k, [y0, y1, gx, gz]); else { c[0] = Math.min(c[0], y0); c[1] = Math.max(c[1], y1); }
  };
  inst.paths.forEach(path => {
    for (let i = 0; i < path.pts.length - 1; i++) {
      const n = Math.max(1, Math.ceil(dist(path.pts[i], path.pts[i + 1]) / 0.4)), tube = path.seg[i] === 'tube';
      for (let j = 0; j <= n; j++) {
        const t = j / n, sAt = path.S[i] + (path.S[i + 1] - path.S[i]) * t;
        if (sAt < 0.15 || sAt > path.L - 0.15) continue;            // port ends sit exactly on the cell edge
        const pt = lerp(path.pts[i], path.pts[i + 1], t), nn = lerp(path.N[i], path.N[i + 1], t), bb = lerp(path.B[i], path.B[i + 1], t);
        const c = add(pt, mul(bb, RG));
        for (const w of [-1.45, 0, 1.45]) {
          const q = add(tube ? c : pt, mul(nn, w));
          if (tube) mark(q[0], q[2], q[1] - 1.45, q[1] + 1.45); else mark(q[0], q[2], q[1] - BODY, q[1] + HW);
        }
      }
    }
  });
  for (const bx of loc.boxes || []) {
    const [x0, x1, z0, z1, y0, y1] = bx;
    for (let x = x0; x <= x1 + 1e-6; x += Math.min(1, x1 - x0 || 1)) for (let z = z0; z <= z1 + 1e-6; z += Math.min(1, z1 - z0 || 1)) {
      const q = X.pt([x, 0, z]); mark(q[0], q[2], y0 + X.oy, y1 + X.oy);
    }
  }
  for (const [, c] of inst.cells) {
    if (!inGrid(c[2], c[3])) inst.valid = false;
    if (c[0] < -0.05) inst.valid = false;
  }
  if (p.h > MAXH + 4 || p.h < 0) inst.valid = false;
  return inst;
}

export function overlaps(a, b) {
  for (const [k, c] of a.cells) { const d = b.cells.get(k); if (d && c[0] < d[1] - 0.08 && d[0] < c[1] - 0.08) return true; }
  return false;
}

// ---------------------------------------------------------------- whole layout
// Wooden posts hold every elevated stretch of track; they stand on the table or on whatever is underneath.
// What would a post at (x, z) coming down from yTop stand on? Returns the height, or null if it would land on a
// marble track (posts never stand in another groove).
function topBelow(insts, x, z, yTop, skip = null) {
  let best = 0, onTrack = false;
  const k = gridX(x) + ',' + gridZ(z);
  for (const it of insts) {
    if (it === skip) continue;
    const c = it.cells.get(k);
    if (!c || c[0] > yTop) continue;
    for (const path of it.paths) for (let i = 0; i < path.pts.length - 1; i++) {
      const a = path.pts[i], b = path.pts[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz;
      const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l2)) : 0;
      const y = a[1] + (b[1] - a[1]) * t;
      if (Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z) < 2.05 && y - BODY < yTop && y + HW > best) { best = y + HW; onTrack = true; }
    }
    for (const bx of it.loc.boxes || []) {
      let lx = x - it.X.ox, lz = z - it.X.oz;
      for (let i = 0; i < it.X.r; i++) [lx, lz] = [lz, -lx];
      lz *= it.X.m;
      if (lx > bx[0] && lx < bx[1] && lz > bx[2] && lz < bx[3]) { const t = bx[5] + it.X.oy; if (t < yTop + 0.01 && t > best) { best = t; onTrack = false; } }
    }
  }
  return onTrack ? null : best;
}

export function supports(insts) {
  const posts = [], bars = [], blocks = [];
  for (const it of insts) {
    const own = (x, z) => { const c = it.cells.get(gridX(x) + ',' + gridZ(z)); return !!c; };
    const add2 = (x, z, top) => {
      if (!own(x, z)) return false;
      const base = topBelow(insts, x, z, top - 0.05, null);
      if (base == null) return false;
      // nothing of our own piece may be in the way either (e.g. lower turns of a U)
      if (top - base > 0.25) posts.push({ x, z, y0: base, y1: top, r: 0.5 });
      return true;
    };
    for (const path of it.paths) {
      // stations: about every 6 cm along supported, open, fairly flat stretches
      const st = [], L = path.L, S = path.S;
      const cands = L < 9 ? [L / 2] : Array.from({ length: Math.floor((L - 3) / 10) + 1 }, (_, j) => 3 + 10 * j);
      for (const s of cands) {
        let i = 0;
        while (i < S.length - 2 && S[i + 1] < s) i++;
        if (!path.sup[i] || path.seg[i] !== 'open' || Math.abs(path.T[i][1]) > 0.5) continue;
        st.push([i, Math.min(1, Math.max(0, (s - S[i]) / ((S[i + 1] - S[i]) || 1)))]);
      }
      for (const [i, t] of st) {
        const p = lerp(path.pts[i], path.pts[i + 1], t), nn = norm([path.N[i][0], 0, path.N[i][2]]), tt = norm([path.T[i][0], 0, path.T[i][2]]);
        const top = p[1] - BODY;
        if (top < 0.3) continue;
        if (top < 4.5) {                // low track sits on a wooden riser block
          const base = topBelow(insts, p[0], p[2], top - 0.05, it);
          if (base != null && top - base > 0.2) blocks.push({ x: p[0], z: p[2], y0: base, y1: top, yaw: Math.atan2(-tt[2], tt[0]) });
          continue;
        }
        const a = add(p, mul(nn, -2.05)), b = add(p, mul(nn, 2.05));
        const okA = add2(a[0], a[2], top), okB = add2(b[0], b[2], top);
        if (okA || okB) bars.push({ a: [a[0], top, a[2]], b: [b[0], top, b[2]], t: tt });
      }
    }
    for (const l of it.loc.legs || []) { const q = it.X.pt([l[0], l[2], l[1]]); add2(q[0], q[2], q[1]); }
    const col = it.loc.column;
    if (col) { const q = it.X.pt([col.x, col.top, col.z]); const base = topBelow(insts.filter(o => o !== it), q[0], q[2], q[1]) ?? 0; posts.push({ x: q[0], z: q[2], y0: base, y1: q[1], r: col.r }); }
    const ped = it.loc.pedestal;
    if (ped) { const q = it.X.pt([ped.x, ped.top, ped.z]); const base = topBelow(insts.filter(o => o !== it), q[0], q[2], q[1]) ?? 0; if (q[1] - base > 0.1) posts.push({ x: q[0], z: q[2], y0: base, y1: q[1], r: ped.r }); }
  }
  return { posts, bars, blocks };
}

// Compile a layout: instances, which ports join up, and which pieces collide.
export function compile(pieces) {
  const insts = pieces.map(instance);
  const key = q => Math.round(q.x * 10) + ',' + Math.round(q.z * 10);
  const map = new Map();
  insts.forEach(it => it.ports.forEach(q => { const k = key(q); if (!map.has(k)) map.set(k, []); map.get(k).push(q); }));
  for (const list of map.values()) for (const a of list) for (const b of list) {
    if (a === b || a.dx !== -b.dx || a.dz !== -b.dz || a.h !== b.h) continue;
    if ((a.kind === 'out' && b.kind === 'in') || (a.kind === 'in' && b.kind === 'out')) { a.open = false; b.open = false; }
  }
  for (let i = 0; i < insts.length; i++) for (let j = i + 1; j < insts.length; j++) if (overlaps(insts[i], insts[j])) { insts[i].clash = insts[j].clash = true; }
  return { insts, ...supports(insts) };
}

// ---------------------------------------------------------------- smart placement
// Which way / how high should a new piece sit so it plugs into the track the player is building?
export function snap(insts, type, gx, gz, m) {
  const def = CATALOG[type], s0 = { type, gx, gz, h: 0, r: 0, m: def.mirror ? m : 0 };
  const cx = cellX(gx), cz = cellZ(gz);
  // 1. something's open exit points into this cell → face our entry at it
  if (type !== 'start') for (const it of insts) for (const q of it.ports) {
    if (!q.open || q.kind !== 'out') continue;
    if (Math.abs(q.x + q.dx * 3 - cx) > 0.1 || Math.abs(q.z + q.dz * 3 - cz) > 0.1) continue;
    for (let r = 0; r < 4; r++) {
      const d = xform({ ...s0, r }).dir([-1, 0, 0]);
      if (Math.round(d[0]) === -q.dx && Math.round(d[2]) === -q.dz) return { ...s0, r, h: q.h, via: 'out' };
    }
  }
  // 2. an open entry waits on this cell's edge → face one of our exits at it
  const loc = localBuild(type, sizeOf({ ...s0, h: 30 }));
  for (const it of insts) for (const q of it.ports) {
    if (!q.open || q.kind !== 'in') continue;
    if (Math.abs(q.x + q.dx * 3 - cx) > 0.1 || Math.abs(q.z + q.dz * 3 - cz) > 0.1) continue;
    for (const o of loc.ports) {
      if (o.kind !== 'out' || Math.abs(o.x) > 3.01 || Math.abs(o.z) > 3.01) continue;
      for (let r = 0; r < 4; r++) {
        const X = xform({ ...s0, r }), d = X.dir([o.dx, 0, o.dz]), pp = X.pt([o.x, 0, o.z]);
        if (Math.round(d[0]) === -q.dx && Math.round(d[2]) === -q.dz && Math.abs(pp[0] - q.x) < 0.1 && Math.abs(pp[2] - q.z) < 0.1) {
          const h = q.h - o.h;
          if (h >= 0) return { ...s0, r, h, via: 'in' };
        }
      }
    }
  }
  return null;
}
