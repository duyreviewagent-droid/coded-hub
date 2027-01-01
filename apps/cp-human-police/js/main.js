// human-Police — HUMAN's endless black floor at night, but now he's on duty.
// Dispatch radios in robberies; you find the suspect from the description (beanie colour, bag colour,
// man or woman), the reported direction, witnesses and your torch; then chase, tackle or call them to
// surrender, cuff them, and hand them to the transport car.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { Person, prepareKind, clamp, lerp, smooth, damp, wrapPi } from './people.js';
import { dressOfficer, tintClothes, addBeanie, addBag, hangBag, dropBag, makeCuffs, placeCuffs, HAT_COLORS, BAG_COLORS, CLOTHES } from './outfits.js';
import { PatrolCar } from './car.js';
import * as SND from './audio.js';

const Q = new URLSearchParams(location.search);
const AUTO = Q.has('auto'), MANUAL = Q.has('manual'), DBG = Q.has('dbg');
const $ = id => document.getElementById(id);
const dampAngle = (a, b, k, dt) => a + wrapPi(b - a) * (1 - Math.exp(-k * dt));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

// ---------- save ----------
const SAVE_KEY = 'humanpolice.save.v1';
const save = (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })();
save.shift ||= 1; save.points ||= 0; save.arrests ||= 0; save.escapes ||= 0; save.wrong ||= 0; save.bags ||= 0; save.time ||= 0; save.best ||= 0;
save.music ??= 0.6; save.sfx ??= 1; save.quality ??= 2; save.shake ??= true;
function writeSave(flash) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { }
  if (flash) { const s = $('saved'); s.classList.remove('show'); void s.offsetWidth; s.classList.add('show'); }
}
const RANKS = [[0, 'Officer'], [800, 'Senior Officer'], [2000, 'Corporal'], [4000, 'Sergeant'], [7000, 'Lieutenant'], [11000, 'Captain'], [16000, 'Chief of Police']];
const rankOf = p => { let r = RANKS[0]; for (const x of RANKS) if (p >= x[0]) r = x; return r[1]; };
const nextRank = p => RANKS.find(x => x[0] > p);

// ---------- renderer ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: MANUAL });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.FogExp2(0x000000, 0.034);
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 220);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;

// the film crew's lights travel with the officer (HUMAN's look), a little cooler for night
const rig = new THREE.Group(); scene.add(rig);
const key = new THREE.SpotLight(0xffecd8, 62, 30, 0.36, 0.75, 1.6);
key.position.set(3.2, 6.5, 3.4); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.00012; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
key.shadow.camera.near = 2; key.shadow.camera.far = 16;
rig.add(key, key.target);
const rim = new THREE.SpotLight(0xa8c6ff, 60, 30, 0.3, 0.8, 1.6); rim.position.set(-2.8, 4.2, -4.2); rig.add(rim, rim.target);
const rim2 = new THREE.SpotLight(0xffe0c4, 22, 30, 0.3, 0.8, 1.6); rim2.position.set(3.6, 2.6, -3.8); rig.add(rim2, rim2.target);
const fill = new THREE.HemisphereLight(0x8a9ab8, 0x050505, 0.16); scene.add(fill);
key.target.position.set(0, 0.9, 0);
for (const l of [rim, rim2]) l.target.position.set(0, 1.45, 0);
// the chest torch: the only light that reaches out into the dark
const torch = new THREE.SpotLight(0xfff3e2, 0, 38, 0.36, 0.55, 1.25);
torch.castShadow = true; torch.shadow.mapSize.set(1024, 1024); torch.shadow.bias = -0.0002; torch.shadow.normalBias = 0.03; torch.shadow.camera.near = 0.3; torch.shadow.camera.far = 40;
scene.add(torch, torch.target);

// ---------- the floor ----------
function floorTextures() {
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data;
  const r = document.createElement('canvas'); r.width = r.height = N;
  const rg = r.getContext('2d'), rimg = rg.createImageData(N, N), rd = rimg.data;
  const lat = (s, f) => { const a = new Float32Array(f * f); let x = s; for (let i = 0; i < a.length; i++) { x = (x * 16807) % 2147483647; a[i] = x / 2147483647; } return a; };
  const octs = [[8, lat(11, 8)], [32, lat(23, 32)], [128, lat(37, 128)], [512, lat(41, 512)]];
  const sample = (A, f, u, v) => {
    const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y), tx = x - xi, ty = y - yi;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const at = (i, j) => A[((j % f + f) % f) * f + ((i % f + f) % f)];
    return lerp(lerp(at(xi, yi), at(xi + 1, yi), sx), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), sx), sy);
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N, v = j / N;
    const n0 = sample(octs[0][1], 8, u, v), n1 = sample(octs[1][1], 32, u, v), n2 = sample(octs[2][1], 128, u, v), n3 = sample(octs[3][1], 512, u, v);
    const base = 3 + n0 * 2 + n1 * 1.5 + n3 * 1.5, speck = n3 > 0.95 ? 4 : 0, o = (j * N + i) * 4;
    d[o] = d[o + 1] = d[o + 2] = base + speck; d[o + 3] = 255;
    const rough = 0.56 + n0 * 0.06 + n1 * 0.05 + n2 * 0.04 + (n3 > 0.92 ? 0.05 : 0);
    rd[o] = rd[o + 1] = rd[o + 2] = clamp(rough, 0, 1) * 255; rd[o + 3] = 255;
  }
  g.putImageData(img, 0, 0); rg.putImageData(rimg, 0, 0);
  let s = 7; const rr = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 60; k++) {
    const x = rr() * N, y = rr() * N, a = rr() * Math.PI, Ln = 20 + rr() * 90;
    for (const [ctx2, col] of [[g, 'rgba(22,22,22,0.2)'], [rg, 'rgba(255,255,255,0.1)']]) {
      ctx2.strokeStyle = col; ctx2.lineWidth = 0.6 + rr() * 1.2; ctx2.beginPath();
      ctx2.moveTo(x, y); ctx2.quadraticCurveTo(x + Math.cos(a) * Ln * 0.5 + rr() * 6, y + Math.sin(a) * Ln * 0.5, x + Math.cos(a) * Ln, y + Math.sin(a) * Ln); ctx2.stroke();
    }
  }
  const mk = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: mk(c, true), rough: mk(r, false) };
}
const FLOOR = 260, TILE = 3;
const floorGeo = new THREE.PlaneGeometry(FLOOR, FLOOR); floorGeo.rotateX(-Math.PI / 2);
const ft = floorTextures();
for (const t of [ft.map, ft.rough]) t.repeat.set(FLOOR / TILE, FLOOR / TILE);
let mirror = null;
const floorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: ft.map, roughnessMap: ft.rough, roughness: 1, metalness: 0, transparent: true, opacity: 0.9, depthWrite: false, envMapIntensity: 0.08 });
floorMat.envMap = scene.environment;
const floor = new THREE.Mesh(floorGeo, floorMat); floor.receiveShadow = true; floor.renderOrder = 1;
const shadowCatcher = new THREE.Mesh(floorGeo, new THREE.ShadowMaterial({ opacity: 0.75, depthWrite: false })); shadowCatcher.receiveShadow = true; shadowCatcher.renderOrder = 2;
const floorGroup = new THREE.Group(); floorGroup.add(floor, shadowCatcher); scene.add(floorGroup);
function buildMirror() {
  if (mirror) { floorGroup.remove(mirror); mirror.dispose(); mirror = null; }
  if (save.quality < 1 || Q.has('nomirror')) { floorMat.opacity = 1; return; }
  floorMat.opacity = 0.9;
  const s = save.quality >= 2 ? 0.55 : 0.4;
  mirror = new Reflector(new THREE.PlaneGeometry(90, 90), { textureWidth: innerWidth * s, textureHeight: innerHeight * s, color: 0x8c8c8c, clipBias: 0.002 });
  mirror.material.depthWrite = false;
  mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.0005; mirror.renderOrder = 0;
  floorGroup.add(mirror);
}
// soft contact darkening under everyone's feet
const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const blobGeo = new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2);
function makeBlob() { const b = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, fog: false })); b.position.y = 0.001; b.renderOrder = 3; scene.add(b); return b; }

// ---------- post ----------
let composer, bloom, film;
const FilmShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.035 }, res: { value: new THREE.Vector2(1, 1) }, flash: { value: new THREE.Vector3() } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, grain; uniform vec2 res; uniform vec3 flash; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5; float r2 = dot(c,c);
      vec2 off = c * r2 * 0.006;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= mix(1.0, 0.42, smoothstep(0.05, 0.62, r2 * 1.6));
      col += flash * smoothstep(0.1, 0.5, r2) * 0.5;
      float n = h(vUv * res + fract(time) * 91.7) - 0.5;
      col += n * grain * (0.35 + 0.65 * (1.0 - dot(col, vec3(0.333))));
      gl_FragColor = vec4(col, 1.0);
    }`,
};
function buildComposer() {
  const pr = Math.min(devicePixelRatio, save.quality >= 2 ? 2 : save.quality >= 1 ? 1.25 : 1);
  renderer.setPixelRatio(pr);
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: save.quality >= 1 && pr < 1.5 && !Q.has('nomsaa') ? 4 : 0 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  if (save.quality >= 3 && !Q.has('noao')) {
    const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
    ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1.2, scale: 1.1, samples: 12 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    ao.blendIntensity = 0.9; composer.addPass(ao);
  }
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 0.85);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  film = new ShaderPass(FilmShader); composer.addPass(film);
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); film.uniforms.res.value.set(w, h); }
}
addEventListener('resize', () => { resize(); if (mirror) buildMirror(); });

// ---------- state ----------
const G = {
  state: 'loading', t: 0,
  camYaw: Math.PI, camPitch: 0.2, camDist: 4.6, camTarget: new THREE.Vector3(), lastDrag: -99,
  stamina: 1, winded: false, saveT: 0, torchOn: true, shoutT: 0,
  shift: null, calls: [], seq: null, emote: null, flash: new THREE.Vector3(), msg: null,
};
const keys = new Set();
// everything timed in the game runs on the game clock, so pausing freezes it too (no events firing behind the menu)
const timers = [];
function later(fn, s) { timers.push({ t: G.t + s, fn }); }
function runTimers() {
  const due = timers.filter(x => x.t <= G.t);
  if (!due.length) return;
  for (const x of due) timers.splice(timers.indexOf(x), 1);
  for (const x of due) { try { x.fn(); } catch (e) { console.error(e); } }
}
let P = null;             // the officer (a Person)
let KINDS = {};           // prepared body models
const robbers = [], civs = [], bags = [];
let car = null;
const cuffSets = [];

// ---------- loading ----------
const loader = new GLTFLoader();
const files = ['human', 'motion', 'human-base-animations', 'butler', 'coach', 'singer', 'actress', 'doctor'];
const progress = {};
const loadGLB = name => new Promise((res, rej) => loader.load(`models/${name}.glb`, res, e => {
  if (e.total) { progress[name] = e.loaded / e.total; const s = Object.values(progress).reduce((a, b) => a + b, 0) / files.length; $('loadbar').style.width = (s * 80) + '%'; }
}, rej));
const PEOPLE = {   // the five bodies the city is made of; each has its own voice
  butler: { sex: 'male', voice: 'butler' }, coach: { sex: 'male', voice: 'coach' },
  singer: { sex: 'female', voice: 'singer' }, actress: { sex: 'female', voice: 'actress' }, doctor: { sex: 'female', voice: 'doctor' },
};
const tick = () => new Promise(r => setTimeout(r, 0));
async function load() {
  const g = {};
  await Promise.all(files.map(async f => { g[f] = await loadGLB(f); }));
  const motion = g.motion, moves = g['human-base-animations'];
  $('loadtext').textContent = 'fitting uniforms';
  await tick();
  KINDS.officer = prepareKind(g.human, motion, moves);
  P = new Person(KINDS.officer, scene, { clone: false, onStep: onStep });
  P.isOfficer = true;
  P.update(1 / 60, {}); P.pivot.updateMatrixWorld(true);   // fit clothes to the body as it really stands (the file's rest pose sits differently)
  dressOfficer(P);
  P.blob = makeBlob();
  let n = 1;
  for (const k of Object.keys(PEOPLE)) {
    $('loadtext').textContent = 'people on the street'; $('loadbar').style.width = (80 + n++ * 4) + '%';
    await tick();
    KINDS[k] = prepareKind(g[k], motion, moves);
  }
  // a fixed pool: one robber body per model, two passers-by per model (no new materials mid-game)
  for (const k of Object.keys(PEOPLE)) {
    const r = new Person(KINDS[k], scene, { onStep });
    r.kindName = k; r.sex = PEOPLE[k].sex; r.voice = PEOPLE[k].voice; r.role = 'robber';
    r.update(1 / 60, {}); r.pivot.updateMatrixWorld(true);
    tintClothes(r, CLOTHES[0], CLOTHES[0]);
    r.beanieMesh = addBeanie(r, HAT_COLORS.black);
    addBag(r, BAG_COLORS.black, scene);
    r.blob = makeBlob(); r.active = false; r.setVisible(false); r.bag.visible = false; r.blob.visible = false;
    robbers.push(r);
    for (let i = 0; i < 2; i++) {
      const c = new Person(KINDS[k], scene, { onStep });
      c.update(1 / 60, {}); c.pivot.updateMatrixWorld(true);
      c.kindName = k; c.sex = PEOPLE[k].sex; c.voice = PEOPLE[k].voice; c.role = 'civ';
      c.tops = []; c.root.traverse(o => { if (o.isMesh && /Outfit_(Top|Bottom)/.test(o.name + o.material.name)) { o.material = o.material.clone(); c.tops.push(o.material); } });
      if (i === 1) c.beanieMesh = addBeanie(c, HAT_COLORS.grey);   // some people just wear beanies
      if (i === 1) addBag(c, BAG_COLORS.tan, scene);                // and carry bags (later shifts)
      c.blob = makeBlob(); c.active = false; c.setVisible(false); c.blob.visible = false; if (c.bag) c.bag.visible = false;
      civs.push(c);
    }
  }
  car = new PatrolCar(scene);
  for (let i = 0; i < 3; i++) cuffSets.push(makeCuffs(scene));
  // compile every shader now, with everything visible, so nothing stutters the first time it appears
  $('loadtext').textContent = 'warming up';
  await tick();
  const all = [...robbers, ...civs];
  all.forEach((p, i) => { p.setVisible(true); p.place(Math.cos(i) * 3, Math.sin(i) * 3, 0); if (p.bag) p.bag.visible = true; });
  car.group.visible = true; cuffSets.forEach(c => c.visible = true);
  car.redL.intensity = 1; car.blueL.intensity = 1; car.head.intensity = 1; torch.intensity = 1;
  updateCamera(0.016);
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch (e) { console.log('compile', e); }
  composer.render();
  all.forEach(p => { p.setVisible(false); if (p.bag) p.bag.visible = false; });
  car.group.visible = false; cuffSets.forEach(c => c.visible = false);
  car.redL.intensity = 0; car.blueL.intensity = 0; car.head.intensity = 0;
  $('loadbar').style.width = '100%';
}

// ---------- footsteps for everyone ----------
const FOOT = new THREE.Vector3();
function onStep(p, e) {
  if (G.state !== 'play' && G.state !== 'brief') return;
  if (p === P) {
    if (e.jump) return SND.jump(e.run);
    if (e.land) return SND.land(e.land, e.run);
    SND.step({ ...e, pan: e.side * 0.15 });
    return;
  }
  if (!p.visible) return;
  if (e.jump || e.land) return;
  FOOT.set(p.pos.x, 0.1, p.pos.z);
  SND.step({ ...e, pos: FOOT, heavy: p.sex === 'female' ? 0.8 : 1 });
}

// ---------- input ----------
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
addEventListener('keydown', e => {
  if (e.metaKey) return;
  if (G.state === 'title') { if (e.code === 'Enter' || e.code === 'Space') begin(); return; }
  if (G.state === 'summary') { if (e.code === 'Enter' || e.code === 'Space') nextShift(); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); e.preventDefault(); return; }
  if (G.state !== 'play' && G.state !== 'brief') return;
  keys.add(e.code);
  if (e.repeat) { if (MOVE[e.code] || e.code === 'Space') e.preventDefault(); return; }
  if (e.code === 'Space') G.jumpReq = true;
  if (e.code === 'KeyE') G.useReq = true;
  if (e.code === 'KeyQ') G.shoutReq = true;
  if (e.code === 'KeyF') toggleTorch();
  if (e.code === 'KeyR') G.radioReq = true;
  if (e.code === 'KeyM') { save.music = save.music > 0 ? 0 : 0.6; SND.setMusic(save.music); syncSettings(); writeSave(); }
  if (e.code === 'KeyV') { G.camYaw = P.yaw + Math.PI; G.lastDrag = -99; }
  if (MOVE[e.code] || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
let dragging = false, lastX = 0, lastY = 0;
canvas.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointerup', e => { dragging = false; try { canvas.releasePointerCapture(e.pointerId); } catch { } });
canvas.addEventListener('pointermove', e => {
  if (!dragging || (G.state !== 'play' && G.state !== 'brief')) return;
  G.camYaw -= (e.clientX - lastX) * 0.006; G.camPitch = clamp(G.camPitch + (e.clientY - lastY) * 0.004, -0.05, 1.2);
  lastX = e.clientX; lastY = e.clientY; G.lastDrag = G.t;
});
canvas.addEventListener('wheel', e => { G.camDist = clamp(G.camDist * Math.exp(e.deltaY * 0.0012), 1.8, 12); e.preventDefault(); }, { passive: false });
function toggleTorch() { G.torchOn = !G.torchOn; SND.torchClick(G.torchOn); }

// ---------- helpers ----------
const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
const DIR_WORDS = { n: 'north', ne: 'north-east', e: 'east', se: 'south-east', s: 'south', sw: 'south-west', w: 'west', nw: 'north-west' };
const bearing = (dx, dz) => Math.atan2(dx, -dz);     // 0 = north (-z), clockwise
const dirName = b => DIRS[((Math.round(b / (Math.PI / 4)) % 8) + 8) % 8];
const DISTS = [30, 40, 50, 60, 80, 100, 120, 150, 200];
const distName = d => DISTS.reduce((a, b) => Math.abs(b - d) < Math.abs(a - d) ? b : a);
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const toward = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const HEAD = new THREE.Vector3();
function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

// subtitles for everything said
let capT = 0;
function caption(who, text, dur = 3) {
  const c = $('caption');
  c.innerHTML = who ? `<span class="who">${who}</span>${text}` : text;
  c.classList.add('show'); capT = dur;
}
function toast(text, cls = '') {
  const t = document.createElement('div'); t.className = 'toast ' + cls; t.textContent = text;
  $('toasts').appendChild(t); setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3400);
}
// officer speaks (your own voice, close)
function officerSay(id, text) { const d = SND.say(id, { gain: 1.2 }); P.talkT = d || 1.2; caption('YOU', text, Math.max(1.8, d + 0.6)); return d; }
function personSay(p, line, text) {
  const id = `${p.voice}_${line}`;
  HEAD.set(p.pos.x, 1.6, p.pos.z);
  const d = SND.say(id, { pos: HEAD, gain: 1.3 });
  p.talkT = d || 1.2;
  if (dist2(p.pos, P.pos) < 20) caption(p.role === 'robber' && p.call ? 'SUSPECT' : 'PASSER-BY', text, Math.max(1.8, d + 0.6));
  return d;
}
const LINES = {
  give: ['Okay, okay! I give up!', 'Alright! Alright, I\'m stopping!', 'Fine. Fine. You got me.'],
  flee: ['No way!', 'Back off!', 'Oh no.'],
  cuff: ['I want a lawyer.', 'This is a mistake, man.', 'Ow, those are tight.'],
  tackle: ['Get off me!', 'Ow! Okay!'],
  saw: ['Yeah, someone with a bag ran that way.', 'I saw somebody go that way, just now.', 'That way. They were in a real hurry.'],
  none: ['Sorry, officer. I haven\'t seen anyone.', 'No, nobody came past here.'],
  hi: ['Evening, officer.', 'Is everything okay?'],
  wrong: ['What? I didn\'t do anything!', 'Hey! You\'ve got the wrong person!'],
};
function line(p, kind) { const i = Math.floor(Math.random() * LINES[kind].length); return personSay(p, kind + i, LINES[kind][i]); }
const OFF = {
  stop: ['Police! Stop!', 'Police! Don\'t move!', 'Stop right there!', 'Police! Show me your hands!'],
  ground: ['Get down on the ground!', 'On your knees! Now!'],
  arrest: ['You\'re under arrest.', 'You have the right to remain silent.', 'Hands behind your back.'],
  radio: ['Dispatch, one in custody.', 'Suspect detained. Requesting transport.'],
  ask: ['Evening. Did you see anyone run past here?', 'Police. Have you seen someone with a bag?'],
  sorry: ['Sorry about that. You\'re free to go.', 'My mistake. Have a good night.'],
};
function offSay(kind, i = Math.floor(Math.random() * OFF[kind].length)) { return officerSay(`o_${kind}${i}`, OFF[kind][i]); }

// ---------- radio dispatch ----------
const CALL_TEXT = ['We have a robbery in progress. Suspect fled on foot.', 'Report of a store robbery. The suspect left on foot.', 'Purse snatching just occurred. Suspect is running.', 'Break-in reported. Suspect fled the scene on foot.', 'Caller reports a phone shop robbery. Suspect on foot.'];
const CALL_KIND = ['ROBBERY', 'STORE ROBBERY', 'PURSE SNATCH', 'BREAK-IN', 'PHONE SHOP ROBBERY'];
// the radio is "busy" on the game clock (if the sound clock stalls, e.g. after the Mac sleeps, calls still come)
const radioBusy = () => G.t < (G.radioEnd || 0);
function dispatch(ids, text, dur = 5) {
  const r = SND.radio(ids);
  G.radioEnd = G.t + Math.min(14, Math.max(2.5, r && r.end ? r.end : ids.length * 1.2));
  const show = () => caption('DISPATCH', text, Math.max(3, (r.end || 4) - (r.start || 0) + 0.6));
  if (r && r.start > 0.3) later(show, r.start); else show();
  return r;
}
function where(call, from = P.pos) {
  const rp = call.report;
  const dx = rp.x - from.x, dz = rp.z - from.z;
  const d = Math.hypot(dx, dz), dn = dirName(bearing(dx, dz)), dm = distName(d);
  return { ids: [`d_dir_${dn}`, `d_m${dm}`], text: `${DIR_WORDS[dn]}, about ${dm} metres from your position.` };
}
function describe(call) {
  return {
    ids: [call.sex === 'male' ? 'd_male' : 'd_female', `d_hat_${call.hat}`, `d_bag_${call.bagc}`],
    text: `Suspect is ${call.sex}, wearing a ${call.hat} beanie, carrying a ${call.bagc === 'tan' ? 'brown' : call.bagc} bag.`,
  };
}

// ---------- shifts and calls ----------
function shiftPlan(n) {
  return {
    n, calls: Math.min(2 + Math.floor((n + 1) / 2), 6),       // 2, 3, 3, 4, 4, 5 ...
    simul: n >= 6 ? 3 : n >= 3 ? 2 : 1,                         // how many can be open at once
    limit: Math.max(170, 260 - n * 12),                          // seconds before a suspect gets away
    far: [45 + n * 4, 80 + n * 8],                               // how far away they start
    blend: clamp((n - 1) * 0.16, 0, 0.6),                        // chance they walk around acting normal
    decoys: clamp((n - 1) * 0.12, 0, 0.5),                       // passers-by in beanies with bags
    surrender: clamp(0.55 - n * 0.04, 0.25, 0.55),
    stamina: 1 + n * 0.06,                                       // fitter suspects later
    civs: Math.min(4 + n, 9),
  };
}
function startShift() {
  const plan = shiftPlan(save.shift);
  G.shift = { plan, n: save.shift, opened: 0, done: 0, arrests: 0, escapes: 0, wrong: 0, bags: 0, points: 0, t: 0, nextCall: AUTO ? 3 : 9, ended: false };
  G.calls = [];
  for (const r of robbers) deactivate(r);
  for (const c of civs) deactivate(c);
  G.state = 'brief';
  $('brief').innerHTML = `<div class="small">${rankOf(save.points).toUpperCase()} · NIGHT SHIFT</div><h2>SHIFT ${save.shift}</h2><div class="small">${plan.calls} calls tonight${plan.simul > 1 ? ` · up to ${plan.simul} at once` : ''}</div>`;
  $('brief').classList.add('show');
  later(() => { $('brief').classList.remove('show'); if (G.state === 'brief') G.state = 'play'; }, AUTO ? 0.5 : 3.8);
  later(() => { if (G.state === 'play' || G.state === 'brief') dispatch(['d_shift'], 'Evening, officer. You\'re on patrol. Stand by for calls.'); }, 1.5);
  SND.sting('shift');
}
function openCall() {
  const S = G.shift, plan = S.plan;
  const busy = new Set(G.calls.filter(c => c.robber && c.robber.active).map(c => c.robber.kindName));
  const r = pick(robbers.filter(x => !x.active && !busy.has(x.kindName)));
  if (!r) return;
  const call = { id: ++S.opened, kind: Math.floor(Math.random() * 5), robber: r, sex: r.sex, status: 'open', t: plan.limit, updT: rnd(32, 42), seenEver: false };
  call.hat = pick(Object.keys(HAT_COLORS)); call.bagc = pick(Object.keys(BAG_COLORS));
  // where: somewhere out in the dark, away from other open calls
  let x, z, tries = 0;
  do {
    const a = Math.random() * Math.PI * 2, d = rnd(plan.far[0], plan.far[1]);
    x = P.pos.x + Math.sin(a) * d; z = P.pos.z + Math.cos(a) * d; tries++;
  } while (tries < 20 && G.calls.some(c => c.status === 'open' && c.robber && dist2(c.robber.pos, { x, z }) < 35));
  activateRobber(r, call, x, z);
  call.report = { x: x + rnd(-14, 14), z: z + rnd(-14, 14) };
  G.calls.push(call);
  const d = describe(call), w = where(call);
  SND.sting('call');
  dispatch(['d_allunits', `d_call${call.kind}`, ...d.ids, 'd_lastseen', ...w.ids],
    `${CALL_TEXT[call.kind]} ${d.text} Last seen heading ${w.text}`);
  toast(`NEW CALL · ${CALL_KIND[call.kind]}`, 'call');
}
function activateRobber(r, call, x, z) {
  const plan = G.shift.plan;
  r.active = true; r.call = call; r.cuffs = null;
  r.place(x, z, Math.random() * Math.PI * 2);
  r.beanieMesh.traverse(o => { if (o.isMesh) o.material.color.setHex(HAT_COLORS[call.hat]); });
  r.bag.traverse(o => { if (o.isMesh && o.material.map) o.material.color.setHex(BAG_COLORS[call.bagc]); });
  const cl = pick(CLOTHES);
  r.root.traverse(o => { if (o.isMesh && /Outfit_(Top|Bottom)/.test(o.name + o.material.name)) o.material.color.setRGB(...cl); });
  r.bag.userData.held = true; r.bag.visible = true;
  r.arms = null; r.armW = 0; r.lookAt = null; r.stopAct(0.01);
  for (const k in r.acts) { r.acts[k].w = 0; r.acts[k].target = 0; }
  r.st = Math.random() < plan.blend ? 'blend' : 'lurk';
  r.aware = 0; r.stamina = 1; r.staminaMax = 1; r.t = 0; r.lostT = 0; r.jink = 0; r.jinkT = 0; r.idleKind = pick(['crouch', 'phone', 'stand', 'stand']);
  r.home = { x, z }; r.walkT = rnd(6, 16); r.heading = Math.random() * Math.PI * 2; r.surrT = 0; r.lit = false;
  r.setVisible(false);
}
function deactivate(p) {
  p.active = false; p.setVisible(false); if (p.bag) { p.bag.visible = false; p.bag.userData.held = true; } p.blob.visible = false;
  if (p.cuffs) { p.cuffs.visible = false; p.cuffs.inUse = false; p.cuffs = null; }
  p.arms = null; p.armW = 0; p.stopAct(0.01); for (const k in p.acts) { p.acts[k].w = 0; p.acts[k].target = 0; }
  p.call = null; p.st = null; p.lookAt = null;
}
function closeCall(call, how) {
  if (call.status !== 'open') return;
  call.status = how;
  const S = G.shift; S.done++;
  if (how === 'arrest') {
    S.arrests++; save.arrests++;
    const pts = 100 + Math.round(Math.max(0, call.t) / 2);
    S.points += pts; save.points += pts;
    SND.sting('arrest'); toast(`SUSPECT IN CUSTODY  +${pts}`, 'good');
    later(() => { const i = Math.floor(Math.random() * 3); dispatch([`d_custody${i}`], ['Copy. Suspect in custody. Transport is on the way.', 'Ten-four. Good work, officer. Transport en route.', 'Copy that. Nice work out there.'][i]); }, 2.6);
  } else if (how === 'escape') {
    S.escapes++; save.escapes++; S.points -= 50; save.points = Math.max(0, save.points - 50);
    SND.sting('escape'); toast('SUSPECT GOT AWAY  −50', 'bad');
    const i = Math.floor(Math.random() * 2);
    dispatch([`d_escaped${i}`], ['Be advised, the suspect has left the area. We lost them.', 'All units, the suspect is gone. Disregard.'][i]);
  }
  writeSave(true);
}

// ---------- the robbers' minds ----------
function playerThreat(r, d) {
  // how noticeable you are to them right now
  const runK = smooth(P.vw, P.vr, P.speed);
  let range = 7 + runK * 7 - P.sneakW * 3.5;
  const toMe = toward(r.pos, P.pos);
  const facing = Math.cos(wrapPi(toMe - (r.yaw + r.look)));
  range *= facing > 0.3 ? 1.25 : facing < -0.3 ? 0.65 : 1;
  if (r.lit) range += 11;                              // a torch in your face
  if (r.st === 'blend') range *= 0.6;                  // trying to look normal: they let you get closer
  return d < range ? (1 - d / range) * 3 + 0.4 : -0.6;
}
function robberThink(r, dt) {
  const plan = G.shift.plan, d = dist2(r.pos, P.pos), toMe = toward(r.pos, P.pos);
  let cmd = { a: null, speed: 0 };
  r.t += dt;
  // torch on them?
  const tb = P.yaw, rel = Math.abs(wrapPi(toward(P.pos, r.pos) - tb));
  r.lit = G.torchOn && d < 30 && rel < torch.angle * 0.9;
  if (r.st === 'lurk' || r.st === 'blend') {
    if (r.st === 'lurk') {
      r.walkT -= dt;
      if (r.walkT <= 0 && !r.moving) { r.moving = true; r.heading = toward(r.pos, { x: r.home.x + rnd(-8, 8), z: r.home.z + rnd(-8, 8) }); r.walkT = rnd(2.5, 5); r.stopAct(0.4); }
      else if (r.walkT <= 0 && r.moving) { r.moving = false; r.walkT = rnd(8, 18); r.idleKind = pick(['crouch', 'phone', 'stand', 'stand']); }
      if (r.moving) cmd = { a: r.heading, speed: r.vw * 0.7, sneak: true };
      else if (!r.act && r.speed < 0.2) { if (r.idleKind === 'crouch') r.play('Crouch_Idle', { loop: true, fade: 0.5 }); else if (r.idleKind === 'phone') r.play('Idle_TalkingPhone', { loop: true, fade: 0.5 }); }
    } else {
      r.walkT -= dt;
      if (r.walkT <= 0) { r.moving = !r.moving || Math.random() < 0.6; r.walkT = r.moving ? rnd(5, 12) : rnd(2, 5); r.heading = wrapPi(r.heading + rnd(-1.2, 1.2)); if (dist2(r.pos, r.home) > 30) r.heading = toward(r.pos, r.home); }
      if (r.moving) cmd = { a: r.heading, speed: r.vw * 0.82 };
    }
    r.aware = clamp(r.aware + playerThreat(r, d) * dt, 0, 1.2);
    if (r.aware >= 1) { r.st = 'alert'; r.t = 0; r.stopAct(0.25); r.lookAt = P.pos; r.alertFor = rnd(0.45, 1.0); SND.spotted(r.pos); }
  } else if (r.st === 'alert') {
    cmd = { a: null, face: toMe };
    r.lookAt = new THREE.Vector3(P.pos.x, 1.6, P.pos.z);
    if (r.t > r.alertFor) startFlee(r);
  } else if (r.st === 'flee') {
    r.lookAt = null;
    const away = toward(P.pos, r.pos);
    r.jinkT -= dt;
    if (r.jinkT <= 0) { r.jink = rnd(-0.75, 0.75); r.jinkT = rnd(1.6, 3.6); }
    let a = wrapPi(away + r.jink * smooth(4, 10, d));
    // swerve round anyone in the way
    for (const o of civs) {
      if (!o.active) continue;
      const ox = o.pos.x - r.pos.x, oz = o.pos.z - r.pos.z, od = Math.hypot(ox, oz);
      if (od < 3.5) { const side = Math.sin(wrapPi(Math.atan2(ox, oz) - a)); a = wrapPi(a - Math.sign(side || 1) * (1 - od / 3.5) * 1.1); }
    }
    // they sprint until they're spent, then have to walk, bent over and gasping, until they can go again;
    // every time it happens they have a little less left
    const winded = r.winded;
    r.stamina = clamp(r.stamina + (winded ? dt / 8 : -dt / (10.5 * plan.stamina)), 0, r.staminaMax);
    if (!winded && r.stamina <= 0) { r.winded = true; r.staminaMax = Math.max(0.35, r.staminaMax - 0.2); if (d < 20 && Math.random() < 0.5) line(r, 'flee'); }
    if (winded && r.stamina >= r.staminaMax * 0.9) { r.winded = false; }
    cmd = { a, speed: winded ? r.vw * 0.8 : r.vr * 0.93, tired: winded ? 1 : 0, accel: 1.2 };
    // got away from you: they slow down and hide again
    if (d > 48 && !r.lit) { r.lostT += dt; if (r.lostT > 6) { r.st = 'lurk'; r.home = { x: r.pos.x, z: r.pos.z }; r.aware = 0; r.moving = false; r.walkT = rnd(10, 18); r.idleKind = pick(['crouch', 'stand']); r.call.report = { x: r.pos.x + rnd(-16, 16), z: r.pos.z + rnd(-16, 16) }; r.call.updT = rnd(14, 22); } }
    else r.lostT = 0;
  } else if (r.st === 'surrender') {
    cmd = { a: null, face: toMe };
    r.lookAt = new THREE.Vector3(P.pos.x, 1.6, P.pos.z);
    r.arms = 'up';
    if (r.t > 1.6 && !r.knelt) { r.knelt = true; r.play('Fixing_Kneeling', { from: 0, to: KNEEL_T, hold: true, fade: 0.5, rate: 0.9 }); }
    // left alone too long, they think again
    if (d > 30) { r.surrT += dt; if (r.surrT > 12) { r.arms = null; r.knelt = false; r.stopAct(0.6); startFlee(r); } } else r.surrT = 0;
  } else if (r.st === 'down') {
    cmd = { a: null };
  }
  return cmd;
}
const KNEEL_T = 0.9;   // set after looking at the clip: the moment both knees are down
function startFlee(r) {
  r.st = 'flee'; r.t = 0; r.lostT = 0; r.stopAct(0.2); r.winded = false; r.jinkT = 0;
  r.call.seenEver = true;
  if (dist2(r.pos, P.pos) < 25 && Math.random() < 0.6) line(r, 'flee');
}
function surrender(r) {
  r.st = 'surrender'; r.t = 0; r.knelt = false; r.surrT = 0; r.stopAct(0.3);
  r.call.seenEver = true;
  dropAt(r);
  later(() => line(r, 'give'), 0.25);
}
function dropAt(p) {
  const b = dropBag(p);
  if (b && p.role === 'robber') { bags.push({ mesh: b, from: p.call }); SND.bagDrop(b.position); }
}

// ---------- passers-by ----------
function civThink(c, dt) {
  const d = dist2(c.pos, P.pos);
  let cmd = { a: null };
  c.t += dt;
  if (c.st === 'walk') {
    c.walkT -= dt;
    if (c.walkT <= 0) { if (Math.random() < 0.35) { c.st = 'pause'; c.walkT = rnd(3, 9); if (Math.random() < 0.5) c.play('Idle_TalkingPhone', { loop: true, fade: 0.6 }); } else { c.heading = wrapPi(c.heading + rnd(-0.9, 0.9)); c.walkT = rnd(4, 10); } }
    let a = c.heading;
    // step round the officer and each other
    for (const o of [P, ...civs, ...robbers]) {
      if (o === c || (o !== P && !o.active)) continue;
      const ox = o.pos.x - c.pos.x, oz = o.pos.z - c.pos.z, od = Math.hypot(ox, oz);
      const ahead = Math.cos(wrapPi(Math.atan2(ox, oz) - a));
      if (od < 2.6 && ahead > 0.3) { const side = Math.sin(wrapPi(Math.atan2(ox, oz) - a)); a = wrapPi(a - Math.sign(side || 1) * (1 - od / 2.6) * 1.2); }
    }
    cmd = { a, speed: c.pace };
  } else if (c.st === 'pause') {
    c.walkT -= dt;
    if (c.walkT <= 0) { c.st = 'walk'; c.walkT = rnd(5, 12); c.stopAct(0.5); c.heading = Math.random() * Math.PI * 2; }
  } else if (c.st === 'talk') {
    cmd = { a: null, face: toward(c.pos, P.pos) };
    c.lookAt = new THREE.Vector3(P.pos.x, 1.6, P.pos.z);
    if (c.t > c.talkFor) { c.st = 'walk'; c.arms = null; c.lookAt = null; c.walkT = rnd(4, 9); c.heading = wrapPi(toward(P.pos, c.pos) + rnd(-0.6, 0.6)); }
  } else if (c.st === 'handsup') {
    cmd = { a: null, face: toward(c.pos, P.pos) };
    c.arms = 'up'; c.lookAt = new THREE.Vector3(P.pos.x, 1.6, P.pos.z);
    if (c.t > 7 && d > 4) { c.st = 'walk'; c.arms = null; c.lookAt = null; c.walkT = rnd(4, 9); c.heading = toward(P.pos, c.pos); }
  } else if (c.st === 'detained') {
    cmd = { a: null };
    if (c.t > 4.2) { c.st = 'walk'; c.arms = null; c.lookAt = null; if (c.cuffs) { c.cuffs.visible = false; c.cuffs.inUse = false; c.cuffs = null; } c.heading = toward(P.pos, c.pos); c.walkT = 8; }
  }
  // glance at the officer as they pass
  if (c.st === 'walk' || c.st === 'pause') c.lookAt = d < 4 ? new THREE.Vector3(P.pos.x, 1.6, P.pos.z) : null;
  return cmd;
}
function spawnCiv(near = false) {
  const c = civs.find(x => !x.active); if (!c) return;
  const plan = G.shift.plan;
  const a = Math.random() * Math.PI * 2, d = near ? rnd(10, 30) : rnd(36, 55);
  c.place(P.pos.x + Math.sin(a) * d, P.pos.z + Math.cos(a) * d, Math.random() * Math.PI * 2);
  c.active = true; c.st = 'walk'; c.t = 0; c.walkT = rnd(4, 12); c.heading = Math.random() * Math.PI * 2; c.pace = c.vw * rnd(0.72, 0.92);
  c.arms = null; c.armW = 0; c.lookAt = null; c.asked = false;
  for (const m of c.tops) m.color.setHSL(Math.random(), rnd(0, 0.25), rnd(0.75, 1));
  // later shifts: some people dress like the description, so you have to look properly
  const decoy = c.beanieMesh && Math.random() < plan.decoys;
  if (c.beanieMesh) { c.beanieMesh.visible = decoy || Math.random() < 0.3; c.beanieMesh.traverse(o => { if (o.isMesh) o.material.color.setHex(HAT_COLORS[pick(Object.keys(HAT_COLORS))]); }); }
  if (c.bag) { c.hasBag = decoy; c.bag.userData.held = true; c.bag.traverse(o => { if (o.isMesh && o.material.map) o.material.color.setHex(BAG_COLORS[pick(Object.keys(BAG_COLORS))]); }); }
}

// ---------- arrests ----------
function nearest(list, maxD, filter = () => true) {
  let best = null, bd = maxD;
  for (const p of list) { if (!p.active || !filter(p)) continue; const d = dist2(p.pos, P.pos); if (d < bd) { bd = d; best = p; } }
  return best;
}
function facingTo(p) { return Math.cos(wrapPi(toward(P.pos, p.pos) - P.yaw)); }
// what E would do right now (shown as a prompt)
function context() {
  if (G.seq) return null;
  const cuffable = nearest([...robbers, ...civs], 1.9, p => (p.st === 'down' && p.downT > 1.2) || (p.st === 'surrender' && p.knelt && p.actTime() > KNEEL_T - 0.05) || p.st === 'handsup');
  if (cuffable) return { k: 'cuff', p: cuffable, label: 'Handcuff' };
  const tk = nearest(robbers, 1.9, p => (p.st === 'flee' || p.st === 'alert' || p.st === 'lurk' || p.st === 'blend' || (p.st === 'surrender' && !p.knelt)) && facingTo(p) > 0.2);
  if (tk) return { k: 'tackle', p: tk, label: tk.st === 'flee' ? 'Tackle' : 'Grab' };
  const bag = bags.find(b => dist2(b.mesh.position, P.pos) < 1.3);
  if (bag) return { k: 'bag', b: bag, label: 'Pick up the bag' };
  const cv = nearest(civs, 2.4, p => p.st === 'walk' || p.st === 'pause');
  if (cv) return { k: 'ask', p: cv, label: 'Talk' };
  // a fleeing passer-by-looking robber who's blending in gets asked too (and that gives them away)
  const bl = nearest(robbers, 2.4, p => p.st === 'blend');
  if (bl) return { k: 'askRobber', p: bl, label: 'Talk' };
  return null;
}
function use() {
  const c = context(); if (!c) return;
  if (c.k === 'tackle') tackle(c.p);
  else if (c.k === 'cuff') cuff(c.p);
  else if (c.k === 'bag') { bags.splice(bags.indexOf(c.b), 1); c.b.mesh.visible = false; SND.pickup(); G.shift.bags++; save.bags++; G.shift.points += 50; save.points += 50; toast('EVIDENCE RECOVERED  +50', 'good'); }
  else if (c.k === 'ask') ask(c.p);
  else if (c.k === 'askRobber') { offSay('ask', 0); later(() => { if (c.p.st === 'blend') { c.p.aware = 1; c.p.st = 'alert'; c.p.t = 0; c.p.alertFor = 0.2; } }, 0.9); }
}
function ask(c) {
  const d = offSay('ask');
  c.st = 'talk'; c.t = 0; c.talkFor = 6; c.stopAct(0.4);
  later(() => {
    if (c.st !== 'talk') return;
    // did they see a suspect? only someone nearby could have
    const open = G.calls.filter(k => k.status === 'open' && k.robber && k.robber.active && !['down', 'surrender', 'cuffed', 'custody', 'escort'].includes(k.robber.st));
    let best = null, bd = 55;
    for (const k of open) { const dd = dist2(k.robber.pos, c.pos); if (dd < bd) { bd = dd; best = k; } }
    if (best && (Math.random() < 0.8 || bd < 25)) {
      const dl = line(c, 'saw');
      c.arms = 'point'; c.armDir.set(best.robber.pos.x - c.pos.x, 0, best.robber.pos.z - c.pos.z).normalize();
      c.talkFor = c.t + Math.max(3, dl + 1.2);
      // the compass gets a witness line for that call
      best.report = { x: best.robber.pos.x + rnd(-6, 6), z: best.robber.pos.z + rnd(-6, 6) }; best.witness = 8;
      later(() => toast(`WITNESS: ${DIR_WORDS[dirName(bearing(best.robber.pos.x - P.pos.x, best.robber.pos.z - P.pos.z))].toUpperCase()}`, 'call'), 0.6);
    } else { const dl = line(c, 'none'); c.talkFor = c.t + dl + 1; }
  }, (d || 2) + 0.25);
}
function shout() {
  if (G.t - G.shoutT < 1.4) return;
  G.shoutT = G.t;
  const plan = G.shift.plan;
  // the person you're shouting at: the nearest suspect-looking one in front of you
  const tgt = nearest([...robbers, ...civs], 18, p => facingTo(p) > 0.35 && !['down', 'surrender', 'cuffed', 'custody', 'escort', 'detained', 'handsup'].includes(p.st));
  offSay('stop');
  P.arms = 'point'; G.pointT = 1.3;
  P.armDir.set(tgt ? tgt.pos.x - P.pos.x : Math.sin(P.yaw), 0, tgt ? tgt.pos.z - P.pos.z : Math.cos(P.yaw)).normalize();
  later(() => {
    for (const r of robbers) {
      if (!r.active) continue;
      const d = dist2(r.pos, P.pos); if (d > 18) continue;
      if (['lurk', 'blend', 'alert'].includes(r.st)) {
        if (Math.random() < plan.surrender + (d < 6 ? 0.25 : 0) + (r.lit ? 0.1 : 0)) surrender(r); else { r.aware = 1; startFlee(r); }
      } else if (r.st === 'flee') {
        const p = (1 - r.stamina) * 0.55 + (r.winded ? 0.35 : 0) + (d < 6 ? 0.15 : 0) - 0.05;
        if (Math.random() < p) surrender(r); else if (Math.random() < 0.4) line(r, 'flee');
      }
    }
    for (const c of civs) {
      if (!c.active || dist2(c.pos, P.pos) > 14) continue;
      if (c.st === 'walk' || c.st === 'pause' || c.st === 'talk') { c.st = 'handsup'; c.t = 0; c.stopAct(0.3); if (dist2(c.pos, P.pos) < 9 && Math.random() < 0.5) later(() => line(c, 'wrong'), 0.4); }
    }
  }, 0.45);
}
function tackle(r) {
  // a real takedown: you grab, they go face first onto the concrete
  const running = r.st === 'flee';
  G.seq = { k: 'tackle', p: r, t: 0 };
  P.play('Push', { to: 0.75, fade: 0.12, rate: 1.15 });
  P.lookAt = r.pos;
  r.st = 'falling'; r.lookAt = null; r.arms = null; r.stopAct(0.05);
  // the captured fall goes down backwards: you yank them round by the shoulder and they go down on their back
  r.fallFace = toward(r.pos, P.pos); r.fallDir = toward(P.pos, r.pos);
  r.fallV = running ? Math.max(1.2, r.speed * 0.5) : 0.8;
  dropAt(r);
  SND.tackle(r.pos);
  r.call.seenEver = true;
  later(() => line(r, 'tackle'), 0.38);
}
function cuff(p) {
  const prone = p.st === 'down';
  G.seq = { k: 'cuff', p, t: 0, prone, from: P.pos.clone(), fromYaw: P.yaw };
  // where you put yourself: kneeling at their side if they're down, standing behind them if kneeling
  const b = new THREE.Vector3(); p.B.Hips.getWorldPosition(b);
  if (prone) {
    const side = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    if (side.dot(new THREE.Vector3(P.pos.x - b.x, 0, P.pos.z - b.z)) < 0) side.negate();
    G.seq.to = new THREE.Vector3(b.x, 0, b.z).addScaledVector(side, 0.95);   // the kneel steps forward into place
    G.seq.toYaw = toward(G.seq.to, b);
    P.play('Fixing_Kneeling', { from: 0, to: KNEEL_T + 1.2, hold: true, fade: 0.35 });
  } else {
    const back = new THREE.Vector3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    G.seq.to = new THREE.Vector3(p.pos.x, 0, p.pos.z).addScaledVector(back, 0.6);
    G.seq.toYaw = p.yaw;
    P.play('Interact', { fade: 0.3, rate: 0.85 });
  }
  if (p.st === 'handsup') p.stopAct(0.2);
  if (p.role === 'robber' || p.st !== 'handsup') offSay('arrest', prone ? 0 : 2);
  else offSay('arrest', 2);
  p.prevSt = p.st; p.st = 'cuffing';
}
function finishCuff(p, prone) {
  const cs = cuffSets.find(c => !c.inUse);
  if (cs) { cs.inUse = true; cs.visible = true; p.cuffs = cs; }
  if (p.role === 'civ') {
    // the wrong person
    G.shift.wrong++; save.wrong++; G.shift.points -= 75; save.points = Math.max(0, save.points - 75);
    line(p, 'wrong'); SND.sting('escape');
    toast('WRONG PERSON  −75', 'bad');
    later(() => dispatch(['d_wrong'], 'Officer, that person does not match. Release them.'), 1.8);
    later(() => offSay('sorry'), 4.2);
    p.st = 'detained'; p.t = 0; p.arms = 'cuffed';
    return;
  }
  p.arms = 'cuffed';
  if (prone) { p.st = 'getup'; p.t = 0; p.play('LayToIdle', { fade: 0.25, rate: 0.85 }); }
  else { p.st = 'getup'; p.t = 0; p.play('Fixing_Kneeling', { from: 0, to: KNEEL_T, reverse: true, fade: 0.05, rate: 0.8 }); p.knelt = false; }
  later(() => { if (Math.random() < 0.7) line(p, 'cuff'); }, 1.4);
  later(() => { SND.keyUp(); offSay('radio'); }, 3.2);
  closeCall(p.call, 'arrest');
  p.call.status = 'arrest';
  G.transport.push(p);
}
G.transport = [];
function runSeq(dt) {
  const S = G.seq; if (!S) return;
  S.t += dt;
  const p = S.p;
  if (S.k === 'tackle') {
    if (S.t > 0.55) { P.lookAt = null; G.seq = null; }
  } else if (S.k === 'cuff') {
    // glide into place over the first moments (no snapping), keep facing them
    const k = smooth(0, 0.45, S.t);
    P.pos.x = lerp(S.from.x, S.to.x, k); P.pos.z = lerp(S.from.z, S.to.z, k);
    P.yaw = S.fromYaw + wrapPi(S.toYaw - S.fromYaw) * k;
    if (!S.clicked && S.t > (S.prone ? 1.3 : 0.9)) { S.clicked = true; SND.cuffs(p.pos); if (!S.prone) p.arms = 'cuffed'; }
    if (S.t > (S.prone ? 2.9 : 2.2)) { P.stopAct(0.45); finishCuff(p, S.prone); G.seq = null; }
  }
}
// prisoners: get up, wait for the car, walk to it, get in
function prisoner(r, dt) {
  r.t += dt;
  let cmd = { a: null };
  r.arms = 'cuffed';
  if (r.st === 'getup') {
    if (!r.act) { r.st = 'custody'; r.t = 0; }
  } else if (r.st === 'custody') {
    r.lookAt = new THREE.Vector3(P.pos.x, 1.6, P.pos.z);
    if (G.transport[0] === r && !car.busy) {
      // the car comes from beyond them, away from you, and stops a few metres past them
      const away = new THREE.Vector3(r.pos.x - P.pos.x, 0, r.pos.z - P.pos.z); if (away.lengthSq() < 0.01) away.set(1, 0, 0); away.normalize();
      const sideA = new THREE.Vector3(away.z, 0, -away.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
      const stop = new THREE.Vector3(r.pos.x, 0, r.pos.z).addScaledVector(away, 4.5).addScaledVector(sideA, 1.6);
      const from = stop.clone().addScaledVector(sideA, -60).addScaledVector(away, 8);
      car.arrive(from, stop); car.forWho = r;
    }
    if (car.forWho === r && car.state === 'wait') { r.st = 'escort'; r.t = 0; r.lookAt = null; }
  } else if (r.st === 'escort') {
    const door = car.door(new THREE.Vector3());
    const d = dist2(r.pos, door);
    cmd = { a: toward(r.pos, door), speed: r.vw * 0.7 * smooth(0.2, 1.2, d) + 0.05 };
    if (d < 0.45 || r.t > 14) {
      SND.doorSlam(door); r.st = 'gone'; r.t = 0;
      later(() => { deactivate(r); G.transport.shift(); car.leave(Math.random() < 0.5 ? 1 : -1); car.forWho = null; }, 0.4);
    }
  }
  return cmd;
}

// ---------- the officer ----------
function inputDir() {
  let x = 0, y = 0;
  for (const k of keys) if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; }
  if (AUTO) return autopilot();
  if (!x && !y) return null;
  const fwd = G.camYaw + Math.PI;
  return { a: fwd + Math.atan2(-x, y), run: keys.has('ShiftLeft') || keys.has('ShiftRight'), sneak: keys.has('KeyC') || keys.has('ControlLeft') };
}
// autopilot for testing: heads for the nearest report, chases, tackles, cuffs
let autoT = 0;
function autopilot() {
  const open = G.calls.filter(c => c.status === 'open' && c.robber.active);
  if (!open.length) { const t = G.t * 0.1; return { a: Math.sin(t) * 2, run: false }; }
  const c = open[0], r = c.robber, d = dist2(r.pos, P.pos);
  const ctx = context();
  autoT -= 1 / 60;
  if (ctx && (ctx.k === 'tackle' || ctx.k === 'cuff') && autoT <= 0) { G.useReq = true; autoT = 1; }
  if (d < 12 && (r.st !== 'flee' || r.winded) && Math.random() < 0.01) G.shoutReq = true;
  if (['down', 'surrender', 'getup', 'custody', 'escort', 'cuffing', 'falling', 'gone'].includes(r.st)) return d > 1.4 && !['custody', 'escort', 'getup', 'gone', 'cuffing'].includes(r.st) ? { a: toward(P.pos, r.pos), run: false } : null;
  const tgt = d < 30 ? r.pos : c.report;
  return { a: toward(P.pos, tgt), run: d < 40 && G.stamina > 0.1 };
}
function updateOfficer(dt) {
  const inp = (G.state === 'play' || G.state === 'brief') && !G.seq ? inputDir() : null;
  const sneaking = !!(inp && inp.sneak);
  const wantsRun = inp && inp.run && !G.winded && !sneaking;
  const cmd = inp ? { a: inp.a, speed: wantsRun ? P.vr : sneaking ? P.vw * 0.55 : P.vw, sneak: sneaking, jump: G.jumpReq } : { a: null, jump: G.jumpReq, sneak: G.state === 'play' && keys.has('KeyC') };
  G.jumpReq = false;
  if (G.seq && G.seq.k === 'tackle') { const r = G.seq.p; cmd.face = toward(P.pos, r.pos); }
  const out = P.update(dt, cmd);
  const running = out.running;
  G.stamina = clamp(G.stamina + (running > 0.5 ? -dt / 18 : dt / (P.speed > 0.3 ? 7 : 5)), 0, 1);   // trained: longer than HUMAN's 14 s
  if (G.stamina <= 0) G.winded = true;
  if (G.winded && G.stamina > 0.35) G.winded = false;
  if (G.pointT > 0) { G.pointT -= dt; if (G.pointT <= 0) P.arms = null; }
  P.blob.position.set(P.pos.x, 0.001, P.pos.z); P.blob.scale.setScalar(1 + P.jump.y * 0.9); P.blob.material.opacity = clamp(1 - P.jump.y * 1.3, 0.25, 1);
  SND.body({ speed: out.s, run: running, exertion: Math.max(P.exertion, (1 - G.stamina) * 0.9), phase: P.phase, sneak: P.sneakW });
  // the torch follows the chest
  // the beam starts just beyond arm's reach, so a swinging hand never catches the full glare
  const ta = P.yaw + P.look * 0.3;
  torch.position.set(P.pos.x + Math.sin(ta) * 0.8, 1.5 + P.jump.y, P.pos.z + Math.cos(ta) * 0.8);
  const tl = torch.target.position;
  tl.set(P.pos.x + Math.sin(ta) * 12, 0.2, P.pos.z + Math.cos(ta) * 12);
  torch.intensity = damp(torch.intensity, G.torchOn ? 200 : 0, 30, dt);
  P.torchLens.material.emissiveIntensity = G.torchOn ? 3 : 0;
}

// ---------- everyone else ----------
const VIS_D = 70;
function updateWorld(dt) {
  const S = G.shift; if (!S) return;
  if (G.state === 'play') {
    S.t += dt;
    // new calls
    const open = G.calls.filter(c => c.status === 'open').length;
    if (S.opened < S.plan.calls && open < S.plan.simul) {
      S.nextCall -= dt;
      if (S.nextCall <= 0 && !radioBusy()) { openCall(); S.nextCall = open + 1 < S.plan.simul ? rnd(50, 80) : rnd(10, 18); }
    } else if (open === 0 && S.opened < S.plan.calls) S.nextCall = Math.min(S.nextCall, rnd(10, 18));
    // calls: timers and radio updates
    for (const c of G.calls) {
      if (c.status !== 'open') continue;
      const r = c.robber, st = r.st;
      const held = ['down', 'surrender', 'cuffing', 'falling', 'getup'].includes(st);
      if (!held) c.t -= dt;
      if (c.witness > 0) c.witness -= dt;
      if (c.t <= 0 && !held) {
        closeCall(c, 'escape');
        if (r.visible && dist2(r.pos, P.pos) < 40) { r.st = 'escaping'; } else deactivate(r);
        continue;
      }
      c.updT -= dt;
      if (c.updT <= 0 && !radioBusy()) {
        c.updT = rnd(34, 46);
        if (dist2(r.pos, P.pos) > 22 && st !== 'surrender') {
          c.report = { x: r.pos.x + rnd(-10, 10), z: r.pos.z + rnd(-10, 10) };
          const w = where(c);
          dispatch(['d_update', ...w.ids], `Update. Witness has the suspect ${w.text}`);
        }
      }
    }
    if (S.opened >= S.plan.calls && G.calls.every(c => c.status !== 'open') && !G.transport.length && !S.ended) { S.ended = true; later(endShift, 3.5); }
    // keep the street populated around you
    const nCiv = civs.filter(c => c.active).length;
    if (nCiv < S.plan.civs) spawnCiv(nCiv < 2 && S.t < 2);
  }
  // people
  for (const r of robbers) {
    if (!r.active) continue;
    let cmd;
    if (['getup', 'custody', 'escort', 'gone'].includes(r.st)) cmd = prisoner(r, dt);
    else if (r.st === 'falling') {
      if (!r.act || r.act !== 'Death_D') r.play('Death_D', { hold: true, fade: 0.12, rate: 1.1 });
      // the momentum of the run carries them forward as they go down
      r.fallV = damp(r.fallV, 0, 3.2, dt);
      r.pos.x += Math.sin(r.fallDir) * r.fallV * dt; r.pos.z += Math.cos(r.fallDir) * r.fallV * dt;
      r.yaw = dampAngle(r.yaw, r.fallFace, 10, dt); r.speed = 0;
      if (r.actDone('Death_D')) { r.st = 'down'; r.downT = 0; }
      cmd = { a: null };
    } else if (r.st === 'down') { r.downT += dt; cmd = { a: null }; }
    else if (r.st === 'cuffing') cmd = { a: null };
    else if (r.st === 'escaping') { cmd = { a: toward(P.pos, r.pos), speed: r.vr * 0.95 }; if (dist2(r.pos, P.pos) > 60) deactivate(r); }
    else cmd = robberThink(r, dt);
    stepPerson(r, dt, cmd);
  }
  for (const c of civs) {
    if (!c.active) continue;
    if (dist2(c.pos, P.pos) > 85 && c.st !== 'detained') { deactivate(c); continue; }
    const cmd = c.st === 'cuffing' ? { a: null } : civThink(c, dt);
    stepPerson(c, dt, cmd);
  }
  separate();
  // bags left behind, far away, are collected by someone else
  for (let i = bags.length - 1; i >= 0; i--) if (dist2(bags[i].mesh.position, P.pos) > 90) { bags[i].mesh.visible = false; bags.splice(i, 1); }
  car.update(dt, P.pos);
}
function stepPerson(p, dt, cmd) {
  const d = dist2(p.pos, P.pos);
  const vis = d < VIS_D;
  p.setVisible(vis); p.blob.visible = vis;
  if (vis) {
    p.update(dt, cmd);
    p.blob.position.set(p.pos.x, 0.0012, p.pos.z);
    p.blob.material.opacity = p.st === 'down' || p.st === 'falling' ? 0.5 : 0.9;
  } else {
    // out of sight: just move (no animation work)
    if (cmd.a != null) { p.yaw = dampAngle(p.yaw, cmd.a, 4, dt); p.speed = damp(p.speed, cmd.speed || 0, 3, dt); } else p.speed = damp(p.speed, 0, 4, dt);
    p.pos.x += Math.sin(p.yaw) * p.speed * dt; p.pos.z += Math.cos(p.yaw) * p.speed * dt;
    p.pivot.rotation.set(0, p.yaw, 0);
    p.phase = (p.phase + dt) % 1;
  }
  if (p.bag && p.bag.userData.held) { if (p.role === 'civ' && !p.hasBag) p.bag.visible = false; else { hangBag(p, dt); p.bag.visible = vis; } }
  if (p.cuffs) { if (vis) placeCuffs(p.cuffs, p); p.cuffs.visible = vis; }
}
// nobody walks through anybody (people on the ground and the pair in a cuffing are left alone)
function separate() {
  const list = [P, ...robbers.filter(r => r.active && r.visible), ...civs.filter(c => c.active && c.visible)];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (G.seq && (G.seq.p === a || G.seq.p === b) && (a === P || b === P)) continue;
    if (['down', 'falling', 'cuffing', 'gone'].includes(a.st) || ['down', 'falling', 'cuffing', 'gone'].includes(b.st)) continue;
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), R = 0.62;
    if (d < R && d > 1e-4) {
      const push = (R - d) / d * 0.5;
      const wa = a === P ? 0.35 : 0.5, wb = b === P ? 0.35 : 0.5;
      a.pos.x -= dx * push * wa * 2; a.pos.z -= dz * push * wa * 2;
      b.pos.x += dx * push * wb * 2; b.pos.z += dz * push * wb * 2;
    }
  }
  // the car is solid too
  if (car.busy) for (const p of list) {
    const l = new THREE.Vector3(p.pos.x - car.pos.x, 0, p.pos.z - car.pos.z);
    const f = Math.sin(car.yaw) * l.x + Math.cos(car.yaw) * l.z, s = Math.cos(car.yaw) * l.x - Math.sin(car.yaw) * l.z;
    const hx = 1.0, hz = 2.55;
    if (Math.abs(s) < hx && Math.abs(f) < hz && p.st !== 'escort' && p.st !== 'gone') {
      const ps = hx - Math.abs(s), pf = hz - Math.abs(f);
      if (ps < pf) { const k = Math.sign(s) * ps; p.pos.x += Math.cos(car.yaw) * k; p.pos.z -= Math.sin(car.yaw) * k; }
      else { const k = Math.sign(f) * pf; p.pos.x += Math.sin(car.yaw) * k; p.pos.z += Math.cos(car.yaw) * k; }
    }
  }
}

// ---------- camera ----------
const camPos = new THREE.Vector3(), look = new THREE.Vector3();
let camInit = false;
function updateCamera(dt) {
  const tgt = new THREE.Vector3(P ? P.pos.x : 0, 1.32 - (P ? P.sneakW * 0.18 - P.jump.y * 0.45 : 0), P ? P.pos.z : 0);
  if (G.seq && G.seq.k === 'cuff' && G.seq.prone) tgt.y -= 0.35 * smooth(0, 0.6, G.seq.t);
  if (!camInit) { G.camTarget.copy(tgt); camInit = true; }
  G.camTarget.x = damp(G.camTarget.x, tgt.x, 5, dt); G.camTarget.z = damp(G.camTarget.z, tgt.z, 5, dt); G.camTarget.y = damp(G.camTarget.y, tgt.y, 3, dt);
  if (G.state === 'title') G.camYaw += dt * 0.08;
  else if (P && G.t - G.lastDrag > 1.6 && P.speed > 0.3) {
    const away = Math.abs(wrapPi(P.yaw - (G.camYaw + Math.PI)));
    G.camYaw = dampAngle(G.camYaw, P.yaw + Math.PI, 0.55 * smooth(0.3, 2, P.speed) * smooth(0.7, 0.25, away), dt);
  }
  const t = G.t, sh = save.shake ? 1 : 0;
  const sway = sh * (0.006 + (P ? P.speed : 0) * 0.0016);
  const yaw = G.camYaw + Math.sin(t * 0.37) * sway + Math.sin(t * 0.91 + 1) * sway * 0.5;
  const pitch = G.camPitch + Math.sin(t * 0.53 + 2) * sway * 0.6;
  const dist = G.camDist * (G.state === 'title' ? 1.0 : 1);
  camPos.set(G.camTarget.x + Math.sin(yaw) * Math.cos(pitch) * dist, G.camTarget.y + Math.sin(pitch) * dist, G.camTarget.z + Math.cos(yaw) * Math.cos(pitch) * dist);
  camPos.y = Math.max(camPos.y, 0.25);
  camera.position.copy(camPos);
  look.copy(G.camTarget); look.y -= 0.12;
  camera.lookAt(look);
  const px = P ? P.pos.x : 0, pz = P ? P.pos.z : 0;
  rig.position.set(px, 0, pz);
  rig.rotation.y = Math.atan2(camPos.x - px, camPos.z - pz);
  floorGroup.position.set(Math.round(px / TILE) * TILE, 0, Math.round(pz / TILE) * TILE);
  if (mirror) mirror.position.set(px - floorGroup.position.x, -0.0005, pz - floorGroup.position.z);
  SND.listener(camPos.x, camPos.y, camPos.z, yaw);
}

// ---------- HUD ----------
const compass = $('compass');
const cctx = compass.getContext('2d');
function drawCompass() {
  const W = compass.width, H = compass.height, dpr = W / 560;
  cctx.clearRect(0, 0, W, H);
  const heading = wrapPi(-G.camYaw);          // where the camera looks, as a bearing
  const span = Math.PI * 0.75, px = a => W / 2 + wrapPi(a - heading) / span * W;
  const g = cctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.15, 'rgba(0,0,0,0.35)'); g.addColorStop(0.85, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  cctx.fillStyle = g; cctx.fillRect(0, 0, W, H);
  cctx.textAlign = 'center'; cctx.textBaseline = 'middle';
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2, x = px(a);
    if (Math.abs(wrapPi(a - heading)) > span / 2) continue;
    const major = i % 3 === 0, fade = 1 - Math.abs(x - W / 2) / (W / 2);
    cctx.globalAlpha = 0.25 + fade * 0.75;
    cctx.fillStyle = '#d9d4cc'; cctx.fillRect(x - dpr * 0.5, H * 0.62, dpr, major ? H * 0.22 : H * 0.12);
    if (major) { cctx.font = `${i % 6 === 0 ? 600 : 400} ${11 * dpr}px -apple-system, Helvetica`; cctx.fillText(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][i / 3], x, H * 0.38); }
  }
  cctx.globalAlpha = 1;
  // calls: where the last report puts them
  for (const c of G.calls) {
    if (c.status !== 'open') continue;
    const dx = c.report.x - P.pos.x, dz = c.report.z - P.pos.z, a = bearing(dx, dz), x = clamp(px(a), 10 * dpr, W - 10 * dpr);
    const d = Math.hypot(dx, dz);
    cctx.fillStyle = c.witness > 0 ? '#ffd27a' : '#ff5a4a';
    cctx.beginPath(); cctx.moveTo(x, H * 0.95); cctx.lineTo(x - 5 * dpr, H * 0.72); cctx.lineTo(x + 5 * dpr, H * 0.72); cctx.fill();
    cctx.font = `500 ${9 * dpr}px -apple-system, Helvetica`; cctx.fillText(d < 25 ? 'NEAR' : `~${Math.round(d / 10) * 10}m`, x, H * 0.12);
  }
  if (car.busy) { const a = bearing(car.pos.x - P.pos.x, car.pos.z - P.pos.z), x = px(a); if (Math.abs(wrapPi(a - heading)) < span / 2) { cctx.fillStyle = '#6fa0ff'; cctx.fillRect(x - 4 * dpr, H * 0.74, 8 * dpr, 4 * dpr); } }
  cctx.fillStyle = '#fff'; cctx.fillRect(W / 2 - dpr, H * 0.55, 2 * dpr, H * 0.4);
}
let hudT = 0;
function hud(dt) {
  if (capT > 0) { capT -= dt; if (capT <= 0) $('caption').classList.remove('show'); }
  hudT -= dt; if (hudT > 0) return; hudT = 0.1;
  const st = $('stamina');
  st.style.opacity = G.stamina < 0.995 ? 1 : 0; st.firstElementChild.style.width = (G.stamina * 100) + '%'; st.classList.toggle('winded', G.winded);
  if (G.shift) {
    const S = G.shift;
    $('shiftinfo').innerHTML = `<div><b>SHIFT ${S.n}</b> · ${S.done}/${S.plan.calls} calls</div><div><b>${S.arrests}</b> arrests · <b>${S.points}</b> pts</div><div class="rank">${rankOf(save.points)}</div>`;
    const html = G.calls.filter(c => c.status === 'open' || (c.closedShow = (c.closedShow ?? 4) - 0.1) > 0).map(c => {
      const r = c.robber, st = c.status;
      const tag = st === 'arrest' ? '<span class="tag good">IN CUSTODY</span>' : st === 'escape' ? '<span class="tag bad">GOT AWAY</span>'
        : ['surrender', 'down', 'cuffing', 'falling'].includes(r.st) ? '<span class="tag warn">DETAINED</span>' : r.st === 'flee' ? '<span class="tag bad">RUNNING</span>' : c.seenEver ? '<span class="tag">SEEN</span>' : '<span class="tag">AT LARGE</span>';
      const sw = (col, hex) => `<i class="sw" style="background:#${hex.toString(16).padStart(6, '0')}"></i>${col}`;
      return `<div class="call ${st}"><div class="h">CALL ${c.id} · ${CALL_KIND[c.kind]} ${tag}</div>
        <div class="d">${c.sex === 'male' ? 'Male' : 'Female'} · ${sw(c.hat, HAT_COLORS[c.hat])} beanie · ${sw(c.bagc === 'tan' ? 'brown' : c.bagc, BAG_COLORS[c.bagc])} bag</div>
        ${st === 'open' ? `<div class="t ${c.t < 45 ? 'low' : ''}">${fmtTime(c.t)}</div>` : ''}</div>`;
    }).join('');
    $('calls').innerHTML = html || (G.state === 'play' ? '<div class="call idle"><div class="h">PATROL</div><div class="d">Waiting for a call…</div></div>' : '');
  }
  const ctx = G.state === 'play' ? context() : null;
  const pr = $('prompt');
  if (ctx) { pr.innerHTML = `<kbd>E</kbd> ${ctx.label}`; pr.classList.add('show'); } else pr.classList.remove('show');
}

// ---------- states ----------
function begin() {
  if (G.state !== 'title') return;
  SND.init(); SND.setMusic(save.music); SND.setSfx(save.sfx); SND.start();
  document.body.classList.add('playing');
  $('title').classList.add('gone');
  setTimeout(() => $('help').classList.add('fade'), 14000);
  startShift();
}
function endShift() {
  const S = G.shift; if (!S || G.state !== 'play') return;
  dispatch(['d_endshift'], 'That is end of shift, officer. Head back to the station.');
  later(() => {
    G.state = 'summary'; keys.clear();
    const stars = Math.max(1, Math.min(5, 1 + S.arrests * 2 - S.escapes - S.wrong + (S.bags > 1 ? 1 : 0) - Math.max(0, S.plan.calls - 2)));
    save.time += S.t; save.best = Math.max(save.best, S.points);
    const nr = nextRank(save.points);
    $('summary').innerHTML = `<div class="panel wide"><div class="small">END OF SHIFT ${S.n}</div><h2>${'★'.repeat(stars)}<span class="dim">${'★'.repeat(5 - stars)}</span></h2>
      <table><tr><td>Arrests</td><td>${S.arrests}</td></tr><tr><td>Got away</td><td>${S.escapes}</td></tr><tr><td>Wrong person stopped</td><td>${S.wrong}</td></tr><tr><td>Evidence bags</td><td>${S.bags}</td></tr><tr><td>Time on shift</td><td>${fmtTime(S.t)}</td></tr><tr class="tot"><td>Points</td><td>${S.points}</td></tr></table>
      <div class="small">${rankOf(save.points)} · ${save.points} career points${nr ? ` · ${nr[0] - save.points} to ${nr[1]}` : ''}</div>
      <button id="next">Next shift</button></div>`;
    $('summary').classList.add('show');
    $('next').onclick = nextShift;
    save.shift++; writeSave(true);
    SND.setTension(0);
    if (AUTO) later(nextShift, 3);
  }, 3.5);
}
function nextShift() {
  if (G.state !== 'summary') return;
  $('summary').classList.remove('show');
  startShift();
}
function togglePause() {
  if (G.state === 'play' || G.state === 'brief') { G.prevState = G.state; G.state = 'pause'; keys.clear(); $('pause').classList.add('show'); SND.pause(true); writeSave(); }
  else if (G.state === 'pause') { G.state = G.prevState || 'play'; $('pause').classList.remove('show'); SND.pause(false); }
}
$('title').addEventListener('click', begin);
$('resume').addEventListener('click', togglePause);
function syncSettings() { $('vmusic').value = save.music; $('vsfx').value = save.sfx; $('vq').value = save.quality; $('vshake').checked = save.shake; }
$('vmusic').addEventListener('input', e => { save.music = +e.target.value; SND.setMusic(save.music); writeSave(); });
$('vsfx').addEventListener('input', e => { save.sfx = +e.target.value; SND.setSfx(save.sfx); writeSave(); });
$('vq').addEventListener('change', e => { save.quality = +e.target.value; buildComposer(); buildMirror(); writeSave(); });
$('vshake').addEventListener('change', e => { save.shake = e.target.checked; writeSave(); });
$('reset').addEventListener('click', () => { if (confirm('Reset your career (rank, points and shift)?')) { for (const k of ['shift', 'points', 'arrests', 'escapes', 'wrong', 'bags', 'time', 'best']) save[k] = 0; save.shift = 1; writeSave(); location.reload(); } });

// ---------- loop ----------
let dtS = 1 / 60;
function step(dt) {
  if (G.state === 'pause') return;
  G.t += dt;
  runTimers();
  if (G.state === 'play' || G.state === 'brief') {
    G.saveT += dt;
    if (G.saveT >= 30) { G.saveT = 0; writeSave(true); }
    if (G.useReq) { G.useReq = false; if (G.state === 'play') use(); }
    if (G.shoutReq) { G.shoutReq = false; if (G.state === 'play') shout(); }
    if (G.radioReq) {
      G.radioReq = false;
      const c = G.calls.find(k => k.status === 'open');
      if (c && !radioBusy()) { const d = describe(c), w = where(c); SND.keyUp(); dispatch([...d.ids, 'd_lastseen', ...w.ids], `${d.text} Last seen ${w.text}`); }
    }
  } else { G.useReq = G.shoutReq = G.radioReq = false; }
  runSeq(dt);
  updateOfficer(dt);
  updateWorld(dt);
  updateCamera(dt);
  // music follows the chase: someone running near you, or you running after someone
  const chase = robbers.some(r => r.active && (r.st === 'flee' || r.st === 'alert') && dist2(r.pos, P.pos) < 45);
  SND.setTension(chase ? 1 : G.calls.some(c => c.status === 'open') ? 0.12 : 0);
  // the car's lights wash the screen edges when it's close
  const cd = car.busy ? dist2(car.pos, P.pos) : 99, ck = clamp(1 - cd / 18, 0, 1) * 0.06;
  film.uniforms.flash.value.set(car.redL.intensity / 55 * ck, 0, car.blueL.intensity / 70 * ck);
  film.uniforms.time.value = G.t;
  drawCompass();
  hud(dt);
  if (DBG) { let d = $('dbg'); if (!d) { d = document.createElement('div'); d.id = 'dbg'; d.style.cssText = 'position:fixed;top:60px;left:10px;color:#0f0;font:12px monospace;z-index:9;white-space:pre'; document.body.appendChild(d); } d.textContent = SND.debugInfo() + ` | fps ${(1 / dtS).toFixed(0)} pr ${renderer.getPixelRatio().toFixed(2)} calls ${G.calls.map(c => c.status + ':' + c.robber.st + ':' + dist2(c.robber.pos, P.pos).toFixed(0)).join(' ')}`; }
}
function render() { composer.render(); }
let perfT = 0, perfN = 0, perfSum = 0;
function perf(dt) {
  if (G.state === 'pause' || dt > 0.09 || Q.has('noadapt')) return;
  perfSum += dt; perfN++; perfT += dt;
  if (perfT < 2.5) return;
  const avg = perfSum / perfN; perfT = perfSum = perfN = 0;
  const pr = renderer.getPixelRatio();
  if (avg > 1 / 40 && pr > 1) { renderer.setPixelRatio(Math.max(1, pr - 0.25)); resize(); }
}
let last = performance.now();
function frame(now) {
  if (TIMER) setTimeout(() => frame(performance.now()), 16); else requestAnimationFrame(frame);
  let dt = clamp((now - last) / 1000, 0, 0.1); last = now;
  dtS = lerp(dtS, dt, 0.2);
  const use = Math.min(dtS, 1 / 30);
  if (G.state !== 'loading' && !MANUAL) { step(use); render(); perf(dt); }
}
const TIMER = Q.has('timerloop');
window.POLICE = { G, keys, save, step, render, get composer() { return composer; }, camera, renderer, scene, get P() { return P; }, robbers, civs, bags, get car() { return car; }, begin, SND, openCall, surrender, tackle, cuff, context, KINDS, torch };

buildComposer(); buildMirror(); syncSettings();
load().then(() => {
  G.state = 'title';
  P.place(0, 0, 0); G.camYaw = Math.PI * 0.85;
  $('career').textContent = save.points || save.shift > 1 ? `${rankOf(save.points)} · shift ${save.shift}` : '';
  document.body.classList.add('ready');
  if (AUTO) begin();
  if (TIMER) frame(performance.now()); else requestAnimationFrame(t => { last = t; frame(t); });
}).catch(e => { console.error(e); $('loadtext').textContent = 'Could not load: ' + e.message; });
