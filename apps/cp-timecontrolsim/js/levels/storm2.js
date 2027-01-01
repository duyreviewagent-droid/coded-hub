// Chapter 4, acts 2 and 3: down the ramp into the covered parking level, then out into the flooded street and home.
import * as THREE from 'three';
import { mat, solid, paint, facade } from '../tex.js';
import * as B from '../build.js';
import { clamp, phase, smooth, G } from './common.js';
import { faller, toppler, mover, zone, pit, hitMesh, decal, clutter, ceilingLight } from './kit.js';
import { Flames, Burst, hash } from '../fx.js';
import { mergeProp } from './street.js';

export const L5 = { x0: 62, x1: 150, z0: -30, z1: 30, y: -3.5, ceil: -0.6 };
export const RAMP1 = { x0: 42, x1: 62, z0: -14, z1: -6 };
export const RAMP2 = { x0: 150, x1: 172, z0: 12, z1: 18 };
export const ST = { y: -7, x0: 172, x1: 340, rz0: 9, rz1: 21, sz0: 6, sz1: 24, house: { x: 312, z: 24 } };
export const MYCAR = { x: 110, z: 19.6 };

export function covered(x, z) { return x > L5.x0 && x < L5.x1 && z > L5.z0 && z < L5.z1; }
/** the floor everywhere in this chapter */
export function stormGround(x, z) {
  if (x >= RAMP1.x0 && x <= RAMP1.x1 && z > RAMP1.z0 && z < RAMP1.z1) return -3.5 * (x - RAMP1.x0) / (RAMP1.x1 - RAMP1.x0);
  if (covered(x, z)) return L5.y;
  if (x >= RAMP2.x0 && x <= RAMP2.x1 && z > RAMP2.z0 && z < RAMP2.z1) return L5.y - 3.5 * (x - RAMP2.x0) / (RAMP2.x1 - RAMP2.x0);
  if (x > ST.x0 - 0.5 && x < ST.x1) { if (z > ST.rz0 && z < ST.rz1) return ST.y; if (z > ST.sz0 - 16 && z < ST.sz1 + 16) return ST.y + 0.25; }
  if (Math.abs(x) <= 42 && Math.abs(z) <= 32) return 0;
  return -30;
}

export function buildGarage(W) {
  const R = W.root; const conc = mat('concrete', { color: 0x7a7874 }), deck = mat('wetAsphalt'), dark = mat('concrete', { color: 0x5a5856 });
  // ramp 1 (sloped plane + side walls)
  const rg = new THREE.PlaneGeometry(RAMP1.x1 - RAMP1.x0, RAMP1.z1 - RAMP1.z0, 8, 1); rg.rotateX(-Math.PI / 2); const rp = rg.attributes.position; for (let i = 0; i < rp.count; i++) rp.setY(i, -3.5 * (rp.getX(i) + (RAMP1.x1 - RAMP1.x0) / 2) / (RAMP1.x1 - RAMP1.x0)); rg.computeVertexNormals();
  const rm = new THREE.Mesh(rg, mat('concrete', { color: 0x5a5856 })); rm.position.set((RAMP1.x0 + RAMP1.x1) / 2, 0, (RAMP1.z0 + RAMP1.z1) / 2); rm.receiveShadow = true; R.add(rm);
  for (const z of [RAMP1.z0 - 0.3, RAMP1.z1]) { B.boxMM(RAMP1.x0, -3.5, z, RAMP1.x1, 1.1, z + 0.3, conc, R); W.col(RAMP1.x0, -3.6, z, RAMP1.x1, 1.1, z + 0.3); }
  W.surf(RAMP1.x0, RAMP1.z0, RAMP1.x1, RAMP1.z1, 'wet');
  // covered level: deck, ceiling slab with beams, outer walls with openings
  const { x0, x1, z0, z1, y, ceil } = L5;
  B.plane(x0, z0, x1, z1, y, deck, R); W.surf(x0, z0, x1, z1, 'wet');
  B.boxMM(x0, ceil, z0, x1, ceil + 0.4, z1, conc, R);
  for (let x = x0 + 4; x < x1; x += 8.5) B.boxMM(x - 0.25, ceil - 0.5, z0, x + 0.25, ceil, z1, conc, R);
  const wallW = (a, b, zz) => { B.boxMM(a, y, zz - 0.15, b, ceil, zz + 0.15, conc, R); W.col(a, y, zz - 0.15, b, ceil, zz + 0.15); };
  wallW(x0, x1, z0); wallW(x0, x1, z1);
  B.boxMM(x0 - 0.15, y, z0, x0 + 0.15, ceil, RAMP1.z0 - 0.3, conc, R); W.col(x0 - 0.15, y, z0, x0 + 0.15, ceil, RAMP1.z0 - 0.3);
  B.boxMM(x0 - 0.15, y, RAMP1.z1 + 0.3, x0 + 0.15, ceil, z1, conc, R); W.col(x0 - 0.15, y, RAMP1.z1 + 0.3, x0 + 0.15, ceil, z1);
  B.boxMM(x1 - 0.15, y, z0, x1 + 0.15, ceil, RAMP2.z0 - 0.3, conc, R); W.col(x1 - 0.15, y, z0, x1 + 0.15, ceil, RAMP2.z0 - 0.3);
  B.boxMM(x1 - 0.15, y, RAMP2.z1 + 0.3, x1 + 0.15, ceil, z1, conc, R); W.col(x1 - 0.15, y, RAMP2.z1 + 0.3, x1 + 0.15, ceil, z1);
  // columns, parking lines, cars
  for (let x = x0 + 8.5; x < x1 - 2; x += 8.5) for (const z of [-12, 0, 12]) { B.boxMM(x - 0.3, y, z - 0.3, x + 0.3, ceil, z + 0.3, conc, R); W.col(x - 0.3, y, z - 0.3, x + 0.3, ceil, z + 0.3); B.boxMM(x - 0.31, y, z - 0.31, x + 0.31, y + 1.0, z + 0.31, solid(0xe8c020, 0.6), R, { cast: false }); }
  const lineM = solid(0xd8d4c8, 0.4);
  for (const zr of [-22, 22]) for (let x = x0 + 2; x < x1 - 2; x += 2.7) B.boxMM(x - 0.06, y + 0.003, zr - 2.6, x + 0.06, y + 0.008, zr + 2.6, lineM, R, { cast: false });
  const protos = []; for (let i = 0; i < 6; i++) { const t = new THREE.Group(); B.car(t, null, i + 3); protos.push(mergeProp(t)); }
  for (const zr of [-22, 22]) for (let x = x0 + 3.35, i = 0; x < x1 - 3; x += 2.7, i++) {
    if (Math.abs(x - MYCAR.x) < 1.6 && zr > 0) continue; if (hash(x * 3 + zr) < 0.35) continue;
    const m = protos[i % protos.length].clone(); m.rotation.y = zr > 0 ? -Math.PI / 2 : Math.PI / 2; m.position.set(x, y, zr); R.add(m); W.col(x - 1.0, y, zr - 2.3, x + 1.0, y + 1.45, zr + 2.3);
  }
  // your car (flooded engine)
  const mine = B.car(R, 0x4a5058, 5); mine.position.set(MYCAR.x, y, 22); mine.rotation.y = -Math.PI / 2; W.col(MYCAR.x - 1, y, 19.7, MYCAR.x + 1, y + 1.45, 24.3);
  const blink = [B.sph(0.07, B.emissive(0xffa020, 0), MYCAR.x - 0.8, y + 0.75, 19.65, R, 8), B.sph(0.07, B.emissive(0xffa020, 0), MYCAR.x + 0.8, y + 0.75, 19.65, R, 8)];
  W.pose(c => { const on = !c.has('car') && (c.T * 1.5 % 1) < 0.5; blink.forEach(b => b.material.emissiveIntensity = on ? 8 : 0); });
  W.inter({ id: 'car', at: new THREE.Vector3(MYCAR.x, y + 1, MYCAR.z), r: 2.2, label: c => c.has('car') ? null : 'Get in and start your car', act: c => { c.log('car'); c.sfx('door', { x: MYCAR.x, y: y + 1, z: MYCAR.z }); setTimeout(() => c.sfx('locked', { x: MYCAR.x, y: y + 0.5, z: 21 }, { gain: 1.4 }), 900); c.toast('Click… click… nothing. Water got into the engine. You\'ll have to walk home.'); } });
  // lights: fluorescent battens, some dying
  for (let x = x0 + 6; x < x1; x += 8.5) for (const z of [-17, -6, 6, 17]) { const k = hash(x + z); ceilingLight(W, x, ceil - 0.5, z, { intensity: 7, size: [1.4, 0.15], flicker: k > 0.8 ? (T => hash(Math.floor(T * 14) + x + z) > 0.45 ? 1 : 0.05) : k < 0.12 ? (() => 0) : null }); }
  // water: drips and puddles
  for (let i = 0; i < 14; i++) decal(W, x0 + 6 + hash(i) * (x1 - x0 - 12), y + 0.006, z0 + 4 + hash(i + 5) * (z1 - z0 - 8), 3 + hash(i + 2) * 3, 2 + hash(i + 3) * 2, { opacity: 0.8 });
  for (let i = 0; i < 6; i++) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, 2.8, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0x9ab0c0, transparent: true, opacity: 0.3, depthWrite: false })); d.position.set(x0 + 10 + i * 13, y + 1.4, -4 + hash(i) * 8); R.add(d); }

  // g1 — another driver circling the aisles looking for the exit, headlights on
  const cr = mergeProp((() => { const t = new THREE.Group(); B.car(t, 0x7a1a1a, 4, { lightsOn: true }); return t; })()); R.add(cr);
  const hl = new THREE.SpotLight(0xfff4e0, 300, 40, 0.5, 0.6, 1.2); hl.position.set(2.3, 0.8, 0); cr.add(hl); hl.target.position.set(15, 0, 0); cr.add(hl.target);
  const CP = 34, loop = T => { const p = phase(T, CP, 0.1); const A = 74, Bx = 140, Z0 = -6, Z1 = 6, per = 2 * (Bx - A) + 2 * (Z1 - Z0); let d = p * per; if (d < Bx - A) return { x: A + d, z: Z0, ry: 0 }; d -= Bx - A; if (d < Z1 - Z0) return { x: Bx, z: Z0 + d, ry: -Math.PI / 2 }; d -= Z1 - Z0; if (d < Bx - A) return { x: Bx - d, z: Z1, ry: Math.PI }; d -= Bx - A; return { x: A, z: Z1 - d, ry: Math.PI / 2 }; };
  mover(W, { id: 'g_car', name: 'Lost driver', info: 'Someone is circling the level looking for the way out, too fast, staring at their phone.', obj: cr, path: T => { const q = loop(T); return { ...q, y }; }, cause: 'Hit by a car in the parking garage', loop: 'car', loopGain: 1.3, loopRate: 0.9, reach: 5, range: 90, at: new THREE.Vector3(107, y + 1, 0) });
  // g2 — a ceiling slab gives way under the weight of the flooded roof
  const slab = B.group(R, 0, 0, 0, 'slab'); B.box(4, 0.3, 3, conc, 0, 0.15, 0, slab); for (let i = 0; i < 5; i++) B.cyl(0.012, 0.012, 3.4, B.M.rust || solid(0x6a3a20, 0.8, 0.6), -1.6 + i * 0.8, 0.15, 0, slab, 4).rotation.x = Math.PI / 2;
  faller(W, { id: 'g_slab', name: 'Cracked ceiling slab', info: 'Water is pouring through cracks in the slab above. It\'s sagging under the weight of the flooded roof.', obj: slab, x: 92, y: ceil - 0.3, z: -2, ground: y, trigger: P => P.x > 86 && P.x < 98 && covered(P.x, P.z), aim: [88, -8, 96, 4], delay: 0.6, cause: 'Crushed by a collapsing ceiling slab', landS: 'impact', gain: 1.6, shadow: 4.5, debris: { n: 40, size: 0.09, mat: solid(0x7a7874, 0.9) }, start: 'creak' });
  // g3 — electrical room flooded, panel arcing into the water
  const pnl = B.box(1.2, 1.8, 0.3, solid(0x8a8c90, 0.4, 0.7), 126, y + 0.9, -29.7, R);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(12, 14), new THREE.MeshPhysicalMaterial({ color: 0x14120e, roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.6 })); fl.rotation.x = -Math.PI / 2; fl.position.set(126, y + 0.01, -23); R.add(fl);
  zone(W, { id: 'g_panel', name: 'Flooded electrical panel', info: 'The main panel is under water and arcing. The whole puddle goes live in pulses.', rect: [120, -30, 132, -16], live: T => phase(T, 3.3, 0.6) < 0.45, minY: y - 1, maxY: y + 0.35, fxAt: { x: 126, y: y + 0.4, z: -29.4 }, cause: 'Electrocuted by a flooded electrical panel', period: [3.3, 1.3] });
  // g4 — a car on fire: flares up, then the tank goes
  const burn = protos[2].clone(); burn.rotation.y = Math.PI / 2; burn.position.set(138, y, -22); R.add(burn); burn.traverse(o => { if (o.material && o.material.color) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.25); } });
  const fx = new Flames(R, 24); const boom = B.sph(1, new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 138, y + 1, -22, R, 20); boom.castShadow = false; boom.userData.noHit = true;
  const exT = c => c.ev('g_fire') + 7;
  W.hazard({ id: 'g_fire', name: 'Burning car', info: 'An electrical fire. The flames are licking at the fuel tank — when it goes, it goes big. Get past early, or keep well back.', at: new THREE.Vector3(138, y + 1, -22), range: 60, trigger: P => P.x > 126 && covered(P.x, P.z),
    pose(o, c) { const t = c.T - exT(c); const flare = phase(c.T, 4, 0) < 0.25 ? 1.6 : 1; const pts = []; if (t < 3) for (let i = 0; i < 8; i++) pts.push({ x: 136.8 + (i % 4) * 0.8, y: y + 0.9, z: -22.6 + Math.floor(i / 4) * 1.2, s: flare }); fx.set(c.T, pts); boom.visible = t >= 0 && t < 1.5; if (boom.visible) { boom.scale.setScalar(1 + t * 10); boom.material.opacity = 1 - t / 1.5; } },
    kill(P, c) { const t = c.T - exT(c); if (t >= 0 && t < 0.35 && Math.hypot(P.x - 138, P.z + 22) < 9) return 'Caught in a car explosion'; if (Math.hypot(P.x - 138, P.z + 22) < 3.2 && phase(c.T, 4, 0) < 0.25 && t < 0) return 'Burned by a car fire'; return null; },
    sound(c, A) { if (c.T - exT(c) < 3) A.loop('carfire', 'fire', { pos: { x: 138, y: y + 1, z: -22 }, gain: 1.2 }); },
    cues: [{ every: 4, at: 0, s: 'whoomp', pos: { x: 138, y: y + 1, z: -22 }, gain: 0.7 }, { t: c => exT(c), s: 'explosion', pos: { x: 138, y: y + 1, z: -22 }, gain: 1.6 }] });
  // ramp 2 down to the street
  const rg2 = new THREE.PlaneGeometry(RAMP2.x1 - RAMP2.x0, RAMP2.z1 - RAMP2.z0, 8, 1); rg2.rotateX(-Math.PI / 2); const rp2 = rg2.attributes.position; for (let i = 0; i < rp2.count; i++) rp2.setY(i, -3.5 * (rp2.getX(i) + (RAMP2.x1 - RAMP2.x0) / 2) / (RAMP2.x1 - RAMP2.x0)); rg2.computeVertexNormals();
  const rm2 = new THREE.Mesh(rg2, mat('concrete', { color: 0x5a5856 })); rm2.position.set((RAMP2.x0 + RAMP2.x1) / 2, L5.y, (RAMP2.z0 + RAMP2.z1) / 2); rm2.receiveShadow = true; R.add(rm2);
  for (const z of [RAMP2.z0 - 0.3, RAMP2.z1]) { B.boxMM(RAMP2.x0, ST.y, z, RAMP2.x1, L5.y + 1.1, z + 0.3, conc, R); W.col(RAMP2.x0, ST.y, z, RAMP2.x1, L5.y + 1.1, z + 0.3); }
  W.surf(RAMP2.x0, RAMP2.z0, RAMP2.x1, RAMP2.z1, 'wet');
  // g5 — a car with no handbrake rolls down ramp 2 behind you
  const rol = mergeProp((() => { const t = new THREE.Group(); B.car(t, 0x2a4a6a, 6); return t; })()); R.add(rol);
  const rolX = c => { const t = c.T - c.ev('g_roll') - 0.6; if (t < 0) return RAMP2.x0 - 3; return RAMP2.x0 - 3 + 0.5 * 4.5 * t * t; };
  mover(W, { id: 'g_roll', name: 'Rolling car', info: 'Parked at the top of the exit ramp with the handbrake off. Any jolt and it rolls.', obj: rol, trigger: P => P.x > RAMP2.x0 + 2 && P.z > RAMP2.z0 && P.z < RAMP2.z1, path: (T, c) => { const x = rolX(c); return { x, y: c ? stormGround(x, 15) : L5.y, z: 15, ry: 0, rz: x > RAMP2.x0 && x < RAMP2.x1 ? -Math.atan2(3.5, RAMP2.x1 - RAMP2.x0) : 0 }; }, danger: (T, c) => c.T - c.ev('g_roll') > 0.6, cause: 'Run over by a runaway car on the ramp', reach: 5, at: new THREE.Vector3(RAMP2.x0, L5.y + 1, 15),
    cues: [{ t: c => c.ev('g_roll'), s: 'creak', pos: { x: RAMP2.x0 - 3, y: L5.y + 1, z: 15 }, gain: 1.3 }, { t: c => c.ev('g_roll') + 0.6, s: 'screech', pos: { x: RAMP2.x0, y: L5.y + 1, z: 15 }, gain: 0.8 }] });
}

export function buildHomeStreet(W) {
  const R = W.root, Y = ST.y; const asph = mat('wetAsphalt'), side = mat('sidewalk'), grass = mat('grassy');
  B.plane(ST.x0 - 2, ST.rz0, ST.x1, ST.rz1, Y, asph, R);
  for (const [a, b] of [[ST.sz0, ST.rz0], [ST.rz1, ST.sz1]]) { B.boxMM(ST.x0 - 2, Y, a, ST.x1, Y + 0.25, b, side, R, { cast: false }); }
  B.plane(ST.x0 - 2, ST.sz1, ST.x1, ST.sz1 + 16, Y + 0.25, grass, R); B.plane(ST.x0 - 2, ST.sz0 - 16, ST.x1, ST.sz0, Y + 0.25, grass, R);
  W.surf(ST.x0 - 2, ST.sz0 - 16, ST.x1, ST.sz1 + 16, 'wet');
  W.col(ST.x0 - 3, Y - 1, ST.sz0 - 16, ST.x0 - 2, Y + 4, RAMP2.z0 - 0.3); W.col(ST.x0 - 3, Y - 1, RAMP2.z1 + 0.3, ST.x0 - 2, Y + 4, ST.sz1 + 16); W.col(ST.x1, Y - 1, ST.sz0 - 16, ST.x1 + 1, Y + 6, ST.sz1 + 16);
  W.col(ST.x0 - 3, Y - 1, ST.sz1 + 15, ST.x1, Y + 4, ST.sz1 + 16); W.col(ST.x0 - 3, Y - 1, ST.sz0 - 16, ST.x1, Y + 4, ST.sz0 - 15);
  // floodwater over the road
  const water = new THREE.Mesh(new THREE.PlaneGeometry(ST.x1 - ST.x0 + 2, ST.rz1 - ST.rz0), new THREE.MeshPhysicalMaterial({ color: 0x1a2024, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.75 })); water.rotation.x = -Math.PI / 2; water.position.set((ST.x0 + ST.x1) / 2, Y + 0.18, (ST.rz0 + ST.rz1) / 2); R.add(water);
  // houses both sides
  const roofM = mat('rust', { color: 0x4a3a3a, metalness: 0.1 }), sid = ['#c8bca8', '#9aa8b0', '#b89a7a', '#d8d0c0', '#8a9a88'];
  const house = (x, south, k) => {
    const g = B.group(R, x, Y + 0.25, south ? ST.sz1 + 9 : ST.sz0 - 9); if (!south) g.rotation.y = Math.PI;
    const f = facade(300 + k, { floors: 2, bays: 3, wall: sid[k % sid.length], night: true, shop: false });
    const hm = new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.9, roughnessMap: f.rmMap, metalnessMap: f.rmMap, roughness: 1, metalness: 1 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 8), [hm, hm, hm, hm, hm, hm]); body.position.y = 3; body.castShadow = true; body.receiveShadow = true; g.add(body);
    const rs = new THREE.Shape(); rs.moveTo(-5.6, 0); rs.lineTo(0, 3); rs.lineTo(5.6, 0); rs.closePath(); const rgm = new THREE.ExtrudeGeometry(rs, { depth: 9, bevelEnabled: false }); rgm.translate(0, 6, -4.5); const roof = new THREE.Mesh(rgm, roofM); roof.castShadow = true; g.add(roof);
    B.box(1.6, 0.25, 1.6, mat('concrete'), 0, 0.12, -4.8, g); B.box(1.0, 2.1, 0.08, solid([0x6a1a1a, 0x1a3a5a, 0x2a4a2a][k % 3], 0.4), 0, 1.3, -4.02, g);
    W.col(x - 5, Y, (south ? ST.sz1 + 9 : ST.sz0 - 9) - 4, x + 5, Y + 6, (south ? ST.sz1 + 9 : ST.sz0 - 9) + 4);
    for (let i = -2; i <= 2; i++) if (Math.abs(i) > 0) { const fx = x + i * 2; B.box(0.06, 0.9, 0.06, solid(0xf0f0ea, 0.5), fx, Y + 0.7, south ? ST.sz1 + 2 : ST.sz0 - 2, R); }
    return g;
  };
  let k = 0; for (let x = 186; x < ST.x1 - 8; x += 16) { house(x, false, k++); if (Math.abs(x - ST.house.x) > 4) house(x, true, k++); }
  // your house
  const mine = house(ST.house.x, true, 7); const porchL = new THREE.PointLight(0xffd8a0, 18, 0, 2); porchL.position.set(ST.house.x, Y + 2.6, ST.sz1 + 4.3); R.add(porchL);
  const nm = paint(128, 64, g => { g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#e8d8a0'; g.font = 'bold 44px Georgia'; g.textAlign = 'center'; g.fillText('47', 64, 48); }); const num = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.2), new THREE.MeshStandardMaterial({ map: nm, emissive: 0xffffff, emissiveMap: nm, emissiveIntensity: 0.6 })); num.position.set(ST.house.x + 0.9, Y + 2.2, ST.sz1 + 4.9); num.rotation.y = Math.PI; R.add(num);
  for (let x = ST.x0 + 6; x < ST.x1; x += 24) for (const z of [ST.sz0 + 0.6, ST.sz1 - 0.6]) { B.streetLamp(R, x, z, z > 15 ? Math.PI / 2 : -Math.PI / 2, true).position.y = Y + 0.25; const l = new THREE.PointLight(0xffc880, 40, 0, 1.7); l.position.set(x, Y + 6.5, z > 15 ? z - 1.4 : z + 1.4); R.add(l); W.col(x - 0.15, Y, z - 0.15, x + 0.15, Y + 7, z + 0.15); }
  for (let x = ST.x0 + 14; x < ST.x1; x += 32) { B.tree(R, x, ST.sz1 + 3, 1.4).position.y = Y + 0.25; W.col(x - 0.25, Y, ST.sz1 + 2.75, x + 0.25, Y + 5, ST.sz1 + 3.25); }
  // distant city skyline
  const skyC = paint(2048, 512, (g, W2, H2) => { g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, W2, H2); let s2 = 9; const r = () => (s2 = (s2 * 9301 + 49297) % 233280) / 233280; let x = 0; while (x < W2) { const w = 40 + r() * 90, h = H2 * (0.2 + r() * 0.7); g.fillStyle = '#0c0e12'; g.fillRect(x, H2 - h, w, h); for (let yy = H2 - h + 8; yy < H2; yy += 14) for (let xx = x + 5; xx < x + w - 6; xx += 11) if (r() < 0.3) { g.fillStyle = `rgba(255,${190 + r() * 50},${120 + r() * 60},${0.5 + r() * 0.5})`; g.fillRect(xx, yy, 5, 7); } x += w + 4; } });
  for (const [px, pz, ry] of [[256, 90, Math.PI], [256, -70, 0], [420, 15, -Math.PI / 2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(300, 75), new THREE.MeshBasicMaterial({ map: skyC, transparent: true, fog: false })); m.position.set(px, Y + 30, pz); m.rotation.y = ry; R.add(m); }

  // h2 — a big maple, roots loosened by the flood, falls across the sidewalk and road
  const tr = B.group(R, 205, Y + 0.25, ST.sz1 + 1.6, 'tree'); tr.rotation.y = Math.PI; const tip = B.group(tr, 0, 0, 0, 'tip'); const tt = B.tree(tip, 0, 0, 1.6); tt.rotation.y = 0.3; tt.position.z = 0;
  toppler(W, { id: 'h_tree', name: 'Maple tree', info: 'The flood has washed the soil out from under its roots. It\'s leaning further with every gust.', obj: tr, trigger: P => P.x > 199 && P.x < 211, delay: 0.6, fall: 1.4, cause: 'Crushed by a falling tree', landS: 'crash_wood', gain: 1.8, noCollide: true });
  // h3 — a power line down in the floodwater, and its live end thrashing on the sidewalk
  B.pole(R, 236, ST.sz0 - 1, 9.5).position.y = Y + 0.25;
  const wEnd = T => ({ x: 236 + Math.sin(T * 1.9) * 2.2, y: Y + 0.3, z: ST.sz1 - 1.5 + Math.sin(T * 1.3 + 1) * 1.3 });
  let wm = null; const wireM = solid(0x111111, 0.5);
  W.pose(c => { const e = wEnd(c.T); const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(236.9, Y + 9.2, ST.sz0 - 1), new THREE.Vector3(236.5, Y + 4, 12), new THREE.Vector3(236, Y + 0.15, 16), new THREE.Vector3((236 + e.x) / 2, Y + 0.5, (16 + e.z) / 2), new THREE.Vector3(e.x, e.y, e.z)]); if (wm) { wm.geometry.dispose(); R.remove(wm); } wm = new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.014, 5), wireM); R.add(wm); });
  zone(W, { id: 'h_water', name: 'Live floodwater', info: 'A downed power line is lying in the flooded road. The water goes live every few seconds. Stay on the sidewalk — and watch the loose end.', rect: [224, ST.rz0, 248, ST.rz1], live: T => phase(T, 3, 0.5) < 0.5, minY: Y - 1, maxY: Y + 0.3, fxAt: { x: 236, y: Y + 0.2, z: 16 }, cause: 'Electrocuted in the floodwater', period: [3, 1.5] });
  W.hazard({ id: 'h_wire', name: 'Live wire end', info: 'Thrashing across the sidewalk. Watch where it lands, then move.', at: new THREE.Vector3(236, Y + 1, ST.sz1 - 1.5), range: 40, pose() { },
    kill(P, c) { const e = wEnd(c.T); return Math.hypot(P.x - e.x, P.z - e.z) < 0.55 + P.r && P.y < Y + 0.8 ? 'Electrocuted by a downed power line' : null; },
    sound(c, A) { A.loop('hwire', 'sparks', { pos: wEnd(c.T), gain: 1 }); } });
  // h4 — a car hydroplaning down the flooded street
  const hc = mergeProp((() => { const t = new THREE.Group(); B.car(t, 0xdddddd, 1, { lightsOn: true }); return t; })()); R.add(hc);
  const HP = 17, hyd = T => { const p = phase(T, HP, 0.35) * HP; const x = ST.x1 + 10 - p * 15; const w = Math.sin(p * 1.7) * 2.5; return { x, y: Y, z: 15 + w, ry: Math.PI + Math.cos(p * 1.7) * 0.5, hide: x < ST.x0 - 10 }; };
  mover(W, { id: 'h_car', name: 'Hydroplaning car', info: 'Someone is driving far too fast for a flooded street. It slides wherever it likes.', obj: hc, path: hyd, cause: 'Hit by a hydroplaning car', loop: 'car', loopGain: 1.5, loopRate: 1.3, reach: 6, range: 120, at: new THREE.Vector3(260, Y + 1, 15), cues: [{ every: HP, at: 0.35 * HP + 6, s: 'screech', posf: c => ({ ...hyd(c.T), y: Y }), gain: 0.9 }] });
  // h5 — an open storm drain hidden under the flood
  pit(W, { id: 'h_drain', name: 'Open storm drain', info: 'The manhole cover has been lifted off by the flood. You can\'t see the hole under the brown water — but the water is swirling right there.', rect: [266, 9.6, 267.4, 11], floor: Y - 8, top: Y, cause: 'Swept into an open storm drain', m: 0 });
  const swirl = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.9, 24), new THREE.MeshBasicMaterial({ color: 0x8a9aa0, transparent: true, opacity: 0.25, depthWrite: false })); swirl.rotation.x = -Math.PI / 2; swirl.position.set(266.7, Y + 0.2, 10.3); R.add(swirl); W.pose(c => { swirl.rotation.z = -c.T * 3; });
  // h6 — a loose sheet of roofing tin flying down the street in the gusts
  const sheet = B.group(R, 0, 0, 0, 'sheet'); B.box(2.2, 0.02, 1.2, mat('rust'), 0, 0, 0, sheet);
  const SP = 9, fly = T => { const p = phase(T, SP, 0.6) * SP; if (p > 3) return { x: 0, y: Y, z: 0, hide: true }; const x = 268 + p * 12, z = ST.sz0 - 6 + p * 9; return { x, y: Y + 1.2 + Math.sin(p * 4) * 0.5, z, rx: p * 5, ry: p * 3, rz: p * 2 }; };
  mover(W, { id: 'h_sheet', name: 'Flying roof sheet', info: 'A sheet of tin torn off a roof keeps cartwheeling down the street in the gusts. Sharp edges, about every nine seconds.', obj: sheet, path: fly, cause: 'Sliced by a flying sheet of roofing tin', reach: 3, range: 80, at: new THREE.Vector3(283, Y + 1.5, 15), cues: [{ every: SP, at: 0.6 * SP, s: 'whoosh', pos: { x: 280, y: Y + 1.5, z: 12 }, gain: 1.3 }] });
  // h7 — the neighbour's basketball hoop blows over onto the sidewalk
  const hoop = B.group(R, 296, Y + 0.25, ST.sz1 - 0.6, 'hoop'); hoop.rotation.y = Math.PI; const ht = B.group(hoop, 0, 0, 0, 'tip'); B.cyl(0.07, 0.07, 3.1, B.M.darkMetal, 0, 1.55, -0.2, ht, 8); B.box(1.8, 1.05, 0.05, solid(0xf2f2f2, 0.3, 0, { transparent: true, opacity: 0.85 }), 0, 3.3, 0, ht); const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.012, 6, 20), solid(0xe06020, 0.4, 0.6)); rim.rotation.x = Math.PI / 2; rim.position.set(0, 3.05, 0.25); ht.add(rim); B.box(0.6, 0.5, 0.6, mat('concrete'), 0, 0.25, -0.2, hoop);
  toppler(W, { id: 'h_hoop', name: 'Basketball hoop', info: 'A portable hoop with no sand in its base. In this wind it\'ll go over at any second.', obj: hoop, trigger: P => P.x > 291 && P.x < 301, delay: 0.25, fall: 0.8, cause: 'Hit by a falling basketball hoop', landS: 'crash_metal', noCollide: true });
  // home
  W.inter({ id: 'home', at: new THREE.Vector3(ST.house.x, Y + 1.2, ST.sz1 + 4.4), r: 2.2, label: () => 'Unlock the front door — you\'re home', act: c => { c.log('home'); c.sfx('door', { x: ST.house.x, y: Y + 1, z: ST.sz1 + 4.4 }); } });
  B.box(2, 0.3, 4.4, mat('concrete'), ST.house.x, Y + 0.4, ST.sz1 + 2.2, R); W.col(ST.house.x - 1, Y, ST.sz1, ST.house.x + 1, Y + 0.55, ST.sz1 + 4.4);
}
