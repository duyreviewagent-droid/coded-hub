// Tower, To, Threshold — a rage climb. HUMAN's person (same model, same real motion capture) on a tower
// of dark slabs spiralling up into the black. Two checkpoints. Fall more than a few metres and you go
// back down: to your last checkpoint, or all the way to the bottom.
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
import { createTower } from './tower.js';
import { PHYS, SECTIONS, gapBetween, corners, reach } from './level.js';
import * as SND from './audio.js';

const Q = new URLSearchParams(location.search);
const BOT = Q.has('bot'), LOWQ = Q.has('lowq'), MANUAL = Q.has('manual'), FRESH = Q.has('fresh');
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const wrapPi = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const dampAngle = (a, b, k, dt) => a + wrapPi(b - a) * (1 - Math.exp(-k * dt));

// ---------- save ----------
const SAVE_KEY = 'ttt.save.v1';
const save = (() => { if (FRESH) return {}; try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })();
save.cp ||= 0; save.time ||= 0; save.falls ||= 0; save.jumps ||= 0; save.lost ||= 0; save.best ||= 0; save.wins ||= 0;
save.music ??= 0.7; save.sfx ??= 1; save.quality ??= (LOWQ ? 0 : 2); save.shake ??= true; save.hc ??= false;
function writeSave(flash) {
  if (G.grounded && G.state === 'play') { save.x = G.pos.x; save.y = G.pos.y; save.z = G.pos.z; save.yaw = G.yaw; }
  if (!FRESH) try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { }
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
scene.fog = new THREE.FogExp2(0x000000, 0.032);
const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 260);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.3;

// HUMAN's film-crew lighting travels with you: a soft key, two rims, plus a wide work light from above
// so you can see the next few slabs in the dark.
const rig = new THREE.Group(); scene.add(rig);
const key = new THREE.SpotLight(0xfff1e2, 90, 34, 0.42, 0.75, 1.5);
key.position.set(3.2, 7.5, 3.4); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.00012; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
key.shadow.camera.near = 2; key.shadow.camera.far = 22;
rig.add(key, key.target);
const rim = new THREE.SpotLight(0xbfd6ff, 60, 30, 0.3, 0.8, 1.6); rim.position.set(-2.8, 4.2, -4.2); rig.add(rim, rim.target);
const rim2 = new THREE.SpotLight(0xffe0c4, 26, 30, 0.3, 0.8, 1.6); rim2.position.set(3.6, 2.6, -3.8); rig.add(rim2, rim2.target);
const work = new THREE.SpotLight(0xdfe4ee, 70, 40, 0.95, 0.9, 1.4); work.position.set(0, 10, 0); rig.add(work, work.target);
const fill = new THREE.HemisphereLight(0x9aa6b8, 0x050505, 0.22); scene.add(fill);
key.target.position.set(0, 0.9, 0); work.target.position.set(0, -1, 0);
for (const l of [rim, rim2]) l.target.position.set(0, 1.45, 0);

// ---------- the floor at the foot of the tower: HUMAN's matte-gloss black ----------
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
    const o = (j * N + i) * 4;
    d[o] = d[o + 1] = d[o + 2] = 3 + n0 * 2 + n1 * 1.5 + n3 * 1.5 + (n3 > 0.95 ? 4 : 0); d[o + 3] = 255;
    rd[o] = rd[o + 1] = rd[o + 2] = clamp(0.56 + n0 * 0.06 + n1 * 0.05 + n2 * 0.04 + (n3 > 0.92 ? 0.05 : 0), 0, 1) * 255; rd[o + 3] = 255;
  }
  g.putImageData(img, 0, 0); rg.putImageData(rimg, 0, 0);
  const mk = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: mk(c, true), rough: mk(r, false) };
}
const FLOOR = 240, TILE = 3;
const floorGeo = new THREE.PlaneGeometry(FLOOR, FLOOR); floorGeo.rotateX(-Math.PI / 2);
const ft = floorTextures();
for (const t of [ft.map, ft.rough]) t.repeat.set(FLOOR / TILE, FLOOR / TILE);
let mirror = null;
const floorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: ft.map, roughnessMap: ft.rough, roughness: 1, metalness: 0, transparent: true, opacity: 0.9, depthWrite: false, envMapIntensity: 0.08 });
floorMat.envMap = scene.environment;   // own envMap, or envMapIntensity is ignored and the floor goes grey (HUMAN)
const floor = new THREE.Mesh(floorGeo, floorMat); floor.receiveShadow = true; floor.renderOrder = 1;
const shadowCatcher = new THREE.Mesh(floorGeo, new THREE.ShadowMaterial({ opacity: 0.75, depthWrite: false })); shadowCatcher.receiveShadow = true; shadowCatcher.renderOrder = 2;
const floorGroup = new THREE.Group(); floorGroup.add(floor, shadowCatcher); scene.add(floorGroup);
function buildMirror() {
  if (mirror) { floorGroup.remove(mirror); mirror.dispose(); mirror = null; }
  if (save.quality < 1 || Q.has('nomirror')) { floorMat.opacity = 1; return; }
  floorMat.opacity = 0.9;
  const s = save.quality >= 2 ? 0.6 : 0.4;
  mirror = new Reflector(new THREE.PlaneGeometry(60, 60), { textureWidth: innerWidth * s, textureHeight: innerHeight * s, color: 0x8c8c8c, clipBias: 0.002 });
  mirror.material.depthWrite = false;
  mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.0005; mirror.renderOrder = 0;
  floorGroup.add(mirror);
}
// a soft dark spot on whatever is under you — vital for judging where you'll land
const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }));
blob.renderOrder = 3; scene.add(blob);

// wind streaks (only seen during gusts)
const WN = 160;
const windGeo = new THREE.BufferGeometry(); windGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(WN * 6), 3));
const windLines = new THREE.LineSegments(windGeo, new THREE.LineBasicMaterial({ color: 0xcfd8e6, transparent: true, opacity: 0, depthWrite: false }));
windLines.frustumCulled = false; scene.add(windLines);
const windP = Array.from({ length: WN }, () => ({ x: 0, y: 0, z: 0, life: 0 }));

// ---------- post: bloom, then HUMAN's film grain / vignette / fringing ----------
let composer, bloom, film;
const FilmShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.035 }, res: { value: new THREE.Vector2(1, 1) }, red: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, grain, red; uniform vec2 res; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5; float r2 = dot(c,c);
      vec2 off = c * r2 * (0.006 + red * 0.03);
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= mix(1.0, 0.42 - red * 0.3, smoothstep(0.05, 0.62, r2 * 1.6));
      col = mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))), red * 0.7);   // the colour drains out while you fall
      float n = h(vUv * res + fract(time) * 91.7) - 0.5;
      col += n * (grain + red * 0.05) * (0.35 + 0.65 * (1.0 - dot(col, vec3(0.333))));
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
    ao.blendIntensity = 0.9;
    composer.addPass(ao);
  }
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.55, 0.85);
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

// ---------- the tower ----------
const T = createTower(scene);
const TOP = T.top;

// ---------- state ----------
const G = {
  state: 'loading', t: 0,
  pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0,
  grounded: true, ground: null, lastGroundY: 0, coyote: 0, jumpBuf: 0, jumpHeld: false, knockT: 0,
  speed: 0, turnRate: 0, lean: 0, pitchLean: 0, phase: 0, look: 0, blinkT: 2, blink: 0,
  camYaw: 0, camPitch: 0.3, camDist: 5.4, camTarget: new THREE.Vector3(), camK: 1, lastDrag: -99,
  emote: null, emoteT: 0, saveT: 0, failT: 0, failFrom: 0, failCam: new THREE.Vector3(), red: 0,
  gustT: 0, gust: 0, gustOn: false, bannerT: 0, local: null,
  jump: { st: 'ground', t: 0, w: 0, wS: 0, wA: 0, wL: 0, clipS: 0, clipL: 0, runAt: 0, landW: 0, fromJump: false },
};
const keys = new Set();
let H = null;

function placeAt(s) {
  G.pos.set(s.x, s.y, s.z); G.vel.set(0, 0, 0); G.yaw = s.yaw; G.grounded = true; G.lastGroundY = s.y;
  G.ground = T.ground(s.x, s.y + 0.05, s.z).piece; G.jump.st = 'ground'; G.jump.w = 0; G.knockT = 0;
  G.camYaw = s.yaw + Math.PI + outwardBias(s.x, s.z, s.yaw); G.camTarget.set(s.x, s.y + 1.32, s.z); G.camK = 1;
}
function outwardBias(x, z, yaw) {   // look from a little outside the spiral, so the column isn't in the way
  const out = Math.atan2(x, z);     // direction away from the column (same convention as yaw)
  return clamp(wrapPi(out - (yaw + Math.PI)), -0.7, 0.7) * 0.55;
}

// ---------- load the human (HUMAN's model and motion capture) ----------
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
  const clips = retarget(motion.scene, motion.animations.filter(a => ['idle', 'walk', 'run', 'agree', 'headShake'].includes(a.name)), root);
  const info = {};
  for (const n of ['idle', 'walk', 'run']) {
    info[n] = analyse(root, clips[n], restFootY);
    const tr = clips[n].tracks.find(t => t.name.endsWith('.position'));
    for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= info[n].floorErr;
    const x0 = tr.values[0], z0 = tr.values[2];
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; }
  }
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
  const agree = THREE.AnimationUtils.makeClipAdditive(clips.agree);
  const shake = THREE.AnimationUtils.makeClipAdditive(clips.headShake);
  for (const c of [agree, shake]) c.tracks = c.tracks.filter(t => !t.name.endsWith('.position'));
  const pivot = new THREE.Group(); pivot.add(root); scene.add(pivot);
  const mixer = new THREE.AnimationMixer(root);
  const A = {};
  for (const [n, c] of [['idle', clips.idle], ['walk', clips.walk], ['run', clips.run]]) { A[n] = mixer.clipAction(c); A[n].play(); A[n].setEffectiveWeight(n === 'idle' ? 1 : 0); }
  for (const [n, c] of [['jStart', jc.Jump_Start], ['jAir', jc.Jump_air], ['jLand', jc.Jump_Land]]) { A[n] = mixer.clipAction(c); A[n].play(); A[n].setEffectiveWeight(0); }
  for (const [n, c] of [['agree', agree], ['shake', shake]]) { const a = mixer.clipAction(c); a.blendMode = THREE.AdditiveAnimationBlendMode; a.play(); a.setEffectiveWeight(0); A[n] = a; }
  mixer.timeScale = 0;
  const findMorph = names => { for (const m of morphs) for (const n of names) if (n in m.morphTargetDictionary) return true; return false; };
  H = { root, pivot, mixer, A, B, info, morphs, jumpDur: { land: jc.Jump_Land.duration }, hasBlink: findMorph(['eyeBlinkLeft', 'eyesClosed', 'eyeBlink_L']), idleT: 0, emoteDur: { agree: agree.duration, shake: shake.duration } };
  H.vw = info.walk.speed; H.vr = info.run.speed;
  H.offW = info.walk.strike / info.walk.duration; H.offR = info.run.strike / info.run.duration;
}

// ---------- input ----------
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
addEventListener('keydown', e => {
  if (e.metaKey) return;
  if (G.state === 'title') { if (e.code === 'Enter') ($('cont').style.display !== 'none' ? $('cont') : $('new')).click(); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); e.preventDefault(); return; }
  if (G.state !== 'play') return;
  keys.add(e.code);
  if (e.code === 'Space' && !e.repeat) { G.jumpBuf = 0.14; }
  if (e.code === 'KeyR' && !e.repeat) respawn(true);
  if (e.code === 'KeyM' && !e.repeat) { save.music = save.music > 0 ? 0 : 0.7; SND.setMusic(save.music); syncSettings(); writeSave(); }
  if (e.code === 'KeyV' && !e.repeat) { G.camYaw = G.yaw + Math.PI + outwardBias(G.pos.x, G.pos.z, G.yaw); G.lastDrag = -99; }
  if (MOVE[e.code] || e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
let dragging = false, lastX = 0, lastY = 0;
canvas.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointerup', e => { dragging = false; try { canvas.releasePointerCapture(e.pointerId); } catch { } });
canvas.addEventListener('pointermove', e => {
  if (!dragging || G.state !== 'play') return;
  G.camYaw -= (e.clientX - lastX) * 0.006; G.camPitch = clamp(G.camPitch + (e.clientY - lastY) * 0.004, -0.15, 1.3);
  lastX = e.clientX; lastY = e.clientY; G.lastDrag = G.t;
});
canvas.addEventListener('wheel', e => { G.camDist = clamp(G.camDist * Math.exp(e.deltaY * 0.0012), 2.2, 14); e.preventDefault(); }, { passive: false });

function startEmote(n) { if (G.emote) return; G.emote = n; G.emoteT = 0; }

function inputDir() {
  if (BOT) return botInput();
  let x = 0, y = 0;
  for (const k of keys) if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; }
  if (!x && !y) return null;
  const fwd = G.camYaw + Math.PI;   // camera-relative: up = away from the camera
  return { a: fwd + Math.atan2(-x, y), walk: keys.has('ShiftLeft') || keys.has('ShiftRight') };
}
const jumpHeld = () => BOT ? bot.hold : keys.has('Space');

// ---------- test bot: climbs by itself (?bot=1), to prove the tower in the real physics ----------
const bot = { hold: false, target: 0, wait: 0, last: null, stuck: 0, bestId: -1 };
function botInput() { return leanIntoWind(botMove()); }
// lean into a gust: add an inward push to whatever the bot wanted
function leanIntoWind(inp) {
  if (G.gust < 0.05 || !G.grounded) return inp;
  const r = Math.hypot(G.pos.x, G.pos.z) || 1, k = G.gust * 1.25;
  let vx = -G.pos.x / r * k, vz = -G.pos.z / r * k;
  if (inp) { const v = inp.v ?? H.vr; vx += Math.sin(inp.a) * v; vz += Math.cos(inp.a) * v; }
  return { a: Math.atan2(vx, vz), v: Math.min(H.vr, Math.hypot(vx, vz)) };
}
function botMove() {
  const P = T.P, cur = G.grounded ? G.ground : null;
  if (cur) bot.target = cur.d.id + 1; else if (G.grounded) bot.target = 0;   // on the floor: start again
  else if (G.ground && G.ground.d.bounce) bot.target = G.ground.d.id + 1;   // bounced: go for the next one
  const tp = P[Math.min(bot.target, P.length - 1)];
  bot.bestId = Math.max(bot.bestId, cur ? cur.d.id : -1);
  if (!tp) return null;
  // aim at the target's centre (the door, once on the last slab)
  let tx = tp.x, tz = tp.z;
  if (cur && cur.d.id === P.length - 1) { tx = T.doorPos.x; tz = T.doorPos.z; }
  const a = Math.atan2(tx - G.pos.x, tz - G.pos.z);
  if (!G.grounded) {   // in the air: steer so you come down on the middle of it
    bot.hold = G.vel.y > 0;
    const h = Math.max(0, G.pos.y - tp.y), vy = G.vel.y, tl = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * PHYS.g * h))) / PHYS.g;
    return { a, v: Math.min(H.vr, Math.hypot(tx - G.pos.x, tz - G.pos.z) / Math.max(tl, 0.08)) };
  }
  if (cur && cur.d.id === P.length - 1) return { a };
  bot.hold = false;
  if (cur && cur.d.bounce) { G.jumpBuf = 0.1; return null; }   // hop to set the pad off
  if (!cur) {   // on the floor: run at the first slab and hop up
    if (Math.hypot(tx - G.pos.x, tz - G.pos.z) < 2.2) { G.jumpBuf = 0.1; bot.hold = true; }
    return { a };
  }
  // how far to the target slab, and how far up
  const me = [[G.pos.x - 0.01, G.pos.z - 0.01], [G.pos.x + 0.01, G.pos.z - 0.01], [G.pos.x + 0.01, G.pos.z + 0.01], [G.pos.x - 0.01, G.pos.z + 0.01]];
  const tf = corners({ x: tp.x, z: tp.z, yaw: tp.yaw, len: tp.d.kind === 'spin' ? tp.d.dep : tp.d.len, dep: tp.d.dep });
  const dist = gapBetween(me, tf), up = tp.y - G.pos.y;
  // wait for moving / phasing slabs to come round
  const curF = cur ? corners({ x: cur.x, z: cur.z, yaw: cur.yaw, len: cur.d.len, dep: cur.d.dep }) : me;
  const gapNow = gapBetween(curF, tf);
  if (!tp.solid || tp.crState !== 'ok' || (tp.d.kind === 'blink' && blinkSoon(tp))) return null;
  if (gapNow > reach(up) * 0.85 || up > 1.0) return null;
  // jumping onto a sweeper slab: wait until the arm has just gone past where you'll land
  const tsw = T.S.find(s => s.piece === tp.d.id);
  if (tsw) {
    const ahead = wrapPi(Math.atan2(-(G.pos.z - tsw.z), G.pos.x - tsw.x) - tsw.ang) * Math.sign(tsw.speed);
    const tArm = ((ahead % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / Math.abs(tsw.speed);
    if (tArm < 1.4 && bot.phase === 'go') return null;
  }
  if (dist < 0.02 && up < PHYS.stepUp) return { a };
  // a sweeper on this slab: hop over the arm as it comes round
  const sw = T.S.find(s => s.piece === cur.d.id);
  if (sw) {
    const dx = G.pos.x - sw.x, dz = G.pos.z - sw.z;
    const ahead = wrapPi(Math.atan2(-dz, dx) - sw.ang) * Math.sign(sw.speed);   // how far the arm still has to turn to reach me
    const halfW = Math.atan2(PHYS.bodyR + 0.12, Math.hypot(dx, dz));   // the arm reaches your body this much before your middle
    if (ahead > -halfW && (ahead - halfW) / Math.abs(sw.speed) < 0.16 && Math.hypot(dx, dz) < sw.arm + 0.4) { G.jumpBuf = 0.1; bot.hold = true; }
  }
  // a run-up: on landing, step back across the slab first, then sprint at the gap
  if (cur && bot.last !== cur) { bot.last = cur; bot.phase = 'back'; bot.backT = 0; }
  if (cur && bot.phase === 'back') {
    bot.backT += 1 / 60;
    const room = Math.min(cur.d.len, cur.d.dep) / 2 - 0.3;
    const bx = cur.x - Math.sin(a) * room, bz = cur.z - Math.cos(a) * room;
    const bd = Math.hypot(bx - G.pos.x, bz - G.pos.z);
    if (bd > 0.12 && bot.backT < 1.5 && !['spin', 'crumble', 'ice'].includes(cur.d.kind)) return { a: Math.atan2(bx - G.pos.x, bz - G.pos.z), walk: bd < 0.5 };
    bot.phase = 'go';
  }
  // walk round a sweeper's post rather than into it
  if (sw) {
    const px = sw.x - G.pos.x, pz = sw.z - G.pos.z, along = px * Math.sin(a) + pz * Math.cos(a);
    const side = px * Math.cos(a) - pz * Math.sin(a);
    if (along > 0 && along < 1.4 && Math.abs(side) < 0.6) return { a: a + (side > 0 ? -0.7 : 0.7), v: H.vr };   // post on the right → bear left
  }
  // jump when the ground ends just ahead, or the next slab is a step too high and close
  // only as fast as this jump needs: flight time × speed ≈ the gap plus half the landing slab
  const fly = (PHYS.vy0 + Math.sqrt(Math.max(0, PHYS.vy0 ** 2 - 2 * PHYS.g * Math.max(0, up)))) / PHYS.g;
  const land = Math.min(tp.d.len, tp.d.dep) * 0.5, v = clamp((dist + land) / fly, 1.3, H.vr);
  const probe = d => T.ground(G.pos.x + Math.sin(a) * d, G.pos.y, G.pos.z + Math.cos(a) * d, 0.02, 0.05).y < G.pos.y - 0.3;
  const fast = Math.hypot(G.vel.x, G.vel.z) > v * 0.85;
  if ((probe(0.3) && fast) || probe(0.1) || (up > PHYS.stepUp && dist < 0.8 && fast)) { G.jumpBuf = 0.1; bot.hold = true; }
  return { a, v };
}
function blinkSoon(p) { const per = 3.6 / p.d.speed, ph = ((G.t / per + p.d.phase) % 1 + 1) % 1; return ph > 0.7 - 1.0 / per; }

// ---------- the person ----------
const tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), LEFT = new THREE.Vector3();
let prevPhase = 0;
const surfaceOf = p => !p ? 'stone' : p.d.kind === 'ice' ? 'ice' : (p.d.kind === 'move' || p.d.kind === 'spin') ? 'metal' : 'stone';

function updatePlayer(dt) {
  const J = G.jump, ctl = G.state === 'play';
  const inp = ctl ? inputDir() : null;
  const onIce = G.grounded && G.ground && G.ground.d.kind === 'ice';
  // ---- where you want to go ----
  const vmax = inp ? (inp.v ?? (inp.walk ? H.vw : H.vr)) : 0;
  const wx = inp ? Math.sin(inp.a) * vmax : 0, wz = inp ? Math.cos(inp.a) * vmax : 0;
  let acc;
  if (G.grounded) acc = onIce ? (inp ? 2.2 : 0.7) : (inp ? 11 : 16);
  else acc = !inp ? 0 : G.knockT > 0 ? 0.8 : 4.5;            // a little air control, none while you're sent flying
  {
    const dvx = wx - G.vel.x, dvz = wz - G.vel.z, dl = Math.hypot(dvx, dvz), mx = acc * dt;
    if (dl > mx) { G.vel.x += dvx / dl * mx; G.vel.z += dvz / dl * mx; } else { G.vel.x = wx; G.vel.z = wz; }
  }
  G.knockT = Math.max(0, G.knockT - dt);
  // ---- jumping ----
  G.jumpBuf -= dt; G.coyote -= dt;
  if (ctl && G.jumpBuf > 0 && (G.grounded || G.coyote > 0)) {
    G.jumpBuf = 0; G.coyote = 0;
    G.vel.y = PHYS.vy0; G.grounded = false; G.jumpHeld = true;
    J.st = 'air'; J.t = 0; J.fromJump = true; J.runAt = smooth(H.vw, H.vr, Math.hypot(G.vel.x, G.vel.z));
    save.jumps++;
    SND.jump(J.runAt);
  }
  if (G.jumpHeld && G.vel.y > 0 && !jumpHeld()) { G.vel.y *= 0.5; G.jumpHeld = false; }   // let go early = smaller hop
  if (G.vel.y <= 0) G.jumpHeld = false;
  if (!G.grounded) G.vel.y = Math.max(-34, G.vel.y - PHYS.g * dt);

  // ---- move, in small steps so nothing tunnels through a slab ----
  const travel = Math.max(Math.hypot(G.vel.x, G.vel.z), Math.abs(G.vel.y)) * dt;
  const n = Math.max(1, Math.ceil(travel / 0.15));
  const wind = windPush(dt);
  for (let i = 0; i < n; i++) {
    const sub = dt / n, prevY = G.pos.y;
    G.pos.x += (G.vel.x + wind.x) * sub; G.pos.z += (G.vel.z + wind.z) * sub;
    if (!G.grounded) G.pos.y += G.vel.y * sub;
    if (G.state === 'fail') {   // falling away: only the floor stops you now
      if (G.pos.y <= 0) { if (!G.failLanded) { G.failLanded = true; SND.impact(); shake(0.6); } G.pos.y = 0; G.vel.set(0, 0, 0); G.grounded = true; }
      continue;
    }
    T.push(G.pos); T.pushDoor(G.pos);
    if (!G.grounded) {
      if (G.vel.y > 0) {
        const c = T.ceiling(G.pos.x, G.pos.y + PHYS.height, G.pos.z);
        if (c !== null) { G.pos.y = c - PHYS.height - 0.01; G.vel.y = 0; }
      } else {
        const g = T.ground(G.pos.x, G.pos.y, G.pos.z, PHYS.footR, Math.max(0, prevY - G.pos.y) + 0.02);
        if (g.y >= G.pos.y) { landOn(g); }
      }
    } else {
      const g = T.ground(G.pos.x, G.pos.y, G.pos.z, PHYS.footR, PHYS.stepUp);
      if (g.y >= G.pos.y - 0.3) {
        if (g.y > G.pos.y + 0.05) SND.step({ speed: 1, soft: true, surface: surfaceOf(g.piece) });
        G.pos.y = g.y; if (g.piece !== G.ground) { G.ground = g.piece; T.touch(g.piece) && SND.crack(); checkSpot(); }
      } else {   // walked off the edge
        G.grounded = false; G.coyote = 0.12; G.vel.y = 0; G.ground = null;
        J.st = 'air'; J.t = 0; J.fromJump = false;
      }
    }
  }
  if (G.grounded && G.state === 'play') G.lastGroundY = G.pos.y;
  // sweeper arms
  if (G.state === 'play') {
    const hit = T.sweepHit(G.pos);
    if (hit) {
      G.vel.set(hit.vx, hit.vy, hit.vz); G.grounded = false; G.ground = null; G.knockT = 0.8;
      J.st = 'air'; J.t = 0; J.fromJump = false; SND.thwack(); shake(0.35);
    }
  }
  // messed up?
  if (G.state === 'play' && !G.grounded && G.pos.y < G.lastGroundY - PHYS.failDrop) startFail();
  if (G.state === 'play' && T.inDoor(G.pos)) win();

  // ---- facing: turn toward where you're going ----
  const hs = Math.hypot(G.vel.x, G.vel.z);
  let turn = 0;
  if (hs > 0.25 || inp) {
    const want = inp && (G.grounded || hs < 0.5) ? inp.a : Math.atan2(G.vel.x, G.vel.z);
    turn = clamp(wrapPi(want - G.yaw) * (G.grounded ? 9 : 3), -7, 7);
  }
  G.turnRate = damp(G.turnRate, turn, 12, dt);
  G.yaw = wrapPi(G.yaw + G.turnRate * dt);
  G.speed = G.grounded ? hs : G.speed;
  animate(dt, inp, hs);
}

function landOn(g) {
  const J = G.jump, impact = -G.vel.y;
  G.pos.y = g.y; G.vel.y = 0; G.grounded = true; G.ground = g.piece; G.knockT = 0;
  if (g.piece && g.piece.d.bounce) {   // bounce pads throw you straight back up
    G.vel.y = PHYS.bounce; G.grounded = false; G.lastGroundY = g.y; G.jumpHeld = false;
    J.st = 'air'; J.t = 0; J.fromJump = true; SND.boing();
    return;
  }
  J.st = 'land'; J.t = 0; J.clipL = 0.03; J.runAt = smooth(H.vw, H.vr, Math.hypot(G.vel.x, G.vel.z));
  J.landW = clamp(0.15 + impact * 0.09, 0.35, 0.95) * (1 - 0.4 * J.runAt);
  if (impact > 9) { G.vel.x *= 0.45; G.vel.z *= 0.45; shake(Math.min(0.5, impact * 0.03)); }
  else if (G.ground && G.ground.d.kind !== 'ice') { G.vel.x *= 0.85; G.vel.z *= 0.85; }
  SND.land(impact, surfaceOf(g.piece));
  if (T.touch(g.piece)) SND.crack();
  checkSpot();
}
// standing on a checkpoint?
function checkSpot() {
  const p = G.ground; if (!p || p.d.tag !== 'checkpoint' || save.hc) return;
  const c = T.CP.find(c => c.piece === p.d.id);
  if (c && c.n > save.cp) {
    save.cp = c.n; T.setCheckpoint(save.cp); SND.checkpoint(c.n); startEmote('agree');
    banner(`CHECKPOINT ${c.n}`, c.n === 1 ? 'one down. one to go.' : 'the last one. only the top is left.');
    writeSave(true); meterMarks();
  }
}

// gusts high in THRESHOLD: a warning swell, then a shove outward off the tower
function windPush(dt) {
  const out = { x: 0, z: 0 };
  const w = T.L.winds.find(w => G.pos.y > w.y0 && G.pos.y < w.y1);
  if (!w || G.state !== 'play') { if (G.gustOn) { G.gustOn = false; SND.gust(false); } G.gust = damp(G.gust, 0, 3, dt); return out; }
  const PER = 6.5;
  const before = G.gustT % PER; G.gustT += dt; const ph = G.gustT % PER;
  if (before < 3.6 && ph >= 3.6) SND.gustWarn();
  const on = ph > 4.6 && ph < 6.1;
  if (on !== G.gustOn) { G.gustOn = on; SND.gust(on); }
  G.gust = damp(G.gust, on ? 1 : 0, on ? 4 : 2, dt);
  const r = Math.hypot(G.pos.x, G.pos.z) || 1, k = G.gust * 1.2;
  out.x = G.pos.x / r * k; out.z = G.pos.z / r * k;
  return out;
}

// HUMAN's animation: one shared stride phase for idle/walk/run, real jump capture for take-off, air and landing
function animate(dt, inp, hs) {
  const J = G.jump, A = H.A, TAKE = 0.23;
  const airborne = !G.grounded;
  let jw = 0;
  if (airborne) {
    J.t += dt;
    // how long until the feet touch whatever is below
    const below = G.state === 'fail' ? 0 : T.ground(G.pos.x, G.pos.y, G.pos.z, PHYS.footR, 0.01).y;
    const h = Math.max(0, G.pos.y - below), vy = G.vel.y;
    const tg = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * PHYS.g * h))) / PHYS.g;
    J.clipS = J.fromJump ? TAKE + clamp(J.t / 0.75, 0, 1) * (1.3 - TAKE) : 1.3;
    J.wL = G.state === 'fail' ? 0 : 1 - smooth(0, 0.12, tg);
    jw = lerp(lerp(0.75, 0.6, J.runAt), 1, J.wL);
    if (J.t > 0.9) jw = 1;   // a long fall: all flail, no walking left in it
    J.wS = (jw - J.wL) * (J.fromJump ? lerp(0.6, 0.45, J.runAt) * (1 - smooth(0.5, 1.0, J.t)) : 0); J.wA = jw - J.wL - J.wS;
    J.clipL = 0;
  } else if (J.st === 'land') {
    J.clipL += dt * lerp(1, 1.5, J.runAt) * (inp ? 1.3 : 1);
    const fade = 1 - smooth(0.4, 0.95, J.clipL);
    jw = lerp(1, J.landW, smooth(0, 0.12, J.clipL)) * fade;
    J.wS = J.wA = 0; J.wL = jw;
    if (fade <= 0.001) { J.st = 'ground'; jw = 0; }
  } else J.st = 'ground';
  J.w = jw;

  const running = smooth(H.vw, H.vr, G.speed);
  G.lean = damp(G.lean, clamp(-G.turnRate * hs * 0.03, -0.14, 0.14), 6, dt);
  G.pitchLean = damp(G.pitchLean, running * 0.03 * (1 - J.w), 8, dt);
  H.pivot.position.copy(G.pos);
  H.pivot.rotation.set(G.pitchLean, G.yaw, G.lean, 'YXZ');

  const s = airborne ? G.speed : Math.max(hs, Math.min(Math.abs(G.turnRate) * 0.32, 0.8)), vw = H.vw, vr = H.vr;
  const Lw = vw * H.info.walk.duration, Lr = vr * H.info.run.duration;
  let wi, ww, wr, cyc;
  if (s <= vw) { const a = smooth(0, vw * 0.6, s); wi = 1 - a; ww = a; wr = 0; cyc = Lw; }
  else { const b = clamp((s - vw) / (vr - vw), 0, 1); wi = 0; ww = 1 - b; wr = b; cyc = lerp(Lw, Lr, b); }
  const onIce = G.grounded && G.ground && G.ground.d.kind === 'ice';
  // on ice the legs work harder than you move (slipping)
  const rate = airborne ? 0 : (wi < 0.98 ? Math.max(s, 0.45) : s) / cyc * (onIce && inp ? 1.25 : 1);
  prevPhase = G.phase;
  G.phase = (G.phase + rate * dt) % 1;
  A.walk.time = ((G.phase + H.offW) % 1) * H.info.walk.duration;
  A.run.time = ((G.phase + H.offR) % 1) * H.info.run.duration;
  H.idleT += dt;
  A.idle.time = H.idleT % H.info.idle.duration;
  const lw = 1 - J.w;   // weights must add up to 1 or the bind pose leaks in (HUMAN)
  A.idle.setEffectiveWeight(wi * lw); A.walk.setEffectiveWeight(ww * lw); A.run.setEffectiveWeight(wr * lw);
  A.jStart.time = Math.min(J.clipS, A.jStart.getClip().duration - 0.001); A.jStart.setEffectiveWeight(J.wS);
  A.jAir.time = (J.t * (G.state === 'fail' ? 1.6 : 0.8)) % A.jAir.getClip().duration; A.jAir.setEffectiveWeight(J.wA);
  A.jLand.time = Math.min(J.clipL, H.jumpDur.land - 0.001); A.jLand.setEffectiveWeight(J.wL);
  for (const n of ['agree', 'shake']) A[n].setEffectiveWeight(0);
  if (G.emote) {
    G.emoteT += dt; const D = H.emoteDur[G.emote];
    A[G.emote].time = Math.min(G.emoteT, D - 0.001);
    A[G.emote].setEffectiveWeight(smooth(0, 0.25, G.emoteT) * (1 - smooth(D - 0.35, D, G.emoteT)));
    if (G.emoteT >= D) G.emote = null;
  }
  H.mixer.update(0);

  const loco = 1 - wi;
  const crossed = p => (prevPhase < p && G.phase >= p) || (prevPhase > G.phase && (p === 0 ? true : G.phase >= p));
  if (loco > 0.25 && J.w < 0.5 && G.state === 'play' && G.grounded) {
    for (const [p, side] of [[0.02, -1], [0.52, 1]]) if (crossed(p)) SND.step({ speed: s, run: running, side, pan: side * 0.15, surface: surfaceOf(G.ground) });
  }
  // look where you're heading; when the next jump is above, glance up at it
  const lookTarget = inp ? clamp(wrapPi(inp.a - G.yaw) * 0.6, -0.7, 0.7) : 0;
  G.look = damp(G.look, lookTarget, 3.5, dt);
  addTurn(H.B.Neck, UP, G.look * 0.4); addTurn(H.B.Head, UP, G.look * 0.6);
  LEFT.set(Math.cos(G.yaw), 0, -Math.sin(G.yaw));
  addTurn(H.B.Head, LEFT, (ww * 0.06 + wr * 0.1) * (1 - J.w) + (G.state === 'fail' ? -0.4 : 0));
  if (H.hasBlink) {
    G.blinkT -= dt;
    if (G.blinkT <= 0) { G.blink = 0.0001; G.blinkT = 1.8 + Math.random() * 4.5; }
    if (G.blink > 0) { G.blink += dt; if (G.blink > 0.16) G.blink = 0; }
    const v = G.blink > 0 ? Math.sin(G.blink / 0.16 * Math.PI) : 0;
    for (const m of H.morphs) for (const nm of ['eyeBlinkLeft', 'eyeBlinkRight', 'eyesClosed', 'eyeBlink_L', 'eyeBlink_R']) { const i = m.morphTargetDictionary[nm]; if (i !== undefined) m.morphTargetInfluences[i] = v; }
  }
  // contact shadow on whatever is below
  const g = G.state === 'fail' ? { y: 0 } : T.ground(G.pos.x, G.pos.y + 0.01, G.pos.z, 0.05, 0.01);
  const hgt = G.pos.y - g.y;
  blob.position.set(G.pos.x, g.y + 0.004, G.pos.z);
  blob.scale.setScalar(1 + hgt * 0.35); blob.material.opacity = clamp(1 - hgt * 0.2, 0.2, 1);
  blob.visible = hgt < 8;
}
function addTurn(bone, axis, a) {
  if (!bone || Math.abs(a) < 1e-4) return;
  bone.parent.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(tmpQ);
  tmpQ2.setFromAxisAngle(axis, a);
  tmpQ.premultiply(tmpQ2);
  bone.parent.getWorldQuaternion(tmpQ2).invert();
  bone.quaternion.copy(tmpQ2.multiply(tmpQ));
}

// ---------- falling / respawning ----------
const TAUNTS = [
  'gravity remains undefeated.', 'the tower thanks you for your visit.', 'so close. not close enough.', 'down is also a direction.',
  'again.', 'you were doing so well.', 'the floor missed you.', 'breathe.', 'it\'s only a little further. it always is.',
  'every metre counts. those didn\'t.', 'nice view on the way down?', 'your shoes are fine. it\'s you.', 'the tower is patient.',
  'that slab will remember you.', 'one more try. that\'s what they all say.', 'the threshold isn\'t going anywhere.',
];
let tauntI = Math.floor(Math.random() * TAUNTS.length);
function startFail() {
  G.state = 'fail'; G.failT = 0; G.failFrom = G.lastGroundY; G.failLanded = false;
  G.failCam.copy(camera.position);
  save.falls++; G.knockT = 1;
  if (BOT) bot.fails = (bot.fails || []).concat([`${bot.target - 1}→${bot.target}`]);
  SND.fail();
  if (G.gustOn) { G.gustOn = false; SND.gust(false); }
}
function respawn(voluntary) {
  const n = save.hc ? 0 : save.cp;
  const s = T.spawnAt(n);
  if (!voluntary) save.lost += Math.max(0, G.failFrom - s.y);
  const lostNow = Math.max(0, (voluntary ? G.pos.y : G.failFrom) - s.y);
  placeAt(s);
  G.state = 'play'; G.red = 0;
  $('fade').classList.remove('on');
  SND.respawn();
  if (!voluntary) {
    banner(n ? `BACK TO CHECKPOINT ${n}` : 'BACK TO THE BOTTOM', `${lostNow > 0.5 ? '−' + lostNow.toFixed(0) + ' m · ' : ''}${TAUNTS[tauntI++ % TAUNTS.length]}`);
    setTimeout(() => startEmote('shake'), 700);
  } else banner(n ? `CHECKPOINT ${n}` : 'THE BOTTOM', 'started over');
  writeSave();
}

// ---------- camera: HUMAN's steady operator, plus it never lets the tower block the view ----------
const camPos = new THREE.Vector3(), lookAt = new THREE.Vector3(), want = new THREE.Vector3();
let shakeAmt = 0;
function shake(a) { if (save.shake) shakeAmt = Math.max(shakeAmt, a); }
function updateCamera(dt) {
  if (G.state === 'title') {
    // slow orbit round the person, looking up the tower
    G.camYaw += dt * 0.07;
    G.camTarget.set(G.pos.x, G.pos.y + 1.2, G.pos.z);
    const d = 6.5;
    camPos.set(G.camTarget.x + Math.sin(G.camYaw) * d, G.camTarget.y - 0.5, G.camTarget.z + Math.cos(G.camYaw) * d);
    camera.position.copy(camPos); lookAt.copy(G.camTarget); lookAt.y += 1.5; camera.lookAt(lookAt);
    lightsFollow();
    return;
  }
  if (G.state === 'fail') {
    // the camera stays where it was and watches you go
    camera.position.lerp(G.failCam, 1 - Math.exp(-4 * dt));
    lookAt.set(G.pos.x, G.pos.y + 0.9, G.pos.z);
    camera.lookAt(lookAt);
    lightsFollow();
    return;
  }
  const tgt = new THREE.Vector3(G.pos.x, G.pos.y + 1.32, G.pos.z);
  G.camTarget.x = damp(G.camTarget.x, tgt.x, 6, dt);
  G.camTarget.z = damp(G.camTarget.z, tgt.z, 6, dt);
  // follow jumps loosely (so the view doesn't bob) but drops quickly
  G.camTarget.y = damp(G.camTarget.y, tgt.y, tgt.y < G.camTarget.y - 0.8 ? 6 : 2.6, dt);
  const rot = (keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0);
  if (rot) { G.camYaw += rot * 2.2 * dt; G.lastDrag = G.t; }
  const hs = Math.hypot(G.vel.x, G.vel.z);
  if (G.t - G.lastDrag > 1.6 && hs > 0.4 && G.grounded) {
    // drift back behind you (and a little outside the spiral) while you head away from the lens
    const heading = Math.atan2(G.vel.x, G.vel.z);
    const away = Math.abs(wrapPi(heading - (G.camYaw + Math.PI)));
    const goal = heading + Math.PI + outwardBias(G.pos.x, G.pos.z, heading);
    G.camYaw = dampAngle(G.camYaw, goal, 0.8 * smooth(0.3, 2, hs) * smooth(1.0, 0.3, away), dt);
  }
  const t = G.t, sh = save.shake ? 1 : 0;
  const sway = sh * (0.005 + hs * 0.0012);
  shakeAmt = Math.max(0, shakeAmt - dt * 1.4);
  const sk = shakeAmt * shakeAmt * 0.15;
  const yaw = G.camYaw + Math.sin(t * 0.37) * sway + Math.sin(t * 0.91 + 1) * sway * 0.5 + (Math.random() - 0.5) * sk;
  const pitch = G.camPitch + Math.sin(t * 0.53 + 2) * sway * 0.6 + (Math.random() - 0.5) * sk;
  want.set(G.camTarget.x + Math.sin(yaw) * Math.cos(pitch) * G.camDist, G.camTarget.y + Math.sin(pitch) * G.camDist, G.camTarget.z + Math.cos(yaw) * Math.cos(pitch) * G.camDist);
  // pull in if a slab or the column is between you and the lens (in fast, back out slowly)
  const hit = T.rayHit(G.camTarget, want);
  G.camK = hit < G.camK ? hit : damp(G.camK, hit, 2, dt);
  camPos.copy(G.camTarget).lerp(want, Math.max(0.12, G.camK - 0.04));
  camPos.y = Math.max(camPos.y, 0.2);
  camera.position.copy(camPos);
  lookAt.copy(G.camTarget); lookAt.y -= 0.1;
  camera.lookAt(lookAt);
  lightsFollow();
}
function lightsFollow() {
  rig.position.copy(G.pos);
  rig.rotation.y = Math.atan2(camera.position.x - G.pos.x, camera.position.z - G.pos.z);
  floorGroup.position.set(Math.round(G.pos.x / TILE) * TILE, 0, Math.round(G.pos.z / TILE) * TILE);
  if (mirror) { mirror.position.set(G.pos.x - floorGroup.position.x, -0.0005, G.pos.z - floorGroup.position.z); mirror.visible = camera.position.y < 14; }
}

// ---------- wind streaks ----------
function updateWind(dt) {
  const a = windGeo.attributes.position.array, k = G.gust;
  windLines.material.opacity = k * 0.35;
  if (k < 0.01) return;
  const r0 = Math.hypot(G.pos.x, G.pos.z) || 1, ox = G.pos.x / r0, oz = G.pos.z / r0;
  for (let i = 0; i < WN; i++) {
    const p = windP[i];
    p.life -= dt;
    if (p.life <= 0) {
      const ang = Math.random() * Math.PI * 2, rr = 1 + Math.random() * 9;
      p.x = G.pos.x + Math.cos(ang) * rr - ox * 4; p.z = G.pos.z + Math.sin(ang) * rr - oz * 4; p.y = G.pos.y + (Math.random() - 0.3) * 5; p.life = 0.4 + Math.random() * 0.8;
    }
    const sp = 14 * k;
    p.x += ox * sp * dt; p.z += oz * sp * dt;
    const L = 0.6 + k * 0.8;
    a.set([p.x, p.y, p.z, p.x - ox * L, p.y, p.z - oz * L], i * 6);
  }
  windGeo.attributes.position.needsUpdate = true;
}

// ---------- HUD ----------
const fmtT = s => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
function meterMarks() {
  const m = $('meter');
  m.querySelectorAll('.cp,.lbl').forEach(e => e.remove());
  T.CP.forEach((c, i) => {
    const b = (c.y / TOP * 100) + '%';
    const d = document.createElement('div'); d.className = 'cp' + (!save.hc && save.cp > i ? ' on' : ''); d.style.bottom = b; m.appendChild(d);
    const l = document.createElement('div'); l.className = 'lbl'; l.style.bottom = b; l.textContent = save.hc ? '' : `CP ${i + 1}`; m.appendChild(l);
  });
  const l = document.createElement('div'); l.className = 'lbl'; l.style.top = '0'; l.textContent = 'THRESHOLD'; m.appendChild(l);
}
function hud() {
  const h = Math.max(0, G.pos.y);
  if (G.state === 'play') save.best = Math.max(save.best, h);
  $('hgt').textContent = h.toFixed(1) + ' m';
  $('bestv').textContent = save.best.toFixed(1) + ' m';
  $('falls').textContent = save.falls;
  $('clock').textContent = fmtT(save.time);
  $('hcflag').textContent = save.hc ? 'hardcore' : '';
  $('me').style.bottom = clamp(h / TOP * 100, 0, 100) + '%';
  $('best').style.bottom = clamp(save.best / TOP * 100, 0, 100) + '%';
}
let bannerTimer = 0;
function banner(t, s) {
  $('bt').textContent = t; $('bs').textContent = s || '';
  $('banner').classList.add('show');
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => $('banner').classList.remove('show'), 3800);
}

// ---------- states ----------
function begin(fresh) {
  if (G.state !== 'title') return;
  SND.init(); SND.setMusic(save.music); SND.setSfx(save.sfx); SND.start(); SND.reset(); SND.click();
  if (fresh) {
    Object.assign(save, { cp: 0, time: 0, falls: 0, jumps: 0, lost: 0, started: true, x: undefined, y: undefined, z: undefined });
    placeAt(T.start);
  }
  save.started = true;
  T.setCheckpoint(save.hc ? 0 : save.cp); meterMarks();
  G.state = 'play';
  document.body.classList.add('playing');
  $('title').classList.add('gone');
  setTimeout(() => $('help').classList.add('fade'), 12000);
  banner(fresh || G.pos.y < 1 ? 'TOWER' : SECTIONS[sectionAt(G.pos.y)].name, fresh ? 'climb.' : 'welcome back.');
  writeSave();
}
function sectionAt(y) { return y < SECTIONS[0].top ? 0 : y < SECTIONS[1].top ? 1 : 2; }
function togglePause() {
  if (G.state === 'play') { G.state = 'pause'; keys.clear(); $('pause').classList.add('show'); SND.pause(true); writeSave(); }
  else if (G.state === 'pause') { G.state = 'play'; $('pause').classList.remove('show'); SND.pause(false); }
}
function win() {
  G.state = 'win'; G.vel.set(0, 0, 0);
  $('fade').classList.add('white', 'on');
  SND.win();
  const time = save.time;
  save.wins++;
  const newBest = !save.bestTime || time < save.bestTime;
  if (newBest) save.bestTime = time;
  setTimeout(() => {
    $('wtime').textContent = fmtT(time); $('wfalls').textContent = save.falls; $('wjumps').textContent = save.jumps;
    $('wlost').textContent = save.lost.toFixed(0) + ' m'; $('wbest').textContent = fmtT(save.bestTime) + (newBest ? '  new' : '');
    $('wline').textContent = save.falls === 0 ? 'not a single fall. unreal.' : save.falls < 5 ? 'you made it through' : save.falls < 30 ? `${save.falls} falls. you kept getting up.` : `${save.falls} falls. stubborn. good.`;
    $('win').classList.add('show');
    document.body.classList.remove('playing');
  }, 2600);
  // the run is over: next climb starts from the bottom
  Object.assign(save, { cp: 0, started: false, x: undefined, y: undefined, z: undefined });
  writeSave();
}
$('again').addEventListener('click', () => {
  $('win').classList.remove('show'); $('fade').classList.remove('on');
  setTimeout(() => $('fade').classList.remove('white'), 900);
  G.state = 'title'; begin(true);
});
$('cont').addEventListener('click', () => begin(false));
$('new').addEventListener('click', () => {
  if (save.started && (save.cp > 0 || (save.y || 0) > 5) && !confirm('Start a new climb from the bottom? Your current climb will be lost.')) return;
  begin(true);
});
$('hc').addEventListener('change', e => { save.hc = e.target.checked; writeSave(); });
$('resume').addEventListener('click', togglePause);
$('totitle').addEventListener('click', () => { writeSave(); location.reload(); });
function syncSettings() { $('vmusic').value = save.music; $('vsfx').value = save.sfx; $('vq').value = save.quality; $('vshake').checked = save.shake; $('hc').checked = save.hc; }
$('vmusic').addEventListener('input', e => { save.music = +e.target.value; SND.setMusic(save.music); writeSave(); });
$('vsfx').addEventListener('input', e => { save.sfx = +e.target.value; SND.setSfx(save.sfx); writeSave(); });
$('vq').addEventListener('change', e => { save.quality = +e.target.value; buildComposer(); buildMirror(); writeSave(); });
$('vshake').addEventListener('change', e => { save.shake = e.target.checked; writeSave(); });

// ---------- loop ----------
let last = performance.now(), dtS = 1 / 60;
const sweepPrev = new Map();
function step(dt) {
  if (G.state === 'pause') return;   // the world behind the menu stays exactly still
  G.t += dt;
  if (G.state === 'play') {
    save.time += dt;
    G.saveT += dt;
    if (G.saveT >= 30) { G.saveT = 0; writeSave(true); }
  }
  // ride moving slabs: remember where you stand on it, move the tower, put you back on the same spot
  let ride = null;
  if (G.grounded && G.ground && G.state !== 'fail') { const [lx, lz] = T.toLocal(G.ground, G.pos.x, G.pos.z); ride = { p: G.ground, lx, lz, dy: G.pos.y - G.ground.y }; }
  T.update(G.t, dt, (ev, p) => {
    const d = Math.hypot(p.x - G.pos.x, p.y - G.pos.y, p.z - G.pos.z);
    if (ev === 'blinkOff') SND.blinkOff(d);
    if (ev === 'crumble' && d < 14) SND.crumble();
  });
  if (ride && ride.p.solid) {
    const [x, z] = T.toWorld(ride.p, ride.lx, ride.lz);
    G.pos.x = x; G.pos.z = z; G.pos.y = ride.p.y + ride.dy; G.yaw += ride.p.dyaw;
  }
  // sweeper whooshes as an arm passes near you
  for (const s of T.S) {
    const dx = G.pos.x - s.x, dz = G.pos.z - s.z, dist = Math.hypot(dx, dz);
    const diff = wrapPi(Math.atan2(-dz, dx) - s.ang), prev = sweepPrev.get(s);
    if (prev !== undefined && Math.sign(prev) !== Math.sign(diff) && Math.abs(diff) < 1 && Math.abs(G.pos.y - s.y) < 3) SND.whoosh(dist);
    sweepPrev.set(s, diff);
  }
  if (G.state !== 'title') updatePlayer(dt);
  else animate(dt, null, 0);
  if (G.state === 'fail') {
    G.failT += dt;
    G.red = Math.min(1, G.red + dt * 1.5);
    if (G.failT > 1.4) $('fade').classList.add('on');
    if (G.failT > 2.4) respawn(false);
  }
  updateCamera(dt);
  updateWind(dt);
  const sec = sectionAt(G.pos.y), y0 = sec ? SECTIONS[sec - 1].top : 0;
  SND.setStage(sec, clamp((G.pos.y - y0) / (SECTIONS[sec].top - y0), 0, 1));
  SND.world({ height: G.pos.y, fallSpeed: Math.max(0, -G.vel.y), falling: G.state === 'fail', gustOn: G.gustOn });
  film.uniforms.time.value = G.t;
  film.uniforms.red.value = G.state === 'fail' ? smooth(0, 1, G.red) : 0;
  hud();
  if (Q.has('dbg')) { let d = $('dbg'); if (!d) { d = document.createElement('div'); d.id = 'dbg'; d.style.cssText = 'position:fixed;top:10px;left:10px;color:#0f0;font:13px monospace;z-index:9;white-space:pre'; document.body.appendChild(d); } d.textContent = SND.debugInfo() + ` | fps ${(1 / dtS).toFixed(0)} pr ${renderer.getPixelRatio().toFixed(2)} q ${save.quality}\npiece ${G.ground ? G.ground.d.id + ' ' + G.ground.d.kind : '-'} y ${G.pos.y.toFixed(2)} vy ${G.vel.y.toFixed(1)} st ${G.state}${BOT ? ' bot→' + bot.target + ' best ' + bot.bestId : ''}`; }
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
  const use = Math.min(dtS, 1 / 30);
  if (G.state !== 'loading' && !MANUAL) { step(use); render(); perf(dt); }
}
// test hooks
window.TTT = {
  G, keys, save, step, render, camera, renderer, scene, T, bot, botMove, begin, SND, get H() { return H; },
  // put the person on slab i (or a checkpoint with 'cp1' / 'cp2', or the door with 'top')
  go(i) {
    const p = i === 'top' ? T.P[T.P.length - 1] : typeof i === 'string' ? T.P[T.CP[+i.slice(2) - 1].piece] : T.P[i];
    let x = p.x, z = p.z;
    if (T.S.some(s => s.piece === p.d.id)) { const k = p.d.len / 2 - 0.35; x -= -Math.sin(p.theta) * k; z -= Math.cos(p.theta) * k; }   // not on the sweeper's post
    placeAt({ x, y: p.y, z, yaw: -p.theta });
  },
};

buildComposer(); buildMirror(); syncSettings();
loadHuman().then(() => {
  // where you left off (or the bottom)
  if (save.started && save.y !== undefined) placeAt({ x: save.x, y: save.y, z: save.z, yaw: save.yaw || 0 });
  else placeAt(save.started ? T.spawnAt(save.hc ? 0 : save.cp) : T.start);
  T.setCheckpoint(save.hc ? 0 : save.cp);
  $('cont').style.display = save.started ? '' : 'none';
  if (!save.started) $('new').classList.add('main');
  $('rec').textContent = [save.wins ? `${save.wins} climb${save.wins > 1 ? 's' : ''} finished · best ${fmtT(save.bestTime)}` : '', save.best > 1 ? `highest ${save.best.toFixed(0)} m` : ''].filter(Boolean).join(' · ');
  G.state = 'title';
  G.camYaw = G.yaw + 2.4;
  document.body.classList.add('ready');
  if (BOT || Q.has('auto')) begin(!save.started || BOT);
  requestAnimationFrame(t => { last = t; frame(t); });
}).catch(e => { console.error(e); $('loadtext').textContent = 'Could not load: ' + e.message; });
