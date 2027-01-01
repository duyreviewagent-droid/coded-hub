// The thing behind you: one sculpted, skinned body (tools/sculpt.mjs), posed bone by bone every frame.
import * as THREE from 'three';

export async function loadMonster() {
  const buf = await (await fetch('models/monster.bin')).arrayBuffer();
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 0, 4096))), n = h.n; let o = 4096;
  const take = (T, c) => { const a = new T(buf, o, c); o += a.byteLength; return a; };
  const g = new THREE.BufferGeometry(), pos = take(Float32Array, n * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(take(Int8Array, n * 4), 4, true));
  g.setAttribute('color', new THREE.BufferAttribute(take(Uint8Array, n * 4), 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(take(Uint8Array, n * 4), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(take(Uint8Array, n * 4), 4, true));
  g.setIndex(new THREE.BufferAttribute(take(Uint32Array, h.tris * 3), 1));

  const skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, clearcoat: 0.28, clearcoatRoughness: 0.38, specularIntensity: 0.6 });
  const blood = { value: 0 };
  // light goes a little way into skin and comes out red
  const SSS = `#include <lights_fragment_end>\n { float wr = 1. - saturate(dot(normal, normalize(vViewPosition))); reflectedLight.directDiffuse *= mix(vec3(1.), vec3(1.30, .80, .68), wr * .55); }`;
  skin.onBeforeCompile = s => { s.uniforms.uBlood = blood; // pores, creases and wet patches, fixed to the body
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest; uniform float uBlood;
      float h31(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float skinH(vec3 p){ float c = abs(vn(p * vec3(150., 90., 150.)) - .5) * 2.; return vn(p * 260.) * .22 + (1. - smoothstep(0., .25, c)) * -.6 + vn(p * 60.) * .8; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
 float mott = vn(vRest * 190.); diffuseColor.rgb *= .78 + .4 * mott; { vec3 q = vRest;
      float v1 = 1. - smoothstep(.0, .055, abs(vn(q * vec3(34., 17., 34.)) - .5)), v2 = 1. - smoothstep(.0, .07, abs(vn(q * vec3(75., 40., 75.) + 8.) - .5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .070, .115), (v1 * .42 + v2 * .20) * smoothstep(.35, .65, vn(q * 6.))); // veins under thin skin
      float br = smoothstep(.56, .78, vn(q * 9. + 21.)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.13, .055, .085), vec3(.15, .13, .055), smoothstep(.3, .7, vn(q * 31.))), br * .55); // bruises, going yellow at the edges
      float sc = smoothstep(.70, .76, vn(q * vec3(24., 52., 24.) + 40.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10, .016, .012), sc * .8); // sores
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.040, .032, .024), smoothstep(.42, .75, vn(q * vec3(15., 8., 15.) + 3.)) * .5); } float gore = uBlood * smoothstep(-.27, -.30, vRest.x) * smoothstep(1.32, 1.05, vRest.y + .12 * vn(vRest * 30.)) * smoothstep(.10, .34, vn(vRest * vec3(70., 16., 70.)) + .5 * smoothstep(1.1, .85, vRest.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.058, .0026, .002), gore * .95);`)
      .replace('#include <lights_fragment_end>', SSS).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor - .25 * smoothstep(.5, .75, vn(vRest * 28.)) + .15 * mott, .2, 1.); roughnessFactor = mix(roughnessFactor, .24, gore);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float k = skinH(vRest); vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1);
        vec3 gr = sign(det) * (dFdx(k) * r1 + dFdy(k) * r2) * .0009; normal = normalize(abs(det) * normal - gr); }`);
  };
  const mesh = new THREE.SkinnedMesh(g, skin); mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
  const b = {}, bones = [];
  h.bones.forEach(([name, par, j]) => { const q = new THREE.Bone(); q.name = name; const p = par >= 0 ? h.bones[par][2] : [0, 0, 0]; q.position.set(j[0] - p[0], j[1] - p[1], j[2] - p[2]); if (par >= 0) bones[par].add(q); bones.push(q); b[name] = q; });
  mesh.add(bones[0]); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones));
  const root = new THREE.Group(); root.add(mesh);

  // ---- teeth: long, brown and crowded
  const tm = new THREE.MeshPhysicalMaterial({ color: 0x8d7a55, roughness: 0.35, clearcoat: 0.5 });
  const H = [0, 1.93, 0.035], Jw = [0, 1.945, 0.05], HZ = 0.045;
  const tooth = (parent, pj, x, y, z, len, r, down, lean) => {
    const t = new THREE.Mesh(new THREE.ConeGeometry(r, len, 7, 3).translate(0, len / 2, 0), tm); const p = t.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * 0.7 + Math.pow(p.getY(i) / len, 2) * -0.003); t.geometry.computeVertexNormals();
    t.position.set(x - pj[0], y - pj[1], z - pj[2]); t.rotation.set(down ? Math.PI + 0.1 : 0.1, 0, lean); parent.add(t); };
  for (let i = 0; i < 13; i++) { const u = i / 12 * 2 - 1, r = Math.random; tooth(b.head, H, u * 0.029, 1.93 + 0.011 - u * u * 0.014, HZ + 0.094 - u * u * 0.030, 0.013 + r() * 0.009 + (Math.abs(Math.abs(u) - 0.5) < 0.1 ? 0.007 : 0), 0.0029, true, u * 0.12 + (r() - 0.5) * 0.25); }
  for (let i = 0; i < 12; i++) { const u = i / 11 * 2 - 1, r = Math.random; tooth(b.jaw, Jw, u * 0.026, 1.93 - 0.055 + u * u * 0.016, HZ + 0.091 - u * u * 0.030, 0.011 + r() * 0.009, 0.0027, false, u * -0.12 + (r() - 0.5) * 0.3); }
  // ---- eyes: small, dead, catching the torch
  const em = new THREE.MeshPhysicalMaterial({ color: 0x6e6a58, roughness: 0.08, clearcoat: 1, emissive: 0xcfd6c0, emissiveIntensity: 0.02 }), pm = new THREE.MeshBasicMaterial({ color: 0x050505 });
  const eyes = []; for (const s of [-1, 1]) { const e = new THREE.Group(); e.position.set(s * 0.031, 0.070, 0.010 + 0.070); const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0108, 20, 14), em), pu = new THREE.Mesh(new THREE.SphereGeometry(0.0030, 10, 8), pm); pu.position.z = 0.0092; e.add(ball, pu); b.head.add(e); eyes.push(e); }
  // ---- wet hair, thin, hanging over the face
  { const P = [], I = [], N = []; let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let c = 0; c < 170; c++) { const a = R() * 6.283, e = 0.12 + R() * 0.95; const front = Math.sin(a) > 0.5; if (front && Math.abs(Math.cos(a)) < 0.74 && R() < 0.95) continue;
      const L = (front ? 0.15 : 0.24) + R() * 0.24, cx = Math.cos(a) * Math.sin(e), cz = Math.sin(a) * Math.sin(e), cy = Math.cos(e); const st = 5 + (R() * 9 | 0);
      for (let q = 0; q < st; q++) { const jx = (R() - 0.5) * 0.03, jz = (R() - 0.5) * 0.03, w = 0.0007 + R() * 0.0008, ph = R() * 6, base = P.length / 3; const l = L * (0.6 + R() * 0.5);
        for (let k = 0; k <= 12; k++) { const t = k / 12; // over the skull first, then straight down
          const ar = Math.min(1, t * 2.4), ee = e + (1.62 - e) * ar, rad = 1 + 0.03 * ar; let x = Math.cos(a) * Math.sin(ee) * 0.083 * rad, y = 0.125 + Math.cos(ee) * 0.112 * rad, z = -0.002 + Math.sin(a) * Math.sin(ee) * 0.104 * rad;
          const f = Math.max(0, t - 0.416) / 0.584; y -= f * l; x *= 1 - f * 0.12; x += jx * (0.4 + f) + Math.sin(f * 7 + ph) * 0.009 * f; z += jz * (0.4 + f) + Math.cos(f * 6 + ph) * 0.009 * f;
          const ww = w * (1 - t * 0.75), tx = -Math.sin(a), tz = Math.cos(a); P.push(x - tx * ww, y, z - tz * ww, x + tx * ww, y, z + tz * ww); N.push(Math.cos(a), 0.3, Math.sin(a), Math.cos(a), 0.3, Math.sin(a));
          if (k) { const v = base + k * 2; I.push(v - 2, v - 1, v, v - 1, v + 1, v); } } } }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); hg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); hg.setIndex(I);
    const hm = new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ color: 0x060504, roughness: 0.6, side: THREE.DoubleSide })); hm.castShadow = false; hm.position.z = 0.010; hm.frustumCulled = false; b.head.add(hm); }

  // ---- movement: springs in every joint (so weight carries through and settles), feet that plant, hands that reach
  const L = THREE.MathUtils.lerp, cl = THREE.MathUtils.clamp, V = () => new THREE.Vector3(), Qn = () => new THREE.Quaternion(), T = {}, SP = {}, E0 = new THREE.Euler();
  for (const n in b) { T[n] = [0, 0, 0]; SP[n] = { x: [0, 0, 0], v: [0, 0, 0] }; }
  const len1 = { arm: b.foreL.position.length(), leg: b.shinL.position.length() }, len2 = { arm: b.handL.position.length(), leg: b.footL.position.length() };
  const n1 = (t, s) => Math.sin(t * 1.00 + s * 5.1) * 0.5 + Math.sin(t * 2.17 + s * 9.7) * 0.3 + Math.sin(t * 4.31 + s * 3.3) * 0.2; // smooth noise, -1..1
  const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), ax = V(), ay = V(), az = V();
  const frame = (m, d, p) => { ay.copy(d).normalize(); az.copy(p).addScaledVector(ay, -p.dot(ay)).normalize(); ax.crossVectors(ay, az); return m.makeBasis(ax, ay, az); };
  const q1 = Qn(), q2 = Qn(), q3 = Qn(), A = V(), D = V(), K = V(), W1 = V(), W2 = V(), pl = V();
  // turn a bone so that (its own direction, its own side) points along (direction, side) in the world
  const aimBone = (q, dr, sr, dw, sw, w = 1) => { q1.setFromRotationMatrix(frame(mA, dw, sw).multiply(frame(mB, dr, sr).invert())); q.parent.getWorldQuaternion(q2).invert(); q3.copy(q2).multiply(q1); if (w >= 1) q.quaternion.copy(q3); else q.quaternion.slerp(q3, w); q.updateWorldMatrix(false, false); };
  const REST = { leg: V().set(0, 0, 1), arm: V().set(0, 0, -1) };
  function limb(kind, up, lo, end, target, pole, w = 1) { // two-bone reach
    const a = b[up], c = b[lo], e = b[end], l1 = len1[kind], l2 = len2[kind]; a.updateWorldMatrix(true, false); a.getWorldPosition(A); D.copy(target).sub(A); const d = cl(D.length(), 0.12, (l1 + l2) * 0.999); D.normalize();
    const ca = cl((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca); pl.copy(pole).addScaledVector(D, -pole.dot(D)).normalize(); K.copy(A).addScaledVector(D, ca * l1).addScaledVector(pl, sa * l1); W1.copy(K).sub(A); W2.copy(A).addScaledVector(D, d).sub(K);
    aimBone(a, c.position, REST[kind], W1, pl, w); aimBone(c, e.position, REST[kind], W2, pl, w); e.updateWorldMatrix(false, false);
  }
  const FD = V().set(0, -1, 0), PN = V();
  const M = { root, b, mesh, skin, em, blood, limb, phase: 0, twist: 0, tilt: 0, tw: { next: 2, t: 0, a: [0, 0, 0] }, gait: 0, side: 0,
    aimHand(n, fingers, palm, w = 1) { PN.set(n === 'L' ? -1 : 1, 0, 0); aimBone(b['hand' + n], FD, PN, fingers, palm, w); },
    // mode: stand | loom | rush | kill | rip ; speed = how fast it is really moving over the floor (m/s), so the feet never slide
    pose(t, dt, mode, speed = 0) {
      const S = (n, x, y = 0, z = 0) => { const q = T[n]; q[0] = x; q[1] = y; q[2] = z; }, run = mode === 'rush', wild = run || mode === 'kill' || mode === 'rip', walk = !run && speed > 0.25;
      const curl = (n, s, a, c) => { S('fing' + n, 0, 0, -s * a); S('tip' + n, 0, 0, -s * c); };
      // now and then something in the neck or a shoulder lets go
      const w = M.tw; if ((w.next -= dt) < 0) { w.next = 0.8 + Math.random() * (wild ? 0.9 : 4.5); w.t = 0.07 + Math.random() * 0.1; w.a = [0, 0, 0].map(() => (Math.random() - 0.5) * (wild ? 0.7 : 0.95)); } const tw = (w.t -= dt) > 0 ? w.a : [0, 0, 0];
      M.gait = L(M.gait, run || walk ? 1 : 0, 1 - Math.exp(-dt * 10)); const duty = run ? 0.36 : 0.62, stride = run ? 1.05 : 0.62; if (run || walk) M.phase = (M.phase + dt * speed * duty / stride) % 1; const ph = M.phase, C = Math.cos(ph * Math.PI * 2), Sn = Math.sin(ph * Math.PI * 2), breath = Math.sin(t * (wild ? 5.5 : 1.15)), sag = n1(t * 0.35, 1);
      let hy = 1.08, hx = 0, hz = 0;
      if (run) { // low, falling forward, clawing itself along
        hy = 0.93 + Math.cos(ph * Math.PI * 4 + 0.6) * 0.045; hx = Sn * 0.03; S('hips', 0.42 + Math.cos(ph * 12.566) * 0.05, C * 0.24, Sn * 0.10); S('spine', 0.26, -C * 0.18, -Sn * 0.06); S('chest', 0.24, -C * 0.30, -Sn * 0.08); S('neck', -0.46 + tw[0] * 0.4, C * 0.10, tw[2]); S('head', -0.42 + Math.cos(ph * 12.566 + 1) * 0.06, C * 0.12 + tw[1], M.tilt + n1(t * 6, 2) * 0.16); S('jaw', 0.55 + n1(t * 9, 3) * 0.14);
        for (const [n, s] of [['L', 1], ['R', -1]]) { const q = s * C, c = s * Sn; S('arm' + n, -1.02 + q * 0.95, s * 0.1, s * (0.20 + Math.max(0, c) * 0.25)); S('fore' + n, -0.75 - Math.max(0, -q) * 0.55 + c * 0.2, 0, 0); S('hand' + n, 0.1, 0, s * (0.35 - q * 0.5)); curl(n, s, 0.25 + Math.max(0, q) * 0.7, 0.45 + Math.max(0, q) * 0.5); }
      } else if (mode === 'kill') {
        hy = 0.95; S('hips', 0.2); S('spine', 0.2 + breath * 0.02); S('chest', 0.24 + breath * 0.05, n1(t * 5, 5) * 0.06); S('neck', -0.28 + n1(t * 11, 6) * 0.06, 0, tw[2] * 0.5); S('head', -0.24 + n1(t * 13, 7) * 0.07, n1(t * 12, 8) * 0.08, 0.10 + n1(t * 7, 9) * 0.16 + tw[2] * 0.4); S('jaw', 0.80 + n1(t * 17, 10) * 0.10);
        for (const [n, s] of [['L', 1], ['R', -1]]) { S('arm' + n, -1.45, -s * 0.1, s * 0.22); S('fore' + n, -0.5); S('hand' + n, -0.5, 0, 0); curl(n, s, 0.38 + n1(t * 8, s) * 0.12, 0.55 + n1(t * 9, s + 4) * 0.12); }
      } else if (mode === 'rip') { // stooped behind you, one arm straight through
        hy = 0.92; S('hips', 0.10, -0.12); S('spine', 0.10); S('chest', 0.12, 0.35); S('neck', -0.05); S('head', -0.05 + n1(t * 4, 2) * 0.05, 0, 0.35); S('jaw', 0.4 + breath * 0.1); S('armL', -0.6, 0, 0.3); S('foreL', -0.9); S('handL', 0); curl('L', 1, 0.5, 0.7); S('armR', -1.4); S('foreR', -0.1); S('handR', 0);
        const g = M.grip ?? 0.6; curl('R', -1, 0.62 + g * 0.55, 0.85 + g * 0.75);
      } else if (mode === 'loom') { // bent over you, head on one side, listening
        hy = 1.05 + breath * 0.004; hx = sag * 0.03; S('hips', 0.12, sag * 0.05 + (walk ? C * 0.14 : 0), walk ? Sn * 0.05 : sag * 0.03); S('spine', 0.18 + breath * 0.02, walk ? -C * 0.1 : 0, -sag * 0.03); S('chest', 0.34 + breath * 0.045, walk ? -C * 0.14 : 0); S('neck', 0.10 + tw[0] * 0.3, 0, 0.12 + tw[2] * 0.5); S('head', -0.14 - breath * 0.03, tw[1] + n1(t * 0.5, 12) * 0.12, 0.40 + n1(t * 0.45, 4) * 0.17 + tw[2]); S('jaw', 0.07 + Math.max(0, breath) * 0.13);
        for (const [n, s] of [['L', 1], ['R', -1]]) { S('arm' + n, -0.48 + n1(t * 0.6, s) * 0.09 + (walk ? s * C * 0.22 : 0), 0, s * 0.07); S('fore' + n, -0.80 + n1(t * 0.7, s + 3) * 0.10); S('hand' + n, -0.15, 0, -s * 0.2); curl(n, s, 0.30 + n1(t * 1.6, s + 7) * 0.22, 0.45 + n1(t * 1.6 - 0.5, s + 7) * 0.30); }
      } else { // standing: almost still, which is worse
        hy = 1.09 + breath * 0.003; hx = sag * 0.035; S('hips', 0.02, sag * 0.04, sag * 0.04); S('spine', 0.05 + breath * 0.012, 0, -sag * 0.05); S('chest', 0.13 + breath * 0.035); S('neck', 0.16 + tw[0] * 0.3, 0, 0.1); S('head', 0.02 + n1(t * 0.4, 11) * 0.05, M.twist + tw[1], 0.32 + M.tilt + n1(t * 0.3, 6) * 0.06 + tw[2]); S('jaw', 0.03 + Math.max(0, breath) * 0.03);
        for (const [n, s] of [['L', 1], ['R', -1]]) { S('arm' + n, 0.02 + n1(t * 0.5, s) * 0.04, 0, -s * 0.10 + sag * 0.03); S('fore' + n, -0.17 + tw[0] * 0.2); S('hand' + n, 0.02, 0, -s * 0.05); curl(n, s, 0.16 + n1(t * 0.9, s + 7) * 0.12, 0.28 + n1(t * 0.9 - 0.6, s + 7) * 0.18); }
      }
      // springs
      const steps = Math.min(60, Math.max(1, Math.ceil(dt / 0.012))), h = dt / steps;
      for (const n in SP) { const q = SP[n], g = T[n], core = n === 'hips' || n === 'spine' || n === 'chest', small = n[0] === 'f' && n[1] === 'i' || n[0] === 't'; const w0 = (wild ? 24 : 10) * (core ? 0.85 : small ? 1.5 : n === 'head' || n === 'jaw' ? 1.25 : 1), z2 = 2 * (core ? 0.9 : 0.58) * w0; for (let k = 0; k < steps; k++) for (let i = 0; i < 3; i++) { q.v[i] += ((g[i] - q.x[i]) * w0 * w0 - q.v[i] * z2) * h; q.x[i] += q.v[i] * h; } b[n].quaternion.setFromEuler(E0.set(q.x[0], q.x[1], q.x[2])); }
      const k = 1 - Math.exp(-dt * (wild ? 20 : 7)); b.hips.position.set(L(b.hips.position.x, hx, k), L(b.hips.position.y, hy, k), L(b.hips.position.z, hz, k)); root.updateMatrixWorld(true);
      // feet: planted while they carry weight, then swung through
      root.getWorldQuaternion(QR); const fwd = P1.set(0, 0, 1).applyQuaternion(QR);
      for (const [n, s] of [['L', 1], ['R', -1]]) { const f = (ph + (s > 0 ? 0 : 0.5)) % 1; let z, y, pitch; if (f < duty) { const u = f / duty; z = stride * (0.5 - u); y = 0; pitch = u > 0.7 ? (u - 0.7) * 2.2 : -0.25 * Math.max(0, 0.25 - u) * 4; } else { const u = (f - duty) / (1 - duty), e = u * u * (3 - 2 * u); z = stride * (e - 0.5); y = Math.sin(u * Math.PI) * (run ? 0.30 : 0.11); pitch = (1 - u) * (run ? 1.1 : 0.66) - u * 0.25; }
        const lift = Math.max(0, pitch) * 0.09, still = 1 - M.gait; P2.set(s * (run ? 0.09 : 0.125) , 0.09 + (y + lift) * M.gait, (z + (run ? 0.10 : 0)) * M.gait + still * (s > 0 ? 0.09 : -0.10)); root.localToWorld(P2); PK.copy(fwd).addScaledVector(P3.set(1, 0, 0).applyQuaternion(QR), s * 0.18); limb('leg', 'leg' + n, 'shin' + n, 'foot' + n, P2, PK);
        const ft = b['foot' + n]; ft.parent.getWorldQuaternion(q2).invert(); q1.copy(QR).multiply(q3.setFromEuler(E0.set(pitch * M.gait, s * 0.12, 0))); ft.quaternion.copy(q2.multiply(q1)); }
      root.updateMatrixWorld(true);
    } };
  const QR = Qn(), P1 = V(), P2 = V(), P3 = V(), PK = V();
  M.pose(0, 1, 'stand'); return M;
}
