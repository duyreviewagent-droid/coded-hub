// Marble Run Simulator — example runs, built piece by piece with the same snapping a player uses.
// test/run.mjs <id> simulates each one headless to prove the marbles really make it.
import { compile, snap, gridX, gridZ } from './geom.js';

// Turn side for pieces that can be mirrored: R = clockwise seen from above (towards +z when heading +x).
const MIRRORABLE = { curve: 1, uturn: 1, helix: 1, funnel: 1, merge: 1 };
function add(p, type, o = {}) {
  const L = compile(p), last = L.insts[o.from ?? L.insts.length - 1];
  const q = last.ports.filter(x => x.open && x.kind === 'out')[o.port ?? 0];
  if (!q) throw new Error(`no open exit for ${type} after piece ${o.from ?? L.insts.length - 1}`);
  const gx = gridX(q.x + q.dx * 3), gz = gridZ(q.z + q.dz * 3);
  const m = MIRRORABLE[type] ? (o.turn === 'L' ? 1 : 0) : 0;
  const s = snap(L.insts, type, gx, gz, m);
  if (!s) throw new Error('cannot place ' + type);
  const piece = { type, gx: s.gx, gz: s.gz, h: s.h, r: s.r, m: s.m };
  if (o.s != null) piece.s = o.s;
  p.push(piece);
  return p;
}
function line(p, steps) { for (const st of steps) { const [t, o] = Array.isArray(st) ? st : [st, {}]; add(p, t, o); } return p; }
// put a start gate so it feeds the open entry on the given cell
function feed(p, gx, gz) { const s = snap(compile(p).insts, 'start', gx, gz, 0); if (!s) throw new Error('cannot feed ' + gx + ',' + gz); p.push({ type: 'start', gx, gz, h: s.h, r: s.r, m: 0 }); return p; }

function firstRun() {
  const p = [{ type: 'start', gx: 4, gz: 5, h: 44, r: 0, m: 0 }];
  line(p, ['straight', 'straight', ['curve', { turn: 'R' }], 'straight', ['curve', { turn: 'L' }], 'xylo', 'straight', ['funnel', { turn: 'R' }], 'straight', 'switch']);
  const sw = p.length - 1;
  line(p, ['straight', 'finish']);
  add(p, 'straight', { from: sw, port: 0 }); line(p, ['finish']);
  return p;
}

function spiralTower() {
  const p = [{ type: 'start', gx: 2, gz: 8, h: 112, r: 0, m: 0 }];
  line(p, ['straight', ['helix', { turn: 'R', s: 3 }], 'straight', 'straight', ['helix', { turn: 'L', s: 3 }], 'straight', ['drop', { s: 30 }], 'straight', 'xylo', 'straight', 'finish']);
  return p;
}

const FEEDS = [[16, 8], [16, 6]];
function bigMachine() {
  // A circuit that never ends: the screw lift carries every marble back up to the top of the ramp.
  // The lift's height is worked out so the last curve lands exactly on its entry.
  const steps = [
    ['straight', { s: 2 }], ['straight', { s: 4 }], ['straight', { s: 6 }], ['straight', { s: 8 }], ['straight', { s: 8 }], ['straight', { s: 6 }], ['straight', { s: 4 }], ['straight', { s: 2 }],
    'loop', 'straight', ['funnel', { turn: 'R' }], ['curve', { turn: 'R' }],
    'xylo', 'straight', ['curve', { turn: 'R' }], 'straight', 'merge', 'straight',
    ['helix', { turn: 'R', s: 2 }], 'straight', 'straight', 'straight', 'straight', 'straight', 'straight', 'straight', 'straight', 'straight', 'straight', ['curve', { turn: 'R' }],
    'straight', 'straight', 'straight', ['curve', { turn: 'R' }],
  ];
  const lift = { type: 'lift', gx: 3, gz: 3, h: 6, r: 0, m: 0 };
  let s = 99, p;
  for (let k = 0; k < 3; k++) {
    p = [{ ...lift, s }]; line(p, steps);
    const end = compile(p).insts.at(-1).ports.find(q => q.kind === 'out').h;
    if (end === lift.h) break;
    s -= end - lift.h;
  }
  for (const c of FEEDS) { try { feed(p, c[0], c[1]); break; } catch { } }
  return p;
}

function jumpShow() {
  const p = [{ type: 'start', gx: 2, gz: 4, h: 100, r: 0, m: 0 }];
  line(p, ['straight', ['straight', { s: 2 }], ['straight', { s: 4 }], ['straight', { s: 6 }], ['straight', { s: 8 }], ['straight', { s: 8 }], ['straight', { s: 6 }], ['straight', { s: 2 }], 'jump']);
  // the catcher waits where the marbles come down (measured with test/jumpland.mjs)
  const k = p[p.length - 1];
  p.push({ type: 'funnel', gx: k.gx + JUMP.dx, gz: k.gz - 1, h: k.h - JUMP.dh, r: 0, m: 0 });
  line(p, ['straight', ['curve', { turn: 'R' }], 'straight', ['uturn', { turn: 'R' }], 'xylo', 'finish']);
  return p;
}
export const JUMP = { dx: 3, dh: 8 };

const safe = (fn, name) => { try { return fn(); } catch (e) { console.warn('demo', name, e.message); return []; } };
export const DEMOS = [
  { id: 'first', name: 'First Run', blurb: 'Curves, a xylophone and a vortex funnel', pieces: safe(firstRun, 'first') },
  { id: 'spiral', name: 'Spiral Tower', blurb: 'Two tall corkscrews and a drop tower', pieces: safe(spiralTower, 'spiral') },
  { id: 'jump', name: 'Leap of Faith', blurb: 'A kicker throws marbles into a funnel', pieces: safe(jumpShow, 'jump') },
  { id: 'machine', name: 'The Machine', blurb: 'Loop-the-loop, switch and a screw lift', pieces: safe(bigMachine, 'machine') },
];
