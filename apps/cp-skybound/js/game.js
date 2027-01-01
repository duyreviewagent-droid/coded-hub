// The game: modes, loop, cameras, weapons, missions, weather, time of day and space (port of Game.swift).
import * as THREE from '../three/three.module.js';
import { Terrain, SURF, MAPS, ISLAND } from './terrain.js';
import { FlightModel } from './flight.js';
import { AircraftModel, pbr, srgb } from './aircraft.js';
import { Targets, KIND } from './targets.js';
import { Effects } from './effects.js';
import { World } from './world.js';
import { Traffic } from './traffic.js';
import { People } from './people.js';
import { WeaponSystem, WEAPONS, GUN, CANNON, ROCKETS, MISSILES, BOMBS, NUKE } from './weapons.js';
import { Logbook, MissionBoard, Aerobatics } from './activities.js';
import { TIMES, stormy, sunDirection, fogColor, makeSkyMaterial, setSkyUniforms, starTexture } from './sky.js';
import { AudioSystem } from './audio.js';
import { HUD } from './hud.js';
import { Input } from './input.js';
import { RNG, Q, V, clamp, smoothstep, capitalized, fmtInt } from './util.js';
import { pixelCanvas } from './billboards.js';

const CAMS = ['CHASE CAM', 'COCKPIT', 'FLY-BY', 'ORBIT'];
const CHASE = 0, COCKPIT = 1, FLYBY = 2, ORBIT = 3;
export const WEATHERS = [
  { name: 'CALM', from: 0, speed: 0, gust: 0, turbulence: 0.15, storm: false },
  { name: 'LIGHT BREEZE', from: 240, speed: 4.5, gust: 1.5, turbulence: 0.45, storm: false },
  { name: 'GUSTY CROSSWIND', from: 90, speed: 10, gust: 5, turbulence: 1.1, storm: false },
  { name: 'STORM', from: 200, speed: 14, gust: 7, turbulence: 2.2, storm: true },
];
const SUN_K = 1.55;          // SceneKit lumens → three.js directional intensity
const EXPOSURE_BASE = 1.1;

// SceneKit fog: ((d - start) / (end - start)) ^ 1.25 rather than three.js's linear smoothstep
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace(
  'float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
  'float fogFactor = pow( clamp( ( vFogDepth - fogNear ) / ( fogFar - fogNear ), 0.0, 1.0 ), 1.25 );');

const tq = (q) => new THREE.Quaternion(q[0], q[1], q[2], q[3]);
const qAxis = (x, y, z, a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x, y, z), a);
const C = (r, g, b) => [r, g, b];

function trailSpec(life, size, grow, alpha, extra = {}) {
  return Object.assign({ rate: 0, life, lifeVar: life * 0.2, size, sizeVar: size * 0.3, vel: 0.6, spread: 180, color: [1, 1, 1, alpha], sizeAnim: [1, grow], opacityAnim: [1, 0.7, 0], tex: 'dot' }, extra);
}

function rainMesh() {
  const N = 1600;
  const seeds = new Float32Array(N * 2 * 3), ends = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const s = [Math.random(), Math.random(), Math.random()];
    for (let k = 0; k < 2; k++) { seeds.set(s, (i * 2 + k) * 3); ends[i * 2 + k] = k; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  g.setAttribute('end', new THREE.BufferAttribute(ends, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uAlpha: { value: 0.45 } },
    vertexShader: `
      attribute float end; uniform float uTime; uniform vec3 uCam; varying float vA;
      void main() {
        vec3 box = vec3(90.0, 60.0, 90.0);
        vec3 p = position * box; p.y -= uTime * 38.0; p -= uCam;
        p = mod(p, box) - box * 0.5;
        vec3 w = uCam + p; w.y += end * 1.4; w.x += end * 0.08;
        vA = 1.0 - smoothstep(30.0, 45.0, length(p.xz));
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: `uniform float uAlpha; varying float vA; void main() { gl_FragColor = vec4(vec3(0.85), uAlpha * vA); }`,
    transparent: true, depthWrite: false,
  });
  const l = new THREE.LineSegments(g, m);
  l.frustumCulled = false;
  l.visible = false;
  return l;
}

export class Game {
  constructor(canvas, hudCanvas) {
    this.canvas = canvas;
    this.params = new URLSearchParams(location.search);
    if (this.params.has('nosave')) Logbook.savingDisabled = true;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE_BASE;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.3, 45000);
    this.scene.add(this.camera);
    this.mapRoot = new THREE.Group();
    this.scene.add(this.mapRoot);
    this.timeUniform = { value: 0 };
    this.fm = new FlightModel();
    this.plane = new AircraftModel();
    this.scene.add(this.plane.node);
    this.effects = new Effects(this.scene);
    this.audio = new AudioSystem();
    if (this.params.has('mute')) this.audio.muted = true;
    this.hud = new HUD(hudCanvas);
    this.input = new Input(hudCanvas, this.hud, () => this.audio.unlock());
    this.hud.input = this.input;
    this.hud.touchUI = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window || this.params.has('touch');
    this.log = Logbook.load();
    this.board = new MissionBoard();
    this.aero = new Aerobatics();

    this.mode = 'title';
    this.cam = CHASE;
    this.simTime = 0; this.accum = 0; this.lastTime = 0;
    this.camQuat = new THREE.Quaternion(); this.camInit = false; this.flybyPos = null;
    this.lookYaw = 0; this.lookPitch = 0; this.zoom = 1; this.orbitAngle = 0;
    this.todIndex = 0; this.weather = 0;
    this.smokeOn = false; this.invertPitch = false;
    this.calloutsDone = new Set();
    this.lastPullUp = -10; this.lastTail = -10; this.lastStallVoice = -10;
    this.crashTime = null; this.engineStarting = null; this.firstLiftoff = true;
    this.summitRunway = '09';
    this.throttleStopHeld = false;
    this.lastSave = 0; this.overlayKind = 0; this.accident = null;
    this.nextThunder = 25; this.lastTouchdown = null;
    this.inSpace = false; this.titleDim = -0.5;
    this.planeHealth = 100; this.repairTimer = 0; this.shake = 0; this.pendingShock = null;
    this.destroyedCount = 0; this.lastDust = 0;
    this.lastPlanePos = [0, 0, 0];
    this.loading = true;
    this.baseFogStart = 1800; this.baseFogEnd = 14000;
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3();
    this.setupScene();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.hud.resize();
  }

  // ---------------------------------------------------------------- scene
  setupScene() {
    const P = this.plane;
    this.gunL = new THREE.Object3D(); this.gunL.position.set(-1.7, -0.35, -2.2);
    this.gunR = new THREE.Object3D(); this.gunR.position.set(1.7, -0.35, -2.2);
    this.nose = new THREE.Object3D(); this.nose.position.set(0, 0, -4.2);
    this.engineSpot = new THREE.Object3D(); this.engineSpot.position.set(0, 0.3, -2.6);
    P.body.add(this.gunL, this.gunR, this.nose, this.engineSpot);
    // sky dome, environment, sun
    this.skyMat = makeSkyMaterial(false);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.skyMat);
    this.sky.renderOrder = -100; this.sky.frustumCulled = false; this.sky.scale.setScalar(1000);
    this.scene.add(this.sky);
    this.envMat = makeSkyMaterial(true);
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.envMat));
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.castShadow = true;
    const S = sun.shadow;
    S.mapSize.set(2048, 2048);
    S.camera.left = -180; S.camera.right = 180; S.camera.top = 180; S.camera.bottom = -180;
    S.camera.near = 10; S.camera.far = 4000;
    S.bias = -0.0004; S.normalBias = 0.6;
    S.intensity = 0.78;
    this.sun = sun;
    this.scene.add(sun, sun.target);
    this.scene.fog = new THREE.Fog(0xffffff, 1800, 14000);
    // space: star dome + sun disc, added on top of the sky
    const domeMat = new THREE.MeshBasicMaterial({ map: starTexture(), side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending, transparent: false, opacity: 0 });
    this.spaceDome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), domeMat);
    this.spaceDome.renderOrder = -99; this.spaceDome.frustumCulled = false; this.spaceDome.visible = false;
    this.scene.add(this.spaceDome);
    const sunTex = new THREE.CanvasTexture(pixelCanvas(128, 128, (x, y) => {
      const d = Math.hypot(x / 64 - 1, y / 64 - 1);
      const a = Math.pow(clamp(1 - d, 0, 1), 0.35);
      return [1, 1, 0.95, a];
    }));
    this.spaceSun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false, toneMapped: false, transparent: false }));
    this.spaceSun.renderOrder = -98; this.spaceSun.visible = false;
    this.scene.add(this.spaceSun);
    // particle trails attached to the plane
    const fx = this.effects;
    const anchor = (o) => () => o.getWorldPosition(this._v2).toArray();
    this.smoke = fx.emit(trailSpec(9, 1.3, 7, 0.55, { follow: anchor(P.tail) }));
    this.vapor = [P.tipL, P.tipR].map((t) => fx.emit(trailSpec(0.55, 0.35, 2.5, 0.4, { follow: anchor(t) })));
    this.damageSmoke = fx.emit(trailSpec(5, 1.1, 6, 0.7, { follow: anchor(this.engineSpot), color: [0.12, 0.12, 0.12, 0.7], tex: 'puff' }));
    this.damageFire = fx.emit(trailSpec(0.4, 0.7, 0.4, 1, { follow: anchor(this.engineSpot), color: [1, 0.55, 0.15, 1], additive: true }));
    this.plasma = fx.emit(trailSpec(0.35, 1.4, 2.2, 0.9, { follow: anchor(this.nose), color: [1, 0.5, 0.15, 0.9], additive: true }));
    this.rain = rainMesh();
    this.scene.add(this.rain);
  }

  async start(progress) {
    await this.loadMap(this.params.has('map') ? clamp(parseInt(this.params.get('map'), 10) || 0, 0, 3) : 0, progress);
    this.resetToRunway(0, false);
    this.loading = false;
    this.renderer.setAnimationLoop((t) => this.frame(t / 1000));
  }

  // ---------------------------------------------------------------- maps
  async loadMap(id, progress) {
    this.loading = true;
    this.weapons?.clear();
    if (this.world) {
      this.mapRoot.remove(this.world.root, this.traffic.root, this.people.root);
      this.world.dispose();
    }
    if (this.accident) this.clearAccident();
    this.effects.clear();
    this.mapID = id;
    const t = new Terrain(id);
    const tg = new Targets();
    this.effects.groundAt = (x, z) => Math.max(t.height(x, z), 0);
    const w = new World(t, tg, this.effects, this.timeUniform);
    await w.build(progress);
    progress?.('traffic');
    await new Promise((r) => setTimeout(r, 0));
    this.mapRoot.add(w.root);
    const tr = new Traffic(t, tg, this.effects);
    this.mapRoot.add(tr.root);
    const pp = new People(t, w, tg, this.effects);
    this.mapRoot.add(pp.root);
    this.terrain = t; this.world = w; this.targets = tg; this.traffic = tr; this.people = pp;
    if (!this.weapons) this.weapons = new WeaponSystem(this.scene, tg, t, this.effects);
    else { this.weapons.targets = tg; this.weapons.terrain = t; }
    this.fm.ground = (x, z) => { const g = t.ground(x, z); return g[1] === SURF.paved ? [g[0] + 0.3, g[1]] : g; };
    this.hud.setMap(t.mapImage(256), t.airports.map((a) => [[a.cx, a.cz], a.code]));
    this.refreshLandmarkMap();
    this.board.active = null;
    this.fm.payload = 0;
    this.destroyedCount = 0;
    this.pendingShock = null;
    this.applyTime(this.todIndex);
    this.hud.setTitleMap(id, false);
    // compile shaders up front so the first frames don't hitch
    try { this.renderer.compile(this.scene, this.camera); } catch (e) { /* optional */ }
  }

  selectMap(id) {
    if (id === this.mapID || this.loading) return;
    this.hud.setTitleMap(id, true);
    this.loading = true;
    setTimeout(async () => {
      await this.loadMap(id);
      this.resetToRunway(0, false);
      this.loading = false;
      this.hud.setTitleMap(id, false);
    }, 60);
  }

  applyTime(i) {
    const storm = WEATHERS[this.weather].storm;
    const t = storm ? stormy(TIMES[i]) : TIMES[i];
    this.tod = t;
    this.rain.visible = storm;
    setSkyUniforms(this.skyMat, t);
    setSkyUniforms(this.envMat, t);
    const env = this.pmrem.fromScene(this.envScene, 0.02);
    if (this.envRT) this.envRT.dispose();
    this.envRT = env;
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = t.ambient * 0.9;
    this.sun.color.copy(srgb(...t.sunColor));
    this.sun.intensity = (t.sunIntensity / 1000) * SUN_K;
    this.sunDir = sunDirection(t);
    this.scene.fog.color.copy(fogColor(t));
    this.baseFogStart = 1800; this.baseFogEnd = t.fogDistance;
    this.world?.tintClouds(t.cloudTint);
  }

  // ---------------------------------------------------------------- resets
  resetToRunway(idx, keepEngine = true) {
    const ap = this.terrain.airports[idx];
    const st = ap.start;
    const wasOn = this.fm.engineOn;
    this.fm.reset([st.pos[0], ap.elevation + 0.3 + this.fm.gearHeight, st.pos[1]], st.heading, 0, true);
    this.fm.engineOn = keepEngine && wasOn;
    this.fm.rpm = this.fm.engineOn ? 0.08 : 0;
    this.afterReset();
  }

  airStart(course) {
    const fm = this.fm, T = this.terrain;
    if (course) {
      const hbr = T.airports[0];
      fm.reset([hbr.cx + 600, 760, hbr.cz + 1200], 0.35, 60, false);
    } else {
      const ap = T.airports[1];
      const dist = 3400, slope = Math.tan((3.5 * Math.PI) / 180);
      let best = null;
      for (const s of [-1, 1]) {
        const thr = ap.world((s * ap.length) / 2, 0);
        const start = ap.world(s * (ap.length / 2 + dist), 0);
        let worst = 0;
        for (let k = 0; k <= 40; k++) {
          const f = k / 40;
          const p = [start[0] + (thr[0] - start[0]) * f, start[1] + (thr[1] - start[1]) * f];
          worst = Math.max(worst, T.height(p[0], p[1]) + 60 - (ap.elevation + dist * (1 - f) * slope));
        }
        const hdg = Math.atan2(thr[0] - start[0], -(thr[1] - start[1]));
        if (!best || worst < best.worst) best = { start, hdg, worst };
      }
      this.summitRunway = best.hdg > 0 ? '09' : '27';
      const y = ap.elevation + dist * slope + best.worst + 40;
      fm.reset([best.start[0], y, best.start[1]], best.hdg, 42, false);
      fm.gearDown = true; fm.gearPos = 1;
      fm.flapSetting = 2; fm.flap = 2 / 3;
      fm.throttle = 0.5;
    }
    fm.engineOn = true;
    this.afterReset();
  }

  afterReset() {
    this.planeHealth = 100;
    this.plane.node.visible = true;
    this.crashTime = null; this.engineStarting = null;
    this.camInit = false; this.flybyPos = null;
    this.calloutsDone.clear();
    this.lastPlanePos = this.fm.pos.slice();
    this.audio.synth.alive = 1;
  }

  startFlying() {
    this.mode = 'flying';
    this.hud.titleVisible = false;
    if (!this.fm.engineOn) { this.audio.play('starter', 0.9); this.engineStarting = this.simTime; }
    const sub = this.hud.touchUI ? 'Throttle lever up to full · RUD ▶ to stay straight · pull the stick down to rotate at 60 kt'
      : 'Full power (SHIFT) · right rudder (E) to stay straight · W to rotate at 60 kt';
    this.toast('CLEARED FOR TAKE-OFF', sub, C(1, 0.85, 0.35), 6);
  }

  toast(t, sub = '', color = '#fff', dur = 3) { this.hud.showToast(t, sub, color, dur, this.simTime); }

  // ---------------------------------------------------------------- loop
  frame(time) {
    let dt = this.lastTime === 0 ? 1 / 60 : time - this.lastTime;
    this.lastTime = time;
    dt = Math.min(Math.max(dt, 0), 0.05);
    if (this.loading) {
      // keep the title visible (with the LOADING text) while a map builds
      this.drawHUD();
      return;
    }
    this.handleActions();
    this.handlePresses();
    const [mdx, mdy, sc] = this.input.takeMouse();
    if (this.mode !== 'paused') { this.simTime += dt; this.simulate(dt); }
    this.timeUniform.value = this.simTime;
    this.updateVisuals(dt);
    this.updateCamera(dt, mdx, mdy, sc);
    this.effects.update(this.mode === 'paused' ? 0 : dt, this.camera.position);
    this.updateAudio();
    this.renderer.render(this.scene, this.camera);
    this.drawHUD();
  }

  // ---------------------------------------------------------------- input
  handleActions() {
    for (const a of this.input.drainActions()) {
      if (a === 'closeHelp') { this.hud.helpVisible = false; continue; }
      if (this.hud.helpVisible) { this.hud.helpVisible = false; continue; }
      if (a === 'closeOverlay') { this.overlayKind = 0; this.hud.hideOverlay(); continue; }
      if (a.startsWith('board:')) { this.key('Digit' + a.slice(6)); continue; }
      if (a.startsWith('weapon:')) { this.key('Digit' + (parseInt(a.slice(7), 10) + 1)); continue; }
      if (a.startsWith('menu:')) { this.menuAction(a.slice(5)); continue; }
      const map = { start: 'Space', mapPrev: 'ArrowLeft', mapNext: 'ArrowRight', time: 'KeyT', music: 'KeyM', help: 'KeyH', gear: 'KeyG', flapsDown: 'KeyF', flapsUp: 'KeyV', camera: 'KeyC', smoke: 'KeyX', menu: 'KeyP' };
      if (map[a]) this.key(map[a]);
    }
  }

  menuAction(a) {
    const resume = () => { if (this.mode === 'paused') { this.mode = 'flying'; this.hud.pauseVisible = false; } };
    const keys = { weather: 'KeyK', time: 'KeyT', music: 'KeyM', leveller: 'KeyL', invert: 'KeyI', trimDown: 'BracketLeft', trimUp: 'BracketRight', camera: 'KeyC', smoke: 'KeyX', help: 'KeyH' };
    switch (a) {
      case 'resume': resume(); this.audio.play('blip', 0.5); return;
      case 'jobs': resume(); this.key('KeyJ'); return;
      case 'logbook': resume(); this.key('KeyO'); return;
      case 'restart': resume(); this.key('KeyR'); return;
      case 'airCruise': resume(); this.key('KeyY'); return;
      case 'airSummit': resume(); this.key('KeyU'); return;
    }
    if (keys[a]) this.key(keys[a]);
  }

  handlePresses() { for (const k of this.input.drainPresses()) this.key(k); }

  key(k) {
    const digits = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'];
    if (this.overlayKind === 1 && ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit0'].includes(k)) { this.boardKey(k); return; }
    if (this.overlayKind !== 0 && (k === 'Escape' || (k === 'KeyJ' && this.overlayKind === 1) || (k === 'KeyO' && this.overlayKind === 2))) {
      this.overlayKind = 0; this.hud.hideOverlay(); return;
    }
    if (this.mode === 'title') {
      const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(k);
      if (i >= 0) { this.selectMap(i); return; }
      if (k === 'ArrowLeft' || k === 'ArrowRight') { const n = MAPS.length; this.selectMap((this.mapID + (k === 'ArrowRight' ? 1 : n - 1)) % n); return; }
      if (k === 'Space' || k === 'Enter') this.startFlying();
      else if (k === 'KeyM') this.toggleMusic();
      else if (k === 'KeyT') this.cycleTime();
      else if (k === 'KeyH') this.hud.helpVisible = !this.hud.helpVisible;
      return;
    }
    const fm = this.fm;
    switch (k) {
      case 'KeyP': case 'Escape':
        this.mode = this.mode === 'paused' ? 'flying' : 'paused';
        this.hud.pauseVisible = this.mode === 'paused';
        this.audio.play('blip', 0.5);
        break;
      case 'KeyH': this.hud.helpVisible = !this.hud.helpVisible; break;
      case 'KeyC':
        this.cam = (this.cam + 1) % 4;
        this.lookYaw = 0; this.lookPitch = 0; this.flybyPos = null;
        this.toast(CAMS[this.cam]);
        break;
      case 'KeyM': this.toggleMusic(); break;
      case 'KeyT': this.cycleTime(); break;
      case 'KeyJ': this.openBoard(); break;
      case 'KeyO': this.openLogbook(); break;
      case 'KeyK': this.cycleWeather(); break;
      case 'KeyX':
        this.smokeOn = !this.smokeOn;
        this.audio.play('click');
        this.toast(this.smokeOn ? 'SMOKE ON' : 'SMOKE OFF');
        break;
      case 'KeyF':
        if (fm.flapSetting < 3) { fm.flapSetting++; this.audio.play('flaps', 0.8); }
        this.toast(`FLAPS ${fm.flapSetting * 10}°`);
        break;
      case 'KeyV':
        if (fm.flapSetting > 0) { fm.flapSetting--; this.audio.play('flaps', 0.8); }
        this.toast(`FLAPS ${fm.flapSetting * 10}°`);
        break;
      case 'KeyG':
        if (fm.onGround) this.toast('GEAR LOCKED', "The gear can't retract on the ground");
        else if (!fm.crashed) {
          fm.gearDown = !fm.gearDown;
          this.audio.play('gear', 0.9);
          this.toast(fm.gearDown ? 'GEAR DOWN' : 'GEAR UP');
        }
        break;
      case 'KeyR': {
        this.resetToRunway(0);
        if (!fm.engineOn) { this.audio.play('starter', 0.9); this.engineStarting = this.simTime; }
        const ap = this.terrain.airports[0];
        this.toast(ap.name + ' · RUNWAY ' + (ap.alongX ? '09' : '36'), this.hud.touchUI ? 'Throttle lever up for power' : 'Hold SHIFT for power');
        break;
      }
      case 'Tab':
        this.weapons.current = (this.weapons.current + 1) % WEAPONS.length;
        this.audio.play('switch', 0.8);
        this.toast(WEAPONS[this.weapons.current].name, '', '#fff', 1.2);
        break;
      case 'KeyY': this.airStart(true); this.toast('AIR START', '2,500 ft · 115 kt · gear up'); break;
      case 'KeyU': {
        this.airStart(false);
        const ap = this.terrain.airports[1];
        this.toast(ap.name + ' APPROACH', `Runway ${this.summitRunway} · elevation ${Math.floor(ap.elevation * 3.28)} ft · flaps 20, gear down`);
        break;
      }
      case 'BracketLeft': case 'BracketRight':
        fm.trim = clamp(fm.trim + (k === 'BracketLeft' ? -0.05 : 0.05), -0.6, 0.6);
        if (Math.abs(fm.trim) < 1e-6) fm.trim = 0;
        this.toast(`TRIM ${fm.trim >= 0 ? '+' : '-'}${Math.abs(Math.round(fm.trim * 100))}%`, fm.trim > 0 ? 'nose up' : fm.trim < 0 ? 'nose down' : 'neutral', '#fff', 1);
        break;
      case 'KeyL':
        fm.assist = !fm.assist;
        this.toast(fm.assist ? 'WING LEVELLER ON' : 'WING LEVELLER OFF', fm.assist ? '' : 'Full manual — the plane holds whatever bank you give it');
        break;
      case 'KeyI':
        this.invertPitch = !this.invertPitch;
        this.toast(this.invertPitch ? 'PITCH INVERTED' : 'PITCH NORMAL', this.hud.touchUI ? (this.invertPitch ? 'stick down = nose down' : 'stick down = nose up') : this.invertPitch ? 'W = nose down' : 'W = nose up');
        break;
      default: {
        const wi = digits.indexOf(k);
        if (wi >= 0) {
          this.weapons.current = wi;
          this.audio.play('switch', 0.8);
          this.toast(WEAPONS[wi].name, wi === NUKE ? 'Drop it from high up — and fly away fast' : '∞ ammo', wi === NUKE ? C(1, 0.8, 0.2) : '#fff', 1.5);
        }
      }
    }
  }

  toggleMusic() {
    this.audio.music.enabled = !this.audio.music.enabled;
    this.audio.send(true);
    this.toast(this.audio.music.enabled ? 'MUSIC ON' : 'MUSIC OFF');
  }
  cycleTime() {
    this.todIndex = (this.todIndex + 1) % TIMES.length;
    this.applyTime(this.todIndex);
    this.toast(TIMES[this.todIndex].name);
  }

  // ---------------------------------------------------------------- simulation
  simulate(dt) {
    let pitch = 0, roll = 0, yaw = 0;
    const I = this.input, fm = this.fm;
    if (this.mode === 'flying' && !fm.crashed) {
      if (I.isDown('KeyW') || I.isDown('ArrowUp')) pitch += 1;
      if (I.isDown('KeyS') || I.isDown('ArrowDown')) pitch -= 1;
      if (I.isDown('KeyD') || I.isDown('ArrowRight')) roll += 1;
      if (I.isDown('KeyA') || I.isDown('ArrowLeft')) roll -= 1;
      if (I.isDown('KeyE')) yaw += 1;
      if (I.isDown('KeyQ')) yaw -= 1;
      // touch stick: pull down = nose up (like a real stick)
      const dz = (v) => (Math.abs(v) < 0.06 ? 0 : (v - Math.sign(v) * 0.06) / 0.94);
      pitch += dz(I.stick.y);
      roll += dz(I.stick.x);
      yaw += I.rudder;
      if (this.invertPitch) pitch = -pitch;
      let thr = 0;
      if (I.shift || I.isDown('Equal') || I.isDown('NumpadAdd')) thr += 1;
      if (I.ctrl || I.isDown('Minus') || I.isDown('NumpadSubtract')) thr -= 1;
      const fireBtn = I.fireId !== null;
      fm.brake = ((I.isDown('Space') || fireBtn) && fm.onGround) || I.isDown('KeyB');
      const trigger = ((I.isDown('Space') || fireBtn) && !fm.onGround) || I.mouseFire;
      if (trigger) this.weapons.fire(fm, this.simTime);
      // game controller (the original reads GCController's extended gamepad)
      const g = this.gamepad();
      if (g) {
        const ax = (i) => { const v = g.axes[i] || 0; return Math.abs(v) < 0.08 ? 0 : v; };
        const bv = (i) => (g.buttons[i] ? g.buttons[i].value || (g.buttons[i].pressed ? 1 : 0) : 0);
        const bp = (i) => !!(g.buttons[i] && g.buttons[i].pressed);
        roll += ax(0);
        pitch += ax(1) * (this.invertPitch ? -1 : 1);   // stick back = nose up
        yaw += bv(5) - bv(4);
        thr += bv(7) - bv(6);
        if (bp(0)) { if (fm.onGround) fm.brake = true; else this.weapons.fire(fm, this.simTime); }
        this.lookYaw -= ax(2) * dt * 2;
        this.lookPitch += -ax(3) * dt * 1.5;
        if (this.padEdge('x', bp(2)) && !fm.onGround) { fm.gearDown = !fm.gearDown; this.audio.play('gear', 0.9); }
        if (this.padEdge('y', bp(3))) { this.cam = (this.cam + 1) % 4; this.flybyPos = null; }
        if (this.padEdge('b', bp(1))) { fm.flapSetting = (fm.flapSetting + 1) % 4; this.audio.play('flaps', 0.8); }
      }
      if (I.throttleSet !== null) {
        fm.throttle = I.throttleSet;
      } else if (thr !== 0 && !this.throttleStopHeld) {
        const t0 = fm.throttle;
        let nt = t0 > 1 || (t0 >= 1 && thr > 0) ? t0 * Math.exp(thr * dt * 1.25) : t0 + thr * dt * 0.55;
        for (const stop of [0, 1]) {
          if ((t0 - stop) * (nt - stop) < 0 || (t0 !== stop && nt === stop)) { nt = stop; this.throttleStopHeld = true; }
        }
        if (t0 > 1 && nt < 1) { nt = 1; this.throttleStopHeld = true; }
        fm.throttle = clamp(nt, -1, 100);
      } else if (thr === 0) this.throttleStopHeld = false;
      pitch = clamp(pitch, -1, 1); roll = clamp(roll, -1, 1); yaw = clamp(yaw, -1, 1);
    } else {
      fm.brake = this.mode === 'title';
    }
    fm.wind = this.currentWind();
    fm.turbulence = WEATHERS[this.weather].turbulence;
    if (this.engineStarting !== null && this.simTime - this.engineStarting > 1.05) {
      fm.engineOn = true; fm.rpm = Math.max(fm.rpm, 0.2); this.engineStarting = null;
    }
    const h = 1 / 240;
    this.accum += dt;
    let steps = 0;
    while (this.accum >= h && steps < 20) { fm.step(h, pitch, roll, yaw); this.accum -= h; steps++; }
    if (steps >= 20) this.accum = 0;
    for (const e of fm.events) this.handle(e);
    fm.events.length = 0;
    this.weapons.update(dt);
    this.weapons.updateLock(fm);
    for (const e of this.weapons.events) this.handleWeapon(e);
    this.weapons.events.length = 0;
    this.activities(dt);
    this.callouts();
  }

  gamepad() {
    if (!navigator.getGamepads) return null;
    try { for (const g of navigator.getGamepads()) if (g && g.connected && g.mapping === 'standard') return g; } catch (e) { /* not allowed */ }
    return null;
  }
  padEdge(name, pressed) {
    this.padPrev = this.padPrev || {};
    const was = !!this.padPrev[name];
    this.padPrev[name] = pressed;
    return pressed && !was;
  }

  nearestAirport() {
    const p = this.fm.pos;
    return this.terrain.airports.find((ap) => { const [al, ac] = ap.local(p[0], p[2]); return Math.abs(al) < ap.length / 2 + 200 && Math.abs(ac) < 300; });
  }

  handle(e) {
    const fm = this.fm;
    switch (e.type) {
      case 'touchdown': {
        const fpm = e.fpm, surf = e.surface;
        this.audio.play('touch', clamp(0.35 + fpm / 600, 0.35, 1.2));
        this.effects.tyreSmoke([fm.pos[0], fm.pos[1] - (fm.gearHeight - 0.2), fm.pos[2]], clamp(0.5 + fpm / 300, 0.5, 3));
        if (fpm > 500) this.audio.play('thud', 0.8);
        const c = fpm < 400 ? C(0.6, 0.95, 1) : fpm < 700 ? C(1, 0.9, 0.4) : C(1, 0.55, 0.3);
        let sub = fpm < 700 ? '' : 'Hard landing — check the gear';
        const ap = this.nearestAirport();
        if (ap && surf === SURF.paved) sub = capitalized(ap.name) + (sub ? ' · ' + sub : '');
        else if (surf === SURF.grass) sub = 'Off-field landing' + (sub ? ' · ' + sub : '');
        const apIdx = surf === SURF.paved ? this.airportIndex(60) : null;
        this.lastTouchdown = { fpm, airport: apIdx };
        if (this.simTime > 3 && this.mode === 'flying') {
          this.log.landings++;
          if (apIdx !== null) { const code = this.terrain.airports[apIdx].code; this.log.landingsAt[code] = (this.log.landingsAt[code] || 0) + 1; }
          if (fpm < (this.log.bestLandingFPM ?? 1e9) && apIdx !== null) this.log.bestLandingFPM = fpm;
        }
        const m = this.board.active;
        if (m && m.kind.type === 'precision' && apIdx === m.kind.at && this.simTime > 3) this.scorePrecision(fpm, m.kind.at);
        else if (this.simTime > 3) this.toast(`TOUCHDOWN  ${fpm.toFixed(0)} FT/MIN`, sub, c, 4);
        this.calloutsDone.clear();
        break;
      }
      case 'liftoff':
        if (this.firstLiftoff && this.simTime > 3) {
          this.firstLiftoff = false;
          this.toast('POSITIVE RATE', this.hud.touchUI ? 'GEAR up · FLAP− above 400 ft' : 'Gear up (G) · flaps up (V) above 400 ft', C(0.5, 0.95, 1), 4);
        }
        break;
      case 'tailStrike':
        if (this.simTime - this.lastTail > 2) {
          this.lastTail = this.simTime;
          this.audio.play('scrape', 0.8);
          this.toast('TAIL STRIKE', 'Ease off the back pressure', C(1, 0.6, 0.3));
        }
        break;
      case 'crash': {
        this.crashTime = this.simTime;
        this.audio.play(e.water ? 'splash' : 'crash', 1);
        this.audio.synth.alive = 0;
        this.spawnExplosion(fm.pos.slice(), e.water);
        this.plane.node.visible = false;
        this.log.crashes++;
        let note = '';
        if (this.board.active) { this.board.active = null; fm.payload = 0; this.clearAccident(); note = ' · job failed'; }
        const how = this.hud.touchUI ? ' · MENU → RESTART or AIR START' : ' · press R to restart, Y for an air start';
        this.toast(e.water ? 'SPLASH DOWN' : 'CRASHED', e.reason + note + how, C(1, 0.35, 0.3), 9);
        break;
      }
    }
  }

  callouts() {
    const fm = this.fm;
    if (this.mode !== 'flying' || fm.crashed) return;
    const aglFt = fm.agl * 3.281;
    if (fm.onGround || aglFt > 650) { if (aglFt > 650) this.calloutsDone.clear(); return; }
    if (fm.gearDown && fm.vel[1] < -0.3) {
      for (const th of [500, 100, 50, 40, 30, 20, 10]) {
        if (aglFt < th && !this.calloutsDone.has(th)) {
          this.calloutsDone.add(th);
          this.audio.say(th === 500 ? 'five hundred' : th === 100 ? 'one hundred' : String(th));
          break;
        }
      }
    }
    const vs = fm.vel[1];
    if (fm.agl < 160 && vs < -9 && fm.agl / -vs < 5.5 && this.simTime - this.lastPullUp > 3.5 && !(fm.gearDown && vs > -6)) {
      this.lastPullUp = this.simTime;
      this.audio.play('warn', 0.7);
      this.audio.say('Terrain. Pull up!');
    }
    if (fm.stalled && this.simTime - this.lastStallVoice > 5) { this.lastStallVoice = this.simTime; this.audio.say('Stall. Stall.'); }
  }

  // ---------------------------------------------------------------- weapons
  worldOf(o) { return o.getWorldPosition(this._v).toArray(); }

  handleWeapon(e) {
    const me = this.fm.pos;
    switch (e.type) {
      case 'fired': {
        const fwd = this.fm.forward;
        switch (e.w) {
          case GUN: this.audio.play('gun', 0.5); this.effects.muzzleFlash(this.worldOf(this.weapons.alternateSide ? this.gunR : this.gunL), fwd, false, this.fm.vel); break;
          case CANNON: this.audio.play('cannon', 0.7); this.effects.muzzleFlash(this.worldOf(this.nose), fwd, true, this.fm.vel); break;
          case ROCKETS: this.audio.play('rocket', 0.7); break;
          case MISSILES: this.audio.play('missile', 0.8); break;
          case BOMBS: this.audio.play('release', 0.8); this.audio.play('whistle', 0.5); break;
          case NUKE:
            this.audio.play('release', 1);
            this.audio.say('Nuclear weapon released.');
            this.toast('NUKE AWAY', 'Climb and turn away — the blast reaches 1.7 km', C(1, 0.8, 0.2), 4);
            this.log.nukes += 0;
            break;
        }
        break;
      }
      case 'explosion': {
        const p = e.pos, r = e.radius;
        const d = V.dist(p, me);
        this.targets.blast(p, r, r * r * 2.5 + 60);
        this.people.scare(p, r * 10 + 60, e.water ? 0 : r * 1.3);
        this.audio.playAt(r >= 40 ? 'boomL' : r >= 20 ? 'boomM' : 'boomS', d, 1, r * 25);
        this.shake = Math.max(this.shake, Math.min(1.2, (r * 6) / Math.max(d, 20)));
        if (!e.water && r >= 40) this.world.terrainChanged(this.terrain.crater(p[0], p[2], r * 0.55, r * 0.12, r * 0.9));
        if (d < r * 0.6 && !this.fm.crashed) this.fm.forceCrash('Caught in your own explosion');
        else if (d < r * 2.2 && !this.fm.crashed) this.damagePlane(55 * (1 - d / (r * 2.2)), 'Shrapnel from your own blast');
        break;
      }
      case 'nuke': this.detonateNuke(e.pos); break;
    }
  }

  damagePlane(amount, why) {
    if (!(amount > 1) || this.fm.crashed) return;
    const before = this.planeHealth;
    this.planeHealth = Math.max(0, this.planeHealth - amount);
    this.audio.play('thud', 0.8);
    this.shake = Math.max(this.shake, 0.6);
    if (this.planeHealth <= 0) { this.fm.forceCrash(why); return; }
    if (before >= 60 && this.planeHealth < 60) this.toast('ENGINE DAMAGED', 'Smoking and losing power — land at an airport to repair', C(1, 0.6, 0.3), 4);
    if (before >= 30 && this.planeHealth < 30) { this.toast('ENGINE FIRE!', 'Power failing — get it on the ground', C(1, 0.35, 0.25), 4); this.audio.say('Engine fire.'); }
  }

  detonateNuke(p) {
    const d = V.dist(p, this.fm.pos);
    this.effects.nuke(p);
    this.hud.flashNuke(clamp(1.2 - d / 25000, 0.35, 1), this.simTime);
    this.effects.suppressed = true;
    this.targets.blast(p, 1700, 1e9);
    this.effects.suppressed = false;
    const rng = new RNG(Math.floor(this.simTime * 100));
    for (let i = 0; i < 14; i++) {
      const a = rng.range(0, 6.28), r = rng.range(200, 1500);
      const q = [p[0] + Math.cos(a) * r, p[2] + Math.sin(a) * r];
      const h = this.terrain.height(q[0], q[1]);
      if (h > 0) this.effects.fire([q[0], h, q[1]], rng.range(10, 25), 60);
    }
    this.people.scare(p, 7000, 2600);
    this.world.terrainChanged(this.terrain.crater(p[0], p[2], 330, p[1] < 1 ? 20 : 60, 2600));
    this.audio.playAt('nuke', d, 1.2, 30000);
    this.shake = 1.5;
    this.log.nukes++;
    if (d < 1300 && !this.fm.crashed) this.fm.forceCrash('Vaporised by your own nuclear bomb');
    else this.pendingShock = { time: this.simTime + d / 340, pos: p };
  }

  // ---------------------------------------------------------------- activities
  airportIndex(radius) {
    const p = this.fm.pos;
    const i = this.terrain.airports.findIndex((ap) => {
      const [al, ac] = ap.local(p[0], p[2]);
      return Math.abs(al) < ap.length / 2 + radius && ac > -ap.width / 2 - radius && ac < ap.apronAcross + 45 + radius;
    });
    return i >= 0 ? i : null;
  }
  stoppedAt() {
    const fm = this.fm;
    if (!(fm.onGround && V.len(fm.vel) < 2.5 && !fm.crashed)) return null;
    return this.airportIndex(5);
  }

  currentWind() {
    const w = WEATHERS[this.weather];
    if (w.speed <= 0) return [0, 0, 0];
    const t = this.simTime;
    const gust = w.gust * (0.5 * Math.sin(t * 0.37) + 0.3 * Math.sin(t * 1.13 + 1) + 0.2 * Math.sin(t * 2.9 + 2));
    const spd = Math.max(0, w.speed + gust);
    const from = ((w.from + 12 * Math.sin(t * 0.05)) * Math.PI) / 180;
    const shear = this.fm.onGround ? 0.8 : Math.min(1, 0.7 + this.fm.agl / 300);
    return [-Math.sin(from) * spd * shear, 0, Math.cos(from) * spd * shear];
  }

  advisory() {
    const fm = this.fm;
    if (this.mode !== 'flying' || fm.crashed) return '';
    const n = this.weapons.nukeInFlight;
    if (n) return `NUKE FALLING · ${Math.max(0, n[1] - Math.max(this.terrain.height(n[0], n[2]), 0)).toFixed(0)} m to go · GET CLEAR!`;
    if (fm.pos[1] > 100000) return `SPACE · ${(fm.pos[1] / 1000).toFixed(0)} KM · reaction-control jets active`;
    if (fm.pos[1] > 20000) return `${(fm.pos[1] / 1000).toFixed(0)} KM · the air is almost gone — steering by thruster`;
    if (fm.pos[1] > 6400 && fm.throttle <= 1) return 'SERVICE CEILING — PROPELLER STARVING FOR AIR (boost past 100% for rocket power)';
    return '';
  }

  landmarkKey(name) { return this.mapID === ISLAND ? name : MAPS[this.mapID].name + ': ' + name; }
  refreshLandmarkMap() {
    this.hud.setLandmarks(this.world.landmarks.map((l) => [[l.pos[0], l.pos[2]], this.log.landmarks.includes(this.landmarkKey(l.name))]));
  }

  activities(dt) {
    if (this.mode !== 'flying') return;
    const fm = this.fm, pos = fm.pos.slice(), log = this.log;
    if (fm.pos[1] > 400000) { fm.pos[1] = 400000; if (fm.vel[1] > 0) fm.vel[1] = 0; }
    log.maxAltKm = Math.max(log.maxAltKm, fm.pos[1] / 1000);
    if (!this.inSpace && fm.pos[1] > 100000 && !fm.crashed) {
      this.inSpace = true;
      log.spaceFlights++;
      log.save();
      this.audio.play('fanfare', 1);
      this.toast('YOU REACHED SPACE!', 'Crossed the Kármán line, 100 km up. Now try to land it…', C(0.7, 0.8, 1), 7);
    } else if (this.inSpace && fm.pos[1] < 80000) this.inSpace = false;

    if (this.targets.destroyedTotal > this.destroyedCount) { log.destroyed += this.targets.destroyedTotal - this.destroyedCount; this.destroyedCount = this.targets.destroyedTotal; }

    if (this.pendingShock && this.simTime >= this.pendingShock.time) {
      const s = this.pendingShock;
      this.pendingShock = null;
      const d = Math.max(V.dist(s.pos, pos), 1);
      const away = V.norm(V.sub(pos, s.pos));
      const kick = Math.min(70, 9e4 / d);
      if (!fm.crashed) {
        this.damagePlane(kick * 1.2, 'Torn apart by the shockwave');
        fm.vel = V.add(fm.vel, V.scale(away, kick));
        fm.omega = V.add(fm.omega, V.scale([Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1], kick * 0.02));
      }
      this.shake = Math.max(this.shake, Math.min(1.5, kick / 30));
      this.toast('SHOCKWAVE!', '', C(1, 0.7, 0.3), 2);
    }
    this.shake *= Math.max(0, 1 - dt * 2.2);

    fm.enginePower = this.planeHealth >= 60 ? 1 : this.planeHealth >= 30 ? 0.75 : 0.45;
    this.damageSmoke.rate = !fm.crashed && this.planeHealth < 60 ? 40 + (60 - this.planeHealth) * 3 : 0;
    this.damageFire.rate = !fm.crashed && this.planeHealth < 30 ? 160 : 0;
    if (this.planeHealth < 100 && this.stoppedAt() !== null) {
      this.repairTimer += dt;
      if (this.repairTimer > 3) { this.planeHealth = 100; this.repairTimer = 0; this.audio.play('chime', 0.6); this.toast('REPAIRED', 'The ground crew patched you up', C(0.5, 1, 0.6)); }
    } else this.repairTimer = 0;

    const aglM = fm.agl;
    if (!fm.crashed && aglM < 18 && !fm.onGround && fm.airspeed > 35 && this.simTime - this.lastDust > 0.08 && fm.surface !== SURF.paved) {
      this.lastDust = this.simTime;
      this.effects.dust([pos[0], Math.max(this.terrain.height(pos[0], pos[2]), 0), pos[2]], fm.surface === SURF.water, 1 - aglM / 18);
    }
    const hot = fm.airspeed > 800 && fm.airDensity > 1e-5 && fm.airDensity < 0.6;
    this.plasma.rate = hot && !fm.crashed ? Math.min(600, (fm.airspeed - 800) * 1.5) : 0;

    if (!fm.crashed && V.dist(this.lastPlanePos, pos) < 300) {
      const hit = this.targets.segment(this.lastPlanePos, pos, false, 2.4);
      if (hit) {
        const id = hit[0];
        const kind = this.targets.list[id].kind;
        this.targets.damage(id, 600);
        const why = { [KIND.tree]: 'Clipped a tree', [KIND.aircraft]: 'Mid-air collision', [KIND.balloon]: 'Flew into a hot-air balloon', [KIND.boat]: 'Hit a ship', [KIND.vehicle]: 'Hit a vehicle' }[kind] || 'Flew into a building';
        fm.forceCrash(why);
        for (const e of fm.events) this.handle(e);
        fm.events.length = 0;
      }
    }
    this.lastPlanePos = pos;

    if (!fm.crashed && (!fm.onGround || fm.airspeed > 3)) {
      log.flightSeconds += dt;
      log.distanceNM += (Math.hypot(fm.vel[0], fm.vel[2]) * dt) / 1852;
      log.maxSpeedKts = Math.max(log.maxSpeedKts, fm.airspeed * 1.944);
      log.maxAltFt = Math.max(log.maxAltFt, fm.pos[1] * 3.281);
    }
    if (this.simTime - this.lastSave > 30) { this.lastSave = this.simTime; log.save(); this.hud.flashSaved(this.simTime); }

    for (const lm of this.world.landmarks) {
      const key = this.landmarkKey(lm.name);
      if (log.landmarks.includes(key)) continue;
      if (Math.hypot(lm.pos[0] - pos[0], lm.pos[2] - pos[2]) < 450 && pos[1] - lm.pos[1] < 500 && !fm.crashed) {
        log.landmarks.push(key);
        log.save();
        this.audio.play('chime', 0.8);
        const found = this.world.landmarks.filter((l) => log.landmarks.includes(this.landmarkKey(l.name))).length;
        this.toast('LANDMARK DISCOVERED', `${lm.name} · ${found} of ${this.world.landmarks.length} found on ${capitalized(MAPS[this.mapID].name)}`, C(1, 0.85, 0.35), 4);
        this.refreshLandmarkMap();
      }
    }

    for (const t of this.aero.update(dt, fm, this.airportIndex(150) !== null, this.simTime)) {
      switch (t.type) {
        case 'roll': log.rolls++; this.audio.play('chime', 0.5); this.toast('AILERON ROLL', `${log.rolls} rolls in your logbook`, C(0.5, 0.95, 1), 2); break;
        case 'loop': log.loops++; this.audio.play('chime', 0.6); this.toast('LOOP!', `${log.loops} loops in your logbook`, C(0.5, 0.95, 1), 2.5); break;
        case 'inverted': log.longestInverted = Math.max(log.longestInverted, t.secs); this.toast('INVERTED FLIGHT', `${t.secs.toFixed(0)} seconds upside down`, C(0.5, 0.95, 1), 2); break;
        case 'lowPass': log.lowPasses++; this.audio.play('chime', 0.6); this.toast('LOW PASS!', 'The tower is not amused', C(1, 0.85, 0.35), 2.5); break;
      }
    }

    this.updateMission(dt);

    if (WEATHERS[this.weather].storm && this.simTime > this.nextThunder) {
      this.nextThunder = this.simTime + 12 + Math.random() * 23;
      this.hud.flashLightning(this.simTime);
      setTimeout(() => this.audio.play('thunder', 0.9), (0.4 + Math.random() * 2.6) * 1000);
    }
  }

  bearingText(p) {
    const dx = p[0] - this.fm.pos[0], dz = p[1] - this.fm.pos[2];
    let brg = (Math.atan2(dx, -dz) * 180) / Math.PI;
    if (brg < 0) brg += 360;
    return `${(Math.hypot(dx, dz) / 1000).toFixed(1)} km · bearing ${String(Math.round(brg) % 360).padStart(3, '0')}°`;
  }

  updateMission(dt) {
    const m = this.board.active;
    if (!m) { this.hud.setMission([]); this.hud.setMapDestination(null); return; }
    const aps = this.terrain.airports, fm = this.fm;
    const apPos = (i) => [aps[i].cx, aps[i].cz];
    const lines = [m.title];
    let dest = null;
    const here = this.stoppedAt();
    const k = m.kind;
    switch (k.type) {
      case 'cargo':
        if (!m.loaded) {
          dest = apPos(k.from);
          lines.push(`Pick up ${k.what} at ${capitalized(aps[k.from].name)}`, this.bearingText(dest));
          if (here === k.from) { m.loaded = true; fm.payload = k.kg; this.audio.play('thud', 0.6); this.toast('CARGO LOADED', `${k.kg} kg aboard — the plane will feel heavier`); }
        } else {
          dest = apPos(k.to);
          lines.push(`Deliver ${k.kg} kg to ${capitalized(aps[k.to].name)}`, this.bearingText(dest));
          if (here === k.to) {
            const hard = (this.lastTouchdown?.fpm ?? 0) > 600;
            this.complete(m, hard ? Math.floor((m.pay * 6) / 10) : m.pay, hard ? 'Hard landing damaged some cargo (−40%)' : 'Delivered safely');
            return;
          }
        }
        break;
      case 'passengers':
        if (!m.loaded) {
          dest = apPos(k.from);
          lines.push(`Pick up ${k.pax} passenger${k.pax > 1 ? 's' : ''} at ${capitalized(aps[k.from].name)}`, this.bearingText(dest));
          if (here === k.from) { m.loaded = true; fm.payload = k.pax * 85; this.audio.play('click'); this.toast('PASSENGERS BOARDED', 'Keep it gentle — no steep banks, big G or stalls'); }
        } else {
          dest = apPos(k.to);
          if (!fm.onGround) {
            if (Math.abs(fm.gLoad - 1) > 0.7) m.comfort -= dt * 9;
            if (Math.abs(fm.euler.roll) > 0.8) m.comfort -= dt * 7;
            if (fm.stallWarning > 0.5) m.comfort -= dt * 15;
            m.comfort = Math.max(m.comfort, 0);
          }
          lines.push(`Fly ${k.pax} to ${capitalized(aps[k.to].name)}`, this.bearingText(dest), `Passenger comfort ${m.comfort.toFixed(0)}%`);
          if (here === k.to) {
            const soft = (this.lastTouchdown?.fpm ?? 999) < 250;
            const pay = Math.floor(m.pay * (0.3 + (0.7 * m.comfort) / 100)) + (soft ? 150 : 0);
            this.complete(m, pay, `Comfort ${m.comfort.toFixed(0)}%` + (soft ? ' · +$150 tip for the smooth landing' : ''));
            return;
          }
        }
        break;
      case 'precision':
        dest = apPos(k.at);
        lines.push(`Land at ${capitalized(aps[k.at].name)}`, this.bearingText(dest), 'Aim 300 m past the threshold, on the centreline');
        break;
      case 'tour': {
        const todo = k.sites.filter((s) => !m.visited.has(s));
        if (todo.length) {
          const lm = this.world.landmarks[todo[0]];
          dest = [lm.pos[0], lm.pos[2]];
          lines.push(`Show the tourists: ${lm.name}`, this.bearingText(dest), `${m.visited.size} of ${k.sites.length} sights`);
          for (const i of todo) {
            const l = this.world.landmarks[i];
            if (Math.hypot(l.pos[0] - fm.pos[0], l.pos[2] - fm.pos[2]) < 550 && fm.pos[1] - l.pos[1] < 600) {
              m.visited.add(i);
              this.audio.play('chime', 0.6);
              this.toast(`"OOOH, THE ${l.name.toUpperCase()}!"`, 'The tourists are snapping photos', C(1, 0.85, 0.35), 3);
            }
          }
        } else {
          let nearest = 0, bd = Infinity;
          aps.forEach((a, i) => { const d = Math.hypot(a.cx - fm.pos[0], a.cz - fm.pos[2]); if (d < bd) { bd = d; nearest = i; } });
          dest = apPos(nearest);
          lines.push('All sights seen — land at any airport', this.bearingText(dest));
          if (here !== null) { this.complete(m, m.pay, 'Five-star review from the tourists'); return; }
        }
        break;
      }
      case 'medevac': {
        const left = (m.timeLimit ?? 0) - (this.simTime - m.started);
        if (left <= 0) {
          this.board.active = null;
          this.clearAccident();
          this.audio.play('warn', 0.6);
          this.toast('MEDEVAC FAILED', 'Out of time', C(1, 0.4, 0.3), 4);
          return;
        }
        const clock = `Time left ${Math.floor(left / 60)}:${String(Math.floor(left) % 60).padStart(2, '0')}`;
        if (!m.loaded) {
          dest = k.from;
          lines.push('Find the accident site (smoke column)', this.bearingText(k.from), clock);
          if (Math.hypot(k.from[0] - fm.pos[0], k.from[1] - fm.pos[2]) < 400 && fm.agl < 450) {
            m.loaded = true;
            this.audio.play('chime', 0.7);
            this.toast('SITE LOCATED', `Rescue team guided in — now fly the report to ${capitalized(aps[k.to].name)}`, C(1, 0.85, 0.35), 4);
          }
        } else {
          dest = apPos(k.to);
          lines.push(`Land at ${capitalized(aps[k.to].name)} — hurry!`, this.bearingText(dest), clock);
          if (here === k.to) { this.complete(m, m.pay + Math.floor(left) * 3, `${Math.floor(left)} seconds to spare`); return; }
        }
        break;
      }
    }
    this.hud.setMission(lines);
    this.hud.setMapDestination(dest);
  }

  scorePrecision(fpm, at) {
    const ap = this.terrain.airports[at], fm = this.fm;
    const [al, ac] = ap.local(fm.pos[0], fm.pos[2]);
    const along = ap.alongX ? fm.vel[0] : fm.vel[2];
    const dir = along >= 0 ? 1 : -1;
    const fromThreshold = (al + (dir * ap.length) / 2) * dir;
    const aim = Math.min(300, ap.length * 0.28);
    const sSink = 40 * clamp(1 - (fpm - 60) / 540, 0, 1);
    const sLine = 30 * clamp(1 - Math.abs(ac) / (ap.width / 2), 0, 1);
    const sPoint = 30 * clamp(1 - Math.abs(fromThreshold - aim) / 250, 0, 1);
    const total = Math.round(sSink + sLine + sPoint);
    const grade = total >= 90 ? 'ACE' : total >= 75 ? 'GREAT' : total >= 55 ? 'GOOD' : 'NEEDS PRACTICE';
    this.complete(this.board.active, total * 22, `${grade} ${total}/100 · sink ${sSink.toFixed(0)} · centreline ${sLine.toFixed(0)} · spot ${sPoint.toFixed(0)} (${Math.abs(fromThreshold - aim).toFixed(0)} m from aim)`);
  }

  complete(m, pay, note) {
    this.log.cash += pay;
    this.log.missionsDone++;
    this.log.save();
    this.board.active = null;
    this.fm.payload = 0;
    this.clearAccident();
    this.audio.play('fanfare', 0.9);
    this.toast(`JOB COMPLETE  +$${fmtInt(pay)}`, note, C(0.45, 1, 0.6), 6);
    this.board.generate(this.terrain.airports, this.world.landmarks, this.stoppedAt());
  }

  clearAccident() {
    if (!this.accident) return;
    this.scene.remove(this.accident.node);
    this.accident.emitter.dead = true;
    this.accident = null;
  }

  openBoard() {
    if (!this.board.offers.length || !this.board.active) this.board.generate(this.terrain.airports, this.world.landmarks, this.airportIndex(100));
    this.overlayKind = 1;
    const lines = [];
    const aps = this.terrain.airports, lms = this.world.landmarks;
    this.board.offers.forEach((m, i) => { lines.push(`[${i + 1}] ${m.title}`); lines.push('    ' + this.board.describe(m, aps, lms)); });
    if (this.board.active) {
      lines.push('');
      lines.push(`ACTIVE: ${this.board.active.title} — ` + this.board.describe(this.board.active, aps, lms));
      lines.push('[0] abandon the active job');
    }
    const t = this.hud.touchUI;
    this.hud.showOverlay(`JOB BOARD  ·  $${fmtInt(this.log.cash)}  ·  ${this.log.rank}`, lines,
      !this.board.active ? (t ? 'Tap a job to accept · ✕ to close' : `Press 1–${this.board.offers.length} to accept · J to close`)
        : t ? 'Finish or abandon ([0]) your current job first · ✕ to close' : 'Finish or abandon (0) your current job first · J to close', 1);
  }

  boardKey(k) {
    if (k === 'Digit0') {
      if (this.board.active) { this.board.active = null; this.fm.payload = 0; this.clearAccident(); this.toast('JOB ABANDONED'); }
      this.overlayKind = 0; this.hud.hideOverlay();
      return;
    }
    if (this.board.active) return;
    const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(k);
    if (idx < 0 || idx >= this.board.offers.length) return;
    const m = this.board.offers[idx];
    m.started = this.simTime;
    const here = this.stoppedAt();
    if (m.kind.type === 'cargo' && here === m.kind.from) { m.loaded = true; this.fm.payload = m.kind.kg; }
    else if (m.kind.type === 'passengers' && here === m.kind.from) { m.loaded = true; this.fm.payload = m.kind.pax * 85; }
    else if (m.kind.type === 'medevac') this.spawnAccident(m.kind.from);
    this.board.active = m;
    this.overlayKind = 0;
    this.hud.hideOverlay();
    this.audio.play('blip', 0.6);
    this.toast('JOB ACCEPTED', m.loaded ? 'Loaded and ready — follow the cyan circle on the map' : 'Follow the cyan circle on the map', C(0.5, 0.95, 1), 4);
  }

  spawnAccident(site) {
    this.clearAccident();
    const n = new THREE.Group();
    const y = Math.max(this.terrain.height(site[0], site[1]), 0);
    n.position.set(site[0], y, site[1]);
    const car = new THREE.Mesh(new THREE.BoxGeometry(2, 1.5, 4.5), pbr([0.2, 0.2, 0.22], 0.7));
    car.position.y = 0.7; car.rotation.set(0.2, 0.6, 1.2);
    car.castShadow = true;
    n.add(car);
    this.scene.add(n);
    const emitter = this.effects.emit({ at: [site[0], y + 1, site[1]], rate: 25, life: 16, vel: 9, dir: [0, 1, 0], spread: 12, accel: [1.5, 1, 0], size: 8, tex: 'puff',
      color: [0.18, 0.18, 0.18, 0.6], sizeAnim: [1, 9], opacityAnim: [0.9, 0.5, 0] });
    this.accident = { node: n, emitter };
  }

  openLogbook() {
    this.overlayKind = 2;
    this.log.save();
    this.hud.showOverlay('PILOT LOGBOOK', this.log.lines(this.world.landmarks.map((l) => l.name)), this.hud.touchUI ? '✕ to close' : 'O to close', 2);
  }

  cycleWeather() {
    this.weather = (this.weather + 1) % WEATHERS.length;
    this.applyTime(this.todIndex);
    const w = WEATHERS[this.weather];
    this.toast(w.name, w.speed > 0 ? `Wind from ${String(w.from).padStart(3, '0')}° at ${(w.speed * 1.944).toFixed(0)} kt, gusts ${((w.speed + w.gust) * 1.944).toFixed(0)} kt` : 'Still air');
  }

  spawnExplosion(p, water) {
    const fx = this.effects;
    if (water) {
      fx.emit({ at: p, rate: 6000, duration: 0.12, life: 2.4, lifeVar: 0.8, vel: 26, velVar: 14, dir: [0, 1, 0], spread: 35, gravity: true, size: 1.6, sizeVar: 0.8, color: [1, 1, 1, 0.75], sizeAnim: [1, 3.5], opacityAnim: [1, 0.8, 0] });
      fx.emit({ at: p, rate: 30, duration: 8, life: 4, vel: 2, spread: 90, dir: [0, 1, 0], size: 5, tex: 'puff', color: [0.95, 0.95, 0.95, 0.35], sizeAnim: [1, 4], opacityAnim: [0.8, 0] });
      return;
    }
    fx.flashLight(p, 120, 220, 0.6);
    fx.emit({ at: p, rate: 5000, duration: 0.1, life: 1.1, lifeVar: 0.5, vel: 34, velVar: 22, spread: 180, size: 3.5, sizeVar: 2, damping: 2.5, additive: true, color: [1, 0.7, 0.25, 1], sizeAnim: [1, 3.2],
      colorAnim: [[1, 0.95, 0.6], [1, 0.5, 0.1], [0.5, 0.1, 0.02], [0, 0, 0]] });
    fx.emit({ at: p, rate: 45, duration: 25, life: 7, lifeVar: 2, vel: 7, velVar: 3, dir: [0, 1, 0], spread: 25, accel: [1.5, 1.5, 0], size: 5, sizeVar: 2, tex: 'puff', color: [0.12, 0.12, 0.12, 0.7], sizeAnim: [1, 7], opacityAnim: [0.9, 0.5, 0] });
    fx.emit({ at: p, rate: 90, duration: 16, life: 0.8, vel: 4, spread: 30, dir: [0, 1, 0], size: 2.8, sizeVar: 1, additive: true, color: [1, 0.55, 0.15, 1], opacityAnim: [1, 0] });
    fx.spawnDebris(p, 10, 14, 0.8);
  }

  // ---------------------------------------------------------------- visuals & camera
  updateVisuals(dt) {
    const fm = this.fm, P = this.plane;
    const wv = fm.wind;
    const wsp = V.len(wv);
    const sdt = this.mode === 'paused' ? 0 : dt;
    this.world.updateWindsocks((WEATHERS[this.weather].from * Math.PI) / 180, wsp, this.simTime);
    this.traffic.update(sdt, this.simTime, [wv[0] + 1.2, wv[1], wv[2] + 0.6]);
    this.world.update(sdt, this.camera.position);
    this.people.update(sdt, this.simTime, this.camera.position.toArray());
    let sy = 0;
    if (fm.onGround && fm.airspeed > 1) { const b = fm.groundBump; sy = Math.sin(this.simTime * 31) * 0.012 * b + Math.sin(this.simTime * 17.3) * 0.01 * b; }
    P.node.position.set(fm.pos[0], fm.pos[1] + sy, fm.pos[2]);
    P.node.quaternion.set(fm.q[0], fm.q[1], fm.q[2], fm.q[3]);
    P.update(dt, fm.rpm, fm.inPitch, fm.inRoll, fm.inYaw, fm.flap, fm.gearPos, this.simTime);
    const inCockpit = this.cam === COCKPIT && this.mode !== 'title' && !fm.crashed;
    P.pilot.visible = !inCockpit;
    P.canopy.visible = !inCockpit;
    P.node.updateMatrixWorld(true);
    const alive = !fm.crashed;
    this.smoke.rate = this.smokeOn && alive && this.mode === 'flying' ? 240 : 0;
    let v = alive && fm.gLoad > 2.6 && fm.airspeed > 40 ? (fm.gLoad - 2.6) * 110 : 0;
    if (alive && fm.pos[1] > 7500 && fm.pos[1] < 14000 && fm.rpm > 0.3) v = Math.max(v, 120);
    for (const e of this.vapor) { e.rate = v; e.spec.life = fm.pos[1] > 7500 ? 6 : 0.55; e.spec.lifeVar = e.spec.life * 0.2; }
    if (this.rain.visible) { this.rain.material.uniforms.uTime.value = this.simTime; }
  }

  updateCamera(dt, mdx, mdy, scroll) {
    const fm = this.fm, cam = this.camera;
    const pPos = new THREE.Vector3(fm.pos[0], fm.pos[1], fm.pos[2]);
    const pq = tq(fm.q);
    if (!this.camInit) { this.camQuat.copy(pq); this.camInit = true; }
    this.zoom = clamp(this.zoom * (1 - scroll * 0.08), 0.35, 4);
    const dragging = this.input.dragging;
    if (mdx !== 0 || mdy !== 0) {
      this.lookYaw -= mdx * 0.006;
      this.lookPitch = clamp(this.lookPitch + mdy * 0.005, -1.2, 1.3);
    } else if (!dragging && this.cam !== ORBIT) {
      this.lookYaw *= Math.max(0, 1 - dt * 1.6);
      this.lookPitch *= Math.max(0, 1 - dt * 1.6);
    }
    let fov = 62;
    const crashed = fm.crashed;
    const T = this.terrain;
    cam.up.set(0, 1, 0);
    if (this.mode === 'title' || crashed || this.cam === ORBIT) {
      this.orbitAngle += dt * (this.mode === 'title' ? 0.12 : 0.2);
      const dist = crashed ? 70 : 17 * this.zoom;
      const target = crashed ? pPos.clone() : pPos.clone().add(new THREE.Vector3(0, 0.5, 0));
      const yaw = this.orbitAngle + this.lookYaw;
      const el = (crashed ? 0.35 : 0.12) + this.lookPitch * 0.5;
      const p = target.clone().add(new THREE.Vector3(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el)).multiplyScalar(dist));
      p.y = Math.max(p.y, Math.max(T.height(p.x, p.z), 0) + 1.5);
      cam.position.copy(p);
      cam.lookAt(target);
      cam.near = 0.3;
      fov = this.mode === 'title' ? 55 : 62;
    } else if (this.cam === CHASE) {
      const k = 1 - Math.exp(-dt * 4.5);
      this.camQuat.slerp(pq, k);
      const look = qAxis(0, 1, 0, this.lookYaw).multiply(qAxis(1, 0, 0, -this.lookPitch));
      const q = this.camQuat.clone().multiply(look);
      const p = pPos.clone().add(new THREE.Vector3(0, 3.0, 15.5).multiplyScalar(this.zoom).applyQuaternion(q));
      p.y = Math.max(p.y, Math.max(T.height(p.x, p.z), 0) + 1.2);
      cam.position.copy(p);
      cam.up.copy(new THREE.Vector3(0, 1, 0).applyQuaternion(q));
      cam.lookAt(pPos.clone().add(new THREE.Vector3(0, 1.3, -8).applyQuaternion(q)));
      cam.near = 0.3;
      fov = 60 + Math.min(fm.airspeed, 100) * 0.1;
    } else if (this.cam === COCKPIT) {
      const eye = new THREE.Vector3(0, 1.08, -0.85);
      if (fm.onGround) eye.y += Math.sin(this.simTime * 37) * 0.006 * fm.groundBump;
      if (fm.stallWarning > 0.3) eye.x += Math.sin(this.simTime * 43) * 0.004;
      cam.position.copy(pPos.clone().add(eye.applyQuaternion(pq)));
      cam.quaternion.copy(pq).multiply(qAxis(0, 1, 0, this.lookYaw)).multiply(qAxis(1, 0, 0, this.lookPitch * 0.8 - 0.05));
      cam.near = 0.05;
      fov = 70;
    } else if (this.cam === FLYBY) {
      const vdir = fm.airspeed > 5 ? new THREE.Vector3(...fm.vel).normalize() : new THREE.Vector3(...fm.forward);
      if (!this.flybyPos || this.flybyPos.distanceTo(pPos) > 650 || pPos.clone().sub(this.flybyPos).dot(vdir) > 220) {
        const side = vdir.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
        const p = pPos.clone().add(vdir.clone().multiplyScalar(Math.min(Math.max(fm.airspeed * 5, 60), 380))).add(side.multiplyScalar(30)).add(new THREE.Vector3(0, 6, 0));
        p.y = Math.max(p.y, Math.max(T.height(p.x, p.z), 0) + 2);
        this.flybyPos = p;
      }
      cam.position.copy(this.flybyPos);
      cam.lookAt(pPos);
      const d = this.flybyPos.distanceTo(pPos);
      fov = clamp((2 * Math.atan(14 / Math.max(d, 1)) * 180) / Math.PI, 6, 60);
      cam.near = 0.5;
    }
    cam.fov = fov;
    const dimTarget = this.mode === 'title' ? -0.5 : 0;   // original: -2.7 EV, but SceneKit's curve keeps more of the scene visible
    this.titleDim += (dimTarget - this.titleDim) * Math.min(1, dt * 2.5);
    const ev = this.tod.exposure + this.titleDim;
    this.renderer.toneMappingExposure = EXPOSURE_BASE * Math.pow(2, ev);
    if (this.shake > 0.01) {
      const t = this.simTime;
      cam.position.add(new THREE.Vector3(Math.sin(t * 47) * 0.6, Math.sin(t * 53 + 1) * 0.5, Math.sin(t * 41 + 2) * 0.4).multiplyScalar(this.shake));
    }
    this.updateAltitudeEffects();
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  updateAltitudeEffects() {
    const cam = this.camera, cp = cam.position;
    const alt = Math.max(cp.y, 0);
    const spaceF = smoothstep(12000, 50000, alt);
    cam.far = 45000 + alt * 3;
    // keep depth precision usable from orbit (the original's reversed-Z depth didn't need this)
    if (this.cam !== COCKPIT) cam.near = Math.max(cam.near, clamp(alt / 15000, 0.3, 4));
    this.scene.fog.near = this.baseFogStart + alt * 1.5;
    this.scene.fog.far = this.baseFogEnd + alt * 4.5;
    this.sky.position.copy(cp);
    // the sky shader isn't tone mapped: apply the exposure (incl. the title dim) and fade it out in space
    this.skyMat.uniforms.dim.value = Math.pow(2, (this.titleDim + this.tod.exposure * 0.5) / 2.2) * (1 - spaceF * 0.985);
    const domeR = 1200;
    this.spaceDome.position.copy(cp);
    this.spaceDome.scale.setScalar(domeR);
    this.spaceDome.material.opacity = spaceF;
    this.spaceDome.visible = spaceF > 0.005;
    const sd = this.sunDir;
    this.spaceSun.position.set(cp.x + sd[0] * domeR * 0.9, cp.y + sd[1] * domeR * 0.9, cp.z + sd[2] * domeR * 0.9);
    this.spaceSun.scale.setScalar(domeR * 0.035 * 2);
    this.spaceSun.material.opacity = spaceF;
    this.spaceSun.visible = spaceF > 0.005;
    const seaScale = Math.max(1, alt / 12000);
    this.world.seaNode.scale.setScalar(seaScale);
    this.world.floorNode.scale.setScalar(seaScale);
    this.world.seaNode.position.set(cp.x, 0, cp.z);
    this.world.floorNode.position.set(cp.x, -70, cp.z);
    this.world.floorNode.visible = alt < 6000;   // only seen through shallow water; z-fights with the sea from high up
    // the sun's shadow box follows the plane
    const f = this.fm.pos;
    const focus = this.mode === 'title' || this.cam === ORBIT || this.cam === CHASE || this.cam === COCKPIT ? f : [cp.x, cp.y, cp.z];
    this.sun.target.position.set(focus[0], focus[1], focus[2]);
    this.sun.position.set(focus[0] + sd[0] * 1500, focus[1] + sd[1] * 1500, focus[2] + sd[2] * 1500);
    this.sun.target.updateMatrixWorld();
    if (this.rain.visible) this.rain.material.uniforms.uCam.value.copy(cp);
  }

  updateAudio() {
    const s = this.audio.synth, fm = this.fm;
    s.rpm = fm.rpm;
    s.airspeed = fm.airspeed * Math.min(1, Math.sqrt(fm.airDensity / 1.225) * 1.2);
    s.groundRoll = fm.onGround ? Math.min(fm.airspeed / 30, 1) * (0.4 + fm.groundBump) : 0;
    s.stall = fm.stallWarning;
    s.cockpit = this.cam === COCKPIT && this.mode !== 'title' ? 1 : 0;
    s.volume = this.mode === 'paused' ? 0.15 : 1;
    s.rain = WEATHERS[this.weather].storm ? 1 : 0;
    if (fm.crashed) s.alive = 0;
    this.audio.send();
  }

  project(p) {
    const v = this._v.set(p[0], p[1], p[2]);
    const local = v.clone().applyMatrix4(this.camera.matrixWorldInverse);
    if (local.z >= 0) return null;
    v.project(this.camera);
    const W = this.hud.W, H = this.hud.H;
    const x = ((v.x + 1) / 2) * W, y = ((1 - v.y) / 2) * H;
    return x > -50 && x < W + 50 && y > -50 && y < H + 50 ? [x, y] : null;
  }

  drawHUD() {
    const fm = this.fm;
    if (this.loading && !this.world) return;
    const e = fm.euler;
    let hdg = (e.heading * 180) / Math.PI;
    if (hdg < 0) hdg += 360;
    const w = WEATHERS[this.weather];
    const ws = Math.hypot(fm.wind[0], fm.wind[2]);
    let advisory = this.advisory();
    if (!advisory && this.planeHealth < 100 && !fm.crashed) advisory = `AIRFRAME ${this.planeHealth.toFixed(0)}%` + (this.planeHealth < 30 ? ' · ENGINE ON FIRE' : this.planeHealth < 60 ? ' · ENGINE SMOKING' : '');
    const st = {
      speedKts: fm.airspeed * 1.944, altFt: fm.pos[1] * 3.281, aglFt: fm.agl * 3.281, vsFpm: fm.vel[1] * 196.85,
      heading: hdg, pitchDeg: (e.pitch * 180) / Math.PI, rollDeg: (e.roll * 180) / Math.PI,
      throttle: fm.throttle, rpm: fm.rpm, flaps: fm.flapSetting, gearDown: fm.gearDown, gearPos: fm.gearPos,
      brake: fm.brake && fm.onGround, gLoad: fm.gLoad, stall: fm.stallWarning, onGround: fm.onGround, engineOn: fm.engineOn, trim: fm.trim,
      weapon: this.weapons ? this.weapons.current : 0, weaponReady: this.weapons ? this.weapons.cooldownLeft(this.weapons.current, this.simTime) : 0,
      destroyed: this.targets ? this.targets.destroyedTotal : 0,
      windText: ws < 0.5 ? 'WIND CALM' : `WIND ${String(w.from).padStart(3, '0')}° ${(ws * 1.944).toFixed(0).padStart(2)} kt`,
      gsKts: Math.hypot(fm.vel[0], fm.vel[2]) * 1.944, advisory,
      reticle: null, pipper: null, pipperNuke: false, lock: null,
      mapPos: [fm.pos[0], fm.pos[2]], camName: CAMS[this.cam],
      timeName: TIMES[this.todIndex].name + (this.weather > 0 ? ' · ' + w.name : ''), musicOn: this.audio.music.enabled, assist: fm.assist,
    };
    if (this.mode === 'flying' && !fm.crashed && this.cam !== ORBIT && this.weapons) {
      const f = fm.forward;
      st.reticle = this.project([fm.pos[0] + f[0] * 700, fm.pos[1] + f[1] * 700, fm.pos[2] + f[2] * 700]);
      const cur = this.weapons.current;
      if (cur === BOMBS || cur === NUKE) {
        const ip = this.weapons.predictImpact(fm, cur === NUKE);
        if (ip) { st.pipper = this.project(ip); st.pipperNuke = cur === NUKE; }
      }
      if (this.weapons.lockTarget !== null) st.lock = this.project(this.targets.list[this.weapons.lockTarget].pos);
    }
    const g = {
      invertPitch: this.invertPitch, musicOn: this.audio.music.enabled, assist: fm.assist, smokeOn: this.smokeOn,
      weatherName: w.name, timeName: TIMES[this.todIndex].name, timeOnly: TIMES[this.todIndex].name, camName: CAMS[this.cam], trim: fm.trim,
    };
    this.hud.draw(st, this.simTime, this.mode, g);
  }
}
