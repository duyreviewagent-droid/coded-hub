// The visible person, posed every frame from the ragdoll's particles.
// Tapered limbs with ball joints, lathe-built torso and hips, sneakers, jeans, a T-shirt and a face.
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../three/addons/geometries/RoundedBoxGeometry.js';
import { PI, Reg } from './data.js';
import { pbr, srgb } from './world.js';
import { fabric } from './textures.js';
import { smoothstep } from './util.js';

const SKIN = [0.87, 0.66, 0.53], BRUISE = [0.36, 0.2, 0.34], BLOOD = [0.4, 0.04, 0.05];
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function fabricMat(c, seed, weave, rough) {
  const t = new THREE.CanvasTexture(fabric(c, seed, weave));
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return new THREE.MeshStandardMaterial({ map: t, roughness: rough, metalness: 0 });
}

/// Solid of revolution with elliptical rings [y, halfWidth, halfDepth], bottom to top, capped.
function lathe(rings, segments = 28) {
  const v = [], idx = [];
  rings.forEach(([y, w, d]) => {
    for (let s = 0; s <= segments; s++) { const a = s / segments * 2 * Math.PI; v.push([Math.cos(a) * w, y, Math.sin(a) * d]); }
  });
  const row = segments + 1;
  for (let r = 0; r < rings.length - 1; r++) for (let s = 0; s < segments; s++) {
    const a = r * row + s, b = a + 1, c = (r + 1) * row + s, e = c + 1;
    idx.push(a, c, b, b, c, e);
  }
  for (const [ri, up] of [[0, false], [rings.length - 1, true]]) {
    const ci = v.length;
    v.push([0, rings[ri][0], 0]);
    for (let s = 0; s < segments; s++) { const a = ri * row + s, b = a + 1; if (up) idx.push(ci, b, a); else idx.push(ci, a, b); }
  }
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const t0 = v[idx[0]], t1 = v[idx[1]], t2 = v[idx[2]];
  const fn = cross(sub(t1, t0), sub(t2, t0));
  const mid = [(t0[0] + t1[0] + t2[0]) / 3, 0, (t0[2] + t1[2] + t2[2]) / 3];
  if (fn[0] * mid[0] + fn[2] * mid[2] < 0) for (let k = 0; k < idx.length; k += 3) { const tmp = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = tmp; }
  const n = v.map(() => [0, 0, 0]);
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k], b = idx[k + 1], c = idx[k + 2];
    const f = cross(sub(v[b], v[a]), sub(v[c], v[a]));
    for (const q of [a, b, c]) { n[q][0] += f[0]; n[q][1] += f[1]; n[q][2] += f[2]; }
  }
  for (let r = 0; r < rings.length; r++) {
    const A = n[r * row], B = n[r * row + segments];
    const s = [A[0] + B[0], A[1] + B[1], A[2] + B[2]];
    n[r * row] = s; n[r * row + segments] = s.slice();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n.map((q) => { const l = Math.hypot(q[0], q[1], q[2]); return l > 1e-9 ? [q[0] / l, q[1] / l, q[2] / l] : [0, 1, 0]; }).flat(), 3));
  g.setIndex(idx);
  return g;
}

const UP = new THREE.Vector3(0, 1, 0);
const tmpV = new THREE.Vector3(), tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const V = (a) => tmpV.set(a[0], a[1], a[2]);

export class BodyView {
  constructor(scene) {
    this.root = new THREE.Group();
    scene.add(this.root);
    this.head = new THREE.Group(); this.chest = new THREE.Group(); this.hips = new THREE.Group();
    this.jetpack = new THREE.Group();
    this.limbs = []; this.joints = []; this.feet = []; this.hands = [];
    this.skinByRegion = new Map();
    const shirt = fabricMat([0.78, 0.16, 0.12], 3, 0.02, 0.9);
    const jeans = fabricMat([0.2, 0.3, 0.5], 5, 0.07, 0.85);
    const shoe = pbr([0.16, 0.16, 0.18], 0.5), sole = pbr([0.92, 0.92, 0.9], 0.7), hairM = pbr([0.2, 0.12, 0.07], 0.75);
    const headSkin = this.skinMat(Reg.skull);
    this.skinByRegion.set(Reg.jaw, [headSkin]);
    const mesh = (geo, mat, parent, pos, scale, rot) => {
      const m = new THREE.Mesh(geo, mat);
      if (pos) m.position.set(pos[0], pos[1], pos[2]);
      if (scale) m.scale.set(scale[0], scale[1], scale[2]);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      parent.add(m);
      return m;
    };
    const sph = (r, seg = 24) => new THREE.SphereGeometry(r, seg, Math.max(8, seg >> 1));
    const box = (w, h, d, c) => new RoundedBoxGeometry(w, h, d, 2, Math.min(c, w / 2, h / 2, d / 2));
    const capsule = (r, h) => new THREE.CapsuleGeometry(r, Math.max(0.001, h - 2 * r), 4, 12);

    // ---- head
    mesh(sph(0.1, 36), headSkin, this.head, null, [0.92, 1.1, 1.02]);
    mesh(sph(0.07), headSkin, this.head, [0, -0.05, 0.025], [0.95, 0.85, 1]);
    const eyeW = pbr([0.95, 0.94, 0.9], 0.25), iris = pbr([0.25, 0.4, 0.55], 0.2), pupil = pbr([0.02, 0.02, 0.03], 0.1), brow = pbr([0.18, 0.11, 0.07], 0.9);
    for (const s of [-1, 1]) {
      const e = mesh(sph(0.017, 14), eyeW, this.head, [s * 0.037, 0.018, 0.085]);
      const ir = mesh(sph(0.009, 10), iris, e, [0, 0, 0.012]);
      mesh(sph(0.0045, 8), pupil, ir, [0, 0, 0.007]);
      mesh(sph(0.019, 14), headSkin, this.head, [s * 0.037, 0.026, 0.082], [1.05, 0.55, 1]);
      mesh(box(0.034, 0.007, 0.01, 0.003), brow, this.head, [s * 0.037, 0.045, 0.092], null, [0, 0, -s * 0.12]);
      mesh(sph(0.024, 14), headSkin, this.head, [s * 0.093, 0.005, -0.005], [0.4, 1, 0.75]);
    }
    mesh(new THREE.CylinderGeometry(0.006, 0.017, 0.045, 12), headSkin, this.head, [0, -0.005, 0.1], null, [-0.35, 0, 0]);
    mesh(sph(0.012, 12), headSkin, this.head, [0, -0.024, 0.107]);
    mesh(capsule(0.007, 0.04), pbr([0.62, 0.33, 0.32], 0.5), this.head, [0, -0.055, 0.088], null, [0, 0, Math.PI / 2]);
    mesh(sph(0.106, 30), hairM, this.head, [0, 0.03, -0.012], [0.96, 0.95, 1.04]);
    mesh(capsule(0.025, 0.17), hairM, this.head, [0, 0.085, 0.055], [1, 1, 0.7], [0, 0, Math.PI / 2]);

    // ---- torso and hips
    mesh(lathe([[-0.2, 0.135, 0.095], [-0.12, 0.14, 0.105], [-0.03, 0.155, 0.115], [0.06, 0.17, 0.12], [0.13, 0.18, 0.11],
      [0.17, 0.175, 0.095], [0.2, 0.14, 0.075], [0.225, 0.07, 0.055], [0.235, 0.05, 0.045]]), shirt, this.chest);
    mesh(lathe([[-0.13, 0.12, 0.085], [-0.08, 0.165, 0.11], [-0.02, 0.17, 0.115], [0.05, 0.155, 0.1], [0.11, 0.14, 0.095]]), jeans, this.hips);
    mesh(lathe([[0.075, 0.152, 0.101], [0.105, 0.147, 0.099]]), pbr([0.18, 0.1, 0.06], 0.5), this.hips);
    mesh(box(0.035, 0.026, 0.006, 0.003), pbr([0.75, 0.7, 0.55], 0.3, 1), this.hips, [0, 0.09, 0.1]);
    this.root.add(this.head, this.chest, this.hips);
    // jetpack: two tanks on the back with nozzles
    const metal = pbr([0.7, 0.72, 0.75], 0.3, 1), redM = pbr([0.8, 0.12, 0.1], 0.4);
    for (const s of [-1, 1]) {
      mesh(capsule(0.07, 0.42), redM, this.jetpack, [s * 0.08, 0.02, -0.19]);
      mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.09, 14), metal, this.jetpack, [s * 0.08, -0.22, -0.19]);
    }
    mesh(box(0.3, 0.05, 0.04, 0.01), metal, this.jetpack, [0, 0.1, -0.16]);
    this.jetpack.visible = false;
    this.chest.add(this.jetpack);

    // ---- limbs
    const limb = (a, b, r0, r1, m, from = 0, to = 1) => {
      const n = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 1, 20, 1), m);
      this.root.add(n);
      this.limbs.push({ node: n, a, b, from, to });
    };
    const joint = (i, r, m) => {
      const n = new THREE.Mesh(sph(r, 18), m);
      this.root.add(n);
      this.joints.push({ node: n, i });
    };
    limb(PI.neck, PI.head, 0.05, 0.043, this.skinMat(Reg.neck), -0.1, 0.55);
    for (const [L, sh, el, ha, hip, kn, an] of [[true, PI.lSh, PI.lEl, PI.lHa, PI.lHip, PI.lKn, PI.lAn], [false, PI.rSh, PI.rEl, PI.rHa, PI.rHip, PI.rKn, PI.rAn]]) {
      const armSkin = this.skinMat(L ? Reg.lHum : Reg.rHum), foreSkin = this.skinMat(L ? Reg.lFore : Reg.rFore);
      limb(sh, el, 0.052, 0.041, armSkin);
      limb(sh, el, 0.064, 0.056, shirt, -0.05, 0.5);
      joint(sh, 0.064, shirt);
      joint(el, 0.042, foreSkin);
      limb(el, ha, 0.041, 0.029, foreSkin, 0, 0.92);
      limb(hip, kn, 0.088, 0.06, jeans, -0.08, 1);
      joint(kn, 0.061, jeans);
      limb(kn, an, 0.058, 0.045, jeans, 0, 0.93);
      joint(an, 0.038, this.skinMat(L ? Reg.lShin : Reg.rShin));
      const hm = this.skinMat(L ? Reg.lHand : Reg.rHand);
      const hand = new THREE.Group();
      mesh(box(0.075, 0.1, 0.03, 0.014), hm, hand, [0, -0.035, 0]);
      mesh(box(0.07, 0.07, 0.022, 0.01), hm, hand, [0, -0.105, 0.006], null, [0.25, 0, 0]);
      mesh(capsule(0.012, 0.06), hm, hand, [L ? 0.04 : -0.04, -0.035, 0.014], null, [0, 0, L ? 0.5 : -0.5]);
      this.root.add(hand);
      this.hands.push({ node: hand, i: ha, el, left: L });
      const f = new THREE.Group();
      mesh(box(0.1, 0.075, 0.26, 0.035), shoe, f, [0, 0.012, 0]);
      mesh(box(0.106, 0.025, 0.275, 0.012), sole, f, [0, -0.03, 0.003]);
      mesh(box(0.06, 0.02, 0.1, 0.008), sole, f, [0, 0.05, 0.02]);
      this.root.add(f);
      this.feet.push({ node: f, an, toe: L ? PI.lToe : PI.rToe, kn });
    }
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  }

  skinMat(r) {
    const m = pbr(SKIN, 0.55);
    if (!this.skinByRegion.has(r)) this.skinByRegion.set(r, []);
    this.skinByRegion.get(r).push(m);
    return m;
  }

  orient(n, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz);
    n.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    if (L > 1e-5) n.quaternion.setFromUnitVectors(UP, tmpA.set(dx / L, dy / L, dz / L));
    n.scale.set(1, Math.max(L, 0.01), 1);
  }

  static basis(q, r, u) {
    const rr = tmpA.set(r[0] + 1e-6, r[1], r[2]).normalize();
    const d = u[0] * rr.x + u[1] * rr.y + u[2] * rr.z;
    const uu = tmpB.set(u[0] - rr.x * d, u[1] - rr.y * d + 1e-6, u[2] - rr.z * d).normalize();
    const ff = tmpC.crossVectors(rr, uu);
    tmpM.makeBasis(rr, uu, ff);
    q.setFromRotationMatrix(tmpM);
  }

  update(rd) {
    const p = rd.worldPos;
    const f = rd.frame;
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const shR = sub(p[PI.lSh], p[PI.rSh]);
    this.chest.position.set(p[PI.chest][0] - f.up[0] * 0.02, p[PI.chest][1] - f.up[1] * 0.02, p[PI.chest][2] - f.up[2] * 0.02);
    BodyView.basis(this.chest.quaternion, shR, [p[PI.neck][0] - p[PI.chest][0] * 0.5 - p[PI.pelvis][0] * 0.5, p[PI.neck][1] - p[PI.chest][1] * 0.5 - p[PI.pelvis][1] * 0.5, p[PI.neck][2] - p[PI.chest][2] * 0.5 - p[PI.pelvis][2] * 0.5]);
    const hipR = sub(p[PI.lHip], p[PI.rHip]);
    this.hips.position.set(p[PI.pelvis][0] - f.up[0] * 0.01, p[PI.pelvis][1] - f.up[1] * 0.01, p[PI.pelvis][2] - f.up[2] * 0.01);
    BodyView.basis(this.hips.quaternion, hipR, sub(p[PI.chest], p[PI.pelvis]));
    // head faces the chest's forward, tilted by the neck
    const hu = new THREE.Vector3(p[PI.head][0] - p[PI.neck][0], p[PI.head][1] - p[PI.neck][1] + 1e-5, p[PI.head][2] - p[PI.neck][2]).normalize();
    const fw = new THREE.Vector3(f.fwd[0], f.fwd[1], f.fwd[2]);
    const hf = fw.clone().addScaledVector(hu, -fw.dot(hu)).add(new THREE.Vector3(0, 0, 1e-5)).normalize();
    this.head.position.set(p[PI.head][0] + hu.x * 0.01, p[PI.head][1] + hu.y * 0.01, p[PI.head][2] + hu.z * 0.01);
    tmpM.makeBasis(new THREE.Vector3().crossVectors(hu, hf), hu, hf);
    this.head.quaternion.setFromRotationMatrix(tmpM);
    for (const l of this.limbs) {
      const a = p[l.a], b = p[l.b];
      this.orient(l.node, [a[0] + (b[0] - a[0]) * l.from, a[1] + (b[1] - a[1]) * l.from, a[2] + (b[2] - a[2]) * l.from],
        [a[0] + (b[0] - a[0]) * l.to, a[1] + (b[1] - a[1]) * l.to, a[2] + (b[2] - a[2]) * l.to]);
    }
    for (const j of this.joints) j.node.position.set(p[j.i][0], p[j.i][1], p[j.i][2]);
    const right = new THREE.Vector3(f.right[0], f.right[1], f.right[2]);
    for (const h of this.hands) {
      const dir = new THREE.Vector3(p[h.i][0] - p[h.el][0], p[h.i][1] - p[h.el][1] + 1e-5, p[h.i][2] - p[h.el][2]).normalize();
      const side = right.clone().multiplyScalar(h.left ? 1 : -1);
      const fwd = new THREE.Vector3().crossVectors(side, dir).add(new THREE.Vector3(0, 0, 1e-5)).normalize();
      const rgt = new THREE.Vector3().crossVectors(dir.clone().negate(), fwd);
      h.node.position.set(p[h.i][0] + dir.x * 0.01, p[h.i][1] + dir.y * 0.01, p[h.i][2] + dir.z * 0.01);
      tmpM.makeBasis(rgt, dir.clone().negate(), fwd);
      h.node.quaternion.setFromRotationMatrix(tmpM);
    }
    for (const ft of this.feet) {
      const a = p[ft.an], t = p[ft.toe];
      const fwd = new THREE.Vector3(t[0] - a[0], t[1] - a[1], t[2] - a[2] + 1e-5).normalize();
      const shin = new THREE.Vector3(p[ft.kn][0] - a[0], p[ft.kn][1] - a[1] + 1e-5, p[ft.kn][2] - a[2]).normalize();
      const side = new THREE.Vector3().crossVectors(shin, fwd).add(new THREE.Vector3(1e-5, 0, 0)).normalize();
      const up = new THREE.Vector3().crossVectors(fwd, side);
      ft.node.position.set(a[0] + fwd.x * 0.075 - up.x * 0.03, a[1] + fwd.y * 0.075 - up.y * 0.03, a[2] + fwd.z * 0.075 - up.z * 0.03);
      tmpM.makeBasis(side, up, fwd);
      ft.node.quaternion.setFromRotationMatrix(tmpM);
    }
  }

  /// Skin darkens toward bruise purple, then blood red, as the bones underneath take damage.
  tint(inj) {
    for (const [r, ms] of this.skinByRegion) {
      const d = inj.regionDamage(r);
      const t1 = smoothstep(10, 60, d), t2 = smoothstep(60, 130, d);
      const c = mix3(mix3(SKIN, BRUISE, t1 * 0.7), BLOOD, t2 * 0.65);
      for (const m of ms) m.color.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
    }
  }
}

export { srgb };
