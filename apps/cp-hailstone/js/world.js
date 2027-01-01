// The school sports hall (32 × 20 × 9 m) with the acrylic pen and overhead gantry (ported from World.swift).
import * as THREE from 'three';
import * as T from './textures.js';

export const W = {
  halfX: 16, halfZ: 10, ceiling: 9,
  penX: 5, penZ: 3.5, penH: 3.0,
  nozzleY: 3.3,
};

const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

export function pbr(c, rough, metal = 0) {
  return new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal });
}

function tex(cv, repeat, color = false) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function tiled(maps, repeat) {
  return new THREE.MeshStandardMaterial({
    map: tex(maps.diffuse, repeat, true), roughnessMap: tex(maps.rough, repeat), normalMap: tex(maps.normal, repeat),
    roughness: 1, metalness: 0,
  });
}

export class World {
  constructor(renderer, lowSpec) {
    this.root = new THREE.Group();
    this.low = lowSpec;
    this.renderer = renderer;
    this.buildEnvironment();
    this.buildFloor();
    this.buildWalls();
    this.buildCeiling();
    this.buildBleachers();
    this.buildHoops();
    this.buildScoreboard();
    this.buildPen();
    this.buildGantry();
    this.buildLights();
    this.buildDust();
  }

  box(w, h, l, m, p, parent = this.root) {
    const n = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m);
    n.position.set(p[0], p[1], p[2]);
    parent.add(n);
    return n;
  }

  buildEnvironment() {
    const e = T.environment(512);
    const dt = new THREE.DataTexture(e.data, e.w, e.h, THREE.RGBAFormat, THREE.FloatType);
    dt.mapping = THREE.EquirectangularReflectionMapping;
    dt.colorSpace = THREE.LinearSRGBColorSpace;
    dt.needsUpdate = true;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.env = pm.fromEquirectangular(dt).texture;
    pm.dispose(); dt.dispose();
  }

  buildFloor() {
    this.mapleMaps = T.maple(this.low ? 512 : 1024, 4);
    const m = tiled(this.mapleMaps, [W.halfX * 2 / 4, W.halfZ * 2 / 4]);
    m.envMapIntensity = 1.0;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W.halfX * 2, W.halfZ * 2), m);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'floor';
    this.root.add(floor);
    this.floor = floor;

    const paint = pbr(srgb(0.08, 0.08, 0.09), 0.35);
    const red = pbr(srgb(0.55, 0.07, 0.06), 0.35);
    for (const mm of [paint, red]) { mm.polygonOffset = true; mm.polygonOffsetFactor = -2; mm.polygonOffsetUnits = -2; }
    const strip = (x0, z0, x1, z1, w = 0.05, mat = paint) => {
      const lx = Math.max(Math.abs(x1 - x0), w), lz = Math.max(Math.abs(z1 - z0), w);
      const n = new THREE.Mesh(new THREE.PlaneGeometry(lx, lz), mat);
      n.rotation.x = -Math.PI / 2;
      n.position.set((x0 + x1) / 2, 0.003, (z0 + z1) / 2);
      n.receiveShadow = true;
      this.root.add(n);
    };
    const ring = (cx, r, a0, a1, w = 0.05, mat = paint) => {
      const g = new THREE.RingGeometry(r - w / 2, r + w / 2, 96, 1, a0 * Math.PI / 180, (a1 - a0) * Math.PI / 180);
      const n = new THREE.Mesh(g, mat);
      n.rotation.x = -Math.PI / 2;
      n.position.set(cx, 0.0032, 0);
      n.receiveShadow = true;
      this.root.add(n);
    };
    const hx = 14, hz = 7.5;
    strip(-hx, -hz, hx, -hz); strip(-hx, hz, hx, hz);
    strip(-hx, -hz, -hx, hz); strip(hx, -hz, hx, hz);
    strip(0, -hz, 0, hz);
    ring(0, 1.8, 0, 360);
    for (const s of [-1, 1]) {
      const kx = hx - 2.9;
      const key = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 4.9), red);
      key.rotation.x = -Math.PI / 2;
      key.position.set(s * kx, 0.0025, 0);
      key.receiveShadow = true;
      this.root.add(key);
      strip(s * (hx - 5.8), -2.45, s * (hx - 5.8), 2.45);
      strip(s * hx, -2.45, s * (hx - 5.8), -2.45); strip(s * hx, 2.45, s * (hx - 5.8), 2.45);
      ring(s * (hx - 5.8), 1.8, s > 0 ? 90 : -90, s > 0 ? 270 : 90);
      ring(s * (hx - 1.575), 6.75, s > 0 ? 113 : -67, s > 0 ? 247 : 67);
      strip(s * hx, -6.6, s * (hx - 1.575 - 2.6), -6.6); strip(s * hx, 6.6, s * (hx - 1.575 - 2.6), 6.6);
    }
  }

  buildWalls() {
    const cream = T.blocks([0.84, 0.81, 0.72], this.low ? 256 : 512);
    const blue = T.blocks([0.13, 0.22, 0.42], this.low ? 256 : 512);
    const H = W.ceiling, lower = 2.4, t = 0.3;
    const cove = pbr(srgb(0.05, 0.05, 0.06), 0.6);
    [W.halfX * 2, W.halfX * 2, W.halfZ * 2, W.halfZ * 2].forEach((len, i) => {
      const alongX = i < 2, sign = i % 2 === 0 ? -1 : 1;
      const up = tiled(cream, [len / 1.6, (H - lower) / 1.6]);
      const lo = tiled(blue, [len / 1.6, lower / 1.6]);
      const off = (alongX ? W.halfZ : W.halfX) + t / 2;
      const pos = (y) => alongX ? [0, y, sign * off] : [sign * off, y, 0];
      const a = this.box(alongX ? len + 2 * t : t, H - lower, alongX ? t : len, up, pos(lower + (H - lower) / 2));
      const b = this.box(alongX ? len + 2 * t : t, lower, alongX ? t : len, lo, pos(lower / 2));
      a.receiveShadow = b.receiveShadow = true;
      const inset = alongX ? W.halfZ - 0.006 : W.halfX - 0.006;
      this.box(alongX ? len : 0.012, 0.1, alongX ? 0.012 : len, cove, alongX ? [0, 0.05, sign * inset] : [sign * inset, 0.05, 0]);
    });
  }

  buildCeiling() {
    const deck = pbr(srgb(0.2, 0.21, 0.22), 0.5, 0.6);
    this.box(W.halfX * 2, 0.2, W.halfZ * 2, deck, [0, W.ceiling + 0.1, 0]);
    const steel = pbr(srgb(0.24, 0.25, 0.27), 0.45, 0.8);
    for (let x = -14; x <= 14.01; x += 4) this.box(0.25, 0.9, W.halfZ * 2, steel, [x, W.ceiling - 0.45, 0]);
    const housing = pbr(srgb(0.6, 0.62, 0.64), 0.25, 1);
    const lens = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.8, 5.4) });
    const bell = new THREE.CylinderGeometry(0.12, 0.42, 0.45, 24, 1, true);
    const disc = new THREE.CylinderGeometry(0.38, 0.38, 0.01, 24);
    const cord = new THREE.CylinderGeometry(0.01, 0.01, 0.75, 6);
    for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) {
      const p = new THREE.Vector3((i - 2) * 6, W.ceiling - 1.2, (k - 1) * 6);
      const bn = new THREE.Mesh(bell, housing); bn.position.copy(p); housing.side = THREE.DoubleSide; this.root.add(bn);
      const dn = new THREE.Mesh(disc, lens); dn.position.copy(p).y -= 0.23; this.root.add(dn);
      const cn = new THREE.Mesh(cord, steel); cn.position.copy(p).y += 0.6; this.root.add(cn);
    }
  }

  buildBleachers() {
    const seat = tiled(this.mapleMaps, [5, 0.2]);
    seat.color = srgb(0.85, 0.72, 0.6);
    const riser = pbr(srgb(0.1, 0.11, 0.13), 0.5, 0.3);
    const len = 22;
    for (let s = 0; s < 6; s++) {
      const depth = 0.75;
      const z = -W.halfZ + 0.2 + (5 - s) * depth + depth / 2;
      const top = 0.42 * (s + 1);
      const r = this.box(len, top, depth, riser, [0, top / 2, z]);
      r.receiveShadow = true;
      const st = this.box(len, 0.05, depth * 0.96, seat, [0, top + 0.025, z]);
      st.receiveShadow = true;
    }
    const rail = pbr(srgb(0.7, 0.72, 0.74), 0.2, 1);
    for (const sx of [-1, 1]) {
      const n = this.box(0.05, 1.0, 4.6, rail, [sx * len / 2, 2.9, -W.halfZ + 2.5]);
      n.rotation.x = -0.5;
    }
  }

  buildHoops() {
    const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.02, side: THREE.DoubleSide, depthWrite: false });
    const white = pbr(0xffffff, 0.4);
    const orange = pbr(srgb(0.9, 0.3, 0.05), 0.35, 0.4);
    const steel = pbr(srgb(0.35, 0.36, 0.38), 0.4, 0.8);
    const pad = pbr(srgb(0.1, 0.16, 0.36), 0.7);
    for (const s of [-1, 1]) {
      const bx = s * (W.halfX - 1.2);
      this.box(0.02, 1.05, 1.8, glass, [bx, 3.45, 0]);
      for (const dy of [0.52, -0.52]) this.box(0.03, 0.05, 1.8, white, [bx, 3.45 + dy, 0]);
      for (const dz of [-0.88, 0.88]) this.box(0.03, 1.05, 0.05, white, [bx, 3.45, dz]);
      this.box(0.03, 0.45, 0.04, white, [bx, 3.3, -0.3]); this.box(0.03, 0.45, 0.04, white, [bx, 3.3, 0.3]);
      this.box(0.03, 0.04, 0.6, white, [bx, 3.52, 0]); this.box(0.03, 0.04, 0.6, white, [bx, 3.09, 0]);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.01, 8, 32), orange);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(bx - s * 0.38, 3.05, 0);
      this.root.add(rim);
      this.box(1.1, 0.12, 0.12, steel, [s * (W.halfX - 0.6), 3.45, 0]);
      this.box(0.1, 0.1, 0.1, steel, [bx - s * 0.1, 3.05, 0]);
      this.box(0.06, 1.8, 6, pad, [s * (W.halfX - 0.03), 1.1, 0]);
    }
  }

  buildScoreboard() {
    const frame = pbr(srgb(0.08, 0.08, 0.09), 0.4, 0.5);
    this.box(4.3, 2.3, 0.3, frame, [0, 6.3, -W.halfZ + 0.15]);
    this.scoreCanvas = document.createElement('canvas');
    this.scoreCanvas.width = 1024; this.scoreCanvas.height = 512;
    T.drawScoreboard(this.scoreCanvas, null, 0, 0, null, 0);
    this.scoreTex = new THREE.CanvasTexture(this.scoreCanvas);
    this.scoreTex.colorSpace = THREE.SRGBColorSpace;
    this.scoreTex.anisotropy = 4;
    const m = new THREE.MeshBasicMaterial({ map: this.scoreTex, color: new THREE.Color(1.6, 1.6, 1.6) });
    const n = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), m);
    n.position.set(0, 6.3, -W.halfZ + 0.31);
    this.root.add(n);
  }

  setScoreboard(seed, step, total, now, peak) {
    T.drawScoreboard(this.scoreCanvas, seed, step, total, now, peak);
    this.scoreTex.needsUpdate = true;
  }

  buildPen() {
    const smudge = new THREE.CanvasTexture(T.smudgesCanvas());
    const acrylic = new THREE.MeshStandardMaterial({
      color: srgb(0.75, 0.82, 0.86), roughness: 0.04, metalness: 0.0, transparent: true, opacity: 1,
      alphaMap: smudge, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2.2,
    });
    const alu = pbr(srgb(0.78, 0.79, 0.8), 0.28, 1);
    const rubber = pbr(srgb(0.03, 0.03, 0.035), 0.8);
    const X = W.penX, Z = W.penZ, H = W.penH, th = 0.02;
    for (const [alongX, sign] of [[true, -1], [true, 1], [false, -1], [false, 1]]) {
      const len = alongX ? X * 2 : Z * 2;
      const pos = alongX ? [0, H / 2, sign * (Z + th / 2)] : [sign * (X + th / 2), H / 2, 0];
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(len, H), acrylic);
      panel.position.set(pos[0], pos[1], pos[2]);
      if (!alongX) panel.rotation.y = Math.PI / 2;
      panel.renderOrder = 10;
      this.root.add(panel);
      const rail = this.box(alongX ? len + 0.08 : 0.05, 0.05, alongX ? 0.05 : len + 0.08, alu, [pos[0], H + 0.025, pos[2]]);
      rail.castShadow = true;
      this.box(alongX ? len : 0.06, 0.04, alongX ? 0.06 : len, rubber, [pos[0], 0.02, pos[2]]);
    }
    const posts = [];
    for (let x = -X; x <= X + 0.01; x += 2.5) { posts.push([x, -Z]); posts.push([x, Z]); }
    for (let z = -Z + 3.5; z < Z - 0.01; z += 3.5) { posts.push([-X, z]); posts.push([X, z]); }
    for (const p of posts) {
      const px = p[0] + (p[0] < 0 ? -0.02 : 0.02) * (Math.abs(p[0]) === X ? 1 : 0);
      const pz = p[1] + (p[1] < 0 ? -0.02 : 0.02) * (Math.abs(p[1]) === Z ? 1 : 0);
      const post = this.box(0.06, H + 0.06, 0.06, alu, [px, (H + 0.06) / 2, pz]);
      post.castShadow = true;
      this.box(0.3, 0.02, 0.3, alu, [p[0], 0.01, p[1]]);
    }
  }

  buildGantry() {
    const yellow = pbr(srgb(0.95, 0.72, 0.08), 0.4, 0.2);
    const steel = pbr(srgb(0.3, 0.31, 0.33), 0.35, 0.9);
    const chrome = pbr(srgb(0.92, 0.92, 0.94), 0.08, 1);
    const railY = 4.5;
    for (const s of [-1, 1]) {
      this.box(12.6, 0.28, 0.16, steel, [0, railY, s * (W.penZ + 0.7)]);
      for (const x of [-5.5, 0, 5.5]) {
        const h = W.ceiling - 0.9 - railY;
        const n = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, h, 6), steel);
        n.position.set(x, (railY + W.ceiling - 0.9) / 2, s * (W.penZ + 0.7));
        this.root.add(n);
      }
    }
    this.bridge = new THREE.Group();
    this.root.add(this.bridge);
    this.bridge.position.set(0, railY - 0.26, 0);
    const beam = this.box(0.3, 0.24, W.penZ * 2 + 1.7, yellow, [0, 0, 0], this.bridge);
    beam.castShadow = true;
    for (const s of [-1, 1]) this.box(0.5, 0.2, 0.3, steel, [0, 0.16, s * (W.penZ + 0.7)], this.bridge);
    this.carriage = new THREE.Group();
    this.bridge.add(this.carriage);
    this.carriage.position.set(0, -0.24, 0);
    const body = this.box(0.55, 0.26, 0.55, yellow, [0, 0, 0], this.carriage);
    body.castShadow = true;
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 16), steel);
    motor.rotation.z = Math.PI / 2; motor.position.set(0.35, 0.02, 0);
    this.carriage.add(motor);
    const top = railY - 0.26 - 0.24 - 0.13;
    const tubeLen = top - W.nozzleY;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, tubeLen, 28, 1, true), chrome);
    chrome.side = THREE.DoubleSide;
    tube.position.set(0, -0.13 - tubeLen / 2, 0);
    tube.castShadow = true;
    this.carriage.add(tube);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 8, 28), chrome);
    lip.rotation.x = Math.PI / 2;
    lip.position.set(0, -0.13 - tubeLen, 0);
    this.carriage.add(lip);
    this.beacon = new THREE.MeshStandardMaterial({ color: srgb(1, 0.5, 0.05), roughness: 0.3, emissive: srgb(1, 0.45, 0.02), emissiveIntensity: 0 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), this.beacon);
    lamp.position.set(0, 0.16, 0.18);
    this.carriage.add(lamp);
  }

  setGantry(x, z) { this.bridge.position.x = x; this.carriage.position.z = z; }

  buildLights() {
    const k = new THREE.DirectionalLight(srgb(1, 0.96, 0.9), 2.2);
    k.position.set(2, 16, 4);
    k.target.position.set(0, 0, 0);
    k.castShadow = true;
    k.shadow.mapSize.set(this.low ? 1024 : 2048, this.low ? 1024 : 2048);
    const sc = k.shadow.camera;
    sc.left = -7.5; sc.right = 7.5; sc.top = 6; sc.bottom = -6; sc.near = 6; sc.far = 24;
    k.shadow.bias = -0.0006;
    k.shadow.normalBias = 0.02;
    k.shadow.radius = 4;
    this.root.add(k); this.root.add(k.target);
    this.keyLight = k;
    // overhead lamps over the pen (no shadows: the key light carries them)
    for (const [i, x] of [-6, 0, 6].entries()) {
      const l = new THREE.SpotLight(srgb(1, 0.95, 0.86), 40, 14, Math.PI / 3, 0.6, 1.4);
      l.position.set(x, W.ceiling - 1.45, i === 1 ? 0.4 : -0.4);
      l.target.position.set(x * 0.5, 0, 0);
      this.root.add(l); this.root.add(l.target);
    }
    this.root.add(new THREE.AmbientLight(srgb(1, 0.93, 0.85), 0.25));
  }

  buildDust() {
    const N = this.low ? 140 : 260;
    const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 12; pos[i * 3 + 1] = 0.5 + Math.random() * 5; pos[i * 3 + 2] = (Math.random() - 0.5) * 9;
      vel[i * 3] = (Math.random() - 0.5) * 0.06; vel[i * 3 + 1] = (Math.random() - 0.5) * 0.04; vel[i * 3 + 2] = (Math.random() - 0.5) * 0.06;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({
      size: 0.018, map: new THREE.CanvasTexture(T.softDotCanvas(32)), color: srgb(1, 0.95, 0.85), transparent: true, opacity: 0.45,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    });
    this.dust = new THREE.Points(g, m);
    this.dustVel = vel;
    this.root.add(this.dust);
  }

  updateDust(dt) {
    const p = this.dust.geometry.attributes.position.array, v = this.dustVel;
    for (let i = 0; i < p.length; i += 3) {
      p[i] += v[i] * dt; p[i + 1] += (v[i + 1] - 0.004) * dt; p[i + 2] += v[i + 2] * dt;
      if (p[i + 1] < 0.3 || Math.abs(p[i]) > 6 || Math.abs(p[i + 2]) > 4.5) {
        p[i] = (Math.random() - 0.5) * 12; p[i + 1] = 5.5; p[i + 2] = (Math.random() - 0.5) * 9;
      }
    }
    this.dust.geometry.attributes.position.needsUpdate = true;
  }
}
