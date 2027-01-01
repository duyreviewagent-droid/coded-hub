// Match flow, AI, your controls, ball handling and the camera (port of Game.swift).
import * as THREE from '../three/three.module.js';
import { W, RNG, clampf } from './util.js';
import { World, srgb, pbr } from './world.js';
import { Kid } from './kid.js';
import { BallSim } from './ball.js';
import { Tex } from './textures.js';

const SAVE_KEY = 'buttsup.stats.v1';
const defaultStats = () => ({ games: 0, wins: 0, bestScore: 0, buttHits: 0, timesButtsUp: 0, cleanCatches: 0, racesWon: 0, musicOn: true, difficulty: 1 });
export const SaveData = {
  disabled: false,
  load() {
    try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (s && typeof s === 'object') return { ...defaultStats(), ...s }; } catch (e) { /* fresh start */ }
    return defaultStats();
  },
  save(s) { if (SaveData.disabled) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (e) { /* storage full or blocked */ } },
};

export const LOOKS = [
  { name: 'YOU', shirt: srgb(0.85, 0.12, 0.12), shorts: srgb(0.12, 0.14, 0.3), skin: srgb(0.93, 0.75, 0.6), hair: srgb(0.35, 0.2, 0.1), shoes: srgb(0.95, 0.95, 0.95), hairStyle: 0, scale: 1.0, girth: 1.0 },
  { name: 'MIA', shirt: srgb(0.98, 0.78, 0.1), shorts: srgb(0.55, 0.2, 0.6), skin: srgb(0.72, 0.5, 0.36), hair: srgb(0.08, 0.06, 0.05), shoes: srgb(0.9, 0.3, 0.6), hairStyle: 1, scale: 0.96, girth: 0.95 },
  { name: 'TYLER', shirt: srgb(0.15, 0.45, 0.9), shorts: srgb(0.3, 0.3, 0.32), skin: srgb(0.98, 0.82, 0.7), hair: srgb(0.95, 0.8, 0.4), shoes: srgb(0.1, 0.1, 0.1), hairStyle: 2, scale: 1.02, girth: 0.95 },
  { name: 'BIG DAVE', shirt: srgb(0.2, 0.62, 0.3), shorts: srgb(0.45, 0.32, 0.18), skin: srgb(0.45, 0.3, 0.2), hair: srgb(0.05, 0.04, 0.03), shoes: srgb(0.85, 0.1, 0.1), hairStyle: 3, scale: 1.12, girth: 1.22 },
];
const HOMES = [[-1.5, 8.2], [1.6, 8.6], [4.4, 9.0], [-4.4, 8.8]].map(([x, z]) => new THREE.Vector2(x, z));
const SKILL = [1.0, 1.05, 0.98, 0.93];
const BASE_SPEED = [5.4, 5.2, 5.5, 4.8];
const V2 = (x, y) => new THREE.Vector2(x, y);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export const COLORS = {
  white: '#ffffff', yellow: '#ffd60a', orange: '#ff9f0a', red: '#ff453a',
  peach: 'rgb(255,158,128)', green: 'rgb(128,255,128)', cyan: 'rgb(102,230,255)', pink: 'rgb(255,102,128)', grey: 'rgb(217,217,217)',
};

export class Game {
  constructor(audio, hud) {
    this.audio = audio;
    this.hud = hud;
    this.scene = new THREE.Scene();
    this.world = new World();
    this.stats = SaveData.load();
    this.autoplay = false;
    this.touchMode = false;
    this.kids = [];
    this.ball = new BallSim();
    this.holder = 0;
    this.phase = 'serve';
    this.demo = true;
    this.phaseT = 0;
    this.thrower = 0; this.fielder = 1;
    this.letters = [0, 0, 0, 0]; this.buttsUps = [0, 0, 0, 0]; this.hitsLanded = [0, 0, 0, 0];
    this.score = 0; this.round = 1; this.maxRounds = 5;
    this.hitWall = false; this.bounces = 0; this.attempted = false;
    this.timers = [];
    this.victim = 0; this.chaser = 0; this.raceThrown = false; this.raceResolved = false; this.ballLost = false;
    this.buVictim = 0; this.buQueue = []; this.buThrower = -1; this.buStage = 0; this.buFlying = false; this.buResolved = false; this.buFaked = false;
    this.buDodgeT = 0;
    this.charging = false; this.power = 0; this.powerDir = 1; this.lastNotch = 0;
    this.aim = V3(0, 2, 0); this.aimPlaneZ = 0;
    this.mouse = { x: -1, y: -1 };
    this.catchWindow = 0; this.catchCooldown = 0;
    this.aiStage = 0; this.aiTimer = 0; this.aiTarget = null;
    this.timeScale = 1; this.slowmoT = 0; this.shake = 0;
    this.paused = false;
    this.simTime = 0; this.lastSave = 0;
    this.rng = new RNG(Math.floor(Date.now() / 1000));
    this.camPos = V3(0, 4, 18); this.camLook = V3(0, 1, 4); this.camRight = V3(1, 0, 0);
    this.titleAngle = 0.4;
    this.sounds = 0;
    this.stepCooldown = [0, 0, 0, 0];
    this.prompt = ''; this.promptColor = COLORS.white;
    this.tally = {};
    this.youAction = Game.emptyFrame();
    this.raycaster = new THREE.Raycaster();
    this.setupScene();
    this.audio.musicOn = this.stats.musicOn;
    this.audio.mood = 'title';
    this.enterTitle();
  }

  static emptyFrame() { return { presses: [], held: new Set(), actionHeld: false, actionDown: false, actionUp: false, mouse: { x: -1, y: -1 }, stick: { x: 0, y: 0 } }; }
  after(t, fn) { this.timers.push([t, fn]); }
  t(kb, touch) { return { kb, touch }; }

  setupScene() {
    const s = this.scene;
    s.add(this.world.root);
    const sky = Tex.sky(1024);
    s.background = sky;
    this.skyTex = sky;
    for (let i = 0; i < 4; i++) {
      const k = new Kid(i, LOOKS[i]);
      k.pos.copy(HOMES[i]);
      k.speed = BASE_SPEED[i];
      k.onStep = (kid) => this.footstep(kid);
      s.add(k.root);
      this.kids.push(k);
      k.update(0);
    }
    const bm = pbr(srgb(0.82, 0.95, 0.18), 0.95);
    bm.emissive = srgb(0.35, 0.4, 0.05);
    this.ballNode = new THREE.Mesh(new THREE.SphereGeometry(BallSim.r * 1.1, 16, 12), bm);
    this.ballNode.castShadow = true;
    s.add(this.ballNode);

    const ringM = new THREE.MeshBasicMaterial({ color: srgb(1, 0.85, 0.2), transparent: true, opacity: 0.85 });
    this.landRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.018, 8, 40), ringM);
    this.landRing.rotation.x = Math.PI / 2;
    this.landRing.visible = false;
    s.add(this.landRing);

    const retM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false });
    this.reticle = new THREE.Group();
    const rn = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.012, 6, 32), retM);
    const dn = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), retM);
    rn.renderOrder = 100; dn.renderOrder = 100;
    this.reticle.add(rn, dn);
    this.reticle.visible = false;
    s.add(this.reticle);

    this.camera = new THREE.PerspectiveCamera(55, 16 / 10, 0.05, 200);
    s.add(this.camera);
  }

  /** Sets the camera aspect, widening the vertical FOV on narrower screens so the court still fits across. */
  resize(w, h) {
    const aspect = w / h;
    this.camera.aspect = aspect;
    const base = Math.tan(THREE.MathUtils.degToRad(27.5)) * 1.6;
    this.camera.fov = aspect < 1.6 ? THREE.MathUtils.radToDeg(2 * Math.atan(base / aspect)) : 55;
    this.camera.updateProjectionMatrix();
    this.viewW = w; this.viewH = h;
  }

  // MARK: Loop

  step(realDt, f) {
    this.simTime += realDt;
    this.sounds = 0;
    this.globalKeys(f);
    if (this.paused) return;
    if (this.slowmoT > 0) { this.slowmoT -= realDt; this.timeScale += (0.28 - this.timeScale) * Math.min(1, realDt * 20); }
    else this.timeScale += (1 - this.timeScale) * Math.min(1, realDt * 6);
    const dt = realDt * this.timeScale;
    this.phaseT += dt;
    if (this.timers.length) {
      const due = [];
      this.timers = this.timers.filter((tm) => { tm[0] -= dt; if (tm[0] <= 0) { due.push(tm[1]); return false; } return true; });
      for (const fn of due) fn();
    }
    this.mouse = f.mouse;
    this.updateAim();
    this.controlYou(f, dt);
    this.updatePhase(dt);
    this.stepBall(dt);
    this.kids.forEach((k, i) => { k.update(dt); this.stepCooldown[i] -= dt; });
    if (this.holder !== null) { this.ball.p.copy(this.kids[this.holder].handWorld); this.ball.v.set(0, 0, 0); }
    this.ballNode.position.copy(this.ball.p);
    this.updateCamera(realDt);
    if (this.simTime - this.lastSave > 30) {
      this.lastSave = this.simTime;
      if (!SaveData.disabled) { SaveData.save(this.stats); this.hud.flashSaved(this.simTime); }
    }
  }

  /** Global commands from keys or the on-screen buttons. */
  command(c) {
    switch (c) {
      case 'pause':
        if (this.phase === 'matchOver' && !this.demo) this.enterTitle();
        else if (!this.demo) { this.paused = !this.paused; this.audio.mood = this.paused ? 'paused' : this.moodFor(this.phase); this.audio.play('tick'); }
        break;
      case 'music':
        this.stats.musicOn = !this.stats.musicOn;
        this.audio.musicOn = this.stats.musicOn;
        this.hud.showToast(this.stats.musicOn ? 'MUSIC ON' : 'MUSIC OFF', '', COLORS.white, 1.2, this.simTime);
        SaveData.save(this.stats);
        break;
      case 'help': this.hud.toggleHelp(); break;
      case 'diffL': case 'diffR':
        if (this.demo) { this.stats.difficulty = Math.max(0, Math.min(2, this.stats.difficulty + (c === 'diffL' ? -1 : 1))); this.audio.play('tick'); SaveData.save(this.stats); }
        break;
      case 'restart': if (this.paused) { this.paused = false; this.startMatch(); } break;
      case 'title': this.paused = false; this.enterTitle(); break;
      case 'resume': if (this.paused) { this.paused = false; this.audio.mood = this.moodFor(this.phase); } break;
      default: break;
    }
  }

  globalKeys(f) {
    for (const k of f.presses) {
      switch (k) {
        case 'Escape': case 'KeyP': this.command('pause'); break;
        case 'KeyM': this.command('music'); break;
        case 'KeyH': this.command('help'); break;
        case 'Digit1': case 'Digit2': case 'Digit3':
          if (this.demo) { this.stats.difficulty = Number(k.slice(5)) - 1; this.audio.play('tick'); SaveData.save(this.stats); }
          break;
        case 'ArrowLeft': this.command('diffL'); break;
        case 'ArrowRight': this.command('diffR'); break;
        case 'KeyR': this.command('restart'); break;
        default: break;
      }
    }
    if (f.actionDown && this.paused) { this.paused = false; this.audio.mood = this.moodFor(this.phase); f.actionDown = false; return; }
    // the tap that starts a match doesn't also start a throw
    if (f.actionDown && (this.demo || (this.phase === 'matchOver' && this.phaseT > 2.5))) { this.startMatch(); f.actionDown = false; }
  }

  moodFor(p) {
    if (this.demo) return 'title';
    if (p === 'matchOver') return 'title';
    if (p === 'race') return 'race';
    if (p === 'buttsUp') return 'buttsUp';
    return 'rally';
  }

  isAI(k) { return k !== 0 || this.autoplay || this.demo; }

  // MARK: Match flow

  enterTitle() {
    this.demo = true;
    this.resetMatch();
    this.audio.mood = 'title';
    this.hud.setMode('title');
    this.beginServe(this.rng.int(4));
  }

  resetMatch() {
    this.letters = [0, 0, 0, 0]; this.buttsUps = [0, 0, 0, 0]; this.hitsLanded = [0, 0, 0, 0];
    this.score = 0; this.round = 1;
    this.timers = [];
    this.paused = false;
    this.kids.forEach((k, i) => { k.pos.copy(HOMES[i]); k.vel.set(0, 0); k.target = null; k.face = V2(k.pos.x * 0.5, 0); k.setPose('idle'); });
    this.landRing.visible = false;
    this.reticle.visible = false;
    this.charging = false;
    this.setPrompt('', COLORS.white);
  }

  startMatch() {
    this.demo = false;
    this.resetMatch();
    this.hud.setMode('play');
    this.audio.play('bell', { volume: 0.6 });
    this.hud.showToast('ROUND 1', 'Catch it after one bounce. Drop it and you race the ball to the wall.', COLORS.white, 3.5, this.simTime);
    this.after(1.2, () => this.audio.play('whistle', { volume: 0.7 }));
    this.beginServe(0);
  }

  beginServe(k) {
    this.phase = 'serve';
    this.phaseT = 0;
    this.thrower = k;
    this.fielder = (k + 1) % 4;
    this.holder = k;
    this.hitWall = false; this.bounces = 0; this.attempted = false;
    this.aiStage = 0; this.aiTimer = this.rng.range(0.8, 1.5); this.aiTarget = null;
    this.charging = false;
    this.landRing.visible = false;
    this.kids.forEach((kid, i) => {
      kid.face = V2(kid.pos.x * 0.6, 0);
      kid.setPose(i === k ? 'hold' : (i === this.fielder ? 'ready' : 'idle'));
      kid.speed = BASE_SPEED[i];
      if (this.isAI(i)) kid.target = HOMES[i].clone();
    });
    if (!this.demo) this.audio.mood = 'rally';
  }

  name(k) { return LOOKS[k].name; }

  letter(k, reason) {
    this.letters[k] = Math.min(3, this.letters[k] + 1);
    this.tally.letters = (this.tally.letters || 0) + 1;
    const word = 'BUT'.slice(0, this.letters[k]);
    this.audio.play('letter', { volume: 0.7 });
    const cw = this.kids[k].chestWorld;
    this.audio.play(`aww${k}`, { volume: 0.8, pan: this.pan(cw), distance: this.dist(cw) });
    this.kids[k].setPose('sad');
    if (this.demo) { /* quiet */ }
    else if (this.letters[k] >= 3) this.hud.showToast(`${k === 0 ? "YOU'RE" : this.name(k) + ' IS'} ON  B · U · T`, reason, COLORS.red, 2.2, this.simTime);
    else this.hud.showToast(k === 0 ? `LETTER!  ${word}` : `${this.name(k)}: ${word}`, reason, 'rgb(255,115,77)', 2.2, this.simTime);
    if (this.rng.chance(0.5)) { const o = this.otherThan(k); this.audio.play('laugh', { volume: 0.35, pan: this.pan(this.kids[o].chestWorld) }); }
    this.phase = 'result';
    this.phaseT = 0;
    this.after(1.9, () => { if (this.letters[k] >= 3) this.beginButtsUp(k); else this.beginServe(k); });
  }

  otherThan(k) { return (k + 1 + this.rng.int(3)) % 4; }
  fault(reason) { this.tally.faults = (this.tally.faults || 0) + 1; this.letter(this.thrower, reason); }

  caught(k) {
    const clean = this.bounces === 0;
    this.holder = k;
    const hw = this.kids[k].handWorld;
    this.audio.play('catch', { volume: 0.9, pan: this.pan(hw), distance: this.dist(hw) });
    this.tally.catches = (this.tally.catches || 0) + 1;
    this.landRing.visible = false;
    if (k === 0 && !this.demo) {
      this.score += clean ? 15 : 10;
      if (clean) this.stats.cleanCatches += 1;
      this.hud.showToast(clean ? 'CLEAN CATCH!' : 'GOT IT!', clean ? '+15' : '+10', COLORS.green, 1.2, this.simTime);
    }
    this.beginServe(k);
  }

  fumble(k) {
    this.tally.fumbles = (this.tally.fumbles || 0) + 1;
    const hw = this.kids[k].handWorld;
    this.audio.play('catch', { volume: 0.6, pan: this.pan(hw), distance: this.dist(hw) });
    this.audio.play('boing', { volume: 0.5 });
    const away = V2(this.ball.v.x + this.rng.range(-2, 2), this.ball.v.z + this.rng.range(-2, 2) + 0.01).normalize();
    this.ball.v.set(away.x * this.rng.range(1.5, 3), this.rng.range(2.5, 4), away.y * this.rng.range(1.5, 3));
    if (!this.demo) this.hud.showToast(k === 0 ? 'FUMBLE!' : `${this.name(k)} FUMBLED IT!`, '', COLORS.orange, 1.4, this.simTime);
    this.startRace(k);
  }

  missed(k) {
    this.tally.misses = (this.tally.misses || 0) + 1;
    if (!this.demo) this.hud.showToast(k === 0 ? 'MISSED IT!' : `${this.name(k)} MISSED!`, '', COLORS.orange, 1.4, this.simTime);
    this.startRace(k);
  }

  // MARK: Race to the wall

  startRace(v) {
    this.phase = 'race';
    this.phaseT = 0;
    this.victim = v;
    this.raceThrown = false; this.raceResolved = false; this.ballLost = false;
    this.landRing.visible = false;
    this.holder = null;
    const fx = this.ball.p.x + this.ball.v.x * 0.5, fz = this.ball.p.z + this.ball.v.z * 0.5;
    let best = -1, bd = 1e9;
    for (let i = 0; i < 4; i++) {
      if (i === v) continue;
      const d = Math.hypot(this.kids[i].pos.x - fx, this.kids[i].pos.y - fz);
      if (d < bd) { bd = d; best = i; }
    }
    this.chaser = best;
    this.aiStage = 0;
    this.aiTimer = [0.32, 0.24, 0.16][this.stats.difficulty];
    this.kids.forEach((k, i) => { if (i !== v && i !== this.chaser) { k.target = null; k.setPose('idle'); } });
    this.kids[v].setPose('run');
    this.kids[this.chaser].setPose('run');
    if (!this.demo) this.audio.mood = 'race';
    this.tally.races = (this.tally.races || 0) + 1;
    if (this.demo) return;
    if (v === 0) this.setPrompt(`RUN!  Touch the wall before ${this.name(this.chaser)} hits it with the ball`, COLORS.yellow);
    else if (this.chaser === 0) this.setPrompt(`GRAB THE BALL!  Hit the wall before ${this.name(v)} touches it`, COLORS.yellow);
    else this.setPrompt(`${this.name(v)} races ${this.name(this.chaser)} to the wall…`, COLORS.white);
  }

  raceSafe() {
    if (this.raceResolved) return;
    this.raceResolved = true;
    this.tally.safes = (this.tally.safes || 0) + 1;
    this.audio.play('tap', { volume: 0.9, pan: this.pan(this.kids[this.victim].chestWorld) });
    this.audio.play('safe', { volume: 0.6 });
    this.kids[this.victim].setPose('touch');
    if (this.victim === 0 && !this.demo) { this.score += 15; this.stats.racesWon += 1; }
    if (!this.demo) this.hud.showToast('SAFE!', this.victim === 0 ? '+15' : `${this.name(this.victim)} touched the wall first`, COLORS.cyan, 1.6, this.simTime);
    this.setPrompt('', COLORS.white);
    this.phase = 'result';
    this.phaseT = 0;
    const v = this.victim;
    this.after(1.7, () => this.beginServe(v));
  }

  raceCaught() {
    if (this.raceResolved) return;
    this.raceResolved = true;
    if (this.chaser === 0 && !this.demo) { this.score += 20; this.stats.racesWon += 1; }
    this.kids[this.chaser].setPose('cheer');
    this.audio.play(`yes${this.chaser}`, { volume: 0.7, pan: this.pan(this.kids[this.chaser].chestWorld) });
    this.setPrompt('', COLORS.white);
    this.letter(this.victim, this.victim === 0 ? 'The ball beat you to the wall' : `The ball beat ${this.name(this.victim)} to the wall`);
  }

  // MARK: Butts up

  beginButtsUp(v) {
    this.phase = 'buttsUp';
    this.phaseT = 0;
    this.buVictim = v;
    this.buStage = 0;
    this.buThrower = -1;
    this.buFlying = false;
    this.holder = null;
    this.ball.p.set(0, BallSim.r, 5); this.ball.v.set(0, 0, 0);
    this.buQueue = [1, 2, 3].map((d) => (v + d) % 4);
    const spots = [-2.2, 0, 2.2];
    this.buQueue.forEach((i, j) => {
      this.kids[i].target = V2(spots[j], 6.5);
      this.kids[i].face = V2(0, 0.8);
      this.kids[i].setPose('idle');
    });
    this.kids[v].target = V2(0, 0.78);
    this.kids[v].face = V2(0, -5);
    this.kids[v].setPose('sad');
    if (!this.demo) this.audio.mood = 'buttsUp';
    this.audio.play('buttsup', { volume: this.demo ? 0.4 : 0.8 });
    this.after(0.4, () => this.audio.play('ooh', { volume: 0.7 }));
    this.tally.buttsups = (this.tally.buttsups || 0) + 1;
    if (!this.demo) {
      this.hud.showToast('BUTTS UP!', v === 0 ? 'Face the wall… everyone gets one throw at you' : `${this.name(v)} faces the wall. One throw each!`, 'rgb(255,128,153)', 3, this.simTime);
    }
  }

  nextButtThrow() {
    if (!this.buQueue.length) { this.endButtsUp(); return; }
    this.buThrower = this.buQueue.shift();
    this.holder = this.buThrower;
    this.buFlying = false; this.buResolved = false; this.buFaked = false;
    this.charging = false;
    this.aiStage = 0;
    this.aiTimer = this.rng.range(1.0, 1.9);
    this.kids[this.buThrower].setPose('hold');
    this.buDodgeT = 0;
    if (this.demo) return;
    if (this.buThrower === 0) this.setPrompt(this.t('AIM FOR THE BUTT!  Move the mouse, hold SPACE / click, release to throw', 'AIM FOR THE BUTT!  Touch to aim, hold to power up, release to throw'), COLORS.yellow);
    else if (this.buVictim === 0) this.setPrompt(this.t(`${this.name(this.buThrower)} is lining up…  dodge with A / D`, `${this.name(this.buThrower)} is lining up…  dodge with the stick`), COLORS.yellow);
    else this.setPrompt(`${this.name(this.buThrower)} takes aim at ${this.name(this.buVictim)}…`, COLORS.white);
  }

  endButtsUp() {
    const v = this.buVictim;
    this.buThrower = -1;
    this.kids[v].setPose('rub');
    this.kids[v].target = V2(HOMES[v].x * 0.5, 2.5);
    this.kids[v].face = null;
    this.letters[v] = 0;
    this.buttsUps[v] += 1;
    if (v === 0 && !this.demo) this.stats.timesButtsUp += 1;
    this.round += 1;
    this.phase = 'result';
    this.phaseT = 0;
    this.setPrompt('', COLORS.white);
    if (this.round > this.maxRounds && !this.demo) {
      this.after(2.2, () => this.endMatch());
    } else {
      if (this.demo && this.round > this.maxRounds) { this.round = 1; this.buttsUps = [0, 0, 0, 0]; }
      const r = this.round;
      this.after(2.2, () => {
        if (!this.demo) {
          this.hud.showToast(`ROUND ${r}`, v === 0 ? 'You serve' : `${this.name(v)} serves`, COLORS.white, 2, this.simTime);
          this.audio.play('whistle', { volume: 0.6 });
        }
        this.beginServe(v);
      });
    }
  }

  /** Standings: fewest butts-ups, then most butts hit, then fewest letters. */
  standings() {
    return [0, 1, 2, 3].sort((a, b) => {
      if (this.buttsUps[a] !== this.buttsUps[b]) return this.buttsUps[a] - this.buttsUps[b];
      if (this.hitsLanded[a] !== this.hitsLanded[b]) return this.hitsLanded[b] - this.hitsLanded[a];
      return this.letters[a] - this.letters[b];
    });
  }

  endMatch() {
    this.phase = 'matchOver';
    this.phaseT = 0;
    this.holder = null;
    const order = this.standings();
    const place = order.indexOf(0) + 1;
    this.stats.games += 1;
    if (place === 1) this.stats.wins += 1;
    this.stats.bestScore = Math.max(this.stats.bestScore, this.score);
    SaveData.save(this.stats);
    this.audio.mood = 'victory';
    this.audio.play('bell', { volume: 0.5 });
    order.forEach((i, rank) => {
      this.kids[i].target = V2(1.95 - rank * 1.3, 5.5);
      this.kids[i].face = V2(1.95 - rank * 1.3, 0);
      this.kids[i].setPose(rank === 0 ? 'cheer' : (rank === 3 ? 'sad' : 'idle'));
    });
    if (order[0] === 0) this.audio.play('yes0', { volume: 0.8 });
    this.hud.showResults({ order, names: LOOKS.map((l) => l.name), buttsUps: [...this.buttsUps], hits: [...this.hitsLanded], score: this.score, place, best: this.stats.bestScore });
    this.setPrompt('', COLORS.white);
  }

  // MARK: Per-phase logic

  updatePhase(dt) {
    switch (this.phase) {
      case 'serve': if (this.holder === this.thrower) this.serveLogic(dt); break;
      case 'inPlay': this.playLogic(dt); break;
      case 'race': this.raceLogic(dt); break;
      case 'buttsUp': this.buttsUpLogic(dt); break;
      default: break;
    }
  }

  serveLogic(dt) {
    const k = this.thrower, kid = this.kids[k];
    if (!this.isAI(k)) {
      if (kid.pos.y < W.serveZ + 0.2) { this.setPrompt('Get back behind the white line to throw', COLORS.orange); this.charging = false; kid.setPose('hold'); return; }
      this.setPrompt(this.charging ? 'Release to throw!' : this.t('YOUR THROW — aim with the mouse, hold SPACE / click, release. Hit the wall above the line.',
        'YOUR THROW — touch the wall to aim, hold to power up, release. Hit above the line.'), COLORS.white);
      const v = this.youThrow(9, 12, 0);
      if (v) this.launch(k, v);
      return;
    }
    if (this.aiStage === 0) {
      this.aiTimer -= dt;
      if (this.aiTimer <= 0 && kid.target === null) { this.aiStage = 1; this.aiTimer = 0.3; kid.setPose('windup'); }
    } else {
      this.aiTimer -= dt;
      if (this.aiTimer <= 0) {
        const d = this.stats.difficulty, f = this.fielder, rng = this.rng;
        const trick = [0.8, 1.6, 2.4][d] * SKILL[k];
        const side = rng.chance(0.5) ? -1 : 1;
        let T = V2(HOMES[f].x + side * rng.range(0.2, 1) * trick, HOMES[f].y + rng.range(-1, 1.2) * trick * 0.6);
        if (f === 0 && !this.demo) T = V2(this.kids[0].pos.x + side * rng.range(0.3, 1) * trick, this.kids[0].pos.y + rng.range(-0.8, 1) * trick * 0.6);
        const P = kid.handWorld;
        const ax = P.x + (T.x - P.x) * (P.z / (P.z + T.y));
        const A = V3(clampf(ax, -5.3, 5.3), rng.range(1.05, 2.5), 0);
        const err = [0.4, 0.3, 0.22][d] / SKILL[k];
        const target = A.clone().add(V3(rng.range(-1, 1) * err, rng.range(-1, 1) * err, 0));
        if (rng.chance([0.1, 0.075, 0.055][d] / SKILL[k])) {
          switch (rng.int(3)) {
            case 0: target.y = rng.range(0.25, 0.7); break;
            case 1: target.y = rng.range(3.9, 4.6); break;
            default: target.x = (target.x > 0 ? 1 : -1) * rng.range(6.3, 7.2);
          }
        }
        const pw = rng.range(0.3, 0.55 + 0.12 * d);
        this.launch(k, this.throwVelocity(P, target, 9 + 12 * pw));
      }
    }
  }

  throwVelocity(P, A, speed) {
    const v = BallSim.solve(P, A, speed);
    if (v) return v;
    const d = V2(A.x - P.x, A.z - P.z).normalize();
    return V3(d.x * Math.cos(0.7) * speed, Math.sin(0.7) * speed, d.y * Math.cos(0.7) * speed);
  }

  launch(k, v) {
    this.holder = null;
    this.ball.p.copy(this.kids[k].handWorld);
    this.ball.v.copy(v);
    this.thrower = k;
    this.fielder = (k + 1) % 4;
    this.hitWall = false; this.bounces = 0; this.attempted = false;
    this.phase = 'inPlay';
    this.phaseT = 0;
    this.kids[k].setPose('follow');
    this.audio.play('throw', { volume: 0.5, pan: this.pan(this.ball.p), distance: this.dist(this.ball.p) });
    this.tally.throws = (this.tally.throws || 0) + 1;
    if (!this.isAI(this.fielder)) this.setPrompt(this.t('CATCH IT!  Press SPACE / click as it reaches you. One bounce is OK.', 'CATCH IT!  Tap as it reaches you. One bounce is OK.'), COLORS.yellow);
    else this.setPrompt('', COLORS.white);
    this.kids[this.fielder].setPose('ready');
    this.aiTarget = null;
  }

  playLogic() {
    const f = this.fielder, kid = this.kids[f], ball = this.ball;
    kid.face = V2(ball.p.x, ball.p.z);
    if (!this.hitWall) return;
    if (this.isAI(f)) {
      if (this.aiTarget === null) this.planFielding(f);
      const hd = Math.hypot(ball.p.x - kid.pos.x, ball.p.z - kid.pos.y);
      if (hd < 1.5) { kid.reachAt.copy(ball.p); kid.setPose('reach'); }
      const reach = 0.62 * kid.look.scale;
      if (!this.attempted && this.bounces <= 1 && hd < reach && ball.p.y > 0.15 && ball.p.y < 2.0 * kid.look.scale) {
        this.attempted = true;
        const sp = ball.v.length();
        let p = [0.74, 0.84, 0.9][this.stats.difficulty] * SKILL[f];
        p -= Math.max(0, sp - 8) * 0.012;
        if (this.bounces === 0) p -= 0.04;
        p -= kid.vel.length() > 3 ? 0.08 : 0;
        if (this.rng.chance(clampf(p, 0.3, 0.97))) this.caught(f); else this.fumble(f);
      }
    } else if (this.catchWindow > 0) {
      kid.reachAt.copy(ball.p);
      const hd = Math.hypot(ball.p.x - kid.pos.x, ball.p.z - kid.pos.y);
      if (this.bounces <= 1 && hd < 0.95 && ball.p.y > 0.1 && ball.p.y < 2.3) { this.caught(0); this.catchWindow = 0; }
    }
  }

  /** Earliest point on the rebound the fielder can reach in time, with at most one bounce. */
  planFielding(f) {
    const kid = this.kids[f];
    const path = this.ball.predict(3, true, this.bounces);
    const react = [0.3, 0.22, 0.16][this.stats.difficulty];
    let pick = null, fallback = null;
    for (const s of path) {
      if (s.bounces > 1) continue;
      if (s.p.y > 0.3 && s.p.y < 1.8 * kid.look.scale && s.p.z > 1) {
        const xz = V2(s.p.x, s.p.z);
        fallback = xz;
        const need = xz.distanceTo(kid.pos) / kid.speed + react;
        if (need <= s.t) { pick = xz; break; }
      }
    }
    const t = pick || fallback || V2(this.ball.p.x, this.ball.p.z);
    this.aiTarget = t;
    const back = V2(this.ball.v.x, this.ball.v.z + 0.001).normalize().multiplyScalar(0.25);
    kid.target = t.clone().add(back);
  }

  raceLogic(dt) {
    const v = this.kids[this.victim], c = this.kids[this.chaser], ball = this.ball;
    if (this.phaseT > 10 && !this.raceResolved) { this.raceSafe(); return; }
    if (this.isAI(this.victim)) {
      if (this.phaseT > [0.4, 0.32, 0.25][this.stats.difficulty]) {
        v.speed = BASE_SPEED[this.victim] * 1.12;
        v.target = V2(clampf(v.pos.x, -W.wallHalf + 0.5, W.wallHalf - 0.5), 0.4);
        v.face = V2(v.pos.x, -2);
      }
    }
    if (v.pos.y < 0.6 && Math.abs(v.pos.x) < W.wallHalf + 0.3 && !this.raceResolved) { this.raceSafe(); return; }
    if (this.holder === null && !this.ballLost) {
      const bp = V2(ball.p.x, ball.p.z);
      if (this.isAI(this.chaser)) {
        this.aiTimer -= dt;
        if (this.aiTimer <= 0) { c.target = V2(bp.x + ball.v.x * 0.15, bp.y + ball.v.z * 0.15); c.face = bp; }
      }
      if (c.pos.distanceTo(bp) < 0.75 && ball.p.y < 1.1) {
        this.holder = this.chaser;
        c.setPose('hold');
        c.target = null;
        this.audio.play('catch', { volume: 0.5, pan: this.pan(ball.p) });
        this.aiStage = 0;
        this.aiTimer = this.rng.range(0.05, 0.14);
        if (this.chaser === 0 && !this.demo) this.setPrompt(this.t('THROW IT AT THE WALL!  Hold and release', 'THROW IT AT THE WALL!  Touch the wall, hold and release'), COLORS.yellow);
      }
    } else if (this.holder === this.chaser) {
      if (this.isAI(this.chaser)) {
        c.face = V2(c.pos.x * 0.8, 0);
        this.aiTimer -= dt;
        if (this.aiStage === 0 && this.aiTimer <= 0) { this.aiStage = 1; this.aiTimer = 0.2; c.setPose('windup'); }
        else if (this.aiStage === 1 && this.aiTimer <= 0) {
          this.aiStage = 2;
          const target = V3(clampf(c.pos.x * 0.85, -5, 5), this.rng.range(1.0, 2.0), 0);
          this.raceThrow(this.throwVelocity(c.handWorld, target, this.rng.range(16, 20)));
        }
      } else {
        const vel = this.youThrow(9, 12, 0);
        if (vel) this.raceThrow(vel);
      }
    }
  }

  raceThrow(v) {
    this.holder = null;
    this.ball.p.copy(this.kids[this.chaser].handWorld);
    this.ball.v.copy(v);
    this.raceThrown = true;
    this.kids[this.chaser].setPose('follow');
    this.audio.play('throw', { volume: 0.5, pan: this.pan(this.ball.p) });
    if (this.chaser === 0) this.setPrompt('', COLORS.white);
  }

  buttsUpLogic(dt) {
    const v = this.kids[this.buVictim];
    if (this.buStage === 0) {
      const arrived = v.target === null && this.kids.every((k, i) => i === this.buVictim || k.target === null);
      if ((arrived && this.phaseT > 1.5) || this.phaseT > 5) {
        v.target = null;
        v.pos.set(v.pos.x, 0.78);
        v.setPose('bent');
        this.buStage = 1;
        this.after(0.8, () => this.nextButtThrow());
      }
      return;
    }
    if (this.buThrower < 0) return;
    const t = this.kids[this.buThrower];
    t.face = V2(v.pos.x, v.pos.y);
    if (this.isAI(this.buVictim) && this.buDodgeT > 0) this.buDodgeT -= dt;
    if (this.buFlying || this.buResolved) return;
    if (!this.isAI(this.buThrower)) {
      const vel = this.youThrow(9, 10, v.buttWorld.z);
      if (vel) this.buttThrow(vel);
      return;
    }
    this.aiTimer -= dt;
    if (this.aiStage === 0) {
      if (this.aiTimer <= 0) { this.aiStage = 1; this.aiTimer = 0.32; t.setPose('windup'); this.aiDodge(); }
    } else if (this.aiStage === 1) {
      if (this.aiTimer <= 0) {
        if (!this.buFaked && this.rng.chance(0.3)) {
          this.buFaked = true;
          t.setPose('hold');
          this.aiStage = 0;
          this.aiTimer = this.rng.range(0.5, 0.9);
          if (this.buVictim === 0 && !this.demo) this.hud.showToast('FAKE!', '', COLORS.yellow, 0.8, this.simTime);
          return;
        }
        const d = this.stats.difficulty;
        const err = [0.38, 0.3, 0.24][d] / SKILL[this.buThrower];
        const bw = v.buttWorld;
        const target = V3(bw.x + this.rng.range(-1, 1) * err, bw.y + this.rng.range(-0.7, 1) * err, bw.z);
        this.buttThrow(this.throwVelocity(t.handWorld, target, this.rng.range(13, 17)));
      }
    }
  }

  aiDodge() {
    if (!this.isAI(this.buVictim)) return;
    const v = this.kids[this.buVictim];
    const chance = [0.15, 0.3, 0.42][this.stats.difficulty];
    if (this.rng.chance(chance)) {
      const dir = v.pos.x > 0.8 ? -1 : (v.pos.x < -0.8 ? 1 : (this.rng.chance(0.5) ? 1 : -1));
      v.target = V2(clampf(v.pos.x + dir * this.rng.range(0.4, 0.7), -1.6, 1.6), v.pos.y);
      v.speed = 1.3;
    }
  }

  buttThrow(vel) {
    this.holder = null;
    this.ball.p.copy(this.kids[this.buThrower].handWorld);
    this.ball.v.copy(vel);
    this.buFlying = true;
    this.kids[this.buThrower].setPose('follow');
    this.audio.play('throw', { volume: 0.6, pan: this.pan(this.ball.p) });
    if (this.buThrower === 0) this.setPrompt('', COLORS.white);
    const bt = this.buThrower;
    this.after(2.2, () => { if (this.phase === 'buttsUp' && this.buThrower === bt && !this.buResolved) this.buttMiss(); });
  }

  buttHit() {
    if (this.buResolved) return;
    this.buResolved = true;
    this.buFlying = false;
    const v = this.kids[this.buVictim];
    v.smack();
    this.tally.butthits = (this.tally.butthits || 0) + 1;
    this.hitsLanded[this.buThrower] += 1;
    const p = v.buttWorld;
    this.audio.play('smack', { volume: 1.1, pan: this.pan(p), distance: this.dist(p), jitter: 0.06 });
    this.audio.play(`ow${this.buVictim}`, { volume: 1.0, pan: this.pan(p), distance: this.dist(p), jitter: 0.02 });
    this.after(0.35, () => this.audio.play('ooh', { volume: 0.75 }));
    this.ball.v.set(this.rng.range(-1.5, 1.5), 2.2, 3.2);
    this.slowmoT = 0.55;
    this.shake = 0.5;
    if (this.buThrower === 0 && !this.demo) {
      const bonus = this.power > 0.7 ? 10 : 0;
      this.score += 25 + bonus;
      this.stats.buttHits += 1;
      this.hud.showToast('SMACK!', bonus > 0 ? '+35  (power bonus)' : '+25', COLORS.pink, 1.6, this.simTime);
    } else if (!this.demo) {
      this.hud.showToast('SMACK!', `${this.name(this.buThrower)} got ${this.buVictim === 0 ? 'you' : this.name(this.buVictim)}`, COLORS.pink, 1.6, this.simTime);
    }
    this.after(1.6, () => this.nextButtThrow());
    this.kids[this.buThrower].setPose('cheer');
  }

  buttMiss() {
    if (this.buResolved) return;
    this.buResolved = true;
    this.buFlying = false;
    this.tally.buttmisses = (this.tally.buttmisses || 0) + 1;
    this.audio.play('slide', { volume: 0.5 });
    this.audio.play(`yes${this.buVictim}`, { volume: 0.6, pan: this.pan(this.kids[this.buVictim].chestWorld) });
    if (this.buVictim === 0 && !this.demo) this.score += 5;
    if (!this.demo) this.hud.showToast('MISSED!', this.buVictim === 0 ? '+5  dodged it' : '', COLORS.grey, 1.3, this.simTime);
    this.kids[this.buThrower].setPose('sad');
    this.after(1.3, () => this.nextButtThrow());
  }

  // MARK: You

  controlYou(f, dt) {
    this.catchWindow -= dt;
    this.catchCooldown -= dt;
    this.youAction = f;
    if (this.isAI(0)) return;
    const me = this.kids[0];
    let mx = 0, my = 0;
    const h = f.held;
    if (h.has('KeyW') || h.has('ArrowUp')) my -= 1;
    if (h.has('KeyS') || h.has('ArrowDown')) my += 1;
    if (h.has('KeyA') || h.has('ArrowLeft')) mx -= 1;
    if (h.has('KeyD') || h.has('ArrowRight')) mx += 1;
    let mag = Math.hypot(mx, my);
    let sprint = h.has('ShiftLeft') || h.has('ShiftRight');
    if (mag > 0) { mx /= mag; my /= mag; mag = 1; }
    else if (f.stick && Math.hypot(f.stick.x, f.stick.y) > 0.15) {
      const sm = Math.min(1, Math.hypot(f.stick.x, f.stick.y));
      mx = f.stick.x / Math.max(1e-6, Math.hypot(f.stick.x, f.stick.y));
      my = f.stick.y / Math.max(1e-6, Math.hypot(f.stick.x, f.stick.y));
      mag = Math.min(1, (sm - 0.15) / 0.6);
      if (sm > 0.92) sprint = true;
    }
    if (this.phase === 'buttsUp') {
      if (this.buVictim === 0 && this.buStage === 1) {
        me.target = null;
        me.pos.x = clampf(me.pos.x + mx * mag * 1.1 * dt, -1.6, 1.6);
      }
      return;
    }
    if (this.phase === 'matchOver') return;
    if (mag > 0) {
      const run = sprint ? 6.6 : 5.4;
      const slow = this.charging ? 0.3 : 1;
      const sp = run * slow * Math.max(0.35, mag);
      me.target = V2(me.pos.x + mx * sp * 0.25, me.pos.y + my * sp * 0.25);
      me.speed = sp;
      if (['idle', 'ready', 'sad', 'touch', 'cheer'].includes(me.pose)) me.setPose('run');
    } else {
      me.target = null;
      if (me.pose === 'run') me.setPose(this.holder === 0 ? 'hold' : (this.phase === 'inPlay' && this.fielder === 0 ? 'ready' : 'idle'));
    }
    if (this.phase === 'inPlay' && this.fielder === 0 && f.actionDown && this.catchCooldown <= 0) {
      this.catchWindow = 0.3;
      this.catchCooldown = 0.45;
      me.setPose('reach');
      me.reachAt.copy(this.ball.p);
    }
    if (this.phase === 'inPlay' && this.fielder === 0 && this.catchWindow <= 0 && me.pose === 'reach' && me.poseT > 0.35) me.setPose('ready');
  }

  /** Charge and release for your throws. Returns the launch velocity on release. */
  youThrow(speedBase, speedRange, planeZ) {
    const f = this.youAction, me = this.kids[0];
    this.aimPlaneZ = planeZ;
    if (f.actionDown && !this.charging) {
      this.charging = true;
      this.power = 0; this.powerDir = 1; this.lastNotch = 0;
      me.setPose('windup');
    }
    if (!this.charging) return null;
    if (f.actionUp || !f.actionHeld) {
      this.charging = false;
      return this.throwVelocity(me.handWorld, this.wobbledAim(), speedBase + speedRange * this.power);
    }
    return null;
  }

  wobbledAim() {
    const t = this.simTime, w = 0.02 + 0.45 * this.power * this.power * this.power;
    return V3(this.aim.x + Math.sin(t * 7.3) * w, this.aim.y + Math.sin(t * 5.1 + 1) * w * 0.8, this.aim.z);
  }

  updateAim() {
    if (this.isAI(0)) return;
    if (this.mouse.x < 0 || !this.viewW) { this.aim.set(0, 2, this.aimPlaneZ); return; }
    const ndc = new THREE.Vector2(this.mouse.x / this.viewW * 2 - 1, -(this.mouse.y / this.viewH) * 2 + 1);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, this.camera);
    const o = this.raycaster.ray.origin, d = this.raycaster.ray.direction;
    if (Math.abs(d.z) < 1e-4) return;
    const t = (this.aimPlaneZ - o.z) / d.z;
    if (t <= 0) return;
    this.aim.set(clampf(o.x + d.x * t, -8, 8), clampf(o.y + d.y * t, 0, 6), this.aimPlaneZ);
  }

  // MARK: Ball

  stepBall(dt) {
    if (this.charging) {
      this.power += this.powerDir * dt;
      if (this.power >= 1) { this.power = 1; this.powerDir = -1; }
      if (this.power <= 0.2 && this.powerDir < 0) { this.power = 0.2; this.powerDir = 1; }
      const notch = Math.floor(this.power * 4);
      if (notch > this.lastNotch && this.powerDir > 0) { this.audio.play('notch', { volume: 0.25, rate: 0.8 + notch * 0.15 }); this.lastNotch = notch; }
      if (this.powerDir < 0) this.lastNotch = Math.floor(this.power * 4);
    }
    if (this.holder !== null) return;
    const n = 4, ev = [];
    for (let i = 0; i < n; i++) {
      this.ball.step(dt / n, ev);
      if (this.phase === 'buttsUp' && this.buFlying && !this.buResolved) {
        const d = this.ball.p.distanceTo(this.kids[this.buVictim].buttWorld);
        if (d < 0.16 * this.kids[this.buVictim].look.girth + BallSim.r) this.buttHit();
      }
    }
    for (const e of ev) this.handle(e);
    if (this.hitWall && this.phase === 'inPlay' && this.holder === null && this.ball.resting && !this.attempted) { this.attempted = true; this.missed(this.fielder); }
  }

  handle(e) {
    const ball = this.ball;
    switch (e.type) {
      case 'ground':
        if (e.s > 0.8) this.sfx('bounce', ball.p, Math.min(1, e.s / 8));
        if (this.phase === 'inPlay') {
          if (this.holder !== null) break;
          if (!this.hitWall) this.fault('It bounced before the wall');
          else { this.bounces += 1; if (this.bounces >= 2 && !this.attempted) { this.attempted = true; this.missed(this.fielder); } }
        } else if (this.phase === 'buttsUp') { if (this.buFlying && !this.buResolved) this.buttMiss(); }
        break;
      case 'wall':
        this.sfx('wall', e.pt, Math.min(1.1, e.s / 12));
        if (this.phase === 'inPlay') {
          if (this.hitWall) break;
          if (e.pt.y < W.lineY) this.fault('Under the line');
          else { this.hitWall = true; if (!this.isAI(this.fielder)) this.showLanding(); }
        } else if (this.phase === 'race') { if (this.raceThrown && !this.raceResolved) this.raceCaught(); }
        else if (this.phase === 'buttsUp') { if (this.buFlying && !this.buResolved) this.buttMiss(); }
        break;
      case 'fence':
        if (e.s > 1) this.sfx('bounce', ball.p, Math.min(0.6, e.s / 10));
        break;
      case 'gone':
        if (this.phase === 'inPlay') {
          if (!this.hitWall) this.fault(ball.p.y > W.wallH ? 'Over the wall!' : 'Missed the wall');
          else if (!this.attempted) { this.attempted = true; this.missed(this.fielder); }
        } else if (this.phase === 'race') { this.ballLost = true; if (this.isAI(this.chaser)) this.kids[this.chaser].target = null; }
        else if (this.phase === 'buttsUp') { if (this.buFlying && !this.buResolved) this.buttMiss(); }
        break;
      default: break;
    }
  }

  showLanding() {
    const path = this.ball.predict(3, true, 0);
    const s = path.find((q) => q.bounces >= 1);
    if (s) { this.landRing.position.set(s.p.x, 0.012, s.p.z); this.landRing.visible = true; }
  }

  // MARK: Sound helpers
  pan(p) {
    const dx = p.x - this.camPos.x, dy = p.y - this.camPos.y, dz = p.z - this.camPos.z;
    const l = Math.hypot(dx, dy, dz);
    if (l <= 0.01) return 0;
    return clampf((dx * this.camRight.x + dy * this.camRight.y + dz * this.camRight.z) / l * 1.2, -1, 1);
  }
  dist(p) { return p.distanceTo(this.camPos); }
  sfx(name, p, volume) {
    if (this.sounds >= 6) return;
    this.sounds += 1;
    const d = this.dist(p);
    this.audio.play(name, { volume: volume / (1 + Math.max(0, d - 4) * 0.08), pan: this.pan(p), distance: d });
  }
  footstep(k) {
    if (this.stepCooldown[k.idx] > 0 || k.vel.length() <= 2) return;
    this.stepCooldown[k.idx] = 0.18;
    this.sfx('step', k.root.position, 0.25 * k.look.scale);
  }
  setPrompt(s, c) { this.prompt = s; this.promptColor = c; }

  // MARK: Camera
  updateCamera(dt) {
    let pos, look, rate = 4;
    const me = this.kids[0];
    const ph = this.demo ? null : this.phase;
    if (ph === null) {
      this.titleAngle += dt * 0.07;
      pos = V3(Math.sin(this.titleAngle) * 12, 4.2, 7 + Math.cos(this.titleAngle) * 9);
      look = V3(0, 1.4, 4);
      rate = 2;
    } else if (ph === 'matchOver') {
      pos = V3(0, 1.7, 1.2); look = V3(0, 1.1, 6); rate = 2;
    } else if (ph === 'buttsUp') {
      const v = this.kids[this.buVictim];
      if (this.buVictim === 0) { pos = V3(5.2, 1.9, 2.4); look = V3(v.pos.x * 0.3 - 0.4, 0.9, 3.4); }
      else { pos = V3(me.pos.x * 0.7 + 0.5, 1.75, me.pos.y + 2.4); look = V3(v.pos.x, 0.85, v.pos.y); }
      rate = 3;
    } else {
      pos = V3(me.pos.x * 0.75, 2.5, me.pos.y + 4.8);
      let lx = me.pos.x * 0.45;
      if (this.holder === null) lx += (this.ball.p.x - me.pos.x) * 0.25;
      look = V3(lx, 1.5, Math.max(-1, me.pos.y - 7));
      if (this.phase === 'race' && this.victim === 0) pos.z = Math.max(pos.z, me.pos.y + 3.8);
    }
    const k = Math.min(1, dt * rate);
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    this.shake = Math.max(0, this.shake - dt * 1.5);
    const j = this.shake * this.shake * 0.08;
    this.camera.position.set(this.camPos.x + this.rng.range(-1, 1) * j, this.camPos.y + this.rng.range(-1, 1) * j, this.camPos.z);
    this.camera.lookAt(this.camLook);
    const fwd = this.camLook.clone().sub(this.camPos).normalize();
    this.camRight.crossVectors(fwd, V3(0, 1, 0)).normalize();

    const aiming = !this.isAI(0) && this.holder === 0 && (this.phase === 'serve' || this.phase === 'race' || (this.phase === 'buttsUp' && this.buThrower === 0));
    this.reticle.visible = aiming;
    if (aiming) {
      const a = this.charging ? this.wobbledAim() : this.aim;
      this.reticle.position.set(a.x, a.y, this.aimPlaneZ + 0.02);
      this.reticle.scale.setScalar(this.charging ? 1 + this.power * 0.6 : 1);
    }
    if (this.landRing.visible) this.landRing.scale.setScalar(1 + 0.08 * Math.sin(this.simTime * 10));
  }

  /** What the on-screen action button does right now (touch). */
  actionLabel() {
    if (this.demo || this.paused || this.isAI(0)) return '';
    if (this.holder === 0 && (this.phase === 'serve' || this.phase === 'race' || (this.phase === 'buttsUp' && this.buThrower === 0))) return this.charging ? 'RELEASE' : 'THROW';
    if (this.phase === 'inPlay' && this.fielder === 0) return 'CATCH';
    return '';
  }

  hudState() {
    const st = {
      phase: this.phase, demo: this.demo, paused: this.paused,
      round: Math.min(this.round, this.maxRounds), maxRounds: this.maxRounds, score: this.score,
      letters: this.letters, buttsUps: this.buttsUps, names: LOOKS.map((l) => l.name),
      prompt: typeof this.prompt === 'string' ? this.prompt : (this.touchMode ? this.prompt.touch : this.prompt.kb), promptColor: this.promptColor, charging: this.charging, power: this.power,
      difficulty: this.stats.difficulty, stats: this.stats, musicOn: this.stats.musicOn,
      up: this.phase === 'inPlay' || this.phase === 'serve' ? this.fielder : (this.phase === 'race' ? this.victim : (this.phase === 'buttsUp' ? this.buVictim : -1)),
      tags: [], action: this.actionLabel(), touch: this.touchMode, phaseT: this.phaseT,
      stickActive: !this.demo && !this.paused && this.phase !== 'matchOver',
    };
    const v = new THREE.Vector3();
    for (const k of this.kids) {
      v.copy(k.headWorld); v.y += 0.08;
      v.project(this.camera);
      const vis = v.z > -1 && v.z < 1;
      st.tags.push({ x: (v.x + 1) / 2 * this.viewW, y: (1 - v.y) / 2 * this.viewH, visible: vis });
    }
    return st;
  }

  saveNow() { SaveData.save(this.stats); }
}
