// human-WAR — the other soldiers' minds. Each bot:
//  - picks a flag to take or hold, and walks there on the route maps (round walls, not through them);
//  - looks around: sees enemies in front of it with a clear line of sight, hears gunfire and turns to it;
//  - fights: turns onto the target with a human reaction time and aim that wobbles (worse when moving,
//    far away, or being shot at), fires in bursts, crouches, ducks behind the nearest cover when rounds
//    crack past, reloads behind it, throws grenades at enemies hiding behind walls, runs from grenades;
//  - calls out what it's doing ("Contact!", "Reloading!", "Grenade!", "Man down!").
import * as THREE from 'three';
import { C, emit } from './state.js';
import { clamp, lerp, wrapPi, damp, dampAngle, smooth } from './soldier.js';
import { fire, throwGrenade, lobVelocity } from './combat.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const eye = V(), tgtP = V(), aimP = V();
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
export const DIFF = [
  { name: 'RECRUIT', err: 0.058, react: [0.75, 1.25], dmg: 0.45, nade: 0.4 },
  { name: 'SOLDIER', err: 0.036, react: [0.5, 0.9], dmg: 0.7, nade: 0.7 },
  { name: 'VETERAN', err: 0.025, react: [0.32, 0.6], dmg: 0.95, nade: 1 },
];

export function newBrain(u, role = 'rifle') {
  u.bot = {
    role, st: 'move', goal: null, goalT: 0, think: Math.random() * 0.3, target: null, seenT: -99, lastSeen: V(), react: 0,
    aimYaw: u.s.yaw, aimPitch: 0, errX: 0, errY: 0, errT: 0, burst: 0, burstPause: 0, supp: 0, cover: null, coverT: 0,
    peekT: 0, crouch: false, nadeCD: rnd(8, 20), strafe: 0, strafeT: 0, wantAim: false, sayCD: rnd(2, 6), heardT: -99, heard: V(), stuckT: 0, lastPos: V(), evade: null, defend: Math.random() < 0.3,
  };
}

function say(u, line, chance = 1) {
  const B = u.bot;
  if (B.sayCD > 0 || Math.random() > chance) return;
  const n = { contact: 3, nade: 2, frag: 2, reload: 2, down: 3, man: 2, move: 3, fire: 2, rpg: 1, hit: 2, cap: 1 }[line] || 1;
  const id = `${u.voice}_${line}${Math.floor(Math.random() * n)}`;
  const d = C.SND.say(id, { pos: u.head || u.s.pos, gain: 1.2 });
  if (d) { B.sayCD = d + rnd(2.5, 5); u.s.talkT = d; }
}
export function botSay(u, line, chance = 1) { if (u.bot) say(u, line, chance); }

// which flag is worth going for
function chooseGoal(u) {
  const W = C.world, flags = W.flags; if (!flags.length) return null;
  const B = u.bot;
  let best = null, bs = -1e9;
  for (const F of flags) {
    const d = W.navDist(u.s.pos.x, u.s.pos.z, F.name);
    let s = -d * 0.05;
    if (F.owner !== u.team) s += 6;              // take what isn't ours
    if (F.owner === u.team && B.defend) s += 3;  // some stay and hold
    if (F.contested) s += 3;
    if (F.owner !== u.team && F.prog * (u.team === 0 ? 1 : -1) < 0) s += 2;   // being taken from us
    s += Math.random() * 3;
    if (s > bs) { bs = s; best = F; }
  }
  return best;
}

function canSee(u, e, maxD) {
  if (!e.alive || !e.chest) return false;
  const d = u.s.pos.distanceTo(e.s.pos);
  if (d > maxD) return false;
  const toA = Math.atan2(e.s.pos.x - u.s.pos.x, e.s.pos.z - u.s.pos.z);
  const look = u.bot.aimYaw;
  const inFov = Math.abs(wrapPi(toA - look)) < 1.2 || d < 12;
  if (!inFov) return false;
  // prone/crouched in grass far away is hard to spot
  if (e.s.crouchW > 0.5 && d > 55) return false;
  eye.copy(u.head || u.s.pos); if (!u.head) eye.y += 1.6;
  return C.world.los(eye, e.head || e.chest) || C.world.los(eye, e.chest);
}

export function botUpdate(u, dt) {
  const B = u.bot, S = u.s, A = u.arms, W = A.W, D = DIFF[C.diff ?? 1];
  B.think -= dt; B.sayCD -= dt; B.nadeCD -= dt; B.supp = Math.max(0, B.supp - dt * 0.35); B.coverT -= dt;
  // ---- look around (a few times a second) ----
  if (B.think <= 0) {
    B.think = rnd(0.2, 0.35);
    const range = W.id === 'sniper' ? 170 : W.id === 'shotgun' ? 40 : W.id === 'pistol' ? 50 : 110;
    let best = null, bd = 1e9;
    for (const e of C.units) {
      if (e.team === u.team || e.team === 2 || !e.alive) continue;
      const d = S.pos.distanceTo(e.s.pos);
      if (d > range) continue;
      const keep = e === B.target && C.t - B.seenT < 1.0;
      if (!keep && !canSee(u, e, range)) continue;
      if (keep && !canSee(u, e, range)) continue;
      const score = d - (e === B.target ? 8 : 0) - (e.isPlayer ? 2 : 0);
      if (score < bd) { bd = score; best = e; }
    }
    if (best) {
      if (best !== B.target) { B.react = rnd(...D.react) * (C.t - B.seenT > 4 ? 1 : 0.5); if (C.t - B.seenT > 6) say(u, 'contact', 0.5); }
      B.target = best; B.seenT = C.t; B.lastSeen.copy(best.s.pos);
    } else if (B.target && (!B.target.alive || C.t - B.seenT > 6)) B.target = null;
    // gunfire you can hear
    for (const n of C.noises) {
      if (n.team === u.team || C.t - n.t > 0.6) continue;
      const d = Math.hypot(n.x - S.pos.x, n.z - S.pos.z);
      if (d < n.loud && C.t - B.seenT > 1.5) { B.heard.set(n.x, 0, n.z); B.heardT = C.t; }
    }
    // a new objective now and then
    B.goalT -= 0.3;
    if (!B.goal || B.goalT <= 0 || (B.goal.owner === u.team && !B.defend && !B.goal.contested)) { B.goal = chooseGoal(u); B.goalT = rnd(10, 25); }
    // grenades nearby: run
    B.evade = null;
    for (const G of C.grenades) {
      const d = Math.hypot(G.p.x - S.pos.x, G.p.z - S.pos.z);
      if (d < 7 && G.fuse < 2.6 && G.owner.team !== u.team || (d < 5 && G.owner !== u && G.fuse < 2.2)) { B.evade = G; say(u, 'nade', 0.6); break; }
    }
    // a stuck check: if we haven't moved while trying to, sidestep
    if (B.lastPos.distanceTo(S.pos) < 0.1 && B.wantMove) B.stuckT += 0.3; else B.stuckT = 0;
    B.lastPos.copy(S.pos);
  }

  const T = B.target, seeing = T && C.t - B.seenT < 0.5 && T.alive;
  let move = null, speed = 0, crouch = false, sprint = false;
  // ---- where to go ----
  if (B.evade) {
    const G = B.evade, a = Math.atan2(S.pos.x - G.p.x, S.pos.z - G.p.z);
    move = a; speed = S.vr * 1.2; sprint = true;
  } else if (seeing) {
    const d = S.pos.distanceTo(T.s.pos);
    // under fire or reloading: get behind something
    if ((B.supp > 0.85 || A.reloadT >= 0 || u.hp < 45) && B.coverT <= 0 && !B.cover) {
      const cv = C.world.coverNear(S.pos.x, S.pos.z, T.s.pos.x, T.s.pos.z, 11);
      if (cv) { B.cover = cv; B.coverT = rnd(5, 9); if (B.supp > 0.5) say(u, 'fire', 0.4); }
      else B.coverT = 2;
    }
    if (B.cover) {
      const cd = Math.hypot(B.cover.x - S.pos.x, B.cover.z - S.pos.z);
      if (cd > 0.6) { move = navOrDirect(u, B.cover.x, B.cover.z); speed = cd > 3 ? S.vr : S.vw; if (B.stuckT > 1.2) { B.cover = null; B.coverT = 4; B.stuckT = 0; } }
      else {
        // at cover: crouch behind it, pop up to shoot (low cover) or lean out (high)
        B.peekT -= dt;
        if (B.peekT <= 0) { B.crouch = !B.crouch; B.peekT = B.crouch ? rnd(0.8, 2.2) : rnd(1.2, 2.8); }
        crouch = A.reloadT >= 0 || (B.crouch && !B.cover.high);
      }
      if (B.coverT <= 0 && A.reloadT < 0 && u.hp > 50) B.cover = null;
    } else {
      // in the open: hold a good range, strafe a little, crouch to steady at long range
      const ideal = W.id === 'shotgun' ? 10 : W.id === 'sniper' ? 70 : W.id === 'pistol' ? 15 : 35;
      B.strafeT -= dt; if (B.strafeT <= 0) { B.strafe = Math.random() < 0.4 ? 0 : Math.random() < 0.5 ? -1 : 1; B.strafeT = rnd(1, 2.5); }
      const toT = Math.atan2(T.s.pos.x - S.pos.x, T.s.pos.z - S.pos.z);
      if (d > ideal * 1.4) { move = toT + B.strafe * 0.5; speed = S.vw * 1.1; }
      else if (d < ideal * 0.5 && W.id !== 'shotgun') { move = toT + Math.PI + B.strafe * 0.4; speed = S.vw * 0.8; }
      else if (B.strafe) { move = toT + B.strafe * Math.PI / 2; speed = S.vw * 0.9; }
      crouch = !move && d > 30 && Math.random() < 0.995 ? (B.crouchHold = B.crouchHold ?? Math.random() < 0.6) : false;
    }
  } else {
    B.cover = null;
    // no one in sight: head for the objective (or towards gunfire we heard, or where we last saw someone)
    const goal = B.goal;
    let tx = null, tz = null, name = null;
    if (T && C.t - B.seenT < 6) { tx = B.lastSeen.x; tz = B.lastSeen.z; }
    else if (C.t - B.heardT < 4 && Math.hypot(B.heard.x - S.pos.x, B.heard.z - S.pos.z) < 40) { tx = B.heard.x; tz = B.heard.z; }
    else if (goal) { name = goal.name; tx = goal.x; tz = goal.z; }
    if (tx != null) {
      const d = Math.hypot(tx - S.pos.x, tz - S.pos.z);
      const inFlag = goal && name && d < goal.r * 0.7;
      if (inFlag) {
        // inside the flag zone: hold it, drifting between spots, crouched near cover
        B.holdT = (B.holdT || 0) - dt;
        if (!B.holdP || B.holdT <= 0) { const a = Math.random() * 6.28, r = Math.random() * goal.r * 0.6; B.holdP = { x: goal.x + Math.cos(a) * r, z: goal.z + Math.sin(a) * r }; B.holdT = rnd(4, 9); }
        const hd = Math.hypot(B.holdP.x - S.pos.x, B.holdP.z - S.pos.z);
        if (hd > 0.8) { move = navOrDirect(u, B.holdP.x, B.holdP.z); speed = S.vw; } else crouch = true;
      } else {
        move = name ? (C.world.navDir(S.pos.x, S.pos.z, name) ?? Math.atan2(tx - S.pos.x, tz - S.pos.z)) : navOrDirect(u, tx, tz);
        const enemyNear = C.t - B.seenT < 8 || C.t - B.heardT < 3;
        speed = enemyNear ? S.vw * 1.25 : S.vr; sprint = !enemyNear && d > 12;
        if (!enemyNear && d < 6 && !name) speed = S.vw;
      }
    }
  }
  if (B.stuckT > 0.8 && move != null) { move = move + (Math.random() < 0.5 ? 1.5 : -1.5); B.stuckT = 0; B.unstick = 0.7; B.unstickA = move; }
  if (B.unstick > 0) { B.unstick -= dt; move = B.unstickA; speed = S.vw; }
  B.wantMove = move != null && speed > 0.3;

  // ---- aim ----
  let combat = 0, trigger = false, aimYaw = B.aimYaw, aimPitch = B.aimPitch;
  if (seeing || (T && C.t - B.seenT < 2.5)) {
    combat = 1;
    tgtP.copy(T.chest || T.s.pos); if (!T.chest) tgtP.y += 1.2;
    // aim wanders: worse far away, when moving, when the target moves, when being shot at
    B.errT -= dt;
    const d = S.pos.distanceTo(T.s.pos);
    const k = D.err * (1 + S.speed * 0.35 + T.s.speed * 0.12 + B.supp * 1.5) * (S.crouchW > 0.5 ? 0.75 : 1) * (W.id === 'sniper' ? 0.5 : 1);
    if (B.errT <= 0) { B.errT = rnd(0.25, 0.6); B.errX = (Math.random() - 0.5) * 2 * k; B.errY = (Math.random() - 0.5) * 1.4 * k; }
    eye.copy(u.head || S.pos);
    const want = Math.atan2(tgtP.x - eye.x, tgtP.z - eye.z) + B.errX;
    const wantP = Math.atan2(tgtP.y - eye.y, Math.hypot(tgtP.x - eye.x, tgtP.z - eye.z)) + B.errY;
    // turning onto a target takes a moment
    const turn = seeing ? 7 : 3;
    B.aimYaw = dampAngle(B.aimYaw, want, turn, dt); B.aimPitch = damp(B.aimPitch, wantP, turn, dt);
    aimYaw = B.aimYaw; aimPitch = B.aimPitch;
    B.react -= dt;
    const onTarget = Math.abs(wrapPi(want - B.aimYaw)) < 0.12 + 2.5 / Math.max(d, 4) * 0.1;
    if (seeing && B.react <= 0 && onTarget && A.reloadT < 0 && !(crouch && B.cover && !B.cover.high && B.crouch)) {
      // bursts
      if (B.burstPause > 0) B.burstPause -= dt;
      else {
        trigger = true;
        if (A.burst >= B.burstLen) { trigger = false; B.burstPause = W.auto ? rnd(0.25, 0.7) : rnd(0.35, 0.9); B.burstLen = W.auto ? Math.floor(rnd(3, W.id === 'lmg' ? 12 : 7)) : 1; }
      }
      B.burstLen = B.burstLen || 4;
    }
    // grenade at someone hiding behind a wall
    if (!seeing && B.nadeCD <= 0 && A.ammo.grenade && (A.ammo.grenade.mag + A.ammo.grenade.res) > 0 && Math.random() < D.nade * 0.6) {
      const d2 = S.pos.distanceTo(B.lastSeen);
      if (d2 > 9 && d2 < 34) { B.nadeTarget = B.lastSeen.clone(); A.startThrow(); B.nadeCD = rnd(14, 26); say(u, 'frag', 0.8); }
      else B.nadeCD = rnd(3, 6);
    }
  } else {
    // relaxed: look where we're going, or toward a noise
    const look = C.t - B.heardT < 3 ? Math.atan2(B.heard.x - S.pos.x, B.heard.z - S.pos.z) : move != null ? move : B.aimYaw;
    B.aimYaw = dampAngle(B.aimYaw, look, 3, dt); B.aimPitch = damp(B.aimPitch, 0, 3, dt);
    aimYaw = B.aimYaw; aimPitch = 0;
    combat = C.t - B.heardT < 3 ? 1 : 0;
    // top up the magazine when it's quiet
    if (A.ammo[A.cur].mag < A.W.mag * 0.4 && A.reloadT < 0) { if (A.startReload()) say(u, 'reload', 0.4); }
  }
  if (A.ammo[A.cur].mag <= 0 && A.reloadT < 0 && A.ammo[A.cur].res > 0) { if (A.startReload()) say(u, 'reload', 0.7); }
  if (A.ammo[A.cur].mag <= 0 && A.ammo[A.cur].res <= 0) { A.ammo[A.cur].res = A.W.mag * 3; }   // bots never run dry for long

  // sprinting soldiers lower the gun
  if (sprint && !seeing) combat = 0;
  const cmd = { move, speed, aimYaw, aimPitch, combat, crouch, sprint };
  return { cmd, trigger, aimPoint: seeing ? aimPointFrom(u, aimYaw, aimPitch) : null };
}
function aimPointFrom(u, yaw, pitch) {
  eye.copy(u.head || u.s.pos);
  return aimP.set(eye.x + Math.sin(yaw) * Math.cos(pitch) * 100, eye.y + Math.sin(pitch) * 100, eye.z + Math.cos(yaw) * Math.cos(pitch) * 100);
}
function navOrDirect(u, x, z) {
  const S = u.s, d = Math.hypot(x - S.pos.x, z - S.pos.z);
  const a = Math.atan2(x - S.pos.x, z - S.pos.z);
  if (d < 6) return a;
  // simple feeler: if the straight line is blocked, use the nearest flag's route map as a hint
  eye.set(S.pos.x, 0.8, S.pos.z); tgtP.set(x, 0.8, z);
  if (C.world.los(eye, tgtP)) return a;
  return a + (Math.sin(C.t * 0.7 + u.s.id) > 0 ? 0.7 : -0.7);
}
// after the bot's soldier has been posed: fire / throw
export function botAct(u, out) {
  const A = u.arms, B = u.bot;
  if (out.trigger && out.aimPoint && A.canFire()) fire(u, out.aimPoint, { spreadMul: 0.8 });
  if (A.throwT >= 0 && A.thrownPending) { A.thrownPending = false; }
  void B;
}
// called when a bot's throw animation releases the grenade
export function botRelease(u, handPos) {
  const B = u.bot, tgt = B.nadeTarget || B.lastSeen;
  const v = lobVelocity(handPos, tgt.clone().setY(0.2), 18);
  throwGrenade(u, handPos, v, 3.0);
}
export function suppressBot(u, k) { if (u.bot) { u.bot.supp = Math.min(1.5, u.bot.supp + k * 0.3); } }
