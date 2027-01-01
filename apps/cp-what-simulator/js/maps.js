// What-simulator — the five maps. Each one is built from Poly Haven scans (CC0) and plain boxes with real
// textures, has its own locals, loose things to slap, a song, and six silly tasks.
import * as THREE from 'three';
import { texCanvas, sign } from './world.js';
import { boxGeo, cylGeo, roundBoxGeo } from './assets.js';

const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const SKIN = [0xffffff, 0xf0d0b8, 0xd8a880, 0xa87050, 0x7a4a30];
const outfit = (top, bottom, shoes = 0x222222, hat = top, skin = pick(SKIN)) => ({ Outfit_Top: top, Outfit_Bottom: bottom, Outfit_Footwear: shoes, Headwear: hat, Body: skin, Head: skin });

// ---------- small shared builders ----------
function mesh(geo, mat, x = 0, y = 0, z = 0, shadow = true) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; return m; }
const labelCache = new Map();
function label(text, bg, fg = '#fff', sub = '') {
  const k = text + bg + fg + sub;
  if (labelCache.has(k)) return labelCache.get(k);
  const t = texCanvas(256, 384, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, bg); gr.addColorStop(1, shade(bg, -40)); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.arc(W * 0.7, H * 0.62, 90, 0, 7); g.fill();
    g.fillStyle = fg; g.textAlign = 'center'; g.font = 'bold 54px Helvetica';
    const words = text.split(' '); words.forEach((w, i) => g.fillText(w, W / 2, 90 + i * 58));
    g.font = '24px Helvetica'; g.fillText(sub, W / 2, H - 40);
    g.fillStyle = '#fff'; g.fillRect(24, H - 100, 70, 40); g.fillStyle = '#000'; for (let i = 0; i < 14; i++) g.fillRect(28 + i * 4.6, H - 96, i % 3 ? 2 : 3, 32);
  });
  const side = new THREE.MeshStandardMaterial({ color: new THREE.Color(bg), roughness: 0.55 });
  const front = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 });
  const mats = [side, side, side, side, front, front];
  labelCache.set(k, mats); return mats;
}
function shade(hex, d) { const n = parseInt(hex.slice(1), 16); const c = x => Math.max(0, Math.min(255, x + d)); return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`; }
function stripes(colors, n = 8, vertical = false, size = 512) {
  return texCanvas(size, size, (g, W, H) => { for (let i = 0; i < n; i++) { g.fillStyle = colors[i % colors.length]; if (vertical) g.fillRect(i * W / n, 0, W / n + 1, H); else g.fillRect(0, i * H / n, W, H / n + 1); } });
}
function noiseTex(base, spots, n = 2000, size = 256) {
  return texCanvas(size, size, (g, W, H) => { g.fillStyle = base; g.fillRect(0, 0, W, H); for (let i = 0; i < n; i++) { g.fillStyle = pick(spots); g.globalAlpha = Math.random() * 0.5; g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 3, 1 + Math.random() * 3); } g.globalAlpha = 1; });
}

// a box-shaped product (cereal, crackers…) with a printed front
const BRANDS = [
  ['WHAT-OS', '#d23b2a', 'cereal'], ['HUH? HOOPS', '#e8a71c', 'cereal'], ['CONFUSED FLAKES', '#2d6fb7', 'cereal'], ['UH-OH OATS', '#7b4a2a', 'oats'],
  ['EXTRA NORMAL CRISPS', '#1f9a4a', 'crisps'], ['BEANS?', '#9a2b5f', 'probably beans'], ['MYSTERY RICE', '#c9c3b3', 'rice'], ['GARY GRAVY', '#5b3a1e', 'gravy'],
  ['NOT CRACKERS', '#f0d046', 'crackers'], ['SOUP (HOT)', '#c4441c', 'soup'], ['WAFFLE-ISH', '#e07b39', 'frozen'], ['PASTA SHAPES', '#3f7f3a', 'shapes'],
];
function productBox(i, s = 1) {
  const [name, bg] = BRANDS[i % BRANDS.length];
  const w = rand(0.16, 0.24) * s, h = rand(0.22, 0.32) * s, d = rand(0.06, 0.1) * s;
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), label(name, bg, '#fff', BRANDS[i % BRANDS.length][2]));
  m.position.y = h / 2; const g = new THREE.Group(); g.add(m); return g;
}
function can(color, txt) {
  const g = new THREE.Group();
  const t = texCanvas(256, 128, (c, W, H) => { c.fillStyle = color; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.font = 'bold 34px Helvetica'; c.textAlign = 'center'; c.fillText(txt, W / 2, H / 2 + 12); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, 0, W, 10); c.fillRect(0, H - 10, W, 10); });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.11, 18), [new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0.3 }), new THREE.MeshStandardMaterial({ color: 0xcfd2d6, metalness: 1, roughness: 0.3 }), new THREE.MeshStandardMaterial({ color: 0xcfd2d6, metalness: 1, roughness: 0.3 })]);
  body.position.y = 0.055; g.add(body); return g;
}
function bottle(color) {
  const g = new THREE.Group();
  const glass = new THREE.MeshPhysicalMaterial({ color, roughness: 0.08, metalness: 0, transmission: 0.6, thickness: 0.02, transparent: true, opacity: 0.85 });
  const b = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.035, 0], [0.037, 0.005], [0.037, 0.17], [0.03, 0.2], [0.013, 0.23], [0.013, 0.28], [0, 0.28]].map(p => new THREE.Vector2(p[0], p[1])), 16), glass);
  g.add(b); return g;
}
function chair(fabric) {   // office chair on castors
  const g = new THREE.Group(), black = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.6 }), chrome = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 1, roughness: 0.25 });
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, leg = mesh(new THREE.BoxGeometry(0.05, 0.04, 0.33), black, Math.sin(a) * 0.16, 0.07, Math.cos(a) * 0.16); leg.rotation.y = a; g.add(leg); g.add(mesh(new THREE.SphereGeometry(0.03, 8, 6), black, Math.sin(a) * 0.32, 0.03, Math.cos(a) * 0.32)); }
  g.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 10), chrome, 0, 0.27, 0));
  g.add(mesh(roundBoxGeo(0.5, 0.08, 0.48, 1, 0.03), fabric, 0, 0.48, 0));
  g.add(mesh(roundBoxGeo(0.46, 0.55, 0.06, 1, 0.03), fabric, 0, 0.82, -0.24));
  g.add(mesh(new THREE.BoxGeometry(0.04, 0.3, 0.04), black, 0, 0.62, -0.24));
  return g;
}
function trolley() {
  const g = new THREE.Group();
  const wire = texCanvas(128, 128, (c, W, H) => { c.clearRect(0, 0, W, H); c.strokeStyle = '#ddd'; c.lineWidth = 6; for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(i * 16, 0); c.lineTo(i * 16, H); c.stroke(); c.beginPath(); c.moveTo(0, i * 16); c.lineTo(W, i * 16); c.stroke(); } });
  wire.colorSpace = THREE.NoColorSpace; wire.wrapS = wire.wrapT = THREE.RepeatWrapping; wire.repeat.set(3, 2);
  const mw = new THREE.MeshStandardMaterial({ color: 0xd9dcdf, metalness: 0.9, roughness: 0.3, alphaMap: wire, alphaTest: 0.5, side: THREE.DoubleSide });
  const red = new THREE.MeshStandardMaterial({ color: 0xc8202a, roughness: 0.4 }), dark = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.7 });
  const basket = mesh(new THREE.BoxGeometry(0.55, 0.42, 0.85, 1, 1, 1), mw, 0, 0.72, 0); g.add(basket);
  g.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8).rotateZ(Math.PI / 2), red, 0, 1.0, -0.5));
  for (const sx of [-1, 1]) { g.add(mesh(new THREE.BoxGeometry(0.03, 0.03, 0.9), mw, sx * 0.24, 0.12, 0)); g.add(mesh(new THREE.BoxGeometry(0.03, 0.5, 0.03), mw, sx * 0.25, 0.75, -0.45)); for (const sz of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 12).rotateZ(Math.PI / 2), dark, sx * 0.24, 0.05, sz * 0.38)); }
  return g;
}
function cooler() {
  const g = new THREE.Group();
  g.add(mesh(roundBoxGeo(0.34, 0.95, 0.34, 1, 0.03), new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.4 }), 0, 0.475, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.42, 20), new THREE.MeshPhysicalMaterial({ color: 0x5aa7e8, roughness: 0.05, transmission: 0.5, thickness: 0.1, transparent: true, opacity: 0.8 }), 0, 1.16, 0));
  g.add(mesh(new THREE.BoxGeometry(0.06, 0.05, 0.05), new THREE.MeshStandardMaterial({ color: 0x2255cc }), -0.06, 0.78, 0.18));
  g.add(mesh(new THREE.BoxGeometry(0.06, 0.05, 0.05), new THREE.MeshStandardMaterial({ color: 0xcc2222 }), 0.06, 0.78, 0.18));
  return g;
}
function mug(color) { const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color, roughness: 0.25 }); g.add(mesh(new THREE.CylinderGeometry(0.042, 0.04, 0.1, 18), m, 0, 0.05, 0)); const h = mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 12, Math.PI), m, 0.045, 0.05, 0); h.rotation.z = -Math.PI / 2; g.add(h); return g; }
function beachBall() {
  const t = stripes(['#e8322b', '#ffffff', '#2a6fdb', '#ffffff', '#f5c518', '#ffffff'], 6, true);
  const g = new THREE.Group(); g.add(mesh(new THREE.SphereGeometry(0.22, 32, 20), new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.1 }), 0, 0.22, 0)); return g;
}
function sandcastle(sand) {
  const g = new THREE.Group();
  g.add(mesh(cylGeo(0.42, 0.28, 0.5, 20, 0.36), sand, 0, 0.14, 0));
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4; g.add(mesh(cylGeo(0.09, 0.32, 0.5, 10, 0.08), sand, Math.sin(a) * 0.26, 0.42, Math.cos(a) * 0.26)); g.add(mesh(new THREE.ConeGeometry(0.1, 0.12, 10), sand, Math.sin(a) * 0.26, 0.64, Math.cos(a) * 0.26)); }
  g.add(mesh(cylGeo(0.15, 0.5, 0.5, 14, 0.13), sand, 0, 0.5, 0)); g.add(mesh(new THREE.ConeGeometry(0.16, 0.2, 14), sand, 0, 0.85, 0));
  return g;
}
function umbrella(cols) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.3, 8), new THREE.MeshStandardMaterial({ color: 0xeeeeee, metalness: 0.6, roughness: 0.3 }), 0, 1.15, 0));
  const t = stripes(cols, 12, true);
  const c = mesh(new THREE.ConeGeometry(1.25, 0.45, 24, 1, true), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.8 }), 0, 2.15, 0); g.add(c);
  return g;
}
function towel(cols) { const t = stripes(cols, 7, false, 256); return mesh(new THREE.BoxGeometry(0.9, 0.01, 1.8), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }), 0, 0.006, 0, false); }
function gnomeSign(txt) { return sign(txt, { w: 1.4, h: 0.5, bg: '#f7f3e8', font: 'bold 120px Georgia' }); }
function rockGeo(r) {
  const g = new THREE.IcosahedronGeometry(r, 2), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + (Math.sin(v.x * 9.1) * Math.cos(v.z * 7.3) + Math.sin(v.y * 11.7)) * 0.12; v.multiplyScalar(k); v.y *= 0.7; p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}

// ---------- the maps ----------
export const MAPS = [
  // ===================================================================== 1
  {
    id: 'backyard', name: 'The Backyard', sub: 'Dave is grilling. Not for long.', env: 'studio_garden', bgBlur: 0.6, exposure: 1.0,
    sun: { color: 0xfff1dd, intensity: 3.2 }, hemi: 0.25, fog: [0xbfc8cf, 0.0015], grass: true,
    async build({ W, PR, M, S, P, npcs }) {
      W.bounds = { x0: -32, x1: 32, z0: -30, z1: 32 }; W.playerBounds = { x0: -19.6, x1: 19.6, z0: -13.6, z1: 19.6 };
      W.surface = (x, z, box) => box ? (box.surf || 'wood') : 'grass';
      const grass = S('leafy_grass', { tile: 2.5, ns: 1.2, color: 0x7d9a58 }), brick = S('red_brick_03', { tile: 2.5 }), plank = S('weathered_planks', { tile: 2 }), roof = S('clay_roof_tiles', { tile: 2.5 }), deck = S('wood_planks', { tile: 2 }), conc = S('brushed_concrete', { tile: 3 });
      const g = mesh(boxGeo(400, 0.1, 400, 2.5), grass, 0, -0.05, 0, false); W.add(g);
      // the house
      W.box(-16, 0, -24, 10, 6, -14, brick, { surf: 'stone' });
      const glass = new THREE.MeshPhysicalMaterial({ color: 0x223040, roughness: 0.05, metalness: 0.2, clearcoat: 1 });
      for (const x of [-12, -7, 4]) { W.add(mesh(new THREE.BoxGeometry(2, 1.4, 0.05), glass, x, 2.4, -13.97)); W.add(mesh(new THREE.BoxGeometry(2.2, 0.12, 0.2), P({ color: 0xf2f0ea, rough: 0.5 }), x, 1.62, -13.9)); }
      W.add(mesh(new THREE.BoxGeometry(1.6, 2.3, 0.06), P({ color: 0x6b4428, rough: 0.6 }), -2, 1.15, -13.97));
      for (const sx of [-1, 1]) { const r = mesh(boxGeo(27, 0.2, 6.2, 2.5), roof, -3, 7.4, -19 + sx * 2.6); r.rotation.x = sx * 0.55; W.add(r); }
      W.add(mesh(boxGeo(27, 2.3, 0.3, 2.5), brick, -3, 7.0, -19));
      W.prop(await M('exterior_aircon_unit'), 7.5, -13.6, { yaw: 0 });
      // the deck
      W.box(-11, 0, -14, 5, 0.3, -9.5, deck, { surf: 'wood' });
      W.prop(await M('painted_wooden_bench'), -7, -13.3);
      // fence all round
      const fence = (x0, z0, x1, z1) => W.box(x0, 0, z0, x1, 1.3, z1, plank, { surf: 'wood' });
      fence(-20.1, -14, -19.9, 20); fence(19.9, -14, 20.1, 20); fence(-20.1, 19.9, 20.1, 20.1);
      // trampoline
      { const tx = 9, tz = 7, R = 1.8;
        const mat = mesh(new THREE.CylinderGeometry(R - 0.15, R - 0.15, 0.02, 40), P({ color: 0x111111, rough: 0.9 }), tx, 0.9, tz); W.add(mat);
        const pad = mesh(new THREE.TorusGeometry(R, 0.12, 10, 40), P({ color: 0x1f6fd1, rough: 0.6 }), tx, 0.92, tz); pad.rotation.x = Math.PI / 2; W.add(pad);
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; W.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.92, 8), P({ color: 0x777777, metal: 0.8, rough: 0.4 }), tx + Math.sin(a) * R, 0.46, tz + Math.cos(a) * R)); }
        W.box(tx - 1.3, 0.5, tz - 1.3, tx + 1.3, 0.92, tz + 1.3, null, { bounce: 9.5, surf: 'tramp' });
        W.zones.tramp = { x0: tx - 1.6, x1: tx + 1.6, z0: tz - 1.6, z1: tz + 1.6 };
      }
      // paddling pool
      { const px = -9, pz = 7, R = 1.7;
        const wall = mesh(new THREE.CylinderGeometry(R, R, 0.38, 40, 1, true), P({ color: 0x3aa0e8, rough: 0.35, side: THREE.DoubleSide }), px, 0.19, pz); W.add(wall);
        const rim = mesh(new THREE.TorusGeometry(R, 0.09, 10, 40), P({ color: 0x2a7fd0, rough: 0.3 }), px, 0.38, pz); rim.rotation.x = Math.PI / 2; W.add(rim);
        const wat = mesh(new THREE.CircleGeometry(R - 0.02, 40), new THREE.MeshPhysicalMaterial({ color: 0x5fc0e8, roughness: 0.02, transmission: 0.4, transparent: true, opacity: 0.75 }), px, 0.3, pz, false); wat.rotation.x = -Math.PI / 2; W.add(wat);
        W.zones.pool = { x0: px - R, x1: px + R, z0: pz - R, z1: pz + R };
        W.puddles = [{ x: px, z: pz, r: R }];
      }
      // barbecue
      { const bx = -3, bz = -6;
        const bbq = new THREE.Group(), blk = P({ color: 0x1a1a1a, metal: 0.5, rough: 0.45 });
        bbq.add(mesh(roundBoxGeo(1.2, 0.45, 0.6, 1, 0.05), blk, 0, 0.95, 0)); bbq.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.2, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), blk, 0, 1.18, 0));
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) bbq.add(mesh(new THREE.BoxGeometry(0.05, 0.75, 0.05), blk, sx * 0.55, 0.37, sz * 0.25));
        bbq.position.set(bx, 0, bz); W.add(bbq); W.box(bx - 0.65, 0, bz - 0.32, bx + 0.65, 1.2, bz + 0.32, null, { surf: 'metal' });
        W.smoke = { x: bx, y: 1.3, z: bz };
      }
      // garden shed + crates to climb it
      W.box(12, 0, -13, 17, 2.6, -9, plank, { surf: 'wood' });
      W.add(mesh(boxGeo(5.6, 0.12, 4.6, 2), roof, 14.5, 2.66, -11));
      W.add(mesh(new THREE.BoxGeometry(1.0, 1.9, 0.05), P({ color: 0x4a5a3a, rough: 0.7 }), 14.5, 0.95, -8.97));
      W.zones.shedRoof = { x0: 12, x1: 17, z0: -13, z1: -9, y0: 2.4 };
      const crate = await M('wooden_crate_01');
      W.prop(crate, 10.2, -8.0, { s: 1.25 }); W.prop(crate, 11.5, -9.6, { s: 1.25, y: 0 }); W.prop(crate, 11.5, -9.6, { s: 1.25, y: 0.44 }); W.prop(crate, 11.5, -9.6, { s: 1.25, y: 0.88 }); W.prop(crate, 11.5, -9.6, { s: 1.25, y: 1.32 });
      W.prop(crate, 10.2, -8.0, { s: 1.25, y: 0.44 });
      // planters along the back fence
      const plant = await M('potted_plant_02'), box = S('wood_planks', { tile: 1.5, color: 0x8a6a4a });
      for (const x of [-16, -10, 3, 12]) { W.box(x - 2, 0, 18.8, x + 2, 0.5, 19.8, box, { surf: 'wood' }); for (const dx of [-1.3, 0, 1.3]) W.prop(plant, x + dx, 19.3, { y: 0.5, s: 1.3, solid: false, yaw: dx }); }
      W.prop(await M('tree_stump_01'), 16, 14, { s: 1 });
      // loose things
      const gnome = await M('garden_gnome');
      for (const [x, z] of [[-14, 12], [-12, 14], [5, 15], [16, 2], [-16, -2], [0, 10]]) PR.add(gnome, { x, z, yaw: rand(-1, 1), sound: 'ceramic', density: 250, name: 'gnome', tag: 'gnome' });
      for (const [x, z] of [[2, 3], [-5, 13]]) PR.add(await M('football'), { x, z, round: true, bounce: 0.6, density: 60, sound: 'rubber', float: true });
      PR.add(await M('american_football'), { x: 6, z: 1, sound: 'rubber', bounce: 0.5, density: 80 });
      for (let i = 0; i < 4; i++) PR.add(await M('baseball_01'), { x: rand(-6, 6), z: rand(0, 12), round: true, bounce: 0.5, density: 600, sound: 'soft' });
      PR.add(await M('watering_can_metal_01'), { x: -14, z: -9, sound: 'metal', density: 200 });
      PR.add(await M('wooden_bucket_01'), { x: -13, z: -8.5, sound: 'wood', density: 200 });
      PR.add(await M('metal_trash_can'), { x: 9, z: -12.8, sound: 'metal', density: 120 });
      PR.add(await M('old_tyre'), { x: 16, z: 8, sound: 'rubber', density: 300, yaw: 1 });
      PR.add(await M('rubber_boots'), { x: -1, z: -12.6, y: 0.3, sound: 'rubber', density: 300 });
      PR.add(await M('garden_sprinkler_01'), { x: -2, z: 4, sound: 'metal', density: 300 });
      for (const [x, z] of [[-15, -10], [-10.5, -10], [3.5, -10]]) PR.add(await M('planter_pot_clay'), { x, z, y: 0.3, sound: 'ceramic', density: 900, fit: 0.5 });
      PR.add(await M('potted_plant_02'), { x: 0.5, z: -10.2, y: 0.3, sound: 'ceramic', density: 150 });
      for (const [x, z] of [[-17, 4], [17, 17]]) PR.add(crate, { x, z, sound: 'wood', density: 250 });
      // locals
      npcs.push({ name: 'Dave', x: -3, z: -4.8, yaw: Math.PI, role: 'stand', idle: 'fold', outfit: outfit(0xd94a3a, 0x3a4a5a, 0x332211, 0x333333), hat: false, home: true, tag: 'dave' });
      npcs.push({ name: 'Linda', x: -8, z: 0, role: 'wander', area: { x0: -17, x1: 4, z0: -8, z1: 16 }, outfit: outfit(0x8fc1a9, 0xd9d3c4, 0xeeeeee, 0xb0a080), hat: true, phone: true });
      npcs.push({ name: 'Mailman Steve', x: 10, z: 14, role: 'wander', area: { x0: -2, x1: 18, z0: -6, z1: 18 }, outfit: outfit(0x3b5c8a, 0x2a3442, 0x111111, 0x22334a), hat: true });
      W.grassAt = (x, z) => {
        if (W.inZone('pool', { x, z, y: 0 }, 0.1)) return 0;
        for (const b of W.boxes) if (b.y0 < 0.3 && x > b.x0 - 0.05 && x < b.x1 + 0.05 && z > b.z0 - 0.05 && z < b.z1 + 0.05 && !b.bounce) return 0;
        return z > 19.8 || Math.abs(x) > 19.8 ? 0 : 1;
      };
      return { spawn: { x: 2, z: -6, yaw: 0 } };
    },
    tasks: [
      { id: 'bounce', text: 'Bounce 6 m high on the trampoline', check: (e, d, G) => e === 'air' && d.from === 'tramp' && d.h >= 6 },
      { id: 'gnome', text: 'Yeet a garden gnome over the fence', check: (e, d, G) => e === 'tick' && G.props.some(p => p.tag === 'gnome' && (Math.abs(p.pos.x) > 20.3 || p.pos.z > 20.3)) },
      { id: 'pool', text: 'Flop into the paddling pool', check: (e, d, G) => e === 'flopLand' && G.W.inZone('pool', G.pos) },
      { id: 'dave', text: 'Slap Dave away from his barbecue', check: (e, d) => e === 'slapNpc' && d.npc.tag === 'dave' },
      { id: 'bobble', text: 'Become a bobblehead (head 2× or more)', check: (e, d, G) => e === 'tick' && G.body.head >= 2 },
      { id: 'shed', text: 'Dance on the shed roof', check: (e, d, G) => e === 'tick' && G.dancing && G.W.inZone('shedRoof', G.pos) },
    ],
  },
  // ===================================================================== 2
  {
    id: 'market', name: 'Mega Mart', sub: 'Clean-up on every aisle.', env: 'storeroom', indoor: true, exposure: 1.0,
    sun: { color: 0xffffff, intensity: 1.6, dir: [0.25, 1, 0.15] }, hemi: 1.1, fog: [0xd9dde0, 0.004],
    async build({ W, PR, M, S, P, npcs, scene }) {
      W.bounds = { x0: -18, x1: 18, z0: -24, z1: 16 }; W.playerBounds = W.bounds;
      W.surface = (x, z, box) => box ? (box.surf || 'metal') : 'tile';
      const tile = S('long_white_tiles', { tile: 2.4, rough: 0.5 }), wall = P({ color: 0xece9e1, rough: 0.85 });
      W.add(mesh(boxGeo(36, 0.1, 40, 2.4), tile, 0, -0.05, -4, false));
      W.roof = 5;
      W.box(-18.5, 0, -24.5, 18.5, 5, -24, wall, { surf: 'stone' }); W.box(-18.5, 0, 16, 18.5, 5, 16.5, wall, { surf: 'stone' });
      W.box(-18.5, 0, -24.5, -18, 5, 16.5, wall, { surf: 'stone' }); W.box(18, 0, -24.5, 18.5, 5, 16.5, wall, { surf: 'stone' });
      const ceil = mesh(new THREE.PlaneGeometry(37, 41), P({ color: 0xe9e9e6, rough: 0.9 }), 0, 5, -4, false); ceil.rotation.x = Math.PI / 2; W.add(ceil);
      const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfffbf0, emissiveIntensity: 2.2 });
      for (let x = -14; x <= 14; x += 7) for (let z = -21; z <= 13; z += 4.5) W.add(mesh(new THREE.BoxGeometry(0.4, 0.05, 2.4), lamp, x, 4.97, z, false));
      // big sign
      const s1 = sign('MEGA MART', { w: 8, h: 1.2, bg: '#d4202b', fg: '#fff', font: 'bold 150px Helvetica' }); s1.position.set(0, 4.1, -23.95); W.add(s1);
      // aisles: double-sided shelves, products on them
      const metal = P({ color: 0xe8e8e4, metal: 0.4, rough: 0.45 }), blue = P({ color: 0x2c5ea8, rough: 0.5 });
      const AISLE = ['CEREAL & CONFUSION', 'SNACKS (LEGAL)', 'TINS, BEANS?', 'CLEANING & REGRETS', 'BOTTLES OF THINGS'];
      const filler = [];
      const lvls = [0.12, 0.62, 1.12, 1.62];
      const items = [];
      for (let i = 0; i < 5; i++) {
        const cx = -12 + i * 6, z0 = -20, z1 = -6;
        W.box(cx - 0.55, 0, z0, cx + 0.55, 0.12, z1, blue, { surf: 'metal' });
        W.box(cx - 0.04, 0.12, z0, cx + 0.04, 2.1, z1, metal, { surf: 'metal' });
        for (const y of lvls.slice(1)) for (const sx of [-1, 1]) W.box(cx + sx * 0.04, y - 0.03, z0, cx + sx * 0.55, y, z1, metal, { surf: 'metal', shadow: false });
        for (const z of [z0, z1]) W.box(cx - 0.55, 0, z - 0.04, cx + 0.55, 2.1, z + 0.04, metal, { surf: 'metal' });
        const sg = sign(`${i + 1} · ${AISLE[i]}`, { w: 2.6, h: 0.45, bg: '#1f4f96', fg: '#fff', font: 'bold 70px Helvetica' }); sg.position.set(cx, 3.2, (z0 + z1) / 2); sg.rotation.y = Math.PI / 2; W.add(sg);
        const sg2 = sg.clone(); sg2.rotation.y = -Math.PI / 2; W.add(sg2);
        for (const sx of [-1, 1]) for (const [li, y] of lvls.entries()) {
          for (let z = z0 + 0.3; z < z1 - 0.2; z += li === 1 || li === 2 ? rand(0.7, 1.1) : 0.26) {
            const x = cx + sx * 0.3;
            if (li === 1 || li === 2) items.push({ i, x, y, z, sx });
            else filler.push({ i, x, y, z, sx });
          }
        }
      }
      // the physical stock on the two middle shelves
      const clean = [await M('bleach_bottle'), await M('all_purpose_cleaner'), await M('multi_cleaner_5_litre')];
      const wine = await M('wine_bottles_01'), cans = await M('russian_food_cans_01');
      for (const it of items) {
        const yaw = it.sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        let o;
        if (it.i === 3) o = PR.add(pick(clean), { x: it.x, y: it.y + 0.2, z: it.z, yaw, sound: 'plastic', density: 300, tag: 'stock' });
        else if (it.i === 4) o = PR.add(Math.random() < 0.5 ? wine : bottle(pick([0x2f6b2f, 0x6b2f2f, 0x8a6a2a])), { x: it.x, y: it.y + 0.15, z: it.z, yaw, sound: 'glass', density: 500, tag: 'stock' });
        else if (it.i === 2) o = PR.add(Math.random() < 0.4 ? cans : can(pick(['#c4441c', '#2e7d32', '#9a2b5f', '#e0a020']), pick(['BEANS?', 'SOUP', 'PEAS-ISH', 'SPAM-ISH'])), { x: it.x, y: it.y + 0.06, z: it.z, yaw, sound: 'metal', density: 900, tag: 'stock', round: false });
        else o = PR.add(productBox(Math.floor(Math.random() * 12)), { x: it.x, y: it.y + 0.16, z: it.z, yaw: yaw + Math.PI / 2, sound: 'soft', density: 120, tag: 'stock' });
        if (o) { o.pos.y = it.y + o.half.y + 0.001; o.home.copy(o.pos); }
      }
      // decorative stock packed onto the bottom and top shelves (instanced, not loose)
      const geo = new THREE.BoxGeometry(0.22, 0.3, 0.09);
      const byB = new Map();
      for (const f of filler) { const b = (((f.i * 2 + Math.floor(f.z * 3)) % 12) + 12) % 12; if (!byB.has(b)) byB.set(b, []); byB.get(b).push(f); }
      for (const [b, list] of byB) {
        const im = new THREE.InstancedMesh(geo, label(BRANDS[b][0], BRANDS[b][1], '#fff', BRANDS[b][2]), list.length);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
        list.forEach((f, k) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), f.sx > 0 ? Math.PI : 0); m4.compose(new THREE.Vector3(f.x, f.y + 0.15, f.z), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(k, m4); });
        im.castShadow = true; im.receiveShadow = true; W.add(im);
      }
      // fruit and veg
      const fruit = [['food_apple_01', 'fruit'], ['lemon', 'fruit'], ['yellow_onion', 'fruit'], ['food_avocado_01', 'fruit'], ['food_kiwi_01', 'fruit'], ['food_pomegranate_01', 'fruit'], ['sweet_potato', 'fruit']];
      const crateMat = S('wood_table_worn', { tile: 1 });
      for (let k = 0; k < fruit.length; k++) {
        const fx = -14 + (k % 4) * 3.2, fz = 2 + Math.floor(k / 4) * 3.4;
        W.box(fx - 1, 0, fz - 0.7, fx + 1, 0.85, fz + 0.7, crateMat, { surf: 'wood' });
        const sg = sign(['APPLES', 'LEMONS', 'ONIONS', 'AVOCADOS', 'KIWIS', 'POMEGRANATES', 'SWEET POTATOES'][k], { w: 1.2, h: 0.3, bg: '#f7f3e8', fg: '#2a2a2a', font: 'bold 80px Georgia' });
        sg.position.set(fx, 0.95, fz + 0.72); W.add(sg);
        const mm = await M(fruit[k][0]);
        for (let n = 0; n < 9; n++) PR.add(mm, { x: fx + rand(-0.8, 0.8), y: 0.9 + rand(0, 0.1), z: fz + rand(-0.5, 0.5), yaw: rand(0, 6), sound: 'fruit', density: 900, round: k !== 6, bounce: 0.2, tag: 'stock' });
      }
      // checkouts
      const belt = P({ color: 0x1a1a1a, rough: 0.8 }), counter = P({ color: 0xdedad2, rough: 0.4 });
      for (let k = 0; k < 3; k++) {
        const cx = 2 + k * 4.5, cz = 9;
        W.box(cx - 0.45, 0, cz - 2, cx + 0.45, 0.85, cz + 1.4, counter, { surf: 'metal' });
        W.add(mesh(new THREE.BoxGeometry(0.7, 0.03, 3.0), belt, cx, 0.86, cz - 0.4));
        W.add(mesh(new THREE.BoxGeometry(0.4, 0.25, 0.35), P({ color: 0x333333, rough: 0.4 }), cx + 0.15, 0.98, cz + 1.1));
        const lightPole = mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 8), metal, cx + 0.35, 1.45, cz + 1.3); W.add(lightPole);
        const nm = sign(`${k + 1}`, { w: 0.4, h: 0.4, bg: '#d4202b', fg: '#fff', font: 'bold 260px Helvetica', emissive: 0.6 }); nm.position.set(cx + 0.35, 2.15, cz + 1.3); W.add(nm);
      }
      W.zones.belt = { x0: 1.5, x1: 12.5, z0: 6.8, z1: 10.6, y0: 0.7 };
      // freezers along the back wall
      const frost = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdff0ff, emissiveIntensity: 1.2 });
      const gl = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0.85, transparent: true, opacity: 0.3, thickness: 0.01 });
      for (let x = -16; x < 16; x += 2.2) { W.box(x, 0, -24, x + 2.1, 2.2, -23.1, P({ color: 0xf4f4f4, rough: 0.3 }), { surf: 'metal' }); W.add(mesh(new THREE.BoxGeometry(1.9, 1.8, 0.02), frost, x + 1.05, 1.15, -23.12, false)); W.add(mesh(new THREE.BoxGeometry(2.0, 1.95, 0.03), gl, x + 1.05, 1.15, -23.05, false)); }
      // wet floor
      { const px = -9, pz = -2.5;
        const puddle = mesh(new THREE.CircleGeometry(1.4, 32), new THREE.MeshPhysicalMaterial({ color: 0xaab4bb, roughness: 0.0, transparent: true, opacity: 0.35, clearcoat: 1 }), px, 0.006, pz, false); puddle.rotation.x = -Math.PI / 2; puddle.scale.y = 0.7; W.add(puddle);
        W.zones.spill = { x0: px - 1.4, x1: px + 1.4, z0: pz - 1.0, z1: pz + 1.0 };
        const wet = new THREE.Group(); const yel = new THREE.MeshStandardMaterial({ map: texCanvas(256, 384, (g, w, h) => { g.fillStyle = '#f5c400'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = 'bold 44px Helvetica'; g.textAlign = 'center'; g.fillText('CAUTION', w / 2, 70); g.font = 'bold 34px Helvetica'; g.fillText('WET FLOOR', w / 2, 120); g.font = 'bold 24px Helvetica'; g.fillText('(probably)', w / 2, 160); g.beginPath(); g.moveTo(w / 2, 200); g.lineTo(w / 2 + 60, 320); g.lineTo(w / 2 - 60, 320); g.closePath(); g.lineWidth = 8; g.stroke(); }), roughness: 0.4, side: THREE.DoubleSide });
        for (const s of [-1, 1]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.6), yel); pl.position.set(0, 0.3, s * 0.1); pl.rotation.x = s * 0.18; pl.rotation.y = s > 0 ? 0 : Math.PI; pl.castShadow = true; wet.add(pl); }
        PR.add(wet, { x: px - 1.8, z: pz + 1, sound: 'plastic', density: 60 });
      }
      // trolleys
      for (const [x, z] of [[-3, 12], [-4, 12.5], [14, 4], [-14, -3]]) PR.add(trolley(), { x, z, yaw: rand(-0.3, 0.3), sound: 'metal', density: 40, mass: 14, fric: 0.6, bounce: 0.4, tag: 'trolley' });
      PR.add(await M('cardboard_box_01'), { x: 16, z: -2, sound: 'soft', density: 80 }); PR.add(await M('cardboard_box_01'), { x: 16, z: -2.6, y: 0.35, sound: 'soft', density: 80 });
      PR.add(await M('trashbag'), { x: 17, z: 12, sound: 'soft', density: 120 });
      // food that isn't on a shelf
      for (const [n, x, z] of [['hamburger_buns', 5, 6.5], ['croissant', 5.3, 6.3], ['carrot_cake', 9.5, 7], ['strawberry_chocolate_cake', 14, 7.2]]) PR.add(await M(n), { x, z, y: 0.9, sound: 'soft', density: 300, tag: 'stock' });
      // locals
      npcs.push({ name: 'Brenda', x: 1.2, z: 9, yaw: Math.PI / 2, role: 'stand', idle: 'fold', outfit: outfit(0xd4202b, 0x222222, 0x111111, 0xd4202b), hat: false, tag: 'cashier' });
      npcs.push({ name: 'Manager Greg', x: 6, z: 0, role: 'wander', area: { x0: -16, x1: 16, z0: -4, z1: 6 }, outfit: outfit(0x223355, 0x1a1a22, 0x111111, 0x111111), hat: false, tag: 'manager' });
      for (let k = 0; k < 4; k++) npcs.push({ name: pick(['Shopper', 'Shopper', 'Shopper', 'Mr. Price', 'Mrs. Coupon']), x: -12 + k * 6 + 3, z: -12 + rand(-4, 4), role: 'wander', area: { x0: -16, x1: 16, z0: -21, z1: 5 }, outfit: outfit(pick([0x6a8caf, 0xc49a6c, 0x8e5572, 0x4f7a50, 0xe0c060]), pick([0x2b3a55, 0x3d3d3d, 0x6b5a45]), pick([0xeeeeee, 0x222222])), hat: Math.random() < 0.3, phone: k === 1 });
      return { spawn: { x: 0, z: 13, yaw: Math.PI } };
    },
    tasks: [
      { id: 'stock', text: 'Knock 25 things off the shelves', count: 25, check: (e, d, G) => e === 'tick' && G.counts.floored >= 25, prog: G => G.counts.floored || 0 },
      { id: 'slip', text: 'Slip on the wet floor', check: e => e === 'slip' },
      { id: 'trolley', text: 'Send a trolley 8 m', check: (e, d) => e === 'propTravel' && d.p.tag === 'trolley' && d.dist >= 8 },
      { id: 'greg', text: 'Slap the manager', check: (e, d) => e === 'slapNpc' && d.npc.tag === 'manager' },
      { id: 'pile', text: 'Get 3 shoppers on the floor at once', check: (e, d, G) => e === 'tick' && G.npcsDown >= 3 },
      { id: 'belt', text: 'Dance on a checkout belt', check: (e, d, G) => e === 'tick' && G.dancing && G.W.inZone('belt', G.pos) },
    ],
  },
  // ===================================================================== 3
  {
    id: 'office', name: 'Synergy Corp', sub: 'Floor 4. Please be professional.', env: 'small_empty_house', indoor: true, exposure: 1.0,
    sun: { color: 0xfff6ea, intensity: 1.4, dir: [0.6, 1, 0.3] }, hemi: 1.0, fog: [0xd8dbe0, 0.004],
    async build({ W, PR, M, S, P, npcs }) {
      W.bounds = { x0: -16, x1: 16, z0: -14, z1: 14 }; W.playerBounds = W.bounds;
      W.surface = (x, z, box) => box ? (box.surf || 'wood') : 'carpet';
      W.roof = 3.2;
      const carpet = S('dirty_carpet', { tile: 2 }), wall = P({ color: 0xe6e2d8, rough: 0.85 }), fabric = S('denim_fabric', { tile: 1, color: 0x9aa0a8 }), desk = S('oak_veneer_01', { tile: 1.5 });
      carpet.color.setRGB(1.55, 1.75, 2.1);
      W.add(mesh(boxGeo(32, 0.1, 28, 2), carpet, 0, -0.05, 0, false));
      W.box(-16.5, 0, -14.5, 16.5, 3.2, -14, wall, { surf: 'stone' }); W.box(-16.5, 0, 14, 16.5, 3.2, 14.5, wall, { surf: 'stone' }); W.box(-16.5, 0, -14.5, -16, 3.2, 14.5, wall, { surf: 'stone' });
      // window wall: bright city daylight
      W.box(16, 0, -14.5, 16.5, 3.2, 14.5, null);
      const win = new THREE.MeshStandardMaterial({ map: texCanvas(512, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#dfeaf5'); gr.addColorStop(1, '#f4f2ea'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(120,135,150,.45)'; for (let i = 0; i < 14; i++) { const bw = 20 + Math.random() * 40, bh = 60 + Math.random() * 150; g.fillRect(i * 38, h - bh, bw, bh); } }), emissive: 0xffffff, emissiveIntensity: 1.3 });
      win.emissiveMap = win.map;
      for (let z = -12; z <= 12; z += 4) { const wp = mesh(new THREE.PlaneGeometry(3.6, 2.4), win, 15.98, 1.5, z, false); wp.rotation.y = -Math.PI / 2; W.add(wp); W.add(mesh(new THREE.BoxGeometry(0.1, 3.2, 0.3), P({ color: 0x2a2a2a, rough: 0.5 }), 15.95, 1.6, z + 2)); }
      const ceil = mesh(new THREE.PlaneGeometry(33, 29), P({ color: 0xf1f1ee, rough: 0.9 }), 0, 3.2, 0, false); ceil.rotation.x = Math.PI / 2; W.add(ceil);
      const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfffaf2, emissiveIntensity: 2 });
      for (let x = -12; x <= 12; x += 4) for (let z = -10; z <= 10; z += 5) W.add(mesh(new THREE.BoxGeometry(1.2, 0.04, 0.6), lamp, x, 3.18, z, false));
      // cubicles: 3 × 3
      const screen = new THREE.MeshStandardMaterial({ map: texCanvas(256, 160, (g, w, h) => { g.fillStyle = '#f8f8f8'; g.fillRect(0, 0, w, h); g.fillStyle = '#1e7a46'; g.fillRect(0, 0, w, 16); g.strokeStyle = '#ccc'; for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(0, 20 + i * 12); g.lineTo(w, 20 + i * 12); g.stroke(); } for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(i * 44, 16); g.lineTo(i * 44, h); g.stroke(); } }), emissive: 0xffffff, emissiveIntensity: 0.9 });
      screen.emissiveMap = screen.map;
      const blackM = P({ color: 0x1b1b1d, rough: 0.5 });
      const chairFab = P({ color: 0x2b2f38, rough: 0.9 });
      const deskProps = [await M('desk_lamp_arm_01'), await M('binder_notebook'), await M('alarm_clock_01'), await M('gamepad')];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const cx = -6 + i * 4.2, cz = -4 + j * 4.2;
        W.box(cx - 1.6, 0, cz - 1.6, cx + 1.6, 1.45, cz - 1.52, fabric, { surf: 'soft' });
        W.box(cx - 1.6, 0, cz - 1.6, cx - 1.52, 1.45, cz + 0.8, fabric, { surf: 'soft' });
        W.box(cx - 1.4, 0, cz - 1.45, cx + 1.0, 0.75, cz - 0.75, desk, { surf: 'wood' });
        W.add(mesh(new THREE.BoxGeometry(0.55, 0.34, 0.03), screen, cx - 0.2, 1.0, cz - 1.25)); W.add(mesh(new THREE.BoxGeometry(0.6, 0.38, 0.04), blackM, cx - 0.2, 1.0, cz - 1.28)); W.add(mesh(new THREE.BoxGeometry(0.05, 0.15, 0.05), blackM, cx - 0.2, 0.8, cz - 1.3));
        PR.add(chair(chairFab), { x: cx - 0.2, z: cz - 0.2, yaw: rand(-0.5, 0.5), sound: 'plastic', mass: 12, fric: 0.9, bounce: 0.3, tag: 'chair' });
        PR.add(mug(pick([0xffffff, 0xd23b2a, 0x2d6fb7, 0xf0d046])), { x: cx + 0.5, y: 0.76, z: cz - 1.0, sound: 'ceramic', density: 900 });
        PR.add(pick(deskProps), { x: cx - 1.0, y: 0.76, z: cz - 1.1, sound: 'plastic', density: 300 });
        const kb = new THREE.Group(); kb.add(mesh(new THREE.BoxGeometry(0.42, 0.025, 0.14), P({ color: 0x2a2a2a, rough: 0.5 }), 0, 0.0125, 0)); PR.add(kb, { x: cx - 0.2, y: 0.76, z: cz - 0.95, sound: 'plastic', density: 300 });
        for (let k = 0; k < 2; k++) { const pa = new THREE.Group(); pa.add(mesh(new THREE.BoxGeometry(0.21, 0.04, 0.3), P({ color: 0xf6f6f2, rough: 0.9 }), 0, 0.02, 0)); PR.add(pa, { x: cx + 0.2 + k * 0.3, y: 0.76, z: cz - 1.15, sound: 'soft', density: 400 }); }
      }
      W.zones.cubicles = { x0: -8, x1: 8, z0: -6, z1: 10 };
      // boss's glass office (north-east corner)
      const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0.9, transparent: true, opacity: 0.25, thickness: 0.01 });
      W.box(8, 0, -6.05, 13.6, 3.2, -5.95, glass, { shadow: false, noCam: true }); W.box(7.95, 0, -14, 8.05, 3.2, -6, glass, { shadow: false, noCam: true });
      W.box(10, 0, -12.6, 14, 0.78, -11.2, S('wood_table_worn', { tile: 1.5, color: 0x6a4a30 }), { surf: 'wood' });
      W.zones.bossDesk = { x0: 9.8, x1: 14.2, z0: -12.8, z1: -11.0, y0: 0.6 };
      const np = sign('MR. HENDERSON · REGIONAL VICE-BOSS', { w: 1.3, h: 0.18, bg: '#2a2219', fg: '#e7c779', font: 'bold 60px Georgia' }); np.position.set(12, 0.95, -11.15); W.add(np);
      PR.add(await M('vintage_electric_kettle'), { x: 11, y: 0.8, z: -12, sound: 'metal', density: 300 });
      PR.add(await M('anthurium_botany_01'), { x: 15, z: -7, sound: 'ceramic', density: 150 });
      PR.add(chair(P({ color: 0x5a2a1a, rough: 0.6 })), { x: 12, z: -13, yaw: 0, sound: 'plastic', mass: 14, fric: 0.9, tag: 'chair' });
      // break room (north-west)
      W.box(-16, 0, -14, -8, 0.9, -13.4, S('wood_table_worn', { tile: 1.5 }), { surf: 'wood' });
      W.box(-12, 0, -10, -10, 0.75, -8.5, desk, { surf: 'wood' });
      PR.add(await M('vintage_microwave'), { x: -14.5, y: 0.9, z: -13.7, sound: 'metal', density: 180, fit: 0.6 });
      PR.add(cooler(), { x: -9, z: -13, sound: 'plastic', mass: 20, bounce: 0.2, tag: 'cooler' });
      const vend = new THREE.Group(); vend.add(mesh(roundBoxGeo(1.0, 1.9, 0.8, 1, 0.03), P({ color: 0x1d3f7a, rough: 0.4 }), 0, 0.95, 0)); vend.add(mesh(new THREE.BoxGeometry(0.6, 1.2, 0.02), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d0, emissiveIntensity: 0.8 }), -0.12, 1.15, 0.41)); vend.position.set(-15.4, 0, -6); vend.rotation.y = Math.PI / 2; W.add(vend);
      W.box(-15.9, 0, -6.5, -15, 1.9, -5.5);
      const wb = new THREE.MeshStandardMaterial({ map: texCanvas(512, 320, (g, w, h) => { g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2244aa'; g.lineWidth = 4; g.beginPath(); g.moveTo(40, 60); g.lineTo(40, 280); g.lineTo(480, 280); g.stroke(); g.strokeStyle = '#cc2222'; g.lineWidth = 6; g.beginPath(); g.moveTo(50, 90); g.lineTo(140, 130); g.lineTo(220, 110); g.lineTo(300, 200); g.lineTo(380, 230); g.lineTo(470, 275); g.stroke(); g.fillStyle = '#222'; g.font = 'bold 30px Helvetica'; g.fillText('Q3 SYNERGY', 170, 40); g.font = '22px Helvetica'; g.fillText('why??', 390, 210); }), roughness: 0.3 });
      const wbm = mesh(new THREE.PlaneGeometry(2.4, 1.5), wb, -15.97, 1.6, 4, false); wbm.rotation.y = Math.PI / 2; W.add(wbm);
      W.add(mesh(new THREE.BoxGeometry(0.9, 1.1, 0.7), P({ color: 0xdedcd6, rough: 0.5 }), -14, 0.55, 12.5)); W.box(-14.45, 0, 12.15, -13.55, 1.1, 12.85);
      const oo = sign('OUT OF ORDER (AGAIN)', { w: 0.8, h: 0.2, bg: '#fff', fg: '#c00', font: 'bold 70px Helvetica' }); oo.position.set(-14, 1.0, 12.13); oo.rotation.y = Math.PI; W.add(oo);
      for (const [x, z] of [[-15, 8], [15, 12], [7, 13]]) PR.add(await M('calathea_orbifolia_01'), { x, z, sound: 'ceramic', density: 150 });
      W.prop(await M('wall_clock'), -2, -13.95, { y: 2.2, solid: false });
      W.prop(await M('security_camera_01'), 15.5, -13.7, { y: 2.6, solid: false, yaw: -0.8 });
      PR.add(await M('boombox'), { x: -11, y: 0.76, z: -9.3, sound: 'plastic', density: 300 });
      PR.add(await M('throw_pillows_01'), { x: -15.5, z: 2, sound: 'soft', density: 80 });
      for (let k = 0; k < 4; k++) PR.add(await M('cardboard_box_01'), { x: 12 + (k % 2) * 0.5, y: Math.floor(k / 2) * 0.35, z: 8 + (k % 2) * 0.1, sound: 'soft', density: 80 });
      // locals
      npcs.push({ name: 'Mr. Henderson', x: 12, z: -9.5, yaw: 0, role: 'stand', idle: 'phone', outfit: outfit(0x1b1b1f, 0x1b1b1f, 0x0a0a0a, 0x111111, 0xf0d0b8), hat: false, tag: 'boss', area: { x0: 8.5, x1: 15.5, z0: -13.5, z1: -6.6 } });
      npcs.push({ name: 'Karen from HR', x: -10, z: -11.5, role: 'stand', idle: 'talk', outfit: outfit(0x7a2d4f, 0x2a2a2a, 0x111111), hat: false });
      npcs.push({ name: 'Intern Kyle', x: -9.6, z: -10.6, yaw: Math.PI, role: 'stand', idle: 'talk', outfit: outfit(0x8fb4d9, 0xc8b89a, 0x6b4a2a), hat: true });
      for (let k = 0; k < 3; k++) npcs.push({ name: pick(['Gerald', 'Pam', 'Doug', 'Sharon', 'Phil']), x: rand(-12, 10), z: rand(-2, 12), role: 'wander', area: { x0: -14, x1: 14, z0: -4, z1: 13 }, outfit: outfit(pick([0xf2f2f2, 0xdfe7f1, 0x7a8ca8, 0xe3d6c0]), pick([0x2a2f3a, 0x3a3a3a, 0x4a3f33]), 0x111111), hat: false, phone: k === 0 });
      return { spawn: { x: 2, z: 12, yaw: Math.PI } };
    },
    tasks: [
      { id: 'boss', text: 'Slap the boss', check: (e, d) => e === 'slapNpc' && d.npc.tag === 'boss' },
      { id: 'desk', text: "Flop onto the boss's desk", check: (e, d, G) => e === 'flopLand' && G.W.inZone('bossDesk', G.pos) },
      { id: 'neck', text: 'Stretch your neck into the ceiling', check: (e, d, G) => e === 'tick' && G.headTop >= 3.1 },
      { id: 'cooler', text: 'Knock the water cooler over', check: (e, d, G) => e === 'tick' && G.props.some(p => p.tag === 'cooler' && new THREE.Vector3(0, 1, 0).applyQuaternion(p.quat).y < 0.4) },
      { id: 'chair', text: 'Send an office chair 6 m', check: (e, d) => e === 'propTravel' && d.p.tag === 'chair' && d.dist >= 6 },
      { id: 'stare', text: 'Get 4 people staring at you at once', check: (e, d, G) => e === 'tick' && G.npcsStaring >= 4 },
    ],
  },
  // ===================================================================== 4
  {
    id: 'beach', name: 'Sunny Bay', sub: 'The lifeguard is watching. Unfortunately.', env: 'bell_park_pier', bgBlur: 0.4, exposure: 1.0,
    sun: { color: 0xfff0d8, intensity: 3.4 }, hemi: 0.3, fog: [0xcfdbe4, 0.0018], water: 0,
    async build({ W, PR, M, S, P, npcs }) {
      W.bounds = { x0: -40, x1: 40, z0: -26, z1: 70 }; W.playerBounds = { x0: -38, x1: 38, z0: -24.5, z1: 66 };
      const dune = (x, z) => Math.sin(x * 0.21) * Math.cos(z * 0.17) * 0.25 + Math.sin(x * 0.07 + 1) * 0.3;
      W.terrain = (x, z) => z < 4 ? 0.35 + (4 - z) * 0.035 + dune(x, z) * Math.min(1, (4 - z) / 6) : Math.max(-4.5, 0.35 - (z - 4) * (z < 14 ? 0.11 : 0.16));
      W.water = { y: 0, inside: (x, z) => z > 0 };
      W.surface = (x, z, box) => box ? (box.surf || 'wood') : (z > 2 ? 'water' : 'sand');
      // sand: a displaced plane that follows the terrain
      const sand = S('coast_sand_01', { tile: 3 }), wet = S('damp_beach_sand', { tile: 3 });
      const geo = new THREE.PlaneGeometry(260, 140, 260, 170); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, 30);
      const p = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, W.terrain(x, z)); uv.setXY(i, x / 3, z / 3); }
      geo.computeVertexNormals();
      W.add(mesh(geo, sand, 0, 0, 0, false));
      // the sea
      const nt = texCanvas(512, 512, (g, w, h) => { const d = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = Math.sin(x / w * Math.PI * 8 + Math.sin(y / h * Math.PI * 6) * 2) * 0.5 + Math.sin((x + y) / w * Math.PI * 14) * 0.3 + Math.sin((x - 2 * y) / w * Math.PI * 10) * 0.2, b = Math.cos(y / h * Math.PI * 8 + Math.cos(x / w * Math.PI * 4) * 2) * 0.5 + Math.cos((x - y) / w * Math.PI * 12) * 0.3; const o = (y * w + x) * 4; d.data[o] = 128 + a * 50; d.data[o + 1] = 128 + b * 50; d.data[o + 2] = 255; d.data[o + 3] = 255; } g.putImageData(d, 0, 0); });
      nt.colorSpace = THREE.NoColorSpace; nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.repeat.set(18, 18);
      const sea = new THREE.MeshPhysicalMaterial({ color: 0x16606e, roughness: 0.14, metalness: 0, normalMap: nt, normalScale: new THREE.Vector2(0.5, 0.5), transparent: true, opacity: 0.9, clearcoat: 0.25, clearcoatRoughness: 0.1, envMapIntensity: 0.7 });
      W.add(mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), sea, 0, 0, 200, false));
      W.anim = (t) => { nt.offset.set(t * 0.01, t * 0.013); };
      // the pier: plank deck on posts, out over the water
      const deckY = 1.7, PL = 36, wood = S('weathered_planks', { tile: 1.6 }), postM = S('weathered_planks', { tile: 0.6, color: 0x8a7a66 });
      W.box(12.4, deckY - 0.18, 0, 15.6, deckY, PL, wood, { surf: 'wood' });
      for (let z = 1.5; z <= PL; z += 3) for (const x of [12.5, 15.5]) {
        W.add(mesh(new THREE.CylinderGeometry(0.13, 0.15, deckY + 5, 10), postM, x, deckY - (deckY + 5) / 2 + 0.95, z));
      }
      for (const x of [12.5, 15.5]) W.add(mesh(boxGeo(0.1, 0.1, PL, 1), postM, x, deckY + 0.9, PL / 2));
      W.zones.pier = { x0: 12.4, x1: 15.6, z0: 0, z1: PL, y0: deckY - 0.1 }; W.pierEnd = PL;
      // steps up onto the pier
      for (let k = 0; k < 4; k++) W.box(12.4, 0, -2.6 + k * 0.7, 15.6, 0.45 + k * 0.42, -1.9 + k * 0.7, S('weathered_planks', { tile: 1.5 }), { surf: 'wood' });
      // lifeguard tower
      { const tx = -8, tz = -4, white = P({ color: 0xf2f0ea, rough: 0.6 }), red = P({ color: 0xc8302a, rough: 0.6 });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) W.add(mesh(new THREE.BoxGeometry(0.12, 2.4, 0.12), white, tx + sx * 0.9, 1.2, tz + sz * 0.9));
        W.box(tx - 1.1, 2.3, tz - 1.1, tx + 1.1, 2.45, tz + 1.1, S('weathered_planks', { tile: 1.5 }), { surf: 'wood' });
        W.add(mesh(new THREE.BoxGeometry(2.2, 0.9, 0.08), red, tx, 2.9, tz - 1.08)); W.add(mesh(new THREE.BoxGeometry(2.4, 0.1, 2.4), red, tx, 4.4, tz));
        for (const sx of [-1, 1]) W.add(mesh(new THREE.BoxGeometry(0.08, 2.0, 0.08), white, tx + sx * 1.05, 3.4, tz - 1.05));
        for (let k = 0; k < 5; k++) W.box(tx - 0.45, 0, tz + 1.15 + (4 - k) * 0.3, tx + 0.45, 0.46 + k * 0.46, tz + 1.45 + (4 - k) * 0.3, white, { surf: 'wood', shadow: false });
        const lg = sign('LIFEGUARD', { w: 2, h: 0.4, bg: '#c8302a', fg: '#fff', font: 'bold 120px Helvetica' }); lg.position.set(tx, 2.9, tz - 1.13); lg.rotation.y = Math.PI; W.add(lg);
        PR.add(await M('lifebuoy'), { x: tx + 1.5, z: tz + 0.6, sound: 'rubber', density: 60, float: true });
      }
      // umbrellas, towels, sandcastles
      const cols = [['#e8322b', '#ffffff'], ['#2a6fdb', '#ffffff'], ['#f5c518', '#1a7f5a'], ['#ff7aa2', '#ffffff']];
      for (const [x, z] of [[-18, -6], [-2, -10], [6, -4], [-24, 0], [24, -8]]) { const u = umbrella(pick(cols)); u.position.set(x, W.terrain(x, z) - 0.05, z); u.rotation.z = rand(-0.08, 0.08); W.add(u); W.box(x - 0.05, 0, z - 0.05, x + 0.05, 2.0, z + 0.05); const tw = towel(pick(cols)); tw.position.set(x + 1, W.terrain(x + 1, z + 0.5) + 0.02, z + 0.5); tw.rotation.y = rand(-0.3, 0.3); W.add(tw); }
      const sandM = S('coast_sand_01', { tile: 0.6, color: 0xd8c7a4 });
      for (const [x, z] of [[-12, 1], [-4, 0.5], [3, -1], [8, 1.5], [-20, -2], [20, 0]]) PR.add(sandcastle(sandM), { x, z, sound: 'sand', mass: 40, breakable: true, tag: 'castle' });
      for (const [x, z] of [[-6, -1], [4, -6], [-14, -9], [10, 6]]) PR.add(beachBall(), { x, z, round: true, bounce: 0.75, mass: 0.35, sound: 'rubber', float: true, tag: 'ball' });
      for (const [x, z] of [[2, 3], [-9, 5], [22, 10]]) PR.add(await M('rubber_duck_toy'), { x, z, sound: 'rubber', density: 60, float: true, fit: 0.3 });
      for (const [x, z] of [[-3, -3], [7, -12], [-17, -12]]) PR.add(await M('lambis_shell'), { x, z, sound: 'ceramic', density: 600, fit: 0.22 });
      PR.add(await M('barrel_03'), { x: 18, z: -1, sound: 'wood', density: 120 });
      PR.add(await M('life_jacket'), { x: 13, y: deckY, z: 20, sound: 'soft', density: 80, float: true });
      PR.add(await M('fishermans_hat'), { x: 15, y: deckY, z: 32, sound: 'soft', density: 80, float: true });
      PR.add(await M('Ukulele_01'), { x: -1, z: -9.5, sound: 'wood', density: 200 });
      W.prop(await M('rock_moss_set_02'), -30, 4, { s: 1.5 });
      // the buoy out at sea, and things on the horizon
      const buoy = await M('ocean_buoy');
      if (buoy) { const b = W.prop(buoy, -6, 38, { y: -1.0, solid: false }); W.buoyObj = b; }
      W.zones.buoy = { x0: -9.5, x1: -2.5, z0: 34.5, z1: 41.5 };
      W.prop(await M('lateral_sea_marker'), 24, 58, { y: -2, solid: false });
      const ship = await M('dutch_ship_medium'); if (ship) W.prop(ship, -60, 160, { y: -2.5, solid: false, yaw: 1.2 });
      // boardwalk + ice cream hut at the back
      W.box(-40, 0, -26, 40, 0.85, -21, S('weathered_planks', { tile: 2 }), { surf: 'wood' });
      { const hut = new THREE.Group(); const blue = P({ color: 0x8fd3e8, rough: 0.6 }), pink = P({ color: 0xf3a6c2, rough: 0.6 });
        hut.add(mesh(new THREE.BoxGeometry(4, 2.6, 2.4), blue, 0, 1.3, 0)); hut.add(mesh(new THREE.BoxGeometry(4.4, 0.2, 3.0), pink, 0, 2.7, 0.2));
        const sg = sign('ICE CREAM?', { w: 3.2, h: 0.7, bg: '#fff3f8', fg: '#d0457a', font: 'bold 140px Georgia' }); sg.position.set(0, 3.2, 1.0); hut.add(sg);
        hut.position.set(-14, 0.85, -23.5); W.add(hut); W.box(-16, 0.85, -24.7, -12, 3.4, -22.3); }
      // locals
      npcs.push({ name: 'Lifeguard Chad', x: -8, z: -2.2, yaw: 0, role: 'stand', idle: 'fold', outfit: outfit(0xd8302a, 0xd8302a, 0xf0d0b8, 0xd8302a, 0xd8a880), hat: false, tag: 'lifeguard' });
      npcs.push({ name: 'Sunbather', x: -17, z: -5.5, role: 'sunbathe', outfit: outfit(0xffd84d, 0xffd84d, 0xf0d0b8), hat: false });
      npcs.push({ name: 'Sunbather', x: 7, z: -3.5, role: 'sunbathe', outfit: outfit(0x2a9bd8, 0x2a9bd8, 0xd8a880), hat: false });
      npcs.push({ name: 'Swimmer', x: 2, z: 16, role: 'swim', outfit: outfit(0x1a1a1a, 0x1a1a1a, 0xf0d0b8), hat: false });
      npcs.push({ name: 'Old Fisherman', x: 14.5, z: 32, yaw: 0, role: 'stand', idle: 'fold', y: deckY, outfit: outfit(0x5b6b3a, 0x3a3a2a, 0x221a10, 0x6b5a3a), hat: true });
      npcs.push({ name: 'Beach Guy', x: 0, z: -14, role: 'wander', area: { x0: -25, x1: 25, z0: -18, z1: -2 }, outfit: outfit(0xff8a3a, 0x3a7ad8, 0xf0d0b8), hat: false, phone: true });
      return { spawn: { x: 0, z: -16, yaw: 0 } };
    },
    tasks: [
      { id: 'buoy', text: 'Swim out to the buoy', check: (e, d, G) => e === 'tick' && G.W.inZone('buoy', G.pos) },
      { id: 'pier', text: 'Flop off the end of the pier', check: (e, d, G) => e === 'splash' && G.flopping && G.pos.z > (G.W.pierEnd || 30) - 10 },
      { id: 'ball', text: 'Smack a beach ball 15 m', check: (e, d) => e === 'propTravel' && d.p.tag === 'ball' && d.dist >= 15 },
      { id: 'chad', text: 'Slap the lifeguard', check: (e, d) => e === 'slapNpc' && d.npc.tag === 'lifeguard' },
      { id: 'giraffe', text: 'Become a giraffe (neck 4× long)', check: (e, d, G) => e === 'tick' && G.body.neck >= 4 },
      { id: 'castles', text: 'Flatten 3 sandcastles', check: (e, d, G) => e === 'tick' && G.counts.castles >= 3, prog: G => G.counts.castles || 0, count: 3 },
    ],
  },
  // ===================================================================== 5
  {
    id: 'moon', name: 'The Moon', sub: 'You are not wearing a helmet. You seem fine?', env: null, exposure: 1.0,
    sun: { color: 0xffffff, intensity: 5.0, dir: [-0.6, 0.55, -0.4] }, hemi: 0.05, fog: null, g: 2.6, space: true,
    async build({ W, PR, M, S, P, npcs, scene }) {
      W.bounds = { x0: -60, x1: 60, z0: -60, z1: 60 }; W.playerBounds = { x0: -58, x1: 58, z0: -58, z1: 58 };
      W.surface = (x, z, box) => box ? (box.surf || 'metal') : 'moon';
      const craters = [[18, 14, 9, 2.4], [-22, -10, 6, 1.6], [-8, 26, 4, 1.0], [30, -24, 7, 1.8], [-34, 22, 5, 1.2], [4, -30, 3.5, 0.8], [-40, -36, 8, 2]];
      W.zones.crater = { x0: 18 - 4, x1: 18 + 4, z0: 14 - 4, z1: 14 + 4 };
      W.terrain = (x, z) => {
        let h = Math.sin(x * 0.05) * Math.cos(z * 0.04) * 0.8 + Math.sin(x * 0.13 + z * 0.09) * 0.25 + Math.sin(x * 0.7) * Math.sin(z * 0.6) * 0.04;
        for (const [cx, cz, R, D] of craters) { const d = Math.hypot(x - cx, z - cz) / R; if (d < 1.6) h += d < 1 ? -D * (1 - d * d) + D * 0.25 * d * d * d * d : D * 0.25 * Math.exp(-(d - 1) * (d - 1) * 9); }
        return h;
      };
      const reg = S('coast_sand_01', { tile: 4, color: 0x8e8b86, ns: 1.6 });
      const geo = new THREE.PlaneGeometry(140, 140, 220, 220); geo.rotateX(-Math.PI / 2);
      const p = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, W.terrain(x, z)); uv.setXY(i, x / 4, z / 4); }
      geo.computeVertexNormals();
      W.add(mesh(geo, reg, 0, 0, 0, false));
      { const far = new THREE.PlaneGeometry(900, 900, 150, 150); far.rotateX(-Math.PI / 2); const fp = far.attributes.position, fu = far.attributes.uv;
        for (let i = 0; i < fp.count; i++) { const x = fp.getX(i), z = fp.getZ(i), inner = Math.max(Math.abs(x), Math.abs(z)) < 68; fp.setY(i, inner ? -3 : W.terrain(x, z) + Math.sin(x * 0.02) * Math.cos(z * 0.025) * 4 * Math.min(1, (Math.hypot(x, z) - 70) / 100)); fu.setXY(i, x / 4, z / 4); }
        far.computeVertexNormals(); W.add(mesh(far, reg, 0, -0.02, 0, false)); }
      // stars + earth
      { const N = 4000, pos = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = 900; pos[i * 3] = Math.sqrt(1 - u * u) * Math.cos(a) * r; pos[i * 3 + 1] = Math.abs(u) * r; pos[i * 3 + 2] = Math.sqrt(1 - u * u) * Math.sin(a) * r; }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const st = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false })); W.add(st); W.followCam = [st];
        const et = texCanvas(1024, 512, (c, w, h) => { c.fillStyle = '#1b4f9c'; c.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { c.fillStyle = Math.random() < 0.7 ? '#3d7a3a' : '#a08a5a'; c.beginPath(); c.ellipse(Math.random() * w, h * 0.15 + Math.random() * h * 0.7, 20 + Math.random() * 80, 10 + Math.random() * 40, Math.random() * 3, 0, 7); c.fill(); } c.globalAlpha = 0.75; for (let i = 0; i < 160; i++) { c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 70, 3 + Math.random() * 10, 0, 0, 7); c.fill(); } c.fillRect(0, 0, w, 30); c.fillRect(0, h - 30, w, 30); });
        const earth = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 32), new THREE.MeshStandardMaterial({ map: et, roughness: 0.8, fog: false })); earth.position.set(260, 300, -520); W.add(earth); W.followCam.push(earth);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: texCanvas(128, 128, (c, w, h) => { const g2 = c.createRadialGradient(64, 64, 40, 64, 64, 64); g2.addColorStop(0, 'rgba(120,170,255,0.6)'); g2.addColorStop(1, 'rgba(120,170,255,0)'); c.fillStyle = g2; c.fillRect(0, 0, w, h); }), transparent: true, depthWrite: false, fog: false })); glow.scale.set(110, 110, 1); glow.position.copy(earth.position); W.add(glow); W.followCam.push(glow);
      }
      // lander: gold foil descent stage, grey ascent stage, four legs, a ladder
      { const lx = -6, lz = -8, gold = new THREE.MeshStandardMaterial({ color: 0xd9a830, metalness: 1, roughness: 0.28 }), grey = P({ color: 0xb8b8b4, metal: 0.6, rough: 0.4 }), dark = P({ color: 0x2a2a2a, rough: 0.6 });
        const crink = texCanvas(256, 256, (c, w, h) => { c.fillStyle = '#8080ff'; c.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { c.fillStyle = `rgb(${100 + Math.random() * 56},${100 + Math.random() * 56},255)`; c.beginPath(); c.moveTo(Math.random() * w, Math.random() * h); c.lineTo(Math.random() * w, Math.random() * h); c.lineTo(Math.random() * w, Math.random() * h); c.fill(); } }); crink.colorSpace = THREE.NoColorSpace; gold.normalMap = crink;
        const gy = W.terrain(lx, lz);
        W.box(lx - 2, gy + 1.2, lz - 2, lx + 2, gy + 2.9, lz + 2, gold, { surf: 'metal' });
        W.box(lx - 1.4, gy + 2.9, lz - 1.3, lx + 1.4, gy + 4.6, lz + 1.3, grey, { surf: 'metal' });
        W.add(mesh(new THREE.CylinderGeometry(0.5, 0.9, 0.8, 16), dark, lx, gy + 0.8, lz));
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const leg = mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8), gold, lx + sx * 2.3, gy + 1.2, lz + sz * 2.3); leg.rotation.z = -sx * 0.35; leg.rotation.x = sz * 0.35; W.add(leg); W.add(mesh(new THREE.CylinderGeometry(0.35, 0.4, 0.08, 16), gold, lx + sx * 2.75, gy + 0.05, lz + sz * 2.75)); }
        for (let k = 0; k < 4; k++) W.box(lx - 0.4, gy, lz + 2.1 + (3 - k) * 0.35, lx + 0.4, gy + 0.35 + k * 0.42, lz + 2.4 + (3 - k) * 0.35, grey, { surf: 'metal', shadow: false });
        W.zones.lander = { x0: lx - 6, x1: lx + 6, z0: lz - 6, z1: lz + 6 };
        // a flag
        const fl = sign('WHAT?', { w: 1.5, h: 0.9, bg: '#f4f1ea', fg: '#c8202a', font: 'bold 220px Helvetica' }); fl.position.set(lx + 5, gy + 2.1, lz + 4); fl.material.side = THREE.DoubleSide; W.add(fl);
        W.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.7, 8), grey, lx + 4.23, gy + 1.35, lz + 4));
      }
      // the rover (solid)
      { const rx = 10, rz = -6, gy = W.terrain(rx, rz), ch = P({ color: 0x9a9a96, metal: 0.7, rough: 0.35 });
        W.box(rx - 1.1, gy + 0.55, rz - 1.6, rx + 1.1, gy + 0.85, rz + 1.6, ch, { surf: 'metal' });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) W.add(mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.22, 20).rotateZ(Math.PI / 2), P({ color: 0x55524c, metal: 0.6, rough: 0.5 }), rx + sx * 1.15, gy + 0.4, rz + sz * 1.2));
        W.add(mesh(new THREE.CylinderGeometry(0.02, 0.6, 0.3, 16, 1, true), ch, rx, gy + 1.9, rz + 1.2)); W.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.0, 6), ch, rx, gy + 1.35, rz + 1.2)); }
      // loose things on the moon (light, they fly)
      const rockM = S('rock_wall', { tile: 1, color: 0x8a8782 });
      for (let k = 0; k < 14; k++) { const r = rand(0.12, 0.4), g = new THREE.Group(); g.add(mesh(rockGeo(r), rockM, 0, r * 0.7, 0)); PR.add(g, { x: rand(-30, 30), z: rand(-30, 30), sound: 'soft', density: 1500, bounce: 0.25 }); }
      PR.add(await M('garden_gnome'), { x: -2, z: -2, sound: 'ceramic', density: 250, tag: 'gnome', name: 'gnome' });
      PR.add(await M('rubber_duck_toy'), { x: 3, z: -4, sound: 'rubber', density: 60, fit: 0.3 });
      for (const [n, x, z, snd] of [['metal_jerrycan_green', -9, -3, 'metal'], ['old_military_crate', -3, -12, 'wood'], ['metal_toolbox', 6, -10, 'metal'], ['portable_searchlight', 12, -3, 'metal'], ['vintage_suitcase', -12, -6, 'soft'], ['rusted_wheel_rim_01', 8, -1, 'metal'], ['sledgehammer_01', -1, -7, 'metal']])
        PR.add(await M(n), { x, z, sound: snd, density: 300 });
      // astronauts (they get helmets; you do not)
      for (let k = 0; k < 3; k++) npcs.push({ name: ['Astronaut Buzz-ish', 'Astronaut Neil-ish', 'Astronaut Sally-ish'][k], x: rand(-12, 12), z: rand(-14, 6), role: 'wander', area: { x0: -25, x1: 25, z0: -25, z1: 20 }, outfit: outfit(0xf2f2ee, 0xf2f2ee, 0xdedede, 0xffffff), hat: false, helmet: true });
      return { spawn: { x: 0, z: 4, yaw: Math.PI } };
    },
    tasks: [
      { id: 'jump', text: 'Jump 4 m high', check: (e, d) => e === 'air' && d.from === 'jump' && d.h >= 4 },
      { id: 'orbit', text: 'Slap an astronaut 10 m into the sky', check: (e, d, G) => e === 'tick' && G.npcs.some(n => n.state === 'fly' && n.pos.y - n.flyFromY >= 10) },
      { id: 'gnome', text: 'Put the garden gnome in the big crater', check: (e, d, G) => e === 'tick' && G.props.some(p => p.tag === 'gnome' && p.sleep && G.W.inZone('crater', p.pos)) },
      { id: 'lander', text: 'Flop off the top of the lander', check: (e, d, G) => e === 'flopStart' && G.W.inZone('lander', G.pos) && G.pos.y > 4 },
      { id: 'dance', text: 'Dance on the Moon for 5 seconds', check: (e, d, G) => e === 'tick' && G.danceT >= 5 },
      { id: 'dive', text: 'Do a 15 m flop-dive', check: (e, d) => e === 'flopLand' && d.dist >= 15 },
    ],
  },
];
export const MODELS_FOR = {};   // filled lazily
