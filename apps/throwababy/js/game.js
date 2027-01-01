// Throw_A_Baby_Simulator — the game. You are Mom or Dad in a living city; your partner follows you around; the
// baby is a giggly little ragdoll that loves to fly. Throw it (hold the mouse, aim, release), lob it to your partner,
// let strangers catch it, bounce it on the trampoline, splash it in the fountain, drive around with it, dance, wave,
// sit on benches. 100 people go about their day (walk, jog, sit, talk on the phone, chat, dance to the street
// musician, do yoga, water the planters) and react to what you do; traffic drives on the grid and obeys the lights.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { buildWorld, makeSky, W, groundAt, collide, surfaceAt, solidsNear, ROADS, RW, LANE, CURB, onSidewalk, inPark, updateSignals, signalState, blockedAt, PARK, buildInterior, embedded } from './world.js';
import { labelTexture, rng } from './tex.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadPeople, Person } from './person.js';
import * as AU from './audio.js';
import { RADIO } from './music.js';
import { buildCar, makeDrivable } from './vehicles.js';

const Q = new URLSearchParams(location.search);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const rnd = (a, b) => a + (b - a) * Math.random();
const pick = a => a[(Math.random() * a.length) | 0];
const $ = id => document.getElementById(id);
const UP = V3(0, 1, 0);
const GRAV = 9.81;

// ------------------------------------------------------------------ settings
const SAVE_KEY = 'throwababy.v1';
const SET = Object.assign({ music: 0.55, sfx: 1, sens: 1, qual: 1, people: 100, time: 'run', who: 'mom', best: 0, score: 0 }, (() => { try { return Q.has('nosave') ? {} : JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); } catch { return {}; } })());
if (Q.has('gfx')) SET.qual = +Q.get('gfx');
if (Q.has('npcs')) SET.people = +Q.get('npcs');
const save = () => { if (!Q.has('nosave')) try { localStorage.setItem(SAVE_KEY, JSON.stringify(SET)); } catch { } };

// ------------------------------------------------------------------ renderer
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = !Q.has('noshadow'); renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xa0b0c0, 0.0034);   // aerial haze: distant blocks fade blue-grey
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 900);
let composer = null, aoPass = null;
let GRADE = null;
const GRADE_SHADER = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uNight: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uNight; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.14);                                  // saturation
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.42);                   // S-curve contrast
      vec3 warm = vec3(1.04, 1.0, 0.93), cool = mix(vec3(0.95, 1.0, 1.06), vec3(0.88, 0.95, 1.12), uNight);
      c *= mix(cool, warm, smoothstep(0.15, 0.7, l));              // split tone
      vec2 d = vUv - 0.5; c *= 1.0 - dot(d, d) * 0.55;             // vignette
      c += (h(vUv * 1000.0 + uTime) - 0.5) * 0.028;                // grain
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};
function setupRender() {
  const q = SET.qual, pr = Q.has('pr') ? +Q.get('pr') : Math.min(devicePixelRatio, q === 2 ? 1.5 : 1);
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false);
  const rt = new THREE.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { type: THREE.HalfFloatType, samples: Q.has('msaa') ? +Q.get('msaa') : q === 2 ? 4 : q === 1 ? 2 : 0 });
  composer?.dispose?.();
  composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  aoPass = null;
  if (q >= 2 && !Q.has('noao')) {
    aoPass = new GTAOPass(scene, camera, innerWidth, innerHeight);
    aoPass.output = GTAOPass.OUTPUT.Default; aoPass.blendIntensity = 0.85;
    aoPass.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.5, thickness: 1.5, scale: 1.0, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
    aoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 10 });
    composer.addPass(aoPass);
  }
  if (q >= 1 && !Q.has('nobloom')) composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.55, 0.88));
  composer.addPass(new OutputPass());
  // film look: gentle S-curve contrast, warm highlights / cool shadows, a touch of saturation, vignette and grain
  if (q >= 1 && !Q.has('nograde')) { GRADE = new ShaderPass(GRADE_SHADER); composer.addPass(GRADE); } else GRADE = null;
  if (W.grass) W.grass.count = q === 0 ? Math.floor(W.grass.userData.max * 0.4) : W.grass.userData.max;
  if (sky) { const s = q === 2 ? 4096 : 2048; if (sky.sun.shadow.mapSize.x !== s) { sky.sun.shadow.mapSize.set(s, s); sky.sun.shadow.map?.dispose(); sky.sun.shadow.map = null; } }
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); setupRender(); });

// ------------------------------------------------------------------ game state
const G = {
  state: 'load', t: 0, hour: Q.has('hour') ? +Q.get('hour') : 14.2, keys: {}, me: null, mate: null, baby: null, npcs: [], cars: [], parked: [],
  cam: { yaw: 0, pitch: 0.32, zoom: 1, tx: 0, ty: 1, tz: 0, d: 5, shake: 0 },
  charge: 0, charging: false, chargeKey: false, throwAnim: 0, score: SET.score || 0, best: SET.best || 0, throws: 0,
  mycar: null, frame: 0, popT: 0, help: true,
};
window.__tb = { G, W, SET, camera, scene };
let sky = null, KIT = null;

// ------------------------------------------------------------------ people
const MODELS_F = ['actress', 'doctor', 'singer'], MODELS_M = ['butler', 'coach', 'human'];
class Agent {
  constructor(person, x, z, heading = 0) {
    this.p = person; this.x = x; this.z = z; this.y = groundAt(x, z, 1, 0.5); this.vy = 0; this.heading = heading; this.ground = true;
    this.v = 0; this.stepD = 0; this.walkSpd = 1.4; this.runSpd = 5.0;
    this.holding = null; this.wave = 0; this.dance = false; this.sit = null; this.react = 0; this.say = 0; this.stuck = 0; this.knock = 0;
    person.obj.position.set(x, this.y, z);
    scene.add(person.obj);
  }
  get r() { return 0.24; }
  get step() { return 0.42; }
  chest(out = V3()) { return this.p.B.Spine2.getWorldPosition(out); }
  move(dx, dz, spd, dt, turnK = 10) {
    const want = Math.hypot(dx, dz) > 0.01 ? spd : 0;
    this.v = damp(this.v, want, want > this.v ? 5 : 9, dt);
    if (want > 0) this.heading += wrap(Math.atan2(dx, dz) - this.heading) * (1 - Math.exp(-turnK * dt));
    const ox = this.x, oz = this.z;
    const p = { x: this.x + Math.sin(this.heading) * this.v * dt, z: this.z + Math.cos(this.heading) * this.v * dt };
    if (this.sit) { this.v = 0; return 0; }
    const step = this.ground ? this.step : 0.12;
    if (this.solidCars || this.v > 0.1) pushOutOfCars(p, this);
    collide(p, this.r, this.y, step);
    if (embedded(p.x, p.z, this.y, 0.1, step)) { if (!embedded(ox, oz, this.y, 0.1, step)) { p.x = ox; p.z = oz; } else if (this.safe) { p.x = this.safe.x; p.z = this.safe.z; this.y = this.safe.y; } }
    else if (this.ground) (this.safe ||= {}, this.safe.x = p.x, this.safe.z = p.z, this.safe.y = this.y);
    const moved = Math.hypot(p.x - ox, p.z - oz);
    if (dt > 0 && want > 0) this.v = Math.min(this.v, moved / dt + 0.05);
    this.x = p.x; this.z = p.z;
    const gy = groundAt(this.x, this.z, this.y, this.step);
    if (this.ground && gy < this.y - 0.01 && gy > this.y - this.step) this.y = gy;
    if (!this.ground || gy < this.y - 0.001) {
      this.vy -= GRAV * dt; this.y += this.vy * dt;
      if (this.y <= gy) { this.y = gy; const imp = -this.vy; this.vy = 0; const was = this.ground; this.ground = true; if (!was && imp > 2) AU.play('step', { vol: 0.8, at: V3(this.x, this.y, this.z), rate: 0.8 }); }
      else this.ground = false;
    } else { this.y = gy; this.vy = 0; this.ground = true; }
    this.stepD += moved;
    const stride = this.v > 3 ? 0.9 : 0.66;
    if (this.stepD > stride && this.ground) { this.stepD = 0; if (this.audible) AU.footstep(surfaceAt(this.x, this.z), 1, V3(this.x, this.y + 0.05, this.z)); }
    return moved;
  }
  sync(dt) {
    const p = this.p;
    p.obj.position.set(this.x, this.y, this.z);
    p.heading = this.heading;
    if (this.sit) { p.sitting = 1; p.sitAnim = this.sitAnim || 'Sitting_Idle'; }
    else p.sitting = 0;
    if (this.cheer > 0) this.cheer -= dt;
    if (this.knock > 0) p.activity = this.knock > 1.4 ? 'Hit_Knockback' : null;
    else if (this.cheer > 0 && this.v < 0.3 && !this.sit) { p.activity = 'Yes'; p.activitySpeed = 1; }
    else if (this.jog && this.v > 0.6) { p.activity = 'Jog'; p.activitySpeed = this.v / Math.max(0.5, p.clipSpeed('Jog')); }
    else if (this.dance) { p.activity = 'Dance_Simple'; p.activitySpeed = 1; }
    else if (this.holding && this.v > 0.3) { p.activity = 'Walk_Carry'; p.activitySpeed = this.v / 1.3; }
    else if (this.act && this.v < 0.1) { p.activity = this.act; p.activitySpeed = this.actSpeed || 1; }
    else p.activity = null;
    p.locomote(this.v, this.v > this.walkSpd * 1.4, dt);
    p.air = this.ground ? 0 : 1;
    p.tuck = damp(p.tuck, this.ground ? 0 : 0.7, 8, dt);
    p.update(dt);
    if (this.holding && !this.dance && !(this.v > 0.3)) holdArms(this);
    if (this.wave > 0) waveArm(this, dt);
  }
  dist(o) { return Math.hypot(o.x - this.x, o.z - this.z); }
}
// cars are solid: slide around the body instead of walking through it (strangers only mind parked ones, so crowds don't jam at lights)
function pushOutOfCars(p, a) {
  if (p.x > 300 || a.y > 2) return;
  for (const c of G.cars) {
    if (c === G.mycar || (a.npc && c.traffic)) continue;
    const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz > 12) continue;
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading), al = dx * fx + dz * fz, la = dx * fz - dz * fx, hl = c.L / 2 + 0.2, hw = c.Wd / 2 + 0.2;
    if (Math.abs(al) >= hl || Math.abs(la) >= hw) continue;
    if (hl - Math.abs(al) < hw - Math.abs(la)) { const k = (hl - Math.abs(al)) * (Math.sign(al) || 1); p.x += fx * k; p.z += fz * k; }
    else { const k = (hw - Math.abs(la)) * (Math.sign(la) || 1); p.x += fz * k; p.z -= fx * k; }
  }
}
// put someone somewhere, but never inside a wall, a car or a table: tries the spot, then a widening ring around it
function placeSafe(a, x, z, y = 0.15) {
  const ok = p => { const c = { ...p }; pushOutOfCars(c, { y, npc: false }); collide(c, 0.26, y, 0.42); return !embedded(c.x, c.z, y, 0.15) && Math.hypot(c.x - p.x, c.z - p.z) < 0.9 ? c : null; };
  let q = ok({ x, z });
  for (let r = 0.6; !q && r < 6; r += 0.6) for (let k = 0; k < 12 && !q; k++) q = ok({ x: x + Math.cos(k * 0.524) * r, z: z + Math.sin(k * 0.524) * r });
  a.x = q ? q.x : x; a.z = q ? q.z : z; a.y = groundAt(a.x, a.z, y + 0.3, 0.5); a.vy = 0; a.ground = true; a.v = 0;
}
const TMPV = { a: V3(), b: V3(), c: V3(), d: V3(), e: V3() };
function sideVecs(h) { return { f: TMPV.a.set(Math.sin(h), 0, Math.cos(h)), l: TMPV.b.set(Math.cos(h), 0, -Math.sin(h)) }; }
// cradling arms when standing still with the baby
function holdArms(a) {
  const p = a.p, B = p.B, { f, l } = sideVecs(a.heading);
  p.aim(B.LeftArm, B.LeftForeArm, TMPV.c.copy(f).multiplyScalar(0.25).addScaledVector(UP, -0.95).addScaledVector(l, 0.18), 1);
  p.aim(B.LeftForeArm, B.LeftHand, TMPV.c.copy(f).multiplyScalar(0.85).addScaledVector(l, -0.2).addScaledVector(UP, 0.12), 1);
  p.aim(B.RightArm, B.RightForeArm, TMPV.c.copy(f).multiplyScalar(0.55).addScaledVector(UP, -0.6).addScaledVector(l, 0.25), 1);
  p.aim(B.RightForeArm, B.RightHand, TMPV.c.copy(f).multiplyScalar(0.35).addScaledVector(l, 0.9).addScaledVector(UP, 0.35), 1);
}
function waveArm(a, dt) {
  a.wave -= dt;
  const p = a.p, B = p.B, { f, l } = sideVecs(a.heading), w = Math.sin(G.t * 14) * 0.35;
  p.aim(B.RightArm, B.RightForeArm, TMPV.c.copy(UP).multiplyScalar(0.8).addScaledVector(l, -0.55).addScaledVector(f, 0.15), Math.min(1, a.wave * 3));
  p.aim(B.RightForeArm, B.RightHand, TMPV.c.copy(UP).addScaledVector(l, w).addScaledVector(f, 0.1), Math.min(1, a.wave * 3));
}
// throwing arm: wind-up behind the shoulder, then a fast swing forward
function throwArm(a, k, swing) {
  const p = a.p, B = p.B, { f, l } = sideVecs(a.heading);
  const back = TMPV.c.copy(UP).multiplyScalar(0.55).addScaledVector(f, -0.55).addScaledVector(l, -0.35);
  const fwd = TMPV.d.copy(f).multiplyScalar(0.9).addScaledVector(UP, 0.35).addScaledVector(l, -0.1);
  const dir = TMPV.e.copy(back).lerp(fwd, swing).normalize();
  p.aim(B.RightArm, B.RightForeArm, dir, k);
  p.aim(B.RightForeArm, B.RightHand, dir.addScaledVector(UP, 0.3 * (1 - swing)), k);
  p.aim(B.LeftArm, B.LeftForeArm, TMPV.c.copy(f).addScaledVector(l, 0.4).addScaledVector(UP, 0.1), k * 0.7);
  p.turn(B.Spine1, UP, (swing - 0.5) * -0.5 * k);
}

// ------------------------------------------------------------------ the baby
const BABY_R = 0.2;
class Baby {
  constructor(kit) {
    this.p = new Person(kit, 'coach', { age: 0.75, girl: false, seed: 0.42 });
    this.wrap = new THREE.Group(); this.wrap.add(this.p.obj); scene.add(this.wrap);
    this.pos = V3(); this.vel = V3(); this.spin = V3(); this.q = new THREE.Quaternion();
    this.state = 'held'; this.holder = null; this.mood = 80; this.cry = 0; this.giggle = 0; this.air = 0; this.lieT = 0; this.crawlH = 0; this.crawlT = 0; this.groundT = 0;
    this.launch = V3(); this.thrower = null; this.combo = []; this.bounces = 0; this.trail = [];
    this.p.face.smile = 0.6;
  }
  get x() { return this.pos.x; } get z() { return this.pos.z; }
  setHolder(a) {
    if (this.holder && this.holder !== a) this.holder.holding = null;
    this.wrap.scale.set(1, 1, 1); this.boing = 0;
    this.holder = a; a.holding = this; this.state = 'held'; this.p.held = true; this.p.lying = 0; this.vel.set(0, 0, 0); this.q.identity();
  }
  drop() { if (this.holder) this.holder.holding = null; this.holder = null; }
}

// ------------------------------------------------------------------ loading
const setLoad = (k, msg) => { $('lfill').style.width = (k * 100).toFixed(0) + '%'; if (msg) $('lmsg').textContent = msg; };
const tick = () => new Promise(r => setTimeout(r, 0));
async function boot() {
  try {
    setLoad(0.03, 'Building the city…'); await tick();
    buildWorld(scene);
    sky = makeSky(scene, renderer, SET.qual === 2 ? 4096 : 2048);
    setupRender();
    setLoad(0.15, 'Waking up the people…'); await tick();
    KIT = await loadPeople(k => setLoad(0.15 + k * 0.5), ['actress', 'butler', 'coach', 'doctor', 'singer', 'human']);
    setLoad(0.66, 'Parking the cars…'); await tick();
    makeCars();
    makeLampPool();
    setLoad(0.75, 'Filling the streets…'); await tick();
    G.baby = new Baby(KIT); G.baby.wrap.visible = false;
    await makeNPCs(SET.people, k => setLoad(0.75 + k * 0.24));
    setLoad(1, 'Ready');
    sky.setTime(G.hour, V3());
    // warm up shaders
    camera.position.set(30, 20, 30); camera.lookAt(0, 0, 0);
    try { renderer.compile(scene, camera); } catch { }
    $('loading').classList.add('hide');
    G.state = 'title';
    showTitle();
    if (Q.has('auto')) start(Q.get('as') || SET.who);
    if (Q.has('enter')) setTimeout(() => { const d = W.doors.find(d => d.name === Q.get('enter')); if (d) enterInterior(d); else console.log('no door', Q.get('enter'), W.doors.map(d => d.name).join()); }, 1500);
    if (Q.has('splat')) setTimeout(() => { const B = G.baby; B.drop(); B.thrower = G.me; B.launch.copy(B.pos); B.pos.set(G.me.x + 2, CURB, G.me.z - 2); splat(B, 14); }, 1500);
  } catch (e) {
    console.error(e);
    $('lmsg').textContent = 'Could not load: ' + (e.message || e);
  }
}

// ------------------------------------------------------------------ NPCs: 100 people living their lives
const ROUTE_E = 27.6;   // walking line on a block's sidewalk (between the shops and the trees)
function blockCorner(bx, bz, cx, cz) { return [bx + cx * ROUTE_E, bz + cz * ROUTE_E]; }
const BLOCKS = [-74, 0, 74];
function randomSidewalkPoint() {
  const bx = pick(BLOCKS), bz = pick(BLOCKS);
  const side = (Math.random() * 4) | 0, t = rnd(-ROUTE_E, ROUTE_E);
  return side === 0 ? [bx + ROUTE_E, bz + t, bx, bz] : side === 1 ? [bx - ROUTE_E, bz + t, bx, bz] : side === 2 ? [bx + t, bz + ROUTE_E, bx, bz] : [bx + t, bz - ROUTE_E, bx, bz];
}
const ROLES = [['walker', 50], ['jogger', 10], ['bench', 10], ['phone', 8], ['chat', 8], ['dancer', 6], ['musician', 1], ['yoga', 4], ['water', 3]];
async function makeNPCs(n, prog) {
  const roles = [];
  for (const [r, c] of ROLES) for (let i = 0; i < c; i++) roles.push(r);
  roles.length = Math.min(roles.length, 100);
  // keep the mix when fewer people are wanted
  const take = []; const step = roles.length / n; for (let i = 0; i < n; i++) take.push(roles[Math.floor(i * step)]);
  if (n >= 25 && !take.includes('musician')) take[take.length - 1] = 'musician';
  let benches = W.benches.filter(b => !b.roof).sort(() => Math.random() - 0.5);
  let chatSpot = null;
  for (let i = 0; i < take.length; i++) {
    const role = take[i];
    const girl = Math.random() < 0.5;
    const kid = role === 'walker' && Math.random() < 0.12;
    const age = kid ? rnd(8, 14) : role === 'jogger' || role === 'dancer' ? rnd(18, 38) : role === 'bench' ? rnd(25, 82) : rnd(18, 70);
    const model = pick(girl ? MODELS_F : MODELS_M);
    const p = new Person(KIT, model, { age, girl, seed: Math.random() });
    let x, z, h = Math.random() * 6.28;
    const a = { role };
    if (role === 'walker') { const [px, pz, bx, bz] = randomSidewalkPoint(); x = px; z = pz; a.block = [bx, bz]; }
    else if (role === 'jogger') { const ang = Math.random() * 6.28; x = Math.cos(ang) * 8.75; z = Math.sin(ang) * 8.75; a.ang = ang; a.dirA = Math.random() < 0.5 ? 1 : -1; if (i % 3 === 0) { a.outer = true; const [px, pz] = blockCorner(0, 0, 1, 1); x = px; z = pz; a.block = [0, 0]; } }
    else if (role === 'bench') { const b = benches.pop(); if (b) { b.used = a; a.bench = b; x = b.x; z = b.z; h = b.ry; } else { const [px, pz, bx, bz] = randomSidewalkPoint(); x = px; z = pz; a.role = 'walker'; a.block = [bx, bz]; } }
    else if (role === 'phone') { const [px, pz] = randomSidewalkPoint(); x = px; z = pz; }
    else if (role === 'chat') { if (!chatSpot || chatSpot.n >= 2) { const [px, pz] = randomSidewalkPoint(); chatSpot = { x: px, z: pz, n: 0, a: Math.random() * 6.28 }; } const s = chatSpot; const off = s.n++ ? 0.55 : -0.55; x = s.x + Math.sin(s.a) * off; z = s.z + Math.cos(s.a) * off; h = s.a + (off > 0 ? Math.PI : 0); }
    else if (role === 'dancer') { const S = W.spots.find(s => s.kind === 'music'); const ang = Math.random() * 6.28, rr = rnd(1.5, 3.5); x = S.x + Math.cos(ang) * rr; z = S.z + Math.sin(ang) * rr; h = Math.atan2(S.x - x, S.z - z); }
    else if (role === 'musician') { const S = W.spots.find(s => s.kind === 'music'); x = S.x; z = S.z - 0.3; h = Math.PI; }
    else if (role === 'yoga') { const S = W.spots.find(s => s.kind === 'yoga'); x = S.x + rnd(-3, 3); z = S.z + rnd(-2, 2); h = 0.3; }
    else { const pls = W.solids.filter(s => s.kind === 'planter'); const q = pls.length ? pick(pls) : null; if (q) { x = (q.x0 + q.x1) / 2 + 1.7; z = (q.z0 + q.z1) / 2; h = -Math.PI / 2; } else { const [px, pz] = randomSidewalkPoint(); x = px; z = pz; a.role = 'phone'; } }
    const ag = new Agent(p, x, z, h);
    Object.assign(ag, a);
    ag.npc = true; ag.walkSpd = kid ? 1.25 : rnd(1.15, 1.55); ag.runSpd = 4.6;
    ag.voiceF = girl; ag.catcher = Math.random() < 0.35 && !kid && age < 60; ag.lod = 0; ag.acc = 0;
    if (role === 'phone') ag.act = 'Idle_TalkingPhone';
    if (role === 'chat') { ag.act = 'Idle_Talking'; ag.actSpeed = rnd(0.85, 1.1); }
    if (role === 'dancer') { ag.dance = true; }
    if (role === 'musician') { ag.act = 'Idle_A'; ag.musician = true; }
    if (role === 'yoga') { ag.act = pick(['Idle_ShakeOff', 'Crouch_Idle', 'Idle_FoldArms']); }
    if (a.role === 'water') ag.act = 'Farm_Watering'; else if (role === 'water') ag.act = 'Idle_TalkingPhone';
    if (role === 'jogger') ag.jog = true;
    if (role === 'bench' && ag.bench) { ag.sit = ag.bench; ag.sitAnim = Math.random() < 0.4 ? 'Sitting_Talking' : 'Sitting_Idle'; ag.y = ag.bench.y - 0.45 + CURB * 0; }
    ag.home = { x, z, h };
    ag.wait = rnd(0, 3);
    G.npcs.push(ag);
    if (i % 4 === 3) { prog(i / take.length); await tick(); }
  }
}
function npcBrain(a, dt) {
  // reactions take over from the routine for a moment
  if (a.knock > 0) { a.knock -= dt; a.move(0, 0, 0, dt); if (a.knock <= 0) { a.flee = 2.5; } return; }
  if (a.flee > 0) { a.flee -= dt; const away = Math.atan2(a.x - G.me.x, a.z - G.me.z); a.move(Math.sin(away), Math.cos(away), a.runSpd, dt); return; }
  if (a.dodge > 0) { a.dodge -= dt; a.move(a.dodgeX, a.dodgeZ, 5.5, dt, 18); return; }
  if (a.task) { npcTask(a, dt); return; }
  if (a.react > 0) {
    a.react -= dt;
    const tgt = G.baby.state === 'air' ? G.baby.pos : G.me;
    const want = Math.atan2(tgt.x - a.x, tgt.z - a.z);
    if (!a.sit) { a.heading += wrap(want - a.heading) * (1 - Math.exp(-4 * dt)); a.move(0, 0, 0, dt); }
    a.p.lookYaw = a.sit ? clamp(wrap(want - a.heading), -1.2, 1.2) : 0;
    return;
  }
  // people notice you: a glance when you pass close, a longer look if the baby is crying
  { const d = G.inside || !G.me ? 99 : Math.hypot(G.me.x - a.x, G.me.z - a.z); let look = 0;
    if (d < 5.5 && !a.dance) { look = clamp(wrap(Math.atan2(G.me.x - a.x, G.me.z - a.z) - a.heading), -1.1, 1.1); if (Math.abs(look) > 1.05 && !(G.baby.cry > 0)) look = 0; }
    a.p.lookYaw = damp(a.p.lookYaw, look, 3, dt); }
  // little human things: switch pose, check the phone, sip a coffee, shake out, nod
  if (a.pause > 0) { a.pause -= dt; a.move(0, 0, 0, dt); if (a.pause <= 0) a.act = a.baseAct || null; return; }
  a.fidget = (a.fidget ?? rnd(4, 14)) - dt;
  if (a.fidget < 0) {
    a.fidget = rnd(7, 18);
    if (a.role === 'walker' && Math.random() < 0.18 && !a.crossing) { a.baseAct = null; a.act = pick(['Idle_TalkingPhone', 'Idle_A', 'Consume', 'Idle_FoldArms']); a.pause = rnd(2.5, 5); }
    else if (a.role === 'phone') a.act = pick(['Idle_TalkingPhone', 'Idle_TalkingPhone', 'Idle_A', 'Consume']);
    else if (a.role === 'chat') { a.act = pick(['Idle_Talking', 'Idle_Talking', 'Idle_FoldArms', 'Yes', 'Idle_A']); }
    else if (a.role === 'bench' && a.sit) a.sitAnim = pick(['Sitting_Idle', 'Sitting_Talking', 'Sitting_Idle']);
  }
  switch (a.role) {
    case 'walker': {
      if (!a.goal) {
        // walk to the next corner of the block; at a corner sometimes cross to the next block
        const [bx, bz] = a.block;
        const cx = Math.sign(a.x - bx) || 1, cz = Math.sign(a.z - bz) || 1;
        const onX = Math.abs(Math.abs(a.x - bx) - ROUTE_E) < 1, onZ = Math.abs(Math.abs(a.z - bz) - ROUTE_E) < 1;
        if (onX && onZ && Math.random() < 0.3) {
          // cross a street
          const dirs = []; const i = BLOCKS.indexOf(bx), j = BLOCKS.indexOf(bz);
          if (BLOCKS[i + cx] !== undefined) dirs.push(['x', BLOCKS[i + cx], bz]);
          if (BLOCKS[j + cz] !== undefined) dirs.push(['z', bx, BLOCKS[j + cz]]);
          if (dirs.length) { const d = pick(dirs); a.block = [d[1], d[2]]; a.goal = d[0] === 'x' ? [d[1] - cx * ROUTE_E, a.z] : [a.x, d[2] - cz * ROUTE_E]; a.crossing = d[0]; break; }
        }
        // next corner, going round clockwise or counter
        a.dirR = a.dirR || (Math.random() < 0.5 ? 1 : -1);
        if (onX && onZ) { if (Math.random() < 0.5) a.goal = [bx + cx * ROUTE_E, bz - cz * ROUTE_E]; else a.goal = [bx - cx * ROUTE_E, bz + cz * ROUTE_E]; }
        else if (onX) a.goal = [bx + cx * ROUTE_E, bz + (Math.random() < 0.5 ? 1 : -1) * ROUTE_E];
        else a.goal = [bx + (Math.random() < 0.5 ? 1 : -1) * ROUTE_E, bz + cz * ROUTE_E];
      }
      if (a.crossing && !a.crossOK) {
        // wait at the kerb for the walk signal (cars on the crossed road have red)
        const S = nearestSignal(a.x, a.z);
        const st = signalState(S, G.t);
        const roadAxis = a.crossing === 'x' ? 'z' : 'x';   // crossing along x means crossing a north-south road
        if (st[roadAxis] !== 'r') { a.move(0, 0, 0, dt); return; }
        a.crossOK = true;
      }
      const dx = a.goal[0] - a.x, dz = a.goal[1] - a.z, d = Math.hypot(dx, dz);
      if (d < 0.6) { a.goal = null; a.crossing = null; a.crossOK = false; return; }
      const moved = a.move(dx / d, dz / d, a.crossing ? a.walkSpd * 1.3 : a.walkSpd, dt);
      if (moved < a.walkSpd * dt * 0.2) { a.stuck += dt; if (a.stuck > 2) { a.goal = null; a.stuck = 0; a.ghost = G.t + 2.5; const q = { x: a.x + rnd(-0.3, 0.3), z: a.z + rnd(-0.3, 0.3) }; collide(q, a.r, a.y, a.step); a.x = q.x; a.z = q.z; } } else a.stuck = 0;
      return;
    }
    case 'jogger': {
      if (a.outer) {   // laps round the park's outer sidewalk
        const CN = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
        if (a.ci == null) a.ci = 0;
        const g = CN[a.ci]; a.goal = [g[0] * ROUTE_E, g[1] * ROUTE_E];
        const dx = a.goal[0] - a.x, dz = a.goal[1] - a.z, d = Math.hypot(dx, dz);
        if (d < 0.8) { a.ci = (a.ci + (a.dirA > 0 ? 1 : 3)) % 4; return; }
        a.move(dx / d, dz / d, 3.2, dt); return;
      }
      a.ang += a.dirA * dt * 3.0 / 8.75;
      const tx = Math.cos(a.ang) * 8.75, tz = Math.sin(a.ang) * 8.75, dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
      a.move(dx / (d || 1), dz / (d || 1), d > 0.3 ? 3.2 : 3.0, dt); return;
    }
    default: {
      // stay put doing the activity; drift back home if pushed away
      const dx = a.home.x - a.x, dz = a.home.z - a.z, d = Math.hypot(dx, dz);
      if (d > 0.5 && !a.sit) { a.move(dx / d, dz / d, a.walkSpd, dt); return; }
      a.move(0, 0, 0, dt);
      a.heading += wrap(a.home.h - a.heading) * (1 - Math.exp(-2 * dt));
    }
  }
}
function nearestSignal(x, z) { let b = null, bd = 1e9; for (const S of W.signals) { const d = Math.hypot(S.x - x, S.z - z); if (d < bd) { bd = d; b = S; } } return b; }
// a stranger who caught the baby brings it back
function npcTask(a, dt) {
  const T = a.task;
  if (T.kind === 'catch') { runCatch(a, T, dt); return; }
  if (T.kind === 'return') {
    const tgt = G.mycar ? G.mycar : G.me;
    const dx = tgt.x - a.x, dz = tgt.z - a.z, d = Math.hypot(dx, dz);
    if (d < 1.5 && !G.mycar && !G.me.holding) { G.baby.setHolder(G.me); toast(`"Is this yours?" — a stranger hands the baby back`); voice(a, 'hello'); a.task = null; a.react = 1.5; return; }
    if (d > 50 || T.t > 25) { a.task = null; G.baby.setHolder(G.mate); mateTeleportNear(); toast('Your partner got the baby back'); return; }
    T.t += dt;
    a.move(dx / d, dz / d, d > 4 ? a.walkSpd * 1.6 : a.walkSpd, dt);
    return;
  }
  a.task = null;
}

// ------------------------------------------------------------------ cars
const PAINTS = ['#6b7a86', '#7a1e1a', '#d8d6d0', '#1e2a3a', '#2e3a2a', '#8a8070', '#3a3a3c', '#b8b2a4', '#1a1a1c', '#5a6a7a', '#c8a020', '#2050a0', '#f2f2f2', '#a02a5a'];
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function carMesh(i) {
  const types = ['sedan', 'suv', 'sedan', 'pickup', 'sedan', 'van', 'suv'];
  const type = types[i % types.length];
  const paint = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(PAINTS[i % PAINTS.length]), metalness: 0.35, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05 });
  const g = buildCar(type, paint, { noSearch: true });
  const meshes = []; g.traverse(o => { if (o.isMesh) { meshes.push(o); o.geometry.computeBoundingSphere(); } });
  const big = meshes.slice().sort((a, b) => b.geometry.boundingSphere.radius - a.geometry.boundingSphere.radius).slice(0, 4);
  for (const m of meshes) m.castShadow = big.includes(m);
  scene.add(g);
  return { g, type, meshes, big, L: g.userData.L || 4.6, Wd: g.userData.W || 1.85, H: g.userData.H || 1.5 };
}
function makeCars() {
  const nTraffic = SET.qual === 0 ? 12 : 18;
  for (let i = 0; i < nTraffic; i++) {
    const c = carMesh(i);
    Object.assign(c, { traffic: true, v: 0, vmax: rnd(10, 13), heading: 0, x: 0, z: 0, pts: [], id: 'car' + i, honk: 0 });
    spawnTraffic(c, true);
    G.cars.push(c);
  }
  const spots = W.parked.slice().sort(() => Math.random() - 0.5).slice(0, SET.qual === 0 ? 12 : 16);
  spots.forEach((s, i) => {
    const c = carMesh(i + 7);
    Object.assign(c, { traffic: false, v: 0, heading: s.ry, x: s.x, z: s.z, id: 'park' + i });
    c.g.position.set(s.x, 0, s.z); c.g.rotation.y = s.ry;
    G.cars.push(c);
  });
}
const nodeXZ = (i, j) => [ROADS[i], ROADS[j]];
const right = d => [-d[1], d[0]];   // right-hand side of a direction (x,z)
function spawnTraffic(c, first) {
  // a random road segment between two intersections, driving on the right
  for (let tries = 0; tries < 30; tries++) {
    const i = (Math.random() * 4) | 0, j = (Math.random() * 4) | 0, d = pick(DIRS);
    const ni = i + d[0], nj = j + d[1];
    if (ni < 0 || ni > 3 || nj < 0 || nj > 3) continue;
    const [ax, az] = nodeXZ(i, j), [bx, bz] = nodeXZ(ni, nj), r = right(d);
    const t = first ? rnd(0.2, 0.8) : 0.15;
    const x = ax + (bx - ax) * t + r[0] * LANE, z = az + (bz - az) * t + r[1] * LANE;
    if (G.cars.some(o => o !== c && Math.hypot(o.x - x, o.z - z) < 12)) continue;
    if (Math.hypot(x - (G.me?.x ?? 999), z - (G.me?.z ?? 999)) < 25 && !first) continue;
    Object.assign(c, { x, z, heading: Math.atan2(d[0], d[1]), dir: d, to: [ni, nj], v: first ? c.vmax * 0.7 : 0 });
    c.pts = [[bx - d[0] * 12 + r[0] * LANE, bz - d[1] * 12 + r[1] * LANE, 'stop']];
    return;
  }
}
function planTurn(c) {
  // at the intersection c.to: pick a way out and lay a curve through it
  const [i, j] = c.to, d = c.dir;
  const opts = DIRS.filter(n => !(n[0] === -d[0] && n[1] === -d[1]) && i + n[0] >= 0 && i + n[0] <= 3 && j + n[1] >= 0 && j + n[1] <= 3);
  const straight = opts.find(n => n[0] === d[0] && n[1] === d[1]);
  const n = straight && Math.random() < 0.55 ? straight : pick(opts);
  const [nx, nz] = nodeXZ(i, j), r0 = right(d), r1 = right(n);
  const p0 = [nx - d[0] * 9 + r0[0] * LANE, nz - d[1] * 9 + r0[1] * LANE];
  const p2 = [nx + n[0] * 9 + r1[0] * LANE, nz + n[1] * 9 + r1[1] * LANE];
  const turn = !(n[0] === d[0] && n[1] === d[1]);
  const ctrl = turn ? [nx + r0[0] * LANE + r1[0] * LANE, nz + r0[1] * LANE + r1[1] * LANE] : [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2];
  const pts = [];
  for (let k = 1; k <= 5; k++) { const t = k / 5, u = 1 - t; pts.push([u * u * p0[0] + 2 * u * t * ctrl[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * ctrl[1] + t * t * p2[1], turn ? 'turn' : 'go']); }
  const ti = i + n[0], tj = j + n[1], [bx, bz] = nodeXZ(ti, tj);
  pts.push([bx - n[0] * 12 + r1[0] * LANE, bz - n[1] * 12 + r1[1] * LANE, 'stop']);
  c.pts = pts; c.dir = n; c.to = [ti, tj];
}
function carObstacleAhead(c, fx, fz) {
  let near = 99;
  const check = (x, z, lat, ahead) => {
    const dx = x - c.x, dz = z - c.z, a = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx);
    if (a > 0 && a < ahead && l < lat) near = Math.min(near, a);
  };
  for (const o of G.cars) if (o !== c) {
    const dot = Math.sin(o.heading) * fx + Math.cos(o.heading) * fz;
    if (dot > 0.2 || o === G.mycar || Math.hypot(o.x - c.x, o.z - c.z) < 7) check(o.x, o.z, 2.0, 12);
  }
  const ppl = [G.me, G.mate];
  for (const a of ppl) if (a && !G.mycar) check(a.x, a.z, 1.8, 14);
  if (G.baby.state !== 'held') check(G.baby.x, G.baby.z, 2.2, 18);
  for (const a of G.npcs) if (a.crossing || a.dodge > 0 || a.knock > 0 || a.flee > 0 || a.task) { if (Math.abs(a.x - c.x) < 18 && Math.abs(a.z - c.z) < 18) check(a.x, a.z, 1.8, 12); }
  return near;
}
function updateTraffic(c, dt) {
  if (!c.pts.length) planTurn(c);
  const [tx, tz, kind] = c.pts[0];
  const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz);
  let vt = kind === 'turn' ? 5.5 : c.vmax;
  if (kind === 'stop') {
    const S = W.signals.find(S => S.x === ROADS[c.to[0]] && S.z === ROADS[c.to[1]]);
    const axis = c.dir[0] ? 'x' : 'z';
    const st = S ? signalState(S, G.t)[axis] : 'g';
    const go = st === 'g' || (st === 'y' && d < 6);
    if (!go) vt = Math.min(vt, Math.max(0, (d - 0.5) * 0.9));
    if (d < 0.9 && go) { c.pts.shift(); if (!c.pts.length) planTurn(c); }
    else if (d < 25) vt = Math.min(vt, 6 + d * 0.4);
    c.redWait = !go;
  } else if (d < 1.6) c.pts.shift();
  const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
  // two cars politely waiting for each other forever: one of them goes
  if (c.v < 0.3 && !c.redWait) { c.waitT = (c.waitT || 0) + dt; if (c.waitT > 4) { c.ghost = 2.5; c.waitT = 0; } } else c.waitT = 0;
  if (c.ghost > 0) c.ghost -= dt;
  const ob = c.ghost > 0 ? 99 : carObstacleAhead(c, fx, fz);
  if (ob < 99) { vt = Math.min(vt, Math.max(0, (ob - 5.5) * 1.2)); if (ob < 12 && G.t - c.honk > 4 && G.me && (Math.hypot(G.me.x - c.x, G.me.z - c.z) < 16 || G.baby.state !== 'held')) { c.honk = G.t; if (c.audible) AU.horn(V3(c.x, 1, c.z), 0.35); } }
  c.v = damp(c.v, vt, vt < c.v ? 3.5 : 1.2, dt);
  const want = Math.atan2(dx, dz);
  const maxYaw = Math.max(0.3, c.v / 3.5);
  c.heading += clamp(wrap(want - c.heading), -maxYaw * dt, maxYaw * dt);
  c.x += Math.sin(c.heading) * c.v * dt; c.z += Math.cos(c.heading) * c.v * dt;
  c.g.position.set(c.x, 0, c.z); c.g.rotation.y = c.heading;
}

// ------------------------------------------------------------------ the player's car
const CAR = { v: 0, steer: 0, crashT: 0 };
function enterCar(c) {
  if (c.traffic && c.v > 2.5) { toast('Wait for it to stop!'); return; }
  const live = makeDrivable(c.g, c.type);
  c.live = live; c.traffic = false; c.mine = true;
  G.mycar = c; CAR.v = c.v || 0; CAR.steer = 0;
  AU.play('doorOpen', { vol: 0.8, at: V3(c.x, 1, c.z) }); setTimeout(() => AU.play('doorClose', { vol: 0.9, at: V3(c.x, 1, c.z) }), 600);
  G.me.p.obj.visible = false;
  const babyNear = G.baby.holder === G.me || (G.baby.holder === G.mate && G.mate.dist(G.me) < 14);
  if (babyNear || G.mate.dist(G.me) < 14) { G.mate.inCar = true; G.mate.p.obj.visible = false; G.mate.task = null; }
  if (G.baby.holder === G.me || (G.baby.holder === G.mate && G.mate.inCar)) { G.baby.inCar = true; G.baby.wrap.visible = false; }
  else toast('You left the baby behind!! (your partner is NOT impressed)');
  $('keys').classList.add('hide'); $('drivekeys').classList.remove('hide');
  RADIO.setLevel(SET.music); showRadio();
}
function exitCar() {
  const c = G.mycar; if (!c) return;
  if (Math.abs(CAR.v) > 3) { toast('Slow down first!'); return; }
  const l = [Math.cos(c.heading), -Math.sin(c.heading)];
  const place = (a, side) => {
    const p = { x: c.x + l[0] * side * (c.Wd / 2 + 0.6), z: c.z + l[1] * side * (c.Wd / 2 + 0.6) };
    placeSafe(a, p.x, p.z); a.heading = c.heading; a.p.obj.visible = true; a.v = 0;
  };
  place(G.me, 1);
  if (G.mate.inCar) { place(G.mate, -1); G.mate.inCar = false; }
  if (G.baby.inCar) { G.baby.inCar = false; G.baby.wrap.visible = true; }
  CAR.v = 0; c.v = 0;
  AU.engine('mycar', V3(c.x, 1, c.z), 0, false);
  AU.play('doorOpen', { vol: 0.8, at: V3(c.x, 1, c.z) });
  G.mycar = null;
  $('keys').classList.toggle('hide', !G.help); $('drivekeys').classList.add('hide');
  RADIO.setLevel(SET.music * 0.45);
}
function driveCar(dt) {
  const c = G.mycar, k = G.keys;
  const gas = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
  const steerIn = (k.KeyA || k.ArrowLeft ? 1 : 0) - (k.KeyD || k.ArrowRight ? 1 : 0);
  const boost = k.ShiftLeft || k.ShiftRight, hand = k.Space;
  const vmax = boost ? 34 : 24;
  if (gas > 0) CAR.v += (CAR.v < 0 ? 14 : (boost ? 10 : 7) * (1 - CAR.v / vmax)) * dt;
  else if (gas < 0) CAR.v -= (CAR.v > 0 ? 16 : 5) * dt;
  else CAR.v = damp(CAR.v, 0, 0.6, dt);
  if (hand) CAR.v = damp(CAR.v, 0, 2.5, dt);
  CAR.v = clamp(CAR.v, -8, vmax);
  const maxSteer = 0.6 / (1 + Math.abs(CAR.v) * 0.06);
  CAR.steer = damp(CAR.steer, steerIn * maxSteer, 6, dt);
  // the baby is sacred: the car brakes by itself for a baby (or a person) right in front
  const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
  const ahead = (x, z, lat) => { const dx = x - c.x, dz = z - c.z, a = (dx * fx + dz * fz) * Math.sign(CAR.v || 1), l = Math.abs(dx * fz - dz * fx); return a > 0 && l < lat ? a : 99; };
  if (G.baby.state !== 'held' && !G.baby.inCar) {
    const a = ahead(G.baby.x, G.baby.z, 1.6);
    if (a < c.L / 2 + 2 + Math.abs(CAR.v) * 0.25) { if (Math.abs(CAR.v) > 3) { toast('WHOA — baby on the road! Emergency brake!'); AU.play('honk', { vol: 0.7 }); } CAR.v = damp(CAR.v, 0, 12, dt); }
  }
  c.heading += CAR.v * Math.tan(CAR.steer) / 2.8 * dt * (hand ? 1.5 : 1);
  const nx = c.x + Math.sin(c.heading) * CAR.v * dt, nz = c.z + Math.cos(c.heading) * CAR.v * dt;
  // collisions: three circles along the body against buildings, poles, trees...
  let hit = false;
  const rr = c.Wd / 2;
  let px = nx, pz = nz;
  for (const off of [-c.L * 0.32, 0, c.L * 0.32]) {
    const p = { x: px + Math.sin(c.heading) * off, z: pz + Math.cos(c.heading) * off }, ox = p.x, oz = p.z;
    for (const s of solidsNear(p.x, p.z, rr + 1)) {
      if (!s.on || s.top < 0.6 || s.kind === 'sidewalk' || s.y0 > 1.2) continue;
      const cx = clamp(p.x, s.x0, s.x1), cz = clamp(p.z, s.z0, s.z1), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) { hit = true; if (d2 > 1e-6) { const d = Math.sqrt(d2), k2 = (rr - d) / d; p.x += dx * k2; p.z += dz * k2; } }
    }
    px += p.x - ox; pz += p.z - oz;
  }
  // other cars
  for (const o of G.cars) if (o !== c) {
    const dx = px - o.x, dz = pz - o.z, d = Math.hypot(dx, dz), min = (c.L + o.L) * 0.32;
    if (d < min && d > 0.01) { hit = true; px += dx / d * (min - d); pz += dz / d * (min - d); if (o.traffic) { o.v = 0; o.honk = G.t; if (Math.abs(CAR.v) > 4) setTimeout(() => AU.horn(V3(o.x, 1, o.z), 0.9), 300); } }
  }
  if (hit) {
    if (Math.abs(CAR.v) > 4 && G.t - CAR.crashT > 0.5) { CAR.crashT = G.t; AU.play('metal', { vol: clamp(Math.abs(CAR.v) / 15, 0.3, 1), at: V3(c.x, 1, c.z) }); G.cam.shake = Math.min(1, Math.abs(CAR.v) / 20); if (Math.abs(CAR.v) > 8) hurtPlayer((Math.abs(CAR.v) - 7) * 1.6, Math.abs(CAR.v) > 14 ? 'Ouch! That crash hurt.' : ''); if (G.baby.inCar) { G.baby.mood = clamp(G.baby.mood - 3, 0, 100); } }
    CAR.v *= -0.25;
  }
  c.x = px; c.z = pz;
  const gy = groundAt(c.x, c.z, 0.3, 0.3);
  c.y = damp(c.y || 0, gy, 12, dt);
  c.g.position.set(c.x, c.y, c.z); c.g.rotation.y = c.heading;
  // people in the way dive aside or get bumped over
  for (const a of G.npcs) {
    if (Math.abs(a.x - c.x) > 12 || Math.abs(a.z - c.z) > 12) continue;
    const dx = a.x - c.x, dz = a.z - c.z, along = dx * fx + dz * fz, lat = dx * fz - dz * fx;
    if (Math.abs(CAR.v) > 3 && along * Math.sign(CAR.v) > 0 && along * Math.sign(CAR.v) < 8 && Math.abs(lat) < 2.2 && !(a.dodge > 0) && !(a.knock > 0)) {
      if (Math.random() < 0.85) { const s = lat >= 0 ? 1 : -1; a.dodge = 0.7; a.dodgeX = fz * s; a.dodgeZ = -fx * s; a.sit = null; a.task = null; voice(a, 'hurt'); }
    }
    if (Math.abs(along) < c.L / 2 + 0.2 && Math.abs(lat) < c.Wd / 2 + 0.25 && !(a.knock > 0)) {
      if (Math.abs(CAR.v) > 2) { a.knock = 2.6; a.sit = null; a.task = null; a.heading = Math.atan2(-fx, -fz); a.p.once('Hit_Knockback'); voice(a, 'hurt'); AU.play('fall', { vol: 0.6, at: V3(a.x, 0.5, a.z) }); CAR.v *= 0.6; nearbyReact(a.x, a.z, 14, 'gasp'); }
      const s = lat >= 0 ? 1 : -1; const q = { x: a.x + fz * s * 0.3, z: a.z - fx * s * 0.3 }; collide(q, a.r, a.y, a.step); a.x = q.x; a.z = q.z;
    }
  }
  // wheels
  if (c.live) {
    c.spinA = (c.spinA || 0) + CAR.v * dt / c.live.r;
    for (const w of c.live.wheels) { w.spin.rotation.x = c.spinA; if (w.front) w.hub.rotation.y = CAR.steer; }
    c.live.body.rotation.z = damp(c.live.body.rotation.z, -CAR.steer * CAR.v * 0.004, 6, dt);
    c.live.body.rotation.x = damp(c.live.body.rotation.x, -gas * 0.012, 4, dt);
    if (c.live.tail) c.live.tail.emissiveIntensity = gas < 0 && CAR.v > 0 ? 3 : 0.3;
  }
  AU.engine('mycar', V3(c.x, 1, c.z), Math.abs(CAR.v), true);
}

// ------------------------------------------------------------------ start / title
function showTitle() {
  $('title').classList.remove('hide'); $('hud').classList.add('hide');
  const sel = w => { SET.who = w; $('tMom').classList.toggle('sel', w === 'mom'); $('tDad').classList.toggle('sel', w === 'dad'); };
  sel(SET.who);
  $('tMom').onclick = () => sel('mom'); $('tDad').onclick = () => sel('dad');
  $('tStart').onclick = () => start(SET.who);
}
let me0 = null;
function start(who) {
  AU.initAudio(); AU.setVolumes({ music: SET.music, sfx: SET.sfx });
  if (Q.has('mute')) AU.setVolumes({ master: 0 });
  SET.who = who; save();
  $('title').classList.add('hide');
  if (!G.me) {
    const mom = new Person(KIT, 'actress', { age: 31, girl: true, seed: 0.13 }), dad = new Person(KIT, 'butler', { age: 33, girl: false, seed: 0.37 });
    mom.keepOutfit = true; dad.keepOutfit = true; mom.dress(); dad.dress();
    const sx = -5, sz = 19;   // the park, by the fountain
    const A = new Agent(who === 'mom' ? mom : dad, sx, sz, Math.PI), B = new Agent(who === 'mom' ? dad : mom, sx - 1.4, sz + 1.2, Math.PI);
    A.voiceF = who === 'mom'; B.voiceF = who !== 'mom';
    G.me = A; G.mate = B; A.audible = true; B.audible = true; B.task = null; B.isMate = true;
    A.walkSpd = B.walkSpd = 1.55; A.runSpd = B.runSpd = 5.4;
    G.baby.setHolder(A);
    initLife();
  }
  G.baby.wrap.visible = true;
  if (!Q.has('auto') || Q.has('intro')) { playIntro(); return; }
  beginPlay(who);
}
function beginPlay(who = SET.who) {
  $('hud').classList.remove('hide');
  if (Q.has('cam')) { const [x, z, y] = Q.get('cam').split(',').map(Number); G.me.x = x; G.me.z = z; if (!isNaN(y)) G.cam.yaw = y; G.mate.x = x - 1; G.mate.z = z + 1; }
  G.state = 'play';
  RADIO.setLevel(SET.music * 0.45);
  showRadio();
  toast(`You're ${who === 'mom' ? 'MOM' : 'DAD'}. Hold left click to wind up, aim, and let go!`);
}
function swapParent() {
  if (G.mycar || G.charging) return;
  const A = G.me, B = G.mate;
  G.me = B; G.mate = A; B.isMate = false; A.isMate = true; A.task = null; B.task = null;
  SET.who = SET.who === 'mom' ? 'dad' : 'mom'; save();
  pop(SET.who === 'mom' ? 'NOW PLAYING: MOM' : 'NOW PLAYING: DAD', '', 'blue');
}

// ------------------------------------------------------------------ input
let drag = null;
addEventListener('keydown', e => {
  if (e.repeat && G.keys[e.code]) return;
  G.keys[e.code] = true;
  if (G.state === 'title' && e.code === 'Enter') { start(SET.who); return; }
  if (G.state === 'intro') { if (['Space', 'Enter', 'Escape'].includes(e.code)) { skipIntro(); e.preventDefault(); } return; }
  if (e.code === 'Escape') { togglePause(); return; }
  if (G.state !== 'play') return;
  if (e.code === 'Space' && !G.mycar) jump();
  if (e.code === 'KeyE') interact();
  if (e.code === 'KeyQ') tossToMate();
  if (e.code === 'KeyF' && !G.mycar) beginCharge(true);
  if (e.code === 'KeyG' && !G.mycar) toggleDance();
  if (e.code === 'KeyH') { if (G.mycar) AU.horn(V3(G.mycar.x, 1, G.mycar.z), 0.5); else wave(); }
  if (e.code === 'KeyV') swapParent();
  if (e.code === 'KeyB') feedBaby();
  if (e.code === 'KeyN') changeDiaper();
  if (e.code === 'KeyT' && !G.mycar) peeOutside();
  if (/^Digit[1-7]$/.test(e.code)) buyItem(+e.code.slice(5) - 1);
  if (e.code === 'KeyR') { RADIO.next_(); showRadio(); }
  if (e.code === 'KeyM') { RADIO.on = !RADIO.on; RADIO.setLevel(RADIO.level); toast(RADIO.on ? 'Radio on' : 'Radio off'); }
  if (e.code === 'Slash') { G.help = !G.help; $('keys').classList.toggle('hide', !G.help || !!G.mycar); }
  if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => { G.keys[e.code] = false; if (e.code === 'KeyF' && G.charging && G.chargeKey) releaseThrow(); });
addEventListener('blur', () => { G.keys = {}; if (G.charging) { G.charging = false; G.charge = 0; } });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  AU.initAudio();
  drag = { x: e.clientX, y: e.clientY, b: e.button };
  canvas.setPointerCapture?.(e.pointerId);
  if (G.state === 'play' && e.button === 0 && !G.mycar && e.pointerType !== 'touch') beginCharge(false);
});
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  G.cam.yaw -= dx * 0.005 * SET.sens; G.cam.pitch = clamp(G.cam.pitch + dy * 0.004 * SET.sens, -0.25, 1.2);
  G.cam.userT = G.t;
});
canvas.addEventListener('pointerup', e => { drag = null; if (e.button === 0 && G.charging && !G.chargeKey) releaseThrow(); });
canvas.addEventListener('wheel', e => { G.cam.zoom = clamp(G.cam.zoom * Math.exp(e.deltaY * 0.001), 0.45, 2.6); e.preventDefault(); }, { passive: false });
window.__look = (dx, dy) => { G.cam.yaw -= dx * 0.004 * SET.sens; G.cam.pitch = clamp(G.cam.pitch + dy * 0.003 * SET.sens, -0.25, 1.2); };

function togglePause() {
  if (G.state === 'play') {
    G.state = 'pause'; $('menu').classList.remove('hide');
    const s = SET; $('sMusic').value = s.music; $('sSfx').value = s.sfx; $('sSens').value = s.sens; $('sQual').value = s.qual; $('sPeople').value = String(s.people); $('sTime').value = String(s.time);
    if (G.charging) { G.charging = false; G.charge = 0; }
  } else if (G.state === 'pause') { G.state = 'play'; $('menu').classList.add('hide'); }
}
$('bResume').onclick = () => togglePause();
$('bTitle').onclick = () => { save(); location.href = location.pathname + (Q.has('nosave') ? '?nosave=1' : ''); };
$('sMusic').oninput = e => { SET.music = +e.target.value; AU.setVolumes({ music: SET.music }); save(); };
$('sSfx').oninput = e => { SET.sfx = +e.target.value; AU.setVolumes({ sfx: SET.sfx }); save(); };
$('sSens').oninput = e => { SET.sens = +e.target.value; save(); };
$('sQual').onchange = e => { SET.qual = +e.target.value; save(); setupRender(); };
$('sPeople').onchange = e => { SET.people = +e.target.value; save(); applyPeopleCount(); };
$('sTime').onchange = e => { SET.time = e.target.value; save(); if (SET.time !== 'run') G.hour = +SET.time; };
function applyPeopleCount() {
  G.npcs.forEach((a, i) => { const on = i < SET.people; a.off = !on; a.p.obj.visible = on; });
  if (SET.people > G.npcs.length) toast('More people will show up next time you open the game');
}

// ------------------------------------------------------------------ actions
function jump() {
  const a = G.me;
  if (a.sit) { standUp(a); return; }
  if (!a.ground) return;
  a.vy = 4.2; a.ground = false; a.y += 0.01; a.dance = false;
}
function standUp(a) {
  const b = a.sit; if (!b) return;
  a.sit = null; b.used = null; placeSafe(a, b.x + Math.sin(b.ry) * 0.55, b.z + Math.cos(b.ry) * 0.55, b.y - 0.45);
}
function interact() {
  const me = G.me, B = G.baby;
  if (G.mycar) { exitCar(); return; }
  if (me.sit) { standUp(me); return; }
  // pick up the baby
  if (!me.holding && B.state !== 'held' && B.state !== 'air' && Math.hypot(B.x - me.x, B.z - me.z) < 1.7 && Math.abs(B.pos.y - me.y) < 1.6) { pickUp(me); return; }
  // take the baby from your partner
  if (!me.holding && B.holder === G.mate && G.mate.dist(me) < 2.2) { B.setHolder(me); G.mate.task = null; voice(G.mate, 'laugh'); AU.play('babyCoo', { vol: 0.6, at: babyAt() }); return; }
  if (interactLife()) return;
  // a car
  const c = G.inside || G.roof ? null : nearestCar(3.4);
  if (c) { enterCar(c); return; }
  // a bench
  const b = W.benches.find(b => !b.used && Math.abs(b.y - 0.45 - me.y) < 0.8 && Math.hypot(b.x - me.x, b.z - me.z) < 1.6);
  if (b) { b.used = me; me.sit = b; me.x = b.x; me.z = b.z; me.y = b.y - 0.45; me.heading = b.ry; me.dance = false; toast('Sitting down. E or Space to get up.'); return; }
  if (talkToNearest()) return;
  if (!G.inside && !G.roof && inPark(me.x, me.z)) tossCrumbs();
}
function pickUp(a) {
  const B = G.baby;
  B.setHolder(a);
  AU.play(B.mood > 40 ? 'babyLaugh' : 'babyCoo', { vol: 0.7, at: babyAt(), bus: 'voice' });
  if (a === G.me && B.cry > 0) { B.cry = Math.min(B.cry, 1.2); }
}
function nearestCar(r) {
  let best = null, bd = r;
  for (const c of G.cars) { const d = Math.hypot(c.x - G.me.x, c.z - G.me.z) - c.Wd / 2; if (d < bd) { bd = d; best = c; } }
  return best;
}
function toggleDance() {
  const me = G.me; if (me.sit) return;
  me.dance = !me.dance;
  if (me.dance) {
    G.mate.dance = G.mate.dist(me) < 8; if (G.mate.dance) G.mate.danceT = 12;
    let n = 0;
    for (const a of G.npcs) if (!a.off && !a.task && a.dist(me) < 12 && Math.random() < 0.45 && !a.sit) { a.joinDance = rnd(6, 14); a.dance = true; n++; }
    if (n) toast(`${n} ${n === 1 ? 'person joins' : 'people join'} your dance!`);
    if (!RADIO.on) { RADIO.on = true; RADIO.setLevel(RADIO.level); }
  } else { G.mate.dance = false; }
}
function wave() {
  const me = G.me; me.wave = 1.6;
  voice(me, 'hello');
  let k = 0;
  for (const a of G.npcs) if (!a.off && a.dist(me) < 10 && !a.task && k < 4) { k++; setTimeout(() => { a.wave = 1.4; a.react = 1.5; voice(a, 'hello'); }, 300 + k * 350); }
}
function voice(a, kind) {
  const f = a.voiceF, at = V3(a.x, 1.6, a.z), kid = a.p.age < 15;
  const map = { hello: f ? 'helloF' : 'helloM', laugh: f ? 'laughF' : 'laughM', hurt: f ? 'hurtF' : 'hurtM', gasp: f ? 'gaspF' : 'hurtM' };
  if (a.say > G.t) return; a.say = G.t + 1.2;
  AU.play(map[kind] || kind, { vol: 0.75, at, bus: 'voice', rate: kid ? 1.25 : 1 });
}
function nearbyReact(x, z, r, kind) {
  let n = 0;
  for (const a of G.npcs) {
    if (a.off || a.task || Math.abs(a.x - x) > r || Math.abs(a.z - z) > r) continue;
    a.react = rnd(1.8, 3.2);
    if (kind === 'cheer' && Math.random() < 0.5 && !a.sit) a.cheer = 1.6;
    if (n++ < 2 && Math.random() < 0.6) setTimeout(() => voice(a, kind === 'cheer' ? 'laugh' : kind), rnd(100, 600));
  }
  if (n > 3) AU.play(kind === 'cheer' ? 'cheer' : kind === 'gasp' ? 'ohh' : 'murmur', { vol: Math.min(0.8, 0.25 + n * 0.06), at: V3(x, 1.5, z), bus: 'voice' });
}

// ------------------------------------------------------------------ throwing
function aimVector() {
  const h = Math.atan2(-Math.sin(G.cam.yaw), -Math.cos(G.cam.yaw));
  const elev = clamp(0.62 + (0.32 - G.cam.pitch) * 0.95, 0.12, 1.25);
  const sp = 4.5 + 16.5 * G.charge;
  return { h, v: V3(Math.sin(h) * Math.cos(elev) * sp, Math.sin(elev) * sp, Math.cos(h) * Math.cos(elev) * sp) };
}
function beginCharge(key) {
  if (G.me.holding !== G.baby || G.me.sit || G.throwAnim > 0) return;
  G.charging = true; G.chargeKey = key; G.charge = 0.0001; G.me.dance = false;
  $('meter').classList.remove('hide'); $('cross').classList.remove('hide');
}
function releaseThrow() {
  if (!G.charging) return;
  G.baby.lobTo = null;
  G.charging = false; $('meter').classList.add('hide'); $('cross').classList.add('hide'); arc.visible = false; ring.visible = false;
  const me = G.me; if (me.holding !== G.baby) return;
  const { h, v } = aimVector();
  me.heading = h;
  G.throwAnim = 0.001; G.throwVel = v;
}
function launchBaby(thrower, vel) {
  const B = G.baby;
  const hand = thrower.p.B.RightHand.getWorldPosition(V3());
  B.drop();
  B.state = 'air'; B.p.held = true; B.p.lying = 0; B.wrap.scale.set(1, 1, 1); B.boing = 0;
  B.pos.copy(hand); B.pos.y = Math.max(B.pos.y, thrower.y + 1.2);
  B.vel.copy(vel);
  B.spin.set(rnd(-1, 1), rnd(-0.5, 0.5), rnd(-1, 1)).normalize().multiplyScalar(2 + vel.length() * 0.35);
  B.launch.copy(B.pos); B.thrower = thrower; B.air = 0; B.combo = []; B.bounces = 0; B.maxH = B.pos.y; B.firstTouch = null;
  AU.play('babyLaugh', { vol: 0.9, at: B.pos.clone(), bus: 'voice' });
  whoosh(vel.length());
  if (thrower === G.me) {
    G.throws++;
    planCatches(thrower);
    nearbyReact(B.x, B.z, 28, 'look');
  }
}
// who will try to catch it: your partner (unless they threw it), up to two strangers who are close to where it comes down
function planCatches(thrower) {
  const path = predict(G.baby.pos, G.baby.vel, 4);
  const cands = [];
  if (G.mate !== thrower && !G.mate.inCar && !G.mate.holding && !G.mate.sit) cands.push([G.mate, 6.6, 0.82]);
  for (const a of G.npcs) if (!a.off && a.catcher && !a.task && !(a.knock > 0) && Math.hypot(a.x - path.end.x, a.z - path.end.z) < 16) cands.push([a, 5.6, 0.55]);
  cands.sort((p, q) => Math.hypot(p[0].x - path.end.x, p[0].z - path.end.z) - Math.hypot(q[0].x - path.end.x, q[0].z - path.end.z));
  let strangers = 0;
  for (const [a, spd, skill] of cands) {
    if (a.npc && strangers >= 2) continue;
    // earliest point on the way down at chest height that they can reach in time
    let spot = null;
    for (const s of path.pts) {
      if (s.vy > 0.5 || s.y < a.y + 0.8 || s.y > a.y + 1.7) continue;
      const d = Math.hypot(s.x - a.x, s.z - a.z);
      if (d / spd + 0.25 < s.t) { spot = s; break; }
    }
    if (!spot) continue;
    if (Math.random() > skill + (a === G.mate ? 0.1 : 0)) continue;   // misjudged it
    if (a.npc) { strangers++; a.sit && standUp(a); a.dance = false; }
    a.task = { kind: 'catch', x: spot.x, z: spot.z, t: 0, spd, until: spot.t + 1.2 };
    if (a === G.mate) voice(a, 'hello');
  }
}
function predict(p0, v0, secs) {
  const pts = [], p = p0.clone(), v = v0.clone(), dt = 1 / 30;
  for (let t = 0; t < secs; t += dt) {
    v.y -= GRAV * dt; p.addScaledVector(v, dt);
    pts.push({ x: p.x, y: p.y, z: p.z, vy: v.y, t: t + dt });
    if (p.y < groundAt(p.x, p.z, p.y, 0) + BABY_R) break;
  }
  return { pts, end: pts.length ? pts[pts.length - 1] : { x: p0.x, y: p0.y, z: p0.z } };
}
function runCatch(a, T, dt) {
  T.t += dt;
  const B = G.baby;
  if (B.state !== 'air' || T.t > T.until) { a.task = null; if (a === G.mate) a.mstate = null; return; }
  const dx = T.x - a.x, dz = T.z - a.z, d = Math.hypot(dx, dz);
  if (d > 0.25) a.move(dx / d, dz / d, Math.min(T.spd, d * 4 + 1), dt, 16);
  else { a.move(0, 0, 0, dt); a.heading += wrap(Math.atan2(B.x - a.x, B.z - a.z) - a.heading) * (1 - Math.exp(-8 * dt)); }
  a.reaching = true;
}
function tryCatch(a) {
  const B = G.baby; if (B.state !== 'air' || a.holding || a.inCar || a.sit || a.knock > 0) return false;
  if (B.thrower === a && B.air < 0.5) return false;
  const c = a.chest(TMPV.c); c.y += 0.05;
  const d = c.distanceTo(B.pos);
  const reach = a.task?.kind === 'catch' ? 0.95 : B.lobTo === a ? 1.2 : a === G.me ? 0.85 : 0.6;
  if (d > reach) return false;
  if (a !== G.me && !a.task && a !== G.mate) return false;   // strangers only catch if they meant to
  B.setHolder(a);
  const dist = Math.hypot(B.x - B.launch.x, B.z - B.launch.z);
  AU.play('plop', { vol: 0.5, at: B.pos.clone() }); AU.play('babyLaugh', { vol: 0.9, at: B.pos.clone(), bus: 'voice' });
  B.mood = clamp(B.mood + 6, 0, 100);
  a.task = null;
  if (B.thrower === G.me || B.lobTo) {
    const who = a === G.mate ? 'partner' : a === G.me ? 'you' : 'stranger';
    const bonus = who === 'partner' ? 200 : who === 'stranger' ? 350 : 150;
    if (!B.lobTo || who !== 'partner') scoreThrow(dist, who === 'partner' ? 'PARTNER CATCH!' : who === 'stranger' ? 'STRANGER CATCH!' : 'NICE CATCH!', bonus);
    else { G.score += 25; updateHUD(); }
  }
  B.lobTo = null;
  if (a.npc) { a.task = { kind: 'return', t: 0 }; voice(a, 'laugh'); nearbyReact(a.x, a.z, 18, 'cheer'); }
  else if (a === G.mate) { voice(a, 'laugh'); a.mstate = 'return'; nearbyReact(a.x, a.z, 14, 'cheer'); }
  return true;
}
function tossToMate() {
  if (G.mycar) return;
  const me = G.me, M = G.mate, B = G.baby;
  if (me.holding === B && !G.charging) {
    // lob it to your partner
    if (M.dist(me) > 22) { toast('Your partner is too far away'); return; }
    if (M.dist(me) < 1.2) { B.setHolder(M); return; }
    const c = M.chest(V3()); const h0 = me.chest(V3()); h0.y += 0.3;
    const d = Math.hypot(c.x - h0.x, c.z - h0.z), T = clamp(d / 7.5, 0.55, 1.5);
    const v = V3((c.x - h0.x) / T, (c.y - h0.y + 0.5 * GRAV * T * T) / T, (c.z - h0.z) / T);
    me.heading = Math.atan2(c.x - me.x, c.z - me.z);
    M.mstate = 'receive'; M.recvT = T + 1;
    G.throwAnim = 0.001; G.throwVel = v; B.lobTo = M;
    voice(me, 'hello');
    return;
  }
  if (B.holder === M) {
    // ask your partner to throw it to you
    if (M.dist(me) > 22) { toast('Get closer to your partner'); return; }
    M.mstate = 'throwToMe'; M.throwT = 0.6;
    voice(me, 'hello');
    toast('"Catch!"');
  }
}
function scoreThrow(dist, label, bonus = 0) {
  const B = G.baby;
  const air = B.air;
  let pts = Math.round(dist * 10 + air * 60 + bonus);
  const extras = [...new Set(B.combo)];
  for (const k of extras) pts += { 'ROOFTOP': 400, 'TRAMPOLINE': 250, 'SPLASH': 150, 'WALL BOUNCE': 120, 'SKY HIGH': 200, 'CAR BOUNCE': 150, 'BOUNCE COMBO': 100 }[k] || 0;
  G.score += pts;
  if (dist > G.best) { G.best = dist; if (dist > 8) setTimeout(() => pop('NEW BEST THROW', dist.toFixed(1) + ' m', 'pink'), 900); }
  SET.best = G.best; SET.score = G.score; save();
  pop(label, `${dist.toFixed(1)} m · ${air.toFixed(1)} s air${extras.length ? ' · ' + extras.join(' + ') : ''}  +${pts}`);
  if (pts >= 350 && G.st && !G.inside) { const n = G.npcs.filter(a => !a.off && a.dist(G.me) < 16).length; if (n >= 3) { const tip = Math.min(20, 2 + Math.round(pts / 250) + (Math.random() * 4 | 0)); G.st.cash += tip; setTimeout(() => { toast(`Impressed bystanders tip you $${tip}`); AU.play('coins', { vol: 0.6 }); }, 1500); } }
  updateHUD();
}

// ------------------------------------------------------------------ baby physics
const SUB = 1 / 120;
function updateBaby(dt) {
  const B = G.baby;
  B.mood = clamp(B.mood, 0, 100);
  if (B.inCar) { B.pos.set(G.mycar.x, 1, G.mycar.z); if (B.holder) B.holder.x = G.mycar.x, B.holder.z = G.mycar.z; B.mood = clamp(B.mood + dt * 0.6, 0, 100); return; }
  if (B.state === 'held') {
    const h = B.holder, { f, l } = sideVecs(h.heading);
    let c, hip = false;
    if (G.charging && h === G.me) { c = h.p.B.RightHand.getWorldPosition(TMPV.d); c.y -= 0.36; }
    else if (h.throwing) { c = h.p.B.RightHand.getWorldPosition(TMPV.d); c.y -= 0.36; }
    else { c = h.chest(TMPV.d); c.addScaledVector(f, 0.13).addScaledVector(l, 0.17); c.y -= 0.4; hip = true; }
    if (h.sit) { c.copy(h.chest(TMPV.d)).addScaledVector(f, 0.28); c.y -= 0.45; }
    B.pos.copy(c);
    B.p.obj.position.set(0, 0, 0);
    B.wrap.position.copy(B.pos); B.wrap.quaternion.identity(); B.wrap.updateMatrixWorld(true);
    B.p.heading = h.heading + (G.charging && h === G.me ? Math.PI : hip ? 0.45 : 0);
    B.p.held = true; B.p.lying = 0;
    // cuddles
    if (h === G.me && G.keys.KeyC && !G.charging) {
      B.mood = clamp(B.mood + dt * 22, 0, 100); B.cry = Math.min(B.cry, 0.2);
      B.wrap.position.x += Math.sin(G.t * 5) * 0.04 * Math.cos(h.heading); B.wrap.position.z -= Math.sin(G.t * 5) * 0.04 * Math.sin(h.heading);
      if (Math.random() < dt * 0.6) AU.play('babyCoo', { vol: 0.55, at: B.pos.clone(), bus: 'voice' });
    }
    B.p.update(dt);
    { const bb = B.p.B, bs = sideVecs(B.p.heading); const sw = Math.sin(G.t * 2.1) * 0.08;
      if (!(G.charging && h === G.me)) for (const [s2, k] of [['Left', 1], ['Right', -1]]) { B.p.aim(bb[s2 + 'Arm'], bb[s2 + 'ForeArm'], TMPV.c.copy(bs.f).multiplyScalar(0.35).addScaledVector(UP, -0.85).addScaledVector(bs.l, 0.25 * k), 0.9); B.p.aim(bb[s2 + 'ForeArm'], bb[s2 + 'Hand'], TMPV.c.copy(bs.f).multiplyScalar(0.7).addScaledVector(UP, -0.2 + sw * k).addScaledVector(bs.l, -0.3 * k), 0.8); }
      else for (const [s2, k] of [['Left', 1], ['Right', -1]]) B.p.aim(bb[s2 + 'Arm'], bb[s2 + 'ForeArm'], TMPV.c.set(0, 1, 0).addScaledVector(bs.l, 0.5 * k), 0.9); }
    if (h.dance) B.wrap.position.y += Math.abs(Math.sin(G.t * 7)) * 0.05;
    babyFace(dt);
    return;
  }
  if (B.state === 'air') { airPhysics(dt); return; }
  if (B.state === 'water') {
    const F = W.fountain;
    B.groundT += dt;
    B.pos.y = CURB + 0.33 + Math.sin(G.t * 2.2) * 0.02;
    // drift to the rim
    const r = Math.hypot(B.pos.x, B.pos.z) || 0.01;
    if (r < F.r - 0.45) { B.pos.x += B.pos.x / r * dt * 0.25; B.pos.z += B.pos.z / r * dt * 0.25; }
    B.wrap.position.copy(B.pos); B.wrap.quaternion.identity();
    B.p.obj.position.set(0, -0.1, 0);
    B.p.held = false; B.p.lying = 1; B.p.heading = G.t * 0.2;
    B.mood = clamp(B.mood + dt * 1.5, 0, 100);
    if (Math.random() < dt * 0.35) AU.play('babyLaugh', { vol: 0.6, at: B.pos.clone(), bus: 'voice' });
    if (Math.random() < dt * 0.6) AU.play('plop', { vol: 0.15, at: B.pos.clone(), rate: 1.4 });
    B.p.update(dt); babyFace(dt);
    return;
  }
  if (B.state === 'splat') {
    B.splatT -= dt;
    B.p.lying = 1; B.p.held = false; B.p.speed = 0;
    B.wrap.position.copy(B.pos); B.wrap.position.y += 0.02; B.wrap.quaternion.identity(); B.p.obj.position.set(0, 0, 0);
    B.wrap.scale.set(1.45, 0.13, 1.45);
    B.p.update(dt); B.wrap.updateMatrixWorld(true);
    if (B.splatT <= 0) { B.state = 'ground'; B.boing = 0.55; B.lieT = 1.0; B.cry = Math.max(B.cry, 2.5); AU.popBack(B.pos.clone()); AU.play('babyCry', { vol: 0.8, at: B.pos.clone(), bus: 'voice' }); bubble(G.mate, pick(['Oh thank god!', 'He\'s okay!!', 'Never. Again.'])); }
    return;
  }
  if (B.state === 'crib') {
    const C = G.inside?.room.spots.crib; if (C) B.pos.set(C.bx, C.by, C.bz);
    B.wrap.position.copy(B.pos); B.wrap.quaternion.identity(); B.wrap.scale.set(1, 1, 1); B.p.obj.position.set(0, 0, 0);
    B.p.lying = 1; B.p.held = false; B.p.speed = 0; B.p.heading = Math.PI / 2;
    B.mood = clamp(B.mood + dt * 4, 0, 100); B.cry = 0;
    B.p.update(dt); babyFace(dt); B.p.face.blink = 1;
    if (Math.random() < dt * 0.15) AU.play('babyCoo', { vol: 0.25, at: B.pos.clone(), bus: 'voice', rate: 0.85 });
    return;
  }
  // on the ground: lie a moment, then crawl about
  B.groundT += dt;
  if (B.lieT > 0) { B.lieT -= dt; B.p.lying = 1; B.p.held = false; B.p.speed = 0; }
  else {
    B.p.lying = 0; B.p.held = false;
    B.crawlT -= dt;
    if (B.crawlT < 0) { B.crawlT = rnd(1.5, 4); B.crawlH = Math.random() < 0.3 ? null : B.p.heading + rnd(-1.2, 1.2); }
    let spd = B.crawlH == null ? 0 : 0.28;
    if (spd) {
      // don't crawl into the road (and crawl out of it if you landed there)
      const nx = B.pos.x + Math.sin(B.crawlH) * 0.6, nz = B.pos.z + Math.cos(B.crawlH) * 0.6;
      const onRoadNow = !onSidewalk(B.pos.x, B.pos.z);
      if (!onRoadNow && !onSidewalk(nx, nz)) B.crawlH += Math.PI;
      if (onRoadNow) B.crawlH = towardSidewalk(B.pos.x, B.pos.z);
      B.p.heading += wrap(B.crawlH - B.p.heading) * (1 - Math.exp(-3 * dt));
      const p = { x: B.pos.x + Math.sin(B.p.heading) * spd * dt, z: B.pos.z + Math.cos(B.p.heading) * spd * dt };
      collide(p, 0.18, B.pos.y, 0.05, true);
      const gy = groundAt(p.x, p.z, B.pos.y, 0.2);
      if (gy < B.pos.y - 0.25) { B.crawlH += Math.PI; } else { B.pos.x = p.x; B.pos.z = p.z; B.pos.y = gy; }
    }
    B.p.speed = spd;
  }
  B.wrap.position.copy(B.pos); B.wrap.quaternion.identity(); B.p.obj.position.set(0, 0, 0);
  if (B.boing > 0) { B.boing = Math.max(0, B.boing - dt); const k = B.boing / 0.55, w = Math.sin((1 - k) * 18) * k; B.wrap.scale.set(1 - w * 0.25, 1 + w * 0.45, 1 - w * 0.25); } else B.wrap.scale.set(1, 1, 1);
  B.wrap.updateMatrixWorld(true);
  B.p.update(dt);
  babyFace(dt);
}
function towardSidewalk(x, z) {
  // nearest block edge
  let best = 0, bd = 1e9;
  for (const bx of BLOCKS) for (const bz of BLOCKS) {
    const cx = clamp(x, bx - 30, bx + 30), cz = clamp(z, bz - 30, bz + 30), d = Math.hypot(cx - x, cz - z);
    if (d < bd) { bd = d; best = Math.atan2(cx - x, cz - z); }
  }
  return best;
}
function airPhysics(dt) {
  const B = G.baby, F = W.fountain, T = W.trampoline;
  B.air += dt;
  B.mood = clamp(B.mood + dt * 2.5, 0, 100);
  let steps = Math.ceil(dt / SUB);
  const h = dt / steps;
  for (let s = 0; s < steps && B.state === 'air'; s++) {
    B.vel.y -= GRAV * h;
    B.vel.multiplyScalar(1 - 0.03 * h);
    B.pos.addScaledVector(B.vel, h);
    if (G.inside) { const R = G.inside.room, lx = R.W / 2 - BABY_R, lz = R.D / 2 - BABY_R, ax = clamp(B.pos.x, R.ox - lx, R.ox + lx), az = clamp(B.pos.z, R.oz - lz, R.oz + lz); if (ax !== B.pos.x) { B.pos.x = ax; B.vel.x *= -0.4; } if (az !== B.pos.z) { B.pos.z = az; B.vel.z *= -0.4; } }   // walls hold, however hard you throw
    if (G.inside && B.pos.y > G.inside.room.H - 0.25) { B.pos.y = G.inside.room.H - 0.25; if (B.vel.y > 0) { B.vel.y *= -0.45; AU.play('bounce', { vol: 0.5, at: B.pos.clone(), rate: 0.9 }); } }
    B.maxH = Math.max(B.maxH, B.pos.y);
    // fountain water
    const r = Math.hypot(B.pos.x - F.x, B.pos.z - F.z);
    if (r < F.r - 0.1 && B.pos.y < CURB + 0.4 + BABY_R && B.vel.y < 0 && !(r < 0.9 && B.pos.y > CURB + 0.5)) {
      splash(); return;
    }
    // the fountain's rim (a ring) and centre column
    if (r > F.r - 0.1 && r < F.r + 0.55 && B.pos.y < CURB + F.wall + BABY_R && B.pos.y > CURB) {
      if (B.vel.y < 0 && B.pos.y > CURB + F.wall - 0.05) { B.pos.y = CURB + F.wall + BABY_R; bounceGround(B, 'stone', 0.3); }
      else { const nx = (B.pos.x - F.x) / r, nz = (B.pos.z - F.z) / r, vn = B.vel.x * nx + B.vel.z * nz; const out = r > F.r + 0.2 ? 1 : -1; if (vn * out < 0) { B.vel.x -= (1.4) * vn * nx; B.vel.z -= 1.4 * vn * nz; B.vel.multiplyScalar(0.5); } }
    }
    // solids (buildings, trees, benches, cars...)
    for (const sd of solidsNear(B.pos.x, B.pos.z, BABY_R + 0.2)) {
      if (!sd.on || sd.kind === 'sidewalk' || sd.kind === 'fountainWall' || sd.kind === 'sand') continue;
      const x0 = sd.x0 - BABY_R, x1 = sd.x1 + BABY_R, z0 = sd.z0 - BABY_R, z1 = sd.z1 + BABY_R;
      if (B.pos.x < x0 || B.pos.x > x1 || B.pos.z < z0 || B.pos.z > z1) continue;
      if (B.pos.y - BABY_R > sd.top || B.pos.y + BABY_R < sd.y0) continue;
      const pen = [B.pos.x - x0, x1 - B.pos.x, B.pos.z - z0, z1 - B.pos.z, sd.top - (B.pos.y - BABY_R), (B.pos.y + BABY_R) - sd.y0];
      // prefer landing on top when coming down onto it
      const topPen = pen[4];
      if (B.vel.y > 0 && sd.y0 > 1 && pen[5] < 0.4) { B.pos.y = sd.y0 - BABY_R; B.vel.y *= -0.4; continue; }   // bumped the underside of a gallery
      if (B.vel.y < 0 && topPen < 0.35) {
        B.pos.y = sd.top + BABY_R;
        if (sd.kind === 'trampoline') { trampoline(); }
        else bounceGround(B, sd.kind === 'hedge' ? 'hedge' : sd.kind === 'bench' ? 'wood' : 'stone', sd.bounce, sd);
        continue;
      }
      const i = pen.slice(0, 4).indexOf(Math.min(...pen.slice(0, 4)));
      const sp = Math.hypot(B.vel.x, B.vel.z);
      if (i < 2) { B.pos.x = i === 0 ? x0 : x1; B.vel.x = -B.vel.x * sd.bounce; }
      else { B.pos.z = i === 2 ? z0 : z1; B.vel.z = -B.vel.z * sd.bounce; }
      B.vel.y *= 0.8;
      B.spin.multiplyScalar(-0.7);
      if (sp > 3) { wallBounce(sd, sp); }
    }
    // cars
    for (const c of G.cars) {
      if (Math.abs(c.x - B.pos.x) > 4 || Math.abs(c.z - B.pos.z) > 4) continue;
      const fx = Math.sin(c.heading), fz = Math.cos(c.heading), dx = B.pos.x - c.x, dz = B.pos.z - c.z;
      const a = dx * fx + dz * fz, l = dx * fz - dz * fx;
      if (Math.abs(a) < c.L / 2 + BABY_R && Math.abs(l) < c.Wd / 2 + BABY_R && B.pos.y - BABY_R < c.H * 0.92 + (c.y || 0)) {
        if (B.vel.y < 0 && B.pos.y > c.H * 0.6) { B.pos.y = c.H * 0.92 + (c.y || 0) + BABY_R; B.vel.y = Math.max(Math.abs(B.vel.y) * 0.45, 2.6); { const sl = Math.sign(l) || 1; B.vel.x = B.vel.x * 0.5 + fz * sl * 1.8; B.vel.z = B.vel.z * 0.5 - fx * sl * 1.8; } AU.play('metal', { vol: 0.25, at: B.pos.clone(), rate: 1.5 }); AU.play('babyLaugh', { vol: 0.7, at: B.pos.clone(), bus: 'voice' }); B.combo.push('CAR BOUNCE'); if (c.traffic) { c.v *= 0.3; c.honk = G.t; AU.horn(V3(c.x, 1, c.z), 0.4); } }
        else { const n = Math.abs(a) / (c.L / 2) > Math.abs(l) / (c.Wd / 2) ? [fx * Math.sign(a), fz * Math.sign(a)] : [fz * Math.sign(l), -fx * Math.sign(l)]; const vn = B.vel.x * n[0] + B.vel.z * n[1]; if (vn < 0) { B.vel.x -= 1.5 * vn * n[0]; B.vel.z -= 1.5 * vn * n[1]; AU.play('metal', { vol: 0.3, at: B.pos.clone(), rate: 1.3 }); } }
      }
    }
    // people in the way: catchers catch, everyone else gets bonked (and the baby bounces off)
    if (tryCatch(G.me) || tryCatch(G.mate)) return;
    for (const a of G.npcs) {
      if (a.off || Math.abs(a.x - B.pos.x) > 1.2 || Math.abs(a.z - B.pos.z) > 1.2) continue;
      if (a.task?.kind === 'catch' && tryCatch(a)) return;
      const d = Math.hypot(a.x - B.pos.x, a.z - B.pos.z);
      if (d < 0.38 && B.pos.y < a.y + a.p.height && B.pos.y > a.y + 0.2 && !(a.bonked > G.t)) {
        a.bonked = G.t + 1.5;
        const nx = (B.pos.x - a.x) / (d || 1), nz = (B.pos.z - a.z) / (d || 1);
        B.vel.x = nx * 2.5 + B.vel.x * -0.2; B.vel.z = nz * 2.5 + B.vel.z * -0.2; B.vel.y = Math.max(B.vel.y, 1.5);
        a.knock = 1.8; a.p.once('Hit_Knockback'); voice(a, 'hurt'); AU.play('bounce', { vol: 0.5, at: B.pos.clone() });
        if (B.thrower === G.me) { G.score += 50; pop('BONK!', 'you hit a stranger · +50', 'red'); }
      }
    }
    // the ground
    const gy = groundAt(B.pos.x, B.pos.z, B.pos.y - BABY_R + 0.05, 0.05);
    if (B.pos.y - BABY_R <= gy) {
      B.pos.y = gy + BABY_R;
      const surf = surfaceAt(B.pos.x, B.pos.z);
      bounceGround(B, surf, surf === 'grass' ? 0.3 : surf === 'sand' ? 0.05 : 0.25);
    }
    if (B.pos.y < -5) { B.pos.set(G.me.x, 2, G.me.z); B.vel.set(0, 0, 0); }
  }
  if (B.state !== 'air') return;
  if (B.maxH > 9 && !B.combo.includes('SKY HIGH')) B.combo.push('SKY HIGH');
  // spin and pose
  const w = B.spin.length();
  if (w > 0.01) B.q.premultiply(new THREE.Quaternion().setFromAxisAngle(TMPV.c.copy(B.spin).divideScalar(w), w * dt));
  B.wrap.position.copy(B.pos);
  B.wrap.quaternion.identity(); B.wrap.updateMatrixWorld(true);
  B.p.obj.position.set(0, -0.26, 0);
  B.p.held = true; B.p.lying = 0;
  B.p.heading = 0;
  B.p.update(dt);
  flail(B, dt);
  B.wrap.quaternion.copy(B.q);
  babyFace(dt);
  // the air whistle
  AU.loop('wind', 'amb_wind', Math.min(0.7, B.vel.length() / 25), { at: B.pos.clone(), bus: 'sfx', fade: 0.1 });
  if (Math.random() < dt * 0.9) AU.play('babyLaugh', { vol: 0.75, at: B.pos.clone(), bus: 'voice', rate: 1.05 });
  B.trail.push(B.pos.clone()); if (B.trail.length > 40) B.trail.shift();
}
function flail(B, dt) {
  const p = B.p, b = p.B, t = G.t * 11;
  const s = Math.sin(t), c = Math.cos(t * 1.3);
  p.aim(b.LeftArm, b.LeftForeArm, TMPV.c.set(1, 0.6 + s * 0.4, 0.2 * c).normalize(), 1);
  p.aim(b.RightArm, b.RightForeArm, TMPV.c.set(-1, 0.6 - s * 0.4, -0.2 * c).normalize(), 1);
  p.aim(b.LeftUpLeg, b.LeftLeg, TMPV.c.set(0.45, -0.7 + c * 0.25, 0.3).normalize(), 0.9);
  p.aim(b.RightUpLeg, b.RightLeg, TMPV.c.set(-0.45, -0.7 - c * 0.25, 0.3).normalize(), 0.9);
}
function babyFace(dt) {
  const B = G.baby, f = B.p.face;
  if (B.cry > 0) { B.cry -= dt; if (Math.random() < dt * 0.9) AU.play('babyCry', { vol: 0.7, at: B.pos.clone(), bus: 'voice' }); }
  else if (B.mood < 22 && B.state !== 'air') { B.cry = 3; }
  const crying = B.cry > 0;
  f.cry = damp(f.cry, crying ? 1 : 0, 6, dt);
  f.smile = damp(f.smile, crying ? 0 : B.state === 'air' ? 1 : 0.55, 5, dt);
  f.mouth = damp(f.mouth, B.state === 'air' ? 0.55 + Math.sin(G.t * 18) * 0.2 : crying ? 0.6 : 0.05, 8, dt);
  if (B.state === 'held' && !crying && Math.random() < dt * 0.05) AU.play('babyCoo', { vol: 0.45, at: B.pos.clone(), bus: 'voice' });
}
function splash() {
  const B = G.baby;
  B.state = 'water'; B.vel.set(0, 0, 0); B.groundT = 0; B.p.held = false;
  AU.play('splash', { vol: 1, at: B.pos.clone() }); AU.play('babyLaugh', { vol: 0.9, at: B.pos.clone(), bus: 'voice' });
  B.combo.push('SPLASH'); B.mood = clamp(B.mood + 8, 0, 100);
  spray(B.pos.x, CURB + 0.4, B.pos.z);
  endFlight('SPLASH!');
  AU.loop('wind', 'amb_wind', 0);
}
function trampoline() {
  const B = G.baby;
  B.vel.y = Math.max(Math.abs(B.vel.y) * 0.9, 7.5); B.vel.x *= 0.85; B.vel.z *= 0.85;
  B.spin.multiplyScalar(1.3).add(V3(rnd(-2, 2), 0, rnd(-2, 2)));
  B.bounces++; B.combo.push('TRAMPOLINE');
  AU.play('tramp', { vol: 0.9, at: B.pos.clone() }); AU.play('babyLaugh', { vol: 1, at: B.pos.clone(), bus: 'voice' });
  W.trampSquash = 1;
  pop('BOING!', `trampoline x${B.bounces}`, 'blue');
}
function wallBounce(sd, sp) {
  const B = G.baby;
  B.combo.push('WALL BOUNCE');
  AU.play(sd.kind === 'tree' || sd.kind === 'hedge' ? 'crunch' : 'bounce', { vol: clamp(sp / 12, 0.3, 0.9), at: B.pos.clone() });
  if (sp > 9) { B.mood -= 6; B.cry = Math.max(B.cry, 1.5); }
}
function bounceGround(B, surf, rest, sd) {
  const imp = -B.vel.y;
  if (B.firstTouch == null) B.firstTouch = Math.hypot(B.pos.x - B.launch.x, B.pos.z - B.launch.z);
  const soft = surf === 'grass' || surf === 'sand' || surf === 'hedge';
  if (imp * (soft ? 0.65 : 1) > 10.5 && surf !== 'trampoline' && !(sd && (sd.kind === 'building' || sd.kind === 'pole' || sd.kind === 'tree'))) { splat(B, imp); return; }
  if (imp > 2.2 && B.bounces < 6) {
    B.vel.y = imp * rest; B.vel.x *= 0.62; B.vel.z *= 0.62; B.spin.multiplyScalar(0.6);
    B.bounces++;
    if (B.bounces >= 2) B.combo.push('BOUNCE COMBO');
    AU.play(soft ? 'step' : 'bounce', { vol: clamp(imp / 12, 0.2, 0.9), at: B.pos.clone(), rate: soft ? 0.7 : 1.2 });
    hurt(imp, soft);
    return;
  }
  // never settle up on a roof: roll off the nearest edge
  const myRoof = sd && G.roof && sd.kind === 'building' && Math.abs(sd.x0 - (G.roof.cx - G.roof.w / 2)) < 0.01 && Math.abs(sd.z0 - (G.roof.cz - G.roof.d / 2)) < 0.01;
  if (sd && !myRoof && (sd.kind === 'parapet' || sd.kind === 'building' || sd.kind === 'pole' || sd.kind === 'tree' || sd.kind === 'fountainPillar')) {
    const ex = [B.pos.x - sd.x0, sd.x1 - B.pos.x, B.pos.z - sd.z0, sd.z1 - B.pos.z], i = ex.indexOf(Math.min(...ex));
    B.vel.set(i === 0 ? -3 : i === 1 ? 3 : 0, Math.max(imp * 0.2, 0.6), i === 2 ? -3 : i === 3 ? 3 : 0); if (sd.kind === 'parapet') B.pos.y += 0.05;
    if (sd.kind === 'building' && !B.combo.includes('ROOFTOP')) { B.combo.push('ROOFTOP'); pop('ROOFTOP!', 'the baby rolls off the roof', 'blue'); }
    return;
  }
  // settle
  hurt(imp, soft);
  B.state = 'ground'; B.vel.set(0, 0, 0); B.groundT = 0; B.p.held = false; B.q.identity();
  B.lieT = B.cry > 0 ? 2.0 : 0.8; B.crawlT = 0.5;
  B.p.heading = Math.random() * 6.28;
  AU.loop('wind', 'amb_wind', 0);
  endFlight(surf === 'sand' ? 'SANDBOX LANDING' : B.cry > 0 ? 'OUCH…' : 'TOUCHDOWN');
}
function hurt(imp, soft) {
  const B = G.baby, k = soft ? 0.6 : 1, e = imp * k;
  if (e > 10) { B.mood -= 20; B.cry = 4.5; nearbyReact(B.x, B.z, 20, 'gasp'); if (G.mate.dist(G.baby) < 25) { voice(G.mate, 'gasp'); toast(pick(['"Careful!!"', '"Are you CRAZY?!"', '"Not so hard!"', '"Our BABY!"'])); } }
  else if (e > 6.5) { B.mood -= 8; B.cry = Math.max(B.cry, 1.8); }
  else if (e > 2) AU.play('babyLaugh', { vol: 0.6, at: B.pos.clone(), bus: 'voice' });
}
function endFlight(label) {
  const B = G.baby;
  if (B.thrower === G.me && !B.scored) {
    const dist = B.firstTouch ?? Math.hypot(B.pos.x - B.launch.x, B.pos.z - B.launch.z);
    scoreThrow(dist, label);
  }
  B.lobTo = null;
  // anyone running to catch gives up
  for (const a of [G.mate, ...G.npcs]) if (a.task?.kind === 'catch') a.task = null;
  if (G.mate.mstate === 'receive') G.mate.mstate = null;
}

// ------------------------------------------------------------------ partner
function mateTeleportNear() {
  const M = G.mate, me = G.me;
  const h = G.cam.yaw;   // behind the camera, out of sight
  placeSafe(M, me.x + Math.sin(h) * 3, me.z + Math.cos(h) * 3, me.y);
}
function updateMate(dt) {
  const M = G.mate, me = G.me, B = G.baby;
  if (M.inCar) { M.x = G.mycar.x; M.z = G.mycar.z; return; }
  if (M.task?.kind === 'catch') { runCatch(M, M.task, dt); return; }
  if (M.danceT > 0) { M.danceT -= dt; if (!me.dance) M.dance = false; }
  // the partner throws the baby back to you
  if (M.mstate === 'throwToMe' && B.holder === M) {
    M.move(0, 0, 0, dt);
    M.heading += wrap(Math.atan2(me.x - M.x, me.z - M.z) - M.heading) * (1 - Math.exp(-10 * dt));
    M.throwT -= dt;
    if (M.throwT < 0.3) { M.throwing = true; }
    if (M.throwT <= 0) {
      const c = me.chest(V3()), h0 = M.p.B.RightHand.getWorldPosition(V3());
      const d = Math.hypot(c.x - h0.x, c.z - h0.z), T = clamp(d / 7.5, 0.55, 1.5);
      const v = V3((c.x - h0.x) / T, (c.y - h0.y + 0.5 * GRAV * T * T) / T, (c.z - h0.z) / T);
      M.throwing = false; M.mstate = null;
      launchBaby(M, v); B.lobTo = me;
    }
    return;
  }
  if (M.mstate === 'receive') {
    M.recvT -= dt; if (M.recvT < 0) M.mstate = null;
    M.move(0, 0, 0, dt);
    M.heading += wrap(Math.atan2(me.x - M.x, me.z - M.z) - M.heading) * (1 - Math.exp(-8 * dt));
    return;
  }
  // the baby went over the edge of a roof (or a gallery): your partner takes the lift and brings it back
  if (!M.holding && B.state === 'ground' && Math.abs(B.pos.y - me.y) > 2.5) {
    if (B.groundT > 4) { pickUp(M); M.mstate = 'return'; placeSafe(M, me.x + 1.2, me.z + 0.6, me.y); toast(`${mateName()} ran down and brought the baby back up`); return; }
  }
  // you're on another level (stairs): walk where you walked
  const T = G.trail ||= []; { const l = T[T.length - 1]; if (!l || Math.hypot(l.x - me.x, l.z - me.z) > 0.35 || Math.abs(l.y - me.y) > 0.6) { T.push({ x: me.x, z: me.z, y: me.y }); if (T.length > 90) T.shift(); } }
  if (Math.abs(M.y - me.y) > 0.7 && G.inside && !M.sit) {
    if (M.trailI == null || !T[M.trailI]) { let bi = 0, bd = 1e9; T.forEach((q, i) => { const d = Math.hypot(q.x - M.x, q.z - M.z) + Math.abs(q.y - M.y) * 4 - i * 0.01; if (d < bd) { bd = d; bi = i; } }); M.trailI = bi; }
    const q = T[M.trailI], dx = q.x - M.x, dz = q.z - M.z, d = Math.hypot(dx, dz);
    if (d < 0.3) M.trailI = Math.min(M.trailI + 1, T.length - 1); else M.move(dx / d, dz / d, 2.2, dt, 14);
    M.lostT = (M.lostT || 0) + dt; if (M.lostT > 12) { M.lostT = 0; placeSafe(M, me.x + 0.9, me.z, me.y); }
    return;
  }
  M.trailI = null; M.lostT = 0;
  // fetch the baby if it's lying around (or floating in the fountain) and you're not getting it
  if (!M.holding && (B.state === 'ground' || B.state === 'water') && !B.inCar && Math.abs(B.pos.y - M.y) < 1.5) {
    const dB = Math.hypot(B.x - M.x, B.z - M.z), meB = Math.hypot(B.x - me.x, B.z - me.z);
    if (B.groundT > 2.5 && (meB > 3 || B.groundT > 9)) {
      if (dB < 1.4 || (B.state === 'water' && Math.hypot(B.x, B.z) > W.fountain.r - 1.2 && Math.hypot(M.x, M.z) < W.fountain.r + 1.6 && dB < 2.2)) { pickUp(M); M.mstate = 'return'; voice(M, 'laugh'); return; }
      let tx = B.x, tz = B.z;
      if (B.state === 'water') { const r = Math.hypot(B.x, B.z) || 1; tx = B.x / r * (W.fountain.r + 0.9); tz = B.z / r * (W.fountain.r + 0.9); }
      const dx = tx - M.x, dz = tz - M.z, d = Math.hypot(dx, dz);
      M.move(dx / d, dz / d, d > 5 ? M.runSpd * 0.8 : M.walkSpd * 1.3, dt);
      stuckCheck(M, dt);
      return;
    }
  }
  // bring the baby back after a catch or a fetch
  if (M.mstate === 'return' && B.holder === M) {
    const dx = me.x - M.x, dz = me.z - M.z, d = Math.hypot(dx, dz);
    if (d < 1.4 && !me.holding && !G.mycar) { B.setHolder(me); M.mstate = null; toast(pick(['"Here you go!"', '"Your turn!"', '"Again! Again!"'])); return; }
    if (d > 1.2) { M.move(dx / d, dz / d, d > 6 ? M.runSpd * 0.7 : M.walkSpd * 1.2, dt); stuckCheck(M, dt); return; }
  }
  if (M.mstate === 'return' && B.holder !== M) M.mstate = null;
  // follow: a step behind and to the side
  if (me.sit && !M.sit) {
    const b = W.benches.find(b => !b.used && Math.abs(b.y - 0.45 - me.y) < 0.8 && Math.hypot(b.x - me.x, b.z - me.z) < 2.6);
    if (b) { const dx = b.x - M.x, dz = b.z - M.z, d = Math.hypot(dx, dz); if (d < 0.6) { b.used = M; M.sit = b; M.x = b.x; M.z = b.z; M.y = b.y - 0.45; M.heading = b.ry; return; } M.move(dx / d, dz / d, M.walkSpd, dt); return; }
  }
  if (!me.sit && M.sit) standUp(M);
  if (M.sit) { M.move(0, 0, 0, dt); return; }
  const { f, l } = sideVecs(me.heading);
  const tx = me.x - f.x * 0.35 + l.x * 1.35, tz = me.z - f.z * 0.35 + l.z * 1.35;
  const dx = tx - M.x, dz = tz - M.z, d = Math.hypot(dx, dz);
  if (d > 45) { mateTeleportNear(); return; }
  if (d > 0.7) { M.dance = me.dance && d < 4; M.move(dx / d, dz / d, d > 6 ? M.runSpd : d > 2.5 ? Math.max(M.walkSpd, me.v) : M.walkSpd * 0.9, dt); stuckCheck(M, dt); }
  else {
    M.move(0, 0, 0, dt);
    const look = B.state === 'air' ? Math.atan2(B.x - M.x, B.z - M.z) : me.heading;
    M.heading += wrap(look - M.heading) * (1 - Math.exp(-3 * dt));
    if (me.dance && !M.dance) M.dance = true;
  }
  M.p.lookYaw = B.state === 'air' ? 0 : clamp(wrap(Math.atan2(B.x - M.x, B.z - M.z) - M.heading), -1, 1) * 0.6;
}
function stuckCheck(a, dt) {
  if (a.v < 0.15) { a.stuck += dt; if (a.stuck > 1.2) { a.stuck = 0; a.heading += Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1); a.v = 1; const p = { x: a.x + Math.sin(a.heading) * 0.25, z: a.z + Math.cos(a.heading) * 0.25 }; collide(p, a.r, a.y, a.step); a.x = p.x; a.z = p.z; } }
  else a.stuck = 0;
}

// ------------------------------------------------------------------ player
function updatePlayer(dt) {
  const me = G.me, k = G.keys;
  if (G.mycar) { me.x = G.mycar.x; me.z = G.mycar.z; driveCar(dt); return; }
  if (G.passed) { me.move(0, 0, 0, dt); return; }
  const f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), s = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
  const yaw = G.cam.yaw, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx;
  let dx = fx * f + rx * s, dz = fz * f + rz * s; const L = Math.hypot(dx, dz); if (L > 0) { dx /= L; dz /= L; }
  if (me.sit) { me.move(0, 0, 0, dt); if (L > 0) standUp(me); }
  else {
    if (L > 0 && me.dance) me.dance = false;
    const run = k.ShiftLeft || k.ShiftRight;
    let spd = L > 0 ? (run ? me.runSpd : me.walkSpd) : 0;
    if (G.charging) spd *= 0.4;
    me.move(dx, dz, spd, dt, G.charging ? 3 : 10);
    if (G.charging) { const { h } = aimVector(); me.heading += wrap(h - me.heading) * (1 - Math.exp(-12 * dt)); }
  }
  // the throw itself: a fast forward swing, the baby leaves the hand at the end of it
  if (G.throwAnim > 0) {
    G.throwAnim += dt;
    if (G.throwAnim > 0.16 && G.throwVel) { launchBaby(me, G.throwVel); if (G.baby.lobTo) { G.baby.lobTo = G.mate; } G.throwVel = null; }
    if (G.throwAnim > 0.5) G.throwAnim = 0;
  }
  if (G.charging) G.charge = Math.min(1, G.charge + dt / 1.1);
}

// ------------------------------------------------------------------ camera
function updateCamera(dt) {
  const C = G.cam, me = G.me;
  let tx, ty, tz, dist;
  if (G.mycar) {
    const c = G.mycar;
    if (!(C.userT > G.t - 2)) C.yaw += wrap(c.heading + Math.PI - C.yaw) * (1 - Math.exp(-2.5 * dt));
    tx = c.x; ty = 1.5 + (c.y || 0); tz = c.z; dist = 7.5 * C.zoom + Math.abs(CAR.v) * 0.05;
  } else {
    tx = me.x; ty = me.y + 1.45; tz = me.z; dist = (G.inside ? 3.0 : 4.2) * C.zoom;
    if (G.charging) { const rgt = V3(Math.cos(C.yaw), 0, -Math.sin(C.yaw)); tx += rgt.x * 0.6; tz += rgt.z * 0.6; dist *= 0.75; ty += 0.15; }
    // watch the baby fly: the camera eases toward it
    const B = G.baby;
    if (B.state === 'air' && B.thrower === me) { const k = clamp(B.air * 1.2, 0, 0.5); tx += (B.x - tx) * k; ty += (B.pos.y - ty) * k * 0.7; tz += (B.z - tz) * k; dist += Math.min(6, B.air * 3); }
  }
  C.tx = damp(C.tx, tx, 10, dt); C.ty = damp(C.ty, ty, 8, dt); C.tz = damp(C.tz, tz, 10, dt);
  C.d = damp(C.d, dist, 4, dt);
  const pitch = C.pitch;
  let cx = C.tx + Math.sin(C.yaw) * Math.cos(pitch) * C.d, cy = C.ty + Math.sin(pitch) * C.d, cz = C.tz + Math.cos(C.yaw) * Math.cos(pitch) * C.d;
  // stay out of buildings
  const N = 20; let hit = 1;
  for (let k = 1; k <= N; k++) { const t = k / N; if (blockedAt(C.tx + (cx - C.tx) * t, C.ty + (cy - C.ty) * t, C.tz + (cz - C.tz) * t)) { hit = Math.max(0.12, (k - 1.5) / N); break; } }
  cx = C.tx + (cx - C.tx) * hit; cy = C.ty + (cy - C.ty) * hit; cz = C.tz + (cz - C.tz) * hit;
  cy = Math.max(cy, groundAt(cx, cz, 99, 0) + 0.25);
  if (G.inside) { const Rm = G.inside.room; cx = clamp(cx, Rm.ox - Rm.W / 2 + 0.35, Rm.ox + Rm.W / 2 - 0.35); cz = clamp(cz, Rm.oz - Rm.D / 2 + 0.35, Rm.oz + Rm.D / 2 - 0.35); cy = clamp(cy, 0.4, Rm.H - 0.3); }
  camera.position.set(cx, cy, cz);
  if (C.shake > 0) { C.shake = Math.max(0, C.shake - dt * 2); camera.position.x += (Math.random() - 0.5) * C.shake * 0.3; camera.position.y += (Math.random() - 0.5) * C.shake * 0.3; }
  camera.lookAt(C.tx, C.ty, C.tz);
  const fovT = G.mycar ? 62 + Math.abs(CAR.v) * 0.35 : G.charging ? 55 : 60;
  if (Math.abs(camera.fov - fovT) > 0.05) { camera.fov = damp(camera.fov, fovT, 3, dt); camera.updateProjectionMatrix(); }
}

// ------------------------------------------------------------------ fx: aim arc, water spray, trampoline
const ARC_N = 60;
const arcGeo = new THREE.BufferGeometry(); arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_N * 3), 3));
const arc = new THREE.Line(arcGeo, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.25, gapSize: 0.18, transparent: true, opacity: 0.85, depthTest: true }));
arc.frustumCulled = false; arc.visible = false; scene.add(arc);
const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6fae, transparent: true, opacity: 0.8, depthWrite: false }));
ring.visible = false; scene.add(ring);
function updateArc() {
  if (!G.charging) { arc.visible = false; ring.visible = false; return; }
  const { v } = aimVector();
  const p0 = G.me.p.B.RightHand.getWorldPosition(V3()); p0.y = Math.max(p0.y, G.me.y + 1.2);
  const path = predict(p0, v, 4), pos = arcGeo.attributes.position;
  const n = Math.min(ARC_N, path.pts.length);
  for (let i = 0; i < ARC_N; i++) { const s = path.pts[Math.min(i, n - 1)] || p0; pos.setXYZ(i, s.x, s.y, s.z); }
  pos.needsUpdate = true; arcGeo.setDrawRange(0, n); arc.computeLineDistances(); arc.visible = true;
  const e = path.end; ring.position.set(e.x, groundAt(e.x, e.z, e.y, 0) + 0.03, e.z); ring.visible = true;
  $('meterFill').style.width = (G.charge * 100).toFixed(0) + '%';
}
const SPRAY_N = 160;
const sprayGeo = new THREE.BufferGeometry(); sprayGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPRAY_N * 3), 3));
const sprayMat = new THREE.PointsMaterial({ color: 0xdfefff, size: 0.09, transparent: true, opacity: 0.85, depthWrite: false });
const sprayPts = new THREE.Points(sprayGeo, sprayMat); sprayPts.frustumCulled = false; scene.add(sprayPts);
const SP = []; for (let i = 0; i < SPRAY_N; i++) SP.push({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, life: 0, jet: i < 70 });
function spray(x, y, z) { let k = 0; for (const p of SP) if (!p.jet && p.life <= 0 && k < 80) { k++; p.x = x; p.y = y; p.z = z; const a = Math.random() * 6.28, s = rnd(1, 3.5); p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = rnd(2.5, 5.5); p.life = rnd(0.6, 1.2); } }
function updateSpray(dt) {
  const pos = sprayGeo.attributes.position;
  SP.forEach((p, i) => {
    if (p.jet && p.life <= 0) { const a = Math.random() * 6.28; p.x = Math.cos(a) * 0.15; p.z = Math.sin(a) * 0.15; p.y = CURB + 2.6; p.vx = Math.cos(a) * rnd(0.6, 1.2); p.vz = Math.sin(a) * rnd(0.6, 1.2); p.vy = rnd(2.2, 3.2); p.life = rnd(0.6, 1.0); }
    if (p.life > 0) { p.life -= dt; p.vy -= GRAV * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < CURB + 0.38) { p.life = 0; } }
    pos.setXYZ(i, p.x, p.life > 0 ? p.y : -99, p.z);
  });
  pos.needsUpdate = true;
  if (W.trampSquash > 0) { W.trampSquash = Math.max(0, W.trampSquash - dt * 4); W.trampMat.position.y = W.trampoline.h - 0.04 - Math.sin(W.trampSquash * Math.PI) * 0.18; }
  if (W.water?.material.normalMap) W.water.material.normalMap.offset.set(G.t * 0.02, G.t * 0.013);
}

// ------------------------------------------------------------------ HUD
function pop(big, small = '', cls = '') {
  const d = document.createElement('div'); d.className = 'pop ' + cls; d.innerHTML = `${big}<small>${small}</small>`;
  const box = $('popups'); while (box.children.length > 1) box.firstChild.remove(); box.appendChild(d); setTimeout(() => d.remove(), 2300);
}
function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; const b = $('toasts'); while (b.children.length > 2) b.firstChild.remove(); b.appendChild(d); setTimeout(() => d.remove(), 3700); }
let radioT = null;
function showRadio() { const S = RADIO.station; $('hRadio').textContent = `📻 ${S.name} — ${S.tag}`; $('hRadio').classList.add('on'); clearTimeout(radioT); radioT = setTimeout(() => $('hRadio').classList.remove('on'), 4000); }
function updateHUD() {
  $('hScore').textContent = G.score.toLocaleString(); $('hBest').textContent = G.best.toFixed(1) + ' m'; $('hThrows').textContent = G.throws;
}
let hudT = 0;
function hudTick(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 0.15;
  const B = G.baby, me = G.me;
  const h = G.hour % 24, hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  $('hClock').textContent = `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
  $('hDay').textContent = `DAY ${G.day || 1} · ${DAYS[((G.day || 1) - 1) % 7]}`;
  $('mFill').style.width = B.mood.toFixed(0) + '%';
  $('mFace').textContent = B.cry > 0 ? '😭' : B.state === 'air' ? '🤩' : B.mood > 70 ? '😄' : B.mood > 40 ? '🙂' : '😟';
  $('mState').textContent = B.state === 'splat' ? 'SPLAT! flat as a pancake' : B.state === 'crib' ? 'sleeping in the crib' : B.inCar ? 'in the car seat' : B.state === 'air' ? 'FLYING' : B.state === 'water' ? 'splashing in the fountain' : B.state === 'ground' ? (B.lieT > 0 ? 'on the ground' : 'crawling around') : B.holder === me ? 'in your arms' : B.holder === G.mate ? `with ${SET.who === 'mom' ? 'Dad' : 'Mom'}` : 'with a stranger';
  // context prompt
  let p = '';
  if (G.mycar) p = Math.abs(CAR.v) < 3 ? 'E — get out' : '';
  else if (me.sit) p = 'E — get up';
  else if (!me.holding && B.state !== 'held' && B.state !== 'air' && Math.hypot(B.x - me.x, B.z - me.z) < 1.7 && Math.abs(B.pos.y - me.y) < 1.6) p = 'E — pick up the baby';
  else if (!me.holding && B.holder === G.mate && G.mate.dist(me) < 2.2) p = `E — take the baby · Q — "throw it to me!"`;
  else if (!me.holding && B.holder === G.mate) p = 'Q — ask your partner to throw you the baby';
  else if (lifePrompt()) p = lifePrompt();
  else if (!G.inside && !G.roof && nearestCar(3.4)) p = 'E — get in the car';
  else if (W.benches.some(b => !b.used && Math.abs(b.y - 0.45 - me.y) < 0.8 && Math.hypot(b.x - me.x, b.z - me.z) < 1.6)) p = 'E — sit on the bench';
  else if (me.holding && B.cry > 0) p = 'hold C — cuddle the baby';
  else if (me.holding && B.hunger < 30) p = G.inv.formula ? 'B — give the baby a bottle' : 'The baby is hungry: buy formula (PHARMACY / BABY WORLD)';
  else if (me.holding && B.diaper < 25) p = G.inv.diapers ? 'N — change the diaper' : 'Stinky! Buy diapers (PHARMACY / BABY WORLD)';
  else if (nearNPC(1.8)) p = 'E — talk';
  $('prompt').textContent = p; $('prompt').classList.toggle('on', !!p);
}
// the minimap: roads, park, you, your partner, the baby, cars
const mapC = $('map'), mapG = mapC.getContext('2d');
let mapBG = null;
function drawMapBG() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), s = 512 / 260, o = 256;
  g.fillStyle = '#3a3f45'; g.fillRect(0, 0, 512, 512);
  g.fillStyle = '#7d8187';
  for (const bx of BLOCKS) for (const bz of BLOCKS) g.fillRect(o + (bx - 30) * s, o + (bz - 30) * s, 60 * s, 60 * s);
  g.fillRect(0, 0, 512, o - 118 * s); g.fillRect(0, o + 118 * s, 512, 512); g.fillRect(0, 0, o - 118 * s, 512); g.fillRect(o + 118 * s, 0, 512, 512);
  g.fillStyle = '#4f8a45'; g.fillRect(o - PARK * s, o - PARK * s, PARK * 2 * s, PARK * 2 * s);
  g.fillStyle = '#5fa5c8'; g.beginPath(); g.arc(o, o, W.fountain.r * s, 0, 7); g.fill();
  g.fillStyle = '#5c5f63';
  for (const sd of W.solids) if (sd.kind === 'building') g.fillRect(o + sd.x0 * s, o + sd.z0 * s, (sd.x1 - sd.x0) * s, (sd.z1 - sd.z0) * s);
  mapBG = c;
}
function drawMap() {
  if (G.inside) { const g = mapG; g.fillStyle = '#2a2622'; g.fillRect(0, 0, 220, 220); g.fillStyle = '#fff'; g.font = '800 15px -apple-system'; g.textAlign = 'center'; g.fillText(G.inside.def.floor ? 'FLOOR ' + G.inside.def.floor : 'INSIDE', 110, 96); g.fillStyle = '#ffd36f'; g.fillText(G.inside.def.name, 110, 120); return; }
  if (!mapBG) drawMapBG();
  const g = mapG, S = 220, s = 512 / 260, me = G.me, zoom = G.mycar ? 1.4 : 2.4;
  g.save(); g.clearRect(0, 0, S, S);
  g.translate(S / 2, S / 2); g.rotate(G.cam.yaw - Math.PI); g.scale(zoom / s, zoom / s);
  g.translate(-(256 + me.x * s), -(256 + me.z * s));
  g.drawImage(mapBG, 0, 0);
  const dot = (x, z, col, r) => { g.fillStyle = col; g.beginPath(); g.arc(256 + x * s, 256 + z * s, r * s / zoom, 0, 7); g.fill(); };
  for (const c of G.cars) dot(c.x, c.z, c === G.mycar ? '#ffd36f' : c.traffic ? '#c9ccd0' : '#9a9da0', 2.2);
  if (!G.mate.inCar) dot(G.mate.x, G.mate.z, '#6fe3ff', 4);
  if (!G.baby.inCar) dot(G.baby.x, G.baby.z, '#ff6fae', G.baby.state === 'air' ? 5 : 4);
  for (const d of W.doors) if (Math.abs(d.x - me.x) < 70 && Math.abs(d.z - me.z) < 70) { const def = SHOP_DEFS[d.name]; dot(d.x, d.z, d.name === 'HOME' ? '#5fe08a' : def?.kind === 'restaurant' ? '#ff9f43' : '#e8e8e8', d.name === 'HOME' ? 4.5 : 2.6); }
  for (const c of W.carts) dot(c.x, c.z, '#ff9f43', 2.6);
  g.restore();
  // you: an arrow in the middle
  g.save(); g.translate(S / 2, S / 2); g.rotate(-(me.heading - G.cam.yaw) + Math.PI + (G.mycar ? -(G.mycar.heading - me.heading) : 0));
  g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke();
  g.restore();
}

// ------------------------------------------------------------------ people LOD + separation
const frustum = new THREE.Frustum(), projM = new THREE.Matrix4(), sph = new THREE.Sphere();
function updatePeople(dt) {
  projM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(projM);
  const cx = camera.position.x, cz = camera.position.z;
  G.frame++;
  for (let i = 0; i < G.npcs.length; i++) {
    const a = G.npcs[i];
    if (a.shopT > 0) { a.shopT -= dt; if (a.shopT <= 0) { a.off = false; a.shopCool = G.t + 40; a.heading += Math.PI; } }
    if (a.off) continue;
    if (a.role === 'walker' && !a.task && !(a.shopCool > G.t) && Math.random() < dt * 0.25) { const door = W.doors.find(q => q.name !== 'HOME' && Math.abs(q.x - a.x) < 1.3 && Math.abs(q.z - a.z) < 1.3); if (door) { a.shopT = rnd(6, 16); a.off = true; a.p.obj.visible = false; if (Math.hypot(a.x - G.me.x, a.z - G.me.z) < 16) AU.play(pick(['door_open_0', 'door_open_1']), { vol: 0.35, at: V3(a.x, 1.2, a.z) }); continue; } }
    const d = Math.hypot(a.x - cx, a.z - cz);
    a.audible = d < 9;
    // brains run for everyone (cheap), at a lower rate far away
    const every = d < 40 ? 1 : d < 90 ? 2 : 4;
    a.acc += dt;
    if ((G.frame + i) % every !== 0) continue;
    const adt = a.acc; a.acc = 0;
    npcBrain(a, adt);
    if (a.joinDance > 0) { a.joinDance -= adt; if (a.joinDance <= 0 || !G.me.dance) { a.joinDance = 0; a.dance = a.role === 'dancer'; } }
    sph.center.set(a.x, a.y + 0.9, a.z); sph.radius = 1.2;
    const vis = d < 150 && frustum.intersectsSphere(sph);
    a.p.obj.visible = vis;
    if (!vis) continue;
    const sh = d < 34;
    if (sh !== a.shadow) { a.shadow = sh; for (const m of Object.values(a.p.meshes)) m.castShadow = sh && !/Eye|Teeth|Tongue|Glasses/.test(m.name); }
    const det = d < 28;
    if (det !== a.detail) { a.detail = det; for (const m of Object.values(a.p.meshes)) if (/Eye|Teeth|Tongue/.test(m.name)) m.userData.lodHide = !det, m.visible = det && m.userData.lodOK !== false; }
    a.sync(adt);
  }
  // cars: hidden far away, shadows only close by
  for (const c of G.cars) {
    const d = Math.hypot(c.x - cx, c.z - cz);
    sph.center.set(c.x, 1, c.z); sph.radius = 3.2;
    c.g.visible = d < 120 && (c === G.mycar || frustum.intersectsSphere(sph));
    const sh = d < 42;
    if (sh !== c.shadow) { c.shadow = sh; for (const m of c.big) m.castShadow = sh; }
  }
  // simple separation between the people near you
  const near = [G.me, G.mate, ...G.npcs.filter(a => !a.off && !a.sit && Math.abs(a.x - G.me.x) < 25 && Math.abs(a.z - G.me.z) < 25), ...(G.inside ? (G.roomPeople || []).filter(a => a.p.obj.visible && !a.sit) : [])];
  for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
    const a = near[i], b = near[j]; if (a.inCar || b.inCar || a.sit || b.sit || a.ghost > G.t || b.ghost > G.t) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz, min = 0.5;
    if (d2 < min * min && d2 > 1e-6) { const d = Math.sqrt(d2), k = (min - d) / d * 0.5; const wa = a === G.me ? 0.2 : 1, wb = b === G.me ? 0.2 : 1; if (Math.abs(a.y - b.y) > 1) continue; for (const [q, w] of [[a, -wa], [b, wb]]) { const t = { x: q.x + dx * k * w, z: q.z + dz * k * w }; collide(t, q.r, q.y, q.step); q.x = t.x; q.z = t.z; } }
  }
}

// ------------------------------------------------------------------ night lights: a pool of real lights moved to the lamps near you
const LAMP_POOL = [];
function makeLampPool() {
  for (let i = 0; i < 8; i++) { const L = new THREE.PointLight(0xffc98a, 0, 20, 1.6); L.position.set(0, -50, 0); scene.add(L); LAMP_POOL.push(L); }
}
let lampT = 0, lastNight = -1;
function updateLamps(dt) {
  const n = sky.night;
  lampT -= dt;
  if (lampT < 0) {
    lampT = 0.4;
    const px = G.me.x, pz = G.me.z;
    const near = W.lamps.map(l => [l, (l.x - px) ** 2 + (l.z - pz) ** 2]).sort((a, b) => a[1] - b[1]).slice(0, LAMP_POOL.length);
    near.forEach(([l], i) => LAMP_POOL[i].position.set(l.x, l.y - 0.3, l.z));
  }
  const on = n > 0.35 ? Math.min(1, (n - 0.35) * 4) : 0;
  if (G.inside) { const Ls = G.inside.room.lights; LAMP_POOL.forEach((L, i) => { if (Ls[i]) { L.position.set(...Ls[i]); L.intensity = 16; } else L.intensity = 0; }); lampT = 0; return; }
  for (const L of LAMP_POOL) L.intensity = on * 38;
  if (Math.abs(on - lastNight) > 0.05) {
    lastNight = on;
    for (const c of G.cars) for (const m of c.g.userData.lamps || []) if (m && m.emissiveIntensity !== undefined) m.emissiveIntensity = on > 0 ? 2.5 : 0.15;
  }
}

// ------------------------------------------------------------------ ambience and car sounds
let passT = 0;
function updateAudio(dt) {
  if (!AU.AUDIO.ready) return;
  AU.setListener(camera);
  const n = sky.night;
  AU.loop('birds', 'amb_birds_day', 0.25 * (1 - n));
  AU.loop('crickets', 'amb_crickets', inPark(G.me.x, G.me.z) ? 0.3 * n : 0.08 * n);
  AU.loop('traffic', 'amb_traffic', inPark(G.me.x, G.me.z) ? 0.14 : 0.3);
  AU.loop('kids', 'kids_play', inPark(G.me.x, G.me.z) ? 0.18 * (1 - n) : 0);
  // engines of the nearest few cars; a pass-by whoosh when one goes past close
  const cx = camera.position.x, cz = camera.position.z;
  const tr = G.cars.filter(c => c.traffic).map(c => [c, Math.hypot(c.x - cx, c.z - cz)]).sort((a, b) => a[1] - b[1]);
  tr.forEach(([c, d], i) => { c.audible = d < 40; AU.engine(c.id, V3(c.x, 0.6, c.z), c.v, i < 3 && d < 40); });
  passT -= dt;
  for (const [c, d] of tr.slice(0, 2)) if (d < 7 && c.v > 7 && passT < 0) { passT = 2.5; AU.play('carPass', { vol: 0.5, at: V3(c.x, 0.8, c.z) }); }
  const mus = G.npcs.find(a => a.musician && !a.off);
  if (mus) AU.loop('busker', 'm_strum', 0.55, { at: V3(mus.x, 1.2, mus.z), bus: 'sfx', ref: 3 });
  updateLifeAudio(dt);
  RADIO.update();
}
function whoosh(speed) {
  const A = AU.AUDIO; if (!A.ready) return;
  const c = A.ctx, t = c.currentTime, n = c.createBufferSource(), len = c.sampleRate * 0.6, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  n.buffer = b;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(1600 + speed * 60, t + 0.18); f.frequency.exponentialRampToValueAtTime(500, t + 0.5);
  const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(clamp(speed / 30, 0.15, 0.6), t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
  n.connect(f); f.connect(g); g.connect(A.sfx); n.start(t); n.stop(t + 0.6);
}

// ================================================================== LIFE: needs, shops, interiors, talking, pigeons
// Your needs (health, hunger, thirst, energy, cash) and the baby's (happiness = mood, hunger, diaper) tick down in real
// time; food carts, restaurants, shops, the bank and your home fill them back up. Doors on the shop fronts lead into
// interiors built far off the map; the street fades in and out as you go through.
const babyAt = () => G.baby.pos.clone();
const F_ = (n, p, fx) => ({ n, p, ...fx });
const SHOP_DEFS = {
  'CAFÉ LUNA': { kind: 'restaurant', bg: '#2b4a3a', fg: '#f2e6c8', wall: '#d9cbb0', seed: 4, items: [F_('Latte', 4, { thirst: 30, energy: 18, drink: 1 }), F_('Croissant', 3, { hunger: 18 }), F_('Club sandwich', 7, { hunger: 45 }), F_('Orange juice', 3, { thirst: 40, drink: 1 }), F_('Work a shift (4 h)', 0, { work: 4 })] },
  'PIZZA 24/7': { kind: 'restaurant', bg: '#a3221a', fg: '#fff4d0', wall: '#e3d2b8', seed: 5, items: [F_('Pizza slice', 3, { hunger: 25 }), F_('Whole pizza', 12, { hunger: 70 }), F_('Garlic bread', 4, { hunger: 18 }), F_('Soda', 2, { thirst: 30, energy: 5, drink: 1 }), F_('Work a shift (4 h)', 0, { work: 4 })] },
  'NOODLE BAR': { kind: 'restaurant', bg: '#8a1c2c', fg: '#ffe0a0', wall: '#d8c2a8', seed: 6, items: [F_('Ramen', 11, { hunger: 60, thirst: 12 }), F_('Dumplings', 6, { hunger: 30 }), F_('Green tea', 2, { thirst: 35, energy: 6, drink: 1 })] },
  'DONUTS': { kind: 'restaurant', bg: '#e07a2a', fg: '#fff6e8', wall: '#f0dcc8', seed: 7, items: [F_('Glazed donut', 2, { hunger: 12, energy: 10 }), F_('Box of six', 9, { hunger: 42, energy: 15 }), F_('Coffee', 3, { thirst: 22, energy: 28, drink: 1 })] },
  'FRESH DELI': { kind: 'restaurant', bg: '#2f6b2f', fg: '#fff8e0', wall: '#dfe0c8', seed: 8, items: [F_('Big sub', 8, { hunger: 50 }), F_('Salad bowl', 7, { hunger: 35, hp: 6 }), F_('Bottled water', 1, { thirst: 45, drink: 1 }), F_('Work a shift (4 h)', 0, { work: 4 })] },
  'PHARMACY': { kind: 'store', bg: '#1f5f9a', fg: '#ffffff', wall: '#e6ecee', seed: 9, items: [F_('Bandages', 6, { hp: 25 }), F_('Painkillers', 8, { hp: 40 }), F_('Diapers (5)', 12, { diapers: 5 }), F_('Baby formula (3)', 10, { formula: 3 })] },
  'BABY WORLD': { kind: 'store', bg: '#d86aa0', fg: '#ffffff', wall: '#f6dce8', seed: 10, items: [F_('Diapers (5)', 10, { diapers: 5 }), F_('Baby formula (3)', 9, { formula: 3 }), F_('Teddy bear', 15, { babyMood: 45 }), F_('Pacifier', 4, { babyMood: 20, calm: 1 })] },
  'LAUNDROMAT': { kind: 'store', bg: '#3a3f8a', fg: '#e8f0ff', wall: '#dde4f0', seed: 11, items: [F_('Wash & dry', 5, { energy: 12, hygiene: 20 }), F_('Vending snack', 2, { hunger: 10 }), F_('Soda', 2, { thirst: 30, drink: 1 })] },
  'BOOKS & CO': { kind: 'store', bg: '#5a3a24', fg: '#f3e2c0', wall: '#e2d2b8', seed: 12, items: [F_('Parenting book', 14, { book: 1 }), F_('Comic', 5, { energy: 10 }), F_('Coffee', 3, { thirst: 22, energy: 28, drink: 1 }), F_('Work a shift (4 h)', 0, { work: 4 })] },
  'FLOWERS': { kind: 'store', bg: '#6a2f6a', fg: '#fff0fa', wall: '#f0e0ec', seed: 13, items: [F_('Rose for your partner', 4, { love: 1 }), F_('Big bouquet', 12, { love: 2 })] },
  'GYM': { kind: 'gym', bg: '#1c1c1e', fg: '#f5d33a', wall: '#cfd2d6', seed: 14, items: [F_('Protein shake', 5, { hunger: 20, thirst: 20, drink: 1 }), F_('Water', 1, { thirst: 45, drink: 1 }), F_('Day pass workout', 0, { workout: 1 })] },
  'BANK': { kind: 'bank', bg: '#20324a', fg: '#e6d9a8', wall: '#e8e2d2', seed: 15, items: [F_('Withdraw $20', 0, { withdraw: 20 }), F_('Withdraw $50', 0, { withdraw: 50 }), F_('Withdraw $100', 0, { withdraw: 100 })] },
  'MEGA MART': { kind: 'mall', bg: '#c8202a', fg: '#ffffff', wall: '#e9e6df', seed: 17, items: [F_('Groceries (3 meals)', 18, { food: 3 }), F_('Energy drink', 3, { thirst: 20, energy: 40, drink: 1 }), F_('Running shoes', 45, { shoes: 1 }), F_('Fresh outfit', 30, { hygiene: 35 }), F_('Diapers (5)', 9, { diapers: 5 }), F_('Work a shift (4 h)', 0, { work: 4 })] },
  'HOME': { kind: 'home', bg: '#333', fg: '#fff', wall: '#e8ddd0', seed: 16, items: [] },
};
// upper floors: every building has a lift. Which of these it stops at depends on the building.
const FLOOR_DEFS = {
  'OFFICES': { kind: 'office', wall: '#dfe3e6', seed: 31, items: [], blurb: 'work, better pay' },
  'ARCADE': { kind: 'arcade', bg: '#3a1060', fg: '#ff9fe0', wall: '#2c2140', seed: 32, items: [F_('Nachos', 5, { hunger: 28 }), F_('Slushie', 3, { thirst: 35, energy: 10, drink: 1 })], blurb: 'games for $1' },
  'HOTEL ROOM': { kind: 'hotel', wall: '#d9cdbb', seed: 33, items: [], blurb: 'bed, shower' },
  'CINEMA': { kind: 'cinema', bg: '#5a1018', fg: '#ffe2a8', wall: '#3a1a20', seed: 34, items: [F_('Popcorn', 6, { hunger: 25 }), F_('Soda', 3, { thirst: 35, drink: 1 })], blurb: 'movies' },
  'PLAY ZONE': { kind: 'play', wall: '#cfe6ee', seed: 35, items: [], blurb: 'ball pit for babies' },
};
function floorsOf(b) {
  if (b.floors) return b.floors;
  const r = rng(b.seed * 31 + 7), names = Object.keys(FLOOR_DEFS).sort(() => r() - 0.5), n = Math.min(4, b.levels - 1), lv = new Set();
  while (lv.size < n) lv.add(2 + Math.floor(r() * (b.levels - 1)));
  return (b.floors = [...lv].sort((x, y) => x - y).map((level, i) => ({ level, name: names[i] })));
}
const CARTS = { hotdog: F_('Hot dog', 4, { hunger: 35 }), icecream: F_('Ice cream', 3, { hunger: 8, thirst: 10, babyMood: 25 }), coffee: F_('Coffee', 3, { thirst: 20, energy: 30, drink: 1 }), drink: F_('Drink of water', 0, { thirst: 40, drink: 1 }) };

function initLife() {
  if (G.st) return;
  const L = SET.life || {};   // your life carries on where you left it
  G.st = Object.assign({ hp: 100, hunger: 82, thirst: 78, energy: 100, bladder: 88, hygiene: 90, cash: 60, bank: 500, fit: 0 }, L.st);
  G.day = L.day || 1; G.textT = 25; G.book = !!L.book; G.shoes = !!L.shoes;
  G.inv = Object.assign({ formula: 2, diapers: 2, food: 1 }, L.inv);
  const B = G.baby; B.hunger = 75; B.diaper = 85;
  // your apartment: the shop door nearest the park's north gate becomes HOME
  let best = null, bd = 1e9;
  for (const d of W.doors) { const k = Math.hypot(d.x, d.z - 34) + 12 * W.solids.filter(s => s.kind !== 'sidewalk' && s.kind !== 'building' && s.top - s.y0 > 0.3 && s.y0 < 2 && Math.abs((s.x0 + s.x1) / 2 - d.x - d.nx * 2.5) < (d.nx ? 3.2 : 2.6) && Math.abs((s.z0 + s.z1) / 2 - d.z - d.nz * 2.5) < (d.nz ? 3.2 : 2.6)).length; if (k < bd) { bd = k; best = d; } }
  if (best) {
    best.name = 'HOME'; G.home = best;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 0.95), new THREE.MeshStandardMaterial({ map: labelTexture(['HOME'], '#e9e2d4', '#2c3a2e', 512, 80, 'bold 60px Helvetica'), roughness: 0.6 }));
    const g = sign.position; sign.rotation.y = Math.atan2(best.nx, best.nz); g.set(best.x - best.nx * 0.5 - best.nz * 1.76, 4.22, best.z - best.nz * 0.5 + best.nx * 1.76); scene.add(sign);
  }
  makePigeons();
}
// ---- needs
let warnT = 0, lifeHudT = 0;
function updateStats(dt) {
  const S = G.st, me = G.me, B = G.baby; if (!S) return;
  if (me.actT > 0) { me.actT -= dt; if (me.actT <= 0) me.act = null; }
  const running = !G.mycar && !me.sit && me.v > me.walkSpd * 1.3;
  S.hunger = clamp(S.hunger - dt * (0.12 + (running ? 0.12 : 0)), 0, 100);
  S.thirst = clamp(S.thirst - dt * (0.17 + (running ? 0.2 : 0)), 0, 100);
  if (running) S.energy -= dt * 3.2; else S.energy += dt * (me.sit || G.mycar ? 5 : me.v < 0.2 ? 1.6 : 0.6);
  S.energy = clamp(S.energy, 0, 100);
  S.bladder = clamp(S.bladder - dt * 0.07, 0, 100);
  S.hygiene = clamp(S.hygiene - dt * (0.03 + (running ? 0.07 : 0)), 0, 100);
  if (S.bladder <= 0) accident();
  normalLife(dt);
  if (S.energy < 3) G.tired = true; else if (S.energy > 18) G.tired = false;
  me.runSpd = G.tired ? me.walkSpd * 1.15 : 5.4 * (1 + S.fit * 0.03 + (G.shoes ? 0.12 : 0));
  if (G.tired && running && Math.random() < dt * 0.8) AU.play('pant', { vol: 0.35, at: V3(me.x, 1.5, me.z), bus: 'voice' });
  if (S.hunger <= 0 || S.thirst <= 0) S.hp -= dt * 0.7;
  else if (S.hunger > 40 && S.thirst > 40) S.hp += dt * 0.35;
  S.hp = clamp(S.hp, 0, 100);
  if (S.hp <= 0 && !G.passed) passOut();
  // the baby
  if (B.state !== 'crib') { B.hunger = clamp(B.hunger - dt * (G.book ? 0.11 : 0.15), 0, 100); B.diaper = clamp(B.diaper - dt * 0.1, 0, 100); }
  if (B.hunger < 22) { B.mood -= dt * 1.4; if (Math.random() < dt * 0.06 && B.cry <= 0) B.cry = 2; }
  if (B.diaper < 18) B.mood -= dt * 1.0;
  warnT -= dt;
  if (warnT < 0) {
    warnT = 25;
    if (S.hunger < 15) toast("You're starving — grab food (carts in the park, restaurants)");
    else if (S.thirst < 15) toast("You're thirsty — drinking fountain in the park, or buy a drink");
    else if (B.hunger < 22) toast('The baby is hungry! B = bottle');
    else if (B.diaper < 18) toast('Phew… diaper time! N = change it');
    else if (S.energy < 10) toast("You're exhausted — sit down or sleep at HOME");
    else if (S.bladder < 15) toast('You REALLY need the bathroom — HOME or any restaurant restroom');
    else if (S.hygiene < 20) toast('You smell… people are noticing. Shower at HOME');
    else warnT = 6;
  }
  lifeHudT -= dt; if (lifeHudT < 0) { lifeHudT = 0.2; lifeHud(); }
}
function setBar(id, v) { const el = $(id); el.style.width = v.toFixed(0) + '%'; el.classList.toggle('low', v < 25); }
function lifeHud() {
  const S = G.st, B = G.baby;
  setBar('bHp', S.hp); setBar('bHunger', S.hunger); setBar('bThirst', S.thirst); setBar('bEnergy', S.energy); setBar('bBladder', S.bladder); setBar('bHygiene', S.hygiene);
  setBar('bbHunger', B.hunger); setBar('bbDiaper', B.diaper);
  $('hCash').textContent = '$' + S.cash.toFixed(0);
  $('inv').textContent = `🍼 ${G.inv.formula}  ·  🧷 ${G.inv.diapers}  ·  🥕 ${G.inv.food}`;
}
function hurtPlayer(n, why) {
  const S = G.st; if (!S || G.passed) return;
  S.hp = clamp(S.hp - n, 0, 100); G.cam.shake = Math.min(1, 0.3 + n / 30);
  $('dmg').classList.remove('on'); void $('dmg').offsetWidth; $('dmg').classList.add('on');
  if (why) toast(why);
}
function passOut() {
  G.passed = true;
  const S = G.st, me = G.me;
  $('passed').classList.add('on');
  voice(me, 'hurt'); AU.play('fall', { vol: 0.8, at: V3(me.x, 0.5, me.z) });
  if (G.mycar) exitCar();
  if (G.charging) { G.charging = false; G.charge = 0; }
  setTimeout(() => {
    if (G.inside) leaveInterior(true);
    leaveRoof(); G.mate.y = 0.15;
    me.x = -6; me.z = 21; me.y = groundAt(me.x, me.z, 1, 0.5); for (const a of [me, G.mate]) if (a.sit) { a.sit.used = null; a.sit = null; }
    G.mate.x = -7.2; G.mate.z = 22;
    if (G.baby.state !== 'held') G.baby.setHolder(G.mate);
    const bill = Math.min(S.cash, 35); S.cash -= bill;
    S.hp = 60; S.hunger = Math.max(S.hunger, 45); S.thirst = Math.max(S.thirst, 45); S.energy = 70;
    G.passed = false; $('passed').classList.remove('on');
    toast(`You woke up on a park bench. Paramedics charged $${bill}.`);
  }, 3600);
}
// ---- buying / using things
function applyItem(it, where) {
  const S = G.st, B = G.baby, me = G.me;
  if (it.work) { workShift(it.work, where); return true; }
  if (it.withdraw) { if (S.bank < it.withdraw) { toast('Insufficient funds'); return false; } S.bank -= it.withdraw; S.cash += it.withdraw; AU.play('coins', { vol: 0.7 }); toast(`Withdrew $${it.withdraw}. Account: $${S.bank}`); return true; }
  if (it.p > S.cash) { toast(`Not enough cash ($${it.p.toFixed(2)}). The BANK has an ATM.`); AU.play('ui/no', { vol: 0.4 }); return false; }
  S.cash -= it.p;
  if (it.p > 0) AU.play('cash_register', { vol: 0.55 });
  if (it.hunger) S.hunger = clamp(S.hunger + it.hunger, 0, 100);
  if (it.thirst) S.thirst = clamp(S.thirst + it.thirst, 0, 100);
  if (it.energy) S.energy = clamp(S.energy + it.energy, 0, 100);
  if (it.thirst) S.bladder = clamp(S.bladder - it.thirst * 0.4, 0, 100);
  if (it.hygiene) S.hygiene = clamp(S.hygiene + it.hygiene, 0, 100);
  if (it.hp) S.hp = clamp(S.hp + it.hp, 0, 100);
  if (it.diapers) G.inv.diapers += it.diapers;
  if (it.formula) G.inv.formula += it.formula;
  if (it.food) G.inv.food += it.food;
  if (it.shoes) { G.shoes = true; toast('New shoes! You run faster.'); }
  if (it.babyMood) { B.mood = clamp(B.mood + it.babyMood, 0, 100); if (it.calm) B.cry = 0; AU.play('babyLaugh', { vol: 0.7, at: babyAt(), bus: 'voice' }); }
  if (it.book) { G.book = true; toast('You read the book. The baby gets hungry a little slower now.'); }
  if (it.love) { G.love = (G.love || 0) + it.love; bubble(G.mate, pick(['Aww, for me?!', 'You remembered!', 'I love you ♥'])); voice(G.mate, 'laugh'); }
  if (it.workout) { S.energy = clamp(S.energy - 30, 0, 100); S.fit = Math.min(5, S.fit + 1); toast(`Workout done! Fitness ${S.fit}/5 — you run a bit faster`); voice(me, 'pant'); }
  if (it.hunger && !it.drink) { me.act = 'Consume'; me.actT = 2.6; for (let i = 0; i < 4; i++) setTimeout(() => AU.play('crunch', { vol: 0.35, at: V3(me.x, 1.5, me.z), rate: 1.1 }), 300 + i * 520); }
  else if (it.drink || it.thirst) { me.act = 'Consume'; me.actT = 2.0; AU.play('slurp', { vol: 0.6, at: V3(me.x, 1.5, me.z) }); setTimeout(() => AU.play('slurp', { vol: 0.5, at: V3(me.x, 1.5, me.z) }), 700); }
  if (it.p > 0 && where !== 'cart') toast(`Bought ${it.n}`);
  return true;
}
function buyItem(i) {
  if (G.state !== 'play') return;
  if (atLift()) { pickFloor(i); return; }
  if (!G.inside) return;
  const R = G.inside.room, def = G.inside.def; if (!R.spots.counter) return;
  if (Math.hypot(G.me.x - R.spots.counter.x, G.me.z - R.spots.counter.z) > 2.6) return;
  const it = def.items[i]; if (!it) return;
  if (applyItem(it, 'shop') && G.staff) { G.staff.act = 'Interact'; G.staff.actT = 1.4; bubble(G.staff, pick(['Here you go!', 'Enjoy!', 'Have a nice day!', 'Anything else?', 'Thank you!'])); voice(G.staff, 'hello'); }
}
function feedBaby() {
  const B = G.baby, me = G.me; if (G.state !== 'play' || B.holder !== me) return;
  if (!G.inv.formula) { toast('No formula left — buy some at BABY WORLD or the PHARMACY'); return; }
  if (B.hunger > 92) { toast('The baby is full'); return; }
  G.inv.formula--; B.hunger = clamp(B.hunger + 65, 0, 100); B.mood = clamp(B.mood + 12, 0, 100); B.cry = 0;
  AU.play('slurp', { vol: 0.5, at: babyAt(), rate: 1.4 }); setTimeout(() => AU.play('babyCoo', { vol: 0.6, at: babyAt(), bus: 'voice' }), 1200);
  toast('Bottle time 🍼  glug glug…');
}
function changeDiaper(free) {
  const B = G.baby, me = G.me; if (G.state !== 'play' || B.holder !== me) return;
  if (!free && !G.inv.diapers) { toast('No diapers left — buy some at BABY WORLD or the PHARMACY'); return; }
  if (!free) G.inv.diapers--;
  B.diaper = 100; B.mood = clamp(B.mood + 10, 0, 100);
  me.act = 'Interact'; me.actT = 1.8; AU.play('page', { vol: 0.6, at: babyAt() }); setTimeout(() => AU.play('page', { vol: 0.5, at: babyAt(), rate: 0.8 }), 600);
  setTimeout(() => AU.play('babyLaugh', { vol: 0.6, at: babyAt(), bus: 'voice' }), 1300);
  toast('Fresh diaper ✔');
}
// ---- what E does in the life layer (true = handled)
function nearDoor() { if (G.inside || G.roof) return null; let b = null, bd = 2.0; for (const d of W.doors) { const k = Math.hypot(d.x - G.me.x, d.z - G.me.z); if (k < bd) { bd = k; b = d; } } return b; }
function nearCart() { if (G.inside || G.roof) return null; return W.carts.find(c => Math.hypot(c.front.x - G.me.x, c.front.z - G.me.z) < 1.6) || null; }
function nearSpot(name, r = 1.6) { const S = G.inside?.room.spots[name]; return S && Math.abs((S.y || 0) - G.me.y) < 1 && Math.hypot(S.x - G.me.x, S.z - G.me.z) < r ? S : null; }
function interactLife() {
  const me = G.me, B = G.baby;
  if (G.inside) {
    const R = G.inside.room;
    if (atLift()) { toast('Pick a floor: press its number'); return true; }
    if (Math.hypot(R.door.x - me.x, R.door.z - me.z) < 1.6) { leaveInterior(); return true; }
    if (useFloorSpot()) return true;
    if (nearSpot('atm')) { applyItem({ withdraw: 100 }); return true; }
    if (nearSpot('treadmill', 1.4)) { applyItem({ n: 'Workout', p: 0, workout: 1 }); return true; }
    if (nearSpot('crib')) {
      if (B.holder === me) { B.drop(); B.state = 'crib'; B.p.held = false; toast('The baby is sleeping in the crib 💤'); AU.play('babyCoo', { vol: 0.4, at: babyAt(), bus: 'voice' }); return true; }
      if (B.state === 'crib' && !me.holding) { B.setHolder(me); return true; }
    }
    if (nearSpot('change') && B.holder === me) { changeDiaper(true); return true; }
    if (nearSpot('stove', 1.0) && G.inv.food) { cook(); return true; }
    if (nearSpot('fridge')) { if ((G.fridgeT || 0) > G.t) { toast('The fridge is empty for now — try again later'); return true; } G.fridgeT = G.t + 90; AU.play('door_open_0', { vol: 0.5 }); applyItem({ n: 'Leftovers', p: 0, hunger: 35, thirst: 20 }); toast('Leftovers from the fridge'); return true; }
    if (nearSpot('bed', 1.8)) { sleep(); return true; }
    if (nearSpot('toilet', 1.3) || nearSpot('restroom', 1.4)) { useToilet(); return true; }
    if (nearSpot('shower', 1.3)) { takeShower(); return true; }
    if (nearSpot('tv', 2.4)) { G.tv = !G.tv; toast(G.tv ? 'TV on' : 'TV off'); return true; }
    return false;
  }
  if (atLift()) { toast('Pick a floor: press its number'); return true; }
  const d = nearDoor();
  if (d) { enterInterior(d); return true; }
  const c = nearCart();
  if (c) { const it = CARTS[c.kind]; if (applyItem(it, 'cart')) { toast(`${it.n}${it.p ? ' — $' + it.p : ''}`); const v = G.npcs.find(a => a.vendorOf === c); if (v) { bubble(v, pick(['Here ya go!', 'Enjoy, friend!', 'Cute kid!'])); voice(v, 'hello'); } if (c.kind === 'icecream' && B.holder === me) bubble(me, 'One lick for the baby…'); } return true; }
  return false;
}
function lifePrompt() {
  const me = G.me, B = G.baby;
  if (G.inside) {
    const R = G.inside.room, def = G.inside.def;
    if (atLift()) return 'LIFT — press a floor number (or click it)';
    if (Math.hypot(R.door.x - me.x, R.door.z - me.z) < 1.6) return 'E — go outside';
    for (const [n, , txt] of FLOOR_SPOTS) if (nearSpot(n, 1.5)) return 'E — ' + txt;
    if (R.spots.counter && Math.hypot(me.x - R.spots.counter.x, me.z - R.spots.counter.z) < 2.6 && def.items.length) return '1–' + def.items.length + ' — order from the menu (or click it)';
    if (nearSpot('atm')) return `E — ATM: withdraw $100 (account $${G.st.bank})`;
    if (nearSpot('treadmill', 1.4)) return 'E — work out on the treadmill';
    if (nearSpot('crib')) return B.holder === me ? 'E — put the baby to sleep' : B.state === 'crib' ? 'E — pick the baby up' : '';
    if (nearSpot('change') && B.holder === me) return 'E — change the diaper (free at home)';
    if (nearSpot('stove', 1.0) && G.inv.food) return 'E — cook a meal';
    if (nearSpot('fridge')) return 'E — raid the fridge';
    if (nearSpot('bed', 1.8)) return 'E — sleep (8 hours)';
    if (nearSpot('toilet', 1.3)) return 'E — use the toilet';
    if (nearSpot('restroom', 1.4)) return 'E — restroom';
    if (nearSpot('shower', 1.3)) return 'E — take a shower';
    if (nearSpot('stove', 1.0)) return G.inv.food ? 'E — cook a meal' : 'No groceries. MEGA MART sells them';
    if (nearSpot('tv', 2.4)) return 'E — TV on/off';
    return '';
  }
  if (atLift()) return 'LIFT — press a floor number (or click it)';
  const d = nearDoor(); if (d) return d.name === 'HOME' ? 'E — go home' : `E — enter ${d.name}`;
  const c = nearCart(); if (c) { const it = CARTS[c.kind]; return `E — ${it.n}${it.p ? ' ($' + it.p + ')' : ''}`; }
  return '';
}
function sleep() {
  const S = G.st, B = G.baby;
  fade(() => {
    addHours(8); if (SET.time !== 'run') toast('Time of day is locked in the menu');
    S.bladder = clamp(S.bladder - 35, 0, 100); S.hygiene = clamp(S.hygiene - 15, 0, 100);
    S.energy = 100; S.hp = clamp(S.hp + 40, 0, 100); S.hunger = clamp(S.hunger - 20, 0, 100); S.thirst = clamp(S.thirst - 25, 0, 100);
    if (B.state === 'crib' || B.holder === G.me) { B.mood = 100; } B.hunger = clamp(B.hunger - 25, 0, 100); B.diaper = clamp(B.diaper - 30, 0, 100);
    AU.play('snore', { vol: 0.5 });
    toast('You slept 8 hours. Good morning!');
  }, 1400);
}
function fade(mid, hold = 380) { if (G.fading) return; G.fading = true; const f = $('fade'); f.classList.add('on'); setTimeout(() => { try { mid(); } finally { G.fading = false; setTimeout(() => f.classList.remove('on'), 60); } }, hold); }
// ---- lifts, floors and rooftops
const mateName = () => SET.who === 'mom' ? 'Dad' : 'Mom';
// near a lift? (a shop's lift, an upper floor's front door, or the hut on a roof)
function atLift() {
  const me = G.me;
  if (G.roof) return Math.hypot(me.x - G.roof.spot.x, me.z - G.roof.spot.z) < 1.9 ? G.roof.door : null;
  if (!G.inside || me.y > 1) return null;
  const R = G.inside.room, L = G.inside.def.floor ? R.door : R.spots.elevator;
  return L && Math.hypot(me.x - L.x, me.z - L.z) < 1.5 ? G.inside.door : null;
}
function liftList(door) {
  const here = G.roof ? 'ROOF' : G.inside.def.floor ? G.inside.def.floor : 1;
  return [{ level: 1, name: door.name }, ...floorsOf(door.b), { level: 'ROOF', name: 'ROOFTOP' }].map(f => ({ ...f, here: f.level === here }));
}
let drawnLift = null;
function pickFloor(i) {
  const door = atLift(); if (!door || G.fading) return;
  const f = liftList(door)[i]; if (!f) return;
  if (f.here) { toast("You're already on this floor"); return; }
  if (G.baby.state !== 'held' || (G.baby.holder !== G.me && G.baby.holder !== G.mate)) { toast('Pick up the baby first!'); return; }
  AU.play('ui/ping', { vol: 0.5 }); AU.play('door_close_0', { vol: 0.35 });
  fade(() => {
    if (f.level === 'ROOF') goRoof(door);
    else if (f.level === 1) goInside(door, { name: door.name, ...SHOP_DEFS[door.name] }, false, true);
    else goInside(door, { name: f.name, floor: f.level, ...FLOOR_DEFS[f.name] });
    AU.play('ui/ping', { vol: 0.5 });
  }, 900);
}
function goRoof(door) {
  if (G.inside) leaveInterior(true);
  const b = door.b; G.roof = b; b.door = door; for (const r of b.rails) r.on = true;
  const me = G.me;
  placeSafe(me, b.spot.x, b.spot.z + 0.6, b.roofY); placeSafe(G.mate, b.spot.x - 1.2, b.spot.z + 0.4, b.roofY);
  for (const a of [me, G.mate]) { a.y = b.roofY; a.heading = 0; }
  G.cam.yaw = Math.PI; G.trail = [];
  toast(`Rooftop — ${Math.round(b.roofY)} m up. What a view.`);
}
function leaveRoof() { if (!G.roof) return; for (const r of G.roof.rails) r.on = false; G.roof = null; }
// walk into a shop door and you go in; the lift panel opens when you stand at a lift
let pushT = 0;
function updateDoors(dt) {
  const me = G.me, m = $('shopmenu'), door = atLift();
  if (door) {
    const key = door.name + '|' + (G.roof ? 'R' : G.inside.def.name);
    if (drawnLift !== key) {
      drawnLift = key;
      m.innerHTML = '<div class="smh" style="background:#15181c;color:#ffd36f">LIFT ▲▼</div>' + liftList(door).map((f, i) => `<div class="smi${f.here ? ' here' : ''}" data-i="${i}"><kbd>${i + 1}</kbd> ${f.name}<b>${f.level === 'ROOF' ? 'roof' : 'floor ' + f.level}</b></div>`).join('');
      m.querySelectorAll('.smi').forEach(el => el.addEventListener('pointerdown', e => { e.stopPropagation(); pickFloor(+el.dataset.i); }));
      m.classList.remove('hide');
    }
  } else if (drawnLift) {
    drawnLift = null; const def = G.inside?.def;
    m.classList.toggle('hide', !def?.items.length); if (def?.items.length) drawShopMenu(def);
  }
  if (G.inside || G.roof || G.mycar || G.charging || G.fading || (G.doorCool || 0) > G.t) { pushT = 0; return; }
  const k = G.keys, moving = k.KeyW || k.KeyA || k.KeyS || k.KeyD || k.ArrowUp || k.ArrowDown || k.ArrowLeft || k.ArrowRight;
  const d = moving && W.doors.find(d => Math.abs(d.x - me.x) < 0.8 && Math.abs(d.z - me.z) < 0.8);
  if (d && -(Math.sin(me.heading) * d.nx + Math.cos(me.heading) * d.nz) > 0.6) { pushT += dt; if (pushT > 0.22) { pushT = 0; G.doorCool = G.t + 1.5; enterInterior(d); } } else pushT = 0;
}
// things to use on the upper floors: [spot, action, prompt]
const FLOOR_SPOTS = [
  ['desk', () => workShift(4, 'office'), 'work at the office (4 h, +$100)'],
  ['cooler', () => applyItem({ n: 'Water', p: 0, thirst: 30, drink: 1 }), 'cup of water (free)'],
  ['arcade', () => playArcade(), 'play the arcade ($1)'], ['arcade2', () => playArcade(), 'play the arcade ($1)'], ['hockey', () => playArcade(true), 'air hockey with your partner ($1)'],
  ['movie', () => watchMovie(), 'watch a movie ($10, 2 h)'],
  ['ballpit', () => ballPit(), 'dunk the baby in the ball pit'],
  ['photo', () => photoBooth(), 'family photo ($5)'],
];
function useFloorSpot() { for (const [n, fn] of FLOOR_SPOTS) if (nearSpot(n, 1.5)) { fn(); return true; } return false; }
const pay = n => { if (G.st.cash < n) { toast(`You need $${n}`); AU.play('ui/no', { vol: 0.4 }); return false; } G.st.cash -= n; AU.play('coins', { vol: 0.5 }); return true; };
function playArcade(hockey) {
  if (G.me.actT > 0 || !pay(1)) return;
  G.me.act = 'Interact'; G.me.actT = 2.4; for (let i = 0; i < 6; i++) setTimeout(() => AU.play('ui/click', { vol: 0.4, rate: rnd(0.8, 1.6) }), i * 330);
  setTimeout(() => {
    G.baby.mood = clamp(G.baby.mood + 8, 0, 100);
    if (hockey) { const w = Math.random() < 0.5; pop(w ? 'YOU WIN!' : 'YOU LOSE', w ? '7 – 5' : '5 – 7', w ? 'blue' : 'red'); bubble(G.mate, w ? 'Rematch!!' : 'Ha! Too easy.'); return; }
    const sc = Math.floor(rnd(2, 100)) * 100, hi = sc > (SET.arcade || 5000); if (hi) { SET.arcade = sc; save(); G.st.cash += 5; }
    pop(sc.toLocaleString(), hi ? 'NEW HIGH SCORE · won $5' : `high score ${(SET.arcade || 5000).toLocaleString()}`, hi ? 'blue' : ''); AU.play(hi ? 'ui/level' : 'ui/close', { vol: 0.5 });
  }, 2300);
}
function watchMovie() { if (G.fading || !pay(10)) return; fade(() => { addHours(2); G.st.energy = clamp(G.st.energy + 25, 0, 100); G.baby.mood = clamp(G.baby.mood + 20, 0, 100); G.st.hunger = clamp(G.st.hunger - 6, 0, 100); toast(pick(['"THE THROW" was a masterpiece. You cried.', 'The baby slept through the whole movie.', 'Someone\'s phone rang. It was yours.'])); }, 1600); }
function ballPit() { const B = G.baby; if (B.holder !== G.me) { toast('Hold the baby first'); return; } B.mood = 100; B.cry = 0; const R = G.inside.room; G.me.heading = Math.PI; launchBaby(G.me, V3(0, 3.2, -3.2)); AU.play('crunch', { vol: 0.4, at: V3(R.ox - 4, 0.4, R.oz - 2), delay: 0.8 }); }
function photoBooth() { if (!pay(5)) return; const f = $('dmg'); [0, 700, 1400].forEach(t => setTimeout(() => { AU.play('ui/click', { vol: 0.8, rate: 0.7 }); f.style.background = '#fff'; f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); setTimeout(() => { f.style.background = ''; }, 500); }, t)); G.me.wave = 1.8; G.mate.wave = 1.8; G.baby.mood = clamp(G.baby.mood + 15, 0, 100); G.love = (G.love || 0) + 1; bubble(G.mate, 'Everybody say DIAPER!'); }
function cook() { const S = G.st, me = G.me; if (me.actT > 0) return; G.inv.food--; me.act = 'Interact'; me.actT = 3; AU.play('microwave', { vol: 0.5 }); setTimeout(() => { S.hunger = clamp(S.hunger + 65, 0, 100); S.hp = clamp(S.hp + 5, 0, 100); toast('Home-cooked dinner. Delicious.'); bubble(G.mate, pick(['Smells amazing!', 'You cooked?!', 'Mmm!'])); AU.play('crunch', { vol: 0.4 }); }, 2900); }

// ---- ordinary life: days, rent, work, the bathroom, texts
const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const RENT = 40;
function addHours(h) {
  G.hour += h;
  while (G.hour >= 24) {
    G.hour -= 24; G.day = (G.day || 1) + 1;
    const S = G.st; if (!S) continue;
    if (S.bank >= RENT) { S.bank -= RENT; textMsg('Landlord', `Rent received: $${RENT}. Thanks!`); }
    else { S.cash = Math.max(0, S.cash - RENT); textMsg('Landlord', "Rent bounced. I took cash. Maybe pick up a shift?"); }
  }
}
let phoneT = null;
function textMsg(from, msg) {
  $('phFrom').textContent = from; $('phMsg').textContent = msg; $('phone').classList.add('on');
  AU.play('ui/ping', { vol: 0.45 }); clearTimeout(phoneT); phoneT = setTimeout(() => $('phone').classList.remove('on'), 6500);
}
let saveT = 15;
function normalLife(dt) {
  G.textT -= dt; saveT -= dt;
  if (saveT < 0) { saveT = 15; SET.life = { st: { ...G.st }, inv: { ...G.inv }, day: G.day, book: G.book, shoes: G.shoes }; save(); }
  if (G.textT > 0) return;
  G.textT = rnd(70, 130);
  const S = G.st, h = G.hour, opts = [];
  if (S.cash + S.bank < 60) opts.push(['Bank', 'Low balance alert. Your account needs money.'], ['Boss', 'We need someone at the office. Any lift, OFFICES floor.']);
  if (G.inv.food < 1) opts.push([mateName(), 'We have no food at home. MEGA MART?']);
  if (G.inv.diapers < 1) opts.push([mateName(), 'WE ARE OUT OF DIAPERS. This is not a drill.']);
  if (h > 21 || h < 5) opts.push(['Grandma', 'Why is that baby still awake?'], [mateName(), 'I am SO tired. Home?']);
  if (h > 6 && h < 10) opts.push(['Grandma', 'Good morning! Send a picture of my grandbaby.'], ['Boss', 'Shifts open today, 4 hours.']);
  if (h > 11 && h < 14) opts.push([mateName(), 'Lunch? I want noodles.']);
  opts.push(['Grandma', 'Is he eating enough?'], ['Neighbor', 'Did I just see a baby fly past my window?'], ['Doctor', 'Reminder: babies are not footballs.'], ['Best friend', 'Movie this week? The cinema is upstairs somewhere downtown.'], ['Grandma', 'I am watching the news. Please tell me that is not you.']);
  textMsg(...pick(opts));
}
function workShift(h, where) {
  const S = G.st; if (G.fading) return;
  if (S.energy < 20) { toast("You're too tired to work. Sleep or have a coffee."); return; }
  if (S.hunger < 12) { toast("You can't work this hungry. Eat something."); return; }
  const wage = where === 'office' ? 25 : 15;
  AU.play(where === 'office' ? 'office_typing' : 'cash_register', { vol: 0.6 });
  fade(() => {
    addHours(h); S.cash += wage * h;
    for (const [k, v] of [['energy', 30], ['hunger', 18], ['thirst', 18], ['bladder', 25], ['hygiene', 10]]) S[k] = clamp(S[k] - v, 5, 100);
    G.baby.hunger = clamp(G.baby.hunger - 20, 5, 100); G.baby.diaper = clamp(G.baby.diaper - 25, 5, 100);
    AU.play('coins', { vol: 0.7 }); pop(`+$${wage * h}`, `${h} hours of work`, 'blue');
    if (SET.time !== 'run') toast('Time of day is locked in the menu');
  }, 1500);
}
function useToilet() {
  const S = G.st, me = G.me; if (S.bladder > 90) { toast("You don't need to go"); return; }
  if (G.fading) return;
  fade(() => { S.bladder = 100; S.hygiene = clamp(S.hygiene - 2, 0, 100); AU.play('flush_0', { vol: 0.7, at: V3(me.x, 0.6, me.z) }); toast('Much better. (You washed your hands.)'); }, 1000);
}
function takeShower() {
  const S = G.st; if (G.fading) return;
  AU.loop('shower', 'sd_shower', 0.6, { bus: 'sfx', fade: 0.1 });
  fade(() => { S.hygiene = 100; S.energy = clamp(S.energy + 8, 0, 100); addHours(0.3); AU.loop('shower', 'sd_shower', 0, { bus: 'sfx' }); toast('Squeaky clean'); }, 2400);
}
function accident() {
  const S = G.st; S.bladder = 100; S.hygiene = clamp(S.hygiene - 50, 0, 100);
  toast("You didn't make it to the bathroom…"); bubble(G.mate, pick(['Oh no. Oh NO.', "Isn't that the BABY's job?", 'We are going home. Now.']));
  if (!G.inside && !G.roof) nearbyReact(G.me.x, G.me.z, 12, 'gasp');
}
function peeOutside() {
  const S = G.st, me = G.me; if (!S || G.inside || me.sit || me.actT > 0) { if (G.inside) toast('Not in here! Find a bathroom.'); return; }
  if (S.bladder > 60) { toast("You don't need to go"); return; }
  me.act = 'Idle_A'; me.actT = 2.5; AU.play('d_pour', { vol: 0.5, at: V3(me.x, 0.4, me.z) }); S.bladder = 100; S.hygiene = clamp(S.hygiene - 8, 0, 100);
  if (!G.roof && G.npcs.some(a => !a.off && a.dist(me) < 9)) { nearbyReact(me.x, me.z, 12, 'gasp'); const f = Math.min(25, S.cash); S.cash -= f; toast(`Somebody saw that. Fine: $${f}`); }
}

// ---- the 23-second opening: dawn over the city, the street, home, out of the front door, and down behind you
const INTRO_LEN = 23;
const IN = { t: 0, shot: -1, hour0: 0, last: null };
const cap = (big, small = '') => { $('cBig').textContent = big; $('cSmall').textContent = small; $('cCap').classList.add('on'); };
function playIntro() {
  IN.t = 0; IN.shot = -1; G.state = 'intro'; G.hour = 6.25; G.keys = {};
  $('hud').classList.add('hide'); $('cine').classList.remove('hide', 'out'); $('cTitle').classList.remove('on'); $('cCap').classList.remove('on');
  $('cSkip').onclick = e => { e.stopPropagation(); skipIntro(); };
  RADIO.setLevel(SET.music * 0.6);
}
function skipIntro() { if (G.state === 'intro') endIntro(); }
function endIntro() {
  if (G.inside) leaveInterior(true);
  const d = G.home;
  if (d) {
    const far = Math.hypot(G.me.x - d.x, G.me.z - d.z) > 6;
    if (far) { placeSafe(G.me, d.x + d.nx * 1.6, d.z + d.nz * 1.6); placeSafe(G.mate, d.x + d.nx * 1.4 + d.nz * 1.3, d.z + d.nz * 1.4 - d.nx * 1.3); G.me.heading = G.mate.heading = Math.atan2(d.nx, d.nz); G.cam.yaw = G.me.heading + Math.PI; G.cam.pitch = 0.2; }
  }
  if (G.baby.holder !== G.me) G.baby.setHolder(G.me);
  G.me.act = G.mate.act = null; G.me.wave = G.mate.wave = 0;
  camera.fov = 60; camera.updateProjectionMatrix(); G.doorCool = G.t + 2; G.trail = [];
  G.hour = 9; $('cine').classList.add('out'); $('cCap').classList.remove('on'); $('cTitle').classList.remove('on');
  setTimeout(() => $('cine').classList.add('hide'), 800);
  beginPlay();
}
function introFrame(dt) {
  G.t += dt; IN.t += dt;
  const t = IN.t, d = G.home, me = G.me, M = G.mate;
  if (t >= INTRO_LEN) { endIntro(); return; }
  const shot = t < 5 ? 0 : t < 9.5 ? 1 : t < 15 ? 2 : t < 19 ? 3 : 4, first = shot !== IN.shot; IN.shot = shot;
  $('cFill').style.width = (t / INTRO_LEN * 100) + '%';
  const ease = k => k * k * (3 - 2 * k);
  let fov = 50, look = V3(), cam = V3();
  if (first && shot !== 4) { $('fade').style.transition = 'none'; $('fade').classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => { $('fade').style.transition = ''; $('fade').classList.remove('on'); })); }
  if (shot === 0) {
    if (first) cap('6:40 AM', 'the city wakes up');
    G.hour = 6.6 + t * 0.1; const k = t / 5;
    cam.set(-50 + k * 34, 112 - k * 16, 118 - k * 14); look.set(6, 26, 0); fov = 52;
  } else if (shot === 1) {
    if (first) { cap('8:00 AM', 'everyone has somewhere to be'); G.hour = 8.6; }
    const k = (t - 5) / 4.5; cam.set(11.5 - k * 2.5, 1.55 + k * 0.35, 12.5 - k * 2); look.set(-3, 1.5, -5); fov = 46;
  } else if (shot === 2) {
    if (first) {
      cap('Home', 'you have a partner, rent to pay, and a baby');
      goInside(d, { name: 'HOME', ...SHOP_DEFS.HOME }, true);
      const R = G.inside.room; me.x = R.ox - 2.4; me.z = R.oz - 3.9; me.heading = 0.5; M.x = R.ox + 0.9; M.z = R.oz - 3.9; M.heading = -0.7; M.act = 'Consume'; G.baby.setHolder(me); AU.play('babyCoo', { vol: 0.6, bus: 'voice' });
      setTimeout(() => { if (G.state === 'intro') { AU.play('babyLaugh', { vol: 0.7, bus: 'voice' }); bubble(M, 'Ready? Don\'t drop him today.'); } }, 1700);
    }
    const R = G.inside.room, k = (t - 9.5) / 5.5; cam.set(R.ox + 0.9 - k * 1.7, 1.75 - k * 0.15, R.oz + 1.4 - k * 1.9); look.set(R.ox - 1.4 + 0.5 * (1 - k), 1.25, R.oz - 4.0); fov = 50;
    if (t > 11.6) { M.act = null; const dx = me.x + 1.3 - M.x, dz = me.z + 0.2 - M.z, q = Math.hypot(dx, dz); if (q > 0.2) M.move(dx / q, dz / q, 1.3, dt); else M.move(0, 0, 0, dt); }
  } else if (shot === 3) {
    if (first) { cap('9:00 AM', 'just a normal family. a normal day.'); G.hour = 9; leaveInterior(true); M.act = null; G.bubT = 0; for (const b of BUB) b.t = 0; AU.play('door_open_0', { vol: 0.5 }); G.cam.yaw = me.heading + Math.PI; G.cam.pitch = 0.2; placeSafe(M, me.x + d.nz * 1.0, me.z - d.nx * 1.0); }
    const k = (t - 15) / 4, go = t < 16.6 ? 1.1 : 0;
    me.move(d.nx * (go ? 1 : 0), d.nz * (go ? 1 : 0), go, dt); M.move(d.nx * (go ? 1 : 0), d.nz * (go ? 1 : 0), go, dt);
    if (t > 17 && !(M.wave > 0) && t < 17.2) M.wave = 1.6;
    cam.set(d.x + d.nx * 5.4 + d.nz * (2.6 - k * 1.6), 1.35 + k * 0.25, d.z + d.nz * 5.4 - d.nx * (2.6 - k * 1.6)); look.set(me.x + d.nz * 0.4, 1.35, me.z - d.nx * 0.4); fov = 44;
    IN.last = { p: cam.clone(), l: look.clone() };
  } else {
    if (first) { $('cCap').classList.remove('on'); $('cTitle').classList.add('on'); AU.play('babyLaugh', { vol: 0.9, bus: 'voice' }); const c = G.cam; c.tx = me.x; c.ty = me.y + 1.45; c.tz = me.z; c.d = 4; }
    me.move(0, 0, 0, dt); M.move(0, 0, 0, dt);
    updateCamera(dt);   // where the game camera will be; glide there up and over
    const k = ease(clamp((t - 19) / 3.6, 0, 1)), e = camera.position.clone(), l = V3(G.cam.tx, G.cam.ty, G.cam.tz);
    const a0 = Math.atan2(IN.last.p.x - me.x, IN.last.p.z - me.z), a1 = Math.atan2(e.x - me.x, e.z - me.z), r0 = Math.hypot(IN.last.p.x - me.x, IN.last.p.z - me.z), r1 = Math.hypot(e.x - me.x, e.z - me.z);
    const a = a0 + wrap(a1 - a0) * k, r = r0 + (r1 - r0) * k; cam.set(me.x + Math.sin(a) * r, IN.last.p.y + (e.y - IN.last.p.y) * k + Math.sin(k * Math.PI) * 0.7, me.z + Math.cos(a) * r); look.copy(IN.last.l).lerp(l, k); fov = 44 + 16 * k;
  }
  camera.position.copy(cam); camera.lookAt(look); camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  updateSignals(G.t); for (const c of G.cars) if (c.traffic) updateTraffic(c, dt);
  updateInterior(dt); updatePigeons(dt);
  const real = { x: me.x, z: me.z };
  updatePeople(dt); me.x = real.x; me.z = real.z;
  me.sync(dt); M.sync(dt); updateBaby(dt); updateBubbles(dt); updateSpray(dt);
  sky.setTime(G.hour, G.inside ? V3(me.x, 0, me.z) : V3(cam.x * (shot ? 1 : 0), 0, cam.z * (shot ? 1 : 0)));
  updateLamps(dt); updateAudio(dt);
  composer.render();
}

// ---- interiors
const ROOMS = new Map(); let roomN = 0;
function enterInterior(door) {
  const B = G.baby, me = G.me;
  if (G.fading) return;
  if (B.state !== 'held' && B.state !== 'crib') { toast('Pick up the baby first!'); return; }
  if (B.holder && B.holder !== me && B.holder !== G.mate) { toast('A stranger has your baby! Wait for them to give it back.'); return; }
  if (G.charging) { G.charging = false; G.charge = 0; }
  const name = door.name, def = { name, ...SHOP_DEFS[name] };
  if (!def.kind) return;
  AU.play('doorbell_0', { vol: name === 'HOME' ? 0 : 0.5 }); AU.play(pick(['door_open_0', 'door_open_1']), { vol: 0.5 });
  fade(() => goInside(door, def));
}
function goInside(door, def, quiet, viaLift) {
  const me = G.me, name = def.name;
  {
    leaveRoof();
    let room = ROOMS.get(name);
    if (!room) { room = buildInterior(def, 400 + (roomN % 4) * 40, 400 + Math.floor(roomN / 4) * 40); roomN++; ROOMS.set(name, room); }
    for (const a of G.roomPeople || []) { a.p.obj.visible = false; if (a.sit) { a.sit.used = null; a.sit = null; } }
    G.inside = { room, def, door }; G.trail = [];
    me.dance = false; G.mate.dance = false; standUp(me); if (G.mate.sit) { G.mate.sit.used = null; G.mate.sit = null; }
    const lift = viaLift && room.spots.elevator, at = lift ? { x: lift.x, z: lift.z + 0.6, h: 0 } : room.spawn;
    placeSafe(me, at.x, at.z, 0); me.heading = at.h; placeSafe(G.mate, at.x - 1.1, at.z + 0.3, 0); G.mate.heading = at.h; G.mate.mstate = null; G.mate.task = null;
    G.cam.yaw = lift ? Math.PI : 0; G.cam.pitch = 0.22; G.cam.d = 3;
    scene.fog.density = 0.0006; camera.far = 60; camera.updateProjectionMatrix();   // the city 400 m away isn't drawn
    AU.setInside(true);
    stageInteriorPeople(room, def);
    $('shopmenu').classList.toggle('hide', !def.items.length);
    if (def.items.length) drawShopMenu(def);
    drawnLift = null;
    if (!quiet) toast(def.floor ? `Floor ${def.floor} · ${name}` : name === 'HOME' ? 'Home sweet home' : `Welcome to ${name}!`);
  }
}
function leaveInterior(silent) {
  const I = G.inside; if (!I) return;
  const go = () => {
    const me = G.me, d = I.door;
    if (G.baby.state !== 'held') G.baby.setHolder(me);   // never leave the baby behind in a room
    G.doorCool = G.t + 2.5; G.trail = [];
    if (me.sit) standUp(me); if (G.mate.sit) { G.mate.sit.used = null; G.mate.sit = null; }
    placeSafe(me, d.x + d.nx * 0.6, d.z + d.nz * 0.6); me.heading = Math.atan2(d.nx, d.nz);
    placeSafe(G.mate, me.x + d.nz * 1.1, me.z - d.nx * 1.1); G.mate.heading = me.heading;
    G.cam.yaw = me.heading + Math.PI;
    G.inside = null; scene.fog.density = 0.0034; camera.far = 900; camera.updateProjectionMatrix(); AU.setInside(false);
    for (const a of G.roomPeople || []) { a.p.obj.visible = false; if (a.sit) { a.sit.used = null; a.sit = null; } }
    $('shopmenu').classList.add('hide');
    G.tv = false;
  };
  if (silent) go(); else { AU.play(pick(['door_close_0', 'door_close_1']), { vol: 0.5 }); fade(go); }
}
function drawShopMenu(def) {
  const m = $('shopmenu');
  m.innerHTML = `<div class="smh" style="background:${def.bg};color:${def.fg}">${def.name}</div>` + def.items.map((it, i) => `<div class="smi" data-i="${i}"><kbd>${i + 1}</kbd> ${it.n}<b>${it.work ? '+$' + it.work * 15 : it.withdraw ? '' : it.p ? '$' + it.p.toFixed(2) : 'FREE'}</b></div>`).join('');
  m.querySelectorAll('.smi').forEach(el => el.addEventListener('pointerdown', e => { e.stopPropagation(); buyItem(+el.dataset.i); }));
}
// staff and customers inside: one shared little cast, re-seated per room
function roomAgent(i) {
  G.roomPeople = G.roomPeople || [];
  if (G.roomPeople[i]) return G.roomPeople[i];
  const girl = i % 2 === 0, p = new Person(KIT, pick(girl ? MODELS_F : MODELS_M), { age: rnd(19, 60), girl, seed: Math.random() });
  const a = new Agent(p, 0, 0, 0); a.voiceF = girl; a.audible = true; a.roomie = true;
  return (G.roomPeople[i] = a);
}
function stageInteriorPeople(R, def) {
  for (const a of G.roomPeople || []) a.p.obj.visible = false;
  if (def.kind === 'home') { G.staff = null; return; }
  if (R.staff) { const st = roomAgent(0); st.x = R.staff.x; st.z = R.staff.z; st.y = 0; st.heading = 0; st.act = 'Idle_A'; st.sit = null; st.p.obj.visible = true; G.staff = st; } else G.staff = null;
  if (R.people) {
    R.people.forEach(([x, z, h, act, age, y = 0], i) => {
      const a = roomAgent(i + 1); a.x = R.ox + x; a.z = R.oz + z; a.y = y; a.heading = h; a.sit = null; a.act = null; a.p.obj.visible = true;
      if (act === 'sit') { const s = R.seats.find(s => !s.used && Math.abs(s.y - 0.45 - y) < 0.5 && Math.hypot(s.x - a.x, s.z - a.z) < 1.2); if (!s) { a.p.obj.visible = false; return; } a.sit = s; s.used = a; a.x = s.x; a.z = s.z; a.heading = s.ry; a.sitAnim = pick(['Sitting_Talking', 'Sitting_Idle']); } else a.act = act;
    });
    return;
  }
  const free = R.seats.filter(s => !s.used).sort(() => Math.random() - 0.5);
  for (let i = 1; i <= 3; i++) {
    const a = roomAgent(i); a.y = 0; a.p.obj.visible = true; a.act = null; a.sit = null;
    if (def.kind === 'restaurant' || def.kind === 'bank') { const s = free.pop(); if (!s) { a.p.obj.visible = false; continue; } a.sit = s; s.used = a; a.x = s.x; a.z = s.z; a.y = 0; a.heading = s.ry; a.sitAnim = pick(['Sitting_Talking', 'Sitting_Idle']); }
    else if (def.kind === 'gym') { const z = [-1, 1.5, 4][i - 1]; a.x = R.ox - 6.4; a.z = R.oz + z; a.y = 0.25; a.heading = Math.PI; a.act = i === 2 ? 'Idle_A' : 'Jog'; if (i === 2) { a.x = R.ox + 4.5; a.z = R.oz + 2.5; a.y = 0; a.act = 'Idle_ShakeOff'; } }
    else { const spots = [[-6.6, 0.6, -Math.PI / 2], [2.4, -0.4, Math.PI / 2], [-2.4, 2.4, -Math.PI / 2]]; const [x, z, h] = spots[i - 1]; a.x = R.ox + x; a.z = R.oz + z; a.y = 0; a.heading = h; a.act = pick(['Idle_A', 'Idle_FoldArms', 'Consume']); }
  }
}
function updateInterior(dt) {
  if (!G.inside) return;
  for (const a of G.roomPeople || []) {
    if (!a.p.obj.visible) continue;
    if (a.actT > 0) { a.actT -= dt; if (a.actT <= 0) a.act = a === G.staff ? 'Idle_A' : a.act; }
    if (!a.sit) { a.v = 0; } else a.y = a.sit.y - 0.45;
    a.p.lookYaw = damp(a.p.lookYaw, clamp(wrap(Math.atan2(G.me.x - a.x, G.me.z - a.z) - a.heading), -1, 1) * (a.dist(G.me) < 4 ? 1 : 0), 3, dt);
    a.sync(dt);
  }
  // the room's sound: chatter and cutlery in restaurants, a TV at home
  const R = G.inside.room, k = G.inside.def.kind;
  if (k === 'restaurant') { AU.loop('room', 'v_murmur_0', 0.22, { at: V3(R.ox, 1.5, R.oz - 1), bus: 'sfx', ref: 4 }); if (Math.random() < dt * 0.9) AU.clink(V3(R.ox + rnd(-6, 6), 0.8, R.oz + rnd(-3, 3))); }
  else if (k === 'gym' || k === 'arcade') AU.loop('room', 'm_disco', 0.18, { at: V3(R.ox, 2, R.oz), bus: 'sfx', ref: 5 });
  else if ((k === 'home' || k === 'hotel') && G.tv) AU.loop('room', 'v_murmur_1', 0.25, { at: V3(R.spots.tv.x, 1, R.spots.tv.z), bus: 'sfx', ref: 2 });
  else AU.loop('room', 'v_murmur_0', 0, {});
  if (k === 'home' && R.tvMesh === undefined) R.tvMesh = null;
}
// ---- talking to people + speech bubbles
const BUB = [];
function bubble(a, text, secs = 2.6) {
  if (!a || !text) return;
  let b = BUB.find(b => b.a === a) || BUB.find(b => b.t <= 0);
  if (!b) { if (BUB.length >= 10) b = BUB.reduce((x, y) => x.t < y.t ? x : y); else { const el = document.createElement('div'); el.className = 'bub'; $('bubbles').appendChild(el); b = { el, t: 0 }; BUB.push(b); } }
  b.a = a; b.t = secs; b.el.textContent = text; b.el.classList.add('on');
}
const _bv = new THREE.Vector3();
function updateBubbles(dt) {
  for (const b of BUB) {
    if (b.t <= 0) continue;
    b.t -= dt;
    const a = b.a, h = a === G.mate || a === G.me ? 2.0 : 2.05;
    _bv.set(a.x, (a.y || 0) + h, a.z);
    const d = _bv.distanceTo(camera.position);
    _bv.project(camera);
    const vis = b.t > 0 && _bv.z < 1 && d < 32 && a.p.obj.visible !== false;
    b.el.classList.toggle('on', vis);
    if (vis) { b.el.style.transform = `translate(${(_bv.x * 0.5 + 0.5) * innerWidth}px, ${(-_bv.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%) scale(${clamp(9 / d, 0.65, 1.15)})`; b.el.style.opacity = Math.min(1, b.t * 3); }
  }
}
const LINES = {
  gasp: ['Oh my god!', 'Is that a BABY?!', 'WHAT?!', 'Somebody call 911!', 'Not the baby!!', 'Did you see that?!', 'Sir?! Ma\'am?!'],
  cheer: ['Wooo!', 'Nice throw!', 'Again! Again!', 'Haha, he loves it!', 'Ten out of ten!', 'Is that legal?'],
  held: ['Aww, how old is he?', 'What a cutie!', 'He has your eyes.', 'Getting any sleep? Haha.', 'Look at those cheeks!', 'My kids are all grown up now…'],
  away: ['Uh… where is your baby?', 'Did you just THROW your kid?', 'I\'m calling someone.', 'You dropped something. A baby.'],
  cry: ['Is he okay? He\'s crying.', 'Maybe he\'s hungry?', 'Try a bottle, works every time.'],
  small: ['Nice weather today.', 'Have you tried PIZZA 24/7?', 'Traffic is crazy today.', 'The hot dogs in the park are amazing.', 'I love this park.', 'Watch out for the pigeons.'],
  chat: ['…and then she said—', 'No way!', 'Haha, totally.', 'Seriously?', 'I know, right?', 'Okay okay, listen…', 'That\'s wild.', 'Mm-hm.'],
  smell: ['Whoa… what is that smell?', 'Have you… showered today?', 'Is that the diaper or you?', '*holds breath*'],
  phone: ['Yeah… no… yeah.', 'I\'ll call you back.', 'Can you hear me now?', 'I\'m at the park.', 'Uh-huh.'],
};
function nearNPC(r) { if (G.inside) { let b = null; for (const a of G.roomPeople || []) if (a.p.obj.visible && a.dist(G.me) < r + 0.4) b = a; return b; } if (G.roof) return null; let b = null, bd = r; for (const a of G.npcs) { if (a.off || a.task || a.knock > 0) continue; const d = a.dist(G.me); if (d < bd) { bd = d; b = a; } } return b; }
function talkToNearest() {
  const a = nearNPC(1.8); if (!a) return false;
  const me = G.me, B = G.baby;
  bubble(me, pick(['Hi there!', 'Hey!', 'Hello!', 'Nice day, huh?']), 1.8); voice(me, 'hello');
  let key = B.holder === me ? (B.cry > 0 ? 'cry' : Math.random() < 0.7 ? 'held' : 'small') : B.state === 'held' ? 'small' : 'away';
  if (G.st && G.st.hygiene < 25 && Math.random() < 0.6) key = 'smell';
  setTimeout(() => {
    if (!a.sit) { a.heading = Math.atan2(me.x - a.x, me.z - a.z); }
    a.react = 3; bubble(a, pick(LINES[key]), 3.2); voice(a, key === 'away' ? 'gasp' : Math.random() < 0.5 ? 'laugh' : 'hello');
    if (!a.sit && !a.roomie) { a.baseAct = a.act; a.act = 'Idle_Talking'; a.pause = 3.2; }
  }, 700);
  return true;
}
// ---- the splat: a hard landing squashes the baby flat for 3 seconds (cartoon), then it pops back
function splat(B, imp) {
  B.state = 'splat'; B.splatT = 3; B.vel.set(0, 0, 0); B.p.held = false; B.q.identity(); B.groundT = 0;
  B.pos.y = groundAt(B.pos.x, B.pos.z, B.pos.y + 0.3, 0.5);
  B.mood = clamp(B.mood - 18, 0, 100);
  AU.play('squish', { vol: 1, at: B.pos.clone() }); AU.play('squish', { vol: 0.7, at: B.pos.clone(), rate: 0.7, delay: 0.05 });
  AU.loop('wind', 'amb_wind', 0);
  G.cam.shake = Math.min(1, imp / 25);
  ringFx(B.pos.x, B.pos.y + 0.03, B.pos.z);
  nearbyReact(B.x, B.z, 20, 'gasp');
  if (G.mate.dist(G.baby) < 30) { voice(G.mate, 'gasp'); bubble(G.mate, pick(['OUR BABY!!', 'Are you CRAZY?!', 'He\'s FLAT!', 'Not so hard!!']), 2.8); }
  B.combo.push('SPLAT'); B.bounces = 99;
  endFlight('SPLAT!');
  if (B.thrower !== G.me) pop('SPLAT!', 'flat as a pancake for 3 seconds', 'red');
  scatterPigeons(B.x, B.z, 9);
}
const RINGS = [];
function ringFx(x, y, z) {
  let r = RINGS.find(r => r.t <= 0);
  if (!r) { r = { m: new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false })), t: 0 }; scene.add(r.m); RINGS.push(r); }
  r.t = 0.45; r.m.position.set(x, y, z); r.m.visible = true;
}
function updateRings(dt) { for (const r of RINGS) { if (r.t <= 0) continue; r.t -= dt; const k = 1 - r.t / 0.45; r.m.scale.setScalar(1 + k * 3.5); r.m.material.opacity = (1 - k) * 0.8; if (r.t <= 0) r.m.visible = false; } }
// ---- pigeons: peck about the park, scatter when you run at them or the baby lands near, come for crumbs (E)
const PIG = [], PIG_N = 22;
let pigBody = null, pigWing = null;
function makePigeons() {
  const body = new THREE.SphereGeometry(0.085, 10, 7); body.scale(0.8, 0.72, 1.35);
  const head = new THREE.SphereGeometry(0.05, 8, 6); head.translate(0, 0.085, 0.1);
  const beak = new THREE.ConeGeometry(0.014, 0.04, 5); beak.rotateX(Math.PI / 2); beak.translate(0, 0.08, 0.16);
  const tail = new THREE.BoxGeometry(0.07, 0.015, 0.11); tail.translate(0, 0.01, -0.15);
  const legs = new THREE.CylinderGeometry(0.006, 0.006, 0.07, 4); legs.translate(0, -0.08, 0.01);
  const g = mergeGeometries([body, head, beak, tail, legs].map(x => x.toNonIndexed())); g.translate(0, 0.1, 0);
  pigBody = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x8c919b, roughness: 0.8 }), PIG_N); pigBody.castShadow = true; pigBody.frustumCulled = false;
  const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.12, 0.06, 0.26, 0.15, -0.02, 0, 0.12, -0.08, 0, 0.12, 0.06, 0, 0.12, -0.08, -0.26, 0.15, -0.02], 3)); w.computeVertexNormals();
  pigWing = new THREE.InstancedMesh(w, new THREE.MeshStandardMaterial({ color: 0x6f7480, roughness: 0.85, side: THREE.DoubleSide }), PIG_N); pigWing.frustumCulled = false;
  scene.add(pigBody, pigWing);
  for (let i = 0; i < PIG_N; i++) { const [x, z] = parkGrassPoint(); PIG.push({ x, z, y: CURB, h: Math.random() * 6.28, st: 'ground', t: rnd(0, 2), vx: 0, vy: 0, vz: 0, flapP: Math.random() * 6, peck: 0, tx: x, tz: z }); }
}
function parkGrassPoint() { for (let k = 0; k < 40; k++) { const x = rnd(-23, 23), z = rnd(-23, 23); if (surfaceAt(x, z) === 'grass' || surfaceAt(x, z) === 'stone') { if (Math.hypot(x, z) > 5.6) return [x, z]; } } return [12, 12]; }
function scatterPigeons(x, z, r) {
  let n = 0;
  for (const p of PIG) if (p.st !== 'fly' && Math.hypot(p.x - x, p.z - z) < r) { p.st = 'fly'; p.t = rnd(2.5, 5); const a = Math.atan2(p.x - x, p.z - z) + rnd(-0.6, 0.6); p.vx = Math.sin(a) * rnd(3, 5); p.vz = Math.cos(a) * rnd(3, 5); p.vy = rnd(3.5, 5.5); n++; }
  if (n) AU.flap(V3(x, 0.5, z), Math.min(14, 4 + n * 2));
}
function tossCrumbs() {
  const me = G.me; G.crumbs = { x: me.x + Math.sin(me.heading) * 1.4, z: me.z + Math.cos(me.heading) * 1.4, t: 10 };
  me.act = 'Interact'; me.actT = 1.2; toast('You toss some crumbs. Here come the pigeons…');
  for (const p of PIG) if (p.st !== 'fly' && Math.hypot(p.x - me.x, p.z - me.z) > 4) { p.st = 'fly'; p.t = rnd(1.2, 2.4); p.vy = 3; p.vx = 0; p.vz = 0; p.toCrumbs = true; }
  return true;
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
let cooT = 2;
function updatePigeons(dt) {
  if (!pigBody) return;
  const me = G.me, runK = me.v > 3, Bp = G.baby;
  if (G.crumbs) { G.crumbs.t -= dt; if (G.crumbs.t <= 0) G.crumbs = null; }
  const vis = !G.inside && Math.abs(camera.position.x) < 70 && Math.abs(camera.position.z) < 70;
  pigBody.visible = pigWing.visible = vis;
  for (let i = 0; i < PIG_N; i++) {
    const p = PIG[i];
    if (p.st === 'ground') {
      const dMe = Math.hypot(p.x - me.x, p.z - me.z);
      if ((runK && dMe < 4.5) || dMe < 1.0 || (Bp.state === 'air' && Math.hypot(p.x - Bp.x, p.z - Bp.z) < 3 && Bp.pos.y < 2.5) || (G.mycar && Math.hypot(p.x - G.mycar.x, p.z - G.mycar.z) < 6)) { scatterPigeons(p.x, p.z, 3.5); continue; }
      p.t -= dt;
      const C = G.crumbs;
      if (C) { p.tx = C.x + Math.sin(i * 2.4) * 0.5; p.tz = C.z + Math.cos(i * 2.4) * 0.5; }
      const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
      if (d > 0.15) { const sp = C ? 0.9 : 0.35; p.h += wrap(Math.atan2(dx, dz) - p.h) * Math.min(1, dt * 6); p.x += Math.sin(p.h) * sp * dt; p.z += Math.cos(p.h) * sp * dt; p.peck = 0; }
      else { p.peck += dt * (C ? 9 : 5); if (p.t < 0) { p.t = rnd(1.5, 5); p.tx = p.x + rnd(-1.5, 1.5); p.tz = p.z + rnd(-1.5, 1.5); if (!inPark(p.tx, p.tz) || surfaceAt(p.tx, p.tz) === 'water' || surfaceAt(p.tx, p.tz) === 'sand') { p.tx = p.x; p.tz = p.z; } } }
      p.y = CURB;
    } else {
      p.t -= dt; p.flapP += dt * 26;
      if (p.t > 0) { p.vy = damp(p.vy, p.toCrumbs ? 0 : 1.2, 1.5, dt); p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; if (p.y > 9) p.vy = 0; }
      else {
        if (!p.tgt) { if (p.toCrumbs && G.crumbs) p.tgt = [G.crumbs.x + rnd(-1, 1), G.crumbs.z + rnd(-1, 1)]; else p.tgt = parkGrassPoint(); }
        const dx = p.tgt[0] - p.x, dz = p.tgt[1] - p.z, d = Math.hypot(dx, dz) || 1, sp = Math.min(5, d * 1.5 + 0.5);
        p.vx = damp(p.vx, dx / d * sp, 2, dt); p.vz = damp(p.vz, dz / d * sp, 2, dt);
        p.y += (CURB + Math.min(6, d * 0.5) - p.y) * Math.min(1, dt * 1.5);
        p.x += p.vx * dt; p.z += p.vz * dt;
        if (d < 0.3 && p.y < CURB + 0.3) { p.st = 'ground'; p.y = CURB; p.tx = p.x; p.tz = p.z; p.tgt = null; p.toCrumbs = false; p.t = rnd(1, 3); }
      }
      p.h = Math.atan2(p.vx, p.vz);
    }
    if (!vis) continue;
    const bob = p.st === 'ground' ? Math.max(0, Math.sin(p.peck)) * 0.5 : 0;
    _m4.compose(_p.set(p.x, p.y, p.z), _q.setFromEuler(_e.set(bob, p.h, 0)), _s.set(1, 1, 1)); pigBody.setMatrixAt(i, _m4);
    const fl = p.st === 'fly' ? Math.sin(p.flapP) * 3.2 : 0;
    _m4.compose(_p.set(p.x, p.y, p.z), _q.setFromEuler(_e.set(0, p.h, 0)), _s.set(p.st === 'fly' ? 1 : 0.28, p.st === 'fly' ? fl : 0.2, 1)); pigWing.setMatrixAt(i, _m4);
  }
  pigBody.instanceMatrix.needsUpdate = true; pigWing.instanceMatrix.needsUpdate = true;
  cooT -= dt;
  if (cooT < 0) { cooT = rnd(2, 6); const p = pick(PIG); if (p.st === 'ground' && Math.hypot(p.x - me.x, p.z - me.z) < 14 && !G.inside) AU.coo(V3(p.x, 0.3, p.z)); }
}
// ---- life sounds: fountain water, chatter, coughs and sighs, a far siren now and then
let humT = 3, sirenT = 40;
function updateLifeAudio(dt) {
  if (!AU.AUDIO.ready) return;
  const me = G.me;
  const dF = G.inside ? 99 : Math.hypot(me.x, me.z);
  AU.loop('fountain', 'amb_fountain', dF < 40 ? 0.55 : 0, { at: V3(0, 1, 0), bus: 'sfx', ref: 3 });
  AU.loop('fountainSplash', 'loop_water', dF < 25 ? 0.35 : 0, { at: V3(0, 1.8, 0), bus: 'sfx', ref: 2 });
  if (G.inside) return;
  humT -= dt;
  if (humT < 0) {
    humT = rnd(1.5, 4);
    const near = G.npcs.filter(a => !a.off && !a.task && a.dist(me) < 13);
    if (near.length) {
      const a = pick(near);
      if (a.role === 'chat') { bubble(a, pick(LINES.chat), 2.2); if (Math.random() < 0.5) voice(a, 'laugh'); }
      else if (a.role === 'phone' && Math.random() < 0.6) bubble(a, pick(LINES.phone), 2.2);
      else AU.play(pick(['cough', 'sigh', 'yawn', a.voiceF ? 'laughF' : 'laughM']), { vol: 0.32, at: V3(a.x, 1.6, a.z), bus: 'voice', rate: a.p.age < 15 ? 1.25 : 1 });
    }
  }
  const chat = G.npcs.filter(a => !a.off && a.role === 'chat').map(a => [a, a.dist(me)]).sort((x, y) => x[1] - y[1])[0];
  if (chat) AU.loop('chatter', 'v_murmur_1', chat[1] < 16 ? 0.3 : 0, { at: V3(chat[0].x, 1.6, chat[0].z), bus: 'sfx', ref: 2 });
  sirenT -= dt;
  if (sirenT < 0) { sirenT = rnd(70, 150); const a = Math.random() * 6.28; AU.siren(V3(me.x + Math.cos(a) * 140, 3, me.z + Math.sin(a) * 140), rnd(7, 11)); }
}
// ---- traffic can knock you over
function carHitsPlayer(dt) {
  if (G.mycar || G.inside || G.roof || G.passed) return;
  const me = G.me;
  for (const c of G.cars) {
    if (!c.traffic || Math.abs(c.v) < 3) continue;
    const dx = me.x - c.x, dz = me.z - c.z; if (dx * dx + dz * dz > 9) continue;
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading), a = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx);
    if (Math.abs(a) < c.L / 2 + 0.2 && l < c.Wd / 2 + 0.25 && (G.hitT || 0) < G.t) {
      G.hitT = G.t + 1.5;
      const side = (dx * fz - dz * fx) > 0 ? 1 : -1;
      placeSafe(me, me.x + fz * side * 1.6, me.z - fx * side * 1.6);
      me.p.once?.('Hit_Knockback'); voice(me, 'hurt'); AU.play('fall', { vol: 0.8, at: V3(me.x, 0.5, me.z) }); AU.horn(V3(c.x, 1, c.z), 0.6);
      hurtPlayer(10 + Math.abs(c.v) * 2.5, '"WATCH IT!" — you got clipped by a car');
      c.v *= 0.3;
    }
  }
}

// ------------------------------------------------------------------ loop
const clock = new THREE.Clock();
const PERF = { n: 0, t0: performance.now(), cpu: 0, fps: 0 };
function frame() {
  requestAnimationFrame(frame);
  const fs = performance.now();
  frame2();
  PERF.cpu = PERF.cpu * 0.95 + (performance.now() - fs) * 0.05; PERF.n++;
  if (performance.now() - PERF.t0 > 4000) { PERF.fps = PERF.n / ((performance.now() - PERF.t0) / 1000); PERF.n = 0; PERF.t0 = performance.now(); if (Q.has('fps')) console.log('fps', PERF.fps.toFixed(1), 'cpu ms', PERF.cpu.toFixed(1), JSON.stringify(window.__tb.stats())); }
}
function frame2() {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  W.wind.value += dt;
  if (GRADE) { GRADE.uniforms.uTime.value = (GRADE.uniforms.uTime.value + 0.618) % 97; GRADE.uniforms.uNight.value = sky ? sky.night : 0; }
  if (G.state === 'load') return;
  if (G.state === 'title') {
    G.t += dt;
    // a slow fly-over of the city behind the title
    const a = G.t * 0.06;
    camera.position.set(Math.cos(a) * 21, 9 + Math.sin(a * 0.7) * 2, Math.sin(a) * 21); camera.lookAt(0, 2.2, 0);
    sky.setTime(G.hour, V3(camera.position.x * 0.5, 0, camera.position.z * 0.5));
    updateSignals(G.t);
    for (const c of G.cars) if (c.traffic) updateTraffic(c, dt);
    updateSpray(dt);
    updatePeopleTitle(dt);
    composer.render();
    return;
  }
  if (G.state === 'pause') { composer.render(); return; }
  if (G.state === 'intro') { introFrame(dt); return; }
  G.t += dt;
  if (SET.time === 'run') addHours(dt / 90); else G.hour = +SET.time;
  updateSignals(G.t);
  updatePlayer(dt);
  updateStats(dt);
  carHitsPlayer(dt);
  updateInterior(dt);
  updateDoors(dt);
  updatePigeons(dt);
  updateRings(dt);
  updateMate(dt);
  for (const c of G.cars) if (c.traffic) updateTraffic(c, dt);
  let _t = performance.now();
  updatePeople(dt);
  PERF.ppl = (PERF.ppl || 0) * 0.95 + (performance.now() - _t) * 0.05;
  G.me.sync(dt);
  if (G.charging && G.me.holding) throwArm(G.me, 1, 0);
  else if (G.throwAnim > 0) throwArm(G.me, 1 - clamp((G.throwAnim - 0.25) / 0.25, 0, 1), clamp(G.throwAnim / 0.16, 0, 1));
  if (!G.mate.inCar) {
    G.mate.sync(dt);
    if (G.mate.throwing) throwArm(G.mate, 1, clamp(1 - (G.mate.throwT || 0) / 0.3, 0, 1));
  }
  G.me.throwing = G.throwAnim > 0 && G.throwAnim < 0.17;
  updateBaby(dt);
  updateCamera(dt);
  updateBubbles(dt);
  updateArc();
  updateSpray(dt);
  sky.setTime(G.hour, V3(G.me.x, G.roof ? G.me.y : 0, G.me.z));
  updateLamps(dt);
  updateAudio(dt);
  hudTick(dt);
  if (G.frame % 2 === 0) drawMap();
  _t = performance.now();
  renderer.info.autoReset = false; renderer.info.reset();
  composer.render();
  PERF.rend = (PERF.rend || 0) * 0.95 + (performance.now() - _t) * 0.05;
}
function updatePeopleTitle(dt) {
  projM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(projM);
  G.frame++;
  for (let i = 0; i < G.npcs.length; i++) {
    const a = G.npcs[i]; if (a.off) continue;
    a.acc += dt; if ((G.frame + i) % 2) continue;
    const adt = a.acc; a.acc = 0;
    if (a.role === 'walker' || a.role === 'jogger') npcBrain(a, adt);
    sph.center.set(a.x, a.y + 0.9, a.z); sph.radius = 1.2;
    a.p.obj.visible = frustum.intersectsSphere(sph);
    if (a.p.obj.visible) a.sync(adt);
  }
}

// test hooks
Object.assign(window.__tb, {
  throwAt(h, elev, sp) { const me = G.me; if (me.holding !== G.baby) G.baby.setHolder(me); me.heading = h; launchBaby(me, V3(Math.sin(h) * Math.cos(elev) * sp, Math.sin(elev) * sp, Math.cos(h) * Math.cos(elev) * sp)); },
  tp(x, z) { G.me.x = x; G.me.z = z; G.me.y = groundAt(x, z, 2, 3); G.mate.x = x - 1; G.mate.z = z + 1; G.mate.y = G.me.y; },
  start, enterInterior, pickFloor, floorsOf, placeSafe, embedded, collide, pushOutOfCars, skipIntro, workShift, addHours, G_def: () => [SHOP_DEFS, FLOOR_DEFS], enterCar, exitCar, interact, tossToMate, toggleDance, wave, swapParent, predict, nearestCar, CAR,
  PERF,
  stats() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, npcs: G.npcs.length, vis: G.npcs.filter(a => a.p.obj.visible).length, cars: G.cars.length, baby: G.baby.state, mood: G.baby.mood | 0, score: G.score }; },
});
requestAnimationFrame(frame);
boot();
