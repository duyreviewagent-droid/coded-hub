// MAKE LOW FPS — you are a person in first person in your bedroom. Your PC runs too smooth: lower the FPS.
// Every lag source here is REAL work for the computer (more pixels, more shadow maps, more lights, more
// mirrors, more physics, CPU busy-work, a GPU "miner" shader), so the FPS counter is the real frame rate.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { retarget, analyse, boneMap } from './rig.js';
import { buildRoom, makeMirror, standingMirror, floorLamp, candle, ROOM, WIN } from './world.js';
import * as SND from './audio.js';

const QS = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const STORE = 'makelowfps.v1';
const save = (() => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (e) { return {}; } })();
const persist = () => { if (!QS.has('nosave')) try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { } };

// ---------- renderer ----------
const canvasEl = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const MAX_TEX = renderer.capabilities.maxTextureSize, MAX_SAMPLES = renderer.capabilities.maxSamples || 4;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05060a);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.16;
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.03, 120);
camera.layers.set(0);   // layer 1 = your own head (mirrors see it, you don't)

const W = buildRoom(scene);
for (const L of [W.lights.ceil, W.lights.moon]) L.shadow.camera.layers.enable(1);

// ---------- post processing (the graphics settings drive these) ----------
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 0 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
gtao.enabled = false; gtao.blendIntensity = 0.9;
composer.addPass(gtao);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.28, 0.45, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- graphics settings (all real) ----------
const SETTINGS = [
  { k: 'scale', name: 'Render resolution', sub: 'how many pixels get drawn', opts: ['50%', '75%', '100%', '150%', '200%', '300%', '400%'], vals: [0.5, 0.75, 1, 1.5, 2, 3, 4], def: 1 },
  { k: 'shadow', name: 'Shadow quality', sub: 'size of every shadow map', opts: ['Off', 'Low', 'Medium', 'High', 'Ultra', 'Insane'], vals: [0, 512, 1024, 2048, 4096, 8192], def: 1 },
  { k: 'ao', name: 'Ambient occlusion', sub: 'soft contact shadows (GTAO)', opts: ['Off', 'On', 'Ultra'], vals: [0, 1, 2], def: 0 },
  { k: 'aa', name: 'Anti-aliasing', sub: 'multi-sample AA', opts: ['Off', '2x', '4x', '8x'], vals: [0, 2, 4, 8], def: 0 },
  { k: 'bloom', name: 'Bloom', sub: 'glow around bright lights', opts: ['Off', 'On'], vals: [0, 1], def: 1 },
  { k: 'refl', name: 'Reflections', sub: 'mirror resolution', opts: ['Low', 'Medium', 'High', 'Ultra'], vals: [0.25, 0.5, 1, 2], def: 0 },
];
const gfx = {}; for (const s of SETTINGS) gfx[s.k] = s.def;
const gv = k => SETTINGS.find(s => s.k === k).vals[gfx[k]];

function pixelRatio() {
  const w = innerWidth, h = innerHeight;
  let pr = gv('scale');
  const maxPix = matchMedia('(pointer: coarse)').matches ? 14e6 : 36e6;                                    // a safety cap so the GPU never runs out of memory
  if (w * h * pr * pr > maxPix) pr = Math.sqrt(maxPix / (w * h));
  return Math.min(pr, MAX_TEX / Math.max(w, h));
}
function resize() {
  const w = innerWidth, h = innerHeight, pr = pixelRatio();
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  composer.setPixelRatio(pr); composer.setSize(w, h);
  for (const m of allMirrors()) sizeMirror(m);
}
function sizeMirror(m) { const s = gv('refl') * Math.min(devicePixelRatio, 2); m.getRenderTarget().setSize(Math.max(64, innerWidth * s) | 0, Math.max(64, innerHeight * s) | 0); }
// GPUs only give a shader 16 texture slots: past ~8 shadow maps every lit material fails to compile and vanishes.
// So the first 6 lamps cast shadows; the rest still light the room (and still cost frames).
const SHADOW_LAMPS = 6;
function shadowLights() { const L = [W.lights.ceil, W.lights.moon]; lag.lamps.forEach((l, i) => { if (i < SHADOW_LAMPS) L.push(l.userData.light); else l.userData.light.castShadow = false; }); return L; }
function applyShadows() {
  const size = Math.min(gv('shadow'), MAX_TEX);
  const was = renderer.shadowMap.enabled, wasType = renderer.shadowMap.type;
  renderer.shadowMap.enabled = size > 0;
  renderer.shadowMap.type = gfx.shadow >= 4 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  for (const L of shadowLights()) {
    L.castShadow = size > 0;
    const s = L.isDirectionalLight ? size : Math.max(256, size / 2);   // point lights render 6 faces of this
    if (L.shadow.mapSize.x !== s) { L.shadow.mapSize.set(s, s); if (L.shadow.map) { L.shadow.map.dispose(); L.shadow.map = null; } }
  }
  if (was !== renderer.shadowMap.enabled || wasType !== renderer.shadowMap.type) scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
}
function applyGfx() {
  resize();
  applyShadows();
  gtao.enabled = gfx.ao > 0;
  if (gfx.ao > 0) { gtao.updateGtaoMaterial({ samples: gfx.ao === 2 ? 32 : 12, radius: gfx.ao === 2 ? 0.5 : 0.3 }); gtao.updatePdMaterial({ samples: gfx.ao === 2 ? 32 : 12, rings: 4, radius: 8 }); }
  bloom.enabled = gfx.bloom > 0;
  const smp = Math.min(gv('aa'), MAX_SAMPLES);
  for (const t of [composer.renderTarget1, composer.renderTarget2]) if (t.samples !== smp) { t.samples = smp; t.dispose(); }
  drawSettings();
}

// ---------- you: a real human body (first person) ----------
const loader = new GLTFLoader();
const bar = $('bar').firstElementChild;
const prog = {};
const showProg = (extra = 0) => { let a = 0, t = 0; for (const k in prog) { a += prog[k][0]; t += prog[k][1] || 3e6; } bar.style.width = clamp((t ? a / t : 0) * 85 + extra * 15, 4, 100) + '%'; };
const loadGLB = f => loader.loadAsync(f, e => { prog[f] = [e.loaded, e.total || 0]; showProg(); });
let human, mixer, A = {}, info = {}, HEAD = [];
const P = { pos: new THREE.Vector3(-0.3, 0, 0.9), yaw: 0.05, pitch: -0.08, vel: new THREE.Vector3(), speed: 0, stepT: 0, bob: 0 };

async function loadHuman() {
  const [g, motion] = await Promise.all(['models/coach.glb', 'models/motion.glb'].map(loadGLB));
  const body = g.scene;
  body.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    const n = (o.material && o.material.name) || '';
    if (/Eye|Teeth|Beard|Headwear|Hair/.test(n) || /Head|Eye|Teeth|Beard|Hair/.test(o.name)) { o.layers.set(1); HEAD.push(o); }
    if (o.material) { o.material.envMapIntensity = 0.6; }
  });
  human = new THREE.Group(); human.add(body); scene.add(human); human.visible = false;
  body.updateMatrixWorld(true);
  const B = boneMap(body);
  const restFootY = B.LeftFoot.getWorldPosition(new THREE.Vector3()).y;
  const clips = retarget(motion.scene, motion.animations.filter(a => ['idle', 'walk', 'run'].includes(a.name)), body);
  const posTrack = c => c.tracks.find(t => t.name.endsWith('.position')).values;
  for (const n of ['idle', 'walk', 'run']) {
    info[n] = analyse(body, clips[n], restFootY);
    const v = posTrack(clips[n]), x0 = v[0], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 1] -= info[n].floorErr; v[i + 2] = z0; }
  }
  mixer = new THREE.AnimationMixer(body);
  for (const n of ['idle', 'walk', 'run']) { A[n] = mixer.clipAction(clips[n]); A[n].play(); A[n].setEffectiveWeight(n === 'idle' ? 1 : 0); }
  P.headBone = B.Head;
}

// ---------- lag state ----------
const lag = { balls: [], lamps: [], mirrors: [], candles: [], storm: 0, tv: 0, miner: 0, tabs: 0, lightOn: true };
const LIM = { balls: 3000, lamps: 10, mirrors: 6, candles: 48, storm: 3, tv: 3, miner: 40, tabs: 400 };
let wallMirror;
function allMirrors() { const a = lag.mirrors.map(g => g.userData.mirror); if (wallMirror) a.push(wallMirror); return a; }
{
  const s = W.wallMirrorSpot;
  wallMirror = makeMirror(s.w, s.h, 0.25); wallMirror.position.set(s.x, s.y, s.z); wallMirror.rotation.y = s.ry; scene.add(wallMirror);
}

// --- bouncy balls (each its own mesh = its own draw call, its own shadows, real physics) ---
const ballGeo = new THREE.SphereGeometry(0.035, 20, 14);
const ballMats = [0xff3b3b, 0x2f9bff, 0xffd400, 0x22d36b, 0xff7a1a, 0xc04cff, 0xffffff].map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1 }));
const BR = 0.035;
function addBalls(n) {
  const src = new THREE.Vector3(-2.75, 0.5, 2.25);
  for (let i = 0; i < n && lag.balls.length < LIM.balls; i++) {
    const m = new THREE.Mesh(ballGeo, ballMats[(Math.random() * ballMats.length) | 0]);
    m.castShadow = true; m.receiveShadow = true; m.userData.ball = true;
    const b = { m, p: src.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, Math.random() * 0.2, (Math.random() - 0.5) * 0.3)), v: new THREE.Vector3((Math.random() - 0.3) * 3.2, 2.5 + Math.random() * 3.2, -(Math.random() - 0.1) * 3.2), sleep: 0 };
    m.position.copy(b.p); scene.add(m); lag.balls.push(b);
  }
}
let bounceBudget = 0;
const hashMap = new Map();
function physics(dt) {
  if (!lag.balls.length) return;
  const steps = Math.min(4, Math.ceil(dt / 0.012)), h = Math.min(dt, 0.06) / steps;
  const cols = W.colliders;
  for (let s = 0; s < steps; s++) {
    hashMap.clear();
    const cell = BR * 2.2, key = (x, y, z) => ((Math.floor(x / cell) * 73856093) ^ (Math.floor(y / cell) * 19349663) ^ (Math.floor(z / cell) * 83492791));
    for (const b of lag.balls) { const k = key(b.p.x, b.p.y, b.p.z); let a = hashMap.get(k); if (!a) hashMap.set(k, a = []); a.push(b); }
    for (const b of lag.balls) {
      if (b.sleep > 1) continue;
      b.v.y -= 9.81 * h;
      b.p.addScaledVector(b.v, h);
      // floor
      if (b.p.y < BR) { const imp = -b.v.y; b.p.y = BR; if (imp > 0) { b.v.y = imp * 0.78; b.v.x *= 0.985; b.v.z *= 0.985; hitSound(b, imp); } }
      if (b.p.y <= BR + 0.001) { b.v.x *= 1 - 0.6 * h; b.v.z *= 1 - 0.6 * h; }
      if (b.p.y > ROOM.h - BR) { b.p.y = ROOM.h - BR; b.v.y = -Math.abs(b.v.y) * 0.7; }
      // furniture + walls
      for (const c of cols) {
        if (b.p.y - BR > c.y1 || b.p.y + BR < (c.y0 || 0)) continue;
        const cx = clamp(b.p.x, c.x0, c.x1), cy = clamp(b.p.y, c.y0 || 0, c.y1), cz = clamp(b.p.z, c.z0, c.z1);
        let dx = b.p.x - cx, dy = b.p.y - cy, dz = b.p.z - cz, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= BR * BR) continue;
        let d = Math.sqrt(d2);
        if (d < 1e-6) { // centre inside the box: push out through the nearest face (top first)
          const opts = [[c.y1 - b.p.y, 0, 1, 0], [b.p.x - c.x0, -1, 0, 0], [c.x1 - b.p.x, 1, 0, 0], [b.p.z - c.z0, 0, 0, -1], [c.z1 - b.p.z, 0, 0, 1]].sort((a, b2) => a[0] - b2[0])[0];
          dx = opts[1]; dy = opts[2]; dz = opts[3]; d = 0; b.p.x += dx * (opts[0] + BR); b.p.y += dy * (opts[0] + BR); b.p.z += dz * (opts[0] + BR);
        } else { dx /= d; dy /= d; dz /= d; const push = BR - d; b.p.x += dx * push; b.p.y += dy * push; b.p.z += dz * push; }
        const vn = b.v.x * dx + b.v.y * dy + b.v.z * dz;
        if (vn < 0) { b.v.x -= 1.75 * vn * dx; b.v.y -= 1.75 * vn * dy; b.v.z -= 1.75 * vn * dz; hitSound(b, -vn); }
      }
      // other balls
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (let oz = -1; oz <= 1; oz++) {
        const a = hashMap.get(key(b.p.x + ox * cell, b.p.y + oy * cell, b.p.z + oz * cell)); if (!a) continue;
        for (const o of a) {
          if (o === b) continue;
          const dx = o.p.x - b.p.x, dy = o.p.y - b.p.y, dz = o.p.z - b.p.z, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= 4 * BR * BR || d2 < 1e-9) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, pen = (2 * BR - d) / 2;
          b.p.x -= nx * pen; b.p.y -= ny * pen; b.p.z -= nz * pen; o.p.x += nx * pen; o.p.y += ny * pen; o.p.z += nz * pen;
          const rv = (o.v.x - b.v.x) * nx + (o.v.y - b.v.y) * ny + (o.v.z - b.v.z) * nz;
          if (rv < 0) { const j = -rv * 0.9; b.v.x -= nx * j; b.v.y -= ny * j; b.v.z -= nz * j; o.v.x += nx * j; o.v.y += ny * j; o.v.z += nz * j; o.sleep = 0; }
        }
      }
      // your feet kick them around
      const fx = b.p.x - P.pos.x, fz = b.p.z - P.pos.z, fd = Math.hypot(fx, fz);
      if (fd < 0.28 && b.p.y < 0.35) { const k = (0.28 - fd) / 0.28; b.v.x += fx / (fd + 1e-4) * (1.5 + P.speed * 1.2) * k; b.v.z += fz / (fd + 1e-4) * (1.5 + P.speed * 1.2) * k; b.v.y += 0.6 * k * P.speed; b.sleep = 0; }
      if (b.p.y <= BR + 0.002 && b.v.lengthSq() < 0.0025) b.sleep += h; else b.sleep = 0;
    }
  }
  for (const b of lag.balls) b.m.position.copy(b.p);
}
const tmpV = new THREE.Vector3();
function hitSound(b, imp) {
  if (imp < 1.1 || bounceBudget <= 0) return;
  if (b.p.distanceToSquared(P.pos) > 30) return;
  bounceBudget--;
  SND.play('mp_bounce', { pos: b.p, vol: clamp(imp / 6, 0.05, 0.5), rate: 2.3 + Math.random() * 0.5 });
}

// --- floor lamps: every one renders a full 6-sided shadow map ---
const LAMP_SPOTS = [[-1.35, -2.7], [1.62, -2.75], [3.2, -0.5], [-3.2, -1.05], [-3.2, 1.05], [-2.6, -0.1], [-3.25, 2.78], [1.3, 0.9], [-2.0, -0.6], [3.25, 1.62]];
function addLamp() {
  if (lag.lamps.length >= LIM.lamps) return false;
  const [x, z] = LAMP_SPOTS[lag.lamps.length], l = floorLamp();
  l.userData.light.shadow.camera.layers.enable(1);
  l.position.set(x, 0, z); scene.add(l); lag.lamps.push(l);
  W.colliders.push({ x0: x - 0.17, x1: x + 0.17, z0: z - 0.17, z1: z + 0.17, y0: 0, y1: 1.7, lamp: true });
  applyShadows();
  return true;
}
// --- standing mirrors: every one renders the whole room again ---
const MIRROR_SPOTS = [[-3.0, -1.6], [-3.0, 1.5], [1.2, 2.05], [2.9, 0.1], [1.55, -1.1], [-1.9, -1.5]];
function addMirror() {
  if (lag.mirrors.length >= LIM.mirrors) return false;
  const [x, z] = MIRROR_SPOTS[lag.mirrors.length], g = standingMirror(gv('refl'));
  g.position.set(x, 0, z); g.rotation.y = Math.atan2(-0.2 - x, 0.4 - z); scene.add(g); lag.mirrors.push(g); sizeMirror(g.userData.mirror);
  W.colliders.push({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3, y0: 0, y1: 1.8, mirror: true });
  return true;
}
// --- candles: every one is a real light, so every pixel in the room gets more expensive ---
const CANDLE_SPOTS = (() => {
  const s = [];
  for (let i = 0; i < 8; i++) s.push([-1.35 + (i % 4) * 0.13 + (i > 3 ? 0.06 : 0), 0.44, i > 3 ? 1.08 : 0.7]);
  for (let i = 0; i < 8; i++) s.push([ROOM.x0 + 0.1, WIN.y0 - 0.057, WIN.z0 + 0.1 + i * 0.2]);
  for (let i = 0; i < 8; i++) s.push([-0.2 + i * 0.13, 0.5, 2.62]);
  for (let i = 0; i < 6; i++) s.push([-2.1 + i * 0.13, 1.8, 2.78]);
  for (let i = 0; i < 6; i++) s.push([-0.45 + (i % 3) * 0.08 + (i > 2 ? 0.9 : 0), 0.75, -2.32 - (i % 2) * 0.06]);
  for (let i = 0; i < 6; i++) s.push([2.08 + i * 0.27, 1.0, -2.95]);          // on top of the headboard
  for (let i = 0; i < 6; i++) s.push([-2.47 + (i % 3) * 0.2, 0.46, -2.68 + (i > 2 ? 0.16 : 0)]);   // on the lamp crate
  return s;
})();
function addCandles(n) {
  let added = 0;
  for (let i = 0; i < n && lag.candles.length < LIM.candles; i++) {
    const [x, y, z] = CANDLE_SPOTS[lag.candles.length], c = candle();
    c.position.set(x, y, z); scene.add(c); lag.candles.push(c); added++;
  }
  return added;
}
// --- storm: hundreds of thousands of raindrops moved on the CPU every frame + lightning ---
const RAIN_N = [0, 20000, 80000, 240000];
let rain = null, rainPos = null, rainSpd = null, lightningT = 6, flash = 0;
function setStorm(level) {
  lag.storm = level;
  if (rain) { scene.remove(rain); rain.geometry.dispose(); rain = null; }
  const n = RAIN_N[level]; if (!n) return;
  rainPos = new Float32Array(n * 6); rainSpd = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = ROOM.x0 - 0.4 - Math.random() * 14, y = -4 + Math.random() * 12, z = (Math.random() - 0.5) * 16;
    rainPos.set([x, y, z, x + 0.01, y + 0.22, z], i * 6); rainSpd[i] = 8 + Math.random() * 4;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage));
  rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9fb0c8, transparent: true, opacity: 0.28 + level * 0.05, depthWrite: false }));
  rain.frustumCulled = false; scene.add(rain);
}
function updateRain(dt) {
  if (!rain) return;
  const n = rainSpd.length, wind = lag.storm * 0.6;
  for (let i = 0; i < n; i++) {
    const o = i * 6, d = rainSpd[i] * dt;
    let y = rainPos[o + 1] - d;
    if (y < -4) y += 12;
    rainPos[o + 1] = y; rainPos[o + 4] = y + 0.22; rainPos[o + 3] = rainPos[o] + wind * 0.04;
  }
  rain.geometry.attributes.position.needsUpdate = true;
  lightningT -= dt;
  if (lightningT <= 0) { lightningT = (14 - lag.storm * 3) * (0.5 + Math.random()); flash = 1; SND.thunder(Math.random()); }
}
// --- TV static: a full random picture painted by the CPU every frame ---
const TV_SIZES = [[640, 360], [640, 360], [1280, 720], [2560, 1440]];
let tvImg = null, tvBuf = null;
function setTV(level) {
  lag.tv = level;
  const [w, h] = TV_SIZES[level], c = W.screens.tv.c;
  c.width = w; c.height = h; tvImg = null;
  W.screens.tv.t.dispose(); W.screens.tv.t.needsUpdate = true;
  if (!level) drawTVIdle(0);
}
function drawTVStatic() {
  const c = W.screens.tv.c, x = c.getContext('2d');
  if (!tvImg) { tvImg = x.createImageData(c.width, c.height); tvBuf = new Uint32Array(tvImg.data.buffer); }
  const n = tvBuf.length;
  let s = (Math.random() * 4294967295) >>> 0;
  for (let i = 0; i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; const v = (s >>> 24) & 255; tvBuf[i] = 0xff000000 | (v << 16) | (v << 8) | v; }
  x.putImageData(tvImg, 0, 0);
  W.screens.tv.t.needsUpdate = true;
}
function drawTVIdle(t) {
  const c = W.screens.tv.c, x = c.getContext('2d'), w = c.width, h = c.height;
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#0b1d3a'); g.addColorStop(1, '#06101e'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  const bx = (Math.sin(t * 0.3) * 0.5 + 0.5) * (w - 180) + 10, by = (Math.cos(t * 0.23) * 0.5 + 0.5) * (h - 70) + 10;
  x.fillStyle = '#5df2ff'; x.font = 'bold 34px Oswald, sans-serif'; x.fillText('NO SIGNAL', bx, by + 40);
  W.screens.tv.t.needsUpdate = true;
}
// --- the crypto miner: a real heavy GPU shader (hash loops) on a 1024² target, once per level ---
const minerRT = new THREE.WebGLRenderTarget(1024, 1024);
const minerMat = new THREE.ShaderMaterial({
  uniforms: { uT: { value: 0 }, uIt: { value: 1200 } },
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `precision highp float; varying vec2 v; uniform float uT; uniform int uIt;
    void main(){ vec2 p = v * 4. + uT; float a = 0.;
      for (int i = 0; i < 4000; i++){ if (i >= uIt) break; p = fract(p * 1.6180339 + vec2(0.2137, 0.7541)) + sin(p.yx * 12.9898 + a); a += dot(p, p) * 0.0001; }
      gl_FragColor = vec4(0.1 + fract(a) * 0.3, 0.6 + fract(a * 3.7) * 0.4, 0.3, 1.); }`,
});
const minerScene = new THREE.Scene(); const minerQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), minerMat); minerQuad.frustumCulled = false; minerScene.add(minerQuad);
const minerCam = new THREE.Camera();
function runMiner(t) {
  if (!lag.miner) return;
  minerMat.uniforms.uT.value = t;
  renderer.setRenderTarget(minerRT);
  for (let i = 0; i < lag.miner; i++) renderer.render(minerScene, minerCam);
  renderer.setRenderTarget(null);
}
// --- browser tabs: CPU busy-work every frame ---
let sink = 0;
function burnCPU() { if (!lag.tabs) return; const end = performance.now() + lag.tabs * 0.6; let x = 1.0001; while (performance.now() < end) { for (let i = 0; i < 2000; i++) x = Math.sqrt(x * 1.0001 + i); } sink += x; }

function lagScore() {
  return Math.round(lag.balls.length * 0.05 + lag.lamps.length * 12 + lag.mirrors.length * 15 + lag.candles.length * 2 + lag.storm * 15 + lag.tv * 12 + lag.miner * 6 + lag.tabs * 0.3
    + gfx.scale * 8 + gfx.shadow * 5 + gfx.ao * 12 + gfx.aa * 6 + gfx.refl * 6);
}

// ---------- using things ----------
let chairSpin = 0;
const keyWords = ['lag', 'LAG', 'lower', 'fps', 'pls', 'lag', 'more', 'LAG'];
let typed = 'C:\\> ';
function use(s) {
  if (!s || ended) return;
  const at = s.root.getWorldPosition(new THREE.Vector3());
  switch (s.id) {
    case 'pc': openGfx(); break;
    case 'miner':
      if (lag.miner >= LIM.miner) return maxed('The miner is already maxed out');
      lag.miner = Math.min(LIM.miner, lag.miner + 2); SND.play('ui_toggle', { pos: at, vol: 0.6 }); SND.play('keys', { pos: at, vol: 0.25 });
      pop(`Crypto miner level ${lag.miner} — GPU working harder`); break;
    case 'laptop':
      if (lag.tabs >= LIM.tabs) return maxed('Too many tabs. Even for you.');
      lag.tabs += 10; SND.play('keys', { pos: at, vol: 0.5 }); pop(`${lag.tabs} browser tabs open`); break;
    case 'balls':
      if (lag.balls.length >= LIM.balls) return maxed('The box is empty — 3000 balls is plenty');
      addBalls(150); SND.play('rummage', { pos: at, vol: 0.8 }); for (let i = 0; i < 4; i++) SND.play('mp_bounce', { pos: at, vol: 0.4, rate: 2.4, delay: 0.25 + i * 0.09 });
      pop(`${lag.balls.length} bouncy balls`); break;
    case 'lamps':
      if (!addLamp()) return maxed('All 10 lamps are set up');
      SND.play('metal_fall', { pos: at, vol: 0.45 }); SND.play('ui_click', { pos: at, vol: 0.5, delay: 0.35 });
      pop(`Lamp ${lag.lamps.length}/10 — another 6-sided shadow map`); break;
    case 'mirrors':
      if (!addMirror()) return maxed('No more mirrors in the box');
      SND.play('glass', { pos: at, vol: 0.35 }); SND.play('hit_heavy', { pos: at, vol: 0.3 });
      pop(`Mirror ${lag.mirrors.length}/6 — the room gets drawn again`); break;
    case 'candles': {
      if (!addCandles(8)) return maxed('Every candle is lit');
      SND.play('j_match_0', { pos: at, vol: 0.8 }); pop(`${lag.candles.length} candles — ${lag.candles.length} more lights`); break;
    }
    case 'window':
      setStorm((lag.storm + 1) % 4); SND.play('ui_toggle', { vol: 0.4 });
      if (lag.storm) { lightningT = 0.6; pop(['', 'It starts to rain', 'Heavy storm', 'HURRICANE — 240,000 raindrops'][lag.storm]); } else pop('The storm stops');
      break;
    case 'tv':
      setTV((lag.tv + 1) % 4); SND.play('ui_click', { pos: at, vol: 0.6 });
      pop(['TV off (no signal)', 'TV static 360p', 'TV static 720p', 'TV static 1440p — painted by the CPU every frame'][lag.tv]); break;
    case 'switch':
      lag.lightOn = !lag.lightOn; W.lights.ceil.visible = lag.lightOn; W.lights.ceilDome.material.emissiveIntensity = lag.lightOn ? 2.2 : 0;
      W.toggle.rotation.x = lag.lightOn ? 0 : 0.5; SND.play('ui_click', { pos: at, vol: 0.9, rate: 0.7 }); break;
    case 'chair': chairSpin = 9; SND.play('creak_0', { pos: at, vol: 0.7 }); break;
    case 'keys': SND.play('keys', { pos: at, vol: 0.6 }); typed += keyWords[(Math.random() * keyWords.length) | 0] + ' '; if (typed.length > 60) typed = 'C:\\> '; break;
  }
  markWays();
}
function maxed(msg) { SND.ui('no'); pop(msg); }

// ---------- HUD ----------
const GOALS = [
  { fps: 144, name: 'Under 144 FPS', tag: 'no longer a pro gamer' },
  { fps: 60, name: 'Under 60 FPS', tag: '"it\'s fine"' },
  { fps: 30, name: 'Under 30 FPS', tag: 'cinematic experience' },
  { fps: 15, name: 'Under 15 FPS', tag: 'potato mode' },
  { fps: 5, name: 'Under 5 FPS', tag: 'SLIDESHOW', hold: 3 },
];
let goalIdx = 0, goalHold = 0, startTime = 0, playTime = 0, lowest = 999, ended = false, playing = false;
function drawGoals() {
  $('goalList').innerHTML = GOALS.map((g, i) => `<div class="goal ${i < goalIdx ? 'done' : i === goalIdx ? 'now' : ''}"><div class="ck">${i < goalIdx ? '✓' : ''}</div><div>${g.name}<br><small style="opacity:.6">${g.tag}</small></div>${i === goalIdx && goalHold > 0 ? `<div class="hold">hold ${Math.max(0, (g.hold || 2) - goalHold).toFixed(1)}s</div>` : ''}</div>`).join('');
}
const WAYS = [
  ['pc', 'PC → graphics settings'], ['miner', 'PC tower → crypto miner'], ['balls', 'Box of bouncy balls'], ['lamps', 'Crate of lamps'],
  ['mirrors', 'Mirror delivery'], ['candles', 'Candles on the table'], ['window', 'Window → storm'], ['tv', 'TV → static'], ['laptop', 'Laptop → browser tabs'],
];
function markWays() {
  const st = { pc: `${SETTINGS[0].opts[gfx.scale]}`, miner: lag.miner ? `lvl ${lag.miner}` : '', balls: lag.balls.length || '', lamps: lag.lamps.length ? `${lag.lamps.length}/10` : '', mirrors: lag.mirrors.length ? `${lag.mirrors.length}/6` : '', candles: lag.candles.length || '', window: lag.storm ? `lvl ${lag.storm}` : '', tv: lag.tv ? `lvl ${lag.tv}` : '', laptop: lag.tabs ? `${lag.tabs} tabs` : '' };
  $('wayList').innerHTML = WAYS.map(([id, n]) => `<div>${n} <b style="color:#ffd36b;float:right">${st[id]}</b></div>`).join('');
}
let toastT = 0, popT = 0;
function toast(big, small) { const t = $('toast'); t.innerHTML = big + (small ? `<small>${small}</small>` : ''); t.style.opacity = 1; toastT = 3.2; }
function pop(msg) { const p = $('pop'); p.textContent = msg; p.style.opacity = 1; p.style.top = '60%'; popT = 2.2; }

// fps measurement: real frames, real time
const frameTimes = [];
let fpsShown = 60, fpsAvg = 60, msAvg = 16.7, jsMs = 0;
function measure(now, dtMs) {
  frameTimes.push([now, dtMs]);
  while (frameTimes.length > 2 && now - frameTimes[0][0] > 1000) frameTimes.shift();
  const span = now - frameTimes[0][0];
  fpsAvg = span > 0 ? (frameTimes.length - 1) * 1000 / span : 60;
  if (frameTimes.length < 3) fpsAvg = 1000 / Math.max(1, dtMs);
  msAvg = 1000 / Math.max(0.1, fpsAvg);
}
const graph = $('graph'), gctx = graph.getContext('2d'), hist = [];
let hudT = 0;
function drawHUD(dt) {
  hist.push(Math.min(250, frameTimes.length ? frameTimes[frameTimes.length - 1][1] : 16)); if (hist.length > 100) hist.shift();
  hudT -= dt; if (hudT > 0) return; hudT = 0.2;
  fpsShown = fpsAvg;
  const f = $('fpsNum');
  f.innerHTML = (fpsShown < 10 ? fpsShown.toFixed(1) : Math.round(fpsShown)) + '<small>FPS</small>';
  f.style.color = fpsShown >= 120 ? '#5dff8a' : fpsShown >= 50 ? '#d8ff5d' : fpsShown >= 20 ? '#ffb35d' : '#ff4d4d';
  $('ms').textContent = `${msAvg.toFixed(1)} ms / frame`;
  const cpu = clamp(jsMs / msAvg, 0.02, 1), gpu = clamp(1 - 16.7 / msAvg + 0.08 + lag.miner * 0.02, 0.05, 0.99);
  $('cpuL').textContent = Math.round(cpu * 100) + '%'; $('gpuL').textContent = Math.round(gpu * 100) + '%'; $('lagL').textContent = lagScore();
  gctx.clearRect(0, 0, 400, 92);
  gctx.strokeStyle = 'rgba(255,255,255,.15)'; gctx.beginPath(); for (const ms of [16.7, 33.3, 100]) { const y = 92 - Math.log(ms) / Math.log(250) * 92; gctx.moveTo(0, y); gctx.lineTo(400, y); } gctx.stroke();
  gctx.beginPath(); hist.forEach((ms, i) => { const y = 92 - Math.log(Math.max(1, ms)) / Math.log(250) * 92; i ? gctx.lineTo(i * 4, y) : gctx.moveTo(0, y); });
  gctx.strokeStyle = f.style.color; gctx.lineWidth = 2.5; gctx.stroke();
  const s = Math.floor(playTime); $('timer').textContent = `TIME ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}   ·   LOWEST ${lowest < 999 ? lowest.toFixed(1) : '—'} FPS`;
  drawGoals();
}
function checkGoals(dtReal) {
  const dt = Math.min(dtReal, 2);
  if (ended || goalIdx >= GOALS.length) return;
  if (frameTimes.length < 2 || playTime < 3) return;
  lowest = Math.min(lowest, fpsAvg);
  const g = GOALS[goalIdx];
  if (fpsAvg < g.fps) goalHold += dt; else goalHold = Math.max(0, goalHold - dt * 2);
  if (goalHold >= (g.hold || 2)) {
    goalHold = 0; goalIdx++;
    if (goalIdx >= GOALS.length) { crash(); return; }
    SND.ui('level'); toast(g.name.toUpperCase() + '!', g.tag + ' — next: ' + GOALS[goalIdx].name);
    if (goalIdx >= 3) SND.play('v_laugh_m', { vol: 0.7 });
  }
}

// ---------- screens on the props ----------
let screenT = 0;
function drawScreens(t, dt) {
  // the monitor: a game launcher that shows the real FPS
  screenT -= dt;
  if (screenT <= 0) {
    screenT = 0.35;
    const c = W.screens.mon.c, x = c.getContext('2d'), w = c.width, h = c.height;
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#121a2e'); g.addColorStop(1, '#2a0f2e'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < 14; i++) x.fillRect(0, i * 52, w, 1);
    x.fillStyle = '#fff'; x.font = '600 34px Oswald, sans-serif'; x.fillText('RIG MONITOR', 60, 80);
    const col = fpsShown >= 120 ? '#5dff8a' : fpsShown >= 50 ? '#d8ff5d' : fpsShown >= 20 ? '#ffb35d' : '#ff4d4d';
    x.fillStyle = col; x.font = '220px Bebas, Oswald, sans-serif'; x.fillText(fpsShown < 10 ? fpsShown.toFixed(1) : String(Math.round(fpsShown)), 60, 330);
    x.font = '40px Oswald, sans-serif'; x.fillText('FPS', 60, 385);
    const temp = 41 + clamp(lagScore() / 6, 0, 54);
    x.fillStyle = '#cfd6e6'; x.font = '30px Oswald, sans-serif';
    x.fillText(`GPU TEMP  ${temp.toFixed(0)}°C`, 640, 180); x.fillText(`FAN  ${Math.round(900 + temp * 40)} RPM`, 640, 230); x.fillText(`RESOLUTION  ${SETTINGS[0].opts[gfx.scale]}`, 640, 280); x.fillText(`SHADOWS  ${SETTINGS[1].opts[gfx.shadow]}`, 640, 330);
    x.fillStyle = '#ffd36b'; x.fillRect(60, 470, 470, 90); x.fillStyle = '#1a1305'; x.font = '600 40px Oswald, sans-serif'; x.fillText('GRAPHICS SETTINGS ▸', 90, 530);
    x.fillStyle = '#9fb'; x.font = '26px Menlo, monospace'; x.fillText(typed + (Math.floor(t * 2) % 2 ? '_' : ''), 60, 650);
    W.screens.mon.t.needsUpdate = true;
    // laptop: a browser with lots of tabs
    const L = W.screens.lap.c, lx = L.getContext('2d');
    lx.fillStyle = '#f2f3f5'; lx.fillRect(0, 0, 800, 500); lx.fillStyle = '#dfe1e5'; lx.fillRect(0, 0, 800, 52);
    const n = Math.max(1, lag.tabs), tw = Math.max(3, Math.min(160, 780 / n));
    for (let i = 0; i < Math.min(n, 260); i++) { lx.fillStyle = i === n - 1 ? '#fff' : '#cfd2d7'; lx.fillRect(10 + i * tw, 10, tw - 1, 42); }
    lx.fillStyle = '#fff'; lx.fillRect(14, 60, 772, 34); lx.fillStyle = '#555'; lx.font = '18px Oswald, sans-serif'; lx.fillText('how to lower fps fast', 28, 84);
    lx.fillStyle = '#1a0dab'; lx.font = '26px Oswald, sans-serif'; lx.fillText(`${lag.tabs} tabs open`, 30, 150);
    lx.fillStyle = '#333'; lx.font = '20px Oswald, sans-serif'; lx.fillText('Every tab makes the processor do more work each frame.', 30, 190);
    lx.fillStyle = '#888'; lx.fillText(`RAM used: ${(1.2 + lag.tabs * 0.18).toFixed(1)} GB`, 30, 230);
    W.screens.lap.t.needsUpdate = true;
  }
  if (lag.tv) drawTVStatic(); else if (Math.floor(t * 10) % 3 === 0) drawTVIdle(t);
  W.lcd.material.map = lag.miner ? minerRT.texture : null; W.lcd.material.color.set(lag.miner ? 0xffffff : 0x113322); W.lcd.material.needsUpdate = W.lcd.material.map !== W.lcd._lastMap; W.lcd._lastMap = W.lcd.material.map;
}

// ---------- input ----------
const keys = {};
let sens = save.sens || 1;
let drag = null, mouse = { x: innerWidth / 2, y: innerHeight / 2 }, hovered = null;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const pickables = () => W.stations.map(s => s.root);
function pickAt(px, py) {
  ndc.set(px / innerWidth * 2 - 1, -(py / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera); ray.far = 4.5;
  const occ = scene.children.filter(o => o !== human && o !== rain && !o.userData.ball && !o.isLight && o.visible);
  const hits = ray.intersectObjects(occ, true);
  for (const h of hits) {
    const o = h.object;
    if (o.isSprite || o.isLine || o.isLineSegments || o.isPoints) continue;            // candle glows, rain: not solid
    if (o.userData.station) return o.userData.station;
    if (o.material && (o.material.transparent && o.material.opacity < 0.3)) continue;  // see-through glass
    return null;                                                                      // something solid is in the way
  }
  return null;
}
const uiOpen = () => !$('gfx').classList.contains('hide') || !$('pause').classList.contains('hide');
canvasEl.style.touchAction = 'none';
canvasEl.addEventListener('pointerdown', e => { SND.resume(); if (!playing || uiOpen()) return; drag = { x: e.clientX, y: e.clientY, moved: 0, btn: e.button, id: e.pointerId }; mouse.x = e.clientX; mouse.y = e.clientY; });
addEventListener('pointermove', e => {
  const px = mouse.x, py = mouse.y;
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (drag && e.pointerId === drag.id && (e.buttons || e.pointerType === 'touch')) {
    const dx = e.pointerType === 'touch' ? e.clientX - px : (e.movementX || 0), dy = e.pointerType === 'touch' ? e.clientY - py : (e.movementY || 0);
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 4) { document.body.classList.add('dragging'); P.yaw -= dx * 0.0042 * sens; P.pitch = clamp(P.pitch - dy * 0.0042 * sens, -1.45, 1.4); }
  }
});
addEventListener('pointerup', e => {
  if (drag && e.pointerId !== drag.id) return;
  document.body.classList.remove('dragging');
  if (drag && drag.moved <= 4 && drag.btn === 0 && playing && !uiOpen()) use(pickAt(e.clientX, e.clientY));
  drag = null;
});
canvasEl.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (playing && !uiOpen()) P.yaw -= e.deltaX * 0.003 * sens; }, { passive: true });
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (!playing) return;
  if (e.code === 'Escape') { if (!$('gfx').classList.contains('hide')) closeGfx(); else togglePause(); }
  if (uiOpen()) return;
  if (e.code === 'KeyE') use(pickAt(innerWidth / 2, innerHeight / 2));
  if (e.code === 'KeyM') { SND.setVolumes(SND.vol.music > 0 ? 0 : 0.7, SND.vol.sfx); }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; drag = null; });
addEventListener('resize', () => resize());

// ---------- player ----------
const FWD = new THREE.Vector3(), RIGHT = new THREE.Vector3();
function updatePlayer(dt) {
  const k = uiOpen() || ended ? {} : keys;
  if (k.ArrowLeft) P.yaw += 1.9 * dt * sens; if (k.ArrowRight) P.yaw -= 1.9 * dt * sens;
  if (k.PageUp) P.pitch = clamp(P.pitch + dt, -1.45, 1.4); if (k.PageDown) P.pitch = clamp(P.pitch - dt, -1.45, 1.4);
  FWD.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); RIGHT.set(-FWD.z, 0, FWD.x);
  const ix = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), iz = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
  const run = k.ShiftLeft || k.ShiftRight;
  const want = new THREE.Vector3().addScaledVector(FWD, iz).addScaledVector(RIGHT, ix);
  if (want.lengthSq() > 0) want.normalize().multiplyScalar(run ? 3.1 : 1.45);
  P.vel.lerp(want, 1 - Math.exp(-dt * 10));
  const step = P.vel.clone().multiplyScalar(Math.min(dt, 0.1));
  P.pos.add(step);
  // bump into furniture and walls
  const R = 0.27;
  for (let it = 0; it < 2; it++) for (const c of W.colliders) {
    if (c.y1 < 0.3) continue;
    const cx = clamp(P.pos.x, c.x0, c.x1), cz = clamp(P.pos.z, c.z0, c.z1), dx = P.pos.x - cx, dz = P.pos.z - cz, d = Math.hypot(dx, dz);
    if (d < R) {
      if (d < 1e-5) { P.pos.z += R; continue; }
      P.pos.x += dx / d * (R - d); P.pos.z += dz / d * (R - d);
    }
  }
  P.speed = Math.hypot(P.vel.x, P.vel.z);
  // body animation
  if (mixer) {
    const ws = clamp(P.speed / 1.45, 0, 1), rs = clamp((P.speed - 1.45) / 1.65, 0, 1);
    A.idle.setEffectiveWeight(1 - ws); A.walk.setEffectiveWeight(ws * (1 - rs)); A.run.setEffectiveWeight(ws * rs);
    A.walk.timeScale = P.speed > 0.05 ? clamp(P.speed / (info.walk.speed || 1.4), 0.6, 1.6) : 1;
    A.run.timeScale = P.speed > 0.05 ? clamp(P.speed / (info.run.speed || 3.4), 0.6, 1.4) : 1;
    mixer.update(Math.min(dt, 0.1));
    human.position.copy(P.pos); human.rotation.y = P.yaw + Math.PI;
    // footsteps
    if (P.speed > 0.3) { P.stepT -= dt * P.speed / (run ? 1.55 : 1.25) * 2; if (P.stepT <= 0) { P.stepT = 1; SND.play('step', { pos: { x: P.pos.x, y: 0.05, z: P.pos.z }, vol: run ? 0.5 : 0.32, rate: 1.05 }); } }
    else P.stepT = 0.3;
  }
  // camera at your eyes (follows your head as you walk)
  human && human.updateMatrixWorld(true);
  const eye = new THREE.Vector3();
  if (P.headBone) { P.headBone.getWorldPosition(eye); eye.y += 0.075; eye.addScaledVector(FWD, 0.1 + 0.16 * Math.max(0, -P.pitch)); }
  else eye.set(P.pos.x, 1.64, P.pos.z);
  const steady = new THREE.Vector3(P.pos.x, eye.y, P.pos.z).addScaledVector(FWD, 0.1 + 0.16 * Math.max(0, -P.pitch));
  eye.lerp(steady, 0.55);
  camera.position.copy(eye);
  camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
  SND.setListener(camera.position, camera.getWorldDirection(tmpV));
}

// ---------- panels ----------
function drawSettings() {
  $('setList').innerHTML = SETTINGS.map(s => `<div class="set"><div class="nm">${s.name}<small>${s.sub}</small></div><div class="opts">${s.opts.map((o, i) => `<span data-k="${s.k}" data-i="${i}" class="${gfx[s.k] === i ? 'on' : ''}">${o}</span>`).join('')}</div></div>`).join('');
}
$('setList').addEventListener('click', e => {
  const sp = e.target.closest('span[data-k]'); if (!sp) return;
  gfx[sp.dataset.k] = +sp.dataset.i; SND.ui('click'); applyGfx(); markWays();
});
$('gfxClose').onclick = () => closeGfx();
function openGfx() { drawSettings(); $('gfx').classList.remove('hide'); SND.ui('open'); }
function closeGfx() { $('gfx').classList.add('hide'); SND.ui('close'); }
function togglePause() {
  const p = $('pause');
  if (p.classList.contains('hide')) { paused = true; document.body.classList.add('paused'); p.classList.remove('hide'); $('volM').value = SND.vol.music; $('volS').value = SND.vol.sfx; $('sens').value = sens; SND.ui('open'); }
  else { p.classList.add('hide'); SND.ui('close'); resumeFromPause(); }
}
// Paused = the room is frozen: no drawing, no physics, no miner, no tabs, no static. The menu runs smooth
// however laggy the room was, and the pause doesn't count toward your goals or your time.
let paused = false;
function resumeFromPause() {
  paused = false; document.body.classList.remove('paused');
  frameTimes.length = 0; last = performance.now(); nextAt = last;
}
$('resume').onclick = () => togglePause();
$('volM').oninput = $('volS').oninput = () => { SND.setVolumes(+$('volM').value, +$('volS').value); save.vol = [SND.vol.music, SND.vol.sfx]; persist(); };
$('sens').oninput = () => { sens = +$('sens').value; save.sens = sens; persist(); };
$('fixAll').onclick = () => { fixAll(); togglePause(); pop('PC fixed. Back to smooth. (Why would you do that?)'); };
$('restart').onclick = () => { fixAll(); resetRun(); togglePause(); };

function fixAll() {
  for (const b of lag.balls) scene.remove(b.m); lag.balls = [];
  for (const l of lag.lamps) scene.remove(l); lag.lamps = [];
  for (const m of lag.mirrors) { scene.remove(m); m.userData.mirror.dispose(); } lag.mirrors = [];
  for (const c of lag.candles) scene.remove(c); lag.candles = [];
  W.colliders = W.colliders.filter(c => !c.lamp && !c.mirror);
  setStorm(0); setTV(0); lag.miner = 0; lag.tabs = 0;
  for (const s of SETTINGS) gfx[s.k] = s.def;
  applyGfx(); markWays();
}
function resetRun() { goalIdx = 0; goalHold = 0; playTime = 0; lowest = 999; ended = false; P.pos.set(-0.3, 0, 0.9); P.yaw = 0.05; P.pitch = -0.08; drawGoals(); }

// ---------- the ending: the PC gives up ----------
function crash() {
  ended = true;
  const time = playTime;
  if (!save.best || time < save.best) save.best = time;
  save.wins = (save.wins || 0) + 1; persist();
  SND.play('v_omg_m_0', { vol: 0.9 });
  SND.duckMusic(true);
  setTimeout(() => { $('black').classList.remove('hide'); SND.play('hit_heavy', { vol: 0.8, rate: 0.6 }); }, 1400);
  setTimeout(() => {
    $('black').classList.add('hide'); $('crash').classList.remove('hide');
    const s = Math.floor(time);
    $('crashStats').innerHTML = `LOWEST FPS: <b>${lowest.toFixed(1)}</b><br>TIME TO SLIDESHOW: <b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</b>${save.best ? ` &nbsp; (best ${Math.floor(save.best / 60)}:${String(Math.floor(save.best) % 60).padStart(2, '0')})` : ''}<br>`
      + `Used: ${lag.balls.length} balls · ${lag.lamps.length} lamps · ${lag.mirrors.length} mirrors · ${lag.candles.length} candles · miner lvl ${lag.miner} · ${lag.tabs} tabs · storm ${lag.storm} · TV ${lag.tv} · ${SETTINGS[0].opts[gfx.scale]} resolution`
      + `<br><br><small>STOP CODE: TOO_MUCH_LAG</small>`;
    SND.play('sd_hurray', { vol: 0.6 }); SND.play('m_applause', { vol: 0.5, delay: 0.3 });
  }, 3000);
}
$('again').onclick = () => { $('crash').classList.add('hide'); fixAll(); resetRun(); SND.duckMusic(false); SND.ui('click'); };
$('keep').onclick = () => { $('crash').classList.add('hide'); SND.duckMusic(false); SND.ui('click'); };

// ---------- main loop ----------
let last = performance.now(), T = 0, chairBase = null;
// The game loop is NOT locked to the display (that would cap it at 60): it runs on timers, paced to 240 frames
// a second, so you start at 240 FPS and everything you add really eats into it.
const TARGET_FPS = 240, PERIOD = 1000 / TARGET_FPS;
let nextAt = 0;
function scheduleNext() {
  const now = performance.now();
  nextAt = Math.max(nextAt + PERIOD, now - PERIOD);          // don't try to "catch up" after a slow frame
  waitUntil();
}
// timers can't wait less than ~4 ms, so the last few ms are waited out with message-channel hops (no clamp)
const mc = new MessageChannel();
mc.port1.onmessage = () => waitUntil();
function waitUntil() {
  const left = nextAt - performance.now();
  if (left <= 0.15) frame(performance.now());
  else if (left > 5) setTimeout(waitUntil, left - 4.5);
  else mc.port2.postMessage(0);
}
let sizeKey = '';
function frame(now) {
  { const k = innerWidth + 'x' + innerHeight; if (k !== sizeKey) { sizeKey = k; resize(); } }
  if (paused) { setTimeout(() => frame(performance.now()), 50); return; }
  scheduleNext();
  const dtMs = now - last; last = now;
  const dt = Math.min(dtMs / 1000, 0.5);
  T += dt;
  const t0 = performance.now();
  if (playing) {
    measure(now, dtMs);
    if (!ended) playTime += dt;
    updatePlayer(dt);
    bounceBudget = 4;
    physics(dt);
    updateRain(dt);
    if (!ended) burnCPU();
    checkGoals(dtMs / 1000);
    drawHUD(dt);
    // hover + tooltip
    if (!drag && !uiOpen()) {
      const s = pickAt(mouse.x, mouse.y);
      if (s !== hovered) { hovered = s; document.body.classList.toggle('hovering', !!s); }
      const tip = $('tip');
      if (s) { tip.classList.remove('hide'); tip.style.left = mouse.x + 'px'; tip.style.top = mouse.y + 'px'; tip.innerHTML = `<b>${s.name}</b><span>Click: ${s.verb}</span>`; } else tip.classList.add('hide');
    }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
    if (popT > 0) { popT -= dt; if (popT <= 0) { $('pop').style.opacity = 0; $('pop').style.top = '57%'; } }
    const intensity = clamp((150 - fpsAvg) / 135, 0, 1);
    SND.setIntensity(intensity);
    SND.setMachine(clamp(lagScore() / 220, 0, 1), lag.storm, lag.candles.length);
  } else {
    // title screen: slowly look around the room
    camera.position.set(-0.3 + Math.sin(T * 0.1) * 0.3, 1.6, 1.4); camera.rotation.set(-0.12, Math.sin(T * 0.15) * 0.5 + 0.2, 0, 'YXZ');
  }
  // living details
  for (const f of W.fans) f.rotation.z += dt * (12 + lag.miner * 2);
  const hue = (T * 0.05) % 1;
  W.rgbMat.color.setHSL(hue, 1, 0.5); W.kbGlow.color.setHSL((hue + 0.3) % 1, 1, 0.5); W.ledMat.color.setHSL((hue + 0.6) % 1, 0.9, 0.55); W.lights.led.color.copy(W.ledMat.color); W.towerLight.color.copy(W.rgbMat.color);
  for (const c of lag.candles) { const u = c.userData, fl = 0.8 + Math.sin(T * 13 + u.ph) * 0.1 + Math.sin(T * 31 + u.ph * 2) * 0.08 + Math.random() * 0.05; u.light.intensity = 0.35 * fl; u.flame.scale.set(1, 2.3 * fl, 1); u.glow.material.opacity = 0.5 * fl; }
  const chair = W.stations.find(s => s.id === 'chair').root;
  if (chairSpin > 0) { chair.rotation.y += chairSpin * dt; chairSpin = Math.max(0, chairSpin - dt * 4); }
  if (flash > 0) { flash -= dt * 2.2; const f = Math.max(0, flash) * (Math.sin(T * 60) > 0 ? 1 : 0.4); W.lights.moon.intensity = 1.3 + f * 14; W.sky.color.setScalar(1 + f * 2); } else { W.lights.moon.intensity = 1.3; W.sky.color.setScalar(1); }
  const crashed = !$('crash').classList.contains('hide') || !$('black').classList.contains('hide');
  if (!crashed) { drawScreens(T, dt); runMiner(T); composer.render(dt); }
  jsMs = performance.now() - t0;
}

// ---------- start ----------
async function boot() {
  try {
    $('loadMsg').textContent = 'Loading you (a real human)…';
    await loadHuman();
  } catch (e) { console.error(e); $('loadMsg').textContent = 'Could not load the human model: ' + e.message; }
  applyGfx(); markWays(); drawGoals(); setTV(0);
  // warm up the shaders so the first click doesn't hitch
  renderer.compile(scene, camera);
  if (save.vol) SND.vol.music = save.vol[0], SND.vol.sfx = save.vol[1];
  bar.style.width = '100%';
  $('loadMsg').textContent = 'Ready.';
  $('play').classList.remove('hide');
  requestAnimationFrame(frame);
  if (QS.has('go')) start();
}
let starting = false;
async function start() {
  if (starting) return; starting = true;
  $('play').classList.add('hide'); $('loadMsg').textContent = 'Composing the soundtrack…';
  try { await SND.init(p => { bar.style.width = (p * 100) + '%'; }); SND.setVolumes(SND.vol.music, SND.vol.sfx); } catch (e) { console.warn('audio', e); }
  $('title').classList.add('hide'); $('hud').classList.remove('hide');
  playing = true; frameTimes.length = 0; if (human) human.visible = true;
  toast('LOWER YOUR FPS', 'Click things in your room to make the game lag');
}
$('play').onclick = () => start();

// test hooks
window.__mlf = { use: id => use(W.stations.find(s => s.id === id)), lag, gfx, applyGfx, fps: () => fpsAvg, P, goals: () => goalIdx, fixAll, scene, renderer, crash };
if (QS.has('cam')) { const [x, y, z, yaw, pitch] = QS.get('cam').split(',').map(Number); Object.assign(P, { yaw, pitch }); P.pos.set(x, 0, z); }
if (QS.has('logpos')) setInterval(() => console.log('pos', P.pos.toArray().map(v => v.toFixed(2)).join(','), 'cam', camera.position.toArray().map(v => v.toFixed(2)).join(','), 'fps', fpsAvg.toFixed(0)), 1000);
boot();
