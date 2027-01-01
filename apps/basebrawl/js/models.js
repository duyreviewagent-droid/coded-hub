// models.js — real CC0 models (Poly Haven, optimised into web/assets/models/*.glb).
// Call `await loadModels()` once at start-up, then `model(name)` returns a fresh clone (shared geometry + materials):
// real-world metres, origin at the bottom centre, +y up, shadows on. Unknown or not-yet-loaded names return null.
// `modelRaw(name)` returns a clone in the file's own coordinates (used by avatar.js for held items).
//
// Props (size = width x × height y × depth z in metres, after the listed rotation):
//   barrel         0.56 × 0.88 × 0.56   red hazard oil drum          barrel_blue   0.63 × 0.93 × 0.64  blue steel drum
//   wood_barrel    0.74 × 0.91 × 0.74   wooden barrel                tyre          0.60 × 0.16 × 0.60  old tyre lying flat
//   tyre_up        0.60 × 0.60 × 0.16   old tyre standing            propane       0.34 × 0.55 × 0.34  gas bottle
//   jerrycan       0.35 × 0.45 × 0.17   metal jerrycan               cardboard_box 0.39 × 0.34 × 0.52
//   military_crate 0.82 × 0.30 × 0.54   olive crate w/ cloth         crate         0.53 × 0.46 × 1.17  long wooden crate
//   crate_small    0.82 × 0.35 × 0.41   wooden crate                 ammo_crate    1.24 × 0.46 × 0.52  wooden military crate
//   ammo_box       0.09 × 0.18 × 0.26   metal ammo can               trash_can     0.65 × 0.91 × 0.55  metal bin (open)
//   trash_bag      0.53 × 0.57 × 0.46                                cement_bag    0.46 × 0.18 × 0.70  sack (sandbag stand-in)
//   plastic_crate  0.30 × 0.26 × 0.41                                hydrant       0.27 × 0.80 × 0.32  fire hydrant
//   street_lamp    0.70 × 3.87 × 0.39                                road_barrier  1.54 × 0.83 × 0.64  concrete jersey barrier
//   covered_car    1.79 × 1.41 × 4.38   car under a tarp             chest         0.96 × 0.62 × 0.52  treasure chest
//   rock           0.17 × 0.14 × 0.32   small rock (scale it up)     boulder       1.26 × 0.99 × 1.82
//   fern           0.99 × 0.43 × 0.89   alpha-tested foliage
//   grass          0.22 × 0.22 × 0.22   grass clump                  stump         1.43 × 0.57 × 1.59  tree stump with roots
//   log            3.05 × 0.29 × 0.28   fallen dead trunk            aircon        0.80 × 0.93 × 0.37  outdoor AC unit
//   utility_box    0.52 × 1.12 × 0.43   street electrical cabinet    generator     0.81 × 0.58 × 0.56  portable generator
//   extinguisher   0.28 × 0.66 × 0.37
// Held-item sources (used by avatar.js): w_pistol w_rifle w_stick_grenade w_bat w_axe w_sledge w_katana
//   w_dagger w_apple w_medkit
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BASE = new URL('../assets/models/', import.meta.url).href;
// file, optional rotation (radians, applied before normalising)
const DEF = {
  barrel: {}, barrel_blue: {}, wood_barrel: {}, tyre: { file: 'tyre', rot: [Math.PI / 2, 0, 0] }, tyre_up: { file: 'tyre' },
  propane: {}, jerrycan: {}, cardboard_box: {}, military_crate: {}, crate: {}, crate_small: {}, ammo_crate: {}, ammo_box: {},
  trash_can: {}, trash_bag: {}, cement_bag: {}, plastic_crate: {}, hydrant: {}, street_lamp: {}, road_barrier: {},
  covered_car: {}, chest: {}, rock: {}, boulder: {}, fern: {}, grass: {}, stump: {}, log: {}, aircon: {},
  utility_box: {}, generator: {}, extinguisher: {},
  w_pistol: {}, w_rifle: {}, w_stick_grenade: {}, w_bat: {}, w_axe: {}, w_sledge: {}, w_katana: {},
  w_dagger: {}, w_apple: {}, w_medkit: {},
};
export const MODEL_NAMES = Object.keys(DEF);
// real sizes [x, y, z] in metres of model(name) (filled in exactly once loaded)
export const SIZES = {
  barrel: [.56, .88, .56], barrel_blue: [.63, .93, .64], wood_barrel: [.74, .91, .74], tyre: [.6, .16, .6], tyre_up: [.6, .6, .16],
  propane: [.34, .55, .34], jerrycan: [.35, .45, .17], cardboard_box: [.39, .34, .52], military_crate: [.82, .3, .54], crate: [.53, .46, 1.17],
  crate_small: [.82, .35, .41], ammo_crate: [1.24, .46, .52], ammo_box: [.09, .18, .26], trash_can: [.65, .91, .55], trash_bag: [.53, .57, .46],
  cement_bag: [.46, .18, .7], plastic_crate: [.3, .26, .41], hydrant: [.27, .8, .32], street_lamp: [.7, 3.87, .39], road_barrier: [1.54, .83, .64],
  covered_car: [1.79, 1.41, 4.38], chest: [.96, .62, .52], rock: [.17, .14, .32], boulder: [1.26, .99, 1.82], fern: [.99, .43, .89],
  grass: [.22, .22, .22], stump: [1.43, .57, 1.59], log: [3.05, .29, .28], aircon: [.8, .93, .37],
  utility_box: [.52, 1.12, .43], generator: [.81, .58, .56], extinguisher: [.28, .66, .37],
};

const raw = new Map(), norm = new Map(), pending = new Map();
const loader = new GLTFLoader();

function prep(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      m.envMapIntensity = 1;
      if (m.transparent) { m.depthWrite = false; o.castShadow = false; }   // glass
      if (m.alphaTest > 0) { m.side = THREE.DoubleSide; m.transparent = false; m.depthWrite = true; }   // foliage cut-outs
    }
  });
  return root;
}

function loadFile(file) {
  if (raw.has(file)) return Promise.resolve(raw.get(file));
  if (!pending.has(file)) pending.set(file, loader.loadAsync(BASE + file + '.glb').then(g => { const r = prep(g.scene); raw.set(file, r); return r; }));
  return pending.get(file);
}

function normalise(name) {
  const d = DEF[name], r = raw.get(d.file || name); if (!r) return null;
  const inner = r.clone(); if (d.rot) inner.rotation.set(...d.rot);
  const outer = new THREE.Group(); outer.add(inner); outer.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(inner), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  inner.position.set(-c.x, -b.min.y, -c.z);
  if (!name.startsWith('w_')) SIZES[name] = [+s.x.toFixed(3), +s.y.toFixed(3), +s.z.toFixed(3)];
  outer.name = name;
  return outer;
}

// preload (all models when names is omitted); never rejects — a missing file just means model() returns null
export async function loadModels(names = MODEL_NAMES) {
  const files = [...new Set(names.filter(n => DEF[n]).map(n => DEF[n].file || n))];
  await Promise.all(files.map(f => loadFile(f).catch(e => console.warn('model failed', f, e))));
  for (const n of names) if (DEF[n] && !norm.has(n)) { const o = normalise(n); if (o) norm.set(n, o); }
}
export function hasModel(name) { return norm.has(name); }
export function model(name) { const o = norm.get(name); return o ? o.clone() : null; }
export function modelRaw(name) { const r = raw.get((DEF[name] && DEF[name].file) || name); return r ? r.clone() : null; }
