// Mountain-Of-Death? — the people: you are HUMAN's man (same model, same motion capture, same rig).
// The sniper is a copy of the same body in dark clothes with a rifle.
// Locomotion = captured run / sprint blended by speed with one shared stride phase (feet stay planted),
// plus captured one-shots on top: jump (start / air / land), slide, getting hit, dying, aiming, shooting.
import * as THREE from 'three';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { retarget, analyse, boneMap } from './rig.js';

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

const MOVES = ['Idle_A', 'Sprint', 'Jump_Start', 'Jump_air', 'Jump_Land', 'Slide_Start', 'Slide', 'Slide_Exit',
  'Hit_Chest', 'Hit_Knockback', 'Death_D', 'Pistol_Aim_Neutral', 'Pistol_Shoot', 'Idle_ShakeOff'];

export function prepare(gltf, motion, moves) {
  const root = gltf.scene;
  root.traverse(o => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.material && o.material.map) o.material.map.anisotropy = 8; }
  });
  root.updateMatrixWorld(true);
  const B = boneMap(root);
  const restFootY = B.LeftFoot.getWorldPosition(new THREE.Vector3()).y;
  const clips = retarget(motion.scene, motion.animations.filter(a => ['idle', 'walk', 'run'].includes(a.name)), root);
  const ac = retarget(moves.scene, moves.animations.filter(a => MOVES.includes(a.name)), root);
  const info = {};
  const inPlace = (c, n) => {   // feet on the floor, hips locked over the spot (the code moves the body)
    info[n] = analyse(root, c, restFootY);
    const tr = c.tracks.find(t => t.name.endsWith('.position'));
    for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= info[n].floorErr;
    const x0 = tr.values[0], z0 = tr.values[2];
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; }
  };
  for (const n of ['idle', 'walk', 'run']) inPlace(clips[n], n);
  // the second library comes from another skeleton: line its hips up with the run clips'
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
  inPlace(ac.Sprint, 'sprint');
  // one-shots that travel (knockback, death) are kept roughly in place too, so the body stays on the trail
  for (const n of ['Hit_Knockback', 'Death_D', 'Slide', 'Slide_Start', 'Slide_Exit']) {
    const tr = ac[n].tracks.find(t => t.name.endsWith('.position'));
    const x0 = tr.values[0], z0 = tr.values[2];
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0 + (tr.values[i] - x0) * 0.25; tr.values[i + 2] = z0 + (tr.values[i + 2] - z0) * 0.25; }
  }
  return { root, clips: { ...clips, ...ac }, info };
}

// ---------------------------------------------------------------- one animated person
export class Body {
  constructor(kind, root) {
    this.kind = kind;
    this.root = root;
    this.pivot = new THREE.Group();
    this.pivot.add(root);
    this.B = boneMap(root);
    this.mixer = new THREE.AnimationMixer(root);
    this.mixer.timeScale = 0;   // all clip times are driven by hand
    this.A = {};
    for (const [n, c] of Object.entries(kind.clips)) { const a = this.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); this.A[n] = a; }
    this.phase = 0;
    this.vr = kind.info.run.speed; this.vs = Math.max(kind.info.sprint.speed, this.vr * 1.25);
    this.offR = kind.info.run.strike / kind.info.run.duration;
    this.offS = kind.info.sprint.strike / kind.info.sprint.duration;
    this.oneShot = null;      // { name, t, w, hold }
    this.lastStep = 0;
  }
  dur(n) { return this.A[n].getClip().duration; }
  play(name, { hold = false, weight = 1 } = {}) { this.oneShot = { name, t: 0, w: weight, hold }; }

  // speed: m/s along the ground. layers: { air, airT, land, slide, slideT, aim, aimT, shoot }
  update(dt, speed, L = {}) {
    const A = this.A;
    for (const a of Object.values(A)) a.setEffectiveWeight(0);
    // locomotion: run <-> sprint, one stride phase, cadence matched to the real speed
    const b = smooth(this.vr * 0.95, this.vs, speed);
    const cyc = lerp(this.vr * this.kind.info.run.duration, this.vs * this.kind.info.sprint.duration, b);
    const moving = speed > 0.3;
    if (!L.air) this.phase = (this.phase + (moving ? speed / cyc : 0) * dt) % 1;
    A.run.time = ((this.phase + this.offR) % 1) * this.dur('run');
    A.Sprint.time = ((this.phase + this.offS) % 1) * this.dur('Sprint');
    const idleW = 1 - smooth(0.05, 1.2, speed);
    A.idle.time = (A.idle.time + dt) % this.dur('idle');
    let rest = 1;
    const put = (n, w, t) => { if (w <= 0.001) return; w = Math.min(w, rest); A[n].setEffectiveWeight(w); if (t !== undefined) A[n].time = clamp(t, 0, this.dur(n) - 1e-3); rest -= w; };

    if (this.oneShot) {
      const o = this.oneShot; o.t += dt;
      const d = this.dur(o.name), done = o.t >= d;
      if (done && !o.hold) this.oneShot = null;
      else {
        const fade = o.hold ? 1 : Math.min(smooth(0, 0.08, o.t), 1 - smooth(d - 0.18, d, o.t));
        put(o.name, o.w * fade, Math.min(o.t, d - 1e-3));
      }
    }
    if (L.aim) {
      put('Pistol_Aim_Neutral', L.aim, this.dur('Pistol_Aim_Neutral') * 0.5);
    }
    if (L.slide) {
      const t = L.slideT, ds = this.dur('Slide_Start');
      if (t < ds) put('Slide_Start', L.slide, t); else put('Slide', L.slide, (t - ds) % this.dur('Slide'));
    }
    if (L.air) {
      put('Jump_air', 0.78, (L.airT * 0.8) % this.dur('Jump_air'));
    }
    if (L.land) put('Jump_Land', L.land, L.landT);
    // whatever weight is left goes to the legs
    const loco = rest;
    put('idle', loco * idleW);
    const lw = rest;
    if (lw > 0) { A.run.setEffectiveWeight(lw * (1 - b)); A.Sprint.setEffectiveWeight(lw * b); }
    this.mixer.update(0);
    // footstep detection (phase crosses 0 or 0.5)
    const st = Math.floor(this.phase * 2);
    const stepped = st !== this.lastStep && moving && !L.air && !(L.slide > 0.5);
    this.lastStep = st;
    return stepped;
  }
}

// ---------------------------------------------------------------- the sniper's kit
export function dressSniper(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    const n = (o.name + ' ' + (o.material.name || '')).toLowerCase();
    if (n.includes('outfit_top')) o.material.color.setRGB(0.20, 0.22, 0.16);         // olive combat jacket
    else if (n.includes('outfit_bottom')) o.material.color.setRGB(0.16, 0.17, 0.13);
    else if (n.includes('footwear')) o.material.color.setRGB(0.08, 0.08, 0.08);
    else if (n.includes('hair') || n.includes('beard')) o.material.color.setRGB(0.25, 0.22, 0.2);
  });
  const B = boneMap(root);
  // knitted black cap pulled low
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.105, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.95 }));
  cap.castShadow = true;
  B.Head.add(cap);
  // fit the cap to the head: find the head's top in bone space
  root.updateMatrixWorld(true);
  const hw = B.Head.getWorldPosition(new THREE.Vector3());
  let top = hw.y + 0.2;
  root.traverse(o => {
    if (!o.isSkinnedMesh || !/head|hair/i.test(o.name)) return;
    const v = new THREE.Vector3(), p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 7) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); top = Math.max(top - 0.0, v.y > top ? v.y : top); }
  });
  const local = B.Head.worldToLocal(new THREE.Vector3(hw.x, top - 0.075, hw.z));
  cap.position.copy(local);
  cap.quaternion.copy(B.Head.getWorldQuaternion(new THREE.Quaternion()).invert());   // upright in world at bind pose
  cap.scale.set(1.05, 1.0, 1.12);
  return makeRifle();
}

function makeRifle() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.35, metalness: 0.85 });
  const stock = new THREE.MeshStandardMaterial({ color: 0x2c3022, roughness: 0.6 });
  const add = (geo, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; g.add(o); return o; };
  add(new THREE.CylinderGeometry(0.012, 0.014, 0.75, 10), metal, 0, 0.02, 0.62, Math.PI / 2);   // barrel (points +z)
  add(new THREE.BoxGeometry(0.06, 0.09, 0.5), stock, 0, 0, 0.1);
  add(new THREE.BoxGeometry(0.045, 0.14, 0.24), stock, 0, -0.03, -0.24);
  add(new THREE.CylinderGeometry(0.024, 0.024, 0.3, 12), metal, 0, 0.085, 0.16, Math.PI / 2); // scope
  add(new THREE.BoxGeometry(0.03, 0.1, 0.05), metal, 0, -0.07, 0.12);                          // magazine
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, 1.0); g.add(muzzle);
  g.userData.muzzle = muzzle;
  return g;
}

export function cloneKind(kind) {
  const root = skClone(kind.root);
  return { ...kind, root };
}
