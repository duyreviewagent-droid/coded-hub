// hydralic-pressX-simulator — the workshop, the 4-post press frame and its seven rams.
// The chamber (where things get squished) is centred at CHAMBER_Y; every plate lives in the chamber group's frame.
import * as THREE from '../vendor/three.module.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { H, PLATE_T, AXES } from './deform.js';
import { mat, mottled, label, text, grain, tex, canvas } from './build.js';

export const CHAMBER_Y = H + 0.62;
const COL = 1.22;                 // column offset from centre
const B0 = H + 0.34;              // where every ram barrel starts (distance from centre)
const BARREL = 2.05;

function concreteTex() {
  const W = 1024, img = new ImageData(W, W), bimg = new ImageData(W, W);
  const t = mottled('#7d7b76', '#96938c', { w: 512, h: 512, scale: 5, speck: 0.35, speckColor: '#5e5c58', fine: 120, pores: 1.4 });
  return t;
}
function brushedTex(base = 128, streak = 40) {
  return tex(canvas(512, 512, (g, w, h) => {
    g.fillStyle = `rgb(${base},${base},${base})`; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const y = Math.random() * h, v = base + (Math.random() - 0.5) * streak; g.fillStyle = `rgba(${v},${v},${v},0.5)`; g.fillRect(0, y, w, Math.random() * 1.6 + 0.3); }
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(${base + 50},${base + 50},${base + 50},${Math.random() * 0.35})`; g.lineWidth = Math.random() * 1.5; g.beginPath(); const x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 160, y + (Math.random() - 0.5) * 160); g.stroke(); }
  }), false);
}
function hazardTex() {
  return tex(canvas(512, 64, (g, w, h) => {
    g.fillStyle = '#f2c414'; g.fillRect(0, 0, w, h); g.fillStyle = '#151515';
    for (let i = -2; i < 12; i++) { g.beginPath(); g.moveTo(i * 64, h); g.lineTo(i * 64 + 32, h); g.lineTo(i * 64 + 64 + 32, 0); g.lineTo(i * 64 + 64, 0); g.fill(); }
    grain(g, w, h, 0.12);
  }));
}
function std(o) { const m = new THREE.MeshStandardMaterial(o); return m; }

export class Stage {
  constructor(renderer) {
    this.renderer = renderer;
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color('#1b1d20');
    scene.fog = new THREE.Fog('#1b1d20', 14, 34);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;

    this.chamber = new THREE.Group(); this.chamber.position.y = CHAMBER_Y; scene.add(this.chamber);
    this.buildLights(); this.buildRoom(); this.buildPress();
  }

  buildLights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight('#dfe8f2', '#3a342c', 0.32));
    const key = this.key = new THREE.DirectionalLight('#fff4e6', 2.6);
    key.position.set(4.5, 9, 6.5); key.target.position.set(0, CHAMBER_Y, 0);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    const c = key.shadow.camera; c.left = -3.4; c.right = 3.4; c.top = 4.5; c.bottom = -2.5; c.near = 2; c.far = 22;
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = 3;
    s.add(key, key.target);
    const rim = new THREE.DirectionalLight('#a8c8ff', 0.9); rim.position.set(-6, 5, -5); s.add(rim);
    // a work lamp right over the chamber so the object always reads
    const spot = this.spot = new THREE.SpotLight('#ffffff', 26, 9, 0.6, 0.55, 1.6);
    spot.position.set(1.6, CHAMBER_Y + 3.6, 2.6); spot.target.position.set(0, CHAMBER_Y - 0.3, 0);
    spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0005; spot.shadow.normalBias = 0.01;
    s.add(spot, spot.target);
    this.flash = new THREE.PointLight('#ff9a3a', 0, 5, 1.6); this.chamber.add(this.flash);
  }

  buildRoom() {
    const s = this.scene;
    const ct = concreteTex();
    ct.map.repeat.set(10, 10); ct.bump.repeat.set(10, 10);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), std({ map: ct.map, bumpMap: ct.bump, bumpScale: 1.4, roughness: 0.82, color: '#ffffff' }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);
    // expansion joints
    const joints = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: tex(canvas(512, 512, (g, w, h) => { g.strokeStyle = 'rgba(20,20,20,.55)'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); }), true, [10, 10]) }));
    joints.rotation.x = -Math.PI / 2; joints.position.y = 0.002; s.add(joints);
    // yellow/black safety border around the press
    const hz = hazardTex(); hz.repeat.set(6, 1);
    const hzm = std({ map: hz, roughness: 0.7 });
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.3), hzm);
      m.rotation.x = -Math.PI / 2; m.rotation.z = i * Math.PI / 2; m.position.y = 0.004;
      const a = i * Math.PI / 2; m.position.x = Math.sin(a) * 3.05; m.position.z = Math.cos(a) * 3.05; m.receiveShadow = true; s.add(m);
    }
    // corrugated steel walls
    const wallT = tex(canvas(256, 256, (g, w, h) => { for (let x = 0; x < w; x++) { const v = 70 + Math.sin(x / w * Math.PI * 16) * 22; g.fillStyle = `rgb(${v},${v + 4},${v + 8})`; g.fillRect(x, 0, 1, h); } grain(g, w, h, 0.08); }), true, [12, 3]);
    const wallM = std({ map: wallT, roughness: 0.6, metalness: 0.5 });
    const wallBack = new THREE.Mesh(new THREE.PlaneGeometry(40, 12), wallM); wallBack.position.set(0, 6, -11); s.add(wallBack);
    const wallL = new THREE.Mesh(new THREE.PlaneGeometry(40, 12), wallM); wallL.position.set(-12, 6, 0); wallL.rotation.y = Math.PI / 2; s.add(wallL);
    const wallR = wallL.clone(); wallR.position.x = 12; wallR.rotation.y = -Math.PI / 2; s.add(wallR);
    // steel I-beam pillars + overhead lamps
    const beamM = std({ color: '#2b4a7a', roughness: 0.5, metalness: 0.6 });
    for (const x of [-9, -3, 3, 9]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 12, 0.35), beamM); p.position.set(x, 6, -10.8); p.castShadow = true; s.add(p); }
    const lampM = std({ color: '#fff', emissive: '#fff6e0', emissiveIntensity: 2.2 });
    for (const [x, z] of [[-5, -4], [5, -4], [-5, 5], [5, 5]]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.35), lampM); l.position.set(x, 9.5, z); s.add(l);
      const h = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.2, 0.5), std({ color: '#333', metalness: 0.6, roughness: 0.4 })); h.position.set(x, 9.62, z); s.add(h);
    }
    // a big sign on the back wall
    const sign = label(1024, 256, (g, w, h) => { g.fillStyle = '#121416'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f2c414'; g.lineWidth = 10; g.strokeRect(12, 12, w - 24, h - 24); text(g, 'HYDRALIC-PRESS X', w / 2, h * 0.42, 92, '#f2c414'); text(g, 'KEEP HANDS CLEAR OF THE RAMS', w / 2, h * 0.76, 36, '#f4f4f0', { weight: 700 }); });
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), std({ map: sign, emissive: '#ffffff', emissiveMap: sign, emissiveIntensity: 0.35, roughness: 0.5 }));
    sg.position.set(0, 6.4, -10.95); s.add(sg);
    // props: oil drums, a pallet of crates, a tool cabinet
    const drumT = tex(canvas(256, 128, (g, w, h) => { g.fillStyle = '#1e5ab8'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h * 0.3, w, 4); g.fillRect(0, h * 0.68, w, 4); grain(g, w, h, 0.15); }));
    const drumM = std({ map: drumT, roughness: 0.45, metalness: 0.5 });
    for (const [x, z, c] of [[-6.2, -7.5], [-5.3, -7.9], [-5.8, -6.7]]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.3, 32), drumM); d.position.set(x, 0.65, z); d.castShadow = d.receiveShadow = true; s.add(d); }
    const crateT = tex(canvas(256, 256, (g, w, h) => { g.fillStyle = '#b08850'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(80,50,20,.35)'; for (let i = 0; i < 6; i++) g.fillRect(0, i * 44, w, 3); g.strokeStyle = '#6a4a24'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14); grain(g, w, h, 0.15); }));
    const crateM = std({ map: crateT, roughness: 0.85 });
    for (const [x, y, z, r] of [[6.4, 0.5, -7, 0.1], [7.5, 0.5, -6.6, -0.2], [6.9, 1.5, -6.9, 0.3]]) { const c = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), crateM); c.position.set(x, y, z); c.rotation.y = r; c.castShadow = c.receiveShadow = true; s.add(c); }
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 0.8), std({ color: '#b81e1e', roughness: 0.35, metalness: 0.4 })); cab.position.set(-1.8, 0.8, -9.6); cab.castShadow = true; s.add(cab);
    for (let i = 0; i < 5; i++) { const d = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.02, 0.02), std({ color: '#ddd', metalness: 1, roughness: 0.2 })); d.position.set(-1.8, 0.3 + i * 0.3, -9.19); s.add(d); }
  }

  buildPress() {
    const s = this.scene, ch = this.chamber;
    const yellow = this.yellow = new THREE.MeshPhysicalMaterial({ color: '#e8b10e', roughness: 0.38, metalness: 0.15, clearcoat: 0.6, clearcoatRoughness: 0.25 });
    const dark = new THREE.MeshStandardMaterial({ color: '#25272b', roughness: 0.45, metalness: 0.5 });
    const chrome = this.chrome = new THREE.MeshStandardMaterial({ color: '#f2f4f6', roughness: 0.06, metalness: 1 });
    const steelBrushed = brushedTex(150, 60);
    const plateM = this.plateM = new THREE.MeshStandardMaterial({ color: '#c4c8cc', roughness: 0.32, metalness: 1, roughnessMap: steelBrushed });
    const add = (m, parent = s) => { m.castShadow = m.receiveShadow = true; parent.add(m); return m; };

    // base (sits on the floor, bed rests on it)
    const baseTop = CHAMBER_Y - H - PLATE_T;
    const base = add(new THREE.Mesh(new THREE.BoxGeometry(3.1, baseTop - 0.08, 3.1), yellow)); base.position.y = (baseTop - 0.08) / 2 + 0.08;
    const foot = add(new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 3.4), dark)); foot.position.y = 0.04;
    const hz = hazardTex(); hz.repeat.set(5, 1);
    const band = add(new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.14, 3.12), std({ map: hz, roughness: 0.6 }))); band.position.y = baseTop - 0.12;
    // 4 chrome guide columns + crown
    const topY = CHAMBER_Y + B0 + 0.55;
    for (const x of [-COL, COL]) for (const z of [-COL, COL]) {
      const c = add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, topY + 0.5 - baseTop, 40), chrome)); c.position.set(x, (topY + 0.5 + baseTop) / 2, z);
      for (const y of [baseTop + 0.06, topY - 0.06, topY + 0.56]) { const n = add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 6), dark)); n.position.set(x, y, z); }
    }
    const crown = add(new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.5, 3.1), yellow)); crown.position.y = topY + 0.25;
    const crownBand = add(new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.1, 3.12), std({ map: hz, roughness: 0.6 }))); crownBand.position.y = topY + 0.05;
    // nameplate on the crown
    const np = label(1024, 160, (g, w, h) => { g.fillStyle = '#1a1b1e'; g.fillRect(0, 0, w, h); text(g, 'HPX-7  ·  MULTI-AXIS HYDRAULIC PRESS', w / 2, h / 2, 54, '#e8eaee', { weight: 800 }); });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.34), std({ map: np, roughness: 0.3, metalness: 0.6 })); plate.position.set(0, topY + 0.25, 1.553); s.add(plate);
    // control pedestal with a big red e-stop + gauge (decor; the real controls are on screen)
    const ped = add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.15, 0.4), yellow)); ped.position.set(-2.55, 0.575, 1.2);
    const panel = add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.12), dark)); panel.position.set(-2.55, 1.3, 1.25); panel.rotation.x = -0.5;
    const estop = add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.06, 32), std({ color: '#d01010', roughness: 0.3 }))); estop.position.set(-2.4, 1.36, 1.34); estop.rotation.x = -0.5 + Math.PI / 2;
    this.pedGaugeCanvas = canvas(256, 256, () => { });
    this.pedGauge = tex(this.pedGaugeCanvas);
    const pg = new THREE.Mesh(new THREE.CircleGeometry(0.12, 40), std({ map: this.pedGauge, roughness: 0.2, emissive: '#fff', emissiveMap: this.pedGauge, emissiveIntensity: 0.25 }));
    pg.position.set(-2.66, 1.33, 1.325); pg.rotation.x = -0.5; s.add(pg);
    // hydraulic power unit (tank + motor) behind the press
    const tank = add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 0.9), std({ color: '#2a4a7a', roughness: 0.4, metalness: 0.5 }))); tank.position.set(-2.4, 0.45, -2.2);
    const motor = add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 32), std({ color: '#3a3c40', roughness: 0.5, metalness: 0.6 }))); motor.rotation.z = Math.PI / 2; motor.position.set(-2.4, 1.2, -2.2);
    this.motor = motor;
    for (let i = 0; i < 9; i++) { const f = add(new THREE.Mesh(new THREE.CylinderGeometry(0.315, 0.315, 0.02, 32), dark)); f.rotation.z = Math.PI / 2; f.position.set(-2.72 + i * 0.07, 1.2, -2.2); }

    // ---- plates + rams
    this.rams = {};
    const shieldM = this.shieldM = new THREE.MeshPhysicalMaterial({ color: '#dfeeff', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.1, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
    const frameM = std({ color: '#3a3d42', roughness: 0.4, metalness: 0.8 });
    for (const [id, u] of Object.entries(AXES)) this.rams[id] = this.makeRam(id, new THREE.Vector3(...u), { plateM, chrome, dark, yellow, shieldM, frameM });
    this.rams.angle = this.makeRam('angle', new THREE.Vector3(1, 1, 0).normalize(), { plateM, chrome, dark, yellow, shieldM, frameM });

    // splat overlay on the bed (juice, paint, crumbs)
    this.splatCanvas = canvas(1024, 1024, () => { });
    this.splatTex = tex(this.splatCanvas);
    this.splat = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshPhysicalMaterial({ map: this.splatTex, transparent: true, roughness: 0.12, clearcoat: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.splat.rotation.x = -Math.PI / 2; this.splat.receiveShadow = true; this.chamber.add(this.splat);
  }

  makeRam(id, u, M) {
    const ch = this.chamber;
    const r = { id, u: u.clone(), group: new THREE.Group() };
    r.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), u);
    ch.add(r.group);
    const add = (m, p = r.group) => { m.castShadow = m.receiveShadow = true; p.add(m); return m; };
    // the face plate (world-aligned box in the chamber, resized every frame so the plates slide past each other)
    r.plate = add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), M.plateM), ch);
    if (id === 'angle') { r.plate.removeFromParent(); r.plate = add(new THREE.Mesh(new THREE.BoxGeometry(0.72, PLATE_T, 0.72), M.plateM)); }
    // piston rod + barrel + flanges + hoses (in the ram's own frame, +y = outwards)
    const big = id === 'top' || id === 'bottom';
    const rr = big ? 0.15 : 0.11, br = big ? 0.32 : 0.24;
    r.rod = add(new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 1, 48), M.chrome));
    r.backer = add(new THREE.Mesh(new THREE.CylinderGeometry(rr * 2.1, rr * 2.4, 0.08, 48), M.dark));
    r.barrel = new THREE.Group(); r.group.add(r.barrel);
    const barrel = add(new THREE.Mesh(new THREE.CylinderGeometry(br, br, BARREL, 64), new THREE.MeshPhysicalMaterial({ color: '#1f2226', roughness: 0.35, metalness: 0.4, clearcoat: 0.5 })), r.barrel);
    barrel.position.y = B0 + BARREL / 2;
    for (const y of [B0, B0 + BARREL]) { const f = add(new THREE.Mesh(new THREE.CylinderGeometry(br * 1.32, br * 1.32, 0.12, 8), M.yellow), r.barrel); f.position.y = y; }
    const gland = add(new THREE.Mesh(new THREE.CylinderGeometry(rr * 1.35, br * 0.9, 0.12, 48), M.chrome), r.barrel); gland.position.y = B0 - 0.1;
    for (const k of [0, 1]) {
      const y0 = B0 + 0.2 + k * (BARREL - 0.4);
      const port = add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.16), M.chrome), r.barrel); port.position.set(0, y0, br + 0.05);
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, y0, br + 0.12), new THREE.Vector3(0.1 + k * 0.1, y0 + 0.2, br + 0.6), new THREE.Vector3(0.35, B0 + BARREL + 0.6, br + 0.5), new THREE.Vector3(0.5, B0 + BARREL + 1.2, 0.2)]);
      const hose = add(new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.035, 10), new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.7 })), r.barrel);
      if (id === 'bottom') hose.visible = false;
    }
    // mounts: side rams stand on floor pedestals, the angle ram hangs from a strut
    if (!big) {
      const mount = new THREE.Group(); r.barrel.add(mount);
      const saddle = add(new THREE.Mesh(new THREE.BoxGeometry(br * 2.6, 0.12, br * 2.6), M.yellow), mount); saddle.position.y = B0 + BARREL * 0.75;
      r.mount = mount;
    }
    // what stands in for a disabled side ram: a bolted steel wall (left/right) or a clear safety shield (front/back)
    if (id === 'left' || id === 'right' || id === 'front' || id === 'back') {
      r.wall = new THREE.Group(); ch.add(r.wall);
      if (id === 'front' || id === 'back') {
        const sh = new THREE.Mesh(new THREE.BoxGeometry(2 * H + 0.3, 2 * H + 0.1, 0.03), M.shieldM); sh.position.z = (H + 0.03) * u.z; r.wall.add(sh);
        for (const [w, hgt, x, y] of [[2 * H + 0.4, 0.06, 0, H + 0.08], [2 * H + 0.4, 0.06, 0, -H - 0.02], [0.06, 2 * H + 0.1, H + 0.18, 0.03], [0.06, 2 * H + 0.1, -H - 0.18, 0.03]]) {
          const f = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, 0.06), M.frameM); f.position.set(x, y, (H + 0.03) * u.z); f.castShadow = true; r.wall.add(f);
        }
        r.shield = true;
      } else {
        for (const z of [-COL, COL]) {
          const br2 = new THREE.Mesh(new THREE.BoxGeometry(COL - H, 0.2, 0.16), M.yellow); br2.position.set(u.x * (H + PLATE_T + (COL - H - PLATE_T) / 2), 0, z * 0.82); br2.castShadow = true; r.wall.add(br2);
        }
      }
    }
    // floor stand for horizontal rams
    if (!big && id !== 'angle') {
      r.stand = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1, 0.34), M.yellow); r.stand.castShadow = true; this.scene.add(r.stand);
      const p = u.clone().multiplyScalar(B0 + BARREL * 0.75); r.stand.scale.y = CHAMBER_Y - 0.04; r.stand.position.set(p.x, (CHAMBER_Y - br * 1.2) / 2, p.z); r.stand.scale.y = CHAMBER_Y - br * 1.2;
    }
    if (id === 'angle') {
      r.strut = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 16), M.yellow); r.strut.castShadow = true; this.scene.add(r.strut);
    }
    return r;
  }

  setAngle(u) {
    const r = this.rams.angle; r.u.copy(u);
    r.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), u);
  }

  // place every plate/rod for the current sim state
  update(sim) {
    const P = {}; for (const p of sim.plates) P[p.id] = p;
    const ext = { x: [-P.left.h, P.right.h], y: [-P.bottom.h, P.top.h], z: [-P.back.h, P.front.h] };
    const g = 0.004;
    for (const [id, pl] of Object.entries(P)) {
      const r = this.rams[id], u = pl.u;
      const ax = u[0] ? 'x' : u[1] ? 'y' : 'z', s = u[0] + u[1] + u[2];
      const size = {}, pos = {};
      for (const k of ['x', 'y', 'z']) {
        if (k === ax) { size[k] = PLATE_T; pos[k] = s * (pl.h + PLATE_T / 2); }
        else {
          // a plate spans between the faces of the plates around it (minus a hair so they never z-fight)
          const lo = ext[k][0] + g, hi = ext[k][1] - g;
          const order = { x: 0, y: 1, z: 2 };
          // bigger plates (top/bottom) overlap the walls' edges; the walls tuck between them
          const own = ['y', 'x', 'z'].indexOf(ax), other = ['y', 'x', 'z'].indexOf(k);
          const pad = own < other ? PLATE_T : 0;
          size[k] = hi - lo + 2 * pad; pos[k] = (lo + hi) / 2;
          void order;
        }
      }
      r.plate.scale.set(size.x, size.y, size.z); r.plate.position.set(pos.x, pos.y, pos.z);
      const active = pl.enabled || pl.h < pl.home - 1e-4;
      const showRam = id === 'top' || id === 'bottom' || active;
      this.placeRod(r, pl.h, showRam);
      if (r.wall) r.wall.visible = !showRam;
      if (r.shield) r.plate.visible = showRam;
      if (r.stand) r.stand.visible = showRam;
    }
    // bed splat overlay follows the bed and is clipped to the walls
    const W = 2 * H, sx = ext.x[1] - ext.x[0], sz = ext.z[1] - ext.z[0];
    this.splat.scale.set(sx, sz, 1); this.splat.position.set((ext.x[0] + ext.x[1]) / 2, -P.bottom.h + 0.0015, (ext.z[0] + ext.z[1]) / 2);
    this.splatTex.repeat.set(sx / W, sz / W); this.splatTex.offset.set((ext.x[0] + H) / W, 1 - (ext.z[1] + H) / W);
    // angle ram
    const A = sim.angle, ar = this.rams.angle;
    const on = A.enabled || A.h < A.home - 1e-4;
    ar.group.visible = on; ar.strut.visible = on;
    if (on) {
      ar.plate.position.set(0, A.h + PLATE_T / 2, 0); ar.plate.scale.set(1, 1, 1);
      this.placeRod(ar, A.h, true);
      // strut from the barrel's far end straight down to the floor
      const end = ar.u.clone().multiplyScalar(B0 + BARREL * 0.8); end.y += CHAMBER_Y;
      ar.strut.scale.y = Math.max(0.01, end.y); ar.strut.position.set(end.x, end.y / 2, end.z);
      ar.strut.visible = end.y > 0.3 && Math.abs(ar.u.y) < 0.92;
    }
  }
  placeRod(r, h, show) {
    r.group.visible = show; if (!show) return;
    const a = h + PLATE_T, b = B0 - 0.1, len = Math.max(0.02, b - a);
    r.rod.scale.y = len; r.rod.position.y = (a + b) / 2;
    r.backer.position.y = a + 0.04;
  }

  // the decorative gauge on the control pedestal mirrors the HUD gauge
  drawPedGauge(frac) {
    const g = this.pedGaugeCanvas.getContext('2d'), w = 256;
    g.fillStyle = '#f4f2ea'; g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#222'; g.lineWidth = 6; g.stroke();
    for (let i = 0; i <= 10; i++) { const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5; g.strokeStyle = i >= 8 ? '#c01010' : '#222'; g.lineWidth = 5; g.beginPath(); g.moveTo(128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100); g.lineTo(128 + Math.cos(a) * 118, 128 + Math.sin(a) * 118); g.stroke(); }
    const a = Math.PI * 0.75 + Math.min(1.02, frac) * Math.PI * 1.5;
    g.strokeStyle = '#c01010'; g.lineWidth = 7; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * 105, 128 + Math.sin(a) * 105); g.stroke();
    g.fillStyle = '#222'; g.beginPath(); g.arc(128, 128, 12, 0, Math.PI * 2); g.fill();
    void w; this.pedGauge.needsUpdate = true;
  }
}
