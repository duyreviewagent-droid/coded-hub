// Throw_A_Baby_Simulator — the city. A 3x3 grid of downtown blocks around a central park, wrapped in a ring of
// avenues: four-lane streets with markings, crosswalks and working traffic lights, raised sidewalks with curbs,
// street trees, lamps, hydrants, benches and bins; mid-rise and tower buildings with glossy windows that light up at
// night and shopfronts on the ground floor; the park has lawns, paths, a fountain you can splash into, a trampoline,
// a sandbox and hedges. Everything is painted at load time (tex.js + canvases here); there are no image files.
// Also: the solid boxes you bump into or land on (in a spatial hash, so 100 people can query it every frame) and the sky.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './tex.js';

export const W = {
  scene: null, solids: [], lights: [], lamps: [], benches: [], spots: [], parked: [], signals: [], windowMats: [], shopFaces: [], doors: [], carts: [], buildings: [],
  fountain: { x: 0, z: 0, r: 4.6, wall: 0.55 }, trampoline: { x: 10, z: -16, r: 1.75, h: 0.75 }, sandbox: { x: -9, z: 15, w: 6, d: 5 },
  bounds: { x0: -121, x1: 121, z0: -121, z1: 121 }, M: null,
};
export const ROADS = [-111, -37, 37, 111];   // centre lines (x for north-south roads, z for east-west ones)
export const RW = 7, SIDE = 4, CURB = 0.15;    // road half width, sidewalk width, curb height
export const LANE = 2.3, PARK_LANE = 5.6;
const BLOCKS = [-74, 0, 74];
const rnd = TX.rng(20261223);
const R = (a, b) => a + (b - a) * rnd();

// ------------------------------------------------------------------ spatial hash of solids
const CELL = 6, HASH = new Map();
const hk = (i, j) => (i + 500) * 1000 + (j + 500);
function hashSolid(s) {
  for (let i = Math.floor(s.x0 / CELL); i <= Math.floor(s.x1 / CELL); i++)
    for (let j = Math.floor(s.z0 / CELL); j <= Math.floor(s.z1 / CELL); j++) {
      const k = hk(i, j); let a = HASH.get(k); if (!a) HASH.set(k, a = []); a.push(s);
    }
}
const NEAR = [];
let STAMP = 0;
export function solidsNear(x, z, r) {
  NEAR.length = 0; STAMP++;
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const a = HASH.get(hk(i, j)); if (!a) continue;
      for (const s of a) if (s.stamp !== STAMP) { s.stamp = STAMP; NEAR.push(s); }
    }
  return NEAR;
}
function solid(x0, z0, x1, z1, top, opt = {}) {
  const s = { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), top, y0: opt.y0 || 0, kind: opt.kind || 'thing', soft: opt.soft || 0, bounce: opt.bounce ?? 0.3, on: true, stamp: 0 };
  W.solids.push(s); hashSolid(s); return s;
}

// ------------------------------------------------------------------ geometry helpers (merged per material)
const BATCH = new Map();   // material -> [geometries]
function boxGeo(w, h, d, tile = 1, tileY = tile) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    let su, sv;
    if (nx > 0.5) { su = d; sv = h; } else if (ny > 0.5) { su = w; sv = d; } else { su = w; sv = h; }
    uv.setXY(i, uv.getX(i) * su / tile, uv.getY(i) * sv / (ny > 0.5 ? tile : tileY));
  }
  return g;
}
function put(geo, mat, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz));
  const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(m);
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  let a = BATCH.get(mat); if (!a) BATCH.set(mat, a = []); a.push(g);
}
function box(x, y, z, w, h, d, mat, opt = {}) {   // y = bottom
  put(boxGeo(w, h, d, opt.tile || 1, opt.tileY), mat, x, y + h / 2, z, opt.ry || 0);
  if (opt.solid !== false) solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y + h, { kind: opt.kind, y0: y, bounce: opt.bounce });
}
function flushBatches() {
  for (const [mat, list] of BATCH) {
    // big merges in chunks so frustum culling still helps
    const chunks = new Map();
    for (const g of list) {
      g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3());
      const k = Math.floor(c.x / 80) + ',' + Math.floor(c.z / 80); let a = chunks.get(k); if (!a) chunks.set(k, a = []); a.push(g);
    }
    for (const a of chunks.values()) {
      const geo = mergeGeometries(a, false); if (!geo) continue;
      const m = new THREE.Mesh(geo, mat); m.castShadow = !mat.userData.noCast; m.receiveShadow = true;
      W.scene.add(m);
    }
  }
  BATCH.clear();
}
const std = o => new THREE.MeshStandardMaterial(o);

// ------------------------------------------------------------------ painted facades
const cv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const ctex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
// a facade tile = 4 bays x 4 floors (12.8 m x 13.6 m). Returns material with colour, roughness/metal and lit-window maps.
const FACADES = [
  { wall: [168, 92, 70], noise: 22, win: 'punched', frame: [232, 226, 214], ww: 0.46, wh: 0.55, brick: true },   // red brick
  { wall: [214, 204, 186], noise: 12, win: 'punched', frame: [80, 80, 82], ww: 0.56, wh: 0.58 },                 // limestone
  { wall: [70, 86, 102], noise: 6, win: 'curtain', frame: [40, 46, 52], ww: 0.94, wh: 0.82 },                  // blue glass tower
  { wall: [150, 150, 148], noise: 14, win: 'band', frame: [60, 62, 66], ww: 1, wh: 0.5 },                      // concrete ribbon windows
  { wall: [196, 168, 128], noise: 16, win: 'punched', frame: [250, 248, 240], ww: 0.4, wh: 0.6, brick: true },   // tan brick
  { wall: [52, 58, 62], noise: 5, win: 'curtain', frame: [24, 26, 28], ww: 0.96, wh: 0.86, gold: true },       // dark glass
  { wall: [236, 232, 222], noise: 8, win: 'punched', frame: [40, 40, 44], ww: 0.62, wh: 0.5 },                  // white render
];
function facadeMaterial(k, seed) {
  const F = FACADES[k], r = TX.rng(seed), S = 512, BW = S / 4, FH = S / 4;
  const [c, g] = cv(S), [oc, og] = cv(S), [ec, eg] = cv(S), [hc, hg] = cv(S);
  // height sketch for the normal map: frames and sills stand out, glass sits deep in its reveal
  hg.fillStyle = 'rgb(128,128,128)'; hg.fillRect(0, 0, S, S);
  const fr = (x, y, w, h) => { g.fillStyle = `rgb(${F.frame})`; g.fillRect(x, y, w, h); hg.fillStyle = 'rgb(205,205,205)'; hg.fillRect(x, y, w, h); };
  // wall
  g.fillStyle = `rgb(${F.wall})`; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) { const v = (r() - 0.5) * F.noise; g.fillStyle = `rgba(${F.wall[0] + v | 0},${F.wall[1] + v | 0},${F.wall[2] + v | 0},0.5)`; g.fillRect(r() * S, r() * S, 1 + r() * 3, 1 + r() * 2); }
  if (F.brick) { g.strokeStyle = 'rgba(230,220,205,0.35)'; g.lineWidth = 0.8; for (let y = 0; y < S; y += 3.2) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); const o = (y / 3.2) % 2 ? 0 : 4; for (let x = o; x < S; x += 8) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 3.2); g.stroke(); } } hg.fillStyle = 'rgb(108,108,108)'; for (let y = 0; y < S; y += 3.2) { hg.fillRect(0, y, S, 0.9); const o = (y / 3.2) % 2 ? 0 : 4; for (let x = o; x < S; x += 8) hg.fillRect(x, y, 0.9, 3.2); } }
  og.fillStyle = 'rgb(0,225,0)'; og.fillRect(0, 0, S, S);   // R unused, G roughness, B metal
  eg.fillStyle = '#000'; eg.fillRect(0, 0, S, S);
  // floor lines (slab edges) and grime streaks
  for (let f = 0; f < 4; f++) { g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(0, f * FH, S, 3); hg.fillStyle = 'rgb(170,170,170)'; hg.fillRect(0, f * FH, S, 4); }
  for (let i = 0; i < 40; i++) { const x = r() * S, y = r() * S; const gr = g.createLinearGradient(0, y, 0, y + 60); gr.addColorStop(0, 'rgba(40,36,30,0.12)'); gr.addColorStop(1, 'rgba(40,36,30,0)'); g.fillStyle = gr; g.fillRect(x, y, 2 + r() * 4, 60); }
  const glass = (x, y, w, h, bx, fy) => {
    // dark interior with a sky-ish reflection gradient (the env map adds the real reflection on top)
    const gr = g.createLinearGradient(x, y, x, y + h);
    const tint = F.gold ? [58, 50, 34] : F.win === 'curtain' ? [34, 52, 70] : [30, 36, 42];
    gr.addColorStop(0, `rgb(${tint[0] + 30},${tint[1] + 34},${tint[2] + 40})`); gr.addColorStop(1, `rgb(${tint})`);
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    hg.fillStyle = 'rgb(20,20,20)'; hg.fillRect(x, y, w, h);
    // blinds / curtains / plants
    if (F.win !== 'curtain' && r() < 0.55) { g.fillStyle = `rgba(${200 + r() * 40 | 0},${190 + r() * 40 | 0},${170 + r() * 40 | 0},0.75)`; g.fillRect(x, y, w, h * (0.15 + r() * 0.5)); }
    og.fillStyle = `rgb(0,${F.win === 'curtain' ? 12 : 22},${F.win === 'curtain' ? 120 : 0})`; og.fillRect(x, y, w, h);
    if (r() < 0.38) { const L = 150 + r() * 105; eg.fillStyle = `rgb(${L},${L * (0.78 + r() * 0.12) | 0},${L * (0.5 + r() * 0.2) | 0})`; eg.fillRect(x + 1, y + 1, w - 2, h - 2); if (r() < 0.5) { eg.fillStyle = 'rgba(0,0,0,0.6)'; eg.fillRect(x + 1, y + 1, w - 2, h * (0.2 + r() * 0.4)); } }
  };
  for (let f = 0; f < 4; f++) {
    if (F.win === 'band') {
      const y = f * FH + FH * 0.28, h = FH * F.wh;
      fr(0, y - 3, S, h + 6);
      for (let b = 0; b < 8; b++) glass(b * S / 8 + 2, y, S / 8 - 4, h, b, f);
      continue;
    }
    for (let b = 0; b < 4; b++) {
      const w = BW * F.ww, h = FH * F.wh, x = b * BW + (BW - w) / 2, y = f * FH + (FH - h) * 0.45;
      fr(x - 3, y - 3, w + 6, h + 6);
      if (F.win === 'curtain') { glass(x, y, w / 2 - 1, h, b, f); glass(x + w / 2 + 1, y, w / 2 - 1, h, b, f); }
      else {
        glass(x, y, w, h, b, f);
        fr(x + w / 2 - 1.5, y, 3, h); fr(x, y + h * 0.35, w, 3);   // mullions
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x - 5, y + h + 3, w + 10, 5);   // sill shadow
        g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x - 5, y + h + 3, w + 10, 2); hg.fillStyle = 'rgb(240,240,240)'; hg.fillRect(x - 5, y + h + 2, w + 10, 5);
        if (F.brick && r() < 0.15) { g.fillStyle = 'rgb(40,40,44)'; g.fillRect(x - 8, y + h * 0.75, w + 16, 3); for (let i = 0; i < 6; i++) g.fillRect(x - 8 + i * (w + 16) / 5, y + h * 0.62, 2, h * 0.38 + 6); }   // fire-escape-ish rail
        if (r() < 0.12) { g.fillStyle = 'rgb(220,222,224)'; g.fillRect(x + w * 0.1, y + h - 14, w * 0.35, 12); g.fillStyle = 'rgb(140,140,140)'; g.fillRect(x + w * 0.1, y + h - 4, w * 0.35, 2); }   // window AC unit
      }
    }
  }
  const map = ctex(c), orm = ctex(oc, false), em = ctex(ec);
  const nm = TX.normalFromHeight(hc, 5); nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.anisotropy = 8;
  const mat = std({ map, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0, envMapIntensity: 1.25, normalMap: nm, normalScale: new THREE.Vector2(1.4, 1.4) });
  W.windowMats.push(mat);
  return mat;
}
const SHOPS = [
  ['CAFÉ LUNA', '#2b4a3a', '#f2e6c8', [196, 120, 60]], ['PIZZA 24/7', '#a3221a', '#fff4d0', [220, 60, 40]], ['PHARMACY', '#1f5f9a', '#ffffff', [40, 150, 90]],
  ['LAUNDROMAT', '#3a3f8a', '#e8f0ff', [90, 120, 200]], ['BOOKS & CO', '#5a3a24', '#f3e2c0', [120, 80, 50]], ['FRESH DELI', '#2f6b2f', '#fff8e0', [60, 140, 60]],
  ['BABY WORLD', '#d86aa0', '#ffffff', [240, 150, 190]], ['GYM', '#1c1c1e', '#f5d33a', [60, 60, 60]], ['NOODLE BAR', '#8a1c2c', '#ffe0a0', [200, 40, 60]],
  ['BANK', '#20324a', '#e6d9a8', [60, 80, 110]], ['FLOWERS', '#6a2f6a', '#fff0fa', [200, 90, 160]], ['DONUTS', '#e07a2a', '#fff6e8', [250, 170, 80]],
  ['MEGA MART', '#c8202a', '#ffffff', [230, 60, 60]],
];
function shopMaterial(i) {
  const [name, bg, fg, aw] = SHOPS[i % SHOPS.length], W2 = 1024, H2 = 720, r = TX.rng(77 + i);   // 6.4 m x 4.5 m
  const [c, g] = cv(W2, H2), [oc, og] = cv(W2, H2), [ec, eg] = cv(W2, H2);
  g.fillStyle = '#3a3836'; g.fillRect(0, 0, W2, H2);
  og.fillStyle = 'rgb(0,200,0)'; og.fillRect(0, 0, W2, H2); eg.fillStyle = '#000'; eg.fillRect(0, 0, W2, H2);
  // sign band
  g.fillStyle = bg; g.fillRect(0, 0, W2, 150);
  g.fillStyle = fg; g.font = 'bold 96px Helvetica, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, W2 / 2, 80, W2 - 80);
  eg.fillStyle = fg; eg.font = 'bold 96px Helvetica, Arial'; eg.textAlign = 'center'; eg.textBaseline = 'middle'; eg.fillText(name, W2 / 2, 80, W2 - 80);
  // pilasters + window
  g.fillStyle = '#4a4744'; g.fillRect(0, 150, 50, H2); g.fillRect(W2 - 50, 150, 50, H2);
  const wy = 190, wh = 440;
  const gr = g.createLinearGradient(0, wy, 0, wy + wh); gr.addColorStop(0, '#5a6670'); gr.addColorStop(1, '#1e2226'); g.fillStyle = gr; g.fillRect(60, wy, W2 - 120, wh);
  // goods inside
  // the shop seen through the glass: warm ceiling lights, shelves of goods, a counter, a customer or two
  { const lg = g.createLinearGradient(0, wy, 0, wy + wh); lg.addColorStop(0, 'rgba(255,226,170,0.35)'); lg.addColorStop(0.5, 'rgba(120,96,70,0.25)'); lg.addColorStop(1, 'rgba(20,18,16,0.4)'); g.fillStyle = lg; g.fillRect(60, wy, W2 - 120, wh);
    for (let k = 0; k < 4; k++) { g.fillStyle = 'rgba(255,240,210,0.55)'; g.fillRect(110 + k * 210, wy + 14, 120, 6); }
    for (let row = 0; row < 3; row++) { const sy = wy + 150 + row * 85; g.fillStyle = 'rgba(70,60,52,0.9)'; g.fillRect(90, sy, W2 - 460, 6);
      for (let x = 96; x < W2 - 380;) { const w = 10 + r() * 22, h = 18 + r() * 46; g.fillStyle = `rgba(${aw[0] * (0.5 + r() * 0.7) | 0},${aw[1] * (0.5 + r() * 0.7) | 0},${aw[2] * (0.5 + r() * 0.7) | 0},0.8)`; g.fillRect(x, sy - h, w, h); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + 2, sy - h * 0.6, w - 4, 4); x += w + 3 + r() * 4; } }
    g.fillStyle = 'rgba(40,32,28,0.9)'; g.fillRect(140, wy + wh - 120, 300, 120); g.fillStyle = 'rgba(120,100,80,0.8)'; g.fillRect(140, wy + wh - 124, 300, 8);
    for (let k = 0; k < 2; k++) { const px = 200 + r() * 400, ph = 150 + r() * 40; g.fillStyle = 'rgba(30,26,24,0.75)'; g.fillRect(px - 16, wy + wh - ph + 30, 32, ph - 30); g.beginPath(); g.arc(px, wy + wh - ph + 16, 16, 0, 7); g.fill(); } }
  g.fillStyle = 'rgba(220,220,210,0.16)'; g.beginPath(); g.moveTo(80, wy); g.lineTo(380, wy); g.lineTo(180, wy + wh); g.lineTo(80, wy + wh); g.fill();   // glare
  og.fillStyle = 'rgb(0,10,0)'; og.fillRect(60, wy, W2 - 120, wh);
  eg.fillStyle = 'rgb(190,165,120)'; eg.fillRect(60, wy, W2 - 120, wh);
  // door
  g.fillStyle = '#26262a'; g.fillRect(W2 - 330, wy + 10, 200, wh - 10); g.fillStyle = '#5b6770'; g.fillRect(W2 - 315, wy + 30, 170, wh - 60);
  g.fillStyle = '#c8c8c8'; g.fillRect(W2 - 300, wy + 230, 10, 60);
  g.fillStyle = '#5a5654'; g.fillRect(0, wy + wh, W2, H2 - wy - wh);   // kick plate
  const mat = std({ map: ctex(c), roughnessMap: ctex(oc, false), roughness: 1, metalness: 0, emissiveMap: ctex(ec), emissive: 0xffffff, emissiveIntensity: 0.05 });
  W.windowMats.push(mat); mat.userData.shop = true;
  return mat;
}
function roofTexture() {
  const [c, g] = cv(256), r = TX.rng(9);
  g.fillStyle = '#6b6966'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) { const v = 90 + r() * 40 | 0; g.fillStyle = `rgba(${v},${v - 2},${v - 5},0.5)`; g.fillRect(r() * 256, r() * 256, 2, 2); }
  g.strokeStyle = 'rgba(30,30,30,0.3)'; for (let i = 0; i < 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); }
  return ctex(c);
}
function crosswalkTexture() {
  const [c, g] = cv(256, 64); g.clearRect(0, 0, 256, 64);
  for (let x = 0; x < 256; x += 32) { g.fillStyle = 'rgba(240,240,236,0.92)'; g.fillRect(x + 4, 0, 20, 64); }
  return ctex(c);
}

// ------------------------------------------------------------------ materials
let M = null;
function materials() {
  const RL = TX.relief, g = TX.groundTextures();
  M = {
    grass: std({ ...RL(g.grass, 0.8), roughness: 0.95 }), dirt: std({ ...RL(g.dirt, 1), roughness: 1 }),
    asphalt: std({ ...RL(TX.asphaltTexture(), 1), roughness: 0.9 }),
    sidewalk: std({ ...RL(TX.sidewalkTexture(), 1), roughness: 0.88 }),
    curb: std({ ...RL(TX.concreteTexture(1.15), 1), roughness: 0.85 }),
    concrete: std({ ...RL(TX.concreteTexture(1.0), 1), roughness: 0.9 }),
    stone: std({ ...RL(TX.concreteTexture(1.25), 1), color: 0xe8e0d0, roughness: 0.7 }),
    brick: std({ ...RL(TX.brickTexture(), 1), roughness: 0.9 }),
    sand: std({ ...RL(TX.sandTexture(), 1), roughness: 1 }),
    bark: std({ ...RL(TX.barkTexture('oak'), 1), roughness: 0.95 }),
    wood: std({ ...RL(TX.woodGrainTexture([150, 104, 64], 14), 0.6), roughness: 0.6 }),
    roof: std({ map: roofTexture(), roughness: 0.95 }),
    black: std({ color: 0x1a1b1d, roughness: 0.45, metalness: 0.5 }),
    pole: std({ color: 0x2a2d30, roughness: 0.4, metalness: 0.7 }),
    steel: std({ color: 0x9aa0a6, roughness: 0.3, metalness: 0.9 }),
    red: std({ color: 0xb8221c, roughness: 0.4, metalness: 0.2 }), yellow: std({ color: 0xe8b81c, roughness: 0.5 }),
    green: std({ color: 0x2e5d36, roughness: 0.5, metalness: 0.3 }), blue: std({ color: 0x1f4f8f, roughness: 0.45, metalness: 0.2 }),
    white: std({ color: 0xf2f2ee, roughness: 0.6 }),
    lineY: std({ color: 0xe2b93a, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    lineW: std({ color: 0xe6e6e0, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    zebra: std({ map: crosswalkTexture(), transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    tramp: std({ color: 0x141416, roughness: 0.8 }), trampPad: std({ color: 0x2c74d8, roughness: 0.55 }),
    water: new THREE.MeshStandardMaterial({ color: 0x1f4f5c, roughness: 0.16, metalness: 0.05, transparent: true, opacity: 0.86, envMapIntensity: 0.32 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xbcd4e0, roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false }),
    awnings: [0, 1, 2, 3, 4, 5].map(i => std({ color: new THREE.Color().setHSL(i / 6, 0.55, 0.42), roughness: 0.85, side: THREE.DoubleSide })),
    lampHead: std({ color: 0x222222, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 }),
    sig: { r: std({ color: 0x220000, emissive: 0xff2010, emissiveIntensity: 0 }), y: std({ color: 0x221a00, emissive: 0xffb000, emissiveIntensity: 0 }), g: std({ color: 0x002210, emissive: 0x20ff70, emissiveIntensity: 0 }) },
    hedge: std({ map: TX.leafTexture(5, 'hedge'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }),
    hedgeCore: std({ color: 0x24381a, roughness: 1 }),
    trim: std({ ...RL(TX.concreteTexture(1.1), 0.6), color: 0xd4cfc6, roughness: 0.75 }),
    fin: std({ color: 0x2b3036, roughness: 0.35, metalness: 0.8 }),
    mat: std({ color: 0x2a2624, roughness: 1 }),
    pilaster: std({ ...RL(TX.concreteTexture(0.55), 0.5), color: 0x8a847c, roughness: 0.55 }),
    doorGlass: std({ color: 0x20262c, roughness: 0.08, metalness: 0.2, emissive: 0xffd9a0, emissiveIntensity: 0.18 }),
  };
  M.zebra.userData.noCast = true; M.lineY.userData.noCast = true; M.lineW.userData.noCast = true;
  const leafCols = [[66, 96, 40], [84, 110, 44], [58, 84, 34]];
  M.leaves = leafCols.map((c, i) => std({ map: TX.leafTexture(3 + i, 'oak'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 }));
  M.leafCore = std({ map: TX.leafCoreTexture([56, 80, 32]), roughness: 0.95 });
  M.facades = FACADES.map((_, k) => [facadeMaterial(k, 11 + k), facadeMaterial(k, 101 + k)]);
  M.shops = SHOPS.map((_, i) => shopMaterial(i));
  W.M = M;
}

// ------------------------------------------------------------------ the streets
function plane(x, z, w, d, mat, y = 0.002, tile = 4, ry = 0) {
  const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * d / tile);
  put(g, mat, x, y, z, ry);
}
function streets() {
  // asphalt everywhere under the city (the blocks sit on top)
  const ext = 260; plane(0, 0, ext, ext, M.asphalt, 0, 7);
  const L = 121;
  for (const c of ROADS) {
    for (let k = 0; k < ROADS.length + 1; k++) {
      // segments between intersections
      const a = k === 0 ? -L : ROADS[k - 1] + RW, b = k === ROADS.length ? L : ROADS[k] - RW;
      if (b - a < 1) continue;
      const m = (a + b) / 2, len = b - a;
      // centre double yellow
      plane(c - 0.12, m, 0.12, len, M.lineY, 0.004, 1); plane(c + 0.12, m, 0.12, len, M.lineY, 0.004, 1);
      plane(m, c - 0.12, len, 0.12, M.lineY, 0.004, 1); plane(m, c + 0.12, len, 0.12, M.lineY, 0.004, 1);
      // parking lane edge (solid white) and dashed lane split
      for (const s of [-1, 1]) {
        plane(c + s * 4.4, m, 0.12, len, M.lineW, 0.004, 1); plane(m, c + s * 4.4, len, 0.12, M.lineW, 0.004, 1);
      }
      // stop lines + crosswalks at the ends next to intersections
      for (const [end, dir] of [[a, 1], [b, -1]]) {
        if (Math.abs(end) > 119) continue;
        plane(c, end + dir * 1.6, RW * 2, 3, M.zebra, 0.005, 6.4);   // crosswalk on the north-south road
        plane(end + dir * 1.6, c, RW * 2, 3, M.zebra, 0.005, 6.4, Math.PI / 2);
      }
    }
  }
  // fix zebra orientation for east-west roads: (texture stripes run along u) — a rotated copy
  // sidewalk blocks with curbs, inner 3x3 + the outer ring
  for (const bx of BLOCKS) for (const bz of BLOCKS) {
    const h = 37 - RW;   // 30
    box(bx, 0, bz, h * 2, CURB, h * 2, M.sidewalk, { tile: 3, kind: 'sidewalk', bounce: 0.25 });
    // curb edge strips
    for (const [dx, dz, w, d] of [[0, h - 0.15, h * 2, 0.3], [0, -h + 0.15, h * 2, 0.3], [h - 0.15, 0, 0.3, h * 2], [-h + 0.15, 0, 0.3, h * 2]])
      put(boxGeo(w, CURB + 0.01, d, 1), M.curb, bx + dx, CURB / 2 + 0.003, bz + dz);
  }
  // outer ring sidewalks
  const o0 = 111 + RW, o1 = 140;
  for (const s of [-1, 1]) {
    box(0, 0, s * (o0 + o1) / 2, o1 * 2, CURB, o1 - o0, M.sidewalk, { tile: 3, kind: 'sidewalk' });
    box(s * (o0 + o1) / 2, 0, 0, o1 - o0, CURB, o0 * 2, M.sidewalk, { tile: 3, kind: 'sidewalk' });
  }
  // traffic lights at every inner intersection corner
  for (const x of ROADS) for (const z of ROADS) {
    if (Math.abs(x) > 100 && Math.abs(z) > 100) { signal(x, z, true); continue; }
    signal(x, z, false);
  }
}
// one signal head group per intersection (two poles on opposite corners, each with x-axis and z-axis faces)
function signal(x, z, corner) {
  const S = { x, z, phase: (Math.abs(x) + Math.abs(z)) % 2 ? 0 : 6, heads: [] };
  for (const [sx, sz] of [[1, 1], [-1, -1]]) {
    const px = x + sx * (RW + 0.6), pz = z + sz * (RW + 0.6);
    put(new THREE.CylinderGeometry(0.09, 0.11, 5.2, 10), M.pole, px, 2.6, pz);
    solid(px - 0.12, pz - 0.12, px + 0.12, pz + 0.12, 5.2, { kind: 'pole' });
    // arm over the road along x and along z
    put(new THREE.BoxGeometry(0.1, 0.1, RW), M.pole, px, 5.1, pz - sz * RW / 2);
    put(new THREE.BoxGeometry(RW, 0.1, 0.1), M.pole, px - sx * RW / 2, 5.1, pz);
    // heads: one faces traffic on the z road (seen by cars driving along z), one on the x road
    for (const axis of ['z', 'x']) {
      const hx = axis === 'z' ? px - sx * RW * 0.6 : px - sx * RW * 0.75, hz = axis === 'z' ? pz - sz * RW * 0.75 : pz - sz * RW * 0.6;
      const g = new THREE.Group(); g.position.set(axis === 'z' ? px : hx, 4.35, axis === 'z' ? hz : pz);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.0, 0.3), M.black); g.add(housing);
      const lamps = {};
      for (const [k, y] of [['r', 0.3], ['y', 0], ['g', -0.3]]) {
        const mat = M.sig[k].clone(); const l = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), mat);
        const l2 = l.clone(); l2.material = mat;
        // facing both ways along the road
        if (axis === 'z') { l.position.set(0, y, 0.16); l2.position.set(0, y, -0.16); l2.rotation.y = Math.PI; }
        else { l.position.set(0.19, y, 0); l.rotation.y = Math.PI / 2; l2.position.set(-0.19, y, 0); l2.rotation.y = -Math.PI / 2; }
        g.add(l, l2); lamps[k] = mat;
      }
      if (axis === 'x') housing.scale.set(0.84, 1, 1.2);
      W.scene.add(g); S.heads.push({ axis, lamps });
    }
  }
  W.signals.push(S);
}
// which axis has green at this intersection: 'x', 'z', or null (all red / amber)
export function signalState(S, t) {
  const c = (t + S.phase) % 24;
  if (c < 10) return { x: 'g', z: 'r' }; if (c < 12) return { x: 'y', z: 'r' };
  if (c < 22) return { x: 'r', z: 'g' }; return { x: 'r', z: 'y' };
}
export function updateSignals(t) {
  for (const S of W.signals) {
    const st = signalState(S, t);
    for (const h of S.heads) { const on = st[h.axis]; for (const k of ['r', 'y', 'g']) h.lamps[k].emissiveIntensity = on === k ? 3 : 0.02; }
  }
}

// ------------------------------------------------------------------ buildings
const TILE = 6.4, FACES = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const tileShop = (f, fi, k) => (f.shop + fi * 4 + k * 5) % SHOPS.length;   // neighbours are always different shops
// the point u metres along a face, counted from its left edge as you look at it from the street
function onFace(f, nx, nz, u) {
  const L = nx ? f.d : f.w;
  return nz === 1 ? [f.cx - L / 2 + u, f.cz + f.d / 2] : nz === -1 ? [f.cx + L / 2 - u, f.cz - f.d / 2] : nx === 1 ? [f.cx + f.w / 2, f.cz + L / 2 - u] : [f.cx - f.w / 2, f.cz - L / 2 + u];
}
function building(cx, cz, w, d, h, style, shop, seed) {
  const r = TX.rng(seed), fm = M.facades[style][seed % 2];
  const GF = 4.6;   // ground floor
  // ground floor shop band (slightly recessed under the facade)
  put(boxGeo(w - 0.36, GF, d - 0.36, 2), M.pilaster, cx, GF / 2 + CURB, cz);
  const face = { cx, cz, w: w - 0.3, d: d - 0.3, shop: shop % SHOPS.length };
  FACES.forEach(([nx, nz], fi) => {
    const L = nx ? face.d : face.w, n = Math.floor(L / TILE);
    for (let k = 0; k < n; k++) { const [x, z] = onFace(face, nx, nz, (k + 0.5) * TILE); put(new THREE.PlaneGeometry(TILE, GF), M.shops[tileShop(face, fi, k)], x, GF / 2 + CURB, z, Math.atan2(nx, nz)); }
  });
  // upper floors
  const up = h - GF;
  const gu = boxGeo(w, up, d, 12.8, 13.6);
  // shift V so floors line up from the bottom
  put(gu, fm, cx, GF + CURB + up / 2, cz);
  // real relief: slab ledges at every floor, corner pilasters and a cornice (punched / ribbon facades), or vertical
  // mullion fins on glass towers. Floors are 3.4 m from the top of the shop band, matching the painted facade.
  const F = FACADES[style], y0 = GF + CURB;
  const ring = (y, t, hgt, mat, out) => {
    put(boxGeo(w + out * 2, hgt, t), mat, cx, y, cz + d / 2 + out - t / 2); put(boxGeo(w + out * 2, hgt, t), mat, cx, y, cz - d / 2 - out + t / 2);
    put(boxGeo(t, hgt, d), mat, cx + w / 2 + out - t / 2, y, cz); put(boxGeo(t, hgt, d), mat, cx - w / 2 - out + t / 2, y, cz);
  };
  if (F.win === 'curtain') {
    for (let u = 3.2; u < w - 0.5; u += 3.2) for (const sz of [1, -1]) put(boxGeo(0.12, up, 0.36), M.fin, cx - w / 2 + u, y0 + up / 2, cz + sz * (d / 2 + 0.16));
    for (let u = 3.2; u < d - 0.5; u += 3.2) for (const sx of [1, -1]) put(boxGeo(0.36, up, 0.12), M.fin, cx + sx * (w / 2 + 0.16), y0 + up / 2, cz - d / 2 + u);
    for (let y = y0 + 3.4; y < CURB + h - 1; y += 3.4) ring(y, 0.2, 0.12, M.fin, 0.1);
  } else {
    const trim = F.brick ? M.stone : M.trim;
    for (let y = y0 + 3.4; y < CURB + h - 1; y += 3.4) ring(y, 0.3, 0.16, trim, 0.14);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) put(boxGeo(0.75, up, 0.75, 2), trim, cx + sx * (w / 2 - 0.22), y0 + up / 2, cz + sz * (d / 2 - 0.22));
    put(boxGeo(w + 0.9, 0.5, d + 0.9, 2), trim, cx, CURB + h - 0.3, cz);
    put(boxGeo(w + 0.6, 0.18, d + 0.6, 2), trim, cx, CURB + h - 0.66, cz);
  }
  // shop doors: the painted door of the tile nearest each face's middle (faces that open onto a pavement)
  const roofY = CURB + h + 0.25;
  const B = { cx, cz, w, d, h, seed, roofY, levels: Math.max(2, Math.floor((h - GF) / 3.4)), rails: [], spot: { x: cx, z: cz + 2.4 } };
  W.buildings.push(B); face.b = B; W.shopFaces.push(face);
  // the roof you can go up to: a stair hut with the lift, two benches, and railings that only matter while you're up there
  put(boxGeo(2.6, 2.7, 2.6, 2), M.concrete, cx, roofY + 1.35, cz); put(boxGeo(2.9, 0.15, 2.9, 2), M.stone, cx, roofY + 2.75, cz);
  put(boxGeo(1.3, 2.2, 0.06), M.steel, cx, roofY + 1.1, cz + 1.32); put(boxGeo(0.04, 2.1, 0.02), M.black, cx, roofY + 1.1, cz + 1.36);
  solid(cx - 1.3, cz - 1.3, cx + 1.3, cz + 1.3, roofY + 2.8, { kind: 'wall', y0: roofY });
  for (const [x0, z0, x1, z1] of [[cx - w / 2, cz + d / 2 - 0.3, cx + w / 2, cz + d / 2], [cx - w / 2, cz - d / 2, cx + w / 2, cz - d / 2 + 0.3], [cx + w / 2 - 0.3, cz - d / 2, cx + w / 2, cz + d / 2], [cx - w / 2, cz - d / 2, cx - w / 2 + 0.3, cz + d / 2]]) { const s = solid(x0, z0, x1, z1, roofY + 0.9, { kind: 'parapet', y0: roofY }); s.on = false; B.rails.push(s); }
  for (const sx of [-1, 1]) {
    const x = cx + sx * 3.2, z = cz + d / 2 - 2.2;
    put(boxGeo(1.6, 0.07, 0.45, 1), M.wood, x, roofY + 0.45, z); for (const lx of [-0.65, 0.65]) put(boxGeo(0.07, 0.42, 0.4), M.black, x + lx, roofY + 0.21, z);
    W.benches.push({ x, z, y: roofY + 0.45, ry: 0, used: null, roof: true });
  }
  // the roof cap (separate, roof material) and parapet
  put(boxGeo(w + 0.2, 0.25, d + 0.2, 4), M.roof, cx, CURB + h + 0.12, cz);
  for (const [dx, dz, ww, dd] of [[0, d / 2, w + 0.3, 0.3], [0, -d / 2, w + 0.3, 0.3], [w / 2, 0, 0.3, d], [-w / 2, 0, 0.3, d]]) put(boxGeo(ww, 0.9, dd, 2), M.concrete, cx + dx, CURB + h + 0.7, cz + dz);
  // shopfront relief: dark pilasters at every 6.4 m tile edge and a steel sill under the windows
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const L = nx ? d - 0.3 : w - 0.3;
    for (let u = 0; u <= L + 0.01; u += 6.4) {
      const uu = Math.min(u, L), t = -L / 2 + uu;
      let x, z; if (nz) { x = cx + (nz > 0 ? t : -t); z = cz + nz * (d / 2 - 0.15); } else { z = cz + (nx > 0 ? -t : t); x = cx + nx * (w / 2 - 0.15); }
      put(boxGeo(nz ? 0.34 : 0.16, GF - 0.3, nz ? 0.16 : 0.34, 1), M.pilaster, x + nx * 0.06, CURB + (GF - 0.3) / 2, z + nz * 0.06);
    }
    const sx = nx ? cx + nx * (w / 2 - 0.1) : cx, sz = nz ? cz + nz * (d / 2 - 0.1) : cz;
    put(boxGeo(nz ? L : 0.12, 0.06, nz ? 0.12 : L, 1), M.steel, sx, CURB + 0.6, sz);
  }
  // ledge between shop and offices
  put(boxGeo(w + 0.5, 0.35, d + 0.5, 2), M.stone, cx, CURB + GF + 0.1, cz);
  // awnings on every face
  const aw = M.awnings[seed % M.awnings.length];
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const len = nx ? d : w;
    for (let k = -len / 2 + 3.2; k < len / 2 - 2; k += 6.4) {
      if (r() < 0.35) continue;
      const geo = new THREE.BoxGeometry(4.2, 0.08, 1.4); geo.rotateX(nx ? 0 : (nz > 0 ? -0.35 : 0.35));
      if (nx) { geo.rotateZ(nx > 0 ? 0.35 : -0.35); }
      const ax = nx ? cx + nx * (w / 2 + 0.65) : cx + k, az = nz ? cz + nz * (d / 2 + 0.65) : cz + k;
      if (nx) { const g2 = new THREE.BoxGeometry(1.4, 0.08, 4.2); g2.rotateZ(nx > 0 ? -0.35 : 0.35); put(g2, aw, ax, CURB + 3.6, az); }
      else put(geo, aw, ax, CURB + 3.6, az);
    }
  }
  // rooftop clutter
  for (let i = 0; i < 2 + (r() * 4 | 0); i++) {   // along the back, clear of the door and the benches
    const bw = 1.4 + r() * 2, bh = 1 + r() * 1.4, bd = 1.2 + r() * 2;
    box(cx + (r() - 0.5) * (w - 6), roofY, cz - d / 2 + 2.4 + r() * (d / 2 - 6), bw, bh, bd, M.steel, { kind: 'furniture' });
  }
  if (r() < 0.35 && h < 40) {   // wooden water tower
    const wx = cx + (r() < 0.5 ? -1 : 1) * (w / 2 - 3.2), wz = cz + 0.5; solid(wx - 1.3, wz - 1.3, wx + 1.3, wz + 1.3, roofY + 6, { kind: 'furniture', y0: roofY });
    put(new THREE.CylinderGeometry(1.6, 1.6, 3, 16), M.wood, wx, CURB + h + 4.2, wz);
    put(new THREE.ConeGeometry(1.8, 1.2, 16), M.black, wx, CURB + h + 6.3, wz);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) put(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 6), M.pole, wx + a, CURB + h + 1.5, wz + b);
  }
  solid(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2, roofY, { kind: 'building', bounce: 0.35 });
}
function cityBlock(bx, bz, seed) {
  const r = TX.rng(seed), h = 26;   // buildable half size
  const layout = r() < 0.3 ? 1 : 2;   // one tower or 2x2
  if (layout === 1) {
    building(bx, bz, 40, 40, 60 + r() * 40, r() < 0.5 ? 2 : 5, seed, seed);
    // plaza ring is the leftover sidewalk; add planters
    for (const [dx, dz] of [[-22, -22], [22, -22], [-22, 22], [22, 22]]) planter(bx + dx, bz + dz);
    return;
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = 22 + r() * 2, d = 22 + r() * 2, cx = bx + sx * (h - w / 2), cz = bz + sz * (h - d / 2);
    const tall = r();
    building(cx, cz, w, d, tall < 0.25 ? 50 + r() * 30 : 16 + r() * 22, (r() * FACADES.length) | 0, (seed * 4 + sx + sz * 2 + 8) | 0, seed * 10 + sx * 3 + sz + 20);
  }
  // alleys: a dumpster
  put(boxGeo(1.8, 1.3, 1.1), M.green, bx + (r() - 0.5) * 4, CURB + 0.65, bz + 0.2); solid(bx - 1.5, bz - 0.5, bx + 1.5, bz + 0.8, CURB + 1.3, { kind: 'dumpster' });
}
function outerRing() {
  // facades all around beyond the outer avenue
  let i = 0;
  const o0 = 111 + RW + SIDE;
  for (const s of [-1, 1]) for (let k = -126; k < 126; k += 21) {
    const h = 18 + rnd() * 40, st = (rnd() * FACADES.length) | 0;
    building(k + 10.5, s * (o0 + 10), 20, 20, h, st, i++, 300 + i);
    building(s * (o0 + 10), k + 10.5, 20, 20, 18 + rnd() * 40, (rnd() * FACADES.length) | 0, i++, 300 + i);
  }
}

// ------------------------------------------------------------------ street furniture
const TREES = [];
function tree(x, z, s = 1) { TREES.push({ x, z, s }); solid(x - 0.2 * s, z - 0.2 * s, x + 0.2 * s, z + 0.2 * s, 3.2 * s, { kind: 'tree', bounce: 0.4 }); }
function buildTrees() {
  const n = TREES.length; if (!n) return;
  const trunkG = new THREE.CylinderGeometry(0.12, 0.2, 1, 9); trunkG.translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkG, M.bark, n); trunks.castShadow = true; trunks.receiveShadow = true;
  const core = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.5, 1), M.leafCore, n); core.castShadow = true;
  const clumpG = new THREE.IcosahedronGeometry(1, 2);
  const per = 9, clumps = M.leaves.map(m => { const im = new THREE.InstancedMesh(clumpG, m, Math.ceil(n * per / 3) + 3); im.castShadow = true; im.receiveShadow = true; im.count = 0; return im; });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  TREES.forEach((t, i) => {
    const r = TX.rng(Math.floor(t.x * 13 + t.z * 7 + 999)), s = t.s, th = 2.8 * s;
    m4.compose(v.set(t.x, t.y || 0, t.z), q.identity(), sc.set(s, th, s)); trunks.setMatrixAt(i, m4);
    m4.compose(v.set(t.x, (t.y || 0) + th + 1.1 * s, t.z), q.identity(), sc.set(s, 0.85 * s, s)); core.setMatrixAt(i, m4);
    for (let k = 0; k < per; k++) {
      const a = r() * 6.28, rr = r() * 1.3 * s, cy = (t.y || 0) + th + 0.6 * s + r() * 1.6 * s, c = (0.8 + r() * 0.7) * s;
      const im = clumps[(k + i) % 3];
      m4.compose(v.set(t.x + Math.cos(a) * rr, cy, t.z + Math.sin(a) * rr), q.setFromEuler(e.set(r() * 3, r() * 3, r() * 3)), sc.set(c, c * 0.8, c));
      im.setMatrixAt(im.count++, m4);
    }
  });
  W.scene.add(trunks, core, ...clumps);
}
function lamp(x, z, ry) {
  put(new THREE.CylinderGeometry(0.07, 0.1, 6, 10), M.pole, x, 3, z);
  const ax = Math.sin(ry), az = Math.cos(ry);
  put(new THREE.BoxGeometry(0.07, 0.07, 1.4), M.pole, x + ax * 0.7, 5.95, z + az * 0.7, ry);
  const hx = x + ax * 1.4, hz = z + az * 1.4;
  put(new THREE.BoxGeometry(0.34, 0.12, 0.6), M.lampHead, hx, 5.88, hz, ry);
  W.lamps.push({ x: hx, y: 5.75, z: hz });
  solid(x - 0.12, z - 0.12, x + 0.12, z + 0.12, 6, { kind: 'pole' });
}
function hydrant(x, z) {
  put(new THREE.CylinderGeometry(0.13, 0.15, 0.6, 10), M.red, x, CURB + 0.3, z);
  put(new THREE.SphereGeometry(0.14, 10, 6, 0, 6.3, 0, 1.6), M.red, x, CURB + 0.6, z);
  put(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 6).rotateZ(Math.PI / 2), M.red, x, CURB + 0.4, z);
  solid(x - 0.16, z - 0.16, x + 0.16, z + 0.16, CURB + 0.7, { kind: 'hydrant' });
}
function bin(x, z) {
  put(new THREE.CylinderGeometry(0.3, 0.26, 0.9, 12, 1, true), M.green, x, CURB + 0.45, z);
  put(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12), M.green, x, CURB + 0.92, z);
  solid(x - 0.3, z - 0.3, x + 0.3, z + 0.3, CURB + 0.96, { kind: 'bin' });
}
function bench(x, z, ry, y = CURB) {
  const s = Math.sin(ry), c = Math.cos(ry), P = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
  for (let i = 0; i < 3; i++) { const [px, pz] = P(0, -0.15 + i * 0.14); put(new THREE.BoxGeometry(1.7, 0.04, 0.12), M.wood, px, y + 0.45, pz, ry); }
  for (let i = 0; i < 2; i++) { const [px, pz] = P(0, -0.24); put(new THREE.BoxGeometry(1.7, 0.1, 0.03), M.wood, px, y + 0.62 + i * 0.14, pz, ry); }
  for (const sx of [-0.75, 0.75]) { const [px, pz] = P(sx, 0); put(new THREE.BoxGeometry(0.05, 0.45, 0.42), M.black, px, y + 0.22, pz, ry); }
  const along = Math.abs(s) > 0.5;
  solid(x - (along ? 0.26 : 0.85), z - (along ? 0.85 : 0.26), x + (along ? 0.26 : 0.85), z + (along ? 0.85 : 0.26), y + 0.47, { kind: 'bench', bounce: 0.2 });
  // seat spot: facing away from the back rest (+z local)
  const [sx2, sz2] = P(0, 0.05);
  W.benches.push({ x: sx2, z: sz2, y: y + 0.45, ry, used: null });
}
function planter(x, z) {
  box(x, CURB, z, 2.4, 0.6, 2.4, M.stone, { kind: 'planter', bounce: 0.3 });
  put(boxGeo(2.1, 0.05, 2.1), M.dirt, x, CURB + 0.6, z);
  TREES.push({ x, z, s: 0.8, y: CURB + 0.6 });
}
function busStop(x, z, ry) {
  const g = new THREE.Group(); g.position.set(x, CURB, z); g.rotation.y = ry;
  const add = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; m.receiveShadow = true; g.add(m); };
  add(new THREE.BoxGeometry(3.6, 0.08, 1.5), M.pole, 0, 2.5, 0);
  add(new THREE.BoxGeometry(3.4, 2.2, 0.04), M.glass, 0, 1.3, -0.7);
  for (const sx of [-1.75, 1.75]) add(new THREE.BoxGeometry(0.08, 2.5, 0.08), M.pole, sx, 1.25, -0.7);
  add(new THREE.BoxGeometry(2.6, 0.06, 0.4), M.steel, 0, 0.48, -0.45);
  W.scene.add(g);
  const along = Math.abs(Math.sin(ry)) > 0.5;
  solid(x - (along ? 0.8 : 1.8), z - (along ? 1.8 : 0.8), x + (along ? 0.8 : 1.8), z + (along ? 1.8 : 0.8), CURB + 2.55, { kind: 'shelter', y0: CURB + 2.4, bounce: 0.3 });
}
function sidewalkProps() {
  // along each inner block's four edges
  for (const bx of BLOCKS) for (const bz of BLOCKS) {
    const e = 37 - RW - 1.1;   // 28.9: tree / lamp line just inside the curb
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let k = -24; k <= 24; k += 8) {
        const x = nx ? bx + nx * e : bx + k, z = nz ? bz + nz * e : bz + k;
        const slot = (k + 24) / 8;
        if (slot % 3 === 0) lamp(x, z, nx ? (nx > 0 ? Math.PI / 2 : -Math.PI / 2) : (nz > 0 ? 0 : Math.PI));
        else if (slot % 3 === 1) { tree(x, z, 0.9 + rnd() * 0.3); put(boxGeo(1.3, 0.04, 1.3), M.dirt, x, CURB + 0.005, z); }
        else if (rnd() < 0.3) hydrant(x, z); else if (rnd() < 0.5) bin(x + (nx ? 0 : 1), z + (nz ? 0 : 1));
      }
      if (rnd() < 0.5 && !(bx === 0 && bz === 0)) busStop(nx ? bx + nx * (e + 0.25) : bx + 14, nz ? bz + nz * (e + 0.25) : bz + 14, nx ? (nx > 0 ? -Math.PI / 2 : Math.PI / 2) : (nz > 0 ? Math.PI : 0));
    }
  }
}

// ------------------------------------------------------------------ the park (centre block)
export const PARK = 26;
function park() {
  const P = PARK;
  // lawn quarters and paths (raised with the sidewalk)
  plane(0, 0, P * 2, P * 2, M.grass, CURB + 0.004, 5);
  for (const [w, d] of [[4, P * 2], [P * 2, 4]]) plane(0, 0, w, d, M.concrete, CURB + 0.008, 3);
  // ring path
  const ring = new THREE.RingGeometry(7.5, 10, 48, 1); ring.rotateX(-Math.PI / 2);
  { const uv = ring.attributes.uv, p = ring.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 3, p.getZ(i) / 3); }
  put(ring, M.concrete, 0, CURB + 0.009, 0);
  // fountain
  const F = W.fountain;
  put(new THREE.CylinderGeometry(F.r + 0.35, F.r + 0.45, F.wall, 48, 1, true), M.stone, 0, CURB + F.wall / 2, 0);
  put(new THREE.CylinderGeometry(F.r, F.r, F.wall, 48, 1, true), M.stone, 0, CURB + F.wall / 2, 0);
  const lip = new THREE.RingGeometry(F.r, F.r + 0.45, 48); lip.rotateX(-Math.PI / 2); put(lip, M.stone, 0, CURB + F.wall, 0);
  const floor = new THREE.CircleGeometry(F.r, 40); floor.rotateX(-Math.PI / 2); put(floor, M.concrete, 0, CURB + 0.02, 0);
  put(new THREE.CylinderGeometry(0.5, 0.8, 1.6, 20), M.stone, 0, CURB + 0.8, 0);
  put(new THREE.CylinderGeometry(1.6, 0.3, 0.35, 24), M.stone, 0, CURB + 1.75, 0);
  put(new THREE.CylinderGeometry(0.2, 0.3, 0.9, 12), M.stone, 0, CURB + 2.2, 0);
  const wg = new THREE.CircleGeometry(F.r - 0.02, 48); wg.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(wg, M.water); water.position.y = CURB + 0.38; water.receiveShadow = true; W.scene.add(water); W.water = water;
  const bowl = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24).rotateX(-Math.PI / 2), M.water); bowl.position.y = CURB + 1.93; W.scene.add(bowl);
  M.water.normalMap = rippleNormal(); M.water.normalScale = new THREE.Vector2(0.45, 0.45); M.water.normalMap.repeat.set(2.5, 2.5);
  // the sheet of water spilling over the upper bowl's rim, and the jet in the middle
  const curtainTex = fallTexture(); curtainTex.repeat.set(6, 1);
  const curtainMat = new THREE.MeshStandardMaterial({ map: curtainTex, alphaMap: curtainTex, color: 0xdfeef4, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.1, emissive: 0x6c8c9a, emissiveIntensity: 0.25 });
  const curtain = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.9, 1.5, 40, 1, true), curtainMat); curtain.position.y = CURB + 1.18; W.scene.add(curtain);
  const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.09, 0.9, 10, 1, true), curtainMat.clone()); jet.material.map = curtainTex.clone(); jet.material.alphaMap = jet.material.map; jet.position.y = CURB + 3.05; W.scene.add(jet);
  W.fall = [curtainTex, jet.material.map];
  // the fountain wall is a ring of solids (approximate with 16 boxes) — collisions for people; the baby uses the exact circle
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2, x = Math.cos(a) * (F.r + 0.2), z = Math.sin(a) * (F.r + 0.2);
    solid(x - 0.55, z - 0.55, x + 0.55, z + 0.55, CURB + F.wall, { kind: 'fountainWall' });
  }
  solid(-0.7, -0.7, 0.7, 0.7, CURB + 2.6, { kind: 'fountainPillar' });
  // trampoline
  const T = W.trampoline;
  const tg = new THREE.Group(); tg.position.set(T.x, CURB, T.z);
  const ringT = new THREE.Mesh(new THREE.TorusGeometry(T.r, 0.07, 8, 40), M.trampPad); ringT.rotation.x = Math.PI / 2; ringT.position.y = T.h; tg.add(ringT);
  const mat = new THREE.Mesh(new THREE.CircleGeometry(T.r - 0.1, 40).rotateX(-Math.PI / 2), M.tramp); mat.position.y = T.h - 0.04; tg.add(mat); W.trampMat = mat;
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; const l = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, T.h, 6), M.steel); l.position.set(Math.cos(a) * T.r, T.h / 2, Math.sin(a) * T.r); tg.add(l); }
  tg.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  W.scene.add(tg);
  solid(T.x - T.r * 0.75, T.z - T.r * 0.75, T.x + T.r * 0.75, T.z + T.r * 0.75, CURB + T.h - 0.05, { kind: 'trampoline', bounce: 0.92 });
  // sandbox
  const S = W.sandbox;
  for (const [dx, dz, w, d] of [[0, S.d / 2, S.w + 0.3, 0.15], [0, -S.d / 2, S.w + 0.3, 0.15], [S.w / 2, 0, 0.15, S.d], [-S.w / 2, 0, 0.15, S.d]]) box(S.x + dx, CURB, S.z + dz, w, 0.3, d, M.wood, { kind: 'sandboxEdge' });
  put(boxGeo(S.w, 0.2, S.d), M.sand, S.x, CURB + 0.1, S.z);
  solid(S.x - S.w / 2 + 0.1, S.z - S.d / 2 + 0.1, S.x + S.w / 2 - 0.1, S.z + S.d / 2 - 0.1, CURB + 0.2, { kind: 'sand', bounce: 0.05 });
  // a slide
  {
    const x = -10, z = -19;
    box(x, CURB, z, 1.2, 2.0, 1.2, M.red, { kind: 'slide' });
    const sl = new THREE.BoxGeometry(0.7, 0.06, 3.6); sl.rotateX(0.5); put(sl, M.yellow, x, CURB + 1.05, z + 2.2);
    for (let i = 0; i < 5; i++) put(new THREE.BoxGeometry(0.8, 0.05, 0.08), M.steel, x, CURB + 0.35 * i + 0.3, z - 0.75);
  }
  // hedges around the lawn corners, benches round the ring, trees
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    for (let k = 0; k < 6; k++) tree(sx * (22 - (k % 2) * 6), sz * (8 + k * 3), 1 + rnd() * 0.4);
    hedgeRow(sx * 25, sz * 14, 0.8, 18);
  }
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; bench(Math.cos(a) * 11, Math.sin(a) * 11, Math.atan2(-Math.cos(a), -Math.sin(a)), CURB); }
  for (const [x, z] of [[2.6, 16], [-2.6, -16], [16, 2.6], [-16, -2.6]]) lamp(x, z, 0);
  // activity spots for people
  W.spots.push({ kind: 'music', x: 6, z: 14, r: 4 });
  W.spots.push({ kind: 'yoga', x: -16, z: 20, r: 4 });
}
function hedgeRow(x, z, w, d) {
  box(x, CURB, z, w, 1.1, d, M.hedgeCore, { kind: 'hedge', bounce: 0.15 });
}

// ------------------------------------------------------------------ parked cars spots
function parkingSpots() {
  // along inner road segments on the parking lane, a few per segment
  for (const c of ROADS) for (let k = 0; k < 3; k++) {
    const m = BLOCKS[k];
    for (const s of [-1, 1]) {
      for (const off of [-16, 0, 16]) {
        if (rnd() < 0.45) continue;
        W.parked.push({ x: c + s * PARK_LANE, z: m + off + R(-2, 2), ry: s > 0 ? 0 : Math.PI });   // on a north-south road
        if (rnd() < 0.5) W.parked.push({ x: m + off + R(-2, 2), z: c + s * PARK_LANE, ry: s > 0 ? -Math.PI / 2 : Math.PI / 2 });   // east-west road
      }
    }
  }
}

// ------------------------------------------------------------------ build
export function buildWorld(scene) {
  W.scene = scene;
  materials();
  streets();
  park();
  let seed = 1;
  for (const bx of BLOCKS) for (const bz of BLOCKS) if (bx || bz) cityBlock(bx, bz, seed++ * 17);
  outerRing();
  sidewalkProps();
  vendorCarts();
  parkingSpots();
  flushBatches();
  buildTrees();
  grassBlades();
  placeDoors();
  // the zebra crossings on east-west roads need their stripes turned: re-made as rotated planes
  return W;
}

// ------------------------------------------------------------------ 3D grass in the park
// One instanced mesh of tufts (5 tapered blades each), only where the lawn is. A vertex shader sways the tips in
// gusts of wind; colour runs from dark roots to sunlit tips. W.grass.count is trimmed for lower graphics settings.
W.wind = { value: 0 };
function grassBlades() {
  const pos = [], col = [], r = TX.rng(4242);
  for (let b = 0; b < 5; b++) {
    const a = r() * Math.PI, ox = (r() - 0.5) * 0.2, oz = (r() - 0.5) * 0.2, h = 0.07 + r() * 0.09, w = 0.012 + r() * 0.008;
    const lean = (r() - 0.5) * 0.08, cx = Math.cos(a), sz = Math.sin(a);
    const P = (u, v) => [ox + cx * u * w + lean * v, v * h, oz + sz * u * w + lean * v * 0.5];
    const tri = [[-1, 0], [1, 0], [0.35, 0.55], [-1, 0], [0.35, 0.55], [-0.35, 0.55], [-0.35, 0.55], [0.35, 0.55], [0, 1]];
    for (const [u, v] of tri) { pos.push(...P(u * (1 - v * 0.6), v)); const k = 0.62 + v * 0.38; col.push(k * (0.95 + v * 0.06), k, k * 0.85); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  // blades are lit like the ground under them (normals point up) so the field doesn't sparkle
  const nrm = geo.attributes.normal; for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWind = W.wind;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float gust = sin(wp.x * 0.35 + uWind * 1.7) * 0.5 + sin(wp.z * 0.5 + uWind * 2.3) * 0.35 + sin((wp.x + wp.z) * 2.1 + uWind * 4.0) * 0.15;
      float bend = transformed.y * transformed.y * 7.0;
      transformed.x += (0.35 + gust) * 0.12 * bend; transformed.z += gust * 0.05 * bend;`);
  };
  const N = 30000, im = new THREE.InstancedMesh(geo, mat, N);
  im.receiveShadow = true; im.castShadow = false; im.frustumCulled = false;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const tint = new THREE.Color();
  let n = 0, tries = 0;
  while (n < N && tries++ < N * 4) {
    const x = (r() * 2 - 1) * (PARK - 0.4), z = (r() * 2 - 1) * (PARK - 0.4);
    if (surfaceAt(x, z) !== 'grass') continue;
    const S = W.sandbox; if (Math.abs(x - S.x) < S.w / 2 + 0.3 && Math.abs(z - S.z) < S.d / 2 + 0.3) continue;
    if (Math.abs(x) > 24.4 && Math.abs(z) > 4.5 && Math.abs(z) < 23.5) continue;   // hedges
    const k = 0.6 + r() * 0.5;
    m4.compose(v.set(x, CURB + 0.004, z), q.setFromEuler(e.set(0, r() * 6.28, 0)), sc.set(k, k * (0.8 + r() * 0.5), k));
    im.setMatrixAt(n, m4);
    im.setColorAt(n, tint.setHSL(0.21 + r() * 0.07, 0.42 + r() * 0.16, 0.3 + r() * 0.12));
    n++;
  }
  im.count = n; im.userData.max = n;
  W.scene.add(im); W.grass = im;
}


// ------------------------------------------------------------------ shop doors you can walk through
// Every 6.4 m tile is its own shop, and every one of them that faces a pavement gets a real door (frame, warm-lit
// glass, handle, mat). W.doors: { x, z, nx, nz, b: building, name }.
function placeDoors() {
  const DU = (1024 - 230) / 1024 * 6.4;   // the painted door's centre within a tile
  for (const f of W.shopFaces) FACES.forEach(([nx, nz], fi) => {
    const L = nx ? f.d : f.w, n = Math.floor(L / TILE);
    for (let k = 0; k < n; k++) {
      const [x, z] = onFace(f, nx, nz, k * TILE + DU);
      const ox = x + nx * 1.2, oz = z + nz * 1.2;
      if (Math.abs(ox) > 123 || Math.abs(oz) > 123 || !onSidewalk(ox, oz)) continue;
      if (solidsNear(ox, oz, 0).some(s => s.kind === 'building' && ox > s.x0 && ox < s.x1 && oz > s.z0 && oz < s.z1)) continue;
      const ry = Math.atan2(nx, nz);
      put(boxGeo(1.42, 2.78, 0.12), M.fin, x + nx * 0.04, CURB + 1.39, z + nz * 0.04, ry);
      put(boxGeo(1.12, 2.4, 0.05), M.doorGlass, x + nx * 0.11, CURB + 1.3, z + nz * 0.11, ry);
      put(boxGeo(0.05, 0.5, 0.06), M.steel, x + nx * 0.16 + nz * 0.42, CURB + 1.15, z + nz * 0.16 - nx * 0.42, ry);
      put(boxGeo(1.3, 0.025, 0.8), M.mat, x + nx * 0.55, CURB + 0.012, z + nz * 0.55, ry);
      W.doors.push({ x: x + nx * 0.6, z: z + nz * 0.6, nx, nz, b: f.b, name: SHOPS[tileShop(f, fi, k)][0] });
    }
  });
  flushBatches();   // without this the real doors stayed invisible until the first interior was built
}

// ------------------------------------------------------------------ park vendors: hot dogs, ice cream, coffee + a drinking fountain
function vendorCarts() {
  const cart = (x, z, ry, kind, name, body, stripe) => {
    const g = new THREE.Group(); g.position.set(x, CURB, z); g.rotation.y = ry;
    const add = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    const bm = std({ color: body, roughness: 0.35, metalness: 0.3 });
    add(new THREE.BoxGeometry(1.9, 0.85, 0.95), bm, 0, 0.75, 0);
    add(new THREE.BoxGeometry(1.95, 0.05, 1.0), M.steel, 0, 1.2, 0);
    for (const sx of [-0.7, 0.7]) { const w = add(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 16), M.black, sx, 0.28, 0.5); w.rotation.x = Math.PI / 2; }
    add(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6), M.pole, 0, 1.95, 0);
    const um = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.5, 12, 1, true), std({ map: stripeTex(stripe), side: THREE.DoubleSide, roughness: 0.8 })); um.position.y = 2.75; um.castShadow = true; g.add(um);
    const sign = add(new THREE.PlaneGeometry(1.6, 0.4), std({ map: TX.labelTexture([name], '#fff8e8', '#c0281c', 512, 128, 'bold 64px Helvetica'), roughness: 0.6 }), 0, 0.85, 0.48);
    sign.castShadow = false;
    W.scene.add(g);
    solid(x - 1, z - 1, x + 1, z + 1, CURB + 1.25, { kind: 'cart', bounce: 0.3 });
    const s = Math.sin(ry), c = Math.cos(ry);
    W.carts.push({ x, z, kind, name, ry, front: { x: x + s * 1.2, z: z + c * 1.2 }, vendor: { x: x - s * 0.95, z: z - c * 0.95, h: ry } });
  };
  cart(3.6, -12, -Math.PI / 2, 'hotdog', 'HOT DOGS', 0xc8c4bc, ['#d8261c', '#f4efe0']);
  cart(-3.6, 12.5, Math.PI / 2, 'icecream', 'ICE CREAM', 0xf3d6e4, ['#ff86b8', '#ffffff']);
  cart(-12.5, -3.4, 0, 'coffee', 'COFFEE', 0x3b2a20, ['#2f6b4a', '#f4efe0']);
  // drinking fountain
  put(new THREE.CylinderGeometry(0.22, 0.28, 0.95, 12), M.steel, 12.2, CURB + 0.48, 3.1);
  put(new THREE.CylinderGeometry(0.3, 0.26, 0.12, 14), M.steel, 12.2, CURB + 0.98, 3.1);
  solid(11.9, 2.8, 12.5, 3.4, CURB + 1.0, { kind: 'pole' });
  W.carts.push({ x: 12.2, z: 3.1, kind: 'drink', name: 'DRINKING FOUNTAIN', front: { x: 12.2, z: 3.9 } });
}
function rippleNormal() {
  const N = 256, h = new Float32Array(N * N), r = TX.rng(31);
  const waves = Array.from({ length: 9 }, () => ({ kx: Math.round((r() - 0.5) * 12), kz: Math.round((r() - 0.5) * 12), p: r() * 6.28, a: 0.4 + r() }));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let v = 0; for (const w of waves) v += Math.sin((w.kx * i + w.kz * j) / N * 6.283 + w.p) * w.a; h[j * N + i] = v * 0.05 + 0.5; }
  const t = TX.normalFromHeight(h, 3, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function fallTexture() {   // white streaks with soft gaps: alpha + colour for falling water
  const [c, g] = cv(128, 128), r = TX.rng(77);
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 70; i++) { const x = r() * 128, w = 1 + r() * 3, y = r() * 128, l = 30 + r() * 90, a = 0.25 + r() * 0.6; const gr = g.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, `rgba(255,255,255,0)`); gr.addColorStop(0.3, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x, y, w, l); g.fillRect(x, y - 128, w, l); }
  const t = ctex(c, false); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function stripeTex(cols) { const [c, g] = cv(256, 64); for (let i = 0; i < 16; i++) { g.fillStyle = cols[i % 2]; g.fillRect(i * 16, 0, 16, 64); } return ctex(c); }

// ------------------------------------------------------------------ interiors (built once each, far off the map, behind closed walls)
// kind: restaurant | store | bank | gym | home. Returns spots in world coords for game.js to use.
const IM = {};
function interiorMats() {
  if (IM.ready) return IM;
  const RL = TX.relief;
  Object.assign(IM, {
    ready: true,
    wood: std({ ...RL(TX.woodFloorTexture(5), 0.6), roughness: 0.55 }),
    tile: std({ ...RL(TX.tileTexture('#e4e0d8', '#bfb8ac', 9), 0.5), roughness: 0.35 }),
    carpet: std({ ...RL(TX.carpetTexture([120, 104, 92], 7), 0.6), roughness: 1 }),
    carpetGrey: std({ map: TX.carpetTexture([142, 148, 158], 12), roughness: 1 }), carpetDark: std({ map: TX.carpetTexture([58, 44, 84], 14), roughness: 1 }),
    rubber: std({ color: 0x2a2b2e, roughness: 0.95 }),
    ceil: std({ map: TX.ceilingTexture(), roughness: 0.9 }),
    counter: std({ map: TX.counterTexture('granite', 21), roughness: 0.25 }),
    cabinet: std({ ...RL(TX.woodGrainTexture([96, 64, 40], 14), 0.5), roughness: 0.5 }),
    white: std({ color: 0xf0eee8, roughness: 0.4 }),
    dark: std({ color: 0x1c1d20, roughness: 0.4, metalness: 0.3 }),
    leather: std({ map: TX.upholsteryTexture([120, 52, 40], 11), roughness: 0.6 }),
    fabric: std({ map: TX.upholsteryTexture([84, 96, 120], 12), roughness: 0.9 }),
    sheet: std({ color: 0xeef0f4, roughness: 0.85 }), blanket: std({ map: TX.upholsteryTexture([70, 110, 150], 13), roughness: 0.9 }),
    lightPanel: std({ color: 0xffffff, emissive: 0xfff2dc, emissiveIntensity: 1.6 }),
    screen: std({ color: 0x07080a, emissive: 0x2a5cbf, emissiveIntensity: 0.18, roughness: 0.15, metalness: 0.4 }),
    mirror: std({ color: 0xffffff, roughness: 0.02, metalness: 1 }),
    plant: std({ map: TX.leafTexture(4, 'oak'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 }),
    pot: std({ color: 0x8a4a2a, roughness: 0.8 }),
    skyline: std({ color: 0x000000, emissiveMap: skylineTexture(), emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.1 }),
    view: std({ color: 0x000000, emissiveMap: viewTexture(), emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.1 }),
  });
  return IM;
}
function skylineTexture() {   // the view from an upper floor: sky, hazy towers, roofs below
  const [c, g] = cv(512, 256), r = TX.rng(71), sk = g.createLinearGradient(0, 0, 0, 200); sk.addColorStop(0, '#6fa3d6'); sk.addColorStop(1, '#eee3d2'); g.fillStyle = sk; g.fillRect(0, 0, 512, 256);
  for (let layer = 0; layer < 3; layer++) for (let x = -20; x < 512; x += 18 + r() * 34) {
    const h = 40 + r() * (110 - layer * 18), w = 20 + r() * 34, base = 190 + layer * 34, t = 178 - layer * 44 + r() * 18 | 0; g.fillStyle = `rgb(${t - 8},${t},${t + 12 - layer * 8})`; g.fillRect(x, base - h, w, h + 90);
    g.fillStyle = `rgba(30,42,58,${0.2 + layer * 0.17})`; for (let yy = base - h + 5; yy < 256; yy += 8) for (let xx = x + 3; xx < x + w - 4; xx += 6) if (r() < 0.75) g.fillRect(xx, yy, 3, 4);
  }
  const t = ctex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
function viewTexture() {   // the street seen through a shop window: sky, facades with lit windows, parked cars, passers-by
  const [c, g] = cv(512, 256), r = TX.rng(55);
  const sk = g.createLinearGradient(0, 0, 0, 160); sk.addColorStop(0, '#8fb4d8'); sk.addColorStop(1, '#dfe6ea'); g.fillStyle = sk; g.fillRect(0, 0, 512, 256);
  for (let x = -20; x < 512; x += 50 + r() * 50) { const h = 90 + r() * 120, w = 60 + r() * 70, t = 120 + r() * 60 | 0; g.fillStyle = `rgb(${t},${t - 10},${t - 24})`; g.fillRect(x, 190 - h, w, h); g.fillStyle = 'rgba(40,50,60,0.75)'; for (let yy = 200 - h; yy < 170; yy += 16) for (let xx = x + 6; xx < x + w - 8; xx += 13) g.fillRect(xx, yy, 7, 9); }
  g.fillStyle = '#6b6966'; g.fillRect(0, 190, 512, 22); g.fillStyle = '#3c3d40'; g.fillRect(0, 212, 512, 44);
  for (let i = 0; i < 5; i++) { g.fillStyle = ['#7a1e1a', '#d8d6d0', '#1e2a3a', '#c8a020', '#2050a0'][i]; const x = 20 + i * 105; g.fillRect(x, 216, 70, 20); g.fillRect(x + 12, 206, 42, 12); }
  for (let i = 0; i < 9; i++) { g.fillStyle = '#2a2624'; const x = r() * 512; g.fillRect(x, 168, 6, 24); g.beginPath(); g.arc(x + 3, 164, 4, 0, 7); g.fill(); }
  const t = ctex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
function boardTexture(title, items, bg, fg) {
  const [c, g] = cv(1024, 512); g.fillStyle = '#1d1f1e'; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 110); g.fillStyle = fg; g.font = 'bold 72px Helvetica'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(title, 512, 58, 980);
  g.textAlign = 'left'; g.font = '600 44px Helvetica';
  items.forEach((it, i) => { const y = 160 + i * 66; g.fillStyle = '#f2ead8'; g.fillText(`${i + 1}. ${it.n}`, 50, y, 760); g.textAlign = 'right'; g.fillStyle = '#ffd36f'; g.fillText(it.work ? 'JOB +$' + it.work * 15 : it.withdraw ? 'ATM' : it.p ? '$' + it.p.toFixed(2) : 'FREE', 975, y); g.textAlign = 'left'; });
  return ctex(c);
}
function shelfTexture(seed) {
  const [c, g] = cv(512, 256), r = TX.rng(seed);
  g.fillStyle = '#e8e6e0'; g.fillRect(0, 0, 512, 256);
  for (let row = 0; row < 4; row++) {
    const y0 = row * 64; g.fillStyle = '#c9c6be'; g.fillRect(0, y0 + 56, 512, 8);
    for (let x = 4; x < 508;) {
      const w = 14 + r() * 26, h = 22 + r() * 30, hue = r() * 360;
      g.fillStyle = `hsl(${hue},${55 + r() * 30}%,${40 + r() * 25}%)`;
      if (r() < 0.3) { g.beginPath(); g.roundRect(x, y0 + 56 - h, w * 0.7, h, 5); g.fill(); x += w * 0.7 + 3; continue; }
      g.fillRect(x, y0 + 56 - h, w, h); g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(x + 2, y0 + 56 - h * 0.65, w - 4, h * 0.22);
      x += w + 2;
    }
  }
  return ctex(c);
}
export function buildInterior(def, ox, oz) {
  const I = interiorMats(), [RW2, RD, RH] = def.kind === 'mall' ? [24, 18, 7.6] : def.kind === 'cinema' ? [16, 14, 5] : [16, 12, 4.2];
  const VIEW = def.floor ? I.skyline : I.view;
  const P = (x, z) => [ox + x, oz + z];
  const bx = (x, y, z, w, h, d, mat, o = {}) => box(ox + x, y, oz + z, w, h, d, mat, o);
  const floorMat = def.kind === 'restaurant' ? I.wood : def.kind === 'office' ? I.carpetGrey : def.kind === 'arcade' || def.kind === 'cinema' ? I.carpetDark : def.kind === 'home' ? I.wood : def.kind === 'hotel' ? I.carpet : def.kind === 'gym' ? I.rubber : I.tile;
  const wallMat = std({ ...TX.relief(TX.wallpaperTexture(def.seed || 3, def.wall || '#d8cfc0'), 0.4), roughness: 0.9 });
  // shell
  put(boxGeo(RW2, 0.1, RD, def.kind === 'home' ? 3 : 2), floorMat, ox, -0.05, oz);
  put(boxGeo(RW2, 0.1, RD, 4), I.ceil, ox, RH + 0.05, oz);
  for (const [x, z, w, d] of [[0, -RD / 2 - 0.15, RW2 + 0.6, 0.3], [0, RD / 2 + 0.15, RW2 + 0.6, 0.3], [-RW2 / 2 - 0.15, 0, 0.3, RD], [RW2 / 2 + 0.15, 0, 0.3, RD]]) {
    put(boxGeo(w, RH, d, 2.5), wallMat, ox + x, RH / 2, oz + z);
    solid(ox + x - w / 2, oz + z - d / 2, ox + x + w / 2, oz + z + d / 2, 40, { kind: 'wall', bounce: 0.4 });
  }
  // skirting + crown
  for (const [x, z, w, d] of [[0, -RD / 2 + 0.02, RW2, 0.04], [0, RD / 2 - 0.02, RW2, 0.04], [-RW2 / 2 + 0.02, 0, 0.04, RD], [RW2 / 2 - 0.02, 0, 0.04, RD]]) { put(boxGeo(w, 0.14, d), I.white, ox + x, 0.07, oz + z); put(boxGeo(w, 0.1, d), I.white, ox + x, RH - 0.05, oz + z); }
  // front: the door and two big windows onto the "street"
  put(boxGeo(1.4, 2.6, 0.1), I.dark, ox, 1.3, oz + RD / 2 - 0.05); if (def.floor) { for (const sx of [-1, 1]) put(boxGeo(0.56, 2.3, 0.05), M.steel, ox + sx * 0.29, 1.17, oz + RD / 2 - 0.12); put(boxGeo(0.14, 0.2, 0.03), I.lightPanel, ox + 0.95, 1.25, oz + RD / 2 - 0.03); }
  else put(new THREE.BoxGeometry(1.1, 2.2, 0.04), I.view, ox, 1.25, oz + RD / 2 - 0.1);
  for (const sx of [-1, 1]) { put(new THREE.BoxGeometry(5.2, 2.4, 0.04), VIEW, ox + sx * 4.6, 1.75, oz + RD / 2 - 0.08); put(boxGeo(5.4, 0.1, 0.2), I.dark, ox + sx * 4.6, 0.52, oz + RD / 2 - 0.1); put(boxGeo(5.4, 0.1, 0.2), I.dark, ox + sx * 4.6, 2.98, oz + RD / 2 - 0.1); }
  // ceiling lights
  const lights = [];
  for (const [x, z] of [[-4, -2.5], [4, -2.5], [-4, 2.5], [4, 2.5]]) { put(boxGeo(1.2, 0.05, 1.2), I.lightPanel, ox + x, RH - 0.03, oz + z); lights.push([ox + x, RH - 0.4, oz + z]); }
  const out = { ox, oz, W: RW2, D: RD, H: RH, lights, door: { x: ox, z: oz + RD / 2 - 0.7 }, spawn: { x: ox, z: oz + RD / 2 - 1.4, h: Math.PI }, seats: [], staff: null, spots: {}, people: null, kind: def.kind };
  if (def.kind === 'mall') for (const x of [-7, 7]) for (const z of [-6, 5]) lights.push([ox + x, z < 0 ? 3.3 : 5, oz + z]);
  const chair = (x, z, ry, mat = I.cabinet) => {
    const s = Math.sin(ry), c = Math.cos(ry), Q = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
    put(boxGeo(0.46, 0.05, 0.46), mat, ox + x, 0.45, oz + z, ry);
    { const [px, pz] = Q(0, -0.21); put(boxGeo(0.46, 0.5, 0.05), mat, ox + px, 0.72, oz + pz, ry); }
    for (const [lx, lz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) { const [px, pz] = Q(lx, lz); put(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 6), I.dark, ox + px, 0.225, oz + pz); }
    const seat = { x: ox + x, z: oz + z, y: 0.45, ry, used: null, inside: true }; W.benches.push(seat); out.seats.push(seat); return seat;
  };
  const table = (x, z, r = 0.55) => {
    put(new THREE.CylinderGeometry(r, r, 0.04, 24), I.counter, ox + x, 0.76, oz + z);
    put(new THREE.CylinderGeometry(0.05, 0.05, 0.74, 8), I.dark, ox + x, 0.37, oz + z);
    put(new THREE.CylinderGeometry(0.28, 0.3, 0.03, 16), I.dark, ox + x, 0.015, oz + z);
    solid(ox + x - r * 0.8, oz + z - r * 0.8, ox + x + r * 0.8, oz + z + r * 0.8, 0.78, { kind: 'furniture', bounce: 0.3 });
  };
  const plant = (x, z) => { put(new THREE.CylinderGeometry(0.25, 0.2, 0.45, 12), I.pot, ox + x, 0.22, oz + z); for (let k = 0; k < 4; k++) put(new THREE.PlaneGeometry(0.8, 0.9), I.plant, ox + x, 0.9, oz + z, k * 0.8); solid(ox + x - 0.25, oz + z - 0.25, ox + x + 0.25, oz + z + 0.25, 1.2, { kind: 'furniture' }); };
  const counter = (x, z, w, mat = I.cabinet) => {
    bx(x, 0, z, w, 1.0, 0.8, mat, { kind: 'furniture', bounce: 0.3, tile: 1.5 });
    put(boxGeo(w + 0.1, 0.05, 0.9), I.counter, ox + x, 1.03, oz + z);
  };
  if (def.kind === 'cinema') {
    // the popcorn stand by the door
    counter(-5.6, 4.7, 2.6); put(boxGeo(0.7, 0.8, 0.6), M.glass, ox - 5.9, 1.45, oz + 4.7); put(boxGeo(0.6, 0.35, 0.5), M.yellow, ox - 5.9, 1.25, oz + 4.7); put(boxGeo(0.72, 0.12, 0.62), M.red, ox - 5.9, 1.9, oz + 4.7);
    out.staff = { x: ox - 5.4, z: oz + 5.7, h: Math.PI }; out.spots.counter = { x: ox - 5.6, z: oz + 3.6 };
  } else if (def.items.length) {
    // the counter, a till, the menu board and someone to serve you
    counter(0, -4, 6);
    put(boxGeo(0.4, 0.3, 0.35), I.dark, ox + 1.6, 1.2, oz - 4); put(boxGeo(0.34, 0.2, 0.02), I.screen, ox + 1.6, 1.42, oz - 3.86);
    put(new THREE.BoxGeometry(5.6, 2.8, 0.04).scale(def.kind === 'mall' ? 0.7 : 1, def.kind === 'mall' ? 0.7 : 1, 1), std({ map: boardTexture(def.name, def.items, def.bg, def.fg), emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0, roughness: 0.6 }), ox, def.kind === 'mall' ? 2.2 : 2.6, oz - RD / 2 + 0.03);
    out.staff = { x: ox, z: oz - 5, h: 0 };
    out.spots.counter = { x: ox, z: oz - 3.1 };
    plant(-7.2, 5.2); plant(7.2, 5.2);
  }
  floorRooms(def, out, { I, bx, put, table, chair, plant, counter, ox, oz, RW2, RD, RH });
  if (def.kind === 'restaurant') {
    for (const [tx, tz] of [[-4.6, -0.6], [4.6, -0.6], [-4.6, 2.9], [4.6, 2.9], [-6.6, -3.6], [6.6, -3.6]]) { table(tx, tz); chair(tx - 0.8, tz, Math.PI / 2); chair(tx + 0.8, tz, -Math.PI / 2); }
    // a drinks fridge and a coffee machine behind the counter
    bx(-5.5, 0, -5.4, 1.2, 2.1, 0.8, I.white, { kind: 'furniture' }); put(new THREE.BoxGeometry(1.0, 1.7, 0.02), I.view, ox - 5.5, 1.2, oz - 4.99);
    put(boxGeo(0.5, 0.55, 0.45), I.dark, ox - 1.8, 1.32, oz - 4.1);
  }
  if (def.kind === 'store') {
    const sm = [0, 1, 2].map(k => std({ map: shelfTexture((def.seed || 1) * 7 + k), roughness: 0.6 }));
    for (const [x, z, w, d, k] of [[-7.4, 0.6, 0.8, 7, 0], [7.4, 0.6, 0.8, 7, 1], [-3.4, 0.8, 1.2, 5.5, 2], [3.4, 0.8, 1.2, 5.5, 0]]) bx(x, 0, z, w, 1.9, d, sm[k], { kind: 'furniture', bounce: 0.3, tile: 2, tileY: 1.9 });
  }
  if (def.kind === 'bank') {
    put(boxGeo(6, 1.2, 0.03), M.glass, ox, 1.65, oz - 3.65);
    bx(-7.5, 0, 0, 0.6, 1.7, 0.9, I.dark, { kind: 'furniture' }); put(boxGeo(0.02, 0.45, 0.6), I.screen, ox - 7.19, 1.3, oz);
    out.spots.atm = { x: ox - 6.6, z: oz };
    for (const x of [3.5, 5.5]) { bx(x, 0, 2.6, 1.8, 0.45, 0.6, I.leather, { kind: 'furniture' }); const s = { x: ox + x, z: oz + 2.6, y: 0.45, ry: Math.PI, used: null, inside: true }; W.benches.push(s); out.seats.push(s); }
  }
  if (def.kind === 'gym') {
    for (const z of [-1, 1.5, 4]) { bx(-6.4, 0, z, 1.0, 0.25, 2.0, I.dark, { kind: 'furniture' }); put(boxGeo(0.06, 1.2, 0.06), I.dark, ox - 6.4 - 0.4, 0.85, oz + z - 0.8); put(boxGeo(0.06, 1.2, 0.06), I.dark, ox - 6.4 + 0.4, 0.85, oz + z - 0.8); put(boxGeo(0.9, 0.3, 0.1), I.screen, ox - 6.4, 1.45, oz + z - 0.8); }
    put(boxGeo(0.04, 2.6, 9), I.mirror, ox + RW2 / 2 - 0.05, 1.6, oz);
    bx(5.6, 0, 1, 1.6, 0.5, 0.5, I.leather, { kind: 'furniture' });
    out.spots.treadmill = { x: ox - 6.4, z: oz + 1.5 };
  }
  if (def.kind === 'home') {
    // bed, crib, kitchen with fridge, sofa facing the TV, a dining table and a changing table
    bx(-5.6, 0, -4.2, 2.0, 0.5, 2.6, I.cabinet, { kind: 'furniture', bounce: 0.6 });
    put(boxGeo(1.9, 0.22, 2.4), I.sheet, ox - 5.6, 0.6, oz - 4.2); put(boxGeo(1.92, 0.12, 1.5), I.blanket, ox - 5.6, 0.72, oz - 3.6);
    put(boxGeo(0.7, 0.14, 0.4), I.sheet, ox - 6.1, 0.78, oz - 5.2); put(boxGeo(0.7, 0.14, 0.4), I.sheet, ox - 5.1, 0.78, oz - 5.2);
    put(boxGeo(2.1, 1.1, 0.1), I.cabinet, ox - 5.6, 0.55, oz - 5.55);
    out.spots.bed = { x: ox - 5.6, z: oz - 2.5 };
    // crib
    bx(-2.4, 0, -5.0, 1.3, 0.35, 0.75, I.white, { kind: 'furniture', bounce: 0.7 });
    for (let i = 0; i <= 10; i++) { put(new THREE.CylinderGeometry(0.015, 0.015, 0.6, 5), I.white, ox - 3.0 + i * 0.12, 0.65, oz - 4.63); put(new THREE.CylinderGeometry(0.015, 0.015, 0.6, 5), I.white, ox - 3.0 + i * 0.12, 0.65, oz - 5.37); }
    put(boxGeo(1.3, 0.05, 0.05), I.white, ox - 2.4, 0.96, oz - 4.63); put(boxGeo(1.3, 0.05, 0.05), I.white, ox - 2.4, 0.96, oz - 5.37);
    out.spots.crib = { x: ox - 2.4, z: oz - 4.0, bx: ox - 2.4, by: 0.42, bz: oz - 5.0 };
    // kitchen
    counter(4.6, -5.4, 4.6);
    bx(7.4, 0, -5.4, 0.9, 2.0, 0.8, std({ map: TX.fridgeDoorTexture(), roughness: 0.3, metalness: 0.6 }), { kind: 'furniture' });
    put(boxGeo(0.7, 0.04, 0.55), I.dark, ox + 3.6, 1.07, oz - 5.4);
    out.spots.fridge = { x: ox + 6.6, z: oz - 4.4 }; out.spots.stove = { x: ox + 3.6, z: oz - 4.4 };
    // sofa + TV
    bx(4.5, 0, 3.6, 2.6, 0.42, 0.9, I.fabric, { kind: 'furniture', bounce: 0.6 }); put(boxGeo(2.6, 0.5, 0.25), I.fabric, ox + 4.5, 0.7, oz + 4.0);
    for (const sx of [-0.7, 0.7]) { const s = { x: ox + 4.5 + sx, z: oz + 3.45, y: 0.45, ry: Math.PI, used: null, inside: true }; W.benches.push(s); out.seats.push(s); }
    bx(4.5, 0, 0.2, 2.0, 0.5, 0.45, I.cabinet, { kind: 'furniture' }); put(boxGeo(1.7, 0.95, 0.05), I.screen, ox + 4.5, 1.05, oz + 0.2);
    out.spots.tv = { x: ox + 4.5, z: oz + 0.2 };
    // dining table + chairs
    table(-3, 2.2, 0.7); chair(-3.9, 2.2, Math.PI / 2); chair(-2.1, 2.2, -Math.PI / 2);
    // changing table
    bx(-7.4, 0, 1.0, 0.7, 0.95, 1.1, I.white, { kind: 'furniture' }); put(boxGeo(0.6, 0.08, 1.0), I.blanket, ox - 7.4, 0.99, oz + 1.0);
    out.spots.change = { x: ox - 6.6, z: oz + 1.0 };
    // rug + plant
    put(boxGeo(3.4, 0.01, 2.4, 3.4), std({ map: TX.upholsteryTexture([150, 70, 60], 17), roughness: 1 }), ox + 4.5, 0.006, oz + 1.9);
    plant(7.2, 5.2);
    // bathroom corner: a toilet and a glass shower stall
    bx(-7.55, 0, 3.6, 0.5, 0.42, 0.42, I.white, { kind: 'furniture' }); put(boxGeo(0.22, 0.75, 0.5), I.white, ox - 7.85, 0.75, oz + 3.6);
    put(new THREE.CylinderGeometry(0.22, 0.2, 0.06, 18), I.white, ox - 7.4, 0.45, oz + 3.6);
    put(boxGeo(1.2, 0.08, 1.2), I.white, ox - 7.35, 0.04, oz - 1.55);
    for (const [x, z, w, d] of [[-6.76, -1.55, 0.03, 1.2], [-7.35, -0.96, 1.2, 0.03], [-7.35, -2.14, 1.2, 0.03]]) put(boxGeo(w, 2.0, d), M.glass, ox + x, 1.08, oz + z);
    solid(ox - 7.95, oz - 2.15, ox - 6.75, oz - 0.95, 2.1, { kind: 'furniture' });
    put(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 14), I.mirror, ox - 7.8, 2.15, oz - 1.55);
    put(boxGeo(0.02, 0.9, 0.6), I.mirror, ox - 7.97, 1.6, oz + 4.8);
    out.spots.toilet = { x: ox - 6.9, z: oz + 3.6 };
    out.spots.shower = { x: ox - 6.3, z: oz - 1.55 };
  }
  if (def.kind === 'restaurant') {
    // a restroom door on the side wall
    put(boxGeo(0.06, 2.2, 1.0), I.cabinet, ox - RW2 / 2 + 0.03, 1.1, oz + 1.15);
    put(boxGeo(0.02, 0.22, 0.22), std({ color: 0x2a6fd0, roughness: 0.4 }), ox - RW2 / 2 + 0.07, 1.75, oz + 1.15);
    out.spots.restroom = { x: ox - RW2 / 2 + 0.7, z: oz + 1.15 };
  }
  // pictures on the walls, so rooms look lived in
  if (['home', 'hotel', 'office', 'restaurant', 'bank'].includes(def.kind)) {
    const T = { home: ['US', 'BABY', 'THE BEACH'], hotel: ['HOTEL', 'SEASIDE', 'CITY'], office: ['TEAMWORK', 'FOCUS', 'COFFEE'], restaurant: ['FRESH', 'TODAY', 'ENJOY'], bank: ['SAVE', 'TRUST', 'GROW'] }[def.kind];
    [[-RW2 / 2 + 0.05, -3.6, Math.PI / 2], [RW2 / 2 - 0.05, -1.2, -Math.PI / 2], [RW2 / 2 - 0.05, 3.2, -Math.PI / 2]].forEach(([x, z, ry], i) => {
      put(boxGeo(1.12, 1.52, 0.05), I.dark, ox + x, 2.05, oz + z, ry); put(new THREE.PlaneGeometry(1.0, 1.4), std({ map: posterTexture((def.seed || 1) * 9 + i, T[i]), roughness: 0.5 }), ox + x + Math.sin(ry) * 0.035, 2.05, oz + z, ry);
    });
  }
  // the lift, in the back right corner of every ground-floor shop
  if (!def.floor && def.kind !== 'home') {
    const x = RW2 / 2 - 1.5, z = -RD / 2;
    put(boxGeo(1.7, 2.6, 0.12), I.dark, ox + x, 1.3, oz + z + 0.06); for (const sx of [-1, 1]) put(boxGeo(0.66, 2.3, 0.05), M.steel, ox + x + sx * 0.34, 1.17, oz + z + 0.14);
    put(boxGeo(0.16, 0.24, 0.03), I.lightPanel, ox + x - 1.1, 1.25, oz + z + 0.03);
    put(new THREE.PlaneGeometry(1.5, 0.34), std({ map: TX.labelTexture(['LIFT  ▲ ▼'], '#15181c', '#ffd36f', 512, 116, 'bold 72px Helvetica'), emissive: 0xffffff, emissiveIntensity: 0.05 }), ox + x, 2.82, oz + z + 0.04);
    out.spots.elevator = { x: ox + x, z: oz + z + 1.0 };
  }
  flushBatches();
  return out;
}
// ---- what's on the upper floors (and the two-storey store)
function movieTexture() {   // a frame of "THE THROW": a tiny hero sailing over the city at sunset
  const [c, g] = cv(1024, 410), gr = g.createLinearGradient(0, 0, 0, 410); gr.addColorStop(0, '#1d2350'); gr.addColorStop(0.55, '#d8603a'); gr.addColorStop(1, '#ffd08a'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 410);
  g.fillStyle = '#fff1c4'; g.beginPath(); g.arc(700, 270, 62, 0, 7); g.fill(); const r = TX.rng(3);
  for (let x = 0; x < 1024;) { const w = 34 + r() * 60, h = 50 + r() * 130; g.fillStyle = '#1a1424'; g.fillRect(x, 410 - h, w, h); g.fillStyle = 'rgba(255,205,120,0.75)'; for (let y = 416 - h; y < 400; y += 14) for (let q = x + 6; q < x + w - 8; q += 12) if (r() < 0.35) g.fillRect(q, y, 5, 7); x += w; }
  g.fillStyle = '#120d18'; g.beginPath(); g.arc(700, 225, 15, 0, 7); g.fill(); g.beginPath(); g.ellipse(676, 240, 24, 13, -0.4, 0, 7); g.fill(); g.lineWidth = 9; g.lineCap = 'round'; g.strokeStyle = '#120d18'; for (const [a, b] of [[728, 208], [724, 252], [640, 240], [644, 266]]) { g.beginPath(); g.moveTo(682, 238); g.lineTo(a, b); g.stroke(); }
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 26); g.fillRect(0, 384, 1024, 26); g.fillStyle = '#fff'; g.font = '26px Helvetica'; g.textAlign = 'center'; g.fillText('"I believe I can fly."', 512, 366); return ctex(c);
}
function posterTexture(seed, title) {
  const [c, g] = cv(256, 384), r = TX.rng(seed), h = r() * 360, gr = g.createLinearGradient(0, 0, 0, 384);
  gr.addColorStop(0, `hsl(${h},60%,28%)`); gr.addColorStop(1, `hsl(${h + 50},70%,55%)`); g.fillStyle = gr; g.fillRect(0, 0, 256, 384);
  for (let i = 0; i < 6; i++) { g.fillStyle = `hsla(${h + r() * 120},70%,${40 + r() * 40}%,0.6)`; g.beginPath(); g.arc(r() * 256, 60 + r() * 220, 20 + r() * 60, 0, 7); g.fill(); }
  g.fillStyle = '#fff'; g.font = 'bold 34px Impact, Helvetica'; g.textAlign = 'center'; g.fillText(title, 128, 350, 236); return ctex(c);
}
function floorRooms(def, out, K) {
  const { I, bx, put, table, chair, plant, ox, oz, RW2, RD, RH } = K, k = def.kind;
  const sp = (n, x, z) => { out.spots[n] = { x: ox + x, z: oz + z }; };
  const glow = (c, i = 1.2) => std({ color: 0x050505, emissive: c, emissiveIntensity: i, roughness: 0.3 });
  if (k === 'office') {
    // rows of desks with monitors, a glass meeting room, a water cooler
    for (const z of [-3.6, -0.8, 2.0]) for (const x of [-5.6, -2.4]) {
      bx(x, 0.7, z, 1.8, 0.05, 0.85, I.counter, { kind: 'furniture', solid: false }); for (const lx of [-0.85, 0.85]) put(boxGeo(0.05, 0.7, 0.8), I.dark, ox + x + lx, 0.35, oz + z);
      put(boxGeo(0.7, 0.42, 0.04), I.dark, ox + x, 1.05, oz + z - 0.2); put(boxGeo(0.64, 0.36, 0.01), glow(0x3f78c8, 0.7), ox + x, 1.05, oz + z - 0.175); put(boxGeo(0.45, 0.02, 0.16), I.dark, ox + x, 0.74, oz + z + 0.15);
      solid(ox + x - 0.9, oz + z - 0.42, ox + x + 0.9, oz + z + 0.42, 0.75, { kind: 'furniture', bounce: 0.3 });
      chair(x, z + 0.85, Math.PI, I.dark);
    }
    put(boxGeo(0.04, 2.7, 5), M.glass, ox + 2.2, 1.35, oz - 3.4); solid(ox + 2.15, oz - 5.9, ox + 2.25, oz - 0.9, 2.7, { kind: 'furniture' });
    table(5, -3.4, 0.95); chair(3.7, -3.4, Math.PI / 2, I.dark); chair(6.3, -3.4, -Math.PI / 2, I.dark); put(boxGeo(2.6, 1.4, 0.05), I.white, ox + 5, 1.9, oz - RD / 2 + 0.05);
    bx(7.5, 0, 1.6, 0.4, 1.25, 0.4, I.white, { kind: 'furniture' }); put(new THREE.CylinderGeometry(0.16, 0.16, 0.4, 14), M.glass, ox + 7.5, 1.45, oz + 1.6);
    sp('desk', -5.6, 3.5); sp('cooler', 6.7, 1.6); plant(7.2, 5.2); plant(-7.2, 5.2);
    out.people = [[-2.4, -2.75, Math.PI, 'sit'], [-5.6, 0.05, Math.PI, 'sit'], [6.3, -3.4, -Math.PI / 2, 'sit'], [4.4, 2.6, 2.4, 'Idle_TalkingPhone']];
  } else if (k === 'arcade') {
    const cols = [0xff2f7a, 0x27c8ff, 0xffc21f, 0x62ff6a, 0xa65bff, 0xff6a2a];
    let i = 0;
    for (const x of [-7.4, 7.4]) for (const z of [-3.6, -2.1, -0.6, 0.9, 2.4, 3.9]) {
      const m = glow(cols[i % 6], 0.9), sx = Math.sign(x); i++;
      bx(x, 0, z, 0.85, 1.9, 0.8, I.dark, { kind: 'furniture' }); put(boxGeo(0.03, 0.55, 0.62), m, ox + x - sx * 0.43, 1.35, oz + z); put(boxGeo(0.04, 0.22, 0.74), m, ox + x - sx * 0.43, 1.8, oz + z); put(boxGeo(0.3, 0.06, 0.7), I.dark, ox + x - sx * 0.52, 0.98, oz + z);
    }
    bx(0, 0, 0.6, 1.3, 0.85, 2.3, I.cabinet, { kind: 'furniture', bounce: 0.6 }); put(boxGeo(1.15, 0.02, 2.15), glow(0x1f6fd0, 0.35), ox, 0.87, oz + 0.6);   // air hockey
    for (const z of [-RD / 2 + 0.05, RD / 2 - 0.05]) put(boxGeo(RW2 - 0.4, 0.06, 0.05), glow(0xff2f7a, 2), ox, RH - 0.5, oz + z);
    sp('arcade', 6.4, 0.2); sp('arcade2', -6.4, 0.2); sp('hockey', 0, 2.5);
    out.people = [[-6.5, -2.1, -Math.PI / 2, 'Interact'], [6.5, -3.6, Math.PI / 2, 'Interact'], [0, -1.1, 0, 'Idle_A'], [-6.5, 2.4, -Math.PI / 2, 'Yes']];
  } else if (k === 'hotel') {
    bx(-4.6, 0, -4.1, 2.3, 0.5, 2.7, I.cabinet, { kind: 'furniture', bounce: 0.6 }); put(boxGeo(2.2, 0.26, 2.5), I.sheet, ox - 4.6, 0.62, oz - 4.1); put(boxGeo(2.22, 0.06, 1.0), I.leather, ox - 4.6, 0.78, oz - 3.3);
    for (const x of [-5.2, -4.0]) put(boxGeo(0.8, 0.16, 0.45), I.sheet, ox + x, 0.82, oz - 5.1); put(boxGeo(3.6, 1.5, 0.12), I.leather, ox - 4.6, 0.9, oz - 5.9);
    for (const x of [-6.4, -2.8]) { bx(x, 0, -5.4, 0.55, 0.5, 0.5, I.cabinet, { kind: 'furniture' }); put(new THREE.CylinderGeometry(0.13, 0.2, 0.28, 16), I.lightPanel, ox + x, 0.85, oz - 5.4); }
    bx(-4.6, 0, 1.4, 2.0, 0.6, 0.45, I.cabinet, { kind: 'furniture' }); put(boxGeo(1.5, 0.85, 0.05), I.screen, ox - 4.6, 1.1, oz + 1.3); sp('tv', -4.6, 0.4);
    // bathroom behind a half wall
    bx(2.6, 0, -4.2, 0.14, 2.6, 3.4, I.white, { kind: 'wall' });
    bx(4.0, 0, -5.4, 0.42, 0.42, 0.5, I.white, { kind: 'furniture' }); put(boxGeo(0.5, 0.75, 0.2), I.white, ox + 4.0, 0.75, oz - 5.8); sp('toilet', 4.0, -4.6);
    for (const [x, z, w, d] of [[6.3, -4.95, 0.03, 1.8], [7.1, -4.05, 1.6, 0.03]]) put(boxGeo(w, 2, d), M.glass, ox + x, 1, oz + z); solid(ox + 6.25, oz - 5.95, ox + 7.95, oz - 4.0, 2.1, { kind: 'furniture' }); sp('shower', 7.0, -3.5);
    bx(5.4, 0, 1.6, 2.4, 0.42, 0.9, I.fabric, { kind: 'furniture', bounce: 0.6 }); put(boxGeo(2.4, 0.5, 0.25), I.fabric, ox + 5.4, 0.7, oz + 1.2);
    for (const sx of [-0.6, 0.6]) { const s = { x: ox + 5.4 + sx, z: oz + 1.75, y: 0.45, ry: 0, used: null, inside: true }; W.benches.push(s); out.seats.push(s); }
    sp('bed', -4.6, -2.3); plant(7.2, 5.2); plant(-7.2, 5.2); out.people = [];
  } else if (k === 'cinema') {
    put(new THREE.BoxGeometry(9, 3.6, 0.05), std({ color: 0x000000, emissive: 0xffffff, emissiveMap: movieTexture(), emissiveIntensity: 0.95 }), ox, 2.6, oz - RD / 2 + 0.1);
    for (const x of [-7.6, 7.6]) put(boxGeo(0.4, 4.6, 0.5), I.leather, ox + x * 0.7, 2.3, oz - RD / 2 + 0.3);
    for (const z of [-1.2, 0.8, 2.8]) for (const x of [-3.6, -2.7, -1.8, 1.8, 2.7, 3.6]) {
      put(boxGeo(0.7, 0.42, 0.6), I.leather, ox + x, 0.24, oz + z); put(boxGeo(0.7, 0.75, 0.16), I.leather, ox + x, 0.75, oz + z + 0.32); solid(ox + x - 0.35, oz + z + 0.24, ox + x + 0.35, oz + z + 0.4, 1.12, { kind: 'furniture', bounce: 0.5 });
      const s = { x: ox + x, z: oz + z, y: 0.45, ry: Math.PI, used: null, inside: true }; W.benches.push(s); out.seats.push(s);
    }
    ['BABY YODEL', 'NAP TIME', 'DIAPER DAY', 'CRIB WARS'].forEach((t, i) => put(new THREE.PlaneGeometry(1.1, 1.65), std({ map: posterTexture(40 + i, t), roughness: 0.5 }), ox + (i < 2 ? -1 : 1) * (RW2 / 2 - 0.03), 1.9, oz + (i % 2 ? -1.6 : 1.4), i < 2 ? Math.PI / 2 : -Math.PI / 2));
    sp('movie', 0, 3.9); out.people = [[-2.7, 0.8, Math.PI, 'sit'], [2.7, -1.2, Math.PI, 'sit'], [3.6, -1.2, Math.PI, 'sit']];
  } else if (k === 'play') {
    // ball pit, foam blocks: soft landings for flying babies
    const cs = [0xff4a4a, 0x3f8cff, 0xffd23f, 0x4fd66a, 0xff7ac0], r = TX.rng(8);
    solid(ox - 7, oz - 5, ox - 1, oz - 0.5, 0.5, { kind: 'hedge', bounce: 0.5 });
    for (const [x, z, w, d] of [[-4, -0.4, 6.4, 0.25], [-0.9, -2.75, 0.25, 4.9], [-7.1, -2.75, 0.25, 4.9], [-4, -5.1, 6.4, 0.25]]) put(boxGeo(w, 0.62, d), I.fabric, ox + x, 0.31, oz + z);
    const ms = cs.map(c => std({ color: c, roughness: 0.35 })); for (let i = 0; i < 420; i++) put(new THREE.IcosahedronGeometry(0.13, 1), ms[i % 5], ox - 6.85 + r() * 5.7, 0.36 + r() * 0.14, oz - 4.85 + r() * 4.2);
    [[3, -4.6, 1.6, 0.8, 1.2, 0], [5, -4.6, 1.2, 1.4, 1.2, 1], [6.8, -4.4, 1.4, 0.6, 1.4, 2], [6.9, -1.5, 1, 1, 1, 3], [6.6, 1.2, 1.4, 0.5, 1.4, 4]].forEach(([x, z, w, h, d, c]) => bx(x, 0, z, w, h, d, ms[c], { kind: 'furniture', bounce: 0.75 }));
    put(boxGeo(5, 0.03, 4), ms[1], ox + 3, 0.015, oz + 0.6); sp('ballpit', -4, 0.4);
    for (const x of [-6, -4.6]) chair(x, 3.6, Math.PI, I.cabinet);
    out.people = [[-6, 3.6, Math.PI, 'sit'], [2.4, 1.4, 1, 'Idle_A', 7], [4, 0.4, -1.2, 'Yes', 9], [3.6, 2, 3, 'Dance_Simple', 8]];
  } else if (k === 'mall') {
    // ground floor: aisles. A real staircase (19 steps) up to the gallery along the back
    const sm = [0, 1, 2].map(q => std({ map: shelfTexture(90 + q), roughness: 0.6 }));
    for (const [x, z, q] of [[-9.5, 3.5, 0], [-6.3, 3.5, 1], [6.8, 3.8, 2], [9.8, 3.8, 0]]) bx(x, 0, z, 1.2, 1.9, 6, sm[q], { kind: 'furniture', tile: 2, tileY: 1.9 });
    const H = 3.8;
    bx(0, H - 0.2, -6, RW2, 0.2, 6, I.tile, { kind: 'wall', tile: 2 }); bx(7.95, H - 0.2, -2.1, 2.5, 0.2, 1.8, I.tile, { kind: 'wall', tile: 2 });
    for (let i = 1; i <= 19; i++) bx(1 + (i - 0.5) * 0.3, 0, -2.1, 0.3, i * 0.2, 1.8, i % 2 ? I.white : I.counter, { kind: 'stairs' });
    const rail = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), al = Math.abs(x1 - x0) > 0.1; put(boxGeo(al ? L : 0.05, 0.9, al ? 0.05 : L), M.glass, ox + (x0 + x1) / 2, H + 0.5, oz + (z0 + z1) / 2); put(boxGeo(al ? L : 0.07, 0.06, al ? 0.07 : L), M.steel, ox + (x0 + x1) / 2, H + 1, oz + (z0 + z1) / 2); solid(ox + x0 - 0.04, oz + z0 - 0.04, ox + x1 + 0.04, oz + z1 + 0.04, H + 1.05, { kind: 'parapet', y0: H - 0.1 }); };
    rail(-12, -3, 6.7, -3); rail(9.2, -3, 12, -3); rail(9.2, -3, 9.2, -1.2); rail(6.7, -1.2, 9.2, -1.2);
    for (const x of [-10, -4, 10.8]) put(new THREE.CylinderGeometry(0.16, 0.16, H - 0.2, 14), I.white, ox + x, (H - 0.2) / 2, oz - 3.3), solid(ox + x - 0.16, oz - 3.46, ox + x + 0.16, oz - 3.14, H - 0.2, { kind: 'pole' });
    // upstairs: sofas, a wall of TVs, a photo booth
    const up = (x, y, z, w, h, d, m) => bx(x, H + y, z, w, h, d, m, { kind: 'furniture', bounce: 0.6 });
    for (const x of [-9, -5.5]) { up(x, 0, -8, 2.2, 0.42, 0.9, I.fabric); put(boxGeo(2.2, 0.5, 0.25), I.fabric, ox + x, H + 0.7, oz - 8.4); for (const dx of [-0.5, 0.5]) { const s = { x: ox + x + dx, z: oz - 7.85, y: H + 0.45, ry: 0, used: null, inside: true }; W.benches.push(s); out.seats.push(s); } }
    for (const x of [-1.5, 0.6, 2.7]) put(boxGeo(1.8, 1.05, 0.06), glow([0x2a6fd0, 0xd0452a, 0x2fae62][(x + 2) | 0] || 0x2a6fd0, 0.8), ox + x, H + 1.8, oz - 8.93);
    up(7, 0, -8.1, 1.7, 2.1, 1.3, I.dark); put(new THREE.PlaneGeometry(1.3, 0.35), std({ map: TX.labelTexture(['PHOTO BOOTH'], '#ff6fae', '#ffffff', 512, 128, 'bold 64px Helvetica') }), ox + 7, H + 1.85, oz - 7.43); out.spots.photo = { x: ox + 7, z: oz - 6.7, y: H };
    put(new THREE.PlaneGeometry(3.4, 0.7), std({ map: TX.labelTexture(['UPSTAIRS  ▸'], '#15181c', '#ffd36f', 512, 110, 'bold 60px Helvetica') }), ox - 1.2, 3.2, oz - 2.93);
    out.people = [[-8, 1, -Math.PI / 2, 'Idle_A'], [8.3, 4.5, Math.PI / 2, 'Interact'], [-9.5, -7.85, 0, 'sit', 0, H]];
  }
}

// ------------------------------------------------------------------ queries
export function onSidewalk(x, z) {
  for (const b of BLOCKS) for (const c of BLOCKS) if (Math.abs(x - b) < 30 && Math.abs(z - c) < 30) return true;
  return Math.abs(x) > 118 || Math.abs(z) > 118;
}
export function inPark(x, z) { return Math.abs(x) < PARK && Math.abs(z) < PARK; }
export function onRoad(x, z) { return !onSidewalk(x, z); }
export function surfaceAt(x, z) {
  if (inPark(x, z)) {
    const S = W.sandbox; if (Math.abs(x - S.x) < S.w / 2 && Math.abs(z - S.z) < S.d / 2) return 'sand';
    const r = Math.hypot(x, z);
    if (Math.abs(x) < 2 || Math.abs(z) < 2 || (r > 7.5 && r < 10)) return 'stone';
    if (r < W.fountain.r) return 'water';
    return 'grass';
  }
  return onSidewalk(x, z) ? 'stone' : 'road';
}
export function groundAt(x, z, y, step) {
  let g = 0;
  for (const s of solidsNear(x, z, 0)) {
    if (!s.on || x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue;
    if (s.top <= y + step && s.top > g) g = s.top;
  }
  return g;
}
// things you can't hop on top of: they stop you even in mid-jump
const NO_CLIMB = new Set(['furniture', 'cart', 'pole', 'tree', 'dumpster', 'shelter', 'parapet', 'hedge']);
const blocks = (s, y, step, free) => s.on && s.y0 <= y + 1.6 && (s.top > y + step || (!free && s.top > y - 1.5 && s.top - s.y0 > 0.7 && NO_CLIMB.has(s.kind)));
export function collide(p, r, y, step, free = false) {
  // a few rounds, because being pushed out of one thing can push you into the next (corners, tight gaps)
  for (let round = 0; round < 4; round++) {
    let hit = false;
    for (const s of solidsNear(p.x, p.z, r + 0.5)) {
      if (!blocks(s, y, step, free)) continue;
      const cx = Math.max(s.x0, Math.min(p.x, s.x1)), cz = Math.max(s.z0, Math.min(p.z, s.z1));
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r - 1e-6) continue;
      hit = true;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
      else {
        const o = [p.x - s.x0, s.x1 - p.x, p.z - s.z0, s.z1 - p.z], i = o.indexOf(Math.min(...o));
        if (i === 0) p.x = s.x0 - r; else if (i === 1) p.x = s.x1 + r; else if (i === 2) p.z = s.z0 - r; else p.z = s.z1 + r;
      }
    }
    if (!hit) break;
  }
  const b = W.bounds; if (p.x < 300 && p.z < 300) { p.x = Math.max(b.x0, Math.min(b.x1, p.x)); p.z = Math.max(b.z0, Math.min(b.z1, p.z)); }   // interiors live past 300
}
// is a body standing here inside something solid?
export function embedded(x, z, y, r = 0.12, step = 0.42) {
  for (const s of solidsNear(x, z, r + 0.1)) if (blocks(s, y, step, false) && x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r) return true;
  return false;
}
// is a straight segment clear of tall solids (for the camera and for line of sight)
const CAM_BLOCK = new Set(['building', 'shelter', 'fountainPillar', 'dumpster', 'wall']);
export function blockedAt(x, y, z) {
  for (const s of solidsNear(x, z, 0.3)) if (s.on && s.top > y && s.y0 < y && x > s.x0 - 0.25 && x < s.x1 + 0.25 && z > s.z0 - 0.25 && z < s.z1 + 0.25 && CAM_BLOCK.has(s.kind)) return true;
  return false;
}

// ------------------------------------------------------------------ sky
const Q_ENV = 0.48;
export function makeSky(scene, renderer, shadowSize = 4096) {
  const sky = new Sky(); sky.scale.setScalar(4000);
  const su = sky.material.uniforms;
  su.turbidity.value = 4; su.rayleigh.value = 1.2; su.mieCoefficient.value = 0.005; su.mieDirectionalG.value = 0.82;
  scene.add(sky);
  const sun = new THREE.DirectionalLight(0xfff1dd, 3);
  sun.castShadow = true; sun.shadow.mapSize.set(shadowSize, shadowSize);
  const sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 400;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x4f5a3a, 0.5); scene.add(hemi);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); const envSky = new Sky(); envSky.scale.setScalar(1000); envScene.add(envSky);
  // a ground plane in the env so reflections in windows have a city-ish dark bottom
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(900, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a3835 })); envGround.position.y = -20; envScene.add(envGround);
  let envRT = null, lastEnvH = -99;
  const sunDir = new THREE.Vector3(), snap = new THREE.Vector3();
  const api = {
    sky, sun, hemi, sunDir, night: 0,
    setTime(hour, focus) {
      const a = (hour - 6) / 12 * Math.PI;
      const el = Math.sin(a) * 0.85, az = Math.cos(a);
      sunDir.set(az * 0.8, el, -0.45 + 0.15 * (1 - Math.abs(el))).normalize();
      const up = sunDir.y;
      su.sunPosition.value.copy(sunDir);
      const day = THREE.MathUtils.smoothstep(up, -0.12, 0.22);
      api.night = 1 - day;
      su.rayleigh.value = 0.9 + 2.2 * (1 - THREE.MathUtils.smoothstep(up, 0.0, 0.5));
      const low = 1 - THREE.MathUtils.smoothstep(up, 0.02, 0.45);
      sun.color.setRGB(1, 0.93 - low * 0.3, 0.84 - low * 0.5);
      sun.intensity = 3.9 * day;
      if (up < -0.04) { sun.color.setRGB(0.55, 0.65, 0.95); sun.intensity = 0.55; }
      const ld = up > -0.04 ? sunDir : snap.set(-sunDir.x, Math.abs(sunDir.y) + 0.5, -sunDir.z).normalize();
      // snap the shadow camera to texels so shadows don't shimmer as you walk
      const step = 90 / sun.shadow.mapSize.x * 4;
      const fx = Math.round(focus.x / step) * step, fz = Math.round(focus.z / step) * step;
      const fy = focus.y || 0; sun.position.set(fx, fy, fz).addScaledVector(ld, 160); sun.target.position.set(fx, fy, fz);
      hemi.intensity = 0.1 + 0.28 * day; hemi.color.setRGB(0.75, 0.85, 1);
      renderer.toneMappingExposure = 0.95 - 0.15 * day + 0.25 * (1 - day);
      scene.fog.color.setRGB(0.6 * day + 0.03, 0.66 * day + 0.035, 0.76 * day + 0.06).lerp(new THREE.Color(0.95, 0.62, 0.42), low * day * 0.4);
      scene.environmentIntensity = Q_ENV * (0.12 + 0.88 * day);
      if (Math.abs(hour - lastEnvH) > 0.25) {
        lastEnvH = hour;
        envSky.material.uniforms.sunPosition.value.copy(sunDir);
        envSky.material.uniforms.rayleigh.value = su.rayleigh.value;
        envSky.material.uniforms.mieCoefficient.value = su.mieCoefficient.value;
        envGround.material.color.setRGB(0.22 * day + 0.02, 0.21 * day + 0.02, 0.2 * day + 0.025);
        const nrt = pmrem.fromScene(envScene, 0, 0.1, 2000);
        scene.environment = nrt.texture;
        if (envRT) envRT.dispose(); envRT = nrt;
      }
      // windows and shop signs glow at night
      const n = api.night;
      for (const m of W.windowMats) m.emissiveIntensity = m.userData.shop ? 0.05 + n * 1.2 : n * 1.4;
      M.lampHead.emissiveIntensity = n > 0.35 ? 4 : 0;
    },
  };
  return api;
}
