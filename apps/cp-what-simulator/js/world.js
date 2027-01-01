// What-simulator — the solid world. Every map is made of axis-aligned boxes you can stand on and bump into,
// a ground height function (flat floors, the beach sloping into the sea, moon craters), optional water and
// bounce pads. Small, fast queries: the player, the locals and every loose object use the same ones.
import * as THREE from 'three';
import { surface, plain, boxGeo, propInstance } from './assets.js';

export class World {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group(); scene.add(this.group);
    this.boxes = [];
    this.terrain = () => 0;
    this.water = null;          // { y, inside(x,z) }
    this.bounds = { x0: -40, x1: 40, z0: -40, z1: 40 };
    this.zones = {};            // named areas for tasks: { x0, x1, z0, z1, y0?, y1? }
    this.g = 14;
    this.surface = () => 'grass';
  }
  // a solid box (min corner + max corner), optionally drawn with a material
  box(x0, y0, z0, x1, y1, z1, mat, o = {}) {
    const b = { x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), ...o };
    if (!o.ghost) this.boxes.push(b);
    if (mat) {
      const w = b.x1 - b.x0, h = b.y1 - b.y0, d = b.z1 - b.z0;
      const m = new THREE.Mesh(boxGeo(w, h, d, mat.userData?.tile ?? 2), mat);
      m.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
      m.castShadow = o.shadow ?? true; m.receiveShadow = true;
      this.group.add(m); b.mesh = m;
    }
    return b;
  }
  // centre + size form
  cbox(cx, cy, cz, w, h, d, mat, o) { return this.box(cx - w / 2, cy, cz - d / 2, cx + w / 2, cy + h, cz + d / 2, mat, o); }
  add(o) { this.group.add(o); return o; }
  // a static prop model placed in the world with a box collider round it
  prop(model, x, z, { y = 0, yaw = 0, s = 1, solid = true, pad = 0, fit } = {}) {
    if (!model) return null;
    if (fit) s = fit / Math.max(model.size.x, model.size.y, model.size.z);
    const g = propInstance(model, s); g.position.set(x, y, z); g.rotation.y = yaw; this.group.add(g);
    if (solid) {
      const sz = g.userData.size, swap = Math.abs(Math.sin(yaw)) > 0.7;
      const hw = (swap ? sz.z : sz.x) / 2 + pad, hd = (swap ? sz.x : sz.z) / 2 + pad;
      this.box(x - hw, y, z - hd, x + hw, y + sz.y, z + hd);
    }
    return g;
  }
  inZone(name, p, pad = 0) {
    const z = this.zones[name]; if (!z) return false;
    return p.x > z.x0 - pad && p.x < z.x1 + pad && p.z > z.z0 - pad && p.z < z.z1 + pad && (z.y0 === undefined || p.y >= z.y0) && (z.y1 === undefined || p.y <= z.y1);
  }
  // highest floor under a circle of radius r at feet height y (stepUp: how high a ledge you step onto)
  ground(x, y, z, r = 0.25, stepUp = 0.4) {
    let gy = this.terrain(x, z), hit = null;
    for (const b of this.boxes) {
      if (b.noStand) continue;
      if (x + r < b.x0 || x - r > b.x1 || z + r < b.z0 || z - r > b.z1) continue;
      if (b.y1 <= y + stepUp && b.y1 > gy) { gy = b.y1; hit = b; }
    }
    return { y: gy, box: hit };
  }
  // push a vertical capsule (feet y, height h, radius r) out of every box it overlaps sideways. Returns the normal hit (or null).
  push(p, r = 0.3, h = 1.7, stepUp = 0.4) {
    let n = null;
    for (const b of this.boxes) {
      if (p.y + stepUp >= b.y1 || p.y + h <= b.y0) continue;
      const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1));
      let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 < 1e-8) {   // centre inside the box: leave by the nearest side
        const o = [[p.x - b.x0, -1, 0], [b.x1 - p.x, 1, 0], [p.z - b.z0, 0, -1], [b.z1 - p.z, 0, 1]].sort((a, c) => a[0] - c[0])[0];
        p.x += o[1] * (o[0] + r); p.z += o[2] * (o[0] + r); n = { x: o[1], z: o[2], b };
        continue;
      }
      const d = Math.sqrt(d2); dx /= d; dz /= d;
      p.x = cx + dx * r; p.z = cz + dz * r; n = { x: dx, z: dz, b };
    }
    const B = this.bounds;
    if (p.x < B.x0 + r) { p.x = B.x0 + r; n = { x: 1, z: 0 }; } if (p.x > B.x1 - r) { p.x = B.x1 - r; n = { x: -1, z: 0 }; }
    if (p.z < B.z0 + r) { p.z = B.z0 + r; n = { x: 0, z: 1 }; } if (p.z > B.z1 - r) { p.z = B.z1 - r; n = { x: 0, z: -1 }; }
    return n;
  }
  // lowest ceiling above a head at y
  ceilingAt(x, y, z, r = 0.2) {
    let c = null;
    for (const b of this.boxes) {
      if (x + r < b.x0 || x - r > b.x1 || z + r < b.z0 || z - r > b.z1) continue;
      if (b.y0 >= y - 0.25 && b.y0 < y + 0.05 && (c === null || b.y0 < c)) c = b.y0;
    }
    return c;
  }
  // how far along from → to before a box blocks (0…1), for the camera
  rayHit(a, b) {
    let t = 1;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    for (const bx of this.boxes) {
      if (bx.noCam) continue;
      let t0 = 0, t1 = t;
      for (const [o, d, lo, hi] of [[a.x, dx, bx.x0 - 0.15, bx.x1 + 0.15], [a.y, dy, bx.y0 - 0.15, bx.y1 + 0.15], [a.z, dz, bx.z0 - 0.15, bx.z1 + 0.15]]) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { t0 = 2; break; } continue; }
        let ta = (lo - o) / d, tb = (hi - o) / d; if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) break;
      }
      if (t0 <= t1 && t0 > 0.02 && t0 < t) t = t0;
    }
    // and the ground
    for (let i = 1; i <= 12; i++) { const k = i / 12 * t; if (a.y + dy * k < this.terrain(a.x + dx * k, a.z + dz * k) + 0.15) { t = Math.max(0.05, (i - 1) / 12 * t); break; } }
    return t;
  }
  waterAt(x, z) { return this.water && this.water.inside(x, z) ? this.water.y : -Infinity; }
}

// ---------- reusable bits of scenery ----------
export function texCanvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
// a printed sign / label on a thin board
export function sign(text, { w = 2, h = 0.6, bg = '#f4f1ea', fg = '#1a1a1a', font = 'bold 120px Helvetica', emissive = 0 } = {}) {
  const t = texCanvas(1024, Math.round(1024 * h / w), (g, W, H) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = parseInt(font.match(/(\d+)px/)[1]);
    while (g.measureText(text).width > W * 0.9 && fs > 10) { fs -= 4; g.font = font.replace(/\d+px/, fs + 'px'); }
    g.fillText(text, W / 2, H / 2);
  });
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
  if (emissive) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = t; m.emissiveIntensity = emissive; }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  return mesh;
}
export { surface, plain };
