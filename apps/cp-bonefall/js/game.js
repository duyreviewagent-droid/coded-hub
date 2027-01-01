// Game state machine: title, shop, run-up, fall, results. Port of Game.swift.
import * as THREE from 'three';
import { maps, heights, heightCosts, heightMult, upgrades, abilities, Up, PI, Reg, REGION_COUNT, injuryLabel, injuryColor } from './data.js';
import { bones } from './skeleton.js';
import { Ragdoll, restPose } from './ragdoll.js';
import { Injuries } from './injuries.js';
import { World } from './world.js';
import { BodyView } from './body.js';
import { Particles } from './particles.js';
import { AudioSystem, Mood } from './audio.js';
import { RNG, smoothstep, clampf, vadd, vsub, vmul, vlen, vnorm, vdot, money } from './util.js';

const SAVE_KEY = 'bonefall.save.v1';
const START_Z = -14;

function defaultSave() {
  return { money: 0, ownedMaps: maps.map(() => false), ownedHeights: heights.map(() => false), upLevels: upgrades.map(() => 0), ownedAbilities: abilities.map(() => false),
    map: 0, heightIdx: 0, falls: 0, totalEarned: 0, bestFall: 0, totalBones: 0, musicOn: true };
}
function loadSave(disabled) {
  const s = defaultSave();
  if (!disabled) {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const l = JSON.parse(raw);
        for (const k of Object.keys(s)) if (l[k] !== undefined && typeof l[k] === typeof s[k]) s[k] = l[k];
        const fit = (arr, n, d) => { arr = Array.isArray(arr) ? arr.slice(0, n) : []; while (arr.length < n) arr.push(d); return arr; };
        s.ownedMaps = fit(s.ownedMaps, maps.length, false); s.ownedHeights = fit(s.ownedHeights, heights.length, false);
        s.upLevels = fit(s.upLevels, upgrades.length, 0); s.ownedAbilities = fit(s.ownedAbilities, abilities.length, false);
        s.map = Math.min(maps.length - 1, Math.max(0, s.map | 0)); s.heightIdx = Math.min(heights.length - 1, Math.max(0, s.heightIdx | 0));
      }
    } catch (e) { /* fresh save */ }
  }
  s.ownedMaps[0] = true; s.ownedHeights[0] = true;
  if (!s.ownedMaps[s.map]) s.map = 0;
  if (!s.ownedHeights[s.heightIdx]) s.heightIdx = 0;
  return s;
}

const rotX = (v, ang) => [v[0], v[1] * Math.cos(ang) - v[2] * Math.sin(ang), v[1] * Math.sin(ang) + v[2] * Math.cos(ang)];

/// Procedural running pose in body space (facing +z). `ph` is the stride phase, `a` how hard we run (0 = standing).
export function runPose(ph, a) {
  const p = restPose.map((q) => q.slice());
  const bob = Math.abs(Math.sin(ph)) * 0.05 * a - 0.04 * a;
  for (const [hip, kn, an, toe, off] of [[PI.lHip, PI.lKn, PI.lAn, PI.lToe, 0], [PI.rHip, PI.rKn, PI.rAn, PI.rToe, Math.PI]]) {
    const s = ph + off;
    const th = Math.sin(s) * 0.75 * a;
    const bend = (0.15 + 1.1 * Math.max(0, Math.sin(s + 1.7))) * a;
    const h = vadd(p[hip], [0, bob, 0]);
    const k = vadd(h, rotX([0, -0.42, 0], th));
    const an2 = vadd(k, rotX([0, -0.42, 0], th - bend));
    const footAng = (th - bend) * 0.6;
    p[hip] = h; p[kn] = k; p[an] = an2;
    p[toe] = vadd(an2, rotX([0, -0.06, 0.17], footAng));
  }
  for (const [sh, el, ha, off] of [[PI.lSh, PI.lEl, PI.lHa, Math.PI], [PI.rSh, PI.rEl, PI.rHa, 0]]) {
    const s = ph + off;
    const phi = Math.sin(s) * 0.7 * a;
    const e = vadd(p[sh], rotX([0, -0.3, 0], phi));
    p[el] = e;
    p[ha] = vadd(e, rotX([0, -0.28, 0], phi + 1.2 * a));
  }
  const lean = 0.25 * a;
  const pel = p[PI.pelvis];
  for (const i of [PI.head, PI.neck, PI.chest, PI.lSh, PI.rSh, PI.lEl, PI.rEl, PI.lHa, PI.rHa]) p[i] = vadd(pel, rotX(vsub(p[i], pel), lean));
  for (const i of [PI.head, PI.neck, PI.chest, PI.pelvis, PI.lSh, PI.rSh, PI.lEl, PI.rEl, PI.lHa, PI.rHa]) p[i][1] += bob;
  return p;
}

const STARFISH = [[PI.lHa, [0.8, 0.3, 0]], [PI.rHa, [-0.8, 0.3, 0]], [PI.lEl, [0.5, 0.18, 0]], [PI.rEl, [-0.5, 0.18, 0]],
  [PI.lAn, [0.45, -1.15, 0]], [PI.rAn, [-0.45, -1.15, 0]], [PI.lKn, [0.25, -0.72, 0]], [PI.rKn, [-0.25, -0.72, 0]]];
const TUCK = [[PI.lKn, [0.12, -0.2, 0.32]], [PI.rKn, [-0.12, -0.2, 0.32]], [PI.lAn, [0.12, -0.55, 0.15]], [PI.rAn, [-0.12, -0.55, 0.15]],
  [PI.lHa, [0.12, -0.18, 0.36]], [PI.rHa, [-0.12, -0.18, 0.36]], [PI.lEl, [0.2, -0.05, 0.22]], [PI.rEl, [-0.2, -0.05, 0.22]]];

const injuryCssColor = injuryColor;

export class Game {
  constructor(renderer, hud, opts = {}) {
    this.renderer = renderer;
    this.hud = hud;
    this.opts = opts;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.08, 4000);
    this.scene.add(this.camera);
    this.world = new World(this.scene, { lowPower: opts.lowPower, renderer });
    this.body = new BodyView(this.scene);
    this.particles = new Particles(this.scene, opts.lowPower ? 3000 : 6000);
    this.audio = opts.audio || new AudioSystem();
    this.rd = new Ragdoll();
    this.inj = new Injuries();
    this.saveDisabled = !!opts.noSave;
    this.save = loadSave(this.saveDisabled);
    this.autoplay = !!opts.autoplay;
    this.phase = 'title'; this.phaseT = 0;
    this.cursorCol = 3; this.cursorRow = 0; this.hover = null;
    this.heading = 0; this.runPos = [0, 0, 0]; this.runSpeed = 0; this.runPhase = 0;
    this.acc = 0; this.fallCash = 0; this.combo = 0; this.comboT = 0; this.bestCombo = 0;
    this.topSpeed = 0; this.fallTime = 0; this.restT = 0; this.wriggles = 3;
    this.timeScale = 1; this.slowT = 0; this.slowCooldown = 0; this.shake = 0;
    this.voiceCD = 0; this.thudCD = 0; this.scrapeCD = 0; this.coinCD = 0; this.toastCD = 0; this.bloodCD = 0;
    this.screaming = false; this.camMode = 0; this.warp = 1;
    this.usesLeft = abilities.map(() => 0);
    this.fuel = 0; this.jetCD = 0; this.jetting = false;
    this.massT = 0; this.magnetT = 0; this.bulletT = 0; this.flameT = 0; this.calmT = 0; this.pushes = 0; this.pushY = 0; this.airT = 0;
    this.camYaw = 0.9; this.camPitch = 0.28; this.camDist = 7; this.camVel = [0, 0, 0]; this.lookVel = [0, 0, 0];
    this.fractured = new Set();
    this.camPos = [30, 20, 30]; this.camLook = [0, 10, 0]; this.fov = 60;
    this.orbit = 0; this.lastSave = 0; this.simTime = 0;
    this.rng = new RNG(Date.now() % 1e9);
    this.pending = [];
    this.audio.musicOn = this.save.musicOn;
    if (opts.map !== undefined) { this.save.map = Math.min(maps.length - 1, Math.max(0, opts.map)); this.save.heightIdx = Math.min(heights.length - 1, Math.max(0, opts.h || 0)); }
    this.buildWorld();
    this.enter('title');
  }

  get H() { return heights[this.save.heightIdx]; }
  get map() { return maps[this.save.map]; }
  lvl(u) { return this.save.upLevels[u]; }
  get runMax() { return 5.5 + 1.3 * this.lvl(Up.run); }
  get maxFall() { return 150 + this.H / 5; }

  buildWorld() {
    const H = this.H, map = this.map;
    this.world.build(map, H);
    this.rd.boxes = this.world.level.boxes;
    this.world.stream([0, H, -5], [0, H, -5], 999);
    this.rd.capsules = this.world.capsules;
    this.camera.far = Math.max(4000, H * 3);
    this.camera.updateProjectionMatrix();
    this.rd.surface = { friction: map.friction, bounce: map.bounce, hardness: map.hardness * 0.9, sharp: 0 };
    this.rd.rockSurface = { friction: Math.max(map.friction, 0.35), bounce: map.bounce + 0.05, hardness: map.hardness * 1.15, sharp: map.sharp };
    this.audio.set({ gulls: map.extra === 'sea', rumble: map.extra === 'lava' });
    const dc = [map.ground[0] * 0.5 + 0.425, map.ground[1] * 0.5 + 0.425, map.ground[2] * 0.5 + 0.425];
    this.dustColor = [dc[0], dc[1], dc[2], 0.6];
    this.resetRunner();
  }

  resetRunner() {
    this.body.jetpack.visible = !!this.save.ownedAbilities[6];
    this.heading = 0;
    this.runPos = [0, this.H, START_Z];
    this.runSpeed = 0; this.runPhase = 0;
    this.rd.resetFractures();
    this.fractured.clear();
    this.rd.place(restPose, this.runPos, this.heading);
    this.body.update(this.rd);
    this.inj.reset();
    this.body.tint(this.inj);
    this.hud.mini.reset();
  }

  // ------------------------------------------------------------ loop

  step(dt, f) {
    this.lastDt = dt;
    this.simTime += dt;
    this.phaseT += dt;
    for (let i = this.pending.length - 1; i >= 0; i--) { const p = this.pending[i]; if (this.simTime >= p.at) { this.pending.splice(i, 1); p.fn(); } }
    if (f.pressed('m')) { this.save.musicOn = !this.save.musicOn; this.audio.musicOn = this.save.musicOn; this.persist(); }
    if (f.pressed('c')) this.camMode = (this.camMode + 1) % 3;
    this.hover = this.hud.hit(f.mouse[0], f.mouse[1]);
    switch (this.phase) {
      case 'title':
        this.orbit += dt * 0.05;
        if (f.pressed('space', 'enter') || f.clicks.length) { this.audio.play('select'); this.enter('shop'); }
        break;
      case 'shop': this.shopInput(f); break;
      case 'ready': this.runStep(dt, f); break;
      case 'falling': case 'stuck': case 'resting': this.fallStep(dt, f); break;
      case 'results':
        this.orbit += dt * 0.15;
        if (f.pressed('space') || (f.clicks.length && this.phaseT > 0.5)) { this.audio.play('select'); this.enter('ready'); } else if (f.pressed('enter', 'esc')) { this.audio.play('select'); this.enter('shop'); }
        break;
    }
    if (this.simTime - this.lastSave > 30) this.persist();
    this.updateCamera(dt);
    const H = this.H;
    this.world.placeSun(this.phase === 'shop' || this.phase === 'title' ? [0, H * 0.5, this.world.level.baseZ * 0.5] : this.rd.com);
    this.world.update(dt, this.camera.position);
    this.particles.update(dt);
  }

  persist() {
    this.lastSave = this.simTime;
    if (this.saveDisabled) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); this.hud.flashSaved(); } catch (e) { /* storage full or blocked */ }
  }
  saveNow() { if (!this.saveDisabled) try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (e) { /* ignore */ } }

  enter(p) {
    this.phase = p;
    this.phaseT = 0;
    switch (p) {
      case 'title': this.hud.setMode('title'); this.audio.mood = Mood.menu; break;
      case 'shop': this.hud.setMode('shop'); this.audio.mood = Mood.menu; this.resetRunner(); this.audio.rush = 0; break;
      case 'ready':
        this.hud.setMode('ready'); this.audio.mood = Mood.ready; this.resetRunner(); this.audio.rush = 0;
        this.camPos = vadd(this.runPos, [0, 3, -6]);
        break;
      case 'falling': this.hud.setMode('fall'); this.audio.mood = Mood.fall; break;
      case 'results': this.hud.setMode('results'); this.audio.mood = Mood.results; break;
      default: break;
    }
  }

  // ------------------------------------------------------------ shop

  colCount(c) { return [maps.length, heights.length, upgrades.length + abilities.length, 1][c]; }

  shopInput(f) {
    if (f.pressed('esc')) { this.enter('title'); return; }
    if (f.pressed('up', 'w')) {
      if (this.cursorCol === 3) { this.cursorCol = 0; this.cursorRow = maps.length - 1; } else this.cursorRow = Math.max(0, this.cursorRow - 1);
      this.audio.play('click');
    }
    if (f.pressed('down', 's')) {
      if (this.cursorCol < 3) { if (this.cursorRow >= this.colCount(this.cursorCol) - 1) this.cursorCol = 3; else this.cursorRow++; }
      this.audio.play('click');
    }
    if (f.pressed('left', 'a')) {
      if (this.cursorCol === 3) { this.cursorCol = 0; this.cursorRow = this.save.map; } else if (this.cursorCol > 0) { this.cursorCol--; this.cursorRow = Math.min(this.cursorRow, this.colCount(this.cursorCol) - 1); }
      this.audio.play('click');
    }
    if (f.pressed('right', 'd')) {
      if (this.cursorCol === 3) { this.cursorCol = 2; this.cursorRow = 0; } else if (this.cursorCol < 2) { this.cursorCol++; this.cursorRow = Math.min(this.cursorRow, this.colCount(this.cursorCol) - 1); }
      this.audio.play('click');
    }
    if (f.pressed('space')) { this.startRun(); return; }
    if (f.pressed('enter')) {
      if (this.cursorCol === 3) { this.startRun(); return; }
      if (this.cursorCol === 2 && this.cursorRow >= upgrades.length) this.activate('ab:' + (this.cursorRow - upgrades.length));
      else this.activate(['map', 'h', 'up'][this.cursorCol] + ':' + this.cursorRow);
    }
    for (const c of f.clicks) {
      const name = this.hud.hit(c[0], c[1]);
      if (!name) continue;
      if (name === 'jump') { this.startRun(); return; }
      this.activate(name);
    }
  }

  startRun() { this.audio.play('select'); this.enter('ready'); }

  buy(cost, what) {
    if (this.save.money < cost) {
      this.audio.play('nope');
      this.hud.showToast('NOT ENOUGH CASH', `${what} costs ${money(cost)}`, [1, 0.5, 0.4]);
      return false;
    }
    this.save.money -= cost;
    this.audio.play('buy'); this.audio.play('cash', 0.6);
    return true;
  }

  activate(name) {
    const parts = name.split(':');
    if (parts.length !== 2) return;
    const i = +parts[1];
    if (!Number.isInteger(i)) return;
    const S = this.save;
    switch (parts[0]) {
      case 'map':
        this.cursorCol = 0; this.cursorRow = i;
        if (!S.ownedMaps[i]) {
          if (!this.buy(maps[i].cost, maps[i].name)) return;
          S.ownedMaps[i] = true;
          this.hud.showToast('UNLOCKED!', maps[i].name, [1, 0.85, 0.3]);
        } else this.audio.play('select');
        if (S.map !== i) { S.map = i; this.buildWorld(); }
        break;
      case 'h':
        this.cursorCol = 1; this.cursorRow = i;
        if (!S.ownedHeights[i]) {
          if (!this.buy(heightCosts[i], `${heights[i]} m`)) return;
          S.ownedHeights[i] = true;
          this.hud.showToast('HIGHER!', `${heights[i]} m unlocked`, [1, 0.85, 0.3]);
        } else this.audio.play('select');
        if (S.heightIdx !== i) { S.heightIdx = i; this.buildWorld(); }
        break;
      case 'up': {
        this.cursorCol = 2; this.cursorRow = i;
        const u = upgrades[i], l = S.upLevels[i];
        if (l >= u.max) { this.audio.play('nope'); return; }
        if (!this.buy(u.costs[l], u.name)) return;
        S.upLevels[i]++;
        this.hud.showToast('UPGRADED!', `${u.name} level ${l + 1}`, [0.55, 1, 0.45]);
        break;
      }
      case 'ab':
        this.cursorCol = 2; this.cursorRow = upgrades.length + i;
        if (S.ownedAbilities[i]) { this.audio.play('select'); return; }
        if (!this.buy(abilities[i].cost, abilities[i].name)) return;
        S.ownedAbilities[i] = true;
        this.body.jetpack.visible = !!S.ownedAbilities[6];
        this.hud.showToast('NEW ABILITY!', `${abilities[i].name} — ${this.hud.touch ? 'tap its slot' : 'press ' + (i + 1)} while falling`, [0.5, 0.85, 1]);
        break;
      default: return;
    }
    this.persist();
  }

  // ------------------------------------------------------------ run-up

  runStep(dt, f) {
    if (f.pressed('esc')) { this.enter('shop'); return; }
    this.fov += (60 - this.fov) * Math.min(1, dt * 3);
    const auto = this.autoplay;
    const go = f.down('w', 'up') || f.mouseHeld || auto;
    if (go) this.runSpeed = Math.min(this.runMax, this.runSpeed + 7 * dt); else this.runSpeed = Math.max(0, this.runSpeed - 9 * dt);
    if (f.down('s', 'down')) this.runSpeed = Math.max(0, this.runSpeed - 12 * dt);
    if (f.down('a', 'left')) this.heading = Math.min(0.6, this.heading + dt * 1.3);
    if (f.down('d', 'right')) this.heading = Math.max(-0.6, this.heading - dt * 1.3);
    const fwd = [Math.sin(this.heading), 0, Math.cos(this.heading)];
    this.runPos = vadd(this.runPos, vmul(fwd, this.runSpeed * dt));
    this.runPos[0] = clampf(this.runPos[0], -10, 10);
    const oldPhase = this.runPhase;
    this.runPhase += this.runSpeed * dt * 2.3;
    const toEdge = -this.runPos[2];
    const jumpPressed = f.pressed('space') || (auto && toEdge < 1.2);
    if (jumpPressed && toEdge < 4) { this.launch(true); return; }
    if (toEdge < -0.15) { this.launch(false); return; }
    const a = Math.min(1, this.runSpeed / 5);
    const pose = runPose(this.runPhase, a);
    if (a < 0.05) {
      const sway = Math.sin(this.simTime * 1.6) * 0.03;
      for (const i of [PI.lHa, PI.rHa, PI.lEl, PI.rEl]) pose[i][2] += sway;
    }
    if (Math.trunc(this.runPhase / Math.PI) !== Math.trunc(oldPhase / Math.PI) && this.runSpeed > 1) this.audio.play('thud', 0.12, { rate: 1.8 });
    this.rd.place(pose, this.runPos, this.heading, vmul(fwd, this.runSpeed));
    this.body.update(this.rd);
  }

  launch(jumped) {
    const fwd = [Math.sin(this.heading), 0, Math.cos(this.heading)];
    const jl = this.lvl(Up.jump);
    let v = vmul(fwd, this.runSpeed);
    if (jumped) v = vadd(vmul(fwd, this.runSpeed * (1 + 0.06 * jl) + 1), [0, 3.2 + 1.1 * jl, 0]);
    const pose = runPose(this.runPhase, Math.min(1, this.runSpeed / 5));
    const rd = this.rd;
    rd.place(pose, this.runPos, this.heading, v);
    for (const i of [PI.head, PI.neck, PI.lSh, PI.rSh, PI.lHa, PI.rHa]) rd.addVelocityTo(i, vmul(fwd, 0.8 + this.runSpeed * 0.15));
    for (const i of [PI.lAn, PI.rAn, PI.lToe, PI.rToe]) rd.addVelocityTo(i, vmul(fwd, -0.5));
    this.inj.reset();
    this.inj.brittle = 1 + 0.18 * this.lvl(Up.brittle);
    this.body.tint(this.inj);
    this.hud.mini.reset();
    this.fallCash = 0; this.combo = 0; this.comboT = 0; this.bestCombo = 0; this.topSpeed = 0; this.fallTime = 0; this.restT = 0;
    this.wriggles = 3 + Math.floor(this.H / 2500);
    this.timeScale = 1; this.slowT = 0; this.acc = 0; this.warp = 1; this.airT = 0; this.calmT = 0; this.pushes = 0;
    this.usesLeft = abilities.map((a, i) => (this.save.ownedAbilities[i] && i !== 6 ? a.uses : 0));
    this.massT = 0; this.magnetT = 0; this.bulletT = 0; this.flameT = 0;
    this.fuel = this.save.ownedAbilities[6] ? 8 : 0;
    rd.gravity = [0, -9.81, 0]; rd.drag = 0.0038;
    this.audio.play('whoosh', 0.8);
    if (jumped) this.audio.play('hup', 0.7);
    this.screaming = true;
    this.audio.startScream();
    this.camYaw = 0.9; this.camPitch = 0.28; this.camVel = [0, 0, 0]; this.lookVel = [0, 0, 0];
    this.enter('falling');
  }

  // ------------------------------------------------------------ fall

  orbitInput(f) {
    this.camYaw -= f.drag[0] * 0.006;
    this.camPitch = clampf(this.camPitch + f.drag[1] * 0.005, -0.2, 1.45);
    this.camDist = clampf(this.camDist * (1 - f.scroll * 0.04), 2.5, 40);
  }

  fallStep(realDt, f) {
    const rd = this.rd, world = this.world;
    this.orbitInput(f);
    this.slowCooldown -= realDt;
    this.calmT += realDt;
    if (this.slowT > 0) { this.slowT -= realDt; this.timeScale += (0.28 - this.timeScale) * Math.min(1, realDt * 20); } else if (this.bulletT > 0) this.timeScale += (0.35 - this.timeScale) * Math.min(1, realDt * 8);
    else this.timeScale += (1 - this.timeScale) * Math.min(1, realDt * 6);
    const dt = realDt * this.timeScale;
    this.comboT -= dt;
    if (this.comboT <= 0) this.combo = 0;
    this.voiceCD -= realDt; this.thudCD -= realDt; this.scrapeCD -= realDt; this.coinCD -= realDt; this.toastCD -= realDt; this.bloodCD -= realDt;

    if (this.phase === 'stuck') {
      const high = rd.com[1] > 40;
      if (f.pressed('space') || f.clicks.length || (this.autoplay && this.phaseT > 0.8) || (high && this.phaseT > 0.8)) this.wriggle();
      else if (f.pressed('enter') || this.phaseT > 6) { this.finishFall(); return; }
    }
    if (this.phase === 'resting' && this.phaseT > 1.3) { this.finishFall(); return; }
    if (f.pressed('esc') && this.phase !== 'resting') { this.finishFall(); return; }

    rd.clearForces();
    this.jetting = this.save.ownedAbilities[6] && f.down('7') && this.fuel > 0 && (this.phase === 'falling' || this.phase === 'stuck');
    if (this.jetting && this.phase === 'stuck') { this.phase = 'falling'; this.phaseT = 0; this.restT = 0; }
    if (this.phase === 'falling' && !this.jetting) {
      const airborne = rd.contacts === 0;
      const k = (airborne ? 1 : 0.35) * (1 + 0.5 * this.lvl(Up.air));
      const flipAxis = [Math.cos(this.heading), 0, -Math.sin(this.heading)];
      const rollAxis = [Math.sin(this.heading), 0, Math.cos(this.heading)];
      let fl = 0, ro = 0;
      if (f.down('w', 'up')) fl += 1;
      if (f.down('s', 'down')) fl -= 1;
      if (f.down('a', 'left')) ro -= 1;
      if (f.down('d', 'right')) ro += 1;
      if (this.autoplay) fl = 1;
      if (fl !== 0) rd.applySpin(flipAxis, fl * 20 * k, 7);
      if (ro !== 0) rd.applySpin(rollAxis, ro * 20 * k, 7);
      if (f.down('space')) rd.applyPose(STARFISH, 140);
      else if (f.down('shift')) rd.applyPose(TUCK, 140);
    }
    if (this.phase === 'falling' || this.phase === 'stuck') this.useAbilities(f, realDt);
    this.airT = rd.contacts === 0 ? this.airT + realDt : 0;
    let targetWarp = 1;
    if (this.phase === 'falling') {
      if (f.down('f')) targetWarp = 10;
      else if (this.airT > 0.8 && rd.nearestObstacle > 35 && this.slowT <= 0 && this.bulletT <= 0) targetWarp = 6;
      else if (this.calmT > 2 && this.bulletT <= 0 && this.slowT <= 0) targetWarp = 4;
      if (this.autoplay) targetWarp = Math.max(targetWarp, this.airT > 0.5 && rd.nearestObstacle > 25 ? 8 : 1);
    }
    if (this.jetting || this.magnetT > 0) targetWarp = Math.min(targetWarp, f.down('f') ? 10 : 1);
    this.warp += (targetWarp - this.warp) * Math.min(1, realDt * (targetWarp > this.warp ? 3 : 10));
    const wdt = dt * this.warp;
    const com0 = rd.com, cv0 = rd.comVel;
    world.stream(vadd(com0, vmul(cv0, 0.6)), this.camPos, this.warp > 2 ? 4 : 2);
    rd.capsules = world.capsules;
    rd.surfaceGap = world.level.surfaceDistance(com0);
    rd.gatherNear(wdt);
    this.acc += wdt;
    let n = 0;
    const cap = Math.floor(24 * Math.max(1, this.warp));
    while (this.acc >= rd.h && n < cap) { rd.substep(); this.acc -= rd.h; n++; }
    if (n === cap) this.acc = 0;
    this.fallTime += wdt;
    this.processImpacts();

    const cv = rd.comVel;
    const spd = vlen(cv);
    this.topSpeed = Math.max(this.topSpeed, spd);
    this.audio.rush = clampf((spd - 4) / 30, 0, 1) * (rd.contacts === 0 ? 1 : 0.5);
    if (rd.contacts > 0 && spd > 2.5 && this.scrapeCD <= 0) {
      this.audio.play('scrape', Math.min(0.5, (spd - 2) * 0.05), { rate: 0.8 + spd * 0.02 });
      this.scrapeCD = 0.22;
    }
    this.body.update(rd);

    if (this.phase === 'falling') {
      const still = spd < 0.35 && rd.maxSpeed < 2.5;
      this.restT = still && this.fallTime > 1 ? this.restT + dt : 0;
      const c = rd.com;
      if (this.pushes > 0 && c[1] < this.pushY - 15) this.pushes = 0;
      const prof = world.level.profile;
      const offWorld = c[1] < -10 || Math.abs(c[0]) > 350 || c[2] > prof[prof.length - 1][0] - 5;
      if (offWorld) { this.phase = 'resting'; this.phaseT = 0; } else if (this.restT > 1.0 || this.fallTime > this.maxFall) {
        const sy = world.level.surfaceY(c[2]);
        const above = c[1] - sy < 2 && c[1] > 2.5;
        if ((above || c[1] - sy > 3) && (this.wriggles > 0 || c[1] > 40) && this.pushes < 6 && this.fallTime < this.maxFall) {
          this.phase = 'stuck'; this.phaseT = 0;
        } else {
          this.phase = 'resting'; this.phaseT = 0;
          this.audio.rush = 0;
          if (this.screaming) { this.audio.stopScream(); this.screaming = false; }
          if (this.inj.state[0] !== 4) this.audio.play('groan', 0.6);
        }
      }
    }
  }

  /// Keys 1-6 fire the abilities bought in the shop.
  useAbilities(f, dt) {
    const rd = this.rd;
    this.massT -= dt; this.magnetT -= dt; this.bulletT -= dt; this.flameT -= dt;
    if (this.massT <= 0) { rd.gravity = [0, -9.81, 0]; rd.drag = 0.0038; this.inj.brittle = 1 + 0.18 * this.lvl(Up.brittle); }
    if (this.jetting) this.jetpack(f, dt);
    for (let i = 0; i < 6; i++) {
      if (!f.pressed(String(i + 1))) continue;
      if (this.usesLeft[i] <= 0) { if (this.save.ownedAbilities[i]) this.audio.play('nope', 0.4); continue; }
      this.usesLeft[i]--;
      this.fire(i);
    }
    if (this.autoplay && this.fallTime > 2 && this.rng.chance(0.01)) {
      const i = this.usesLeft.findIndex((u) => u > 0);
      if (i >= 0) { this.usesLeft[i]--; this.fire(i); }
    }
    const fwd = [Math.sin(this.heading), 0, Math.cos(this.heading)];
    if (this.magnetT > 0) {
      const c = rd.com;
      let best = null, bd = 80;
      for (const cp of this.world.capsules) {
        const ab = vsub(cp.b, cp.a);
        const L2 = vdot(ab, ab);
        const t = L2 > 1e-6 ? clampf(vdot(vsub(c, cp.a), ab) / L2, 0, 1) : 0;
        const q = vadd(cp.a, vmul(ab, t));
        const d = vlen(vsub(q, c));
        if (d < bd && d > 0.5) { bd = d; best = q; }
      }
      const dir = best ? vnorm(vsub(best, c)) : vnorm([0, -0.5, -1]);
      for (let i = 0; i < PI.count; i++) rd.addAccel(i, vmul(dir, 38));
    }
    if (this.flameT > 0) {
      const c = vadd(vadd(rd.com, vmul(fwd, -0.3)), [0, 0.6, 0]);
      this.particles.emit({ pos: c, count: 9, life: 1.2, lifeVar: 0.4, size: 0.35, sizeVar: 0.15, vel: 1.4, velVar: 1, spread: 180, accel: [0, -1.5, 0], color: [1, 0.55, 0.15, 0.9], curve: 'dust' });
    }
  }

  /// Jetpack: thrust up along the body, steer relative to the camera, keep the head up.
  jetpack(f, dt) {
    const rd = this.rd;
    this.fuel = Math.max(0, this.fuel - dt);
    const yaw = this.heading + this.camYaw + Math.PI;
    const fwd = [Math.sin(yaw), 0, Math.cos(yaw)], side = [fwd[2], 0, -fwd[0]];
    let steer = [0, 0, 0];
    if (f.down('w', 'up')) steer = vadd(steer, fwd);
    if (f.down('s', 'down')) steer = vsub(steer, fwd);
    if (f.down('a', 'left')) steer = vadd(steer, side);
    if (f.down('d', 'right')) steer = vsub(steer, side);
    const lift = vadd([0, 21, 0], vmul(steer, 13));
    for (let i = 0; i < PI.count; i++) rd.addAccel(i, lift);
    rd.addAccel(PI.head, [0, 10, 0]); rd.addAccel(PI.neck, [0, 6, 0]);
    for (const i of [PI.lAn, PI.rAn, PI.lToe, PI.rToe]) rd.addAccel(i, [0, -8, 0]);
    const v = rd.comVel;
    for (let i = 0; i < PI.count; i++) rd.addAccel(i, [-v[0] * 0.6, -Math.min(0, v[1]) * 0.8, -v[2] * 0.6]);
    this.jetCD -= dt;
    if (this.jetCD <= 0) { this.audio.play('jet', 0.55, { jitter: 0.03 }); this.jetCD = 0.16; }
    const fr = rd.frame;
    const back = vmul(fr.fwd, -0.22);
    for (const p of [PI.lSh, PI.rSh]) {
      const c = vsub(vadd(rd.wpos(p), back), vmul(fr.up, 0.35));
      this.particles.emit({ pos: c, count: 10, life: 0.35, lifeVar: 0.4, size: 0.18, sizeVar: 0.15, vel: 6, velVar: 1, spread: 12, dir: vmul(fr.up, -1), accel: [0, -1.5, 0], color: [1, 0.6, 0.2, 0.95], curve: 'dust' });
    }
  }

  fire(i) {
    const rd = this.rd;
    const fwd = [Math.sin(this.heading), 0, Math.cos(this.heading)];
    const name = abilities[i].name;
    switch (i) {
      case 0:
        rd.addVelocity(vmul(vnorm([0, -1, -0.45]), 38));
        this.flameT = 0.6;
        this.audio.play('whoosh', 1, { rate: 0.7 }); this.audio.play('boom', 0.5);
        break;
      case 1: {
        const v = rd.comVel;
        rd.addVelocity(vadd([-v[0] * 0.5, 12 - Math.min(0, v[1]) * 0.6, -v[2] * 0.5], vmul(fwd, 3)));
        this.audio.play('hup', 0.8); this.audio.play('whoosh', 0.7, { rate: 1.3 });
        break;
      }
      case 2: this.magnetT = 3; this.audio.play('select', 0.8, { rate: 0.6 }); break;
      case 3:
        this.massT = 6;
        rd.gravity = [0, -16, 0]; rd.drag = 0.0015;
        this.inj.brittle = (1 + 0.18 * this.lvl(Up.brittle)) * 2;
        this.audio.play('boom', 0.5, { rate: 0.6 });
        break;
      case 4: {
        const c = rd.com, rng = this.rng;
        for (let k = 0; k < PI.count; k++) {
          const out = vnorm(vadd(vsub(rd.wpos(k), c), [rng.range(-0.3, 0.3), rng.range(0, 0.4), rng.range(-0.3, 0.3)]));
          rd.addVelocityTo(k, vmul(out, rng.range(14, 26)));
          rd.impacts.push({ particle: k, bone: null, t: 0.5, speed: rng.range(16, 26), normal: vmul(out, -1), point: rd.wpos(k), rock: false, sharp: 0.4, wood: false });
        }
        this.audio.play('explode', 1.2);
        this.shake = 1;
        this.particles.emit({ pos: c, count: 150, life: 1.2, lifeVar: 0.4, size: 0.8, sizeVar: 0.15, vel: 12, velVar: 1, spread: 180, accel: [0, -1.5, 0], color: [1, 0.6, 0.2, 1], curve: 'dust' });
        this.particles.emit({ pos: c, count: 120, life: 2.5, lifeVar: 0.4, size: 1.4, sizeVar: 0.15, vel: 5, velVar: 1, spread: 180, accel: [0, -1.5, 0], color: [0.04, 0.04, 0.04, 0.7], curve: 'dust' });
        break;
      }
      case 5: this.bulletT = 4; this.audio.play('boom', 0.4, { rate: 0.5 }); break;
      default: return;
    }
    this.hud.showToast(name.toUpperCase() + '!', '', [0.5, 0.85, 1], 0.6);
  }

  wriggle() {
    const rd = this.rd;
    if (!((this.wriggles > 0 || rd.com[1] > 40) && this.pushes < 6)) return;
    this.pushY = rd.com[1];
    this.wriggles = Math.max(0, this.wriggles - 1);
    this.phase = 'falling'; this.phaseT = 0; this.restT = 0;
    const out = [Math.sin(this.heading), 0, Math.cos(this.heading)];
    this.pushes++;
    const v = vadd(vmul(out, 4.5 + 2 * Math.min(this.pushes, 4)), [0, 4, 0]);
    const rng = this.rng, h = rd.h;
    for (let i = 0; i < PI.count; i++) {
      const j = [v[0] + rng.range(-0.5, 0.5), v[1] + rng.range(-0.3, 0.3), v[2] + rng.range(-0.5, 0.5)];
      for (let k = 0; k < 3; k++) rd.prev[i * 3 + k] = rd.pos[i * 3 + k] - j[k] * h;
    }
    this.audio.play('hup', 0.6);
    this.audio.play('whoosh', 0.5);
  }

  /// World point -> CSS pixels, or null when behind the camera.
  screenPoint(p) {
    const v = new THREE.Vector3(p[0], p[1], p[2]).project(this.camera);
    if (v.z <= -1 || v.z >= 1) return null;
    return [(v.x * 0.5 + 0.5) * this.viewW, (-v.y * 0.5 + 0.5) * this.viewH];
  }

  processImpacts() {
    const rd = this.rd, inj = this.inj, hud = this.hud;
    if (!rd.impacts.length) return;
    const best = new Map();
    for (const im of rd.impacts) {
      const key = im.particle * 32 + (im.bone === null || im.bone === undefined ? 0 : im.bone + 1);
      const b = best.get(key);
      if (b && b.speed >= im.speed) continue;
      best.set(key, im);
    }
    rd.impacts.length = 0;
    const fr = rd.frame;
    const bodyInfo = { right: fr.right, up: fr.up, fwd: fr.fwd, chest: rd.wpos(PI.chest), pelvis: rd.wpos(PI.pelvis) };
    let maxHit = null;
    let events = [];
    for (const im of best.values()) {
      if (!maxHit || im.speed > maxHit.speed) maxHit = im;
      events = events.concat(inj.apply(im, bodyInfo, this.map.sharp));
    }
    const H = this.H;
    const cashMult = this.map.mult * heightMult(H) * (1 + 0.25 * this.lvl(Up.cash));
    if (inj.overkill > 0) { this.fallCash += inj.overkill * 0.04 * cashMult; inj.overkill = 0; }
    if (maxHit && maxHit.speed > 3.5 && this.thudCD <= 0) {
      const v = Math.min(1.2, (maxHit.speed - 3) / 14);
      this.audio.play(maxHit.wood ? 'wood' : (maxHit.rock ? 'smack' : 'thud'), v, { rate: 0.9 + this.rng.range(0, 0.2) });
      this.thudCD = 0.06;
      if (maxHit.speed > 7) {
        this.particles.emit({ pos: maxHit.point, count: Math.min(400, maxHit.speed * 12) * 0.08, life: 1.2, lifeVar: 0.4, size: 0.25, sizeVar: 0.15,
          vel: 0.8 + maxHit.speed * 0.08, velVar: 1, spread: 180, accel: [0, -1.5, 0], color: this.dustColor, curve: 'dust' });
        this.shake = Math.max(this.shake, Math.min(0.5, maxHit.speed * 0.02));
      }
      if (this.screaming && maxHit.speed > 9) { this.audio.stopScream(); this.screaming = false; }
    }
    if (!events.length) return;
    this.calmT = 0;
    this.body.tint(inj);
    hud.mini.set(inj.state, true, hud.now);
    for (let r = 0; r < REGION_COUNT; r++) {
      if (!this.fractured.has(r) && inj.regionBroken(r)) { this.fractured.add(r); rd.fracture(r); }
    }
    let worst = 0, worstBone = events[0].bone, frameCash = 0;
    const byRegion = new Map();
    for (const e of events) {
      this.combo++;
      this.comboT = 1.3;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      const comboMult = Math.min(2, 1 + 0.02 * (this.combo - 1));
      const cash = e.baseCash * cashMult * comboMult * (this.bulletT > 0 ? 2 : 1);
      this.fallCash += cash;
      frameCash += cash;
      const r = e.def.region;
      const g = byRegion.get(r) || { count: 0, worst: 0, bone: e.bone, cash: 0 };
      g.count++; g.cash += cash;
      if (e.to > g.worst) { g.worst = e.to; g.bone = e.bone; }
      byRegion.set(r, g);
      if (e.to > worst || (e.to === worst && e.def.value > bones[worstBone].value)) { worst = e.to; worstBone = e.bone; }
    }
    for (const [r, g] of byRegion) {
      if (g.worst < 2) continue;
      const text = g.count === 1 ? `${injuryLabel[g.worst]} ${bones[g.bone].name.toUpperCase()}` : `${g.count} BONES · ${regionNames[r].toUpperCase()}`;
      hud.feedEvent(text, '+' + money(Math.trunc(g.cash)), injuryCssColor[g.worst]);
    }
    if (maxHit && frameCash >= 1) hud.floater('+' + money(Math.trunc(frameCash)), maxHit.point, [0.55, 1, 0.45], worst >= 3 ? 30 : 20);
    if (worst >= 3 && this.bloodCD <= 0 && maxHit) {
      this.bloodCD = 0.35;
      this.particles.emit({ pos: maxHit.point, count: (worst === 4 ? 500 : 250) * 0.05, life: 0.9, lifeVar: 0, size: 0.035, sizeVar: 0.02, vel: 2.4, velVar: 1.5,
        spread: 70, dir: maxHit.normal, accel: [0, -9.8, 0], color: [0.45, 0.02, 0.03, 1] });
    }
    if (worst === 4) { this.audio.play('crunch', 1.1); this.audio.play('crack', 0.8, { rate: 0.8 }); } else if (worst === 3) this.audio.play('crack', 1.0);
    else if (worst === 2) this.audio.play('crack', 0.55, { rate: 1.25 });
    if (this.coinCD <= 0) { this.audio.play(worst >= 3 ? 'cash' : 'coin', 0.35); this.coinCD = 0.25; }
    const canTalk = inj.state[0] !== 4 && !inj.regionBroken(Reg.neck);
    if (this.voiceCD <= 0 && canTalk && worst >= 1) { this.audio.play('ow', 0.7, { jitter: 0.1 }); this.voiceCD = 0.9; }
    if (worst >= 3) {
      if (this.toastCD <= 0) {
        const nm = bones[worstBone].name.toUpperCase();
        if (worst === 4) hud.showToast('SHATTERED!', nm, [1, 0.35, 0.3], 0.7); else hud.showToast('SNAP!', nm, [1, 0.6, 0.5], 0.6);
        this.toastCD = 0.7;
      }
      if (this.slowCooldown <= 0 && worst === 4 && bones[worstBone].value >= 3) {
        this.slowT = 0.35; this.slowCooldown = 1.5;
        this.audio.play('boom', 0.6);
      }
      this.shake = Math.max(this.shake, 0.35);
    }
  }

  finishFall() {
    if (this.screaming) { this.audio.stopScream(); this.screaming = false; }
    this.audio.rush = 0;
    this.timeScale = 1;
    const inj = this.inj, S = this.save;
    const cash = Math.round(this.fallCash);
    const broken = inj.brokenCount;
    const bonusRate = broken >= 206 ? 1 : (broken >= 150 ? 0.5 : (broken >= 100 ? 0.25 : 0));
    const bonus = Math.trunc(cash * bonusRate);
    const total = cash + bonus;
    S.money += total; S.falls++; S.totalEarned += total;
    const record = total > S.bestFall;
    S.bestFall = Math.max(S.bestFall, total);
    S.totalBones += broken;
    this.persist();
    this.hud.showResults({ damage: Array.from(inj.damage), states: Array.from(inj.state), hits: inj.hits.slice(), cash, bonus, topSpeed: this.topSpeed,
      height: this.H, time: this.fallTime, bestCombo: this.bestCombo, record: record && S.falls > 1 });
    this.enter('results');
    this.audio.play('drumroll', 0.7);
    this.pending.push({ at: this.simTime + 1.45, fn: () => { this.audio.play('crash', 0.6); this.audio.play('cash', 0.8); } });
  }

  // ------------------------------------------------------------ camera

  updateCamera(dt) {
    const L = this.world.level, H = this.H;
    let targetPos, targetLook, lerp = 3;
    switch (this.phase) {
      case 'title': {
        const mid = [0, H * 0.55, L.baseZ * 0.4];
        const D = Math.max(40, H * 1.1 + L.baseZ * 0.4);
        const a = this.orbit * 2 + 0.6;
        targetPos = vadd(mid, [Math.cos(a) * D, H * 0.25 + 8, Math.sin(a) * D * 0.6 + D * 0.5]);
        targetLook = mid; lerp = 1;
        break;
      }
      case 'shop': {
        const mid = [0, H * 0.5, L.baseZ * 0.5];
        const D = Math.max(26, H * 0.95 + L.baseZ * 0.3);
        targetPos = vadd(mid, [D * 0.75, H * 0.12 + 4, D * 0.55]);
        targetLook = vadd(mid, [-D * 0.28, 0, 0]);
        lerp = 2.5;
        break;
      }
      case 'ready': {
        const fwd = [Math.sin(this.heading), 0, Math.cos(this.heading)];
        const side = [fwd[2], 0, -fwd[0]];
        const near = smoothstep(6, 0, -this.runPos[2]);
        targetPos = vadd(vadd(vadd(this.runPos, vmul(fwd, -3.6)), vmul(side, -0.8)), [0, 2.2 + near * 1.2, 0]);
        targetLook = vadd(vadd(this.runPos, vmul(fwd, 6)), [0, 0.6 - near * Math.min(H * 0.4, 8), 0]);
        lerp = 5;
        break;
      }
      case 'falling': case 'stuck': case 'resting': this.updateFallCamera(dt); return;
      case 'results': {
        const c = this.rd.com, o = this.orbit;
        targetPos = vadd(c, [Math.cos(o) * 3.8 + 1.5, 2.4, Math.sin(o) * 3.8 + 1]);
        targetLook = vadd(c, [-1.1, 0, 0]);
        lerp = 2;
        break;
      }
    }
    const k = 1 - Math.exp(-dt * lerp);
    this.camPos = vadd(this.camPos, vmul(vsub(targetPos, this.camPos), k));
    this.camLook = vadd(this.camLook, vmul(vsub(targetLook, this.camLook), Math.min(1, k * 1.8)));
    const ground = L.surfaceY(this.camPos[2]) + 0.8;
    if (this.camPos[1] < ground && Math.abs(this.camPos[0]) < 90) this.camPos[1] = ground;
    this.applyCamera();
  }

  applyCamera() {
    let p = this.camPos, l = this.camLook;
    if (this.shake > 0.001) {
      const rng = this.rng;
      this.shake *= Math.exp(-this.lastDt * 7);
      const j = vmul([rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)], this.shake * 0.3);
      p = vadd(p, j); l = vadd(l, vmul(j, 0.5));
    }
    this.camera.position.set(p[0], p[1], p[2]);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(l[0], l[1], l[2]);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }
  }

  smoothDamp(cur, target, vel, time, dt) {
    const omega = 2 / Math.max(0.0001, time);
    const x = omega * dt;
    const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const out = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const change = cur[i] - target[i];
      const temp = (vel[i] + change * omega) * dt;
      vel[i] = (vel[i] - temp * omega) * e;
      out[i] = target[i] + (change + temp) * e;
    }
    return out;
  }

  /// Chase camera for the fall: orbits the body (drag to turn, pinch/scroll to zoom), leads the motion,
  /// pulls back and widens with speed, and never goes inside the cliff.
  updateFallCamera(dt) {
    const rd = this.rd, c = rd.com, v = rd.comVel, spd = vlen(v);
    if (this.camMode === 1) this.camPitch += (0.45 - this.camPitch) * Math.min(1, dt * 2);
    else if (this.camMode === 2) this.camPitch += (1.25 - this.camPitch) * Math.min(1, dt * 2);
    if (this.phase === 'resting') this.camYaw += dt * 0.35;
    const dist = this.camDist * (1 + Math.min(0.8, spd / 60)) * (this.slowT > 0 ? 0.75 : 1);
    const base = this.heading + this.camYaw;
    const offset = vmul([Math.sin(base) * Math.cos(this.camPitch), Math.sin(this.camPitch), Math.cos(base) * Math.cos(this.camPitch)], dist);
    const lead = spd > 1 ? vmul(v, Math.min(0.25, 6 / Math.max(spd, 1))) : [0, 0, 0];
    const targetLook = vadd(vadd(c, lead), [0, 0.3, 0]);
    let targetPos = vadd(targetLook, offset);
    const L = this.world.level;
    const clearance = 1.6;
    const sy = L.surfaceY(targetPos[2]);
    if (targetPos[1] < sy + clearance) targetPos[1] = sy + clearance;
    let gap = L.surfaceDistance(targetPos), guardN = 0;
    while (gap < clearance && guardN < 6) { targetPos = vadd(targetPos, vmul([0, 0.6, 0.8], clearance - gap + 0.2)); gap = L.surfaceDistance(targetPos); guardN++; }
    let bestT = 1;
    const ray = vsub(targetPos, targetLook), rayLen = vlen(ray);
    const blockers = this.world.camBlockers;
    if (rayLen > 0.5) {
      const dir = vmul(ray, 1 / rayLen);
      for (const cb of blockers) {
        const mid = vmul(vadd(cb.a, cb.b), 0.5);
        const reach = vlen(vsub(cb.b, cb.a)) * 0.5 + cb.r;
        const along = vdot(vsub(mid, targetLook), dir);
        if (along < -reach || along > rayLen + reach) continue;
        if (vlen(vsub(vadd(targetLook, vmul(dir, clampf(along, 0, rayLen))), mid)) > reach + 0.4) continue;
        const ab = vsub(cb.b, cb.a), L2 = vdot(ab, ab);
        for (let k = 1; k <= 12; k++) {
          const t = k / 12;
          const q = vadd(targetLook, vmul(ray, t));
          const u = L2 > 1e-6 ? clampf(vdot(vsub(q, cb.a), ab) / L2, 0, 1) : 0;
          if (vlen(vsub(q, vadd(cb.a, vmul(ab, u)))) < cb.r + 0.35) { bestT = Math.min(bestT, t - 1 / 12); break; }
        }
      }
    }
    if (bestT < 1) targetPos = vadd(targetLook, vmul(ray, Math.max(2.2 / Math.max(rayLen, 0.01), bestT)));
    const tooClose = (p) => {
      for (const cb of blockers) {
        const ab = vsub(cb.b, cb.a), L2 = vdot(ab, ab);
        const u = L2 > 1e-6 ? clampf(vdot(vsub(p, cb.a), ab) / L2, 0, 1) : 0;
        if (vlen(vsub(p, vadd(cb.a, vmul(ab, u)))) < cb.r + 1.2) return true;
      }
      return false;
    };
    let shrink = 0;
    while (tooClose(targetPos) && shrink < 6) { targetPos = vadd(vadd(targetLook, vmul(vsub(targetPos, targetLook), 0.8)), [0, 0.4, 0]); shrink++; bestT = 0; }
    const snappy = this.warp > 2 ? 0.08 : (bestT < 1 ? 0.12 : 0.28);
    this.camPos = this.smoothDamp(this.camPos, targetPos, this.camVel, snappy, dt);
    this.camLook = this.smoothDamp(this.camLook, targetLook, this.lookVel, snappy * 0.5, dt);
    if (vlen(vsub(this.camPos, c)) > 200) { this.camPos = targetPos; this.camLook = targetLook; this.camVel = [0, 0, 0]; this.lookVel = [0, 0, 0]; }
    const fov = 58 + Math.min(16, spd * 0.28) + (this.warp - 1) * 1.2;
    this.fov += (fov - this.fov) * Math.min(1, dt * 3);
    this.applyCamera();
  }

  // ------------------------------------------------------------ HUD state

  hudState() {
    const S = this.save, rd = this.rd, inj = this.inj, touch = this.hud.touch;
    const s = {
      phase: this.phase,
      money: S.money, mapIdx: S.map, heightIdx: S.heightIdx, ownedMaps: S.ownedMaps, ownedHeights: S.ownedHeights, upLevels: S.upLevels,
      cursorCol: this.cursorCol, cursorRow: this.cursorRow, hover: this.hover, musicOn: S.musicOn,
      falls: S.falls, bestFall: S.bestFall, totalBones: S.totalBones,
      runSpeed: this.runSpeed, runMax: this.runMax, toEdge: -this.runPos[2],
      fallCash: this.fallCash, broken: inj.brokenCount, shattered: inj.shatteredCount, hurt: inj.hurtCount,
      speed: vlen(rd.comVel), combo: this.combo, warp: this.warp,
      abilities: abilities.map((a, i) => [!!S.ownedAbilities[i], i === 6 ? Math.ceil(this.fuel / 8 * 100) : this.usesLeft[i]]),
      ownedAbilities: S.ownedAbilities,
      effects: (this.massT > 0 ? 'MEGA MASS  ' : '') + (this.magnetT > 0 ? 'MAGNET  ' : '') + (this.bulletT > 0 ? 'BULLET TIME ×2 CASH' : ''),
      altitude: rd.com[1] - this.world.level.surfaceY(rd.com[2]),
      prompt: '', controls: '',
    };
    switch (this.phase) {
      case 'shop': s.controls = 'ARROWS / CLICK  choose     ⏎  buy or select     SPACE  go     M  music     ESC  title'; break;
      case 'ready':
        s.controls = 'hold W (or mouse)  run     A / D  steer     SPACE  jump at the edge     ESC  shop';
        if (this.runSpeed < 0.2 && this.phaseT > 0.6) s.prompt = touch ? 'Hold RUN to sprint at the cliff!' : 'Hold W to run at the cliff!';
        break;
      case 'falling':
        s.controls = (S.ownedAbilities[6] ? 'hold 7  JETPACK    ' : '') + 'W / S  flip    A / D  roll    SPACE  starfish    SHIFT  tuck    F  fast-forward    drag / scroll  camera    C  camera mode    ESC  give up';
        break;
      case 'stuck': s.prompt = touch ? `STUCK!  WRIGGLE off (${this.wriggles} left)   ·   or FINISH` : `STUCK!  SPACE to wriggle off (${this.wriggles} left)   ·   ⏎ to finish`; break;
      case 'resting': s.prompt = '...'; break;
      case 'results': s.controls = 'SPACE  fall again     ⏎  shop'; break;
      default: break;
    }
    return s;
  }
}

const regionNames = ['Skull', 'Jaw', 'Neck', 'Left Shoulder', 'Right Shoulder', 'Ribcage', 'Spine', 'Pelvis',
  'Left Upper Arm', 'Right Upper Arm', 'Left Forearm', 'Right Forearm', 'Left Hand', 'Right Hand',
  'Left Thigh', 'Right Thigh', 'Left Shin', 'Right Shin', 'Left Foot', 'Right Foot'];
