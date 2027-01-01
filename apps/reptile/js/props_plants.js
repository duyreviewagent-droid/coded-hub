// props.js kinds: rainforest plants, flowers, epiphytes, roots, water plants. Each def: { name, layer, shadow, fn(P) }.
import * as THREE from 'three';
import { RNG } from './tex.js';
import { CELL, cellUV } from './props_tex.js';
import { V3, Tpl, col, mixc, mulc, noise3, fbm3, lathe, tube, blob, ico, leaf, card, vcard, solidLeaf, mx, mxDir } from './props_geo.js';

const TAU = Math.PI * 2, UV = {}; for (const k in CELL) UV[k] = cellUV(CELL[k]);
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const STEM = col('#4e6a24'), WHITE = [1, 1, 1];
// direction for yaw (about +y, 0 = +z) and elevation
const dirv = (yaw, el) => new V3(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el));
// petiole + leaf blade. o: {pr petiole radius, rise, droop, fold, segs, w wind, c leaf tint(+alpha), cp petiole colour, r roughness, twist}
function stalkLeaf(t, cell, base, yaw, el, petL, L, W, o = {}) {
  const d = dirv(yaw, el), tip = base.clone().addScaledVector(d, petL), wp = o.w ?? .6, H = o.H || 1;
  if (petL > .01) { const mid = base.clone().addScaledVector(d, petL * .5).add(new V3(0, petL * .06, 0));
    t.add('solid', tube([base, mid, tip], u => (o.pr || .008) * (1 - u * .4), o.ps || 4, 5), { c: o.cp || STEM, a: .3, r: .6, w: (x, y) => Math.max(0, (y - base.y) / H) * wp * .5 }); }
  const w0 = Math.max(0, (tip.y - base.y) / H) * wp * .5;
  t.add('leaf', leaf(cell, L, W, { segs: o.segs || 6, rise: o.rise ?? el * .7, droop: o.droop ?? 1, fold: o.fold ?? .15, twist: o.twist || 0, curl: o.curl || 0 }),
    { m: mx(tip.x, tip.y, tip.z, 0, yaw, 0), c: o.c || WHITE, r: o.r ?? .6, w: wp, w0 });
  return tip;
}
// orientation: +z of the template points along n (outward from a trunk), +y stays roughly up
function outQ(nx, nz, tilt = 0) { return new THREE.Quaternion().setFromEuler(new THREE.Euler(-tilt, Math.atan2(nx, nz), 0, 'YXZ')); }
function rosette(t, cell, n, L, W, o = {}) { const r = o.r; for (let i = 0; i < n; i++) { const f = i / n, yaw = i * 2.39996 + r() * .3, el = (o.el0 ?? 1.3) - f * (o.elK ?? .9), l = L * (.55 + f * .45) * (.85 + r() * .3);
    t.add('leaf', leaf(cell, l, W * (.8 + r() * .3), { segs: 5, rise: el, droop: (o.droop ?? 1.3) * (.7 + r() * .5), fold: o.fold ?? .35 }), { m: mx(0, o.y0 || 0, 0, 0, yaw, 0), c: o.c ? o.c(r) : WHITE, r: o.rough ?? .55, w: o.w ?? .3 }); } }
function shrub(P, t, r, H, nCards, tint) { // woody stems + leaf spray cards in an ellipsoid volume
  for (let k = 0; k < 5; k++) { const a = r() * TAU, top = new V3(Math.cos(a) * H * .35, H * (.6 + r() * .35), Math.sin(a) * H * .35);
    t.add('bark', tube([new V3(0, -.03, 0), top.clone().multiplyScalar(.5).add(new V3(0, .05, 0)), top], u => .012 * (1 - u * .7), 5, 5), { c: [.7, .62, .5], a: .2 }); }
  for (let k = 0; k < nCards; k++) { const a = r() * TAU, rr = Math.sqrt(r()) * H * .45, y = H * (.25 + r() * .7), p = new V3(Math.cos(a) * rr, y, Math.sin(a) * rr), s = H * (.32 + r() * .18);
    const g = vcard(UV.spray, s * .75, s); g.translate(0, -s * .2, 0);
    t.add('leaf', g, { m: mx(p.x, p.y, p.z, (r() - .5) * 1.2 - .3, a + (r() - .5) * 2, (r() - .5) * .8), c: mulc(tint, .8 + r() * .25), r: .6, w: (x, yy) => Math.min(1, yy / H) * .4 }); }
}

export default [
  // ------------------------------------------------------------------ big ground plants
  { name: 'heliconia', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), H = 1.8;
      for (let i = 0; i < 6; i++) { const yaw = i * 2.2 + r() * .6, el = 1.15 + r() * .25; stalkLeaf(t, UV.paddle, new V3((r() - .5) * .15, 0, (r() - .5) * .15), yaw, el, .5 + r() * .5, .9 + r() * .5, .32 + r() * .1, { pr: .012, rise: .55 + r() * .4, droop: .9 + r() * .5, fold: .2, segs: 7, w: .5, H, c: [.85, .95, .8], ps: 3 }); }
      for (let f = 0; f < 1 + Math.floor(r() * 2); f++) { const a = r() * TAU, h = 1 + r() * .4, base = new V3(Math.cos(a) * .08, 0, Math.sin(a) * .08), top = new V3(base.x + Math.cos(a) * .15, h, base.z + Math.sin(a) * .15);
        t.add('solid', tube([base, base.clone().lerp(top, .5).add(new V3(.03, 0, 0)), top], .01, 5, 5), { c: STEM, a: .3, r: .5, w: (x, y) => y / H * .3 });
        for (let k = 0; k < 7; k++) { const u = k / 7, s = 1 - u * .5, p = base.clone().lerp(top, .55 + u * .45), side = k % 2 ? 1 : -1, br = lathe([[0, 0], [.022, .02], [.03, .07], [.02, .12], [.004, .15], [0, .152]], 8);
          br.scale(.7, 1, 1); t.add('solid', br, { m: mx(p.x, p.y, p.z, 0, a + Math.PI / 2, side * .95, s), c: (x, y, z) => { const yy = (y - p.y) / s; return yy > .1 * s ? mixc(col('#d8b020'), col('#7a9a2a'), smooth(.12, .15, yy)) : mixc(col('#a8101a'), col('#d81e1e'), yy / .1); }, a: .2, r: .3, w: .3 }); } }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(3000 + i));
    for (let n = 0; n < 42; n++) { const s = P.spot(.6, { near: .7, minR: 3 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .02, s.z, P.rand() * TAU, .8 + P.rand() * .4); P.remember('plant', { x: s.x, z: s.z, h: 1.4 }); }
  } },
  { name: 'monstera', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let i = 0; i < 6; i++) stalkLeaf(t, UV.monstera, new V3(0, 0, 0), i * 2.39 + r() * .5, .9 + r() * .4, .5 + r() * .4, .5 + r() * .25, .55 + r() * .15, { pr: .01, rise: .35, droop: 1.0 + r() * .4, fold: .12, segs: 6, w: .45, H: 1.2, c: [.9, 1, .9], r: .45 });
      return t.done(); };
    const T = [0, 1, 2].map(i => make(3100 + i));
    for (let n = 0; n < 45; n++) { const s = P.spot(.6, { near: .7, minR: 3 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .02, s.z, P.rand() * TAU, .8 + P.rand() * .5); P.remember('plant', { x: s.x, z: s.z, h: .9 }); }
  } },
  { name: 'elephant ear', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let i = 0; i < 5; i++) stalkLeaf(t, UV.heart, new V3(0, 0, 0), i * 2.39 + r() * .5, 1.05 + r() * .25, .8 + r() * .5, .65 + r() * .35, .55 + r() * .2, { pr: .018, rise: .25, droop: .9, fold: .2, segs: 6, w: .4, H: 1.6, c: [.85, 1, .85], r: .4, cp: col('#6a7a3a') });
      return t.done(); };
    const T = [0, 1].map(i => make(3200 + i));
    for (let n = 0; n < 30; n++) { const s = P.spot(.7, { near: .6, minR: 4 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .02, s.z, P.rand() * TAU, .8 + P.rand() * .4); }
    for (const w of P.rec.wet || []) { const s = P.spot(.6, { cx: w.x, cz: w.z, rmin: w.r + .6, rmax: w.r + 3 }); if (s) P.put(P.pick(T), s.x, s.y - .02, s.z, P.rand() * TAU, 1); }
  } },
  { name: 'caladium', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let i = 0; i < 8; i++) stalkLeaf(t, UV.caladium, new V3(0, 0, 0), i * 2.39 + r() * .5, 1.0 + r() * .35, .2 + r() * .2, .2 + r() * .1, .17 + r() * .05, { pr: .004, rise: .2, droop: .9, fold: .15, segs: 5, w: .4, H: .5, cp: col('#8a3a3a') });
      return t.done(); };
    const T = [0, 1, 2].map(i => make(3300 + i));
    for (let n = 0; n < 45; n++) { const s = P.spot(.3, { near: .8, maxR: 45 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .01, s.z, P.rand() * TAU, .8 + P.rand() * .4); }
  } },
  { name: 'anthurium', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let i = 0; i < 6; i++) stalkLeaf(t, UV.heart, new V3(0, 0, 0), i * 2.39 + r() * .5, .8 + r() * .35, .3 + r() * .15, .2 + r() * .1, .15 + r() * .04, { pr: .004, rise: .1, droop: 1.0, fold: .2, segs: 5, w: .4, H: .6, c: [.6, .8, .6], r: .3 });
      for (let f = 0; f < 2; f++) { const a = r() * TAU, top = new V3(Math.cos(a) * .12, .38 + r() * .12, Math.sin(a) * .12);
        t.add('solid', tube([new V3(0, 0, 0), new V3(top.x * .5, top.y * .6, top.z * .5), top], .003, 5, 4), { c: STEM, a: .2, w: (x, y) => y * .5 });
        const sp = solidLeaf(.1, u => .045 * Math.pow(Math.sin(Math.PI * Math.min(1, u * .9 + .1)), .7) * (u < .15 ? .6 + u * 2.6 : 1), { segs: 7, across: 4, rise: .2, droop: .5, fold: .15 });
        t.add('solid', sp, { m: mx(top.x, top.y, top.z, -.2, Math.atan2(top.x, top.z), 0, 1), c: col('#b80c18'), a: .45, r: .18, w: .25 });
        t.add('solid', tube([top, top.clone().add(new V3(top.x * .1, .035, top.z * .1)), top.clone().add(new V3(top.x * .15, .065, top.z * .15))], u => .005 * (1 - u * .5), 5, 6), { c: col('#e8d890'), a: .9, r: .6, w: .25 }); }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(3400 + i));
    for (let n = 0; n < 32; n++) { const s = P.spot(.3, { near: .75, maxR: 50 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .01, s.z, P.rand() * TAU, .9 + P.rand() * .3); }
  } },
  { name: 'bird-of-paradise', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let i = 0; i < 7; i++) stalkLeaf(t, UV.paddle, new V3((r() - .5) * .1, 0, (r() - .5) * .1), i * 2.39 + r() * .4, 1.3 + r() * .2, .6 + r() * .5, .45 + r() * .15, .17, { pr: .009, rise: 1.2, droop: .7, fold: .25, segs: 5, w: .3, H: 1.4, c: [.7, .85, .82], cp: col('#5a6a44') });
      for (let f = 0; f < 2 + Math.floor(r() * 2); f++) { const a = r() * TAU, top = new V3(Math.cos(a) * .1, .9 + r() * .35, Math.sin(a) * .1);
        t.add('solid', tube([new V3(0, 0, 0), new V3(top.x * .5, top.y * .5, top.z * .5), top], .008, 5, 5), { c: col('#5a6a44'), a: .3, w: (x, y) => y * .2 });
        const yaw = r() * TAU, sp = lathe([[0, 0], [.014, .02], [.016, .09], [.01, .15], [0, .18]], 10); sp.scale(1, 1, .7);
        t.add('solid', sp, { m: mx(top.x, top.y, top.z, Math.PI / 2 - .25, yaw, 0), c: (x, y, z) => mixc(col('#3e5038'), col('#8a3a4a'), smooth(0, .05, y - top.y + .01)), a: .4, r: .4, w: .2 });
        const fy = top.y + .025, d = dirv(yaw, .25).multiplyScalar(.04), fp = top.clone().add(d); fp.y = fy;
        for (let k = 0; k < 3; k++) t.add('leaf', leaf(UV.petal, .11, .028, { segs: 4, rise: 1.15 - k * .15, droop: .5, fold: .4 }), { m: mx(fp.x, fp.y, fp.z, 0, yaw + Math.PI + (k - 1) * .35, 0), c: [1, .38, .03, .5], r: .45, w: .25 });
        t.add('solid', tube([fp, fp.clone().add(new V3(0, .05, 0)).add(dirv(yaw + Math.PI, 0).multiplyScalar(.06))], u => .006 * (1 - u * .7), 4, 4), { c: col('#2238a8'), a: .2, r: .35, w: .25 }); }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(3500 + i));
    for (let n = 0; n < 26; n++) { const s = P.spot(.5, { near: .7, minR: 3 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .02, s.z, P.rand() * TAU, .9 + P.rand() * .3); }
  } },
  { name: 'torch ginger', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), H = 2.6;
      for (let k = 0; k < 6; k++) { const a = r() * TAU, b = new V3(Math.cos(a) * .15, 0, Math.sin(a) * .15), h = 1.8 + r() * .9, lean = r() * .25, top = new V3(b.x + Math.cos(a) * lean, h, b.z + Math.sin(a) * lean);
        t.add('solid', tube([b, b.clone().lerp(top, .5), top], u => .016 * (1 - u * .6), 6, 5), { c: col('#4a6a26'), a: .3, w: (x, y) => y / H * .3 });
        const yaw0 = r() * TAU; for (let i = 0; i < 9; i++) { const u = .35 + i / 9 * .65, p = b.clone().lerp(top, u); t.add('leaf', leaf(UV.strap, .45 + r() * .15, .1, { segs: 5, rise: .5, droop: 1.1, fold: .2 }), { m: mx(p.x, p.y, p.z, 0, yaw0 + (i % 2) * Math.PI + (r() - .5) * .3, 0), c: [.85, .95, .8], r: .5, w: .7, w0: u * .3 }); } }
      for (let f = 0; f < 2; f++) { const a = r() * TAU, top = new V3(Math.cos(a) * .35, .8 + r() * .4, Math.sin(a) * .35);
        t.add('solid', tube([new V3(top.x * .3, 0, top.z * .3), new V3(top.x * .7, top.y * .5, top.z * .7), top], .007, 6, 5), { c: col('#5a6a2a'), a: .3, w: (x, y) => y / H * .3 });
        t.add('solid', lathe([[0, -.02], [.035, 0], [.045, .04], [.04, .08], [.02, .11], [0, .12]], 14), { m: mx(top.x, top.y, top.z), c: (x, y, z) => mixc(col('#a80c22'), col('#e8506a'), noise3(x * 300, y * 300, z * 300) * .5), a: .8, r: .3, w: .25 });
        for (let k = 0; k < 12; k++) { const yaw = k / 12 * TAU; t.add('solid', solidLeaf(.07, u => .022 * Math.sin(Math.PI * Math.min(1, u * .85 + .15)), { segs: 4, across: 2, rise: .7, droop: 1.6, fold: .3 }), { m: mx(top.x, top.y - .005, top.z, 0, yaw, 0), c: (x, y, z) => mixc(col('#c81030'), col('#f0d0d0'), smooth(.055, .07, Math.hypot(x - top.x, z - top.z))), a: .5, r: .3, w: .3 }); } }
      return t.done(); };
    const T = [0, 1].map(i => make(3600 + i));
    for (let n = 0; n < 24; n++) { const s = P.spot(.8, { near: .65, minR: 4 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .02, s.z, P.rand() * TAU, .85 + P.rand() * .3); }
  } },
  { name: 'banana plant', layer: 'far', shadow: true, fn(P) {
    const make = (seed, bunch) => { const r = RNG(seed), t = new Tpl(), H = 2.2 + r() * 1.0;
      t.add('solid', tube([new V3(0, -.05, 0), new V3(.03, H * .5, 0), new V3(0, H, .02)], u => .11 * (1 - u * .4), 10, 12), { c: (x, y, z) => mixc(mixc(col('#5a7a2a'), col('#7a8a3a'), fbm3(x * 20, y * 4, z * 20)), col('#4a3420'), smooth(.62, .75, noise3(x * 30, y * 6, z * 30)) * .8), a: .4, r: .55, w: (x, y) => y / H * .2 });
      for (let i = 0; i < 8; i++) { const yaw = i * 2.39 + r() * .4, dead = i > 5, el = dead ? -.2 : 1.25 - i * .14;
        stalkLeaf(t, UV.paddle, new V3(0, H - .05, 0), yaw, el, dead ? .15 : .35, dead ? 1.1 + r() * .3 : 1.4 + r() * .7, .5 + r() * .1, { pr: .025, rise: dead ? -1.2 : el * .6 + .1, droop: dead ? .3 : 1.3, fold: .1, segs: 8, w: dead ? .3 : .8, H, c: dead ? [.55, .42, .22, 1] : [.85, 1, .8], cp: col('#5a7a2a') }); }
      if (bunch) { const yaw = r() * TAU, p0 = new V3(0, H, 0), p1 = p0.clone().add(dirv(yaw, .3).multiplyScalar(.35)), p2 = p1.clone().add(new V3(0, -.9, 0)).add(dirv(yaw, 0).multiplyScalar(.12));
        const ped = new THREE.CatmullRomCurve3([p0, p1, p1.clone().lerp(p2, .5).add(dirv(yaw, 0).multiplyScalar(.08)), p2]);
        t.add('solid', tube(ped, .02, 12, 6), { c: col('#5a6a2a'), a: .4, w: .2 });
        for (let h = 0; h < 5; h++) { const c = ped.getPointAt(.4 + h * .1); for (let f = 0; f < 8; f++) { const a = f / 8 * Math.PI * 1.4 - .7 + yaw, d = dirv(a, .9);
            t.add('solid', tube([c, c.clone().addScaledVector(d, .07).add(new V3(0, .01, 0)), c.clone().addScaledVector(d, .1).add(new V3(0, .07, 0))], u => .016 * Math.min(1, u * 5 + .3) * (1 - u * .5), 5, 6), { c: col('#8a9a30'), a: .2, r: .35, w: .15 }); } }
        t.add('solid', lathe([[0, 0], [.04, .03], [.05, .09], [.03, .15], [0, .18]], 10), { m: mx(p2.x, p2.y, p2.z, Math.PI, 0, 0), c: col('#5a1a2e'), a: .3, r: .35, w: .2 }); }
      return t.done(); };
    const T = [make(1, true), make(2, false), make(3, true)];
    for (let n = 0; n < 22; n++) { const s = P.spot(1, { near: .6, minR: 5 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .05, s.z, P.rand() * TAU, .9 + P.rand() * .3); P.world.addCollider(s.x, s.z, .12); }
  } },
  { name: 'bamboo clump', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 14; k++) { const a = r() * TAU, d = Math.sqrt(r()) * .7, b = new V3(Math.cos(a) * d, -.05, Math.sin(a) * d), H = 5 + r() * 5, lean = .03 + r() * .14, R = .03 + r() * .025;
        const top = new V3(b.x + Math.cos(a) * H * lean, H, b.z + Math.sin(a) * H * lean), mid = b.clone().lerp(top, .5).add(new V3(Math.cos(a) * H * lean * .15, 0, Math.sin(a) * H * lean * .15)), N = H / .38;
        const yellow = r() < .25, c0 = yellow ? col('#a8a03a') : col('#5a7a24'), c1 = yellow ? col('#6a7a2a') : col('#3a4a18');
        t.add('solid', tube([b, mid, top], u => R * (1 - u * .5) * (1 + .12 * Math.exp(-((((u * N) % 1) * 9) ** 2))), Math.round(N * 2), 7), { c: (x, y, z, nx, ny, nz, u) => { const f = (u * N) % 1; return f < .05 ? c1 : mixc(c0, mulc(c0, .8), fbm3(x * 8, y * 30, z * 8)); }, a: .2, r: .35, w: (x, y) => Math.pow(y / H, 2) * .7 });
        const curve = new THREE.CatmullRomCurve3([b, mid, top]);
        for (let i = 0; i < 6; i++) { const u = .5 + i * .09, p = curve.getPointAt(Math.min(1, u)); for (let c = 0; c < 2; c++) { const g = vcard(UV.spray, .5, .7); g.rotateX(-.9);
            t.add('leaf', g, { m: mx(p.x, p.y, p.z, 0, a + (r() - .5) * 2.5 + c * 1.6, (r() - .5) * .5), c: [.85, .95, .6], r: .6, w: (x, y) => Math.pow(y / H, 2) * .9 }); } } }
      return t.done(); };
    const T = [0, 1].map(i => make(3700 + i));
    for (let n = 0; n < 12; n++) { const s = P.spot(1.8, { near: .55, minR: 8 }); if (!s) continue; P.put(P.pick(T), s.x, s.y, s.z, P.rand() * TAU, 1); P.world.addCollider(s.x, s.z, .8); }
  } },
  { name: 'tree fern', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), H = 1.5 + r() * 2, lean = new V3((r() - .5) * .3, 0, (r() - .5) * .3), top = new V3(lean.x * H, H, lean.z * H);
      t.add('solid', tube([new V3(0, -.05, 0), new V3(lean.x * H * .4, H * .5, lean.z * H * .4), top], u => .1 * (1.3 - u * .4) * (1 + .06 * Math.sin(u * 60)), 14, 9), { c: (x, y, z) => mixc(col('#2a1c12'), col('#5a3e26'), fbm3(x * 50, y * 50, z * 50)), a: 1, r: 1 });
      for (let i = 0; i < 11; i++) { const yaw = i * 2.39 + r() * .3; t.add('leaf', leaf(UV.fern, 1.5 + r() * .7, .6 + r() * .15, { segs: 8, rise: .8 + r() * .3, droop: 1.9 + r() * .5, fold: .2, twist: (r() - .5) * .3 }), { m: mx(top.x, top.y, top.z, 0, yaw, 0), c: [.85, .95, .8], r: .6, w: .9, w0: .2 }); }
      for (let k = 0; k < 3; k++) { const a = r() * TAU, pts = []; for (let i = 0; i <= 16; i++) { const u = i / 16, th = u * 9, rad = .05 * (1 - u * .85); pts.push(new V3(top.x + Math.cos(a) * .06 + Math.cos(a) * (.02 + u * .12) * (u < .5 ? 1 : 0), top.y + (u < .5 ? u * .25 : .12 + Math.sin(th) * rad), top.z + Math.sin(a) * .06 + (u < .5 ? 0 : Math.cos(th) * rad * Math.sin(a)))); }
        t.add('solid', tube(pts, u => .008 * (1 - u * .5), 24, 5), { c: col('#6a5a2a'), a: 1, r: .9 }); }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(3800 + i));
    for (let n = 0; n < 28; n++) { const s = P.spot(.9, { near: .6, minR: 5 }); if (!s) continue; P.put(P.pick(T), s.x, s.y, s.z, P.rand() * TAU, .9 + P.rand() * .3); P.world.addCollider(s.x, s.z, .14); }
  } },
  { name: 'pandanus screw pine', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), H = 2.8 + r() * 1.2, top = new V3((r() - .5) * .6, H, (r() - .5) * .6), base = new V3(0, .9, 0);
      const ring = (x, y, z, nx, ny, nz, u) => mixc(col('#6a6458'), col('#8a8270'), (Math.sin(u * 160) * .5 + .5) * .7);
      t.add('solid', tube([base, base.clone().lerp(top, .5).add(new V3(.1, 0, 0)), top], u => .1 * (1 - u * .3), 12, 9), { c: ring, a: .5, r: .8 });
      for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + r() * .4, d = .6 + r() * .5, p0 = new V3(Math.cos(a) * .05, .9 + r() * .4, Math.sin(a) * .05), p2 = new V3(Math.cos(a) * d, -.08, Math.sin(a) * d);
        t.add('solid', tube([p0, p0.clone().lerp(p2, .5).add(new V3(Math.cos(a) * .12, .12, Math.sin(a) * .12)), p2], u => .035 * (1 - u * .3), 8, 6), { c: (x, y, z) => mixc(col('#5a5040'), col('#8a7a5a'), fbm3(x * 20, y * 20, z * 20)), a: .6, r: .8 }); }
      for (let b = 0; b < 3; b++) { const a = b / 3 * TAU + r(), tip = top.clone().add(new V3(Math.cos(a) * .6, .5 + r() * .4, Math.sin(a) * .6));
        t.add('solid', tube([top, top.clone().lerp(tip, .5).add(new V3(0, .15, 0)), tip], u => .06 * (1 - u * .4), 6, 6), { c: ring, a: .5, w: (x, y) => (y - H) * .2 });
        for (let i = 0; i < 16; i++) t.add('leaf', leaf(UV.strap, 1 + r() * .4, .085, { segs: 6, rise: 1.2 - i / 16 * .7, droop: 1.6 + r() * .5, fold: .4, twist: (r() - .5) * .6 }), { m: mx(tip.x, tip.y, tip.z, 0, i * 2.39 + r() * .3, 0), c: [.7, .82, .72], r: .45, w: .8, w0: .2 });
        if (r() < .4) t.add('solid', blob(.09, .11, .09, 2, .05, b), { m: mx(tip.x + .1, tip.y - .15, tip.z), c: (x, y, z) => noise3(x * 120, y * 120, z * 120) > .5 ? col('#d8701a') : col('#b8a028'), a: 1, r: .5 }); }
      return t.done(); };
    const T = [0, 1].map(i => make(3900 + i));
    for (let n = 0; n < 14; n++) { const s = P.spot(1.3, { near: .5, minR: 8 }); if (!s) continue; P.put(P.pick(T), s.x, s.y, s.z, P.rand() * TAU, .9 + P.rand() * .3); P.world.addCollider(s.x, s.z, .3); }
  } },
  { name: 'berry bush', layer: 'far', shadow: true, fn(P) {
    const make = (seed, blue) => { const r = RNG(seed), t = new Tpl(), H = 1; shrub(P, t, r, H, 26, [.8, .95, .75]);
      for (let k = 0; k < 12; k++) { const a = r() * TAU, rr = H * (.2 + r() * .3), y = H * (.3 + r() * .55), c = new V3(Math.cos(a) * rr, y, Math.sin(a) * rr);
        for (let i = 0; i < 6; i++) t.add('solid', ico(1, 0), { m: mx(c.x + (r() - .5) * .04, c.y - r() * .05, c.z + (r() - .5) * .04, 0, 0, 0, .006 + r() * .003), c: blue ? col('#24264a') : col('#a8141c'), a: .2, r: blue ? .5 : .2, w: .2 }); }
      return t.done(); };
    const T = [make(1, true), make(2, false), make(3, true)];
    for (let n = 0; n < 40; n++) { const s = P.spot(.7, { near: .7, minR: 3 }); if (!s) continue; const sc = .6 + P.rand() * .6; P.put(P.pick(T), s.x, s.y, s.z, P.rand() * TAU, sc); P.remember('shrub', { x: s.x, z: s.z, y: s.y, h: sc }); }
  } },
  { name: 'hibiscus shrub', layer: 'far', shadow: true, fn(P) {
    const make = (seed, tint) => { const r = RNG(seed), t = new Tpl(), H = 1.2; shrub(P, t, r, H, 28, [.75, .9, .7]);
      for (let k = 0; k < 9; k++) { const a = r() * TAU, rr = H * (.3 + r() * .2), c = new V3(Math.cos(a) * rr, H * (.4 + r() * .5), Math.sin(a) * rr), yaw = a + (r() - .5);
        for (let p = 0; p < 5; p++) t.add('leaf', leaf(UV.petal, .07, .06, { segs: 3, rise: .9, droop: 1.0, fold: .2, twist: .3 }), { m: new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(new V3(Math.cos(yaw), 0, -Math.sin(yaw)), .9)).multiply(new THREE.Matrix4().makeRotationY(p / 5 * TAU)), c: [...tint, .5], r: .5, w: .3 });
        t.add('solid', tube([c, c.clone().add(new V3(Math.sin(yaw) * .02, .05, -Math.cos(yaw) * .02)).add(new V3(0, 0, 0))], .002, 3, 4), { c: col('#d0202a'), a: .2, w: .3 }); }
      return t.done(); };
    const T = [make(1, [1, .08, .08]), make(2, [1, .5, .65]), make(3, [1, .7, .15])];
    for (let n = 0; n < 24; n++) { const s = P.spot(.7, { near: .7, minR: 3 }); if (!s) continue; const sc = .7 + P.rand() * .5; P.put(P.pick(T), s.x, s.y, s.z, P.rand() * TAU, sc); P.remember('shrub', { x: s.x, z: s.z, y: s.y, h: sc * 1.2 }); P.remember('flowers', s); }
  } },
  // ------------------------------------------------------------------ small ground plants
  { name: 'ground bromeliad', layer: 'far', shadow: true, fn(P) {
    const make = (seed, red) => { const r = RNG(seed), t = new Tpl(); rosette(t, UV.brom, 20, .45, .085, { r, el0: 1.3, elK: .9, droop: 1.3, c: rr => red ? [1, .55 + rr() * .2, .5] : [.85, .95, .85] });
      if (r() < .7) t.add('solid', lathe([[0, 0], [.025, .02], [.03, .08], [.02, .16], [0, .2]], 10), { c: (x, y, z) => noise3(x * 300, y * 300, z * 300) > .6 ? col('#3a3ab0') : col('#d81a4a'), a: .4, r: .35 });
      return t.done(); };
    const T = [make(1, false), make(2, true), make(3, false)];
    for (let n = 0; n < 65; n++) { const s = P.spot(.4, { near: .75, maxR: 55 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .01, s.z, P.rand() * TAU, .7 + P.rand() * .5); }
  } },
  { name: 'pitcher plant', layer: 'near', shadow: false, fn(P) {
    const pc = (x, y, z, nx, ny, nz) => { const inner = (nx * x + nz * z) < 0 && y > .06; if (inner) return col('#2a1008'); if (y > .097) return (Math.sin(Math.atan2(z, x) * 40) > 0) ? col('#8a1a12') : col('#c8402a');
      return noise3(x * 300, y * 300, z * 300) > .55 ? col('#7a1e14') : mixc(col('#6a8a2a'), col('#9aa83a'), y / .1); };
    const make = seed => { const r = RNG(seed), t = new Tpl(); rosette(t, UV.strap, 7, .18, .04, { r, el0: .6, elK: .4, droop: .8, fold: .2 });
      const pg = lathe([[0, 0], [.018, .004], [.026, .025], [.024, .05], [.017, .075], [.016, .09], [.02, .1], [.023, .104], [.017, .103], [.014, .09], [0, .07]], 16);
      for (let k = 0; k < 4 + r() * 3; k++) { const a = k / 5 * TAU + r() * .5, d = .12 + r() * .1, p = new V3(Math.cos(a) * d, 0, Math.sin(a) * d), s = .7 + r() * .6;
        t.add('solid', pg.clone(), { m: mx(p.x, p.y, p.z, (r() - .5) * .3, r() * TAU, (r() - .5) * .3, s), c: pc, a: .3, r: .35 });
        const lid = new THREE.CircleGeometry(.02, 10); lid.scale(1, 1.3, 1); t.add('solid', lid, { m: mx(p.x, p.y + .11 * s, p.z - .012 * s, -1.0, 0, 0, s), c: col('#6a7a2a'), a: .3, r: .4 });
        t.add('solid', tube([new V3(0, .02, 0), new V3(p.x * .5, .05, p.z * .5), p.clone().add(new V3(0, .1 * s, 0))], .0015, 6, 3), { c: col('#5a6a24'), a: .2 }); }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(4000 + i));
    for (let n = 0; n < 40; n++) { const s = P.spot(.3, { near: .8, maxR: 45 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .005, s.z, P.rand() * TAU, .9 + P.rand() * .4); }
  } },
  { name: 'moss carpet', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), R = 1, H = .05, pos = [], idx = [], K = 7, A = 20, ph = r() * 9;
      const rad = a => R * (1 + .25 * Math.sin(a * 3 + ph) + .12 * Math.sin(a * 7 + ph));
      for (let k = 0; k <= K; k++) for (let i = 0; i <= A; i++) { const a = i / A * TAU, f = k / K, rr = rad(a) * f, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        const y = H * Math.pow(1 - f * f, .6) * (.6 + .8 * fbm3(x * 4 + seed, 0, z * 4)) - .01 * f; pos.push(x, y, z); }
      for (let k = 0; k < K; k++) for (let i = 0; i < A; i++) { const a = k * (A + 1) + i, b = a + 1, c = a + A + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      t.add('solid', g, { c: (x, y, z) => mixc(mixc(col('#2e4a10'), col('#5a7a1c'), fbm3(x * 9 + seed, y * 9, z * 9)), col('#7a8a2a'), smooth(.65, .85, noise3(x * 30, 0, z * 30)) * .6), a: 1, r: .95 });
      for (let k = 0; k < 12; k++) { const a = r() * TAU, d = Math.sqrt(r()) * .75, x = Math.cos(a) * d, z = Math.sin(a) * d, y = H * Math.pow(1 - d * d, .6) * .7, h = .012 + r() * .02;
        t.add('solid', tube([new V3(x, y, z), new V3(x + (r() - .5) * .004, y + h * .6, z), new V3(x + (r() - .5) * .008, y + h, z + (r() - .5) * .006)], .0004, 2, 3), { c: col('#a05a1e'), a: 0, r: .6, w: .1 });
        t.add('solid', ico(1, 0), { m: mx(x + (r() - .5) * .008, y + h, z, .4, 0, 0, new V3(.0009, .0018, .0009)), c: col('#6a3a14'), a: 0, r: .4, w: .1 }); }
      return t.done(); };
    const T = [0, 1, 2, 3].map(i => make(4100 + i)); P.rec.moss = [];
    for (let n = 0; n < 170; n++) { const s = P.spot(.3, { near: .8, maxR: 50 }); if (!s) continue; const sc = .2 + P.rand() * .7; P.put(P.pick(T), s.x, s.y - .005, s.z, P.gq(s.x, s.z, P.rand() * TAU), new V3(sc, .6 + P.rand() * .8, sc)); P.rec.moss.push({ x: s.x, z: s.z, y: s.y + .03 }); }
    // on top of world rocks / logs (where the walkable height is above the ground)
    for (let n = 0, k = 0; n < 900 && k < 60; n++) { const x = (P.rand() - .5) * 150, z = (P.rand() - .5) * 150, h = P.world.height(x, z), g = P.gy(x, z); if (h - g < .15 || P.world.inWater(x, z)) continue;
      const nn = P.normal(x, z, true); if (nn.y < .75) continue; const sc = .12 + P.rand() * .3; P.put(P.pick(T), x, h - .01, z, P.gq(x, z, P.rand() * TAU, 1, true), new V3(sc, .5 + P.rand() * .5, sc)); k++; }
  } },
  { name: 'clover patch', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 24; k++) { const a = r() * TAU, d = Math.sqrt(r()) * .2, x = Math.cos(a) * d, z = Math.sin(a) * d, h = .025 + r() * .045, tip = new V3(x + (r() - .5) * .01, h, z + (r() - .5) * .01);
        t.add('solid', tube([new V3(x, 0, z), new V3(x, h * .6, z), tip], .0007, 3, 3), { c: col('#6a8a3a'), a: 0, w: .1 });
        const s = .022 + r() * .014; t.add('leaf', card(UV.clover, s, s, .5), { m: mx(tip.x, tip.y, tip.z, (r() - .5) * .5, r() * TAU, (r() - .5) * .5), c: [.9, 1, .85], r: .55, w: .15 }); }
      for (let k = 0; k < 3; k++) { const a = r() * TAU, d = r() * .15, x = Math.cos(a) * d, z = Math.sin(a) * d, h = .07 + r() * .04;
        t.add('solid', tube([new V3(x, 0, z), new V3(x, h * .5, z + .003), new V3(x, h, z)], .0008, 3, 3), { c: col('#6a8a3a'), a: 0, w: .15 });
        t.add('solid', blob(.008, .008, .008, 2, .5, k, 9), { m: mx(x, h + .005, z), c: (X, Y, Z) => mixc(col('#f0eaf0'), col('#d8a0c0'), noise3(X * 900, Y * 900, Z * 900)), a: 1, r: .7, w: .15 }); }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(4200 + i)); P.rec.clover = [];
    for (let n = 0; n < 100; n++) { const s = P.spot(.25, { near: .85, maxR: 45 }); if (!s) continue; P.put(P.pick(T), s.x, s.y, s.z, P.rand() * TAU, .8 + P.rand() * .5); P.rec.clover.push(s); }
  } },
  { name: 'wild strawberry', layer: 'near', shadow: false, fn(P) {
    const berry = (x, y, z) => noise3(x * 2500, y * 2500, z * 2500) > .7 ? col('#e8c040') : mixc(col('#b81010'), col('#e02a1a'), noise3(x * 200, y * 200, z * 200));
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 9; k++) { const yaw = r() * TAU, h = .05 + r() * .06, tip = dirv(yaw, 1.2).multiplyScalar(h);
        t.add('solid', tube([new V3(0, 0, 0), tip.clone().multiplyScalar(.5).add(new V3(0, .01, 0)), tip], .0012, 4, 3), { c: col('#6a7a3a'), a: 0, w: .15 });
        const s = .05 + r() * .02; t.add('leaf', card(UV.straw, s, s, .3), { m: mx(tip.x, tip.y, tip.z, -.3 + (r() - .5) * .4, yaw, 0), c: [.9, 1, .9], r: .5, w: .2 }); }
      for (let k = 0; k < 3; k++) { const yaw = r() * TAU, p = dirv(yaw, .3).multiplyScalar(.07 + r() * .05); p.y = .012;
        t.add('solid', tube([new V3(0, .02, 0), p.clone().add(new V3(0, .03, 0)), p.clone().add(new V3(0, .015, 0))], .0008, 4, 3), { c: col('#7a5a2a'), a: 0 });
        t.add('solid', lathe([[0, -.012], [.004, -.01], [.0075, -.004], [.008, .002], [.006, .007], [0, .008]], 10), { m: mx(p.x, p.y, p.z, Math.PI * .4, yaw, 0), c: berry, a: .5, r: .25 });
        for (let s = 0; s < 5; s++) t.add('leaf', leaf(UV.petal, .006, .003, { segs: 1, rise: .3, droop: .3 }), { m: mx(p.x, p.y + .006, p.z, 0, s / 5 * TAU, 0), c: [.3, .5, .15, .5], r: .6 }); }
      for (let k = 0; k < 2; k++) { const yaw = r() * TAU, p = dirv(yaw, .8).multiplyScalar(.09);
        t.add('solid', tube([new V3(0, 0, 0), p.clone().multiplyScalar(.5), p], .0008, 3, 3), { c: col('#6a7a3a'), a: 0, w: .2 });
        for (let s = 0; s < 5; s++) t.add('leaf', leaf(UV.petal, .009, .009, { segs: 2, rise: .3, droop: .3, fold: .2 }), { m: mx(p.x, p.y, p.z, 0, s / 5 * TAU, 0), c: [1, 1, .97, .5], r: .5, w: .2 });
        t.add('solid', ico(1, 1), { m: mx(p.x, p.y + .002, p.z, 0, 0, 0, new V3(.003, .0015, .003)), c: col('#e8c020'), a: 1, r: .6, w: .2 }); }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(4300 + i));
    for (let n = 0; n < 70; n++) { const s = P.spot(.2, { near: .85, maxR: 45 }); if (!s) continue; P.put(P.pick(T), s.x, s.y, s.z, P.gq(s.x, s.z, P.rand() * TAU, .7), .9 + P.rand() * .3); }
  } },
  { name: 'seedlings', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), h = .03 + r() * .08, tip = new V3((r() - .5) * .01, h, (r() - .5) * .01), red = r() < .3;
      t.add('solid', tube([new V3(0, 0, 0), new V3(0, h * .5, .003), tip], u => .0012 * (1 - u * .4), 4, 4), { c: red ? col('#8a3a2a') : col('#7a9a3a'), a: 0, r: .5, w: (x, y) => y / h * .1 });
      for (const s of [0, Math.PI]) t.add('leaf', leaf(UV.petal, .014, .01, { segs: 2, rise: .4, droop: .4, fold: .3 }), { m: mx(tip.x, tip.y, tip.z, 0, s + r() * .3, 0), c: [.35, .6, .15, .5], r: .5, w: .12 });
      for (let k = 0; k < 1 + r() * 2; k++) t.add('leaf', leaf(r() < .5 ? UV.heart : UV.strap, .025 + r() * .02, .018, { segs: 3, rise: .9, droop: .9, fold: .2 }), { m: mx(tip.x, tip.y + .002, tip.z, 0, r() * TAU, 0), c: red ? [.8, .5, .45] : [.9, 1, .85], r: .5, w: .15 });
      return t.done(); };
    const T = [0, 1, 2, 3, 4, 5].map(i => make(4400 + i));
    for (let n = 0; n < 360; n++) { const s = P.spot(.05, { near: .85, maxR: 40 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .002, s.z, P.rand() * TAU, .8 + P.rand() * .5); }
  } },
  { name: 'horsetails', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 11; k++) { const a = r() * TAU, d = Math.sqrt(r()) * .25, b = new V3(Math.cos(a) * d, 0, Math.sin(a) * d), h = .3 + r() * .5, top = b.clone().add(new V3((r() - .5) * .06, h, (r() - .5) * .06)), seg = .03 + r() * .015;
        t.add('solid', tube([b, b.clone().lerp(top, .5), top], u => .0035 * (1 - u * .4), Math.round(h / seg * 1.5), 4), { c: (x, y) => { const f = ((y - b.y) / seg) % 1; return f < .08 ? col('#1a1a12') : f < .14 ? col('#c8c8a8') : mixc(col('#4a6a22'), col('#6a8a30'), r()); }, a: .1, r: .4, w: (x, y) => y / h * .35 });
        if (r() < .3) t.add('solid', lathe([[0, 0], [.004, .003], [.005, .012], [0, .018]], 6), { m: mx(top.x, top.y, top.z), c: col('#4a3a24'), a: .8, w: .35 }); }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(4500 + i)), pond = P.world.pond, list = [];
    for (let n = 0; n < 30; n++) { const a = P.rand() * TAU, d = pond.r * (1.02 + P.rand() * .25), x = pond.x + Math.cos(a) * d, z = pond.z + Math.sin(a) * d; if (!P.world.inWater(x, z)) list.push([x, z]); }
    for (const w of P.rec.wet || []) for (let n = 0; n < 3; n++) { const a = P.rand() * TAU, d = w.r + .3 + P.rand(); list.push([w.x + Math.cos(a) * d, w.z + Math.sin(a) * d]); }
    for (const [x, z] of list) P.put(P.pick(T), x, P.gy(x, z) - .01, z, P.rand() * TAU, .8 + P.rand() * .5);
  } },
  { name: 'fallen petals', layer: 'near', shadow: false, fn(P) {
    const tints = [[1, .2, .25, .5], [1, .65, .75, .5], [1, 1, .97, .5], [1, .75, .2, .5], [.9, .4, .7, .5]];
    const make = seed => { const r = RNG(seed), t = new Tpl(), tn = tints[seed % tints.length];
      for (let k = 0; k < 16 + r() * 14; k++) { const a = r() * TAU, d = Math.sqrt(r()) * .35, s = .025 + r() * .03;
        t.add('leaf', leaf(UV.petal, s, s * .8, { segs: 2, rise: (r() - .5) * .3, droop: (r() - .2) * .6, fold: .1 + r() * .4 }), { m: mx(Math.cos(a) * d, .003, Math.sin(a) * d, (r() - .5) * .3, r() * TAU, (r() - .5) * .3), c: mulc(tn, .8 + r() * .2).concat([.5]), r: .5 }); }
      return t.done(); };
    const T = [0, 1, 2, 3, 4].map(i => make(i)), list = (P.rec.flowers || []).slice();
    for (let n = 0; n < 60; n++) { const s = P.spot(.3, { near: .85, maxR: 40 }); if (s) list.push(s); }
    for (const s of list) { const x = s.x + (P.rand() - .5) * .6, z = s.z + (P.rand() - .5) * .6; P.put(P.pick(T), x, P.gy(x, z), z, P.gq(x, z, P.rand() * TAU), .8 + P.rand() * .5); }
  } },
  // ------------------------------------------------------------------ water plants (pond only)
  { name: 'water lettuce', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 8; k++) t.add('solid', solidLeaf(.05 + r() * .03, u => .03 * Math.pow(Math.sin(Math.PI * Math.min(1, u * .8 + .12)), .6) * (u < .3 ? .3 + u * 2.3 : 1), { segs: 6, across: 4, rise: .7, droop: .7, fold: .35 }),
        { m: mx(0, 0, 0, 0, k * 2.39 + r() * .3, 0), c: (x, y, z) => mixc(col('#7aa050'), col('#a8c070'), Math.abs(Math.sin(Math.atan2(x, z) * 30)) * .4 + y * 5), a: 1, r: .75, w: .05 });
      return t.done(); };
    const T = [0, 1, 2].map(i => make(4600 + i)), pond = P.world.pond, wl = P.world.waterLevel;
    for (let n = 0; n < 160; n++) { const a = P.rand() * TAU, d = Math.sqrt(P.rand()) * pond.r * .85, x = pond.x + Math.cos(a) * d, z = pond.z + Math.sin(a) * d; if (P.gy(x, z) > wl - .06) continue;
      for (let k = 0; k < 1 + P.rand() * 4; k++) { const xx = x + (P.rand() - .5) * .5, zz = z + (P.rand() - .5) * .5; if (P.gy(xx, zz) > wl - .05) continue; P.put(P.pick(T), xx, wl + .003, zz, P.rand() * TAU, .7 + P.rand() * .6); } }
  } },
  { name: 'lotus', layer: 'far', shadow: false, fn(P) {
    const leafC = (x, y, z) => { const a = Math.atan2(z, x); return mixc(col('#2e4a1e'), col('#4e6a2e'), Math.abs(Math.sin(a * 11)) * .5 + noise3(x * 40, y * 40, z * 40) * .3); };
    const pad = (R, cup) => { const g = new THREE.CircleGeometry(R, 28, .05, TAU - .1); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) / R; p.setY(i, cup * d * d * R + Math.sin(Math.atan2(z, x) * 7) * .01 * d); } g.computeVertexNormals(); return g; };
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 6; k++) { const a = r() * TAU, d = .2 + r() * .5, R = .15 + r() * .15, raised = r() < .5, h = raised ? .1 + r() * .35 : .004, p = new V3(Math.cos(a) * d, h, Math.sin(a) * d);
        if (raised) t.add('solid', tube([new V3(p.x * .5, -.2, p.z * .5), new V3(p.x * .9, h * .5, p.z * .9), p], .006, 5, 4), { c: col('#5a7a2a'), a: .2, w: .2 });
        t.add('solid', pad(R, raised ? .25 : .05), { m: mx(p.x, p.y, p.z, raised ? (r() - .5) * .4 : 0, r() * TAU, 0), c: leafC, a: .2, r: .35, w: raised ? .25 : .02 }); }
      for (let f = 0; f < 1 + r() * 2; f++) { const a = r() * TAU, d = r() * .3, h = .35 + r() * .35, p = new V3(Math.cos(a) * d, h, Math.sin(a) * d);
        t.add('solid', tube([new V3(p.x * .6, -.2, p.z * .6), new V3(p.x, h * .5, p.z), p], .006, 6, 4), { c: col('#5a7a2a'), a: .2, w: (x, y) => Math.max(0, y) * .5 });
        if (r() < .8) { for (let k = 0; k < 14; k++) { const ring = k < 7 ? 0 : 1; t.add('leaf', leaf(UV.petal, .09 - ring * .015, .055, { segs: 3, rise: 1.25 - ring * .55, droop: .5, fold: .5 }), { m: mx(p.x, p.y, p.z, 0, (k % 7) / 7 * TAU + ring * .45, 0), c: [1, .55, .7, .5], r: .5, w: .3 }); }
          t.add('solid', lathe([[0, 0], [.018, .005], [.022, .02], [0, .022]], 12), { m: mx(p.x, p.y + .01, p.z), c: col('#d8c050'), a: .6, w: .3 }); }
        else t.add('solid', lathe([[0, 0], [.02, .02], [.035, .05], [.03, .055], [0, .056]], 14), { m: mx(p.x, p.y, p.z), c: (x, y, z) => y - p.y > .052 && noise3(x * 600, 0, z * 600) > .6 ? col('#2a2012') : col('#7a8a3a'), a: .5, w: .3 }); }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(4700 + i)), pond = P.world.pond, wl = P.world.waterLevel;
    for (let n = 0; n < 40; n++) { const a = P.rand() * TAU, d = Math.sqrt(P.rand()) * pond.r * .8, x = pond.x + Math.cos(a) * d, z = pond.z + Math.sin(a) * d; if (P.gy(x, z) > wl - .12) continue; P.put(P.pick(T), x, wl, z, P.rand() * TAU, .9 + P.rand() * .4); }
  } },
  // ------------------------------------------------------------------ on trees
  { name: 'trunk orchid', layer: 'far', shadow: false, fn(P) {
    const tints = [[1, 1, 1, .5], [1, .78, .92, .5], [.85, .45, .8, .5], [1, .95, .7, .5]];
    const make = seed => { const r = RNG(seed), t = new Tpl(), tn = tints[seed % 4];
      for (let k = 0; k < 4; k++) t.add('leaf', leaf(UV.strap, .14 + r() * .08, .045, { segs: 4, rise: .2, droop: 1.0, fold: .3 }), { m: mx(0, 0, .01, 0, (k - 1.5) * .7, 0), c: [.8, .95, .8], r: .35, w: .2 });
      for (let k = 0; k < 5; k++) { const a = (k / 5 - .5) * 2.5; t.add('solid', tube([new V3(0, 0, 0), new V3(Math.sin(a) * .06, -.03 - r() * .03, .006), new V3(Math.sin(a) * .1, -.1 - r() * .06, .002)], .0022, 5, 4), { c: col('#b8bca8'), a: .4, r: .7 }); }
      const pts = [new V3(0, .01, .02), new V3((r() - .5) * .05, .12, .07), new V3((r() - .5) * .08, .2, .17), new V3((r() - .5) * .1, .18, .28)], sp = new THREE.CatmullRomCurve3(pts);
      t.add('solid', tube(sp, .0018, 10, 4), { c: col('#4a5a2a'), a: .2, w: .3 });
      for (let k = 0; k < 4 + r() * 3; k++) { const p = sp.getPointAt(Math.min(1, .45 + k * .09)), s = .055 + r() * .015; const g = vcard(UV.orchid, s, s); g.translate(0, -s / 2, .004);
        t.add('leaf', g, { m: mx(p.x, p.y, p.z, (r() - .5) * .4, (r() - .5) * .5, (r() - .5) * .3), c: tn, r: .45, w: .3 }); }
      return t.done(); };
    const T = [0, 1, 2, 3, 4, 5, 6, 7].map(i => make(4800 + i));
    for (let n = 0; n < 70; n++) { const tr = P.tree(['giant', 'mid']); if (!tr) continue; const h = 1.2 + P.rand() * 4.5, a = P.rand() * TAU, p = P.trunkPt(tr, h, a);
      P.put(P.pick(T), p.x - p.nx * .01, p.y, p.z - p.nz * .01, outQ(p.nx, p.nz), 1 + P.rand() * .3); }
  } },
  { name: 'tank bromeliad epiphyte', layer: 'far', shadow: false, fn(P) {
    const make = (seed, red) => { const r = RNG(seed), t = new Tpl(); rosette(t, UV.brom, 14, .3, .07, { r, el0: 1.35, elK: .8, droop: 1.2, c: rr => red ? [1, .5 + rr() * .2, .45] : [.8, .95, .75] });
      t.add('bark', tube([new V3(0, 0, 0), new V3(0, -.04, -.03), new V3(.02, -.1, -.06)], .006, 4, 4), { c: [.6, .55, .45], a: .3 }); return t.done(); };
    const T = [make(1, true), make(2, false), make(3, true)];
    for (let n = 0; n < 55; n++) { const tr = P.tree(['giant', 'mid']); if (!tr) continue; const h = 1.5 + P.rand() * 6, a = P.rand() * TAU, p = P.trunkPt(tr, h, a);
      P.put(P.pick(T), p.x + p.nx * .02, p.y, p.z + p.nz * .02, outQ(p.nx, p.nz, -.55), .6 + P.rand() * .5); }
    for (const tr of P.trees) if (tr.kind === 'giant' && tr.perches) for (const pc of tr.perches) if (P.rand() < .3) P.put(P.pick(T), pc.x, pc.y + .12, pc.z, P.rand() * TAU, .7 + P.rand() * .5);
  } },
  { name: 'passion flower vine', layer: 'far', shadow: false, fn(P) {
    let n = 0; for (const tr of P.trees) { if (tr.kind !== 'mid' || n >= 18 || Math.hypot(tr.x, tr.z) > 70 || P.rand() > .35) continue; n++;
      const t = new Tpl(), pts = [], a0 = P.rand() * TAU, H = 3 + P.rand() * 3, o = new V3(tr.x, tr.gy, tr.z);
      for (let h = .05; h < H; h += .12) { const p = P.trunkPt(tr, h, a0 + h * 1.1); pts.push(new V3(p.x + p.nx * .012 - o.x, p.y - o.y, p.z + p.nz * .012 - o.z)); }
      t.add('solid', tube(pts, .004, pts.length * 2, 4), { c: col('#4a6a26'), a: .2 });
      pts.forEach((p, i) => { if (i < 2) return; const pp = P.trunkPt(tr, p.y, a0 + p.y * 1.1), yaw = Math.atan2(pp.nx, pp.nz);
        if (i % 2 === 0) t.add('leaf', leaf(UV.heart, .08 + P.rand() * .04, .08, { segs: 3, rise: .3, droop: 1.2, fold: .2 }), { m: mx(p.x, p.y, p.z, 0, yaw + (P.rand() - .5) * 1.2, 0), c: [.8, .95, .8], r: .45, w: .3 });
        if (i % 7 === 3) { const g = vcard(UV.passion, .085, .085); g.translate(0, -.04, .01); t.add('leaf', g, { m: mx(p.x + pp.nx * .02, p.y, p.z + pp.nz * .02, -.2, yaw, 0), c: [1, 1, 1], r: .5, w: .3 }); }
        if (i % 9 === 5) t.add('solid', blob(.025, .03, .025, 2, .05, i), { m: mx(p.x + pp.nx * .04, p.y - .05, p.z + pp.nz * .04), c: col(P.rand() < .5 ? '#4a1a3a' : '#8a9a2a'), a: .3, r: .3, w: .2 }); });
      P.put(t.done(), o.x, o.y, o.z, 0); }
  } },
  { name: 'climbing philodendron', layer: 'far', shadow: false, fn(P) {
    let n = 0; for (const tr of P.trees) { if (tr.kind !== 'giant' || n >= 16 || P.rand() > .5) continue; n++;
      const t = new Tpl(), pts = [], a0 = P.rand() * TAU, H = 4 + P.rand() * 5, o = new V3(tr.x, tr.gy, tr.z);
      for (let h = .1; h < H; h += .2) { const a = a0 + Math.sin(h * .8) * .25, p = P.trunkPt(tr, h, a); pts.push({ v: new V3(p.x + p.nx * .02 - o.x, p.y - o.y, p.z + p.nz * .02 - o.z), n: p }); }
      t.add('solid', tube(pts.map(p => p.v), .009, pts.length * 2, 5), { c: col('#4a5a26'), a: .3 });
      pts.forEach((p, i) => { if (i < 2 || i % 2) return; const yaw = Math.atan2(p.n.nx, p.n.nz) + (i % 4 ? .6 : -.6);
        stalkLeaf(t, UV.heart, p.v, yaw, .5, .08, .22 + P.rand() * .12, .2, { pr: .004, rise: .1, droop: 1.3, fold: .2, segs: 4, w: .4, H: 10, c: [.75, .9, .75], r: .35 }); });
      P.put(t.done(), o.x, o.y, o.z, 0); }
  } },
  { name: 'trunk ivy', layer: 'far', shadow: false, fn(P) {
    const mb = new THREE.Matrix4(), X = new V3(), Y = new V3(), Z = new V3();
    let n = 0; for (const tr of P.trees) { if (tr.kind === 'palm' || n >= 26 || P.rand() > .3) continue; n++;
      const t = new Tpl(), o = new V3(tr.x, tr.gy, tr.z);
      for (let s = 0; s < 3; s++) { let a = P.rand() * TAU; const H = 2 + P.rand() * 5, pts = [];
        for (let h = .02; h < H; h += .07) { a += (P.rand() - .5) * .12; const p = P.trunkPt(tr, h, a); pts.push(new V3(p.x + p.nx * .006 - o.x, p.y - o.y, p.z + p.nz * .006 - o.z));
          if (P.rand() < .8) { const L = .04 + P.rand() * .04; Y.set(p.nx, .25, p.nz).normalize(); Z.set(-p.nz * (P.rand() - .5) * 2, 1, p.nx * (P.rand() - .5) * 2).normalize(); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y);
            mb.makeBasis(X, Y, Z).setPosition(p.x + p.nx * .012 - o.x, p.y - o.y, p.z + p.nz * .012 - o.z);
            t.add('leaf', leaf(UV.heart, L, L * .9, { segs: 2, rise: .2, droop: .5, fold: .15 }), { m: mb.clone(), c: [.6, .8, .6], r: .4, w: .1 }); } }
        t.add('solid', tube(pts, .0025, pts.length, 3), { c: col('#4a3a24'), a: .3 }); }
      P.put(t.done(), o.x, o.y, o.z, 0); }
  } },
  { name: 'hanging moss', layer: 'far', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), L = .5 + r() * .9; for (let k = 0; k < 3; k++) { const g = vcard(UV.moss, .25 + r() * .15, L, 4); g.translate(0, -L, 0);
        t.add('leaf', g, { m: mx((r() - .5) * .1, 0, (r() - .5) * .1, 0, k / 3 * Math.PI + r() * .3, 0), c: [.9, .95, .85], r: .8, w: (x, y) => Math.min(1, -y / L) * .9 }); } return t.done(); };
    const T = [0, 1, 2, 3].map(i => make(4900 + i));
    for (const tr of P.trees) { if (tr.kind === 'palm' || !tr.perches) continue; for (const pc of tr.perches) { if (P.rand() > (tr.kind === 'giant' ? .45 : .2)) continue;
      for (let k = 0; k < 2 + P.rand() * 4; k++) P.put(P.pick(T), pc.x + (P.rand() - .5) * 1.2, pc.y - .05, pc.z + (P.rand() - .5) * 1.2, P.rand() * TAU, .8 + P.rand() * .6); } }
  } },
  { name: 'cacao pods', layer: 'near', shadow: false, fn(P) {
    const tints = ['#c89018', '#b84a18', '#6a2030', '#7a9a2a'];
    const make = seed => { const r = RNG(seed), t = new Tpl(), cc = col(tints[seed % 4]);
      const g = lathe([[0, 0], [.02, .015], [.04, .06], [.045, .11], [.035, .16], [.015, .2], [0, .21]], 20); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + .09 * Math.cos(a * 10); p.setX(i, x * k); p.setZ(i, z * k); } g.computeVertexNormals();
      t.add('solid', g, { m: mx(0, -.02, .05, 2.6, 0, 0), c: (x, y, z) => mixc(cc, mulc(cc, .6), smooth(.55, .8, fbm3(x * 40, y * 40, z * 40))), a: .4, r: .4 });
      t.add('bark', tube([new V3(0, 0, 0), new V3(0, -.01, .025), new V3(0, -.02, .05)], .005, 3, 4), { c: [.7, .62, .5], a: 0 });
      for (let k = 0; k < 5; k++) t.add('solid', ico(1, 0), { m: mx((r() - .5) * .05, .05 + r() * .04, .004, 0, 0, 0, .004), c: col('#f0d8d8'), a: .5, r: .5 });
      return t.done(); };
    const T = [0, 1, 2, 3].map(i => make(i));
    let n = 0; for (const tr of P.trees) { if (tr.kind !== 'mid' || n > 40 || P.rand() > .25) continue; n++; const tp = P.pick(T);
      for (let k = 0; k < 3 + P.rand() * 4; k++) { const h = .5 + P.rand() * 1.8, a = P.rand() * TAU, p = P.trunkPt(tr, h, a); P.put(tp, p.x, p.y, p.z, outQ(p.nx, p.nz), .9 + P.rand() * .3); } }
  } },
  { name: 'strangler fig roots', layer: 'far', shadow: true, fn(P) {
    const giants = P.trees.filter(t => t.kind === 'giant').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, 6);
    for (const tr of giants) { const t = new Tpl(), o = new V3(tr.x, tr.gy, tr.z), roots = [], top = 7 + P.rand() * 3;
      for (let k = 0; k < 9; k++) { let a = P.rand() * TAU; const pts = [], rr = .05 + P.rand() * .06;
        for (let h = top - P.rand() * 2; h > .4; h -= .45) { a += (P.rand() - .5) * .35; const p = P.trunkPt(tr, h, a); pts.push(new V3(p.x + p.nx * rr * .8 - o.x, h, p.z + p.nz * rr * .8 - o.z)); }
        if (pts.length < 3) continue; const p0 = P.trunkPt(tr, .2, a), fl = .4 + P.rand() * .6; pts.push(new V3(p0.x + p0.nx * (rr + .1) - o.x, .15, p0.z + p0.nz * (rr + .1) - o.z)); pts.push(new V3(p0.x + p0.nx * (rr + fl) - o.x, P.gy(p0.x + p0.nx * fl, p0.z + p0.nz * fl) - tr.gy - .05, p0.z + p0.nz * (rr + fl) - o.z));
        const g = tube(pts, u => rr * (.5 + u * .7), pts.length * 3, 6), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * rr * 6, uv.getX(i) * top * 1.5);
        t.add('bark', g, { c: [.95, .88, .75], a: .5, r: .85 }); roots.push(pts); }
      for (let k = 0; k < 8 && roots.length > 1; k++) { const A = roots[Math.floor(P.rand() * roots.length)], B = roots[Math.floor(P.rand() * roots.length)]; if (A === B) continue; const i = Math.floor(P.rand() * Math.min(A.length, B.length) * .8);
        const pa = A[i], pb = B[Math.min(B.length - 1, i + 1)]; if (pa.distanceTo(pb) > 1.6) continue; const mid = pa.clone().lerp(pb, .5); const d = Math.hypot(mid.x, mid.z); mid.x *= 1 + .08 / d; mid.z *= 1 + .08 / d;
        t.add('bark', tube([pa, mid, pb], .035, 6, 5), { c: [.95, .88, .75], a: .4 }); }
      P.put(t.done(), o.x, o.y, o.z, 0); }
  } },
  { name: 'surface roots', layer: 'far', shadow: true, fn(P) {
    let n = 0; for (const tr of P.trees) { if (tr.kind === 'palm' || n >= 60) continue; if (Math.hypot(tr.x, tr.z) > 70 && P.rand() > .3) continue; n++;
      const t = new Tpl(), o = new V3(tr.x, tr.gy, tr.z), giant = tr.kind === 'giant';
      for (let k = 0; k < (giant ? 6 : 4); k++) { const a = P.rand() * TAU, p0 = P.trunkPt(tr, .1, a), L = (giant ? 2.5 : 1.2) + P.rand() * (giant ? 3 : 1.8), R0 = giant ? .09 : .045, pts = [];
        let x = p0.x - p0.nx * .1, z = p0.z - p0.nz * .1, d = a;
        for (let i = 0; i <= 9; i++) { const u = i / 9; d += (P.rand() - .5) * .35; if (i) { x += Math.cos(d) * L / 9; z += Math.sin(d) * L / 9; } const y = P.gy(x, z) - tr.gy + R0 * (1 - u * .7) * (.2 + .9 * Math.abs(Math.sin(u * 5 + k))) - (u > .85 ? .05 : 0) + (i === 0 ? .1 : 0); pts.push(new V3(x - o.x, y, z - o.z)); }
        const g = tube(pts, u => R0 * (1 - u * .8), 18, 6), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * R0 * 8, uv.getX(i) * L * 1.6);
        t.add('bark', g, { c: [.8, .72, .62], a: .6, r: .9 }); }
      P.put(t.done(), o.x, o.y, o.z, 0); }
  } },
];
