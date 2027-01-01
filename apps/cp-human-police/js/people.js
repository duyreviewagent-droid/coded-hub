// human-Police — every person on the street: you (the officer), the robbers and the people passing by.
// All of them use HUMAN's locomotion: captured idle / walk / run blended by speed with one shared stride
// phase, so the feet stay planted at any pace. On top of that sits an "act" layer for captured one-off
// moves (tackle, falling, getting up, kneeling, crouching, phone calls) and an arm layer that poses the
// arms by aiming bones (hands up, cuffed behind the back, pointing the way).
import * as THREE from 'three';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { retarget, analyse, boneMap } from './rig.js';

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrapPi = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const UP = new THREE.Vector3(0, 1, 0);
const tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion(), va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();

export function addTurn(bone, axis, a) {
  if (!bone || Math.abs(a) < 1e-4) return;
  bone.parent.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(tq);
  tq2.setFromAxisAngle(axis, a); tq.premultiply(tq2);
  bone.parent.getWorldQuaternion(tq2).invert();
  bone.quaternion.copy(tq2.multiply(tq));
}
// swing a bone so the line to its child points along dir (world space), by weight w
const ID = new THREE.Quaternion();
function aimBone(bone, child, dir, w) {
  if (!bone || !child || w < 0.002) return;
  bone.getWorldPosition(va); child.getWorldPosition(vb);
  vb.sub(va); if (vb.lengthSq() < 1e-8) return; vb.normalize();
  tq2.setFromUnitVectors(vb, vc.copy(dir).normalize());
  if (w < 1) tq2.slerpQuaternions(ID, tq2, w);
  bone.getWorldQuaternion(tq).premultiply(tq2);
  bone.parent.getWorldQuaternion(tq2).invert();
  bone.quaternion.copy(tq2.multiply(tq));
}

// ---------------------------------------------------------------- per-model preparation (slow, done once)
const ACTS = ['Idle_A', 'Jump_Start', 'Jump_air', 'Jump_Land', 'Crouch_Idle', 'Idle_TalkingPhone', 'Idle_FoldArms', 'Push',
  'Hit_Knockback', 'Death_D', 'LayToIdle', 'Fixing_Kneeling', 'Interact', 'Idle_Talking'];
export function prepareKind(gltf, motion, moves) {
  const root = gltf.scene;
  const rest = []; root.traverse(o => rest.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
  root.updateMatrixWorld(true);
  const B = boneMap(root);
  const restFootY = B.LeftFoot.getWorldPosition(new THREE.Vector3()).y;
  const clips = retarget(motion.scene, motion.animations.filter(a => ['idle', 'walk', 'run', 'sneak_pose'].includes(a.name)), root);
  const info = {};
  for (const n of ['idle', 'walk', 'run']) {
    info[n] = analyse(root, clips[n], restFootY);
    const tr = clips[n].tracks.find(t => t.name.endsWith('.position'));
    for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= info[n].floorErr;
    const x0 = tr.values[0], z0 = tr.values[2];          // in place: the code moves the body
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; }
  }
  // the second library's moves come from another skeleton: line their hips up with the walk clips'
  const ac = retarget(moves.scene, moves.animations.filter(a => ACTS.includes(a.name)), root);
  {
    const ref = clips.idle.tracks.find(t => t.name.endsWith('.position')).values;
    const ja = analyse(root, ac.Idle_A, restFootY);
    const iv = ac.Idle_A.tracks.find(t => t.name.endsWith('.position')).values;
    const dx = ref[0] - iv[0], dy = -ja.floorErr, dz = ref[2] - iv[2];
    for (const c of Object.values(ac)) {
      const tr = c.tracks.find(t => t.name.endsWith('.position'));
      for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] += dx; tr.values[i + 1] += dy; tr.values[i + 2] += dz; }
    }
  }
  const sneak = THREE.AnimationUtils.makeClipAdditive(THREE.AnimationUtils.subclip(clips.sneak_pose, 'sneak', 2, 3, 30));
  sneak.tracks = sneak.tracks.filter(t => !t.name.endsWith('.position'));
  for (const [o, p, q, sc] of rest) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc); }   // back to the bind pose for fitting clothes
  root.updateMatrixWorld(true);
  const hipY = B.Hips.getWorldPosition(new THREE.Vector3()).y;
  return {
    root, clips: { ...clips, ...ac, sneak }, info, hipY,
    vw: info.walk.speed, vr: info.run.speed,
    offW: info.walk.strike / info.walk.duration, offR: info.run.strike / info.run.duration,
  };
}

// ---------------------------------------------------------------- a person
let NEXT_ID = 1;
export class Person {
  constructor(kind, scene, { clone = true, onStep = null } = {}) {
    this.id = NEXT_ID++;
    this.kind = kind;
    const root = this.root = clone ? skClone(kind.root) : kind.root;
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0);
    this.morphs = [];
    root.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      if (o.morphTargetDictionary) this.morphs.push(o);
    });
    this.B = boneMap(root);
    this.pivot = new THREE.Group(); this.pivot.add(root); scene.add(this.pivot);
    this.onStep = onStep;
    const mixer = this.mixer = new THREE.AnimationMixer(root); mixer.timeScale = 0;   // times are driven by hand
    const A = this.A = {};
    for (const n of ['idle', 'walk', 'run']) { A[n] = mixer.clipAction(kind.clips[n]); A[n].play(); A[n].setEffectiveWeight(n === 'idle' ? 1 : 0); }
    for (const [n, c] of [['jStart', 'Jump_Start'], ['jAir', 'Jump_air'], ['jLand', 'Jump_Land']]) { A[n] = mixer.clipAction(kind.clips[c]); A[n].play(); A[n].setEffectiveWeight(0); }
    A.sneak = mixer.clipAction(kind.clips.sneak); A.sneak.blendMode = THREE.AdditiveAnimationBlendMode; A.sneak.play(); A.sneak.setEffectiveWeight(0);
    this.acts = {};
    for (const n of ACTS) { if (n.startsWith('Jump')) continue; const a = mixer.clipAction(kind.clips[n]); a.play(); a.setEffectiveWeight(0); this.acts[n] = { a, w: 0, target: 0, t: 0, dur: kind.clips[n].duration, opt: {} }; }
    this.vw = kind.vw; this.vr = kind.vr;
    // state
    this.yaw = 0; this.speed = 0; this.turnRate = 0; this.lean = 0; this.pitchLean = 0; this.phase = Math.random(); this.prevPhase = this.phase;
    this.idleT = Math.random() * 5; this.sneakW = 0; this.exertion = 0; this.look = 0; this.lookP = 0; this.glance = 0; this.glanceT = 2 + Math.random() * 3; this.idleFor = 0;
    this.blink = 0; this.blinkT = Math.random() * 3; this.mouth = 0;
    this.jump = { st: 'ground', t: 0, y: 0, vy: 0, vy0: 3, impact: 0, w: 0, wS: 0, wA: 0, wL: 0, clipS: 0, clipL: 0, runAt: 0 };
    this.act = null;          // name of the act in front
    this.arms = null; this.armW = 0; this.armDir = new THREE.Vector3();   // 'up' | 'cuffed' | 'point'
    this.lookAt = null;       // a world point the head turns to
    this.left = new THREE.Vector3(); this.fwd = new THREE.Vector3();
    this.headPos = new THREE.Vector3();
    this.visible = true;
  }
  get pos() { return this.pivot.position; }
  setVisible(v) { if (this.visible !== v) { this.visible = v; this.pivot.visible = v; } }
  place(x, z, yaw = 0) {
    this.pos.set(x, 0, z); this.yaw = yaw; this.speed = 0; this.turnRate = 0;
    this.pivot.rotation.set(0, yaw, 0);
  }
  // start a captured move. loop: repeats · hold: freezes on its last frame · from/to: clip times · rate: speed
  play(name, opt = {}) {
    const c = this.acts[name]; if (!c) return;
    if (this.act && this.act !== name) this.acts[this.act].target = 0;
    c.opt = opt; c.t = opt.from || 0; c.target = 1; c.fade = opt.fade || 0.22;
    if (opt.snap) { for (const k in this.acts) this.acts[k].w = 0; c.w = 1; }
    this.act = name;
  }
  stopAct(fade = 0.3) { if (this.act) { const c = this.acts[this.act]; c.target = 0; c.fade = fade; } this.act = null; }
  actTime(name = this.act) { const c = name && this.acts[name]; return c ? c.t : 0; }
  actDone(name = this.act) { const c = name && this.acts[name]; return !!c && !c.opt.loop && c.t >= (c.opt.to ?? c.dur) - 1e-3; }

  // cmd: { a: heading or null, speed: wanted m/s, sneak, jump, maxTurn }
  update(dt, cmd = {}) {
    const k = this.kind, J = this.jump;
    const inp = cmd.a != null && !this.act;
    const sneaking = !!cmd.sneak;
    this.sneakW = damp(this.sneakW, sneaking ? 1 : 0, 5, dt);
    let target = 0;
    if (inp) {
      target = cmd.speed;
      const err = Math.abs(wrapPi(cmd.a - this.yaw));
      target *= lerp(1, 0.25, smooth(0.9, 2.6, err));      // slow down to turn round, like people do
    }
    // ---- jumping (captured take-off, flight, landing) ----
    const runNow = smooth(k.vw, k.vr, this.speed), TAKE = 0.23;
    if (cmd.jump && !this.act && (J.st === 'ground' || (J.st === 'land' && J.clipL > 0.45))) {
      J.st = 'prep'; J.t = 0; J.runAt = runNow; J.dip = lerp(0.2, 0.05, runNow); J.from = lerp(0.025, 0.08, runNow);
    }
    const airborne = J.st === 'air';
    let jw = 0;
    if (J.st === 'prep') {
      J.t += dt;
      if (J.t < J.dip) { J.clipS = J.from; jw = smooth(0, J.dip, J.t); }
      else { J.clipS = Math.min(TAKE, J.from + (J.t - J.dip) * (1 + J.runAt * 0.6)); jw = 1; }
      J.wS = jw; J.wA = 0; J.wL = 0;
      if (J.clipS >= TAKE) { J.st = 'air'; J.t = 0; J.vy0 = J.vy = 3.0 + 0.35 * J.runAt - this.sneakW * 0.6; this.onStep && this.onStep(this, { jump: true, run: J.runAt }); }
    } else if (J.st === 'air') {
      J.t += dt; J.vy -= 9.81 * dt; J.y += J.vy * dt;
      const flight = 2 * J.vy0 / 9.81;
      J.clipS = TAKE + clamp(J.t / flight, 0, 1) * (1.3 - TAKE);
      const tg = (J.vy + Math.sqrt(Math.max(0, J.vy * J.vy + 2 * 9.81 * Math.max(0, J.y)))) / 9.81;
      J.wL = 1 - smooth(0, 0.1, tg);
      jw = lerp(lerp(0.75, 0.6, J.runAt), 1, J.wL);
      J.wS = (jw - J.wL) * lerp(0.6, 0.45, J.runAt); J.wA = jw - J.wL - J.wS; J.clipL = 0;
      if (J.y <= 0 && J.vy < 0) {
        J.impact = -J.vy; J.y = 0; J.vy = 0; J.st = 'land'; J.t = 0; J.clipL = 0.03;
        J.landW = clamp(0.15 + J.impact * 0.14, 0.35, 0.95) * (1 - 0.4 * J.runAt);
        this.speed *= lerp(0.55, 0.85, J.runAt);
        this.onStep && this.onStep(this, { land: J.impact, run: J.runAt });
      }
    } else if (J.st === 'land') {
      J.clipL += dt * lerp(1, 1.5, J.runAt) * (inp ? 1.25 : 1);
      const fade = 1 - smooth(0.4, 0.95, J.clipL);
      jw = lerp(1, J.landW, smooth(0, 0.12, J.clipL)) * fade;
      J.wS = J.wA = 0; J.wL = jw;
      if (fade <= 0.001) { J.st = 'ground'; jw = 0; }
    }
    J.w = jw;

    const accel = airborne ? 0 : target > this.speed ? (this.speed > k.vw ? 2.2 : 2.8) * (cmd.accel || 1) : 4.5;
    const prevSpeed = this.speed;
    this.speed = this.speed + clamp(target - this.speed, -accel * dt, accel * dt);
    if (this.act) this.speed = damp(this.speed, 0, 9, dt);
    const fwdAcc = (this.speed - prevSpeed) / Math.max(dt, 1e-3);
    const running = smooth(k.vw, k.vr, this.speed);
    this.exertion = damp(this.exertion, Math.max(running, cmd.tired || 0), running > 0.5 ? 0.5 : 0.18, dt);

    let turn = 0;
    if (inp) {
      const maxRate = (cmd.maxTurn || 1) * lerp(4.2, 2.6, smooth(0, k.vr, this.speed));
      turn = clamp(wrapPi(cmd.a - this.yaw) * 6, -maxRate, maxRate);
    } else if (cmd.face != null && !airborne) {   // turn to face something while standing
      turn = clamp(wrapPi(cmd.face - this.yaw) * 5, -3, 3);
    }
    if (airborne) turn *= 0.2;
    this.turnRate = damp(this.turnRate, turn, 10, dt);
    this.yaw = wrapPi(this.yaw + this.turnRate * dt);
    this.pos.x += Math.sin(this.yaw) * this.speed * dt;
    this.pos.z += Math.cos(this.yaw) * this.speed * dt;
    this.moved = this.speed * dt;

    this.lean = damp(this.lean, clamp(-this.turnRate * this.speed * 0.035, -0.16, 0.16), 6, dt);
    this.pitchLean = damp(this.pitchLean, (clamp(airborne ? 0 : fwdAcc * 0.018, -0.05, 0.07) + running * 0.03) * (1 - J.w), 8, dt);

    // ---- locomotion blend: idle -> walk -> run on one stride phase ----
    const s = Math.max(this.speed, airborne || this.act ? 0 : Math.min(Math.abs(this.turnRate) * 0.32, 0.8)), vw = k.vw, vr = k.vr;
    const Lw = vw * k.info.walk.duration, Lr = vr * k.info.run.duration;
    let wi, ww, wr, cyc;
    if (s <= vw) { const a = smooth(0, vw * 0.6, s); wi = 1 - a; ww = a; wr = 0; cyc = Lw; }
    else { const b = clamp((s - vw) / (vr - vw), 0, 1); wi = 0; ww = 1 - b; wr = b; cyc = lerp(Lw, Lr, b); }
    if (sneaking) cyc *= lerp(1, 0.62, this.sneakW);
    const rate = airborne ? 0 : (wi < 0.98 ? Math.max(s, 0.45) : s) / cyc;
    this.prevPhase = this.phase;
    this.phase = (this.phase + rate * dt) % 1;
    const A = this.A;
    A.walk.time = ((this.phase + k.offW) % 1) * k.info.walk.duration;
    A.run.time = ((this.phase + k.offR) % 1) * k.info.run.duration;
    this.idleT += dt * (1 + this.exertion * 0.6);
    A.idle.time = this.idleT % k.info.idle.duration;

    // ---- acts (captured one-off moves) ----
    let actSum = 0;
    for (const n in this.acts) {
      const c = this.acts[n];
      if (c.w <= 0 && c.target <= 0) { if (c.a.weight !== 0) c.a.setEffectiveWeight(0); continue; }
      const o = c.opt, end = o.to ?? c.dur;
      if (c.target > 0) {
        c.t += dt * (o.rate || 1);
        if (o.loop) { const st = o.from || 0; if (c.t >= end) c.t = st + (c.t - st) % Math.max(0.01, end - st); }
        else if (c.t >= end) { c.t = end; if (!o.hold && this.act === n) { this.act = null; c.target = 0; c.fade = o.fadeOut || 0.3; } }
      }
      c.w = clamp(c.w + (c.target > 0 ? dt : -dt) / Math.max(0.01, c.fade), 0, 1);
      const tt = o.reverse ? (end - c.t + (o.from || 0)) : c.t;
      c.a.time = clamp(tt, 0, c.dur - 0.001);
      actSum += c.w;
    }
    const actK = actSum > 1 ? 1 / actSum : 1;
    const actTotal = Math.min(1, actSum);
    for (const n in this.acts) { const c = this.acts[n]; if (c.w > 0) c.a.setEffectiveWeight(c.w * actK); }
    const lw = (1 - J.w) * (1 - actTotal);   // all weights must add to 1 or the bind pose leaks in
    A.idle.setEffectiveWeight(wi * lw); A.walk.setEffectiveWeight(ww * lw); A.run.setEffectiveWeight(wr * lw);
    A.jStart.time = Math.min(J.clipS, A.jStart.getClip().duration - 0.001); A.jStart.setEffectiveWeight(J.wS * (1 - actTotal));
    A.jAir.time = (J.t * 0.8) % A.jAir.getClip().duration; A.jAir.setEffectiveWeight(J.wA * (1 - actTotal));
    A.jLand.time = Math.min(J.clipL, A.jLand.getClip().duration - 0.001); A.jLand.setEffectiveWeight(J.wL * (1 - actTotal));
    A.sneak.time = 0; A.sneak.setEffectiveWeight(this.sneakW * (1 - wr) * lw);
    this.mixer.update(0);

    this.pivot.position.y = J.y;
    this.pivot.rotation.set(this.pitchLean * (1 - actTotal), this.yaw, this.lean * (1 - actTotal), 'YXZ');
    this.pivot.updateMatrixWorld(true);

    // ---- footsteps: heels land at phase 0.02 and 0.52 ----
    const loco = (1 - wi) * (1 - actTotal);
    const pp = this.prevPhase, ph = this.phase;
    const crossed = p => (pp < p && ph >= p) || (pp > ph && (p === 0 ? true : ph >= p));
    if (this.onStep && loco > 0.25 && J.w < 0.5) for (const [p, side] of [[0.02, -1], [0.52, 1]]) if (crossed(p)) this.onStep(this, { speed: s, run: running, sneak: this.sneakW, side });
    if (this.onStep && !airborne && J.st !== 'land' && prevSpeed > 0.5 && this.speed <= 0.5 && target === 0 && !this.act) this.onStep(this, { speed: 0.6, run: 0, sneak: this.sneakW, side: 0, soft: true });

    // ---- head: looks where it's going, at a point of interest, or glances round when standing ----
    this.idleFor = inp ? 0 : this.idleFor + dt;
    this.glanceT -= dt;
    if (this.glanceT <= 0) { this.glance = this.idleFor > 2 ? (Math.random() - 0.5) * 1.4 : 0; this.glanceT = 2 + Math.random() * 4; }
    let lookTarget = inp ? clamp(wrapPi(cmd.a - this.yaw) * 0.6, -0.7, 0.7) : this.glance, lookPitch = 0;
    if (this.lookAt) {
      const dx = this.lookAt.x - this.pos.x, dz = this.lookAt.z - this.pos.z;
      lookTarget = clamp(wrapPi(Math.atan2(dx, dz) - this.yaw), -1.1, 1.1);
      this.B.Head.getWorldPosition(this.headPos);
      lookPitch = clamp(Math.atan2((this.lookAt.y ?? 1.6) - this.headPos.y, Math.max(0.5, Math.hypot(dx, dz))), -0.45, 0.4);
    }
    const headFree = 1 - actTotal * 0.7;
    this.look = damp(this.look, lookTarget * headFree, 3.5, dt);
    this.lookP = damp(this.lookP, lookPitch * headFree, 3.5, dt);
    addTurn(this.B.Neck, UP, this.look * 0.4); addTurn(this.B.Head, UP, this.look * 0.6);
    this.left.set(Math.cos(this.yaw + this.look), 0, -Math.sin(this.yaw + this.look));
    addTurn(this.B.Head, this.left, ((ww * 0.06 + wr * 0.1) + this.sneakW * 0.08) * lw - this.lookP * 0.8);

    // ---- arms ----
    this.armW = damp(this.armW, this.arms ? 1 : 0, this.arms === 'cuffed' ? 9 : 6, dt);
    if (this.arms) this.armMode = this.arms;
    if (this.armW > 0.01 && this.armMode) this.poseArms(this.armMode, this.armW);

    // ---- blinking ----
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blink = 0.0001; this.blinkT = 1.8 + Math.random() * 4.5; }
    if (this.blink > 0) { this.blink += dt; if (this.blink > 0.16) this.blink = 0; }
    const bv = this.blink > 0 ? Math.sin(this.blink / 0.16 * Math.PI) : 0;
    this.setMorph(['eyeBlinkLeft', 'eyeBlinkRight', 'eyesClosed'], bv);
    if (this.talkT > 0) {   // jaw moves while they speak
      this.talkT -= dt; const t = this.talkT;
      this.mouth = damp(this.mouth, Math.max(0, Math.sin(t * 13) * 0.6 + Math.sin(t * 7.3) * 0.4) * 0.5, 22, dt);
    } else this.mouth = damp(this.mouth, 0, 10, dt);
    this.setMorph(['jawOpen', 'mouthOpen'], this.mouth);
    return { s, running, wi, actTotal };
  }
  setMorph(names, v) {
    for (const m of this.morphs) for (const n of names) { const i = m.morphTargetDictionary[n]; if (i !== undefined) m.morphTargetInfluences[i] = v; }
  }
  // arm poses by aiming bones in the body's frame
  poseArms(mode, w) {
    const B = this.B;
    const f = this.fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const l = this.left.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const d = new THREE.Vector3();
    for (const side of [1, -1]) {
      const P = side > 0 ? 'Left' : 'Right';
      const arm = B[P + 'Arm'], fore = B[P + 'ForeArm'], hand = B[P + 'Hand'], tip = B[P + 'HandMiddle1'];
      if (mode === 'up') {           // hands up, palms out
        aimBone(arm, fore, d.copy(l).multiplyScalar(side * 0.62).addScaledVector(UP, 0.72).addScaledVector(f, 0.12), w);
        aimBone(fore, hand, d.copy(UP).addScaledVector(l, side * 0.1).addScaledVector(f, 0.06), w);
        aimBone(hand, tip, d.copy(UP).addScaledVector(f, -0.15), w);
      } else if (mode === 'cuffed') {   // wrists together behind the back
        aimBone(arm, fore, d.copy(UP).multiplyScalar(-0.92).addScaledVector(f, -0.36).addScaledVector(l, side * 0.1), w);
        aimBone(fore, hand, d.copy(l).multiplyScalar(-side * 0.72).addScaledVector(f, -0.5).addScaledVector(UP, -0.08), w);
        aimBone(hand, tip, d.copy(l).multiplyScalar(-side).addScaledVector(UP, -0.3), w);
      } else if (mode === 'point' && side < 0) {   // right arm points the way
        aimBone(arm, fore, d.copy(this.armDir).addScaledVector(UP, 0.12), w);
        aimBone(fore, hand, d.copy(this.armDir).addScaledVector(UP, 0.1), w);
        aimBone(hand, tip, this.armDir, w);
      }
    }
  }
}
