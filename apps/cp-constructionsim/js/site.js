// The job site: the steel tower going up (finished floors with glass, concrete floors, bare steel, today's floor),
// the concrete core with its climbing formwork, the hoist, the tower crane, the deck with gear on it, your crew,
// job markers, harness anchors and the rain.
import * as THREE from '../vendor/three.module.js';
import { NX, NZ, BAY, FLOOR_H, X0, Z0, CORE, nodePos, allEdges, edgeInfo, edgeCells } from './shifts.js';

const W = NX * BAY, D = NZ * BAY;
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, rx = 1, ry = 1) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; }
function dataTex(c, rx = 1, ry = 1) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; }
const rnd = (() => { let s = 77; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

// an I-shaped section (wide-flange) extruded along +x, top of the top flange at y = 0
export function iBeamGeo(len, d = 0.4, b = 0.26, tf = 0.022, tw = 0.013) {
  const s = new THREE.Shape();
  s.moveTo(-b / 2, 0); s.lineTo(b / 2, 0); s.lineTo(b / 2, -tf); s.lineTo(tw / 2, -tf); s.lineTo(tw / 2, -d + tf); s.lineTo(b / 2, -d + tf); s.lineTo(b / 2, -d);
  s.lineTo(-b / 2, -d); s.lineTo(-b / 2, -d + tf); s.lineTo(-tw / 2, -d + tf); s.lineTo(-tw / 2, -tf); s.lineTo(-b / 2, -tf); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  g.rotateY(Math.PI / 2); g.translate(-len / 2, 0, 0);  // centred, along x
  // swap the shape-face uvs for something steel-texture friendly
  const uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) * 0.5, (p.getY(i) + p.getZ(i)) * 0.5);
  return g;
}
function colGeo(h) {
  const d = 0.42, b = 0.4, tf = 0.04, tw = 0.025, s = new THREE.Shape();
  s.moveTo(-b / 2, -d / 2); s.lineTo(b / 2, -d / 2); s.lineTo(b / 2, -d / 2 + tf); s.lineTo(tw / 2, -d / 2 + tf); s.lineTo(tw / 2, d / 2 - tf); s.lineTo(b / 2, d / 2 - tf); s.lineTo(b / 2, d / 2);
  s.lineTo(-b / 2, d / 2); s.lineTo(-b / 2, d / 2 - tf); s.lineTo(-tw / 2, d / 2 - tf); s.lineTo(-tw / 2, -d / 2 + tf); s.lineTo(-b / 2, -d / 2 + tf); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) * 0.5, p.getY(i) * 0.5);
  return g;
}
// merge a list of [geometry, matrix] into one geometry (positions, normals, uvs)
export function merge(parts) {
  const pos = [], nor = [], uvs = [], idx = []; let off = 0;
  for (const [g0, m] of parts) {
    const g = g0.index ? g0 : g0; const gg = g.clone(); if (m) gg.applyMatrix4(m);
    const p = gg.attributes.position, n = gg.attributes.normal, u = gg.attributes.uv;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); uvs.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0); }
    if (gg.index) for (let i = 0; i < gg.index.count; i++) idx.push(gg.index.getX(i) + off); else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx);
  return g;
}
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
// a straight strut from a to b (thin box)
function strut(a, b, t) {
  const v = new THREE.Vector3().subVectors(b, a), L = v.length(), mid = a.clone().add(b).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
  return [new THREE.BoxGeometry(t, L, t), new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1))];
}

// ------------------------------------------------------------------ materials
function steelTex(base, rust) {
  const [c, g] = canvas(256, 256);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3000; i++) { const a = rnd() * 0.12; g.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.6})`; g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 3); }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${rust},${0.05 + rnd() * 0.15})`; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 3 + rnd() * 18, 2 + rnd() * 6, rnd() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 25; i++) { g.strokeStyle = `rgba(30,25,20,${0.1 + rnd() * 0.2})`; g.lineWidth = 0.6; g.beginPath(); const x = rnd() * 256, y = rnd() * 256; g.moveTo(x, y); g.lineTo(x + rnd() * 40 - 20, y + rnd() * 6 - 3); g.stroke(); } // boot scuffs
  return tex(c);
}
function concreteTex(ties = true) {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#a19d95'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const v = 130 + rnd() * 60; g.fillStyle = `rgba(${v},${v - 3},${v - 8},.25)`; g.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 5, 2 + rnd() * 5); }
  if (ties) {
    g.strokeStyle = 'rgba(70,68,64,.35)'; g.lineWidth = 2;
    for (let x = 0; x <= 512; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.stroke(); }
    for (let y = 0; y <= 512; y += 256) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
    g.fillStyle = 'rgba(50,48,45,.6)'; for (let x = 32; x < 512; x += 64) for (let y = 32; y < 512; y += 64) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
  }
  for (let i = 0; i < 20; i++) { const x = rnd() * 512; const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, 'rgba(60,55,50,.15)'); gr.addColorStop(1, 'rgba(60,55,50,0)'); g.fillStyle = gr; g.fillRect(x, 0, 3 + rnd() * 10, 200 + rnd() * 300); }
  return tex(c);
}
function deckTex() {
  const [c, g] = canvas(256, 256), [b, gb] = canvas(256, 256);
  g.fillStyle = '#9ea3a6'; g.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 32) {
    const gr = g.createLinearGradient(x, 0, x + 32, 0);
    gr.addColorStop(0, '#7f8487'); gr.addColorStop(0.25, '#b7bcbf'); gr.addColorStop(0.5, '#a3a8ab'); gr.addColorStop(0.75, '#868b8e'); gr.addColorStop(1, '#7f8487');
    g.fillStyle = gr; g.fillRect(x, 0, 32, 256);
    const gb2 = gb.createLinearGradient(x, 0, x + 32, 0); gb2.addColorStop(0, '#000'); gb2.addColorStop(0.2, '#fff'); gb2.addColorStop(0.5, '#fff'); gb2.addColorStop(0.7, '#000'); gb2.addColorStop(1, '#000');
    gb.fillStyle = gb2; gb.fillRect(x, 0, 32, 256);
  }
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '60,50,40' : '255,255,255'},${rnd() * 0.12})`; g.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 6, 1 + rnd() * 3); }
  for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(80,70,60,.15)'; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 10 + rnd() * 30, 5 + rnd() * 10, rnd() * 3, 0, 7); g.fill(); } // boot dirt
  return { map: tex(c, 4, 4), bump: dataTex(b, 4, 4) };
}
function curtainTex() {
  const [c, g] = canvas(256, 256), [e, ge] = canvas(256, 256);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, 256, 256);
  // 1.5 m panels × one 4 m storey per 128 px: two storeys, 5.33 panels... keep it to a 4 × 2 grid
  for (let y = 0; y < 2; y++) for (let x = 0; x < 4; x++) {
    const v = 60 + rnd() * 25; g.fillStyle = `rgb(${v * 0.78},${v * 0.95},${v * 1.12})`; g.fillRect(x * 64, y * 128, 64, 128);
    g.fillStyle = 'rgba(25,30,36,.95)'; g.fillRect(x * 64, y * 128 + 104, 64, 24);
    if (rnd() < 0.35) { ge.fillStyle = 'rgba(255,236,200,1)'; ge.globalAlpha = 0.4 + rnd() * 0.5; ge.fillRect(x * 64 + 2, y * 128 + 2, 60, 100); }
  }
  g.fillStyle = '#2f343b'; for (let x = 0; x <= 256; x += 64) g.fillRect(x - 1.5, 0, 3, 256); for (let y = 0; y <= 256; y += 128) g.fillRect(0, y - 1.5, 256, 3);
  return { map: tex(c), em: tex(e) };
}
function vestTex(color) {
  const [c, g] = canvas(128, 128);
  g.fillStyle = color; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#d9dcdc'; g.fillRect(0, 60, 128, 12); g.fillRect(0, 88, 128, 12); g.fillRect(28, 0, 10, 60); g.fillRect(90, 0, 10, 60);
  g.fillStyle = 'rgba(0,0,0,.08)'; for (let i = 0; i < 300; i++) g.fillRect(rnd() * 128, rnd() * 128, 2, 2);
  return tex(c);
}
function signedBeamTex() {
  const [c, g] = canvas(1024, 128);
  g.fillStyle = '#f3f1ea'; g.fillRect(0, 0, 1024, 128);
  const names = ['MIKE R.', 'DESHAWN', 'T. KOWALSKI', 'LOCAL 40', 'ROSA', 'BIG JIM', 'NGUYEN', 'O\'BRIEN', 'SAL', 'CHEN W.', 'PAPPAS', 'DANNY B.', 'LUIS', 'HANK', 'ESPOSITO', 'KAI', 'THE GANG', 'SHEA', 'MARCO'];
  for (let i = 0; i < 70; i++) { g.save(); g.translate(rnd() * 1000 + 10, 20 + rnd() * 100); g.rotate((rnd() - 0.5) * 0.4); g.fillStyle = ['#1b1b1b', '#1d3a8a', '#8a1d1d', '#1d6a2a'][Math.floor(rnd() * 4)]; g.font = `${12 + rnd() * 14}px "Marker Felt", "Comic Sans MS", cursive`; g.fillText(names[Math.floor(rnd() * names.length)], 0, 0); g.restore(); }
  return tex(c, 1, 1);
}

// ------------------------------------------------------------------ a person (hi-vis, hard hat, harness)
export function makeWorker({ vest = '#c8ef2a', hat = 0xf2f2ee, shirt = 0x2f3d55 } = {}) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xc89474, roughness: 0.75 });
  const denim = new THREE.MeshStandardMaterial({ color: 0x2c3a52, roughness: 0.9 });
  const boot = new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.8 });
  const vestM = new THREE.MeshStandardMaterial({ map: vestTex(vest), roughness: 0.7 });
  const shirtM = new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.9 });
  const hatM = new THREE.MeshStandardMaterial({ color: hat, roughness: 0.35 });
  const strap = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.8 });
  const mk = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; return m; };
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(0.1 * s, 0.92, 0);
    hip.add(mk(new THREE.CapsuleGeometry(0.075, 0.72, 4, 8), denim, 0, -0.42, 0));
    hip.add(mk(new THREE.BoxGeometry(0.13, 0.11, 0.28), boot, 0, -0.86, 0.05));
    g.add(hip); legs.push(hip);
  }
  const torso = new THREE.Group(); torso.position.y = 0.95; g.add(torso);
  torso.add(mk(new THREE.CapsuleGeometry(0.17, 0.38, 4, 10), vestM, 0, 0.3, 0));
  const harn = mk(new THREE.TorusGeometry(0.19, 0.018, 4, 16), strap, 0, 0.12, 0); harn.rotation.x = Math.PI / 2; torso.add(harn);
  torso.add(mk(new THREE.BoxGeometry(0.06, 0.06, 0.03), strap, 0, 0.5, -0.17));  // D-ring on the back
  const head = new THREE.Group(); head.position.y = 0.78; torso.add(head);
  head.add(mk(new THREE.SphereGeometry(0.105, 14, 10), skin, 0, 0, 0));
  const shell = mk(new THREE.SphereGeometry(0.13, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hatM, 0, 0.04, 0); head.add(shell);
  const brim = mk(new THREE.CylinderGeometry(0.15, 0.15, 0.012, 18), hatM, 0, 0.04, 0.02); head.add(brim);
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(0.22 * s, 0.5, 0);
    sh.add(mk(new THREE.CapsuleGeometry(0.06, 0.5, 4, 8), shirtM, 0, -0.28, 0));
    sh.add(mk(new THREE.SphereGeometry(0.055, 8, 6), new THREE.MeshStandardMaterial({ color: 0xa8865a, roughness: 0.9 }), 0, -0.58, 0)); // glove
    torso.add(sh); arms.push(sh);
  }
  g.userData = { legs, arms, torso, head };
  return g;
}

// ------------------------------------------------------------------ the tower crane
class Crane {
  constructor(parent, base) {
    this.base = base; this.g = new THREE.Group(); this.g.position.set(base.x, 0, base.z); parent.add(this.g);
    this.paint = new THREE.MeshStandardMaterial({ color: 0xe0ad1c, roughness: 0.55, metalness: 0.35 });
    this.dark = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.6, metalness: 0.4 });
    // mast section: 2 m square, 3 m tall lattice
    const S = 2, H = 3, t = 0.12, parts = [];
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [a * S / 2, b * S / 2]);
    for (const [x, z] of c) parts.push([new THREE.BoxGeometry(t, H, t), M(x, H / 2, z)]);
    for (let k = 0; k < 4; k++) {
      const [x0, z0] = c[k], [x1, z1] = c[(k + 1) % 4];
      parts.push(strut(new THREE.Vector3(x0, 0.05, z0), new THREE.Vector3(x1, 0.05, z1), 0.07));
      parts.push(strut(new THREE.Vector3(x0, 0.1, z0), new THREE.Vector3(x1, H - 0.1, z1), 0.06));
    }
    this.mastGeo = merge(parts);
    this.mast = new THREE.InstancedMesh(this.mastGeo, this.paint, 140); this.mast.castShadow = true; this.g.add(this.mast);
    this.foot = new THREE.Mesh(new THREE.BoxGeometry(7, 1.4, 7), new THREE.MeshStandardMaterial({ color: 0x8f8b84, roughness: 0.95 })); this.foot.position.y = 0.7; this.g.add(this.foot);
    // slewing top
    this.top = new THREE.Group(); this.g.add(this.top);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 1, 20), this.dark); ring.position.y = 0.5; this.top.add(ring);
    // cab
    const cab = new THREE.Group(); cab.position.set(1.4, 1.2, 1.5); this.top.add(cab);
    cab.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.2, 1.8), new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.5 })), { castShadow: true }));
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 0.05), new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.05, metalness: 0.8 })); glass.position.set(0.2, 0.2, 0.91); cab.add(glass);
    const glass2 = glass.clone(); glass2.rotation.y = Math.PI / 2; glass2.position.set(1.01, 0.2, 0); cab.add(glass2);
    // tower head (A-frame)
    const head = merge([strut(new THREE.Vector3(-1, 1, -1), new THREE.Vector3(0, 8, 0), 0.18), strut(new THREE.Vector3(1, 1, -1), new THREE.Vector3(0, 8, 0), 0.18), strut(new THREE.Vector3(-1, 1, 1), new THREE.Vector3(0, 8, 0), 0.18), strut(new THREE.Vector3(1, 1, 1), new THREE.Vector3(0, 8, 0), 0.18)]);
    this.top.add(Object.assign(new THREE.Mesh(head, this.paint), { castShadow: true }));
    // jib: triangular lattice along +x, 60 m
    const jparts = [], JL = 60, JS = 4, jw = 1.6, jh = 1.8;
    for (let x = 2; x < JL; x += JS) {
      for (const z of [-jw / 2, jw / 2]) { jparts.push(strut(new THREE.Vector3(x, 1, z), new THREE.Vector3(x + JS, 1, z), 0.14)); jparts.push(strut(new THREE.Vector3(x, 1, z), new THREE.Vector3(x + JS / 2, 1 + jh, 0), 0.07)); jparts.push(strut(new THREE.Vector3(x + JS / 2, 1 + jh, 0), new THREE.Vector3(x + JS, 1, z), 0.07)); }
      jparts.push(strut(new THREE.Vector3(x, 1 + jh, 0), new THREE.Vector3(x + JS, 1 + jh, 0), 0.12));
      jparts.push(strut(new THREE.Vector3(x, 1, -jw / 2), new THREE.Vector3(x, 1, jw / 2), 0.06));
    }
    // counter-jib + counterweights
    jparts.push([new THREE.BoxGeometry(18, 0.5, 2.2), M(-9.5, 1.1, 0)]);
    for (const x of [-2, 2, 6, 10]) jparts.push(strut(new THREE.Vector3(x, 1 + jh, 0), new THREE.Vector3(0, 8, 0), 0.05));      // pendants
    jparts.push(strut(new THREE.Vector3(-16, 1.3, 0), new THREE.Vector3(0, 8, 0), 0.05));
    this.top.add(Object.assign(new THREE.Mesh(merge(jparts), this.paint), { castShadow: true }));
    const cw = new THREE.Mesh(new THREE.BoxGeometry(4.5, 3.2, 2.4), new THREE.MeshStandardMaterial({ color: 0x9a968e, roughness: 0.95 })); cw.position.set(-16, 0, 0); cw.castShadow = true; this.top.add(cw);
    const hoistDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.6, 14), this.dark); hoistDrum.rotation.x = Math.PI / 2; hoistDrum.position.set(-7, 1.9, 0); this.top.add(hoistDrum);
    // aircraft warning lights
    this.lamps = [];
    for (const p of [[0, 8.3, 0], [JL + 2, 1.4, 0], [-18, 1.8, 0]]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2010 })); l.position.set(...p); this.top.add(l); this.lamps.push(l); }
    // trolley + hook block
    this.trolley = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.6, 1.8), this.dark); this.top.add(this.trolley);
    this.hook = new THREE.Group(); parent.add(this.hook);
    const blk = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, 0.35), new THREE.MeshStandardMaterial({ color: 0xe0ad1c, roughness: 0.5, metalness: 0.3 })); blk.castShadow = true; this.hook.add(blk);
    const hk = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 6, 12, Math.PI * 1.4), this.dark); hk.position.y = -0.6; hk.rotation.z = Math.PI * 0.8; this.hook.add(hk);
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(new Array(12).fill(0), 3));
    this.cable = new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x222222 })); this.cable.frustumCulled = false; parent.add(this.cable);
    this.slew = 2.4; this.rad = 30; this.hookY = 40; this.tgt = null; this.moving = false; this.t = 0;
  }
  setHeight(H) {
    this.jibY = H + 24;
    const n = Math.ceil(this.jibY / 3); const m = new THREE.Matrix4();
    for (let i = 0; i < 140; i++) { m.makeTranslation(0, i * 3, 0); this.mast.setMatrixAt(i, m); }
    this.mast.count = Math.min(140, n); this.mast.instanceMatrix.needsUpdate = true;
    this.top.position.y = n * 3;
    this.jibY = n * 3 + 1;
    this.hookY = Math.min(this.hookY, this.jibY - 3);
  }
  // aim the hook at a world point (it travels there at real crane speeds)
  goTo(p) { this.tgt = p.clone(); }
  update(dt, night) {
    this.t += dt;
    let moving = false;
    if (this.tgt) {
      const dx = this.tgt.x - this.base.x, dz = this.tgt.z - this.base.z;
      const wantS = Math.atan2(-dz, dx), wantR = Math.max(6, Math.min(58, Math.hypot(dx, dz))), wantY = Math.min(this.jibY - 3, this.tgt.y);
      let ds = ((wantS - this.slew + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const sv = Math.sign(ds) * Math.min(Math.abs(ds), dt * 0.16 * Math.min(1, Math.abs(ds) * 3 + 0.15));
      this.slew += sv;
      const dr = wantR - this.rad, rv = Math.sign(dr) * Math.min(Math.abs(dr), dt * 1.8 * Math.min(1, Math.abs(dr) * 0.6 + 0.1)); this.rad += rv;
      // hoist up first while slewing, then lower when overhead
      const close = Math.abs(ds) < 0.05 && Math.abs(dr) < 0.5;
      const yT = close ? wantY : Math.max(wantY, this.tgtSafeY || wantY);
      const dy = yT - this.hookY, yv = Math.sign(dy) * Math.min(Math.abs(dy), dt * 2.6 * Math.min(1, Math.abs(dy) * 0.5 + 0.1)); this.hookY += yv;
      moving = Math.abs(sv) > 1e-4 || Math.abs(rv) > 1e-3 || Math.abs(yv) > 1e-3;
    }
    this.moving = moving;
    this.top.rotation.y = this.slew;
    this.trolley.position.set(this.rad, 0.6, 0);
    const hx = this.base.x + Math.cos(this.slew) * this.rad, hz = this.base.z - Math.sin(this.slew) * this.rad;
    this.hook.position.set(hx, this.hookY, hz); this.hook.rotation.y = this.slew;
    const ty = this.top.position.y + 0.3, a = this.cable.geometry.attributes.position;
    const ox = -Math.sin(this.slew) * 0.25, oz = -Math.cos(this.slew) * 0.25;
    a.setXYZ(0, hx + ox, ty, hz + oz); a.setXYZ(1, hx + ox, this.hookY + 0.4, hz + oz); a.setXYZ(2, hx - ox, ty, hz - oz); a.setXYZ(3, hx - ox, this.hookY + 0.4, hz - oz);
    a.needsUpdate = true;
    const on = night > 0.1 ? (Math.sin(this.t * 3.2) > 0.2) : true;
    for (const l of this.lamps) l.visible = on;
  }
  get hookPos() { return this.hook.position; }
}

// ------------------------------------------------------------------ the site
export class Site {
  constructor(scene) {
    this.scene = scene; this.root = new THREE.Group(); scene.add(this.root);
    this.mat = {
      beam: new THREE.MeshStandardMaterial({ map: steelTex('#7d3826', '120,60,30'), roughness: 0.72, metalness: 0.25 }),
      col: new THREE.MeshStandardMaterial({ map: steelTex('#6f7377', '110,60,30'), roughness: 0.6, metalness: 0.45 }),
      bolt: new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.45, metalness: 0.85 }),
      plate: new THREE.MeshStandardMaterial({ color: 0x6d7175, roughness: 0.5, metalness: 0.6 }),
      concrete: new THREE.MeshStandardMaterial({ map: concreteTex(false), roughness: 0.95 }),
      core: new THREE.MeshStandardMaterial({ map: concreteTex(true), roughness: 0.92 }),
      form: new THREE.MeshStandardMaterial({ color: 0xdc6a14, roughness: 0.7 }),
      cable: new THREE.LineBasicMaterial({ color: 0x9a9a8a }),
      anchor: new THREE.MeshStandardMaterial({ color: 0xff6a10, roughness: 0.45, metalness: 0.3, emissive: 0x401000 }),
    };
    const dk = deckTex(); this.mat.deck = new THREE.MeshStandardMaterial({ map: dk.map, bumpMap: dk.bump, bumpScale: 2, roughness: 0.62, metalness: 0.45 });
    const cw = curtainTex(); this.mat.glass = new THREE.MeshStandardMaterial({ map: cw.map, emissiveMap: cw.em, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.1, metalness: 0.65, envMapIntensity: 1.3 });
    this.beamLen = BAY - 0.42;
    this.beamGeo = iBeamGeo(this.beamLen);
    this.colGeo = colGeo(FLOOR_H);
    this.beamGeo.userData.keep = this.colGeo.userData.keep = true;   // shared across shifts: never disposed
    this.crane = new Crane(this.root, { x: W / 2 + 9, z: -D / 2 - 7 });
    this.buildGround(); this.buildRain(); this.buildMarker();
    this.dyn = new THREE.Group(); this.root.add(this.dyn);   // rebuilt every shift
    this.t = 0;
  }
  buildGround() {
    // the site lot: dirt, gravel, a fence, a trailer, a flatbed with steel
    const [c, g] = canvas(512, 512);
    g.fillStyle = '#7a6b58'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { const v = 90 + rnd() * 60; g.fillStyle = `rgba(${v + 15},${v},${v - 18},.4)`; g.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 4, 2 + rnd() * 4); }
    for (let i = 0; i < 30; i++) { g.strokeStyle = 'rgba(50,42,34,.25)'; g.lineWidth = 6; g.beginPath(); g.moveTo(rnd() * 512, rnd() * 512); g.bezierCurveTo(rnd() * 512, rnd() * 512, rnd() * 512, rnd() * 512, rnd() * 512, rnd() * 512); g.stroke(); }
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(118, 118), new THREE.MeshStandardMaterial({ map: tex(c, 2, 2), roughness: 1 }));
    lot.rotation.x = -Math.PI / 2; lot.position.y = 0.12; lot.receiveShadow = true; this.root.add(lot);
    const fence = new THREE.MeshStandardMaterial({ color: 0x23402c, roughness: 0.9 });
    for (const [x, z, w, d] of [[0, -58, 116, 0.2], [0, 58, 116, 0.2], [-58, 0, 0.2, 116], [58, 0, 0.2, 116]]) { const f = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, d), fence); f.position.set(x, 1.2, z); this.root.add(f); }
    const trailer = new THREE.Mesh(new THREE.BoxGeometry(12, 3, 3.5), new THREE.MeshStandardMaterial({ color: 0xe6e3da, roughness: 0.7 })); trailer.position.set(-40, 1.6, 40); this.root.add(trailer);
    const truck = new THREE.Group(); truck.position.set(30, 0, 25); truck.rotation.y = 0.3; this.root.add(truck);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 14), new THREE.MeshStandardMaterial({ color: 0x333333 })); bed.position.set(0, 1.3, 0); truck.add(bed);
    const cabT = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3, 2.6), new THREE.MeshStandardMaterial({ color: 0xb01c1c, roughness: 0.4, metalness: 0.4 })); cabT.position.set(0, 2.2, 8.4); truck.add(cabT);
    this.truck = truck;
    // street-side lines to the hoist etc. are implied; a pile of material by the crane base
    const pile = new THREE.Group(); pile.position.set(W / 2 + 18, 0, D / 2 + 10); this.root.add(pile); this.pile = pile;
  }
  buildRain() {
    const N = 3500, p = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) { const x = (rnd() - 0.5) * 50, y = rnd() * 36 - 12, z = (rnd() - 0.5) * 50; p.set([x, y, z, x, y - 0.5, z], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaab4c0, transparent: true, opacity: 0.35, depthWrite: false }));
    this.rain.frustumCulled = false; this.rain.visible = false; this.scene.add(this.rain);
  }
  buildMarker() {
    const [c, g] = canvas(16, 128);
    const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,160,40,0)'); gr.addColorStop(0.75, 'rgba(255,160,40,.55)'); gr.addColorStop(1, 'rgba(255,190,90,.9)');
    g.fillStyle = gr; g.fillRect(0, 0, 16, 128);
    const t = new THREE.CanvasTexture(c);
    this.marker = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 7, 20, 1, true), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    beam.position.y = 3.5; this.marker.add(beam);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 32), new THREE.MeshBasicMaterial({ color: 0xffa020, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; this.marker.add(ring); this.markerRing = ring;
    this.marker.visible = false; this.scene.add(this.marker);
  }

  // ------------------------------------------------------------------ build today's tower
  build(L, preset) {
    this.L = L; const F = L.def.floor, H = this.H = F * FLOOR_H;
    this.root.remove(this.dyn); this.dyn.traverse(o => { if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose?.(); });
    this.dyn = new THREE.Group(); this.root.add(this.dyn);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const edges = allEdges();
    // columns: every node, every floor
    const cols = new THREE.InstancedMesh(this.colGeo, this.mat.col, (NX + 1) * (NZ + 1) * F); let ci = 0;
    for (let f = 0; f < F; f++) for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) { const n = nodePos(i, j); m.makeTranslation(n.x, f * FLOOR_H, n.z); cols.setMatrixAt(ci++, m); }
    cols.castShadow = true; cols.receiveShadow = true; this.dyn.add(cols);
    // column caps on today's floor
    const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.56, 0.03, 0.56), this.mat.plate, (NX + 1) * (NZ + 1)); ci = 0;
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) { const n = nodePos(i, j); m.makeTranslation(n.x, H - 0.012, n.z); caps.setMatrixAt(ci++, m); }
    caps.receiveShadow = true; this.dyn.add(caps);
    // lower floors of bare steel (F-1..F-4)
    const lowB = new THREE.InstancedMesh(this.beamGeo, this.mat.beam, edges.length * 4); let bi = 0;
    for (let f = F - 4; f < F; f++) for (const e of edges) { if (e.startsWith('x') || true) { const E = edgeInfo(e); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), E.axis === 'x' ? 0 : Math.PI / 2); m.compose(p.set(E.mid.x, f * FLOOR_H, E.mid.z), q, sc); lowB.setMatrixAt(bi++, m); } }
    lowB.castShadow = true; lowB.receiveShadow = true; this.dyn.add(lowB);
    // metal deck on F-3, F-4; concrete slabs below that
    const deckFloor = (y, opacity = 1) => { const d = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, 0.06, D + 0.3), this.mat.deck); d.position.set(0, y + 0.03, 0); d.receiveShadow = true; this.dyn.add(d); };
    deckFloor((F - 3) * FLOOR_H); deckFloor((F - 4) * FLOOR_H);
    const slabs = new THREE.InstancedMesh(new THREE.BoxGeometry(W + 0.6, 0.25, D + 0.6), this.mat.concrete, F); let si = 0;
    for (let f = 1; f <= F - 5; f++) { m.makeTranslation(0, f * FLOOR_H - 0.125, 0); slabs.setMatrixAt(si++, m); }
    slabs.count = si; slabs.receiveShadow = true; slabs.castShadow = true; this.dyn.add(slabs);
    // glass curtain wall up to F-9
    const gh = Math.max(4, (F - 9) * FLOOR_H);
    const cw = new THREE.Mesh(this.boxUV(W + 0.9, gh, D + 0.9, 6, 8), this.mat.glass); cw.position.set(0, gh / 2, 0); cw.receiveShadow = true; this.dyn.add(cw);
    // the lobby: darker glass at street level
    const lobby = new THREE.Mesh(new THREE.BoxGeometry(W + 1.2, 6, D + 1.2), new THREE.MeshStandardMaterial({ color: 0x1d2228, roughness: 0.15, metalness: 0.7 })); lobby.position.y = 3; this.dyn.add(lobby);
    // perimeter safety cables on the open concrete floors
    const lines = [];
    const perim = (y) => { const a = [[X0, Z0], [X0 + W, Z0], [X0 + W, Z0 + D], [X0, Z0 + D]]; for (let k = 0; k < 4; k++) { const [x0, z0] = a[k], [x1, z1] = a[(k + 1) % 4]; lines.push(x0, y, z0, x1, y, z1); } };
    for (let f = F - 8; f <= F - 5; f++) { perim(f * FLOOR_H + 1.05); perim(f * FLOOR_H + 0.55); }
    // the core and its jump form
    const cx0 = X0 + CORE.i * BAY + 0.35, cx1 = X0 + (CORE.i + 1) * BAY - 0.35, cz0 = Z0 + CORE.j * BAY + 0.35, cz1 = Z0 + (CORE.j + 1) * BAY - 0.35;
    const coreH = H + 7;
    const core = new THREE.Mesh(this.boxUV(cx1 - cx0, coreH, cz1 - cz0, 3, 3), this.mat.core); core.position.set((cx0 + cx1) / 2, coreH / 2, (cz0 + cz1) / 2); core.castShadow = true; core.receiveShadow = true; this.dyn.add(core);
    const form = new THREE.Mesh(new THREE.BoxGeometry(cx1 - cx0 + 1.6, 5, cz1 - cz0 + 1.6), this.mat.form); form.position.set((cx0 + cx1) / 2, coreH - 1.5, (cz0 + cz1) / 2); form.castShadow = true; this.dyn.add(form);
    const formTop = new THREE.Mesh(new THREE.BoxGeometry(cx1 - cx0 + 2.4, 0.15, cz1 - cz0 + 2.4), this.mat.plate); formTop.position.set((cx0 + cx1) / 2, coreH + 1.1, (cz0 + cz1) / 2); this.dyn.add(formTop);
    for (const [x, z] of [[cx0 - 1, cz0 - 1], [cx1 + 1, cz0 - 1], [cx1 + 1, cz1 + 1], [cx0 - 1, cz1 + 1]]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.08), this.mat.form); post.position.set(x, coreH + 1.7, z); this.dyn.add(post); }
    this.coreBox = { x0: cx0 - 0.05, x1: cx1 + 0.05, z0: cz0 - 0.05, z1: cz1 + 0.05 };
    // today's beams
    this.edgeIndex = new Map();
    this.topBeams = new THREE.InstancedMesh(this.beamGeo, this.mat.beam, edges.length);
    edges.forEach((e, k) => { this.edgeIndex.set(e, k); });
    this.topBeams.castShadow = true; this.topBeams.receiveShadow = true; this.dyn.add(this.topBeams);
    // connection plates + bolts, refreshed with the beams
    this.plates = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.28, 0.18), this.mat.plate, edges.length * 2);
    this.bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.019, 0.019, 0.05, 6).rotateZ(Math.PI / 2), this.mat.bolt, edges.length * 12);
    this.dyn.add(this.plates, this.bolts);
    this.refreshBeams();
    // deck on today's floor
    this.deckCells = [...L.deck].map(s => s.split(':').map(Number));
    for (const [i, j] of this.deckCells) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(BAY + 0.26, 0.05, BAY + 0.26), this.mat.deck);
      d.position.set(X0 + (i + 0.5) * BAY, H + 0.025, Z0 + (j + 0.5) * BAY); d.receiveShadow = true; this.dyn.add(d);
    }
    // perimeter cable around the decked area's outside edges (west face) + stanchions
    for (const [i, j] of this.deckCells) {
      if (i === 0) { const z0 = Z0 + j * BAY, z1 = z0 + BAY; for (const y of [0.55, 1.05]) lines.push(X0 - 0.1, H + y, z0, X0 - 0.1, H + y, z1); }
      if (j === 0) { const x0 = X0 + i * BAY, x1 = x0 + BAY; for (const y of [0.55, 1.05]) lines.push(x0, H + y, Z0 - 0.1, x1, H + y, Z0 - 0.1); }
      if (j === NZ - 1) { const x0 = X0 + i * BAY, x1 = x0 + BAY; for (const y of [0.55, 1.05]) lines.push(x0, H + y, Z0 + D + 0.1, x1, H + y, Z0 + D + 0.1); }
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    this.dyn.add(new THREE.LineSegments(lg, this.mat.cable));
    // harness anchors on every column cap
    this.anchors = [];
    const ag = new THREE.TorusGeometry(0.07, 0.016, 6, 14);
    const am = new THREE.InstancedMesh(ag, this.mat.anchor, (NX + 1) * (NZ + 1)); ci = 0;
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
      const n = nodePos(i, j); this.anchors.push({ i, j, pos: new THREE.Vector3(n.x + 0.16, H + 0.09, n.z + 0.16) });
      m.compose(p.set(n.x + 0.16, H + 0.09, n.z + 0.16), q.setFromEuler(new THREE.Euler(0, Math.PI / 4, 0)), sc); am.setMatrixAt(ci++, m);
    }
    this.dyn.add(am);
    this.buildProps(H);
    this.buildHoist(H);
    this.buildCrew(H);
    this.crane.setHeight(H);
    // park the crane's hook over the material pile, then it'll fetch the first beam when needed
    this.crane.hookY = H + 12; this.crane.tgt = null;
    this.load = null;
    this.night = preset.night;
    this.mat.glass.emissiveIntensity = preset.night >= 1 ? 1.2 : 0;
    this.buildWorkLights(H, preset);
  }
  boxUV(w, h, d, tw, th) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, n = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
      const sx = ny > 0.5 ? w : nx > 0.5 ? d : w, sy = ny > 0.5 ? d : h;
      uv.setXY(i, uv.getX(i) * sx / tw, uv.getY(i) * sy / th);
    }
    return g;
  }
  edgeState(id) { return this.L.edges.get(id); }
  refreshBeams() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let pi = 0, bi = 0;
    for (const [e, k] of this.edgeIndex) {
      const st = this.L.edges.get(e);
      if (st !== 'up') { this.topBeams.setMatrixAt(k, zero); continue; }
      const E = edgeInfo(e), ry = E.axis === 'x' ? 0 : Math.PI / 2;
      q.setFromAxisAngle(up, ry); m.compose(p.set(E.mid.x, this.H, E.mid.z), q, sc); this.topBeams.setMatrixAt(k, m);
      const dir = E.axis === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1), side = E.axis === 'x' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
      for (const end of [-1, 1]) {
        const c = new THREE.Vector3(E.mid.x, this.H - 0.2, E.mid.z).addScaledVector(dir, end * (this.beamLen / 2 - 0.05));
        m.compose(c.clone().addScaledVector(side, 0.013), q, sc); this.plates.setMatrixAt(pi++, m);
        for (const s of [-1, 1]) for (const yy of [-0.08, 0, 0.08]) { const b = c.clone().addScaledVector(side, s * 0.03).add(new THREE.Vector3(0, yy, 0)); m.compose(b, q, sc); this.bolts.setMatrixAt(bi++, m); }
      }
    }
    this.plates.count = pi; this.bolts.count = bi;
    this.topBeams.instanceMatrix.needsUpdate = this.plates.instanceMatrix.needsUpdate = this.bolts.instanceMatrix.needsUpdate = true;
  }
  buildProps(H) {
    this.colliders = [];
    const g = new THREE.Group(); this.dyn.add(g);
    const deckHas = (i, j) => this.L.deck.has(i + ':' + j);
    // pick a decked bay for the gear (prefer 0:2)
    const [pi, pj] = deckHas(0, 2) ? [0, 2] : [0, 1];
    const bx = X0 + pi * BAY, bz = Z0 + pj * BAY;
    const add = (mesh, x, y, z, r = 0.6) => { mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); this.colliders.push({ x, z, r }); return mesh; };
    // a bundle of beams on dunnage
    for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(iBeamGeo(5.5), this.mat.beam); b.rotation.y = Math.PI / 2; b.position.set(bx + 1.4 + k * 0.32, H + 0.52, bz + BAY / 2); b.castShadow = true; g.add(b); }
    const b2 = new THREE.Mesh(iBeamGeo(5.5), this.mat.beam); b2.rotation.y = Math.PI / 2; b2.position.set(bx + 1.56, H + 0.94, bz + BAY / 2); g.add(b2);
    for (const z of [-2, 2]) { const w = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.12), new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 1 })); w.position.set(bx + 1.7, H + 0.08, bz + BAY / 2 + z); g.add(w); }
    for (let z = -2.5; z <= 2.5; z += 0.9) this.colliders.push({ x: bx + 1.7, z: bz + BAY / 2 + z, r: 0.75 });
    // bolt kegs
    const keg = new THREE.MeshStandardMaterial({ color: 0x2850a0, roughness: 0.5, metalness: 0.4 });
    for (let k = 0; k < 3; k++) add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 16), keg), bx + 4.2 + k * 0.5, H + 0.3, bz + BAY - 1.2, 0.3);
    // welding machine + bottles
    const weldBox = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.75, 1.1), new THREE.MeshStandardMaterial({ color: 0xc23a1c, roughness: 0.5, metalness: 0.4 }));
    add(weldBox, bx + 5.6, H + 0.42, bz + 1.4, 0.7);
    for (const [dx, col] of [[0, 0x2f6a3a], [0.32, 0xb8b8b8]]) add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.4, 12), new THREE.MeshStandardMaterial({ color: col, roughness: 0.4, metalness: 0.5 })), bx + 4.4 + dx, H + 0.75, bz + 0.9, 0.25);
    // gang box
    add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 0.7), new THREE.MeshStandardMaterial({ color: 0xe0a51c, roughness: 0.5, metalness: 0.3 })), bx + 3.2, H + 0.5, bz + 0.7, 0.75);
    // cable spool
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.6, 18), new THREE.MeshStandardMaterial({ color: 0x8c6b45, roughness: 1 })); sp.rotation.z = Math.PI / 2;
    add(sp, bx + 6.4, H + 0.55, bz + BAY - 1.0, 0.6);
  }
  buildHoist(H) {
    const g = new THREE.Group(); this.dyn.add(g);
    const x = X0 - 2.3, z = Z0 + 1.5 * BAY;
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.7, H + 8, 0.7), new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.6, metalness: 0.6, wireframe: false }));
    mast.position.set(x - 2.2, (H + 8) / 2, z); g.add(mast);
    const cage = new THREE.MeshStandardMaterial({ color: 0x3d6f9a, roughness: 0.6, metalness: 0.4 });
    const fl = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.15, 3.4), cage); fl.position.set(x, H - 0.1, z); g.add(fl);
    const rf = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.1, 3.4), cage); rf.position.set(x, H + 2.5, z); g.add(rf);
    for (const [dx, dz] of [[-1.55, -1.65], [-1.55, 1.65], [1.55, -1.65], [1.55, 1.65]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.6, 0.08), cage); p.position.set(x + dx, H + 1.2, z + dz); g.add(p); }
    const mesh = new THREE.MeshStandardMaterial({ color: 0x3d6f9a, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
    for (const dz of [-1.65, 1.65]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 2.4), mesh); w.position.set(x, H + 1.2, z + dz); g.add(w); }
    const back = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 2.4), mesh); back.rotation.y = Math.PI / 2; back.position.set(x - 1.55, H + 1.2, z); g.add(back);
    this.colliders.push({ box: { x0: x - 1.6, x1: x - 1.4, z0: z - 1.7, z1: z + 1.7 } });
    this.hoistArea = { x0: x - 1.5, x1: X0, z0: z - 1.6, z1: z + 1.6 };
    this.spawn = new THREE.Vector3(X0 + 0.9, H, z);
  }
  buildCrew(H) {
    this.crew = [];
    // the foreman on the deck, radio in hand
    const deck0 = this.L.deck.has('0:2') ? [0, 2] : [0, 1];
    const fx = X0 + deck0[0] * BAY + 5.4, fz = Z0 + deck0[1] * BAY + 4.6;
    const fore = makeWorker({ vest: '#ff7a1a', hat: 0xf6f6f2, shirt: 0x3a3a40 }); fore.position.set(fx, H + 0.05, fz); fore.rotation.y = -2.2; this.dyn.add(fore);
    this.crew.push({ g: fore, kind: 'foreman', t: 0 }); this.colliders.push({ x: fx, z: fz, r: 0.45 });
    this.foreman = fore;
    // a welder working on the floor below (you'll see the arc flash through the beams)
    const wl = makeWorker({ vest: '#c8ef2a', hat: 0x2a5ad0, shirt: 0x6a4a2a }); wl.position.set(X0 + 3.2 * BAY, H - 3 * FLOOR_H + 0.06, Z0 + 0.6 * BAY); wl.rotation.y = 0.6;
    wl.userData.torso.rotation.x = 0.35; wl.userData.head.rotation.x = 0.3; wl.userData.arms.forEach(a => a.rotation.x = -0.9);
    this.dyn.add(wl); this.crew.push({ g: wl, kind: 'welder', t: 0 });
    this.weldLight = new THREE.PointLight(0x9fc8ff, 0, 9, 2); this.weldLight.position.copy(wl.position).add(new THREE.Vector3(0.4, 0.5, 0.5)); this.dyn.add(this.weldLight);
    // a connector sitting on the far corner, waiting on steel
    const cn = makeWorker({ vest: '#c8ef2a', hat: 0xe8c21a, shirt: 0x47505c });
    const cp = nodePos(NX, NZ); cn.position.set(cp.x - 0.05, H - 0.38, cp.z + 0.05); cn.rotation.y = Math.PI * 0.75;
    cn.userData.legs.forEach((l, k) => { l.rotation.x = -1.45; l.rotation.z = (k ? 1 : -1) * 0.2; });
    this.dyn.add(cn); this.crew.push({ g: cn, kind: 'sit', t: 0 });
    this.crewSpots = [{ i: NX, j: NZ }];
  }
  buildWorkLights(H, preset) {
    if (this.lights) for (const l of this.lights) l.parent?.remove(l);
    this.lights = [];
    if (preset.night < 0.3) return;
    // two floodlights on the core's jump form + a string of bulbs on the deck
    for (const [x, z] of [[X0 + CORE.i * BAY + 0.5, Z0 + CORE.j * BAY], [X0 + (CORE.i + 1) * BAY - 0.5, Z0 + (CORE.j + 1) * BAY]]) {
      const s = new THREE.SpotLight(0xfff1d8, 220 * preset.night, 60, 1.0, 0.6, 1.6); s.position.set(x, H + 8, z); s.target.position.set(x > 0 ? x - 8 : x + 8, H, z); this.dyn.add(s, s.target); this.lights.push(s);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.2), new THREE.MeshBasicMaterial({ color: 0xfff6e0 })); lamp.position.set(x, H + 8, z); this.dyn.add(lamp);
    }
    const bulbs = new THREE.PointLight(0xffc77a, 18 * preset.night, 16, 1.8); bulbs.position.set(X0 + 3, H + 2.6, Z0 + 1.5 * BAY); this.dyn.add(bulbs); this.lights.push(bulbs);
  }
  // ------------------------------------------------------------------ the beam on the hook
  attachLoad(edgeId, kind = 'beam') {
    if (this.load) this.root.remove(this.load.g);
    const g = new THREE.Group();
    const mat = kind === 'top' ? new THREE.MeshStandardMaterial({ map: signedBeamTex(), roughness: 0.6, metalness: 0.15 }) : this.mat.beam;
    const beam = new THREE.Mesh(this.beamGeo, mat); beam.castShadow = true; g.add(beam);
    if (kind === 'top') {
      // the flag and the little evergreen ride the last beam up
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.2, 6), this.mat.plate); pole.position.set(-1.5, 1.1, 0); g.add(pole);
      const [c, f] = canvas(96, 64);
      for (let k = 0; k < 13; k++) { f.fillStyle = k % 2 ? '#fff' : '#b22234'; f.fillRect(0, k * 64 / 13, 96, 64 / 13 + 0.5); }
      f.fillStyle = '#3c3b6e'; f.fillRect(0, 0, 40, 34); f.fillStyle = '#fff'; for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) f.fillRect(3 + x * 6.2, 3 + y * 6.2, 2, 2);
      this.flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8, 10, 4), new THREE.MeshStandardMaterial({ map: tex(c), side: THREE.DoubleSide, roughness: 0.8 }));
      this.flag.position.set(-0.9, 1.75, 0); g.add(this.flag);
      const tree = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.4, 10), new THREE.MeshStandardMaterial({ color: 0x245a2a, roughness: 1 })); tree.position.set(1.6, 0.7, 0); tree.castShadow = true; g.add(tree);
    }
    // slings up to the hook
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(new Array(12).fill(0), 3));
    const slings = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0x2b2b2b })); slings.frustumCulled = false;
    this.root.add(g); this.root.add(slings);
    const E = edgeInfo(edgeId);
    this.load = { g, slings, edge: edgeId, E, yaw: E.axis === 'x' ? 0 : Math.PI / 2, sway: 0, swayV: 0, off: new THREE.Vector3(), kind, landed: false };
    return this.load;
  }
  dropLoad() { if (!this.load) return; this.root.remove(this.load.g, this.load.slings); this.load = null; this.flag = null; }
  // ------------------------------------------------------------------ markers
  setMarker(pos) { if (!pos) { this.marker.visible = false; return; } this.marker.visible = true; this.marker.position.copy(pos); }
  // ------------------------------------------------------------------ per frame
  update(dt, cam, ctx) {
    this.t += dt;
    this.crane.update(dt, this.night);
    // hanging load follows the hook (+ swing offset the crane task controls)
    const L = this.load;
    if (L) {
      const hp = this.crane.hookPos;
      const dir = L.E.axis === 'x' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);   // it swings sideways
      const pos = hp.clone().add(new THREE.Vector3(0, -2.6, 0)).addScaledVector(dir, L.sway).add(L.off);
      if (L.landed) pos.set(L.E.mid.x, this.H, L.E.mid.z);
      L.g.position.copy(pos); L.g.rotation.set(0, L.yaw + (L.yawWob || 0), L.tilt || 0);
      const a = L.slings.geometry.attributes.position, ends = [-1.6, 1.6];
      for (let k = 0; k < 2; k++) {
        const e = new THREE.Vector3(ends[k], 0.02, 0).applyEuler(L.g.rotation).add(pos);
        a.setXYZ(k * 2, hp.x, hp.y - 0.65, hp.z); a.setXYZ(k * 2 + 1, e.x, e.y, e.z);
      }
      a.needsUpdate = true;
      L.slings.visible = !L.landed || !L.released;
    }
    if (this.flag) { const p = this.flag.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 0.6; p.setZ(i, Math.sin(this.t * 7 + x * 5) * 0.07 * x); } p.needsUpdate = true; }
    // marker pulse
    if (this.marker.visible) { const s = 1 + 0.12 * Math.sin(this.t * 4); this.markerRing.scale.set(s, s, s); }
    // crew idles
    for (const c of this.crew) {
      c.t += dt; const u = c.g.userData;
      if (c.kind === 'foreman') {
        u.torso.rotation.y = Math.sin(c.t * 0.3) * 0.15; u.head.rotation.y = Math.sin(c.t * 0.5 + 1) * 0.5;
        const talk = ctx.talking ? 1 : 0; c.arm = (c.arm || 0) + (talk - (c.arm || 0)) * Math.min(1, dt * 5);
        u.arms[1].rotation.x = -c.arm * 2.2; u.arms[1].rotation.z = c.arm * 0.3;
        u.arms[0].rotation.x = Math.sin(c.t * 0.4) * 0.05;
      } else if (c.kind === 'welder') {
        const on = (c.t % 7) < 4.5; this.weldLight.intensity = on ? (8 + Math.random() * 14) * (this.night >= 1 ? 2 : 1) : 0;
      } else if (c.kind === 'sit') { u.head.rotation.y = Math.sin(c.t * 0.2) * 0.6; u.legs.forEach((l, k) => l.rotation.x = -1.45 + Math.sin(c.t * 1.3 + k * 2) * 0.12); }
    }
    // rain falls around the camera, slanted by the wind
    if (this.rain.visible) {
      const a = this.rain.geometry.attributes.position, arr = a.array, wx = ctx.windX * 0.06, wz = ctx.windZ * 0.06;
      this.rain.position.set(cam.position.x, cam.position.y, cam.position.z);
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= 16 * dt; arr[i] += wx * 16 * dt; arr[i + 2] += wz * 16 * dt;
        if (arr[i + 1] < -12) { arr[i + 1] += 36; arr[i] = (Math.random() - 0.5) * 50; arr[i + 2] = (Math.random() - 0.5) * 50; }
        arr[i + 3] = arr[i] - wx * 0.5; arr[i + 4] = arr[i + 1] - 0.55; arr[i + 5] = arr[i + 2] - wz * 0.5;
      }
      a.needsUpdate = true;
    }
  }
}
