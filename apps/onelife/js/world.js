// One Life — the neighbourhood: a furnished family home (living room, kitchen, nursery/kid's room, parents' room,
const Q_ENV = +(new URLSearchParams(location.search).get('env') ?? 0.12);
// bathroom), front and back yards, a two-lane street with real traffic, the park and playground across the road,
// the school, the office tower and the neighbours' houses. Every surface is a painted texture with relief
// (tex.js). Also: the solid boxes you bump into or stand on, the doors, the room lights and the sky.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './tex.js';
import { buildCar } from './vehicles.js';

export const W = {
  scene: null, solids: [], doors: [], spots: {}, lights: [], roofs: [], interiorOnly: [], cars: [],
  house: { x0: -7, x1: 7, z0: -5, z1: 5 }, swings: [], ball: null,
};
const STREET = { z0: -20, z1: -14 };      // asphalt
export const LANES = [{ z: -15.6, dir: 1 }, { z: -18.4, dir: -1 }];
W.street = STREET;

// ------------------------------------------------------------------ helpers
const std = o => new THREE.MeshStandardMaterial(o);
// a box whose texture is laid at real-world scale on every face (tile = metres per texture repeat)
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
function add(geo, mat, x, y, z, opt = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (opt.ry) m.rotation.y = opt.ry;
  m.castShadow = opt.cast !== false; m.receiveShadow = true;
  (opt.parent || W.scene).add(m);
  return m;
}
// solid: an axis-aligned box in x/z with a top height; you can't walk through it unless you can step up on it
function solid(x0, z0, x1, z1, top, opt = {}) {
  const s = { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), top, y0: opt.y0 || 0, kind: opt.kind || 'thing', on: true };
  W.solids.push(s); return s;
}
// a block of something solid, drawn and collided
function block(x, y, z, w, h, d, mat, opt = {}) {
  const m = add(boxGeo(w, h, d, opt.tile || 1, opt.tileY), mat, x, y + h / 2, z, opt);
  if (opt.solid !== false) solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y + h, { kind: opt.kind, y0: y });
  return m;
}

// ------------------------------------------------------------------ materials
let M = null;
function materials() {
  const R = TX.relief;
  const c = (t, rx, ry = rx) => { t = t.clone ? t : t; t.repeat?.set?.(rx, ry); return t; };
  const g = TX.groundTextures();
  M = {
    grass: std({ ...R(g.grass, 0.8), roughness: 0.95 }),
    dirt: std({ ...R(g.dirt, 1), roughness: 1 }),
    asphalt: std({ ...R(TX.asphaltTexture(), 1), roughness: 0.92 }),
    sidewalk: std({ ...R(TX.sidewalkTexture(), 1), roughness: 0.9 }),
    concrete: std({ ...R(TX.concreteTexture(1.05), 1), roughness: 0.9 }),
    siding: std({ ...R(TX.sidingTexture(1), 1), color: 0xf4efe6, roughness: 0.8 }),
    sidingB: std({ ...R(TX.sidingTexture(3), 1), color: 0xc9d6e0, roughness: 0.8 }),
    sidingC: std({ ...R(TX.sidingTexture(5), 1), color: 0xe6d6b8, roughness: 0.8 }),
    shingle: std({ ...R(TX.shingleTexture(2), 1), roughness: 0.9 }),
    brick: std({ ...R(TX.brickTexture(), 1), roughness: 0.9 }),
    trim: std({ color: 0xf6f4ef, roughness: 0.55 }),
    wallLiving: std({ ...R(TX.wallpaperTexture(2, '#e9e2d3'), 0.5), roughness: 0.9 }),
    wallKitchen: std({ ...R(TX.wallpaperTexture(5, '#f1ede2'), 0.5), roughness: 0.85 }),
    wallKid: std({ ...R(TX.wallpaperTexture(1, '#cfe0ea'), 0.5), roughness: 0.9 }),
    wallParents: std({ ...R(TX.wallpaperTexture(3, '#e6d8cc'), 0.5), roughness: 0.9 }),
    wallBath: std({ ...R(TX.wallTileTexture('subway'), 0.6), roughness: 0.3 }),
    floorWood: std({ ...R(TX.woodFloorTexture(5), 0.8), roughness: 0.45 }),
    floorTile: std({ ...R(TX.tileTexture('#e8e4dc', '#d6d0c4', 9), 0.6), roughness: 0.35 }),
    carpet: std({ ...R(TX.carpetTexture([168, 158, 140], 7), 1), roughness: 1 }),
    ceiling: std({ color: 0xf7f6f2, roughness: 0.95, side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xc8dce8, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 1.6 }),
    wood: std({ ...R(TX.woodGrainTexture([140, 98, 62], 14), 0.6), roughness: 0.55 }),
    woodDark: std({ ...R(TX.woodGrainTexture([86, 58, 38], 15), 0.6), roughness: 0.5 }),
    woodPale: std({ ...R(TX.woodGrainTexture([200, 172, 132], 16), 0.6), roughness: 0.55 }),
    cabinet: std({ map: TX.cabinetDoorTexture('shaker', [232, 226, 210], 1, true, 3), roughness: 0.5 }),
    counter: std({ ...R(TX.counterTexture('granite', 21), 0.5), roughness: 0.25 }),
    steel: std({ ...R(TX.brushedSteelTexture(31, true), 0.4), metalness: 0.85, roughness: 0.32 }),
    fridge: std({ map: TX.fridgeDoorTexture(), metalness: 0.8, roughness: 0.3 }),
    appl: std({ map: TX.applianceAtlas(), metalness: 0.4, roughness: 0.35 }),
    sofa: std({ ...R(TX.upholsteryTexture([92, 104, 122], 11), 1), roughness: 0.95 }),
    sofaB: std({ ...R(TX.upholsteryTexture([150, 120, 90], 12), 1), roughness: 0.95 }),
    mattress: std({ map: TX.beddingTexture('mattress', 61), roughness: 0.95 }),
    quilt: std({ map: TX.beddingTexture('quilt0', 62), roughness: 0.95 }),
    quiltB: std({ map: TX.beddingTexture('quilt1', 63), roughness: 0.95 }),
    quiltC: std({ map: TX.beddingTexture('quilt2', 64), roughness: 0.95 }),
    pillow: std({ map: TX.beddingTexture('pillow', 65), roughness: 0.95 }),
    rug: std({ map: TX.rugTexture('persian', 71), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }),
    rugKid: std({ map: TX.rugTexture('modern', 72), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }),
    rugBath: std({ map: TX.rugTexture('bath', 73), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }),
    porcelain: std({ color: 0xf8f8f6, roughness: 0.12 }),
    black: std({ color: 0x151515, roughness: 0.4 }),
    tvScreen: std({ color: 0x050607, roughness: 0.12, metalness: 0.2, emissive: 0x000000 }),
    plasticR: std({ color: 0xd8382c, roughness: 0.4 }), plasticB: std({ color: 0x2c6ed8, roughness: 0.4 }), plasticY: std({ color: 0xf2c12e, roughness: 0.4 }), plasticG: std({ color: 0x3aa655, roughness: 0.4 }),
    metalPaint: std({ color: 0x2f5d3a, metalness: 0.6, roughness: 0.4 }),
    chain: std({ color: 0x9aa0a6, metalness: 0.9, roughness: 0.35 }),
    sand: std({ ...R(TX.sandTexture(), 1), roughness: 1 }),
    bark: std({ ...R(TX.barkTexture('oak'), 1), roughness: 0.95 }),
    fence: std({ color: 0xf3f1ea, roughness: 0.7 }),
    hedge: std({ map: TX.leafTexture(5, 'hedge'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }),
    hedgeCore: std({ color: 0x24381a, roughness: 1 }),
    office: std({ color: 0x9aa3ab, roughness: 0.25, metalness: 0.6 }),
    officeGlass: new THREE.MeshPhysicalMaterial({ color: 0x5b7690, roughness: 0.08, metalness: 0.5, envMapIntensity: 1.8 }),
    book: std({ map: TX.bookAtlasTexture(), roughness: 0.8 }),
    curtain: std({ map: TX.curtainTexture([180, 160, 120], 81), roughness: 0.95, side: THREE.DoubleSide }),
    lampShade: std({ color: 0xf3ead6, roughness: 0.9, emissive: 0x000000, side: THREE.DoubleSide }),
    roadLine: std({ color: 0xe8c547, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }),
    roadWhite: std({ color: 0xeeeeea, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }),
    cake: std({ color: 0xf5e6d8, roughness: 0.7 }),
  };
  for (const k of ['grass', 'dirt', 'asphalt', 'sidewalk', 'concrete', 'sand']) M[k].map && (M[k].map.wrapS = M[k].map.wrapT = THREE.RepeatWrapping);
  const leafCols = [[66, 96, 40], [84, 110, 44], [58, 84, 34]];
  M.leaves = leafCols.map((c, i) => std({ map: TX.leafTexture(3 + i, 'oak'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 }));
  M.leafCore = std({ map: TX.leafCoreTexture([56, 80, 32]), roughness: 0.95 });
  W.M = M;
  return M;
}

// ------------------------------------------------------------------ walls with openings
// along x or z; openings [{ at (centre along the wall), w, h, sill }]
function wall(x0, z0, x1, z1, opt) {
  const H = opt.h || 2.7, T = opt.t || 0.14;
  const alongX = Math.abs(z1 - z0) < 1e-6;
  const L = alongX ? x1 - x0 : z1 - z0;
  const ops = (opt.open || []).slice().sort((a, b) => a.at - b.at);
  const pieces = [];   // [a0, a1, y0, y1]
  let a = 0;
  for (const o of ops) {
    const o0 = o.at - o.w / 2, o1 = o.at + o.w / 2;
    if (o0 > a) pieces.push([a, o0, 0, H]);
    if (o.sill > 0) pieces.push([o0, o1, 0, o.sill]);
    pieces.push([o0, o1, o.sill + o.h, H]);
    if (o.glass) {
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(o.w - 0.08, o.h - 0.08), M.glass);
      const c = (o0 + o1) / 2;
      gl.position.set(alongX ? x0 + c : x0, o.sill + o.h / 2, alongX ? z0 : z0 + c);
      if (!alongX) gl.rotation.y = Math.PI / 2;
      W.scene.add(gl);
      // frame and mullion
      const fr = [[o.w, 0.05, T + 0.04, 0, o.sill + 0.025], [o.w, 0.05, T + 0.04, 0, o.sill + o.h - 0.025], [0.05, o.h, T + 0.04, -o.w / 2 + 0.025, o.sill + o.h / 2], [0.05, o.h, T + 0.04, o.w / 2 - 0.025, o.sill + o.h / 2], [0.035, o.h, 0.05, 0, o.sill + o.h / 2]];
      for (const [w, h, d, off, y] of fr) {
        const m = new THREE.Mesh(alongX ? new THREE.BoxGeometry(w, h, d) : new THREE.BoxGeometry(d, h, w), M.trim);
        m.position.set(alongX ? x0 + c + off : x0, y, alongX ? z0 : z0 + c + off); m.castShadow = true; W.scene.add(m);
      }
      // sill ledge
      const sl = new THREE.Mesh(alongX ? new THREE.BoxGeometry(o.w + 0.1, 0.04, T + 0.12) : new THREE.BoxGeometry(T + 0.12, 0.04, o.w + 0.1), M.trim);
      sl.position.set(alongX ? x0 + c : x0, o.sill - 0.02, alongX ? z0 : z0 + c); W.scene.add(sl);
    }
    a = o1;
  }
  if (a < L) pieces.push([a, L, 0, H]);
  const inMat = opt.inMat, outMat = opt.outMat || inMat;
  for (const [p0, p1, y0, y1] of pieces) {
    const len = p1 - p0, h = y1 - y0, c = (p0 + p1) / 2;
    const geo = alongX ? boxGeo(len, h, T, 2.5) : boxGeo(T, h, len, 2.5);
    // two materials: inside (+side) and outside (−side) faces
    const mats = alongX ? [M.trim, M.trim, M.trim, M.trim, opt.side > 0 ? inMat : outMat, opt.side > 0 ? outMat : inMat]
      : [opt.side > 0 ? inMat : outMat, opt.side > 0 ? outMat : inMat, M.trim, M.trim, M.trim, M.trim];
    const m = new THREE.Mesh(geo, mats);
    m.position.set(alongX ? x0 + c : x0, y0 + h / 2, alongX ? z0 : z0 + c);
    m.castShadow = true; m.receiveShadow = true; W.scene.add(m);
    if (y0 < 1.5) {
      if (alongX) solid(x0 + p0, z0 - T / 2, x0 + p1, z0 + T / 2, y1 > 2 ? 9 : y1, { kind: 'wall' });
      else solid(x0 - T / 2, z0 + p0, x0 + T / 2, z0 + p1, y1 > 2 ? 9 : y1, { kind: 'wall' });
    }
    // skirting board on the inside faces
    if (y0 === 0 && opt.skirt !== false) for (const sd of opt.both ? [-1, 1] : [opt.side || 1]) {
      const sk = new THREE.Mesh(alongX ? new THREE.BoxGeometry(len, 0.1, 0.02) : new THREE.BoxGeometry(0.02, 0.1, len), M.trim);
      sk.position.set(alongX ? x0 + c : x0 + sd * (T / 2 + 0.01), 0.05, alongX ? z0 + sd * (T / 2 + 0.01) : z0 + c); W.scene.add(sk);
    }
  }
}

// a door leaf that swings open when someone walks up to it
function door(x, z, alongX, w, h, hingeSide, swingDir, mat, name) {
  const piv = new THREE.Group(); piv.position.set(x, 0, z);
  const leaf = new THREE.Mesh(boxGeo(w - 0.04, h - 0.02, 0.045, 1), mat);
  leaf.position.set(hingeSide * (w / 2 - 0.02) * -1 * -1, h / 2, 0);
  leaf.castShadow = true; leaf.receiveShadow = true;
  const inner = new THREE.Group(); inner.add(leaf);
  leaf.position.x = -hingeSide * (w / 2);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), M.steel); knob.position.set(-hingeSide * (w - 0.1), 1.0, 0.05); inner.add(knob);
  const knob2 = knob.clone(); knob2.position.z = -0.05; inner.add(knob2);
  inner.position.x = hingeSide * (w / 2);
  piv.add(inner);
  if (!alongX) piv.rotation.y = Math.PI / 2;
  W.scene.add(piv);
  // frame
  const fm = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.5 });
  for (const [fw, fh, fx, fy] of [[0.06, h, -w / 2 - 0.03, h / 2], [0.06, h, w / 2 + 0.03, h / 2], [w + 0.12, 0.06, 0, h + 0.03]]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.2), fm); f.position.set(fx, fy, 0); piv.add(f);
  }
  const d = { piv: inner, x, z, open: 0, target: 0, swing: swingDir, name, w };
  W.doors.push(d);
  return d;
}

// ------------------------------------------------------------------ the house
function house() {
  const H = 2.7, hs = W.house;
  // floors
  const floor = (x0, z0, x1, z1, mat, tile = 1) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) / tile, uv.getY(i) * (z1 - z0) / tile);
    const m = add(g, mat, (x0 + x1) / 2, 0.012, (z0 + z1) / 2, { cast: false }); return m;
  };
  // foundation slab
  block(0, -0.3, 0, 14.4, 0.3, 10.4, M.concrete, { solid: false, cast: false });
  floor(-7, -5, 0, 1, M.floorWood, 2);
  floor(0, -5, 7, 1, M.floorTile, 0.6);
  floor(-7, 1, -2.5, 5, M.carpet, 1.5);
  floor(-2.5, 1, 0.5, 5, M.floorTile, 0.6);
  floor(0.5, 1, 7, 5, M.carpet, 1.5);
  // outside walls (siding out, wallpaper in)
  wall(-7, -5, 7, -5, { side: 1, inMat: M.wallLiving, outMat: M.siding, open: [{ at: 3.5, w: 1.0, h: 2.1, sill: 0 }, { at: 1.4, w: 1.6, h: 1.3, sill: 0.9, glass: true }, { at: 10.5, w: 1.6, h: 1.1, sill: 1.05, glass: true }] });
  wall(-7, 5, 7, 5, { side: -1, inMat: M.wallKid, outMat: M.siding, open: [{ at: 2.2, w: 1.4, h: 1.2, sill: 0.9, glass: true }, { at: 5.6, w: 0.7, h: 0.6, sill: 1.5, glass: true }, { at: 11, w: 1.4, h: 1.2, sill: 0.9, glass: true }] });
  wall(-7, -5, -7, 5, { side: 1, inMat: M.wallParents, outMat: M.siding, open: [{ at: 3, w: 1.4, h: 1.3, sill: 0.9, glass: true }, { at: 8, w: 1.2, h: 1.2, sill: 0.9, glass: true }] });
  wall(7, -5, 7, 5, { side: -1, inMat: M.wallKitchen, outMat: M.siding, open: [{ at: 4.3, w: 0.95, h: 2.1, sill: 0 }, { at: 8, w: 1.2, h: 1.2, sill: 0.9, glass: true }] });
  // inside walls
  wall(0, -5, 0, 1, { side: 1, inMat: M.wallKitchen, outMat: M.wallLiving, both: true, open: [{ at: 4.85, w: 1.5, h: 2.2, sill: 0 }] });
  wall(-7, 1, 7, 1, { side: 1, inMat: M.wallParents, outMat: M.wallLiving, both: true, open: [{ at: 2.6, w: 0.9, h: 2.05, sill: 0 }, { at: 6.0, w: 0.8, h: 2.05, sill: 0 }, { at: 9.6, w: 0.9, h: 2.05, sill: 0 }] });
  wall(-2.5, 1, -2.5, 5, { side: 1, inMat: M.wallBath, outMat: M.wallParents, both: true });
  wall(0.5, 1, 0.5, 5, { side: 1, inMat: M.wallKid, outMat: M.wallBath, both: true });
  // doors
  const doorMat = std({ map: TX.cabinetDoorTexture('shaker', [246, 244, 238], 0.48, true, 8), roughness: 0.45 });
  const frontMat = std({ map: TX.cabinetDoorTexture('shaker', [120, 36, 32], 0.48, true, 9), roughness: 0.35 });
  door(-3.5, -5, true, 1.0, 2.1, 1, 1, frontMat, 'front');
  door(7, -0.7, false, 0.95, 2.1, 1, -1, doorMat, 'back');
  door(-4.4, 1, true, 0.9, 2.05, -1, 1, doorMat, 'parents');
  door(-1.0, 1, true, 0.8, 2.05, 1, 1, doorMat, 'bath');
  door(2.6, 1, true, 0.9, 2.05, -1, 1, doorMat, 'kid');
  // ceiling (hidden from above so you can look in)
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(14, 10).rotateX(Math.PI / 2), M.ceiling);
  ceil.position.set(0, H, 0); W.scene.add(ceil); W.roofs.push(ceil);
  // roof: a gable over the long axis, overhanging eaves, shingles
  const roof = new THREE.Group();
  const rise = 2.3, over = 0.5, span = 5 + over;
  for (const s of [-1, 1]) {
    const len = Math.hypot(span, rise);
    const g = boxGeo(14 + over * 2, 0.12, len, 1.2);
    const m = new THREE.Mesh(g, M.shingle);
    m.position.set(0, H + rise / 2, s * span / 2);
    m.rotation.x = s * Math.atan2(rise, span);
    m.castShadow = true; m.receiveShadow = true; roof.add(m);
  }
  // gable ends
  for (const sx of [-1, 1]) {
    const sh = new THREE.Shape(); sh.moveTo(-5, 0); sh.lineTo(5, 0); sh.lineTo(0, rise); sh.closePath();
    const g = new THREE.ShapeGeometry(sh); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, g.attributes.position.getX(i) / 1, g.attributes.position.getY(i) / 1);
    const m = new THREE.Mesh(g, M.siding); m.rotation.y = Math.PI / 2; m.position.set(sx * 7, H, 0); m.material = M.siding;
    const m2 = m.clone(); m2.rotation.y = -Math.PI / 2;
    roof.add(m, m2);
  }
  // fascia + gutters
  for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(15, 0.18, 0.06), M.trim); f.position.set(0, H - 0.02, s * (5 + over)); roof.add(f); }
  // chimney
  const ch = new THREE.Mesh(boxGeo(0.8, 2.2, 0.8, 1), M.brick); ch.position.set(-4.5, H + 1.6, 1.2); ch.castShadow = true; roof.add(ch);
  W.scene.add(roof); W.roofs.push(roof);
  // porch and steps
  block(-3.5, 0, -6.1, 2.6, 0.1, 2.0, M.concrete, { solid: false });
  for (const sx of [-1, 1]) { const p = add(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 12), M.trim, -3.5 + sx * 1.2, 1.3, -6.95); solid(-3.5 + sx * 1.2 - 0.1, -7.05, -3.5 + sx * 1.2 + 0.1, -6.85, 9); }
  const porchRoof = add(boxGeo(3.0, 0.1, 2.2, 1), M.shingle, -3.5, 2.65, -6.1);
  W.roofs.push(porchRoof);
  // welcome mat
  add(new THREE.PlaneGeometry(0.9, 0.55).rotateX(-Math.PI / 2), M.rugBath, -3.5, 0.11, -5.6, { cast: false });
  // walkway and driveway
  const pave = (x0, z0, x1, z1, mat, tile = 1.5, y = 0.015) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) / tile, uv.getY(i) * (z1 - z0) / tile); return add(g, mat, (x0 + x1) / 2, y, (z0 + z1) / 2, { cast: false }); };
  pave(-4.1, -12, -2.9, -7.1, M.sidewalk);
  pave(4.2, -14, 8.2, -5.2, M.concrete, 3);
  W.pave = pave;

  furnish();
  // ceiling lights (on at night)
  for (const [x, z, room] of [[-3.5, -2, 'living'], [3.5, -2, 'kitchen'], [-4.7, 3, 'parents'], [-1, 3, 'bath'], [3.7, 3, 'kid']]) {
    const L = new THREE.PointLight(0xffd9a8, 0, 9, 1.6); L.position.set(x, 2.45, z); W.scene.add(L);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI), std({ color: 0xffffff, emissive: 0xfff0d8, emissiveIntensity: 0, roughness: 0.4 }));
    bulb.position.set(x, 2.69, z); W.scene.add(bulb); W.roofs.push(bulb);
    W.lights.push({ L, bulb, room });
  }
}

// ------------------------------------------------------------------ furniture
function furnish() {
  const S = W.spots;
  // ---- living room
  add(new THREE.PlaneGeometry(3.2, 2.3).rotateX(-Math.PI / 2), M.rug, -4.2, 0.02, -2.0, { cast: false });
  sofa(-6.45, -2.0, Math.PI / 2, 2.2, M.sofa);           // facing +x (east), the TV
  S.couch = { x: -6.1, z: -2.0, face: Math.PI / 2, seatY: 0.45 };
  sofa(-4.2, 0.45, Math.PI, 1.0, M.sofaB);               // armchair facing south
  // coffee table
  block(-4.4, 0, -2.0, 0.6, 0.38, 1.1, M.woodDark, { kind: 'table' });
  add(new THREE.CylinderGeometry(0.06, 0.05, 0.1, 14), M.porcelain, -4.35, 0.43, -1.8);
  // TV on a low stand
  block(-0.45, 0, -2.0, 0.45, 0.5, 1.6, M.wood, { kind: 'table' });
  const tv = add(new THREE.BoxGeometry(0.06, 0.72, 1.25), M.black, -0.5, 0.5 + 0.42, -2.0);
  const scr = add(new THREE.PlaneGeometry(1.2, 0.67).rotateY(-Math.PI / 2), M.tvScreen, -0.535, 0.92, -2.0, { cast: false });
  W.tv = { screen: scr, on: false };
  S.tv = { x: -0.9, z: -2.0 };
  // bookshelf on the north wall of the living room
  bookshelf(-5.6, 0.75, 0);
  S.books = { x: -5.6, z: 0.2 };
  // floor lamp
  add(new THREE.CylinderGeometry(0.015, 0.015, 1.5, 8), M.steel, -6.6, 0.75, -0.6);
  add(new THREE.CylinderGeometry(0.18, 0.24, 0.3, 20, 1, true), M.lampShade, -6.6, 1.55, -0.6);
  // toys on the play mat (baby & toddler)
  add(new THREE.PlaneGeometry(1.4, 1.4).rotateX(-Math.PI / 2), std({ color: 0x9fd3c7, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3 }), -2.0, 0.025, -3.6, { cast: false });
  const blocks = [M.plasticR, M.plasticB, M.plasticY, M.plasticG];
  for (let i = 0; i < 6; i++) { const b = add(new THREE.BoxGeometry(0.07, 0.07, 0.07), blocks[i % 4], -2.2 + (i % 3) * 0.12, 0.06 + (i > 2 ? 0.07 : 0), -3.5 + (i > 2 ? 0.02 : 0)); b.rotation.y = i * 0.4; }
  const ballG = new THREE.SphereGeometry(0.1, 24, 16);
  const ballT = new THREE.CanvasTexture((() => { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d'); ['#e33', '#fc2', '#36d', '#3b5', '#e33', '#fc2', '#36d', '#3b5'].forEach((col, i) => { g.fillStyle = col; g.fillRect(i * 16, 0, 16, 64); }); return c; })());
  ballT.colorSpace = THREE.SRGBColorSpace;
  const ball = add(ballG, std({ map: ballT, roughness: 0.35 }), -1.6, 0.1, -3.9);
  W.ball = { mesh: ball, v: new THREE.Vector3(), r: 0.1 };
  S.toys = { x: -2.0, z: -3.6 };
  // a wall outlet at crawling height (no safety cover...)
  { const plate = add(new THREE.BoxGeometry(0.075, 0.115, 0.012), std({ color: 0xf1efe8, roughness: 0.4 }), -2.6, 0.32, 0.925, { cast: false });
    for (const dy of [0.025, -0.025]) for (const dx of [-0.012, 0.012]) add(new THREE.BoxGeometry(0.004, 0.014, 0.004), std({ color: 0x222222 }), -2.6 + dx, 0.32 + dy, 0.918, { cast: false });
    S.outlet = { x: -2.6, z: 0.6 }; }
  // ---- kitchen
  const cab = (x0, x1, z, depth = 0.62) => {
    block((x0 + x1) / 2, 0, z, x1 - x0, 0.88, depth, M.cabinet, { kind: 'counter', tile: 0.6 });
    add(boxGeo(x1 - x0 + 0.02, 0.04, depth + 0.03, 0.8), M.counter, (x0 + x1) / 2, 0.9, z);
    add(boxGeo(x1 - x0, 0.7, 0.35, 0.6), M.cabinet, (x0 + x1) / 2, 1.85, z - Math.sign(z) * (depth / 2 - 0.175));
  };
  cab(0.2, 5.9, -4.62);
  // sink + window above
  add(new THREE.BoxGeometry(0.7, 0.03, 0.42), M.steel, 1.4, 0.925, -4.62);
  add(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 8), M.steel, 1.4, 1.07, -4.82);
  S.sink = { x: 1.4, z: -4.05 };
  // stove with oven door
  add(new THREE.BoxGeometry(0.76, 0.03, 0.6), M.black, 3.4, 0.93, -4.62);
  for (const [dx, dz] of [[-0.18, -0.13], [0.18, -0.13], [-0.18, 0.13], [0.18, 0.13]]) add(new THREE.TorusGeometry(0.08, 0.01, 6, 20).rotateX(Math.PI / 2), M.steel, 3.4 + dx, 0.95, -4.62 + dz);
  const ovenG = new THREE.PlaneGeometry(0.72, 0.6); const uvO = ovenG.attributes.uv; const [u0, v0, u1, v1] = TX.APPL_UV.oven; for (let i = 0; i < uvO.count; i++) uvO.setXY(i, u0 + uvO.getX(i) * (u1 - u0), v0 + uvO.getY(i) * (v1 - v0));
  add(ovenG, M.appl, 3.4, 0.45, -4.3, { cast: false });
  S.stove = { x: 3.4, z: -4.0 };
  // fridge
  block(6.5, 0, -4.6, 0.82, 1.85, 0.72, M.fridge, { kind: 'fridge' });
  add(new THREE.BoxGeometry(0.03, 0.7, 0.03), M.steel, 6.18, 1.3, -4.22);
  S.fridge = { x: 6.45, z: -3.85 };
  // dining table and chairs
  table(3.6, -1.6, 1.6, 0.95, 0.76);
  S.table = { x: 3.6, z: -1.6 };
  S.chairs = [];
  for (const [dx, dz, ry] of [[-0.4, -0.7, 0], [0.4, -0.7, 0], [-0.4, 0.7, Math.PI], [0.4, 0.7, Math.PI]]) { chair(3.6 + dx, -1.6 + dz, ry); S.chairs.push({ x: 3.6 + dx, z: -1.6 + dz + (dz < 0 ? -0.05 : 0.05), face: ry, seatY: 0.46 }); }
  // high chair (baby/toddler)
  const hc = new THREE.Group(); hc.position.set(2.4, 0, -1.6); W.scene.add(hc);
  for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.75, 8), M.woodPale); l.position.set(dx * 0.8, 0.37, dz * 0.8); hc.add(l); }
  const hs = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.4), M.woodPale); hs.position.y = 0.75; hc.add(hs);
  const hb = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 0.04), M.woodPale); hb.position.set(0, 0.98, -0.2); hc.add(hb);
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.26), M.plasticB); tray.position.set(0, 0.95, 0.25); hc.add(tray);
  hc.rotation.y = Math.PI / 2; hc.traverse(o => { if (o.isMesh) o.castShadow = true; });
  solid(2.15, -1.85, 2.65, -1.35, 1.0);
  W.highChair = hc; S.highChair = { x: 2.4, z: -1.6, face: Math.PI / 2, seatY: 0.78 };
  // ---- kid's room: crib now, a bed later, a desk, a toy box, a dresser
  add(new THREE.PlaneGeometry(2.0, 1.4).rotateX(-Math.PI / 2), M.rugKid, 3.8, 0.02, 3.0, { cast: false });
  W.crib = crib(6.05, 3.9);
  W.kidBed = bed(5.95, 3.7, 1.0, 2.0, M.quiltB, false); W.kidBed.group.visible = false; W.kidBed.solid.on = false;
  W.dblBed = bed(5.6, 3.6, 1.6, 2.0, M.quiltC, false); W.dblBed.group.visible = false; W.dblBed.solid.on = false;
  S.kidBed = { x: 5.9, z: 3.6 };
  desk(1.5, 4.45);
  S.desk = { x: 1.5, z: 3.85, face: 0, seatY: 0.46 };
  block(1.3, 0, 1.6, 0.9, 0.5, 0.45, M.plasticY, { kind: 'toybox' });
  block(6.7, 0, 1.6, 0.5, 1.0, 0.9, M.woodPale, { kind: 'dresser' });
  // ---- parents' room
  W.parentsBed = bed(-5.0, 3.55, 1.6, 2.0, M.quilt, true);
  S.parentsBed = { x: -5.0, z: 3.4 };
  block(-6.7, 0, 1.6, 0.5, 1.1, 1.0, M.woodDark, { kind: 'dresser' });
  for (const x of [-6.2, -3.8]) block(x, 0, 4.6, 0.45, 0.55, 0.4, M.woodDark, { kind: 'table' });
  // ---- bathroom
  block(-1.0, 0, 4.42, 2.9, 0.55, 0.85, M.porcelain, { kind: 'tub' });
  add(new THREE.BoxGeometry(2.6, 0.02, 0.6), std({ color: 0xa8c8d8, roughness: 0.05, transparent: true, opacity: 0.6 }), -1.0, 0.45, 4.42, { cast: false });
  S.tub = { x: -1.0, z: 3.7 };
  // toilet
  const tl = new THREE.Group(); tl.position.set(0.05, 0, 1.7);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.4, 20), M.porcelain); bowl.position.y = 0.2; tl.add(bowl);
  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.35, 0.45), M.porcelain); tank.position.set(0.16, 0.6, 0); tl.add(tank);
  const seat = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 8, 20).rotateX(Math.PI / 2), M.porcelain); seat.position.y = 0.41; tl.add(seat);
  W.scene.add(tl); tl.traverse(o => o.castShadow = true);
  solid(-0.2, 1.45, 0.4, 1.95, 0.42);
  S.toilet = { x: -0.45, z: 1.7 };
  // bathroom sink
  block(-2.15, 0, 1.75, 0.45, 0.85, 0.6, M.cabinet, { kind: 'counter' });
  add(new THREE.CylinderGeometry(0.17, 0.12, 0.08, 20), M.porcelain, -2.1, 0.88, 1.75);
  // mirror
  add(new THREE.PlaneGeometry(0.55, 0.7).rotateY(Math.PI / 2), std({ color: 0xdfe6ea, metalness: 1, roughness: 0.03 }), -2.42, 1.5, 1.75, { cast: false });
  S.shower = { x: -1.0, z: 3.7 };
}

function sofa(x, z, ry, len, mat) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
  const p = (w, h, d, px, py, pz, m = mat) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 4, 2, 2), m); o.position.set(px, py, pz); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  p(len, 0.25, 0.85, 0, 0.2, 0);                 // base
  p(len - 0.3, 0.14, 0.62, 0, 0.39, 0.08);        // seat cushion
  p(len, 0.55, 0.2, 0, 0.6, -0.33);               // back
  p(0.18, 0.32, 0.85, -len / 2 + 0.09, 0.48, 0);  // arms
  p(0.18, 0.32, 0.85, len / 2 - 0.09, 0.48, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p(0.04, 0.08, 0.04, sx * (len / 2 - 0.1), 0.04, sz * 0.33, W.M.woodDark);
  W.scene.add(g);
  // the solid footprint (rotated by ry: east-facing sofa is long along z)
  const along = Math.abs(Math.sin(ry)) > 0.5;
  const hw = along ? 0.43 : len / 2, hd = along ? len / 2 : 0.43;
  solid(x - hw, z - hd, x + hw, z + hd, 0.46, { kind: 'sofa' });
}
function table(x, z, w, d, h) {
  add(boxGeo(w, 0.04, d, 1), M.wood, x, h - 0.02, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(new THREE.BoxGeometry(0.06, h - 0.04, 0.06), M.wood, x + sx * (w / 2 - 0.08), (h - 0.04) / 2, z + sz * (d / 2 - 0.08));
  solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2, h, { kind: 'table' });
}
function chair(x, z, ry) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
  const p = (w, h, d, px, py, pz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M.wood); o.position.set(px, py, pz); o.castShadow = true; g.add(o); };
  p(0.42, 0.04, 0.42, 0, 0.45, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p(0.035, 0.45, 0.035, sx * 0.18, 0.225, sz * 0.18);
  p(0.42, 0.45, 0.03, 0, 0.7, -0.2);
  W.scene.add(g);
}
function bookshelf(x, z, ry) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
  const p = (w, h, d, px, py, pz, m = M.woodDark) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(px, py, pz); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  p(1.2, 1.9, 0.04, 0, 0.95, 0.14);
  for (const sx of [-1, 1]) p(0.03, 1.9, 0.32, sx * 0.6, 0.95, 0);
  for (let i = 0; i < 5; i++) p(1.2, 0.03, 0.32, 0, 0.02 + i * 0.46, 0);
  for (let i = 0; i < 4; i++) {
    let bx = -0.55;
    while (bx < 0.5) {
      const bw = 0.03 + Math.random() * 0.03, bh = 0.24 + Math.random() * 0.14;
      const b = p(bw, bh, 0.22, bx + bw / 2, 0.035 + i * 0.46 + bh / 2, -0.01, M.book);
      const geo = b.geometry, uv = geo.attributes.uv, u0 = Math.random() * 0.9, v0 = Math.random() * 0.5;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * 0.06, v0 + uv.getY(k) * 0.4);
      bx += bw + 0.003;
    }
  }
  W.scene.add(g);
  solid(x - 0.62, z - 0.18, x + 0.62, z + 0.18, 1.9, { kind: 'shelf' });
}
function crib(x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const w = 0.75, l = 1.35, h = 0.95;
  const p = (sw, sh, sd, px, py, pz, m = M.woodPale) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sd), m); o.position.set(px, py, pz); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  p(w, 0.12, l, 0, 0.36, 0, M.mattress);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p(0.05, h, 0.05, sx * w / 2, h / 2, sz * l / 2);
  for (const sx of [-1, 1]) { p(0.04, 0.04, l, sx * w / 2, h - 0.02, 0); p(0.04, 0.04, l, sx * w / 2, 0.3, 0); for (let i = 1; i < 12; i++) p(0.018, h - 0.32, 0.018, sx * w / 2, (h + 0.32) / 2 - 0.02, -l / 2 + i * l / 12); }
  for (const sz of [-1, 1]) { p(w, 0.04, 0.04, 0, h - 0.02, sz * l / 2); p(w, 0.04, 0.04, 0, 0.3, sz * l / 2); for (let i = 1; i < 7; i++) p(0.018, h - 0.32, 0.018, -w / 2 + i * w / 7, (h + 0.32) / 2 - 0.02, sz * l / 2); }
  p(0.55, 0.04, 0.5, 0, 0.44, 0.3, M.quiltB);
  // mobile above the crib
  const mob = new THREE.Group(); mob.position.set(0, 1.45, -0.2);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.5, 6).rotateZ(Math.PI / 2), M.woodPale); mob.add(arm);
  [M.plasticR, M.plasticY, M.plasticB, M.plasticG].forEach((m, i) => { const a = i / 4 * Math.PI * 2; const s = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), m); s.position.set(Math.cos(a) * 0.22, -0.15, Math.sin(a) * 0.22); mob.add(s); });
  g.add(mob); W.mobile = mob;
  W.scene.add(g);
  const s = solid(x - w / 2 - 0.03, z - l / 2 - 0.03, x + w / 2 + 0.03, z + l / 2 + 0.03, h, { kind: 'crib' });
  return { group: g, solid: s, x, z, y: 0.42 };
}
function bed(x, z, w, l, quilt, show = true) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const p = (sw, sh, sd, px, py, pz, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sd, 3, 1, 3), m); o.position.set(px, py, pz); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  p(w + 0.06, 0.25, l + 0.06, 0, 0.17, 0, M.woodDark);
  p(w, 0.22, l, 0, 0.4, 0, M.mattress);
  p(w + 0.02, 0.05, l * 0.66, 0, 0.53, -l * 0.15, quilt);
  p(w + 0.08, 1.0, 0.06, 0, 0.5, l / 2 + 0.03, M.woodDark);   // headboard (at +z, the wall)
  const pw = w > 1.2 ? 2 : 1;
  for (let i = 0; i < pw; i++) p(w / pw - 0.1, 0.12, 0.38, (i - (pw - 1) / 2) * (w / pw), 0.57, l / 2 - 0.3, M.pillow);
  W.scene.add(g); g.visible = show;
  const s = solid(x - w / 2 - 0.03, z - l / 2, x + w / 2 + 0.03, z + l / 2 + 0.06, 0.55, { kind: 'bed' });
  return { group: g, solid: s, x, z, y: 0.56, w, l };
}
function desk(x, z) {
  add(boxGeo(1.1, 0.04, 0.55, 1), M.woodPale, x, 0.74, z);
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.72, 0.5), M.woodPale, x + sx * 0.52, 0.36, z);
  solid(x - 0.56, z - 0.28, x + 0.56, z + 0.28, 0.76, { kind: 'desk' });
  chair(x, z - 0.55, 0);
  // a lamp and some books
  add(new THREE.CylinderGeometry(0.06, 0.08, 0.02, 14), M.black, x + 0.4, 0.77, z + 0.1);
  add(new THREE.CylinderGeometry(0.008, 0.008, 0.35, 6), M.black, x + 0.4, 0.94, z + 0.1);
  add(new THREE.ConeGeometry(0.08, 0.1, 16, 1, true), M.lampShade, x + 0.4, 1.12, z + 0.05);
  add(new THREE.BoxGeometry(0.22, 0.04, 0.3), M.book, x - 0.3, 0.78, z);
}

// ------------------------------------------------------------------ trees, hedges, fences
const treeGeo = {};
function tree(x, z, s = 1, kind = 0) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const th = 2.4 * s, tr = 0.18 * s;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.7, tr, th, 10), M.bark); trunk.position.y = th / 2; trunk.castShadow = true; g.add(trunk);
  const r = TX.rng(Math.floor(x * 13 + z * 7));
  // the crown: an inner dark core and many leaf-clump shells
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5 * s, 1), M.leafCore); core.position.y = th + 1.1 * s; core.scale.set(1, 0.85, 1); g.add(core);
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2, rr = r() * 1.3 * s, cy = th + 0.6 * s + r() * 1.6 * s;
    const blob = new THREE.Mesh(treeGeo.clump || (treeGeo.clump = new THREE.IcosahedronGeometry(1, 2)), M.leaves[(i + kind) % 3]);
    const sc = (0.8 + r() * 0.7) * s; blob.scale.set(sc, sc * 0.8, sc);
    blob.position.set(Math.cos(a) * rr, cy, Math.sin(a) * rr); blob.rotation.set(r() * 3, r() * 3, r() * 3);
    blob.castShadow = true; blob.receiveShadow = true; g.add(blob);
  }
  core.castShadow = true;
  W.scene.add(g);
  solid(x - tr, z - tr, x + tr, z + tr, 9, { kind: 'tree' });
  return g;
}
function hedge(x0, z0, x1, z1, h = 1.0) {
  const w = Math.abs(x1 - x0) || 0.7, d = Math.abs(z1 - z0) || 0.7, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  add(boxGeo(w - 0.15, h - 0.1, d - 0.15, 1), M.hedgeCore, cx, (h - 0.1) / 2, cz);
  const g = boxGeo(w, h, d, 0.9); add(g, M.hedge, cx, h / 2, cz);
  solid(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2, h, { kind: 'hedge' });
}
function picket(x0, z0, x1, z1) {
  const alongX = Math.abs(z1 - z0) < 0.01, L = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const n = Math.floor(L / 0.14), geos = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    const p = new THREE.BoxGeometry(0.08, 0.95, 0.02); if (!alongX) p.rotateY(Math.PI / 2);
    p.translate(x, 0.475, z); geos.push(p);
    const tip = new THREE.ConeGeometry(0.057, 0.08, 4).rotateY(Math.PI / 4); if (!alongX) tip.rotateY(Math.PI / 2);
    tip.scale(1, 1, 0.35); tip.translate(x, 0.99, z); geos.push(tip);
  }
  for (const y of [0.25, 0.75]) { const rl = new THREE.BoxGeometry(alongX ? L : 0.04, 0.07, alongX ? 0.04 : L); rl.translate((x0 + x1) / 2, y, (z0 + z1) / 2); geos.push(rl); }
  const m = new THREE.Mesh(mergeGeometries(geos.map(g => g.toNonIndexed())), M.fence); m.castShadow = true; m.receiveShadow = true; W.scene.add(m);
  const T = 0.06; solid(Math.min(x0, x1) - T, Math.min(z0, z1) - T, Math.max(x0, x1) + T, Math.max(z0, z1) + T, 1.0, { kind: 'fence' });
}

// a neighbour's house (outside only; their door is shut)
function neighbour(x, z, mat, flip = false, rot = 0) {
  const g = new THREE.Group(); g.position.set(x, 0, z); if (flip) g.rotation.y = Math.PI;
  const w = 12, d = 9, H = 2.7;
  const body = new THREE.Mesh(boxGeo(w, H, d, 2.5), mat); body.position.y = H / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
  for (const s of [-1, 1]) {
    const len = Math.hypot(d / 2 + 0.5, 2.1);
    const r = new THREE.Mesh(boxGeo(w + 1, 0.12, len, 1.2), M.shingle); r.position.set(0, H + 1.05, s * (d / 2 + 0.5) / 2); r.rotation.x = s * Math.atan2(2.1, d / 2 + 0.5); r.castShadow = true; g.add(r);
  }
  for (const sx of [-1, 1]) { const sh = new THREE.Shape(); sh.moveTo(-d / 2, 0); sh.lineTo(d / 2, 0); sh.lineTo(0, 2.1); sh.closePath(); const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), mat); m.rotation.y = sx * Math.PI / 2; m.position.set(sx * w / 2, H, 0); g.add(m); }
  // windows and door on the front (−z)
  const winMat = std({ color: 0x2a3a48, roughness: 0.05, metalness: 0.6 });
  for (const wx of [-4, -1.5, 3]) { const wm = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.2), winMat); wm.position.set(wx, 1.55, -d / 2 - 0.01); wm.rotation.y = Math.PI; g.add(wm); const f = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.32, 0.04), M.trim); f.position.set(wx, 1.55, -d / 2 - 0.005); g.add(f); g.add(wm); }
  const dm = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.1, 0.05), std({ color: [0x2b4a6a, 0x6a2b2b, 0x2f4f3a][Math.abs(Math.round(x)) % 3], roughness: 0.4 })); dm.position.set(0.8, 1.05, -d / 2 - 0.02); g.add(dm);
  W.scene.add(g);
  g.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(body);
  solid(box.min.x, box.min.z, box.max.x, box.max.z, 9, { kind: 'house' });
  return g;
}

// ------------------------------------------------------------------ the street, the park, school and office
function outdoors() {
  // ground
  const gg = new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2);
  { const uv = gg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 400 / 4, uv.getY(i) * 400 / 4); }
  const ground = new THREE.Mesh(gg, M.grass); ground.receiveShadow = true; W.scene.add(ground);
  const strip = (x0, z0, x1, z1, mat, tile, y = 0.02) => W.pave(x0, z0, x1, z1, mat, tile, y);
  // street with curbs and sidewalks
  strip(-200, STREET.z0, 200, STREET.z1, M.asphalt, 6, 0.01);
  strip(-200, -14, 200, -12.2, M.sidewalk, 1.5, 0.13);
  strip(-200, -21.8, 200, -20, M.sidewalk, 1.5, 0.13);
  for (const z of [-14, -20]) { const c = add(boxGeo(400, 0.15, 0.15, 1), M.concrete, 0, 0.065, z, { cast: false }); }
  // sidewalks are a step up
  W.sidewalkY = 0.13;
  // centre line (double yellow) and crosswalk by the park
  const lines = [];
  for (const dz of [-0.08, 0.08]) { const l = new THREE.PlaneGeometry(400, 0.1).rotateX(-Math.PI / 2); l.translate(0, 0.015, -17 + dz); lines.push(l); }
  add(mergeGeometries(lines), M.roadLine, 0, 0, 0, { cast: false });
  const cw = [];
  for (let i = 0; i < 8; i++) { const l = new THREE.PlaneGeometry(0.45, 5.6).rotateX(-Math.PI / 2); l.translate(-3.5 + (i - 3.5) * 0.9 + 3.5 - 3.5, 0.016, -17); cw.push(l); }
  add(mergeGeometries(cw), M.roadWhite, -3.5, 0, 0, { cast: false });
  W.crosswalk = { x0: -7.3, x1: 0.3 };
  // street lamps
  for (let x = -90; x <= 90; x += 30) streetLamp(x + 7, -12.6);
  // our lot: picket fence along the front, hedges, the mailbox
  picket(-11, -11.6, -4.6, -11.6); picket(-2.4, -11.6, 4.0, -11.6);
  hedge(-11, -11.4, -11, 10, 1.2); hedge(11, -11.4, 11, 10, 1.2);
  hedge(-11, 10, 11, 10, 1.4);
  const mb = add(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 8), M.woodDark, 3.3, 0.55, -11.9); const box = add(new THREE.BoxGeometry(0.2, 0.22, 0.45), M.metalPaint, 3.3, 1.15, -11.9);
  W.spots.mailbox = { x: 3.3, z: -12.4 };
  // the family car in the driveway
  const paint = new THREE.MeshPhysicalMaterial({ map: TX.carPaintTexture('#3c5a7a', 30), metalness: 0.1, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.06 });
  try {
    const car = buildCar('suv', paint, { noSearch: true }); car.position.set(6.2, 0, -9.3); car.rotation.y = Math.PI; W.scene.add(car);
    car.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
    solid(5.2, -11.7, 7.2, -6.9, 9, { kind: 'car' });
  } catch (e) { console.warn('car', e); }
  // front yard trees and back yard
  tree(-8.5, -8.5, 1.1, 0); tree(9.4, 7.5, 1.3, 1); tree(-8.5, 8.0, 0.9, 2);
  // back yard: patio, a swing hung on the big tree, garden bed
  strip(-3, 5, 3, 7.5, M.concrete, 2, 0.02);
  backyardSwing(4.5, 7.6);
  // neighbours
  neighbour(-26, -1, M.sidingB); neighbour(26, -1, M.sidingC); neighbour(-50, -1, M.sidingC); neighbour(50, -1, M.siding);
  for (const x of [-38, -14, 14, 38]) tree(x, -9, 1 + ((x * 7) % 3) * 0.1, (x / 7) & 3);
  // park across the road
  park();
  // school (west) and office (east), across the road
  school(-52, -40);
  office(52, -40);
  // a band of distant trees closes the world
  for (let i = 0; i < 70; i++) {
    const a = i / 70 * Math.PI * 2, r = 95 + (i * 37 % 13);
    tree(Math.cos(a) * r, -15 + Math.sin(a) * r * 0.75, 1.4 + (i % 4) * 0.2, i % 3);
  }
  porchLight(-2.75, 2.2, -5.12);
  // world edge: you can't wander off forever
  W.bounds = { x0: -85, x1: 85, z0: -72, z1: 30 };
}
function porchLight(x, y, z) {
  const head = add(new THREE.CylinderGeometry(0.07, 0.09, 0.22, 12), std({ color: 0x333333, emissive: 0xffd8a0, emissiveIntensity: 0 }), x, y, z);
  const L = new THREE.PointLight(0xffcf96, 0, 9, 1.6); L.position.set(x, y - 0.1, z - 0.2); W.scene.add(L);
  W.lights.push({ L, bulb: head, street: true, max: 5 });
}
function streetLamp(x, z) {
  add(new THREE.CylinderGeometry(0.06, 0.08, 5, 10), M.black, x, 2.5, z);
  add(new THREE.BoxGeometry(0.06, 0.06, 1.0), M.black, x, 4.95, z - 0.5);
  const head = add(new THREE.BoxGeometry(0.3, 0.1, 0.5), std({ color: 0x222222, emissive: 0xffd8a0, emissiveIntensity: 0 }), x, 4.9, z - 1.0);
  const L = new THREE.SpotLight(0xffd6a0, 0, 22, 0.95, 0.6, 1.4); L.position.set(x, 4.85, z - 1.0); L.target.position.set(x, 0, z - 2); W.scene.add(L, L.target);
  W.lights.push({ L, bulb: head, street: true, max: 30 });
  solid(x - 0.1, z - 0.1, x + 0.1, z + 0.1, 9, { kind: 'pole' });
}
function backyardSwing(x, z) {
  // a tyre-free plank swing on two ropes from an A-frame
  const g = new THREE.Group(); g.position.set(x, 0, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), M.wood); l.position.set(sx * 0.9, 1.25, sz * 0.45); l.rotation.x = -sz * 0.33; l.castShadow = true; g.add(l); }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 10).rotateZ(Math.PI / 2), M.wood); bar.position.y = 2.45; g.add(bar);
  W.scene.add(g);
  W.swings.push(makeSwing(x, z, 2.42, 0));
  solid(x - 1.0, z - 0.95, x - 0.8, z + 0.95, 9); solid(x + 0.8, z - 0.95, x + 1.0, z + 0.95, 9);
}
function makeSwing(x, z, topY, ry) {
  const piv = new THREE.Group(); piv.position.set(x, topY, z); piv.rotation.y = ry;
  const len = topY - 0.5;
  for (const sx of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 5), M.chain); c.position.set(sx * 0.22, -len / 2, 0); piv.add(c); }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.18), M.black); seat.position.y = -len; seat.castShadow = true; piv.add(seat);
  W.scene.add(piv);
  return { piv, x, z, topY, len, ang: 0, vel: 0, ry, user: null };
}
function park() {
  const cx = 0, cz = -40;
  // gravel path and a sandbox
  W.pave(-1.5, -60, 1.5, -21.8, M.concrete, 2, 0.02);
  W.pave(-20, -42, 20, -39, M.concrete, 2, 0.021);
  // playground surface
  W.pave(4, -36, 16, -26, M.sand, 2, 0.022);
  // swing set (3 swings)
  const sx0 = 7, sz0 = -31;
  for (const s of [-1, 1]) for (const k of [-1, 1]) { const l = add(new THREE.CylinderGeometry(0.05, 0.05, 2.9, 10), M.metalPaint, sx0 + s * 2.4, 1.4, sz0 + k * 0.55); l.rotation.x = -k * 0.38; }
  add(new THREE.CylinderGeometry(0.06, 0.06, 4.9, 10).rotateZ(Math.PI / 2), M.metalPaint, sx0, 2.7, sz0);
  for (const dx of [-1.4, 0, 1.4]) W.swings.push(makeSwing(sx0 + dx, sz0, 2.67, 0));
  solid(sx0 - 2.5, sz0 - 1.1, sx0 - 2.3, sz0 + 1.1, 9); solid(sx0 + 2.3, sz0 - 1.1, sx0 + 2.5, sz0 + 1.1, 9);
  W.spots.swingset = { x: sx0, z: sz0 };
  // slide: a ladder up to a platform, a chute down
  const px = 13, pz = -30;
  for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) add(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 10), M.plasticY, px + dx, 0.8, pz + dz);
  block(px, 1.5, pz, 1.1, 0.08, 1.1, M.plasticB, { kind: 'platform' });
  for (let i = 0; i < 5; i++) block(px - 0.85, 0.3 * i, pz, 0.6, 0.3, 0.6, M.plasticY, { kind: 'step', solid: true });
  // the chute, from the platform edge down to the ground toward +x
  const chute = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.05, 0.55), M.plasticR);
  chute.position.set(px + 1.6, 0.85, pz); chute.rotation.z = -0.56; chute.castShadow = true; W.scene.add(chute);
  for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.04), M.plasticR); r.position.set(px + 1.6, 0.93, pz + s * 0.28); r.rotation.z = -0.56; W.scene.add(r); }
  W.slide = { x0: px + 0.55, x1: px + 2.75, z: pz, y0: 1.58, y1: 0.12 };
  W.spots.slide = { x: px - 0.85, z: pz };
  // sandbox
  block(10, 0, -24.4, 3, 0.25, 2, M.wood, { kind: 'sandbox', solid: false });
  // benches
  for (const [bx, bz, ry] of [[-6, -38.4, Math.PI], [6, -38.4, Math.PI], [-12, -30, Math.PI / 2]]) bench(bx, bz, ry);
  W.spots.bench = { x: -6, z: -37.9, face: 0, seatY: 0.45 };
  // basketball half court
  W.pave(-18, -36, -6, -26, M.asphalt, 4, 0.022);
  const hoopX = -12, hoopZ = -35.4;
  add(new THREE.CylinderGeometry(0.07, 0.07, 3.3, 10), M.black, hoopX, 1.65, hoopZ - 0.5);
  add(new THREE.BoxGeometry(1.8, 1.05, 0.04), std({ color: 0xf4f4f4, roughness: 0.3 }), hoopX, 3.3, hoopZ);
  add(new THREE.TorusGeometry(0.23, 0.012, 8, 24).rotateX(Math.PI / 2), std({ color: 0xe0501c, metalness: 0.5, roughness: 0.4 }), hoopX, 3.05, hoopZ + 0.28);
  solid(hoopX - 0.1, hoopZ - 0.6, hoopX + 0.1, hoopZ - 0.4, 9);
  W.spots.hoop = { x: hoopX, z: hoopZ + 3.2, rim: new THREE.Vector3(hoopX, 3.05, hoopZ + 0.28) };
  // trees in the park
  for (const [x, z, s] of [[-18, -48, 1.3], [-8, -54, 1.1], [8, -52, 1.4], [18, -46, 1.2], [-24, -32, 1.1], [22, -30, 1.0], [-4, -26, 0.9], [16, -56, 1.2], [-15, -58, 1.3]]) tree(x, z, s, (x + z) & 3);
  // pond
  const pond = new THREE.Mesh(new THREE.CircleGeometry(5, 40).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x2c4a52, roughness: 0.05, metalness: 0.1, transmission: 0, envMapIntensity: 1.5 }));
  pond.position.set(-8, 0.03, -48); W.scene.add(pond);
  W.pond = { x: -8, z: -48, r: 5 };
}
function bench(x, z, ry) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 0.12), M.wood); s.position.set(0, 0.45, -0.15 + i * 0.14); g.add(s); }
  for (let i = 0; i < 2; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.03), M.wood); s.position.set(0, 0.62 + i * 0.14, 0.2); g.add(s); }
  for (const sx of [-0.7, 0.7]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 0.4), M.black); l.position.set(sx, 0.22, 0); g.add(l); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  W.scene.add(g);
  const along = Math.abs(Math.sin(ry)) > 0.5;
  solid(x - (along ? 0.25 : 0.8), z - (along ? 0.8 : 0.25), x + (along ? 0.25 : 0.8), z + (along ? 0.8 : 0.25), 0.47, { kind: 'bench' });
}
function school(x, z) {
  const w = 26, d = 16, h = 7.5;
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const body = new THREE.Mesh(boxGeo(w, h, d, 2.4), M.brick); body.position.y = h / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.4, d + 0.6), M.concrete); roof.position.y = h + 0.2; g.add(roof);
  const winMat = std({ color: 0x31414e, roughness: 0.05, metalness: 0.5 });
  for (let fl = 0; fl < 2; fl++) for (let i = 0; i < 8; i++) { if (fl === 0 && (i === 3 || i === 4)) continue; const wm = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.5), winMat); wm.position.set(-w / 2 + 1.8 + i * 3.2, 1.6 + fl * 3.4, d / 2 + 0.01); g.add(wm); const sl = new THREE.Mesh(new THREE.BoxGeometry(2, 0.08, 0.15), M.concrete); sl.position.set(wm.position.x, wm.position.y - 0.8, d / 2 + 0.05); g.add(sl); }
  const dm = new THREE.Mesh(new THREE.BoxGeometry(3, 2.6, 0.08), std({ color: 0x24414f, roughness: 0.2, metalness: 0.6 })); dm.position.set(0, 1.3, d / 2 + 0.02); g.add(dm);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.1), std({ map: TX.signTexture(['MAPLE GROVE SCHOOL'], '#1f3550', '#f4efe2', 1024, 140), roughness: 0.6 })); sign.position.set(0, 3.2, d / 2 + 0.03); g.add(sign);
  g.rotation.y = Math.PI;   // the front faces the street (+z → north)
  g.rotation.y = 0;
  W.scene.add(g);
  solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 9, { kind: 'school' });
  W.spots.school = { x, z: z + d / 2 + 0.9, label: 'school' };
  W.pave(x - 2, z + d / 2, x + 2, -21.8, M.concrete, 2, 0.023);
  // flagpole
  add(new THREE.CylinderGeometry(0.05, 0.06, 8, 10), M.steel, x + 6, 4, z + d / 2 + 3);
  const flag = add(new THREE.PlaneGeometry(1.5, 0.9), std({ color: 0xc8382c, side: THREE.DoubleSide, roughness: 0.8 }), x + 6.78, 7.4, z + d / 2 + 3);
  W.flag = flag;
}
function office(x, z) {
  const w = 18, d = 14, h = 22;
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const core = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M.officeGlass); core.position.y = h / 2; core.castShadow = true; g.add(core);
  for (let i = 0; i <= 6; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.3, d + 0.2), M.office); f.position.y = i * (h / 6); g.add(f); }
  for (let i = 0; i <= 6; i++) for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, 0.2), M.office); m.position.set(-w / 2 + i * w / 6, h / 2, s * (d / 2 + 0.05)); g.add(m); }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.9), std({ map: TX.signTexture(['HARBOR & CO.'], '#20262c', '#e8e8e8', 1024, 130), roughness: 0.5 })); sign.position.set(0, 3.4, d / 2 + 0.12); g.add(sign);
  const dm = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 0.1), std({ color: 0x1a2630, roughness: 0.05, metalness: 0.7 })); dm.position.set(0, 1.4, d / 2 + 0.1); g.add(dm);
  W.scene.add(g);
  solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 99, { kind: 'office' });
  W.spots.office = { x, z: z + d / 2 + 0.9, label: 'office' };
  W.pave(x - 2, z + d / 2, x + 2, -21.8, M.concrete, 2, 0.023);
  // a small hospital-clinic next door
  const hc = new THREE.Group(); hc.position.set(x - 22, 0, z + 2);
  const hb = new THREE.Mesh(boxGeo(14, 6, 10, 2.5), M.concrete); hb.position.y = 3; hb.castShadow = true; hc.add(hb);
  const hs = new THREE.Mesh(new THREE.PlaneGeometry(6, 1), std({ map: TX.signTexture(['+ CLINIC'], '#f4f4f4', '#c62828', 1024, 170), roughness: 0.5 })); hs.position.set(0, 4.6, 5.02); hc.add(hs);
  const hdm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 0.08), std({ color: 0x9fc4d6, roughness: 0.05, metalness: 0.4 })); hdm.position.set(0, 1.2, 5.02); hc.add(hdm);
  W.scene.add(hc);
  solid(x - 29, z - 3, x - 15, z + 7, 99, { kind: 'clinic' });
  W.spots.clinic = { x: x - 22, z: z + 7.9 };
  W.pave(x - 24, z + 7, x - 20, -21.8, M.concrete, 2, 0.023);
}

// ------------------------------------------------------------------ sky and light
export function makeSky(scene, renderer) {
  const sky = new Sky(); sky.scale.setScalar(4000);
  const su = sky.material.uniforms;
  su.turbidity.value = 3.5; su.rayleigh.value = 1.2; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.8;
  scene.add(sky);
  const sun = new THREE.DirectionalLight(0xfff1dd, 3);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 300;
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a5040, 0.5); scene.add(hemi);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); const envSky = new Sky(); envSky.scale.setScalar(1000); envScene.add(envSky);
  let envRT = null, lastEnvH = -99;
  const sunDir = new THREE.Vector3();
  const api = {
    sky, sun, hemi, sunDir, night: 0, cloud: 0, flash: 0,
    setTime(hour, focus) {
      const a = (hour - 6) / 12 * Math.PI;
      const el = Math.sin(a) * 0.9, az = Math.cos(a);
      sunDir.set(az * 0.8, el, -0.5 + 0.15 * (1 - Math.abs(el))).normalize();
      const up = sunDir.y;
      su.sunPosition.value.copy(sunDir);
      const day = THREE.MathUtils.smoothstep(up, -0.12, 0.22);
      api.night = 1 - day;
      su.rayleigh.value = 0.8 + 2.0 * (1 - THREE.MathUtils.smoothstep(up, 0.0, 0.5));
      const low = 1 - THREE.MathUtils.smoothstep(up, 0.02, 0.4);
      sun.color.setRGB(1, 0.95 - low * 0.3, 0.88 - low * 0.5);
      sun.intensity = 3.2 * day;
      if (up < -0.04) { sun.color.setRGB(0.55, 0.65, 0.95); sun.intensity = 0.8; }
      const ld = up > -0.04 ? sunDir : new THREE.Vector3(-sunDir.x, Math.abs(sunDir.y) + 0.5, -sunDir.z).normalize();
      sun.position.copy(focus).addScaledVector(ld, 120); sun.target.position.copy(focus);
      hemi.intensity = 0.16 + 0.35 * day; hemi.color.setRGB(0.75 + 0.0 * day, 0.85, 1);
      renderer.toneMappingExposure = 0.85 - 0.13 * day;
      scene.fog.color.setRGB(0.62 * day + 0.02, 0.7 * day + 0.03, 0.8 * day + 0.06).lerp(new THREE.Color(0.9, 0.62, 0.45), low * day * 0.35);
      scene.environmentIntensity = Q_ENV * (0.06 + 0.4 * day);
      // overcast / rain: the sun hides, the sky goes milky gray, the distance closes in
      const c = api.cloud;
      if (c > 0.001) {
        sun.intensity *= 1 - 0.85 * c; sun.shadow.intensity = 1 - 0.75 * c;
        hemi.intensity = hemi.intensity * (1 + 0.3 * c) + api.flash * 4;
        su.turbidity.value = 3.5 + 16 * c; su.mieCoefficient.value = 0.004 + 0.03 * c;
        scene.fog.color.lerp(new THREE.Color(0.42 * day + 0.03, 0.45 * day + 0.035, 0.48 * day + 0.045), c);
        scene.fog.near = 70 - 55 * c; scene.fog.far = 230 - 150 * c;
      } else { sun.shadow.intensity = 1; su.turbidity.value = 3.5; su.mieCoefficient.value = 0.004; scene.fog.near = 70; scene.fog.far = 230; }
      if (Math.abs(hour - lastEnvH) > 0.4 || Math.abs(c - (api.lastC ?? 0)) > 0.15) {
        api.lastC = c;
        lastEnvH = hour;
        envSky.material.uniforms.sunPosition.value.copy(sunDir);
        envSky.material.uniforms.rayleigh.value = su.rayleigh.value;
        envSky.material.uniforms.mieCoefficient.value = su.mieCoefficient.value;
        const nrt = pmrem.fromScene(envScene, 0, 0.1, 2000);
        scene.environment = nrt.texture;
        if (envRT) envRT.dispose(); envRT = nrt;
      }
    },
  };
  return api;
}

export function buildWorld(scene) {
  W.scene = scene;
  materials();
  house();
  outdoors();
  return W;
}

// ------------------------------------------------------------------ queries
// what are you standing on, and can you move there
export function groundAt(x, z, y, step) {
  let g = 0;
  if ((z > -14 && z < -12.2) || (z > -21.8 && z < -20)) g = 0.13;
  for (const s of W.solids) {
    if (!s.on || x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue;
    if (s.top <= y + step && s.top > g) g = s.top;
  }
  return g;
}
// push a circle out of the solid boxes that are taller than you can step
export function collide(p, r, y, step) {
  for (const s of W.solids) {
    if (!s.on || s.top <= y + step || s.y0 > y + 1.5) continue;
    const cx = Math.max(s.x0, Math.min(p.x, s.x1)), cz = Math.max(s.z0, Math.min(p.z, s.z1));
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
    else {   // centre inside: leave by the nearest side
      const o = [p.x - s.x0, s.x1 - p.x, p.z - s.z0, s.z1 - p.z], i = o.indexOf(Math.min(...o));
      if (i === 0) p.x = s.x0 - r; else if (i === 1) p.x = s.x1 + r; else if (i === 2) p.z = s.z0 - r; else p.z = s.z1 + r;
    }
  }
  const b = W.bounds; if (b) { p.x = Math.max(b.x0, Math.min(b.x1, p.x)); p.z = Math.max(b.z0, Math.min(b.z1, p.z)); }
}
export function insideHouse(x, z) { const h = W.house; return x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1; }
export function roomAt(x, z) {
  if (!insideHouse(x, z)) return null;
  if (z < 1) return x < 0 ? 'living' : 'kitchen';
  return x < -2.5 ? 'parents' : x < 0.5 ? 'bath' : 'kid';
}
export function surfaceAt(x, z) {
  const r = roomAt(x, z);
  if (r) return r === 'living' ? 'wood' : r === 'kitchen' || r === 'bath' ? 'tile' : 'carpet';
  if (z < -12.2 && z > -21.8) return z > -14 || z < -20 ? 'concrete' : 'asphalt';
  if (Math.abs(x + 3.5) < 0.6 && z < -5 && z > -12) return 'concrete';
  if (x > 4.2 && x < 8.2 && z < -5 && z > -14) return 'concrete';
  if (x > 4 && x < 16 && z > -36 && z < -26) return 'sand';
  if (Math.abs(x) < 1.5 && z < -21.8 && z > -60) return 'concrete';
  return 'grass';
}
