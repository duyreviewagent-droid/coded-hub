// Reptile-Seek wild animals: procedural models (one Builder per species, shared by its instances).
// Units are metres, +z forward, +y up, +x = the animal's left. Rest pose = flight pose for birds, legs straight for walkers.
import * as THREE from 'three';
import { Builder, Sculpt, eyes, loft, blob, sheet, limb, curve1, wBlend, col, mix3, lerp, clamp, smooth, fbm2, vnoise, hash } from './animals_kit.js';

const PI = Math.PI;
// aux: roughness, detail amount, pattern * 10000 + detail frequency (1/m)  (see animals_kit bodyMaterial)
const FEATHER = (k = 1, f = 260) => [.6, .3 * k, 10000 + f];
const FUR = (k = 1, f = 120) => [.8, .38 * k, f];
const SKIN = (r = .55, f = 120) => [r, .25, 30000 + f];
const SCALE = (r = .45, f = 300) => [r, .45, 20000 + f];
const KERATIN = [.32, .12, 30200], EYE = [.04, 0, 0, 1], HOOF = [.45, .15, 30200];

// ================================================================ BIRDS
// spec: see the species tables below. Builds body+neck+head+bill+eyes+wings(flight + folded)+tail+legs.
function buildBird(S) {
  const B = new Builder(), sc = S.scale || 1, ff = 60 * Math.pow(.85 / (S.length * sc), .7);
  const FEATHER = (k = 1) => [.55, .2 * k, 10000 + ff];
  const v = a => a.map(x => x * sc);
  B.bone('body', null, [0, 0, 0]);
  B.bone('neck', 'body', v(S.neckPivot));
  B.bone('head', 'neck', v(S.headPivot));
  B.bone('jaw', 'head', v(S.jawPivot));
  B.bone('tail', 'body', v(S.tailPivot));
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R', sh = v(S.shoulder), sp = S.wing.span * sc;
    B.bone('w' + L + '1', 'body', [sh[0] * s, sh[1], sh[2]]);
    B.bone('w' + L + '2', 'w' + L + '1', [(sh[0] + sp * S.wing.elbow) * s, sh[1], sh[2] + S.wing.le(S.wing.elbow) * sc]);
    B.bone('w' + L + '3', 'w' + L + '2', [(sh[0] + sp * S.wing.wrist) * s, sh[1], sh[2] + S.wing.le(S.wing.wrist) * sc]);
    B.bone('f' + L, 'body', [S.fold.at[0] * sc * s, S.fold.at[1] * sc, S.fold.at[2] * sc]);
    const hx = S.hip[0] * sc * s, hy = S.hip[1] * sc, hz = S.hip[2] * sc;
    B.bone('leg' + L + 'U', null, [hx, hy, hz]); B.bone('leg' + L + 'M', null, [hx, hy - S.leg.u * sc, hz]); B.bone('leg' + L + 'F', null, [hx, hy - (S.leg.u + S.leg.m) * sc, hz]);
  }
  // ---- body + neck + head + thighs: one smooth sculpt (feathered contour, no seams), eye sockets carved
  const L0 = S.length * sc, K = L0 * .035;
  const SC = new Sculpt({ cell: (S.cell || S.length * .0042) * sc, aoScale: L0 * .03 });
  const mkChain = (path, prof, n, ex = 0) => { const cur = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...v(p))), false, 'centripetal'), pf = curve1(prof), pts = [];
    for (let i = 0; i <= n; i++) { const t = i / n, P = cur.getPointAt(t), r = pf(t); pts.push([P.x, P.y + (r[2] || 0) * sc * (1 + ex), P.z, Math.max(r[0] * sc, 1e-4), r[1] / r[0], 1]); } return pts; };
  SC.chain(mkChain(S.bodyPath, S.bodyProf, 8), { part: 'body', n: 2, k: K, flip: true, w: t => wBlend('body', 'neck', t, .86, 1.02), col: (t, up, side, p) => S.col.body(t, up, side, p), aux: FEATHER(S.fn || 1) });
  for (const s of [1, -1]) { const h = [S.hip[0] * sc * s, S.hip[1] * sc, S.hip[2] * sc], G = S.leg, thighC = G.thighC ? col(G.thighC) : S.col.body(.5, -1, 0, [0, 0, 0]);
    if (G.thigh) SC.el([h[0], h[1] - G.u * sc * .2, h[2]], [G.thigh * sc, G.thigh * 1.45 * sc, G.thigh * 1.15 * sc], { part: 'thigh', k: K * .6, w: [['leg' + (s > 0 ? 'L' : 'R') + 'U', 1]], wk: K, col: () => thighC, aux: FEATHER(.6), flow: [0, -1, 0] }); }
  SC.chain(mkChain(S.neckPath, S.neckProf, 5), { part: 'neck', n: 2, k: K * .8, flip: true, w: t => t < .35 ? wBlend('body', 'neck', t, 0, .35) : wBlend('neck', 'head', t, .55, .95), col: (t, up, side, p) => S.col.neck(t, up, side, p), aux: FEATHER(S.fn || 1) });
  const hc = v(S.head.c), hr = v(S.head.r);
  SC.el(hc, hr, { part: 'head', k: K * .7, rot: S.head.rot || [0, 0, 0], w: [['head', 1]], aux: FEATHER(.8), col: (t, up, side, p) => { const d = new THREE.Vector3((p[0] - hc[0]) / hr[0], (p[1] - hc[1]) / hr[1], (p[2] - hc[2]) / hr[2]).normalize(); return S.col.head(d); } });
  const e = S.eye, ec = [e.c[0] * sc, e.c[1] * sc, e.c[2] * sc], er = e.r * sc;
  for (const s of [1, -1]) SC.el([ec[0] * s, ec[1], ec[2]], [er * 1.12, er * 1.12, er * 1.12], { sub: true, k: er * .5 });
  if (S.sculpt) S.sculpt(SC, sc, v);
  SC.mesh(B, { col: () => [.5, .5, .5], aux: () => FEATHER(1) });
  // ---- eyes (wet, catchlight, lids)
  const lids = eyes(B, { c: ec, r: er, dir: [Math.cos(e.fwd ?? .35), .08, Math.sin(e.fwd ?? .35)], iris: e.irisC, pupil: 0x040404, sclera: e.ring || 0x202020,
    irisR: Math.sqrt(1 - (e.iris ?? .45) ** 2), pupilR: Math.sqrt(1 - (e.pupil ?? .82) ** 2) / Math.sqrt(1 - (e.iris ?? .45) ** 2), lid: e.lid ?? e.ring ?? 0x303030, lidRim: e.lidRim ?? 0x101010, open: e.open ?? .5, lidAux: FEATHER(.3) });
  // ---- bill
  S.bill(B, sc);
  // ---- wings (flight)
  const W = S.wing;
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R', sh = v(S.shoulder), sp = W.span * sc;
    sheet(B, { nu: W.nu || 40, nv: 8, group: W.group || 0,
      fn: (u, q) => { const ch = W.chord(u) * sc, z = sh[2] + W.le(u) * sc - q * ch; return [s * (sh[0] + u * sp), sh[1] + Math.sin(q * PI) * ch * .07 - u * u * .01 * sc, z]; },
      up: () => [0, 1, 0], thick: (u, q) => (W.thick || .012) * sc * Math.pow(1 - q, 1.6) * (1 - u * .65) + .0012 * sc,
      color: (u, q, top) => W.col(u, q, top), aux: FEATHER(.5),
      w: u => u < W.elbow + .04 ? wBlend('w' + L + '1', 'w' + L + '2', u, W.elbow - .05, W.elbow + .04) : wBlend('w' + L + '2', 'w' + L + '3', u, W.wrist - .05, W.wrist + .04) });
  }
  // ---- folded wings (shown when perched; the flight wings are scaled away)
  const F = S.fold;
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R';
    sheet(B, { nu: 20, nv: 8,
      fn: (u, q) => { const h = F.h(u) * sc, top = F.top(u) * sc; return [s * (F.x(u, q) * sc * (S.foldOut ?? 1.1) + L0 * .004 * (1 - u)), top - q * h, (F.at[2] - u * F.len) * sc]; },
      up: () => [s, 0, 0], thick: (u, q) => .006 * sc * (1 - u) + .001 * sc, aux: FEATHER(.5),
      color: (u, q, top) => { if (!top) return S.col.under || col(0x222222); const c0 = F.col(u, q);
        // feather tracts: scalloped covert rows near the shoulder, long overlapping flight feathers behind
        let k = 1; if (u < .36) { const row = Math.floor(q * 6), f = (u * 16 + (row % 2) * .5) % 1, fy = (q * 6) % 1; if (f > .82 || fy > .9) k = .78; }
        else { const f = (q * 7 + (u - .36) * 2.2) % 1; if (f > .86) k = .72; else if (f < .1) k = 1.12; }
        return [c0[0] * k, c0[1] * k, c0[2] * k]; },
      w: [['f' + L, 1]] });
  }
  // ---- tail
  const T = S.tail, tp = v(S.tailPivot);
  if (T.vertical) { // fowl: laterally compressed arched tail
    for (const s of [1, -1]) sheet(B, { nu: 16, nv: 6, fn: (u, q) => { const p = T.path(u), h = T.h(u); return [s * .004 * sc + p[0] * sc, (p[1] - q * h) * sc, p[2] * sc]; },
      up: () => [s, 0, 0], thick: () => .002 * sc, color: (u, q, top) => T.col(u, q, top), aux: FEATHER(.4), w: [['tail', 1]] });
  } else { // fan of separate overlapping tail feathers (rectrices): graduated lengths, rachis, rounded / pointed tips, gentle arch
    const NF = T.n || 10;
    for (let i = 0; i < NF; i++) {
      const c = NF > 1 ? i / (NF - 1) * 2 - 1 : 0, ac = Math.abs(c), len = T.len * (1 - (T.grad ?? .2) * Math.pow(ac, 1.4)), layer = (1 - ac) * .004 * sc;
      sheet(B, { nu: 14, nv: 4, fn: (u, q) => { const U = u * len / T.len, W = T.w(U) * sc, fw = W / NF * 2.3, tipK = u > .8 ? Math.sqrt(Math.max(0, 1 - ((u - .8) / .2) ** 2)) : 1;
          const xc = c * Math.max(0, W - fw * .8), x = xc + (q - .5) * 2 * fw * (T.point ? Math.min(tipK, 1 - u * .3) : tipK);
          return [x, tp[1] + layer + (T.drop || 0) * U * U * sc - ac * W * .12 - (q - .5) ** 2 * fw * .25 + u * ac * .002 * sc, tp[2] - u * len * sc]; },
        up: () => [0, 1, 0], thick: (u, q) => .0025 * sc * (1 - u * .7) + .0006 * sc,
        color: (u, q, top) => { const U = u * len / T.len, base = T.col(U, (c + 1) / 2 + (q - .5) / NF, top), rach = Math.abs(q - .5) < .07 ? (top ? .82 : 1.2) : 1, edge = Math.abs(q - .5) > .43 ? .85 : 1;
          return [base[0] * rach * edge, base[1] * rach * edge, base[2] * rach * edge]; }, aux: FEATHER(.35), w: [['tail', 1]] });
    }
  }
  // ---- legs & toes (zygodactyl: 2 fwd 2 back; anisodactyl: 3 fwd 1 back). Root-level bones driven by IK.
  const G = S.leg;
  for (const s of [1, -1]) {
    const L = 'leg' + (s > 0 ? 'L' : 'R'), h = [S.hip[0] * sc * s, S.hip[1] * sc, S.hip[2] * sc], u = G.u * sc, m = G.m * sc;
    const thighC = G.thighC ? col(G.thighC) : S.col.body(.5, -1, 0, [0, 0, 0]);
    limb(B, [h, [h[0], h[1] - u, h[2]]], (G.thigh || G.r * 2) * sc * .8, G.r * 1.3 * sc, G.feathered ? thighC : col(G.c), (t) => t > .8 ? [[L + 'U', .5], [L + 'M', .5]] : [[L + 'U', 1]], { nu: 6, nv: 8, aux: G.feathered ? FEATHER(.6) : SKIN(.6) });
    limb(B, [[h[0], h[1] - u, h[2]], [h[0], h[1] - u - m, h[2]]], G.r * sc, G.r * .8 * sc, G.feathered ? thighC : col(G.c), [[L + 'M', 1]], { nu: 6, nv: 8, aux: G.feathered ? FEATHER(.6) : [.5, .25, 900] });
    const foot = [h[0], h[1] - u - m, h[2]], tl = G.toe * sc;
    const toes = G.zygo ? [[.35, 1], [-.35, 1], [.55, -1], [-.15, -1]] : [[0, 1], [.55, 1], [-.55, 1], [0, -.55]];
    for (const [ang, dir] of toes) {
      const a = ang * s, l = tl * Math.abs(dir), d = Math.sign(dir);
      const p1 = [foot[0] + Math.sin(a) * l * .55, foot[1] - G.r * .5 * sc, foot[2] + Math.cos(a) * l * .55 * d], p2 = [foot[0] + Math.sin(a) * l, foot[1] - G.r * .5 * sc - l * (G.curl ?? .45), foot[2] + Math.cos(a) * l * .8 * d];
      limb(B, [foot, p1, p2], G.r * .6 * sc, G.r * .22 * sc, col(G.c), [[L + 'F', 1]], { nu: 5, nv: 5, aux: SKIN(.6) });
    }
  }
  // ---- extras (comb, wattles, crest)
  if (S.extras) S.extras(B, sc);
  B.meta = { lids, kind: S.id, scale: sc, hip: v(S.hip), legs: ['L', 'R'].map((k, i) => ({ id: 'leg' + k, hip: [S.hip[0] * sc * (i ? -1 : 1), S.hip[1] * sc, S.hip[2] * sc], lens: [S.leg.u * sc, S.leg.m * sc], pole: [0, 0, -1] })), footH: S.leg.r * .5 * sc, legLen: (S.leg.u + S.leg.m) * sc, perchPitch: S.perchPitch, span: (S.shoulder[0] + W.span) * 2 * sc, len: S.length * sc };
  return B;
}

// ---------- bills
function hookBill(c, upper, lower, o) {
  return (B, sc) => {
    const v = a => a.map(x => x * sc);
    // upper mandible: deep at the base, curving down into a hook
    const L = o.len, D = o.depth, Wd = o.width, b = o.base;
    const path = [[0, b[1], b[2]], [0, b[1] + D * .05, b[2] + L * .45], [0, b[1] - D * .35, b[2] + L * .85], [0, b[1] - D * 1.15, b[2] + L * .9]].map(v);
    loft(B, { path, nu: 16, nv: 12, rad: t => { const k = Math.pow(1 - t, .9); return [Wd * sc * (.15 + .85 * k), D * .5 * sc * (.12 + .88 * Math.pow(1 - t, 1.3)), D * .12 * sc * (1 - t), Math.max(.25, 1 - t * 1.4)]; },
      color: (t, a) => upper(t, Math.sin(a)), aux: KERATIN, w: [['head', 1]] });
    const lb = o.lowBase, lp = [[0, lb[1], lb[2]], [0, lb[1] - D * .18, lb[2] + L * .4], [0, lb[1] - D * .05, lb[2] + L * .62]].map(v);
    loft(B, { path: lp, nu: 10, nv: 10, rad: t => [Wd * .85 * sc * (1 - t * .55), D * .32 * sc * (1 - t * .6)], color: (t, a) => lower(t, Math.sin(a)), aux: KERATIN, w: [['jaw', 1]] });
  };
}
function straightBill(o) { // toucan / needle / fowl: upper on head, lower on jaw. o: base, len, depth, width, down, upper(t,up,side), lower
  return (B, sc) => {
    const v = a => a.map(x => x * sc), b = o.base, L = o.len, D = o.depth;
    const path = [[0, b[1], b[2]], [0, b[1] + D * .05, b[2] + L * .4], [0, b[1] - L * (o.down || 0) * .5, b[2] + L * .8], [0, b[1] - L * (o.down || 0) - D * .1, b[2] + L]].map(v);
    loft(B, { path, nu: 18, nv: 12, rad: t => [o.width * sc * (1 - t * .85) + .0005 * sc, D * .5 * sc * (1 - t * .8) + .0005 * sc, D * .2 * sc * (1 - t), o.flatBelow ?? .5],
      color: (t, a) => o.upper(t, Math.sin(a), Math.cos(a)), aux: KERATIN, w: [['head', 1]] });
    const lp = [[0, b[1] - D * .55, b[2]], [0, b[1] - D * .55 - L * (o.down || 0) * .3, b[2] + L * .5], [0, b[1] - D * .35 - L * (o.down || 0) * .9, b[2] + L * .93]].map(v);
    loft(B, { path: lp, nu: 14, nv: 10, rad: t => [o.width * .9 * sc * (1 - t * .8) + .0004 * sc, D * .28 * sc * (1 - t * .7) + .0004 * sc], color: (t, a) => o.lower(t, Math.sin(a)), aux: KERATIN, w: [['jaw', 1]] });
  };
}

// trailing-edge outline of a wing: separated primary 'fingers' beyond the wrist (n feathers, slot depth d), scalloped secondaries inside
function featherEdge(u, wrist, n, d, nSec) {
  if (u > wrist) { const f = (u - wrist) / (1 - wrist) * n, k = f % 1, tip = Math.sqrt(Math.max(0, 1 - (2 * k - 1) ** 2)); return 1 - d * (1 - tip) * Math.min(1, f * 1.5); }
  const k = (u / wrist * nSec) % 1; return 1 - .05 * (1 - Math.sqrt(Math.max(0, 1 - (2 * k - 1) ** 2)));
}
// ---------- species
const MACAW_COL = {
  scarlet: { red: col(0xc81a1e), red2: col(0x9e1016), yel: col(0xf3c22c), grn: col(0x5c8f2a), blu: col(0x1f5fb8), lblu: col(0x5ab0e6), dblu: col(0x142e78), under: col(0xa8301c), face: col(0xf2eee6), line: col(0xd8b8b0) },
  blue: { red: col(0x1e78c8), red2: col(0x1866b0), yel: col(0x1e78c8), grn: col(0x2d86c4), blu: col(0x1a5ab4), lblu: col(0x3c9ad8), dblu: col(0x133c84), under: col(0xeab42a), face: col(0xf2eee6), line: col(0x222222), belly: col(0xf0ae22), fore: col(0x5aa040) },
};
export function macaw(kind = 'scarlet') {
  const C = MACAW_COL[kind], blue = kind === 'blue';
  const bodyC = (t, up) => blue ? (up < -.15 ? mix3(C.belly, col(0xf6c040), smooth((-up - .15) * 2) * .4) : up < .1 ? mix3(C.belly, C.red, smooth((up + .15) / .25)) : (t < .3 ? C.lblu : C.red))
    : (t < .25 && up > 0 ? mix3(C.lblu, C.red, smooth((t - .05) / .2)) : C.red);
  return buildBird({
    id: 'macaw_' + kind, length: .85, cell: .0052, perchPitch: .95,
    bodyPath: [[0, .005, -.17], [0, -.004, -.09], [0, -.004, .0], [0, .006, .07], [0, .025, .115]],
    bodyProf: [[0, .022, .018], [.2, .036, .036], [.45, .046, .05, -.004], [.7, .045, .052, -.004], [.9, .036, .042], [1, .028, .032]],
    neckPath: [[0, .0, .05], [0, .03, .12], [0, .052, .158]], neckProf: [[0, .04, .046], [.5, .032, .036], [1, .03, .032]],
    neckPivot: [0, .02, .09], headPivot: [0, .045, .145], jawPivot: [0, .048, .192], tailPivot: [0, .004, -.15],
    head: { c: [0, .057, .172], r: [.031, .034, .036] },
    eye: { c: [.024, .063, .183], r: .0068, irisC: 0xf1e6b8, ring: 0x3a3030, fwd: .3, lid: 0xe8e2d8, lidRim: 0x302826 },
    col: {
      body: (t, up) => bodyC(t, up), neck: (t, up) => blue ? (up < -.3 && t > .6 ? col(0x1a1a1a) : up < 0 ? C.belly : C.red) : C.red,
      head: d => { const face = d.z > -.15 && Math.abs(d.x) > .35 && d.y < .55 && d.y > -.75 && d.z < .92;
        if (face) { const line = blue && Math.abs(Math.sin(d.y * 22)) < .25 && d.z < .6; return line ? C.line : mix3(C.face, col(0xe8c8c0), blue ? 0 : .15 * vnoise(d.y * 30, d.z * 30)); }
        if (blue) { if (d.z > .55 && d.y > .2) return C.fore; if (d.y < -.55) return col(0x1a1a1a); return C.red; }
        return C.red; },
    },
    bill: hookBill(null, (t, up) => blue ? col(0x141414) : (up < -.4 && t < .3 ? col(0x222222) : mix3(col(0xeee6d2), col(0x2a2622), smooth((t - .78) / .2))),
      () => col(0x161616), { base: [0, .054, .196], len: .064, depth: .052, width: .017, lowBase: [0, .038, .195] }),
    shoulder: [.036, .028, .062],
    wing: { span: .43, elbow: .22, wrist: .47, nu: 110, le: u => .012 - .07 * u * u, thick: .016,
      chord: u => (u < .5 ? .15 + .035 * Math.sin(u / .5 * PI * .5) : .185 * Math.pow(1 - smooth((u - .5) / .5), .75) + .018) * featherEdge(u, .52, 8, .5, 14),
      col: (u, q, top) => {
        if (!top) return blue ? (q < .35 ? mix3(C.belly, C.under, .3) : mix3(col(0x6a6030), col(0x3a3a2a), smooth((q - .35) / .5))) : (q < .35 ? C.red2 : mix3(col(0xb0402a), col(0x7a3a24), u));
        if (blue) return q < .3 && u < .55 ? C.lblu : (q > .55 || u > .55) ? mix3(C.blu, C.dblu, u * .8) : C.red;
        if (q < .22 && u < .5 || u < .07) return C.red;
        if (q < .5 && u < .55) return q > .44 ? C.grn : mix3(C.yel, C.grn, smooth((q - .3) / .14) * .6);
        return mix3(C.blu, C.dblu, smooth((u - .5) / .5) * .8 + (q > .9 ? .2 : 0));
      } },
    fold: { at: [.044, .028, .07], len: .37, x: (u, q) => .046 + .008 * Math.sin(q * PI) - u * .014, top: u => .03 - u * .03, h: u => .088 * Math.pow(1 - u, .55) * (u < .06 ? .6 + u * 6 : 1) + .006,
      col: (u, q) => blue ? (q < .4 && u < .35 ? C.lblu : mix3(C.blu, C.dblu, u)) : (u < .12 && q < .5 || q < .15 && u < .3) ? C.red : (u < .38 && q < .6) ? mix3(C.yel, C.grn, smooth((u - .2) / .2) * .55) : mix3(C.blu, C.dblu, smooth((u - .4) / .6)) },
    tail: { len: .44, w: u => .045 * Math.pow(1 - u, .65) + .003, drop: -.02, n: 10, grad: .62, point: true,
      col: (u, q, top) => top ? (blue ? mix3(C.blu, C.dblu, u * .6) : (u > .72 ? mix3(C.red, C.blu, smooth((u - .72) / .12)) : u < .12 ? C.lblu : C.red)) : (blue ? C.under : mix3(C.red2, col(0x8a2a16), u)) },
    leg: { u: .032, m: .024, r: .0065, toe: .03, zygo: true, c: 0x3e3c3a, thigh: .014 },
    hip: [.024, -.03, .01],
  });
}
export function toucan() {
  const blk = col(0x121212), yel = col(0xf2cf2a), red = col(0xc41a1a), wht = col(0xe9e6de);
  return buildBird({
    id: 'toucan', length: .5, cell: .0042, perchPitch: .55,
    bodyPath: [[0, .0, -.13], [0, -.004, -.07], [0, -.004, .0], [0, .008, .06], [0, .03, .1]],
    bodyProf: [[0, .02, .018], [.2, .036, .038], [.5, .044, .052, -.005], [.75, .042, .05], [1, .03, .034]],
    neckPath: [[0, .0, .04], [0, .035, .1], [0, .058, .125]], neckProf: [[0, .04, .046], [.5, .034, .038], [1, .03, .033]],
    neckPivot: [0, .02, .075], headPivot: [0, .05, .115], jawPivot: [0, .05, .158], tailPivot: [0, .006, -.12],
    head: { c: [0, .062, .135], r: [.03, .033, .035] },
    eye: { c: [.024, .07, .148], r: .0055, irisC: 0x2a3a18, ring: 0x9fd04a, iris: .2, fwd: .2, lid: 0x8cc040, lidRim: 0x4a7020 },
    col: { body: (t, up) => up < -.2 && t < .25 ? red : up < -.1 && t > .3 && t < .5 ? red : (up > .3 && t < .18 ? wht : blk),
      neck: (t, up) => up < .1 ? (t < .2 ? red : yel) : blk,
      head: d => (d.y < -.05 && d.z > -.6) ? yel : (d.z > .2 && Math.abs(d.x) > .5 && d.y < .5 && d.y > -.3) ? col(0x9fd04a) : blk },
    bill: (B, sc) => { // keel-billed toucan: huge, laterally flattened, keeled culmen; lime green, orange flank stripe, blue lower mandible, maroon tip
      const v = q => q.map(x => x * sc), L = .15, z0 = .158, y0 = .066, lime = col(0x8cc43a), lime2 = col(0x5e9a2a), org = col(0xf08a1e), blu = col(0x3d8ed6), tip = col(0x8e1020), edge = col(0x1a1a14);
      const serr = t => Math.abs(Math.sin(t * PI * 22)) > .82;
      loft(B, { path: [[0, y0 + .004, z0], [0, y0 + .006, z0 + L * .35], [0, y0 - .002, z0 + L * .7], [0, y0 - .018, z0 + L]].map(v), nu: 26, nv: 16, sq: .72, dome: .03,
        rad: t => [ (.0105 * (1 - t * .72) + .0012) * sc, (.024 * (1 - .5 * Math.pow(t, 1.4)) * (t > .85 ? 1 - (t - .85) * 4 : 1) + .001) * sc, -.004 * sc * (1 - t), 1 ],
        color: (t, a) => { const up = Math.sin(a); if (t < .035) return edge; if (t > .87) return mix3(tip, col(0xb81828), smooth((t - .87) * 8) * .3);
          if (up < -.82) return serr(t) ? edge : mix3(lime2, blu, smooth((t - .3) * 2));
          if (up > .35 && up < .85 && t > .12 && t < .85) return mix3(org, col(0xf4b030), smooth(t - .2));
          return mix3(lime, lime2, up > .9 ? .3 : 0); }, aux: [.3, .18, 30300], w: [['head', 1]] });
      loft(B, { path: [[0, y0 - .026, z0 + .004], [0, y0 - .026, z0 + L * .5], [0, y0 - .03, z0 + L * .93]].map(v), nu: 18, nv: 12, sq: .75, dome: .04,
        rad: t => [(.0098 * (1 - t * .7) + .001) * sc, (.0085 * (1 - t * .6) + .0008) * sc, 0, .8],
        color: t => t < .04 ? edge : t > .86 ? tip : mix3(lime2, blu, smooth((t - .15) * 2.2)), aux: [.3, .18, 30300], w: [['jaw', 1]] });
    },
    shoulder: [.034, .026, .05],
    wing: { span: .22, elbow: .24, wrist: .5, nu: 30, le: u => .005 - .02 * u * u, thick: .014,
      chord: u => (u < .55 ? .12 : .12 * Math.pow(1 - smooth((u - .55) / .45), .45) + .03) * (1 + .08 * (Math.abs(Math.sin(u * PI * 8)) - .5) * (u > .4 ? 1 : 0)),
      col: (u, q, top) => top ? blk : mix3(col(0x2a2620), blk, q) },
    fold: { at: [.04, .03, .06], len: .2, x: (u, q) => .045 + .006 * Math.sin(q * PI), top: u => .028 - u * .02, h: u => .07 * Math.pow(1 - u, .6) + .006, col: () => blk },
    tail: { len: .17, w: u => .035 + .01 * u, drop: .0, n: 10, grad: .1, col: () => blk },
    leg: { u: .03, m: .03, r: .006, toe: .025, zygo: true, c: 0x4a6ab0, thigh: .012, thighC: 0x121212 },
    hip: [.022, -.032, .0],
  });
}
export function owl() {
  const dk = col(0x3a2a1e), dk2 = col(0x2a1e16), buff = col(0xe3c98a), wht = col(0xf0ece2);
  return buildBird({
    id: 'owl', length: .46, cell: .005, perchPitch: 1.25,
    bodyPath: [[0, .0, -.14], [0, -.01, -.07], [0, -.01, .01], [0, .005, .07], [0, .03, .1]],
    bodyProf: [[0, .03, .025], [.2, .058, .058], [.5, .07, .074, -.008], [.75, .066, .068], [1, .05, .05]],
    neckPath: [[0, .0, .03], [0, .03, .09], [0, .05, .11]], neckProf: [[0, .056, .056], [.5, .05, .05], [1, .052, .05]],
    neckPivot: [0, .02, .07], headPivot: [0, .045, .105], jawPivot: [0, .03, .165], tailPivot: [0, .01, -.13],
    head: { c: [0, .06, .127], r: [.075, .07, .06] },
    sculpt: (SC, sc) => { for (const s of [1, -1]) SC.el([s * .027 * sc, .066 * sc, .201 * sc], [.03 * sc, .033 * sc, .021 * sc], { sub: true, k: .01 * sc }); }, // dished facial disc
    foldOut: .96,
    eye: { c: [.026, .068, .17], r: .013, irisC: 0xf5c010, ring: 0x1a1410, iris: .55, pupil: .86, fwd: .02, lid: 0x3a2a1e, lidRim: 0x120c08, open: .7 },
    col: { body: (t, up, side, p) => { const bar = Math.sin(t * 95 + side * 3) > .55 ? .22 : 0, n = vnoise(t * 30, up * 9 + side * 5) * .3;
        if (up < -.15) return t > .62 ? mix3(dk, col(0x5a4230), n) : mix3(mix3(buff, col(0xd2a85e), n + .2), col(0x8a6a40), bar * smooth((-up - .15) * 3));
        return mix3(dk, col(0x4a3626), n + (Math.sin(t * 60) > .8 ? .3 : 0)); },
      neck: (t, up) => up < -.3 ? (t > .6 ? mix3(wht, buff, .25) : col(0x4a3424)) : dk,
      head: d => { if (d.z > .25) { const ex = Math.abs(d.x) - .36, ey = d.y - .1, r = Math.hypot(ex, ey);
          if (Math.abs(r - .3) < .075 && ey > -.02 && Math.abs(d.x) > .08) return wht;                        // white 'spectacle' brows
          if (Math.abs(d.x) < .1 && d.y > -.15 && d.y < .32) return mix3(wht, buff, .3);                     // pale lores between the eyes
          if (d.y < -.42 && Math.abs(d.x) < .5) return wht;                                                  // white throat
          return mix3(dk2, col(0x1a120c), .4); } return dk; } },
    bill: hookBill(null, () => col(0xd8d2b8), () => col(0xc8c2a8), { base: [0, .058, .172], len: .025, depth: .02, width: .008, lowBase: [0, .048, .17] }),
    shoulder: [.06, .03, .05],
    wing: { span: .5, elbow: .24, wrist: .48, nu: 40, le: u => .01 - .05 * u * u, thick: .02,
      chord: u => (u < .5 ? .2 : .2 * Math.pow(1 - smooth((u - .5) / .5), .5) + .05) * (1 + .07 * (Math.abs(Math.sin(u * PI * 10)) - .5) * (u > .45 ? 1 : 0)),
      col: (u, q, top) => { const bar = Math.sin(u * 60 + q * 8) > .55 && q > .4 ? .35 : 0; return top ? mix3(dk, col(0x7a6040), bar) : mix3(col(0xb8a07a), dk, bar + .2); } },
    fold: { at: [.068, .035, .06], len: .26, x: (u, q) => .07 + .012 * Math.sin(q * PI) - u * .02, top: u => .035 - u * .02, h: u => .12 * Math.pow(1 - u, .6) + .01,
      col: (u, q) => mix3(dk, col(0x6a5034), Math.sin(u * 40) > .7 && q > .3 ? .5 : 0) },
    tail: { len: .14, w: u => .05 + .012 * u, n: 12, grad: .06, col: (u, q, top) => mix3(dk, col(0x8a6a44), Math.sin(u * 30) > .6 ? .5 : 0) },
    leg: { u: .04, m: .03, r: .009, toe: .035, zygo: true, c: 0x8a8070, thigh: .026, thighC: 0xd8c08a, curl: .55, feathered: true },
    hip: [.032, -.05, .01],
  });
}
export function hummingbird() {
  const g = col(0x3c8c3a), g2 = col(0x2f6e2c), belly = col(0xa49880), ruf = col(0xa4522a);
  return buildBird({
    id: 'hummer', length: .095, cell: .00082, perchPitch: .9,
    bodyPath: [[0, .0, -.022], [0, -.001, -.01], [0, -.001, .002], [0, .002, .012], [0, .005, .018]],
    bodyProf: [[0, .004, .004], [.25, .007, .007], [.55, .008, .009, -.001], [.8, .0075, .0085], [1, .005, .0055]],
    neckPath: [[0, .0, .01], [0, .005, .02], [0, .008, .025]], neckProf: [[0, .007, .007], [1, .0055, .0058]],
    neckPivot: [0, .003, .015], headPivot: [0, .006, .022], jawPivot: [0, .008, .032], tailPivot: [0, .001, -.02],
    head: { c: [0, .009, .028], r: [.0058, .0062, .0066] },
    eye: { c: [.004, .0105, .031], r: .0013, irisC: 0x101010, ring: 0x101010, fwd: .4, lid: 0x2a4a28 },
    col: { body: (t, up) => up > -.2 ? mix3(g, g2, vnoise(t * 30, up * 10) * .4) : belly, neck: (t, up) => up > -.1 ? g : col(0x4fb04a),
      head: d => d.y < -.4 ? col(0x4fb04a) : g },
    bill: straightBill({ base: [0, .0085, .033], len: .021, depth: .0026, width: .0012, down: .03, upper: t => t > .7 ? col(0x151515) : col(0xc4302a), lower: t => t > .7 ? col(0x151515) : col(0xc4302a) }),
    shoulder: [.005, .004, .008],
    wing: { span: .05, elbow: .12, wrist: .25, nu: 20, le: u => .0 - .006 * u * u * 10, thick: .0025,
      chord: u => (u < .3 ? .013 : .013 * Math.pow(1 - smooth((u - .3) / .7), .6) + .003), group: 1, col: (u, q) => [...col(0x2b2622), .5 - u * .25] },
    fold: { at: [.006, .005, .008], len: .042, x: (u, q) => .007 - u * .003, top: u => .004 - u * .002, h: u => .008 * Math.pow(1 - u, .6) + .001, col: () => col(0x34302c) },
    tail: { len: .024, w: u => .005 + u * .005, n: 8, grad: .05, col: (u, q, top) => mix3(ruf, col(0x3a2a20), u > .85 ? .6 : 0) },
    leg: { u: .003, m: .003, r: .0007, toe: .003, zygo: false, c: 0x222222 },
    hip: [.003, -.006, .0],
  });
}
export function junglefowl(sex = 'm') {
  const male = sex === 'm';
  const gold = col(0xe28a2a), mar = col(0x8a2612), blk = col(0x121812), grn = col(0x1a2e22), brn = col(0x5a3c1c), brn2 = col(0x2e1e0e), red = col(0xc8191e);
  const hen = (t, up, p) => mix3(brn, brn2, smooth(fbm2(p[0] * 90 + p[1] * 60 + 3, p[2] * 90) * 1.8 - .5));
  return buildBird({
    id: 'fowl_' + sex, length: male ? .66 : .44, cell: .0052, perchPitch: .25, scale: male ? 1 : .86,
    bodyPath: [[0, .03, -.13], [0, .0, -.07], [0, -.01, .0], [0, .0, .07], [0, .04, .11]],
    bodyProf: [[0, .03, .03], [.25, .055, .06], [.55, .06, .075, -.01], [.8, .055, .07, -.005], [1, .035, .04]],
    neckPath: [[0, .0, .05], [0, .07, .1], [0, .13, .11]], neckProf: [[0, .045, .05], [.4, .032, .034], [1, .022, .024]],
    neckPivot: [0, .03, .08], headPivot: [0, .12, .11], jawPivot: [0, .13, .14], tailPivot: [0, .03, -.12],
    head: { c: [0, .14, .122], r: [.019, .022, .026] },
    eye: { c: [.015, .146, .13], r: .0045, irisC: 0xc8701a, ring: 0x6a2010, fwd: .2, lid: 0xb83a2a },
    col: { body: (t, up, s, p) => male ? (up < -.1 ? blk : t > .7 ? gold : mar) : hen(t, up, p),
      neck: (t, up, s, p) => male ? (t < .2 && up < 0 ? blk : mix3(gold, col(0xf0a030), vnoise(t * 30, up * 8))) : (t > .3 ? mix3(col(0x8a6230), col(0x2e2014), Math.abs(Math.sin(up * 11 + t * 40 + vnoise(t * 20, up * 6) * 2)) > .7 ? .7 : 0) : hen(t, up, p)),
      head: d => (d.z > .3 && Math.abs(d.x) > .45 && d.y < .3) || d.y < -.6 ? (male ? red : col(0x8a4434)) : (male ? col(0xd8701a) : col(0x6a4628)) },
    bill: straightBill({ base: [0, .142, .145], len: .022, depth: .011, width: .006, down: .15, upper: () => col(0x9a8a6a), lower: () => col(0x8a7a5a) }),
    shoulder: [.045, .03, .06],
    wing: { span: .26, elbow: .24, wrist: .5, nu: 30, le: u => .005 - .03 * u * u, thick: .014,
      chord: u => (u < .5 ? .13 : .13 * Math.pow(1 - smooth((u - .5) / .5), .5) + .03) * (1 + .07 * (Math.abs(Math.sin(u * PI * 9)) - .5) * (u > .45 ? 1 : 0)),
      col: (u, q, top) => male ? (top ? (q < .35 ? mar : q < .5 ? grn : mix3(col(0x6a4020), col(0x3a2818), u)) : col(0x2a2420)) : (top ? mix3(brn, brn2, Math.sin(u * 50) > .3 ? .6 : 0) : col(0x8a7058)) },
    fold: { at: [.055, .035, .07], len: .2, x: (u, q) => .057 + .01 * Math.sin(q * PI) - u * .01, top: u => .035 - u * .01, h: u => .085 * Math.pow(1 - u, .5) + .008,
      col: (u, q) => male ? (q < .35 ? mar : q < .5 ? grn : col(0x6a4020)) : mix3(brn, brn2, Math.sin(u * 50 + q * 10) > .3 ? .6 : 0) },
    tail: male ? { vertical: true, path: u => [0, .06 + Math.sin(u * PI * .85) * .14 - u * .02, -.11 - u * .24], h: u => .08 * (1 - u * .5), col: (u, q) => mix3(blk, grn, Math.max(0, Math.sin(u * 9 + q * 3)) * .5) }
      : { vertical: true, path: u => [0, .05 + u * .09, -.1 - u * .12], h: u => .07 * (1 - u * .3), col: (u, q) => mix3(brn2, col(0x2a2018), u) },
    leg: { u: .1, m: .1, r: .0065, toe: .045, zygo: false, c: 0x7a7a6c, curl: .05, thigh: .032, thighC: male ? 0x121812 : 0x4a3018 },
    hip: [.03, -.03, .0],
    extras: (B, sc) => { // comb + wattles
      const v = a => a.map(x => x * sc), r = male ? 1 : .35;
      sheet(B, { nu: 14, nv: 4, fn: (u, q) => { const z = .105 + u * .045, base = .158 + Math.sin(u * PI) * .006; const top = base + r * (.018 + .01 * Math.abs(Math.sin(u * PI * 3.5))) * Math.sin(u * PI); return v([0, lerp(base, top, q), z]); },
        up: () => [1, 0, 0], thick: (u, q) => .004 * (1 - q * .7) * sc, color: () => col(0xc8191e), aux: SKIN(.45), w: [['head', 1]] });
      for (const s of [1, -1]) blob(B, v([.006 * s, .115, .145]), v([.006, male ? .02 : .004, male ? .01 : .005]), { color: () => male ? col(0xc0181c) : col(0x8a3a30), aux: SKIN(.45), w: [['jaw', 1]] });
    },
  });
}

// ================================================================ INSECTS
let _morphoTex = null;
function morphoTexture() {
  if (_morphoTex) return _morphoTex;
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  // wing outline in a 256x256 cell: root at x=0 (left), span to the right, leading edge at top
  const outline = (ox) => { g.beginPath();
    g.moveTo(ox + 2, 70); g.bezierCurveTo(ox + 60, 20, ox + 170, 6, ox + 240, 22);          // forewing leading edge to apex
    g.bezierCurveTo(ox + 250, 60, ox + 222, 104, ox + 196, 128);                            // outer margin of forewing
    g.bezierCurveTo(ox + 230, 160, ox + 216, 214, ox + 150, 246);                            // hindwing outer margin
    g.bezierCurveTo(ox + 96, 258, ox + 40, 236, ox + 2, 176); g.closePath(); };
  // ---- top: iridescent blue, black margins, white spots on the forewing tip
  g.save(); outline(0); g.clip();
  g.fillStyle = '#0b0b10'; g.fillRect(0, 0, 256, 256);
  const gr = g.createRadialGradient(60, 128, 10, 70, 130, 200); gr.addColorStop(0, '#2fa6ff'); gr.addColorStop(.55, '#1b78ef'); gr.addColorStop(1, '#0b3fae');
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, 80); g.bezierCurveTo(70, 40, 150, 36, 196, 60); g.bezierCurveTo(200, 100, 175, 120, 172, 132); g.bezierCurveTo(196, 165, 180, 200, 140, 224); g.bezierCurveTo(90, 236, 40, 214, 0, 172); g.fill();
  g.globalAlpha = .25; g.strokeStyle = '#06124a'; g.lineWidth = 1.2; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(4, 120); g.quadraticCurveTo(100, 60 + i * 20, 250, 10 + i * 30); g.stroke(); } g.globalAlpha = 1;
  g.fillStyle = '#e8eef8'; for (const [x, y, r] of [[214, 36, 5], [226, 56, 4], [208, 74, 4.5], [188, 52, 3.5], [196, 100, 3]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  g.restore();
  // ---- underside: brown with eyespots and pale bands
  g.save(); outline(256); g.clip();
  const ug = g.createLinearGradient(256, 0, 512, 256); ug.addColorStop(0, '#6a4a2c'); ug.addColorStop(1, '#4a321c'); g.fillStyle = ug; g.fillRect(256, 0, 256, 256);
  g.strokeStyle = 'rgba(200,170,120,.55)'; g.lineWidth = 7; for (const k of [0, 1]) { g.beginPath(); g.moveTo(256 + 30 + k * 60, 20); g.bezierCurveTo(256 + 60 + k * 70, 100, 256 + 40 + k * 70, 180, 256 + 20 + k * 80, 250); g.stroke(); }
  for (const [x, y, r] of [[160, 60, 13], [150, 180, 16], [110, 215, 12], [195, 150, 10]]) { const X = 256 + x;
    g.fillStyle = '#e0b040'; g.beginPath(); g.arc(X, y, r, 0, 7); g.fill(); g.fillStyle = '#1a120c'; g.beginPath(); g.arc(X, y, r * .72, 0, 7); g.fill();
    g.fillStyle = '#c87a3a'; g.beginPath(); g.arc(X, y, r * .45, 0, 7); g.fill(); g.fillStyle = '#f4ecd8'; g.beginPath(); g.arc(X - r * .15, y - r * .15, r * .18, 0, 7); g.fill(); }
  g.restore();
  // soft edge
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; _morphoTex = t; return t;
}
export function morphoWingMaterial() {
  const m = new THREE.MeshStandardMaterial({ map: morphoTexture(), alphaTest: .5, side: THREE.DoubleSide, roughness: .45, metalness: .0 });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float blueMask = smoothstep(.08, .25, diffuseColor.b - diffuseColor.r * 1.4);
        float ndv = abs(dot(normalize(vViewPosition), normal));
        vec3 irid = mix(vec3(.05,.35,1.), vec3(.35,.12,.9), pow(1. - ndv, 2.));
        totalEmissiveRadiance += blueMask * irid * (.08 + .35 * pow(ndv, 3.)); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n{ float bm = smoothstep(.08, .25, diffuseColor.b - diffuseColor.r * 1.4); roughnessFactor = mix(roughnessFactor, .25, bm); }');
  };
  m.customProgramCacheKey = () => 'rs_morpho';
  // alpha comes from the canvas outline (transparent outside the clip path)
  return m;
}
export function butterfly() {
  const B = new Builder();
  B.bone('body', null, [0, 0, 0]); B.bone('wL', 'body', [.003, .001, .004]); B.bone('wR', 'body', [-.003, .001, .004]);
  B.bone('antL', 'body', [.001, .002, .012]); B.bone('antR', 'body', [-.001, .002, .012]);
  const dark = col(0x2a2018);
  limb(B, [[0, 0, -.028], [0, .0, -.012], [0, .001, -.002]], .0022, .0035, (t) => mix3(col(0x5a4630), dark, t), [['body', 1]], { nu: 10, nv: 8, aux: FUR(.8, 900) });
  blob(B, [0, .001, .004], [.0042, .0042, .0075], { color: () => dark, aux: FUR(1, 900), w: [['body', 1]] });
  blob(B, [0, .0015, .0125], [.0028, .0028, .0028], { color: () => dark, aux: FUR(.5, 900), w: [['body', 1]] });
  for (const s of [1, -1]) {
    limb(B, [[.001 * s, .002, .013], [.004 * s, .008, .024], [.007 * s, .011, .034]], .00035, .0003, dark, [['ant' + (s > 0 ? 'L' : 'R'), 1]], { nu: 6, nv: 4, cap: .02 });
    blob(B, [.007 * s, .011, .034], [.0007, .0007, .0014], { nu: 5, nv: 6, color: () => dark, w: [['ant' + (s > 0 ? 'L' : 'R'), 1]] });
    for (const k of [-1, 0, 1]) limb(B, [[.002 * s, -.002, .004 + k * .003], [.007 * s, -.004, .006 + k * .006], [.009 * s, -.011, .007 + k * .008]], .0004, .0003, dark, [['body', 1]], { nu: 4, nv: 4, cap: .05 });
    // wing sheet 0.072 span x 0.085 chord; uv top -> left half of atlas, underside -> right half
    sheet(B, { nu: 10, nv: 10, group: 1, fn: (u, v) => [s * (.003 + u * .072), .001 + u * u * .004, .022 - v * .085], up: () => [0, 1, 0], thick: () => .0004,
      color: () => [1, 1, 1], aux: [.5, 0, 0], w: [['w' + (s > 0 ? 'L' : 'R'), 1]], uv: (u, v, top) => [top ? u * .5 : .5 + u * .5, 1 - v] });
  }
  B.meta = { kind: 'morpho', span: .15 };
  return B;
}
export function dragonfly(kind = 'red') {
  const B = new Builder(), C = kind === 'red' ? { a: col(0xc8261a), b: col(0x8a1a10), eye: col(0x9a2016) } : { a: col(0x2a7ac8), b: col(0x163e6a), eye: col(0x1a4a8a) };
  B.bone('body', null, [0, 0, 0]); B.bone('abd', 'body', [0, 0, -.006]);
  for (const s of ['L', 'R']) { B.bone('wf' + s, 'body', [s === 'L' ? .002 : -.002, .003, .006]); B.bone('wh' + s, 'body', [s === 'L' ? .002 : -.002, .003, -.002]); }
  limb(B, [[0, 0, -.004], [0, .0, -.03], [0, -.001, -.052]], .0028, .0016, (t) => (Math.sin(t * 50) > .85 ? C.b : C.a), [['abd', 1]], { nu: 18, nv: 8, aux: [.3, .15, 30600], open0: true });
  blob(B, [0, .001, .002], [.0045, .005, .008], { color: () => C.b, aux: [.4, .3, 900], w: [['body', 1]] });
  for (const s of [1, -1]) blob(B, [.0035 * s, .0025, .011], [.0038, .0038, .0035], { color: () => C.eye, aux: [.12, 0, 0], w: [['body', 1]] });
  for (const s of [1, -1]) for (const k of [-1, 0, 1]) limb(B, [[.002 * s, -.003, .003 + k * .003], [.005 * s, -.006, .006 + k * .004], [.006 * s, -.01, .004 + k * .005]], .0003, .0002, col(0x1a1a1a), [['body', 1]], { nu: 3, nv: 4, cap: .05 });
  for (const s of [1, -1]) for (const [w, z, len, ch] of [['wf', .006, .036, .0075], ['wh', -.002, .034, .0095]]) {
    const n = w + (s > 0 ? 'L' : 'R');
    sheet(B, { nu: 12, nv: 4, group: 1, fn: (u, v) => [s * (.002 + u * len), .003 + u * .001, z - (v - .3) * ch * (1 - .35 * u * u) * (u < .1 ? .6 + u * 4 : 1)], up: () => [0, 1, 0], thick: () => .0002,
      color: (u, v) => (u > .8 && u < .88 && v < .3) ? [.1, .06, .03, .95] : [.62, .64, .6, .1 + (w === 'wh' && u < .15 ? .1 : 0)], uv: (u, v) => [u, 2 + v], aux: [.1, 0, 0], w: [[n, 1]] });
  }
  B.meta = { kind: 'dragonfly', span: .08 };
  return B;
}

// ================================================================ QUADRUPEDS
// ---------------------------------------------------------------- sculpted quadrupeds
// Same bone layout as buildQuad (body, neck, head, jaw, t0.., earL/R, legs U/M/L/F, plus lidL/R), but the whole animal
// (torso, neck, head, legs, hooves / paws, tail) is ONE smooth-blended sculpt: muscles flow into each other, no seams.
// S.sculpt(sc) adds torso / neck / head / tail primitives; legs come from S.legs (joint radii rads[0..3], sx = lateral
// squash, sy = fore-aft depth per segment, k0 = how softly the upper leg merges into the body); S.foot(sc, L, at).
function buildQuadS(S) {
  const B = new Builder();
  B.bone('body', null, S.bodyPivot);
  B.bone('neck', 'body', S.neckPivot); B.bone('head', 'neck', S.headPivot);
  if (S.jawPivot) B.bone('jaw', 'head', S.jawPivot);
  const tb = S.tail ? S.tail.bones : 0;
  for (let i = 0; i < tb; i++) B.bone('t' + i, i ? 't' + (i - 1) : 'body', S.tail.pivots[i]);
  if (S.ears) for (const s of [1, -1]) B.bone('ear' + (s > 0 ? 'L' : 'R'), 'head', [S.ears.at[0] * s, S.ears.at[1], S.ears.at[2]]);
  for (const L of S.legs) { const [x, y, z] = L.hip; let yy = y; ['U', 'M', 'L', 'F'].forEach((n, i) => { B.bone(L.id + n, null, [x, yy, z]); yy -= L.lens[i] || 0; }); }
  const sc = new Sculpt({ cell: S.cell, aoScale: S.aoScale || S.cell * 4, disp: S.disp, dispAmp: S.dispAmp });
  S.sculpt(sc);
  for (const L of S.legs) {
    const [x, y, z] = L.hip, n = ['U', 'M', 'L'].map(k => L.id + k); let yy = y;
    for (let i = 0; i < 3; i++) {
      const a = [x, yy, z], b = [x, yy - L.lens[i], z];
      if (i === 0 && L.top) a[1] += L.top; // the upper leg starts inside the body
      sc.rc(a, b, L.rads[i], L.rads[i + 1], { part: 'leg', k: i === 0 ? (L.k0 ?? S.cell * 6) : S.cell * 1.5, sx: L.sx ? L.sx[i] : 1, sy: L.sy ? L.sy[i] : 1, flip: true,
        w: [[n[i], 1]], wk: i === 0 ? (L.wk0 ?? S.cell * 6) : S.cell * 3.5, col: (t, up, side, p, nn) => S.col('leg', (i + t) / 3, up, side, p, L, nn), aux: S.legAux ? S.legAux(i) : S.fur });
      if (S.jointBump) S.jointBump(sc, L, i, [x, yy - L.lens[i], z]);
      yy -= L.lens[i];
    }
    L.colFn = (t, up, side, p) => S.col('leg', t, up, side, p, L);
    S.foot(sc, L, [x, yy, z]);
  }
  const r = sc.mesh(B, { col: (part, t, up, side, p, nn) => S.col(part, t, up, side, p, null, nn), aux: (part, t) => S.aux ? S.aux(part, t) : S.fur });
  if (S.extra) S.extra(B);
  const lids = S.eye ? eyes(B, S.eye) : [];
  // ears: a cupped leaf along d (out / up / back), opening facing forward-outward (E.face = yaw of the opening, rad)
  if (S.ears) for (const s of [1, -1]) { const E = S.ears, n = 'ear' + (s > 0 ? 'L' : 'R'), a = E.at;
    const d = new THREE.Vector3(Math.sin(E.out) * s, Math.cos(E.out), -E.back).normalize(), f = E.face ?? .6;
    const nrm = new THREE.Vector3(Math.sin(f) * s, 0, Math.cos(f)); nrm.addScaledVector(d, -nrm.dot(d)).normalize();
    const wa = new THREE.Vector3().crossVectors(d, nrm).normalize();
    sheet(B, { nu: 12, nv: 10, fn: (u, v) => { const w = E.w * Math.pow(Math.sin(Math.min(1, u * (E.round ?? 1.05) + .1) * PI), E.pow ?? .8) * (1 - u * (E.taper ?? .25)), x = (v - .5) * 2 * w;
        const cup = E.cup * (1 - (2 * v - 1) ** 2) * Math.sin(Math.min(1, u * 1.3) * PI), L = u * E.len;
        return [a[0] * s + d.x * L + wa.x * x - nrm.x * cup, a[1] + d.y * L + wa.y * x - nrm.y * cup, a[2] + d.z * L + wa.z * x - nrm.z * cup]; },
      up: () => nrm.toArray(), thick: (u) => E.w * .16 * (1 - u * .8) + .0015, color: (u, v, top) => S.col('ear', u, top ? 1 : -1, v), aux: (u, v, top) => top ? (S.earAux || SKIN(.55, 500)) : S.fur, w: [[n, 1]] }); }
  B.meta = Object.assign({ bodyPivot: S.bodyPivot, lids, verts: r.verts, legs: S.legs.map(L => ({ id: L.id, hip: L.hip.slice(), lens: L.lens.slice(), front: L.front, pole: L.pole })) }, S.meta || {});
  return B;
}
// cloven hoof (two claws, pastern, dew claws) into a sculpt
function sHoof(color, len, h, w) {
  return (sc, L, at) => { const [x, y, z] = at, n = L.id + 'F', HF = [[n, 1]];
    sc.rc([x, y + h * .2, z - len * .1], [x, y - h * .35, z + len * .12], w * .42, w * .44, { part: 'leg', w: HF, k: sc.cell * 2, flip: true, col: (t, up, side, p, nn) => L.colFn(1, up, side, p) });
    for (const k of [-1, 1]) {
      const ox = k * w * .23;
      sc.rc([x + ox, y - h * .3, z + len * .05], [x + ox * 1.15, y - h * .92, z + len * .5], w * .36, w * .16, { part: 'hoof', w: HF, k: sc.cell * .8, aux: HOOF, col: (t, up) => mix3(color, mix3(color, [.25, .22, .2], .4), smooth(t * 1.4 - .3) * (up > 0 ? 1 : .3)) });
      sc.el([x + ox * 1.6, y + h * .25, z - len * .42], [w * .14, w * .12, w * .22], { part: 'hoof', w: HF, k: sc.cell * 1.2, rot: [.6, 0, 0], aux: HOOF, col: () => color });
    }
  };
}
export function deer() { // red brocket deer (Mazama americana): ~1.1 m long, ~0.65 m at the shoulder, rump higher than the withers
  const fur = col(0x9c4b22), fur2 = col(0xb4622e), back = col(0x5e2c14), pale = col(0xeee6d8), dark = col(0x1e1410), face = col(0x7a4a2c), grey = col(0x6e5a4a), leg = col(0x3a2216);
  const FURD = FUR(1, 130);
  return buildQuadS({
    cell: .0072, aoScale: .03,
    bodyPivot: [0, .56, 0], neckPivot: [0, .6, .22], headPivot: [0, .8, .4], jawPivot: [0, .78, .44],
    fur: FURD,
    sculpt: sc => {
      const B = [['body', 1]];
      // torso: rump -> chest (deep narrow chest, round haunches, slightly arched loin)
      sc.chain([[0, .615, -.405, .028, 1, 1], [0, .6, -.34, .075, 1.15, 1.05], [0, .59, -.24, .095, 1.27, 1.02], [0, .575, -.11, .1, 1.3, .96], [0, .556, .02, .105, 1.32, .94], [0, .55, .13, .1, 1.32, .86], [0, .565, .22, .074, 1.3, .84]],
        { part: 'body', w: B, k: .03, flip: true, n: 3 });
      sc.el([0, .64, .16], [.032, .035, .1], { part: 'body', w: B, k: .05, rot: [.25, 0, 0] });                  // withers
      for (const s of [1, -1]) {
        sc.el([.055 * s, .6, -.27], [.045, .085, .085], { part: 'body', w: [['body', .5], [s > 0 ? 'HLU' : 'HRU', .5]], k: .035 }); // haunch
        sc.el([.058 * s, .57, .19], [.026, .085, .055], { part: 'body', w: [['body', .6], [s > 0 ? 'FLU' : 'FRU', .4]], k: .03, rot: [-.3, 0, 0] }); // shoulder blade
      }
      // neck (deep, laterally flat) into the head
      sc.chain([[0, .585, .2, .068, 1.25, .78], [0, .65, .28, .055, 1.25, .76], [0, .74, .35, .046, 1.15, .8], [0, .8, .385, .04, 1.05, .85]],
        { part: 'neck', k: .03, w: t => t < .3 ? wBlend('body', 'neck', t, 0, .3) : wBlend('neck', 'head', t, .72, 1), flip: true });
      // head: skull, tapering muzzle, jaw, nose pad, nostrils, eye sockets, brow
      const H = [['head', 1]];
      sc.el([0, .822, .412], [.039, .043, .05], { part: 'head', w: H, k: .02 });
      sc.rc([0, .818, .44], [0, .773, .553], .031, .0148, { part: 'muzzle', w: H, k: .022, sx: .8, sy: 1.12 });
      sc.rc([0, .79, .425], [0, .757, .535], .024, .0115, { part: 'jaw', w: H, k: .018, sx: .85 });
      sc.el([0, .772, .5605], [.0128, .0118, .0115], { part: 'nose', w: H, k: .007, aux: [.2, .1, 30500, .35], col: () => dark });
      for (const s of [1, -1]) {
        sc.el([.0075 * s, .773, .571], [.003, .0048, .0035], { sub: true, k: .0025, rot: [0, 0, -.5 * s] });
        sc.el([.034 * s, .826, .45], [.0135, .0135, .0135], { sub: true, k: .006 });
        sc.el([.03 * s, .842, .445], [.012, .007, .014], { part: 'head', w: H, k: .008 });               // brow over the eye
        sc.el([.03 * s, .815, .462], [.004, .009, .009], { sub: true, k: .004, rot: [.6, 0, 0] });      // preorbital gland pit
      }
      // tail: short, flat, white below
      sc.chain([[0, .625, -.38, .02, .65, 1.1], [0, .6, -.43, .022, .6, 1.15], [0, .565, -.46, .01, .6, 1]], { part: 'tail', w: [['t0', 1]], k: .02, flip: false });
    },
    jointBump: (sc, L, i, at) => { const n = L.id + ['M', 'L', 'F'][i];
      if (i === 1) sc.el([at[0], at[1] + .004, at[2] + (L.front ? .0 : -.012)], [.014, .018, .019], { part: 'leg', w: [[n, 1]], k: .01, col: (t, up, side, p) => L.colFn(.66, up, side, p) }); // knee / hock
      if (i === 2) sc.el([at[0], at[1] + .01, at[2] - .004], [.012, .016, .014], { part: 'leg', w: [[n, .6], [L.id + 'L', .4]], k: .008, col: (t, up, side, p) => L.colFn(1, up, side, p) }); }, // fetlock
    eye: { c: [.0318, .826, .451], r: .0115, dir: [.86, .12, .5], iris: 0x2a160c, pupil: 0x050302, irisR: .9, pupilR: .55, pupilShape: 'hbar', lid: 0x5a3a26, lidRim: 0x120c08, open: .55 },
    ears: { at: [.026, .852, .398], len: .11, w: .03, cup: .014, out: .95, back: .55, round: .98, pow: 1.05, taper: .3, face: .75 },
    tail: { bones: 1, pivots: [[0, .62, -.37]] },
    legs: [
      { id: 'FL', hip: [.06, .5, .2], lens: [.13, .2, .16], rads: [.04, .024, .0135, .011], sx: [.75, .8, .85], sy: [1.4, 1.3, 1.15], top: .08, k0: .04, front: true },
      { id: 'FR', hip: [-.06, .5, .2], lens: [.13, .2, .16], rads: [.04, .024, .0135, .011], sx: [.75, .8, .85], sy: [1.4, 1.3, 1.15], top: .08, k0: .04, front: true },
      { id: 'HL', hip: [.065, .58, -.27], lens: [.2, .23, .2], rads: [.07, .036, .0135, .011], sx: [.62, .65, .85], sy: [1.45, 1.35, 1.25], top: .02, k0: .05, front: false },
      { id: 'HR', hip: [-.065, .58, -.27], lens: [.2, .23, .2], rads: [.07, .036, .0135, .011], sx: [.62, .65, .85], sy: [1.45, 1.35, 1.25], top: .02, k0: .05, front: false }],
    foot: sHoof(col(0x16120f), .05, .036, .028),
    col: (part, t, up, side, p = [0, 0, 0], L) => {
      const n = (fbm2(p[2] * 14 + 3, p[1] * 14 + p[0] * 9) - .5) * .35, n2 = vnoise(p[2] * 60, p[1] * 60 + p[0] * 40) * .12;
      const coat = mix3(mix3(fur, fur2, smooth(-up * 1.5 + .2) * .5 + n), back, smooth((up - .45) * 1.8) * .8);
      if (part === 'body') { if (up < -.62) return mix3(coat, pale, smooth((-up - .62) * 4) * .85); if (t < .05) return mix3(coat, pale, .6); return mix3(coat, back, n2); }
      if (part === 'neck') return up < -.5 ? mix3(coat, mix3(pale, grey, .5), smooth((-up - .5) * 2.5) * .7) : mix3(mix3(coat, grey, t * .55), back, smooth(up - .2) * .4);
      if (part === 'head') return up > .55 ? mix3(face, dark, .25 + n) : mix3(face, grey, .35 + n);
      if (part === 'muzzle') { if (t > .86) return mix3(face, dark, smooth((t - .86) * 9)); return up > .3 ? mix3(face, dark, .3) : mix3(grey, face, .5 + n); }
      if (part === 'jaw') return t > .8 ? pale : up < -.3 ? mix3(pale, grey, .3) : mix3(grey, face, .4);
      if (part === 'ear') return up > 0 ? mix3(mix3(pale, fur, .35 + t * .25), dark, Math.abs(side - .5) > .42 || t > .94 ? .7 : 0) : mix3(mix3(face, fur, .4), back, .25 + t * .35);
      if (part === 'tail') return up < -.05 ? pale : mix3(fur, back, .5);
      if (part === 'leg') return t < .3 ? (L && !L.front && side * Math.sign(L.hip[0]) < -.3 ? mix3(coat, pale, .3) : coat) : mix3(mix3(fur, back, .6), leg, smooth((t - .3) * 3) * .9);
      return fur;
    },
    aux: (part) => part === 'nose' ? [.2, .1, 30500, .35] : part === 'muzzle' ? FUR(.7, 220) : FURD,
    meta: { kind: 'deer', len: 1.05, hipH: .56, footH: .033 },
  });
}
export function peccary() { // collared peccary (Pecari tajacu): 0.9 m, 0.45 m at the shoulder; big wedge head, deep narrow body,
  // bristly dorsal mane, short thin legs, grizzled grey-black coat with a pale collar from the withers to the throat
  const g1 = col(0x6a6056), g2 = col(0x1c1a18), g3 = col(0x3a3430), pale = col(0xcfc4a0), disc = col(0x3c2e2c), dark = col(0x141210);
  const FURP = FUR(1.5, 95), BR = [.85, .55, 70];
  const collar = p => { const line = .095 + (.46 - p[1]) * .62 + (vnoise(p[1] * 60, p[0] * 40) - .5) * .02; return Math.exp(-((p[2] - line) ** 2) / .0011); };
  return buildQuadS({
    cell: .0068, aoScale: .028,
    bodyPivot: [0, .37, 0], neckPivot: [0, .38, .18], headPivot: [0, .37, .27], jawPivot: [0, .33, .33],
    fur: FURP,
    sculpt: sc => {
      const B = [['body', 1]];
      sc.chain([[0, .35, -.385, .03, 1, 1], [0, .35, -.33, .072, 1.2, .95], [0, .355, -.21, .095, 1.25, .88], [0, .36, -.06, .104, 1.2, .84], [0, .362, .07, .108, 1.17, .82], [0, .355, .17, .092, 1.12, .86]],
        { part: 'body', w: B, k: .03, flip: true });
      // bristly mane along the spine (higher over the shoulders)
      sc.el([0, .455, .06], [.022, .04, .17], { part: 'mane', w: B, k: .04, rot: [.08, 0, 0], aux: BR });
      sc.el([0, .43, -.14], [.018, .026, .12], { part: 'mane', w: B, k: .035, rot: [-.12, 0, 0], aux: BR });
      for (const s of [1, -1]) sc.el([.055 * s, .33, -.26], [.04, .07, .07], { part: 'body', w: [['body', .5], [s > 0 ? 'HLU' : 'HRU', .5]], k: .03 });
      // short thick neck
      sc.chain([[0, .355, .15, .088, 1.12, .9], [0, .36, .22, .078, 1.1, .88], [0, .365, .27, .068, 1.05, .9]], { part: 'neck', k: .03, w: t => t < .4 ? wBlend('body', 'neck', t, 0, .4) : wBlend('neck', 'head', t, .6, 1), flip: true });
      // head: wedge tapering to a flat round snout disc
      const H = [['head', 1]];
      sc.el([0, .385, .3], [.056, .06, .07], { part: 'head', w: H, k: .025 });
      sc.rc([0, .37, .33], [0, .322, .515], .05, .027, { part: 'snout', w: H, k: .025, sx: .82, sy: 1.0 });
      sc.rc([0, .335, .32], [0, .3, .46], .04, .018, { part: 'jaw', w: [['jaw', 1]], k: .02, sx: .9 });
      sc.el([0, .322, .528], [.028, .025, .011], { part: 'disc', w: H, k: .006, aux: [.35, .15, 30500, .3], col: () => disc });
      for (const s of [1, -1]) {
        sc.el([.04 * s, .355, .345], [.028, .04, .05], { part: 'head', w: H, k: .02 });           // cheek
        sc.el([.009 * s, .323, .538], [.0045, .006, .005], { sub: true, k: .003 });            // nostrils
        sc.el([.044 * s, .392, .372], [.0095, .0095, .0095], { sub: true, k: .004 });         // eye socket
        sc.el([.036 * s, .402, .37], [.012, .006, .014], { part: 'head', w: H, k: .007 });    // brow
      }
      sc.chain([[0, .372, -.37, .012, .8, 1], [0, .35, -.395, .008, .8, 1]], { part: 'tail', w: [['t0', 1]], k: .012 });
    },
    jointBump: (sc, L, i, at) => { const n = L.id + ['M', 'L', 'F'][i];
      if (i === 1) sc.el([at[0], at[1] + .003, at[2] + (L.front ? 0 : -.008)], [.013, .015, .016], { part: 'leg', w: [[n, 1]], k: .008, col: (t, up, side, p) => L.colFn(.66, up, side, p) }); },
    eye: { c: [.044, .392, .373], r: .0078, dir: [.88, .18, .44], iris: 0x2a1a10, pupil: 0x050302, irisR: .85, pupilR: .5, lid: 0x2a2624, lidRim: 0x0c0a08, open: .5 },
    ears: { at: [.036, .43, .3], len: .055, w: .026, cup: .01, out: .75, back: .6, round: 1.1, pow: .6, taper: .1 },
    tail: { bones: 1, pivots: [[0, .37, -.36]] },
    legs: [
      { id: 'FL', hip: [.055, .3, .17], lens: [.12, .12, .07], rads: [.042, .022, .0125, .011], sx: [.72, .8, .9], sy: [1.3, 1.2, 1.1], top: .06, k0: .035, front: true },
      { id: 'FR', hip: [-.055, .3, .17], lens: [.12, .12, .07], rads: [.042, .022, .0125, .011], sx: [.72, .8, .9], sy: [1.3, 1.2, 1.1], top: .06, k0: .035, front: true },
      { id: 'HL', hip: [.058, .33, -.25], lens: [.14, .13, .08], rads: [.056, .026, .013, .011], sx: [.65, .75, .9], sy: [1.4, 1.3, 1.15], top: .03, k0: .04, front: false },
      { id: 'HR', hip: [-.058, .33, -.25], lens: [.14, .13, .08], rads: [.056, .026, .013, .011], sx: [.65, .75, .9], sy: [1.4, 1.3, 1.15], top: .03, k0: .04, front: false }],
    foot: sHoof(col(0x1a1614), .04, .028, .024),
    col: (part, t, up, side, p = [0, 0, 0], L) => {
      const gz = smooth(fbm2(p[0] * 160 + p[1] * 90, p[2] * 160 + p[1] * 40) * 1.8 - .4) * .8 + (fbm2(p[2] * 20, p[1] * 20) - .5) * .3, hf = hash(Math.floor(p[0] * 400), Math.floor(p[1] * 400), Math.floor(p[2] * 400));
      const griz = mix3(mix3(g1, g2, gz), g3, hf * .35);
      if (part === 'mane') return mix3(g2, g3, hf * .4);
      if (part === 'body' || part === 'neck') { let c = up > .55 ? mix3(griz, g2, smooth((up - .55) * 3) * .7) : griz; if (up < -.5) c = mix3(c, g3, .4); return mix3(c, mix3(pale, griz, .25), collar(p) * smooth((up + .85) * 3) * .85); }
      if (part === 'head' || part === 'jaw') return mix3(griz, g2, up > .5 ? .2 : .45);
      if (part === 'snout') return t > .85 ? mix3(griz, disc, smooth((t - .85) * 7)) : mix3(griz, g2, .5);
      if (part === 'ear') return up > 0 ? mix3(g3, g1, .3) : g2;
      if (part === 'leg') return t < .3 ? mix3(griz, g2, .4) : mix3(g2, dark, smooth((t - .3) * 3));
      return griz;
    },
    aux: (part) => part === 'disc' ? [.35, .15, 30500, .3] : part === 'mane' ? BR : part === 'snout' ? FUR(.9, 160) : FURP,
    earAux: FUR(.8, 300),
    meta: { kind: 'peccary', len: .9, hipH: .37, footH: .024 },
  });
}
// soft paw / hand into a sculpt: sole pad + n digits with dark nails (o.fingers = long primate fingers)
function sPaw(color, len, w, toes = 4, o = {}) {
  return (sc, L, at) => { const [x, y, z] = at, n = L.id + 'F', HF = [[n, 1]], nail = col(o.nail ?? 0x1a1410), c = o.toeC ? col(o.toeC) : color, fl = o.fingers ? 1.5 : 1;
    sc.rc([x, y + w * .1, z - len * .3], [x, y - w * .2, z + len * .25], w * .42, w * .38, { part: 'leg', w: HF, k: sc.cell * 2, sx: 1.25, sy: .6, flip: true, col: () => color });
    for (let i = 0; i < toes; i++) { const a = (i / (toes - 1) - .5) * (o.spread ?? .9), r = w * (o.toeR ?? .15);
      const p0 = [x + Math.sin(a) * w * .35, y - w * .18, z + len * .22], p1 = [x + Math.sin(a) * w * .75, y - w * .32, z + len * .22 + Math.cos(a) * len * .5 * fl];
      sc.rc(p0, p1, r, r * .8, { part: 'toe', w: HF, k: sc.cell * .9, col: () => c });
      sc.el([p1[0], p1[1] + r * .2, p1[2] + r * .7], [r * .55, r * .45, r * .9], { part: 'nail', w: HF, k: sc.cell * .5, aux: KERATIN, col: () => nail }); }
    if (o.thumb) { const p0 = [x + w * .3 * Math.sign(x), y - w * .1, z - len * .05], p1 = [x + w * .7 * Math.sign(x), y - w * .3, z + len * .2]; sc.rc(p0, p1, w * .16, w * .13, { part: 'toe', w: HF, k: sc.cell, col: () => c }); }
  };
}
export function tapir() { // Baird's tapir (Tapirus bairdii): 2 m long, 1 m at the shoulder, ~250 kg; rounded rump higher than the
  // withers, heavy body, short stout legs, high crested head sloping into a short mobile proboscis, pale cheeks, white-rimmed ears
  const c1 = col(0x3a302c), c2 = col(0x221c1a), c3 = col(0x4a3c34), pale = col(0x9a8a78), rim = col(0xe4e0d4), skin = col(0x2a2220);
  const FT = FUR(.55, 55);
  return buildQuadS({
    cell: .014, aoScale: .06,
    bodyPivot: [0, .78, 0], neckPivot: [0, .85, .55], headPivot: [0, .84, .74], jawPivot: [0, .74, .8],
    fur: FT,
    sculpt: sc => {
      const B = [['body', 1]];
      sc.chain([[0, .86, -.88, .06, 1, 1], [0, .83, -.78, .2, 1.1, 1], [0, .8, -.56, .26, 1.08, .96], [0, .78, -.26, .27, 1.06, .92], [0, .76, .05, .27, 1.05, .9], [0, .76, .3, .245, 1.06, .88], [0, .79, .48, .19, 1.08, .86]],
        { part: 'body', w: B, k: .06, flip: true });
      for (const s of [1, -1]) {
        sc.el([.12 * s, .8, -.56], [.1, .2, .18], { part: 'body', w: [['body', .5], [s > 0 ? 'HLU' : 'HRU', .5]], k: .06 });
        sc.el([.13 * s, .78, .36], [.07, .17, .13], { part: 'body', w: [['body', .6], [s > 0 ? 'FLU' : 'FRU', .4]], k: .05, rot: [-.25, 0, 0] });
      }
      sc.chain([[0, .78, .45, .18, 1.08, .86], [0, .82, .6, .15, 1.1, .8], [0, .84, .72, .12, 1.1, .82]], { part: 'neck', k: .05, w: t => t < .35 ? wBlend('body', 'neck', t, 0, .35) : wBlend('neck', 'head', t, .65, 1), flip: true });
      const H = [['head', 1]];
      sc.el([0, .87, .8], [.085, .11, .14], { part: 'head', w: H, k: .04, rot: [.35, 0, 0] });
      sc.el([0, .95, .76], [.025, .06, .12], { part: 'head', w: H, k: .04, rot: [.5, 0, 0] });         // crest
      sc.rc([0, .82, .88], [0, .7, 1.1], .075, .046, { part: 'muzzle', w: H, k: .045, sx: .78, sy: 1.05 });
      sc.rc([0, .7, 1.09], [0, .61, 1.21], .042, .032, { part: 'trunk', w: H, k: .025, sx: .9 });
      sc.el([0, .605, 1.225], [.034, .028, .02], { part: 'trunk', w: H, k: .015, rot: [.6, 0, 0], aux: [.35, .2, 30400, .25] });
      sc.rc([0, .76, .82], [0, .66, 1.02], .06, .028, { part: 'jaw', w: [['jaw', 1]], k: .035, sx: .85 });
      for (const s of [1, -1]) {
        sc.el([.06 * s, .78, .85], [.045, .07, .08], { part: 'cheek', w: H, k: .04 });
        sc.el([.012 * s, .6, 1.24], [.006, .008, .006], { sub: true, k: .004 });
        sc.el([.066 * s, .855, .925], [.012, .011, .012], { sub: true, k: .006 });
      }
      sc.chain([[0, .86, -.86, .028, 1, 1], [0, .8, -.9, .016, 1, 1]], { part: 'tail', w: [['t0', 1]], k: .02 });
    },
    jointBump: (sc, L, i, at) => { const n = L.id + ['M', 'L', 'F'][i]; if (i === 1) sc.el([at[0], at[1], at[2] + (L.front ? .005 : -.02)], [.045, .05, .05], { part: 'leg', w: [[n, 1]], k: .02, col: (t, up, side, p) => L.colFn(.66, up, side, p) }); },
    eye: { c: [.066, .856, .926], r: .0105, dir: [.85, .15, .5], iris: 0x24160e, pupil: 0x050302, irisR: .85, pupilR: .45, lid: 0x2a221e, lidRim: 0x0c0a08, open: .45 },
    ears: { at: [.065, .955, .74], len: .11, w: .05, cup: .02, out: .6, back: .5, round: 1.1, pow: .55, taper: .1, face: .9 },
    tail: { bones: 1, pivots: [[0, .84, -.84]] },
    legs: [
      { id: 'FL', hip: [.14, .7, .38], lens: [.22, .24, .14], rads: [.1, .065, .05, .045], sx: [.75, .85, .95], sy: [1.2, 1.1, 1.05], top: .12, k0: .07, front: true },
      { id: 'FR', hip: [-.14, .7, .38], lens: [.22, .24, .14], rads: [.1, .065, .05, .045], sx: [.75, .85, .95], sy: [1.2, 1.1, 1.05], top: .12, k0: .07, front: true },
      { id: 'HL', hip: [.14, .74, -.55], lens: [.26, .26, .14], rads: [.13, .07, .05, .045], sx: [.7, .8, .95], sy: [1.3, 1.2, 1.05], top: .06, k0: .08, front: false },
      { id: 'HR', hip: [-.14, .74, -.55], lens: [.26, .26, .14], rads: [.13, .07, .05, .045], sx: [.7, .8, .95], sy: [1.3, 1.2, 1.05], top: .06, k0: .08, front: false }],
    foot: (sc, L, at) => { const [x, y, z] = at, HF = [[L.id + 'F', 1]];
      sc.rc([x, y + .02, z - .02], [x, y - .02, z + .02], .05, .052, { part: 'leg', w: HF, k: .02, sx: 1.1, col: () => c2 });
      for (const k of (L.front ? [-1, -.35, .35, 1] : [-1, 0, 1])) { const ox = k * .032;
        sc.rc([x + ox, y - .015, z + .03], [x + ox * 1.15, y - .04, z + .065], .021, .017, { part: 'hoof', w: HF, k: .006, aux: HOOF, col: () => col(0x1a1614) }); } },
    col: (part, t, up, side, p = [0, 0, 0], L) => {
      const n = (fbm2(p[0] * 8 + p[1] * 6, p[2] * 8) - .5) * .5, n2 = vnoise(p[2] * 40, p[1] * 40 + p[0] * 30);
      const coat = mix3(mix3(c1, c3, n + .2), c2, smooth(-up * 1.2) * .5 + n2 * .15);
      if (part === 'head' || part === 'neck') return up < -.25 ? mix3(coat, pale, smooth((-up - .25) * 3) * (part === 'neck' ? .5 : .8)) : coat;
      if (part === 'cheek' || part === 'jaw') return up < .3 ? mix3(pale, coat, .2 + n * .5) : coat;
      if (part === 'muzzle') return mix3(coat, c2, t * .5);
      if (part === 'trunk') return mix3(c2, skin, t);
      if (part === 'ear') return up > 0 ? (side < .1 || side > .9 || t > .9 ? rim : mix3(c2, pale, .2)) : (t > .88 || side < .08 || side > .92 ? rim : c2);
      if (part === 'leg') return mix3(coat, c2, smooth(t * 2));
      return coat;
    },
    aux: part => part === 'trunk' ? SKIN(.5, 200) : FT, earAux: FUR(.6, 160),
    meta: { kind: 'tapir', len: 2.0, hipH: .78, footH: .03 },
  });
}
export function capuchin() { // white-faced capuchin (Cebus imitator): 0.42 m body + 0.45 m tail; walks on all fours on the ground
  // black body, legs and tail; cream shoulders, chest, upper arms, throat and face-ring; bare pinkish face; black skull cap
  const blk = col(0x15110d), blk2 = col(0x2c221a), cream = col(0xf4dcc4), cream2 = col(0xd2ad90), skin = col(0xcf9a84), skin2 = col(0x8a5a4a), sole = col(0x2a1e1a);
  const FM = FUR(1.25, 170);
  return buildQuadS({
    cell: .0042, aoScale: .016,
    bodyPivot: [0, .26, 0], neckPivot: [0, .3, .14], headPivot: [0, .33, .19],
    fur: FM,
    sculpt: sc => {
      const B = [['body', 1]];
      sc.chain([[0, .27, -.185, .03, 1, 1], [0, .267, -.15, .046, 1.1, 1.1], [0, .27, -.07, .046, 1.08, .95], [0, .277, .02, .055, 1.12, .95], [0, .287, .1, .056, 1.08, 1.06], [0, .3, .15, .042, 1, 1.05]],
        { part: 'body', w: B, k: .02, flip: true });
      for (const s of [1, -1]) sc.el([.045 * s, .285, .125], [.025, .035, .035], { part: 'shoulder', w: [['body', .5], [s > 0 ? 'FLU' : 'FRU', .5]], k: .02 });
      sc.chain([[0, .3, .14, .034, 1, 1.05], [0, .318, .178, .03, 1, 1], [0, .33, .2, .028, 1, 1]], { part: 'neck', k: .02, w: t => t < .4 ? wBlend('body', 'neck', t, 0, .4) : wBlend('neck', 'head', t, .6, 1), flip: true });
      const H = [['head', 1]];
      sc.el([0, .352, .212], [.034, .035, .038], { part: 'cranium', w: H, k: .012 });
      sc.el([0, .332, .242], [.021, .021, .016], { part: 'face', w: H, k: .012 });
      sc.el([0, .326, .252], [.013, .011, .01], { part: 'face', w: H, k: .008 });                    // muzzle
      sc.el([0, .3555, .246], [.022, .0055, .008], { part: 'face', w: H, k: .006 });                // brow ridge
      sc.el([0, .316, .246], [.0095, .004, .007], { part: 'face', w: H, k: .005 });                 // chin
      for (const s of [1, -1]) {
        sc.el([.027 * s, .334, .228], [.014, .022, .017], { part: 'cheekfur', w: H, k: .012 });
        sc.el([.0126 * s, .3478, .2515], [.0058, .0056, .0058], { sub: true, k: .0025 });
        sc.el([.0032 * s, .3285, .2615], [.0016, .0012, .002], { sub: true, k: .0015 });
      }
      sc.el([0, .3205, .2545], [.007, .0012, .004], { sub: true, k: .0015 });                          // mouth line
      sc.chain([[0, .272, -.175, .02], [0, .275, -.27, .019], [0, .268, -.38, .016], [0, .25, -.5, .013], [0, .235, -.6, .009], [0, .232, -.635, .006]],
        { part: 'tail', k: .012, w: t => { const f = clamp(t * 5 - .3, 0, 4.999), i = Math.floor(f), k = f - i; return i < 4 ? [['t' + i, 1 - smooth(k)], ['t' + (i + 1), smooth(k)]] : [['t4', 1]]; } });
    },
    jointBump: (sc, L, i, at) => { if (i === 0 && L.front) sc.el([at[0], at[1], at[2] - .008], [.012, .014, .014], { part: 'leg', w: [[L.id + 'M', .6], [L.id + 'U', .4]], k: .006, col: (t, up, side, p) => L.colFn(.33, up, side, p) }); },
    eye: { c: [.0126, .3478, .2505], r: .0049, dir: [.28, .02, 1], iris: 0x5a3416, pupil: 0x060403, sclera: 0x3a2418, irisR: .9, pupilR: .45, lid: 0xc99280, lidRim: 0x6a4038, open: .58 },
    ears: { at: [.035, .345, .205], len: .018, w: .016, cup: .006, out: 1.6, back: .3, round: 1.2, pow: .5, taper: 0, face: 1.2 },
    tail: { bones: 5, pivots: [[0, .27, -.18], [0, .27, -.27], [0, .26, -.36], [0, .25, -.45], [0, .24, -.54]] },
    legs: [
      { id: 'FL', hip: [.055, .28, .13], lens: [.115, .115, .04], rads: [.024, .019, .015, .012], sx: [1, 1, 1.1], sy: [1.1, 1.05, 1], top: .015, k0: .016, front: true },
      { id: 'FR', hip: [-.055, .28, .13], lens: [.115, .115, .04], rads: [.024, .019, .015, .012], sx: [1, 1, 1.1], sy: [1.1, 1.05, 1], top: .015, k0: .016, front: true },
      { id: 'HL', hip: [.045, .25, -.15], lens: [.12, .12, .045], rads: [.033, .021, .014, .012], sx: [.85, .9, 1.1], sy: [1.25, 1.15, 1], top: .02, k0: .02, front: false },
      { id: 'HR', hip: [-.045, .25, -.15], lens: [.12, .12, .045], rads: [.033, .021, .014, .012], sx: [.85, .9, 1.1], sy: [1.25, 1.15, 1], top: .02, k0: .02, front: false }],
    foot: (sc, L, at) => sPaw(sole, L.front ? .05 : .065, .03, 5, { fingers: true, toeC: 0x221a16, thumb: true, nail: 0x2a2220, toeR: .14, spread: .8 })(sc, L, at),
    col: (part, t, up, side, p = [0, 0, 0], L, nn) => {
      const n = (fbm2(p[2] * 40, p[1] * 40 + p[0] * 30) - .5) * .4;
      const black = mix3(blk, blk2, smooth(n + .3 + (up > 0 ? .15 : 0)));
      if (part === 'cranium') { const cap = p[1] > .357 + (p[2] - .21) * .25 - (Math.abs(p[0]) < .012 ? .006 * smooth((p[2] - .2) * 80) : 0); return cap ? black : mix3(cream, cream2, n * .5 + (up < -.4 ? .4 : 0)); }
      if (part === 'face') return mix3(mix3(skin, skin2, smooth(n + .2) * .4), cream, nn && nn.y > .6 ? .35 : 0);
      if (part === 'cheekfur') return mix3(cream, cream2, n * .5 + .1);
      if (part === 'neck') return up < -.2 || t > .5 ? mix3(cream, cream2, n * .5 + .15) : black;
      if (part === 'shoulder') return mix3(cream, cream2, n * .5 + .1);
      if (part === 'body') { const cr = smooth((p[2] - .07) / .05); return mix3(black, mix3(cream, cream2, .15 + n * .5), up > .4 ? cr * smooth((.14 - p[2]) * 1e9) * 0 + cr * .25 : cr); }
      if (part === 'leg') return L && L.front ? (t < .42 ? mix3(cream, cream2, n * .5 + t * .4) : mix3(cream2, black, smooth((t - .42) / .1))) : black;
      if (part === 'toe' || part === 'nail') return sole;
      if (part === 'ear') return mix3(skin, skin2, .45);
      return black;
    },
    aux: part => part === 'face' ? SKIN(.5, 420) : part === 'toe' ? SKIN(.6, 500) : FM, earAux: SKIN(.55, 500),
    meta: { kind: 'monkey', len: .42, hipH: .26, footH: .012 },
  });
}
export function squirrel() { // red-tailed squirrel (Sciurus granatensis): 0.2 m body + 0.2 m very bushy tail; big haunches and
  // hind feet, short arms, rounded head with a short snout, big dark eye with a pale ring, small rounded ears
  const r1 = col(0x8c4a22), r2 = col(0x5a3018), r3 = col(0xa86030), belly = col(0xd8a060), tailC = col(0xb0501c), tail2 = col(0x6a2a10), dark = col(0x24140c);
  const FS = FUR(1.2, 320);
  return buildQuadS({
    cell: .0024, aoScale: .007,
    bodyPivot: [0, .07, 0], neckPivot: [0, .08, .05], headPivot: [0, .09, .08],
    fur: FS,
    // soft, slightly irregular tail silhouette (long hair)
    disp: (x, y, z) => z < -.075 ? -(vnoise(x * 60 + y * 40, z * 60 + y * 20) - .5) * .0022 * smooth((-.075 - z) * 50) : 0, dispAmp: .0012,
    sculpt: sc => {
      const B = [['body', 1]];
      sc.chain([[0, .07, -.086, .014], [0, .07, -.068, .029, 1.05, 1.1], [0, .074, -.035, .03, 1.08, 1.02], [0, .078, .003, .027, 1.1, .97], [0, .082, .038, .023, 1.05, .95]], { part: 'body', w: B, k: .011, flip: true });
      for (const s of [1, -1]) sc.el([.016 * s, .066, -.062], [.014, .022, .026], { part: 'body', w: [['body', .5], [s > 0 ? 'HLU' : 'HRU', .5]], k: .01 });
      sc.chain([[0, .08, .035, .02], [0, .086, .06, .017], [0, .092, .078, .016]], { part: 'neck', k: .01, w: t => t < .4 ? wBlend('body', 'neck', t, 0, .4) : wBlend('neck', 'head', t, .6, 1), flip: true });
      const H = [['head', 1]];
      sc.el([0, .099, .086], [.0195, .0195, .022], { part: 'head', w: H, k: .008 });
      sc.rc([0, .095, .098], [0, .089, .121], .012, .0065, { part: 'snout', w: H, k: .007, sx: .95 });
      sc.el([0, .0895, .1235], [.0045, .0036, .003], { part: 'nose', w: H, k: .002, aux: [.25, .1, 30600, .4] });
      for (const s of [1, -1]) {
        sc.el([.0125 * s, .1015, .098], [.005, .005, .005], { sub: true, k: .002 });
        sc.el([.011 * s, .092, .103], [.007, .008, .009], { part: 'cheek', w: H, k: .005 });
      }
      sc.chain([[0, .072, -.082, .014, 1, 1], [0, .085, -.122, .025, .8, 1.25], [0, .12, -.152, .032, .75, 1.3], [0, .17, -.148, .033, .75, 1.3], [0, .213, -.12, .026, .8, 1.25], [0, .233, -.1, .012, .9, 1.1]],
        { part: 'tail', k: .012, w: t => { const f = clamp(t * 4 - .2, 0, 3.999), i = Math.floor(f), k = f - i; return i < 3 ? [['t' + i, 1 - smooth(k)], ['t' + (i + 1), smooth(k)]] : [['t3', 1]]; }, aux: FUR(2.2, 130) });
    },
    eye: { c: [.0125, .1015, .0985], r: .0046, dir: [.9, .15, .35], iris: 0x140c08, pupil: 0x030202, irisR: .95, pupilR: .6, lid: 0xc89a6a, lidRim: 0x2a1a10, open: .52 },
    ears: { at: [.0105, .113, .085], len: .014, w: .0075, cup: .003, out: .45, back: .25, round: 1.05, pow: .6, taper: .1, face: .7 },
    tail: { bones: 4, pivots: [[0, .075, -.085], [0, .09, -.13], [0, .13, -.15], [0, .18, -.14]] },
    legs: [
      { id: 'FL', hip: [.016, .06, .04], lens: [.03, .03, .012], rads: [.009, .0065, .0048, .004], top: .008, k0: .007, front: true },
      { id: 'FR', hip: [-.016, .06, .04], lens: [.03, .03, .012], rads: [.009, .0065, .0048, .004], top: .008, k0: .007, front: true },
      { id: 'HL', hip: [.019, .065, -.06], lens: [.04, .04, .025], rads: [.016, .008, .0055, .0048], sx: [.7, .75, 1], sy: [1.4, 1.3, 1.1], top: .006, k0: .01, front: false },
      { id: 'HR', hip: [-.019, .065, -.06], lens: [.04, .04, .025], rads: [.016, .008, .0055, .0048], sx: [.7, .75, 1], sy: [1.4, 1.3, 1.1], top: .006, k0: .01, front: false }],
    foot: (sc, L, at) => sPaw(dark, L.front ? .012 : .022, .008, L.front ? 4 : 5, { nail: 0x0c0806, toeR: .17, spread: .9 })(sc, L, at),
    col: (part, t, up, side, p = [0, 0, 0]) => {
      const n = (fbm2(p[2] * 150, p[1] * 150 + p[0] * 90) - .5) * .5, ag = hash(Math.floor(p[0] * 2000), Math.floor(p[1] * 2000), Math.floor(p[2] * 2000));
      const coat = mix3(mix3(r1, r3, n + .3), r2, smooth(up) * .45 + ag * .15);
      if (part === 'tail') { const tip = smooth(vnoise(p[1] * 300, p[2] * 300 + p[0] * 200) * 1.6 - .4), rim = Math.abs(side) > .7 ? 1 : 0; return mix3(mix3(tailC, tail2, smooth(n + .3) * .6 + (1 - rim) * .15), col(0xe0a860), tip * (.18 + rim * .25)); }
      if (part === 'head' || part === 'snout' || part === 'cheek') return up < -.35 || part === 'cheek' && up < .1 ? mix3(coat, belly, .6) : mix3(coat, r2, .15);
      if (part === 'nose') return dark;
      if (part === 'body' || part === 'neck') return up < -.45 ? mix3(coat, belly, smooth((-up - .45) * 4) * .85) : coat;
      if (part === 'ear') return up > 0 ? mix3(r3, belly, .3) : r2;
      if (part === 'leg') return t > .6 ? mix3(coat, dark, .6) : coat;
      return dark;
    },
    aux: part => part === 'nose' ? [.25, .1, 30600, .4] : part === 'tail' ? FUR(2.2, 130) : FS, earAux: FUR(.6, 600),
    meta: { kind: 'squirrel', len: .2, hipH: .07, footH: .003 },
  });
}
export function tortoise() { // red-footed tortoise (Chelonoidis carbonarius): 0.32 m high-domed, slightly waisted carapace; dark
  // scutes with yellow-orange areolae and growth rings, grooved seams; dark scaly head and legs with yellow / red scales
  const B = new Builder(), Lz = .165, Wx = .112, Hy = .125, base = .055, cx = 0, cz = 0;
  B.bone('body', null, [0, base, 0]); B.bone('neck', 'body', [0, base + .03, .12]); B.bone('head', 'neck', [0, base + .04, .2]); B.bone('t0', 'body', [0, base + .01, -.15]);
  const legs = [['FL', .085, .09, true], ['FR', -.085, .09, true], ['HL', .075, -.1, false], ['HR', -.075, -.1, false]];
  for (const [id, x, z] of legs) { let y = base + .02; ['U', 'M', 'L', 'F'].forEach((n, i) => { B.bone(id + n, null, [x, y, z]); y -= [.045, .04, .015, 0][i]; }); }
  // scute layout on the dome: vertebral row (5), costal rows (4 a side), marginal ring (11 a side). returns [centre distance, seam metric, ring]
  const scute = (x, y, z) => {
    const d = new THREE.Vector3(x / Wx, (y - base) / Hy, z / Lz); const l = d.length() || 1; d.divideScalar(l);
    const el = Math.asin(clamp(d.y, -1, 1)), zz = d.z;
    if (el > .98 - .12 * Math.abs(zz)) { const n = 5, zt = (zz + .95) / 1.9 * n, idx = clamp(Math.floor(zt), 0, n - 1), dz = (zt - idx - .5) * 2, dx = d.x / .2; return [Math.hypot(dx, dz), Math.max(Math.abs(dz), Math.abs(dx)), 0]; }
    if (el > .3) { const n = 4, zt = (zz + .82) / 1.64 * n, idx = clamp(Math.floor(zt), 0, n - 1), dz = (zt - idx - .5) * 2, de = (el - .64 + .06 * Math.abs(zz)) / .36; return [Math.hypot(dz, de), Math.max(Math.abs(dz), Math.abs(de)), 1]; }
    const n = 11, az = (Math.atan2(d.x, d.z) / (2 * PI) + 1) % 1, at = az * n * 2, idx = Math.floor(at), da = (at - idx - .5) * 2, de = (el - .13) / .17; return [Math.hypot(da, de), Math.max(Math.abs(da), Math.abs(de)), 2];
  };
  const shellD = (x, y, z) => { if (y < base - .005) return 0; const [r, m] = scute(x, y, z); return -smooth((m - .84) / .16) * .0045 + Math.sin(m * PI * 7) * .00045 * (m < .85 ? 1 : 0) + (r < .3 ? .0012 : 0) * smooth((.3 - r) / .1); };
  const SC = new Sculpt({ cell: .0032, aoScale: .016, disp: (x, y, z) => (x * x / (Wx * Wx) + (y - base) ** 2 / (Hy * Hy) + z * z / (Lz * Lz) > .7 ? -shellD(x, y, z) : 0), dispAmp: .005 });
  const shellCol = (t, up, side, p) => { const [x, y, z] = p; if (y < base + .004) return mix3(col(0x6a5a3a), col(0x3a2e1e), vnoise(x * 80, z * 80) * .6);
    const [r, m, ring] = scute(x, y, z); if (m > .9) return col(0x100c08);
    const ar = ring === 2 ? .45 : .46, gr = Math.sin(m * PI * 7) * .5 + .5;
    if (r < ar) return mix3(col(0xd8a43a), col(0xa8702a), smooth(r / ar) * .7 + vnoise(x * 300, z * 300) * .2);
    return mix3(mix3(col(0x2e241a), col(0x18120c), gr * .6), col(0x5a4026), vnoise(x * 120 + y * 90, z * 120) * .3); };
  // carapace: high dome, slightly waisted, flat plastron, flared rear marginals
  SC.el([cx, base, cz], [Wx, Hy, Lz], { part: 'shell', w: [['body', 1]], k: .004, col: shellCol, aux: [.42, .3, 30090, 0] });
  for (const s of [1, -1]) SC.el([s * .03, base + .005, -.1], [.08, .06, .07], { part: 'shell', w: [['body', 1]], k: .03, col: shellCol, aux: [.42, .3, 30090, 0] });
  SC.plane([0, 1, 0], base - .022, { sub: true, k: .01 });
  // neck, head (blunt, scaly, yellow-orange patches), tail
  const skin = col(0x2e261e), skin2 = col(0x4a3c2c), yel = col(0xe0a83a), red = col(0xc43a22);
  const headCol = (t, up, side, p) => { const n = vnoise(p[0] * 260 + 3, p[2] * 260 + p[1] * 200); return up > .1 ? mix3(skin, mix3(yel, red, vnoise(p[0] * 90, p[2] * 90)), smooth((n - .35) * 4)) : mix3(skin2, yel, smooth((n - .55) * 4) * .5); };
  SC.chain([[0, base + .012, .07, .024], [0, base + .028, .15, .021], [0, base + .036, .19, .019]], { part: 'neck', k: .012, w: t => wBlend('neck', 'head', t, .7, 1), aux: SCALE(.6, 380), col: (t, up) => up > 0 ? skin : skin2 });
  SC.el([0, base + .045, .214], [.02, .019, .027], { part: 'head', k: .01, w: [['head', 1]], aux: SCALE(.5, 260), col: headCol });
  SC.rc([0, base + .045, .225], [0, base + .039, .243], .015, .0095, { part: 'head', k: .008, w: [['head', 1]], aux: SCALE(.5, 260), col: headCol, sx: .95 });
  for (const s of [1, -1]) SC.el([.0155 * s, base + .051, .232], [.0055, .0055, .0055], { sub: true, k: .002 });
  SC.el([0, base + .034, .236], [.012, .0015, .008], { sub: true, k: .0015 });                     // mouth line
  SC.chain([[0, base + .005, -.15, .012], [0, base - .008, -.185, .004]], { part: 'tail', k: .006, w: [['t0', 1]], aux: SCALE(.6, 300), col: () => skin });
  // legs: column-like, covered in big scales (orange-red on the forelegs), blunt nailed feet
  for (const [id, x, z, front] of legs) {
    let y = base + .02; const lens = [.045, .04, .015], rads = front ? [.024, .021, .02] : [.026, .022, .021];
    const lc = (t, up, side, p) => { const n = vnoise(p[0] * 330 + p[1] * 200, p[2] * 330); return front && n > .63 ? mix3(red, yel, vnoise(p[1] * 99, p[2] * 99) * .5) : mix3(skin, skin2, n * .5); };
    for (let i = 0; i < 2; i++) { SC.rc([x, y + (i ? 0 : .02), z], [x, y - lens[i], z], rads[i], rads[i + 1], { part: 'leg', k: i ? .006 : .002, w: [[id + ['U', 'M'][i], 1]], aux: SCALE(.6, front ? 170 : 220), col: lc, flip: true }); y -= lens[i]; }
    SC.rc([x, y + .005, z - .005], [x, y - .01, z + .012], .02, .018, { part: 'leg', k: .006, w: [[id + 'F', 1]], sx: 1.15, sy: .8, aux: SCALE(.6, 260), col: lc });
    for (let k = -1; k <= 1; k++) SC.el([x + k * .009, y - .014, z + .026], [.004, .0035, .006], { part: 'nail', k: .003, w: [[id + 'F', 1]], aux: KERATIN, col: () => col(0x3a3020) });
  }
  SC.mesh(B, { col: () => skin, aux: () => SKIN(.6) });
  const lids = eyes(B, { c: [.0155, base + .051, .233], r: .0048, dir: [.85, .15, .5], iris: 0x3a2a10, pupil: 0x050403, sclera: 0x1a120c, irisR: .9, pupilR: .4, lid: 0x3a3024, lidRim: 0x15100a, open: .5, lidAux: SCALE(.6, 500) });
  B.meta = { lids, kind: 'tortoise', len: .34, hipH: base, footH: .012, bodyPivot: [0, base, 0], legs: legs.map(([id, x, z, front]) => ({ id, hip: [x, base + .02, z], lens: [.045, .04, .015], front })) };
  return B;
}
export function boa() { // boa constrictor: 2.4 m
  const B = new Builder(), N = 30, L = 2.4;
  B.meta = { kind: 'boa', len: L, nb: N };
  for (let i = 0; i < N; i++) B.bone('s' + i, null, [0, 0, -i * L / (N - 1)]);
  B.bone('tongue', null, [0, 0, .02]); B.bone('jaw', null, [0, 0, .0]);
  const prof = curve1([[0, .006, .005], [.004, .015, .011], [.012, .024, .017], [.026, .03, .02], [.04, .025, .019], [.052, .022, .019], [.08, .032, .03], [.3, .064, .055], [.55, .066, .056], [.8, .044, .04], [.92, .022, .02], [1, .003, .003]]);
  // Boa imperator: grey-tan with dark brown hourglass saddles edged in cream, dark lateral diamonds, saddles turning brick-red on the tail;
  // head with a dark dorsal stripe and a dark eye stripe
  const base = col(0x9c7c4e), base2 = col(0x7a6240), sadd = col(0x4a2410), sadd2 = col(0x2a1408), rim = col(0xc4a676), belly = col(0xc4b08a),
    red = col(0x8a2a12), tailBase = col(0xc8a46e), headC = col(0xa08458);
  loft(B, { path: [[0, .0, .045], [0, 0, -L]], nu: 220, nv: 16, dome: .003, rad: t => { const r = prof(t); return [r[0], r[1], 0, .6]; },
    color: (t, a, p) => { const up = Math.sin(a), side = Math.cos(a), tl = t * L;
      if (t < .055) { // head
        if (up < -.45) return belly;
        if (up > .55 && t > .006) return mix3(sadd, sadd2, .4);                               // dorsal head stripe
        if (Math.abs(up - .05) < .14 && t > .012) return mix3(sadd, sadd2, .5);               // eye stripe through the eye
        if (up < -.25 && up > -.38) return mix3(headC, sadd2, .5);                            // mouth line
        return mix3(headC, base2, vnoise(t * 300, a * 3) * .5); }
      if (up < -.6) return mix3(belly, sadd2, hash(Math.floor(t * 420) + (side > 0 ? 7 : 0)) > .82 ? .6 : 0); // belly with dark flecks
      const tail = smooth((t - .74) / .14), wob = vnoise(t * 40, a * 2) * .18;
      const u = (tl * 9.5 + wob) % 1, du = Math.abs(u - .5);
      const back = smooth((up - .02) / .35);                                                   // 0 on the flank, 1 on the back
      const si = Math.floor(tl * 9.5 + wob), hw = lerp(.14, .16 + .14 * (1 - up), back) * (1 - .15 * tail) * (.75 + .5 * hash(si * 7.3));
      let c = mix3(mix3(base, base2, vnoise(t * 260, a * 5) * .7), tailBase, tail);
      if (back > .2) { if (du < hw) { c = mix3(sadd, sadd2, .3 + .5 * (du / hw)); if (tail > 0) c = mix3(c, red, tail * (1 - du / hw * .6)); }
                       else if (du < hw + .04) c = mix3(c, rim, .5 * back); }
      else { const u2 = (tl * 9.5 + .5 + wob) % 1, dd = Math.abs(u2 - .5) * 2 + Math.abs(up + .2) * 2.4;  // lateral diamonds
             if (dd < .5) c = dd < .22 ? mix3(c, sadd, .35) : mix3(sadd, sadd2, .4); }
      return c; },
    aux: t => t < .05 ? SCALE(.62, 70) : SCALE(.68, 150), w: (t) => { const g = clamp((t * (L + .045) - .045) / (L / (N - 1)), 0, N - 1); const i = Math.min(N - 2, Math.floor(g)), k = g - i; return [['s' + i, 1 - k], ['s' + (i + 1), k]]; } });
  for (const s of [1, -1]) blob(B, [.0205 * s, .007, .012], [.0045, .0045, .0045], { nu: 6, nv: 8, color: () => col(0x2a1a10), aux: EYE, w: [['s0', 1]] });
  for (const s of [1, -1]) limb(B, [[0, -.004, .04], [.004 * s, -.004, .065], [.008 * s, -.004, .075]], .0018, .0006, col(0x1a1010), [['tongue', 1]], { nu: 5, nv: 4, aux: SKIN(.3) });
  return B;
}

// heliconia ("lobster claw") flowering plants for the hummingbirds: static merged mesh, returns {mesh, flowers:[Vector3]}
export function heliconias(world, spots, mat) {
  const B = new Builder(); B.bone('root', null, [0, 0, 0]); const flowers = [];
  const R = (a) => hash(a * 7.13, a * 1.7);
  spots.forEach(([x, z], si) => {
    const y0 = world.height(x, z);
    for (let k = 0; k < 4; k++) { // paddle leaves
      const a = R(si * 10 + k) * 6.28, h = 1.1 + R(si * 13 + k) * .6, len = .9;
      limb(B, [[x, y0, z], [x + Math.cos(a) * .15, y0 + h * .6, z + Math.sin(a) * .15], [x + Math.cos(a) * .25, y0 + h, z + Math.sin(a) * .25]], .012, .008, col(0x3a6a22), [['root', 1]], { nu: 6, nv: 5, aux: SKIN(.6) });
      sheet(B, { nu: 10, nv: 4, fn: (u, v) => { const w = .16 * Math.sin(u * PI) ** .7; const d = .25 + u * len * .9; return [x + Math.cos(a) * d - Math.sin(a) * (v - .5) * 2 * w, y0 + h + Math.sin(u * PI * .8) * .25 - u * u * .4, z + Math.sin(a) * d + Math.cos(a) * (v - .5) * 2 * w]; },
        up: () => [0, 1, 0], thick: () => .003, color: (u, v, t) => mix3(col(t ? 0x3f7a26 : 0x5a8a3a), col(0x2f5a1a), Math.abs(v - .5) * 1.2), aux: SKIN(.5), w: [['root', 1]] });
    }
    for (let f = 0; f < 2; f++) { // inflorescence: zig-zag red bracts with yellow tips
      const a = R(si * 31 + f) * 6.28, bx = x + Math.cos(a) * .12, bz = z + Math.sin(a) * .12, h = 1.25 + f * .25;
      limb(B, [[bx, y0, bz], [bx, y0 + h, bz]], .01, .008, col(0x4a7a2a), [['root', 1]], { nu: 4, nv: 5, aux: SKIN(.6) });
      for (let b = 0; b < 6; b++) { const s = b % 2 ? 1 : -1, yy = y0 + h - b * .06, ca = a + PI / 2;
        limb(B, [[bx, yy, bz], [bx + Math.cos(ca) * s * .07, yy + .03, bz + Math.sin(ca) * s * .07], [bx + Math.cos(ca) * s * .1, yy + .08, bz + Math.sin(ca) * s * .1]], .016, .002, t => t > .8 ? col(0xf0c020) : col(0xc8141e), [['root', 1]], { nu: 6, nv: 6, aux: [.4, .1, 30100], flat: .5 });
      }
      flowers.push(new THREE.Vector3(bx, y0 + h - .12, bz));
    }
  });
  const geo = B.finish();
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true;
  return { mesh, flowers };
}
