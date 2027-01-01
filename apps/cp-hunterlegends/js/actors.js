// The Hunter-Legends — bodies. One realistic human (the same model + motion capture as HUMAN) is loaded once,
// every clip is retargeted onto it once, and then cloned for the hunter and for every undead, cultist and
// archer, each re-dyed. Attacks are laid over the upper body so legs keep running while arms swing.
// Spiders are procedural: a body with eight two-joint legs that step with IK.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { retarget, analyse, boneMap } from './rig.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const PROTO = {};
const loader = new GLTFLoader();
const loadGLB = url => new Promise((res, rej) => loader.load(url, res, undefined, rej));

// re-dye a cloth texture: keep its light/dark detail, swap the colours (cached per colour pair)
const dyeCache = new Map();
export function redye(mat, dark, light, lo = 0.25, hi = 0.75, boost = 1.6) {
  const img = mat.userData.origMap ? mat.userData.origMap.image : mat.map && mat.map.image; if (!img) return;
  if (!mat.userData.origMap) mat.userData.origMap = mat.map;
  const key = img.src + '|' + (img.width) + '|' + dark + '|' + light + '|' + lo + '|' + hi + '|' + boost;
  let t = dyeCache.get(key);
  if (!t) {
    const w = Math.min(1024, img.width), h = Math.min(1024, img.height), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h), a = d.data;
    let sum = 0; for (let i = 0; i < a.length; i += 4) sum += a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11;
    const mean = sum / (a.length / 4) / 255;
    const A = new THREE.Color(dark), B = new THREE.Color(light);
    for (let i = 0; i < a.length; i += 4) {
      const L = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) / 255, k = L / Math.max(0.05, mean);
      const tt = smooth(lo, hi, L);
      a[i] = clamp(lerp(A.r, B.r, tt) * k * 255 * boost, 0, 255); a[i + 1] = clamp(lerp(A.g, B.g, tt) * k * 255 * boost, 0, 255); a[i + 2] = clamp(lerp(A.b, B.b, tt) * k * 255 * boost, 0, 255);
    }
    g.putImageData(d, 0, 0);
    t = new THREE.CanvasTexture(c); t.flipY = mat.userData.origMap.flipY; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    dyeCache.set(key, t);
  }
  mat.map = t; mat.needsUpdate = true;
}
// tint skin toward a colour (undead grey-green, ghoul pale, cultist ashen)
function skinTint(mat, col, amt, rough = null) {
  mat.color = new THREE.Color(0xffffff).lerp(new THREE.Color(col), amt);
  if (rough != null) mat.roughness = rough;
}

const LOCO = ['idle', 'walk', 'run'];
const MOVES = ['Idle_A', 'Idle_Sword', 'Walk', 'Jog', 'Sprint', 'Roll', 'Hit_Chest', 'Hit_Head', 'Hit_Knockback', 'Death_D',
  'Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_C', 'Sword_Attack', 'Sword_Regular_Combo', 'Punch_Jab', 'Punch_Cross', 'Melee_Hook',
  'Pistol_Aim_Neutral', 'Pistol_Shoot', 'Spell_Simple_Shoot', 'Spell_Simple_Idle', 'Consume', 'OverhandThrow', 'Zombie_Idle', 'Zombie_Walk', 'Zombie_Scratch',
  'Yes', 'Interact', 'Chest_Open', 'Idle_FoldArms', 'Dance_Simple', 'Jump_Start', 'Jump_air', 'Jump_Land'];
const UPPER = /^(Spine|Spine1|Spine2|Neck|Head|(Left|Right)(Shoulder|Arm|ForeArm|Hand.*))$/;

export async function loadHumans(progress = () => { }) {
  progress(0.05);
  const [body, motion, moves] = await Promise.all([loadGLB('models/human.glb'), loadGLB('models/motion.glb'), loadGLB('models/human-base-animations.glb')]);
  progress(0.5);
  const root = body.scene;
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.material.map) o.material.map.anisotropy = 4; } });
  const B = boneMap(root);
  root.updateMatrixWorld(true);
  const restFootY = B.LeftFoot.getWorldPosition(new THREE.Vector3()).y;
  const clips = retarget(motion.scene, motion.animations.filter(a => LOCO.includes(a.name)), root);
  const info = {};
  const flatten = (c, n) => { info[n] = analyse(root, c, restFootY); const tr = c.tracks.find(t => t.name.endsWith('.position')); for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= info[n].floorErr; const x0 = tr.values[0], z0 = tr.values[2]; for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; } };
  for (const n of LOCO) flatten(clips[n], n);
  progress(0.7);
  const mc = retarget(moves.scene, moves.animations.filter(a => MOVES.includes(a.name)), root);
  progress(0.9);
  {   // line the library clips up with the motion clips' floor and centre
    const ref = clips.idle.tracks.find(t => t.name.endsWith('.position')).values;
    const ja = analyse(root, mc.Idle_A, restFootY);
    const iv = mc.Idle_A.tracks.find(t => t.name.endsWith('.position')).values;
    const dx = ref[0] - iv[0], dy = -ja.floorErr, dz = ref[2] - iv[2];
    for (const n of MOVES) {
      if (!mc[n]) { console.warn('missing clip', n); continue; }
      const tr = mc[n].tracks.find(t => t.name.endsWith('.position'));
      for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] += dx; tr.values[i + 1] += dy; tr.values[i + 2] += dz; }
    }
    // in-place locomotion: pin the hips' x/z so the code moves the body
    for (const n of ['Walk', 'Jog', 'Sprint', 'Zombie_Walk']) {
      if (!mc[n]) continue;
      info[n] = analyse(root, mc[n], restFootY);
      const tr = mc[n].tracks.find(t => t.name.endsWith('.position')); const x0 = tr.values[0], z0 = tr.values[2];
      for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; }
    }
  }
  Object.assign(clips, mc);
  // upper-body overlay tracks for each clip (sampled by hand after the mixer runs)
  const upperOf = {};
  for (const [n, c] of Object.entries(clips)) upperOf[n] = c.tracks.filter(t => t.name.endsWith('.quaternion') && UPPER.test(stripName(t.name.split('.')[0])));
  PROTO.root = root; PROTO.clips = clips; PROTO.info = info; PROTO.upperOf = upperOf; PROTO.restFootY = restFootY;
  console.log('rig', JSON.stringify(Object.fromEntries(Object.entries(info).map(([k, v]) => [k, +v.speed.toFixed(2)]))));
  progress(1);
}
function stripName(n) { return n.replace(/^mixamorig:?/, ''); }

// ---------------------------------------------------------------- a human body ----------------------------------------------------------------
// look: { top:[dark,light], bottom, shoes, hat (null = hidden), skin:[col,amt], beard:bool, scale }
export class Body {
  constructor(look = {}, loco = { idle: 'idle', walk: 'walk', run: 'run' }) {
    this.root = SkeletonUtils.clone(PROTO.root);
    this.pivot = new THREE.Group(); this.pivot.add(this.root);
    this.B = boneMap(this.root);
    this.meshes = {};
    this.root.traverse(o => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      this.meshes[o.material.name] = o;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    });
    this.dress(look);
    this.mixer = new THREE.AnimationMixer(this.root);
    this.A = {}; this.loco = loco;
    for (const k of ['idle', 'walk', 'run']) { const a = this.mixer.clipAction(PROTO.clips[loco[k]]); a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); this.A[k] = a; }
    this.speedOf = { walk: (PROTO.info[loco.walk] || PROTO.info.walk).speed || 1.4, run: (PROTO.info[loco.run] || PROTO.info.run).speed || 3.5 };
    this.one = null; this.oneT = 0; this.oneW = 0; this.oneHold = false;
    this.ov = null; this.ovT = 0; this.ovW = 0; this.ovTarget = 0; this.ovLoop = false; this.ovSpeed = 1;
    this.lw = [1, 0, 0];
    this.q = new THREE.Quaternion();
    this.ovInterp = new Map();
    this.scale = look.scale || 1; this.pivot.scale.setScalar(this.scale);
  }
  dress(look) {
    const M = this.meshes;
    const d = (n, c, lo, hi, b) => { if (M[n] && c) redye(M[n].material, c[0], c[1], lo, hi, b); };
    d('Wolf3D_Outfit_Top', look.top, 0.3, 0.8); d('Wolf3D_Outfit_Bottom', look.bottom, 0.2, 0.8); d('Wolf3D_Outfit_Footwear', look.shoes, 0.2, 0.7);
    if (M.Wolf3D_Headwear) { if (look.hat === null) M.Wolf3D_Headwear.visible = false; else { M.Wolf3D_Headwear.visible = true; d('Wolf3D_Headwear', look.hat, 0.15, 0.7); } }
    if (look.skin) for (const n of ['Wolf3D_Skin', 'Wolf3D_Body']) if (M[n]) skinTint(M[n].material, look.skin[0], look.skin[1], look.skin[2]);
    if (M.Wolf3D_Beard) M.Wolf3D_Beard.visible = look.beard !== false;
    if (look.eyes) this.root.traverse(o => { if (o.isMesh && o.material.name === 'Wolf3D_Eye') { o.material.emissive = new THREE.Color(look.eyes); o.material.emissiveIntensity = 2.2; } });
    if (look.ink) for (const m of Object.values(M)) if (/Outfit/.test(m.material.name)) { m.material.roughness = 0.95; }
  }
  // speed in m/s → blend idle / walk / run and set the playback rate so feet don't slide
  setSpeed(v, runMax = 99) {
    const w = this.speedOf.walk, r = this.speedOf.run;
    let iw, ww, rw;
    if (v < 0.15) { iw = 1; ww = 0; rw = 0; }
    else if (v < w * 1.1) { const t = clamp(v / w, 0, 1); iw = 1 - t; ww = t; rw = 0; }
    else { const t = clamp((v - w) / (r - w), 0, 1); iw = 0; ww = 1 - t; rw = t; }
    for (let k = 0; k < 3; k++) this.lw[k] = lerp(this.lw[k], [iw, ww, rw][k], 0.25);
    const ts = v < 0.15 ? 1 : v <= w * 1.1 ? clamp(v / w, 0.5, 1.6) : clamp(v / r, 0.6, 2.2);
    this.A.walk.timeScale = this.A.run.timeScale = ts;
    // keep walk/run in phase
    if (this.lw[2] > 0.05 && this.lw[1] > 0.05) this.A.walk.time = this.A.run.time / this.A.run.getClip().duration * this.A.walk.getClip().duration;
  }
  // full-body one-shot (roll, hit, death). hold = stay on the last frame
  play(name, { fade = 0.08, speed = 1, hold = false } = {}) {
    const c = PROTO.clips[name]; if (!c) return 0;
    if (this.one && this.one !== this.A[name]) { this.one.setEffectiveWeight(0); this.one.stop(); }
    const a = this.A[name] || (this.A[name] = this.mixer.clipAction(c));
    a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.timeScale = speed; a.play();
    this.one = a; this.oneT = 0; this.oneFade = fade; this.oneHold = hold; this.oneDur = c.duration / speed;
    return this.oneDur;
  }
  stopOne() { this.oneHold = false; this.oneT = Math.max(this.oneT, this.oneDur - this.oneFade); }
  // upper-body overlay: an attack/aim/cast laid over whatever the legs are doing
  overlay(name, { speed = 1, loop = false, from = 0 } = {}) {
    this.ov = name; this.ovT = from; this.ovSpeed = speed; this.ovLoop = loop; this.ovTarget = 1;
    this.ovDur = PROTO.clips[name].duration;
    return this.ovDur / speed;
  }
  overlayOff() { this.ovTarget = 0; }
  update(dt) {
    // one-shot weight envelope
    let ow = 0;
    if (this.one) {
      this.oneT += dt;
      const f = this.oneFade;
      ow = this.oneHold ? Math.min(1, this.oneT / f) : Math.min(1, this.oneT / f, (this.oneDur - this.oneT) / f);
      if (!this.oneHold && this.oneT >= this.oneDur) { this.one.setEffectiveWeight(0); this.one.stop(); this.one = null; ow = 0; }
      else this.one.setEffectiveWeight(Math.max(0.0001, ow));
    }
    for (let k = 0; k < 3; k++) this.A[LOCO[k]].setEffectiveWeight(this.lw[k] * (1 - ow) + 1e-4);
    this.mixer.update(dt);
    // overlay on top
    if (this.ov) {
      this.ovW = lerp(this.ovW, this.ovTarget, 1 - Math.exp(-dt * 18));
      this.ovT += dt * this.ovSpeed;
      if (this.ovT >= this.ovDur) { if (this.ovLoop) this.ovT %= this.ovDur; else { this.ovT = this.ovDur - 1e-3; this.ovTarget = 0; } }
      if (this.ovTarget === 0 && this.ovW < 0.02) { this.ov = null; this.ovW = 0; }
      else this.applyOverlay(this.ov, this.ovT, this.ovW * (1 - ow));
    }
  }
  applyOverlay(name, t, w) {
    let list = this.ovInterp.get(name);
    if (!list) {
      list = [];
      for (const tr of PROTO.upperOf[name] || []) { const b = this.root.getObjectByName(tr.name.split('.')[0]); if (b) list.push({ b, it: tr.createInterpolant(), spine: /Spine$/.test(b.name) }); }
      this.ovInterp.set(name, list);
    }
    for (const L of list) { const v = L.it.evaluate(t); this.q.set(v[0], v[1], v[2], v[3]); L.b.quaternion.slerp(this.q, L.spine ? w * 0.6 : w); }
  }
  // attach something to a bone with a holder we can tune
  attach(bone, obj, pos = [0, 0, 0], rot = [0, 0, 0]) {
    const h = new THREE.Group(); h.position.set(...pos); h.rotation.set(...rot); h.add(obj);
    (this.B[bone] || this.root).add(h); return h;
  }
}

// grip frames for things held in the hands (bone-local). Tuned by eye with ?demo=grip
export const GRIP = {
  R: { pos: [0.02, 0.09, 0.025], rot: [0, 0, -Math.PI / 2] },
  L: { pos: [-0.02, 0.09, 0.025], rot: [0, 0, Math.PI / 2] },
};

// ---------------------------------------------------------------- spiders ----------------------------------------------------------------
export class Spider {
  constructor(size = 1, col = 0x1c140e) {
    this.size = size;
    this.pivot = new THREE.Group();
    const chitin = new THREE.MeshStandardMaterial({ color: col, roughness: 0.38, metalness: 0.1 });
    const hairy = new THREE.MeshStandardMaterial({ color: new THREE.Color(col).multiplyScalar(1.4), roughness: 0.9 });
    const eye = new THREE.MeshStandardMaterial({ color: 0x200000, emissive: 0xff1a10, emissiveIntensity: 2.2, roughness: 0.1 });
    this.body = new THREE.Group(); this.pivot.add(this.body);
    const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), chitin); thorax.scale.set(1, 0.6, 1.15); this.body.add(thorax);
    const abd = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14), hairy); abd.scale.set(1, 0.8, 1.25); abd.position.set(0, 0.1, -0.5); this.body.add(abd); this.abd = abd;
    // markings on the abdomen
    const mark = new THREE.Mesh(new THREE.SphereGeometry(0.362, 18, 14, 0, Math.PI * 2, 0, 0.6), new THREE.MeshStandardMaterial({ color: 0x5a1010, roughness: 0.5 })); abd.add(mark);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), chitin); head.position.set(0, 0.02, 0.27); this.body.add(head);
    for (const [x, y, s] of [[-0.05, 0.07, 0.03], [0.05, 0.07, 0.03], [-0.09, 0.05, 0.02], [0.09, 0.05, 0.02], [-0.03, 0.1, 0.018], [0.03, 0.1, 0.018]]) { const e = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), eye); e.position.set(x, y, 0.36); this.body.add(e); }
    for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.12, 6), chitin); f.position.set(s * 0.04, -0.06, 0.37); f.rotation.x = Math.PI * 0.85; this.body.add(f); this['fang' + s] = f; }
    // legs: hip on the thorax, knee up high, foot on the floor
    this.legs = [];
    const segGeo = new THREE.CylinderGeometry(0.022, 0.03, 1, 6); segGeo.translate(0, 0.5, 0); segGeo.rotateX(Math.PI / 2);
    const seg2Geo = new THREE.CylinderGeometry(0.008, 0.022, 1, 6); seg2Geo.translate(0, 0.5, 0); seg2Geo.rotateX(Math.PI / 2);
    for (let k = 0; k < 8; k++) {
      const side = k < 4 ? -1 : 1, idx = k % 4;
      const ang = (-0.75 + idx * 0.5) ;
      const hip = new THREE.Vector3(side * 0.16, 0, 0.12 - idx * 0.08);
      const rest = new THREE.Vector3(side * (0.7 + (idx === 0 || idx === 3 ? 0 : 0.1)), 0, 0.12 - idx * 0.08 + Math.sin(ang) * -0.75);
      const a = new THREE.Mesh(segGeo, hairy), b = new THREE.Mesh(seg2Geo, chitin);
      a.castShadow = b.castShadow = true;
      this.pivot.add(a, b);
      this.legs.push({ hip, rest, a, b, foot: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1, group: (idx + (side > 0 ? 1 : 0)) % 2 });
    }
    this.pivot.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.pivot.scale.setScalar(size);
    this.inited = false; this.bob = 0; this.mixer = null;
    this.tmp = new THREE.Vector3(); this.tmp2 = new THREE.Vector3(); this.tmp3 = new THREE.Vector3();
  }
  // legs are placed in world space; pass the body's world position, heading and speed
  update(dt, pos, yaw, speed, attack = 0) {
    this.pivot.updateMatrixWorld(true);
    const s = this.size, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const toW = (v, out) => out.set(pos.x + (v.x * cy + v.z * sy) * s, v.y * s, pos.z + (-v.x * sy + v.z * cy) * s);
    this.bob += dt * (4 + speed * 3);
    this.body.position.set(0, 0.32 + Math.sin(this.bob * 2) * 0.015 * Math.min(1, speed) + attack * 0.08, 0);
    this.body.rotation.x = -attack * 0.35;
    this.abd.rotation.x = Math.sin(this.bob) * 0.05;
    this.fang1.rotation.z = Math.sin(this.bob * 3) * 0.2 * (0.3 + attack); this['fang-1'].rotation.z = -this.fang1.rotation.z;
    // the pivot has its own transform (pos/yaw/scale) — legs are children so convert world feet back to local
    const inv = this.pivot.matrixWorld.clone().invert();
    const lead = this.tmp3.set(sy, 0, cy).multiplyScalar(speed * 0.22);
    let stepping = [0, 0];
    for (const L of this.legs) if (L.t < 1) stepping[L.group]++;
    for (const L of this.legs) {
      const target = toW(L.rest, this.tmp).add(lead);
      if (!this.inited) { L.foot.copy(target); L.t = 1; }
      if (L.t >= 1 && L.foot.distanceTo(target) > 0.32 * s && stepping[1 - L.group] === 0) { L.from.copy(L.foot); L.to.copy(target); L.t = 0; stepping[L.group]++; }
      if (L.t < 1) { L.t = Math.min(1, L.t + dt * (6 + speed * 2)); L.foot.lerpVectors(L.from, L.to, L.t); L.foot.y = Math.sin(L.t * Math.PI) * 0.15 * s; }
      // IK in local space
      const hipW = toW(L.hip, this.tmp2).clone(); hipW.y = (this.body.position.y) * s;
      const hipL = hipW.applyMatrix4(inv), footL = L.foot.clone().applyMatrix4(inv);
      const la = 0.55, lb = 0.62;
      const d = Math.min(hipL.distanceTo(footL), la + lb - 0.01);
      const mid = hipL.clone().lerp(footL, la / (la + lb));
      const h = Math.sqrt(Math.max(0, la * la - (d * la / (la + lb)) ** 2));
      const out = new THREE.Vector3(footL.x - hipL.x, 0, footL.z - hipL.z).normalize();
      const knee = mid.add(new THREE.Vector3(0, h * 1.1, 0)).addScaledVector(out, -0.05);
      L.a.position.copy(hipL); L.a.lookAt(this.tmp.copy(knee).applyMatrix4(this.pivot.matrixWorld)); L.a.scale.set(1, 1, hipL.distanceTo(knee));
      L.b.position.copy(knee); L.b.lookAt(this.tmp.copy(footL).applyMatrix4(this.pivot.matrixWorld)); L.b.scale.set(1, 1, knee.distanceTo(footL));
    }
    this.inited = true;
  }
}
