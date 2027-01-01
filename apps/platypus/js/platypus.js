// Platypus (Ornithorhynchus anatinus), built to real proportions: ~45 cm nose to tail, 5.5 cm bill,
// broad flat tail, dense two-layer fur (sleek and silvered with trapped air when wet), webbed front feet
// that do the paddling, hind feet that trail and steer. Skinned spine + fur shells.
import * as THREE from 'three';
import { sweep, tube, fin } from './sweep.js';
import { patch } from './shaders.js';

const BONE_Z = [-0.24, -0.17, -0.10, -0.03, 0.04, 0.10, 0.15];
const BODY_KEYS = [
  { z: -0.255, w: 0.012, h: 0.004, y: 0.004, sq: 2.4 },
  { z: -0.235, w: 0.034, h: 0.008, y: 0.004, sq: 3.2 },
  { z: -0.19, w: 0.05, h: 0.012, y: 0.005, sq: 3.4 },
  { z: -0.14, w: 0.055, h: 0.024, y: 0.006, sq: 2.8, belly: 0.9 },
  { z: -0.09, w: 0.064, h: 0.042, y: 0.004, sq: 2.3, belly: 0.85 },
  { z: -0.02, w: 0.076, h: 0.05, y: 0.002, sq: 2.25, belly: 0.82 },
  { z: 0.05, w: 0.07, h: 0.047, y: 0.001, sq: 2.2, belly: 0.85 },
  { z: 0.105, w: 0.05, h: 0.036, y: 0.002, sq: 2.1 },
  { z: 0.14, w: 0.041, h: 0.031, y: 0.004, sq: 2.1 },
  { z: 0.163, w: 0.034, h: 0.024, y: 0.003, sq: 2.3 },
  { z: 0.176, w: 0.02, h: 0.014, y: 0.002, sq: 2.3 },
];

const furColor = (old) => /* glsl */`
  vec3 back = pow(vec3(${old ? '.42,.36,.3' : '.25,.185,.13'}), vec3(2.2));
  vec3 belly = pow(vec3(${old ? '.7,.64,.54' : '.56,.46,.34'}), vec3(2.2));
  float side = smoothstep(-.6, .5, vONrm.y + .15 * (vnoise(vOPos * 60.) - .5));
  vec3 c = mix(belly, back, side);
  // wet fur clumps into slicked streaks that run nose -> tail
  float streak = vnoise(vec3(vOPos.x * 380., vOPos.y * 380., vOPos.z * 40.));
  c *= .72 + .5 * streak;
  c = mix(c, c * 1.4, smoothstep(.8, 1., vnoise(vOPos * 900.)) * .5);
  ${old ? 'c = mix(c, vec3(.32,.31,.29), smoothstep(.55,.8, vnoise(vOPos * 90.)) * .35);' : ''}
  // the pale spot just in front of each eye
  vec3 ep = vec3(abs(vOPos.x) - .03, vOPos.y - .012, vOPos.z - .158);
  c = mix(c, belly * 1.2, smoothstep(.008, .003, length(ep)) * .7);
  diffuseColor.rgb = c;
`;

let furGeoCache = null;
function makeFurMat(shell, shells, old, key) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.62, sheen: 0.9, sheenRoughness: 0.35, sheenColor: new THREE.Color(0x9fb4c0), transparent: shell > 0, alphaTest: 0 });
  if (shell > 0) { m.depthWrite = true; }
  const t = shell / shells;
  return patch(m, {
    key: key + '-' + shell,
    vertex: shell > 0 ? /* glsl */`{
      float lenK = smoothstep(0.03, .12, along) * (1. - smoothstep(.93, 1., along));   // short on the tail paddle & face
      vec3 nn = normalize(objectNormal);
      transformed += nn * ${(0.0042 * t).toFixed(5)} * lenK + vec3(0., -.25, -1.) * ${(0.0022 * t * t).toFixed(5)} * lenK; }` : '',
    vertexPars: 'attribute float along;',
    color: furColor(old) + (shell > 0 ? /* glsl */`
      { vec3 sp = vOPos * vec3(520., 520., 170.);
        float strand = h31(floor(sp));
        vec3 fp = fract(sp) - .5; float r = length(fp.xy);
        float keep = step(${(t * 0.92).toFixed(3)}, strand) * step(r, .5 - ${(t * 0.32).toFixed(3)});
        if (keep < .5) discard;
        diffuseColor.rgb *= ${(0.82 + t * 0.35).toFixed(3)}; }` : ''),
  });
}

function billMat(lower) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.48, clearcoat: 0.35, clearcoatRoughness: 0.5 });
  return patch(m, {
    key: lower ? 'billL' : 'billU', caustic: 0.8,
    color: /* glsl */`
      vec3 c = pow(vec3(.2,.21,.23), vec3(2.2));
      float spots = smoothstep(.62, .8, vnoise(vOPos * 240.));
      c = mix(c, pow(vec3(.38,.34,.33), vec3(2.2)), spots * .35);
      c *= .8 + .35 * vnoise(vOPos * 900.);
      ${lower ? 'c = mix(c, pow(vec3(.55,.5,.48), vec3(2.2)), smoothstep(-.002, -.007, vOPos.y) * .5);' : `
      // nostrils near the tip, on top
      vec2 nq = vec2(abs(vOPos.x) - .0055, vOPos.z - .045);
      c *= mix(1., .15, smoothstep(.0028, .0016, length(nq * vec2(1., .6))) * step(0., vOPos.y));`}
      diffuseColor.rgb = c;`,
  });
}

export class Platypus {
  constructor(opts = {}) {
    this.opts = opts;
    const shells = opts.shells ?? 6, old = !!opts.king;
    this.group = new THREE.Group();
    this.pivot = new THREE.Group(); this.group.add(this.pivot);  // rearing up rotates this
    const scale = opts.scale ?? 1; this.scale = scale;
    this.pivot.scale.setScalar(scale);

    // --- skeleton (bones in ascending z) ---
    this.bones = BONE_Z.map(() => new THREE.Bone());
    const root = this.bones[3]; root.position.set(0, 0, BONE_Z[3]);
    for (let i = 2; i >= 0; i--) { this.bones[i + 1].add(this.bones[i]); this.bones[i].position.set(0, 0, BONE_Z[i] - BONE_Z[i + 1]); }
    for (let i = 4; i < 7; i++) { this.bones[i - 1 === 3 ? 3 : i - 1].add(this.bones[i]); this.bones[i].position.set(0, 0, BONE_Z[i] - BONE_Z[i - 1]); }
    this.pivot.add(root);
    this.group.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);   // inverses from the rest pose

    if (!furGeoCache) furGeoCache = sweep({ keys: BODY_KEYS, seg: 90, rad: 36, bones: BONE_Z });
    this.mats = [];
    this.meshes = [];
    const key = (old ? 'king' : 'pl');
    for (let s = 0; s <= shells; s++) {
      const mat = makeFurMat(s, shells, old, key + shells);
      const mesh = new THREE.SkinnedMesh(furGeoCache, mat);
      this.pivot.add(mesh); mesh.updateMatrixWorld(true);
      mesh.bind(this.skeleton, mesh.matrixWorld.clone());
      mesh.castShadow = s === 0; mesh.receiveShadow = s === 0;
      mesh.frustumCulled = false;
      if (s > 0) mesh.renderOrder = s;
      this.meshes.push(mesh);
    }
    const head = this.bones[6];
    this.limbMat = makeFurMat(0, 1, old, key + 'limb');

    // --- bill: frontal shield + upper mandible + hinged lower mandible ---
    const shield = sweep({ keys: [{ z: -0.006, w: 0.031, h: 0.022, y: 0.003, sq: 2.6 }, { z: -0.001, w: 0.038, h: 0.027, y: 0.003, sq: 3 }, { z: 0.004, w: 0.035, h: 0.022, y: 0.002, sq: 3 }, { z: 0.007, w: 0.029, h: 0.012, y: 0.001, sq: 3 }], seg: 10, rad: 32 });
    const upper = sweep({ keys: [
      { z: 0.0, w: 0.024, h: 0.0085, y: 0.0, sq: 3.2 }, { z: 0.012, w: 0.027, h: 0.0075, y: -0.001, sq: 3.6 }, { z: 0.03, w: 0.0285, h: 0.0065, y: -0.003, sq: 3.8 },
      { z: 0.045, w: 0.026, h: 0.006, y: -0.0045, sq: 3.6 }, { z: 0.054, w: 0.019, h: 0.0052, y: -0.0055, sq: 3 }, { z: 0.059, w: 0.008, h: 0.004, y: -0.006, sq: 2.4 },
    ], seg: 30, rad: 32 });
    const lower = sweep({ keys: [
      { z: 0.0, w: 0.016, h: 0.005, y: 0.0, sq: 2.8 }, { z: 0.02, w: 0.02, h: 0.0045, y: 0, sq: 3.2 }, { z: 0.04, w: 0.019, h: 0.004, y: 0, sq: 3.2 }, { z: 0.05, w: 0.012, h: 0.0035, y: 0, sq: 2.6 }, { z: 0.054, w: 0.004, h: 0.002, y: 0, sq: 2.2 },
    ], seg: 20, rad: 24 });
    this.billUMat = billMat(false); this.billLMat = billMat(true);
    this.bill = new THREE.Group(); this.bill.position.set(0, 0.002, 0.02); head.add(this.bill);
    const sh = new THREE.Mesh(shield, this.billUMat); sh.position.z = 0.002; this.bill.add(sh);
    const up = new THREE.Mesh(upper, this.billUMat); up.position.set(0, 0.001, 0.004); this.bill.add(up);
    this.jaw = new THREE.Group(); this.jaw.position.set(0, -0.006, 0.006); this.bill.add(this.jaw);
    const lo = new THREE.Mesh(lower, this.billLMat); lo.position.set(0, -0.001, 0.0); this.jaw.add(lo);
    for (const m of [sh, up, lo]) { m.castShadow = true; }

    // --- eyes sit in a fur groove; underwater the groove is shut, above water they open ---
    this.eyes = [];
    const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x050403, roughness: 0.08, clearcoat: 1 });
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 14, 10), eyeMat);
      e.position.set(sx * 0.03, 0.0125, 0.011 + 0.0);
      e.scale.set(1, 0.35, 1.2);
      head.add(e); this.eyes.push(e);
    }

    // --- legs ---
    this.legs = [];
    const claw = new THREE.ConeGeometry(0.0016, 0.009, 6); claw.rotateX(Math.PI / 2); claw.translate(0, 0, 0.0045);
    const clawMat = new THREE.MeshStandardMaterial({ color: 0x1c1712, roughness: 0.4 });
    const webMat = patch(new THREE.MeshPhysicalMaterial({ color: 0x2d2a28, roughness: 0.5, side: THREE.DoubleSide, transmission: 0, sheen: 0.3 }), { key: 'web', color: 'diffuseColor.rgb = pow(vec3(.2,.19,.19), vec3(2.2)) * (.8 + .4 * vnoise(vOPos * 600.));' });
    const mkLeg = (front, sx) => {
      const hip = new THREE.Group();
      hip.position.set(sx * (front ? 0.052 : 0.048), front ? -0.022 : -0.02, front ? 0.075 - BONE_Z[4] : -0.095 - BONE_Z[2]);
      (front ? this.bones[4] : this.bones[2]).add(hip);
      const upperG = tube([[0, 0, 0], [sx * 0.018, -0.012, front ? 0.004 : -0.006], [sx * 0.03, -0.02, front ? 0.01 : -0.014]], t => 0.012 - t * 0.004, 8, 10);
      const um = new THREE.Mesh(upperG, this.limbMat); hip.add(um); um.castShadow = true;
      const wrist = new THREE.Group(); wrist.position.set(sx * 0.03, -0.02, front ? 0.01 : -0.014); hip.add(wrist);
      // webbed foot: the front web reaches past the claws and folds back on land
      const L = front ? 0.04 : 0.036, W = front ? 0.03 : 0.022;
      const outline = front ? [[-W * .45, 0], [-W * .62, L * .55], [-W * .5, L * .9], [-W * .25, L], [0, L * 1.04], [W * .25, L], [W * .5, L * .9], [W * .62, L * .55], [W * .45, 0]]
                            : [[-W * .4, 0], [-W * .55, L * .5], [-W * .45, L * .9], [-W * .2, L * .95], [0, L], [W * .2, L * .95], [W * .45, L * .9], [W * .55, L * .5], [W * .4, 0]];
      const web = fin(outline, 0.0016, (x, y) => -Math.abs(x) * 0.18);
      web.rotateX(Math.PI / 2); web.rotateY(0);
      const foot = new THREE.Group(); wrist.add(foot);
      const wm = new THREE.Mesh(web, webMat); wm.castShadow = true; foot.add(wm);
      wm.rotation.set(0, front ? 0 : Math.PI, 0);
      // five claws
      for (let k = 0; k < 5; k++) {
        const c = new THREE.Mesh(claw, clawMat), a = (k - 2) * 0.32;
        c.position.set(Math.sin(a) * W * 0.4, 0.002, (front ? 1 : -1) * Math.cos(a) * L * (front ? 0.62 : 0.82));
        c.rotation.y = a + (front ? 0 : Math.PI);
        foot.add(c);
      }
      if (!front && opts.male) { // venom spur on the hind ankle
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.0022, 0.014, 6), clawMat);
        sp.position.set(-sx * 0.006, 0.004, -0.002); sp.rotation.set(Math.PI / 2, 0, -sx * 1.2); foot.add(sp);
      }
      const leg = { front, sx, hip, wrist, foot };
      this.legs.push(leg);
    };
    mkLeg(true, -1); mkLeg(true, 1); mkLeg(false, -1); mkLeg(false, 1);

    if (opts.king) this.buildRegalia();

    // animation state
    this.phase = Math.random() * 10; this.t = 0;
    this.yawBend = 0; this.pitchBend = 0; this.rear = 0; this.biteT = 0; this.chew = 0; this.eyeOpen = 0;
    // hit spheres in pivot-local metres (scaled by `scale`): [z, y, r]
    this.hitLocal = [[0.205, -0.004, 0.026], [0.15, 0.004, 0.032], [0.09, 0.0, 0.045], [0.0, 0.0, 0.058], [-0.09, 0.004, 0.046], [-0.17, 0.005, 0.034], [-0.225, 0.005, 0.026]];
    this.hitBones = [6, 6, 5, 3, 2, 1, 0];
  }

  buildRegalia() {
    const head = this.bones[6];
    // crown: a ring of polished river-mussel shells, edged with gold-brown, set with river stones
    const crown = new THREE.Group(); crown.position.set(0, 0.03, -0.006); head.add(crown);
    const shellMat = new THREE.MeshPhysicalMaterial({ color: 0xd8b25a, metalness: 0.85, roughness: 0.22, iridescence: 0.6, iridescenceIOR: 1.6, clearcoat: 1 });
    const darkShell = new THREE.MeshPhysicalMaterial({ color: 0x1b1712, roughness: 0.3, clearcoat: 1 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.0035, 10, 48), shellMat); band.rotation.x = Math.PI / 2; band.scale.set(1, 1.15, 1); crown.add(band);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2;
      const sg = new THREE.SphereGeometry(0.011, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2); sg.scale(0.62, 1.6, 0.3);
      const sh = new THREE.Mesh(sg, i % 2 ? darkShell : shellMat);
      sh.position.set(Math.sin(a) * 0.03, 0.002, Math.cos(a) * 0.034);
      sh.rotation.y = a; sh.rotation.x = -0.18; crown.add(sh);
      const st = new THREE.Mesh(new THREE.IcosahedronGeometry(0.0035, 2), new THREE.MeshPhysicalMaterial({ color: [0x8a2a1a, 0x2a5a6a, 0xc7b37a][i % 3], roughness: 0.15, clearcoat: 1 }));
      st.position.set(Math.sin(a) * 0.031, 0.006, Math.cos(a) * 0.035); crown.add(st);
    }
  }

  /** a: {speed (m/s), turn (rad/s yaw rate), pitchRate, stroke 0..1 effort, rear 0..1, chew, surfaced} */
  animate(dt, a) {
    this.t += dt;
    const eff = a.stroke ?? 0.5;
    this.phase += dt * (1.2 + eff * 5.5);
    const ph = this.phase;
    // spine: turning bends the body into the turn, diving arches it; a gentle tail beat follows the strokes
    this.yawBend += ((a.turn || 0) * 0.16 - this.yawBend) * Math.min(1, dt * 6);
    this.pitchBend += ((a.pitchRate || 0) * 0.12 - this.pitchBend) * Math.min(1, dt * 6);
    this.rear += ((a.rear || 0) - this.rear) * Math.min(1, dt * 2.5);
    const yb = THREE.MathUtils.clamp(this.yawBend, -0.35, 0.35), pb = THREE.MathUtils.clamp(this.pitchBend, -0.3, 0.3);
    const tailBeat = Math.sin(ph * 2) * 0.06 * eff;
    const bs = this.bones;
    bs[0].rotation.set(-tailBeat * 1.6 + pb * 0.5, -yb * 0.9, 0);
    bs[1].rotation.set(-tailBeat + pb * 0.5, -yb * 0.8, 0);
    bs[2].rotation.set(-tailBeat * 0.4 + pb * 0.3, -yb * 0.5, Math.sin(ph) * 0.03 * eff);
    bs[3].rotation.set(0, 0, 0);
    const rr = this.rear;
    bs[4].rotation.set(-pb * 0.4 + rr * 0.2, yb * 0.5, -Math.sin(ph) * 0.03 * eff);
    const look = a.look || 0;
    this.biteT = Math.max(0, this.biteT - dt);
    const biteK = this.biteT > 0 ? Math.sin((1 - this.biteT / 0.28) * Math.PI) : 0;
    bs[5].rotation.set(-pb * 0.4 + rr * 0.45 + biteK * 0.15 + (a.headDown || 0), yb * 0.6 + look * 0.4, 0);
    bs[6].rotation.set(-pb * 0.3 + rr * 0.5 - biteK * 0.2 + Math.sin(this.t * 1.3) * 0.02, yb * 0.5 + look * 0.4 + Math.sin(this.t * 0.7) * 0.03, 0);
    bs[6].position.z = BONE_Z[6] - BONE_Z[5] + biteK * 0.008;
    bs[5].position.set(0, 0, BONE_Z[5] - BONE_Z[4]);
    if (a.reach) { // strike: the neck darts the bill onto the prey it sensed (offset in body space)
      bs[5].position.addScaledVector(a.reach, biteK);
      bs[6].rotation.x += THREE.MathUtils.clamp(-a.reach.y * 6, -0.4, 0.4) * biteK;
      bs[6].rotation.y += THREE.MathUtils.clamp(a.reach.x * 6, -0.4, 0.4) * biteK;
    }
    this.lastBiteK = biteK;
    // jaw: open for a bite, small chewing motion while grinding food (platypuses grind with keratin pads)
    this.chew = Math.max(0, (this.chew || 0) - dt);
    const jawOpen = biteK * 0.45 + (this.chew > 0 ? (0.08 + Math.sin(this.t * 22) * 0.08) : 0) + (a.speak || 0) * (0.15 + Math.sin(this.t * 14) * 0.12);
    this.jaw.rotation.x = jawOpen;
    // eyes: shut underwater
    this.eyeOpen += ((a.eyes ?? 0) - this.eyeOpen) * Math.min(1, dt * 8);
    for (const e of this.eyes) e.scale.y = 0.12 + this.eyeOpen * 0.55;

    // legs. Front: alternating power strokes (rowing). Hind: trail behind, splay to steer and brake.
    for (const L of this.legs) {
      const side = L.sx;
      if (L.front) {
        const p = ph + (side > 0 ? Math.PI : 0);
        const s = Math.sin(p), c = Math.cos(p);
        const k = eff;
        // swimming stroke blends to a tucked pose when gliding, and to raised "hands" when rearing
        const sw = { x: -0.2 + s * 0.9 * k, y: side * (0.25 + c * 0.35 * k), z: side * (0.35 + c * 0.25 * k) };
        const rear = { x: -1.1, y: side * 0.4, z: side * 0.2 + Math.sin(this.t * 2 + side) * 0.08 };
        L.hip.rotation.set(sw.x * (1 - rr) + rear.x * rr, sw.y * (1 - rr) + rear.y * rr, sw.z * (1 - rr) + rear.z * rr);
        // feather the paddle on recovery (turn edge-on), flat on the power stroke
        L.foot.rotation.set(0.2 + Math.max(0, c) * 0.4 * k, 0, side * (c > 0 ? 1.2 : 0.1) * k);
      } else {
        const steer = THREE.MathUtils.clamp(-(a.turn || 0) * 0.25 * side, -0.4, 0.5);
        const brake = a.brake ? 0.9 : 0;
        const swim = { x: 0.25 + Math.sin(ph + side) * 0.08 * eff, y: side * (0.2 + steer + brake * 0.6), z: side * (0.3 + brake * 0.5) };
        const stand = { x: -1.2, y: side * 0.2, z: side * 0.25 };
        L.hip.rotation.set(swim.x * (1 - rr) + stand.x * rr, swim.y * (1 - rr) + stand.y * rr, swim.z * (1 - rr) + stand.z * rr);
        L.foot.rotation.set(-0.1 + rr * 1.2, 0, 0);
      }
    }
    // rearing up: pivot around the hips so the tail stays on the floor
    this.pivot.rotation.x = -rr * 1.25;
    this.pivot.position.set(0, rr * 0.09 * this.scale, -rr * 0.06 * this.scale);
  }
  bite() { if (this.biteT <= 0) this.biteT = 0.28; }
  /** world-space hit spheres -> out array of {c: Vector3, r} */
  hitSpheres(out) {
    this.group.updateWorldMatrix(true, true);
    for (let i = 0; i < this.hitLocal.length; i++) {
      const [z, y, r] = this.hitLocal[i];
      const b = this.bones[this.hitBones[i]];
      const o = out[i] || (out[i] = { c: new THREE.Vector3(), r: 0 });
      o.c.set(0, y, z - BONE_Z[this.hitBones[i]]); b.localToWorld(o.c); o.r = r * this.scale;
    }
    out.length = this.hitLocal.length;
    return out;
  }
  /** the tip of the bill in world space (where food is taken) */
  billTip(out = new THREE.Vector3()) { this.group.updateWorldMatrix(true, true); out.set(0, -0.002, 0.058); return this.bill.localToWorld(out); }
  setVisible(v) { this.group.visible = v; }
  setShadow(v) { this.meshes[0].castShadow = v; }
}
export { BONE_Z };
