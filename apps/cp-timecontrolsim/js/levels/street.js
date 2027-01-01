// LEVEL 2 — 08:12, Westbrook Avenue. Cross town to the office. Four lanes of traffic, a construction site, movers,
// a blown sewer and a downed line between you and your desk.
import * as THREE from 'three';
import { mergeGeometries } from '../../three/addons/utils/BufferGeometryUtils.js';
import { mat, solid, paint, facade } from '../tex.js';
import * as B from '../build.js';
import { Burst, Sparker, Steam, hash } from '../fx.js';
import { inBox, distXZ, G, clamp, phase, smooth, predict, skylineCanvas } from './common.js';
import { faller, mover, pit, hitMesh, decal, clutter } from './kit.js';
import { buildNorthSide, buildPark, PARK, TOWER, POND } from './street2.js';

/** merge a prop group into one mesh per material (cars are drawn dozens of times) */
export function mergeProp(src) {
  src.updateMatrixWorld(true); const byMat = new Map(); const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  src.traverse(o => { if (!o.isMesh) return; const g = o.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); const gi = g.index ? g.toNonIndexed() : g; const list = byMat.get(o.material) || []; list.push(gi); byMat.set(o.material, list); });
  const out = new THREE.Group();
  for (const [m, list] of byMat) { const mesh = new THREE.Mesh(mergeGeometries(list), m); mesh.castShadow = !m.transparent && !(m instanceof THREE.MeshBasicMaterial); mesh.receiveShadow = true; out.add(mesh); }
  return out;
}

const SIDE = 0.15; // sidewalk height
export const CYCLE = 24, GREEN_END = 15.5, YELLOW_END = 17.5, WALK0 = 18, WALK1 = 23.5;

export default {
  id: 'street', name: 'Crosstown', clock: '08:12 AM', place: 'Westbrook Avenue → Westbrook Park', music: 'street',
  tip: 'Hold Q to slow time when you need to think. Hold G to see where things will be.',
  intro: 'Twelve minutes to get across town, through the park and into the office. Watch everything.',
  build(W) {
    const R = W.root;
    // ---------- ground
    const asph = mat('asphalt'), side = mat('sidewalk'), curb = mat('concrete', { color: 0xbbbbbb });
    B.plane(-140, -7, 260, 7, 0, asph, R);
    for (const s of [-1, 1]) {
      const z0 = s > 0 ? 7 : -11, z1 = s > 0 ? 11 : -7;
      const cuts = s > 0 ? [[-140, -47], [-45.6, 260]] : [[-140, 84], [90, 260]];
      for (const [a, b] of cuts) { B.boxMM(a, 0, z0, b, SIDE, z1, side, R, { cast: false }); W.col(a, 0, z0, b, SIDE, z1); }
      B.boxMM(-140, 0, s > 0 ? 7 : -7.18, 260, SIDE + 0.005, s > 0 ? 7.18 : -7, curb, R, { cast: false });
    }
    W.surf(-200, -200, 200, 200, 'concrete');
    // lane paint
    const white = solid(0xc4c4bc, 0.75), yel = solid(0xc89a18, 0.75);
    for (const z of [-3.5, 3.5]) for (let x = -140; x < 260; x += 12) if (Math.abs(x) > 10) B.boxMM(x, 0.004, z - 0.06, x + 3, 0.012, z + 0.06, white, R, { cast: false });
    for (const z of [-0.12, 0.12]) { B.boxMM(-140, 0.004, z - 0.06, -10, 0.012, z + 0.06, yel, R, { cast: false }); B.boxMM(10, 0.004, z - 0.06, 260, 0.012, z + 0.06, yel, R, { cast: false }); }
    for (let z = -6.4; z <= 6.4; z += 1.0) B.boxMM(-2.6, 0.004, z - 0.3, 2.6, 0.012, z + 0.3, white, R, { cast: false }); // zebra
    B.boxMM(-4.2, 0.004, -7, -3.8, 0.012, 0, white, R, { cast: false }); B.boxMM(3.8, 0.004, 0, 4.2, 0.012, 7, white, R, { cast: false });
    // ---------- buildings
    let s = 3; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    const walls = ['#8a7f72', '#a39a8c', '#6e5a4c', '#9a8f86', '#7b6f6a', '#b4aa9c', '#5d5650'];
    const side2 = mat('concrete', { color: 0x9a948c });
    const building = (x0, x1, south, h, seed, opt = {}) => {
      const w = x1 - x0, d = 18, z0 = south ? 11 : -11 - d, z1 = south ? 11 + d : -11;
      const f = facade(seed, { floors: Math.max(3, Math.round(h / 3.3)), bays: Math.max(2, Math.round(w / 3.2)), wall: opt.wall || walls[seed % walls.length], night: false });
      f.map.wrapS = f.map.wrapT = THREE.ClampToEdgeWrapping;
      const fm = new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.rmMap, metalnessMap: f.rmMap, roughness: 1, metalness: 1, envMapIntensity: 1.4 }); fm.userData.noUV = true;
      const mats = [fm, fm, side2, side2, south ? side2 : fm, south ? fm : side2];
      const g = new THREE.BoxGeometry(w, h, d); const m = new THREE.Mesh(g, mats); m.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2); m.castShadow = true; m.receiveShadow = true; R.add(m);
      W.col(x0, 0, z0, x1, h, z1);
      // cornice + storefront awning
      B.boxMM(x0 - 0.1, h - 0.3, south ? 10.8 : -11.2, x1 + 0.1, h, south ? 11 : -11, solid(0x6a6460, 0.7), R);
      if (opt.awning) { const aw = B.boxMM(x0 + 0.5, 3.0, south ? 9.6 : -11, x1 - 0.5, 3.1, south ? 11 : -9.6, solid(opt.awning, 0.8), R); aw.rotation.x = south ? -0.15 : 0.15; }
    };
    // south side (start side): apartment at x≈-55, construction gap -27..-17
    const SB = [[-140, -100, 30], [-100, -76, 22], [-76, -60, 16], [-60, -46, 24], [-46, -27, 20], [-17, -3, 14], [3, 22, 26], [22, 40, 18], [40, 64, 30], [64, 100, 20], [100, 140, 24], [140, 180, 20], [180, 220, 26], [220, 260, 22]];
    SB.forEach(([a, b, h], i) => building(a, b, true, h, 10 + i, { awning: i % 3 === 1 ? 0x2a4a3a : i % 3 === 2 ? 0x6a2a2a : null }));
    // north side: alley gap 36..44, office 44..60
    const NB = [[-140, -96, 26], [-96, -70, 18], [-70, -50, 22], [-50, -28, 15], [-28, -4, 28], [4, 20, 20], [20, 36, 24], [44, 62, 46], [62, 90, 22], [90, 120, 30], [175, 215, 26], [215, 260, 24]];
    NB.forEach(([a, b, h], i) => building(a, b, false, h, 40 + i, { awning: i % 4 === 1 ? 0x3a3a5a : null }));
    // the cross street at the crosswalk, with buildings closing the view
    B.plane(-3, -80, 3, -7, 0.0, asph, R); B.plane(-3, 7, 3, 80, 0.0, asph, R);
    for (const sz of [-1, 1]) { B.boxMM(-30, 0, sz * 82, 30, 34, sz * 96, mat('brick'), R); B.boxMM(-140, 0, sz * 11, -4, 0.15, sz * 80, side, R); }
    W.col(-4, 0, 11, 3, 6, 12); W.col(-4, 0, -12, 4, 6, -11);
    // alley floor + back wall
    B.plane(36, -30, 44, -11, 0.001, mat('concrete'), R); B.boxMM(36, 0, -31, 44, 12, -29, mat('brick'), R); W.col(36, 0, -31, 44, 12, -29);
    // construction lot: fence, crane mast, dirt
    B.plane(-27, 11, -17, 29, 0.001, mat('concrete', { color: 0x7a6a58 }), R);
    for (let x = -27; x < -17; x += 2.5) { const f = B.boxMM(x + 0.05, 0, 11.6, x + 2.45, 2.2, 11.66, solid(0x3a5a3a, 0.8, 0, { transparent: true, opacity: 0.85 }), R); } W.col(-27, 0, 11.5, -17, 2.4, 11.8);
    B.scaffold(R, -27, -17, 11.0, 11.5, 8);
    const mast = solid(0xe0b020, 0.5, 0.4);
    for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) B.cyl(0.08, 0.08, 32, mast, -22 + dx, 16, 22 + dz, R, 6);
    for (let y = 2; y < 32; y += 2.5) { B.box(1.6, 0.06, 0.06, mast, -22, y, 21.2, R); B.box(1.6, 0.06, 0.06, mast, -22, y, 22.8, R); B.box(0.06, 0.06, 1.6, mast, -22.8, y, 22, R); B.box(0.06, 0.06, 1.6, mast, -21.2, y, 22, R); }
    B.boxMM(-23, 31.5, -2, -21, 33, 26, mast, R); B.boxMM(-23, 30, 23, -21, 33, 30, solid(0x666666, 0.7), R);
    const dirt = mat('concrete', { color: 0x6a5a48 });
    // the apartment doorway behind you, and the office entrance ahead
    B.door(R, -55, 11, Math.PI, { color: 0x3a2a1e }); B.boxMM(-56.5, 2.4, 10.4, -53.5, 2.5, 11, solid(0x2a2a2a, 0.5), R);
    // ---------- street furniture
    for (let x = -130; x <= 250; x += 22) { if (x + 11 > PARK.x0 - 1 && x + 11 < PARK.x1 + 1) { B.streetLamp(R, x, 7.6, Math.PI, false); W.col(x - 0.15, 0, 7.45, x + 0.15, 7, 7.75); continue; } B.streetLamp(R, x, 7.6, Math.PI, false); B.streetLamp(R, x + 11, -7.6, 0, false); W.col(x - 0.15, 0, 7.45, x + 0.15, 7, 7.75); W.col(x + 11 - 0.15, 0, -7.75, x + 11 + 0.15, 7, -7.45); }
    for (const [x, zs] of [[-62, 1], [-47, 1], [-8, -1], [-1.5, 1], [17, -1], [31, -1], [56, -1], [-38.5, -1], [-14, 1]]) { const z = zs * 8.2; B.tree(R, x, z, 1.1); B.boxMM(x - 0.7, SIDE, z - 0.7, x + 0.7, SIDE + 0.25, z + 0.7, mat('concrete'), R); W.col(x - 0.7, 0, z - 0.7, x + 0.7, SIDE + 0.25, z + 0.7); }
    for (const [x, z] of [[-50, 7.6], [-5, -7.6], [27, -7.6], [-31, 7.6]]) { B.hydrant(R, x, z); W.col(x - 0.2, 0, z - 0.2, x + 0.2, 0.8, z + 0.2); }
    for (const [x, z, ry] of [[-44, 10.4, Math.PI], [9, -10.4, 0], [58, -10.4, 0]]) { B.bench(R, x, z, ry); W.col(x - 0.9, 0, z - 0.3, x + 0.9, 0.9, z + 0.3); }
    for (const [x, z] of [[-58, 7.7], [-6.5, 7.7], [6.5, -7.7], [45, -7.7]]) { B.trashCan(R, x, z); W.col(x - 0.3, 0, z - 0.3, x + 0.3, 1, z + 0.3); }
    // traffic lights at the crosswalk
    const tls = [B.trafficLight(R, -3.6, 7.6, 0), B.trafficLight(R, 3.6, -7.6, Math.PI)];
    const tls2 = [B.trafficLight(R, 3.6, 7.6, Math.PI / 2 + Math.PI / 2), B.trafficLight(R, -3.6, -7.6, 0)];
    for (const [x, z] of [[-3.6, 7.6], [3.6, -7.6], [3.6, 7.6], [-3.6, -7.6]]) W.col(x - 0.12, 0, z - 0.12, x + 0.12, 4.2, z + 0.12);
    const allTL = [...tls, ...tls2];
    W.pose(c => {
      const p = ((c.T % CYCLE) + CYCLE) % CYCLE; const lamp = p < GREEN_END ? 2 : p < YELLOW_END ? 1 : 0; const walk = p >= WALK0 && p < WALK1, flashing = p >= WALK1 - 3 && walk;
      for (const t of allTL) { t.userData.lamps.forEach((l, i) => l.material.emissiveIntensity = i === lamp ? 6 : 0); t.userData.walk.material.emissiveIntensity = walk && (!flashing || (c.T * 2 % 1) < 0.5) ? 3 : 0; t.userData.stop.material.emissiveIntensity = walk ? 0 : 3; }
    });
    // ---------- traffic: every car is a pure function of time (crossing time tc at x = 0)
    const LANES = [{ z: -5.25, dir: -1, v: 12.5, h: 2.3, off: 0.4 }, { z: -1.75, dir: -1, v: 11, h: 2.9, off: 1.3 }, { z: 1.75, dir: 1, v: 11.5, h: 2.6, off: 0.2 }, { z: 5.25, dir: 1, v: 13.5, h: 2.1, off: 0.9 }];
    const VIS = 110;
    const protos = []; for (let i = 0; i < 10; i++) { const tmp = new THREE.Group(); B.car(tmp, null, i, { taxi: i === 7 }); protos.push(mergeProp(tmp)); }
    const truckProto = (() => { const tmp = new THREE.Group(); const t = B.truck(tmp, 0xd8d6d0); t.scale.setScalar(0.85); return mergeProp(tmp); })();
    for (const L of LANES) { L.pool = []; const N = Math.ceil(2 * VIS / L.v / L.h) + 3; for (let i = 0; i < N; i++) { const proto = (i * 3 + Math.round(L.z)) % 13 === 5 ? truckProto : protos[(i * 7 + (L.z > 0 ? 3 : 0) + 10) % 10]; const m = proto.clone(); m.rotation.y = L.dir > 0 ? 0 : Math.PI; m.visible = false; R.add(m); L.pool.push(m); } }
    const allowed = tc => { const p = ((tc % CYCLE) + CYCLE) % CYCLE; return p > 0.2 && p < 16.6; };
    let cx0 = 0; // traffic is generated around wherever you are
    const carsAt = (L, T, cx = cx0) => { const out = []; const ta = T - cx / (L.dir * L.v); const k0 = Math.floor((ta - VIS / L.v - L.off) / L.h) - 1, k1 = Math.ceil((ta + VIS / L.v - L.off) / L.h) + 1; for (let k = k0; k <= k1; k++) { const tc = k * L.h + L.off + (hash(k * 7 + L.z) - 0.5) * 0.7; if (!allowed(tc)) continue; const x = L.dir * L.v * (T - tc); if (Math.abs(x - cx) < VIS) out.push({ k, x, tc }); } return out; };
    W.pose(c => {
      cx0 = Math.round(c.P.x / 20) * 20;
      for (const L of LANES) { for (const m of L.pool) m.visible = false; for (const car of carsAt(L, c.T)) { const m = L.pool[((car.k % L.pool.length) + L.pool.length) % L.pool.length]; m.visible = true; m.position.set(car.x, 0, L.z); } }
    });
    W.hazard({
      id: 'traffic', name: 'Traffic', at: new THREE.Vector3(-10, 1, 0),
      info: 'Four lanes, nobody slowing down. Cars only leave a gap at the crosswalk while the walk sign is on.',
      kill(P, c) { if (P.z > 7 || P.z < -7 || P.y > 1.6) return null; for (const L of LANES) { if (Math.abs(P.z - L.z) > 0.98 + P.r * 0.85) continue; for (const car of carsAt(L, c.T, P.x)) if (Math.abs(P.x - car.x) < 2.33 + P.r * 0.85) return 'Hit by a car'; } return null; }, global: true,
      sound(c, A) {
        // the four nearest cars get their own engine voice, pitched by doppler
        const near = []; for (const L of LANES) for (const car of carsAt(L, c.T, c.P.x)) { const d = Math.hypot(car.x - c.P.x, L.z - c.P.z); if (d < 45) near.push({ d, x: car.x, z: L.z, v: L.v * L.dir, key: `${L.z}|${car.k}` }); }
        near.sort((a, b) => a.d - b.d); near.slice(0, 5).forEach(n => { const toward = -Math.sign(n.x - c.P.x) * n.v; A.loop('car' + n.key, 'car', { pos: { x: n.x, y: 0.6, z: n.z }, gain: 0.9, rate: 1 + toward / 120, ref: 4 }); });
      },
    });
    // red-light runner: the moment you step onto the crosswalk, someone guns it through the light
    const runner = mergeProp((() => { const t = new THREE.Group(); B.car(t, 0x9a0a0a, 3, { lightsOn: true }); return t; })()); R.add(runner);
    const RUN_V = 21, RUN_T = 1.9;
    const runLane = c => { const d = c.evd('runner'); return d ? d.lane : LANES[3]; };
    const runX = (c, L) => L.dir * RUN_V * (c.T - c.ev('runner') - RUN_T);
    W.hazard({
      id: 'runner', name: 'Red-light runner', obj: runner, ghost: true, at: new THREE.Vector3(-30, 1, 5.25),
      info: 'Some people run red lights. Check both ways even when the sign says WALK.',
      trigger: P => Math.abs(P.x) < 3.4 && P.z < 7.1 && P.z > -7.1,
      predict: P => { const z = P.z + P.vz * RUN_T; let best = LANES[0]; for (const L of LANES) if (Math.abs(L.z - z) < Math.abs(best.z - z)) best = L; return { lane: best }; },
      pose(o, c) { const L = runLane(c); const x = runX(c, L); o.visible = Math.abs(x) < 120 && c.T >= c.ev('runner'); o.position.set(x, 0, L.z); o.rotation.y = L.dir > 0 ? 0 : Math.PI; },
      kill(P, c) { if (c.T < c.ev('runner')) return null; const L = runLane(c); const x = runX(c, L); if (Math.abs(P.z - L.z) < 1.05 + P.r && Math.abs(P.x - x) < 2.35 + P.r && P.y < 1.6) return 'Hit by a red-light runner'; return null; },
      sound(c, A) { if (c.T < c.ev('runner')) return; const L = runLane(c); const x = runX(c, L); if (Math.abs(x) < 80) A.loop('runnerL', 'car', { pos: { x, y: 0.6, z: L.z }, gain: 1.4, rate: 1.35, ref: 5 }); },
      cues: [{ t: c => c.ev('runner') + RUN_T - 1.3, s: 'horn', posf: c => ({ x: runX(c, runLane(c)), y: 1, z: runLane(c).z }), gain: 1.2 }, { t: c => c.ev('runner') + RUN_T - 0.6, s: 'screech', posf: c => ({ x: runX(c, runLane(c)), y: 0.3, z: runLane(c).z }) }],
    });

    // ---------- falling AC unit (south sidewalk, x ≈ -36)
    const ac = B.acUnit(R); const acShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ color: 0, transparent: true, depthWrite: false, map: B.blobTex() })); acShadow.rotation.x = -Math.PI / 2; R.add(acShadow);
    B.box(0.8, 0.05, 0.5, B.M.darkMetal, -36.5, 12.5, 10.75, R);
    const AC_H = 12.6 - SIDE, AC_T = Math.sqrt(2 * AC_H / G), AC_D = 0.25;
    const acLand = c => c.evd('ac') || { x: -36.5, z: 10.6 };
    const acDebris = new Burst(R, 24, { size: 0.08, mat: solid(0xcfcac0, 0.5, 0.3), speed: 3, up: 2.5, life: 99, seed: 21, gy: SIDE });
    W.hazard({
      id: 'ac', name: 'Window AC unit', obj: ac, ghost: true, at: new THREE.Vector3(-36.5, 12.5, 10.7),
      info: 'Four floors up, held in by two rusty screws and optimism.',
      trigger: P => P.x > -42 && P.x < -30 && P.z > 7,
      predict: P => predict(P, AC_T + AC_D, -40, 7.4, -33, 10.6),
      pose(o, c, g) {
        const t = c.T - c.ev('ac') - AC_D, L = acLand(c);
        if (t < 0) { o.position.set(-36.5, 12.6, 10.6); o.rotation.set(0, 0, Math.sin(c.T * 13) * 0.004); }
        else if (t < AC_T) { const f = t / AC_T; o.position.set(-36.5 + (L.x + 36.5) * f, 12.6 - 0.5 * G * t * t, 10.6 + (L.z - 10.6) * f); o.rotation.set(t * 1.5, 0, t * 0.9); }
        else { o.position.set(L.x, SIDE, L.z); o.rotation.set(0.25, 0.4, 0.1); }
        if (!g) { acShadow.visible = t > -0.05 && t < AC_T; acShadow.position.set(L.x, SIDE + 0.01, L.z); acShadow.material.opacity = clamp(t / AC_T, 0, 1) * 0.8; const sc = 3 - clamp(t / AC_T, 0, 1) * 2; acShadow.scale.setScalar(sc); acDebris.set(t - AC_T, L.x, SIDE + 0.3, L.z); }
      },
      kill(P, c) { const t = c.T - c.ev('ac') - AC_D; if (t < 0 || t > AC_T + 0.03) return null; const L = acLand(c), f = t / AC_T; const x = -36.5 + (L.x + 36.5) * f, z = 10.6 + (L.z - 10.6) * f, y = 12.6 - 0.5 * G * t * t; if (inBox(P, x - 0.4, y, z - 0.35, x + 0.4, y + 0.5, z + 0.35)) return 'Crushed by a falling air conditioner'; return null; },
      colliders(c) { const t = c.T - c.ev('ac') - AC_D; if (t < AC_T) return []; const L = acLand(c); return [[L.x - 0.45, 0, L.z - 0.4, L.x + 0.45, SIDE + 0.5, L.z + 0.4]]; },
      cues: [{ t: c => c.ev('ac'), s: 'creak', pos: { x: -36.5, y: 12.6, z: 10.6 }, gain: 1.4 }, { t: c => c.ev('ac') + AC_D + AC_T, s: 'thud', posf: c => ({ ...acLand(c), y: 0.3 }), gain: 1.4 }, { t: c => c.ev('ac') + AC_D + AC_T + 0.02, s: 'crash_metal', posf: c => ({ ...acLand(c), y: 0.3 }), gain: 0.8 }],
    });

    // ---------- swinging crane beam (x ≈ -22)
    const beamRoot = B.group(R, 0, 0, 0, 'beamRoot'); const beam = B.ibeam(beamRoot, 4.6); beam.rotation.y = Math.PI / 2;
    const cable = B.cyl(0.012, 0.012, 1, B.M.darkMetal, 0, 0, 0, R, 6);
    const BEAM_Y = 1.5, beamX = T => -22 + 5.2 * Math.sin(2 * Math.PI * T / 6.5);
    W.hazard({
      id: 'beam', name: 'Swinging steel beam', obj: beamRoot, ghost: true, at: new THREE.Vector3(-22, 2, 9),
      info: 'The crane operator is on his phone. The beam swings across the sidewalk every few seconds — time it, or duck under it.',
      pose(o, c, g) { const x = beamX(c.T); o.position.set(x, BEAM_Y, 8.9); o.rotation.z = Math.cos(2 * Math.PI * c.T / 6.5) * 0.08; if (!g) { const top = 31.5; cable.position.set((x + -22) / 2, (BEAM_Y + top) / 2, 8.9 + 0.0); cable.scale.y = top - BEAM_Y; cable.rotation.z = Math.atan2(-22 - x, top - BEAM_Y); } },
      kill(P, c) { const x = beamX(c.T); if (Math.abs(P.x - x) < 0.17 + P.r && P.z > 6.6 && P.z < 11.2 && P.y + P.h > BEAM_Y - 0.15 && P.y < BEAM_Y + 0.17) return 'Hit by a swinging steel beam'; return null; },
      cues: [{ every: 3.25, at: 3.25 / 2 - 0.4, s: 'whoosh', posf: c => ({ x: beamX(c.T + 0.4), y: 1.5, z: 8.9 }), gain: 1.2 }],
    });
    W.surf(-27, 6.9, -17, 11, 'concrete');

    // ---------- exploding manhole (x ≈ -9)
    const mh = B.manhole(R, -9, 9.0); mh.position.y = SIDE - 0.035; const cover = mh.getObjectByName('cover');
    const mhSteam = new Steam(R, 22, 0xe8e8e8); const MH_P = 7, MH_OFF = 3.5;
    const blastT = c => { const k = Math.floor((c.T - MH_OFF) / MH_P); return MH_OFF + k * MH_P; };
    W.hazard({
      id: 'manhole', name: 'Sewer vault', obj: null, at: new THREE.Vector3(-9, 0.5, 9),
      info: 'Methane is building up under that cover. It blows every seven seconds like clockwork.',
      pose(o, c) { const t = c.T - blastT(c); const yb = t < 2.5 ? Math.max(0, 11 * t - 4.9 * t * t) : 0; cover.position.y = 0.02 + yb; cover.rotation.x = yb > 0 ? t * 6 : 0; const pre = MH_P - t; mhSteam.set(c.T, -9, SIDE, 9, c.T < MH_OFF - 1.2 ? 0 : t < 2.2 ? 1.6 - t * 0.6 : pre < 1.4 ? 0.4 : 0.05, t < 2.2 ? 8 : 1.2, t < 2.2 ? 0.9 : 0.4); },
      kill(P, c) { const t = c.T - blastT(c); if (c.T >= MH_OFF && t >= 0 && t < 0.4 && distXZ(P, -9, 9) < 0.8 + P.r && P.y < 1) return 'Launched by an exploding manhole'; return null; },
      cues: [{ every: MH_P, at: MH_OFF, s: 'pop', pos: { x: -9, y: 0.3, z: 9 }, gain: 1.3 }, { every: MH_P, at: MH_OFF - 1.3, s: 'steam', pos: { x: -9, y: 0.3, z: 9 }, gain: 0.6 }, { every: MH_P, at: MH_OFF + 2.2, s: 'thud', pos: { x: -9, y: 0.3, z: 9 }, gain: 0.5 }],
    });

    W.mark({ x: -9, y: SIDE, z: 9, r: 1.1, live: T => { const t = T - MH_OFF - Math.floor((T - MH_OFF) / MH_P) * MH_P; return T >= MH_OFF && t < 0.4; }, label: 'BLAST' });
    W.mark({ x: 0, y: 0.01, z: 0, w: 5.2, d: 13.6, ly: 2.6, live: T => { const p = ((T % CYCLE) + CYCLE) % CYCLE; return p < WALK0 - 0.3 || p > WALK1; }, label: 'CARS' });
    // ---------- downed power line (north sidewalk, x ≈ 12)
    B.pole(R, 12.5, -10.6, 9.5); W.col(12.3, 0, -10.8, 12.7, 9.5, -10.4);
    const wireEnd = T => ({ x: 12 + 1.7 * Math.sin(T * 2.1 + Math.sin(T * 0.7) * 1.5), z: -8.9 + 1.75 * Math.sin(T * 1.27 + 1), y: SIDE + 0.03 });
    let wireMesh = null; const wireM = solid(0x111111, 0.5); const wsp = new Sparker(R, 20);
    W.hazard({
      id: 'wire', name: 'Downed power line', at: new THREE.Vector3(12, 1, -9),
      info: '7,200 volts thrashing across the sidewalk. Watch where the live end lands, then move.',
      pose(o, c) {
        const e = wireEnd(c.T); const top = new THREE.Vector3(13.4, 9.0, -10.6);
        const mid = new THREE.Vector3((top.x + e.x) / 2 + Math.sin(c.T * 3) * 0.5, 3.0, (top.z + e.z) / 2);
        const curve = new THREE.CatmullRomCurve3([top, new THREE.Vector3(top.x, 6, top.z + 0.2), mid, new THREE.Vector3(e.x, 0.6, e.z), new THREE.Vector3(e.x, e.y, e.z)]);
        if (wireMesh) { wireMesh.geometry.dispose(); R.remove(wireMesh); } wireMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.012, 5), wireM); wireMesh.castShadow = true; R.add(wireMesh);
        wsp.set(c.T, e.x, e.y, e.z, 1);
      },
      kill(P, c) { const e = wireEnd(c.T); if (distXZ(P, e.x, e.z) < 0.5 + P.r && P.y < 0.6) return 'Electrocuted by a downed power line'; return null; },
      sound(c, A) { const e = wireEnd(c.T); A.loop('wireS', 'sparks', { pos: e, gain: 1 }); A.loop('wireH', 'hum', { pos: e, gain: 0.6 }); },
    });

    // ---------- piano being hoisted (north sidewalk, x ≈ 24)
    const pianoRoot = B.group(R, 0, 0, 0, 'pianoRoot'); const pianoM = B.piano(pianoRoot); pianoM.position.set(0, 0, 0);
    B.boxMM(23.6, 9.6, -12, 24.4, 9.8, -8.8, B.M.darkMetal, R); B.cyl(0.12, 0.12, 0.1, B.M.darkMetal, 24, 9.5, -9.0, R, 12);
    const rope = B.cyl(0.015, 0.015, 1, solid(0xb8a888, 0.9), 24, 9, -9, R, 6);
    const PI_H = 6.2, PI_T = Math.sqrt(2 * (PI_H - SIDE) / G), PI_D = 0.2;
    const piLand = c => c.evd('piano') || { x: 24, z: -9 };
    const piSh = acShadow.clone(); piSh.material = acShadow.material.clone(); R.add(piSh); piSh.scale.set(1.8, 1, 1);
    const keysBurst = new Burst(R, 30, { dims: [0.022, 0.02, 0.14], mat: solid(0xf8f6ee, 0.3), speed: 3, up: 3, life: 99, seed: 31, gy: SIDE });
    W.hazard({
      id: 'piano', name: 'Upright piano', obj: pianoRoot, ghost: true, at: new THREE.Vector3(24, 6.5, -9),
      info: 'Two movers, one frayed rope. The rope is about to give.',
      trigger: P => P.x > 19 && P.x < 29 && P.z < -7,
      predict: P => { const p = predict(P, PI_T + PI_D, 21.5, -10.4, 26.5, -7.5); return { x: clamp(p.x, 22.5, 25.5), z: p.z }; },
      pose(o, c, g) {
        const t = c.T - c.ev('piano') - PI_D, L = piLand(c);
        if (t < 0) { o.position.set(24 + Math.sin(c.T * 0.9) * 0.05, PI_H, -9); o.rotation.set(0, Math.sin(c.T * 0.6) * 0.1, Math.sin(c.T * 1.1) * 0.02); }
        else if (t < PI_T) { const f = t / PI_T; o.position.set(24 + (L.x - 24) * f, PI_H - 0.5 * G * t * t, -9 + (L.z + 9) * f); o.rotation.set(t * 0.4, 0.1, t * 0.3); }
        else { o.position.set(L.x, SIDE - 0.1, L.z); o.rotation.set(0.12, 0.25, -0.18); }
        if (!g) { const y = o.position.y + 1.6; rope.visible = t < 0; rope.position.set(24, (9.5 + y) / 2, -9); rope.scale.y = Math.max(0.1, 9.5 - y); piSh.visible = t > -0.05 && t < PI_T; piSh.position.set(L.x, SIDE + 0.01, L.z); piSh.material.opacity = clamp(t / PI_T, 0, 1) * 0.85; keysBurst.set(t - PI_T, L.x, SIDE + 0.8, L.z); }
      },
      kill(P, c) { const t = c.T - c.ev('piano') - PI_D; if (t < 0 || t > PI_T + 0.03) return null; const L = piLand(c), f = t / PI_T; const x = 24 + (L.x - 24) * f, z = -9 + (L.z + 9) * f, y = PI_H - 0.5 * G * t * t; if (inBox(P, x - 0.8, y, z - 0.45, x + 0.8, y + 1.4, z + 0.45)) return 'Flattened by a falling piano'; return null; },
      colliders(c) { const t = c.T - c.ev('piano') - PI_D; if (t < PI_T) return []; const L = piLand(c); return [[L.x - 0.8, 0, L.z - 0.45, L.x + 0.8, 1.3, L.z + 0.45]]; },
      cues: [{ t: c => c.ev('piano'), s: 'rope', pos: { x: 24, y: 9, z: -9 }, gain: 1.3 }, { t: c => c.ev('piano') + PI_D + PI_T, s: 'piano', posf: c => ({ ...piLand(c), y: 0.5 }), gain: 1.5 }],
    });

    // ---------- delivery truck reversing out of the alley (x ≈ 40)
    const truckRoot = B.group(R, 0, 0, 0, 'truckRoot'); const tr = B.truck(truckRoot); tr.rotation.y = Math.PI / 2; // cab toward -z
    const TK = 13; const rearZ = T => { const p = ((T % TK) + TK) % TK; if (p < 3) return -12.6; if (p < 6.5) return -12.6 + smooth((p - 3) / 3.5) * 6.0; if (p < 8.5) return -6.6; if (p < 11.5) return -6.6 - smooth((p - 8.5) / 3) * 6.0; return -12.6; };
    const moving = T => { const p = ((T % TK) + TK) % TK; return (p > 3 && p < 6.5) || (p > 8.5 && p < 11.5); };
    const reversing = T => { const p = ((T % TK) + TK) % TK; return p > 3 && p < 6.5; };
    W.hazard({
      id: 'truck', name: 'Delivery truck', obj: truckRoot, ghost: true, at: new THREE.Vector3(40, 2, -12),
      info: 'The driver backs out blind every thirteen seconds. Cross the alley while the truck is pulled in.',
      pose(o, c, g) { o.position.set(40, 0, rearZ(c.T) - 3.42); if (!g) { const rv = o.getObjectByName('rev'); if (rv) rv.material.emissiveIntensity = reversing(c.T) ? 3 : 0.2; } },
      kill(P, c) { if (!moving(c.T)) return null; const z = rearZ(c.T); if (inBox(P, 38.8, 0, z - 7, 41.2, 3, z + 0.1)) return 'Run over by a reversing delivery truck'; return null; },
      colliders(c) { const z = rearZ(c.T); return [[38.8, 0, z - 7, 41.2, 3, z]]; },
      sound(c, A) { const z = rearZ(c.T); A.loop('truckE', 'car', { pos: { x: 40, y: 1, z: z - 4 }, gain: 0.6, rate: 0.7 }); if (reversing(c.T)) A.loop('truckB', 'beep', { pos: { x: 40, y: 1.5, z }, gain: 0.8 }); },
    });

    // ---------- the office
    // act 1 extras: an open cellar hatch, a cyclist on the sidewalk, a shop sign
    B.boxMM(-47, -4.5, 7.2, -45.6, -4.4, 10.8, mat('concrete'), R); B.boxMM(-47, -4.5, 7.2, -46.95, SIDE, 10.8, mat('brick'), R); B.boxMM(-45.65, -4.5, 7.2, -45.6, SIDE, 10.8, mat('brick'), R);
    const cl1 = B.box(1.4, 0.04, 1.8, B.M.darkMetal, -46.3, 0.9, 7.6, R); cl1.rotation.x = 1.3; cl1.position.set(-46.3, 0.95, 6.95);
    pit(W, { id: 's_cellar', name: 'Open cellar doors', info: 'The deli is taking a delivery. The cellar doors are wide open — a 4.5 m drop onto concrete.', rect: [-47, 7.2, -45.6, 10.8], floor: -4.4, top: SIDE, cause: 'Fell into an open cellar', m: 0 });
    const bike = B.group(R, 0, 0, 0, 'bike'); const frm = solid(0xc8202a, 0.3, 0.6);
    for (const x of [-0.55, 0.55]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 8, 24), B.M.rubber); w.position.set(x, 0.36, 0); bike.add(w); }
    const bar = B.box(1.1, 0.04, 0.04, frm, 0, 0.62, 0, bike); B.box(0.04, 0.5, 0.04, frm, -0.2, 0.62, 0, bike).rotation.z = 0.3; B.box(0.04, 0.5, 0.04, frm, 0.45, 0.7, 0, bike).rotation.z = -0.3;
    B.cyl(0.17, 0.2, 0.62, solid(0x1a2a6a, 0.7), -0.05, 1.25, 0, bike, 10).rotation.z = -0.5; B.sph(0.13, solid(0xc8957a, 0.6), 0.22, 1.62, 0, bike, 10); B.sph(0.15, solid(0xf0f0f0, 0.3), 0.22, 1.69, 0, bike, 10).scale.y = 0.7;
    const CYP = 14; const cyc = T => { const p = phase(T, CYP, 0.2) * CYP; const x = -66 + p * 8.5; return { x, y: SIDE, z: 8.4 + Math.sin(p * 0.9) * 0.6, ry: 0, hide: x > -3 }; };
    mover(W, { id: 's_bike', name: 'Cyclist on the sidewalk', info: 'A courier riding on the sidewalk at 30 km/h with earbuds in. Every fourteen seconds.', obj: bike, path: cyc, cause: 'Hit by a speeding cyclist', reach: 3, loop: 'whoosh', loopGain: 0, at: new THREE.Vector3(-40, 1, 8.4), range: 100, cues: [{ every: CYP, at: 0.2 * CYP + 1, s: 'ui', pos: { x: -55, y: 1, z: 8.4 }, gain: 1.2 }] });
    const shopSign = B.group(R, 0, 0, 0, 'shopsign'); const sst = paint(512, 160, g => { g.fillStyle = '#7a1a14'; g.fillRect(0, 0, 512, 160); g.fillStyle = '#f2e6c8'; g.font = 'bold 74px Georgia'; g.textAlign = 'center'; g.fillText("TONY'S DELI", 256, 104); });
    B.box(2.6, 0.8, 0.12, new THREE.MeshStandardMaterial({ map: sst, roughness: 0.5 }), 0, 0.4, 0, shopSign);
    faller(W, { id: 's_sign', name: 'Deli sign', info: 'Hanging off one rusty bracket over the sidewalk.', obj: shopSign, x: -52, y: 3.6, z: 10.6, ground: SIDE, trigger: P => P.x > -54.5 && P.x < -49 && P.z > 7, aim: [-54, 7.6, -50, 10.4], delay: 0.3, cause: 'Hit by a falling shop sign', landS: 'crash_metal', gain: 1.2, restRot: [1.4, 0.2, 0.1] });
    // acts 2 and 3
    buildNorthSide(W); buildPark(W);
    W.inter({ id: 'exit', at: new THREE.Vector3(TOWER.x, 1.2, PARK.z0 - 7.6), r: 2.4, label: () => 'Go inside — you made it to work', act: c => { c.log('exit'); c.sfx('door', { x: TOWER.x, y: 1, z: PARK.z0 - 8 }); } });
    W.groundFn = (x, z) => { const dx = (x - POND.x) / POND.rx, dz = (z - POND.z) / POND.rz; if (dx * dx + dz * dz < 0.85) return -3.2; if (x > PARK.x0 && x < PARK.x1 && z < PARK.z1 && z > PARK.z0 - 9) return SIDE; return 0; };
    // ---------- far skyline + bounds
    const sky = new THREE.CanvasTexture(skylineCanvas()); sky.colorSpace = THREE.SRGBColorSpace;
    for (const sx of [-1, 1]) { const bd = new THREE.Mesh(new THREE.PlaneGeometry(160, 70), new THREE.MeshBasicMaterial({ map: sky, fog: false })); bd.position.set(sx * 150, 25, 0); bd.rotation.y = -sx * Math.PI / 2; R.add(bd); }
    W.col(-72, 0, -12, -71, 10, 12); W.col(176, 0, -12, 177, 10, 12); W.col(-72, 0, 11, 177, 10, 12); W.col(-72, 0, -12, PARK.x0, 10, -11.2); W.col(PARK.x1, 0, -12, 177, 10, -11.2);

    W.sun({ dir: [0.55, 0.62, 0.55], color: 0xfff0d8, intensity: 5.5, box: 34, follow: true });
    W.env = { kind: 'outdoor', sky: { top: 0x3f74b8, horizon: 0xcfdde8, sun: [0.55, 0.62, 0.55] }, exposure: 0.9, envInt: 0.8, hemi: [0xcfe0ff, 0x6a6458, 0.6], fog: [0xc8d4dc, 60, 260], bloom: 0.2, ao: true, room: [0.9, 5], amb: [{ name: 'city', gain: 0.9 }], grade: [1.0, 1.0, 1.0] };
    W.spawn = { x: -55, y: SIDE, z: 9.8, yaw: -Math.PI / 2 };
    W.checkpoint({ id: 'cp1', name: 'North side of Westbrook', test: P => P.z < -7.3 && P.x > -6 && P.x < 12 });
    W.checkpoint({ id: 'cp2', name: 'Westbrook Park gate', test: P => P.z < PARK.z1 - 1 && P.x > PARK.x0 && P.x < PARK.x1 });
    const past = (c, id) => c.has('exit') || (W.cps && c.P.z < -7.3 && c.P.x > (id === 1 ? -6 : PARK.x0 - 2));
    W.objectives = [
      { text: 'Walk to the crosswalk', sub: 'east along the sidewalk', done: c => c.P.x > -5 || c.P.z < -7 || c.has('exit'), to: { x: -2.5, y: 0, z: 8.2 } },
      { text: 'Cross Westbrook Avenue', sub: 'wait for the WALK sign', done: c => (c.P.z < -7.2 && c.P.x > -10) || c.has('exit'), to: { x: 0, y: 0, z: -8.5 } },
      { text: 'Head east to Westbrook Park', sub: '130 m — road works ahead', done: c => (c.P.z < PARK.z1 - 0.5 && c.P.x > PARK.x0) || c.has('exit'), to: { x: (PARK.gate0 + PARK.gate1) / 2, y: 0, z: PARK.z1 - 1 } },
      { text: 'Cross the park to the office tower', sub: 'Halvorsen & Co.', done: c => c.has('exit'), to: { x: TOWER.x, y: 0, z: PARK.z0 - 7 } },
    ];
    W.goal = c => c.has('exit') && c.T - c.ev('exit') > 0.6;
  },
};
