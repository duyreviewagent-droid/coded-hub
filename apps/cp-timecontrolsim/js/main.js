// Time-controlSim — engine. The whole world is a pure function of world time T plus a log of things that happened
// (triggers you set off, knobs you turned). That is what makes the watch possible: rewinding just lowers T and
// forgets later events; fast-forward and slow-mo change how fast T runs; the future-glimpse evaluates T + 3 s.
import * as THREE from 'three';
import { EffectComposer } from '../three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from '../three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from '../three/addons/postprocessing/GTAOPass.js';
import { RoomEnvironment } from '../three/addons/environments/RoomEnvironment.js';
import { Audio } from './audio.js';
import { Watch } from './watch.js';
import { ghostOf, ghostMat } from './fx.js';
import { paint } from './tex.js';
import LEVELS from './levels/index.js';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const isMac = !!window.webkit?.messageHandlers?.gp;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ============================================================ settings + save
const SKEY = 'tcs-save-v1';
let save = { unlocked: 1, level: 0, deaths: 0, rewinds: 0, best: {}, run: null, settings: { sens: 1, quality: 'high', music: true, sfx: true, fov: 72 } };
try { const s = JSON.parse(localStorage.getItem(SKEY)); if (s) save = { ...save, ...s, settings: { ...save.settings, ...(s.settings || {}) } }; } catch { }
if (Q.has('quality')) save.settings.quality = Q.get('quality');
function writeSave(flash = false) { try { localStorage.setItem(SKEY, JSON.stringify(save)); } catch { } if (flash) { const s = $('saved'); s.classList.remove('show'); void s.offsetWidth; s.classList.add('show'); } }

// ============================================================ renderer + post
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, Q.has('lowres') ? 1 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.25, 0.55, 0.88);
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, rew: { value: 0 }, slow: { value: 0 }, fast: { value: 0 }, glimpse: { value: 0 }, dead: { value: 0 }, hurt: { value: 0 }, white: { value: 0 }, tint: { value: new THREE.Vector3(1, 1, 1) }, res: { value: new THREE.Vector2(innerWidth, innerHeight) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, rew, slow, fast, glimpse, dead, hurt, white; uniform vec3 tint; uniform vec2 res; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    vec3 tap(vec2 uv, float ca){ vec2 d = uv - .5; return vec3(texture2D(tDiffuse, uv + d*ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - d*ca).b); }
    void main(){
      vec2 uv = vUv; vec2 d = uv - .5;
      // rewind: VHS wobble, tracking band, horizontal tear
      float band = smoothstep(.04, 0., abs(fract(uv.y*1.0 - time*.35) - .5) - .45);
      uv.x += rew * (sin(uv.y*240. + time*40.)*.0012 + band*.012*sin(time*90.) + (h(vec2(floor(uv.y*90.), floor(time*24.)))-.5)*.004);
      float ca = .0006 + dot(d,d)*.004 + rew*.012 + fast*.006 + glimpse*.006 + slow*.004;
      vec3 c = tap(uv, ca);
      // radial time-blur for fast-forward / slow-mo
      float rb = fast*.06 + slow*.02;
      if (rb > 0.) { vec3 acc = c; for (int i = 1; i < 7; i++) { float k = float(i)/7.*rb; acc += tap(uv - d*k, ca); } c = acc/7.; }
      float l = dot(c, vec3(.299,.587,.114));
      c *= tint;
      c = mix(c, vec3(l)*vec3(.82,1.,1.12), rew*.75);       // cold, washed rewind
      c = mix(c, vec3(l)*vec3(.85,.88,1.15), slow*.55);      // bluish slow-mo
      c = mix(c, c*vec3(1.12,1.0,.82), fast*.6);             // warm fast-forward
      c = mix(c, vec3(l)*vec3(.75,.9,1.05) + c*.35, glimpse*.3);
      c = mix(c, vec3(l)*vec3(1.05,.8,.8), dead*.85);
      c += rew * band * .08;
      c += rew * (h(uv*res + time)*.12 - .06);
      // edges glow for active powers
      float e = smoothstep(.35, .75, length(d*vec2(1.2,1.)));
      c += e * (rew*vec3(.1,.35,.5) + fast*vec3(.5,.3,.05) + slow*vec3(.25,.15,.5) + glimpse*vec3(.05,.45,.3));
      c = mix(c, vec3(.55,0.,0.), e*dead*.6 + hurt*.5);
      c *= mix(1., smoothstep(.95, .25, length(d)*1.2), .55);
      c += (h(vUv*res*.5 + fract(time)*91.) - .5) * .028;
      c = mix(c, vec3(1.), white);
      gl_FragColor = vec4(c, 1.);
    }` });
composer.addPass(renderPass); composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(grade);
let gtao = null;
function setAO(on) {
  if (gtao) { composer.removePass(gtao); gtao.dispose(); gtao = null; }
  if (!on || save.settings.quality !== 'high' || Q.has('noao') || !scene) return;
  const v = renderer.getDrawingBufferSize(new THREE.Vector2());
  gtao = new GTAOPass(scene, camera, v.x, v.y); gtao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.6, thickness: 0.8, scale: 1 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 }); gtao.blendIntensity = 0.85;
  composer.insertPass(gtao, 1);
}
function resize() {
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); grade.uniforms.res.value.set(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (gtao) setAO(true);
}
addEventListener('resize', resize);

// ============================================================ sky
function makeSky(o) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(o.top) }, hor: { value: new THREE.Color(o.horizon) }, sun: { value: new THREE.Vector3(...o.sun).normalize() }, night: { value: o.night ? 1 : 0 }, flash: { value: 0 }, time: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 top, hor, sun; uniform float night, flash, time; varying vec3 vD;
      float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0., w = .5; for (int i = 0; i < 5; i++){ a += n2(p)*w; p *= 2.03; w *= .5; } return a; }
      void main(){
        vec3 d = normalize(vD); float y = d.y;
        vec3 c = mix(hor, top, pow(clamp(y, 0., 1.), .55));
        if (y < 0.) c = mix(hor, hor*.55, clamp(-y*4., 0., 1.));
        float s = max(dot(d, sun), 0.);
        if (night < .5) { c += vec3(1., .92, .75) * (pow(s, 900.)*30. + pow(s, 12.)*.35 + pow(s, 3.)*.08); }
        if (y > 0.) { vec2 uv = d.xz/(y+.12)*1.4 + vec2(time*.004, 0.); float cl = smoothstep(.5, .85, fbm(uv)); float cl2 = fbm(uv*2.3 + 7.);
          vec3 cc = night > .5 ? vec3(.07,.08,.1) + flash*.6 : mix(vec3(1.), vec3(.75,.78,.85), cl2) * (1. + pow(s, 4.)*.6);
          c = mix(c, cc, cl * (night > .5 ? .95 : .7) * smoothstep(0., .15, y)); }
        c += flash * vec3(.55,.6,.75) * (night > .5 ? 1. : 0.);
        gl_FragColor = vec4(c, 1.);
      }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), m); mesh.renderOrder = -10; mesh.frustumCulled = false; return mesh;
}

// ============================================================ input
const keys = new Set(), pressed = new Set();
const look = { dx: 0, dy: 0 };
let locked = false, macLocked = false;
addEventListener('keydown', e => { if (e.repeat) { if (e.code === 'Tab') e.preventDefault(); return; } keys.add(e.code); pressed.add(e.code); if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); onKey(e.code); });
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
// the cursor is never hidden or captured: push it toward an edge of the screen and the view turns that way
const mouse = { x: 0.5, y: 0.5, inside: false };
addEventListener('mousemove', e => { mouse.x = e.clientX / innerWidth; mouse.y = e.clientY / innerHeight; mouse.inside = true; });
document.addEventListener('mouseleave', () => { mouse.inside = false; });
addEventListener('blur', () => { mouse.inside = false; });
canvas.addEventListener('mousedown', e => { if (state === 'play' && e.button === 0 && curInter && !dead) curInter.act(ctx); });
function steer(dt) {
  if (!mouse.inside) return;
  const dz = 0.14, f = v => { const a = Math.abs(v); if (a < dz) return 0; return Math.sign(v) * Math.pow((Math.min(1, a) - dz) / (1 - dz), 1.6); };
  const s = save.settings.sens; P.yaw -= f((mouse.x - 0.5) * 2) * 2.7 * s * dt; P.pitch = clamp(P.pitch - f((mouse.y - 0.5) * 2) * 1.7 * s * dt, -1.35, 1.35);
}
function askLock() { }
function unlock() { }

// ============================================================ audio + watch
const A = new Audio(); A.music = save.settings.music; A.sfx = save.settings.sfx;
const camera = new THREE.PerspectiveCamera(save.settings.fov, innerWidth / innerHeight, 0.03, 900);
camera.rotation.order = 'YXZ';
const watch = new Watch(camera);

// ============================================================ world state
let scene = null, W = null, level = 0, state = 'title';
let T = 0, mode = 'normal', charge = 1, dead = false, deathT = 0, deathCause = '', freeRew = 0, deadAnim = 0, hurt = 0;
let events = [], hist = [], ghosts = [], introT = 0, completeT = -1, levelDeaths = 0, levelRewinds = 0, realT = 0, scanT = -99, toastQ = [];
let sun = null, sky = null, hemi = null, cp = null;
function reachedCP(id) { return cp && (cp.id === id || cp.order >= W.cps.findIndex(c => c.id === id)); }
function reachCP(c) {
  cp = { id: c.id, name: c.name, order: W.cps.indexOf(c), T, events: events.map(e => ({ ...e })), P: { x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: 0 } };
  A.play('win', { ui: true, gain: 0.45, rate: 1.5 }); const el = $('cpFlash'); el.querySelector('b').textContent = c.name; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  charge = 1; autosave(true);
}
function toCheckpoint() {
  if (!cp) { restartLevel(); return; }
  $('death').classList.add('hide'); dead = false; hurt = 0; deadAnim = 0; T = cp.T; events = cp.events.map(e => ({ ...e })); hist = [];
  Object.assign(P, cp.P, { vx: 0, vy: 0, vz: 0, crouch: 0, mantle: null, ground: true }); hist.push(snap()); charge = 1; A.play('rw_start', { ui: true }); toast('Back to checkpoint: ' + cp.name);
}
const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, r: 0.3, h: 1.8, crouch: 0, ground: true, bob: 0, stepAcc: 0, mantle: null, lastStep: 0 };
const EYE = 1.68, STAND = 1.8, CROUCH = 1.15, STEP = 0.36, GRAV = 9.8;
const god = Q.has('god');

function ev(id) { for (const e of events) if (e.id === id) return e.T; return Infinity; }
function evd(id) { for (const e of events) if (e.id === id) return e.d; return null; }
function log(id, d = null) { if (ev(id) <= T) return; events.push({ id, T, d }); }
function histAt(t) {
  if (!hist.length || t >= hist[hist.length - 1].T) return { ...P, T: t };
  if (t <= hist[0].T) return hist[0];
  let lo = 0, hi = hist.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (hist[m].T <= t) lo = m; else hi = m; }
  const a = hist[lo], b = hist[hi], f = (t - a.T) / Math.max(1e-6, b.T - a.T);
  let dyaw = b.yaw - a.yaw; if (dyaw > Math.PI) dyaw -= Math.PI * 2; if (dyaw < -Math.PI) dyaw += Math.PI * 2;
  return { T: t, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, yaw: a.yaw + dyaw * f, pitch: a.pitch + (b.pitch - a.pitch) * f, vx: b.vx, vy: b.vy, vz: b.vz, crouch: a.crouch + (b.crouch - a.crouch) * f, ground: b.ground };
}
const ctx = {
  get T() { return T; }, P, ev, evd, has: id => ev(id) <= T, log: (id, d) => log(id, d), hist: histAt,
  sfx: (n, pos, o = {}) => A.play(n, { pos, ...o }), toast: t => toast(t), data: null,
};

// ------------------------------------------------------------ world builder API handed to levels
function makeW(sc) {
  const root = new THREE.Group(); sc.add(root);
  const w = {
    scene: sc, root, cols: [], surfs: [], hazards: [], inters: [], poses: [], data: {}, ground: 0, killY: -40, holes: [], cps: [],
    col(x0, y0, z0, x1, y1, z1) { w.cols.push([Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)]); },
    surf(x0, z0, x1, z1, type) { w.surfs.push([x0, z0, x1, z1, type]); },
    hazard(h) { h.cues = h.cues || []; w.hazards.push(h); return h; },
    inter(i) { w.inters.push(i); return i; },
    pose(fn) { w.poses.push(fn); },
    sun(o) { w.sunOpt = o; },
    hole(x0, z0, x1, z1, floor, m) { w.holes.push({ x0, z0, x1, z1, floor, m }); },
    checkpoint(c) { w.cps.push(c); },
    mark(m) { (w.marks || (w.marks = [])).push(m); },
  };
  return w;
}
function surfAt(x, z) { let s = 'concrete'; for (const r of W.surfs) if (x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]) s = r[4]; return s; }

function disposeScene(sc) { sc.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }

function loadLevel(i, { resume = null } = {}) {
  A.stopAll();
  if (scene) { disposeScene(scene); scene.remove(camera); }
  level = i; save.level = i; scene = new THREE.Scene(); scene.add(camera);
  W = makeW(scene); ctx.data = W.data;
  LEVELS[i].build(W);
  const E = W.env;
  // lighting + environment
  renderer.toneMappingExposure = E.exposure ?? 1;
  hemi = new THREE.HemisphereLight(...(E.hemi || [0xffffff, 0x444444, 0.3])); scene.add(hemi);
  if (E.kind === 'outdoor') {
    sky = makeSky(E.sky); scene.add(sky);
    const envScene = new THREE.Scene(); const s2 = makeSky(E.sky); envScene.add(s2); s2.material.uniforms.flash.value = 0;
    if (E.storm) { const glow = new THREE.Mesh(new THREE.SphereGeometry(40, 16, 8), new THREE.MeshBasicMaterial({ color: 0x2a2018, side: THREE.BackSide })); envScene.add(glow); }
    scene.environment = pmrem.fromScene(envScene, 0.02, 0.1, 1000).texture; scene.background = null;
  } else { sky = null; scene.environment = roomEnv; scene.background = new THREE.Color(E.bg ?? 0x000000); }
  scene.environmentIntensity = E.envInt ?? 0.4;
  if (E.fog) scene.fog = new THREE.Fog(...E.fog);
  if (W.sunOpt) {
    const o = W.sunOpt; sun = new THREE.DirectionalLight(o.color, o.intensity); sun.userData = o;
    sun.castShadow = save.settings.quality !== 'low'; const ms = save.settings.quality === 'high' ? 4096 : 2048; sun.shadow.mapSize.set(ms, ms);
    const b = o.box; Object.assign(sun.shadow.camera, { left: -b, right: b, top: b, bottom: -b, near: 0.5, far: 220 }); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);
    const d = new THREE.Vector3(...o.dir).normalize(); sun.userData.d = d;
    if (!o.follow) { const c = new THREE.Vector3(...(o.center || [0, 0, 0])); sun.position.copy(c).addScaledVector(d, 60); sun.target.position.copy(c); }
  } else sun = null;
  // shadows for point/spot lights stay off (except ones a level opted in), meshes in the world receive
  bloom.strength = E.bloom ?? 0.25;
  renderPass.scene = scene; renderPass.camera = camera; setAO(E.ao);
  // ghosts for the future-glimpse
  ghosts = [];
  for (const h of W.hazards) if (h.ghost && h.obj) {
    const gs = GH.map(st => { const g = ghostOf(h.obj, st.m); (h.obj.parent || scene).add(g); return g; });
    const scanG = ghostOf(h.obj, scanMat); (h.obj.parent || scene).add(scanG); ghosts.push({ h, gs, scanG });
  }
  markObjs = [];
  scene.traverse(o => { if (o.isPointLight && !o.castShadow) o.castShadow = false; });
  // reset time
  T = 0; events = []; hist = []; mode = 'normal'; charge = 1; dead = false; freeRew = 0; completeT = -1; cp = resume?.cp || null; pendingDeath = null; levelDeaths = 0; levelRewinds = 0; deadAnim = 0;
  const s = W.spawn; Object.assign(P, { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, yaw: s.yaw, pitch: 0, crouch: 0, h: STAND, ground: true, mantle: null });
  if (resume) { T = resume.T; events = resume.events.map(e => ({ ...e })); Object.assign(P, resume.P); }
  if (Q.has('T') && !resume) { T = +Q.get('T'); }
  if (Q.has('pos')) { const [x, z, y] = Q.get('pos').split(',').map(Number); P.x = x; P.z = z; if (!isNaN(y)) P.y = y; }
  if (Q.has('yaw')) P.yaw = +Q.get('yaw'); if (Q.has('pitch')) P.pitch = +Q.get('pitch');
  if (Q.has('events')) for (const id of Q.get('events').split(',')) { const [n, t] = id.split('@'); events.push({ id: n, T: t ? +t : 0, d: null }); }
  hist.push(snap());
  // audio
  A.setRoom(...(E.room || [0.6, 3]));
  A.playMusic(LEVELS[i].music); A.prerender([LEVELS[(i + 1) % LEVELS.length].music]);
  // HUD
  $('lvlName').textContent = LEVELS[i].name; $('lvlClock').textContent = `${LEVELS[i].clock} · ${LEVELS[i].place}`;
  $('icClock').textContent = LEVELS[i].clock; $('icName').textContent = LEVELS[i].name; $('icPlace').textContent = LEVELS[i].place; $('icText').textContent = LEVELS[i].intro;
  introT = Q.has('auto') || resume ? 0 : 4.2; $('introCard').classList.toggle('show', introT > 0);
  if (LEVELS[i].tip && state === 'play') setTimeout(() => { if (level === i && state === 'play') toast(LEVELS[i].tip, 7); }, introT * 1000 + 400);
  renderObjectives(); $('complete').classList.add('hide'); $('death').classList.add('hide'); clearScan();
  if (i === 0 && !resume && !Q.has('auto') && state === 'play') setTimeout(() => showHelpOnce(), 4600);
  resize();
}
function snap() { return { T, x: P.x, y: P.y, z: P.z, vx: P.vx, vy: P.vy, vz: P.vz, yaw: P.yaw, pitch: P.pitch, crouch: P.crouch, ground: P.ground }; }

// ============================================================ player physics
function allCols() {
  // only boxes near the player (levels are long now)
  const out = [], x0 = P.x - 8, x1 = P.x + 8, z0 = P.z - 8, z1 = P.z + 8;
  for (const c of W.cols) if (c[3] > x0 && c[0] < x1 && c[5] > z0 && c[2] < z1) out.push(c);
  for (const h of W.hazards) if (h.colliders) for (const c of h.colliders(ctx)) out.push(c);
  return out;
}
function hit(cols, x, y, z, h) { const r = P.r; for (const b of cols) if (x + r > b[0] && x - r < b[3] && z + r > b[2] && z - r < b[5] && y + h > b[1] + 1e-4 && y < b[4] - 1e-4) return b; return null; }
/** floor height under (x,z): the level's ground, except over holes (shafts, pits, roof edges) */
function groundAt(x, z) {
  for (const o of W.holes) { const m = o.m ?? 0.15; if (x > o.x0 + m && x < o.x1 - m && z > o.z0 + m && z < o.z1 - m) return o.floor; }
  return W.groundFn ? W.groundFn(x, z) : W.ground;
}
function movePlayer(dt) {
  const cols = allCols();
  if (P.mantle) { const m = P.mantle; m.t += dt / 0.42; const f = Math.min(1, m.t); P.y = m.y0 + (m.y1 - m.y0) * Math.min(1, f * 1.6); if (f > 0.55) { P.x = m.x0 + (m.x1 - m.x0) * (f - 0.55) / 0.45; P.z = m.z0 + (m.z1 - m.z0) * (f - 0.55) / 0.45; } if (f >= 1) { P.mantle = null; P.vy = 0; P.ground = true; } return; }
  // crouch
  const wantC = keys.has('KeyC') || keys.has('ControlLeft') || keys.has('ControlRight');
  const tgt = wantC ? 1 : (hit(cols, P.x, P.y, P.z, STAND) ? 1 : 0); P.crouch += (tgt - P.crouch) * Math.min(1, dt * 12); P.h = STAND + (CROUCH - STAND) * P.crouch;
  // wish direction
  let fx = 0, fz = 0; if (keys.has('KeyW') || keys.has('ArrowUp')) fz -= 1; if (keys.has('KeyS') || keys.has('ArrowDown')) fz += 1; if (keys.has('KeyA') || keys.has('ArrowLeft')) fx -= 1; if (keys.has('KeyD') || keys.has('ArrowRight')) fx += 1;
  const l = Math.hypot(fx, fz); if (l) { fx /= l; fz /= l; }
  const sin = Math.sin(P.yaw), cos = Math.cos(P.yaw); const wx = fx * cos + fz * sin, wz = -fx * sin + fz * cos;
  const sprint = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && P.crouch < 0.5;
  const speed = P.crouch > 0.5 ? 1.7 : sprint ? 5.6 : 3.1;
  const acc = P.ground ? 14 : 3; P.vx += (wx * speed - P.vx) * Math.min(1, acc * dt); P.vz += (wz * speed - P.vz) * Math.min(1, acc * dt);
  if (P.ground && pressed.has('Space')) { P.vy = 3.7; P.ground = false; A.play('jump', { gain: 0.6, verb: 0.3 }); }
  // horizontal (axis separated, with step-up)
  let blocked = null;
  for (const ax of ['x', 'z']) {
    const d = (ax === 'x' ? P.vx : P.vz) * dt; if (!d) continue; P[ax] += d;
    for (let it = 0; it < 4; it++) {
      const b = hit(cols, P.x, P.y, P.z, P.h); if (!b) break;
      if (b[4] - P.y <= STEP && (P.ground || P.vy <= 0) && !hit(cols, P.x, b[4] + 0.001, P.z, P.h)) { P.y = b[4] + 0.0005; continue; }
      if (ax === 'x') { P.x = d > 0 ? b[0] - P.r - 1e-4 : b[3] + P.r + 1e-4; P.vx = 0; } else { P.z = d > 0 ? b[2] - P.r - 1e-4 : b[5] + P.r + 1e-4; P.vz = 0; }
      blocked = b;
    }
  }
  // mantle onto ledges up to 1.35 m when you jump at them
  if (blocked && (keys.has('Space')) && l) {
    const top = blocked[4], rise = top - P.y;
    if (rise > STEP && rise < 1.38) { const nx = P.x + wx * 0.55, nz = P.z + wz * 0.55; if (!hit(cols, nx, top + 0.01, nz, CROUCH)) { P.mantle = { t: 0, y0: P.y, y1: top + 0.01, x0: P.x, z0: P.z, x1: nx, z1: nz }; P.vx = P.vz = P.vy = 0; A.play('land', { gain: 0.4 }); return; } }
  }
  // vertical
  const wasGround = P.ground; P.vy -= GRAV * dt; const yPrev = P.y; P.y += P.vy * dt; P.ground = false;
  const b = hit(cols, P.x, P.y, P.z, P.h);
  if (b) {
    if (P.vy <= 0 && b[4] <= yPrev + STEP + 0.02) { P.y = b[4]; if (!wasGround && P.vy < -3) land(P.vy); P.vy = 0; P.ground = true; }
    else if (P.vy > 0 && b[1] >= yPrev + P.h - 0.05) { P.y = b[1] - P.h - 1e-3; P.vy = 0; }
    else pushOut(b);   // something appeared around us (fallen object): shove sideways, never teleport on top
  }
  const gy = groundAt(P.x, P.z);
  if (P.y <= gy && yPrev >= gy - 0.25) { if (!wasGround && P.vy < -3) land(P.vy); P.y = gy; P.vy = 0; P.ground = true; }
  // small step-down snap so stairs don't feel floaty
  if (!P.ground && wasGround && P.vy <= 0) { const below = hit(cols, P.x, P.y - STEP, P.z, P.h); if (below && below[4] <= P.y + 1e-3) { P.y = below[4]; P.vy = 0; P.ground = true; } else if (P.y - STEP <= gy && P.y > gy) { P.y = gy; P.ground = true; P.vy = 0; } }
  if (P.ground) P.fallFrom = P.y; else P.fallFrom = Math.max(P.fallFrom ?? P.y, P.y);
  // footsteps
  const hs = Math.hypot(P.vx, P.vz);
  if (P.ground && hs > 0.4) { P.stepAcc += hs * dt; P.bob += hs * dt * 2.25; const stride = sprint ? 0.95 : P.crouch > 0.5 ? 0.6 : 0.78; if (P.stepAcc > stride) { P.stepAcc = 0; step(); } } else P.bob += (Math.round(P.bob / Math.PI) * Math.PI - P.bob) * Math.min(1, dt * 6);
}
function pushOut(b) {
  const opts = [[b[0] - P.r - 1e-3 - P.x, 0], [b[3] + P.r + 1e-3 - P.x, 0], [0, b[2] - P.r - 1e-3 - P.z], [0, b[5] + P.r + 1e-3 - P.z]];
  opts.sort((a, c) => Math.hypot(...a) - Math.hypot(...c)); P.x += opts[0][0]; P.z += opts[0][1];
}
function step() { const s = surfAt(P.x, P.z); const n = { wood: 'step_wood', tile: 'step_tile', concrete: 'step_concrete', carpet: 'step_carpet', wet: 'step_wet', metal: 'step_metal', gravel: 'step_gravel' }[s] || 'step_concrete'; A.play(n, { gain: P.crouch > 0.5 ? 0.35 : 0.75, rate: 0.92 + Math.random() * 0.16, verb: 0.5 }); }
function land(vy) {
  A.play('land', { gain: Math.min(1, -vy / 7) }); camKick = Math.min(0.12, -vy * 0.012);
  const drop = (P.fallFrom ?? P.y) - P.y; if (drop > 4.2 || vy < -9.6) { A.play('thud', { gain: 1 }); pendingDeath = drop > 9 ? 'Fell to your death' : 'Broke your neck in a fall'; }
}
let pendingDeath = null;
let camKick = 0;

// ============================================================ the time engine
const REW = 3.0, SLOW = 0.3, FAST = 3.5;
const COST = { rewind: 0.075, fast: 0.05, slow: 0.06, glimpse: 0.055 };
let prevMode = 'normal', emptyLock = 0;
function wantMode() {
  if (keys.has('KeyR')) return 'rewind';
  if (dead) return 'dead';
  if (keys.has('KeyF')) return 'fast';
  if (keys.has('KeyQ')) return 'slow';
  if (keys.has('KeyG')) return 'glimpse';
  return 'normal';
}
function fireCues(T0, T1) {
  const rev = T1 < T0; const lo = Math.min(T0, T1), hi = Math.max(T0, T1); if (hi - lo <= 0) return;
  for (const h of W.hazards) for (const c of h.cues) {
    let hitT = null;
    if (c.every) { const n0 = Math.floor((lo - c.at) / c.every), n1 = Math.floor((hi - c.at) / c.every); if (n1 > n0 && hi >= c.at) hitT = c.at + n1 * c.every; }
    else { const t = c.t(ctx); if (t > lo && t <= hi) hitT = t; }
    if (hitT === null || (c.when && !c.when(ctx))) continue;
    if (rev && hi - lo > 0.5) continue;
    A.play(c.s, { pos: c.posf ? c.posf(ctx) : c.pos, gain: c.gain ?? 1, reverse: rev, ref: c.ref ?? 3 });
  }
}
function die(cause) {
  if (god || dead) return; dead = true; deathT = T; deathCause = cause; freeRew = 4; deadAnim = 0; hurt = 1;
  save.deaths++; levelDeaths++; A.play('death', { ui: true, gain: 0.9 }); A.play('heartbeat', { ui: true, gain: 0.5 });
  $('deathCause').textContent = cause; $('deathCount').textContent = `Deaths today: ${save.deaths}`;
  $('death').classList.remove('hide'); $('dRestart').textContent = cp ? 'back to checkpoint: ' + cp.name : 'restart the chapter';
  if (!seenHint.rewind) { seenHint.rewind = true; $('deathHint').classList.add('pulse'); }
}
const seenHint = {};
function timeStep(dt) {
  const want = wantMode();
  let m = want;
  // charge: dying gives you 4 s of rewind for free
  if (m === 'rewind' || m === 'fast' || m === 'slow' || m === 'glimpse') {
    const free = m === 'rewind' && freeRew > 0;
    if (!free && charge <= 0.001) { if (emptyLock <= 0) { A.play('empty', { ui: true }); emptyLock = 1.2; toast('Watch is out of charge — let it recover'); } m = dead ? 'dead' : 'normal'; }
  }
  emptyLock -= dt;
  if (m !== prevMode) {
    if (m === 'rewind') { A.play('rw_start', { ui: true, gain: 0.8 }); levelRewinds++; save.rewinds++; }
    if (m === 'slow') A.play('slow_start', { ui: true, gain: 0.8 });
    if (m === 'glimpse') A.play('glimpse', { ui: true, gain: 0.7 });
    if (prevMode === 'rewind') { while (hist.length > 1 && hist[hist.length - 1].T > T) hist.pop(); if (dead && T < deathT - 0.05) { dead = false; $('death').classList.add('hide'); hurt = 0; } }
    prevMode = m;
  }
  mode = m;
  if (m === 'rewind') {
    const T0 = T; const dT = Math.min(T, dt * REW); T -= dT;
    if (freeRew > 0) freeRew -= dT; else charge = Math.max(0, charge - COST.rewind * dt);
    events = events.filter(e => e.T <= T);
    const s = histAt(T); Object.assign(P, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, vx: s.vx, vy: s.vy, vz: s.vz, crouch: s.crouch, ground: s.ground, mantle: null }); P.h = STAND + (CROUCH - STAND) * P.crouch;
    fireCues(T0, T);
    A.loop('rw', 'rw_loop', { ui: true, gain: 0.55 });
    if (T <= 0) toastOnce('start', 'Back to the start of the day.');
    return;
  }
  if (dead) { deadAnim = Math.min(1, deadAnim + dt * 1.6); return; }
  const scale = m === 'slow' ? SLOW : m === 'fast' ? FAST : 1;
  if (COST[m]) charge = Math.max(0, charge - COST[m] * dt); else charge = Math.min(1, charge + 0.06 * dt);
  if (m === 'fast') A.loop('ff', 'ff_loop', { ui: true, gain: 0.4 }); if (m === 'slow') A.loop('sl', 'slow_loop', { ui: true, gain: 0.7 });
  // the player lives in real time; the world advances by dt*scale
  if (introT <= 0 && completeT < 0) movePlayer(dt);
  const T0 = T; const T1 = T + dt * scale * (introT > 0 ? 0 : 1);
  // sub-step the world so fast-forward can't skip through a hazard
  const n = Math.max(1, Math.ceil((T1 - T0) / 0.02));
  for (let i = 1; i <= n && !dead; i++) {
    const ta = T; T = T0 + (T1 - T0) * i / n;
    for (const h of W.hazards) if (h.trigger && ev(h.id) > T) { const r = h.trigger(P, ctx); if (r) log(h.id, h.predict ? h.predict(P, ctx) : null); }
    fireCues(ta, T);
    if (completeT < 0) for (const h of W.hazards) {
      if (!h.kill) continue; if (h.at && !h.global && Math.hypot(h.at.x - P.x, h.at.z - P.z) > (h.range || 70)) continue;
      const c = h.kill(P, ctx); if (c) { die(c); break; }
    }
    if (pendingDeath) { die(pendingDeath); pendingDeath = null; }
    if (P.y < W.killY) die(W.fallCause || 'Fell to your death');
  }
  if (!dead && completeT < 0) for (const c of W.cps) if (!reachedCP(c.id) && c.test(P, ctx)) reachCP(c);
  if (hist.length && hist[hist.length - 1].T > T) while (hist.length > 1 && hist[hist.length - 1].T > T) hist.pop();
  if (!hist.length || T - hist[hist.length - 1].T > 1 / 90 || T === 0) hist.push(snap());
}

// ============================================================ frame
let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 60, autosaveT = 0;
const bobV = { x: 0, y: 0 };
function frame(now) {
  const rawDt = (now - last) / 1000; last = now; const dt = Math.min(0.05, Math.max(0, rawDt)); realT += dt;
  fpsAcc += rawDt; fpsN++; if (fpsAcc > 1) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  if (state === 'play' || state === 'title') update(dt);
  pressed.clear();
  if (scene) { composer.render(dt); }
  A.endFrame();
}
function update(dt) {
  if (state === 'title') { titleCam(dt); posesAt(); return; }
  if (introT > 0) { introT -= dt; if (introT <= 0) $('introCard').classList.remove('show'); }
  // look
  if (mode !== 'rewind' && !dead && introT <= 0 && completeT < 0) steer(dt);
  timeStep(dt);
  posesAt();
  // camera
  const bob = Math.sin(P.bob) * 0.035 * (P.ground ? 1 : 0), side = Math.cos(P.bob * 0.5) * 0.025;
  bobV.x = side; bobV.y = bob;
  camKick *= Math.exp(-dt * 10);
  const eye = P.y + P.h - (STAND - EYE) - camKick + bob;
  camera.position.set(P.x + Math.cos(P.yaw) * side, eye, P.z - Math.sin(P.yaw) * side);
  const breathe = Math.sin(realT * 1.6) * 0.004, sway = Math.sin(realT * 0.7) * 0.0025;
  camera.position.y += breathe * 2; camera.rotation.set(P.pitch + breathe, P.yaw + sway, side * 0.15);
  // death: time freezes and the camera pulls back so you can see what got you
  if (mode === 'rewind' || !dead) deadAnim = Math.max(0, deadAnim - dt * 4);
  if (deadAnim > 0) {
    const e = deadAnim * deadAnim * (3 - 2 * deadAnim), cols = W.cols;
    const bx = Math.sin(P.yaw), bz = Math.cos(P.yaw); let reach = 0.2;
    for (let d = 0.3; d <= 3.2; d += 0.1) { const x = P.x + bx * d, z = P.z + bz * d, y = P.y + 2.3; let hitc = false; for (const b of cols) if (x > b[0] - 0.25 && x < b[3] + 0.25 && z > b[2] - 0.25 && z < b[5] + 0.25 && y > b[1] - 0.2 && y < b[4] + 0.2) { hitc = true; break; } if (hitc) break; reach = d; }
    const cx = P.x + bx * reach, cz = P.z + bz * reach, cy = P.y + Math.min(2.4, (W.data.ceilFn ? W.data.ceilFn(P) : (W.data.ceil ?? 99)) - P.y - 0.25);
    camera.position.set(camera.position.x + (cx - camera.position.x) * e, camera.position.y + (cy - camera.position.y) * e, camera.position.z + (cz - camera.position.z) * e);
    const q0 = camera.quaternion.clone(); camera.lookAt(P.x, P.y + 0.9, P.z); const q1 = camera.quaternion.clone(); camera.quaternion.copy(q0).slerp(q1, e);
  }
  const fovT = save.settings.fov + (mode === 'fast' ? 8 : mode === 'slow' ? -4 : mode === 'rewind' ? 4 : 0) + (Math.hypot(P.vx, P.vz) > 4.5 ? 4 : 0);
  camera.fov += (fovT - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix();
  // sun follows the player for crisp shadows
  if (sun && sun.userData.follow) { const d = sun.userData.d; const tx = Math.round(P.x / 2) * 2, tz = Math.round(P.z / 2) * 2; sun.target.position.set(tx, 0, tz); sun.position.set(tx + d.x * 80, d.y * 80, tz + d.z * 80); }
  // storm flash
  const fl = W.data.flash || 0; if (sky) { sky.material.uniforms.flash.value = fl; sky.material.uniforms.time.value = T; }
  if (W.env.storm) { hemi.intensity = W.env.hemi[2] + fl * 3.5; if (sun) sun.intensity = W.sunOpt.intensity + fl * 9; }
  // watch + post
  watch.update(dt, mode, charge, T, bobV, state === 'play' && completeT < 0);
  const U = grade.uniforms; const k = Math.min(1, dt * 8);
  U.time.value = realT; U.rew.value += ((mode === 'rewind' ? 1 : 0) - U.rew.value) * k; U.slow.value += ((mode === 'slow' ? 1 : 0) - U.slow.value) * k; U.fast.value += ((mode === 'fast' ? 1 : 0) - U.fast.value) * k; U.glimpse.value += ((mode === 'glimpse' ? 1 : 0) - U.glimpse.value) * k;
  U.dead.value += ((dead && mode !== 'rewind' ? 1 : 0) - U.dead.value) * Math.min(1, dt * 4); hurt *= Math.exp(-dt * 3); U.hurt.value = hurt;
  const tint = W.env.grade || [1, 1, 1]; U.tint.value.set(...tint);
  U.white.value = completeT >= 0 ? Math.min(1, (realT - completeT) / 1.4) * (W.env.storm ? 0 : 0.0) : 0;
  A.setTime(mode === 'rewind' ? -1 : mode === 'slow' ? SLOW : mode === 'fast' ? FAST : 1, dead && mode !== 'rewind' ? 'dead' : mode);
  A.listener(camera);
  // ambience + hazard loops
  for (const a of W.env.amb || []) A.loop('amb_' + a.name, a.name, { amb: true, gain: a.gain, rate: mode === 'rewind' ? 0.8 : 1 });
  if (!dead || mode === 'rewind') for (const h of W.hazards) if (h.sound) h.sound(ctx, A);
  if (dead && mode !== 'rewind') A.loop('hb', 'heartbeat', { ui: true, gain: 0.0 });
  // interactions + HUD
  interact(); hud(dt);
  if (W.goal(ctx) && completeT < 0 && !dead) complete();
  autosaveT += dt; if (autosaveT > 30) { autosaveT = 0; autosave(); }
}
// the future glimpse: every moving danger is drawn as an onion-skin of where it will be over the next 3 s,
// and every zone/pit/timer gets a coloured floor marker that counts down to when it is deadly
const GH = [{ dt: 0.6, c: 0xd8fdff, o: 0.5 }, { dt: 1.5, c: 0x4fd2ff, o: 0.34 }, { dt: 2.6, c: 0x5a7cff, o: 0.22 }].map(g => ({ ...g, m: new THREE.MeshBasicMaterial({ color: g.c, transparent: true, opacity: g.o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }) }));
const scanMat = new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
let markObjs = [];
function markObj(m) {
  const g = new THREE.Group(); scene.add(g);
  const geo = m.r ? new THREE.CircleGeometry(m.r, 40) : new THREE.PlaneGeometry(m.w, m.d);
  const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  fill.rotation.x = -Math.PI / 2; fill.position.set(m.x, m.y + 0.03, m.z); g.add(fill);
  const edge = new THREE.LineLoop(new THREE.EdgesGeometry(geo).toNonIndexed ? new THREE.BufferGeometry().setFromPoints(m.r ? Array.from({ length: 41 }, (_, i) => new THREE.Vector3(Math.cos(i / 40 * 6.283) * m.r, Math.sin(i / 40 * 6.283) * m.r, 0)) : [new THREE.Vector3(-m.w / 2, -m.d / 2, 0), new THREE.Vector3(m.w / 2, -m.d / 2, 0), new THREE.Vector3(m.w / 2, m.d / 2, 0), new THREE.Vector3(-m.w / 2, m.d / 2, 0)]) : geo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, fog: false }));
  edge.rotation.x = -Math.PI / 2; edge.position.set(m.x, m.y + 0.04, m.z); g.add(edge);
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthTest: false, fog: false, sizeAttenuation: false })); sp.scale.set(0.3, 0.075, 1); sp.position.set(m.x, m.y + (m.ly ?? 1.9), m.z); sp.renderOrder = 10; g.add(sp);
  return { m, g, fill, edge, cv, tx, last: '' };
}
function drawLabel(o, text, col) {
  if (o.last === text + col) return; o.last = text + col; const g = o.cv.getContext('2d'); g.clearRect(0, 0, 512, 128);
  g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.roundRect(6, 14, 500, 100, 24); g.fill(); g.strokeStyle = col; g.lineWidth = 5; g.stroke();
  g.fillStyle = col; g.font = 'bold 50px Helvetica'; g.textAlign = 'center'; g.fillText(text, 256, 82); o.tx.needsUpdate = true;
}
function posesAt() {
  for (const h of W.hazards) if (h.pose) h.pose(h.obj, ctx, false);
  for (const fn of W.poses) fn(ctx);
  const show = mode === 'glimpse', scanning = realT - scanT < 6;
  const near = h => !h.at || Math.hypot(h.at.x - P.x, h.at.z - P.z) < (h.range || 70) + 20;
  for (const { h, gs, scanG } of ghosts) {
    const on = near(h);
    gs.forEach((g, i) => {
      if (!show || !on) { g.visible = false; return; }
      const la = GH[i].dt; const gctx = Object.create(ctx); Object.defineProperty(gctx, 'T', { get: () => T + la });
      gctx.ev = id => { const e = ev(id); if (e < Infinity) return e; return id === h.id && h.trigger ? T : Infinity; };
      gctx.evd = id => { const d = evd(id); if (d) return d; return id === h.id && h.predict ? h.predict(P, ctx) : null; };
      gctx.has = id => gctx.ev(id) <= T + la;
      g.visible = true; g.position.copy(h.obj.position); g.rotation.copy(h.obj.rotation); g.scale.copy(h.obj.scale);
      h.pose(g, gctx, true);
      // a ghost that sits exactly where the real thing already is tells you nothing: hide it
      if (g.visible && g.position.distanceToSquared(h.obj.position) < 0.0004 && Math.abs(g.rotation.x - h.obj.rotation.x) + Math.abs(g.rotation.z - h.obj.rotation.z) < 0.01 && !h.obj.getObjectByName('tip')) g.visible = false;
    });
    scanG.visible = scanning && !show && on; if (scanG.visible) { scanG.position.copy(h.obj.position); scanG.rotation.copy(h.obj.rotation); h.pose(scanG, ctx, true); }
  }
  scanMat.opacity = 0.22 + 0.1 * Math.sin(realT * 8);
  // floor markers with countdowns
  if (show && W.marks && !markObjs.length) markObjs = W.marks.map(markObj);
  for (const o of markObjs) {
    let mx = o.m.x, mz = o.m.z, my = o.m.y; if (o.m.posf) { const p = o.m.posf(ctx); o.g.position.set(p.x - o.m.x, p.y - o.m.y, p.z - o.m.z); mx = p.x; mz = p.z; my = p.y; }
    const vis = show && Math.hypot(mx - P.x, mz - P.z) < 40 && Math.abs(my - P.y) < 2.6 && (!o.m.when || o.m.when(ctx)); o.g.visible = vis; if (!vis) continue;
    let n = Infinity; for (let k = 0; k <= 30; k++) { if (o.m.live(T + k * 0.1, ctx)) { n = k * 0.1; break; } }
    let col, text, op;
    if (o.m.always) { col = '#ff4a3a'; text = o.m.label || 'DEADLY DROP'; op = 0.3; }
    else if (n === 0) { col = '#ff4a3a'; text = (o.m.label || 'DANGER') + ' NOW'; op = 0.45 + 0.15 * Math.sin(realT * 14); }
    else if (n < Infinity) { col = '#ffb340'; text = `${o.m.label || 'DANGER'} IN ${n.toFixed(1)} s`; op = 0.15 + 0.3 * (1 - n / 3); }
    else { let s2 = 0; for (let k = 1; k <= 30; k++) if (!o.m.live(T + k * 0.1, ctx)) s2 = k * 0.1; else break; col = '#6dffb2'; text = 'SAFE ≥ 3 s'; op = 0.12; }
    o.fill.material.color.set(col); o.fill.material.opacity = op; o.edge.material.color.set(col); drawLabel(o, text, col);
  }
  $('glimpseT').textContent = show ? 'ghosts: +0.6 s · +1.5 s · +2.6 s' : '';
}

// ============================================================ interaction
/** line of sight: does the segment from eye to target pass through any wall/furniture box (ignoring ones the target sits in)? */
function los(x0, y0, z0, x1, y1, z1) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  for (const b of W.cols) {
    if (x1 > b[0] - 0.12 && x1 < b[3] + 0.12 && y1 > b[1] - 0.12 && y1 < b[4] + 0.12 && z1 > b[2] - 0.12 && z1 < b[5] + 0.12) continue;
    let t0 = 0, t1 = 1, ok = true;
    for (const [o, d, lo, hi] of [[x0, dx, b[0], b[3]], [y0, dy, b[1], b[4]], [z0, dz, b[2], b[5]]]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { ok = false; break; } continue; }
      let a = (lo - o) / d, c = (hi - o) / d; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) { ok = false; break; }
    }
    if (ok) return false;
  }
  return true;
}
let curInter = null;
function interact() {
  curInter = null; if (dead || mode === 'rewind' || completeT >= 0) { $('prompt').classList.add('hide'); return; }
  camera.updateMatrixWorld(); const ray = new THREE.Vector3(mouse.inside ? mouse.x * 2 - 1 : 0, mouse.inside ? 1 - mouse.y * 2 : 0, 0.5).unproject(camera).sub(camera.position).normalize();
  const ex = camera.position.x, ey = camera.position.y, ez = camera.position.z, fx = ray.x, fy = ray.y, fz = ray.z;
  let best = null, bs = 1e9;
  for (const it of W.inters) {
    const label = it.label(ctx); if (!label) continue;
    const dx = it.at.x - ex, dy = it.at.y - ey, dz = it.at.z - ez, d = Math.hypot(dx, dy, dz); if (d > it.r + 0.4) continue;
    const dot = (dx * fx + dy * fy + dz * fz) / Math.max(0.01, d); if (dot < 0.25 && d > 0.8) continue;
    if (!los(ex, ey, ez, it.at.x, it.at.y, it.at.z)) continue;
    const s = d - dot; if (s < bs) { bs = s; best = { it, label }; }
  }
  if (best) { curInter = best.it; $('prompt').classList.remove('hide'); $('promptText').textContent = best.label; } else $('prompt').classList.add('hide');
}

// ============================================================ HUD
function renderObjectives() {
  $('objList').innerHTML = W.objectives.map((o, i) => `<li id="obj${i}"><i></i><span>${o.text}${o.sub ? `<em>${o.sub}</em>` : ''}</span></li>`).join('');
}
let lastObj = '';
function hud(dt) {
  // world clock + mode
  const m = Math.floor(T / 60), s = (T % 60).toFixed(1).padStart(4, '0');
  $('tClock').textContent = `${m}:${s}`;
  const label = { rewind: '◀◀  REWIND', fast: '▶▶  FAST-FORWARD', slow: '‖▷  SLOW TIME', glimpse: '◎  FUTURE GLIMPSE', normal: '', dead: '' }[mode];
  $('tMode').textContent = label; $('tMode').className = 'm-' + mode;
  $('chargeFill').style.width = (charge * 100).toFixed(1) + '%'; $('charge').classList.toggle('low', charge < 0.2); $('charge').className = 'charge m-' + mode + (charge < 0.2 ? ' low' : '');
  $('freeRew').classList.toggle('hide', !(dead && freeRew > 0));
  const st = W.objectives.map(o => o.done(ctx) ? 1 : 0).join('');
  if (st !== lastObj) {
    const firstOpen = W.objectives.findIndex(o => !o.done(ctx));
    W.objectives.forEach((o, i) => { const el = $('obj' + i); if (!el) return; const d = !!o.done(ctx); el.classList.toggle('done', d); el.classList.toggle('gone', d && i < firstOpen - 1); el.classList.toggle('next', i === firstOpen); });
    if (lastObj && st.split('1').length > lastObj.split('1').length) A.play('ui', { ui: true, gain: 0.8 }); lastObj = st;
  }
  compass();
  // scan labels
  if (realT - scanT < 6) updateScan(); else if (scanEls.length) clearScan();
  $('fps').textContent = Q.has('fps') ? `${fps.toFixed(0)} fps` : '';
  // toasts
  const now = realT; for (const t of toastQ) if (now > t.until && !t.gone) { t.gone = true; t.el.classList.add('out'); setTimeout(() => t.el.remove(), 500); }
}
// compass: heading strip with a marker on where you need to go next
function compass() {
  const yawDeg = ((-P.yaw * 180 / Math.PI) % 360 + 360) % 360; // 0 = facing -z (north)
  const strip = $('cStrip'); const W2 = 520, pxPerDeg = W2 / 160;
  if (!strip.dataset.built) { let h = ''; for (let d = -360; d <= 720; d += 15) { const n = { 0: 'N', 90: 'E', 180: 'S', 270: 'W', 45: 'NE', 135: 'SE', 225: 'SW', 315: 'NW' }[((d % 360) + 360) % 360]; h += `<i style="left:${(d + 360) * pxPerDeg}px" class="${n ? (n.length === 1 ? 'big' : 'mid') : ''}">${n || ''}</i>`; } strip.innerHTML = h; strip.dataset.built = 1; }
  strip.style.transform = `translateX(${W2 / 2 - (yawDeg + 360) * pxPerDeg}px)`;
  const o = W.objectives.find(o => !o.done(ctx)); const tgt = o && (typeof o.to === 'function' ? o.to(ctx) : o.to);
  const mk = $('cMark');
  if (!tgt) { mk.style.display = 'none'; $('cHead').textContent = Math.round(yawDeg) + '°'; return; }
  const dx = tgt.x - P.x, dz = tgt.z - P.z, dist = Math.hypot(dx, dz);
  const bearing = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360; let rel = bearing - yawDeg; rel = ((rel + 540) % 360) - 180;
  mk.style.display = 'block'; mk.style.left = (W2 / 2 + Math.max(-66, Math.min(66, rel)) * pxPerDeg) + 'px'; mk.classList.toggle('edge', Math.abs(rel) > 66);
  mk.querySelector('span').textContent = dist < 1000 ? Math.round(dist) + ' m' : '';
  const dy = (tgt.y ?? P.y) - P.y; mk.querySelector('em').textContent = dy > 2 ? '▲' : dy < -2 ? '▼' : '';
  $('cHead').textContent = Math.round(yawDeg) + '° ' + ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(yawDeg / 45) % 8];
}
function toast(text, sec = 3.2) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = text; $('toasts').appendChild(el); toastQ.push({ el, until: realT + sec }); if (toastQ.length > 20) toastQ.splice(0, 10); }
const toasted = {}; function toastOnce(k, t) { if (toasted[k]) return; toasted[k] = 1; toast(t); }

// ---- scan: "think it through" — labels every danger nearby with what it'll do
let scanEls = [];
function doScan() {
  if (dead || state !== 'play') return; clearScan(); scanT = realT; A.play('glimpse', { ui: true, gain: 0.35, rate: 0.7 });
  const v = new THREE.Vector3();
  for (const h of W.hazards) { if (!h.info || !h.at) continue; v.copy(h.at); if (v.distanceTo(camera.position) > 45) continue; const el = document.createElement('div'); el.className = 'scan'; el.innerHTML = `<b>${h.name}</b><span>${h.info}</span>`; $('scanLayer').appendChild(el); scanEls.push({ el, h }); }
  if (!scanEls.length) toast('Nothing looks dangerous right here. Keep your eyes open anyway.');
}
function updateScan() {
  const v = new THREE.Vector3(); const age = realT - scanT;
  for (const s of scanEls) { v.copy(s.h.at).project(camera); const vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1; s.el.style.display = vis ? 'block' : 'none'; if (vis) { s.el.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; s.el.style.top = ((1 - v.y) / 2 * innerHeight) + 'px'; s.el.style.opacity = age > 5 ? 6 - age : 1; } }
}
function clearScan() { for (const s of scanEls) s.el.remove(); scanEls = []; }

// ============================================================ keys
function onKey(code) {
  A.start();
  if (state === 'play') {
    if (code === 'Escape' || code === 'KeyP') { pause(); return; }
    if (code === 'KeyE' && curInter && !dead) curInter.act(ctx);
    if (code === 'KeyV') doScan();
    if (code === 'KeyH') $('help').classList.toggle('hide');
    if (code === 'KeyM') { save.settings.music = !save.settings.music; A.setMusic(save.settings.music); toast(save.settings.music ? 'Music on' : 'Music off', 1.5); writeSave(); }
    if (code === 'Enter' && dead) toCheckpoint();
    if (code === 'Enter' && completeT >= 0 && realT - completeT > 1.2) nextLevel();
  } else if (state === 'pause') { if (code === 'Escape' || code === 'KeyP') resume(); }
  else if (state === 'title') { if (code === 'Enter' || code === 'Space') $('bPlay').click(); }
}

// ============================================================ flow
function complete() {
  completeT = realT; const t = T; A.play('win', { ui: true, gain: 0.8 });
  const id = LEVELS[level].id; const b = save.best[id] || {}; save.best[id] = { time: Math.min(b.time ?? 1e9, t), deaths: Math.min(b.deaths ?? 1e9, levelDeaths) };
  save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, level + 2)); save.run = null; writeSave();
  const last = level === LEVELS.length - 1;
  $('cTitle').textContent = last ? 'You survived the day.' : `${LEVELS[level].name} — survived`;
  $('cText').textContent = last ? 'You drive home through the rain. Tomorrow the alarm goes off again at 6:47.' : 'Somehow, you\'re still alive.';
  $('cStats').innerHTML = `<div><small>World time</small><b>${fmt(t)}</b></div><div><small>Deaths</small><b>${levelDeaths}</b></div><div><small>Rewinds</small><b>${levelRewinds}</b></div>`;
  $('cNext').textContent = last ? 'Back to title' : 'Next: ' + LEVELS[level + 1].name + ' →';
  setTimeout(() => { $('complete').classList.remove('hide'); unlock(); }, 900);
  if (last) A.playMusic('ending');
}
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
function nextLevel() { $('complete').classList.add('hide'); if (level >= LEVELS.length - 1) { toTitle(); return; } startLevel(level + 1); }
function restartLevel() { $('death').classList.add('hide'); dead = false; cp = null; deadAnim = 0; T = 0; events = []; hist = []; const s = W.spawn; Object.assign(P, { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, yaw: s.yaw, pitch: 0, crouch: 0, mantle: null }); hist.push(snap()); charge = 1; A.play('rw_start', { ui: true }); toast('Starting over.'); }
function startLevel(i, resume = null) { state = 'play'; $('title').classList.add('hide'); $('pause').classList.add('hide'); document.body.classList.remove('intitle'); loadLevel(i, { resume }); askLock(); }
function pause() { if (state !== 'play') return; state = 'pause'; keys.clear(); $('pause').classList.remove('hide'); A.setTime(1, 'slow'); A.stopAll(); renderLevelList('pLevels'); }
function resume() { state = 'play'; $('pause').classList.add('hide'); askLock(); last = performance.now(); }
function toTitle() { state = 'title'; unlock(); $('pause').classList.add('hide'); $('complete').classList.add('hide'); $('death').classList.add('hide'); document.body.classList.add('intitle'); $('title').classList.remove('hide'); loadLevel(0); introT = 0; $('introCard').classList.remove('show'); A.playMusic('title'); renderLevelList('tLevels'); refreshTitle(); }
function autosave(force) {
  if (!force && (state !== 'play' || dead || completeT >= 0 || mode === 'rewind')) return;
  save.run = { level, T, events: events.map(e => ({ ...e })), P: { x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: P.pitch }, cp }; writeSave(true);
}
function renderLevelList(id) {
  $(id).innerHTML = LEVELS.map((L, i) => { const ok = i < save.unlocked; const b = save.best[L.id]; return `<button class="lvl ${ok ? '' : 'lockedL'}" data-i="${i}" ${ok ? '' : 'disabled'}><small>${L.clock}</small><b>${i + 1}. ${L.name}</b><em>${ok ? (b ? `best ${fmt(b.time)} · ${b.deaths} deaths` : L.place) : 'locked'}</em></button>`; }).join('');
  $(id).querySelectorAll('button').forEach(b => b.onclick = () => { A.start(); A.play('ui', { ui: true }); startLevel(+b.dataset.i); });
}
function refreshTitle() { $('bPlay').textContent = save.run ? `CONTINUE — ${LEVELS[save.run.level].name}` : save.unlocked > 1 ? `PLAY — ${LEVELS[Math.min(save.level, save.unlocked - 1)].name}` : 'START THE DAY'; }

// title camera drifts slowly through the apartment
let titleA = 0;
function titleCam(dt) {
  titleA += dt * 0.05; const a = titleA;
  camera.position.set(7.5 + Math.sin(a) * 1.6, 1.55 + Math.sin(a * 1.7) * 0.08, 6.4 + Math.cos(a * 0.8) * 0.8);
  camera.rotation.set(-0.08, 0.9 + Math.sin(a * 0.6) * 0.25, 0); camera.fov = 62; camera.updateProjectionMatrix();
  watch.update(dt, 'normal', 1, 0, bobV, false);
  A.listener(camera);
}

// ============================================================ UI wiring
$('bPlay').onclick = () => { A.start(); A.play('ui', { ui: true }); if (save.run) startLevel(save.run.level, save.run); else startLevel(Math.min(save.level, save.unlocked - 1)); };
$('bNew').onclick = () => { A.start(); A.play('ui', { ui: true }); save.run = null; startLevel(0); };
$('bHow').onclick = () => { $('help').classList.remove('hide'); };
$('helpClose').onclick = () => $('help').classList.add('hide');
$('pResume').onclick = resume; $('pRestart').onclick = () => { resume(); restartLevel(); }; $('pTitle').onclick = () => { autosave(); toTitle(); };
$('cNext').onclick = nextLevel;
$('dRestart').onclick = toCheckpoint; $('pCheck').onclick = () => { resume(); toCheckpoint(); };
function wireSettings() {
  const S = save.settings;
  const sens = $('sSens'); sens.value = S.sens; sens.oninput = () => { S.sens = +sens.value; writeSave(); };
  const fov = $('sFov'); fov.value = S.fov; fov.oninput = () => { S.fov = +fov.value; writeSave(); };
  const q = $('sQual'); q.value = S.quality; q.onchange = () => { S.quality = q.value; writeSave(); if (scene) { setAO(W.env.ao); if (sun) sun.castShadow = S.quality !== 'low'; } bloom.enabled = S.quality !== 'low'; };
  const mu = $('sMusic'); mu.checked = S.music; mu.onchange = () => { S.music = mu.checked; A.setMusic(S.music); writeSave(); };
  const sf = $('sSfx'); sf.checked = S.sfx; sf.onchange = () => { S.sfx = sf.checked; A.setSfx(S.sfx); writeSave(); };
}
wireSettings();
function showHelpOnce() { if (save.seenHelp || state !== 'play') return; save.seenHelp = 1; writeSave(); $('help').classList.remove('hide'); setTimeout(() => $('help').classList.add('hide'), 12000); }
document.addEventListener('click', () => A.start(), { once: true });

// ============================================================ boot
if (Q.has('icon')) document.body.classList.add('icon');
const startAt = Q.has('level') ? +Q.get('level') : null;
if (startAt !== null) { state = 'play'; document.body.classList.remove('intitle'); $('title').classList.add('hide'); loadLevel(startAt); }
else { toTitle(); }
if (Q.has('mode')) { const fm = Q.get('mode'); keys.add({ rewind: 'KeyR', fast: 'KeyF', slow: 'KeyQ', glimpse: 'KeyG' }[fm]); }
if (Q.has('scan')) setTimeout(doScan, 300);
if (Q.has('dbg')) setInterval(() => frame(performance.now()), 33); else { const loop = (t) => { frame(t); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }

// test hooks
window.TCS = {
  get T() { return T; }, P, get dead() { return dead; }, get cause() { return deathCause; }, get mode() { return mode; }, get events() { return events; }, keys, ctx,
  /** advance the simulation by sec (in 1/30 steps) without waiting for frames */
  tick(sec, step = 1 / 30) { for (let t = 0; t < sec; t += step) { update(step); pressed.clear(); } return { T, dead, cause: deathCause, P: { x: P.x, y: P.y, z: P.z } }; },
  render() { composer.render(0.016); },
  load: i => { state = 'play'; loadLevel(i); },
  level: () => level, die, setT: t => { T = t; }, log,
  hazards: () => W.hazards.map(h => h.id),
};
window.TCS.scene = () => scene; window.TCS.W = () => W; window.TCS.groundAt = groundAt; window.TCS.A = A; window.TCS.press = c => { keys.add(c); pressed.add(c); };
