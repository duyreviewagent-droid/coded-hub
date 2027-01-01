// One Life — people. Realistic scanned-style human bodies (Ready Player Me rigs) driven by real motion capture,
// re-proportioned for any age from newborn to 107: real growth-chart heights, head size from head-circumference
// charts, short chubby limbs and a baby face (big cranium, small jaw and nose) for infants, a stoop for the elderly.
// Movement styles that motion capture doesn't cover (crawling, toddling, falling on the bottom, jumping) are posed
// procedurally on top of the skeleton every frame.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { retarget, analyse, boneMap } from './rig.js';

const loader = new GLTFLoader();
const load = (url, tries = 3) => new Promise((res, rej) => loader.load(url, res, undefined, e => tries > 1 ? setTimeout(() => load(url, tries - 1).then(res, rej), 400) : rej(new Error(url + ': ' + (e.message || e)))));
const MOVES = ['Idle_A', 'Consume', 'Sitting_Idle', 'Sitting_Talking', 'Idle_Talking', 'Idle_TalkingPhone', 'Yes', 'Interact', 'PickUp_Table', 'Jump_air', 'Jump_Land', 'Jump_Start', 'Hit_Knockback', 'Death_D', 'Dance_Simple', 'Farm_Watering', 'Idle_FoldArms', 'Crouch_Idle', 'Fixing_Kneeling', 'Sprint', 'Jog', 'Walk_Formal', 'Walk_Carry', 'Idle_ShakeOff', 'Push', 'Swim_Idle', 'OverhandThrow'];
export const MODELS = ['coach', 'singer', 'human', 'actress', 'doctor', 'butler'];

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();

// --------------------------------------------------------------------------------------------- growth charts
// [age, height m] (WHO / CDC medians), boys and girls
const H_BOY = [[0, 0.50], [0.25, 0.61], [0.5, 0.68], [0.75, 0.72], [1, 0.76], [1.5, 0.82], [2, 0.88], [3, 0.96], [4, 1.03], [5, 1.10], [6, 1.16], [7, 1.22], [8, 1.28], [9, 1.33], [10, 1.39], [11, 1.44], [12, 1.50], [13, 1.57], [14, 1.64], [15, 1.70], [16, 1.74], [17, 1.76], [18, 1.77], [40, 1.77], [60, 1.76], [70, 1.74], [80, 1.71], [90, 1.68], [107, 1.65]];
const H_GIRL = [[0, 0.49], [0.25, 0.60], [0.5, 0.66], [0.75, 0.70], [1, 0.74], [1.5, 0.80], [2, 0.86], [3, 0.95], [4, 1.02], [5, 1.09], [6, 1.15], [7, 1.21], [8, 1.27], [9, 1.33], [10, 1.38], [11, 1.44], [12, 1.51], [13, 1.57], [14, 1.60], [15, 1.62], [16, 1.63], [18, 1.63], [40, 1.63], [60, 1.62], [70, 1.60], [80, 1.57], [90, 1.54], [107, 1.51]];
// head circumference cm (both)
const HEAD = [[0, 35], [0.25, 40], [0.5, 43], [1, 46], [2, 48.5], [3, 49.5], [5, 51], [8, 52], [12, 53.5], [16, 55.5], [20, 56.5], [107, 56.5]];
// leg length relative to adult proportion, limb chubbiness, belly
const LEG = [[0, 0.70], [1, 0.78], [2, 0.84], [4, 0.9], [7, 0.95], [11, 0.99], [15, 1.0], [107, 1.0]];
const CHUB = [[0, 1.32], [0.5, 1.36], [1, 1.28], [2, 1.16], [4, 1.06], [7, 1.0], [12, 0.97], [16, 1.0], [40, 1.03], [60, 1.05], [80, 1.0], [107, 0.95]];
const BABYFACE = [[0, 1], [1, 0.9], [2, 0.75], [4, 0.55], [7, 0.38], [10, 0.25], [13, 0.12], [16, 0.03], [18, 0], [107, 0]];
const lerpTab = (t, a) => { if (a <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (a <= t[i][0]) { const [a0, v0] = t[i - 1], [a1, v1] = t[i]; return v0 + (v1 - v0) * (a - a0) / (a1 - a0); } return t[t.length - 1][1]; };
export const heightAt = (age, girl) => lerpTab(girl ? H_GIRL : H_BOY, age);

// --------------------------------------------------------------------------------------------- loading
let KIT = null;
const CLEAN = {};   // beard-free face textures (stubble grows in during the teens)
export const MODEL_LIST = ['nephew', 'doctor', 'coach', 'butler', 'singer'];
// motion capture is baked separately onto every body (their skeletons' rest poses differ)
function bake(scene, motion, moves) {
  scene.updateMatrixWorld(true);
  const RB = boneMap(scene);
  const restFootY = RB.LeftFoot.getWorldPosition(V()).y;
  const saved = []; scene.traverse(o => saved.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
  const clips = retarget(motion.scene, motion.animations.filter(a => ['idle', 'walk', 'run'].includes(a.name)), scene);
  const info = {};
  const inPlace = (clip, floorErr) => {
    const tr = clip.tracks.find(t => t.name.endsWith('.position'));
    for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= floorErr;
    const x0 = tr.values[0], z0 = tr.values[2];
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; }
  };
  for (const n of ['idle', 'walk', 'run']) { info[n] = analyse(scene, clips[n], restFootY); inPlace(clips[n], info[n].floorErr); }
  const ac = retarget(moves.scene, moves.animations.filter(a => MOVES.includes(a.name)), scene);
  const refp = clips.idle.tracks.find(t => t.name.endsWith('.position')).values;
  const ja = analyse(scene, ac.Idle_A, restFootY);
  const iv = ac.Idle_A.tracks.find(t => t.name.endsWith('.position')).values;
  const dx = refp[0] - iv[0], dy = -ja.floorErr, dz = refp[2] - iv[2];
  for (const c of Object.values(ac)) {
    const tr = c.tracks.find(t => t.name.endsWith('.position'));
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] += dx; tr.values[i + 1] += dy; tr.values[i + 2] += dz; }
  }
  for (const n of ['Sprint', 'Jog', 'Walk_Formal', 'Walk_Carry', 'Push']) if (ac[n]) {
    const tr = ac[n].tracks.find(t => t.name.endsWith('.position')); const x0 = tr.values[0], z0 = tr.values[2];
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; }
  }
  for (const n of ['Jog', 'Sprint', 'Walk_Formal']) if (ac[n]) info[n] = analyse(scene, ac[n], restFootY);
  for (const [o, p, q, sc] of saved) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc); }
  scene.updateMatrixWorld(true);
  return { clips: { ...clips, ...ac }, info };
}
export async function loadPeople(onProgress = () => {}, names = MODEL_LIST) {
  if (KIT) return KIT;
  let done = 0;
  const step = p => p.then(r => { onProgress(++done / (names.length + 2) * 0.8); return r; });
  const [motion, moves, ...files] = await Promise.all([step(load('models/motion.glb')), step(load('models/human-base-animations.glb')), ...names.map(n => step(load(`models/${n}.glb`)))]);
  const bodies = {};
  for (let i = 0; i < names.length; i++) {
    const s = files[i].scene;
    bodies[names[i]] = { scene: s, ...bake(s, motion, moves) };
    onProgress(0.8 + 0.2 * (i + 1) / names.length);
    await new Promise(r => setTimeout(r, 0));
  }
  for (const m of ['coach']) if (names.includes(m)) {
    const t = await new THREE.TextureLoader().loadAsync(`models/${m}_face_clean.jpg`);
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; CLEAN[m] = t;
  }
  KIT = { bodies };
  return KIT;
}

// --------------------------------------------------------------------------------------------- materials
// Baby face: in the head's bind space, the lower face (jaw, mouth, nose) shrinks toward the eyes and the cranium
// swells, which is what actually separates an infant's face from a small adult's.
function personMaterial(mat, H, o) {
  const key = 'p' + (o.face ? 'f' : '') + (o.hair ? 'h' : '') + (o.cut ? 'c' : '') + (o.clean ? 's' : '');
  if (key === 'p') return;
  mat.onBeforeCompile = sh => {
    if (o.clean) { sh.uniforms.uClean = { value: o.clean }; sh.uniforms.uStubble = H.uStubble; }
    Object.assign(sh.uniforms, { uBaby: H.uBaby, uEye: H.uEye, uNeck: H.uNeck, uChin: H.uChin, uCtr: H.uCtr, uGray: H.uGray, uCut: H.uCut });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uBaby; uniform float uEye; uniform float uNeck; uniform float uChin; uniform vec3 uCtr; varying float vBindY;')
      .replace('#include <skinning_vertex>', `
        vBindY = transformed.y;
        ${o.face ? `{
          vec3 p = transformed;
          float b = uBaby;
          float face = uEye - uChin;
          // lower face (eyes to chin) shortened and narrowed: small jaw, small nose, chin tucked in
          float lowW = smoothstep(uChin - 0.05, uChin + 0.01, p.y) * smoothstep(uEye + 0.02, uEye - 0.01, p.y);
          float front = smoothstep(uCtr.z - 0.02, uCtr.z + 0.07, p.z);
          p.y += (uEye - p.y) * 0.32 * b * lowW;
          p.z = uCtr.z + (p.z - uCtr.z) * (1.0 - 0.16 * b * lowW * front);
          p.x *= 1.0 - 0.10 * b * lowW;
          // nose: shorter and flatter
          float nose = smoothstep(uEye - 0.005, uEye - 0.025, p.y) * smoothstep(uChin + face * 0.35, uChin + face * 0.55, p.y) * smoothstep(uCtr.z + 0.09, uCtr.z + 0.12, p.z);
          p.z -= nose * b * 0.014;
          // full cheeks
          float cheek = exp(-pow((p.y - (uEye - face * 0.4)) / (face * 0.3), 2.0)) * smoothstep(0.02, 0.06, abs(p.x)) * front;
          p.x *= 1.0 + 0.07 * b * cheek;
          // big round cranium above the brow and at the back
          float up = smoothstep(uEye - 0.02, uEye + 0.05, p.y) + (1.0 - front) * smoothstep(uChin, uEye, p.y) * 0.5;
          vec3 c2 = vec3(uCtr.x, uEye, uCtr.z - 0.02);
          p = c2 + (p - c2) * (1.0 + b * 0.09 * clamp(up, 0.0, 1.0));
          transformed = p;
        }` : ''}
        #include <skinning_vertex>`);
    if (o.clean) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uClean; uniform float uStubble;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n{ vec4 cl = texture2D(uClean, vMapUv); diffuseColor.rgb = mix(diffuse * cl.rgb, diffuseColor.rgb, uStubble); }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGray; uniform float uCut; varying float vBindY;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.cut ? 'if (vBindY < uCut) discard;' : ''}
        ${o.hair ? `{ float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          vec3 g = vec3(0.42 + l * 0.9) * vec3(0.97, 0.97, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, g, uGray); }` : ''}`);
  };
  mat.customProgramCacheKey = () => key;
  mat.needsUpdate = true;
}

const C = (r, g, b) => new THREE.Color(r, g, b);
// outfits by life stage; each picks one of a few palettes per person
const OUTFITS = {
  baby: [[C(.86, .9, .97), C(.86, .9, .97), C(.86, .9, .97)], [C(.98, .86, .88), C(.98, .86, .88), C(.98, .86, .88)], [C(.93, .93, .82), C(.93, .93, .82), C(.93, .93, .82)], [C(.82, .93, .86), C(.82, .93, .86), C(.82, .93, .86)]],
  toddler: [[C(.95, .55, .2), C(.2, .3, .55), C(.9, .9, .9)], [C(.55, .8, .95), C(.85, .75, .55), C(.95, .3, .3)], [C(.95, .7, .8), C(.45, .5, .7), C(.95, .95, .95)]],
  kid: [[C(.15, .45, .8), C(.25, .28, .4), C(.9, .9, .9)], [C(.85, .2, .2), C(.18, .2, .3), C(.2, .2, .2)], [C(.95, .8, .25), C(.3, .35, .55), C(.95, .95, .95)], [C(.6, .35, .75), C(.85, .82, .75), C(.9, .4, .5)]],
  teen: [[C(.12, .12, .14), C(.22, .3, .48), C(.92, .92, .92)], [C(.55, .6, .55), C(.15, .16, .2), C(.85, .2, .2)], [C(.75, .2, .25), C(.3, .35, .5), C(.95, .95, .95)]],
  young: [[C(.9, .9, .88), C(.24, .3, .45), C(.45, .3, .2)], [C(.3, .4, .3), C(.75, .7, .6), C(.92, .92, .92)], [C(.2, .25, .4), C(.12, .12, .14), C(.1, .1, .1)]],
  adult: [[C(.6, .7, .85), C(.2, .22, .26), C(.25, .17, .12)], [C(.88, .88, .86), C(.35, .32, .3), C(.15, .1, .08)], [C(.45, .2, .2), C(.18, .2, .25), C(.12, .1, .08)]],
  senior: [[C(.7, .65, .55), C(.4, .38, .35), C(.3, .22, .15)], [C(.55, .6, .7), C(.6, .58, .52), C(.25, .2, .15)], [C(.85, .82, .75), C(.3, .3, .32), C(.2, .15, .1)]],
};
const SOCKS = [C(.92, .92, .9), C(.55, .56, .58), C(.2, .22, .3), C(.85, .8, .72), C(.95, .95, .95)];
export const stageOf = age => age < 1 ? 'baby' : age < 5 ? 'toddler' : age < 9 ? 'kid' : age < 13 ? 'kid' : age < 18 ? 'teen' : age < 31 ? 'young' : age < 60 ? 'adult' : 'senior';

// --------------------------------------------------------------------------------------------- Person
const TMP = { a: V(), b: V(), c: V(), d: V(), e: V(), q: Q(), q2: Q(), q3: Q(), m: new THREE.Matrix4() };
const UP = new THREE.Vector3(0, 1, 0);

export class Person {
  constructor(kit, model, opts = {}) {
    this.kit = kit; this.model = model;
    this.girl = !!opts.girl;
    const body = kit.bodies[model];
    this.root = SkeletonUtils.clone(body.scene);
    this.obj = new THREE.Group(); this.obj.add(this.root);
    this.B = boneMap(this.root);
    this.hipK = 1; this.info = body.info;
    this.meshes = {}; this.morphs = [];
    this.H = { uBaby: { value: 0 }, uEye: { value: 1.65 }, uNeck: { value: 1.55 }, uCtr: { value: new THREE.Vector3(0, 1.65, 0) }, uGray: { value: 0 }, uCut: { value: -9 }, uStubble: { value: 1 }, uChin: { value: 1.5 } };
    this.palette = Math.floor((opts.seed ?? Math.random()) * 1000);
    this.root.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      o.material = o.material.clone();
      const n = o.name;
      this.meshes[n] = o;
      if (o.morphTargetDictionary) this.morphs.push(o);
      const hairy = /Hair|Beard|hair/.test(n) || o.material.name === 'Wolf3D_Headwear';
      if (o.material.name === 'Wolf3D_Headwear' && model === 'human') o.visible = false;
      personMaterial(o.material, this.H, { face: /Head|Teeth|Beard|Hair|hair|Eye|Glasses|Headwear|Tongue|^Mesh$/.test(n), hair: hairy, cut: /Outfit_Top/.test(n) && model === 'human', clean: n === 'Wolf3D_Head' && CLEAN[model] });
      o.userData.baseColor = o.material.color.clone();
      o.userData.baseMap = o.material.map;
    });
    // some bodies have no head-top joint: add one at the top of the head mesh
    if (!this.B.HeadTop_End) {
      const hm = this.meshes.Head_Mesh || this.meshes.AvatarHead || Object.values(this.meshes).find(m => /Head/.test(m.name));
      hm.geometry.computeBoundingBox();
      this.root.updateMatrixWorld(true);
      const top = new THREE.Bone(); top.name = 'HeadTop_End';
      const w = this.B.Head.getWorldPosition(V()); w.y = Math.max(w.y + 0.12, hm.geometry.boundingBox.max.y);
      this.B.Head.add(top); top.position.copy(this.B.Head.worldToLocal(w));
      this.B.HeadTop_End = top;
    }
    // bind-space landmarks of the head for the baby-face shader
    {
      const sk = (this.meshes.Wolf3D_Head || this.meshes.AvatarHead || this.meshes.Head_Mesh)?.skeleton;
      if (sk) {
        const bindPos = name => { const i = sk.bones.findIndex(b => b.name === name); return i < 0 ? null : new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()); };
        const eye = bindPos('LeftEye'), eye2 = bindPos('RightEye'), head = bindPos('Head'), top = bindPos('HeadTop_End');
        if (eye && head) {
          this.H.uEye.value = (eye.y + eye2.y) / 2; this.H.uNeck.value = head.y;
          this.H.uCtr.value.set((eye.x + eye2.x) / 2, (eye.y + head.y) / 2, head.z + 0.01);
          // chin: lowest point of the face on the midline
          const hm = this.meshes.Wolf3D_Head || this.meshes.AvatarHead || this.meshes.Head_Mesh;
          const P = hm.geometry.attributes.position; let chin = this.H.uEye.value - 0.12;
          for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); if (Math.abs(x) < 0.01 && z > this.H.uCtr.value.z + 0.065 && y < chin + 0.03 && y > this.H.uEye.value - 0.2) chin = Math.min(chin, y); }
          this.H.uChin.value = chin;
          const hips = bindPos('Hips'); if (hips) this.H.uCut.value = hips.y + 0.02;
        }
      }
    }
    this.mixer = new THREE.AnimationMixer(this.root);
    this.acts = {};
    for (const [n, c] of Object.entries(body.clips)) this.acts[n] = this.mixer.clipAction(c);
    for (const n of ['Yes', 'Interact', 'PickUp_Table', 'Jump_Start', 'Jump_Land', 'Hit_Knockback', 'Death_D', 'OverhandThrow']) if (this.acts[n]) { this.acts[n].setLoop(THREE.LoopOnce); this.acts[n].clampWhenFinished = true; }
    this.cur = null;
    this.heading = 0; this.pos = this.obj.position;
    this.age = -1; this.scaleK = 1; this.legK = 1;
    this.style = 'walk';    // walk | crawl | toddle | senior
    this.gait = 0;          // 0 idle .. 1 walk .. 2 run (blend)
    this.speed = 0;
    this.phase = 0;         // crawl / toddle cycle
    this.air = 0;           // 0 grounded, >0 seconds in the air
    this.tuck = 0;
    this.plop = 0;          // toddler sat down on the bottom
    this.lying = 0;         // asleep in bed (0..1)
    this.sitting = 0;
    this.dead = 0;
    this.blinkT = 1 + Math.random() * 3; this.blink = 0;
    this.face = { smile: 0, cry: 0, mouth: 0 };
    this.lookYaw = 0;
    this.play('idle', 0);
    this.setAge(opts.age ?? 30);
  }

  // ------------------------------------------------------------------ age
  setAge(age) {
    this.age = age;
    const girl = this.girl, B = this.B;
    const leg = lerpTab(LEG, age), chub = lerpTab(CHUB, age), bf = Math.max(lerpTab(BABYFACE, age), 0.32);   // everyone keeps a touch of the baby look
    this.legK = leg;
    // reset bone scales
    for (const b of Object.values(B)) b.scale.set(1, 1, 1);
    // limbs: shorter and rounder for little ones (along the bone = y in this rig)
    const limb = (n, len, w) => { if (B[n]) B[n].scale.set(w, len, w); };
    const comp = (n, len, w) => { if (B[n]) B[n].scale.set(1 / w, 1 / len, 1 / w); };
    for (const s of ['Left', 'Right']) {
      limb(s + 'UpLeg', leg, chub); comp(s + 'Leg', 1, 1); B[s + 'Leg'].scale.set(1, leg, 1);   // knees: length only
      B[s + 'Foot'].scale.set(1 / chub, 1 / leg, 1 / chub);
      B[s + 'Foot'].scale.multiplyScalar(age < 3 ? 1.05 : 1);
      const arm = 0.84 + 0.16 * Math.min(1, (leg - 0.7) / 0.3);
      limb(s + 'Arm', arm, chub); B[s + 'ForeArm'].scale.set(1, arm, 1);
      B[s + 'Hand'].scale.set(1 / chub, 1 / arm, 1 / chub);
    }
    // belly and torso: babies are round, the elderly a little narrower in the shoulders
    const belly = age < 4 ? 1 + 0.16 * (1 - age / 4) : (age > 45 && !girl ? 1 + Math.min(0.06, (age - 45) * 0.004) : 1);
    B.Spine.scale.set(belly, age < 3 ? 0.9 : 1, belly);
    B.Spine1.scale.set(1 / belly, 1, 1 / belly);
    if (age < 12) { const sh = 0.82 + 0.18 * age / 12; B.Spine2.scale.set(sh, 1, 1); B.Neck.scale.set(1 / sh, age < 2 ? 0.6 : 1, 1); }
    // head: real head circumference vs. adult, then divided by the whole-body scale
    // measure in the bind pose at unit scale, relative to the body's own root (not the animated pose or old size)
    if (!this.rest) { this.rest = []; this.root.traverse(o => { if (o.isBone) this.rest.push([o, o.position.clone(), o.quaternion.clone()]); }); }
    const live = this.rest.map(([b]) => [b.position.clone(), b.quaternion.clone()]);
    for (const [b, p, q] of this.rest) { b.position.copy(p); b.quaternion.copy(q); }
    this.root.scale.setScalar(1);
    this.root.updateMatrixWorld(true);
    const rootY = this.root.getWorldPosition(TMP.c).y;
    const body = this.kit.bodies[this.model];
    const target = heightAt(age, girl);
    // measure the reshaped body (head at adult size first)
    const headTarget = lerpTab(HEAD, age) / 56.5 * (1 + 0.14 * THREE.MathUtils.smoothstep(age, 0.5, 4));   // heads a bit bigger than life, on purpose
    // solve: height = s * (neckTop + headLen * hs), with world head = s*hs*adultHead = headTarget*adultHead
    const top = B.HeadTop_End.getWorldPosition(TMP.a).y - rootY, headBase = B.Head.getWorldPosition(TMP.b).y - rootY;
    const headLen = top - headBase;
    // s * (headBase + headLen * hs) = target ; s * hs = headTarget  => s*headBase + headTarget*headLen = target
    const s = (target - headTarget * headLen) / headBase;
    const hs = headTarget / s;
    B.Head.scale.setScalar(hs);
    for (const e of ['LeftEye', 'RightEye']) if (B[e]) B[e].scale.setScalar(1 + 0.12 * bf);
    this.scaleK = s;
    this.root.scale.setScalar(s);
    this.rest.forEach(([b], i) => { b.position.copy(live[i][0]); b.quaternion.copy(live[i][1]); });
    this.root.updateMatrixWorld(true);
    this.H.uBaby.value = bf;
    // style of moving
    this.style = age < 0.95 ? 'crawl' : age < 3 ? 'toddle' : age >= 60 ? 'senior' : 'walk';
    this.stoop = age < 62 ? 0 : Math.min(1, (age - 62) / 30);
    // hair and skin with age, outfit by stage
    this.dress();
    this.measure();
  }

  setIndoors(v) { if (this.indoors === v) return; this.indoors = v; this.dress(); }
  dress() {
    const age = this.age, m = this.meshes;
    const stage = age < 1.2 ? 'baby' : stageOf(age);
    const pal = this.keepOutfit ? null : OUTFITS[stage][this.palette % OUTFITS[stage].length];
    const gray = THREE.MathUtils.smoothstep(age, 40, 80);
    this.H.uGray.value = gray * 0.92;
    this.H.uStubble.value = THREE.MathUtils.smoothstep(age, 14, 21);
    for (const [n, o] of Object.entries(m)) {
      const mat = o.material, base = o.userData.baseColor;
      if (/Outfit_(Top|Bottom|Footwear)|outfit_|avaturn_(look|shoes)/.test(n)) {
        if (pal) {
          const c = pal[/Top|top|look/.test(n) ? 0 : /Bottom|bottom/.test(n) ? 1 : 2];
          if (mat.map !== null) { mat.map = null; mat.needsUpdate = true; }
          mat.color.copy(c).convertSRGBToLinear(); mat.roughness = 0.92;
        } else {
          if (mat.map !== o.userData.baseMap) { mat.map = o.userData.baseMap; mat.needsUpdate = true; }
          mat.color.copy(base);
          if (age > 65) mat.color.multiplyScalar(0.92);
        }
      }
      if (/Beard/.test(n)) o.visible = age >= 17;
      if (/Hair|hair|^Mesh$/.test(n)) {
        o.visible = age >= 0.7;
        // thinner hair in infancy: hair shell pulled in close to the scalp
      }
      if (/Teeth|Tongue/.test(n)) o.visible = age > 0.6;
      if (/Glasses/.test(n)) o.visible = age >= 40;
      // nobody wears outdoor shoes in the house: socks indoors
      if (/Footwear|shoes/.test(n) && this.indoors) {
        if (mat.map !== null) { mat.map = null; mat.needsUpdate = true; }
        mat.color.copy(SOCKS[this.palette % SOCKS.length]).convertSRGBToLinear(); mat.roughness = 1; mat.metalness = 0;
      }
      if (/Skin|Body|Head/.test(mat.name) && !/Headwear|hair/.test(mat.name)) {
        // babies rosier, elderly paler
        const rosy = Math.max(0, 1 - age / 4) * 0.06, pale = THREE.MathUtils.smoothstep(age, 60, 100) * 0.06;
        mat.color.copy(base).multiply(new THREE.Color(1 + rosy - pale * 0.3, 1 - rosy * 0.4 - pale * 0.2, 1 - rosy * 0.4 + pale * 0.2));
      }
    }
  }

  // limb lengths after reshaping (for crawling)
  measure() {
    const B = this.B; this.root.updateMatrixWorld(true);
    const d = (a, b) => B[a].getWorldPosition(TMP.a).distanceTo(B[b].getWorldPosition(TMP.b));
    const s = this.obj.scale.x;
    this.len = {
      thigh: d('LeftUpLeg', 'LeftLeg') / s, shin: d('LeftLeg', 'LeftFoot') / s,
      upper: d('LeftArm', 'LeftForeArm') / s, fore: d('LeftForeArm', 'LeftHand') / s, hand: d('LeftHand', 'LeftHandMiddle1') / s,
      torso: d('Hips', 'LeftArm') / s, hipW: d('LeftUpLeg', 'RightUpLeg') / s,
    };
    this.height = heightAt(this.age, this.girl);
  }

  // ------------------------------------------------------------------ animation
  play(name, fade = 0.25, speed = 1) {
    const a = this.acts[name]; if (!a) return null;
    if (this.cur === a) { a.timeScale = speed; return a; }
    a.reset(); a.timeScale = speed; a.enabled = true; a.setEffectiveWeight(1);
    if (this.cur) a.crossFadeFrom(this.cur, fade, false);
    a.play();
    this.cur = a; this.curName = name;
    return a;
  }
  once(name, fade = 0.15, speed = 1) { const a = this.acts[name]; if (!a) return null; if (this.cur === a) { a.reset(); a.play(); return a; } return this.play(name, fade, speed); }

  // natural ground speed of the walk / run clips for this body size (so feet don't slide)
  clipSpeed(name) { const i = this.info[name]; return i ? i.speed * this.hipK * this.scaleK * this.legK : 1; }

  // Choose the base clip from what the body is doing. speed in m/s.
  locomote(speed, run, dt) {
    this.speed = speed;
    if (this.dead) return;
    if (this.sitting) { this.play(this.sitAnim || 'Sitting_Idle', 0.35); return; }
    if (this.lying || this.style === 'crawl' || this.plop) { this.play('idle', 0.3, 0.6); return; }
    if (this.activity) { this.play(this.activity, 0.3, this.activitySpeed || 1); return; }
    if (speed < 0.05) { this.play(this.age >= 4 && this.age < 60 && this.idleAlt ? this.idleAlt : 'idle', 0.35, this.style === 'senior' ? 0.8 : 1); return; }
    if (run && speed > this.clipSpeed('walk') * 1.35) {
      const name = this.age >= 60 ? 'Jog' : 'run';
      this.play(name, 0.25, speed / this.clipSpeed(name));
    } else this.play('walk', 0.25, speed / this.clipSpeed('walk'));
  }

  // rotate a bone by a world-space rotation (keeps the rest of its local pose)
  turn(b, axis, ang) {
    const q = TMP.q.setFromAxisAngle(axis, ang);
    b.parent.getWorldQuaternion(TMP.q2);
    const wq = b.getWorldQuaternion(TMP.q3);
    wq.premultiply(q);
    b.quaternion.copy(TMP.q2.invert().multiply(wq));
    b.updateMatrixWorld(true);
  }
  // swing a bone so the direction to its child points along dir (world)
  aim(b, child, dir, w = 1) {
    const p = b.getWorldPosition(TMP.a), c = child.getWorldPosition(TMP.b);
    const cur = TMP.c.subVectors(c, p).normalize();
    const q = TMP.q.setFromUnitVectors(cur, TMP.d.copy(dir).normalize());
    if (w < 1) q.slerp(TMP.q3.identity(), 1 - w);
    b.parent.getWorldQuaternion(TMP.q2);
    const wq = b.getWorldQuaternion(new THREE.Quaternion()).premultiply(q);
    b.quaternion.copy(TMP.q2.invert().multiply(wq));
    b.updateMatrixWorld(true);
  }

  update(dt) {
    this.obj.rotation.y = this.heading;
    this.mixer.update(dt);
    const B = this.B;
    // hips follow the shortened legs
    B.Hips.position.y *= this.legK;
    this.obj.updateMatrixWorld(true);
    const fwd = TMP.fwd || (TMP.fwd = V()); fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    // pitch axis: turning a bone by +angle about it bends it forward (it is the body's left-pointing axis)
    const right = TMP.right || (TMP.right = V()); right.set(Math.cos(this.heading), 0, -Math.sin(this.heading));
    // procedural layers
    if (this.dead) this.poseDead(fwd, right);
    else if (this.lying > 0.01) this.poseLying(fwd, right);
    else if (this.style === 'crawl' && !this.sitting && !this.held) this.poseCrawl(dt, fwd, right);
    else if (this.held) this.poseHeld(fwd, right);
    else {
      if (this.plop > 0) this.posePlop(fwd, right);
      else if (this.style === 'toddle') this.poseToddle(dt, fwd, right);
      if (this.style === 'senior' && !this.sitting) this.poseSenior(fwd, right);
      if (this.air > 0 || this.tuck > 0.01) this.poseJump(fwd, right);
    }
    this.headLook(right);
    this.faceUpdate(dt);
  }

  headLook(right) {
    if (!this.lookYaw && !this.lookPitch) return;
    this.turn(this.B.Neck, UP, this.lookYaw * 0.4); this.turn(this.B.Head, UP, this.lookYaw * 0.6);
    if (this.lookPitch) this.turn(this.B.Head, right, -this.lookPitch);
  }

  // hands-and-knees crawl, diagonal gait (left hand with right knee)
  poseCrawl(dt, fwd, right) {
    const B = this.B, s = this.obj.scale.x * this.scaleK, L = this.len;
    const v = this.speed;
    const stride = (L.thigh + L.shin) * 0.5;
    this.phase += dt * (v > 0.02 ? v / Math.max(0.05, stride) * Math.PI : 0);
    const ph = this.phase, moving = Math.min(1, v / 0.15);
    const sc = this.scaleK;
    const hipH = L.thigh * 0.97 + 0.012;               // knees on the floor, thigh near vertical
    const shoulderH = (L.upper + L.fore + L.hand * 0.5) * 0.98;
    const torso = L.torso;
    const pitch = Math.asin(THREE.MathUtils.clamp((shoulderH - hipH) / torso, -0.6, 0.8));
    // place hips
    this.root.updateMatrixWorld(true);
    const hipW = B.Hips.getWorldPosition(TMP.a);
    const bob = Math.abs(Math.sin(ph)) * 0.008 * moving;
    const dy = (this.obj.position.y + hipH + bob) - hipW.y;
    B.Hips.position.y += dy / (this.obj.scale.y * sc);
    this.obj.updateMatrixWorld(true);
    // torso forward to near horizontal
    this.turn(B.Hips, right, (Math.PI / 2 - pitch));
    this.turn(B.Hips, fwd, Math.sin(ph) * 0.06 * moving);
    this.turn(B.Hips, UP, Math.sin(ph) * 0.08 * moving);
    // legs: thighs down with a little swing, shins trail behind on the floor
    for (const [side, off] of [['Left', 0], ['Right', Math.PI]]) {
      const sw = Math.sin(ph + off) * 0.35 * moving;
      const lift = Math.max(0, Math.cos(ph + off)) * 0.25 * moving;
      const dThigh = TMP.e || (TMP.e = V());
      dThigh.set(0, -1, 0).addScaledVector(fwd, Math.sin(sw) + 0.1).normalize();
      this.aim(B[side + 'UpLeg'], B[side + 'Leg'], dThigh);
      const dShin = TMP.f || (TMP.f = V());
      dShin.copy(fwd).multiplyScalar(-1).addScaledVector(UP, -0.08 + lift).normalize();
      this.aim(B[side + 'Leg'], B[side + 'Foot'], dShin);
      const dFoot = TMP.g || (TMP.g = V()); dFoot.copy(fwd).multiplyScalar(-0.6).addScaledVector(UP, 0.8).normalize();
      if (B[side + 'ToeBase']) this.aim(B[side + 'Foot'], B[side + 'ToeBase'], TMP.g.set(0, 0, 0).addScaledVector(fwd, -1).addScaledVector(UP, -0.3).normalize(), 0.7);
    }
    // arms: straight down to the floor, swinging forward in turn (opposite the knee)
    for (const [side, off, sx] of [['Left', Math.PI, 1], ['Right', 0, -1]]) {
      const sw = Math.sin(ph + off) * 0.38 * moving;
      const lift = Math.max(0, Math.cos(ph + off)) * 0.22 * moving;
      const dArm = TMP.e.set(0, -1, 0).addScaledVector(fwd, Math.sin(sw) + 0.06).addScaledVector(right, sx * 0.05).normalize();
      if (B[side + 'Shoulder']) this.turn(B[side + 'Shoulder'], fwd, 0);
      this.aim(B[side + 'Arm'], B[side + 'ForeArm'], dArm);
      const dFore = TMP.f.copy(dArm).addScaledVector(fwd, lift * 0.6).addScaledVector(UP, lift * 0.3).normalize();
      this.aim(B[side + 'ForeArm'], B[side + 'Hand'], dFore);
      // palm flat on the floor, fingers forward
      this.aim(B[side + 'Hand'], B[side + 'HandMiddle1'], TMP.g.copy(fwd).addScaledVector(UP, -0.15 - lift).normalize(), 0.9);
    }
    // head up to look ahead
    this.aim(B.Neck, B.Head, TMP.e.copy(fwd).multiplyScalar(0.55).addScaledVector(UP, 1).normalize(), 0.9);
    this.aim(B.Head, B.HeadTop_End, TMP.e.copy(UP).addScaledVector(fwd, -0.12).normalize(), 0.9);
  }

  // toddler: wide stance, arms up in "high guard", side-to-side lurch
  poseToddle(dt, fwd, right) {
    const B = this.B, mv = Math.min(1, this.speed / 0.3);
    this.phase += dt * (this.speed > 0.02 ? 7 : 1.5);
    const g = 1 - Math.min(1, (this.age - 1) / 2) * 0.6;    // younger = more guarded
    this.turn(B.Hips, fwd, Math.sin(this.phase) * 0.07 * mv * g);
    for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
      this.turn(B[side + 'UpLeg'], fwd, -sx * 0.1 * g);
      this.turn(B[side + 'Arm'], fwd, -sx * (0.55 * g * (0.4 + 0.6 * mv)));
      this.turn(B[side + 'ForeArm'], right, 0.5 * g);
    }
    this.turn(B.Spine, right, 0.06 * g);
  }

  // sat down on the bottom (a toddler's tumble)
  posePlop(fwd, right) {
    const B = this.B, k = Math.min(1, this.plop), sc = this.scaleK;
    this.root.updateMatrixWorld(true);
    const hipW = B.Hips.getWorldPosition(TMP.a);
    const want = this.obj.position.y + 0.07 * sc + (1 - k) * (hipW.y - this.obj.position.y - 0.07 * sc);
    B.Hips.position.y += (want - hipW.y) / (this.obj.scale.y * sc);
    this.obj.updateMatrixWorld(true);
    for (const side of ['Left', 'Right']) {
      this.aim(B[side + 'UpLeg'], B[side + 'Leg'], TMP.e.copy(fwd).addScaledVector(UP, -0.05).addScaledVector(right, side === 'Left' ? -0.3 : 0.3).normalize(), k);
      this.aim(B[side + 'Leg'], B[side + 'Foot'], TMP.e.copy(fwd).addScaledVector(UP, -0.2).normalize(), k);
      this.aim(B[side + 'Arm'], B[side + 'ForeArm'], TMP.e.set(0, -1, 0).addScaledVector(fwd, 0.4).normalize(), k * 0.7);
    }
    this.turn(B.Spine, right, 0.1 * k);
  }

  poseSenior(fwd, right) {
    const B = this.B, k = this.stoop;
    this.turn(B.Spine1, right, 0.12 * k); this.turn(B.Spine2, right, 0.14 * k);
    this.turn(B.Neck, right, -0.12 * k); this.turn(B.Head, right, -0.1 * k);
    for (const s of ['Left', 'Right']) { this.turn(B[s + 'Leg'], right, -0.0); this.turn(B[s + 'UpLeg'], right, 0.08 * k); this.turn(B[s + 'Leg'], right, -0.12 * k); }
  }

  poseJump(fwd, right) {
    const B = this.B, t = this.tuck;
    for (const s of ['Left', 'Right']) {
      this.turn(B[s + 'UpLeg'], right, 0.55 * t);
      this.turn(B[s + 'Leg'], right, -1.0 * t);
      this.turn(B[s + 'Arm'], right, 0.5 * t);
    }
    this.turn(B.Spine, right, 0.12 * t);
  }

  // asleep on the back in a bed / crib
  poseLying(fwd, right) {
    const B = this.B, k = this.lying;
    this.turn(B.Hips, right, -Math.PI / 2 * k);
    for (const s of ['Left', 'Right']) {
      this.turn(B[s + 'Arm'], fwd, (s === 'Left' ? 1 : -1) * 0.6 * k);
      this.turn(B[s + 'UpLeg'], right, 0.05 * k);
    }
    this.turn(B.Head, fwd, 0.25 * k);
  }

  poseDead(fwd, right) { this.lying = 1; this.poseLying(fwd, right); }

  // held in an adult's arms: legs tucked, arms around the neck
  poseHeld(fwd, right) {
    const B = this.B;
    for (const s of ['Left', 'Right']) {
      this.aim(B[s + 'UpLeg'], B[s + 'Leg'], TMP.e.copy(fwd).addScaledVector(UP, -0.4).normalize(), 1);
      this.aim(B[s + 'Leg'], B[s + 'Foot'], TMP.e.set(0, -1, 0).addScaledVector(fwd, 0.1).normalize(), 1);
      this.aim(B[s + 'Arm'], B[s + 'ForeArm'], TMP.e.copy(fwd).addScaledVector(UP, 0.2).normalize(), 0.8);
    }
  }

  faceUpdate(dt) {
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blink = 1; this.blinkT = 2 + Math.random() * 4; }
    this.blink = Math.max(0, this.blink - dt * 7);
    const bl = this.dead || this.lying > 0.6 ? 1 : this.blink > 0.5 ? (1 - this.blink) * 2 : this.blink * 2;
    const f = this.face;
    for (const o of this.morphs) {
      const d = o.morphTargetDictionary, inf = o.morphTargetInfluences;
      const set = (k, v) => { const i = d[k]; if (i !== undefined) inf[i] = v; };
      set('eyeBlinkLeft', bl); set('eyeBlinkRight', bl);
      set('mouthSmile', f.smile); set('mouthSmileLeft', f.smile); set('mouthSmileRight', f.smile);
      set('mouthFrownLeft', f.cry); set('mouthFrownRight', f.cry); set('browInnerUp', f.cry * 0.9);
      set('eyeSquintLeft', f.cry * 0.6); set('eyeSquintRight', f.cry * 0.6);
      set('mouthOpen', Math.max(f.mouth, f.cry * 0.6)); set('jawOpen', Math.max(f.mouth, f.cry * 0.5) * 0.6);
    }
  }
}
