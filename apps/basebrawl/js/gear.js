// gear.js — realistic held items + rendered item icons.
// itemModel(it): a Group for the hand socket. Convention: points along local -y (the way the arm points), local +z is "up"
//   when the arm aims forward, grip at the origin, metres (an avatar is ~1.75 m tall).
//   Items with a real Poly Haven model (models.js) use it once loaded; everything else is built here from PBR parts.
// itemIcon(it): <img> HTML of a rendered three-quarter studio shot (cached data URL), emoji fallback.
// Internally every item is authored in a "gun frame": +x forward (muzzle / blade tip), +y up, grip at the origin.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { modelRaw } from './models.js';

const PI = Math.PI;
// ------------------------------------------------------------------ procedural textures
function canvasTex(w, h, draw, srgb = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
let _seed = 7; const rnd = () => ((_seed = (_seed * 16807) % 2147483647) / 2147483647);
const TX = {};
function tex() {
  if (TX.grunge) return TX;
  // roughness variation + fine scratches (G channel is read as roughness)
  TX.grunge = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = 'rgb(205,205,205)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const v = 160 + rnd() * 95 | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; const r = 2 + rnd() * 10; g.beginPath(); g.arc(rnd() * w, rnd() * h, r, 0, 7); g.fill(); }
    g.lineWidth = .7; for (let i = 0; i < 140; i++) { const v = 120 + rnd() * 60 | 0; g.strokeStyle = `rgba(${v},${v},${v},.6)`; const x = rnd() * w, y = rnd() * h, a = rnd() * 6.3, l = 4 + rnd() * 26; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  });
  // wood grain (colour), grain runs along u
  TX.wood = canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#6a4226'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y++) { const k = Math.sin(y * .45 + Math.sin(y * .07) * 4) * .5 + .5; g.fillStyle = `rgba(${60 + k * 40 | 0},${34 + k * 22 | 0},${18 + k * 10 | 0},${.25 + k * .3})`; g.fillRect(0, y, w, 1); }
    for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(40,22,10,${.08 + rnd() * .18})`; g.lineWidth = .5 + rnd() * 1.2; const y = rnd() * h; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * .01 + i) * 3 + (rnd() - .5) * 1.5); g.stroke(); }
    for (let i = 0; i < 4; i++) { const x = rnd() * w, y = rnd() * h; const gr = g.createRadialGradient(x, y, 1, x, y, 10); gr.addColorStop(0, 'rgba(40,20,8,.7)'); gr.addColorStop(1, 'rgba(40,20,8,0)'); g.fillStyle = gr; g.fillRect(x - 12, y - 6, 24, 12); }
  }, true);
  // stippled grip (bump)
  TX.stipple = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); for (let i = 0; i < 1800; i++) { const v = rnd() < .5 ? 40 : 220; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5); } });
  TX.stipple.repeat.set(3, 3);
  // fabric weave (bump)
  TX.weave = canvasTex(64, 64, (g, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = ((x >> 1) + (y >> 1)) % 2 ? 170 + rnd() * 40 : 90 + rnd() * 40; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1); } });
  TX.weave.repeat.set(6, 6);
  // candy stripes (colour)
  TX.candy = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#f4f1ec'; g.fillRect(0, 0, w, h); g.fillStyle = '#c8141c'; for (let i = -2; i < 6; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 16, 0); g.lineTo(i * 32 + 16 + 64, h); g.lineTo(i * 32 + 64, h); g.fill(); } }, true);
  TX.candy.repeat.set(1, 6);
  // hazard stripes
  TX.hazard = canvasTex(128, 32, (g, w, h) => { g.fillStyle = '#e8b400'; g.fillRect(0, 0, w, h); g.fillStyle = '#151515'; for (let i = -1; i < 9; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16 + 8, 0); g.lineTo(i * 16 + 8 + 32, h); g.lineTo(i * 16 + 32, h); g.fill(); } }, true);
  return TX;
}

// ------------------------------------------------------------------ materials
const MC = new Map();
function std(key, o, phys = false) {
  if (MC.has(key)) return MC.get(key);
  const m = phys ? new THREE.MeshPhysicalMaterial(o) : new THREE.MeshStandardMaterial(o);
  m.envMapIntensity = 1; m.name = key; MC.set(key, m); return m;
}
const glowMats = new Set(), keepMats = new Set();
const M = {
  get gunmetal() { return std('gunmetal', { color: 0x2c2f33, metalness: .85, roughness: .5, roughnessMap: tex().grunge }); },
  get blued() { return std('blued', { color: 0x1c2026, metalness: .9, roughness: .32, roughnessMap: tex().grunge }); },
  get anod() { return std('anod', { color: 0x222324, metalness: .55, roughness: .55, roughnessMap: tex().grunge }); },
  get polymer() { return std('polymer', { color: 0x1d1e20, metalness: 0, roughness: .78, bumpMap: tex().stipple, bumpScale: .6 }); },
  get polySmooth() { return std('polySmooth', { color: 0x202124, metalness: 0, roughness: .55 }); },
  get fde() { return std('fde', { color: 0x9c8762, metalness: 0, roughness: .7, bumpMap: tex().stipple, bumpScale: .4 }); },
  get steel() { return std('steel', { color: 0xc4c8cc, metalness: 1, roughness: .3, roughnessMap: tex().grunge }); },
  get worn() { return std('worn', { color: 0x8e9398, metalness: 1, roughness: .48, roughnessMap: tex().grunge }); },
  get chrome() { return std('chrome', { color: 0xe8eaec, metalness: 1, roughness: .12 }); },
  get brass() { return std('brass', { color: 0xc9a04a, metalness: 1, roughness: .32, roughnessMap: tex().grunge }); },
  get copper() { return std('copper', { color: 0xc8764a, metalness: 1, roughness: .3, roughnessMap: tex().grunge }); },
  get wood() { return std('wood', { color: 0xd8c8b8, map: tex().wood, metalness: 0, roughness: .55 }); },
  get darkwood() { return std('darkwood', { color: 0x8a6a58, map: tex().wood, metalness: 0, roughness: .5 }); },
  get rubber() { return std('rubber', { color: 0x161616, metalness: 0, roughness: .92, bumpMap: tex().stipple, bumpScale: .5 }); },
  get leather() { return std('leather', { color: 0x4a2c1a, metalness: 0, roughness: .62, bumpMap: tex().stipple, bumpScale: .25 }); },
  get olive() { return std('olive', { color: 0x4b5232, metalness: .3, roughness: .62, roughnessMap: tex().grunge }); },
  get odcloth() { return std('odcloth', { color: 0x5a5c3c, metalness: 0, roughness: .95, bumpMap: tex().weave, bumpScale: .6 }); },
  get white() { return std('white', { color: 0xe6e6e2, metalness: 0, roughness: .45 }); },
  get offwhite() { return std('offwhite', { color: 0xd8d2c0, metalness: 0, roughness: .8 }); },
  get gauze() { return std('gauze', { color: 0xf2efe6, metalness: 0, roughness: .95, bumpMap: tex().weave, bumpScale: 1 }); },
  get redpaint() { return std('redpaint', { color: 0xa01c18, metalness: .3, roughness: .42, roughnessMap: tex().grunge }); },
  get orange() { return std('orange', { color: 0xe8620e, metalness: 0, roughness: .5 }); },
  get yellow() { return std('yellow', { color: 0xe8b410, metalness: .1, roughness: .5 }); },
  get blackhole() { return std('blackhole', { color: 0x050505, metalness: 0, roughness: 1 }); },
  get lens() { const m = std('lens', { color: 0x0c1a28, metalness: 1, roughness: .04 }); keepMats.add(m); return m; },
  get glass() { const m = std('glass', { color: 0xd8ecf4, metalness: 0, roughness: .06, transparent: true, opacity: .32, depthWrite: false }); keepMats.add(m); return m; },
  get hazard() { return std('hazard', { color: 0xffffff, map: tex().hazard, metalness: .2, roughness: .55 }); },
  get candy() { return std('candy', { color: 0xffffff, map: tex().candy, metalness: 0, roughness: .22, clearcoat: 1, clearcoatRoughness: .1 }, true); },
  get snow() { return std('snow', { color: 0xf4f8ff, metalness: 0, roughness: .85, bumpMap: tex().grunge, bumpScale: 3 }); },
  get gold() { return std('gold', { color: 0xf2c25a, metalness: 1, roughness: .16 }); },
};
const paint = (c, r = .45, mt = .2) => std('p' + c + r + mt, { color: c, metalness: mt, roughness: r, roughnessMap: tex().grunge });
const plastic = (c, r = .42) => std('pl' + c + r, { color: c, metalness: 0, roughness: r });
const glow = (c, k = 1.6) => { const m = std('g' + c + k, { color: c, emissive: c, emissiveIntensity: k, roughness: .3, metalness: 0 }); glowMats.add(m); keepMats.add(m); return m; };
const liquid = (c) => { const m = std('liq' + c, { color: c, emissive: c, emissiveIntensity: .35, roughness: .1, metalness: 0, transparent: true, opacity: .85 }); keepMats.add(m); return m; };
const hex = c => c.toString(16).padStart(6, '0');

// ------------------------------------------------------------------ building kit (gun frame)
class Kit {
  constructor() { this.g = new THREE.Group(); }
  add(geo, m, p, r, s = null) { const o = new THREE.Mesh(geo, m); o.position.set(...(p || [0, 0, 0])); o.rotation.set(...(r || [0, 0, 0])); if (s) o.scale.set(...s); this.g.add(o); return o; }
  // rounded box; radius defaults to a small bevel
  box(w, h, d, m, p, r, rad) { rad = rad ?? Math.min(w, h, d) * .18; return this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(rad, Math.min(w, h, d) / 2 - 1e-4)), m, p, r); }
  // cylinder along axis x (default), y or z; r2 = radius at the +axis end
  cyl(r, len, m, p, { r2 = r, axis = 'x', seg = 20, open = false, rot } = {}) {
    const geo = new THREE.CylinderGeometry(r2, r, len, seg, 1, open);
    return this.add(geo, m, p, rot || (axis === 'x' ? [0, 0, -PI / 2] : axis === 'z' ? [PI / 2, 0, 0] : [0, 0, 0]));
  }
  // lathe profile [[radius, along], ...] around axis
  lathe(pts, m, p, { axis = 'y', seg = 28, rot } = {}) {
    const geo = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), seg);
    return this.add(geo, m, p, rot || (axis === 'x' ? [0, 0, -PI / 2] : axis === 'z' ? [PI / 2, 0, 0] : [0, 0, 0]));
  }
  torus(R, r, m, p, rot = [0, 0, 0], arc = PI * 2, seg = 24) { return this.add(new THREE.TorusGeometry(R, r, 8, seg, arc), m, p, rot); }
  sphere(r, m, p, s = null, seg = 20) { return this.add(new THREE.SphereGeometry(r, seg, Math.max(8, seg * .7 | 0)), m, p, [0, 0, 0], s); }
  tube(pts, r, m, seg = 32, rad = 10) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q))), seg, r, rad, false), m); }
  // extruded 2D outline in the x-y plane, thickness along z (centred)
  ext(pts, depth, m, p = [0, 0, 0], r = [0, 0, 0], bevel = .002) {
    const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8 });
    geo.translate(0, 0, -depth / 2); return this.add(geo, m, p, r);
  }
  shape(sh, depth, m, p = [0, 0, 0], r = [0, 0, 0], bevel = .002) {
    const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
    geo.translate(0, 0, -depth / 2); return this.add(geo, m, p, r);
  }
  // common parts
  triggerGuard(x, y, m = M.polymer, w = .055) { this.box(w, .006, .012, m, [x, y - .028, 0], [0, 0, 0], .002); this.box(.006, .03, .012, m, [x + w / 2 - .003, y - .014, 0], [0, 0, -.2], .002); this.box(.005, .018, .006, M.blued, [x - .004, y - .012, 0], [0, 0, .25], .002); }
  rail(x0, x1, y, w = .022) { const L = x1 - x0; this.box(L, .007, w, M.anod, [(x0 + x1) / 2, y, 0], [0, 0, 0], .002); for (let x = x0 + .006; x < x1 - .004; x += .011) this.box(.005, .005, w + .002, M.anod, [x, y + .005, 0], [0, 0, 0], .0015); }
  redDot(x, y) { this.box(.05, .012, .026, M.anod, [x, y + .006, 0]); this.cyl(.018, .055, M.anod, [x, y + .03, 0], { seg: 20 }); this.cyl(.015, .003, M.lens, [x + .029, y + .03, 0], { seg: 20 }); this.cyl(.015, .003, M.lens, [x - .029, y + .03, 0], { seg: 20 }); }
  scope(x, y, len = .3, r = .018) {
    this.cyl(r * .75, len, M.anod, [x, y, 0], { seg: 22 });
    this.cyl(r, len * .25, M.anod, [x + len * .42, y, 0], { r2: r * 1.35, seg: 22 }); this.cyl(r * 1.05, len * .18, M.anod, [x - len * .44, y, 0], { seg: 22 });
    this.cyl(r * 1.25, .003, M.lens, [x + len * .55, y, 0], { seg: 22 }); this.cyl(r * .95, .003, M.lens, [x - len * .535, y, 0], { seg: 22 });
    this.cyl(r * .55, .03, M.anod, [x, y + r * .9, 0], { axis: 'y', seg: 14 }); this.cyl(r * .55, .03, M.anod, [x, y, r * .9], { axis: 'z', seg: 14 });
    this.box(.025, .02, .018, M.anod, [x - len * .25, y - r - .006, 0]); this.box(.025, .02, .018, M.anod, [x + len * .25, y - r - .006, 0]);
  }
  grip(x, y, m = M.polymer, h = .1, rake = .3) { this.box(.034, h, .03, m, [x, y - h / 2 + .01, 0], [0, 0, rake], .008); }
}

// glass bottle / flask helper (lathe outer glass + inner liquid + cork)
function flask(K, pts, liqCol, cork = true, scale = 1) {
  const s = pts.map(([r, y]) => [r * scale, y * scale]);
  K.lathe(s, M.glass, [0, 0, 0]);
  const top = s[s.length - 1][1];
  K.lathe(s.filter(([, y]) => y < top * .62).map(([r, y]) => [r * .9, y + .002]).concat([[0, top * .6]]), liquid(liqCol), [0, 0, 0]);
  if (cork) K.cyl(s[s.length - 1][0] * .95, .02 * scale, plastic(0x9a7448, .85), [0, top + .006 * scale, 0], { axis: 'y', seg: 14 });
}

// ------------------------------------------------------------------ builders (gun frame)
const B = {
  // ---------------- handguns
  pistol(K) {
    K.box(.19, .032, .029, M.blued, [.045, .068, 0]);                       // slide
    for (let i = 0; i < 6; i++) K.box(.003, .022, .031, M.blackhole, [-.035 + i * .006, .068, 0], [0, 0, .25], .001);
    K.box(.17, .03, .027, M.polymer, [.04, .04, 0]);                         // frame
    K.grip(-.01, .03); K.box(.04, .01, .032, M.polymer, [-.03, -.075, 0], [0, 0, .3], .003);
    K.triggerGuard(.03, .03);
    K.cyl(.0065, .01, M.blued, [.141, .068, 0], { seg: 14 }); K.cyl(.004, .011, M.blackhole, [.142, .068, 0], { seg: 10 });
    K.box(.007, .006, .004, M.blued, [.13, .087, 0], 0, .001); K.box(.008, .007, .02, M.blued, [-.04, .088, 0], 0, .001);
    K.rail(.06, .11, .022, .02);
  },
  revolver(K, big) {
    const st = big ? M.blued : M.steel, L = big ? .2 : .14;
    K.cyl(.011, L, st, [.065 + L / 2, .07, 0], { seg: 18 }); K.box(L, .012, .014, st, [.065 + L / 2, .084, 0], 0, .004);   // barrel + rib
    K.cyl(.0045, .01, M.blackhole, [.068 + L, .07, 0], { seg: 10 }); K.box(.008, .012, .004, st, [.06 + L, .092, 0], 0, .001);
    K.box(.022, .012, .012, st, [.07 + L * .4, .057, 0], 0, .003);              // ejector housing
    K.box(.1, .05, .03, st, [.02, .066, 0], 0, .008);                          // frame
    K.cyl(.022, .042, M.worn, [.03, .062, 0], { seg: 6 });                    // cylinder (fluted look)
    K.cyl(.0235, .036, st, [.03, .062, 0], { seg: 24 });
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; K.cyl(.004, .044, M.blackhole, [.03, .062 + Math.cos(a) * .013, Math.sin(a) * .013], { seg: 8 }); }
    K.box(.016, .014, .01, st, [-.03, .09, 0], [0, 0, -.5], .003);           // hammer
    K.ext([[-.005, .05], [.012, .04], [-.006, -.015], [-.026, -.058], [-.058, -.056], [-.05, -.005], [-.03, .055]], .026, M.darkwood, [0, 0, 0], 0, .005);   // wood grip
    K.box(.028, .025, .033, st, [-.012, .045, 0], [0, 0, .35], .006);
    K.triggerGuard(.025, .04, st, .045);
  },
  flaregun(K) {
    const o = plastic(0xe0520c, .5);
    K.cyl(.02, .17, o, [.1, .07, 0], { seg: 22 }); K.cyl(.016, .006, M.blackhole, [.186, .07, 0], { seg: 16 });
    K.cyl(.023, .02, o, [.02, .07, 0], { seg: 22 }); K.box(.06, .04, .03, o, [.0, .05, 0], 0, .01);
    K.box(.038, .11, .032, o, [-.012, -.005, 0], [0, 0, .3], .012); K.triggerGuard(.03, .04, o);
    K.box(.016, .012, .01, M.blued, [-.025, .088, 0], [0, 0, -.4], .003);
  },
  // ---------------- SMGs
  smg(K) {
    K.box(.26, .058, .044, M.gunmetal, [.06, .07, 0]);                          // receiver
    K.box(.13, .052, .05, M.polymer, [.24, .06, 0], 0, .012);                   // handguard
    K.cyl(.009, .06, M.blued, [.33, .075, 0]); K.cyl(.013, .035, M.gunmetal, [.37, .075, 0]); K.cyl(.006, .036, M.blackhole, [.372, .075, 0], { seg: 10 });
    K.cyl(.008, .2, M.gunmetal, [.2, .102, .0], { seg: 12 });                    // cocking tube
    K.box(.012, .03, .02, M.gunmetal, [.31, .11, 0], 0, .004); K.cyl(.012, .016, M.gunmetal, [-.05, .108, 0], { axis: 'z', seg: 16 });
    K.rail(-.02, .14, .104, .02);
    K.box(.032, .13, .024, M.gunmetal, [.115, -.03, 0], [0, 0, .2], .006);       // curved-ish mag
    K.box(.034, .03, .026, M.gunmetal, [.128, -.1, 0], [0, 0, .32], .006);
    K.grip(0, .045); K.triggerGuard(.035, .045);
    K.box(.2, .008, .008, M.blued, [-.16, .08, .02], 0, .003); K.box(.2, .008, .008, M.blued, [-.16, .08, -.02], 0, .003);  // retracted stock
    K.box(.012, .085, .05, M.rubber, [-.265, .06, 0], 0, .005);
  },
  paintball(K) {
    const a = paint(0x2266cc, .3, .7), b = plastic(0x1a1a1a, .6);
    K.box(.2, .06, .04, a, [.04, .07, 0], 0, .012); K.cyl(.012, .3, M.steel, [.29, .08, 0], { seg: 18 }); K.cyl(.0085, .01, M.blackhole, [.44, .08, 0], { seg: 12 });
    K.lathe([[0, 0], [.03, 0], [.045, .03], [.045, .11], [.035, .13], [0, .13]], plastic(0xffd23a, .3), [.04, .11, 0]);   // hopper
    K.cyl(.01, .03, b, [.04, .11, 0], { axis: 'y' });
    K.grip(0, .045, b); K.triggerGuard(.03, .045, a);
    K.cyl(.033, .2, M.steel, [-.16, .05, 0], { seg: 20 }); K.sphere(.033, M.steel, [-.26, .05, 0]); K.cyl(.02, .03, M.blued, [-.045, .05, 0], { seg: 14 });   // air tank as stock
  },
  nailgun(K) {
    const y = plastic(0xf0b400, .45), k = plastic(0x1e1e1e, .7);
    K.cyl(.045, .2, y, [.1, .075, 0], { seg: 24 }); K.cyl(.047, .02, k, [.0, .075, 0], { seg: 24 }); K.box(.05, .07, .045, k, [.22, .06, 0], 0, .012);
    K.box(.04, .025, .02, M.worn, [.26, .035, 0], 0, .004); K.cyl(.006, .02, M.worn, [.285, .035, 0], { seg: 10 });   // nose
    K.box(.24, .028, .024, M.worn, [.11, -.035, 0], [0, 0, .3], .005);                                               // nail strip
    K.box(.034, .11, .034, k, [-.01, .0, 0], [0, 0, .25], .01); K.triggerGuard(.03, .04, k);
    K.box(.08, .06, .07, k, [-.03, -.075, 0], 0, .012); K.box(.07, .01, .072, plastic(0xd02020, .5), [-.03, -.06, 0], 0, .003);   // battery
  },
  blaster(K) {
    const o = plastic(0xff7a12, .45), bl = plastic(0x2a6ad8, .45), g = plastic(0xb8bcc0, .5);
    K.box(.3, .08, .05, bl, [.08, .07, 0], 0, .02); K.box(.12, .05, .055, o, [.29, .07, 0], 0, .015); K.cyl(.012, .01, M.blackhole, [.355, .07, 0], { seg: 14 });
    K.box(.06, .02, .056, o, [.08, .115, 0], 0, .008); K.box(.035, .11, .035, g, [-.005, 0, 0], [0, 0, .25], .01);
    K.box(.03, .12, .028, o, [.14, -.02, 0], [0, 0, .1], .006); K.triggerGuard(.035, .045, g);
    K.box(.12, .06, .03, bl, [-.12, .06, 0], 0, .012); K.box(.014, .08, .045, o, [-.18, .05, 0], 0, .006);
  },
  // ---------------- rifles
  rifle(K, v = '') {
    const wood = v === 'battle';
    const furn = wood ? M.wood : M.polymer;
    K.box(.2, .05, .04, M.anod, [.02, .045, 0]);                                // lower
    K.box(.24, .046, .042, M.anod, [.04, .087, 0]);                             // upper
    K.box(.03, .02, .006, M.blackhole, [.06, .09, -.022], 0, .002);
    if (wood) { K.box(.36, .06, .05, M.wood, [.3, .07, 0], 0, .018); K.box(.36, .07, .045, M.wood, [-.2, .055, 0], [0, 0, .08], .018); K.box(.015, .075, .046, M.rubber, [-.38, .04, 0], [0, 0, .08], .005); }
    else {
      K.box(.32, .056, .052, M.polymer, [.3, .085, 0], 0, .014);               // handguard
      for (let i = 0; i < 5; i++) K.box(.028, .014, .054, M.blackhole, [.18 + i * .055, .085, 0], 0, .006);
      K.cyl(.015, .17, M.anod, [-.14, .088, 0], { seg: 16 });                  // buffer tube
      K.box(.15, .066, .04, M.polymer, [-.235, .074, 0], [0, 0, .04], .014); K.box(.014, .08, .044, M.rubber, [-.316, .07, 0], 0, .005);
    }
    K.rail(-.07, .45, .116);
    K.cyl(.0095, .16, M.blued, [.53, .085, 0], { seg: 14 }); K.cyl(.013, .05, M.gunmetal, [.63, .085, 0], { seg: 6 }); K.cyl(.006, .052, M.blackhole, [.632, .085, 0], { seg: 10 });
    K.box(.02, .035, .024, M.anod, [.47, .11, 0], 0, .004);                     // gas block / front sight
    K.box(.04, .014, .012, M.anod, [-.04, .118, 0], 0, .004);                  // charging handle
    if (v === 'battle') { K.box(.07, .12, .03, M.gunmetal, [.12, -.02, 0], [0, 0, .02], .006); K.scope(.08, .16, .26, .016); }
    else {
      K.ext([[.078, .035], [.122, .035], [.13, -.05], [.158, -.14], [.118, -.152], [.094, -.062]], .024, M.gunmetal, [0, 0, 0], 0, .003);   // curved STANAG
      K.box(.048, .012, .03, M.polymer, [.139, -.148, 0], [0, 0, .35], .004);
      K.redDot(.08, .12);
    }
    K.grip(0, .035, wood ? M.polymer : M.polymer, .095, .32); K.triggerGuard(.04, .035, M.anod);
  },
  lmg(K) {
    K.box(.26, .075, .05, M.anod, [.04, .075, 0]); K.box(.3, .07, .06, M.polymer, [.33, .075, 0], 0, .016);
    K.cyl(.012, .32, M.blued, [.62, .08, 0], { seg: 14 }); K.cyl(.017, .07, M.gunmetal, [.8, .08, 0], { seg: 8 }); K.cyl(.008, .072, M.blackhole, [.804, .08, 0], { seg: 10 });
    K.box(.09, .09, .07, M.odcloth, [.1, -.04, 0], 0, .02); K.box(.08, .012, .072, M.olive, [.1, .0, 0], 0, .004);    // ammo pouch
    K.box(.16, .015, .018, M.anod, [.1, .14, 0], 0, .005); K.box(.012, .03, .015, M.anod, [.04, .125, 0]); K.box(.012, .03, .015, M.anod, [.16, .125, 0]);  // carry handle
    K.rail(-.05, .2, .118);
    K.box(.2, .01, .01, M.gunmetal, [.6, .058, .016], 0, .003); K.box(.2, .01, .01, M.gunmetal, [.6, .058, -.016], 0, .003); K.box(.02, .02, .045, M.gunmetal, [.7, .065, 0], 0, .004);    // folded bipod
    K.grip(0, .035, M.polymer, .095); K.triggerGuard(.04, .035, M.anod);
    K.box(.2, .07, .04, M.polymer, [-.18, .07, 0], [0, 0, .05], .015); K.box(.014, .08, .044, M.rubber, [-.29, .065, 0], 0, .005);
  },
  shotgun(K, v = '') {
    if (v === 'dbarrel') {
      for (const z of [-.013, .013]) { K.cyl(.0125, .55, M.blued, [.33, .085, z], { seg: 18 }); K.cyl(.0095, .01, M.blackhole, [.604, .085, z], { seg: 12 }); }
      K.box(.55, .006, .008, M.blued, [.33, .1, 0], 0, .002); K.sphere(.003, M.brass, [.6, .104, 0]);
      K.box(.24, .03, .036, M.wood, [.2, .06, 0], 0, .012); K.box(.11, .05, .045, M.worn, [.02, .075, 0], 0, .01);
      K.box(.34, .07, .042, M.wood, [-.2, .04, 0], [0, 0, .12], .02); K.box(.014, .085, .044, M.rubber, [-.37, .02, 0], [0, 0, .12], .005);
      K.triggerGuard(.02, .05, M.blued); return;
    }
    const auto = v === 'auto', furn = auto ? M.polymer : M.wood;
    K.box(.2, .06, .042, auto ? M.anod : M.blued, [.03, .075, 0], 0, .01);
    K.cyl(.0115, .5, M.blued, [.38, .095, 0], { seg: 18 }); K.cyl(.009, .01, M.blackhole, [.632, .095, 0], { seg: 12 }); K.box(.5, .005, .006, M.blued, [.38, .109, 0], 0, .002);
    K.sphere(.0035, M.brass, [.62, .113, 0]);
    if (auto) { K.box(.05, .12, .04, M.polymer, [.12, -.0, 0], [0, 0, .08], .01); K.box(.26, .06, .05, M.polymer, [.27, .07, 0], 0, .015); K.rail(-.04, .12, .114); K.redDot(.04, .118); K.grip(0, .045); K.cyl(.015, .15, M.anod, [-.14, .085, 0]); K.box(.14, .06, .04, M.polymer, [-.22, .07, 0], 0, .014); K.box(.012, .075, .044, M.rubber, [-.295, .068, 0], 0, .005); }
    else {
      K.cyl(.011, .38, M.blued, [.32, .067, 0], { seg: 16 });
      K.cyl(.021, .16, M.wood, [.3, .066, 0], { seg: 18 }); for (let i = 0; i < 6; i++) K.torus(.0212, .0018, M.darkwood, [.24 + i * .024, .066, 0], [0, PI / 2, 0]);
      K.box(.33, .068, .042, M.wood, [-.18, .04, 0], [0, 0, .14], .018); K.box(.016, .085, .045, M.rubber, [-.345, .016, 0], [0, 0, .14], .006);
    }
    K.triggerGuard(.03, .045, M.blued);
  },
  minigun(K) {
    const cx = .2, y = .05;
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; K.cyl(.0105, .62, M.blued, [cx + .31, y + Math.cos(a) * .032, Math.sin(a) * .032], { seg: 12 }); K.cyl(.006, .01, M.blackhole, [cx + .621, y + Math.cos(a) * .032, Math.sin(a) * .032], { seg: 8 }); }
    for (const x of [.36, .6, .78]) K.cyl(.05, .022, M.gunmetal, [cx + x * .8, y, 0], { seg: 24 });
    K.cyl(.012, .64, M.steel, [cx + .31, y, 0]);
    K.cyl(.065, .2, M.anod, [cx - .06, y, 0], { seg: 28 }); K.box(.12, .08, .1, M.gunmetal, [cx - .03, y - .07, 0], 0, .015);
    K.cyl(.03, .1, M.anod, [cx - .1, y + .075, 0], { seg: 16 });     // motor
    K.box(.05, .04, .2, M.anod, [-.08, y, 0], 0, .01); K.cyl(.016, .12, M.rubber, [-.1, y, .08], { axis: 'y' }); K.cyl(.016, .12, M.rubber, [-.1, y, -.08], { axis: 'y' });
    K.tube([[cx - .06, y - .07, .05], [cx - .1, y - .14, .12], [cx - .2, y - .2, .12]], .025, M.odcloth, 20, 8);   // feed chute
    K.box(.2, .18, .14, M.olive, [cx - .25, y - .26, .12], 0, .012); K.box(.08, .015, .03, M.worn, [cx - .25, y - .165, .12], 0, .004);
  },
  // ---------------- energy / sci-fi
  laser(K, col = 0xff2a2a, small = false) {
    const w = plastic(0xe9eaec, .35), d = plastic(0x2a2d33, .5), gl = glow(col, 3);
    if (small) {
      K.box(.17, .05, .032, w, [.05, .065, 0], 0, .014); K.box(.04, .11, .032, d, [-.01, .0, 0], [0, 0, .28], .012); K.triggerGuard(.035, .04, d);
      K.cyl(.014, .05, M.chrome, [.155, .065, 0], { seg: 18 }); K.torus(.015, .0025, gl, [.14, .065, 0], [0, PI / 2, 0]); K.torus(.015, .0025, gl, [.165, .065, 0], [0, PI / 2, 0]);
      K.cyl(.009, .003, gl, [.182, .065, 0], { seg: 14 }); K.box(.08, .006, .034, gl, [.05, .07, 0], 0, .002); return;
    }
    K.box(.36, .075, .05, w, [.08, .075, 0], 0, .02); K.box(.2, .03, .054, d, [.08, .042, 0], 0, .01);
    K.cyl(.022, .16, d, [.33, .08, 0], { seg: 22 }); for (let i = 0; i < 4; i++) K.torus(.024, .003, gl, [.27 + i * .035, .08, 0], [0, PI / 2, 0]);
    K.cyl(.028, .04, M.chrome, [.43, .08, 0], { r2: .02, seg: 22 }); K.cyl(.012, .004, gl, [.452, .08, 0], { seg: 16 });
    K.cyl(.016, .1, M.glass, [.08, .075, .032], { seg: 16 }); K.cyl(.011, .095, gl, [.08, .075, .032], { seg: 12 });   // power cell
    K.box(.2, .006, .052, gl, [.1, .1, 0], 0, .002);
    K.grip(0, .04, d, .1); K.triggerGuard(.035, .04, d);
    K.box(.17, .06, .03, w, [-.17, .07, 0], 0, .02); K.box(.012, .07, .04, d, [-.255, .065, 0], 0, .005);
    K.scope(.08, .145, .16, .014);
  },
  railgun(K) {
    const d = paint(0x2c3138, .4, .7), gl = glow(0x6ab8ff, 3);
    K.box(.3, .085, .06, d, [.05, .075, 0], 0, .015);
    for (const y of [.045, .11]) K.box(.55, .018, .03, M.worn, [.44, y, 0], 0, .004);
    K.box(.55, .02, .012, gl, [.44, .077, 0], 0, .004);
    for (let i = 0; i < 4; i++) K.box(.02, .09, .04, d, [.25 + i * .13, .077, 0], 0, .005);
    K.cyl(.02, .12, M.copper, [-.02, .075, .04], { seg: 16 }); K.grip(0, .035, M.polymer); K.triggerGuard(.035, .035, d);
    K.box(.16, .06, .035, d, [-.18, .06, 0], 0, .015); K.scope(.05, .15, .22, .016);
  },
  water(K) {
    const g = plastic(0x2fb34a, .35), o = plastic(0xff8a12, .35);
    K.box(.32, .06, .05, g, [.08, .07, 0], 0, .02); K.cyl(.012, .1, o, [.27, .07, 0]); K.cyl(.006, .02, o, [.33, .07, 0], { r2: .004 });
    K.lathe([[0, 0], [.04, 0], [.05, .02], [.05, .16], [.04, .18], [0, .18]], M.glass, [.1, .12, 0], { axis: 'x', rot: [0, 0, PI / 2] });
    K.lathe([[0, 0], [.044, .02], [.044, .14], [0, .14]], liquid(0x3aa0ff), [.11, .12, 0], { rot: [0, 0, PI / 2] });
    K.cyl(.026, .1, o, [.2, .03, 0]); K.box(.04, .11, .035, o, [-.005, 0, 0], [0, 0, .25], .012); K.triggerGuard(.035, .04, o);
    K.box(.12, .06, .04, g, [-.13, .06, 0], 0, .018);
  },
  tesla(K) {
    const w = M.darkwood;
    K.box(.22, .07, .05, M.brass, [.02, .07, 0], 0, .012); K.cyl(.014, .3, M.copper, [.27, .075, 0]);
    for (let i = 0; i < 7; i++) K.torus(.028 - i * .002, .005, M.copper, [.17 + i * .03, .075, 0], [0, PI / 2, 0]);
    K.sphere(.03, M.glass, [.45, .075, 0]); K.sphere(.016, glow(0x9ad8ff, 4), [.45, .075, 0]);
    K.cyl(.02, .06, M.glass, [.02, .12, 0], { axis: 'y' }); K.cyl(.009, .05, glow(0x9ad8ff, 3), [.02, .12, 0], { axis: 'y' });
    K.box(.04, .11, .034, w, [-.02, 0, 0], [0, 0, .28], .012); K.triggerGuard(.03, .04, M.brass);
    K.box(.14, .055, .04, w, [-.15, .06, 0], 0, .015);
  },
  plasma(K) {
    const d = paint(0x3a4048, .45, .6), gl = glow(0x40a0ff, 3);
    K.box(.3, .1, .08, d, [.08, .08, 0], 0, .025); K.cyl(.05, .26, d, [.32, .085, 0], { seg: 24 });
    for (let i = 0; i < 5; i++) K.box(.016, .012, .11, gl, [.24 + i * .035, .135, 0], 0, .003);
    K.cyl(.04, .01, gl, [.455, .085, 0], { seg: 22 }); K.torus(.048, .006, M.chrome, [.45, .085, 0], [0, PI / 2, 0]);
    K.box(.12, .03, .03, M.worn, [.1, .155, 0], 0, .01);
    K.grip(0, .03, M.polymer, .1); K.triggerGuard(.035, .03, d); K.box(.12, .07, .05, d, [-.14, .07, 0], 0, .02);
  },
  // ---------------- launchers
  rpg(K) {
    K.cyl(.03, 1, M.olive, [.1, .08, 0], { seg: 22 }); K.cyl(.036, .26, M.wood, [.05, .08, 0], { seg: 22 });
    K.cyl(.033, .1, M.olive, [-.42, .08, 0], { r2: .03, seg: 22 }); K.cyl(.024, .01, M.blackhole, [-.468, .08, 0], { seg: 16 });
    K.lathe([[.02, 0], [.045, .06], [.045, .14], [.012, .26], [0, .27]], M.olive, [.6, .08, 0], { axis: 'x' });   // warhead
    K.cyl(.012, .06, M.olive, [.58, .08, 0]);
    K.grip(0, .05, M.wood, .1, .2); K.grip(.24, .05, M.wood, .08, .2); K.triggerGuard(.03, .05, M.blued);
    K.box(.08, .05, .03, M.anod, [.12, .125, .03], 0, .01); K.cyl(.012, .03, M.lens, [.08, .13, .03], { seg: 14 });
  },
  bazooka(K) {
    K.cyl(.045, 1.35, M.olive, [.2, .1, 0], { seg: 24 }); K.cyl(.045, .12, M.olive, [-.5, .1, 0], { r2: .045, seg: 24 }); K.lathe([[.045, 0], [.065, -.1]], M.olive, [-.48, .1, 0], { axis: 'x' });
    K.cyl(.038, .01, M.blackhole, [.876, .1, 0], { seg: 18 }); K.torus(.047, .006, M.worn, [.87, .1, 0], [0, PI / 2, 0]);
    K.box(.2, .03, .07, M.wood, [-.25, .055, 0], 0, .01); K.grip(0, .06, M.wood, .1, .2); K.grip(.22, .06, M.wood, .09, .1);
    K.box(.01, .05, .03, M.worn, [.55, .16, 0], 0, .003); K.box(.01, .04, .02, M.worn, [-.05, .16, 0], 0, .003); K.triggerGuard(.03, .06, M.worn);
  },
  missile(K) {
    K.cyl(.065, 1.1, M.fde, [.15, .1, 0], { seg: 28 }); K.cyl(.072, .06, M.rubber, [.7, .1, 0], { seg: 28 }); K.cyl(.072, .06, M.rubber, [-.4, .1, 0], { seg: 28 });
    K.box(.22, .12, .1, M.fde, [.05, .11, -.11], 0, .02); K.cyl(.03, .02, M.lens, [.16, .13, -.11], { seg: 18 }); K.cyl(.018, .02, M.lens, [.16, .08, -.11], { seg: 14 });
    K.box(.04, .07, .12, M.rubber, [-.06, .12, -.11], 0, .015); K.grip(0, .04, M.polymer); K.grip(.24, .04, M.polymer, .08, .1);
  },
  quad(K) {
    for (const [y, z] of [[.06, -.04], [.06, .04], [.14, -.04], [.14, .04]]) { K.cyl(.035, .8, M.olive, [.2, y, z], { seg: 20 }); K.cyl(.029, .006, M.blackhole, [.6, y, z], { seg: 16 }); K.lathe([[0, 0], [.024, .02], [.026, .04]], M.redpaint, [.59, y, z], { axis: 'x', rot: [0, 0, PI / 2] }); }
    for (const x of [-.1, .2, .5]) K.box(.03, .17, .17, M.gunmetal, [x, .1, 0], 0, .01);
    K.grip(0, .02, M.polymer); K.grip(.3, .02, M.polymer, .08, .1); K.box(.07, .05, .04, M.anod, [.1, .21, .07], 0, .01); K.triggerGuard(.03, .02, M.anod);
  },
  gl(K) {
    K.cyl(.06, .13, M.anod, [.1, .07, 0], { seg: 6 }); K.cyl(.058, .125, M.olive, [.1, .07, 0], { seg: 24 });
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; K.cyl(.017, .132, M.blackhole, [.1, .07 + Math.cos(a) * .036, Math.sin(a) * .036], { seg: 12 }); }
    K.cyl(.024, .26, M.anod, [.29, .09, 0], { seg: 20 }); K.cyl(.02, .01, M.blackhole, [.421, .09, 0], { seg: 16 });
    K.box(.32, .02, .02, M.anod, [.18, .145, 0], 0, .004); K.box(.05, .1, .04, M.polymer, [.33, .02, 0], 0, .01);
    K.rail(.0, .2, .16); K.redDot(.07, .164);
    K.box(.08, .05, .04, M.anod, [.0, .07, 0], 0, .01); K.grip(0, .04); K.triggerGuard(.03, .04, M.anod);
    K.cyl(.015, .16, M.anod, [-.12, .08, 0]); K.box(.14, .065, .04, M.polymer, [-.21, .065, 0], 0, .016); K.box(.012, .075, .044, M.rubber, [-.285, .065, 0], 0, .005);
  },
  firework(K) {
    K.cyl(.045, .8, paint(0xb8201c, .7, 0), [.18, .09, 0], { seg: 24 }); K.cyl(.0455, .06, plastic(0xf0d060, .4), [.4, .09, 0], { seg: 24 }); K.cyl(.0455, .06, plastic(0xf0d060, .4), [-.1, .09, 0], { seg: 24 });
    K.cyl(.04, .01, M.blackhole, [.581, .09, 0], { seg: 18 }); K.lathe([[0, 0], [.035, .015], [.03, .06], [0, .1]], plastic(0x2a7ad8, .4), [.57, .09, 0], { axis: 'x' });
    K.grip(0, .045, M.wood); K.grip(.25, .045, M.wood, .08, .1); K.triggerGuard(.03, .045, M.worn);
  },
  snowcannon(K) {
    const b = plastic(0x3a7ad0, .4), w = plastic(0xe8eef4, .35);
    K.cyl(.05, .6, b, [.2, .09, 0], { seg: 24 }); K.cyl(.054, .05, w, [.48, .09, 0], { seg: 24 }); K.cyl(.044, .01, M.blackhole, [.506, .09, 0], { seg: 18 });
    K.lathe([[.02, 0], [.05, .06], [.06, .14], [0, .14]], M.glass, [.1, .13, 0]); K.sphere(.045, M.snow, [.1, .23, 0]); K.sphere(.035, M.snow, [.11, .19, .02]);
    K.grip(0, .05, w); K.triggerGuard(.03, .05, w); K.box(.14, .06, .05, b, [-.14, .07, 0], 0, .02);
  },
  nuke(K) {
    K.cyl(.05, .9, M.olive, [.05, .1, 0], { seg: 24 }); K.box(.5, .04, .06, M.gunmetal, [0, .05, 0], 0, .01);
    K.lathe([[0, 0], [.05, .02], [.07, .08], [.07, .14], [.05, .2], [.02, .22], [0, .22]], M.yellow, [.5, .1, 0], { axis: 'x' });
    K.box(.06, .006, .12, M.blackhole, [.54, .1, 0]); K.box(.06, .12, .006, M.blackhole, [.54, .1, 0]);
    K.grip(0, .03, M.polymer); K.grip(.25, .03, M.polymer, .08, .1); K.triggerGuard(.03, .03, M.gunmetal); K.box(.07, .05, .04, M.anod, [.1, .17, .05], 0, .01);
  },
  // ---------------- bows
  bow(K, explosive) {
    K.box(.04, .26, .03, M.darkwood, [0, .01, 0], 0, .012); K.box(.034, .1, .036, M.leather, [0, 0, 0], 0, .012);
    const top = [[0, .12, 0], [-.02, .3, 0], [-.06, .48, 0], [-.03, .6, 0]], bot = top.map(([x, y, z]) => [x, -y + .02, z]);
    K.tube(top, .009, M.darkwood, 24, 8); K.tube(bot, .009, M.darkwood, 24, 8);
    K.tube([[-.03, .6, 0], [-.09, .02, 0], [-.03, -.58, 0]], .0012, M.offwhite, 4, 4);
    K.cyl(.0035, .72, M.wood, [.24, .02, .012], { seg: 8 });                      // arrow
    K.lathe([[0, 0], [.007, .006], [0, .05]], explosive ? M.redpaint : M.steel, [.6, .02, .012], { axis: 'x' });
    if (explosive) K.cyl(.011, .05, M.redpaint, [.56, .02, .012], { seg: 14 });
    for (let i = 0; i < 3; i++) K.box(.06, .014, .001, plastic(i ? 0xf0f0f0 : 0xd83a2a, .8), [-.08, .02 + Math.cos(i * 2.1) * .008, .012 + Math.sin(i * 2.1) * .008], [i * 2.1, 0, 0], .0005);
  },
  crossbow(K) {
    K.box(.5, .045, .04, M.polymer, [.12, .06, 0], 0, .012); K.box(.18, .06, .04, M.polymer, [-.17, .05, 0], [0, 0, .08], .016);
    K.grip(0, .04); K.triggerGuard(.035, .04, M.anod); K.rail(.02, .28, .085, .02); K.scope(.12, .12, .16, .013);
    const L = [[.36, .07, 0], [.39, .07, .12], [.37, .07, .26]]; K.tube(L, .008, M.polySmooth, 16, 8); K.tube(L.map(([x, y, z]) => [x, y, -z]), .008, M.polySmooth, 16, 8);
    K.tube([[.37, .07, .26], [.1, .08, 0], [.37, .07, -.26]], .0012, M.offwhite, 4, 4);
    K.cyl(.0035, .38, M.anod, [.25, .087, 0], { seg: 8 }); K.lathe([[0, 0], [.007, .008], [0, .03]], M.steel, [.44, .087, 0], { axis: 'x' });
    K.box(.04, .04, .04, M.anod, [.38, .06, 0], 0, .008);
  },
  // ---------------- flame / air
  flamer(K) {
    K.box(.24, .06, .05, M.gunmetal, [.06, .07, 0], 0, .012); K.cyl(.014, .38, M.worn, [.36, .075, 0]);
    K.cyl(.026, .22, M.gunmetal, [.34, .075, 0], { seg: 18, open: true }); for (let i = 0; i < 8; i++) K.torus(.026, .002, M.blackhole, [.25 + i * .025, .075, 0], [0, PI / 2, 0], PI * 2, 12);
    K.cyl(.02, .04, M.brass, [.56, .075, 0], { r2: .014 }); K.sphere(.005, glow(0x3a8aff, 4), [.565, .055, 0]);
    K.cyl(.045, .32, M.redpaint, [.1, -.01, .0], { seg: 22 }); K.sphere(.045, M.redpaint, [.26, -.01, 0], [1, 1, 1]); K.sphere(.045, M.redpaint, [-.06, -.01, 0]);
    K.cyl(.016, .012, M.chrome, [.1, .035, .04], { axis: 'z' }); K.cyl(.013, .004, M.white, [.1, .035, .047], { axis: 'z' });
    K.grip(0, .04, M.polymer); K.grip(.2, .1, M.polymer, .08, -.1); K.triggerGuard(.035, .04, M.gunmetal);
  },
  leafblower(K) {
    const o = plastic(0xe86a10, .45), g = plastic(0x3a3c3e, .6);
    K.box(.2, .16, .14, o, [-.05, .02, 0], 0, .04); K.box(.1, .07, .12, M.glass, [-.06, -.08, 0], 0, .02);
    K.cyl(.04, .55, g, [.3, .03, 0], { r2: .032, seg: 22 }); K.cyl(.028, .01, M.blackhole, [.58, .03, 0], { seg: 18 });
    K.torus(.05, .012, g, [-.02, .1, 0], [0, 0, 0], PI, 20); K.box(.05, .03, .12, o, [-.14, .1, 0], 0, .01);
  },
  // ---------------- melee
  hockey(K) {
    K.box(1.25, .03, .02, plastic(0x1a1a1c, .4), [.45, 0, 0], 0, .006); K.box(.12, .033, .023, M.rubber, [-.1, 0, 0], 0, .007);
    K.box(.3, .075, .014, plastic(0x1a1a1c, .4), [1.18, -.045, 0], [0, 0, -.32], .006);
    K.box(.2, .078, .017, std('hockeytape', { color: 0xf0f0ea, roughness: .8, bumpMap: tex().weave, bumpScale: .5 }), [1.2, -.052, 0], [0, 0, -.32], .006);
  },
  cane(K) {
    const pts = [[-.15, 0, 0], [.4, 0, 0], [.75, 0, 0], [.85, .04, 0], [.9, .12, 0], [.85, .2, 0], [.77, .2, 0], [.73, .15, 0]];
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal'), 64, .032, 16, false);
    K.add(geo, M.candy);
    K.sphere(.032, M.candy, [-.15, 0, 0]); K.sphere(.032, M.candy, [.73, .15, 0]);
  },
  longsword(K) {
    K.ext([[0, .021], [.78, .016], [.84, 0], [.78, -.016], [0, -.021]], .004, M.steel, [.13, 0, 0], [0, 0, 0], .0025);
    K.box(.6, .006, .0095, M.worn, [.42, 0, 0], 0, .002);                          // fuller
    K.box(.022, .2, .022, M.worn, [.11, 0, 0], 0, .007); K.sphere(.012, M.worn, [.11, .1, 0]); K.sphere(.012, M.worn, [.11, -.1, 0]);
    K.cyl(.015, .17, M.leather, [.02, 0, 0], { seg: 14 }); for (let i = 0; i < 7; i++) K.torus(.0155, .002, M.leather, [-.05 + i * .022, 0, 0], [0, PI / 2, 0], PI * 2, 12);
    K.sphere(.022, M.worn, [-.08, 0, 0], [.8, 1, 1]);
  },
  lsword(K) {
    K.cyl(.02, .26, M.chrome, [.02, 0, 0], { seg: 22 }); for (let i = 0; i < 6; i++) K.torus(.0205, .0035, M.rubber, [-.06 + i * .024, 0, 0], [0, PI / 2, 0], PI * 2, 14);
    K.cyl(.024, .05, M.anod, [.15, 0, 0], { r2: .028, seg: 22 }); K.box(.02, .012, .01, glow(0xff3030, 2), [.08, .022, 0], 0, .003);
    K.cyl(.023, .03, M.anod, [-.12, 0, 0], { seg: 18 }); K.box(.06, .008, .012, M.worn, [.05, -.022, 0], 0, .003);
    K.cyl(.011, 1.0, std('saber_core', { color: 0xffffff, emissive: 0xeaf6ff, emissiveIntensity: 2.2 }), [.68, 0, 0], { seg: 14 });
    const halo = std('saber_glow', { color: 0x6ab8ff, emissive: 0x3a8aff, emissiveIntensity: 3, transparent: true, opacity: .45, depthWrite: false }); glowMats.add(halo); keepMats.add(halo);
    K.cyl(.02, 1.02, halo, [.68, 0, 0], { seg: 16 }); K.sphere(.02, halo, [1.19, 0, 0], null, 12);
  },
  spear(K) {
    K.cyl(.016, 1.75, M.wood, [.3, 0, 0], { seg: 14 }); K.cyl(.019, .04, M.worn, [-.56, 0, 0], { seg: 14 });
    K.ext([[0, .012], [.08, .03], [.22, 0], [.08, -.03], [0, -.012]], .006, M.steel, [1.16, 0, 0], [0, 0, 0], .003);
    K.cyl(.017, .07, M.worn, [1.15, 0, 0], { r2: .012, seg: 14 }); for (let i = 0; i < 6; i++) K.torus(.0172, .0025, M.leather, [1.06 + i * .008, 0, 0], [0, PI / 2, 0], PI * 2, 12);
  },
  pan(K) {
    const iron = std('castiron', { color: 0x1e1e20, metalness: .75, roughness: .62, roughnessMap: tex().grunge });
    K.lathe([[0, 0], [.1, 0], [.12, .004], [.135, .045], [.14, .048], [.128, .046], [.115, .008], [0, .008]], iron, [.36, -.01, 0], { seg: 36 });
    K.box(.24, .022, .03, iron, [.16, 0, 0], 0, .008); K.box(.13, .026, .034, std('panwood', { color: 0x3a2618, map: tex().wood, roughness: .6 }), [.07, 0, 0], 0, .01);
  },
  chainsaw(K) {
    const o = plastic(0xe8701a, .45), g = plastic(0x3a3c3e, .6);
    K.box(.28, .2, .14, o, [.02, .06, 0], 0, .04); K.box(.14, .12, .145, g, [.1, .02, 0], 0, .03); K.cyl(.03, .02, g, [-.03, .1, .075], { axis: 'z' });
    K.box(.5, .065, .008, M.steel, [.42, .04, 0], 0, .03); K.box(.52, .075, .005, M.blued, [.42, .04, 0], 0, .035);
    for (let i = 0; i < 24; i++) K.box(.008, .008, .012, M.worn, [.18 + i * .021, .081, 0], 0, .002);
    K.torus(.07, .012, g, [.05, .17, 0], [PI / 2, 0, 0], PI, 16); K.box(.12, .03, .04, g, [-.15, .05, 0], 0, .012);
  },
  knife(K) {
    K.ext([[0, .014], [.13, .012], [.17, -.004], [.14, -.014], [0, -.014]], .004, M.blued, [.05, .005, 0], [0, 0, 0], .0015);
    K.box(.012, .05, .02, M.worn, [.045, 0, 0], 0, .004);
    K.cyl(.014, .11, M.leather, [-.01, 0, 0], { seg: 12 }); for (let i = 0; i < 6; i++) K.torus(.0145, .0018, M.leather, [-.06 + i * .02, 0, 0], [0, PI / 2, 0], PI * 2, 10);
    K.sphere(.016, M.worn, [-.07, 0, 0], [.6, 1, 1]);
  },
  gloves(K) {
    const red = std('glove', { color: 0xb01418, metalness: 0, roughness: .32, clearcoat: .6, clearcoatRoughness: .3 }, true);
    K.sphere(.1, red, [.08, 0, 0], [1.15, .95, .9], 24); K.sphere(.04, red, [.06, -.045, .07], [1.3, .9, .8]);
    K.cyl(.075, .09, M.white, [-.04, 0, 0], { seg: 24 }); K.box(.06, .01, .02, M.white, [-.02, .075, 0], 0, .004);
  },
  // ---------------- throwables
  frag(K, band = null) {
    K.lathe([[0, -.045], [.022, -.042], [.032, -.025], [.034, 0], [.03, .025], [.018, .04], [.012, .045], [0, .045]], M.olive, [0, 0, 0], { seg: 24 });
    if (band != null) K.torus(.0342, .0035, paint(band, .5, .1), [0, 0, 0], [PI / 2, 0, 0], PI * 2, 28);
    K.cyl(.012, .02, M.worn, [0, .052, 0], { axis: 'y', seg: 14 });
    K.box(.01, .085, .004, M.worn, [-.03, .012, 0], [0, 0, -.25], .002); K.torus(.012, .0016, M.steel, [.016, .058, 0], [0, PI / 2, 0], PI * 2, 14);
  },
  canister(K, col = 0x8a9096, glowing = false) {
    K.cyl(.03, .12, M.olive, [0, 0, 0], { axis: 'y', seg: 22 }); K.cyl(.0305, .03, glowing ? glow(col, 1.5) : paint(col, .5, .1), [0, .02, 0], { axis: 'y', seg: 22 });
    K.cyl(.012, .02, M.worn, [0, .07, 0], { axis: 'y', seg: 14 }); K.box(.012, .08, .004, M.worn, [-.032, .03, 0], [0, 0, .1], .002);
    K.torus(.012, .0016, M.steel, [.016, .078, 0], [0, PI / 2, 0], PI * 2, 14);
  },
  flashbang(K) {
    K.cyl(.026, .12, M.worn, [0, 0, 0], { axis: 'y', seg: 22 });
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2 + r * .5; K.cyl(.005, .004, M.blackhole, [Math.cos(a) * .026, -.03 + r * .03, Math.sin(a) * .026], { rot: [0, -a, PI / 2], seg: 10 }); }
    K.cyl(.012, .02, M.olive, [0, .07, 0], { axis: 'y', seg: 14 }); K.box(.012, .08, .004, M.worn, [-.028, .03, 0], [0, 0, .1], .002); K.torus(.012, .0016, M.steel, [.016, .078, 0], [0, PI / 2, 0], PI * 2, 14);
  },
  molotov(K) {
    const gl = std('bottleglass', { color: 0x5a7a3a, metalness: 0, roughness: .08, transparent: true, opacity: .5, depthWrite: false }); keepMats.add(gl);
    K.lathe([[0, 0], [.035, 0], [.037, .01], [.037, .13], [.02, .17], [.013, .19], [.013, .23], [0, .23]], gl, [0, -.05, 0]);
    K.lathe([[0, .003], [.033, .003], [.033, .1], [0, .1]], liquid(0xc88a2a), [0, -.05, 0]);
    K.tube([[0, .17, 0], [.01, .22, 0], [-.01, .25, .01], [.02, .28, 0]], .012, M.offwhite, 16, 8);
  },
  bomb(K) {
    K.sphere(.075, std('iron', { color: 0x1a1a1c, metalness: .7, roughness: .45, roughnessMap: tex().grunge }), [0, 0, 0], null, 28);
    K.cyl(.025, .03, M.worn, [0, .078, 0], { axis: 'y', seg: 16 });
    K.tube([[0, .09, 0], [.01, .12, 0], [.03, .13, .01], [.04, .15, 0]], .0035, M.offwhite, 12, 6); K.sphere(.008, glow(0xff8a20, 4), [.04, .152, 0], null, 10);
  },
  beehive(K) {
    const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14, y = -.08 + t * .2; pts.push([Math.sin(t * PI) * .085 * (1 + (i % 2) * .06) + .004, y]); }
    K.lathe(pts, std('nest', { color: 0xb09060, roughness: .95, bumpMap: tex().weave, bumpScale: .8 }), [0, 0, 0], { seg: 24 });
    K.cyl(.015, .003, M.blackhole, [.06, -.02, .055], { rot: [PI / 2, 0, -.7], seg: 12 }); K.cyl(.008, .06, M.darkwood, [0, .14, 0], { axis: 'y', seg: 8 });
  },
  dynamite(K) {
    K.cyl(.017, .2, paint(0xb01e14, .75, 0), [0, 0, 0], { axis: 'y', seg: 18 }); K.cyl(.0172, .015, M.offwhite, [0, .09, 0], { axis: 'y' }); K.cyl(.0172, .015, M.offwhite, [0, -.09, 0], { axis: 'y' });
    K.tube([[0, .1, 0], [.01, .13, 0], [-.005, .16, .01]], .002, M.offwhite, 10, 6);
  },
  tnt(K) {
    const red = paint(0xb01e14, .75, 0), tape = std('tape', { color: 0x151515, roughness: .5 });
    for (const [x, z] of [[-.018, -.012], [.018, -.012], [0, .018]]) { K.cyl(.017, .22, red, [x, 0, z], { axis: 'y', seg: 16 }); K.cyl(.0172, .012, M.offwhite, [x, .104, z], { axis: 'y', seg: 16 }); }
    K.cyl(.04, .03, tape, [0, .04, 0], { axis: 'y', seg: 18 }); K.cyl(.04, .03, tape, [0, -.06, 0], { axis: 'y', seg: 18 });
    K.box(.04, .03, .015, plastic(0x222222, .5), [0, .04, .045], 0, .004); K.box(.024, .01, .003, glow(0xff2020, 2.5), [0, .045, .053], 0, .001);
    K.tube([[0, .04, .045], [.03, .08, .03], [.018, .11, -.012]], .0015, plastic(0xd02020, .5), 10, 5); K.tube([[0, .035, .045], [-.03, .08, .03], [-.018, .11, -.012]], .0015, plastic(0x2040d0, .5), 10, 5);
  },
  tknife(K) {
    K.ext([[0, .009], [.1, .01], [.14, 0], [.1, -.01], [0, -.009]], .003, M.blued, [.03, 0, 0], [0, 0, 0], .001);
    K.cyl(.009, .09, M.odcloth, [-.01, 0, 0], { seg: 10 }); K.torus(.012, .003, M.blued, [-.065, 0, 0], [0, PI / 2, 0], PI * 2, 12);
  },
  shuriken(K) {
    const s = new THREE.Shape(); const n = 4, R = .055, r = .016;
    for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * PI * 2, rr = i % 2 ? r : R; i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    const h = new THREE.Path(); h.absarc(0, 0, .008, 0, PI * 2, true); s.holes.push(h);
    K.shape(s, .003, M.steel, [.03, 0, 0], [PI / 2, 0, 0], .0012);
  },
  snowball(K) { K.add(new THREE.IcosahedronGeometry(.045, 3), M.snow, [.02, 0, 0]); },
  firecracker(K) {
    const red = paint(0xc8201c, .6, 0);
    K.tube([[0, .1, 0], [.004, 0, 0], [0, -.12, 0]], .0015, M.offwhite, 10, 5);
    for (let i = 0; i < 7; i++) { const y = .08 - i * .03; K.cyl(.006, .04, red, [(i % 2 ? .012 : -.012), y, 0], { rot: [0, 0, i % 2 ? -1.1 : 1.1], seg: 10 }); }
  },
  // ---------------- deployables (compact, held in front)
  place_mine(K) { K.lathe([[0, 0], [.13, 0], [.15, .02], [.15, .05], [.12, .07], [0, .07]], M.olive, [.1, -.03, 0], { seg: 32 }); K.cyl(.05, .015, M.gunmetal, [.1, .045, 0], { axis: 'y', seg: 22 }); K.torus(.03, .005, M.worn, [.1, .03, .15], [0, 0, 0], PI, 12); },
  place_c4(K) {
    K.box(.2, .05, .1, std('c4', { color: 0xd8d2b8, roughness: .85, bumpMap: tex().weave, bumpScale: .3 }), [.08, 0, 0], 0, .008); K.box(.2, .02, .102, M.odcloth, [.08, 0, 0], 0, .004);
    K.box(.07, .025, .05, plastic(0x222222, .5), [.08, .035, 0], 0, .006); K.box(.02, .006, .004, glow(0xff2020, 3), [.08, .045, .026], 0, .001);
    K.tube([[.05, .035, 0], [.0, .06, .03], [-.01, .02, .05]], .0025, plastic(0xd02020, .5), 10, 5); K.tube([[.11, .035, 0], [.15, .07, .03], [.17, .03, .05]], .0025, plastic(0x2040d0, .5), 10, 5);
  },
  place_turret(K) {
    K.box(.14, .1, .12, M.gunmetal, [.06, .06, 0], 0, .02); K.cyl(.012, .18, M.blued, [.2, .07, 0]); K.cyl(.02, .04, M.anod, [.14, .07, 0]);
    K.cyl(.018, .01, M.lens, [.08, .12, .061], { axis: 'z' }); K.sphere(.008, glow(0xff3030, 3), [.08, .12, .066]);
    for (const a of [0, 2.1, 4.2]) K.box(.012, .2, .012, M.anod, [.06 + Math.cos(a) * .03, -.08, Math.sin(a) * .03], [Math.sin(a) * .2, 0, -Math.cos(a) * .2], .003);
  },
  place_wall(K) {
    K.box(.35, .5, .025, M.worn, [.12, .05, 0], 0, .01); K.box(.35, .06, .027, M.hazard, [.12, -.17, 0], 0, .004); K.box(.35, .06, .027, M.hazard, [.12, .27, 0], 0, .004);
    K.box(.12, .03, .03, M.rubber, [.0, .05, -.03], 0, .01); K.box(.06, .04, .028, M.lens, [.12, .17, 0], 0, .004);
  },
  place_spikes(K) {
    K.box(.4, .025, .08, M.rubber, [.15, 0, 0], 0, .008);
    for (let i = 0; i < 8; i++) for (const z of [-.02, .02]) K.lathe([[.006, 0], [0, .035]], M.steel, [-.02 + i * .048, .012, z], { seg: 8 });
  },
  place_jumppad(K) {
    K.lathe([[0, 0], [.15, 0], [.16, .015], [.15, .03], [0, .03]], M.gunmetal, [.12, -.02, 0], { seg: 36 });
    K.torus(.12, .007, glow(0x3aff6a, 2.5), [.12, .012, 0], [PI / 2, 0, 0], PI * 2, 36); K.cyl(.08, .006, M.rubber, [.12, .01, 0], { axis: 'y', seg: 30 });
  },
  place_healpad(K) {
    K.lathe([[0, 0], [.15, 0], [.16, .015], [.15, .03], [0, .03]], M.white, [.12, -.02, 0], { seg: 36 });
    const g = glow(0x3ae06a, 2.5); K.box(.12, .01, .04, g, [.12, .013, 0], 0, .003); K.box(.04, .01, .12, g, [.12, .013, 0], 0, .003);
  },
  place_beartrap(K) {
    K.box(.05, .012, .26, M.worn, [.12, -.04, 0], 0, .004); K.box(.07, .01, .07, M.worn, [.12, -.034, 0], 0, .003);
    for (const s of [-1, 1]) {
      const x = .12 + s * .012;
      K.torus(.1, .006, M.worn, [x, -.035, 0], [0, PI / 2, 0], PI, 24);
      for (let i = 1; i < 10; i++) { const a = i / 10 * PI; K.lathe([[.006, 0], [0, .022]], M.steel, [x, -.035 + Math.sin(a) * .1, Math.cos(a) * .1], { rot: [0, 0, s > 0 ? PI / 2 : -PI / 2], seg: 6 }); }
      K.torus(.022, .005, M.steel, [.12, -.03, s * .12], [0, 0, 0], PI * 2, 14);
    }
  },
  place_tripwire(K) {
    for (const z of [-.05, .05]) { K.cyl(.018, .1, M.gunmetal, [.1, 0, z], { axis: 'y', seg: 16 }); K.cyl(.012, .006, glow(0xff2020, 3), [.1, .03, z + (z > 0 ? -.018 : .018)], { axis: 'z', seg: 14 }); }
    K.cyl(.03, .03, M.olive, [.0, -.03, 0], { axis: 'z', seg: 20 });
  },
  place_decoy(K) { K.lathe([[0, 0], [.07, 0], [.075, .03], [.05, .05], [0, .05]], M.anod, [.08, -.02, 0], { seg: 28 }); K.cyl(.035, .01, glow(0x4ab0ff, 2.5), [.08, .035, 0], { axis: 'y', seg: 24 }); K.cyl(.01, .06, M.worn, [.03, .03, .05], { axis: 'y' }); },
  place_rocketpod(K) {
    K.box(.24, .16, .16, M.olive, [.08, .06, 0], 0, .02);
    for (const y of [.02, .1]) for (const z of [-.045, 0, .045]) { K.cyl(.018, .006, M.blackhole, [.203, y, z], { seg: 14 }); K.lathe([[0, 0], [.014, .01]], M.redpaint, [.2, y, z], { axis: 'x', rot: [0, 0, PI / 2] }); }
    for (const a of [0, 2.1, 4.2]) K.box(.012, .2, .012, M.anod, [.06 + Math.cos(a) * .04, -.1, Math.sin(a) * .04], [Math.sin(a) * .2, 0, -Math.cos(a) * .2], .003);
  },
  // ---------------- healing / buffs / calls
  bandage(K) { K.cyl(.035, .07, M.gauze, [.05, 0, 0], { axis: 'z', seg: 26 }); K.cyl(.012, .072, M.offwhite, [.05, 0, 0], { axis: 'z', seg: 14 }); K.box(.12, .002, .066, M.gauze, [.11, -.035, 0], [0, 0, -.2], .001); },
  medkit(K) { K.box(.2, .14, .07, M.redpaint, [.08, 0, 0], 0, .015); K.box(.08, .025, .072, M.white, [.08, 0, 0], 0, .003); K.box(.025, .08, .072, M.white, [.08, 0, 0], 0, .003); K.torus(.03, .006, M.rubber, [.08, .07, 0], [0, 0, 0], PI, 12); },
  potion_s(K) { flask(K, [[0, -.05], [.035, -.05], [.045, -.03], [.045, .01], [.03, .03], [.012, .05], [.012, .07]], 0x3a8aff); },
  potion_b(K) { flask(K, [[0, -.06], [.04, -.06], [.06, -.02], [.06, .03], [.04, .06], [.016, .08], [.016, .1]], 0x2a6aff, true, 1.15); },
  potion_j(K) { flask(K, [[0, -.05], [.05, -.05], [.05, .02], [.03, .03], [.012, .05], [.012, .075]], 0x3ad86a); },
  apple(K, gold) { K.sphere(.045, gold ? M.gold : std('applered', { color: 0xa8141a, roughness: .35, clearcoat: .5 }, true), [.03, 0, 0], [1, .9, 1], 24); K.cyl(.003, .03, M.darkwood, [.03, .045, 0], { axis: 'y' }); },
  boots(K) {
    const up = std('shoeup', { color: 0x2a4a8a, roughness: .85, bumpMap: tex().weave, bumpScale: .7 });
    K.box(.3, .03, .11, M.white, [.08, -.04, 0], 0, .012); K.box(.27, .07, .1, up, [.075, .01, 0], 0, .03); K.box(.12, .1, .09, up, [-.0, .06, 0], 0, .03);
    K.box(.06, .04, .104, M.white, [.2, -.005, 0], 0, .015); for (let i = 0; i < 4; i++) K.box(.006, .004, .06, M.white, [.08 + i * .022, .048, 0], 0, .001);
    K.box(.03, .05, .02, M.redpaint, [-.06, .09, 0], 0, .006);
  },
  jetpack(K) {
    K.box(.04, .3, .22, M.anod, [-.04, .04, 0], 0, .015);
    for (const z of [-.06, .06]) { K.cyl(.05, .26, M.chrome, [.02, .05, z], { axis: 'y', seg: 22 }); K.sphere(.05, M.chrome, [.02, .18, z]); K.lathe([[.025, 0], [.04, -.06]], M.gunmetal, [.02, -.08, z]); K.cyl(.02, .02, glow(0xff8a2a, 1.8), [.02, -.14, z], { axis: 'y' }); }
    K.box(.02, .1, .02, M.rubber, [.02, .08, 0], 0, .006);
  },
  cloak(K) {
    const c = std('cloak', { color: 0x3a2a5a, roughness: .85, sheen: 1, sheenColor: 0x9a8ac8, sheenRoughness: .5 }, true);
    K.box(.22, .05, .16, c, [.07, 0, 0], [0, 0, .05], .02); K.box(.2, .05, .15, c, [.07, .04, 0], [0, 0, -.03], .02); K.box(.14, .03, .16, c, [.02, -.04, 0], [.1, 0, .1], .014);
  },
  can(K) {
    K.lathe([[0, 0], [.024, 0], [.033, .012], [.033, .1], [.027, .118], [0, .118]], std('canred', { color: 0xc0101a, metalness: .8, roughness: .3 }), [.02, -.05, 0]);
    K.cyl(.027, .004, M.chrome, [.02, .069, 0], { axis: 'y', seg: 22 }); K.box(.02, .002, .01, M.chrome, [.026, .072, 0], 0, .001);
    K.cyl(.0335, .04, M.chrome, [.02, -.02, 0], { axis: 'y', seg: 22, open: true });
  },
  bubble(K) { K.lathe([[0, 0], [.045, 0], [.05, .02], [.035, .03], [0, .03]], M.gunmetal, [.06, -.03, 0]); K.sphere(.045, M.glass, [.06, .04, 0]); K.sphere(.025, glow(0x5ab8ff, 2), [.06, .04, 0]); },
  grapple(K) {
    K.box(.2, .05, .04, M.anod, [.06, .07, 0], 0, .012); K.grip(0, .04); K.triggerGuard(.035, .04, M.anod);
    K.cyl(.012, .06, M.steel, [.19, .07, 0]); for (const a of [0, 2.1, 4.2]) K.tube([[.22, .07, 0], [.25, .07 + Math.cos(a) * .03, Math.sin(a) * .03], [.23, .07 + Math.cos(a) * .045, Math.sin(a) * .045]], .005, M.steel, 10, 6);
    K.cyl(.03, .04, M.odcloth, [.06, .03, 0], { axis: 'z', seg: 20 });
  },
  roadflare(K) { K.cyl(.017, .22, paint(0xd0201a, .7, 0), [.06, 0, 0], { seg: 18 }); K.cyl(.0185, .03, plastic(0x222222, .5), [.18, 0, 0], { seg: 18 }); K.cyl(.0175, .02, M.offwhite, [-.05, 0, 0], { seg: 18 }); },
  radio(K) {
    K.box(.08, .2, .05, M.olive, [.03, .05, 0], 0, .012); K.box(.06, .07, .052, M.rubber, [.03, .03, 0], 0, .006);
    K.cyl(.004, .22, M.rubber, [.0, .25, 0], { axis: 'y', seg: 8 }); K.cyl(.009, .015, M.gunmetal, [.05, .16, 0], { axis: 'y' }); K.cyl(.009, .015, M.gunmetal, [.02, .16, 0], { axis: 'y' });
    K.box(.04, .025, .002, std('lcd', { color: 0x3a6a3a, emissive: 0x2a5a2a, emissiveIntensity: .8 }), [.03, .1, .026], 0, .001);
  },
  beacon(K) {
    K.box(.09, .14, .06, M.yellow, [.04, .0, 0], 0, .015); K.box(.07, .1, .062, M.rubber, [.04, -.01, 0], 0, .008);
    K.sphere(.03, std('dome', { color: 0xff7a20, emissive: 0xff5a10, emissiveIntensity: 2, transparent: true, opacity: .85 }), [.04, .075, 0], [1, .8, 1]);
  },
  designator(K) {
    K.box(.18, .09, .09, M.fde, [.06, .06, 0], 0, .02); K.cyl(.035, .04, M.anod, [.17, .06, 0], { seg: 22 }); K.cyl(.03, .004, M.lens, [.19, .06, 0], { seg: 22 });
    K.cyl(.012, .03, M.anod, [.17, .06, .05], { seg: 14 }); K.sphere(.006, glow(0xff2020, 3), [.186, .06, .05]); K.grip(0, .02, M.polymer);
  },
};

// ------------------------------------------------------------------ item → model key
const IDKEY = {
  revolver: 'revolver', hand_cannon: 'revolver_big', flare_gun: 'flaregun', micro_smg: 'smg_micro', paintball_marker: 'paintball', nail_gun: 'nailgun',
  foam_dart_blaster: 'blaster', battle_rifle: 'rifle_battle', light_machine_gun: 'lmg', double_barrel: 'dbarrel', auto_shotgun: 'autoshotgun',
  laser_pistol: 'laser_pistol', railgun: 'railgun', water_blaster: 'water', tesla_gun: 'tesla', lightning_gun: 'tesla', plasma_cannon: 'plasma', thunder_launcher: 'plasma',
  crossbow: 'crossbow', explosive_bow: 'bow_x', rocket_launcher: 'rpg', cluster_rocket: 'rpg', missile_launcher: 'missile', quad_rockets: 'quad', bazooka: 'bazooka',
  grenade_launcher: 'gl', sticky_launcher: 'gl', pumpkin_launcher: 'gl', bouncy_bomb_gun: 'gl', firework_launcher: 'firework', snowball_cannon: 'snowcannon', mini_nuke_launcher: 'nuke',
  leaf_blower: 'leafblower', hockey_stick: 'hockey', katana: 'katana', sword: 'longsword',
  frag_grenade: 'frag', sticky_grenade: 'frag:8a3ab8', impact_grenade: 'frag:e8b410', cluster_grenade: 'stick_grenade', smoke_grenade: 'canister:a0a4a8', flashbang: 'flashbang',
  molotov: 'molotov', ice_grenade: 'frag:5ac8f0', gravity_grenade: 'canister:9a4aff:g', shockwave_grenade: 'frag:e8e8e8', poison_gas_grenade: 'canister:b8c83a', bomb: 'bomb',
  dynamite: 'dynamite', tnt_bundle: 'tnt', healing_grenade: 'canister:3ad86a', throwing_knives: 'tknife', shuriken: 'shuriken', snowball: 'snowball', paint_bomb: 'frag:ff3aa0',
  firecracker_string: 'firecracker', beehive: 'beehive',
  bandage: 'bandage', medkit: 'medkit', small_shield_potion: 'potion_s', big_shield_potion: 'potion_b', apple: 'apple', golden_apple: 'apple',
  speed_boots: 'boots', jetpack: 'jetpack', invisibility_cloak: 'cloak', rage_drink: 'can', super_jump_potion: 'potion_j', bubble_shield: 'bubble', grappling_hook: 'grapple',
  airstrike_flare: 'roadflare', artillery_radio: 'radio', meteor_shower: 'beacon', orbital_laser: 'designator',
};
export function gearKey(it) {
  if (!it) return 'none';
  let k = IDKEY[it.id];
  if (!k) {
    const m = it.model || it.type;
    if (it.type === 'place') k = 'place_' + (it.rockets ? 'rocketpod' : it.what);
    else if (m === 'laser') k = 'laser:' + hex(it.tracer || (it.fx === 'ice' ? 0x5ad8ff : 0xff2a2a));
    else if (m === 'throw') k = 'frag';
    else k = m;
  }
  if (k === 'laser' || k === 'laser_pistol') k += ':' + hex(it.tracer || (it.fx === 'ice' ? 0x5ad8ff : 0xff2a2a));
  return k + (it.gold || it.id === 'golden_apple' ? '|gold' : '');
}
// real-model placements: [name, scale, gun-frame rotation (Euler XYZ applied to the raw model), grip point in raw coords]
const UP_TO_FWD = [0, 0, -PI / 2];          // raw +y (blade/handle axis) → +x forward
const REAL = {
  pistol: ['w_pistol', 1.25, [0, 0, 0], [-.012, -.02, 0]],
  sniper: ['w_rifle', 1, [0, 0, 0], [-.31, -.035, 0]],
  stick_grenade: ['w_stick_grenade', 1, UP_TO_FWD, [0, -.08, 0]],
  bat: ['w_bat', 1, UP_TO_FWD, [0, -.17, 0]],
  axe: ['w_axe', 1.05, [PI / 2, 0, -PI / 2], [0, -.2, 0]],
  hammer: ['w_sledge', 1, UP_TO_FWD, [0, -.66, 0]],
  katana: ['w_katana', 1, [PI / 2, 0, -PI / 2], [0, -.2, 0]],
  knife: ['w_dagger', 1.1, UP_TO_FWD, [0, -.03, 0]],
  apple: ['w_apple', 1, [0, 0, 0], [0, .04, 0], [.03, 0, 0]],
  medkit: ['w_medkit', .45, [-PI / 2, 0, 0], [0, .05, -.17], [.02, .0, 0]],
};
function fromReal(base) {
  const d = REAL[base]; if (!d) return null;
  const raw = modelRaw(d[0]); if (!raw) return null;
  const inner = new THREE.Group(); inner.add(raw);
  raw.position.set(-d[3][0], -d[3][1], -d[3][2]);
  inner.rotation.set(...d[2]); inner.scale.setScalar(d[1]);
  if (d[4]) inner.position.set(...d[4]);
  const g = new THREE.Group(); g.add(inner); return g;
}
function buildProc(base, arg) {
  const K = new Kit();
  switch (base) {
    case 'revolver_big': B.revolver(K, true); K.g.scale.setScalar(1.15); break;
    case 'smg_micro': B.smg(K); K.g.scale.setScalar(.82); break;
    case 'rifle_battle': B.rifle(K, 'battle'); break;
    case 'dbarrel': B.shotgun(K, 'dbarrel'); break;
    case 'autoshotgun': B.shotgun(K, 'auto'); break;
    case 'laser': B.laser(K, arg ? parseInt(arg, 16) : 0xff2a2a); break;
    case 'laser_pistol': B.laser(K, arg ? parseInt(arg, 16) : 0x2affff, true); break;
    case 'bow_x': B.bow(K, true); break;
    case 'sniper': B.rifle(K, 'battle'); break;
    case 'katana': B.longsword(K); break;
    case 'stick_grenade': B.frag(K); break;
    case 'bat': K.cyl(.022, .86, M.wood, [.3, 0, 0], { r2: .034 }); break;
    case 'axe': K.cyl(.017, .7, M.wood, [.2, 0, 0]); K.box(.03, .2, .02, M.worn, [.52, -.06, 0], 0, .006); break;
    case 'hammer': K.cyl(.017, .85, M.yellow, [.25, 0, 0]); K.box(.08, .08, .2, M.gunmetal, [.66, 0, 0], 0, .01); break;
    case 'frag': case 'canister': B[base](K, arg ? parseInt(arg, 16) : undefined, arguments[2]); break;
    case 'none': break;
    default: if (B[base]) B[base](K, arg); else B.pistol(K);
  }
  return K.g;
}
// merge meshes that share a material (keeps draw calls low)
function bake(g) {
  g.updateMatrixWorld(true);
  const by = new Map();
  g.traverse(o => {
    if (!o.isMesh) return;
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    geo.morphAttributes = {}; geo.clearGroups();
    if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(geo);
  });
  const out = new THREE.Group();
  for (const [m, gs] of by) { const mg = mergeGeometries(gs, false); for (const x of gs) x.dispose(); const mesh = new THREE.Mesh(mg, m); mesh.castShadow = true; out.add(mesh); }
  return out;
}
const goldCache = new Map();
function goldify(g) {
  g.traverse(o => {
    if (!o.isMesh) return;
    const m = o.material; if (keepMats.has(m)) return;
    if (!goldCache.has(m)) { const gm = M.gold.clone(); if (m.normalMap) { gm.normalMap = m.normalMap; gm.normalScale = m.normalScale; } goldCache.set(m, gm); }
    o.material = goldCache.get(m);
  });
}
// gun frame → item frame (forward -y, up +z)
const G2I = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)));

const cache = new Map();
function buildGun(key) {
  const [k0, gold] = key.split('|'); const [base, arg, arg2] = k0.split(':');
  let g = fromReal(base), real = !!g;
  if (!g) { g = bake(base === 'frag' || base === 'canister' ? buildProc(base, arg, arg2 === 'g') : buildProc(base, arg)); }
  if (gold) goldify(g);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  return { g, real: real || !REAL[base] };
}
function getGun(key) {   // gun-frame group (shared, do not mutate)
  if (cache.has(key)) return cache.get(key).g;
  const r = buildGun(key); if (r.real) cache.set(key, r); return r.g;
}
export function itemModel(it) {
  const key = gearKey(it);
  const outer = new THREE.Group(); if (key === 'none') return outer;
  const inner = getGun(key).clone(); inner.quaternion.copy(G2I); outer.add(inner);
  outer.userData.gearKey = key;
  return outer;
}

// ------------------------------------------------------------------ icons
const ICON = 128;
let IR = null;
function iconRig() {
  if (IR) return IR;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = ICON;
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  r.setPixelRatio(1); r.setSize(ICON, ICON, false); r.setClearColor(0x000000, 0);
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.45; r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
  const key = new THREE.DirectionalLight(0xfff4e8, 2.6); key.position.set(2, 3, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xbcd4ff, 2.6); rim.position.set(-3, 2.5, -2); scene.add(rim);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x404048, .5));
  const cam = new THREE.PerspectiveCamera(22, 1, .01, 50);
  IR = { r, scene, cam, pivot: new THREE.Group() }; scene.add(IR.pivot);
  return IR;
}
const iconCache = new Map();
export function itemIconURL(it) {
  const key = gearKey(it);
  if (iconCache.has(key)) return iconCache.get(key);
  const { r, scene, cam, pivot } = iconRig();
  const src = getGun(key), cacheable = cache.has(key);
  const obj = src.clone(); pivot.clear(); pivot.add(obj);
  // three-quarter view: muzzle to the right, slight turn and tilt; long things go diagonal
  obj.rotation.set(0, 0, 0); obj.position.set(0, 0, 0); obj.updateMatrixWorld(true);
  let b = new THREE.Box3().setFromObject(obj); const s0 = b.getSize(new THREE.Vector3());
  const long = s0.x > 2.2 * Math.max(s0.y, s0.z);
  obj.rotation.set(-.32, -.55, long ? .62 : 0, 'ZYX');
  obj.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(obj);
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  obj.position.sub(c);
  const rad = Math.max(s.x, s.y) * .5 + s.z * .06, dist = rad / Math.tan(cam.fov * PI / 360) * 1.08;
  cam.position.set(0, 0, dist + s.z / 2); cam.near = dist * .1; cam.far = dist * 4 + s.z; cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
  r.render(scene, cam);
  const url = r.domElement.toDataURL('image/png');
  pivot.clear();
  if (cacheable) iconCache.set(key, url);
  return url;
}
export function itemIcon(it, size = 44) {
  if (!it) return '';
  try { return `<img class="itico" src="${itemIconURL(it)}" width="${size}" height="${size}" alt="${it.icon || ''}" draggable="false" style="width:${size}px;height:${size}px;vertical-align:middle;object-fit:contain;filter:drop-shadow(0 2px 2px rgba(0,0,0,.5))">`; }
  catch (e) { console.warn('icon failed', it && it.id, e); return it.icon || ''; }
}
