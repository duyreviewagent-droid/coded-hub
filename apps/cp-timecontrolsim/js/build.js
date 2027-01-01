// Time-controlSim — geometry helpers and the prop library. Everything is built in metres at true size.
import * as THREE from 'three';
import { mat, solid, paint, tex } from './tex.js';

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** scale a BoxGeometry's UVs so textures tile at real size (tileM metres per repeat), offset by world position */
function worldBoxUV(geo, w, h, d, tileM, ox = 0, oy = 0, oz = 0) {
  const uv = geo.attributes.uv; const s = 1 / tileM;
  // face order px nx py ny pz nz, 4 verts each: (u-size, v-size, u-off, v-off)
  const F = [[d, h, oz, oy], [d, h, -oz, oy], [w, d, ox, -oz], [w, d, ox, oz], [w, h, ox, oy], [w, h, -ox, oy]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i; uv.setXY(k, (uv.getX(k) * F[f][0] + F[f][2]) * s, (uv.getY(k) * F[f][1] + F[f][3]) * s);
  }
  uv.needsUpdate = true;
}

/** mesh helper: box of size w,h,d centred at x,y,z with world-scaled UVs */
export function box(w, h, d, m, x = 0, y = 0, z = 0, parent = null, { cast = true, recv = true, ry = 0 } = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (m.map || m.userData.tileM) worldBoxUV(g, w, h, d, m.userData.tileM || 1, x - w / 2, y - h / 2, z - d / 2);
  const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.rotation.y = ry;
  mesh.castShadow = cast; mesh.receiveShadow = recv; if (parent) parent.add(mesh); return mesh;
}
/** box from min/max corners */
export function boxMM(x0, y0, z0, x1, y1, z1, m, parent, opt) { return box(x1 - x0, y1 - y0, z1 - z0, m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, parent, opt); }
export function cyl(rt, rb, h, m, x = 0, y = 0, z = 0, parent = null, seg = 24, opt = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!opt.open), m); mesh.position.set(x, y, z);
  mesh.castShadow = opt.cast ?? true; mesh.receiveShadow = true; if (parent) parent.add(mesh); return mesh;
}
export function sph(r, m, x = 0, y = 0, z = 0, parent = null, seg = 20) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg * 0.6 | 0)), m); mesh.position.set(x, y, z);
  mesh.castShadow = true; mesh.receiveShadow = true; if (parent) parent.add(mesh); return mesh;
}
/** horizontal plane (floor/ceiling) from min/max with world UVs */
export function plane(x0, z0, x1, z1, y, m, parent, up = true) {
  const w = x1 - x0, d = z1 - z0; const g = new THREE.PlaneGeometry(w, d); const s = 1 / (m.userData.tileM || 1);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w + x0) * s, (uv.getY(i) * d - z1) * s);
  const mesh = new THREE.Mesh(g, m); mesh.rotation.x = up ? -Math.PI / 2 : Math.PI / 2; mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  mesh.receiveShadow = true; mesh.castShadow = true; if (parent) parent.add(mesh); return mesh;
}
/** rounded box (for furniture cushions, appliances) */
export function rbox(w, h, d, r, m, x = 0, y = 0, z = 0, parent = null) {
  const s = new THREE.Shape(); const hw = w / 2 - r, hh = h / 2 - r;
  s.moveTo(-hw, -h / 2); s.lineTo(hw, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -hh); s.lineTo(w / 2, hh); s.quadraticCurveTo(w / 2, h / 2, hw, h / 2);
  s.lineTo(-hw, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, hh); s.lineTo(-w / 2, -hh); s.quadraticCurveTo(-w / 2, -h / 2, -hw, -h / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - r * 2, bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.9, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -(d - r * 2) / 2);
  const ts = 1 / (m.userData.tileM || 1); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ts, uv.getY(i) * ts);
  const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; if (parent) parent.add(mesh); return mesh;
}
export const group = (parent, x = 0, y = 0, z = 0, name = '') => { const g = new THREE.Group(); g.position.set(x, y, z); g.name = name; if (parent) parent.add(g); return g; };

// shared simple materials
export const M = {
  get white() { return solid(0xeeeeea, 0.5); },
  get black() { return solid(0x111111, 0.5); },
  get chrome() { return solid(0xdddddd, 0.12, 1); },
  get steel() { return mat('brushed', { metalness: 1, color: 0xcccccc }); },
  get darkMetal() { return solid(0x2a2c30, 0.45, 0.8); },
  get glass() { return solid(0x9fb4c4, 0.03, 0, { transparent: true, opacity: 0.22, physical: true, depthWrite: false }); },
  get rubber() { return solid(0x161616, 0.9); },
  get plastic() { return solid(0xe9e7e2, 0.4); },
  get trim() { return solid(0xf1efe9, 0.45); },
  get yellow() { return solid(0xe8b81c, 0.55); },
};
export function emissive(color, intensity = 2) { return new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 0.5 }); }

// ============================== HOME PROPS ==============================
export function bed(parent, x, z, ry = 0) {
  const g = group(parent, x, 0, z); g.rotation.y = ry;
  const wood = mat('wood', { color: 0x7a5a40 });
  box(1.7, 0.3, 2.1, wood, 0, 0.2, 0, g); // frame
  box(1.7, 1.0, 0.08, wood, 0, 0.5, -1.06, g); // headboard
  rbox(1.6, 0.24, 2.0, 0.06, mat('linen'), 0, 0.46, 0.02, g); // mattress
  const duvet = rbox(1.66, 0.12, 1.4, 0.05, mat('fabric', { color: 0x8796a8 }), 0, 0.6, 0.35, g); duvet.rotation.z = 0.01;
  rbox(0.62, 0.14, 0.42, 0.06, mat('linen'), -0.38, 0.65, -0.78, g); rbox(0.62, 0.14, 0.42, 0.06, mat('linen'), 0.38, 0.65, -0.78, g);
  return g;
}
export function nightstand(parent, x, z, ry = 0) {
  const g = group(parent, x, 0, z); g.rotation.y = ry; const wood = mat('wood', { color: 0x6a4a34 });
  box(0.5, 0.55, 0.42, wood, 0, 0.275, 0, g); box(0.44, 0.02, 0.02, M.chrome, 0, 0.42, 0.22, g);
  // lamp
  cyl(0.07, 0.09, 0.03, M.darkMetal, 0, 0.565, 0, g); cyl(0.012, 0.012, 0.3, M.darkMetal, 0, 0.72, 0, g);
  const shade = cyl(0.1, 0.15, 0.18, solid(0xf0e6d0, 0.9, 0, { emissive: 0xffd9a0, emissiveIntensity: 0.6, side: THREE.DoubleSide }), 0, 0.9, 0, g, 24, { open: true });
  shade.castShadow = false;
  return g;
}
export function wardrobe(parent, x, z, ry = 0) {
  const g = group(parent, x, 0, z); g.rotation.y = ry; const w = mat('wood', { color: 0xd8d2c6 });
  box(1.2, 2.1, 0.6, w, 0, 1.05, 0, g); box(0.004, 2.0, 0.01, M.black, 0, 1.05, 0.305, g);
  box(0.02, 0.3, 0.03, M.chrome, -0.06, 1.1, 0.32, g); box(0.02, 0.3, 0.03, M.chrome, 0.06, 1.1, 0.32, g); return g;
}
/** ceiling fan: named parts 'fan' (whole falling body) and 'blades' (spinning) */
export function ceilingFan(parent, x, y, z) {
  const root = group(parent, x, y, z, 'fanRoot');
  const rod = cyl(0.015, 0.015, 0.3, M.darkMetal, 0, -0.15, 0, root); rod.name = 'rod';
  const fan = group(root, 0, -0.3, 0, 'fan');
  const brass = solid(0xa88a55, 0.35, 1);
  cyl(0.11, 0.13, 0.16, brass, 0, -0.08, 0, fan);
  const blades = group(fan, 0, -0.12, 0, 'blades'); const bw = mat('wood', { color: 0x5a3a24 });
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; const b = box(0.62, 0.012, 0.14, bw, Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45, blades); b.rotation.y = -a; b.rotation.x = 0.12; }
  const glob = sph(0.1, solid(0xfff4e0, 0.2, 0, { emissive: 0xffe0b0, emissiveIntensity: 1.5, transparent: true, opacity: 0.95 }), 0, -0.2, 0, fan, 16); glob.castShadow = false;
  return root;
}
/** bookshelf with books; pivots about its front-bottom edge (group origin at that edge). Named 'shelf' */
export function bookshelf(parent, x, z, ry = 0, w = 1.2, h = 2.0, d = 0.32) {
  const root = group(parent, x, 0, z, 'shelfRoot'); root.rotation.y = ry;
  const shelf = group(root, 0, 0, 0, 'shelf'); const wood = mat('wood', { color: 0x4a3222 });
  // origin at front-bottom edge, body extends toward -z (against wall)
  box(w, h, 0.02, wood, 0, h / 2, -d + 0.01, shelf); box(0.03, h, d, wood, -w / 2, h / 2, -d / 2, shelf); box(0.03, h, d, wood, w / 2, h / 2, -d / 2, shelf);
  const cols = [0x7a2420, 0x24405a, 0x2f5a34, 0xc9b28a, 0x3a3a3a, 0x8a6a2a, 0x5a2a5a, 0xd8d0c0];
  let s = 7; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  for (let k = 0; k < 5; k++) {
    const yy = k * (h / 5) + 0.02; box(w, 0.025, d, wood, 0, yy, -d / 2, shelf);
    let xx = -w / 2 + 0.05;
    while (xx < w / 2 - 0.08) {
      const bw = 0.025 + r() * 0.04, bh = 0.2 + r() * 0.15; if (r() < 0.1) { xx += 0.08; continue; }
      const b = box(bw, bh, d * 0.8, solid(cols[(r() * cols.length) | 0], 0.7), xx + bw / 2, yy + 0.012 + bh / 2, -d / 2, shelf); b.castShadow = false; xx += bw + 0.003;
    }
  }
  return root;
}
export function door(parent, x, z, ry = 0, { w = 0.9, h = 2.05, color = 0xf2efe8, open = 0, frame = true, name = 'door' } = {}) {
  const root = group(parent, x, 0, z, name + 'Root'); root.rotation.y = ry;
  const fm = solid(0xf1efe9, 0.45);
  if (frame) { box(0.07, h + 0.07, 0.16, fm, -w / 2 - 0.035, (h + 0.07) / 2, 0, root); box(0.07, h + 0.07, 0.16, fm, w / 2 + 0.035, (h + 0.07) / 2, 0, root); box(w + 0.14, 0.07, 0.16, fm, 0, h + 0.035, 0, root); }
  const hinge = group(root, -w / 2, 0, 0, name); hinge.rotation.y = open;
  const dm = solid(color, 0.4); box(w - 0.01, h - 0.01, 0.04, dm, w / 2, h / 2, 0, hinge);
  box(w * 0.7, h * 0.35, 0.01, dm, w / 2, h * 0.72, 0.024, hinge); box(w * 0.7, h * 0.35, 0.01, dm, w / 2, h * 0.3, 0.024, hinge);
  const kn = solid(0xb8b2a6, 0.2, 1); box(0.12, 0.02, 0.02, kn, w - 0.12, 1.0, 0.05, hinge); box(0.12, 0.02, 0.02, kn, w - 0.12, 1.0, -0.05, hinge);
  return root;
}
export function counter(parent, x0, x1, z, depth = 0.62, ry = 0, top = 'granite') {
  const g = group(parent, 0, 0, 0); const cab = solid(0xe8e4dc, 0.35);
  const len = x1 - x0, cx = (x0 + x1) / 2;
  box(len, 0.1, depth - 0.06, solid(0x1a1a1a, 0.8), cx, 0.05, z + 0.03 * (ry ? -1 : 1) - (ry ? 0 : 0), g);
  box(len, 0.8, depth - 0.04, cab, cx, 0.5, z - 0.01, g);
  const n = Math.round(len / 0.6);
  for (let i = 0; i < n; i++) { const xx = x0 + (i + 0.5) * len / n; box(len / n - 0.008, 0.72, 0.02, cab, xx, 0.5, z + depth / 2 - 0.03, g); box(0.16, 0.012, 0.02, M.chrome, xx, 0.82, z + depth / 2 - 0.01, g); }
  box(len + 0.02, 0.04, depth, mat(top), cx, 0.92, z, g);
  return g;
}
export function upperCabinets(parent, x0, x1, z, y = 1.5) {
  const cab = solid(0xe8e4dc, 0.35); const len = x1 - x0; const g = group(parent);
  box(len, 0.72, 0.34, cab, (x0 + x1) / 2, y + 0.36, z, g); const n = Math.round(len / 0.5);
  for (let i = 0; i < n; i++) { const xx = x0 + (i + 0.5) * len / n; box(len / n - 0.008, 0.7, 0.02, cab, xx, y + 0.36, z + 0.18, g); box(0.012, 0.14, 0.02, M.chrome, xx + len / n * 0.38, y + 0.12, z + 0.2, g); }
  return g;
}
export function stove(parent, x, z) {
  const g = group(parent, x, 0, z, 'stove'); const ss = M.steel;
  box(0.76, 0.9, 0.62, ss, 0, 0.45, 0, g); box(0.62, 0.38, 0.02, solid(0x111111, 0.1), 0, 0.42, 0.31, g);
  box(0.76, 0.02, 0.62, solid(0x111111, 0.15, 0.2), 0, 0.92, 0, g);
  for (const [bx, bz] of [[-0.18, -0.13], [0.18, -0.13], [-0.18, 0.13], [0.18, 0.13]]) { cyl(0.09, 0.09, 0.02, M.darkMetal, bx, 0.94, bz, g, 20); }
  for (let i = 0; i < 4; i++) { const k = cyl(0.025, 0.025, 0.03, M.black, -0.24 + i * 0.16, 0.8, 0.325, g, 14); k.rotation.x = Math.PI / 2; k.name = 'knob' + i; }
  box(0.76, 0.1, 0.06, ss, 0, 0.97, -0.3, g);
  // a pan on a burner
  cyl(0.13, 0.12, 0.06, M.darkMetal, 0.18, 0.98, 0.13, g, 24); const h = box(0.24, 0.02, 0.03, M.black, 0.42, 1.0, 0.13, g);
  return g;
}
export function fridge(parent, x, z) {
  const g = group(parent, x, 0, z); const ss = M.steel; rbox(0.8, 1.85, 0.7, 0.02, ss, 0, 0.925, 0, g);
  box(0.79, 0.01, 0.02, M.black, 0, 1.2, 0.36, g); box(0.025, 0.5, 0.03, M.chrome, -0.32, 1.5, 0.38, g); box(0.025, 0.4, 0.03, M.chrome, -0.32, 0.8, 0.38, g); return g;
}
export function toaster(parent, x, y, z) {
  const g = group(parent, x, y, z, 'toaster'); rbox(0.28, 0.2, 0.16, 0.03, solid(0xb5b0a8, 0.2, 1), 0, 0.1, 0, g);
  box(0.2, 0.01, 0.025, M.black, 0, 0.201, -0.03, g); box(0.2, 0.01, 0.025, M.black, 0, 0.201, 0.03, g); box(0.03, 0.05, 0.02, M.black, 0.15, 0.08, 0, g);
  // frayed cord
  const c = cyl(0.004, 0.004, 0.4, M.black, -0.18, 0.02, -0.1, g, 6); c.rotation.z = Math.PI / 2.2; return g;
}
export function sinkUnit(parent, x, y, z) { const g = group(parent, x, y, z); box(0.6, 0.02, 0.42, M.steel, 0, 0, 0, g); box(0.5, 0.01, 0.34, solid(0x888888, 0.3, 1), 0, 0.005, 0, g); const f = cyl(0.015, 0.015, 0.3, M.chrome, 0, 0.15, -0.18, g, 10); const s = cyl(0.012, 0.012, 0.2, M.chrome, 0, 0.3, -0.1, g, 10); s.rotation.x = Math.PI / 2; return g; }
export function couch(parent, x, z, ry = 0) {
  const g = group(parent, x, 0, z); g.rotation.y = ry; const f = mat('fabric', { color: 0x6b7480 });
  rbox(2.1, 0.42, 0.9, 0.06, f, 0, 0.28, 0, g); rbox(2.1, 0.5, 0.22, 0.08, f, 0, 0.7, -0.36, g);
  rbox(0.2, 0.62, 0.9, 0.08, f, -1.0, 0.36, 0, g); rbox(0.2, 0.62, 0.9, 0.08, f, 1.0, 0.36, 0, g);
  for (const sx of [-0.5, 0.5]) rbox(0.96, 0.14, 0.62, 0.06, f, sx, 0.55, 0.08, g);
  rbox(0.4, 0.38, 0.12, 0.06, mat('fabricBeige'), -0.65, 0.72, -0.2, g).rotation.z = 0.2;
  return g;
}
export function coffeeTable(parent, x, z) { const g = group(parent, x, 0, z); const w = mat('wood', { color: 0x8a6440 }); box(1.1, 0.04, 0.6, w, 0, 0.42, 0, g); for (const [a, b] of [[-0.5, -0.25], [0.5, -0.25], [-0.5, 0.25], [0.5, 0.25]]) box(0.04, 0.4, 0.04, w, a, 0.2, b, g); box(0.24, 0.1, 0.18, solid(0x3a3020, 0.8), 0.2, 0.49, 0, g); return g; }
/** wall TV: origin on the wall; screen faces +z. named 'tv' */
export function tv(parent, x, y, z, ry = 0) {
  const root = group(parent, x, y, z, 'tvRoot'); root.rotation.y = ry; const t = group(root, 0, 0, 0, 'tv');
  box(1.44, 0.83, 0.05, solid(0x0b0b0b, 0.3, 0.3), 0, 0, 0.06, t);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.79), new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.08, metalness: 0.2, emissive: 0x111827, emissiveIntensity: 0.2 }));
  scr.position.set(0, 0, 0.086); t.add(scr); box(0.3, 0.2, 0.06, M.darkMetal, 0, 0, 0.01, root);
  return root;
}
export function rug(parent, x, z, w, d) { const m = plane(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 0.006, mat('rug'), parent); m.receiveShadow = true; return m; }
export function plant(parent, x, z, s = 1) {
  const g = group(parent, x, 0, z); cyl(0.16 * s, 0.12 * s, 0.32 * s, solid(0xd8d0c4, 0.6), 0, 0.16 * s, 0, g);
  const lm = solid(0x2f5a2a, 0.6, 0, { side: THREE.DoubleSide });
  let k = 3; const r = () => (k = (k * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 16; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.12 * s, 8, 6), lm); l.scale.set(1, 0.25, 0.45); const a = r() * 6.28, h = 0.35 + r() * 0.5; l.position.set(Math.cos(a) * 0.14 * s, h * s, Math.sin(a) * 0.14 * s); l.rotation.set(r() - 0.5, -a, 0.6 + r() * 0.5); l.castShadow = true; g.add(l); }
  return g;
}
export function picture(parent, x, y, z, ry, w, h, seed) {
  const t = paint(256, 192, (g, W, H) => { const gr = g.createLinearGradient(0, 0, 0, H); const hues = [[200, 40], [30, 50], [150, 30], [10, 40]][seed % 4]; gr.addColorStop(0, `hsl(${hues[0]},${hues[1]}%,70%)`); gr.addColorStop(1, `hsl(${hues[0] + 30},${hues[1]}%,35%)`); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.moveTo(0, H * 0.7); for (let i = 0; i <= 8; i++) g.lineTo(i * W / 8, H * (0.55 + Math.sin(i * 1.7 + seed) * 0.1)); g.lineTo(W, H); g.lineTo(0, H); g.fill(); });
  const gp = group(parent, x, y, z); gp.rotation.y = ry; box(w + 0.06, h + 0.06, 0.03, solid(0x222018, 0.5), 0, 0, 0, gp);
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 })); p.position.z = 0.016; gp.add(p); return gp;
}
// bathroom
export function bathtub(parent, x, z, ry = 0) { const g = group(parent, x, 0, z); g.rotation.y = ry; const p = solid(0xf6f6f2, 0.15); rbox(1.6, 0.55, 0.75, 0.06, p, 0, 0.275, 0, g); box(1.45, 0.02, 0.6, solid(0xb8c8d0, 0.05, 0, { transparent: true, opacity: 0.8 }), 0, 0.45, 0, g); return g; }
export function toilet(parent, x, z, ry = 0) { const g = group(parent, x, 0, z); g.rotation.y = ry; const p = solid(0xf6f6f2, 0.15); cyl(0.17, 0.13, 0.4, p, 0, 0.2, 0.08, g); cyl(0.2, 0.19, 0.06, p, 0, 0.42, 0.1, g); box(0.42, 0.38, 0.18, p, 0, 0.62, -0.16, g); return g; }
export function vanity(parent, x, z, ry = 0) {
  const g = group(parent, x, 0, z); g.rotation.y = ry; box(0.8, 0.8, 0.48, solid(0x3a4048, 0.4), 0, 0.4, 0, g); box(0.84, 0.04, 0.5, mat('marble'), 0, 0.82, 0, g);
  rbox(0.5, 0.06, 0.34, 0.03, solid(0xf8f8f6, 0.1), 0, 0.85, 0.02, g); cyl(0.015, 0.015, 0.2, M.chrome, 0, 0.94, -0.18, g, 10);
  const mir = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.02, metalness: 1 })); mir.position.set(0, 1.55, -0.235); g.add(mir);
  return g;
}

// ============================== STREET ==============================
const carColors = [0x8a1010, 0x101820, 0xdddddd, 0x1d3f6e, 0x5a5f66, 0xb8b8b0, 0x2a4a2a, 0xc8a020, 0x0d0d0d, 0x6a1a3a];
/** a sedan, 4.5 m long along +x. Named parts: 'body' */
export function car(parent, color = null, seed = 0, { lightsOn = false, taxi = false } = {}) {
  const g = group(parent, 0, 0, 0, 'car');
  const paintM = solid(color ?? carColors[seed % carColors.length], 0.25, 0.5, { physical: true, clearcoat: 1, clearcoatRoughness: 0.05 });
  // side profile with curved hood, windscreen and boot
  const prof = new THREE.Shape();
  prof.moveTo(-2.24, 0.34); prof.lineTo(2.16, 0.34);
  prof.quadraticCurveTo(2.36, 0.36, 2.34, 0.6); prof.quadraticCurveTo(2.32, 0.8, 2.08, 0.86);
  prof.quadraticCurveTo(1.5, 0.93, 0.95, 0.99); prof.quadraticCurveTo(0.55, 1.22, 0.18, 1.39);
  prof.quadraticCurveTo(-0.5, 1.47, -1.2, 1.41); prof.quadraticCurveTo(-1.7, 1.25, -2.02, 1.04);
  prof.quadraticCurveTo(-2.34, 0.98, -2.36, 0.72); prof.quadraticCurveTo(-2.36, 0.4, -2.24, 0.34);
  const eg = new THREE.ExtrudeGeometry(prof, { depth: 1.62, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.09, bevelSegments: 5, curveSegments: 10 }); eg.translate(0, 0, -0.81);
  // shape it in 3D: tumblehome (roof narrower than the doors) and rounded corners in plan
  const pa = eg.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), y = pa.getY(i); let z = pa.getZ(i);
    const tumble = y > 0.98 ? 1 - Math.min(1, (y - 0.98) / 0.45) * 0.17 : 1;
    const ex = Math.max(0, (Math.abs(x) - 1.7) / 0.66); const corner = 1 - ex * ex * 0.16;
    const sill = y < 0.5 ? 1 - (0.5 - y) * 0.12 : 1;
    pa.setZ(i, z * tumble * corner * sill);
  }
  eg.computeVertexNormals();
  const body = new THREE.Mesh(eg, paintM); body.castShadow = true; body.receiveShadow = true; body.name = 'body'; g.add(body);
  // glass: a slightly inset copy of the greenhouse, pushed out through the paint
  const glassM = solid(0x0b1016, 0.04, 0.7, { physical: true, clearcoat: 1 });
  const gs = new THREE.Shape(); gs.moveTo(0.99, 0.985); gs.quadraticCurveTo(0.57, 1.24, 0.17, 1.41); gs.quadraticCurveTo(-0.5, 1.435, -1.21, 1.43); gs.quadraticCurveTo(-1.73, 1.27, -2.06, 1.04); gs.closePath();
  const gg = new THREE.ExtrudeGeometry(gs, { depth: 1.58, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.008, bevelSegments: 2, curveSegments: 8 }); gg.translate(0, 0.0, -0.79);
  const ga = gg.attributes.position; for (let i = 0; i < ga.count; i++) { const x = ga.getX(i), y = ga.getY(i); const ex = Math.max(0, (Math.abs(x) - 1.7) / 0.66); ga.setZ(i, ga.getZ(i) * (1 - Math.min(1, Math.max(0, y - 0.98) / 0.45) * 0.17) * (1 - ex * ex * 0.16)); } gg.computeVertexNormals();
  g.add(new THREE.Mesh(gg, glassM));
  // B-pillar and door shut-lines
  const lineM = solid(0x050505, 0.6);
  for (const zz of [1, -1]) { const pil = box(0.08, 0.36, 0.02, solid(0x111111, 0.4), -0.45, 1.17, zz * 0.86, g); pil.rotation.x = -zz * 0.32; pil.castShadow = false; for (const lx of [0.9, -0.42, -1.6]) { const l = box(0.012, 0.5, 0.01, lineM, lx, 0.72, zz * 0.985, g); l.castShadow = false; } box(0.16, 0.025, 0.02, solid(0xa8acb0, 0.25, 1), 0.55, 0.86, zz * 0.995, g).castShadow = false; box(0.16, 0.025, 0.02, solid(0xa8acb0, 0.25, 1), -0.75, 0.86, zz * 0.995, g).castShadow = false; }
  // wheels: tyre, 5-spoke alloy, dark arch liner behind
  const tireM = M.rubber, rimM = solid(0xb8bcc0, 0.22, 1);
  const tg = new THREE.TorusGeometry(0.27, 0.075, 10, 28); const tw = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 28, 1, true); tw.rotateX(Math.PI / 2);
  for (const [wx, wz] of [[1.38, 0.8], [1.38, -0.8], [-1.42, 0.8], [-1.42, -0.8]]) {
    const w = group(g, wx, 0.34, wz, 'wheel');
    for (const oz of [-0.07, 0.07]) { const t = new THREE.Mesh(tg, tireM); t.position.z = oz; t.castShadow = true; w.add(t); }
    const tread = new THREE.Mesh(tw, tireM); w.add(tread);
    const face = Math.sign(wz) * 0.1; cyl(0.2, 0.2, 0.03, solid(0x2a2c2e, 0.5, 0.6), 0, 0, face * 0.9, w, 20).rotation.x = Math.PI / 2;
    for (let k = 0; k < 5; k++) { const sp = box(0.2, 0.035, 0.025, rimM, 0, 0, face, w); sp.rotation.z = k / 5 * Math.PI * 2; sp.geometry.translate(0.09, 0, 0); }
    cyl(0.045, 0.045, 0.04, rimM, 0, 0, face * 1.05, w, 12).rotation.x = Math.PI / 2;
    const liner = cyl(0.42, 0.42, 0.3, solid(0x080808, 0.9), wx, 0.36, wz * 0.98, g, 20, { open: true }); liner.rotation.x = Math.PI / 2; liner.castShadow = false;
  }
  // lights, grille, plates
  const hl = lightsOn ? emissive(0xfff4e0, 6) : solid(0xe8eef4, 0.05, 0.5);
  box(0.06, 0.1, 0.36, hl, 2.3, 0.68, 0.6, g); box(0.06, 0.1, 0.36, hl, 2.3, 0.68, -0.6, g);
  const tl = emissive(0xff1a10, lightsOn ? 3 : 0.6); box(0.05, 0.12, 0.4, tl, -2.34, 0.8, 0.58, g); box(0.05, 0.12, 0.4, tl, -2.34, 0.8, -0.58, g);
  box(0.04, 0.16, 0.7, solid(0x111111, 0.6), 2.33, 0.48, 0, g); box(0.02, 0.11, 0.5, solid(0xf0f0e8, 0.5), -2.36, 0.55, 0, g);
  box(0.08, 0.14, 1.94, solid(0x161616, 0.7), 2.28, 0.36, 0, g); box(0.08, 0.14, 1.94, solid(0x161616, 0.7), -2.3, 0.4, 0, g);
  for (const zz of [1.0, -1.0]) { const mr = box(0.12, 0.08, 0.1, paintM, 0.86, 1.04, zz, g); mr.castShadow = false; }
  if (taxi) { box(0.5, 0.14, 0.24, emissive(0xffe080, 1.2), -0.5, 1.53, 0, g); }
  // contact shadow
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 2.1), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.45, depthWrite: false, map: blobTex() })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; g.add(sh);
  return g;
}
let _blob = null;
export function blobTex() { if (_blob) return _blob; _blob = paint(128, 128, (g, W, H) => { const r = g.createRadialGradient(W / 2, H / 2, 4, W / 2, H / 2, W / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.6, 'rgba(255,255,255,.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, W, H); }); _blob.colorSpace = THREE.NoColorSpace; return _blob; }

/** box van / delivery truck, 7 m along +x (cab at +x) */
export function truck(parent, color = 0xe8e6e0) {
  const g = group(parent, 0, 0, 0, 'truck'); const paintM = solid(color, 0.35, 0.3, { physical: true, clearcoat: 0.6 });
  box(4.8, 2.5, 2.3, solid(0xf2f0ea, 0.5), -1.0, 1.85, 0, g); // cargo box
  rbox(1.9, 1.6, 2.2, 0.12, paintM, 2.4, 1.35, 0, g); box(0.05, 0.7, 1.9, solid(0x0e1318, 0.05, 0.6), 3.36, 1.75, 0, g);
  for (const wx of [2.6, -2.2, -2.9]) for (const wz of [1.0, -1.0]) { const w = cyl(0.45, 0.45, 0.3, M.rubber, wx, 0.45, wz, g, 20); w.rotation.x = Math.PI / 2; }
  box(0.04, 0.14, 0.3, emissive(0xff2010, 1.6), -3.42, 0.9, 0.9, g); box(0.04, 0.14, 0.3, emissive(0xff2010, 1.6), -3.42, 0.9, -0.9, g);
  box(0.04, 0.12, 0.3, emissive(0xffffff, 1.4), -3.42, 1.1, 0.9, g).name = 'rev';
  box(6.6, 0.25, 2.1, M.darkMetal, -0.3, 0.55, 0, g);
  const logo = paint(512, 256, (c, W, H) => { c.fillStyle = '#f2f0ea'; c.fillRect(0, 0, W, H); c.fillStyle = '#c0392b'; c.font = 'bold 72px Helvetica'; c.fillText('QUIKSHIP', 40, 130); c.fillStyle = '#333'; c.font = '28px Helvetica'; c.fillText('Same-day delivery', 44, 180); });
  for (const zz of [1.152, -1.152]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.3), new THREE.MeshStandardMaterial({ map: logo, roughness: 0.5 })); p.position.set(-1.0, 1.85, zz); if (zz < 0) p.rotation.y = Math.PI; g.add(p); }
  return g;
}
export function trafficLight(parent, x, z, ry = 0) {
  const g = group(parent, x, 0, z, 'tlight'); g.rotation.y = ry; const pole = solid(0x2a2d30, 0.5, 0.7);
  cyl(0.07, 0.09, 4.2, pole, 0, 2.1, 0, g, 12); const arm = box(3.2, 0.1, 0.1, pole, 1.6, 4.1, 0, g);
  const head = group(g, 2.9, 3.6, 0); box(0.32, 0.95, 0.3, solid(0x1a1c1e, 0.6), 0, 0, 0, head);
  const lamps = [];
  for (const [i, c] of [[0, 0xff2a1a], [1, 0xffb020], [2, 0x20ff70]].map((v, i) => [i, v[1]])) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), new THREE.MeshStandardMaterial({ color: 0x050505, emissive: c, emissiveIntensity: 0 })); l.position.set(0, 0.3 - i * 0.3, 0.16); head.add(l); lamps.push(l); }
  head.rotation.y = Math.PI / 2;
  // pedestrian signal box on the pole
  const ped = group(g, 0, 2.6, 0.12); box(0.3, 0.42, 0.18, solid(0x1a1c1e, 0.6), 0, 0, 0, ped);
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.16), new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xffffff, emissiveIntensity: 0, map: pedTex(true) })); walk.position.set(0, -0.09, 0.091); ped.add(walk);
  const stop = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.16), new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xff5520, emissiveIntensity: 0, map: pedTex(false) })); stop.position.set(0, 0.09, 0.091); ped.add(stop);
  g.userData = { lamps, walk, stop };
  return g;
}
function pedTex(walk) {
  return paint(64, 48, (g, W, H) => { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.font = 'bold 34px Helvetica'; g.textAlign = 'center'; g.fillText(walk ? '🚶' : '✋', W / 2, 38); });
}
export function streetLamp(parent, x, z, ry = 0, on = false) {
  const g = group(parent, x, 0, z); g.rotation.y = ry; const pole = solid(0x33363a, 0.5, 0.7);
  cyl(0.06, 0.1, 7, pole, 0, 3.5, 0, g, 12); box(1.4, 0.08, 0.08, pole, 0.7, 6.95, 0, g);
  box(0.6, 0.12, 0.28, pole, 1.4, 6.9, 0, g); const l = box(0.5, 0.02, 0.22, emissive(0xffe2b0, on ? 8 : 0.3), 1.4, 6.83, 0, g); l.castShadow = false; return g;
}
export function hydrant(parent, x, z) { const g = group(parent, x, 0, z); const r = solid(0xb01e14, 0.45, 0.2); cyl(0.12, 0.14, 0.6, r, 0, 0.3, 0, g, 16); sph(0.13, r, 0, 0.62, 0, g, 14); const n = cyl(0.05, 0.05, 0.36, r, 0, 0.42, 0, g, 10); n.rotation.z = Math.PI / 2; return g; }
export function bench(parent, x, z, ry = 0) { const g = group(parent, x, 0, z); g.rotation.y = ry; const w = mat('wood', { color: 0x7a5434 }); const iron = solid(0x1e2022, 0.5, 0.7); for (let i = 0; i < 4; i++) box(1.8, 0.03, 0.09, w, 0, 0.45, -0.18 + i * 0.12, g); for (let i = 0; i < 3; i++) box(1.8, 0.09, 0.03, w, 0, 0.62 + i * 0.12, -0.24, g); for (const sx of [-0.8, 0.8]) { box(0.05, 0.45, 0.5, iron, sx, 0.225, 0, g); box(0.05, 0.4, 0.05, iron, sx, 0.75, -0.25, g); } return g; }
export function trashCan(parent, x, z) { const g = group(parent, x, 0, z); cyl(0.28, 0.25, 0.95, solid(0x2f4030, 0.5, 0.5), 0, 0.475, 0, g, 18); cyl(0.3, 0.3, 0.06, solid(0x2a2a2a, 0.5, 0.6), 0, 0.98, 0, g, 18); return g; }
export function cone(parent, x, z) { const g = group(parent, x, 0, z); cyl(0.02, 0.17, 0.7, solid(0xff5a10, 0.5), 0, 0.37, 0, g, 16); cyl(0.11, 0.135, 0.12, solid(0xf4f4f0, 0.4), 0, 0.3, 0, g, 16); box(0.4, 0.03, 0.4, solid(0xff5a10, 0.5), 0, 0.015, 0, g); return g; }
let _leaf = null;
function leafTex() {
  if (_leaf) return _leaf;
  _leaf = paint(256, 256, (g, W, H) => {
    g.clearRect(0, 0, W, H); let k = 11; const r = () => (k = (k * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < 220; i++) {
      const x = W / 2 + (r() - 0.5) * W * 0.85 * Math.sqrt(r()) * 1.2, y = H / 2 + (r() - 0.5) * H * 0.85 * Math.sqrt(r()) * 1.2, a = r() * 6.28, l = 10 + r() * 14;
      const sh = 0.7 + r() * 0.5; g.fillStyle = `rgb(${(48 + r() * 40) * sh | 0},${(78 + r() * 50) * sh | 0},${(26 + r() * 20) * sh | 0})`;
      g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, l, l * 0.42, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(30,50,15,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke(); g.restore();
    }
  });
  return _leaf;
}
/** street tree: bark trunk with branches and clusters of leaf cards */
export function tree(parent, x, z, s = 1) {
  const g = group(parent, x, 0, z); const bark = mat('rust', { color: 0x6a5a4a, metalness: 0 });
  const trunk = cyl(0.1 * s, 0.17 * s, 3.4 * s, solid(0x4a3c30, 0.95), 0, 1.7 * s, 0, g, 10);
  let k = Math.floor(Math.abs(x * 13 + z * 7)) % 1000 + 1; const r = () => (k = (k * 9301 + 49297) % 233280) / 233280;
  const lm = new THREE.MeshStandardMaterial({ map: leafTex(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 });
  const geo = new THREE.PlaneGeometry(1.5 * s, 1.5 * s);
  for (let b = 0; b < 5; b++) { const br = cyl(0.03 * s, 0.06 * s, 1.6 * s, solid(0x4a3c30, 0.95), 0, 0, 0, g, 6); const a = b / 5 * 6.28 + r(); br.position.set(Math.cos(a) * 0.45 * s, (3.0 + r() * 0.5) * s, Math.sin(a) * 0.45 * s); br.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7); }
  for (let i = 0; i < 46; i++) {
    const m = new THREE.Mesh(geo, lm); const a = r() * 6.28, rr = Math.sqrt(r()) * 1.6 * s, h = (3.0 + r() * 2.4) * s;
    m.position.set(Math.cos(a) * rr, h - Math.max(0, rr - 1.1 * s) * 0.6, Math.sin(a) * rr); m.rotation.set(r() * 3, r() * 3, r() * 3); m.castShadow = true; m.receiveShadow = true; g.add(m);
  }
  return g;
}
/** window AC unit (named 'ac'), origin at its bottom centre */
export function acUnit(parent) { const g = group(parent, 0, 0, 0, 'ac'); box(0.7, 0.45, 0.6, solid(0xd8d6ce, 0.5, 0.2), 0, 0.225, 0, g); for (let i = 0; i < 8; i++) box(0.6, 0.012, 0.01, M.darkMetal, 0, 0.06 + i * 0.045, 0.305, g); return g; }
/** upright piano (named 'piano'), origin at its bottom centre, 1.5 m wide */
export function piano(parent) {
  const g = group(parent, 0, 0, 0, 'piano'); const pm = solid(0x0a0a0a, 0.12, 0.1, { physical: true, clearcoat: 1 });
  box(1.5, 1.25, 0.6, pm, 0, 0.75, 0, g); box(1.5, 0.08, 0.3, pm, 0, 0.75, 0.42, g);
  box(1.3, 0.02, 0.15, solid(0xf8f6ee, 0.3), 0, 0.8, 0.36, g); for (let i = 0; i < 36; i++) if ([1, 3, 6, 8, 10].includes(i % 12)) box(0.018, 0.02, 0.09, M.black, -0.62 + i * 0.036, 0.815, 0.33, g);
  for (const sx of [-0.68, 0.68]) box(0.08, 0.3, 0.1, pm, sx, 0.15, 0.35, g);
  // straps + rope
  box(1.52, 0.06, 0.62, solid(0x2a3a5a, 0.9), 0, 0.5, 0, g); box(0.06, 1.3, 0.62, solid(0x2a3a5a, 0.9), -0.4, 0.75, 0, g); box(0.06, 1.3, 0.62, solid(0x2a3a5a, 0.9), 0.4, 0.75, 0, g);
  return g;
}
export function scaffold(parent, x0, x1, z0, z1, h) {
  const g = group(parent); const p = solid(0x8a8f96, 0.4, 0.9);
  for (let x = x0; x <= x1 + 0.01; x += 2) for (const z of [z0, z1]) cyl(0.024, 0.024, h, p, x, h / 2, z, g, 8);
  for (let y = 2; y <= h; y += 2) { for (const z of [z0, z1]) { const r = cyl(0.024, 0.024, x1 - x0, p, (x0 + x1) / 2, y, z, g, 8); r.rotation.z = Math.PI / 2; } for (let x = x0; x <= x1 + 0.01; x += 2) { const r = cyl(0.024, 0.024, z1 - z0, p, x, y, (z0 + z1) / 2, g, 8); r.rotation.x = Math.PI / 2; } box(x1 - x0, 0.04, z1 - z0, mat('wood', { color: 0x9a7a50 }), (x0 + x1) / 2, y + 0.02, (z0 + z1) / 2, g); }
  return g;
}
/** steel I-beam (named 'beam') along x, origin at centre */
export function ibeam(parent, len = 6) { const g = group(parent, 0, 0, 0, 'beam'); const m = mat('rust'); box(len, 0.03, 0.3, m, 0, 0.165, 0, g); box(len, 0.03, 0.3, m, 0, -0.165, 0, g); box(len, 0.3, 0.025, m, 0, 0, 0, g); return g; }
export function manhole(parent, x, z, open = false) { const g = group(parent, x, 0, z); const iron = solid(0x2b2a28, 0.6, 0.8); const c = cyl(0.36, 0.36, 0.04, iron, 0, 0.02, 0, g, 28); c.name = 'cover'; for (let i = -3; i <= 3; i++) box(0.6 * Math.cos(Math.asin(Math.abs(i) / 4)), 0.006, 0.02, solid(0x1e1d1c, 0.6, 0.8), 0, 0.043, i * 0.08, c); return g; }
/** utility pole with crossarm */
export function pole(parent, x, z, h = 10) { const g = group(parent, x, 0, z); cyl(0.13, 0.17, h, solid(0x4a3a2a, 0.95), 0, h / 2, 0, g, 10); box(2.2, 0.12, 0.12, solid(0x4a3a2a, 0.95), 0, h - 0.6, 0, g); for (const sx of [-0.9, 0, 0.9]) cyl(0.04, 0.05, 0.14, solid(0x6a8a6a, 0.3), sx, h - 0.47, 0, g, 8); return g; }

// ============================== SUBWAY ==============================
/** subway car 18 m long along +x, floor at y=0 at platform height. Named 'train' */
export function subwayCar(parent, front = false, lightsOn = true) {
  const g = group(parent, 0, 0, 0, 'traincar'); const L = 18, W = 2.9, H = 3.2;
  const steel = solid(0xa8acb0, 0.3, 0.9);
  const s = new THREE.Shape(); s.moveTo(-W / 2, -0.95); s.lineTo(W / 2, -0.95); s.lineTo(W / 2, H - 1.4); s.quadraticCurveTo(W / 2, H - 0.95, W / 2 - 0.5, H - 0.92); s.lineTo(-W / 2 + 0.5, H - 0.92); s.quadraticCurveTo(-W / 2, H - 0.95, -W / 2, H - 1.4); s.closePath();
  const eg = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false }); eg.rotateY(Math.PI / 2); eg.translate(-L / 2, 0, 0);
  const shell = new THREE.Mesh(eg, steel); shell.castShadow = true; shell.receiveShadow = true; g.add(shell);
  const winM = lightsOn ? solid(0xfff6e0, 0.1, 0, { emissive: 0xfff0d0, emissiveIntensity: 1.4 }) : solid(0x101418, 0.05, 0.5);
  for (const zz of [W / 2 + 0.005, -W / 2 - 0.005]) {
    for (let i = 0; i < 6; i++) { const xx = -L / 2 + 1.6 + i * 3; const w = box(1.3, 0.8, 0.01, winM, xx + 0.9, 1.25, zz, g); w.castShadow = false; }
    for (let i = 0; i < 4; i++) { const xx = -L / 2 + 2.2 + i * 4.5; box(1.3, 1.95, 0.012, solid(0x8a8e92, 0.35, 0.9), xx, 0.98, zz * 1.001, g); box(0.5, 0.6, 0.014, winM, xx - 0.32, 1.35, zz * 1.002, g); box(0.5, 0.6, 0.014, winM, xx + 0.32, 1.35, zz * 1.002, g); }
    box(L, 0.12, 0.012, solid(0x1b5fb0, 0.4), 0, 0.15, zz * 1.003, g); box(L, 0.06, 0.012, solid(0x1b5fb0, 0.4), 0, 2.0, zz * 1.003, g);
  }
  // undercarriage + wheels
  box(L - 2, 0.7, W - 0.5, M.darkMetal, 0, -1.2, 0, g);
  for (const bx of [-L / 2 + 2.5, L / 2 - 2.5]) for (const o of [-0.9, 0.9]) for (const zz of [-0.72, 0.72]) { const w = cyl(0.42, 0.42, 0.12, M.darkMetal, bx + o, -1.37, zz, g, 16); w.rotation.x = Math.PI / 2; }
  if (front) {
    box(0.05, 2.9, W - 0.1, solid(0x1a1c1e, 0.4, 0.3), L / 2 + 0.03, 0.5, 0, g);
    box(0.06, 0.9, 1.0, solid(0x0b0f14, 0.05, 0.6), L / 2 + 0.06, 1.3, 0, g);
    for (const zz of [-0.95, 0.95]) { const hl = sph(0.13, emissive(0xffffff, 12), L / 2 + 0.05, -0.2, zz, g, 12); hl.castShadow = false; }
    const sign = paint(256, 64, (c, W2, H2) => { c.fillStyle = '#050505'; c.fillRect(0, 0, W2, H2); c.fillStyle = '#ffb030'; c.font = 'bold 40px Helvetica'; c.textAlign = 'center'; c.fillText('4  EXPRESS', W2 / 2, 46); });
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.25), new THREE.MeshStandardMaterial({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 1.5 })); sm.rotation.y = Math.PI / 2; sm.position.set(L / 2 + 0.065, 2.0, 0); g.add(sm);
  }
  return g;
}

/** stairs from (x,z) going up along +dir; returns the group. n steps of rise r, run t, width w */
export function stairs(parent, x, y, z, n, rise, run, w, m, dirX = 1) {
  const g = group(parent); for (let i = 0; i < n; i++) box(run * (n - i), rise, w, m, x + dirX * (run * i + run * (n - i) / 2), y + rise * (i + 0.5), z, g); return g;
}
export { tex };
