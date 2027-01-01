// The player's platypus and the wild platypuses sharing the creek.
import * as THREE from 'three';
import { Platypus } from './platypus.js';
import { WATER_Y } from './world.js';

const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), E1 = new THREE.Euler();
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// body colliders in model space [z, y, r, surfaceClearance]
const BODY = [[0.215, 0.0, 0.014, 0.004], [0.16, 0.004, 0.032, 0.012], [0.07, 0.0, 0.047, 0.022], [-0.03, 0.0, 0.056, 0.028], [-0.13, 0.004, 0.038, 0.02], [-0.21, 0.004, 0.022, 0.006]];
export const MAX_SPEED = 0.95;   // m/s — a platypus cruises ~0.4, bursts to ~1

export class Player {
  constructor(scene, world, shells = 6) {
    this.world = world;
    this.model = new Platypus({ shells, male: true });
    scene.add(this.model.group);
    this.pos = this.model.group.position; this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.roll = 0; this.speed = 0;
    this.biteClock = -1; this.biteCd = 0; this.lastTurn = 0; this.contact = null;
    this.strokeAcc = 0; this.surfaced = false; this.onBed = false;
  }
  reset(p, yaw = 0) { this.pos.copy(p); this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = 0; this.roll = 0; this.biteClock = -1; this.biteCd = 0; this.applyPose(); }
  applyPose() { this.model.group.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ'); }
  forward(out = new THREE.Vector3()) { return out.set(0, 0, 1).applyEuler(E1.set(this.pitch, this.yaw, 0, 'YXZ')); }

  /** input: {f, s, u} each -1..1 (forward/strafe/up) in camera frame. */
  update(dt, input, camFwd, camRight, mult, audio) {
    const w = this.world;
    // desired velocity: swim where the camera looks
    V1.set(0, 0, 0).addScaledVector(camFwd, input.f).addScaledVector(camRight, input.s);
    V1.y += input.u;
    const mag = V1.length();
    if (mag > 1) V1.divideScalar(mag);
    const active = mag > 0.05;
    const max = MAX_SPEED * mult * (input.slow ? 0.45 : 1);
    V1.multiplyScalar(max);
    const k = active ? 2.4 : 1.3;                     // water inertia
    this.vel.lerp(V1, 1 - Math.exp(-dt * k));
    if (!active) this.vel.y += (0.035 - this.vel.y) * (1 - Math.exp(-dt * 0.8));   // buoyant: drifts up when idle
    // integrate + collide
    const prev = V2.copy(this.pos);
    this.pos.addScaledVector(this.vel, dt);
    this.applyPose();
    this.contact = null; let worst = 0;
    Q1.setFromEuler(E1.set(this.pitch, this.yaw, this.roll, 'YXZ'));
    for (const [z, y, r, sc] of BODY) {
      // each body sphere from the CURRENT position (earlier spheres may already have pushed us)
      const p = V3.set(0, y, z).applyQuaternion(Q1).add(this.pos);
      const before = p.clone();
      const R = w.resolve(p, r, { surface: sc });
      if (R.hit || p.distanceToSquared(before) > 0) {
        this.pos.add(p.sub(before));
        if (R.hit && R.depth > worst) { worst = R.depth; this.contact = { n: R.n.clone(), what: R.what }; }
      }
    }
    // impacts: remove velocity into what we hit; hard knocks hurt
    let impact = 0;
    if (this.contact) {
      const vn = -this.vel.dot(this.contact.n);
      if (vn > 0) { this.vel.addScaledVector(this.contact.n, vn); impact = vn; }
    }
    // never let a big step skip us through anything thin
    if (this.pos.distanceTo(prev) > 0.5) this.pos.copy(prev);
    this.speed = this.vel.length();
    this.surfaced = this.pos.y > WATER_Y - 0.045;
    const bed = w.bedY(this.pos.x, this.pos.z);
    this.onBed = this.pos.y - bed < 0.085;
    // orientation follows the swim direction
    const h = Math.hypot(this.vel.x, this.vel.z);
    let tYaw = this.yaw, tPitch = this.pitch;
    if (this.speed > 0.06) { tYaw = Math.atan2(this.vel.x, this.vel.z); tPitch = THREE.MathUtils.clamp(-Math.atan2(this.vel.y, Math.max(h, 0.02)), -1.25, 1.25); if (h < 0.05) tYaw = this.yaw; }
    else if (this.onBed) { const n = w.terrain.normal(this.pos.x, this.pos.z, V3); tPitch = Math.atan2(n.x * Math.sin(this.yaw) + n.z * Math.cos(this.yaw), n.y); }
    else tPitch = 0;
    if (this.surfaced && this.vel.y >= -0.05) tPitch = Math.min(tPitch, 0.05) * 0.3;
    // nearing the surface a platypus levels out to float with its back and bill just out of the water
    if (tPitch < 0 && this.pos.y > WATER_Y - 0.4) tPitch *= THREE.MathUtils.clamp((WATER_Y - this.pos.y - 0.06) / 0.34, 0, 1);
    if (this.pos.y > WATER_Y - 0.05 && this.vel.y > 0) this.vel.y *= Math.pow(0.5, dt * 60);
    const dy = wrap(tYaw - this.yaw), turnMax = 3.2 * dt;
    const turn = THREE.MathUtils.clamp(dy, -turnMax, turnMax);
    this.yaw = wrap(this.yaw + turn);
    const dp = tPitch - this.pitch;
    this.pitch += THREE.MathUtils.clamp(dp, -2.4 * dt, 2.4 * dt);
    this.lastTurn = turn / Math.max(dt, 1e-3);
    this.roll += (THREE.MathUtils.clamp(-this.lastTurn * 0.12 * Math.min(1, this.speed * 2), -0.5, 0.5) - this.roll) * (1 - Math.exp(-dt * 5));
    this.applyPose();
    // animation
    const effort = active ? Math.min(1, 0.35 + this.speed / MAX_SPEED) : Math.min(0.3, this.speed * 2);
    const foraging = this.onBed && this.speed < 0.35 && !this.surfaced;
    // foraging: the bill skims the bottom — dip the head until the tip is ~1 cm off the gravel
    if (foraging || this.onBed) {
      const tip = this.model.billTip(V3), gap = tip.y - w.bedY(tip.x, tip.z);
      this.dip = THREE.MathUtils.clamp((this.dip || 0) + (gap - 0.012) * dt * 9, -0.2, 0.6);
    } else this.dip = (this.dip || 0) * (1 - Math.min(1, dt * 4));
    let look = foraging ? Math.sin(performance.now() * 0.006) * 0.55 : 0, headDown = this.dip;
    if (this.biteClock >= 0) { look = this.biteLook; headDown = this.biteHead; }   // hold the pose the strike was aimed from
    if (this.biteClock >= 0 && this.biteTarget) this.aimReach();
    this.model.animate(dt, { stroke: effort, turn: this.lastTurn, pitchRate: dp / Math.max(dt, 1e-3) * 0.2, eyes: this.surfaced ? 1 : 0,
      look, headDown, brake: input.f < -0.3, reach: this.biteClock >= 0 ? this.reach : null });
    this.curLook = look; this.curHead = headDown;
    // a stroke sound on each power stroke
    this.strokeAcc += dt * (1.2 + effort * 5.5);
    if (this.strokeAcc > Math.PI && active) { this.strokeAcc -= Math.PI; audio && audio.stroke(effort, 0); if (Math.random() < 0.3) audio && audio.bubble(0.006 + Math.random() * 0.006, 0, 0.03); }
    else if (this.strokeAcc > Math.PI) this.strokeAcc -= Math.PI;
    // bite timing
    this.biteCd = Math.max(0, this.biteCd - dt);
    if (this.biteClock >= 0) { this.biteLast = this.biteClock; this.biteClock += dt; if (this.biteClock > 0.3) this.biteClock = -1; }
    return impact;
  }
  /** target: () => world point the electric sense locked on to (or null). The neck darts the bill onto it. */
  startBite(target) {
    if (this.biteCd > 0) return false;
    this.biteCd = 0.42; this.biteClock = 0; this.biteLast = 0; this.biteDone = false; this.model.bite();
    this.biteLook = this.curLook || 0; this.biteHead = this.curHead || 0;
    this.biteTarget = target || null;
    this.reach = new THREE.Vector3();
    if (!target && this.onBed) this.reach.set(0, -0.03, 0.01);   // nothing sensed: scrape the bottom
    // a platypus brakes and darts its head: kill most momentum, lunge a little towards the prey
    this.vel.multiplyScalar(0.35);
    if (target) { const t = target(); if (t) { const d = t.clone().sub(this.model.billTip(new THREE.Vector3())); const L = d.length(); this.vel.addScaledVector(d.divideScalar(L || 1), Math.min(0.75, 0.2 + L * 3)); } }
    return true;
  }
  /** aim the strike: offset (body space) that puts the bill tip on the target */
  aimReach() {
    const t0 = this.biteTarget && this.biteTarget();
    if (!t0) return;
    this.model.group.updateMatrixWorld(true);
    const q = this.model.group.getWorldQuaternion(Q1);
    const k = this.model.lastBiteK || 0, s = this.model.scale;
    const tipNow = this.model.billTip(V3);
    const rest = tipNow.sub(V2.copy(this.reach).multiplyScalar(k * s).applyQuaternion(q));    // where the tip would be without the strike
    const want = V2.copy(t0).sub(rest).applyQuaternion(q.invert()).divideScalar(s);
    if (want.length() > 0.09) want.setLength(0.09);
    this.reach.copy(want);
  }
  /** the bite reaches its full extent between 0.05 and 0.2 s; returns the two bite spheres */
  biteSpheres() {
    const tip = this.model.billTip(V1);
    const fwd = V2.set(0, 0, 1).transformDirection(this.model.bill.matrixWorld);
    const side = V3.set(1, 0, 0).transformDirection(this.model.bill.matrixWorld), B = this._bs || (this._bs = [0, 1, 2, 3].map(() => ({ c: new THREE.Vector3(), r: 0 })));
    B[0].c.copy(tip).addScaledVector(fwd, -0.007); B[0].r = 0.011;
    B[1].c.copy(tip).addScaledVector(fwd, -0.02).addScaledVector(side, 0.011); B[1].r = 0.011;
    B[2].c.copy(tip).addScaledVector(fwd, -0.02).addScaledVector(side, -0.011); B[2].r = 0.011;
    B[3].c.copy(tip).addScaledVector(fwd, -0.036); B[3].r = 0.012;
    return B;
  }
}

// ---------------------------------------------------------------- wild platypuses
export class Wild {
  constructor(scene, world, shells = 3, i = 0) {
    this.world = world; this.i = i;
    this.model = new Platypus({ shells, male: Math.random() < 0.5, scale: 0.88 + Math.random() * 0.22 });
    scene.add(this.model.group);
    this.pos = this.model.group.position; this.vel = new THREE.Vector3(); this.yaw = Math.random() * 6.28; this.pitch = 0;
    this.state = 'swim'; this.timer = 0; this.target = new THREE.Vector3(); this.speed = 0; this.chew = 0;
    const p = world.randomPoolPoint(1.2); p.y = Math.min(-0.3, p.y + 0.5 + Math.random()); this.pos.copy(p);
    this.pick();
  }
  pick() {
    const w = this.world, r = Math.random();
    if (r < 0.45) { this.state = 'forage'; const p = w.randomPoolPoint(0.8); this.target.set(p.x, p.y + 0.05, p.z); this.timer = 12 + Math.random() * 18; }
    else if (r < 0.7) { this.state = 'surface'; this.target.set(this.pos.x + (Math.random() - .5) * 3, WATER_Y - 0.03, this.pos.z + (Math.random() - .5) * 3); if (!w.inPool(this.target.x, this.target.z, 0.5)) this.target.set(this.pos.x, WATER_Y - 0.03, this.pos.z); this.timer = 6 + Math.random() * 8; }
    else { this.state = 'swim'; const p = w.randomPoolPoint(1); this.target.set(p.x, Math.min(-0.25, p.y + 0.3 + Math.random() * 1.2), p.z); this.timer = 10 + Math.random() * 10; }
  }
  update(dt, player, others, camPos) {
    const w = this.world, P = this.pos;
    const far = P.distanceTo(camPos) > 26;
    this.model.group.visible = !far;
    this.timer -= dt;
    let speed = this.state === 'forage' ? 0.18 : 0.45, look = 0, arrived = false;
    V1.subVectors(this.target, P);
    const dist = V1.length();
    if (this.state === 'forage' && dist < 0.25) {
      // root along the bottom: wander short hops, sweeping the bill
      if (Math.random() < dt * 0.6) { const a = this.yaw + (Math.random() - 0.5) * 1.6, d = 0.4 + Math.random() * 0.6; const x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d; if (w.inPool(x, z, 0.6)) this.target.set(x, w.bedY(x, z) + 0.05, z); }
      look = Math.sin(performance.now() * 0.005 + this.i) * 0.6; speed = 0.12;
      if (Math.random() < dt * 0.15) this.chew = 1.5;
    }
    if (this.state === 'surface' && dist < 0.1) { arrived = true; speed = 0; this.chew = 1; }
    if (this.timer <= 0 || (this.state === 'swim' && dist < 0.3)) this.pick();
    // keep a polite distance from the player and each other
    V2.set(0, 0, 0);
    const dp = P.distanceTo(player.pos);
    if (dp < 0.7) { V3.subVectors(P, player.pos).normalize().multiplyScalar((0.7 - dp) * 2.5); V2.add(V3); }
    for (const o of others) { if (o === this) continue; const d = P.distanceTo(o.pos); if (d < 0.5 && d > 1e-4) { V3.subVectors(P, o.pos).normalize().multiplyScalar((0.5 - d) * 2); V2.add(V3); } }
    const des = V1.lengthSq() > 1e-6 ? V1.normalize().multiplyScalar(arrived ? 0 : speed) : V1.set(0, 0, 0);
    des.add(V2);
    this.vel.lerp(des, 1 - Math.exp(-dt * 1.8));
    P.addScaledVector(this.vel, dt);
    // collide with the world using the same body spheres as the player
    this.model.group.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    Q1.setFromEuler(E1.set(this.pitch, this.yaw, 0, 'YXZ'));
    const s = this.model.scale;
    for (const [z, y, r, sc] of BODY) {
      const p = V3.set(0, y * s, z * s).applyQuaternion(Q1).add(P); const before = V1.copy(p);
      const R = w.resolve(p, r * s, { surface: sc * s, reeds: false });
      if (R.hit || p.y !== before.y) { P.add(p.sub(before)); if (this.state !== 'forage' || R.what !== 'bed') this.timer = Math.min(this.timer, 1.5); }
    }
    this.speed = this.vel.length();
    const h = Math.hypot(this.vel.x, this.vel.z);
    let turnRate = 0;
    if (this.speed > 0.04) {
      const ty = Math.atan2(this.vel.x, this.vel.z), d = wrap(ty - this.yaw), m = 2.5 * dt;
      const tr = THREE.MathUtils.clamp(d, -m, m); this.yaw = wrap(this.yaw + tr); turnRate = tr / Math.max(dt, 1e-3);
      const tp = THREE.MathUtils.clamp(-Math.atan2(this.vel.y, Math.max(h, 0.02)), -1.1, 1.1);
      this.pitch += (tp - this.pitch) * (1 - Math.exp(-dt * 3));
    } else this.pitch *= 1 - Math.min(1, dt * 2);
    const surf = P.y > WATER_Y - 0.05;
    if (surf) this.pitch *= Math.pow(0.9, dt * 60);
    this.model.group.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.chew = Math.max(0, this.chew - dt);
    if (this.chew > 0) this.model.chew = 0.2;
    if (!far) this.model.animate(dt, { stroke: Math.min(1, 0.2 + this.speed * 1.5), turn: turnRate, eyes: surf ? 1 : 0, look, headDown: this.state === 'forage' && dist < 0.3 ? 0.15 : 0 });
  }
}
