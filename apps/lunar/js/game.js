// Lunar-Solar: game state, player, skinwalker AI, objectives, camera, audio mix and HUD (port of Game.swift)
import * as THREE from 'three';
import { Materials, World, srgb } from './world.js';
import { Sky, SOLAR } from './sky.js';
import { AudioManager } from './audio.js';
import { HUD } from './hud.js';
import { Input, isTouch } from './input.js';
import { Post } from './post.js';
import { Particles } from './particles.js';
import { Skinwalker } from './walker.js';
import { Settings } from './settings.js';
import { L10n, T, TF } from './l10n.js';
import { image, tex, setTexScale } from './textures.js';
import { shared } from './world.js';
import { clamp01, clampf, smoothstep, mixf, approach, valueNoise, lerpAngle, randf, randi } from './util.js';

const LK = Math.PI / 1000; // SceneKit lumens -> three.js intensity
const PL = 2; // SceneKit omni lights read much brighter than a literal conversion (no exposure adaptation here)
const SPEECH = ['en-US', 'es-ES', 'fr-FR', 'de-DE', 'pt-BR', 'it-IT', 'ja-JP', 'zh-CN'];
const pick = a => a[randi(a.length)];
const randb = () => Math.random() < 0.5;
const d2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
const css = (r, g, b) => `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;

// touch wording for prompts / hints
// (the touch buttons are labelled E and F like the keys, so every prompt in every language still reads right)
const touchText = s => !isTouch ? s : s.replace('CLICK TO', 'TAP TO').split('  •  ')[0];
const TOUCH_CONTROLS = [
  'Left thumb: move  •  Right thumb: look  •  RUN sprint  •  CROUCH crouch & hide  •  E interact (hold)  •  F flashlight  •  II pause',
  'Pulgar izquierdo: moverse  •  Pulgar derecho: mirar  •  CORRER  •  AGACHAR agacharse  •  E usar (mantener)  •  F linterna  •  II pausa',
  'Pouce gauche : bouger  •  Pouce droit : regarder  •  COURIR  •  ACCROUPIR s\'accroupir  •  E utiliser (maintenir)  •  F lampe  •  II pause',
  'Linker Daumen: bewegen  •  Rechter Daumen: umsehen  •  RENNEN sprinten  •  DUCKEN ducken  •  E benutzen (halten)  •  F Taschenlampe  •  II Pause',
  'Polegar esquerdo: mover  •  Polegar direito: olhar  •  CORRER  •  AGACHAR agachar  •  E usar (segurar)  •  F lanterna  •  II pausa',
  'Pollice sinistro: muoversi  •  Pollice destro: guardare  •  CORRI  •  ACCOVACCIA accovacciarsi  •  E usa (tieni premuto)  •  F torcia  •  II pausa',
  '左親指 移動  •  右親指 視点  •  ダッシュ  •  しゃがむ しゃがむ・隠れる  •  E 調べる（長押し）  •  F ライト  •  II ポーズ',
  '左拇指 移动  •  右拇指 视角  •  冲刺  •  蹲下 蹲下躲藏  •  E 互动（按住）  •  F 手电筒  •  II 暂停',
];
const TOUCH_BTN = { run: ['RUN', 'CORRER', 'COURIR', 'RENNEN', 'CORRER', 'CORRI', 'ダッシュ', '冲刺'],
  crouch: ['CROUCH', 'AGACHAR', 'ACCROUPIR', 'DUCKEN', 'AGACHAR', 'ACCOVACCIA', 'しゃがむ', '蹲下'] };
const controlsText = () => isTouch ? TOUCH_CONTROLS[L10n.lang] : T('controls');
/** Quit: inside the Coded Hub this goes back to the hub's menu (a web page can't close itself). */
function quitApp() {
  try { if (window.__HUB) { location.href = window.__HUB.home; return; } } catch (e) {}
  try { history.back(); } catch (e) {}
}

class Beam {
  constructor(color) {
    const white = new THREE.Color(1, 1, 1);
    const coreC = color.clone().lerp(white, 0.6);
    this.core = new THREE.MeshBasicMaterial({ color: coreC.clone().multiplyScalar(14), transparent: true });
    this.glow = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2.5), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.pulseMat = new THREE.MeshBasicMaterial({ color: coreC.clone().multiplyScalar(14) });
    this.node = new THREE.Group();
    const cn = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1, 12, 1, true), this.core);
    const gn = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 1, 16, 1, true), this.glow);
    for (const m of [cn, gn]) { m.frustumCulled = false; this.node.add(m); }
    gn.renderOrder = 6;
  }
  place(p, dir, length) {
    this.node.position.set(p[0] + dir.x * length / 2, p[1] + dir.y * length / 2, p[2] + dir.z * length / 2);
    this.node.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    this.node.scale.y = length;
  }
  set opacity(v) { this.core.opacity = v; this.glow.opacity = 0.22 * v; }
}

export class Game {
  constructor() {
    this.canvas = document.getElementById('c');
    this.ui = document.getElementById('ui');
    this.settings = new Settings();
    L10n.lang = this.settings.language;
    // full-size textures on iPad too (same detail as the Mac app)
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NoToneMapping;
    this.post = new Post(r);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0, 0, 0);
    this.cam = new THREE.PerspectiveCamera(72, 1, 0.08, 6000);
    this.cam.rotation.order = 'YXZ';
    this.scene.add(this.cam);
    // flashlight
    const fl = this.flash = new THREE.SpotLight(srgb(1, 0.93, 0.82), 0, 45, 27 * Math.PI / 180, 0.6, 1.0);
    fl.position.set(0.22, -0.25, 0.1);
    fl.target.position.set(0.22, -1.2, -10); // aimed a touch low so the beam pools on the ground
    fl.shadow.mapSize.set(512, 512); fl.shadow.camera.near = 0.2; fl.shadow.bias = -0.0005;
    this.cam.add(fl); this.cam.add(fl.target);
    // pool of real lights assigned to the nearest active world lights
    this.pool = [];
    for (let i = 0; i < 3; i++) { const p = new THREE.PointLight(0xffffff, 0, 10, 0); this.scene.add(p); this.pool.push(p); }
    this.spot = new THREE.SpotLight(0xffffff, 0, 90, 50 * Math.PI / 180, 0.6, 0);
    this.scene.add(this.spot); this.scene.add(this.spot.target);

    this.hud = new HUD(this.ui);
    this.hud.onItem = (id, dir) => this.menuAction(id, dir);
    this.input = new Input(this.canvas, this.ui);
    this.audio = new AudioManager();
    this.mode = 'loading';
    this.clock = 0; this.lastT = 0; this.loaded = false;
    this.vol = {};
    this.resetVars();
    this.hud.setMenu('LUNAR-SOLAR', { body: T('loading'), shade: 1 });

    // the first tap/click/key unlocks audio (iOS autoplay rule)
    const unlock = () => { this.audio.resume(); if (window.speechSynthesis && !this.speechPrimed) { this.speechPrimed = true; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {} } };
    for (const ev of ['pointerdown', 'touchstart', 'keydown', 'mousedown']) window.addEventListener(ev, unlock, { capture: true, passive: true });
    // taps on menu screens (intro / death / victory) count as clicks
    this.hud.menu.addEventListener('pointerdown', () => { this.input.clicked = true; });
    window.addEventListener('resize', () => this.resize());
    this.resize();
    requestAnimationFrame(t => this.frame(t));
    this.load();
  }

  resetVars() {
    Object.assign(this, {
      pos: [0, 0, 0], yaw: 0, pitch: 0, vel: [0, 0], stamina: 100, exhausted: false, crouchT: 0, bob: 0, stepAcc: 0, dose: 0,
      hasFlash: false, hasMask: false, hasKit: false, flashOn: false, checkpoint: 0, shelterIdx: null, hidden: false, sprinting: false, crouching: false,
      settingsReturn: 'title', stormy: false, storm: 0, lightningTimer: 8, thunderQueue: [], wetness: -1, musicMuted: false,
      stage: 0, valves: [false, false, false], breakerOn: false, atmosphere: 100, nightCount: 0, lastPhase: 'solar', wasLunar: false,
      climax: false, won: false, deaths: 0, playTime: 0, deathTimer: 0, deathCause: '', killer: null, shake: 0, surgeTimer: 9, geigerAcc: 0,
      walkers: [], spawnTimer: 3, nextWalkerId: 0, mimicTimer: 12, holdProgress: 0, holdId: null, currentPrompt: null,
      broadcastDone: false, broadcastQueue: [], winTimer: 0, damageFlash: 0, chaseLevel: 0, beamPower: 1, pulseTimer: 0, blinkT: 0,
      staminaAlpha: 0, lastFxDay: -1, lastFxStorm: -1, lastDustLunar: null,
    });
  }

  async load() {
    await new Promise(r => setTimeout(r, 30));
    const audioJob = this.audio.generate();
    const mats = new Materials();
    const world = new World(mats, { lite: isTouch });
    for (let i = 0; i < world.steps.length; i++) {
      world.steps[i]();
      this.hud.text(this.hud.body, T('loading') + '  ' + Math.round((i + 1) / world.steps.length * 100) + '%');
      await new Promise(r => setTimeout(r, 0));
    }
    this.finishLoading(mats, world);
    audioJob.then(() => { this.audioReady = true; });
  }

  finishLoading(mats, world) {
    this.mats = mats; this.world = world;
    this.scene.add(world.root);
    world.root.traverse(o => { if (o.isMesh && !o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); });
    this.sky = new Sky(this.scene);
    this.sunBeam = new Beam(srgb(1, 0.55, 0.12));
    this.moonBeam = new Beam(srgb(0.55, 0.5, 1));
    this.scene.add(this.sunBeam.node); this.scene.add(this.moonBeam.node);
    this.pulses = [];
    const capG = new THREE.CapsuleGeometry(0.9, 14.2, 4, 8);
    for (let k = 0; k < 36; k++) {
      const n = new THREE.Mesh(capG, k % 2 === 0 ? this.sunBeam.pulseMat : this.moonBeam.pulseMat);
      n.visible = false; n.frustumCulled = false;
      this.scene.add(n);
      this.pulses.push({ node: n, dir: k % 2, dist: 99999 });
    }
    // spores / dust around the player
    this.dust = new Particles({
      texture: mats.glowTex, birthRate: 60, lifeSpan: 7, shape: { type: 'box', w: 30, h: 8, l: 30 }, velocity: 0.3, velVar: 0.3, spread: 180,
      size: 0.014, sizeVar: 0.01, color: [0.8, 1, 0.7, 0.6], additive: true, accel: [0.1, 0.05, 0], opacityAnim: [0, 1, 1, 0], opacityTimes: [0, 0.2, 0.8, 1], max: 500,
    });
    this.dust.emitter = this.cam;
    this.scene.add(this.dust.mesh);
    // rain
    const streak = image(8, 64, (x, y) => { const u = Math.abs(x - 3.5) / 4, v = y / 64; return [1, 1, 1, (1 - u) * Math.sin(v * Math.PI)]; }, true);
    this.rain = new Particles({
      texture: tex(streak, { repeat: false }), birthRate: 0, lifeSpan: 0.9, shape: { type: 'box', w: 36, h: 0.2, l: 36 }, velocity: 24, velVar: 4,
      dir: [0.08, -1, 0.03], spread: 2, size: 0.035, stretch: 0.035, color: [0.75, 0.8, 0.9, 0.35], max: 3200,
    });
    const rainHolder = new THREE.Object3D(); rainHolder.position.set(0, 12, -6); this.cam.add(rainHolder);
    this.rain.emitter = rainHolder;
    this.scene.add(this.rain.mesh);
    this.setupInteractables();
    this.resetGame();
    // the plume reads thinner than SceneKit's at the same settings: puff it up a little
    for (const [ps] of world.smokeSystems) if (ps.sizeAnim) ps.sizeAnim = ps.sizeAnim.map(v => v * 1.5);
    world.root.updateMatrixWorld(true);
    // pre-warm smoke and steam so the plume is already standing when the game starts
    for (let t = 0; t < 24; t += 0.25) for (const ps of world.particles) ps.update(0.25, null);
    this.applySettings();
    this.loaded = true;
    const sc = new URLSearchParams(location.search).get('scenario');
    if (sc) { this.settings.persist = false; this.applyScenario(sc); } else this.showTitle();
    // compile shaders up front so the first frames don't hitch
    try { this.renderer.compile(this.scene, this.cam); } catch (e) {}
  }

  // ---------- Setup / reset ----------
  setupInteractables() {
    const w = this.world;
    const P = n => { const p = new THREE.Vector3(); w.pickupNodes[n].getWorldPosition(p); return [p.x, p.y, p.z]; };
    this.interactables = [
      { id: 'flashlight', pos: P('flashlight'), radius: 2.3, hold: 0, prompt: () => this.hasFlash ? null : T('p.flash'),
        action: () => { this.hasFlash = true; this.flashOn = true; w.pickupNodes.flashlight.visible = false;
          this.audio.play('chime', 0.6); this.audio.play('click', 0.6); this.hud.showMessage(T('inv.flash'), T('m.flash.sub'), '#fff', 4); } },
      { id: 'toolkit', pos: P('toolkit'), radius: 2.3, hold: 0, prompt: () => this.hasKit ? null : T('p.kit'),
        action: () => { this.hasKit = true; w.pickupNodes.toolkit.visible = false; this.audio.play('chime', 0.6);
          if (this.stage === 0) { this.stage = 1; this.sky.frozen = false; this.hud.showMessage(T('inv.kit'), T('m.kit.sub'), '#fff', 5); } } },
      { id: 'mask', pos: P('mask'), radius: 2.3, hold: 0, prompt: () => this.hasMask ? null : T('p.mask'),
        action: () => { this.hasMask = true; w.pickupNodes.mask.visible = false; this.audio.play('chime', 0.6); this.hud.showMessage(T('inv.mask'), T('m.mask.sub'), '#fff', 4); } },
    ];
    const names = ['A', 'B', 'C'];
    for (let i = 0; i < 3; i++) {
      this.interactables.push({ id: 'valve' + i, pos: w.valvePositions[i], radius: 2.8, hold: 3.2,
        prompt: () => { if (this.valves[i] || this.stage < 2) return null; return this.hasKit ? TF('p.valve', names[i]) : '!' + T('p.needkit'); },
        action: () => this.closeValve(i) });
    }
    this.interactables.push({ id: 'breaker', pos: w.breakerPos, radius: 2.6, hold: 1.6,
      prompt: () => { if (this.breakerOn) return null; if (this.stage < 3) return this.stage >= 2 ? '!' + T('p.valvesfirst') : null; return T('p.breaker'); },
      action: () => this.resetBreaker() });
    this.interactables.push({ id: 'console', pos: w.consolePos, radius: 2.6, hold: 4.0,
      prompt: () => { if (this.stage < 4) return this.stage >= 2 ? '!' + T('p.nopower') : null; if (this.stage > 4) return null; return T('p.console'); },
      action: () => this.startClimax() });
    this.interactables.push({ id: 'disconnect', pos: w.disconnectPos, radius: 2.8, hold: 3.0,
      prompt: () => { if (this.stage === 5) return T('p.disconnect'); if (this.stage >= 2 && this.stage < 5) return '!' + T('p.locked'); return null; },
      action: () => this.win() });
  }

  resetGame() {
    const w = this.world;
    for (const wk of this.walkers || []) this.scene.remove(wk.node);
    const keep = { settingsReturn: this.settingsReturn, musicMuted: this.musicMuted };
    this.resetVars();
    Object.assign(this, keep);
    for (const k in w.pickupNodes) w.pickupNodes[k].visible = true;
    w.steamSystems.forEach((s, i) => { s.birthRate = 40; w.valveLamps[i].material = w.mats.lampAmber; });
    for (const [ps, rate] of w.smokeSystems) ps.birthRate = rate;
    w.breakerLever.rotation.z = -0.9;
    w.disconnectLever.rotation.x = -0.6;
    for (const s of w.consoleScreens) s.visible = false;
    for (const l of w.turbineLights) l.material = w.mats.lampOff;
    w.turbineHallLight.base = 0;
    this.sky.frozen = true;
    this.sky.setPhaseStart('solar');
    this.sky.cycleTime = 4;
    this.sky.toxicity = 0.15;
    const sh = w.shelters[0];
    this.pos = sh.spawn.slice(); this.yaw = sh.yaw; this.pitch = -0.05;
  }

  // ---------- Objectives ----------
  get objectiveText() {
    if (this.stage === 2) return TF('obj.2', this.valves.filter(v => v).length);
    if (this.stage <= 5) return T('obj.' + this.stage);
    return T('obj.6');
  }
  closeValve(i) {
    const w = this.world;
    this.valves[i] = true;
    w.steamSystems[i].birthRate = 0;
    w.valveLamps[i].material = w.mats.lampGreen;
    this.audio.playAt('clank', w.valvePositions[i], 1);
    const n = this.valves.filter(v => v).length;
    for (const s of w.smokeSystems) s[0].birthRate = s[1] * (1 - n * 0.22);
    if (n === 3) { this.stage = 3; this.hud.showMessage(T('m.allvalves'), T('m.allvalves.sub'), '#fff', 5); }
    else this.hud.showMessage(TF('m.valve', n), '', '#fff', 3);
  }
  resetBreaker() {
    const w = this.world;
    this.breakerOn = true; this.stage = 4;
    w.breakerLever.rotation.z = 0.9;
    this.audio.playAt('lever', w.breakerPos, 1);
    for (const l of w.turbineLights) l.material = w.mats.lampCool;
    w.turbineHallLight.base = 300;
    for (const s of w.consoleScreens) s.visible = true;
    this.hud.showMessage(T('m.power'), T('m.power.sub'), '#fff', 5);
  }
  startClimax() {
    this.stage = 5; this.climax = true;
    this.stormy = this.settings.storms;
    this.nightCount += 1;
    this.sky.frozen = true;
    this.sky.setPhaseStart('lunar');
    this.sky.cycleTime += 18;
    this.beamPower = 2.2; this.shake = 1.2; this.sky.surge = 1;
    this.audio.play('siren', 1);
    this.audio.playAt('zap', this.world.emitterPos, 1);
    this.audio.play('stinger', 0.8);
    this.hud.showMessage(T('m.overload'), T('m.overload.sub'), css(0.8, 0.6, 1), 7);
    this.spawnTimer = 2.5;
  }
  win() {
    const w = this.world;
    this.won = true; this.climax = false; this.stage = 6;
    w.disconnectLever.rotation.x = 0.7;
    this.audio.playAt('lever', w.disconnectPos, 1);
    this.audio.playAt('zap', w.emitterPos, 1);
    for (const [ps] of w.smokeSystems) ps.birthRate = 0;
    for (const s of w.steamSystems) s.birthRate = 0;
    this.sky.frozen = false;
    this.sky.setPhaseStart('dawn');
    this.shake = 0.8;
    this.hud.showMessage(T('m.won'), T('m.won.sub'), css(1, 0.85, 0.5), 7);
    setTimeout(() => this.audio.playStereo('victory', 0.9), 2000);
    this.winTimer = 0;
  }

  // ---------- Death & respawn ----------
  kill(w, cause) {
    if (this.mode !== 'playing') return;
    this.mode = 'dying';
    this.deathTimer = 0; this.killer = w; this.deathCause = cause;
    this.deaths += 1; this.holdProgress = 0;
    if (w) { this.audio.play('jumpscare', 1); this.shake = 1.5; this.damageFlash = 1; }
    else this.audio.play('stinger', 0.7);
  }
  respawn() {
    const sh = this.world.shelters[this.checkpoint];
    this.pos = sh.spawn.slice(); this.yaw = sh.yaw; this.pitch = 0; this.vel = [0, 0];
    this.dose = Math.min(this.dose, 45);
    this.stamina = 100; this.exhausted = false;
    for (const wk of this.walkers) this.scene.remove(wk.node);
    this.walkers = [];
    if (this.climax) this.spawnTimer = 4;
    else { this.sky.setPhaseStart('dawn'); this.sky.cycleTime += 2; this.wasLunar = false; this.lastPhase = 'dawn'; }
    this.atmosphere = Math.max(this.atmosphere - 3, 1);
    this.mode = 'playing';
    this.hud.setMenu(null);
    this.hud.setAlpha(this.hud.black, 0);
    this.input.capture(true); this.ignoreMouseFrames = 4;
    this.hud.showMessage(T(sh.name), this.climax ? T('m.respawn.climax') : T('m.respawn'), '#fff', 4);
  }

  // ---------- Frame ----------
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.vw = w; this.vh = h;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }

  frame(t) {
    requestAnimationFrame(tt => this.frame(tt));
    const dt = this.lastT === 0 ? 1 / 60 : Math.min((t - this.lastT) / 1000, 0.05);
    this.lastT = t;
    if (!this.loaded) { this.input.take(); return; }
    this.clock += dt;
    shared.time.value = this.clock;
    const inp = this.input.take();
    this.handleGlobalInput(inp);
    if (this.mode === 'playing' || this.mode === 'dying') {
      if (this.mode === 'playing') this.playTime += dt;
      if (this.mode === 'playing') this.updatePlayer(dt, inp);
      this.updateSimulation(dt);
    } else if (this.mode === 'title' || this.mode === 'intro') {
      this.sky.update(dt, this.camGround());
      this.updateCinematic(dt);
      this.updateWorldFX(dt);
    } else {
      this.sky.update(0, this.camGround());
      this.updateWorldFX(dt);
    }
    if (this.mode === 'dying' || this.mode === 'dead') this.updateDeath(dt);
    if (this.mode === 'gameOver') this.deathTimer += dt;
    if (this.mode === 'victory') this.winTimer += dt;
    this.updateCamera(dt);
    this.updateAudio(dt);
    this.updateHUD(dt);
    this.updateLights();
    this.render(dt);
  }

  camGround() { return new THREE.Vector3(this.cam.position.x, this.cam.position.y - 1.6, this.cam.position.z); }

  render(dt) {
    const camPos = this.cam.position;
    for (const ps of this.world.particles) {
      // far-away emitters only simulate when they matter
      ps.update(dt, camPos);
    }
    this.dust.update(dt, camPos);
    this.rain.update(dt, camPos);
    this.sky.updateEnv(this.renderer);
    const w = this.vw, h = this.vh;
    const pr = this.pixelRatio;
    this.post.render(this.scene, this.cam, Math.round(w * pr), Math.round(h * pr));
  }

  handleGlobalInput(inp) {
    const P = inp.pressed;
    if (P.has('KeyM')) { this.musicMuted = !this.musicMuted; this.audio.masterMusic = this.musicMuted ? 0 : 1; }
    if (this.mode === 'playing' && (P.has('Minus') || P.has('Equal'))) {
      this.settings.change('sensitivity', P.has('Minus') ? -1 : 1);
      this.hud.showMessage('', TF('m.sens', this.settings.sensitivity), '#fff', 1.5);
    }
    const menuMode = this.mode === 'title' || this.mode === 'paused' || this.mode === 'settings';
    if (menuMode) {
      if (P.has('Escape')) { if (this.mode === 'settings') this.menuAction('back', 0); else if (this.mode === 'paused') this.resume(); }
      if (this.mode === 'paused' && P.has('KeyQ')) quitApp();
      if (this.mode === 'title' && (P.has('Space') || P.has('Enter'))) this.menuAction('play', 0);
      return;
    }
    const go = inp.clicked || P.has('Space') || P.has('Enter');
    switch (this.mode) {
      case 'intro': if (go) this.startPlaying(); break;
      case 'playing': if (P.has('Escape') || P.has('Pause') || inp.focusLost) this.pause(); break;
      case 'dead': if (go && this.deathTimer > 2.5) this.respawn(); break;
      case 'gameOver': if (go && this.deathTimer > 2.5) { this.resetGame(); this.mode = 'intro'; this.startPlaying(); } break;
      case 'victory': if (P.has('KeyQ')) { quitApp(); break; } if (go && this.winTimer > 18) { this.resetGame(); this.startPlaying(); } break;
    }
  }

  // ---------- Menus ----------
  menuAction(id, dir) {
    this.audio.resume();
    this.input.clicked = false; // the pointerdown that led to this click must not also skip the next screen
    this.audio.play('click', 0.5);
    switch (id) {
      case 'play':
        this.mode = 'intro';
        this.hud.clearItems(); this.hud.menuBuilder = null;
        this.hud.setMenu('LUNAR-SOLAR', { body: T('intro.body') + '\n\n' + controlsText(), hint: touchText(T('intro.hint')), shade: 0.7 });
        this.hud.menu.classList.add('intro');
        return;
      case 'settings': this.settingsReturn = this.mode; this.showSettings(); return;
      case 'resume': this.resume(); return;
      case 'quit': quitApp(); return;
      case 'main': this.stopSpeech(); this.resetGame(); this.showTitle(); return;
      case 'back': if (this.settingsReturn === 'paused') this.pause(); else this.showTitle(); return;
    }
    if (Settings.rows.includes(id)) {
      this.settings.change(id, dir === 0 ? 1 : dir);
      this.applySettings();
      if (this.hud.menuBuilder) this.hud.menuBuilder();
    }
  }

  showTitle() {
    this.mode = 'title';
    this.input.capture(false);
    this.hud.setMenu('LUNAR-SOLAR', { sub: T('title.sub'), shade: 0.25 });
    this.hud.menu.className = 'menu title';
    this.hud.menuBuilder = () => {
      this.hud.clearItems();
      const h = this.hud.h;
      this.hud.addButton('play', T('menu.play'), h * 0.42);
      this.hud.addButton('settings', T('menu.settings'), h * 0.42 - 62);
      this.hud.addButton('quit', T('menu.quit'), h * 0.42 - 124);
    };
    this.hud.menuBuilder();
  }

  showSettings() {
    this.mode = 'settings';
    this.input.capture(false);
    this.hud.setMenu('', { shade: 0.75 });
    this.hud.menu.className = 'menu settings';
    this.hud.menuBuilder = () => {
      const hud = this.hud;
      hud.clearItems();
      const h = hud.h;
      hud.addLabel('mhead', T('menu.settings'), h - 66);
      const rows = Settings.rows;
      const gap = Math.min(36, (h - 230) / (rows.length + 1));
      let y = h - 130;
      for (const id of rows) { hud.addRow(id, this.settings.label(id), this.settings.value(id), y); y -= gap; }
      hud.addLabel('mnote', isTouch ? T('set.note').replace('Click', 'Tap') : T('set.note'), y + 6);
      hud.addButton('back', T('menu.back'), Math.max(40, y - 50), 22);
    };
    this.hud.menuBuilder();
  }

  applySettings() {
    const s = this.settings;
    L10n.lang = s.language;
    this.hud.applyFonts();
    for (const [id, k] of [['bRun', 'run'], ['bCrouch', 'crouch']]) { const b = document.getElementById(id); if (b) b.textContent = TOUCH_BTN[k][s.language]; }
    this.hud.subtitlesEnabled = s.subtitles;
    this.audio.setVolumes(s.master / 10, s.music / 10, s.sfx / 10);
    const q = s.quality;
    const dpr = window.devicePixelRatio || 1;
    this.pixelRatio = Math.min(dpr, 2, isTouch ? [0.85, 1.1, 1.35, 1.6][q] : [1.0, 1.35, 1.6, 2.0][q]);
    this.post.samples = isTouch ? [0, 0, 2, 4][q] : [0, 2, 4, 4][q];
    const p = this.post.params;
    p.bloom.value = q >= 1 ? 0.8 : 0.35;
    p.contrast.value = q >= 1 ? 0.12 : 0.08;
    if (this.sky) {
      const L = this.sky.light;
      const side = isTouch ? [1024, 1024, 2048, 2048][q] : [1024, 2048, 4096, 4096][q];
      if (L.shadow.mapSize.x !== side) { L.shadow.mapSize.set(side, side); if (L.shadow.map) { L.shadow.map.dispose(); L.shadow.map = null; } }
      const ext = [45, 60, 75, 95][q];
      const sc = L.shadow.camera;
      sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = 900;
      sc.updateProjectionMatrix();
      this.shadowExt = ext;
    }
    const fs = q >= 2;
    if (this.flash.castShadow !== fs) { this.flash.castShadow = fs; }
    if (this.world) this.world.grassNodes.forEach((n, i) => { n.visible = !(q === 0 && i % 2 === 1); });
  }

  startPlaying() {
    this.mode = 'playing';
    this.hud.setMenu(null);
    this.hud.menu.className = 'menu';
    this.input.capture(true); this.ignoreMouseFrames = 4;
    if (this.stage === 0) { this.sky.frozen = true; this.sky.setPhaseStart('solar'); this.sky.cycleTime = 4; }
    if (!this.broadcastDone) {
      this.broadcastDone = true;
      let t = 1.5;
      for (let i = 0; i < 5; i++) { const l = T('radio.' + i); this.broadcastQueue.push([t, l]); t += l.length * 0.072 + 0.6; }
      this.audio.play('static', 0.3);
    }
  }

  pause() {
    this.mode = 'paused';
    this.input.capture(false);
    this.hud.setMenu(T('paused'), { sub: this.objectiveText.replace(/\n/g, ' '), shade: 0.6 });
    this.hud.menu.className = 'menu paused';
    this.hud.menuBuilder = () => {
      const hud = this.hud;
      hud.clearItems();
      const h = hud.h;
      hud.addButton('resume', T('menu.resume'), h * 0.44);
      hud.addButton('settings', T('menu.settings'), h * 0.44 - 58);
      hud.addButton('main', T('menu.main'), h * 0.44 - 116);
      hud.addButton('quit', T('menu.quit'), h * 0.44 - 174);
      hud.addLabel('mcontrols', controlsText(), 40);
    };
    this.hud.menuBuilder();
  }

  resume() {
    this.mode = 'playing';
    this.hud.setMenu(null);
    this.hud.menu.className = 'menu';
    this.input.capture(true); this.ignoreMouseFrames = 4;
  }

  // ---------- Player ----------
  updatePlayer(dt, inp) {
    const k = inp.keys, w = this.world, s = this.settings;
    const sens = s.sensitivityRadians;
    let mdx = clampf(inp.dx, -220, 220), mdy = clampf(inp.dy, -220, 220);
    if (this.ignoreMouseFrames > 0) { this.ignoreMouseFrames--; mdx = 0; mdy = 0; }
    // touch drag is in CSS px; scale so a thumb swipe across the screen is ~ a half turn
    const touchK = isTouch ? 2.4 : 1;
    this.yaw -= mdx * sens * touchK;
    this.pitch = clampf(this.pitch - mdy * sens * touchK * (s.invertY ? -1 : 1), -1.45, 1.45);
    let f = 0, st = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) st -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) st += 1;
    let analog = 1;
    if (inp.stick && (inp.stick.x || inp.stick.y)) {
      f += inp.stick.y; st += inp.stick.x;
      analog = Math.min(1, Math.hypot(inp.stick.x, inp.stick.y) * 1.25);
    }
    this.crouching = k.has('KeyC') || inp.ctrl || inp.crouchToggle;
    this.sprinting = inp.shift && f > 0.2 && !this.crouching && !this.exhausted && this.stamina > 0;
    this.crouchT = approach(this.crouchT, this.crouching ? 1 : 0, 10, dt);
    let speed = this.crouching ? 2.0 : (this.sprinting ? 7.6 : 4.3);
    if (this.dose > 70) speed *= 0.85;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let wx = fx * f + rx * st, wz = fz * f + rz * st;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) { wx = wx / wl * speed * analog; wz = wz / wl * speed * analog; }
    this.vel[0] = approach(this.vel[0], wx, 9, dt);
    this.vel[1] = approach(this.vel[1], wz, 9, dt);
    const p2 = [this.pos[0] + this.vel[0] * dt, this.pos[2] + this.vel[1] * dt];
    w.resolve(p2, 0.35);
    const moved = d2(p2[0], p2[1], this.pos[0], this.pos[2]);
    this.pos[0] = p2[0]; this.pos[2] = p2[1];
    const gy = w.groundHeight(this.pos[0], this.pos[2]);
    this.pos[1] = approach(this.pos[1], gy, 18, dt);
    if (Math.abs(this.pos[1] - gy) > 1.5) this.pos[1] = gy;

    // stamina
    if (this.sprinting && moved > 0.01) this.stamina -= 10.5 * dt; else this.stamina += (this.crouching ? 20 : 15) * dt;
    this.stamina = clampf(this.stamina, 0, 100);
    if (this.stamina <= 0) this.exhausted = true;
    if (this.exhausted && this.stamina > 35) this.exhausted = false;

    // footsteps
    const spd = moved / Math.max(dt, 1e-4);
    this.bob += dt * spd * 1.8;
    this.stepAcc += moved;
    const stride = this.sprinting ? 2.3 : (this.crouching ? 1.3 : 1.85);
    if (this.stepAcc > stride) {
      this.stepAcc = 0;
      const kind = w.floorKind(this.pos[0], this.pos[2]);
      this.audio.tick(`step${kind}_${randi(4)}`, this.crouching ? 0.18 : (this.sprinting ? 0.75 : 0.45));
    }

    // flashlight
    if (inp.pressed.has('KeyF') && this.hasFlash) { this.flashOn = !this.flashOn; this.audio.play('click', 0.6); }

    // shelter / hiding
    const si = w.shelterIndex(this.pos[0], this.pos[2]);
    if (si != null && si !== this.checkpoint) {
      this.checkpoint = si;
      this.hud.showMessage(T(w.shelters[si].name), T('m.checkpoint'), '#fff', 3);
    }
    if (si != null && this.shelterIdx == null && this.sky.isLunar) this.audio.play('rustle', 0.2);
    this.shelterIdx = si;
    const wasHidden = this.hidden;
    this.hidden = this.crouchT > 0.6 && w.bushAt(this.pos[0], this.pos[2]);
    if (this.hidden !== wasHidden) this.audio.play('rustle', 0.5);

    if (this.stage === 0 && si == null && this.sky.frozen) this.sky.frozen = false;
    if (this.stage === 1 && World.plantFence.contains(this.pos[0], this.pos[2])) {
      this.stage = 2;
      this.hud.showMessage(T('m.station'), T('m.station.sub'), '#fff', 5);
    }

    // interactions
    const eye = this.cam.position;
    const look = new THREE.Vector3(); this.cam.getWorldDirection(look);
    let best = null, bestDot = 0.78;
    for (const it of this.interactables) {
      const tx = it.pos[0] - eye.x, ty = it.pos[1] - eye.y, tz = it.pos[2] - eye.z;
      const dd = Math.hypot(tx, ty, tz);
      if (dd > it.radius) continue;
      let bx = eye.x, bz = eye.z;
      const de = d2(eye.x, eye.z, it.pos[0], it.pos[2]);
      if (de > 0.8) { bx = it.pos[0] + (eye.x - it.pos[0]) / de * 0.75; bz = it.pos[2] + (eye.z - it.pos[2]) / de * 0.75; }
      if (!w.lineOfSight(eye.x, eye.z, bx, bz)) continue;
      const dp = (tx * look.x + ty * look.y + tz * look.z) / Math.max(dd, 1e-4);
      if (dp > bestDot && it.prompt() != null) { best = it; bestDot = dp; }
    }
    this.currentPrompt = best;
    const holding = k.has('KeyE');
    const text = best ? best.prompt() : null;
    if (best && text && !text.startsWith('!')) {
      const it = best;
      if (it.hold === 0) {
        if (inp.pressed.has('KeyE')) it.action();
        this.holdProgress = 0;
      } else if (holding) {
        if (this.holdId !== it.id) { this.holdId = it.id; this.holdProgress = 0; }
        const before = this.holdProgress;
        this.holdProgress += dt / it.hold;
        if (it.id.startsWith('valve')) w.valveWheels[+it.id.slice(5)].rotateZ(dt * 2.5);
        if (it.id === 'breaker') w.breakerLever.rotation.z = -0.9 + 1.8 * this.holdProgress;
        if (it.id === 'disconnect') { w.disconnectLever.rotation.x = -0.6 + 1.3 * this.holdProgress; this.shake = Math.max(this.shake, 0.15); }
        if (it.id === 'console' && Math.floor(this.holdProgress * 8) !== Math.floor(before * 8)) this.audio.play('beep', 0.5);
        if (this.holdProgress >= 1) { this.holdProgress = 0; this.holdId = null; it.action(); }
      } else this.holdProgress = Math.max(0, this.holdProgress - dt * 2);
    } else { this.holdProgress = 0; this.holdId = null; }
  }

  // ---------- Simulation ----------
  updateSimulation(dt) {
    const s = this.settings, sky = this.sky;
    if (!this.won) {
      if (this.stage >= 1) {
        const closed = this.valves.filter(v => v).length;
        const drain = 100 / (17 * 60) * (1 - 0.22 * closed) * (this.climax ? 1.4 : 1) * s.drainMul;
        this.atmosphere -= drain * dt;
      }
      if (this.atmosphere <= 0 && this.mode === 'playing') {
        this.atmosphere = 0;
        this.mode = 'gameOver';
        this.deathTimer = 0;
        this.input.capture(false);
        this.audio.play('stinger', 0.9);
        this.hud.setMenu(T('go.title'), { sub: T('go.sub'), hint: touchText(T('go.hint')), shade: 0.85, titleColor: css(0.8, 0.75, 0.4) });
      }
    } else this.atmosphere = Math.min(100, this.atmosphere + 2 * dt);
    sky.toxicity = this.won ? approach(sky.toxicity, 0, 0.3, dt) : clamp01((1 - this.atmosphere / 100) * 0.85 + 0.15);

    // radiation dose
    const dPlant = d2(this.pos[0], this.pos[2], World.plantCenter[0], World.plantCenter[1]);
    let doseRate = 0;
    if (this.mode === 'playing' && this.stage >= 1) {
      if (this.shelterIdx == null) {
        doseRate = 0.1 * (1 + 2.2 * (1 - this.atmosphere / 100)) * (1 + 2.6 * Math.exp(-dPlant / 150)) * (this.hasMask ? 0.4 : 1) * (this.climax ? 1.3 : 1);
        if (this.won) doseRate *= 0.1;
        this.dose += doseRate * dt;
      } else this.dose -= 0.9 * dt;
      this.dose = clampf(this.dose, 0, 100);
      if (this.dose >= 100) this.kill(null, 'radiation');
      this.geigerAcc += (0.3 + doseRate * 40) * dt * (this.shelterIdx == null ? 1 : 0.15);
      while (this.geigerAcc > 1) {
        this.geigerAcc -= randf(0.6, 1.4);
        if (!this.won) this.audio.tick('geiger', 0.12 + Math.min(doseRate, 0.6) * 0.5);
      }
    }

    // cycle events
    sky.update(dt, new THREE.Vector3(...this.pos));
    const ph = sky.phase;
    if (ph !== this.lastPhase && !this.climax) {
      if (ph === 'dusk' && !this.won) {
        this.nightCount += 1;
        this.stormy = s.storms && (Math.random() < 0.55 || this.nightCount === 1);
        this.audio.play('siren', 0.9);
        this.hud.showMessage(T('m.dusk'), T('m.dusk.sub') + (this.stormy ? '  ' + T('m.storm') : ''), css(0.7, 0.75, 1), 6);
      } else if (ph === 'dawn' && !this.won) {
        this.hud.showMessage(T('m.dawn'), T('m.dawn.sub'), css(1, 0.85, 0.5), 4);
      } else if (ph === 'solar' && !this.won && this.stage >= 1) {
        this.hud.showMessage(T('m.solar'), T('m.solar.sub'), css(1, 0.9, 0.6), 4);
      }
      this.lastPhase = ph;
    }
    this.updateStorm(dt);
    const lunarNow = sky.isLunar || this.climax;
    if (this.wasLunar && !lunarNow) for (const w of this.walkers) if (w.state !== 'dead') { w.state = 'fleeing'; w.stateTime = 0; }
    this.wasLunar = lunarNow;

    // broadcast subtitles
    if (this.broadcastQueue.length && this.mode === 'playing') {
      for (const b of this.broadcastQueue) b[0] -= dt;
      const first = this.broadcastQueue[0];
      if (first[0] <= 0) {
        this.broadcastQueue.shift();
        this.hud.showSubtitle(T('radio') + ': “' + first[1] + '”', first[1].length * 0.072 + 0.8);
        this.say(first[1], false, 0.85);
      }
    }

    this.updateWalkers(dt, lunarNow && !this.won);
    this.updateWorldFX(dt);

    if (this.won) {
      this.winTimer += dt;
      this.beamPower = approach(this.beamPower, 0, 1.2, dt);
      if (this.winTimer > 14 && this.mode === 'playing') {
        this.mode = 'victory';
        this.input.capture(false);
        const mins = Math.floor(this.playTime / 60), secs = Math.floor(this.playTime) % 60;
        this.hud.setMenu(T('win.title'), { sub: T('win.sub'), body: TF('win.body', mins, secs, this.deaths, Math.floor(this.atmosphere)),
          hint: touchText(T('win.hint')), shade: 0.45, titleColor: css(1, 0.88, 0.6) });
      }
    } else if (this.climax) this.beamPower = 2.2 + 0.3 * Math.sin(this.clock * 7);
  }

  // ---------- Skinwalkers ----------
  spawnWalker() {
    const w = this.world;
    for (let i = 0; i < 40; i++) {
      const behind = Math.random() < 0.7;
      const ang = behind ? (this.yaw + Math.PI + randf(-1.3, 1.3)) : randf(0, 2 * Math.PI);
      const dist = this.climax ? randf(32, 60) : randf(45, 80);
      const dx = -Math.sin(ang), dz = -Math.cos(ang);
      if (dx * -Math.sin(this.yaw) + dz * -Math.cos(this.yaw) > 0.35) continue;
      const p = [this.pos[0] + dx * dist, this.pos[2] + dz * dist];
      const bx = p[0], bz = p[1];
      w.resolve(p, 0.5);
      if (d2(bx, bz, p[0], p[1]) > 0.01) continue;
      if (w.inShelterExclusion(p[0], p[1], 2) != null) continue;
      if (this.walkers.some(o => d2(o.pos[0], o.pos[2], p[0], p[1]) < 6)) continue;
      const gy = w.groundHeight(p[0], p[1]);
      const wk = new Skinwalker([p[0], gy, p[1]], this.nextWalkerId++);
      wk.yaw = Math.atan2(this.pos[0] - p[0], this.pos[2] - p[1]);
      wk.orbitDir = randb() ? 1 : -1;
      this.scene.add(wk.node);
      this.walkers.push(wk);
      this.audio.playAt('growl' + randi(2), [wk.pos[0], wk.pos[1] + 1.5, wk.pos[2]], 0.9);
      return;
    }
  }

  updateWalkers(dt, lunar) {
    const W = this.world, s = this.settings;
    if (lunar && this.mode === 'playing') {
      const target = Math.max(1, (this.climax ? 6 : Math.min(2 + this.nightCount, 6)) + s.extraWalkers);
      this.spawnTimer -= dt;
      const active = this.walkers.filter(w => w.state !== 'fleeing' && w.state !== 'dead').length;
      if (active < target && this.spawnTimer <= 0) {
        this.spawnWalker();
        this.spawnTimer = this.climax ? randf(2, 4) : randf(3, 7);
      }
    }
    this.mimicTimer -= dt;
    const lx = -Math.sin(this.yaw), lz = -Math.cos(this.yaw);
    const safe = this.shelterIdx != null;
    let chasing = 0;
    const detectBase = 30 * (this.crouching ? 0.55 : 1) * (this.flashOn ? 1.35 : 1) * (this.sprinting ? 1.35 : 1);
    const detect = this.hidden ? 3.5 : detectBase * s.detectMul;
    const P = this.pos;
    for (const w of this.walkers) {
      if (this.aiFrozen) { w.node.position.set(...w.pos); w.node.rotation.set(0, w.yaw, 0); w.node.visible = true; w.animate(dt, false); continue; }
      w.stateTime += dt;
      const tox = P[0] - w.pos[0], toz = P[2] - w.pos[2];
      const d = Math.hypot(tox, toz);
      const tdx = d > 0.01 ? tox / d : 0, tdz = d > 0.01 ? toz / d : 1;
      const looking = (lx * -tdx + lz * -tdz) > 0.965 && d < 50;
      const sees = d < 95 && W.lineOfSight(w.pos[0], w.pos[2], P[0], P[2]);
      const detectW = sees ? detect : Math.min(detect, 7);
      let tx = P[0], tz = P[2];
      let speed = 0, faceTarget = true;
      if (!lunar && w.state !== 'fleeing' && w.state !== 'dead') { w.state = 'fleeing'; w.stateTime = 0; }
      switch (w.state) {
        case 'rising':
          w.fade = Math.min(1, w.fade + dt / 2.2);
          if (w.fade >= 1) { w.state = 'stalking'; w.stateTime = 0; }
          break;
        case 'stalking': {
          speed = 2.4;
          const px = -tdz, pz = tdx;
          const sw = Math.sin(this.clock * 0.4 + w.id) * Math.min(d * 0.4, 20);
          tx = P[0] + px * sw; tz = P[2] + pz * sw;
          if (this.hidden) { tx = w.lastKnown[0] + px * 6; tz = w.lastKnown[2] + pz * 6; }
          else w.lastKnown = P.slice();
          if (safe) { w.state = 'circling'; w.stateTime = 0; }
          else if (d < detectW) this.startChase(w);
          else if (looking && !w.seenStinger && d < 45 && this.mode === 'playing') {
            w.state = 'watching'; w.stateTime = 0; w.seenStinger = true;
            this.audio.play('stinger', 0.55);
          }
          if (d < 65 && this.mimicTimer <= 0 && !this.hidden && this.mode === 'playing') {
            this.mimicTimer = randf(14, 24);
            const line = T('stalk.' + randi(6));
            this.say(line, true, 0.55);
            this.audio.playAt('whisper' + randi(2), [w.pos[0], w.pos[1] + 1.8, w.pos[2]], 0.8);
            this.hud.showSubtitle('“' + line + '”', 3.5);
          }
          break;
        }
        case 'watching':
          speed = 0;
          if (w.stateTime > 1.8) { if (safe) w.state = 'circling'; else this.startChase(w); }
          break;
        case 'chasing':
          chasing++;
          speed = (8.1 + Math.min(this.nightCount, 4) * 0.15 + (this.climax ? 0.3 : 0)) * s.walkerSpeed;
          if (safe) { w.state = 'circling'; w.stateTime = 0; }
          if (this.hidden && d > 6) {
            w.lostTime += dt;
            tx = w.lastKnown[0]; tz = w.lastKnown[2];
            if (w.lostTime > 2.5) { w.state = 'searching'; w.stateTime = 0; }
          } else { w.lostTime = 0; w.lastKnown = P.slice(); }
          if (d > 75) { w.state = 'stalking'; w.stateTime = 0; }
          if (d < 1.45 && !safe && sees && Math.abs(w.pos[1] - P[1]) < 2 && this.mode === 'playing') this.kill(w, 'taken');
          w.stepTimer -= dt;
          if (w.stepTimer <= 0) { w.stepTimer = 0.42; this.audio.playAt('heavySteps', w.pos, 0.8); }
          break;
        case 'searching':
          speed = 3;
          tx = w.lastKnown[0] + Math.cos(this.clock + w.id) * 7; tz = w.lastKnown[2] + Math.sin(this.clock * 0.7 + w.id) * 7;
          if (d < 5 && !this.hidden && !safe && sees) this.startChase(w);
          if (w.stateTime > 8) { w.state = 'stalking'; w.stateTime = 0; }
          break;
        case 'circling':
          speed = d > 8 ? 3.2 : 1.4;
          if (this.shelterIdx != null) {
            const sh = W.shelters[this.shelterIdx];
            const c = sh.box.center;
            let ox = sh.door[0] - c[0], oz = sh.door[2] - c[1];
            const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
            const sw = Math.sin(this.clock * 0.3 + w.id * 2) * 6;
            tx = sh.door[0] + ox * 2.5 - oz * sw; tz = sh.door[2] + oz * 2.5 + ox * sw;
            if (d2(w.pos[0], w.pos[2], tx, tz) < 2) {
              speed = 0;
              if (Math.random() < dt * 0.25) this.audio.playAt('scratch', [w.pos[0], w.pos[1] + 1.2, w.pos[2]], 0.9);
            }
            if (this.mimicTimer <= 0 && d < 30 && this.mode === 'playing') {
              this.mimicTimer = randf(12, 20);
              const line = T('door.' + randi(4));
              this.say(line, true, 0.6);
              this.hud.showSubtitle('“' + line + '”', 3.5);
            }
            faceTarget = speed > 0;
          } else {
            if (d < detectW * 1.2) this.startChase(w); else { w.state = 'stalking'; w.stateTime = 0; }
          }
          break;
        case 'fleeing':
          tx = w.pos[0] - tdx * 10; tz = w.pos[2] - tdz * 10;
          w.fade -= dt / 2.0;
          speed = w.fade > 0.6 ? 4 : 0;
          if (w.fade <= 0) w.state = 'dead';
          break;
      }
      // sounds
      w.soundTimer -= dt;
      if (w.soundTimer <= 0 && w.state !== 'dead' && w.state !== 'fleeing') {
        w.soundTimer = randf(3, 7);
        const name = randb() ? 'clicks' + randi(3) : 'growl' + randi(2);
        this.audio.playAt(name, [w.pos[0], w.pos[1] + 2, w.pos[2]], 0.9);
      }
      // move
      if (speed > 0) {
        let dx = tx - w.pos[0], dz = tz - w.pos[2];
        const dl = Math.hypot(dx, dz);
        if (dl > 0.05) {
          dx /= dl; dz /= dl;
          const step = Math.min(speed * dt, dl);
          const ox = w.pos[0], oz = w.pos[2];
          const tries = [[ox + dx * step, oz + dz * step], [ox + dx * step, oz], [ox, oz + dz * step]];
          let moved = false;
          for (const t of tries) {
            W.resolve(t, 0.4);
            if (W.inShelterExclusion(t[0], t[1], 0.9) == null) { w.pos[0] = t[0]; w.pos[2] = t[1]; moved = true; break; }
          }
          if (!moved) speed = 0;
          if (faceTarget) w.yaw = lerpAngle(w.yaw, Math.atan2(dx, dz), Math.min(1, dt * 8));
        }
      }
      if (speed === 0 || w.state === 'watching' || (w.state === 'circling' && !faceTarget)) {
        w.yaw = lerpAngle(w.yaw, Math.atan2(tox, toz), Math.min(1, dt * 4));
      }
      w.speed = approach(w.speed, speed, 8, dt);
      w.pos[1] = W.groundHeight(w.pos[0], w.pos[2]);
      const sink = 1 - w.fade;
      const rise = (w.state === 'rising' || w.state === 'fleeing') ? -2.9 * sink * sink * (3 - 2 * sink) : 0;
      if (!(this.mode === 'dying' && this.killer === w)) {
        w.node.position.set(w.pos[0], w.pos[1] + rise, w.pos[2]);
        w.node.rotation.set(0, w.yaw, 0);
      }
      w.node.visible = !((w.state === 'rising' || w.state === 'fleeing') && w.fade < 0.04);
      w.animate(dt, w.state === 'chasing');
    }
    const WK = this.walkers;
    for (let i = 0; i < WK.length; i++) for (let j = i + 1; j < WK.length; j++) {
      const a = WK[i], b = WK[j];
      let dx = b.pos[0] - a.pos[0], dz = b.pos[2] - a.pos[2];
      const dd = Math.hypot(dx, dz);
      if (dd < 1.1) {
        if (dd > 0.01) { dx /= dd; dz /= dd; } else { dx = 1; dz = 0; }
        const push = (1.1 - dd) * 0.5;
        const pa = [a.pos[0] - dx * push, a.pos[2] - dz * push], pb = [b.pos[0] + dx * push, b.pos[2] + dz * push];
        W.resolve(pa, 0.4); W.resolve(pb, 0.4);
        if (W.inShelterExclusion(pa[0], pa[1], 0.9) == null) { a.pos[0] = pa[0]; a.pos[2] = pa[1]; }
        if (W.inShelterExclusion(pb[0], pb[1], 0.9) == null) { b.pos[0] = pb[0]; b.pos[2] = pb[1]; }
      }
    }
    this.walkers = WK.filter(w => { if (w.state === 'dead') { this.scene.remove(w.node); return false; } return true; });
    this.chaseLevel = approach(this.chaseLevel, chasing > 0 ? 1 : 0, chasing > 0 ? 3 : 0.5, dt);
  }

  startChase(w) {
    if (w.state === 'chasing') return;
    w.state = 'chasing'; w.stateTime = 0; w.lostTime = 0;
    this.audio.playAt('screech' + randi(3), [w.pos[0], w.pos[1] + 2, w.pos[2]], 1);
    if (this.chaseLevel < 0.2) this.audio.play('stinger', 0.5);
  }

  // ---------- World FX ----------
  updateWorldFX(dt) {
    const w = this.world, sky = this.sky;
    const e = w.emitterPos;
    const visSun = smoothstep(-0.03, 0.08, sky.sunDir.y) * Math.min(this.beamPower, 1.5);
    const visMoon = smoothstep(-0.03, 0.08, sky.moonDir.y) * Math.min(this.beamPower, 1.5);
    const flick = 0.85 + 0.15 * Math.sin(this.clock * 37) * Math.sin(this.clock * 13);
    this.sunBeam.place(e, sky.sunDir, 3200);
    this.moonBeam.place(e, sky.moonDir, 3200);
    this.sunBeam.opacity = clamp01(visSun * flick);
    this.moonBeam.opacity = clamp01(visMoon * flick);
    this.sunBeam.node.visible = visSun >= 0.01;
    this.moonBeam.node.visible = visMoon >= 0.01;
    const rad = 1 + (this.beamPower - 1) * 0.6 + sky.surge * 0.8;
    this.sunBeam.node.scale.x = this.sunBeam.node.scale.z = rad;
    this.moonBeam.node.scale.x = this.moonBeam.node.scale.z = rad;
    // pulses racing up the beams
    this.pulseTimer -= dt;
    const up = new THREE.Vector3(0, 1, 0);
    for (const p of this.pulses) {
      const dir = p.dir === 0 ? sky.sunDir : sky.moonDir;
      const vis = p.dir === 0 ? visSun : visMoon;
      if (p.dist > 3000) {
        if (this.pulseTimer <= 0 && vis > 0.05) { p.dist = 0; this.pulseTimer = 0.06 / Math.max(this.beamPower, 0.3); }
        else { p.node.visible = false; continue; }
      }
      p.dist += dt * 900 * Math.max(this.beamPower, 0.4);
      p.node.visible = vis >= 0.05;
      p.node.position.set(e[0] + dir.x * p.dist, e[1] + dir.y * p.dist, e[2] + dir.z * p.dist);
      p.node.quaternion.setFromUnitVectors(up, dir);
    }
    // emitter rings spin + surges
    w.emitterRings.forEach((r, k) => {
      const a = dt * (1.2 + k * 0.7) * Math.max(this.beamPower, 0.05);
      if (k % 2 === 0) r.rotateY(a); else r.rotateX(a);
    });
    this.surgeTimer -= dt;
    if (this.surgeTimer <= 0 && this.beamPower > 0.3) {
      this.surgeTimer = this.climax ? randf(3, 6) : randf(9, 16);
      sky.surge = 1;
      this.audio.playAt('zap', e, 1);
      const d = Math.hypot(this.pos[0] - e[0], this.pos[1] - e[1], this.pos[2] - e[2]);
      if (d < 250) this.shake = Math.max(this.shake, 0.18 * (1 - d / 250));
    }
    sky.surge = approach(sky.surge, 0, 2.2, dt);
    const om = w.emitterOrb.material;
    om.color.copy(om.userData.base).multiplyScalar(4 + 6 * this.beamPower + 20 * sky.surge);
    w.emitterOrb.visible = this.beamPower >= 0.02;
    w.emitterLight.base = 350 * this.beamPower + 5000 * sky.surge;
    for (const m of w.mutantMats) m.emissiveIntensity = (1.2 + 0.6 * Math.sin(this.clock * 1.3) + 3 * sky.surge) * (this.won ? 0.5 : 1);
    // smoke follows the light level
    if (Math.abs(sky.day - this.lastFxDay) > 0.02 || Math.abs(sky.storm - this.lastFxStorm) > 0.03) {
      this.lastFxDay = sky.day; this.lastFxStorm = sky.storm;
      const sl = 0.05 + 0.55 * sky.day * (1 - sky.storm * 0.4);
      w.smokeSystems.forEach(([ps], k) => {
        const last = k === w.smokeSystems.length - 1;
        const v = last ? sl * 0.55 : sl;
        ps.setColor(v, v, v * 0.88, last ? 0.45 : 0.6);
      });
    }
    // blinkers
    this.blinkT += dt;
    const on = (this.blinkT % 1.4) < 0.25;
    for (const b of w.blinkers) b.visible = on;
    if (w.windmillFan) w.windmillFan.rotation.z += dt * 1.6;
    this.nearW = this.nearestWalkerDistance();
    sky.interior = approach(sky.interior, this.shelterIdx != null ? 0.4 : 1, 3, dt);
    // flashlight
    let fl = (this.flashOn && this.hasFlash && this.mode !== 'dead' && (this.mode === 'playing' || this.mode === 'dying' || this.mode === 'paused' || this.mode === 'settings')) ? 460 : 0;
    if (fl > 0 && this.nearW < 18) fl *= 0.35 + 0.65 * smoothstep(0.25, 0.55, valueNoise(this.clock * 5, 2, 3));
    this.flash.intensity = fl * LK * 22;
    // dust
    this.dust.birthRate = this.shelterIdx == null ? 18 : 4;
    if (sky.isLunar !== this.lastDustLunar) {
      this.lastDustLunar = sky.isLunar;
      this.dust.color = sky.isLunar ? [0.7, 0.85, 0.7, 0.18] : [1, 0.95, 0.85, 0.12];
    }
  }

  /** proximity-activated world lights with flicker, mapped onto a small pool of real lights */
  updateLights() {
    const w = this.world;
    const cp = this.cam.position;
    const cands = [];
    for (let i = 0; i < w.lights.length; i++) {
      const L = w.lights[i];
      const d = Math.hypot(L.pos[0] - cp.x, L.pos[1] - cp.y, L.pos[2] - cp.z);
      if (d > L.activation) continue;
      let v = L.base * (1 - smoothstep(L.activation * 0.65, L.activation, d));
      if (L.flicker) {
        v *= 0.9 + 0.1 * valueNoise(this.clock * 3, i * 3.1, 4);
        if (this.nearW < 25) v *= 0.45 + 0.55 * smoothstep(0.3, 0.6, valueNoise(this.clock * 4, i, 8));
      }
      if (v <= 0.5) continue;
      if (L.type === 'spot') {
        const S = this.spot;
        S.position.set(...L.pos); S.target.position.set(...L.target); S.target.updateMatrixWorld();
        S.color.copy(L.color).convertLinearToSRGB(); S.intensity = v * LK * PL; S.distance = L.range * 1.3;
        S.angle = L.outer / 2 * Math.PI / 180; S.penumbra = 1 - L.inner / L.outer;
        S.userData.used = true;
        continue;
      }
      // how much this light matters where the camera is
      const score = v * Math.max(0.02, 1 - d / (L.range * 1.6));
      cands.push({ L, v, score });
    }
    if (!cands.some(c => c.L.type === 'spot') && !this.spot.userData.used) this.spot.intensity = 0;
    this.spot.userData.used = false;
    cands.sort((a, b) => b.score - a.score);
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i], c = cands[i];
      if (!c) { p.intensity = 0; continue; }
      p.position.set(...c.L.pos); p.color.copy(c.L.color).convertLinearToSRGB(); p.distance = c.L.range * 1.3; p.intensity = c.v * LK * (c.L === this.world.emitterLight ? 0.35 : PL); // the emitter's huge surges flood everything with a flat falloff
    }
  }

  updateStorm(dt) {
    const sky = this.sky;
    const target = (this.stormy && (sky.day < 0.6 || this.climax) && !this.won) ? 1 : 0;
    this.storm = approach(this.storm, target, 0.35, dt);
    sky.storm = this.storm;
    const q = this.settings.quality;
    this.rain.birthRate = this.storm * (isTouch ? [500, 900, 1400, 2000] : [900, 1800, 2600, 3400])[q] * (this.shelterIdx == null ? 1 : 0.6);
    if (Math.abs(this.storm - this.wetness) > 0.03) {
      this.wetness = this.storm;
      const M = this.world.mats;
      const set = (m, r) => { m.roughness = r; for (const v of [M._vc.get(m)]) if (v) v.roughness = r; };
      set(M.ground, 0.95 - 0.4 * this.storm);
      for (const m of [M.concrete, M.roofTin, M.rock]) set(m, 0.9 - 0.45 * this.storm);
    }
    if (this.storm > 0.5) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = randf(7, 18);
        sky.lightning = 1;
        this.thunderQueue.push([randf(0.6, 3.2), randi(2)]);
        setTimeout(() => { sky.lightning = Math.max(sky.lightning, 0.7); }, 180);
      }
    }
    sky.lightning = Math.max(0, sky.lightning - dt * 4);
    this.thunderQueue = this.thunderQueue.filter(q2 => { q2[0] -= dt; if (q2[0] <= 0) { this.audio.play('thunder' + q2[1], 1.0); return false; } return true; });
  }

  nearestWalkerDistance() {
    let m = 9999;
    for (const w of this.walkers) if (w.state !== 'fleeing' && w.state !== 'dead') m = Math.min(m, Math.hypot(w.pos[0] - this.pos[0], w.pos[1] - this.pos[1], w.pos[2] - this.pos[2]));
    return m;
  }

  // ---------- Camera ----------
  updateCinematic(dt) {
    const t = this.clock * 0.03, bh = this.world.barnHeight;
    this.cam.position.set(9 + Math.sin(t) * 4, bh + 3.2, -24 + Math.cos(t) * 3);
    this.cam.lookAt(Math.sin(t * 1.3) * 20, bh - 5 + 40, -731);
    this.cam.fov = this.settings.fov; this.cam.updateProjectionMatrix();
    this.post.params.exposure.value = Math.pow(2, (1 - this.sky.day) * 1.25 + this.settings.brightness * 0.25);
    this.post.params.saturation.value = 1 - (1 - this.sky.day) * 0.35;
    this.post.params.vignette.value = 0.6;
    if (this.sky.frozen) this.sky.frozen = false;
  }

  updateCamera(dt) {
    if (this.mode === 'title' || this.mode === 'intro' || this.mode === 'loading') return;
    const s = this.settings, sky = this.sky;
    this.shake = Math.max(0, this.shake - dt * 1.4);
    const eyeH = mixf(1.68, 1.0, this.crouchT);
    const spd = Math.hypot(this.vel[0], this.vel[1]);
    const bobAmt = Math.min(spd / 4.3, 1.6) * (s.headBob ? 1 : 0.15);
    const eye = [this.pos[0], this.pos[1] + eyeH, this.pos[2]];
    eye[1] += Math.sin(this.bob * 2) * 0.045 * bobAmt;
    const sx = Math.cos(this.yaw), sz = -Math.sin(this.yaw);
    eye[0] += sx * Math.cos(this.bob) * 0.03 * bobAmt; eye[2] += sz * Math.cos(this.bob) * 0.03 * bobAmt;
    const sh = this.shake * this.shake;
    const c = this.clock * 25;
    const jx = (valueNoise(c, 1, 1) - 0.5) * sh * 0.4, jy = (valueNoise(c, 2, 2) - 0.5) * sh * 0.4, jz = (valueNoise(c, 3, 3) - 0.5) * sh * 0.4;
    let ry = this.yaw, rp = this.pitch;
    let roll = Math.sin(this.bob) * 0.006 * bobAmt + jx * 0.5;
    if (this.mode === 'dying' && this.killer) {
      const k = this.killer;
      const hx = k.node.position.x - eye[0], hy = k.node.position.y + 2.1 - eye[1], hz = k.node.position.z - eye[2];
      const t = Math.min(1, this.deathTimer * 6);
      ry = lerpAngle(this.yaw, Math.atan2(-hx, -hz), t);
      rp = mixf(this.pitch, Math.atan2(hy, Math.hypot(hx, hz)), t);
      this.yaw = ry; this.pitch = rp;
      roll += Math.sin(this.deathTimer * 40) * 0.05;
    } else if (this.mode === 'dying') {
      roll += this.deathTimer * 0.4;
      eye[1] -= Math.min(this.deathTimer, 1.2);
    }
    this.cam.position.set(eye[0] + jx, eye[1] + jy, eye[2] + jz);
    this.cam.rotation.set(rp + jz * 0.2, ry + jy * 0.2, roll, 'YXZ');
    this.cam.updateMatrixWorld();
    // post effects
    const night = 1 - sky.day;
    const p = this.post.params;
    p.grain.value = 0.02 + night * 0.05 + Math.max(0, this.dose - 60) / 40 * 0.08;
    p.fringe.value = Math.max(0, this.dose - 75) / 25 * 0.8;
    p.saturation.value = 1 - night * 0.35 - this.dose / 100 * 0.25;
    p.exposure.value = Math.pow(2, night * 1.25 + (this.shelterIdx != null ? 0.3 : 0) + s.brightness * 0.25 + sky.lightning * 1.5);
    p.vignette.value = 0.55 + night * 0.4 + this.chaseLevel * 0.4;
    const fov = s.fov + (this.sprinting ? 5 : 0) * Math.min(spd / 7, 1) + this.chaseLevel * 3;
    if (Math.abs(this.cam.fov - fov) > 0.01) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
  }

  updateDeath(dt) {
    this.deathTimer += dt;
    if (this.mode !== 'dying') return;
    const k = this.killer;
    if (k) {
      const eye = this.cam.position;
      const fwd = new THREE.Vector3(); this.cam.getWorldDirection(fwd);
      k.node.position.set(eye.x + fwd.x * 0.75, eye.y + fwd.y * 0.75 - 2.0, eye.z + fwd.z * 0.75);
      k.node.rotation.y = Math.atan2(-fwd.x, -fwd.z);
      k.state = 'watching'; k.speed = 0;
      this.hud.setAlpha(this.hud.red, 0.35 * Math.max(0, 1 - this.deathTimer * 0.6) + 0.15 * Math.sin(this.deathTimer * 30));
    }
    this.hud.setAlpha(this.hud.black, clamp01((this.deathTimer - 1.3) / 0.5));
    if (this.deathTimer > 1.9) {
      this.mode = 'dead';
      this.deathTimer = 0;
      this.input.capture(false);
      this.hud.setAlpha(this.hud.red, 0);
      const shelter = this.world.shelters[this.checkpoint].name;
      const hint = touchText(TF('wake', T(shelter)));
      if (this.deathCause === 'radiation')
        this.hud.setMenu(T('rad.title'), { sub: T('rad.sub'), body: this.hasMask ? '' : T('rad.tip'), hint, shade: 1, titleColor: css(0.8, 0.9, 0.3) });
      else
        this.hud.setMenu(T('taken.title'), { sub: T('taken.sub'), body: T('taken.tip'), hint, shade: 1, titleColor: css(0.85, 0.1, 0.08) });
      this.stopSpeech();
    }
  }

  // ---------- Speech (AVSpeechSynthesizer -> Web Speech) ----------
  say(text, creepy, vol = 0.8) { this.audio.say(text, creepy, vol, L10n.lang); }
  stopSpeech() { this.audio.stopSpeech(); }

  // ---------- Audio mix ----------
  smooth(key, target, rate, dt) { const v = approach(this.vol[key] || 0, target, rate, dt); this.vol[key] = v; return v; }

  updateAudio(dt) {
    const A = this.audio;
    if (!A.ready) return;
    const active = this.mode === 'playing' || this.mode === 'dying' || this.mode === 'paused';
    const menuish = this.mode === 'title' || this.mode === 'intro';
    const inside = this.shelterIdx != null;
    const day = this.sky.day;
    const lunar = this.sky.isLunar || this.climax;
    const sm = (k, t, r) => this.smooth(k, t, r, dt);
    A.setLoop('dayMusic', sm('day', menuish ? 0.5 : (this.won ? 0.2 : day * 0.32 * (1 - this.chaseLevel)), 0.6));
    A.setLoop('nightMusic', sm('night', menuish ? 0 : ((1 - day) * 0.55 * (1 - this.chaseLevel * 0.5)), 0.6));
    A.setLoop('chase', sm('chase', active ? this.chaseLevel * 0.75 : 0, 2));
    A.setLoop('wind', sm('wind', (inside ? 0.12 : 0.32) + (1 - day) * 0.15 + this.storm * 0.25, 1.5));
    A.setLoop('rain', sm('rain', active ? this.storm * (inside ? 0.12 : 0.7) : 0, 1.5));
    A.setLoop('rainRoof', sm('rainRoof', active && inside ? this.storm * 0.6 : 0, 2));
    const dPlant = d2(this.pos[0], this.pos[2], World.plantCenter[0], World.plantCenter[1]);
    A.setLoop('birds', sm('birds', (active || menuish) && !lunar ? day * 0.22 * (1 - this.sky.toxicity * 0.6) * smoothstep(250, 450, dPlant) * (inside ? 0.4 : 1) : 0, 1));
    const nw = this.nearestWalkerDistance();
    const fear = active ? Math.max(1 - smoothstep(8, 45, nw), clamp01((this.dose - 75) / 25)) : 0;
    A.setLoop('heart', sm('heart', fear * 0.8, 3));
    A.setLoop('breath', sm('breath', active ? Math.max(clamp01((40 - this.stamina) / 40) * 0.5, this.hidden && nw < 30 ? 0.25 : 0, this.hasMask && !inside ? 0.08 : 0) : 0, 3));
    A.setLoop('ratchet', sm('ratchet', (this.holdId && this.holdId.startsWith('valve')) && this.holdProgress > 0 ? 0.7 : 0, 12));
    const bh = this.world.barnHeight;
    A.setLoop('static', sm('static', active ? 0.12 * (1 - smoothstep(2, 10, Math.hypot(this.pos[0] - 5.2, this.pos[1] - bh - 1.4, this.pos[2] - 2.4))) : 0, 2));
    A.setSpatialLoop('laserHum', Math.min(this.beamPower, 1.5) * 1.6, this.world.emitterPos);
    A.setSpatialLoop('alarm', this.breakerOn && !this.won ? 0.9 : 0, this.world.alarmPos);
    const f = new THREE.Vector3(); this.cam.getWorldDirection(f);
    A.listener([this.cam.position.x, this.cam.position.y, this.cam.position.z], [f.x, f.y, f.z]);
  }

  // ---------- HUD ----------
  updateHUD(dt) {
    const hud = this.hud, sky = this.sky;
    hud.layout();
    hud.tick(dt);
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt);
    document.body.classList.toggle('hasflash', this.hasFlash);
    if (this.mode !== 'playing' && this.mode !== 'dying') { hud.setAlpha(hud.vignette, 0.5); return; }
    const ph = sky.phase;
    if (this.climax) {
      hud.text(hud.phaseLabel, '☾  ' + T('ph.overload')); hud.phaseLabel.style.color = css(0.75, 0.6, 1);
      hud.text(hud.phaseTimer, T('ph.noset'));
    } else {
      const names = { solar: ['☀  ' + T('ph.solar'), css(1, 0.85, 0.4)], dusk: ['☾  ' + T('ph.dusk'), css(1, 0.5, 0.3)],
        lunar: ['☾  ' + T('ph.lunar'), css(0.6, 0.7, 1)], dawn: ['☀  ' + T('ph.dawn'), css(1, 0.75, 0.5)] };
      hud.text(hud.phaseLabel, names[ph][0]); hud.phaseLabel.style.color = names[ph][1];
      if (sky.frozen) hud.text(hud.phaseTimer, T('ph.frozen'));
      else {
        const next = { solar: 'ph.moonrise', dusk: 'ph.dark', lunar: 'ph.dawnin', dawn: 'ph.safein' }[ph];
        hud.text(hud.phaseTimer, TF(next, Math.ceil(sky.timeToNextPhase)));
      }
    }
    hud.text(hud.objective, this.objectiveText);
    const inv = [];
    if (this.hasFlash) inv.push(this.flashOn ? T('inv.flashOn') : T('inv.flash'));
    if (this.hasKit) inv.push(T('inv.kit'));
    if (this.hasMask) inv.push(T('inv.mask'));
    hud.text(hud.inventory, inv.join('   •   '));
    const a = this.atmosphere / 100;
    hud.atmo.set(a, a > 0.5 ? css(0.3, 0.85, 0.4) : (a > 0.25 ? '#ff9500' : '#ff3b30'), T('hud.atmo') + '  ' + Math.ceil(this.atmosphere) + '%');
    hud.rad.set(this.dose / 100, this.dose < 50 ? css(0.85, 0.85, 0.2) : (this.dose < 80 ? '#ff9500' : '#ff3b30'),
      T('hud.rad') + '  ' + Math.floor(this.dose) + '%' + (this.shelterIdx != null ? '  ' + T('hud.recovering') : ''));
    this.staminaAlpha = this.stamina < 99 ? 0.9 : approach(this.staminaAlpha, 0, 3, dt);
    hud.setAlpha(hud.stamina.node, this.staminaAlpha);
    hud.stamina.set(this.stamina / 100, this.exhausted ? '#ff3b30' : 'rgba(230,230,230,0.9)');
    // prompt
    const pt = this.currentPrompt ? this.currentPrompt.prompt() : null;
    if (pt) {
      const info = pt.startsWith('!');
      hud.text(hud.prompt, touchText(info ? pt.slice(1) : pt));
      hud.prompt.style.color = info ? css(1, 0.6, 0.4) : '#fff';
      hud.show(hud.prompt, true);
      document.body.classList.toggle('canuse', !info);
    } else { hud.show(hud.prompt, false); document.body.classList.remove('canuse'); }
    hud.show(hud.progressBG, this.holdProgress > 0);
    hud.progress.style.transform = `scaleX(${clamp01(this.holdProgress).toFixed(3)})`;
    hud.show(hud.hidden, this.hidden);
    // compass
    const tpx = World.plantCenter[0] - this.pos[0], tpz = World.plantCenter[1] + 30 - this.pos[2];
    const pb = Math.atan2(-tpx, -tpz);
    let sb = null, sname = '';
    if ((ph !== 'solar' || this.climax) && this.shelterIdx == null) {
      let best = 1e9;
      for (const s of this.world.shelters) {
        const d = d2(s.door[0], s.door[2], this.pos[0], this.pos[2]);
        if (d < best) { best = d; sb = Math.atan2(-(s.door[0] - this.pos[0]), -(s.door[2] - this.pos[2])); sname = `${T(s.name)} ${Math.floor(d * 3.28084)} ft`; }
      }
    }
    hud.setCompass(this.yaw, pb, Math.hypot(tpx, tpz), sb, sname);
    // overlays
    const night = 1 - sky.day;
    hud.setAlpha(hud.vignette, 0.35 + night * 0.35 + this.chaseLevel * 0.3 + (this.hidden ? 0.3 : 0));
    hud.setAlpha(hud.maskOverlay, this.hasMask && this.shelterIdx == null ? 0.35 : 0);
    if (this.mode === 'playing') hud.setAlpha(hud.red, Math.max(this.damageFlash * 0.5, clamp01((this.dose - 70) / 30) * (0.12 + 0.08 * Math.sin(this.clock * 4))));
    const ep = this.world.emitterPos;
    hud.setAlpha(hud.flash, sky.surge * 0.12 * (1 - smoothstep(200, 800, Math.hypot(this.pos[0] - ep[0], this.pos[1] - ep[1], this.pos[2] - ep[2]))) + sky.lightning * 0.22 * (this.shelterIdx == null ? 1 : 0.4));
  }

  // ---------- Test scenarios (same camera setups as the Mac app's --shot scenarios) ----------
  applyScenario(sc) {
    const w = this.world, bh = w.barnHeight;
    this.mode = 'playing'; this.hud.setMenu(null); this.input.capture(true);
    this.broadcastDone = true; this.aiFrozen = true;
    this.stage = 1; this.sky.frozen = true; this.hasFlash = true; this.hasKit = true;
    const walker = (x, z, id) => { const k = new Skinwalker([x, w.groundHeight(x, z), z], id); k.state = 'watching'; k.fade = 1; k.yaw = Math.atan2(this.pos[0] - x, this.pos[2] - z); this.scene.add(k.node); this.walkers.push(k); };
    const night = () => { this.sky.setPhaseStart('lunar'); this.sky.cycleTime += 25; };
    switch (sc) {
      case 'barn': this.pos = [2.5, bh + 0.3, 3.5]; this.yaw = -1.2; this.pitch = -0.25; this.stage = 0; this.hasFlash = false; this.hasKit = false; break;
      case 'hill': this.pos = [1, bh, -16]; this.yaw = 0; this.pitch = 0.04; this.sky.cycleTime = 30; break;
      case 'night': this.pos = [-55, 0, -230]; this.yaw = 0.3; this.pitch = 0; night(); this.flashOn = true; walker(-58, -244, 99); break;
      case 'walker': this.pos = [-50, 0, -210]; this.yaw = 0; this.pitch = 0.1; night(); this.flashOn = true; walker(-50.5, -214.5, 98); break;
      case 'farmnight': this.pos = [-74, 0, -259]; this.yaw = 1.57; this.pitch = -0.05; night(); this.flashOn = true; break;
      case 'plant': this.pos = [5, 0, -600]; this.yaw = 0.05; this.pitch = 0.18; this.sky.cycleTime = 45; this.stage = 2; break;
      case 'control': this.pos = [-62, 0, -647]; this.yaw = 0; this.pitch = -0.2; this.stage = 4; this.breakerOn = true; for (const s of w.consoleScreens) s.visible = true; this.sky.cycleTime = 40; break;
      case 'storm': this.pos = [-55, 0, -230]; this.yaw = 0.3; this.pitch = 0; night(); this.stormy = true; this.storm = 1; this.flashOn = true; break;
      default: this.showTitle(); return;
    }
    this.pos[1] = w.groundHeight(this.pos[0], this.pos[2]);
    this.sky.update(0, new THREE.Vector3(...this.pos));
  }
}
