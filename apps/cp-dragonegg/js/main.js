// Dragon-Egg — you are a real person (motion-captured, like HUMAN) in a forest valley. Find dragon eggs, carry them
// home without breaking them, hatch them in the nests round your campfire, and raise the dragons that come out.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { retarget, analyse, boneMap } from './rig.js';
import { buildWorld, ZONES, zoneAt, WORLD_R, POND } from './world.js';
import { buildSky, DAY_LEN } from './sky.js';
import { buildGrass } from './grass.js';
import { buildBase, textSprite, MAX_NESTS } from './base.js';
import { RARITY, SPECIES, IMPOSSIBLE_P, rollEgg, rarityOdds, makeEgg, eggTick, makeWildNest, EGG_H } from './species.js';
import { makeDragon, animateDragon, disposeDragon } from './dragon.js';
import { makeFX, PSCALE } from './fx.js';
import * as SND from './audio.js';

const Q = new URLSearchParams(location.search);
const AUTO = Q.has('auto'), MANUAL = Q.has('manual'), FRESH = Q.has('fresh');
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const wrapPi = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const dampAngle = (a, b, k, dt) => a + wrapPi(b - a) * (1 - Math.exp(-k * dt));
const fmt = n => Math.floor(n).toLocaleString('en-US');
const mmss = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const loadStep = (t, p) => { $('loadtext').textContent = t; $('loadbar').style.width = p + '%'; return new Promise(r => setTimeout(r, 30)); };

// ---------- save ----------
const SAVE_KEY = 'dragonegg.save.v1';
const save = (() => { if (FRESH) return {}; try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })();
const D0 = { gold: 0, xp: 0, level: 1, clover: 0, up: {}, treats: 0, potionT: 0, wishT: 0, dragons: [], nests: [], carried: [], dex: {}, stats: { found: 0, broken: 0, hatched: 0, searched: 0, clovers: 0, saves: 0 }, tod: 0.3, day: 1, music: 0.7, sfx: 1, quality: 2, hints: {} };
for (const [k, v] of Object.entries(D0)) if (save[k] === undefined) save[k] = JSON.parse(JSON.stringify(v));
for (const k of ['luck', 'grip', 'basket', 'nest', 'warm', 'boots', 'compass', 'lantern']) save.up[k] ||= 0;
function writeSave(flash) {
  if (FRESH) return;   // test runs never touch the real save
  save.x = G.pos.x; save.z = G.pos.z; save.yaw = G.yaw;
  save.dragons = dragons.map(d => ({ sp: d.sp, lvl: d.lvl, shiny: d.shiny, follow: d.follow, out: !!d.D, t: d.t || 0 }));
  save.nests = nests.map(n => n.egg ? { egg: n.egg, t: n.t, dur: n.dur } : null);
  save.carried = carried.map(e => e.egg);
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { }
  if (flash) { const s = $('saved'); s.classList.remove('show'); void s.offsetWidth; s.classList.add('show'); }
}

// ---------- renderer ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: MANUAL });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.08, 320);
let composer, bloom, film;
const FilmShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, hurt: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, hurt; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){ vec2 c = vUv - 0.5; float r2 = dot(c,c);
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      col *= mix(1.0, 0.55, smoothstep(0.08, 0.6, r2 * 1.5));
      col += (h(vUv * 1000.0 + fract(time) * 91.7) - 0.5) * 0.02;
      gl_FragColor = vec4(col, 1.0); }`,
};
function buildComposer() {
  const q = save.quality;
  const pr = Math.min(devicePixelRatio, [1, 1.25, 1.5, 2][q]);
  renderer.setPixelRatio(pr);
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: q >= 1 && pr < 1.6 && !Q.has('nomsaa') ? 4 : 0 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 0.88);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  film = new ShaderPass(FilmShader); composer.addPass(film);
  if (sky) sky.sun.shadow.mapSize.set(q >= 2 ? 2048 : 1024, q >= 2 ? 2048 : 1024), sky.sun.shadow.map?.dispose(), sky.sun.shadow.map = null;
  if (grass) grass.setCount([20000, 40000, 70000, 70000][q]);
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  PSCALE.value = h * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
}
addEventListener('resize', resize);

// ---------- state ----------
const G = {
  state: 'loading', t: 0,
  pos: new THREE.Vector3(save.x ?? 2.5, 0, save.z ?? 3.5), yaw: save.yaw ?? 0.6, ground: 0,
  speed: 0, turnRate: 0, lean: 0, pitchLean: 0, phase: 0, stamina: 1, winded: false, exertion: 0,
  camYaw: (save.yaw ?? 0.6) + Math.PI, camPitch: 0.28, camDist: 5.2, camTarget: new THREE.Vector3(), lastDrag: -99,
  look: 0, glance: 0, glanceT: 4, blinkT: 2, blink: 0, saveT: 0, zone: 0, lastZone: -1,
  jump: { st: 'ground', t: 0, y: 0, vy: 0, vy0: 3, impact: 0, w: 0, wS: 0, wA: 0, wL: 0, clipS: 0, clipL: 0, runAt: 0 }, jumpReq: false,
  act: null, carryW: 0, wallT: 0, inWater: 0, bumpT: 0, hint: null, modal: null,
};
const keys = new Set();
let H = null, world, sky, grass, base, fx;
const nests = [], dragons = [], wildEggs = [], clovers = [], carried = [];

// ---------- the human (same model + motion capture as HUMAN, dressed for the woods) ----------
const loader = new GLTFLoader();
const loadGLB = url => new Promise((res, rej) => loader.load(url, res, undefined, rej));
// re-dye the wedding suit: keep the cloth's light and dark detail, swap the colours
function redye(mat, dark, light, lo = 0.25, hi = 0.75) {
  const img = mat.map && mat.map.image; if (!img) return;
  const w = img.width, h = img.height, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, w, h), a = d.data;
  let sum = 0; for (let i = 0; i < a.length; i += 4) sum += a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11;
  const mean = sum / (a.length / 4) / 255;
  const A = new THREE.Color(dark), B = new THREE.Color(light);
  for (let i = 0; i < a.length; i += 4) {
    const L = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) / 255, k = L / Math.max(0.05, mean);
    const t = smooth(lo, hi, L);
    a[i] = clamp(lerp(A.r, B.r, t) * k * 255 * 1.6, 0, 255); a[i + 1] = clamp(lerp(A.g, B.g, t) * k * 255 * 1.6, 0, 255); a[i + 2] = clamp(lerp(A.b, B.b, t) * k * 255 * 1.6, 0, 255);
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.flipY = mat.map.flipY; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  mat.map = t; mat.needsUpdate = true;
}
async function loadHuman() {
  const [body, motion, moves] = await Promise.all([loadGLB('models/human.glb'), loadGLB('models/motion.glb'), loadGLB('models/human-base-animations.glb')]);
  const root = body.scene;
  const morphs = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    const m = o.material; if (m && m.map) m.map.anisotropy = 8;
    if (o.morphTargetDictionary) morphs.push(o);
    const n = m && m.name;
    // field clothes: olive waxed jacket over a cream shirt, canvas trousers, leather boots, a felt ranger hat
    if (n === 'Wolf3D_Outfit_Top') redye(m, 0x2c3518, 0x9a8c72, 0.3, 0.8);
    if (n === 'Wolf3D_Outfit_Bottom') redye(m, 0x3a3020, 0x7a6a4a, 0.2, 0.8);
    if (n === 'Wolf3D_Outfit_Footwear') { redye(m, 0x1e140c, 0x5a3a22, 0.2, 0.7); m.roughness = 0.55; }
    if (n === 'Wolf3D_Headwear') redye(m, 0x3a2a18, 0x8a6a42, 0.15, 0.7);
  });
  const B = boneMap(root);
  root.updateMatrixWorld(true);
  const restFootY = B.LeftFoot.getWorldPosition(new THREE.Vector3()).y;
  const want = ['idle', 'walk', 'run', 'sneak_pose'];
  const clips = retarget(motion.scene, motion.animations.filter(a => want.includes(a.name)), root);
  const info = {};
  for (const n of ['idle', 'walk', 'run']) {
    info[n] = analyse(root, clips[n], restFootY);
    const tr = clips[n].tracks.find(t => t.name.endsWith('.position'));
    for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= info[n].floorErr;
    const x0 = tr.values[0], z0 = tr.values[2];
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; }
  }
  const jw = ['Idle_A', 'Jump_Start', 'Jump_air', 'Jump_Land', 'Walk_Carry', 'PickUp_Table', 'Interact', 'Yes', 'Farm_PlantSeed', 'Idle_ShakeOff', 'Hit_Chest'];
  const jc = retarget(moves.scene, moves.animations.filter(a => jw.includes(a.name)), root);
  {
    const ref = clips.idle.tracks.find(t => t.name.endsWith('.position')).values;
    const ja = analyse(root, jc.Idle_A, restFootY);
    const iv = jc.Idle_A.tracks.find(t => t.name.endsWith('.position')).values;
    const dx = ref[0] - iv[0], dy = -ja.floorErr, dz = ref[2] - iv[2];
    for (const n of jw) {
      if (!jc[n]) { console.warn('missing clip', n); continue; }
      const tr = jc[n].tracks.find(t => t.name.endsWith('.position'));
      for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] += dx; tr.values[i + 1] += dy; tr.values[i + 2] += dz; }
    }
  }
  const sneak = THREE.AnimationUtils.makeClipAdditive(THREE.AnimationUtils.subclip(clips.sneak_pose, 'sneak', 2, 3, 30));
  sneak.tracks = sneak.tracks.filter(t => !t.name.endsWith('.position'));
  const pivot = new THREE.Group(); pivot.add(root); scene.add(pivot);
  const mixer = new THREE.AnimationMixer(root);
  const A = {};
  for (const [n, c] of [['idle', clips.idle], ['walk', clips.walk], ['run', clips.run]]) { A[n] = mixer.clipAction(c); A[n].play(); A[n].setEffectiveWeight(n === 'idle' ? 1 : 0); }
  for (const [n, c] of [['jStart', jc.Jump_Start], ['jAir', jc.Jump_air], ['jLand', jc.Jump_Land]]) { A[n] = mixer.clipAction(c); A[n].play(); A[n].setEffectiveWeight(0); }
  // one-shot full-body moves
  const ONE = { pick: 'PickUp_Table', search: 'Interact', yes: 'Yes', plant: 'Farm_PlantSeed', shake: 'Idle_ShakeOff', hit: 'Hit_Chest' };
  for (const [n, c] of Object.entries(ONE)) if (jc[c]) { A[n] = mixer.clipAction(jc[c]); A[n].play(); A[n].setEffectiveWeight(0); }
  { const a = mixer.clipAction(sneak); a.blendMode = THREE.AdditiveAnimationBlendMode; a.play(); a.setEffectiveWeight(0); A.sneak = a; }
  mixer.timeScale = 0;
  // the carry pose: arm tracks of Walk_Carry, laid over whatever the legs are doing
  const carryTracks = [];
  if (jc.Walk_Carry) for (const tr of jc.Walk_Carry.tracks) {
    if (!tr.name.endsWith('.quaternion')) continue;
    const bn = tr.name.split('.')[0], b = root.getObjectByName(bn); if (!b) continue;
    const key = Object.keys(B).find(k => B[k] === b) || '';
    if (/Shoulder|Arm|ForeArm|Hand/.test(key)) carryTracks.push({ bone: b, interp: tr.createInterpolant(), arm: true });
  }
  const findMorph = names => { for (const m of morphs) for (const n of names) if (n in m.morphTargetDictionary) return true; return false; };
  H = { root, pivot, mixer, A, B, info, morphs, ONE, carryTracks, carryDur: jc.Walk_Carry ? jc.Walk_Carry.duration : 1, durs: {}, jumpDur: { land: jc.Jump_Land.duration }, hasBlink: findMorph(['eyeBlinkLeft', 'eyesClosed']), idleT: 0 };
  for (const n of Object.keys(ONE)) if (A[n]) H.durs[n] = A[n].getClip().duration;
  H.vw = info.walk.speed; H.vr = info.run.speed;
  H.offW = info.walk.strike / info.walk.duration; H.offR = info.run.strike / info.run.duration;
  console.log('rig', JSON.stringify({ walk: H.vw.toFixed(2), run: H.vr.toFixed(2), durs: H.durs }));
  // a wicker egg basket on his back and a lantern on his belt
  const wick = new THREE.MeshStandardMaterial({ map: base ? undefined : undefined, color: 0x9a7444, roughness: 0.95 });
  const basket = new THREE.Group();
  const bk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.36, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 1, side: THREE.DoubleSide, bumpScale: 2 }));
  { // woven look
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#8a6a3a'; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 16) { g.fillStyle = (x / 16 + y / 8) % 2 ? '#c8a466' : '#a2844a'; g.fillRect(x + ((y / 8) % 2) * 8, y, 14, 7); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); t.colorSpace = THREE.SRGBColorSpace; bk.material.map = t;
  }
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.12, 14).rotateX(Math.PI / 2), wick); bottom.position.y = -0.18;
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 6, 20, Math.PI), new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.7 }));
  strap.rotation.y = Math.PI / 2; strap.position.set(0, 0.05, 0.12);
  basket.add(bk, bottom, strap);
  basket.position.set(0, 0.0, -0.2); basket.rotation.x = 0.12;
  basket.traverse(o => { if (o.isMesh) o.castShadow = true; });
  B.Spine2.add(basket);
  // the basket hangs in the spine's frame: undo the bone's scale/rotation so it sits upright on the back
  basket.userData.fix = true;
  H.basket = basket; H.basketSlots = [new THREE.Vector3(-0.06, 0.06, 0.03), new THREE.Vector3(0.07, 0.04, -0.02), new THREE.Vector3(0.0, 0.1, -0.06)];
  const lantern = new THREE.Group();
  const lglass = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffa040, emissiveIntensity: 0, transparent: true, opacity: 0.9 }));
  const lcap = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.05, 8), new THREE.MeshStandardMaterial({ color: 0x2a2420, metalness: 0.6, roughness: 0.4 })); lcap.position.y = 0.085;
  lantern.add(lglass, lcap); lantern.visible = false;
  const llight = new THREE.PointLight(0xffb060, 0, 14, 1.5); llight.position.y = 0; lantern.add(llight);
  scene.add(lantern);
  H.lantern = lantern; H.lanternGlass = lglass; H.lanternLight = llight;
}

// ---------- input ----------
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
addEventListener('keydown', e => {
  if (e.metaKey) return;
  if (G.state === 'title') { if (e.code === 'Enter' || e.code === 'Space') begin(); return; }
  if (e.code === 'Tab') { e.preventDefault(); if (G.state === 'play' || G.modal === 'dexm') toggleModal('dexm'); return; }
  if (G.modal) { if (e.code === 'Escape' || e.code === 'KeyP' || (e.code === 'KeyE' && G.modal !== 'pause')) { if (G.modal === 'pause') togglePause(); else closeModal(); } return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); e.preventDefault(); return; }
  if (G.state !== 'play') return;
  keys.add(e.code);
  if (e.code === 'Space' && !e.repeat) G.jumpReq = true;
  if (e.code === 'KeyE' && !e.repeat) interact();
  if (e.code === 'KeyQ' && !e.repeat) setEggDown();
  if (e.code === 'KeyF' && !e.repeat) whistle();
  if (e.code === 'KeyM' && !e.repeat) { save.music = save.music > 0 ? 0 : 0.7; SND.setMusic(save.music); syncSettings(); }
  if (e.code === 'KeyV' && !e.repeat) { G.camYaw = G.yaw + Math.PI; G.lastDrag = -99; }
  if (MOVE[e.code] || e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
let dragging = false, lastX = 0, lastY = 0;
canvas.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointerup', e => { dragging = false; try { canvas.releasePointerCapture(e.pointerId); } catch { } });
canvas.addEventListener('pointermove', e => {
  if (!dragging || G.state !== 'play') return;
  G.camYaw -= (e.clientX - lastX) * 0.006; G.camPitch = clamp(G.camPitch + (e.clientY - lastY) * 0.004, -0.15, 1.25);
  lastX = e.clientX; lastY = e.clientY; G.lastDrag = G.t;
});
canvas.addEventListener('wheel', e => { G.camDist = clamp(G.camDist * Math.exp(e.deltaY * 0.0012), 1.8, 14); e.preventDefault(); }, { passive: false });

// ---------- numbers that grow ----------
const xpNeed = l => Math.round(60 * Math.pow(l, 1.5));
const zoneOpen = zi => save.level >= ZONES[zi].level;
const nestCount = () => Math.min(MAX_NESTS, 2 + save.up.nest + Math.floor(save.level / 4));
const handsEgg = () => carried[0] || null;
const basketCap = () => save.up.basket;
const bootK = () => 1 + save.up.boots * 0.08;
function luckParts() {
  const p = [['Base', 1], ['Lucky Charm', save.up.luck * 0.12], ['Clovers', save.clover], ['Level', (save.level - 1) * 0.03]];
  let comp = 0; for (const d of dragons) if (d.follow) comp += (SPECIES[d.sp].r + 1) * 0.04 * (1 + d.lvl * 0.1) * (d.shiny ? 2 : 1);
  if (comp) p.push(['Dragon friends', comp]);
  const dx = dexGot(); if (dx) p.push(['Dragondex', dx * 0.004]);
  return p;
}
function luck() {
  let l = luckParts().reduce((a, [, v]) => a + v, 0);
  if (save.potionT > 0) l *= 2;
  if (save.wishT > 0) l *= 1.5;
  if (sky && sky.state.night > 0.6) l *= 1.25;
  return l;
}
function addXP(n, why) {
  save.xp += Math.round(n);
  while (save.xp >= xpNeed(save.level)) {
    save.xp -= xpNeed(save.level); save.level++;
    const reward = 20 * save.level; save.gold += reward;
    toast(`LEVEL ${save.level}!  +${reward} gold · luck up`, true);
    SND.levelUp(); fx.ring(G.pos.clone().setY(G.ground + 0.2), 0xffe080, 60, 4); fx.sparkle(G.pos.clone().setY(G.ground + 1), 0xffe080, 50, 1.5, 2.5);
    if (!G.act && !carried.length) startAct('yes');
    const prevN = Math.min(MAX_NESTS, 2 + save.up.nest + Math.floor((save.level - 1) / 4));
    if (nestCount() > prevN) setTimeout(() => toast('A new nest is ready at your camp'), 1600);
    for (const w of world.walls) if (!w.open && zoneOpen(w.zone)) setTimeout(() => toast(`The thornwall to ${ZONES[w.zone].name} is opening!`, true), 2400);
  }
}

// ---------- toasts / prompts / modals ----------
function toast(msg, big) {
  const d = document.createElement('div'); d.className = 'toast' + (big ? ' big' : ''); d.textContent = msg;
  $('toasts').appendChild(d); setTimeout(() => d.remove(), 4300);
  while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
}
function hintOnce(k, msg) { if (save.hints[k]) return; save.hints[k] = 1; toast(msg); }
function toggleModal(id) { if (G.modal === id) closeModal(); else openModal(id); }
function openModal(id) {
  if (G.modal) $(G.modal).classList.remove('show');
  G.modal = id; keys.clear(); $(id).classList.add('show');
  if (id === 'shop') renderShop(); if (id === 'dexm') renderDex();
  SND.click();
}
function closeModal() { if (!G.modal) return; $(G.modal).classList.remove('show'); G.modal = null; SND.click(); }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeModal));

// ---------- one-shot moves ----------
// { n: clip, t, dur, events: [[time, fn]], speed }
function startAct(n, events = [], speed = 1) {
  if (!H.A[n]) { for (const [, f] of events) f(); return; }
  G.act = { n, t: 0, dur: H.durs[n] / speed, speed, events: events.slice().sort((a, b) => a[0] - b[0]) };
}

// ---------- eggs in the world ----------
function eggLabel(e) { return `${RARITY[e.r].name} egg${e.shiny ? ' ✦' : ''}`; }
function spawnWildEgg(at, egg) {
  const zi = at ? zoneAt(at.x, at.z) : null;
  let spot = at;
  if (!spot) {
    const open = [1, 2, 3, 4].filter(zoneOpen);
    const zz = open[Math.floor(Math.random() * open.length)];
    spot = world.randomSpot(zz);
    if (!spot) return null;
  }
  const z = zoneAt(spot.x, spot.z);
  egg ||= rollEgg(luck(), z);
  const obj = makeEgg(egg);
  const nest = makeWildNest(); obj.add(nest); nest.position.y = -0.05;
  obj.position.set(spot.x, world.height(spot.x, spot.z) + 0.02, spot.z); obj.rotation.y = Math.random() * 6;
  scene.add(obj);
  const w = { egg, obj, x: spot.x, z: spot.z, chimeT: 0, glintT: Math.random() * 4 };
  wildEggs.push(w);
  if (egg.r === 6 && G.state === 'play') toast('Something impossible is shining somewhere in the forest…', true);
  return w;
}
function targetEggs() { return 5 + [1, 2, 3, 4].filter(zoneOpen).length * 3; }
let respawnT = 0;
function manageEggs(dt) {
  respawnT -= dt;
  if (wildEggs.length < targetEggs() && respawnT <= 0) { respawnT = 6 + Math.random() * 10; spawnWildEgg(); }
  const night = sky.state.night;
  for (const w of wildEggs) {
    eggTick(w.obj, G.t, 1 - w.egg.hp / 100);
    w.obj.userData.halo.material.opacity *= 1 + night * 1.6;
    const d = Math.hypot(w.x - G.pos.x, w.z - G.pos.z);
    w.glintT -= dt;
    if (w.glintT <= 0) { w.glintT = 2.5 + Math.random() * 3; if (d < 60) fx.sparkle(new THREE.Vector3(w.x, w.obj.position.y + 0.3, w.z), RARITY[w.egg.r].col, 4 + w.egg.r * 2, 0.25, 0.6, 0.9); }
    w.chimeT -= dt;
    if (d < 16 + w.egg.r * 3 && d > 2.5 && w.chimeT <= 0) { w.chimeT = 9; SND.eggNear(w, w.egg.r); }
  }
}
function removeWild(w) { scene.remove(w.obj); wildEggs.splice(wildEggs.indexOf(w), 1); }

// ---------- carrying ----------
const eggHolder = new THREE.Group(); scene.add(eggHolder);
function addCarried(egg) {
  const obj = makeEgg(egg); obj.userData.halo.visible = false;
  obj.scale.setScalar(0.9);
  scene.add(obj);
  carried.push({ egg, obj });
  if (carried.length > 1) hintOnce('basket', 'Extra eggs ride in your basket — it keeps them a bit safer');
  updateCarryHUD();
}
function dropCarried(i) { const c = carried[i]; scene.remove(c.obj); carried.splice(i, 1); updateCarryHUD(); }
function canCarryMore() { return carried.length < 1 + basketCap(); }
function damageEgg(amount, cause) {
  if (!carried.length || amount <= 0) return;
  const grip = 1 - save.up.grip * 0.12;
  // lucky catch: sometimes you just about save it
  if (amount > 6 && Math.random() < Math.min(0.4, 0.035 * luck())) { save.stats.saves++; toast('Lucky catch!'); SND.luckySave(); return; }
  for (let i = carried.length - 1; i >= 0; i--) {
    const c = carried[i], e = c.egg, k = (i === 0 ? 1 : 0.45) * RARITY[e.r].frag * grip;
    const before = e.hp; e.hp -= amount * k;
    if (e.hp <= 0) { breakEgg(i, cause); continue; }
    if (before - e.hp > 3 && i === 0) { SND.eggCrack(clamp((before - e.hp) / 25, 0.2, 1)); const card = $('carry').firstElementChild; if (card) { card.classList.remove('hurt'); void card.offsetWidth; card.classList.add('hurt'); } }
  }
  if (carried.length && carried[0].egg.hp < 35) hintOnce('cracked', 'That egg is badly cracked — walk gently!');
  updateCarryHUD();
}
function breakEgg(i, cause) {
  const c = carried[i], p = c.obj.position.clone();
  const S = SPECIES[c.egg.sp];
  fx.shellBurst(p, S.egg[0], S.egg[1], 12, 1.4); fx.yolk(p);
  SND.eggBreak();
  dropCarried(i);
  save.stats.broken++;
  toast(`The ${RARITY[c.egg.r].name.toLowerCase()} egg broke${cause ? ' — ' + cause : ''}!`, true);
  if (!G.act) startAct('shake');
  writeSave();
}
function setEggDown() {
  if (!carried.length || G.act || G.jump.st !== 'ground') return;
  const c = carried[0];
  startAct('pick', [[0.42, () => {
    const p = G.pos.clone().add(new THREE.Vector3(Math.sin(G.yaw) * 0.6, 0, Math.cos(G.yaw) * 0.6));
    const egg = c.egg; dropCarried(0);
    spawnWildEgg({ x: p.x, z: p.z }, egg);
    SND.eggPlace();
  }]]);
}
function updateCarryHUD() {
  const el = $('carry'); el.innerHTML = '';
  carried.forEach((c, i) => {
    const e = c.egg, d = document.createElement('div'); d.className = 'ecard' + (i ? ' small' : '');
    const hpc = e.hp > 60 ? '#8be06a' : e.hp > 30 ? '#ffc040' : '#ff5a3a';
    d.innerHTML = i ? `<div class="sm" style="color:${RARITY[e.r].col}">in basket</div><div class="nm" style="font-size:12px">${RARITY[e.r].name}</div><div class="hp"><div style="width:${e.hp}%;background:${hpc}"></div></div>`
      : `<div class="sm">carrying</div><div class="nm" style="color:${RARITY[e.r].col}">${eggLabel(e)}</div><div class="hp"><div style="width:${Math.max(0, e.hp)}%;background:${hpc}"></div></div>`;
    el.appendChild(d);
  });
}
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
function placeCarried(dt) {
  if (!carried.length) return;
  // the first egg rides between the hands, the rest in the basket
  const hand = carried[0];
  H.B.LeftHand.getWorldPosition(tmpV); H.B.RightHand.getWorldPosition(tmpV2);
  tmpV.add(tmpV2).multiplyScalar(0.5);
  const fwd = new THREE.Vector3(Math.sin(G.yaw), 0, Math.cos(G.yaw));
  tmpV.addScaledVector(fwd, 0.05); tmpV.y -= 0.17 * (G.carryW > 0.5 ? 1 : 0.5);
  if (G.act && G.act.n === 'pick' && !G.act.holding) { /* still on the ground */ }
  else { hand.obj.position.copy(tmpV); hand.obj.rotation.set(0, G.yaw, 0); hand.obj.visible = true; }
  for (let i = 1; i < carried.length; i++) {
    const s = H.basketSlots[i - 1];
    H.basket.localToWorld(tmpV2.copy(s).add(new THREE.Vector3(0, -0.1, 0)));
    carried[i].obj.position.copy(tmpV2); carried[i].obj.quaternion.copy(H.basket.getWorldQuaternion(new THREE.Quaternion()));
    carried[i].obj.scale.setScalar(0.62);
  }
  for (const c of carried) eggTick(c.obj, G.t, 1 - c.egg.hp / 100);
}

// ---------- nests at camp ----------
function nestDur(egg) { return RARITY[egg.r].hatch * (egg.hp < 35 ? 1.35 : 1) / (1 + save.up.warm * 0.15); }
function putInNest(n) {
  const c = carried[0]; if (!c) return;
  startAct('plant', [[0.55, () => {
    const egg = c.egg; dropCarried(0);
    n.egg = egg; n.t = 0; n.dur = nestDur(egg); n.hatching = 0;
    showNestEgg(n);
    SND.eggPlace(); fx.sparkle(n.seat.clone().setY(0.6), RARITY[egg.r].col, 20, 0.4, 1);
    addXP(RARITY[egg.r].xp * 0.25);
    toast(`${eggLabel(egg)} is warming in the nest — ${mmss(n.dur)}`);
    hintOnce('nest', 'Eggs hatch on their own. Go find more while you wait!');
    writeSave();
  }]], H.durs.plant > 3 ? 1.6 : 1);
}
function showNestEgg(n) {
  if (n.obj) { n.g.remove(n.obj); n.obj = null; }
  if (!n.egg) return;
  n.obj = makeEgg(n.egg); n.obj.position.y = 0.22; n.g.add(n.obj);
}
function updateNests(dt) {
  const cnt = nestCount();
  if (G.iconCam) for (const n of nests) { n.label.visible = n.lock.visible = false; n.label.userData.set = () => { }; n.lock.userData.set = () => { }; }
  for (const n of nests) {
    const locked = n.i >= cnt;
    n.g.visible = true;
    n.bowl.visible = !locked; n.tufts.visible = !locked;
    n.lock.visible = locked && !G.iconCam; if (locked) n.lock.userData.set(n.i < 2 + 4 ? 'more nests: level up / trader' : 'locked');
    if (locked) { n.label.visible = false; n.heat.intensity = 0; continue; }
    if (!n.egg) { n.label.visible = Math.hypot(n.x - G.pos.x, n.z - G.pos.z) < 12; n.label.userData.set('empty nest', '#b9ab90'); n.heat.intensity = 0; continue; }
    n.label.visible = !G.iconCam;
    if (!n.obj) showNestEgg(n);
    const warm = 1 + (Math.hypot(n.x, n.z) < 9 ? 0.0 : 0);
    if (!n.hatching) {
      n.t += dt * warm;
      n.label.userData.set(`${RARITY[n.egg.r].name} · ${mmss(n.dur - n.t)}`, RARITY[n.egg.r].col);
      n.heat.intensity = 1.6 + Math.sin(G.t * 3 + n.i) * 0.3;
      eggTick(n.obj, G.t, 1 - n.egg.hp / 100);
      // it starts to rock in the last 15 seconds
      const rock = smooth(n.dur - 15, n.dur, n.t);
      n.obj.rotation.z = Math.sin(G.t * 9) * 0.12 * rock * (Math.sin(G.t * 1.7) > 0 ? 1 : 0.2);
      if (n.t >= n.dur) { n.hatching = 0.0001; }
    } else {
      n.hatching += dt;
      n.label.userData.set('hatching!', '#ffd27a');
      n.obj.rotation.z = Math.sin(G.t * 22) * 0.18; n.obj.rotation.x = Math.cos(G.t * 17) * 0.1;
      if (Math.random() < dt * 6) SND.hatchTap(n);
      eggTick(n.obj, G.t, smooth(0, 2.4, n.hatching));
      if (n.hatching > 2.6) hatch(n);
    }
  }
}
function hatch(n) {
  const egg = n.egg, S = SPECIES[egg.sp], p = new THREE.Vector3(n.x, 0.4, n.z);
  fx.shellBurst(p, S.egg[0], S.egg[1], 16, 1.8); fx.sparkle(p, RARITY[egg.r].col, 60 + egg.r * 30, 1.2, 3, 1.6); fx.ring(p, RARITY[egg.r].col, 50, 3);
  SND.hatchPop(n, egg.r);
  n.g.remove(n.obj); n.obj = null; n.egg = null; n.hatching = 0;
  save.stats.hatched++;
  const had = save.dex[egg.sp] && save.dex[egg.sp].hatched;
  save.dex[egg.sp] ||= {}; save.dex[egg.sp].hatched = (save.dex[egg.sp].hatched || 0) + 1; if (egg.shiny) save.dex[egg.sp].shiny = 1;
  let d = dragons.find(x => x.sp === egg.sp && x.shiny === egg.shiny);
  let info;
  if (d) {
    if (d.lvl < 10) { d.lvl++; resizeDragon(d); }
    const bonus = RARITY[egg.r].gold * 25; save.gold += bonus;
    info = `Your ${S.name} grew to level ${d.lvl}!  +${bonus} gold`;
    d.pos.set(n.x + 1, 0, n.z + 1); d.alt = 0;
    showDragon(d);
    addXP(RARITY[egg.r].xp);
  } else {
    d = spawnDragon({ sp: egg.sp, lvl: 1, shiny: egg.shiny, follow: false }, new THREE.Vector3(n.x, 0, n.z));
    d.pop = 0;
    info = `A new dragon for your camp (${dexGot()} of ${SPECIES.length} kinds)! It earns ${RARITY[egg.r].gold * 6 * (egg.shiny ? 3 : 1)} gold a minute.`;
    addXP(RARITY[egg.r].xp * 1.5);
  }
  d.cheer = 2.5;
  SND.chirp(d.pos, 0.7, egg.r);
  // the card
  $('hatchHead').textContent = S.impossible ? 'THE IMPOSSIBLE HAPPENED' : had ? 'ANOTHER ONE HATCHED' : 'A NEW DRAGON HATCHED';
  $('hatchName').textContent = (egg.shiny ? '✦ Shiny ' : '') + S.name;
  $('hatchName').style.color = '#' + new THREE.Color(S.body).lerp(new THREE.Color(0xffffff), 0.35).getHexString();
  $('hatchRar').textContent = S.impossible ? 'Impossible · a 1 in 100,000,000,000,000,000 egg' : RARITY[egg.r].name; $('hatchRar').style.color = RARITY[egg.r].col; $('hatchRar').classList.toggle('imp', !!S.impossible);
  $('hatchInfo').textContent = info;
  if (Math.hypot(n.x - G.pos.x, n.z - G.pos.z) < 18 && !G.modal && G.state === 'play') { openModal('hatch'); if (!G.act && !carried.length) startAct('yes'); }
  else toast(`An egg hatched at camp: ${egg.shiny ? 'shiny ' : ''}${S.name}!`, true);
  writeSave();
}
$('hatchOk').addEventListener('click', closeModal);

// ---------- dragons ----------
// With 256 kinds you can own hundreds of dragons. All of them earn gold, but only CAMP_MAX roam the camp at
// once (the rest rest in the cabin); followers and the newest hatchlings are always out. Call others out from the Dragondex.
const CAMP_MAX = 18;
let outSeq = 0;
const dexGot = () => SPECIES.filter((s, i) => save.dex[i] && save.dex[i].hatched).length;
function spawnDragon(data, at, out = true) {
  const d = { ...data, D: null, pos: at.clone(), t: data.t || 0, yaw: Math.random() * 6, speed: 0, fly: 0, alt: 0, target: null, waitT: 1 + Math.random() * 3, chirpT: 3 + Math.random() * 8, fxT: 1, flyT: 0, wingOut: 0, look: 0, open: 0, cheer: 0, pop: 1 };
  outSeq = Math.max(outSeq, d.t);
  dragons.push(d); resizeDragon(d);
  if (out) showDragon(d);
  return d;
}
function showDragon(d) {
  if (d.D) return;
  d.D = makeDragon(d.sp, d.shiny); scene.add(d.D.root);
  d.tag = textSprite('', { size: 0.2, w: 1024, h: 128, font: '600 60px Georgia, serif' }); d.tag.visible = false; scene.add(d.tag);
  d.t = ++outSeq;
  // too many out: the one that's been out longest without following you goes in to rest
  const out = dragons.filter(x => x.D && !x.follow && x !== d);
  if (out.length + followers().length + 1 > CAMP_MAX) hideDragon(out.reduce((a, b) => (a.t <= b.t ? a : b)));
}
function hideDragon(d) {
  if (!d.D) return;
  scene.remove(d.D.root); disposeDragon(d.D); d.D = null;
  scene.remove(d.tag); d.tag.material.map?.dispose(); d.tag.material.dispose(); d.tag = null;
  d.target = null; d.flyT = 0; d.fly = 0; d.alt = 0;
  d.pos.set(base.cabin.position.x + (Math.random() - 0.5) * 2, 0, base.cabin.position.z + (Math.random() - 0.5) * 2);
}
function resizeDragon(d) { d.scale = (0.62 + d.lvl * 0.075) * (SPECIES[d.sp].impossible ? 1.3 : 1); }
function followers() { return dragons.filter(d => d.follow); }
const MAX_FOLLOW = 3;
function updateDragons(dt) {
  const fl = followers();
  let nearestEgg = null, ned = 40;
  for (const w of wildEggs) { const dd = Math.hypot(w.x - G.pos.x, w.z - G.pos.z); if (dd < ned) { ned = dd; nearestEgg = w; } }
  for (const d of dragons) {
    if (!d.D) continue;
    const S = SPECIES[d.sp];
    let want = null, spd = 0.7;
    if (d.follow) {
      const idx = fl.indexOf(d), a = G.yaw + Math.PI + (idx - (fl.length - 1) / 2) * 0.7;
      const tx = G.pos.x + Math.sin(a) * (1.8 + idx * 0.4), tz = G.pos.z + Math.cos(a) * (1.8 + idx * 0.4);
      const dist = Math.hypot(tx - d.pos.x, tz - d.pos.z);
      // sniffing: a companion leads you a little towards an egg it can smell
      if (nearestEgg && ned < 30 && ned > 4 && idx === 0 && Math.sin(G.t * 0.3) > 0.2) { want = new THREE.Vector3(lerp(G.pos.x, nearestEgg.x, 0.35), 0, lerp(G.pos.z, nearestEgg.z, 0.35)); d.sniff = nearestEgg; }
      else { d.sniff = null; if (dist > 0.6) want = new THREE.Vector3(tx, 0, tz); }
      spd = clamp(dist * 0.9, 0.6, G.speed * 1.15 + 1.5);
      if (dist > 22) d.flyT = Math.max(d.flyT, 2);   // too far behind: fly to catch up
    } else {
      d.waitT -= dt;
      if (!d.target && d.waitT <= 0) {
        const a = Math.random() * 6.283, r = 4 + Math.random() * 14;
        d.target = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
        if (Math.random() < 0.12) d.flyT = 5 + Math.random() * 5;
      }
      want = d.target; spd = 0.55 + d.lvl * 0.03;
      if (d.target && Math.hypot(d.target.x - d.pos.x, d.target.z - d.pos.z) < 0.5) { d.target = null; d.waitT = 2 + Math.random() * 6; if (Math.random() < 0.3) d.wingOut = 2; }
    }
    d.flyT -= dt;
    const flying = d.flyT > 0;
    d.fly = damp(d.fly, flying ? 1 : 0, 2, dt);
    if (flying) spd *= 2.6;
    let mv = 0;
    if (want) {
      const dx = want.x - d.pos.x, dz = want.z - d.pos.z, dist = Math.hypot(dx, dz);
      if (dist > 0.3) {
        const ty = Math.atan2(dx, dz);
        d.yaw = dampAngle(d.yaw, ty, 4, dt);
        mv = Math.min(spd, dist * 2) * smooth(1.2, 0.3, Math.abs(wrapPi(ty - d.yaw)));
      }
    }
    d.speed = damp(d.speed, mv, 4, dt);
    d.pos.x += Math.sin(d.yaw) * d.speed * dt; d.pos.z += Math.cos(d.yaw) * d.speed * dt;
    if (d.fly < 0.5) { const p = { x: d.pos.x, z: d.pos.z }; world.collide(p, 0.3 * d.scale); d.pos.x = p.x; d.pos.z = p.z; }
    const gy = world.height(d.pos.x, d.pos.z);
    d.alt = damp(d.alt, flying ? 2.5 + Math.sin(G.t * 0.8 + d.sp) * 0.6 : 0, 1.5, dt);
    d.pos.y = (world.inPond(d.pos.x, d.pos.z) ? Math.max(gy, POND.y - 0.2) : gy) + d.alt;
    d.pop = Math.min(1, d.pop + dt * 1.2);
    const sc = d.scale * (d.pop < 1 ? (0.3 + 0.7 * Math.sin(d.pop * Math.PI / 2) + Math.sin(d.pop * 12) * 0.05 * (1 - d.pop)) : 1);
    d.D.root.scale.setScalar(sc);
    d.D.root.position.copy(d.pos); d.D.root.rotation.y = d.yaw;
    // look at you when you're close, or at the egg it smells
    const pd = Math.hypot(G.pos.x - d.pos.x, G.pos.z - d.pos.z);
    let look = 0;
    if (d.sniff) look = wrapPi(Math.atan2(d.sniff.x - d.pos.x, d.sniff.z - d.pos.z) - d.yaw);
    else if (pd < 6) look = wrapPi(Math.atan2(G.pos.x - d.pos.x, G.pos.z - d.pos.z) - d.yaw);
    d.look = damp(d.look, clamp(look, -1.2, 1.2), 3, dt);
    d.wingOut = Math.max(0, d.wingOut - dt); d.cheer = Math.max(0, d.cheer - dt);
    d.open = damp(d.open, 0, 6, dt);
    if (S.impossible) { const c = d.D.M.body.emissive.setHSL((G.t * 0.08) % 1, 0.9, 0.5); d.D.M.body.emissiveIntensity = 0.35; d.D.M.wing.emissive.setHSL((G.t * 0.08 + 0.3) % 1, 0.9, 0.45); }
    animateDragon(d.D, dt, { speed: d.speed / d.scale, fly: d.fly, look: d.look, lookUp: d.cheer > 0 ? -0.4 : pd < 3 ? -0.2 : 0, open: d.open, wingOut: d.wingOut > 0 || d.cheer > 0 ? 1 : 0 });
    // chirps, wingbeats and their element
    d.chirpT -= dt;
    if (d.chirpT <= 0) { d.chirpT = 5 + Math.random() * 12; if (pd < 25) { SND.chirp(d.pos, d.scale, S.r); d.open = 1; } }
    if (d.fly > 0.3 && Math.sin(d.D.flap) > 0.95 && pd < 20) SND.flap(d.pos);
    d.fxT -= dt;
    if (S.fx && d.fxT <= 0 && pd < 50) {
      const mouth = d.D.head.localToWorld(new THREE.Vector3(0, 0, 0.28));
      const dir = new THREE.Vector3(Math.sin(d.yaw), 0.1, Math.cos(d.yaw));
      if (['fire', 'frost', 'spark', 'water'].includes(S.fx)) { if (Math.random() < 0.08) { fx.element(S.fx, mouth, dir, 4); SND.breath(d.pos, S.fx); d.open = 1; d.fxT = 3 + Math.random() * 4; } else d.fxT = 0.5; }
      else { fx.element(S.fx, d.D.hips.getWorldPosition(new THREE.Vector3()), dir, 1); d.fxT = 0.12; }
    }
    // name tag when you're close
    d.tag.visible = pd < 7 && G.state === 'play';
    if (d.tag.visible) { d.tag.userData.set(`${d.shiny ? '✦ ' : ''}${S.name} · Lv ${d.lvl}${d.follow ? ' · following' : ''}`, RARITY[S.r].col); d.tag.position.set(d.pos.x, d.pos.y + 1.05 * d.scale + 0.3, d.pos.z); }
  }
}
function whistle() {
  SND.found('clover');
  const fl = followers();
  if (!fl.length) { toast(dragons.length ? 'Ask a dragon to follow you: walk up to it and press E' : 'No dragons yet — hatch some eggs first'); return; }
  for (const d of fl) { d.flyT = Math.max(d.flyT, Math.hypot(d.pos.x - G.pos.x, d.pos.z - G.pos.z) > 10 ? 4 : 0); d.cheer = 1; }
}
function dragonMenu(d) {
  const S = SPECIES[d.sp];
  $('dmName').textContent = (d.shiny ? '✦ ' : '') + S.name; $('dmName').style.color = RARITY[S.r].col;
  const inc = RARITY[S.r].gold * d.lvl * 6 * (d.shiny ? 3 : 1);
  $('dmInfo').textContent = `${RARITY[S.r].name} · Level ${d.lvl}/10 · earns ${inc} gold a minute${d.follow ? ' · brings you luck while it follows you' : ''}`;
  const b = $('dmBtns'); b.innerHTML = '';
  const btn = (txt, fn, dis) => { const x = document.createElement('button'); x.textContent = txt; x.disabled = !!dis; x.onclick = () => { fn(); dragonMenu(d); }; b.appendChild(x); };
  if (d.follow) btn('Stay at camp', () => { d.follow = false; d.target = null; toast(`${S.name} will wait at camp`); });
  else btn(`Follow me (${followers().length}/${MAX_FOLLOW})`, () => { d.follow = true; d.cheer = 1.5; SND.chirp(d.pos, d.scale, S.r); toast(`${S.name} is following you — it brings luck!`); }, followers().length >= MAX_FOLLOW);
  btn(`Feed a Dragon Treat (${save.treats} left)`, () => { save.treats--; d.lvl++; resizeDragon(d); d.cheer = 2; fx.sparkle(d.pos.clone().setY(d.pos.y + 0.5), 0xffe080, 30); SND.levelUp(); toast(`${S.name} grew to level ${d.lvl}!`); writeSave(); }, save.treats < 1 || d.lvl >= 10);
  openModal('dmenu');
}

// ---------- clovers ----------
const cloverGeo = (() => {
  const s = new THREE.Shape(); s.moveTo(0, 0); s.bezierCurveTo(-0.05, 0.04, -0.05, 0.09, 0, 0.07); s.bezierCurveTo(0.05, 0.09, 0.05, 0.04, 0, 0);
  const parts = [];
  for (let k = 0; k < 4; k++) { const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2 + 0.3); g.rotateY(k * Math.PI / 2); g.translate(0, 0.16, 0); parts.push(g); }
  const stem = new THREE.CylinderGeometry(0.004, 0.005, 0.16, 4).translate(0, 0.08, 0).toNonIndexed();
  return { leaves: parts, stem };
})();
const cloverMat = new THREE.MeshStandardMaterial({ color: 0x3ab84a, emissive: 0x2aff5a, emissiveIntensity: 0.35, side: THREE.DoubleSide });
function spawnClover() {
  const open = [1, 2, 3, 4].filter(zoneOpen), zz = open[Math.floor(Math.random() * open.length)];
  const s = world.randomSpot(zz); if (!s) return;
  const g = new THREE.Group();
  for (const l of cloverGeo.leaves) g.add(new THREE.Mesh(l, cloverMat));
  g.add(new THREE.Mesh(cloverGeo.stem, cloverMat));
  g.scale.setScalar(1.8); g.position.set(s.x, s.y, s.z);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x6aff7a, map: makeEgg({ sp: 0, r: 0, hp: 100 }).userData.halo.material.map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.35 }));
  halo.scale.setScalar(0.5); halo.position.y = 0.15; g.add(halo);
  scene.add(g); clovers.push({ g, x: s.x, z: s.z });
}
function manageClovers(dt) {
  while (clovers.length < 6) spawnClover();
  for (const c of clovers) { c.g.rotation.y += dt * 0.6; c.g.children[c.g.children.length - 1].material.opacity = 0.25 + Math.sin(G.t * 3 + c.x) * 0.12; }
}

// ---------- interacting (E) ----------
function nearestOf(list, getX, getZ, r) {
  let best = null, bd = r;
  for (const o of list) {
    const dx = getX(o) - G.pos.x, dz = getZ(o) - G.pos.z, d = Math.hypot(dx, dz);
    // things in front of you count as a bit closer
    const ahead = Math.cos(wrapPi(Math.atan2(dx, dz) - G.yaw));
    const score = d - ahead * 0.4;
    if (score < bd) { bd = score; best = o; }
  }
  return best;
}
function findAction() {
  if (G.act || G.jump.st !== 'ground') return null;
  const egg = nearestOf(wildEggs, w => w.x, w => w.z, 1.7);
  if (egg) return canCarryMore() ? { txt: `Pick up ${eggLabel(egg.egg)}`, fn: () => pickUp(egg) } : { txt: `Hands full${basketCap() < 3 ? ' — buy a bigger Egg Basket' : ''}`, fn: () => SND.error() };
  const cl = nearestOf(clovers, c => c.x, c => c.z, 1.6);
  if (cl) return { txt: 'Pick the four-leaf clover', fn: () => pickClover(cl) };
  const cnt = nestCount();
  const nest = nearestOf(nests.filter(n => n.i < cnt), n => n.x, n => n.z, 2.2);
  if (nest) {
    if (!nest.egg && carried.length) return { txt: `Place ${eggLabel(carried[0].egg)} in the nest`, fn: () => putInNest(nest) };
    if (nest.egg) return { txt: `${eggLabel(nest.egg)} — hatches in ${mmss(nest.dur - nest.t)}`, fn: () => { } , info: true };
  }
  const near = (p, r) => Math.hypot(p.x - G.pos.x, p.z - G.pos.z) < r;
  if (near(base.shopPos, 3.2)) return { txt: 'Trade with the Trader', fn: () => openModal('shop') };
  if (near(base.dexPos, 2.4)) return { txt: 'Read the Dragondex', fn: () => openModal('dexm') };
  if (near(base.wellPos, 2.6)) return { txt: `Toss a coin in the well (25 gold)`, fn: wish };
  const dr = nearestOf(dragons.filter(d => d.D && d.fly < 0.3), d => d.pos.x, d => d.pos.z, 2.0);
  if (dr) return { txt: `${SPECIES[dr.sp].name} (Lv ${dr.lvl})`, fn: () => dragonMenu(dr) };
  const bush = nearestOf(world.bushes, b => b.x, b => b.z, 1.6 + 0.4);
  if (bush) return G.t - bush.searched < 120 ? { txt: 'Already searched this bush', fn: () => SND.found('nothing'), info: true } : { txt: 'Search the bush', fn: () => search(bush, 'bush') };
  const log = nearestOf(world.logs, l => l.x, l => l.z, 2.6);
  if (log) return G.t - log.searched < 120 ? { txt: 'Already searched this log', fn: () => SND.found('nothing'), info: true } : { txt: 'Search the hollow log', fn: () => search(log, 'log') };
  return null;
}
function interact() { const a = findAction(); if (a) a.fn(); }
function pickUp(w) {
  G.yaw = Math.atan2(w.x - G.pos.x, w.z - G.pos.z);
  startAct('pick', [[0.42, () => {
    if (!wildEggs.includes(w)) return;
    const first = !w.egg.found; w.egg.found = 1;
    removeWild(w); addCarried(w.egg);
    SND.eggPickup();
    if (first) { save.stats.found++; addXP(RARITY[w.egg.r].xp * 0.3); save.dex[w.egg.sp] ||= {}; save.dex[w.egg.sp].seen = 1; }
    if (w.egg.r >= 2) { SND.found('egg', w.egg.r); toast(`You found a ${eggLabel(w.egg)}!`, w.egg.r >= 3); }
    hintOnce('carry', 'Carry it home to the nests by the campfire. Running, jumping and bumping into trees can crack it!');
  }]]);
}
function pickClover(c) {
  startAct('pick', [[0.42, () => {
    scene.remove(c.g); clovers.splice(clovers.indexOf(c), 1);
    const add = save.clover < 1 ? 0.03 : 0.01;
    save.clover += add; save.stats.clovers++;
    SND.found('clover'); fx.sparkle(new THREE.Vector3(c.x, G.ground + 0.4, c.z), 0x6aff7a, 30, 0.6, 1.5);
    toast(`Four-leaf clover! Luck +${add.toFixed(2)} for good`);
    addXP(6);
  }]]);
}
function search(obj, kind) {
  obj.searched = G.t; save.stats.searched++;
  G.yaw = Math.atan2(obj.x - G.pos.x, obj.z - G.pos.z);
  SND.rustle(obj);
  fx.leaves(new THREE.Vector3(obj.x, obj.y, obj.z), 14, kind === 'log' ? [0.4, 0.3, 0.2] : [0.3, 0.45, 0.15]);
  startAct('search', [[0.6, () => {
    const L = luck(), r = Math.random(), z = zoneAt(obj.x, obj.z);
    const pEgg = 0.12 + 0.02 * Math.min(10, L), pGold = 0.14, pTreat = obj.berries ? 0.14 : 0.05, pClover = 0.04 * Math.min(3, L);
    addXP(2);
    if (r < pEgg) {
      const egg = rollEgg(L * 1.15, z);
      const p = G.pos.clone().add(new THREE.Vector3(Math.sin(G.yaw) * 0.8, 0, Math.cos(G.yaw) * 0.8));
      spawnWildEgg({ x: p.x, z: p.z }, egg);
      SND.found('egg', egg.r); toast(`An egg was hidden in there! ${eggLabel(egg)}`, egg.r >= 2);
    } else if (r < pEgg + pGold) {
      const g = Math.round((5 + Math.random() * 15) * (1 + z * 0.8) * (1 + (L - 1) * 0.3)); save.gold += g; SND.coin(3); toast(`Found ${g} gold`);
    } else if (r < pEgg + pGold + pTreat) { save.treats++; SND.found('clover'); toast('Found wild dragonfruit — a Dragon Treat! (feed it to a dragon)'); }
    else if (r < pEgg + pGold + pTreat + pClover) { save.clover += 0.03; SND.found('clover'); toast('A four-leaf clover was under the leaves! Luck +0.03'); }
    else { SND.found('nothing'); toast(['Just leaves.', 'Only beetles.', 'Nothing but twigs.', 'A startled mouse — no egg.'][Math.floor(Math.random() * 4)]); }
  }]]);
}
function wish() {
  if (save.gold < 25) { SND.error(); toast('You need 25 gold'); return; }
  save.gold -= 25; SND.wish();
  const L = luck(), r = Math.random() * (1 + (L - 1) * 0.15);
  setTimeout(() => {
    fx.sparkle(base.wellPos.clone().setY(1), 0x9ad8ff, 40, 0.6, 2);
    if (r > 0.97) { save.gold += 250; SND.coin(6); toast('JACKPOT! The well gives back 250 gold!', true); }
    else if (r > 0.8) { save.clover += 0.02; toast('The well whispers… Luck +0.02 for good'); }
    else if (r > 0.35) { save.wishT = 90; toast('Your wish is heard: Luck ×1.5 for 90 seconds'); }
    else toast('Plip. The coin sinks out of sight.');
  }, 900);
}

// ---------- the trader ----------
const SHOP = [
  { k: 'luck', name: 'Lucky Charm', d: 'Luck +0.12 each — rarer eggs, more lucky catches', max: 10, cost: l => Math.round(40 * Math.pow(1.75, l)) },
  { k: 'grip', name: 'Gentle Hands', d: 'Eggs take 12% less damage per level', max: 6, cost: l => Math.round(30 * Math.pow(1.9, l)) },
  { k: 'basket', name: 'Egg Basket', d: 'Carry one more egg on your back per level', max: 3, cost: l => [150, 600, 1800][l] },
  { k: 'nest', name: 'Extra Nest', d: 'One more hatching nest at camp', max: 4, cost: l => Math.round(110 * Math.pow(2.3, l)) },
  { k: 'warm', name: 'Warm Straw', d: 'Eggs hatch 15% faster per level', max: 6, cost: l => Math.round(60 * Math.pow(2, l)) },
  { k: 'boots', name: 'Swift Boots', d: 'Walk and run 8% faster per level', max: 4, cost: l => Math.round(80 * Math.pow(2.2, l)) },
  { k: 'compass', name: 'Egg Compass', d: 'Shows the nearest egg on your compass (Lv 2: and its rarity)', max: 2, cost: l => [250, 900][l] },
  { k: 'lantern', name: 'Lantern', d: 'A lantern on your belt for the dark nights', max: 1, cost: () => 150 },
  { k: 'treat', name: 'Dragon Treat', d: 'Feed to a dragon (press E on it): +1 level', max: 99, cost: () => 60 + 25 * dragons.reduce((a, d) => Math.max(a, d.lvl), 0) + 4 * Math.min(60, dragons.length), consumable: true },
  { k: 'potion', name: 'Luck Potion', d: 'Doubles your luck for 3 minutes', max: 99, cost: () => 150, consumable: true },
];
function renderShop() {
  $('shopGold').innerHTML = `You have <b style="color:var(--gold)">${fmt(save.gold)}</b> gold.`;
  const g = $('shopgrid'); g.innerHTML = '';
  for (const it of SHOP) {
    const lv = it.consumable ? 0 : save.up[it.k], maxed = !it.consumable && lv >= it.max, cost = it.cost(lv);
    const el = document.createElement('div'); el.className = 'item';
    const have = it.k === 'treat' ? ` · you have ${save.treats}` : it.k === 'potion' && save.potionT > 0 ? ` · active ${mmss(save.potionT)}` : '';
    el.innerHTML = `<div class="n">${it.name}</div><div class="d">${it.d}</div><div class="lv">${it.consumable ? have.slice(3) || '&nbsp;' : `Level ${lv} / ${it.max}`}</div>`;
    const b = document.createElement('button'); b.innerHTML = maxed ? 'Maxed' : `<span class="coin"></span>${fmt(cost)}`;
    b.disabled = maxed || save.gold < cost;
    b.onclick = () => {
      if (save.gold < cost) return;
      save.gold -= cost; SND.buy();
      if (it.k === 'treat') save.treats++;
      else if (it.k === 'potion') { save.potionT = 180; toast('Luck ×2 for 3 minutes!'); }
      else save.up[it.k]++;
      renderShop(); writeSave();
    };
    el.appendChild(b); g.appendChild(el);
  }
}
let dexFilter = 'all';
// the Dragondex reads in order: Common → Mythic, and within a rarity each base dragon with its strains together
const DEX_ORDER = SPECIES.map((s, i) => i).sort((a, b) => SPECIES[a].r - SPECIES[b].r || SPECIES[a].base - SPECIES[b].base || SPECIES[a].strain - SPECIES[b].strain);
const DEX_NO = []; DEX_ORDER.forEach((i, k) => { DEX_NO[i] = k + 1; });
function renderDex() {
  const got = dexGot();
  $('dexLead').textContent = `${got} of ${SPECIES.length} kinds hatched · ${dragons.length} dragons (${dragons.filter(d => d.D).length} at camp, the rest rest in the cabin) · ${save.stats.found} eggs found · ${save.stats.broken} broken · luck ×${luck().toFixed(2)}`;
  const odds = rarityOdds(luck(), Math.max(1, G.zone));
  $('odds').innerHTML = RARITY.slice(0, 6).map((r, i) => `<span style="color:${r.col}">${r.name} ${(odds[i] * 100).toFixed(odds[i] < 0.01 ? 2 : 1)}%</span>`).join('') +
    `<span class="imp">Impossible ${(IMPOSSIBLE_P * 100).toFixed(15)}%</span>`;   // luck can't change it
  const hex = c => '#' + new THREE.Color(c).getHexString();
  // filters: everything, mine, or one rarity at a time — 256 cards is a lot to scroll
  const F = [['all', 'All', null], ['mine', 'Mine', null], ...RARITY.map((r, i) => [String(i), r.name, r.col])];
  const f = $('dexf'); f.innerHTML = '';
  for (const [k, label, col] of F) {
    const n = SPECIES.filter((s, i) => k === 'all' || k === 'mine' ? true : s.r === +k);
    const have = n.filter(s => save.dex[SPECIES.indexOf(s)]?.hatched).length;
    const b = document.createElement('button'); b.className = dexFilter === k ? 'on' : '';
    b.innerHTML = k === 'mine' ? `Mine (${got})` : `<span style="color:${col || 'inherit'}">${label}</span> ${have}/${n.length}`;
    b.onclick = () => { dexFilter = k; SND.click(); renderDex(); $('dexgrid').scrollIntoView({ block: 'start' }); }; f.appendChild(b);
  }
  const g = $('dexgrid'); g.innerHTML = '';
  for (const i of DEX_ORDER) {
    const s = SPECIES[i], d = save.dex[i] || {}, known = d.hatched, seen = known || d.seen;
    if (dexFilter === 'mine' ? !known : dexFilter !== 'all' && s.r !== +dexFilter) continue;
    const el = document.createElement('div'); el.className = 'dex' + (known ? '' : ' unk') + (seen ? ' seen' : '');
    // hatched: the dragon's colours · egg seen: the egg's colours · never seen: blank
    const sw = known ? `linear-gradient(135deg, ${hex(s.body)} 40%, ${hex(s.wing)})` : seen ? `linear-gradient(160deg, ${hex(s.egg[1])}, ${hex(s.egg[0])} 70%)` : '';
    const mine = dragons.filter(x => x.sp === i);
    el.innerHTML = `<div class="no">#${DEX_NO[i]}</div><div class="sw" style="${sw ? 'background:' + sw + ' !important' : ''}"></div><div>${known ? s.name : seen ? '<i>egg seen</i>' : '???'}</div><div class="r${s.r === 6 ? ' imp' : ''}" style="color:${RARITY[s.r].col}">${RARITY[s.r].name}${d.shiny ? ' · ✦' : ''}</div>` +
      (mine.length ? `<div class="r" style="color:#b9ab90">Lv ${mine.map(m => m.lvl).join(', ')}</div>` : '');
    const resting = mine.filter(m => !m.D);
    if (resting.length) {
      const b = document.createElement('button'); b.textContent = 'Call to camp';
      b.onclick = () => { for (const m of resting) { showDragon(m); m.pos.set(base.dexPos.x + (Math.random() - 0.5) * 3, 0, base.dexPos.z + 1.5 + Math.random()); m.cheer = 1.5; m.pop = 0; } SND.chirp(resting[0].pos, 0.7, s.r); writeSave(); renderDex(); };
      el.appendChild(b);
    }
    g.appendChild(el);
  }
  if (!g.children.length) g.innerHTML = '<div style="grid-column:1/-1;color:#8a7f6a;padding:20px;text-align:center">None yet — go find some eggs!</div>';
}

// ---------- the person ----------
const tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), LEFT = new THREE.Vector3();
let autoTurn = 0, autoMode = 0, autoT = 0;
function inputDir() {
  if (G.act || G.modal) return null;
  let x = 0, y = 0;
  for (const k of keys) if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; }
  if (AUTO) {
    autoT -= 1 / 60;
    if (autoT <= 0) { autoMode = [0, 1, 1, 1, 2][Math.floor(Math.random() * 5)]; autoTurn = (Math.random() - 0.5) * 1.6; autoT = 2 + Math.random() * 4; }
    if (autoMode === 0) return null;
    return { a: G.yaw + autoTurn * 0.6, run: autoMode === 2, sneak: false };
  }
  if (!x && !y) return null;
  const a = G.camYaw + Math.PI + Math.atan2(-x, y);
  return { a, run: keys.has('ShiftLeft') || keys.has('ShiftRight'), sneak: keys.has('KeyC') };
}
let prevPhase = 0, jostleT = 0;
function surfaceAt(x, z) {
  if (world.inPond(x, z)) return 'water';
  const r = Math.hypot(x, z);
  if (world.pathAt(x, z) > 0.4 || r < 9) return 'dirt';
  return r < 40 ? 'grass' : 'leaves';
}
function updateHuman(dt) {
  const inp = G.state === 'play' ? inputDir() : null;
  const carrying = carried.length > 0;
  const wantsRun = inp && inp.run && !G.winded;
  const bk = bootK();
  G.inWater = damp(G.inWater, world.inPond(G.pos.x, G.pos.z) ? 1 : 0, 6, dt);
  let target = 0;
  if (inp) {
    target = (wantsRun ? H.vr : H.vw) * bk * (1 - G.inWater * 0.45);
    const err = Math.abs(wrapPi(inp.a - G.yaw));
    target *= lerp(1, 0.25, smooth(0.9, 2.6, err));
    // uphill is slower
    const gy0 = world.height(G.pos.x, G.pos.z), gy1 = world.height(G.pos.x + Math.sin(G.yaw) * 0.8, G.pos.z + Math.cos(G.yaw) * 0.8);
    target *= clamp(1 - Math.max(0, (gy1 - gy0) / 0.8) * 0.9, 0.5, 1);
  }
  // ---- jumping (real capture, as in HUMAN) ----
  const J = G.jump, runNow = smooth(H.vw, H.vr, G.speed / bk), TAKE = 0.23;
  if (G.jumpReq) {
    G.jumpReq = false;
    if (!G.act && (J.st === 'ground' || (J.st === 'land' && J.clipL > 0.45))) { J.st = 'prep'; J.t = 0; J.runAt = runNow; J.dip = lerp(0.2, 0.05, runNow); J.from = lerp(0.025, 0.08, runNow); }
  }
  const airborne = J.st === 'air';
  let jw = 0;
  if (J.st === 'prep') {
    J.t += dt;
    if (J.t < J.dip) { J.clipS = J.from; jw = smooth(0, J.dip, J.t); } else { J.clipS = Math.min(TAKE, J.from + (J.t - J.dip) * (1 + J.runAt * 0.6)); jw = 1; }
    J.wS = jw; J.wA = 0; J.wL = 0;
    if (J.clipS >= TAKE) { J.st = 'air'; J.t = 0; J.vy0 = J.vy = 3.0 + 0.35 * J.runAt; J.y = 0; J.base = G.ground; SND.jump(J.runAt); G.stamina = Math.max(0, G.stamina - 0.05); }
  } else if (J.st === 'air') {
    J.t += dt; J.vy -= 9.81 * dt; J.y += J.vy * dt;
    const flight = 2 * J.vy0 / 9.81;
    J.clipS = TAKE + clamp(J.t / flight, 0, 1) * (1.3 - TAKE);
    const above = J.base + J.y - world.height(G.pos.x, G.pos.z);
    const tg = (J.vy + Math.sqrt(Math.max(0, J.vy * J.vy + 2 * 9.81 * Math.max(0, above)))) / 9.81;
    J.wL = 1 - smooth(0, 0.1, tg);
    jw = lerp(lerp(0.75, 0.6, J.runAt), 1, J.wL);
    J.wS = (jw - J.wL) * lerp(0.6, 0.45, J.runAt); J.wA = jw - J.wL - J.wS; J.clipL = 0;
    if (above <= 0 && J.vy < 0) {
      J.impact = -J.vy; J.y = 0; J.vy = 0; J.st = 'land'; J.t = 0; J.clipL = 0.03;
      J.landW = clamp(0.15 + J.impact * 0.14, 0.35, 0.95) * (1 - 0.4 * J.runAt);
      G.speed *= lerp(0.55, 0.85, J.runAt);
      SND.land(J.impact, surfaceAt(G.pos.x, G.pos.z));
      if (carrying) damageEgg(4 + Math.max(0, J.impact - 2.6) * 30, 'you jumped with it');
    }
  } else if (J.st === 'land') {
    J.clipL += dt * lerp(1, 1.5, J.runAt) * (inp ? 1.25 : 1);
    const fade = 1 - smooth(0.4, 0.95, J.clipL);
    jw = lerp(1, J.landW, smooth(0, 0.12, J.clipL)) * fade; J.wS = J.wA = 0; J.wL = jw;
    if (fade <= 0.001) { J.st = 'ground'; jw = 0; }
  }
  J.w = jw;
  // ---- one-shot moves (pick up, search, plant, cheer) ----
  let aw = 0;
  if (G.act) {
    const a = G.act; a.t += dt;
    while (a.events.length && a.t >= a.events[0][0] * a.dur) a.events.shift()[1]();
    aw = smooth(0, 0.18, a.t) * (1 - smooth(a.dur - 0.3, a.dur, a.t));
    if (a.t >= a.dur) { G.act = null; aw = 0; }
  }
  const accel = airborne ? 0 : target > G.speed ? (G.speed > H.vw ? 2.2 : 2.8) : 4.5;
  const prevSpeed = G.speed;
  G.speed = G.speed + clamp(target - G.speed, -accel * dt, accel * dt);
  if (G.act) G.speed = damp(G.speed, 0, 8, dt);
  const fwdAcc = (G.speed - prevSpeed) / Math.max(dt, 1e-3);
  const running = smooth(H.vw * bk, H.vr * bk, G.speed);
  G.stamina = clamp(G.stamina + (running > 0.5 ? -dt / 16 : dt / (G.speed > 0.3 ? 9 : 6)), 0, 1);
  if (G.stamina <= 0) G.winded = true;
  if (G.winded && G.stamina > 0.35) G.winded = false;
  G.exertion = damp(G.exertion, Math.max(running, (1 - G.stamina) * 0.9), running > 0.5 ? 0.5 : 0.18, dt);
  // running with an egg jostles it
  if (carrying && running > 0.6 && !airborne) { jostleT += dt; damageEgg(2.6 * dt * running, 'you ran too hard'); if (jostleT > 1.5) hintOnce('run', 'Running shakes the egg — walk to keep it safe'); }
  // turning
  let turn = 0;
  if (inp) { const maxRate = lerp(4.2, 2.6, smooth(0, H.vr, G.speed)); turn = clamp(wrapPi(inp.a - G.yaw) * 6, -maxRate, maxRate); }
  if (airborne) turn *= 0.2;
  G.turnRate = damp(G.turnRate, turn, 10, dt);
  G.yaw = wrapPi(G.yaw + G.turnRate * dt);
  G.pos.x += Math.sin(G.yaw) * G.speed * dt;
  G.pos.z += Math.cos(G.yaw) * G.speed * dt;
  // ---- solid things ----
  const hit = world.collide(G.pos, 0.32);
  G.bumpT -= dt;
  if (hit > 0.004 && G.speed > 2.0 && G.bumpT <= 0) {
    G.bumpT = 0.8; SND.land(G.speed, 'wood'); const s = G.speed; G.speed *= 0.3;
    if (carrying) damageEgg((s - 1.8) * 14, 'you ran into something');
  }
  if (hit > 0.001) G.speed *= Math.pow(0.2, dt);
  // thornwalls
  const r = Math.hypot(G.pos.x, G.pos.z);
  for (const w of world.walls) {
    if (w.open) continue;
    if (r > w.r - 1.6) {
      const k = (w.r - 1.6) / r; G.pos.x *= k; G.pos.z *= k; G.speed *= 0.5;
      G.wallT -= dt;
      if (G.wallT <= 0) { G.wallT = 3; SND.thornwall(); toast(`Thorns block the way to ${ZONES[w.zone].name} — reach level ${ZONES[w.zone].level}`); }
      break;
    }
  }
  if (r > WORLD_R - 6) { const k = (WORLD_R - 6) / r; G.pos.x *= k; G.pos.z *= k; }
  G.ground = world.inPond(G.pos.x, G.pos.z) ? Math.max(world.height(G.pos.x, G.pos.z), POND.y - 0.45) : world.height(G.pos.x, G.pos.z);
  // walking off a ledge drops you: treat a big step down as a fall
  if (J.st === 'ground' && G.lastGround !== undefined && G.lastGround - G.ground > 0.35) { J.st = 'air'; J.t = 0.2; J.vy = 0; J.vy0 = 1.5; J.base = G.lastGround; J.y = 0; J.runAt = runNow; }
  G.lastGround = G.ground;

  G.lean = damp(G.lean, clamp(-G.turnRate * G.speed * 0.035, -0.16, 0.16), 6, dt);
  G.pitchLean = damp(G.pitchLean, (clamp(airborne ? 0 : fwdAcc * 0.018, -0.05, 0.07) + running * 0.03) * (1 - J.w), 8, dt);
  H.pivot.position.set(G.pos.x, airborne ? J.base + J.y : G.ground - G.inWater * 0.05, G.pos.z);
  if (J.st === 'air' && H.pivot.position.y < G.ground) H.pivot.position.y = G.ground;
  H.pivot.rotation.set(G.pitchLean, G.yaw, G.lean, 'YXZ');

  // locomotion blend
  const s = Math.max(G.speed / bk, airborne ? 0 : Math.min(Math.abs(G.turnRate) * 0.32, 0.8)), vw = H.vw, vr = H.vr;
  const Lw = vw * H.info.walk.duration, Lr = vr * H.info.run.duration;
  let wi, ww, wr, cyc;
  if (s <= vw) { const a = smooth(0, vw * 0.6, s); wi = 1 - a; ww = a; wr = 0; cyc = Lw; }
  else { const b = clamp((s - vw) / (vr - vw), 0, 1); wi = 0; ww = 1 - b; wr = b; cyc = lerp(Lw, Lr, b); }
  const rate = airborne ? 0 : (wi < 0.98 ? Math.max(s, 0.45) : s) / cyc * bk;
  prevPhase = G.phase;
  G.phase = (G.phase + rate * dt) % 1;
  const A = H.A;
  A.walk.time = ((G.phase + H.offW) % 1) * H.info.walk.duration;
  A.run.time = ((G.phase + H.offR) % 1) * H.info.run.duration;
  H.idleT += dt * (1 + G.exertion * 0.6);
  A.idle.time = H.idleT % H.info.idle.duration;
  const lw = (1 - J.w) * (1 - aw);
  A.idle.setEffectiveWeight(wi * lw); A.walk.setEffectiveWeight(ww * lw); A.run.setEffectiveWeight(wr * lw);
  A.jStart.time = Math.min(J.clipS, A.jStart.getClip().duration - 0.001); A.jStart.setEffectiveWeight(J.wS * (1 - aw));
  A.jAir.time = (J.t * 0.8) % A.jAir.getClip().duration; A.jAir.setEffectiveWeight(J.wA * (1 - aw));
  A.jLand.time = Math.min(J.clipL, H.jumpDur.land - 0.001); A.jLand.setEffectiveWeight(J.wL * (1 - aw));
  A.sneak.setEffectiveWeight(0);
  for (const n of Object.keys(H.ONE)) if (A[n]) A[n].setEffectiveWeight(0);
  if (G.act && A[G.act.n]) { A[G.act.n].time = Math.min(G.act.t * G.act.speed, H.durs[G.act.n] - 0.001); A[G.act.n].setEffectiveWeight(aw); }
  H.mixer.update(0);

  // carry pose on the arms (held over walk/run/idle, not during a one-shot move)
  G.carryW = damp(G.carryW, carrying && !G.act ? 1 : 0, 6, dt);
  if (G.carryW > 0.01) {
    const ct = ((G.phase + H.offW) % 1) * H.carryDur;
    for (const c of H.carryTracks) { const v = c.interp.evaluate(ct); tmpQ.set(v[0], v[1], v[2], v[3]); c.bone.quaternion.slerp(tmpQ, G.carryW * (1 - J.w * 0.5)); }
  }

  // footsteps
  const loco = 1 - wi;
  const crossed = p => (prevPhase < p && G.phase >= p) || (prevPhase > G.phase && (p === 0 ? true : G.phase >= p));
  if (loco > 0.25 && J.w < 0.5 && G.state === 'play' && !G.act) {
    for (const [p, side] of [[0.02, -1], [0.52, 1]]) if (crossed(p)) {
      const surf = surfaceAt(G.pos.x, G.pos.z);
      SND.step({ surface: surf, speed: s, run: running, side, pan: side * 0.15 });
      if (surf === 'water') fx.element('water', new THREE.Vector3(G.pos.x, POND.y + 0.05, G.pos.z), new THREE.Vector3(Math.sin(G.yaw), 0, Math.cos(G.yaw)), 3);
      else if (running > 0.5 && surf !== 'grass') fx.dust(new THREE.Vector3(G.pos.x, G.ground, G.pos.z), 2, surf === 'leaves' ? [0.35, 0.28, 0.18] : [0.5, 0.42, 0.32], 0.35);
    }
  }
  if (!airborne && J.st !== 'land' && prevSpeed > 0.5 && G.speed <= 0.5 && target === 0 && G.state === 'play' && !G.act) SND.step({ surface: surfaceAt(G.pos.x, G.pos.z), speed: 0.6, soft: true });

  // head: looks where you are turning, at nearby eggs, or glances about
  G.idle = inp ? 0 : (G.idle || 0) + dt;
  G.glanceT -= dt;
  if (G.glanceT <= 0) { G.glance = G.idle > 3 ? (Math.random() - 0.5) * 1.3 : 0; G.glanceT = 2.5 + Math.random() * 4; }
  let lookTarget = inp ? clamp(wrapPi(inp.a - G.yaw) * 0.6, -0.7, 0.7) : G.glance;
  if (carrying && !G.act) lookTarget *= 0.5;
  G.look = damp(G.look, lookTarget, 3.5, dt);
  addTurn(H.B.Neck, UP, G.look * 0.4); addTurn(H.B.Head, UP, G.look * 0.6);
  LEFT.set(Math.cos(G.yaw), 0, -Math.sin(G.yaw));
  addTurn(H.B.Head, LEFT, ((ww * 0.06 + wr * 0.1) + (carrying ? 0.18 : 0)) * (1 - J.w) * (1 - aw));   // watching the egg
  if (H.hasBlink) {
    G.blinkT -= dt;
    if (G.blinkT <= 0) { G.blink = 0.0001; G.blinkT = 1.8 + Math.random() * 4.5; }
    if (G.blink > 0) { G.blink += dt; if (G.blink > 0.16) G.blink = 0; }
    const v = G.blink > 0 ? Math.sin(G.blink / 0.16 * Math.PI) : 0;
    for (const m of H.morphs) for (const n of ['eyeBlinkLeft', 'eyeBlinkRight', 'eyesClosed']) { const i = m.morphTargetDictionary[n]; if (i !== undefined) m.morphTargetInfluences[i] = v; }
  }
  H.root.updateMatrixWorld(true);
  // basket + lantern
  H.basket.visible = true;
  const hip = H.B.Hips.getWorldPosition(tmpV);
  H.lantern.visible = save.up.lantern > 0;
  if (H.lantern.visible) {
    const side = new THREE.Vector3(Math.cos(G.yaw), 0, -Math.sin(G.yaw));
    H.lantern.position.copy(hip).addScaledVector(side, -0.22).add(new THREE.Vector3(0, -0.12 + Math.sin(G.phase * Math.PI * 4) * 0.015, 0));
    const on = smooth(0.3, 0.7, sky.state.night);
    H.lanternLight.intensity = on * 6; H.lanternGlass.material.emissiveIntensity = on * 3;
  }
  placeCarried(dt);
  // held egg in danger: heartbeat + red edge
  const hp = carried.length ? carried[0].egg.hp : 100;
  const danger = smooth(35, 10, hp);
  SND.heartbeat(danger);
  $('crack').style.boxShadow = `inset 0 0 160px rgba(200,40,20,${danger * 0.45})`;
}
function addTurn(bone, axis, a) {
  if (!bone || Math.abs(a) < 1e-4) return;
  bone.parent.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(tmpQ); tmpQ2.setFromAxisAngle(axis, a); tmpQ.premultiply(tmpQ2);
  bone.parent.getWorldQuaternion(tmpQ2).invert(); bone.quaternion.copy(tmpQ2.multiply(tmpQ));
}

// ---------- camera ----------
const camPos = new THREE.Vector3(), look = new THREE.Vector3();
let camInit = false;
function updateCamera(dt) {
  if (G.iconCam) { const n = nests[0], d = dragons[0]; d.pos.set(n.x - 1.1, 0, n.z + 0.4); d.yaw = 1.2; const m = new THREE.Vector3((n.x + d.pos.x) / 2, 0.45, (n.z + d.pos.z) / 2); camera.position.set(m.x - 0.4, 1.25, m.z + 2.6); camera.lookAt(m); return; }
  const tgt = new THREE.Vector3(G.pos.x, H.pivot.position.y + 1.4, G.pos.z);
  if (!camInit) { G.camTarget.copy(tgt); camInit = true; }
  G.camTarget.x = damp(G.camTarget.x, tgt.x, 6, dt); G.camTarget.z = damp(G.camTarget.z, tgt.z, 6, dt); G.camTarget.y = damp(G.camTarget.y, tgt.y, 4, dt);
  if (G.state === 'title') G.camYaw += dt * 0.06;
  else if (G.t - G.lastDrag > 1.6 && G.speed > 0.3) {
    const away = Math.abs(wrapPi(G.yaw - (G.camYaw + Math.PI)));
    G.camYaw = dampAngle(G.camYaw, G.yaw + Math.PI, 0.6 * smooth(0.3, 2, G.speed) * smooth(0.7, 0.25, away), dt);
  }
  let dist = G.camDist * (G.state === 'title' ? 1.3 : 1);
  // don't film through tree trunks: pull in to just in front of anything solid between you and the lens
  {
    const dx = Math.sin(G.camYaw), dz = Math.cos(G.camYaw);
    let free = dist;
    for (let d = 0.6; d < dist; d += 0.25) if (world.blocked(G.camTarget.x + dx * d * Math.cos(G.camPitch), G.camTarget.z + dz * d * Math.cos(G.camPitch), 0.22)) { free = Math.max(1.2, d - 0.35); break; }
    G.camFree = free < (G.camFree ?? dist) ? free : damp(G.camFree ?? dist, free, 2.5, dt);
    dist = Math.min(dist, G.camFree);
  }
  const pitch = G.state === 'title' ? 0.12 : G.camPitch;
  camPos.set(G.camTarget.x + Math.sin(G.camYaw) * Math.cos(pitch) * dist, G.camTarget.y + Math.sin(pitch) * dist, G.camTarget.z + Math.cos(G.camYaw) * Math.cos(pitch) * dist);
  camPos.y = Math.max(camPos.y, world.height(camPos.x, camPos.z) + 0.45, POND.y + 0.3);
  camera.position.copy(camPos);
  look.copy(G.camTarget); look.y -= 0.2;
  camera.lookAt(look);
  SND.listener(camPos.x, camPos.z, G.camYaw + Math.PI);
}

// ---------- HUD ----------
let hudT = 0;
function hud(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 0.15;
  $('lvlBadge').textContent = save.level;
  const need = xpNeed(save.level);
  $('xpfill').style.width = (save.xp / need * 100) + '%';
  $('xptext').textContent = `${fmt(save.xp)} / ${fmt(need)} XP`;
  $('gold').querySelector('b').textContent = fmt(save.gold);
  $('income').textContent = income() > 0 ? `+${fmt(income())}/min` : '';
  $('luck').querySelector('b').textContent = '×' + luck().toFixed(2);
  const hr = (save.tod * 24 + 0) % 24, hh = Math.floor(hr), mm = Math.floor((hr - hh) * 60);
  $('clock').textContent = `Day ${save.day} · ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${sky.state.night > 0.6 ? 'night — eggs glow brighter, luck ×1.25' : ZONES[G.zone].name}`;
  const pt = [];
  if (save.potionT > 0) pt.push(`Luck potion ×2 · ${mmss(save.potionT)}`);
  if (save.wishT > 0) pt.push(`Wish ×1.5 · ${mmss(save.wishT)}`);
  $('potion').style.display = pt.length ? 'block' : 'none'; $('potion').textContent = pt.join(' · ');
  // hatchery list
  const cnt = nestCount();
  $('nestlist').innerHTML = nests.slice(0, cnt).map(n => {
    if (!n.egg) return `<div class="nest empty"><div class="dot"></div>empty<span class="t"></span></div>`;
    const c = RARITY[n.egg.r].col, left = n.dur - n.t;
    return `<div class="nest${n.hatching ? ' ready' : ''}"><div class="dot" style="background:${c}"></div><div style="flex:1"><div style="display:flex"><span style="color:${c}">${RARITY[n.egg.r].name}</span><span class="t">${n.hatching ? 'hatching!' : mmss(left)}</span></div><div class="pb"><div style="width:${clamp(n.t / n.dur, 0, 1) * 100}%"></div></div></div></div>`;
  }).join('');
  // compass strip
  const cw = 460, comp = $('compass'); const marks = [];
  const heading = G.camYaw + Math.PI;
  const put = (ang, html, cls = '') => { const d = wrapPi(ang - heading); if (Math.abs(d) > 1.6) return; marks.push(`<div class="${cls}" style="left:${cw / 2 + d / 1.6 * cw / 2}px">${html}</div>`); };
  [['N', Math.PI], ['E', Math.PI / 2], ['S', 0], ['W', -Math.PI / 2]].forEach(([l, a]) => put(a, l));
  const home = Math.hypot(G.pos.x, G.pos.z);
  if (home > 12) put(Math.atan2(-G.pos.x, -G.pos.z), `⌂ camp ${Math.round(home)}m`, 'home');
  if (save.up.compass > 0) {
    let best = null, bd = 1e9; for (const w of wildEggs) { const d = Math.hypot(w.x - G.pos.x, w.z - G.pos.z); if (d < bd) { bd = d; best = w; } }
    if (best && bd > 2) put(Math.atan2(best.x - G.pos.x, best.z - G.pos.z), `<span class="eggm" style="color:${save.up.compass > 1 ? RARITY[best.egg.r].col : '#fff'}">◉</span> ${Math.round(bd)}m`);
  }
  comp.innerHTML = marks.join('');
  // prompt
  const a = G.state === 'play' && !G.modal ? findAction() : null;
  const pr = $('prompt');
  if (a) { pr.innerHTML = a.info ? a.txt : `<kbd>E</kbd>${a.txt}`; pr.classList.add('show'); } else pr.classList.remove('show');
  updateCarryHUD();
}
function income() { return dragons.reduce((a, d) => a + RARITY[SPECIES[d.sp].r].gold * d.lvl * 6 * (d.shiny ? 3 : 1), 0); }

// ---------- world life: campfire, fireflies, embers, zones, walls ----------
let fireT = 0, ambT = 0;
function updateWorld(dt) {
  // time of day
  if (G.state === 'play') { const before = save.tod; save.tod = (save.tod + dt / DAY_LEN) % 1; if (save.tod < before) { save.day++; toast(`Day ${save.day}`); } }
  const zoneTint = G.zone === 2 ? 1 : G.zone === 4 ? 0.6 : 0;
  sky.update(save.tod, G.t, G.pos, zoneTint);
  scene.fog.density = lerp(0.0085, 0.017, zoneTint) * (1 + sky.state.night * 0.4);
  const night = sky.state.night;
  // campfire
  fireT -= dt;
  if (fireT <= 0) {
    fireT = 0.03;
    for (let k = 0; k < 3; k++) fx.glow.emit((Math.random() - 0.5) * 0.5, 0.2, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.2, 0.9 + Math.random() * 0.8, (Math.random() - 0.5) * 0.2, 0.5 + Math.random() * 0.4, 0.35, 0.05, 1, 0.42 + Math.random() * 0.25, 0.1, 0.8, -0.6, 0.8);
    if (Math.random() < 0.3) fx.glow.emit((Math.random() - 0.5) * 0.4, 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.5, 1.5 + Math.random(), (Math.random() - 0.5) * 0.5, 1.6, 0.04, 0.01, 1, 0.6, 0.2, 1, -0.2, 0.3);
    if (Math.random() < 0.4) fx.dustP.emit((Math.random() - 0.5) * 0.3, 1.0, (Math.random() - 0.5) * 0.3, 0.1, 0.7, 0.05, 3.5, 0.3, 1.4, 0.3, 0.3, 0.32, 0.25, -0.05, 0.2);
  }
  base.fireLight.intensity = (8 + night * 14) * (0.85 + Math.sin(G.t * 13) * 0.08 + Math.sin(G.t * 7.3) * 0.07);
  base.lampMat.emissiveIntensity = night * 3; base.cabin.userData.win.emissiveIntensity = night * 2;
  // fireflies at night, embers in the Ember Wilds, motes in the Ancient Grove
  ambT -= dt;
  if (ambT <= 0) {
    ambT = 0.08;
    const p = G.pos, rx = () => (Math.random() - 0.5) * 30;
    if (night > 0.5 && G.zone < 3) { const x = p.x + rx(), z = p.z + rx(); fx.glow.emit(x, world.height(x, z) + 0.4 + Math.random() * 1.5, z, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.3, 4, 0.07, 0.07, 0.75, 1, 0.3, 1, 0, 0); }
    if (G.zone === 3) { const x = p.x + rx(), z = p.z + rx(); fx.glow.emit(x, world.height(x, z) + 0.2, z, (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4, 3, 0.04, 0.01, 1, 0.45, 0.1, 1, -0.05, 0.2); }
    if (G.zone === 4) { const x = p.x + rx(), z = p.z + rx(); fx.glow.emit(x, world.height(x, z) + 0.5 + Math.random() * 3, z, 0, 0.1, 0, 5, 0.05, 0.05, 0.5, 0.8, 1, 0.8, 0, 0); }
    if (G.zone >= 1 && Math.random() < 0.15) { const x = p.x + rx(), z = p.z + rx(); fx.solid.emit(x, world.height(x, z) + 8 + Math.random() * 4, z, 0.4, -0.6, 0.2, 9, 0.06, 0.06, G.zone === 3 ? 0.8 : 0.45, G.zone === 3 ? 0.4 : 0.55, 0.15, 1, 0.05, 0.3); }   // falling leaves
  }
  // zone changes
  G.zone = zoneAt(G.pos.x, G.pos.z);
  if (G.zone !== G.lastZone) {
    if (G.lastZone >= 0) { const z = $('zone'); z.textContent = ZONES[G.zone].name; z.classList.remove('show'); void z.offsetWidth; z.classList.add('show'); }
    G.lastZone = G.zone;
  }
  // thornwalls part when you reach the level
  for (const w of world.walls) {
    const shouldOpen = zoneOpen(w.zone);
    if (shouldOpen && !w.open) { w.open = true; if (G.state === 'play' && G.t > 2) SND.wallOpen(); }
    w.k = damp(w.k, w.open ? 0 : 1, 1.2, dt);
    w.group.scale.y = Math.max(0.001, w.k); w.group.visible = w.k > 0.01;
    if (!w.signs.made) {
      w.signs.made = true;
      for (const s of w.signs) { const t = textSprite('', { size: 0.6, font: '700 56px Georgia, serif' }); t.position.set(s.x, s.y + 2.2, s.z); scene.add(t); s.sprite = t; }
    }
    for (const s of w.signs) s.sprite.userData.set(w.open ? `${ZONES[w.zone].name}` : `${ZONES[w.zone].name} · LEVEL ${ZONES[w.zone].level}`, w.open ? '#cfe8b0' : '#ff9a7a');
  }
  if (save.potionT > 0) save.potionT -= dt; if (save.wishT > 0) save.wishT -= dt;
  // gold from your dragons
  if (G.state === 'play') save.gold += income() / 60 * dt;
  world.updateChunks(G.pos.x, G.pos.z, 210);
  world.water.material.normalMap.offset.set(G.t * 0.01, G.t * 0.007);
  SND.ambience({ dt, night, gust: 0.5 + 0.5 * Math.sin(G.t * 0.21) * Math.sin(G.t * 0.13 + 1), fireDist: Math.hypot(G.pos.x, G.pos.z), pondDist: Math.hypot(G.pos.x - POND.x, G.pos.z - POND.z) - POND.r, zone: G.zone });
  SND.setMood({ night, zone: G.zone });
}

// ---------- states ----------
function begin() {
  if (G.state !== 'title') return;
  SND.init(); SND.setMusic(save.music); SND.setSfx(save.sfx); SND.start();
  G.state = 'play';
  document.body.classList.add('playing');
  $('title').classList.add('gone');
  setTimeout(() => $('help').classList.add('fade'), 14000);
  if (!save.stats.found) setTimeout(() => toast('Find dragon eggs in the forest — look for the glow, listen for the chime'), 1500);
  else toast(`Welcome back. ${dragons.length} dragon${dragons.length === 1 ? '' : 's'} at camp.`);
}
function togglePause() {
  if (G.state === 'play' && !G.modal) { G.state = 'pause'; keys.clear(); G.modal = 'pause'; $('pause').classList.add('show'); SND.pause(true); writeSave(); renderStats(); }
  else if (G.state === 'pause') { G.state = 'play'; G.modal = null; $('pause').classList.remove('show'); SND.pause(false); }
}
function renderStats() {
  const lp = luckParts().map(([n, v]) => `${n} ${n === 'Base' ? v.toFixed(2) : '+' + v.toFixed(2)}`).join(' · ');
  $('stats').innerHTML = `Eggs found ${save.stats.found} · hatched ${save.stats.hatched} · broken ${save.stats.broken} · lucky catches ${save.stats.saves}<br>Luck: ${lp}`;
}
$('play').addEventListener('click', begin);
$('resume').addEventListener('click', togglePause);
function syncSettings() { $('vmusic').value = save.music; $('vsfx').value = save.sfx; $('vq').value = save.quality; }
$('vmusic').addEventListener('input', e => { save.music = +e.target.value; SND.setMusic(save.music); });
$('vsfx').addEventListener('input', e => { save.sfx = +e.target.value; SND.setSfx(save.sfx); });
$('vq').addEventListener('change', e => { save.quality = +e.target.value; buildComposer(); writeSave(); });
$('reset').addEventListener('click', () => { if (confirm('Erase all progress and start over?')) { localStorage.removeItem(SAVE_KEY); location.reload(); } });

// ---------- loop ----------
let last = performance.now(), dtS = 1 / 60;
function step(dt) {
  if (G.state === 'pause') return;   // the world behind the menu stays still
  G.t += dt;
  if (G.state === 'play') { G.saveT += dt; if (G.saveT >= 30) { G.saveT = 0; writeSave(true); } }
  updateHuman(dt);
  updateWorld(dt);
  if (G.state === 'play') { manageEggs(dt); manageClovers(dt); }
  updateNests(dt);
  updateDragons(dt);
  updateCamera(dt);
  grass.update(G.t, H.pivot.position);
  fx.update(dt, world.height);
  film.uniforms.time.value = G.t;
  hud(dt);
  if (Q.has('dbg')) { let d = $('dbg'); if (!d) { d = document.createElement('div'); d.id = 'dbg'; d.style.cssText = 'position:fixed;bottom:60px;left:10px;color:#0f0;font:13px monospace;z-index:30'; document.body.appendChild(d); } d.textContent = SND.debugInfo() + ` | fps ${(1 / dtS).toFixed(0)} pr ${renderer.getPixelRatio().toFixed(2)} calls ${renderer.info.render.calls} tris ${(renderer.info.render.triangles / 1000).toFixed(0)}k`; }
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
function frame(now) {
  requestAnimationFrame(frame);
  let dt = clamp((now - last) / 1000, 0, 0.1); last = now;
  dtS = lerp(dtS, dt, 0.2);
  if (G.state !== 'loading' && !MANUAL) { step(Math.min(dtS, 1 / 30)); render(); perf(dt); }
}
window.DE = { G, save, keys, step, render, camera, renderer, scene, begin, SND, get H() { return H; }, get world() { return world; }, get sky() { return sky; }, nests, dragons, wildEggs, carried, clovers, spawnWildEgg, spawnDragon, addCarried, damageEgg, hatch, addXP, openModal, closeModal, interact, findAction, writeSave, fx: () => fx, rollEgg, luck };

// ---------- test scenes (?demo=...) for screenshots ----------
function demo(kind) {
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  if (Q.has('tod')) save.tod = +Q.get('tod');
  if (kind === 'dragons') {
    G.pos.set(0, 0, 14); G.yaw = Math.PI; G.camYaw = 0; G.camDist = 4.6; G.camPitch = 0.12; G.lastDrag = 1e9;
    (Q.get('dsp') ? Q.get('dsp').split(',').map(Number) : [3, 12, 9, 4, 0]).forEach((sp, i) => { const d = spawnDragon({ sp, lvl: 4, shiny: i === 4, follow: false }, V(-4 + i * 2, 10.5)); d.yaw = Math.PI / 2 + (i % 2) * 0.5; d.waitT = 1e9; d.pop = 1; });
  } else if (kind === 'carry') {
    addCarried(rollEgg(3, 3)); G.pos.set(40, 0, 10); G.yaw = 0.3; G.camYaw = 0.3 + Math.PI - 0.7; G.camDist = 3.2; G.camPitch = 0.15; G.lastDrag = 1e9;
  } else if (kind === 'egg') {
    const w = wildEggs[0]; G.pos.set(w.x - 1.4, 0, w.z); G.yaw = Math.PI / 2; G.camYaw = -Math.PI / 2 + 0.6; G.camDist = 2.6; G.camPitch = 0.35; G.lastDrag = 1e9;
    for (let i = 0; i < 4; i++) spawnWildEgg({ x: w.x + 1 + i * 0.7, z: w.z + 1.2 + (i % 2) * 0.5 }, { sp: [5, 8, 10, 15][i], r: [1, 2, 3, 5][i], shiny: false, hp: 100 });
  } else if (kind === 'camp') {
    for (const sp of [0, 1, 3, 6]) spawnDragon({ sp, lvl: 2, shiny: false, follow: false }, V(Math.random() * 10 - 5, Math.random() * 10 - 5));
    nests[0].egg = rollEgg(2, 2); nests[0].t = 10; nests[0].dur = 60; showNestEgg(nests[0]);
    nests[1].egg = rollEgg(2, 2); nests[1].t = 58; nests[1].dur = 60; showNestEgg(nests[1]);
    G.pos.set(3, 0, 9); G.yaw = Math.PI; G.camYaw = 0.4; G.camDist = 9; G.camPitch = 0.45; G.lastDrag = 1e9;
  } else if (kind === 'icon') {
    G.pos.set(30, 0, 30); if (!Q.has('tod')) save.tod = 0.78;
    const d = spawnDragon({ sp: 11, lvl: 5, shiny: false, follow: false }, V(nests[0].x - 1.1, nests[0].z + 0.4)); d.yaw = -0.9; d.waitT = 1e9; d.pop = 1; d.cheer = 1e9;
    const n = nests[0]; n.egg = { sp: 15, r: 5, shiny: false, hp: 100 }; n.t = 0; n.dur = 1e9; showNestEgg(n);
    G.camTarget.set(n.x * 0.6 + 0.6, 0.75, n.z * 0.6 + 0.5); camInit = true; G.iconCam = true;
    setTimeout(() => scene.traverse(o => { if (o.isSprite && o.userData.set) o.visible = false; }), 500);
  } else if (kind === 'zone') {
    save.level = 10; const z = +(Q.get('z') || 3), r = ZONES[z].r0 + 12, a = 0.9;
    G.pos.set(Math.cos(a) * r, 0, Math.sin(a) * r); G.camYaw = a + 2; G.camPitch = 0.2; G.camDist = 5;
  }
  G.lastGround = undefined;
  if (Q.has('cy')) G.camYaw = G.yaw + +Q.get('cy');
  if (Q.has('cd')) G.camDist = +Q.get('cd');
  if (Q.has('cp')) G.camPitch = +Q.get('cp');
  G.lastDrag = 1e9;
  if (kind === 'zone') for (const w of world.walls) { w.open = zoneOpen(w.zone); }
  if (Q.has('modal')) { save.gold = 2400; save.dex[0] = { hatched: 1 }; save.dex[3] = { hatched: 2, shiny: 1 }; save.dex[9] = { hatched: 1 }; for (let i = 20; i < 256; i += 7) save.dex[i] = i % 3 ? { seen: 1 } : { hatched: 1 }; openModal(Q.get('modal')); }
  if (Q.has('hide')) document.querySelectorAll('.hud,#title').forEach(e => e.style.display = 'none');
}

// ---------- boot ----------
(async () => {
  try {
    await loadStep('shaping the valley', 5);
    world = buildWorld(scene);
    await loadStep('raising the sky', 35);
    sky = buildSky(scene, renderer);
    await loadStep('sowing the grass', 45);
    grass = buildGrass(scene, world);
    await loadStep('building your camp', 55);
    base = buildBase(scene, world);
    nests.push(...base.nests);
    fx = makeFX(scene);
    buildComposer(); syncSettings();
    await loadStep('waking the explorer', 62);
    await loadHuman();
    await loadStep('hiding the eggs', 92);
    // restore
    // the newest CAMP_MAX that were out come back out; everyone else stays resting in the cabin
    const keep = new Set(save.dragons.map((d, i) => [d, i]).filter(([d]) => d.out !== false).sort((a, b) => (b[0].follow ? 1e9 : b[0].t || b[1]) - (a[0].follow ? 1e9 : a[0].t || a[1])).slice(0, CAMP_MAX).map(([d]) => d));
    save.dragons.forEach((d, i) => { d.t ||= i + 1; });
    for (const d of [...save.dragons].sort((a, b) => a.t - b.t)) { const a = Math.random() * 6.28, r = 5 + Math.random() * 10; spawnDragon(d.follow && !keep.has(d) ? { ...d, follow: false } : d, new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), keep.has(d)); }
    save.nests.forEach((n, i) => { if (n && nests[i]) { Object.assign(nests[i], { egg: n.egg, t: n.t, dur: n.dur, hatching: 0 }); showNestEgg(nests[i]); } });
    for (const e of save.carried) addCarried(e);
    if (!save.stats.found) {   // the first egg waits just down the first trail
      const pts = world.trails[0]; const [x, z] = pts.find(([x, z]) => Math.hypot(x, z) > 46) || pts[10];
      const a = Math.atan2(z, x) + 1.57;
      spawnWildEgg({ x: x + Math.cos(a) * 2.5, z: z + Math.sin(a) * 2.5 }, { sp: Math.floor(Math.random() * 3), r: 0, shiny: false, hp: 100 });
    }
    for (let i = 0; i < targetEggs(); i++) spawnWildEgg();
    for (const w of world.walls) { w.open = zoneOpen(w.zone); w.k = w.open ? 0 : 1; }
    G.ground = world.height(G.pos.x, G.pos.z);
    G.state = 'title';
    sky.update(save.tod, 0, G.pos);
    document.body.classList.add('ready');
    if (AUTO || Q.has('demo')) begin();
    if (Q.has('demo')) demo(Q.get('demo'));
    requestAnimationFrame(t => { last = t; frame(t); });
  } catch (e) { console.error(e); $('loadtext').textContent = 'Could not load: ' + e.message; }
})();
