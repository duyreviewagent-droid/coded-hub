// Mine a Mountain — the miner's brain, the economy and the save file.
import * as THREE from 'three';
import { ITEM, ITEMS, RELIC, PICK, PICKS, UPG, UPGRADES, upgCost, DYNAMITE_PRICE, ROCKS, RARITY, fmt } from './items.js';
import { CAMP, BEDROCK_Y } from './world.js';

export const MOUNTAINS = ['Mount Grizzly', 'Copper Crown', 'Iron Spire', 'Mount Ember', 'Glacier Horn', 'Silverback Peak', 'The Old Giant', 'Crystal Fang', 'Thunder Ridge', 'Kingmaker'];
export const mountainName = lv => MOUNTAINS[lv % MOUNTAINS.length] + (lv >= MOUNTAINS.length ? ' ' + 'II III IV V VI'.split(' ')[Math.floor(lv / MOUNTAINS.length) - 1] : '');
export const mountainCost = lv => Math.round(60000 * Math.pow(5, lv));
const SAVE_KEY = 'mineamountain.save.v1';

export function freshState() {
  return {
    money: 0, items: {}, coll: {}, pick: 'rusty', owned: ['rusty'], upg: {}, dyn: 1, level: 0, seed: 1 + Math.floor(Math.random() * 1e6),
    carves: [], takenD: [], takenR: [], stats: { digs: 0, earned: 0, deepest: 0, finds: 0, blasts: 0, sold: 0 },
    auto: true, autoSell: false, hour: 8.5, lastSave: Date.now(), rate: 0, pos: null, seen: {}, tut: 0,
  };
}
export function loadState(nosave) {
  if (nosave) return freshState();
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (s && s.seed) return Object.assign(freshState(), s); } catch { }
  return freshState();
}

const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Game {
  constructor(o) {
    Object.assign(this, o);   // world, miner, fx, audio, ores, scene, S, nosave, ui
    this.goal = null; this.swing = null; this.action = null;
    this.vy = 0; this.trail = []; this.lastTrail = this.miner.pos.clone();
    this.tunnelDir = new THREE.Vector3(-CAMP.x, 0, -CAMP.z).normalize();
    this.earnLog = []; this.stepPhase = 0;
    this.dyn = null; this.placing = null;
    this.under = 0; this.idleT = 0; this.saveT = 0;
    this.depGrid = new Map();
    for (const d of this.world.deposits) { const k = this.gk(d.pos); if (!this.depGrid.has(k)) this.depGrid.set(k, []); this.depGrid.get(k).push(d); }
    this.relicObjs = [];
  }
  gk(p) { return `${Math.floor(p.x / 4)},${Math.floor(p.y / 4)},${Math.floor(p.z / 4)}`; }
  depositsNear(p, r) {
    const out = [], n = Math.ceil(r / 4);
    const cx = Math.floor(p.x / 4), cy = Math.floor(p.y / 4), cz = Math.floor(p.z / 4);
    for (let x = cx - n; x <= cx + n; x++) for (let y = cy - n; y <= cy + n; y++) for (let z = cz - n; z <= cz + n; z++) {
      const l = this.depGrid.get(`${x},${y},${z}`); if (!l) continue;
      for (const d of l) if (!d.taken && !d.skip && d.pos.distanceTo(p) <= r) out.push(d);
    }
    return out;
  }

  // ---------------------------------------------------------------- stats
  get pickDef() { return PICK[this.S.pick]; }
  lv(id) { return this.S.upg[id] || 0; }
  get power() { return this.pickDef.power * (1 + 0.25 * this.lv('power')); }
  get speed() { return this.pickDef.speed * (1 + 0.1 * this.lv('speed')); }
  get radius() { return this.pickDef.radius * (1 + 0.06 * this.lv('reach')); }
  get senseR() { return 3 + 1.4 * this.lv('sense'); }
  get blastR() { return 3 + 0.45 * this.lv('blast'); }
  get valueMul() { return (1 + 0.5 * this.S.level) * (1 + 0.08 * this.lv('haggle')) * (1 + this.collectionBonus()); }
  collectionBonus() { let b = 0; for (const [id, n] of Object.entries(this.S.coll)) if (n > 0) b += (ITEM[id] || RELIC[id]) ? ({ common: 0.01, uncommon: 0.02, rare: 0.03, epic: 0.05, legendary: 0.08 }[(ITEM[id] || RELIC[id]).rarity]) : 0; return b; }
  priceOf(id) { const it = ITEM[id] || RELIC[id]; return Math.round(it.value * this.valueMul); }
  get chest() { return this._chest.copy(this.miner.pos).add(this._c105); }
  _chest = V(); _c105 = new THREE.Vector3(0, 1.05, 0);

  // ---------------------------------------------------------------- money
  earn(n, where, show = true) {
    if (n <= 0) return;
    this.S.money += n; this.S.stats.earned += n;
    this.earnLog.push([performance.now() / 1000, n]);
    if (show && where) this.fx.text(where, '+$' + fmt(n), n >= 100 ? 'big' : '');
    this.ui.money();
  }
  spend(n) { if (this.S.money < n) return false; this.S.money -= n; this.ui.money(); return true; }
  addItem(id, n = 1) {
    const it = ITEM[id] || RELIC[id];
    if (this.S.autoSell && it.rarity === 'common' && ITEM[id]) { this.earn(this.priceOf(id) * n, null, false); this.S.stats.sold += n; return; }
    this.S.items[id] = (this.S.items[id] || 0) + n;
    this.S.seen[id] = 1;
    this.ui.backpack();
  }
  sell(id, n) {
    const have = this.S.items[id] || 0; n = Math.min(n, have); if (!n) return;
    this.S.items[id] = have - n; if (!this.S.items[id]) delete this.S.items[id];
    const v = this.priceOf(id) * n;
    this.earn(v, null, false); this.S.stats.sold += n;
    this.audio.sell(Math.ceil(Math.log2(v + 1)));
    this.ui.toast(`Sold ${n} × ${(ITEM[id] || RELIC[id]).name} for $${fmt(v)}`);
    this.ui.backpack(); this.ui.shop();
  }
  sellAll() {
    let v = 0, n = 0;
    for (const [id, c] of Object.entries(this.S.items)) { v += this.priceOf(id) * c; n += c; }
    if (!n) return;
    this.S.items = {}; this.earn(v, null, false); this.S.stats.sold += n;
    this.audio.sell(8); this.ui.toast(`Sold everything (${n} items) for $${fmt(v)}`);
    this.ui.backpack(); this.ui.shop();
  }
  keep(id) {
    if (!(this.S.items[id] > 0)) return;
    this.S.items[id]--; if (!this.S.items[id]) delete this.S.items[id];
    const first = !this.S.coll[id];
    this.S.coll[id] = (this.S.coll[id] || 0) + 1;
    this.audio.find((ITEM[id] || RELIC[id]).rarity);
    this.ui.toast(first ? `${(ITEM[id] || RELIC[id]).name} added to your collection — +sell bonus!` : `Another ${(ITEM[id] || RELIC[id]).name} on the shelf`);
    this.ui.backpack(); this.ui.collection();
  }
  buyPick(id) {
    const p = PICK[id];
    if (this.S.owned.includes(id)) { this.S.pick = id; this.miner.setPick(id); this.audio.click(); this.ui.shop(); return; }
    if (!this.spend(p.price)) { this.ui.toast('Not enough money'); return; }
    this.S.owned.push(id); this.S.pick = id; this.miner.setPick(id);
    this.audio.buy(); this.ui.toast(`New tool: ${p.name}!`, 'gold'); this.ui.shop(); this.save();
  }
  buyUpgrade(id) {
    const u = UPG[id], lv = this.lv(id);
    if (lv >= u.max) return;
    if (!this.spend(upgCost(u, lv))) { this.ui.toast('Not enough money'); return; }
    this.S.upg[id] = lv + 1; this.audio.buy(); this.ui.shop(); this.save();
  }
  buyDynamite(n = 1) {
    const cost = DYNAMITE_PRICE * n * (1 + this.S.level);
    if (!this.spend(cost)) { this.ui.toast('Not enough money'); return; }
    this.S.dyn += n; this.audio.buy(); this.ui.shop(); this.ui.dyn();
  }
  newMountain() {
    const c = mountainCost(this.S.level);
    if (!this.spend(c)) { this.ui.toast('Not enough money'); return; }
    this.S.level++; this.S.seed = 1 + Math.floor(Math.random() * 1e6);
    this.S.carves = []; this.S.takenD = []; this.S.takenR = []; this.S.pos = null;
    this.S.dyn += 3;
    this.save(true);
    location.reload();
  }

  // ---------------------------------------------------------------- orders from the player
  orderDig(point, normal) {
    const dir = normal.clone().negate();
    dir.y = Math.max(-0.5, Math.min(0.3, dir.y));
    if (dir.lengthSq() < 0.01) dir.copy(this.tunnelDir);
    dir.normalize();
    if (Math.abs(dir.x) + Math.abs(dir.z) < 0.2) { dir.x = this.tunnelDir.x; dir.z = this.tunnelDir.z; dir.y = -0.5; dir.normalize(); }
    // aim for chest height on walls; on floors dig a ramp down
    const P = point.clone();
    this.setGoal({ type: 'dig', P, dir, left: 8, air: 0, player: true });
    this.ui.marker(point);
  }
  orderOre(d) { this.setGoal({ type: 'ore', dep: d, player: true }); this.ui.marker(d.pos); }
  orderRelic(r) { this.setGoal({ type: 'relic', rel: r, player: true }); this.ui.marker(r.pos); }
  orderDynamite(point, normal) {
    if (this.S.dyn <= 0) { this.ui.toast('No dynamite — buy some in the shop'); return; }
    if (this.dyn) return;
    this.setGoal({ type: 'dyn', P: point.clone(), dir: normal.clone().negate(), player: true });
    this.ui.marker(point, 'dyn');
  }
  setGoal(g) {
    if (this.dyn && this.dyn.state !== 'idle') return;   // busy with a lit fuse
    this.goal = g; this.swing = null; this.action = null; this.stuckT = 0;
  }

  // ---------------------------------------------------------------- the brain
  update(dt) {
    const m = this.miner;
    this.updateUnder(dt);
    if (this.dyn) this.updateDynamite(dt);
    const mi = this.manual;
    const steering = mi && (mi.x || mi.z || mi.swing) && !this.action && !this.dyn;
    if (steering) { this.goal = null; this.manualT = 4; this.S.tut = Math.max(this.S.tut, 2); }
    else if (this.manualT > 0) this.manualT -= dt;
    if (this.action) { this.updateAction(dt); }
    else if (this.swing) { this.updateSwing(dt); }
    else if (steering) {
      const m = this.miner;
      if (mi.x || mi.z) {
        const T = m.pos.clone().add(new THREE.Vector3(mi.x * 2, 1.05, mi.z * 2));
        this.walkTo(T, dt, 0.05, mi.run);
      }
      if (mi.swing && !this.swing) {   // swing at whatever's in front
        const f = new THREE.Vector3(Math.sin(m.heading), 0, Math.cos(m.heading));
        this.startSwing(this.chest.clone().addScaledVector(f, 0.85), null);
      }
    }
    else if (this.manualT > 0) { this.idle(dt); }
    else {
      if (!this.goal && this.S.auto) this.chooseAuto();
      if (this.goal) this.pursue(dt);
      else { this.idle(dt); }
    }
    // gravity (not while hanging on a wall)
    const climbing = this.action?.kind === 'climb';
    const g = climbing ? null : this.world.ground(m.pos.x, m.pos.z, m.pos.y, 0.4, 40);
    if (g != null && g < m.pos.y - 0.02) { this.vy -= 14 * dt; m.pos.y = Math.max(g, m.pos.y + this.vy * dt); }
    else if (g != null && g > m.pos.y) { m.pos.y += Math.min(g - m.pos.y, dt * 3); this.vy = 0; }
    else this.vy = 0;
    if (!climbing && this.world.sample(m.pos.x, m.pos.y + 0.3, m.pos.z) > 0.15) m.pos.y += dt * 2;   // never stuck inside rock
    // breadcrumbs (for running away from dynamite)
    if (m.pos.distanceTo(this.lastTrail) > 0.6) { this.trail.push(m.pos.clone()); this.lastTrail.copy(m.pos); if (this.trail.length > 300) this.trail.shift(); }
    const depth = this.world.surfaceH(m.pos.x, m.pos.z) - m.pos.y;
    if (depth > this.S.stats.deepest) this.S.stats.deepest = depth;
    this.saveT += dt;
    if (this.saveT > 10) { this.saveT = 0; this.save(); }
  }
  updateUnder(dt) {
    const p = this.miner.pos;
    let solid = 0;
    for (const [dx, dz] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) for (const h of [2.5, 4.5, 7, 10]) if (this.world.sample(p.x + dx, p.y + h, p.z + dz) > 0) { solid++; break; }
    this.under += (solid / 5 - this.under) * Math.min(1, dt * 2);
  }
  idle(dt) {
    const m = this.miner;
    this.idleT += dt;
    if (m.curName !== 'idle' && m.curName !== 'Idle_A') m.play('idle', 0.3);
  }
  chooseAuto() {
    const c = this.chest;
    // 1) something shiny within sensing range
    const near = this.depositsNear(c, this.senseR);
    if (near.length) {
      near.sort((a, b) => (a.pos.distanceTo(c) - Math.log(a.item.value) * 0.4) - (b.pos.distanceTo(c) - Math.log(b.item.value) * 0.4));
      this.goal = { type: 'ore', dep: near[0] }; return;
    }
    // 2) a relic lying around, while we're outside
    if (this.under < 0.3) {
      let best = null, bd = 30;
      for (const r of this.world.relics) if (!r.taken) { const d = r.pos.distanceTo(this.miner.pos); if (d < bd) { bd = d; best = r; } }
      if (best) { this.goal = { type: 'relic', rel: best }; return; }
    }
    // 3) keep tunnelling: wander deeper, turn now and then, stay inside the mountain
    const p = this.miner.pos, d = this.tunnelDir;
    let yaw = Math.atan2(d.x, d.z) + (Math.random() - 0.5) * 1.3;
    const toC = Math.atan2(-p.x, -p.z);
    if (Math.hypot(p.x, p.z) > 22 || this.under < 0.3) yaw = toC + (Math.random() - 0.5) * 0.9;
    let dy = p.y > BEDROCK_Y + 4 ? (Math.random() < 0.55 ? -0.05 - Math.random() * 0.12 : -0.22 - Math.random() * 0.12) : (Math.random() - 0.5) * 0.2;
    if (p.y < BEDROCK_Y + 2.2) dy = 0.15;
    const dir = new THREE.Vector3(Math.sin(yaw), dy, Math.cos(yaw)).normalize();
    this.tunnelDir.set(dir.x, 0, dir.z).normalize();
    this.goal = { type: 'dig', P: c.clone().addScaledVector(dir, 0.9), dir, left: 5 + Math.floor(Math.random() * 6), air: 0 };
  }
  pursue(dt) {
    const g = this.goal, c = this.chest;
    if (g.type === 'dig' || g.type === 'ore') {
      if (g.type === 'ore' && g.dep.taken) { this.goal = null; return; }
      if (g.out && this.under < 0.15) { this.goal = null; this.ui.toast('Out in the open air!'); return; }
      const P = g.type === 'ore' ? g.dep.pos : g.P;
      if (!this.world.inBounds(P.x, P.z, 2.2) || P.y < BEDROCK_Y + 0.6) {
        if (g.player) this.ui.toast(P.y < BEDROCK_Y + 0.6 ? 'That\'s bedrock — nothing can dig through it' : 'That\'s outside your claim');
        this.goal = null; return;
      }
      const dist = P.distanceTo(c);
      if (g.type === 'dig' && this.world.sample(P.x, P.y, P.z) < -0.25 && dist < 3.5) {
        // already open here: move the target on along the tunnel
        g.P.addScaledVector(g.dir, 0.85); g.air++;
        if (g.air > 30) this.goal = null;
        return;
      }
      // no progress for a long time? give up on this one
      if (dist < (g.best ?? 1e9) - 0.3) { g.best = dist; g.bestT = 0; } else if ((g.bestT = (g.bestT || 0) + dt) > 14) {
        if (g.type === 'ore') g.dep.skip = true;
        if (g.player) this.ui.toast('Your miner can\'t find a way there');
        this.goal = null; return;
      }
      if (dist < 1.5) {
        this.startSwing(g.type === 'ore' ? P.clone() : P.clone().addScaledVector(g.dir, 0.2), () => {
          if (g.type === 'dig') { g.P.addScaledVector(g.dir, 0.85); if (--g.left <= 0) this.goal = null; }
        });
        return;
      }
      const hd = Math.hypot(P.x - c.x, P.z - c.z);
      if (hd < 1.1) {   // right above or below it: dig straight toward it
        this.startSwing(c.clone().addScaledVector(P.clone().sub(c).normalize(), 1.0), null);
        return;
      }
      this.walkTo(P, dt, 0.05);
    } else if (g.type === 'relic') {
      if (g.rel.taken) { this.goal = null; return; }
      const r = this.walkTo(g.rel.pos, dt, 0.55);
      if (r === 'arrived') {
        this.action = { kind: 'pickup', t: 0, rel: g.rel };
        this.miner.restart('PickUp_Table', 0.15, 1.2);
        this.goal = null;
      }
    } else if (g.type === 'dyn') {
      const dist = g.P.distanceTo(c);
      if (dist < 1.7) {
        this.action = { kind: 'plant', t: 0, P: g.P.clone(), dir: g.dir.clone() };
        this.miner.play('Fixing_Kneeling', 0.2);
        this.face(g.P);
        this.goal = null; return;
      }
      this.walkTo(g.P, dt);
    }
  }
  face(p, dt = 1) {
    const m = this.miner, want = Math.atan2(p.x - m.pos.x, p.z - m.pos.z);
    let d = want - m.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    m.heading += d * Math.min(1, dt * 10);
  }
  // walk toward T; dig through whatever is in the way. returns 'arrived' when close (horizontally)
  walkTo(T, dt, near = 0.25, run = false) {
    const m = this.miner, p = m.pos, w = this.world;
    const dx = T.x - p.x, dz = T.z - p.z, dh = Math.hypot(dx, dz);
    if (dh < near) { this.idle(dt); return 'arrived'; }
    const ux = dx / dh, uz = dz / dh;
    this.face(T, dt);
    const sp = run ? 3.6 : 1.5;
    const st = Math.min(dh, sp * dt), nx = p.x + ux * st, nz = p.z + uz * st;
    let blocked = !w.inBounds(nx, nz, 2.0) ? 'edge' : null;
    let gy = null;
    if (!blocked) {
      if (w.sample(nx, p.y + 0.6, nz) > 0) blocked = 'wall';
      else {
        gy = w.ground(nx, nz, p.y, 0.6, 40);
        if (gy == null) blocked = 'drop';
        else if (gy - p.y > st * 1.5 + 0.02) blocked = 'steep';
        else if (w.sample(nx, gy + 1.8, nz) > 0 || w.sample(nx + ux * 0.3, gy + 1.5, nz + uz * 0.3) > 0) blocked = 'head';
      }
    }
    if (blocked === 'edge') { this.goal = null; return 'stuck'; }
    if (blocked && blocked !== 'drop' && T.y > p.y - 0.6) {
      // a wall with open air above us and a lip to stand on: climb up and over it
      const ledge = this.findLedge(ux, uz);
      if (ledge) { this.startClimb(ledge, ux, uz); return 'climbing'; }
    }
    if (blocked) {
      // dig a passage toward the target (ramping up or down toward its height)
      const dy = T.y - (p.y + 1.05);
      const bias = Math.max(-0.55, Math.min(0.6, dy * 0.3));
      // if the last swings here removed nothing, reach further ahead (and a bit lower) so we always make headway
      const rep = this.noGain || 0, reach = 0.8 + Math.min(rep, 4) * 0.35;
      const C = this.chest.clone().add(new THREE.Vector3(ux * reach, bias - Math.min(rep, 4) * 0.12, uz * reach));
      this.startSwing(C, () => { this.noGain = this.lastVol > 0.05 ? 0 : (this.noGain || 0) + 1; });
      return 'digging';
    }
    p.x = nx; p.z = nz;
    if (gy < p.y - 0.05) { /* gravity takes over */ } else p.y = gy;
    const clip = run ? 'run' : 'walk';
    const info = this.miner.kit.info[clip];
    m.play(clip, 0.25, sp / Math.max(0.3, info.speed));
    // footsteps
    this.stepPhase += st / (run ? 1.6 : 0.75);
    if (this.stepPhase >= 1) { this.stepPhase -= 1; this.audio.step(this.under > 0.5); }
    return 'walking';
  }

  // Trapped? Cut a stairway up and out toward the nearest open slope (climbing any lips on the way).
  climbOut() {
    if (this.dyn) return;
    const p = this.miner.pos;
    // try 24 directions on a walkable upward slope; take the one that reaches open air soonest
    const c = this.chest; let dir = null, best = 1e9;
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2, d = new THREE.Vector3(Math.sin(a), 0.62, Math.cos(a)).normalize();
      for (let t = 1; t < 60; t += 0.5) {
        const q = c.clone().addScaledVector(d, t);
        if (!this.world.inBounds(q.x, q.z, 2.5)) break;
        if (this.world.sample(q.x, q.y, q.z) < -0.5 && this.world.sample(q.x, q.y + 4, q.z) < 0) { if (t < best) { best = t; dir = d; } break; }
      }
    }
    if (!dir) dir = new THREE.Vector3(0, 0.62, 1).normalize();
    this.setGoal({ type: 'dig', P: this.chest.clone().addScaledVector(dir, 0.9), dir, left: 150, air: 0, player: true, out: true });
    this.manualT = 0;
    this.ui.toast('Heading for daylight…');
  }
  // ---------------------------------------------------------------- climbing
  // Look up the wall in front: our own column must be open all the way (a pit or cliff, not a tunnel),
  // and somewhere up to 9 m higher there must be a lip with room to stand on.
  findLedge(ux, uz) {
    const w = this.world, p = this.miner.pos;
    for (const reach of [0.55, 0.9, 1.3]) {
      const fx = p.x + ux * reach, fz = p.z + uz * reach;
      for (let y = p.y + 0.5; y < p.y + 9; y += 0.1) {
        if (w.sample(p.x, y + 1.15, p.z) > -0.05) break;                 // our way up is closed: no climbing here
        if (w.sample(fx, y, fz) <= 0 && w.sample(fx, y - 0.12, fz) > 0      // a lip
          && w.sample(fx, y + 0.9, fz) < 0 && w.sample(fx, y + 1.7, fz) < 0) // room to stand
          return new THREE.Vector3(fx + ux * 0.2, y, fz + uz * 0.2);
      }
    }
    return null;
  }
  startClimb(ledge, ux, uz) {
    const p = this.miner.pos;
    const up = Math.max(0.2, ledge.y - p.y);
    this.action = { kind: 'climb', t: 0, from: p.clone(), to: ledge.clone(), up, dur: 0.35 + up * 0.55, ux, uz };
    this.miner.play('ClimbUp_1m_RM', 0.15, 1.1);
    this.miner.acts.ClimbUp_1m_RM?.setLoop(THREE.LoopRepeat);
    this.face(ledge);
    this.vy = 0;
    this.audio.sample?.('rummage', { gain: 0.2, rate: 0.8 });
  }
  updateClimb(a, dt) {
    const p = this.miner.pos;
    a.t += dt;
    const k = Math.min(1, a.t / a.dur);
    // rise up the face first (hugging the wall), then haul over the lip onto the ledge
    const rise = Math.min(1, k / 0.8), over = Math.max(0, (k - 0.8) / 0.2);
    p.y = a.from.y + (a.to.y - a.from.y) * (rise * rise * (3 - 2 * rise));
    p.x = a.from.x + (a.to.x - a.from.x) * (0.15 * rise + 0.85 * over);
    p.z = a.from.z + (a.to.z - a.from.z) * (0.15 * rise + 0.85 * over);
    if (Math.random() < dt * 3) this.audio.step(true);
    if (k >= 1) { p.copy(a.to); this.action = null; this.miner.play('idle', 0.2); this.S.stats.climbs = (this.S.stats.climbs || 0) + 1; }
  }

  // ---------------------------------------------------------------- swinging the pick
  startSwing(C, onDone) {
    const w = this.world;
    // hardness of the rock we're about to hit (the most solid spot near C)
    let rock = w.rockIdAt(C.x, C.y, C.z);
    if (!rock || w.sample(C.x, C.y, C.z) < 0) {
      const toC = C.clone().sub(this.chest).normalize();
      for (let s = 0.3; s < 1.6; s += 0.2) { const q = this.chest.clone().addScaledVector(toC, s); if (w.sample(q.x, q.y, q.z) > 0) { rock = w.rockIdAt(q.x, q.y, q.z); break; } }
    }
    if (rock === 7 || C.y < BEDROCK_Y + 0.4) {
      if (this.goal?.player) this.ui.toast('Bedrock — even dynamite can\'t touch it');
      this.goal = null; this.tunnelDir.y = 0; return;
    }
    const hard = (ROCKS[rock] || ROCKS[2]).hard;
    let hits = Math.max(1, Math.min(14, Math.ceil(hard / this.power - 0.15)));
    if (this.goal?.out) hits = Math.min(hits, 2);   // digging for your life
    this.swing = { C, hits, done: 0, t: 0, hit: false, onDone, hard, rock: rock || 2 };
    this.face(C);
    this.miner.restart('Chop_Tree', 0.12, this.speed);
    this.S.tut = Math.max(this.S.tut, 1);
  }
  updateSwing(dt) {
    const s = this.swing, m = this.miner, dur = m.swingDur;
    s.t += dt * this.speed;
    this.face(s.C, dt);
    if (!s.hit && s.t >= m.impact * dur) { s.hit = true; this.hit(s); }
    if (s.t >= dur * 0.9) {
      if (s.done < s.hits) { s.t = 0; s.hit = false; m.restart('Chop_Tree', 0.08, this.speed); }
      else { this.swing = null; s.onDone && s.onDone(); }
    }
  }
  hit(s) {
    const w = this.world;
    s.done++;
    const R = this.radius, r = R * (0.42 + 0.58 * s.done / s.hits);
    const res = w.carve(s.C, r, s.done === s.hits);
    if (s.done === 1) this.lastVol = 0;
    this.lastVol += res.vol;
    // where the point actually struck (first rock along the line from the chest)
    const dir = s.C.clone().sub(this.chest); const L = dir.length(); dir.normalize();
    let fp = s.C.clone();
    for (let t = 0.2; t < L + 0.8; t += 0.1) { const q = this.chest.clone().addScaledVector(dir, t); if (w.sample(q.x, q.y, q.z) > -0.05) { fp = q; break; } }
    const rk = ROCKS[s.rock] || ROCKS[2];
    this.fx.hit(fp, dir.clone().negate(), rk.color, s.hard);
    this.audio.pickHit(s.hard, this.S.pick === 'hammer');
    if (res.vol > 0.3) this.audio.rubble(res.vol / 3);
    this.fx.shake = Math.max(this.fx.shake, 0.06);
    const pay = Math.round(res.pay * 0.1 * (1 + 0.3 * this.lv('rubble')) * (1 + 0.5 * this.S.level) * 10) / 10;
    if (pay > 0) { this.payAcc = (this.payAcc || 0) + pay; }
    if (s.done === s.hits) {
      this.S.stats.digs++;
      const whole = Math.floor(this.payAcc || 0);
      if (whole > 0) { this.payAcc -= whole; this.earn(whole, fp); }
      this.collectAround(s.C, r + 0.4);
    }
  }
  collectAround(C, r, blast = false) {
    for (const d of this.depositsNear(C, r + 0.4)) {
      if (d.pos.distanceTo(C) <= r) this.collect(d, blast);
    }
  }
  collect(d, blast = false) {
    if (d.taken) return;
    d.taken = true; this.S.takenD.push(d.id);
    this.ores.hide(d);
    let qty = d.qty;
    for (let i = 0; i < d.qty; i++) if (Math.random() < 0.08 * this.lv('luck')) qty++;
    const it = d.item;
    const obj = this.ores.looseCopy(d);
    obj.position.set(0, 0, 0);
    // re-centre the copy on the deposit so it flies as one cluster
    const cen = d.pos.clone(); obj.children.forEach(ch => ch.position.sub(cen)); obj.position.copy(cen);
    this.fx.sparkle(d.pos, it.color, 10 + qty * 4);
    this.fx.fly(obj, () => this.chest, () => {
      this.addItem(it.id, qty);
      this.S.stats.finds += qty;
      this.audio.find(it.rarity);
      this.fx.text(this.chest.clone().add(new THREE.Vector3(0, 0.9, 0)), `+${qty} ${it.name}`, 'r-' + it.rarity);
      this.ui.feed(it, qty);
      if (['rare', 'epic', 'legendary'].includes(it.rarity)) this.ui.banner(it, qty);
    });
  }

  // ---------------------------------------------------------------- one-off actions
  updateAction(dt) {
    const a = this.action;
    if (a.kind === 'climb') { this.updateClimb(a, dt); return; }
    a.t += dt;
    if (a.kind === 'pickup') {
      if (a.t > 0.75 && !a.done) {
        a.done = true;
        const r = a.rel; r.taken = true; this.S.takenR.push(r.id);
        const obj = this.relicObjs[r.id]; if (obj) obj.visible = false;
        this.audio.pickup(); this.audio.find(r.relic.rarity);
        this.addItem(r.relic.id, 1); this.S.stats.finds++;
        this.fx.text(this.chest.clone().add(new THREE.Vector3(0, 0.9, 0)), `+ ${r.relic.name}`, 'r-' + r.relic.rarity);
        this.ui.feed(r.relic, 1);
        this.ui.banner(r.relic, 1, true);
      }
      if (a.t > 1.5) this.action = null;
    } else if (a.kind === 'plant') {
      if (a.t > 1.0 && !a.done) {
        a.done = true;
        this.S.dyn--; this.ui.dyn();
        this.dyn = { state: 'lit', t: 0, P: a.P.clone().addScaledVector(a.dir, -0.15), fuse: 3.6 };
        this.placeStick(this.dyn.P);
        this.audio.fuseStart();
        // run back the way we came until we're well clear
        const need = this.blastR + 4;
        let dest = null;
        for (let i = this.trail.length - 1; i >= 0; i--) if (this.trail[i].distanceTo(this.dyn.P) > need) { dest = this.trail[i]; break; }
        if (!dest) { const away = this.miner.pos.clone().sub(this.dyn.P); away.y = 0; away.normalize().multiplyScalar(need); dest = this.miner.pos.clone().add(away); }
        this.flee = { dest, idx: this.trail.length - 1 };
      }
      if (a.t > 1.2) this.action = { kind: 'flee', t: 0 };
    } else if (a.kind === 'flee') {
      // follow the breadcrumbs back
      const f = this.flee;
      let tgt = f.dest;
      while (f.idx >= 0 && this.trail[f.idx] && this.trail[f.idx].distanceTo(this.miner.pos) < 0.7 && this.trail[f.idx] !== f.dest) f.idx--;
      if (f.idx >= 0 && this.trail[f.idx]) tgt = this.trail[f.idx];
      const far = this.miner.pos.distanceTo(this.dyn?.P || this.miner.pos) > this.blastR + 3.5;
      if (!far && a.t < 4) this.walkTo(tgt, dt, 0.2, true);
      else { this.miner.play('idle', 0.3); this.face(this.dyn?.P || tgt, dt); }
      if (!this.dyn || this.dyn.state === 'idle') { this.action = null; this.flee = null; }
    } else if (a.kind === 'cheer') {
      if (a.t > 1.6) this.action = null;
    }
  }
  placeStick(P) {
    if (!this.stick) {
      const g = new THREE.Group();
      const red = new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.6 });
      for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 10), red); c.position.set((i - 1) * 0.062, 0, 0); c.castShadow = true; g.add(c); }
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.065), new THREE.MeshStandardMaterial({ color: 0x222222 })); g.add(band);
      const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.18, 4), new THREE.MeshStandardMaterial({ color: 0xd8d0b0 })); fuse.position.y = 0.2; g.add(fuse);
      this.stick = g; this.scene.add(g);
      this.stickLight = new THREE.PointLight(0xffa040, 0, 4, 2); g.add(this.stickLight); this.stickLight.position.y = 0.3;
    }
    this.stick.visible = true; this.stick.position.copy(P);
    this.stick.rotation.set((Math.random() - 0.5) * 0.4, Math.random() * 6, 0.3);
  }
  updateDynamite(dt) {
    const d = this.dyn;
    if (d.state !== 'lit') return;
    d.t += dt;
    const tip = this.stick.localToWorld(new THREE.Vector3(0, 0.3 - 0.15 * (d.t / d.fuse), 0));
    this.fx.fuse(tip);
    this.stickLight.intensity = 1.5 + Math.random() * 1.5;
    if (d.t >= d.fuse) this.explode(d.P);
  }
  explode(P) {
    const r = this.blastR;
    this.stick.visible = false; this.stickLight.intensity = 0;
    this.dyn.state = 'idle';
    const res = this.world.carve(P, r);
    this.S.stats.blasts++;
    this.fx.boom(P, r);
    this.audio.boom(this.miner.pos.distanceTo(P));
    const pay = Math.round(res.pay * 0.06 * 1.5 * (1 + 0.3 * this.lv('rubble')) * (1 + 0.5 * this.S.level));
    this.earn(pay, P.clone().add(new THREE.Vector3(0, 1, 0)));
    // everything inside the blast is yours (a little further out too: it's shaken loose)
    this.collectAround(P, r + 0.6, true);
    // too close? get knocked on your backside
    if (this.miner.pos.distanceTo(P) < r + 1.5) { this.miner.restart('Hit_Knockback', 0.1); this.action = { kind: 'cheer', t: 0 }; }
    this.dyn = null;
  }

  // ---------------------------------------------------------------- saving
  save(force = false) {
    if (this.nosave && !force) return;
    const S = this.S;
    S.lastSave = Date.now(); S.hour = this.hourRef ? this.hourRef() : S.hour;
    S.pos = [this.miner.pos.x, this.miner.pos.y, this.miner.pos.z];
    S.rate = this.rate();
    if (this.nosave) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { console.warn('save failed', e); }
  }
  rate() {   // money per second over the last 3 minutes
    const now = performance.now() / 1000;
    this.earnLog = this.earnLog.filter(([t]) => now - t < 180);
    if (!this.earnLog.length) return this.S.rate || 0;
    const span = Math.max(30, now - this.earnLog[0][0]);
    return this.earnLog.reduce((a, [, n]) => a + n, 0) / span;
  }
}
export function wipeSave() { try { localStorage.removeItem(SAVE_KEY); } catch { } }
