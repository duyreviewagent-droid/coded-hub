// hydralic-pressX-simulator — the catalog of things you can search for and squish, plus fuzzy search and the
// stand-in generator for anything that isn't in the catalog. Every object is built in real centimetres.
import * as THREE from '../vendor/three.module.js';
import { G, mat, mottled, woodTex, label, text, grain, shade, canvas, tex } from './build.js';

const PI = Math.PI;
const L = []; // the catalog
// name, aliases, real size (cm, longest side), behaviour, category, build() → parts, extra
function O(name, keys, cm, beh, cat, build, x = {}) { L.push({ name, keys, cm, beh, cat, build, ...x }); }

// ---------------------------------------------------------------- shared textures + helpers
function canLabel(bg, draw) {
  return label(1024, 512, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); draw(g, w, h); grain(g, w, h, 0.03); });
}
function stripeLabel(bg, fg, title, sub, o = {}) {
  return canLabel(bg, (g, w, h) => {
    g.fillStyle = fg; g.beginPath(); g.moveTo(0, h * 0.62);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, h * 0.62 + Math.sin(x / w * PI * 4) * h * 0.08);
    g.lineTo(w, h * 0.72); for (let x = w; x >= 0; x -= 8) g.lineTo(x, h * 0.72 + Math.sin(x / w * PI * 4) * h * 0.08); g.fill();
    for (const cx of [w * 0.25, w * 0.75]) {
      text(g, title, cx, h * 0.38, o.size || 120, o.tc || '#fff', { italic: o.italic ?? true, font: o.font });
      if (sub) text(g, sub, cx, h * 0.86, 40, o.sc || o.tc || '#fff', { weight: 600 });
    }
  });
}
// a full aluminium drink can: domed base, printed body, necked lid with ring pull
function drinkCan(H, R, lab, x = {}) {
  const alu = mat('alu');
  const parts = [
    G.lathe([[0, 0.45], [R * 0.55, 0.02], [R * 0.79, 0], [R * 0.93, 0.5], [R, 1.3]], alu, { n: 18 }),
    G.lathe([[R, 1.3], [R, H - 1.75]], mat({ p: 'paint', map: lab, m: 0.55, r: 0.3, cc: 1 }), { n: 50 }),
    G.lathe([[R, H - 1.75], [R * 0.84, H - 0.5], [R * 0.81, H - 0.15], [R * 0.84, H], [R * 0.78, H - 0.05], [R * 0.75, H - 0.4], [0, H - 0.35]], alu, { n: 24 }),
  ];
  parts.push(G.box(1.9, 0.08, 1.2, mat('alu'), { r: 0.04 }).at(0.4, H - 0.32, 0));
  return parts;
}
function plushAnimal(c, o = {}) {
  const _s = G.sphere; const S = (r, m, x = {}) => _s(r, m, { ws: 36, hs: 26, ...x });
  const f = mottled(c, shade(c, 0.86), { scale: 30, fine: 140, pores: 2.2 });
  const fur = mat({ p: 'cloth', c: '#ffffff', map: f.map, bump: f.bump, bs: 3, sheenColor: c });
  const dark = mat({ p: 'plastic', c: '#141414', r: 0.15, cc: 1 });
  const light = mat({ p: 'cloth', c: o.belly || shade(c, 1.35) });
  const P = [];
  P.push(S(6, fur, { s: [1, 1.05, 0.9] }).at(0, 6.2, 0));                         // body
  P.push(S(3.6, light, { s: [1, 1.1, 0.5] }).at(0, 6, 4.2));                      // tummy
  P.push(S(5, fur).at(0, 15.2, 0.4));                                              // head
  P.push(S(2.1, light, { s: [1.2, 0.85, 0.8] }).at(0, 14.2, 4.6));                // muzzle
  P.push(S(0.65, dark).at(0, 14.8, 6.1));                                          // nose
  P.push(S(0.75, dark).at(-1.8, 16.2, 4.2), S(0.75, dark).at(1.8, 16.2, 4.2));
  const ear = o.ears || 'round';
  for (const s of [-1, 1]) {
    if (ear === 'round') P.push(S(1.8, fur, { s: [1, 1, 0.5] }).at(s * 3.6, 19.2, 0));
    else if (ear === 'pointy') P.push(G.cone(1.9, 3.4, fur).at(s * 3, 18.5, 0).rz(-s * 0.3));
    else if (ear === 'long') P.push(S(1.4, fur, { s: [0.7, 3, 0.4] }).at(s * 1.9, 22, -0.4));
    else if (ear === 'floppy') P.push(S(1.6, fur, { s: [0.6, 2.2, 1] }).at(s * 4.8, 14.6, 0));
    P.push(S(1.9, fur, { s: [0.9, 1.4, 0.9] }).at(s * 5.6, 8.2, 1.2));            // arms
    P.push(S(2.2, fur, { s: [1, 0.85, 1.4] }).at(s * 3.2, 1.9, 2.6));               // legs
  }
  if (o.tail) P.push(S(1.5, fur).at(0, 3.5, -5.8));
  if (o.trunk) P.push(G.sweep([[0, 14, 5.6], [0, 11.5, 7.2], [0, 9, 7.8]], t => 1.3 - t * 0.5, fur, { n: 24, radial: 24 }));
  return P;
}
function fruit(c1, c2, o = {}) {
  const t = mottled(c1, c2, { scale: o.scale || 5, speck: o.speck || 0.08, speckColor: o.speckColor || shade(c1, 1.4), fine: o.fine || 70, pores: o.pores ?? 1, stripes: o.stripes || 0 });
  return mat({ p: 'food', c: '#ffffff', map: t.map, bump: t.bump, bs: o.bs ?? 1.5, r: o.r ?? 0.42, cc: o.cc ?? 0.3, bruise: o.bruise });
}
const stem = (h, m) => G.sweep([[0, 0, 0], [0.15, h * 0.5, 0], [0.45, h, 0.1]], t => 0.22 - t * 0.06, m, { n: 12, radial: 10 });

// ================================================================= FOOD
O('Apple', ['red apple', 'green apple', 'fruit'], 8, 'soft', 'Food', () => {
  const skin = fruit('#b5121b', '#e8473b', { speck: 0.25, speckColor: '#f3d27a', stripes: 22, bruise: '#5a2a10' });
  const prof = [[0, 0.8], [1.4, 0.35], [3.2, 0.5], [4, 2.2], [4.1, 4.6], [3.6, 6.6], [2.2, 7.6], [0.9, 7.2], [0, 6.6]];
  return [G.lathe(prof, skin, { smooth: 3, n: 64 }), stem(1.6, mat({ p: 'food', c: '#4a3018', r: 0.8 })).at(0, 6.7, 0)];
}, { juice: '#f6e7b8', juiceAt: 0.12 });
O('Orange', ['tangerine', 'mandarin', 'clementine'], 8, 'soft', 'Food', () => {
  const peel = fruit('#f07d0a', '#ff9a1f', { scale: 4, fine: 160, pores: 2.4, bs: 2.5, speck: 0, bruise: '#7a3a05' });
  return [G.sphere(4, peel).sc(1, 0.95, 1).at(0, 3.8, 0), G.sphere(0.45, mat({ p: 'food', c: '#5b6b22' }), { s: [1, 0.4, 1] }).at(0, 7.6, 0)];
}, { juice: '#ffa21a', juiceAt: 0.08, juiceRate: 1.6 });
O('Lemon', ['lime'], 9, 'soft', 'Food', () => {
  const peel = fruit('#f2d81c', '#fff04a', { scale: 4, fine: 150, pores: 2.2, bs: 2.2, bruise: '#6a5a10' });
  return [G.lathe([[0, 0], [0.5, 0.4], [2.5, 1.6], [3.1, 4.5], [2.5, 7.4], [0.5, 8.6], [0, 9]], peel, { smooth: 3 }).rz(PI / 2).at(4.5, 3.1, 0)];
}, { juice: '#fff27a', juiceAt: 0.08, juiceRate: 1.5 });
O('Tomato', ['tomatoes', 'cherry tomato'], 7, 'soft', 'Food', () => {
  const skin = fruit('#d4160f', '#f2301c', { speck: 0, r: 0.22, cc: 0.9, bruise: '#5a0a05' });
  const t = G.sphere(3.5, skin).sc(1, 0.78, 1).warp((x, y, z) => { const a = Math.atan2(z, x), k = 1 + 0.045 * Math.cos(a * 5); return [x * k, y, z * k]; }).at(0, 2.75, 0);
  const leaf = new THREE.Shape(); for (let i = 0; i <= 10; i++) { const a = i / 10 * PI * 2, r = i % 2 ? 0.5 : 1.8; leaf.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  return [t, G.extrude(leaf, 0.12, mat({ p: 'food', c: '#3d6e1e' }), { bevel: 0.05 }).rx(PI / 2).at(0, 5.5, 0), stem(0.8, mat({ p: 'food', c: '#3d6e1e' })).at(0, 5.5, 0)];
}, { juice: '#e8261a', juiceAt: 0.06, juiceRate: 2, seeds: '#f2d28a' });
O('Watermelon', ['melon'], 32, 'soft', 'Food', () => {
  const rind = fruit('#1e5a1c', '#5f9a3a', { stripes: 14, scale: 3, speck: 0, r: 0.35, cc: 0.4, bruise: '#d04040' });
  return [G.sphere(16, rind, { s: [1, 0.72, 0.72] }).at(0, 11.5, 0)];
}, { juice: '#ff3048', juiceAt: 0.05, juiceRate: 3.5, seeds: '#1a1410', hard: 2.5 });
O('Banana', ['bananas'], 19, 'soft', 'Food', () => {
  const peel = fruit('#f2cf2e', '#e8bb20', { scale: 3, speck: 0.12, speckColor: '#5a3a10', fine: 50, bruise: '#3a2a10' });
  const path = []; for (let i = 0; i <= 10; i++) { const t = i / 10, a = (t - 0.5) * 1.6; path.push([Math.sin(a) * 11, (1 - Math.cos(a)) * 11 * 0.9 + 1.7, 0]); }
  return [G.sweep(path, t => 1.75 * Math.pow(Math.sin(PI * Math.min(1, t * 1.05)), 0.45) + 0.1, peel, { n: 70, radial: 36 })];
}, { juice: '#f6efc8', juiceAt: 0.15, juiceRate: 0.6 });
O('Grape', ['grapes'], 2.2, 'soft', 'Food', () => [G.sphere(1, fruit('#4b1d5a', '#6b2c7a', { scale: 3, speck: 0, r: 0.2, cc: 0.6, bruise: '#200820' })).sc(1, 1.1, 1).at(0, 1.1, 0)], { juice: '#c9e2a0', juiceAt: 0.08, juiceRate: 1.5 });
O('Strawberry', ['strawberries'], 4.5, 'soft', 'Food', () => {
  const s = fruit('#d0101a', '#ef2a2a', { speck: 0.45, speckColor: '#f5d860', scale: 4, r: 0.3, bruise: '#4a0505' });
  const P = [G.lathe([[0, 0], [1.0, 0.8], [2.0, 2.6], [2.2, 3.6], [1.7, 4.3], [0, 4.4]], s, { smooth: 3 })];
  const leaf = new THREE.Shape(); for (let i = 0; i <= 14; i++) { const a = i / 14 * PI * 2, r = i % 2 ? 0.5 : 1.7; leaf.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  P.push(G.extrude(leaf, 0.08, mat({ p: 'food', c: '#2f7a1e' }), { bevel: 0.03 }).rx(PI / 2).at(0, 4.45, 0));
  return P;
}, { juice: '#ff2840', juiceAt: 0.06, juiceRate: 1.4 });
O('Pumpkin', ['jack o lantern', 'squash'], 30, 'soft', 'Food', () => {
  const skin = fruit('#e8740e', '#f39a2a', { scale: 3, speck: 0, r: 0.45, cc: 0.2, bruise: '#6a3005' });
  const p = G.sphere(15, skin, { s: [1, 0.72, 1] }).warp((x, y, z) => { const a = Math.atan2(z, x), k = 1 - 0.07 * Math.pow(Math.abs(Math.cos(a * 5)), 0.6); return [x * k, y * (1 - 0.15 * Math.exp(-(x * x + z * z) / 12)), z * k]; }).at(0, 10.8, 0);
  return [p, G.sweep([[0, 0, 0], [0.4, 2.5, 0], [1.5, 4, 0.4]], t => 1.2 - t * 0.4, mat({ p: 'food', c: '#5b5a2a', r: 0.8 }), { n: 16, radial: 16 }).at(0, 20.5, 0)];
}, { juice: '#ffb347', juiceAt: 0.1, juiceRate: 1.2, seeds: '#f4e8c0', hard: 5 });
O('Avocado', ['avo'], 11, 'soft', 'Food', () => [G.lathe([[0, 0], [2.6, 0.6], [3.6, 3], [3.3, 6], [2.3, 8.8], [1.4, 10.6], [0, 11]], fruit('#1f3a12', '#33521c', { scale: 6, fine: 120, pores: 3, bs: 3, speck: 0, r: 0.55 }), { smooth: 3 }).rz(PI / 2).at(5.5, 3.6, 0)], { juice: '#b9d26a', juiceAt: 0.12, juiceRate: 0.8, hard: 2 });
O('Peach', ['nectarine', 'plum'], 7, 'soft', 'Food', () => [G.sphere(3.5, mat({ p: 'food', ...(() => { const t = mottled('#f58a4c', '#e9c25a', { scale: 2 }); return { map: t.map }; })(), c: '#fff', r: 0.7, sheen: 1, sheenColor: '#ffd9b0', bruise: '#7a3a1a' })).warp((x, y, z) => [x, y, z * (1 - 0.06 * Math.exp(-x * x / 1.5))]).at(0, 3.5, 0)], { juice: '#ffcf80', juiceAt: 0.08, juiceRate: 1.2 });
O('Potato', ['potatoes', 'spud'], 10, 'soft', 'Food', () => [G.sphere(3.4, fruit('#b98a52', '#d2a66a', { speck: 0.3, speckColor: '#6b4a2a', scale: 5, r: 0.85, cc: 0 }), { s: [1.45, 0.9, 1] }).bumpy(0.35, 0.6, 3).at(0, 3.1, 0)], { juice: '#efe4c4', juiceAt: 0.2, juiceRate: 0.3, hard: 3, tweak: { elastic: 0, barrel: 0.5 } });
O('Carrot', ['carrots'], 18, 'crisp', 'Food', () => {
  const c = fruit('#e8650e', '#f38a2a', { scale: 4, stripes: 40, speck: 0, r: 0.5 });
  return [G.sweep([[-9, 1.4, 0], [0, 1.45, 0], [9, 1.3, 0]], t => t < 0.04 ? 1.4 * Math.sqrt(t / 0.04) : 1.45 * Math.pow(1 - t, 0.7) + 0.06, c, { n: 60, radial: 32 }),
    G.sweep([[-9, 1.4, 0], [-11, 2.2, 0.4], [-13, 3.6, -0.2]], t => 0.35 - t * 0.2, mat({ p: 'food', c: '#3d7a1e' }), { n: 16, radial: 10 })];
}, { juice: '#ff9a3a', juiceAt: 0.05, juiceRate: 0.5, shards: 6 });
O('Cucumber', ['pickle', 'zucchini'], 20, 'soft', 'Food', () => [G.capsule(2.2, 15.5, fruit('#1d4a1a', '#3d7a2a', { scale: 5, speck: 0.3, speckColor: '#8fb86a', stripes: 10, bruise: '#d8e8b0' })).rz(PI / 2).at(0, 2.2, 0)], { juice: '#d8f0b8', juiceAt: 0.08, juiceRate: 1.2 });
O('Onion', ['red onion'], 8, 'soft', 'Food', () => [G.lathe([[0, 0], [1, 0.2], [3.6, 2.4], [3.8, 4], [2.6, 6.2], [0.6, 7.6], [0.2, 8.6], [0, 8.5]], fruit('#a9672e', '#d39a5a', { stripes: 18, scale: 3, speck: 0, r: 0.4, cc: 0.5 }), { smooth: 2 })], { juice: '#f4f0dc', juiceAt: 0.1, juiceRate: 0.6, hard: 2 });
O('Coconut', ['coconuts'], 13, 'wood', 'Food', () => [G.sphere(6, fruit('#5a3a1e', '#7a5530', { scale: 9, fine: 200, pores: 4, bs: 4, speck: 0.2, speckColor: '#2a1a0a', r: 0.95, cc: 0 }), { s: [1, 1.08, 1] }).bumpy(0.3, 0.5).at(0, 6.4, 0)], { juice: '#f8f6ee', juiceBurst: 60, shards: 9 });
O('Egg', ['eggs', 'chicken egg'], 6, 'shellEgg', 'Food', () => [G.lathe([[0, 0], [1.6, 0.4], [2.2, 1.8], [2.1, 3.6], [1.5, 5.2], [0.6, 5.9], [0, 6]], mat({ p: 'food', ...mottled('#f2e2c6', '#e6caa0', { scale: 6, speck: 0.12, speckColor: '#c9a678' }), c: '#fff', r: 0.55 }), { smooth: 3 })], { juice: '#f5b50a', juiceBurst: 70, juice2: '#f6f0d8', shards: 18 });
O('Donut', ['doughnut', 'donuts'], 9, 'bread', 'Food', () => {
  const dough = mat({ p: 'food', ...mottled('#c98a44', '#e0a862', { scale: 7 }), c: '#fff', r: 0.75 });
  const glaze = mat({ p: 'food', c: '#ff8fbf', r: 0.15, cc: 1 });
  const P = [G.torus(3.1, 1.45, dough).rx(PI / 2).sc(1, 1, 0.85).at(0, 1.3, 0)];
  P.push(G.torus(3.1, 1.48, glaze, { arc: PI * 2 }).rx(PI / 2).sc(1, 1, 0.7).at(0, 1.55, 0).warp((x, y, z) => [x, Math.max(y, 1.45), z]));
  const cols = ['#fff', '#3ad', '#fd4', '#4c4', '#f53'];
  for (let i = 0; i < 26; i++) { const a = i * 2.39, r = 2.4 + (i * 0.37 % 1.4); P.push(G.capsule(0.12, 0.45, mat({ p: 'plastic', c: cols[i % 5], r: 0.3 }), { cs: 2, rs: 6 }).rz(PI / 2).ry(a * 3).at(Math.cos(a) * r, 2.55, Math.sin(a) * r)); }
  return P;
});
O('Birthday cake', ['cake', 'cupcake', 'chocolate cake'], 22, 'soft', 'Food', () => {
  const sponge = mat({ p: 'food', ...mottled('#e9c38a', '#d9a868', { scale: 12 }), c: '#fff', r: 0.9 });
  const frost = mat({ p: 'food', c: '#fff4f8', r: 0.35, cc: 0.4 }), pink = mat({ p: 'food', c: '#ff7eb6', r: 0.3, cc: 0.4 });
  const P = [G.cyl(11, 4, frost, { n: 30 }), G.cyl(10.8, 0.9, pink, { n: 10 }).at(0, 4, 0), G.cyl(11, 4, frost, { n: 30 }).at(0, 4.9, 0), G.torus(10.6, 0.7, pink, { ts: 120 }).rx(PI / 2).at(0, 8.9, 0)];
  for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2; P.push(G.cyl(0.35, 4.5, mat({ p: 'wax', c: ['#5af', '#fd4', '#f6a', '#6d6', '#f84'][i] }), { n: 12, segs: 16 }).at(Math.cos(a) * 5, 8.9, Math.sin(a) * 5)); }
  return P;
}, { juice: '#ffe8f0', juiceAt: 0.25, juiceRate: 0.4, tweak: { elastic: 0 } });
O('Burger', ['hamburger', 'cheeseburger', 'big mac'], 11, 'bread', 'Food', () => {
  const bun = mat({ p: 'food', ...mottled('#c47a2a', '#e09a44', { scale: 4, speck: 0.15, speckColor: '#f6ecd0' }), c: '#fff', r: 0.45, cc: 0.4 });
  const P = [G.lathe([[0, 0], [5.3, 0], [5.5, 0.8], [5.2, 1.8], [0, 1.8]], mat({ p: 'food', c: '#e8b06a', r: 0.8 }), { smooth: 1 })];
  P.push(G.cyl(5.6, 1.4, mat({ p: 'food', ...mottled('#4a2a14', '#6a3e20', { scale: 18, pores: 3 }), c: '#fff', r: 0.8 })).bumpy(0.12, 1.5).at(0, 1.8, 0));
  P.push(G.box(10.5, 0.25, 10.5, mat({ p: 'food', c: '#ffb317', r: 0.3 })).ry(PI / 4).warp((x, y, z) => [x, y - Math.max(0, Math.hypot(x, z) - 4.2) * 0.4, z]).at(0, 3.2, 0));
  P.push(G.cyl(5.9, 0.4, mat({ p: 'food', c: '#4caf38', r: 0.5 })).bumpy(0.3, 0.8).at(0, 3.4, 0));
  P.push(G.lathe([[0, 0], [5.4, 0], [5.6, 1], [4.8, 3.2], [2.6, 4.4], [0, 4.6]], bun, { smooth: 2 }).at(0, 3.8, 0));
  return P;
}, { juice: '#d9381e', juiceAt: 0.25, juiceRate: 0.5 });
O('Marshmallow', ['marshmallows', 'smore'], 4, 'foam', 'Food', () => [G.cyl(1.9, 3.4, mat({ p: 'food', c: '#fbf8f2', r: 0.9, sheen: 0.5 }), { chamfer: 0.5 })]);
O('Gummy bear', ['gummy', 'gummies', 'haribo', 'jelly bear'], 2.4, 'jelly', 'Food', () => {
  const m = mat({ p: 'food', c: '#ff2a2a', trans: 0.75, th: 1.5, r: 0.12, cc: 1 });
  return [G.sphere(0.7, m, { s: [1, 1.2, 0.8] }).at(0, 0.85, 0), G.sphere(0.55, m).at(0, 1.9, 0), G.sphere(0.2, m).at(-0.4, 2.3, 0), G.sphere(0.2, m).at(0.4, 2.3, 0),
    G.sphere(0.25, m, { s: [1, 1.3, 1] }).at(-0.62, 1.2, 0.2), G.sphere(0.25, m, { s: [1, 1.3, 1] }).at(0.62, 1.2, 0.2), G.sphere(0.3, m).at(-0.38, 0.28, 0.25), G.sphere(0.3, m).at(0.38, 0.28, 0.25)];
});
O('Jello', ['jelly', 'gelatin', 'jell-o', 'pudding'], 10, 'jelly', 'Food', () => [G.lathe([[0, 0], [5, 0], [4.6, 3.5], [4.6, 4.2], [3.6, 6.4], [0, 6.6]], mat({ p: 'food', c: '#25c43a', trans: 0.8, th: 6, r: 0.08, cc: 1 }), { smooth: 2 })], { juice: '#3be050', juiceAt: 0.5, juiceRate: 0.4 });
O('Chocolate bar', ['chocolate', 'candy bar', 'hershey', 'kitkat'], 15, 'crisp', 'Food', () => {
  const choc = mat({ p: 'food', c: '#4a2512', r: 0.32, cc: 0.4 });
  const P = [G.box(15, 0.5, 7, choc, { r: 0.1 })];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) P.push(G.box(2.2, 0.5, 2.0, choc, { r: 0.3, res: 8 }).at(-6.25 + i * 2.5, 0.5, -2.3 + j * 2.3));
  return P;
}, { shards: 14 });
O('Cookie', ['cookies', 'biscuit', 'oreo'], 8, 'crisp', 'Food', () => {
  const P = [G.cyl(4, 1.2, mat({ p: 'food', ...mottled('#c8853f', '#e2a861', { scale: 10, pores: 3 }), c: '#fff', r: 0.85 }), { chamfer: 0.5 }).bumpy(0.12, 1.4)];
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.6 + (i * 0.41 % 1) * 2.6; P.push(G.sphere(0.45, mat({ p: 'food', c: '#3a1d0e', r: 0.5 }), { s: [1, 0.6, 1], ws: 12, hs: 8 }).at(Math.cos(a) * r, 1.15, Math.sin(a) * r)); }
  return P;
}, { shards: 12 });
O('Butter', ['stick of butter', 'margarine'], 12, 'clay', 'Food', () => [G.box(12, 3.2, 3.2, mat({ p: 'food', c: '#f8e27a', r: 0.35 }), { r: 0.2 })], { tweak: { sigma: 0.05 } });
O('Cheese wheel', ['cheese', 'cheddar', 'gouda', 'swiss cheese'], 26, 'clay', 'Food', () => [G.cyl(13, 9, mat({ p: 'food', ...mottled('#f4c23a', '#e8a81a', { scale: 4 }), c: '#fff', r: 0.55, cc: 0.3 }), { chamfer: 1.5 })], { hard: 3 });
O('Bread loaf', ['bread', 'loaf', 'baguette', 'toast'], 26, 'bread', 'Food', () => [G.box(26, 9, 12, mat({ p: 'food', ...mottled('#b06a28', '#d9984a', { scale: 4, pores: 2 }), c: '#fff', r: 0.7 }), { r: 3.5 }).warp((x, y, z) => [x, y + Math.max(0, y - 5) * 0.6 * (1 - (z / 6) ** 2), z]).bumpy(0.3, 0.3)]);
O('Croissant', ['croissants', 'pastry'], 14, 'bread', 'Food', () => {
  const path = []; for (let i = 0; i <= 12; i++) { const a = (i / 12 - 0.5) * 2.4; path.push([Math.sin(a) * 6, 2, Math.cos(a) * 6 - 4]); }
  return [G.sweep(path, t => 0.3 + 2.4 * Math.pow(Math.sin(PI * t), 0.8) * (1 + 0.12 * Math.sin(t * PI * 10)), mat({ p: 'food', ...mottled('#b8661c', '#e6a24a', { scale: 5, stripes: 6 }), c: '#fff', r: 0.45, cc: 0.4 }), { n: 80, radial: 32 }).sc(1, 0.75, 1)];
});
O('Hot dog', ['hotdog', 'sausage', 'frank'], 17, 'bread', 'Food', () => {
  const bun = mat({ p: 'food', ...mottled('#d08a3a', '#e8b06a', { scale: 4 }), c: '#fff', r: 0.6 });
  return [G.capsule(2.4, 11, bun).rz(PI / 2).sc(1, 0.8, 1).warp((x, y, z) => [x, y, z + (z > 0 ? 0.7 : -0.7)]).at(0, 2, 0),
    G.capsule(1.2, 14.5, mat({ p: 'food', c: '#a8381e', r: 0.3, cc: 0.6 })).rz(PI / 2).at(0, 3.2, 0),
    G.sweep(Array.from({ length: 9 }, (_, i) => [-6 + i * 1.5, 4.4, Math.sin(i * 1.6) * 0.5]), () => 0.28, mat({ p: 'food', c: '#f2c21a', r: 0.3 }), { n: 50, radial: 10 })];
}, { juice: '#f2c21a', juiceAt: 0.3, juiceRate: 0.4 });
O('Pizza', ['pizza slice', 'pepperoni pizza'], 30, 'clay', 'Food', () => {
  const P = [G.cyl(15, 1, mat({ p: 'food', ...mottled('#d99a4a', '#f0c070', { scale: 8 }), c: '#fff', r: 0.8 }), { n: 16, segs: 96 }), G.torus(14.4, 0.9, mat({ p: 'food', ...mottled('#c07a30', '#e0a050', { scale: 8 }), c: '#fff', r: 0.7 }), { ts: 120 }).rx(PI / 2).at(0, 1, 0)];
  P.push(G.cyl(13.6, 0.35, mat({ p: 'food', ...mottled('#f5d76a', '#f0a830', { scale: 9 }), c: '#fff', r: 0.4, cc: 0.4 }), { n: 8, segs: 96 }).at(0, 1, 0));
  for (let i = 0; i < 14; i++) { const a = i * 2.39, r = 2 + (i * 0.618 % 1) * 9.5; P.push(G.cyl(1.5, 0.3, mat({ p: 'food', c: '#a8281a', r: 0.4, cc: 0.5 }), { n: 6, segs: 24 }).at(Math.cos(a) * r, 1.35, Math.sin(a) * r)); }
  return P;
}, { juice: '#e0401e', juiceAt: 0.3, juiceRate: 0.4, tweak: { sigma: 0.1 } });
O('Ice cream cone', ['ice cream', 'gelato', 'cone'], 18, 'soft', 'Food', () => {
  const waffle = label(256, 256, (g, w, h) => { g.fillStyle = '#d9a35a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#a8702e'; g.lineWidth = 7; for (let i = -8; i < 16; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 256, 256); g.stroke(); g.beginPath(); g.moveTo(i * 32 + 256, 0); g.lineTo(i * 32, 256); g.stroke(); } }, [4, 2]);
  return [G.lathe([[0.05, 0], [3.4, 11], [3.6, 11.4], [0, 11.4]], mat({ p: 'food', map: waffle, c: '#fff', r: 0.8 })), G.sphere(3.9, mat({ p: 'food', c: '#ffd6e6', r: 0.6 })).bumpy(0.25, 0.7).at(0, 13.6, 0)];
}, { juice: '#ffe0ea', juiceAt: 0.15, juiceRate: 0.6, tweak: { elastic: 0 } });
O('Candy cane', ['candy', 'peppermint'], 15, 'crisp', 'Food', () => {
  const path = [[0, 0.6, 0], [0, 0.6, 0]]; path.length = 0;
  for (let i = 0; i <= 8; i++) path.push([-6 + i * 1.5, 0.6, 0]);
  for (let i = 1; i <= 8; i++) { const a = i / 8 * PI; path.push([6 + Math.sin(a) * 2.2, 0.6, 2.2 - Math.cos(a) * 2.2]); }
  const st = label(512, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#d0101a'; for (let i = -4; i < 40; i++) { g.beginPath(); g.moveTo(i * 24, 0); g.lineTo(i * 24 + 12, 0); g.lineTo(i * 24 + 12 + 40, h); g.lineTo(i * 24 + 40, h); g.fill(); } });
  return [G.sweep(path, t => t > 0.995 || t < 0.005 ? 0.35 : 0.6, mat({ p: 'food', map: st, c: '#fff', r: 0.2, cc: 1 }), { n: 90, radial: 20 })];
}, { shards: 10 });

// ================================================================= DRINKS + CONTAINERS
O('Soda can', ['coke can', 'cola', 'coke', 'pop can', 'soda', 'pepsi', 'sprite', 'can'], 12.2, 'metalShell', 'Drinks', () =>
  drinkCan(12.2, 3.3, stripeLabel('#c8101e', '#ffffff', 'Fizz Cola', 'CLASSIC · 355 ml')), { fizz: 0.18, juice: '#3a1a0a', fizzColor: '#4a2410' });
O('Energy drink', ['monster', 'red bull', 'energy can', 'redbull'], 16.8, 'metalShell', 'Drinks', () =>
  drinkCan(16.8, 3.3, canLabel('#101418', (g, w, h) => { for (const cx of [w * 0.25, w * 0.75]) { g.strokeStyle = '#7dff2a'; g.lineWidth = 16; g.beginPath(); for (let i = 0; i < 3; i++) { g.moveTo(cx - 90 + i * 60, 90); g.lineTo(cx - 70 + i * 60 + (i % 2 ? 10 : -10), 300); } g.stroke(); text(g, 'VOLTAGE', cx, 380, 82, '#7dff2a', { italic: true }); text(g, 'ENERGY', cx, 445, 44, '#fff'); } })), { fizz: 0.18, fizzColor: '#c8e86a' });
O('Soup can', ['tin can', 'tomato soup', 'canned food', 'beans', 'tin'], 10.2, 'metalShell', 'Drinks', () => {
  const lab = canLabel('#c4161c', (g, w, h) => { g.fillStyle = '#f4f0e6'; g.fillRect(0, h * 0.5, w, h * 0.5); g.fillStyle = '#d4af37'; g.fillRect(0, h * 0.48, w, 12); for (const cx of [w * 0.25, w * 0.75]) { text(g, 'Hearty', cx, h * 0.22, 80, '#fff', { italic: true }); text(g, 'TOMATO', cx, h * 0.68, 86, '#c4161c'); text(g, 'CONDENSED SOUP', cx, h * 0.86, 34, '#333', { weight: 600 }); } });
  const tin = mat({ p: 'steel', c: '#cfd3d8' });
  const P = [G.lathe([[0, 0.3], [3.2, 0.1], [3.35, 0], [3.4, 0.6]], tin, { n: 12 })];
  for (let i = 0; i < 1; i++) P.push(G.lathe([[3.4, 0.6], [3.4, 9.6]], mat({ p: 'paper', map: lab, c: '#fff', r: 0.55 }), { n: 46 }));
  P.push(G.lathe([[3.4, 9.6], [3.35, 10.2], [3.2, 10.1], [0, 9.9]], tin, { n: 12 }));
  return P;
}, { juice: '#c8261a', juiceAt: 0.35, juiceRate: 1.6, hard: 4 });
O('Water bottle', ['plastic bottle', 'bottle', 'aquafina', 'dasani', 'water'], 22, 'plasticShell', 'Drinks', () => {
  const pet = mat({ p: 'glass', tint: '#cfe8ff', th: 0.2, r: 0.06 });
  const lab = canLabel('#2a7bd6', (g, w, h) => { g.fillStyle = '#fff'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(w * (i / 9), h * 0.8, 60, 0, PI * 2); g.fill(); } for (const cx of [w * 0.25, w * 0.75]) text(g, 'PURE spring', cx, h * 0.4, 70, '#fff', { italic: true }); });
  const prof = [[0, 0.3], [2.5, 0], [3.3, 0.3], [3.3, 6], [3.1, 6.6], [3.3, 7.2], [3.3, 15], [2.4, 17.5], [1.4, 19.4], [1.35, 20]];
  return [G.lathe(prof, pet, { smooth: 1, n: 70 }), G.lathe([[3.33, 7.6], [3.33, 12.6]], mat({ p: 'paper', map: lab, c: '#fff', r: 0.3, cc: 0.6 }), { n: 22 }), G.cyl(1.55, 2, mat({ p: 'plastic', c: '#1e5fbf', r: 0.4 }), { segs: 48 }).at(0, 19.8, 0)];
}, { juice: '#9fd3ff', juiceAt: 0.1, juiceRate: 2.2, popCap: true, nozzle: [0, 22, 0] });
O('Glass bottle', ['beer bottle', 'soda bottle', 'wine bottle', 'glass soda'], 25, 'glass', 'Glass', () => {
  const g = mat({ p: 'glass', tint: '#2e8a3a', ad: 0.6, th: 0.5 });
  return [G.lathe([[0, 0.5], [2.8, 0], [3.4, 0.6], [3.4, 15], [2.6, 18], [1.3, 20.5], [1.25, 23.6], [1.5, 24], [1.4, 25], [0, 25]], g, { smooth: 1, n: 80 })];
}, { shards: 34 });
O('Wine glass', ['champagne glass', 'goblet', 'glass cup', 'drinking glass', 'cup of glass'], 21, 'glass', 'Glass', () => [
  G.lathe([[0, 0], [3.8, 0], [3.9, 0.2], [0.6, 0.6], [0.45, 8], [1.6, 9.2], [3.8, 12.5], [4.2, 16], [3.8, 21], [3.72, 21], [4.1, 16], [3.7, 12.6], [1.5, 9.4], [0, 9.2]], mat({ p: 'glass', tint: '#ffffff', th: 0.1 }), { n: 110 })], { shards: 40 });
O('Milk carton', ['milk', 'carton', 'gallon of milk'], 20, 'paper', 'Drinks', () => {
  const lab = label(1024, 512, (g, w, h) => { g.fillStyle = '#f8f8f4'; g.fillRect(0, 0, w, h); g.fillStyle = '#1e5fbf'; g.fillRect(0, h * 0.72, w, h * 0.28); for (let i = 0; i < 4; i++) { text(g, 'MILK', w * (i + 0.5) / 4, h * 0.4, 96, '#1e5fbf'); text(g, 'whole · 1 L', w * (i + 0.5) / 4, h * 0.84, 34, '#fff'); } grain(g, w, h, 0.03); });
  const card = mat({ p: 'paper', map: lab, c: '#fff', r: 0.55, cc: 0.3 });
  const P = [G.lathe([[0, 0], [5.1, 0], [5.1, 15]], card, { segs: 4, n: 40 }).ry(PI / 4)];
  P.push(G.box(7.2, 3.2, 0.3, mat({ p: 'paper', c: '#f8f8f4', r: 0.6 })).warp((x, y, z) => [x, y, z + (1 - y / 3.2) * 0]).at(0, 15, 0));
  P.push(G.lathe([[5.1, 15], [0.4, 18.6]], mat({ p: 'paper', c: '#f2f2ee', r: 0.6 }), { segs: 4, n: 16 }).ry(PI / 4).sc(1, 1, 0.35).warp((x, y, z) => [x, y, z]));
  return P;
}, { juice: '#ffffff', juiceAt: 0.12, juiceRate: 2.4 });
O('Juice box', ['juicebox', 'capri sun', 'juice'], 11, 'paper', 'Drinks', () => {
  const lab = label(1024, 512, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ff9a1a'); gr.addColorStop(1, '#ff6a00'); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(w * (i + 0.5) / 4, h * 0.38, 70, 0, PI * 2); g.fill(); text(g, 'OJ BOX', w * (i + 0.5) / 4, h * 0.78, 60, '#fff'); } });
  return [G.box(6.2, 10.5, 4, mat({ p: 'paper', map: lab, c: '#fff', r: 0.4, cc: 0.5 }), { r: 0.15 }), G.cyl(0.25, 3.5, mat({ p: 'plastic', c: '#fff', r: 0.3 }), { segs: 12 }).at(1.6, 10.3, 0.8)];
}, { juice: '#ffa21a', juiceAt: 0.1, juiceRate: 2, nozzle: [1.6, 13.5, 0.8] });
O('Coffee mug', ['mug', 'coffee cup', 'tea cup', 'cup'], 12, 'ceramic', 'Glass', () => {
  const glaze = mat({ p: 'ceramic', c: '#2a68b8', r: 0.12 });
  const P = [G.lathe([[0, 0], [3.8, 0], [4, 0.3], [4.1, 9.6], [3.8, 9.8], [3.6, 9.6], [3.6, 0.8], [0, 0.7]], glaze, { n: 70 })];
  P.push(G.torus(2.6, 0.55, glaze, { arc: PI * 1.25, rs: 16 }).rz(-PI * 0.62).at(4.5, 5, 0).sc(1, 1.1, 1));
  return P;
}, { shards: 22 });
O('Plastic cup', ['solo cup', 'red cup', 'party cup'], 12, 'plasticShell', 'Drinks', () => [G.lathe([[0, 0.4], [2.8, 0], [3, 0.3], [4.7, 11.6], [4.95, 12], [4.85, 12.05], [4.55, 11.6], [2.85, 0.6], [0, 0.8]], mat({ p: 'plastic', c: '#d81e2a', r: 0.32, cc: 0.4 }), { n: 90 })], { tweak: { sigma: 0.04 } });
O('Paper cup', ['coffee', 'starbucks', 'takeaway cup'], 14, 'paper', 'Drinks', () => {
  const lab = label(1024, 256, (g, w, h) => { g.fillStyle = '#f2ead8'; g.fillRect(0, 0, w, h); g.fillStyle = '#3b6e3a'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(w * (i + 0.5) / 3, h * 0.5, 70, 0, PI * 2); g.fill(); text(g, 'BREW', w * (i + 0.5) / 3, h * 0.5, 40, '#fff'); } });
  return [G.lathe([[0, 0.3], [2.6, 0], [2.7, 0.3], [4.4, 12.4]], mat({ p: 'paper', map: lab, c: '#fff', r: 0.6 }), { n: 50 }), G.lathe([[4.5, 12.3], [4.6, 13.3], [4.3, 13.6], [0, 13.5]], mat({ p: 'plastic', c: '#f4f4f0', r: 0.4 }), { n: 18 })];
}, { juice: '#5a3014', juiceAt: 0.15, juiceRate: 1.6, nozzle: [2.5, 13.6, 0] });
O('Ketchup bottle', ['ketchup', 'mustard', 'sauce', 'heinz', 'mayo'], 20, 'plasticShell', 'Drinks', () => [
  G.lathe([[0, 0.3], [2.6, 0], [3.2, 0.6], [3.4, 6], [3.2, 13], [2.4, 16.5]], mat({ p: 'plastic', c: '#c8160e', r: 0.18, cc: 1 }), { smooth: 2, n: 70 }),
  G.lathe([[2.4, 16.5], [2.5, 18.6], [1.3, 19.6], [0.4, 20], [0, 20]], mat({ p: 'plastic', c: '#f4f4f0', r: 0.4 }), { n: 22 })], { juice: '#c8160e', juiceAt: 0.06, juiceRate: 2.5, nozzle: [0, 20.5, 0], tweak: { elastic: 0.4 } });
O('Toothpaste', ['toothpaste tube', 'tube', 'colgate'], 18, 'plasticShell', 'Household', () => {
  const lab = label(1024, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8141e'; g.fillRect(0, 0, w, h * 0.55); for (const cx of [w * 0.25, w * 0.75]) text(g, 'BRIGHT', cx, h * 0.3, 80, '#fff', { italic: true }); });
  const t = G.cyl(1.8, 15, mat({ p: 'plastic', map: lab, c: '#fff', r: 0.3, cc: 0.6 }), { n: 60 }).warp((x, y, z) => { const k = Math.min(1, (15 - y) / 12); return [x * (0.35 + 0.65 * k) + (1 - k) * Math.sign(x) * 1.0, y, z * (0.1 + 0.9 * k)]; }).rz(PI / 2).at(15, 1.8, 0);
  return [t, G.cyl(1.2, 2.2, mat({ p: 'plastic', c: '#f4f4f4', r: 0.3 }), { segs: 32 }).rz(PI / 2).at(0, 1.8, 0)];
}, { juice: '#e8f4ff', juiceAt: 0.05, juiceRate: 3, nozzle: [-2.6, 1.8, 0], paste: true });
O('Paint can', ['paint', 'paint bucket', 'bucket of paint'], 19, 'metalShell', 'Household', () => {
  const lab = canLabel('#f4f0e8', (g, w, h) => { const cols = ['#e83a3a', '#f4b81a', '#2a8ae8', '#2ac85a']; for (let i = 0; i < 4; i++) { g.fillStyle = cols[i]; g.fillRect(w * i / 4, h * 0.2, w / 4, h * 0.25); } for (const cx of [w * 0.25, w * 0.75]) text(g, 'PRO COAT', cx, h * 0.7, 70, '#222'); });
  const tin = mat({ p: 'steel', c: '#d0d4d8' });
  return [G.lathe([[0, 0.3], [8.5, 0], [8.8, 0.8]], tin, { n: 12 }), G.lathe([[8.8, 0.8], [8.8, 17.5]], mat({ p: 'paper', map: lab, c: '#fff', r: 0.5 }), { n: 50 }), G.lathe([[8.8, 17.5], [8.9, 18.6], [8.2, 18.7], [0, 18.5]], tin, { n: 14 }), G.torus(8.6, 0.25, mat('steel'), { arc: PI }).at(0, 18.6, 0)];
}, { juice: '#2a8ae8', juiceAt: 0.25, juiceRate: 2.4, hard: 6 });

// ================================================================= HOUSEHOLD
O('Light bulb', ['lightbulb', 'bulb', 'lamp'], 11, 'glass', 'Glass', () => [
  G.lathe([[0, 3.2], [1.4, 3.2], [1.8, 4.6], [3, 6.5], [3, 8.7], [2.2, 10.5], [0, 11]], mat({ p: 'glass', tint: '#ffffff', th: 0.05 }), { smooth: 2, n: 60 }),
  G.lathe([[0, 0], [0.7, 0], [1.3, 0.4], ...Array.from({ length: 8 }, (_, i) => [1.3 + (i % 2) * 0.15, 0.6 + i * 0.32]), [1.4, 3.3]], mat('alu'), { n: 40 }),
  G.sweep([[-0.5, 3.4, 0], [-0.5, 6.4, 0], [0, 6.8, 0], [0.5, 6.4, 0], [0.5, 3.4, 0]], () => 0.05, mat({ p: 'copper', e: '#ff8a2a', ei: 0.4 }), { n: 30, radial: 6 })], { shards: 36, implode: true });
O('Candle', ['candles', 'wax'], 15, 'wax', 'Household', () => [G.cyl(3.5, 13, mat({ p: 'wax', c: '#f2ead8', trans: 0.3, th: 3, r: 0.4 }), { n: 50 }).bumpy(0.08, 0.5), G.sweep([[0, 13, 0], [0, 14, 0], [0.15, 14.8, 0]], () => 0.12, mat({ p: 'cloth', c: '#2a2420' }), { n: 8, radial: 8 })]);
O('Bar of soap', ['soap', 'dove'], 9, 'clay', 'Household', () => [G.box(9, 2.8, 6, mat({ p: 'wax', c: '#bfe8f4', r: 0.25, cc: 0.5 }), { r: 1.3 })], { tweak: { sigma: 0.6 } });
O('Sponge', ['kitchen sponge', 'spongebob'], 11, 'foam', 'Household', () => {
  const t = mottled('#f4d43a', '#d8b81a', { scale: 30, fine: 220, pores: 4 });
  return [G.box(11, 3, 7, mat({ p: 'food', map: t.map, bump: t.bump, bs: 4, c: '#fff', r: 0.95 }), { r: 0.6 }), G.box(11, 1.2, 7, mat({ p: 'cloth', c: '#2a8a3a', r: 0.95 }), { r: 0.3 }).at(0, 3, 0)];
}, { juice: '#dff0ff', juiceAt: 0.2, juiceRate: 1.2 });
O('Pillow', ['cushion', 'bed pillow'], 60, 'foam', 'Household', () => [G.box(60, 14, 40, mat({ p: 'cloth', c: '#f2f0ea' }), { r: 7 }).warp((x, y, z) => { const k = (1 - (x / 30) ** 4) * (1 - (z / 20) ** 4); return [x, 7 + (y - 7) * (0.35 + 0.65 * k), z]; })], { tweak: { relax: 1.2 } });
O('Toilet paper', ['toilet roll', 'tp', 'paper towel'], 11, 'paper', 'Household', () => {
  const t = mottled('#f8f8f4', '#e6e6e0', { scale: 40, fine: 200, pores: 2 });
  return [G.lathe([[2, 0], [5.6, 0], [5.6, 10.5], [2, 10.5], [2, 0]], mat({ p: 'paper', map: t.map, bump: t.bump, bs: 2, c: '#fff' }), { n: 90 }), G.tube(1.95, 10.5, mat({ p: 'cardboard' }))];
}, { tweak: { sigma: 0.05, crumple: 0.08 } });
O('Cardboard box', ['box', 'package', 'amazon box', 'shipping box', 'parcel'], 40, 'paper', 'Household', () => {
  const lab = label(512, 512, (g, w, h) => { g.fillStyle = '#b98d5c'; g.fillRect(0, 0, w, h); grain(g, w, h, 0.08); g.fillStyle = 'rgba(160,120,70,.6)'; g.fillRect(w * 0.44, 0, w * 0.12, h); g.strokeStyle = '#3a2a1a'; g.lineWidth = 6; g.strokeRect(w * 0.1, h * 0.62, w * 0.3, h * 0.2); text(g, 'FRAGILE', w * 0.25, h * 0.72, 30, '#b0201a'); text(g, '↑ ↑', w * 0.8, h * 0.2, 60, '#3a2a1a'); });
  return [G.box(40, 30, 30, mat({ p: 'cardboard', map: lab, c: '#fff' }), { r: 0.4 })];
}, { tweak: { sigma: 0.015 } });
O('Book', ['textbook', 'novel', 'dictionary', 'bible', 'notebook'], 24, 'paper', 'Household', () => {
  const cover = label(512, 512, (g, w, h) => { g.fillStyle = '#7a1e1e'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e8c86a'; g.lineWidth = 8; g.strokeRect(30, 30, w - 60, h - 60); text(g, 'THE BIG', w / 2, h * 0.38, 64, '#e8c86a', { font: 'Georgia, serif' }); text(g, 'BOOK', w / 2, h * 0.52, 80, '#e8c86a', { font: 'Georgia, serif' }); grain(g, w, h, 0.05); });
  const pages = label(64, 512, (g, w, h) => { g.fillStyle = '#f4ecd8'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(120,100,70,${Math.random() * 0.25})`; g.fillRect(0, y, w, 1); } });
  return [G.box(17, 0.35, 24, mat({ p: 'paper', map: cover, c: '#fff', r: 0.6 }), { r: 0.15 }), G.box(16.4, 3.6, 23.4, mat({ p: 'paper', map: pages, c: '#fff', r: 0.9 }), { r: 0.05 }).at(0.2, 0.35, 0), G.box(17, 0.35, 24, mat({ p: 'paper', map: cover, c: '#fff', r: 0.6 }), { r: 0.15 }).at(0, 3.95, 0), G.box(0.4, 4.6, 24, mat({ p: 'paper', c: '#6a1818', r: 0.6 }), { r: 0.2 }).at(-8.5, 0, 0)];
}, { hard: 120, tweak: { crumple: 0.02, nu: 0.25, localize: 1 } });
O('Pencil', ['pencils', 'colored pencil', 'pen'], 19, 'wood', 'Household', () => {
  const paint = mat({ p: 'paint', c: '#f4c21a', m: 0, r: 0.3 });
  const P = [G.lathe([[0.4, 0], [0.4, 15.5]], paint, { segs: 6, n: 40 })];
  P.push(G.lathe([[0.4, 15.5], [0.08, 18.2], [0.0001, 18.7]], mat({ p: 'wood', ...woodTex('#e8c08a', '#c89a5a'), c: '#fff', r: 0.8 }), { segs: 24, n: 12 }));
  P.push(G.lathe([[0.4, -1.2], [0.42, -1.2], [0.42, 0.3]], mat('brass'), { segs: 24, n: 6 }), G.cyl(0.38, 1.4, mat({ p: 'rubber', c: '#f08a9a' }), { segs: 24 }).at(0, -2.4, 0));
  return P.map(p => p.rz(PI / 2).at(9, 0.42, 0));
}, { shards: 7, splinter: true });
O('Crayon', ['crayons', 'crayola'], 9, 'wax', 'Household', () => [G.lathe([[0, 0], [0.45, 0], [0.45, 7.6], [0.2, 8.6], [0, 8.8]], mat({ p: 'wax', c: '#1e5fe8', r: 0.5 }), { n: 40, segs: 32 }).rz(PI / 2).at(4.4, 0.45, 0)], { tweak: { breakAt: 0.12 }, shards: 5 });
O('Rubber duck', ['duck', 'rubber ducky', 'ducky'], 10, 'rubber', 'Toys', () => {
  const y = mat({ p: 'plastic', c: '#ffd21a', r: 0.25, cc: 0.6 });
  return [G.sphere(4.2, y, { s: [1.25, 0.85, 1] }).at(0, 3.4, 0), G.sphere(2.8, y).at(2.4, 7.6, 0), G.sphere(1.1, mat({ p: 'plastic', c: '#ff7a10', r: 0.3 }), { s: [1.4, 0.55, 1] }).at(5, 7.2, 0),
    G.sphere(0.45, mat({ p: 'plastic', c: '#111', r: 0.1, cc: 1 })).at(4, 8.5, 1.4), G.sphere(0.45, mat({ p: 'plastic', c: '#111', r: 0.1, cc: 1 })).at(4, 8.5, -1.4), G.cone(1.6, 2.5, y).rz(PI * 0.6).at(-4.8, 4.8, 0)];
}, { squeak: true });
O('Teddy bear', ['teddy', 'plush', 'stuffed animal', 'bear', 'plushie'], 22, 'plush', 'Toys', () => plushAnimal('#9a6234', { ears: 'round', belly: '#d8b088' }));
O('Balloon', ['balloons', 'party balloon'], 28, 'pressurized', 'Toys', () => [
  G.lathe([[0, 0], [0.5, 0.5], [0.4, 1.4], [3, 3.5], [9, 9], [11, 15.5], [9.5, 22], [5, 26], [0, 27.5]], mat({ p: 'plastic', c: '#e81e3a', r: 0.12, cc: 1, trans: 0.25, th: 0.1 }), { smooth: 3, n: 80 })], { pop: 0.42, tweak: { relax: 14 } });
O('Water balloon', ['water bomb'], 12, 'pressurized', 'Toys', () => [G.lathe([[0, 0], [3, 0.6], [5.4, 3.5], [5.2, 7.5], [2.5, 10.4], [0.5, 11.4], [0.6, 12], [0, 12]], mat({ p: 'plastic', c: '#2a9ae8', r: 0.1, cc: 1, trans: 0.4, th: 3 }), { smooth: 3, n: 60 })], { pop: 0.3, juice: '#8fd0ff', juiceBurst: 160, tweak: { sigma: 0.02, nu: 0.5, relax: 6 } });
O('Snow globe', ['snowglobe'], 14, 'glass', 'Glass', () => [
  G.sphere(6, mat({ p: 'glass', tint: '#e8f4ff', th: 1 })).at(0, 8, 0),
  G.cyl(5.4, 3.4, mat({ p: 'wood', ...woodTex('#6a3a1a', '#3a1a0a'), c: '#fff', r: 0.4, cc: 0.8 }), { rt: 4.4 }),
  G.cone(1.8, 4.2, mat({ p: 'food', c: '#1e5a2a', r: 0.8 })).at(0, 3.4, 0), G.sphere(4.6, mat({ p: 'food', c: '#fff', r: 0.9 }), { s: [1, 0.12, 1] }).at(0, 3.4, 0)], { shards: 30, juice: '#e8f4ff', juiceBurst: 120, glitter: true });
O('Vase', ['flower vase', 'pottery', 'urn'], 30, 'ceramic', 'Glass', () => [G.lathe([[0, 0], [5, 0], [5.4, 0.6], [8.6, 9], [9, 14], [6.5, 22], [4.4, 26.5], [5, 29.5], [5.3, 30], [4.8, 30], [4.2, 27], [5.9, 22], [8.4, 14], [0, 1]], mat({ p: 'ceramic', ...(() => { const t = mottled('#1e4a8a', '#2a6ab8', { scale: 4 }); return { map: t.map }; })(), c: '#fff', r: 0.1 }), { n: 110, smooth: 1 })], { shards: 30 });
O('Dinner plate', ['plate', 'dish', 'china'], 27, 'ceramic', 'Glass', () => [G.lathe([[0, 0.2], [8, 0.2], [8.5, 0], [9.5, 0.1], [10.3, 0.8], [13.5, 2], [13.4, 2.3], [10, 1.2], [9, 0.6], [0, 0.6]], mat({ p: 'ceramic', c: '#f8f6f0', r: 0.08 }), { n: 90, segs: 96 })], { shards: 26 });
O('Flower pot', ['plant pot', 'terracotta', 'pot'], 16, 'ceramic', 'Glass', () => [G.lathe([[0, 0], [5.5, 0], [7.2, 12.5], [8, 12.6], [8.1, 15.5], [7.4, 15.6], [6.8, 13], [5.1, 1], [0, 1]], mat({ p: 'ceramic', ...mottled('#b8562a', '#cf6a3a', { scale: 6 }), c: '#fff', r: 0.85, cc: 0 }), { n: 90 })], { shards: 22, dust: '#a85030' });
O('Trophy', ['cup trophy', 'award', 'medal'], 30, 'metalThick', 'Household', () => {
  const g = mat('gold');
  return [G.box(10, 4, 10, mat({ p: 'wood', ...woodTex('#3a1a0a', '#1a0a04'), c: '#fff', r: 0.3, cc: 1 }), { r: 0.3 }), G.lathe([[0, 4], [3.5, 4], [3.6, 5], [1.2, 6], [0.8, 13], [2.5, 15], [6, 19], [7, 26], [7.4, 29.5], [7, 29.5], [6.6, 26], [5.6, 19.5], [0, 16]], g, { n: 90 }),
    G.torus(3, 0.5, g, { arc: PI }).rz(-PI / 2).at(7, 23, 0), G.torus(3, 0.5, g, { arc: PI }).rz(PI / 2).at(-7, 23, 0)];
}, { tweak: { sigma: 0.8 } });

// ================================================================= PRESSURISED / DANGEROUS
O('Spray can', ['aerosol', 'spray paint', 'deodorant', 'hairspray', 'febreze'], 20, 'metalShell', 'Danger', () => {
  const lab = canLabel('#e8e8ea', (g, w, h) => { g.fillStyle = '#e8261a'; g.fillRect(0, h * 0.3, w, h * 0.35); for (const cx of [w * 0.25, w * 0.75]) { text(g, 'SPRAY-X', cx, h * 0.48, 90, '#fff', { italic: true }); text(g, '⚠ PRESSURIZED · FLAMMABLE', cx, h * 0.85, 26, '#333', { weight: 700 }); } });
  const alu = mat('alu');
  return [G.lathe([[0, 0.6], [2.8, 0], [3.3, 0.6]], alu, { n: 12 }), G.lathe([[3.3, 0.6], [3.3, 15]], mat({ p: 'paint', map: lab, c: '#fff', m: 0.4, r: 0.25, cc: 1 }), { n: 50 }), G.lathe([[3.3, 15], [2.6, 17], [1.2, 17.6], [0, 17.6]], alu, { n: 16 }),
    G.cyl(3.2, 2.6, mat({ p: 'plastic', c: '#e8261a', r: 0.3 }), { chamfer: 0.4 }).at(0, 17.2, 0)];
}, { burst: 0.22, cloud: '#f0f0f0', cloudColor2: '#e8261a', hard: 4 });
O('Fire extinguisher', ['extinguisher', 'co2 tank'], 50, 'metalThick', 'Danger', () => {
  const red = mat({ p: 'paint', c: '#c8100e' });
  const lab = canLabel('#c8100e', (g, w, h) => { g.fillStyle = '#f4f4f0'; g.fillRect(w * 0.15, h * 0.25, w * 0.2, h * 0.5); g.fillRect(w * 0.65, h * 0.25, w * 0.2, h * 0.5); text(g, 'FIRE', w * 0.25, h * 0.42, 40, '#c8100e'); text(g, 'FIRE', w * 0.75, h * 0.42, 40, '#c8100e'); text(g, 'ABC', w * 0.25, h * 0.58, 50, '#111'); text(g, 'ABC', w * 0.75, h * 0.58, 50, '#111'); });
  return [G.lathe([[0, 0], [7, 0], [7.5, 1.4], [7.5, 36]], red, { n: 30 }), G.lathe([[7.5, 36], [7.5, 38], [5.5, 42], [1.8, 43.5], [0, 43.5]], red, { n: 16 }), G.lathe([[7.52, 12], [7.52, 28]], mat({ p: 'paint', map: lab, c: '#fff' }), { n: 20 }),
    G.cyl(1.6, 3.5, mat('brass')).at(0, 43.3, 0), G.box(10, 0.8, 2, mat('chrome'), { r: 0.3 }).rz(0.2).at(3, 47, 0), G.sweep([[1, 46, 0], [6, 44, 0], [8.5, 36, 0], [8.5, 24, 0]], () => 0.6, mat({ p: 'rubber', c: '#111' }), { n: 40, radial: 12 })];
}, { burst: 0.18, cloud: '#ffffff', hard: 3 });
O('AA battery', ['battery', 'batteries', 'duracell', 'energizer', 'aaa battery'], 5, 'metalThick', 'Danger', () => {
  const lab = canLabel('#151515', (g, w, h) => { g.fillStyle = '#c87a2a'; g.fillRect(0, 0, w * 0.32, h); g.fillStyle = '#c87a2a'; g.fillRect(w * 0.5, 0, w * 0.32, h); text(g, 'POWER+', w * 0.66, h * 0.5, 50, '#151515'); text(g, 'POWER+', w * 0.16, h * 0.5, 50, '#151515'); });
  return [G.cyl(0.72, 4.85, mat({ p: 'paint', map: lab, c: '#fff', m: 0.5, r: 0.25 }), { n: 40, chamfer: 0.1 }).rz(PI / 2).at(2.42, 0.72, 0), G.cyl(0.26, 0.15, mat('steel')).rz(PI / 2).at(2.58, 0.72, 0)];
}, { sparks: 0.15, smoke: 0.25, juice: '#e8e0b0', juiceAt: 0.5, juiceRate: 0.3, hard: 2 });
O('Power bank', ['lithium battery', 'battery pack', 'li-ion', 'phone battery', 'vape'], 14, 'plasticHard', 'Danger', () => [G.box(14, 2.2, 7, mat({ p: 'plastic', c: '#202428', r: 0.3, cc: 0.6 }), { r: 0.9 }), G.box(3, 0.2, 0.6, mat('alu'), { r: 0.1 }).at(-3, 2.2, 2.4), ...[0, 1, 2, 3].map(i => G.box(0.4, 0.1, 0.4, mat({ p: 'plastic', c: '#3a3', e: '#3f3', ei: 1.5 })).at(3 + i * 0.8, 2.2, 0))], { sparks: 0.12, smoke: 0.2, fire: 0.3, tweak: { breakAt: 99 } });
O('Phone', ['iphone', 'smartphone', 'cell phone', 'android', 'samsung', 'mobile phone'], 15, 'plasticHard', 'Electronics', () => {
  const screen = label(256, 512, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#2a4ae8'); gr.addColorStop(1, '#a83ae8'); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let i = 0; i < 16; i++) { g.fillStyle = ['#ffd23a', '#3ae86a', '#ff5a5a', '#fff'][i % 4]; g.beginPath(); g.roundRect(24 + (i % 4) * 54, 80 + Math.floor(i / 4) * 66, 40, 40, 10); g.fill(); } text(g, '9:41', w / 2, 36, 26, '#fff', { weight: 600 }); });
  return [G.box(7.2, 0.8, 14.7, mat({ p: 'alu', c: '#2a2c30', r: 0.25 }), { r: 0.38 }), G.box(6.8, 0.06, 14.3, mat({ p: 'plastic', c: '#fff', map: screen, e: '#fff', emap: screen, ei: 0.9, r: 0.05, cc: 1 }), { r: 0.1 }).at(0, 0.78, 0), G.cyl(0.55, 0.15, mat({ p: 'glass', tint: '#222' })).at(-2.6, -0.1, -5.8)];
}, { crackScreen: 0.02, sparks: 0.3, smoke: 0.38, hard: 1.5 });
O('Laptop', ['macbook', 'computer', 'notebook computer', 'pc'], 32, 'plasticHard', 'Electronics', () => {
  const scr = label(512, 320, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#0f4a8a'); gr.addColorStop(1, '#3ab0d8'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(0, 0, w, 14); g.fillStyle = 'rgba(20,20,30,.6)'; g.beginPath(); g.roundRect(w * 0.2, h - 34, w * 0.6, 28, 8); g.fill(); });
  const keys = label(512, 256, (g, w, h) => { g.fillStyle = '#1e1f22'; g.fillRect(0, 0, w, h); g.fillStyle = '#0a0a0c'; for (let r = 0; r < 5; r++) for (let c = 0; c < 14; c++) g.fillRect(14 + c * 34.6, 18 + r * 32, 30, 27); g.fillRect(w * 0.32, h * 0.72, w * 0.36, h * 0.24); });
  const al = mat({ p: 'alu', c: '#b8bcc2', r: 0.35 });
  return [G.box(31, 1, 21.5, al, { r: 0.5 }), G.box(28, 0.05, 11, mat({ p: 'plastic', map: keys, c: '#fff', r: 0.6 })).at(0, 1, -3.5), G.box(31, 0.6, 21, al, { r: 0.3 }).at(0, 0, -0.3).rx(-1.85).at(0, 1, -10.4),
    G.box(28.5, 0.03, 18, mat({ p: 'plastic', map: scr, c: '#fff', e: '#fff', emap: scr, ei: 0.9, r: 0.05, cc: 1 })).rx(-1.85).at(0, 1.6, -10.2)];
}, { crackScreen: 0.03, sparks: 0.35, smoke: 0.45 });
O('TV remote', ['remote', 'remote control', 'controller remote'], 20, 'plasticHard', 'Electronics', () => {
  const P = [G.box(5, 2.2, 20, mat({ p: 'plastic', c: '#18191c', r: 0.35, cc: 0.3 }), { r: 0.9 })];
  for (let i = 0; i < 12; i++) P.push(G.cyl(0.45, 0.35, mat({ p: 'rubber', c: '#4a4c52' }), { segs: 16 }).at(-1.2 + (i % 3) * 1.2, 2.1, -1 + Math.floor(i / 3) * 1.6));
  P.push(G.cyl(0.6, 0.35, mat({ p: 'rubber', c: '#d0201a' }), { segs: 20 }).at(0, 2.1, -7.5));
  return P;
}, { sparks: 0.4 });
O('Game controller', ['controller', 'xbox controller', 'ps5 controller', 'gamepad', 'joystick'], 16, 'plasticHard', 'Electronics', () => {
  const b = mat({ p: 'plastic', c: '#1e1f24', r: 0.4 });
  return [G.box(11, 3.2, 6.5, b, { r: 1.5 }), G.capsule(2.2, 3.6, b).rx(PI / 2.4).ry(0.4).at(-4.6, 1.6, 2.8), G.capsule(2.2, 3.6, b).rx(PI / 2.4).ry(-0.4).at(4.6, 1.6, 2.8),
    G.cyl(0.8, 1, mat({ p: 'rubber', c: '#333' })).at(-2.6, 3, -0.6), G.cyl(0.8, 1, mat({ p: 'rubber', c: '#333' })).at(1.8, 3, 0.9),
    ...['#3ae86a', '#e83a3a', '#3a8ae8', '#e8d83a'].map((c, i) => G.sphere(0.42, mat({ p: 'plastic', c, r: 0.2, cc: 1 })).at(3.3 + [0, 0.8, -0.8, 0][i], 3.15, -1.2 + [0.8, 0, 0, -0.8][i]))];
}, { tweak: { breakAt: 0.35 } });
O("Rubik's cube", ['rubiks cube', 'rubix cube', 'puzzle cube', 'cube'], 5.7, 'plasticHard', 'Toys', () => {
  const face = c => label(256, 256, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = c; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { g.beginPath(); g.roundRect(8 + i * 82, 8 + j * 82, 76, 76, 12); g.fill(); } });
  const mats = ['#e83a1a', '#ff9a1a', '#ffffff', '#ffd81a', '#2ac83a', '#1a5ae8'].map(c => mat({ p: 'plastic', map: face(c), c: '#fff', r: 0.25, cc: 0.6 }));
  const p = G.box(5.7, 5.7, 5.7, null, { r: 0.4 });
  p.m = mats; return [p];
}, { shards: 14, tweak: { breakAt: 0.18 } });
O('Lego brick', ['lego', 'brick toy', 'building block', 'block'], 3.2, 'plasticHard', 'Toys', () => {
  const r = mat({ p: 'plastic', c: '#d8141e', r: 0.22, cc: 0.8 });
  const P = [G.box(3.15, 1.92, 1.55, r, { r: 0.05 })];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) P.push(G.cyl(0.24, 0.18, r, { segs: 24 }).at(-1.18 + i * 0.79, 1.92, -0.39 + j * 0.79));
  return P;
}, { hard: 6, tweak: { breakAt: 0.12 }, shards: 9 });
O('Toy car', ['hot wheels', 'matchbox car', 'model car', 'die cast car'], 7.5, 'metalThick', 'Toys', () => {
  const paint = mat({ p: 'paint', c: '#1a5ae8' });
  const P = [G.box(7.5, 1.2, 3.2, paint, { r: 0.45 }).at(0, 0.55, 0), G.box(3.6, 1.1, 2.8, mat({ p: 'glass', tint: '#223', th: 0.1, r: 0.05 }), { r: 0.5 }).at(-0.4, 1.6, 0)];
  for (const x of [-2.4, 2.4]) for (const z of [-1.55, 1.55]) P.push(G.cyl(0.6, 0.5, mat({ p: 'rubber', c: '#111' }), { segs: 24 }).rx(PI / 2).at(x, 0.6, z));
  return P;
}, { hard: 1.5 });
O('Action figure', ['person', 'human', 'man', 'woman', 'boy', 'girl', 'doll', 'barbie', 'toy soldier', 'figure', 'kid', 'baby', 'me', 'myself', 'brother', 'sister', 'teacher', 'mom', 'dad', 'friend'], 15, 'plasticHard', 'Toys', () => {
  const skin = mat({ p: 'plastic', c: '#e8b48a', r: 0.4 }), shirt = mat({ p: 'plastic', c: '#2a68d8', r: 0.45 }), pants = mat({ p: 'plastic', c: '#2a2c34', r: 0.5 });
  return [G.capsule(0.75, 5, pants).at(-0.85, 3.3, 0), G.capsule(0.75, 5, pants).at(0.85, 3.3, 0), G.box(3.6, 4.8, 2, shirt, { r: 0.6 }).at(0, 6.2, 0),
    G.capsule(0.55, 4, shirt).rz(0.15).at(-2.3, 8.2, 0), G.capsule(0.55, 4, shirt).rz(-0.15).at(2.3, 8.2, 0), G.sphere(1.45, skin).sc(1, 1.12, 1).at(0, 12.6, 0), G.sphere(1.5, mat({ p: 'plastic', c: '#4a2a14', r: 0.6 }), { s: [1, 0.7, 1] }).at(0, 13.4, -0.2)];
}, { hard: 3, tweak: { breakAt: 0.4 }, toy: true });

// ================================================================= SPORTS
O('Golf ball', ['golfball'], 4.3, 'rubber', 'Sports', () => {
  const dimp = label(512, 256, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); for (let y = 6; y < h; y += 12) for (let x = (y / 12 % 2) * 6; x < w; x += 12) { const gr = g.createRadialGradient(x, y, 0, x, y, 6); gr.addColorStop(0, '#303030'); gr.addColorStop(1, '#808080'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, 6, 0, PI * 2); g.fill(); } });
  return [G.sphere(2.13, mat({ p: 'plastic', c: '#f8f8f6', bump: dimp, bs: 1.5, r: 0.3, cc: 0.8 })).at(0, 2.13, 0)];
}, { hard: 60, pop: 0.5, tweak: { relax: 20 } });
O('Tennis ball', ['tennis'], 6.7, 'pressurized', 'Sports', () => {
  const felt = mottled('#d4e81a', '#c4d80a', { scale: 40, fine: 260, pores: 3 });
  const m = mat({ p: 'cloth', map: felt.map, bump: felt.bump, bs: 3, c: '#fff', sheenColor: '#f0ff8a' });
  const seam = [];
  for (let i = 0; i <= 64; i++) { const t = i / 64 * PI * 2; const v = new THREE.Vector3(Math.cos(t) * 0.86, Math.sin(2 * t) * 0.5, Math.sin(t) * 0.86).normalize().multiplyScalar(3.37); seam.push([v.x, v.y + 3.35, v.z]); }
  return [G.sphere(3.35, m).at(0, 3.35, 0), G.sweep(seam, () => 0.1, mat({ p: 'rubber', c: '#f4f4ea', r: 0.6 }), { n: 120, radial: 8 })];
}, { pop: 0.65, tweak: { sigma: 0.6, relax: 14 } });
O('Basketball', ['basket ball', 'nba ball'], 24, 'pressurized', 'Sports', () => {
  const t = label(1024, 512, (g, w, h) => { g.fillStyle = '#d8661a'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) if ((x * 7 + y * 13) % 11 < 3) { g.fillStyle = 'rgba(80,30,0,.35)'; g.fillRect(x, y, 2, 2); } g.strokeStyle = '#1a0e08'; g.lineWidth = 9; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); for (const x of [0, w / 4, w / 2, 3 * w / 4]) { g.moveTo(x, 0); g.lineTo(x, h); } g.stroke(); });
  return [G.sphere(12, mat({ p: 'rubber', map: t, c: '#fff', r: 0.65 })).at(0, 12, 0)];
}, { pop: 0.55, tweak: { sigma: 0.04, relax: 14 } });
O('Soccer ball', ['football', 'futbol', 'ball'], 22, 'pressurized', 'Sports', () => {
  const t = label(1024, 512, (g, w, h) => { g.fillStyle = '#f8f8f6'; g.fillRect(0, 0, w, h); g.fillStyle = '#151515'; for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) { const x = (c + (r % 2) * 0.5) * w / 6, y = (r + 0.5) * h / 4; g.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * PI * 2 - PI / 2; g.lineTo(x + Math.cos(a) * 42, y + Math.sin(a) * 42 * 0.9); } g.fill(); } });
  return [G.sphere(11, mat({ p: 'plastic', map: t, c: '#fff', r: 0.35, cc: 0.5 })).at(0, 11, 0)];
}, { pop: 0.55, tweak: { sigma: 0.035, relax: 14 } });
O('Bowling ball', ['bowling'], 22, 'stone', 'Sports', () => {
  const t = mottled('#1a2a8a', '#6a1a8a', { scale: 3, contrast: 2.2 });
  return [G.sphere(10.9, mat({ p: 'plastic', map: t.map, c: '#fff', r: 0.06, cc: 1 })).at(0, 10.9, 0), ...[[0, 1], [-0.25, 0.97], [0.25, 0.97]].map(([a, b]) => G.cyl(1.1, 0.4, mat({ p: 'plastic', c: '#050505' }), { segs: 24 }).at(a * 10.9, 10.9 + b * 10.9 - 0.3, 0))];
}, { hard: 1.2, shards: 14 });
O('Baseball', ['softball'], 7.4, 'rubber', 'Sports', () => {
  const seam = []; for (let i = 0; i <= 80; i++) { const t = i / 80 * PI * 2; const v = new THREE.Vector3(Math.cos(t) * 0.86, Math.sin(2 * t) * 0.5, Math.sin(t) * 0.86).normalize().multiplyScalar(3.72); seam.push([v.x, v.y + 3.7, v.z]); }
  return [G.sphere(3.7, mat({ p: 'cloth', c: '#f4f0e4', r: 0.7 })).at(0, 3.7, 0), G.sweep(seam, () => 0.09, mat({ p: 'cloth', c: '#c81e1e' }), { n: 160, radial: 6 })];
}, { hard: 40, tweak: { elastic: 0.25, relax: 3 } });
O('Hockey puck', ['puck'], 7.6, 'rubber', 'Sports', () => [G.cyl(3.8, 2.54, mat({ p: 'rubber', c: '#0c0c0c', r: 0.55 }), { chamfer: 0.2 })], { hard: 220, tweak: { elastic: 0.6 } });
O('Bowling pin', ['pin', 'skittle'], 38, 'wood', 'Sports', () => [G.lathe([[0, 0], [2.6, 0], [5.9, 10], [5.2, 19], [2.3, 26], [2.6, 30], [3.1, 33], [2.4, 37], [0, 38]], mat({ p: 'paint', c: '#f6f4ee', m: 0, r: 0.15 }), { smooth: 2, n: 90 }),
  G.lathe([[2.47, 26.4], [2.42, 27.4]], mat({ p: 'paint', c: '#c8141e', m: 0, r: 0.2 }), { n: 6 }), G.lathe([[2.47, 28.2], [2.56, 29.2]], mat({ p: 'paint', c: '#c8141e', m: 0, r: 0.2 }), { n: 6 })], { shards: 8, splinter: true, hard: 4 });

// ================================================================= METAL + TOOLS
O('Coin', ['penny', 'quarter', 'nickel', 'dime', 'euro', 'money'], 2.4, 'softMetal', 'Metal', () => {
  const face = label(256, 256, (g, w, h) => { g.fillStyle = '#888'; g.fillRect(0, 0, w, h); g.strokeStyle = '#bbb'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 110, 0, PI * 2); g.stroke(); g.fillStyle = '#c4c4c4'; g.beginPath(); g.ellipse(128, 130, 50, 64, 0, 0, PI * 2); g.fill(); text(g, 'LIBERTY', 128, 40, 26, '#bbb'); text(g, '2026', 128, 220, 24, '#bbb'); });
  return [G.lathe([[0, 0], [1.15, 0], [1.2, 0.08], [1.2, 0.08], [1.2, 0.12], [1.15, 0.15], [0, 0.15]], mat({ p: 'copper', bump: face, bs: 0.5 }), { n: 40, segs: 72 })];
}, { hard: 0.25 });
O('Gold bar', ['gold', 'gold ingot', 'bullion', 'ingot'], 18, 'softMetal', 'Metal', () => {
  const stamp = label(512, 256, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); g.strokeStyle = '#a0a0a0'; g.lineWidth = 6; g.strokeRect(80, 50, w - 160, h - 100); text(g, 'FINE GOLD 999.9', w / 2, h / 2, 34, '#a8a8a8'); });
  return [G.box(18, 4.5, 8, mat({ p: 'gold', bump: stamp, bs: 0.6 }), { r: 0.3 }).warp((x, y, z) => { const k = 1 - (y / 4.5) * 0.14; return [x * k, y, z * (1 - (y / 4.5) * 0.24)]; })];
}, { hard: 0.8 });
O('Spoon', ['spoons', 'tablespoon', 'teaspoon', 'cutlery', 'silverware'], 18, 'metalSolid', 'Metal', () => {
  const st = mat('silver');
  const shape = new THREE.Shape(); shape.moveTo(0, 0);
  const P = [G.sweep([[-9, 0.55, 0], [-4, 0.45, 0], [1, 0.75, 0], [3, 1.1, 0]], t => 0.32 + 0.25 * t, st, { n: 40, radial: 16, sx: 0.25 }).warp((x, y, z) => [x, y, z * 2.4])];
  P.push(G.sphere(2.4, st, { s: [1.45, 0.38, 1] }).warp((x, y, z) => [x, y < 0 ? y : y * 0.25, z]).at(5.8, 0.95, 0));
  return P;
}, { hard: 0.05 });
O('Fork', ['forks'], 19, 'metalSolid', 'Metal', () => {
  const st = mat('silver');
  const P = [G.sweep([[-9.5, 0.5, 0], [-3, 0.4, 0], [2, 0.8, 0], [4, 1.1, 0]], t => 0.32 + 0.2 * t, st, { n: 40, radial: 16, sx: 0.22 }).warp((x, y, z) => [x, y, z * 2.6])];
  P.push(G.box(2.2, 0.25, 2.4, st, { r: 0.1 }).at(4.9, 1, 0));
  for (let i = 0; i < 4; i++) P.push(G.sweep([[5.8, 1.13, -0.9 + i * 0.6], [9.3, 1.25, -0.9 + i * 0.6]], t => 0.13 - t * 0.06, st, { n: 16, radial: 10 }));
  return P;
}, { hard: 0.05 });
O('Wrench', ['spanner', 'tool'], 25, 'metalSolid', 'Metal', () => {
  const ch = mat('chrome');
  const s = new THREE.Shape(); s.moveTo(-9, -0.9); s.lineTo(9, -0.9); s.lineTo(9, 0.9); s.lineTo(-9, 0.9); s.closePath();
  const head = new THREE.Shape(); head.absarc(0, 0, 2.6, 0, PI * 2, false); const hole = new THREE.Path(); hole.moveTo(0.4, -1.1); hole.lineTo(3, -1.1); hole.lineTo(3, 1.1); hole.lineTo(0.4, 1.1); hole.lineTo(-0.4, 0); head.holes.push(hole);
  return [G.extrude(s, 0.8, ch, { bevel: 0.2, max: 1.2 }).rx(-PI / 2).at(0, 0.6, 0), G.extrude(head, 0.9, ch, { bevel: 0.2, max: 1 }).rx(-PI / 2).at(10.5, 0.6, 0), G.torus(1.5, 0.55, ch).rx(PI / 2).at(-10.4, 0.6, 0)];
}, { hard: 0.25 });
O('Hammer', ['claw hammer', 'mallet'], 33, 'metalSolid', 'Metal', () => {
  const w = mat({ p: 'wood', ...woodTex('#c8925a', '#9a6030', { rings: 20 }), c: '#fff', r: 0.45, cc: 0.4 });
  return [G.box(3.2, 2.4, 2.2, w, { r: 1 }).warp((x, y, z) => [x, y, z]).sc(1, 1, 1).at(0, 0, 0).sc(9.5, 1, 1).at(-1, 0, 0),
    G.box(3, 2.8, 3, mat('iron'), { r: 0.4 }).at(13.5, -0.2, 0), G.cyl(1.5, 4, mat('iron'), { segs: 40 }).rz(-PI / 2).at(15, 1.2, 0), G.box(6, 2.4, 1.2, mat('iron'), { r: 0.3 }).rz(0.35).at(10, 0, 0)];
}, { hard: 0.6 });
O('Steel pipe', ['pipe', 'metal pipe', 'tube steel', 'steel tube'], 30, 'metalThick', 'Metal', () => [G.lathe([[3, 0], [3.3, 0], [3.3, 30], [3, 30], [3, 0]], mat({ p: 'steel', c: '#a8adb2', r: 0.4 }), { n: 90, segs: 64 }).rz(PI / 2).at(15, 3.3, 0)], { hard: 0.5 });
O('Copper pipe', ['copper', 'plumbing pipe'], 30, 'metalShell', 'Metal', () => [G.lathe([[1.0, 0], [1.1, 0], [1.1, 30], [1.0, 30], [1.0, 0]], mat('copper'), { n: 90, segs: 48 }).rz(PI / 2).at(15, 1.1, 0)], { hard: 18, tweak: { crumple: 0.08, localize: 1.2 } });
O('Steel ball bearing', ['ball bearing', 'steel ball', 'metal ball', 'marble steel'], 5, 'metalSolid', 'Extreme', () => [G.sphere(2.5, mat('chrome')).at(0, 2.5, 0)], { hard: 30 });
O('Tungsten cube', ['tungsten', 'tungsten block', 'heavy cube'], 5, 'superHard', 'Extreme', () => [G.box(5, 5, 5, mat('tungsten'), { r: 0.15 })]);
O('Anvil', ['blacksmith anvil'], 45, 'metalSolid', 'Extreme', () => {
  const ir = mat({ p: 'iron', c: '#3a3c40', r: 0.5 });
  return [G.box(24, 6, 16, ir, { r: 0.8 }), G.box(14, 10, 9, ir, { r: 0.5 }).at(0, 6, 0), G.box(34, 7, 12, ir, { r: 0.6 }).at(-3, 16, 0), G.cone(6, 12, ir).warp((x, y, z) => [x, y, z * 0.9]).rz(-PI / 2).sc(1, 1, 0.9).at(14, 19.5, 0)];
}, { hard: 12 });
O('Aluminum foil ball', ['foil', 'tin foil', 'aluminium foil', 'foil ball'], 8, 'metalShell', 'Metal', () => [G.sphere(4, mat({ p: 'alu', c: '#e8eaee', r: 0.25 })).bumpy(0.55, 0.7).flatShade().at(0, 4, 0)], { tweak: { sigma: 0.1, nu: 0.25, localize: 1, crumple: 0.15 } });
O('Lead block', ['lead', 'lead brick'], 10, 'softMetal', 'Metal', () => [G.box(10, 5, 5, mat('lead'), { r: 0.2 })], { tweak: { sigma: 3 } });
O('Padlock', ['lock'], 8, 'metalThick', 'Metal', () => [G.box(6, 5, 2.4, mat('brass'), { r: 0.6 }), G.torus(2.1, 0.45, mat('chrome'), { arc: PI }).at(0, 6.4, 0), G.cyl(0.45, 1.6, mat('chrome')).at(-2.1, 4.8, 0), G.cyl(0.45, 1.6, mat('chrome')).at(2.1, 4.8, 0)], { hard: 10 });
O('Horseshoe', ['horse shoe'], 13, 'metalSolid', 'Metal', () => [G.torus(5, 0.9, mat('iron'), { arc: PI * 1.45, rs: 12 }).sc(1, 1, 0.5).rx(PI / 2).rz(PI * 0.28).warp((x, y, z) => [x, y + 0.45, z])], { hard: 0.6 });
O('Car', ['sedan', 'automobile', 'vehicle', 'tesla', 'truck', 'suv', 'pickup truck', 'van', 'jeep'], 460, 'metalShell', 'Vehicles', () => {
  const paint = mat({ p: 'paint', c: '#b8121e', m: 0.6, r: 0.22, cc: 1 });
  const glass = mat({ p: 'glass', tint: '#203040', th: 2, r: 0.04 });
  const P = [G.box(450, 70, 180, paint, { r: 30 }).warp((x, y, z) => [x, y + 30 + (x > 120 ? -(x - 120) * 0.12 * (y / 70) : 0), z])];
  P.push(G.box(230, 60, 160, glass, { r: 26 }).warp((x, y, z) => [x * (1 - (y / 60) * 0.25) + (y / 60) * 10, y, z * (1 - (y / 60) * 0.12)]).at(-20, 96, 0));
  for (const x of [-140, 140]) for (const z of [-80, 80]) P.push(G.lathe([[0, -12], [31, -12], [33, -8], [33, 8], [31, 12], [0, 12]], mat({ p: 'rubber', c: '#151515' }), { n: 30, segs: 48 }).rx(PI / 2).at(x, 33, z), G.disc(20, mat('chrome'), 0).rx(z > 0 ? PI / 2 : -PI / 2).at(x, 33, z + (z > 0 ? 12.5 : -12.5)));
  for (const z of [-60, 60]) P.push(G.sphere(10, mat({ p: 'plastic', c: '#fff', e: '#fff8e0', ei: 0.6, r: 0.05 }), { s: [0.4, 0.6, 1] }).at(224, 72, z), G.sphere(9, mat({ p: 'plastic', c: '#a00', e: '#f00', ei: 0.3 }), { s: [0.4, 0.6, 1] }).at(-224, 78, z));
  return P;
}, { hard: 40, glassCrack: true, tweak: { crumple: 0.28 } });
O('Bicycle helmet', ['helmet', 'bike helmet', 'hard hat'], 28, 'plasticShell', 'Sports', () => [G.lathe([[13.5, 0], [13.8, 0.5], [13, 6], [10, 11.5], [5, 14.5], [0, 15.2], [0, 13.8], [4.6, 13.2], [9.2, 10.4], [12, 5.6], [12.4, 0.5], [13.5, 0]], mat({ p: 'plastic', c: '#e8d01a', r: 0.25, cc: 0.8 }), { n: 90, smooth: 1 }).sc(1, 1, 1.25)], { hard: 6, tweak: { breakAt: 0.3 } });

// ================================================================= STONE, GLASS, GEMS (brittle)
O('Brick', ['bricks', 'red brick', 'clay brick'], 21.5, 'stone', 'Stone', () => [G.box(21.5, 6.5, 10.2, mat({ p: 'ceramic', ...mottled('#9a3a20', '#b85a3a', { scale: 7, speck: 0.3, speckColor: '#5a2a18', pores: 3 }), c: '#fff', r: 0.92, cc: 0, bs: 3 }), { r: 0.25 }).bumpy(0.08, 0.4)], { shards: 16, dust: '#9a4a30', hard: 0.4 });
O('Cinder block', ['concrete block', 'concrete', 'breeze block', 'cement'], 40, 'stone', 'Stone', () => {
  const c = mat({ p: 'ceramic', ...mottled('#8a8a86', '#a6a6a0', { scale: 10, speck: 0.4, speckColor: '#5a5a58', pores: 4 }), c: '#fff', r: 0.95, cc: 0, bs: 4 });
  return [G.box(40, 3, 20, c), G.box(40, 3, 20, c).at(0, 17, 0), G.box(3, 14, 20, c).at(-18.5, 3, 0), G.box(3, 14, 20, c).at(18.5, 3, 0), G.box(3, 14, 20, c).at(0, 3, 0), G.box(40, 14, 3, c).at(0, 3, -8.5), G.box(40, 14, 3, c).at(0, 3, 8.5)];
}, { shards: 18, dust: '#9a9a96', hard: 0.6 });
O('Rock', ['stone', 'boulder', 'pebble', 'granite'], 16, 'stone', 'Stone', () => [G.sphere(7, mat({ p: 'ceramic', ...mottled('#6a6560', '#8a857c', { scale: 6, speck: 0.4, speckColor: '#2a2826', pores: 3 }), c: '#fff', r: 0.9, cc: 0, bs: 3 }), { s: [1.15, 0.75, 0.95], ws: 48, hs: 36 }).bumpy(1.1, 0.25, 4).bumpy(0.3, 0.9).flatShade().at(0, 5.2, 0)], { shards: 14, dust: '#7a756c', hard: 1.5 });
O('Ice cube', ['ice', 'ice block'], 4, 'ice', 'Stone', () => [G.box(4, 4, 4, mat({ p: 'glass', tint: '#d8f0ff', th: 2, r: 0.12, ior: 1.31 }), { r: 0.5 }).bumpy(0.06, 1)], { shards: 18, juice: '#e8f6ff', juiceAt: 0.01, juiceRate: 0.3, melt: true });
O('Wood block', ['wood', 'plank', 'log', 'block of wood', '2x4', 'lumber'], 30, 'wood', 'Stone', () => [G.box(30, 9, 9, mat({ p: 'wood', ...woodTex('#d8a868', '#a87038', { rings: 12 }), c: '#fff', r: 0.7, bs: 1.5 }), { r: 0.3 })], { shards: 9, splinter: true, hard: 0.6 });
O('Diamond', ['diamonds', 'gem', 'gemstone', 'jewel', 'crystal'], 2, 'gem', 'Extreme', () => [G.lathe([[0, 0], [1, 1.2], [1, 1.32], [0.55, 1.75], [0, 1.75]], mat({ p: 'glass', tint: '#ffffff', ior: 2.42, th: 1, r: 0.0 }), { segs: 16, n: 6 }).flatShade()], { shards: 22 });
O('Ruby', ['emerald', 'sapphire'], 2, 'gem', 'Extreme', () => [G.lathe([[0, 0], [1, 1.1], [1, 1.25], [0.6, 1.6], [0, 1.6]], mat({ p: 'glass', tint: '#e0102a', ad: 0.4, ior: 1.77, th: 1, r: 0.0 }), { segs: 12, n: 6 }).flatShade()], { shards: 18, hard: 0.6 });
O('Glass marble', ['marble', 'marbles'], 1.6, 'glass', 'Glass', () => [G.sphere(0.8, mat({ p: 'glass', tint: '#9ad8ff', th: 1.6 })).at(0, 0.8, 0), G.sweep([[-0.5, 0.8, 0], [0, 0.95, 0.15], [0.5, 0.75, -0.1]], () => 0.12, mat({ p: 'plastic', c: '#ff5a1a', r: 0.2 }), { n: 16, radial: 8 })], { shards: 20, hard: 8 });
O('Prince Ruperts drop', ["prince rupert's drop", 'glass drop', 'rupert drop'], 7, 'glass', 'Extreme', () => [G.sweep(Array.from({ length: 12 }, (_, i) => [-3 + i * 0.6, 0.8 + Math.max(0, i - 6) * 0.05 * (i - 6), 0]), t => t < 0.35 ? 0.85 * Math.sqrt(Math.sin(Math.min(1, t / 0.35) * PI / 2)) : 0.85 * Math.pow(1 - (t - 0.35) / 0.65, 1.8) + 0.04, mat({ p: 'glass', tint: '#f0faff', th: 1 }), { n: 60, radial: 32 })], { shards: 60, hard: 20, explosive: true });

// ================================================================= PLUSH ANIMALS (no live animals in the press)
const ANIMALS = {
  'Plush dog': [['dog', 'puppy', 'doggy', 'dogs'], '#c8925a', { ears: 'floppy', tail: true }], 'Plush cat': [['cat', 'kitten', 'kitty', 'cats'], '#8a8a8e', { ears: 'pointy', tail: true }],
  'Plush bunny': [['bunny', 'rabbit', 'hare'], '#f2ece4', { ears: 'long', tail: true }], 'Plush pig': [['pig', 'piggy', 'hog'], '#f4a8b8', { ears: 'pointy', tail: true }],
  'Plush frog': [['frog', 'toad'], '#4ab83a', { ears: 'none' }], 'Plush elephant': [['elephant'], '#9aa0aa', { ears: 'floppy', trunk: true }],
  'Plush panda': [['panda'], '#f4f4f0', { ears: 'round', belly: '#f8f8f4' }], 'Plush fox': [['fox'], '#e8741a', { ears: 'pointy', tail: true, belly: '#fff' }],
  'Plush lion': [['lion', 'tiger', 'leopard'], '#e8b04a', { ears: 'round', tail: true }], 'Plush monkey': [['monkey', 'ape', 'gorilla', 'chimp'], '#7a4a2a', { ears: 'floppy', belly: '#e8c09a' }],
  'Plush dinosaur': [['dinosaur', 't rex', 'trex', 'dino', 'dragon', 'godzilla'], '#3aa84a', { ears: 'none', tail: true }], 'Plush unicorn': [['unicorn', 'horse', 'pony'], '#f4d8f0', { ears: 'pointy', tail: true }],
  'Plush shark': [['shark', 'fish', 'whale', 'dolphin'], '#6a8aa8', { ears: 'none', tail: true }], 'Plush cow': [['cow', 'bull', 'sheep', 'goat'], '#f4f4f0', { ears: 'floppy', belly: '#f4b8c0' }],
  'Plush chicken': [['chicken', 'bird', 'penguin', 'owl', 'parrot'], '#f4e8c8', { ears: 'none', tail: true }], 'Plush mouse': [['mouse', 'rat', 'hamster'], '#a8a0a0', { ears: 'round', tail: true }],
};
for (const [name, [keys, c, o]] of Object.entries(ANIMALS)) O(name, keys, 22, 'plush', 'Toys', () => plushAnimal(c, o), { plush: true });

export const CATALOG = L;
export const CATEGORIES = ['Food', 'Drinks', 'Household', 'Toys', 'Sports', 'Glass', 'Electronics', 'Metal', 'Stone', 'Danger', 'Extreme', 'Vehicles'];

// ================================================================= search
const norm = s => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const sing = w => w.length > 3 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && w.endsWith('es') && /(ch|sh|x|ss|o)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// best matches for a query, best first: [{obj, score}]
export function search(q, limit = 8) {
  const Q = norm(q); if (!Q) return [];
  const Qs = Q.split(' ').map(sing).join(' ');
  const out = [];
  for (const o of L) {
    let best = 0;
    for (const k of [o.name, ...o.keys]) {
      const K = norm(k), Ks = K.split(' ').map(sing).join(' ');
      let s = 0;
      if (K === Q || Ks === Qs) s = 100;
      else if (K.startsWith(Q) || Ks.startsWith(Qs)) s = 80 - (K.length - Q.length) * 0.5;
      else if (Q.length >= 3 && (` ${Ks} `.includes(` ${Qs} `))) s = 70;
      else if (Q.length >= 3 && (` ${Qs} `.includes(` ${Ks} `)) && Ks.length >= 3) s = 66;
      else if (Q.length >= 3 && K.includes(Q)) s = 55;
      else if (Q.length >= 4) { const d = lev(Qs, Ks); const allow = Q.length >= 7 ? 2 : 1; if (d <= allow) s = 60 - d * 8; }
      if (s > best) best = s;
    }
    if (best > 0) out.push({ obj: o, score: best });
  }
  out.sort((a, b) => b.score - a.score || a.obj.name.length - b.obj.name.length);
  return out.slice(0, limit);
}

// ================================================================= stand-ins for anything not in the catalog
const WORDS = {
  beh: [
    [/\b(metal|steel|iron|aluminum|aluminium|chrome|tin|copper|brass|silver)\b/, 'metalThick'], [/\b(gold|lead)\b/, 'softMetal'],
    [/\b(glass|crystal|mirror|window|jar|bottle|bulb|lens)\b/, 'glass'], [/\b(ceramic|porcelain|china|clay pot|pottery|tile)\b/, 'ceramic'],
    [/\b(stone|rock|brick|concrete|marble|granite|cement|statue)\b/, 'stone'], [/\b(wood|wooden|tree|branch|stick|chair|table|bat|log)\b/, 'wood'],
    [/\b(rubber|bouncy|tire|tyre|eraser)\b/, 'rubber'], [/\b(foam|sponge|pillow|mattress|cushion|bread)\b/, 'foam'],
    [/\b(plush|stuffed|soft toy|teddy)\b/, 'plush'], [/\b(paper|card|cardboard|book|box|bag|newspaper|magazine)\b/, 'paper'],
    [/\b(fruit|berry|melon|grape|peach|pear|mango|kiwi|cherry|plum|fig|papaya|food|cake|pie|sandwich|tofu|meat|steak|fish|sushi|cheese)\b/, 'soft'],
    [/\b(jelly|slime|goo|squishy|gel)\b/, 'jelly'], [/\b(candle|crayon|wax|soap|lipstick)\b/, 'wax'], [/\b(ice|frozen)\b/, 'ice'],
    [/\b(ball|balloon|bubble|tire|inflatable)\b/, 'pressurized'], [/\b(phone|tablet|ipad|console|switch|xbox|playstation|tv|monitor|camera|watch|airpods|headphones|speaker|keyboard|mouse|printer|router|drone|robot|toy|plastic|lego|figure|pen)\b/, 'plasticHard'],
    [/\b(chip|chips|cracker|pretzel|cereal|cookie|nacho|toast|waffle|pringle)\b/, 'crisp'], [/\b(can|cans|tin)\b/, 'metalShell'],
  ],
  shape: [
    [/\b(ball|sphere|orb|globe|planet|moon|earth|sun|bubble|pearl|melon|orange|egg|head|bomb|balloon|grape|cherry|berry|peach|plum|onion|bead)\b/, 'sphere'],
    [/\b(can|bottle|cup|mug|jar|vase|glass|tube|candle|cylinder|barrel|drum|tin|pot|bucket|lamp|battery|thermos|flask|pringles|tank|pillar|column)\b/, 'lathe'],
    [/\b(box|block|brick|cube|book|phone|tablet|laptop|tv|monitor|console|switch|card|chip|bar|tile|crate|chest|safe|fridge|microwave|oven|toaster|wallet|keyboard|speaker|router|sandwich|cheese)\b/, 'box'],
    [/\b(stick|pen|pencil|bat|rod|pole|sword|knife|bone|carrot|branch|cucumber|baguette|wand|straw|chopstick|candy|noodle|rope|snake|worm|cable)\b/, 'rod'],
    [/\b(ring|donut|doughnut|tire|tyre|wheel|bagel|hoop|bracelet)\b/, 'ring'],
    [/\b(plate|disc|disk|coin|frisbee|pancake|pizza|cd|dvd|record|cookie|lid|puck)\b/, 'disc'],
    [/\b(pyramid|cone|hat|tree|mountain|traffic cone|horn)\b/, 'cone'],
  ],
  color: { red: '#d42020', blue: '#2a5ae8', green: '#2ab84a', yellow: '#f4d21a', orange: '#f2801a', purple: '#7a3ac8', pink: '#f47ab0', black: '#1a1a1c', white: '#f4f4f0', gray: '#8a8a8e', grey: '#8a8a8e', brown: '#7a4a24', gold: '#ffcc55', silver: '#e8eaee', cyan: '#2ad0e8', teal: '#1a9a8a', rainbow: '#ff5a5a', neon: '#7dff2a' },
};
const SIZES = { sphere: 10, lathe: 18, box: 20, rod: 25, ring: 12, disc: 15, cone: 20, blob: 15 };
function hashStr(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

export function standIn(query) {
  const Q = norm(query) || 'thing', h = hashStr(Q);
  const rnd = (k) => ((Math.imul(h ^ (k * 2654435761), 1597334677) >>> 0) % 10000) / 10000;
  let beh = null, shape = null, color = null;
  for (const [re, b] of WORDS.beh) if (re.test(Q)) { beh = b; break; }
  for (const [re, s] of WORDS.shape) if (re.test(Q)) { shape = s; break; }
  for (const [w, c] of Object.entries(WORDS.color)) if (new RegExp(`\\b${w}\\b`).test(Q)) { color = c; break; }
  beh = beh || ['plasticHard', 'metalShell', 'rubber', 'soft', 'wood', 'plasticShell', 'ceramic', 'foam'][Math.floor(rnd(1) * 8)];
  shape = shape || ['box', 'lathe', 'sphere', 'blob', 'rod', 'cone'][Math.floor(rnd(2) * 6)];
  color = color || `hsl(${Math.floor(rnd(3) * 360)}, ${50 + Math.floor(rnd(4) * 35)}%, ${40 + Math.floor(rnd(5) * 20)}%)`;
  const cHex = '#' + new THREE.Color(color).getHexString();
  const visual = {
    metalThick: { p: 'steel', c: color }, metalShell: { p: 'alu' }, softMetal: { p: 'gold' }, glass: { p: 'glass', tint: cHex }, ceramic: { p: 'ceramic', c: color },
    stone: { p: 'ceramic', c: '#8a857c', r: 0.9, cc: 0 }, wood: { p: 'wood', ...woodTex(shade(cHex, 1.25), shade(cHex, 0.7)), c: '#fff', r: 0.6 }, rubber: { p: 'rubber', c: color, r: 0.6 },
    foam: { p: 'cloth', c: color }, plush: { p: 'cloth', c: color }, paper: { p: 'paper', c: color }, soft: { p: 'food', c: color, r: 0.45, cc: 0.4 }, jelly: { p: 'food', c: color, trans: 0.7, th: 3, r: 0.1, cc: 1 },
    wax: { p: 'wax', c: color }, ice: { p: 'glass', tint: '#d8f0ff', ior: 1.31 }, pressurized: { p: 'plastic', c: color, r: 0.25, cc: 0.8 }, plasticHard: { p: 'plastic', c: color, r: 0.3, cc: 0.6 },
    crisp: { p: 'food', c: color, r: 0.7 }, plasticShell: { p: 'plastic', c: color, r: 0.3, cc: 0.5 },
  }[beh] || { p: 'plastic', c: color };
  // the name printed on it, so you can tell what it is meant to be
  const name = query.trim().slice(0, 28) || 'Thing';
  const lab = label(1024, 512, (g, w, H) => { g.fillStyle = cHex; g.fillRect(0, 0, w, H); grain(g, w, H, 0.04); for (const cx of [w * 0.25, w * 0.75]) text(g, name.toUpperCase(), cx, H / 2, Math.min(110, 1400 / Math.max(4, name.length)), shade(cHex, 0.45) === cHex ? '#fff' : (new THREE.Color(cHex).getHSL({}).l > 0.55 ? '#1a1a1a' : '#ffffff'), { weight: 900 }); });
  const body = mat({ ...visual, ...(visual.glass ? {} : { map: lab, c: '#ffffff' }) });
  const accent = mat({ p: beh.startsWith('metal') ? 'chrome' : 'plastic', c: shade(cHex, 0.6), r: 0.3 });
  const v = k => 0.75 + rnd(k) * 0.5;
  const build = () => {
    if (shape === 'sphere') return [G.sphere(5, body, { s: [v(6), v(7) * 0.9, v(8)] }).at(0, 5, 0)];
    if (shape === 'ring') return [G.torus(5, 1.8 * v(6), body).rx(PI / 2).at(0, 1.8, 0)];
    if (shape === 'disc') return [G.cyl(7, 1.2 * v(6), body, { chamfer: 0.4 })];
    if (shape === 'cone') return [G.cone(6 * v(6), 14 * v(7), body), G.cyl(6.4 * v(6), 0.8, accent)];
    if (shape === 'rod') return [G.capsule(1.2 * v(6), 20, body).rz(PI / 2).at(0, 1.3, 0), G.cyl(1.4, 2.5, accent).rz(PI / 2).at(-9.5, 1.3, 0)];
    if (shape === 'lathe') {
      const r = 3.5 * v(6), hh = 15 * v(7), neck = rnd(9) > 0.5;
      return [G.lathe(neck ? [[0, 0], [r, 0], [r, hh * 0.7], [r * 0.45, hh * 0.9], [r * 0.4, hh], [0, hh]] : [[0, 0], [r, 0], [r * v(10), hh], [0, hh]], body, { smooth: 1, n: 70 }), G.cyl(r * (neck ? 0.42 : 1.02), 1.5, accent).at(0, hh, 0)];
    }
    if (shape === 'blob') return [G.sphere(5, body, { s: [1.3 * v(6), 0.9 * v(7), v(8)] }).bumpy(1.1, 0.25, rnd(11) * 50).at(0, 4.6, 0)];
    return [G.box(16 * v(6), 9 * v(7), 10 * v(8), body, { r: 1.2 * v(9) }), G.box(4, 1, 4, accent, { r: 0.4 }).at(16 * v(6) * 0.25, 9 * v(7), 0)];
  };
  const extra = beh === 'soft' ? { juice: shade(cHex, 1.3), juiceAt: 0.1 } : beh === 'pressurized' ? { pop: 0.5 } : beh === 'glass' || beh === 'ceramic' || beh === 'stone' ? { shards: 20 } : {};
  return { name, keys: [], cm: SIZES[shape] || 15, beh, cat: 'Custom', build, standIn: true, shape, ...extra };
}
