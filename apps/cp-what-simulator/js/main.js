// What-simulator — you are a human. Realistic skin, real motion capture, real places… and a body that is
// slightly (or very) wrong. Five maps, six silly things to do in each, and a lot of slapping.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { initAssets, loadModel, surface, plain, loadEnv, makeBackdrop } from './assets.js';
import { loadBase, Person, GARY, GARY_CLOTHES, PRESETS, LIMITS, randomBody } from './person.js';
import { buildGrass } from './grass.js';
import { World } from './world.js';
import { Props } from './props.js';
import { NPC, placePivot } from './npc.js';
import { MAPS } from './maps.js';
import * as SND from './audio.js';

const Q = new URLSearchParams(location.search);
const MANUAL = Q.has('manual'), FRESH = Q.has('fresh'), AUTO = Q.has('auto'), DBG = Q.has('dbg');
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const wrapPi = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const dampAngle = (a, b, k, dt) => a + wrapPi(b - a) * (1 - Math.exp(-k * dt));
const pick = a => a[Math.floor(Math.random() * a.length)];

// ---------- save ----------
const SAVE_KEY = 'whatsim.save.v1';
const save = (() => { if (FRESH) return {}; try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })();
save.tasks ||= {}; save.points ||= 0; save.body ||= { ...GARY }; save.bodyName ||= 'Gary';
save.music ??= 0.7; save.sfx ??= 1; save.quality ??= 2; save.map ??= 0;
function writeSave(flash) {
  if (!FRESH) try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { }
  if (flash) { const s = $('saved'); s.classList.remove('show'); void s.offsetWidth; s.classList.add('show'); }
}

// ---------- renderer ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
initAssets(renderer);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 2000);
const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = roomEnv;
const backdrop = makeBackdrop(); scene.add(backdrop); backdrop.visible = false;

const sun = new THREE.DirectionalLight(0xffffff, 3);
sun.castShadow = true; sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.03;
const SH = 14; Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 120 });
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xdfe8f4, 0x5a5040, 0.3); scene.add(hemi);
const sunDir = new THREE.Vector3(0.5, 1, 0.3).normalize();

// ---------- post: bloom + a light film look ----------
let composer, film;
const FilmShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, res: { value: new THREE.Vector2(1, 1) }, pop: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, pop; uniform vec2 res; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5; float r2 = dot(c,c);
      vec2 uv = vUv - c * pop * 0.04 * (1.0 - r2 * 2.0);
      vec2 off = c * r2 * (0.004 + pop * 0.02);
      vec3 col = vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b);
      col *= mix(1.0, 0.72, smoothstep(0.08, 0.7, r2 * 1.6));
      col += (h(vUv * res + fract(time) * 91.7) - 0.5) * 0.018;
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
    ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1.2, scale: 1.0, samples: 12 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    ao.blendIntensity = 0.8; composer.addPass(ao);
  }
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.18, 0.5, 0.92));
  composer.addPass(new OutputPass());
  film = new ShaderPass(FilmShader); composer.addPass(film);
  sun.shadow.mapSize.set(save.quality >= 2 ? 2048 : 1024, save.quality >= 2 ? 2048 : 1024);
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); film.uniforms.res.value.set(w, h); }
}
addEventListener('resize', resize);

// ---------- particles: puffs of smoke, sand, water, sparkle ----------
const puffTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const parts = [];
for (let i = 0; i < 160; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; scene.add(s); parts.push({ s, life: 0 }); }
let partI = 0;
function puff(x, y, z, { n = 10, color = 0xffffff, size = 0.5, grow = 1.5, speed = 1.5, up = 1, life = 1, g = 0, alpha = 0.7 } = {}) {
  for (let k = 0; k < n; k++) {
    const p = parts[partI++ % parts.length];
    p.s.visible = true; p.s.material.color.setHex(color); p.s.position.set(x, y, z);
    p.v = new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * up, (Math.random() - 0.5) * speed);
    p.life = p.max = life * (0.7 + Math.random() * 0.6); p.size = size * (0.7 + Math.random() * 0.6); p.grow = grow; p.g = g; p.alpha = alpha;
  }
}
function updateParts(dt) {
  for (const p of parts) {
    if (p.life <= 0) { if (p.s.visible) p.s.visible = false; continue; }
    p.life -= dt; const k = 1 - p.life / p.max;
    p.v.y -= p.g * dt; p.s.position.addScaledVector(p.v, dt); p.v.multiplyScalar(1 - dt * 1.5);
    p.s.scale.setScalar(p.size * (1 + k * p.grow)); p.s.material.opacity = p.alpha * (1 - k) * Math.min(1, k * 8);
  }
}

// ---------- state ----------
const G = {
  state: 'loading', t: 0, mapI: -1, map: null,
  pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, grounded: true, ground: null, coyote: 0, jumpBuf: 0, jumpHeld: false, turnRate: 0,
  mode: 'normal', flop: { t: 0, air: false, from: new THREE.Vector3(), tumble: new THREE.Quaternion(), spin: new THREE.Vector3(), lieT: 0 },
  dancing: false, danceT: 0, neckExtra: 0, neckHold: false, neckV: 0, slapT: -1, slapCool: 0, honk: false,
  swim: false, air: null, splashCool: 0,
  camYaw: 0, camPitch: 0.28, camDist: 4.6, camTarget: new THREE.Vector3(), camK: 1, lastDrag: -99,
  combo: 0, comboT: 0, saveT: 0, counts: {}, npcsDown: 0, npcsStaring: 0, headTop: 0, pop: 0, weird: 0,
};
const keys = new Set();
let base = null, P = null, W = null, PR = null, NPCS = [];

// ---------- input ----------
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
addEventListener('keydown', e => {
  if (e.metaKey) return;
  if (G.state === 'title') { const n = +e.key; if (n >= 1 && n <= MAPS.length) startMap(n - 1); if (e.code === 'Enter') startMap(save.map || 0); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { if ($('bodyp').classList.contains('show') && e.code === 'Escape') { toggleBody(); return; } togglePause(); e.preventDefault(); return; }
  if (G.state !== 'play') return;
  if (e.code === 'KeyB' && !e.repeat) { toggleBody(); return; }
  if (e.code === 'KeyM' && !e.repeat) { toTitle(); return; }
  keys.add(e.code);
  if (MOVE[e.code] || e.code === 'Space') e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Space') { G.jumpBuf = 0.14; if (G.mode === 'flop') tryGetUp(); }
  if (e.code === 'KeyE') slap();
  if (e.code === 'KeyR') { if (G.mode === 'flop') tryGetUp(); else startFlop(); }
  if (e.code === 'KeyQ') toggleDance();
  if (e.code === 'KeyF') mutate();
  if (e.code === 'KeyH') honk();
  if (e.code === 'KeyV') { G.camYaw = G.yaw + Math.PI; G.lastDrag = -99; }
  if (MOVE[e.code] && G.mode === 'flop') tryGetUp();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
let dragging = false, lastX = 0, lastY = 0, downX = 0, downY = 0, downT = 0;
canvas.addEventListener('pointerdown', e => { dragging = true; lastX = downX = e.clientX; lastY = downY = e.clientY; downT = performance.now(); canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointerup', e => {
  dragging = false; try { canvas.releasePointerCapture(e.pointerId); } catch { }
  if (G.state === 'play' && e.button === 0 && Math.hypot(e.clientX - downX, e.clientY - downY) < 6 && performance.now() - downT < 350) slap();
});
canvas.addEventListener('pointermove', e => {
  if (!dragging || G.state !== 'play') return;
  G.camYaw -= (e.clientX - lastX) * 0.006; G.camPitch = clamp(G.camPitch + (e.clientY - lastY) * 0.004, -0.25, 1.3);
  lastX = e.clientX; lastY = e.clientY; G.lastDrag = G.t;
});
canvas.addEventListener('wheel', e => { G.camDist = clamp(G.camDist * Math.exp(e.deltaY * 0.0012), 1.6, 14); e.preventDefault(); }, { passive: false });
canvas.addEventListener('contextmenu', e => e.preventDefault());

function inputDir() {
  if (AUTO) return autoInput();
  let x = 0, y = 0;
  for (const k of keys) if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; }
  if (!x && !y) return null;
  return { a: G.camYaw + Math.PI + Math.atan2(-x, y), sprint: keys.has('ShiftLeft') || keys.has('ShiftRight') };
}
// ?auto=1: a little autopilot that wanders, slaps and flops (for tests and the title screen)
const auto = { t: 0, a: 0 };
function autoInput() {
  auto.t -= 1 / 60;
  if (auto.t <= 0) {
    auto.t = 1.5 + Math.random() * 2.5; auto.a = Math.random() * Math.PI * 2;
    const r = Math.random(); if (G.mode === 'flop') tryGetUp(); else if (r < 0.3) slap(); else if (r < 0.4) startFlop(); else if (r < 0.48) mutate(); else if (r < 0.55) honk();
  }
  const near = NPCS.find(n => n.pos.distanceTo(G.pos) < 6 && !n.down);
  if (near && Math.random() < 0.02) { auto.a = Math.atan2(near.pos.x - G.pos.x, near.pos.z - G.pos.z); if (near.pos.distanceTo(G.pos) < 1.4) slap(); }
  return { a: auto.a, sprint: false };
}

// ---------- score + popups ----------
function project(v) { const p = v.clone().project(camera); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight, ok: p.z < 1 }; }
function popText(text, at, big = false) {
  const s = at ? project(at) : { x: innerWidth / 2, y: innerHeight * 0.42, ok: true };
  if (!s.ok) return;
  const d = document.createElement('div'); d.className = 'pop' + (big ? ' big' : ''); d.textContent = text;
  d.style.left = s.x + 'px'; d.style.top = s.y + 'px'; $('pops').appendChild(d);
  setTimeout(() => d.remove(), 1400);
}
function score(n, text, at) {
  G.combo = G.comboT > 0 ? G.combo + 1 : 1; G.comboT = 3;
  const mult = Math.min(5, 1 + Math.floor(G.combo / 3));
  const got = n * mult;
  save.points += got; G.mapPts = (G.mapPts || 0) + got;
  if (text) popText(`+${got} ${text}`, at);
  SND.points(G.combo);
  $('combo').textContent = mult > 1 ? `COMBO ×${mult}` : ''; $('combo').classList.toggle('on', mult > 1);
}
let bannerTimer = 0;
function banner(t, s, ms = 3000) {
  $('bt').textContent = t; $('bs').textContent = s || '';
  $('banner').classList.add('show');
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => $('banner').classList.remove('show'), ms);
}

// ---------- tasks ----------
function mapTasks() { return save.tasks[G.map.id] ||= []; }
function taskEvent(ev, d = {}) {
  if (!G.map || G.state !== 'play') return;
  const done = mapTasks();
  const X = taskView();
  for (const t of G.map.tasks) {
    if (done.includes(t.id)) continue;
    let ok = false; try { ok = t.check(ev, d, X); } catch (e) { console.warn(e); }
    if (ok) {
      done.push(t.id); SND.ding(done.length === G.map.tasks.length);
      banner('DONE!', t.text); score(500, 'TASK', null); G.pop = 1;
      renderTasks(); writeSave(true);
      if (done.length === G.map.tasks.length) setTimeout(mapDone, 2200);
    }
  }
}
function taskView() {
  return { W, pos: G.pos, body: P.body, dancing: G.dancing, danceT: G.danceT, props: PR.list, npcs: NPCS, counts: G.counts, npcsDown: G.npcsDown, npcsStaring: G.npcsStaring, headTop: G.headTop, flopping: G.mode === 'flop' };
}
function renderTasks() {
  const done = mapTasks();
  $('tlist').innerHTML = G.map.tasks.map(t => `<div class="t ${done.includes(t.id) ? 'done' : ''}"><b>${done.includes(t.id) ? '✓' : ''}</b><span>${t.text}</span>${t.prog && !done.includes(t.id) ? `<span class="p">${Math.min(t.count, t.prog(taskView()))}/${t.count}</span>` : ''}</div>`).join('');
  $('tcount').textContent = `${done.length}/${G.map.tasks.length}`;
}
function mapDone() {
  const nxt = (G.mapI + 1) % MAPS.length;
  $('dtitle').textContent = `${G.map.name}: done!`;
  $('dtext').textContent = `All six. ${G.map.id === 'moon' ? 'You slapped your way to space. There is nowhere left. Go back and do it again.' : 'The locals will need therapy.'} Next: ${MAPS[nxt].name}.`;
  $('done').classList.add('show'); G.state = 'pause'; keys.clear(); SND.pause(true);
}
$('dnext').addEventListener('click', () => { $('done').classList.remove('show'); SND.pause(false); G.state = 'play'; startMap((G.mapI + 1) % MAPS.length); });
$('dstay').addEventListener('click', () => { $('done').classList.remove('show'); SND.pause(false); G.state = 'play'; });

// ---------- the player's actions ----------
const fwdV = () => new THREE.Vector3(Math.sin(G.yaw), 0, Math.cos(G.yaw));
function slap() {
  if (G.state !== 'play' || G.slapCool > 0 || G.mode === 'flop' || G.mode === 'getup') return;
  if (G.dancing) toggleDance();
  P.play('slap'); G.slapT = 0; G.slapCool = 0.42;
}
function resolveSlap() {
  const f = fwdV(), b = P.body;
  const reach = P.reach + 0.55, power = 0.75 + b.hands * 0.25 + (b.arms - 1) * 0.35 + (G.sprinting ? 0.25 : 0);
  const chest = G.pos.clone().add(new THREE.Vector3(0, Math.min(1.3, P.height * 0.65), 0));
  let hit = 0;
  for (const n of NPCS) {
    if (n.state === 'fly') continue;
    const d = new THREE.Vector3().subVectors(n.pos, G.pos); const dy = d.y; d.y = 0;
    const dist = d.length(); if (dist > reach + 0.3 || Math.abs(dy) > 1.6) continue;
    if (dist > 0.2 && d.normalize().dot(f) < 0.25) continue;
    const k = power * (0.9 + Math.random() * 0.2);
    n.hit(f.x * 8 * k + G.vel.x * 0.5, 5.4 * k + (W.g < 5 ? 2 : 0), f.z * 8 * k + G.vel.z * 0.5, k);
    hit++;
    score(50, pick(['SLAP!', 'WHAP!', 'SMACK!', 'BONK!', 'YOINK!']), n.pos.clone().add(new THREE.Vector3(0, 2, 0)));
    taskEvent('slapNpc', { npc: n });
    SND.slap(power, 'skin'); G.pop = Math.max(G.pop, 0.5);
    puff(n.pos.x, n.pos.y + 1.2, n.pos.z, { n: 6, color: 0xffffff, size: 0.25, speed: 3, life: 0.4, alpha: 0.6 });
  }
  const at = chest.clone().addScaledVector(f, reach * 0.6);
  for (const p of PR.near(at, reach * 0.75)) {
    const d = new THREE.Vector3().subVectors(p.pos, G.pos); d.y = 0;
    if (d.length() > 0.25 && d.normalize().dot(f) < 0.1) continue;
    if (p.breakable) { breakProp(p); hit++; continue; }
    PR.hit(p, f.x * 9 * power, 7 * power, f.z * 9 * power, 6, 'player');
    hit++;
    if (hit === 1 || Math.random() < 0.3) score(10, 'slap', p.pos);
    SND.knock(p.sound, 6 * power, 0, p.rp);
  }
  if (!hit) SND.whiff(b.arms); else if (!NPCS.some(n => n.state === 'fly' && n.t < 0.05)) SND.slap(power * 0.7, 'thing');
}
function startFlop(forced) {
  if (G.mode === 'flop' || G.mode === 'getup') return;
  if (G.dancing) toggleDance();
  const F = G.flop, hs = Math.hypot(G.vel.x, G.vel.z);
  G.mode = 'flop'; F.t = 0; F.lieT = 0; F.from.copy(G.pos); F.dist = 0;
  taskEvent('flopStart');
  if (G.swim) { F.air = false; P.play('down', 'late'); return; }
  if (hs > 1.6 || !G.grounded || forced === 'dive') {   // a dive: launch forward and tumble
    const f = fwdV();
    if (forced !== 'slip') { G.vel.x += f.x * (2.2 + hs * 0.35); G.vel.z += f.z * (2.2 + hs * 0.35); G.vel.y = Math.max(G.vel.y, 3.4); }
    else { G.vel.y = 3.2; G.vel.x *= 1.3; G.vel.z *= 1.3; }
    G.grounded = false; F.air = true;
    F.spin.set(Math.cos(G.yaw), 0, -Math.sin(G.yaw)).multiplyScalar(forced === 'slip' ? -7 : 6.5);
    F.tumble.identity(); P.fall(); P.shout(0.8);
    SND.whiff(1.3); SND.fallWhistle(true);
    if (!G.air) G.air = { from: 'flop', y: G.pos.y, max: G.pos.y };
  } else { F.air = false; P.play('down', true); SND.flop(2, surfaceHere()); }
  score(20, forced === 'slip' ? 'WHOOPS' : 'FLOP', G.pos.clone().add(new THREE.Vector3(0, 1.4, 0)));
}
function tryGetUp() {
  const F = G.flop;
  if (G.mode !== 'flop' || F.air || F.t < 0.7) return;
  G.mode = 'getup'; P.play('getup');
}
function toggleDance() {
  if (G.mode === 'flop' || G.mode === 'getup') return;
  G.dancing = !G.dancing;
  if (G.dancing) { P.play('dance'); G.mode = 'dance'; } else { P.stop('dance'); G.mode = 'normal'; G.danceT = 0; }
}
function mutate(body, name) {
  if (!P) return;
  const b = body || randomBody();
  save.body = b; save.bodyName = name || bodyName(b);
  P.setBody(b); G.neckExtra = 0;
  $('bname').textContent = save.bodyName;
  SND.mutate(); G.pop = 1;
  const h = P.headPos();
  puff(h.x, h.y - 0.5, h.z, { n: 18, color: 0xffffff, size: 0.6, speed: 2.5, life: 0.9, alpha: 0.8 });
  popText(name ? name.toUpperCase() : 'WHAT?!', h, true);
  if (!name) score(15, null);
  syncSliders(); writeSave();
}
function bodyName(b) {
  const parts = [];
  if (b.head > 1.8) parts.push('Big Head'); else if (b.head < 0.6) parts.push('Pinhead');
  if (b.neck > 3.5) parts.push('Giraffe'); if (b.arms > 1.7) parts.push('Noodle');
  if (b.legs > 1.45) parts.push('Stilt'); else if (b.legs < 0.6) parts.push('Stubby');
  if (b.feet > 2.2) parts.push('Clown-Foot'); if (b.eyes > 2.4) parts.push('Eyeball'); if (b.belly > 1.5) parts.push('Thicc'); if (b.hands < 0.5) parts.push('Tiny-Hand'); else if (b.hands > 2.4) parts.push('Big-Hand');
  return parts.length ? parts.slice(0, 2).join(' ') + ' Gary' : 'Slightly Wrong Gary';
}
function honk() {
  if (G.mode === 'flop' || G.mode === 'getup') return;
  P.play('honk'); P.shout(0.55); SND.honk(); G.honk = true;
  popText(pick(['WHAT?!', 'HONK', 'HUH?!', 'WHAAAT']), P.headPos(), true);
  const n = NPCS.filter(n => n.pos.distanceTo(G.pos) < 7 && !n.down).length;
  if (n) score(10 * n, 'HONK');
}
const surfaceHere = () => W.surface(G.pos.x, G.pos.z, G.ground);

// ---------- the player ----------
function updatePlayer(dt) {
  const F = G.flop, ctl = G.state === 'play';
  const flop = G.mode === 'flop', busy = flop || G.mode === 'getup';
  let inp = ctl && !busy ? inputDir() : null;
  if (G.dancing && inp) { toggleDance(); }
  if (G.dancing) inp = null;
  G.sprinting = !!(inp && inp.sprint);
  // ---- water ----
  const water = W.waterAt(G.pos.x, G.pos.z), depth = water - W.terrain(G.pos.x, G.pos.z);
  const wasSwim = G.swim;
  G.swim = depth > 1.3 && G.pos.y < water - 0.6;
  if (G.swim && !wasSwim) { SND.splash(Math.min(2, 0.5 + Math.abs(G.vel.y) * 0.15)); splashFx(G.pos.x, water, G.pos.z, 1 + Math.abs(G.vel.y) * 0.1); taskEvent('splash'); if (flop) { F.air = false; G.mode = 'normal'; P.stop(); SND.fallWhistle(false); landedFlop(); } G.air = null; }
  // ---- want ----
  const vmax = !inp ? 0 : G.swim ? (inp.sprint ? 2.4 : 1.6) : inp.sprint ? P.vr * 1.5 : P.vr;
  const wx = inp ? Math.sin(inp.a) * vmax : 0, wz = inp ? Math.cos(inp.a) * vmax : 0;
  const onSlip = G.grounded && G.ground && G.ground.slip;
  let acc = G.swim ? 3 : G.grounded ? (flop ? 3.5 : inp ? 12 : 16) * (onSlip ? 0.15 : 1) : (flop ? 0 : inp ? 4 : 0);
  if (!(flop && F.air)) {
    const dvx = wx - G.vel.x, dvz = wz - G.vel.z, dl = Math.hypot(dvx, dvz), mx = acc * dt;
    if (dl > mx) { G.vel.x += dvx / dl * mx; G.vel.z += dvz / dl * mx; } else { G.vel.x = wx; G.vel.z = wz; }
  }
  // ---- jump / gravity ----
  G.jumpBuf -= dt; G.coyote -= dt;
  if (ctl && !busy && !G.swim && G.jumpBuf > 0 && (G.grounded || G.coyote > 0)) {
    G.jumpBuf = 0; G.coyote = 0; G.vel.y = 5.2; G.grounded = false; G.jumpHeld = true;
    P.jump(); SND.jump(); G.air = { from: 'jump', y: G.pos.y, max: G.pos.y };
    if (G.dancing) toggleDance();
  }
  if (G.jumpHeld && G.vel.y > 0 && !keys.has('Space') && !AUTO) { G.vel.y *= 0.55; G.jumpHeld = false; }
  if (G.vel.y <= 0) G.jumpHeld = false;
  if (G.swim) { G.vel.y = 0; G.pos.y = damp(G.pos.y, water - 1.4, 5, dt); G.grounded = false; }
  else if (!G.grounded) G.vel.y = Math.max(-40, G.vel.y - W.g * dt);
  // ---- move in small steps ----
  const travel = Math.max(Math.hypot(G.vel.x, G.vel.z), Math.abs(G.vel.y)) * dt;
  const n = Math.max(1, Math.ceil(travel / 0.15));
  const R = 0.28 * Math.sqrt(P.body.belly), Hh = flop ? 0.6 : P.height;
  for (let i = 0; i < n; i++) {
    const sub = dt / n, prevY = G.pos.y;
    G.pos.x += G.vel.x * sub; G.pos.z += G.vel.z * sub;
    if (!G.grounded && !G.swim) G.pos.y += G.vel.y * sub;
    const nrm = W.push(G.pos, R, Hh, 0.42);
    if (nrm && flop && F.air) { const vn = G.vel.x * nrm.x + G.vel.z * nrm.z; if (vn < -2) { G.vel.x -= 1.4 * vn * nrm.x; G.vel.z -= 1.4 * vn * nrm.z; SND.flop(-vn * 0.5, 'wood'); score(15, 'SPLAT', G.pos.clone().add(new THREE.Vector3(0, 1, 0))); } }
    const PB = W.playerBounds || W.bounds;
    G.pos.x = clamp(G.pos.x, PB.x0 + R, PB.x1 - R); G.pos.z = clamp(G.pos.z, PB.z0 + R, PB.z1 - R);
    if (G.swim) continue;
    if (!G.grounded) {
      if (G.vel.y > 0) {
        if (W.roof !== undefined && G.pos.y + Hh > W.roof) { G.pos.y = W.roof - Hh; G.vel.y = 0; }
      } else {
        const g = W.ground(G.pos.x, G.pos.y, G.pos.z, 0.18, Math.max(0, prevY - G.pos.y) + 0.02);
        if (g.y >= G.pos.y) landOn(g);
      }
    } else {
      const g = W.ground(G.pos.x, G.pos.y, G.pos.z, 0.18, 0.42);
      if (g.y >= G.pos.y - 0.3) { G.pos.y = g.y; G.ground = g.box; }
      else { G.grounded = false; G.coyote = 0.12; G.vel.y = 0; G.ground = null; P.fall(); if (!G.air) G.air = { from: flop ? 'flop' : 'fall', y: G.pos.y, max: G.pos.y }; }
    }
  }
  if (G.air) G.air.max = Math.max(G.air.max, G.pos.y);
  // slip on the wet floor
  if (ctl && W.zones.spill && W.inZone('spill', G.pos) && G.grounded && !busy && Math.hypot(G.vel.x, G.vel.z) > 2.2) { startFlop('slip'); taskEvent('slip'); }
  // ---- facing ----
  const hs = Math.hypot(G.vel.x, G.vel.z);
  let turn = 0;
  if (!busy && (hs > 0.25 || inp)) {
    const want = inp && (G.grounded || G.swim || hs < 0.5) ? inp.a : Math.atan2(G.vel.x, G.vel.z);
    turn = clamp(wrapPi(want - G.yaw) * (G.grounded || G.swim ? 9 : 3), -7, 7);
  }
  G.turnRate = damp(G.turnRate, turn, 12, dt);
  G.yaw = wrapPi(G.yaw + G.turnRate * dt);
  // ---- flop: tumble in the air, lie on the floor, slide to a stop ----
  if (flop) {
    F.t += dt;
    if (F.air) {
      const w = F.spin.length();
      if (w > 0.01) { const q = new THREE.Quaternion().setFromAxisAngle(F.spin.clone().divideScalar(w), w * dt); F.tumble.premultiply(q); }
    } else {
      F.tumble.slerp(new THREE.Quaternion(), 1 - Math.exp(-14 * dt));
      F.lieT += dt;
      if (AUTO && F.lieT > 2) tryGetUp();
    }
  } else F.tumble.slerp(new THREE.Quaternion(), 1 - Math.exp(-14 * dt));
  if (G.mode === 'getup' && (P.getupDone || !P.act)) { P.stop('getup'); G.mode = 'normal'; }
  // ---- neck ----
  const holdN = ctl && keys.has('KeyN') && !busy;
  if (holdN) { G.neckExtra = Math.min(9 - save.body.neck, G.neckExtra + dt * (1.5 + G.neckExtra * 0.6)); G.neckV = 0; }
  else if (G.neckExtra > 0.001) { G.neckV += (-60 * G.neckExtra - 6 * G.neckV) * dt; G.neckExtra = Math.max(0, G.neckExtra + G.neckV * dt); if (G.neckExtra <= 0.001) { G.neckExtra = 0; SND.boing(0.6); } }
  if (holdN !== G.neckHold) { G.neckHold = holdN; if (holdN) score(5, null); }
  SND.neckSlide(holdN, save.body.neck + G.neckExtra);
  if (G.neckExtra > 0 || P.body.neck !== save.body.neck) P.setBody({ ...save.body, neck: save.body.neck + G.neckExtra });
  if (G.neckExtra > 0 && W.roof !== undefined && G.headTop > W.roof - 0.05 && !G.bonked) { G.bonked = true; SND.knock('soft', 8); popText('BONK', P.headPos()); }
  if (G.headTop < (W.roof ?? 99) - 0.3) G.bonked = false;
  animate(dt, inp, hs);
}
function landOn(g) {
  const F = G.flop, impact = -G.vel.y;
  G.pos.y = g.y; G.vel.y = 0; G.grounded = true; G.ground = g.box;
  // trampoline: keep bouncing, higher if you push off (hold Space)
  if (g.box && g.box.bounce) {
    const push = keys.has('Space') || G.jumpBuf > 0 || AUTO;
    G.vel.y = clamp(Math.max(g.box.bounce * (G.mode === 'flop' ? 0.8 : 1), impact * 0.93) + (push ? 2.2 : -1.2), 4, 17);
    G.grounded = false; G.jumpBuf = 0; P.jump(); SND.boing(clamp(G.vel.y / 10, 0.6, 1.6));
    if (G.air) taskEvent('air', { from: G.air.from, h: G.air.max - G.air.y });
    G.air = { from: 'tramp', y: g.y, max: g.y };
    if (G.vel.y > 11) score(10, 'BOING', G.pos.clone().add(new THREE.Vector3(0, 2, 0)));
    return;
  }
  if (G.air) {
    const h = G.air.max - G.air.y;
    taskEvent('air', { from: G.air.from, h });
    if (h > 3) score(Math.round(h * 8), `${h.toFixed(1)} m AIR`, G.pos.clone().add(new THREE.Vector3(0, 2, 0)));
    G.air = null;
  }
  if (G.mode === 'flop' && F.air) {
    if (impact > 5) { G.vel.y = impact * 0.32; G.grounded = false; G.vel.x *= 0.7; G.vel.z *= 0.7; SND.flop(impact, surfaceHere()); puffDust(); F.spin.multiplyScalar(0.6); return; }
    F.air = false; SND.fallWhistle(false);
    P.play('down', 'late'); SND.flop(impact, surfaceHere()); puffDust();
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(F.tumble); G.yaw = Math.atan2(f.x, f.z);
    landedFlop();
    return;
  }
  P.land(impact);
  if (impact > 13 && G.mode === 'normal' && W.g > 5) { startFlop(); SND.flop(impact, surfaceHere()); popText('OOF', G.pos.clone().add(new THREE.Vector3(0, 1.5, 0))); return; }
  SND.land(impact, surfaceHere());
  if (impact > 4) puffDust(0.5);
}
function landedFlop() {
  const F = G.flop, dist = Math.hypot(G.pos.x - F.from.x, G.pos.z - F.from.z);
  taskEvent('flopLand', { dist });
  if (dist > 4) score(Math.round(dist * 4), `${dist.toFixed(1)} m FLOP`, G.pos.clone().add(new THREE.Vector3(0, 1.2, 0)));
}
function puffDust(k = 1) {
  const s = surfaceHere();
  const col = s === 'sand' ? 0xd8c8a0 : s === 'moon' ? 0xa8a6a0 : s === 'grass' ? 0x9aa080 : 0xd0d0d0;
  if (s === 'water') return;
  puff(G.pos.x, G.pos.y + 0.1, G.pos.z, { n: Math.round(10 * k), color: col, size: 0.35, speed: 2.2, up: 0.5, life: s === 'moon' ? 2.2 : 0.9, alpha: 0.55, g: s === 'moon' ? 0.3 : 0 });
}
function splashFx(x, y, z, k = 1) {
  puff(x, y + 0.1, z, { n: Math.round(14 * k), color: 0xeaf6ff, size: 0.25, speed: 3 * k, up: 2.2, life: 0.8, g: 9, alpha: 0.9 });
  puff(x, y + 0.05, z, { n: 5, color: 0xffffff, size: 0.6, grow: 2.5, speed: 1, up: 0.2, life: 1.0, alpha: 0.5 });
}

function animate(dt, inp, hs) {
  const flop = G.mode === 'flop';
  placePivot(P, G.pos, G.yaw, G.flop.tumble, flop ? 0.55 : 0.95);
  if (G.swim) P.pivot.position.y = G.pos.y;
  const g = W.ground(G.pos.x, G.pos.y + 0.01, G.pos.z, 0.05, 0.01);
  P.update(dt, { hs, grounded: G.grounded || G.swim, swim: G.swim && !flop, vy: G.vel.y, heightAbove: G.pos.y - g.y, g: W.g, flail: flop && G.flop.air, yawRate: G.turnRate, look: inp ? clamp(wrapPi(inp.a - G.yaw) * 0.6, -0.7, 0.7) : G.noLook ? 0 : lookAtNearest() });
  if (G.mode === 'normal' && G.grounded && !G.swim) for (const side of P.stepCrossed()) if (hs > 0.4) { SND.step({ speed: hs, surface: surfaceHere(), pan: side * 0.15, big: P.body.feet }); if (surfaceHere() === 'moon' && Math.random() < 0.5) puff(G.pos.x, G.pos.y + 0.05, G.pos.z, { n: 3, color: 0xa8a6a0, size: 0.2, speed: 0.8, up: 0.4, life: 1.6, g: 0.4, alpha: 0.4 }); }
  G.headTop = P.headPos().y;
}
function lookAtNearest() {   // glance at the nearest person who is looking at you
  let best = null, bd = 6;
  for (const n of NPCS) { const d = n.pos.distanceTo(G.pos); if (d < bd) { bd = d; best = n; } }
  if (!best) return 0;
  return clamp(wrapPi(Math.atan2(best.pos.x - G.pos.x, best.pos.z - G.pos.z) - G.yaw), -1.1, 1.1) * 0.8;
}

// ---------- the player, the locals and loose things bumping into each other ----------
function interactions(dt) {
  const hs = Math.hypot(G.vel.x, G.vel.z), flop = G.mode === 'flop';
  const R = 0.3 * Math.sqrt(P.body.belly);
  // you vs objects: walk into things and they get kicked along
  for (const p of PR.list) {
    const dx = p.pos.x - G.pos.x, dz = p.pos.z - G.pos.z, d = Math.hypot(dx, dz), r = R + Math.min(p.r, 0.6) * 0.9;
    if (d >= r || d < 1e-4) continue;
    if (p.pos.y + p.half.y < G.pos.y + 0.05 || p.pos.y - p.half.y > G.pos.y + (flop ? 0.6 : P.height)) continue;
    const nx = dx / d, nz = dz / d;
    if (p.breakable) { if (hs > 1.2 || flop) breakProp(p); continue; }
    const heavy = Math.min(1, 25 / p.mass);
    const vn = G.vel.x * nx + G.vel.z * nz, pn = p.vel.x * nx + p.vel.z * nz;
    if (vn > pn) {
      const k = (vn - pn) * (1 + heavy * 0.25) * heavy;
      p.vel.x += nx * k; p.vel.z += nz * k; if (hs > 2.5 && p.mass < 8) p.vel.y += 1.2 + hs * 0.3;
      PR.wake(p); p.flightFrom ||= p.pos.clone(); p.hitBy = 'player';
      if (k > 2.5) SND.knock(p.sound, k, 0, p.rp);
    }
    const push = (r - d) * (p.mass > 30 ? 0.3 : 1);
    p.pos.x += nx * push; p.pos.z += nz * push;
    if (p.mass > 30) { G.pos.x -= nx * (r - d) * 0.7; G.pos.z -= nz * (r - d) * 0.7; }
  }
  // you vs the locals
  for (const n of NPCS) {
    if (n.state === 'fly') continue;
    const dx = n.pos.x - G.pos.x, dz = n.pos.z - G.pos.z, d = Math.hypot(dx, dz), r = R + 0.3;
    if (d >= r || d < 1e-4 || Math.abs(n.pos.y - G.pos.y) > 1.5) continue;
    const nx = dx / d, nz = dz / d;
    if ((hs > 4.6 || (flop && G.flop.air && hs > 2.5)) && !n.down && !n.swimming) {   // body check / bowled over
      n.hit(nx * (hs * 1.1) + G.vel.x * 0.3, 3.2, nz * (hs * 1.1) + G.vel.z * 0.3, 0.7);
      SND.slap(0.8, 'thing'); SND.flop(4, 'grass');
      score(60, flop ? 'HUMAN BOWLING' : 'BODY CHECK', n.pos.clone().add(new THREE.Vector3(0, 2, 0)));
      taskEvent('slapNpc', { npc: n, body: true });
      continue;
    }
    n.pos.x += nx * (r - d) * 0.5; n.pos.z += nz * (r - d) * 0.5; G.pos.x -= nx * (r - d) * 0.5; G.pos.z -= nz * (r - d) * 0.5;
    if (!n.down && n.sayT < -2 && Math.random() < 0.02) n.talk(n.line('bump'), 1.6);
  }
  // locals vs locals
  for (let i = 0; i < NPCS.length; i++) for (let j = i + 1; j < NPCS.length; j++) {
    const a = NPCS[i], b = NPCS[j];
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.6 || d < 1e-4 || Math.abs(a.pos.y - b.pos.y) > 1.5) continue;
    if (a.state === 'fly' && !b.down && a.vel.length() > 4) { b.hit(a.vel.x * 0.7, 3, a.vel.z * 0.7); score(80, 'STRIKE!', b.pos.clone().add(new THREE.Vector3(0, 2, 0))); continue; }
    if (b.state === 'fly' && !a.down && b.vel.length() > 4) { a.hit(b.vel.x * 0.7, 3, b.vel.z * 0.7); score(80, 'STRIKE!', a.pos.clone().add(new THREE.Vector3(0, 2, 0))); continue; }
    const k = (0.6 - d) * 0.5 / d; a.pos.x -= dx * k; a.pos.z -= dz * k; b.pos.x += dx * k; b.pos.z += dz * k;
  }
  // flying things knock the locals over; flying locals scatter things
  for (const p of PR.list) {
    if (p.sleep) continue;
    const sp = p.vel.length();
    for (const n of NPCS) {
      const dx = n.pos.x - p.pos.x, dz = n.pos.z - p.pos.z;
      if (Math.hypot(dx, dz) > p.rp + 0.35 || p.pos.y < n.pos.y || p.pos.y > n.pos.y + n.P.height) continue;
      if (n.state === 'fly') { if (p.breakable) breakProp(p); else { PR.hit(p, n.vel.x * 0.6, 2, n.vel.z * 0.6); } continue; }
      if (sp > 6 && p.mass > 0.15 && !n.down) {
        n.hit(p.vel.x * 0.5, 3, p.vel.z * 0.5, 0.6); p.vel.multiplyScalar(0.3);
        SND.knock(p.sound, sp, 0, p.rp); score(80, 'HEADSHOT', n.pos.clone().add(new THREE.Vector3(0, 2.1, 0)));
      }
    }
  }
}
function breakProp(p) {
  if (!PR.list.includes(p)) return;
  PR.remove(p);
  SND.smash();
  const col = 0xd8c7a4;
  puff(p.pos.x, p.pos.y, p.pos.z, { n: 22, color: col, size: 0.4, speed: 3, up: 1.2, life: 1.1, g: 5, alpha: 0.85 });
  G.counts.castles = (G.counts.castles || 0) + 1;
  score(40, 'SANDCASTLE’D', p.pos.clone().add(new THREE.Vector3(0, 1, 0)));
  renderTasks();
}
function propEvent(ev, p, a, b) {
  const sp = typeof a === 'number' ? a : 0;
  if (ev === 'thud' || ev === 'clack' || ev === 'wall') {
    const d = p.pos.distanceTo(G.pos); if (d > 30) return;
    const pan = clamp(new THREE.Vector3().subVectors(p.pos, camera.position).dot(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)) / 6, -0.8, 0.8);
    SND.knock(W.surface(p.pos.x, p.pos.z, null) === 'sand' && ev === 'thud' ? 'sand' : p.sound, sp / (1 + d * 0.08), pan, p.rp);
    if (ev === 'thud' && sp > 3 && W.surface(p.pos.x, p.pos.z, null) === 'moon') puff(p.pos.x, p.pos.y - p.half.y, p.pos.z, { n: 5, color: 0xa8a6a0, size: 0.3, speed: 1.2, up: 0.5, life: 2, g: 0.4, alpha: 0.5 });
  }
  if (ev === 'splash') { if (p.pos.distanceTo(G.pos) < 30) { SND.splash(Math.min(1.2, p.mass * 0.1 + 0.2)); splashFx(p.pos.x, W.waterAt(p.pos.x, p.pos.z), p.pos.z, 0.5); } }
  if (ev === 'boing') SND.boing(1.2);
  if (ev === 'rest') {
    if (p.tag === 'stock' && !p.counted && p.home.y > 0.45 && p.pos.y < 0.5) { p.counted = true; G.counts.floored = (G.counts.floored || 0) + 1; score(5, null); renderTasks(); }
  }
}

// ---------- maps ----------
async function startMap(i) {
  if (G.loadingMap) return;
  G.loadingMap = true;
  $('fadetext').textContent = MAPS[i].name; $('fade').classList.add('on');
  SND.init(); SND.start(); SND.setMusic(save.music); SND.setSfx(save.sfx); SND.click();
  await new Promise(r => setTimeout(r, 450));
  await loadMap(i);
  save.map = i; writeSave();
  G.state = 'play';
  document.body.classList.add('playing'); $('title').classList.add('gone');
  $('help').classList.remove('fade'); clearTimeout(G.helpT); G.helpT = setTimeout(() => $('help').classList.add('fade'), 14000);
  $('fade').classList.remove('on');
  SND.setMap(MAPS[i].id);
  banner(MAPS[i].name, MAPS[i].sub, 3500);
  G.loadingMap = false;
}
async function loadMap(i) {
  const map = MAPS[i];
  // clear the old one
  if (W) scene.remove(W.group);
  if (PR) scene.remove(PR.group);
  for (const n of NPCS) scene.remove(n.P.pivot);
  NPCS = []; $('bubbles').innerHTML = ''; bubbleEls.clear();
  W = new World(scene); PR = new Props(scene, W);
  W.g = map.g || 14;
  G.map = map; G.mapI = i; G.counts = {}; G.mapPts = 0;
  // light
  renderer.toneMappingExposure = map.exposure || 1;
  const sd = map.sun.dir ? new THREE.Vector3(...map.sun.dir) : new THREE.Vector3(0.5, 0.9, 0.35);
  if (map.env) {
    const env = await loadEnv(map.env);
    if (env) {
      scene.environment = env.env; scene.environmentIntensity = map.indoor ? 1.25 : 1.0;
      if (!map.indoor) { backdrop.material.uniforms.map.value = env.bg; backdrop.material.uniforms.blur.value = map.bgBlur ?? 0.5; backdrop.visible = true; if (!map.sun.dir && env.sunDir.y > 0.15) sd.copy(env.sunDir); }
      else backdrop.visible = false;
    }
  } else { scene.environment = roomEnv; scene.environmentIntensity = 0.12; backdrop.visible = false; }
  scene.background = map.space ? new THREE.Color(0x000000) : map.indoor ? new THREE.Color(0x202020) : null;
  if (map.fog) scene.fog = new THREE.FogExp2(map.fog[0], map.fog[1]); else scene.fog = null;
  sunDir.copy(sd.normalize());
  sun.color.setHex(map.sun.color); sun.intensity = map.sun.intensity;
  hemi.intensity = map.hemi;
  const npcs = [];
  const M = async n => { $('loadtext').textContent = 'loading ' + n.replace(/_/g, ' '); return loadModel(n); };
  const res = await map.build({ W, PR, M, S: surface, P: plain, npcs, scene });
  for (const s of npcs) NPCS.push(new NPC(base, scene, s, W));
  G.grass = map.grass ? buildGrass(W.group, W, [40000, 80000, 120000, 120000][save.quality]) : null;
  // wait for textures so the first frame isn't grey
  await new Promise(r => setTimeout(r, 300));
  // you
  const sp = res.spawn;
  G.pos.set(sp.x, W.ground(sp.x, 50, sp.z, 0.2, 60).y, sp.z); G.vel.set(0, 0, 0); G.yaw = sp.yaw; G.grounded = true; G.ground = null;
  G.mode = 'normal'; G.dancing = false; G.flop.tumble.identity(); G.swim = false; G.air = null; P.stop();
  G.camYaw = G.yaw + Math.PI; G.camTarget.set(G.pos.x, G.pos.y + 1.4, G.pos.z); G.camK = 1; G.camDist = 4.6;
  $('mapname').textContent = map.name;
  renderTasks();
}
function toTitle() {
  writeSave();
  G.state = 'title';
  document.body.classList.remove('playing'); $('title').classList.remove('gone');
  $('pause').classList.remove('show'); $('bodyp').classList.remove('show');
  SND.pause(false); SND.setMap('title'); keys.clear();
  if (G.mode !== 'normal') { G.mode = 'normal'; P.stop(); }
  G.dancing = false;
  renderCards();
}
function renderCards() {
  $('maps').innerHTML = MAPS.map((m, i) => {
    const d = (save.tasks[m.id] || []).length;
    return `<button class="card${i === save.map ? ' sel' : ''}" data-i="${i}"><div class="n">MAP ${i + 1}</div><h3>${m.name}</h3><div class="s">${m.sub}</div><div class="st">${'★'.repeat(d)}<i>${'★'.repeat(6 - d)}</i></div></button>`;
  }).join('');
  for (const b of $('maps').querySelectorAll('.card')) b.addEventListener('click', () => startMap(+b.dataset.i));
}

// ---------- body editor ----------
function buildBodyPanel() {
  $('presets').innerHTML = PRESETS.map(([n], i) => `<button data-i="${i}">${n}</button>`).join('');
  for (const b of $('presets').querySelectorAll('button')) b.addEventListener('click', () => { const [n, body] = PRESETS[+b.dataset.i]; mutate({ ...body }, n); });
  const NAMES = { head: 'Head', neck: 'Neck', eyes: 'Eyes', arms: 'Arms', hands: 'Hands', legs: 'Legs', feet: 'Feet', belly: 'Belly' };
  $('sliders').innerHTML = Object.keys(LIMITS).map(k => `<label><span>${NAMES[k]}</span><input type="range" id="sl_${k}" min="${LIMITS[k][0]}" max="${LIMITS[k][1]}" step="0.01"><em id="sv_${k}"></em></label>`).join('');
  for (const k of Object.keys(LIMITS)) $('sl_' + k).addEventListener('input', e => {
    save.body = { ...save.body, [k]: +e.target.value }; save.bodyName = bodyName(save.body);
    P.setBody(save.body); $('bname').textContent = save.bodyName; $('sv_' + k).textContent = (+e.target.value).toFixed(2) + '×';
  });
  for (const k of Object.keys(LIMITS)) $('sl_' + k).addEventListener('change', () => writeSave());
  $('brandom').addEventListener('click', () => mutate());
}
function syncSliders() { for (const k of Object.keys(LIMITS)) { $('sl_' + k).value = save.body[k]; $('sv_' + k).textContent = (+save.body[k]).toFixed(2) + '×'; } }
function toggleBody() { $('bodyp').classList.toggle('show'); syncSliders(); }

// ---------- pause ----------
function togglePause() {
  if (G.state === 'play') { G.state = 'pause'; keys.clear(); $('pause').classList.add('show'); SND.pause(true); SND.fallWhistle(false); writeSave(); }
  else if (G.state === 'pause' && !$('done').classList.contains('show')) { G.state = 'play'; $('pause').classList.remove('show'); SND.pause(false); }
}
$('resume').addEventListener('click', togglePause);
$('pmaps').addEventListener('click', () => { $('pause').classList.remove('show'); toTitle(); });
$('pbody').addEventListener('click', () => { togglePause(); toggleBody(); });
$('totitle').addEventListener('click', () => { $('pause').classList.remove('show'); toTitle(); });
function syncSettings() { $('vmusic').value = save.music; $('vsfx').value = save.sfx; $('vq').value = save.quality; }
$('vmusic').addEventListener('input', e => { save.music = +e.target.value; SND.setMusic(save.music); writeSave(); });
$('vsfx').addEventListener('input', e => { save.sfx = +e.target.value; SND.setSfx(save.sfx); writeSave(); });
$('vq').addEventListener('change', e => { save.quality = +e.target.value; buildComposer(); writeSave(); });

// ---------- camera ----------
const camPos = new THREE.Vector3(), lookAt = new THREE.Vector3(), want = new THREE.Vector3(), hipV = new THREE.Vector3();
function updateCamera(dt) {
  if (G.state === 'title') {
    G.camYaw += dt * 0.12;
    const h = P.height;
    G.camTarget.set(G.pos.x, G.pos.y + h * 0.62, G.pos.z);
    const d = 3.6 + h * 0.6;
    camPos.set(G.camTarget.x + Math.sin(G.camYaw) * d, G.camTarget.y + 0.25, G.camTarget.z + Math.cos(G.camYaw) * d);
    const k = W ? W.rayHit(G.camTarget, camPos) : 1; camPos.lerpVectors(G.camTarget, camPos, Math.max(0.2, k - 0.05));
    camera.position.copy(camPos); lookAt.copy(G.camTarget); lookAt.y += 0.15; camera.lookAt(lookAt);
    lightsFollow(); return;
  }
  const flop = G.mode === 'flop';
  if (flop) P.B.Hips.getWorldPosition(hipV); else hipV.set(G.pos.x, G.pos.y + Math.min(P.height * 0.8, 1.5 + (P.height - 1.78) * 0.6), G.pos.z);
  if (G.swim) hipV.y = G.pos.y + 1.2;
  G.camTarget.x = damp(G.camTarget.x, hipV.x, 7, dt); G.camTarget.z = damp(G.camTarget.z, hipV.z, 7, dt);
  G.camTarget.y = damp(G.camTarget.y, hipV.y, hipV.y < G.camTarget.y - 0.8 ? 7 : 3.5, dt);
  const hs = Math.hypot(G.vel.x, G.vel.z);
  if (G.t - G.lastDrag > 1.4 && hs > 0.5 && (G.grounded || G.swim) && !flop) {
    const heading = Math.atan2(G.vel.x, G.vel.z), away = Math.abs(wrapPi(heading - (G.camYaw + Math.PI)));
    G.camYaw = dampAngle(G.camYaw, heading + Math.PI, 0.9 * smooth(0.3, 2, hs) * smooth(1.2, 0.3, away), dt);
  }
  const dist = G.camDist * (0.75 + P.height / 1.78 * 0.25) * (flop ? 1.1 : 1);
  want.set(G.camTarget.x + Math.sin(G.camYaw) * Math.cos(G.camPitch) * dist, G.camTarget.y + Math.sin(G.camPitch) * dist, G.camTarget.z + Math.cos(G.camYaw) * Math.cos(G.camPitch) * dist);
  if (W.roof !== undefined) want.y = Math.min(want.y, W.roof - 0.25);
  const hit = W.rayHit(G.camTarget, want);
  G.camK = hit < G.camK ? hit : damp(G.camK, hit, 2.5, dt);
  camPos.copy(G.camTarget).lerp(want, Math.max(0.1, G.camK - 0.03));
  camPos.y = Math.max(camPos.y, W.terrain(camPos.x, camPos.z) + 0.25);
  const wy = W.waterAt(camPos.x, camPos.z); if (camPos.y < wy + 0.3 && wy > -1e9) camPos.y = wy + 0.3;
  camera.position.copy(camPos);
  lookAt.copy(G.camTarget); camera.lookAt(lookAt);
  lightsFollow();
}
function lightsFollow() {
  sun.target.position.copy(G.pos);
  sun.position.copy(G.pos).addScaledVector(sunDir, 50);
  if (W && W.followCam) for (const o of W.followCam) { if (!o.userData.base) o.userData.base = o.position.clone(); o.position.copy(o.userData.base).add(camera.position); }
}

// ---------- speech bubbles ----------
const bubbleEls = new Map();
function updateBubbles() {
  const hv = new THREE.Vector3();
  for (const n of NPCS) {
    let el = bubbleEls.get(n);
    if (!n.say) { if (el) el.style.display = 'none'; continue; }
    if (!el) { el = document.createElement('div'); el.className = 'bub'; $('bubbles').appendChild(el); bubbleEls.set(n, el); }
    n.P.headPos(hv); hv.y += 0.3;
    const s = project(hv), d = hv.distanceTo(camera.position);
    if (!s.ok || d > 28) { el.style.display = 'none'; continue; }
    el.style.display = ''; el.style.left = s.x + 'px'; el.style.top = s.y + 'px';
    el.style.transform = `translate(-50%,-100%) scale(${clamp(6 / d, 0.6, 1.1)})`;
    const html = `<i>${n.name}</i>${n.say}`; if (el._h !== html) { el.innerHTML = html; el._h = html; }
  }
}

// ---------- loop ----------
let last = performance.now(), dtS = 1 / 60;
function step(dt) {
  if (G.state === 'pause' || G.state === 'loading') return;
  G.t += dt;
  if (G.state === 'play') {
    G.saveT += dt; if (G.saveT >= 30) { G.saveT = 0; writeSave(true); }
    G.slapCool -= dt; G.comboT -= dt; if (G.comboT <= 0 && G.combo) { G.combo = 0; $('combo').classList.remove('on'); }
    if (G.slapT >= 0) { G.slapT += dt; if (G.slapT >= 0.14) { G.slapT = -1; resolveSlap(); } }
    if (G.dancing) { G.danceT += dt; const watchers = NPCS.filter(n => n.staring).length; if (watchers && Math.floor(G.danceT * 2) !== Math.floor((G.danceT - dt) * 2)) { save.points += 5 * watchers; G.mapPts = (G.mapPts || 0) + 5 * watchers; } }
  }
  // how weird you are being right now (the locals react to this)
  const b = P.body;
  let wd = 0; for (const k in b) wd += Math.abs(Math.log(b[k]));
  G.weird = clamp(wd * 0.5 + (G.dancing ? 1.4 : 0) + (G.mode === 'flop' ? 1 : 0) + (G.neckHold ? 1.5 : 0), 0, 4);
  if (G.state === 'play') updatePlayer(dt); else animate(dt, null, 0);
  const X = { player: { pos: G.pos, dancing: G.dancing }, weird: G.weird, honk: G.honk, emit: npcEvent };
  G.honk = false;
  let down = 0, staring = 0;
  for (const n of NPCS) {
    const stepped = n.update(dt, X);
    if (stepped) { const d = n.pos.distanceTo(G.pos); if (d < 10) SND.step({ speed: 1.5 / (1 + d * 0.4), surface: W.surface(n.pos.x, n.pos.z, null), big: n.P.body.feet }); }
    if (n.down) down++; if (n.staring) staring++;
  }
  G.npcsDown = down; G.npcsStaring = staring;
  if (G.state === 'play') interactions(dt);
  PR.update(dt, propEvent);
  for (const p of PR.list) {   // how far loose things have been sent
    if (p.sleep || !p.flightFrom) continue;
    const d = Math.hypot(p.pos.x - p.flightFrom.x, p.pos.z - p.flightFrom.z);
    if (d > (p.lastD || 0) + 1) { p.lastD = d; taskEvent('propTravel', { p, dist: d }); }
  }
  for (const p of PR.list) if (p.sleep) p.lastD = 0;
  if (W.smoke && Math.random() < dt * 4) puff(W.smoke.x + (Math.random() - 0.5) * 0.6, W.smoke.y, W.smoke.z, { n: 1, color: 0xcfcfcf, size: 0.4, grow: 3, speed: 0.3, up: 2, life: 3, alpha: 0.35 });
  if (W.anim) W.anim(G.t);
  if (G.grass) G.grass.update(G.t, G.pos);
  if (W.buoyObj) { W.buoyObj.position.y = -1.0 + Math.sin(G.t * 1.3) * 0.15; W.buoyObj.rotation.z = Math.sin(G.t * 0.9) * 0.06; }
  updateParts(dt);
  updateCamera(dt);
  if (G.state === 'play') { taskEvent('tick'); if (G.map.tasks.some(t => t.prog) && Math.floor(G.t * 2) !== Math.floor((G.t - dt) * 2)) renderTasks(); }
  SND.ambience(dt, G.state === 'title' ? null : G.map && G.map.id);
  $('pts').textContent = save.points.toLocaleString();
  G.pop = Math.max(0, G.pop - dt * 2.5);
  film.uniforms.time.value = G.t; film.uniforms.pop.value = G.pop * G.pop;
  updateBubbles();
  if (DBG) { let d = $('dbg'); if (!d) { d = document.createElement('div'); d.id = 'dbg'; d.style.cssText = 'position:fixed;top:120px;left:10px;color:#0f0;font:12px monospace;z-index:9;white-space:pre;text-shadow:0 0 3px #000'; document.body.appendChild(d); } d.textContent = SND.debugInfo() + ` | fps ${(1 / dtS).toFixed(0)} pr ${renderer.getPixelRatio().toFixed(2)} q ${save.quality}\npos ${G.pos.x.toFixed(1)} ${G.pos.y.toFixed(2)} ${G.pos.z.toFixed(1)} mode ${G.mode} swim ${G.swim} weird ${G.weird.toFixed(1)} props ${PR.list.length} awake ${PR.list.filter(p => !p.sleep).length} calls ${renderer.info.render.calls}`; }
}
function npcEvent(ev, n, a) {
  if (ev === 'npcLand') { const d = n.pos.distanceTo(G.pos); if (d < 30) SND.flop((a || 4) / (1 + d * 0.1), W.surface(n.pos.x, n.pos.z, null)); const s = W.surface(n.pos.x, n.pos.z, null); if (s !== 'water') puff(n.pos.x, n.pos.y + 0.1, n.pos.z, { n: 8, color: s === 'sand' ? 0xd8c8a0 : s === 'moon' ? 0xa8a6a0 : 0xcccccc, size: 0.35, speed: 2, up: 0.5, life: s === 'moon' ? 2 : 0.8, g: s === 'moon' ? 0.3 : 0, alpha: 0.5 }); }
  if (ev === 'npcSplash') { SND.splash(1.2); splashFx(n.pos.x, W.waterAt(n.pos.x, n.pos.z), n.pos.z, 1.2); score(30, 'SPLASH', n.pos.clone().add(new THREE.Vector3(0, 1.5, 0))); }
  if (ev === 'npcWall') { SND.flop(a, 'wood'); score(20, 'WALL', n.pos.clone().add(new THREE.Vector3(0, 2, 0))); }
  if (ev === 'npcBoing') SND.boing(1.1);
  if (ev === 'stare') { if (G.state === 'play' && Math.random() < 0.35 && G.t - (G.lastScratch || 0) > 6) { SND.scratch(); G.lastScratch = G.t; } }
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
  const dt = clamp((now - last) / 1000, 0, 0.1); last = now;
  dtS = lerp(dtS, dt, 0.2);
  if (G.state !== 'loading' && !MANUAL) { step(Math.min(dtS, 1 / 30)); render(); perf(dt); }
}
// test hooks
window.WHAT = { G, keys, save, step, render, camera, renderer, scene, MAPS, startMap, loadMap, mutate, slap, startFlop, honk, toggleDance, get P() { return P; }, get W() { return W; }, get PR() { return PR; }, get NPCS() { return NPCS; }, SND, toTitle };

// ?demo=… test scenes for app screenshots (?cam=yaw,pitch,dist relative to facing; ?body=preset name; ?hide=1 hides HUD)
function demo(name) {
  const at = (x, z, yaw) => { G.pos.set(x, W.ground(x, 50, z, 0.2, 60).y, z); G.yaw = yaw; G.vel.set(0, 0, 0); };
  if (Q.has('body')) { const pr = PRESETS.find(p => p[0].toLowerCase().replace(/ /g, '') === Q.get('body').toLowerCase()); if (pr) mutate({ ...pr[1] }, pr[0]); }
  const D = {
    swim: () => { at(0, 14, 0); G.pos.y = -1; keys.add('KeyW'); },
    flop: () => startFlop(),
    dive: () => { G.vel.set(Math.sin(G.yaw) * 4.5, 0, Math.cos(G.yaw) * 4.5); startFlop(); },
    slap: () => { const n = NPCS[0]; at(n.pos.x - Math.sin(n.yaw) * -0.9, n.pos.z + 0.9, Math.PI); G.yaw = Math.atan2(n.pos.x - G.pos.x, n.pos.z - G.pos.z); setTimeout(slap, 300); },
    tramp: () => { const z = W.zones.tramp; at((z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2, 0); G.pos.y = 3; G.grounded = false; keys.add('Space'); },
    dance: () => toggleDance(),
    honk: () => setTimeout(honk, 500),
    neck: () => keys.add('KeyN'),
    bodyp: () => { toggleBody(); },
    icon: () => { G.noLook = true; mutate({ head: 1.9, neck: 2.6, eyes: 1.3, arms: 1.1, hands: 1.3, legs: 1, feet: 1, belly: 1.1 }, 'Gary'); P.mouthT = 999; P.eyes.forEach(e => { e.t = 999; e.tx = 0.12; e.ty = 0; }); P.eyes[1].tx = -0.1; },
  };
  if (D[name]) D[name]();
  if (Q.has('cam')) { const [y, p, d] = Q.get('cam').split(',').map(Number); G.camYaw = G.yaw + y; G.camPitch = p; G.camDist = d; G.lastDrag = 1e9; }
  if (Q.has('hide')) document.querySelectorAll('.hud,#banner').forEach(e => e.style.display = 'none');
  if (Q.has('frz')) setTimeout(() => { G.state = 'pause'; }, +Q.get('frz') * 1000);
}

// ---------- go ----------
buildComposer(); syncSettings(); buildBodyPanel();
const gltf = new GLTFLoader();
const loadGLB = url => new Promise((res, rej) => gltf.load(url, res, e => { if (e.total) $('loadbar').style.width = (e.loaded / e.total * 100) + '%'; }, rej));
loadBase(loadGLB).then(async b => {
  base = b;
  $('loadtext').textContent = 'giving him a weird body';
  P = new Person(base, scene, { body: save.body, name: 'Gary', outfit: GARY_CLOTHES });
  $('bname').textContent = save.bodyName;
  const first = Q.has('map') ? +Q.get('map') : (save.map || 0);
  await loadMap(first);
  G.state = 'title'; G.camYaw = G.yaw + 2.6;
  renderCards();
  document.body.classList.add('ready');
  if (AUTO || Q.has('play') || Q.has('demo')) startMap(first).then(() => Q.has('demo') && demo(Q.get('demo')));
  requestAnimationFrame(t => { last = t; frame(t); });
}).catch(e => { console.error(e); $('loadtext').textContent = 'Could not load: ' + e.message; });
