// Hailstone: a Collatz ball machine in a school sports hall (web port of the SceneKit Mac app).
import * as THREE from 'three';
import { World, W } from './world.js';
import { Physics, Body, CAT_GLASS } from './physics.js';
import { AudioSystem, bucket } from './audio.js';
import { HUD } from './hud.js';
import { palette, ballCanvas, contactCanvas, wearCanvas } from './textures.js';
import { RNG, clampf, fmt } from './util.js';

// ---------------- Collatz ----------------
const Collatz = {
  next: (n) => (n % 2 === 0 ? n / 2 : 3 * n + 1),
  sequence(n) { const s = [Math.max(1, n)]; while (s[s.length - 1] !== 1) s.push(Collatz.next(s[s.length - 1])); return s; },
  band: (n) => Math.floor(Math.log2(Math.max(1, n))) + 1,
};
const radiusOf = (n) => Math.min(0.7, 0.07 + 0.028 * Math.log2(Math.max(1, n)));
const tintOf = (n) => palette[(Collatz.band(n) - 1) % palette.length];

// ---------------- Save data ----------------
const SAVE_KEY = 'hailstone.records.v1';
const defaults = () => ({ seed: 27, longestSteps: 0, longestSeed: 0, highestPeak: 0, highestSeed: 0, spawned: 0, finished: 0, musicOn: true, volume: 0.9 });
function loadRecords() {
  try { const r = JSON.parse(localStorage.getItem(SAVE_KEY)); if (r && typeof r === 'object') return Object.assign(defaults(), r); } catch (e) { /* ignore */ }
  return defaults();
}
function saveRecords(r) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(r)); } catch (e) { /* ignore */ } }

const params = new URLSearchParams(location.search);
const TOUCH = params.has('touch') || (navigator.maxTouchPoints > 0) || matchMedia('(pointer: coarse)').matches;
if (TOUCH) document.body.classList.add('touch');

const MAX_BALLS = 420;
const VOLUME_BUDGET = W.penX * W.penZ * 4 * W.penH * 0.33;

// ---------------- Rendering setup ----------------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(2, window.devicePixelRatio || 1);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(2 * Math.atan(12 / 50) * 180 / Math.PI, window.innerWidth / window.innerHeight, 0.05, 90);

// shared ball resources
const sphereGeos = [new THREE.SphereGeometry(1, 24, 16), new THREE.SphereGeometry(1, 36, 24), new THREE.SphereGeometry(1, 52, 34)];
const texCache = new Map();
function ballTexture(n, r) {
  let e = texCache.get(n);
  if (!e) {
    const t = new THREE.CanvasTexture(ballCanvas(n, r, tintOf(n)));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    e = { t, refs: 0 };
    texCache.set(n, e);
  }
  e.refs++;
  return e.t;
}
function releaseTexture(n) {
  const e = texCache.get(n);
  if (!e) return;
  if (--e.refs <= 0) { e.t.dispose(); texCache.delete(n); }
}

// contact shadow discs (one instanced draw)
const contactMat = new THREE.ShaderMaterial({
  uniforms: { map: { value: new THREE.CanvasTexture(contactCanvas()) } },
  vertexShader: `attribute float aOp; varying vec2 vUv; varying float vOp;
    void main(){ vUv = uv; vOp = aOp; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying float vOp;
    void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, texture2D(map, vUv).a * vOp); }`,
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
});
const contactGeo = new THREE.PlaneGeometry(3.4, 3.4); contactGeo.rotateX(-Math.PI / 2);
const contactOp = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BALLS + 200), 1);
contactGeo.setAttribute('aOp', contactOp);
const contacts = new THREE.InstancedMesh(contactGeo, contactMat, MAX_BALLS + 200);
contacts.count = 0; contacts.frustumCulled = false; contacts.renderOrder = 5;
scene.add(contacts);
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3();

// Shared clear-coat wear (hairline scratches and scuffs), as in Balls.swift.
let wearTex = null;
function wearTexture() {
  if (!wearTex) { wearTex = new THREE.CanvasTexture(wearCanvas()); wearTex.anisotropy = 4; }
  return wearTex;
}

// ---------------- Ball ----------------
class Ball {
  constructor(value, chain, step, born) {
    this.value = value; this.chain = chain; this.step = step; this.born = born;
    this.r = radiusOf(value);
    this.body = new Body(this.r, 1150 * 4 / 3 * Math.PI * 0.1 * this.r * this.r);
    this.body.user = this;
    this.spawned = false;
    this.lastSound = -1;
    this.lastVel = [0, 0, 0];
    this.material = new THREE.MeshPhysicalMaterial({
      map: ballTexture(value, this.r), roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: 1, clearcoatRoughnessMap: wearTexture(),
      emissive: new THREE.Color(0, 0, 0), emissiveIntensity: 0,
    });
    const geo = sphereGeos[this.r > 0.3 ? 2 : (this.r > 0.15 ? 1 : 0)];
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.scale.setScalar(this.r);
    this.mesh.castShadow = true;
    this.mesh.userData.ball = this;
    this.flashT = null;
  }
  setOpacity(o) {
    const m = this.material, t = o < 0.999;
    if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; }
    m.opacity = t ? o : 1;
  }
  get volume() { return 4 / 3 * Math.PI * this.r ** 3; }
  get mass() { return this.body.mass; }
  pos() { return [this.body.x, this.body.y, this.body.z]; }
  flash(color, peak, duration, now) {
    this.material.emissive.copy(color);
    this.flashT = { peak, duration, t0: now };
    this.material.emissiveIntensity = peak;
  }
  sync(now) {
    const b = this.body;
    this.mesh.position.set(b.x, b.y, b.z);
    this.mesh.quaternion.set(b.qx, b.qy, b.qz, b.qw);
    if (this.flashT) {
      const k = 1 - (now - this.flashT.t0) / this.flashT.duration;
      if (k <= 0) { this.material.emissiveIntensity = 0; this.flashT = null; }
      else this.material.emissiveIntensity = this.flashT.peak * k * k;
    }
  }
  dispose() { this.material.dispose(); releaseTexture(this.value); }
}

// ---------------- Game ----------------
class Game {
  constructor() {
    this.world = new World(renderer, TOUCH);
    scene.add(this.world.root);
    scene.environment = this.world.env;
    scene.environmentIntensity = 0.75;
    this.physics = new Physics();
    this.audio = new AudioSystem();
    this.hud = new HUD(TOUCH);
    this.records = loadRecords();
    this.audio.volume = this.records.volume; this.audio.musicOn = this.records.musicOn;
    this.balls = []; this.dying = [];
    this.chains = new Map(); this.nextChain = 1; this.watched = 0;
    this.typing = '';
    this.simTime = 0; this.lastSave = 0; this.frames = 0;
    this.yaw = 0.42; this.pitch = 0.3; this.dist = 12.5;
    this.target = new THREE.Vector3(0, 0.7, 0);
    this.focus = null; this.focusPinned = false; this.cinematic = false;
    this.camPos = new THREE.Vector3(0, 3, 12); this.camRight = new THREE.Vector3(1, 0, 0);
    this.gantry = [0, 0]; this.gantryVel = [0, 0];
    this.dropQueue = []; this.dropCooldown = 0; this.wasMoving = false;
    this.slowmo = false; this.autoRain = false; this.autoT = 3;
    this.scoreDirty = true; this.scoreT = 0;
    this.soundsThisFrame = 0;
    this.rng = new RNG(Date.now() & 0x7fffffff);
    this.seedInfoCache = [0, ''];
    this.raycaster = new THREE.Raycaster();
    this.hud.setHelp(true);
    this.hud.showToast('HAILSTONE', TOUCH ? `Tap DROP for seed ${fmt(this.records.seed)}, or tap anywhere on the floor`
      : `Press SPACE to drop seed ${fmt(this.records.seed)}, or click anywhere on the floor`, '#fff', 6, 0);
    this.refreshSeedInfo();
    this.updateCamera(0);
  }

  // ---------- seed ----------
  adjustSeed(d) { this.setSeed(this.records.seed + d); }
  setSeed(v) {
    this.typing = '';
    this.records.seed = Math.max(1, Math.min(99999999, v));
    this.audio.play('tick', 0.35);
    this.refreshSeedInfo();
  }
  typeDigit(d) {
    if (this.typing.length < 8 && !(this.typing === '' && d === '0')) { this.typing += d; this.audio.play('tick', 0.4); }
    const v = parseInt(this.typing, 10); if (v) { this.records.seed = v; this.refreshSeedInfo(); }
  }
  backspace() {
    if (this.typing) { this.typing = this.typing.slice(0, -1); this.audio.play('tick', 0.3); }
    const v = parseInt(this.typing, 10); if (v) { this.records.seed = v; this.refreshSeedInfo(); }
  }
  randomSeed() {
    const famous = [27, 97, 871, 703, 6171, 77031, 837799, 9663, 230631, 626331];
    const r = this.rng.float();
    if (r < 0.12) return famous[this.rng.int(famous.length)];
    if (r < 0.35) return 200 + this.rng.int(3000);
    return 3 + this.rng.int(200);
  }
  refreshSeedInfo() {
    const s = this.records.seed;
    if (this.seedInfoCache[0] === s) return;
    const seq = Collatz.sequence(s);
    const peak = Math.max(...seq);
    this.seedInfoCache = [s, s === 1 ? 'already home: 1 is the end of every chain' : `${seq.length - 1} steps to 1  ·  peaks at ${fmt(peak)}  ·  ${seq.length} balls`];
  }

  // ---------- actions ----------
  dropSeed(five = false) {
    this.typing = '';
    if (five) for (let i = 0; i < 5; i++) this.queueDrop(this.records.seed + i, null);
    else this.queueDrop(this.records.seed, null);
  }
  toggleAuto() {
    this.autoRain = !this.autoRain; this.autoT = 0.5;
    this.hud.showToast(this.autoRain ? 'Auto-rain on' : 'Auto-rain off', this.autoRain ? 'A new random seed every few seconds' : '', '#fff', 1.6, this.simTime);
  }
  toggleSlow() { this.slowmo = !this.slowmo; this.physics.speed = this.slowmo ? 0.3 : 1; }
  toggleMusic() {
    this.records.musicOn = !this.records.musicOn;
    this.audio.setMusic(this.records.musicOn);
    this.hud.showToast(this.records.musicOn ? 'Music on' : 'Music off', '', '#fff', 1.2, this.simTime);
  }
  volume(d) {
    this.records.volume = Math.round(clampf(this.records.volume + d, 0, 1) * 10) / 10;
    this.audio.setVolume(this.records.volume);
    this.hud.showToast(`Volume ${Math.round(this.records.volume * 100)}%`, '', '#fff', 1, this.simTime);
  }
  letGo() { this.focusPinned = false; this.focus = null; }

  tapBall(b) {
    this.focus = b; this.focusPinned = true;
    const ch = this.chains.get(b.chain);
    const v = b.value;
    const next = v % 2 === 0 ? `even: next is ${fmt(v / 2)}` : (v === 1 ? 'the end of the line' : `odd: next is ${fmt(3 * v + 1)}`);
    this.hud.showToast(fmt(v), `step ${b.step} of seed ${ch ? fmt(ch.seed) : '?'}  ·  ${next}  ·  ${TOUCH ? 'tap LET GO' : 'press F'} to let go`, '#fff', 3, this.simTime);
    if (ch) { this.watched = ch.id; this.scoreDirty = true; }
  }
  tapFloor(x, z) { this.typing = ''; this.queueDrop(this.records.seed, [x, z]); }

  queueDrop(n, xz) {
    if (this.dropQueue.length >= 12) return;
    n = Math.max(1, Math.min(99999999, n));
    let p = xz;
    if (p) {
      const m = 0.25 + radiusOf(n);
      p = [clampf(p[0], -W.penX + m, W.penX - m), clampf(p[1], -W.penZ + m, W.penZ - m)];
    }
    this.dropQueue.push([n, p]);
  }

  updateGantry(dt) {
    this.dropCooldown -= dt;
    if (this.autoRain) {
      this.autoT -= dt;
      const running = [...this.chains.values()].filter(c => !c.done).length;
      if (this.autoT <= 0 && running < 4 && this.dropQueue.length === 0) {
        this.autoT = this.rng.range(4, 8);
        this.queueDrop(this.randomSeed(), [this.rng.range(-4, 4), this.rng.range(-2.6, 2.6)]);
      }
    }
    let goal = this.gantry;
    if (this.dropQueue.length) goal = this.dropQueue[0][1] || this.gantry;
    const dx = goal[0] - this.gantry[0], dz = goal[1] - this.gantry[1];
    const dl = Math.hypot(dx, dz);
    let des = [0, 0];
    if (dl > 0.001) { const s = Math.min(3.0, dl * 2.2) / dl; des = [dx * s, dz * s]; }
    const k = Math.min(1, dt * 5);
    this.gantryVel[0] += (des[0] - this.gantryVel[0]) * k;
    this.gantryVel[1] += (des[1] - this.gantryVel[1]) * k;
    this.gantry[0] += this.gantryVel[0] * dt; this.gantry[1] += this.gantryVel[1] * dt;
    this.world.setGantry(this.gantry[0], this.gantry[1]);
    const speed = Math.hypot(this.gantryVel[0], this.gantryVel[1]);
    this.audio.motor = Math.min(1, speed / 2.5);
    const moving = speed > 0.08;
    this.world.beacon.emissiveIntensity = moving ? (Math.sin(this.simTime * 12) > 0 ? 4 : 0.2) : 0;
    if (this.wasMoving && !moving) this.audio.play('gantry_stop', 0.5, this.pan([this.gantry[0], 4, this.gantry[1]]));
    this.wasMoving = moving;
    if (this.dropQueue.length && dl < 0.03 && speed < 0.08 && this.dropCooldown <= 0) {
      const [n] = this.dropQueue.shift();
      this.dropCooldown = 0.45;
      this.release(n);
    }
  }

  release(n) {
    const id = this.nextChain++;
    const seq = Collatz.sequence(n);
    this.chains.set(id, { id, seed: n, expected: seq, values: [n], done: false, peak: n, expPeak: Math.max(...seq) });
    this.watched = id; this.scoreDirty = true;
    const b = new Ball(n, id, 0, this.simTime);
    const pos = [this.gantry[0], W.nozzleY - b.r - 0.03, this.gantry[1]];
    this.add(b, pos, [0, -0.6, 0], [this.rng.range(-2, 2), 0, this.rng.range(-2, 2)]);
    this.records.spawned++;
    this.hud.setHelp(false);
    this.audio.play('drop', 0.8, this.pan(pos));
    if (!this.focusPinned) this.focus = b;
    this.hud.pushFeed(`SEED ${fmt(n)}`, '#fff');
  }

  add(b, p, v, spin) {
    const body = b.body;
    body.x = p[0]; body.y = p[1]; body.z = p[2];
    body.vx = v[0]; body.vy = v[1]; body.vz = v[2];
    body.wx = spin[0]; body.wy = spin[1]; body.wz = spin[2];
    tmpQ.setFromAxisAngle(tmpV.set(this.rng.range(-1, 1), this.rng.range(-1, 1) + 0.01, this.rng.range(-1, 1)).normalize(), this.rng.range(0, 6.28));
    body.qx = tmpQ.x; body.qy = tmpQ.y; body.qz = tmpQ.z; body.qw = tmpQ.w;
    b.lastVel = [...v];
    this.physics.add(body);
    scene.add(b.mesh);
    // no scale-in (the collider would swell into its neighbours): it fades in from 0.2 over 0.1 s
    b.setOpacity(0.2); b.fadeIn = 0;
    b.sync(this.simTime);
    this.balls.push(b);
  }

  remove(b, animated) {
    const i = this.balls.indexOf(b); if (i >= 0) this.balls.splice(i, 1);
    if (this.focus === b) { this.focus = null; this.focusPinned = false; }
    this.physics.remove(b.body);
    if (animated) this.dying.push({ b, t: 0 });
    else { scene.remove(b.mesh); b.dispose(); }
  }

  clearAll() {
    for (const b of [...this.balls]) this.remove(b, true);
    this.chains.clear();
    this.dropQueue.length = 0;
    this.watched = 0; this.scoreDirty = true;
    this.audio.play('clear', 0.8);
    this.hud.setGraph('Drop a seed to begin', [], 1, 1);
  }

  // ---------- contacts, bounces, births ----------
  handleContacts() {
    for (const c of this.physics.events) {
      const a = c.a.user, b = c.b ? c.b.user : null;
      if (!a || !a.body.alive) continue;
      if (b) {
        if (!b.body.alive) continue;
        const s = c.s;
        const small = a.r < b.r ? a : b;
        if (s > 0.3 && this.simTime - Math.max(a.lastSound, b.lastSound) > 0.045) {
          a.lastSound = this.simTime; b.lastSound = this.simTime;
          const heavy = Math.min(1, (a.r + b.r) * 1.5);
          this.sound(`clack_${bucket(small.r)}`, s, 0.55 + 0.45 * heavy, [c.x, c.y, c.z]);
        }
        this.impact(a, s); this.impact(b, s);
        continue;
      }
      const s = c.s;
      if (s > 0.25 && this.simTime - a.lastSound > 0.045) {
        a.lastSound = this.simTime;
        const weight = 0.5 + 0.5 * Math.min(1, a.r * 2.2);
        if (c.cat === CAT_GLASS) this.sound('glass', s, weight, [c.x, c.y, c.z]);
        else this.sound(`bounce_${bucket(a.r)}`, s, weight, [c.x, c.y, c.z]);
      }
      this.impact(a, s);
    }
    this.physics.events.length = 0;
  }

  sound(name, speed, weight, p) {
    if (this.soundsThisFrame >= 7) return;
    this.soundsThisFrame++;
    const d = Math.hypot(p[0] - this.camPos.x, p[1] - this.camPos.y, p[2] - this.camPos.z);
    const v = Math.pow(Math.min(1, speed / 6), 1.1) * weight * 1.25 / (1 + 0.07 * d);
    this.audio.play(name, v, this.pan(p), d);
  }

  pan(p) {
    const dx = p[0] - this.camPos.x, dy = p[1] - this.camPos.y, dz = p[2] - this.camPos.z;
    const l = Math.hypot(dx, dy, dz);
    if (l < 0.01) return 0;
    return clampf((dx * this.camRight.x + dy * this.camRight.y + dz * this.camRight.z) / l * 0.9, -0.9, 0.9);
  }

  impact(b, speed) {
    if (b.spawned || this.simTime - b.born <= 0.22 || speed <= 0.45) return;
    this.birth(b);
  }

  birth(parent) {
    parent.spawned = true;
    const ch = this.chains.get(parent.chain);
    if (!ch) return;
    const p = parent.pos();
    if (parent.value === 1) {
      ch.done = true;
      parent.flash(new THREE.Color().setRGB(1, 0.75, 0.25, THREE.SRGBColorSpace), 2.4, 2.2, this.simTime);
      this.audio.play('one', 0.8, this.pan(p));
      const steps = ch.values.length - 1;
      this.records.finished++;
      let sub = `${steps} steps  ·  peak ${fmt(ch.peak)}`;
      if (steps > this.records.longestSteps) { this.records.longestSteps = steps; this.records.longestSeed = ch.seed; sub += '  ·  NEW LONGEST'; }
      if (ch.peak > this.records.highestPeak) { this.records.highestPeak = ch.peak; this.records.highestSeed = ch.seed; sub += '  ·  NEW HIGHEST'; }
      this.hud.showToast(`${fmt(ch.seed)} reached 1`, sub, 'rgb(255,217,115)', 4, this.simTime);
      this.hud.pushFeed(`1 ✓  seed ${fmt(ch.seed)} home`, 'rgb(255,204,77)');
      this.audio.pushNote(0);
      this.scoreDirty = true;
      return;
    }
    const rng = this.rng;
    const odd = parent.value % 2 === 1;
    const nv = Collatz.next(parent.value);
    const child = new Ball(nv, ch.id, parent.step + 1, this.simTime);
    const up = odd ? rng.range(3.5, 4.1) : rng.range(2.8, 3.3);
    const ang = rng.range(0, 2 * Math.PI);
    const hr = rng.range(0.3, 0.9);
    let hx = Math.cos(ang) * hr - p[0] / W.penX * 0.9, hz = Math.sin(ang) * hr - p[2] / W.penZ * 0.9;
    const hl = Math.hypot(hx, hz);
    if (hl > 1.2) { hx *= 1.2 / hl; hz *= 1.2 / hl; }
    const cr = child.r;
    const apex = W.penH - cr - 0.2;
    const pos = [p[0], p[1] + parent.r + cr + 0.03, p[2]];
    pos[0] = clampf(pos[0], -W.penX + cr + 0.02, W.penX - cr - 0.02);
    pos[2] = clampf(pos[2], -W.penZ + cr + 0.02, W.penZ - cr - 0.02);
    pos[1] = Math.min(pos[1], apex);
    const headroom = Math.max(0, apex - pos[1]);
    let vy = Math.min(up, Math.sqrt(2 * 9.81 * headroom));
    if (headroom < 0.1) vy = 0.2;
    const flight = (vy + Math.sqrt(vy * vy + 2 * 9.81 * Math.max(0, pos[1] - cr))) / 9.81;
    const roomX = W.penX - cr - Math.abs(pos[0]), roomZ = W.penZ - cr - Math.abs(pos[2]);
    if (hx * pos[0] > 0) hx = Math.sign(hx) * Math.min(Math.abs(hx), roomX / Math.max(flight, 0.1));
    if (hz * pos[2] > 0) hz = Math.sign(hz) * Math.min(Math.abs(hz), roomZ / Math.max(flight, 0.1));
    this.add(child, pos, [hx, vy, hz], [rng.range(-6, 6), rng.range(-3, 3), rng.range(-6, 6)]);
    const recoil = Math.min(1, child.mass / Math.max(parent.mass, 0.01)) * 1.2;
    parent.body.vy -= recoil;
    parent.flash(odd ? new THREE.Color().setRGB(1, 0.55, 0.2, THREE.SRGBColorSpace) : new THREE.Color().setRGB(0.45, 0.7, 1, THREE.SRGBColorSpace), 0.3, 0.4, this.simTime);
    const dcam = Math.hypot(pos[0] - this.camPos.x, pos[1] - this.camPos.y, pos[2] - this.camPos.z);
    this.audio.play(`pop_${odd ? 'odd' : 'even'}_${bucket(child.r)}`, 0.55 / (1 + 0.05 * dcam), this.pan(pos));
    this.audio.pushNote(Math.floor(Math.log2(nv) * 0.75));
    ch.values.push(nv);
    ch.peak = Math.max(ch.peak, nv);
    this.records.spawned++;
    if (!this.focusPinned && ch.id === this.watched) this.focus = child;
    if (ch.id === this.watched) this.scoreDirty = true;
    this.hud.pushFeed(odd ? `${fmt(parent.value)} ×3+1 → ${fmt(nv)}` : `${fmt(parent.value)} ÷2 → ${fmt(nv)}`,
      odd ? 'rgb(255,168,89)' : 'rgb(153,204,255)');
  }

  // ---------- per-frame ball upkeep ----------
  updateBalls(dt) {
    let roll = 0, rollR = 0, rollW = 0;
    const stale = [];
    for (const b of [...this.balls]) {
      const body = b.body;
      b.lastVel[0] = body.vx; b.lastVel[1] = body.vy; b.lastVel[2] = body.vz;
      if (body.y < -3) { stale.push(b); continue; }
      if (!b.spawned && this.simTime - b.born > 3.5) this.birth(b);
      if (Math.abs(body.y - b.r) < 0.03 && Math.abs(body.vy) < 0.4) {
        const s = Math.hypot(body.vx, body.vz);
        const d = Math.hypot(body.x - this.camPos.x, body.y - this.camPos.y, body.z - this.camPos.z);
        const w = s * b.r * 2 / (1 + 0.05 * d);
        roll += w; rollR += b.r * w; rollW += w;
      }
    }
    for (const b of stale) this.remove(b, false);
    let vol = this.balls.reduce((a, b) => a + b.volume, 0);
    let excess = this.balls.length - MAX_BALLS;
    if (excess > 0 || vol > VOLUME_BUDGET) {
      for (const b of [...this.balls]) {
        if (!(excess > 0 || vol > VOLUME_BUDGET)) break;
        if (b.spawned && b !== this.focus) { vol -= b.volume; excess--; this.remove(b, true); }
      }
    }
    this.audio.roll = Math.min(1, roll * 0.9);
    this.audio.rollPitch = rollW > 0 ? clampf((rollR / rollW - 0.07) / 0.4, 0, 1) : 0;
    if (this.focus && !this.balls.includes(this.focus)) this.focus = null;

    // meshes, dying animations, contact discs
    let ci = 0;
    const setDisc = (x, y, z, r, extraOp) => {
      const h = Math.max(0, y - r);
      const k = Math.max(0, 1 - h / (r * 2.5));
      if (k <= 0.01 || ci >= contacts.instanceMatrix.count) return;
      const sc = r * (1 + (1 - k) * 0.6);
      tmpM.compose(tmpV.set(x, 0.006, z), tmpQ.identity(), tmpS.set(sc, 1, sc));
      contacts.setMatrixAt(ci, tmpM);
      contactOp.array[ci] = k * k * 0.85 * extraOp;
      ci++;
    };
    for (const b of this.balls) {
      if (b.fadeIn != null) { b.fadeIn += dt; b.setOpacity(Math.min(1, 0.2 + 0.8 * b.fadeIn / 0.1)); if (b.fadeIn >= 0.1) b.fadeIn = null; }
      b.sync(this.simTime); setDisc(b.body.x, b.body.y, b.body.z, b.r, 1); }
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i];
      d.t += dt;
      const k = Math.max(0, 1 - d.t / 0.6);
      d.b.mesh.scale.setScalar(Math.max(0.01, d.b.r * k));
      d.b.setOpacity(k);
      if (d.b.flashT) d.b.sync(this.simTime);
      setDisc(d.b.body.x, d.b.body.y, d.b.body.z, d.b.r, k);
      if (k <= 0) { scene.remove(d.b.mesh); d.b.dispose(); this.dying.splice(i, 1); }
    }
    contacts.count = ci;
    contacts.instanceMatrix.needsUpdate = true;
    contactOp.needsUpdate = true;
  }

  // ---------- camera ----------
  updateCamera(dt) {
    if (this.cinematic) this.yaw += dt * 0.08;
    const want = new THREE.Vector3(0, 0.7, 0);
    if (this.focus) {
      const [x, y, z] = this.focus.pos();
      if (this.focusPinned) want.set(x, y, z);
      else want.lerp(new THREE.Vector3(x, Math.max(0.5, y), z), 0.4);
    }
    this.target.lerp(want, Math.min(1, dt * (this.focusPinned ? 4 : 1.2)));
    const cp = Math.cos(this.pitch);
    const pos = new THREE.Vector3(cp * Math.sin(this.yaw), Math.sin(this.pitch), cp * Math.cos(this.yaw)).multiplyScalar(this.dist).add(this.target);
    pos.x = clampf(pos.x, -W.halfX + 0.5, W.halfX - 0.5);
    pos.z = clampf(pos.z, -W.halfZ + 0.5, W.halfZ - 0.5);
    pos.y = clampf(pos.y, 0.25, W.ceiling - 1.5);
    camera.position.copy(pos);
    camera.lookAt(this.target);
    this.camPos.copy(pos);
    this.camRight.setFromMatrixColumn(camera.matrixWorld, 0);
  }

  orbit(dx, dy) {
    if (dx !== 0 || dy !== 0) this.cinematic = false;
    this.yaw -= dx * 0.006;
    this.pitch = clampf(this.pitch + dy * 0.005, 0.04, 1.45);
  }
  zoom(sc) { this.dist = clampf(this.dist * Math.exp(-sc * 0.9), 1.5, 26); }

  // ---------- HUD + scoreboard ----------
  updateHUD() {
    const r = this.records;
    this.refreshSeedInfo();
    const flags = [];
    if (this.slowmo) flags.push('SLOW-MO');
    if (this.autoRain) flags.push('AUTO-RAIN');
    if (this.cinematic) flags.push('CINEMATIC');
    if (!r.musicOn) flags.push('MUSIC OFF');
    if (this.dropQueue.length) flags.push(`QUEUED ${this.dropQueue.length}`);
    this.hud.update({
      seedText: fmt(r.seed), typing: this.typing !== '', seedInfo: this.seedInfoCache[1],
      balls: this.balls.length, maxBalls: MAX_BALLS,
      running: [...this.chains.values()].filter(c => !c.done).length,
      longest: r.longestSteps > 0 ? `LONGEST  ${r.longestSteps} steps (seed ${fmt(r.longestSeed)})` : 'LONGEST  –',
      highest: r.highestPeak > 0 ? `HIGHEST  ${fmt(r.highestPeak)} (seed ${fmt(r.highestSeed)})` : 'HIGHEST  –',
      spawned: r.spawned, flags,
    }, this.simTime);
    this.scoreT -= 1 / 60;
    if (this.scoreDirty && this.scoreT <= 0) {
      this.scoreDirty = false; this.scoreT = 0.12;
      const ch = this.chains.get(this.watched);
      if (ch) {
        this.hud.setGraph(`SEED ${fmt(ch.seed)}${ch.done ? '  ·  reached 1' : ''}`, ch.values, ch.expected.length, ch.expPeak);
        this.world.setScoreboard(ch.seed, ch.values.length - 1, ch.expected.length - 1, ch.values[ch.values.length - 1], ch.peak);
      } else {
        this.world.setScoreboard(null, 0, 0, null, 0);
      }
    }
    if (TOUCH) ui.refresh();
  }

  frame(dt) {
    this.simTime += dt; this.frames++;
    this.soundsThisFrame = 0;
    this.updateGantry(dt);
    this.physics.step(dt);
    this.handleContacts();
    this.updateBalls(dt);
    this.updateCamera(dt);
    this.world.updateDust(dt);
    this.updateHUD();
    this.audio.updateAmbient();
    if (this.simTime - this.lastSave > 30) {
      this.lastSave = this.simTime;
      saveRecords(this.records); this.hud.flashSaved(this.simTime);
    }
  }

  pick(clientX, clientY) {
    const ndc = new THREE.Vector2(clientX / window.innerWidth * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, camera);
    const hits = this.raycaster.intersectObjects(this.balls.map(b => b.mesh), false);
    if (hits.length) { this.tapBall(hits[0].object.userData.ball); return; }
    const ray = this.raycaster.ray;
    if (ray.direction.y < -1e-4) {
      const t = -ray.origin.y / ray.direction.y;
      const x = ray.origin.x + ray.direction.x * t, z = ray.origin.z + ray.direction.z * t;
      if (Math.abs(x) < W.halfX && Math.abs(z) < W.halfZ) this.tapFloor(x, z);
    }
  }

  // dev/test helpers
  devPile(seed) {
    const seq = Collatz.sequence(seed);
    const id = this.nextChain++;
    this.chains.set(id, { id, seed, expected: seq, values: seq.slice(), done: false, peak: Math.max(...seq), expPeak: Math.max(...seq) });
    this.watched = id;
    seq.forEach((v, i) => {
      const b = new Ball(v, id, i, this.simTime);
      b.spawned = i < seq.length - 1;
      const a = i * 2.4, rr = 0.6 + i * 0.035;
      this.add(b, [Math.cos(a) * Math.min(rr, 4.2), b.r + 0.4 + (i % 5) * 0.9, Math.sin(a) * Math.min(rr * 0.7, 2.9)], [0, 0, 0], [0, 0, 0]);
    });
    this.scoreDirty = true;
    this.hud.setHelp(false);
  }
}

// ---------------- UI wiring ----------------
let game = null;
const ui = {
  keypadOpen: false,
  refresh() {
    const g = game, r = g.records;
    const tog = (id, on) => { const e = document.getElementById(id); if (e && e.classList.contains('on') !== on) e.classList.toggle('on', on); };
    tog('b_auto', g.autoRain); tog('b_slow', g.slowmo); tog('b_cine', g.cinematic); tog('b_music', r.musicOn); tog('b_hud', g.hud.visible);
    const ds = document.getElementById('dropseed'); const t = fmt(r.seed); if (ds.textContent !== t) ds.textContent = t;
    const lg = document.getElementById('letgo'); const show = g.focusPinned ? 'flex' : 'none'; if (lg.style.display !== show) lg.style.display = show;
    if (this.keypadOpen) { const kd = document.getElementById('kpdisp'); const s = g.typing || ''; if (kd.textContent !== s) kd.textContent = s; }
  },
  openKeypad() { this.keypadOpen = true; game.typing = ''; document.getElementById('keypad').style.display = 'block'; this.refresh(); },
  closeKeypad() { this.keypadOpen = false; document.getElementById('keypad').style.display = 'none'; },
};

function action(act) {
  const g = game;
  switch (act) {
    case 'drop': g.dropSeed(false); break;
    case 'drop5': g.dropSeed(true); break;
    case 'minus': g.adjustSeed(-1); break;
    case 'plus': g.adjustSeed(1); break;
    case 'half': g.setSeed(Math.floor(g.records.seed / 2)); break;
    case 'double': g.setSeed(g.records.seed * 2); break;
    case 'random': g.setSeed(g.randomSeed()); break;
    case 'keypad': ui.openKeypad(); break;
    case 'auto': g.toggleAuto(); break;
    case 'slow': g.toggleSlow(); break;
    case 'cine': g.cinematic = !g.cinematic; break;
    case 'music': g.toggleMusic(); break;
    case 'voldown': g.volume(-0.1); break;
    case 'volup': g.volume(0.1); break;
    case 'clear': g.clearAll(); break;
    case 'hud': g.hud.visible = !g.hud.visible; break;
    case 'help': g.hud.toggleHelp(); break;
    case 'letgo': g.letGo(); break;
  }
}

function wireUI() {
  // audio unlock on the very first gesture
  const unlock = () => { game.audio.start(); };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('touchend', unlock, true);
  window.addEventListener('keydown', unlock, true);

  // touch buttons, with hold-to-repeat for ±1
  for (const el of document.querySelectorAll('#controls .btn')) {
    const act = el.dataset.act;
    let timer = null, held = 0;
    const stop = () => { clearTimeout(timer); timer = null; el.classList.remove('pressed'); };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      el.classList.add('pressed');
      action(act);
      if (act === 'minus' || act === 'plus') {
        held = 0;
        const rep = () => { held++; game.adjustSeed((act === 'plus' ? 1 : -1) * (held > 15 ? 10 : 1)); timer = setTimeout(rep, held > 6 ? 60 : 110); };
        timer = setTimeout(rep, 420);
      }
    });
    el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop); el.addEventListener('pointerleave', stop);
  }
  for (const el of document.querySelectorAll('#kpgrid .btn')) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const k = el.dataset.k;
      if (/^\d$/.test(k)) game.typeDigit(k);
      else if (k === 'back') game.backspace();
      else if (k === 'clear') { game.typing = ''; }
      else if (k === 'ok') { game.typing = ''; ui.closeKeypad(); }
      else if (k === 'cancel') { game.typing = ''; ui.closeKeypad(); }
      else if (k === 'drop') { ui.closeKeypad(); game.dropSeed(false); }
      ui.refresh();
    });
  }
  document.getElementById('keypad').addEventListener('pointerdown', (e) => e.stopPropagation());
  const help = document.getElementById('help');
  help.addEventListener('pointerdown', (e) => { e.stopPropagation(); game.hud.setHelp(false); });
  document.getElementById('seed').addEventListener('pointerdown', (e) => { if (TOUCH) { e.stopPropagation(); ui.openKeypad(); } });

  // canvas gestures: drag to orbit, pinch to zoom, tap to aim/drop or follow a ball
  const pts = new Map();
  let moved = 0, pinchD = 0, multi = false;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { moved = 0; multi = false; }
    if (pts.size === 2) { multi = true; const [a, b] = [...pts.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 1) {
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > (e.pointerType === 'mouse' ? 5 : 10)) game.orbit(dx * (e.pointerType === 'mouse' ? 1 : 1.15), dy * (e.pointerType === 'mouse' ? 1 : 1.15));
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchD > 0 && d > 0) game.dist = clampf(game.dist * pinchD / d, 1.5, 26);
      pinchD = d;
    }
  });
  const end = (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    pts.delete(e.pointerId);
    if (e.type === 'pointerup' && pts.size === 0 && !multi && moved < (e.pointerType === 'mouse' ? 5 : 10)) game.pick(e.clientX, e.clientY);
    if (pts.size < 2) pinchD = 0;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); game.zoom(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025)); }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // iOS: block the page from scrolling/zooming
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey) return;
    const g = game, k = e.key;
    if (e.repeat && !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace'].includes(k)) { e.preventDefault(); return; }
    if (/^[0-9]$/.test(k)) { g.typeDigit(k); if (ui.keypadOpen) ui.refresh(); return; }
    switch (k) {
      case ' ': case 'Enter': if (ui.keypadOpen) ui.closeKeypad(); g.dropSeed(e.shiftKey); break;
      case 'Backspace': g.backspace(); break;
      case 'Escape': g.typing = ''; g.hud.setHelp(false); ui.closeKeypad(); break;
      case 'ArrowUp': g.adjustSeed(e.shiftKey ? 10 : 1); break;
      case 'ArrowDown': g.adjustSeed(e.shiftKey ? -10 : -1); break;
      case 'ArrowLeft': g.setSeed(Math.floor(g.records.seed / 2)); break;
      case 'ArrowRight': g.setSeed(g.records.seed * 2); break;
      case 'Tab': g.hud.visible = !g.hud.visible; break;
      case '-': case '_': g.volume(-0.1); break;
      case '=': case '+': g.volume(0.1); break;
      default:
        switch (k.toLowerCase()) {
          case 'r': g.setSeed(g.randomSeed()); break;
          case 'a': g.toggleAuto(); break;
          case 't': g.toggleSlow(); break;
          case 'c': g.clearAll(); break;
          case 'm': g.toggleMusic(); break;
          case 'h': g.hud.toggleHelp(); break;
          case 'v': g.cinematic = !g.cinematic; break;
          case 'f': g.letGo(); break;
          default: return;
        }
    }
    e.preventDefault();
  });

  const save = () => saveRecords(game.records);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  window.addEventListener('resize', onResize);
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  game?.hud.resize();
}

// adaptive resolution: drop the pixel ratio if the iPad can't keep up
let perfAcc = 0, perfN = 0, perfCooldown = 3;
function adapt(dt) {
  if (perfCooldown > 0) { perfCooldown -= dt; return; }
  perfAcc += dt; perfN++;
  if (perfN >= 90) {
    const avg = perfAcc / perfN;
    if (avg > 0.024 && pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio - 0.25);
      renderer.setPixelRatio(pixelRatio); onResize();
      perfCooldown = 2;
    }
    perfAcc = 0; perfN = 0;
  }
}

let last = 0;
function loop(t) {
  requestAnimationFrame(loop);
  const now = t / 1000;
  const dt = last === 0 ? 1 / 60 : Math.min(0.05, now - last);
  last = now;
  game.frame(dt);
  renderer.render(scene, camera);
  adapt(dt);
}

function boot() {
  game = new Game();
  window.__game = game;
  wireUI();
  onResize();
  if (params.has('pile')) game.devPile(parseInt(params.get('pile'), 10) || 27);
  if (params.has('nohelp')) game.hud.setHelp(false);
  renderer.compile(scene, camera);
  document.getElementById('loading').style.display = 'none';
  requestAnimationFrame(loop);
}
// let the loading card paint before the texture work
requestAnimationFrame(() => setTimeout(boot, 30));
