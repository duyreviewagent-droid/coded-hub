// human-WAR — what happens when a weapon goes off: the shot (with spread, falloff and headshots), tracers,
// brass, impacts, bullets cracking past heads, grenades bouncing and cooking off, rockets with back-blast,
// explosions that throw people, and soldiers dying and dropping their guns.
import * as THREE from 'three';
import { C, emit } from './state.js';
import { WEAPONS, makeWeaponMesh } from './weapons.js';
import { clamp, lerp } from './soldier.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tA = V(), tB = V(), tC = V(), tD = V(), tE = V();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- where a soldier can be hit
// a handful of spheres along the body, refreshed once a frame
const PARTS = [['Head', 0.125, 'head', 0.07], ['Neck', 0.09, 'head', 0], ['Spine2', 0.2, 'body', 0], ['Spine1', 0.19, 'body', 0], ['Hips', 0.18, 'body', 0],
  ['LeftUpLeg', 0.12, 'legs', -0.18], ['RightUpLeg', 0.12, 'legs', -0.18], ['LeftLeg', 0.1, 'legs', 0], ['RightLeg', 0.1, 'legs', 0], ['LeftLeg', 0.09, 'legs', -0.22], ['RightLeg', 0.09, 'legs', -0.22],
  ['LeftForeArm', 0.07, 'arms', 0], ['RightForeArm', 0.07, 'arms', 0]];
export function refreshHitShapes(u) {
  if (!u.sph) u.sph = PARTS.map(() => ({ c: V(), r: 0, part: '' }));
  const B = u.s.B;
  PARTS.forEach(([b, r, part, dy], i) => {
    const S = u.sph[i]; B[b].getWorldPosition(S.c); S.r = r; S.part = part;
    if (dy) { if (part === 'head') S.c.y += dy; else { const ch = b === 'LeftUpLeg' ? B.LeftLeg : b === 'RightUpLeg' ? B.RightLeg : b === 'LeftLeg' ? B.LeftFoot : B.RightFoot; ch.getWorldPosition(tE); S.c.lerp(tE, 0.5); } }
  });
  u.chest = u.chest || V(); u.chest.copy(u.sph[2].c);
  u.head = u.head || V(); u.head.copy(u.sph[0].c);
  u.bound = u.bound || V(); u.bound.copy(u.sph[3].c);
}
function raySphere(o, d, c, r) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r;
  const h = b * b - cc; if (h < 0) return -1;
  const t = -b - Math.sqrt(h); return t > 0 ? t : -1;
}
export function rayUnits(o, d, maxT, skip = null, filter = null) {
  let best = maxT, hu = null, part = null;
  for (const u of C.units) {
    if (u === skip || !u.alive || !u.sph || !u.s.visible) continue;
    if (filter && !filter(u)) continue;
    // quick reject against a 1.2 m sphere round the body
    const bt = raySphere(o, d, u.bound, 1.25);
    if (bt < 0 && tA.copy(o).sub(u.bound).lengthSq() > 1.6) continue;
    for (const S of u.sph) { const t = raySphere(o, d, S.c, S.r); if (t > 0 && t < best) { best = t; hu = u; part = S.part; } }
  }
  return hu ? { t: best, unit: hu, part } : null;
}

// ---------------------------------------------------------------- firing
let shotN = 0;
const jit = (d, s, out) => {
  // a random direction inside a cone of half-angle ~s round d
  const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * s;
  const ax = tC.set(d.z, 0, -d.x); if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0); ax.normalize();
  const ay = tD.crossVectors(d, ax).normalize();
  return out.copy(d).addScaledVector(ax, Math.cos(a) * r).addScaledVector(ay, Math.sin(a) * r).normalize();
};
// u fires its current weapon at the world point aim
export function fire(u, aim, { spreadMul = 1 } = {}) {
  const A = u.arms, W = A.W;
  const mz = A.muzzle(V());
  // hugging a wall: the muzzle can poke through it, so the shot starts from the chest side of the wall
  const chest = tA.copy(u.chest || u.s.pos).setY((u.chest ? u.chest.y : 1.3));
  const back = tB.subVectors(mz, chest); const bl = back.length();
  if (bl > 0.05) { back.divideScalar(bl); const h = C.world.ray(chest, back, bl); if (h) mz.copy(chest).addScaledVector(back, Math.max(0, h.t - 0.05)); }
  const dir = V().subVectors(aim, mz); if (dir.lengthSq() < 1e-6) dir.set(Math.sin(u.s.aimYaw), 0, Math.cos(u.s.aimYaw)); dir.normalize();
  const moving = Math.min(1, u.s.speed / 3);
  let spread = lerp(W.hip, W.aim, A.aimW) * (1 + moving * (u.isPlayer ? 1.5 : 1)) * (u.s.crouchW > 0.5 ? 0.7 : 1) * spreadMul;
  if (W.auto) spread += Math.min(0.025, A.burst * 0.0018) * (A.aimW > 0.5 ? 0.6 : 1);
  if (W.scope && A.aimW > 0.9 && u.isPlayer) spread = W.aim;
  C.stats && u.isPlayer && C.stats.shots++;
  if (W.rocket) {
    spawnRocket(u, mz, jit(dir, spread, V()));
    const back2 = V().copy(dir).negate();
    C.fx.backblast(V().copy(mz).addScaledVector(dir, -1.1), back2);
    C.fx.muzzle(mz, dir, 2.2);
  } else {
    const n = W.pellets || 1;
    for (let i = 0; i < n; i++) shot(u, mz, jit(dir, spread, V()), W, i === 0);
    C.fx.muzzle(mz, dir, W.id === 'shotgun' ? 1.6 : W.id === 'sniper' ? 1.5 : W.id === 'pistol' ? 0.7 : 1, u.isPlayer || Math.random() < 0.5);
    // brass flies out to the right
    const g = A.gun;
    if (g && g.userData.eject && W.id !== 'shotgun' && W.id !== 'sniper') { const ep = V().copy(g.userData.eject).applyQuaternion(g.quaternion).add(g.position); const rd = V(-1, 0.4, -0.2).applyQuaternion(g.quaternion); C.fx.shell(ep, rd); }
  }
  C.SND.gun(W.snd, u.isPlayer ? null : mz);
  C.noises.push({ x: mz.x, z: mz.z, t: C.t, team: u.team, unit: u, loud: W.id === 'pistol' ? 40 : 75 });
  shotN++;
}
const segClosest = (o, d, L, p) => { const t = clamp((p.x - o.x) * d.x + (p.y - o.y) * d.y + (p.z - o.z) * d.z, 0, L); return t; };
function shot(u, o, d, W, first) {
  const maxT = W.range * 2.5;
  const wh = C.world.ray(o, d, maxT);
  let t = wh ? wh.t : maxT, hit = wh ? { kind: 'world', t, n: wh.n.clone(), mat: wh.mat, box: wh.box } : null;
  const uh = rayUnits(o, d, t, u);
  if (uh) { t = uh.t; hit = { kind: 'unit', t, unit: uh.unit, part: uh.part }; }
  const th = emit('rayTargets', o, d, t);
  if (th) { t = th.t; hit = { kind: 'target', t, target: th.target, local: th.local, n: th.n }; }
  // tracers: every third of yours, every other one of theirs
  const showTr = u.isPlayer ? (W.auto ? shotN % 3 === 0 : false) : Math.random() < 0.55;
  if (showTr && first) C.fx.tracer(V().copy(o).addScaledVector(d, 0.8), d, Math.max(0, t - 0.8), { w: u.isPlayer ? 0.8 : 1.1, len: u.team === 0 ? 3.5 : 4 });
  // a bullet passing close to your head
  const P = C.player;
  if (P && P.alive && u !== P && u.team !== P.team && P.head) {
    const ct = segClosest(o, d, t, P.head);
    const cp = tE.copy(o).addScaledVector(d, ct), dd = cp.distanceTo(P.head);
    if (dd < 2.2 && ct > 2 && !(hit && hit.unit === P)) { C.SND.whiz(cp, clamp(1.6 - dd * 0.6, 0.25, 1)); emit('suppress', P, 1 - dd / 2.2, u); }
  }
  // bots get rattled by rounds landing near them
  for (const b of C.units) {
    if (!b.alive || !b.bot || b === u || b.team === u.team) continue;
    const ct = segClosest(o, d, t, b.chest || b.s.pos); const cp = tE.copy(o).addScaledVector(d, ct);
    const dd = cp.distanceTo(b.chest || b.s.pos); if (dd < 3) emit('suppress', b, 1 - dd / 3, u);
  }
  if (!hit) return;
  const p = V().copy(o).addScaledVector(d, t);
  if (hit.kind === 'world') {
    C.fx.impact(p, hit.n, hit.mat || 'dirt', W.id === 'sniper' ? 1.6 : W.pellets ? 0.5 : 1);
    if (first || Math.random() < 0.3) C.SND.impact(p, hit.mat, W.pellets ? 0.6 : 1);
    if (hit.box) emit('hitBox', hit.box, W.dmg, u, p);
  } else if (hit.kind === 'unit') {
    const fall = clamp(1 - (t - W.range * 0.5) / (W.range * 1.5), 0.55, 1);
    const mult = hit.part === 'head' ? (W.id === 'sniper' ? 2.5 : 2.2) : hit.part === 'legs' ? 0.75 : hit.part === 'arms' ? 0.7 : 1;
    damage(hit.unit, W.dmg * mult * fall, u, { dir: d, part: hit.part, weapon: W.id, point: p });
    C.fx.impact(p, V().copy(d).negate(), 'flesh');
    C.SND.impact(p, 'flesh', 1);
  } else if (hit.kind === 'target') {
    emit('hitTarget', hit.target, p, d, W, u, hit.local);
  }
}

// ---------------------------------------------------------------- damage and death
export function damage(v, dmg, by, info = {}) {
  if (!v.alive || dmg <= 0) return;
  if (v.isPlayer && C.godMode) return;
  if (by && by.team === v.team && by !== v && !info.blast && v.team !== 2) return;   // no friendly fire from bullets
  if (by && !by.isPlayer && v.isPlayer) dmg *= C.dmgToPlayer || 1;
  v.hp -= dmg; v.hurtT = 0; v.lastHitBy = by; v.lastHitT = C.t;
  if (by && by.isPlayer && v !== by) { C.stats.hits++; emit('hitmarker', v, v.hp <= 0, info.part === 'head'); }
  if (v.isPlayer) emit('playerHurt', dmg, info, by);
  if (v.bot) emit('botHurt', v, by, dmg);
  if (v.hp <= 0) { kill(v, by, info); return; }
  // flinch
  if (!info.blast && Math.random() < 0.8 && !(v.arms && v.arms.throwT >= 0)) v.s.playUp(info.part === 'head' ? 'Hit_Head' : 'Hit_Chest', { rate: 1.5, fade: 0.06, fadeAt: 0.5, fadeOut: 0.25 });
}
export function kill(v, by, info = {}) {
  if (!v.alive) return;
  v.alive = false; v.hp = 0; v.s.dead = true; v.deadT = 0; v.deaths++;
  v.s.resetActs();
  v.s.play('Death_D', { hold: true, fade: 0.1, rate: lerp(0.95, 1.2, Math.random()) });
  if (info.dir) {   // knocked back the way the shot was going
    const d = info.dir;
    v.s.vel.set(d.x * (info.blast ? 0 : 1.2), 0, d.z * (info.blast ? 0 : 1.2));
    v.s.yaw = Math.atan2(-d.x, -d.z) + (Math.random() - 0.5) * 0.6;   // they fall back away from the hit
  }
  if (info.fling) v.s.fly = info.fling;
  if (v.arms) { dropGun(v); v.arms.throwT = -1; v.arms.reloadT = -1; v.arms.grenadeMesh.visible = false; }
  if (by && by !== v) by.kills++;
  emit('kill', v, by, info);
}
function dropGun(v) {
  const g = v.arms.drop(); if (!g) return;
  C.droppedGuns.push({ g, v: V().set((Math.random() - 0.5) * 1.5, 1 + Math.random(), (Math.random() - 0.5) * 1.5), w: V().set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6), t: 0, owner: v });
}
export function updateDropped(dt) {
  for (let i = C.droppedGuns.length - 1; i >= 0; i--) {
    const D = C.droppedGuns[i]; D.t += dt;
    if (!D.rest) {
      D.v.y -= 9.8 * dt; D.g.position.addScaledVector(D.v, dt);
      D.g.rotation.x += D.w.x * dt; D.g.rotation.y += D.w.y * dt; D.g.rotation.z += D.w.z * dt;
      if (D.g.position.y < 0.05) { D.g.position.y = 0.05; D.v.y *= -0.3; D.v.x *= 0.5; D.v.z *= 0.5; D.w.multiplyScalar(0.4); if (D.t > 0.25 && Math.abs(D.v.y) < 0.6) { D.rest = true; D.g.rotation.set(0, D.g.rotation.y, Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1)); D.g.position.y = 0.04; C.SND.mech('bounce', D.g.position); } }
    }
    if (!D.owner.arms.dropped) { C.droppedGuns.splice(i, 1); }   // picked back up on respawn
  }
}

// ---------------------------------------------------------------- explosions
export function explode(pos, power, owner, { weapon = 'grenade', silent = false } = {}) {
  const R = 7.5 * power;
  C.fx.explosion(pos, power, { mat: C.world.groundKind(pos.x, pos.z) });
  if (!silent) C.SND.explosion(pos, power);
  C.world.crater(pos.x, pos.z, 1.4 + power * 1.4);
  const from = V().copy(pos); from.y = Math.max(0.3, pos.y + 0.3);
  for (const u of C.units) {
    if (!u.alive) continue;
    const c = u.chest || u.s.pos;
    const d = c.distanceTo(pos);
    if (d > R) continue;
    if (d > 1.5 && !C.world.los(from, c)) continue;
    if (owner && u.team === owner.team && u !== owner && u.team !== 2) continue;   // your own side's blasts don't hurt your squad
    const k = Math.pow(1 - d / R, 1.25);
    const dir = V().subVectors(c, pos).setY(0).normalize();
    const sp = 3 + k * 8;
    damage(u, (WEAPONS[weapon]?.dmg || 160) * power * k, owner, { blast: true, dir, weapon, fling: { vx: dir.x * sp, vy: 2.5 + k * 5, vz: dir.z * sp }, point: c });
    if (u.alive && k > 0.2) u.s.playUp('Hit_Chest', { rate: 1.3, fade: 0.05, fadeAt: 0.5 });
  }
  // dead bodies near the blast get thrown too
  for (const u of C.units) {
    if (u.alive || u.s.fly) continue;
    const d = u.s.pos.distanceTo(pos); if (d > R * 0.6 || u.deadT > 8) continue;
    const k = 1 - d / (R * 0.6), dir = V().subVectors(u.s.pos, pos).setY(0).normalize();
    u.s.fly = { vx: dir.x * (2 + k * 6), vy: 1.5 + k * 4, vz: dir.z * (2 + k * 6) };
  }
  emit('explosion', pos, power, owner, R);
  // the camera feels it
  const P = C.player;
  if (P) { const d = (P.chest || P.s.pos).distanceTo(pos); C.shake = Math.max(C.shake, clamp(1.4 * power * (1 - d / 45), 0, 1.6)); C.flash = Math.max(C.flash, clamp(0.5 * (1 - d / 20), 0, 0.5)); }
  C.noises.push({ x: pos.x, z: pos.z, t: C.t, team: owner ? owner.team : -1, unit: owner, loud: 90 });
}

// ---------------------------------------------------------------- grenades
const gMeshes = [];
function grenadeMesh() {
  let m = gMeshes.find(x => !x.userData.busy);
  if (!m) { m = makeWeaponMesh('grenade'); C.scene.add(m); gMeshes.push(m); }
  m.userData.busy = true; m.visible = true; m.userData.ring.visible = false;
  return m;
}
export function throwGrenade(u, from, vel, fuse = 3.2) {
  const m = grenadeMesh();
  m.position.copy(from);
  C.grenades.push({ m, p: m.position, v: vel.clone(), fuse, owner: u, bounced: 0, w: V().set(Math.random() * 10, Math.random() * 10, Math.random() * 10) });
  C.SND.mech('spoon', from);
  emit('grenadeThrown', u, from, vel);
}
// velocity to land a grenade at target (lob), limited throw speed
export function lobVelocity(from, target, maxV = 17) {
  const dx = target.x - from.x, dz = target.z - from.z, dy = target.y - from.y, h = Math.hypot(dx, dz);
  const g = 9.8;
  // try a 35–50° arc that reaches; fall back to max range at 42°
  for (const ang of [0.6, 0.72, 0.85]) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const denom = 2 * c * c * (h * Math.tan(ang) - dy);
    if (denom <= 0) continue;
    const v = Math.sqrt(g * h * h / denom);
    if (v <= maxV) return V().set(dx / h * c * v, s * v, dz / h * c * v);
  }
  const ang = 0.73; return V().set(dx / (h || 1) * Math.cos(ang) * maxV, Math.sin(ang) * maxV, dz / (h || 1) * Math.cos(ang) * maxV);
}
export function updateGrenades(dt) {
  for (let i = C.grenades.length - 1; i >= 0; i--) {
    const G = C.grenades[i];
    G.fuse -= dt;
    const sub = 3;
    for (let s = 0; s < sub; s++) {
      const h = dt / sub;
      G.v.y -= 9.8 * h; G.p.addScaledVector(G.v, h);
      if (G.p.y < 0.04) { G.p.y = 0.04; if (G.v.y < -1.5) bounce(G); G.v.y *= -0.32; G.v.x *= 0.62; G.v.z *= 0.62; }
      // walls
      for (const b of C.world.boxes) {
        if (b.pass || G.p.y > b.y1 || G.p.y < b.y0) continue;
        const dx = G.p.x - b.x, dz = G.p.z - b.z; if (dx * dx + dz * dz > (b.r + 0.3) ** 2) continue;
        const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
        const px = b.hx + 0.04 - Math.abs(lx), pz = b.hz + 0.04 - Math.abs(lz), py = b.y1 + 0.04 - G.p.y;
        if (px <= 0 || pz <= 0) continue;
        const vlx = G.v.x * b.c - G.v.z * b.s, vlz = G.v.x * b.s + G.v.z * b.c;
        let nlx = vlx, nlz = vlz, nx = lx, nz = lz;
        if (py < px && py < pz && G.v.y < 0) { G.p.y = b.y1 + 0.04; G.v.y *= -0.3; G.v.x *= 0.6; G.v.z *= 0.6; bounce(G); continue; }
        if (px < pz) { nx = Math.sign(lx) * (b.hx + 0.04); nlx = -vlx * 0.35; } else { nz = Math.sign(lz) * (b.hz + 0.04); nlz = -vlz * 0.35; }
        G.p.x = b.x + nx * b.c + nz * b.s; G.p.z = b.z - nx * b.s + nz * b.c;
        G.v.x = nlx * b.c + nlz * b.s; G.v.z = -nlx * b.s + nlz * b.c;
        bounce(G);
      }
    }
    const sp = G.v.length();
    G.m.rotation.x += G.w.x * dt * Math.min(1, sp / 3); G.m.rotation.z += G.w.z * dt * Math.min(1, sp / 3);
    if (G.fuse <= 0) {
      C.grenades.splice(i, 1); G.m.visible = false; G.m.userData.busy = false;
      explode(V().copy(G.p).setY(Math.max(0.1, G.p.y)), 1, G.owner, { weapon: 'grenade' });
    }
  }
}
function bounce(G) { if (G.v.length() > 1.2) C.SND.mech('bounce', G.p); G.bounced++; }

// ---------------------------------------------------------------- rockets
let rMeshes = [];
const rD = new THREE.Vector3();
export function spawnRocket(u, from, dir) {
  let m = rMeshes.find(x => !x.userData.busy);
  if (!m) {
    m = new THREE.Group();
    const src = makeWeaponMesh('rpg').userData.rocketMesh;
    const rk = src.clone(true); rk.position.set(0, 0, 0); m.add(rk);
    C.scene.add(m); rMeshes.push(m);
  }
  m.userData.busy = true; m.visible = true; m.position.copy(from);
  C.rockets.push({ m, p: m.position, v: V().copy(dir).multiplyScalar(62), owner: u, life: 6, sndT: 0 });
}
export function updateRockets(dt) {
  for (let i = C.rockets.length - 1; i >= 0; i--) {
    const R = C.rockets[i];
    R.life -= dt;
    R.v.y -= 1.2 * dt;
    const step = R.v.length() * dt, d = rD.copy(R.v).normalize();
    let hitT = step, boom = false;
    const wh = C.world.ray(R.p, d, step); if (wh) { hitT = wh.t; boom = true; }
    const uh = rayUnits(R.p, d, hitT, R.owner); if (uh) { hitT = uh.t; boom = true; }
    const th = emit('rayTargets', R.p, d, hitT); if (th) { hitT = th.t; boom = true; }
    R.p.addScaledVector(d, hitT);
    R.m.lookAt(tB.copy(R.p).add(d));
    C.fx.rocketTrail(R.p, d);
    R.sndT -= dt; if (R.sndT <= 0) { R.sndT = 0.2; C.SND.rocketFly(R.p); }
    if (boom || R.life <= 0) {
      C.rockets.splice(i, 1); R.m.visible = false; R.m.userData.busy = false;
      if (uh) damage(uh.unit, 120, R.owner, { weapon: 'rpg', dir: d.clone(), part: 'body' });
      explode(V().copy(R.p).addScaledVector(d, -0.2), 1.25, R.owner, { weapon: 'rpg' });
    }
  }
}
