// Builds a track piece by piece the way a player would: each new piece snaps onto the last open exit.
import { compile, snap, gridX, gridZ } from './geom.js';
export function chain(pieces, type, o = {}) {
  const L = compile(pieces);
  const last = L.insts[o.from ?? L.insts.length - 1];
  const outs = last.ports.filter(p => p.open && p.kind === 'out');
  const q = outs[o.port ?? 0];
  if (!q) throw new Error('no open exit on piece ' + (o.from ?? L.insts.length - 1));
  const gx = gridX(q.x + q.dx * 3), gz = gridZ(q.z + q.dz * 3);
  const s = snap(L.insts, type, gx, gz, o.m || 0);
  if (!s) throw new Error('cannot snap ' + type);
  const p = { type, gx: s.gx, gz: s.gz, h: s.h, r: s.r, m: s.m };
  if (o.s != null) p.s = o.s;
  pieces.push(p);
  return pieces;
}
// a whole run: steps = ['straight', ['curve', {m:1}], …]
export function run(start, steps) {
  const pieces = [{ type: 'start', r: 0, m: 0, ...start }];
  for (const st of steps) { const [t, o] = Array.isArray(st) ? st : [st, {}]; chain(pieces, t, o); }
  return pieces;
}
