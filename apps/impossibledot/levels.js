// Level data. Maps are 30x18 tiles (40px each).  # wall  . floor  S start  G goal  C checkpoint
// Enemies and coins use tile units (x.5 = centre of a tile). Each enemy is a function of time -> [x, y].
// `walls` are pieces of the map that move or open and close: { kind, w, h, at(t) -> [x, y] top-left, solid(t), warn(t) }.
(function () {
  const TAU = Math.PI * 2;
  const mod1 = v => ((v % 1) + 1) % 1;

  // ping-pong between two points; phase is in half-trips (1 = starts at the far end)
  function P(x1, y1, x2, y2, sp, ph = 0) {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    return t => { let u = (((t * sp) / len + ph) % 2 + 2) % 2; if (u > 1) u = 2 - u; return [x1 + (x2 - x1) * u, y1 + (y2 - y1) * u]; };
  }
  // circle around a point (w = radians per second, negative = anticlockwise)
  function O(cx, cy, r, w, a = 0) { return t => [cx + Math.cos(a + w * t) * r, cy + Math.sin(a + w * t) * r]; }
  function S(x, y) { return () => [x, y]; }
  // swift dots (pink, from level 20): they curve. An infinity loop, or a Lissajous curve (a:b loops)
  const swift = f => { f.swift = true; return f; };
  function fig8(cx, cy, ax, ay, w, ph = 0, upright = false) {
    return swift(t => { const u = w * t + ph; return upright ? [cx + ax * Math.sin(2 * u), cy + ay * Math.sin(u)] : [cx + ax * Math.sin(u), cy + ay * Math.sin(2 * u)]; });
  }
  // purple dots (from level 50): they slide corner to corner, at 45 degrees
  function diag(x, y, len, sx, sy, sp, ph = 0) { const f = P(x, y, x + len * sx, y + len * sy, sp, ph); f.purple = true; return f; }
  // white holes (from level 75): a shiny ball; come within r tiles of its middle and it pulls you in
  const hole = (x, y, r = 2) => ({ r, at: () => [x, y] });
  const driftHole = (x1, y1, x2, y2, sp, ph = 0, r = 2) => ({ r, at: P(x1, y1, x2, y2, sp, ph) });
  function lissa(cx, cy, ax, ay, a, b, w, ph = 0) { return swift(t => { const u = w * t; return [cx + ax * Math.sin(a * u + ph), cy + ay * Math.sin(b * u)]; }); }
  function spinner(cx, cy, arms, radii, w, a0 = 0) {
    const out = [];
    for (let i = 0; i < arms; i++) for (const r of radii) {
      if (r === 0) { if (i === 0) out.push(S(cx, cy)); continue; }
      out.push(O(cx, cy, r, w, a0 + (i * TAU) / arms));
    }
    return out;
  }
  function ring(cx, cy, r, n, w, a0 = 0) { const out = []; for (let i = 0; i < n; i++) out.push(O(cx, cy, r, w, a0 + (i * TAU) / n)); return out; }
  // columns of dots sliding up and down, each a little behind the last
  function wave(x0, x1, step, y1, y2, sp, phStep, ph0 = 0) {
    const out = []; let i = 0;
    for (let x = x0; x <= x1 + 1e-6; x += step, i++) out.push(P(x, y1, x, y2, sp, ph0 + i * phStep));
    return out;
  }

  // ---- moving map pieces ----
  const ease = u => u * u * (3 - 2 * u);
  // a slab that waits at A, slams to B, waits, then slides back. Pushes you; crushes you against walls.
  function piston(ax, ay, bx, by, w, h, period, ph = 0, [holdA, go, holdB] = [0.4, 0.12, 0.2]) {
    const back = 1 - holdA - go - holdB;
    const at = t => {
      const u = mod1(t / period + ph); let k;
      if (u < holdA) k = 0; else if (u < holdA + go) k = ease((u - holdA) / go);
      else if (u < holdA + go + holdB) k = 1; else k = 1 - ease((u - holdA - go - holdB) / back);
      return [ax + (bx - ax) * k, ay + (by - ay) * k];
    };
    const warn = t => { const u = mod1(t / period + ph); return u > holdA - 0.5 / period && u < holdA; };
    return { kind: 'block', w, h, at, solid: () => true, warn };
  }
  // a section of wall that appears and disappears. Closing on you kills you.
  function door(x, y, w, h, period, duty, ph = 0) {
    const u = t => mod1(t / period + ph);
    return { kind: 'door', w, h, at: () => [x, y], solid: t => u(t) < duty, warn: t => u(t) >= 1 - 0.6 / period };
  }

  const W = '#'.repeat(30);
  const rep = (s, n) => Array(n).fill(s);
  const openRoom = () => [W, ...rep('#SS' + '.'.repeat(24) + 'GG#', 16), W];
  const grid = () => Array.from({ length: 18 }, (_, r) => Array.from({ length: 30 }, (_, c) => (r === 0 || r === 17 || c === 0 || c === 29 ? '#' : '.')));
  const fillR = (g, c0, r0, w, h, ch) => { for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) g[r][c] = ch; };
  const toMap = g => g.map(r => r.join(''));
  const corridor = (top, rows) => [...rep(W, top), ...rep('#SS' + '.'.repeat(24) + 'GG#', rows), ...rep(W, 18 - top - rows)];

  const HAND = [
    {
      name: 'Warm Up',
      hint: 'Get to the green. Do not touch red.',
      map: corridor(6, 6),
      coins: [],
      enemies: [...wave(5.5, 23, 2.5, 6.5, 11.5, 5.5, 0.25), ...wave(5.5, 23, 2.5, 6.5, 11.5, 5.5, 0.25, 1)],
      walls: [],
    },
    {
      name: 'Crossfire',
      hint: 'Up.',
      map: [W, ...rep('########' + 'G'.repeat(14) + '########', 2), ...rep('########' + '.'.repeat(14) + '########', 12),
        ...rep('########' + 'S'.repeat(14) + '########', 2), W],
      coins: [],
      enemies: [[4.5, 6.5, 0], [6.5, 8.2, 0.5], [8.5, 7.4, 0.2], [10.5, 9, 0.7], [12.5, 7, 0.4]]
        .flatMap(([y, sp, ph]) => [0, 0.67, 1.33].map(o => P(8.5, y, 21.5, y, sp, ph + o))),
      walls: [],
    },
    {
      name: 'Gold Rush',
      hint: 'Every coin, then the exit.',
      map: openRoom(),
      coins: [[8.5, 4.5], [8.5, 13.5], [21.5, 4.5], [21.5, 13.5]],
      enemies: [
        ...[[8.5, 4.5, 2.2], [8.5, 13.5, -2.2], [21.5, 4.5, -2.2], [21.5, 13.5, 2.2]].flatMap(([x, y, w]) => ring(x, y, 1.6, 3, w)),
        ...wave(12, 18, 2, 1.5, 16.5, 6, 0.35),
        ...wave(13, 17, 2, 1.5, 16.5, 6, 0.35, 1),
      ],
      walls: [],
    },
    {
      name: 'Pinwheel',
      hint: 'Between the arms.',
      map: openRoom(),
      coins: [[15 + 3 * Math.cos(0.8), 9 + 3 * Math.sin(0.8)], [15 - 3 * Math.cos(0.8), 9 - 3 * Math.sin(0.8)], [15, 3.4], [15, 14.6]],
      enemies: spinner(15, 9, 4, [0, 1, 2, 3, 4, 5, 6, 7], 0.9),
      walls: [],
    },
    {
      name: 'Crusher',
      hint: 'The walls move now.',
      map: corridor(6, 6),
      coins: [],
      enemies: [P(7, 6.5, 7, 11.5, 5), P(15, 6.5, 15, 11.5, 5.5, 1), P(23, 6.5, 23, 11.5, 6)],
      walls: [4, 8, 12, 16, 20, 24].flatMap((x, i) => [
        piston(x, 3, x, 6, 2, 3, 2.2, i * 0.17),
        piston(x, 12, x, 9, 2, 3, 2.2, i * 0.17),
      ]),
    },
    {
      name: 'The Gauntlet',
      hint: 'Green pads remember you.',
      map: [W, ...rep('#SS' + '.'.repeat(25) + '##', 4), ...rep('#'.repeat(25) + 'CCC##', 2), ...rep('##' + '.'.repeat(26) + '##', 4),
        ...rep('##CCC' + '#'.repeat(25), 2), ...rep('##' + '.'.repeat(25) + 'GG#', 4), W],
      coins: [],
      enemies: [
        ...wave(5.5, 23.5, 2, 1.5, 4.5, 4.8, 1),
        ...wave(5.5, 23.5, 1.5, 7.5, 10.5, 5.2, 0.3),
        ...[6, 10.5, 15, 19.5, 24].flatMap((x, i) => ring(x, 15, 1.5, 3, i % 2 ? -2.2 : 2.2)),
      ],
      walls: [door(25, 5, 3, 0.5, 2.6, 0.45), door(2, 11, 3, 0.5, 2.6, 0.45, 0.5)],
    },
    {
      name: 'Wave Pool',
      hint: 'Ride it.',
      map: openRoom(),
      coins: [],
      enemies: [...wave(4.5, 25.5, 1.5, 1.5, 16.5, 7.5, 0.13), ...wave(4.5, 25.5, 1.5, 1.5, 16.5, 7.5, 0.13, 1)],
      walls: [],
    },
    {
      name: 'Shifting Maze',
      hint: 'The way through keeps moving.',
      map: openRoom(),
      coins: [[10, 2.5], [16, 15.5], [21.5, 2.5]],
      enemies: [P(10, 1.5, 10, 16.5, 5.5), P(16, 1.5, 16, 16.5, 6, 1), P(21.5, 1.5, 21.5, 16.5, 5.5, 0.5), ...ring(10, 9, 2, 2, 2), ...ring(21.5, 9, 2, 2, -2)],
      walls: [7, 13, 19, 24].flatMap((x, i) => [0, 1, 2, 3].map(j => door(x, 1 + 4 * j, 1, 4, 3.2, 0.62, (j % 2) * 0.5 + i * 0.21))),
    },
    {
      name: 'Clockwork',
      hint: 'Two gears. Five coins.',
      map: openRoom(),
      coins: [[9, 6.2], [9, 13], [15, 9], [21, 11.8], [21, 5]],
      enemies: [
        ...spinner(9, 9, 4, [0, 1, 2, 3, 4], 1.3),
        ...spinner(21, 9, 4, [0, 1, 2, 3, 4], -1.3),
        ...[0, 0.67, 1.33].map(ph => P(15, 1.5, 15, 16.5, 6.5, ph)),
      ],
      walls: [],
    },
    {
      name: 'Closing Room',
      hint: 'Stay in the middle. Or don’t.',
      map: openRoom(),
      coins: [[7.5, 3], [13.5, 15], [19.5, 3], [25, 15]],
      enemies: [P(4, 9, 26, 9, 6), P(4, 9, 26, 9, 6, 1), ...ring(15, 9, 1.6, 2, 2.4)],
      walls: [[6, 0], [12, 0.25], [18, 0.5], [23.5, 0.75]].flatMap(([x, ph]) => [
        piston(x, -6, x, 1, 3, 7, 3, ph, [0.35, 0.15, 0.25]),
        piston(x, 17, x, 10, 3, 7, 3, ph + 0.5, [0.35, 0.15, 0.25]),
      ]),
    },
    {
      name: 'Ring of Fire',
      hint: 'The exit is in the middle.',
      map: [W, ...rep('#SS' + '.'.repeat(26) + '#', 7), ...rep('#SS' + '.'.repeat(11) + 'GG' + '.'.repeat(13) + '#', 2),
        ...rep('#SS' + '.'.repeat(26) + '#', 7), W],
      coins: [],
      enemies: [
        ...ring(15, 9, 2.5, 6, 0.9),
        ...ring(15, 9, 4, 8, -0.8),
        ...ring(15, 9, 5.5, 10, 0.7),
        ...ring(15, 9, 7, 12, -0.6),
      ],
      walls: [],
    },
    {
      name: 'Impossible',
      hint: 'Sure.',
      map: openRoom(),
      coins: [[15, 2], [15, 16], [11.5, 9], [18.5, 9]],
      enemies: [
        ...wave(4.5, 9, 1.5, 1.5, 16.5, 7, 0.2),
        ...spinner(15, 9, 4, [0, 1, 2, 3, 4, 5], 1.3),
        P(10.5, 2, 19.5, 2, 6.5), P(10.5, 16, 19.5, 16, 6.5, 1),
        ...wave(21, 25.5, 1.5, 1.5, 16.5, 7, -0.2),
      ],
      walls: [door(10, 1, 1, 16, 3, 0.3, 0), door(20, 1, 1, 16, 3, 0.3, 0.5)],
    },
  ];


  // ---------- generated levels 12–99 ----------
  // Built from the same pieces as the hand-made ones. Each slot's seed was picked by test/pick.mjs, which only keeps
  // a seed when the solver finds a no-death run, so every level can be beaten.
  function rng(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const lerp = (a, b, k) => a + (b - a) * k;

  // fill a rectangle of floor (tile units, x0..x1, y0..y1) with one kind of danger
  const BLOCKS = {
    waveV(R, z, d) {
      const step = lerp(2.4, 1.45, d) + R.f(-0.15, 0.15), sp = lerp(4.6, 7.6, d) * R.f(0.92, 1.08), ph = R.sign() * R.f(0.12, 0.4);
      const xs = []; for (let x = z.x0 + 0.8; x <= z.x1 - 0.8; x += step) xs.push(x);
      const out = xs.map((x, i) => P(x, z.y0 + 0.5, x, z.y1 - 0.5, sp, i * ph));
      if (R.r() < 0.25 + 0.6 * d) xs.forEach((x, i) => out.push(P(x, z.y0 + 0.5, x, z.y1 - 0.5, sp, 1 + i * ph)));
      return { enemies: out, coins: R.r() < 0.5 ? [[R.f(z.x0 + 1, z.x1 - 1), R.f(z.y0 + 1, z.y1 - 1)]] : [] };
    },
    waveH(R, z, d) {
      const step = lerp(2.5, 1.6, d) + R.f(-0.15, 0.15), out = [];
      let i = 0;
      for (let y = z.y0 + 1; y <= z.y1 - 1; y += step, i++) {
        const sp = lerp(4.8, 8, d) * R.f(0.85, 1.15), k = 1 + (R.r() < d ? 1 : 0) + (R.r() < d - 0.5 ? 1 : 0), ph = R.r();
        for (let j = 0; j < k; j++) out.push(P(z.x0 + 0.5, y, z.x1 - 0.5, y, sp, ph + (2 * j) / k));
      }
      return { enemies: out, coins: R.r() < 0.6 ? [[R.f(z.x0 + 1, z.x1 - 1), z.y0 + 0.5], [R.f(z.x0 + 1, z.x1 - 1), z.y1 - 0.5]].slice(0, R.i(1, 2)) : [] };
    },
    spin(R, z, d) {
      const cx = (z.x0 + z.x1) / 2, cy = (z.y0 + z.y1) / 2, Rmax = Math.min(z.x1 - z.x0, z.y1 - z.y0) / 2 - 0.6;
      const arms = R.i(3, 4 + Math.round(d)), radii = [];
      for (let r = R.r() < 0.5 ? 0 : 1; r <= Rmax; r += 1) radii.push(r);
      const w = R.sign() * lerp(0.7, 1.1, d) * (Rmax > 5 ? 0.8 : 1), a0 = R.f(0, TAU);
      const coins = [];
      for (let c = 0; c < R.i(1, 2); c++) { const a = a0 + ((c * 2 + 1) * Math.PI) / arms, rr = Rmax * R.f(0.45, 0.8); coins.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
      return { enemies: spinner(cx, cy, arms, radii, w, a0), coins };
    },
    orbits(R, z, d) {
      const out = [], coins = [], r = R.f(1.4, 1.9), n = R.i(2, 3 + Math.round(d));
      const cols = Math.max(1, Math.floor((z.x1 - z.x0) / 5)), rows = Math.max(1, Math.floor((z.y1 - z.y0) / 5));
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        if (R.r() < 0.25) continue;
        const x = z.x0 + (i + 0.5) * (z.x1 - z.x0) / cols, y = z.y0 + (j + 0.5) * (z.y1 - z.y0) / rows;
        out.push(...ring(x, y, r, n, R.sign() * lerp(1.8, 2.6, d), R.f(0, TAU)));
        if (coins.length < 3 && R.r() < 0.6) coins.push([x, y]);
      }
      // a sweeper through the gaps
      if (R.r() < 0.4 + 0.5 * d) out.push(P(z.x0 + 0.5, (z.y0 + z.y1) / 2, z.x1 - 0.5, (z.y0 + z.y1) / 2, lerp(5, 8, d)));
      return { enemies: out, coins };
    },
    bounce(R, z, d) {
      const n = Math.round(lerp(3, 9, d) * ((z.x1 - z.x0) * (z.y1 - z.y0)) / 120) + 2, out = [];
      for (let i = 0; i < n; i++) {
        const pt = () => [R.f(z.x0 + 0.5, z.x1 - 0.5), R.f(z.y0 + 0.5, z.y1 - 0.5)];
        // red dots only ever go straight: left-right or up-down (diagonals are the purple ones' thing)
        const a = pt(), o = pt(), b = R.r() < 0.5 ? [o[0], a[1]] : [a[0], o[1]];
        out.push(P(a[0], a[1], b[0], b[1], lerp(4.5, 7.5, d) * R.f(0.85, 1.15), R.r() * 2));
      }
      return { enemies: out, coins: [[R.f(z.x0 + 1, z.x1 - 1), R.f(z.y0 + 1, z.y1 - 1)]] };
    },
  };

  // a few swift dots looping inside a rectangle of floor
  function addSwift(R, d, z, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const ax = Math.max(0.8, R.f(0.45, 1) * ((z.x1 - z.x0) / 2 - 0.7)), ay = Math.max(0.6, R.f(0.5, 1) * ((z.y1 - z.y0) / 2 - 0.7));
      const cx = (z.x0 + z.x1) / 2 + R.f(-1, 1) * ((z.x1 - z.x0) / 2 - 0.7 - ax), cy = (z.y0 + z.y1) / 2 + R.f(-1, 1) * ((z.y1 - z.y0) / 2 - 0.7 - ay);
      const sp = lerp(4.5, 7.5, Math.min(d, 1.2)) * R.f(0.85, 1.15), w = sp / (1.6 * Math.max(ax, ay)) * R.sign(), kind = R.r();
      if (kind < 0.45) out.push(fig8(cx, cy, ax, ay, w, R.f(0, TAU), false));
      else if (kind < 0.7) out.push(fig8(cx, cy, ax, ay, w, R.f(0, TAU), true));
      else { const ab = R.pick([[1, 2], [2, 3], [3, 2], [1, 3]]); out.push(lissa(cx, cy, ax, ay, ab[0], ab[1], w / Math.max(...ab) * 1.5, R.f(0, TAU))); }
    }
    return out;
  }

  // a few purple dots sliding diagonally inside a rectangle of floor
  function addPurple(R, d, z, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const len = Math.max(1.5, (Math.min(z.x1 - z.x0, z.y1 - z.y0) - 1.4) * R.f(0.6, 1)), sx = R.sign(), sy = R.sign();
      const x = sx > 0 ? R.f(z.x0 + 0.7, z.x1 - 0.7 - len) : R.f(z.x0 + 0.7 + len, z.x1 - 0.7);
      const y = sy > 0 ? R.f(z.y0 + 0.7, z.y1 - 0.7 - len) : R.f(z.y0 + 0.7 + len, z.y1 - 0.7);
      out.push(diag(x, y, len, sx, sy, lerp(4.5, 7.5, Math.min(d, 1.2)) * R.f(0.85, 1.15), R.r() * 2));
    }
    return out;
  }
  const KINDS = {
    holeIntro(R, d) {
      const holes = [hole(9, 5), hole(9, 13), hole(15, 9), hole(21, 5), hole(21, 13)];
      const enemies = [P(12, 1.5, 12, 16.5, 4.5), P(18, 1.5, 18, 16.5, 4.5, 1), P(4.5, 9, 11.5, 9, 4), P(18.5, 9, 25.5, 9, 4, 1)];
      return { map: openRoom(), enemies, holes, coins: [[15, 3], [15, 15], [24.5, 9]], walls: [], hint: 'Stay out of the light.', intro: 'hole' };
    },
    purpleIntro(R, d) {
      const enemies = [];
      [0, 1, 2].forEach(i => { enemies.push(diag(5 + 4 * i, 3.5, 10, 1, 1, 5.6, i * 0.6)); enemies.push(diag(25 - 4 * i, 3.5, 10, -1, 1, 5.6, 1 + i * 0.6)); });
      return { map: openRoom(), enemies, coins: [[13, 9], [8, 15], [22, 3]], walls: [], hint: 'Purple dots go corner to corner.', intro: 'purple' };
    },
    swiftIntro(R, d) {
      const enemies = [], xs = [7.5, 12.5, 17.5, 22.5];
      xs.forEach((x, i) => enemies.push(fig8(x, 9, 1.8, 6.6, 0.75 * (i % 2 ? -1 : 1), i * 0.9, true)));
      enemies.push(fig8(15, 9, 9, 2.2, 0.42, 0), lissa(15, 9, 10, 6.5, 2, 3, 0.22, 0.5));
      return { map: openRoom(), enemies, coins: [[10, 3], [15, 15], [20, 3]], walls: [], hint: 'Swift dots. They curve.', intro: 'swift' };
    },
    zones(R, d) {
      const tall = R.r() < 0.65, rows = tall ? 16 : R.i(8, 13), top = tall ? 1 : R.i(1, 17 - rows);
      const map = tall ? openRoom() : corridor(top, rows);
      const n = R.i(1, 2 + (d > 0.4 ? 1 : 0)), x0 = 4.5, x1 = 26, wz = (x1 - x0) / n;
      const names = Object.keys(BLOCKS), enemies = [], coins = [];
      for (let k = 0; k < n; k++) {
        const z = { x0: x0 + k * wz, x1: x0 + (k + 1) * wz, y0: top, y1: top + rows };
        let kind = R.pick(names);
        if (kind === 'spin' && (wz < 6 || rows < 6)) kind = 'waveV';
        const b = BLOCKS[kind](R, z, d); enemies.push(...b.enemies); coins.push(...b.coins);
      }
      return { swiftZone: { x0: 4.5, x1: 26, y0: top, y1: top + rows }, map, enemies, coins: coins.slice(0, 5), walls: [], hint: R.pick(['Read it first.', 'One gap at a time.', 'Breathe.', 'It has a rhythm.', 'Patience.', 'Not yet. Now.', 'Wait for it.']) };
    },
    lanes(R, d) {
      const m = R.i(5, 9), w = 30 - 2 * m;
      const map = [W, ...rep('#'.repeat(m) + 'G'.repeat(w) + '#'.repeat(m), 2), ...rep('#'.repeat(m) + '.'.repeat(w) + '#'.repeat(m), 12), ...rep('#'.repeat(m) + 'S'.repeat(w) + '#'.repeat(m), 2), W];
      const enemies = [], step = lerp(2.1, 1.45, d) + R.f(-0.1, 0.1);
      for (let y = 4.3; y <= 13.2; y += step) {
        const k = R.i(2, 3 + (d > 0.55 ? 1 : 0)), sp = lerp(5, 8.6, d) * R.f(0.85, 1.15), ph = R.r() * 2;
        for (let j = 0; j < k; j++) enemies.push(P(m + 0.5, y, 30 - m - 0.5, y, sp, ph + (2 * j) / k));
      }
      return { swiftZone: { x0: m, x1: 30 - m, y0: 3.5, y1: 13.5 }, map, enemies, coins: R.r() < 0.5 ? [[R.f(m + 1, 29 - m), R.f(5, 12)]] : [], walls: [], hint: R.pick(['Up.', 'Traffic.', 'Cross when it’s clear.', 'Up, again.']) };
    },
    crusher(R, d) {
      const top = 6, rows = 6, map = corridor(top, rows), spacing = R.i(3, 5), e = R.r() < 0.6 ? 3 : 2;
      const period = lerp(2.6, 1.8, d) * R.f(0.92, 1.08), phStep = R.sign() * R.f(0.1, 0.3), walls = [], enemies = [];
      let i = 0;
      for (let x = 4; x <= 24; x += spacing, i++) {
        walls.push(piston(x, top - 3, x, top - 3 + e, 2, 3, period, i * phStep), piston(x, top + rows, x, top + rows - e, 2, 3, period, i * phStep));
        if (spacing > 2 && x + spacing <= 24 && R.r() < 0.25 + 0.6 * d) enemies.push(P(x + 2 + (spacing - 2) / 2, top + 0.5, x + 2 + (spacing - 2) / 2, top + rows - 0.5, lerp(4.5, 7, d), R.r() * 2));
      }
      if (e === 2) enemies.push(P(4, 9, 26, 9, lerp(4, 6.5, d), R.r() * 2));
      return { swiftZone: { x0: 4.5, x1: 25.5, y0: 6, y1: 12 }, map, enemies, coins: [], walls, hint: R.pick(['Between the teeth.', 'Timing.', 'Don’t get pinned.']) };
    },
    doors(R, d) {
      const nb = 3 + Math.round(2 * d), xs = [], walls = [], enemies = [], coins = [];
      for (let i = 0; i < nb; i++) xs.push(Math.round(6 + (i * 18) / (nb - 1)));
      const period = R.f(2.6, 3.6), duty = lerp(0.5, 0.68, d), drift = R.f(0.12, 0.3);
      xs.forEach((x, i) => { for (let j = 0; j < 4; j++) walls.push(door(x, 1 + 4 * j, 1, 4, period, duty, (j % 2) * 0.5 + i * drift)); });
      for (let i = 0; i + 1 < xs.length; i++) {
        const mx = (xs[i] + xs[i + 1] + 1) / 2;
        if (R.r() < 0.5 + 0.5 * d) { const sp = lerp(4.5, 7, d) * R.f(0.9, 1.1), ph = R.r() * 2; enemies.push(P(mx, 1.5, mx, 16.5, sp, ph)); if (R.r() < d - 0.5) enemies.push(P(mx, 1.5, mx, 16.5, sp, ph + 1)); }
        if (coins.length < 3 && R.r() < 0.45) coins.push([mx, R.f(2, 16)]);
      }
      return { swiftZone: { x0: 5, x1: 25, y0: 1, y1: 17 }, map: openRoom(), enemies, coins, walls, hint: R.pick(['The walls are breathing.', 'Doors close. On you.', 'The way through keeps moving.']) };
    },
    rings(R, d) {
      const map = [W, ...rep('#SS' + '.'.repeat(26) + '#', 7), ...rep('#SS' + '.'.repeat(11) + 'GG' + '.'.repeat(13) + '#', 2), ...rep('#SS' + '.'.repeat(26) + '#', 7), W];
      const enemies = [], gapStep = lerp(1.6, 1.25, d), dirs = R.sign();
      let r = R.f(2.3, 2.7), k = 0;
      while (r <= 7.3) {
        const n = Math.max(4, Math.round((TAU * r) / (gapStep * R.f(1.1, 1.5)) * 0.48)), w = (k % 2 ? -1 : 1) * dirs * lerp(0.55, 0.9, d) * R.f(0.9, 1.1);
        enemies.push(...ring(15, 9, r, n, w, R.f(0, TAU)));
        r += lerp(2, 1.6, d); k++;
      }
      return { swiftZone: { x0: 5, x1: 25, y0: 1, y1: 17 }, map, enemies, coins: [], walls: [], hint: R.pick(['Inward.', 'The middle.', 'Spiral in.']) };
    },
    jaws(R, d) {
      const n = R.i(3, 4), walls = [], coins = [], period = lerp(3.3, 2.5, d) * R.f(0.95, 1.05), ph0 = R.r();
      for (let i = 0; i < n; i++) {
        const x = Math.round(5 + (i * 18.5) / (n - 1)), ph = ph0 + i * R.f(0.18, 0.3);
        walls.push(piston(x, -6, x, 1, 3, 7, period, ph, [0.35, 0.15, 0.25]), piston(x, 17, x, 10, 3, 7, period, ph + 0.5, [0.35, 0.15, 0.25]));
        if (coins.length < 4 && R.r() < 0.6) coins.push([x + 1.5, R.r() < 0.5 ? 3 : 15]);
      }
      const enemies = [];
      for (let j = 0; j < 1 + Math.round(2 * d); j++) enemies.push(P(4, 9, 26, 9, lerp(5, 7, d) * R.f(0.9, 1.1), j * 0.67 + R.r() * 0.3));
      if (d > 0.6) enemies.push(...ring(15, 9, 1.6, 2 + (d > 0.95 ? 1 : 0), R.sign() * 2.4));
      if (d > 0.85) enemies.push(P(4, 4.5, 26, 4.5, lerp(5, 7, d), R.r() * 2), P(4, 13.5, 26, 13.5, lerp(5, 7, d), R.r() * 2));
      return { swiftZone: { x0: 5, x1: 25, y0: 1, y1: 17 }, map: openRoom(), enemies, coins, walls, hint: R.pick(['It closes.', 'Stay in the middle. Or don’t.', 'Chew.']) };
    },
    serpent(R, d) {
      const map = [W, ...rep('#SS' + '.'.repeat(25) + '##', 4), ...rep('#'.repeat(25) + 'CCC##', 2), ...rep('##' + '.'.repeat(26) + '##', 4),
        ...rep('##CCC' + '#'.repeat(25), 2), ...rep('##' + '.'.repeat(25) + 'GG#', 4), W];
      const enemies = [], coins = [], names = ['waveV', 'waveH', 'orbits', 'bounce'];
      [1, 7, 13].forEach(y0 => { const b = BLOCKS[R.pick(names)](R, { x0: 6, x1: 23.5, y0, y1: y0 + 4 }, d); enemies.push(...b.enemies); coins.push(...b.coins.slice(0, 1)); });
      const walls = R.r() < 0.3 + 0.5 * d ? [door(25, 5, 3, 0.5, R.f(2.4, 3), 0.45), door(2, 11, 3, 0.5, R.f(2.4, 3), 0.45, 0.5)] : [];
      const ly = R.pick([1, 7, 13]);
      return { swiftZone: { x0: 6, x1: 23.5, y0: ly, y1: ly + 4 }, map, enemies, coins, walls, hint: R.pick(['The long way.', 'Green pads remember you.', 'Three rooms. No rush.']) };
    },
    // open room with a grid of pillars; dots patrol the aisles between them
    pillars(R, d) {
      const g = grid(); fillR(g, 1, 1, 2, 16, 'S'); fillR(g, 27, 1, 2, 16, 'G');
      [6, 11, 16, 21].forEach(c => [3, 8, 13].forEach(r => { if (R.r() > 0.18) fillR(g, c, r, 2, 2, '#'); }));
      const enemies = [], sp = () => lerp(3.6, 5.6, Math.min(d, 1)) * R.f(0.9, 1.1); // long patrols: never much faster than you
      [9.5, 14.5, 19.5, 25].forEach(x => { if (R.r() < 0.55 + 0.35 * d) { const s = sp(), ph = R.r() * 2; enemies.push(P(x, 1.5, x, 16.5, s, ph)); if (R.r() < d - 0.3) enemies.push(P(x, 1.5, x, 16.5, s, ph + 1)); } });
      [2, 6.5, 11.5, 16].forEach(y => { if (R.r() < 0.35 + 0.3 * d) enemies.push(P(3.5, y, 26.5, y, sp(), R.r() * 2)); });
      if (enemies.length < 3) enemies.push(P(14.5, 1.5, 14.5, 16.5, sp()), P(3.5, 6.5, 26.5, 6.5, sp(), 1), P(3.5, 11.5, 26.5, 11.5, sp()));
      const spots = [[9.5, 6.5], [14.5, 6.5], [19.5, 6.5], [9.5, 11.5], [14.5, 11.5], [19.5, 11.5], [25, 2], [25, 16]], coins = [];
      for (let i = R.i(1, 3); i > 0; i--) coins.push(spots.splice(Math.floor(R.r() * spots.length), 1)[0]);
      return { swiftZone: { x0: 3, x1: 27, y0: 5, y1: 8 }, map: toMap(g), enemies, coins, walls: [], hint: R.pick(['Aisles.', 'Mind the corners.', 'Look both ways.']) };
    },
    // walls that make you snake up and down through four channels
    zigzag(R, d) {
      const g = grid(); fillR(g, 1, 1, 2, 16, 'S'); fillR(g, 27, 1, 2, 16, 'G');
      let fromTop = R.r() < 0.5;
      [8, 15, 22].forEach(c => { if (fromTop) fillR(g, c, 1, 1, 12, '#'); else fillR(g, c, 5, 1, 12, '#'); fromTop = !fromTop; });
      const chans = [[3, 8], [9, 15], [16, 22], [23, 27]], enemies = [], coins = [];
      chans.forEach(([x0, x1], i) => {
        if (i === 0 && R.r() > 0.4 + d) return;
        const b = BLOCKS[R.pick(['waveV', 'waveH', 'bounce', 'orbits'])](R, { x0, x1, y0: 1, y1: 17 }, d * (i === 0 ? 0.7 : 1));
        enemies.push(...b.enemies); coins.push(...b.coins);
      });
      const z = R.pick(chans.slice(1));
      return { swiftZone: { x0: z[0], x1: z[1], y0: 1, y1: 17 }, map: toMap(g), enemies, coins: coins.slice(0, 4), walls: [], hint: R.pick(['Up and over.', 'The long way round.', 'Down, up, down.']) };
    },
    // four rooms joined by doorways; one doorway is bricked up
    rooms(R, d) {
      const g = grid(); fillR(g, 15, 1, 1, 16, '#'); fillR(g, 1, 9, 28, 1, '#');
      const gaps = [() => fillR(g, 15, R.i(2, 6), 1, 2, '.'), () => fillR(g, 15, R.i(11, 14), 1, 2, '.'), () => fillR(g, R.i(4, 12), 9, 2, 1, '.'), () => fillR(g, R.i(17, 25), 9, 2, 1, '.')];
      const shut = R.i(0, 3); gaps.forEach((f, i) => { if (i !== shut) f(); });
      fillR(g, 1, 1, 2, 2, 'S'); fillR(g, 27, 15, 2, 2, 'G'); fillR(g, 27, 1, 2, 2, 'C'); fillR(g, 1, 15, 2, 2, 'C');
      const zs = [{ x0: 4, x1: 15, y0: 1, y1: 9 }, { x0: 16, x1: 26.5, y0: 1, y1: 9 }, { x0: 3, x1: 15, y0: 10, y1: 17 }, { x0: 16, x1: 26.5, y0: 10, y1: 17 }];
      const enemies = [], coins = [];
      zs.forEach((z, i) => { const b = BLOCKS[R.pick(Object.keys(BLOCKS))](R, z, i === 0 ? d * 0.6 : d); enemies.push(...b.enemies); coins.push(...b.coins.slice(0, 1)); });
      return { swiftZone: R.pick(zs.slice(1)), map: toMap(g), enemies, coins, walls: [], hint: R.pick(['Find the door.', 'One way is shut.', 'Room to room.']) };
    },
    // a plus-shaped room: spinner in the middle, coins at the top and bottom
    cross(R, d) {
      const g = Array.from({ length: 18 }, () => Array(30).fill('#'));
      fillR(g, 1, 6, 28, 6, '.'); fillR(g, 12, 1, 6, 16, '.'); fillR(g, 1, 6, 2, 6, 'S'); fillR(g, 27, 6, 2, 6, 'G');
      const enemies = [...spinner(15, 9, R.i(2, 3 + Math.round(d)), [1, 2], R.sign() * lerp(1, 1.6, d), R.f(0, TAU))], coins = [[15, 2.2], [15, 15.8]];
      [{ x0: 4, x1: 12, y0: 6, y1: 12 }, { x0: 18, x1: 26, y0: 6, y1: 12 }].forEach(z => { const b = BLOCKS[R.pick(['waveV', 'bounce', 'waveH'])](R, z, d); enemies.push(...b.enemies); });
      [{ x0: 12, x1: 18, y0: 1, y1: 6 }, { x0: 12, x1: 18, y0: 12, y1: 17 }].forEach(z => { if (R.r() < 0.5 + 0.5 * d) enemies.push(...BLOCKS[R.pick(['waveH', 'bounce'])](R, z, d).enemies); });
      return { swiftZone: { x0: 4, x1: 26, y0: 6, y1: 12 }, map: toMap(g), enemies, coins, walls: [], hint: R.pick(['Up, down, across.', 'Crossroads.', 'Both ends first.']) };
    },
  };
  // the generated levels go through the kinds in a shuffled order: never the same kind within 4 levels of itself
  const SEQ = (() => {
    const kinds = ['zones', 'zones', 'crusher', 'lanes', 'doors', 'serpent', 'rings', 'jaws', 'pillars', 'zigzag', 'rooms', 'cross'], r = rng(4242), out = [];
    for (let i = 0; i < 88; i++) { const ok = kinds.filter(k => !out.slice(-4).includes(k)); out.push(ok[Math.floor(r() * ok.length)]); }
    return out;
  })();
  // mirror a level left-right and/or top-bottom, so the same kind can start from any side
  function flip(L, fx, fy) {
    if (!fx && !fy) return L;
    const pt = ([x, y]) => [fx ? 30 - x : x, fy ? 18 - y : y];
    const en = e => { const f = t => pt(e(t)); f.swift = e.swift; f.purple = e.purple; return f; };
    return { ...L, map: (fy ? [...L.map].reverse() : L.map).map(r => (fx ? [...r].reverse().join('') : r)), coins: L.coins.map(pt), enemies: L.enemies.map(en),
      walls: (L.walls || []).map(w => ({ ...w, at: t => { const [x, y] = w.at(t); return [fx ? 30 - x - w.w : x, fy ? 18 - y - w.h : y]; } })),
      holes: L.holes && L.holes.map(h => ({ ...h, at: t => pt(h.at(t)) })) };
  }
  const NAMES = ['drift', 'undertow', 'metronome', 'tide', 'needle', 'lattice', 'pulse', 'grinder', 'vise', 'turnstile', 'eclipse', 'current',
    'sieve', 'threshold', 'loom', 'shutter', 'cascade', 'spiral', 'pendulum', 'tremor', 'gridlock', 'hinge', 'ripple', 'whirl', 'furnace',
    'choke', 'gyre', 'harbor', 'crossing', 'pressure', 'rhythm', 'echo', 'vortex', 'stampede', 'labyrinth', 'overpass', 'monsoon', 'clamp',
    'carousel', 'static', 'riptide', 'bellows', 'tollbooth', 'sawtooth', 'orbit', 'swarm', 'meridian', 'flux', 'cog', 'hailstorm', 'margin',
    'crescendo', 'sluice', 'catwalk', 'shear', 'wake', 'press', 'nocturne', 'lockstep', 'zenith', 'squall', 'mill', 'grit', 'chamber',
    'aperture', 'blizzard', 'pivot', 'traverse', 'dial', 'ricochet', 'undertone', 'trapdoor', 'circuit', 'quarry', 'quickstep', 'coil',
    'tempest', 'switchback', 'reel', 'rapids', 'foundry', 'maelstrom', 'cadence', 'bastion', 'ferris', 'tightrope', 'last call', 'sleepless'];
  function generate(slot, seed, ease = 0) {
    const R0 = rng(seed * 7919 + slot * 104729 + 17);
    const R = { r: R0, f: (a, b) => a + (b - a) * R0(), i: (a, b) => a + Math.floor(R0() * (b - a + 1)), sign: () => (R0() < 0.5 ? -1 : 1), pick: a => a[Math.floor(R0() * a.length)] };
    const d = Math.min(1.4, Math.max(0, 0.3 + (0.95 * slot) / 87 - ease)); // past 1 near the end: tighter than any hand-made level
    // level 20 (slot 8) introduces swift dots; after that they turn up more and more often
    if (slot === 8) return { name: 'Swift', ...KINDS.swiftIntro(R, d) };
    // level 50 (slot 38) introduces purple dots
    if (slot === 38) return { name: 'Slant', ...KINDS.purpleIntro(R, d) };
    // level 75 (slot 63) introduces white holes
    if (slot === 63) return { name: 'Event Horizon', ...KINDS.holeIntro(R, d) };
    let L = KINDS[SEQ[slot]](R, d);
    if (slot > 8 && L.swiftZone && R.r() < Math.min(0.9, 0.4 + 0.5 * d)) L.enemies.push(...addSwift(R, d, L.swiftZone, R.i(1, 1 + Math.round(2 * Math.min(d, 1.2)))));
    if (slot > 38 && L.swiftZone && R.r() < Math.min(0.85, 0.3 + 0.5 * d)) L.enemies.push(...addPurple(R, d, L.swiftZone, R.i(1, 2 + Math.round(Math.min(d, 1.2)))));
    if (slot > 63 && L.swiftZone && R.r() < Math.min(0.85, 0.35 + 0.4 * d)) {
      const z = L.swiftZone, n = R.i(1, 2), hs = [];
      for (let i = 0; i < n; i++) {
        const x = R.f(z.x0 + 1, z.x1 - 1), y = R.f(z.y0 + 0.5, z.y1 - 0.5);
        if (R.r() < 0.35 && z.x1 - z.x0 > 8) hs.push(driftHole(x, y, Math.min(z.x1 - 1, Math.max(z.x0 + 1, x + R.f(-4, 4))), y, R.f(0.8, 1.6), R.r() * 2));
        else hs.push(hole(x, y));
      }
      L.holes = [...(L.holes || []), ...hs];
    }
    L = flip(L, R.r() < 0.5, SEQ[slot] !== 'zones' && R.r() < 0.5);
    return { name: NAMES[slot].replace(/^./, c => c.toUpperCase()), kind: SEQ[slot], ...L };
  }
  // [seed, ease] for each of the 88 generated slots — written by test/pick.mjs
  const PICKS = /*PICKS*/[[3,0],[1,0],[1,0],[1,0],[1,0],[1,0],[1,0],[1,0],[1,0],[1,0],[2,0],[1,0],[1,0],[1,0],[1,0],[1,0],[2,0],[5,-0.1],[1,0],[3,0],[1,0],[2,-0.1],[1,0],[1,-0.3],[1,0],[1,0],[1,0],[6,-0.2],[1,0],[1,0],[3,0],[1,0],[3,-0.1],[6,0],[6,0],[1,0],[1,0],[1,0],[1,0],[4,-0.1],[1,0],[2,-0.1],[1,-0.1],[1,0],[4,-0.3],[1,0],[1,0],[6,-0.3],[3,-0.4],[5,-0.2],[2,-0.1],[2,-0.1],[2,0],[5,-0.2],[1,0],[4,-0.2],[1,-0.1],[1,0],[5,0],[3,-0.1],[6,-0.4],[5,0],[4,-0.2],[1,0],[1,-0.2],[5,-0.1],[3,0],[1,0],[1,0],[1,0],[3,0],[1,-0.3],[2,0],[6,0],[1,0],[1,0],[3,-0.3],[1,0],[6,-0.1],[4,0],[1,0],[4,0],[3,0],[1,0],[1,0],[3,0],[2,-0.2],[5,0]]/*END*/;

  const LEVELS = [...HAND.slice(0, 11), ...PICKS.map(([seed, ease], slot) => generate(slot, seed, ease)), HAND[11]];
  (typeof window !== 'undefined' ? window : globalThis).__GEN = { generate, count: 88 };
  (typeof window !== 'undefined' ? window : globalThis).LEVELS = LEVELS;
})();
