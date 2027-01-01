// Mine a Mountain — the miner. HUMAN's realistic body and motion capture, re-dressed for the job:
// hi-vis jacket with reflective tape, canvas work trousers, leather boots, a hard hat with a headlamp,
// and a pickaxe in hand (swapped when you buy a better one).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { retarget, analyse, boneMap } from './rig.js';
import { PICK } from './items.js';

const loader = new GLTFLoader();
const load = url => new Promise((res, rej) => loader.load(url, res, undefined, rej));
const MOVES = ['Chop_Tree', 'Idle_A', 'PickUp_Table', 'Fixing_Kneeling', 'Yes', 'Interact', 'Sprint', 'Jump_air', 'Jump_Land', 'Hit_Knockback', 'Idle_Lantern', 'Dance_Simple', 'Farm_Harvest', 'ClimbUp_1m_RM'];

export async function loadMiner(onProgress = () => {}) {
  const [gltf, motion, moves] = await Promise.all([load('models/human.glb'), load('models/motion.glb'), load('models/human-base-animations.glb')]);
  onProgress(0.5);
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const B = boneMap(root);
  const restFootY = B.LeftFoot.getWorldPosition(new THREE.Vector3()).y;
  const rest = []; root.traverse(o => rest.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
  const clips = retarget(motion.scene, motion.animations.filter(a => ['idle', 'walk', 'run'].includes(a.name)), root);
  const info = {};
  const inPlace = (clip, floorErr) => {
    const tr = clip.tracks.find(t => t.name.endsWith('.position'));
    for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= floorErr;
    const x0 = tr.values[0], z0 = tr.values[2];
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; }
  };
  for (const n of ['idle', 'walk', 'run']) { info[n] = analyse(root, clips[n], restFootY); inPlace(clips[n], info[n].floorErr); }
  const ac = retarget(moves.scene, moves.animations.filter(a => MOVES.includes(a.name)), root);
  {
    const ref = clips.idle.tracks.find(t => t.name.endsWith('.position')).values;
    const ja = analyse(root, ac.Idle_A, restFootY);
    const iv = ac.Idle_A.tracks.find(t => t.name.endsWith('.position')).values;
    const dx = ref[0] - iv[0], dy = -ja.floorErr, dz = ref[2] - iv[2];
    for (const c of Object.values(ac)) {
      const tr = c.tracks.find(t => t.name.endsWith('.position'));
      for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] += dx; tr.values[i + 1] += dy; tr.values[i + 2] += dz; }
    }
    // the swing and the run should stay on the spot (the brain moves the body)
    for (const n of ['Chop_Tree', 'Sprint', 'Farm_Harvest', 'ClimbUp_1m_RM']) if (ac[n]) { const tr = ac[n].tracks.find(t => t.name.endsWith('.position')); const x0 = tr.values[0], z0 = tr.values[2]; for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; } }
  }
  for (const [o, p, q, sc] of rest) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc); }
  root.updateMatrixWorld(true);
  onProgress(1);
  return { root, clips: { ...clips, ...ac }, info, B };
}

// ------------------------------------------------------------------ clothing
function hiVis(mat) {
  mat.color = new THREE.Color(1.0, 0.36, 0.05);
  mat.roughness = 0.75;
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float yb = vBind.y;
        float lum = dot(diffuseColor.rgb / max(vec3(0.001), diffuse), vec3(0.3, 0.59, 0.11));
        float shirt = step(abs(vBind.x), 0.012 + max(0.0, yb - 0.98) * 0.22) * step(0.04, vBind.z) * step(0.98, yb);
        diffuseColor.rgb = mix(vec3(1.0, 0.25, 0.015), vec3(0.16, 0.17, 0.19), shirt) * (0.38 + lum * 0.75);
        float tape = (step(abs(yb - 1.19), 0.022) + step(abs(yb - 1.05), 0.022)) * (1.0 - shirt);
        tape += step(abs(abs(vBind.x) - 0.1), 0.018) * step(1.0, yb) * (1.0 - shirt);   // braces over the shoulders
        tape = clamp(tape, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.8, 0.82), tape);
        if (vBind.y < 0.9) discard;   // no tailcoat on a mountain`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.25, tape);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.6, tape);');
  };
  mat.customProgramCacheKey = () => 'hivis';
  mat.needsUpdate = true;
}

function hardHat() {
  const g = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.32, metalness: 0.0 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.118, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), yellow);
  dome.scale.set(1.0, 0.92, 1.16);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.25), yellow); ridge.position.set(0, 0.105, 0.0); ridge.rotation.x = 0;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.152, 0.012, 32), yellow);
  brim.scale.set(0.93, 1, 1.18); brim.position.set(0, -0.004, 0.022);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.119, 0.121, 0.025, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7, side: THREE.DoubleSide }));
  band.scale.set(1, 1, 1.16); band.position.y = 0.012;
  // headlamp
  const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.04, 16), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4, metalness: 0.6 }));
  lampBody.rotation.x = Math.PI / 2; lampBody.position.set(0, 0.045, 0.138);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.022, 16), new THREE.MeshBasicMaterial({ color: 0xfff6dd }));
  lens.position.set(0, 0.045, 0.159);
  g.add(dome, brim, band, lampBody, lens);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  return { group: g, lens };
}

// a pickaxe built along +Y (handle) with the head at the top, pointing along +Z
export function pickaxeModel(id) {
  const P = PICK[id] || PICK.rusty;
  const g = new THREE.Group();
  const handleMat = new THREE.MeshStandardMaterial({ color: P.handle, roughness: id === 'rusty' ? 0.9 : 0.6 });
  const headMat = new THREE.MeshStandardMaterial({ color: P.head, roughness: id === 'rusty' ? 0.85 : 0.3, metalness: id === 'rusty' ? 0.4 : 0.9 });
  if (id === 'hammer') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.45, 18), headMat); body.position.y = 0.1;
    const fins = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.2, 18, 1, false), new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.5, metalness: 0.7 })); fins.position.y = 0.18;
    const bit = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.006, 0.35, 10), new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 1, roughness: 0.25 })); bit.position.y = -0.27;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 10), handleMat); bar.rotation.z = Math.PI / 2; bar.position.y = 0.38;
    const gripL = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 })); gripL.rotation.z = Math.PI / 2; gripL.position.set(-0.2, 0.38, 0);
    const gripR = gripL.clone(); gripR.position.x = 0.2;
    g.add(body, fins, bit, bar, gripL, gripR);
    g.userData.tip = new THREE.Vector3(0, -0.45, 0);
    g.userData.hammer = true;
  } else {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.86, 10), handleMat);
    handle.position.y = 0.43 - 0.15;
    // the head: a bent, tapered bar — pointed pick on one side, chisel on the other
    const hg = new THREE.CylinderGeometry(0.024, 0.024, 0.62, 10, 24);
    const p = hg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = y / 0.31;                           // -1..1 along the head: +1 = pick point, -1 = chisel
      let cx = x, cz = z;
      if (t > 0) { const k = 1 - Math.pow(t, 1.3) * 0.9; cx *= k; cz *= k; }
      else { cx *= 1 - Math.pow(-t, 1.2) * 0.6; cz *= 1 + (-t) * 0.7; }
      const ang = t * 0.42, R = 0.75, rr = R + cx;   // bent so both ends droop toward the handle
      p.setXYZ(i, cz, rr * Math.cos(ang) - R, rr * Math.sin(ang));
    }
    hg.computeVertexNormals();
    const head = new THREE.Mesh(hg, headMat);
    head.position.y = 0.72;
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.07), headMat); eye.position.y = 0.72;
    g.add(handle, head, eye);
    g.userData.tip = new THREE.Vector3(0, 0.62, 0.3);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

const PV = { h: new THREE.Vector3(), m: new THREE.Vector3(), i: new THREE.Vector3(), p: new THREE.Vector3(), f: new THREE.Vector3(), u: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), g: new THREE.Vector3() };
const PM = new THREE.Matrix4();

export class Miner {
  constructor(kit, scene) {
    this.kit = kit;
    this.root = kit.root;
    this.B = kit.B;
    this.obj = new THREE.Group();
    this.obj.add(this.root);
    scene.add(this.obj);
    this.root.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      const n = o.material.name;
      if (/Headwear/.test(n)) { o.visible = false; return; }
      o.material = o.material.clone();
      if (/Outfit_Top/.test(n)) hiVis(o.material);
      if (/Outfit_Bottom/.test(n)) { o.material.color.setRGB(0.32, 0.27, 0.2); o.material.roughness = 0.95; }
      if (/Footwear/.test(n)) { o.material.color.setRGB(0.42, 0.25, 0.13); o.material.roughness = 0.7; }
      if (/Beard/.test(n)) o.material.color.setRGB(0.55, 0.33, 0.2);
      if (/Skin|Body/.test(n)) o.material.color.setRGB(0.92, 0.84, 0.78);   // a bit of dust and sun
    });
    // hard hat on the head
    const hat = hardHat();
    this.hat = hat.group;
    this.B.Head.add(this.hat);
    this.hat.position.set(0, 0.088, 0.02);
    this.hat.rotation.x = -0.1;
    this.hat.scale.setScalar(1.13);
    // headlamp light
    this.lamp = new THREE.SpotLight(0xfff0d8, 0, 26, 0.52, 0.55, 1.4);
    this.lamp.castShadow = true;
    this.lamp.shadow.mapSize.set(512, 512); this.lamp.shadow.bias = -0.002; this.lamp.shadow.camera.near = 0.2;
    this.lamp.position.set(0, 0.05, 0.17);
    this.hat.add(this.lamp);
    this.lampTarget = new THREE.Object3D(); this.lampTarget.position.set(0, -0.6, 3); this.hat.add(this.lampTarget);
    this.lamp.target = this.lampTarget;
    this.lens = hat.lens;
    // pickaxe
    this.pick = null;
    this.setPick('rusty');
    // animation
    this.mixer = new THREE.AnimationMixer(this.root);
    this.acts = {};
    for (const [n, c] of Object.entries(kit.clips)) this.acts[n] = this.mixer.clipAction(c);
    for (const n of ['Chop_Tree', 'PickUp_Table', 'Yes', 'Interact', 'Hit_Knockback', 'Jump_Land', 'Farm_Harvest']) if (this.acts[n]) { this.acts[n].setLoop(THREE.LoopOnce); this.acts[n].clampWhenFinished = true; }
    this.cur = null;
    this.play('idle', 0);
    this.heading = 0;
    this.pos = this.obj.position;
    this.phase = 0;
    this.measureSwing();
  }
  setPick(id) {
    if (this.pick) this.pick.parent.remove(this.pick);
    this.pickId = id;
    this.pick = pickaxeModel(id);
    this.obj.add(this.pick);
    this.pick.matrixAutoUpdate = false;
  }
  // the pick follows the fist: handle runs through the fist (head on the thumb side), point aims along the forearm
  placePick() {
    const B = this.B, v = PV;
    this.root.updateMatrixWorld(true);
    const hand = B.RightHand.getWorldPosition(v.h), mid = B.RightHandMiddle1.getWorldPosition(v.m);
    const ix = B.RightHandIndex1.getWorldPosition(v.i), pk = B.RightHandPinky1.getWorldPosition(v.p), fa = B.RightForeArm.getWorldPosition(v.f);
    const up = v.u.subVectors(ix, pk).normalize();
    const fore = v.a.subVectors(hand, fa).normalize();
    const fwd = v.b.copy(fore).addScaledVector(up, -fore.dot(up)).normalize();
    const side = v.c.crossVectors(up, fwd);
    const grip = v.g.copy(hand).lerp(mid, 0.75).addScaledVector(side, 0.0);
    const M = PM.makeBasis(side, up, fwd).setPosition(grip);
    this.pick.matrix.copy(this.obj.matrixWorld).invert().multiply(M);
    this.pick.matrixWorldNeedsUpdate = true;
  }
  play(name, fade = 0.22, speed = 1) {
    const a = this.acts[name]; if (!a) return null;
    if (this.cur === a) { a.timeScale = speed; return a; }
    a.reset(); a.timeScale = speed; a.enabled = true; a.setEffectiveWeight(1);
    if (this.cur) a.crossFadeFrom(this.cur, fade, false); else a.play();
    a.play();
    this.cur = a; this.curName = name;
    return a;
  }
  restart(name, fade = 0.12, speed = 1) {
    const a = this.acts[name]; if (!a) return null;
    if (this.cur === a) { a.reset(); a.timeScale = speed; a.play(); return a; }
    return this.play(name, fade, speed);
  }
  get swingDur() { return this.kit.clips.Chop_Tree.duration; }
  update(dt) {
    this.obj.rotation.y = this.heading;
    this.mixer.update(dt);
    this.obj.updateMatrixWorld(true);
    this.placePick();
  }
  // when in the swing does the point hit? (lowest, fastest moment of the tip, measured once)
  measureSwing() {
    const a = this.play('Chop_Tree', 0), d = this.swingDur;
    let best = 1e9, bt = 0.3, prev = null, vmax = 0;
    for (let i = 0; i <= 60; i++) {
      a.time = i / 60 * d; this.mixer.update(0); this.obj.updateMatrixWorld(true); this.placePick();
      this.pick.updateMatrixWorld(true);
      const p = this.tip(new THREE.Vector3());
      if (prev) { const sp = prev.y - p.y; if (sp > vmax) { vmax = sp; bt = i / 60; } }
      prev = p;
    }
    this.impact = Math.min(0.9, bt + 0.04);
    this.play('idle', 0);
  }
  // world position of the pick tip (for sparks)
  tip(out = new THREE.Vector3()) { return this.pick.localToWorld(out.copy(this.pick.userData.tip)); }
}
