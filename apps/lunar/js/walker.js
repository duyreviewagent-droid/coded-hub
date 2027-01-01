// A tall, emaciated black figure with a deer-skull head and pale eyes (port of Skinwalker.swift)
import * as THREE from 'three';
import { MeshBuilder } from './mesh.js';
import { approach, randf } from './util.js';
import { srgb } from './world.js';

let MAT = null;
function mats() {
  if (MAT) return MAT;
  // Lambert, like the Mac version (PBR made the black figure look like chrome)
  const skin = new THREE.MeshLambertMaterial({ color: srgb(0.02, 0.018, 0.02) });
  const bone = new THREE.MeshLambertMaterial({ color: srgb(0.05, 0.045, 0.04) });
  const eye = new THREE.MeshBasicMaterial({ color: srgb(1, 0.95, 0.8).multiplyScalar(12) });
  MAT = { skin, bone, eye, skinV: skin, boneV: bone };
  return MAT;
}
const geo = mb => mb.geometry();

const protoCache = {};
function limbGeo(len, r0, r1) {
  const key = `${len},${r0},${r1}`;
  if (protoCache[key]) return protoCache[key];
  const L = len;
  const prof = [[0.002, -L - r1 * 0.9], [r1 * 1.05, -L - r1 * 0.35], [r1 * 1.25, -L], [r1 * 0.95, -L * 0.93], [r1 * 0.85, -L * 0.8],
    [(r0 + r1) * 0.5 * 0.9, -L * 0.6], [r0 * 0.95, -L * 0.42], [r0 * 0.85, -L * 0.28], [r0 * 0.95, -L * 0.12], [r0 * 1.3, -L * 0.02], [r0 * 1.1, r0 * 0.6], [0.002, r0 * 1.1]];
  const mb = new MeshBuilder();
  mb.lathe(prof, 10, [1, 1, 1, 1], [1, 1], [0, 0, 0], (i, s) => (i === 5 || i === 6) ? (s % 5 === 0 ? 0.18 : 0) : 0);
  return (protoCache[key] = geo(mb));
}

export class Skinwalker {
  constructor(at, id) {
    this.pos = at.slice(); this.id = id;
    this.yaw = 0; this.state = 'rising'; this.stateTime = 0; this.speed = 0; this.walkPhase = 0; this.fade = 0;
    this.soundTimer = 2; this.stepTimer = 0; this.lastKnown = [0, 0, 0]; this.lostTime = 0;
    this.twitch = 0; this.twitchRoll = 0; this.orbitDir = 1; this.seenStinger = false;
    this.node = new THREE.Group();
    const J = () => new THREE.Group();
    Object.assign(this, { hips: J(), torso: J(), neck: J(), head: J(), lShoulder: J(), rShoulder: J(), lElbow: J(), rElbow: J(), lHip: J(), rHip: J(), lKnee: J(), rKnee: J() });
    this.build();
    this.node.position.set(...at);
    this.node.traverse(o => { if (o.isMesh) { o.castShadow = o.material !== mats().eye; o.receiveShadow = false; } });
  }

  limb(parent, pivot, at, len, r0, r1) {
    pivot.position.set(...at);
    parent.add(pivot);
    const n = new THREE.Mesh(limbGeo(len, r0, r1), mats().skin);
    n.scale.set(1, 1, 0.85);
    pivot.add(n);
  }

  build() {
    const M = mats();
    this.node.add(this.hips);
    this.hips.position.set(0, 1.38, 0);
    this.hips.add(this.torso);
    const prof = [[0.002, -0.14], [0.11, -0.1], [0.15, -0.02], [0.14, 0.06], [0.085, 0.2], [0.075, 0.3], [0.095, 0.4]];
    let yy = 0.46, k = 0;
    while (yy < 0.84) {
      const base = 0.12 + 0.06 * Math.sin((yy - 0.46) / 0.38 * Math.PI * 0.8);
      prof.push([base * (k % 2 === 0 ? 1.0 : 0.9), yy]);
      yy += 0.045; k++;
    }
    prof.push([0.2, 0.88], [0.22, 0.94], [0.15, 0.99], [0.06, 1.03], [0.002, 1.05]);
    const tb = new MeshBuilder(); tb.lathe(prof, 16, [1, 1, 1, 1]);
    const tn = new THREE.Mesh(geo(tb), M.skin); tn.scale.set(1.15, 1, 0.7); this.torso.add(tn);
    for (let k = 0; k < 9; k++) {
      const vn = new THREE.Mesh(new THREE.SphereGeometry(0.03 - k * 0.001, 8, 6), M.skin);
      vn.position.set(0, 0.12 + k * 0.1, -0.09 - Math.sin(k / 8 * Math.PI) * 0.03); vn.scale.set(0.8, 1, 1.3);
      this.torso.add(vn);
    }
    for (const s of [-1, 1]) {
      const sn = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), M.skin);
      sn.position.set(s * 0.11, 0.8, -0.08); sn.scale.set(1, 1.4, 0.4); this.torso.add(sn);
    }
    this.neck.position.set(0, 0.98, 0.03);
    this.torso.add(this.neck);
    const nb = new MeshBuilder(); nb.lathe([[0.05, -0.04], [0.035, 0.1], [0.04, 0.22], [0.05, 0.3]], 8, [1, 1, 1, 1]);
    const nn = new THREE.Mesh(geo(nb), M.skin); nn.rotation.x = 0.4; this.neck.add(nn);
    this.head.position.set(0, 0.3, 0.1);
    this.neck.add(this.head);
    const sk = new MeshBuilder();
    sk.lathe([[0.002, -0.13], [0.09, -0.1], [0.12, -0.02], [0.11, 0.06], [0.075, 0.13], [0.06, 0.2], [0.05, 0.28], [0.04, 0.34], [0.002, 0.38]], 14, [1, 1, 1, 1]);
    const skn = new THREE.Mesh(geo(sk), M.bone); skn.rotation.x = Math.PI / 2 + 0.2; skn.scale.set(0.9, 1, 0.85); this.head.add(skn);
    const jn = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.025, 0.28), M.skin); jn.position.set(0, -0.11, 0.14); jn.rotation.x = 0.3; this.head.add(jn);
    this.eyes = [];
    for (const s of [-1, 1]) {
      const so = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), M.skin); so.position.set(s * 0.07, 0.03, 0.08); this.head.add(so);
      const en = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), M.eye); en.position.set(s * 0.078, 0.03, 0.105);
      this.head.add(en); this.eyes.push(en);
      const pts = [[s * 0.06, 0.08, -0.02]];
      let p = pts[0].slice();
      for (let k = 0; k < 5; k++) { p = [p[0] + s * 0.08, p[1] + 0.12, p[2] - 0.04 + k * 0.015]; pts.push(p.slice()); }
      const mb = new MeshBuilder();
      mb.tube(pts, 0.014, 5);
      mb.tube([pts[2], [pts[2][0] + s * 0.02, pts[2][1] + 0.17, pts[2][2] + 0.09]], 0.009, 4);
      mb.tube([pts[3], [pts[3][0] + s * 0.13, pts[3][1] + 0.08, pts[3][2] - 0.06]], 0.008, 4);
      mb.tube([pts[4], [pts[4][0] - s * 0.03, pts[4][1] + 0.14, pts[4][2] + 0.05]], 0.007, 4);
      this.head.add(new THREE.Mesh(geo(mb), M.bone));
    }
    this.limb(this.torso, this.lShoulder, [-0.25, 0.92, 0], 0.8, 0.045, 0.03);
    this.limb(this.torso, this.rShoulder, [0.25, 0.92, 0], 0.8, 0.045, 0.03);
    this.limb(this.lShoulder, this.lElbow, [0, -0.8, 0], 0.85, 0.032, 0.022);
    this.limb(this.rShoulder, this.rElbow, [0, -0.8, 0], 0.85, 0.032, 0.022);
    for (const el of [this.lElbow, this.rElbow]) {
      const fb = new MeshBuilder();
      for (let k = 0; k < 4; k++) {
        const x = (k - 2) * 0.022 + 0.011;
        const pts = [];
        for (let s = 0; s <= 6; s++) { const t = s / 6; pts.push([x * (1 + t * 0.8), -0.86 - t * 0.32, 0.01 + t * t * 0.12]); }
        fb.tube(pts, 0.008, 4);
      }
      el.add(new THREE.Mesh(geo(fb), M.bone));
    }
    this.limb(this.hips, this.lHip, [-0.12, -0.05, 0], 0.66, 0.065, 0.035);
    this.limb(this.hips, this.rHip, [0.12, -0.05, 0], 0.66, 0.065, 0.035);
    this.limb(this.lHip, this.lKnee, [0, -0.66, 0], 0.72, 0.035, 0.022);
    this.limb(this.rHip, this.rKnee, [0, -0.66, 0], 0.72, 0.035, 0.022);
    for (const kn of [this.lKnee, this.rKnee]) {
      const fb = new MeshBuilder();
      fb.tube([[0, -0.72, 0], [0, -0.74, 0.12], [0, -0.745, 0.26]], 0.022, 5);
      kn.add(new THREE.Mesh(geo(fb), M.skin));
    }
    this.node.scale.setScalar(randf(1.0, 1.12));
  }

  /** Procedural gait. */
  animate(dt, running) {
    const stride = running ? 1.25 : 1.7;
    this.walkPhase += dt * this.speed / stride * Math.PI;
    const s = Math.sin(this.walkPhase), c = Math.cos(this.walkPhase);
    const move = Math.min(this.speed / 2.5, 1);
    const amp = (running ? 0.85 : 0.45) * move;
    this.lHip.rotation.x = s * amp - 0.15;
    this.rHip.rotation.x = -s * amp - 0.15;
    this.lKnee.rotation.x = 0.35 + Math.max(0, c) * amp * 1.3;
    this.rKnee.rotation.x = 0.35 + Math.max(0, -c) * amp * 1.3;
    const hunch = running ? 0.95 : 0.42;
    this.torso.rotation.x = hunch + Math.sin(this.walkPhase * 2) * 0.04 * move;
    this.neck.rotation.x = -hunch * 0.8;
    const armBase = running ? -1.1 : 0.05;
    this.lShoulder.rotation.set(armBase - s * amp * 0.9, 0, -0.12, 'YXZ');
    this.rShoulder.rotation.set(armBase + s * amp * 0.9, 0, 0.12, 'YXZ');
    this.lElbow.rotation.x = running ? -0.9 : -0.25 - 0.1 * Math.sin(this.walkPhase);
    this.rElbow.rotation.x = running ? -0.9 : -0.25 + 0.1 * Math.sin(this.walkPhase);
    this.hips.position.y = 1.38 - (running ? 0.18 : 0.04) + Math.abs(s) * 0.07 * move;
    this.twitch -= dt;
    if (this.twitch <= 0) {
      this.twitch = randf(0.15, this.state === 'watching' ? 0.6 : 2.2);
      this.twitchRoll = randf(-0.7, 0.7) * (Math.random() > 0.5 ? 1 : 0.2);
    }
    this.head.rotation.order = 'YXZ';
    this.head.rotation.z = approach(this.head.rotation.z, this.twitchRoll, 30, dt);
    this.head.rotation.y = approach(this.head.rotation.y, this.twitchRoll * 0.4, 20, dt);
  }
}
