// Tower, To, Threshold — the tower itself, as plain data (no three.js), so node can check every jump.
// Slabs spiral up round a central column. Three sections: TOWER, TO, THRESHOLD.
// Two checkpoints (top of section 1 and 2), then the door at the very top.
// Every gap is made with the jump physics below, so nothing is impossible — only hard.

export const PHYS = {
  g: 16,            // gravity (m/s²) — a bit stronger than Earth so jumps feel weighty, not floaty
  vy0: 6.2,         // jump take-off speed: 1.2 m high
  bounce: 11.2,     // bounce pads: ~3.9 m high
  walk: 1.6, run: 3.56,   // the mocap's own foot speeds (feet don't slide)
  stepUp: 0.32,     // ledges this small are walked up
  footR: 0.15,      // how far off an edge your feet still hold you
  bodyR: 0.28,
  height: 1.75,
  failDrop: 5,      // fall more than this below where you left the ground = you messed up
  coreR: 3.2,
};

// how far you can jump forward and come down `rise` metres higher (descending side of the arc)
export function reach(rise, v = PHYS.run, vy0 = PHYS.vy0) {
  const a = PHYS.g / 2, disc = vy0 * vy0 - 4 * a * rise;
  if (disc < 0) return 0;
  return v * (vy0 + Math.sqrt(disc)) / (2 * a);
}

// how much of the theoretical reach a gap may use: 80% on the flat, less for big steps up (they need perfect timing)
export function margin(rise, vy0 = PHYS.vy0) {
  const k = Math.min(1, Math.max(0, (rise / (vy0 * vy0 / (2 * PHYS.g)) - 0.4) / 0.4));
  return 0.8 - 0.2 * k * k * (3 - 2 * k);
}

// deterministic random, so the tower is the same every time
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// footprint corners of a piece (oriented rectangle in x/z)
export function corners(p, lenOverride) {
  const L = (lenOverride ?? p.len) / 2, D = p.dep / 2, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  // local x = along len, local z = along dep;  world = R(yaw) * local
  return [[-L, -D], [L, -D], [L, D], [-L, D]].map(([x, z]) => [p.x + x * c + z * s, p.z - x * s + z * c]);
}
const segDist = (p, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
const inside = (p, poly) => {
  let n = 0;
  for (let i = 0; i < 4; i++) { const a = poly[i], b = poly[(i + 1) % 4]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (p[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) n++; }
  return n % 2 === 1;
};
// the gap you have to cross between two footprints (0 if they overlap)
export function gapBetween(A, B) {
  if (A.some(p => inside(p, B)) || B.some(p => inside(p, A))) return 0;
  let d = 1e9;
  for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (let i = 0; i < 4; i++) d = Math.min(d, segDist(p, Q[i], Q[(i + 1) % 4]));
  return d;
}
// the footprint used for reach checks: movers count at their full sweep, spinners only at their hub
export function checkFoot(p) {
  if (p.kind === 'spin') return corners({ ...p, len: p.dep });
  if (p.kind === 'move' && p.axis === 't') return corners(p, p.len + 2 * p.amp * (p.r0 ?? 7));
  return corners(p);
}

export const CLEAR = 4.4, MAX_RISE = 0.9, LOOP = 5.3;   // headroom between loops; biggest forced step; climb per turn   // headroom between loops; the biggest step up a jump allows

export const SECTIONS = [
  { name: 'TOWER', top: 30, R: 6.4, color: 0xffa04a },
  { name: 'TO', top: 62, R: 7.0, color: 0x5aa8ff },
  { name: 'THRESHOLD', top: 96, R: 7.6, color: 0xff4a4a },
];

export function buildLevel() {
  const rnd = rng(20261011);
  const pieces = [], sweepers = [], winds = [], checkpoints = [];
  let theta = 0, y = 0, sec = 0, R = SECTIONS[0].R, prev = null;
  const range = (a, b) => a + rnd() * (b - a);

  // put a piece after the previous one: `gap` metres of air along the spiral, `rise` metres up
  function place(o) {
    const p = {
      id: pieces.length, sec, kind: o.kind || 'static', len: o.len ?? 1.6, dep: o.dep ?? 1.6, h: o.h ?? 0.5,
      r: o.r ?? 0, rise: o.rise ?? 0, axis: o.axis, amp: o.amp ?? 0, speed: o.speed ?? 0, phase: o.phase ?? 0,
      bounce: !!o.bounce, tag: o.tag,
    };
    let top = y + p.rise;
    // keep the spiral climbing steadily (LOOP metres per turn), so the loop above never gets too low;
    // catch up a little at a time, never by a big step
    if (prev) {
      const est = prev.theta + (checkSpan(prev) / 2 + (o.gap ?? 1) + p.len / 2) / (R + p.r);
      const floorY = est / (2 * Math.PI) * LOOP;
      if (top < floorY) top = Math.min(floorY, y + Math.max(p.rise, small(p) ? 0.35 : 0.55));
    }
    // you jump from the previous slab's top (a lift: from the top of its ride; a pad: much higher)
    const from = prev ? prev.top + (prev.kind === 'move' && prev.axis === 'y' ? prev.amp : 0) : 0;
    const vy0 = prev && prev.bounce ? PHYS.bounce : PHYS.vy0;
    const Rr = R + p.r;
    p.r0 = Rr;
    let th = 0;
    for (let pass = 0; pass < 4; pass++) {
      p.top = top;
      // the biggest gap allowed for this rise, with a margin (the foot radius is extra slack on top)
      let want = o.gap ?? 1;
      if (prev) want = Math.min(want, reach(top - from, PHYS.run, vy0) * margin(top - from, vy0));
      // start right after the previous one and slide forward until the real gap is what we want
      th = prev ? prev.theta + (checkSpan(prev) / 2) / (R + prev.r) + (want + p.len / 2) / Rr : 0;
      for (let it = 0; it < 40; it++) {
        p.theta = th; p.x = Math.cos(th) * Rr; p.z = Math.sin(th) * Rr; p.yaw = tangentYaw(th);
        if (!prev) break;
        const g = gapBetween(checkFoot(prev), checkFoot(p));
        if (Math.abs(g - want) < 0.03) break;
        th += (want - g) / Rr * 0.9;
      }
      // headroom: the loop below must be far enough down that you can jump without hitting your head
      const need = headroom(p);
      if (top >= need - 1e-6) break;
      top = Math.min(need, from + (small(p) ? 0.6 : MAX_RISE));
    }
    // still short of room? make this slab thinner instead (pillars become slabs)
    const short = headroom(p) - p.top;
    if (short > 0) p.h = Math.max(0.3, p.h - short);
    p.gap = prev ? gapBetween(checkFoot(prev), checkFoot(p)) : 0;
    p.need = top - from; p.vy0 = vy0;
    pieces.push(p);
    prev = p; y = top;
    if (p.kind === 'move' && p.axis === 'y') y = top + p.amp;   // ride it up, jump off at the top
    return p;
  }
  // slabs from earlier loops that sit under this one (with a margin for your body) must be CLEAR metres lower
  function headroom(p) {
    let need = -1e9;
    const big = q => corners({ ...q, len: (q.kind === 'spin' ? q.len : checkSpan(q)) + 1.6, dep: q.dep + 1.6 }, undefined);
    const mine = big(p);
    for (let i = 0; i < pieces.length - 4; i++) {
      const q = pieces[i];
      if (gapBetween(mine, big(q)) > 0) continue;
      need = Math.max(need, q.top + (q.kind === 'move' && q.axis === 'y' ? q.amp : 0) + CLEAR + (p.h - 0.5));   // thick pillars need more room above the slab under them
    }
    return need;
  }
  function small(p) { return Math.min(p.len, p.dep) < 1.0; }
  function checkSpan(p) {
    if (p.kind === 'spin') return p.dep;
    if (p.kind === 'move' && p.axis === 't') return p.len + 2 * p.amp * (p.r0 ?? R);
    return p.len;
  }
  function tangentYaw(th) {
    // local x (len) must point along d/dθ (cosθ, sinθ) = (-sinθ, cosθ). corners(): world = (x c + z s, -x s + z c)
    // so local x maps to (cos yaw, -sin yaw) → cos yaw = -sinθ, -sin yaw = cosθ → yaw = -θ - π/2
    return -th - Math.PI / 2;
  }

  // ---- patterns: little runs of jumps, harder as the tower rises ----
  const P = {
    stairs: () => { for (let i = 0; i < 4; i++) place({ len: 1.4, dep: 2.0, gap: 0.25, rise: 0.42 }); },
    gaps: d => { for (let i = 0; i < 3; i++) place({ len: range(1.3, 1.8), dep: 1.6, gap: range(0.9, 1.4) + d * 0.6, rise: range(0.1, 0.45) }); },
    beam: d => { place({ len: 3.4, dep: lerp(0.6, 0.38, d), gap: 1.0, rise: 0.3 }); place({ len: 1.5, dep: 1.5, gap: 1.0, rise: 0.2 }); },
    cubes: d => { for (let i = 0; i < 3; i++) place({ len: lerp(1.0, 0.65, d), dep: lerp(1.0, 0.65, d), gap: range(1.0, 1.5), rise: range(0.2, 0.55), h: 0.9 }); },
    zigzag: d => { for (let i = 0; i < 4; i++) place({ len: 1.1, dep: 1.1, gap: range(0.8, 1.2) + d * 0.4, rise: 0.25, r: (i % 2 ? 1 : -1) * lerp(0.6, 1.2, d) }); },
    step: () => { place({ len: 1.6, dep: 1.8, gap: 0.5, rise: 0.85 }); place({ len: 1.6, dep: 1.8, gap: 0.6, rise: 0.8 }); },
    long: d => { place({ len: 2.2, dep: 1.4, gap: 1.0, rise: 0 }); place({ len: 1.6, dep: 1.4, gap: 2.2 + d * 0.3, rise: 0 }); },
    crumble: d => { for (let i = 0; i < 2 + Math.round(d); i++) place({ kind: 'crumble', len: 1.3, dep: 1.3, gap: range(0.8, 1.3), rise: range(0.1, 0.4) }); },
    mover: d => { place({ kind: 'move', axis: 't', amp: 0.12 + d * 0.06, speed: 0.6 + d * 0.5, len: 1.6, dep: 1.5, gap: 0.9, rise: 0.25, phase: rnd() * 6 }); place({ len: 1.5, dep: 1.5, gap: 0.9, rise: 0.2 }); },
    lift: d => { place({ kind: 'move', axis: 'y', amp: 1.6 + d, speed: 0.7 + d * 0.3, len: 1.6, dep: 1.6, gap: 1.0, rise: 0.2, phase: rnd() * 6 }); place({ len: 1.5, dep: 1.5, gap: 0.8, rise: 0.4 }); },
    spin: d => { place({ kind: 'spin', speed: 0.5 + d * 0.5, len: 4.2, dep: 0.7, gap: 1.0, rise: 0.25 }); place({ len: 1.5, dep: 1.5, gap: 1.0, rise: 0.25 }); },
    ice: d => { place({ kind: 'ice', len: 2.6, dep: 1.4, gap: 1.0, rise: 0.2 }); place({ kind: 'ice', len: 1.4, dep: 1.2, gap: 1.2 + d * 0.4, rise: 0.1 }); place({ len: 1.4, dep: 1.4, gap: 1.0, rise: 0.2 }); },
    sweeper: d => {
      const p = place({ len: 4.0, dep: 2.6, gap: 0.9, rise: 0.3 });
      sweepers.push({ piece: p.id, x: p.x, y: p.top, z: p.z, arm: 1.7, speed: (1.2 + d * 0.9) * (rnd() < 0.5 ? -1 : 1), phase: rnd() * 6, sec });
      place({ len: 1.5, dep: 1.5, gap: 1.0, rise: 0.3 });
    },
    pillars: d => { for (let i = 0; i < 4; i++) place({ len: lerp(0.8, 0.55, d), dep: lerp(0.8, 0.55, d), gap: range(0.9, 1.3), rise: range(0.15, 0.5), h: 1.4, tag: 'pillar' }); },
    blink: d => { for (let i = 0; i < 4; i++) place({ kind: 'blink', len: 1.4, dep: 1.4, gap: range(0.9, 1.2), rise: 0.2, phase: i % 2 ? 0.5 : 0, speed: 1 + d * 0.3 }); place({ len: 1.5, dep: 1.5, gap: 1.0, rise: 0.2 }); },
    bounce: () => { place({ len: 1.5, dep: 1.5, gap: 1.0, rise: 0.1, bounce: true }); place({ len: 1.3, dep: 1.3, gap: 1.1, rise: 2.8 }); },
    tiny: d => { for (let i = 0; i < 4; i++) place({ len: 0.55, dep: 0.55, gap: range(0.9, 1.3) + d * 0.3, rise: range(0.1, 0.4), h: 0.9, tag: 'pillar' }); },
  };
  function lerp(a, b, t) { return a + (b - a) * t; }
  const POOL = [
    ['gaps', 'gaps', 'beam', 'cubes', 'zigzag', 'step', 'long', 'crumble'],
    ['gaps', 'beam', 'mover', 'mover', 'lift', 'spin', 'ice', 'sweeper', 'pillars', 'crumble', 'zigzag'],
    ['tiny', 'blink', 'bounce', 'mover', 'spin', 'sweeper', 'crumble', 'beam', 'long', 'ice', 'pillars', 'lift'],
  ];

  // the start: a few big easy stairs off the floor
  place({ len: 2.4, dep: 2.4, gap: 0, rise: 0.45, tag: 'first' });
  P.stairs();
  for (sec = 0; sec < 3; sec++) {
    const S = SECTIONS[sec], base = y;
    R = S.R;
    if (sec > 0) P.gaps(0.1);
    let deck = [];
    const windFrom = sec === 2 ? y : null;
    while (y < S.top - 1.5) {
      const d = Math.min(1, (y - base) / (S.top - base));
      // deal patterns like cards: each one comes up once before any repeats
      if (!deck.length) { deck = POOL[sec].slice(); for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; } }
      P[deck.pop()](d);
    }
    if (windFrom !== null) winds.push({ y0: windFrom + 6, y1: S.top - 2 });
    if (sec < 2) {
      // checkpoint landing: a wide slab with the marker in the middle
      const p = place({ len: 3.4, dep: 3.0, gap: 1.0, rise: Math.max(0.2, Math.min(0.9, S.top - y)), tag: 'checkpoint' });
      checkpoints.push({ piece: p.id, x: p.x, y: p.top, z: p.z, n: sec + 1 });
    }
  }
  // the threshold: last landing, then the door
  const fin = place({ len: 5.0, dep: 3.6, gap: 1.0, rise: 0.4, tag: 'threshold' });
  const door = { x: fin.x, y: fin.top, z: fin.z, yaw: fin.yaw, theta: fin.theta, w: 1.6, h: 2.8 };
  return { pieces, sweepers, winds, checkpoints, door, top: fin.top };
}
