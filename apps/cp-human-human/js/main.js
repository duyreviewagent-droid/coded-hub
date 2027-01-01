// HUMAN — you are a person walking on an endless flat black floor.
// Real motion capture (idle / walk / run / sneak / nod / head shake) on a photographic human model,
// blended by speed with the stride phase kept in sync so the feet stay planted.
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
import { retarget, analyse, boneMap } from './rig.js';
import * as SND from './audio.js';

const Q = new URLSearchParams(location.search);
const AUTO = Q.has('auto'), LOWQ = Q.has('lowq'), MANUAL = Q.has('manual');   // manual: tests drive step() themselves
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const wrapPi = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const dampAngle = (a, b, k, dt) => a + wrapPi(b - a) * (1 - Math.exp(-k * dt));

// ---------- save ----------
const SAVE_KEY = 'human.save.v1';
const save = (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })();
save.steps ||= 0; save.dist ||= 0; save.time ||= 0;
save.music ??= 0.7; save.sfx ??= 1; save.quality ??= (LOWQ ? 0 : 2); save.shake ??= true;
function writeSave(flash) {
  save.x = G.pos.x; save.z = G.pos.z; save.yaw = G.yaw;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { }
  if (flash) { const s = $('saved'); s.classList.remove('show'); void s.offsetWidth; s.classList.add('show'); }
}

// ---------- renderer ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.FogExp2(0x000000, 0.045);
const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 200);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.28;

// Lights travel with the person like a film crew's rig: a soft key, a cool rim behind and a faint fill.
const rig = new THREE.Group(); scene.add(rig);
const key = new THREE.SpotLight(0xfff1e2, 80, 30, 0.34, 0.75, 1.6);
key.position.set(3.2, 6.5, 3.4); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.00012; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
key.shadow.camera.near = 2; key.shadow.camera.far = 16;
rig.add(key, key.target);
const rim = new THREE.SpotLight(0xbfd6ff, 60, 30, 0.3, 0.8, 1.6); rim.position.set(-2.8, 4.2, -4.2); rig.add(rim, rim.target);
const rim2 = new THREE.SpotLight(0xffe0c4, 26, 30, 0.3, 0.8, 1.6); rim2.position.set(3.6, 2.6, -3.8); rig.add(rim2, rim2.target);
const fill = new THREE.HemisphereLight(0x9aa6b8, 0x050505, 0.18); scene.add(fill);
key.target.position.set(0, 0.9, 0);
for (const l of [rim, rim2]) l.target.position.set(0, 1.45, 0);   // rims graze the body, not the floor (their floor glare turned the black grey)

// ---------- the floor: matte-gloss black, world-fixed micro texture so you can feel yourself move ----------
function floorTextures() {
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data;
  const r = document.createElement('canvas'); r.width = r.height = N;
  const rg = r.getContext('2d'), rimg = rg.createImageData(N, N), rd = rimg.data;
  // tileable value noise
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
    const base = 3 + n0 * 2 + n1 * 1.5 + n3 * 1.5;
    const speck = n3 > 0.95 ? 4 : 0;
    const o = (j * N + i) * 4;
    d[o] = d[o + 1] = d[o + 2] = base + speck; d[o + 3] = 255;
    const rough = 0.56 + n0 * 0.06 + n1 * 0.05 + n2 * 0.04 + (n3 > 0.92 ? 0.05 : 0);
    rd[o] = rd[o + 1] = rd[o + 2] = clamp(rough, 0, 1) * 255; rd[o + 3] = 255;
  }
  // a few long faint scuffs
  g.putImageData(img, 0, 0); rg.putImageData(rimg, 0, 0);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 60; k++) {
    const x = rnd() * N, y = rnd() * N, a = rnd() * Math.PI, L = 20 + rnd() * 90;
    for (const [ctx2, col] of [[g, 'rgba(22,22,22,0.2)'], [rg, 'rgba(255,255,255,0.1)']]) {
      ctx2.strokeStyle = col; ctx2.lineWidth = 0.6 + rnd() * 1.2; ctx2.beginPath();
      ctx2.moveTo(x, y); ctx2.quadraticCurveTo(x + Math.cos(a) * L * 0.5 + rnd() * 6, y + Math.sin(a) * L * 0.5, x + Math.cos(a) * L, y + Math.sin(a) * L); ctx2.stroke();
    }
  }
  const mk = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: mk(c, true), rough: mk(r, false) };
}
const FLOOR = 240, TILE = 3;   // texture repeats every 3 m
const floorGeo = new THREE.PlaneGeometry(FLOOR, FLOOR); floorGeo.rotateX(-Math.PI / 2);
const ft = floorTextures();
for (const t of [ft.map, ft.rough]) t.repeat.set(FLOOR / TILE, FLOOR / TILE);
let mirror = null;
const floorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: ft.map, roughnessMap: ft.rough, roughness: 1, metalness: 0, transparent: true, opacity: 0.9, depthWrite: false, envMapIntensity: 0.08 });
floorMat.envMap = scene.environment;   // own envMap, so its tiny envMapIntensity applies (scene.environment ignores it and greyed the floor)
const floor = new THREE.Mesh(floorGeo, floorMat); floor.receiveShadow = true; floor.renderOrder = 1;
const shadowCatcher = new THREE.Mesh(floorGeo, new THREE.ShadowMaterial({ opacity: 0.75, depthWrite: false })); shadowCatcher.receiveShadow = true; shadowCatcher.renderOrder = 2;
const floorGroup = new THREE.Group(); floorGroup.add(floor, shadowCatcher); scene.add(floorGroup);
function buildMirror() {
  if (mirror) { floorGroup.remove(mirror); mirror.dispose(); mirror = null; }
  if (save.quality < 1 || Q.has('nomirror')) { floorMat.opacity = 1; return; }
  floorMat.opacity = 0.9;
  const s = save.quality >= 2 ? 0.6 : 0.4;
  mirror = new Reflector(new THREE.PlaneGeometry(40, 40), { textureWidth: innerWidth * s, textureHeight: innerHeight * s, color: 0x8c8c8c, clipBias: 0.002 });
  mirror.material.depthWrite = false;   // the floor layers must always draw over it (16-bit depth can't separate them)
  mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.0005; mirror.renderOrder = 0;
  floorGroup.add(mirror);
}
// soft contact darkening under the feet (the shadow alone is too faint on black)
const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, fog: false }));
blob.position.y = 0.001; blob.renderOrder = 3; scene.add(blob);

// ---------- post: bloom, then film grain / vignette / a touch of lens fringing ----------
let composer, bloom, film;
const FilmShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.035 }, res: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, grain; uniform vec2 res; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5; float r2 = dot(c,c);
      vec2 off = c * r2 * 0.006;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= mix(1.0, 0.42, smoothstep(0.05, 0.62, r2 * 1.6));
      float n = h(vUv * res + fract(time) * 91.7) - 0.5;
      col += n * grain * (0.35 + 0.65 * (1.0 - dot(col, vec3(0.333))));
      gl_FragColor = vec4(col, 1.0);
    }`,
};
function buildComposer() {
  // Low: 1x · Medium: 1.25x + 4x MSAA · High: full Retina sharpness · Ultra: High + ambient occlusion.
  // On a Retina screen at 2x the pixels are already tiny, so MSAA is skipped there: it cost ~30% for no visible gain.
  const pr = Math.min(devicePixelRatio, save.quality >= 2 ? 2 : save.quality >= 1 ? 1.25 : 1);
  renderer.setPixelRatio(pr);
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: save.quality >= 1 && pr < 1.5 && !Q.has('nomsaa') ? 4 : 0 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  if (save.quality >= 3 && !Q.has('noao')) {   // ambient occlusion: dark creases in clothes, contact where shoes meet the floor
    const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
    ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1.2, scale: 1.1, samples: 12 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    ao.blendIntensity = 0.9;
    composer.addPass(ao);
  }
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.18, 0.5, 0.92);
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
  pos: new THREE.Vector3(save.x || 0, 0, save.z || 0), yaw: save.yaw || 0,
  speed: 0, turnRate: 0, lean: 0, pitchLean: 0, phase: 0, idleT: 0, stamina: 1, winded: false, exertion: 0,
  camYaw: (save.yaw || 0) + Math.PI, camPitch: 0.2, camDist: 4.4, camTarget: new THREE.Vector3(), lastDrag: -99,
  look: 0, glance: 0, glanceT: 4, blinkT: 2, blink: 0,
  emote: null, emoteT: 0, sneak: 0, saveT: 0, frozen: false,
  jump: { st: 'ground', t: 0, y: 0, vy: 0, vy0: 3, impact: 0, w: 0, wS: 0, wA: 0, wL: 0, clipS: 0, clipL: 0, runAt: 0 }, jumpReq: false,
};
const keys = new Set();
let H = null;   // the human

// ---------- load the human ----------
const loader = new GLTFLoader();
const loadGLB = url => new Promise((res, rej) => loader.load(url, res, e => { if (e.total) $('loadbar').style.width = (e.loaded / e.total * 100) + '%'; }, rej));
async function loadHuman() {
  const [body, motion, moves] = await Promise.all([loadGLB('models/human.glb'), loadGLB('models/motion.glb'), loadGLB('models/human-base-animations.glb')]);
  const root = body.scene;
  const morphs = [];
  root.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      const m = o.material; if (m) { m.envMapIntensity = 1; if (m.map) m.map.anisotropy = 8; }
      if (o.morphTargetDictionary) morphs.push(o);
    }
  });
  const B = boneMap(root);
  root.updateMatrixWorld(true);
  const restFootY = B.LeftFoot.getWorldPosition(new THREE.Vector3()).y;
  const want = ['idle', 'walk', 'run', 'sneak_pose', 'agree', 'headShake'];
  const clips = retarget(motion.scene, motion.animations.filter(a => want.includes(a.name)), root);
  // put locomotion feet exactly on the floor
  const info = {};
  for (const n of ['idle', 'walk', 'run']) {
    info[n] = analyse(root, clips[n], restFootY);
    const tr = clips[n].tracks.find(t => t.name.endsWith('.position'));
    for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= info[n].floorErr;
    // keep it truly in place (any drift would fight the movement code)
    const x0 = tr.values[0], z0 = tr.values[2];
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; }
  }
  // real jump capture (another skeleton): take-off, flight, landing; lined up with the walk clips' hips
  const jw = ['Idle_A', 'Jump_Start', 'Jump_air', 'Jump_Land'];
  const jc = retarget(moves.scene, moves.animations.filter(a => jw.includes(a.name)), root);
  {
    const ref = clips.idle.tracks.find(t => t.name.endsWith('.position')).values;
    const ja = analyse(root, jc.Idle_A, restFootY);
    const iv = jc.Idle_A.tracks.find(t => t.name.endsWith('.position')).values;
    const dx = ref[0] - iv[0], dy = -ja.floorErr, dz = ref[2] - iv[2];
    for (const n of jw) {
      const tr = jc[n].tracks.find(t => t.name.endsWith('.position'));
      for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] += dx; tr.values[i + 1] += dy; tr.values[i + 2] += dz; }
    }
  }
  // sneak: a held additive pose, nod / shake: one-shot additive layers
  const sneak = THREE.AnimationUtils.makeClipAdditive(THREE.AnimationUtils.subclip(clips.sneak_pose, 'sneak', 2, 3, 30));
  const agree = THREE.AnimationUtils.makeClipAdditive(clips.agree);
  const shake = THREE.AnimationUtils.makeClipAdditive(clips.headShake);
  for (const c of [sneak, agree, shake]) c.tracks = c.tracks.filter(t => !t.name.endsWith('.position'));

  const pivot = new THREE.Group(); pivot.add(root); scene.add(pivot);
  const mixer = new THREE.AnimationMixer(root);
  const A = {};
  for (const [n, c] of [['idle', clips.idle], ['walk', clips.walk], ['run', clips.run]]) { A[n] = mixer.clipAction(c); A[n].play(); A[n].setEffectiveWeight(n === 'idle' ? 1 : 0); }
  for (const [n, c] of [['jStart', jc.Jump_Start], ['jAir', jc.Jump_air], ['jLand', jc.Jump_Land]]) { A[n] = mixer.clipAction(c); A[n].play(); A[n].setEffectiveWeight(0); }
  for (const [n, c] of [['sneak', sneak], ['agree', agree], ['shake', shake]]) { const a = mixer.clipAction(c); a.blendMode = THREE.AdditiveAnimationBlendMode; a.play(); a.setEffectiveWeight(0); A[n] = a; }
  mixer.timeScale = 0;   // times are driven by hand
  const findMorph = names => { for (const m of morphs) for (const n of names) if (n in m.morphTargetDictionary) return true; return false; };
  H = { root, pivot, mixer, A, B, info, morphs, jumpDur: { land: jc.Jump_Land.duration }, hasBlink: findMorph(['eyeBlinkLeft', 'eyesClosed', 'eyeBlink_L']), idleT: 0, emoteDur: { agree: agree.duration, shake: shake.duration } };
  const vw = info.walk.speed, vr = info.run.speed;
  H.vw = vw; H.vr = vr;
  H.offW = info.walk.strike / info.walk.duration; H.offR = info.run.strike / info.run.duration;
  console.log('rig', JSON.stringify({ walk: info.walk, run: info.run, idle: info.idle.floorErr, morphs: morphs.map(m => Object.keys(m.morphTargetDictionary).length) }));
}

// ---------- input ----------
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
addEventListener('keydown', e => {
  if (e.metaKey) return;
  if (G.state === 'title') { if (e.code === 'Enter' || e.code === 'Space') begin(); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); e.preventDefault(); return; }
  if (G.state !== 'play') return;
  keys.add(e.code);
  if (e.code === 'Space' && !e.repeat) G.jumpReq = true;
  if (e.code === 'KeyN' && !e.repeat) startEmote('agree');
  if (e.code === 'KeyH' && !e.repeat) startEmote('shake');
  if (e.code === 'KeyM' && !e.repeat) { save.music = save.music > 0 ? 0 : 0.7; SND.setMusic(save.music); syncSettings(); writeSave(); }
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
  G.camYaw -= (e.clientX - lastX) * 0.006; G.camPitch = clamp(G.camPitch + (e.clientY - lastY) * 0.004, -0.05, 1.2);
  lastX = e.clientX; lastY = e.clientY; G.lastDrag = G.t;
});
canvas.addEventListener('wheel', e => { G.camDist = clamp(G.camDist * Math.exp(e.deltaY * 0.0012), 1.6, 12); e.preventDefault(); }, { passive: false });

function startEmote(n) {
  if (G.emote) return;
  G.emote = n; G.emoteT = 0;
  SND.cloth(0.5);
}

// ---------- the person ----------
const tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
let autoTurn = 0, autoMode = 0, autoT = 0;
function inputDir() {
  let x = 0, y = 0;
  for (const k of keys) if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; }
  if (AUTO) {   // autopilot for screenshots: wanders, sometimes runs, sometimes stops
    autoT -= 1 / 60;
    if (autoT <= 0) { autoMode = [0, 1, 1, 1, 2, 2][Math.floor(Math.random() * 6)]; autoTurn = (Math.random() - 0.5) * 1.6; autoT = 2 + Math.random() * 4; }
    if (Math.random() < 0.006) G.jumpReq = true;
    if (autoMode === 0) return null;
    const a = G.yaw + autoTurn * 0.6;
    return { a, run: autoMode === 2, sneak: false };
  }
  if (!x && !y) return null;
  // camera-relative: up = away from the camera
  const fwd = G.camYaw + Math.PI;
  const a = fwd + Math.atan2(-x, y);
  return { a, run: keys.has('ShiftLeft') || keys.has('ShiftRight'), sneak: keys.has('KeyC') || keys.has('ControlLeft') };
}

let prevPhase = 0;
function updateHuman(dt) {
  const inp = G.state === 'play' ? inputDir() : null;
  const sneaking = !!(inp && inp.sneak) || (G.state === 'play' && (keys.has('KeyC') || keys.has('ControlLeft')));
  G.sneak = damp(G.sneak, sneaking ? 1 : 0, 5, dt);
  // stamina: running tires you out; you get your breath back walking or standing
  const wantsRun = inp && inp.run && !G.winded && !sneaking;
  let target = 0;
  if (inp) {
    target = wantsRun ? H.vr : sneaking ? H.vw * 0.55 : H.vw;
    const err = Math.abs(wrapPi(inp.a - G.yaw));
    target *= lerp(1, 0.25, smooth(0.9, 2.6, err));      // slow down to turn around, like people do
  }
  // ---- jumping, from real motion capture ----
  // prep: sink into the crouch, then drive up through the legs (Jump_Start 0 -> take-off frame)
  // air:  physics moves the body; the capture tucks the knees and reaches for the floor again
  // land: Jump_Land absorbs it (deeper the harder you land) and hands back to walking
  const J = G.jump, runNow = smooth(H.vw, H.vr, G.speed), TAKE = 0.23;
  if (G.jumpReq) {
    G.jumpReq = false;
    if (J.st === 'ground' || (J.st === 'land' && J.clipL > 0.45)) {
      J.st = 'prep'; J.t = 0; J.runAt = runNow;
      J.dip = lerp(0.2, 0.05, runNow);            // a run carries straight into the take-off
      J.from = lerp(0.025, 0.08, runNow);          // how deep the crouch goes (clip time; 0 = deepest)
    }
  }
  const airborne = J.st === 'air';
  let jw = 0;
  if (J.st === 'prep') {
    J.t += dt;
    if (J.t < J.dip) { J.clipS = J.from; jw = smooth(0, J.dip, J.t); }
    else { J.clipS = Math.min(TAKE, J.from + (J.t - J.dip) * (1 + J.runAt * 0.6)); jw = 1; }
    J.wS = jw; J.wA = 0; J.wL = 0;
    if (J.clipS >= TAKE) {
      J.st = 'air'; J.t = 0; J.vy0 = J.vy = 3.0 + 0.35 * J.runAt - G.sneak * 0.6;
      G.stamina = Math.max(0, G.stamina - 0.05);
      SND.jump(J.runAt);
    }
  } else if (J.st === 'air') {
    J.t += dt;
    J.vy -= 9.81 * dt; J.y += J.vy * dt;
    const flight = 2 * J.vy0 / 9.81;
    J.clipS = TAKE + clamp(J.t / flight, 0, 1) * (1.3 - TAKE);
    // time until the feet touch: start reaching with the landing pose just before
    const tg = (J.vy + Math.sqrt(Math.max(0, J.vy * J.vy + 2 * 9.81 * Math.max(0, J.y)))) / 9.81;
    J.wL = 1 - smooth(0, 0.1, tg);
    // a quarter of the body's own carriage stays in, so the arms don't fling out like a cartoon
    jw = lerp(lerp(0.75, 0.6, J.runAt), 1, J.wL);
    J.wS = (jw - J.wL) * lerp(0.6, 0.45, J.runAt); J.wA = jw - J.wL - J.wS;
    J.clipL = 0;
    if (J.y <= 0 && J.vy < 0) {
      J.impact = -J.vy; J.y = 0; J.vy = 0; J.st = 'land'; J.t = 0; J.clipL = 0.03;
      J.landW = clamp(0.15 + J.impact * 0.14, 0.35, 0.95) * (1 - 0.4 * J.runAt);
      G.speed *= lerp(0.55, 0.85, J.runAt); save.steps++;
      SND.land(J.impact, J.runAt);
    }
  } else if (J.st === 'land') {
    J.clipL += dt * lerp(1, 1.5, J.runAt) * (inp ? 1.25 : 1);
    const fade = 1 - smooth(0.4, 0.95, J.clipL);
    jw = lerp(1, J.landW, smooth(0, 0.12, J.clipL)) * fade;
    J.wS = J.wA = 0; J.wL = jw;
    if (fade <= 0.001) { J.st = 'ground'; jw = 0; }
  }
  J.w = jw;

  const accel = airborne ? 0 : target > G.speed ? (G.speed > H.vw ? 2.2 : 2.8) : 4.5;   // no pushing off thin air
  const prevSpeed = G.speed;
  G.speed = G.speed + clamp(target - G.speed, -accel * dt, accel * dt);
  const fwdAcc = (G.speed - prevSpeed) / Math.max(dt, 1e-3);
  const running = smooth(H.vw, H.vr, G.speed);
  G.stamina = clamp(G.stamina + (running > 0.5 ? -dt / 14 : dt / (G.speed > 0.3 ? 9 : 6)), 0, 1);
  if (G.stamina <= 0) G.winded = true;
  if (G.winded && G.stamina > 0.35) G.winded = false;
  G.exertion = damp(G.exertion, Math.max(running, (1 - G.stamina) * 0.9), running > 0.5 ? 0.5 : 0.18, dt);

  // turning
  let turn = 0;
  if (inp) {
    const maxRate = lerp(4.2, 2.6, smooth(0, H.vr, G.speed));
    turn = clamp(wrapPi(inp.a - G.yaw) * 6, -maxRate, maxRate);
  }
  if (airborne) turn *= 0.2;
  G.turnRate = damp(G.turnRate, turn, 10, dt);
  G.yaw = wrapPi(G.yaw + G.turnRate * dt);
  G.pos.x += Math.sin(G.yaw) * G.speed * dt;
  G.pos.z += Math.cos(G.yaw) * G.speed * dt;
  const moved = G.speed * dt;
  save.dist += moved;

  // body lean into turns and accelerations
  G.lean = damp(G.lean, clamp(-G.turnRate * G.speed * 0.035, -0.16, 0.16), 6, dt);
  G.pitchLean = damp(G.pitchLean, (clamp(airborne ? 0 : fwdAcc * 0.018, -0.05, 0.07) + running * 0.03) * (1 - J.w), 8, dt);
  H.pivot.position.copy(G.pos);
  H.pivot.rotation.set(G.pitchLean, G.yaw, G.lean, 'YXZ');

  // locomotion blend: idle -> walk -> run, one shared stride phase
  // turning on the spot: people step their feet round instead of swivelling, so animate a slow walk
  const s = Math.max(G.speed, airborne ? 0 : Math.min(Math.abs(G.turnRate) * 0.32, 0.8)), vw = H.vw, vr = H.vr;
  const Lw = vw * H.info.walk.duration, Lr = vr * H.info.run.duration;
  let wi, ww, wr, cyc;
  if (s <= vw) { const a = smooth(0, vw * 0.6, s); wi = 1 - a; ww = a; wr = 0; cyc = Lw; }
  else { const b = clamp((s - vw) / (vr - vw), 0, 1); wi = 0; ww = 1 - b; wr = b; cyc = lerp(Lw, Lr, b); }
  if (sneaking) cyc *= lerp(1, 0.62, G.sneak);           // sneaking = shorter steps
  const rate = airborne ? 0 : (wi < 0.98 ? Math.max(s, 0.45) : s) / cyc;   // legs hold their stride in the air
  prevPhase = G.phase;
  G.phase = (G.phase + rate * dt) % 1;
  const A = H.A;
  A.walk.time = ((G.phase + H.offW) % 1) * H.info.walk.duration;
  A.run.time = ((G.phase + H.offR) % 1) * H.info.run.duration;
  H.idleT += dt * (1 + G.exertion * 0.6);                // heavier breathing idle when tired
  A.idle.time = H.idleT % H.info.idle.duration;
  const lw = 1 - J.w;                                     // weights must add up to 1 or the bind pose leaks in
  A.idle.setEffectiveWeight(wi * lw); A.walk.setEffectiveWeight(ww * lw); A.run.setEffectiveWeight(wr * lw);
  A.jStart.time = Math.min(J.clipS, A.jStart.getClip().duration - 0.001); A.jStart.setEffectiveWeight(J.wS);
  A.jAir.time = (J.t * 0.8) % A.jAir.getClip().duration; A.jAir.setEffectiveWeight(J.wA);
  A.jLand.time = Math.min(J.clipL, H.jumpDur.land - 0.001); A.jLand.setEffectiveWeight(J.wL);
  A.sneak.time = 0; A.sneak.setEffectiveWeight(G.sneak * (1 - wr) * lw);

  // emotes (nod = N, shake head = H)
  for (const n of ['agree', 'shake']) A[n].setEffectiveWeight(0);
  if (G.emote) {
    G.emoteT += dt; const D = H.emoteDur[G.emote];
    A[G.emote].time = Math.min(G.emoteT, D - 0.001);
    A[G.emote].setEffectiveWeight(smooth(0, 0.25, G.emoteT) * (1 - smooth(D - 0.35, D, G.emoteT)));
    if (G.emoteT >= D) G.emote = null;
  }
  H.mixer.update(0);

  // footsteps: left heel lands at phase 0, right at 0.5
  const loco = 1 - wi;
  const crossed = p => (prevPhase < p && G.phase >= p) || (prevPhase > G.phase && (p === 0 ? true : G.phase >= p));
  if (loco > 0.25 && J.w < 0.5 && G.state === 'play') {
    for (const [p, side] of [[0.02, -1], [0.52, 1]]) {
      if (crossed(p)) {
        save.steps++;
        SND.step({ speed: s, run: running, sneak: G.sneak, side, pan: side * 0.15 });
      }
    }
  }
  // stopping: the last foot comes down to meet the other one
  if (!airborne && J.st !== 'land' && prevSpeed > 0.5 && G.speed <= 0.5 && target === 0 && G.state === 'play') SND.step({ speed: 0.6, run: 0, sneak: G.sneak, side: 0, soft: true });

  // head: looks where you are turning; glances around now and then when standing still
  G.idle = inp ? 0 : (G.idle || 0) + dt;
  G.glanceT -= dt;
  if (G.glanceT <= 0) { G.glance = G.idle > 3 ? (Math.random() - 0.5) * 1.3 : 0; G.glanceT = 2.5 + Math.random() * 4; }
  const lookTarget = inp ? clamp(wrapPi(inp.a - G.yaw) * 0.6, -0.7, 0.7) : G.glance;
  G.look = damp(G.look, lookTarget, 3.5, dt);
  addYaw(H.B.Neck, G.look * 0.4); addYaw(H.B.Head, G.look * 0.6);
  // the mocap holds its chin a little high when moving; people watch the ground ahead
  LEFT.set(Math.cos(G.yaw), 0, -Math.sin(G.yaw));
  addTurn(H.B.Head, LEFT, ((ww * 0.06 + wr * 0.1) + G.sneak * 0.08) * (1 - J.w));
  H.pivot.position.y = J.y;

  // blinking
  if (H.hasBlink) {
    G.blinkT -= dt;
    if (G.blinkT <= 0) { G.blink = 0.0001; G.blinkT = 1.8 + Math.random() * 4.5; }
    if (G.blink > 0) { G.blink += dt; if (G.blink > 0.16) G.blink = 0; }
    const v = G.blink > 0 ? Math.sin(G.blink / 0.16 * Math.PI) : 0;
    for (const m of H.morphs) for (const n of ['eyeBlinkLeft', 'eyeBlinkRight', 'eyesClosed', 'eyeBlink_L', 'eyeBlink_R']) { const i = m.morphTargetDictionary[n]; if (i !== undefined) m.morphTargetInfluences[i] = v; }
  }
  blob.position.set(G.pos.x, 0.001, G.pos.z);
  blob.scale.setScalar(1 + J.y * 0.9); blob.material.opacity = clamp(1 - J.y * 1.3, 0.25, 1);
  SND.body({ speed: s, run: running, exertion: G.exertion, phase: G.phase, sneak: G.sneak });
}
const LEFT = new THREE.Vector3();
function addYaw(bone, a) { addTurn(bone, UP, a); }
function addTurn(bone, axis, a) {
  if (!bone || Math.abs(a) < 1e-4) return;
  bone.parent.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(tmpQ);
  tmpQ2.setFromAxisAngle(axis, a);
  tmpQ.premultiply(tmpQ2);
  bone.parent.getWorldQuaternion(tmpQ2).invert();
  bone.quaternion.copy(tmpQ2.multiply(tmpQ));
}

// ---------- camera: a steady operator following you ----------
const camPos = new THREE.Vector3(), look = new THREE.Vector3();
let camInit = false;
function updateCamera(dt) {
  const tgt = new THREE.Vector3(G.pos.x, 1.32 - G.sneak * 0.18 + G.jump.y * 0.45, G.pos.z);
  if (!camInit) { G.camTarget.copy(tgt); camInit = true; }
  G.camTarget.x = damp(G.camTarget.x, tgt.x, 5, dt);
  G.camTarget.z = damp(G.camTarget.z, tgt.z, 5, dt);
  G.camTarget.y = damp(G.camTarget.y, tgt.y, 3, dt);
  if (G.state === 'title') { G.camYaw += dt * 0.08; }
  else if (G.t - G.lastDrag > 1.6 && G.speed > 0.3) {
    // drift back behind the person while they move (not while turning on the spot)
    // only when heading roughly away from the lens: following a sideways or toward-camera walk
    // would keep changing what "left" means and send you round in circles
    const away = Math.abs(wrapPi(G.yaw - (G.camYaw + Math.PI)));
    G.camYaw = dampAngle(G.camYaw, G.yaw + Math.PI, 0.55 * smooth(0.3, 2, G.speed) * smooth(0.7, 0.25, away), dt);
  }
  const t = G.t, sh = save.shake ? 1 : 0;
  const sway = sh * (0.006 + G.speed * 0.0016);
  const yaw = G.camYaw + Math.sin(t * 0.37) * sway + Math.sin(t * 0.91 + 1) * sway * 0.5;
  const pitch = G.camPitch + Math.sin(t * 0.53 + 2) * sway * 0.6;
  const dist = G.camDist * (G.state === 'title' ? 1.15 : 1);
  camPos.set(G.camTarget.x + Math.sin(yaw) * Math.cos(pitch) * dist, G.camTarget.y + Math.sin(pitch) * dist, G.camTarget.z + Math.cos(yaw) * Math.cos(pitch) * dist);
  camPos.y = Math.max(camPos.y, 0.2);
  camera.position.copy(camPos);
  look.copy(G.camTarget); look.y -= 0.12;
  camera.lookAt(look);
  // lights + floor follow; floor snaps to whole texture tiles so its pattern stays fixed to the world
  rig.position.set(G.pos.x, 0, G.pos.z);
  rig.rotation.y = Math.atan2(camPos.x - G.pos.x, camPos.z - G.pos.z);
  floorGroup.position.set(Math.round(G.pos.x / TILE) * TILE, 0, Math.round(G.pos.z / TILE) * TILE);
  if (mirror) mirror.position.set(G.pos.x - floorGroup.position.x, -0.0005, G.pos.z - floorGroup.position.z);
}

// ---------- HUD ----------
const fmt = n => n.toLocaleString('en-US');
function hud() {
  $('steps').textContent = fmt(save.steps);
  $('dist').textContent = save.dist < 1000 ? `${save.dist.toFixed(0)} m` : `${(save.dist / 1000).toFixed(2)} km`;
  const st = $('stamina');
  st.style.opacity = G.stamina < 0.995 ? 1 : 0;
  st.firstElementChild.style.width = (G.stamina * 100) + '%';
  st.classList.toggle('winded', G.winded);
  $('pace').textContent = G.speed < 0.15 ? 'standing' : G.sneak > 0.5 ? 'sneaking' : G.speed > H.vw * 1.25 ? 'running' : 'walking';
}

// ---------- states ----------
function begin() {
  if (G.state !== 'title') return;
  SND.init(); SND.setMusic(save.music); SND.setSfx(save.sfx); SND.start();
  G.state = 'play';
  document.body.classList.add('playing');
  $('title').classList.add('gone');
  setTimeout(() => $('help').classList.add('fade'), 9000);
}
function togglePause() {
  if (G.state === 'play') { G.state = 'pause'; keys.clear(); $('pause').classList.add('show'); SND.pause(true); writeSave(); }
  else if (G.state === 'pause') { G.state = 'play'; $('pause').classList.remove('show'); SND.pause(false); }
}
$('title').addEventListener('click', begin);
$('resume').addEventListener('click', togglePause);
function syncSettings() {
  $('vmusic').value = save.music; $('vsfx').value = save.sfx; $('vq').value = save.quality; $('vshake').checked = save.shake;
}
$('vmusic').addEventListener('input', e => { save.music = +e.target.value; SND.setMusic(save.music); writeSave(); });
$('vsfx').addEventListener('input', e => { save.sfx = +e.target.value; SND.setSfx(save.sfx); writeSave(); });
$('vq').addEventListener('change', e => { save.quality = +e.target.value; buildComposer(); buildMirror(); writeSave(); });
$('vshake').addEventListener('change', e => { save.shake = e.target.checked; writeSave(); });
$('reset').addEventListener('click', () => { if (confirm('Reset steps and distance?')) { save.steps = 0; save.dist = 0; save.time = 0; writeSave(); hud(); } });

// ---------- loop ----------
let last = performance.now(), dtS = 1 / 60;
function step(dt) {
  if (G.state === 'pause') return;      // the world behind the menu stays exactly still
  G.t += dt;
  if (G.state === 'play') {
    save.time += dt;
    G.saveT += dt;
    if (G.saveT >= 30) { G.saveT = 0; writeSave(true); }
  }
  updateHuman(dt);
  updateCamera(dt);
  film.uniforms.time.value = G.t;
  hud();
  if (Q.has('dbg')) { let d = $('dbg'); if (!d) { d = document.createElement('div'); d.id = 'dbg'; d.style.cssText = 'position:fixed;top:10px;left:10px;color:#0f0;font:14px monospace;z-index:9'; document.body.appendChild(d); } d.textContent = SND.debugInfo() + ` | fps ${(1 / dtS).toFixed(0)} pr ${renderer.getPixelRatio().toFixed(2)} dpr ${devicePixelRatio} q ${save.quality}`; }
}
function render() { composer.render(); }
// anti-stutter: if frames keep running slow, render fewer pixels instead of dropping frames
let perfT = 0, perfN = 0, perfSum = 0;
function perf(dt) {
  if (G.state === 'pause' || dt > 0.09 || Q.has('noadapt')) return;          // ignore hitches from tab switches
  perfSum += dt; perfN++; perfT += dt;
  if (perfT < 2.5) return;
  const avg = perfSum / perfN; perfT = perfSum = perfN = 0;
  const pr = renderer.getPixelRatio();
  // only for a real slowdown, and never blurrier than a normal (non-Retina) screen
  if (avg > 1 / 40 && pr > 1) { renderer.setPixelRatio(Math.max(1, pr - 0.25)); resize(); }
}
function frame(now) {
  requestAnimationFrame(frame);
  // smooth the frame time so a hitch doesn't make the person jump
  let dt = clamp((now - last) / 1000, 0, 0.1); last = now;
  dtS = lerp(dtS, dt, 0.2);
  const use = Math.min(dtS, 1 / 30);
  if (G.state !== 'loading' && !MANUAL) { step(use); render(); perf(dt); }
}
window.HUMAN = { G, keys, save, step, render, camera, renderer, scene, key, rim, rim2, fill, floorMat, film: () => film, bloom: () => bloom, get H() { return H; }, begin, SND };

buildComposer(); buildMirror(); syncSettings();
loadHuman().then(() => {
  G.state = 'title';
  document.body.classList.add('ready');
  if (AUTO) begin();
  requestAnimationFrame(t => { last = t; frame(t); });
}).catch(e => { console.error(e); $('loadtext').textContent = 'Could not load: ' + e.message; });
