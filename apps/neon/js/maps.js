// The three arenas. Every map is plain data built from a seeded generator, so the server, the solo game in the
// page and the tests all get exactly the same walls. Units are metres; x runs west→east, z runs north→south.
// box: { x, z, w, d, h, kind, c }  (x/z = centre, w along x, d along z, h height, c = neon colour index)
export const NEON = ['#ff2bd6', '#22e8ff', '#b6ff2b', '#ffb02b', '#8a5bff', '#ff3b5c'];

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function base(id, name, sub, W, D, seed) {
  const m = { id, name, sub, W, D, boxes: [], signs: [], lamps: [], seekSpawn: [], hideSpawn: [], seed };
  const T = 0.6, H = 4.2;
  m.boxes.push({ x: 0, z: -D / 2 - T / 2, w: W + 2 * T, d: T, h: H, kind: 'wall', c: 0 });
  m.boxes.push({ x: 0, z: D / 2 + T / 2, w: W + 2 * T, d: T, h: H, kind: 'wall', c: 1 });
  m.boxes.push({ x: -W / 2 - T / 2, z: 0, w: T, d: D, h: H, kind: 'wall', c: 4 });
  m.boxes.push({ x: W / 2 + T / 2, z: 0, w: T, d: D, h: H, kind: 'wall', c: 2 });
  return m;
}
const B = (m, x, z, w, d, h, kind, c = 0) => { m.boxes.push({ x, z, w, d, h, kind, c }); };
// a wall from (x1,z1) to (x2,z2) along one axis, with optional door gaps [from, to] measured along it
function wallLine(m, x1, z1, x2, z2, h, c, gaps = []) {
  const horiz = z1 === z2, a = horiz ? Math.min(x1, x2) : Math.min(z1, z2), b = horiz ? Math.max(x1, x2) : Math.max(z1, z2);
  const cuts = [[a, a], ...gaps.map(g => [a + g[0], a + g[1]]).sort((p, q) => p[0] - q[0]), [b, b]];
  for (let i = 0; i < cuts.length - 1; i++) {
    const s = cuts[i][1], e = cuts[i + 1][0];
    if (e - s < 0.05) continue;
    if (horiz) B(m, (s + e) / 2, z1, e - s, 0.4, h, 'iwall', c); else B(m, x1, (s + e) / 2, 0.4, e - s, h, 'iwall', c);
  }
}

// ---------------------------------------------------------------- 0 · NEON ARCADE
function arcade() {
  const m = base(0, 'NEON ARCADE', 'cabinet rows, claw machines and a prize counter', 48, 40, 101);
  const r = rng(101);
  // three double rows of cabinets, back to back, with gaps you can slip through
  for (const [z, c] of [[-11, 0], [-3, 1], [5, 4]]) {
    for (let x = -19; x <= 3; x += 1.1) {
      if (Math.abs(x + 8.1) < 0.9 || (z === -3 && Math.abs(x + 1.5) < 0.9)) continue;   // aisles through the rows
      B(m, x, z - 0.45, 1.0, 0.9, 1.95, 'cab', (c + Math.floor(r() * 3)) % 6);
      B(m, x, z + 0.45, 1.0, 0.9, 1.95, 'cab', (c + 1 + Math.floor(r() * 3)) % 6);
    }
  }
  // claw machines along the south wall
  for (let x = -18; x <= -4; x += 2.6) B(m, x, 17.2, 1.4, 1.4, 2.3, 'claw', Math.floor(r() * 6));
  // air hockey + pool tables: low, hide by crouching
  B(m, -12, 12, 2.4, 1.3, 0.9, 'table', 1); B(m, -4, 12, 2.4, 1.3, 0.9, 'table', 0); B(m, 4, 12.5, 2.6, 1.4, 0.9, 'table', 2);
  // prize counter (L shape, low) + the shelves of prizes behind it
  B(m, 14, -12, 8, 1.0, 1.1, 'counter', 3); B(m, 17.6, -15.6, 1.0, 6.2, 1.1, 'counter', 3);
  B(m, 20.8, -15, 1.0, 9, 2.6, 'shelf', 0);
  // photo booth, a DDR stage and the pillars
  B(m, 10, 2, 2.0, 2.0, 2.4, 'booth', 4);
  B(m, 10, 11, 3.0, 3.0, 0.35, 'stage', 1);
  for (const [x, z] of [[-14, -7], [-2, -7], [-14, 1], [-2, 1], [6, -7], [6, 8]]) B(m, x, z, 1.0, 1.0, 4.2, 'pillar', 5);
  // a staff room in the north-east corner with two doors
  wallLine(m, 14, -4, 24, -4, 3.4, 1, [[2, 4]]);
  wallLine(m, 14, -4, 14, 4.5, 3.4, 1, [[3, 5]]);
  B(m, 21, -1, 2.2, 1.0, 0.8, 'crate', 2); B(m, 22.6, 2.5, 1.2, 1.2, 1.3, 'crate', 3); B(m, 18, 3.2, 1.6, 0.8, 1.9, 'locker', 0);
  // corner snack bar in the south-east
  B(m, 18, 13, 6, 1.0, 1.1, 'counter', 5); B(m, 21, 16.5, 3.4, 1.0, 2.0, 'fridge', 1);
  B(m, 14.5, 17, 1.2, 1.2, 1.0, 'crate', 4);
  m.signs.push({ text: 'ARCADE', x: 0, z: -19.65, ry: 0, c: 0, s: 2.4 }, { text: 'PRIZES', x: 14, z: -12.6, ry: 0, c: 3, s: 1.2, y: 2.2 },
    { text: 'INSERT COIN', x: -23.65, z: 0, ry: Math.PI / 2, c: 2, s: 1.4 }, { text: 'GAME OVER', x: 0, z: 19.65, ry: Math.PI, c: 5, s: 1.5 },
    { text: 'STAFF', x: 23.65, z: 0, ry: -Math.PI / 2, c: 1, s: 1.1 });
  m.lamps = [[-14, -15, 0], [-14, 9, 1], [0, 0, 4], [12, -14, 3], [18, 0, 1], [16, 15, 5], [-4, 15, 2], [-20, -3, 4]];
  m.seekSpawn = [[0, -17.5], [2, -17.5], [-2, -17.5]];
  m.hideSpawn = [[-8, 16], [0, 9], [10, -2], [-20, 9], [4, 1], [-12, -15], [20, 8], [-6, 1]];
  return m;
}

// ---------------------------------------------------------------- 1 · BACK ALLEY
function alley() {
  const m = base(1, 'BACK ALLEY', 'dumpsters, a parked van and fire doors in the rain', 64, 34, 202);
  const r = rng(202);
  // building blocks sticking into the alley on both sides make bays and alcoves
  for (const [x, w] of [[-24, 6], [-9, 4], [6, 7], [22, 5]]) B(m, x, -14, w, 6, 4.2, 'bldg', Math.floor(r() * 6));
  for (const [x, w] of [[-17, 5], [-1, 6], [14, 4], [28, 3]]) B(m, x, 14, w, 6, 4.2, 'bldg', Math.floor(r() * 6));
  // dumpsters and crates in the bays
  for (const [x, z] of [[-16, -9.6], [0, -9.6], [16, -9.6], [-27, 9.8], [8, 9.8], [22, 9.8]]) B(m, x, z, 2.2, 1.3, 1.45, 'dumpster', Math.floor(r() * 6));
  for (let i = 0; i < 14; i++) {
    const x = -29 + r() * 58, z = (r() < 0.5 ? -1 : 1) * (6 + r() * 4.5), s = 0.9 + r() * 0.5, h = r() < 0.4 ? 1.9 : 1.0;
    B(m, x, z, s, s, h, 'crate', Math.floor(r() * 6));
  }
  // the parked van and a delivery truck
  B(m, -6, 1.5, 5.2, 2.2, 2.4, 'van', 1); B(m, 19, -2.5, 7, 2.6, 3.2, 'truck', 0);
  // chain-link fences cutting across the alley with gaps
  wallLine(m, -20, -11, -20, 11, 2.3, 2, [[3, 6.5], [15, 18]]);
  wallLine(m, 9, -11, 9, 11, 2.3, 4, [[6, 9.5], [17, 20]]);
  // pallets (low) and a phone booth
  B(m, -12, -5, 1.4, 1.2, 0.5, 'pallet', 3); B(m, 3, 6, 1.4, 1.2, 0.5, 'pallet', 3); B(m, 27, 3, 1.4, 1.2, 0.5, 'pallet', 3);
  B(m, -29, -4, 1.2, 1.2, 2.4, 'booth', 0);
  B(m, 30, -8, 1.3, 1.3, 2.4, 'booth', 5);
  m.signs.push({ text: 'NOODLES', x: -9, z: -10.95, ry: 0, c: 0, s: 1.4 }, { text: 'BAR', x: 6, z: -10.95, ry: 0, c: 1, s: 1.6 },
    { text: 'OPEN 24H', x: -1, z: 10.95, ry: Math.PI, c: 2, s: 1.3 }, { text: 'NO EXIT', x: 31.65, z: 0, ry: -Math.PI / 2, c: 5, s: 1.2 },
    { text: 'HOTEL', x: 22, z: -10.95, ry: 0, c: 4, s: 1.3 }, { text: 'KARAOKE', x: -17, z: 10.95, ry: Math.PI, c: 3, s: 1.2 });
  m.lamps = [[-26, 0, 0], [-13, -6, 1], [-2, 6, 2], [4, -6, 4], [14, 4, 5], [26, -4, 3], [-26, 8, 4], [24, 8, 1]];
  m.seekSpawn = [[-30, 0], [-30, 2], [-30, -2]];
  m.hideSpawn = [[0, 0], [10, 2], [20, 4], [-10, 6], [28, -2], [-2, -6], [14, -6], [-14, 0]];
  return m;
}

// ---------------------------------------------------------------- 2 · NIGHT WAREHOUSE
function warehouse() {
  const m = base(2, 'NIGHT WAREHOUSE', 'tall shelf aisles, crate stacks and shipping containers', 56, 50, 303);
  const r = rng(303);
  // shelf aisles: two blocks of long racks with cross gaps
  for (let i = 0; i < 6; i++) {
    const z = -19 + i * 3.6;
    B(m, -16, z, 10, 1.2, 3.4, 'rack', i % 6); B(m, -3, z, 10, 1.2, 3.4, 'rack', (i + 2) % 6);
  }
  // shipping containers
  B(m, 16, -16, 12, 2.6, 2.9, 'container', 5); B(m, 16, -9, 12, 2.6, 2.9, 'container', 1); B(m, 21.5, 2, 2.6, 9, 2.9, 'container', 2);
  // crate stacks scattered through the south half
  for (let i = 0; i < 22; i++) {
    const x = -25 + r() * 42, z = 5 + r() * 18, s = 1.1 + r() * 0.5;
    if (Math.abs(x - 6) < 3 && Math.abs(z - 15) < 4) continue;
    B(m, x, z, s, s, r() < 0.45 ? 2.3 : 1.15, 'crate', Math.floor(r() * 6));
  }
  // the foreman's office with a door, a forklift and the loading dock
  wallLine(m, 2, 10, 10, 10, 3.2, 4, [[3, 5]]);
  wallLine(m, 2, 10, 2, 20, 3.2, 4, [[6, 8]]);
  wallLine(m, 10, 10, 10, 20, 3.2, 4, []);
  wallLine(m, 2, 20, 10, 20, 3.2, 4, [[5.5, 7.5]]);
  B(m, 7.5, 13, 2.2, 1.0, 0.8, 'desk', 3); B(m, 4, 18.5, 1.6, 0.8, 1.9, 'locker', 0);
  B(m, 10, -2, 2.4, 1.3, 2.0, 'forklift', 3); B(m, -22, 0, 2.4, 1.3, 2.0, 'forklift', 1);
  for (const [x, z] of [[-8, -1], [4, -1], [-20, 8], [16, 14], [26, 20], [26, -22]]) B(m, x, z, 0.9, 0.9, 5, 'pillar', 4);
  B(m, 22, 18, 4, 4, 1.2, 'dock', 2);
  m.signs.push({ text: 'LOADING', x: 27.65, z: 10, ry: -Math.PI / 2, c: 3, s: 1.5 }, { text: 'AISLE 1-6', x: -10, z: -24.65, ry: 0, c: 1, s: 1.4 },
    { text: 'OFFICE', x: 6, z: 9.75, ry: Math.PI, c: 4, s: 1.0, y: 2.6 }, { text: 'DANGER', x: -27.65, z: 12, ry: Math.PI / 2, c: 5, s: 1.3 },
    { text: 'EXIT', x: 0, z: 24.65, ry: Math.PI, c: 2, s: 1.4 });
  m.lamps = [[-16, -14, 1], [-3, -6, 0], [16, -12.5, 5], [20, 8, 2], [-12, 14, 3], [6, 15, 4], [-24, -22, 2], [24, -22, 0]];
  m.seekSpawn = [[0, -23], [2, -23], [-2, -23]];
  m.hideSpawn = [[-10, 16], [6, 14], [20, 0], [-22, 6], [14, 20], [-3, 4], [24, -5], [-20, -8]];
  return m;
}

export const MAPS = [arcade(), alley(), warehouse()];
