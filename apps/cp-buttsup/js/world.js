// A primary-school playground on a sunny afternoon (World.swift): the brick handball wall, asphalt with
// painted lines, the school behind, a chain-link fence, trees, a hoop and a pile of schoolbags.
import * as THREE from '../three/three.module.js';
import { W, RNG } from './util.js';
import { Tex } from './textures.js';

export function srgb(r, g, b) { return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace); }
/** NSColor.blended(withFraction: f, of: .black): mixes toward black in sRGB space. */
export function darker(c, f) {
  const s = c.clone().convertLinearToSRGB();
  return srgb(s.r * (1 - f), s.g * (1 - f), s.b * (1 - f));
}
export function pbr(c, rough, metal = 0, extra = {}) {
  return new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, ...extra });
}

function tiled(maps, sx, sy) {
  const rep = (t) => { const c = t.clone(); c.repeat.set(sx, sy); c.needsUpdate = true; return c; };
  return new THREE.MeshStandardMaterial({
    map: rep(maps.diffuse), roughnessMap: rep(maps.rough), normalMap: rep(maps.normal), roughness: 1, metalness: 0,
  });
}

export class World {
  constructor() {
    this.root = new THREE.Group();
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.brickMaps = Tex.brick(1024);
    this.smallBrick = Tex.brick(256);
    this.buildGround();
    this.buildWall();
    this.buildSchool();
    this.buildFence();
    this.buildTrees();
    this.buildProps();
    this.buildLights();
  }

  box(w, h, l, m, p, parent = null, { cast = true, receive = true } = {}) {
    const n = new THREE.Mesh(this.boxGeo, m);
    n.scale.set(w, h, l);
    n.position.set(p[0], p[1], p[2]);
    n.castShadow = cast; n.receiveShadow = receive;
    (parent || this.root).add(n);
    return n;
  }
  cyl(r, h, m, p) {
    const n = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), m);
    n.position.set(p[0], p[1], p[2]);
    n.castShadow = true; n.receiveShadow = true;
    this.root.add(n);
    return n;
  }
  /** A flat painted strip lying on the asphalt. */
  paint(x0, z0, x1, z1, width, color) {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    const m = this._paintMats || (this._paintMats = new Map());
    const key = color.getHexString();
    if (!m.has(key)) m.set(key, pbr(color, 0.75, 0, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const n = new THREE.Mesh(new THREE.PlaneGeometry(len, width), m.get(key));
    n.rotation.x = -Math.PI / 2;
    n.receiveShadow = true;
    const holder = new THREE.Group();
    holder.position.set((x0 + x1) / 2, 0.004, (z0 + z1) / 2);
    holder.rotation.y = -Math.atan2(dz, dx);
    holder.add(n);
    this.root.add(holder);
  }

  buildGround() {
    const asphalt = tiled(Tex.asphalt(1024), 32 / 4, 36 / 4);
    const n = new THREE.Mesh(new THREE.PlaneGeometry(32, 36), asphalt);
    n.rotation.x = -Math.PI / 2; n.position.set(0, 0, 6); n.receiveShadow = true;
    this.root.add(n);
    const grass = tiled(Tex.grass(512), 160 / 3, 160 / 3);
    const gn = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), grass);
    gn.rotation.x = -Math.PI / 2; gn.position.set(0, -0.02, 10); gn.receiveShadow = true;
    this.root.add(gn);
    const kerb = pbr(srgb(0.62, 0.62, 0.62), 0.9);
    this.box(32.3, 0.08, 0.15, kerb, [0, 0.02, 24]);
    this.box(0.15, 0.08, 36, kerb, [-16.07, 0.02, 6]);
    this.box(0.15, 0.08, 36, kerb, [16.07, 0.02, 6]);

    const white = srgb(0.93, 0.93, 0.9), yellow = srgb(0.95, 0.78, 0.15);
    this.paint(-W.wallHalf, W.serveZ, W.wallHalf, W.serveZ, 0.1, white);
    this.paint(-W.wallHalf, 0.02, -W.wallHalf, W.backZ, 0.08, yellow);
    this.paint(W.wallHalf, 0.02, W.wallHalf, W.backZ, 0.08, yellow);
    this.paint(-W.wallHalf, W.backZ, W.wallHalf, W.backZ, 0.08, yellow);
    // hopscotch
    const hx = 10.5;
    let z = 4;
    for (const pair of [false, false, true, false, true, false, false]) {
      const w = pair ? 1.2 : 0.6, x0 = hx - w / 2, x1 = hx + w / 2;
      this.paint(x0, z, x1, z, 0.06, white);
      this.paint(x0, z + 0.6, x1, z + 0.6, 0.06, white);
      this.paint(x0, z, x0, z + 0.6, 0.06, white);
      this.paint(x1, z, x1, z + 0.6, 0.06, white);
      if (pair) this.paint(hx, z, hx, z + 0.6, 0.06, white);
      z += 0.6;
    }
    // four-square
    const fx = -11, fz = 9, s = 2.4, blue = srgb(0.2, 0.45, 0.85);
    this.paint(fx - s, fz - s, fx + s, fz - s, 0.08, blue);
    this.paint(fx - s, fz + s, fx + s, fz + s, 0.08, blue);
    this.paint(fx - s, fz - s, fx - s, fz + s, 0.08, blue);
    this.paint(fx + s, fz - s, fx + s, fz + s, 0.08, blue);
    this.paint(fx, fz - s, fx, fz + s, 0.08, blue);
    this.paint(fx - s, fz, fx + s, fz, 0.08, blue);
  }

  buildWall() {
    const Wd = W.wallHalf * 2, H = W.wallH, T = Tex.brickTile;
    const brick = tiled(this.brickMaps, Wd / T, H / T);
    const side = tiled(this.smallBrick, 0.4 / T, H / T);
    const cap = tiled(this.smallBrick, Wd / T, 0.4 / T);
    // three's box face order: +x, -x, +y, -y, +z, -z
    const g = new THREE.BoxGeometry(Wd, H, 0.4);
    const n = new THREE.Mesh(g, [side, side, cap, cap, brick, brick]);
    n.position.set(0, H / 2, -0.2);
    n.castShadow = true; n.receiveShadow = true;
    this.root.add(n);
    const concrete = pbr(srgb(0.7, 0.7, 0.7), 0.85);
    this.box(Wd + 0.12, 0.08, 0.52, concrete, [0, H + 0.04, -0.2]);
    const whitePaint = pbr(srgb(0.95, 0.95, 0.92), 0.6);
    this.box(Wd, 0.06, 0.006, whitePaint, [0, W.lineY, 0.003], null, { cast: false });
    const faded = pbr(srgb(0.95, 0.95, 0.9), 0.7, 0, { transparent: true, opacity: 0.55, depthWrite: false });
    for (const [w, h, y] of [[1.6, 0.05, 2.6], [1.6, 0.05, 1.4]]) this.box(w, h, 0.004, faded, [0, y, 0.003], null, { cast: false });
    for (const x of [-0.8, 0.8]) this.box(0.05, 1.25, 0.004, faded, [x, 2.0, 0.003], null, { cast: false });
    const pier = tiled(this.smallBrick, 0.6 / T, (H + 0.3) / T);
    for (const x of [-W.wallHalf - 0.3, W.wallHalf + 0.3]) this.box(0.6, H + 0.3, 0.6, pier, [x, (H + 0.3) / 2, -0.2]);
  }

  buildSchool() {
    const bw = 38, bh = 8, bz = -14, T = Tex.brickTile;
    const tan = tiled(Tex.brick(1024, [0.62, 0.42, 0.28]), bw / T, bh / T);
    this.box(bw, bh, 10, tan, [0, bh / 2, bz - 5], null, { cast: false });
    const roof = pbr(srgb(0.35, 0.33, 0.32), 0.7);
    this.box(bw + 0.6, 0.4, 10.6, roof, [0, bh + 0.2, bz - 5], null, { cast: false });
    const glass = pbr(srgb(0.12, 0.16, 0.2), 0.08, 0.4);
    const frame = pbr(srgb(0.92, 0.92, 0.92), 0.5);
    const o = { cast: false };
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 9; i++) {
        const x = -16 + i * 4, y = row === 0 ? 2.0 : 5.4;
        if (row === 0 && i === 4) continue;
        this.box(2.6, 1.7, 0.1, frame, [x, y, bz + 0.02], null, o);
        this.box(2.4, 1.5, 0.12, glass, [x, y, bz + 0.04], null, o);
        this.box(0.06, 1.5, 0.14, frame, [x, y, bz + 0.05], null, o);
      }
    }
    const door = pbr(srgb(0.1, 0.35, 0.6), 0.5);
    this.box(2.4, 2.5, 0.12, door, [0, 1.25, bz + 0.04], null, o);
    this.box(0.05, 2.5, 0.14, frame, [0, 1.25, bz + 0.05], null, o);
    this.box(3.4, 0.15, 1.2, pbr(srgb(0.8, 0.8, 0.8), 0.6), [0, 2.9, bz + 0.6], null, o);
    this.box(bw, 0.01, 2, pbr(srgb(0.24, 0.24, 0.24), 0.9), [0, 0, bz + 1], null, o);
  }

  buildFence() {
    const linkTex = Tex.chainLink(256);
    const post = pbr(srgb(0.6, 0.6, 0.6), 0.4, 0.8);
    const H = 2.4;
    const run = (ax, az, bx, bz) => {
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      const t = linkTex.clone(); t.repeat.set(len / 0.6, H / 0.6); t.needsUpdate = true;
      const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.45 });
      const n = new THREE.Mesh(new THREE.PlaneGeometry(len, H), m);
      n.position.set((ax + bx) / 2, H / 2, (az + bz) / 2);
      n.rotation.y = -Math.atan2(dz, dx);
      n.castShadow = true;
      this.root.add(n);
      const steps = Math.max(1, Math.floor(len / 3));
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        this.cyl(0.04, H + 0.05, post, [ax + dx * f, (H + 0.05) / 2, az + dz * f]).castShadow = false;
      }
      const rail = this.box(len, 0.045, 0.045, post, [(ax + bx) / 2, H, (az + bz) / 2], null, { cast: false });
      rail.rotation.y = -Math.atan2(dz, dx);
    };
    const X = W.fenceX, Z = W.fenceZ;
    run(-X, Z, X, Z);
    run(-X, -8, -X, Z);
    run(X, -8, X, Z);
  }

  buildTrees() {
    const bark = pbr(srgb(0.33, 0.24, 0.17), 0.95);
    const leaf = new THREE.MeshStandardMaterial({ map: Tex.leaves(512), roughness: 0.85 });
    const sphere = new THREE.SphereGeometry(1, 20, 14);
    const r = new RNG(42);
    const spots = [[-19, 26], [-9, 28], [4, 27], [15, 29], [21, 20], [-21, 8], [20, 4], [-22, -4], [22, -6], [26, 14], [-27, 18]];
    for (const [sx, sz] of spots) {
      const h = r.range(3.2, 4.6);
      this.cyl(0.18, h, bark, [sx, h / 2, sz]);
      for (let i = 0; i < 5; i++) {
        const rad = r.range(1.3, 2.1);
        const n = new THREE.Mesh(sphere, leaf);
        n.position.set(sx + r.range(-1.2, 1.2), h + r.range(0, 1.6), sz + r.range(-1.2, 1.2));
        n.scale.set(rad, rad * r.range(0.75, 0.95), rad);
        n.castShadow = true;
        this.root.add(n);
      }
    }
  }

  buildProps() {
    const wood = pbr(srgb(0.55, 0.36, 0.2), 0.7);
    const metal = pbr(srgb(0.15, 0.35, 0.2), 0.4, 0.6);
    const bx = -10, bz = 16;
    for (let i = 0; i < 3; i++) this.box(2.4, 0.04, 0.12, wood, [bx, 0.45, bz + i * 0.14 - 0.14]);
    for (let i = 0; i < 2; i++) this.box(2.4, 0.1, 0.03, wood, [bx, 0.7 + i * 0.14, bz + 0.26]);
    for (const x of [bx - 1.0, bx + 1.0]) { this.box(0.06, 0.45, 0.4, metal, [x, 0.22, bz]); this.box(0.06, 0.45, 0.04, metal, [x, 0.72, bz + 0.26]); }
    // basketball hoop
    const pole = pbr(srgb(0.2, 0.25, 0.5), 0.4, 0.7);
    this.cyl(0.07, 3.3, pole, [14.4, 1.65, 16]);
    this.box(0.05, 1.05, 1.8, pbr(srgb(0.95, 0.95, 0.95), 0.3), [13.9, 3.2, 16]);
    this.box(0.3, 0.06, 0.06, pole, [14.2, 3.2, 16]);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.012, 6, 24), pbr(srgb(0.95, 0.35, 0.1), 0.4, 0.5));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(13.6, 3.05, 16);
    this.root.add(rim);
    // schoolbags against the pier
    const r = new RNG(7);
    const bags = [srgb(0.8, 0.15, 0.2), srgb(0.15, 0.3, 0.7), srgb(0.95, 0.7, 0.1), srgb(0.2, 0.55, 0.3)];
    bags.forEach((c, i) => {
      const g = new THREE.Group();
      g.position.set(-7.1 - i * 0.42, 0.2, 0.35 + r.range(-0.05, 0.1));
      g.rotation.set(r.range(-0.3, 0.1), r.range(-0.4, 0.4), r.range(-0.15, 0.15));
      this.root.add(g);
      this.box(0.34, 0.42, 0.18, pbr(c, 0.8), [0, 0, 0], g);
      this.box(0.24, 0.16, 0.06, pbr(darker(c, 0.3), 0.8), [0, -0.06, 0.11], g);
    });
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 12), pbr(srgb(0.1, 0.7, 0.8), 0.3));
    bottle.position.set(-6.9, 0.11, 0.8); bottle.castShadow = true;
    this.root.add(bottle);
  }

  buildLights() {
    const sun = new THREE.DirectionalLight(srgb(1, 0.97, 0.92), 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const c = sun.shadow.camera;
    c.left = -19; c.right = 19; c.top = 19; c.bottom = -19; c.near = 1; c.far = 90;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 2;
    sun.target.position.set(0, 0, 6);
    sun.position.copy(Tex.sunDir).multiplyScalar(40).add(sun.target.position);
    this.root.add(sun, sun.target);
    this.sun = sun;
    const hemi = new THREE.HemisphereLight(srgb(0.6, 0.75, 1.0), srgb(0.35, 0.33, 0.3), 0.6);
    this.root.add(hemi);
  }
}
