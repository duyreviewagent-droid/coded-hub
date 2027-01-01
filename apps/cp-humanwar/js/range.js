// human-WAR — the testing range: paper targets that keep their bullet holes and score your groups, steel
// plates that ring and swing, pop-up targets (and the timed pop-up drill), red barrels that go up, an old car
// that takes a beating before it burns, and three crash-test dummies that fall down and get back up.
import * as THREE from 'three';
import { C, emit } from './state.js';
import { explode, damage } from './combat.js';
import { clamp, lerp } from './soldier.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const R = { drill: null, best: 0, last: null, boxMap: new Map() };

export function initRange() {
  R.drill = null; R.boxMap.clear();
  for (const t of C.world.targets) if (t.box) R.boxMap.set(t.box, t);
}

// ray against the range targets (paper cards, plates, standing pop-ups)
export function rayTargets(o, d, maxT) {
  let best = maxT, hit = null;
  for (const t of C.world.targets) {
    if (t.kind === 'paper' || t.kind === 'popup' || t.kind === 'plate') {
      if (t.kind === 'popup' && t.up < 0.6) continue;
      if (Math.abs(d.z) < 1e-6) continue;
      const tz = t.kind === 'plate' ? t.z + Math.sin(t.swing) * 0.1 : t.z;
      const tt = (tz - o.z) / d.z; if (tt <= 0 || tt >= best) continue;
      const x = o.x + d.x * tt, y = o.y + d.y * tt;
      let ok = false, local = null;
      if (t.kind === 'paper') { const lx = x - t.x, ly = y - t.cy; if (Math.abs(lx) < 0.375 && Math.abs(ly) < 0.75) { ok = true; local = { u: lx / 0.75 + 0.5, v: 0.5 - ly / 1.5 }; } }
      else if (t.kind === 'plate') { const lx = x - t.x, ly = y - t.cy; ok = lx * lx + ly * ly < t.r * t.r; }
      else { const lx = x - t.x, ly = y - 0.3; ok = Math.abs(lx) < 0.25 && ly > 0 && ly < 1.42 && (ly < 1.1 || Math.abs(lx) < 0.13); }
      if (ok) { best = tt; hit = { t: tt, target: t, local, n: new THREE.Vector3(0, 0, Math.sign(-d.z)) }; }
    }
  }
  return hit;
}

export function hitTarget(t, p, d, W, u, local) {
  const P = u && u.isPlayer;
  if (t.kind === 'paper') {
    // bullet hole drawn on the card itself; score from where it landed
    const x = local.u * 256, y = local.v * 512, g = t.cg;
    g.fillStyle = 'rgba(10,8,6,0.95)'; g.beginPath(); g.arc(x, y, W.pellets ? 3 : W.id === 'sniper' ? 5 : 4, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,250,235,0.6)'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, (W.pellets ? 3 : 4) + 1.5, 0, 7); g.stroke();
    t.tex.needsUpdate = true; t.holes++;
    const inE = (cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
    let s = 0;
    if (inE(128, 92, 24, 30)) s = 10; else if (inE(128, 92, 46, 56)) s = 8;
    else if (inE(128, 300, 50, 66)) s = 10; else if (inE(128, 300, 86, 112)) s = 8; else if (inE(128, 300, 110, 170)) s = 5;
    else if (y > 140) s = 3;
    t.score += s;
    C.fx.impact(p, new THREE.Vector3(0, 0, 1), 'paper', 0.5);
    C.SND.paperHit(p);
    if (P) { C.stats.hits++; emit('targetScore', `${t.dist} M · ${s ? s + ' PTS' : 'MISS ZONE'}`, s); emit('hitmarker', null, false, s === 10); }
  } else if (t.kind === 'plate') {
    t.swingV += (W.id === 'sniper' ? 9 : W.pellets ? 1.5 : 5) * (Math.random() < 0.5 ? 1 : 0.8);
    t.hits++;
    C.fx.impact(p, new THREE.Vector3(0, 0, 1), 'metal', 0.6);
    C.SND.plateDing(p, 1 + t.r * 1.5);
    if (P) { C.stats.hits++; emit('hitmarker', null, false, false); }
  } else if (t.kind === 'popup') {
    if (t.want > 0 || t.up > 0.6) knockPopup(t, P);
    C.fx.impact(p, new THREE.Vector3(0, 0, 1), 'wood', 0.6);
    C.SND.impact(p, 'wood', 1);
  }
}
function knockPopup(t, byPlayer) {
  if (t.want <= 0 && t.up < 0.6) return;
  t.want = 0; t.t = 0;
  C.SND.popClack(new THREE.Vector3(t.x, 0.6, t.z), false);
  if (byPlayer) { C.stats.hits++; emit('hitmarker', null, true, false); }
  if (R.drill && t.drill) { t.drill = false; R.drill.hits++; R.drill.times.push(C.t - t.upAt); emit('targetScore', `HIT · ${(C.t - t.upAt).toFixed(2)} S`, 10); }
}
// bullets hitting solid boxes that are targets (barrels, the car)
export function hitBox(box, dmg, u, p) {
  const t = R.boxMap.get(box); if (!t || t.dead) return;
  t.hp -= dmg * (t.kind === 'car' ? 0.35 : 1);
  if (t.kind === 'barrel' && t.hp > 0 && Math.random() < 0.5) C.fx.smokePuff(p, 1, 0.25, 0.5);
  if (t.hp <= 0) destroy(t, u);
}
function destroy(t, u) {
  t.dead = true; t.t = 0;
  if (t.kind === 'barrel') {
    t.g.visible = false; t.box.y1 = -1;
    explode(new THREE.Vector3(t.x, 0.5, t.z), 1.15, u, { weapon: 'grenade' });
    if (u && u.isPlayer && Math.random() < 0.5) emit('instructor', 'r_barrel');
  } else if (t.kind === 'car') {
    explode(new THREE.Vector3(t.x, 0.8, t.z), 1.6, u, { weapon: 'rpg' });
    t.body.color.setHex(0x1a1714); t.body.metalness = 0.3; t.body.roughness = 0.9;
    t.g.children.forEach(c => { if (c.material && c.material !== t.body && c.material.metalness > 0.7) c.visible = false; });
    t.g.rotation.z = 0.08; t.g.position.y = -0.1;
    C.world.emitters.push(t.fireE = { x: t.x, y: 1.2, z: t.z, kind: 'fire', rate: 18, t: 0 });
    C.world.emitters.push(t.smokeE = { x: t.x, y: 2, z: t.z, kind: 'smoke', rate: 7, t: 0 });
    if (u && u.isPlayer) emit('instructor', 'r_car');
  }
}
export function rangeExplosion(pos, power, owner, Rr) {
  for (const t of C.world.targets) {
    const d = Math.hypot(t.x - pos.x, t.z - pos.z);
    if (d > Rr) continue;
    const k = 1 - d / Rr;
    if (t.kind === 'barrel' && !t.dead) { t.hp -= 60 * k + 10; if (t.hp <= 0) setTimeout(() => !t.deadDone && destroy(t, owner), 80 + Math.random() * 200); }
    if (t.kind === 'car' && !t.dead) { t.hp -= 140 * k * power; if (t.hp <= 0) destroy(t, owner); }
    if (t.kind === 'plate') t.swingV += 12 * k;
    if (t.kind === 'popup' && (t.want > 0 || t.up > 0.6) && k > 0.3) knockPopup(t, owner && owner.isPlayer);
    if (t.kind === 'paper' && k > 0.3) { for (let i = 0; i < 6 * k; i++) { const g = t.cg; g.fillStyle = 'rgba(10,8,6,0.9)'; g.beginPath(); g.arc(Math.random() * 256, Math.random() * 512, 2 + Math.random() * 3, 0, 7); g.fill(); } t.tex.needsUpdate = true; }
  }
}

export function updateRange(dt) {
  for (const t of C.world.targets) {
    if (t.kind === 'plate') {
      t.swingV += (-t.swing * 30 - t.swingV * 1.6) * dt; t.swing += t.swingV * dt;
      t.arm.rotation.x = -clamp(t.swing, -1.2, 1.2);
    } else if (t.kind === 'popup') {
      const was = t.up;
      t.up = clamp(t.up + (t.want > 0 ? 1 : -1) * dt * (t.want > 0 ? 3.5 : 5), 0, 1);
      t.hinge.rotation.x = -Math.PI / 2 * (1 - t.up);
      if (was < 1 && t.up >= 1) C.SND.popClack(new THREE.Vector3(t.x, 0.6, t.z), true);
      // free play: knocked-down pop-ups come back up after a while (not during the drill)
      if (!R.drill) { t.t += dt; if (t.want <= 0 && t.t > 4) { t.want = 1; t.t = 0; } }
    } else if (t.kind === 'barrel' && t.dead) {
      t.t += dt; if (t.t > 12) { t.dead = false; t.hp = 30; t.g.visible = true; t.box.y1 = 0.9; C.fx.dust(new THREE.Vector3(t.x, 0, t.z), 6); }
    } else if (t.kind === 'car' && t.dead) {
      t.t += dt;
      if (t.t > 30) {
        t.dead = false; t.hp = 300; t.body.color.setHex(0x6b7a86); t.body.metalness = 0.6; t.body.roughness = 0.45; t.g.rotation.z = 0; t.g.position.y = 0;
        t.g.children.forEach(c => c.visible = true);
        C.world.emitters.splice(C.world.emitters.indexOf(t.fireE), 1); C.world.emitters.splice(C.world.emitters.indexOf(t.smokeE), 1);
      }
    }
  }
  // pop-up drill: ten targets, one or two at a time, each up for a short moment
  const D = R.drill;
  if (D) {
    D.t += dt;
    if (D.t > 3.2) {
      D.next -= dt;
      const pops = C.world.targets.filter(t => t.kind === 'popup');
      for (const t of pops) if (t.drill && C.t - t.upAt > D.window) { t.drill = false; t.want = 0; D.misses++; }
      if (D.next <= 0 && D.n < 10) {
        const free = pops.filter(t => !t.drill && t.up < 0.1);
        if (free.length) { const t = free[Math.floor(Math.random() * free.length)]; t.want = 1; t.drill = true; t.upAt = C.t + 0.25; D.n++; }
        D.next = 0.9 + Math.random() * 0.9;
      }
      if (D.n >= 10 && pops.every(t => !t.drill)) {
        const score = Math.round(D.hits * 100 - D.times.reduce((a, b) => a + b, 0) * 20);
        R.drill = null; R.last = { hits: D.hits, score: Math.max(0, score) };
        emit('drillDone', D.hits, Math.max(0, score));
      }
    }
  }
}
export function startDrill() {
  if (R.drill) return false;
  for (const t of C.world.targets) if (t.kind === 'popup') { t.want = 0; t.drill = false; }
  R.drill = { t: 0, n: 0, hits: 0, misses: 0, next: 0, times: [], window: 1.7 };
  C.SND.bell();
  emit('instructor', 'r_drill');
  return true;
}
export function resetPaper() { for (const t of C.world.targets) if (t.kind === 'paper') t.reset(); }

// ---- the crash-test dummies ----
export function dummyUpdate(u, dt) {
  const S = u.s;
  if (!u.alive) {
    u.deadT += dt;
    if (u.deadT > 4.5 && !u.gettingUp && !S.fly) { u.gettingUp = true; S.play('LayToIdle', { fade: 0.25, rate: 0.9 }); S.dead = false; }
    if (u.gettingUp && !S.act) { u.gettingUp = false; u.alive = true; u.hp = u.maxHp; S.place(u.home.x, u.home.z, u.home.yaw); S.resetActs(); }
    if (u.gettingUp) { S.pos.x = lerp(S.pos.x, u.home.x, dt * 0.5); S.pos.z = lerp(S.pos.z, u.home.z, dt * 0.5); }
    return { move: null };
  }
  // stand and sway; turn to face you
  const P = C.player;
  const face = P ? Math.atan2(P.s.pos.x - S.pos.x, P.s.pos.z - S.pos.z) : u.home.yaw;
  if (Math.hypot(S.pos.x - u.home.x, S.pos.z - u.home.z) > 0.3) return { move: Math.atan2(u.home.x - S.pos.x, u.home.z - S.pos.z), speed: S.vw * 0.6 };
  return { move: null, face: u.faceYou ? face : u.home.yaw };
}
void damage; void V;
