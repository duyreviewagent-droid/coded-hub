// Crystalize — traffic. Procedural cars (extruded side profiles, glass cabins, real wheels), instanced per
// model. Moving cars use the Intelligent Driver Model: they follow the car ahead, stop at red lights and
// brake for you. Parked cars line the kerbs and are solid (you can hop on their roofs).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LANES, PARK_LANE, ROAD, CURB } from './city.js';
import { rng, radial } from './tex.js';

// side profiles: x = 0 (rear) … L (front), y up. wheels at wb[0], wb[1]
const MODELS = {
  sedan: { L: 4.7, W: 1.84, wr: 0.34, wb: [0.95, 3.8], belt: 1.0, cabin: [[1.0, 1.0], [1.6, 1.42], [2.95, 1.43], [3.5, 1.0]], body: [[0, 0.82], [0.12, 0.99], [1.0, 1.02], [3.55, 1.0], [4.6, 0.86], [4.72, 0.62], [4.7, 0.3]], weight: 5 },
  hatch: { L: 4.15, W: 1.8, wr: 0.32, wb: [0.75, 3.35], belt: 1.0, cabin: [[0.12, 1.0], [0.35, 1.45], [2.45, 1.47], [3.05, 1.0]], body: [[0, 0.85], [0.05, 1.01], [3.1, 1.0], [4.05, 0.84], [4.17, 0.6], [4.15, 0.3]], weight: 3 },
  suv: { L: 4.85, W: 1.95, wr: 0.38, wb: [0.95, 3.85], belt: 1.15, cabin: [[0.15, 1.15], [0.3, 1.74], [3.2, 1.75], [3.75, 1.15]], body: [[0, 0.95], [0.08, 1.16], [3.8, 1.15], [4.75, 1.0], [4.86, 0.7], [4.85, 0.38]], weight: 3 },
  van: { L: 5.3, W: 2.0, wr: 0.36, wb: [1.0, 4.25], belt: 1.25, cabin: [[0.05, 1.25], [0.05, 2.1], [4.0, 2.1], [4.6, 1.25]], body: [[0, 1.0], [0, 1.26], [4.6, 1.25], [5.2, 1.05], [5.32, 0.7], [5.3, 0.35]], weight: 1.2, cargo: true },
  taxi: { L: 4.7, W: 1.84, wr: 0.34, wb: [0.95, 3.8], belt: 1.0, cabin: [[1.0, 1.0], [1.6, 1.42], [2.95, 1.43], [3.5, 1.0]], body: [[0, 0.82], [0.12, 0.99], [1.0, 1.02], [3.55, 1.0], [4.6, 0.86], [4.72, 0.62], [4.7, 0.3]], weight: 1.4, taxi: true },
  bus: { L: 12, W: 2.55, wr: 0.5, wb: [2.6, 9.4], belt: 1.25, cabin: [[0.1, 1.2], [0.1, 3.0], [11.85, 3.0], [11.95, 1.2]], body: [[0, 0.95], [0, 3.15], [11.9, 3.15], [12.0, 2.9], [12.0, 0.4]], weight: 0.5, bus: true },
};
const PAINT = [0xf2f2f0, 0xf2f2f0, 0x111214, 0x111214, 0x9ea3a8, 0x9ea3a8, 0x5d6166, 0x1d2a44, 0x7a1416, 0xa82222, 0x2b3d2c, 0xb9ab90, 0x23395e, 0xd7d2c4];

function profileShape(m) {
  const s = new THREE.Shape(), [w0, w1] = m.wb, ar = m.wr + 0.08, by = 0.3 + (m.bus ? 0.1 : 0);
  s.moveTo(0, by);
  s.lineTo(w0 - ar, by); s.absarc(w0, m.wr, ar, Math.PI, 0, true);
  s.lineTo(w1 - ar, by); s.absarc(w1, m.wr, ar, Math.PI, 0, true);
  const pts = m.body.slice().reverse();
  for (const [x, y] of pts) s.lineTo(x, y);
  s.lineTo(0, by);
  return s;
}

function buildModel(m) {
  const bev = m.bus ? 0.06 : 0.1;
  const body = new THREE.ExtrudeGeometry(profileShape(m), { depth: m.W - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.9, bevelSegments: 3, curveSegments: 10 });
  body.translate(-m.L / 2, 0, -(m.W - bev * 2) / 2); body.rotateY(Math.PI / 2); // length along +z, front at +z
  body.computeVertexNormals();
  // glass cabin, slightly narrower; roof slab painted
  const cs = new THREE.Shape(); m.cabin.forEach(([x, y], i) => i ? cs.lineTo(x, y) : cs.moveTo(x, y)); cs.closePath();
  const cw = m.W - (m.bus ? 0.1 : 0.22);
  const cab = new THREE.ExtrudeGeometry(cs, { depth: cw - 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 });
  cab.translate(-m.L / 2, -0.02, -(cw - 0.08) / 2); cab.rotateY(Math.PI / 2);
  const top = m.cabin[1][1], rx0 = m.cabin[1][0], rx1 = m.cabin[2][0];
  const roof = new THREE.BoxGeometry(cw - 0.06, 0.07, rx1 - rx0 + 0.04).translate(0, top + 0.01, (rx0 + rx1) / 2 - m.L / 2);
  const parts = [body, roof];
  if (m.taxi) parts.push(new THREE.BoxGeometry(0.6, 0.18, 0.22).translate(0, top + 0.13, (rx0 + rx1) / 2 - m.L / 2));
  if (m.bus) for (let x = 1.4; x < 11; x += 1.6) parts.push(new THREE.BoxGeometry(m.W + 0.02, 1.7, 0.12).translate(0, 2.1, x - m.L / 2)); // window pillars
  const paint = mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));
  // trim: bumpers, mirrors, grille
  const trim = mergeGeometries([
    new THREE.BoxGeometry(m.W - 0.05, 0.22, 0.12).translate(0, 0.45, m.L / 2 + 0.02),
    new THREE.BoxGeometry(m.W - 0.05, 0.22, 0.12).translate(0, 0.45, -m.L / 2 - 0.02),
    new THREE.BoxGeometry(m.W + 0.34, 0.1, 0.16).translate(0, m.belt + 0.08, m.L / 2 - (m.L - m.cabin[3][0]) - 0.1),
    new THREE.BoxGeometry(m.W * 0.5, 0.16, 0.04).translate(0, 0.66, m.L / 2 + 0.02),
  ].map(g => g.toNonIndexed()));
  const wheel = mergeGeometries([
    new THREE.CylinderGeometry(m.wr, m.wr, 0.24, 18).rotateZ(Math.PI / 2),
  ]);
  const hub = new THREE.CylinderGeometry(m.wr * 0.62, m.wr * 0.62, 0.25, 12).rotateZ(Math.PI / 2);
  const hw = 0.28, hy = m.belt - 0.28;
  const head = mergeGeometries([new THREE.BoxGeometry(hw, 0.12, 0.05).translate(-m.W / 2 + 0.3, hy, m.L / 2 + 0.03), new THREE.BoxGeometry(hw, 0.12, 0.05).translate(m.W / 2 - 0.3, hy, m.L / 2 + 0.03)]);
  const tail = mergeGeometries([new THREE.BoxGeometry(0.34, 0.12, 0.05).translate(-m.W / 2 + 0.25, m.belt - 0.15, -m.L / 2 - 0.03), new THREE.BoxGeometry(0.34, 0.12, 0.05).translate(m.W / 2 - 0.25, m.belt - 0.15, -m.L / 2 - 0.03)]);
  const H = Math.max(...m.cabin.map(p => p[1])) + 0.05;
  return { paint, cab, trim, wheel, hub, head, tail, H };
}

export function buildTraffic(city, st, Q8) {
  const r = rng(st.seed + 99);
  const group = new THREE.Group();
  const night = st.night, dusk = st.dusk;
  const paintMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: st.wet ? 0.05 : 0.12 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0b0f14, metalness: 0.9, roughness: 0.06 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.6, metalness: 0.2 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xb7bcc2, metalness: 0.9, roughness: 0.3 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: !night });
  const headOn = new THREE.Color(night || dusk ? 0xffffff : 0xd8dde0), headOff = new THREE.Color(0x8a8f94), headFlash = new THREE.Color(3, 2.6, 1.6);
  const tailOn = new THREE.Color(1.6, 0.05, 0.03), tailFlash = new THREE.Color(3, 0.4, 0.05);
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

  const cars = [];
  const lanes = [];
  const { c, N, half } = city, OUT = 2;
  const E0 = c(-OUT) - 30, E1 = c(N + OUT) + 30;
  const zEnd = city.water.on ? half - ROAD / 2 - 2 : E1;
  for (let k = -OUT; k <= N + OUT; k++) {
    const inner = k >= 0 && k <= N;
    for (const axis of ['x', 'z']) {
      if (axis === 'x' && city.water.on && c(k) > half) continue;
      for (const dir of [1, -1]) for (let l = 0; l < 2; l++) {
        const side = axis === 'x' ? dir : -dir;      // right-hand traffic
        const fixed = c(k) + side * LANES[l];
        const lo = axis === 'z' ? E0 : E0, hi = axis === 'z' ? zEnd : E1;
        // u = coordinate in the direction of travel
        const U0 = dir > 0 ? lo : -hi, U1 = dir > 0 ? hi : -lo;
        lanes.push({ axis, dir, fixed, k, l, U0, U1, cars: [], inner, deadEnd: axis === 'z' && city.water.on });
      }
    }
  }
  // model choice
  const modelNames = Object.keys(MODELS), weights = modelNames.map(n => MODELS[n].weight);
  const pickModel = (allowBus) => { let tot = 0; for (let i = 0; i < weights.length; i++) if (allowBus || modelNames[i] !== 'bus') tot += weights[i]; let x = r() * tot; for (let i = 0; i < modelNames.length; i++) { if (!allowBus && modelNames[i] === 'bus') continue; x -= weights[i]; if (x <= 0) return modelNames[i]; } return 'sedan'; };
  for (const ln of lanes) {
    const n = ln.inner ? 5 + Math.floor(r() * 3) : 2;
    const len = ln.U1 - ln.U0;
    for (let q = 0; q < n; q++) {
      const model = pickModel(ln.inner && ln.l === 1 && r() < 0.5);
      const car = { model, lane: ln, u: ln.U0 + (q + r() * 0.6) / n * len, v: 0, v0: (11 + r() * 4) * st.carSpeed * (model === 'bus' ? 0.75 : 1), color: model === 'taxi' ? 0xf0b81c : PAINT[Math.floor(r() * PAINT.length)], brake: 0, parked: false, wait: 0 };
      car.v = car.v0 * 0.6; ln.cars.push(car); cars.push(car);
    }
  }

  // parked cars along the kerbs inside the city (not by crosswalks), plus the parking lot
  for (let k = 0; k <= N; k++) for (let s = 0; s < N; s++) for (const axis of ['x', 'z']) for (const side of [-1, 1]) {
    const a0 = c(s) + ROAD / 2 + 9, a1 = c(s + 1) - ROAD / 2 - 9;
    let a = a0 + r() * 6;
    while (a < a1 - 5) {
      const model = pickModel(false); const m = MODELS[model];
      if (r() < 0.45) {
        const along = a + m.L / 2, fixed = c(k) + side * PARK_LANE;
        const x = axis === 'x' ? along : fixed, z = axis === 'x' ? fixed : along;
        const yaw = axis === 'x' ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : (side > 0 ? Math.PI : 0);
        cars.push({ model, parked: true, x, z, yaw, color: PAINT[Math.floor(r() * PAINT.length)], v: 0, brake: 0 });
      }
      a += m.L + 1.2 + r() * 3;
    }
  }
  for (const lot of city.lots) for (const row of lot.rows) for (let x = lot.blk.x0 + 3.4; x < lot.blk.x1 - 3; x += 2.8) {
    if (r() < 0.55) continue; const model = pickModel(false);
    cars.push({ model, parked: true, x, z: row, y: CURB, yaw: (row < (lot.blk.z0 + lot.blk.z1) / 2 ? 0 : Math.PI) + (r() - 0.5) * 0.06, color: PAINT[Math.floor(r() * PAINT.length)], v: 0, brake: 0 });
  }
  // parked cars are solid: the body up to the belt line, and the cabin up to the roof (both can be stood on)
  for (const car of cars) if (car.parked) {
    const m = MODELS[car.model], along = Math.abs(Math.sin(car.yaw)) > 0.5, y = car.y || 0;
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    const rect = (a0, a1, hw, top, y0) => { // a0..a1 along the car (0 = rear), hw = half width
      const p0 = a0 - m.L / 2, p1 = a1 - m.L / 2;
      const xs = [car.x + fx * p0, car.x + fx * p1], zs = [car.z + fz * p0, car.z + fz * p1];
      const bx = along ? 0 : hw, bz = along ? hw : 0;
      return { x0: Math.min(...xs) - bx, x1: Math.max(...xs) + bx, z0: Math.min(...zs) - bz, z1: Math.max(...zs) + bz, top, y0, kind: 'car', car };
    };
    city.insert(rect(0.05, m.L - 0.05, m.W / 2 - 0.02, y + m.belt + 0.02, y));
    const roofY = Math.max(...m.cabin.map(p => p[1]));
    city.insert(rect(m.cabin[1][0] - 0.1, m.cabin[2][0] + 0.1, m.W / 2 - 0.15, y + roofY + 0.05, y + m.belt));
  }

  // instanced meshes per model
  const byModel = {};
  for (const name of modelNames) {
    const list = cars.filter(c2 => c2.model === name); if (!list.length) continue;
    const g = buildModel(MODELS[name]), n = list.length;
    const mk = (geo, matl, count, shadow) => { const im = new THREE.InstancedMesh(geo, matl, count); im.castShadow = shadow; im.receiveShadow = true; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; group.add(im); return im; };
    const B = { list, g, m: MODELS[name],
      paint: mk(g.paint, paintMat, n, true), cab: mk(g.cab, glassMat, n, true), trim: mk(g.trim, trimMat, n, false),
      wheel: mk(g.wheel, tyreMat, n * 4, false), hub: mk(g.hub, hubMat, n * 4, false), head: mk(g.head, headMat, n, false), tail: mk(g.tail, tailMat, n, false) };
    list.forEach((car, k) => { B.paint.setColorAt(k, new THREE.Color(car.color)); B.tail.setColorAt(k, new THREE.Color(0.6, 0.02, 0.02)); B.head.setColorAt(k, car.parked ? headOff : headOn); car.idx = k; });
    B.paint.instanceColor.needsUpdate = true;
    byModel[name] = B;
  }
  // headlight beams on the road at night
  let beams = null;
  const movers = cars.filter(c2 => !c2.parked);
  if (night || dusk) {
    const bt = radial('rgba(255,240,215,0.85)', 'rgba(255,240,215,0)');
    const bmat = new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: night ? 0.55 : 0.2, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    beams = new THREE.InstancedMesh(new THREE.PlaneGeometry(4.4, 12).rotateX(-Math.PI / 2), bmat, movers.length);
    beams.frustumCulled = false; beams.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(beams);
  }

  const M = new THREE.Matrix4(), Qn = new THREE.Quaternion(), P0 = new THREE.Vector3(), Sc = new THREE.Vector3(1, 1, 1), Yax = new THREE.Vector3(0, 1, 0), Xax = new THREE.Vector3(1, 0, 0);
  const W = new THREE.Matrix4(), Wq = new THREE.Quaternion();
  function place(car) {
    const B = byModel[car.model], m = B.m, k = car.idx;
    let x, z, yaw, y = car.y || 0;
    if (car.parked) { x = car.x; z = car.z; yaw = car.yaw; }
    else {
      const ln = car.lane, w = ln.dir * car.u;
      if (ln.axis === 'x') { x = w; z = ln.fixed; yaw = ln.dir > 0 ? Math.PI / 2 : -Math.PI / 2; } else { x = ln.fixed; z = w; yaw = ln.dir > 0 ? 0 : Math.PI; }
      car.x = x; car.z = z; car.yaw = yaw;
    }
    // slight squat when braking, pitch from accel
    const pitch = car.parked ? 0 : -(car.acc || 0) * 0.004;
    Qn.setFromAxisAngle(Yax, yaw); if (pitch) Qn.multiply(Wq.setFromAxisAngle(Xax, pitch));
    M.compose(P0.set(x, y, z), Qn, Sc);
    B.paint.setMatrixAt(k, M); B.cab.setMatrixAt(k, M); B.trim.setMatrixAt(k, M); B.head.setMatrixAt(k, M); B.tail.setMatrixAt(k, M);
    car.spin = (car.spin || 0) + 0;
    const ws = [[-m.W / 2 + 0.14, m.wb[1]], [m.W / 2 - 0.14, m.wb[1]], [-m.W / 2 + 0.14, m.wb[0]], [m.W / 2 - 0.14, m.wb[0]]];
    for (let q = 0; q < 4; q++) {
      const [wx, wz] = ws[q];
      W.makeRotationX(car.roll || 0); W.setPosition(wx, m.wr + y, wz - m.L / 2);
      // world = car transform * local
      const MM = M.clone(); MM.setPosition(x, 0, z); MM.multiply(W);
      B.wheel.setMatrixAt(k * 4 + q, MM); B.hub.setMatrixAt(k * 4 + q, MM);
    }
  }
  for (const car of cars) place(car);
  for (const B of Object.values(byModel)) for (const im of [B.paint, B.cab, B.trim, B.wheel, B.hub, B.head, B.tail]) im.instanceMatrix.needsUpdate = true;

  // ---- IDM ----------------------------------------------------------------------------------------------
  const A_MAX = 2.0, B_COMF = 3.2, S0 = 2.4, TH = 1.3;
  const idm = (v, v0, gap, dv) => {
    const ss = S0 + Math.max(0, v * TH + v * dv / (2 * Math.sqrt(A_MAX * B_COMF)));
    return A_MAX * (1 - Math.pow(v / Math.max(0.1, v0), 4) - Math.pow(ss / Math.max(0.1, gap), 2));
  };
  const tailOn2 = new THREE.Color(1.6, 0.05, 0.03), tailOff = new THREE.Color(night || dusk ? 0.7 : 0.35, 0.02, 0.02);
  let tSim = 0;
  function update(dt, t, player) {
    tSim = t;
    for (const ln of lanes) {
      const cs = ln.cars; cs.sort((a, b) => a.u - b.u);
      const len = ln.U1 - ln.U0;
      for (let q = 0; q < cs.length; q++) {
        const car = cs[q], m = MODELS[car.model];
        // leader (wraps around the lane loop unless it's a dead-end lane)
        let gap = 1e9, dv = 0;
        if (q < cs.length - 1) { const ld = cs[q + 1]; gap = ld.u - car.u - (MODELS[ld.model].L + m.L) / 2; dv = car.v - ld.v; }
        else if (!ln.deadEnd && cs.length > 1) { const ld = cs[0]; gap = ld.u + len - car.u - (MODELS[ld.model].L + m.L) / 2; dv = car.v - ld.v; }
        // red light ahead (only intersections inside the city have signals)
        const front = car.u + m.L / 2;
        const N1 = city.N;
        for (let mm = 0; mm <= N1; mm++) {
          const ui = ln.dir * city.c(mm), stopU = ui - ROAD / 2 - 4.9;
          const dist = stopU - front;
          if (dist < -0.5 || dist > 80) continue;
          if (ln.k < 0 || ln.k > N1) break;
          const s = ln.axis === 'x' ? city.signal(mm, ln.k, 'x', t) : city.signal(ln.k, mm, 'z', t);
          if (s === 'r' || (s === 'y' && dist > car.v * car.v / (2 * B_COMF) * 0.8)) { if (dist < gap) { gap = Math.max(0.05, dist + S0 * 0.6); dv = car.v; } }
          break;
        }
        // the player standing in the lane ahead
        if (player && player.y < 1.5) {
          const pu = ln.axis === 'x' ? ln.dir * player.x : ln.dir * player.z, pa = ln.axis === 'x' ? player.z : player.x;
          const d = pu - front;
          if (Math.abs(pa - ln.fixed) < 1.9 && d > -0.5 && d < 30) { const g2 = d - 0.9; if (g2 < gap) { gap = Math.max(0.05, g2); dv = car.v; car.honk = (car.honk || 0) + dt; } }
          else car.honk = 0;
        }
        // dead-end lanes (harbor) hold at the end until you're far away, then recycle to the start
        if (ln.deadEnd) { const endGap = ln.U1 - 6 - front; if (endGap < gap) { gap = Math.max(0.05, endGap); dv = car.v; } }
        let a = idm(car.v, car.v0, gap, dv);
        a = Math.max(-9, Math.min(A_MAX, a));
        car.acc = a; car.v = Math.max(0, car.v + a * dt); car.u += car.v * dt;
        car.brake = a < -0.6 || car.v < 0.3 ? 1 : 0;
        car.roll = (car.roll || 0) - car.v * dt / m.wr;
        if (ln.deadEnd) {
          if (front > ln.U1 - 7 && car.v < 0.5) { const wx = ln.axis === 'x' ? ln.dir * car.u : ln.fixed, wz = ln.axis === 'x' ? ln.fixed : ln.dir * car.u; if (!player || Math.hypot(player.x - wx, player.z - wz) > 140) { car.u = ln.U0 + Math.random() * 10; car.v = car.v0 * 0.5; } }
          if (ln.dir < 0 && car.u > ln.U1 - 7 && 0) { /* -z lanes never reach here */ }
        } else if (car.u > ln.U1) car.u -= len;
      }
      // -z lanes in harbor start at the waterfront: only respawn the rear car when you're far away
    }
  }

  // parked-car alarms: flash the lights and whoop for a few seconds
  const alarms = new Set();
  function alarm(car) { if (!car || !car.parked || car.alarm > 0) return false; car.alarm = 7; alarms.add(car); return true; }
  function draw() {
    let bi = 0;
    for (const car of alarms) {
      car.alarm -= 1 / 60; const B = byModel[car.model], on = car.alarm > 0 && Math.floor(car.alarm * 3) % 2 === 0;
      B.head.setColorAt(car.idx, on ? headFlash : headOff); B.tail.setColorAt(car.idx, on ? tailFlash : tailOff);
      if (B.head.instanceColor) B.head.instanceColor.needsUpdate = true;
      if (car.alarm <= 0) alarms.delete(car);
    }
    for (const car of movers) {
      place(car);
      const B = byModel[car.model];
      B.tail.setColorAt(car.idx, car.brake ? tailOn : tailOff);
      if (beams) { M.compose(P0.set(car.x + Math.sin(car.yaw) * (MODELS[car.model].L / 2 + 6.5), 0.03, car.z + Math.cos(car.yaw) * (MODELS[car.model].L / 2 + 6.5)), Qn.setFromAxisAngle(Yax, car.yaw), Sc); beams.setMatrixAt(bi++, M); }
    }
    for (const B of Object.values(byModel)) { for (const im of [B.paint, B.cab, B.trim, B.wheel, B.hub, B.head, B.tail]) im.instanceMatrix.needsUpdate = true; if (B.tail.instanceColor) B.tail.instanceColor.needsUpdate = true; }
    if (beams) beams.instanceMatrix.needsUpdate = true;
  }

  // hit test: returns the car if the player capsule overlaps a moving car
  function hitPlayer(p, rad) {
    for (const car of movers) {
      const dx = p.x - car.x, dz = p.z - car.z; if (dx * dx + dz * dz > 64) continue;
      const m = MODELS[car.model];
      if (p.y > m.belt + 0.4 + (m.bus ? 1.8 : 0.3)) continue;
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      const al = dx * fx + dz * fz, ac = dx * fz - dz * fx;
      if (Math.abs(al) < m.L / 2 + rad && Math.abs(ac) < m.W / 2 + rad) {
        if (p.y >= roofOf(m) - 0.45 && Math.abs(al) < m.L / 2 - 0.1 && Math.abs(ac) < m.W / 2) continue;  // on the roof, not under the wheels
        return { car, al, ac, fx, fz, m };
      }
    }
    return null;
  }
  const roofOf = m => Math.max(...m.cabin.map(q => q[1])) + 0.06;
  // moving car roof under the player's feet (you can ride on cars and buses)
  function roofAt(p, rad, feetY) {
    let best = null;
    for (const car of movers) {
      const dx = p.x - car.x, dz = p.z - car.z; if (dx * dx + dz * dz > 49) continue;
      const m = MODELS[car.model], top = roofOf(m);
      if (feetY < top - 0.45 || feetY > top + 0.6) continue;
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), al = dx * fx + dz * fz - (m.cabin[1][0] + m.cabin[2][0]) / 2 + m.L / 2, ac = dx * fz - dz * fx;
      const halfL = (m.cabin[2][0] - m.cabin[1][0]) / 2 + 0.1;
      if (Math.abs(al) < halfL + rad * 0.5 && Math.abs(ac) < m.W / 2 - 0.1 + rad * 0.5 && (!best || top > best.top)) best = { car, top, vx: fx * car.v, vz: fz * car.v };
    }
    return best;
  }
  // nearest moving cars for engine sounds
  function nearest(p, n = 4) {
    const list = [];
    for (const car of movers) { const d = (p.x - car.x) ** 2 + (p.z - car.z) ** 2; if (d < 3600) list.push([d, car]); }
    list.sort((a, b) => a[0] - b[0]);
    return list.slice(0, n).map(x => x[1]);
  }
  return { group, cars, movers, update, draw, hitPlayer, nearest, roofAt, alarm, MODELS };
}
