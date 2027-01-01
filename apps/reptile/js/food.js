// Food to seek: real-size insects (crickets, beetles, flies, moths, caterpillars, grasshoppers) and Komodo eggs in nests.
// Same seed for every player so ids match online. Bugs react to a fast or big predator (sneak up slowly!).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RNG } from './tex.js';

const KINDS = {
  cricket: { size: .022, value: 1, name: 'cricket' }, grasshopper: { size: .035, value: 1, name: 'grasshopper' },
  beetle: { size: .016, value: 1, name: 'beetle' }, fly: { size: .009, value: 1, name: 'fly' },
  moth: { size: .03, value: 1, name: 'moth' }, caterpillar: { size: .03, value: 1, name: 'caterpillar' },
  egg: { size: .09, value: 3, name: 'egg' },
};

function mat(c, o = {}) { return new THREE.MeshPhysicalMaterial(Object.assign({ color: c, roughness: .5 }, o)); }
function cyl(r0, r1, l, seg = 6) { const g = new THREE.CylinderGeometry(r1, r0, l, seg); g.translate(0, l / 2, 0); return g; }
function legGeo(pts, r) { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))); return new THREE.TubeGeometry(c, 6, r, 4, false); }
const clean = g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k); return g; };

// models in metres, facing +Z, standing on y = 0
function makeModel(kind) {
  const grp = new THREE.Group(); const add = (g, m) => { const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; grp.add(mesh); return mesh; };
  if (kind === 'cricket' || kind === 'grasshopper') {
    const L = KINDS[kind].size, gh = kind === 'grasshopper';
    const body = new THREE.CapsuleGeometry(L * .14, L * .6, 4, 8); body.rotateX(Math.PI / 2); body.translate(0, L * .16, 0);
    const head = new THREE.SphereGeometry(L * .15, 10, 8); head.scale(1, 1.1, 1); head.translate(0, L * .2, L * .42);
    const legs = [];
    for (const s of [-1, 1]) {
      legs.push(legGeo([[s * L * .08, L * .15, -L * .05], [s * L * .2, L * .42, -L * .25], [s * L * .22, L * .02, -L * .6]], L * .03)); // big hind leg
      legs.push(legGeo([[s * L * .08, L * .12, L * .1], [s * L * .2, L * .15, L * .15], [s * L * .26, 0, L * .2]], L * .012));
      legs.push(legGeo([[s * L * .08, L * .12, L * .25], [s * L * .18, L * .15, L * .35], [s * L * .22, 0, L * .45]], L * .012));
      legs.push(legGeo([[s * L * .05, L * .28, L * .52], [s * L * .2, L * .5, L * .9], [s * L * .35, L * .45, L * 1.4]], L * .006)); // antennae
    }
    add(mergeGeometries([body, head, ...legs].map(clean)), mat(gh ? 0x6f8a2a : 0x4a3422, { roughness: .45, clearcoat: .4 }));
    const eye = new THREE.SphereGeometry(L * .05, 6, 5); const e2 = eye.clone(); eye.translate(L * .11, L * .26, L * .48); e2.translate(-L * .11, L * .26, L * .48);
    add(mergeGeometries([eye, e2].map(clean)), mat(0x111111, { roughness: .1, clearcoat: 1 }));
    if (gh) { const w = new THREE.PlaneGeometry(L * .22, L * .6); w.rotateX(-Math.PI / 2); w.translate(0, L * .31, -L * .1); add(w, mat(0x8a9a4a, { side: THREE.DoubleSide, roughness: .6 })); }
  } else if (kind === 'beetle') {
    const L = KINDS.beetle.size;
    const shell = new THREE.SphereGeometry(L * .5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2); shell.scale(.75, .7, 1); shell.translate(0, L * .1, 0);
    const head = new THREE.SphereGeometry(L * .2, 10, 8); head.translate(0, L * .14, L * .5);
    add(mergeGeometries([shell, head].map(clean)), mat(0x1c5a3a, { metalness: .6, roughness: .2, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [200, 600] }));
    const legs = []; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) legs.push(legGeo([[s * L * .2, L * .12, (i - 1) * L * .25], [s * L * .45, L * .14, (i - 1) * L * .32], [s * L * .55, 0, (i - 1) * L * .4]], L * .035));
    add(mergeGeometries(legs.map(clean)), mat(0x111111));
  } else if (kind === 'fly') {
    const L = KINDS.fly.size;
    const b = new THREE.CapsuleGeometry(L * .2, L * .5, 4, 8); b.rotateX(Math.PI / 2); const h = new THREE.SphereGeometry(L * .22, 8, 6); h.translate(0, 0, L * .45);
    add(mergeGeometries([b, h].map(clean)), mat(0x1a1a1a, { roughness: .4, metalness: .3 }));
    const ey = new THREE.SphereGeometry(L * .14, 8, 6); const ey2 = ey.clone(); ey.translate(L * .14, L * .05, L * .52); ey2.translate(-L * .14, L * .05, L * .52); add(mergeGeometries([ey, ey2].map(clean)), mat(0x6a1010, { roughness: .2, clearcoat: 1 }));
    for (const s of [-1, 1]) { const w = new THREE.CircleGeometry(L * .45, 10); w.scale(.55, 1, 1); w.rotateX(-Math.PI / 2); w.translate(s * L * .3, L * .18, -L * .2); const m = add(w, mat(0xdde8ff, { transparent: true, opacity: .35, side: THREE.DoubleSide, roughness: .1, iridescence: .8 })); m.userData.wing = s; m.castShadow = false; }
  } else if (kind === 'moth') {
    const L = KINDS.moth.size;
    const b = new THREE.CapsuleGeometry(L * .1, L * .45, 4, 8); b.rotateX(Math.PI / 2); add(clean(b), mat(0x8a7350, { roughness: .9, sheen: 1, sheenColor: new THREE.Color(.8, .7, .5) }));
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    x.fillStyle = '#9a8460'; x.beginPath(); x.moveTo(0, 64); x.bezierCurveTo(30, 0, 120, 10, 124, 50); x.bezierCurveTo(118, 90, 50, 120, 0, 64); x.fill();
    x.fillStyle = '#5a4630'; for (let i = 0; i < 18; i++) { x.globalAlpha = .4; x.beginPath(); x.arc(20 + Math.random() * 90, 30 + Math.random() * 60, 3 + Math.random() * 6, 0, 7); x.fill(); }
    x.globalAlpha = 1; x.fillStyle = '#2a2018'; x.beginPath(); x.arc(80, 52, 9, 0, 7); x.fill(); x.fillStyle = '#d8c8a0'; x.beginPath(); x.arc(80, 52, 4, 0, 7); x.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    for (const s of [-1, 1]) { const w = new THREE.PlaneGeometry(L * .9, L * .8); w.translate(L * .45, 0, 0); w.rotateX(-Math.PI / 2); if (s < 0) w.scale(-1, 1, 1); const p = new THREE.Group(); const m = new THREE.Mesh(w, new THREE.MeshStandardMaterial({ map: t, alphaTest: .5, side: THREE.DoubleSide, roughness: .9 })); m.castShadow = true; p.add(m); p.userData.wing = s; grp.add(p); }
  } else if (kind === 'caterpillar') {
    const L = KINDS.caterpillar.size, segs = [];
    for (let i = 0; i < 11; i++) { const s = new THREE.SphereGeometry(L * .075 * (i === 10 ? 1.1 : 1), 10, 8); s.translate(0, L * .07, (i - 5) * L * .09); segs.push(s); }
    const m = add(mergeGeometries(segs.map(clean)), mat(0x6aa030, { roughness: .55, clearcoat: .3 }));
    const sp = []; for (let i = 0; i < 10; i++) for (const s of [-1, 1]) { const d = new THREE.SphereGeometry(L * .018, 5, 4); d.translate(s * L * .05, L * .12, (i - 5) * L * .09); sp.push(d); }
    add(mergeGeometries(sp.map(clean)), mat(0xf0e060, { roughness: .4 }));
    m.userData.crawl = true;
  } else if (kind === 'egg') {
    const L = KINDS.egg.size, eggs = [];
    const twig = []; const R = RNG(5); for (let i = 0; i < 40; i++) { const a = R() * 6.28, r = L * (1 + R() * .9); const g = cyl(L * .03, L * .02, L * (.8 + R() * .8), 4); g.rotateZ(Math.PI / 2 + (R() - .5) * .4); g.rotateY(a); g.translate(Math.cos(a) * r * .5, L * .05 + R() * L * .25, Math.sin(a) * r * .5); twig.push(g); }
    add(mergeGeometries(twig.map(clean)), mat(0x6a5236, { roughness: .95 }));
    for (let i = 0; i < 3; i++) { const e = new THREE.SphereGeometry(L * .5, 16, 12); e.scale(.78, 1, .78); e.rotateZ(1.3 + i * .2); e.translate((i - 1) * L * .55, L * .42, (i % 2) * L * .3); eggs.push(e); }
    add(mergeGeometries(eggs.map(clean)), mat(0xe8e0c8, { roughness: .6, sheen: .3 }));
  }
  return grp;
}

export class Food {
  constructor(world, opts = {}) {
    this.world = world; this.list = []; this.group = new THREE.Group(); world.scene.add(this.group);
    this.models = {}; for (const k of Object.keys(KINDS)) this.models[k] = makeModel(k);
    const R = RNG(opts.seed || 777);
    let id = 0;
    const bugKinds = ['cricket', 'cricket', 'beetle', 'fly', 'moth', 'caterpillar', 'grasshopper'];
    const tryPlace = (kind, rMax) => {
      for (let t = 0; t < 30; t++) {
        const a = R() * 6.28, r = Math.pow(R(), .7) * rMax; const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (!world.isFree(x, z, kind === 'egg' ? .6 : .05)) continue;
        this.add(id++, kind, x, z, R); return;
      }
    };
    for (let i = 0; i < 520; i++) tryPlace(bugKinds[Math.floor(R() * bugKinds.length)], i < 220 ? 14 : 95);
    for (let i = 0; i < 70; i++) tryPlace('egg', i < 12 ? 25 : 95);
    this.tmp = new THREE.Vector3();
  }
  add(id, kind, x, z, R) {
    const m = this.models[kind].clone(); m.visible = false; this.group.add(m);
    const y = this.world.height(x, z);
    const f = { id, kind, value: KINDS[kind].value, pos: new THREE.Vector3(x, y, z), home: new THREE.Vector3(x, y, z), yaw: R() * 6.28, alive: true, mesh: m, t: R() * 10, vel: new THREE.Vector3(), hop: 0, respawn: 0, phase: R() * 6.28 };
    if (kind === 'fly' || kind === 'moth') f.pos.y += .2 + R() * .5;
    this.list.push(f);
  }
  byId(id) { return this.list.find(f => f.id === id); }
  // can this species eat that kind?
  edible(f, species) { return f.alive && (f.kind === 'egg' ? species === 'komodo' : true); }
  eat(id) { const f = this.byId(id); if (!f || !f.alive) return null; f.alive = false; f.mesh.visible = false; f.respawn = 75 + (id % 7) * 5; return f; }
  // nearest edible within range in front of a point (for auto-aim)
  pick(from, dirYaw, range, species, cone = 1.1) {
    let best = null, bd = Infinity;
    for (const f of this.list) { if (!this.edible(f, species)) continue; const dx = f.pos.x - from.x, dz = f.pos.z - from.z, dy = f.pos.y - from.y; const d = Math.hypot(dx, dy, dz); if (d > range) continue;
      let a = Math.atan2(dx, dz) - dirYaw; while (a > Math.PI) a -= 6.283; while (a < -Math.PI) a += 6.283; if (Math.abs(a) > cone && d > range * .25) continue; const score = d * (1 + Math.abs(a)); if (score < bd) { bd = score; best = f; } }
    return best;
  }
  nearest(from, species, maxD = 300) { let best = null, bd = maxD; for (const f of this.list) { if (!this.edible(f, species)) continue; const d = f.pos.distanceTo(from); if (d < bd) { bd = d; best = f; } } return best; }

  update(dt, player, camera) {
    const S = player.S, see = Math.max(3, S * 22), cam = camera.position;
    const threat = player.speedNow / Math.max(.02, S); // body lengths / s
    for (const f of this.list) {
      if (!f.alive) { f.respawn -= dt; if (f.respawn <= 0) { if (!this.world.insideBox(f.home.x, f.home.z) || f.home.distanceTo(player.pos) < see * .5) { f.respawn = 5; continue; } f.alive = true; f.pos.copy(f.home); if (f.kind === 'fly' || f.kind === 'moth') f.pos.y += .3; } continue; }
      const dCam = f.pos.distanceTo(cam);
      f.mesh.visible = dCam < see + KINDS[f.kind].size * 300;
      if (!f.mesh.visible && dCam > see * 2) continue;
      f.t += dt;
      const dP = f.pos.distanceTo(player.pos), scary = dP < S * 2.2 && (threat > player.sp.walk * 1.4 || S > .4 && dP < S * .9);
      const k = f.kind, gy = this.world.height(f.pos.x, f.pos.z);
      if (k === 'cricket' || k === 'grasshopper') {
        if (f.hop > 0) { f.vel.y -= 9.8 * dt; f.pos.addScaledVector(f.vel, dt); if (f.pos.y <= gy) { f.pos.y = gy; f.hop = 0; f.vel.set(0, 0, 0); } }
        else { f.pos.y = gy; if ((scary && Math.random() < dt * 6) || Math.random() < dt * .05) { const a = scary ? Math.atan2(f.pos.x - player.pos.x, f.pos.z - player.pos.z) + (Math.random() - .5) : Math.random() * 6.28; const v = k === 'grasshopper' ? 1.8 : 1.3; f.vel.set(Math.sin(a) * v * .6, v, Math.cos(a) * v * .6); f.hop = 1; f.yaw = a; } }
      } else if (k === 'beetle' || k === 'caterpillar') {
        const sp = k === 'beetle' ? .025 : .008; f.yaw += Math.sin(f.t * .7 + f.phase) * dt * .8; if (scary && k === 'beetle') f.yaw = Math.atan2(f.pos.x - player.pos.x, f.pos.z - player.pos.z);
        const mv = (Math.sin(f.t * .5 + f.phase) > -.3 ? 1 : 0) * sp * (scary ? 3 : 1); f.pos.x += Math.sin(f.yaw) * mv * dt; f.pos.z += Math.cos(f.yaw) * mv * dt;
        if (f.pos.distanceTo(f.home) > 1.5) f.yaw = Math.atan2(f.home.x - f.pos.x, f.home.z - f.pos.z);
        f.pos.y = this.world.height(f.pos.x, f.pos.z);
      } else if (k === 'fly' || k === 'moth') {
        const sp = k === 'fly' ? .9 : .5; const tgt = this.tmp.set(f.home.x + Math.sin(f.t * .9 + f.phase) * .8, gy + .25 + Math.sin(f.t * 1.7) * .15 + (k === 'moth' ? .2 : 0), f.home.z + Math.cos(f.t * 1.1 + f.phase * 2) * .8);
        if (scary) tgt.set(f.pos.x + (f.pos.x - player.pos.x) * 3, f.pos.y + .3, f.pos.z + (f.pos.z - player.pos.z) * 3);
        f.vel.lerp(tgt.sub(f.pos).normalize().multiplyScalar(sp), 1 - Math.exp(-dt * 3)); f.vel.x += (Math.random() - .5) * dt * 6 * sp; f.vel.y += (Math.random() - .5) * dt * 4 * sp;
        f.pos.addScaledVector(f.vel, dt); f.pos.y = Math.max(gy + .03, f.pos.y); if (f.pos.distanceTo(f.home) > 4) f.home.lerp(f.pos, .5);
        f.yaw = Math.atan2(f.vel.x, f.vel.z);
        // landed moth rests sometimes
        if (k === 'moth' && Math.sin(f.t * .2 + f.phase) > .8 && !scary) { f.pos.y = Math.max(gy, f.pos.y - dt * .3); }
      } else if (k === 'egg') { f.pos.y = gy; }
      f.mesh.position.copy(f.pos); f.mesh.rotation.y = f.yaw;
      // wing flaps / crawl wave
      if (k === 'fly' || k === 'moth') for (const c of f.mesh.children) if (c.userData.wing) { const flap = k === 'fly' ? Math.sin(f.t * 120) * .6 : Math.sin(f.t * 25) * .9; c.rotation.z = c.userData.wing * flap; }
      if (k === 'caterpillar') f.mesh.scale.set(1, 1 + Math.sin(f.t * 6) * .08, 1 - Math.sin(f.t * 6) * .06);
    }
  }
  setHighlight(f) { this.hl = f; }
}
