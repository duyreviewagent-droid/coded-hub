// LEVEL 4 — 18:55, rooftop parking. Thunderstorm. Your car is on the far corner of the roof, and the sky has
// started aiming at you.
import * as THREE from 'three';
import { mat, solid, paint, facade } from '../tex.js';
import * as B from '../build.js';
import { Bolt, Sparker, Burst, ringDecal, hash } from '../fx.js';
import { inBox, distXZ, G, clamp, smooth, predict, skylineCanvas } from './common.js';
import { mergeProp } from './street.js';
import { buildGarage, buildHomeStreet, stormGround, covered, L5, RAMP1, RAMP2, ST, MYCAR } from './storm2.js';

// lightning schedule: strike k lands at strikeT(k), aimed where you were 1.5 s before
const LEAD = 1.5, FIRST = 7, GAPS = 6.2;
const strikeT = k => FIRST + k * GAPS + (hash(k * 3 + 1) - 0.5) * 2.2;

export default {
  id: 'storm', name: 'The Storm', clock: '06:55 PM', place: 'Rooftop parking → home', music: 'storm',
  tip: 'If the ground glows under your feet, MOVE. Lightning hits 1.5 seconds later.',
  intro: 'Home time. Your car is down on level 5. The storm has found you.',
  build(W) {
    const R = W.root;
    const deck = mat('wetAsphalt'), conc = mat('concrete', { color: 0x8a8884 });
    B.plane(-42, -32, 42, 32, 0, deck, R); W.surf(-50, -50, 50, 50, 'wet');
    // parking lines
    const lineM = solid(0xd8d4c8, 0.4);
    for (const zr of [20, 0, -20]) for (let x = -36; x <= 36; x += 2.7) B.boxMM(x - 0.06, 0.003, zr - 2.6, x + 0.06, 0.008, zr + 2.6, lineM, R, { cast: false });
    // parapet walls (open on the east side for the ramp at z -14..-6)
    const para = (x0, z0, x1, z1) => { B.boxMM(x0, 0, z0, x1, 1.1, z1, conc, R); W.col(x0, 0, z0, x1, 1.1, z1); };
    para(-42, -32, 42, -31.4); para(-42, 31.4, 42, 32); para(-42, -32, -41.4, 32); para(41.4, -32, 42, -14); para(41.4, -6, 42, 32);
    W.col(-43, 0, -33, 43, 4, -32); W.col(-43, 0, 32, 43, 4, 33); W.col(-43, 0, -33, -42, 4, 33); W.col(42, 0, -33, 43, 4, -14); W.col(42, 0, -6, 43, 4, 33);
    // stair hut you came out of
    B.boxMM(-41.4, 0, 23, -35, 3.2, 31.4, conc, R); W.col(-41.4, 0, 23, -35, 3.2, 31.4);
    B.door(R, -35, 27, Math.PI / 2, { color: 0x5a5a5a }); const hutL = B.boxMM(-35.1, 2.5, 26.6, -34.9, 2.6, 27.4, B.emissive(0xffe8b0, 3), R); const hl = new THREE.PointLight(0xffd8a0, 14, 0, 2); hl.position.set(-34.6, 2.4, 27); R.add(hl);
    // parked cars (merged, static colliders)
    const protos = []; for (let i = 0; i < 8; i++) { const t = new THREE.Group(); B.car(t, null, i + 1); protos.push(mergeProp(t)); }
    let s = 9; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    for (const zr of [20, 0, -20]) for (let x = -34.65, i = 0; x < 36; x += 2.7, i++) {
      if (zr === -20 && Math.abs(x - 32) < 1.5) continue; // your spot
      if (r() < 0.38) continue;
      const m = protos[(((i * 3 + Math.round(zr)) % protos.length) + protos.length) % protos.length].clone(); m.rotation.y = r() < 0.5 ? Math.PI / 2 : -Math.PI / 2; m.position.set(x + 1.35, 0, zr); R.add(m); W.col(x + 1.35 - 1.0, 0, zr - 2.3, x + 1.35 + 1.0, 1.45, zr + 2.3);
    }
    // your car: grey hatch in the far corner, indicators blinking
    // light poles
    const lampLights = [];
    for (const [x, z] of [[-30, 10], [-10, 10], [10, 10], [30, 10], [-30, -10], [-10, -10], [10, -10], [30, -10]]) {
      B.cyl(0.09, 0.13, 8, solid(0x55585c, 0.5, 0.7), x, 4, z, R, 10); B.box(0.6, 0.15, 0.35, solid(0x333333, 0.5, 0.5), x, 8, z, R);
      B.box(0.5, 0.03, 0.28, B.emissive(0xffcf8a, 9), x, 7.92, z, R).castShadow = false;
      B.boxMM(x - 0.35, 0, z - 0.35, x + 0.35, 0.5, z + 0.35, conc, R); W.col(x - 0.35, 0, z - 0.35, x + 0.35, 8, z + 0.35);
      const l = new THREE.PointLight(0xffc880, 70, 0, 1.6); l.position.set(x, 7.6, z); R.add(l); lampLights.push(l);
    }
    // city at night all around
    const skyTex = new THREE.CanvasTexture(skylineCanvas(2048, 1024, { time: 'night' })); skyTex.colorSpace = THREE.SRGBColorSpace;
    let k = 0; for (let a = 0; a < Math.PI * 2; a += 0.33, k++) {
      if (Math.cos(a) > 0.2) continue;
      const d = 75 + hash(k) * 50, h = 20 + hash(k + 3) * 70, w = 14 + hash(k + 6) * 16; const f = facade(200 + k, { floors: Math.round(h / 3.4), bays: Math.round(w / 3.2), night: true, shop: false, wall: '#2a2c30' });
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.2, roughnessMap: f.rmMap, metalnessMap: f.rmMap, roughness: 1, metalness: 1 }));
      m.position.set(Math.cos(a) * d, h / 2 - 25, Math.sin(a) * d); m.rotation.y = -a; R.add(m);
    }
    // ---------- rain (rewinds with time: drops fly back up)
    const N = 5000, rp = new Float32Array(N * 6); const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaab8c8, transparent: true, opacity: 0.38 })); rain.frustumCulled = false; R.add(rain);
    const BX = 36, BY = 18;
    W.pose(c => {
      const cx = c.P.x, cz = c.P.z, cy = c.P.y; rain.visible = !covered(cx, cz);
      for (let i = 0; i < N; i++) {
        const hx = hash(i * 1.3) * BX, hz = hash(i * 2.7 + 5) * BX; const x = cx + ((hx - cx) % BX + BX) % BX - BX / 2, z = cz + ((hz - cz) % BX + BX) % BX - BX / 2;
        const y = cy - 3 + BY - ((c.T * 11 + hash(i * 0.7) * BY) % BY); const j = i * 6; rp[j] = x; rp[j + 1] = y; rp[j + 2] = z; rp[j + 3] = x + 0.08; rp[j + 4] = y + 0.55; rp[j + 5] = z + 0.03;
      }
      rg.attributes.position.needsUpdate = true;
    });
    // ---------- lightning that hunts you
    const bolt = new Bolt(R), ring = ringDecal(R, 2.1, 0xff6040), ring2 = ringDecal(R, 2.1, 0xffffff);
    const scorchT = paint(256, 256, (g, W2) => { const r2 = g.createRadialGradient(W2 / 2, W2 / 2, 4, W2 / 2, W2 / 2, W2 / 2); r2.addColorStop(0, 'rgba(0,0,0,.95)'); r2.addColorStop(0.5, 'rgba(10,8,6,.6)'); r2.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r2; g.fillRect(0, 0, W2, W2); });
    const scorch = []; for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ map: scorchT, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.visible = false; R.add(m); scorch.push(m); }
    const sparks = new Burst(R, 40, { spark: true, size: 0.12, color: 0xd8e8ff, speed: 6, up: 5, life: 1.2, seed: 61 });
    const target = (c, kk) => { const tt = strikeT(kk) - LEAD; const h = c.hist(tt); const ox = (hash(kk * 9) - 0.5) * 1.2, oz = (hash(kk * 11) - 0.5) * 1.2; const x = h.x + ox, z = h.z + oz; const cov = covered(x, z); return { x, z, cov, y: cov ? L5.ceil + 0.4 : Math.max(-30, stormGround(x, z)) }; };
    const curK = T => { let kk = Math.max(0, Math.floor((T - FIRST) / GAPS) - 1); while (strikeT(kk + 1) - LEAD <= T) kk++; return kk; };
    W.data.flash = 0;
    W.hazard({
      id: 'lightning', name: 'Lightning', at: null,
      info: 'You\'re the tallest thing on an open roof. When the ground glows and your hair stands up, move — it strikes 1.5 s later.',
      pose(o, c, g) {
        if (g) return; let kk = curK(c.T); if (strikeT(kk) - LEAD > c.T) kk--; const ok = kk >= 0;
        const ts = ok ? strikeT(kk) : -99, tg = ok ? target(c, kk) : { x: 0, z: 0 }, dt = c.T - ts;
        ring.visible = ok && !tg.cov && dt < 0 && dt > -LEAD; if (ring.visible) { const f = 1 + dt / LEAD; ring.position.set(tg.x, tg.y + 0.02, tg.z); ring.material.opacity = 0.3 + f * 0.7; ring.scale.setScalar(1.3 - f * 0.3 + Math.sin(c.T * 30) * 0.03); }
        ring2.visible = false;
        bolt.set(dt, tg.x, tg.z, kk * 7 + 1, tg.y); sparks.set(dt, tg.x, tg.y + 0.1, tg.z);
        for (let i = 0; i < scorch.length; i++) { const j = kk - i; scorch[i].visible = j >= 0 && c.T > strikeT(j); if (scorch[i].visible) { const p = target(c, j); scorch[i].position.set(p.x, p.y + 0.012 + i * 0.001, p.z); scorch[i].visible = !p.cov; scorch[i].rotation.z = j; } }
        // sky flash: the strike itself + distant sheet lightning
        let fl = dt >= 0 && dt < 0.3 ? (dt < 0.06 || (dt > 0.12 && dt < 0.2) ? 1 : 0.35) : 0;
        const dk = Math.floor(c.T / 4.3), dph = c.T - dk * 4.3; if (hash(dk * 5) < 0.45 && dph > 2 && dph < 2.25) fl = Math.max(fl, (dph < 2.08 || dph > 2.16) ? 0.45 * hash(dk) : 0.1);
        W.data.flash = fl;
      },
      kill(P, c) { const kk = curK(c.T); for (const j of [kk - 1, kk]) { if (j < 0) continue; const dt = c.T - strikeT(j); if (dt >= 0 && dt < 0.12) { const tg = target(c, j); if (!tg.cov && Math.abs(P.y - tg.y) < 2.5 && distXZ(P, tg.x, tg.z) < 2.1) return 'Struck by lightning'; } } return null; },
      ghostRing: true,
      sound(c, A) { const kk = curK(c.T); const ts = strikeT(kk), dt = c.T - ts; if (dt < 0 && dt > -LEAD) { const tg = target(c, kk); if (tg.cov) return; A.loop('charge', 'charge', { pos: { x: tg.x, y: tg.y + 0.5, z: tg.z }, gain: 0.9 * (1 + dt / LEAD) + 0.2 }); } },
      cues: [{ every: 1e9, at: 1e9, s: 'tick' }],
    });
    W.mark({ x: 0, y: 0, z: 0, r: 2.1, posf: c => ({ x: c.P.x, y: covered(c.P.x, c.P.z) ? -99 : c.P.y, z: c.P.z }), live: T => { let kk = Math.max(0, Math.floor((T - FIRST) / GAPS) - 2); for (let j = kk; j < kk + 4; j++) { const d = T - strikeT(j); if (d >= -0.05 && d < 0.15) return true; } return false; }, label: 'LIGHTNING', ly: 2.4 });
    W.mark({ x: 0, y: 0.01, z: -10, w: 8.4, d: 4.8, live: T => ((T % 3.6) + 3.6) % 3.6 < 1.4, label: 'LIVE' });
    // strike cues need per-strike positions: generate a long list up front (they're pure functions of time + history)
    const hz = W.hazards[W.hazards.length - 1];
    for (let kk = 0; kk < 400; kk++) { hz.cues.push({ t: () => strikeT(kk), s: 'crack', posf: c => { const t = target(c, kk); return { x: t.x, y: t.y + 1, z: t.z }; }, gain: 1.4 }); hz.cues.push({ t: () => strikeT(kk) + 0.9 + hash(kk) * 0.8, s: 'thunder', gain: 0.9 }); }
    // distant thunder rolls
    hz.cues.push({ every: 4.3 * 3, at: 2.6, s: 'thunder', gain: 0.5 });

    // ---------- skidding car in the lower aisle (z ≈ -10): comes up the ramp the moment you step into its lane
    const skid = mergeProp((() => { const t = new THREE.Group(); B.car(t, 0xe8e8e8, 2, { lightsOn: true }); return t; })()); R.add(skid);
    const skidL = new THREE.SpotLight(0xfff4e0, 400, 60, 0.5, 0.6, 1.2); skidL.position.set(2.3, 0.8, 0); skid.add(skidL); skidL.target.position.set(20, 0, 0); skid.add(skidL.target);
    const SK_V = 15, SK_D = 1.4, SK_X0 = 62;
    const skidPos = (c) => { const t = c.T - c.ev('skid') - SK_D; const x = SK_X0 - SK_V * t; const wob = Math.sin(t * 2.6) * 1.6 * clamp((SK_X0 - 40 - x) / 15, 0, 1); return { x, z: -10 + wob, yaw: Math.PI + Math.cos(t * 2.6) * 0.45 * clamp((SK_X0 - 40 - x) / 15, 0, 1), t }; };
    W.hazard({
      id: 'skid', name: 'Speeding car', obj: skid, ghost: true, at: new THREE.Vector3(41, 1, -10),
      info: 'Someone takes the ramp too fast every night and fishtails across the wet deck. Check the aisle before you cross it.',
      trigger: P => P.z < -6.5 && P.z > -13.5 && P.x > -36,
      pose(o, c) { const p = skidPos(c); o.visible = p.t > -SK_D && p.x > -70; o.position.set(p.x, 0, p.z); o.rotation.y = p.yaw; },
      kill(P, c) { const p = skidPos(c); if (p.t < 0 || p.x < -60) return null; if (Math.abs(P.x - p.x) < 2.4 + P.r && Math.abs(P.z - p.z) < 1.3 + P.r && P.y < 1.6) return 'Hit by a skidding car'; return null; },
      sound(c, A) { const p = skidPos(c); if (p.t > -SK_D && p.x > -60) A.loop('skidE', 'car', { pos: { x: p.x, y: 0.6, z: p.z }, gain: 1.5, rate: 1.4, ref: 5 }); },
      cues: [{ t: c => c.ev('skid') + SK_D - 0.6, s: 'horn', pos: { x: 45, y: 1, z: -10 }, gain: 1.2 }, { t: c => c.ev('skid') + SK_D + 0.5, s: 'screech', posf: c => ({ ...skidPos(c), y: 0.3 }), gain: 1.1 }],
    });
    // ---------- live puddle under a broken lamp junction (aisle, x ≈ 0)
    const pud = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshPhysicalMaterial({ color: 0x0a0c10, roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.85 })); pud.rotation.x = -Math.PI / 2; pud.scale.set(4.2, 2.4, 1); pud.position.set(0, 0.006, -10); R.add(pud);
    const jbox = B.box(0.3, 0.4, 0.2, solid(0x606468, 0.5, 0.6), 0, 0.35, -12.6, R); const jsp = new Sparker(R, 20);
    const pLive = c => ((c.T % 3.6) + 3.6) % 3.6 < 1.4;
    W.hazard({
      id: 'puddle', name: 'Live puddle', at: new THREE.Vector3(0, 0.3, -10),
      info: 'Water got into the lamp junction box. The whole puddle goes live every few seconds.',
      pose(o, c) { jsp.set(c.T, 0, 0.1, -10.3, pLive(c) ? 1 : 0.05); },
      kill(P, c) { if (!pLive(c) || P.y > 0.3) return null; const dx = (P.x - 0) / 4.2, dz = (P.z + 10) / 2.4; if (dx * dx + dz * dz < 1) return 'Electrocuted in a flooded aisle'; return null; },
      sound(c, A) { if (pLive(c)) A.loop('pudz', 'sparks', { pos: { x: 0, y: 0.2, z: -10 }, gain: 1 }); },
      cues: [{ every: 3.6, at: 0, s: 'zap', pos: { x: 0, y: 0.2, z: -10 }, gain: 0.9 }],
    });
    // ---------- billboard on the north edge collapses onto the last row
    const bbRoot = B.group(R, 18, 0, -31.2, 'bbRoot'); const bb = B.group(bbRoot, 0, 0, 0, 'bb');
    const adTex = paint(1024, 384, (g, W2, H2) => { const gr = g.createLinearGradient(0, 0, W2, H2); gr.addColorStop(0, '#103a6a'); gr.addColorStop(1, '#0a1a30'); g.fillStyle = gr; g.fillRect(0, 0, W2, H2); g.fillStyle = '#fff'; g.font = 'bold 110px Helvetica'; g.fillText('TIME IS', 60, 170); g.fillStyle = '#5fd8ff'; g.fillText('PRECIOUS', 60, 290); g.fillStyle = '#ddd'; g.font = '40px Helvetica'; g.fillText('Chronex watches — since 1952', 60, 350); });
    const panelM = new THREE.MeshStandardMaterial({ map: adTex, emissive: 0xffffff, emissiveMap: adTex, emissiveIntensity: 0.45, roughness: 0.6 });
    for (const lx of [-6, 0, 6]) B.box(0.25, 5, 0.25, B.M.darkMetal, lx, 2.5, 0, bb);
    const pm = new THREE.Mesh(new THREE.BoxGeometry(16, 6, 0.3), [B.M.darkMetal, B.M.darkMetal, B.M.darkMetal, B.M.darkMetal, panelM, B.M.darkMetal]); pm.position.set(0, 8, 0); pm.castShadow = true; bb.add(pm);
    const BB_T = 2.0, BB_D = 1.6; const bbAng = c => { const t = c.T - c.ev('bb') - BB_D; return t < 0 ? Math.sin(c.T * 1.7) * 0.01 * (c.ev('bb') < c.T ? 3 : 1) : Math.min(Math.PI / 2 - 0.04, Math.PI / 2 * (t / BB_T) ** 2); };
    const bbDeb = new Burst(R, 40, { size: 0.15, mat: solid(0x333333, 0.5, 0.7), speed: 4, up: 3, life: 99, seed: 71 });
    W.hazard({
      id: 'bb', name: 'Billboard', obj: bbRoot, ghost: true, at: new THREE.Vector3(18, 8, -31),
      info: 'Forty-knot gusts on a sail made of steel. The legs are already bending.',
      trigger: P => P.x > 7 && P.z < -16,
      pose(o, c, g) { o.getObjectByName('bb').rotation.x = bbAng(c); if (!g) bbDeb.set(c.T - c.ev('bb') - BB_D - BB_T, 18, 0.5, -22); },
      kill(P, c) { const t = c.T - c.ev('bb') - BB_D; if (t < 0 || t > BB_T + 0.05) return null; const a = bbAng(c); if (P.x + P.r < 10 || P.x - P.r > 26) return null; for (let s2 = 2; s2 <= 11; s2 += 0.5) { const y = s2 * Math.cos(a), z = -31.2 + s2 * Math.sin(a); if (y > P.y && y < P.y + P.h + 0.1 && Math.abs(z - P.z) < P.r + 0.3) return 'Crushed by a collapsing billboard'; } return null; },
      colliders(c) { return c.T - c.ev('bb') - BB_D > BB_T ? [[10, 0, -31, 26, 1.2, -19.8]] : []; },
      cues: [{ t: c => c.ev('bb'), s: 'creak', pos: { x: 18, y: 6, z: -31 }, gain: 1.6 }, { t: c => c.ev('bb') + BB_D, s: 'crash_metal', pos: { x: 18, y: 6, z: -31 }, gain: 0.6 }, { t: c => c.ev('bb') + BB_D + BB_T, s: 'impact', pos: { x: 18, y: 0.5, z: -23 }, gain: 1.6 }],
    });
    // ---------- get in your car

    W.sun({ dir: [-0.3, 0.8, 0.4], color: 0x8aa0c0, intensity: 0.35, box: 40, follow: true });
    W.env = { kind: 'outdoor', sky: { top: 0x0b0f16, horizon: 0x2a2e36, sun: [-0.3, 0.8, 0.4], night: true }, exposure: 1.1, envInt: 0.25, hemi: [0x40506a, 0x14100c, 0.35], fog: [0x161a20, 25, 150], bloom: 0.55, ao: true, room: [1.2, 4], amb: [{ name: 'rain', gain: 1.0 }, { name: 'wind', gain: 0.5 }], grade: [0.95, 1.0, 1.06], storm: true };
    W.spawn = { x: -33.6, y: 0, z: 27, yaw: -Math.PI / 2 + 0.35 };
    buildGarage(W); buildHomeStreet(W);
    W.ground = -30; W.groundFn = stormGround; W.killY = -45;
    W.data.ceilFn = P => covered(P.x, P.z) ? L5.ceil : P.y + 3;
    W.checkpoint({ id: 'cp1', name: 'Level 5, covered parking', test: P => P.x > L5.x0 + 0.5 && covered(P.x, P.z) });
    W.checkpoint({ id: 'cp2', name: 'Street level', test: P => P.x > ST.x0 && P.y < ST.y + 1 });
    W.objectives = [
      { text: 'Get off the roof', sub: 'ramp down — far east side', done: c => c.P.x > RAMP1.x0 + 1 || c.has('car') || c.has('home'), to: { x: 43, y: 0, z: -10 } },
      { text: 'Find your car on level 5', sub: 'indicators flashing', done: c => c.has('car') || c.has('home'), to: { x: MYCAR.x, y: L5.y, z: MYCAR.z } },
      { text: 'Walk home', sub: 'exit ramp, then down the street to number 47', done: c => c.has('home'), to: c => c.P.x < RAMP2.x0 - 1 && covered(c.P.x, c.P.z) ? { x: RAMP2.x0, y: L5.y, z: 15 } : { x: ST.house.x, y: ST.y, z: ST.sz1 + 4 } },
    ];
    W.goal = c => c.has('home') && c.T - c.ev('home') > 0.8;
  },
};
