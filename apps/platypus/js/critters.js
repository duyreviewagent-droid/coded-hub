// Everything else alive in the creek.
// FOOD (what wild platypuses really eat underwater): caddisfly larvae in their stone cases, mayfly nymphs,
// dragonfly nymphs, earthworms washed into the silt, freshwater shrimp, and yabbies (freshwater crayfish).
// NOT FOOD (bite one and you answer to the King): Murray cod, crimson-spotted rainbowfish, river blackfish,
// short-finned eel, eastern long-necked turtle, rakali (water-rat), striped marsh frog, and other platypuses.
import * as THREE from 'three';
import { sweep, tube, fin } from './sweep.js';
import { patch } from './shaders.js';
import { WATER_Y } from './world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TMPV = new THREE.Vector3(), TMPV2 = new THREE.Vector3(), TQ = new THREE.Quaternion(), TE = new THREE.Euler();
const srgb = (r, g, b) => `pow(vec3(${r},${g},${b}), vec3(2.2))`;

function skin(key, color, extra = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: extra.rough ?? 0.5, clearcoat: extra.coat ?? 0.3, clearcoatRoughness: 0.4, side: extra.side ?? THREE.FrontSide, transparent: !!extra.transparent, opacity: extra.opacity ?? 1, transmission: extra.transmission ?? 0, thickness: 0.01 });
  if (extra.sheen) { m.sheen = extra.sheen; m.sheenColor = new THREE.Color(extra.sheenColor ?? 0xffffff); }
  if (extra.iridescence) { m.iridescence = extra.iridescence; m.iridescenceIOR = 1.5; }
  return patch(m, { key, color, vertexPars: extra.vertexPars || '', vertex: extra.vertex || '', caustic: extra.caustic ?? 1 });
}

// ------------------------------------------------------------------ species
// Each builder returns { obj, hit: [[x,y,z,r]...] in obj-local metres, len }
const B = {};

B.caddis = () => { // caddisfly larva: 2.4 cm case of cemented sand grains with the larva's head and legs out the front
  const g = new THREE.Group();
  const caseG = sweep({ keys: [{ z: -0.012, w: 0.002, h: 0.002 }, { z: -0.01, w: 0.0035, h: 0.0035 }, { z: 0.008, w: 0.0045, h: 0.0045 }, { z: 0.0115, w: 0.0043, h: 0.0043 }], seg: 16, rad: 14,
    noise: (x, y, z) => { const n = Math.sin(x * 2900 + z * 1800) * Math.sin(y * 2700 - z * 900); return [x * n * 0.18, y * n * 0.18, 0]; } });
  g.add(new THREE.Mesh(caseG, skin('caddisCase', `float k = h31(floor(vOPos * 1400.)); diffuseColor.rgb = mix(${srgb(.45, .4, .32)}, ${srgb(.72, .66, .55)}, k) * (.7 + .4 * h31(floor(vOPos * 700.) + 3.));`, { rough: 0.95, coat: 0 })));
  const body = sweep({ keys: [{ z: 0.008, w: 0.0026, h: 0.0024 }, { z: 0.013, w: 0.0024, h: 0.0022 }, { z: 0.0155, w: 0.0018, h: 0.0016 }], seg: 8, rad: 10 });
  g.add(new THREE.Mesh(body, skin('caddisHead', `diffuseColor.rgb = mix(${srgb(.85, .78, .55)}, ${srgb(.25, .16, .08)}, smoothstep(.012, .014, vOPos.z));`, { rough: 0.4 })));
  const legM = new THREE.MeshStandardMaterial({ color: 0x3a2a18 });
  for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, k = Math.floor(i / 2); const l = new THREE.Mesh(tube([[0, 0, 0], [s * 0.0025, -0.001, 0.001], [s * 0.004, -0.003, 0.002]], 0.00035, 4, 4), legM); l.position.set(s * 0.0015, -0.001, 0.011 + k * 0.0012); g.add(l); g.userData['leg' + i] = l; }
  return { obj: g, hit: [[0, 0, 0.0, 0.006], [0, 0, 0.009, 0.005], [0, 0, -0.008, 0.004]], len: 0.028 };
};
B.mayfly = () => { // mayfly nymph: 1.4 cm, flattened, gill plates along the abdomen, three tails
  const g = new THREE.Group();
  const body = sweep({ keys: [{ z: -0.007, w: 0.0008, h: 0.0006 }, { z: -0.004, w: 0.0016, h: 0.001 }, { z: 0.001, w: 0.0024, h: 0.0013 }, { z: 0.004, w: 0.0028, h: 0.0014 }, { z: 0.0065, w: 0.0026, h: 0.0012 }, { z: 0.0078, w: 0.0012, h: 0.0008 }], seg: 18, rad: 12 });
  const mat = skin('mayfly', `diffuseColor.rgb = mix(${srgb(.48, .38, .2)}, ${srgb(.2, .15, .08)}, step(.5, fract(vOPos.z * 600.))) * (.8 + .3 * vnoise(vOPos * 3000.));`, { rough: 0.45 });
  g.add(new THREE.Mesh(body, mat));
  const gill = fin([[0, 0], [0.002, 0.0008], [0.0024, 0.002], [0.001, 0.0024], [0, 0.0012]], 0.0002);
  const gm = skin('gill', `diffuseColor.rgb = ${srgb(.55, .45, .35)};`, { transparent: true, opacity: 0.7, side: THREE.DoubleSide });
  g.userData.gills = [];
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const m = new THREE.Mesh(gill, gm); m.position.set(s * 0.0012, 0.0006, -0.0045 + i * 0.0009); m.rotation.set(-Math.PI / 2, s > 0 ? 0 : Math.PI, 0); m.scale.setScalar(0.8); g.add(m); g.userData.gills.push(m); }
  const tm = new THREE.MeshStandardMaterial({ color: 0x5a4628 });
  for (const a of [-0.35, 0, 0.35]) g.add(new THREE.Mesh(tube([[0, 0, -0.0068], [Math.sin(a) * 0.004, 0.0003, -0.0105], [Math.sin(a) * 0.008, 0.0006, -0.014]], 0.00018, 5, 4), tm));
  for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, k = Math.floor(i / 2); g.add(new THREE.Mesh(tube([[s * 0.002, -0.0005, 0.002 + k * 0.0016], [s * 0.0045, -0.0008, 0.003 + k * 0.0018], [s * 0.006, -0.0016, 0.004 + k * 0.002]], 0.0003, 4, 4), tm)); }
  return { obj: g, hit: [[0, 0, 0.002, 0.0045], [0, 0, -0.004, 0.0035]], len: 0.016 };
};
B.dragonfly = () => { // dragonfly nymph: 3.2 cm, chunky, mottled for camouflage, big eyes, wing pads
  const g = new THREE.Group();
  const body = sweep({ keys: [{ z: -0.017, w: 0.0015, h: 0.0012 }, { z: -0.013, w: 0.0045, h: 0.0028 }, { z: -0.004, w: 0.0062, h: 0.0035 }, { z: 0.004, w: 0.005, h: 0.0034 }, { z: 0.009, w: 0.0036, h: 0.003 }, { z: 0.013, w: 0.0045, h: 0.003 }, { z: 0.016, w: 0.0025, h: 0.002 }], seg: 24, rad: 14 });
  g.add(new THREE.Mesh(body, skin('dfly', `float n = vnoise(vOPos * 900.); diffuseColor.rgb = mix(${srgb(.36, .34, .18)}, ${srgb(.16, .15, .08)}, smoothstep(.4, .7, n)); diffuseColor.rgb *= .8 + .25 * step(.5, fract(vOPos.z * 220.));`, { rough: 0.6 })));
  const em = new THREE.MeshPhysicalMaterial({ color: 0x2a2a18, roughness: 0.15, clearcoat: 1 });
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 10, 8), em); e.position.set(s * 0.0035, 0.0012, 0.0135); g.add(e); }
  const pad = fin([[0, 0], [0.002, 0.002], [0.0016, 0.008], [0, 0.008]], 0.0003);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(pad, em); p.position.set(s * 0.001, 0.0032, 0.004); p.rotation.set(Math.PI / 2, 0, s > 0 ? 0 : Math.PI); g.add(p); }
  const lm = new THREE.MeshStandardMaterial({ color: 0x3a3418 });
  g.userData.legs = [];
  for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, k = Math.floor(i / 2); const l = new THREE.Mesh(tube([[0, 0, 0], [s * 0.006, 0.001, 0.002], [s * 0.011, -0.004, 0.003]], 0.0005, 6, 4), lm); l.position.set(s * 0.003, -0.0015, 0.008 - k * 0.0035); g.add(l); g.userData.legs.push(l); }
  return { obj: g, hit: [[0, 0, 0.008, 0.006], [0, 0, -0.004, 0.0068], [0, 0, -0.013, 0.004]], len: 0.034 };
};
B.worm = () => { // earthworm 9 cm, segmented, wriggling (animated by bending the body in the shader)
  const g = new THREE.Group();
  const body = sweep({ keys: [{ z: -0.045, w: 0.0012, h: 0.0012 }, { z: -0.04, w: 0.0024, h: 0.0024 }, { z: 0.0, w: 0.0026, h: 0.0026 }, { z: 0.02, w: 0.003, h: 0.003 }, { z: 0.025, w: 0.0036, h: 0.0036 }, { z: 0.03, w: 0.003, h: 0.003 }, { z: 0.043, w: 0.0022, h: 0.0022 }, { z: 0.046, w: 0.001, h: 0.001 }], seg: 80, rad: 10,
    noise: (x, y, z) => { const r = 1 + Math.max(0, Math.cos(z * 2 * Math.PI / 0.0016)) * 0.07; return [x * (r - 1), y * (r - 1), 0]; } });
  const mat = skin('worm', `diffuseColor.rgb = mix(${srgb(.62, .38, .34)}, ${srgb(.5, .26, .24)}, vnoise(vOPos * 2000.)); diffuseColor.rgb = mix(diffuseColor.rgb, ${srgb(.75, .48, .42)}, smoothstep(.003, .0, abs(vOPos.z - .025)));`,
    { rough: 0.32, coat: 0.8, vertexPars: 'uniform float uWig; uniform float uWph;', vertex: `{ float z = position.z; float b = sin(z * 95. + uWph) * .012 * uWig; transformed.x += b; transformed.y += sin(z * 60. + uWph * .7) * .003 * uWig; }` });
  mat.userData.wig = { uWig: { value: 1 }, uWph: { value: 0 } };
  const ob = mat.onBeforeCompile; mat.onBeforeCompile = (sh) => { ob(sh); Object.assign(sh.uniforms, mat.userData.wig); sh.vertexShader = sh.vertexShader.replace('uniform float uWig; uniform float uWph;', 'uniform float uWig; uniform float uWph;'); };
  const m = new THREE.Mesh(body, mat); g.add(m); g.userData.wormMat = mat;
  return { obj: g, hit: [[0, 0, 0.032, 0.006], [0, 0, 0.012, 0.006], [0, 0, -0.01, 0.006], [0, 0, -0.032, 0.005]], len: 0.092, ownMat: true };
};
B.shrimp = () => { // freshwater shrimp (Paratya), 3.5 cm, nearly transparent with faint stripes
  const g = new THREE.Group();
  const body = sweep({ keys: [{ z: -0.018, w: 0.002, h: 0.0006 }, { z: -0.014, w: 0.0018, h: 0.0022 }, { z: -0.004, w: 0.0026, h: 0.0034 }, { z: 0.006, w: 0.0032, h: 0.0038 }, { z: 0.012, w: 0.0026, h: 0.003 }, { z: 0.017, w: 0.001, h: 0.0012 }], seg: 28, rad: 14 });
  body.rotateX(-0.08);
  const mat = skin('shrimp', `diffuseColor.rgb = mix(${srgb(.75, .72, .62)}, ${srgb(.55, .38, .26)}, step(.82, fract(vOPos.z * 140.)) * .8);`, { rough: 0.2, coat: 1, transparent: true, opacity: 0.55, caustic: 1.4 });
  g.add(new THREE.Mesh(body, mat));
  const tail = fin([[0, 0], [0.003, -0.004], [0, -0.003], [-0.003, -0.004]], 0.0002); const tm = new THREE.Mesh(tail, mat); tm.rotation.x = Math.PI / 2; tm.position.z = -0.017; g.add(tm);
  const am = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, transparent: true, opacity: 0.7 });
  for (const s of [-1, 1]) g.add(new THREE.Mesh(tube([[s * 0.001, 0.001, 0.016], [s * 0.006, 0.004, 0.03], [s * 0.012, 0.002, 0.045]], 0.00015, 10, 3), am));
  g.userData.legs = [];
  for (let i = 0; i < 10; i++) { const s = i % 2 ? 1 : -1, k = Math.floor(i / 2); const l = new THREE.Mesh(tube([[0, 0, 0], [s * 0.002, -0.003, 0.001], [s * 0.003, -0.006, 0.002]], 0.00022, 4, 3), am); l.position.set(s * 0.0012, -0.002, 0.009 - k * 0.0035); g.add(l); g.userData.legs.push(l); }
  const em = new THREE.MeshBasicMaterial({ color: 0x050505 });
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0009, 8, 6), em); e.position.set(s * 0.0022, 0.0018, 0.0145); g.add(e); }
  return { obj: g, hit: [[0, 0, 0.006, 0.0048], [0, 0, -0.006, 0.0045], [0, 0, -0.015, 0.0035]], len: 0.036 };
};
B.yabby = () => { // yabby (Cherax destructor), 11 cm, olive-brown to blue-grey, big claws held forward
  const g = new THREE.Group();
  const shellC = `float n = vnoise(vOPos * 500.); diffuseColor.rgb = mix(${srgb(.3, .32, .24)}, ${srgb(.22, .27, .3)}, smoothstep(.3, .7, vnoise(vOPos * 60.))) * (.75 + .4 * n);`;
  const mat = skin('yabby', shellC, { rough: 0.35, coat: 0.9 });
  const ceph = sweep({ keys: [{ z: -0.003, w: 0.009, h: 0.008, sq: 2.2 }, { z: 0.012, w: 0.011, h: 0.0095 }, { z: 0.026, w: 0.009, h: 0.008 }, { z: 0.036, w: 0.005, h: 0.004 }, { z: 0.042, w: 0.0015, h: 0.0012, y: 0.001 }], seg: 24, rad: 18 });
  g.add(new THREE.Mesh(ceph, mat));
  const abdomen = new THREE.Group(); g.add(abdomen); g.userData.abd = abdomen;
  for (let i = 0; i < 6; i++) {
    const s = sweep({ keys: [{ z: -0.0045, w: 0.0085 - i * 0.0008, h: 0.0068 - i * 0.0005, sq: 2.4, belly: 0.5 }, { z: 0.0045, w: 0.009 - i * 0.0008, h: 0.0072 - i * 0.0005, sq: 2.4, belly: 0.5 }], seg: 4, rad: 16 });
    const m = new THREE.Mesh(s, mat); m.position.set(0, 0, -0.006 - i * 0.0078); abdomen.add(m);
  }
  const fan = fin([[0, 0], [0.008, -0.011], [0.004, -0.014], [0, -0.012], [-0.004, -0.014], [-0.008, -0.011]], 0.0005);
  const fm = new THREE.Mesh(fan, mat); fm.rotation.x = Math.PI / 2; fm.position.set(0, 0, -0.051); abdomen.add(fm);
  g.userData.claws = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(s * 0.008, -0.003, 0.028); g.add(arm);
    arm.add(new THREE.Mesh(tube([[0, 0, 0], [s * 0.01, 0.002, 0.008], [s * 0.012, 0.003, 0.02]], 0.0022, 8, 8), mat));
    const claw = sweep({ keys: [{ z: 0, w: 0.0035, h: 0.0028 }, { z: 0.01, w: 0.006, h: 0.0035 }, { z: 0.024, w: 0.003, h: 0.0022 }, { z: 0.032, w: 0.0006, h: 0.0006 }], seg: 14, rad: 12 });
    const c = new THREE.Mesh(claw, mat); c.position.set(s * 0.012, 0.003, 0.02); c.rotation.y = -s * 0.25; arm.add(c);
    const fing = sweep({ keys: [{ z: 0, w: 0.0018, h: 0.0016 }, { z: 0.012, w: 0.0012, h: 0.0012 }, { z: 0.018, w: 0.0004, h: 0.0004 }], seg: 8, rad: 8 });
    const f = new THREE.Mesh(fing, mat); f.position.set(s * 0.003, 0, 0.012); c.add(f); arm.userData.f = f;
    g.userData.claws.push(arm);
  }
  const lm = skin('yabbyLeg', `diffuseColor.rgb = ${srgb(.3, .28, .2)};`, { rough: 0.5 });
  g.userData.legs = [];
  for (let i = 0; i < 8; i++) { const s = i % 2 ? 1 : -1, k = Math.floor(i / 2); const l = new THREE.Mesh(tube([[0, 0, 0], [s * 0.01, 0.004, 0.002], [s * 0.017, -0.006, 0.004]], 0.0009, 6, 5), lm); l.position.set(s * 0.006, -0.004, 0.022 - k * 0.006); g.add(l); g.userData.legs.push(l); }
  const am = new THREE.MeshStandardMaterial({ color: 0x4a3a28 });
  for (const s of [-1, 1]) g.add(new THREE.Mesh(tube([[s * 0.002, 0.002, 0.04], [s * 0.015, 0.01, 0.07], [s * 0.03, 0.004, 0.1]], 0.0005, 14, 4), am));
  const em = new THREE.MeshPhysicalMaterial({ color: 0x080808, roughness: 0.1, clearcoat: 1 });
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0016, 8, 6), em); e.position.set(s * 0.0035, 0.004, 0.039); g.add(e); }
  return { obj: g, hit: [[0, 0, 0.02, 0.012], [0, 0, 0.005, 0.012], [0, 0, -0.018, 0.0095], [0, 0, -0.04, 0.008], [0, 0, -0.058, 0.007], ...[-1, 1].flatMap((sg, i) => [[sg * 0.012, 0.003, 0.022, 0.005, 'claws.' + i], [sg * 0.0095, 0.003, 0.0297, 0.0065, 'claws.' + i], [sg * 0.007, 0.003, 0.0394, 0.0048, 'claws.' + i], [sg * 0.005, 0.003, 0.047, 0.003, 'claws.' + i]])], len: 0.11 };
};

// hit spheres that fill a swept body: head first; tall sections get two stacked spheres
function bodyHits(keys) {
  const out = [], z0 = keys[0].z, z1 = keys[keys.length - 1].z;
  const at = z => { let i = 0; while (i < keys.length - 2 && keys[i + 1].z < z) i++; const a = keys[i], b = keys[i + 1], t = (z - a.z) / (b.z - a.z || 1);
    return { w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t, y: (a.y || 0) + ((b.y || 0) - (a.y || 0)) * t }; };
  let z = z1;
  while (z > z0) {
    const k = at(z), lo = Math.min(k.w, k.h);
    const zc = Math.max(z0, z - lo * 0.8), c = at(zc);
    if (c.h > c.w * 1.2) { const d = (c.h - c.w); out.push([0, c.y + d, zc, c.w], [0, c.y - d, zc, c.w]); if (d > c.w) out.push([0, c.y, zc, c.w]); }
    else if (c.w > c.h * 1.2) { const d = (c.w - c.h); out.push([d, c.y, zc, c.h], [-d, c.y, zc, c.h]); }
    else out.push([0, c.y, zc, (c.w + c.h) / 2]);
    z = zc - Math.max(0.002, Math.min(c.w, c.h) * 0.6);
  }
  return out;
}
// ---- fish: body + fins, swims by a travelling wave (vertex shader) ----
function fishBody(key, keys, color, o = {}) {
  const geo = sweep({ keys, seg: 48, rad: 24 });
  const z0 = keys[0].z, z1 = keys[keys.length - 1].z;
  const mat = skin(key, color, {
    rough: o.rough ?? 0.32, coat: 0.8, iridescence: o.irid, sheen: o.sheen, sheenColor: o.sheenColor,
    vertexPars: 'uniform float uSw, uAmp;',
    vertex: `{ float u = clamp((${z1.toFixed(4)} - position.z) / ${(z1 - z0).toFixed(4)}, 0., 1.); transformed.x += sin(position.z * ${(o.k ?? 14).toFixed(2)} - uSw) * uAmp * u * u * ${(z1 - z0).toFixed(4)}; }`,
  });
  mat.userData.u = { uSw: { value: 0 }, uAmp: { value: 0.12 } };
  mat.userData.wave = { z0, z1, k: o.k ?? 14 };
  const ob = mat.onBeforeCompile; mat.onBeforeCompile = (sh) => { ob(sh); Object.assign(sh.uniforms, mat.userData.u); };
  return { geo, mat, hits: bodyHits(keys) };
}
function finMat(key, col, op = 0.85) { return skin(key, `diffuseColor.rgb = ${col} * (.8 + .3 * vnoise(vOPos * 200.));`, { rough: 0.5, coat: 0.2, transparent: true, opacity: op, side: THREE.DoubleSide }); }
function eye(r, col = 0xc8a040) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.2, clearcoat: 1 })));
  const p = new THREE.Mesh(new THREE.SphereGeometry(r * 0.55, 12, 8), new THREE.MeshBasicMaterial({ color: 0x020202 })); p.position.x = r * 0.55; g.add(p);
  return g;
}
function addFish(g, { body, mat }, fins, eyeAt, eyeR, eyeCol) {
  const m = new THREE.Mesh(body, mat); m.castShadow = true; g.add(m); g.userData.swimMat = mat;
  for (const f of fins) { const fm = new THREE.Mesh(f.g, f.m); fm.position.set(...f.p); fm.rotation.set(...(f.r || [0, 0, 0])); fm.castShadow = false; g.add(fm); if (f.wag) (g.userData.wag ||= []).push(fm); if (f.flap) (g.userData.flap ||= []).push(fm); }
  for (const s of [-1, 1]) { const e = eye(eyeR, eyeCol); e.position.set(s * eyeAt[0], eyeAt[1], eyeAt[2]); if (s < 0) e.rotation.y = Math.PI; g.add(e); }
}
B.cod = () => { // Murray cod, 62 cm: deep-bodied, cream-green with dark marbling, huge mouth
  const g = new THREE.Group();
  const keys = [{ z: -0.3, w: 0.008, h: 0.03 }, { z: -0.24, w: 0.022, h: 0.05 }, { z: -0.12, w: 0.055, h: 0.085 }, { z: 0.0, w: 0.07, h: 0.1, y: 0.004 }, { z: 0.12, w: 0.066, h: 0.088, y: 0.002 }, { z: 0.22, w: 0.05, h: 0.06 }, { z: 0.29, w: 0.032, h: 0.034, y: -0.004 }, { z: 0.31, w: 0.012, h: 0.014, y: -0.006 }];
  const col = `float m = vnoise(vOPos * 22.) * .6 + vnoise(vOPos * 60.) * .4; vec3 c = mix(${srgb(.68, .7, .55)}, ${srgb(.18, .24, .14)}, smoothstep(.42, .62, m)); c = mix(${srgb(.85, .85, .74)}, c, smoothstep(-.6, -.1, vONrm.y)); diffuseColor.rgb = c * (.85 + .2 * vnoise(vOPos * 400.));`;
  const fb = fishBody('cod', keys, col, { k: 9, rough: 0.4 });
  const fm = finMat('codFin', srgb(.26, .3, .2));
  addFish(g, { body: fb.geo, mat: fb.mat }, [
    { g: fin([[0, 0], [0.11, 0.09], [0.14, 0.03], [0.14, -0.03], [0.11, -0.09], [0, 0]].map(([x, y]) => [x, y]), 0.002), m: fm, p: [0, 0, -0.29], r: [0, Math.PI / 2, 0], wag: 1 },
    { g: fin([[0, 0], [0.08, 0.05], [0.24, 0.07], [0.34, 0.04], [0.36, 0]], 0.0015), m: fm, p: [0, 0.085, 0.1], r: [0, Math.PI / 2, 0] },
    { g: fin([[0, 0], [0.04, -0.04], [0.12, -0.05], [0.14, 0]], 0.0015), m: fm, p: [0, -0.08, -0.08], r: [0, Math.PI / 2, 0] },
    { g: fin([[0, 0], [0.04, 0.02], [0.07, 0.01], [0.06, -0.02]], 0.0012), m: fm, p: [0.06, -0.03, 0.15], r: [0, -0.6, -0.4], flap: 1 },
    { g: fin([[0, 0], [0.04, 0.02], [0.07, 0.01], [0.06, -0.02]], 0.0012), m: fm, p: [-0.06, -0.03, 0.15], r: [0, Math.PI + 0.6, 0.4], flap: 1 },
  ], [0.035, 0.03, 0.24], 0.009, 0x6a5a30);
  return { obj: g, hit: [...fb.hits, [0, 0.03, -0.35, 0.035], [0, -0.03, -0.35, 0.035], [0, 0.06, -0.4, 0.025], [0, -0.06, -0.4, 0.025], [0, 0.12, 0.0, 0.02], [0, 0.13, -0.1, 0.02]], len: 0.62 };
};
B.rainbow = () => { // crimson-spotted rainbowfish, 8 cm, iridescent with red spots, in schools
  const g = new THREE.Group();
  const keys = [{ z: -0.035, w: 0.0015, h: 0.006 }, { z: -0.025, w: 0.003, h: 0.008 }, { z: 0.0, w: 0.0055, h: 0.014 }, { z: 0.018, w: 0.005, h: 0.011 }, { z: 0.033, w: 0.003, h: 0.006 }, { z: 0.038, w: 0.001, h: 0.002 }];
  const col = `vec3 c = mix(${srgb(.75, .78, .7)}, ${srgb(.35, .48, .45)}, smoothstep(-.2, .6, vONrm.y)); float sp = step(.72, vnoise(vec3(vOPos.z * 600., vOPos.y * 600., 0.))); c = mix(c, ${srgb(.75, .18, .12)}, sp * smoothstep(.006, -.006, vOPos.y + .002) * .85); diffuseColor.rgb = c;`;
  const fb = fishBody('rainbow', keys, col, { k: 80, irid: 1, sheen: 1, sheenColor: 0x88ccff });
  const fm = finMat('rbFin', srgb(.65, .3, .2), 0.6);
  addFish(g, { body: fb.geo, mat: fb.mat }, [
    { g: fin([[0, 0], [0.012, 0.009], [0.014, 0], [0.012, -0.009]], 0.0004), m: fm, p: [0, 0, -0.034], r: [0, Math.PI / 2, 0], wag: 1 },
    { g: fin([[0, 0], [0.01, 0.008], [0.03, 0.006], [0.034, 0]], 0.0003), m: fm, p: [0, 0.012, 0.015], r: [0, Math.PI / 2, 0] },
    { g: fin([[0, 0], [0.01, -0.008], [0.03, -0.006], [0.034, 0]], 0.0003), m: fm, p: [0, -0.012, 0.015], r: [0, Math.PI / 2, 0] },
  ], [0.004, 0.003, 0.028], 0.0022, 0xd0d0c0);
  return { obj: g, hit: [...fb.hits, [0, 0, -0.044, 0.006]], len: 0.075 };
};
B.blackfish = () => { // river blackfish, 25 cm, slimy dark brown, rounded
  const g = new THREE.Group();
  const keys = [{ z: -0.125, w: 0.004, h: 0.012 }, { z: -0.1, w: 0.011, h: 0.022 }, { z: -0.03, w: 0.021, h: 0.033 }, { z: 0.05, w: 0.022, h: 0.032 }, { z: 0.11, w: 0.016, h: 0.02 }, { z: 0.128, w: 0.005, h: 0.006 }];
  const col = `diffuseColor.rgb = mix(${srgb(.22, .2, .14)}, ${srgb(.1, .09, .07)}, vnoise(vOPos * 70.)) * (.85 + .3 * smoothstep(-.6, -.2, -vONrm.y));`;
  const fb = fishBody('blackfish', keys, col, { k: 20, rough: 0.2 });
  const fm = finMat('bfFin', srgb(.12, .1, .08), 0.9);
  addFish(g, { body: fb.geo, mat: fb.mat }, [
    { g: fin([[0, 0], [0.035, 0.028], [0.045, 0], [0.035, -0.028]], 0.001), m: fm, p: [0, 0, -0.122], r: [0, Math.PI / 2, 0], wag: 1 },
    { g: fin([[0, 0], [0.02, 0.022], [0.08, 0.02], [0.1, 0]], 0.001), m: fm, p: [0, 0.028, 0.0], r: [0, Math.PI / 2, 0] },
  ], [0.013, 0.008, 0.095], 0.0045, 0x403020);
  return { obj: g, hit: [...fb.hits, [0, 0.015, -0.15, 0.015], [0, -0.015, -0.15, 0.015]], len: 0.25 };
};
B.eel = () => { // short-finned eel, 80 cm, olive-brown, long continuous fin
  const g = new THREE.Group();
  const keys = [{ z: -0.4, w: 0.003, h: 0.012 }, { z: -0.3, w: 0.011, h: 0.02 }, { z: -0.1, w: 0.018, h: 0.023 }, { z: 0.15, w: 0.02, h: 0.022 }, { z: 0.33, w: 0.017, h: 0.016 }, { z: 0.39, w: 0.012, h: 0.01, y: -0.002 }, { z: 0.405, w: 0.004, h: 0.004, y: -0.003 }];
  const col = `diffuseColor.rgb = mix(${srgb(.5, .46, .32)}, ${srgb(.2, .2, .12)}, smoothstep(-.4, .4, vONrm.y)) * (.85 + .25 * vnoise(vOPos * 120.));`;
  const fb = fishBody('eel', keys, col, { k: 11, rough: 0.15 });
  fb.mat.userData.u.uAmp.value = 0.3;
  addFish(g, { body: fb.geo, mat: fb.mat }, [], [0.011, 0.006, 0.36], 0.0035, 0x403010);
  return { obj: g, hit: fb.hits, len: 0.8, wave: true };
};
B.turtle = () => { // eastern long-necked turtle, 22 cm shell, neck nearly as long again
  const g = new THREE.Group();
  const shellMat = skin('turtleShell', `float s = voro(vOPos.xz * 42.).y - voro(vOPos.xz * 42.).x; vec3 c = mix(${srgb(.2, .17, .12)}, ${srgb(.36, .3, .2)}, smoothstep(.05, .3, s)); c = mix(c, c * vec3(.8, .95, .6), smoothstep(.3, .7, vnoise(vOPos * 60.)) * .5); diffuseColor.rgb = vONrm.y < -.3 ? ${srgb(.75, .68, .5)} * (.8 + .3 * vnoise(vOPos * 300.)) : c;`, { rough: 0.6 });
  const carap = new THREE.SphereGeometry(0.11, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2); carap.scale(0.78, 0.34, 1.0);
  const sh = new THREE.Mesh(carap, shellMat); sh.castShadow = true; g.add(sh);
  const plast = new THREE.CircleGeometry(0.1, 32); plast.rotateX(Math.PI / 2); plast.scale(0.78, 1, 0.98);
  g.add(new THREE.Mesh(plast, shellMat));
  const skinM = skin('turtleSkin', `diffuseColor.rgb = mix(${srgb(.36, .34, .28)}, ${srgb(.62, .58, .45)}, smoothstep(.2, -.6, vONrm.y)) * (.8 + .3 * vnoise(vOPos * 500.));`, { rough: 0.7 });
  const neck = new THREE.Group(); neck.position.set(0, 0.012, 0.095); g.add(neck); g.userData.neck = neck;
  neck.add(new THREE.Mesh(tube([[0, 0, 0], [0, 0.015, 0.07], [0.0, 0.02, 0.14]], t => 0.016 - t * 0.004, 16, 10), skinM));
  const head = sweep({ keys: [{ z: 0, w: 0.013, h: 0.011 }, { z: 0.018, w: 0.014, h: 0.011 }, { z: 0.036, w: 0.008, h: 0.006 }, { z: 0.042, w: 0.002, h: 0.002 }], seg: 14, rad: 14 });
  const hm = new THREE.Mesh(head, skinM); hm.position.set(0, 0.02, 0.135); neck.add(hm);
  for (const s of [-1, 1]) { const e = eye(0.0035, 0xd0b040); e.position.set(s * 0.01, 0.025, 0.155); if (s < 0) e.rotation.y = Math.PI; neck.add(e); }
  g.userData.flippers = [];
  for (const [x, z, f] of [[0.075, 0.06, 1], [-0.075, 0.06, 1], [0.07, -0.07, 0], [-0.07, -0.07, 0]]) {
    const leg = new THREE.Group(); leg.position.set(x, 0, z); g.add(leg);
    const fg = fin([[0, 0], [0.02, 0.01], [0.05, 0.012], [0.055, -0.005], [0.03, -0.014], [0, -0.01]], 0.003); fg.rotateX(Math.PI / 2);
    const fm = new THREE.Mesh(fg, skinM); fm.rotation.y = x > 0 ? (f ? -0.4 : 0.5) : Math.PI + (f ? 0.4 : -0.5); leg.add(fm);
    g.userData.flippers.push(leg);
  }
  return { obj: g, hit: [[0, 0.02, 0.155, 0.013, 'neck'], [0, 0.019, 0.13, 0.013, 'neck'], [0, 0.015, 0.09, 0.015, 'neck'], [0, 0.008, 0.045, 0.016, 'neck'], [0.04, -0.004, 0.05, 0.042], [-0.04, -0.004, 0.05, 0.042], [0.04, -0.004, -0.05, 0.042], [-0.04, -0.004, -0.05, 0.042], [0, -0.004, 0.0, 0.045], [0.1, 0, 0.075, 0.018], [-0.1, 0, 0.075, 0.018], [0.1, 0, -0.085, 0.018], [-0.1, 0, -0.085, 0.018]], len: 0.38 };
};
B.rakali = () => { // rakali / water-rat, 30 cm + white-tipped tail, dense dark fur, golden belly
  const g = new THREE.Group();
  const furC = `vec3 c = mix(${srgb(.72, .52, .26)}, ${srgb(.16, .12, .09)}, smoothstep(-.5, .2, vONrm.y)); diffuseColor.rgb = c * (.75 + .45 * vnoise(vec3(vOPos.x * 500., vOPos.y * 500., vOPos.z * 90.)));`;
  const m = skin('rakali', furC, { rough: 0.7, sheen: 0.8, sheenColor: 0x9aa8b0, coat: 0 });
  const body = sweep({ keys: [{ z: -0.1, w: 0.012, h: 0.012 }, { z: -0.08, w: 0.035, h: 0.032 }, { z: 0.0, w: 0.042, h: 0.038 }, { z: 0.07, w: 0.032, h: 0.03 }, { z: 0.1, w: 0.022, h: 0.022 }, { z: 0.135, w: 0.012, h: 0.012, y: -0.004 }, { z: 0.15, w: 0.004, h: 0.004, y: -0.006 }], seg: 40, rad: 24 });
  const b = new THREE.Mesh(body, m); b.castShadow = true; g.add(b);
  const tailM = skin('rakTail', `diffuseColor.rgb = mix(${srgb(.15, .12, .1)}, ${srgb(.9, .88, .84)}, smoothstep(-.21, -.25, vOPos.z));`, { rough: 0.6 });
  const tail = new THREE.Mesh(tube([[0, 0, -0.09], [0, -0.005, -0.18], [0.01, 0, -0.27], [0, 0.004, -0.33]], t => 0.007 - t * 0.004, 20, 8), tailM);
  g.add(tail); g.userData.tail = tail;
  for (const s of [-1, 1]) { const e = eye(0.004, 0x101010); e.position.set(s * 0.015, 0.012, 0.11); if (s < 0) e.rotation.y = Math.PI; g.add(e); const ear = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), m); ear.scale.set(1, 1, 0.4); ear.position.set(s * 0.018, 0.022, 0.09); g.add(ear); }
  const wm = new THREE.MeshStandardMaterial({ color: 0xd8d0c0 });
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) g.add(new THREE.Mesh(tube([[s * 0.006, -0.002, 0.14], [s * 0.03, 0.002 - i * 0.003, 0.15], [s * 0.05, -0.002 - i * 0.004, 0.145]], 0.0003, 6, 3), wm));
  g.userData.feet = [];
  for (const [x, z] of [[0.03, 0.06], [-0.03, 0.06], [0.03, -0.06], [-0.03, -0.06]]) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), wm); f.scale.set(1, 0.4, 1.6); f.position.set(x, -0.03, z); g.add(f); g.userData.feet.push(f); }
  return { obj: g, hit: [[0, -0.005, 0.135, 0.013], [0, 0, 0.1, 0.024], [0, 0, 0.04, 0.038], [0, 0, -0.02, 0.04], [0, 0, -0.07, 0.032], [0, -0.003, -0.11, 0.0075, 'tail'], [0, -0.005, -0.15, 0.007, 'tail'], [0.004, -0.003, -0.2, 0.006, 'tail'], [0.009, 0, -0.25, 0.005, 'tail'], [0.006, 0.003, -0.3, 0.004, 'tail']], len: 0.48 };
};
B.frog = () => { // striped marsh frog, 6 cm, floating spread-eagled at the surface
  const g = new THREE.Group();
  const col = `vec3 c = mix(${srgb(.55, .48, .32)}, ${srgb(.25, .22, .14)}, step(.55, fract(vOPos.x * 160.)) * step(0., vONrm.y)); c = mix(c, ${srgb(.85, .82, .72)}, smoothstep(.0, -.5, vONrm.y)); diffuseColor.rgb = c * (.85 + .3 * vnoise(vOPos * 800.));`;
  const m = skin('frog', col, { rough: 0.3, coat: 1 });
  const body = sweep({ keys: [{ z: -0.026, w: 0.006, h: 0.005 }, { z: -0.018, w: 0.016, h: 0.012 }, { z: 0.004, w: 0.02, h: 0.012 }, { z: 0.02, w: 0.016, h: 0.009 }, { z: 0.03, w: 0.006, h: 0.004 }], seg: 24, rad: 18 });
  g.add(new THREE.Mesh(body, m));
  for (const s of [-1, 1]) { const e = eye(0.0045, 0xb09040); e.position.set(s * 0.011, 0.009, 0.018); if (s < 0) e.rotation.y = Math.PI; g.add(e); }
  g.userData.legs = [];
  for (const s of [-1, 1]) {
    const hl = new THREE.Group(); hl.position.set(s * 0.012, -0.002, -0.018); g.add(hl); g.userData.legs.push(hl);
    hl.add(new THREE.Mesh(tube([[0, 0, 0], [s * 0.02, 0, -0.005], [s * 0.012, 0, -0.03], [s * 0.022, 0, -0.05]], t => 0.005 - t * 0.003, 16, 6), m));
    const fl = new THREE.Mesh(tube([[s * 0.012, -0.004, 0.012], [s * 0.022, -0.006, 0.022], [s * 0.026, -0.006, 0.034]], 0.0022, 8, 5), m); g.add(fl);
  }
  return { obj: g, hit: [[0, 0, 0.012, 0.016], [0, 0, -0.01, 0.017], [0.022, 0, -0.04, 0.008], [-0.022, 0, -0.04, 0.008]], len: 0.06 };
};

export const SPECIES = {
  // food: value = hunger restored (in platypus icons)
  caddis: { name: 'caddisfly larva', food: true, value: 0.5, build: B.caddis, count: 34, habitat: 'rock', speed: 0.004 },
  mayfly: { name: 'mayfly nymph', food: true, value: 0.5, build: B.mayfly, count: 30, habitat: 'rock', speed: 0.02 },
  dragonfly: { name: 'dragonfly nymph', food: true, value: 1, build: B.dragonfly, count: 16, habitat: 'weed', speed: 0.03 },
  worm: { name: 'earthworm', food: true, value: 1, build: B.worm, count: 16, habitat: 'mud', speed: 0.006 },
  shrimp: { name: 'freshwater shrimp', food: true, value: 0.5, build: B.shrimp, count: 34, habitat: 'weedSwim', speed: 0.12 },
  yabby: { name: 'yabby', food: true, value: 2, build: B.yabby, count: 12, habitat: 'bed', speed: 0.06 },
  // not food — these summon the King
  cod: { name: 'Murray cod', food: false, build: B.cod, count: 3, habitat: 'deep', speed: 0.35, article: 'a' },
  rainbow: { name: 'crimson-spotted rainbowfish', food: false, build: B.rainbow, count: 36, habitat: 'school', speed: 0.3, article: 'a' },
  blackfish: { name: 'river blackfish', food: false, build: B.blackfish, count: 5, habitat: 'log', speed: 0.18, article: 'a' },
  eel: { name: 'short-finned eel', food: false, build: B.eel, count: 3, habitat: 'log', speed: 0.22, article: 'a' },
  turtle: { name: 'eastern long-necked turtle', food: false, build: B.turtle, count: 3, habitat: 'bed', speed: 0.15, article: 'an' },
  rakali: { name: 'rakali (water-rat)', food: false, build: B.rakali, count: 2, habitat: 'diver', speed: 0.45, article: 'a' },
  frog: { name: 'striped marsh frog', food: false, build: B.frog, count: 5, habitat: 'surface', speed: 0.05, article: 'a' },
};

const protoCache = {};
function proto(id) {
  if (!protoCache[id]) protoCache[id] = SPECIES[id].build();
  return protoCache[id];
}
function cloneProto(id) {
  const p = proto(id);
  const obj = p.obj.clone(true);
  // userData arrays reference the proto's children: remap by name-free index walk
  const map = new Map(); const a = [], b = [];
  p.obj.traverse(o => a.push(o)); obj.traverse(o => b.push(o));
  a.forEach((o, i) => map.set(o, b[i]));
  const remap = (ud, out) => { for (const k in ud) { const v = ud[k]; out[k] = Array.isArray(v) ? v.map(x => map.get(x) || x) : (v && v.isObject3D ? map.get(v) : v); } };
  b.forEach((o, i) => { o.userData = {}; remap(a[i].userData, o.userData); });
  // per-instance swim uniforms (shader animated) need their own material copy
  if (obj.userData.swimMat) {
    const src = obj.userData.swimMat, mat = src.clone(); mat.onBeforeCompile = src.onBeforeCompile; mat.customProgramCacheKey = src.customProgramCacheKey;
    mat.userData = { u: { uSw: { value: Math.random() * 10 }, uAmp: { value: src.userData.u.uAmp.value } }, wave: src.userData.wave };
    const ob = src.onBeforeCompile;
    mat.onBeforeCompile = (sh) => { ob(sh); Object.assign(sh.uniforms, mat.userData.u); };
    obj.traverse(o => { if (o.material === src) o.material = mat; });
    obj.userData.swimMat = mat;
  }
  if (obj.userData.wormMat) {
    const src = obj.userData.wormMat, mat = src.clone(); mat.customProgramCacheKey = src.customProgramCacheKey;
    mat.userData = { wig: { uWig: { value: 1 }, uWph: { value: Math.random() * 10 } } };
    const base = src.onBeforeCompile;
    mat.onBeforeCompile = (sh) => { base(sh); Object.assign(sh.uniforms, mat.userData.wig); };
    obj.traverse(o => { if (o.material === src) o.material = mat; });
    obj.userData.wormMat = mat;
  }
  obj.traverse(o => { if (o.isMesh) { o.castShadow = p.len > 0.05; o.receiveShadow = false; } });
  return { obj, hit: p.hit, len: p.len };
}
export function buildSpecies(id) { return cloneProto(id); }

// ------------------------------------------------------------------ live creatures
let UID = 1;
export class Critter {
  constructor(id, world) {
    this.uid = UID++;
    this.id = id; this.sp = SPECIES[id]; this.world = world;
    const c = cloneProto(id);
    this.obj = c.obj; this.hitLocal = c.hit; this.len = c.len;
    this.pos = this.obj.position; this.vel = new THREE.Vector3(); this.heading = Math.random() * Math.PI * 2; this.pitch = 0;
    this.t = Math.random() * 100; this.alive = true; this.state = 'idle'; this.timer = 0; this.target = new THREE.Vector3();
    this.fleeT = 0; this.hitsWorld = []; this.radius = Math.max(0.004, this.hitLocal.reduce((m, h) => Math.max(m, h[3]), 0));
  }
  place(p) { this.pos.copy(p); this.home = p.clone(); this.target.copy(p); }
  /** world-space hit spheres */
  hits() {
    this.obj.updateMatrixWorld();
    const m = this.obj.matrixWorld, s = this.obj.scale.x;
    const ud = this.obj.userData, sw = ud.swimMat, wv = sw && sw.userData.wave, wm = ud.wormMat && ud.wormMat.userData.wig;
    for (let i = 0; i < this.hitLocal.length; i++) {
      const h = this.hitLocal[i];
      const o = this.hitsWorld[i] || (this.hitsWorld[i] = { c: new THREE.Vector3(), r: 0 });
      let x = h[0], y = h[1];
      if (h[4]) {      // rides an animated part (neck, tail, claw)
        const [k, j] = h[4].split('.'), part = j === undefined ? ud[k] : ud[k][+j];
        o.c.set(x, y, h[2]).applyMatrix4(part.matrixWorld); o.r = h[3] * s; continue;
      }
      if (wv) { const u = Math.min(1, Math.max(0, (wv.z1 - h[2]) / (wv.z1 - wv.z0))); x += Math.sin(h[2] * wv.k - sw.userData.u.uSw.value) * sw.userData.u.uAmp.value * u * u * (wv.z1 - wv.z0); }
      if (wm) { x += Math.sin(h[2] * 95 + wm.uWph.value) * 0.012 * wm.uWig.value; y += Math.sin(h[2] * 60 + wm.uWph.value * 0.7) * 0.003 * wm.uWig.value; }
      o.c.set(x, y, h[2]).applyMatrix4(m); o.r = h[3] * s;
    }
    return this.hitsWorld;
  }
}

export class Critters {
  constructor(scene, world) {
    this.scene = scene; this.world = world; this.list = []; this.group = new THREE.Group(); scene.add(this.group);
    for (const id in SPECIES) for (let i = 0; i < SPECIES[id].count; i++) this.spawn(id);
    this.respawnT = 0;
  }
  spawn(id, near = null) {
    const c = new Critter(id, this.world);
    const p = this.spot(id, near);
    if (id === 'rainbow') { // schools: join an existing school leader if any
      const leader = this.list.find(o => o.id === 'rainbow' && o.leader && o.alive && (o.school || 0) < 12);
      if (leader) { c.follow = leader; leader.school = (leader.school || 0) + 1; p.copy(leader.pos).add(new THREE.Vector3((Math.random() - .5) * .5, (Math.random() - .5) * .3, (Math.random() - .5) * .5)); }
      else c.leader = true;
    }
    c.place(p);
    if (id === 'rakali') { c.state = 'away'; c.timer = 10 + Math.random() * 40; c.obj.visible = false; }
    if (id === 'frog') { c.pos.y = WATER_Y - 0.012; }
    this.group.add(c.obj); this.list.push(c);
    return c;
  }
  spot(id, near) {
    const w = this.world, sp = SPECIES[id];
    for (let t = 0; t < 80; t++) {
      let p;
      if (sp.habitat === 'rock' && w.rockSpots.length) { const r = w.rockSpots[Math.floor(Math.random() * w.rockSpots.length)]; const a = Math.random() * 6.28; p = new THREE.Vector3(r.x + Math.cos(a) * (0.2 + Math.random() * 0.4), 0, r.z + Math.sin(a) * (0.2 + Math.random() * 0.4)); }
      else if ((sp.habitat === 'weed' || sp.habitat === 'weedSwim') && w.weedSpots.length) { const r = w.weedSpots[Math.floor(Math.random() * w.weedSpots.length)]; const a = Math.random() * 6.28, d = Math.random() * 2.2; p = new THREE.Vector3(r.x + Math.cos(a) * d, 0, r.z + Math.sin(a) * d); }
      else if (sp.habitat === 'log') { const logs = w.capsules.filter(c => c.log); const L = logs[Math.floor(Math.random() * logs.length)]; p = L.a.clone().lerp(L.b, Math.random()); p.x += (Math.random() - .5) * 1.2; p.z += (Math.random() - .5) * 1.2; }
      else if (sp.habitat === 'mud') { p = w.randomPoolPoint(0.5); const tries = 8; for (let k = 0; k < tries && Math.abs(p.z) < 7; k++) p = w.randomPoolPoint(0.5); }
      else if (sp.habitat === 'deep') p = w.randomPoolPoint(2.2);
      else if (sp.habitat === 'surface') p = w.randomPoolPoint(0.5);
      else p = w.randomPoolPoint(0.6);
      if (near && p.distanceTo(near) < 6) continue;
      const by = w.bedY(p.x, p.z);
      if (by > -0.35) continue;
      p.y = by;
      if (sp.habitat === 'weedSwim') p.y = by + 0.15 + Math.random() * 0.5;
      else if (sp.habitat === 'school') p.y = Math.min(-0.4, by + 0.6 + Math.random() * 1.2);
      else if (sp.habitat === 'deep' || sp.habitat === 'log') p.y = by + 0.25 + Math.random() * 0.4;
      else if (sp.habitat === 'surface') p.y = WATER_Y - 0.012;
      else p.y = by + 0.005;
      // never inside a rock or log
      const R = this.world.resolve(p.clone(), 0.02, { surface: 0.005, reeds: false });
      if (R.hit && R.what !== 'bed') continue;
      return p;
    }
    return w.randomPoolPoint(1);
  }
  remove(c) {
    c.alive = false; this.group.remove(c.obj);
    const i = this.list.indexOf(c); if (i >= 0) this.list.splice(i, 1);
    if (c.follow) c.follow.school = Math.max(0, (c.follow.school || 1) - 1);
    if (c.leader) for (const o of this.list) if (o.follow === c) { o.follow = null; o.leader = true; break; }
  }

  update(dt, player) {
    const pp = player.pos;
    for (const c of this.list) this.think(c, dt, pp, player);
    // keep the creek stocked (out of sight of the player)
    this.respawnT -= dt;
    if (this.respawnT <= 0) {
      this.respawnT = 3;
      for (const id in SPECIES) {
        const n = this.list.reduce((k, c) => k + (c.id === id ? 1 : 0), 0);
        if (n < SPECIES[id].count) { this.spawn(id, pp); break; }
      }
    }
  }

  think(c, dt, pp, player) {
    const w = this.world, sp = c.sp; c.t += dt;
    if (c.lab) { c.obj.visible = true; this.animate(c, dt); return; }
    const dP = c.pos.distanceTo(pp);
    const scared = false;   // animals don't flee: easier to catch (and nothing bolts into the bank)
    let speed = sp.speed, wantY = null;
    const go = (x, y, z) => c.target.set(x, y, z);
    // far creatures do the minimum (performance), but are never frozen in odd poses
    const far = dP > 22; c.obj.visible = c.state !== 'away' && dP < 30;
    switch (sp.habitat) {
      case 'rock': case 'mud': case 'weed': case 'bed': {
        c.timer -= dt;
        if (c.timer <= 0 || c.pos.distanceTo(c.target) < 0.02) {
          c.timer = 2 + Math.random() * 6;
          const a = Math.random() * 6.28, d = sp.habitat === 'bed' ? 0.6 + Math.random() * 1.6 : 0.03 + Math.random() * 0.12;
          let tx = c.home.x + Math.cos(a) * d, tz = c.home.z + Math.sin(a) * d;
          if (sp.habitat === 'bed') { tx = c.pos.x + Math.cos(a) * d; tz = c.pos.z + Math.sin(a) * d; if (!w.inPool(tx, tz, 0.4)) { tx = c.home.x; tz = c.home.z; } }
          go(tx, 0, tz);
          c.resting = Math.random() < 0.45;
        }
        if (scared && sp.id !== 'caddis') { c.fleeT = 1.2; }
        if (c.fleeT > 0) { c.fleeT -= dt; TMPV.subVectors(c.pos, pp).setY(0).normalize(); if (!w.inPool(c.pos.x + TMPV.x * 0.5, c.pos.z + TMPV.z * 0.5, 0.4)) TMPV.set(-TMPV.z, 0, TMPV.x); if (!w.inPool(c.pos.x + TMPV.x * 0.5, c.pos.z + TMPV.z * 0.5, 0.4)) TMPV.multiplyScalar(-1); go(c.pos.x + TMPV.x, 0, c.pos.z + TMPV.z); speed *= c.id === 'yabby' ? 6 : 3; c.resting = false; }
        if (c.resting && c.fleeT <= 0) speed = 0;
        wantY = w.bedY(c.pos.x, c.pos.z) + (c.id === 'turtle' ? 0.035 : c.id === 'yabby' ? 0.012 : c.id === 'worm' ? 0.003 : 0.004);
        break;
      }
      case 'weedSwim': case 'school': case 'deep': case 'log': {
        c.timer -= dt;
        if (c.follow && c.follow.alive) {
          const L = c.follow; c.off ||= new THREE.Vector3((Math.random() - .5) * .8, (Math.random() - .5) * .4, (Math.random() - .5) * .8);
          go(L.pos.x + c.off.x, L.pos.y + c.off.y, L.pos.z + c.off.z);
          speed = sp.speed * (c.pos.distanceTo(c.target) > 0.4 ? 1.6 : 0.9);
        } else if (c.timer <= 0 || c.pos.distanceTo(c.target) < 0.15) {
          c.timer = 3 + Math.random() * 6;
          const R = sp.habitat === 'weedSwim' ? 0.8 : sp.habitat === 'school' ? 5 : sp.habitat === 'log' ? 1.5 : 6;
          let tx = c.home.x + (Math.random() - .5) * 2 * R, tz = c.home.z + (Math.random() - .5) * 2 * R;
          if (!w.inPool(tx, tz, 0.7)) { tx = c.home.x; tz = c.home.z; }
          const by = w.bedY(tx, tz);
          const ty = sp.habitat === 'weedSwim' ? by + 0.1 + Math.random() * 0.5 : sp.habitat === 'school' ? Math.min(-0.3, by + 0.5 + Math.random() * 1.5) : by + 0.2 + Math.random() * (sp.habitat === 'deep' ? 1.2 : 0.4);
          go(tx, Math.min(ty, -0.18), tz);
          c.resting = sp.habitat === 'log' && Math.random() < 0.5;
        }
        if (scared) { c.fleeT = 1.5; }
        if (c.fleeT > 0) { c.fleeT -= dt; TMPV.subVectors(c.pos, pp).normalize(); if (!w.inPool(c.pos.x + TMPV.x * 2, c.pos.z + TMPV.z * 2, 0.6)) TMPV.set(-TMPV.z, TMPV.y, TMPV.x); go(c.pos.x + TMPV.x * 2, Math.min(c.pos.y + TMPV.y, -0.15), c.pos.z + TMPV.z * 2); speed = sp.speed * 3.5; c.resting = false; }
        if (c.resting && c.fleeT <= 0) speed *= 0.05;
        break;
      }
      case 'surface': {
        c.timer -= dt;
        if (c.timer <= 0) { c.timer = 4 + Math.random() * 8; const a = Math.random() * 6.28; let tx = c.pos.x + Math.cos(a) * 0.4, tz = c.pos.z + Math.sin(a) * 0.4; if (!w.inPool(tx, tz, 0.3)) { tx = c.home.x; tz = c.home.z; } go(tx, WATER_Y - 0.012, tz); c.kick = 0.5; }
        if (scared) { c.fleeT = 1; c.kick = 0.6; TMPV.subVectors(c.pos, pp).setY(0).normalize(); if (!w.inPool(c.pos.x + TMPV.x * 0.6, c.pos.z + TMPV.z * 0.6, 0.3)) TMPV.multiplyScalar(-1); go(c.pos.x + TMPV.x * 0.6, WATER_Y - 0.012, c.pos.z + TMPV.z * 0.6); }
        c.kick = Math.max(0, (c.kick || 0) - dt);
        speed = c.kick > 0 ? 0.25 : 0.0;
        wantY = WATER_Y - 0.012;
        break;
      }
      case 'diver': { // the rakali: visits from the bank, dives for its own yabbies, then leaves
        c.timer -= dt;
        if (c.state === 'away') { if (c.timer <= 0) { c.state = 'swim'; c.timer = 25 + Math.random() * 20; const p = w.randomPoolPoint(1); c.pos.set(p.x, WATER_Y - 0.03, p.z); c.home = c.pos.clone(); c.obj.visible = true; go(p.x, p.y + 0.1, p.z); } return; }
        if (c.timer <= 0) { c.state = 'away'; c.timer = 30 + Math.random() * 60; c.obj.visible = false; c.pos.set(999, -50, 999); return; }
        if (c.pos.distanceTo(c.target) < 0.2) { const p = w.randomPoolPoint(0.8); const up = Math.random() < 0.4; go(p.x, up ? WATER_Y - 0.03 : p.y + 0.08, p.z); }
        if (scared) { TMPV.subVectors(c.pos, pp).normalize(); go(c.pos.x + TMPV.x * 2, c.pos.y, c.pos.z + TMPV.z * 2); }
        break;
      }
    }
    // steering
    TMPV.subVectors(c.target, c.pos);
    const dist = TMPV.length();
    const step = Math.min(dist, speed * dt);
    if (dist > 1e-4 && step > 0) {
      const desiredH = Math.atan2(TMPV.x, TMPV.z);
      let dh = desiredH - c.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      const turnRate = c.len < 0.05 ? 6 : c.len < 0.2 ? 4 : 1.6;
      c.heading += THREE.MathUtils.clamp(dh, -turnRate * dt, turnRate * dt);
      const fwd = Math.cos(dh) > 0.3 ? 1 : 0.35;
      const hor = Math.hypot(TMPV.x, TMPV.z);
      c.pos.x += Math.sin(c.heading) * step * fwd; c.pos.z += Math.cos(c.heading) * step * fwd;
      if (wantY === null) { c.pos.y += THREE.MathUtils.clamp(TMPV.y, -step, step); c.pitch += (THREE.MathUtils.clamp(-Math.atan2(TMPV.y, hor + 1e-4), -0.5, 0.5) - c.pitch) * Math.min(1, dt * 3); }
      c.moving = step / dt;
    } else c.moving = 0;
    if (wantY !== null) {
      c.pos.y = wantY;
      if (sp.habitat !== 'surface') {
        const R = w.resolve(TMPV2.copy(c.pos).setY(wantY + c.radius), c.radius, { reeds: false });
        if (R.hit && R.what !== 'bed') { c.pos.x = TMPV2.x; c.pos.z = TMPV2.z; c.timer = Math.min(c.timer, 0.3); c.pos.y = w.bedY(c.pos.x, c.pos.z) + (wantY - w.bedY(c.pos.x, c.pos.z)); }
      }
      // sit flat on the riverbed slope
      if (!far && sp.habitat !== 'surface') { const n = w.terrain.normal(c.pos.x, c.pos.z, TMPV2); c.pitch = Math.atan2(-(n.x * Math.sin(c.heading) + n.z * Math.cos(c.heading)), n.y) * -1; }
      else c.pitch = 0;
    } else {
      // free swimmers: never through the bed, rocks or logs, never out of the water
      const R = w.resolve(c.pos, Math.max(0.01, this.bodyR(c)), { surface: c.id === 'rakali' ? 0.02 : 0.03, reeds: false });
      if (R.hit && R.depth > 0.001) c.timer = Math.min(c.timer, 0.2);
      if (c.len > 0.15 && !far) {          // long bodies: every hit sphere stays out of the bed, rocks, logs and air
        c.obj.rotation.set(c.pitch, c.heading, 0, 'YXZ');
        for (let pass = 0; pass < 2; pass++) for (const h of c.hits()) {
          if (h.r < 0.012) continue;
          TMPV2.copy(h.c); const R2 = w.resolve(TMPV2, h.r, { surface: c.id === 'rakali' ? -0.01 : h.r + 0.005, reeds: false });
          if (R2.hit || TMPV2.y !== h.c.y) { c.pos.add(TMPV2.sub(h.c)); c.obj.updateMatrixWorld(); c.timer = Math.min(c.timer, 0.3); }
        }
      }
    }
    c.obj.rotation.set(c.pitch, c.heading, 0, 'YXZ');
    if (!far) this.animate(c, dt);
  }
  bodyR(c) { return Math.min(0.06, c.radius); }

  animate(c, dt) {
    const u = c.obj.userData, t = c.t, mv = c.moving || 0;
    if (u.swimMat) { const k = u.swimMat.userData.u; k.uSw.value += dt * (3 + mv / Math.max(0.02, c.len) * 4); }
    if (u.wag) for (const f of u.wag) f.rotation.y = Math.PI / 2 + Math.sin(t * 8) * 0.06;
    if (u.flap) for (const f of u.flap) f.rotation.z = (f.position.x > 0 ? -0.4 : 0.4) + Math.sin(t * 6 + f.position.x * 40) * 0.3;
    if (u.wormMat) u.wormMat.userData.wig.uWph.value += dt * (2 + mv * 200);
    if (u.legs) u.legs.forEach((l, i) => { l.rotation.y = Math.sin(t * (mv > 0 ? 14 : 2) + i * 1.7) * (mv > 0 ? 0.35 : 0.06); });
    if (u.claws) u.claws.forEach((a, i) => { a.rotation.y = Math.sin(t * 0.8 + i) * 0.15; if (a.userData.f) a.userData.f.rotation.y = Math.max(0, Math.sin(t * 1.3 + i * 2)) * 0.4 * (i ? -1 : 1); });
    if (u.abd) u.abd.rotation.x = c.fleeT > 0 ? Math.sin(t * 25) * 0.5 : Math.sin(t * 0.7) * 0.04;
    if (u.gills) u.gills.forEach((g, i) => { g.rotation.z = Math.sin(t * 12 + i * 0.8) * 0.4; });
    if (u.neck) { u.neck.rotation.y = Math.sin(t * 0.3) * 0.5; u.neck.rotation.x = Math.sin(t * 0.21) * 0.25; }
    if (u.flippers) u.flippers.forEach((l, i) => { l.rotation.y = Math.sin(t * (mv > 0.02 ? 3 : 0.6) + (i % 2) * Math.PI + (i > 1 ? Math.PI / 2 : 0)) * (mv > 0.02 ? 0.5 : 0.1); });
    if (u.tail) u.tail.rotation.y = Math.sin(t * 6) * 0.25;
    if (u.feet) u.feet.forEach((f, i) => { f.position.y = -0.03 + Math.sin(t * 9 + i * 1.6) * 0.008; });
  }

  /** first creature whose hit spheres touch sphere (p, r). Returns {critter, dist} or null */
  biteTest(p, r, exclude = null) {
    let best = null, bd = Infinity;
    for (const c of this.list) {
      if (!c.alive || !c.obj.visible || c === exclude) continue;
      if (c.pos.distanceToSquared(p) > (c.len + r + 0.2) ** 2) continue;
      for (const h of c.hits()) {
        const d = h.c.distanceTo(p) - h.r - r;
        if (d < 0 && d < bd) { bd = d; best = c; }
      }
    }
    return best ? { critter: best, dist: bd } : null;
  }
}
