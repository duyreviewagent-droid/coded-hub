// combat.js — using items: guns (hitscan), projectiles, throwables, melee, beams, deployables, healing, buffs and sky
// strikes; explosions; damage to players, base blocks and cores; lingering zones (fire, smoke, poison, heal, bees).
// Online: the shooter's page decides hits; damage to someone simulated on another page is sent to that page.
import * as THREE from 'three';
import { byId, freshSlot } from './items.js';

const V = () => new THREE.Vector3();
const _a = V(), _b = V(), _c = V(), _d = V();
export const GRAV = 22;
// hit spheres on the 1.75 m figure: the head is the top ~0.35-0.4 m (1.40-1.80), torso .69-1.38, legs below
const HITBOX = [[1.6, .24, 'head'], [1.05, .4, 'body'], [.42, .32, 'legs']];
const RND = (a, b) => a + Math.random() * (b - a);
const _w = V();
// how a gun looks and kicks when fired: flash size, casing type, recoil (radians), how often a tracer round shows
function gunStyle(it) {
  if (it._st) return it._st;
  const m = it.model; let st;
  if (it.beamTrace) st = { energy: true, flash: .8, recoil: it.pierce ? .05 : .006, rec: 8, every: 1, fov: it.pierce ? 2 : 0 };
  else if (it.fx === 'water' || it.fx === 'paint' || it.snd === 'dart' || it.snd === 'click') st = { flash: 0, recoil: .004, rec: 12, every: 1, soft: true };
  else if (m === 'sniper') st = { flash: it.dmg > 100 ? 1.7 : 1.35, shell: 'big', shellDelay: .55, recoil: it.dmg > 100 ? .11 : it.dmg > 60 ? .075 : .045, rec: 5, every: 1, fov: 3, back: .25, travel: true };
  else if (m === 'shotgun') st = { flash: 1.6, shell: it.mag <= 2 ? null : 'shell', shellDelay: it.auto ? 0 : .4, recoil: it.auto ? .035 : .065, rec: 6, every: 1, fov: 2, back: .2 };
  else if (m === 'minigun') st = { flash: .85, shell: 'brass', recoil: .0035, rec: 14, every: 2 };
  else if (m === 'pistol') { const rev = it.snd === 'revolver' && !it.gold; st = { flash: rev ? 1.15 : .7, shell: rev ? null : 'brass', recoil: rev ? .05 : it.dmg > 40 ? .03 : .016, rec: rev ? 7 : 11, every: 4, fov: rev ? 1 : 0 }; }
  else if (m === 'smg') st = { flash: .65, shell: 'brass', recoil: .007, rec: 13, every: 4 };
  else st = { flash: .95, shell: 'brass', recoil: it.auto ? .01 : .022, rec: 10, every: 3 };   // rifles, LMG
  return (it._st = st);
}
// damage multiplier with distance for hitscan guns: full up to a point, then down to a floor at max range
export function falloff(it, d) {
  const Rg = it.range; if (!Rg || it.beamTrace || it.model === 'sniper') return 1;
  let a, lo;
  if (it.pellets) { a = .25; lo = .3; } else if (it.model === 'pistol' || it.model === 'smg' || it.model === 'minigun') { a = .35; lo = .55; } else { a = .45; lo = .7; }
  const s = Rg * a; if (d <= s) return 1;
  return 1 - (1 - lo) * Math.min(1, (d - s) / (Rg - s));
}
const dirOf = (P, out = V()) => out.set(Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), Math.cos(P.yaw) * Math.cos(P.pitch));

export class Combat {
  constructor(game) {
    this.g = game; this.world = game.world; this.fx = game.fx; this.scene = game.scene;
    this.projs = []; this.placed = []; this.zones = []; this.strikes = []; this.bees = [];
    this.projGeo = this._projGeos();
    this.seq = 1; this.timers = [];
    this.fx.onShell = (p, kind, v) => { if (this.audio && this.audio.lp && Math.hypot(p.x - this.audio.lp.x, p.y - this.audio.lp.y, p.z - this.audio.lp.z) < 14) this.snd('shell', p, { kind, vol: v }); };
  }
  later(fn, t) { this.timers.push({ fn, t }); }
  get audio() { return this.g.audio; }
  snd(name, pos, o) { const a = this.g.audio; if (a) a.play(name, pos, o); }
  net(msg) { if (this.g.net) this.g.net.send(msg); }

  // ------------------------------------------------------------ input entry
  // called every frame for the player P with fire = button held, edge = pressed this frame
  use(P, dt, fire, edge) {
    const slot = P.slots[P.cur]; if (!slot) return;
    const it = slot.it;
    P.fireCd = Math.max(0, P.fireCd - dt);
    if (P.reloadT > 0) { P.reloadT -= dt; if (P.reloadT <= 0) this._finishReload(P, slot); return; }
    if (P.useT > 0) {   // healing in progress
      if (!fire && !P.useHold) { P.useT = 0; return; }
      P.useT -= dt; if (P.useT <= 0) this._finishHeal(P, slot);
      return;
    }
    if (P.fx.stun > 0) return;
    switch (it.type) {
      case 'gun': this._gun(P, slot, it, dt, fire, edge); break;
      case 'throw': if (edge && P.fireCd <= 0) this._throw(P, slot, it); break;
      case 'melee': if ((edge || (it.auto && fire)) && P.fireCd <= 0) this._melee(P, it); break;
      case 'beam': this._beam(P, slot, it, dt, fire); break;
      case 'place': if (edge && P.fireCd <= 0) this._place(P, slot, it); break;
      case 'heal': if (edge && (it.hp && P.hp < P.maxHp || it.shield && P.shield < 100)) { P.useT = it.time; P.useHold = false; this.snd('switch', P.pos); } break;
      case 'buff': if (edge) this._buff(P, slot, it); break;
      case 'call': if (edge && P.fireCd <= 0) this._call(P, slot, it); break;
    }
    if (it.type === 'gun' && it.spin) { P.spin = fire ? Math.min(1, P.spin + dt / it.spin) : Math.max(0, P.spin - dt * 1.5); if (this.audio) this.audio.loop('spin' + P.id, 'minigun_spin', P.pos, P.spin > .05); }
  }
  reload(P) {
    const s = P.slots[P.cur]; if (!s || s.it.type !== 'gun' || P.reloadT > 0) return;
    if (s.mag >= s.it.mag || s.ammo <= 0) return;
    P.reloadT = s.it.reload; this.snd('reload', P.pos);
  }
  _finishReload(P, s) { const need = s.it.mag - s.mag, take = Math.min(need, s.ammo); s.mag += take; s.ammo -= take; P.reloadT = 0; }
  _finishHeal(P, s) {
    const it = s.it;
    if (it.hp) P.hp = Math.min(P.maxHp, P.hp + it.hp);
    if (it.shield) P.shield = Math.min(100, P.shield + it.shield);
    this.snd(it.shield ? 'shield' : 'heal', P.pos);
    this._consume(P, s);
  }
  _consume(P, s) { s.count = (s.count ?? 1) - 1; if (s.count <= 0) { P.slots[P.cur] = null; this.g.onSlotsChanged(P); } }

  // muzzle position + aim direction
  _aim(P, spread = 0, out = V()) {
    const m = this.muzzle(P, _a);
    const dir = _b.copy(P.aimPoint).sub(m);
    if (dir.lengthSq() < .01) dir.set(Math.sin(P.yaw), 0, Math.cos(P.yaw));
    dir.normalize();
    if (spread) { dir.x += (Math.random() - .5) * 2 * spread; dir.y += (Math.random() - .5) * 2 * spread; dir.z += (Math.random() - .5) * 2 * spread; dir.normalize(); }
    out.copy(dir); return { m: m.clone(), d: out };
  }
  muzzle(P, out = V()) {
    // in front of the right shoulder, ~0.8 m along the look direction
    const cy = Math.cos(P.pitch), fx = Math.sin(P.yaw) * cy, fz = Math.cos(P.yaw) * cy, fy = Math.sin(P.pitch);
    const rx = -Math.cos(P.yaw), rz = Math.sin(P.yaw);
    return out.set(P.pos.x + rx * .4 + fx * .9, P.pos.y + 1.38 + fy * .9, P.pos.z + rz * .4 + fz * .9);
  }
  eye(P, out = V()) { return out.set(P.pos.x, P.pos.y + 1.6, P.pos.z); }

  // ------------------------------------------------------------ guns
  _gun(P, s, it, dt, fire, edge) {
    if (P.burst > 0) { P.burstT -= dt; if (P.burstT <= 0 && s.mag > 0) { this._shoot(P, s, it); P.burst--; P.burstT = .075; } return; }
    const want = it.auto ? fire : edge;
    if (!want || P.fireCd > 0) return;
    if (it.spin && P.spin < 1) return;
    if (s.mag <= 0) { if (s.ammo > 0) this.reload(P); else if (edge) this.snd('empty', P.pos); return; }
    P.fireCd = 1 / it.rof;
    if (it.burst) { P.burst = it.burst - 1; P.burstT = .075; }
    this._shoot(P, s, it);
  }
  _shoot(P, s, it) {
    s.mag--;
    const spread = it.spread * (P.moving ? 1.6 : 1) * (P.onGround ? 1 : 1.8) * (P.botSpread || 1);
    const seed = Math.random() * 1e9 | 0;
    if (it.proj) {
      const burst = it.P.burst || 1;
      for (let i = 0; i < burst; i++) {
        const { m, d } = this._aim(P, (it.P.spreadP || 0) + spread * .5);
        if (burst > 1) { const dd = d.clone(); this.later(() => this.spawnProj(P, it.id, m, dd.multiplyScalar(it.P.speed)), i * .09); } else this.spawnProj(P, it.id, m, d.clone().multiplyScalar(it.P.speed));
      }
      this.snd(it.snd || 'rocket_launch', P.pos);
      P.avatar.kick(1);
      const bow = it.model === 'bow', rk = it.snd === 'rocket_launch';
      if (!bow) this.fx.muzzle(this.muzzle(P, _c), _b, 0xffb060, rk ? 1.4 : 1, { blast: rk });
      if (P === this.g.me && !P.bot) this.fx.recoil(bow ? .01 : rk ? .05 : .03, RND(-.005, .005), rk ? 6 : 8, rk ? 2 : 1, rk ? .2 : .1);
    } else {
      const pel = it.pellets || 1, ends = [];
      const st = gunStyle(it);
      const { m } = this._aim(P, 0);
      P._tc = (P._tc || 0) + 1;
      for (let i = 0; i < pel; i++) {
        const { d } = this._aim(P, spread);
        const tr = st.energy || (i === 0 && P._tc % st.every === 0) || (pel > 1 && i === 1 && Math.random() < .5);
        const hit = st.travel ? this._travel(P, m, d, it, tr) : this.hitscan(P, m, d, it.range, it, i === 0, { tracer: tr });
        ends.push([hit.x, hit.y, hit.z]);
      }
      this.snd(it.snd || 'pistol', P.pos);
      P.avatar.kick(it.dmg > 40 ? 1 : .45);
      const dir = _d.copy(P.aimPoint).sub(m).normalize();
      this.fx.muzzle(m, dir, it.beamTrace ? it.tracer : 0xffc070, st.flash, { energy: st.energy, shell: st.shellDelay ? null : st.shell, wisp: st.flash >= .6 && !st.energy ? ['w' + P.id, () => (P.alive ? this.muzzle(P, _w) : null)] : null });
      if (st.shell && st.shellDelay) this.later(() => { if (P.alive) { const dd = dirOf(P); this.fx.shell(this.muzzle(P, V()).addScaledVector(dd, -.45), dd, st.shell); } }, st.shellDelay);
      if (P === this.g.me && !P.bot) this.fx.recoil(st.recoil * RND(.85, 1.15), RND(-.5, .5) * st.recoil * .5, st.rec || 10, st.fov || 0, st.back || .04);
      this.net({ t: 'shot', p: P.id, i: it.id, m: [m.x, m.y, m.z], e: ends });
    }
    if (s.mag <= 0 && s.ammo > 0) this.later(() => { if (P.slots[P.cur] === s) this.reload(P); }, 0.25);
    this.g.onFire?.(P, it);
  }
  // visuals of someone else's shot: tracer rounds, impacts where the pellets landed, muzzle flash, casing
  remoteShot(msg) {
    const P = this.g.playerById(msg.p); const it = byId[msg.i]; if (!P || !it) return;
    const st = gunStyle(it);
    const m = V().set(...msg.m);
    P._tc = (P._tc || 0) + 1;
    msg.e.forEach((e, i) => {
      const end = _b.set(...e);
      if (it.beamTrace) this.fx.tracer(m, end, it.tracer || 0xffe0a0, .05, .15);
      else if (i === 0 && P._tc % st.every === 0) this.fx.bullet(m, end, it.tracer || 0xffd8a0, st.travel ? 600 : 420, st.travel ? 8 : 5);
      const L = m.distanceTo(end); if (L < .5) return;
      const d = _c.copy(end).sub(m).divideScalar(L);
      this._whiz(P, m, d, L, it);
      const wh = this.world.ray(m, d, L + .3);
      if (wh && wh.t > L - .5) this._impactFx(m, d, wh, it, i === 0);
    });
    this.snd(it.snd || 'pistol', P.pos); P.avatar.kick(.5);
    const dir = _c.copy(_b.set(...msg.e[0])).sub(m).normalize();
    this.fx.muzzle(m, dir, it.beamTrace ? it.tracer : 0xffc070, st.flash, { energy: st.energy, shell: st.shell });
  }
  // sniper rounds: a little flight time and drop before the hit is decided
  _travel(P, o, d, it, tracer) {
    const wh = this.world.ray(o, d, it.range), est = wh ? wh.t : it.range;
    const v = 750, ft = est / v;
    const d2 = d.clone(); d2.y -= .5 * 9.8 * ft * ft / Math.max(1, est); d2.normalize();
    const o2 = o.clone(), end = o2.clone().addScaledVector(d2, est);
    if (tracer) this.fx.bullet(o2, end, it.tracer || 0xffffff, v * .8, 8, .02);
    if (ft < .025) return this.hitscan(P, o2, d2, it.range, it, true, { noTracer: true });
    this.later(() => this.hitscan(P, o2, d2, it.range, it, true, { noTracer: true }), ft);
    return end;
  }
  // a bullet passing close to the listener's head: supersonic crack / subsonic whiz
  _whiz(P, o, d, len, it) {
    const A = this.audio; if (!A || !A.lp || P === this.g.me || it.beamTrace || it.fx === 'water' || it.fx === 'paint') return;
    const L = A.lp, tx = (L.x - o.x) * d.x + (L.y - o.y) * d.y + (L.z - o.z) * d.z;
    if (tx < 3 || tx > len - .5) return;
    const cx = o.x + d.x * tx, cy = o.y + d.y * tx, cz = o.z + d.z * tx, dist = Math.hypot(L.x - cx, L.y - cy, L.z - cz);
    if (dist > 4) return;
    this.snd('whiz', _w.set(cx, cy, cz), { crack: it.dmg >= 18 && it.snd !== 'pistol' && it.snd !== 'smg' && it.snd !== 'click', vol: 1 - dist / 4 * .7 });
  }
  // what a ray hit is made of (cached per box; boxes carry no material so we judge by shape + map)
  _surface(wh) {
    const W = this.world;
    if (!wh.box) { const s = W.surface; return s === 'stone' ? 'concrete' : s; }
    const b = wh.box; if (b.mat) return b.mat;
    let m; const k = b.kind;
    if (k === 'block' || k === 'wall') m = 'concrete';
    else if (k === 'core') m = 'metal';
    else if (k === 'chest') m = 'wood';
    else {
      const w = b.max.x - b.min.x, h = b.max.y - b.min.y, dd = b.max.z - b.min.z, g = W.ground((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2), map = W.def.id;
      if (b.min.y < g - .6) m = 'stone';                                                                   // boulders sit sunk in the ground
      else if (w < .75 && dd < .75 && h > 1.6) m = map === 'town' || map === 'junkyard' ? 'metal' : 'wood';  // trunks, posts
      else if (Math.abs(w - .71) < .08 && Math.abs(dd - .71) < .08 && h < 1.3) m = 'metal';                 // barrels
      else if (Math.abs(w - dd) < .05 && Math.abs(w - h) < .1 && w <= 2) m = 'wood';                         // crates
      else if (h < 1.3 && (w < .9 || dd < .9)) m = 'wood';                                                    // logs, fences
      else m = { junkyard: 'metal', town: 'concrete', canyon: 'stone', paintball: 'wood', winter: 'wood', summer: 'wood', spring: 'wood', fall: 'wood' }[map] || 'stone';
    }
    return (b.mat = m);
  }
  // where a downward ray crosses open water before t (null if it doesn't)
  _water(o, d, t) {
    const W = this.world, wl = W.def.water; if (wl == null || W.def.ice || o.y <= wl || d.y >= 0) return null;
    const tw = (wl - o.y) / d.y; if (tw > t) return null;
    const x = o.x + d.x * tw, z = o.z + d.z * tw; if (W.ground(x, z) > wl - .05) return null;
    return { x, y: wl, z };
  }
  // bullet-hole, impact particles and impact sound for a world hit
  _impactFx(o, d, wh, it, sound) {
    const end = _w.set(wh.x, wh.y, wh.z), n = { x: wh.nx, y: wh.ny, z: wh.nz };
    const water = this._water(o, d, wh.t);
    if (water) { this.fx.impact(water, { x: 0, y: 1, z: 0 }, 'water'); if (sound) this.snd('impact', water, { surface: 'water', vol: .5 }); return; }
    if (it.fx === 'paint' || it.ball) { this.fx.decal(end, n, 'paint', .5 + Math.random() * .4, [0xff2d6f, 0x2dd4ff, 0xfff02d, 0x7bff2d][(Math.random() * 4) | 0]); if (sound) this.snd('paint_splat', end, { vol: .5 }); return; }
    if (it.fx === 'water') { this.fx.impact(end, n, 'water'); return; }
    const kind = this._surface(wh);
    if (!it.beamTrace || it.range) this.fx.hole(end, n, kind, it.pellets ? .075 : it.dmg > 60 ? .16 : .11);
    this.fx.impact(end, n, kind);
    if (sound) {
      this.snd('impact', end, { surface: kind, vol: .6 });
      if ((kind === 'metal' || kind === 'stone' || kind === 'concrete') && Math.random() < .14) this.snd('ricochet', end, { vol: .45 });
    }
  }
  // ray against world + players; applies damage. returns end point
  hitscan(P, o, d, range, it, sound = true, opt = null) {
    const wh = this.world.ray(o, d, range);
    let t = wh ? wh.t : range;
    let best = null, bestT = t;
    const targets = this.g.targets();
    for (const Q of targets) {
      if (Q === P || !Q.alive) continue;
      for (const [hy, r, part] of HITBOX) {
        const tt = raySphere(o, d, Q.pos.x, Q.pos.y + hy, Q.pos.z, r);
        if (tt != null && tt < bestT) { bestT = tt; best = { Q, part }; }
      }
    }
    const end = V().copy(o).addScaledVector(d, bestT);
    const color = it.tracer || 0xffe0a0;
    if (it.beamTrace) this.fx.tracer(o, end, color, .05, .15);
    else if (!(opt && opt.noTracer) && (opt ? opt.tracer : Math.random() < .35)) this.fx.bullet(o, end, color);
    this._whiz(P, o, d, bestT, it);
    if (best) {
      const head = best.part === 'head';
      const dmg = it.dmg * (head ? (it.head || 1.8) : best.part === 'legs' ? .75 : 1) * falloff(it, bestT);
      if (it.fx === 'paint') this.fx.explosion(end, .5, 'paint');
      this.hurt(best.Q, dmg, P, { head, imp: d.clone().multiplyScalar(it.knock || .5), kind: it.fx, at: end });
      if (it.chain) this._chain(P, best.Q, it.chain, it.dmg * .6);
      if (it.pierce) { /* railgun keeps going: hit the next one too */ for (const Q of targets) if (Q !== P && Q !== best.Q && Q.alive && raySphere(o, d, Q.pos.x, Q.pos.y + 1.1, Q.pos.z, .5) != null) this.hurt(Q, it.dmg * .8, P, { imp: d.clone().multiplyScalar(3) }); }
    } else if (wh) {
      this._impactFx(o, d, wh, it, sound);
      if (wh.box) this.hitBox(wh.box, it.dmg * (it.blk || .3), P, end);
    }
    return end;
  }
  _chain(P, from, n, dmg) {
    let cur = from; const hit = new Set([from]);
    for (let k = 0; k < n; k++) {
      let best = null, bd = 9;
      for (const Q of this.g.targets()) { if (Q === P || hit.has(Q) || !Q.alive) continue; const d = Q.pos.distanceTo(cur.pos); if (d < bd) { bd = d; best = Q; } }
      if (!best) break;
      this.fx.tracer(_a.copy(cur.pos).setY(cur.pos.y + 1.1), _b.copy(best.pos).setY(best.pos.y + 1.1), 0x9ad8ff, .06, .2);
      this.hurt(best, dmg, P, { kind: 'zap' }); hit.add(best); cur = best;
    }
  }
  // damage a box: base block or core
  hitBox(box, dmg, P, at) {
    if (box.kind === 'block' && box.ref && box.ref.hp > 0) {
      const blk = box.ref;
      if (P && P.base === blk.base) dmg *= .5;
      blk.hp -= dmg;
      if (blk.hp <= 0) this.breakBlock(blk, true);
    } else if (box.kind === 'core' && box.ref) this.hitCore(box.ref, dmg * .6, P);
    else if (box.kind === 'wall' && box.ref) { box.ref.hp -= dmg; if (box.ref.hp <= 0) this._removePlaced(box.ref, true); }
  }
  breakBlock(blk, send) {
    if (!this.world.breakBlock(blk)) return;
    this._rubble(blk);
    this.snd('wall_break', _a, { vol: .7 });
    if (send) this.net({ t: 'blk', b: blk.base, k: blk.k });
    // blocks resting on it
    for (const o of this.world.bases[blk.base].blocks) if (o.hp > 0 && o.hp <= 1) this.breakBlock(o, false);
  }
  _rubble(blk) {
    this.fx.clearDecals(blk.x, blk.y, blk.z, .66);
    for (let i = 0; i < 6; i++) this.fx.chunk(_a.set(blk.x + RND(-.4, .4), blk.y + RND(-.4, .4), blk.z + RND(-.4, .4)), _b.set(RND(-4, 4), 2 + Math.random() * 5, RND(-4, 4)), i % 2 ? 0x9a958c : 0x7a766e, i < 2 ? .4 : .2, { shape: 'chip' });
    for (let i = 0; i < 6; i++) this.fx.smoke.emit(blk.x + RND(-.5, .5), blk.y + RND(-.5, .5), blk.z + RND(-.5, .5), RND(-1.5, 1.5), RND(0, 1.5), RND(-1.5, 1.5), RND(1.5, 2.5), .5, RND(1.4, 2), .55, .54, .51, .55, -.2, 1.5);
  }
  hitCore(base, dmg, P, send = true) {
    if (base.core.dead) return;
    if (P && P.base === base.i) return;       // can't hurt your own core
    if (this.g.sudden) dmg *= 1.5;
    base.core.hp -= dmg; base.core.flash = 1.5;
    if (P && P.local) { this.g.onCoreHit?.(base, P, dmg); }
    if (send) this.net({ t: 'core', b: base.i, d: dmg, p: P ? P.id : 0 });
    if (Math.random() < .3) this.snd('core_hit', base.core.pos, { vol: .6 });
    if (base.core.hp <= 0) this.g.coreDestroyed(base, P);
  }

  // ------------------------------------------------------------ damage
  hurt(Q, dmg, from, o = {}) {
    if (!Q.alive || dmg <= 0 && !o.imp && !o.kind) return;
    if (from && from.rage > 0) dmg *= 1.5;
    if (from && Q !== from) { from.dmgDone = (from.dmgDone || 0) + dmg; if (from.local && !from.bot) this.g.hitMarker(o.head, Q); }
    if (Q.decoy) { Q.hp -= dmg; if (Q.hp <= 0) this._removePlaced(Q, true); return; }
    if (!Q.local) { this.net({ t: 'dmg', to: Q.id, d: dmg, f: from ? from.id : 0, h: !!o.head, i: o.imp ? [o.imp.x, o.imp.y, o.imp.z] : null, k: o.kind || '' }); this.fx.blood(_a.copy(Q.pos).setY(Q.pos.y + 1.2), _b.set(0, 1, 0)); return; }
    this.applyDamage(Q, dmg, from, o);
  }
  applyDamage(Q, dmg, from, o = {}) {
    if (!Q.alive || Q.spawnProt > 0) return;
    if (Q.bubble > 0) { this.snd('shield', Q.pos, { vol: .4 }); return; }
    if (o.imp) { Q.vel.add(o.imp); if (o.imp.y > 2) Q.onGround = false; }
    const k = o.kind;
    if (k === 'fire') Q.fx.burn = Math.max(Q.fx.burn, 4);
    if (k === 'ice') Q.fx.slow = Math.max(Q.fx.slow, 3);
    if (k === 'zap') Q.fx.stun = Math.max(Q.fx.stun, o.stun || .25);
    if (k === 'flash') Q.fx.flash = Math.max(Q.fx.flash, o.flash || 3);
    if (dmg > 0) {
      let left = dmg;
      if (Q.shield > 0) { const s = Math.min(Q.shield, left * .8); Q.shield -= s; left -= s; }
      Q.hp -= left;
      Q.lastHit = from ? from.id : Q.lastHit; Q.lastHitT = 0; Q.hurtT = .35;
      if (from && from !== Q) Q.lastAttacker = from;
      this.fx.blood(_a.copy(Q.pos).setY(Q.pos.y + (o.head ? 1.6 : 1.1)), _b.set(0, 1, 0));
      if (o.head) this.snd('headshot', Q.pos, { vol: .7 });
      this.snd(Q.hp <= 0 ? 'die' : (Math.random() < .35 ? 'hurt' : 'hit_body'), Q.local && !Q.bot ? null : Q.pos, { vol: .8 });
      this.g.onHurt?.(Q, dmg, from, o);
    }
    if (Q.hp <= 0) this.g.kill(Q, from, o);
  }

  // ------------------------------------------------------------ projectiles
  _projGeos() {
    const m = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .5, metalness: .3 }, o));
    const group = (...parts) => { const g = new THREE.Group(); for (const p of parts) g.add(p); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g; };
    const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.x = rx; return o; };
    const rocketBody = new THREE.CylinderGeometry(.07, .07, .6, 8); rocketBody.rotateX(Math.PI / 2);
    const nose = new THREE.ConeGeometry(.07, .18, 8); nose.rotateX(Math.PI / 2); nose.translate(0, 0, .38);
    return {
      rocket: () => group(mesh(rocketBody, m(0x5a6a4a)), mesh(nose, m(0xc03a2a))),
      firework: () => group(mesh(rocketBody, m(0xe83a8a)), mesh(nose, m(0xffd040))),
      grenade: () => group(mesh(new THREE.SphereGeometry(.1, 10, 8), m(0x4a5a2a, { roughness: .7 })), mesh(new THREE.CylinderGeometry(.03, .03, .06), m(0x888888), 0, .1)),
      bomb: () => group(mesh(new THREE.SphereGeometry(.2, 14, 10), m(0x1a1a1a, { roughness: .4 })), mesh(new THREE.CylinderGeometry(.06, .06, .08), m(0x555555), 0, .2), mesh(new THREE.CylinderGeometry(.012, .012, .15), m(0xc8a060), 0, .28)),
      dynamite: () => group(mesh(new THREE.CylinderGeometry(.05, .05, .32, 8), m(0xc0302a, { roughness: .7 }), 0, 0, 0, Math.PI / 2)),
      tnt: () => group(mesh(new THREE.BoxGeometry(.35, .3, .3), m(0xc0302a, { roughness: .7 })), mesh(new THREE.BoxGeometry(.36, .08, .31), m(0xf0f0f0))),
      bottle: () => group(mesh(new THREE.CylinderGeometry(.06, .07, .26, 8), m(0x3a7a3a, { transparent: true, opacity: .8 })), mesh(new THREE.ConeGeometry(.03, .08), m(0xffffff), 0, .17)),
      arrow: () => { const s = new THREE.CylinderGeometry(.012, .012, .8, 5); s.rotateX(Math.PI / 2); return group(mesh(s, m(0x8a6a3a)), mesh(nose.clone().scale(.4, .4, .5), m(0x888888))); },
      knife: () => group(mesh(new THREE.BoxGeometry(.02, .05, .3), m(0xcccccc, { metalness: .9 }))),
      shuriken: () => group(mesh(new THREE.BoxGeometry(.25, .01, .06), m(0x999999, { metalness: .9 })), mesh(new THREE.BoxGeometry(.06, .01, .25), m(0x999999, { metalness: .9 }))),
      snowball: () => group(mesh(new THREE.SphereGeometry(.12, 10, 8), m(0xffffff, { roughness: .8, metalness: 0 }))),
      pumpkin: () => group(mesh(new THREE.SphereGeometry(.28, 12, 8).scale(1, .8, 1), m(0xe8701a, { roughness: .6, metalness: 0 }))),
      plasma: () => group(mesh(new THREE.SphereGeometry(.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0x8ad0ff }))),
      flare: () => group(mesh(new THREE.SphereGeometry(.08, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff5030 }))),
      marker: () => group(mesh(new THREE.CylinderGeometry(.04, .04, .25), new THREE.MeshBasicMaterial({ color: 0xff3020 }))),
    };
  }
  // spawn a projectile; local=true means this page decides what it hits
  spawnProj(P, itemId, pos, vel, local = true, extra = null) {
    const it = byId[itemId]; if (!it) return;
    const spec = extra || it.P;
    const mk = this.projGeo[spec.model] || this.projGeo.grenade;
    const obj = mk(); obj.position.copy(pos); this.scene.add(obj);
    const pr = { owner: P, it, P: spec, pos: pos.clone(), vel: vel.clone(), obj, t: 0, local, stuck: null, stuckOff: null, bounced: 0, done: false, id: this.seq++, spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8) };
    this.projs.push(pr);
    if (local && !extra) this.net({ t: 'proj', p: P.id, i: itemId, x: [pos.x, pos.y, pos.z], v: [vel.x, vel.y, vel.z] });
    if (this.audio && (spec.model === 'rocket' || spec.model === 'firework')) this.audio.loop('rk' + pr.id, 'rocket_fly', pr.pos, true);
    return pr;
  }
  _updateProjs(dt) {
    const W = this.world;
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const pr = this.projs[i], S = pr.P;
      if (pr.done) { this._dropProj(i); continue; }
      pr.t += dt;
      if (pr.stuck) {
        if (pr.stuck.pos) pr.pos.copy(pr.stuck.pos).add(pr.stuckOff);
      } else {
        if (S.homing) {
          const tgt = this._homeTarget(pr);
          if (tgt) { _a.set(tgt.pos.x, tgt.pos.y + 1, tgt.pos.z).sub(pr.pos).normalize().multiplyScalar(pr.vel.length()); pr.vel.lerp(_a, Math.min(1, dt * S.homing)); }
        }
        if (S.wobble) { pr.vel.x += (Math.random() - .5) * 20 * dt; pr.vel.z += (Math.random() - .5) * 20 * dt; }
        pr.vel.y -= GRAV * (S.grav || 0) * dt;
        const step = pr.vel.length() * dt;
        const dir = _b.copy(pr.vel).normalize();
        // players
        let hitP = null;
        if (pr.t > .04 || pr.owner == null) for (const Q of this.g.targets()) {
          if (!Q.alive || (Q === pr.owner && pr.t < .3)) continue;
          for (const [hy, r] of HITBOX) { const tt = raySphere(pr.pos, dir, Q.pos.x, Q.pos.y + hy, Q.pos.z, r + .05); if (tt != null && tt <= step) { hitP = { Q, head: hy > 1.5, t: tt }; break; } }
          if (hitP) break;
        }
        const wh = W.ray(pr.pos, dir, step + .05);
        if (hitP && (!wh || hitP.t < wh.t)) {
          pr.pos.addScaledVector(dir, hitP.t);
          if (S.sticky) { pr.stuck = hitP.Q; pr.stuckOff = pr.pos.clone().sub(hitP.Q.pos); this.snd('click', pr.pos); }
          else if (S.radius === 0) { // arrows, knives, snowballs: direct hit
            if (pr.local) this.hurt(hitP.Q, S.dmg * (hitP.head ? 1.6 : 1), pr.owner, { head: hitP.head, imp: dir.clone().multiplyScalar(2), kind: S.fx });
            this.snd(S.model === 'snowball' ? 'splash' : 'hit_body', pr.pos, { vol: .6 });
            if (S.model === 'snowball') this.fx.explosion(pr.pos, .5, 'ice');
            pr.done = true; continue;
          } else if (!S.fuse || S.impactPlayers) { this.detonate(pr); continue; }
          else { pr.vel.multiplyScalar(-.2); }
        } else if (wh) {
          pr.pos.set(wh.x, wh.y, wh.z);
          const n = _c.set(wh.nx, wh.ny, wh.nz);
          if (S.sticky) { pr.stuck = { pos: null }; pr.vel.set(0, 0, 0); pr.pos.addScaledVector(n, .08); this.snd('click', pr.pos, { vol: .5 }); }
          else if (S.radius === 0) {
            if (S.model === 'arrow' || S.model === 'knife') { pr.stuck = { pos: null }; pr.vel.set(0, 0, 0); this.snd('hit_wall', pr.pos, { vol: .5 }); this.later(() => pr.done = true, 4.0); }
            else { if (S.model === 'snowball') this.fx.explosion(pr.pos, .4, 'ice'); pr.done = true; }
            if (wh.box && pr.local) this.hitBox(wh.box, S.dmg * .3, pr.owner, pr.pos);
            continue;
          } else if (!S.fuse) { pr.pos.addScaledVector(n, .2); this.detonate(pr); continue; }
          else {
            const vn = pr.vel.dot(n); pr.vel.addScaledVector(n, -(1 + (S.bounce || .3)) * vn); pr.vel.multiplyScalar(.75);
            pr.pos.addScaledVector(n, .05);
            if (Math.abs(vn) > 2) { this.snd(S.bounce > .7 ? 'boing' : 'bounce', pr.pos, { vol: Math.min(1, Math.abs(vn) / 12) }); }
            if (pr.vel.length() < 1) { pr.vel.set(0, 0, 0); pr.stuck = { pos: null }; }
          }
        } else pr.pos.addScaledVector(pr.vel, dt);
        // fell out of the world
        if (pr.pos.y < W.ground(pr.pos.x, pr.pos.z) - 1) { pr.pos.y = W.ground(pr.pos.x, pr.pos.z) + .1; if (!S.fuse) { this.detonate(pr); continue; } pr.vel.set(0, 0, 0); }
      }
      pr.obj.position.copy(pr.pos);
      if (pr.vel.lengthSq() > .1) { _d.copy(pr.pos).add(pr.vel); pr.obj.lookAt(_d); }
      if (['grenade', 'bomb', 'shuriken', 'snowball', 'pumpkin', 'tnt', 'dynamite', 'bottle'].includes(S.model) && !pr.stuck) { pr.obj.rotation.x += pr.spin.x * dt; pr.obj.rotation.z += pr.spin.z * dt; if (S.model === 'shuriken') pr.obj.rotation.y += 30 * dt; }
      if (['rocket', 'firework', 'plasma', 'flare'].includes(S.model)) this.fx.trail(pr.pos, S.model);
      if (['bomb', 'dynamite', 'tnt'].includes(S.model)) this.fx.trail(pr.pos, 'fuse');
      if (this.audio && (S.model === 'rocket' || S.model === 'firework')) this.audio.loop('rk' + pr.id, 'rocket_fly', pr.pos, true);
      if (S.fuse && pr.t >= S.fuse) { this.detonate(pr); continue; }
      if (pr.t > 12) { pr.done = true; }
      if (S.callStrike && (pr.stuck || pr.vel.lengthSq() < .01) && !pr.called) { pr.called = true; this.strike(pr.owner, S.callStrike, pr.pos.clone(), pr.local); this.later(() => pr.done = true, 5.0); }
      if (S.callStrike) this.fx.smoke.emit(pr.pos.x, pr.pos.y + .2, pr.pos.z, (Math.random() - .5), 2.5, (Math.random() - .5), 2.5, .3, 2.2, 1, .25, .2, .6, -.3, .5);
    }
  }
  _homeTarget(pr) {
    let best = null, bs = .55;
    const v = _a.copy(pr.vel).normalize();
    for (const Q of this.g.targets()) {
      if (!Q.alive || Q === pr.owner || Q.invis > 0) continue;
      _c.set(Q.pos.x, Q.pos.y + 1, Q.pos.z).sub(pr.pos); const d = _c.length(); _c.divideScalar(d);
      const s = _c.dot(v) - d / 300; if (s > bs) { bs = s; best = Q; }
    }
    return best;
  }
  _dropProj(i) { const pr = this.projs[i]; this.scene.remove(pr.obj); if (this.audio) this.audio.loop('rk' + pr.id, 'rocket_fly', pr.pos, false); this.projs.splice(i, 1); }
  detonate(pr) {
    if (pr.done) return; pr.done = true;
    const S = pr.P;
    this.explode(pr.pos.clone(), S, pr.owner, pr.local);
    if (S.cluster) {
      const c = S.cluster;
      for (let k = 0; k < c.n; k++) {
        const a = k / c.n * 6.283 + Math.random() * .5;
        const v = new THREE.Vector3(Math.cos(a) * (4 + Math.random() * 4), 6 + Math.random() * 5, Math.sin(a) * (4 + Math.random() * 4));
        this.spawnProj(pr.owner, pr.it.id, pr.pos.clone().setY(pr.pos.y + .3), v, pr.local, { speed: 0, grav: 1, radius: c.radius, dmg: c.dmg, fuse: c.pop ? .3 + Math.random() * .6 : .8 + Math.random() * .6, bounce: .3, model: c.pop ? 'dynamite' : 'grenade', fx: S.model === 'firework' ? 'firework' : 'frag', small: true });
      }
    }
  }
  // the one explosion function: visuals + sound everywhere, damage only when local
  explode(p, S, owner, local = true) {
    const R = S.radius, fx = S.fx || 'frag';
    // visuals and sound
    if (fx === 'smoke') { this.fx.explosion(p, R, 'smoke'); this.zones.push({ kind: 'smoke', p: p.clone(), r: R, t: 12 }); this.snd('smoke', p); return; }
    if (fx === 'poison') { this.zones.push({ kind: 'poison', p: p.clone(), r: R, t: 9, owner, local }); this.fx.smokeCloud(p, R * .6, 0x6ccf40, 6, 14); this.snd('smoke', p); return; }
    if (fx === 'heal') { this.fx.explosion(p, R, 'heal'); this.zones.push({ kind: 'heal', p: p.clone(), r: R, t: 5, owner, local }); this.snd('heal', p); return; }
    if (fx === 'bees') { this.snd('buzz', p); for (let i = 0; i < 6; i++) this.bees.push({ p: p.clone().add(new THREE.Vector3((Math.random() - .5) * 2, 1 + Math.random(), (Math.random() - .5) * 2)), v: new THREE.Vector3(), t: 8, owner, local }); this._beeMesh(); return; }
    const sound = fx === 'nuke' ? 'nuke' : fx === 'flash' ? 'flashbang' : fx === 'ice' ? 'freeze' : fx === 'zap' ? 'zap' : fx === 'paint' ? 'paint_splat' : fx === 'knock' ? 'explosion_small' : fx === 'gravity' ? 'magnet' : R < 3 ? 'explosion_small' : R > 7 ? 'explosion_big' : 'explosion';
    this.snd(sound, p, { size: R / 4.5 });
    if (fx === 'firework') { const cols = [0xff3a8a, 0x3affea, 0xffe03a, 0x8a3aff]; const c = new THREE.Color(cols[(Math.random() * 4) | 0]); for (let i = 0; i < 50; i++) { const a = Math.random() * 6.28, e = Math.random() * 3.14 - 1.57, s = 6 + Math.random() * 4; this.fx.add.emit(p.x, p.y, p.z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(a) * Math.cos(e) * s, 1.2, .5, .1, c.r, c.g, c.b, 1, 4, 1.2); } this.fx.light(p.x, p.y, p.z, cols[0], 20, .3, 20); }
    else this.fx.explosion(p, R, fx === 'fire' ? 'frag' : fx);
    if (fx === 'fire') { this.zones.push({ kind: 'fire', p: p.clone(), r: Math.max(2.5, R * .8), t: 7, owner, local }); this.snd('fire', p); }
    if (fx === 'gravity') { this.zones.push({ kind: 'gravity', p: p.clone(), r: R, t: 2.2, owner, local, boom: S.dmg }); }
    // first-person flash for the local human
    if (fx === 'flash') for (const Q of this.g.players) if (Q.alive && Q.local) { const d = Q.pos.distanceTo(p); if (d < R && this.world.clear(_a.copy(Q.pos).setY(Q.pos.y + 1.6), _b.copy(p).setY(p.y + .3))) Q.fx.flash = Math.max(Q.fx.flash, 3.5 * (1 - d / R) + .5); }
    if (!local) return;
    // damage players
    for (const Q of this.g.targets()) {
      if (!Q.alive) continue;
      const d = _a.set(Q.pos.x, Q.pos.y + 1, Q.pos.z).distanceTo(p);
      if (d > R + .5) continue;
      if (fx !== 'nuke' && !this.world.clear(p.clone().setY(p.y + .4), _a, 'block') && !this.world.clear(p.clone().setY(p.y + .4), _b.set(Q.pos.x, Q.pos.y + .3, Q.pos.z), 'block')) continue;
      const f = 1 - Math.min(1, d / (R + .5)) * .75;
      let dmg = S.dmg * f;
      if (Q === owner) dmg *= .35;             // rocket jumping hurts less
      const imp = _c.set(Q.pos.x - p.x, 0, Q.pos.z - p.z); const hl = imp.length() || 1; imp.divideScalar(hl);
      const push = (fx === 'knock' ? 22 : fx === 'nuke' ? 26 : 9) * f * (S.small ? .4 : 1);
      imp.multiplyScalar(push); imp.y = push * .6 + 3;
      if (fx === 'gravity') imp.multiplyScalar(-.5);
      this.hurt(Q, dmg, owner, { imp: imp.clone(), kind: fx === 'nuke' ? 'fire' : fx, stun: S.stun });
    }
    // base blocks + cores
    const blkMul = S.blk || 1;
    const broken = this.world.damageBlocks(p, R * .75, S.dmg * blkMul * 1.2);
    for (const b of broken) { this.net({ t: 'blk', b: b.base, k: b.k }); this._rubble(b); }
    if (broken.length) this.snd('wall_break', p);
    for (const B of this.world.bases) {
      if (B.core.dead) continue;
      const d = B.core.pos.distanceTo(p);
      if (d < R + 1.6) this.hitCore(B, S.dmg * Math.min(blkMul, 1.6) * .7 * (1 - Math.min(1, d / (R + 1.6)) * .6), owner);
    }
    // placed things nearby go off / break
    for (const o of this.placed.slice()) { if (o.p.distanceTo(p) < R + .5) { if (o.what === 'mine' || o.what === 'c4' || o.what === 'tripwire') this.later(() => this._boomPlaced(o), 0.12); else if (o.hp != null) { o.hp -= S.dmg * f0(o.p.distanceTo(p), R); if (o.hp <= 0) this._removePlaced(o, true); } } }
    // other grenades nearby cook off
    for (const pr of this.projs) if (!pr.done && pr.local && pr.P.fuse && pr.P.radius > 0 && pr.pos.distanceTo(p) < R * .6) pr.t = Math.max(pr.t, pr.P.fuse - .15);
  }

  // ------------------------------------------------------------ throwing
  _throw(P, s, it) {
    const { m, d } = this._aim(P, 0);
    const S = it.P;
    const v = d.clone().multiplyScalar(S.speed);
    if (S.grav >= .9) v.y += 4.5;    // lob
    v.add(_a.copy(P.vel).multiplyScalar(.5));
    this.spawnProj(P, it.id, m, v);
    P.avatar.throwAnim(); P.fireCd = .45;
    this.snd('grenade_throw', P.pos, { vol: .7 });
    this._consume(P, s);
  }
  // ------------------------------------------------------------ melee
  _melee(P, it) {
    P.fireCd = 1 / it.rof; P.avatar.swing();
    this.snd(it.model === 'chainsaw' ? 'buzz' : 'swing', P.pos, { vol: it.model === 'chainsaw' ? .5 : .8 });
    const hit = () => {
      if (!P.alive) return;
      const f = _a.set(Math.sin(P.yaw), 0, Math.cos(P.yaw));
      let any = false;
      for (const Q of this.g.targets()) {
        if (Q === P || !Q.alive) continue;
        const dx = Q.pos.x - P.pos.x, dz = Q.pos.z - P.pos.z, dy = Q.pos.y - P.pos.y, dist = Math.hypot(dx, dz);
        if (dist > it.range + .4 || Math.abs(dy) > 1.8) continue;
        if ((dx * f.x + dz * f.z) / (dist || 1) < .35) continue;
        let dmg = it.dmg;
        if (it.backstab && (Math.sin(Q.yaw) * dx + Math.cos(Q.yaw) * dz) / (dist || 1) > .5) dmg *= it.backstab;
        const imp = new THREE.Vector3(dx / (dist || 1) * it.knock, it.knock * .45 + 1, dz / (dist || 1) * it.knock);
        this.hurt(Q, dmg, P, { imp, kind: it.model === 'lsword' ? 'fire' : '' });
        any = true;
      }
      // blocks / core / walls in front
      const e = this.eye(P, _b), dir = _c.set(Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), Math.cos(P.yaw) * Math.cos(P.pitch));
      const wh = this.world.ray(e, dir, it.range + .5);
      if (wh && wh.box) { this.hitBox(wh.box, it.dmg * (it.blk || .5), P, wh); any = true; this.fx.impact(_d.set(wh.x, wh.y, wh.z), { x: wh.nx, y: wh.ny, z: wh.nz }, 'stone'); }
      if (any) this.snd(it.snd || 'hit_melee', P.pos);
    };
    if (P.local) this.later(hit, .11);
    this.net({ t: 'swing', p: P.id });
  }
  // ------------------------------------------------------------ beams
  _beam(P, s, it, dt, fire) {
    const on = fire && s.fuel > 0;
    if (this.audio) this.audio.loop('beam' + P.id, it.fx === 'fire' ? 'flame' : 'jetpack', P.pos, on, { vol: it.fx === 'fire' ? 1 : .3 });
    P.beamOn = on ? it : null;
    if (!on) { if (fire && s.fuel <= 0 && P.fireCd <= 0) { this.snd('empty', P.pos); P.fireCd = .5; } return; }
    s.fuel -= dt;
    const { m, d } = this._aim(P, 0);
    this._beamFx(P, it, m, d);
    P.beamTick = (P.beamTick || 0) - dt;
    if (P.beamTick > 0) return;
    P.beamTick = .1;
    const dmg = it.dps * .1;
    if (it.fx === 'laser' || it.fx === 'zap') {
      const end = this.hitscan(P, m, d, it.range, { dmg, tracer: it.fx === 'zap' ? 0x9ad8ff : 0xff3030, beamTrace: true, fx: it.fx === 'zap' ? 'zap' : '', blk: it.blk || .4, chain: it.fx === 'zap' ? 1 : 0 }, false);
      return end;
    }
    for (const Q of this.g.targets()) {
      if (Q === P || !Q.alive) continue;
      _a.set(Q.pos.x, Q.pos.y + 1, Q.pos.z).sub(m); const dist = _a.length();
      if (dist > it.range) continue;
      if (_a.divideScalar(dist).dot(d) < .9) continue;
      if (!this.world.clear(m, _b.set(Q.pos.x, Q.pos.y + 1, Q.pos.z))) continue;
      if (it.fx === 'push') this.hurt(Q, 0, P, { imp: d.clone().multiplyScalar(4).setY(1.5) });
      else this.hurt(Q, dmg, P, { kind: it.fx });
    }
    if (it.fx === 'fire' && P.local) { const wh = this.world.ray(m, d, it.range); if (wh && wh.box) this.hitBox(wh.box, dmg * (it.blk || .5), P); }
  }
  _beamFx(P, it, m, d) {
    if (it.fx === 'fire') this.fx.flame(m, d, it.range);
    else if (it.fx === 'ice') this.fx.stream(m, d, it.range, 0xa8e0ff);
    else if (it.fx === 'push') this.fx.stream(m, d, it.range, 0xe0d8c0);
    else if (it.fx === 'laser' || it.fx === 'zap') { const wh = this.world.ray(m, d, it.range); const e = _c.copy(m).addScaledVector(d, wh ? wh.t : it.range); this.fx.tracer(m, e, it.fx === 'zap' ? 0x9ad8ff : 0xff3030, it.fx === 'zap' ? .05 + Math.random() * .05 : .06, .05); if (wh) this.fx.add.emit(e.x, e.y, e.z, 0, 1, 0, .15, .5, .1, 1, .5, .3, 1); }
  }
  // ------------------------------------------------------------ deployables
  _place(P, s, it) {
    const f = _a.set(Math.sin(P.yaw), 0, Math.cos(P.yaw));
    const x = P.pos.x + f.x * (it.what === 'wall' ? 2.2 : 1.6), z = P.pos.z + f.z * (it.what === 'wall' ? 2.2 : 1.6);
    const y = this.world.support(x, z, P.pos.y + 1, .3);
    if (it.what === 'c4') {   // first use places, using again when all placed detonates
      const mine = this.placed.filter(o => o.what === 'c4' && o.owner === P);
      if (mine.length && (s.count <= 0 || P.c4Detonate)) { for (const o of mine) this._boomPlaced(o); return; }
    }
    this.place(P, it.id, new THREE.Vector3(x, y, z), P.yaw, true);
    P.fireCd = .5; P.avatar.throwAnim();
    if (it.what === 'c4') { s.count--; if (s.count <= 0) { s.count = 0; P.c4Detonate = true; this.g.toast?.(P, 'Press fire again to detonate the C4!'); } this.g.onSlotsChanged(P); return; }
    this._consume(P, s);
  }
  place(P, itemId, p, yaw, local) {
    const it = byId[itemId]; const w = it.what;
    const g = new THREE.Group(); g.position.copy(p); g.rotation.y = yaw;
    const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .6, metalness: .3 }, o));
    const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
    const o = { owner: P, it, what: w, p: p.clone(), obj: g, t: 0, local, armed: 0, id: this.seq++ };
    const tc = new THREE.Color(this.g.teamColor(P));
    switch (w) {
      case 'mine': add(new THREE.CylinderGeometry(.3, .32, .1, 14), M(0x3a4a2a), 0, .05); o.led = add(new THREE.SphereGeometry(.04), new THREE.MeshBasicMaterial({ color: 0xff2020 }), 0, .12); break;
      case 'tripwire': add(new THREE.BoxGeometry(.2, .3, .2), M(0x2a2a2a), 0, .15); o.beam = add(new THREE.BoxGeometry(.02, .02, 4), new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: .6 }), 0, .25, 2); break;
      case 'c4': add(new THREE.BoxGeometry(.32, .14, .22), M(0xd8c8a0, { metalness: 0 }), 0, .07); o.led = add(new THREE.SphereGeometry(.03), new THREE.MeshBasicMaterial({ color: 0x20ff20 }), .1, .16); break;
      case 'turret': add(new THREE.CylinderGeometry(.35, .45, .6, 10), M(0x4a4f55), 0, .3); o.head = add(new THREE.BoxGeometry(.4, .3, .6), M(tc.getHex()), 0, .8); { const b = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .6, 8).rotateX(Math.PI / 2), M(0x222222)); b.position.z = .4; o.head.add(b); } o.hp = it.hp; o.cd = 0; break;
      case 'wall': { const wm = M(tc.clone().lerp(new THREE.Color(0x8a7a6a), .6).getHex(), { metalness: .1 }); add(new THREE.BoxGeometry(3, 2.2, .4), wm, 0, 1.1); o.hp = 300; const c = Math.cos(yaw), s = Math.sin(yaw); const hx = Math.abs(c) * 1.5 + Math.abs(s) * .2, hz = Math.abs(s) * 1.5 + Math.abs(c) * .2; o.box = this.world.addBox(p.x - hx, p.y, p.z - hz, p.x + hx, p.y + 2.2, p.z + hz, 'wall'); o.box.ref = o; break; }
      case 'spikes': for (let i = 0; i < 9; i++) add(new THREE.ConeGeometry(.06, .35, 5), M(0x9a9a9a, { metalness: .8 }), (i % 3 - 1) * .35, .17, (Math.floor(i / 3) - 1) * .35); add(new THREE.BoxGeometry(1.1, .04, 1.1), M(0x3a3a3a), 0, .02); break;
      case 'jumppad': add(new THREE.CylinderGeometry(.8, .9, .15, 20), M(0x2ae06a, { emissive: 0x0a5a2a }), 0, .08); break;
      case 'healpad': add(new THREE.CylinderGeometry(1, 1.05, .12, 24), M(0xf0f0f0), 0, .06); add(new THREE.BoxGeometry(1, .03, .3), M(0x30e060, { emissive: 0x30e060, emissiveIntensity: 1 }), 0, .14); add(new THREE.BoxGeometry(.3, .03, 1), M(0x30e060, { emissive: 0x30e060, emissiveIntensity: 1 }), 0, .14); break;
      case 'beartrap': add(new THREE.TorusGeometry(.35, .04, 6, 16).rotateX(Math.PI / 2), M(0x6a6a6a, { metalness: .8 }), 0, .05); break;
      case 'decoy': { const av = this.g.makeDecoyAvatar(P); g.add(av.root); o.av = av; o.hp = 60; o.decoy = true; o.alive = true; o.pos = o.p; o.base = P.base; o.yaw = yaw; o.vel = new THREE.Vector3(); o.fx = { burn: 0, slow: 0, stun: 0, flash: 0, poison: 0, root: 0 }; o.isDecoy = true; o.name = P.name; break; }
    }
    this.scene.add(g); this.placed.push(o);
    this.snd(w === 'wall' ? 'wall_break' : 'click', p, { vol: .6 });
    if (local) this.net({ t: 'place', p: P.id, i: itemId, x: [p.x, p.y, p.z], y: yaw, id: o.id });
    o.netId = local ? `${P.id}:${o.id}` : null;
    return o;
  }
  _boomPlaced(o) {
    if (o.gone) return;
    this._removePlaced(o, false);
    this.explode(o.p.clone().setY(o.p.y + .3), { radius: o.it.radius || 4.5, dmg: o.it.dmg || 100, fx: 'frag', blk: o.it.blk || 1 }, o.owner, o.local);
  }
  _removePlaced(o, effect) {
    if (o.gone) return; o.gone = true;
    this.scene.remove(o.obj); this.placed.splice(this.placed.indexOf(o), 1);
    if (o.box) { this.world.removeBox(o.box); this.fx.clearDecals(o.p.x, o.p.y + 1.1, o.p.z, 1.6); }
    if (effect) { this.fx.impact(o.p, { x: 0, y: 1, z: 0 }, 'metal'); this.snd('wall_break', o.p, { vol: .6 }); }
    if (o.local && o.netId) this.net({ t: 'unplace', n: o.netId });
  }
  _updatePlaced(dt) {
    for (const o of this.placed.slice()) {
      o.t += dt; o.armed += dt;
      const enemyNear = r => this.g.players.find(Q => Q.alive && Q !== o.owner && Q.base !== o.owner.base && Q.pos.distanceTo(o.p) < r);
      if (o.led) o.led.visible = (o.t * 2 % 1) < .5;
      switch (o.what) {
        case 'mine': if (o.armed > 1.2 && o.local) { const Q = enemyNear(1.5); if (Q) { this.snd('beep', o.p); this.later(() => this._boomPlaced(o), 0.25); o.armed = -99; } } break;
        case 'tripwire': if (o.armed > 1 && o.local) { const f = _a.set(Math.sin(o.obj.rotation.y), 0, Math.cos(o.obj.rotation.y)); for (const Q of this.g.players) { if (!Q.alive || Q.base === o.owner.base) continue; _b.copy(Q.pos).sub(o.p); const along = _b.dot(f); const side = Math.abs(_b.x * f.z - _b.z * f.x); if (along > 0 && along < 4 && side < .5) { this._boomPlaced(o); break; } } } break;
        case 'turret': {
          if (o.t > o.it.life) { this._removePlaced(o, true); break; }
          o.cd -= dt;
          let best = null, bd = o.it.range;
          const eye = _a.set(o.p.x, o.p.y + .85, o.p.z);
          for (const Q of this.g.targets()) { if (!Q.alive || Q.base === o.owner.base || Q.invis > 0) continue; const d = Q.pos.distanceTo(o.p); if (d < bd && this.world.clear(eye, _b.set(Q.pos.x, Q.pos.y + 1.1, Q.pos.z))) { bd = d; best = Q; } }
          if (best) {
            const yaw = Math.atan2(best.pos.x - o.p.x, best.pos.z - o.p.z) - o.obj.rotation.y;
            o.head.rotation.y += (yaw - o.head.rotation.y) * Math.min(1, dt * 8);
            if (o.cd <= 0 && o.local) {
              o.cd = 1 / o.it.rof;
              const tgt = _b.set(best.pos.x, best.pos.y + 1.1, best.pos.z);
              const d = tgt.clone().sub(eye).normalize();
              if (o.it.rockets) { this.spawnProj(o.owner, 'rocket_launcher', eye.clone().addScaledVector(d, .6), d.multiplyScalar(40), true, { speed: 40, radius: 3.5, dmg: o.it.dmg, fuse: 0, model: 'rocket', fx: 'frag', homing: 2 }); this.snd('rocket_launch', o.p); }
              else { d.x += (Math.random() - .5) * .06; d.y += (Math.random() - .5) * .06; d.z += (Math.random() - .5) * .06; d.normalize(); const e = this.hitscan(o.owner, eye.clone(), d, o.it.range, { dmg: o.it.dmg, tracer: 0xffe0a0, blk: .2 }, false); this.fx.muzzle(eye.clone().addScaledVector(d, .75), d, 0xffc070, .7, { shell: 'brass' }); this.snd('turret', o.p, { vol: .7 }); this.net({ t: 'shot', p: o.owner.id, i: 'smg', m: [eye.x, eye.y, eye.z], e: [[e.x, e.y, e.z]] }); }
            }
          }
          break;
        }
        case 'spikes': if (o.local) for (const Q of this.g.players) if (Q.alive && Q.base !== o.owner.base && Q.pos.distanceTo(o.p) < .9 && Math.abs(Q.pos.y - o.p.y) < .6) { Q.spikeT = (Q.spikeT || 0) - dt; if (Q.spikeT <= 0) { Q.spikeT = .5; this.hurt(Q, o.it.dmg / 2, o.owner, { kind: '' }); this.snd('hit_body', o.p); } Q.fx.slow = Math.max(Q.fx.slow, .5); } break;
        case 'jumppad': for (const Q of this.g.players) if (Q.alive && Q.local && Q.pos.distanceTo(o.p) < 1 && Math.abs(Q.pos.y - o.p.y) < .5 && Q.vel.y < 5) { Q.vel.y = 19; Q.onGround = false; this.snd('boing', o.p); } break;
        case 'healpad': if (o.t > o.it.life) { this._removePlaced(o, true); break; } if (Math.random() < .3) this.fx.add.emit(o.p.x + (Math.random() - .5) * 1.6, o.p.y + .2, o.p.z + (Math.random() - .5) * 1.6, 0, 1.5, 0, 1, .3, .1, .3, 1, .4, .8); for (const Q of this.g.players) if (Q.alive && Q.local && Q.pos.distanceTo(o.p) < 1.2) Q.hp = Math.min(Q.maxHp, Q.hp + 15 * dt); break;
        case 'beartrap': if (o.local && o.armed > 1) for (const Q of this.g.players) if (Q.alive && Q.base !== o.owner.base && Q.pos.distanceTo(o.p) < .6) { this.hurt(Q, o.it.dmg, o.owner); Q.fx.root = 2.5; this.net({ t: 'fxs', to: Q.id, k: 'root', v: 2.5 }); this.snd('hit_metal', o.p); this._removePlaced(o, false); break; } break;
        case 'decoy': if (o.t > o.it.life) { this._removePlaced(o, true); break; } o.av.animate(dt, 0, true, 0); break;
      }
    }
  }
  decoys() { return this.placed.filter(o => o.decoy && !o.gone); }

  // ------------------------------------------------------------ buffs
  _buff(P, s, it) {
    const d = it.dur;
    switch (it.fx) {
      case 'speed': P.speedBuff = d; break;
      case 'jetpack': P.jetpack = d; P.jetFuel = 1; break;
      case 'invis': P.invis = d; break;
      case 'rage': P.rage = d; break;
      case 'jump': P.jumpBuff = d; break;
      case 'bubble': P.bubble = d; break;
      case 'grapple': return this._grapple(P, s);
    }
    this.snd(it.fx === 'invis' ? 'teleport' : 'shield', P.pos);
    this.net({ t: 'buff', p: P.id, k: it.fx, d });
    this._consume(P, s);
  }
  _grapple(P, s) {
    const e = this.eye(P, _a); const d = _b.copy(P.aimPoint).sub(e).normalize();
    const wh = this.world.ray(e, d, 45);
    if (!wh) { this.snd('empty', P.pos); return; }
    const tgt = new THREE.Vector3(wh.x, wh.y, wh.z);
    const dir = tgt.clone().sub(P.pos); const L = dir.length(); dir.normalize();
    P.vel.copy(dir.multiplyScalar(Math.min(28, 8 + L * .9))); P.vel.y += 6; P.onGround = false;
    this.fx.tracer(e, tgt, 0x333333, .03, .4); this.snd('whistle', P.pos, { vol: .3 });
    s.count--; if (s.count <= 0) { P.slots[P.cur] = null; } this.g.onSlotsChanged(P);
    P.fireCd = .6;
  }
  // ------------------------------------------------------------ strikes
  _call(P, s, it) {
    const { m, d } = this._aim(P, 0);
    const v = d.clone().multiplyScalar(20); v.y += 4;
    this.spawnProj(P, it.id, m, v, true, { speed: 20, grav: 1, radius: 0, dmg: 0, fuse: 0, bounce: .2, model: 'marker', fx: 'none', callStrike: it.id, sticky: true });
    this.net({ t: 'proj', p: P.id, i: it.id, x: [m.x, m.y, m.z], v: [v.x, v.y, v.z], call: 1 });
    P.avatar.throwAnim(); P.fireCd = .6;
    this.snd('alert', null, { vol: .5 });
    this._consume(P, s);
  }
  strike(P, itemId, at, local) {
    const it = byId[itemId]; if (!it) return;
    const k = it.strike;
    if (P && P.local && !P.bot) this.g.banner?.(`${it.name.toUpperCase()} INCOMING`);
    this.snd('alert', at);
    const S = { radius: it.radius, dmg: it.dmg, fx: 'frag', blk: 2 };
    if (k === 'orbital') {
      this.strikes.push({ kind: 'orbital', at, t: 0, P, local, S: { radius: 7, dmg: 400, fx: 'frag', blk: 4 } });
      return;
    }
    const n = k === 'airstrike' ? 7 : 8;
    const dir = new THREE.Vector3(Math.random() - .5, 0, Math.random() - .5).normalize();
    for (let i = 0; i < n; i++) {
      let p;
      if (k === 'airstrike') p = at.clone().addScaledVector(dir, (i - n / 2) * 3.4);
      else { const a = Math.random() * 6.28, r = Math.random() * 10; p = at.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); }
      const delay = 1.6 + (k === 'airstrike' ? i * .16 : Math.random() * 3.5);
      this.strikes.push({ kind: k, at: p, t: -delay, P, local, S, fall: null });
    }
    if (k === 'airstrike') this.snd('whistle', at);
  }
  _updateStrikes(dt) {
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i]; s.t += dt;
      if (s.kind === 'orbital') {
        if (s.t < 2.5) { if (Math.random() < .6) this.fx.add.emit(s.at.x + (Math.random() - .5) * 2, s.at.y + Math.random() * 40, s.at.z + (Math.random() - .5) * 2, 0, -20, 0, .4, .8, .2, .6, .8, 1, .8); this.fx.light(s.at.x, s.at.y + 3, s.at.z, 0x80c0ff, 30 * s.t, .1, 20); }
        else { this.fx.tracer(new THREE.Vector3(s.at.x, s.at.y + 120, s.at.z), s.at, 0x9ad8ff, 2.5, .8); this.explode(s.at.clone(), s.S, s.P, s.local); this.strikes.splice(i, 1); }
        continue;
      }
      if (s.t < -1.2) continue;
      // falling object
      if (!s.fall) {
        const geo = s.kind === 'meteor' ? new THREE.IcosahedronGeometry(.6, 1) : new THREE.CylinderGeometry(.15, .2, .9, 8);
        const mat = s.kind === 'meteor' ? new THREE.MeshStandardMaterial({ color: 0x3a2a20, emissive: 0xff4010, emissiveIntensity: 1.5 }) : new THREE.MeshStandardMaterial({ color: 0x3a3a3a, metalness: .6 });
        s.fall = new THREE.Mesh(geo, mat); this.scene.add(s.fall);
        if (s.kind !== 'airstrike' && Math.random() < .5) this.snd('whistle', s.at, { vol: .6 });
      }
      const k = Math.min(1, (s.t + 1.2) / 1.2);
      const gy = this.world.support(s.at.x, s.at.z, s.at.y + 5);
      s.fall.position.set(s.at.x + (1 - k) * (s.kind === 'meteor' ? 25 : 0), gy + (1 - k) * 60, s.at.z);
      if (s.kind === 'meteor') this.fx.trail(s.fall.position, 'rocket');
      if (k >= 1) { this.scene.remove(s.fall); this.explode(new THREE.Vector3(s.at.x, gy + .3, s.at.z), s.S, s.P, s.local); this.strikes.splice(i, 1); }
    }
  }
  // ------------------------------------------------------------ zones
  _beeMesh() {
    if (this.beeObj) return;
    const g = new THREE.SphereGeometry(.07, 6, 4); g.scale(1, .8, 1.3);
    this.beeObj = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xf0c020, roughness: .5 }), 200);
    this.beeObj.count = 0; this.beeObj.frustumCulled = false; this.scene.add(this.beeObj);
  }
  _updateZones(dt) {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i]; z.t -= dt;
      if (z.t <= 0) { if (z.kind === 'fire' && this.audio) this.audio.loop('fz' + z.id, 'fire', z.p, false); this.zones.splice(i, 1); continue; }
      if (!z.id) z.id = this.seq++;
      if (z.kind === 'fire') { for (let k = 0; k < 3; k++) { const a = Math.random() * 6.28, r = Math.random() * z.r; const x = z.p.x + Math.cos(a) * r, zz = z.p.z + Math.sin(a) * r; this.fx.fire({ x, y: this.world.support(x, zz, z.p.y + 1), z: zz }, .8); } if (this.audio) this.audio.loop('fz' + z.id, 'fire', z.p, true); }
      if (z.kind === 'poison' && z.t > 1.5) this.fx.gas(z.p, z.r, 'poison', dt);
      if (z.kind === 'smoke' && z.t > 3) this.fx.gas(z.p, z.r, 'smoke', dt);
      if (z.kind === 'fire' && Math.random() < dt * 10) this.fx.light(z.p.x + RND(-.5, .5), z.p.y + 1.2, z.p.z + RND(-.5, .5), 0xff7a30, RND(25, 45) * Math.min(1, z.t), .16, z.r * 5, .35);
      if (z.kind === 'gravity') {
        for (const Q of this.g.players) if (Q.alive && Q.local) { _a.copy(z.p).sub(Q.pos); const d = _a.length(); if (d < z.r && d > .5) Q.vel.addScaledVector(_a.normalize(), 30 * dt); }
        if (Math.random() < .8) { const a = Math.random() * 6.28; this.fx.add.emit(z.p.x + Math.cos(a) * z.r, z.p.y + 1, z.p.z + Math.sin(a) * z.r, -Math.cos(a) * z.r * 2, 0, -Math.sin(a) * z.r * 2, .5, .3, .1, .7, .3, 1, .9); }
        if (z.t <= dt * 1.01) this.explode(z.p.clone(), { radius: 4.5, dmg: z.boom || 60, fx: 'frag' }, z.owner, z.local);
      }
      // effects on players (whoever simulates that player)
      for (const Q of this.g.players) {
        if (!Q.alive || !Q.local) continue;
        const d = Math.hypot(Q.pos.x - z.p.x, Q.pos.z - z.p.z);
        if (d > z.r || Math.abs(Q.pos.y - z.p.y) > 3) continue;
        if (z.kind === 'fire') Q.fx.burn = Math.max(Q.fx.burn, 2.5);
        if (z.kind === 'poison') Q.fx.poison = Math.max(Q.fx.poison, 1.5);
        if (z.kind === 'heal') Q.hp = Math.min(Q.maxHp, Q.hp + 14 * dt);
        if (z.kind === 'smoke') Q.inSmoke = .2;
      }
    }
    // bees chase the nearest enemy
    if (this.beeObj) {
      let k = 0; const m = new THREE.Matrix4();
      for (let i = this.bees.length - 1; i >= 0; i--) {
        const b = this.bees[i]; b.t -= dt;
        if (b.t <= 0) { this.bees.splice(i, 1); continue; }
        let best = null, bd = 25;
        for (const Q of this.g.players) { if (!Q.alive || Q === b.owner || Q.base === b.owner?.base) continue; const d = Q.pos.distanceTo(b.p); if (d < bd) { bd = d; best = Q; } }
        if (best) { _a.set(best.pos.x, best.pos.y + 1.4, best.pos.z).sub(b.p).normalize().multiplyScalar(9); b.v.lerp(_a, dt * 2); if (bd < 1.2 && best.local) { best.beeT = (best.beeT || 0) - dt; if (best.beeT <= 0) { best.beeT = .6; this.applyDamage(best, 4, b.owner); } } }
        b.v.x += (Math.random() - .5) * 30 * dt; b.v.y += (Math.random() - .5) * 30 * dt; b.v.z += (Math.random() - .5) * 30 * dt;
        b.p.addScaledVector(b.v, dt);
        m.makeTranslation(b.p.x, b.p.y, b.p.z); this.beeObj.setMatrixAt(k++, m);
        if (this.audio && i === 0) this.audio.loop('bees', 'jetpack', b.p, true, { vol: .2 });
      }
      this.beeObj.count = k; this.beeObj.instanceMatrix.needsUpdate = true;
      if (!k && this.audio) this.audio.loop('bees', 'jetpack', null, false);
    }
  }
  inSmoke(p) { for (const z of this.zones) if (z.kind === 'smoke' && Math.hypot(p.x - z.p.x, p.z - z.p.z) < z.r) return true; return false; }
  smokeBetween(a, b) {
    for (const z of this.zones) { if (z.kind !== 'smoke') continue; for (let k = .2; k < 1; k += .2) if (Math.hypot(a.x + (b.x - a.x) * k - z.p.x, a.z + (b.z - a.z) * k - z.p.z) < z.r * .9) return true; }
    return false;
  }

  update(dt) {
    for (let i = this.timers.length - 1; i >= 0; i--) { const T = this.timers[i]; T.t -= dt; if (T.t <= 0) { this.timers.splice(i, 1); try { T.fn(); } catch (e) { console.error(e); } } }
    this._updateProjs(dt);
    this._updatePlaced(dt);
    this._updateStrikes(dt);
    this._updateZones(dt);
  }
  clear() {
    for (const p of this.projs) this.scene.remove(p.obj); this.projs = [];
    for (const o of this.placed) { this.scene.remove(o.obj); if (o.box) this.world.removeBox(o.box); } this.placed = [];
    this.zones = []; this.bees = []; this.timers = []; for (const s of this.strikes) if (s.fall) this.scene.remove(s.fall); this.strikes = [];
  }
}

function f0(d, R) { return 1 - Math.min(1, d / (R + .5)) * .75; }
export function raySphere(o, d, cx, cy, cz, r) {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
  const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r;
  const h = b * b - c; if (h < 0) return null;
  const t = -b - Math.sqrt(h); return t >= 0 ? t : (c < 0 ? 0 : null);
}
export { freshSlot };
