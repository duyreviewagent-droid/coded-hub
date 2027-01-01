// LEVEL 3 — 12:30, 42 St station. Your platform's exit is closed. The only way out is across the tracks:
// a local train that stops, an express that doesn't, and 625 volts on the third rail.
import * as THREE from 'three';
import { mat, solid, paint } from '../tex.js';
import * as B from '../build.js';
import { Burst, Sparker, hash } from '../fx.js';
import { inBox, distXZ, G, clamp, smooth, predict } from './common.js';
import { mergeProp } from './street.js';
import { buildTunnel, buildStation2, T0, T1, S0, S1 } from './subway2.js';

const BED = -1.1, TOP = 4.2, ZA = 1.3, ZB = -1.3, CAR = 18, GAP = 0.6, NCAR = 3, TL = NCAR * CAR + (NCAR - 1) * GAP;
const RAIL3 = 2.33;

// local train on track A (eastbound): cruise, brake into the station, dwell, pull out — returns front x
const LP = 46, LOFF = 4, V0 = 18, DEC = 120, TB = 2 * DEC / V0, DWELL = 9, ACC = 1.1;
function localFront(c) {
  if (c < 0) return -90 + V0 * c;
  if (c < TB) { const a = V0 / TB; return -90 + V0 * c - 0.5 * a * c * c; }
  if (c < TB + DWELL) return 30;
  const t = c - TB - DWELL, ta = V0 / ACC; return t < ta ? 30 + 0.5 * ACC * t * t : 30 + 0.5 * ACC * ta * ta + V0 * (t - ta);
}
function localTrains(T) { const out = []; const k = Math.floor((T - LOFF) / LP); for (const kk of [k - 1, k, k + 1]) { const c = T - LOFF - kk * LP; const f = localFront(c); if (f > -320 && f - TL < 430) out.push({ f, c, k: kk }); } return out; }
// express on track B (westbound, never stops) — front x
const EP = 29, EOFF = 9, EV = 24;
function expressFront(T) { const c = ((T - EOFF) % EP + EP) % EP; return 420 - EV * c; }

export default {
  id: 'subway', name: 'The Station', clock: '12:30 PM', place: '42 St → 34 St', music: 'subway',
  tip: 'Third rail: jump over it with Space. To climb a platform, run at it and hold Space.',
  intro: 'Lunch run. Your platform\'s exit is chained shut, the other one is flooded. The way out is through the tunnel.',
  build(W) {
    const R = W.root; W.ground = BED;
    const tileW = mat('subwayTile'), conc = mat('concrete', { color: 0x8a8682 }), ball = mat('ballast');
    // ---------- platforms and track bed
    for (const [z0, z1] of [[2.6, 8.1], [-8.1, -2.6]]) { B.boxMM(-46, BED, z0, 46, 0, z1, conc, R); W.col(-46, BED, z0, 46, 0, z1); }
    B.plane(-300, -2.6, 430, 2.6, BED, ball, R);
    const edge = solid(0xe8c020, 0.6), edgeT = mat('concrete', { color: 0xd8b830 });
    for (const s of [1, -1]) { B.boxMM(-46, 0, s > 0 ? 2.6 : -3.25, 46, 0.006, s > 0 ? 3.25 : -2.6, edgeT, R, { cast: false }); B.boxMM(-46, -0.12, s > 0 ? 2.55 : -2.65, 46, 0.004, s > 0 ? 2.65 : -2.55, solid(0xd8d4cc, 0.6), R); }
    W.surf(-50, -9, 50, 9, 'concrete'); W.surf(-300, -2.6, 430, 2.6, 'gravel');
    // rails, sleepers, third rail
    const railM = solid(0x8a8580, 0.35, 0.9), tieM = mat('concrete', { color: 0x6a6662 });
    const tieGeo = new THREE.BoxGeometry(0.25, 0.14, 2.5); const nT = Math.floor(730 / 0.65);
    for (const zc of [ZA, ZB]) {
      const ties = new THREE.InstancedMesh(tieGeo, tieM, nT); const d = new THREE.Object3D();
      for (let i = 0; i < nT; i++) { d.position.set(-300 + i * 0.65, BED + 0.07, zc); d.updateMatrix(); ties.setMatrixAt(i, d.matrix); } ties.receiveShadow = true; R.add(ties);
      for (const o of [-0.72, 0.72]) { B.boxMM(-300, BED + 0.14, zc + o - 0.035, 430, BED + 0.3, zc + o + 0.035, railM, R, { cast: false }); }
    }
    for (const s of [1, -1]) {
      const z = s * RAIL3; B.boxMM(-300, BED, z - 0.05, 430, BED + 0.28, z + 0.05, solid(0x6a5a4a, 0.5, 0.8), R, { cast: false });
      B.boxMM(-300, BED + 0.34, z - 0.14, 430, BED + 0.37, z + 0.14, mat('wood', { color: 0x5a4a30 }), R, { cast: false });
      for (let x = -46; x < 46; x += 4) B.boxMM(x, BED, z - 0.04, x + 0.08, BED + 0.34, z + 0.04, solid(0x333333, 0.6), R, { cast: false });
    }
    // ---------- station box: walls, ceiling, columns
    B.boxMM(-46, BED, 8.1, 46, TOP, 8.4, tileW, R); W.col(-46, BED, 8.1, 46, TOP, 8.4);
    B.boxMM(-46, BED, -8.4, 46, TOP, -8.1, tileW, R); W.col(-46, BED, -8.4, 46, TOP, -8.1);
    B.boxMM(-46, 0, 7.7, 46, 0.9, 8.1, mat('tile', { color: 0x355a8a }), R, { cast: false });
    B.boxMM(-46, 0, -8.1, 46, 0.9, -7.7, mat('tile', { color: 0x355a8a }), R, { cast: false });
    B.plane(-46, -8.4, 31, 8.4, TOP, mat('ceilingTile'), R, false); B.plane(31, -5.2, 46, 8.4, TOP, mat('ceilingTile'), R, false);
    // end walls with tunnel mouths
    for (const sx of [-1, 1]) {
      const x = sx * 46; B.boxMM(x - 0.2, BED, 2.6, x + 0.2, TOP, 8.4, tileW, R); if (sx > 0) { B.boxMM(x - 0.2, BED, -8.4, x + 0.2, TOP, -4.4, tileW, R); B.boxMM(x - 0.2, 2.2, -4.4, x + 0.2, TOP, -2.6, tileW, R); } else B.boxMM(x - 0.2, BED, -8.4, x + 0.2, TOP, -2.6, tileW, R); B.boxMM(x - 0.2, 3.2, -2.6, x + 0.2, TOP, 2.6, tileW, R);
      W.col(x - 0.2, BED, 2.6, x + 0.2, TOP, 8.4); if (sx > 0) { W.col(x - 0.2, BED, -8.4, x + 0.2, TOP, -4.4); W.col(x - 0.2, 2.2, -4.4, x + 0.2, TOP, -2.6); } else W.col(x - 0.2, BED, -8.4, x + 0.2, TOP, -2.6);
    }
    // tunnels beyond the station
    const tun = mat('concrete', { color: 0x4a4644 });
    { const x0 = -300, x1 = -46; B.boxMM(x0, BED, 2.6, x1, 3.2, 2.9, tun, R); B.boxMM(x0, BED, -2.9, x1, 3.2, -2.6, tun, R); B.boxMM(x0, 3.2, -2.9, x1, 3.5, 2.9, tun, R); W.col(x0, BED, 2.6, x1, 3.2, 2.9); W.col(x0, BED, -2.9, x1, 3.2, -2.6); W.col(-241, BED, -3, -240, 3.2, 3); }
    for (let x = 52; x < 250; x += 30) for (const sx of [-1]) { const l = B.sph(0.07, B.emissive(x % 60 ? 0x20ff60 : 0xff2a10, 4), sx * x, 1.6, sx > 0 ? -2.5 : 2.5, R, 8); l.castShadow = false; }
    const colM = solid(0x2a4a7a, 0.45, 0.6);
    for (let x = -42; x <= 42; x += 6) { B.boxMM(x - 0.15, BED, -0.1, x + 0.15, TOP, 0.1, colM, R); W.col(x - 0.15, BED, -0.1, x + 0.15, TOP, 0.1); }
    for (let x = -40; x <= 40; x += 10) for (const z of [5.6, -5.6]) { B.boxMM(x - 0.15, 0, z - 0.15, x + 0.15, TOP, z + 0.15, colM, R); W.col(x - 0.15, 0, z - 0.15, x + 0.15, TOP, z + 0.15); }
    // station name mosaics and signs
    const nameTex = paint(1024, 256, (g, W2, H2) => { g.fillStyle = '#7a2a20'; g.fillRect(0, 0, W2, H2); g.fillStyle = '#e8dcc0'; g.fillRect(14, 14, W2 - 28, H2 - 28); g.fillStyle = '#1a1a1a'; g.font = 'bold 150px Helvetica'; g.textAlign = 'center'; g.fillText('42 ST', W2 / 2, 182); });
    for (let x = -36; x <= 36; x += 18) for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.7), new THREE.MeshStandardMaterial({ map: nameTex, roughness: 0.3 })); m.position.set(x, 2.3, s * 8.09); m.rotation.y = s > 0 ? Math.PI : 0; R.add(m); }
    const sTex = (txt, sub, col) => paint(1024, 200, (g, W2, H2) => { g.fillStyle = '#111'; g.fillRect(0, 0, W2, H2); g.fillStyle = col; g.beginPath(); g.arc(90, 100, 64, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 84px Helvetica'; g.textAlign = 'center'; g.fillText('4', 90, 130); g.textAlign = 'left'; g.font = 'bold 64px Helvetica'; g.fillText(txt, 190, 92); g.font = '44px Helvetica'; g.fillStyle = '#ccc'; g.fillText(sub, 190, 156); });
    const hang = (x, z, ry, t) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 })); m.position.set(x, 3.4, z); m.rotation.y = ry; R.add(m); const b = m.clone(); b.rotation.y = ry + Math.PI; R.add(b); };
    const tA = sTex('Downtown', 'Brooklyn Bridge · Exit closed', '#00933c'), tB = sTex('Uptown', 'Grand Central · EXIT →', '#00933c');
    for (const x of [-30, -6, 18]) { hang(x, 5.2, 0, tA); hang(x, -5.2, 0, tB); }
    // benches, bins
    for (const x of [-26, -14, 4, 16]) { B.bench(R, x, 7.4, Math.PI); W.col(x - 0.9, 0, 7.1, x + 0.9, 0.9, 7.7); B.bench(R, x + 4, -7.4, 0); W.col(x + 3.1, 0, -7.7, x + 4.9, 0.9, -7.1); }
    for (const [x, z] of [[-33, 7.5], [10, 7.5], [-20, -7.5], [8, -7.5]]) { B.trashCan(R, x, z); W.col(x - 0.3, 0, z - 0.3, x + 0.3, 1, z + 0.3); }
    // ---------- lights: fluorescent rows + point lights
    const tubeM = B.emissive(0xf4fbff, 3.2);
    for (let x = -44; x <= 44; x += 3.2) for (const z of [7.0, 4.2, -4.2, -7.0]) { const t = B.boxMM(x - 1.3, TOP - 0.12, z - 0.06, x + 1.3, TOP - 0.04, z + 0.06, tubeM, R, { cast: false, recv: false }); }
    for (let x = -40; x <= 40; x += 13.3) for (const z of [5.5, -5.5]) { const l = new THREE.PointLight(0xe8f4ff, 26, 0, 1.6); l.position.set(x, TOP - 0.5, z); R.add(l); }
    for (let x = -36; x <= 36; x += 18) { const l = new THREE.PointLight(0xd8e8f0, 6, 0, 1.8); l.position.set(x, 2.4, 0); R.add(l); }
    const key = new THREE.SpotLight(0xf0f6ff, 300, 60, 1.2, 0.8, 1.4); key.position.set(0, TOP - 0.3, 0); key.target.position.set(0, BED, 0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005; R.add(key, key.target);

    // ---------- your platform's stairs: closed
    B.stairs(R, 33, 0, 6.6, 12, 0.3, 0.6, 2.4, conc, 1);
    for (let i = 0; i < 12; i++) W.col(33 + i * 0.6, 0, 5.4, 33 + 12 * 0.6, 0.3 * (i + 1), 7.8);
    const tapeM = paint(256, 32, (g) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#111' : '#f0c020'; g.beginPath(); g.moveTo(i * 20, 0); g.lineTo(i * 20 + 20, 0); g.lineTo(i * 20, 32); g.lineTo(i * 20 - 20, 32); g.fill(); } });
    for (const y of [0.6, 1.0]) { const t = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.08), new THREE.MeshStandardMaterial({ map: tapeM, side: THREE.DoubleSide })); t.position.set(32.8, y, 6.6); t.rotation.y = Math.PI / 2; R.add(t); }
    B.box(0.06, 1.1, 2.4, solid(0x888888, 0.4, 0.9), 32.7, 0.55, 6.6, R); W.col(32.6, 0, 5.4, 32.8, 2, 7.8);
    const closed = paint(512, 256, (g) => { g.fillStyle = '#f2f0e8'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#c0281c'; g.font = 'bold 64px Helvetica'; g.textAlign = 'center'; g.fillText('EXIT CLOSED', 256, 100); g.fillStyle = '#222'; g.font = '34px Helvetica'; g.fillText('Use Uptown platform', 256, 160); g.fillText('Sorry for the inconvenience', 256, 205); });
    const cs = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), new THREE.MeshStandardMaterial({ map: closed })); cs.position.set(32.66, 1.3, 6.6); cs.rotation.y = -Math.PI / 2; R.add(cs);
    // ---------- the uptown exit: stairs up from platform B to the street
    B.stairs(R, 31.2, 0, -6.6, 16, 0.2625, 0.55, 2.4, conc, 1);
    for (let i = 0; i < 16; i++) W.col(31.2 + i * 0.55, 0, -7.8, 31.2 + 16 * 0.55, 0.2625 * (i + 1), -5.4);
    B.boxMM(40, 0, -8.1, 46, TOP, -5.4, conc, R); W.col(40, 0, -8.1, 46, TOP, -5.4);
    B.boxMM(31, 0, -5.4, 46, TOP, -5.2, tileW, R); W.col(31, 0, -5.4, 46, TOP + 3, -5.2);
    // upper concourse box above the stairs (open ceiling over the stair run)
    const up = TOP; B.boxMM(31, up + 3, -8.4, 46, up + 3.2, -5.2, conc, R);
    B.boxMM(31, up, -8.4, 46, up + 3, -8.1, tileW, R); B.boxMM(46, up, -8.4, 46.2, up + 3, -5.2, tileW, R); W.col(31, up, -8.4, 46, up + 3, -8.1); W.col(46, up, -8.4, 46.2, up + 3, -5.2);
    const exitTex = paint(512, 128, (g) => { g.fillStyle = '#0a3a1a'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#fff'; g.font = 'bold 76px Helvetica'; g.textAlign = 'center'; g.fillText('EXIT ↑', 256, 92); });
    const ex = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshStandardMaterial({ map: exitTex, emissive: 0xffffff, emissiveMap: exitTex, emissiveIntensity: 1.2 })); ex.position.set(36, 3.8, -5.45); ex.rotation.y = Math.PI; R.add(ex);
    const dayl = new THREE.PointLight(0xfff4e0, 30, 0, 1.4); dayl.position.set(44, up + 2.5, -6.8); R.add(dayl);
    B.boxMM(44.5, up, -8.1, 45.9, up + 2.8, -5.4, B.emissive(0xfff6e8, 2.2), R, { cast: false });

    // ---------- trains
    const mkTrain = (lights) => { const tmp = new THREE.Group(); for (let i = 0; i < NCAR; i++) { const c = B.subwayCar(tmp, i === 0, lights); c.position.x = -CAR / 2 - i * (CAR + GAP); if (i === NCAR - 1 && false) c.rotation.y = Math.PI; } return mergeProp(tmp); };
    const trainProto = mkTrain(true);
    const locals = [trainProto.clone(), trainProto.clone()]; locals.forEach(t => { R.add(t); t.position.set(0, 0, ZA); const hl = new THREE.PointLight(0xfff6e0, 40, 40, 1.5); hl.position.set(1, 0.2, 0); t.add(hl); });
    const express = trainProto.clone(); express.rotation.y = Math.PI; express.position.set(0, 0, ZB); R.add(express); const ehl = new THREE.PointLight(0xfff6e0, 60, 50, 1.5); ehl.position.set(1, 0.2, 0); express.add(ehl);
    W.pose(c => { const L = localTrains(c.T); locals.forEach((t, i) => { const d = L[i]; t.visible = !!d; if (d) t.position.x = d.f; }); });
    const ghostLocal = trainProto.clone(); // the ghost uses this hidden template for pose
    W.hazard({
      id: 'local', name: 'Downtown local', obj: ghostLocal, ghost: true, at: new THREE.Vector3(0, 1.5, ZA),
      info: 'Stops here every 46 seconds and waits nine. Stand behind the yellow line — the cars hang over the platform edge.',
      pose(o, c, g) { if (!g) { o.visible = false; return; } const L = localTrains(c.T).filter(d => d.f > c.P.x - 80 && d.f - TL < c.P.x + 80)[0]; o.visible = !!L; if (L) o.position.set(L.f, 0, ZA); },
      kill(P, c) { if (P.z - P.r > ZA + 1.47 || P.z + P.r < ZA - 1.47) return null; for (const d of localTrains(c.T)) if (P.x + P.r > d.f - TL && P.x - P.r < d.f + 0.3 && P.y < 3.2) { const moving = !(c.T - LOFF - d.k * LP > TB - 0.1 && c.T - LOFF - d.k * LP < TB + DWELL); if (moving) return 'Hit by the downtown local'; } return null; },
      colliders(c) { return localTrains(c.T).map(d => [d.f - TL, BED, ZA - 1.45, d.f, 3.2, ZA + 1.45]); },
      sound(c, A) { for (const d of localTrains(c.T)) { const cx = clamp(c.P.x, d.f - TL, d.f); const moving = d.c < TB || d.c > TB + DWELL; if (Math.abs(cx - c.P.x) < 140) A.loop('loc' + d.k, 'train', { pos: { x: cx, y: 0, z: ZA }, gain: moving ? 1.2 : 0.25, rate: moving ? 1 : 0.5, ref: 6 }); } },
      cues: [{ every: LP, at: LOFF - 2, s: 'trainhorn', posf: c => ({ x: -60, y: 1, z: ZA }), gain: 0.8 }, { every: LP, at: LOFF + TB - 5, s: 'brakes', pos: { x: 15, y: 0, z: ZA }, gain: 0.8 }, { every: LP, at: LOFF + TB + 0.3, s: 'door', pos: { x: 0, y: 1, z: ZA }, gain: 0.6 }],
    });
    W.hazard({
      id: 'express', name: 'Uptown express', obj: express, ghost: true, at: new THREE.Vector3(0, 1.5, ZB),
      info: 'Runs straight through at 85 km/h every 29 seconds. When you feel the wind in the tunnel, get off the tracks.',
      pose(o, c) { o.position.set(expressFront(c.T), 0, ZB); },
      kill(P, c) { const f = expressFront(c.T); if (P.z - P.r > ZB + 1.47 || P.z + P.r < ZB - 1.47 || P.y > 3.2) return null; if (P.x + P.r > f - 0.3 && P.x - P.r < f + TL) return 'Hit by the uptown express'; return null; },
      sound(c, A) { const f = expressFront(c.T); const cx = clamp(c.P.x, f, f + TL); if (Math.abs(cx - c.P.x) < 160) A.loop('exp', 'train', { pos: { x: cx, y: 0, z: ZB }, gain: 1.6, rate: 1.25, ref: 6 }); },
      cues: [{ every: EP, at: EOFF + 3.2, s: 'trainhorn', posf: c => ({ x: expressFront(c.T), y: 1, z: ZB }), gain: 1.3 }],
    });
    // third rail
    W.hazard({
      id: 'rail', name: 'Third rail', at: new THREE.Vector3(-30, -0.8, RAIL3),
      info: '625 volts DC, right along the platform edge on both sides. Never step on it — jump over it.',
      kill(P, c) { if (P.y > BED + 0.3) return null; for (const z of [RAIL3, -RAIL3]) if (Math.abs(P.z - z) < 0.06 + P.r * 0.5) return 'Electrocuted on the third rail'; return null; },
    });
    // ---------- falling ceiling panel + light fixture (platform A, x≈-20)
    const panel = B.group(R, 0, 0, 0, 'panel'); B.box(1.2, 0.05, 1.2, mat('ceilingTile', { color: 0x9a9890 }), 0, 0, 0, panel); B.box(1.25, 0.08, 0.2, solid(0xdddddd, 0.4, 0.3), 0, -0.07, 0, panel); B.box(1.2, 0.02, 0.1, B.emissive(0xf4fbff, 3), 0, -0.115, 0, panel);
    const water = new Burst(R, 30, { spark: true, size: 0.04, color: 0x9fb8c8, speed: 0.2, up: 0, life: 99, seed: 41 });
    const PN_T = Math.sqrt(2 * (TOP - 0.06) / G), PN_D = 0.35; const pnLand = c => c.evd('panel') || { x: -20, z: 5 };
    const dust = new Burst(R, 26, { size: 0.06, mat: solid(0xcfcac0, 0.9), speed: 1.8, up: 1.2, life: 99, seed: 44, shape: 'tet' });
    W.hazard({
      id: 'panel', name: 'Waterlogged ceiling', obj: panel, ghost: true, at: new THREE.Vector3(-20, TOP - 0.2, 5),
      info: 'That brown stain on the ceiling has been dripping for weeks. One more drop and the panel comes down.',
      trigger: P => P.x > -25 && P.x < -14 && P.z > 2.6,
      predict: P => predict(P, PN_T + PN_D, -23, 3.2, -17, 7.4),
      pose(o, c, g) {
        const t = c.T - c.ev('panel') - PN_D, L = pnLand(c);
        if (t < 0) { o.position.set(L.x, TOP - 0.03, L.z); o.rotation.set(Math.sin(c.T * 5) * 0.004, 0, 0); }
        else if (t < PN_T) { o.position.set(L.x, TOP - 0.03 - 0.5 * G * t * t, L.z); o.rotation.set(t * 0.5, 0, t * 0.3); }
        else { o.position.set(L.x, 0.05, L.z); o.rotation.set(0.05, 0.3, 0.02); }
        if (!g) dust.set(t - PN_T, L.x, 0.2, L.z);
      },
      kill(P, c) { const t = c.T - c.ev('panel') - PN_D; if (t < 0 || t > PN_T + 0.03) return null; const L = pnLand(c), y = TOP - 0.03 - 0.5 * G * t * t; if (inBox(P, L.x - 0.65, y - 0.15, L.z - 0.65, L.x + 0.65, y + 0.1, L.z + 0.65)) return 'Hit by a collapsing ceiling'; return null; },
      cues: [{ t: c => c.ev('panel'), s: 'creak', posf: c => ({ ...pnLand(c), y: TOP }), gain: 1.1 }, { t: c => c.ev('panel') + PN_D + PN_T, s: 'crash_wood', posf: c => ({ ...pnLand(c), y: 0.2 }), gain: 0.8 }, { t: c => c.ev('panel') + PN_D + PN_T + 0.02, s: 'glass', posf: c => ({ ...pnLand(c), y: 0.2 }), gain: 0.6 }],
    });
    // ---------- vending machine (platform B, x≈24) tips forward
    const vend = B.group(R, 24, 0, -7.75, 'vendRoot'); const vb = B.group(vend, 0, 0, 0, 'vend');
    B.box(1.0, 1.9, 0.8, solid(0xb0201a, 0.35, 0.2), 0, 0.95, 0.4, vb); const vg = B.box(0.7, 1.2, 0.02, solid(0x1a2a3a, 0.05, 0.4, { emissive: 0x8ab8e0, emissiveIntensity: 0.6 }), -0.1, 1.15, 0.81, vb); vg.castShadow = false;
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) B.box(0.1, 0.16, 0.06, solid([0xd02020, 0x2040c0, 0xe0a020, 0x20a040][j], 0.3), -0.35 + j * 0.17, 0.7 + i * 0.22, 0.74, vb);
    const VM_T = 0.9; const vmAng = c => { const t = c.T - c.ev('vend') - 0.3; return t < 0 ? 0 : Math.min(Math.PI / 2, Math.PI / 2 * (t / VM_T) ** 2); };
    const cans = new Burst(R, 20, { dims: [0.07, 0.12, 0.07], mat: solid(0xc02020, 0.3, 0.6), speed: 2, up: 1.5, life: 99, seed: 51 });
    W.col(23.5, 0, -7.75, 24.5, 1.9, -6.95);
    W.hazard({
      id: 'vend', name: 'Vending machine', obj: vend, ghost: true, at: new THREE.Vector3(24, 1.2, -7.3),
      info: 'Someone shook it for a stuck soda. It\'s balanced on two legs now.',
      trigger: P => P.x > 21 && P.x < 28 && P.z < -2.6 && P.y > -0.2,
      pose(o, c, g) { const v = o.getObjectByName('vend'); v.rotation.x = vmAng(c); v.position.set(0, 0, 0.8); if (!g) cans.set(c.T - c.ev('vend') - 0.3 - VM_T, 24, 0.3, -6.2); },
      kill(P, c) { const t = c.T - c.ev('vend') - 0.3; if (t < 0 || t > VM_T + 0.03) return null; const a = vmAng(c); if (P.x + P.r < 23.5 || P.x - P.r > 24.5) return null; for (let s = 0.3; s <= 1.9; s += 0.2) { const y = s * Math.cos(a), z = -6.95 + s * Math.sin(a); if (y > P.y && y < P.y + P.h && Math.abs(z - P.z) < P.r + 0.2) return 'Crushed by a vending machine'; } return null; },
      colliders(c) { return vmAng(c) >= Math.PI / 2 - 0.01 ? [[23.5, 0, -6.95, 24.5, 0.8, -5.05]] : []; },
      cues: [{ t: c => c.ev('vend'), s: 'creak', pos: { x: 24, y: 1.5, z: -7.5 } }, { t: c => c.ev('vend') + 0.3 + VM_T, s: 'thud', pos: { x: 24, y: 0.3, z: -6 }, gain: 1.2 }, { t: c => c.ev('vend') + 0.3 + VM_T + 0.02, s: 'glass', pos: { x: 24, y: 0.3, z: -6 }, gain: 0.7 }],
    });
    // the vending machine body pivots on its front-bottom edge
    vb.children.forEach(ch => { ch.position.z -= 0.8; });
    // ---------- goal: up the stairs
    B.boxMM(31.0, 0, -7.9, 31.15, 3.0, -5.4, solid(0x8a8c90, 0.4, 0.9), R); W.col(30.9, 0, -8.1, 31.2, 3.2, -5.3);
    const fld = paint(512, 256, (g) => { g.fillStyle = '#f2f0e8'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#c0281c'; g.font = 'bold 60px Helvetica'; g.textAlign = 'center'; g.fillText('EXIT FLOODED', 256, 96); g.fillStyle = '#222'; g.font = '32px Helvetica'; g.fillText('Use emergency walkway', 256, 156); g.fillText('to 34 St  →', 256, 200); });
    const fs = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), new THREE.MeshStandardMaterial({ map: fld })); fs.position.set(30.95, 1.4, -6.6); fs.rotation.y = -Math.PI / 2; R.add(fs);
    const wd = paint(512, 128, g => { g.fillStyle = '#0a3a1a'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#fff'; g.font = 'bold 50px Helvetica'; g.textAlign = 'center'; g.fillText('WALKWAY → 34 ST', 256, 84); });
    const wds = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.35), new THREE.MeshStandardMaterial({ map: wd, emissive: 0xffffff, emissiveMap: wd, emissiveIntensity: 1 })); wds.position.set(45.75, 2.5, -3.6); wds.rotation.y = -Math.PI / 2; R.add(wds);
    B.boxMM(45.6, -0.2, -4.4, 46.4, 0, -2.95, conc, R); W.col(45.6, BED, -4.4, 46.4, -0.2, -2.95);
    buildTunnel(W); buildStation2(W);

    W.env = { kind: 'indoor', exposure: 1.05, envInt: 0.18, hemi: [0xdfe8ef, 0x403a34, 0.18], bloom: 0.35, ao: true, room: [2.4, 2.2], amb: [{ name: 'station', gain: 0.9 }], bg: 0x050505, fog: [0x0a0c0e, 40, 160], grade: [0.98, 1.02, 1.02] };
    W.data.ceilFn = P => P.x > 46 && P.x < 200 ? 3.1 : TOP;
    W.spawn = { x: -38, y: 0, z: 5.2, yaw: -Math.PI / 2 };
    W.checkpoint({ id: 'cp1', name: 'Emergency walkway', test: P => P.x > 46.5 && P.z < -2.9 });
    W.checkpoint({ id: 'cp2', name: '34 St station', test: P => P.x > 201.5 && P.y > -0.3 && P.z < -2.6 });
    const atB = c => c.P.z < -2.6 && c.P.y > -0.3;
    W.objectives = [
      { text: 'Cross to the Uptown platform', sub: 'jump the third rail', done: c => atB(c) || c.P.x > 46 || c.has('exit'), to: { x: -20, y: 0, z: -5 } },
      { text: 'Find a way out', sub: 'the 42 St exit is flooded — walkway at the east end', done: c => c.P.x > 46 || c.has('exit'), to: { x: 46, y: 0, z: -3.6 } },
      { text: 'Walk the tunnel to 34 St', sub: '150 m — express trains run beside you', done: c => c.P.x > S0 + 1 || c.has('exit'), to: c => c.P.x < 77 ? { x: 77, y: -0.2, z: -3.7 } : c.P.x < 93 ? { x: 93, y: -0.2, z: -3.7 } : { x: S0 + 2, y: 0, z: -3.6 } },
      { text: 'Take the escalator up to the street', sub: 'east end of the uptown platform', done: c => c.has('exit'), to: c => c.P.x < 257 ? { x: 257, y: 0, z: -6.6 } : { x: S1 - 1, y: W.data.UP2, z: -6.7 } },
    ];
    W.goal = c => c.has('exit');
  },
};
