// SPELLDOWN studio: a late-night TV set. Every speller is a person; whoever's turn it is walks up to the
// mic in front of the big TV, and the TV reads out the word. In the lobby (and on the title screen) you can walk around.
import * as THREE from '../vendor/three.module.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angLerp = (a, b, t) => { let d = ((b - a + Math.PI * 3) % TAU) - Math.PI; return a + d * t; };
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---------------------------------------------------------------- how a person looks (shared with the 2D avatars)
const SKIN = ['#f6d7c3', '#eac0a0', '#d9a07a', '#c68a5e', '#a86b43', '#8a5534', '#6b3f24', '#4e2c19'];
const HAIR = ['#141110', '#2b1d14', '#4a3020', '#6e4a2c', '#a7773f', '#d6b36a', '#8c2d1e', '#b9b3ad', '#e8e2d8'];
const PANTS = ['#1d2230', '#2b2b2e', '#3b4252', '#1f3a5a', '#4a3d31', '#2f3d2c', '#5a5a60', '#191919'];
export function lookFor(name, color) {
  const h = hash(name + '|' + color);
  return {
    skin: SKIN[h % SKIN.length], hair: HAIR[(h >>> 3) % HAIR.length], pants: PANTS[(h >>> 7) % PANTS.length], shirt: color,
    style: ['short', 'long', 'buzz', 'bun', 'curly', 'bald', 'short', 'long'][(h >>> 11) % 8],
    sleeves: (h >>> 14) % 3 === 0 ? 'short' : 'long', build: 0.93 + ((h >>> 16) % 15) / 100, height: 0.94 + ((h >>> 20) % 13) / 100,
    shoes: ['#f2f2f2', '#141414', '#7a4a2a', '#c9c9c9'][(h >>> 24) % 4],
  };
}
// a head-and-shoulders portrait for lobby cards, the strip and results
export function avatarSVG(look) {
  const hairTop = look.style === 'bald' ? '' : look.style === 'buzz' ? `<path d="M31 36 Q50 18 69 36 Q66 28 50 26 Q34 28 31 36Z" fill="${look.hair}"/>`
    : look.style === 'curly' ? `<g fill="${look.hair}">${[[34, 30], [42, 24], [50, 22], [58, 24], [66, 30], [30, 38], [70, 38]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8"/>`).join('')}</g>`
    : `<path d="M29 42 Q28 20 50 20 Q72 20 71 42 Q66 30 50 30 Q36 30 29 42Z" fill="${look.hair}"/>`;
  const hairBack = look.style === 'long' ? `<path d="M29 40 Q26 62 32 70 L68 70 Q74 62 71 40Z" fill="${look.hair}"/>` : look.style === 'bun' ? `<circle cx="50" cy="16" r="9" fill="${look.hair}"/>` : '';
  return `<svg viewBox="0 0 100 100">${hairBack}<path d="M14 100 Q16 74 36 70 L64 70 Q84 74 86 100Z" fill="${look.shirt}"/>
  <rect x="43" y="58" width="14" height="14" rx="4" fill="${look.skin}"/><ellipse cx="50" cy="44" rx="20" ry="23" fill="${look.skin}"/>${hairTop}
  <circle cx="43" cy="46" r="2.2" fill="#1a1411"/><circle cx="57" cy="46" r="2.2" fill="#1a1411"/><path d="M45 56 Q50 59 55 56" stroke="#1a1411" stroke-width="1.8" fill="none" stroke-linecap="round" opacity=".7"/></svg>`;
}

// ---------------------------------------------------------------- a person
const G = {};   // shared geometry
function geo() {
  if (G.limb) return G;
  G.limb = new THREE.CapsuleGeometry(1, 1, 4, 10);
  G.sphere = new THREE.SphereGeometry(1, 20, 14);
  G.cap = new THREE.SphereGeometry(1, 20, 12, 0, TAU, 0, Math.PI * 0.55);
  G.box = new THREE.BoxGeometry(1, 1, 1);
  G.cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  G.torso = new THREE.CylinderGeometry(1, 0.84, 1, 20, 1);   // tapers from shoulders to waist
  return G;
}
const matCache = new Map();
function mat(color, rough = 0.8, extra = {}) {
  const k = color + rough + JSON.stringify(extra);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra }));
  return matCache.get(k);
}
function part(g, m, sx, sy, sz, parent, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o;
}
function limb(parent, len, r, m, x, y, z, rEnd = r) {
  // a pivot at the joint, a ball on the joint so bends stay closed, and a tapered limb hanging down
  const pivot = new THREE.Group(); pivot.position.set(x, y, z); parent.add(pivot);
  part(G.sphere, m, r, r, r, pivot, 0, 0, 0);
  const seg = part(G.torso, m, r, len, r, pivot, 0, -len / 2);
  seg.scale.set(r, len, r); seg.geometry = new THREE.CylinderGeometry(1, rEnd / r, 1, 12);
  return pivot;
}

class Person {
  constructor(look, name) {
    geo();
    this.look = look; this.name = name;
    this.root = new THREE.Group();
    const body = this.body = new THREE.Group(); this.root.add(body);
    body.scale.setScalar(look.height);
    const skin = mat(look.skin, 0.65), shirt = mat(look.shirt, 0.85), pants = mat(look.pants, 0.9), hair = mat(look.hair, 0.9), shoe = mat(look.shoes, 0.6);
    const w = look.build;
    // legs
    this.hips = new THREE.Group(); this.hips.position.y = 0.95; body.add(this.hips);
    part(G.sphere, pants, 0.17 * w, 0.12, 0.12, this.hips, 0, 0.02, 0);
    const leg = side => {
      const hip = limb(this.hips, 0.47, 0.082, pants, side * 0.095 * w, 0, 0, 0.062);
      const knee = limb(hip, 0.46, 0.062, pants, 0, -0.47, 0, 0.048);
      const sh = part(G.limb, shoe, 0.058, 0.085, 0.05, knee, 0, -0.475, 0.06); sh.rotation.x = Math.PI / 2;
      return [hip, knee];
    };
    [this.hipL, this.kneeL] = leg(1); [this.hipR, this.kneeR] = leg(-1);
    // torso
    this.spine = new THREE.Group(); this.spine.position.y = 0.02; this.hips.add(this.spine);
    part(G.torso, shirt, 0.19 * w, 0.46, 0.115, this.spine, 0, 0.25, 0);
    part(G.sphere, shirt, 0.19 * w, 0.07, 0.115, this.spine, 0, 0.48, 0);            // shoulders
    part(G.sphere, shirt, 0.16 * w, 0.05, 0.1, this.spine, 0, 0.02, 0);               // waist
    // arms
    const arm = side => {
      const sh = limb(this.spine, 0.29, 0.058, shirt, side * 0.2 * w, 0.465, 0, 0.046);
      const el = limb(sh, 0.26, 0.045, look.sleeves === 'short' ? skin : shirt, 0, -0.29, 0, 0.035);
      if (look.sleeves !== 'short') part(G.cyl, skin, 0.034, 0.03, 0.034, el, 0, -0.265, 0);   // wrist
      part(G.sphere, skin, 0.042, 0.06, 0.028, el, 0, -0.31, 0);
      return [sh, el];
    };
    [this.shL, this.elL] = arm(1); [this.shR, this.elR] = arm(-1);
    // neck + head
    this.neck = new THREE.Group(); this.neck.position.y = 0.52; this.spine.add(this.neck);
    part(G.cyl, skin, 0.05, 0.1, 0.05, this.neck, 0, 0.04, 0);
    const head = this.head = new THREE.Group(); head.position.y = 0.17; this.neck.add(head);
    part(G.sphere, skin, 0.1, 0.122, 0.11, head, 0, 0, 0);
    part(G.sphere, skin, 0.018, 0.028, 0.018, head, 0, -0.005, 0.108);                 // nose
    const eye = mat('#16110e', 0.3);
    part(G.sphere, eye, 0.013, 0.015, 0.008, head, 0.037, 0.02, 0.098); part(G.sphere, eye, 0.013, 0.015, 0.008, head, -0.037, 0.02, 0.098);
    part(G.box, mat(look.hair, 0.9), 0.034, 0.006, 0.01, head, 0.038, 0.045, 0.1); part(G.box, mat(look.hair, 0.9), 0.034, 0.006, 0.01, head, -0.038, 0.045, 0.1);
    part(G.sphere, skin, 0.02, 0.03, 0.015, head, 0.1, 0, 0); part(G.sphere, skin, 0.02, 0.03, 0.015, head, -0.1, 0, 0);  // ears
    const s = look.style;
    const hairCap = (sx, sy, sz, y) => { const c = part(G.cap, hair, sx, sy, sz, head, 0, y + 0.006, -0.008); c.rotation.x = -0.16; return c; };
    if (s === 'short' || s === 'long' || s === 'bun') hairCap(0.107, 0.128, 0.117, 0.018);
    if (s === 'buzz') hairCap(0.103, 0.124, 0.112, 0.012);
    part(G.box, mat('#6b3a34', 0.6), 0.036, 0.006, 0.01, head, 0, -0.058, 0.098);   // mouth
    if (s === 'curly') { hairCap(0.116, 0.138, 0.124, 0.02); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; part(G.sphere, hair, 0.04, 0.04, 0.04, head, Math.cos(a) * 0.09, 0.06 + Math.sin(i) * 0.02, Math.sin(a) * 0.09 - 0.01); } }
    if (s === 'long') part(G.box, hair, 0.2, 0.2, 0.06, head, 0, -0.07, -0.075);
    if (s === 'bun') part(G.sphere, hair, 0.05, 0.05, 0.05, head, 0, 0.1, -0.08);
    this.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
    // name tag
    this.tag = makeTag(name);
    this.tag.position.y = 1.97 * look.height;
    this.root.add(this.tag);

    this.pos = new THREE.Vector3(); this.yaw = 0;
    this.path = []; this.faceYaw = null; this.onArrive = null;
    this.state = 'idle'; this.stateT = 0; this.phase = Math.random() * TAU; this.t = Math.random() * 10;
    this.pose = {}; this.typeKick = 0; this.speed = 1.7; this.moving = false; this.dim = false;
  }
  setTag(name) { if (name === this.name) return; this.name = name; this.root.remove(this.tag); this.tag = makeTag(name); this.tag.position.y = 1.97 * this.look.height; this.root.add(this.tag); }
  place(x, z, yaw) { this.pos.set(x, 0, z); this.yaw = yaw; this.path = []; this.sync(); }
  walkTo(points, faceYaw, then) {
    this.path = points.map(p => new THREE.Vector3(p[0], 0, p[1]));
    this.faceYaw = faceYaw; this.onArrive = then || null;
    if (this.state === 'sit') this.set('idle');
  }
  set(state) { if (this.state !== state) { this.state = state; this.stateT = 0; } }
  sync() { this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; }

  update(dt) {
    this.t += dt; this.stateT += dt;
    // walking along the path
    let walking = false;
    if (this.path.length) {
      const tgt = this.path[0], dx = tgt.x - this.pos.x, dz = tgt.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.05) { this.path.shift(); if (!this.path.length && this.onArrive) { const f = this.onArrive; this.onArrive = null; f(); } }
      else {
        const step = Math.min(d, this.speed * dt);
        this.pos.x += dx / d * step; this.pos.z += dz / d * step;
        this.yaw = angLerp(this.yaw, Math.atan2(dx, dz), Math.min(1, dt * 10));
        walking = true;
      }
    } else if (this.faceYaw != null) this.yaw = angLerp(this.yaw, this.faceYaw, Math.min(1, dt * 6));
    if (this.moving) walking = true;
    this.walking = walking;
    this.sync();
    this.animate(dt, walking);
  }

  animate(dt, walking) {
    const P = { hipL: 0, hipR: 0, kneeL: 0.05, kneeR: 0.05, shL: 0.05, shR: 0.05, shLz: 0.08, shRz: -0.08, elL: -0.15, elR: -0.15, spine: 0, neck: 0, headY: 0, y: 0, tilt: 0 };
    const t = this.t, st = this.state;
    if (walking) {
      this.phase += dt * this.speed * 5.2;
      const s = Math.sin(this.phase);
      P.hipL = -s * 0.5; P.hipR = s * 0.5;
      P.kneeL = 0.1 + Math.max(0, Math.sin(this.phase - 1.3)) * 0.9; P.kneeR = 0.1 + Math.max(0, Math.sin(this.phase + Math.PI - 1.3)) * 0.9;
      P.shL = s * 0.45; P.shR = -s * 0.45; P.elL = -0.3; P.elR = -0.3;
      P.y = Math.abs(Math.cos(this.phase)) * 0.035; P.spine = 0.05;
    } else if (st === 'type' || st === 'think') {
      P.shL = -0.75; P.shR = -0.75; P.elL = -1.0; P.elR = -1.0; P.shLz = 0.25; P.shRz = -0.25; P.spine = 0.1; P.neck = 0.15;
      this.typeKick = Math.max(0, this.typeKick - dt * 8);
      const k = this.typeKick, side = Math.floor(t * 9) % 2;
      if (side) { P.elL -= k * 0.25; P.shL -= k * 0.08; } else { P.elR -= k * 0.25; P.shR -= k * 0.08; }
      if (st === 'think') { P.shR = -1.3; P.elR = -2.25; P.shRz = -0.15; P.neck = -0.05; P.tilt = 0.12; P.shL = -0.2; P.elL = -1.4; P.shLz = 0.35; }
    } else if (st === 'cheer') {
      const j = Math.max(0, Math.sin(this.stateT * 9));
      P.shL = -2.8; P.shR = -2.8; P.shLz = 0.35; P.shRz = -0.35; P.elL = -0.3 - j * 0.3; P.elR = -0.3 - j * 0.3; P.y = this.stateT < 1.6 ? j * 0.16 : 0; P.neck = -0.25; P.spine = -0.08;
      P.kneeL = P.kneeR = 0.15 + (1 - j) * 0.25; P.hipL = P.hipR = -(1 - j) * 0.15;
    } else if (st === 'slump') {
      P.spine = 0.3; P.neck = 0.45; P.shL = -2.3; P.shR = -2.3; P.shLz = 0.55; P.shRz = -0.55; P.elL = -2.2; P.elR = -2.2;
      if (this.stateT > 1.6) { P.shL = P.shR = 0.1; P.elL = P.elR = -0.1; P.shLz = 0.05; P.shRz = -0.05; P.neck = 0.3; P.spine = 0.12; }
    } else if (st === 'sit') {
      P.hipL = P.hipR = -1.5; P.kneeL = P.kneeR = 1.5; P.y = -0.43; P.spine = 0.08; P.shL = P.shR = -0.5; P.elL = P.elR = -0.9; P.shLz = 0.12; P.shRz = -0.12; P.neck = 0.2;
    } else if (st === 'wave') {
      P.shR = -2.6; P.shRz = -0.5; P.elR = -0.6 + Math.sin(t * 10) * 0.35;
    } else if (st === 'watch') {
      P.shL = 0.15; P.shR = 0.15; P.shLz = 0.25; P.shRz = -0.25; P.elL = -1.6; P.elR = -1.6;   // arms folded-ish
    }
    // idle life: breathing, weight shifts, glances
    if (!walking && st !== 'sit' && st !== 'cheer') {
      const b = Math.sin(t * 1.6) * 0.012;
      P.spine += b; P.headY += Math.sin(t * 0.37 + this.phase) * 0.25;
      P.hipL += Math.sin(t * 0.5 + this.phase) * 0.04; P.hipR -= Math.sin(t * 0.5 + this.phase) * 0.04;
    }
    const k = Math.min(1, dt * (walking ? 14 : 8));
    for (const key in P) this.pose[key] = lerp(this.pose[key] ?? P[key], P[key], k);
    const p = this.pose;
    this.hipL.rotation.x = p.hipL; this.hipR.rotation.x = p.hipR; this.kneeL.rotation.x = p.kneeL; this.kneeR.rotation.x = p.kneeR;
    this.shL.rotation.set(p.shL, 0, p.shLz); this.shR.rotation.set(p.shR, 0, p.shRz);
    this.elL.rotation.x = p.elL; this.elR.rotation.x = p.elR;
    this.spine.rotation.x = p.spine; this.neck.rotation.x = p.neck; this.head.rotation.set(0, p.headY, p.tilt);
    this.body.position.y = p.y;
  }
}

function makeTag(name) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '700 30px -apple-system, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';
  const w = Math.min(248, g.measureText(name).width + 28);
  g.fillStyle = 'rgba(10,10,14,0.72)'; roundRect(g, 128 - w / 2, 10, w, 44, 10); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 128, 33);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  s.scale.set(0.9, 0.225, 1); s.renderOrder = 10;
  return s;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// ---------------------------------------------------------------- the studio
export const MIC = { x: 0, z: -2.35, yaw: Math.PI };
const TV_Z = -7.7, TV_Y = 3.3, TV_W = 7.6, TV_H = TV_W * 9 / 16;

export class Studio {
  constructor(canvas, { lq = false } = {}) {
    this.canvas = canvas; this.lq = lq;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !lq, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, lq ? 1 : 1.75));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = !lq; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#07070a');
    this.scene.fog = new THREE.FogExp2('#07070a', 0.035);
    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 120);
    this.camPos = new THREE.Vector3(0, 3, 9); this.camLook = new THREE.Vector3(0, 2, -4);
    this.camera.position.copy(this.camPos);
    this.people = new Map(); this.myId = null; this.shot = 'title'; this.speakerId = null; this.t = 0;
    this.keys = new Set(); this.voiceLevel = () => 0;
    this.tvState = { kind: 'title' };
    this.build();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.last = performance.now();
    const loop = () => { requestAnimationFrame(loop); this.frame(); };
    requestAnimationFrame(loop);
  }

  build() {
    const S = this.scene;
    // floor: dark, slightly glossy
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: '#0e0e12', roughness: 0.32, metalness: 0.25 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor);
    // round stage under the mic with a glowing edge
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.3, 0.08, 64), new THREE.MeshStandardMaterial({ color: '#16161c', roughness: 0.25, metalness: 0.4 }));
    stage.position.set(MIC.x, 0.04, MIC.z - 0.4); stage.receiveShadow = true; S.add(stage);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.025, 8, 96), new THREE.MeshBasicMaterial({ color: '#ff3b30' }));
    this.ring.rotation.x = Math.PI / 2; this.ring.position.set(MIC.x, 0.085, MIC.z - 0.4); S.add(this.ring);
    this.spotRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.47, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5 }));
    this.spotRing.rotation.x = -Math.PI / 2; this.spotRing.position.set(MIC.x, 0.09, MIC.z); S.add(this.spotRing);
    // back wall with LED strips
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 14), new THREE.MeshStandardMaterial({ color: '#0b0b0f', roughness: 0.9 }));
    wall.position.set(0, 7, TV_Z - 0.3); wall.receiveShadow = true; S.add(wall);
    this.leds = [];
    for (let i = -9; i <= 9; i++) {
      if (Math.abs(i) < 3) continue;
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.06, 5.5, 0.04), new THREE.MeshBasicMaterial({ color: i % 2 ? '#ff3b30' : '#3a3aff' }));
      led.position.set(i * 1.05, 3.2, TV_Z - 0.25); S.add(led); this.leds.push(led);
    }
    // the TV
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(TV_W + 0.3, TV_H + 0.3, 0.18), new THREE.MeshStandardMaterial({ color: '#050506', roughness: 0.3, metalness: 0.6 }));
    bezel.position.set(0, TV_Y, TV_Z); S.add(bezel);
    this.tvCanvas = document.createElement('canvas'); this.tvCanvas.width = 1280; this.tvCanvas.height = 720;
    this.tvCtx = this.tvCanvas.getContext('2d');
    this.tvTex = new THREE.CanvasTexture(this.tvCanvas); this.tvTex.colorSpace = THREE.SRGBColorSpace; this.tvTex.anisotropy = 4;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(TV_W, TV_H), new THREE.MeshBasicMaterial({ map: this.tvTex, toneMapped: false }));
    screen.position.set(0, TV_Y, TV_Z + 0.095); S.add(screen);
    this.tvLight = new THREE.PointLight('#8fb6ff', 6, 14, 1.6); this.tvLight.position.set(0, TV_Y, TV_Z + 1.6); S.add(this.tvLight);
    // podium with a keyboard and a gooseneck mic
    const pod = new THREE.Group(); pod.position.set(MIC.x, 0, MIC.z - 0.55); S.add(pod);
    const dark = new THREE.MeshStandardMaterial({ color: '#1a1a20', roughness: 0.35, metalness: 0.5 });
    const podBody = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 0.45), dark); podBody.position.y = 0.5; podBody.castShadow = podBody.receiveShadow = true; pod.add(podBody);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 0.55), new THREE.MeshStandardMaterial({ color: '#2a2a33', roughness: 0.3, metalness: 0.6 })); top.position.set(0, 1.03, 0.02); top.rotation.x = 0.12; top.castShadow = true; pod.add(top);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.03, 0.02), new THREE.MeshBasicMaterial({ color: '#ff3b30' })); strip.position.set(0, 0.6, 0.23); pod.add(strip);
    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.15), new THREE.MeshStandardMaterial({ color: '#0c0c0e', roughness: 0.5 })); kb.position.set(0, 1.07, 0.12); kb.rotation.x = 0.12; pod.add(kb);
    this.kbGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.13), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.12 }));
    this.kbGlow.position.set(0, 1.082, 0.12); this.kbGlow.rotation.x = -Math.PI / 2 + 0.12; pod.add(this.kbGlow);
    const neckCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.28, 1.05, 0), new THREE.Vector3(0.3, 1.3, 0.05), new THREE.Vector3(0.22, 1.48, 0.22), new THREE.Vector3(0.12, 1.52, 0.33)]);
    pod.add(new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 20, 0.012, 6), dark));
    const micHead = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.08, 4, 10), new THREE.MeshStandardMaterial({ color: '#333', roughness: 0.6, metalness: 0.4 }));
    micHead.position.set(0.1, 1.53, 0.36); micHead.rotation.x = 1.2; pod.add(micHead);
    // studio cameras and trusses for atmosphere
    for (const sx of [-1, 1]) {
      const cam = new THREE.Group(); cam.position.set(sx * 6.5, 0, 3.5); cam.rotation.y = sx * 0.6; S.add(cam);
      for (let i = 0; i < 3; i++) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5), dark); const a = i / 3 * TAU; leg.position.set(Math.cos(a) * 0.3, 0.7, Math.sin(a) * 0.3); leg.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); cam.add(leg); }
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.7), new THREE.MeshStandardMaterial({ color: '#202026', roughness: 0.5, metalness: 0.3 })); body.position.y = 1.6; body.castShadow = true; cam.add(body);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.3, 16), dark); lens.rotation.x = Math.PI / 2; lens.position.set(0, 1.6, -0.45); cam.add(lens);
      const tally = new THREE.Mesh(new THREE.SphereGeometry(0.03), new THREE.MeshBasicMaterial({ color: '#ff3b30' })); tally.position.set(0, 1.82, -0.2); cam.add(tally);
      const truss = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 22), new THREE.MeshStandardMaterial({ color: '#1c1c22', roughness: 0.6, metalness: 0.6 })); truss.position.set(sx * 5, 7.5, 0); S.add(truss);
    }
    // benches for spellers who are out
    for (const sx of [-1, 1]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 9), new THREE.MeshStandardMaterial({ color: '#23232a', roughness: 0.6, metalness: 0.2 }));
      bench.position.set(sx * 9, 0.225, 1); bench.castShadow = bench.receiveShadow = true; S.add(bench);
    }
    // lights
    S.add(new THREE.HemisphereLight('#8088b8', '#141418', 1.1));
    const key = this.key = new THREE.SpotLight('#fff1dc', 160, 22, 0.45, 0.5, 1.4);
    key.position.set(2.5, 8, MIC.z + 3); key.target.position.set(MIC.x, 0.8, MIC.z); key.castShadow = !this.lq;
    key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005; S.add(key, key.target);
    const fill = new THREE.SpotLight('#ffe9d6', 30, 12, 0.35, 0.8, 1.5);        // soft light on the speller's face from the TV side
    fill.position.set(-1.2, 3.2, TV_Z + 1.5); fill.target.position.set(MIC.x, 1.5, MIC.z); S.add(fill, fill.target);
    const rimL = new THREE.SpotLight('#ff3b30', 40, 18, 0.6, 0.6, 1.6); rimL.position.set(-7, 6, -5); rimL.target.position.set(0, 1, 0); S.add(rimL, rimL.target);
    const rimR = new THREE.SpotLight('#4d5cff', 40, 18, 0.6, 0.6, 1.6); rimR.position.set(7, 6, -5); rimR.target.position.set(0, 1, 0); S.add(rimR, rimR.target);
    const crowd = new THREE.SpotLight('#ffe2c0', 70, 24, 0.85, 0.7, 1.3); crowd.position.set(0, 9, 7); crowd.target.position.set(0, 0, 2); S.add(crowd, crowd.target);
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1.2 ? 58 : 42;
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ people
  setPlayers(list, myId) {
    this.myId = myId;
    const keep = new Set(list.map(p => p.id));
    for (const [id, per] of this.people) if (!keep.has(id)) { this.scene.remove(per.root); this.people.delete(id); }
    list.forEach(p => {
      let per = this.people.get(p.id);
      const look = lookFor(p.name, p.color);
      if (per && per.look.shirt !== look.shirt) { this.scene.remove(per.root); this.people.delete(p.id); per = null; }
      if (!per) {
        per = new Person(look, p.name);
        per.id = p.id;
        const e = this.entrance(p.id);
        per.place(e[0], e[1], 0);
        this.scene.add(per.root); this.people.set(p.id, per);
        per.fresh = true;
      }
      per.setTag(p.name);
      per.tag.visible = p.id !== myId || this.shot === 'lobby';
      per.out = !!p.out;
    });
    this.order = list.map(p => p.id);
  }
  entrance(id) { const h = hash('in' + id); return [(h % 2 ? -1 : 1) * 11, 3 + (h % 5)]; }
  // standing spots: two arcs facing the stage (up to 20)
  homeSpot(i, n) {
    const row = i < 10 ? 0 : 1, inRow = row ? n - 10 : Math.min(n, 10), k = row ? i - 10 : i;
    const r = row ? 6.4 : 4.9, spread = Math.min(1.25, 0.2 * Math.max(1, inRow - 1));
    const a = inRow <= 1 ? 0 : -spread / 2 + spread * k / (inRow - 1);
    const x = MIC.x + Math.sin(a) * r * 1.2, z = MIC.z + Math.cos(a) * r;
    return [x, z, Math.atan2(0 - x, TV_Z - z)];
  }
  benchSpot(outIndex) { const side = outIndex % 2 ? 1 : -1, k = Math.floor(outIndex / 2); return [side * 9, -2.6 + k * 0.85, side > 0 ? -Math.PI / 2 : Math.PI / 2]; }

  // everyone walks to where they belong for the current game state
  arrange() {
    const ids = this.order || [];
    let outIdx = 0;
    const standing = ids.filter(id => { const p = this.people.get(id); return p && !p.out; });
    ids.forEach(id => {
      const p = this.people.get(id); if (!p) return;
      if (id === this.speakerId && this.shot !== 'lobby') return;
      if (p.out) {
        const [x, z, yaw] = this.benchSpot(outIdx++);
        if (Math.hypot(p.pos.x - x, p.pos.z - z) > 0.1 || p.state !== 'sit') p.walkTo([[x * 0.93, z], [x, z]], yaw, () => p.set('sit'));
        return;
      }
      const i = standing.indexOf(id);
      const [x, z, yaw] = this.homeSpot(i < 0 ? 0 : i, standing.length);
      if (Math.hypot(p.pos.x - x, p.pos.z - z) > 0.1) p.walkTo([[x, z]], yaw, () => p.set('watch'));
      else { p.faceYaw = yaw; if (p.state === 'idle' || p.state === 'sit') p.set('watch'); }
    });
  }

  // the speller walks up to the mic
  callUp(id, instant) {
    const prev = this.speakerId;
    this.speakerId = id;
    if (prev && prev !== id) this.arrange();
    const p = this.people.get(id); if (!p) return;
    p.set('idle');
    if (instant || this.shot === 'solo') { p.place(MIC.x, MIC.z, MIC.yaw); p.faceYaw = MIC.yaw; p.set('think'); return; }
    p.speed = 2.3;
    p.walkTo([[p.pos.x * 0.5, MIC.z + 1.6], [MIC.x, MIC.z]], MIC.yaw, () => p.set('think'));
  }
  typed(id) { const p = this.people.get(id); if (p) { if (p.state === 'think') p.set('type'); p.typeKick = 1; this.kbGlow.material.opacity = 0.5; } }
  react(id, ok) { const p = this.people.get(id); if (p) p.set(ok ? 'cheer' : 'slump'); }
  sendHome(id) { if (this.speakerId === id) this.speakerId = null; this.arrange(); }
  celebrate(id) { const p = this.people.get(id); if (!p) return; this.speakerId = id; p.walkTo([[MIC.x, MIC.z]], 0, () => p.set('cheer')); for (const [pid, q] of this.people) if (pid !== id && !q.out) q.set('watch'); }

  setShot(shot) {
    // the reaction camera sits on the far side of the speller: cut to and from it instead of flying through them
    if (shot !== this.shot && (shot === 'reaction' || this.shot === 'reaction')) this.cut = true;
    this.shot = shot;
    for (const [id, p] of this.people) p.tag.visible = id !== this.myId || shot === 'lobby';
    if (shot === 'lobby') for (const p of this.people.values()) { if (p.state === 'sit') p.set('idle'); }
  }

  // ------------------------------------------------------------ walking around yourself
  setKey(code, down) { if (down) this.keys.add(code); else this.keys.delete(code); }
  canWalk() { return this.shot === 'lobby' || this.shot === 'title'; }
  walkSelf(dt) {
    const me = this.people.get(this.myId);
    if (!me) return false;
    const K = this.keys;
    let x = (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0) - (K.has('KeyA') || K.has('ArrowLeft') ? 1 : 0);
    let z = (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0) - (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0);
    const moving = this.canWalk() && (x || z);
    me.moving = !!moving;
    if (!moving) return false;
    const l = Math.hypot(x, z); x /= l; z /= l;
    me.path = []; me.faceYaw = null; me.onArrive = null;
    if (me.state === 'sit') me.set('idle');
    const sp = K.has('ShiftLeft') || K.has('ShiftRight') ? 4.2 : 2.3;
    me.speed = sp;
    me.pos.x = clamp(me.pos.x + x * sp * dt, -11, 11);
    me.pos.z = clamp(me.pos.z + z * sp * dt, TV_Z + 1.2, 9);
    // don't walk through the podium
    const px = MIC.x, pz = MIC.z - 0.55;
    if (Math.abs(me.pos.x - px) < 0.7 && Math.abs(me.pos.z - pz) < 0.5) me.pos.z = me.pos.z > pz ? pz + 0.5 : pz - 0.5;
    me.yaw = angLerp(me.yaw, Math.atan2(x, z), Math.min(1, dt * 12));
    return true;
  }
  setRemote(id, x, z, yaw, moving) {
    const p = this.people.get(id); if (!p || id === this.myId) return;
    p.path = [new THREE.Vector3(x, 0, z)]; p.faceYaw = yaw; p.onArrive = null; p.speed = moving ? 3 : 2.3;
    if (p.state === 'sit') p.set('idle');
  }
  myPos() { const me = this.people.get(this.myId); return me ? { x: +me.pos.x.toFixed(2), z: +me.pos.z.toFixed(2), yaw: +me.yaw.toFixed(2), moving: me.moving } : null; }

  // ------------------------------------------------------------ camera
  updateCamera(dt) {
    const me = this.people.get(this.myId), sp = this.people.get(this.speakerId);
    let pos, look;
    const t = this.t;
    if (this.shot === 'title') {
      const f = me || { pos: new THREE.Vector3(MIC.x, 0, MIC.z) };
      const a = Math.sin(t * 0.07) * 0.5 + 0.35;
      pos = new THREE.Vector3(f.pos.x + Math.sin(a) * 6.2, 2.6, f.pos.z + Math.cos(a) * 6.2);
      look = new THREE.Vector3(f.pos.x * 0.6, 2.1, (f.pos.z + TV_Z) / 2);
    } else if (this.shot === 'lobby') {
      const f = me ? me.pos : new THREE.Vector3(0, 0, 2);
      pos = new THREE.Vector3(f.x * 0.85, 4.6, f.z + 7.2);
      look = new THREE.Vector3(f.x * 0.9, 1.2, f.z - 2.5);
    } else if (this.shot === 'icon') {
      pos = new THREE.Vector3(1.25, 1.95, MIC.z + 2.3);
      look = new THREE.Vector3(-0.35, 2.15, TV_Z);
    } else if (this.shot === 'reaction' && sp) {
      // from the TV's point of view, looking back at the speller's face
      pos = new THREE.Vector3(sp.pos.x + 0.9, 1.75, sp.pos.z - 2.9);
      look = new THREE.Vector3(sp.pos.x, 1.45, sp.pos.z);
    } else if (this.shot === 'wide') {
      pos = new THREE.Vector3(Math.sin(t * 0.1) * 2, 5.5, 10.5);
      look = new THREE.Vector3(0, 1.6, -1.5);
    } else if (sp) {
      // over the speller's shoulder, TV big in frame
      const side = Math.sin(t * 0.05) > 0 ? 1 : -1;
      pos = new THREE.Vector3(sp.pos.x + side * 1.7, 2.3, sp.pos.z + 3.3);
      look = new THREE.Vector3(sp.pos.x * 0.3 - side * 0.5, 2.85, TV_Z);
    } else {
      pos = new THREE.Vector3(0, 3.3, 7.5);
      look = new THREE.Vector3(0, 2.3, TV_Z);
    }
    const k = 1 - Math.exp(-dt * (this.cut ? 60 : 2.2));
    this.cut = false;
    this.camPos.lerp(pos, k); this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    this.camera.position.y += Math.sin(t * 0.6) * 0.02;
    this.camera.lookAt(this.camLook);
  }

  // ------------------------------------------------------------ TV graphics
  setTV(state) { this.tvState = { ...state, t0: performance.now() }; }
  drawTV() {
    const g = this.tvCtx, W = 1280, H = 720, s = this.tvState, now = performance.now(), age = (now - (s.t0 || 0)) / 1000;
    const level = this.voiceLevel();
    // background
    const bg = g.createLinearGradient(0, 0, 0, H);
    const tint = s.kind === 'result' ? (s.ok ? ['#062015', '#020a06'] : ['#260808', '#0a0202']) : ['#0b1024', '#03040a'];
    bg.addColorStop(0, tint[0]); bg.addColorStop(1, tint[1]);
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // slow moving light sweep
    const sx = (now / 40) % (W * 2) - W / 2;
    const sweep = g.createLinearGradient(sx - 300, 0, sx + 300, 0);
    sweep.addColorStop(0, 'rgba(255,255,255,0)'); sweep.addColorStop(0.5, 'rgba(255,255,255,0.035)'); sweep.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sweep; g.fillRect(0, 0, W, H);
    const F = (w, px) => `${w} ${px}px -apple-system, "SF Pro Display", "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // channel bug
    g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,0.85)'; g.font = F(800, 30); g.fillText('SPELLDOWN', 44, 52);
    g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(248, 52, 8, 0, TAU); g.globalAlpha = 0.6 + 0.4 * Math.sin(now / 300); g.fill(); g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = F(700, 22); g.fillText('LIVE', 264, 53);
    if (s.level) { g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = F(700, 22); g.fillText(s.level, W - 44, 53); }
    g.textAlign = 'center';
    const big = (text, y, px, color = '#fff', weight = 900) => { g.font = F(weight, px); let p = px; while (g.measureText(text).width > W - 120 && p > 20) { p -= 4; g.font = F(weight, p); } g.fillStyle = color; g.fillText(text, W / 2, y); };
    const waveform = (y, amp) => {
      const n = 48, bw = 14, gap = 8, total = n * (bw + gap);
      for (let i = 0; i < n; i++) {
        const v = amp * (0.35 + 0.65 * Math.abs(Math.sin(i * 0.9 + now / 90) * Math.cos(i * 0.37 - now / 150)));
        const h = 8 + v * 190;
        g.fillStyle = `rgba(255,255,255,${0.35 + v * 0.6})`;
        g.fillRect(W / 2 - total / 2 + i * (bw + gap), y - h / 2, bw, h);
      }
    };
    if (s.kind === 'title') {
      big('SPELLDOWN', 330, 150);
      g.fillStyle = '#ff3b30'; g.fillRect(W / 2 - 160, 410, 320, 6);
      big('HEAR IT.  SPELL IT.  FAST.', 470, 34, 'rgba(255,255,255,0.7)', 700);
    } else if (s.kind === 'lobby') {
      big(s.title || 'WAITING FOR PLAYERS', 300, 70);
      big(s.sub || '', 400, 36, 'rgba(255,255,255,0.65)', 700);
      if (s.code) { big('CODE  ' + s.code, 520, 64, '#ff3b30'); }
    } else if (s.kind === 'countdown') {
      big(String(s.n), 360, 320, s.n === 'GO' ? '#ff3b30' : '#fff');
    } else if (s.kind === 'listen' || s.kind === 'spell') {
      big(s.name || '', 150, 46, 'rgba(255,255,255,0.75)', 800);
      waveform(345, level > 0.02 ? Math.min(1, level * 3.2) : 0.04);
      if (s.kind === 'spell' && s.timeFrac != null) {
        const secs = Math.ceil(s.secs || 0), low = secs <= 5;
        g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 12; g.beginPath(); g.arc(W / 2, 585, 62, 0, TAU); g.stroke();
        g.strokeStyle = low ? '#ff3b30' : '#ffffff'; g.beginPath(); g.arc(W / 2, 585, 62, -Math.PI / 2, -Math.PI / 2 + TAU * s.timeFrac); g.stroke();
        big(String(secs), 587, 56, low ? '#ff3b30' : '#fff');
      } else if (s.kind === 'spell') big('NO TIME LIMIT', 560, 30, 'rgba(255,255,255,0.5)', 700);
      if (s.hint) { g.font = F(600, 30); g.fillStyle = 'rgba(255,255,255,0.85)'; wrap(g, s.hint, W / 2, 470, W - 200, 38); }
      else big(s.kind === 'listen' ? 'LISTEN' : (s.mine ? 'SPELL IT' : 'SPELLING…'), 470, 40, 'rgba(255,255,255,0.55)', 800);
    } else if (s.kind === 'result') {
      const pop = Math.min(1, age * 5);
      big(s.ok ? 'CORRECT' : (s.timeup ? "TIME'S UP" : 'INCORRECT'), 240, 120 * (0.7 + 0.3 * pop), s.ok ? '#34d399' : '#ff3b30');
      if (s.ok) { big(`${Number(s.wpm).toLocaleString('en-US')} WPM`, 410, 110); big(s.acc != null ? `${s.acc}% ACCURACY` : '', 500, 34, 'rgba(255,255,255,0.75)', 800); big(s.word.toUpperCase(), 585, 40, 'rgba(255,255,255,0.6)', 700); }
      else { big('THE CORRECT SPELLING', 390, 30, 'rgba(255,255,255,0.55)', 700); big(s.word.toUpperCase(), 480, 84); if (s.typed) big('YOU TYPED  ' + s.typed.toUpperCase(), 590, 32, 'rgba(255,120,120,0.8)', 700); }
    } else if (s.kind === 'over') {
      big(s.title || 'GAME OVER', 300, 110);
      big(s.sub || '', 420, 40, 'rgba(255,255,255,0.7)', 700);
    }
    // scanlines
    g.fillStyle = 'rgba(0,0,0,0.12)'; for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
    this.tvTex.needsUpdate = true;
    this.tvLight.intensity = 4 + level * 18 + (s.kind === 'result' ? 4 : 0);
    this.tvLight.color.set(s.kind === 'result' ? (s.ok ? '#5dffb0' : '#ff5a5a') : '#8fb6ff');
  }

  frame() {
    const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now; this.t += dt;
    this.moved = this.walkSelf(dt);
    for (const p of this.people.values()) p.update(dt);
    this.kbGlow.material.opacity = Math.max(0.1, this.kbGlow.material.opacity - dt * 2);
    this.spotRing.material.opacity = 0.35 + Math.sin(this.t * 3) * 0.15;
    this.ring.material.color.setHSL(0.0, 1, 0.5 + Math.sin(this.t * 1.5) * 0.08);
    for (let i = 0; i < this.leds.length; i++) this.leds[i].material.color.setHSL(i % 2 ? 0.0 : 0.66, 1, 0.3 + 0.25 * Math.max(0, Math.sin(this.t * 2 + i * 0.6)));
    for (const [id, p] of this.people) p.tag.visible = (id !== this.myId || this.shot === 'lobby') && !(id === this.speakerId && this.shot !== 'lobby' && this.shot !== 'wide');
    this.drawTV();
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }
}

function wrap(g, text, x, y, maxW, lh) {
  const words = text.split(' '); let line = '', lines = [];
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  lines.push(line); lines = lines.slice(0, 3);
  lines.forEach((l, i) => g.fillText(l, x, y + (i - (lines.length - 1) / 2) * lh));
}
