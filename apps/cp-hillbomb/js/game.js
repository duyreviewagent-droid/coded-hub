// The game: flow, ball physics, traffic, coins, camera, audio hooks (Game.swift).
import * as THREE from 'three';
import { World, setCoinMatrices } from './world.js';
import * as Md from './models.js';
import * as T from './tex.js';
import { HUD } from './hud.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { RNG, clampf, mixf, grade, blockLen, interLen, laneX, humpHeight } from './util.js';

const { skins } = T;
const SAVE_KEY = 'hillbomb.save.v1';

function loadSave() {
  const s = { bank: 0, best: 0, owned: skins.map(() => false), equipped: 0, musicOn: true, runs: 0, totalCoins: 0, totalDistance: 0 };
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (d) {
      if (Number.isFinite(d.bank)) s.bank = d.bank;
      if (Number.isFinite(d.best)) s.best = d.best;
      if (Array.isArray(d.owned)) d.owned.forEach((v, i) => { if (i < s.owned.length) s.owned[i] = !!v; });
      if (Number.isFinite(d.equipped)) s.equipped = Math.min(skins.length - 1, Math.max(0, d.equipped | 0));
      if (typeof d.musicOn === 'boolean') s.musicOn = d.musicOn;
      if (Number.isFinite(d.runs)) s.runs = d.runs;
      if (Number.isFinite(d.totalCoins)) s.totalCoins = d.totalCoins;
      if (Number.isFinite(d.totalDistance)) s.totalDistance = d.totalDistance;
    }
  } catch (e) {}
  s.owned[0] = true;
  if (!s.owned[s.equipped]) s.equipped = 0;
  return s;
}

// ---------------------------------------------------------------- particles

const PVERT = `
attribute vec4 aColor; attribute float aSize;
uniform float uScale; varying vec4 vColor;
void main() { vColor = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(256.0, aSize * uScale / max(0.1, -mv.z)); gl_Position = projectionMatrix * mv; }`;
const PFRAG = `
uniform sampler2D uMap; varying vec4 vColor;
void main() { vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vColor.rgb, vColor.a * t.a); if (gl_FragColor.a < 0.004) discard; }`;

class Particles {
  constructor(scene, opt, max = 400) {
    this.o = opt; this.max = max;
    this.p = []; // {x,y,z,vx,vy,vz,t,life,size}
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.colA = new Float32Array(max * 4); this.sizeA = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.colA, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.sizeA, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.uniforms = { uScale: { value: 400 }, uMap: { value: T.softDot(32, opt.add ? 0.6 : 0) } };
    const m = new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, uniforms: this.uniforms, transparent: true, depthWrite: false,
      blending: opt.add ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    const c = new THREE.Color().setRGB(opt.color[0], opt.color[1], opt.color[2], THREE.SRGBColorSpace);
    this.rgb = [c.r, c.g, c.b]; this.alpha = opt.color[3] ?? 1;
  }
  emit(wp, count) {
    const o = this.o;
    const spread = o.spread * Math.PI / 180;
    for (let i = 0; i < count; i++) {
      if (this.p.length >= this.max) this.p.shift();
      // direction within a cone around world up
      const cosA = 1 - Math.random() * (1 - Math.cos(Math.min(Math.PI, spread)));
      const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA)), ph = Math.random() * Math.PI * 2;
      const sp = o.vel * (1 + (Math.random() * 2 - 1) * 0.6);
      this.p.push({ x: wp.x, y: wp.y, z: wp.z, vx: Math.cos(ph) * sinA * sp, vy: cosA * sp, vz: Math.sin(ph) * sinA * sp,
        t: 0, life: o.life * (1 + (Math.random() * 2 - 1) * 0.4), size: o.size * (1 + (Math.random() * 2 - 1) * 0.5) });
    }
  }
  shift(dx, dy, dz) { for (const q of this.p) { q.x += dx; q.y += dy; q.z += dz; } }
  update(dt, scale) {
    this.uniforms.uScale.value = scale;
    const g = this.o.grav;
    let n = 0;
    const keep = [];
    for (const q of this.p) {
      q.t += dt;
      if (q.t >= q.life) continue;
      q.vy += g * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      keep.push(q);
      const u = q.t / q.life;
      const a = (u < 0.5 ? 1 - 0.4 * u : 0.8 * (1 - (u - 0.5) * 2)) * this.alpha;
      this.pos[n * 3] = q.x; this.pos[n * 3 + 1] = q.y; this.pos[n * 3 + 2] = q.z;
      this.colA[n * 4] = this.rgb[0]; this.colA[n * 4 + 1] = this.rgb[1]; this.colA[n * 4 + 2] = this.rgb[2]; this.colA[n * 4 + 3] = a;
      this.sizeA[n] = q.size;
      n++;
    }
    this.p = keep;
    const geo = this.points.geometry;
    geo.setDrawRange(0, n);
    if (n) { geo.attributes.position.needsUpdate = true; geo.attributes.aColor.needsUpdate = true; geo.attributes.aSize.needsUpdate = true; }
  }
}

// ---------------------------------------------------------------- traffic

class TCar {
  constructor(node, type, x, z, v, cross, dir, lane) {
    this.node = node; this.type = type; this.dims = Md.carDims(type);
    this.x = x; this.z = z; this.v = v; this.vWant = v; this.cross = cross; this.dir = dir; this.lane = lane;
    this.relSign = 0; this.honked = false; this.whooshed = false; this.screeched = false;
  }
  get vel() { return this.cross ? [this.dir * this.v, 0, 0] : [0, 0, -this.v]; }
  get lo() { const d = this.dims; return this.cross ? [this.x - d.len / 2, 0, this.z - d.wid / 2] : [this.x - d.wid / 2, 0, this.z - d.len / 2]; }
  get hi() { const d = this.dims; return this.cross ? [this.x + d.len / 2, d.hgt, this.z + d.wid / 2] : [this.x + d.wid / 2, d.hgt, this.z + d.len / 2]; }
}

const _v3 = new THREE.Vector3(), _v3b = new THREE.Vector3(), _q = new THREE.Quaternion(), _axis = new THREE.Vector3();
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

export class Game {
  constructor(glCanvas, hudCanvas) {
    this.glCanvas = glCanvas;
    this.hud = new HUD(hudCanvas);
    this.input = new Input(hudCanvas, this.hud);
    this.hud.input = this.input;
    this.audio = new Audio();
    this.input.onFirstGesture = () => { this.audio.unlock(); };
    this.input.jumpFlash = 0;
    this.save = loadSave();
    this.phase = 'loading'; this.phaseT = 0;
    this.R = 0.5;
    this.rng = new RNG((Date.now() & 0x7fffffff) ^ 0x5bd1e995);
    this.p = { x: 0, y: 0.5, z: -16 }; this.v = { x: 0, y: 0, z: 0 };
    this.grounded = true; this.airT = 0; this.lastSurface = 0; this.coyote = 0;
    this.startZ = -16; this.steer = 0;
    this.skinIdx = this.save.equipped; this.shopIdx = this.skinIdx;
    this.coinsRun = 0; this.closeCalls = 0; this.topSpeed = 0; this.coinStreak = 0; this.coinStreakT = 0;
    this.cars = []; this.debris = []; this.pickups = [];
    this.spawnDown = 1; this.spawnUp = 2;
    this.crashCause = ''; this.timeScale = 1; this.shake = 0;
    this.bumpCD = 0; this.scrapeCD = 0; this.curbCD = 0;
    this.newBestShown = false; this.runTime = 0;
    this.camPos = new THREE.Vector3(0, 3, 0); this.camLook = new THREE.Vector3(0, 0, -10); this.camFov = 62;
    this.titleOrbit = 0; this.simTime = 0; this.lastSave = 0;
    this.lastGroundH = 0; this.spinRate = 0; this.spinAxis = new THREE.Vector3(1, 0, 0);
    this.autopilot = /[?&]autopilot=1/.test(location.search);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.frameTimes = []; this.perfT = 0; this.fps = 60;
    this.warmQueue = []; this.warmGen = null;
  }

  async init() {
    this.hud.setMode('loading');
    this.resize();
    window.addEventListener('resize', () => this.resize());
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.glCanvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(this.dpr);
    r.setSize(window.innerWidth, window.innerHeight, false);
    // SceneKit camera grade (saturation 1.08, contrast 0.1) folded into the tone-mapping step: no extra pass
    THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
      'vec3 CustomToneMapping( vec3 color ) { return color; }',
      `vec3 CustomToneMapping( vec3 color ) {
        vec3 c = ACESFilmicToneMapping( color );
        float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
        c = max( vec3( 0.0 ), mix( vec3( l ), c, 1.08 ) );
        vec3 g = pow( c, vec3( 1.0 / 2.2 ) );
        g = ( g - 0.5 ) * 1.1 + 0.5;
        return pow( clamp( g, 0.0, 1.0 ), vec3( 2.2 ) );
      }`);
    r.toneMapping = THREE.CustomToneMapping;
    r.toneMappingExposure = 0.95;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    T.TexCfg.aniso = Math.min(8, r.capabilities.getMaxAnisotropy());
    const step = async f => { this.hud.loading = f; this.hud.draw({}); await new Promise(res => setTimeout(res, 0)); };
    await step(0.02);
    await Md.initMats(step);
    this.setupScene();
    await step(0.95);
    this.world.difficultyAt = d => this.difficulty(d);
    this.applySkin(this.skinIdx);
    this.resetRun(this.rng.next());
    this.enter('title');
    // render once so shaders compile before the first interaction
    this.renderer.compile(this.scene, this.camera);
    for (let i = 0; i < skins.length; i++) if (i !== this.skinIdx) this.warmQueue.push(i);
    this.last = performance.now();
    window.addEventListener('pagehide', () => this.saveNow(false));
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.saveNow(false); if (this.phase === 'run') this.enter('paused'); } });
    requestAnimationFrame(t => this.frame(t));
  }

  resize() {
    const W = window.innerWidth, H = window.innerHeight;
    this.hud.layout(W, H, Math.min(2, window.devicePixelRatio || 1));
    if (this.renderer) {
      this.renderer.setSize(W, H, false);
      this.camera.aspect = W / H;
      this.camera.updateProjectionMatrix();
    }
  }

  setupScene() {
    const scene = this.scene = new THREE.Scene();
    const cam = this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 1400);
    scene.add(cam);
    const sky = T.sky();
    scene.background = sky;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pm.fromEquirectangular(sky);
    scene.environment = this.envRT.texture;
    scene.environmentIntensity = 1.25;   // lightingEnvironment.intensity
    pm.dispose();
    scene.fog = new THREE.Fog(new THREE.Color().setRGB(0.8, 0.81, 0.83, THREE.SRGBColorSpace), 45, 340);

    const sun = this.sun = new THREE.DirectionalLight(new THREE.Color().setRGB(1.0, 0.9, 0.76, THREE.SRGBColorSpace), 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 260;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 2.5;
    scene.add(sun); scene.add(sun.target);

    this.world = new World();
    scene.add(this.world.track);
    this.debrisRoot = new THREE.Group(); this.carRoot = new THREE.Group();
    this.world.track.add(this.debrisRoot, this.carRoot);
    this.ballNode = new THREE.Group();
    this.spin = new THREE.Mesh(new THREE.SphereGeometry(this.R, 64, 32), Md.Mats.matte);
    this.spin.castShadow = true; this.spin.receiveShadow = true;
    this.ballNode.add(this.spin);
    this.world.track.add(this.ballNode);
    this.world.track.updateMatrixWorld(true);

    this.sparks = new Particles(scene, { size: 0.07, color: [1, 0.7, 0.3, 1], life: 0.6, vel: 9, spread: 80, add: true, grav: -9.8 });
    this.glassPS = new Particles(scene, { size: 0.05, color: [0.85, 0.95, 1, 0.9], life: 1.0, vel: 5, spread: 90, add: false, grav: -9.8 });
    this.dust = new Particles(scene, { size: 0.6, color: [0.55, 0.52, 0.48, 0.35], life: 1.2, vel: 1.5, spread: 90, add: false, grav: 0.3 }, 200);
    this.sparkle = new Particles(scene, { size: 0.12, color: [1, 0.85, 0.4, 1], life: 0.45, vel: 2.5, spread: 180, add: true, grav: 0 });
    this.psAll = [this.sparks, this.glassPS, this.dust, this.sparkle];
  }

  applySkin(i) {
    this.spin.material = T.skinMaterial(i);
    if (this.cloud) { this.spin.remove(this.cloud); this.cloud = null; }
    if (i === 12) {
      const n = new THREE.Mesh(new THREE.SphereGeometry(this.R * 1.025, 48, 24), T.cloudMaterial());
      n.castShadow = false;
      this.spin.add(n);
      this.cloud = n;
    }
    this.audio.params.roll.heavy = skins[i].heavy;
  }

  // ---------------------------------------------------------------- difficulty
  difficulty(d) { return clampf(d / 4500, 0, 1); }
  cruise(d) { return 20 + 24 * (1 - Math.exp(-d / 2600)); }
  get distance() { return this.startZ - this.p.z; }

  // ---------------------------------------------------------------- flow
  resetRun(seed) {
    for (const c of this.cars) this.carRoot.remove(c.node);
    this.cars = [];
    for (const d of this.debris) this.debrisRoot.remove(d.node);
    this.debris = [];
    for (const pk of this.pickups) pk.mesh.parent && pk.mesh.parent.remove(pk.mesh);
    this.pickups = [];
    this.world.reset(seed);
    this.startZ = -16;
    this.p = { x: 0, y: this.R, z: this.startZ };
    this.v = { x: 0, y: 0, z: 0 };
    this.grounded = true;
    this.coinsRun = 0; this.closeCalls = 0; this.topSpeed = 0; this.coinStreak = 0;
    this.spawnDown = 2; this.spawnUp = 3;
    this.timeScale = 1; this.shake = 0;
    this.newBestShown = false;
    this.runTime = 0;
    this.spin.quaternion.setFromAxisAngle(_axis.set(0.3, 1, 0.2).normalize(), 0.6);
    this.world.stream(this.p.z, 9, 99);
    this.ballNode.position.set(this.p.x, this.p.y, this.p.z);
    this.camPos.set(0, 3.2, this.p.z + 7); this.camLook.set(0, 0.5, this.p.z - 10);
  }

  enter(ph) {
    const prev = this.phase;
    this.phase = ph; this.phaseT = 0;
    this.input.phase = ph;
    const A = this.audio.params;
    switch (ph) {
      case 'title':
        this.hud.setMode('title');
        A.music.mood = 0; A.music.muffle = 0; A.city.muffle = 0; A.roll.on = 0;
        break;
      case 'shop':
        this.hud.setMode('shop');
        this.shopIdx = this.skinIdx;
        A.music.mood = 0;
        break;
      case 'run':
        this.hud.setMode('run');
        if (prev !== 'paused') {
          A.music.mood = 1; A.music.muffle = 0; A.city.muffle = 0; A.roll.on = 1;
          this.v = { x: 0, y: 0, z: -6 };
          this.audio.play('go', 0.8);
          this.save.runs += 1;
          for (let i = 0; i < 3; i++) this.spawnCar(i % 2 === 0, 90 + i * 70);
        } else { A.roll.on = 1; A.music.muffle = 0; }
        break;
      case 'paused':
        this.hud.setMode('paused');
        A.roll.on = 0; A.music.muffle = 0.7;
        break;
      case 'crashed':
        A.music.muffle = 0.85; A.city.muffle = 0.5;
        break;
      case 'over': {
        const d = this.distance;
        const nb = d > this.save.best;
        if (nb) this.save.best = d;
        this.save.bank += this.coinsRun;
        this.save.totalCoins += this.coinsRun;
        this.save.totalDistance += d;
        this.saveNow();
        this.hud.setMode('over');
        this.hud.showOver({ distance: d, coins: this.coinsRun, best: this.save.best, newBest: nb, cause: this.crashCause, bank: this.save.bank, closeCalls: this.closeCalls, topSpeed: this.topSpeed });
        if (nb && d > 50) this.audio.play('best', 0.8);
        A.music.mood = 2; A.music.muffle = 0; A.roll.on = 0;
        break;
      }
    }
    this.audio.update(true);
  }

  saveNow(flash = true) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (e) {}
    if (flash) this.hud.flashSaved();
  }

  // ---------------------------------------------------------------- loop
  frame(now) {
    requestAnimationFrame(t => this.frame(t));
    const rawDt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    const dt = Math.min(rawDt, 1 / 20);
    this.simTime += dt;
    this.hud.now = this.simTime;
    this.hud.touch = this.input.touchMode;
    this.perf(rawDt);
    const f = this.input.frame();
    if (f.pressed('space')) this.input.jumpFlash = 0.15;
    this.input.jumpFlash = Math.max(0, this.input.jumpFlash - dt);
    this.handleInput(f);
    this.step(dt, f);
    this.updateCamera(dt);
    this.updateAudio();
    const pscale = this.renderer.domElement.height / (2 * Math.tan(this.camera.fov * Math.PI / 360));
    for (const ps of this.psAll) ps.update(dt, pscale);
    this.renderer.render(this.scene, this.camera);
    this.hud.draw({
      distance: this.distance, best: this.save.best, coinsRun: this.coinsRun, bank: this.save.bank,
      speed: Math.max(0, -this.v.z), showHints: this.phase === 'run' && this.runTime < 7 && this.save.runs < 4,
      musicOn: this.save.musicOn, skin: this.shopIdx, equipped: this.skinIdx, owned: this.save.owned[this.shopIdx],
    });
    if (this.simTime - this.lastSave > 30) { this.lastSave = this.simTime; this.saveNow(); }
    this.warmSkins();
  }

  /** Adaptive resolution: drops the pixel ratio if frames are slow. */
  perf(dt) {
    this.frameTimes.push(dt);
    this.perfT += dt;
    if (this.perfT < 2) return;
    const ft = this.frameTimes.slice().sort((a, b) => a - b);
    const med = ft[Math.floor(ft.length / 2)];
    this.fps = 1 / med;
    this.frameTimes = []; this.perfT = 0;
    if (med > 0.024 && this.dpr > 1) {
      this.dpr = Math.max(1, this.dpr - 0.25);
      this.renderer.setPixelRatio(this.dpr);
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    }
  }

  warmSkins() {
    if (this.phase !== 'title' && this.phase !== 'shop' && this.phase !== 'over') return;
    const t0 = performance.now();
    while (performance.now() - t0 < 6) {
      if (!this.warmGen) {
        const i = this.warmQueue.shift();
        if (i === undefined) return;
        if (T.skinReady(i)) continue;
        this.warmGen = T.skinBuild(i);
      }
      const r = this.warmGen.next();
      if (r.done) { this.warmGen = null; if (this.renderer && r.value) this.renderer.initTexture?.(r.value.map); }
    }
  }

  handleInput(f) {
    if (f.pressed('m')) {
      this.save.musicOn = !this.save.musicOn;
      this.audio.params.music.on = this.save.musicOn ? 1 : 0;
      this.audio.play('click', 0.5);
      this.audio.update(true);
    }
    switch (this.phase) {
      case 'title':
        if (f.pressed('space', 'enter', 'click')) this.enter('run');
        else if (f.pressed('s')) { this.audio.play('select', 0.5); this.enter('shop'); }
        break;
      case 'shop':
        if (f.pressed('left', 'a') && this.shopIdx > 0) { this.shopIdx--; this.audio.play('click', 0.5); this.applySkin(this.shopIdx); }
        if (f.pressed('right', 'd') && this.shopIdx < skins.length - 1) { this.shopIdx++; this.audio.play('click', 0.5); this.applySkin(this.shopIdx); }
        if (f.pressed('enter', 'space')) {
          const sk = skins[this.shopIdx];
          if (this.save.owned[this.shopIdx]) {
            this.skinIdx = this.shopIdx; this.save.equipped = this.shopIdx;
            this.audio.play('select', 0.6);
            this.hud.showToast('EQUIPPED', sk.name, 'rgb(140,255,128)', 0.8);
            this.saveNow();
          } else if (this.save.bank >= sk.price) {
            this.save.bank -= sk.price;
            this.save.owned[this.shopIdx] = true;
            this.skinIdx = this.shopIdx; this.save.equipped = this.shopIdx;
            this.audio.play('buy', 0.8);
            this.hud.showToast('UNLOCKED', sk.name, 'rgb(255,219,89)', 1.2);
            this.saveNow();
          } else this.audio.play('nope', 0.6);
        }
        if (f.pressed('esc', 's')) {
          this.shopIdx = this.skinIdx;
          this.applySkin(this.skinIdx);
          this.audio.play('click', 0.5);
          this.enter('title');
        }
        break;
      case 'run':
        if (f.pressed('p', 'esc')) this.enter('paused');
        break;
      case 'paused':
        if (f.pressed('p')) this.enter('run');
        else if (f.pressed('esc')) { this.crashCause = 'the brakes'; this.enter('over'); }
        break;
      case 'over':
        if (this.phaseT > 0.6) {
          if (f.pressed('space', 'enter', 'r')) { this.resetRun(this.rng.next()); this.enter('run'); }
          else if (f.pressed('s')) { this.resetRun(this.rng.next()); this.enter('shop'); }
          else if (f.pressed('esc')) { this.resetRun(this.rng.next()); this.enter('title'); }
        }
        break;
    }
  }

  // ---------------------------------------------------------------- simulation
  step(rawDt, f) {
    this.phaseT += rawDt;
    if (this.phase === 'paused' || this.phase === 'loading') return;
    if (this.phase === 'crashed') {
      this.timeScale = Math.min(1, this.timeScale + rawDt * 0.9);
      if (this.phaseT > 2.2) this.enter('over');
    }
    const dt = rawDt * this.timeScale;
    const running = this.phase === 'run';
    let steerIn = 0, push = 0, brake = 0, jump = false;
    if (running) {
      if (this.autopilot) [steerIn, brake, jump] = this.autopilotInput();
      else {
        if (f.down('a', 'left')) steerIn -= 1;
        if (f.down('d', 'right')) steerIn += 1;
        steerIn = clampf(steerIn + this.input.touchSteer(), -1, 1);
        if (f.down('w', 'up')) push = 1;
        if (f.down('s', 'down')) brake = 1;
        jump = f.pressed('space');
      }
      this.runTime += dt;
    }
    this.steer += (steerIn - this.steer) * Math.min(1, rawDt * 10);
    this.audio.params.roll.brake = brake * (this.grounded ? 1 : 0);

    if (this.phase === 'run' || this.phase === 'crashed' || this.phase === 'over') {
      const n = Math.max(1, Math.ceil(dt / (1 / 240)));
      const h = dt / n;
      for (let i = 0; i < n; i++) { this.physics(h, running ? this.steer : 0, push, brake, jump && running); jump = false; }
      if (running) { this.traffic(dt); this.collectCoins(dt); } else this.moveCars(dt);
      this.updateDebris(dt);
    } else {
      const g = this.world.ground(this.p.x, this.p.z);
      this.p.y = g[0] + this.R;
      _q.setFromAxisAngle(Y_AXIS, rawDt * (this.phase === 'shop' ? 0.6 : 0.15));
      this.spin.quaternion.premultiply(_q);
      this.moveCars(dt);
    }
    this.updatePickups(rawDt);
    this.ballNode.position.set(this.p.x, this.p.y, this.p.z);
    this.world.stream(this.p.z, 9, 1);

    if (this.p.z < -1200) {
      const dz = 1200;
      this.world.shiftOrigin(dz);
      this.p.z += dz; this.startZ += dz;
      this.camPos.z += dz; this.camLook.z += dz;
      for (const c of this.cars) { c.z += dz; c.node.position.z += dz; }
      for (const d of this.debris) { d.p[2] += dz; d.node.position.z += dz; }
      for (const pk of this.pickups) pk.mesh.position.z += dz;
      // particles live in world space: shift by the track-frame offset
      _v3.set(0, 0, dz).applyQuaternion(this.world.track.quaternion);
      for (const ps of this.psAll) ps.shift(_v3.x, _v3.y, _v3.z);
    }
    if (running) {
      this.topSpeed = Math.max(this.topSpeed, -this.v.z);
      if (this.save.best > 50 && !this.newBestShown && this.distance > this.save.best) {
        this.newBestShown = true;
        this.hud.showToast('NEW BEST!', '', 'rgb(140,255,128)', 1.0);
        this.audio.play('best', 0.6);
      }
      this.audio.params.music.intensity = clampf((-this.v.z - 14) / 22, 0, 1);
    }
  }

  physics(dt, steer, push, brake, jump) {
    const p = this.p, v = this.v, R = this.R, W = this.world;
    const gA = 9.81 * Math.sin(grade), gN = 9.81 * Math.cos(grade);
    const alive = this.phase === 'run';
    const speed = -v.z;
    const vt = this.cruise(this.distance) * (1 + 0.16 * push - 0.5 * brake);
    if (this.grounded) {
      const a = gA * 5 / 7;
      let acc = a * (1 - (speed * Math.abs(speed)) / (vt * vt));
      acc = Math.max(acc, -9);
      if (!alive) acc = v.z * 3;   // crashed: grind to a stop against the wreck
      v.z -= acc * dt;
      v.x += steer * 26 * dt;
      v.x *= Math.exp(-dt * (alive ? 4.2 : 3));
      this.coyote = 0.12;
    } else {
      v.z -= (gA - gA * (speed * Math.abs(speed)) / (vt * vt * 1.1)) * dt;
      v.x += steer * 7 * dt;
      v.x *= Math.exp(-dt * 0.4);
      this.coyote -= dt;
    }
    if (jump && (this.grounded || this.coyote > 0)) {
      v.y = Math.max(v.y, 0) + 5.6;
      this.grounded = false;
      this.coyote = 0;
      this.audio.play('jump', 0.55);
    }
    v.y -= gN * dt;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;

    const g = W.ground(p.x, p.z);
    const support = g[0];
    let surf = g[1];
    const wasGrounded = this.grounded;
    this.grounded = false;
    if (p.y - R <= support + 0.001) {
      const e = 0.08;
      const gx = W.ground(p.x + e, p.z)[0] - W.ground(p.x - e, p.z)[0];
      const gz = W.ground(p.x, p.z + e)[0] - W.ground(p.x, p.z - e)[0];
      const slopeV = (gx * v.x + gz * v.z) / (2 * e);
      const impact = slopeV - v.y;
      p.y = support + R;
      if (impact > 0) {
        if (!wasGrounded && impact > 2) this.land(impact, surf);
        const bounce = skins[this.skinIdx].bounce;
        v.y = impact > 3 ? slopeV + impact * bounce * 0.5 : slopeV;
        this.grounded = !(impact > 3 && bounce > 0.2);
      } else this.grounded = true;
      if (wasGrounded && Math.abs(support - this.lastGroundH) > 0.1 && this.curbCD <= 0 && support - this.lastGroundH < 0.2) {
        this.audio.play('curb', 0.4 + Math.min(0.5, Math.abs(v.x) * 0.1), clampf(p.x / 10, -1, 1));
        this.curbCD = 0.25;
      }
    } else if (p.y - R < support + 0.04 && v.y <= 0.3) {
      this.grounded = true;
    }
    this.lastGroundH = support;
    this.curbCD -= dt; this.bumpCD -= dt; this.scrapeCD -= dt;

    surf = this.collide(surf);

    if (Math.abs(p.x) > 60) { p.x = 60 * Math.sign(p.x); v.x = -v.x * 0.3; }
    this.lastSurface = surf;
    this.airT = this.grounded ? 0 : this.airT + dt;

    const spd = Math.hypot(v.x, v.z);
    if (spd > 0.01 && this.grounded) {
      // ω = n × v / R  (n = up)
      _axis.set(v.z, 0, -v.x).normalize();
      _q.setFromAxisAngle(_axis, spd / R * dt);
      this.spin.quaternion.premultiply(_q).normalize();
      this.spinRate = spd / R;
      this.spinAxis.copy(_axis);
    } else if (this.spinRate > 0.01) {
      _q.setFromAxisAngle(this.spinAxis, this.spinRate * dt);
      this.spin.quaternion.premultiply(_q).normalize();
    }
  }

  land(impact, surface) {
    const sk = skins[this.skinIdx];
    const vol = clampf(impact / 7, 0.2, 1) * (0.6 + 0.4 * sk.heavy / 1.5);
    if (surface === 2) this.audio.play('ramp', vol);
    else if (surface === 3) this.audio.play('roof', vol);
    else this.audio.play('land', vol, 0, 0.05, 1.25 - sk.heavy * 0.25);
    this.shake = Math.max(this.shake, Math.min(0.5, impact * 0.05));
    if (impact > 4) this.emit(this.dust, this.p.x, this.p.y - this.R, this.p.z, 30);
  }

  collide(surf) {
    const p = this.p, v = this.v, R = this.R;
    const alive = this.phase === 'run';
    for (const c of this.world.nearbyChunks(p.z)) {
      const lx = p.x, ly = p.y, lz = p.z - c.zBase;
      for (const o of c.obstacles) {
        if (!o.alive) continue;
        if (o.round) {
          if (Math.abs(lz - o.lo[2]) > 1.5) continue;
          const dx = lx - o.lo[0], dz = (p.z - c.zBase) - o.lo[2];
          const r = o.hi[0] + R;
          const dl = Math.hypot(dx, dz);
          if (dl >= r) continue;
          const n = dl > 1e-4 ? [dx / dl, 0, dz / dl] : [0, 0, 1];
          p.x += n[0] * (r - dl); p.z += n[2] * (r - dl);
          this.resolve(n, [0, 0, 0], true, o.label, o.sound, alive);
          continue;
        }
        const lzz = p.z - c.zBase;
        if (lzz < o.lo[2] - 1 || lzz > o.hi[2] + 1 || p.x < o.lo[0] - 1 || p.x > o.hi[0] + 1) continue;
        const yOff = o.isCar ? humpHeight((o.lo[2] + o.hi[2]) / 2) : 0;
        const lo0 = o.lo[0], lo1 = o.lo[1] + yOff, lo2 = o.lo[2], hi0 = o.hi[0], hi1 = o.hi[1] + yOff, hi2 = o.hi[2];
        const px = p.x, py = p.y, pz = lzz;
        const qx = clampf(px, lo0, hi0), qy = clampf(py, lo1, hi1), qz = clampf(pz, lo2, hi2);
        const dx = px - qx, dy = py - qy, dz = pz - qz;
        const dist = len3(dx, dy, dz);
        if (dist >= R) continue;
        if (o.kind === 'knock') { if (alive || this.phase === 'crashed') this.knock(o, c); continue; }
        let n;
        if (dist > 1e-4) n = [dx / dist, dy / dist, dz / dist];
        else {
          const pen = [px - lo0, hi0 - px, hi1 - py, pz - lo2, hi2 - pz];
          const axes = [[-1, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
          let mi = 0; for (let i = 1; i < 5; i++) if (pen[i] < pen[mi]) mi = i;
          n = axes[mi];
        }
        const push = R - dist;
        p.x += n[0] * push; p.y += n[1] * push; p.z += n[2] * push;
        if (n[1] > 0.6) {
          if (v.y < 0) {
            if (-v.y > 2) this.audio.play(o.isCar ? 'roof' : 'bump', Math.min(1, -v.y / 6));
            v.y = 0;
          }
          this.grounded = true;
          surf = o.isCar ? 3 : 1;
        } else {
          this.resolve(n, [0, 0, 0], o.kind === 'lethal', o.label, o.sound, alive, o.kind === 'wall');
        }
      }
    }
    for (const car of this.cars) {
      if (Math.abs(car.z - p.z) > 8 || Math.abs(car.x - p.x) > 8) continue;
      const zl = car.z - this.world.zBase(this.world.chunkIndex(car.z));
      const yOff = humpHeight(zl);
      const lo = car.lo, hi = car.hi;
      const qx = clampf(p.x, lo[0], hi[0]), qy = clampf(p.y, lo[1] + yOff, hi[1] + yOff), qz = clampf(p.z, lo[2], hi[2]);
      const dx = p.x - qx, dy = p.y - qy, dz = p.z - qz;
      const dist = len3(dx, dy, dz);
      if (dist >= R) continue;
      const n = dist > 1e-4 ? [dx / dist, dy / dist, dz / dist] : [0, 1, 0];
      p.x += n[0] * (R - dist); p.y += n[1] * (R - dist); p.z += n[2] * (R - dist);
      if (n[1] > 0.6) {
        if (v.y < 0) { if (-v.y > 2) this.audio.play('roof', Math.min(1, -v.y / 6)); v.y = 0; }
        this.grounded = true;
        surf = 3;
        if (this.phase === 'run' && !car.honked) { car.honked = true; this.audio.play('horn', 0.8, 0); }
      } else {
        const what = car.cross ? 'cross traffic' : car.v < 0 ? 'an oncoming ' + Md.carName(car.type) : 'the back of a ' + Md.carName(car.type);
        this.resolve(n, car.vel, true, what, 'bump', alive);
      }
    }
    return surf;
  }

  resolve(n, ov, lethal, label, sound, alive, wall = false) {
    const v = this.v, p = this.p;
    const rx = v.x - ov[0], ry = v.y - ov[1], rz = v.z - ov[2];
    const vn = rx * n[0] + ry * n[1] + rz * n[2];
    if (vn >= 0) return;
    const frontal = n[2] > 0.45 || (ov[0] !== 0 && Math.abs(n[0]) > 0.5 && Math.abs(vn) > 6);
    const hard = -vn > (frontal ? 7 : 13);
    if (alive && (lethal || wall) && hard) { this.crash(label, n, -vn); return; }
    const e = wall ? 0.25 : 0.35;
    v.x -= (1 + e) * vn * n[0]; v.y -= (1 + e) * vn * n[1]; v.z -= (1 + e) * vn * n[2];
    if (wall) {
      v.z *= 0.97;
      if (this.scrapeCD <= 0) { this.audio.play('scrape', clampf(-vn / 6, 0.25, 0.9), clampf(p.x / 11, -1, 1)); this.scrapeCD = 0.3; }
      this.emit(this.sparks, p.x - n[0] * this.R, p.y - n[1] * this.R, p.z - n[2] * this.R, Math.round(clampf(-vn * 3, 3, 20)));
    } else if (this.bumpCD <= 0) {
      this.audio.play(sound === 'can' ? 'can' : 'bump', clampf(-vn / 8, 0.2, 1), clampf(p.x / 10, -1, 1));
      this.bumpCD = 0.15;
    }
    this.shake = Math.max(this.shake, Math.min(0.4, -vn * 0.04));
  }

  crash(label, n, vn) {
    const p = this.p, v = this.v, R = this.R;
    this.crashCause = label;
    this.audio.play('crash', 1);
    const cx = p.x - n[0] * R, cy = p.y - n[1] * R, cz = p.z - n[2] * R;
    if (/car|traffic|bus|truck|taxi|van|SUV/.test(label)) {
      this.audio.play('horn', 0.7, 0.2, 0.05, 1);
      this.emit(this.glassPS, cx, cy + 0.6, cz, 80);
    }
    this.emit(this.sparks, cx, cy, cz, 70);
    this.emit(this.dust, cx, cy, cz, 40);
    const d = v.x * n[0] + v.y * n[1] + v.z * n[2];
    v.x = (v.x - 1.3 * d * n[0]) * 0.3; v.y = (v.y - 1.3 * d * n[1]) * 0.3; v.z = (v.z - 1.3 * d * n[2]) * 0.3;
    v.y = Math.min(4, vn * 0.15);
    this.grounded = false;
    this.shake = 1.2;
    this.timeScale = 0.3;
    this.enter('crashed');
  }

  knock(o, c) {
    o.alive = false;
    const node = o.node;
    if (!node) return;
    const wp = [node.position.x, node.position.y, node.position.z + c.zBase];
    c.root.remove(node);
    node.position.set(wp[0], wp[1], wp[2]);
    this.debrisRoot.add(node);
    const v = this.v, rng = this.rng;
    const sp = len3(v.x, v.y, v.z);
    const m = Math.max(0.3, o.mass);
    const kick = [(v.x * 0.8 + rng.range(-2, 2)) / m, (rng.range(2.5, 5) + sp * 0.08) / m, (v.z * rng.range(1.0, 1.25)) / m];
    this.debris.push({ node, p: wp, v: kick, w: [rng.range(-9, 9), rng.range(-6, 6), rng.range(-9, 9)], t: 0, faded: false });
    v.z *= 1 - 0.03 * o.mass;
    this.audio.play(o.sound, clampf(sp / 25, 0.3, 1), clampf(this.p.x / 10, -1, 1));
    this.shake = Math.max(this.shake, 0.1);
  }

  updateDebris(dt) {
    const gA = 9.81 * Math.sin(grade), gN = 9.81 * Math.cos(grade);
    for (const d of this.debris) {
      d.t += dt;
      d.v[1] -= gN * dt;
      d.v[2] -= gA * dt * 0.3;
      d.p[0] += d.v[0] * dt; d.p[1] += d.v[1] * dt; d.p[2] += d.v[2] * dt;
      const g = this.world.ground(d.p[0], d.p[2])[0];
      if (d.p[1] < g) {
        d.p[1] = g;
        if (d.v[1] < -1) d.v[1] = -d.v[1] * 0.3; else d.v[1] = 0;
        d.v[0] *= 0.8; d.v[2] *= 0.85;
        d.w = d.w.map(x => x * 0.7);
      }
      d.node.position.set(d.p[0], d.p[1], d.p[2]);
      const wl = len3(...d.w);
      if (wl > 0.01) { _axis.set(d.w[0] / wl, d.w[1] / wl, d.w[2] / wl); _q.setFromAxisAngle(_axis, wl * dt); d.node.quaternion.premultiply(_q).normalize(); }
      if (d.t > 3.5) {
        if (!d.faded) {
          d.faded = true;
          d.node.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; m.userData.fadeMat = true; } });
        }
        const a = Math.max(0, 1 - (d.t - 3.5) / 0.6);
        d.node.traverse(m => { if (m.isMesh) m.material.opacity = a; });
      }
    }
    this.debris = this.debris.filter(d => {
      const gone = d.t > 4.1 || d.p[2] > this.p.z + 60;
      if (gone) {
        this.debrisRoot.remove(d.node);
        d.node.traverse(m => { if (m.isMesh && m.userData.fadeMat) m.material.dispose(); });
      }
      return !gone;
    });
  }

  // ---------------------------------------------------------------- traffic
  pickType(downhill) {
    const r = this.rng.float(), C = Md.CarType;
    if (!downhill && r < 0.03) return C.cable;
    if (r < 0.08) return C.bus;
    if (r < 0.12) return C.truck;
    if (r < 0.22) return C.van;
    if (r < 0.34) return C.taxi;
    if (r < 0.5) return C.suv;
    if (r < 0.62) return C.hatch;
    return C.sedan;
  }

  spawnCar(downhill, zAhead) {
    const rng = this.rng, C = Md.CarType;
    const lane = downhill ? 2 : 1;
    const z = this.p.z - zAhead;
    const t = this.pickType(downhill);
    let sp = downhill ? rng.range(9, 14) : rng.range(10, 15);
    if (t === C.bus || t === C.truck) sp *= 0.8;
    if (t === C.cable) sp = 4.5;
    const vb = Math.max(12, -this.v.z);
    const meet = downhill ? zAhead / Math.max(1, vb - sp) * sp : zAhead / (vb + sp) * sp;
    const zFar = downhill ? z - meet : z + meet;
    if (this.world.laneClosed(lane, z + 10, zFar - 10)) return false;
    if (this.cars.some(c => !c.cross && c.lane === lane && Math.abs(c.z - z) < 22)) return false;
    const node = Md.carGroup(t, rng.int(10));
    if (!downhill) node.rotation.y = Math.PI;
    const x = laneX[lane] + rng.range(-0.25, 0.25);
    const car = new TCar(node, t, x, z, downhill ? sp : -sp, false, 0, lane);
    car.relSign = 1;
    this.carRoot.add(node);
    this.placeCar(car);
    this.cars.push(car);
    return true;
  }

  placeCar(c) {
    const zl = c.z - this.world.zBase(this.world.chunkIndex(c.z));
    c.node.position.set(c.x, humpHeight(zl), c.z);
  }

  traffic(dt) {
    const D = this.difficulty(this.distance), rng = this.rng, C = Md.CarType;
    const warm = Math.min(1, this.runTime / 6);
    this.spawnDown -= dt * warm;
    this.spawnUp -= dt * warm;
    if (this.spawnDown < 0) { this.spawnDown = mixf(4.2, 1.7, D) * rng.range(0.7, 1.3); this.spawnCar(true, rng.range(240, 300)); }
    if (this.spawnUp < 0) { this.spawnUp = mixf(5.0, 2.0, D) * rng.range(0.7, 1.3); this.spawnCar(false, rng.range(320, 380)); }
    const k = this.world.chunkIndex(this.p.z);
    for (let i = k + 1; i <= k + 3; i++) {
      const c = this.world.chunks.get(i);
      if (!c || c.crossDecided) continue;
      const zc = c.zBase - interLen / 2;
      const dI = this.p.z - zc;
      if (!(dI > 0 && dI < 150)) continue;
      c.crossDecided = true;
      if (!(i >= 3 && rng.chance(0.18 + 0.4 * D))) continue;
      const vb = Math.max(10, -this.v.z);
      const Tm = dI / vb;
      const dir = rng.chance(0.5) ? 1 : -1;
      const vc = rng.range(11, 17);
      const offset = rng.range(-0.3, 0.6);
      const startX = clampf(-dir * vc * (Tm + offset), -115, 115);
      const lz = c.zBase + (dir > 0 ? -4.25 : -7.75);
      const t = rng.chance(0.15) ? C.van : rng.chance(0.2) ? C.taxi : rng.chance(0.2) ? C.suv : C.sedan;
      const node = Md.carGroup(t, rng.int(10));
      node.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      const car = new TCar(node, t, startX, lz, vc, true, dir, -1);
      this.carRoot.add(node);
      this.placeCar(car);
      this.cars.push(car);
      c.setSignal(1);
      c.redIn = 1.1;
    }
    for (const c of this.world.chunks.values()) {
      if (c.redIn > 0) { c.redIn -= dt; if (c.redIn <= 0) c.setSignal(0); }
    }
    this.moveCars(dt);
    const speed = -this.v.z, p = this.p;
    for (const c of this.cars) {
      if (c.cross) {
        const dz = p.z - c.z;
        if (!c.screeched && dz > 0 && dz < 30 && Math.abs(c.x - p.x) < 25 && speed > 8) {
          c.screeched = true;
          const pan = clampf((c.x - p.x) / 20, -1, 1);
          this.audio.play('screech', 0.65, pan);
          if (rng.chance(0.6)) this.audio.play('horn', 0.6, pan);
        }
        continue;
      }
      const rel = c.z - p.z;
      const lateral = Math.abs(c.x - p.x) - c.dims.wid / 2 - this.R;
      if (c.v < 0 && !c.honked && rel < 0 && rel > -70 && lateral < 0.8) {
        c.honked = true;
        this.audio.play(c.type === C.bus || c.type === C.truck ? 'horn_3' : 'horn', clampf(1.2 + rel / 70, 0.3, 1), clampf((c.x - p.x) / 6, -1, 1));
      }
      const s = rel > 0 ? 1 : -1;
      if (s !== c.relSign) {
        c.relSign = s;
        if (lateral < 3.5 && !c.whooshed) {
          c.whooshed = true;
          const closing = Math.abs(speed - c.v);
          this.audio.play('whoosh', clampf((3.5 - lateral) / 3 * closing / 25, 0.15, 0.9), c.x > p.x ? 0.7 : -0.7);
        }
        if (lateral < 0.7 && this.phase === 'run') {
          this.closeCalls += 1;
          this.coinsRun += 2;
          this.audio.play('near', 0.6);
          this.hud.floater('CLOSE CALL  +2', this.hud.W / 2, this.hud.H * 0.38, 'rgb(153,242,255)');
        }
      }
    }
  }

  moveCars(dt) {
    for (const c of this.cars) {
      if (c.cross) continue;
      let want = c.vWant;
      const sg = c.v > 0 ? 1 : -1;
      for (const o of this.cars) {
        if (o === c || o.cross || o.lane !== c.lane) continue;
        const ahead = c.v > 0 ? c.z - o.z : o.z - c.z;
        if (ahead > 0 && ahead < 16) want = Math.min(want * sg, o.v * sg) * sg;
      }
      const lookA = c.z, lookB = c.v > 0 ? c.z - c.dims.len / 2 - 10 : c.z + c.dims.len / 2 + 10;
      if (this.world.laneClosed(c.lane, lookA, lookB)) want = 0;
      c.v += clampf(want - c.v, -8 * dt, 3 * dt);
      c.z -= c.v * dt;
      this.placeCar(c);
    }
    for (const c of this.cars) if (c.cross) { c.x += c.dir * c.v * dt; this.placeCar(c); }
    this.cars = this.cars.filter(c => {
      const gone = c.z > this.p.z + 45 || c.z < this.p.z - 480 || Math.abs(c.x) > 125;
      if (gone) this.carRoot.remove(c.node);
      return !gone;
    });
  }

  // ---------------------------------------------------------------- coins
  collectCoins(dt) {
    this.coinStreakT -= dt;
    if (this.coinStreakT < 0) this.coinStreak = 0;
    const p = this.p, R = this.R;
    for (const c of this.world.nearbyChunks(p.z)) {
      const lz = p.z - c.zBase;
      for (const coin of c.coins) {
        if (coin.taken) continue;
        if (Math.abs(coin.p[2] - lz) > 1.5) continue;
        const dx = coin.p[0] - p.x, dy = coin.p[1] - p.y, dz = coin.p[2] - lz;
        if (dx * dx + dy * dy + dz * dz < (R + 0.5) * (R + 0.5)) {
          coin.taken = true;
          this.coinsRun += 1;
          this.coinStreak += 1;
          this.coinStreakT = 0.9;
          this.audio.play('coin', 0.55, 0, 0, Math.min(1.6, 1 + (Math.min(this.coinStreak, 12) - 1) * 0.04));
          const wz = coin.p[2] + c.zBase;
          this.emit(this.sparkle, coin.p[0], coin.p[1], wz, 18);
          // the coin rises, shrinks and fades
          const mats = Md.Mats.coinMats.map(m => { const mm = m.clone(); mm.transparent = true; return mm; });
          const mesh = new THREE.Mesh(Md.Mats.coinGeo, mats);
          mesh.position.set(coin.p[0], coin.p[1], wz);
          mesh.rotation.set(0, this.simTime * 3.2, Math.PI / 2, 'YXZ');
          this.world.track.add(mesh);
          this.pickups.push({ mesh, mats, t: 0, y0: coin.p[1] });
          setCoinMatrices(c, this.simTime * 3.2);
        }
      }
    }
  }
  updatePickups(dt) {
    for (const pk of this.pickups) {
      pk.t += dt;
      const u = Math.min(1, pk.t / 0.25);
      pk.mesh.position.y = pk.y0 + 1.2 * u;
      const s = 1 - 0.7 * u;
      pk.mesh.scale.set(s, s, s);
      for (const m of pk.mats) m.opacity = 1 - u;
    }
    this.pickups = this.pickups.filter(pk => {
      if (pk.t < 0.25) return true;
      pk.mesh.parent && pk.mesh.parent.remove(pk.mesh);
      for (const m of pk.mats) m.dispose();
      return false;
    });
  }
  spinCoins() {
    const a = this.simTime * 3.2;
    const seen = new Set();
    for (const c of [...this.world.nearbyChunks(this.p.z - 60), ...this.world.nearbyChunks(this.p.z)]) {
      if (seen.has(c)) continue; seen.add(c);
      setCoinMatrices(c, a);
    }
  }

  // ---------------------------------------------------------------- effects
  emit(ps, x, y, z, count) {
    _v3.set(x, y, z);
    this.world.track.localToWorld(_v3);
    ps.emit(_v3, count);
  }

  // ---------------------------------------------------------------- camera
  updateCamera(dt) {
    this.spinCoins();
    const p = this.p, speed = Math.max(0, -this.v.z);
    let wantPos, wantLook, wantFov;
    switch (this.phase) {
      case 'title': case 'loading': {
        this.titleOrbit += dt * 0.12;
        const a = Math.sin(this.titleOrbit) * 0.6;
        wantPos = new THREE.Vector3(p.x + Math.sin(a) * 6.5 + 2.2, p.y + 2.4, p.z + Math.cos(a) * 5.5 + 3);
        wantLook = new THREE.Vector3(p.x, p.y + 0.2, p.z - 12);
        wantFov = 58;
        break;
      }
      case 'shop':
        wantPos = new THREE.Vector3(p.x + 1.0, p.y + 0.7, p.z + 2.9);
        wantLook = new THREE.Vector3(p.x - 0.3, p.y - 0.45, p.z);
        wantFov = 40;
        // the shop panel covers the lower screen on an iPad-shaped view: frame the ball higher
        wantLook.y -= 0.25;
        break;
      default: {
        const back = 6.2 + speed * 0.05, up = 2.3 + speed * 0.018;
        wantPos = new THREE.Vector3(p.x * 0.55, Math.max(p.y, this.lastGroundH + this.R) * 0.6 + up, p.z + back);
        wantLook = new THREE.Vector3(p.x * 0.8, p.y * 0.7 + 0.3, p.z - 11);
        wantFov = 60 + Math.min(22, speed * 0.4);
        if (this.phase === 'over' || this.phase === 'crashed') {
          wantPos = new THREE.Vector3(p.x + 3.5, p.y + 2.6, p.z + 6);
          wantLook = new THREE.Vector3(p.x, p.y, p.z);
          wantFov = 52;
        }
      }
    }
    const k = 1 - Math.exp(-dt * (this.phase === 'run' ? 7 : 2.5));
    this.camPos.lerp(wantPos, k);
    if (this.phase === 'run') { this.camPos.z = wantPos.z; this.camPos.x = mixf(this.camPos.x, wantPos.x, Math.min(1, dt * 10)); }
    this.camLook.lerp(wantLook, 1 - Math.exp(-dt * 8));
    this.camFov += (wantFov - this.camFov) * Math.min(1, dt * 3);
    this.shake = Math.max(0, this.shake - dt * 2);
    _v3.copy(this.camPos);
    if (this.shake > 0) {
      const t = this.simTime;
      _v3.x += Math.sin(t * 53) * 0.8 * this.shake * 0.25;
      _v3.y += Math.sin(t * 67 + 1) * 0.6 * this.shake * 0.25;
      _v3.z += Math.sin(t * 41 + 2) * 0.4 * this.shake * 0.25;
    }
    const tr = this.world.track;
    tr.localToWorld(_v3);
    _v3b.copy(this.camLook); tr.localToWorld(_v3b);
    this.camera.position.copy(_v3);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(_v3b);
    // a wider screen than the iPad's needs less vertical FOV; keep the original's horizontal framing on narrow screens
    const aspect = this.camera.aspect;
    let fov = this.camFov;
    if (aspect < 1.6) fov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * 1.6 / aspect) * 180 / Math.PI * 0.85 + fov * 0.15;
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    // the sun follows the ball so the shadow map stays sharp around it
    const bw = _v3b.set(p.x, p.y, p.z - 14);
    tr.localToWorld(bw);
    this.sun.target.position.copy(bw);
    this.sun.position.set(bw.x + T.sunDir[0] * 120, bw.y + T.sunDir[1] * 120, bw.z + T.sunDir[2] * 120);
    this.sun.target.updateMatrixWorld();
  }

  updateAudio() {
    const A = this.audio.params;
    const speed = len3(this.v.x, this.v.y, this.v.z);
    A.roll.speed = this.phase === 'run' || this.phase === 'crashed' ? speed : 0;
    A.roll.ground = this.grounded ? 1 : 0;
    A.roll.surface = this.lastSurface;
    A.city.level = this.phase === 'run' ? 0.8 : 1;
    this.audio.update();
  }

  // ---------------------------------------------------------------- autopilot (testing)
  autopilotInput() {
    const p = this.p, v = this.v, R = this.R;
    const speed = Math.max(5, -v.z);
    const cands = [-5.4, -3.5, -1.75, 0, 1.75, 3.5, 5.4];
    const chunks = [...this.world.nearbyChunks(p.z), ...this.world.nearbyChunks(p.z - 60)];
    const hazard = x => {
      let best = 200;
      for (const c of chunks) for (const o of c.obstacles) {
        if (!o.alive || o.kind === 'knock') continue;
        const zc = (o.round ? o.lo[2] : (o.lo[2] + o.hi[2]) / 2) + c.zBase;
        const ahead = p.z - zc;
        if (ahead <= -2) continue;
        const hit = o.round ? Math.abs(o.lo[0] - x) < o.hi[0] + R + 0.5 : (x > o.lo[0] - R - 0.5 && x < o.hi[0] + R + 0.5);
        if (hit && o.kind !== 'wall') best = Math.min(best, ahead);
        if (hit && o.kind === 'wall' && o.lo[1] < 0 && o.hi[1] < 2) best = Math.min(best, ahead);
      }
      for (const car of this.cars) {
        const lo = car.lo, hi = car.hi;
        if (!((x > lo[0] - R - 0.6 && x < hi[0] + R + 0.6) || car.cross)) continue;
        if (car.cross) {
          const tMeet = (p.z - car.z) / speed;
          if (tMeet <= 0) continue;
          const fx = car.x + car.dir * car.v * tMeet;
          if (Math.abs(fx - x) < car.dims.len / 2 + 1.5) best = Math.min(best, p.z - car.z);
          continue;
        }
        const closing = speed - car.v, gap = p.z - hi[2];
        if (gap <= -1 || closing <= 0) continue;
        best = Math.min(best, gap * speed / closing);
      }
      return best;
    };
    let bestX = p.x, bestH = -1;
    for (const x of cands) {
      let h = hazard(x);
      const steps = Math.floor(Math.abs(x - p.x) / 0.6);
      for (let i = 1; i <= steps; i++) {
        const dx = Math.abs(x - p.x) * i / (steps + 1);
        const reachAt = speed * dx / 5 + 2;
        const hz = hazard(p.x + (x - p.x) * i / (steps + 1));
        if (hz < reachAt) h = Math.min(h, hz);
      }
      h -= Math.abs(x - p.x) * 1.5;
      if (h > bestH) { bestH = h; bestX = x; }
    }
    const here = hazard(p.x);
    const steer = clampf((bestX - p.x) * 0.9 - v.x * 0.35, -1, 1);
    const brake = bestH < 25 ? 1 : 0;
    const jump = here < speed * 0.25 && here > 2;
    return [steer, brake, jump];
  }
}
