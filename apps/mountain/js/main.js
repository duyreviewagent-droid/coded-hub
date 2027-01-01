// Mountain-Of-Death? — you are HUMAN's man, running up a mountain trail with a sniper on your heels.
// The sniper starts with no bullets: he spends 20 s searching for ammo, then comes after you with a
// 6-round magazine. Every 6 shots he must reload for 10 s. His laser dot tracks you slower than you can
// side-step, and locks a moment before he fires — so every shot can be dodged.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import * as W from './world.js';
import { prepare, Body, dressSniper, cloneKind, clamp, lerp, smooth, damp } from './people.js';
import * as SND from './audio.js';

const Q = new URLSearchParams(location.search);
const AUTO = Q.has('auto'), MANUAL = Q.has('manual');
const $ = id => document.getElementById(id);

// ---------------------------------------------------------------- tuning
const SEARCH_TIME = 20;     // seconds the sniper spends finding ammo at the start
const MAG = 6;              // bullets per magazine
const RELOAD_TIME = 10;     // seconds to refill after every 6 shots
const BODY_R = 0.28;        // your body's radius (hitbox)
const STAND_H = 1.75, SLIDE_H = 0.85;

// ---------------------------------------------------------------- renderer / scene
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const scene = new THREE.Scene();
const FOG = new THREE.Color(0xb9c7d8);
scene.fog = new THREE.Fog(FOG, 90, 2200);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 6000);
const rearCam = new THREE.PerspectiveCamera(34, 300 / 170, 0.1, 3000);

const sunDir = new THREE.Vector3(0.6, 0.62, 0.5).normalize();
const sky = W.skyMesh(sunDir);
scene.add(sky);
{
  const pm = new THREE.PMREMGenerator(renderer);
  const ss = new THREE.Scene(); ss.add(W.skyMesh(sunDir));
  scene.environment = pm.fromScene(ss, 0.02).texture;
  scene.environmentIntensity = 1.0;
}
const sun = new THREE.DirectionalLight(0xfff0dc, 3.0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 160 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x8a8580, 0.9));

// far scenery follows you: peaks ringing the horizon, the valley floor far below
const far = new THREE.Group(); scene.add(far);
{
  const r = W.rng(77);
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2 + r.r(-0.15, 0.15), d = r.r(900, 1500);
    const p = W.peakMesh(i * 13 + 3, r.r(320, 680), r.r(420, 720));
    p.position.set(Math.cos(a) * d, r.r(-150, -70), Math.sin(a) * d); far.add(p);
  }
  const vm = new THREE.MeshStandardMaterial({ color: 0xc8d2de, map: W.TEX.albedo.clone(), roughness: 0.95 });
  vm.map.repeat.set(300, 300); vm.map.needsUpdate = true;
  const valley = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), vm); valley.rotation.x = -Math.PI / 2; valley.position.y = -140; far.add(valley);
  const fm = new THREE.MeshStandardMaterial({ color: 0x1b2a20, roughness: 0.95 });
  for (let i = 0; i < 70; i++) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(r.r(40, 140), r.r(40, 140), 6, 20), fm);
    const a = r.r(0, 6.28), d = r.r(150, 1900); f.position.set(Math.cos(a) * d, -138, Math.sin(a) * d); f.scale.z = r.r(0.4, 1); far.add(f);
  }
}

// falling snow around the camera
const SNOW_N = 5000, snowGeo = new THREE.BufferGeometry(), snowPos = new Float32Array(SNOW_N * 3);
for (let i = 0; i < SNOW_N; i++) { snowPos[i * 3] = (Math.random() - 0.5) * 70; snowPos[i * 3 + 1] = Math.random() * 30; snowPos[i * 3 + 2] = (Math.random() - 0.5) * 70; }
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ size: 0.07, map: dotTex, transparent: true, depthWrite: false, color: 0xffffff, opacity: 0.9 }));
snow.frustumCulled = false; scene.add(snow);
const snowOrigin = new THREE.Vector3();

// puffs of snow / blood
const PN = 1500, pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 4), pVel = new Float32Array(PN * 3), pLife = new Float32Array(PN);
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 4));
const puffs = new THREE.Points(pGeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { map: { value: dotTex } },
  vertexShader: 'attribute vec4 color; varying vec4 vC; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = 260.0 / -mv.z; gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'uniform sampler2D map; varying vec4 vC; void main(){ gl_FragColor = vec4(vC.rgb, vC.a * texture2D(map, gl_PointCoord).a); }',
}));
puffs.frustumCulled = false; scene.add(puffs);
let pNext = 0;
function puff(p, n, col, spd = 3, up = 2) {
  for (let i = 0; i < n; i++) {
    const k = pNext; pNext = (pNext + 1) % PN;
    pPos[k * 3] = p.x; pPos[k * 3 + 1] = p.y; pPos[k * 3 + 2] = p.z;
    pVel[k * 3] = (Math.random() - 0.5) * spd; pVel[k * 3 + 1] = Math.random() * up + 0.5; pVel[k * 3 + 2] = (Math.random() - 0.5) * spd;
    pCol[k * 4] = col.r; pCol[k * 4 + 1] = col.g; pCol[k * 4 + 2] = col.b; pCol[k * 4 + 3] = 0.9;
    pLife[k] = 0.6 + Math.random() * 0.7;
  }
}
function updatePuffs(dt) {
  for (let k = 0; k < PN; k++) {
    if (pLife[k] <= 0) { pCol[k * 4 + 3] = 0; continue; }
    pLife[k] -= dt; pVel[k * 3 + 1] -= 6 * dt;
    pPos[k * 3] += pVel[k * 3] * dt; pPos[k * 3 + 1] += pVel[k * 3 + 1] * dt; pPos[k * 3 + 2] += pVel[k * 3 + 2] * dt;
    pCol[k * 4 + 3] = Math.max(0, Math.min(0.9, pLife[k] * 1.4));
  }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
}

// laser sight
const laserMat = new THREE.MeshBasicMaterial({ color: 0xff2010, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const laser = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6, 1, true).rotateX(Math.PI / 2), laserMat);
laser.visible = false; scene.add(laser);
const dot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false }));
const dotGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color: 0xff2010, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.9 }));
dotGlow.scale.setScalar(0.9); dot.add(dotGlow);
const dotLight = new THREE.PointLight(0xff1a0a, 4, 4, 2); dot.add(dotLight);
dot.visible = false; scene.add(dot);
const flash = new THREE.PointLight(0xffc070, 0, 14, 2); scene.add(flash);

// ---------------------------------------------------------------- post
let composer, film;
const FilmShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, res: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform vec2 res; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){ vec2 c = vUv - 0.5; float r2 = dot(c,c); vec2 off = c * r2 * 0.005;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= mix(1.0, 0.6, smoothstep(0.08, 0.7, r2 * 1.5));
      col += (h(vUv * res + fract(time) * 91.7) - 0.5) * 0.03;
      gl_FragColor = vec4(col, 1.0); }`,
};
function buildComposer() {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: renderer.getPixelRatio() < 1.5 ? 4 : 0 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.5, 0.9));
  composer.addPass(new OutputPass());
  film = new ShaderPass(FilmShader); composer.addPass(film);
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); film.uniforms.res.value.set(w, h); }
}
addEventListener('resize', resize);

// ---------------------------------------------------------------- state
const G = {
  state: 'loading', t: 0, runSeed: 1,
  pz: 0, pu: 0, py: 0, vy: 0, vx: 0, onGround: true, speed: 0, stamina: 1, health: 100,
  slideT: 0, stumbleT: 0, airT: 0, landT: 9, time: 0, dist: 0, deadT: 0, fallT: 0, falling: false,
  best: +(localStorage.getItem('mod.best') || 0), why: '', hitFlash: 0, shake: 0, heartT: 0, yaw: 0,
  sn: { mode: 'search', gap: 28, ammo: 0, timer: SEARCH_TIME, cool: 0, aimT: 0, aimDur: 2.2, dotU: 0, lockU: 0, beepT: 0, u: 0, shots: 0, hits: 0, phase: 0, aim: 0 },
  input: { left: false, right: false, sprint: false, jump: false, slide: false },
  obstaclesHit: 0,
};
const keys = new Set();
let player = null, sniper = null, rifle = null, B = 5.5, SPRINT = 7.5;

// ---------------------------------------------------------------- streaming the mountain
const chunks = new Map();
let obstacles = [];
function chunkIndex(z) { return Math.floor(-z / W.CHUNK); }
function buildChunk(k) {
  const grp = new THREE.Group();
  grp.add(W.chunkMesh(k));
  const r = W.rng((G.runSeed * 7919 + k * 104729) >>> 0), z0 = -k * W.CHUNK;
  const trees = new THREE.InstancedMesh(W.TREE_GEO, W.MAT.tree, 46);
  trees.castShadow = true; trees.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  for (let i = 0; i < 46; i++) {
    const z = z0 - r() * W.CHUNK, left = r() < 0.6, d = left ? -r.r(8.5, 75) : r.r(9, 50), x = W.pathX(z) + d;
    const sc = r.r(0.65, 1.45);
    m.compose(p.set(x, W.height(x, z) - 0.2, z), q.setFromEuler(e.set(r.r(-0.04, 0.04), r.r(0, 6.3), r.r(-0.04, 0.04))), s.set(sc, sc * r.r(0.9, 1.2), sc));
    trees.setMatrixAt(i, m);
  }
  trees.computeBoundingSphere();
  grp.add(trees);
  for (let i = 0; i < 16; i++) {
    const z = z0 - r() * W.CHUNK, d = (r() < 0.5 ? -1 : 1) * r.r(7.2, 40), x = W.pathX(z) + d;
    const rk = new THREE.Mesh(W.ROCKS[Math.floor(r() * 6)], W.MAT.rock), sc = r.r(0.5, 2.8);
    rk.scale.set(sc, sc * r.r(0.6, 1.1), sc); rk.rotation.y = r.r(0, 6.3); rk.position.set(x, W.height(x, z) + sc * 0.15, z);
    rk.castShadow = rk.receiveShadow = true; grp.add(rk);
  }
  scene.add(grp);
  chunks.set(k, grp);
  const diff = clamp(k / 35, 0, 1);
  let z = z0 - r.r(4, 16);
  while (z > z0 - W.CHUNK + 2) {
    if (z < -60) spawnObstacle(z, r, diff);
    z -= r.r(20, 32) * (1 - diff * 0.4) * (B / 5.5);
  }
}
function streamWorld(force) {
  const kc = chunkIndex(G.pz);
  let built = 0;
  for (let k = kc - 2; k <= kc + 7; k++) if (!chunks.has(k)) { buildChunk(k); if (!force && ++built >= 1) break; }
  for (const [k, g] of chunks) if (k < kc - 2 || k > kc + 7) { scene.remove(g); g.traverse(o => { if (o.isMesh && o.geometry !== W.TREE_GEO && !W.ROCKS.includes(o.geometry)) o.geometry.dispose(); }); chunks.delete(k); }
  obstacles = obstacles.filter(o => { if (o.z > G.pz + 140) { scene.remove(o.node); return false; } return true; });
}

// Each obstacle carries a hitbox that matches what you see.
//   rock:     vertical cylinder (radius from the rock's real footprint, top from its real height)
//   log:      horizontal bar lying across the trail at its real height and thickness
//   branch:   a trunk hung across the trail at head height — slide under it
//   crevasse: a gap across the trail — be in the air while you cross it
//   rolling:  a boulder rolling across the trail (moving cylinder)
function spawnObstacle(z, r, diff) {
  const roll = r();
  const kind = roll < 0.24 ? 'boulder' : roll < 0.42 ? 'rock' : roll < 0.61 ? 'log' : roll < 0.76 ? 'branch' : roll < 0.87 + diff * 0.03 ? 'crevasse' : 'rolling';
  const cx = W.pathX(z), yaw = Math.atan(W.pathSlope(z)), full = W.PATH_HALF + 2.5;
  const node = new THREE.Group(), o = { kind, z, node, hit: false };
  if (kind === 'boulder' || kind === 'rock') {
    const big = kind === 'boulder', geo = W.ROCKS[Math.floor(r() * 6)];
    const sc = big ? r.r(0.95, 1.15) : r.r(0.38, 0.46), sy = big ? 1.2 : 0.9;
    const u = r.r(-W.PATH_HALF + 1.3, W.PATH_HALF - 1.3), x = cx + u;
    const mesh = new THREE.Mesh(geo, W.MAT.rock); mesh.scale.set(sc, sc * sy, sc); mesh.rotation.y = r.r(0, 6.3);
    mesh.castShadow = mesh.receiveShadow = true; node.add(mesh);
    const bb = geo.boundingBox, lift = -bb.min.y * sc * sy - (big ? 0.25 : 0.05);   // sit on the ground, slightly sunk
    const gy = W.height(x, z);
    node.position.set(x, gy + lift, z);
    // footprint radius (rotation-safe: use the average half-extent) and real top
    const rx = (bb.max.x - bb.min.x) / 2 * sc, rz = (bb.max.z - bb.min.z) / 2 * sc;
    Object.assign(o, { x, cz: z, rad: (rx + rz) / 2 * 0.92, top: gy + lift + bb.max.y * sc * sy - gy });
  } else if (kind === 'log' || kind === 'branch') {
    const R = kind === 'log' ? 0.26 : 0.2, y = kind === 'log' ? 0.24 : 1.32;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 1.1, full * 2, 14), W.MAT.bark);
    c.rotation.z = Math.PI / 2; c.position.y = y; c.castShadow = c.receiveShadow = true; node.add(c);
    if (kind === 'log') {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(full * 2 - 1, 0.06, 0.3), W.MAT.snow); cap.position.y = y + R - 0.01; node.add(cap);
    } else {
      for (let k = 0; k < 7; k++) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, r.r(0.8, 1.6), 6), W.MAT.bark);
        b.position.set(k * 1.6 - 4.8, y, 0); b.rotation.set(r.r(-1.2, 1.2), 0, r.r(-0.6, 0.6)); node.add(b);
        const nd = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.7, 8), W.MAT.needles); nd.position.set(k * 1.6 - 4.6, y - 0.35, r.r(-0.3, 0.3)); nd.rotation.x = Math.PI; node.add(nd);
      }
      for (const sx of [-1, 1]) { const rk = new THREE.Mesh(W.ROCKS[Math.floor(r() * 6)], W.MAT.rock); rk.scale.set(1, 1.2, 1); rk.position.set(sx * (full + 0.3), 0.6, 0); rk.castShadow = true; node.add(rk); }
    }
    node.position.set(cx, W.height(cx, z), z); node.rotation.y = yaw;
    Object.assign(o, { x: cx, cz: z, yaw, R, y });
  } else if (kind === 'crevasse') {
    const crack = new THREE.Mesh(new THREE.BoxGeometry(full * 2, 0.5, 1.9), W.MAT.crack); crack.position.y = -0.17; node.add(crack);
    for (const sz of [-1, 1]) { const lip = new THREE.Mesh(new THREE.BoxGeometry(full * 2, 0.12, 0.22), W.MAT.ice); lip.position.set(0, 0.05, sz * 1.0); lip.receiveShadow = true; node.add(lip); }
    node.position.set(cx, W.height(cx, z) + 0.02, z); node.rotation.y = yaw;
    Object.assign(o, { x: cx, cz: z, yaw, half: 0.95 });
  } else {
    const geo = W.ROCKS[Math.floor(r() * 6)], sc = 0.8;
    const mesh = new THREE.Mesh(geo, W.MAT.rock); mesh.scale.setScalar(sc); mesh.castShadow = true; node.add(mesh);
    const u = -W.PATH_HALF - 7, x = cx + u;
    node.position.set(x, W.height(x, z) + 0.7, z);
    Object.assign(o, { u, cz: z, rad: 0.95 * sc, top: 1.5, started: false });
  }
  scene.add(node); obstacles.push(o);
}

// ---------------------------------------------------------------- input
addEventListener('keydown', e => {
  if (e.metaKey) return;
  SND.init();
  const c = e.code;
  if (c === 'Space' || c === 'ArrowUp' || c === 'KeyW') {
    e.preventDefault();
    if (e.repeat) return;
    if (G.state === 'title') begin();
    else if (G.state === 'play') G.input.jump = true;
    else if (G.state === 'dead' && G.deadT > 1.2) begin();
    return;
  }
  if (c === 'KeyS' || c === 'ArrowDown') { if (!e.repeat && G.state === 'play') G.input.slide = true; e.preventDefault(); }
  if (c === 'KeyA' || c === 'ArrowLeft') G.input.left = true;
  if (c === 'KeyD' || c === 'ArrowRight') G.input.right = true;
  if (c === 'ShiftLeft' || c === 'ShiftRight') G.input.sprint = true;
  if (c === 'KeyM' && !e.repeat) SND.setMusic(SND.state.music > 0 ? 0 : 0.8);
  if (c === 'KeyN' && !e.repeat) SND.setSfx(SND.state.sfx > 0 ? 0 : 1);
});
addEventListener('keyup', e => {
  const c = e.code;
  if (c === 'KeyA' || c === 'ArrowLeft') G.input.left = false;
  if (c === 'KeyD' || c === 'ArrowRight') G.input.right = false;
  if (c === 'ShiftLeft' || c === 'ShiftRight') G.input.sprint = false;
});
addEventListener('blur', () => { G.input.left = G.input.right = G.input.sprint = false; });

// ---------------------------------------------------------------- run lifecycle
function resetRun() {
  for (const [, g] of chunks) scene.remove(g); chunks.clear();
  for (const o of obstacles) scene.remove(o.node); obstacles = [];
  G.runSeed = (Math.random() * 1e9) | 0;
  Object.assign(G, { pz: 0, pu: 0, vy: 0, vx: 0, onGround: true, speed: 0, stamina: 1, health: 100, slideT: 0, stumbleT: 0, airT: 0, landT: 9,
    time: 0, dist: 0, deadT: 0, fallT: 0, falling: false, why: '', hitFlash: 0, shake: 0, obstaclesHit: 0 });
  G.py = W.height(W.pathX(0), 0);
  Object.assign(G.input, { left: false, right: false, sprint: false, jump: false, slide: false });
  G.crevasse = null;
  Object.assign(G.sn, { mode: 'search', gap: 28, ammo: 0, timer: SEARCH_TIME, cool: 0, aimT: 0, dotU: 0, u: 0, shots: 0, hits: 0, aim: 0 });
  player.oneShot = null; player.pivot.rotation.set(0, 0, 0);
  sniper.oneShot = null;
  laser.visible = dot.visible = false;
  for (let i = 0; i < 10; i++) streamWorld(true);
}
function begin() {
  SND.init(); SND.start();
  resetRun();
  G.state = 'play';
  document.body.classList.add('playing');
  $('title').classList.add('hide'); $('dead').classList.add('hide');
  SND.sting();
}
function die(why) {
  if (G.state !== 'play') return;
  G.state = 'dead'; G.deadT = 0; G.why = why; G.health = Math.max(0, G.health);
  if (G.dist > G.best) { G.best = G.dist; try { localStorage.setItem('mod.best', String(Math.round(G.best))); } catch { } }
  if (!G.falling) player.play('Death_D', { hold: true });
  SND.death();
  laser.visible = dot.visible = false;
  document.body.classList.remove('playing');
  $('why').textContent = why;
  $('dstats').textContent = `you ran ${Math.round(G.dist)} m · best ${Math.round(G.best)} m · survived ${Math.round(G.time)} s · dodged ${G.sn.shots - G.sn.hits} of ${G.sn.shots} shots`;
  setTimeout(() => $('dead').classList.remove('hide'), 900);
}

// ---------------------------------------------------------------- player
const pX = () => W.pathX(G.pz) + G.pu;
function hurt(dmg, why, kind = 'hit') {
  G.health -= dmg; G.why = why; G.hitFlash = Math.max(G.hitFlash, dmg / 40); G.shake = Math.max(G.shake, 1);
  G.stumbleT = kind === 'shot' ? 0.5 : 0.8;
  player.play(kind === 'shot' ? 'Hit_Chest' : 'Hit_Knockback', { weight: 0.85 });
  if (G.health <= 0) die(why);
}
function collide(prevZ) {
  const x = pX(), z = G.pz, gy = W.height(x, z), feet = G.py - gy;
  const top = feet + (G.slideT > 0 ? SLIDE_H : STAND_H);
  for (const o of obstacles) {
    if (o.hit) continue;
    if (o.kind === 'boulder' || o.kind === 'rock' || o.kind === 'rolling') {
      const ox = o.kind === 'rolling' ? W.pathX(o.cz) + o.u : o.x;
      const d = Math.hypot(x - ox, z - o.cz);
      if (d < o.rad + BODY_R && feet < o.top - 0.04) {
        o.hit = true; G.obstaclesHit++;
        const why = o.kind === 'rolling' ? 'A rolling boulder crushed you.' : o.kind === 'boulder' ? 'You ran face-first into a boulder.' : 'You tripped over a rock.';
        SND.crash(); puff(new THREE.Vector3(x, G.py + 0.6, z), 40, new THREE.Color(0.95, 0.96, 1));
        if (o.kind === 'boulder' || o.kind === 'rolling') G.pz = Math.max(G.pz, o.cz + o.rad + BODY_R);   // you stop against it
        hurt(o.kind === 'rolling' ? 35 : 25, why);
      }
    } else {
      // distance from you to the obstacle's centre line, measured along the trail
      const n = Math.sin(o.yaw), c = Math.cos(o.yaw);
      const d = Math.abs((x - o.x) * n + (z - o.cz) * c);
      if (o.kind === 'log') {
        if (d < o.R + BODY_R && feet < o.y + o.R - 0.06) {
          o.hit = true; G.obstaclesHit++; SND.crash();
          puff(new THREE.Vector3(x, G.py + 0.3, z), 40, new THREE.Color(0.95, 0.96, 1));
          hurt(25, 'You tripped over a fallen tree.');
        }
      } else if (o.kind === 'branch') {
        if (d < o.R + BODY_R && top > o.y - o.R + 0.04 && feet < o.y + o.R) {
          o.hit = true; G.obstaclesHit++; SND.crash();
          hurt(25, 'A low tree trunk knocked you down.');
        }
      } else if (o.kind === 'crevasse') {
        if (d < o.half - BODY_R && feet < 0.06) {
          o.hit = true;
          G.why = 'You fell into a crevasse.';
          G.falling = true; G.fallT = 0; G.vy = -1; G.onGround = false; G.crevasse = o;
          SND.fall();
        }
      }
    }
  }
}

function updatePlayer(dt) {
  const I = G.input;
  if (AUTO) autopilot();
  if (G.falling) { updateFall(dt); return; }
  // speed
  let target = B;
  if (I.sprint && G.stamina > 0.02 && G.stumbleT <= 0) { target = SPRINT; G.stamina = Math.max(0, G.stamina - dt / 4.5); }
  else G.stamina = Math.min(1, G.stamina + dt / 8);
  if (G.slideT > 0) target = Math.max(target, B * 1.1);
  if (G.stumbleT > 0) { target = B * 0.3; G.stumbleT -= dt; }
  G.speed = damp(G.speed, target, G.stumbleT > 0 ? 8 : 2.5, dt);

  // jump / slide requests
  if (I.jump && G.onGround && G.slideT <= 0 && G.stumbleT <= 0) { G.vy = 5.4; G.onGround = false; G.airT = 0; SND.jump(); }
  I.jump = false;
  if (I.slide && G.onGround && G.slideT <= 0 && G.stumbleT <= 0) { G.slideT = 0.95; SND.slide(); }
  I.slide = false;
  if (G.slideT > 0) G.slideT -= dt;

  // move in small sub-steps so no hitbox is ever skipped
  const steer = (I.right ? 1 : 0) - (I.left ? 1 : 0);
  const dist = G.speed * dt, n = Math.max(1, Math.ceil(dist / 0.2));
  for (let i = 0; i < n; i++) {
    const h = dt / n, prevZ = G.pz;
    G.pu += steer * 6.0 * h;
    G.pu = Math.max(-W.PATH_HALF - 0.45, G.pu);           // the rock wall stops you on the left
    G.pz -= G.speed * h;
    G.dist += G.speed * h;
    const gy = W.height(pX(), G.pz);
    if (!G.onGround) {
      G.vy -= 14 * h; G.py += G.vy * h; G.airT += h;
      if (G.py <= gy && G.pu < W.EDGE) { G.py = gy; G.onGround = true; G.landT = 0; SND.land(Math.min(1.4, -G.vy / 5)); G.vy = 0; }
    } else G.py = gy;
    collide(prevZ);
    if (G.falling || G.state !== 'play') return;
    // nothing under you past the edge: you go over
    if (G.pu > W.EDGE && G.py - W.height(pX(), G.pz) < 0.5) {
      G.falling = true; G.fallT = 0; G.vy = 0.5; G.vx = 2.5 + G.speed * 0.15; G.onGround = false;
      G.why = 'You fell off the mountain.';
      SND.fall();
      return;
    }
  }
  G.landT += dt;
}

function updateFall(dt) {
  G.fallT += dt;
  if (G.crevasse) {
    // down into the dark crack
    G.vy -= 15 * dt; G.py += G.vy * dt;
    G.pz = damp(G.pz, G.crevasse.cz, 6, dt);
  } else {
    G.vy -= 15 * dt; G.py += G.vy * dt; G.pu += G.vx * dt; G.pz -= G.speed * 0.3 * dt;
    const gy = W.height(pX(), G.pz);
    if (G.py < gy) { G.py = gy; G.vy = Math.max(G.vy, -2); G.vx += 2 * dt; }   // tumbling down the cliff face
  }
  player.pivot.rotation.x = Math.min(1.4, G.fallT * 2.2) * (G.crevasse ? 0.5 : 1);
  if (G.fallT > 1.7) { G.health = 0; G.state = 'play'; die(G.why); }
}

function autopilot() {
  const I = G.input; I.left = I.right = false;
  I.sprint = G.stamina > 0.35 && G.sn.gap < 60;
  const x = pX();
  for (const o of obstacles) {
    if (o.hit || o.cz > G.pz || o.cz < G.pz - 11) continue;
    const d = G.pz - o.cz;
    if (o.kind === 'log' || o.kind === 'crevasse') { if (d < 1.6 + G.speed * 0.03) I.jump = true; }
    else if (o.kind === 'branch') { if (d < 1.6) I.slide = true; }
    else if (o.kind === 'boulder' || o.kind === 'rock') {
      const u = o.x - W.pathX(o.cz);
      if (Math.abs(G.pu - u) < o.rad + 0.9) { const goLeft = (G.pu < u && u - o.rad - 1 > -W.PATH_HALF) || u + o.rad + 1 > W.PATH_HALF - 0.5; (goLeft ? (I.left = true) : (I.right = true)); }
    } else if (o.kind === 'rolling' && o.started && d < 8 && Math.abs(o.u - G.pu) < 3) { if (o.u < G.pu) I.right = true; else I.left = true; }
  }
  const S = G.sn;
  if (S.mode === 'aim' && S.aimT > S.aimDur - 0.6 && !I.left && !I.right) {
    if (S.dotU <= G.pu) I.right = G.pu < W.PATH_HALF - 1.5, I.left = !I.right; else I.left = G.pu > -W.PATH_HALF + 1.5, I.right = !I.left;
  }
  if (G.pu > W.PATH_HALF - 0.8) { I.right = false; I.left = true; }
  void x;
}

// ---------------------------------------------------------------- the sniper
function updateSniper(dt) {
  const S = G.sn;
  S.u = damp(S.u, G.pu * 0.5, 0.8, dt);
  const chase = B * 1.45 + Math.min(B * 0.3, G.time * 0.012);
  let sSpeed = 0;
  laser.visible = dot.visible = false;
  if (S.mode === 'search') {
    // no bullets yet: he's rummaging through his kit, falling behind
    S.timer -= dt;
    if (S.timer <= 0) { S.mode = 'chase'; S.ammo = MAG; S.cool = 1.5; SND.reload(); SND.sting(); }
  } else if (S.mode === 'reload') {
    sSpeed = B * 0.95;      // jogs while reloading — you gain ground
    S.timer -= dt;
    if (S.timer <= 0) { S.mode = 'chase'; S.ammo = MAG; S.cool = 1.2; SND.reload(); }
  } else if (S.mode === 'chase') {
    sSpeed = chase;
    S.cool -= dt;
    if (S.ammo > 0 && S.cool <= 0 && S.gap < 70) {
      S.mode = 'aim'; S.aimT = 0; S.aimDur = Math.max(1.6, 2.4 - G.time * 0.004);
      S.dotU = clamp(G.pu + (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 2), -W.PATH_HALF, W.PATH_HALF); S.beepT = 0;
    }
  } else if (S.mode === 'aim') {
    S.aimT += dt;
    const k = S.aimT / S.aimDur, LOCK = 0.38;
    // the dot crawls towards you slower than you can side-step; in the last moment it locks
    if (S.aimT < S.aimDur - LOCK) { const track = Math.min(3.6, 2.4 + G.time * 0.005); S.dotU += clamp(G.pu - S.dotU, -track * dt, track * dt); }
    S.beepT -= dt;
    if (S.beepT <= 0) { S.beepT = S.aimT > S.aimDur - LOCK ? 0.06 : 0.42 * (1 - k) + 0.07; SND.beep(k); }
    const muzzle = rifle.userData.muzzle.getWorldPosition(new THREE.Vector3());
    const dz = G.pz - 0.3, dx = W.pathX(dz) + S.dotU;
    const dp = new THREE.Vector3(dx, W.height(dx, dz) + 0.05, dz);
    laser.position.copy(muzzle).add(dp).multiplyScalar(0.5);
    laser.scale.set(1, 1, muzzle.distanceTo(dp)); laser.lookAt(dp);
    laserMat.opacity = S.aimT > S.aimDur - LOCK ? 0.95 : 0.35 + 0.4 * k;
    dot.position.copy(dp); dotLight.intensity = 3 + 6 * k;
    laser.visible = dot.visible = true;
    if (S.aimT >= S.aimDur) fire(dp);
  }
  S.gap += (G.speed - sSpeed) * dt;
  S.gap = Math.min(S.gap, 120);
  if (S.gap < 5 && G.state === 'play') { SND.gunshot(5); hurt(999, 'The sniper caught up with you.', 'shot'); }

  // place him on the trail behind you
  const sz = G.pz + S.gap, sx = W.pathX(sz) + S.u;
  sniper.pivot.position.set(sx, W.height(sx, sz), sz);
  sniper.pivot.rotation.y = Math.atan2(pX() - sx, G.pz - sz);
  S.aim = damp(S.aim, S.mode === 'aim' ? 1 : 0, 8, dt);
  sniper.update(dt, S.mode === 'search' ? 0 : sSpeed * (1 - S.aim), { aim: S.aim });
  // rifle in his right hand: pointed at the dot when aiming, carried low otherwise
  const hand = sniper.B.RightHand.getWorldPosition(new THREE.Vector3());
  rifle.position.copy(hand);
  const fwd = new THREE.Vector3(Math.sin(sniper.pivot.rotation.y), 0, Math.cos(sniper.pivot.rotation.y));
  const carry = hand.clone().add(fwd.clone().multiplyScalar(1)).add(new THREE.Vector3(0, S.mode === 'search' ? -0.9 : -0.5, 0));
  rifle.lookAt(S.mode === 'aim' ? dot.position : carry);
}

function fire(dp) {
  const S = G.sn;
  S.shots++; S.ammo--;
  SND.gunshot(S.gap);
  G.shake = Math.max(G.shake, 0.5);
  flash.position.copy(rifle.userData.muzzle.getWorldPosition(new THREE.Vector3())); flash.intensity = 60;
  setTimeout(() => { flash.intensity = 0; }, 60);
  sniper.play('Pistol_Shoot', { weight: 0.5 });
  // hit if the locked dot is inside your body
  const x = pX(), hitD = Math.abs(x - dp.x);
  if (hitD < BODY_R + 0.12 && G.state === 'play' && !G.falling) {
    S.hits++;
    SND.bodyHit();
    puff(new THREE.Vector3(x, G.py + 1.2, G.pz), 30, new THREE.Color(0.5, 0.02, 0.02), 2, 1.2);
    hurt(34, 'The sniper shot you.', 'shot');
  } else {
    SND.whiz();
    puff(dp, 60, new THREE.Color(0.97, 0.98, 1), 3, 3);
  }
  laser.visible = dot.visible = false;
  if (S.ammo <= 0) { S.mode = 'reload'; S.timer = RELOAD_TIME; }
  else { S.mode = 'chase'; S.cool = (2.6 + Math.random() * 2.4) * Math.max(0.6, 1 - G.time * 0.003); }
}

// ---------------------------------------------------------------- rolling boulders
function updateRolling(dt) {
  for (const o of obstacles) {
    if (o.kind !== 'rolling') continue;
    if (!o.started && o.cz < G.pz && G.pz - o.cz < 30) o.started = true;
    if (!o.started) continue;
    o.u += 3.6 * dt;
    const x = W.pathX(o.cz) + o.u;
    o.node.position.set(x, W.height(x, o.cz) + 0.7, o.cz);
    o.node.rotation.z = -o.u * 1.25;
  }
}

// ---------------------------------------------------------------- camera
const camPos = new THREE.Vector3(0, 3, 6), camLook = new THREE.Vector3();
function updateCamera(dt) {
  const s = W.pathSlope(G.pz), dir = new THREE.Vector3(-s, 0, -1).normalize();
  const P = new THREE.Vector3(pX(), G.py, G.pz);
  if (G.state === 'title') {
    const a = G.t * 0.12;
    camera.position.set(P.x + Math.sin(a) * 4.2, P.y + 1.7, P.z + Math.cos(a) * 4.2 - 0.5);
    camera.lookAt(P.x, P.y + 1.2, P.z);
    return;
  }
  if (G.state === 'dead' || G.falling) {
    const edge = G.falling || G.why.includes('off the mountain') || G.why.includes('crevasse');
    const want = edge ? new THREE.Vector3(W.pathX(G.pz) + W.PATH_HALF - 1, W.height(W.pathX(G.pz), G.pz) + 3.5, G.pz + 4)
      : new THREE.Vector3(P.x + Math.sin(G.deadT * 0.25) * 5, P.y + 3 + G.deadT * 0.2, P.z + Math.cos(G.deadT * 0.25) * 5);
    camPos.lerp(want, 1 - Math.exp(-2 * dt));
    camera.position.copy(camPos); camera.lookAt(P.x, P.y + 0.5, P.z);
    return;
  }
  const want = P.clone().addScaledVector(dir, -5.4).add(new THREE.Vector3(0, 2.3, 0));
  want.y = Math.max(want.y, W.height(want.x, want.z) + 1.3);
  camPos.lerp(want, 1 - Math.exp(-6 * dt));
  camLook.lerp(P.clone().addScaledVector(dir, 6).add(new THREE.Vector3(0, 1.1, 0)), 1 - Math.exp(-7 * dt));
  G.shake = Math.max(0, G.shake - dt * 2);
  const sh = new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), 0).multiplyScalar(G.shake * 0.25);
  camera.position.copy(camPos).add(sh);
  camera.lookAt(camLook.clone().addScaledVector(sh, 0.5));
  camera.fov = 55 + clamp((G.speed - B) * 3, 0, 8); camera.updateProjectionMatrix();
  // rear view: just behind your head, looking back at him
  rearCam.position.copy(P).addScaledVector(dir, -1.0).add(new THREE.Vector3(0, 2.2, 0));
  rearCam.lookAt(sniper.pivot.position.clone().add(new THREE.Vector3(0, 1.2, 0)));
}

// ---------------------------------------------------------------- HUD
const fmt = n => `${Math.max(0, Math.round(n))}`;
let ammoShown = -1;
function hud(dt) {
  const S = G.sn, playing = G.state === 'play';
  $('dist').textContent = `${fmt(G.dist)} m`;
  $('best').textContent = `best ${fmt(Math.max(G.best, G.dist))} m`;
  $('hp').firstChild.style.width = `${clamp(G.health, 0, 100)}%`;
  $('st').firstChild.style.width = `${G.stamina * 100}%`;
  let line;
  if (S.mode === 'search') line = `sniper is searching for ammo — ${Math.ceil(S.timer)}s`;
  else if (S.mode === 'reload') line = `sniper reloading — ${Math.ceil(S.timer)}s · ${fmt(S.gap)} m behind`;
  else line = `sniper ${fmt(S.gap)} m behind`;
  $('snline').textContent = line;
  $('snmeter').firstChild.style.width = `${clamp(1 - (S.gap - 5) / 95, 0, 1) * 100}%`;
  if (ammoShown !== S.ammo + (S.mode === 'reload' ? 100 : 0)) {
    ammoShown = S.ammo + (S.mode === 'reload' ? 100 : 0);
    $('ammo').innerHTML = S.mode === 'search' ? 'NO AMMO' : Array.from({ length: MAG }, (_, i) => `<div class="bullet${i < S.ammo ? '' : ' spent'}"></div>`).join('');
  }
  let warn = '';
  if (playing && S.mode === 'aim') warn = S.aimT > S.aimDur - 0.38 ? 'LOCKED — HE’S FIRING!' : S.aimT > S.aimDur * 0.5 ? 'MOVE!  THE LASER IS ON YOU' : 'SNIPER IS AIMING';
  else if (playing && S.gap < 20) warn = 'HE’S RIGHT BEHIND YOU — SPRINT!';
  else if (playing && G.pu > W.PATH_HALF - 0.6) warn = 'CAREFUL — THE EDGE!';
  $('warn').textContent = warn;
  $('warn').style.opacity = warn ? 0.6 + 0.4 * Math.sin(G.t * 12) : 0;
  const danger = playing ? Math.max(S.mode === 'aim' ? 0.35 + 0.25 * Math.sin(G.t * 6) : 0, clamp((50 - G.health) / 50, 0, 1) * 0.8) : G.state === 'dead' ? 0.7 : 0;
  const v = $('vig'); v.style.opacity = +(v.style.opacity || 0) + (danger - (+(v.style.opacity || 0))) * 0.12;
  G.hitFlash = Math.max(0, G.hitFlash - dt * 1.6);
  $('flash').style.opacity = G.hitFlash * 0.5;
}

// ---------------------------------------------------------------- main loop
function step(dt) {
  G.t += dt;
  if (G.state === 'title') {
    player.pivot.position.set(pX(), G.py, G.pz);
    player.pivot.rotation.y = Math.PI + Math.atan(W.pathSlope(G.pz));
    player.update(dt, 0, {});
    sniper.pivot.visible = false;
  } else if (G.state === 'play') {
    G.time += dt;
    updatePlayer(dt);
    if (G.state === 'play') {
      sniper.pivot.visible = true;
      updateSniper(dt);
      updateRolling(dt);
      streamWorld(false);
      // heartbeat / music intensity
      const S = G.sn, danger = S.mode === 'aim' || G.health < 45 || S.gap < 25;
      G.heartT -= dt;
      if (danger && G.heartT <= 0) { G.heartT = G.health < 45 ? 0.55 : 0.75; SND.heartbeat(G.health < 45 ? 1 : 0.5); }
      SND.setIntensity(clamp(0.3 + (S.mode === 'aim' ? 0.45 : 0) + clamp((60 - S.gap) / 60, 0, 1) * 0.4 + (G.health < 45 ? 0.2 : 0) - (S.mode === 'search' ? 0.15 : 0), 0, 1));
    }
    // the body
    player.pivot.position.set(pX(), G.py, G.pz);
    const steer = (G.input.right ? 1 : 0) - (G.input.left ? 1 : 0);
    player.pivot.rotation.y = Math.PI + Math.atan(W.pathSlope(G.pz)) - steer * 0.28;
    const slideK = G.slideT > 0 ? Math.min(1, Math.min(G.slideT, 0.95 - G.slideT) * 8) : 0;
    const stepped = player.update(dt, G.falling ? 0 : G.speed, {
      air: !G.onGround && !G.falling, airT: G.airT, land: G.landT < 0.35 ? 0.55 * (1 - G.landT / 0.35) : 0, landT: G.landT,
      slide: slideK, slideT: 0.95 - G.slideT,
    });
    if (stepped) SND.step(G.speed / B);
    SND.body(dt, { run: 1, exertion: 1 - G.stamina * 0.7, phase: player.phase, alive: true });
  } else if (G.state === 'dead') {
    G.deadT += dt;
    if (G.falling && !G.crevasse) { G.vy -= 15 * dt; G.py += G.vy * dt; G.pu += G.vx * dt; const gy = W.height(pX(), G.pz); if (G.py < gy) G.py = gy; }
    player.pivot.position.set(pX(), G.py, G.pz);
    player.update(dt, 0, {});
    G.sn.gap = Math.max(7, G.sn.gap - dt * 2.5);
    const sz = G.pz + G.sn.gap, sx = W.pathX(sz) + G.sn.u;
    sniper.pivot.position.set(sx, W.height(sx, sz), sz);
    sniper.update(dt, G.sn.gap > 7.5 ? 1.6 : 0, {});
    const hand = sniper.B.RightHand.getWorldPosition(new THREE.Vector3()); rifle.position.copy(hand); rifle.lookAt(player.pivot.position);
    SND.setIntensity(0.1);
    SND.body(dt, { run: 0, alive: false });
  }
  updateCamera(dt);
  // lights / scenery follow
  const P = player.pivot.position;
  sun.position.copy(P).addScaledVector(sunDir, 80); sun.target.position.copy(P);
  far.position.set(P.x, W.baseY(G.pz), P.z);
  sky.position.copy(camera.position);
  // snow drifts down around the camera
  for (let i = 0; i < SNOW_N; i++) {
    let y = snowPos[i * 3 + 1] - dt * (1.2 + (i % 7) * 0.12);
    snowPos[i * 3] += dt * (0.8 + Math.sin(G.t + i) * 0.3);
    if (y < 0) { y += 30; snowPos[i * 3] = (Math.random() - 0.5) * 70; snowPos[i * 3 + 2] = (Math.random() - 0.5) * 70; }
    if (snowPos[i * 3] > 35) snowPos[i * 3] -= 70;
    snowPos[i * 3 + 1] = y;
  }
  snowGeo.attributes.position.needsUpdate = true;
  snow.position.set(camera.position.x, camera.position.y - 12, camera.position.z - 10);
  updatePuffs(dt);
  hud(dt);
}

function render() {
  film.uniforms.time.value = G.t;
  composer.render();
  if (G.state === 'play' && !G.falling) {
    // rear-view mirror in the top-right corner
    const w = innerWidth, h = innerHeight, rw = 300, rh = 170, x = w - rw - 22, y = h - rh - 22;
    renderer.setScissorTest(true);
    renderer.setViewport(x, y, rw, rh); renderer.setScissor(x, y, rw, rh);
    renderer.render(scene, rearCam);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
  }
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (G.state !== 'loading' && !MANUAL) { step(dt); render(); }
}

// ---------------------------------------------------------------- load HUMAN's man
const loader = new GLTFLoader();
const loadGLB = url => new Promise((res, rej) => loader.load(url, res, e => { if (e.total) $('loadbar').style.width = (e.loaded / e.total * 100) + '%'; }, rej));
async function load() {
  const [body, motion, moves] = await Promise.all([loadGLB('models/human.glb'), loadGLB('models/motion.glb'), loadGLB('models/human-base-animations.glb')]);
  const kind = prepare(body, motion, moves);
  const sk = cloneKind(kind);
  player = new Body(kind, kind.root);
  sniper = new Body(sk, sk.root);
  rifle = dressSniper(sk.root);
  scene.add(player.pivot, sniper.pivot, rifle);
  // game speeds come from the real capture, so the feet never slide
  B = clamp(player.vr * 1.12, 4.2, 6.5);
  SPRINT = clamp(player.vs, B * 1.25, B * 1.6);
  console.log('speeds', JSON.stringify({ run: player.vr.toFixed(2), sprint: player.vs.toFixed(2), B: B.toFixed(2), SPRINT: SPRINT.toFixed(2) }));
  buildComposer();
  resetRun();
  G.state = 'title';
  document.body.classList.add('ready');
  $('title').classList.remove('hide');
  if (AUTO) begin();
}
load().catch(e => { $('loadtext').textContent = 'failed to load: ' + e.message; console.log('LOAD ERROR', e.stack); });
requestAnimationFrame(frame);

window.MOD = { G, step, render, begin, scene, camera, get player() { return player; }, get sniper() { return sniper; }, get obstacles() { return obstacles; }, W };
