// bots.js — CPU players. A 1 m navigation grid + A* for getting around (mazes, walls, buildings), and a brain that
// loots chests, grabs treasure, fights, heals, defends its core and attacks enemy cores. Five difficulty levels.
import * as THREE from 'three';
import { HALF } from './world.js';
import { raySphere } from './combat.js';

export const DIFFS = {
  easy:       { name: 'Easy',       react: .95, err: .17,  turn: 3,  see: 38,  loot: 2, strafe: .25, dodge: 0,   jump: .1, lead: 0,  spread: 1.5, hesitate: .45, heal: .4, smart: 0 },
  medium:     { name: 'Medium',     react: .6,  err: .095, turn: 5,  see: 55,  loot: 4, strafe: .5,  dodge: .2,  jump: .3, lead: .3, spread: 1.2, hesitate: .2,  heal: .7, smart: .3 },
  hard:       { name: 'Hard',       react: .34, err: .052, turn: 8,  see: 75,  loot: 5, strafe: .8,  dodge: .5,  jump: .5, lead: .7, spread: 1,   hesitate: .08, heal: .9, smart: .6 },
  master:     { name: 'Master',     react: .2,  err: .03,  turn: 12, see: 95,  loot: 6, strafe: 1,   dodge: .8,  jump: .7, lead: .9, spread: .85, hesitate: .03, heal: 1,  smart: .85 },
  impossible: { name: 'Impossible', react: .12, err: .018, turn: 17, see: 130, loot: 7, strafe: 1,   dodge: 1,   jump: .8, lead: 1,  spread: .7,  hesitate: 0,   heal: 1,  smart: 1, hp: 120, speed: 1.08 },
};

// ---------------------------------------------------------------- navigation
const N = Math.ceil(HALF * 2), O = HALF;
export class Nav {
  constructor(world) {
    this.w = world; this.block = new Uint8Array(N * N); this.h = new Float32Array(N * N);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) this._cell(i, j);
    this.g = new Float32Array(N * N); this.from = new Int32Array(N * N); this.stamp = new Uint32Array(N * N); this.closed = new Uint32Array(N * N); this.run = 0;
  }
  _cell(i, j) {
    const x = i - O + .5, z = j - O + .5, k = i * N + j;
    const gy = this.w.ground(x, z); let hi = gy, bad = false;
    this.w.queryBoxes(x - .42, z - .42, x + .42, z + .42, b => {
      if (b.kind === 'pass') return;
      if (b.max.y <= gy + .6) { hi = Math.max(hi, b.max.y); return; }
      if (b.min.y < gy + 1.9) bad = true;
    });
    if (Math.abs(x) > HALF - 3 || Math.abs(z) > HALF - 3) bad = true;
    // steep ground
    if (!bad && Math.abs(this.w.ground(x + .5, z) - this.w.ground(x - .5, z)) > .9) bad = true;
    if (!bad && Math.abs(this.w.ground(x, z + .5) - this.w.ground(x, z - .5)) > .9) bad = true;
    this.block[k] = bad ? 1 : 0; this.h[k] = hi;
  }
  refresh(x, z, r = 2) { for (let i = Math.floor(x - r + O); i <= Math.floor(x + r + O); i++) for (let j = Math.floor(z - r + O); j <= Math.floor(z + r + O); j++) if (i >= 0 && j >= 0 && i < N && j < N) this._cell(i, j); }
  idx(x, z) { const i = Math.floor(x + O), j = Math.floor(z + O); if (i < 0 || j < 0 || i >= N || j >= N) return -1; return i * N + j; }
  free(x, z) { const k = this.idx(x, z); return k >= 0 && !this.block[k]; }
  nearestFree(x, z) {
    if (this.free(x, z)) return [x, z];
    for (let r = 1; r < 8; r++) for (let a = 0; a < 16; a++) { const px = x + Math.cos(a / 16 * 6.28) * r, pz = z + Math.sin(a / 16 * 6.28) * r; if (this.free(px, pz)) return [px, pz]; }
    return [x, z];
  }
  line(ax, az, bx, bz) {   // is the straight walk clear?
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / .45);
    for (let i = 1; i <= n; i++) { const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (!this.free(x, z) || !this.free(x + .3, z) || !this.free(x - .3, z) || !this.free(x, z + .3) || !this.free(x, z - .3)) return false; }
    return true;
  }
  path(ax, az, bx, bz, maxIter = 9000) {
    [bx, bz] = this.nearestFree(bx, bz); [ax, az] = this.nearestFree(ax, az);
    if (this.line(ax, az, bx, bz)) return [[bx, bz]];
    const s = this.idx(ax, az), t = this.idx(bx, bz); if (s < 0 || t < 0) return null;
    const run = ++this.run; const heap = new Heap();
    const ti = (t / N) | 0, tj = t % N;
    const hfn = k => { const di = Math.abs(((k / N) | 0) - ti), dj = Math.abs(k % N - tj); return Math.max(di, dj) + .41 * Math.min(di, dj); };
    this.g[s] = 0; this.stamp[s] = run; this.from[s] = -1; heap.push(s, hfn(s));
    let found = false, it = 0, best = s, bestH = hfn(s);
    while (heap.size && it++ < maxIter) {
      const k = heap.pop();
      if (this.closed[k] === run) continue; this.closed[k] = run;
      if (k === t) { found = true; break; }
      const hk = hfn(k); if (hk < bestH) { bestH = hk; best = k; }
      const i = (k / N) | 0, j = k % N;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
        const nk = ni * N + nj; if (this.block[nk] || this.closed[nk] === run) continue;
        if (di && dj && (this.block[i * N + nj] || this.block[ni * N + j])) continue;   // no corner cutting
        const dh = Math.abs(this.h[nk] - this.h[k]); if (dh > .6) continue;
        const cost = this.g[k] + (di && dj ? 1.414 : 1) + dh;
        if (this.stamp[nk] !== run || cost < this.g[nk]) { this.stamp[nk] = run; this.g[nk] = cost; this.from[nk] = k; heap.push(nk, cost + hfn(nk) * 1.1); }
      }
    }
    let k = found ? t : best; const pts = [];
    while (k >= 0 && k !== s) { pts.push([((k / N) | 0) - O + .5, k % N - O + .5]); k = this.from[k]; }
    pts.reverse();
    if (!pts.length) return null;
    // string pulling
    const out = []; let cx = ax, cz = az, i = 0;
    while (i < pts.length) {
      let j = pts.length - 1;
      while (j > i && !this.line(cx, cz, pts[j][0], pts[j][1])) j--;
      out.push(pts[j]); cx = pts[j][0]; cz = pts[j][1]; i = j + 1;
    }
    return out;
  }
}
class Heap {
  constructor() { this.k = []; this.p = []; }
  get size() { return this.k.length; }
  push(k, p) { const a = this.k, b = this.p; a.push(k); b.push(p); let i = a.length - 1; while (i > 0) { const q = (i - 1) >> 1; if (b[q] <= b[i]) break; [a[q], a[i]] = [a[i], a[q]]; [b[q], b[i]] = [b[i], b[q]]; i = q; } }
  pop() { const a = this.k, b = this.p, top = a[0], lk = a.pop(), lp = b.pop(); if (a.length) { a[0] = lk; b[0] = lp; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < a.length && b[l] < b[m]) m = l; if (r < a.length && b[r] < b[m]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; [b[m], b[i]] = [b[i], b[m]]; i = m; } } return top; }
}

// ---------------------------------------------------------------- brain
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
export class Bot {
  constructor(game, P, diff) {
    this.g = game; this.P = P; this.D = DIFFS[diff] || DIFFS.medium; this.diffId = diff;
    this.path = null; this.goal = null; this.repath = 0; this.think = Math.random() * .3; this.react = 0;
    this.target = null; this.seen = 0; this.err = new THREE.Vector3(); this.errT = 0;
    this.strafe = Math.random() < .5 ? 1 : -1; this.strafeT = 0; this.mode = 'loot'; this.looted = 0; this.claimed = null;
    this.fireHeld = false; this.fireEdge = false; this.jump = false; this.stuckT = 0; this.lastPos = new THREE.Vector3();
    this.wantYaw = 0; this.wantPitch = 0; this.lootGoal = this.D.loot; this.coreTarget = null; this.idleT = 0;
    P.botSpread = this.D.spread;
  }
  enemies() { return this.g.targets().filter(Q => Q.alive && Q !== this.P && Q.base !== this.P.base); }
  canSee(Q) {
    const P = this.P, d = P.pos.distanceTo(Q.pos);
    if (d > this.D.see) return false;
    if (Q.invis > 0 && d > 5) return false;
    const e = _v.set(P.pos.x, P.pos.y + 1.6, P.pos.z), t = _w.set(Q.pos.x, Q.pos.y + 1.3, Q.pos.z);
    if (this.g.combat.smokeBetween(e, t)) return false;
    if (P.fx.flash > 0) return false;
    // field of view: things behind you are noticed only close by (or when they shoot you)
    const f = Math.sin(P.yaw) * (Q.pos.x - P.pos.x) + Math.cos(P.yaw) * (Q.pos.z - P.pos.z);
    if (f < -d * .3 && d > 9 && P.lastAttacker !== Q) return false;
    return this.g.world.clear(e, t);
  }
  // returns input for stepMove; sets P.yaw/pitch/aimPoint and fire flags
  update(dt) {
    const P = this.P, D = this.D, G = this.g;
    const input = { mx: 0, mz: 0, jump: false, jumpEdge: false, sprint: false };
    this.fireEdge = false;
    if (!P.alive) return input;
    this.think -= dt; this.repath -= dt; this.errT -= dt; this.strafeT -= dt;
    if (this.think <= 0) { this.think = .2 + Math.random() * .1; this._decide(); }
    let moveTo = null, face = null, preferDist = 0;
    const T = this.target;
    // ---- fighting
    if (T && this.mode === 'fight') {
      const d = P.pos.distanceTo(T.pos);
      const it = P.item;
      preferDist = this._preferDist(it);
      // aim
      const aim = this._aimAt(T, it);
      face = aim;
      this.react -= dt;
      const aimOk = this._turn(aim, dt);
      if (this.react <= 0 && aimOk && Math.random() > D.hesitate * dt * 10) this._pull(it, d);
      else this.fireHeld = false;
      // move: keep distance + strafe
      const to = _v.set(T.pos.x - P.pos.x, 0, T.pos.z - P.pos.z); const dl = to.length() || 1; to.divideScalar(dl);
      let mx = 0, mz = 0;
      if (d > preferDist + (it && it.type === 'melee' ? .6 : 3) || (this.seen < 2.3 && d > 3)) { moveTo = T.pos; }
      else if (d < preferDist - 2) { mx -= to.x; mz -= to.z; }
      if (this.strafeT <= 0) { this.strafeT = .6 + Math.random() * 1.4; if (Math.random() < .5) this.strafe *= -1; }
      if (Math.random() < D.strafe) { mx += -to.z * this.strafe * .9; mz += to.x * this.strafe * .9; }
      if (!moveTo) this._moveDir(mx, mz, input);
      if (P.onGround && Math.random() < D.jump * dt * .8 && d < 30) { input.jumpEdge = true; }
    } else if (this.mode === 'core' && this.coreTarget) {
      const B = this.coreTarget, d = Math.hypot(B.x - P.pos.x, B.z - P.pos.z);
      const it = P.item;
      const range = it ? (it.type === 'melee' ? it.range + 1.2 : it.type === 'gun' && !it.proj ? Math.min(it.range * .7, 22) : 18) : 6;
      if (d > range || !G.world.clear(_v.set(P.pos.x, P.pos.y + 1.6, P.pos.z), B.core.pos, 'core')) moveTo = new THREE.Vector3(B.x, B.y, B.z);
      if (d < range + 6) {
        const aim = B.core.pos.clone(); face = aim;
        if (this._turn(aim, dt)) this._pull(it, d); else this.fireHeld = false;
      } else this.fireHeld = false;
    } else {
      this.fireHeld = false;
      if (this.goal) moveTo = this.goal;
    }
    // ---- healing (stand still-ish, hold fire with the heal item)
    if (this.mode === 'heal') { this.fireHeld = true; this.fireEdge = P.useT <= 0; P.useHold = true; }
    // ---- walking
    if (moveTo) {
      if (!this.path || this.repath <= 0 || !this.pathGoal || this.pathGoal.distanceTo(moveTo) > 4) {
        this.path = G.nav.path(P.pos.x, P.pos.z, moveTo.x, moveTo.z); this.pathGoal = moveTo.clone(); this.repath = 1.5 + Math.random();
      }
      if (this.path && this.path.length) {
        const [wx, wz] = this.path[0];
        const dx = wx - P.pos.x, dz = wz - P.pos.z, dd = Math.hypot(dx, dz);
        if (dd < .8) this.path.shift();
        else this._moveDir(dx / dd, dz / dd, input);
        input.sprint = !this.target || this.mode !== 'fight';
        if (!face) face = new THREE.Vector3(wx, P.pos.y + 1.5, wz);
      }
    }
    if (!face && this.mode !== 'fight') face = new THREE.Vector3(P.pos.x + Math.sin(P.yaw) * 5, P.pos.y + 1.5, P.pos.z + Math.cos(P.yaw) * 5);
    if (face && this.mode !== 'fight' && this.mode !== 'core') this._turn(face, dt);
    // stuck? jump, then pick a new route
    const moved = this.lastPos.distanceTo(P.pos); this.lastPos.copy(P.pos);
    if ((input.mx || input.mz) && moved < dt * 1.2) { this.stuckT += dt; if (this.stuckT > .35 && P.onGround) input.jumpEdge = true; if (this.stuckT > 1.6) { this.path = null; this.stuckT = 0; this.strafe *= -1; const a = Math.random() * 6.28; this.goal = new THREE.Vector3(P.pos.x + Math.cos(a) * 6, P.pos.y, P.pos.z + Math.sin(a) * 6); } }
    else this.stuckT = Math.max(0, this.stuckT - dt);
    // dodge incoming projectiles
    if (D.dodge && Math.random() < D.dodge) for (const pr of G.combat.projs) {
      if (pr.owner === P || pr.P.radius === 0 || pr.done) continue;
      const d = pr.pos.distanceTo(P.pos); if (d > 9) continue;
      const toMe = _w.copy(P.pos).sub(pr.pos).normalize(); const v = pr.vel.clone().normalize();
      if (v.dot(toMe) > .6 || (pr.P.fuse && d < pr.P.radius + 1)) { const side = _v.set(-toMe.z, 0, toMe.x).multiplyScalar(this.strafe); if (pr.P.fuse) side.copy(toMe).setY(0); this._moveDir(side.x, side.z, input); input.sprint = true; if (P.onGround && !pr.P.fuse) input.jumpEdge = true; break; }
    }
    if (D.speed) { input.mx *= D.speed; input.mz *= D.speed; }
    // interact with a chest next to us
    if (this.claimed && !this.claimed.open && P.pos.distanceTo(new THREE.Vector3(this.claimed.x, P.pos.y, this.claimed.z)) < 2.2) { G.openChest(P, this.claimed); this.looted++; this.claimed = null; this.goal = null; this.path = null; }
    if (this.fireHeld && !this._wasHeld) this.fireEdge = true;
    this._wasHeld = this.fireHeld;
    return input;
  }
  _moveDir(dx, dz, input) {   // world direction -> local input
    const P = this.P, s = Math.sin(P.yaw), c = Math.cos(P.yaw);
    input.mz = dx * s + dz * c; input.mx = dx * -c + dz * s;
  }
  _turn(target, dt) {
    const P = this.P;
    const ex = P.pos.x, ey = P.pos.y + 1.4, ez = P.pos.z;
    const dx = target.x - ex, dy = target.y - ey, dz = target.z - ez, h = Math.hypot(dx, dz);
    const wy = Math.atan2(dx, dz), wp = Math.atan2(dy, h);
    let dyaw = wy - P.yaw; while (dyaw > Math.PI) dyaw -= Math.PI * 2; while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const step = this.D.turn * dt;
    P.yaw += Math.max(-step, Math.min(step, dyaw));
    P.pitch += Math.max(-step, Math.min(step, wp - P.pitch));
    P.pitch = Math.max(-1.3, Math.min(1.3, P.pitch));
    const dist = Math.hypot(dx, dy, dz);
    P.aimPoint.set(ex + Math.sin(P.yaw) * Math.cos(P.pitch) * dist, ey + Math.sin(P.pitch) * dist, ez + Math.cos(P.yaw) * Math.cos(P.pitch) * dist);
    return Math.abs(dyaw) < .12 + 1 / Math.max(3, dist) && Math.abs(wp - P.pitch) < .15;
  }
  _aimAt(T, it) {
    const P = this.P, D = this.D;
    const head = D.smart > .7 && it && it.type === 'gun' && !it.proj && (it.head || 0) > 1.8;
    const tp = new THREE.Vector3(T.pos.x, T.pos.y + (head ? 1.6 : 1.1), T.pos.z);
    // lead moving targets for projectiles
    if (it && (it.proj || it.type === 'throw')) {
      const sp = it.P.speed || 30, d = tp.distanceTo(P.pos);
      const t = d / sp;
      if (T.vel) tp.addScaledVector(T.vel, t * D.lead);
      if ((it.P.grav || 0) > 0) tp.y += .5 * 22 * it.P.grav * t * t * .9 - (it.type === 'throw' && it.P.grav >= .9 ? 4.5 * t : 0);
      if (it.P.radius > 0) tp.y -= .9;   // aim at the feet for splash
    }
    if (this.errT <= 0) { this.errT = this.D.react * (.8 + Math.random() * .6); const e = this.D.err * (P.fx.flash > 0 ? 3 : 1) * (T.invis > 0 ? 3 : 1); this.err.set((Math.random() - .5) * 2, (Math.random() - .5) * 1.4, (Math.random() - .5) * 2).multiplyScalar(e); }
    const d = tp.distanceTo(P.pos);
    tp.addScaledVector(this.err, d);
    return tp;
  }
  _pull(it, d) {
    const P = this.P;
    if (!it) { this.fireHeld = false; return; }
    const s = P.slots[P.cur];
    if (it.type === 'gun' && s.mag <= 0) { this.fireHeld = false; this.g.combat.reload(P); return; }
    if (it.type === 'melee' && d > it.range + 1) { this.fireHeld = false; return; }
    if (it.type === 'beam' && d > it.range) { this.fireHeld = false; return; }
    if (it.type === 'gun' && !it.auto) { this.fireHeld = !this.fireHeld; return; }   // tap fire
    if (it.type === 'throw' || it.type === 'place' || it.type === 'call' || it.type === 'buff') { this.fireHeld = !this.fireHeld; return; }
    this.fireHeld = true;
  }
  _preferDist(it) {
    if (!it) return 4;
    if (it.type === 'melee') return 1.4;
    if (it.type === 'beam') return it.range * .6;
    if (it.type === 'gun' && it.proj) return 22;
    if (it.type === 'gun') return it.pellets ? 6 : Math.min(it.range * .4, it.zoom ? 40 : 20);
    if (it.type === 'throw') return 16;
    return 10;
  }
  // pick the best slot for distance d (and for cores)
  _choose(d, vsCore = false) {
    const P = this.P; let best = -1, bs = -1;
    P.slots.forEach((s, i) => {
      if (!s) return; const it = s.it; let sc = 0;
      switch (it.type) {
        case 'gun': {
          if (s.mag <= 0 && s.ammo <= 0) break;
          if (it.proj) { const r = it.P.radius; sc = it.P.dmg * it.rof * (r > 0 ? 1.4 : 1) * (d < (r || 0) + 1.5 ? .1 : 1) * (vsCore ? (r > 0 ? 3 : .6) : 1) * (d > 70 ? .3 : 1); }
          else { const pel = it.pellets || 1; sc = it.dmg * pel * Math.min(it.rof, 12) * (d > it.range ? .1 : 1) * (it.pellets ? Math.max(.1, 1 - d / it.range) * 1.4 : 1) * (vsCore ? .5 : 1); if (it.zoom && d < 12) sc *= .4; }
          if (s.mag <= 0) sc *= .6;
          break;
        }
        case 'throw': if (it.P.dmg > 0 && d > 6 && d < 32) sc = it.P.dmg * 1.2 * (vsCore ? 2 : 1) * (this.D.smart + .2); break;
        case 'melee': sc = d < it.range + .6 ? it.dmg * it.rof * 1.3 : (d < 5 && !vsCore ? 5 : 1); if (vsCore && d < it.range + 1) sc *= 1.5; break;
        case 'beam': if (s.fuel > 0 && d < it.range) sc = it.dps * (vsCore ? .6 : 1.4); break;
        case 'call': if (d > 12 && this.D.smart > .2) sc = vsCore ? 500 : 150; break;
      }
      if (sc > bs) { bs = sc; best = i; }
    });
    if (best >= 0 && best !== P.cur) this.g.switchSlot(P, best);
  }
  _decide() {
    const P = this.P, D = this.D, G = this.g;
    // use buffs right away; place deployables near home when calm
    P.slots.forEach((s, i) => {
      if (!s) return;
      if (s.it.type === 'buff' && s.it.fx !== 'grapple' && (s.it.fx !== 'bubble' || this.mode === 'fight')) { G.switchSlot(P, i); this.g.combat.use(P, 0, true, true); }
      if (s.it.type === 'place' && D.smart > .2 && this.mode !== 'fight' && Math.random() < .25) { const home = G.world.bases[P.base]; if (Math.hypot(P.pos.x - home.x, P.pos.z - home.z) < 16 || s.it.what === 'turret' || s.it.what === 'mine') { G.switchSlot(P, i); this.g.combat.use(P, 0, true, true); } }
    });
    // who's visible?
    let best = null, bd = 1e9;
    for (const Q of this.enemies()) {
      if (!this.canSee(Q)) continue;
      let d = P.pos.distanceTo(Q.pos);
      if (P.lastAttacker === Q) d *= .6;
      if (Q.decoy) d *= .8;
      if (d < bd) { bd = d; best = Q; }
    }
    if (best && best !== this.target) { this.react = D.react * (.7 + Math.random() * .6); }
    if (best) { this.target = best; this.seen = 2.5; } else { this.seen -= .25; if (this.seen <= 0) this.target = null; }
    if (this.target && !this.target.alive) this.target = null;
    // low health: heal if possible
    const healIdx = P.slots.findIndex(s => s && s.it.type === 'heal' && ((s.it.hp && P.hp < 70) || (s.it.shield && P.shield < 50)));
    if (healIdx >= 0 && (P.hp < 45 || !this.target) && Math.random() < D.heal && P.useT <= 0) { G.switchSlot(P, healIdx); this.mode = 'heal'; return; }
    if (this.mode === 'heal' && P.useT > 0) return;
    const home = G.world.bases[P.base];
    // defend home if an enemy is near our core
    const intruder = this.enemies().find(Q => !Q.decoy && Math.hypot(Q.pos.x - home.x, Q.pos.z - home.z) < 16);
    // near an enemy core with an explosive and the enemy far away: keep hitting the core
    if (this.target && this.mode === 'core' && this.coreTarget && !this.coreTarget.core.dead && P.pos.distanceTo(this.target.pos) > 18 && Math.hypot(this.coreTarget.x - P.pos.x, this.coreTarget.z - P.pos.z) < 30 && Math.random() < D.smart) { this._choose(Math.hypot(this.coreTarget.x - P.pos.x, this.coreTarget.z - P.pos.z), true); return; }
    if (this.target) {
      this.mode = 'fight';
      this._choose(P.pos.distanceTo(this.target.pos));
      return;
    }
    if (intruder && !home.core.dead && Math.hypot(P.pos.x - home.x, P.pos.z - home.z) < 60) { this.mode = 'move'; this.goal = intruder.pos.clone(); return; }
    // loot phase
    if (this.looted < this.lootGoal || P.slots.filter(Boolean).length < 3) {
      if (!this.claimed || this.claimed.open) this.claimed = this._nearestChest();
      if (this.claimed) { this.mode = 'loot'; this.goal = new THREE.Vector3(this.claimed.x, this.claimed.y, this.claimed.z); return; }
    }
    // treasure close by
    const tr = G.world.treasures.find(t => !t.taken && Math.hypot(t.x - P.pos.x, t.z - P.pos.z) < 14);
    if (tr) { this.mode = 'move'; this.goal = new THREE.Vector3(tr.x, tr.y, tr.z); return; }
    // attack an enemy core
    const bases = G.time < 40 + (1 - D.smart) * 60 ? [] : G.world.bases.filter(B => B.i !== P.base && !B.core.dead && G.baseOwner(B.i));
    if (bases.length) {
      if (!this.coreTarget || this.coreTarget.core.dead) bases.sort((a, b) => (Math.hypot(a.x - P.pos.x, a.z - P.pos.z) + a.core.hp * .02) - (Math.hypot(b.x - P.pos.x, b.z - P.pos.z) + b.core.hp * .02)), this.coreTarget = bases[0];
      this.mode = 'core';
      const d = Math.hypot(this.coreTarget.x - P.pos.x, this.coreTarget.z - P.pos.z);
      if (d < 45) this._choose(d, true);
      return;
    }
    // hunt: walk towards the nearest enemy
    const enemies = this.enemies().filter(Q => !Q.decoy);
    if (enemies.length) { enemies.sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos)); this.mode = 'move'; this.goal = enemies[0].pos.clone(); return; }
    this.mode = 'idle';
  }
  _nearestChest() {
    const P = this.P, G = this.g; let best = null, bd = 70;
    for (const c of G.world.chests) {
      if (c.open || (c.y - G.world.ground(c.x, c.z) > 1.5)) continue;
      if (G.bots.some(b => b !== this && b.claimed === c)) continue;
      if (c.starter && c !== G.world.chests.find(s => s.starter && Math.hypot(s.x - G.world.bases[P.base].x, s.z - G.world.bases[P.base].z) < 12) ) continue;
      const d = Math.hypot(c.x - P.pos.x, c.z - P.pos.z) - c.rarity * 4;
      if (d < bd && G.nav.free(...G.nav.nearestFree(c.x, c.z))) { bd = d; best = c; }
    }
    return best;
  }
}
