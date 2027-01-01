// The steel frame, the eight shifts, and the job list for each one.
// The frame is a grid of columns: NX bays east-west, NZ bays north-south, BAY metres apart. Floors are FLOOR_H tall.
export const NX = 4, NZ = 3, BAY = 7.5, FLOOR_H = 4;
export const X0 = -NX * BAY / 2, Z0 = -NZ * BAY / 2;
export const nodePos = (i, j) => ({ x: X0 + i * BAY, z: Z0 + j * BAY });
// The concrete core takes this bay: its walls stand where those four beams would be.
export const CORE = { i: 2, j: 1 };

// seeded random so a shift is the same every time you play it
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// edges: 'x:i:j' joins node(i,j)-(i+1,j); 'z:i:j' joins node(i,j)-(i,j+1)
export function edgeNodes(id) { const [a, i, j] = id.split(':'); const I = +i, J = +j; return a === 'x' ? [[I, J], [I + 1, J]] : [[I, J], [I, J + 1]]; }
export function allEdges() {
  const out = [];
  for (let j = 0; j <= NZ; j++) for (let i = 0; i < NX; i++) out.push('x:' + i + ':' + j);
  for (let i = 0; i <= NX; i++) for (let j = 0; j < NZ; j++) out.push('z:' + i + ':' + j);
  return out;
}
export function isCoreEdge(id) {
  const { i, j } = CORE;
  return id === `x:${i}:${j}` || id === `x:${i}:${j + 1}` || id === `z:${i}:${j}` || id === `z:${i + 1}:${j}`;
}
export function edgeInfo(id) {
  const [[i0, j0], [i1, j1]] = edgeNodes(id), a = nodePos(i0, j0), b = nodePos(i1, j1);
  return { id, a, b, i0, j0, i1, j1, axis: id[0], len: BAY, mid: { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 } };
}
// the bays a given edge borders
export function edgeCells(id) {
  const [a, i, j] = id.split(':'); const I = +i, J = +j; const c = [];
  if (a === 'x') { if (J > 0) c.push([I, J - 1]); if (J < NZ) c.push([I, J]); }
  else { if (I > 0) c.push([I - 1, J]); if (I < NX) c.push([I, J]); }
  return c;
}

// ------------------------------------------------------------------ the shifts
// time: lighting preset; wind: steady wind 0..1; gusts: how often gusts hit; diff: 0..1 for timing windows.
export const SHIFTS = [
  { name: 'First Day on the Iron', floor: 15, time: 'morning', wind: 0.22, gusts: 0.15, rain: 0, diff: 0.0, seed: 11, tasks: ['bolt', 'torque', 'crane', 'bolt'], deck: 'wide',
    brief: ["Morning, rookie. You're on fifteen today. That's sixty metres, so don't look down too long.", "Bolt up the connection out on the far column, torque-check the next one, then help me land a beam off the crane.", "Clip in on every column. I don't care how fast you think you are."] },
  { name: 'Raising Gang', floor: 23, time: 'late-morning', wind: 0.32, gusts: 0.25, rain: 0, diff: 0.15, seed: 27, tasks: ['drift', 'bolt', 'crane', 'bolt', 'torque'], deck: 'wide',
    brief: ["Twenty-three. We're raising steel all day, so keep up.", "Pins first, bolts second. The crane's on a schedule and it won't wait for you."] },
  { name: 'High Noon', floor: 31, time: 'noon', wind: 0.4, gusts: 0.35, rain: 0, diff: 0.3, seed: 43, tasks: ['weld', 'bolt', 'repair', 'crane', 'drift', 'torque'], deck: 'mid',
    brief: ["Thirty-one. Inspector flagged a cracked clip angle out there. Swap it, then put a weld on the moment connection.", "It's hot and the steel's hotter. Gloves on."] },
  { name: 'Gusty Afternoon', floor: 39, time: 'afternoon', wind: 0.52, gusts: 0.6, rain: 0, diff: 0.45, seed: 59, tasks: ['bolt', 'crane', 'weld', 'drift', 'repair', 'bolt'], deck: 'mid',
    brief: ["Wind's gusting up to fifty on thirty-nine. When you hear it coming, get low on that beam and lean into it.", "If it hits sixty we shut down the crane, so work fast."] },
  { name: 'Wet Steel', floor: 47, time: 'rain', wind: 0.5, gusts: 0.45, rain: 1, diff: 0.55, seed: 71, tasks: ['torque', 'repair', 'crane', 'bolt', 'weld', 'drift', 'torque'], deck: 'narrow',
    brief: ["Rain on forty-seven. Wet primer's like ice under your boots.", "Slow and steady on the beams. Fast on the tools. Somebody's got to finish this floor today."] },
  { name: 'Golden Hour', floor: 55, time: 'golden', wind: 0.62, gusts: 0.55, rain: 0, diff: 0.7, seed: 83, tasks: ['drift', 'crane', 'bolt', 'weld', 'repair', 'crane', 'torque'], deck: 'narrow',
    brief: ["Fifty-five, and the sun's going down. Two beams to land before the crane operator clocks out.", "Pretty view up there. Don't let it kill you."] },
  { name: 'Night Shift', floor: 63, time: 'night', wind: 0.58, gusts: 0.5, rain: 0, diff: 0.82, seed: 97, tasks: ['bolt', 'repair', 'weld', 'crane', 'drift', 'torque', 'bolt'], deck: 'narrow',
    brief: ["Night pour schedule. You're on sixty-three with a headlamp and a lot of nothing under you.", "Watch your footing. Watch the edges. Call it when you're done."] },
  { name: 'Topping Out', floor: 71, time: 'dawn', wind: 0.7, gusts: 0.7, rain: 0, diff: 1.0, seed: 113, tasks: ['torque', 'drift', 'weld', 'repair', 'bolt', 'crane', 'top'], deck: 'narrow',
    brief: ["Seventy-one. Top of the building. Everybody signed the last beam. It's going up with the flag and the tree on it.", "Finish the floor, land that beam, and we're done. Make it count."] },
];
export const shiftHeight = f => f * FLOOR_H;

export const TASK_INFO = {
  bolt: { name: 'Bolt up connection', verb: 'Bolt up', tool: 'Impact wrench', icon: '🔩' },
  torque: { name: 'Torque check', verb: 'Torque', tool: 'Torque wrench', icon: '🔧' },
  weld: { name: 'Weld moment connection', verb: 'Weld', tool: 'Stick welder', icon: '⚡' },
  drift: { name: 'Drive drift pins', verb: 'Drive pins', tool: 'Sledge + spud', icon: '🔨' },
  repair: { name: 'Replace cracked clip angle', verb: 'Repair', tool: 'Spud wrench', icon: '🛠' },
  crane: { name: 'Land beam from crane', verb: 'Land beam', tool: 'Tag line', icon: '🏗' },
  top: { name: 'Land the topping-out beam', verb: 'Top out', tool: 'Tag line', icon: '🚩' },
};

// difficulty-scaled parameters for each minigame (d is 0..1+, overtime goes past 1)
export function taskParams(type, d, r) {
  const L = (a, b) => a + (b - a) * Math.min(1.25, d);
  switch (type) {
    case 'bolt': return { n: Math.round(L(4, 8)), arc: L(56, 24), speed: L(0.75, 1.55), pen: 2.5 };
    case 'torque': return { n: Math.round(L(2, 4)), target: 300 + Math.floor(r() * 4) * 25, band: L(0.11, 0.045), rate: L(1.0, 1.7), pen: 3 };
    case 'weld': return { speed: L(0.085, 0.14), radius: L(46, 26), need: L(0.66, 0.84), pen: 5 };
    case 'drift': return { n: Math.round(L(3, 5)), window: L(0.2, 0.085), freq: L(0.75, 1.35), pen: 2 };
    case 'repair': return { n: Math.round(L(5, 9)), per: L(1.6, 0.85), pen: 3 };
    case 'crane': case 'top': return { tol: L(0.34, 0.16), amp: L(0.9, 1.7), period: L(3.2, 2.3), pen: 4 };
  }
}
// how long a decent ironworker takes (seconds) — used to set the shift clock
const TASK_TIME = { bolt: p => p.n * 1.9 + 2, torque: p => p.n * 3.2 + 2, weld: () => 12, drift: p => p.n * 2.2 + 2, repair: p => p.n * 1.2 + 3, crane: p => 6 + p.period, top: p => 6 + p.period };

// Builds one shift's layout: which bays are decked, which beams are still missing (the crane brings them),
// and where each job is. Jobs are placed so you have to walk the iron to reach them.
export function buildShift(def, overtimeLevel = 0) {
  const r = rng(def.seed + overtimeLevel * 1013);
  const d = def.diff;
  // decking: the west bays by the hoist landing (plus more on easy shifts)
  const deck = new Set();
  for (let j = 0; j < NZ; j++) deck.add('0:' + j);
  if (def.deck === 'wide') deck.add('1:0');
  if (def.deck === 'narrow') deck.delete('0:0');
  const edges = new Map();  // id -> 'up' | 'missing' | 'core'
  for (const e of allEdges()) edges.set(e, isCoreEdge(e) ? 'core' : 'up');
  // candidate beams for the crane: open beams not touching the deck, not on the core
  const cands = allEdges().filter(e => edges.get(e) === 'up' && !edgeCells(e).some(([i, j]) => deck.has(i + ':' + j)));
  const tasks = [];
  let at = { i: 0, j: 1 };  // the hoist landing is beside node (0,1)
  const used = new Set();
  const nodeKey = (i, j) => i + ':' + j;
  const craneCount = def.tasks.filter(t => t === 'crane' || t === 'top').length;
  const missing = [];
  // pick missing beams spread out
  const shuffled = cands.slice().sort(() => r() - 0.5);
  for (const e of shuffled) {
    if (missing.length >= craneCount) break;
    const [[a, b], [c, dd]] = edgeNodes(e);
    if (missing.some(m => { const [[p, q], [s, t]] = edgeNodes(m); return (p === a && q === b) || (s === c && t === dd) || (p === c && q === dd) || (s === a && t === b); })) continue;
    missing.push(e);
  }
  for (const m of missing) edges.set(m, 'missing');
  let mi = 0;
  for (const type of def.tasks) {
    if (type === 'crane' || type === 'top') {
      const e = missing[mi++];
      const [[i0, j0], [i1, j1]] = edgeNodes(e);
      // you guide it from whichever end is closer to where you are
      const d0 = Math.hypot(i0 - at.i, j0 - at.j), d1 = Math.hypot(i1 - at.i, j1 - at.j);
      const [si, sj, fi, fj] = d0 <= d1 ? [i0, j0, i1, j1] : [i1, j1, i0, j0];
      tasks.push({ type, edge: e, node: { i: si, j: sj }, far: { i: fi, j: fj } });
      at = { i: si, j: sj };
      continue;
    }
    // after a crane landing, the next job is usually at the far end of the new beam (so you walk it)
    const prev = tasks[tasks.length - 1];
    let pick = null;
    if (prev && (prev.type === 'crane') && !used.has(nodeKey(prev.far.i, prev.far.j))) pick = prev.far;
    if (!pick) {
      let best = null, bestScore = -1e9;
      for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
        if (used.has(nodeKey(i, j))) continue;
        if (i === 0) continue;  // not on the landing side
        const dist = Math.abs(i - at.i) + Math.abs(j - at.j);
        const score = -Math.abs(dist - 2.2) * 2 + r() * 2.5 + (i >= 2 ? 0.6 : 0);
        if (score > bestScore) { bestScore = score; best = { i, j }; }
      }
      pick = best;
    }
    used.add(nodeKey(pick.i, pick.j));
    tasks.push({ type, node: pick });
    at = pick;
  }
  for (const t of tasks) t.p = taskParams(t.type, d + overtimeLevel * 0.06, r);
  // the clock: walking distance at a careful beam pace + clip-ins + how long each job takes a pro
  let walk = 0, prevN = { i: 0, j: 1 }, clips = 0;
  const g = { deck, edges };
  for (const t of tasks) {
    const pl = pathLen(g, prevN, t.node);
    walk += pl.len; clips += pl.nodes;
    prevN = t.node;
    if (t.type === 'crane') { edges.set(t.edge, 'up'); }  // later jobs may route over landed beams
  }
  for (const m of missing) edges.set(m, 'missing');
  const work = tasks.reduce((s, t) => s + TASK_TIME[t.type](t.p), 0);
  const slack = 1.6 - 0.42 * Math.min(1.2, d + overtimeLevel * 0.06);
  const limit = Math.round((walk / 1.15 + clips * 1.2 + work) * slack / 5) * 5 + 10;
  return { def, deck, edges, tasks, limit, missing, overtime: overtimeLevel };
}

// shortest walk on the iron between two nodes (Dijkstra over beams and decked bays); length in metres + nodes passed
export function pathLen(g, from, to) {
  const key = (i, j) => i * 10 + j, dist = new Map(), prev = new Map(), q = [[0, from.i, from.j, 0]];
  dist.set(key(from.i, from.j), 0);
  while (q.length) {
    q.sort((a, b) => a[0] - b[0]);
    const [d, i, j, h] = q.shift();
    if (i === to.i && j === to.j) {
      const path = [{ i, j }]; let k = key(i, j);
      while (prev.has(k)) { k = prev.get(k); path.unshift({ i: Math.floor(k / 10), j: k % 10 }); }
      return { len: d, nodes: h, path };
    }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni > NX || nj > NZ) continue;
      const id = di ? `x:${Math.min(i, ni)}:${j}` : `z:${i}:${Math.min(j, nj)}`;
      const st = g.edges.get(id);
      const decked = edgeCells(id).some(([a, b]) => g.deck.has(a + ':' + b));
      if (st !== 'up' && !decked) continue;
      if (st === 'core' && !decked) continue;
      const nd = d + BAY;
      if (nd < (dist.get(key(ni, nj)) ?? 1e9)) { dist.set(key(ni, nj), nd); prev.set(key(ni, nj), key(i, j)); q.push([nd, ni, nj, h + (decked ? 0 : 1)]); }
    }
  }
  return { len: 40, nodes: 4, path: [from, to] };
}

export const OVERTIME_TIMES = ['morning', 'noon', 'afternoon', 'rain', 'golden', 'night', 'dawn', 'late-morning'];
export function overtimeShift(level) {
  const r = rng(9000 + level * 77);
  const pool = ['bolt', 'torque', 'weld', 'drift', 'repair', 'crane'];
  const n = 6 + Math.min(4, Math.floor(level / 2));
  const tasks = [];
  let cranes = 0;
  for (let k = 0; k < n; k++) { let t = pool[Math.floor(r() * pool.length)]; if (t === 'crane' && (cranes >= 2 || tasks[tasks.length - 1] === 'crane')) t = 'bolt'; if (t === 'crane') cranes++; tasks.push(t); }
  const time = OVERTIME_TIMES[Math.floor(r() * OVERTIME_TIMES.length)];
  return { name: 'Overtime ' + level, floor: 72 + level * 3, time, wind: Math.min(0.95, 0.6 + level * 0.03), gusts: Math.min(0.95, 0.55 + level * 0.04), rain: time === 'rain' ? 1 : 0, diff: 1, seed: 5000 + level * 31, tasks, deck: 'narrow', overtime: level,
    brief: ["Overtime on " + (72 + level * 3) + ". The client wants it yesterday.", "Same rules. Less time."] };
}
