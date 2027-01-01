// maps.js — the 9 arenas. Each map: height(x,z), build(K, rnd) using the world kit, look (sky/fog/light), music theme.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cornMat, hayMat, pumpkinGeo } from './trees.js';

// smooth value noise
function hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
export function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, z) => noise(x, z) * .55 + noise(x * 2.1, z * 2.1) * .3 + noise(x * 4.3, z * 4.3) * .15;
const sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const C = (h) => new THREE.Color(h);

// scatter helper: n things where K.free says there is room
function scatter(K, n, r, fn, area = 74, tries = 30) {
  let made = 0;
  for (let i = 0; i < n * tries && made < n; i++) {
    const x = (K.rnd() - .5) * area * 2, z = (K.rnd() - .5) * area * 2;
    if (!K.free(x, z, r)) continue;
    if (fn(x, z) !== false) made++;
  }
}

// ---------------------------------------------------------------- Nature Walk
const riverZ = x => Math.sin(x / 22) * 14 + Math.sin(x / 9) * 3;
const trail = (x, z) => Math.abs(z - (Math.sin(x / 18) * 22 - 8 + x * .4));
const nature = {
  id: 'nature', name: 'Nature Walk', music: 'nature', surface: 'grass',
  blurb: 'Forest trails, a creek with bridges and a lookout tower in the middle.',
  ground: { kind: 'grass', color: 0x587a33 }, tufts: 0x6f9a3c, water: -.7, waterColor: 0x2e5f5a,
  sky: { elev: 38, azim: 140, turb: 4, ray: 1.6 }, fog: [0xb9cfd8, .0065], sun: [0xfff2d8, 3.2], hemi: [0xcfe3ff, 0x4a5a2a, .9], exposure: .62,
  height(x, z) {
    let h = fbm(x / 26, z / 26) * 6 - 2;
    const dr = Math.abs(z - riverZ(x));
    h = h * sm(dr / 10) + (-1.8) * (1 - sm(dr / 6));
    return h;
  },
  terrain: { layers: ['rocky_terrain_02', 'forrest_ground_01', 'mossy_rock', 'brown_mud_02'], tiles: [5, 4, 4, 4], tints: [0xe6f0d8, 0xffffff, 0xd8d8d0, 0xffffff], rim: 1, pad: 0, rockTex: 'mossy_rock',
    mix(x, z, y, sl, o) { o[0] = Math.max(1 - sm((trail(x, z) - 1.2) / 1.6), sm((noise(x / 9, z / 9) - .62) / .15) * .8); o[1] = sm((sl - .45) / .35); o[2] = sm((-.3 - y) / .7); } },
  groundTint(x, z, y, c) {
    if (trail(x, z) < 2.2) c.lerp(C(0xa58a62), 1 - sm((trail(x, z) - 1) / 1.2));
    if (y < -.4) c.lerp(C(0x7a6a50), sm((-.4 - y) / .8));
  },
  tuftOk(x, z) { return trail(x, z) > 2.5; },
  build(K, r) {
    const { T } = K;
    // bridges over the creek
    for (const bx of [-30, 0, 30]) {
      const z0 = riverZ(bx), y = .3;
      K.box(bx, y, z0, 3.2, .35, 14, T.plank(0x7a5a38));
      for (const s of [-1.5, 1.5]) for (let k = -6; k <= 6; k += 2) K.box(bx + s, y + .35, z0 + k, .14, .9, .14, T.plank(0x6a4c30), { collide: false });
      for (const s of [-1.5, 1.5]) K.box(bx + s, y + 1.15, z0, .1, .1, 14, T.plank(0x6a4c30), { collide: false });
    }
    // lookout tower in the centre: legs, platform, ramp
    const ty = K.h(0, 20);
    for (const [lx, lz] of [[-2.5, 17.5], [2.5, 17.5], [-2.5, 22.5], [2.5, 22.5]]) K.box(lx, null, lz, .4, 6.5 + (ty - K.h(lx, lz)), .4, T.bark(0x5d4630));
    K.box(0, ty + 6, 20, 6.4, .35, 6.4, T.plank(0x8a6a45));
    for (let i = 0; i < 12; i++) K.box(-4.2, ty + i * .52 - .3, 12.6 + i * .62, 1.6, .5, .66, T.plank(0x7a5a38));
    K.box(0, ty + 6.35, 23.1, 6.4, 1, .15, T.plank(0x6a4c30)); K.box(3.1, ty + 6.35, 20, .15, 1, 6.4, T.plank(0x6a4c30));
    K.chest(0, 20, 4, ty + 6.35);
    // trees
    scatter(K, 170, 2.5, (x, z) => { if (trail(x, z) < 3 || Math.abs(z - riverZ(x)) < 6) return false; const k = r(); K.tree(x, z, k < .45 ? 'oak' : k < .7 ? 'pine' : 'birch', .85 + r() * .4); });
    scatter(K, 60, 1.2, (x, z) => { if (trail(x, z) < 2) return false; K.rock(x, z, .5 + r() * 1.6); });
    scatter(K, 90, 1, (x, z) => { if (trail(x, z) < 2.5) return false; K.bush(x, z, .7 + r() * .7, r() < .5 ? 0x3e6b2c : 0x4f7a30); });
    scatter(K, 18, 3, (x, z) => { K.log(x, z, 4 + r() * 3, r() < .5 ? 'x' : 'z'); });
    scatter(K, 140, .6, (x, z) => { if (trail(x, z) < 2.5 || Math.abs(z - riverZ(x)) < 4) return false; K.prop('fern', x, z, { s: .9 + r() * .8, ry: r() * 6, collide: false, shadow: false }); });
    scatter(K, 12, 1.6, (x, z) => { if (trail(x, z) < 3) return false; K.prop('stump', x, z, { s: .8 + r() * .4, ry: r() * 6 }); });
    scatter(K, 14, 1.6, (x, z) => { if (trail(x, z) < 3) return false; K.prop('boulder', x, z, { s: .8 + r() * 1.1, ry: r() * 6, sink: .2 }); });
    // picnic tables + trail signs
    scatter(K, 8, 2.5, (x, z) => { if (trail(x, z) > 7) return false; K.box(x, null, z, 2.2, .78, .9, T.plank(0x8a6a45)); K.box(x, null, z + .9, 2.2, .45, .35, T.plank(0x7a5a38)); K.box(x, null, z - .9, 2.2, .45, .35, T.plank(0x7a5a38)); });
  },
};

// ---------------------------------------------------------------- Paintball Maze
const paintball = {
  id: 'paintball', name: 'Paintball Maze', music: 'paintball', surface: 'grass',
  blurb: 'A plywood maze in the middle, bright bunkers and splattered walls all around.',
  ground: { kind: 'grass', color: 0x4f8a2c }, tufts: 0x5f9a35, chests: 26,
  sky: { elev: 55, azim: 200, turb: 3, ray: 1.2 }, fog: [0xcfe0ea, .004], sun: [0xffffff, 3.4], hemi: [0xdff0ff, 0x3a5a20, 1], exposure: .6,
  height(x, z) { return noise(x / 40, z / 40) * 1.2; },
  terrain: { layers: ['rocky_terrain_02', 'gravel_ground_01', 'park_dirt', 'leafy_grass'], tiles: [5, 4, 4, 4], tints: [0xf0ffe8, 0xffffff, 0xffffff, 0xffffff], rim: 2, pad: 0,
    mix(x, z, y, sl, o) { o[0] = Math.abs(x) < 34 && Math.abs(z) < 34 ? 1 - sm((Math.max(Math.abs(x), Math.abs(z)) - 32) / 2) : 0; o[1] = sm((noise(x / 6, z / 6) - .6) / .2) * .9; o[2] = sm((noise(x / 13 + 5, z / 13) - .45) / .2) * .7; } },
  groundTint(x, z, y, c) { if (Math.abs(x) < 34 && Math.abs(z) < 34) c.lerp(C(0xb7a47a), .55); },
  build(K, r) {
    const { T } = K;
    // maze: 9x9 cells of 7 m, recursive backtracker
    const N = 9, S = 7, o = -N * S / 2, wallM = T.plank(0xc8a874), hgt = 2.6;
    const vis = Array(N * N).fill(false), wallsH = [], wallsV = [];
    for (let i = 0; i <= N; i++) { wallsH.push(Array(N).fill(true)); wallsV.push(Array(N).fill(true)); }
    const stack = [[(N / 2) | 0, (N / 2) | 0]]; vis[((N / 2) | 0) * N + ((N / 2) | 0)] = true;
    while (stack.length) {
      const [cx, cz] = stack[stack.length - 1];
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => [cx + dx, cz + dz, dx, dz]).filter(([x, z]) => x >= 0 && z >= 0 && x < N && z < N && !vis[x * N + z]);
      if (!nb.length) { stack.pop(); continue; }
      const [nx, nz, dx, dz] = nb[(r() * nb.length) | 0];
      if (dx) wallsV[Math.max(cx, nx)][cz] = false; else wallsH[Math.max(cz, nz)][cx] = false;
      vis[nx * N + nz] = true; stack.push([nx, nz]);
    }
    // extra openings so it's not a pure maze (more routes for fights), and entrances on every side
    for (let i = 0; i < 18; i++) { const a = (r() * (N - 1) + 1) | 0, b = (r() * N) | 0; if (r() < .5) wallsV[a][b] = false; else wallsH[a][b] = false; }
    for (const k of [0, N]) { wallsV[k][(N / 2) | 0] = false; wallsH[k][(N / 2) | 0] = false; wallsV[k][1] = false; wallsH[k][N - 2] = false; }
    const splats = [0xff2d6f, 0x2dd4ff, 0xfff02d, 0x7bff2d, 0xff8a1f, 0xb44dff];
    const splatM = splats.map(c => K.W.M('splat' + c, { color: c, roughness: .5 }));
    const splat = (x, y, z, nx, nz) => { const s = .4 + r() * .9; K.mesh(K.GEO.ball, splatM[(r() * 6) | 0], x + nx * .08, y, z + nz * .08, nx ? .03 : s, s * (.6 + r() * .5), nz ? .03 : s, 0, 0, 0, false); };
    for (let i = 0; i <= N; i++) for (let j = 0; j < N; j++) {
      if (wallsV[i][j]) { const x = o + i * S, z = o + j * S + S / 2; K.box(x, null, z, .25, hgt, S + .25, wallM); if (r() < .7) splat(x, 1 + r() * 1.2, z + (r() - .5) * 5, r() < .5 ? 1 : -1, 0); }
      if (wallsH[i][j]) { const z = o + i * S, x = o + j * S + S / 2; K.box(x, null, z, S + .25, hgt, .25, wallM); if (r() < .7) splat(x + (r() - .5) * 5, 1 + r() * 1.2, z, 0, r() < .5 ? 1 : -1); }
    }
    // corner towers of the maze with a ladder of steps
    for (const [tx, tz] of [[o - 3, o - 3], [-o + 3, -o + 3], [-o + 3, o - 3], [o - 3, -o + 3]]) {
      K.box(tx, null, tz, 3.2, 4, 3.2, T.plank(0x9a7a50));
      const sg = Math.sign(tx); for (let i = 0; i < 8; i++) K.box(tx + sg * (1.6 + .3 + (7 - i) * .55), null, tz, .55, (i + 1) * .5, 1.2, T.plank(0x8a6a45));
    }
    // inflatable bunkers
    const bunkC = [0xe8322f, 0x2462d9, 0xf2c02a, 0x1f9e4a, 0xff7a1a, 0x9b3be0];
    const vinyl = bunkC.map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: .42, metalness: 0, clearcoat: .6, clearcoatRoughness: .25 }));
    scatter(K, 70, 2, (x, z) => {
      if (Math.abs(x) < 36 && Math.abs(z) < 36) return false;
      const ci = (r() * 6) | 0, m = vinyl[ci];
      const k = r();
      if (k < .35) K.cyl(x, null, z, .7 + r() * .4, 1.6 + r() * 1.2, m);                       // can
      else if (k < .6) { K.box(x, null, z, 3.5, 1.3, 1.1, m); }                                 // snake
      else if (k < .8) { K.mesh(K.GEO.cone, m, x, K.h(x, z) + .9, z, 1.4, 1.8, 1.4); K.collider(x - 1, K.h(x, z), z - 1, x + 1, K.h(x, z) + 1.6, z + 1); } // dorito
      else { K.box(x, null, z, 2.2, 2.2, 2.2, m); }                                             // cube
    });
    // netting posts around the outside
    for (let i = -7; i <= 7; i++) for (const s of [-1, 1]) { K.cyl(i * 10.5, null, s * 77, .12, 7, T.metal(0x444444), { collide: false }); K.cyl(s * 77, null, i * 10.5, .12, 7, T.metal(0x444444), { collide: false }); }
    K.chest(0, 0, 4);
  },
};

// ---------------------------------------------------------------- Junkyard
const junk = {
  id: 'junkyard', name: 'Junkyard', music: 'junkyard', surface: 'dirt',
  blurb: 'Stacks of crushed cars, shipping containers and a big crane to climb.',
  ground: { kind: 'dirt', color: 0x7b6a55 }, chests: 26,
  sky: { elev: 22, azim: 250, turb: 8, ray: 2.5 }, fog: [0xc9b49a, .009], sun: [0xffd9a8, 3], hemi: [0xe0d0c0, 0x4a3a2a, .8], exposure: .62,
  height(x, z) { return fbm(x / 30, z / 30) * 2.2; },
  terrain: { layers: ['gravel_ground_01', 'brown_mud_02', 'dry_ground_01', 'rocky_gravel'], tiles: [4, 4, 5, 3], tints: [0xffffff, 0xb0a8a0, 0xffffff, 0xffffff], rim: 1, pad: 2,
    mix(x, z, y, sl, o) { const n = noise(x / 7, z / 7); o[0] = sm((n - .58) / .1) * .9; o[1] = 1 - sm((Math.min(Math.abs(x), Math.abs(z)) - 3) / 2.5); o[2] = sm((noise(x / 4 + 9, z / 4) - .6) / .2) * .6; } },
  groundTint(x, z, y, c) { const n = noise(x / 7, z / 7); if (n > .62) c.lerp(C(0x3e3a35), .6); if (Math.abs(x) < 4 || Math.abs(z) < 4) c.lerp(C(0x8a7d6a), .5); },
  build(K, r) {
    const { T } = K;
    // tyre piles, drums, fuel cans, generators
    scatter(K, 22, 1.4, (x, z) => { if (Math.abs(x) < 5 || Math.abs(z) < 5) return false; let y = K.h(x, z) - .02; const n = 1 + ((r() * 4) | 0); for (let k = 0; k < n; k++) { K.prop('tyre', x + (r() - .5) * .15, z + (r() - .5) * .15, { y, s: 1.25, ry: r() * 6, collide: k === n - 1 }); y += .19; } K.collider(x - .38, K.h(x, z), z - .38, x + .38, y, z + .38); });
    scatter(K, 16, 1.2, (x, z) => { if (Math.abs(x) < 5 || Math.abs(z) < 5) return false; K.prop(r() < .5 ? 'tyre_up' : 'generator', x, z, { s: 1.2, ry: r() * 6 }); });
    scatter(K, 30, .8, (x, z) => { K.prop(['jerrycan', 'propane', 'barrel', 'barrel_blue'][(r() * 4) | 0], x, z, { s: 1.1, ry: r() * 6 }); });
    const carC = [0x8a2a22, 0x2a4a7a, 0x3d6a3a, 0xb0a070, 0x555a60, 0x7a5a2a, 0x9a9a9a];
    // crushed car stacks
    scatter(K, 34, 3.2, (x, z) => {
      if (Math.abs(x) < 5 || Math.abs(z) < 5) return false;
      let y = null; const n = 1 + ((r() * 4) | 0), ry = r() < .5 ? 0 : Math.PI / 2;
      for (let i = 0; i < n; i++) { y = K.box(x + (r() - .5) * .4, y, z + (r() - .5) * .4, 4, .95, 1.9, T.metal(carC[(r() * 7) | 0], 1), { ry }); }
    });
    // shipping containers: some open-ended corridors you can walk through
    const contC = [0xb3432a, 0x2a6a8a, 0x3a7a3a, 0xc08a2a, 0x6a2a6a];
    scatter(K, 16, 7, (x, z) => {
      if (Math.abs(x) < 6 || Math.abs(z) < 6) return false;
      const m = T.corr(contC[(r() * 5) | 0]), y = K.h(x, z) - .1, along = r() < .5;
      const L = 12, Wd = 2.5, H = 2.6;
      if (along) { K.box(x, y, z - Wd / 2, L, H, .12, m); K.box(x, y, z + Wd / 2, L, H, .12, m); K.box(x, y + H, z, L, .12, Wd + .12, m); }
      else { K.box(x - Wd / 2, y, z, .12, H, L, m); K.box(x + Wd / 2, y, z, .12, H, L, m); K.box(x, y + H, z, Wd + .12, .12, L, m); }
      if (r() < .4) K.chest(x, z, null, y + .05);
    });
    // tyre piles
    const tyre = new THREE.TorusGeometry(.42, .17, 8, 16);
    scatter(K, 26, 1.4, (x, z) => { const y = K.h(x, z); const n = 2 + ((r() * 5) | 0); for (let i = 0; i < n; i++) K.mesh(tyre, T.color(0x1c1c1c, .9), x, y + .17 + i * .32, z, 1, 1, 1, 0, Math.PI / 2, 0); K.collider(x - .55, y, z - .55, x + .55, y + n * .32, z + .55); });
    // scrap piles
    scatter(K, 30, 2, (x, z) => { const y = K.h(x, z); for (let i = 0; i < 6; i++) K.mesh(K.GEO.box, T.metal(0x6a5a4a, 1), x + (r() - .5) * 2, y + r() * .6, z + (r() - .5) * 2, .4 + r() * 1.5, .1 + r() * .4, .3 + r() * 1.2, r() * 6, (r() - .5) * .6, (r() - .5) * .6); K.collider(x - 1, y, z - 1, x + 1, y + .8, z + 1); });
    // crane in the middle: tower of steps up to a deck, long boom
    const cy = K.h(0, 0);
    K.box(0, cy, 0, 3, 9, 3, T.metal(0xd8a020, .4));
    for (let i = 0; i < 17; i++) K.box(3.1, cy + i * .55 - .4, -4 + i * .5, 1.4, .5, .6, T.metal(0x888888, .6));
    K.box(0, cy + 9, 0, 5, .3, 5, T.metal(0xd8a020, .4));
    K.box(9, cy + 10.5, 0, 22, .6, .9, T.metal(0xd8a020, .4), { collide: false });
    K.chest(0, 0, 4, cy + 9.3);
    // light poles
    for (const [x, z] of [[-25, 0], [25, 0], [0, -25], [0, 25]]) K.cyl(x, null, z, .15, 9, T.metal(0x555555), {});
  },
};

// ---------------------------------------------------------------- Main Street
const town = {
  id: 'town', name: 'Main Street', music: 'town', surface: 'stone',
  blurb: 'Brick shops, parked cars, rooftops you can climb and a fountain square.',
  ground: { kind: 'concrete', color: 0x8d8a84 }, chests: 26,
  sky: { elev: 30, azim: 110, turb: 5, ray: 2 }, fog: [0xc4ccd4, .006], sun: [0xfff0dc, 3.2], hemi: [0xd8e6ff, 0x50504a, .9], exposure: .6,
  height(x, z) { return 0; },
  terrain: { layers: ['concrete_pavement', 'asphalt_02', 'stone_wall', 'rocky_terrain_02'], tiles: [3, 5, 2.5, 5], tints: [0xffffff, 0xd0d0d0, 0xe0d8cc, 0xffffff], rim: 2, pad: 0,
    mix(x, z, y, sl, o) {
      const road = Math.min(Math.abs(x), Math.abs(z), Math.abs(x - 40), Math.abs(x + 40), Math.abs(z - 40), Math.abs(z + 40));
      o[0] = 1 - sm((road - 4.4) / .5);
      o[1] = Math.hypot(x, z) < 13 ? 1 - sm((Math.hypot(x, z) - 12) / 1) : 0;
      if (o[0] > .5) o[1] = 0;
    } },
  groundTint(x, z, y, c) {
    const road = (Math.abs(x) < 5 || Math.abs(z) < 5 || Math.abs(x - 40) < 4 || Math.abs(x + 40) < 4 || Math.abs(z - 40) < 4 || Math.abs(z + 40) < 4);
    if (road) c.set(0x55575a); else if (Math.hypot(x, z) < 13) c.set(0xc8bca8); else c.lerp(C(0xa8a49c), .3);
    if (road && ((Math.abs(x) < .15 && Math.abs(z) > 6 && (z % 6 + 6) % 6 < 3) || (Math.abs(z) < .15 && Math.abs(x) > 6 && (x % 6 + 6) % 6 < 3))) c.set(0xe8d070);
  },
  build(K, r) {
    const { T } = K;
    // painted road markings: dashed yellow centre lines, white edge lines
    const paint = K.W.M('paintY', { color: 0xd8b840, roughness: .75 }), white = K.W.M('paintW', { color: 0xe8e8e2, roughness: .75 });
    for (let a = -76; a < 76; a += 6) {
      if (Math.abs(a) < 6) continue;
      K.box(0, .005, a + 1.5, .14, .02, 3, paint, { collide: false, shadow: false }); K.box(a + 1.5, .005, 0, 3, .02, .14, paint, { collide: false, shadow: false });
    }
    for (const e of [-4.6, 4.6]) { K.box(e, .005, 0, .12, .02, 152, white, { collide: false, shadow: false }); K.box(0, .005, e, 152, .02, .12, white, { collide: false, shadow: false }); }
    const bricks = [0x9a4b36, 0x7a4a3a, 0xa8714a, 0x8a8a8a, 0x6a5a4a];
    const lots = [];
    for (const bx of [-60, -22, 22, 60]) for (const bz of [-60, -22, 22, 60]) lots.push([bx, bz]);
    for (const [bx, bz] of lots) {
      for (let k = 0; k < 2; k++) {
        const x = bx + (k ? 8 : -8) * (Math.abs(bx) > 50 ? 0 : 1) + (r() - .5) * 2, z = bz + (k ? -7 : 7) * (Math.abs(bx) > 50 ? 1 : 0);
        if (!K.free(x, z, 6)) continue;
        const w = 9 + r() * 3, d = 9 + r() * 2, h = 4 + ((r() * 2) | 0) * 1.5;
        const door = Math.abs(x) > Math.abs(z) ? (x > 0 ? 'w' : 'e') : (z > 0 ? 'n' : 's');
        const y = K.house(x, z, w, d, h, T.brick(bricks[(r() * 5) | 0]), T.color(0x3a3a3c, .9), door);
        if (r() < .7) K.chest(x + (r() - .5) * 3, z + (r() - .5) * 3, null, y + .12);
        // awning
        K.mesh(K.GEO.box, T.color([0xb83a3a, 0x3a6ab8, 0x3a9a5a, 0xd8a030][(r() * 4) | 0], .8), x, y + 2.9, z, w * .7, .08, d * .7 + 2.2, 0, 0, 0);
      }
    }
    // fountain
    K.cyl(0, null, 0, 5, .7, T.stone(0xcfc8b8));
    K.cyl(0, null, 0, .6, 2.4, T.stone(0xcfc8b8));
    K.mesh(K.GEO.cyl, K.W.M('fwater', { color: 0x4a8aa0, roughness: .05, metalness: .2, transparent: true, opacity: .8 }), 0, .72, 0, 4.6, .05, 4.6, 0, 0, 0, false);
    // parked cars along the roads
    const carC = [0xb82a2a, 0x2a4ab8, 0xe8e8e8, 0x1a1a1a, 0x3a7a5a, 0xd8b030];
    const paints = carC.map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: .32, metalness: .55, clearcoat: 1, clearcoatRoughness: .06 }));
    const cabG = new THREE.BoxGeometry(1, 1, 1), cp = cabG.attributes.position;
    for (let i = 0; i < cp.count; i++) if (cp.getY(i) > 0) cp.setX(i, cp.getX(i) * .62 - .06);
    cabG.computeVertexNormals();
    const bodyG = new RoundedBoxGeometry(1, 1, 1, 3, .18);
    const tyre = K.W.M('tyre', { color: 0x161616, roughness: .92 }), rim = K.W.M('rim', { color: 0xb8bcc0, roughness: .25, metalness: 1 });
    const headM = K.W.M('headl', { color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: .6, roughness: .1 }), tailM = K.W.M('taill', { color: 0x8a0a0a, emissive: 0x600000, emissiveIntensity: .5, roughness: .2 });
    const trimM = K.W.M('cartrim', { color: 0x1c1c1e, roughness: .6 });
    const car = (x, z, along) => {
      const pm = paints[(r() * paints.length) | 0], ry = along ? (r() < .5 ? 0 : Math.PI) : (r() < .5 ? Math.PI / 2 : -Math.PI / 2);
      const y = K.h(x, z), c = Math.cos(ry), s = Math.sin(ry);
      const P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];      // local (length along x) -> world
      const put = (geo, mat, lx, ly, lz, sx, sy, sz, rx = 0, rz = 0) => { const [wx, wz] = P(lx, lz); K.mesh(geo, mat, wx, y + ly, wz, sx, sy, sz, ry, rx, rz); };
      put(bodyG, pm, 0, .72, 0, 4.3, .62, 1.82);                         // lower body
      put(cabG, K.T.glass(), -.15, 1.28, 0, 2.3, .62, 1.62);             // glasshouse
      put(K.GEO.box, pm, -.3, 1.6, 0, 1.34, .05, 1.6);                   // roof
      put(K.GEO.box, trimM, 2.17, .55, 0, .12, .22, 1.84); put(K.GEO.box, trimM, -2.17, .55, 0, .12, .22, 1.84);   // bumpers
      for (const sz of [-.62, .62]) { put(K.GEO.box, headM, 2.14, .82, sz, .06, .13, .34); put(K.GEO.box, tailM, -2.14, .84, sz, .06, .14, .3); }
      for (const [lx, lz] of [[-1.38, -.86], [1.38, -.86], [-1.38, .86], [1.38, .86]]) {
        put(K.GEO.cyl, tyre, lx, .36, lz, .36, .26, .36, Math.PI / 2, 0);
        put(K.GEO.cyl, rim, lx, .36, lz + Math.sign(lz) * .1, .22, .08, .22, Math.PI / 2, 0);
      }
      const [w, d] = along ? [4.3, 1.9] : [1.9, 4.3]; K.collider(x - w / 2, y, z - d / 2, x + w / 2, y + 1.6, z + d / 2);
    };
    for (let i = -66; i <= 66; i += 11) { if (Math.abs(i) < 14) continue; if (r() < .6) car(i, 3.2 * (r() < .5 ? 1 : -1), true); if (r() < .6) car(3.2 * (r() < .5 ? 1 : -1), i, false); }
    // lamp posts, benches, bins
    for (let i = -64; i <= 64; i += 16) for (const s of [-6.2, 6.2]) {
      if (!K.prop('street_lamp', i, s, { ry: s > 0 ? Math.PI / 2 : -Math.PI / 2 })) { K.cyl(i, null, s, .1, 4.5, T.metal(0x2a2a2a), { collide: false }); K.cyl(s, null, i, .1, 4.5, T.metal(0x2a2a2a), { collide: false }); }
      else K.prop('street_lamp', s, i, { ry: s > 0 ? 0 : Math.PI });
    }
    for (let i = -60; i <= 60; i += 24) for (const s of [-5.6, 5.6]) { if (Math.abs(i) < 14) continue; if (K.free(i + 5, s, .5)) K.prop('hydrant', i + 5, s, { ry: r() * 6 }); if (K.free(s, i - 5, .6)) K.prop('trash_can', s, i - 5, { ry: r() * 6 }); }
    scatter(K, 10, 1, (x, z) => { if (Math.abs(x) < 6 || Math.abs(z) < 6) return false; K.prop(r() < .5 ? 'utility_box' : 'aircon', x, z, { ry: Math.round(r() * 4) * Math.PI / 2 }); });
    scatter(K, 8, 1, (x, z) => { if (Math.abs(x) < 6 || Math.abs(z) < 6) return false; K.prop('trash_bag', x, z, { ry: r() * 6 }); K.prop('trash_bag', x + .5, z + .3, { ry: r() * 6, collide: false }); });
    scatter(K, 20, 1.2, (x, z) => { if (Math.abs(x) < 6 || Math.abs(z) < 6) return false; K.barrel(x, z, 0x3a5a3a); });
    scatter(K, 24, 1.3, (x, z) => { K.crate(x, z); });
    scatter(K, 26, 2, (x, z) => { if (Math.abs(x) < 6 || Math.abs(z) < 6) return false; K.tree(x, z, 'round', .8); }, 74, 10);
  },
};

// ---------------------------------------------------------------- Dry Creek
const canyon = {
  id: 'canyon', name: 'Dry Creek', music: 'canyon', surface: 'sand',
  blurb: 'Red rock mesas, a dry creek bed, cactus and an old mining camp.',
  ground: { kind: 'sand', color: 0xc9915a }, chests: 24,
  sky: { elev: 48, azim: 160, turb: 9, ray: 1 }, fog: [0xe8c9a0, .006], sun: [0xffe6c0, 3.6], hemi: [0xf0e0d0, 0x8a5a30, .85], exposure: .56,
  height(x, z) {
    let h = fbm(x / 35, z / 35) * 4;
    const cr = Math.abs(x - z * .3 - Math.sin(z / 14) * 8);
    h -= 2.4 * (1 - sm(cr / 7));
    return h;
  },
  terrain: { layers: ['red_sand', 'dry_riverbed_rock', 'rock_face_03', 'dry_ground_01'], tiles: [4, 4, 5, 5], tints: [0xffffff, 0xffffff, 0xf0c8a8, 0xffd8b8], gain: [1.2, 1, 1, 1.1], rim: 1, pad: 2, rockTex: 'rock_face_03',
    mix(x, z, y, sl, o) { o[0] = sm((-.7 - y) / .7); o[1] = sm((sl - .4) / .3); o[2] = sm((noise(x / 9, z / 9) - .55) / .2) * .7; } },
  groundTint(x, z, y, c) { if (y < -.6) c.lerp(C(0xa8825a), .6); c.lerp(C(0xd4a070), noise(x / 9, z / 9) * .3); },
  build(K, r) {
    const { T } = K;
    scatter(K, 26, 1.8, (x, z) => { K.prop('boulder', x, z, { s: .9 + r() * 1.4, ry: r() * 6, sink: .25 }); });
    const rockC = [0xa8563a, 0xb8693e, 0x9a4a32];
    // mesas: stacked slabs, climbable by steps of slabs
    scatter(K, 9, 9, (x, z) => {
      let y = K.h(x, z) - .5, w = 12 + r() * 6, d = 10 + r() * 6;
      for (let l = 0; l < 3; l++) { y = K.box(x + (r() - .5), y, z + (r() - .5), w, 1.6 + r() * .8, d, T.stone(rockC[l % 3])); w *= .78; d *= .78; }
      if (r() < .7) K.chest(x, z, 3, y);
    }, 60);
    scatter(K, 45, 1.5, (x, z) => { K.rock(x, z, .7 + r() * 2.2, rockC[(r() * 3) | 0]); });
    // cactus
    const cm = T.color(0x4f7a3a, .85);
    scatter(K, 55, 1.2, (x, z) => { const y = K.h(x, z), h = 2 + r() * 2.5; K.cyl(x, y - .1, z, .28, h, cm); if (r() < .7) { K.mesh(K.GEO.cyl, cm, x + .55, y + h * .55, z, .18, .9, .18, 0, 0, Math.PI / 2); K.mesh(K.GEO.cyl, cm, x + .95, y + h * .55 + .45, z, .17, 1, .17); } });
    // mining camp shacks + water tower
    for (const [x, z] of [[-20, 25], [22, -24], [30, 18]]) { if (!K.free(x, z, 5)) continue; const y = K.house(x, z, 7, 8.5, 3.2, T.plank(0x8a6a45), T.metal(0x7a6a5a, 1), 's'); K.chest(x, z, null, y + .12); }
    const wy = K.h(0, -6);
    for (const [lx, lz] of [[-1.6, -7.6], [1.6, -7.6], [-1.6, -4.4], [1.6, -4.4]]) K.box(lx, null, lz, .3, 6, .3, T.plank(0x6a4c30));
    K.box(0, wy + 6, -6, 4.4, .3, 4.4, T.plank(0x7a5a38));
    K.cyl(0, wy + 6.3, -6, 1.8, 3, T.plank(0x7a5a38), { collide: false });
    for (let i = 0; i < 12; i++) K.box(2.8, wy + i * .5 - .3, -12 + i * .55, 1.2, .5, .6, T.plank(0x6a4c30));
    // rail track
    for (let i = -70; i < 70; i += 1.4) K.mesh(K.GEO.box, T.plank(0x5a4430), i, K.h(i, 40) + .05, 40, .3, .12, 2.4);
    for (const s of [-.7, .7]) K.mesh(K.GEO.box, T.metal(0x5a5a5a, .8), 0, K.h(0, 40) + .2, 40 + s, 140, .12, .08);
    scatter(K, 14, 1.3, (x, z) => { K.barrel(x, z, 0x8a5a2a); });
  },
};

// ---------------------------------------------------------------- Snow Day (winter)
const winter = {
  id: 'winter', name: 'Snow Day', season: 'Winter', music: 'winter', surface: 'snow', weather: 'snow',
  blurb: 'Snowy pines, a frozen pond you can skate on, snow forts and log cabins.',
  ground: { kind: 'snow', color: 0xeef2f6, rough: .8 }, water: -.4, ice: true,
  sky: { elev: 16, azim: 200, turb: 10, ray: 3 }, fog: [0xdbe4ee, .011], sun: [0xffe8d8, 2.6], hemi: [0xe8f0ff, 0x8090a0, 1.05], exposure: .55,
  height(x, z) { let h = fbm(x / 30, z / 30) * 4 - 1; const d = Math.hypot(x - 8, z + 4); h = h * sm(d / 24) + (-1.4) * (1 - sm(d / 18)); return h; },
  terrain: { layers: ['snow_02', 'snow_02', 'rock_face_03', 'forest_leaves_02'], tiles: [6, 11, 5, 4], tints: [0xffffff, 0xe0ecff, 0xc8c8d0, 0xd8d8e0], rim: 0, pad: -1, rockTex: 'rock_face_03', roughC: .7,
    mix(x, z, y, sl, o) { o[0] = sm((noise(x / 6, z / 6) - .4) / .3) * .7; o[1] = sm((sl - .55) / .35) * .8; } },
  groundTint(x, z, y, c) { c.lerp(C(0xd8e4f0), noise(x / 6, z / 6) * .4); },
  build(K, r) {
    const { T } = K;
    const snowM = T.color(0xf4f7fa, .75);
    scatter(K, 150, 2.5, (x, z) => { if (Math.hypot(x - 8, z + 4) < 19) return false; K.tree(x, z, 'snowpine', .8 + r() * .5); });
    // snow forts: low walls with gaps
    scatter(K, 14, 5, (x, z) => { const y = K.h(x, z) - .1; K.box(x, y, z - 2.5, 5, 1.3, .9, snowM); K.box(x - 2.5, y, z + .3, .9, 1.3, 3.5, snowM); K.box(x + 2.5, y, z + .3, .9, 1.3, 2, snowM); });
    // snowmen
    scatter(K, 14, 1.5, (x, z) => { const y = K.h(x, z); K.mesh(K.GEO.sphere, snowM, x, y + .55, z, .7, .65, .7); K.mesh(K.GEO.sphere, snowM, x, y + 1.45, z, .5, .48, .5); K.mesh(K.GEO.sphere, snowM, x, y + 2.1, z, .34, .33, .34); K.mesh(K.GEO.cone, T.color(0xff7a1a), x, y + 2.1, z + .4, .06, .3, .06, 0, Math.PI / 2, 0); K.mesh(K.GEO.cyl, T.color(0x1a1a1a), x, y + 2.5, z, .25, .35, .25); K.collider(x - .6, y, z - .6, x + .6, y + 2.3, z + .6); });
    // cabins
    for (const [x, z] of [[-24, 26], [28, 30], [-30, -10], [34, -30]]) { if (!K.free(x, z, 6)) continue; const y = K.house(x, z, 8, 9, 3.4, T.bark(0x6a4a30), snowM, 's'); K.chest(x, z, null, y + .12); }
    // presents + candy canes
    const pc = [0xd8202a, 0x2a8a3a, 0x2a5ad8, 0xe8c020];
    scatter(K, 30, 1, (x, z) => { const s = .5 + r() * .5; K.box(x, null, z, s, s, s, T.color(pc[(r() * 4) | 0], .6), { ry: r() * 3 }); });
    scatter(K, 30, 1.2, (x, z) => { K.rock(x, z, .6 + r() * 1.2, 0x9aa0a8); });
  },
};

// ---------------------------------------------------------------- Spring Fair (spring)
const spring = {
  id: 'spring', name: 'Spring Fair', season: 'Spring', music: 'spring', surface: 'grass', weather: 'petals',
  blurb: 'Cherry blossoms, striped fair tents, flower beds and a big Ferris wheel.',
  ground: { kind: 'grass', color: 0x62943a }, tufts: 0x79b043,
  sky: { elev: 42, azim: 120, turb: 2.5, ray: 1.4 }, fog: [0xd8e8f4, .005], sun: [0xfff4e8, 3.2], hemi: [0xe8f4ff, 0x4a6a2a, 1], exposure: .6,
  height(x, z) { return fbm(x / 34, z / 34) * 3 - 1; },
  terrain: { layers: ['rocky_terrain_02', 'park_dirt', 'leafy_grass', 'mossy_rock'], tiles: [5, 4, 4, 4], tints: [0xf0ffe0, 0xffffff, 0xffffff, 0xffffff], rim: 2, pad: 0,
    mix(x, z, y, sl, o) { const p = Math.min(Math.abs(x), Math.abs(z), Math.abs(Math.hypot(x, z) - 30)); o[0] = 1 - sm((p - 2.6) / 1.4); o[1] = sm((noise(x / 10, z / 10) - .55) / .2) * .7; o[2] = sm((sl - .5) / .3); } },
  groundTint(x, z, y, c) { if (Math.abs(x) < 3.5 || Math.abs(z) < 3.5 || Math.abs(Math.hypot(x, z) - 30) < 2.5) c.lerp(C(0xc8b088), .8); },
  build(K, r) {
    const { T } = K;
    scatter(K, 110, 2.5, (x, z) => { if (Math.abs(x) < 5 || Math.abs(z) < 5 || Math.abs(Math.hypot(x, z) - 30) < 4) return false; K.tree(x, z, r() < .6 ? 'cherry' : 'oak', .8 + r() * .4); });
    // tents: posts, striped roof, counter (cover)
    const stripes = [[0xd82a3a, 0xf4f0e8], [0x2a6ad8, 0xf4f0e8], [0x2a9a5a, 0xf4f0e8], [0xe8a020, 0xf4f0e8]];
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * 6.283, x = Math.cos(a) * 30, z = Math.sin(a) * 30, ox = Math.cos(a) * 3.5, oz = Math.sin(a) * 3.5;
      if (!K.free(x + ox, z + oz, 2)) continue;
      const tx = x + ox, tz = z + oz, y = K.h(tx, tz), [c1, c2] = stripes[i % 4];
      for (const [px, pz] of [[-1.8, -1.5], [1.8, -1.5], [-1.8, 1.5], [1.8, 1.5]]) K.box(tx + px, y, tz + pz, .12, 2.6, .12, T.color(0xeeeeee), { collide: false });
      for (let s = 0; s < 6; s++) K.mesh(K.GEO.box, T.color(s % 2 ? c1 : c2, .9), tx - 1.6 + s * .64, y + 2.9, tz, .64, .08, 3.6, 0, 0, 0);
      K.mesh(K.GEO.cone, T.color(c1, .9), tx, y + 3.4, tz, 2.6, 1, 2.6, Math.PI / 4);
      K.box(tx, y, tz, 3.2, 1.05, .8, T.plank(0xa8784a));
      K.chest(tx, tz + 1.1, null, y);
    }
    // Ferris wheel (decor + base collision)
    const fy = K.h(0, -48);
    const fw = new THREE.Group(); fw.position.set(0, fy + 11, -48);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(9, .2, 8, 48), new THREE.MeshStandardMaterial({ color: 0xf0f0f0, metalness: .6, roughness: .3 }));
    fw.add(rim);
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; const sp = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, 9), rim.material); sp.position.set(Math.cos(a) * 4.5, Math.sin(a) * 4.5, 0); sp.rotation.z = a - Math.PI / 2; fw.add(sp); const cab = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 1.2), new THREE.MeshStandardMaterial({ color: [0xe83a4a, 0x3a8ae8, 0xf0c030, 0x4ab86a][i % 4], roughness: .5 })); cab.position.set(Math.cos(a) * 9, Math.sin(a) * 9 - .8, 0); cab.userData.a = a; fw.add(cab); }
    fw.traverse(o => { if (o.isMesh) o.castShadow = true; });
    K.W.group.add(fw);
    K.animate((t) => { fw.rotation.z = t * .08; fw.children.forEach(c => { if (c.userData.a != null) c.rotation.z = -t * .08; }); });
    for (const s of [-1, 1]) K.mesh(K.GEO.box, T.metal(0xdddddd), s * 2.5, fy + 5.5, -48, .4, 11.5, .4, 0, 0, -s * .22);
    K.collider(-3.4, fy, -49, 3.4, fy + 2, -47);
    // flower beds
    const fl = [0xff4a8a, 0xffe14a, 0xb46aff, 0xff7a3a, 0xffffff];
    scatter(K, 40, 1.5, (x, z) => { const y = K.h(x, z); for (let i = 0; i < 10; i++) K.mesh(K.GEO.ball, T.color(fl[(r() * 5) | 0], .7), x + (r() - .5) * 2.2, y + .25, z + (r() - .5) * 2.2, .14, .14, .14, 0, 0, 0, false); K.mesh(K.GEO.box, T.leaf(0x3e7a2c), x, y + .08, z, 2.4, .18, 2.4); });
    scatter(K, 26, 1.3, (x, z) => { K.crate(x, z, 1.1, null, 0xb08850); });
    scatter(K, 40, 1, (x, z) => { K.bush(x, z, .7 + r() * .5, 0x4a8a34); });
  },
};

// ---------------------------------------------------------------- Beach Day (summer)
const summer = {
  id: 'summer', name: 'Beach Day', season: 'Summer', music: 'summer', surface: 'sand',
  blurb: 'A turquoise lagoon, palm trees, beach huts, a boardwalk and sandcastles.',
  ground: { kind: 'sand', color: 0xe2c58e }, water: -.5, waterColor: 0x1aa6b8,
  sky: { elev: 60, azim: 180, turb: 2, ray: .8 }, fog: [0xcfeaf4, .004], sun: [0xffffff, 3.8], hemi: [0xe0f6ff, 0xb89a60, 1], exposure: .52,
  height(x, z) { const d = Math.hypot(x * 1.2, z * .9); let h = fbm(x / 26, z / 26) * 2.4 + .4; h = h * sm((d - 14) / 14) + (-2.2) * (1 - sm((d - 10) / 14)); return h; },
  terrain: { layers: ['coast_sand_01', 'damp_beach_sand', 'rock_boulder_dry', 'sparse_grass'], tiles: [4, 4, 4, 4], tints: [0xfff0d8, 0xf0e0c8, 0xffffff, 0xd8e8b0], gain: [1.45, 1.2, 1, 1.3], rim: 3, pad: 2,
    mix(x, z, y, sl, o) { o[0] = sm((.25 - y) / .6); o[1] = sm((sl - .6) / .3); o[2] = sm((y - 1.6) / .8) * sm((noise(x / 7, z / 7) - .45) / .2) * .8; } },
  groundTint(x, z, y, c) { if (y < 0) c.lerp(C(0xc8a870), .5); c.lerp(C(0xf0dcae), noise(x / 8, z / 8) * .35); },
  build(K, r) {
    const { T } = K;
    scatter(K, 70, 2.5, (x, z) => { if (K.h(x, z) < .1) return false; K.tree(x, z, 'palm', .8 + r() * .4); });
    // boardwalk ring around the lagoon on stilts
    for (let a = 0; a < 6.283; a += .09) { const x = Math.cos(a) * 26, z = Math.sin(a) * 30; K.box(x, .5, z, 2.6, .25, 2.6, T.plank(0x9a7a55), { ry: 0 }); }
    // huts
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + .3, x = Math.cos(a) * 44, z = Math.sin(a) * 44; if (!K.free(x, z, 5)) continue; const y = K.house(x, z, 6, 8.5, 3, T.plank([0x4aa8c8, 0xf08aa0, 0xf0d060, 0x7ad08a][i % 4]), T.color(0xd8c088, .95), x > 0 ? 'w' : 'e'); K.chest(x, z, null, y + .12); }
    // lifeguard tower
    const ly = K.h(-36, 0);
    for (const [lx, lz] of [[-37, -1], [-35, -1], [-37, 1], [-35, 1]]) K.box(lx, null, lz, .2, 4, .2, T.color(0xf0f0f0));
    K.box(-36, ly + 4, 0, 3, .3, 3, T.color(0xe83a3a, .6)); for (let i = 0; i < 9; i++) K.box(-33.4, ly + i * .48 - .3, -3.2 + i * .5, 1, .45, .55, T.plank(0xa88a60));
    K.chest(-36, 0, 4, ly + 4.3);
    // umbrellas + towels, sandcastles, beach balls
    const uc = [0xff4a4a, 0x2a8aff, 0xffd02a, 0x3ac06a, 0xff8ad0];
    scatter(K, 30, 1.6, (x, z) => { const y = K.h(x, z); K.cyl(x, y, z, .05, 2.4, T.color(0xeeeeee), { collide: false }); K.mesh(K.GEO.cone, T.color(uc[(r() * 5) | 0], .8), x, y + 2.5, z, 1.6, .5, 1.6); K.mesh(K.GEO.box, T.color(uc[(r() * 5) | 0], .9), x + 1, y + .02, z, .9, .03, 1.8); });
    scatter(K, 14, 2, (x, z) => { const y = K.h(x, z) - .1; K.box(x, y, z, 2.4, .9, 2.4, T.color(0xd8b878, .95)); for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) K.cyl(x + ox, y + .9, z + oz, .3, .7, T.color(0xd8b878, .95), { collide: false }); });
    scatter(K, 30, 1, (x, z) => { K.rock(x, z, .5 + r() * 1.4, 0x9a9488); });
    scatter(K, 12, 1.2, (x, z) => { K.crate(x, z, 1.1, null, 0x9a7a55); });
  },
};

// ---------------------------------------------------------------- Pumpkin Patch (fall)
const fall = {
  id: 'fall', name: 'Pumpkin Patch', season: 'Fall', music: 'fall', surface: 'dirt', weather: 'leaves',
  blurb: 'Orange woods, a red barn, a corn maze, hay bales and pumpkins everywhere.',
  ground: { kind: 'grass', color: 0x7a7a3a }, tufts: 0x9a8a40,
  sky: { elev: 20, azim: 230, turb: 6, ray: 2.2 }, fog: [0xd8c0a0, .008], sun: [0xffd8a8, 3], hemi: [0xf0dcc0, 0x5a4020, .85], exposure: .6,
  height(x, z) { return fbm(x / 30, z / 30) * 4 - 1.5; },
  terrain: { layers: ['forest_leaves_02', 'farm_soil', 'leafy_grass', 'brown_mud_leaves_01'], tiles: [4, 4, 4, 4], tints: [0xffffff, 0xffffff, 0xf0e0c0, 0xffffff], rim: 2, pad: 2, rockTex: 'mossy_rock',
    mix(x, z, y, sl, o) { o[0] = x > 10 && x < 50 && z > -50 && z < -10 ? 1 - sm((Math.max(Math.abs(x - 30) - 18, Math.abs(z + 30) - 18)) / 2) : 0; o[1] = sm((noise(x / 8, z / 8) - .5) / .2) * .8; o[2] = sm((noise(x / 5 + 3, z / 5) - .6) / .2) * .6; } },
  leaf: { bush: 'autumn' },
  groundTint(x, z, y, c) { if (x > 10 && x < 50 && z > -50 && z < -10) c.lerp(C(0x6a5434), .6); c.lerp(C(0xb86a28), noise(x / 5, z / 5) * .3); },
  build(K, r) {
    const { T } = K;
    // corn maze (rows with gaps) in one quadrant
    const corn = cornMat(), cornGeo = new THREE.PlaneGeometry(1, 1); cornGeo.translate(0, .5, 0);
    for (let row = 0; row < 8; row++) { const z = -48 + row * 5; for (let x = 12; x < 48; x += 3) {
      if (((x + row * 7) % 13) < 3) continue;
      const y = K.h(x + 1.5, z) - .05;
      K.collider(x, y, z - .45, x + 3, y + 2.4, z + .45);
      for (const dz of [-.32, 0, .32]) K.mesh(cornGeo, corn, x + 1.5 + (K.rnd() - .5) * .3, y, z + dz, 3.1, 2.5 + K.rnd() * .3, 1, (K.rnd() - .5) * .12, 0, 0, false);
      K.mesh(cornGeo, corn, x + 1.5, y, z, .9, 2.4, 1, Math.PI / 2, 0, 0, false);
    } }
    // barn
    const by = K.house(-28, 30, 14, 12, 5, T.plank(0x9a2a22), T.color(0x3a3a3a), 's');
    K.mesh(K.GEO.box, T.color(0xf0f0f0), -28, by + 2.4, 36.1, 4, .2, .1);
    K.chest(-28, 30, 3, by + .12);
    scatter(K, 120, 2.5, (x, z) => { if (x > 8 && x < 52 && z > -52 && z < -6) return false; K.tree(x, z, r() < .7 ? 'autumn' : r() < .5 ? 'dead' : 'oak', .8 + r() * .5); });
    // hay bales (cover) and pumpkins
    const hay = hayMat();
    scatter(K, 40, 1.6, (x, z) => { const y = K.h(x, z) - .1; if (r() < .5) K.box(x, y, z, 2, 1, 1.1, hay, { ry: 0 }); else { K.box(x, y, z, 2, 1, 1.1, hay); K.box(x, y + 1, z, 2, 1, 1.1, hay); } });
    const pums = [0xe0661a, 0xd8781e, 0xc85a14].map(c => K.W.M('pumpkin' + c, { color: c, roughness: .45 })), pg = pumpkinGeo(), stem = K.W.M('stem', { color: 0x5a5a2a, roughness: .9 });
    scatter(K, 80, .8, (x, z) => { const s = .3 + r() * .5, y = K.h(x, z); K.mesh(pg, pums[(r() * 3) | 0], x, y + s * .7, z, s, s, s, r() * 6); K.mesh(K.GEO.cyl6, stem, x, y + s * 1.38, z, .06 * s + .02, .28 * s, .06 * s + .02, 0, (r() - .5) * .4, (r() - .5) * .4); if (s > .6) K.collider(x - s, y, z - s, x + s, y + s * 1.4, z + s); });
    // scarecrows
    scatter(K, 8, 1.5, (x, z) => { const y = K.h(x, z); K.cyl(x, y, z, .07, 2.6, T.plank(0x6a4c30)); K.mesh(K.GEO.box, T.plank(0x6a4c30), x, y + 2, z, 2, .1, .1); K.mesh(K.GEO.box, T.color(0x3a5a9a), x, y + 1.8, z, .7, .8, .35); K.mesh(K.GEO.sphere, hay, x, y + 2.45, z, .3, .3, .3); K.mesh(K.GEO.cone, T.color(0x6a4a2a), x, y + 2.8, z, .45, .4, .45); });
    scatter(K, 24, 1.2, (x, z) => { K.rock(x, z, .6 + r() * 1.3, 0x7a7468); });
    scatter(K, 14, 3, (x, z) => { K.log(x, z, 4, r() < .5 ? 'x' : 'z'); });
  },
};

export const MAPS = [nature, paintball, junk, town, canyon, winter, spring, summer, fall];
export const mapById = id => MAPS.find(m => m.id === id) || MAPS[0];
