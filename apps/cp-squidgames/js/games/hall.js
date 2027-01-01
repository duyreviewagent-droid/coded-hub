// The dormitory hall (stacked bunks, the hanging piggy bank) used between games, plus the title,
// creator stage, winner and icon shots.
import * as THREE from '../../three/three.module.js';
import { Person, randomLook } from '../people.js';
import { concreteMaterial, makeGuard, makeDoll } from '../world.js';
import { buildArena } from './rlgl.js';
import { CAST } from '../cast.js';
import * as rps from './rps.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const MAX_PRIZE = (CAST.length) * 100000000;

function billTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 112; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, '#d9a04a'); gr.addColorStop(0.5, '#efc56e'); gr.addColorStop(1, '#d08d3d');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 112);
  g.strokeStyle = 'rgba(120,70,20,.6)'; g.lineWidth = 3; g.strokeRect(6, 6, 244, 100);
  g.fillStyle = 'rgba(110,60,20,.8)'; g.font = 'bold 30px Helvetica'; g.fillText('50000', 20, 44); g.font = '14px Helvetica'; g.fillText('BANK OF KOREA', 20, 92);
  g.fillStyle = 'rgba(150,90,40,.35)'; g.beginPath(); g.arc(190, 56, 34, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** the glass piggy bank with money inside; setLevel(0..1) */
export function makePig() {
  const G = new THREE.Group();
  const glass = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.04, transmission: 1, thickness: 0.4, ior: 1.45, transparent: true, opacity: 1, specularIntensity: 1, envMapIntensity: 1.4, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.SphereGeometry(2, 48, 32), glass); body.scale.set(1.3, 1, 1); G.add(body);
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.6, 32), glass); snout.rotation.z = Math.PI / 2; snout.position.set(2.65, 0.1, 0); G.add(snout);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.8, 20), glass); ear.position.set(1.7, 1.6, s * 0.8); ear.rotation.set(s * 0.4, 0, -0.5); G.add(ear);
    for (const fx of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.32, 0.9, 20), glass); leg.position.set(fx * 1.3, -1.9, s * 0.95); G.add(leg); }
  }
  const tail = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.08, 10, 20, Math.PI * 1.6), glass); tail.position.set(-2.65, 0.4, 0); tail.rotation.y = Math.PI / 2; G.add(tail);
  // brass coin slot + chain
  const brass = new THREE.MeshStandardMaterial({ color: '#b8923a', metalness: 1, roughness: 0.3 });
  const slot = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 0.2), brass); slot.position.y = 2.0; G.add(slot);
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 12, 8), brass); chain.position.y = 8; G.add(chain);
  // money: instanced bills, filled from the bottom
  const N = 1400;
  const bills = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.012, 0.28), new THREE.MeshStandardMaterial({ map: billTexture(), roughness: 0.75 }), N);
  bills.castShadow = false; G.add(bills);
  const slots = [];
  for (let i = 0; i < N * 6 && slots.length < N; i++) {
    const p = V((Math.random() * 2 - 1) * 2.35, (Math.random() * 2 - 1) * 1.75, (Math.random() * 2 - 1) * 1.75);
    if ((p.x / 2.35) ** 2 + (p.y / 1.8) ** 2 + (p.z / 1.8) ** 2 < 0.96) slots.push(p);
  }
  slots.sort((a, b) => a.y - b.y);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const placed = slots.map(p => { e.set((Math.random() - 0.5) * 0.6, Math.random() * Math.PI, (Math.random() - 0.5) * 0.6); return m.compose(p, q.setFromEuler(e), V(1, 1, 1)).clone(); });
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  let level = -1;
  const setLevel = v => {
    const n = Math.floor(Math.max(0, Math.min(1, v)) * slots.length);
    if (n === level) return; level = n;
    for (let i = 0; i < slots.length; i++) bills.setMatrixAt(i, i < n ? placed[i] : hide);
    bills.instanceMatrix.needsUpdate = true;
  };
  setLevel(0);
  return { group: G, setLevel };
}

/** the hall: concrete box with towering stacked bunks */
export function buildHall(scene, o = {}) {
  const W = 44, D = 34, Hh = 16;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), concreteMaterial(6, 105)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  floor.material.roughness = 0.45; scene.add(floor);
  const wallM = concreteMaterial(4, 115);
  for (const [w, x, z, ry] of [[W, 0, -D / 2, 0], [W, 0, D / 2, Math.PI], [D, -W / 2, 0, Math.PI / 2], [D, W / 2, 0, -Math.PI / 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, Hh), wallM); m.position.set(x, Hh / 2, z); m.rotation.y = ry; m.receiveShadow = true; scene.add(m);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), concreteMaterial(4, 70)); ceil.rotation.x = Math.PI / 2; ceil.position.y = Hh; scene.add(ceil);
  // bunks: posts, mattresses, blankets, pillows, as instances
  const post = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 1, 0.06), new THREE.MeshStandardMaterial({ color: '#9aa3a8', metalness: 0.8, roughness: 0.35 }), 3000);
  const matt = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, 0.16, 1.95), new THREE.MeshStandardMaterial({ color: '#e8e6e0', roughness: 0.9 }), 800);
  const blank = new THREE.InstancedMesh(new THREE.BoxGeometry(0.97, 0.06, 1.3), new THREE.MeshStandardMaterial({ color: '#3d5f7a', roughness: 0.95 }), 800);
  const pil = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.1, 0.35), new THREE.MeshStandardMaterial({ color: '#f4f2ee', roughness: 0.9 }), 800);
  const rail = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.05, 0.05), post.material, 3000);
  let np = 0, nm = 0, nr = 0; const M = new THREE.Matrix4(), Q = new THREE.Quaternion();
  const put = (im, i, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0) => { im.setMatrixAt(i, M.compose(V(x, y, z), Q.setFromAxisAngle(V(0, 1, 0), ry), V(sx, sy, sz))); };
  const bank = (x0, z0, along, ry, cols) => {
    // a stack of bunks against a wall, stepped like the show's towers
    for (let c = 0; c < cols; c++) {
      const levels = 4 + Math.round(3 * Math.abs(Math.sin(c * 0.7))) + (c % 3 === 0 ? 1 : 0);
      for (let l = 0; l < levels; l++) {
        const y = 0.45 + l * 1.45;
        const off = c * 1.05;
        const x = x0 + along.x * off, z = z0 + along.z * off;
        const dx = Math.cos(ry), dz = -Math.sin(ry);
        put(matt, nm, x, y, z, 1, 1, 1, ry); put(blank, nm, x + dz * 0.3, y + 0.1, z + dx * 0.3, 1, 1, 1, ry);
        put(pil, nm, x - dz * 0.75, y + 0.12, z - dx * 0.75, 1, 1, 1, ry); nm++;
        put(rail, nr++, x, y + 0.5, z + 0, 1.0, 1, 1, ry);
      }
      const hgt = 0.45 + levels * 1.45;
      for (const s of [-1, 1]) for (const e of [-1, 1]) {
        const px = x0 + along.x * (c * 1.05 + s * 0.5), pz = z0 + along.z * (c * 1.05 + s * 0.5);
        const ox = -Math.sin(ry) * e * 0.97, oz = -Math.cos(ry) * e * 0.97;
        put(post, np++, px + ox, hgt / 2, pz + oz, 1, hgt, 1);
      }
    }
  };
  bank(-19.5, -15.6, V(1, 0, 0), Math.PI / 2, 38);
  bank(-20.8, -12, V(0, 0, 1), 0, 20);
  bank(20.8, -12, V(0, 0, 1), 0, 20);
  for (const im of [post, matt, blank, pil, rail]) { im.count = im === post ? np : im === rail ? nr : nm; im.castShadow = true; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; scene.add(im); }
  // fluorescent lights
  const tube = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#f2f6ff', emissiveIntensity: o.dark ? 0 : 3 });
  for (let x = -15; x <= 15; x += 6) for (let z = -10; z <= 10; z += 6) { const t = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.25), tube); t.position.set(x, Hh - 0.3, z); scene.add(t); }
  if (o.dark) { scene.background = new THREE.Color('#030305'); scene.fog = new THREE.Fog('#030305', 12, 40); return { tube }; }
  scene.add(new THREE.HemisphereLight('#e8eefc', '#5a5650', 0.55));
  const key = new THREE.SpotLight('#fff6e8', 320, 60, 0.9, 0.6, 1.6); key.position.set(4, Hh - 0.5, 8); key.target.position.set(0, 0, -2);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0003; key.shadow.normalBias = 0.03; scene.add(key, key.target);
  for (const [x, z] of [[-12, 0], [12, 0], [0, -10]]) { const p = new THREE.PointLight('#e8f0ff', 40, 40, 1.6); p.position.set(x, Hh - 2, z); scene.add(p); }
  scene.background = new THREE.Color('#1a1b1d');
  scene.fog = new THREE.Fog('#1a1b1d', 30, 70);
}

/** a crowd of the remaining players, standing in loose rows */
function crowd(E, scene, nums, { center = V(0, 0, 0), face = 0, pose = 'idle', spacing = 1.05, player = true } = {}) {
  const list = (player ? [E.state.num] : []).concat(nums);
  const people = [];
  const cols = Math.ceil(Math.sqrt(list.length * 2));
  // the player stands front and centre
  list.forEach((n, i) => {
    const p = E.person(n);
    const row = Math.floor(i / cols), col = i % cols;
    const x = (col - (cols - 1) / 2 + (row % 2) * 0.5) * spacing + (Math.sin(n * 7.1) * 0.18);
    const z = -row * spacing * 1.1 + Math.cos(n * 3.3) * 0.15;
    p.position.set(center.x + x, 0, center.z + z);
    p.object.rotation.y = face + Math.sin(n) * 0.25;
    p.setPose(n === E.state.num ? 'idle' : (Math.sin(n * 13) > 0.5 ? 'nervous' : pose));
    scene.add(p.object); people.push(p);
  });
  return people;
}

function scene0(E, camPos, camLook, fov = 45) {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.1, 500);
  cam.position.copy(camPos); cam.lookAt(camLook);
  E.setScene(scene, cam);
  E.setAO(false);
  return { scene, cam };
}

export async function title(E) {
  const { scene, cam } = scene0(E, V(9, 2.2, -10), V(0, 3, 30), 40);
  const A = buildArena(E, scene);
  // a few players at the start line, guards at the side
  const ps = [];
  for (let i = 0; i < 26; i++) { const n = CAST[(i * 7) % CAST.length]; const p = E.person(n); p.position.set(-12 + (i % 13) * 2 + Math.sin(i) * 0.5, 0, -2 - Math.floor(i / 13) * 1.6); p.setPose(i % 4 ? 'idle' : 'nervous'); scene.add(p.object); ps.push(p); }
  const gs = [];
  ['circle', 'triangle', 'square', 'circle'].forEach((s, i) => { const g = makeGuard(s, 900 + i); g.position.set(i < 2 ? -19 : 19, 0, 10 + (i % 2) * 18); g.object.rotation.y = i < 2 ? Math.PI / 2 : -Math.PI / 2; g.setPose('idle'); scene.add(g.object); gs.push(g); });
  let t = 0;
  E.setExposure(1.0); E.setBloom(0.2);
  E.update = dt => {
    t += dt;
    const a = Math.sin(t * 0.05) * 0.5;
    cam.position.set(6 + Math.sin(t * 0.07) * 4, 2.0 + Math.sin(t * 0.11) * 0.3, -9);
    cam.lookAt(0, 3.2, 40);
    A.doll.head.rotation.y = Math.PI + Math.sin(t * 0.25) * 0.15;
    ps.forEach(p => p.update(dt)); gs.forEach(g => g.update(dt)); A.update(dt);
  };
}

export async function creatorStage(E) {
  const { scene, cam } = scene0(E, V(0.0, 1.15, 4.4), V(-1.25, 0.95, 0), 38);
  E.setAO(true, 0.35);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), concreteMaterial(10, 70)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.material.roughness = 0.5; scene.add(floor);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.95, 0.06, 64), new THREE.MeshStandardMaterial({ color: '#202024', roughness: 0.4, metalness: 0.4 })); ped.position.set(-1.25, 0.03, 0); ped.receiveShadow = true; scene.add(ped);
  scene.background = new THREE.Color('#0b0b0d'); scene.fog = new THREE.Fog('#0b0b0d', 6, 22);
  const spot = new THREE.SpotLight('#fff1e0', 160, 20, 0.45, 0.5, 1.5); spot.position.set(1, 6, 3); spot.target.position.set(-1.25, 0.8, 0); spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.bias = -0.0002; scene.add(spot, spot.target);
  const rim = new THREE.SpotLight('#ff4f8f', 120, 20, 0.5, 0.6, 1.5); rim.position.set(-4, 4, -4); rim.target.position.set(-1.25, 1, 0); scene.add(rim, rim.target);
  scene.add(new THREE.HemisphereLight('#c8d0ff', '#222', 0.5));
  // a pink guard in the dark behind
  const g = makeGuard('triangle', 905); g.position.set(1.8, 0, -3.5); g.object.rotation.y = -0.4; scene.add(g.object);
  let p = null, rot = 0.3;
  E.setExposure(1.05); E.setBloom(0.25);
  E.update = dt => {
    rot += dt * 0.35; if (p) { p.object.rotation.y = Math.sin(rot) * 0.8; p.update(dt); }
    g.update(dt);
    if (E.mouse.down && E.mouse.x < innerWidth * 0.55) rot += E.mouse.dx * 0.01;
  };
  return {
    set(L) {
      if (p) { scene.remove(p.object); p.dispose(); }
      p = new Person({ ...L }); p.position.set(-1.25, 0.06, 0); p.setPose('idle'); scene.add(p.object);
      for (let i = 0; i < 20; i++) p.update(0.05);
      return p;
    },
  };
}

function hallScene(E, opts = {}) {
  const { scene, cam } = scene0(E, V(0, 2.2, 13), V(0, 2.6, -4), 50);
  buildHall(scene);
  const pig = makePig(); pig.group.position.set(0, 8.2, -3); scene.add(pig.group);
  pig.setLevel(E.state.prize / MAX_PRIZE);
  const people = crowd(E, scene, E.state.alive, { center: V(0, 0, 6), face: 0 });
  const guards = [];
  ['circle', 'triangle', 'square', 'square'].forEach((s, i) => { const g = makeGuard(s, 920 + i); g.position.set(i % 2 ? 9 : -9, 0, 2 + Math.floor(i / 2) * 6); g.object.rotation.y = i % 2 ? -Math.PI / 2 : Math.PI / 2; scene.add(g.object); guards.push(g); });
  E.setExposure(1.0); E.setBloom(0.2, 0.95);
  return { scene, cam, pig, people, guards };
}

export async function intro(E) {
  const H = hallScene(E);
  E.hud.show(false);
  E.AU.music('waltz');
  let t = 0;
  E.update = dt => {
    t += dt;
    H.cam.position.set(Math.sin(t * 0.12) * 6, 2.0 + t * 0.12, 14 - t * 0.25);
    H.cam.lookAt(0, 3 + t * 0.12, -3);
    H.people.forEach(p => p.update(dt)); H.guards.forEach(g => g.update(dt));
    H.pig.group.rotation.y = Math.sin(t * 0.2) * 0.2;
  };
  await E.fade(0, 1200);
  E.hud.center('PLAYER ' + String(E.state.num).padStart(3, '0'), 'You wake up in a hall with ' + (E.aliveCount() - 1) + ' strangers.', 4);
  await E.wait(1500);
  await E.AU.say('welcome');
  E.hud.sub('Prize: <b style="color:#ffd65a">₩100,000,000</b> for every player who is eliminated.', 4);
  await E.wait(3500);
  await E.fade(1, 600);
}

export async function lobby(E, i) {
  const H = hallScene(E);
  E.hud.show(true); E.hud.stats();
  let t = 0;
  E.update = dt => {
    t += dt;
    H.cam.position.set(Math.sin(t * 0.08) * 5, 2.4, 13 - Math.min(t, 6) * 0.3);
    H.cam.lookAt(0, 3, -3);
    H.people.forEach(p => p.update(dt)); H.guards.forEach(g => g.update(dt));
  };
  await E.fade(0, 700);
  if (i === 1 && (E.state.season || 1) === 1 && !E.state.shape) {
    // the shapes are picked before anyone knows what the game is
    E.AU.say('chooseshape');
    E.panel(`<div class="card"><h2>CHOOSE A SHAPE</h2><p>Pick one. You won't know what it's for until the game begins.</p>
      <div class="choices">${['circle', 'triangle', 'star', 'umbrella'].map(s => `<div class="choice" data-s="${s}">${{ circle: '○', triangle: '△', star: '☆', umbrella: '☂' }[s]}</div>`).join('')}</div></div>`);
    await new Promise(res => document.querySelectorAll('.choice').forEach(el => el.onclick = () => { E.AU.sfx.click(); E.state.shape = el.dataset.s; E.closePanel(); res(); }));
  }
}

export async function intermission(E) {
  const H = hallScene(E);
  const before = E.state.prizeShown ?? 0, after = E.state.prize;
  H.pig.setLevel(before / MAX_PRIZE);
  E.hud.show(true); E.hud.stats();
  E.AU.music('waltz');
  // money rains into the pig
  const N = 260, fall = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.012, 0.28), new THREE.MeshStandardMaterial({ map: billTexture(), roughness: 0.75, side: THREE.DoubleSide }), N);
  H.scene.add(fall);
  const fb = Array.from({ length: N }, (_, i) => ({ p: V((Math.random() - 0.5) * 0.6, 15 + Math.random() * 12, -3 + (Math.random() - 0.5) * 0.6), r: V(Math.random() * 6, Math.random() * 6, Math.random() * 6), d: Math.random() * 4 }));
  const M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), Eu = new THREE.Euler();
  let t = 0, coinT = 0;
  E.update = dt => {
    t += dt;
    H.cam.position.set(Math.sin(t * 0.1) * 3, 3 + Math.min(t, 5) * 0.4, 12 - Math.min(t, 5) * 0.6);
    H.cam.lookAt(0, 6.5, -3);
    H.people.forEach(p => { if (p.num !== E.state.num && Math.sin(p.num) > 0.3) p.setPose('idle', { look: Math.sin(t + p.num) * 0.2 }); p.update(dt); });
    H.guards.forEach(g => g.update(dt));
    const f = Math.min(1, Math.max(0, (t - 1.5) / 5));
    H.pig.setLevel((before + (after - before) * f) / MAX_PRIZE);
    for (let i = 0; i < N; i++) {
      const b = fb[i];
      if (t > b.d && f < 1) { b.p.y -= dt * 4.5; b.r.x += dt * 3; b.r.z += dt * 2; if (b.p.y < 10) b.p.y = 15 + Math.random() * 4; }
      const s = t > b.d && f < 1 ? 1 : 0;
      M.compose(b.p, Qt.setFromEuler(Eu.set(b.r.x, b.r.y, b.r.z)), V(s, s, s)); fall.setMatrixAt(i, M);
    }
    fall.instanceMatrix.needsUpdate = true;
    coinT -= dt; if (f > 0 && f < 1 && coinT < 0) { coinT = 0.35; E.AU.sfx.coins(); }
  };
  await E.fade(0, 800);
  await E.wait(1200);
  E.AU.say('prize');
  E.state.prizeShown = after;
  await E.wait(5200);
  const done = E.state.game;
  E.AU.say('next');
  while (true) {
    E.panel(`<div class="card" style="max-width:600px;margin-top:34vh">
      <h2>GAME ${done} CLEARED</h2>
      <h1 style="font-size:34px">${E.aliveCount()} PLAYERS REMAIN</h1>
      <p style="font-size:26px;color:#ffd65a;font-weight:800">₩${Math.round(after).toLocaleString('en-US')}</p>
      <button class="btn big" id="next">NEXT GAME</button><button class="btn alt" id="side">DORM GAME: ROCK-PAPER-SCISSORS −1</button></div>`);
    const c = await new Promise(r => { document.getElementById('next').onclick = () => r('next'); document.getElementById('side').onclick = () => r('side'); if (E.Q.has('auto')) r('next'); });
    E.AU.sfx.click(); E.closePanel();
    if (c === 'next') break;
    await rps.play(E);
  }
  if (E.state.season === 23) {
    // the O/X vote: if most players choose X, the game stops and the prize is shared
    E.AU.say('vote');
    E.panel(`<div class="card" style="max-width:620px;margin-top:30vh"><h2>VOTE</h2><p>Keep playing, or stop and split the prize between the ${E.aliveCount()} survivors?</p>
      <div class="choices"><div class="choice" data-v="o" style="background:#1a3a8a;color:#fff;box-shadow:inset 0 0 0 6px #3a6ae8;width:170px;height:170px">O</div>
      <div class="choice" data-v="x" style="background:#8a1a2a;color:#fff;box-shadow:inset 0 0 0 6px #e83a5a;width:170px;height:170px">X</div></div>
      <p class="small">O = keep playing (you stay no matter what) · X = stop and split the prize</p></div>`);
    const mine = await new Promise(r => document.querySelectorAll('.choice').forEach(el => el.onclick = () => { E.AU.sfx.click(); r(el.dataset.v); }));
    let o = mine === 'o' ? 1 : 0, x = 1 - o;
    // most players want the money badly; more want out as the games get deadlier
    const pX = mine === 'o' ? 0 : 0.72, xers = [];   // the others go along with you
    for (const n of E.state.alive) { if (Math.random() < pX) { x++; xers.push(n); } else o++; }
    E.panel(`<div class="card" style="max-width:620px;margin-top:30vh"><h2>VOTE RESULT</h2>
      <div class="mrow"><span class="num" style="color:#6a9aff">O <span id="vo">0</span></span><span class="num" style="color:#ff6a8a">X <span id="vx">0</span></span></div></div>`);
    for (let i = 0; i <= Math.max(o, x); i++) { document.getElementById('vo').textContent = Math.min(i, o); document.getElementById('vx').textContent = Math.min(i, x); E.AU.sfx.tick(); await E.wait(60); }
    await E.wait(800);
    // voting O means you stay, whatever the others do: if X wins, the X voters go home and the rest carry on
    const stop = x > o && mine === 'x';
    if (x > o && mine === 'o') {
      E.state.alive = E.state.alive.filter(n => !xers.includes(n)); E.hud.stats();
      E.AU.say('vote_go');
      E.hud.center('X WINS', `${xers.length} players went home. You voted O, so you stay.`, 3.5);
    } else {
      E.AU.say(stop ? 'vote_stop' : 'vote_go');
      E.hud.center(stop ? 'X WINS' : 'O WINS', stop ? 'The game is over' : 'The games continue', 2.5);
    }
    await E.wait(2800);
    E.closePanel();
    await E.fade(1, 500);
    return stop ? 'stop' : 'go';
  }
  await E.fade(1, 500);
}

export async function winner(E) {
  const { scene, cam } = scene0(E, V(0, 2, 9), V(0, 4, -3), 45);
  E.setAO(true, 0.5);
  buildHall(scene);
  const pig = makePig(); pig.group.position.set(0, 8.2, -3); scene.add(pig.group); pig.setLevel(E.state.prize / MAX_PRIZE);
  const p = E.person(E.state.num); p.position.set(0, 0, 1); p.setPose('cheer'); scene.add(p.object);
  const spot = new THREE.SpotLight('#ffe6b0', 600, 30, 0.3, 0.5, 1.4); spot.position.set(0, 14, 2); spot.target = p.object; scene.add(spot);
  let t = 0;
  E.update = dt => { t += dt; cam.position.set(Math.sin(t * 0.15) * 5, 2.5 + Math.sin(t * 0.1), 8); cam.lookAt(0, 3.5, -1); p.update(dt); pig.group.rotation.y = t * 0.1; };
  await E.fade(0, 900);
}

export async function icon(E) {
  const { scene, cam } = scene0(E, V(0, 3.4, 2.6), V(0, 3.38, 0), 34);
  scene.background = new THREE.Color('#e4467f');
  const d = makeDoll(); scene.add(d.group); d.head.rotation.y = 0;
  const l = new THREE.DirectionalLight('#fff', 3); l.position.set(2, 5, 6); scene.add(l, new THREE.HemisphereLight('#fff', '#e4467f', 1.2));
  E.setBloom(0.1);
  E.update = () => {};
}

/** test: a close lineup of different bodies (?lineup=1) */
export async function lineup(E) {
  const cz = +(E.Q.get('cz') || 5.2), cx = +(E.Q.get('cx') || 0);
  const { scene, cam } = scene0(E, V(cx, cz < 3 ? 1.6 : 1.3, cz), V(cx, cz < 3 ? 1.55 : 1.0, 0), 40);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), concreteMaterial(8, 120)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  scene.background = new THREE.Color('#888');
  const sun = new THREE.DirectionalLight('#fff', 2.5); sun.position.set(3, 6, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); scene.add(sun, new THREE.HemisphereLight('#dde', '#554', 0.6));
  const ps = [];
  const start = +(E.Q.get('lineup')) || 1;
  for (let i = 0; i < 7; i++) { const p = E.person(CAST[(start + i * 3) % CAST.length]); p.position.set(-3 + i, 0, 0); p.object.rotation.y = E.Q.has('back') ? Math.PI : 0.0; p.setPose(E.Q.get('pose') || 'idle'); p.speed = 1.5; scene.add(p.object); ps.push(p); }
  E.update = dt => ps.forEach(p => p.update(dt));
}
