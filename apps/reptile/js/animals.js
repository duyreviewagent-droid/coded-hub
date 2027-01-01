// Reptile-Seek wild animals: 30 procedurally modelled, procedurally animated rainforest animals.
//
//   const animals = new Animals(world, { quality });   animals.update(dt, { player, camera, audio, caption, reduceMotion });
//   animals.list -> [{ kind, pos (Vector3), root (Object3D), state }]      animals.dispose()
//
// Each animal is one SkinnedMesh (bone-driven, no animation clips). Walkers use planted-foot IK gaits; birds fly with
// steering + Hermite take-off / landing curves, flap/glide and bank; insects flutter; the boa's body follows the exact
// path of its head (lateral undulation). Animals react to the player (size + speed) and call through ctx.audio.
import * as THREE from 'three';
import { RNG } from './tex.js';
import { bodyMaterial, glassWingMaterial, setSculptQuality, V3, clamp, lerp, smooth, angDiff, damp, aimBone, ik2, qEuler } from './animals_kit.js';
import * as M from './animals_models.js';

const PI = Math.PI, TAU = PI * 2;
const SIDE = new V3(1, 0, 0), UP = new V3(0, 1, 0);
const _v = new V3(), _v2 = new V3(), _v3 = new V3(), _H = new V3(), _K = new V3(), _A = new V3(), _F = new V3(), _P = new V3();
const _ax = new V3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();
const ease = t => t * t * (3 - 2 * t);
function herm(out, p0, v0, p1, v1, T, s) {
  const s2 = s * s, s3 = s2 * s, a = 2 * s3 - 3 * s2 + 1, b = s3 - 2 * s2 + s, c = -2 * s3 + 3 * s2, d = s3 - s2;
  return out.set(p0.x * a + v0.x * T * b + p1.x * c + v1.x * T * d, p0.y * a + v0.y * T * b + p1.y * c + v1.y * T * d, p0.z * a + v0.z * T * b + p1.z * c + v1.z * T * d);
}
function hermV(out, p0, v0, p1, v1, T, s) {
  const s2 = s * s, a = 6 * s2 - 6 * s, b = 3 * s2 - 4 * s + 1, c = -6 * s2 + 6 * s, d = 3 * s2 - 2 * s;
  return out.set((p0.x * a + v0.x * T * b + p1.x * c + v1.x * T * d) / T, (p0.y * a + v0.y * T * b + p1.y * c + v1.y * T * d) / T, (p0.z * a + v0.z * T * b + p1.z * c + v1.z * T * d) / T);
}
function setE(bone, x, y, z, order = 'XYZ') { _e.set(x, y, z, order); bone.quaternion.setFromEuler(_e); }

// ======================================================================= base
class Agent {
  constructor(sys, kind, tplKey, x, z, yaw) {
    this.sys = sys; this.w = sys.world; this.kind = kind; this.R = sys.R;
    const tpl = sys.tpl(tplKey); this.meta = tpl.meta;
    const inst = tpl.instance(tplKey === 'morpho' ? sys.matsMorpho : sys.mats);
    this.mesh = inst.mesh; this.b = inst.b; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.root = new THREE.Group(); this.root.add(this.mesh); this.root.name = 'animal:' + kind; sys.scene.add(this.root);
    this.pos = new V3(x, this.w.height(x, z), z); this.home = new V3(x, 0, z); this.yaw = yaw; this.t = this.R() * 100;
    this.state = 'idle'; this.timer = 1 + this.R() * 3; this.callT = 4 + this.R() * 25; this.alert = 0; this.fear = 0; this.far = false;
    this.fleeX = 0; this.fleeZ = 1;
  }
  rnd(a, b) { return a + (b - a) * this.R(); }
  // fear: o = {minS: smallest scary player size, a: radius per metre of player size, b: radius per m/s of player speed, c, max}
  threat(ctx, o) {
    const P = ctx.player; this.alert = 0; if (!P || !P.pos) return false;
    const S = P.S || .2, sp = P.speedNow || 0; if (S < o.minS) return false;
    const R = Math.min(o.max, (o.c || 0) + o.a * S + o.b * sp);
    const dx = this.pos.x - P.pos.x, dz = this.pos.z - P.pos.z, dy = (this.pos.y - P.pos.y) * (o.vy ?? 1), dh = Math.hypot(dx, dz) || 1e-3, d = Math.hypot(dh, dy);
    this.thD = d; this.fleeX = dx / dh; this.fleeZ = dz / dh;
    if (d < R * 1.8) this.alert = 1;
    return d < R;
  }
  call(ctx, kind, vol = 1) {
    const s = this.sys; if (!ctx.audio || s.callCool > 0) return false;
    if (this.camD > 70) return false;
    s.callCool = .7; try { ctx.audio.animal(kind, this.pos, vol); } catch (e) { /* audio is optional */ }
    return true;
  }
  // eyelids: periodic blinks (owls slow, birds quick), held shut by this.closed (0..1)
  blinkUpd(dt) {
    const L = this.meta.lids; if (!L || !L.length) return;
    this.blT = (this.blT ?? this.rnd(.5, 4)) - dt;
    if (this.blT < 0) { this.blS = 0; this.blT = this.rnd(2.2, 6.5) * (this.kind === 'owl' ? 1.6 : 1); if (this.R() < .2) this.blT = .25; }
    let k = 0; if (this.blS !== undefined && this.blS < 1) { this.blS += dt / (this.kind === 'owl' ? .35 : .17); k = Math.sin(Math.min(1, this.blS) * PI); }
    k = Math.max(k, this.closed || 0);
    for (const l of L) this.b[l.bone].quaternion.setFromAxisAngle(_ax.set(l.axis[0], l.axis[1], l.axis[2]), k * l.close);
  }
  dispose() { this.root.removeFromParent(); this.mesh.skeleton.dispose(); }
}

// ======================================================================= legs (planted-foot IK)
class Legs {
  constructor(ag, defs, o) {
    this.ag = ag; this.o = o; this.phase = ag.R();
    this.legs = defs.map((d, i) => ({ id: d.id, hip: new V3(...d.hip), lens: d.lens, front: d.front, side: Math.sign(d.hip[0]) || 1,
      pole: new V3(...(d.pole || (d.front ? [0, 0, -1] : [0, 0, 1]))), foot: new V3(), from: new V3(), swing: false, st: 0, dur: .3, prevP: 0, toe: 0,
      U: ag.b[d.id + 'U'], M: ag.b[d.id + 'M'], L: ag.b[d.id + 'L'], F: ag.b[d.id + 'F'] }));
    this.pivot = new V3(...(ag.meta.bodyPivot || [0, 0, 0]));
    this.footH = ag.meta.footH || 0;
  }
  home(l, out) { const a = this.ag, c = Math.cos(a.yaw), s = Math.sin(a.yaw); out.set(a.pos.x + c * l.hip.x + s * l.hip.z, 0, a.pos.z - s * l.hip.x + c * l.hip.z); out.y = a.w.height(out.x, out.z); return out; }
  reset() { for (const l of this.legs) { this.home(l, l.foot); l.swing = false; } }
  gait(speed) { for (const g of this.o.gaits) if (speed <= g.max) return g; return this.o.gaits[this.o.gaits.length - 1]; }
  update(dt, speed, vx, vz) {
    const g = this.gait(speed), stride = g.stride, freq = speed / stride, moving = speed > .04;
    this.phase = (this.phase + freq * dt) % 1;
    const stanceT = moving ? g.duty * stride / speed : 0;
    let swinging = 0; for (const l of this.legs) if (l.swing) swinging++;
    this.legs.forEach((l, i) => {
      const p = (this.phase + g.offs[i]) % 1;
      this.home(l, _v);
      const dHome = Math.hypot(l.foot.x - _v.x, l.foot.z - _v.z);
      if (!l.swing) {
        const crossed = moving && (p >= l.prevP ? (l.prevP < g.duty && g.duty <= p) : (l.prevP < g.duty || g.duty <= p));
        const settle = !moving && dHome > this.o.tol && swinging === 0;
        const over = dHome > stride * .75 + this.o.tol;
        if (crossed || settle || over) { l.swing = true; l.st = 0; l.from.copy(l.foot); l.dur = moving ? clamp((1 - g.duty) * stride / speed, .07, .45) : this.o.settleT || .22; swinging++; }
      }
      l.prevP = p;
      if (l.swing) {
        l.st = Math.min(1, l.st + dt / l.dur);
        const lead = moving ? stanceT * .5 + (1 - l.st) * l.dur : 0;
        _v2.set(_v.x + vx * lead, 0, _v.z + vz * lead); _v2.y = this.ag.w.height(_v2.x, _v2.z);
        const k = ease(l.st);
        l.foot.x = lerp(l.from.x, _v2.x, k); l.foot.z = lerp(l.from.z, _v2.z, k);
        l.foot.y = lerp(l.from.y, _v2.y, k) + Math.sin(l.st * PI) * (g.lift || this.o.lift) * (moving ? 1 : .5);
        l.toe = Math.sin(l.st * PI);
        if (l.st >= 1) { l.swing = false; l.toe = 0; }
      }
    });
  }
  // IK: body bone must be updated (matrix) first; root matrixWorld valid
  pose(inv, footQ) {
    const body = this.ag.b.body; body.updateMatrix();
    for (const l of this.legs) {
      _H.copy(l.hip).sub(this.pivot).applyMatrix4(body.matrix);
      _F.copy(l.foot).applyMatrix4(inv); _F.y += this.footH;
      if (l.lens.length === 3) {
        const a = l.front ? -(.08 + 1.2 * l.toe * this.o.flexF) : (.25 + .5 * l.toe * this.o.flexH);
        _A.set(_F.x, _F.y + Math.cos(a) * l.lens[2], _F.z - Math.sin(a) * l.lens[2]);
        ik2(_H, _A, l.lens[0], l.lens[1], l.pole, _K);
        _v.subVectors(_F, _A).normalize(); _F.copy(_A).addScaledVector(_v, l.lens[2]);
        aimBone(l.U, _H, _K, SIDE); aimBone(l.M, _K, _A, SIDE); aimBone(l.L, _A, _F, SIDE);
      } else {
        ik2(_H, _F, l.lens[0], l.lens[1], l.pole, _K);
        aimBone(l.U, _H, _K, SIDE); aimBone(l.M, _K, _F, SIDE);
      }
      l.F.position.copy(_F);
      if (footQ) l.F.quaternion.copy(footQ); else l.F.quaternion.identity();
      if (l.toe) { _q.setFromAxisAngle(SIDE, l.toe * (this.o.toeFlex ?? .6)); l.F.quaternion.multiply(_q); }
    }
  }
}

// ======================================================================= ground walkers
const WALK = {
  deer: { r: .35, walk: .9, trot: 2.2, run: 7, turn: 2.2, acc: 3, lift: .09, tol: .06, flexF: 1, flexH: 1,
    gaits: [{ max: 1.4, stride: .75, duty: .66, offs: [.25, .75, 0, .5] }, { max: 3.5, stride: 1.1, duty: .45, offs: [0, .5, .5, 0] }, { max: 99, stride: 2.6, duty: .28, offs: [.55, .62, 0, .08], lift: .2 }],
    fear: { minS: .9, a: 5, b: 1.5, c: 2, max: 22 }, call: 'deer', home: 22 },
  peccary: { r: .3, walk: .7, trot: 1.8, run: 5, turn: 2.5, acc: 4, lift: .06, tol: .05, flexF: .8, flexH: .7,
    gaits: [{ max: 1.1, stride: .5, duty: .65, offs: [.25, .75, 0, .5] }, { max: 99, stride: .8, duty: .42, offs: [0, .5, .5, 0] }],
    fear: { minS: .9, a: 4, b: 1.2, c: 1, max: 16 }, call: 'boar', home: 20 },
  tapir: { r: .55, walk: .7, trot: 1.6, run: 3.2, turn: 1.2, acc: 1.5, lift: .1, tol: .08, flexF: .7, flexH: .6,
    gaits: [{ max: 1.2, stride: 1.0, duty: .68, offs: [.25, .75, 0, .5] }, { max: 99, stride: 1.5, duty: .45, offs: [0, .5, .5, 0] }],
    fear: { minS: 2, a: 3, b: 1, c: 0, max: 10 }, call: 'tapir', home: 25, water: true },
  monkey: { r: .2, walk: .7, trot: 1.6, run: 3.5, turn: 3, acc: 5, lift: .05, tol: .04, flexF: .6, flexH: .5,
    gaits: [{ max: 1.0, stride: .4, duty: .62, offs: [.25, .75, 0, .5] }, { max: 99, stride: .8, duty: .35, offs: [.5, .6, 0, .1] }],
    fear: { minS: .4, a: 5, b: 1.5, c: 0, max: 16 }, call: 'monkey', home: 16 },
  tortoise: { r: .2, walk: .07, trot: .1, run: .12, turn: .5, acc: .2, lift: .025, tol: .025, flexF: .3, flexH: .3, settleT: .6, toeFlex: .2,
    gaits: [{ max: 99, stride: .1, duty: .8, offs: [.5, 0, 0, .5] }], fear: { minS: .4, a: 2, b: .5, c: 0, max: 3 }, call: 'tortoise', home: 6 },
  fowl: { r: .15, walk: .45, trot: 1.4, run: 3.2, turn: 4, acc: 6, lift: .045, tol: .035, flexF: 0, flexH: 0, toeFlex: .9,
    gaits: [{ max: .8, stride: .22, duty: .62, offs: [0, .5] }, { max: 99, stride: .5, duty: .45, offs: [0, .5] }],
    fear: { minS: .5, a: 4, b: 1.5, c: .5, max: 12 }, call: 'junglefowl', home: 14 },
};
class Walker extends Agent {
  constructor(sys, kind, tplKey, x, z, yaw, cfgKey) {
    super(sys, kind, tplKey, x, z, yaw);
    this.cfg = WALK[cfgKey]; this.speed = 0; this.tSpeed = 0; this.tx = x; this.tz = z; this.gy = this.pos.y;
    const defs = this.meta.legs.map(l => Object.assign({}, l, kind === 'tortoise' ? { pole: [Math.sign(l.hip[0]), -.2, l.front ? -.6 : .5] } : {}));
    this.legs = new Legs(this, defs, this.cfg);
    this.legs.reset(); this.pitch = 0; this.roll = 0; this.bodyY = 0;
    this.look = { yaw: 0, pitch: 0, ty: 0, tp: 0, next: 0 }; this.neckDown = 0; this.tNeckDown = 0; this.ear = [0, 0]; this.tailK = 0;
    this.pivot = new V3(...(this.meta.bodyPivot || [0, 0, 0])); this.lean = 0; this.sit = 0; this.tSit = 0; this.withdraw = 0;
    this.flock = null; this.yawRate = 0;
  }
  blocked(x, z) {
    const w = this.w, c = this.cfg;
    if (!w.insideBox(x, z, 3) || Math.hypot(x, z) > 75) return true;
    if (c.water) { if (w.terrainH(x, z) < w.waterLevel - .45) return true; _v3.set(x, 0, z); const ox = x, oz = z; w.collide(_v3, c.r); return Math.abs(_v3.x - ox) + Math.abs(_v3.z - oz) > .01; }
    return !w.isFree(x, z, c.r) || this.sys.nearGiant(x, z, c.r);
  }
  pickTarget(r) { for (let i = 0; i < 12; i++) { const a = this.R() * TAU, d = r * (.3 + .7 * this.R()); const x = this.home.x + Math.cos(a) * d, z = this.home.z + Math.sin(a) * d; if (!this.blocked(x, z)) { this.tx = x; this.tz = z; return true; } } this.tx = this.home.x; this.tz = this.home.z; return false; }
  steer(dt) {
    const c = this.cfg; let dx = this.tx - this.pos.x, dz = this.tz - this.pos.z; const d = Math.hypot(dx, dz);
    let want = d > .05 ? Math.atan2(dx, dz) : this.yaw;
    if (this.tSpeed > .01) { // obstacle look-ahead: rotate the wanted heading to a free one
      const look = c.r * 1.5 + this.speed * .7;
      for (const off of [0, .45, -.45, .9, -.9, 1.4, -1.4, 2.1, -2.1, PI]) { const a = want + off; if (!this.blocked(this.pos.x + Math.sin(a) * look, this.pos.z + Math.cos(a) * look)) { want = a; break; } }
    }
    const turn = c.turn * (this.speed > c.trot ? .8 : 1);
    const dy = clamp(angDiff(this.yaw, want), -turn * dt, turn * dt);
    this.yawRate = damp(this.yawRate, dy / Math.max(dt, 1e-4), 8, dt);
    this.yaw += dy;
    // slow down for sharp turns and on arrival
    let ts = this.tSpeed * clamp(1.2 - Math.abs(angDiff(this.yaw, want)) / 1.6, .15, 1);
    if (d < .6 && this.state !== 'flee') ts *= d / .6;
    const acc = c.acc * (ts < this.speed ? 1.6 : 1);
    this.speed += clamp(ts - this.speed, -acc * dt, acc * dt);
    return d;
  }
  move(dt) {
    const vx = Math.sin(this.yaw) * this.speed, vz = Math.cos(this.yaw) * this.speed;
    this.pos.x += vx * dt; this.pos.z += vz * dt;
    const ox = this.pos.x, oz = this.pos.z; this.w.collide(this.pos, this.cfg.r * .8);
    if (Math.abs(this.pos.x - ox) + Math.abs(this.pos.z - oz) > .001) this.speed *= .9;
    this.vx = vx; this.vz = vz;
  }
  // per-species behaviour sets tSpeed, tx/tz, look targets, neckDown ...
  brain(dt, ctx) {}
  update(dt, ctx) {
    this.t += dt; this.timer -= dt; this.callT -= dt;
    this.brain(dt, ctx);
    this.steer(dt); this.move(dt);
    if (this.far) { this.pos.y = this.w.height(this.pos.x, this.pos.z); this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; return; }
    this.animate(dt, ctx);
  }
  animate(dt, ctx) {
    const c = this.cfg, b = this.b, w = this.w;
    // ground & body attitude from the ground under the front and hind feet
    const fwdX = Math.sin(this.yaw), fwdZ = Math.cos(this.yaw), L = (this.meta.len || 1) * .35;
    const hF = w.height(this.pos.x + fwdX * L, this.pos.z + fwdZ * L), hB = w.height(this.pos.x - fwdX * L, this.pos.z - fwdZ * L);
    const hC = w.height(this.pos.x, this.pos.z);
    this.gy = damp(this.gy, Math.max(hC, (hF + hB) / 2), 12, dt); this.pos.y = this.gy;
    this.pitch = damp(this.pitch, Math.atan2(hF - hB, 2 * L) * .8, 6, dt);
    this.root.position.copy(this.pos); this.root.rotation.set(0, this.yaw, 0); this.root.updateMatrixWorld();
    _inv.copy(this.root.matrixWorld).invert();
    this.legs.update(dt, this.speed, this.vx, this.vz);
    // body: bob with the gait, lean into turns, crouch / sit
    const g = this.legs.gait(this.speed), ph = this.legs.phase;
    const bob = this.speed > .05 ? -Math.abs(Math.sin(ph * TAU)) * (g.duty < .35 ? .06 : .015) * Math.min(1, this.speed) * (this.meta.len || 1) * .5 : 0;
    this.lean = damp(this.lean, clamp(-this.yawRate * this.speed * .05, -.18, .18), 5, dt);
    const gallopPitch = g.duty < .35 ? Math.sin(ph * TAU + 1) * .06 : 0;
    // average foot height lowers the body on uneven ground
    let fy = 0; for (const l of this.legs.legs) fy += l.foot.y; fy = fy / this.legs.legs.length - this.gy;
    this.bodyY = damp(this.bodyY, Math.min(fy, .3) + bob - this.crouch(), 10, dt);
    b.body.position.set(this.pivot.x, this.pivot.y + this.bodyY, this.pivot.z);
    // weight shift: slow idle sway, side-to-side roll with each step
    const mvK = Math.min(1, this.speed), sway = (1 - mvK) * Math.sin(this.t * .37 + this.home.x) * .02 + Math.sin(ph * TAU) * .035 * mvK * (g.duty > .5 ? 1 : .4);
    setE(b.body, -this.pitch + gallopPitch + this.bodyPitch(), Math.sin(ph * TAU) * .03 * mvK, this.lean + sway, 'YXZ');
    const br = 1 + Math.sin(this.t * (this.speed > 2 ? 9 : 2.2)) * .012; b.body.scale.set(br, 1 + (br - 1) * .5, 1);
    this.legs.pose(_inv, null);
    this.head(dt, ctx);
  }
  crouch() { return 0; }
  bodyPitch() { return 0; }
  // head look (yaw/pitch split between neck and head), neck lowering for grazing/rooting
  head(dt, ctx) {
    const b = this.b, L = this.look;
    L.next -= dt;
    if (this.alert && ctx.player && ctx.player.pos) { // stare at the player
      _v.copy(ctx.player.pos).sub(this.pos); const a = angDiff(this.yaw, Math.atan2(_v.x, _v.z)); L.ty = clamp(a, -1.4, 1.4); L.tp = clamp(-Math.atan2(_v.y, Math.hypot(_v.x, _v.z)), -.5, .5);
    } else if (L.next < 0) { L.next = this.kind === 'monkey' ? this.rnd(.35, 1.6) : this.rnd(.8, 3.5); L.ty = this.speed > .3 ? this.rnd(-.25, .25) : this.rnd(-1, 1); L.tp = this.rnd(-.25, .2); }
    const k = this.kind === 'fowl' ? 14 : this.kind === 'monkey' ? 11 : 5;
    L.yaw = damp(L.yaw, L.ty, k, dt); L.pitch = damp(L.pitch, L.tp, k, dt);
    this.neckDown = damp(this.neckDown, this.tNeckDown, 3.5, dt);
    const nod = this.speed > .05 ? Math.sin(this.legs.phase * TAU * 2 + .6) * .045 * Math.min(1, this.speed) : Math.sin(this.t * .9) * .012;
    setE(b.neck, this.neckDown * this.neckRange() + L.pitch * .4 + this.pitch * .5 + nod, L.yaw * .45, 0, 'YXZ');
    setE(b.head, L.pitch * .6 - this.neckDown * this.neckRange() * .25, L.yaw * .55, Math.sin(this.t * .7) * .04, 'YXZ');
    if (b.earL) { for (let i = 0; i < 2; i++) { if (this.R() < dt * .25) this.ear[i] = 1; this.ear[i] = Math.max(0, this.ear[i] - dt * 5); }
      const al = this.alert ? -.35 : 0; setE(b.earL, al + Math.sin(this.ear[0] * PI) * .5, 0, Math.sin(this.ear[0] * PI * 2) * .3); setE(b.earR, al + Math.sin(this.ear[1] * PI) * .5, 0, -Math.sin(this.ear[1] * PI * 2) * .3); }
  }
  neckRange() { return 1; }
}

// ---------------------------------------------------------------- deer (red brocket)
class Deer extends Walker {
  constructor(sys, x, z, yaw) { super(sys, 'deer', 'deer', x, z, yaw, 'deer'); this.state = 'graze'; this.flick = 0; }
  neckRange() { return 1.05; }
  brain(dt, ctx) {
    const c = this.cfg, scared = this.threat(ctx, c.fear);
    if (scared && this.state !== 'flee') { this.state = 'flee'; this.timer = this.rnd(3, 5); this.flick = 1; if (this.R() < .7) this.call(ctx, 'deer'); }
    if (this.state === 'flee') { this.tx = this.pos.x + this.fleeX * 15; this.tz = this.pos.z + this.fleeZ * 15; this.tSpeed = c.run; this.tNeckDown = -.15;
      if (this.timer < 0 && !scared) { this.state = 'alert'; this.timer = this.rnd(3, 6); } return; }
    if (this.alert && this.state !== 'alert' && this.state !== 'flee') { this.state = 'alert'; this.timer = this.rnd(2, 5); }
    if (this.state === 'alert') { this.tSpeed = 0; this.tNeckDown = -.12; this.tx = this.pos.x; this.tz = this.pos.z; if (this.timer < 0) { this.state = 'walk'; this.pickTarget(c.home); } return; }
    if (this.state === 'graze') { this.tNeckDown = 1; this.tSpeed = this.stepT > 0 ? .25 : 0; this.stepT = (this.stepT || 0) - dt;
      if (this.R() < dt * .2) { this.stepT = .9; const a = this.yaw + this.rnd(-.8, .8); this.tx = this.pos.x + Math.sin(a); this.tz = this.pos.z + Math.cos(a); }
      if (this.R() < dt * .12) { this.state = 'vigil'; this.timer = this.rnd(1.5, 4); }
      if (this.timer < 0) { this.state = 'walk'; this.pickTarget(c.home); } }
    else if (this.state === 'vigil') { this.tNeckDown = -.05; this.tSpeed = 0; if (this.timer < 0) { this.state = 'graze'; this.timer = this.rnd(6, 15); } }
    else if (this.state === 'walk') { this.tNeckDown = .15; this.tSpeed = c.walk;
      if (Math.hypot(this.tx - this.pos.x, this.tz - this.pos.z) < .5) { this.state = 'graze'; this.timer = this.rnd(8, 20); } }
    if (this.callT < 0) { this.callT = this.rnd(30, 70); if (this.state !== 'graze') this.call(ctx, 'deer', .6); }
  }
  head(dt, ctx) { super.head(dt, ctx); this.flick = Math.max(0, this.flick - dt * .5); const f = this.flick > 0 || this.state === 'flee' ? 1 : 0;
    setE(this.b.t0, f * 1.4 - .1, Math.sin(this.t * 3) * .12, 0);
    if (this.state === 'graze' && this.neckDown > .8) { this.b.head.rotation.x += Math.sin(this.t * 9) * .04; this.b.head.updateMatrix(); } }
}
// ---------------------------------------------------------------- collared peccary
class Peccary extends Walker {
  constructor(sys, x, z, yaw) { super(sys, 'peccary', 'peccary', x, z, yaw, 'peccary'); this.state = 'root'; }
  neckRange() { return .55; }
  brain(dt, ctx) {
    const c = this.cfg, scared = this.threat(ctx, c.fear);
    if (scared && this.state !== 'flee') { this.state = 'flee'; this.timer = this.rnd(2.5, 4); this.call(ctx, 'boar'); }
    const lead = this.flock && this.flock[0] !== this ? this.flock[0] : null;
    if (this.state === 'flee') { this.tx = this.pos.x + this.fleeX * 10; this.tz = this.pos.z + this.fleeZ * 10; this.tSpeed = c.run; this.tNeckDown = 0; if (this.timer < 0 && !scared) { this.state = 'walk'; this.pickTarget(c.home); } return; }
    if (this.state === 'root') { this.tNeckDown = 1; this.tSpeed = .18; if (this.timer < 0 || Math.hypot(this.tx - this.pos.x, this.tz - this.pos.z) < .3) { const a = this.yaw + this.rnd(-1.2, 1.2); this.tx = this.pos.x + Math.sin(a) * 1.5; this.tz = this.pos.z + Math.cos(a) * 1.5; this.timer = this.rnd(2, 6); if (this.R() < .25) { this.state = 'walk'; this.pickTarget(c.home); } } }
    else if (this.state === 'walk') { this.tNeckDown = .2; this.tSpeed = this.R() < .002 ? c.trot : (this.tSpeed > c.walk ? this.tSpeed : c.walk);
      if (lead) { this.tx = lead.pos.x - Math.sin(lead.yaw) * 1.2 + 1; this.tz = lead.pos.z - Math.cos(lead.yaw) * 1.2; }
      if (Math.hypot(this.tx - this.pos.x, this.tz - this.pos.z) < .5) { this.state = 'root'; this.timer = this.rnd(4, 10); } }
    if (lead && this.state === 'root' && lead.pos.distanceTo(this.pos) > 5) { this.state = 'walk'; }
    if (this.callT < 0) { this.callT = this.rnd(15, 40); this.call(ctx, 'boar', .7); }
  }
  head(dt, ctx) { super.head(dt, ctx); if (this.neckDown > .7) { this.b.head.rotation.x += Math.max(0, Math.sin(this.t * 7)) * .12; this.b.head.rotation.y += Math.sin(this.t * 2.3) * .2; this.b.head.updateMatrix(); }
    setE(this.b.t0, .4 + Math.sin(this.t * 8) * .25 * (this.speed > .1 ? 0 : 1), Math.sin(this.t * 5) * .3, 0); }
}
// ---------------------------------------------------------------- Baird's tapir
class Tapir extends Walker {
  constructor(sys, x, z, yaw) { super(sys, 'tapir', 'tapir', x, z, yaw, 'tapir'); this.state = 'walk'; this.pickTarget(this.cfg.home); }
  neckRange() { return .45; }
  brain(dt, ctx) {
    const c = this.cfg, scared = this.threat(ctx, c.fear);
    if (scared && this.state !== 'flee') { this.state = 'flee'; this.timer = 5; this.call(ctx, 'tapir'); }
    if (this.state === 'flee') { this.tx = this.pos.x + this.fleeX * 10; this.tz = this.pos.z + this.fleeZ * 10; this.tSpeed = c.run; if (this.timer < 0 && !scared) { this.state = 'walk'; this.pickTarget(c.home); } return; }
    if (this.state === 'walk') { this.tSpeed = c.walk; this.tNeckDown = .35; if (Math.hypot(this.tx - this.pos.x, this.tz - this.pos.z) < .8) { this.state = 'browse'; this.timer = this.rnd(6, 14); } }
    else { this.tSpeed = 0; this.tNeckDown = Math.sin(this.t * .3) > 0 ? .8 : -.1; if (this.timer < 0) { this.state = 'walk'; this.pickTarget(c.home); } }
    if (this.callT < 0) { this.callT = this.rnd(40, 90); this.call(ctx, 'tapir', .6); }
  }
  head(dt, ctx) { super.head(dt, ctx); this.b.head.rotation.x += Math.sin(this.t * 1.7) * .04; this.b.head.rotation.y += Math.sin(this.t * 1.1) * .06; this.b.head.updateMatrix(); }
}
// ---------------------------------------------------------------- white-faced capuchin (on the ground: walks, sits, eats)
const _M = new V3();
class Monkey extends Walker {
  constructor(sys, x, z, yaw) { super(sys, 'monkey', 'monkey', x, z, yaw, 'monkey'); this.state = 'sit'; this.timer = this.rnd(3, 8); this.hand = 0; }
  neckRange() { return .5; }
  crouch() { return this.sit * .1; }
  bodyPitch() { return -this.sit * .85; }
  brain(dt, ctx) {
    const c = this.cfg, scared = this.threat(ctx, c.fear);
    if (scared && this.state !== 'flee') { this.state = 'flee'; this.timer = this.rnd(3, 5); this.call(ctx, 'monkey'); }
    this.tSit = this.state === 'sit' ? 1 : 0; this.sit = damp(this.sit, this.tSit, 4, dt);
    if (this.state === 'flee') { this.tx = this.pos.x + this.fleeX * 12; this.tz = this.pos.z + this.fleeZ * 12; this.tSpeed = c.run; this.tNeckDown = 0; if (this.timer < 0 && !scared) { this.state = 'sit'; this.timer = this.rnd(3, 6); } return; }
    if (this.state === 'sit') { this.tSpeed = 0; this.tx = this.pos.x; this.tz = this.pos.z; this.tNeckDown = -.1; if (this.timer < 0) { this.state = 'walk'; this.pickTarget(c.home); } }
    else { this.tSpeed = this.sit > .1 ? 0 : (this.runT > 0 ? c.trot : c.walk); this.runT = (this.runT || 0) - dt; if (this.R() < dt * .1) this.runT = 1.5; this.tNeckDown = .1;
      if (Math.hypot(this.tx - this.pos.x, this.tz - this.pos.z) < .4) { this.state = 'sit'; this.timer = this.rnd(4, 12); } }
    if (this.callT < 0) { this.callT = this.rnd(12, 35); this.call(ctx, 'monkey', .8); }
  }
  animate(dt, ctx) {
    super.animate(dt, ctx);
    const b = this.b, s = this.sit;
    if (s > .01) { // sitting: hind feet forward of the hips, one hand to the mouth, the other resting on the knee
      this.hand = (this.hand + dt * .5) % 1;
      const eat = Math.sin(this.hand * TAU) > 0 ? smooth(Math.sin(this.hand * TAU) * 4) : 0;
      setE(b.neck, .6 * s + this.look.pitch * .4, this.look.yaw * .5, 0, 'YXZ'); setE(b.head, .35 * s + this.look.pitch * .5 + eat * .15, this.look.yaw * .5, Math.sin(this.t * .9) * .12, 'YXZ');
      b.body.updateMatrixWorld(true);
      _M.set(.012, .318 - .33, .262 - .19).applyMatrix4(b.head.matrixWorld).applyMatrix4(_inv); // the mouth (head-bone space -> root space)
      for (const l of this.legs.legs) {
        _H.copy(l.hip).sub(this.legs.pivot).applyMatrix4(b.body.matrix);
        if (l.front) {
          _F.set(l.side * .07, .1, .17);
          if (l.side > 0 && eat) _F.lerp(_M, eat);
        } else _F.set(l.side * .08, this.legs.footH, .1);
        _v.copy(l.foot).applyMatrix4(_inv); _v.y += this.legs.footH; _F.lerp(_v, 1 - s);
        const toMouth = l.front && l.side > 0 ? eat * s : 0; // eating hand: wrist below the hand, fingers up to the mouth
        _A.copy(_F); _A.y += l.lens[2] * (l.front ? lerp(.4, -.9, toMouth) : .6); _A.z -= l.lens[2] * (l.front ? lerp(.9, -.3, toMouth) : .8);
        ik2(_H, _A, l.lens[0], l.lens[1], l.front ? _v2.set(l.side * .5, -1, -.3) : _v2.set(.3 * l.side, .4, 1), _K);
        aimBone(l.U, _H, _K, SIDE); aimBone(l.M, _K, _A, SIDE); aimBone(l.L, _A, _F, SIDE); l.F.position.copy(_F);
      }
    }
    // tail: carried in a low arch with a travelling wave when walking; laid along the ground and curled to one side when sitting
    const mv = Math.min(1, this.speed / .6), side = Math.sin(this.home.z) > 0 ? 1 : -1;
    for (let i = 0; i < 5; i++) {
      const wave = Math.sin(this.t * (1.4 + mv * 2) - i * .8) * (.06 + .05 * mv) * (i ? 1 : .5);
      const walkX = i === 0 ? .3 : -.1 - i * .03, sitX = i === 0 ? -.35 : (i === 1 ? -.25 : .06);
      setE(b['t' + i], lerp(walkX, sitX, s) + wave, (Math.sin(this.t * .7 - i * .6) * .12 + s * side * (i ? .38 : .2)), 0);
    }
    if (s > .01) { // sitting: breathing + small postural sway
      b.body.rotation.z += Math.sin(this.t * .6 + 1) * .03 * s; b.body.updateMatrix(); }
  }
}
// ---------------------------------------------------------------- red-footed tortoise
class Tortoise extends Walker {
  constructor(sys, x, z, yaw) { super(sys, 'tortoise', 'tortoise', x, z, yaw, 'tortoise'); this.state = 'walk'; this.pickTarget(this.cfg.home); }
  crouch() { return this.withdraw * .03; }
  brain(dt, ctx) {
    const c = this.cfg, scared = this.threat(ctx, c.fear);
    this.withdraw = damp(this.withdraw, scared ? 1 : 0, scared ? 6 : .6, dt); this.closed = smooth(this.withdraw * 1.5 - .2);
    if (scared || this.withdraw > .3) { this.tSpeed = 0; this.tx = this.pos.x; this.tz = this.pos.z; return; }
    if (this.state === 'walk') { this.tSpeed = c.walk; if (Math.hypot(this.tx - this.pos.x, this.tz - this.pos.z) < .2 || this.timer < -60) { this.state = 'rest'; this.timer = this.rnd(5, 20); } }
    else { this.tSpeed = 0; if (this.timer < 0) { this.state = 'walk'; this.pickTarget(c.home); this.timer = 0; } }
  }
  head(dt, ctx) {
    const b = this.b, w = this.withdraw, L = this.look; L.next -= dt;
    if (L.next < 0) { L.next = this.rnd(2, 6); L.ty = this.rnd(-.6, .6); L.tp = this.rnd(-.3, .3); }
    L.yaw = damp(L.yaw, L.ty, 1.2, dt); L.pitch = damp(L.pitch, L.tp, 1.2, dt);
    const ext = 1 - w;
    b.neck.position.copy(b.neck.userData.rest); b.neck.position.z -= w * .09; b.neck.position.y -= w * .01;
    setE(b.neck, L.pitch * .5 + .15 + Math.sin(this.t * 1.1) * .03 * ext, L.yaw * .5 * ext, 0, 'YXZ'); setE(b.head, L.pitch * .5 - .1, L.yaw * .5 * ext, 0, 'YXZ');
    const s = .4 + .6 * ext; b.neck.scale.setScalar(s);
    for (const l of this.legs.legs) l.U.scale.setScalar(.6 + .4 * ext);
  }
}
// ---------------------------------------------------------------- red junglefowl (biped, head-bob, pecking)
class Fowl extends Walker {
  constructor(sys, x, z, yaw, sex) {
    super(sys, 'junglefowl', 'fowl_' + sex, x, z, yaw, 'fowl'); this.sex = sex; this.state = 'peck'; this.peck = 0; this.bobZ = 0;
    this.meta.bodyPivot = [0, 0, 0]; this.legs.pivot.set(0, 0, 0); this.legs.footH = this.meta.footH;
    this.standH = (this.meta.legLen * .88 - this.meta.hip[1]);
  }
  animate(dt, ctx) {
    // birds: root at the body centre; hips must reach the ground
    this.pivot.set(0, this.standH, 0);
    super.animate(dt, ctx);
    const b = this.b, run = this.state === 'flee';
    const open = run ? .2 + .15 * Math.sin(this.t * 25) : 0;
    for (const s of ['L', 'R']) { const k = s === 'L' ? 1 : -1;
      b['f' + s].scale.setScalar(1 - open * .3); setE(b['f' + s], 0, 0, k * open * .8);
      b['w' + s + '1'].scale.setScalar(Math.max(.01, open * 1.2)); setE(b['w' + s + '1'], 0, k * .9, k * (.3 + Math.sin(this.t * 25) * .6)); }
    setE(b.tail, (this.sex === 'm' ? -.05 : -.15) + Math.sin(this.t * 1.3) * .03, Math.sin(this.t * .8) * .05, 0);
  }
  brain(dt, ctx) {
    const c = this.cfg, scared = this.threat(ctx, c.fear);
    if (scared && this.state !== 'flee') { this.state = 'flee'; this.timer = this.rnd(2, 4); this.call(ctx, 'junglefowl', 1); }
    if (this.state === 'flee') { this.tx = this.pos.x + this.fleeX * 8; this.tz = this.pos.z + this.fleeZ * 8; this.tSpeed = c.run; if (this.timer < 0 && !scared) { this.state = 'walk'; this.pickTarget(c.home); } return; }
    if (this.state === 'peck') { this.tSpeed = 0; if (this.R() < dt * .9) this.peck = 1; if (this.R() < dt * .5) { this.state = 'step'; this.timer = this.rnd(.4, 1.2); const a = this.yaw + this.rnd(-1, 1); this.tx = this.pos.x + Math.sin(a) * .6; this.tz = this.pos.z + Math.cos(a) * .6; }
      if (this.R() < dt * .06) { this.state = 'walk'; this.pickTarget(c.home); } }
    else if (this.state === 'step') { this.tSpeed = c.walk * .7; if (this.timer < 0) this.state = 'peck'; }
    else if (this.state === 'walk') { this.tSpeed = c.walk; if (Math.hypot(this.tx - this.pos.x, this.tz - this.pos.z) < .4) { this.state = 'peck'; } }
    if (this.callT < 0) { this.callT = this.rnd(25, 60); if (this.sex === 'm') { this.call(ctx, 'junglefowl', 1); this.crow = 1.6; } }
  }
  head(dt, ctx) {
    const b = this.b, L = this.look; L.next -= dt;
    if (this.alert && ctx.player?.pos) { _v.copy(ctx.player.pos).sub(this.pos); L.ty = clamp(angDiff(this.yaw, Math.atan2(_v.x, _v.z)), -1.3, 1.3); }
    else if (L.next < 0) { L.next = this.rnd(.3, 1.4); L.ty = this.rnd(-.9, .9); L.tp = this.rnd(-.2, .2); }
    L.yaw = damp(L.yaw, L.ty, 20, dt); L.pitch = damp(L.pitch, L.tp, 20, dt); // birds move the head in quick saccades
    this.peck = Math.max(0, this.peck - dt * 3.5); const pk = Math.sin(this.peck * PI);
    this.crow = Math.max(0, (this.crow || 0) - dt); const cr = this.crow > 0 ? Math.sin(Math.min(1, this.crow / 1.6) * PI) : 0;
    // head-bob: the head holds still in the world during most of each step, then thrusts forward
    const sp = this.speed, step = this.legs.gait(sp).stride / 2;
    if (sp > .05) { const p = (this.legs.phase * 2) % 1; const amp = Math.min(.035, sp * step / sp * .35); this.bobZ = p < .7 ? amp * (1 - 2 * p / .7) : amp * (-1 + 2 * (p - .7) / .3); }
    else this.bobZ = damp(this.bobZ, 0, 6, dt);
    setE(b.neck, pk * 1.25 + (this.state === 'peck' ? .25 : 0) - cr * .5 + this.pitch * .4, L.yaw * .3, 0, 'YXZ');
    b.head.position.copy(b.head.userData.rest); b.head.position.z += this.bobZ;
    setE(b.head, -pk * .3 + L.pitch - cr * .5, L.yaw * .7, Math.sin(this.t * 1.3) * .1, 'YXZ');
    setE(b.jaw, cr * .45 + pk * .15, 0, 0);
  }
}

// ======================================================================= squirrel (local-frame bounding gait; climbs trunks)
class Squirrel extends Agent {
  constructor(sys, x, z, yaw) {
    super(sys, 'squirrel', 'squirrel', x, z, yaw);
    this.speed = 0; this.tSpeed = 0; this.phase = 0; this.state = 'pause'; this.timer = 1; this.tx = x; this.tz = z;
    this.legsD = this.meta.legs.map(l => ({ id: l.id, hip: new V3(...l.hip), lens: l.lens, front: l.front, pole: new V3(0, 0, l.front ? -1 : 1), off: l.front ? (l.hip[0] > 0 ? .5 : .56) : (l.hip[0] > 0 ? 0 : .06),
      U: this.b[l.id + 'U'], M: this.b[l.id + 'M'], L: this.b[l.id + 'L'], F: this.b[l.id + 'F'] }));
    this.pivot = new V3(...this.meta.bodyPivot); this.climb = null; this.cy = 0; this.sitUp = 0; this.flick = 0; this.q = new THREE.Quaternion(); this.qT = new THREE.Quaternion();
  }
  nearTree(maxD) { let best = null, bd = maxD; for (const t of this.sys.climbTrees) { const d = Math.hypot(t.x - this.pos.x, t.z - this.pos.z); if (d < bd) { bd = d; best = t; } } return best; }
  update(dt, ctx) {
    this.t += dt; this.timer -= dt; this.callT -= dt;
    const scared = this.threat(ctx, { minS: .3, a: 6, b: 1.5, c: .5, max: 10 });
    if (scared && this.state !== 'flee' && !this.climb) { const t = this.nearTree(12); if (t) { this.state = 'flee'; this.tree = t; this.call(ctx, 'squirrel'); } }
    if (this.climb) return this.updateClimb(dt, ctx, scared);
    // ground behaviour: dash - stop - look - nibble
    if (this.state === 'flee' || this.state === 'toTree') { const t = this.tree, a = Math.atan2(this.pos.x - t.x, this.pos.z - t.z); this.tx = t.x + Math.sin(a) * (t.rAt(0.3) + .02); this.tz = t.z + Math.cos(a) * (t.rAt(.3) + .02); this.tSpeed = this.state === 'flee' ? 4.5 : 2.5;
      if (Math.hypot(this.tx - this.pos.x, this.tz - this.pos.z) < .08) { this.climb = { tree: t, ang: a, h: .05, dir: 1, top: Math.min(t.maxH, this.rnd(2.2, 4.5)), pause: 0 }; this.state = 'climb'; } }
    else if (this.state === 'dash') { this.tSpeed = 3.2; if (Math.hypot(this.tx - this.pos.x, this.tz - this.pos.z) < .15) { this.state = 'pause'; this.timer = this.rnd(.6, 2.5); this.flick = 1; } }
    else { this.tSpeed = 0; if (this.timer < 0) { if (this.R() < .25) { const t = this.nearTree(10); if (t) { this.state = 'toTree'; this.tree = t; } } else { this.state = 'dash';
      for (let i = 0; i < 10; i++) { const a = this.R() * TAU, d = this.rnd(1.5, 5); const x = this.home.x + (this.pos.x - this.home.x) * .5 + Math.sin(a) * d, z = this.home.z + (this.pos.z - this.home.z) * .5 + Math.cos(a) * d; if (this.w.isFree(x, z, .1) && !this.sys.nearGiant(x, z) && this.w.insideBox(x, z, 3)) { this.tx = x; this.tz = z; break; } } } } }
    const dx = this.tx - this.pos.x, dz = this.tz - this.pos.z, d = Math.hypot(dx, dz);
    if (d > .03) { const want = Math.atan2(dx, dz); this.yaw += clamp(angDiff(this.yaw, want), -9 * dt, 9 * dt); }
    let ts = this.tSpeed * clamp(1.3 - Math.abs(angDiff(this.yaw, Math.atan2(dx, dz))) / 1.2, 0, 1); if (d < .4) ts *= d / .4;
    this.speed += clamp(ts - this.speed, -14 * dt, 10 * dt);
    this.pos.x += Math.sin(this.yaw) * this.speed * dt; this.pos.z += Math.cos(this.yaw) * this.speed * dt; this.w.collide(this.pos, .04);
    this.pos.y = this.w.height(this.pos.x, this.pos.z);
    this.sitUp = damp(this.sitUp, this.state === 'pause' && this.timer > .3 && this.speed < .05 ? 1 : 0, 6, dt);
    if (this.callT < 0) { this.callT = this.rnd(20, 50); this.call(ctx, 'squirrel', .6); }
    if (this.far) { this.root.position.copy(this.pos); return; }
    qEuler(this.qT, -this.sitUp * .9, this.yaw, 0, 'YXZ'); this.q.slerp(this.qT, 1 - Math.exp(-14 * dt));
    this.root.position.copy(this.pos); this.root.quaternion.copy(this.q);
    this.pose(dt);
  }
  updateClimb(dt, ctx, scared) {
    const C = this.climb, t = C.tree;
    if (C.pause > 0) { C.pause -= dt; this.speed = 0; if (C.pause <= 0) { C.dir = -1; } }
    else { const v = this.state === 'flee' ? 3 : 1.6; this.speed = v; C.h += C.dir * v * dt * .8; C.ang += Math.sin(this.t * 1.3) * dt * .4;
      if (C.dir > 0 && C.h > C.top) { C.pause = scared ? this.rnd(8, 15) : this.rnd(2, 6); this.state = 'perch'; this.flick = 1; if (this.R() < .5) this.call(ctx, 'squirrel'); }
      if (C.dir < 0 && C.h < .03) { this.climb = null; this.state = 'dash'; const a = C.ang; this.pos.set(t.x + Math.sin(a) * (t.rAt(0) + .12), 0, t.z + Math.cos(a) * (t.rAt(0) + .12)); this.yaw = a; this.tx = this.pos.x + Math.sin(a) * 3; this.tz = this.pos.z + Math.cos(a) * 3; this.speed = 1; return; } }
    if (scared && C.dir < 0) { C.dir = 1; C.top = Math.max(C.top, C.h + 1.5); this.state = 'flee'; }
    const cx = t.cx(C.h), cz = t.cz(C.h), r = t.rAt(C.h) + .025;
    const nx = Math.sin(C.ang), nz = Math.cos(C.ang);
    this.pos.set(cx + nx * r, t.y0 + C.h, cz + nz * r);
    // body frame: belly against the trunk (up = outward normal), head up the trunk (or down when descending)
    _v.set(nx, 0, nz); _v2.set(0, C.dir > 0 || C.pause > 0 && C.dir > 0 ? 1 : -1, 0);
    _v3.crossVectors(_v, _v2); _m.makeBasis(_v3, _v, _v2); this.qT.setFromRotationMatrix(_m);
    this.q.slerp(this.qT, 1 - Math.exp(-10 * dt)); this.sitUp = damp(this.sitUp, 0, 6, dt);
    this.root.position.copy(this.pos); this.root.quaternion.copy(this.q);
    if (!this.far) this.pose(dt);
  }
  pose(dt) {
    const b = this.b, v = this.speed, stride = .35, duty = .35;
    if (v > .05) this.phase = (this.phase + v / stride * dt) % 1;
    const mv = smooth(v / .4), gal = Math.sin(this.phase * TAU);
    b.body.position.set(this.pivot.x, this.pivot.y + Math.abs(gal) * .012 * mv - this.sitUp * .01, this.pivot.z);
    setE(b.body, gal * .22 * mv - this.sitUp * .25, 0, 0); b.body.updateMatrix();
    for (const l of this.legsD) {
      const p = (this.phase + l.off) % 1, S = stride * duty;
      let z, y = 0;
      if (p < duty) z = S / 2 - p / duty * S; else { const s = (p - duty) / (1 - duty); z = -S / 2 + ease(s) * S; y = Math.sin(s * PI) * .025; }
      _H.copy(l.hip).sub(this.pivot).applyMatrix4(b.body.matrix);
      _F.set(l.hip.x * (l.front ? 1.1 : 1.3), y * mv + this.meta.footH, l.hip.z + z * mv + (l.front ? .005 : -.01));
      if (this.sitUp > .01 && l.front) { _F.lerp(_v.set(l.hip.x * .6, .085, .035), this.sitUp); }
      if (this.sitUp > .01 && !l.front) { _F.z = lerp(_F.z, -.02, this.sitUp); }
      _A.set(_F.x, _F.y + l.lens[2] * (l.front ? .3 : .45), _F.z - l.lens[2] * (l.front ? -.1 : .85));
      ik2(_H, _A, l.lens[0], l.lens[1], l.pole, _K);
      aimBone(l.U, _H, _K, SIDE); aimBone(l.M, _K, _A, SIDE); aimBone(l.L, _A, _F, SIDE); l.F.position.copy(_F);
    }
    // bushy tail: S-curve held up, follows the bounding, flicks when stopping
    this.flick = Math.max(0, this.flick - dt * 2.5); const fl = Math.sin(this.flick * PI * 3) * this.flick;
    const su = this.sitUp;
    for (let i = 0; i < 4; i++) setE(b['t' + i], (i === 0 ? .1 - mv * .55 + su * 1.45 : (i === 1 ? .1 - su * .35 : -.15 - su * .25) * (1 - mv * .7)) - fl * .5 - gal * .25 * mv * (i > 0 ? 1 : 0) + Math.sin(this.t * 2.3 - i * .9) * .05, Math.sin(this.t * 1.7 - i) * .08, 0);
    // head
    if (this.R() < dt * 2) { this.lk = this.rnd(-.8, .8); this.lp = this.rnd(-.3, .2); }
    const nib = this.sitUp > .5 && Math.sin(this.t * .8) > 0 ? Math.sin(this.t * 15) * .05 : 0; // nibbling
    setE(b.neck, -this.sitUp * -.6 + (this.lp || 0) * .5, (this.lk || 0) * .4 * (1 - mv), 0, 'YXZ'); setE(b.head, (this.lp || 0) * .5 + this.sitUp * .3 + nib, (this.lk || 0) * .6 * (1 - mv), Math.sin(this.t * 1.1) * .05, 'YXZ');
    const brS = 1 + Math.sin(this.t * 9) * .02; b.body.scale.set(brS, brS, 1);
  }
}

// ======================================================================= birds (macaws, toucans, owl): perch <-> flight
const BIRD = {
  macaw: { cruise: 10.5, flapF: 4.2, amp: .95, minH: 5, maxH: 24, relocate: [12, 45], fear: { minS: .35, a: 8, b: 1.2, c: 1, max: 18, vy: .5 }, call: 'macaw', callT: [6, 18] },
  toucan: { cruise: 8, flapF: 5.5, amp: .9, glide: true, minH: 4, maxH: 18, relocate: [15, 50], fear: { minS: .35, a: 7, b: 1, c: 1, max: 14, vy: .5 }, call: 'toucan', callT: [10, 30] },
  owl: { cruise: 6.5, flapF: 2.6, amp: .8, minH: 3, maxH: 11, relocate: [90, 240], fear: { minS: 1.5, a: 3, b: 1, c: 0, max: 8, vy: .5 }, call: 'owl', callT: [25, 60], track: true },
};
function wingPose(b, open, ph, amp, flexK, dihedral, sweepF = 0, twist = 0) {
  const c = Math.cos(ph), up = Math.max(0, -Math.sin(ph)) * flexK; // upstroke: wrist flexes, hand sweeps back
  const fold = 1 - open;
  for (const s of ['L', 'R']) { const k = s === 'L' ? 1 : -1;
    _e.set(twist + c * .12 * amp, k * (fold * 1.3 - sweepF * .6 + up * .25), k * (dihedral + amp * c)); b['w' + s + '1'].quaternion.setFromEuler(_e);
    _e.set(0, k * (up * .7 + fold * .9 + sweepF * .25), -k * up * .25); b['w' + s + '2'].quaternion.setFromEuler(_e);
    _e.set(-Math.sin(ph) * .15 * amp, k * (up * .6 + fold * .6 - sweepF * .15), -k * (Math.sin(ph + .6) * .22 * amp + up * .2)); b['w' + s + '3'].quaternion.setFromEuler(_e);
    const sc = Math.max(.01, smooth(open * 1.4 - .2)); b['w' + s + '1'].scale.setScalar(sc);
    b['f' + s].scale.setScalar(Math.max(.01, 1 - smooth(open * 1.6))); }
}
class Bird extends Agent {
  constructor(sys, kind, tplKey, cfgKey, perch) {
    super(sys, kind, tplKey, perch.p.x, perch.p.z, perch.yaw);
    this.cfg = BIRD[cfgKey]; this.cfgKey = cfgKey; this.vel = new V3(); this.state = 'perch'; this.perch = perch; perch.occ = this;
    this.open = 0; this.ph = this.R() * TAU; this.pitch = -this.meta.perchPitch; this.roll = 0; this.timer = this.rnd(...this.cfg.relocate) * .5;
    this.p0 = new V3(); this.v0 = new V3(); this.p1 = new V3(); this.v1 = new V3(); this.T = 1; this.s = 0;
    this.look = { yaw: 0, pitch: 0, ty: 0, tp: 0, next: 0 }; this.preen = 0; this.squawk = 0; this.flapK = 1; this.tailK = 0; this.target = null;
    this.legsD = this.meta.legs.map(l => ({ hip: new V3(...l.hip), lens: l.lens, pole: new V3(...l.pole), side: Math.sign(l.hip[0]), U: this.b[l.id + 'U'], M: this.b[l.id + 'M'], F: this.b[l.id + 'F'] }));
    this.perchPos(perch, this.pos); this.callT = this.rnd(...this.cfg.callT); this.followDelay = -1;
  }
  perchQ(yaw, out) { return qEuler(out, -this.meta.perchPitch, yaw, 0, 'YXZ'); }
  perchPos(P, out) { // body-centre position that puts the feet on the perch top
    this.perchQ(P.yaw, _q); _v.set(0, this.meta.hip[1], this.meta.hip[2]).applyQuaternion(_q);
    return out.copy(P.p).sub(_v).add(_v2.set(0, this.meta.legLen * .82 + this.meta.footH, 0));
  }
  choosePerch(near) {
    const list = this.sys.nearPerches, c = this.cfg; let best = null;
    for (let i = 0; i < 60; i++) { const P = list[(this.R() * list.length) | 0]; if (P.occ || P.h < c.minH || P.h > c.maxH) continue;
      const d = P.p.distanceTo(near || this.pos); if (near ? d > 10 : (d < 12 || d > 45)) continue; best = P; break; }
    return best;
  }
  takeoff(target) {
    if (!target) return; this.state = 'takeoff'; this.s = 0; this.T = .85;
    this.perch.occ = null; this.target = target; target.occ = this;
    const fy = this.perch.yaw; _v.set(Math.sin(fy), 0, Math.cos(fy));
    this.p0.copy(this.pos); this.v0.set(_v.x * 1.5, 2.2, _v.z * 1.5);
    this.p1.copy(this.pos).addScaledVector(_v, 3.2); this.p1.y += target.p.y > this.pos.y + 2 ? .8 : -.6;
    this.v1.copy(_v).multiplyScalar(this.cfg.cruise * .7); this.v1.y = target.p.y > this.pos.y + 2 ? 1.5 : -.5;
    this.flapK = 1.4;
    if (this.flock && this.flock[0] === this) for (const f of this.flock) if (f !== this && f.state === 'perch') f.followDelay = this.rnd(.25, 1.1);
  }
  update(dt, ctx) {
    this.t += dt; this.timer -= dt; this.callT -= dt; const c = this.cfg;
    const scared = this.threat(ctx, c.fear);
    if (this.state === 'perch') {
      if (this.followDelay > 0) { this.followDelay -= dt; if (this.followDelay <= 0) { const L = this.flock[0]; this.takeoff(L.target ? this.choosePerch(L.target.p) || this.choosePerch() : this.choosePerch()); } }
      else if (scared || this.timer < 0) { this.timer = this.rnd(...c.relocate); const P = this.choosePerch(); if (P) { this.takeoff(P); if (scared) this.call(ctx, c.call, 1); } }
      if (this.state === 'perch') { this.perchPos(this.perch, this.pos); this.vel.set(0, 0, 0); this.yaw = this.perch.yaw; this.pitch = damp(this.pitch, -this.meta.perchPitch, 4, dt); this.roll = damp(this.roll, 0, 6, dt); this.open = damp(this.open, 0, 5, dt); }
    } else if (this.state === 'takeoff' || this.state === 'land') {
      this.s = Math.min(1, this.s + dt / this.T);
      herm(this.pos, this.p0, this.v0, this.p1, this.v1, this.T, this.s); hermV(this.vel, this.p0, this.v0, this.p1, this.v1, this.T, this.s);
      const hv = Math.hypot(this.vel.x, this.vel.z);
      if (this.state === 'takeoff') {
        if (hv > .3) this.yaw = damp(this.yaw, this.yaw + angDiff(this.yaw, Math.atan2(this.vel.x, this.vel.z)), 6, dt);
        this.pitch = lerp(-this.meta.perchPitch, -clamp(Math.atan2(this.vel.y, hv), -.5, .6) * .6, smooth(this.s * 1.6));
        this.open = Math.min(1, this.open + dt * 7);
        if (this.s >= 1) this.state = 'fly';
      } else {
        if (this.s < .8 && hv > .3) this.yaw += angDiff(this.yaw, Math.atan2(this.vel.x, this.vel.z)) * Math.min(1, dt * 6);
        else this.yaw += angDiff(this.yaw, this.target.yaw) * Math.min(1, dt * 5);
        this.pitch = lerp(-clamp(Math.atan2(this.vel.y, Math.max(hv, .1)), -.5, .5) * .6, -this.meta.perchPitch - .2, smooth((this.s - .45) / .55));
        if (this.s >= 1) { this.state = 'perch'; this.perch = this.target; this.timer = this.rnd(...c.relocate); this.look.next = .3; this.bounce = 1; }
      }
      this.roll = damp(this.roll, 0, 4, dt);
    } else if (this.state === 'fly') this.fly(dt);
    // calls
    if (this.callT < 0) { this.callT = this.rnd(...c.callT) * (this.state === 'fly' ? .4 : 1); if (this.call(ctx, c.call, this.cfgKey === 'owl' ? .8 : 1)) this.squawk = 1; }
    this.root.position.copy(this.pos); qEuler(this.root.quaternion, this.pitch, this.yaw, this.roll, 'YXZ');
    if (this.far) return;
    this.animate(dt, ctx);
  }
  fly(dt) {
    const c = this.cfg, T = this.target, goal = this.perchPos(T, _P);
    const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z, dh = Math.hypot(dx, dz);
    const hv = Math.hypot(this.vel.x, this.vel.z) || c.cruise * .7;
    let want = Math.atan2(dx, dz);
    // trunk avoidance: probe ahead, steer around
    _v.set(this.pos.x + Math.sin(this.yaw) * 4, 0, this.pos.z + Math.cos(this.yaw) * 4); const ox = _v.x, oz = _v.z; this.w.collide(_v, 1.2);
    if (Math.abs(_v.x - ox) + Math.abs(_v.z - oz) > .01) want = this.yaw + (angDiff(this.yaw, Math.atan2(_v.x - this.pos.x, _v.z - this.pos.z)) > 0 ? .9 : -.9);
    const turn = clamp(angDiff(this.yaw, want), -1.6 * dt, 1.6 * dt); this.yaw += turn;
    const yr = turn / Math.max(dt, 1e-4);
    const spd = damp(hv, c.cruise, 1.5, dt);
    const alt = dh > 14 ? Math.max(goal.y, this.p0.y) + 3 : goal.y + dh * .12;
    const vy = damp(this.vel.y, clamp((alt - this.pos.y) * .9, -3.5, 3), 3, dt);
    this.vel.set(Math.sin(this.yaw) * spd, vy, Math.cos(this.yaw) * spd);
    this.pos.addScaledVector(this.vel, dt);
    const gmin = this.w.height(this.pos.x, this.pos.z) + 1.2; if (this.pos.y < gmin) { this.pos.y = gmin; this.vel.y = Math.max(0, this.vel.y); }
    this.pitch = damp(this.pitch, -clamp(Math.atan2(vy, spd), -.45, .45) * .7, 4, dt);
    this.roll = damp(this.roll, clamp(-yr * spd / 9.8, -.9, .9), 4, dt);
    this.flapK = damp(this.flapK, vy > -.4 || spd < c.cruise * .9 ? 1 : .0, 2.5, dt);
    if (c.glide) { const cyc = (this.t * .55) % 1; if (cyc > .55) this.flapK = Math.min(this.flapK, .05); }
    // start the landing curve
    if (dh < spd * 1.5 + 3) {
      this.state = 'land'; this.s = 0; this.p0.copy(this.pos); this.v0.copy(this.vel); this.p1.copy(goal); this.v1.set(Math.sin(T.yaw) * .6, -.3, Math.cos(T.yaw) * .6);
      this.T = clamp(1.9 * this.pos.distanceTo(goal) / Math.max(spd, 1), .9, 2.6);
    }
  }
  animate(dt, ctx) {
    const b = this.b, c = this.cfg, perched = this.state === 'perch';
    // wings
    let amp = 0, f = c.flapF, dih = .05, sweep = 0;
    if (this.state === 'takeoff') { amp = c.amp * 1.15; f *= 1.3; }
    else if (this.state === 'land') { const k = smooth((this.s - .5) / .5); amp = lerp(c.amp * .3, c.amp * 1.1, k); f *= lerp(.8, 1.4, k); sweep = k * .8; dih = lerp(.15, .3, k); }
    else if (this.state === 'fly') { amp = c.amp * this.flapK; dih = lerp(.12, .02, this.flapK); }
    if (amp > .02) this.ph += f * TAU * dt; else this.ph = damp(this.ph, Math.round(this.ph / TAU) * TAU + PI * .5, 3, dt);
    wingPose(b, this.open, this.ph, amp, 1, dih, sweep);
    // body bob with each downstroke, breathing on the perch
    b.body.position.set(0, -Math.cos(this.ph) * .006 * amp, 0);
    // breathing; now and then a perched bird fluffs its plumage up and shakes it out (ruffle), head shake + tail wag
    if (perched && !this.ruffle && this.R() < dt * .025) this.ruffle = 1.3;
    this.ruffle = Math.max(0, (this.ruffle || 0) - dt); const rf = this.ruffle > 0 ? Math.sin(Math.min(1, this.ruffle / 1.3) * PI) : 0, shake = rf * Math.sin(this.t * 38);
    const br = 1 + Math.sin(this.t * 3) * .015 + rf * .07 + shake * .02; b.body.scale.set(br * (1 + rf * .03), br, 1);
    // tail
    const tailFan = this.state === 'land' ? .4 : this.state === 'takeoff' ? .25 : 0;
    this.bounce = Math.max(0, (this.bounce || 0) - dt * 1.5);
    setE(b.tail, (perched ? Math.sin(this.t * 1.1) * .04 + Math.sin(this.bounce * 12) * this.bounce * .25 : -this.pitch * .3) + tailFan * .4, perched ? shake * .2 : -this.roll * .2, 0);
    b.tail.scale.set(1 + tailFan, 1, 1);
    // head / neck: level the head, look around in quick saccades, preen, squawk
    const L = this.look; L.next -= dt;
    if (c.track && this.alert && ctx.player?.pos) { _v.copy(ctx.player.pos).sub(this.pos); L.ty = clamp(angDiff(this.yaw, Math.atan2(_v.x, _v.z)), -2.6, 2.6); L.tp = clamp(-Math.atan2(_v.y, Math.hypot(_v.x, _v.z)) - this.pitch, -.6, .9); L.next = 1; }
    else if (L.next < 0) {
      L.next = perched ? this.rnd(.4, 2.2) : 1.5;
      L.ty = perched ? this.rnd(-1.3, 1.3) * (c.track ? 1.8 : 1) : 0; L.tp = perched ? this.rnd(-.3, .4) : 0;
      if (perched && this.R() < .12 && !c.track) { this.preen = 1; }
    }
    this.preen = Math.max(0, this.preen - dt * .3); const pr = smooth(Math.min(1, this.preen * 4)) * (this.preen > 0 ? 1 : 0);
    this.squawk = Math.max(0, this.squawk - dt * 1.5); const sq = Math.sin(Math.min(1, this.squawk) * PI);
    L.yaw = damp(L.yaw, L.ty, c.track ? 3 : 16, dt); L.pitch = damp(L.pitch, L.tp, 14, dt);
    const lvl = -this.pitch; // pitch needed to bring the head level
    const preenSide = (this.t % 20) > 10 ? 1 : -1;
    setE(b.neck, lvl * .55 + L.pitch * .3 + pr * .9, lerp(L.yaw * .4, preenSide * 1.6, pr), 0, 'YXZ');
    setE(b.head, lvl * .45 + L.pitch * .7 - sq * .35 + pr * .5 + Math.sin(this.t * 6) * .04 * pr, lerp(L.yaw * .6, preenSide * 1.0, pr) + shake * .35, Math.sin(this.t * .8) * .08 * (perched ? 1 : 0) + shake * .25, 'YXZ');
    setE(b.jaw, sq * .35 + pr * Math.max(0, Math.sin(this.t * 9)) * .12, 0, 0);
    // legs: grip the perch / tuck in flight / reach on landing
    this.root.updateMatrixWorld(); _inv.copy(this.root.matrixWorld).invert();
    b.body.updateMatrix();
    _q2.copy(this.root.quaternion).invert().multiply(_q.setFromAxisAngle(UP, this.yaw));
    const reach = this.state === 'land' ? smooth((this.s - .55) / .4) : 0;
    for (const l of this.legsD) {
      _H.copy(l.hip).applyMatrix4(b.body.matrix);
      if (perched || reach > 0) {
        const P = perched ? this.perch : this.target;
        _F.copy(P.p).addScaledVector(P.dir, l.side * P.k * .8 * Math.abs(l.hip.x)); _F.applyMatrix4(_inv);
        if (!perched) { _v.set(l.hip.x, l.hip.y - l.lens[0] * .6, l.hip.z - (l.lens[0] + l.lens[1]) * .9); _F.lerp(_v, 1 - reach); }
        _F.addScaledVector(_v3.set(0, 1, 0).applyQuaternion(_q2), this.meta.footH * 2);
      } else _F.set(l.hip.x, l.hip.y - l.lens[0] * .5, l.hip.z - (l.lens[0] + l.lens[1]) * .85);
      ik2(_H, _F, l.lens[0], l.lens[1], l.pole, _K);
      aimBone(l.U, _H, _K, SIDE); aimBone(l.M, _K, _F, SIDE);
      l.F.position.copy(_F); if (perched || reach > .5) l.F.quaternion.copy(_q2); else setE(l.F, 1.3, 0, 0);
    }
  }
}

// ======================================================================= hummingbird
class Hummer extends Agent {
  constructor(sys, x, z, flowers) {
    super(sys, 'hummingbird', 'hummer', x, z, 0);
    this.flowers = flowers; this.fi = (this.R() * flowers.length) | 0; this.vel = new V3(); this.state = 'hover'; this.timer = this.rnd(1, 3);
    this.goal = new V3(); this.setGoal(); this.pos.copy(this.goal); this.pitch = -.7; this.roll = 0; this.probe = 0;
    this.legsD = this.meta.legs.map(l => ({ hip: new V3(...l.hip), lens: l.lens, U: this.b[l.id + 'U'], M: this.b[l.id + 'M'], F: this.b[l.id + 'F'] }));
  }
  setGoal() { const F = this.flowers[this.fi]; const a = this.rnd(0, TAU); this.face = a; this.goal.set(F.x - Math.sin(a) * .045, F.y + .01, F.z - Math.cos(a) * .045); }
  update(dt, ctx) {
    this.t += dt; this.timer -= dt; this.callT -= dt;
    const scared = this.threat(ctx, { minS: .3, a: 4, b: 1, c: .3, max: 6 });
    if (scared && this.state !== 'dart') { this.fi = (this.fi + 1 + ((this.R() * (this.flowers.length - 1)) | 0)) % this.flowers.length; this.setGoal(); this.state = 'dart'; this.call(ctx, 'hummingbird', .8); }
    if (this.state === 'hover' && this.timer < 0) {
      if (this.R() < .6) { const F = this.flowers[this.fi]; let bi = this.fi, bd = 1e9; for (let i = 0; i < this.flowers.length; i++) { const d = this.flowers[i].distanceTo(F) + this.R() * 4; if (i !== this.fi && d < bd) { bd = d; bi = i; } } this.fi = bi; }
      else this.fi = (this.R() * this.flowers.length) | 0;
      this.setGoal(); this.state = 'dart'; if (this.callT < 0) { this.callT = this.rnd(8, 25); this.call(ctx, 'hummingbird', .5); }
    }
    // critically damped spring to the goal (darting), tiny hover jitter
    const k = this.state === 'dart' ? 9 : 22, d = this.goal.distanceTo(this.pos);
    _v.copy(this.goal).sub(this.pos).multiplyScalar(k * k * .25).addScaledVector(this.vel, -k);
    if (this.state === 'dart' && d > 1) _v.y += 2.5; // arc up over obstacles
    this.vel.addScaledVector(_v, dt); const vm = this.vel.length(); if (vm > 9) this.vel.multiplyScalar(9 / vm);
    this.pos.addScaledVector(this.vel, dt);
    if (this.state === 'hover') { this.pos.x += Math.sin(this.t * 7.3) * .0006; this.pos.y += Math.sin(this.t * 5.1) * .0008; }
    if (this.state === 'dart' && d < .03 && vm < .3) { this.state = 'hover'; this.timer = this.rnd(1.2, 3.5); }
    const hv = Math.hypot(this.vel.x, this.vel.z);
    const wantYaw = this.state === 'hover' || hv < .4 ? this.face : Math.atan2(this.vel.x, this.vel.z);
    this.yaw += clamp(angDiff(this.yaw, wantYaw), -12 * dt, 12 * dt);
    this.pitch = damp(this.pitch, -.75 + clamp(hv / 7, 0, .65), 8, dt);
    this.roll = damp(this.roll, 0, 8, dt);
    this.root.position.copy(this.pos); qEuler(this.root.quaternion, this.pitch, this.yaw, this.roll, 'YXZ');
    if (this.far) return;
    // wings: ~50 Hz figure-8; sampled at a random phase each frame so they read as a blur
    const b = this.b, ph = this.R() * TAU;
    wingPose(b, 1, ph, 1.05, .3, .1, -.4, .3);
    this.probe = this.state === 'hover' ? Math.max(0, Math.sin(this.t * 2.2)) : 0;
    b.head.position.copy(b.head.userData.rest); b.head.position.z += this.probe * .004;
    setE(b.neck, .55 + Math.sin(this.t * 1.7) * .05, Math.sin(this.t * 2.9) * .08, 0); setE(b.head, .2, 0, 0);
    setE(b.tail, .3 + Math.sin(this.t * 6) * .15, 0, 0); b.tail.scale.set(1 + .5 * Math.max(0, Math.sin(this.t * 3)), 1, 1);
    for (const l of this.legsD) { aimBone(l.U, l.hip, _K.copy(l.hip).add(_v.set(0, -l.lens[0], -l.lens[0] * .5)), SIDE); aimBone(l.M, _K, _F.copy(_K).add(_v.set(0, -.002, -l.lens[1])), SIDE); l.F.position.copy(_F); }
  }
}

// ======================================================================= blue morpho butterfly
class Morpho extends Agent {
  constructor(sys, x, z) {
    super(sys, 'butterfly', 'morpho', x, z, 0); this.mesh.castShadow = true;
    this.vel = new V3(); this.state = 'fly'; this.timer = this.rnd(4, 12); this.ph = this.R() * TAU; this.goal = new V3(); this.newGoal();
    this.pos.y += 1; this.wing = 0; this.glide = 0; this.open = 0; this.heading = this.R() * TAU;
  }
  newGoal() { for (let i = 0; i < 10; i++) { const a = this.R() * TAU, d = this.rnd(2, 9); const x = this.home.x + Math.sin(a) * d, z = this.home.z + Math.cos(a) * d; if (this.w.insideBox(x, z, 3)) { this.goal.set(x, this.w.height(x, z) + this.rnd(.5, 2.6), z); return; } } }
  update(dt, ctx) {
    this.t += dt; this.timer -= dt;
    const scared = this.threat(ctx, { minS: .1, a: 5, b: 1.2, c: .3, max: 5 });
    const gy = this.w.height(this.pos.x, this.pos.z);
    if (this.state === 'rest') {
      if (scared || this.timer < 0) { this.state = 'fly'; this.timer = this.rnd(6, 16); this.newGoal(); if (scared) this.goal.y += 2; this.vel.set(0, 1.2, 0); }
      this.pos.y = gy + .001;
      // closed wings, opening slowly now and then to flash the blue
      const flash = Math.max(0, Math.sin(this.t * .7 + this.home.x)) ** 6;
      this.wing = damp(this.wing, 1.42 - flash * 1.0, 3, dt);
      setE(this.b.wL, 0, 0, this.wing); setE(this.b.wR, 0, 0, -this.wing);
      setE(this.b.body, -.05, 0, 0);
      this.root.position.copy(this.pos); this.root.rotation.set(0, this.yaw, 0); return;
    }
    // flight: wander toward a goal with erratic heading noise; each downstroke lifts the body (the bounce)
    if (this.timer < 0 && !scared) { if (this.R() < .5) { this.state = 'land'; this.goal.set(this.pos.x + this.rnd(-2, 2), 0, this.pos.z + this.rnd(-2, 2)); this.goal.y = this.w.height(this.goal.x, this.goal.z); } else { this.newGoal(); this.timer = this.rnd(4, 10); } }
    if (this.state === 'fly' && this.goal.distanceTo(this.pos) < .7) this.newGoal();
    if (scared) { this.goal.set(this.pos.x + this.fleeX * 4, gy + 2.5, this.pos.z + this.fleeZ * 4); }
    const want = Math.atan2(this.goal.x - this.pos.x, this.goal.z - this.pos.z);
    this.heading += clamp(angDiff(this.heading, want), -2 * dt, 2 * dt) + (Math.sin(this.t * 2.7) + Math.sin(this.t * 4.3 + 1)) * dt * 1.6;
    const spd = scared ? 3.2 : this.state === 'land' ? .9 : 1.7;
    this.vel.x = damp(this.vel.x, Math.sin(this.heading) * spd, 2.5, dt); this.vel.z = damp(this.vel.z, Math.cos(this.heading) * spd, 2.5, dt);
    // glides: wings held open for a moment
    if (this.glide > 0) this.glide -= dt; else if (this.R() < dt * .25) this.glide = this.rnd(.3, .8);
    const f = this.glide > 0 ? 0 : (scared ? 7 : 5.2);
    const prev = Math.sin(this.ph); this.ph += f * TAU * dt; const down = prev > 0 && Math.sin(this.ph) <= 0 || Math.cos(this.ph) > .95 && f > 0;
    const ty = this.goal.y + Math.sin(this.t * .9) * .3;
    this.vel.y += ((ty - this.pos.y) * 1.2 - this.vel.y * .8) * dt * 2.5;
    if (f > 0) this.vel.y += Math.max(0, -Math.sin(this.ph)) * 6 * dt - 2.6 * dt; else this.vel.y -= .4 * dt;
    this.pos.addScaledVector(this.vel, dt);
    const ox = this.pos.x, oz = this.pos.z; this.w.collide(this.pos, .08); if (Math.abs(this.pos.x - ox) + Math.abs(this.pos.z - oz) > .001) this.heading += 1.5;
    if (this.pos.y < gy + .05) { if (this.state === 'land') { this.state = 'rest'; this.timer = this.rnd(4, 14); this.pos.y = gy; this.wing = 1.4; return; } this.pos.y = gy + .05; this.vel.y = Math.abs(this.vel.y); }
    if (this.state === 'land') this.vel.y = Math.min(this.vel.y, -.25);
    this.yaw += clamp(angDiff(this.yaw, Math.atan2(this.vel.x, this.vel.z)), -6 * dt, 6 * dt);
    this.root.position.copy(this.pos);
    qEuler(this.root.quaternion, -.25 + Math.sin(this.ph) * .12, this.yaw, 0, 'YXZ');
    if (this.far) return;
    const wa = this.glide > 0 ? .12 : .15 + Math.cos(this.ph) * 1.05;
    setE(this.b.wL, 0, 0, wa); setE(this.b.wR, 0, 0, -wa); setE(this.b.body, 0, 0, 0);
    this.b.body.position.set(0, Math.cos(this.ph) * -.004, 0);
    setE(this.b.antL, Math.sin(this.t * 3) * .1, 0, 0); setE(this.b.antR, Math.sin(this.t * 3 + 1) * .1, 0, 0);
  }
}

// ======================================================================= dragonfly (pond patrol: hover, dart, perch)
class Dragonfly extends Agent {
  constructor(sys, kind, a) {
    const P = sys.world.pond, r = P.r * .9; super(sys, 'dragonfly', 'dragon_' + kind, P.x + Math.cos(a) * r, P.z + Math.sin(a) * r, 0);
    this.ang = a; this.vel = new V3(); this.goal = new V3(); this.state = 'hover'; this.timer = 1; this.newGoal(); this.pos.copy(this.goal);
  }
  newGoal() { const P = this.w.pond; this.ang += this.rnd(-1.2, 1.2); const r = P.r * this.rnd(.55, 1.1); const x = P.x + Math.cos(this.ang) * r, z = P.z + Math.sin(this.ang) * r;
    this.goal.set(x, Math.max(this.w.waterLevel, this.w.height(x, z)) + this.rnd(.25, 1.1), z); this.faceYaw = this.rnd(0, TAU); }
  update(dt, ctx) {
    this.t += dt; this.timer -= dt;
    const scared = this.threat(ctx, { minS: .1, a: 4, b: 1, c: .3, max: 4 });
    if (this.state === 'perch') { if (scared || this.timer < 0) { this.state = 'dart'; this.newGoal(); } }
    else if (this.timer < 0 || scared) {
      this.timer = this.rnd(.6, 2.5);
      if (!scared && this.R() < .15) { const x = this.pos.x, z = this.pos.z; const gy = this.w.height(x, z); if (gy > this.w.waterLevel + .02) { this.state = 'perchIn'; this.goal.set(x, gy + .02, z); this.timer = 2; } else { this.newGoal(); this.state = 'dart'; } }
      else { this.newGoal(); this.state = 'dart'; }
    }
    const d = this.goal.distanceTo(this.pos);
    if (this.state !== 'perch') {
      const k = this.state === 'hover' ? 14 : 7;
      _v.copy(this.goal).sub(this.pos).multiplyScalar(k * k * .25).addScaledVector(this.vel, -k); this.vel.addScaledVector(_v, dt);
      const vm = this.vel.length(); if (vm > 7) this.vel.multiplyScalar(7 / vm);
      this.pos.addScaledVector(this.vel, dt);
      if (this.state === 'dart' && d < .05) { this.state = 'hover'; }
      if (this.state === 'perchIn' && d < .01) { this.state = 'perch'; this.timer = this.rnd(4, 12); }
      const hv = Math.hypot(this.vel.x, this.vel.z);
      const want = hv > .5 ? Math.atan2(this.vel.x, this.vel.z) : this.faceYaw;
      this.yaw += clamp(angDiff(this.yaw, want), -14 * dt, 14 * dt);
    }
    this.root.position.copy(this.pos); qEuler(this.root.quaternion, this.state === 'perch' ? .05 : clamp(Math.hypot(this.vel.x, this.vel.z) * .06, 0, .4), this.yaw, 0, 'YXZ');
    if (this.far) return;
    const b = this.b, flying = this.state !== 'perch';
    for (const [n, o] of [['wf', 0], ['wh', 1.2]]) { const a = flying ? Math.sin(this.R() * TAU + o) * .7 : -.05;
      setE(b[n + 'L'], 0, 0, a); setE(b[n + 'R'], 0, 0, -a); }
    setE(b.abd, flying ? Math.sin(this.t * 2) * .05 : -.08, 0, 0);
  }
}

// ======================================================================= boa constrictor (path-following lateral undulation)
class Boa extends Agent {
  constructor(sys, x, z, yaw) {
    super(sys, 'snake', 'boa', x, z, yaw);
    this.N = this.meta.nb; this.L = this.meta.len; this.seg = this.L / (this.N - 1);
    this.res = .01; this.cap = Math.ceil(this.L / this.res) + 40; this.px = new Float32Array(this.cap); this.pz = new Float32Array(this.cap); this.head = 0; this.acc = 0;
    // initial S-curve trail behind the head
    let hx = x, hz = z, h = yaw + PI; for (let i = 0; i < this.cap; i++) { const k = (this.head - i + this.cap * 4) % this.cap; this.px[k] = hx; this.pz[k] = hz; h += Math.sin(i * .02) * .012; hx += Math.sin(h) * this.res; hz += Math.cos(h) * this.res; }
    this.dist = 0; this.base = yaw; this.speed = 0; this.state = 'move'; this.timer = this.rnd(10, 25); this.tongue = 0; this.lift = 0;
    this.mesh.boundingSphere = new THREE.Sphere(new V3(), this.L + .5); this.ys = new Float32Array(this.N);
  }
  update(dt, ctx) {
    this.t += dt; this.timer -= dt; this.callT -= dt;
    const scared = this.threat(ctx, { minS: 1.2, a: 2.5, b: .8, c: 0, max: 7 });
    if (scared && this.state !== 'flee') { this.state = 'flee'; this.timer = 6; this.call(ctx, 'snake', 1); }
    let ts = 0;
    if (this.state === 'flee') { ts = .55; this.base += clamp(angDiff(this.base, Math.atan2(this.fleeX, this.fleeZ)), -.6 * dt, .6 * dt); if (this.timer < 0) { this.state = 'rest'; this.timer = this.rnd(8, 16); } }
    else if (this.state === 'move') { ts = .22; this.base += (Math.sin(this.t * .13) * .2 + Math.sin(this.t * .05 + 2) * .15) * dt;
      const dh = Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.z); if (dh > 9) this.base += clamp(angDiff(this.base, Math.atan2(this.home.x - this.pos.x, this.home.z - this.pos.z)), -.3 * dt, .3 * dt);
      if (this.timer < 0) { this.state = 'rest'; this.timer = this.rnd(8, 25); } }
    else { ts = 0; if (this.timer < 0) { this.state = 'move'; this.timer = this.rnd(15, 40); } }
    this.speed = damp(this.speed, ts, 1.5, dt);
    // head heading = base + travelling serpentine wave (stationary in space: the body follows the head's exact path)
    const hd = this.base + Math.sin(this.dist / .9 * TAU) * .55;
    // avoid trunks / water / box
    const ax = this.pos.x + Math.sin(hd) * .4, az = this.pos.z + Math.cos(hd) * .4;
    if (!this.w.isFree(ax, az, .15) || this.sys.nearGiant(ax, az) || !this.w.insideBox(ax, az, 3)) this.base += 1.2 * dt;
    const step = this.speed * dt; this.dist += step; this.acc += step;
    this.pos.x += Math.sin(hd) * step; this.pos.z += Math.cos(hd) * step; this.w.collide(this.pos, .06);
    while (this.acc >= this.res) { this.acc -= this.res; this.head = (this.head + 1) % this.cap; this.px[this.head] = this.pos.x; this.pz[this.head] = this.pos.z; }
    this.px[this.head] = this.pos.x; this.pz[this.head] = this.pos.z;
    this.pos.y = this.w.height(this.pos.x, this.pos.z);
    this.root.position.set(this.pos.x, this.pos.y, this.pos.z);
    if (this.far) return;
    // bones along the trail
    const b = this.b, per = this.seg / this.res;
    this.lift = damp(this.lift, this.state === 'rest' ? 1 : this.state === 'flee' ? .3 : .15, 1.5, dt);
    for (let i = 0; i < this.N; i++) {
      const f = i * per, i0 = Math.floor(f), k = f - i0;
      const a = (this.head - i0 + this.cap * 4) % this.cap, c = (a - 1 + this.cap) % this.cap;
      const x = lerp(this.px[a], this.px[c], k), z = lerp(this.pz[a], this.pz[c], k);
      const a2 = (this.head - Math.max(0, i0 - 3) + this.cap * 4) % this.cap, c2 = (this.head - (i0 + 4) + this.cap * 4) % this.cap;
      const tx = this.px[a2] - this.px[c2], tz = this.pz[a2] - this.pz[c2];
      const gy = this.w.height(x, z); this.ys[i] = damp(this.ys[i] || gy, gy, 12, dt);
      const lift = i < 6 ? this.lift * (6 - i) / 6 * .1 : 0;
      const bone = b['s' + i]; bone.position.set(x - this.pos.x, this.ys[i] - this.pos.y + .045 + lift, z - this.pos.z);
      const pitch = i < 6 ? -this.lift * .25 * (i < 3 ? -1 : 1) * (i < 6 ? 1 : 0) : 0;
      setE(bone, pitch, Math.atan2(tx, tz), 0, 'YXZ');
    }
    // tongue flicks
    if (this.R() < dt * (this.state === 'rest' ? .6 : .3)) this.tongue = 1;
    this.tongue = Math.max(0, this.tongue - dt * 2.2); const tg = this.tongue > 0 ? Math.sin(this.tongue * PI) : 0;
    b.tongue.position.copy(b.s0.position); b.tongue.quaternion.copy(b.s0.quaternion); b.tongue.scale.set(1, 1, Math.max(.01, tg)); b.tongue.position.y -= .002;
    if (tg > 0) { _q.setFromAxisAngle(SIDE, Math.sin(this.t * 60) * .25); b.tongue.quaternion.multiply(_q); }
    b.jaw.position.copy(b.s0.position);
  }
}

// ======================================================================= system
const TPL = { macaw_scarlet: () => M.macaw('scarlet'), macaw_blue: () => M.macaw('blue'), toucan: M.toucan, owl: M.owl, hummer: M.hummingbird,
  fowl_m: () => M.junglefowl('m'), fowl_f: () => M.junglefowl('f'), morpho: M.butterfly, dragon_red: () => M.dragonfly('red'), dragon_blue: () => M.dragonfly('blue'),
  deer: M.deer, peccary: M.peccary, tapir: M.tapir, monkey: M.capuchin, squirrel: M.squirrel, tortoise: M.tortoise, boa: M.boa };

export class Animals {
  constructor(world, opts = {}) {
    this.world = world; this.scene = world.scene; this.opts = opts; this.R = RNG(opts.seed || 4242); this.callCool = 0; setSculptQuality(opts.quality);
    this.group = new THREE.Group(); this.group.name = 'animals'; this.scene.add(this.group); this.scene = this.group;
    const body = bodyMaterial();
    this.mats = [body, glassWingMaterial()]; this.matsMorpho = [body, M.morphoWingMaterial()];
    this.tpls = {}; this.list = [];
    this.giants = world.trees.filter(T => T.kind === 'giant');
    this.buildPerches(); this.buildClimbTrees();
    const R = this.R;
    const spot = (minR, maxR, r = .6, test) => { for (let i = 0; i < 80; i++) { const a = R() * TAU, d = minR + (maxR - minR) * R(); const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (world.isFree(x, z, r) && !this.nearGiant(x, z, r) && world.insideBox(x, z, 6) && (!test || test(x, z))) return [x, z]; } return [minR, 0]; };
    const add = a => { this.list.push(a); return a; };
    // ---- flowers for the hummingbirds
    const fl = []; for (let i = 0; i < 5; i++) fl.push(spot(6, 28, 1.2));
    const hel = M.heliconias(world, fl, body); this.group.add(hel.mesh); this.heliconia = hel.mesh;
    // ---- birds on perches
    const perchFor = (cfg, near) => { const c = BIRD[cfg]; let ok = this.perches.filter(P => !P.occ && P.h >= c.minH && P.h <= c.maxH && Math.hypot(P.p.x, P.p.z) < 42);
      if (!ok.length) ok = this.perches.filter(P => !P.occ && Math.hypot(P.p.x, P.p.z) < 60).sort((a, b) => Math.abs(a.h - (c.minH + c.maxH) / 2) - Math.abs(b.h - (c.minH + c.maxH) / 2)).slice(0, 12); // never lose a species
      ok.sort((a, b) => (near ? a.p.distanceTo(near) - b.p.distanceTo(near) : Math.hypot(a.p.x, a.p.z) - Math.hypot(b.p.x, b.p.z)) + (R() - .5) * 0); return near ? ok[0] : ok[(R() * Math.min(ok.length, 25)) | 0]; };
    const flockS = [], flockB = [];
    for (let i = 0; i < 3; i++) { const P = perchFor('macaw', flockS[0]?.perch.p); if (P) { const b = add(new Bird(this, 'macaw', 'macaw_scarlet', 'macaw', P)); b.flock = flockS; flockS.push(b); } }
    for (let i = 0; i < 2; i++) { const P = perchFor('macaw', flockB[0]?.perch.p); if (P) { const b = add(new Bird(this, 'parrot', 'macaw_blue', 'macaw', P)); b.flock = flockB; flockB.push(b); } }
    for (let i = 0; i < 2; i++) { const P = perchFor('toucan'); if (P) add(new Bird(this, 'toucan', 'toucan', 'toucan', P)); }
    { const P = perchFor('owl'); if (P) add(new Bird(this, 'owl', 'owl', 'owl', P)); }
    for (let i = 0; i < 3; i++) add(new Hummer(this, 0, 0, hel.flowers));
    // ---- insects
    for (let i = 0; i < 4; i++) { const [x, z] = spot(4, 30, .3); add(new Morpho(this, x, z)); }
    add(new Dragonfly(this, 'red', R() * TAU)); add(new Dragonfly(this, 'blue', R() * TAU));
    // ---- ground animals
    const wspot = (minR, maxR, r) => spot(minR, maxR, r);
    for (let i = 0; i < 2; i++) { const [x, z] = wspot(14, 40, 1); add(new Deer(this, x, z, R() * TAU)); }
    { const [x, z] = wspot(12, 38, 1); const fl2 = []; for (let i = 0; i < 2; i++) { const p = add(new Peccary(this, x + i * 1.5, z + i, R() * TAU)); p.flock = fl2; fl2.push(p); } }
    { const P = world.pond; let x = P.x + P.r + 4, z = P.z; for (let i = 0; i < 40; i++) { const a = R() * TAU, d = P.r + 3 + R() * 5; const xx = P.x + Math.cos(a) * d, zz = P.z + Math.sin(a) * d; if (world.isFree(xx, zz, 1) && !this.nearGiant(xx, zz, 1) && Math.hypot(xx, zz) > 12) { x = xx; z = zz; break; } } add(new Tapir(this, x, z, R() * TAU)); }
    for (let i = 0; i < 2; i++) { const [x, z] = wspot(6, 30, .5); add(new Monkey(this, x, z, R() * TAU)); }
    { const [x, z] = wspot(5, 22, .5); add(new Tortoise(this, x, z, R() * TAU)); }
    { const [x, z] = wspot(8, 30, .8); add(new Boa(this, x, z, R() * TAU)); }
    for (let i = 0; i < 2; i++) { const T = this.climbTrees[(R() * this.climbTrees.length) | 0]; const [x, z] = T ? [T.x + 1.5, T.z + 1] : wspot(5, 25, .3); add(new Squirrel(this, x, z, R() * TAU)); }
    { const [x, z] = wspot(6, 26, .5); add(new Fowl(this, x, z, R() * TAU, 'm')); add(new Fowl(this, x + .8, z + .5, R() * TAU, 'f')); }
    for (const a of this.list) { a.root.removeFromParent(); this.group.add(a.root); }
    this.perfMs = 0;
  }
  nearGiant(x, z, r = 0) { for (const T of this.giants) { const d = T.r * 3.4 + r, dx = x - T.x, dz = z - T.z; if (dx * dx + dz * dz < d * d) return true; } return false; }
  tpl(k) { return this.tpls[k] || (this.tpls[k] = TPL[k]()); }
  // branch perches: each branch is a quadratic Bezier (see world.buildTrees); its two stored points (t=.6, .85) let us
  // rebuild the whole curve and pick spots where the branch is not too steep.
  buildPerches() {
    this.perches = [];
    for (const T of this.world.trees) { if (T.kind === 'palm') continue; const gy = this.world.terrainH(T.x, T.z);
      for (let i = 0; i + 1 < T.perches.length; i += 2) {
        const p6 = T.perches[i], p8 = T.perches[i + 1];
        const dx = p8.x - p6.x, dz = p8.z - p6.z, dh = Math.hypot(dx, dz); if (dh < .05) continue;
        const len = dh / .2725, dirX = dx / dh, dirZ = dz / dh, ox = p6.x - dirX * len * .552, oz = p6.z - dirZ * len * .552;
        const u = (p8.y - p6.y - .25) / .3175, A = .2 * u + .5, Bv = u + 1, s0 = p6.y - .48 * A - .36 * Bv;
        const rr = T.r * (T.kind === 'giant' ? .28 : .35);
        for (const t of [.3, .42, .55, .68]) {
          const hz = len * (2 * t * (1 - t) * .4 + t * t), y = s0 + 2 * t * (1 - t) * A + t * t * Bv;
          const vy = 2 * (1 - t) * A + 2 * t * (Bv - A), vh = len * (2 * (1 - t) * .4 + 2 * t * .6), slope = vy / vh;
          if (slope > .62 || hz < 1) continue;
          const br = rr * (1 - .75 * t), d3 = new V3(dirX * vh, vy, dirZ * vh).normalize();
          const bY = Math.atan2(dirX, dirZ), side = this.R() < .5 ? 1 : -1, yaw = bY + side * PI / 2;
          const p = new V3(ox + dirX * hz, y + br * .92, oz + dirZ * hz);
          // bird's local +x in world = (cos yaw, 0, -sin yaw); k: which way along the branch that is
          const k = Math.sign(Math.cos(yaw) * dirX - Math.sin(yaw) * dirZ) || 1;
          this.perches.push({ p, h: p.y - gy, tree: T, yaw, dir: d3, k, r: br, occ: null });
        }
      } }
    this.nearPerches = this.perches.filter(P => Math.hypot(P.p.x, P.p.z) < 50 && this.world.insideBox(P.p.x, P.p.z, 4));
  }
  // trunk centre-lines for climbing squirrels: measured from the merged trunk geometry (trunks lean slightly)
  buildClimbTrees() {
    const w = this.world; this.climbTrees = [];
    const cands = w.trees.filter(T => T.kind === 'mid' && Math.hypot(T.x, T.z) < 40).slice(0, 10);
    let trunk = null; w.scene.traverse(o => { if (o.isMesh && !trunk && o.material?.map === w.tex.bark.map && o.material.color?.getHex() === 0xffffff) trunk = o; });
    const bands = 8, bandH = .75;
    const acc = cands.map(() => Array.from({ length: bands }, () => [0, 0, 0, 0]));
    if (trunk) { const P = trunk.geometry.attributes.position.array;
      for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2];
        for (let c = 0; c < cands.length; c++) { const T = cands[c]; const dx = x - T.x, dz = z - T.z; if (dx * dx + dz * dz > (T.r * 2.2 + .3) ** 2) continue;
          const by = Math.floor((y - w.terrainH(T.x, T.z)) / bandH); if (by < 0 || by >= bands) continue; const A = acc[c][by]; A[0] += x; A[1] += z; A[3]++; } } }
    cands.forEach((T, c) => {
      const y0 = w.terrainH(T.x, T.z), pts = [];
      for (let k = 0; k < bands; k++) { const A = acc[c][k]; if (A[3] > 6) pts.push([k * bandH + bandH / 2, A[0] / A[3], A[1] / A[3]]); }
      if (pts.length < 3) return;
      // least squares lean: centre = c0 + c1 * h
      const fit = idx => { let sh = 0, sv = 0, shh = 0, shv = 0; for (const p of pts) { sh += p[0]; sv += p[idx]; shh += p[0] * p[0]; shv += p[0] * p[idx]; } const n = pts.length, d = n * shh - sh * sh; const b = d ? (n * shv - sh * sv) / d : 0; return [(sv - b * sh) / n, b]; };
      const fx = fit(1), fz = fit(2);
      const brk = T.h * .55;
      this.climbTrees.push({ x: T.x, z: T.z, y0, h: T.h, cx: h => fx[0] + fx[1] * h, cz: h => fz[0] + fz[1] * h,
        rAt: h => T.r * (1 - .55 * h / T.h) * (1 + .5 * Math.exp(-h / .5)) * 1.02 + .01, maxH: Math.min(brk, 5) });
    });
  }
  update(dt, ctx = {}) {
    const t0 = performance.now();
    dt = Math.min(dt, .05); this.callCool -= dt;
    const cam = ctx.camera ? ctx.camera.position : (ctx.player?.pos || _P.set(0, 0, 0));
    for (const a of this.list) {
      const d = Math.hypot(a.pos.x - cam.x, a.pos.y - cam.y, a.pos.z - cam.z); a.camD = d;
      a.far = d > 60; a.root.visible = d < 130;
      a.update(dt, ctx);
      if (!a.far && a.meta.lids) a.blinkUpd(dt);
    }
    this.perfMs = this.perfMs * .95 + (performance.now() - t0) * .05;
  }
  dispose() { for (const a of this.list) a.dispose(); this.group.removeFromParent(); for (const k in this.tpls) this.tpls[k].geo?.dispose(); this.heliconia?.geometry.dispose(); this.list = []; }
}
