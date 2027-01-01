// props.js kinds: 12 fungi. Each def: { name, layer, shadow, fn(P) }.
import * as THREE from 'three';
import { RNG } from './tex.js';
import { V3, Tpl, col, mixc, mulc, noise3, fbm3, lathe, tube, blob, ico, mx } from './props_geo.js';

const TAU = Math.PI * 2;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// one mushroom (stem + cap [+ ring, warts]) added to template t at (x,0,z) with tilt/yaw.
// shapes: dome, flat (parasol/umbo), bell (inkcap), funnel (chanterelle)
function mush(t, o) {
  const { H, sr, capR, capH, shape = 'dome', r } = o, M = mx(o.x || 0, 0, o.z || 0, o.tilt || 0, o.yaw || 0, o.roll || 0);
  const stem = lathe([[0, -.004], [sr * 1.5, -.002], [sr * (o.bulb || 1.4), H * .08], [sr * 1.05, H * .3], [sr * .9, H * .97], [sr * .6, H + .001], [0, H + .002]], o.seg || 10);
  t.add('solid', stem, { m: M.clone(), c: o.cs || ((x, y, z) => col('#a49c88')), a: o.bump ?? .6, r: o.rs ?? .7, e: (o.e || 0) * .4 });
  const pr = [];
  if (shape === 'bell') { pr.push([sr * 1.15, H - capH * .55], [capR * .9, H - capH * .74]); for (let i = 0; i <= 8; i++) { const th = i / 8 * Math.PI / 2; pr.push([capR * Math.pow(Math.cos(th), .55), H - capH * .74 + capH * Math.sin(th)]); } }
  else if (shape === 'funnel') { pr.push([sr * 1.05, H - capH * .7], [capR * .85, H - capH * .08], [capR, H]); for (let i = 1; i <= 6; i++) { const v = i / 6; pr.push([capR * (1 - v) * (1 - v * .02), H + capH * .05 - capH * .45 * (1 - (1 - v) ** 2)]); } }
  else { const fl = shape === 'flat'; pr.push([sr * .9, H], [capR * .6, H - capH * .08], [capR * .97, H - capH * .14]);
    for (let i = 0; i <= 9; i++) { const th = i / 9 * Math.PI / 2, s = Math.sin(th); pr.push([capR * Math.cos(th), H - capH * .12 + (fl ? capH * (Math.pow(s, .35) * .45 + .55 * Math.exp(-((Math.cos(th) / .22) ** 2))) : capH * 1.12 * Math.pow(s, .8))]); } }
  const capG = lathe(pr, o.seg ? o.seg + 3 : 16);
  if (o.wave) { const p = capG.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) / capR, a = Math.atan2(z, x), k = 1 + o.wave * Math.sin(a * 5 + (o.ph || 0)) * d * d * d; p.setX(i, x * k); p.setZ(i, z * k); p.setY(i, p.getY(i) + o.wave * .4 * capR * Math.sin(a * 4 + 1) * d * d); } capG.computeVertexNormals(); }
  const Mi = M.clone().invert();
  t.add('solid', capG, { m: M.clone(), c: (x, y, z, nx, ny, nz) => { const lp = new V3(x, y, z).applyMatrix4(Mi), d = Math.hypot(lp.x, lp.z) / capR; const ln = new V3(nx, ny, nz).transformDirection(Mi);
      return (ln.y < -.25 && shape !== 'bell') ? (o.gill || col('#aca594')) : o.ct(d, lp.y - H, ln.y, lp); }, a: o.bump ?? .6, r: o.rc ?? .55, e: o.e || 0 });
  if (o.ring) t.add('solid', lathe([[sr * .98, H * .62], [sr * 2, H * .55], [sr * 1.9, H * .57], [sr * 1.02, H * .68]], 10), { m: M.clone(), c: o.ringC || col('#c0bbac'), a: .4, r: .8 });
  if (o.warts) for (let k = 0; k < o.warts; k++) { const th = .15 + r() * 1.25, a = r() * TAU, s = Math.sin(th), rr = capR * Math.cos(th) * .96, y = H - capH * .12 + capH * 1.12 * Math.pow(s, .8) + .001, w = capR * (.05 + r() * .06);
    t.add('solid', ico(1, 0), { m: M.clone().multiply(mx(Math.cos(a) * rr, y, Math.sin(a) * rr, r(), r(), r(), new V3(w, w * .55, w))), c: col('#b0a999'), a: .8, r: .8 }); }
}
// shelf (half disc, +x outward). o: {R, th, bands(d)->col, under}
function shelf(t, m, R, th, top, wave = 0, under = col('#c8bc9c')) {
  const g = lathe([[0, -th * .6], [R * .6, -th * .5], [R, -th * .1], [R * 1.01, th * .15], [R * .7, th * .6], [R * .3, th], [0, th * 1.1]], 9, 0, Math.PI);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(x, z), d = Math.hypot(x, z) / R; p.setX(i, x * .75); p.setY(i, p.getY(i) + wave * R * Math.sin(a * 6) * d * d - d * d * R * .12); } g.computeVertexNormals();
  t.add('solid', g, { m, c: (x, y, z, nx, ny, nz) => ny < -.3 ? under : top(Math.hypot(x - m.elements[12], z - m.elements[14]) / R), a: .7, r: .7 });
}

export default [
  { name: 'fly agaric', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), young = seed % 3 === 0, capR = .035 + r() * .03;
      mush(t, { r, H: .06 + r() * .08, sr: capR * .22, capR, capH: capR * (young ? .8 : .4), ring: true, warts: 14 + Math.floor(r() * 10), tilt: (r() - .5) * .15,
        ct: d => mixc(mixc(col('#a8120a'), col('#c42410'), d), col('#d8641e'), smooth(.8, 1, d)), cs: (x, y) => mixc(col('#a9a391'), col('#b8ab8c'), smooth(.02, 0, y)), bump: .4, rc: .35 });
      return t.done(); };
    const T = [0, 1, 2, 3, 4, 5].map(i => make(5000 + i));
    for (let n = 0; n < 55; n++) { const tr = P.tree(['mid', 'giant']); if (!tr) continue; const c = P.spot(.1, { cx: tr.x, cz: tr.z, rmin: tr.r * 2 + .8, rmax: tr.r * 2 + 5 }); if (!c) continue;
      for (let k = 0; k < 1 + P.rand() * 3; k++) { const x = c.x + (P.rand() - .5) * .3, z = c.z + (P.rand() - .5) * .3; P.put(P.pick(T), x, P.gy(x, z) - .003, z, P.gq(x, z, P.rand() * TAU, .5), .8 + P.rand() * .5); } }
  } },
  { name: 'chanterelle cluster', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 4 + r() * 5; k++) { const a = r() * TAU, d = r() * .06, capR = .015 + r() * .02;
        mush(t, { r, x: Math.cos(a) * d, z: Math.sin(a) * d, H: .025 + r() * .03, sr: capR * .3, capR, capH: capR * .7, shape: 'funnel', wave: .12, ph: r() * 9, tilt: (r() - .5) * .5, yaw: r() * TAU, bulb: 1,
          ct: d2 => mixc(col('#c8841c'), col('#e8aa38'), d2), cs: () => col('#d89a34'), gill: col('#d8962c'), bump: .5, rc: .6, seg: 9 }); }
      return t.done(); };
    const T = [0, 1, 2, 3].map(i => make(5100 + i));
    for (let n = 0; n < 60; n++) { const s = P.spot(.1, { near: .85, maxR: 45 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .002, s.z, P.gq(s.x, s.z, P.rand() * TAU, .7), .9 + P.rand() * .4); }
  } },
  { name: 'puffballs', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 2 + r() * 4; k++) { const a = r() * TAU, d = r() * .05, R = .012 + r() * .018, old = r() < .25;
        const g = lathe([[0, 0], [R * .4, 0], [R * .85, R * .5], [R, R * .95], [R * .75, R * 1.55], [R * .2, R * 1.75], [0, R * 1.76]], 14);
        t.add('solid', g, { m: mx(Math.cos(a) * d, -.002, Math.sin(a) * d, (r() - .5) * .3, r() * TAU, 0), c: (x, y, z) => old ? mixc(col('#a08060'), col('#6a5038'), noise3(x * 300, y * 300, z * 300)) : mixc(col('#a8a08c'), col('#a89878'), smooth(R * 1.6, 0, y) * .6 + noise3(x * 500, y * 500, z * 500) * .35), a: 1, r: .85 });
        if (old) t.add('solid', ico(1, 0), { m: mx(Math.cos(a) * d, R * 1.7, Math.sin(a) * d, 0, 0, 0, new V3(R * .25, R * .08, R * .25)), c: col('#1a140c'), a: 0, r: 1 }); }
      return t.done(); };
    const T = [0, 1, 2, 3].map(i => make(5200 + i));
    for (let n = 0; n < 60; n++) { const s = P.spot(.1, { near: .85, maxR: 45 }); if (!s) continue; P.put(P.pick(T), s.x, s.y, s.z, P.gq(s.x, s.z, P.rand() * TAU, .7), .9 + P.rand() * .4); }
  } },
  { name: 'shaggy inkcaps', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 3 + r() * 3; k++) { const a = r() * TAU, d = r() * .05, capR = .013 + r() * .008, inky = r() < .4;
        mush(t, { r, x: Math.cos(a) * d, z: Math.sin(a) * d, H: .05 + r() * .05, sr: capR * .45, capR, capH: capR * (3.2 + r()), shape: 'bell', tilt: (r() - .5) * .2, yaw: r() * TAU,
          ct: (dd, y, ny, lp) => { const v = y / (capR * 3.6); if (inky && v < -.55) return col('#141010'); const sc = noise3(lp.x * 700, lp.y * 250, lp.z * 700); return mixc(sc > .6 ? col('#8a7050') : mixc(col('#aca699'), col('#bcb098'), sc), col('#8a6a42'), smooth(.05, .25, v)); }, bump: 1, rc: .75, seg: 10 }); }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(5300 + i));
    for (let n = 0; n < 40; n++) { const s = P.spot(.1, { near: .85, maxR: 45 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .002, s.z, P.gq(s.x, s.z, P.rand() * TAU, .5), .9 + P.rand() * .4); }
  } },
  { name: 'bolete', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), capR = .035 + r() * .035;
      mush(t, { r, H: capR * (1.1 + r() * .5), sr: capR * .38, bulb: 1.9, capR, capH: capR * .6, tilt: (r() - .5) * .2, gill: col('#b8a848'),
        ct: d => mixc(col('#6a3e1e'), col('#8a5a30'), d * .6), cs: (x, y, z) => mixc(col('#aca080'), col('#a89068'), noise3(x * 400, y * 400, z * 400) * .7), bump: .7, rc: .5 });
      return t.done(); };
    const T = [0, 1, 2, 3].map(i => make(5400 + i));
    for (let n = 0; n < 50; n++) { const s = P.spot(.1, { near: .85, maxR: 50 }); if (!s) continue; for (let k = 0; k < 1 + P.rand() * 2; k++) { const x = s.x + (P.rand() - .5) * .2, z = s.z + (P.rand() - .5) * .2; P.put(P.pick(T), x, P.gy(x, z) - .004, z, P.gq(x, z, P.rand() * TAU, .5), .8 + P.rand() * .5); } }
  } },
  { name: 'parasol mushroom', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), capR = .07 + r() * .06;
      mush(t, { r, H: .18 + r() * .14, sr: .008, bulb: 2.6, capR, capH: capR * .5, shape: 'flat', ring: true, ringC: col('#aca38c'), tilt: (r() - .5) * .1,
        ct: (d, y, ny, lp) => { const a = Math.atan2(lp.z, lp.x), sc = noise3(Math.cos(a) * d * 30, Math.sin(a) * d * 30, 0) > .55 && d > .25; return d < .22 ? col('#5a3a20') : sc ? col('#7a5a3a') : col('#b3a996'); },
        cs: (x, y, z) => mixc(col('#aca38c'), col('#6a5038'), (Math.sin(y * 260 + noise3(x * 500, y * 60, z * 500) * 4) > .3 ? .7 : 0)), bump: .7, rc: .7, seg: 14 });
      return t.done(); };
    const T = [0, 1, 2].map(i => make(5500 + i));
    for (let n = 0; n < 26; n++) { const s = P.spot(.15, { near: .7 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .005, s.z, P.gq(s.x, s.z, P.rand() * TAU, .3), .9 + P.rand() * .3); }
  } },
  { name: 'scarlet elf cups', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 3 + r() * 6; k++) { const a = r() * TAU, d = r() * .08, R = .007 + r() * .012;
        const g = lathe([[0, 0], [R * .2, 0], [R * .3, R * .3], [R * .75, R * .65], [R, R * 1.05], [R * .94, R * 1.12], [R * .6, R * .8], [R * .2, R * .55], [0, R * .5]], 14);
        const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), aa = Math.atan2(z, x); p.setY(i, p.getY(i) + Math.sin(aa * 5 + k) * R * .08 * (Math.hypot(x, z) / R)); } g.computeVertexNormals();
        t.add('solid', g, { m: mx(Math.cos(a) * d, -.001, Math.sin(a) * d, (r() - .5) * .6, r() * TAU, (r() - .5) * .6), c: (x, y, z, nx, ny, nz) => (ny > .2 && y > R * .45) ? col('#c0100c') : col('#b99386'), a: .4, r: .3 }); }
      t.add('bark', tube([new V3(-.08, .004, -.02), new V3(0, .005, 0), new V3(.09, .004, .03)], .004, 5, 5), { c: [.6, .5, .4], a: .5 });
      return t.done(); };
    const T = [0, 1, 2].map(i => make(5600 + i));
    for (let n = 0; n < 55; n++) { const s = P.spot(.1, { near: .85, maxR: 45 }); if (!s) continue; P.put(P.pick(T), s.x, s.y, s.z, P.gq(s.x, s.z, P.rand() * TAU, 1), .9 + P.rand() * .4); }
  } },
  { name: 'coral fungus', layer: 'near', shadow: false, fn(P) {
    const cols = [['#d88a48', '#f0c070'], ['#e8dcc8', '#f8f2e8'], ['#c87a9a', '#e8b0c8'], ['#d8b030', '#f0d870']];
    const make = seed => { const r = RNG(seed), t = new Tpl(), [c0, c1] = cols[seed % 4].map(col), H = .06 + r() * .05;
      const grow = (p, d, len, rad, lvl) => { const e = p.clone().addScaledVector(d, len); t.add('solid', tube([p, p.clone().lerp(e, .5).add(new V3((r() - .5) * .004, 0, (r() - .5) * .004)), e], u => rad * (1 - u * .3), 2, 4), { c: (x, y) => mixc(c0, c1, Math.min(1, y / H)), a: .7, r: .7 });
        if (lvl > 2 || rad < .0015) { t.add('solid', ico(1, 0), { m: mx(e.x, e.y, e.z, 0, 0, 0, rad * .8), c: c1, a: .7, r: .7 }); return; }
        for (let k = 0; k < 2 + (r() < .4 ? 1 : 0); k++) { const nd = d.clone().add(new V3((r() - .5) * .9, .3, (r() - .5) * .9)).normalize(); grow(e, nd, len * (.7 + r() * .2), rad * .72, lvl + 1); } };
      for (let k = 0; k < 3; k++) grow(new V3((r() - .5) * .02, -.003, (r() - .5) * .02), new V3((r() - .5) * .3, 1, (r() - .5) * .3).normalize(), H * .3, .006, 0);
      return t.done(); };
    const T = [0, 1, 2, 3].map(i => make(5700 + i));
    for (let n = 0; n < 45; n++) { const s = P.spot(.1, { near: .85, maxR: 45 }); if (!s) continue; P.put(P.pick(T), s.x, s.y, s.z, P.gq(s.x, s.z, P.rand() * TAU, .6), .8 + P.rand() * .5); }
  } },
  { name: 'honey fungus cluster', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 9 + r() * 7; k++) { const a = (r() - .5) * 2.4, d = .01 + r() * .04, capR = .012 + r() * .016;
        mush(t, { r, x: Math.sin(a) * d * .3, z: Math.cos(a) * d, H: .03 + r() * .05, sr: capR * .18, capR, capH: capR * .45, tilt: .3 + r() * .5, yaw: a, ring: r() < .5, ringC: col('#b9ac8c'),
          ct: d2 => mixc(col('#7a4a1c'), col('#c8903c'), smooth(.1, .8, d2)), cs: (x, y) => mixc(col('#6a4a28'), col('#d8c090'), smooth(0, .05, y)), bump: .6, rc: .5, seg: 7 }); }
      return t.done(); };
    const T = [0, 1, 2].map(i => make(5800 + i));
    for (let n = 0; n < 32; n++) { const tr = P.tree(['giant', 'mid']); if (!tr) continue; const a = P.rand() * TAU, p = P.trunkPt(tr, .02, a);
      P.put(P.pick(T), p.x + p.nx * .02, P.gy(p.x, p.z) - .005, p.z + p.nz * .02, Math.atan2(p.nx, p.nz), 1 + P.rand() * .3); }
  } },
  { name: 'bracket fungus', layer: 'near', shadow: false, fn(P) {
    const bands = [['#5a3a1e', '#9a7a4a', '#e8dcc0'], ['#6a5a3a', '#a89470', '#f0e8d0'], ['#c86a1a', '#e89a3a', '#f0d080']];
    const make = seed => { const r = RNG(seed), t = new Tpl(), bb = bands[seed % 3].map(col);
      for (let k = 0; k < 2 + r() * 3; k++) { const R = (.08 + r() * .1) * (1 - k * .15); shelf(t, mx(0, k * .055 + r() * .02, (r() - .5) * .06, 0, -Math.PI / 2, 0), R, .02 + R * .22, d => mixc(mixc(bb[0], bb[1], (Math.sin(d * 40) * .5 + .5) * .7 + d * .3), bb[2], smooth(.88, 1, d)), .03); }
      return t.done(); };
    const T = [0, 1, 2, 3, 4, 5].map(i => make(5900 + i));
    for (let n = 0; n < 60; n++) { const tr = P.tree(['giant', 'mid']); if (!tr) continue; const h = .3 + P.rand() * 2.5, a = P.rand() * TAU, p = P.trunkPt(tr, h, a);
      P.put(P.pick(T), p.x - p.nx * .01, p.y, p.z - p.nz * .01, Math.atan2(p.nx, p.nz), .8 + P.rand() * .5); }
  } },
  { name: 'turkey tail', layer: 'near', shadow: false, fn(P) {
    const zb = ['#3a2a20', '#7a6650', '#6a5e50', '#b8a888', '#2a2018', '#8a7a62', '#6a4e34'].map(col);
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 6 + r() * 6; k++) { const R = .018 + r() * .02; shelf(t, mx((r() - .5) * .02, (r() - .5) * .08, (r() - .5) * .1, (r() - .5) * .3, -Math.PI / 2 + (r() - .5) * .5, 0), R, .002, d => d > .93 ? col('#b9b3a0') : zb[Math.floor(d * 9 + seed) % zb.length], .08, col('#aca38c')); }
      return t.done(); };
    const T = [0, 1, 2, 3].map(i => make(6000 + i)), list = [];
    for (const s of P.rec.stump || []) for (let k = 0; k < 1; k++) { const a = P.rand() * TAU; list.push({ x: s.x + Math.cos(a) * s.r * 1.02, z: s.z + Math.sin(a) * s.r * 1.02, y: s.base + (s.y - s.base) * (.3 + P.rand() * .5), yaw: Math.atan2(Math.cos(a), Math.sin(a)) }); }
    for (const b of P.rec.branch || []) if (P.rand() < .5) list.push({ x: b.x + Math.cos(b.yaw) * .5, z: b.z - Math.sin(b.yaw) * .5, y: b.y + .05, yaw: P.rand() * TAU });
    for (let n = 0; n < 20; n++) { const tr = P.tree(['mid']); if (!tr) continue; const a = P.rand() * TAU, p = P.trunkPt(tr, .1 + P.rand() * .6, a); list.push({ x: p.x, z: p.z, y: p.y, yaw: Math.atan2(p.nx, p.nz) }); }
    for (const s of list) P.put(P.pick(T), s.x, s.y, s.z, s.yaw, .9 + P.rand() * .4);
  } },
  { name: 'glowing mycena', layer: 'near', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl();
      for (let k = 0; k < 7 + r() * 6; k++) { const a = r() * TAU, d = Math.sqrt(r()) * .05, capR = .003 + r() * .004;
        mush(t, { r, x: Math.cos(a) * d, z: Math.sin(a) * d, H: .012 + r() * .025, sr: .0007, bulb: 1.2, capR, capH: capR * 1.4, shape: 'bell', tilt: (r() - .5) * .6, yaw: r() * TAU,
          ct: () => col('#8ad070'), cs: () => col('#a8c890'), gill: col('#7ae060'), bump: .2, rc: .4, rs: .5, e: .55, seg: 5 }); }
      return t.done(); };
    const T = [0, 1, 2, 3].map(i => make(6100 + i)), list = [];
    for (const s of P.rec.stump || []) { const a = P.rand() * TAU; if (P.rand() < .5) list.push({ x: s.x + Math.cos(a) * s.r * .5, z: s.z + Math.sin(a) * s.r * .5, y: s.y - .01, q: 0 }); else list.push({ x: s.x + Math.cos(a + 2) * s.r * 1.15, z: s.z + Math.sin(a + 2) * s.r * 1.15, y: s.base, q: 0 }); }
    for (const b of P.rec.branch || []) if (P.rand() < .25) list.push({ x: b.x + Math.cos(b.yaw) * .3, z: b.z - Math.sin(b.yaw) * .3, y: b.y, q: 0 });
    for (let n = 0; n < 18; n++) { const tr = P.tree(['giant']); if (!tr) continue; const p = P.trunkPt(tr, .02, P.rand() * TAU); list.push({ x: p.x + p.nx * .04, z: p.z + p.nz * .04, y: P.gy(p.x, p.z) - .003, q: 0 }); }
    for (const s of list) P.put(P.pick(T), s.x, s.y, s.z, P.rand() * TAU, .9 + P.rand() * .4);
  } },
];
