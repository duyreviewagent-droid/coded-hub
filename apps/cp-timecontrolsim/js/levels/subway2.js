// Chapter 3, acts 2 and 3: the emergency walkway through the tunnel to 34 St, and 34 St station.
import * as THREE from 'three';
import { mat, solid, paint } from '../tex.js';
import * as B from '../build.js';
import { clamp, phase, smooth } from './common.js';
import { faller, mover, zone, pit, decal, clutter, ceilingLight } from './kit.js';
import { hash } from '../fx.js';

export const BED = -1.1, TOP = 4.2, ZB = -1.3;
export const T0 = 46, T1 = 200, S0 = 200, S1 = 290; // tunnel, station 2
const CW0 = -4.4, CW1 = -2.95, CWY = -0.2;          // catwalk z range + height

export function buildTunnel(W) {
  const R = W.root; const tun = mat('concrete', { color: 0x4a4644 }), dark = mat('concrete', { color: 0x3a3836 }), grime = solid(0x2a2622, 0.95);
  // walls and roof (north side widened for the walkway)
  B.boxMM(T0, BED, 2.6, T1, 3.2, 2.9, tun, R); W.col(T0, BED, 2.6, T1, 3.2, 2.9);
  B.boxMM(T0, BED, -4.8, T1, 3.2, -4.4, tun, R); W.col(T0, BED, -4.8, T1, 3.2, -4.4);
  B.boxMM(T0, 3.2, -4.8, T1, 3.5, 2.9, dark, R);
  B.plane(T0, -4.4, T1, -2.6, BED, mat('ballast'), R);
  // the walkway: concrete ledge with a rail on the wall, broken in two places
  const walk = (a, b) => { B.boxMM(a, BED, CW0, b, CWY, CW1, mat('concrete', { color: 0x6a6660 }), R); W.col(a, BED, CW0, b, CWY, CW1); B.cyl(0.025, 0.025, b - a, B.M.yellow, (a + b) / 2, CWY + 0.95, CW0 + 0.06, R, 6).rotation.z = Math.PI / 2; for (let x = a + 1; x < b; x += 2.5) B.box(0.04, 0.95, 0.04, B.M.yellow, x, CWY + 0.47, CW0 + 0.06, R); };
  walk(T0, 78); walk(92, T1);
  W.surf(T0, CW0, T1, CW1, 'concrete');
  // t1 — a section of tunnel lining caved in onto the walkway: the only way past is along the express track
  for (let i = 0; i < 26; i++) { const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4 + hash(i) * 0.7, 0), mat('concrete', { color: 0x5a5650 })); rk.position.set(78.5 + hash(i + 3) * 13, BED + hash(i + 5) * 3.2, CW0 + 0.3 + hash(i + 9) * 1.2); rk.rotation.set(hash(i) * 3, hash(i + 1) * 3, 0); rk.castShadow = true; R.add(rk); }
  W.col(78, BED, CW0, 92, 3.2, -2.62);
  const warn = paint(512, 200, g => { g.fillStyle = '#f2c414'; g.fillRect(0, 0, 512, 200); g.fillStyle = '#111'; g.font = 'bold 50px Helvetica'; g.textAlign = 'center'; g.fillText('WALKWAY CLOSED', 256, 80); g.font = '32px Helvetica'; g.fillText('Express trains every 30 s', 256, 140); });
  const ws = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.35), new THREE.MeshStandardMaterial({ map: warn })); ws.position.set(77.9, 1.0, -3.7); ws.rotation.y = -Math.PI / 2; R.add(ws);
  // t2 — burst steam main over the walkway
  zone(W, { id: 't_steam', name: 'Steam main', info: 'The city steam main runs through this tunnel and one joint is blowing. Wait for a gap.', rect: [103.5, CW0, 106, CW1], live: T => phase(T, 4.6, 0.2) < 0.4, minY: CWY - 1, maxY: CWY + 2, fx: 'steam', fxAt: { x: 104.8, y: CWY + 1.8, z: -4.2 }, steamH: 1.2, steamW: 0.9, cause: 'Scalded by a burst steam main', period: [4.6, 3.7], floorY: CWY });
  B.cyl(0.18, 0.18, T1 - T0, solid(0x5a3a2a, 0.7, 0.5), (T0 + T1) / 2, 2.6, -4.2, R, 10).rotation.z = Math.PI / 2;
  // t3 — water pouring through a crack onto a split cable on the walkway
  const drip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.08, 3.4, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x9ab0c0, transparent: true, opacity: 0.35, depthWrite: false })); drip.position.set(131, 1.5, -3.6); R.add(drip);
  const pud = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.4), new THREE.MeshPhysicalMaterial({ color: 0x14120f, roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.6 })); pud.rotation.x = -Math.PI / 2; pud.position.set(131, CWY + 0.008, -3.68); R.add(pud);
  W.surf(129, CW0, 133, CW1, 'wet');
  zone(W, { id: 't_cable', name: 'Split power cable', info: 'Water is running onto a split signal cable. The puddle goes live every few seconds.', rect: [129, CW0, 133, CW1], live: T => phase(T, 3.6, 0.7) < 0.45, minY: CWY - 0.5, maxY: CWY + 0.35, fxAt: { x: 132.2, y: CWY + 0.05, z: -4.0 }, cause: 'Electrocuted on the tunnel walkway', period: [3.6, 1.0] });
  // t4 — a chunk of the tunnel lining drops onto the walkway
  const lining = B.group(R, 0, 0, 0, 'lining'); const ln = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), mat('concrete', { color: 0x5a5650 })); ln.scale.set(1.4, 0.6, 0.9); ln.position.y = 0.3; ln.castShadow = true; lining.add(ln);
  faller(W, { id: 't_lining', name: 'Loose tunnel lining', info: 'The concrete lining above the walkway is spalling. A big piece is about to let go.', obj: lining, x: 150, y: 3.1, z: -3.7, ground: CWY, trigger: P => P.x > 146 && P.x < 154 && P.z < -2.9, aim: [146.5, CW0 + 0.4, 153.5, CW1 - 0.2], delay: 0.15, cause: 'Hit by falling tunnel lining', landS: 'thud', debris: { n: 26, size: 0.07, mat: solid(0x5a5650, 0.9) } });
  // t5 — a cable bundle squeezes the walkway right to the edge: the express clears you by centimetres
  B.boxMM(165, CWY, CW0, 180, 2.4, -3.3, solid(0x1a1a1a, 0.6), R); W.col(165, CWY, CW0, 180, 2.4, -3.3);
  for (let i = 0; i < 6; i++) B.cyl(0.07, 0.07, 15, solid([0x222222, 0x8a2a1a, 0x1a3a6a][i % 3], 0.5), 172.5, CWY + 0.3 + i * 0.32, -3.4, R, 8).rotation.z = Math.PI / 2;
  const sq = paint(512, 200, g => { g.fillStyle = '#c0281c'; g.fillRect(0, 0, 512, 200); g.fillStyle = '#fff'; g.font = 'bold 46px Helvetica'; g.textAlign = 'center'; g.fillText('NO CLEARANCE', 256, 80); g.font = '30px Helvetica'; g.fillText('Do not enter when trains approach', 256, 140); });
  const sqm = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.35), new THREE.MeshStandardMaterial({ map: sq })); sqm.position.set(164.9, 1.2, -3.7); sqm.rotation.y = -Math.PI / 2; R.add(sqm);
  // dim caged work lights + signals
  for (let x = T0 + 8; x < T1; x += 14) { const flick = x > 180 ? (T => hash(Math.floor(T * 10) + x) > 0.4 ? 1 : 0.05) : null; B.sph(0.06, B.emissive(0xffd8a0, 4), x, 2.4, -4.35, R, 8).castShadow = false; const l = new THREE.PointLight(0xffc888, 5, 16, 1.8); l.position.set(x, 2.3, -4.0); R.add(l); if (flick) W.pose(c => { l.intensity = 5 * flick(c.T); }); }
  for (let x = T0 + 20; x < T1; x += 40) B.sph(0.07, B.emissive(0x20ff60, 4), x, 1.6, 2.5, R, 8).castShadow = false;
  for (let i = 0; i < 10; i++) decal(W, T0 + 10 + i * 15, CWY + 0.004, -3.7, 2.5, 1.2, { opacity: 0.8 });
}

export function buildStation2(W) {
  const R = W.root; const tileW = mat('subwayTile', { color: 0xe8e2d0 }), conc = mat('concrete', { color: 0x8a8682 });
  const edgeT = mat('concrete', { color: 0xd8b830 });
  for (const [z0, z1] of [[2.6, 8.1], [-8.1, -2.6]]) { B.boxMM(S0, BED, z0, S1, 0, z1, conc, R); W.col(S0, BED, z0, S1, 0, z1); }
  for (const s of [1, -1]) B.boxMM(S0, 0, s > 0 ? 2.6 : -3.25, S1, 0.006, s > 0 ? 3.25 : -2.6, edgeT, R, { cast: false });
  W.surf(S0, -9, S1, 9, 'concrete');
  B.boxMM(S0, BED, 8.1, S1, TOP, 8.4, tileW, R); W.col(S0, BED, 8.1, S1, TOP, 8.4);
  B.boxMM(S0, BED, -8.4, S1, TOP, -8.1, tileW, R); W.col(S0, BED, -8.4, S1, TOP, -8.1);
  for (const z of [7.9, -7.9]) B.boxMM(S0, 0, z - 0.2, S1, 0.9, z + 0.2, mat('tile', { color: 0x8a3a2a }), R, { cast: false });
  B.plane(S0, -8.4, 258, 8.4, TOP, mat('ceilingTile'), R, false); B.plane(258, -5.2, S1, 8.4, TOP, mat('ceilingTile'), R, false);
  // end walls; the west one has the walkway door
  B.boxMM(S0 - 0.2, BED, 2.6, S0 + 0.2, TOP, 8.4, tileW, R); W.col(S0 - 0.2, BED, 2.6, S0 + 0.2, TOP, 8.4);
  B.boxMM(S0 - 0.2, BED, -8.4, S0 + 0.2, TOP, CW0, tileW, R); W.col(S0 - 0.2, BED, -8.4, S0 + 0.2, TOP, CW0);
  B.boxMM(S0 - 0.2, 3.2, -2.6, S0 + 0.2, TOP, 2.6, tileW, R); B.boxMM(S0 - 0.2, 2.2, CW0, S0 + 0.2, TOP, -2.6, tileW, R);
  B.boxMM(S1 - 0.2, BED, 2.6, S1 + 0.2, TOP, 8.4, tileW, R); W.col(S1 - 0.2, BED, 2.6, S1 + 0.2, TOP, 8.4); B.boxMM(S1 - 0.2, BED, -8.4, S1 + 0.2, TOP, -2.6, tileW, R); W.col(S1 - 0.2, BED, -8.4, S1 + 0.2, TOP, -2.6); B.boxMM(S1 - 0.2, 3.2, -2.6, S1 + 0.2, TOP, 2.6, tileW, R);
  // the walkway comes in a little below the platform: a short step up
  B.boxMM(S0, CWY, CW0, S0 + 1.2, 0, -2.62, conc, R);
  // east tunnel beyond
  const tun = mat('concrete', { color: 0x4a4644 }); B.boxMM(S1, BED, 2.6, 430, 3.2, 2.9, tun, R); B.boxMM(S1, BED, -2.9, 430, 3.2, -2.6, tun, R); B.boxMM(S1, 3.2, -2.9, 430, 3.5, 2.9, tun, R); W.col(S1, BED, 2.6, 430, 3.2, 2.9); W.col(S1, BED, -2.9, 430, 3.2, -2.6); W.col(420, BED, -3, 421, 3.2, 3);
  const colM = solid(0x6a2a1a, 0.45, 0.6);
  for (let x = S0 + 4; x < S1; x += 6) { B.boxMM(x - 0.15, BED, -0.1, x + 0.15, TOP, 0.1, colM, R); W.col(x - 0.15, BED, -0.1, x + 0.15, TOP, 0.1); }
  for (let x = S0 + 6; x < S1 - 4; x += 10) for (const z of [5.6, -5.6]) { if (z < 0 && x > 255) continue; B.boxMM(x - 0.15, 0, z - 0.15, x + 0.15, TOP, z + 0.15, colM, R); W.col(x - 0.15, 0, z - 0.15, x + 0.15, TOP, z + 0.15); }
  const nameTex = paint(1024, 256, (g, W2, H2) => { g.fillStyle = '#2a4a2a'; g.fillRect(0, 0, W2, H2); g.fillStyle = '#e8dcc0'; g.fillRect(14, 14, W2 - 28, H2 - 28); g.fillStyle = '#1a1a1a'; g.font = 'bold 150px Helvetica'; g.textAlign = 'center'; g.fillText('34 ST', W2 / 2, 182); });
  for (let x = S0 + 10; x < S1 - 6; x += 18) for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.7), new THREE.MeshStandardMaterial({ map: nameTex, roughness: 0.3 })); m.position.set(x, 2.3, s * 8.09); m.rotation.y = s > 0 ? Math.PI : 0; R.add(m); }
  for (let x = S0 + 2; x < S1; x += 3.2) for (const z of [7.0, 4.2, -4.2, -7.0]) { if (z < 0 && x > 257 && z < -5) continue; B.boxMM(x - 1.3, TOP - 0.12, z - 0.06, x + 1.3, TOP - 0.04, z + 0.06, B.emissive(0xf4fbff, x > 230 && x < 236 ? 0.3 : 3), R, { cast: false, recv: false }); }
  for (let x = S0 + 8; x < S1; x += 14) for (const z of [5.5, -5.5]) { const l = new THREE.PointLight(0xe8f4ff, 22, 0, 1.6); l.position.set(x, TOP - 0.5, z); R.add(l); }
  for (const x of [212, 236]) { B.bench(R, x, -7.4, 0); W.col(x - 0.9, 0, -7.7, x + 0.9, 0.9, -7.1); }
  for (let i = 0; i < 6; i++) decal(W, S0 + 8 + i * 13, 0.005, -5 + (i % 2) * 2, 3, 1.6, { opacity: 0.7 });
  // u1 — flooded stretch of platform with a downed light fitting in it
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(13, 5.4), new THREE.MeshPhysicalMaterial({ color: 0x1a1814, roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.55 })); fl.rotation.x = -Math.PI / 2; fl.position.set(221.5, 0.01, -5.4); R.add(fl);
  W.surf(215, -8.1, 228, -2.6, 'wet');
  B.box(1.2, 0.08, 0.2, solid(0xdddddd, 0.4, 0.3), 222, 0.05, -6.2, R).rotation.y = 0.4;
  zone(W, { id: 'u_flood', name: 'Flooded platform', info: 'A water main broke upstairs. A fluorescent fitting fell into the flood and still has power — it arcs every few seconds.', rect: [215, -8.1, 228, -2.6], live: T => phase(T, 4.2, 0.1) < 0.4, maxY: 0.35, minY: -0.5, fxAt: { x: 222, y: 0.08, z: -6.2 }, cause: 'Electrocuted in the flooded station', period: [4.2, 3.8] });
  // u2 — ceiling panel
  const panel = B.group(R, 0, 0, 0, 'panel2'); B.box(1.2, 0.05, 1.2, mat('ceilingTile', { color: 0x8a8880 }), 0, 0.03, 0, panel); B.box(1.25, 0.08, 0.2, solid(0xdddddd, 0.4, 0.3), 0, 0.09, 0, panel);
  faller(W, { id: 'u_panel', name: 'Sagging ceiling', info: 'The flood upstairs has soaked through. The ceiling here is bulging.', obj: panel, x: 240, y: TOP - 0.1, z: -5, trigger: P => P.x > 234 && P.x < 246 && P.z < -2.6, aim: [236, -7.6, 244, -3.2], delay: 0.2, cause: 'Hit by a collapsing ceiling', landS: 'crash_wood', noCollide: true });
  // u3 — the exit: a stopped escalator with a missing section of steps
  const ESC0 = 258, N = 16, RISE = 0.2625, RUN = 0.55, EZ0 = -7.8, EZ1 = -5.4;
  for (let i = 0; i < N; i++) { if (i >= 6 && i <= 8) continue; B.boxMM(ESC0 + i * RUN, i * RISE - 0.15, EZ0, ESC0 + (i + 1) * RUN, (i + 1) * RISE, EZ1, solid(0x5a5c60, 0.4, 0.8), R); W.col(ESC0 + i * RUN, i * RISE - 0.6, EZ0, ESC0 + (i + 1) * RUN, (i + 1) * RISE, EZ1); for (let k = 0; k < 8; k++) B.box(0.008, 0.01, 2.3, solid(0x333333, 0.5), ESC0 + i * RUN + 0.05 + k * 0.06, (i + 1) * RISE + 0.004, (EZ0 + EZ1) / 2, R); }
  B.boxMM(ESC0 - 0.1, -6, EZ0, ESC0 + 6 * RUN, -5.9, EZ1, solid(0x222222, 0.6, 0.8), R);
  for (let k = 0; k < 4; k++) { const g = B.cyl(0.4, 0.4, 2.2, solid(0x3a3c40, 0.5, 0.9), ESC0 + 6.5 * RUN + k * 0.3, 1.3 - k * 0.9, (EZ0 + EZ1) / 2, R, 12); g.rotation.x = Math.PI / 2; }
  for (const z of [EZ0 - 0.1, EZ1 + 0.1]) { const rail = B.box(N * RUN * 1.12, 0.9, 0.12, solid(0x2a2c30, 0.4, 0.7), ESC0 + N * RUN / 2, N * RISE / 2 + 0.5, z, R); rail.rotation.z = Math.atan2(RISE, RUN); W.col(ESC0, 0, z - 0.06, ESC0 + N * RUN, N * RISE + 1.1, z + 0.06); }
  W.hole(ESC0 + 6 * RUN, EZ0, ESC0 + 9 * RUN, EZ1, -6, 0); // (the void under the missing steps)
  pit(W, { id: 'u_esc', name: 'Missing escalator steps', info: 'Three steps were pulled for repair. Below them: the escalator\'s gears, six metres down. Jump it.', rect: [ESC0 + 6 * RUN, EZ0, ESC0 + 9 * RUN, EZ1], floor: -6, top: 1.6, cause: 'Fell into the escalator machinery', m: 0 });
  const UP = N * RISE; B.boxMM(ESC0 + N * RUN, 0, -8.1, S1, UP, -5.2, conc, R); W.col(ESC0 + N * RUN, 0, -8.1, S1, UP, -5.2);
  B.boxMM(ESC0 - 1, 0, -5.4, S1, TOP, -5.2, tileW, R); W.col(ESC0 - 1, 0, -5.4, S1, TOP + 3, -5.2);
  B.boxMM(ESC0, UP + 3, -8.4, S1, UP + 3.2, -5.2, conc, R); B.boxMM(ESC0, UP, -8.4, S1, UP + 3, -8.1, tileW, R);
  const dayl = new THREE.PointLight(0xfff4e0, 40, 0, 1.4); dayl.position.set(S1 - 2, UP + 2.5, -6.8); R.add(dayl);
  B.boxMM(S1 - 0.5, UP, -8.1, S1 - 0.1, UP + 2.8, -5.4, B.emissive(0xfff6e8, 2.4), R, { cast: false });
  // u4 — the security shutter at the top is jammed and keeps dropping
  const sh = B.group(R, 0, 0, 0, 'shutter'); for (let i = 0; i < 14; i++) B.box(0.08, 0.2, 2.7, solid(0x8a8c90, 0.4, 0.9), 0, 0.1 + i * 0.2, 0, sh);
  const SP = 5.5; const shY = T => { const p = phase(T, SP, 0.2) * SP; if (p < 0.35) return UP + 2.85 - (p / 0.35) ** 2 * 2.85; if (p < 1.5) return UP; if (p < 3.5) return UP + smooth((p - 1.5) / 2) * 2.85; return UP + 2.85; };
  mover(W, { id: 'u_shutter', name: 'Security shutter', info: 'The roll-down shutter\'s brake has failed. It drops like a guillotine every few seconds — go right after it rolls back up.', obj: sh, path: T => ({ x: S1 - 4, y: shY(T) - 0, z: -6.75 }), danger: T => { const p = phase(T, SP, 0.2) * SP; return p < 0.4; }, cause: 'Crushed by a falling security shutter', reach: 3, at: new THREE.Vector3(S1 - 4, UP + 1.5, -6.75),
    solidWhen: T => shY(T) < UP + 1.9, cues: [{ every: SP, at: 0.2 * SP + 0.35, s: 'crash_metal', pos: { x: S1 - 4, y: UP + 1, z: -6.75 }, gain: 0.9 }, { every: SP, at: 0.2 * SP + 1.6, s: 'whoosh', pos: { x: S1 - 4, y: UP + 1.5, z: -6.75 }, gain: 0.7 }] });
  W.hazard({ id: 'exit', name: 'Exit', at: null, trigger: P => P.x > S1 - 2.2 && P.y > UP - 0.3 && P.z < -5.2, pose() { } });
  W.data.UP2 = UP;
}
