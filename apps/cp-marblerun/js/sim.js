// Marble Run Simulator — the physics test (Rapier). No three.js here: the page draws what this simulates and
// test/run.mjs runs the very same code in node to check that the demo runs really work.
import { FUNNEL, MR, STEP, add, sub, mul, norm, len, dot, cross, lerp, dist } from './geom.js';

export const G = 981, DT = 1 / (+(globalThis.process?.env?.HZ) || 720);   // cm/s²; 720 Hz keeps fast marbles smooth over rail joints
export const KINDS = {
  glass: { density: 2.5, friction: 0.5, rest: 0.45 },
  steel: { density: 7.8, friction: 0.42, rest: 0.5 },
};
const MATS = {
  wood: { f: 0.62, e: 0.32 }, acrylic: { f: 0.32, e: 0.5 }, metal: { f: 0.3, e: 0.55 },
  table: { f: 0.6, e: 0.3 }, floor: { f: 0.65, e: 0.25 }, gate: { f: 0.3, e: 0.35 },
};

function quatY(d) {                              // rotation taking +Y onto unit vector d
  const ax = [d[2], 0, -d[0]], s = Math.hypot(ax[0], ax[2]);
  if (s < 1e-6) return d[1] > 0 ? { x: 0, y: 0, z: 0, w: 1 } : { x: 1, y: 0, z: 0, w: 0 };
  const a = Math.acos(Math.max(-1, Math.min(1, d[1]))), k = Math.sin(a / 2) / s;
  return { x: ax[0] * k, y: 0, z: ax[2] * k, w: Math.cos(a / 2) };
}
const yawQ = a => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
// world → piece-local (undo translate, rotate, mirror)
export function toLocal(X, p) {
  let x = p[0] - X.ox, z = p[2] - X.oz;
  for (let i = 0; i < X.r; i++) [x, z] = [z, -x];
  return [x, p[1] - X.oy, z * X.m];
}

export class Sim {
  // layout = compile(pieces) from geom.js; opts.count = marbles per start gate, opts.kind(i) → 'glass' | 'steel'
  constructor(R, layout, opts = {}) {
    this.R = R; this.layout = layout;
    this.count = opts.count ?? 5; this.kindOf = opts.kind || (() => 'glass');
    this.interval = opts.interval ?? 0.9;
    const w = this.world = new R.World({ x: 0, y: -G, z: 0 });
    w.timestep = DT;
    w.integrationParameters.numSolverIterations = +(globalThis.process?.env?.IT) || 4;
    const E = globalThis.process?.env || {};
    w.integrationParameters.lengthUnit = +(E.LU) || 1;
    if (E.NPD) w.integrationParameters.normalizedPredictionDistance = +E.NPD;
    if (E.NALE) w.integrationParameters.normalizedAllowedLinearError = +E.NALE;
    if (E.ERP) w.integrationParameters.contact_erp = +E.ERP;
    // stiff contacts: a soft contact lets the marble sink a fraction of a mm and catch the next rail's rounded end
    w.integrationParameters.contact_natural_frequency = +(E.NF) || 360;
    if (E.REST) for (const k in MATS) MATS[k].e = +E.REST;
    this.meta = new Map();                       // collider handle → { mat, bar, inst }
    this.marbles = []; this.events = []; this.t = 0; this.nextId = 1;

    this.stats = { released: 0, finished: 0, lost: 0, stuck: 0, total: 0 };
    const fixed = this.fixed = w.createRigidBody(R.RigidBodyDesc.fixed());
    const col = (desc, mat, extra = {}) => {
      const m = MATS[mat] || MATS.wood;
      const c = w.createCollider(desc.setFriction(m.f).setRestitution(m.e));
      this.meta.set(c.handle, { mat, ...extra });
      return c;
    };
    // the table and the floor (the table is 76 cm up, like a real one)
    col(R.ColliderDesc.cuboid(78, 1.5, 54).setTranslation(0, -1.5, 0), 'table');
    col(R.ColliderDesc.cuboid(400, 1, 400).setTranslation(0, -77, 0), 'floor');
    for (const [x, z, hx, hz] of [[0, -260, 300, 2], [0, 260, 300, 2], [-260, 0, 2, 300], [260, 0, 2, 300]]) col(R.ColliderDesc.cuboid(hx, 120, hz).setTranslation(x, -40, z), 'floor');
    // every ordinary groove in the layout, welded into ONE triangle mesh: the marble crosses piece joins seamlessly
    {
      const verts = [], idx = [], map = new Map(), triMat = [];
      const vid = q => { const k = Math.round(q[0] * 2000) + ',' + Math.round(q[1] * 2000) + ',' + Math.round(q[2] * 2000); let i = map.get(k); if (i === undefined) { i = verts.length / 3; map.set(k, i); verts.push(q[0], q[1], q[2]); } return i; };
      layout.insts.forEach((it, ii) => { for (let i = 0; i < it.tris.length; i += 3) { idx.push(vid(it.tris[i]), vid(it.tris[i + 1]), vid(it.tris[i + 2])); triMat.push(ii); } });
      if (idx.length) {
        // the groove itself is lively but not bouncy: wood soaks up the tiny knocks of a marble rolling over its
        // facets at speed, so rolling stays smooth (a dropped marble still bounces off the table and the posts)
        const c = col(R.ColliderDesc.trimesh(new Float32Array(verts), new Uint32Array(idx), 152), 'wood', { groove: true });
        c.setRestitution(0.12); c.setRestitutionCombineRule(R.CoefficientCombineRule.Min);
        this.grooveHandle = c.handle; this.triInst = triMat;
      }
    }
    // every piece: rails, bowls, posts
    layout.insts.forEach((it, ii) => {
      for (const r of it.rails) {
        const d = sub(r.b, r.a), L = len(d);
        if (L < 1e-4) continue;
        const mid = lerp(r.a, r.b, 0.5);
        const desc = R.ColliderDesc.capsule(L / 2, r.r).setTranslation(mid[0], mid[1], mid[2]).setRotation(quatY(mul(d, 1 / L)));
        col(desc, r.mat, r.bar != null ? { bar: r.bar, inst: ii, rail: r } : { inst: ii, rail: r });
      }
      for (const m of it.loc.meshes || []) {
        const v = new Float32Array(m.v.length);
        for (let i = 0; i < m.v.length; i += 3) { const q = it.X.pt([m.v[i], m.v[i + 1], m.v[i + 2]]); v[i] = q[0]; v[i + 1] = q[1]; v[i + 2] = q[2]; }
        const idx = new Uint32Array(m.idx);
        if (it.X.m < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
        col(R.ColliderDesc.trimesh(v, idx, 152 | 32 | 64), m.mat, { inst: ii });
      }
      for (const e of it.loc.extras || []) if (e.type === 'plank') {
        const a = it.X.pt([e.x0, e.y0, e.z0]), b = it.X.pt([e.x1, e.top, e.z1]);
        col(R.ColliderDesc.cuboid(Math.abs(b[0] - a[0]) / 2, (b[1] - a[1]) / 2, Math.abs(b[2] - a[2]) / 2).setTranslation((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), 'wood');
      } else if (e.type === 'board') {
        const a = it.X.pt([e.x0, 0, e.z0]), b = it.X.pt([e.x1, 0, e.z1]), top = e.top + it.X.oy;
        col(R.ColliderDesc.cuboid(Math.abs(b[0] - a[0]) / 2, top / 2, Math.abs(b[2] - a[2]) / 2).setTranslation((a[0] + b[0]) / 2, top / 2, (a[2] + b[2]) / 2), 'wood');
      }
    });
    for (const p of layout.posts) { const h = (p.y1 - p.y0) / 2; if (h > 0.05) col(R.ColliderDesc.cylinder(h, p.r).setTranslation(p.x, p.y0 + h, p.z), 'wood'); }
    for (const k of layout.blocks || []) { const h = (k.y1 - k.y0) / 2; if (h > 0.05) col(R.ColliderDesc.cuboid(1.1, h, 1.5).setTranslation(k.x, k.y0 + h, k.z).setRotation(yawQ(k.yaw)), 'wood'); }
    // behaviours
    this.starts = []; this.switches = []; this.lifts = []; this.finishes = []; this.xylos = [];
    layout.insts.forEach((it, ii) => {
      const b = it.loc.beh, X = it.X;
      if (!b) return;
      if (b.type === 'start') { this.starts.push({ ii, X, pos: X.pt(b.spawn), dir: X.dir(b.dir), left: this.count, timer: 0.15 + this.starts.length * 0.23 }); this.stats.total += this.count; }
      if (b.type === 'switch') {
        const piv = X.pt(b.pivot);
        const body = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(piv[0], piv[1], piv[2]));
        const c = w.createCollider(R.ColliderDesc.cuboid(b.len / 2, 0.75, 0.1).setTranslation(b.len / 2 - 0.1, 0.9, 0).setFriction(MATS.gate.f).setRestitution(MATS.gate.e), body);
        this.meta.set(c.handle, { mat: 'gate', inst: ii });
        const sw = { ii, X, b, body, side: 1, ang: 0, target: 0, inside: new Set(), flips: 0 };
        sw.ang = sw.target = this.gateYaw(sw);
        body.setRotation(yawQ(sw.ang), true);
        this.switches.push(sw);
      }
      if (b.type === 'lift') this.lifts.push({ ii, X, b, cap: X.pt(b.capture), rel: X.pt(b.release), axis: X.pt([0, 0, 0]), dirOut: X.dir([1, 0, 0]), riders: [], last: -9, angle: 0 });
      if (b.type === 'finish') this.finishes.push({ ii, X, b, c: X.pt(b.center), n: 0 });
    });
    layout.insts.forEach((it, ii) => { if (it.loc.bars) this.xylos.push({ ii, X: it.X, xs: it.loc.bars.map(r => r.a[0]) }); });
    this.bowls = layout.insts.filter(it => it.p.type === 'funnel').map(it => ({ c: it.X.pt([3, FUNNEL.throatY, 3]) }));
    this.rand = 12345;
  }
  // the blade points back up the track from its hinge, lying against one wall: side +1 sends marbles to local +z
  gateYaw(sw) { return sw.X.angle + sw.X.m * (Math.PI - sw.side * sw.b.ang * Math.PI / 180); }

  spawn(st) {
    const R = this.R, kind = this.kindOf(this.stats.released), K = KINDS[kind] || KINDS.glass;
    const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(st.pos[0], st.pos[1], st.pos[2])
      .setLinvel(st.dir[0] * 9, 0, st.dir[2] * 9).setCcdEnabled(!!(globalThis.process?.env?.CCD)).setLinearDamping(0.015).setAngularDamping(0.28));
    const c = this.world.createCollider(R.ColliderDesc.ball(MR).setDensity(K.density).setFriction(K.friction).setRestitution(K.rest), body);
    const m = { id: this.nextId++, idx: this.stats.released, kind, body, c, state: 'roll', still: 0, pv: [st.dir[0] * 9, 0, st.dir[2] * 9], hit: 0, mat: null, speed: 0, lastBar: null, born: this.t };
    this.meta.set(c.handle, { mat: 'marble', marble: m });
    this.marbles.push(m); this.stats.released++;
    this.events.push({ type: 'release', pos: st.pos });
    return m;
  }

  // advance by dt seconds of game time
  step(dt) {
    const n = Math.min(30, Math.max(1, Math.round(dt / DT)));
    for (const m of this.marbles) { m.hit = 0; m.hitMat = null; }
    for (let i = 0; i < n; i++) this.substep();
    this.frameInfo();
  }

  substep() {
    const R = this.R, w = this.world;
    this.t += DT;
    // start gates
    for (const st of this.starts) {
      if (st.left <= 0) continue;
      st.timer -= DT;
      if (st.timer > 0) continue;
      if (this.marbles.some(m => m.state !== 'lift' && m.state !== 'gone' && dist(this.pos(m), st.pos) < 2.3)) { st.timer = 0.1; continue; }
      this.spawn(st); st.left--; st.timer = this.interval;
    }
    // switch gates swing (kinematic)
    for (const sw of this.switches) {
      const d = sw.target - sw.ang;
      if (Math.abs(d) > 1e-4) { sw.ang += Math.sign(d) * Math.min(Math.abs(d), 9 * DT); }
      sw.body.setNextKinematicRotation(yawQ(sw.ang));
    }
    // lifts carry their riders up the screw
    for (const L of this.lifts) {
      L.angle += DT * Math.PI * 2 * 1.25;
      for (const r of [...L.riders]) {
        r.t += DT;
        const m = r.m, top = L.rel[1], y0 = r.from[1];
        let p;
        if (r.t < 0.25) p = lerp(r.from, r.start, r.t / 0.25);
        else {
          const u = r.t - 0.25, ang = Math.PI + u * Math.PI * 2 * 1.25, y = y0 + (top - y0) * Math.min(1, (ang - Math.PI) / r.span);
          const lx = 1.3 * Math.cos(ang), lz = 1.3 * Math.sin(ang);
          const d = L.X.dir([lx, 0, lz]);
          p = [L.axis[0] + d[0], y, L.axis[2] + d[2]];
          if (ang - Math.PI >= r.span) {          // out at the top
            m.body.setBodyType(R.RigidBodyType.Dynamic, true);
            m.body.setTranslation({ x: L.rel[0], y: L.rel[1], z: L.rel[2] }, true);
            m.body.setLinvel({ x: L.dirOut[0] * 22, y: 0, z: L.dirOut[2] * 22 }, true);
            m.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            m.state = 'roll'; m.still = 0; m.pv = [L.dirOut[0] * 22, 0, L.dirOut[2] * 22];
            L.riders.splice(L.riders.indexOf(r), 1);
            this.events.push({ type: 'liftout', pos: L.rel });
            continue;
          }
        }
        m.body.setNextKinematicTranslation({ x: p[0], y: p[1], z: p[2] });
      }
      if (this.t - L.last > 1.5) for (const m of this.marbles) {
        if (m.state !== 'roll' && m.state !== 'stuck') continue;
        const p = this.pos(m);
        if (dist(p, L.cap) < 0.55) {
          m.state = 'lift'; L.last = this.t;
          m.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
          const start = add(L.axis, L.X.dir([-1.3, 0, 0])); start[1] = p[1];
          const rise = L.rel[1] - p[1], turns = Math.max(0, Math.round(rise / 3 - 0.5));
          L.riders.push({ m, t: 0, from: p, start, span: Math.PI + Math.PI * 2 * turns });
          this.events.push({ type: 'liftin', pos: p });
          break;
        }
      }
    }
    // (skip World.step's scene-query rebuild — it costs more than the physics with thousands of rails)
    w.physicsPipeline.step(w.gravity, w.integrationParameters, w.islands, w.broadPhase, w.narrowPhase, w.bodies, w.colliders, w.impulseJoints, w.multibodyJoints, w.ccdSolver);
    // impacts: a sudden change in velocity that gravity doesn't explain
    for (const m of this.marbles) {
      if (m.state === 'lift' || m.state === 'gone') continue;
      const v = m.body.linvel(), dv = Math.hypot(v.x - m.pv[0], v.y - m.pv[1] + G * DT, v.z - m.pv[2]);
      if (dv > 20 && dv > m.hit && !m.body.isSleeping()) { m.hit = dv; m.hitPos = this.pos(m); }
      m.pv = [v.x, v.y, v.z];
    }
  }

  pos(m) { const t = m.body.translation(); return [t.x, t.y, t.z]; }

  // once per frame: what each marble touches (for rolling sound), switch flips, finishes, losses
  frameInfo() {
    const w = this.world, frameDt = 1 / 60;
    // xylophone: a note each time a marble rolls over a bar
    for (const m of this.marbles) {
      m.onBar = false;
      if (m.state !== 'roll' || !this.xylos.length) continue;
      const p = this.pos(m);
      m.xq = m.xq || {};
      for (const x of this.xylos) {
        const q = toLocal(x.X, p), floor = -0.25 * (q[0] + 3);
        if (Math.abs(q[2]) > 1.3 || q[0] < -2.4 || q[0] > 8.8 || q[1] < floor - 0.3 || q[1] > floor + 1.9) { delete m.xq[x.ii]; continue; }
        const prev = m.xq[x.ii];
        if (prev != null) x.xs.forEach((bx, k) => { if ((prev < bx && q[0] >= bx) || (prev > bx && q[0] <= bx)) { this.events.push({ type: 'note', k, pos: p, v: m.speed }); m.onBar = true; } });
        m.xq[x.ii] = q[0];
      }
    }
    for (const m of this.marbles) {
      if (m.state === 'gone') continue;
      const p = this.pos(m), v = m.body.linvel();
      m.speed = Math.hypot(v.x, v.y, v.z);
      m.mat = null; m.other = null;
      if (m.state === 'lift') { m.mat = 'lift'; continue; }
      w.contactPairsWith(m.c, o => {
        let touching = false;
        w.contactPair(m.c, o, man => { if (man.numContacts() > 0) touching = true; });
        if (!touching) return;
        const meta = this.meta.get(o.handle);
        if (!meta) return;
        if (meta.mat === 'marble') { m.other = meta.marble; if (!m.mat) m.mat = 'marble'; return; }
        if (!m.mat || m.mat === 'marble') m.mat = meta.mat;
      });
      if (m.hit > 0) {
        let mat = m.mat || 'wood';
        if (m.other) mat = 'marble';
        if (!m.onBar) this.events.push({ type: 'hit', pos: m.hitPos || p, s: m.hit, mat, kind: m.kind });
      }
      // finished?
      if (m.state === 'roll') for (const f of this.finishes) {
        if (Math.hypot(p[0] - f.c[0], p[2] - f.c[2]) < f.b.r && p[1] < f.c[1] + 5.5 && p[1] > f.c[1] - 0.5) {
          m.state = 'done'; f.n++; this.stats.finished++;
          this.events.push({ type: 'finish', pos: p, n: f.n, total: this.stats.finished });
        }
      }
      if (m.state === 'roll') {
        if (p[1] < MR + 0.35) { m.state = 'lost'; this.stats.lost++; this.events.push({ type: 'lost', pos: p }); }
        else if (m.speed < 0.8) { m.still += frameDt; if (m.still > 3.5) { m.state = 'stuck'; this.stats.stuck++; this.events.push({ type: 'stuck', pos: p }); } }
        else m.still = 0;
      }
      if (m.state === 'stuck' && m.speed > 3) { m.state = 'roll'; m.still = 0; this.stats.stuck--; }
      if (m.state === 'lost' && p[1] < -60 && m.speed < 1) { m.gone = (m.gone || 0) + frameDt; if (m.gone > 2.5) this.remove(m); }
    }
    // A heap of marbles arched over a funnel's throat gets shaken loose, the way the run's own vibration does it:
    // the lowest stalled marble is nudged into the hole and the rest follow.
    for (const bw of this.bowls) {
      const stalled = [];
      for (const m of this.marbles) {
        if ((m.state !== 'roll' && m.state !== 'stuck') || m.speed > 2.5) continue;
        const p = this.pos(m), dx = p[0] - bw.c[0], dz = p[2] - bw.c[2];
        if (Math.hypot(dx, dz) > 5.6 || p[1] < bw.c[1] - 0.5 || p[1] > bw.c[1] + 4.2) continue;
        stalled.push({ m, p, dx, dz });
      }
      bw.jam = stalled.length ? (bw.jam || 0) + frameDt : 0;
      if (bw.jam > 0.7) {
        stalled.sort((a, b) => a.p[1] - b.p[1]);
        const rnd = () => ((this.rand = (this.rand * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
        stalled.forEach((s, i) => {
          const r = Math.hypot(s.dx, s.dz) || 1;
          if (i === 0) s.m.body.setLinvel({ x: -s.dx / r * 10, y: -6, z: -s.dz / r * 10 }, true);       // into the hole
          else s.m.body.setLinvel({ x: s.dx / r * 9 + rnd() * 6, y: 14, z: s.dz / r * 9 + rnd() * 6 }, true);   // the arch lifts off
          s.m.still = 0;
        });
        bw.jam = 0;
      }
    }
    // switches flip once a marble has cleared the gate
    for (const sw of this.switches) {
      for (const m of this.marbles) {
        if (m.state !== 'roll') continue;
        const q = toLocal(sw.X, this.pos(m));
        const inZone = q[0] > -3.2 && q[0] < 0.5 && Math.abs(q[2]) < 1.8 && q[1] > -2 && q[1] < 3;
        if (inZone) sw.inside.add(m.id);
        else if (sw.inside.has(m.id)) {
          sw.inside.delete(m.id);
          if (q[0] >= 0.5 || Math.abs(q[2]) >= 1.8) { sw.side = -sw.side; sw.target = this.gateYaw(sw); sw.flips++; this.events.push({ type: 'switch', pos: this.pos(m) }); }
        }
      }
    }
  }

  remove(m) {
    m.state = 'gone';
    this.meta.delete(m.c.handle);
    this.world.removeRigidBody(m.body);
  }

  get done() {
    if (this.starts.some(s => s.left > 0)) return false;
    if (this.t > 600) return true;
    return this.marbles.every(m => m.state !== 'roll' && m.state !== 'lift');
  }

  free() { try { this.world.free(); } catch { } }
}
