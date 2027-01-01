// Chapter 1, acts 2 and 3: the 4th-floor corridor, four floors of stairwell, and the ground-floor lobby.
import * as THREE from 'three';
import { mat, solid, paint } from '../tex.js';
import * as B from '../build.js';
import { wall, distXZ, clamp, phase, smooth } from './common.js';
import { faller, toppler, mover, zone, pit, hitMesh, decal, clutter, ceilingLight } from './kit.js';
import { hash } from '../fx.js';

const CZ0 = 6.6, CZ1 = 9.4, CX1 = 40.2;          // corridor
const SX0 = 40.2, SX1 = 45.8, SZ0 = 1.6, SZ1 = 9.6; // stairwell
const GY = -12;                                     // ground floor
const LX0 = 45.8, LX1 = 76, LZ0 = -4, LZ1 = 20;     // lobby

export function buildCorridor(W) {
  const R = W.root, H = 2.7;
  const carpet = mat('fabric', { color: 0x6a2c2a }), paper = mat('wallpaper'), trimM = solid(0xf1efe9, 0.45);
  B.plane(12, CZ0, CX1, CZ1, 0, carpet, R); B.plane(12, CZ0, CX1, CZ1, H, mat('ceilingTile'), R, false);
  W.surf(12, CZ0, CX1, CZ1, 'carpet');
  wall(W, 12, CZ0, 26, CZ0, { m: paper, t: 0.14 }); wall(W, 27.4, CZ0, CX1, CZ0, { m: paper, t: 0.14 });
  wall(W, 12, CZ1, CX1, CZ1, { m: paper, t: 0.14 });
  B.boxMM(12, 0, CZ0 - 0.3, 12.1, H, 7.55, paper, R); B.boxMM(12, 0, 8.45, 12.1, H, CZ1 + 0.3, paper, R);
  for (const z of [CZ0 + 0.08, CZ1 - 0.08]) B.boxMM(12, 0, z - 0.01, CX1, 0.1, z + 0.01, trimM, R, { cast: false });
  // neighbours' doors
  let k = 0; for (const x of [15, 22, 31, 36]) for (const side of [-1, 1]) { if (x === 31 && side < 0) continue; const z = side < 0 ? CZ0 + 0.07 : CZ1 - 0.07; B.door(R, x, z, side < 0 ? 0 : Math.PI, { color: [0x5a4030, 0x3a3028, 0x6a5240][k++ % 3], frame: true }); const n = paint(64, 32, g => { g.fillStyle = '#c8a860'; g.fillRect(0, 0, 64, 32); g.fillStyle = '#222'; g.font = 'bold 20px Georgia'; g.textAlign = 'center'; g.fillText('4' + String.fromCharCode(65 + k), 32, 23); }); const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.06), new THREE.MeshStandardMaterial({ map: n, metalness: 0.8, roughness: 0.3 })); pl.position.set(x, 1.6, z + side * -0.06); pl.rotation.y = side < 0 ? 0 : Math.PI; R.add(pl); }
  for (let x = 14; x < CX1; x += 4.5) { clutter(W, x + 1, 0.4, CZ1 - 0.1, 'switch', Math.PI).position.y = 1.2; }
  B.picture(R, 18.5, 1.6, CZ1 - 0.09, Math.PI, 0.8, 0.55, 3); B.picture(R, 33.5, 1.6, CZ0 + 0.09, 0, 0.8, 0.55, 0);
  clutter(W, 21.4, 0, CZ1 - 0.3, 'shoes', 0.2); clutter(W, 35.3, 0, CZ0 + 0.3, 'bag', 0.5); clutter(W, 15.6, 0, CZ1 - 0.35, 'box');
  decal(W, 25, 0.004, 8, 2.2, 1.4, { opacity: 0.7 }); decal(W, 33, 0.004, 7.6, 1.8, 1.2, { opacity: 0.6 });
  // lights: some flicker
  for (let x = 14; x < CX1; x += 4) ceilingLight(W, x, H, 8, { intensity: 5, size: [0.5, 0.5], flicker: x === 30 || x === 34 ? (T => hash(Math.floor(T * 12) + x) > 0.25 ? 1 : 0.1) : null });
  B.box(0.4, 0.25, 0.04, B.emissive(0x20ff60, 1.5), 39.6, 2.35, 8, R).rotation.y = Math.PI / 2;

  // c1 — glass light fixture drops out of the ceiling
  const fix = B.group(R, 0, 0, 0, 'fixture'); B.cyl(0.25, 0.3, 0.12, solid(0xf4f0e6, 0.2, 0, { emissive: 0xffeacc, emissiveIntensity: 1.2, transparent: true, opacity: 0.9 }), 0, 0.06, 0, fix, 20); B.cyl(0.03, 0.03, 0.3, B.M.darkMetal, 0, 0.27, 0, fix, 6);
  faller(W, { id: 'c_fix', name: 'Light fixture', info: 'Hanging by one wire. The ceiling around it is cracked.', obj: fix, x: 17, y: H - 0.42, z: 8, trigger: P => P.x > 15.8 && P.x < 19 && P.y < 1, aim: [15.8, CZ0 + 0.4, 18.4, CZ1 - 0.4], delay: 0.15, cause: 'Hit by a falling light fixture', landS: 'glass', landS2: 'thud', debris: { n: 24, size: 0.05, mat: solid(0xf4f0e6, 0.1, 0, { transparent: true, opacity: 0.8 }) } });
  // c2 — radiator steam valve bursts across the corridor
  clutter(W, 20, 0, CZ0 + 0.15, 'radiator');
  zone(W, { id: 'c_steam', name: 'Radiator valve', info: 'The old steam valve blows every five seconds. Scalding — wait for it to stop.', rect: [19.2, CZ0, 20.8, 8.4], live: T => phase(T, 5, 0.6) < 0.3, maxY: 2, fx: 'steam', fxAt: { x: 20, y: 0.6, z: CZ0 + 0.3 }, steamH: 1.2, steamW: 0.9, cause: 'Scalded by a burst steam valve', period: [5, 4.4], floorY: 0 });
  // c3 — the neighbour's wardrobe on a dolly tips across the corridor
  const wd = B.group(R, 24, 0, CZ1 - 0.1, 'wardrobe'); wd.rotation.y = Math.PI; const tip = B.group(wd, 0, 0, 0, 'tip');
  const wb = B.box(1.0, 2.05, 0.55, mat('wood', { color: 0x6a4a30 }), 0, 1.06, -0.3, tip); B.box(0.004, 1.9, 0.01, B.M.black, 0, 1.06, -0.0, tip);
  B.box(1.1, 0.06, 0.6, B.M.darkMetal, 0, 0.03, -0.3, wd);
  wd.position.z = CZ1 - 0.1 - 0.55;
  toppler(W, { id: 'c_wd', name: 'Wardrobe on a dolly', info: 'Your neighbour is moving out. It\'s standing on a dolly with one wheel off the edge.', obj: wd, trigger: P => P.x > 22.3 && P.x < 25.7, delay: 0.35, fall: 0.8, cause: 'Crushed by a falling wardrobe' });
  // c4 — the elevator: doors open on an empty shaft
  const shaft = B.group(R, 26.7, 0, CZ0, 'elev');
  B.boxMM(25.85, 0, -0.05, 26.0, 2.3, 0.08, B.M.steel, shaft); B.boxMM(27.4, 0, -0.05, 27.55, 2.3, 0.08, B.M.steel, shaft);
  const dl = B.box(0.7, 2.15, 0.04, B.M.steel, -0.35, 1.075, 0.02, shaft), dr = B.box(0.7, 2.15, 0.04, B.M.steel, 0.35, 1.075, 0.02, shaft);
  [dl, dr].forEach(d => { d.position.x += 0; }); dl.parent.remove(dl); dr.parent.remove(dr); shaft.add(dl, dr); dl.position.set(-0.35, 1.075, 0.02); dr.position.set(0.35, 1.075, 0.02);
  const btn = B.box(0.08, 0.14, 0.02, B.emissive(0xffb040, 1), 0.95, 1.2, 0.08, shaft);
  const oos = paint(256, 128, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#c0281c'; g.font = 'bold 34px Helvetica'; g.textAlign = 'center'; g.fillText('OUT OF ORDER', 128, 60); g.fillStyle = '#333'; g.font = '20px Helvetica'; g.fillText('do not use', 128, 95); });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.2), new THREE.MeshStandardMaterial({ map: oos })); sign.position.set(26.7, 0.15, CZ0 + 0.3); sign.rotation.x = -Math.PI / 2; sign.rotation.z = 0.4; R.add(sign); // fallen off the doors
  // the shaft itself: dark, cables, deep
  B.boxMM(25.9, -16, 4.4, 27.5, 3, 4.5, mat('concrete', { color: 0x4a4846 }), R); B.boxMM(25.8, -16, 4.4, 25.9, 3, CZ0, mat('concrete', { color: 0x4a4846 }), R); B.boxMM(27.5, -16, 4.4, 27.6, 3, CZ0, mat('concrete', { color: 0x4a4846 }), R);
  for (const x of [26.4, 27.0]) B.cyl(0.012, 0.012, 19, B.M.darkMetal, x, -6.5, 5.3, R, 5);
  const doorOpen = c => clamp((c.T - c.ev('elev') - 0.3) / 1.2, 0, 1);
  W.hazard({ id: 'elev', name: 'Elevator', info: 'The "out of order" sign fell off. The car is stuck in the basement — the doors open onto a 16 m drop.', at: new THREE.Vector3(26.7, 1.2, CZ0), trigger: P => Math.abs(P.x - 26.7) < 2.2 && P.z < 8.2, range: 40,
    pose(o, c) { const f = smooth(doorOpen(c)); dl.position.x = -0.35 - f * 0.68; dr.position.x = 0.35 + f * 0.68; btn.material.emissiveIntensity = c.ev('elev') <= c.T ? 3 : 0.6; },
    colliders(c) { return doorOpen(c) < 0.6 ? [[26, 0, CZ0 - 0.1, 27.4, 2.3, CZ0 + 0.06]] : []; },
    cues: [{ t: c => c.ev('elev') + 0.2, s: 'ui', pos: { x: 26.7, y: 1.2, z: CZ0 }, gain: 1.5 }, { t: c => c.ev('elev') + 0.3, s: 'door', pos: { x: 26.7, y: 1.2, z: CZ0 }, gain: 0.8 }] });
  pit(W, { id: 'elevShaft', name: 'Elevator shaft', info: 'A 16-metre drop.', rect: [26.0, 4.5, 27.4, CZ0 - 0.02], floor: -16, cause: 'Fell down the elevator shaft', m: 0.05 });
  // c5 — broken wall sconce dangling into a puddle: the whole corridor floor goes live
  const pud = new THREE.Mesh(new THREE.PlaneGeometry(3.2, CZ1 - CZ0 - 0.1), new THREE.MeshPhysicalMaterial({ color: 0x1a1410, roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.55 })); pud.rotation.x = -Math.PI / 2; pud.position.set(30.4, 0.006, 8); R.add(pud);
  const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(31.3, 1.9, CZ1 - 0.08), new THREE.Vector3(31.25, 1.0, CZ1 - 0.15), new THREE.Vector3(31.1, 0.3, CZ1 - 0.4), new THREE.Vector3(30.9, 0.01, CZ1 - 0.7)]), 12, 0.006, 4), solid(0x111111, 0.5)); R.add(wire);
  W.surf(28.8, CZ0, 32, CZ1, 'wet');
  zone(W, { id: 'c_puddle', name: 'Live puddle', info: 'A wall lamp was ripped out — the wires are in the water. It arcs every four seconds. Cross while it\'s quiet.', rect: [28.8, CZ0, 32, CZ1], live: T => phase(T, 4, 0.3) < 0.4, fxAt: { x: 30.9, y: 0.05, z: CZ1 - 0.7 }, cause: 'Electrocuted in a flooded corridor', period: [4, 3.7] });
  // c6 — the air duct collapses
  const duct = B.group(R, 0, 0, 0, 'duct'); B.box(2.2, 0.4, 0.6, B.M.steel, 0, 0.2, 0, duct); for (let i = -1; i <= 1; i++) B.box(0.04, 0.42, 0.62, solid(0x888888, 0.4, 0.8), i * 0.7, 0.2, 0, duct);
  faller(W, { id: 'c_duct', name: 'Air duct', info: 'The hangers on the ventilation duct are rusted through.', obj: duct, x: 34.5, y: H - 0.45, z: 8.0, trigger: P => P.x > 33 && P.x < 36.5, aim: [33.6, CZ0 + 0.5, 35.6, CZ1 - 0.5], delay: 0.2, cause: 'Crushed by a collapsing air duct', landS: 'crash_metal', shadow: 2.4, restRot: [0.05, 0.4, 0.15] });
  // fire door into the stairwell
  B.door(R, CX1, 8, -Math.PI / 2, { color: 0x8a2a20, open: -1.3, name: 'fdoor' });
}

export function buildStairwell(W) {
  const R = W.root; const conc = mat('concrete', { color: 0xb0aca4 }), paint2 = mat('plaster', { color: 0xd8d8c8 }), rail = solid(0x2a4a7a, 0.5, 0.5);
  const floors = [0, -3, -6, -9, -12];
  // shaft walls
  const wm = { m: paint2, t: 0.2, h: 15.5, y0: -12.5 };
  wall(W, SX0, SZ0, SX0, SZ1, { ...wm, holes: [{ a: CZ0, b: CZ1, y0: 0, y1: 2.2, open: true }] });
  wall(W, SX1, SZ0, SX1, SZ1, { ...wm, holes: [{ a: CZ0, b: CZ1, y0: GY, y1: GY + 2.3, open: true }] });
  wall(W, SX0, SZ0, SX1, SZ0, wm); wall(W, SX0, SZ1, SX1, SZ1, wm);
  B.plane(SX0, SZ0, SX1, SZ1, 2.9, conc, R, false);
  // landings + flights for each floor
  const RISE = 0.15, N = 10, RUN = 0.32;
  const stepBox = (x0, x1, za, zb, ytop) => { B.boxMM(x0, ytop - 0.25, Math.min(za, zb), x1, ytop, Math.max(za, zb), conc, R); W.col(x0, ytop - 0.6, Math.min(za, zb), x1, ytop, Math.max(za, zb)); };
  floors.forEach((yf, i) => {
    // floor landing (z 6.4..9.6)
    B.boxMM(SX0, yf - 0.3, 6.4, SX1, yf, SZ1, conc, R); W.col(SX0, yf - 0.6, 6.4, SX1, yf, SZ1);
    B.boxMM(SX0 + 0.2, yf + 0.003, 6.6, SX1 - 0.2, yf + 0.005, SZ1 - 0.2, solid(0x8a8478, 0.9), R, { cast: false });
    const nm = paint(128, 128, g => { g.fillStyle = '#e8e4d8'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#1a3a6a'; g.font = 'bold 84px Helvetica'; g.textAlign = 'center'; g.fillText(i === 4 ? 'G' : String(4 - i), 64, 96); });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshStandardMaterial({ map: nm })); pl.position.set(SX0 + 0.12, yf + 1.6, 9.0); pl.rotation.y = Math.PI / 2; R.add(pl);
    ceilingLight(W, 43, yf + 2.9, 8, { intensity: i === 2 ? 0 : 6, size: [0.4, 0.4], flicker: i === 1 ? (T => hash(Math.floor(T * 9)) > 0.3 ? 1 : 0.05) : null });
    if (i === 4) return;
    // flight 1: east half, descending north from yf to yf-1.5
    for (let s = 0; s < N; s++) stepBox(43.05, SX1, 6.4 - s * RUN, 6.4 - (s + 1) * RUN, yf - RISE * (s + 1));
    // mid landing
    B.boxMM(SX0, yf - 1.5 - 0.3, SZ0, SX1, yf - 1.5, 3.2, conc, R); W.col(SX0, yf - 1.5 - 0.6, SZ0, SX1, yf - 1.5, 3.2);
    ceilingLight(W, 43, yf - 1.5 + 2.9, 2.4, { intensity: 4, size: [0.3, 0.3] });
    // flight 2: west half, descending south to the next floor (gap in the last flight: steps 3..6 are gone)
    for (let s = 0; s < N; s++) { if (i === 3 && s >= 3 && s <= 6) continue; stepBox(SX0, 42.95, 3.2 + s * RUN, 3.2 + (s + 1) * RUN, yf - 1.5 - RISE * (s + 1)); }
    // divider wall and handrails
    B.boxMM(42.95, yf - 3, 3.2, 43.05, yf + 1.1, 6.4, paint2, R); W.col(42.95, yf - 3, 3.2, 43.05, yf + 1.1, 6.4);
    for (const x of [43.1, 42.9]) B.cyl(0.025, 0.025, 3.5, rail, x, yf - 0.75 + 0.9, 4.8, R, 8).rotation.x = (x > 43 ? -1 : 1) * Math.atan2(1.5, 3.2) + Math.PI / 2;
  });
  W.surf(SX0, SZ0, SX1, SZ1, 'concrete');
  // the basement under the broken flight
  B.boxMM(SX0, -17.5, SZ0, 42.95, -17.2, 9.6, conc, R);
  pit(W, { id: 's_gap', name: 'Collapsed stairs', info: 'Four steps have fallen into the basement. Run and jump the gap.', rect: [SX0, 3.2 + 3 * 0.32, 42.95, 3.2 + 7 * 0.32], floor: -17.2, top: -11.2, cause: 'Fell through the collapsed stairs', m: 0 });
  // s1 — a loose chunk of concrete drops on the 3rd floor landing
  const chunk = B.group(R, 0, 0, 0, 'chunk'); const ch = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), mat('concrete', { color: 0x9a968e })); ch.scale.set(1.2, 0.6, 0.9); ch.position.y = 0.25; ch.castShadow = true; chunk.add(ch);
  faller(W, { id: 's_chunk', name: 'Cracked ceiling', info: 'A slab of ceiling concrete is hanging by its rebar.', obj: chunk, x: 44.2, y: -3 + 2.6, z: 8, ground: -3, trigger: P => P.y < -2.5 && P.y > -3.5 && P.z > 6.4, aim: [41, 6.8, 45.3, 9.2], delay: 0.2, cause: 'Hit by falling concrete', landS: 'thud', debris: { n: 30, size: 0.06, mat: solid(0x9a968e, 0.9) } });
  // s2 — the hot-water riser bursts on the 2nd-floor mid landing
  zone(W, { id: 's_steam', name: 'Burst pipe', info: 'The hot-water riser blew a joint. It vents in bursts — time the gap.', rect: [SX0, SZ0, SX1, 3.2], live: T => phase(T, 4.5, 1.2) < 0.32, minY: -8, maxY: -5.5, fx: 'steam', fxAt: { x: 44.8, y: -7.2, z: 2.2 }, steamH: 2, steamW: 1.2, cause: 'Scalded by a burst hot-water pipe', period: [4.5, 3.3], floorY: -7.5 });
  // s3 — a delivery dolly stacked with water jugs bounces down the 2nd-floor flight
  const dolly = B.group(R, 0, 0, 0, 'dolly'); B.box(0.5, 1.3, 0.05, B.M.darkMetal, 0, 0.7, -0.25, dolly); for (let j = 0; j < 3; j++) B.cyl(0.14, 0.14, 0.42, solid(0x6aa0d0, 0.05, 0, { transparent: true, opacity: 0.75 }), 0, 0.24 + j * 0.43, 0, dolly, 14);
  const D0 = -6, DP = 7;
  mover(W, { id: 's_dolly', name: 'Runaway dolly', info: 'The water delivery guy keeps losing his dolly down this flight. Every seven seconds.', obj: dolly, at: new THREE.Vector3(44.4, -6.5, 4.8),
    path: T => { const p = phase(T, DP, 0.5); const t = p * DP; if (t > 1.6) return { x: 44.4, y: D0 - 1.5, z: 2.4, hide: true }; const f = t / 1.6; return { x: 44.4, y: D0 - f * 1.5 + Math.abs(Math.sin(f * 30)) * 0.08, z: 6.4 - f * 3.2, rx: -0.4 + Math.sin(f * 30) * 0.1 }; },
    danger: T => phase(T, DP, 0.5) * DP < 1.6, cause: 'Knocked down the stairs by a runaway dolly', cues: [{ every: DP, at: DP - 0.5 * DP + 0.0, s: 'crash_metal', pos: { x: 44.4, y: -7, z: 3 }, gain: 0.5 }], reach: 3 });
  // s4 — ground floor landing: flooded, with an extension cord in it
  const pud = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.8), new THREE.MeshPhysicalMaterial({ color: 0x1a1612, roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.55 })); pud.rotation.x = -Math.PI / 2; pud.position.set(43, GY + 0.008, 8); R.add(pud);
  W.surf(SX0, 6.4, SX1, SZ1, 'concrete');
  zone(W, { id: 's_flood', name: 'Flooded landing', info: 'The janitor\'s extension cord is lying in the water. It shorts out on and off.', rect: [SX0 + 0.2, 6.6, SX1 - 0.2, 9.4], live: T => phase(T, 5, 2.1) < 0.36, minY: GY - 1, maxY: GY + 0.3, fxAt: { x: 41.2, y: GY + 0.05, z: 7.4 }, cause: 'Electrocuted on the flooded ground floor', period: [5, 2.9] });
  B.cyl(0.006, 0.006, 3, solid(0xe8a020, 0.5), 41.5, GY + 0.02, 8.4, R, 4).rotation.set(Math.PI / 2, 0, 0.5);
}

export function buildLobby(W) {
  const R = W.root, Y = GY, HH = 5.5;
  const marble = mat('marble'), stone = mat('plaster', { color: 0xe4ddd0 });
  B.plane(LX0, LZ0, LX1, LZ1, Y, marble, R); W.surf(LX0, LZ0, LX1, LZ1, 'tile');
  B.plane(LX0, LZ0, LX1, LZ1, Y + HH, mat('plaster', { color: 0xf2efe8 }), R, false);
  const wm = { m: stone, t: 0.3, h: HH, y0: Y };
  wall(W, LX0, LZ0, LX1, LZ0, wm); wall(W, LX0, LZ1, LX1, LZ1, { ...wm, holes: [{ a: 62, b: 74, y0: Y + 0.6, y1: Y + 4.6 }] });
  wall(W, LX1, LZ0, LX1, LZ1, { ...wm, holes: [{ a: 6, b: 10, y0: Y, y1: Y + 3 }] });
  // west wall is the stairwell's east wall; close the rest
  wall(W, SX1 + 0.1, LZ0, SX1 + 0.1, SZ0, wm); wall(W, SX1 + 0.1, SZ1, SX1 + 0.1, LZ1, wm);
  // street windows (south) with daylight behind
  const glassM = B.M.glass; const gl = new THREE.Mesh(new THREE.PlaneGeometry(12, 4), glassM); gl.position.set(68, Y + 2.6, LZ1); R.add(gl);
  const out = new THREE.Mesh(new THREE.PlaneGeometry(60, 20), new THREE.MeshBasicMaterial({ color: 0xdfe8ee })); out.position.set(68, Y + 6, LZ1 + 8); out.rotation.y = Math.PI; R.add(out);
  const out2 = out.clone(); out2.position.set(LX1 + 10, Y + 6, 8); out2.rotation.y = -Math.PI / 2; R.add(out2);
  B.plane(LX1, 0, LX1 + 12, 16, Y, mat('sidewalk'), R);
  // columns, desk, mailboxes, plants, benches
  for (const [x, z] of [[54, 2], [54, 14], [64, 2], [64, 14]]) { B.cyl(0.35, 0.35, HH, mat('marble', { color: 0xd8d0c4 }), x, Y + HH / 2, z, R, 24); W.col(x - 0.35, Y, z - 0.35, x + 0.35, Y + HH, z + 0.35); }
  B.boxMM(48, Y, -1, 52, Y + 1.1, 0.2, mat('wood', { color: 0x5a3a24 }), R); W.col(48, Y, -1, 52, Y + 1.1, 0.2); B.box(4.1, 0.05, 1.3, mat('granite'), 50, Y + 1.12, -0.4, R);
  clutter(W, 49.2, Y + 1.15, -0.4, 'laptop'); clutter(W, 50.6, Y + 1.15, -0.5, 'mug');
  clutter(W, 60, Y, LZ0 + 0.2, 'mailbox');
  for (const [x, z] of [[47, 18.6], [74.5, 18.6], [74.5, -2.6]]) B.plant(R, x, z, 1.8).position.y = Y;
  B.bench(R, 58, 18.8, Math.PI).position.y = Y; W.col(57.1, Y, 18.5, 58.9, Y + 0.9, 19.1);
  B.rug(R, 59, 8, 6, 4).position.y = Y + 0.006;
  // chandeliers + daylight
  const sunIn = new THREE.DirectionalLight(0xfff0dc, 2.2); sunIn.position.set(66, Y + 14, 34); sunIn.target.position.set(62, Y, 10); sunIn.castShadow = true; sunIn.shadow.mapSize.set(2048, 2048); Object.assign(sunIn.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 60 }); R.add(sunIn, sunIn.target);
  for (const [x, z] of [[50, 8], [70, 8]]) { const l = new THREE.PointLight(0xffe2b8, 30, 0, 1.8); l.position.set(x, Y + 4, z); R.add(l); }
  // l1 — the big chandelier
  const chand = B.group(R, 0, 0, 0, 'chand'); const brass = solid(0xb89a5a, 0.3, 1);
  B.cyl(0.6, 0.2, 0.5, brass, 0, 0.6, 0, chand, 16); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28; const arm = B.box(0.9, 0.04, 0.04, brass, Math.cos(a) * 0.45, 0.4, Math.sin(a) * 0.45, chand); arm.rotation.y = -a; B.sph(0.07, B.emissive(0xffe8c0, 3), Math.cos(a) * 0.88, 0.5, Math.sin(a) * 0.88, chand, 8).castShadow = false; for (let j = 0; j < 3; j++) { const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.04), solid(0xffffff, 0.02, 0, { transparent: true, opacity: 0.6, physical: true })); cr.position.set(Math.cos(a) * (0.5 + j * 0.15), 0.25 - j * 0.08, Math.sin(a) * (0.5 + j * 0.15)); chand.add(cr); } }
  B.cyl(0.015, 0.015, 1.4, brass, 0, 1.55, 0, chand, 6).userData.noHit = true;
  faller(W, { id: 'l_chand', name: 'Chandelier', info: 'Two hundred kilos of brass and crystal on a fraying cable.', obj: chand, x: 59, y: Y + HH - 2.3, z: 8, ground: Y, trigger: P => P.y < Y + 1 && P.x > 55 && P.x < 63 && P.z > 4 && P.z < 12, aim: [56, 5, 62, 11], delay: 0.35, cause: 'Crushed by the lobby chandelier', landS: 'glass', landS2: 'crash_metal', shadow: 2.8, restRot: [0.1, 0.2, 0.25], debris: { n: 40, size: 0.05, mat: solid(0xffffff, 0.02, 0, { transparent: true, opacity: 0.7 }) } });
  // l2 — a skylight pane drops
  const pane = B.group(R, 0, 0, 0, 'pane'); B.box(1.6, 0.04, 1.6, solid(0xb8d0dc, 0.05, 0, { transparent: true, opacity: 0.5, physical: true }), 0, 0.02, 0, pane); B.box(1.66, 0.06, 0.06, B.M.darkMetal, 0, 0.03, 0.8, pane); B.box(1.66, 0.06, 0.06, B.M.darkMetal, 0, 0.03, -0.8, pane);
  faller(W, { id: 'l_pane', name: 'Skylight pane', info: 'One of the skylight panes has slipped its frame.', obj: pane, x: 68, y: Y + HH - 0.1, z: 3, ground: Y, trigger: P => P.y < Y + 1 && P.x > 64.5 && P.x < 71 && P.z < 7, aim: [66, 0, 70, 6], delay: 0.25, cause: 'Sliced by a falling skylight pane', landS: 'glass', shadow: 2, noCollide: true });
  // l3 — a delivery van smashes through the street windows
  const van = B.group(R, 0, 0, 0, 'van'); const vt = B.truck(van, 0xe8e6e0); vt.scale.setScalar(0.8); vt.rotation.y = Math.PI / 2;
  const VAN_V = 11; const vanPos = c => { const t = c.T - c.ev('l_van') - 0.8; return { t, z: LZ1 + 9 - VAN_V * t }; };
  mover(W, { id: 'l_van', name: 'Delivery van', info: 'The van double-parked outside has no handbrake on, and the street slopes toward the lobby.', obj: van, at: new THREE.Vector3(70, Y + 1.5, LZ1 + 4),
    trigger: P => P.y < Y + 1 && P.x > 66 && P.z > 4, path: (T, c) => { const v = vanPos(c); if (v.t < -0.8) return { x: 70, y: Y, z: LZ1 + 9, ry: 0 }; const z = Math.max(-2, v.z); return { x: 70, y: Y, z: v.t < 0 ? LZ1 + 9 : z, ry: v.t > 0 ? Math.sin(v.t * 3) * 0.06 : 0 }; },
    danger: (T, c) => { const v = vanPos(c); return v.t > 0 && v.z > -2; }, cause: 'Run over by a van crashing through the lobby window', reach: 7,
    solidWhen: (T, c) => vanPos(c).t > 0, loop: 'car', loopGain: 1.4, loopRate: 0.8, loopWhen: (T, c) => vanPos(c).t > -0.8,
    cues: [{ t: c => c.ev('l_van'), s: 'horn', pos: { x: 70, y: Y + 1, z: LZ1 + 8 }, gain: 1.2 }, { t: c => c.ev('l_van') + 0.8 + 9 / VAN_V, s: 'glass', pos: { x: 70, y: Y + 1.5, z: LZ1 }, gain: 1.6 }, { t: c => c.ev('l_van') + 0.8 + 9 / VAN_V, s: 'impact', pos: { x: 70, y: Y + 1.5, z: LZ1 }, gain: 1.2 }] });
  W.pose(c => { const v = vanPos(c); gl.visible = !(v.t > 9 / VAN_V); });
  // l4 — knocked-over floor lamp in the wet floor by the desk
  W.surf(46, 3, 53, 7, 'wet');
  const wet = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.6), new THREE.MeshPhysicalMaterial({ color: 0xcfc8bc, roughness: 0.01, clearcoat: 1, transparent: true, opacity: 0.35 })); wet.rotation.x = -Math.PI / 2; wet.position.set(49.6, Y + 0.006, 5); R.add(wet);
  const wsign = B.group(R, 50.5, Y, 3.4); for (const s of [-1, 1]) { const p = B.box(0.3, 0.6, 0.01, B.M.yellow, 0, 0.3, s * 0.08, wsign); p.rotation.x = s * 0.25; }
  zone(W, { id: 'l_lamp', name: 'Floor lamp in water', info: 'The cleaner knocked a lamp into the mop water. It\'s still plugged in.', rect: [46.6, 3.2, 52.6, 6.8], live: T => phase(T, 3.4, 0.9) < 0.42, minY: Y - 1, maxY: Y + 0.3, fxAt: { x: 48.2, y: Y + 0.1, z: 4.6 }, cause: 'Electrocuted on the wet lobby floor', period: [3.4, 2.0] });
  // l5 — the maintenance hatch to the basement is open
  B.boxMM(52, Y - 0.02, 13, 53.4, Y + 0.01, 14.4, solid(0x050505, 0.9), R, { cast: false });
  const hatch = B.box(1.4, 0.04, 1.4, B.M.darkMetal, 52.7, Y + 0.7, 12.3, R); hatch.rotation.x = -1.2;
  for (const [x, z] of [[51.6, 12.6], [53.8, 12.6]]) B.cone(R, x, z).position.y = Y;
  pit(W, { id: 'l_hatch', name: 'Open hatch', info: 'Someone left the basement hatch open. It\'s a 6 m ladder drop.', rect: [52, 13, 53.4, 14.4], floor: Y - 6.5, top: Y, cause: 'Fell down an open maintenance hatch', m: 0.05 });
  // l6 — the automatic security doors are malfunctioning and slam
  const doors = B.group(R, LX1, Y, 8, 'sdoors'); const sl = B.box(0.12, 3, 2, B.M.glass, 0, 1.5, -1, doors), sr = B.box(0.12, 3, 2, B.M.glass, 0, 1.5, 1, doors);
  const DP2 = 4.2; const open = T => { const p = phase(T, DP2, 0); return p < 0.55 ? smooth(p / 0.12) : 1 - smooth((p - 0.55) / 0.04); };
  W.hazard({ id: 'l_doors', name: 'Security doors', info: 'The automatic doors are stuck on a cycle and slam shut with real force. Go through right after they open.', at: new THREE.Vector3(LX1, Y + 1.5, 8), range: 30,
    pose(o, c) { const f = open(c.T); sl.position.z = -1 - f * 1.9; sr.position.z = 1 + f * 1.9; },
    kill(P, c) { const p = phase(c.T, DP2, 0); if (p < 0.55 || p > 0.6) return null; this.pose(null, c); return Math.abs(P.x - LX1) < 0.35 && P.z > 6 && P.z < 10 && (hitMesh(P, sl, 0.02) || hitMesh(P, sr, 0.02)) ? 'Crushed by the slamming security doors' : null; },
    colliders(c) { const f = open(c.T), p = phase(c.T, DP2, 0); if (f > 0.95 || (p > 0.5 && p < 0.6)) return []; const zl = 8 - 1 - f * 1.9, zr = 8 + 1 + f * 1.9; return [[LX1 - 0.06, Y, zl - 1, LX1 + 0.06, Y + 3, zl + 1], [LX1 - 0.06, Y, zr - 1, LX1 + 0.06, Y + 3, zr + 1]]; },
    cues: [{ every: DP2, at: DP2 * 0.55, s: 'thud', pos: { x: LX1, y: Y + 1.5, z: 8 }, gain: 0.8 }] });
}

/** floor height for the whole chapter: apartment + corridor at 0, stairwell has only its slabs (basement far below), lobby at -12 */
export function ch1Ground(x, z) { if (x < SX0) return 0; if (x < SX1 + 0.05) return -17.2; return GY; }
export const CH1 = { CZ0, CZ1, CX1, SX0, SX1, SZ0, SZ1, GY, LX0, LX1, LZ0, LZ1 };
