// Street level, all real 3D geometry: fire escapes, shopfronts, cornices, stairwell doors,
// window-washer lifts, trees, lamps, crosswalks, people on the sidewalks and pigeons on the roofs.
import * as THREE from "three";
import { mergeGeometries } from "./vendor/BufferGeometryUtils.js";
import { RNG } from "./sim.js";

const SHOP_NAMES = ["DELI", "CAFÉ", "PHARMACY", "BOOKS", "HARDWARE", "PIZZA", "LAUNDROMAT", "FLOWERS", "BAKERY", "BARBER", "NOODLES", "TAILOR"];
const SIGN_COLS = ["#1a4d33", "#731414", "#141f4d", "#26262a", "#80521a", "#4d1a59"];

/// Collects boxes (with an optional vertex colour) per material and merges them into one mesh each.
class Builder {
  constructor() { this.lists = new Map(); }
  box(key, w, h, d, m, color = null) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    g.applyMatrix4(m);
    if (color) {
      const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    }
    this.add(key, g);
  }
  add(key, g) { if (!this.lists.has(key)) this.lists.set(key, []); this.lists.get(key).push(g); }
  build(parent, mats, shadow = true) {
    for (const [key, list] of this.lists) {
      if (!list.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(list), mats[key]);
      mesh.castShadow = shadow && !mats[key].transparent; mesh.receiveShadow = true;
      parent.add(mesh);
    }
  }
}
/// Local frame on a building face: x along the wall, +z out of it, y up from (x, y, z).
function frame(x, y, z, rotY) { return new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z); }
const at = (base, lx, ly, lz) => base.clone().multiply(new THREE.Matrix4().makeTranslation(lx, ly, lz));

function signAtlas() {
  const c = document.createElement("canvas"); c.width = 512; c.height = 96 * SHOP_NAMES.length;
  const g = c.getContext("2d");
  SHOP_NAMES.forEach((name, i) => {
    const y = i * 96;
    g.fillStyle = SIGN_COLS[i % SIGN_COLS.length]; g.fillRect(0, y, 512, 96);
    g.fillStyle = "#d9bf80"; g.fillRect(0, y, 512, 4); g.fillRect(0, y + 92, 512, 4);
    g.fillStyle = "#fff2d9"; g.font = "bold 62px 'Arial Narrow', 'Avenir Next Condensed', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(name, 256, y + 50);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function textTex(text, sub, bg, fg) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, 256, 128); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(4, 4, 248, 120);
  g.fillStyle = fg; g.textAlign = "center"; g.font = "bold 52px Arial, sans-serif"; g.fillText(text, 128, 64);
  g.font = "bold 24px Arial, sans-serif"; g.fillText(sub, 128, 104);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/// A plane whose UVs point at one row of the sign atlas.
function signPlane(w, h, row, rows) {
  const g = new THREE.PlaneGeometry(w, h).toNonIndexed();
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (rows - 1 - row + uv.getY(i)) / rows);
  return g;
}

export class Street {
  constructor(world, sim) {
    this.world = world; this.sim = sim;
    const root = (this.root = new THREE.Group());
    world.real.add(root);
    const mats = {
      iron: new THREE.MeshStandardMaterial({ color: 0x1f2022, roughness: 0.55, metalness: 0.6 }),
      frame: new THREE.MeshStandardMaterial({ color: 0x1e1e21, roughness: 0.45, metalness: 0.7 }),
      inside: new THREE.MeshStandardMaterial({ color: 0xbfa680, roughness: 0.9, emissive: 0xffe0b3, emissiveIntensity: 0.28 }),
      base: new THREE.MeshStandardMaterial({ color: 0x59544f, roughness: 0.8 }),
      stone: new THREE.MeshStandardMaterial({ color: 0xa39d92, roughness: 0.85 }),
      goods: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
      awning: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),
      glass: new THREE.MeshStandardMaterial({ color: 0xbfe0ff, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.16, depthWrite: false }),
      sign: new THREE.MeshStandardMaterial({ map: signAtlas(), roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.25 }),
      brass: new THREE.MeshStandardMaterial({ color: 0xc0b080, roughness: 0.3, metalness: 0.9 }),
      bark: new THREE.MeshStandardMaterial({ color: 0x4d3828, roughness: 0.9 }),
      leaf: new THREE.MeshStandardMaterial({ color: 0x3d6b2a, roughness: 0.85 }),
      pole: new THREE.MeshStandardMaterial({ color: 0x333538, roughness: 0.5, metalness: 0.6 }),
      lamp: new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffd9a0, emissiveIntensity: 0.8 }),
      paint: new THREE.MeshStandardMaterial({ color: 0xe8e8e0, roughness: 0.7 }),
      red: new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.5, metalness: 0.3 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.8 }),
      door: new THREE.MeshStandardMaterial({ color: 0x2e333d, roughness: 0.4, metalness: 0.6 }),
      stairSign: new THREE.MeshStandardMaterial({ map: textTex("STAIRS", "TO THE ROOF", "#14401f", "#99ffb3"), emissive: 0xffffff, emissiveIntensity: 0.3, emissiveMap: null }),
      yellow: new THREE.MeshStandardMaterial({ color: 0xf2b31a, roughness: 0.5, metalness: 0.2 }),
      steel: new THREE.MeshStandardMaterial({ color: 0xc0c2c6, roughness: 0.4, metalness: 0.8 }),
    };
    mats.stairSign.emissiveMap = mats.stairSign.map;
    mats.sign.emissiveMap = mats.sign.map;
    this.mats = mats;
    const B = new Builder();
    this.fireEscapes(B);
    this.buildings(B);
    this.stairDoors(B);
    this.furniture(B);
    B.build(root, mats);
    this.makeLifts();
    this.makePeople();
    this.makePigeons();
  }

  fireEscapes(B) {
    for (const p of this.sim.parts) {
      if (!p.fixed || p.kind !== 2) continue;
      const len = p.b.y - p.a.y, rot = Math.atan2(p.n.x, p.n.z);
      const base = frame(p.a.x, p.a.y, p.a.z, rot);
      const top = this.sim.boxes.some((b) => Math.abs(b.top - p.b.y) < 0.05 && b.dist(p.b) < 0.8);
      const total = len + (top ? 1.0 : 0);
      for (const x of [-0.25, 0.25]) B.box("iron", 0.06, total, 0.05, at(base, x, total / 2, 0));
      for (let y = 0.25; y < len; y += 0.3) B.box("iron", 0.5, 0.035, 0.035, at(base, 0, y, 0));
      if (!top) {
        // landing beside the ladder with a railing
        B.box("iron", 1.6, 0.06, 1.1, at(base, 1.1, len, 0.2));
        B.box("iron", 1.6, 0.04, 0.03, at(base, 1.1, len + 0.95, 0.75));
        B.box("iron", 0.03, 0.04, 1.1, at(base, 1.9, len + 0.95, 0.2));
        for (const [x, z] of [[0.3, 0.75], [1.9, 0.75], [1.9, -0.32]]) B.box("iron", 0.04, 0.95, 0.04, at(base, x, len + 0.475, z));
        for (let x = 0.4; x < 1.9; x += 0.15) B.box("iron", 0.015, 0.95, 0.015, at(base, x, len + 0.475, 0.75));
      }
    }
  }

  buildings(B) {
    const s = this.sim, L = s.level, r = new RNG(31337);
    const busy = s.parts.filter((p) => p.fixed).map((p) => p.a.x).concat(s.lifts.map((l) => l.x), s.stairs.map((t) => t.street.x));
    const awningCols = [0x8c1a1a, 0x1a5933, 0x1f3373, 0xbf8c1a, 0x4d4d52, 0x6b2a5c];
    const goodsCols = [0xd93333, 0x3380d9, 0xf2cc33, 0x4db359, 0xe6e6d9, 0x99592e, 0xe67333];
    s.boxes.forEach((b, bi) => {
      if (bi === L.towerIdx) return;
      // cornice and a belt course above the shops
      const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
      for (const [w, d, x, z] of [[b.w + 0.4, 0.2, cx, b.minZ - 0.1], [b.w + 0.4, 0.2, cx, b.maxZ + 0.1], [0.2, b.d, b.minX - 0.1, cz], [0.2, b.d, b.maxX + 0.1, cz]]) {
        B.box("stone", w, 0.5, d, frame(x, b.top - 0.6, z, 0));
        B.box("stone", w, 0.16, d, frame(x, b.top - 1.0, z, 0));
        if (b.top > 24) B.box("stone", w, 0.22, d * 0.7, frame(x, 4.6, z, 0));
      }
      // corner pilasters
      for (const [x, z] of [[b.minX, b.minZ], [b.maxX, b.minZ], [b.minX, b.maxZ], [b.maxX, b.maxZ]]) B.box("stone", 0.5, b.top - 1.2, 0.5, frame(x, (b.top - 1.2) / 2, z, 0));
      const bl = L.blocks.find((q) => b.minX >= q.x - 0.01 && b.maxX <= q.x + q.w + 0.01 && b.minZ >= q.z - 0.01 && b.maxZ <= q.z + q.d + 0.01);
      if (!bl) return;
      for (const [edge, nz] of [[b.minZ, -1], [b.maxZ, 1]]) {
        if (Math.abs(edge - (nz < 0 ? bl.z : bl.z + bl.d)) > 0.01) continue;
        const n = Math.max(1, Math.round(b.w / 8)), segW = b.w / n;
        for (let k = 0; k < n; k++) {
          const x = b.minX + segW * (k + 0.5);
          const base = frame(x, 0.18, edge, nz < 0 ? Math.PI : 0);
          this.shopfront(B, base, segW, r.i(SHOP_NAMES.length), r, goodsCols);
          if (!busy.some((bx) => Math.abs(bx - x) < segW / 2 + 1.2) && r.chance(0.7)) {
            const col = awningCols[r.i(awningCols.length)];
            const tilt = new THREE.Matrix4().makeRotationX(0.32);
            B.box("awning", segW - 0.8, 0.05, 1.3, at(base, 0, 3.95, 0.62).multiply(tilt), col);
            B.box("awning", segW - 0.8, 0.3, 0.03, at(base, 0, 3.6, 1.24), new THREE.Color(col).multiplyScalar(0.8));
          }
        }
      }
    });
  }

  shopfront(B, base, w, v, r, goodsCols) {
    const inner = w - 0.5;
    B.box("inside", inner, 3.0, 0.04, at(base, 0, 1.9, 0.03));
    for (const sy of [0.95, 1.6]) {
      B.box("frame", inner - 0.2, 0.04, 0.16, at(base, 0, sy, 0.12));
      let x = -inner / 2 + 0.2;
      while (x < inner / 2 - 0.3) {
        if (Math.abs(x) > 0.75) {
          const gw = r.r(0.08, 0.25), gh = r.r(0.12, 0.4);
          B.box("goods", gw, gh, 0.1, at(base, x + gw / 2, sy + 0.02 + gh / 2, 0.12), goodsCols[r.i(goodsCols.length)]);
          x += gw + r.r(0.03, 0.12);
        } else x += 0.2;
      }
    }
    B.box("base", inner, 0.5, 0.22, at(base, 0, 0.25, 0.11));
    B.box("glass", inner, 2.5, 0.02, at(base, 0, 1.75, 0.21));
    B.box("frame", inner, 0.08, 0.1, at(base, 0, 3.0, 0.21));
    B.box("frame", inner, 0.08, 0.1, at(base, 0, 0.52, 0.21));
    const mull = Math.max(2, Math.round(inner / 1.6));
    for (let k = 0; k <= mull; k++) { const x = -inner / 2 + inner * k / mull; if (Math.abs(x) >= 0.7) B.box("frame", 0.07, 2.5, 0.1, at(base, x, 1.75, 0.21)); }
    B.box("frame", 1.3, 2.75, 0.1, at(base, 0, 1.38, 0.2));
    B.box("glass", 1.1, 2.55, 0.02, at(base, 0, 1.33, 0.26));
    B.box("brass", 0.5, 0.04, 0.05, at(base, 0, 1.05, 0.28));
    B.box("stone", 0.25, 4.4, 0.32, at(base, -w / 2 + 0.125, 2.2, 0.16));
    B.box("stone", 0.25, 4.4, 0.32, at(base, w / 2 - 0.125, 2.2, 0.16));
    B.box("frame", inner, 0.75, 0.22, at(base, 0, 3.55, 0.12));
    const sp = signPlane(inner - 0.1, 0.7, v, SHOP_NAMES.length);
    sp.applyMatrix4(at(base, 0, 3.55, 0.235));
    B.add("sign", sp);
  }

  stairDoors(B) {
    for (const st of this.sim.stairs) {
      const base = frame(st.street.x, 0.18, st.street.z - st.streetN.z * 1.2, st.streetN.z < 0 ? Math.PI : 0);
      B.box("frame", 1.6, 2.6, 0.12, at(base, 0, 1.3, 0.3));
      B.box("door", 1.3, 2.4, 0.08, at(base, 0, 1.22, 0.36));
      B.box("brass", 0.06, 0.25, 0.06, at(base, 0.5, 1.1, 0.42));
      const sg = new THREE.PlaneGeometry(1.2, 0.42).toNonIndexed(); sg.applyMatrix4(at(base, 0, 2.82, 0.38)); B.add("stairSign", sg);
      // a little canopy over the door
      B.box("frame", 2.0, 0.08, 1.0, at(base, 0, 3.1, 0.8));
    }
  }

  furniture(B) {
    const L = this.sim.level, r = new RNG(77);
    const kerb = (x, z) => !L.shop.some((it) => Math.hypot(it.p.x - x, it.p.z - z) < 4);
    const tree = (x, z) => {
      B.box("bark", 0.26, 3, 0.26, frame(x, 0.18 + 1.5, z, 0));
      const s = r.r(0.8, 1.15);
      for (const [dx, dy, dz, k] of [[0, 3.9, 0, 1.6], [0.7, 3.5, 0.3, 1.1], [-0.6, 3.6, -0.4, 1.1], [0.1, 4.6, -0.2, 1.0]]) {
        const g = new THREE.IcosahedronGeometry(k * s, 1).toNonIndexed(); g.translate(x + dx * s, 0.18 + dy * s, z + dz * s); B.add("leaf", g);
      }
      B.box("base", 1.2, 0.05, 1.2, frame(x, 0.2, z, 0));
    };
    const lamp = (x, z, ox, oz) => {
      B.box("pole", 0.16, 7, 0.16, frame(x, 0.18 + 3.5, z, 0));
      B.box("pole", Math.abs(ox) * 1.2 + 0.1, 0.1, Math.abs(oz) * 1.2 + 0.1, frame(x + ox * 0.6, 7.1, z + oz * 0.6, 0));
      B.box("lamp", 0.6, 0.12, 0.6, frame(x + ox * 1.2, 7.0, z + oz * 1.2, 0));
    };
    const hydrant = (x, z) => { B.box("red", 0.3, 0.7, 0.3, frame(x, 0.53, z, 0)); B.box("red", 0.5, 0.1, 0.14, frame(x, 0.7, z, 0)); B.box("red", 0.22, 0.12, 0.22, frame(x, 0.93, z, 0)); };
    const bench = (x, z, rot) => { const b0 = frame(x, 0.18, z, rot); B.box("wood", 1.8, 0.06, 0.5, at(b0, 0, 0.45, 0)); B.box("wood", 1.8, 0.4, 0.06, at(b0, 0, 0.75, -0.25)); for (const sx of [-0.8, 0.8]) B.box("pole", 0.06, 0.45, 0.5, at(b0, sx, 0.22, 0)); };
    for (const bl of L.blocks) {
      for (let t = 4; t < bl.w - 2; t += 14) for (const [z, out] of [[bl.z - 2.4, -1], [bl.z + bl.d + 2.4, 1]]) {
        const x = bl.x + t; if (!kerb(x, z)) continue;
        if (Math.trunc(t) % 28 < 14) lamp(x, z, 0, out); else tree(x, z);
        if (r.chance(0.25)) hydrant(x + 3, z);
        else if (r.chance(0.3)) bench(x + 5, z - out * 0.4, out < 0 ? Math.PI : 0);
      }
      for (let t = 4; t < bl.d - 2; t += 14) for (const [x, out] of [[bl.x - 2.4, -1], [bl.x + bl.w + 2.4, 1]]) {
        const z = bl.z + t; if (!kerb(x, z)) continue;
        if (Math.trunc(t) % 28 < 14) tree(x, z); else lamp(x, z, out, 0);
      }
    }
    // zebra crossings at every corner
    const xs = [...new Set(L.blocks.map((b) => b.x))].sort((a, b) => a - b), zs = [...new Set(L.blocks.map((b) => b.z))].sort((a, b) => a - b);
    const bw = L.blocks[0].w, bd = L.blocks[0].d;
    for (const x0 of xs) for (const z0 of zs) {
      // across the street to the east of the block, near both corners
      for (const zz of [z0 + 1.8, z0 + bd - 1.8]) for (let k = -3; k <= 3; k++) B.box("paint", 0.5, 0.02, 3, frame(x0 + bw + 7 + k, 0.02, zz, 0));
      // across the street to the south of the block
      for (const xx of [x0 + 1.8, x0 + bw - 1.8]) for (let k = -3; k <= 3; k++) B.box("paint", 3, 0.02, 0.5, frame(xx, 0.02, z0 + bd + 7 + k, 0));
    }
  }

  makeLifts() {
    const m = this.mats;
    this.liftNodes = this.sim.lifts.map((l) => {
      const base = new THREE.Group();
      base.position.set(l.x, 0, l.z); base.rotation.y = l.n.z < 0 ? Math.PI : 0;
      const g = new THREE.Group();
      const add = (mat, w, h, d, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); b.castShadow = true; g.add(b); };
      add(m.steel, 2.4, 0.12, 1.0, 0, -0.06, 0.75);
      for (const [w, d, x, z] of [[2.4, 0.05, 0, 1.22], [0.05, 1.0, -1.18, 0.75], [0.05, 1.0, 1.18, 0.75]]) { add(m.yellow, w, 0.06, d, x, 1.0, z); add(m.yellow, w, 0.25, d, x, 0.12, z); }
      for (const x of [-1.18, 1.18]) add(m.yellow, 0.06, 1.0, 0.06, x, 0.5, 1.22);
      base.add(g);
      const cables = [-1.1, 1.1].map((x) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 4), m.iron); c.position.set(x, 0, 0.75); base.add(c); return c; });
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 1.3), m.steel); arm.position.set(0, l.hi + 1.6, 0.4); base.add(arm);
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.7, 0.18), m.steel); mast.position.set(0, l.hi + 0.8, -0.3); base.add(mast);
      this.root.add(base);
      return { l, g, cables };
    });
  }

  makePeople() {
    const L = this.sim.level, r = new RNG(4711);
    this.people = [];
    const coats = [0x262b38, 0x731f1a, 0x998c73, 0x334d33, 0xbfbfb8, 0x1a3366, 0x5c3d2e];
    const n = L.blocks.length * 3;
    const body = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.2, 0.55, 4, 8), new THREE.MeshStandardMaterial({ roughness: 0.85 }), n);
    const legs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.85, 0.16), new THREE.MeshStandardMaterial({ color: 0x1f1f26, roughness: 0.8 }), n * 2);
    const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshStandardMaterial({ color: 0xa67a61, roughness: 0.6 }), n);
    for (const m of [body, legs, head]) { m.castShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; this.root.add(m); }
    let i = 0;
    for (const bl of L.blocks) for (let k = 0; k < 3; k++) {
      const pad = 1.6, xa = bl.x - pad, xb = bl.x + bl.w + pad, za = bl.z - pad, zb = bl.z + bl.d + pad;
      const corners = [[xa, za], [xb, za], [xb, zb], [xa, zb]];
      if (r.chance(0.5)) corners.reverse();
      const per = 2 * (xb - xa + zb - za);
      body.setColorAt(i, new THREE.Color(coats[r.i(coats.length)]));
      this.people.push({ corners, per, s: r.f() * per, speed: r.r(1.1, 1.6), i, phase: r.f() * 6 });
      i++;
    }
    body.instanceColor.needsUpdate = true;
    Object.assign(this, { body, legs, head });
  }

  makePigeons() {
    const s = this.sim, r = new RNG(99);
    const geo = new THREE.ConeGeometry(0.09, 0.32, 5); geo.rotateX(Math.PI / 2);
    const n = 160;
    this.pigeons = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x7c8088, roughness: 0.8 }), n);
    this.pigeons.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.pigeons.frustumCulled = false;
    this.root.add(this.pigeons);
    this.birds = [];
    const roofs = s.boxes.filter((b, i) => i !== s.level.towerIdx && b.w > 6 && b.d > 6);
    for (let k = 0; k < n; k++) {
      const b = roofs[r.i(roofs.length)];
      const home = new THREE.Vector3(r.r(b.minX + 0.4, b.maxX - 0.4), b.top, r.r(b.minZ + 0.4, b.maxZ - 0.4));
      // only on the parapet edge or open roof, not inside props
      this.birds.push({ home, p: home.clone(), v: new THREE.Vector3(), fly: 0, yaw: r.f() * 6, peck: r.f() * 5 });
    }
  }

  update(dt, t, player) {
    const s = this.sim;
    for (const L of this.liftNodes) {
      const y = s.liftY(L.l);
      L.g.position.y = y;
      const top = L.l.hi + 1.55, len = Math.max(top - y - 1.0, 0.1);
      for (const c of L.cables) { c.scale.y = len; c.position.y = y + 1.0 + len / 2; }
    }
    // people walk round their block
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
    for (const p of this.people) {
      p.s = (p.s + p.speed * dt) % p.per;
      let d = p.s, a, b;
      for (let k = 0; k < 4; k++) {
        a = p.corners[k]; b = p.corners[(k + 1) % 4];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (d <= l) { d /= l; break; }
        d -= l;
      }
      const x = a[0] + (b[0] - a[0]) * d, z = a[1] + (b[1] - a[1]) * d, yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
      q.setFromAxisAngle(up, yaw);
      const sw = Math.sin(t * p.speed * 4.5 + p.phase) * 0.45;
      pos.set(x, 0.18 + 1.2, z); this.body.setMatrixAt(p.i, m.compose(pos, q, one));
      pos.set(x, 0.18 + 1.72, z); this.head.setMatrixAt(p.i, m.compose(pos, q, one));
      for (const [k, sgn] of [[0, 1], [1, -1]]) {
        const leg = new THREE.Matrix4().makeTranslation(x, 0.18 + 0.85, z)
          .multiply(new THREE.Matrix4().makeRotationY(yaw))
          .multiply(new THREE.Matrix4().makeTranslation(sgn * 0.09, 0, 0))
          .multiply(new THREE.Matrix4().makeRotationX(sw * sgn))
          .multiply(new THREE.Matrix4().makeTranslation(0, -0.42, 0));
        this.legs.setMatrixAt(p.i * 2 + k, leg);
      }
    }
    this.body.instanceMatrix.needsUpdate = this.head.instanceMatrix.needsUpdate = this.legs.instanceMatrix.needsUpdate = true;
    // pigeons peck about and scatter when you come close
    const pp = new THREE.Vector3(player.x, player.y, player.z);
    this.birds.forEach((b, i) => {
      if (b.fly <= 0 && b.p.distanceTo(pp) < 3.5) { b.fly = 6 + Math.random() * 4; b.v.set(Math.random() - 0.5, 1.4, Math.random() - 0.5).normalize().multiplyScalar(6); if (this.onScatter) this.onScatter(); }
      if (b.fly > 0) {
        b.fly -= dt; b.p.addScaledVector(b.v, dt); b.v.y -= 0.2 * dt; b.yaw = Math.atan2(b.v.x, b.v.z);
        if (b.fly <= 0) b.p.copy(b.home);
      } else { b.peck -= dt; if (b.peck < 0) { b.peck = 1 + Math.random() * 3; b.yaw += Math.random() - 0.5; } }
      const flap = b.fly > 0 ? Math.sin(t * 30 + i) * 0.4 : (b.peck < 0.25 ? 0.5 : 0);
      q.setFromEuler(new THREE.Euler(flap, b.yaw, 0, "YXZ"));
      pos.set(b.p.x, b.p.y + 0.12, b.p.z);
      this.pigeons.setMatrixAt(i, m.compose(pos, q, one));
    });
    this.pigeons.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- 3D facades, built for the buildings near you
const FRAME_COLS = [0xe8e0d0, 0x6b6458, 0x2e3a46, 0x5a5a58, 0x22262c];
/// Fast axis-aligned box writer (non-indexed triangles with normals).
function pushBox(P, N, x0, y0, z0, x1, y1, z1) {
  const f = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz) => {
    P.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
    for (let i = 0; i < 6; i++) N.push(nx, ny, nz);
  };
  f(x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1, 1, 0, 0);
  f(x0, y0, z1, x0, y1, z1, x0, y1, z0, x0, y0, z0, -1, 0, 0);
  f(x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0, 0, 1, 0);
  f(x0, y0, z1, x0, y0, z0, x1, y0, z0, x1, y0, z1, 0, -1, 0);
  f(x1, y0, z1, x1, y1, z1, x0, y1, z1, x0, y0, z1, 0, 0, 1);
  f(x0, y0, z0, x0, y1, z0, x1, y1, z0, x1, y0, z0, 0, 0, -1);
}
export class Facades {
  constructor(world, sim) {
    this.world = world; this.sim = sim; this.root = new THREE.Group(); world.real.add(this.root);
    this.frameMats = FRAME_COLS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.15 }));
    this.glass = new THREE.MeshStandardMaterial({ color: 0x5a7a99, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.35, depthWrite: false });
    this.stone = new THREE.MeshStandardMaterial({ color: 0x9d978c, roughness: 0.85 });
    this.metal = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.45, metalness: 0.6 });
    this.built = new Map(); this.t = 0;
    const L = sim.level;
    this.targets = sim.boxes.map((b, i) => (i === L.towerIdx ? null : b)).concat(world.ringBoxes || []);
    this.streetFaces = this.targets.map((b) => {
      if (!b) return null;
      const bl = L.blocks.find((q) => b.minX >= q.x - 0.01 && b.maxX <= q.x + q.w + 0.01 && b.minZ >= q.z - 0.01 && b.maxZ <= q.z + q.d + 0.01);
      return bl ? { minZ: Math.abs(b.minZ - bl.z) < 0.01, maxZ: Math.abs(b.maxZ - (bl.z + bl.d)) < 0.01 } : { minZ: false, maxZ: false };
    });
  }
  build(bi) {
    const b = this.targets[bi], style = b.style % 5, r = new RNG(1000 + bi);
    const F = { P: [], N: [] }, Gl = { P: [], N: [] }, St = { P: [], N: [] }, Me = { P: [], N: [] };
    const sf = this.streetFaces[bi];
    // faces: [outward axis, sign, wall coord, length, origin of "left", direction of u]
    const faces = [
      { ax: "z", s: 1, w: b.maxZ, len: b.w, o: b.minX, du: 1, street: sf.maxZ },
      { ax: "z", s: -1, w: b.minZ, len: b.w, o: b.maxX, du: -1, street: sf.minZ },
      { ax: "x", s: 1, w: b.maxX, len: b.d, o: b.maxZ, du: -1, street: false },
      { ax: "x", s: -1, w: b.minX, len: b.d, o: b.minZ, du: 1, street: false },
    ];
    // box on a face: u along the wall (centre), v up, depth out from the wall (d0..d1)
    const put = (T, f, u, du2, v0, v1, d0, d1) => {
      const a = f.o + f.du * (u - du2), c = f.o + f.du * (u + du2);
      const lo = Math.min(a, c), hi = Math.max(a, c);
      const w0 = f.w + f.s * d0, w1 = f.w + f.s * d1, wl = Math.min(w0, w1), wh = Math.max(w0, w1);
      if (f.ax === "z") pushBox(T.P, T.N, lo, v0, wl, hi, v1, wh); else pushBox(T.P, T.N, wl, v0, lo, wh, v1, hi);
    };
    for (const f of faces) {
      const minV = f.street ? 4.9 : 0.5, maxV = b.top - 1.2;
      if (style === 2) {
        // curtain wall: 3D mullion fins every 2 m and spandrel bands every 1.75 m
        for (let u = 0; u <= f.len + 0.01; u += 2) put(F, f, Math.min(u, f.len), 0.04, minV, maxV, 0, 0.22);
        for (let v = Math.ceil(minV / 1.75) * 1.75; v < maxV; v += 1.75) put(F, f, f.len / 2, f.len / 2, v - 0.05, v + 0.05, 0, 0.14);
        continue;
      }
      const balconyCol = style === 0 || style === 3 ? r.i(Math.max(1, Math.floor(f.len / 2))) : -1;
      for (let fl = 0; fl * 3.5 + 0.9 < maxV; fl++) {
        const v0 = fl * 3.5 + 0.902, v1 = fl * 3.5 + 2.68;
        if (v0 < minV || v1 > maxV) continue;
        // a ledge between floors on stone buildings
        if (style === 3) put(St, f, f.len / 2, f.len / 2, fl * 3.5 + 0.55, fl * 3.5 + 0.7, 0, 0.12);
        let col = 0;
        for (let j = 0; j * 4 < f.len; j++) for (const off of [1, 3]) {
          const u = j * 4 + off; if (u > f.len - 0.6) continue;
          const hw = 0.595;
          // frame ring sticking out of the wall, glass set into it
          put(F, f, u, hw + 0.06, v1, v1 + 0.08, 0, 0.14);
          put(F, f, u - hw - 0.03, 0.03, v0, v1, 0, 0.14);
          put(F, f, u + hw + 0.03, 0.03, v0, v1, 0, 0.14);
          put(F, f, u, 0.025, v0, v1, 0, 0.06);
          put(F, f, u, hw, v0 + (v1 - v0) * 0.45, v0 + (v1 - v0) * 0.45 + 0.05, 0, 0.06);
          put(Gl, f, u, hw, v0, v1, 0, 0.012);
          put(St, f, u, hw + 0.12, v0 - 0.1, v0, 0, 0.2);           // sill
          put(St, f, u, hw + 0.1, v1 + 0.08, v1 + 0.24, 0, 0.1);   // lintel
          // now and then an air-conditioner hanging out of the window, or a little balcony
          if (col === balconyCol && fl >= 2 && fl % 2 === 0) {
            put(St, f, u, 0.9, v0 - 0.25, v0 - 0.1, 0, 1.0);
            put(Me, f, u, 0.9, v0 + 0.85, v0 + 0.9, 0.95, 1.0);
            for (let k = -4; k <= 4; k++) put(Me, f, u + k * 0.22, 0.012, v0 - 0.1, v0 + 0.9, 0.96, 0.99);
            put(Me, f, u - 0.89, 0.012, v0 - 0.1, v0 + 0.9, 0, 1.0); put(Me, f, u + 0.89, 0.012, v0 - 0.1, v0 + 0.9, 0, 1.0);
          } else if (r.chance(0.06)) {
            put(Me, f, u, 0.32, v0 - 0.05, v0 + 0.38, 0, 0.45);
          }
          col++;
        }
      }
    }
    const g = new THREE.Group();
    for (const [T, mat] of [[F, this.frameMats[style]], [Gl, this.glass], [St, this.stone], [Me, this.metal]]) {
      if (!T.P.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(T.P, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(T.N, 3));
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, mat); m.castShadow = mat !== this.glass; m.receiveShadow = true;
      g.add(m);
    }
    this.root.add(g);
    return g;
  }
  /// Build every nearby facade right now (used behind the loading screen).
  buildNear(focus) {
    this.targets.forEach((b, bi) => {
      if (!b || this.built.has(bi)) return;
      const dx = Math.max(b.minX - focus.x, 0, focus.x - b.maxX), dz = Math.max(b.minZ - focus.z, 0, focus.z - b.maxZ);
      if (Math.hypot(dx, dz) < 120) this.built.set(bi, this.build(bi));
    });
  }
  update(dt, focus) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.4;
    let made = 0;
    this.targets.forEach((b, bi) => {
      if (!b) return;
      const dx = Math.max(b.minX - focus.x, 0, focus.x - b.maxX), dz = Math.max(b.minZ - focus.z, 0, focus.z - b.maxZ);
      const d = Math.hypot(dx, dz);
      let g = this.built.get(bi);
      if (!g && d < 120 && made < 6) { g = this.build(bi); this.built.set(bi, g); made++; }
      if (g) g.visible = d < 150;
    });
    if (made) this.t = 0.05; // keep building quickly until everything nearby is done
  }
}
