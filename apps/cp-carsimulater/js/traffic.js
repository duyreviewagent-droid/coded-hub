// Freeway traffic in both directions: IDM car following, MOBIL-style lane changes, police pursuit (Traffic.swift).
import * as THREE from '../three/three.module.js';
import { RNG, clamp, mix, rand } from './util.js';
import { XS } from './road.js';
import { K, KindInfo } from './vehicle.js';
import { TRAFFIC_COLOR_WEIGHTS, srgb } from './carmodel.js';

export class TrafficCar {
  constructor(rig, kind, dir, s, lane, v, desired, id) {
    this.rig = rig; this.kind = kind; this.dir = dir; this.s = s; this.lane = lane; this.toLane = lane;
    this.v = v; this.desired = desired; this.id = id;
    this.laneT = -1; this.laneDur = 4; this.signal = 0; this.signalT = 0; this.accel = 0;
    this.crashed = false; this.crashT = 0; this.vd = 0; this.yaw = 0; this.yawV = 0;
    this.lcTimer = rand(1, 6); this.honkCool = 0; this.hitCool = 0;
    this.burnT = -1; this.exploded = false; this.onFire = false;
    this.hopY = 0; this.hopV = 0; this.rollA = 0; this.rollV = 0;
    this.pursuit = false; this.pursuitT = 0;
    this.d = dir * XS.laneCenter(lane); this.lastD = this.d;
    this.length = rig.spec.fullLength; this.width = rig.spec.fullWidth;
    this.politeness = rand(0.2, 0.9);
  }
  get isPolice() { return this.kind === K.police; }
  occupies(l) {
    if (l === this.lane) return true;
    if (this.laneT >= 0 && l === this.toLane) return true;
    if (this.crashed || this.pursuit) return Math.abs(Math.abs(this.d) - XS.laneCenter(l)) < XS.laneW * 0.5 + this.width * 0.5;
    return false;
  }
}

export class Traffic {
  static laneSpeed = [33, 31, 29, 27];
  constructor(factory, world) {
    this.factory = factory; this.world = world;
    this.cars = []; this.rng = new RNG(99); this.nextId = 0; this.time = 0;
    this.honks = []; this.densityScale = 1;
    this.aheadOur = 750; this.behindOur = 320; this.aheadOpp = 700; this.behindOpp = 200;
    this.playerSiren = false; this.fx = null; this.cops = [];
  }

  pickKind(lane) {
    const r = this.rng;
    if (r.chance(0.04)) return K.police;
    if (lane <= 2 && r.chance(0.035)) return K.motorcycle;
    const x0 = r.float();
    if (lane >= 2 && x0 < 0.14) return K.semi;
    if (lane >= 1 && x0 < 0.2) return K.boxTruck;
    const cars = [[K.sedan, 30], [K.suv, 30], [K.hatch, 14], [K.pickup, 13], [K.van, 7], [K.coupe, 6]];
    let x = r.float() * 100;
    for (const [k, w] of cars) { x -= w; if (x <= 0) return k; }
    return K.sedan;
  }
  pickColor() {
    const w = TRAFFIC_COLOR_WEIGHTS;
    let x = this.rng.float() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) return i; }
    return 0;
  }

  spawn(dir, s, lane, v = null, forced = null) {
    let kind = forced ?? this.pickKind(lane);
    if (dir > 0 && lane === 0 && KindInfo.isTruck(kind)) kind = K.sedan;
    const r = this.rng;
    const rig = this.factory.make(kind, KindInfo.isTruck(kind) ? (r.chance(0.7) ? 0 : this.pickColor()) : this.pickColor());
    const base = Traffic.laneSpeed[lane] * (KindInfo.isTruck(kind) ? 0.9 : 1) * (kind === K.police ? 0.97 : 1);
    const desired = base * r.range(0.93, 1.1);
    const c = new TrafficCar(rig, kind, dir, s, lane, v ?? desired * r.range(0.92, 1.0), desired, this.nextId++);
    this.world.root.add(rig.node);
    this.cars.push(c);
    return c;
  }

  clear() { for (const c of this.cars) c.rig.node.removeFromParent(); this.cars = []; }

  fill(around, avoid = null) {
    const r = this.rng;
    for (const dir of [1, -1]) for (let lane = 0; lane < XS.lanes; lane++) {
      let p = around - (dir > 0 ? this.behindOur : this.behindOpp) + r.range(0, 40);
      const end = around + (dir > 0 ? this.aheadOur : this.aheadOpp);
      while (p < end) {
        let ok = true;
        if (avoid && dir > 0 && Math.abs(p - avoid[0]) < 30 && Math.abs(XS.laneCenter(lane) - avoid[1]) < 3) ok = false;
        if (ok) this.spawn(dir, p, lane);
        p += this.gap(lane, dir);
      }
    }
  }
  gap(lane, dir) { const base = dir > 0 ? 95 : 120; return (base * this.rng.range(0.45, 1.6) + 20) / this.densityScale; }

  leader(c, l, player) {
    let best = 1e9, bv = 0, isPlayer = false;
    const sgn = c.dir;
    for (const o of this.cars) {
      if (o === c || o.dir !== c.dir || !o.occupies(l)) continue;
      const ds = (o.s - c.s) * sgn;
      if (ds <= 0) continue;
      const g = ds - (o.length + c.length) / 2;
      if (g < best) { best = g; bv = o.v; }
    }
    if (c.dir > 0) {
      const lc = XS.laneCenter(l);
      if (Math.abs(player.d - lc) < XS.laneW * 0.5 + 0.9) {
        const ds = player.s - c.s;
        if (ds > 0) { const g = ds - (player.len + c.length) / 2; if (g < best) { best = g; bv = player.v; isPlayer = true; } }
      }
    }
    return [best, bv, isPlayer];
  }
  follower(l, s, len, dir, c, player) {
    let best = 1e9, bv = 0;
    for (const o of this.cars) {
      if (o === c || o.dir !== dir || !o.occupies(l)) continue;
      const ds = (s - o.s) * dir;
      if (ds <= 0) continue;
      const g = ds - (o.length + len) / 2;
      if (g < best) { best = g; bv = o.v; }
    }
    if (dir > 0 && Math.abs(player.d - XS.laneCenter(l)) < XS.laneW * 0.5 + 0.9) {
      const ds = s - player.s;
      if (ds > 0) { const g = ds - (player.len + len) / 2; if (g < best) { best = g; bv = player.v; } }
    }
    return [best, bv];
  }
  idm(v, v0, gap, dv, truck) {
    const aMax = truck ? 0.9 : 1.6, bComf = truck ? 1.6 : 2.2, T = truck ? 1.8 : 1.35, s0 = 3;
    const sStar = s0 + Math.max(0, v * T + v * dv / (2 * Math.sqrt(aMax * bComf)));
    const free = 1 - Math.pow(Math.max(0, v) / Math.max(v0, 0.1), 4);
    const g = Math.max(gap, 0.5);
    return aMax * (free - (sStar / g) * (sStar / g));
  }

  update(dt, player, playerS) {
    this.time += dt;
    this.cops = this.cars.filter(c => c.pursuit && !c.crashed);
    for (const c of this.cars) {
      c.honkCool -= dt; c.hitCool -= dt;
      if (c.crashed) {
        c.crashT += dt;
        c.v = Math.max(0, c.v - 6 * dt);
        c.vd *= Math.max(0, 1 - dt * 1.5);
        c.yawV *= Math.max(0, 1 - dt * 2);
        c.yaw += c.yawV * dt;
        c.d += c.vd * dt;
        c.d = clamp(Math.abs(c.d), XS.paveIn + c.width / 2, XS.paveOut - c.width / 2) * (c.d < 0 ? -1 : 1);
        if (c.dir > 0) c.lane = Math.max(0, Math.min(3, XS.lane(c.d)));
        c.s += c.v * dt * c.dir;
        continue;
      }
      if (c.pursuit) { this.pursue(c, dt, player); continue; }
      const truck = KindInfo.isTruck(c.kind);
      const [g, lv, isPlayer] = this.leader(c, c.lane, player);
      let acc = this.idm(c.v, c.desired, g, c.v - lv, truck);
      if (c.laneT >= 0) {
        const [g2, lv2, p2] = this.leader(c, c.toLane, player);
        const acc2 = this.idm(c.v, c.desired, g2, c.v - lv2, truck);
        if (acc2 < acc) acc = acc2;
        if (p2 && acc2 < -4 && c.honkCool <= 0) { this.honks.push([c, truck]); c.honkCool = 6; }
      }
      acc = Math.max(acc, -9);
      if (isPlayer && acc < -3.5 && c.honkCool <= 0 && c.v > 8) { this.honks.push([c, truck]); c.honkCool = 6; }
      c.accel = acc;
      c.v = Math.max(0, c.v + acc * dt);
      c.s += c.v * dt * c.dir;
      if (c.dir > 0) {
        if (c.laneT >= 0) {
          if (c.signalT > 0) c.signalT -= dt;
          else { c.laneT += dt / c.laneDur; if (c.laneT >= 1) { c.lane = c.toLane; c.laneT = -1; c.signalT = 0.6; } }
        } else {
          if (c.signalT > 0) { c.signalT -= dt; if (c.signalT <= 0) c.signal = 0; }
          c.lcTimer -= dt;
          if (!c.isPolice && (this.cops.some(o => o.s < c.s && c.s - o.s < 90 && Math.abs(o.d - c.d) < 3) ||
              (this.playerSiren && player.s < c.s && c.s - player.s < 90 && Math.abs(player.d - c.d) < 3))) {
            c.desired = Math.min(c.desired, Traffic.laneSpeed[c.lane] * 0.8);
            if (c.lcTimer > 0.4) c.lcTimer = 0.4;
          }
          if (c.lcTimer <= 0) { c.lcTimer = this.rng.range(1.5, 4.5); this.considerLaneChange(c, g, lv, player); }
        }
        const a = XS.laneCenter(c.lane);
        if (c.laneT >= 0 && c.signalT <= 0) { const t = c.laneT, e = t * t * (3 - 2 * t); c.d = mix(a, XS.laneCenter(c.toLane), e); }
        else if (c.laneT < 0) c.d += (a - c.d) * Math.min(1, dt * 2);
      } else c.d = -XS.laneCenter(c.lane);
    }
    // despawn & spawn
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i];
      const rel = c.s - playerS;
      let far = c.dir > 0 ? (rel > this.aheadOur + 120 || rel < -this.behindOur - 80) : (rel > this.aheadOpp + 150 || rel < -this.behindOpp - 100);
      if (c.pursuit && Math.abs(rel) < 900) far = false;
      if (far || (c.crashed && c.crashT > 90 && Math.abs(rel) > 150)) { c.rig.node.removeFromParent(); this.cars.splice(i, 1); }
    }
    this.replenish(playerS, player.v);
  }

  pursue(c, dt, player) {
    c.pursuitT += dt; c.laneT = -1; c.signal = 0;
    const gap = (player.s - c.s) - (player.len + c.length) / 2;
    let want = clamp(player.v + clamp((gap - 8) * 0.7, -14, 24), 0, 64);
    let td = player.d;
    if (gap < 6) {
      const pl = Math.max(0, Math.min(XS.lanes - 1, XS.lane(player.d)));
      const away = pl === 0 ? 1 : (pl === XS.lanes - 1 ? pl - 1 : (c.d > player.d ? pl + 1 : pl - 1));
      td = Math.abs(c.d - player.d) > 2.6 ? c.d : XS.laneCenter(away);
      want = Math.max(0, player.v - 5);
    }
    const myLane = Math.max(0, Math.min(XS.lanes - 1, XS.lane(c.d)));
    const [g, lv, isP] = this.leader(c, myLane, player);
    if (!isP && g < 35 && lv < c.v - 1) {
      let best = myLane, bestGap = g;
      for (const l of [myLane - 1, myLane + 1]) {
        if (l < 0 || l >= XS.lanes) continue;
        const [gl] = this.leader(c, l, player);
        if (gl > bestGap + 5) { best = l; bestGap = gl; }
      }
      if (best !== myLane) td = XS.laneCenter(best);
      else if (g < 14) td = myLane === XS.lanes - 1 ? XS.rightEdge + 1.4 : XS.leftEdge - 0.4;
      if (bestGap < 12) want = Math.min(want, lv);
    }
    if (gap < 30 && Math.abs(player.d - c.d) > 2 && gap > 0) want = Math.min(want, player.v + 3);
    const a = clamp((want - c.v) * 1.6, -8.5, 6);
    c.accel = a;
    c.v = Math.max(0, c.v + a * dt);
    td = clamp(td, XS.paveIn + 1.1, XS.paveOut - 1.1);
    c.d += clamp(td - c.d, -3.4 * dt, 3.4 * dt);
    c.lane = Math.max(0, Math.min(XS.lanes - 1, XS.lane(c.d)));
    c.s += c.v * dt;
  }

  dispatchCop(playerS, playerV) {
    const c = this.spawn(1, Math.max(10, playerS - 320), 1, Math.max(35, playerV + 8), K.police);
    c.pursuit = true;
    return c;
  }

  considerLaneChange(c, curGap, curLeaderV, player) {
    const truck = KindInfo.isTruck(c.kind);
    let wantLeft = false, wantRight = false;
    const blockedAhead = curGap < 25 + c.v * 1.4;
    if (curGap < 100 && curLeaderV < c.desired - 2.5 && c.lane > (truck ? 1 : 0)) wantLeft = true;
    if (curGap < 12 && curLeaderV < 3 && c.lane > 0) wantLeft = true;
    if (c.lane < XS.lanes - 1 && !blockedAhead) {
      const [gr, vr] = this.leader(c, c.lane + 1, player);
      if (gr > 150 || vr > c.desired - 1) wantRight = this.rng.chance(0.35 * c.politeness + 0.1);
    }
    if (curGap < 12 && curLeaderV < 3 && c.lane < XS.lanes - 1 && !wantLeft) wantRight = true;
    if (!wantLeft && !wantRight) return;
    const target = wantLeft ? c.lane - 1 : c.lane + 1;
    const [ga, va] = this.leader(c, target, player);
    const [gb, vb] = this.follower(target, c.s, c.length, c.dir, c, player);
    const needAhead = Math.max(10, c.v * 0.9 + Math.max(0, c.v - va) * 2.5);
    const needBehind = Math.max(10, vb * 1.0 + Math.max(0, vb - c.v) * 3);
    if (wantLeft && ga < curGap + 15 && va <= curLeaderV + 1 && curLeaderV > 3) return;
    if (ga > needAhead && gb > needBehind) {
      c.toLane = target; c.laneT = 0;
      c.laneDur = this.rng.range(3.2, 5.5) * (truck ? 1.4 : 1);
      c.signal = target < c.lane ? -1 : 1;
      c.signalT = this.rng.range(1.2, 2.6);
    }
  }

  replenish(playerS, playerV) {
    const r = this.rng;
    for (const dir of [1, -1]) for (let lane = 0; lane < XS.lanes; lane++) {
      const inLane = this.cars.filter(c => c.dir === dir && (c.lane === lane || (c.laneT >= 0 && c.toLane === lane)));
      const win = dir > 0 ? this.aheadOur + this.behindOur : this.aheadOpp + this.behindOpp;
      const target = Math.floor(win / (dir > 0 ? 95 : 120) * this.densityScale);
      if (inLane.length >= target) continue;
      const laneV = Traffic.laneSpeed[lane];
      const cand = [];
      if (dir > 0) {
        cand.push(playerS + this.aheadOur + r.range(0, 60));
        if (playerV < laneV + 2) cand.push(playerS - this.behindOur - r.range(0, 40));
      } else cand.push(playerS + this.aheadOpp + r.range(0, 80));
      const s = r.pick(cand);
      if (s < 5) continue;
      if (!inLane.some(c => Math.abs(c.s - s) < 45)) this.spawn(dir, s, lane);
    }
  }

  syncNodes(dt, night) {
    const blink = this.time % 0.72 < 0.4;
    const road = this.world.road;
    const r = {};
    for (const c of this.cars) {
      road.at(c.s, r);
      const n = c.rig.node;
      this.world.pos(c.s + c.rig.spec.boxCenterZ * c.dir, c.d, 0, n.position);
      const dd = (c.d - c.lastD) / Math.max(dt, 1e-4);
      c.lastD = c.d;
      let h = r.heading + (c.dir < 0 ? Math.PI : 0);
      h += Math.atan2(dd * c.dir, Math.max(c.v, 1)) * (c.crashed ? 0 : 1) + c.yaw;
      const grade = road.grade(c.s) * c.dir, bank = r.bank * c.dir;
      _q1.setFromAxisAngle(_Y, -h); _q2.setFromAxisAngle(_X, Math.atan(grade)); _q3.setFromAxisAngle(_Z, -Math.atan(bank));
      n.quaternion.copy(_q1).multiply(_q2).multiply(_q3);
      if (c.hopY > 0 || c.hopV > 0) {
        c.hopV -= 9.8 * dt; c.hopY += c.hopV * dt; c.rollA += c.rollV * dt;
        if (c.hopY <= 0) { c.hopY = 0; if (c.hopV < -2.5) { c.hopV = -c.hopV * 0.3; c.rollV *= 0.5; } else { c.hopV = 0; c.rollV = 0; } }
      } else if (c.rollA !== 0) {
        const target = Math.round(c.rollA / Math.PI) * Math.PI;
        c.rollA += (target - c.rollA) * Math.min(1, dt * 6);
        if (Math.abs(target - c.rollA) < 1e-3) c.rollA = target === 0 ? 0 : target;
      }
      if (c.rollA !== 0) n.quaternion.multiply(_q1.setFromAxisAngle(_Z, c.rollA));
      const lift = Math.abs(Math.sin(c.rollA)) * c.width * 0.5 + (Math.cos(c.rollA) < -0.5 ? c.rig.spec.roofH : 0);
      n.position.y += c.hopY + lift;
      const pitch = clamp(c.accel * 0.004, -0.03, 0.02);
      c.rig.body.rotation.x = -pitch;
      c.rig.roll(c.v * dt, 0);
      c.rig.setBrake(c.accel < -0.6 || c.v < 0.5);
      const hazard = c.crashed && !c.exploded;
      c.rig.setSignals(hazard ? blink : (c.signal < 0 && blink), hazard ? blink : (c.signal > 0 && blink));
      if (c.isPolice) {
        const on = c.pursuit && !c.exploded;
        const ph = Math.floor(this.time / 0.11) % 4;
        const redOn = on && (ph === 0 || ph === 2), blueOn = on && (ph === 1 || ph === 3);
        for (const m of c.rig.flashR) m.visible = redOn;
        for (const m of c.rig.flashB) m.visible = blueOn;
        if (on && this.fx) {
          const p = n.position.clone(); p.y += c.rig.spec.roofH + 0.4;
          this.fx.lightRequests.push({ pos: p, color: redOn ? RED : BLUE, intensity: night ? 60 : 25, range: 22 });
        }
      }
    }
  }
}
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1);
const RED = srgb(1, 0.1, 0.1), BLUE = srgb(0.2, 0.35, 1);
