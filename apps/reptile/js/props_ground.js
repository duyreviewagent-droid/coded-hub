// props.js kinds: forest-floor debris, nests, hives, bones, mounds, ants, webs, dew. Each def: { name, layer, shadow, late?, fn(P) }.
import * as THREE from 'three';
import { RNG } from './tex.js';
import { CELL, cellUV } from './props_tex.js';
import { V3, Tpl, col, mixc, mulc, noise3, fbm3, lathe, tube, blob, ico, sphere, leaf, card, vcard, wedge, mx, mxDir } from './props_geo.js';
import { ellSurf } from './props_stone.js';

const TAU = Math.PI * 2, UV = {}; for (const k in CELL) UV[k] = cellUV(CELL[k]);
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const BONE = (x, y, z, nx, ny) => mixc(col('#b0a486'), col('#6a5a40'), Math.min(1, Math.max(0, -ny * .5 + (fbm3(x * 40, y * 40, z * 40) - .45) * 1.6)));
const DRY = [[.62, .36, .14], [.75, .5, .2], [.48, .3, .14], [.82, .64, .3], [.55, .46, .2], [.4, .26, .12]].map(c => c.map(v => v * .55));

// cylinder-like grid: radius rf(a, y), top height top(a); inward=true flips the winding (inner walls)
function cylGrid(rf, top, J = 10, A = 28, inward = false, y0 = -.12) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= J; j++) for (let i = 0; i <= A; i++) { const a = i / A * TAU, tp = top(a), y = y0 + (tp - y0) * j / J, r = rf(a, y); pos.push(Math.cos(a) * r, y, Math.sin(a) * r); uv.push(a * 1.6 * .5, y * 1.6); }
  for (let j = 0; j < J; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + 1, c = a + A + 1, d = c + 1; if (inward) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// polar cap between radius fraction r0..1 of rf at heights hf(a, k) (k 0 centre .. 1 rim)
function capGrid(rf, hf, K = 5, A = 28, r0 = 0) {
  const pos = [], idx = [];
  for (let k = 0; k <= K; k++) for (let i = 0; i <= A; i++) { const a = i / A * TAU, f = r0 + (1 - r0) * k / K, y = hf(a, f), r = rf(a, y) * f; pos.push(Math.cos(a) * r, y, Math.sin(a) * r); }
  for (let k = 0; k < K; k++) for (let i = 0; i < A; i++) { const a = k * (A + 1) + i, b = a + 1, c = a + A + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const woodTop = (x, y, z) => { const d = Math.hypot(x, z); return mixc(mixc(col('#6e5a42'), col('#54432f'), (Math.sin(d * 140) * .5 + .5) * .5), col('#3a2614'), smooth(.25, 0, d) * .7); };
function mossCushion(t, x, y, z, s, r) { t.add('solid', blob(s, s * .3, s * (.8 + r() * .4), 2, .35, r() * 30, 3, -.2), { m: mx(x, y, z, 0, r() * TAU, 0), c: (X, Y, Z) => mixc(col('#26380c'), col('#46581a'), fbm3(X * 30, Y * 30, Z * 30)), a: 1, r: .95 }); }

export default [
  // ------------------------------------------------------------------ stumps (walkable)
  { name: 'mossy stump', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), h = .7 + r() * 1.5, nR = 4 + Math.floor(r() * 3), ph = r() * TAU;
      const top = a => h * (1 - .22 * fbm3(Math.cos(a) * 1.5 + seed, Math.sin(a) * 1.5, 0) - .2 * Math.max(0, Math.sin(a * 2 + ph)) ** 6);
      const rf = (a, y) => (1 + .55 * Math.exp(-Math.max(0, y) / .22) + .5 * Math.max(0, Math.cos(a * nR + ph)) ** 4 * Math.exp(-Math.max(0, y) / .35)) * (1 + .05 * Math.sin(a * 13 + y * 7));
      t.add('bark', cylGrid(rf, top, 12, 32), { c: [.8, .72, .62], a: .9, r: .9 });
      t.add('solid', capGrid(rf, (a, f) => h * .78 + (top(a) - h * .78) * f * f, 5, 32), { c: woodTop, a: .9, r: .9 });
      for (let k = 0; k < 2 + r() * 3; k++) { const a = r() * TAU, d = r() * .6; mossCushion(t, Math.cos(a) * d, h * .8, Math.sin(a) * d, .25 + r() * .25, r); }
      t.H = h; return t.done(); };
    const T = [0, 1, 2, 3, 4].map(i => make(1200 + i));
    for (let n = 0; n < 34; n++) { const s = P.spot(.9, { near: .7, minR: 4 }); if (!s) continue;
      const R = .18 + P.rand() * .32, yaw = P.rand() * TAU, tp = P.pick(T); P.put(tp, s.x, s.y, s.z, yaw, R);
      const hh = s.y + R * tp.H * .86;
      P.world.addSurface({ x: s.x, z: s.z, r: R * 1.05, h: (px, pz) => Math.hypot(px - s.x, pz - s.z) < R * 1.05 ? hh : -Infinity });
      if (R > .28) P.world.addCollider(s.x, s.z, R * .5);
      P.remember('stump', { x: s.x, z: s.z, r: R, y: hh, base: s.y });
    }
  } },
  { name: 'hollow stump', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), h = 1 + r() * 1.3, ph = r() * TAU, nR = 5;
      const top = a => Math.max(.12, h * (1 - .3 * fbm3(Math.cos(a) * 2 + seed, Math.sin(a) * 2, 0)) - h * .95 * Math.exp(-(((((a - ph) % TAU) + TAU) % TAU - Math.PI) ** 2) / .12) * 0 - h * .9 * Math.exp(-((Math.atan2(Math.sin(a - ph), Math.cos(a - ph))) ** 2) / .08));
      const ro = (a, y) => (1 + .4 * Math.exp(-Math.max(0, y) / .25) + .45 * Math.max(0, Math.cos(a * nR + ph * 2)) ** 4 * Math.exp(-Math.max(0, y) / .3)) * (1 + .05 * Math.sin(a * 11 + y * 6));
      const ri = (a, y) => .74 + .04 * Math.sin(a * 7 + y * 9);
      t.add('bark', cylGrid(ro, top, 12, 36), { c: [.78, .7, .6], a: .85, r: .9 });
      t.add('solid', cylGrid(ri, a => top(a) - .02, 8, 36, true), { c: (x, y) => mixc(col('#2a1a0e'), col('#5a3e24'), smooth(-.1, 1.2, y)), a: 1, r: 1 });
      t.add('solid', capGrid((a, y) => ro(a, y), (a, f) => top(a) - (1 - f) * .03, 2, 36, .72), { c: col('#6e5232'), a: .9, r: .95 });
      const fl = new THREE.CircleGeometry(.74, 20); fl.rotateX(-Math.PI / 2); fl.translate(0, .02, 0); t.add('solid', fl, { c: col('#1e140c'), a: 1, r: 1 });
      for (let k = 0; k < 2; k++) { const a = ph + Math.PI + (r() - .5) * 2; mossCushion(t, Math.cos(a) * .9, top(a) - .02, Math.sin(a) * .9, .18 + r() * .12, r); }
      t.H = h; return t.done(); };
    const T = [0, 1, 2].map(i => make(1300 + i));
    for (let n = 0; n < 12; n++) { const s = P.spot(1.2, { near: .7, minR: 6 }); if (!s) continue;
      const R = .35 + P.rand() * .3, yaw = P.rand() * TAU, tp = P.pick(T); P.put(tp, s.x, s.y, s.z, yaw, R);
      const hh = s.y + R * tp.H * .85; P.world.addSurface({ x: s.x, z: s.z, r: R * 1.2, h: (px, pz) => { const d = Math.hypot(px - s.x, pz - s.z); return d > R * .74 && d < R * 1.15 ? hh : -Infinity; } });
      P.remember('stump', { x: s.x, z: s.z, r: R, y: hh, base: s.y, hollow: true });
    }
  } },
  // ------------------------------------------------------------------ wood debris
  { name: 'broken branch', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), L = 1.2 + r() * 1.6, R0 = .03 + r() * .035, pts = [];
      for (let i = 0; i <= 6; i++) { const u = i / 6; pts.push(new V3(u * L, R0 * (1 - u * .4) + Math.sin(u * 3) * .02 * (r() - .3), (r() - .5) * .12)); }
      const bt = (g, rad, len) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * rad * TAU * 1.6, uv.getX(i) * len * 1.6); return g; };
      const curve = new THREE.CatmullRomCurve3(pts);
      t.add('bark', bt(tube(curve, u => R0 * (1 - u * .55), 14, 8), R0, L), { c: [.72, .64, .55], a: .6, r: .9 });
      const sp = new THREE.ConeGeometry(R0 * .95, R0 * 2.2, 8, 1, true); sp.rotateZ(Math.PI / 2); sp.translate(-R0 * 1.0, R0, 0);
      t.add('solid', sp, { c: col('#b09068'), a: .9 });
      for (let k = 0; k < 2 + r() * 3; k++) { const u = .25 + r() * .6, p0 = curve.getPointAt(u), side = r() < .5 ? -1 : 1, bl = L * (.25 + r() * .3), up = r() < .35 ? .25 + r() * .3 : .02;
        const p2 = p0.clone().add(new V3(bl * .7, up * bl, side * bl * .7)), p1 = p0.clone().lerp(p2, .5).add(new V3(0, up * .1, side * .05));
        const r1 = R0 * (1 - u * .55) * .6; t.add('bark', bt(tube([p0, p1, p2], v => r1 * (1 - v * .7), 6, 5), r1, bl), { c: [.7, .62, .52], a: .5, r: .9 });
        if (r() < .6) { const p3 = p2.clone().add(new V3(bl * .3, up * .3, -side * bl * .2)); t.add('bark', bt(tube([p1, p1.clone().lerp(p3, .5), p3], r1 * .4, 4, 4), r1 * .4, bl * .5), { c: [.7, .62, .52], a: .3 }); } }
      t.r = L / 2; return t.done(); };
    const T = [0, 1, 2, 3, 4, 5].map(i => make(1400 + i));
    for (let n = 0; n < 70; n++) { const s = P.spot(1, { near: .75, maxR: 55 }); if (!s) continue; const yaw = P.rand() * TAU; P.put(P.pick(T), s.x, s.y - .01, s.z, P.gq(s.x, s.z, yaw, .9), .8 + P.rand() * .5);
      P.remember('branch', { x: s.x, z: s.z, yaw, y: s.y }); }
  } },
  { name: 'twigs', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 3 + r() * 4; k++) { const L = .06 + r() * .3, R = .0015 + r() * .005, a = r() * TAU, cx = (r() - .5) * .3, cz = (r() - .5) * .3;
        const d = new V3(Math.cos(a), 0, Math.sin(a)), p0 = new V3(cx, R, cz), p2 = p0.clone().addScaledVector(d, L), p1 = p0.clone().lerp(p2, .5).add(new V3((r() - .5) * .02, R * .5, (r() - .5) * .02));
        const g = tube([p0, p1, p2], u => R * (1 - u * .5), 5, 5), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * .05 + seed, uv.getX(i) * L * 1.6);
        t.add('bark', g, { c: r() < .5 ? [.6, .5, .4] : [.85, .72, .55], a: .2, r: .9 });
        if (r() < .5) { const p3 = p1.clone().add(new V3(Math.cos(a + .7) * L * .4, R, Math.sin(a + .7) * L * .4)); t.add('bark', tube([p1, p1.clone().lerp(p3, .5), p3], R * .5, 3, 4), { c: [.65, .55, .42], a: .2 }); } }
      return t.done(); };
    const T = [0, 1, 2, 3, 4, 5, 6, 7].map(i => make(1500 + i));
    for (let n = 0; n < 380; n++) { const s = P.spot(.15, { near: .85, maxR: 50 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .001, s.z, P.gq(s.x, s.z, P.rand() * TAU), .8 + P.rand() * .5); }
  } },
  { name: 'dry leaf pile', layer: 'near', shadow: false, fn(P) {
    const cells = [UV.heart, UV.spray, UV.strap, UV.paddle, UV.heart];
    const make = seed => { const r = RNG(seed), t = new Tpl(), R = .25 + r() * .3, H = .04 + r() * .08, n = 50 + Math.floor(r() * 40);
      for (let k = 0; k < n; k++) { const a = r() * TAU, d = Math.sqrt(r()) * R, y = H * (1 - (d / R) ** 2) * (k / n) + .002, L = .05 + r() * .09, c = cells[(r() * cells.length) | 0];
        t.add('leaf', leaf(c, L, L * (c === UV.strap ? .35 : .6), { segs: 2, rise: (r() - .5) * .4, droop: (r() - .3) * .8, fold: .2 + r() * .3 }), { m: mx(Math.cos(a) * d, y, Math.sin(a) * d, (r() - .5) * .5, r() * TAU, (r() - .5) * .6), c: [...DRY[(r() * DRY.length) | 0], 1], r: .8 }); }
      return t.done(); };
    const T = [0, 1, 2, 3, 4, 5].map(i => make(1600 + i));
    for (let n = 0; n < 150; n++) { const s = P.spot(.4, { near: .8, maxR: 55 }); if (!s) continue; P.put(P.pick(T), s.x, s.y, s.z, P.gq(s.x, s.z, P.rand() * TAU), .8 + P.rand() * .5); }
  } },
  { name: 'woody seed pods', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), L = .15 + r() * .2, ns = 4 + Math.floor(r() * 4), pts = [];
      for (let i = 0; i <= 8; i++) { const u = i / 8; pts.push(new V3(u * L, 0, Math.sin(u * Math.PI) * L * (.1 + r() * .1))); }
      const g = tube(pts, u => .012 * Math.min(1, u * 8, (1 - u) * 8) * (1 + .22 * Math.abs(Math.sin(u * Math.PI * ns))), 24, 6); g.scale(1, .45, 1); g.translate(0, .006, 0);
      t.add('solid', g, { c: (x, y, z) => mixc(col('#3a2414'), col('#6a4426'), fbm3(x * 40, y * 40, z * 40)), a: .6, r: .45 });
      if (r() < .5) for (let k = 0; k < ns; k++) t.add('solid', blob(.007, .004, .008, 1, .1, k), { m: mx(L * (k + .5) / ns + .02, .012, .015, 0, 0, 0), c: col('#5a3418'), a: .3, r: .3 });
      return t.done(); };
    const T = [0, 1, 2, 3].map(i => make(1700 + i));
    for (let n = 0; n < 60; n++) { const tr = P.tree(['giant', 'mid']); if (!tr) continue; for (let k = 0; k < 2 + P.rand() * 3; k++) { const s = P.spot(.1, { cx: tr.x, cz: tr.z, rmin: tr.r + .5, rmax: tr.r + 5 }); if (s) P.put(P.pick(T), s.x, s.y, s.z, P.gq(s.x, s.z, P.rand() * TAU), .8 + P.rand() * .4); } }
  } },
  { name: 'seed cones', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), H = .06 + r() * .05, R = H * .32, N = 46;
      t.add('solid', lathe([[0, 0], [R * .5, H * .05], [R * .6, H * .5], [R * .3, H * .95], [0, H]], 8), { c: col('#4a3018'), a: .5 });
      for (let i = 0; i < N; i++) { const u = (i + .5) / N, y = H * u, rr = R * Math.pow(Math.sin(Math.PI * Math.min(.97, u * .9 + .05)), .6), a = i * 2.39996;
        const g = wedge(R * .55, R * .12, rr * .9 + R * .25); const d = new V3(Math.cos(a), .45 - u * .3, Math.sin(a)).normalize();
        t.add('solid', g, { m: mxDir(new V3(Math.cos(a) * rr * .3, y, Math.sin(a) * rr * .3), d, 0), c: (x, yy) => mixc(col('#5a3a1c'), col('#9a7444'), Math.min(1, Math.hypot(x, yy - y, 0) / (rr + .001))), a: .8, r: .7 }); }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(1800 + i));
    for (let n = 0; n < 55; n++) { const tr = P.tree(['mid', 'giant']); if (!tr) continue; for (let k = 0; k < 2 + P.rand() * 3; k++) { const s = P.spot(.06, { cx: tr.x, cz: tr.z, rmin: tr.r + .3, rmax: tr.r + 4 }); if (!s) continue;
      P.put(P.pick(T), s.x, s.y + .018, s.z, new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - .2, P.rand() * TAU, 0, 'YXZ')), .8 + P.rand() * .5); } }
  } },
  { name: 'coconuts', layer: 'far', shadow: true, fn(P) {
    const husk = (x, y, z) => mixc(col('#4a3220'), col('#7a5a36'), fbm3(x * 30, y * 90, z * 30));
    const make = (green, split) => { const t = new Tpl(); const g = blob(.1, .12, .1, 2, .04, green ? 3 : 7, 2); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x); const k = 1 + .06 * Math.cos(a * 3); p.setX(i, x * k); p.setZ(i, z * k); if (y > .08) { p.setY(i, y + (y - .08) * .3); } }
      g.computeVertexNormals();
      if (split) { const sh = lathe([[0, -.1], [.07, -.09], [.1, -.04], [.105, 0], [.09, 0], [.085, -.035], [.05, -.07], [0, -.075]], 20); t.add('solid', sh, { m: mx(0, .1, 0), c: (x, y) => y > .095 ? col('#e8e2d0') : husk(x, y, 0), a: .9, r: .7 }); }
      else t.add('solid', g, { c: green ? (x, y, z) => mixc(col('#4e6a1c'), col('#7a8a2a'), fbm3(x * 20, y * 20, z * 20)) : husk, a: green ? .3 : 1, r: green ? .35 : .95 });
      return t.done(); };
    const T = [make(false), make(false), make(true), make(false, true)];
    for (const tr of P.trees.filter(t => t.kind === 'palm')) {
      for (let k = 0; k < 2 + P.rand() * 4; k++) { const s = P.spot(.12, { cx: tr.x, cz: tr.z, rmin: .5, rmax: 3 }); if (!s) continue;
        P.put(P.pick(T), s.x, s.y + .07, s.z, new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 * (P.rand() < .7 ? 1 : 0) + (P.rand() - .5) * .4, P.rand() * TAU, 0, 'YXZ')), .9 + P.rand() * .3); }
      const top = tr.perches && tr.perches[0]; if (top) for (let k = 0; k < 2 + P.rand() * 3; k++) { const a = P.rand() * TAU; P.put(T[2], top.x + Math.cos(a) * .2, top.y - .25 - P.rand() * .2, top.z + Math.sin(a) * .2, new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, a, .3)), 1); }
    }
  } },
  { name: 'fallen fruit', layer: 'near', shadow: false, fn(P) {
    const T = [];
    { const t = new Tpl(); t.add('solid', lathe([[0, 0], [.03, .006], [.042, .03], [.04, .055], [.025, .08], [.004, .09], [0, .092]], 16), { m: mx(0, 0, 0, Math.PI / 2, 0, 0), c: (x, y, z) => mixc(mixc(col('#7a8a20'), col('#d8a020'), smooth(-.02, .06, z)), col('#c84a18'), smooth(.4, .7, fbm3(x * 30, y * 30, z * 30)) * smooth(.02, .07, z)), a: .25, r: .4 }); T.push(t.done()); } // mango
    { const t = new Tpl(); t.add('solid', lathe([[0, 0], [.012, .002], [.02, .012], [.018, .025], [.008, .033], [.003, .04], [0, .041]], 12), { c: (x, y, z) => mixc(col('#3a1e2a'), col('#6a3a4a'), fbm3(x * 80, y * 80, z * 80)), a: .4, r: .5 }); T.push(t.done()); } // fig
    { const t = new Tpl(); t.add('solid', blob(.022, .02, .022, 2, .04, 4), { c: (x, y, z) => mixc(col('#d89a18'), col('#e8c040'), fbm3(x * 60, y * 60, z * 60)), a: .3, r: .35 }); T.push(t.done()); } // yellow plum
    { const t = new Tpl(); const g = new THREE.SphereGeometry(.024, 14, 8, 0, TAU, 0, Math.PI * .6); t.add('solid', g, { m: mx(0, .006, 0, Math.PI, 0, 0), c: col('#b8301a'), a: .3, r: .35 });
      const c = new THREE.CircleGeometry(.0195, 14); c.rotateX(-Math.PI / 2); c.translate(0, .013, 0); t.add('solid', c, { c: (x, y, z) => mixc(col('#f0a040'), col('#e8d0a0'), smooth(.012, .002, Math.hypot(x, z))), a: .8, r: .5 }); T.push(t.done()); } // half-eaten
    for (let n = 0; n < 70; n++) { const tr = P.tree(['mid']); if (!tr) continue; const ki = Math.floor(P.rand() * 3);
      for (let k = 0; k < 3 + P.rand() * 6; k++) { const s = P.spot(.06, { cx: tr.x, cz: tr.z, rmin: tr.r + .3, rmax: tr.r + 4 }); if (!s) continue; const tp = P.rand() < .15 ? T[3] : T[ki];
        P.put(tp, s.x, s.y + (tp === T[2] ? .015 : 0), s.z, P.gq(s.x, s.z, P.rand() * TAU), .8 + P.rand() * .4); } }
  } },
  { name: 'acorns', layer: 'near', shadow: false, fn(P) {
    const cap = (x, y, z) => mixc(col('#4a3a24'), col('#8a7450'), fbm3(x * 400, y * 400, z * 400));
    const mk = (withNut, withCap) => { const t = new Tpl();
      if (withNut) t.add('solid', lathe([[0, 0], [.008, .002], [.0105, .01], [.0095, .018], [.006, .024], [.001, .029], [0, .03]], 14), { c: (x, y) => mixc(col('#7a4a1e'), col('#a87a3a'), smooth(.0, .02, y)), a: .3, r: .35 });
      if (withCap) t.add('solid', lathe([[0, .012], [.008, .011], [.0118, .016], [.0122, .02], [.011, .022], [.002, .023], [0, .021]], 14), { m: withNut ? mx(0, -.012, 0) : mx(0, .011, 0, Math.PI, 0, 0), c: cap, a: 1, r: .9 });
      return t.done(); };
    const T = [mk(true, true), mk(true, true), mk(true, false), mk(false, true)];
    for (let n = 0; n < 70; n++) { const tr = P.tree(['mid']); if (!tr) continue;
      for (let k = 0; k < 3 + P.rand() * 5; k++) { const s = P.spot(.03, { cx: tr.x, cz: tr.z, rmin: tr.r + .2, rmax: tr.r + 3.5 }); if (!s) continue; const tp = P.pick(T);
        P.put(tp, s.x, s.y + (tp === T[3] ? 0 : .01), s.z, tp === T[3] ? P.gq(s.x, s.z, 0) : new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 + (P.rand() - .5) * .3, P.rand() * TAU, 0, 'YXZ')), .9 + P.rand() * .3); } }
  } },
  { name: 'fallen palm frond', layer: 'far', shadow: false, fn(P) {
    const make = (seed, dry) => { const r = RNG(seed), t = new Tpl(), L = 2 + r() * 1.4;
      t.add('leaf', leaf(UV.frond, L, .9 + r() * .3, { segs: 10, rise: .08, droop: .16, fold: -.3, curl: .2 }), { m: mx(0, .03, .2), c: dry ? [...DRY[(r() * 4) | 0], 1] : [.8, .85, .6, .5], r: .8 });
      const pts = []; for (let i = 0; i <= 6; i++) { const u = i / 6; pts.push(new V3(0, .02 + Math.sin(u * 2) * .08 * (1 - u), u * (L + .2))); }
      t.add('solid', tube(pts, u => .022 * (1 - u * .8) + (u < .1 ? .02 * (1 - u * 10) : 0), 12, 6), { c: dry ? col('#7a6040') : col('#6a7a3a'), a: .5, r: .8 });
      return t.done(); };
    const T = [make(1, true), make(2, true), make(3, true), make(4, false)];
    for (const tr of P.trees.filter(t => t.kind === 'palm')) for (let k = 0; k < 1 + P.rand() * 3; k++) { const s = P.spot(.3, { cx: tr.x, cz: tr.z, rmin: .4, rmax: 3 }); if (!s) continue;
      P.put(P.pick(T), s.x, s.y, s.z, P.gq(s.x, s.z, Math.atan2(s.x - tr.x, s.z - tr.z) + (P.rand() - .5), .9), .8 + P.rand() * .3); }
  } },
  // ------------------------------------------------------------------ remains
  { name: 'snail shells', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), turns = 3.2 + r() * 1, pts = [], N = 70, R1 = .012 + r() * .004, kk = Math.log(R1 / .0012) / (turns * TAU);
      for (let i = 0; i <= N; i++) { const u = i / N, a = u * turns * TAU, R = R1 * Math.exp(kk * (a - turns * TAU)); pts.push(new V3(Math.cos(a) * R, -R * 1.1 * (1 + u * .4), Math.sin(a) * R)); }
      const band = r(), c0 = col(['#d8c8a0', '#c8a870', '#e8dcc0'][(r() * 3) | 0]), c1 = col(['#5a3a1e', '#3a2414', '#7a4a20'][(r() * 3) | 0]);
      const g = tube(new THREE.CatmullRomCurve3(pts), u => .0011 + R1 * .62 * Math.exp(kk * (u * turns * TAU - turns * TAU)), N, 7);
      t.add('solid', g, { c: (x, y, z, nx, ny, nz, u, v) => { const b = Math.abs(((v + band) % 1) - .5) < .08 ? 1 : 0; return mixc(mixc(c0, c1, b * .85), mulc(c0, .7), (Math.sin(u * 300) * .5 + .5) * .25); }, a: .2, r: .3 });
      return t.done(); };
    const T = [0, 1, 2, 3, 4].map(i => make(1900 + i));
    for (let n = 0; n < 130; n++) { const s = P.spot(.05, { near: .85, maxR: 45 }); if (!s) continue; P.put(P.pick(T), s.x, s.y + .008, s.z, new THREE.Quaternion().setFromEuler(new THREE.Euler(P.rand() * 1.4, P.rand() * TAU, P.rand() * 1.4)), .7 + P.rand() * .6); }
  } },
  { name: 'feathers', layer: 'near', shadow: false, fn(P) {
    const tints = [[.45, .03, .02], [.05, .14, .45], [.42, .32, .02], [.06, .22, .06], [.2, .16, .11], [.4, .4, .38], [.1, .09, .08]].map(c => c.map(v => v * 1.3));
    const T = [0, 1, 2, 3].map(i => { const r = RNG(2000 + i), L = .06 + r() * .2; return new Tpl().add('leaf', leaf(UV.feather, L, L * .32, { segs: 4, rise: .15, droop: .25, fold: .06, twist: (r() - .5) * .4 }), { m: mx(0, .003, -L / 2), c: [1, 1, 1, 1], r: .6 }).done(); });
    for (let n = 0; n < 110; n++) { const s = P.spot(.1, { near: .85, maxR: 45 }); if (!s) continue; const tn = P.pick(tints);
      for (let k = 0; k < 1 + P.rand() * 3; k++) { const x = s.x + (P.rand() - .5) * .4, z = s.z + (P.rand() - .5) * .4; P.put(P.pick(T), x, P.gy(x, z), z, P.gq(x, z, P.rand() * TAU), .8 + P.rand() * .5, tn); } }
  } },
  { name: 'scattered bones', layer: 'near', shadow: false, fn(P) {
    const longBone = (L, R) => { const g = tube([new V3(0, 0, 0), new V3(L * .5, R * .2, 0), new V3(L, 0, 0)], u => R * (1 + 1.1 * Math.exp(-((u / .07) ** 2)) + 1.1 * Math.exp(-(((1 - u) / .07) ** 2))) * (1 + .1 * Math.sin(u * 20)), 16, 8); return g; };
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 3 + r() * 5; k++) { const a = r() * TAU, d = r() * .45, x = Math.cos(a) * d, z = Math.sin(a) * d, ty = r();
        if (ty < .4) { const L = .12 + r() * .2, R = L * .06, yw = r() * TAU; t.add('solid', longBone(L, R), { m: mx(x, R * 1.6, z, 0, yw, 0), c: BONE, a: .8, r: .7 });
          for (const e of [0, L]) t.add('solid', blob(R * 2.1, R * 1.8, R * 2.3, 1, .2, k + e), { m: mx(x, R * 1.6, z, 0, yw, 0).multiply(mx(e, 0, 0)), c: BONE, a: .8, r: .7 }); }
        else if (ty < .8) { const L = .14 + r() * .12, pts = []; for (let i = 0; i <= 6; i++) { const u = i / 6; pts.push(new V3(Math.sin(u * 2) * L * .6, .006, -Math.cos(u * 2) * L * .6 + L * .3)); }
          const g = tube(pts, u => .006 * (1 - u * .5), 10, 6); g.scale(1, .6, 1); t.add('solid', g, { m: mx(x, 0, z, 0, r() * TAU, 0), c: BONE, a: .8, r: .7 }); }
        else { t.add('solid', blob(.014, .012, .012, 1, .2, k), { m: mx(x, .012, z), c: BONE, a: .9 }); for (const dd of [[0, 1, 0], [1, .2, 0], [-1, .2, 0]]) t.add('solid', tube([new V3(x, .012, z), new V3(x + dd[0] * .025, .012 + dd[1] * .025, z)], u => .004 * (1 - u * .6), 2, 4), { c: BONE, a: .9 }); } }
      return t.done(); };
    const T = [0, 1, 2, 3].map(i => make(2100 + i));
    for (let n = 0; n < 22; n++) { const s = P.spot(.6, { near: .6 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .004, s.z, P.gq(s.x, s.z, P.rand() * TAU), .9 + P.rand() * .3); P.remember('bones', s); }
  } },
  { name: 'animal skull', layer: 'far', shadow: true, fn(P) {
    const t = new Tpl();
    t.add('solid', blob(.065, .06, .08, 3, .06, 2), { m: mx(0, .065, -.02), c: BONE, a: .7, r: .65 });
    t.add('solid', tube([new V3(0, .07, .02), new V3(0, .055, .12), new V3(0, .04, .21)], u => .045 * (1 - u * .48), 10, 12), { m: new THREE.Matrix4().makeScale(1, .8, 1), c: BONE, a: .7, r: .65 });
    for (const s of [-1, 1]) {
      t.add('solid', blob(.022, .02, .02, 2, .1, s), { m: mx(s * .048, .085, .055), c: col('#120c08'), a: 0, r: 1 });
      t.add('solid', tube([new V3(s * .05, .05, -.03), new V3(s * .075, .05, .03), new V3(s * .045, .045, .1)], .008, 8, 5), { c: BONE, a: .7 });
      t.add('solid', tube([new V3(s * .03, .035, .15), new V3(s * .055, .045, .17), new V3(s * .07, .085, .15)], u => .009 * (1 - u * .85), 8, 6), { c: col('#c8bc9c'), a: .3, r: .4 });
      t.add('solid', blob(.007, .005, .006, 1, .1, s + 3), { m: mx(s * .012, .04, .215), c: col('#120c08'), a: 0, r: 1 });
    }
    for (let k = 0; k < 8; k++) t.add('solid', new THREE.BoxGeometry(.008, .012, .01), { m: mx((k < 4 ? -1 : 1) * .026, .018, .07 + (k % 4) * .025), c: col('#d8cca8'), a: .5 });
    const jaw = tube([new V3(-.05, .01, -.03), new V3(-.035, .008, .12), new V3(0, .008, .2), new V3(.035, .008, .12), new V3(.05, .01, -.03)], .007, 20, 6); jaw.scale(1, 1.6, 1);
    t.add('solid', jaw, { m: mx(.18, 0, .05, 0, .8, 0), c: BONE, a: .8 });
    const T = t.done();
    const spots = (P.rec.bones || []).slice(0, 8).map(b => ({ x: b.x + .3, z: b.z + .2 }));
    for (let n = 0; n < 6; n++) { const s = P.spot(.4, { near: .5 }); if (s) spots.push(s); }
    for (const s of spots) P.put(T, s.x, P.gy(s.x, s.z) - .005, s.z, P.gq(s.x, s.z, P.rand() * TAU, .8), 1 + P.rand() * .3);
  } },
  { name: 'turtle shell', layer: 'far', shadow: true, fn(P) {
    const C = [[0, .95, 0]]; for (let i = -2; i <= 2; i++) C.push([0, .9 - Math.abs(i) * .1, i * .36]);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) C.push([s * .62, .62, -.55 + i * .37]);
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; C.push([Math.cos(a) * .97, .14, Math.sin(a) * .97]); }
    const shell = (x, y, z, nx, ny) => { if (ny < -.6) return mixc(col('#b89a60'), col('#8a6a3a'), fbm3(x * 30, y * 30, z * 30) * .6);
      const X = x / .16, Y = y / .09, Z = z / .2; let d1 = 9, d2 = 9; for (const c of C) { const d = Math.hypot(X - c[0], Y - c[1], Z - c[2]); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
      const seam = smooth(0, .07, d2 - d1), ring = Math.sin(d1 * 70) * .5 + .5;
      return mixc(col('#1a120a'), mixc(mixc(col('#9a7438'), col('#4e3818'), smooth(.05, .4, d1)), col('#5a4422'), ring * .3), seam); };
    const g = blob(.16, .09, .2, 4, .03, 5, 1.2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < .01) p.setY(i, .01 + p.getY(i) * .05); g.computeVertexNormals();
    const T = new Tpl().add('solid', g, { c: shell, a: .6, r: .72 }).done();
    for (let n = 0; n < 12; n++) { const s = P.spot(.4, { near: .7 }); if (!s) continue; const yaw = P.rand() * TAU, sc = .9 + P.rand() * .4, flip = P.rand() < .25;
      if (flip) P.put(T, s.x, s.y + .1 * sc, s.z, new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI - .2, yaw, .1, 'YXZ')), sc);
      else { P.put(T, s.x, s.y - .01, s.z, P.gq(s.x, s.z, yaw, .9), sc); ellSurf(P, s.x, s.y, s.z, .16 * sc, .1 * sc, .2 * sc, yaw, .95); } }
  } },
  // ------------------------------------------------------------------ mounds & insects
  { name: 'termite mound', layer: 'far', shadow: true, fn(P) {
    const clay = (x, y, z) => mixc(mixc(col('#6a4228'), col('#9a6440'), fbm3(x * 6, y * 1.5, z * 6)), col('#4a3020'), smooth(.55, .8, noise3(x * 30, y * 8, z * 30)) * .5);
    const spire = (H, R, seed) => { const pr = []; for (let i = 0; i <= 14; i++) { const u = i / 14; pr.push([R * Math.pow(1 - u, .9) * (1 + .15 * Math.sin(u * 17 + seed)) + .03 * (1 - u), H * u]); } pr.unshift([0, -.1]); pr.push([0, H + .02]);
      const g = lathe(pr, 18); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = (fbm3(x * 5 + seed, y * 3, z * 5) - .5) * .25; p.setXYZ(i, x * (1 + n), y, z * (1 + n)); } g.computeVertexNormals(); return g; };
    const make = seed => { const r = RNG(seed), t = new Tpl(), H = 1.3 + r() * 1.3;
      t.add('solid', spire(H, .5 + r() * .15, seed), { c: clay, a: 1, r: 1 });
      for (let k = 0; k < 2 + r() * 3; k++) { const a = r() * TAU, d = .2 + r() * .2, h = H * (.3 + r() * .4); t.add('solid', spire(h, .22 + r() * .1, seed + k), { m: mx(Math.cos(a) * d, 0, Math.sin(a) * d, (r() - .5) * .3, 0, (r() - .5) * .3), c: clay, a: 1, r: 1 }); }
      t.add('solid', blob(.85, .35, .85, 2, .3, seed, 1.5, -.2), { m: mx(0, -.05, 0), c: clay, a: 1, r: 1 });
      t.H = H; return t.done(); };
    const T = [0, 1, 2].map(i => make(2200 + i));
    for (let n = 0; n < 10; n++) { const s = P.spot(1.2, { near: .5, minR: 10 }); if (!s) continue; const tp = P.pick(T), sc = .8 + P.rand() * .4;
      P.put(tp, s.x, s.y, s.z, P.rand() * TAU, sc); P.world.addCollider(s.x, s.z, .35 * sc);
      const H = tp.H * sc, R = .85 * sc; P.world.addSurface({ x: s.x, z: s.z, r: R, h: (px, pz) => { const d = Math.hypot(px - s.x, pz - s.z) / R; return d < 1 ? s.y + Math.max(.3 * sc * (1 - d * d), H * Math.pow(Math.max(0, 1 - d * 1.6), 1.2)) : -Infinity; } }); }
  } },
  { name: 'ant hill', layer: 'far', shadow: false, fn(P) {
    const soil = (x, y, z) => mixc(col('#4e3a28'), col('#7a5e40'), fbm3(x * 90, y * 90, z * 90));
    const make = seed => { const r = RNG(seed), t = new Tpl(), R = .3 + r() * .15, H = .1 + r() * .1;
      const pr = []; for (let i = 0; i <= 10; i++) { const u = i / 10; pr.push([R * (1 - u), H * Math.pow(1 - u * u, .8) * (1 - .03 * u) ]); } pr.unshift([R * 1.15, -.02]); pr.reverse();
      const g = lathe(pr.map(([a, b]) => [a, b]).reverse(), 26); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setY(i, y + (fbm3(x * 12 + seed, 0, z * 12) - .5) * .03 * Math.min(1, y * 30)); } g.computeVertexNormals();
      t.add('solid', g, { c: soil, a: 1, r: 1 });
      for (let k = 0; k < 3 + r() * 4; k++) { const a = r() * TAU, d = R * (.1 + r() * .5), y = H * (1 - (d / R) ** 2) * .95; t.add('solid', blob(.012 + r() * .008, .006, .012, 1, .2, k), { m: mx(Math.cos(a) * d, y, Math.sin(a) * d), c: col('#0a0705'), a: 0, r: 1 }); }
      for (let k = 0; k < 14; k++) { const a = r() * TAU, d = R * (.2 + r() * .9), y = Math.max(0, H * (1 - (d / R) ** 2)) + .002; t.add('leaf', card(UV.petal, .012, .016, .2), { m: mx(Math.cos(a) * d, y, Math.sin(a) * d, (r() - .5) * .5, r() * TAU, 0), c: [.35, .6, .2, .5], r: .7 }); }
      t.R = R; return t.done(); };
    const T = [0, 1, 2].map(i => make(2300 + i)); P.rec.anthill = [];
    for (let n = 0; n < 14; n++) { const s = P.spot(.6, { near: .75, maxR: 50, minR: 3 }); if (!s) continue; const tp = P.pick(T), sc = .9 + P.rand() * .3; P.put(tp, s.x, s.y, s.z, P.rand() * TAU, sc);
      P.rec.anthill.push({ x: s.x, z: s.z, r: tp.R * sc }); }
  } },
  { name: 'leafcutter ant trails', layer: 'near', shadow: false, fn(P) {
    // ant model (metres, facing +z); leaf bit marked with uv.x = 1 (only drawn on ants heading home)
    const parts = [], addP = (g, c, leafy = 0) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals();
      const n = g.attributes.position.count, cc = col(c), ca = new Float32Array(n * 3), uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { ca.set(cc, i * 3); uv[i * 2] = leafy; } g.setAttribute('color', new THREE.BufferAttribute(ca, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); parts.push(g); };
    const el = (sx, sy, sz, x, y, z) => { const g = new THREE.SphereGeometry(1, 8, 6); g.scale(sx, sy, sz); g.translate(x, y, z); return g; };
    addP(el(.0019, .0016, .0024, 0, .0022, -.0038), '#4a2010'); addP(el(.0009, .0009, .0018, 0, .0021, 0), '#6a2e14'); addP(el(.0017, .0014, .0015, 0, .0024, .0028), '#5a2810');
    for (const s of [-1, 1]) { for (let k = 0; k < 3; k++) { const z0 = -.0008 + k * .0009, pts = [new V3(s * .0005, .002, z0), new V3(s * .0028, .0032, z0 + (k - 1) * .001), new V3(s * .0045, 0, z0 + (k - 1) * .0024)]; addP(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 3, .00022, 3), '#4a2010'); }
      addP(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(s * .0006, .003, .0038), new V3(s * .0016, .0045, .005), new V3(s * .0026, .0035, .0068)]), 3, .00015, 3), '#3a1808'); }
    const lb = new THREE.PlaneGeometry(.009, .008); lb.rotateY(.3); lb.rotateX(-.2); lb.translate(0, .0075, .0035); const lb2 = lb.clone(); lb2.rotateY(Math.PI); addP(lb, '#4e7a22', 1); addP(lb2, '#466e1e', 1);
    const g = new THREE.BufferGeometry(); const all = { position: [], normal: [], color: [], uv: [] };
    for (const p of parts) for (const k in all) all[k].push(...p.attributes[k].array);
    g.setAttribute('position', new THREE.Float32BufferAttribute(all.position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(all.normal, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(all.color, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(all.uv, 2));
    P._antGeo = g;
    for (const h of P.rec.anthill || []) {
      let best = null, bd = 1e9; for (const t of P.trees) { const d = Math.hypot(t.x - h.x, t.z - h.z); if (d > 3 && d < 14 && d < bd) { bd = d; best = t; } }
      if (!best) continue; const a0 = Math.atan2(h.z - best.z, h.x - best.x), end = P.trunkPt(best, 0, a0), pts = [];
      const N = Math.max(6, Math.round(bd * 1.2)); for (let i = 0; i <= N; i++) { const u = i / N, x = h.x + (end.x + end.nx * .05 - h.x) * u, z = h.z + (end.z + end.nz * .05 - h.z) * u, w = Math.sin(u * Math.PI) * .6;
        const px = -(end.z - h.z) / bd, pz = (end.x - h.x) / bd, o = (P.rand() - .5) * w; pts.push(new V3(x + px * o, 0, z + pz * o)); }
      P.addAntTrail(pts); P.cur.count++; (P.spots['leafcutter ant trails'] || (P.spots['leafcutter ant trails'] = [])).push([pts[2].x, P.gy(pts[2].x, pts[2].z), pts[2].z, .04]);
    }
  } },
  { name: 'wild beehive', layer: 'far', shadow: true, fn(P) {
    const bees = (x, y, z) => { const n = noise3(x * 120, y * 120, z * 120), m = fbm3(x * 20, y * 20, z * 20); return n > .62 ? col('#c89a3a') : n < .3 ? col('#1a120a') : mixc(col('#4a3418'), col('#7a5a24'), m); };
    const make = seed => { const t = new Tpl(); const g = blob(.42, .34, .07, 3, .1, seed, 2, -.6); g.rotateZ(Math.PI); t.add('solid', g, { c: bees, a: 1, r: .55 });
      const comb = blob(.4, .3, .03, 2, .05, seed + 1, 2, -.6); comb.rotateZ(Math.PI); comb.translate(0, .02, 0); t.add('solid', comb, { c: col('#d8b040'), a: .8, r: .4 }); return t.done(); };
    const T = [make(1), make(2)];
    let n = 0; for (const tr of P.trees) { if (n >= 12 || !tr.perches || tr.kind === 'palm') continue; if (P.rand() > (tr.kind === 'giant' ? .3 : .05)) continue;
      const pc = tr.perches[Math.floor(P.rand() * tr.perches.length)], br = tr.kind === 'giant' ? .18 : .07; P.put(P.pick(T), pc.x, pc.y - br - .01, pc.z, P.rand() * TAU, .8 + P.rand() * .6); n++; }
  } },
  { name: 'tree hole', layer: 'far', shadow: false, fn(P) {
    const t = new Tpl(); const rim = new THREE.TorusGeometry(.1, .04, 8, 20); rim.scale(1, 1.5, .8); const uv = rim.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1, uv.getY(i) * .3);
    t.add('bark', rim, { c: [.7, .62, .55], a: .3 });
    let cav = new THREE.SphereGeometry(.105, 14, 8, 0, TAU, 0, Math.PI / 2); cav.rotateX(-Math.PI / 2); cav.scale(-1, 1.5, 1.4); cav.deleteAttribute('normal'); cav.computeVertexNormals();
    t.add('solid', cav, { c: (x, y, z) => mixc(col('#070504'), col('#2a1c10'), smooth(-.12, .02, z)), a: .2, r: 1 });
    const T = t.done();
    for (let n = 0; n < 40; n++) { const tr = P.tree(['giant', 'mid']); if (!tr) continue; const h = .5 + P.rand() * 3.5, a = P.rand() * TAU, p = P.trunkPt(tr, h, a);
      const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 0, 1), new V3(p.nx, 0, p.nz)); P.put(T, p.x - p.nx * .03, p.y, p.z - p.nz * .03, q, tr.kind === 'giant' ? 1.4 + P.rand() * .8 : .8 + P.rand() * .4);
      P.remember('hole', p); }
  } },
  // ------------------------------------------------------------------ late: things that sit on other props / plants
  { name: 'bird nest', layer: 'far', shadow: false, late: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), R = .075, D = .05;
      t.add('solid', lathe([[0, .005], [R * .7, .01], [R * .95, D * .7], [R * 1.05, D], [R * .8, D * .95], [R * .65, D * .4], [0, D * .25]], 18), { c: (x, y, z) => mixc(col('#4a3820'), col('#7a6440'), fbm3(x * 200, y * 200, z * 200)), a: 1, r: 1 });
      for (let k = 0; k < 70; k++) { const a0 = r() * TAU, a1 = a0 + .8 + r() * 1.2, y0 = D * (.2 + r() * .8), y1 = D * (.2 + r() * .8), rr = R * (.85 + r() * .3), pts = [];
        for (let i = 0; i <= 4; i++) { const u = i / 4, a = a0 + (a1 - a0) * u, y = y0 + (y1 - y0) * u; pts.push(new V3(Math.cos(a) * rr * (1 + Math.sin(u * 3) * .05), y, Math.sin(a) * rr)); }
        t.add('solid', tube(pts, .0018 + r() * .0016, 5, 3), { c: col(['#6a5232', '#8a7048', '#4a3a22', '#a89060'][(r() * 4) | 0]), a: .4, r: .95 }); }
      const ne = 2 + Math.floor(r() * 3), eg = (x, y, z) => noise3(x * 600, y * 600, z * 600) > .72 ? col('#4a3a2a') : col('#b8d0c4');
      for (let k = 0; k < ne; k++) { const a = k / ne * TAU + r(); t.add('solid', lathe([[0, 0], [.009, .002], [.0115, .01], [.009, .02], [.004, .025], [0, .026]], 12), { m: mx(Math.cos(a) * .022, D * .3, Math.sin(a) * .022, Math.PI / 2 - .3, a, 0), c: eg, a: .1, r: .35 }); }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(2400 + i)); const spots = [];
    for (const b of (P.rec.shrub || [])) if (P.rand() < .25) spots.push({ x: b.x + (P.rand() - .5) * .2, y: b.y + b.h * .55, z: b.z + (P.rand() - .5) * .2 });
    for (const tr of P.trees) if (tr.kind === 'mid' && tr.perches && P.rand() < .15) { const pc = tr.perches[Math.floor(P.rand() * tr.perches.length)]; spots.push({ x: pc.x, y: pc.y + .05, z: pc.z }); }
    for (let n = 0; n < 5; n++) { const s = P.spot(.2, { near: .8, maxR: 35 }); if (s) spots.push({ x: s.x, y: s.y - .005, z: s.z, g: true }); }
    for (const s of spots) P.put(P.pick(T), s.x, s.y, s.z, s.g ? P.gq(s.x, s.z, P.rand() * TAU, 1) : P.rand() * TAU, .9 + P.rand() * .4);
  } },
  { name: 'spider web with dew', layer: 'near', shadow: false, late: true, fn(P) {
    const g = new THREE.PlaneGeometry(1, 1, 2, 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -(1 - (p.getX(i) * 2) ** 2) * (1 - (p.getY(i) * 2) ** 2) * .06);
    g.computeVertexNormals(); const T = new Tpl().add('web', g, { c: [1, 1, 1], r: .3, w: (x, y) => .25 * (1 - (x * 2) ** 2 * (y * 2) ** 2) }).done();
    for (let n = 0; n < 70; n++) {
      const useTree = P.rand() < .4;
      if (useTree) { const tr = P.tree(['giant', 'mid']); if (!tr) continue; const sz = .3 + P.rand() * .4, a = P.rand() * TAU, p0 = P.trunkPt(tr, sz * .6 + P.rand() * .8, a);
        const yaw = Math.atan2(-p0.nz, p0.nx), q = new THREE.Quaternion().setFromEuler(new THREE.Euler((P.rand() - .5) * .3, yaw, 0, 'YXZ'));
        P.put(T, p0.x + p0.nx * sz * .5, p0.y, p0.z + p0.nz * sz * .5, q, sz);
      } else { const s = P.spot(.2, { near: .85, maxR: 40 }); if (!s) continue; const sz = .14 + P.rand() * .3;
        P.put(T, s.x, s.y + sz * .5 + .04 + P.rand() * .2, s.z, new THREE.Quaternion().setFromEuler(new THREE.Euler((P.rand() - .5) * .5, P.rand() * TAU, (P.rand() - .5) * .3, 'YXZ')), sz); }
    }
  } },
  { name: 'dew drops', layer: 'near', shadow: false, late: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(); for (let k = 0; k < 5 + r() * 8; k++) { const a = r() * TAU, d = Math.sqrt(r()) * .12, s = .0007 + r() * r() * .0028;
        t.add('solid', ico(1, 1), { m: mx(Math.cos(a) * d, s * .6, Math.sin(a) * d, 0, 0, 0, new V3(s, s * .8, s)), c: col('#a8bcc4'), a: 0, r: .02 }); } return t.done(); };
    const T = [0, 1, 2, 3].map(i => make(2500 + i)), list = [];
    for (const m of (P.rec.moss || [])) if (P.rand() < .4) list.push(m);
    for (const c of (P.rec.clover || [])) if (P.rand() < .5) list.push({ x: c.x, z: c.z, y: c.y + .045 });
    for (let n = 0; n < 40; n++) { const s = P.spot(.1, { near: .9, maxR: 35 }); if (s) list.push(s); }
    for (const s of list) P.put(P.pick(T), s.x, (s.y ?? P.gy(s.x, s.z)), s.z, P.rand() * TAU, 1);
  } },
];
