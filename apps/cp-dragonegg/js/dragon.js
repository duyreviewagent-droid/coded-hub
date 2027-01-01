// Dragon-Egg — a baby dragon built from parts: scaled body, belly plates, a jointed neck and jaw, horns,
// two-joint membrane wings that fold along the back, a swinging tail and four legs with a real walk cycle.
// One builder makes every species; colours, horns, tail tips and glow come from the species table.
import * as THREE from 'three';
import { SPECIES } from './species.js';
import { scaleTexture } from './tex.js';

const scaleTex = scaleTexture(true); scaleTex.repeat.set(8, 5);
const matCache = new Map();
function mats(sp, shiny) {
  const k = sp + (shiny ? 's' : '');
  if (matCache.has(k)) return matCache.get(k);
  const S = SPECIES[sp];
  const gold = new THREE.Color(0xffd56a);
  const body = new THREE.MeshStandardMaterial({ color: S.body, map: scaleTex, roughness: S.metal ? 0.25 : 0.42, metalness: S.metal ? 0.35 : 0.05 });
  const belly = new THREE.MeshStandardMaterial({ color: S.belly, map: scaleTex, roughness: 0.55 });
  const wing = new THREE.MeshStandardMaterial({ color: S.wing, roughness: 0.6, side: THREE.DoubleSide, transparent: true, opacity: 0.9, emissive: new THREE.Color(S.wing).multiplyScalar(0.12) });
  const horn = new THREE.MeshStandardMaterial({ color: S.horn, roughness: 0.35, emissive: S.lava ? new THREE.Color(0xff3a08) : new THREE.Color(0), emissiveIntensity: S.lava ? 1.4 : 0 });
  const eye = new THREE.MeshStandardMaterial({ color: S.eye, emissive: S.eye, emissiveIntensity: 0.55, roughness: 0.1 });
  const pupil = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.1 });
  const claw = new THREE.MeshStandardMaterial({ color: 0x2a241e, roughness: 0.4 });
  if (shiny) {   // shinies: a gold sheen over everything
    for (const m of [body, belly, horn]) { m.color.lerp(gold, 0.45); m.metalness = 0.75; m.roughness = 0.25; }
    wing.color.lerp(gold, 0.35); wing.emissive.copy(gold).multiplyScalar(0.15);
  }
  if (S.fx === 'celestial' || S.fx === 'void') { body.emissive = new THREE.Color(S.fx === 'void' ? 0x2a0a5a : 0x806a30); body.emissiveIntensity = 0.25; }
  const m = { body, belly, wing, horn, eye, pupil, claw };
  matCache.set(k, m); return m;
}
const sphere = new THREE.SphereGeometry(1, 20, 14);
const cyl = new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0);
const cone = new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0);

function ell(mat, sx, sy, sz, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(sphere, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; return m; }
function stick(mat, r0, len, r1 = r0) {   // tapered limb along +y
  const g = new THREE.CylinderGeometry(r1, r0, len, 8).translate(0, len / 2, 0);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}
function hornMesh(mat, r, len, bend = 0.5) {
  // a curved horn: stacked tapering rings bent backwards
  const pts = []; const N = 7;
  for (let i = 0; i <= N; i++) { const t = i / N; pts.push(new THREE.Vector3(0, t * len, -Math.pow(t, 2) * len * bend)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, 10, r, 7, false);
  // taper
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const t = Math.min(1, Math.max(0, v.y / len)), c = curve.getPoint(t);
    v.sub(c).multiplyScalar(1 - t * 0.92).add(c); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}
function membrane(pts, mat) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const [x, y, cx, cy] = pts[i];
    if (cx !== undefined) s.quadraticCurveTo(cx, cy, x, y); else s.lineTo(x, y);
  }
  const g = new THREE.ShapeGeometry(s, 6); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}

export function makeDragon(sp, shiny = false) {
  const S = SPECIES[sp], M = mats(sp, shiny);
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.42; root.add(hips);
  // torso + belly + back spines
  hips.add(ell(M.body, 0.24, 0.22, 0.42));
  hips.add(ell(M.belly, 0.19, 0.16, 0.35, 0, -0.07, 0.03));
  hips.add(ell(M.body, 0.2, 0.19, 0.2, 0, 0.02, 0.27));   // chest
  for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(cone, M.horn); c.scale.set(0.025, 0.08 - i * 0.006, 0.04); c.position.set(0, 0.2 - i * 0.012, 0.22 - i * 0.1); c.rotation.x = -0.4; hips.add(c); }

  // neck: three joints curving up and forward, then the head
  const neck = []; let parent = new THREE.Group(); parent.position.set(0, 0.08, 0.34); hips.add(parent);
  for (let i = 0; i < 3; i++) {
    const j = new THREE.Group(); if (i) j.position.set(0, 0.11, 0);
    j.rotation.x = i === 0 ? 0.75 : -0.15;
    const nb = ell(M.body, 0.095 - i * 0.008, 0.08, 0.09, 0, 0.05, 0); nb.visible = false; j.add(nb);
    const sp2 = new THREE.Mesh(cone, M.horn); sp2.scale.set(0.018, 0.06, 0.03); sp2.position.set(0, 0.06, -0.08); sp2.rotation.x = -0.9; j.add(sp2);
    parent.add(j); neck.push(j); parent = j;
  }
  const head = new THREE.Group(); head.position.set(0, 0.12, 0.0); head.rotation.x = -0.55; parent.add(head);
  head.add(ell(M.body, 0.13, 0.115, 0.15, 0, 0.02, 0.02));                     // skull
  head.add(ell(M.body, 0.085, 0.07, 0.14, 0, -0.005, 0.15));                   // snout
  head.add(ell(M.body, 0.11, 0.035, 0.09, 0, 0.085, 0.07));                    // brow ridge
  for (const sx of [-1, 1]) {
    const nos = ell(M.pupil, 0.012, 0.008, 0.01, sx * 0.03, 0.04, 0.275); head.add(nos);
    const eye = ell(M.eye, 0.034, 0.034, 0.03, sx * 0.083, 0.045, 0.075); head.add(eye);
    const pu = ell(M.pupil, 0.008, 0.026, 0.01, sx * 0.105, 0.046, 0.082); pu.rotation.y = sx * 0.5; head.add(pu);
    const h1 = hornMesh(M.horn, 0.026, 0.2, 0.7); h1.position.set(sx * 0.07, 0.08, -0.04); h1.rotation.set(-0.7, 0, sx * -0.25); head.add(h1);
    const h2 = hornMesh(M.horn, 0.014, 0.1, 0.4); h2.position.set(sx * 0.11, 0.0, -0.05); h2.rotation.set(-1.3, 0, sx * -0.9); head.add(h2);
  }
  const jaw = new THREE.Group(); jaw.position.set(0, -0.045, 0.03); head.add(jaw);
  jaw.add(ell(M.belly, 0.075, 0.028, 0.13, 0, -0.01, 0.1));
  const eyes = head.children.filter(c => c.material === M.eye);

  // wings: shoulder joint (flap + sweep) carrying the inner membrane, elbow joint carrying the outer
  const wings = [];
  for (const sx of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(sx * 0.13, 0.16, 0.14); hips.add(sh);
    const side = new THREE.Group(); side.scale.x = sx; sh.add(side);
    const arm = stick(M.body, 0.028, 0.32, 0.02); arm.rotation.z = -Math.PI / 2; side.add(arm);
    side.add(membrane([[0, 0], [0.32, 0.0], [0.32, 0.22, 0.25, 0.1], [0.04, 0.42, 0.2, 0.3]], M.wing));
    const elbow = new THREE.Group(); elbow.position.x = 0.32; side.add(elbow);
    const fore = stick(M.body, 0.02, 0.26, 0.016); fore.rotation.z = -Math.PI / 2; elbow.add(fore);
    const tips = [[0.62, 0.12], [0.5, 0.38], [0.28, 0.5], [0.0, 0.24]];
    for (const [x, z] of tips.slice(0, 3)) { const f = stick(M.horn, 0.01, Math.hypot(x - 0.26, z), 0.004); f.rotation.z = -Math.PI / 2; f.rotation.y = Math.atan2(z, x - 0.26); f.position.x = 0.26; elbow.add(f); }
    elbow.add(membrane([[0, 0], [0.26, 0], [0.62, 0.12], [0.5, 0.38, 0.5, 0.2], [0.28, 0.5, 0.36, 0.38], [0.0, 0.24, 0.18, 0.32]], M.wing));
    const claw = new THREE.Mesh(cone, M.claw); claw.scale.set(0.012, 0.05, 0.012); claw.position.set(0.26, 0, 0); claw.rotation.z = -0.5; elbow.add(claw);
    wings.push({ sh, elbow, sx });
  }

  // tail: eight joints, thinner as they go, with a species tip
  const tail = []; parent = new THREE.Group(); parent.position.set(0, 0.0, -0.36); hips.add(parent);
  for (let i = 0; i < 8; i++) {
    const j = new THREE.Group(); if (i) j.position.z = -0.12;
    const r = 0.11 * (1 - i / 9);
    const tb = ell(M.body, r, r * 0.9, 0.09, 0, 0, -0.05); tb.visible = false; j.add(tb);
    if (i % 2 === 0) { const c = new THREE.Mesh(cone, M.horn); c.scale.set(0.014, 0.05 * (1 - i / 10), 0.025); c.position.set(0, r * 0.85, -0.05); c.rotation.x = -0.5; j.add(c); }
    j.rotation.x = i === 0 ? 0.25 : -0.04;
    parent.add(j); tail.push(j); parent = j;
  }
  const tip = new THREE.Group(); tip.position.z = -0.08; parent.add(tip);
  if (S.tail === 'spade') { const t = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), M.horn); t.scale.set(1, 0.25, 1.3); tip.add(t); }
  else if (S.tail === 'club') tip.add(ell(M.horn, 0.06, 0.05, 0.07));
  else if (S.tail === 'leaf') { const t = membrane([[0, 0], [0.08, 0.1, 0.09, 0.03], [0, 0.22, 0.08, 0.18], [-0.08, 0.1, -0.08, 0.18], [0, 0, -0.09, 0.03]], M.wing); tip.add(t); }
  else if (S.tail === 'fin') { const t = membrane([[0, 0], [0, 0.2, 0.1, 0.1], [0, 0, -0.1, 0.1]], M.wing); t.rotation.z = Math.PI / 2; tip.add(t); }
  else if (S.tail === 'crystal') { const t = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), new THREE.MeshStandardMaterial({ color: S.horn, emissive: S.eye, emissiveIntensity: 0.8, roughness: 0.1, metalness: 0.2 })); t.scale.set(0.7, 0.7, 1.6); t.userData.ownMat = true; tip.add(t); }
  else if (S.tail === 'flame') { const t = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), new THREE.MeshBasicMaterial({ color: S.wing, transparent: true, opacity: 0.85 })); t.scale.set(0.8, 0.8, 1.8); t.userData.ownMat = true; tip.add(t); tip.userData.flame = t; }

  // legs: hip + knee + foot with three claws
  const legs = [];
  for (const [z, sx, hind] of [[0.24, -1, 0], [0.24, 1, 0], [-0.2, -1, 1], [-0.2, 1, 1]]) {
    const hip = new THREE.Group(); hip.position.set(sx * 0.15, -0.06, z); hips.add(hip);
    hip.add(ell(M.body, hind ? 0.085 : 0.065, hind ? 0.13 : 0.11, hind ? 0.12 : 0.08, 0, -0.06, hind ? -0.01 : 0.01));   // thigh / shoulder muscle
    const up = stick(M.body, hind ? 0.062 : 0.05, 0.2, 0.042); up.rotation.x = Math.PI; hip.add(up);
    const knee = new THREE.Group(); knee.position.y = -0.2; hip.add(knee);
    knee.add(ell(M.body, 0.045, 0.045, 0.05));
    const lo = stick(M.body, 0.042, 0.17, 0.03); lo.rotation.x = Math.PI; knee.add(lo);
    const foot = new THREE.Group(); foot.position.y = -0.17; knee.add(foot);
    foot.add(ell(M.body, 0.034, 0.034, 0.034));
    foot.add(ell(M.body, 0.05, 0.026, 0.07, 0, -0.005, 0.035));
    for (const cx of [-0.025, 0, 0.025]) { const c = new THREE.Mesh(cone, M.claw); c.scale.set(0.009, 0.035, 0.009); c.rotation.x = Math.PI / 2 + 0.3; c.position.set(cx, -0.01, 0.08); foot.add(c); }
    legs.push({ hip, knee, foot, phase: (sx > 0 ? 0.5 : 0) + (hind ? 0.5 : 0), hind });
  }
  // smooth skins over the neck and tail joints, rebuilt each frame from where the joints are
  const neckSkin = tube(M.body, 14, 10), tailSkin = tube(M.body, 22, 10);
  root.add(neckSkin, tailSkin);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  const D = { root, M, neckSkin, tailSkin, hips, neck, head, jaw, wings, tail, tip, legs, eyes, sp, shiny, phase: 0, blinkT: 2, blink: 0, flap: 0, fold: 1, t: Math.random() * 10 };
  return D;
}

function tube(mat, rings, sides) {
  const g = new THREE.BufferGeometry(), n = rings * sides;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const uv = new Float32Array(n * 2); for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) { uv[(i * sides + j) * 2] = j / sides; uv[(i * sides + j) * 2 + 1] = i / rings; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const idx = []; for (let i = 0; i < rings - 1; i++) for (let j = 0; j < sides; j++) { const a = i * sides + j, b = i * sides + (j + 1) % sides, c = a + sides, d = b + sides; idx.push(a, c, b, b, c, d); }
  g.setIndex(idx);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData = { rings, sides }; return m;
}
const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
// lays a tube through points (root space) with radius r(t), flattened a little top-to-bottom
function skin(m, pts, rad, flat = 0.88) {
  const { rings, sides } = m.userData, P = m.geometry.attributes.position, Nn = m.geometry.attributes.normal;
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1);
    curve.getPoint(t, _p); curve.getTangent(t, _t);
    _n.crossVectors(_t, _up); if (_n.lengthSq() < 1e-6) _n.set(1, 0, 0); _n.normalize();
    _b.crossVectors(_n, _t).normalize();
    const r = rad(t);
    for (let j = 0; j < sides; j++) {
      const a = j / sides * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const nx = _n.x * c + _b.x * s, ny = _n.y * c + _b.y * s, nz = _n.z * c + _b.z * s;
      const k = (i * sides + j) * 3, f = s > 0 ? 1 : flat;
      P.array[k] = _p.x + nx * r; P.array[k + 1] = _p.y + ny * r * f; P.array[k + 2] = _p.z + nz * r;
      Nn.array[k] = nx; Nn.array[k + 1] = ny; Nn.array[k + 2] = nz;
    }
  }
  P.needsUpdate = true; Nn.needsUpdate = true;
}
const _w = new THREE.Vector3();
function jointPts(D, list, start, end) {
  const pts = [];
  const add = (o, x = 0, y = 0, z = 0) => { o.localToWorld(_w.set(x, y, z)); pts.push(D.root.worldToLocal(_w.clone())); };
  start(add); for (const j of list) add(j, 0, 0, 0); end(add);
  return pts;
}

// st: { speed (m/s, scaled), fly 0..1, look (rad), lookUp, open (jaw 0..1), wingOut 0..1 }
export function animateDragon(D, dt, st) {
  D.t += dt;
  const t = D.t, sp = st.speed || 0, fly = st.fly || 0;
  D.phase = (D.phase + dt * (sp * 2.6 + (sp > 0.02 ? 0.4 : 0))) % 1;
  // breathing
  const br = Math.sin(t * 2.4) * 0.012;
  D.hips.scale.set(1 + br, 1 + br, 1);
  D.hips.position.y = 0.42 + Math.abs(Math.sin(D.phase * Math.PI * 2)) * 0.02 * Math.min(1, sp) + fly * 0.0;
  D.hips.rotation.x = -fly * 0.25 + Math.sin(t * 2.4) * 0.01;
  D.hips.rotation.z = Math.sin(D.phase * Math.PI * 2) * 0.03 * Math.min(1, sp);
  // legs: walk cycle on the ground, tucked up in the air
  for (const L of D.legs) {
    const p = (D.phase + L.phase) * Math.PI * 2, k = Math.min(1, sp * 1.3) * (1 - fly);
    L.hip.rotation.x = Math.sin(p) * 0.55 * k + fly * (L.hind ? -1.1 : 0.9);
    L.knee.rotation.x = (L.hind ? -1 : 1) * (Math.max(0, Math.cos(p)) * 0.7 * k) + fly * (L.hind ? 1.6 : -1.4);
    L.foot.rotation.x = -L.hip.rotation.x - L.knee.rotation.x;
  }
  // tail sways like a cat's, swings more when walking
  for (let i = 0; i < D.tail.length; i++) {
    D.tail[i].rotation.y = Math.sin(t * (1.6 + sp) - i * 0.55) * (0.1 + sp * 0.05) + (st.tailCurl || 0) * 0.15;
    D.tail[i].rotation.x = (i === 0 ? 0.25 + fly * -0.3 : -0.04) + Math.sin(t * 1.1 - i * 0.4) * 0.02;
  }
  if (D.tip.userData.flame) { const f = D.tip.userData.flame; f.scale.set(0.8 + Math.sin(t * 17) * 0.15, 0.8, 1.8 + Math.sin(t * 13) * 0.4); }
  // wings: folded along the back on the ground, beating in flight, stretched now and then
  const out = Math.max(fly, st.wingOut || 0);
  D.flap += dt * (fly > 0.1 ? 7.5 : 3);
  const beat = Math.sin(D.flap) * out;
  for (const W of D.wings) {
    const fold = 1 - out;
    W.sh.rotation.set(0, 0, 0);
    W.sh.rotation.y = W.sx * (fold * 1.15);                    // swept back along the body
    W.sh.rotation.z = W.sx * (fold * 0.55 + beat * 0.85 - out * 0.15);
    W.sh.rotation.x = fold * 0.2;
    W.elbow.rotation.y = -(fold * 2.5) + Math.cos(D.flap) * 0.25 * out;
  }
  // head: looks where it is told, plus little curious tilts
  const lk = st.look || 0;
  D.neck[0].rotation.y = lk * 0.3; D.neck[1].rotation.y = lk * 0.3;
  D.head.rotation.y = lk * 0.4 + Math.sin(t * 0.7) * 0.08;
  D.head.rotation.z = Math.sin(t * 0.43) * 0.12;
  D.head.rotation.x = -0.55 + (st.lookUp || 0) + Math.sin(t * 0.9) * 0.04;
  D.jaw.rotation.x = (st.open || 0) * 0.5;
  // blink
  D.blinkT -= dt; if (D.blinkT <= 0) { D.blink = 0.15; D.blinkT = 2 + Math.random() * 4; }
  D.blink = Math.max(0, D.blink - dt);
  const e = D.blink > 0 ? 0.1 : 1; for (const m of D.eyes) m.scale.y = 0.034 * e;
  // re-skin neck and tail over the moved joints
  D.root.updateMatrixWorld(true);
  const sc = D.root.scale.x || 1;
  const neckPts = jointPts(D, D.neck, add => add(D.hips, 0, 0.06, 0.26), add => { add(D.neck[2], 0, 0.12, 0); add(D.head, 0, 0.0, 0.02); });
  skin(D.neckSkin, neckPts, t => 0.115 - t * 0.04);
  const tailPts = jointPts(D, D.tail, add => add(D.hips, 0, 0.0, -0.28), add => add(D.tip, 0, 0, 0));
  skin(D.tailSkin, tailPts, t => Math.max(0.012, 0.13 * Math.pow(1 - t, 1.25)));
}

// free a dragon's own geometry when it goes in to rest (the shared sphere/cylinder/cone and cached materials stay)
export function disposeDragon(D) {
  const keep = new Set([sphere, cyl, cone]);
  D.root.traverse(o => { if (o.geometry && !keep.has(o.geometry)) o.geometry.dispose(); if (o.material && o.userData.ownMat) o.material.dispose(); });
}
