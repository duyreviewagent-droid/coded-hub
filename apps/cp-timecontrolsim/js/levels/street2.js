// Chapter 2, acts 2 and 3: the rest of the north side of Westbrook Avenue, then Westbrook Park and the office tower.
import * as THREE from 'three';
import { mat, solid, paint, facade } from '../tex.js';
import * as B from '../build.js';
import { wall, distXZ, clamp, phase, smooth, G } from './common.js';
import { faller, toppler, mover, zone, pit, hitMesh, decal, clutter } from './kit.js';
import { Steam, hash } from '../fx.js';

const SIDE = 0.15;
export const PARK = { x0: 120, x1: 175, z0: -95, z1: -11, gate0: 128, gate1: 134 };
export const TOWER = { x: 147.5, z: -95 };
export const POND = { x: 158, z: -48, rx: 9, rz: 6 };

export function buildNorthSide(W) {
  const R = W.root;
  // b1 — window washer's bucket from 40 storeys up, aimed at you
  const bucket = B.group(R, 0, 0, 0, 'bucket'); B.cyl(0.16, 0.13, 0.3, solid(0x2a5ab0, 0.4), 0, 0.15, 0, bucket, 16); const hnd = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.008, 6, 16, Math.PI), B.M.darkMetal); hnd.position.y = 0.3; bucket.add(hnd);
  B.boxMM(52, 38, -11.6, 60, 38.6, -10.4, B.M.darkMetal, R); for (const x of [52.5, 59.5]) B.cyl(0.01, 0.01, 30, B.M.darkMetal, x, 53, -11, R, 4);
  faller(W, { id: 'n_bucket', name: 'Window washer\'s bucket', info: 'Thirty-eight storeys up, a window washer is juggling a full bucket. Gravity does the rest.', obj: bucket, x: 56, y: 38.6, z: -10.9, ground: SIDE, trigger: P => P.x > 50 && P.x < 62 && P.z < -7, aim: [52, -10.6, 60, -7.4], delay: 0.1, cause: 'Killed by a bucket dropped from 38 floors up', landS: 'crash_metal', gain: 1.4, shadow: 1, noCollide: true, start: 'whoosh', range: 70 });
  // b2 — scaffold: a stack of planks slides off the top deck
  B.scaffold(R, 64, 76, -11.4, -10.9, 10); W.col(64, 0, -11.45, 76, 10, -10.85);
  const planks = B.group(R, 0, 0, 0, 'planks'); for (let i = 0; i < 4; i++) B.box(3.2, 0.06, 0.24, mat('wood', { color: 0x9a7a50 }), (hash(i) - 0.5) * 0.2, 0.03 + i * 0.065, (i - 1.5) * 0.25, planks).rotation.y = (hash(i + 4) - 0.5) * 0.15;
  faller(W, { id: 'n_planks', name: 'Scaffold planks', info: 'A stack of planks is balanced on the top deck of the scaffold, right over the sidewalk.', obj: planks, x: 70, y: 10.1, z: -10.6, ground: SIDE, trigger: P => P.x > 65 && P.x < 75 && P.z < -7, aim: [66, -10.4, 74, -7.6], delay: 0.2, cause: 'Hit by planks falling off a scaffold', landS: 'crash_wood', gain: 1.3, shadow: 3.4, restRot: [0.1, 0.5, 0.05] });
  // b3 — road works: an open trench across the sidewalk with a single plank over it
  B.boxMM(84, -5, -10.95, 90, SIDE, -10.9, mat('concrete'), R);
  B.boxMM(84, -5, -7.1, 90, SIDE, -7.05, mat('concrete'), R);
  B.boxMM(84, -5.05, -11, 90, -5, -7, mat('ballast'), R);
  const plank = B.boxMM(84, SIDE, -9.15, 90, SIDE + 0.05, -8.75, mat('wood', { color: 0x8a6a44 }), R); W.col(84, -0.4, -9.15, 90, SIDE + 0.05, -8.75);
  for (const x of [83.6, 90.4]) for (const z of [-10.6, -7.4]) B.cone(R, x, z);
  const barrier = solid(0xd8d0c0, 0.5); for (const z of [-10.75, -7.25]) { B.box(6.4, 0.12, 0.05, solid(0xe86020, 0.5), 87, 1.0, z, R); }
  pit(W, { id: 'n_trench', name: 'Open trench', info: 'Five metres deep with rebar at the bottom. Walk the plank — slowly.', rect: [84, -11, 90, -7], floor: -5, top: SIDE, cause: 'Fell into a road-works trench', m: 0 });
  // a jackhammer worker's compressor rattling next to it
  B.boxMM(91, 0, -6.8, 93, 1.1, -5.8, solid(0xe8b81c, 0.5), R); W.col(91, 0, -6.8, 93, 1.1, -5.8);
  W.hazard({ id: 'n_jack', name: '', at: new THREE.Vector3(92, 0.5, -6.3), pose() { }, sound(c, A) { A.loop('jack', 'train', { pos: { x: 92, y: 0.5, z: -6.3 }, gain: 0.5, rate: 2.2 }); } });
  // b4 — the city bus mounts the curb at its stop
  const bus = B.group(R, 0, 0, 0, 'bus'); const bm = solid(0x1d4e9a, 0.35, 0.3, { physical: true, clearcoat: 0.6 });
  B.rbox(11.5, 2.9, 2.5, 0.25, bm, 0, 1.75, 0, bus); B.box(11.3, 1.0, 2.52, solid(0x0b1016, 0.05, 0.6), 0, 2.15, 0, bus); B.box(0.05, 1.4, 2.2, solid(0x0b1016, 0.05, 0.6), 5.76, 1.9, 0, bus);
  for (const x of [3.8, -3.6]) for (const z of [1.15, -1.15]) { const w = B.cyl(0.5, 0.5, 0.32, B.M.rubber, x, 0.5, z, bus, 20); w.rotation.x = Math.PI / 2; }
  const busSign = paint(512, 64, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 512, 64); g.fillStyle = '#ffb020'; g.font = 'bold 44px Helvetica'; g.fillText('M4  CROSSTOWN', 20, 48); }); const bsm = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.24), new THREE.MeshBasicMaterial({ map: busSign })); bsm.rotation.y = Math.PI / 2; bsm.position.set(5.79, 2.85, 0); bus.add(bsm);
  B.box(0.3, 2.4, 0.1, solid(0x2a2c30, 0.5, 0.6), 0, 0, 0, R).position.set(104, 1.2, -10.4); const shelter = B.boxMM(100, 2.4, -11, 108, 2.5, -9.6, solid(0x9ab0c0, 0.05, 0, { transparent: true, opacity: 0.5 }), R);
  const BP = 22, busPath = T => { const p = phase(T, BP, 0.3) * BP; // drives in along the curb lane (-x), swings onto the sidewalk at the stop, then backs out
    if (p < 4) { const x = 150 - p * 10; return { x, z: -5.25, ry: Math.PI }; }
    if (p < 6) { const f = smooth((p - 4) / 2); return { x: 110 - (p - 4) * 4, z: -5.25 - f * 3.1, ry: Math.PI + Math.sin(f * Math.PI) * 0.18 }; }
    if (p < 12) return { x: 102, z: -8.35, ry: Math.PI };
    if (p < 14.5) { const f = smooth((p - 12) / 2.5); return { x: 102 - f * 6, z: -8.35 + f * 3.1, ry: Math.PI - Math.sin(f * Math.PI) * 0.18 }; }
    return { x: 96 - (p - 14.5) * 12, z: -5.25, ry: Math.PI }; };
  mover(W, { id: 'n_bus', name: 'Crosstown bus', info: 'The driver pulls right up onto the sidewalk at this stop every time. Stand well back.', obj: bus, path: T => busPath(T), danger: T => { const p = phase(T, BP, 0.3) * BP; return !(p > 6.2 && p < 11.8); }, cause: 'Hit by a bus mounting the curb', solidWhen: () => true, loop: 'car', loopGain: 1.5, loopRate: 0.6, reach: 12, at: new THREE.Vector3(104, 1.5, -8),
    cues: [{ every: BP, at: 0.3 * BP + 4.2, s: 'brakes', pos: { x: 106, y: 1, z: -7 }, gain: 0.6 }, { every: BP, at: 0.3 * BP + 6.1, s: 'steam', pos: { x: 102, y: 0.5, z: -8 }, gain: 0.5 }] });
  // shop fronts & street clutter along this stretch
  for (const [x, k] of [[46, 'box'], [47, 'box'], [95, 'bag'], [115, 'box']]) clutter(W, x, SIDE, -10.5, k, hash(x) * 3);
  decal(W, 70, SIDE + 0.004, -9, 3, 2, { opacity: 0.6 }); decal(W, 30, SIDE + 0.004, -8.4, 2.4, 1.6, { opacity: 0.5 }); decal(W, 101, SIDE + 0.004, -9.2, 3.5, 2, { opacity: 0.7 });
}

export function buildPark(W) {
  const R = W.root; const { x0, x1, z0, z1, gate0, gate1 } = PARK; const GY = SIDE;
  // grass, paths, fence
  B.plane(x0, z0, x1, z1, GY, mat('grassy'), R); W.surf(x0, z0, x1, z1, 'gravel');
  const path = mat('concrete', { color: 0xb8ad98 });
  B.plane(gate0, z0 + 6, gate1, z1, GY + 0.01, path, R); B.plane(gate0, -62, x1 - 4, -56, GY + 0.01, path, R); B.plane(141, z0, 154, z0 + 7, GY + 0.01, path, R); B.plane(144.5, z0 + 6, 150.5, -56, GY + 0.01, path, R);
  W.surf(gate0, z0, gate1, z1, 'concrete'); W.surf(gate0, -62, x1, -56, 'concrete'); W.surf(144.5, z0, 150.5, -56, 'concrete');
  const iron = solid(0x1a1c1e, 0.5, 0.7);
  const fence = (ax, az, bx, bz, gap) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.15); for (let i = 0; i <= n; i++) { const f = i / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f; if (gap && x > gap[0] && x < gap[1]) continue; B.cyl(0.012, 0.012, 1.4, iron, x, GY + 0.7, z, R, 4).castShadow = false; } };
  fence(x0, z1, gate0, z1); fence(gate1, z1, x1, z1); fence(x0, z0, x0, z1); fence(x1, z0, x1, z1);
  B.box(gate0 - x0, 0.05, 0.05, iron, (x0 + gate0) / 2, GY + 1.35, z1, R); B.box(x1 - gate1, 0.05, 0.05, iron, (gate1 + x1) / 2, GY + 1.35, z1, R);
  W.col(x0, 0, z1 - 0.1, gate0, 1.6, z1 + 0.1); W.col(gate1, 0, z1 - 0.1, x1, 1.6, z1 + 0.1); W.col(x0 - 0.1, 0, z0, x0 + 0.1, 1.6, z1); W.col(x1 - 0.1, 0, z0, x1 + 0.1, 1.6, z1);
  for (const gx of [gate0, gate1]) B.box(0.3, 2.2, 0.3, mat('brick'), gx, GY + 1.1, z1, R);
  const ps = paint(512, 128, g => { g.fillStyle = '#1e3a24'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#e8dcb0'; g.font = '600 52px Georgia'; g.textAlign = 'center'; g.fillText('WESTBROOK PARK', 256, 82); });
  const psm = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.75), new THREE.MeshStandardMaterial({ map: ps })); psm.position.set((gate0 + gate1) / 2, GY + 2.6, z1); R.add(psm); B.box(6.4, 0.08, 0.08, iron, (gate0 + gate1) / 2, GY + 2.2, z1, R);
  // trees, benches, lamps
  for (const [x, z] of [[124, -20], [140, -18], [168, -22], [124, -40], [138, -38], [170, -36], [124, -70], [140, -76], [166, -78], [124, -86], [170, -88], [152, -28]]) { B.tree(R, x, z, 1.25 + hash(x + z) * 0.4).position.y = GY; W.col(x - 0.25, 0, z - 0.25, x + 0.25, 4, z + 0.25); }
  for (const [x, z, ry] of [[127, -30, Math.PI / 2], [135, -66, Math.PI], [152, -63, Math.PI], [143, -82, Math.PI / 2]]) { B.bench(R, x, z, ry).position.y = GY; W.col(x - 0.9, 0, z - 0.9, x + 0.9, 1, z + 0.9); }
  for (const [x, z] of [[134.5, -40], [134.5, -70], [144, -60], [150.5, -80]]) B.streetLamp(R, x, z, 0, false).position.y = GY;
  // pond (deep water: you sink)
  const pondM = new THREE.MeshPhysicalMaterial({ color: 0x1a2a26, roughness: 0.04, metalness: 0.1, clearcoat: 1, transparent: true, opacity: 0.9 });
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 48), pondM); pond.rotation.x = -Math.PI / 2; pond.scale.set(POND.rx, POND.rz, 1); pond.position.set(POND.x, GY - 0.25, POND.z); R.add(pond);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 6, 64), mat('concrete')); rim.rotation.x = -Math.PI / 2; rim.scale.set(POND.rx, POND.rz, 4); rim.position.set(POND.x, GY - 0.05, POND.z); R.add(rim);
  W.data.pond = POND;
  W.hazard({ id: 'p_pond', name: 'Duck pond', info: 'Three metres deep, freezing, with a soft muddy bottom. You won\'t climb out.', at: new THREE.Vector3(POND.x, 0.5, POND.z), range: 30, pose() { },
    kill(P) { const dx = (P.x - POND.x) / POND.rx, dz = (P.z - POND.z) / POND.rz; return dx * dx + dz * dz < 0.8 && P.y < GY - 1.4 ? 'Drowned in the park pond' : null; } });
  // p1 — a dead branch drops from the big oak by the gate
  const branch = B.group(R, 0, 0, 0, 'branch'); const bk = solid(0x4a3c30, 0.95); const lb = B.cyl(0.12, 0.2, 4.2, bk, 0, 0.15, 0, branch, 8); lb.rotation.z = Math.PI / 2; for (let i = 0; i < 4; i++) { const t = B.cyl(0.03, 0.06, 1.4, bk, -1.5 + i, 0.4, (i % 2 ? 1 : -1) * 0.4, branch, 6); t.rotation.set((i % 2 ? 1 : -1) * 0.9, 0, 0.4); }
  B.tree(R, 137.8, -25, 2.1).position.y = GY; W.col(137.5, 0, -25.3, 138.1, 6, -24.7);
  faller(W, { id: 'p_branch', name: 'Dead oak branch', info: 'A huge dead branch hangs over the path, cracked at the trunk.', obj: branch, x: 132, y: 8.5, z: -26, ground: GY, trigger: P => P.x > gate0 - 1 && P.x < gate1 + 1 && P.z < -19 && P.z > -33, aim: [gate0 + 0.5, -32, gate1 - 0.5, -21], delay: 0.45, cause: 'Crushed by a falling tree branch', landS: 'crash_wood', gain: 1.5, shadow: 4, restRot: [0.05, 1.4, 0.1], debris: { n: 30, size: 0.08, mat: solid(0x3e5a2a, 0.8) } });
  // p2 — ride-on mower doing laps of the lawn
  const mow = B.group(R, 0, 0, 0, 'mower'); B.rbox(1.6, 0.6, 1.1, 0.12, solid(0x2a7a2a, 0.4, 0.2), 0, 0.5, 0, mow); B.box(0.5, 0.55, 0.45, solid(0x1a1a1a, 0.6), -0.3, 1.05, 0, mow); B.box(1.5, 0.15, 1.3, solid(0x333333, 0.5, 0.6), 0.1, 0.18, 0, mow); for (const [x, z, r] of [[0.55, 0.5, 0.2], [0.55, -0.5, 0.2], [-0.55, 0.55, 0.3], [-0.55, -0.55, 0.3]]) { const w = B.cyl(r, r, 0.18, B.M.rubber, x, r, z, mow, 14); w.rotation.x = Math.PI / 2; }
  B.cyl(0.18, 0.2, 0.55, solid(0x8a6a4a, 0.8), -0.3, 1.55, 0, mow, 10); B.sph(0.12, solid(0xc8957a, 0.6), -0.3, 1.95, 0, mow, 10); // the (headphones-on) gardener
  const MP = 26, mowPath = T => { const p = phase(T, MP) * 4, cx = 131, cz = -47, a = 7, b = 5.5; let x, z, ry; if (p < 1) { x = cx - a + p * 2 * a; z = cz - b; ry = 0; } else if (p < 2) { x = cx + a; z = cz - b + (p - 1) * 2 * b; ry = -Math.PI / 2; } else if (p < 3) { x = cx + a - (p - 2) * 2 * a; z = cz + b; ry = Math.PI; } else { x = cx - a; z = cz + b - (p - 3) * 2 * b; ry = Math.PI / 2; } return { x, y: GY, z, ry }; };
  mover(W, { id: 'p_mower', name: 'Ride-on mower', info: 'The gardener has headphones on and doesn\'t look where he\'s going. The blades are sharp.', obj: mow, path: mowPath, cause: 'Run over by a ride-on lawn mower', loop: 'car', loopGain: 1.2, loopRate: 2.1, reach: 4, at: new THREE.Vector3(131, 1, -47) });
  // p3 — fountain with a live underwater light
  const fx = 147.5, fz = -59; B.cyl(3.2, 3.4, 0.6, mat('concrete', { color: 0xc8c0b0 }), fx, GY + 0.3, fz, R, 40); const fw = new THREE.Mesh(new THREE.CircleGeometry(3.0, 40), new THREE.MeshPhysicalMaterial({ color: 0x3a5a60, roughness: 0.03, clearcoat: 1, transparent: true, opacity: 0.8 })); fw.rotation.x = -Math.PI / 2; fw.position.set(fx, GY + 0.55, fz); R.add(fw);
  B.cyl(0.4, 0.6, 1.6, mat('concrete', { color: 0xc8c0b0 }), fx, GY + 0.9, fz, R, 20); const spray = new Steam(R, 20, 0xddeeff);
  W.surf(fx - 3.5, fz - 3.5, fx + 3.5, fz + 3.5, 'wet');
  W.pose(c => spray.set(c.T, fx, GY + 1.7, fz, 0.8, 1.4, 0.5));
  zone(W, { id: 'p_fount', name: 'Fountain light', info: 'An underwater light is cracked and the water around the fountain goes live. Do NOT cut across it.', circle: [fx, fz, 4.6], live: T => phase(T, 3.8, 0.4) < 0.5, maxY: GY + 0.8, fxAt: { x: fx + 2.2, y: GY + 0.6, z: fz + 1 }, cause: 'Electrocuted by a fountain light', period: [3.8, 2.3], floorY: GY + 0.55 });
  // p4 — the founder's statue topples off its cracked plinth
  const st = B.group(R, 150.5 + 2.6, GY, -75, 'statue'); st.rotation.y = -Math.PI / 2; const tip = B.group(st, 0, 0, 0, 'tip'); const bronze = solid(0x5a4a30, 0.35, 0.9);
  B.box(1.2, 1.4, 1.2, mat('marble', { color: 0xbcb4a8 }), 0, 0.7, -0.6, tip); B.cyl(0.3, 0.38, 1.6, bronze, 0, 2.2, -0.6, tip, 12); B.sph(0.24, bronze, 0, 3.2, -0.6, tip, 12); B.box(0.9, 0.15, 0.2, bronze, 0, 2.7, -0.6, tip);
  toppler(W, { id: 'p_statue', name: 'Founder\'s statue', info: 'The plinth cracked in last winter\'s frost. It leans a little further every day.', obj: st, trigger: P => P.z < -70 && P.z > -80 && P.x > 144, delay: 0.5, fall: 1.05, cause: 'Crushed by a toppling statue', landS: 'thud', gain: 1.4 });
  // the office plaza and tower
  B.plane(x0, z0 - 8, x1, z0, GY, mat('sidewalk'), R); W.surf(x0, z0 - 8, x1, z0, 'concrete');
  const tw = facade(77, { floors: 22, bays: 9, wall: '#4c5660', shop: true });
  const tm = new THREE.MeshStandardMaterial({ map: tw.map, roughnessMap: tw.rmMap, metalnessMap: tw.rmMap, roughness: 1, metalness: 1, envMapIntensity: 1.4 }); const side = mat('concrete', { color: 0x6a6e74 });
  const tower = new THREE.Mesh(new THREE.BoxGeometry(32, 78, 26), [side, side, side, side, tm, side]); tower.position.set(TOWER.x, 39, z0 - 8 - 13); tower.castShadow = true; tower.receiveShadow = true; R.add(tower); W.col(TOWER.x - 16, 0, z0 - 34, TOWER.x + 16, 78, z0 - 8);
  B.boxMM(TOWER.x - 3.5, 0, z0 - 8.05, TOWER.x + 3.5, 3.4, z0 - 7.95, solid(0x30404c, 0.04, 0.6, { transparent: true, opacity: 0.7 }), R);
  B.boxMM(TOWER.x - 4.2, 3.4, z0 - 8, TOWER.x + 4.2, 3.7, z0 - 5.6, solid(0x1c1e22, 0.4, 0.6), R);
  const sign = paint(1024, 160, (g, W2, H2) => { g.fillStyle = '#1c1e22'; g.fillRect(0, 0, W2, H2); g.fillStyle = '#e8e2d0'; g.font = '600 96px Georgia'; g.textAlign = 'center'; g.fillText('HALVORSEN & CO.', W2 / 2, 116); });
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 1.0), new THREE.MeshStandardMaterial({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.4 })); sm.position.set(TOWER.x, 4.4, z0 - 7.94); R.add(sm);
  W.col(x0, 0, z0 - 8.5, x0 + 0.2, 4, z0); W.col(x1 - 0.2, 0, z0 - 8.5, x1, 4, z0);
}
