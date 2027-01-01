// Crystalize — city life. People walking the sidewalks (they step round things, stare at you, wave back,
// take photos, give directions and stumble if you barge into them), pigeons that scatter and fly off,
// loose props you can kick (cones, boxes, bags, bins, balls — cars send them flying), fire hydrants you can
// open, steam from manholes and footprints in the snow. Everything is instanced: a few draw calls in total.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CURB } from './city.js';
import { rng, radial } from './tex.js';

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), SC = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function trs(out, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) { Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')); return out.compose(V.set(x, y, z), Q, SC.set(s, s, s)); }
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// ---- soft (non-glowing) particles: steam, spray, dust ----------------------------------------------------
export class SoftPoints {
  constructor(parent, n = 800) {
    this.n = n; this.i = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.size = new Float32Array(n); this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.grav = new Float32Array(n); this.drag = new Float32Array(n); this.grow = new Float32Array(n); this.a0 = new Float32Array(n); this.floor = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, scale: { value: 600 } }]),
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float scale;
        #include <fog_pars_vertex>
        void main(){ vC = color; vA = alpha; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / -mvPosition.z; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; varying float vA;
        #include <fog_pars_fragment>
        void main(){ float a = texture2D(map, gl_PointCoord).a * vA; if (a < 0.004) discard; gl_FragColor = vec4(vC, a);
        #include <fog_fragment>
        }`,
      transparent: true, depthWrite: false, fog: true,
    });
    m.uniforms.map.value = radial('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64);
    this.mesh = new THREE.Points(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; parent.add(this.mesh);
  }
  emit(x, y, z, vx, vy, vz, col, size, life, { grav = 0, drag = 0.5, grow = 0, alpha = 1, floor = -99 } = {}) {
    const i = this.i = (this.i + 1) % this.n;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.col.set([col.r, col.g, col.b], i * 3);
    this.size[i] = size; this.life[i] = life; this.max[i] = life; this.grav[i] = grav; this.drag[i] = drag; this.grow[i] = grow; this.a0[i] = alpha; this.floor[i] = floor;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.exp(-this.drag[i] * dt), o = i * 3;
      this.vel[o] *= k; this.vel[o + 1] = this.vel[o + 1] * k - this.grav[i] * dt; this.vel[o + 2] *= k;
      this.pos[o] += this.vel[o] * dt; this.pos[o + 1] += this.vel[o + 1] * dt; this.pos[o + 2] += this.vel[o + 2] * dt;
      if (this.pos[o + 1] < this.floor[i]) this.life[i] = 0;
      this.size[i] += this.grow[i] * dt;
      const f = this.life[i] / this.max[i]; this.alpha[i] = this.a0[i] * Math.min(1, f * 2) * Math.min(1, (1 - f) * 8);
    }
    const g = this.mesh.geometry; for (const a of ['position', 'alpha', 'color', 'size']) g.attributes[a].needsUpdate = true;
  }
}

// ---- people ------------------------------------------------------------------------------------------
function personParts() {
  const cap = (r, l, y) => new THREE.CapsuleGeometry(r, l, 4, 10).translate(0, y, 0);
  return {
    pelvis: new THREE.CapsuleGeometry(0.12, 0.12, 4, 10).rotateZ(Math.PI / 2).scale(1, 1, 0.85).translate(0, 0, 0),
    torso: cap(0.155, 0.3, 0.3).scale(1.22, 1, 0.72),
    head: mergeGeometries([new THREE.CylinderGeometry(0.048, 0.055, 0.09, 10).translate(0, 0.03, 0), new THREE.SphereGeometry(0.104, 16, 12).scale(0.9, 1.12, 1).translate(0, 0.15, 0.005), new THREE.SphereGeometry(0.02, 6, 4).translate(0, 0.14, 0.1)]),
    hair: new THREE.SphereGeometry(0.113, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.92, 1.08, 1.03).translate(0, 0.162, -0.01),
    uArm: cap(0.05, 0.2, -0.14),
    fArm: mergeGeometries([cap(0.042, 0.18, -0.13), new THREE.SphereGeometry(0.047, 8, 6).scale(0.8, 1.15, 0.6).translate(0, -0.285, 0)]),
    thigh: cap(0.072, 0.3, -0.22),
    shin: cap(0.056, 0.32, -0.215),
    shoe: new THREE.BoxGeometry(0.1, 0.075, 0.25).translate(0, -0.025, 0.045),
    umbrella: mergeGeometries([new THREE.ConeGeometry(0.62, 0.3, 10, 1, true).translate(0, 0.15, 0), new THREE.CylinderGeometry(0.012, 0.012, 0.85, 5).translate(0, -0.35, 0)].map(g => g.toNonIndexed())),
  };
}
const PALETTES = {
  casual: { top: [0x2f5d8a, 0xd8d4c8, 0x8a2f2f, 0x2e3a2e, 0xc8a24a, 0x6a4a7a, 0xe6e6e6, 0x1e1e22, 0x4f7f6f, 0xb85c38], bottom: [0x2b3448, 0x1d1f24, 0x6b5a45, 0x3e4a5c, 0x8a8478, 0x24282f] },
  winter: { top: [0x22262c, 0x5a2a2a, 0x2c3e55, 0x6b5a3e, 0x3e4a3a, 0x8a8a8a, 0x1a1a1e, 0x7a3a2a], bottom: [0x1d1f24, 0x2b3448, 0x3a3530, 0x24282f] },
  night: { top: [0x1a1c22, 0x2a2e38, 0x3a2430, 0x22303a, 0x5a5a62, 0x14161a, 0x6a2a3a], bottom: [0x14161a, 0x1d1f24, 0x2b3448] },
  desert: { top: [0xe8dcc0, 0xf2f2ee, 0xc8a070, 0x8aa0b0, 0xd06a3a, 0xa8b890, 0xffffff], bottom: [0xc8b8a0, 0x6b5a45, 0x8a8478, 0x2b3448, 0xe6e0d0] },
};
const SKIN = [0xf1c8a8, 0xe0ac88, 0xc68a62, 0xa5694a, 0x7d4a32, 0x5a3424, 0xf5d5bc];
const HAIR = [0x1b1410, 0x2e2018, 0x4a3020, 0x6e4a2a, 0xa8824a, 0x8a8a8a, 0x111111, 0xc8b090];
const SAY_BUMP = ['Hey!', 'Watch it!', 'Whoa!', 'Oof!', 'Excuse me!', 'Careful!', 'Hey, glass guy!'];
const SAY_LOOK = ['Is that… a prism?', 'Cool costume!', 'Whoa, he glows!', 'Mommy, look!', 'Neat.', 'What are you?'];

// ---- pigeons -------------------------------------------------------------------------------------------
function birdParts() {
  const body = mergeGeometries([
    new THREE.SphereGeometry(0.1, 10, 8).scale(0.8, 0.78, 1.4).translate(0, 0, 0),
    new THREE.SphereGeometry(0.055, 8, 6).translate(0, 0.08, 0.125),
    new THREE.ConeGeometry(0.014, 0.05, 5).rotateX(Math.PI / 2).translate(0, 0.075, 0.19),
    new THREE.BoxGeometry(0.09, 0.012, 0.13).translate(0, 0.015, -0.17),
  ].map(g => g.toNonIndexed()));
  const wing = new THREE.BoxGeometry(0.22, 0.012, 0.11).translate(0.11, 0, -0.01);
  return { body, wingR: wing, wingL: wing.clone().scale(-1, 1, 1) };
}

// ---- loose props ---------------------------------------------------------------------------------------
const PROP = {
  cone: { r: 0.2, h: 0.72, mass: 0.4, e: 0.3, mu: 5, settle: 'axis' },
  box: { r: 0.26, h: 0.5, mass: 0.55, e: 0.2, mu: 6.0, settle: 'box' },
  bag: { r: 0.28, h: 0.48, mass: 0.8, e: 0.1, mu: 8.0, settle: 'up' },
  bin: { r: 0.3, h: 0.95, mass: 3.2, e: 0.2, mu: 3.0, settle: 'axis' },
  ball: { r: 0.17, h: 0.34, mass: 0.22, e: 0.62, mu: 0.45, settle: 'ball' },
};
function propGeo(kind) {
  const vc = (g, c) => { g = g.toNonIndexed(); const n = g.attributes.position.count, a = new Float32Array(n * 3), col = new THREE.Color(c); for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  if (kind === 'cone') return mergeGeometries([
    vc(new THREE.BoxGeometry(0.4, 0.04, 0.4).translate(0, -0.34, 0), 0x1a1a1a),
    vc(new THREE.CylinderGeometry(0.035, 0.155, 0.68, 14, 1).translate(0, 0.0, 0), 0xff5a10),
    vc(new THREE.CylinderGeometry(0.084, 0.106, 0.12, 14, 1, true).scale(1.02, 1, 1.02).translate(0, 0.02, 0), 0xf4f4f0),
  ]);
  if (kind === 'box') return mergeGeometries([vc(new THREE.BoxGeometry(0.5, 0.5, 0.5), 0xb08a5a), vc(new THREE.BoxGeometry(0.51, 0.505, 0.07), 0xc8b490)]);
  if (kind === 'bag') return mergeGeometries([vc(new THREE.SphereGeometry(0.26, 12, 9).scale(1, 0.85, 0.9).translate(0, -0.03, 0), 0x141416), vc(new THREE.ConeGeometry(0.06, 0.12, 6).translate(0, 0.24, 0), 0x141416)]);
  if (kind === 'bin') return mergeGeometries([vc(new THREE.CylinderGeometry(0.3, 0.27, 0.95, 16), 0x2c3a32), vc(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 16).translate(0, 0.48, 0), 0x1e2822)]);
  return mergeGeometries([vc(new THREE.IcosahedronGeometry(0.17, 1), 0xf2f2f2)]);
}

export function buildLife(city, st, Q8, parent, traffic) {
  const r = rng(st.seed + 777);
  const group = new THREE.Group(); parent.add(group);
  const soft = new SoftPoints(group, 900);
  const events = [];

  // ---------------------------------------------------------------- pedestrians
  const pal = st.snow ? PALETTES.winter : st.night ? PALETTES.night : st.dry ? PALETTES.desert : PALETTES.casual;
  const rain = st.weather === 'rain';
  const peds = [];
  const blocks = city.blockInfo;
  const per = (st.night ? 2.4 : 3.6) * (Q8.trees < 1 ? 0.6 : 1);
  for (const b of blocks) {
    const n = Math.round(per * (b.type === 'plaza' ? 1.6 : b.type === 'park' ? 1.2 : 1) * (0.7 + r() * 0.6));
    for (let k = 0; k < n; k++) {
      const pick = a => a[Math.floor(r() * a.length)];
      const top = pick(pal.top), skin = pick(SKIN);
      peds.push({
        blk: b, u: r(), dir: r() < 0.5 ? 1 : -1, speed: 1.05 + r() * 0.55, base: 0, inset: 1 + r() * 2.8, tInset: 0, phase: r() * 6.28, yaw: 0, s: 0.92 + r() * 0.14,
        state: 'walk', timer: 0, headYaw: 0, look: 0, checkT: r() * 0.3, x: 0, z: 0, seg: 0, sayCool: 0, photoDone: false,
        cTop: new THREE.Color(top), cBot: new THREE.Color(pick(pal.bottom)), cSkin: new THREE.Color(skin), cHair: new THREE.Color(st.snow && r() < 0.5 ? pick([0x8a2a2a, 0x2a3a5a, 0xd8d8d0, 0x3a5a3a]) : pick(HAIR)),
        cArm: new THREE.Color(st.snow || st.night || r() < 0.4 ? top : skin), cShoe: new THREE.Color(pick([0x1a1a1a, 0x2a2018, 0xe8e8e8, 0x3a3a44])),
        umb: rain && r() < 0.7, cUmb: new THREE.Color(pick([0x111111, 0x1a2a4a, 0x7a1a1a, 0x2a4a3a, 0x444444, 0xc8a020])), vis: true, hidden: false,
      });
    }
  }
  for (const p of peds) { p.base = p.speed; p.tInset = p.inset; }
  const PP = personParts();
  const clothMat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0 });
  const skinMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
  const umbMat = new THREE.MeshStandardMaterial({ roughness: 0.4, side: THREE.DoubleSide });
  const nP = peds.length;
  const mkI = (geo, mat, count, shadow = true) => { const im = new THREE.InstancedMesh(geo, mat, Math.max(1, count)); im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(im); return im; };
  const IM = {
    pelvis: mkI(PP.pelvis, clothMat, nP), torso: mkI(PP.torso, clothMat, nP), head: mkI(PP.head, skinMat, nP), hair: mkI(PP.hair, clothMat, nP, false),
    uArm: mkI(PP.uArm, clothMat, nP * 2), fArm: mkI(PP.fArm, skinMat, nP * 2), thigh: mkI(PP.thigh, clothMat, nP * 2), shin: mkI(PP.shin, clothMat, nP * 2), shoe: mkI(PP.shoe, clothMat, nP * 2, false),
    umb: mkI(PP.umbrella, umbMat, nP),
  };
  peds.forEach((p, i) => {
    IM.pelvis.setColorAt(i, p.cBot); IM.torso.setColorAt(i, p.cTop); IM.head.setColorAt(i, p.cSkin); IM.hair.setColorAt(i, p.cHair); IM.umb.setColorAt(i, p.cUmb);
    for (const s of [0, 1]) { IM.uArm.setColorAt(i * 2 + s, p.cTop); IM.fArm.setColorAt(i * 2 + s, p.cArm); IM.thigh.setColorAt(i * 2 + s, p.cBot); IM.shin.setColorAt(i * 2 + s, p.cBot); IM.shoe.setColorAt(i * 2 + s, p.cShoe); }
  });
  peds.forEach((p, i) => { hidePed(i); p.hidden = true; });

  function loopPos(p, inset, du = 0) {
    const b = p.blk, x0 = b.X0 + inset, x1 = b.X1 - inset, z0 = b.Z0 + inset, z1 = b.Z1 - inset, w = x1 - x0, h = z1 - z0, L = 2 * (w + h);
    let s = (((p.u + du) % 1) + 1) % 1 * L;
    if (s < w) return [x0 + s, z0, 0, L]; s -= w;
    if (s < h) return [x1, z0 + s, 1, L]; s -= h;
    if (s < w) return [x1 - s, z1, 2, L]; s -= w;
    return [x0, z1 - s, 3, L];
  }
  const SEG_H = [[1, 0], [0, 1], [-1, 0], [0, -1]], SEG_IN = [[0, 1], [-1, 0], [0, -1], [1, 0]];
  function blockedAt(x, z, rad = 0.34) {
    for (const b of city.near(x - rad, x + rad, z - rad, z + rad)) {
      if (b.top < CURB + 0.2 || b.y0 > 1.9) continue;
      const cx = Math.max(b.x0, Math.min(x, b.x1)), cz = Math.max(b.z0, Math.min(z, b.z1));
      if ((cx - x) ** 2 + (cz - z) ** 2 < rad * rad) return true;
    }
    return false;
  }
  const INSETS = [1.0, 1.6, 2.2, 2.8, 3.4, 3.95];

  const M = {}; for (const k of ['base', 'torso', 'head', 'tmp', 'ua', 'fa', 'th', 'sh', 'so', 'loc']) M[k] = new THREE.Matrix4();
  function placePed(p, i, t) {
    const sp = p.state === 'walk' ? p.speed : 0;
    const walkAmp = Math.min(1, sp / 1.2);
    const sw = Math.sin(p.phase);
    const bob = Math.abs(Math.cos(p.phase)) * 0.035 * walkAmp;
    let lean = 0.04 * walkAmp, tilt = 0, hipL = sw * 0.42 * walkAmp, hipR = -hipL;
    let kneeL = Math.max(0, Math.sin(p.phase + 1.4)) * 0.75 * walkAmp + 0.04, kneeR = Math.max(0, Math.sin(p.phase + 1.4 + Math.PI)) * 0.75 * walkAmp + 0.04;
    let shL = hipL * 0.85, shR = hipR * 0.85, elL = -0.25 - 0.2 * walkAmp, elR = elL, rzL = -0.08, rzR = 0.08;
    const tt = t + i * 1.7;
    if (p.state === 'talk') { shL = -0.35 + Math.sin(tt * 3.1) * 0.25; shR = -0.45 + Math.sin(tt * 2.3 + 1) * 0.3; elL = -1.1 + Math.sin(tt * 4) * 0.2; elR = -1.0; }
    else if (p.state === 'wave') { shR = -2.75; rzR = 0.25 + Math.sin(tt * 11) * 0.35; elR = -0.35; }
    else if (p.state === 'photo') { shL = shR = -1.45; elL = elR = -1.0; rzL = 0.35; rzR = -0.35; }
    else if (p.state === 'stumble') { const k = Math.min(1, p.timer); tilt = -0.32 * k; shL = shR = -1.6 * k; rzL = -0.9 * k; rzR = 0.9 * k; elL = elR = -0.3; kneeL = kneeR = 0.4 * k; }
    else if (p.state === 'stop' || p.state === 'look') { const br = Math.sin(tt * 1.7) * 0.03; shL = 0.05 + br; shR = 0.05 - br; elL = elR = -0.15; }
    if (p.umb && p.state !== 'wave' && p.state !== 'photo') { shR = -0.55; elR = -1.35; rzR = -0.1; }
    const s = p.s;
    trs(M.base, p.x, CURB, p.z, tilt, p.yaw, 0, s);
    // legs
    for (const side of [0, 1]) {
      const sx = side ? 0.095 : -0.095, hip = side ? hipR : hipL, knee = side ? kneeR : kneeL;
      M.th.multiplyMatrices(M.base, trs(M.loc, sx, 0.93 + bob, 0, -hip, 0, 0)); IM.thigh.setMatrixAt(i * 2 + side, M.th);
      M.sh.multiplyMatrices(M.th, trs(M.loc, 0, -0.45, 0, knee, 0, 0)); IM.shin.setMatrixAt(i * 2 + side, M.sh);
      M.so.multiplyMatrices(M.sh, trs(M.loc, 0, -0.44, 0, hip - knee, 0, 0)); IM.shoe.setMatrixAt(i * 2 + side, M.so);
    }
    M.tmp.multiplyMatrices(M.base, trs(M.loc, 0, 0.97 + bob, 0)); IM.pelvis.setMatrixAt(i, M.tmp);
    M.torso.multiplyMatrices(M.base, trs(M.loc, 0, 0.98 + bob, 0, lean, Math.sin(p.phase) * 0.08 * walkAmp, 0)); IM.torso.setMatrixAt(i, M.torso);
    M.head.multiplyMatrices(M.torso, trs(M.loc, 0, 0.6, 0, p.state === 'photo' ? 0.15 : 0, p.headYaw, 0)); IM.head.setMatrixAt(i, M.head); IM.hair.setMatrixAt(i, M.head);
    for (const side of [0, 1]) {
      const sx = side ? 0.215 : -0.215, sh = side ? shR : shL, el = side ? elR : elL, rz = side ? rzR : rzL;
      M.ua.multiplyMatrices(M.torso, trs(M.loc, sx, 0.5, 0, sh, 0, rz)); IM.uArm.setMatrixAt(i * 2 + side, M.ua);
      M.fa.multiplyMatrices(M.ua, trs(M.loc, 0, -0.29, 0, el, 0, 0)); IM.fArm.setMatrixAt(i * 2 + side, M.fa);
      if (side === 1 && p.umb && !p.hidden) { M.tmp.multiplyMatrices(M.torso, trs(M.loc, 0.14, 1.22, 0.1, 0.06, 0, -0.06)); IM.umb.setMatrixAt(i, M.tmp); }
    }
  }
  function hidePed(i) {
    for (const k of ['pelvis', 'torso', 'head', 'hair', 'umb']) IM[k].setMatrixAt(i, ZERO);
    for (const k of ['uArm', 'fArm', 'thigh', 'shin', 'shoe']) { IM[k].setMatrixAt(i * 2, ZERO); IM[k].setMatrixAt(i * 2 + 1, ZERO); }
  }
  function say(p, text, dur = 2.4) { if (p.sayCool > 0 && dur < 4) return; p.sayCool = 6; events.push({ type: 'say', ped: p, text, dur }); }

  function updatePeds(dt, t, pl) {
    for (let i = 0; i < nP; i++) {
      const p = peds[i];
      const dpx = pl.x - p.x, dpz = pl.z - p.z, dpl = Math.hypot(dpx, dpz);
      const far = Math.abs(pl.x - (p.blk.X0 + p.blk.X1) / 2) > 190 || Math.abs(pl.z - (p.blk.Z0 + p.blk.Z1) / 2) > 190;
      if (far) { if (!p.hidden) { hidePed(i); p.hidden = true; } continue; }
      p.hidden = false;
      p.sayCool -= dt; p.timer -= dt;
      if (p.state !== 'walk' && p.timer <= 0) { p.state = 'walk'; p.photoDone = false; }
      // the glowing prism-person gets noticed
      const close = dpl < 7 && Math.abs(pl.y - CURB) < 3;
      if (p.state === 'walk' && close && dpl < 4.5 && r() < dt * 0.25) {
        if (r() < 0.45) { p.state = 'photo'; p.timer = 2.6; } else { p.state = 'look'; p.timer = 1.8 + r() * 1.5; if (r() < 0.5) say(p, SAY_LOOK[Math.floor(r() * SAY_LOOK.length)]); }
      }
      if (p.state === 'photo' && !p.photoDone && p.timer < 1.2) { p.photoDone = true; const hy = CURB + 1.55 * p.s; events.push({ type: 'photo', x: p.x + Math.sin(p.yaw) * 0.35, y: hy, z: p.z + Math.cos(p.yaw) * 0.35 }); }
      // turn to face you when interacting, otherwise face the walking direction
      let wantYaw;
      if (p.state === 'walk') {
        p.checkT -= dt;
        if (p.checkT <= 0) {
          p.checkT = 0.25 + r() * 0.1;
          // something in the way ahead? pick the nearest clear line on the sidewalk
          const L = loopPos(p, p.tInset)[3], du = p.dir * 1.3 / L;
          const ahead = loopPos(p, p.tInset, du);
          let avoid = blockedAt(ahead[0], ahead[1]);
          // you, standing in the way
          const seg = loopPos(p, p.inset)[2], hx = SEG_H[seg][0] * p.dir, hz = SEG_H[seg][1] * p.dir;
          const inFront = (dpx * hx + dpz * hz) > 0 && dpl < 2.2;
          if (avoid || inFront) {
            const pIn = dpx * SEG_IN[seg][0] + dpz * SEG_IN[seg][1];
            const cands = INSETS.slice().sort((a, b) => Math.abs(a - p.inset) - Math.abs(b - p.inset));
            for (const c of cands) {
              if (inFront && Math.abs(c - p.inset) < 0.5) continue;
              if (inFront && Math.sign(c - p.inset) === Math.sign(pIn) && Math.abs(pIn) > 0.2) continue;
              const a2 = loopPos(p, c, du), a3 = loopPos(p, c, du * 0.5);
              if (!blockedAt(a2[0], a2[1]) && !blockedAt(a3[0], a3[1])) { p.tInset = c; break; }
            }
          } else if (r() < 0.04) p.tInset = Math.max(1, Math.min(3.9, p.tInset + (r() - 0.5) * 0.8));
        }
        p.inset += (p.tInset - p.inset) * Math.min(1, dt * 1.6);
        const blockedNow = dpl < 0.95 && (dpx * Math.sin(p.yaw) + dpz * Math.cos(p.yaw)) > 0;
        const spd = blockedNow ? 0 : p.speed;
        const L = loopPos(p, p.inset)[3];
        p.u += p.dir * spd * dt / L;
        p.phase += spd * dt / 1.35 * Math.PI * 2;
        const lp = loopPos(p, p.inset);
        p.x = lp[0]; p.z = lp[1];
        const seg = lp[2];
        wantYaw = Math.atan2(SEG_H[seg][0] * p.dir, SEG_H[seg][1] * p.dir);
        // walking slightly toward the new line when changing insets
        wantYaw += (p.tInset - p.inset) * 0.25 * p.dir * (seg % 2 ? -1 : 1) * 0;
      } else {
        wantYaw = p.state === 'stumble' ? p.yaw : Math.atan2(dpx, dpz);
        if (p.state !== 'stumble') p.phase += 0;
      }
      p.yaw += angDiff(wantYaw, p.yaw) * Math.min(1, dt * (p.state === 'walk' ? 6 : 4));
      // heads follow you when you're close
      let hy = 0;
      if (close || p.state === 'look' || p.state === 'talk') hy = Math.max(-1.1, Math.min(1.1, angDiff(Math.atan2(dpx, dpz), p.yaw)));
      p.headYaw += (hy - p.headYaw) * Math.min(1, dt * 5);
      placePed(p, i, t);
    }
    for (const k of Object.keys(IM)) IM[k].instanceMatrix.needsUpdate = true;
  }
  // the player is solid to people: push out, and barging into someone makes them stumble
  function collidePlayer(pos, R, vel) {
    let res = null;
    for (const p of peds) {
      if (p.hidden) continue;
      const dx = pos.x - p.x, dz = pos.z - p.z; if (Math.abs(dx) > 1.2 || Math.abs(dz) > 1.2) continue;
      if (pos.y > CURB + 1.75 * p.s || pos.y + 1.9 < CURB) continue;
      const d = Math.hypot(dx, dz), min = R + 0.27;
      if (d >= min) continue;
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
      pos.x = p.x + nx * min; pos.z = p.z + nz * min;
      const into = -(vel.x * nx + vel.z * nz);
      if (into > 5 && p.state !== 'stumble') {
        p.state = 'stumble'; p.timer = 1.3; p.yaw = Math.atan2(dx, dz);
        say(p, SAY_BUMP[Math.floor(r() * SAY_BUMP.length)], 2);
        res = { ped: p, hard: true };
      } else if (into > 0) { vel.x += nx * into; vel.z += nz * into; res = res || { ped: p, hard: false }; }
    }
    return res;
  }
  function nearestPed(x, z, maxD = 2.4) {
    let best = null, bd = maxD;
    for (const p of peds) { if (p.hidden) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  function talk(p, text) { p.state = 'talk'; p.timer = 5.5; p.sayCool = 0; say(p, text, 5.2); }
  function wave(pl) {
    let n = 0;
    for (const p of peds) {
      if (p.hidden || p.state === 'stumble') continue;
      const d = Math.hypot(p.x - pl.x, p.z - pl.z);
      if (d < 16 && r() < 0.85) { const delay = 0.2 + d * 0.05 + r() * 0.4; setTimeout(() => { if (p.state !== 'stumble') { p.state = 'wave'; p.timer = 2 + r(); } }, delay * 1000); n++; }
    }
    return n;
  }

  // ---------------------------------------------------------------- pigeons (gulls at the harbor)
  const birds = [], flocks = [];
  const gulls = !!city.water.on;
  if (!st.night) {
    const addFlock = (x, z, n, spread = 3) => {
      const f = { x, z, birds: [], cool: 0 };
      for (let k = 0; k < n; k++) {
        const a = r() * 6.28, d = Math.sqrt(r()) * spread, bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
        const b = { x: bx, z: bz, y: city.groundAt(bx, bz, 50, 0.1, 99), vx: 0, vy: 0, vz: 0, yaw: r() * 6.28, state: 'ground', t: r() * 2, flap: r() * 6, peck: 0, tx: bx, tz: bz, ty: 0, wx: bx, wz: bz, flock: f, s: (gulls ? 1.7 : 1) * (0.9 + r() * 0.2), hidden: false };
        f.birds.push(b); birds.push(b);
      }
      flocks.push(f);
    };
    const pz = city.plaza;
    addFlock(pz.x + 13, pz.z - 4, 9); addFlock(pz.x - 12, pz.z + 9, 7);
    for (const b of city.blockInfo) if (b.type === 'park') addFlock((b.X0 + b.X1) / 2 + 6, (b.Z0 + b.Z1) / 2 + 2, 7);
    for (let k = 0; k < 5; k++) { const bn = city.benches[Math.floor(r() * city.benches.length)]; if (bn) addFlock(bn.x + bn.fx * 2.2, bn.z + bn.fz * 2.2, 4 + Math.floor(r() * 3), 1.6); }
    if (gulls) for (let k = 0; k < 4; k++) addFlock(-city.half + r() * city.half * 2, city.water.z - 3 - r() * 6, 4, 4);
  }
  const BP = birdParts();
  const birdMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const nB = birds.length;
  const BI = { body: mkI(BP.body, birdMat, nB), wl: mkI(BP.wingL, birdMat, nB, false), wr: mkI(BP.wingR, birdMat, nB, false) };
  birds.forEach((b, i) => {
    const c = new THREE.Color(gulls ? (r() < 0.8 ? 0xf2f2ee : 0xb8bcc0) : r() < 0.12 ? 0xe8e4dc : r() < 0.15 ? 0x6a5040 : new THREE.Color().setHSL(0.6, 0.06, 0.32 + r() * 0.15).getHex());
    BI.body.setColorAt(i, c); BI.wl.setColorAt(i, c.clone().multiplyScalar(0.85)); BI.wr.setColorAt(i, c.clone().multiplyScalar(0.85));
  });
  birds.forEach((b, i) => { BI.body.setMatrixAt(i, ZERO); BI.wl.setMatrixAt(i, ZERO); BI.wr.setMatrixAt(i, ZERO); b.hidden = true; });
  const BM = new THREE.Matrix4(), BW = new THREE.Matrix4(), BL = new THREE.Matrix4();
  function scare(f, fromX, fromZ, loud) {
    if (f.cool > 0) return;
    f.cool = 3;
    let n = 0;
    const away = Math.atan2(f.x - fromX, f.z - fromZ) + (r() - 0.5) * 1.2, dist = 30 + r() * 30;
    let tx = f.x + Math.sin(away) * dist, tz = f.z + Math.cos(away) * dist;
    tx = Math.max(-city.lim + 4, Math.min(city.lim - 4, tx)); tz = Math.max(-city.lim + 4, Math.min(city.limZ - 4, tz));
    if (city.water.on && tz > city.water.z - 2) tz = city.water.z - 4;
    for (const b of f.birds) {
      if (b.state !== 'ground') continue;
      const a = Math.atan2(b.x - fromX, b.z - fromZ) + (r() - 0.5) * 0.8;
      b.vx = Math.sin(a) * (2.5 + r() * 2); b.vz = Math.cos(a) * (2.5 + r() * 2); b.vy = 4 + r() * 2.5;
      b.state = 'fly'; b.t = 0; b.tx = tx + (r() - 0.5) * 6; b.tz = tz + (r() - 0.5) * 6; b.cruise = 7 + r() * 8; n++;
    }
    if (n) { events.push({ type: 'flutter', x: f.x, z: f.z, n }); f.x = tx; f.z = tz; }
  }
  function updateBirds(dt, t, pl) {
    for (const f of flocks) {
      f.cool -= dt;
      const d = Math.hypot(pl.x - f.x, pl.z - f.z);
      if (d < 80) {
        let trig = false;
        for (const b of f.birds) { if (b.state !== 'ground') continue; const db = Math.hypot(pl.x - b.x, pl.z - b.z); if ((db < 2.8 || (pl.speed > 8 && db < 6.5) || (pl.air && db < 4)) && Math.abs(pl.y - b.y) < 3) { trig = true; break; } }
        if (trig) scare(f, pl.x, pl.z);
      }
    }
    for (let i = 0; i < nB; i++) {
      const b = birds[i];
      if (Math.abs(b.x - pl.x) > 150 || Math.abs(b.z - pl.z) > 150) { if (!b.hidden) { BI.body.setMatrixAt(i, ZERO); BI.wl.setMatrixAt(i, ZERO); BI.wr.setMatrixAt(i, ZERO); b.hidden = true; } continue; }
      b.hidden = false; b.t += dt;
      let wing = 0, pitch = 0;
      if (b.state === 'ground') {
        // wander, peck, hop
        if (b.t > 1.2 + (i % 5) * 0.4) { b.t = 0; const a = r() * 6.28, dd = r() * 1.4; b.wx = b.flock.x + (b.x - b.flock.x) * 0.6 + Math.cos(a) * dd; b.wz = b.flock.z + (b.z - b.flock.z) * 0.6 + Math.sin(a) * dd; }
        const dx = b.wx - b.x, dz = b.wz - b.z, dd = Math.hypot(dx, dz);
        if (dd > 0.08) { const sp = 0.45; b.x += dx / dd * sp * dt; b.z += dz / dd * sp * dt; b.yaw += angDiff(Math.atan2(dx, dz), b.yaw) * Math.min(1, dt * 8); pitch = Math.sin(t * 14 + i) * 0.12; }
        else { b.peck = Math.max(0, Math.sin(t * 5 + i * 2.1)); pitch = b.peck * 0.55; }
        b.y = city.groundAt(b.x, b.z, b.y + 0.3, 0.05, 0.4);
        wing = -1.35;
      } else if (b.state === 'fly') {
        const dx = b.tx - b.x, dz = b.tz - b.z, dh = Math.hypot(dx, dz);
        const gy = city.groundAt(b.tx, b.tz, 200, 0.2, 999);
        const wantY = dh > 10 ? Math.max(gy, b.y) + b.cruise * Math.min(1, dh / 20) : gy + 0.1;
        const sp = dh > 8 ? 8.5 : Math.max(1.2, dh * 1.1);
        b.vx += ((dx / (dh || 1)) * sp - b.vx) * Math.min(1, dt * 1.6); b.vz += ((dz / (dh || 1)) * sp - b.vz) * Math.min(1, dt * 1.6);
        b.vy += ((wantY - b.y) * 1.4 - b.vy) * Math.min(1, dt * 2.5);
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        b.yaw += angDiff(Math.atan2(b.vx, b.vz), b.yaw) * Math.min(1, dt * 5);
        b.flap += dt * (b.vy > 0.5 || b.t < 1.2 ? 26 : dh < 6 ? 20 : 12);
        const glide = b.vy < -0.3 && dh > 12 && Math.sin(t * 0.7 + i) > 0.3;
        wing = glide ? 0.1 : Math.sin(b.flap) * 1.0;
        pitch = -b.vy * 0.04;
        if (dh < 0.6 && b.y - gy < 0.25) { b.state = 'ground'; b.y = gy; b.vx = b.vy = b.vz = 0; b.wx = b.x; b.wz = b.z; b.t = 0; }
      }
      BM.compose(V.set(b.x, b.y + 0.08 * b.s, b.z), Q.setFromEuler(E.set(pitch, b.yaw, 0, 'YXZ')), SC.set(b.s, b.s, b.s));
      BI.body.setMatrixAt(i, BM);
      BW.multiplyMatrices(BM, BL.makeRotationZ(wing).setPosition(0.05, 0.03, 0)); BI.wr.setMatrixAt(i, BW);
      BW.multiplyMatrices(BM, BL.makeRotationZ(-wing).setPosition(-0.05, 0.03, 0)); BI.wl.setMatrixAt(i, BW);
    }
    for (const k of Object.keys(BI)) BI[k].instanceMatrix.needsUpdate = true;
  }
  function scareAt(x, z, rad) { for (const f of flocks) if (Math.hypot(f.x - x, f.z - z) < rad) scare(f, x, z); }

  // ---------------------------------------------------------------- loose props
  const props = [];
  const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 });
  const bagMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.1 });
  const kinds = {};
  for (const l of city.loose) {
    const P = PROP[l.kind]; if (!P) continue;
    const s = l.kind === 'box' ? 0.8 + r() * 0.45 : 1;
    const o = { kind: l.kind, P, s, r: P.r * s, h: P.h * s, pos: new THREE.Vector3(l.x, 0, l.z), vel: new THREE.Vector3(), q: new THREE.Quaternion().setFromAxisAngle(UP, r() * 6.28), w: new THREE.Vector3(), awake: true, idx: 0, ground: true, sndT: 0 };
    // never start inside something solid
    const gy = city.groundAt(o.pos.x, o.pos.z, 3, o.r * 0.5, 3);
    city.collide(o.pos, o.r, gy, o.h, 0.3);
    o.pos.y = city.groundAt(o.pos.x, o.pos.z, 3, o.r * 0.5, 3) + o.h / 2;
    (kinds[l.kind] || (kinds[l.kind] = [])).push(o); props.push(o);
  }
  const PI_M = {};
  for (const k of Object.keys(kinds)) {
    const list = kinds[k]; const im = new THREE.InstancedMesh(propGeo(k), k === 'bag' ? bagMat : propMat, list.length);
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(im); PI_M[k] = im;
    list.forEach((o, i) => { o.idx = i; o.im = im; if (k === 'box') im.setColorAt(i, new THREE.Color().setHSL(0.08, 0.3 + r() * 0.15, 0.75 + r() * 0.25)); });
  }
  const PM = new THREE.Matrix4();
  const ax = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const extentY = o => {
    ax[0].set(1, 0, 0).applyQuaternion(o.q); ax[1].set(0, 1, 0).applyQuaternion(o.q); ax[2].set(0, 0, 1).applyQuaternion(o.q);
    if (o.kind === 'ball') return o.r;
    if (o.kind === 'box') return 0.25 * o.s * (Math.abs(ax[0].y) + Math.abs(ax[1].y) + Math.abs(ax[2].y));
    const c = Math.abs(ax[1].y); return o.h / 2 * c + o.r * Math.sqrt(Math.max(0, 1 - c * c));
  };
  function settle(o, dt) {
    const k = Math.min(1, dt * 6);
    if (o.P.settle === 'ball') return true;
    let from, to;
    if (o.P.settle === 'box') {
      let best = 0, bv = 0; for (let a = 0; a < 3; a++) if (Math.abs(ax[a].y) > bv) { bv = Math.abs(ax[a].y); best = a; }
      from = ax[best].clone().multiplyScalar(Math.sign(ax[best].y)); to = UP;
    } else if (o.P.settle === 'up') { from = ax[1]; to = UP; }
    else { // cones and bins: stand back up if barely tipped, otherwise lie on the side
      if (ax[1].y > 0.75) { from = ax[1]; to = UP; } else { from = ax[1]; to = V2.set(ax[1].x, 0, ax[1].z); if (to.lengthSq() < 1e-4) to.set(1, 0, 0); to.normalize(); }
    }
    Q2.setFromUnitVectors(from, to);
    const ang = 2 * Math.acos(Math.min(1, Math.abs(Q2.w)));
    if (ang < 0.01) return true;
    Q.identity().slerp(Q2, k); o.q.premultiply(Q).normalize();
    return false;
  }
  function wake(o) { o.awake = true; }
  function kick(o, vx, vy, vz, spin) {
    const m = o.P.mass;
    o.vel.x += vx / m; o.vel.y += vy / m; o.vel.z += vz / m;
    const sp = Math.hypot(vx, vz) / m;
    V.set(vz, 0, -vx).normalize().multiplyScalar(sp / Math.max(0.15, o.r) * (spin ?? 0.8));
    o.w.add(V); o.w.y += (r() - 0.5) * sp * 0.6;
    wake(o);
  }
  const GR = 22;
  function updateProps(dt, t, pl) {
    const touched = new Set();
    for (const o of props) {
      if (Math.abs(o.pos.x - pl.x) > 120 || Math.abs(o.pos.z - pl.z) > 120) continue;
      // the player kicks / pushes things
      const dx = o.pos.x - pl.x, dz = o.pos.z - pl.z, dd = Math.hypot(dx, dz), min = o.r + pl.R;
      if (dd < min && pl.y < o.pos.y + o.h * 0.5 + 0.1 && pl.y + 1.9 > o.pos.y - o.h * 0.5) {
        const nx = dd > 1e-4 ? dx / dd : 1, nz = dd > 1e-4 ? dz / dd : 0;
        const rel = (pl.vx - o.vel.x) * nx + (pl.vz - o.vel.z) * nz;
        if (rel > 0) {
          const sp = Math.hypot(pl.vx, pl.vz), hard = sp > 5;
          const J = rel * (o.kind === 'ball' ? 1.3 : hard ? 0.7 : 0.9) * Math.min(1, 1.2 / o.P.mass) * o.P.mass;
          const lift = hard ? Math.min(o.kind === 'ball' ? 5 : 3, sp * 0.22) * (o.kind === 'bin' ? 0.3 : 1) : 0;
          kick(o, nx * J + pl.vx * 0.08 * o.P.mass, lift * o.P.mass, nz * J + pl.vz * 0.08 * o.P.mass, hard ? 1 : 0.4);
          if (hard && o.sndT <= 0) { events.push({ type: 'prop', kind: o.kind, v: sp, x: o.pos.x, z: o.pos.z }); o.sndT = 0.25; if (o.kind === 'bin' && sp > 6) events.push({ type: 'spill', x: o.pos.x, y: o.pos.y, z: o.pos.z }); }
          if (o.kind === 'bin') events.push({ type: 'slow', k: 0.6 });
        }
        o.pos.x = pl.x + nx * min; o.pos.z = pl.z + nz * min; wake(o);
      }
      // cars bat things out of the road
      if (traffic && o.pos.y < 2.2) for (const car of traffic.movers) {
        const cx = o.pos.x - car.x, cz = o.pos.z - car.z; if (cx * cx + cz * cz > 49 || car.v < 1.5) continue;
        const m = traffic.MODELS[car.model], fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), al = cx * fx + cz * fz, ac = cx * fz - cz * fx;
        if (Math.abs(al) < m.L / 2 + o.r && Math.abs(ac) < m.W / 2 + o.r) {
          const side = Math.sign(ac) || 1;
          o.vel.set(fx * car.v * 1.25 + fz * side * 2, 2.5 + car.v * 0.25 + r() * 2, fz * car.v * 1.25 - fx * side * 2);
          o.w.set((r() - 0.5) * 20, (r() - 0.5) * 10, (r() - 0.5) * 20); wake(o);
          if (o.sndT <= 0) { events.push({ type: 'prop', kind: o.kind, v: car.v + 4, x: o.pos.x, z: o.pos.z }); o.sndT = 0.3; }
        }
      }
      o.sndT -= dt;
      if (!o.awake) continue;
      touched.add(o.kind);
      // integrate
      o.vel.y -= GR * dt;
      const before = V2.copy(o.pos);
      o.pos.addScaledVector(o.vel, dt);
      const wl = o.w.length(); if (wl > 1e-4) { Q.setFromAxisAngle(V.copy(o.w).divideScalar(wl), wl * dt); o.q.premultiply(Q).normalize(); }
      // walls
      const ey = extentY(o);
      const px = o.pos.x, pz = o.pos.z;
      if (city.collide(o.pos, o.r, o.pos.y - ey, ey * 2, 0.15)) {
        let nx = o.pos.x - px, nz = o.pos.z - pz; const nl = Math.hypot(nx, nz);
        if (nl > 1e-5) { nx /= nl; nz /= nl; const vn = o.vel.x * nx + o.vel.z * nz; if (vn < 0) { o.vel.x -= (1 + o.P.e) * vn * nx; o.vel.z -= (1 + o.P.e) * vn * nz; if (-vn > 2.5 && o.sndT <= 0) { events.push({ type: 'prop', kind: o.kind, v: -vn, x: o.pos.x, z: o.pos.z }); o.sndT = 0.15; } } }
      }
      // ground
      const g = city.groundAt(o.pos.x, o.pos.z, Math.max(before.y, o.pos.y) - ey + 0.05, o.r * 0.4, 0.35);
      o.ground = false;
      if (o.pos.y - ey <= g) {
        o.pos.y = g + ey; o.ground = true;
        if (o.vel.y < -2.2) { if (o.sndT <= 0) { events.push({ type: 'prop', kind: o.kind, v: -o.vel.y, x: o.pos.x, z: o.pos.z }); o.sndT = 0.12; } o.vel.y = -o.vel.y * o.P.e; o.w.multiplyScalar(0.7); }
        else o.vel.y = 0;
        const f = Math.exp(-o.P.mu * dt); o.vel.x *= f; o.vel.z *= f;
        if (o.kind === 'ball') { o.w.set(o.vel.z, 0, -o.vel.x).divideScalar(o.r); }
        else o.w.multiplyScalar(Math.exp(-6 * dt));
      }
      if (o.pos.y < -3) { o.pos.y = -3; o.vel.set(0, 0, 0); o.w.set(0, 0, 0); o.awake = false; }  // sank in the harbor
      // come to rest
      const slow = Math.hypot(o.vel.x, o.vel.z) < 0.25 && Math.abs(o.vel.y) < 0.3;
      if (o.ground && slow) { const done = settle(o, dt); if (done && o.w.length() < 0.3 && Math.hypot(o.vel.x, o.vel.z) < 0.05) { o.awake = false; o.vel.set(0, 0, 0); o.w.set(0, 0, 0); o.pos.y = city.groundAt(o.pos.x, o.pos.z, o.pos.y, o.r * 0.4, 0.3) + extentY(o); } }
      PM.compose(o.pos, o.q, SC.set(o.s, o.s, o.s)); o.im.setMatrixAt(o.idx, PM);
    }
    for (const k of touched) PI_M[k].instanceMatrix.needsUpdate = true;
  }
  for (const o of props) { PM.compose(o.pos, o.q, SC.set(o.s, o.s, o.s)); o.im.setMatrixAt(o.idx, PM); o.awake = false; }

  // ---------------------------------------------------------------- hydrants, steam, footprints
  const hydrants = city.hydrants.map(h => ({ ...h, open: 0 }));
  const C_WATER = new THREE.Color(0.75, 0.85, 0.95), C_STEAM = new THREE.Color(st.night ? 0.32 : 0.85, st.night ? 0.33 : 0.86, st.night ? 0.36 : 0.9);
  function openHydrant(h) { h.open = h.open > 0 ? 0 : 14; return h.open > 0; }
  let steamT = 0;
  function updateFx(dt, t, pl) {
    for (const h of hydrants) {
      if (h.open <= 0) continue;
      h.open -= dt;
      for (let k = 0; k < 7; k++) {
        const s = 6 + r() * 2.5, sp = (r() - 0.5) * 0.9, upv = 2.5 + r() * 1.5;
        soft.emit(h.x + h.nx * 0.25, CURB + 0.45, h.z + h.nz * 0.25, h.nx * s + h.nz * sp, upv, h.nz * s - h.nx * sp, C_WATER, 0.18 + r() * 0.12, 1.2, { grav: 9.8, drag: 0.15, alpha: 0.75, floor: 0.02, grow: 0.3 });
      }
      if (r() < 0.5) soft.emit(h.x + h.nx * (3 + r() * 3), 0.1, h.z + h.nz * (3 + r() * 3), (r() - 0.5), 1 + r(), (r() - 0.5), C_WATER, 0.5, 0.7, { grav: 3, alpha: 0.35, grow: 1.2 });
    }
    steamT -= dt;
    if (steamT <= 0) {
      steamT = 0.07;
      for (const m of city.manholes) if (m.steam && Math.abs(m.x - pl.x) < 90 && Math.abs(m.z - pl.z) < 90)
        soft.emit(m.x + (r() - 0.5) * 0.5, 0.15, m.z + (r() - 0.5) * 0.5, (r() - 0.5) * 0.3 + 0.25, 1.1 + r() * 0.6, (r() - 0.5) * 0.3, C_STEAM, 0.7, 3.2, { grav: -0.1, drag: 0.4, grow: 1.1, alpha: st.night ? 0.22 : 0.3 });
    }
    soft.update(dt);
  }
  // water jet from an open hydrant: where it hits, it shoves you
  function hydrantPush(pos) {
    for (const h of hydrants) {
      if (h.open <= 0) continue;
      const dx = pos.x - h.x, dz = pos.z - h.z, along = dx * h.nx + dz * h.nz, across = Math.abs(dx * h.nz - dz * h.nx);
      if (along > 0.3 && along < 6.5 && across < 0.6 + along * 0.1 && pos.y < 2) return { x: h.nx, z: h.nz, k: 1 - along / 7 };
    }
    return null;
  }
  // snow footprints
  let prints = null, printI = 0;
  if (st.snow) {
    const pm = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 1, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    prints = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 10).scale(0.13, 0.27, 1).rotateX(-Math.PI / 2), pm, 220);
    for (let i = 0; i < 220; i++) prints.setMatrixAt(i, ZERO);
    prints.frustumCulled = false; prints.receiveShadow = true; group.add(prints);
  }
  function footprint(x, y, z, yaw, side) {
    if (!prints) return;
    const ox = Math.cos(yaw) * 0.13 * (side ? 1 : -1), oz = -Math.sin(yaw) * 0.13 * (side ? 1 : -1);
    prints.setMatrixAt(printI, trs(M.tmp, x + ox, y + 0.015, z + oz, 0, yaw, 0)); printI = (printI + 1) % 220; prints.instanceMatrix.needsUpdate = true;
  }

  function update(dt, t, pl) {
    events.length = 0;
    updatePeds(dt, t, pl);
    updateBirds(dt, t, pl);
    updateProps(dt, t, pl);
    updateFx(dt, t, pl);
    return events;
  }
  return { group, update, peds, birds, props, hydrants, soft, collidePlayer, nearestPed, talk, wave, openHydrant, hydrantPush, footprint, scareAt, kick };
}
