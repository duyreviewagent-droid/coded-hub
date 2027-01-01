// What-simulator — the people. HUMAN's realistic man (same model, same real motion capture), but his body
// is wrong: bones are stretched and scaled live (big head, long neck, noodle arms, stubby legs…), the head
// bobbles on a spring and the eyes wander on their own. Everyone in every map is a copy of him.
import * as THREE from 'three';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { retarget, analyse, boneMap } from './rig.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

// ---------- bodies ----------
export const NORMAL = { head: 1, neck: 1, eyes: 1, arms: 1, hands: 1, legs: 1, feet: 1, belly: 1 };
// you: realistic, but something is off about him
export const GARY_CLOTHES = { Outfit_Top: 0x8fb0d4, Outfit_Bottom: 0x8fb0d4, Outfit_Footwear: 0x4a2e1c, Headwear: 0x3a3632 };   // a powder-blue prom suit
export const GARY = { head: 1.3, neck: 1.7, eyes: 1.12, arms: 1.12, hands: 1.35, legs: 0.92, feet: 1.15, belly: 1.1 };
export const PRESETS = [
  ['Gary', GARY],
  ['Bobblehead', { ...GARY, head: 2.5, neck: 1.2 }],
  ['Pinhead', { ...GARY, head: 0.42, eyes: 1.6 }],
  ['Giraffe', { ...GARY, neck: 6.5 }],
  ['Noodle Arms', { ...GARY, arms: 2.3, hands: 1.1 }],
  ['Stilts', { ...GARY, legs: 1.75 }],
  ['Stubby', { ...GARY, legs: 0.42, feet: 1.4 }],
  ['Clown Feet', { ...GARY, feet: 2.8 }],
  ['Eyeballs', { ...GARY, eyes: 3.4 }],
  ['Thicc', { ...GARY, belly: 1.75 }],
  ['Tiny Hands', { ...GARY, hands: 0.3 }],
  ['Normal Guy', { ...NORMAL }],
];
export const LIMITS = { head: [0.35, 3], neck: [0.4, 9], eyes: [0.5, 4], arms: [0.5, 2.6], hands: [0.25, 3.2], legs: [0.4, 1.9], feet: [0.5, 3.2], belly: [0.7, 1.9] };
const rnd = (a, b) => a + Math.random() * (b - a);
export function randomBody() {
  // mostly one or two big wrong things, the rest only slightly off
  const b = {};
  for (const k in LIMITS) b[k] = clamp(1 + (Math.random() - 0.5) * 0.5, ...LIMITS[k]);
  const keys = Object.keys(LIMITS);
  for (let i = 0; i < 1 + Math.floor(Math.random() * 2.2); i++) {
    const k = keys[Math.floor(Math.random() * keys.length)], [lo, hi] = LIMITS[k];
    b[k] = Math.random() < 0.65 ? rnd(lerp(1, hi, 0.55), hi) : rnd(lo, lerp(lo, 1, 0.4));
  }
  return b;
}
export function npcBody() {   // the locals are only a little bit wrong
  const b = { ...NORMAL };
  for (const k in b) b[k] = clamp(1 + (Math.random() - 0.5) * 0.35, ...LIMITS[k]);
  if (Math.random() < 0.5) { const keys = Object.keys(b), k = keys[Math.floor(Math.random() * keys.length)]; b[k] = clamp(b[k] * rnd(1.3, 1.8), ...LIMITS[k]); }
  return b;
}

// ---------- shared base: model + all retargeted clips, made once ----------
const UPPER = /^(Spine1|Spine2|Neck|Head|(Left|Right)(Shoulder|Arm|ForeArm|Hand.*))\.quaternion$/;
export async function loadBase(loadGLB) {
  const [body, motion, moves] = await Promise.all([loadGLB('models/human.glb'), loadGLB('models/motion.glb'), loadGLB('models/human-base-animations.glb')]);
  const root = body.scene;
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.material) { o.material.envMapIntensity = 1; if (o.material.map) o.material.map.anisotropy = 8; } } });
  const B = boneMap(root);
  root.updateMatrixWorld(true);
  const restFootY = B.LeftFoot.getWorldPosition(new THREE.Vector3()).y;
  const clips = retarget(motion.scene, motion.animations.filter(a => ['idle', 'walk', 'run'].includes(a.name)), root);
  const info = {};
  for (const n of ['idle', 'walk', 'run']) {
    info[n] = analyse(root, clips[n], restFootY);
    const tr = clips[n].tracks.find(t => t.name.endsWith('.position'));
    for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= info[n].floorErr;
    const x0 = tr.values[0], z0 = tr.values[2];
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; }
  }
  const want = ['Idle_A', 'Jump_Start', 'Jump_air', 'Jump_Land', 'Punch_Cross', 'Dance_Simple', 'Death_D', 'LayToIdle', 'Hit_Knockback',
    'Swim_Fwd', 'Swim_Idle', 'Idle_TalkingPhone', 'Idle_Talking', 'Hit_Head', 'Idle_FoldArms', 'Yes', 'Idle_ShakeOff', 'Interact'];
  const mc = retarget(moves.scene, moves.animations.filter(a => want.includes(a.name)), root);
  {   // line the Quaternius library up with the Xbot idle (same feet, same spot)
    const ref = clips.idle.tracks.find(t => t.name.endsWith('.position')).values;
    const ja = analyse(root, mc.Idle_A, restFootY);
    const iv = mc.Idle_A.tracks.find(t => t.name.endsWith('.position')).values;
    const dx = ref[0] - iv[0], dy = -ja.floorErr, dz = ref[2] - iv[2];
    for (const n of want) {
      const tr = mc[n].tracks.find(t => t.name.endsWith('.position'));
      for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] += dx; tr.values[i + 1] += dy; tr.values[i + 2] += dz; }
    }
    for (const n of ['Swim_Fwd', 'Swim_Idle', 'Dance_Simple', 'Idle_TalkingPhone', 'Idle_Talking', 'Idle_FoldArms']) {   // stay on the spot
      const tr = mc[n].tracks.find(t => t.name.endsWith('.position'));
      const x0 = tr.values[0], z0 = tr.values[2];
      for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; }
    }
  }
  const upper = c => { const u = c.clone(); u.tracks = u.tracks.filter(t => UPPER.test(t.name)); return u; };
  const C = {
    idle: clips.idle, walk: clips.walk, run: clips.run,
    jStart: mc.Jump_Start, jAir: mc.Jump_air, jLand: mc.Jump_Land,
    slap: upper(mc.Punch_Cross), honk: upper(mc.Hit_Head), yes: upper(mc.Yes), wave: upper(mc.Interact),
    dance: mc.Dance_Simple, down: mc.Death_D, getup: mc.LayToIdle, knock: mc.Hit_Knockback,
    swimF: mc.Swim_Fwd, swimI: mc.Swim_Idle, phone: mc.Idle_TalkingPhone, talk: mc.Idle_Talking, fold: mc.Idle_FoldArms, shake: mc.Idle_ShakeOff,
  };
  // where the eyes and head start, so bodies can be changed and changed back
  return { root, C, info, restFootY, vw: info.walk.speed, vr: info.run.speed, offW: info.walk.strike / info.walk.duration, offR: info.run.strike / info.run.duration };
}

// clothes: re-dye the suit textures by brightness into a new colour (keeps the cloth detail) — from Dragon-Egg
const DYE = { Outfit_Top: [0.3, 0.8], Outfit_Bottom: [0.2, 0.8], Outfit_Footwear: [0.2, 0.7], Headwear: [0.15, 0.7] };
const dyeCache = new Map();
function dyed(map, key, hex) {
  const k = key + ':' + hex;
  if (dyeCache.has(k)) return dyeCache.get(k);
  const img = map.image, S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, S, S);
  const d = g.getImageData(0, 0, S, S), a = d.data;
  let sum = 0; for (let i = 0; i < a.length; i += 4) sum += a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11;
  const mean = sum / (a.length / 4) / 255, [lo, hi] = DYE[key];
  const C = new THREE.Color(hex), A = C.clone().multiplyScalar(0.3), B = C.clone().lerp(new THREE.Color(1, 1, 1), 0.15);
  for (let i = 0; i < a.length; i += 4) {
    const L = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) / 255, kk = L / Math.max(0.05, mean), t = smooth(lo, hi, L);
    a[i] = clamp(lerp(A.r, B.r, t) * kk * 255 * 1.6, 0, 255); a[i + 1] = clamp(lerp(A.g, B.g, t) * kk * 255 * 1.6, 0, 255); a[i + 2] = clamp(lerp(A.b, B.b, t) * kk * 255 * 1.6, 0, 255);
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.flipY = map.flipY; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  dyeCache.set(k, t); return t;
}

const FULL = ['dance', 'down', 'getup', 'knock', 'phone', 'talk', 'fold', 'shake'];
const UPPERS = ['slap', 'honk', 'yes', 'wave'];
const LOOPS = new Set(['dance', 'phone', 'talk', 'fold']);
const tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), V = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class Person {
  constructor(base, scene, { body = NORMAL, outfit = null, hat = true, name = '' } = {}) {
    this.base = base; this.name = name;
    this.root = skClone(base.root);
    this.pivot = new THREE.Group(); this.pivot.add(this.root); scene.add(this.pivot);
    this.B = boneMap(this.root);
    this.morphs = [];
    this.root.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      if (o.morphTargetDictionary) this.morphs.push(o);
      if (o.name === 'Wolf3D_Headwear' && !hat) o.visible = false;
      const key = o.name.replace('Wolf3D_', ''), c = outfit && outfit[key];
      if (c !== undefined && c !== null) {
        o.material = o.material.clone();
        if (DYE[key] && o.material.map) o.material.map = dyed(o.material.map, key, c);
        else o.material.color = new THREE.Color(c);
      }
    });
    this.rest = {};
    this.eyeRest = [this.B.LeftEye.quaternion.clone(), this.B.RightEye.quaternion.clone()];
    for (const n of ['Head', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot']) this.rest[n] = this.B[n].position.clone();
    this.mixer = new THREE.AnimationMixer(this.root);
    this.A = {};
    for (const [n, c] of Object.entries(base.C)) { const a = this.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); this.A[n] = a; }
    this.A.idle.setEffectiveWeight(1);
    this.mixer.timeScale = 0;
    // animation state
    this.phase = Math.random(); this.prevPhase = this.phase; this.idleT = Math.random() * 5;
    this.speed = 0; this.turnRate = 0; this.grounded = true;
    this.J = { st: 'ground', t: 0, w: 0, fromJump: false, runAt: 0, clipL: 0, landW: 0, clipS: 0, wS: 0, wA: 0, wL: 0 };
    this.swim = 0;
    this.act = null; this.actT = 0; this.actW = 0; this.actHold = false;   // full-body action
    this.up = null; this.upT = 0;                                       // upper-body action
    this.jig = { x: 0, z: 0, vx: 0, vz: 0 }; this.lastVel = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.eyes = [{ x: 0, y: 0, tx: 0, ty: 0, t: 0 }, { x: 0, y: 0, tx: 0, ty: 0, t: 0 }];
    this.mouth = 0; this.mouthT = 0;
    this.look = 0;
    this.setBody(body);
  }
  // ---- the wrong body ----
  setBody(b) {
    this.body = { ...NORMAL, ...b };
    const { head, neck, eyes, arms, hands, legs, feet, belly } = this.body, B = this.B, R = this.rest;
    B.Head.scale.setScalar(head);
    B.Head.position.copy(R.Head).multiplyScalar(neck);
    for (const s of ['Left', 'Right']) {
      B[s + 'Eye'].scale.setScalar(eyes);
      B[s + 'ForeArm'].position.copy(R[s + 'ForeArm']).multiplyScalar(arms);
      B[s + 'Hand'].position.copy(R[s + 'Hand']).multiplyScalar(arms);
      B[s + 'Hand'].scale.setScalar(hands);
      B[s + 'Leg'].position.copy(R[s + 'Leg']).multiplyScalar(legs);
      B[s + 'Foot'].position.copy(R[s + 'Foot']).multiplyScalar(legs);
      B[s + 'Foot'].scale.setScalar(feet);
    }
    B.Spine1.scale.set(belly, 1, belly * 1.1);
    B.Spine2.scale.set(1 / belly, 1, 1 / (belly * 1.1));
    // thigh + shin = 0.90 m; shorter legs put the hips lower. Bigger feet stand the ankle up a little.
    this.root.position.y = -0.902 * (1 - legs) + (feet - 1) * 0.07;
    this.legs = legs;
    this.vw = this.base.vw * legs; this.vr = this.base.vr * legs;
    this.height = 1.78 + (legs - 1) * 0.9 + (neck - 1) * 0.12 + (head - 1) * 0.25;
    this.reach = 0.75 * arms + 0.1 * hands;
  }
  // ---- what the body is doing ----
  jump() { const J = this.J; J.st = 'air'; J.t = 0; J.fromJump = true; J.runAt = smooth(this.vw, this.vr, this.speed); }
  fall() { const J = this.J; if (J.st !== 'air') { J.st = 'air'; J.t = 0; J.fromJump = false; } }
  land(impact) {
    const J = this.J; J.st = 'land'; J.clipL = 0.03; J.runAt = smooth(this.vw, this.vr, this.speed);
    J.landW = clamp(0.15 + impact * 0.09, 0.35, 0.95) * (1 - 0.4 * J.runAt);
    this.jig.vx += impact * 0.25 * (0.6 + this.body.head * 0.4);
  }
  play(n, hold = false) {
    if (UPPERS.includes(n)) { this.up = n; this.upT = 0; return; }
    if (this.act === n && LOOPS.has(n)) return;
    this.prevAct = this.act && this.actW > 0.05 ? this.act : null; this.prevActT = this.actT;
    this.actStop = false; this.xf = 0;
    this.act = n; this.actT = n === 'down' && hold === 'late' ? this.A.down.getClip().duration * 0.55 : 0; this.actHold = !!hold;
    this.actW = this.prevAct ? this.actW : 0;
  }
  stop(n) { if (this.act && (!n || this.act === n)) this.actStop = true; }
  get busy() { return this.act === 'down' || this.act === 'getup' || this.act === 'knock'; }
  get lying() { return this.act === 'down' && this.actT >= this.A.down.getClip().duration * 0.85; }
  get getupDone() { return this.act === 'getup' && this.actT >= this.A.getup.getClip().duration - 0.05; }
  shout(t = 0.6) { this.mouthT = Math.max(this.mouthT, t); }

  // st: { hs, grounded, swim, heightAbove, vy, yawRate }
  update(dt, st) {
    const A = this.A, J = this.J, TAKE = 0.23;
    this.speed = st.grounded ? st.hs : this.speed;
    this.turnRate = st.yawRate || 0;
    this.swim = damp(this.swim, st.swim ? 1 : 0, 6, dt);
    // ---- jump layer (HUMAN's captured take-off / air / landing) ----
    let jw = 0;
    if (!st.grounded && !st.swim) {
      if (J.st !== 'air') this.fall();
      J.t += dt;
      const h = Math.max(0, st.heightAbove ?? 2), vy = st.vy ?? 0, g = st.g ?? 14;
      const tg = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * h))) / g;
      J.clipS = J.fromJump ? TAKE + clamp(J.t / 0.75, 0, 1) * (1.3 - TAKE) : 1.3;
      J.wL = 1 - smooth(0, 0.12, tg);
      jw = lerp(lerp(0.75, 0.6, J.runAt), 1, J.wL);
      if (J.t > 0.9) jw = 1;
      J.wS = (jw - J.wL) * (J.fromJump ? lerp(0.6, 0.45, J.runAt) * (1 - smooth(0.5, 1.0, J.t)) : 0); J.wA = jw - J.wL - J.wS;
      J.clipL = 0;
    } else if (J.st === 'land') {
      J.clipL += dt * lerp(1, 1.5, J.runAt) * (st.hs > 0.3 ? 1.3 : 1);
      const fade = 1 - smooth(0.4, 0.95, J.clipL);
      jw = lerp(1, J.landW, smooth(0, 0.12, J.clipL)) * fade;
      J.wS = J.wA = 0; J.wL = jw;
      if (fade <= 0.001) { J.st = 'ground'; jw = 0; }
    } else { J.st = 'ground'; J.wS = J.wA = J.wL = 0; }
    if (st.swim) { jw = 0; J.st = 'ground'; }
    J.w = jw;
    // ---- locomotion: one shared stride phase (HUMAN) ----
    const s = !st.grounded ? this.speed : Math.max(st.hs, Math.min(Math.abs(this.turnRate) * 0.32, 0.8)), vw = this.vw, vr = this.vr;
    const Lw = vw * this.base.info.walk.duration, Lr = vr * this.base.info.run.duration;
    let wi, ww, wr, cyc;
    if (s <= vw) { const a = smooth(0, vw * 0.6, s); wi = 1 - a; ww = a; wr = 0; cyc = Lw; }
    else { const b = clamp((s - vw) / (vr - vw), 0, 1); wi = 0; ww = 1 - b; wr = b; cyc = lerp(Lw, Lr, b); }
    const rate = !st.grounded ? 0 : (wi < 0.98 ? Math.max(s, 0.45 * this.legs) : s) / cyc;
    this.prevPhase = this.phase;
    this.phase = (this.phase + rate * dt * (st.rateK || 1)) % 1;
    A.walk.time = ((this.phase + this.base.offW) % 1) * this.base.info.walk.duration;
    A.run.time = ((this.phase + this.base.offR) % 1) * this.base.info.run.duration;
    this.idleT += dt;
    A.idle.time = this.idleT % this.base.info.idle.duration;
    A.swimF.time = (this.idleT * 0.9) % A.swimF.getClip().duration;
    A.swimI.time = this.idleT % A.swimI.getClip().duration;
    const swimMove = smooth(0.1, 0.8, st.hs);
    // ---- full-body actions (dance, fall down, get up, phone…) ----
    let aw = 0;
    for (const n of FULL) A[n].setEffectiveWeight(0);
    if (this.act) {
      const a = A[this.act], D = a.getClip().duration;
      this.actT += dt;
      const loop = LOOPS.has(this.act);
      a.time = loop ? this.actT % D : Math.min(this.actT, D - 0.001);
      let fadeIn = smooth(0, this.act === 'down' ? 0.12 : 0.3, this.actT);
      if (this.prevAct) fadeIn = 1;
      let w = fadeIn;
      const ending = this.actStop || (!loop && !this.actHold && this.actT >= D);
      if (ending) { this.actW = Math.max(0, this.actW - dt * 4); w = this.actW; if (w <= 0) { this.act = null; this.actStop = false; this.prevAct = null; } }
      else this.actW = w;
      aw = w;
      if (this.act) a.setEffectiveWeight(aw);
      if (this.prevAct && this.act) {   // cross-fade from the last action straight into this one
        const p = A[this.prevAct]; this.prevActT += dt; this.xf = (this.xf ?? 0) + dt * 3.5;
        const k = Math.min(1, this.xf);
        p.time = Math.min(this.prevActT, p.getClip().duration - 0.001);
        p.setEffectiveWeight(aw * (1 - k)); a.setEffectiveWeight(aw * k);
        if (k >= 1) { this.prevAct = null; this.xf = 0; }
      }
    }
    const rest = 1 - aw, sw = this.swim * (1 - jw), lw = (1 - jw) * (1 - this.swim);
    A.idle.setEffectiveWeight(wi * lw * rest); A.walk.setEffectiveWeight(ww * lw * rest); A.run.setEffectiveWeight(wr * lw * rest);
    A.swimF.setEffectiveWeight(sw * swimMove * rest); A.swimI.setEffectiveWeight(sw * (1 - swimMove) * rest);
    A.jStart.time = Math.min(J.clipS, A.jStart.getClip().duration - 0.001); A.jStart.setEffectiveWeight(J.wS * rest);
    A.jAir.time = (J.t * (st.flail ? 1.8 : 0.8)) % A.jAir.getClip().duration; A.jAir.setEffectiveWeight(J.wA * rest);
    A.jLand.time = Math.min(J.clipL, A.jLand.getClip().duration - 0.001); A.jLand.setEffectiveWeight(J.wL * rest);
    // ---- upper-body actions: weighted far above the rest so they win on the arms, legs keep walking ----
    for (const n of UPPERS) A[n].setEffectiveWeight(0);
    if (this.up) {
      const a = A[this.up], D = a.getClip().duration, speedUp = this.up === 'slap' ? 1.7 : 1;
      this.upT += dt * speedUp;
      a.time = Math.min(this.upT, D - 0.001);
      const w = smooth(0, 0.08, this.upT) * (1 - smooth(D - 0.25, D, this.upT));
      a.setEffectiveWeight(w * 25 * (this.busy ? 0 : 1));
      if (this.upT >= D) this.up = null;
    }
    this.mixer.update(0);
    this.post(dt, st);
  }
  // after the mocap: head looks, the head bobbles on its spring, eyes wander, mouth opens
  post(dt, st) {
    const B = this.B, yaw = this.pivot.rotation.y;
    // spring: driven by how the body accelerates (big heads lag more)
    this.vel.copy(this.pivot.position).sub(this.lastPos || this.pivot.position).divideScalar(Math.max(dt, 1e-4));
    this.lastPos = (this.lastPos || new THREE.Vector3()).copy(this.pivot.position);
    const ax = (this.vel.x - this.lastVel.x) / Math.max(dt, 1e-4), az = (this.vel.z - this.lastVel.z) / Math.max(dt, 1e-4);
    this.lastVel.copy(this.vel);
    const fwdA = clamp(ax * Math.sin(yaw) + az * Math.cos(yaw), -40, 40), sideA = clamp(ax * Math.cos(yaw) - az * Math.sin(yaw), -40, 40);
    const hd = this.body.head, nk = this.body.neck, wob = 0.5 + hd * 0.5 + (nk - 1) * 0.15;
    const k = 70 / (hd * Math.sqrt(nk)), c = 3.5 + 2 / hd, jg = this.jig;
    jg.vx += (-k * jg.x - c * jg.vx - fwdA * 0.012 * wob) * dt;
    jg.vz += (-k * jg.z - c * jg.vz + sideA * 0.012 * wob) * dt;
    if (st.grounded && st.hs > 0.5 && !this.busy) {   // every footfall nudges it
      const crossed = p => (this.prevPhase < p && this.phase >= p) || (this.prevPhase > this.phase && this.phase >= p);
      if (crossed(0.02) || crossed(0.52)) { jg.vx += 0.25 * wob * (st.hs / 3); jg.vz += (crossed(0.02) ? 1 : -1) * 0.12 * wob; }
    }
    jg.x = clamp(jg.x + jg.vx * dt, -0.6, 0.6); jg.z = clamp(jg.z + jg.vz * dt, -0.6, 0.6);
    const L = V.set(Math.cos(yaw), 0, -Math.sin(yaw)), F = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    if (!this.busy) {
      addTurn(B.Neck, L, jg.x * 0.6); addTurn(B.Head, L, jg.x * 0.4);
      addTurn(B.Neck, F, jg.z * 0.6); addTurn(B.Head, F, jg.z * 0.4);
      // look toward something (the camera, the player…)
      this.look = damp(this.look, clamp(st.look || 0, -1.1, 1.1), 4, dt);
      addTurn(B.Neck, UP, this.look * 0.4); addTurn(B.Head, UP, this.look * 0.6);
    }
    // eyes: each one wanders by itself, a little out of step with the other
    const ew = 0.18 + (this.body.eyes - 1) * 0.12;
    this.eyes.forEach((e, i) => {
      e.t -= dt;
      if (e.t <= 0) { e.t = 0.4 + Math.random() * 2.2; e.tx = (Math.random() - 0.5) * ew; e.ty = (Math.random() - 0.5) * ew * 1.4; }
      e.x = damp(e.x, e.tx, 18, dt); e.y = damp(e.y, e.ty, 18, dt);
      const eb = B[i ? 'RightEye' : 'LeftEye'];
      if (eb) { eb.quaternion.copy(this.eyeRest[i]); eb.rotateX(e.x); eb.rotateY(e.y); }
    });
    // mouth
    this.mouthT = Math.max(0, this.mouthT - dt);
    this.mouth = damp(this.mouth, this.mouthT > 0 || st.flail ? 1.6 : 0, 14, dt);
    for (const m of this.morphs) { const i = m.morphTargetDictionary.mouthOpen; if (i !== undefined) m.morphTargetInfluences[i] = this.mouth; }
  }
  headPos(v = new THREE.Vector3()) { return this.B.HeadTop_End ? this.B.HeadTop_End.getWorldPosition(v) : this.B.Head.getWorldPosition(v); }
  handPos(v = new THREE.Vector3()) { return this.B.RightHand.getWorldPosition(v); }
  stepCrossed() {
    const out = [];
    for (const [p, side] of [[0.02, -1], [0.52, 1]]) if ((this.prevPhase < p && this.phase >= p) || (this.prevPhase > this.phase && this.phase >= p)) out.push(side);
    return out;
  }
}
function addTurn(bone, axis, a) {
  if (!bone || Math.abs(a) < 1e-4) return;
  bone.parent.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(tmpQ);
  tmpQ2.setFromAxisAngle(axis, a);
  tmpQ.premultiply(tmpQ2);
  bone.parent.getWorldQuaternion(tmpQ2).invert();
  bone.quaternion.copy(tmpQ2.multiply(tmpQ));
}
