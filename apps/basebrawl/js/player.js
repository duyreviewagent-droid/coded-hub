// player.js — a fighter (human, CPU or someone online) and the movement physics everyone shares.
import * as THREE from 'three';
import { Avatar } from './avatar.js';
import { byId, freshSlot, STARTER } from './items.js';
import { GRAV } from './combat.js';

export const SLOTS = 5;
export const WALK = 5.2, SPRINT = 8.2, JUMP = 8.6, RADIUS = .38, HEIGHT = 1.8;

export class Player {
  constructor({ id, name, base, look, color, local = false, bot = null, human = false }) {
    Object.assign(this, { id, name, base, look, color, local, bot, human });
    this.avatar = new Avatar(look, name, color);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.onGround = false;
    this.aimPoint = new THREE.Vector3();
    this.kills = 0; this.deaths = 0; this.gold = 0; this.dmgDone = 0; this.coreDmg = 0;
    this.eliminated = false; this.place = 0;
    this.reset();
  }
  reset() {
    this.hp = 100; this.maxHp = 100; this.shield = 0; this.alive = true;
    this.slots = Array(SLOTS).fill(null); this.cur = 0;
    STARTER.forEach((id, i) => this.slots[i] = freshSlot(byId[id]));
    this.fireCd = 0; this.reloadT = 0; this.useT = 0; this.burst = 0; this.spin = 0;
    this.fx = { burn: 0, slow: 0, stun: 0, flash: 0, poison: 0, root: 0 };
    this.speedBuff = 0; this.jetpack = 0; this.jetFuel = 1; this.invis = 0; this.rage = 0; this.jumpBuff = 0; this.bubble = 0;
    this.spawnProt = 2.5; this.c4Detonate = false; this.inSmoke = 0; this.hurtT = 0;
    this.vel.set(0, 0, 0);
  }
  get item() { const s = this.slots[this.cur]; return s ? s.it : null; }
  // give an item: stacks with the same thing, else first empty slot, else replaces the held one (returns dropped)
  give(it) {
    const fresh = freshSlot(it);
    for (const s of this.slots) if (s && s.id === it.id) {
      if (it.type === 'gun') { s.ammo += it.reserve; return null; }
      if (it.type === 'beam') { s.fuel = it.fuel; return null; }
      if (s.count != null) { s.count += fresh.count || 1; if (it.what === 'c4') this.c4Detonate = false; return null; }
    }
    const e = this.slots.findIndex(s => !s);
    if (e >= 0) { this.slots[e] = fresh; return null; }
    const old = this.slots[this.cur]; this.slots[this.cur] = fresh; return old;
  }
}

// one physics step for P. input: { mx, mz (local move -1..1), jump (held), jumpEdge, sprint }
export function stepMove(P, input, dt, world, extras = {}) {
  const W = world;
  const fx = P.fx;
  let speed = input.sprint ? SPRINT : WALK;
  const it = P.item;
  if (it && it.slow) speed *= it.slow;
  if (it && it.type === 'gun' && it.spin && P.spin > 0) speed *= .7;
  if (P.useT > 0) speed *= .45;
  if (P.speedBuff > 0) speed *= 1.45;
  if (fx.slow > 0) speed *= .45;
  if (fx.root > 0 || fx.stun > 0) speed = 0;
  if (W.inWater(P.pos.x, P.pos.z, P.pos.y + .5)) speed *= .55;
  // desired velocity in world space
  const s = Math.sin(P.yaw), c = Math.cos(P.yaw);
  let mx = input.mx, mz = input.mz; const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  const wx = (s * mz - c * mx) * speed, wz = (c * mz + s * mx) * speed;
  const icy = W.def.ice && P.pos.y <= (W.def.water ?? -99) + .05 && W.ground(P.pos.x, P.pos.z) < W.def.water;
  const accel = P.onGround ? (icy ? 2.2 : 14) : 3.2;
  const k = Math.min(1, accel * dt);
  P.vel.x += (wx - P.vel.x) * k; P.vel.z += (wz - P.vel.z) * k;
  P.moving = ml > .1;
  // jump / jetpack
  if (input.jumpEdge && P.onGround && fx.root <= 0) { P.vel.y = JUMP * (P.jumpBuff > 0 ? 1.6 : 1); P.onGround = false; extras.onJump?.(P); }
  if (P.jetpack > 0 && input.jump && !P.onGround && P.jetFuel > 0) { P.vel.y = Math.min(P.vel.y + 40 * dt, 7); P.jetFuel -= dt * .35; P.jetting = true; } else P.jetting = false;
  if (P.onGround) P.jetFuel = Math.min(1, P.jetFuel + dt * .6);
  P.vel.y -= GRAV * dt * (P.jetting ? .3 : 1);
  if (P.vel.y < -40) P.vel.y = -40;
  // move horizontally in two halves to avoid tunnelling, then resolve against boxes
  const steps = Math.max(1, Math.ceil(Math.hypot(P.vel.x, P.vel.z) * dt / .3));
  for (let i = 0; i < steps; i++) {
    const ox = P.pos.x, oz = P.pos.z;
    P.pos.x += P.vel.x * dt / steps; P.pos.z += P.vel.z * dt / steps;
    // step up onto low things
    const sup = W.support(P.pos.x, P.pos.z, P.pos.y, RADIUS * .7);
    if (sup > P.pos.y && sup - P.pos.y <= .56 && P.vel.y <= .5) { P.pos.y = sup; }
    if (W.pushOut(P.pos, RADIUS, HEIGHT)) {
      // kill the velocity into the wall
      const dx = P.pos.x - ox, dz = P.pos.z - oz, want = Math.hypot(P.vel.x, P.vel.z) * dt / steps;
      if (Math.hypot(dx, dz) < want * .5) { P.vel.x *= .5; P.vel.z *= .5; }
      P.blockedT = (P.blockedT || 0) + dt / steps;
    } else P.blockedT = 0;
  }
  // vertical
  P.pos.y += P.vel.y * dt;
  const ceil = W.ceiling(P.pos.x, P.pos.z, P.pos.y + .2, RADIUS * .7);
  if (P.vel.y > 0 && P.pos.y + HEIGHT > ceil) { P.pos.y = ceil - HEIGHT; P.vel.y = 0; }
  const floor = W.support(P.pos.x, P.pos.z, P.pos.y + Math.max(0, -P.vel.y * dt), RADIUS * .7);
  const wasAir = !P.onGround, fallV = P.vel.y;
  if (P.pos.y <= floor + .02) {
    P.pos.y = floor;
    if (P.vel.y < 0) { if (wasAir) extras.onLand?.(P, fallV); P.vel.y = 0; }
    P.onGround = true;
  } else if (P.pos.y > floor + .15) P.onGround = false;
  if (P.onGround && !icy) { const f = Math.max(0, 1 - 4 * dt); if (!P.moving) { P.vel.x *= f; P.vel.z *= f; } }
  // water: float up a bit
  if (W.inWater(P.pos.x, P.pos.z, P.pos.y + 1.2)) { P.vel.y = Math.max(P.vel.y, -2); P.vel.y += 30 * dt; if (P.pos.y > W.def.water - 1.1) P.vel.y = Math.min(P.vel.y, 0); }
  if (P.pos.y < -30) { P.pos.y = W.ground(P.pos.x, P.pos.z) + 2; P.vel.set(0, 0, 0); }
}
