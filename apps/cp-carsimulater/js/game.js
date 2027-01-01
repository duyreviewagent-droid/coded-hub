// The game (Game.swift): title menu, driving, police, examiner, fires & explosions, replay, cameras, audio mix.
import * as THREE from '../three/three.module.js';
import { clamp, rand } from './util.js';
import { XS } from './road.js';
import { K, KindInfo, Vehicle, DriveInput, Tuning } from './vehicle.js';
import { CarFactory, PAINTS } from './carmodel.js';
import { World } from './world.js';
import { Traffic } from './traffic.js';
import { Effects, Recipes } from './effects.js';
import { skyTexture, todName } from './textures.js';
import { DriveStats, Ranking, drawLicense } from './license.js';
import { Recorder, mixPose } from './replay.js';
import { STATIONS } from './audio.js';

const LS = (() => { try { const k = '__t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch (e) { return null; } })();
export const Save = {
  int(k, def) { const v = LS && LS.getItem('cs.' + k); return v == null ? def : (parseInt(v, 10) || 0); },
  num(k) { const v = LS && LS.getItem('cs.' + k); return v == null ? 0 : (parseFloat(v) || 0); },
  str(k) { return LS ? LS.getItem('cs.' + k) : null; },
  set(k, v) { try { LS && LS.setItem('cs.' + k, String(v)); } catch (e) { /* storage full */ } },
};

export const playerKinds = [K.sedan, K.hatch, K.suv, K.coupe, K.pickup, K.van, K.motorcycle, K.police, K.boxTruck, K.semi];
const DENS = [['Light', 0.5], ['Normal', 1.0], ['Heavy', 1.7]];
const CAM_NAMES = ['CHASE CAM', 'FAR CHASE', 'COCKPIT', 'HOOD CAM'];
const REPLAY_CAMS = ['AUTO', 'CHASE', 'TRACKSIDE', 'HELICOPTER', 'BUMPER', 'ONBOARD'];
const RED = 'rgb(255,77,51)', BLUEISH = 'rgb(128,179,255)';
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const capital = s => s.charAt(0) + s.slice(1).toLowerCase();
const fmt = n => Math.round(n).toLocaleString('en-US');
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const AX = V3(1, 0, 0), AY = V3(0, 1, 0), AZ = V3(0, 0, 1);

export class Game {
  constructor(renderer, hud, audio) {
    this.renderer = renderer; this.hud = hud; this.audio = audio;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.08, 6000);
    this.scene.add(this.camera);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envs = {};
    // settings
    this.kindIdx = Save.int('kind', 0) % playerKinds.length;
    this.colorIdx = Save.int('color', 0) % PAINTS.length;
    this.tod = Math.min(2, Math.max(0, Save.int('tod', 0)));
    this.densityIdx = Math.min(2, Math.max(0, Save.int('density', 1)));
    this.metric = Save.int('metric', 0) === 1;
    this.camMode = Save.int('cam', 0) % 4;
    this.stationIdx = Save.int('station', 0);
    if (this.stationIdx >= STATIONS.length) this.stationIdx = 0;
    this.totalOdo = Save.num('odo');
    let dl = Save.str('dl');
    if (!dl) { dl = `CS-${1000000 + Math.floor(Math.random() * 9000000)}`; Save.set('dl', dl); }
    this.licenseNumber = dl;
    // state
    this.mode = 'title'; this.titleRow = 4; this.pauseSel = 0;
    this.s = 120; this.d = 18.1;
    this.signal = 0; this.hazard = true; this.lights = false;
    this.trip = 0; this.elapsed = 0; this.topSpeed = 0; this.crashes = 0;
    this.saveTimer = 0; this.titleOrbit = 0; this.lookYaw = 0; this.lookPitch = 0;
    this.camYaw = 0; this.camPos = V3(); this.camVel = V3(); this.shake = 0; this.scraping = 0;
    this.merged = false; this.blinkPhase = false; this.hornHeld = false; this.physicsAcc = 0;
    this.overrun = 0; this.prevThrottle = 0; this.sparkCool = 0;
    this.playerBurnT = -1; this.playerExploded = false; this.playerFire = null; this.overT = -1;
    this.pHopY = 0; this.pHopV = 0; this.pRollA = 0; this.pRollV = 0;
    this.stats = new DriveStats(); this.lastLane = -9; this.lastSignalDir = 0; this.lastSignalT = -99; this.nearMissIDs = new Set();
    this.pursuitCop = null; this.pursuitFarT = 0; this.pullOverT = 0; this.crimeCool = 0; this.fastT = 0; this.dispatchT = -1;
    this.pendingCrimes = []; this.pursuitStart = 0;
    this.sirenOn = false; this.prevSpeed = 0; this.gameTime = 0;
    this.rec = new Recorder();
    this.replayT = 0; this.replayPaused = false; this.replaySpeed = 1; this.replayCam = 0; this.replayAutoCam = 0; this.replayCamT = 0;
    this.replayEventIdx = 0; this.replayAnchor = V3(); this.replayAnchorValid = false; this.replayAdded = [];
    this.licenseImage = null;
    this.lastBlink = [false, false];
    this.tireFx = []; this.dustFx = []; this.backfireFx = []; this.engineSmoke = null; this.engineSmokeHeavy = false; this.smokeNode = null;
    this.audio.radio.station = this.stationIdx < 0 ? 0 : this.stationIdx;
    this.buildWorld();
    this.spawnPlayer();
    this.hud.setMode('title');
    this.updateTitle();
  }

  get kind() { return playerKinds[this.kindIdx % playerKinds.length]; }

  envFor(tod) {
    if (!this.envs[tod]) this.envs[tod] = this.pmrem.fromEquirectangular(skyTexture(tod)).texture;
    return this.envs[tod];
  }

  buildWorld() {
    if (this.traffic) this.traffic.clear();
    if (this.fx) this.fx.dispose();
    if (this.world) this.world.dispose();
    if (this.factory) for (const r of this.factory.cache.values()) r.node.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    const night = this.tod === 2;
    this.world = new World(this.scene, this.tod, 7, { quality: this.quality ?? 1 });
    this.factory = new CarFactory(night);
    this.fx = new Effects(this.scene, night, this.quality ?? 1);
    this.fx.setFog(this.scene.fog);
    this.traffic = new Traffic(this.factory, this.world);
    this.traffic.densityScale = DENS[this.densityIdx][1];
    this.traffic.fx = this.fx;
    this.scene.environment = this.envFor(this.tod);
    this.scene.environmentIntensity = this.world.envIntensity;
    this.renderer.toneMappingExposure = [1.0, 1.07, 1.25][this.tod];
    this.s = 120;
    this.world.update(this.s, 40, 400, 1800);
    this.traffic.fill(this.s, [this.s, 18.1]);
  }

  spawnPlayer() {
    if (this.rig) this.rig.node.removeFromParent();
    this.smokeNode = null; this.engineSmoke = null;
    for (const e of [...this.tireFx, ...this.dustFx, ...this.backfireFx]) e.dead = true;
    this.playerBurnT = -1; this.playerExploded = false; this.playerFire = null; this.overT = -1;
    this.pHopY = 0; this.pHopV = 0; this.pRollA = 0; this.pRollV = 0;
    this.stats = new DriveStats(); this.lastLane = -9; this.nearMissIDs = new Set(); this.pursuitCop = null; this.pullOverT = 0;
    this.crimeCool = 0; this.fastT = 0; this.dispatchT = -1; this.pendingCrimes = [];
    this.sirenOn = false; if (this.traffic) this.traffic.playerSiren = false;
    this.rec.clear(); this.gameTime = 0; this.licenseImage = null;
    const kind = this.kind;
    this.rig = this.factory.make(kind, this.colorIdx, true);
    this.car = new Vehicle(this.rig.spec);
    this.s = 120;
    this.d = XS.rightEdge + 1.5 + (KindInfo.isTruck(kind) ? 0.05 : 0);
    const p = this.world.road.point(this.s, this.d), r = this.world.road.at(this.s, {});
    this.car.x = p.x; this.car.z = p.z; this.car.heading = r.heading;
    this.world.root.add(this.rig.node);
    // tyre smoke and dust at the rear wheels, flames at the tailpipes
    this.tireFx = []; this.dustFx = []; this.backfireFx = [];
    const sp = this.rig.spec;
    const rearZ = kind === K.semi ? sp.wb / 2 + 0.65 : sp.wb / 2;
    for (const side of [-1, 1]) {
      for (const [list, make] of [[this.tireFx, Recipes.tireSmoke], [this.dustFx, Recipes.dust]]) {
        const n = new THREE.Group();
        n.position.set(side * sp.track / 2, 0.15, rearZ);
        this.rig.node.add(n);
        list.push(this.fx.attach(n, make()));
      }
      if (!KindInfo.isTruck(kind) && (side > 0 || kind === K.coupe || kind === K.sedan)) {
        const n = new THREE.Group();
        if (KindInfo.isBike(kind)) n.position.set(0.18, 0.5, 0.64); else n.position.set(side * 0.45, sp.clearance + 0.12, sp.zRear + 0.05);
        this.rig.body.add(n);
        this.backfireFx.push(this.fx.attach(n, Recipes.backfire()));
      }
    }
    if (this.rig.interior) this.rig.interior.visible = this.camMode === 2;
    if (this.rig.rider) this.rig.rider.visible = !(this.camMode === 2 && this.mode !== 'title');
    this.signal = 0; this.hazard = true; this.lights = this.tod === 2;
    this.trip = 0; this.elapsed = 0; this.topSpeed = 0; this.crashes = 0; this.merged = false;
    this.car.odometer = 0;
    this.syncPlayer(0);
    this.camYaw = this.car.heading;
    this.camPos.copy(this.rig.node.position).add(V3(0, 3, 8));
    this.camVel.set(0, 0, 0);
    this.headlight = null;
    if (this.tod === 2) {
      const L = new THREE.SpotLight(0xfff5e6, 0, 120, 0.42, 0.65, 1.4);
      L.position.set(0, sp.noseH, sp.zFront - 0.3);
      L.target.position.set(0, sp.noseH - 1.2, sp.zFront - 20);
      this.rig.body.add(L); this.rig.body.add(L.target);
      this.headlight = L;
    }
    this.playerFlashers = null;
  }

  // ---------------- title ----------------
  titleRows() {
    return [['Vehicle', KindInfo.name(this.kind)], ['Paint', PAINTS[this.colorIdx][0]], ['Time of day', capital(todName(this.tod))], ['Traffic', DENS[this.densityIdx][0]]];
  }
  updateTitle() {
    const t = Tuning.make(this.kind);
    const layout = t.diesel ? `diesel I${t.cyl}` : (t.cyl === 4 ? 'I4' : `V${t.cyl}`);
    const drive = ['FWD', 'RWD', 'AWD'][t.drive];
    const info = `${t.hp} hp · ${layout} · ${drive} · ${t.gears.length}-speed · ${fmt(t.mass)} kg · Class ${KindInfo.licenseClass(this.kind)} licence`;
    this.hud.setTitle(this.titleRows(), this.titleRow, info);
  }
  changeRow(row, delta) {
    this.audio.play('click');
    switch (row) {
      case 0: this.kindIdx = (this.kindIdx + delta + playerKinds.length) % playerKinds.length; this.spawnPlayer(); break;
      case 1: this.colorIdx = (this.colorIdx + delta + PAINTS.length) % PAINTS.length; this.spawnPlayer(); break;
      case 2: this.tod = (this.tod + delta + 3) % 3; this.buildWorld(); this.spawnPlayer(); break;
      default:
        this.densityIdx = (this.densityIdx + delta + DENS.length) % DENS.length;
        this.traffic.densityScale = DENS[this.densityIdx][1];
        this.traffic.clear(); this.traffic.fill(this.s, [this.s, this.d]);
    }
    this.saveSettings();
  }
  titleInput(f) {
    if (f.pressed('ArrowUp', 'KeyW')) { this.titleRow = (this.titleRow + 4) % 5; this.audio.play('click'); }
    if (f.pressed('ArrowDown', 'KeyS')) { this.titleRow = (this.titleRow + 1) % 5; this.audio.play('click'); }
    let delta = 0;
    if (f.pressed('ArrowLeft', 'KeyA')) delta = -1;
    if (f.pressed('ArrowRight', 'KeyD')) delta = 1;
    if (delta !== 0 && this.titleRow < 4) this.changeRow(this.titleRow, delta);
    let go = f.pressed('Enter', 'NumpadEnter') || (f.pressed('Space') && this.titleRow === 4);
    for (const a of f.actions) {
      if (a.id === 'drive') go = true;
      if (a.id === 'row') { this.titleRow = a.row; this.changeRow(a.row, a.delta); }
      if (a.id === 'rowsel') { if (this.titleRow !== a.row) this.audio.play('click'); this.titleRow = a.row; }
    }
    if (go) this.startDrive();
    this.updateTitle();
  }
  startDrive() {
    this.mode = 'drive';
    this.hud.setMode('drive');
    this.audio.play('chime', 0.7);
    this.audio.radio.station = this.stationIdx;
    if (this.rig.interior) this.rig.interior.visible = this.camMode === 2;
    if (this.rig.rider) this.rig.rider.visible = this.camMode !== 2;
    this.hud.toast('CAR SIMULATER', "You're parked on the shoulder. Start the engine and merge when it's clear.", '#fff', 4);
    this.saveSettings();
  }
  restart() { this.buildWorld(); this.spawnPlayer(); this.startDrive(); }
  toTitle() {
    this.mode = 'title';
    this.hud.setMode('title');
    this.audio.radio.station = this.stationIdx < 0 ? 0 : this.stationIdx;
    this.buildWorld(); this.spawnPlayer(); this.updateTitle();
  }
  saveSettings() {
    Save.set('kind', this.kindIdx); Save.set('color', this.colorIdx); Save.set('tod', this.tod);
    Save.set('density', this.densityIdx); Save.set('metric', this.metric ? 1 : 0); Save.set('cam', this.camMode);
    Save.set('station', this.stationIdx);
  }
  saveNow() {
    this.saveSettings();
    Save.set('odo', this.totalOdo);
    if (this.trip > Save.num('bestTrip')) Save.set('bestTrip', this.trip);
    if (this.topSpeed > Save.num('topSpeed')) Save.set('topSpeed', this.topSpeed);
  }

  // ---------------- frame ----------------
  frame(dt, f) {
    switch (this.mode) {
      case 'title':
        this.titleInput(f);
        this.simulate(dt, f, false);
        this.titleCamera(dt);
        break;
      case 'drive':
        if (f.pressed('Escape', 'KeyP')) { this.mode = 'pause'; this.pauseSel = 0; this.hud.setMode('pause'); this.hud.setPause(0); this.audioIdle(); break; }
        this.driveKeys(f);
        this.simulate(dt, f, true);
        this.driveCamera(dt, f);
        this.gameTime += dt;
        this.rec.record(this.gameTime, dt, this.world, this.rig, this.car, this.s, this.traffic);
        this.elapsed += dt;
        this.saveTimer += dt;
        if (this.saveTimer > 30) { this.saveTimer = 0; this.saveNow(); this.hud.flashSaved(); }
        if (this.car.damage >= 1 && this.mode === 'drive') this.totaled();
        break;
      case 'pause': {
        if (f.pressed('Escape', 'KeyP')) { this.mode = 'drive'; this.hud.setMode('drive'); break; }
        if (f.pressed('ArrowUp', 'KeyW')) { this.pauseSel = (this.pauseSel + 3) % 4; this.audio.play('click'); }
        if (f.pressed('ArrowDown', 'KeyS')) { this.pauseSel = (this.pauseSel + 1) % 4; this.audio.play('click'); }
        let go = f.pressed('Enter', 'NumpadEnter', 'Space');
        for (const a of f.actions) {
          if (a.id === 'pauseItem') { this.pauseSel = a.index; go = true; }
          if (a.id === 'units') { this.metric = !this.metric; this.saveSettings(); this.audio.play('click'); }
          if (a.id === 'mute') this.toggleMute();
        }
        this.hud.setPause(this.pauseSel);
        if (go) {
          switch (this.pauseSel) {
            case 0: this.mode = 'drive'; this.hud.setMode('drive'); break;
            case 1: this.endDrive(); break;
            case 2: this.restart(); break;
            default: this.saveNow(); this.toTitle();
          }
        }
        // like the Mac app: the engine drops to idle, road and traffic sound carry on under the menu
        this.audioIdle();
        break;
      }
      case 'totaled': {
        const none = this.emptyFrame;
        this.simulate(dt, none, true);
        this.driveCamera(dt, none);
        this.gameTime += dt;
        if (this.overT > 0) {
          this.rec.record(this.gameTime, dt, this.world, this.rig, this.car, this.s, this.traffic);
          this.overT -= dt;
          if (this.overT <= 0) this.showLicense();
        }
        if (this.overT <= 0 && this.licenseImage) {
          const act = id => f.actions.some(a => a.id === id);
          if (f.pressed('Enter', 'NumpadEnter') || act('again')) this.restart();
          else if (f.pressed('Escape') || act('menu')) this.toTitle();
          else if ((f.pressed('KeyR', 'Space') || act('replay')) && this.rec.frames.length > 30) this.startReplay();
        }
        break;
      }
      case 'replay':
        this.replayFrame(dt, f);
        break;
    }
    if (this.world.stars) this.world.stars.position.copy(this.camera.position);
    this.hud.state = this.hudState();
    this.hud.extra.police = this.kind === K.police;
    this.hud.extra.siren = this.sirenOn;
    this.hud.extra.manual = !this.car.auto;
    this.hud.extra.muted = this.audio.muted;
    this.audio.flush();
  }

  toggleMute() { this.audio.setMuted(!this.audio.muted); }

  totaled() {
    this.mode = 'totaled';
    this.audio.play('stall');
    this.car.engineOn = false;
    this.hazard = true;
    this.saveNow();
    this.playerBurnT = 1.6;
    this.audio.play('whoosh', 0.8);
    if (!this.playerFire) {
      this.playerFire = this.fx.fire(this.rig.body, V3(0, this.rig.spec.hoodH - 0.1, this.rig.spec.zFront + 0.8), 0.7);
      this.rec.fireBirth.set(this.playerFire, this.gameTime);
    }
    this.stats.totaled = true;
    if (this.pursuitCop) this.pursuitCop.pursuit = false;
    this.pursuitCop = null;
    this.sirenOn = false; this.traffic.playerSiren = false;
  }
  endDrive() {
    this.mode = 'totaled';
    this.hud.setMode('totaled');
    this.hud.showOver('', '#fff', [], null);
    this.car.engineOn = false;
    this.hazard = true;
    this.playerExploded = false;
    this.overT = 0.01;
    if (this.pursuitCop) this.pursuitCop.pursuit = false;
    this.pursuitCop = null;
    this.sirenOn = false; this.traffic.playerSiren = false;
  }
  finalStats() {
    const st = this.stats.clone();
    st.miles = this.trip / 1609.34; st.seconds = this.elapsed; st.topMph = this.topSpeed * 2.23694; st.crashes = this.crashes;
    return st;
  }
  showLicense() {
    const st = this.finalStats();
    const r = Ranking.grade(st);
    const prevXP = Save.int('xp', 0), xp = prevXP + r.score;
    Save.set('xp', xp);
    const best = Save.int('bestScore', 0);
    if (r.score > best) Save.set('bestScore', r.score);
    const career = Ranking.title(xp, Ranking.careerTitles);
    const ended = st.totaled ? (KindInfo.isBike(this.kind) ? 'WIPED OUT' : 'TOTALED') : 'DRIVE COMPLETE';
    this.licenseImage = drawLicense(st, r, this.kind, this.licenseNumber, career, this.metric, ended);
    const lines = [];
    lines.push(`${r.title}  ·  score ${r.score}${r.score > best ? '  ·  NEW BEST' : ''}  ·  grade ${r.grade}`);
    lines.push(r.notes.length === 0 ? 'Clean drive.' : 'Examiner: ' + r.notes.slice(0, 4).join(' · '));
    const nx = Ranking.next(xp, Ranking.careerTitles);
    lines.push(nx ? `Career: ${career} — ${fmt(xp)} XP (next: ${nx[1]} at ${fmt(nx[0])})` : `Career: ${career} — ${fmt(xp)} XP`);
    const title = st.suspended ? 'LICENSE SUSPENDED' : st.totaled ? ended : 'DRIVE COMPLETE';
    const col = st.totaled || st.suspended ? 'rgb(255,77,51)' : 'rgb(102,255,128)';
    this.hud.showOver(title, col, lines, this.licenseImage);
    this.hud.setMode('totaled');
    this.saveNow();
  }

  driveKeys(f) {
    const car = this.car;
    if (f.pressed('KeyI')) {
      if (car.engineOn) { car.engineOn = false; this.audio.play('key'); car.gear = 1; }
      else if (car.crank <= 0) { car.startEngine(); this.audio.play('key'); }
    }
    if (f.pressed('KeyQ')) this.signal = this.signal === -1 ? 0 : -1;
    if (f.pressed('KeyE')) this.signal = this.signal === 1 ? 0 : 1;
    if (f.pressed('KeyT')) this.hazard = !this.hazard;
    if (f.pressed('KeyL')) this.lights = !this.lights;
    if (f.pressed('KeyC')) {
      this.camMode = (this.camMode + 1) % CAM_NAMES.length;
      if (this.rig.interior) this.rig.interior.visible = this.camMode === 2;
      if (this.rig.rider && !this.playerExploded) this.rig.rider.visible = this.camMode !== 2;
      this.lookYaw = 0; this.lookPitch = 0;
      this.hud.toast(CAM_NAMES[this.camMode], '', '#fff', 0.8);
      this.saveSettings();
    }
    if (f.pressed('KeyR')) {
      this.stationIdx = this.audio.radio.station + 1;
      if (this.stationIdx >= STATIONS.length) this.stationIdx = -1;
      this.audio.radio.station = this.stationIdx;
      this.saveSettings();
    }
    if (f.pressed('KeyM')) {
      car.auto = !car.auto;
      if (car.auto && car.gear === 0) car.gear = 1;
      this.hud.toast(car.auto ? 'AUTOMATIC' : 'MANUAL', car.auto ? '' : (this.hud.touchUI ? 'GEAR + / GEAR − buttons · Z / X keys' : 'Z shift down · X shift up'), '#fff', 1.2);
    }
    if (f.pressed('KeyX')) car.shift(1);
    if (f.pressed('KeyZ')) car.shift(-1);
    if (f.pressed('KeyU')) { this.metric = !this.metric; this.saveSettings(); }
    if (f.pressed('KeyN')) this.toggleMute();
    if (f.pressed('KeyK') && this.kind === K.police) {
      this.sirenOn = !this.sirenOn;
      this.traffic.playerSiren = this.sirenOn;
      if (this.sirenOn) this.audio.play('chirp', 0.6);
    }
    this.hornHeld = f.down('KeyH');
  }

  // ---------------- simulation ----------------
  simulate(dt, f, driving) {
    const car = this.car, world = this.world;
    const inp = new DriveInput();
    if (driving && this.mode === 'drive') {
      inp.throttle = Math.max(f.down('KeyW', 'ArrowUp') ? 1 : 0, f.throttle || 0);
      inp.brake = Math.max(f.down('KeyS', 'ArrowDown') ? 1 : 0, f.brake || 0);
      let st = 0;
      if (f.down('KeyA', 'ArrowLeft')) st -= 1;
      if (f.down('KeyD', 'ArrowRight')) st += 1;
      if (f.steer != null && st === 0) st = f.steer;
      inp.steer = st;
      inp.handbrake = f.down('Space');
    } else if (this.mode === 'totaled') inp.brake = 0.3;
    else if (this.mode === 'title') inp.brake = 1;
    const r0 = world.road.at(this.s, {});
    car.grade = world.road.grade(this.s) * Math.cos(car.heading - r0.heading);
    car.surfaceGrip = Math.abs(this.d) > XS.paveOut ? 0.7 : 1;
    this.physicsAcc += dt;
    const h = 1 / 120;
    let steps = 0, contact = 0;
    while (this.physicsAcc >= h && steps < 8) {
      this.physicsAcc -= h;
      steps++;
      car.step(h, inp);
      const q = world.road.project(car.x, car.z, this.s);
      this.s = q.s; this.d = q.d;
      contact = Math.max(contact, this.barriers());
      this.collideTraffic();
    }
    if (steps >= 8) this.physicsAcc = 0;
    this.scraping += (contact - this.scraping) * Math.min(1, dt * 10);
    const vAlong = car.u * Math.cos(car.heading - world.road.at(this.s, {}).heading);
    this.traffic.update(dt, { s: this.s, d: this.d, v: vAlong, len: car.spec.fullLength }, this.s);
    world.update(this.s, 1, 400, 1800);
    const lpx = car.x - world.ox, lpz = car.z - world.oz;
    if (Math.abs(lpx) > 1000 || Math.abs(lpz) > 1000) {
      const shift = world.rebase(car.x, car.z);
      this.camPos.add(shift);
      this.replayAnchor.add(shift);
      this.fx.shift(shift);
    }
    this.traffic.syncNodes(dt, this.tod === 2);
    this.syncPlayer(dt);
    this.updateEffects(dt);
    if (driving && this.mode === 'drive') { this.updatePolice(dt); this.updateStats(dt); }
    if (driving) {
      this.trip = car.odometer;
      this.totalOdo += Math.abs(car.u) * dt;
      this.topSpeed = Math.max(this.topSpeed, car.speed);
      if (!this.merged && this.d < XS.rightEdge - 1 && car.speed > 20) {
        this.merged = true;
        this.hud.toast("YOU'RE ON THE FREEWAY", 'Keep right except to pass · speed limit 65 mph', '#fff', 3.5);
      }
    }
    // shadows only for cars near the player
    const pp = this.rig.node.position;
    for (const c of this.traffic.cars) {
      const near = Math.abs(c.s - this.s) < 70;
      if (c.shadowOn !== near) { c.shadowOn = near; for (const m of c.rig.body.children) if (m.isMesh) m.castShadow = near; }
    }
    this.world.updateSun(pp);
    this.audioUpdate(dt, driving);
  }

  barriers() {
    const car = this.car, r = this.world.road.at(this.s, {});
    const rrx = Math.cos(r.heading), rrz = Math.sin(r.heading);
    let scrape = 0;
    for (const c of car.corners()) {
      const dc = this.d + c.x * rrx + c.y * rrz;
      let nx = 0, nz = 0, pen = 0, has = false;
      if (dc > XS.rail - 0.05) { nx = -rrx; nz = -rrz; pen = dc - (XS.rail - 0.05); has = true; }
      if (dc < XS.barrierHalf + 0.04) { nx = rrx; nz = rrz; pen = XS.barrierHalf + 0.04 - dc; has = true; }
      if (!has) continue;
      car.x += nx * pen; car.z += nz * pen;
      this.d += (nx * rrx + nz * rrz) * pen;
      const vBefore = (car.vx - c.y * car.yawRate) * nx + (car.vy + c.x * car.yawRate) * nz;
      const j = car.impulse(c.x, c.y, nx, nz, 0, 0, 0, 0.15, 0.25);
      const hitSpeed = -vBefore;
      if (hitSpeed > 2.2) {
        const side = (nx * rrx + nz * rrz) > 0 ? -1 : 1;
        const nm = hitSpeed > 7 ? 'crash' : 'bump', vol = Math.min(1.2, hitSpeed / 14 + 0.2);
        this.audio.play(nm, vol, side * 0.6);
        car.damage += Math.max(0, hitSpeed - 3) * 0.028 * (KindInfo.isTruck(this.kind) ? 0.4 : KindInfo.isBike(this.kind) ? 2.4 : 1);
        this.rec.log({ type: 'sound', name: nm, volume: vol }, this.gameTime);
        this.shake = Math.max(this.shake, Math.min(1, hitSpeed / 12));
        car.bump = Math.max(car.bump, Math.min(1, hitSpeed / 10));
        this.audio.road.kick(Math.min(1, hitSpeed / 10));
        if (hitSpeed > 6) this.crashes++;
      }
      if (j > 0 || pen > 0) {
        scrape = Math.max(scrape, Math.min(1, car.speed / 20));
        if (car.speed > 4 && this.sparkCool <= 0) {
          this.sparkCool = 0.04;
          const wp = this.rig.node.position.clone().add(V3(c.x, 0.45, c.y));
          const sd = V3(car.vx + nx * 3, 0, car.vy + nz * 3).normalize();
          const cnt = Math.min(60, 10 + car.speed * 1.5);
          this.fx.sparks(wp, sd, cnt, 4 + car.speed * 0.35);
          this.rec.log({ type: 'sparks', x: wp.x + this.world.ox, y: wp.y, z: wp.z + this.world.oz, dx: sd.x, dz: sd.z, count: cnt }, this.gameTime);
        }
      }
      if (hitSpeed > 5) {
        const ip = this.rig.node.position.clone().add(V3(c.x, 0.5, c.y));
        this.fx.impact(ip, V3(nx, 0.2, nz), hitSpeed, this.rig.paint);
        this.rec.log({ type: 'impact', x: ip.x + this.world.ox, y: ip.y, z: ip.z + this.world.oz, nx, nz, strength: hitSpeed }, this.gameTime);
      }
    }
    return scrape;
  }

  aiBox(c) {
    const road = this.world.road, rd = road.at(c.s, {}), p = road.point(c.s, c.d, {});
    let h = rd.heading + (c.dir < 0 ? Math.PI : 0) + c.yaw;
    if (c.laneT >= 0 && !c.crashed && c.signalT <= 0) {
      const dd = (XS.laneCenter(c.toLane) - XS.laneCenter(c.lane)) * 6 * c.laneT * (1 - c.laneT) / c.laneDur;
      h += Math.atan2(dd, Math.max(c.v, 1));
    }
    const f = { x: Math.sin(h), y: -Math.cos(h) }, r = { x: Math.cos(h), y: Math.sin(h) };
    const rdr = { x: Math.cos(rd.heading), y: Math.sin(rd.heading) }, rdf = { x: Math.sin(rd.heading), y: -Math.cos(rd.heading) };
    const vel = { x: rdf.x * c.v * c.dir + rdr.x * c.vd, y: rdf.y * c.v * c.dir + rdr.y * c.vd };
    return { center: { x: p.x - this.car.x, y: p.z - this.car.z }, f, r, hw: c.width / 2, hl: c.length / 2, vel, rdr, rdf };
  }

  collideTraffic() {
    const car = this.car, kind = this.kind;
    const pl = car.spec.fullLength;
    const pf = { x: car.fx, y: car.fz }, pr = { x: car.rx, y: car.rz };
    const pc = { x: -pf.x * car.spec.boxCenterZ, y: -pf.y * car.spec.boxCenterZ };
    const phw = car.spec.fullWidth / 2, phl = pl / 2;
    const dot = (a, b) => a.x * b.x + a.y * b.y;
    for (const c of this.traffic.cars) {
      if (c.dir <= 0) continue;
      if (Math.abs(c.s - this.s) > (c.length + pl) / 2 + 6 || Math.abs(c.d - this.d) > 5) continue;
      const b = this.aiBox(c);
      const axes = [pf, pr, b.f, b.r];
      let minPen = 1e9, nrm = { x: 0, y: 0 }, separated = false;
      const delta = { x: pc.x - b.center.x, y: pc.y - b.center.y };
      for (const ax of axes) {
        const ra = phw * Math.abs(dot(pr, ax)) + phl * Math.abs(dot(pf, ax));
        const rb = b.hw * Math.abs(dot(b.r, ax)) + b.hl * Math.abs(dot(b.f, ax));
        const dist = dot(delta, ax);
        const pen = ra + rb - Math.abs(dist);
        if (pen <= 0) { separated = true; break; }
        if (pen < minPen) { minPen = pen; nrm = dist < 0 ? { x: -ax.x, y: -ax.y } : { x: ax.x, y: ax.y }; }
      }
      if (separated) continue;
      let best = { x: pc.x - nrm.x * phw, y: pc.y - nrm.y * phw }, bestDepth = -1e9;
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const pcn = { x: pc.x + pr.x * sx * phw + pf.x * sz * phl, y: pc.y + pr.y * sx * phw + pf.y * sz * phl };
        const depth = -dot({ x: pcn.x - b.center.x, y: pcn.y - b.center.y }, nrm);
        if (depth > bestDepth) { bestDepth = depth; best = pcn; }
        const acn = { x: b.center.x + b.r.x * sx * b.hw + b.f.x * sz * b.hl, y: b.center.y + b.r.y * sx * b.hw + b.f.y * sz * b.hl };
        const depthA = dot({ x: acn.x - pc.x, y: acn.y - pc.y }, nrm);
        if (depthA > bestDepth) { bestDepth = depthA; best = acn; }
      }
      const aiMass = c.kind === K.semi ? 16000 : c.kind === K.boxTruck ? 8000 : (c.kind === K.suv || c.kind === K.pickup) ? 2200 : 1600;
      const push = minPen, wPlayer = aiMass / (aiMass + car.t.mass);
      car.x += nrm.x * push * wPlayer; car.z += nrm.y * push * wPlayer;
      c.d -= dot(nrm, b.rdr) * push * (1 - wPlayer);
      const rel = (car.vx - best.y * car.yawRate - b.vel.x) * nrm.x + (car.vy + best.x * car.yawRate - b.vel.y) * nrm.y;
      const j = car.impulse(best.x, best.y, nrm.x, nrm.y, b.vel.x, b.vel.y, 1 / aiMass, 0.25, 0.35);
      if (j <= 0) continue;
      const dv = { x: -nrm.x * j / aiMass, y: -nrm.y * j / aiMass };
      c.v = Math.max(0, c.v + dot(dv, b.rdf));
      c.vd += dot(dv, b.rdr);
      const arm = { x: best.x - b.center.x, y: best.y - b.center.y };
      const aiI = aiMass * c.length * c.length / 12;
      c.yawV += (arm.x * (-nrm.y * j) - arm.y * (-nrm.x * j)) / aiI;
      const hit = -rel;
      if (hit > 1.2 && c.hitCool <= 0) {
        c.hitCool = 0.4;
        const pan = clamp(dot(best, pr) / 2, -1, 1);
        const nm = hit > 6 ? 'crash' : 'bump', vol = Math.min(1.3, hit / 12 + 0.25);
        this.audio.play(nm, vol, pan);
        car.damage += Math.max(0, hit - 2.5) * 0.03 * (KindInfo.isTruck(kind) ? 0.35 : KindInfo.isBike(kind) ? 2.6 : 1) * Math.min(2, aiMass / 1600);
        this.rec.log({ type: 'sound', name: nm, volume: vol }, this.gameTime);
        if (hit > 4) this.reportCrime(c.isPolice ? "Assaulting an officer's vehicle" : 'Reckless driving — collision', c.isPolice ? 2000 : 750, c.isPolice ? 8 : 4, c.isPolice && !c.crashed ? c : null);
        this.shake = Math.max(this.shake, Math.min(1, hit / 10));
        this.audio.road.kick(Math.min(1, hit / 8));
        if (hit > 4) this.crashes++;
        if (hit > 3.5 || Math.abs(c.yawV) > 0.3) { c.crashed = true; c.laneT = -1; c.signal = 0; }
        const wp = this.rig.node.position.clone().add(V3(best.x, 0.55, best.y));
        this.fx.impact(wp, V3(nrm.x, 0.1, nrm.y), hit, c.rig.paint);
        this.rec.log({ type: 'impact', x: wp.x + this.world.ox, y: wp.y, z: wp.z + this.world.oz, nx: nrm.x, nz: nrm.y, strength: hit }, this.gameTime);
        if (hit > 7) this.fx.impact(wp, V3(-nrm.x, 0.1, -nrm.y), hit * 0.7, this.rig.paint);
        if (!c.exploded) {
          if (hit > 15) c.burnT = 0.05;
          else if (hit > 9 && c.burnT < 0) { c.burnT = rand(2.5, 5); this.igniteAI(c); }
        }
        if (hit > 5) { c.hopV = Math.max(c.hopV, Math.min(3.5, hit * 0.18) * (KindInfo.isTruck(c.kind) ? 0.2 : 1)); c.rollV += rand(-1, 1) * (hit > 12 && !KindInfo.isTruck(c.kind) ? 3 : 0.4); }
        if (!c.crashed && c.honkCool <= 0) { this.traffic.honks.push([c, KindInfo.isTruck(c.kind)]); c.honkCool = 5; }
      }
    }
  }

  // ---------------- police ----------------
  reportCrime(why, fine, points, cop) {
    if (this.kind === K.police || this.mode !== 'drive') return;
    if (this.crimeCool > 0 && this.pursuitCop) return;
    this.crimeCool = 4;
    if (!this.pendingCrimes.some(p => p[0] === why)) this.pendingCrimes.push([why, fine, points]);
    if (this.pursuitCop) return;
    let witness = cop;
    if (!witness) {
      let bd = 1e9;
      for (const c of this.traffic.cars) if (c.isPolice && c.dir > 0 && !c.crashed && Math.abs(c.s - this.s) < 450 && Math.abs(c.s - this.s) < bd) { bd = Math.abs(c.s - this.s); witness = c; }
    }
    if (witness) this.startPursuit(witness);
    else if (this.dispatchT < 0) { this.dispatchT = 7; this.hud.toast('SOMEONE CALLED 911', 'A patrol car is on the way', BLUEISH, 2.5); }
  }
  startPursuit(cop) {
    cop.pursuit = true;
    this.pursuitCop = cop;
    this.pursuitStart = this.gameTime;
    this.pursuitFarT = 0; this.pullOverT = 0;
    this.audio.play('chirp', Math.min(1, 60 / (cop.rig.node.position.distanceTo(this.camera.position) + 20)));
    this.hud.toast('🚨 POLICE', 'Pull over onto the shoulder and stop — or try to lose them', 'rgb(255,77,64)', 3);
  }
  endPursuit() {
    if (this.pursuitCop) { this.pursuitCop.pursuit = false; this.pursuitCop.desired = Traffic.laneSpeed[this.pursuitCop.lane]; }
    this.pursuitCop = null;
    this.dispatchT = -1;
  }
  busted() {
    let fine = this.pendingCrimes.reduce((a, p) => a + p[1], 0), pts = this.pendingCrimes.reduce((a, p) => a + p[2], 0);
    let why = this.pendingCrimes.map(p => p[0]);
    if (this.gameTime - this.pursuitStart > 25) { fine += 1500; pts += 4; why.push('Failure to stop for police'); }
    if (!why.length) { why = ['Speeding']; fine = 285; pts = 3; }
    this.stats.tickets++; this.stats.fines += fine; this.stats.points += pts;
    this.pendingCrimes = [];
    this.endPursuit();
    this.audio.play('chime', 0.5);
    if (this.stats.points >= 12) {
      this.stats.suspended = true;
      this.hud.toast('LICENSE SUSPENDED', `${this.stats.points} points on your license`, 'rgb(255,77,51)', 3);
      this.endDrive();
    } else {
      this.hud.toast(`TICKET: $${fmt(fine)} · ${pts} POINTS`, why.slice(0, 2).join(' · ') + `  (license points ${this.stats.points}/12)`, 'rgb(255,217,77)', 4.5);
    }
  }
  evaded(msg) {
    this.stats.evaded++;
    this.pendingCrimes = [];
    this.endPursuit();
    this.hud.toast('YOU LOST THE POLICE', msg, 'rgb(128,191,255)', 3);
  }
  updatePolice(dt) {
    this.crimeCool -= dt;
    const mph = this.car.speed * 2.23694;
    if (mph > 85 && !this.pursuitCop) {
      const cop = this.traffic.cars.find(c => c.isPolice && c.dir > 0 && !c.crashed && Math.abs(c.s - this.s) < 220);
      if (cop) this.reportCrime(`Speeding — ${Math.floor(mph)} in a 65`, mph > 100 ? 800 : 285, mph > 100 ? 6 : 3, cop);
    }
    if (mph > 100) { this.fastT += dt; if (this.fastT > 12) { this.fastT = 0; this.reportCrime(`Excessive speed — ${Math.floor(mph)} mph`, 800, 6, null); } }
    else this.fastT = Math.max(0, this.fastT - dt);
    if (this.dispatchT > 0) {
      this.dispatchT -= dt;
      if (this.dispatchT <= 0 && !this.pursuitCop && this.pendingCrimes.length) this.startPursuit(this.traffic.dispatchCop(this.s, this.car.speed));
    }
    const cop = this.pursuitCop;
    if (!cop) return;
    if (cop.crashed || !this.traffic.cars.includes(cop)) { this.evaded('The pursuing cruiser is out of action'); return; }
    const dist = Math.abs(cop.s - this.s);
    if (dist > 550) { this.pursuitFarT += dt; if (this.pursuitFarT > 5) { this.evaded("They're too far behind"); return; } } else this.pursuitFarT = 0;
    const gap = this.s - cop.s;
    if (Math.abs(gap) < 55 && this.car.speed < 1.5) { this.pullOverT += dt; if (this.pullOverT > 2.5) this.busted(); }
    else this.pullOverT = Math.max(0, this.pullOverT - dt * 0.5);
  }

  // ---------------- examiner ----------------
  updateStats(dt) {
    const st = this.stats;
    if (this.signal !== 0) { this.lastSignalDir = this.signal; this.lastSignalT = this.gameTime; }
    const lane = XS.lane(this.d);
    if (this.merged && lane >= 0 && lane < XS.lanes && this.lastLane >= 0 && this.lastLane < XS.lanes && lane !== this.lastLane) {
      const dir = lane > this.lastLane ? 1 : -1;
      st.laneChanges++;
      if (this.lastSignalDir === dir && this.gameTime - this.lastSignalT < 3.5) st.signaled++;
      if (this.signal === dir) this.signal = 0;
    }
    this.lastLane = lane;
    if (this.car.speed > 33.5) st.speedingTime += dt;
    if (this.merged && (lane < 0 || lane >= XS.lanes) && this.car.speed > 5) st.shoulderTime += dt;
    const pl = this.car.spec.fullLength, pw = this.car.spec.fullWidth;
    for (const c of this.traffic.cars) {
      if (c.dir <= 0 || c.crashed || this.nearMissIDs.has(c.id)) continue;
      const ds = Math.abs(c.s - this.s);
      if (ds > (c.length + pl) / 2 + 0.3) continue;
      const gapLat = Math.abs(c.d - this.d) - (c.width + pw) / 2;
      if (gapLat > 0 && gapLat < 0.45 && Math.abs(this.car.u - c.v) > 4) {
        this.nearMissIDs.add(c.id);
        st.nearMisses++;
        this.hud.toast('CLOSE CALL', '', 'rgb(255,204,77)', 0.9);
      }
    }
  }

  // ---------------- replay ----------------
  startReplay() {
    this.mode = 'replay';
    this.hud.setMode('replay');
    this.replayT = this.rec.start; this.replayPaused = false; this.replaySpeed = 1; this.replayAutoCam = 1; this.replayCamT = 0;
    this.replayEventIdx = 0; this.replayAnchorValid = false;
    this.fx.clearTransient();
    this.replayAdded = [];
    for (const r of this.rec.rigs.values()) if (!r.node.parent) { this.world.root.add(r.node); this.replayAdded.push(r.node); }
    if (this.rig.rider) this.rig.rider.visible = true;
  }
  exitReplay() {
    for (const n of this.replayAdded) n.removeFromParent();
    this.replayAdded = [];
    const live = new Set(this.traffic.cars.map(c => c.rig.node));
    for (const r of this.rec.rigs.values()) if (!live.has(r.node)) r.node.removeFromParent();
    for (const f of this.fx.fires) { f.node.visible = true; f.hidden = false; }
    for (const c of this.traffic.cars) c.rig.node.visible = true;
    this.mode = 'totaled';
    this.hud.setMode('totaled');
  }
  replayFrame(dt, f) {
    const rec = this.rec;
    const act = id => f.actions.some(a => a.id === id);
    if (f.pressed('Escape', 'Enter', 'NumpadEnter') || act('rp_exit')) { this.exitReplay(); return; }
    if (f.pressed('Space') || act('rp_pause')) this.replayPaused = !this.replayPaused;
    let seeked = false;
    if (f.pressed('ArrowLeft') || act('rp_back')) { this.replayT = Math.max(rec.start, this.replayT - 5); seeked = true; }
    if (f.pressed('ArrowRight') || act('rp_fwd')) { this.replayT = Math.min(rec.end, this.replayT + 5); seeked = true; }
    if (f.pressed('ArrowUp') || act('rp_fast')) this.replaySpeed = Math.min(2, this.replaySpeed * 2);
    if (f.pressed('ArrowDown') || act('rp_slow')) this.replaySpeed = Math.max(0.125, this.replaySpeed / 2);
    if (f.pressed('KeyC') || act('rp_cam')) { this.replayCam = (this.replayCam + 1) % REPLAY_CAMS.length; this.replayAnchorValid = false; }
    if (f.pressed('Tab', 'KeyN') || act('rp_clip')) {
      const clips = rec.clipTimes;
      const next = clips.find(t => t - 2.5 > this.replayT + 0.5) ?? clips[0];
      if (next != null) { this.replayT = Math.max(rec.start, next - 2.5); seeked = true; }
    }
    for (const a of f.actions) if (a.id === 'seekbar') { this.replayT = rec.start + clamp(a.u, 0, 1) * (rec.end - rec.start); seeked = true; }
    if (!this.replayPaused) this.replayT += dt * this.replaySpeed;
    if (this.replayT >= rec.end) { this.replayT = rec.start; seeked = true; this.fx.clearTransient(); }
    if (seeked) {
      const i = rec.events.findIndex(e => e.t >= this.replayT);
      this.replayEventIdx = i < 0 ? rec.events.length : i;
      this.replayAnchorValid = false;
    }
    const smp = rec.sample(this.replayT);
    if (!smp) { this.exitReplay(); return; }
    const [a, b, u] = smp;
    this.world.update(a.s, 4, 500, 900);
    const apply = (r, p) => {
      this.world.local(p.x, p.y, p.z, r.node.position);
      r.node.quaternion.copy(p.q);
      r.body.quaternion.copy(p.bq);
      r.body.position.y = p.bp || 0;
      for (const w of r.wheels) { w.spin.rotation.x = p.spin; if (w.front) w.pivot.rotation.y = -p.steer; }
    };
    const pp = mixPose(a.player, b.player, u);
    apply(this.rig, pp);
    for (const [id, r] of rec.rigs) {
      const pa = a.cars.get(id);
      if (pa) { apply(r, mixPose(pa, b.cars.get(id) || pa, u)); if (!r.node.visible) r.node.visible = true; }
      else if (r.node.visible) r.node.visible = false;
    }
    for (const fr of this.fx.fires) { const born = rec.fireBirth.get(fr); if (born != null) fr.hidden = born > this.replayT; }
    while (this.replayEventIdx < rec.events.length && rec.events[this.replayEventIdx].t <= this.replayT) {
      const e = rec.events[this.replayEventIdx].e;
      this.replayEventIdx++;
      if (seeked || this.replayPaused) continue;
      const W = this.world;
      switch (e.type) {
        case 'explosion': this.fx.explosion(W.local(e.x, e.y, e.z), e.ground, e.scale, e.paint); this.shake = 1; break;
        case 'impact': this.fx.impact(W.local(e.x, e.y, e.z), V3(e.nx, 0.1, e.nz), e.strength, null); break;
        case 'sparks': this.fx.sparks(W.local(e.x, e.y, e.z), V3(e.dx, 0.3, e.dz), e.count); break;
        case 'sound': this.audio.play(e.name, e.volume, 0, 0.04, this.replaySpeed < 1 ? 0.7 : 1); break;
      }
    }
    this.fx.update(this.replayPaused ? 0 : dt * this.replaySpeed, this.camera.position, p => this.groundAt(p));
    const spd = a.speed + (b.speed - a.speed) * u;
    const m = this.audio.motor;
    m.rpm = a.rpm; m.load = a.throttle; m.on = a.rpm > 100 && !this.replayPaused; m.crank = false;
    const rd = this.audio.road;
    rd.speed = this.replayPaused ? 0 : spd; rd.skid = a.skid; rd.rumble = 0; rd.scrape = 0; rd.horn = false; rd.siren = 0;
    for (let i = 0; i < 6; i++) this.audio.traffic.set(i, 0, 0, 1, false, 0);
    this.replayCamera(dt, pp, spd);
    const span = Math.max(1, rec.end - rec.start);
    this.hud.setReplay({
      progress: (this.replayT - rec.start) / span, clips: rec.clipTimes.map(t => (t - rec.start) / span), paused: this.replayPaused, speed: this.replaySpeed,
      cam: this.replayCam === 0 ? 'AUTO · ' + REPLAY_CAMS[this.replayAutoCam] : REPLAY_CAMS[this.replayCam],
      speedText: this.metric ? `${Math.floor(spd * 3.6)} km/h` : `${Math.floor(spd * 2.23694)} mph`,
    });
  }
  replayCamera(dt, pose, speed) {
    const P = this.world.local(pose.x, pose.y, pose.z);
    const fwd = V3(0, 0, -1).applyQuaternion(pose.q), right = V3(1, 0, 0).applyQuaternion(pose.q);
    const flatF = V3(fwd.x + 0.0001, 0, fwd.z).normalize();
    let cam = this.replayCam;
    const rec = this.rec;
    if (cam === 0) {
      this.replayCamT += dt * this.replaySpeed;
      const soon = rec.events.some(e => e.e.type === 'explosion' && e.t > this.replayT && e.t - this.replayT < 1.2);
      if (soon && this.replayAutoCam !== 2 && this.replayAutoCam !== 3) { this.replayAutoCam = 2; this.replayCamT = 0; this.replayAnchorValid = false; }
      if (this.replayCamT > 4.5) {
        this.replayCamT = 0;
        const order = [1, 2, 3, 4, 2, 5];
        const i = order.indexOf(this.replayAutoCam);
        this.replayAutoCam = order[(i < 0 ? 0 : i + 1) % order.length];
        this.replayAnchorValid = false;
      }
      cam = this.replayAutoCam;
    }
    const spec = this.rig.spec;
    const centre = P.clone().addScaledVector(flatF, -spec.boxCenterZ).add(V3(0, 0.8, 0));
    let pos, look = centre.clone(), fov = 55;
    switch (cam) {
      case 2: {
        const along = centre.clone().sub(this.replayAnchor).dot(flatF);
        if (!this.replayAnchorValid || along > 35) {
          const q = this.world.road.project(pose.x, pose.z, this.s);
          const side = Math.random() < 0.5 ? 1 : -1;
          const ahead = Math.max(40, speed * 2.2);
          const pt = this.world.road.point(q.s + ahead, side > 0 ? XS.rail + 3 : q.d - 4, {});
          this.world.local(pt.x, pt.y + 1.8, pt.z, this.replayAnchor);
          this.replayAnchorValid = true;
        }
        pos = this.replayAnchor.clone();
        const dist = pos.distanceTo(centre);
        fov = clamp(2 * Math.atan(9 / Math.max(dist, 1)) * 180 / Math.PI, 9, 60);
        break;
      }
      case 3: {
        const an = this.replayT * 0.15;
        const rf = V3(right.x, 0, right.z).normalize();
        pos = centre.clone().addScaledVector(flatF, Math.cos(an) * 28).addScaledVector(rf, Math.sin(an) * 28).add(V3(0, 26, 0));
        fov = 38;
        break;
      }
      case 4:
        pos = P.clone().addScaledVector(fwd, -spec.zFront + 0.2).add(V3(0, 0.45, 0)).addScaledVector(right, 0.5);
        look = pos.clone().addScaledVector(fwd, 20).add(V3(0, 0.3, 0));
        fov = 70;
        break;
      case 5: {
        this.rig.node.updateMatrixWorld(true);
        pos = this.rig.body.localToWorld(this.rig.eye.clone());
        const dir = V3(0, -0.05, -1).transformDirection(this.rig.body.matrixWorld);
        look = pos.clone().add(dir);
        fov = 68;
        break;
      }
      default:
        pos = centre.clone().addScaledVector(flatF, -(6 + spec.fullLength * 0.6)).add(V3(0, 2.2, 0));
        look = centre.clone().addScaledVector(flatF, 4);
        fov = 58;
    }
    if (this.shake > 0.01) pos.add(V3(rand(-1, 1), rand(-1, 1), 0).multiplyScalar(this.shake * 0.25));
    this.shake *= Math.max(0, 1 - dt * 3);
    this.setCam(pos, look, fov);
  }
  setCam(pos, look, fov) {
    const c = this.camera;
    c.position.copy(pos);
    c.up.set(0, 1, 0);
    c.lookAt(look);
    if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); }
  }

  // ---------------- fire & explosions ----------------
  igniteAI(c) {
    if (c.onFire) return;
    c.onFire = true;
    const sp = c.rig.spec, truck = KindInfo.isTruck(sp.kind);
    const fr = this.fx.fire(c.rig.body, V3(0, truck ? sp.noseH : sp.hoodH - 0.1, sp.zFront + (truck ? 1.2 : 0.8)), truck ? 1.0 : 0.65);
    this.rec.fireBirth.set(fr, this.gameTime);
    const dist = c.rig.node.position.distanceTo(this.camera.position);
    this.audio.play('whoosh', Math.min(1, 20 / (dist + 8)));
  }
  blastScale(k) { return k === K.semi ? 2.2 : k === K.boxTruck ? 1.6 : (k === K.pickup || k === K.suv) ? 1.15 : 1; }
  explodeAI(c) {
    c.exploded = true; c.crashed = true; c.burnT = -1;
    const k = this.blastScale(c.kind);
    const center = c.rig.node.position.clone().add(V3(0, 1, 0));
    const rd = this.world.road.at(c.s, {});
    const fwd = V3(Math.sin(rd.heading), 0, -Math.cos(rd.heading)).multiplyScalar(c.dir);
    const cv = fwd.clone().multiplyScalar(c.v);
    const bodyCenter = center.clone().addScaledVector(fwd, -c.rig.spec.boxCenterZ * 0.6);
    const gy = this.world.pos(c.s, c.d).y;
    this.fx.explosion(bodyCenter, gy, k, c.rig.paint, cv);
    this.rec.log({ type: 'explosion', x: bodyCenter.x + this.world.ox, y: bodyCenter.y, z: bodyCenter.z + this.world.oz, ground: gy, scale: k, paint: c.rig.paint }, this.gameTime);
    this.fx.char(c.rig);
    if (this.mode === 'drive' || this.mode === 'totaled') {
      this.stats.destroyed++;
      this.reportCrime('Causing an explosion on the interstate', 5000, 10, null);
    }
    c.onFire = true;
    const fr = this.fx.fire(c.rig.body, V3(0, 0.9, c.rig.spec.boxCenterZ * 0.4), k * 0.9);
    this.rec.fireBirth.set(fr, this.gameTime);
    c.v *= 0.3;
    c.hopV = KindInfo.isTruck(c.kind) ? 1.5 : 5.5;
    c.rollV = KindInfo.isTruck(c.kind) ? 0 : rand(-5, 5);
    c.yawV += rand(-1.5, 1.5);
    this.boomSound(bodyCenter, k);
    this.blast(bodyCenter, k, c);
  }
  explodePlayer() {
    const car = this.car, kind = this.kind;
    this.playerExploded = true;
    this.playerBurnT = -1;
    const p = this.rig.node.position.clone().add(V3(0, 1, 0)).addScaledVector(V3(car.fx, 0, car.fz), -car.spec.boxCenterZ);
    const k = this.blastScale(kind);
    this.fx.explosion(p, this.rig.node.position.y, k, this.rig.paint, V3(car.vx, 0, car.vy));
    this.rec.log({ type: 'explosion', x: p.x + this.world.ox, y: p.y, z: p.z + this.world.oz, ground: this.rig.node.position.y, scale: k, paint: this.rig.paint }, this.gameTime);
    if (KindInfo.isBike(kind) && this.rig.rider) {
      this.rig.rider.visible = true;
      const fwd = V3(car.fx, 0, car.fz);
      this.fx.adopt(this.rig.rider, this.rig.node.position.clone().add(V3(0, 1.1, 0)), fwd.multiplyScalar(Math.max(4, car.speed * 0.6)).add(V3(rand(-2, 2), 6, rand(-2, 2))));
    }
    this.fx.char(this.rig);
    if (this.headlight) this.headlight.intensity = 0;
    if (this.engineSmoke) { this.engineSmoke.dead = true; this.engineSmoke = null; }
    if (this.smokeNode) { this.smokeNode.removeFromParent(); this.smokeNode = null; }
    const fr = this.fx.fire(this.rig.body, V3(0, 0.9, car.spec.boxCenterZ * 0.5), k * 0.9);
    this.rec.fireBirth.set(fr, this.gameTime);
    this.pHopV = KindInfo.isTruck(kind) ? 1.5 : 5.5;
    this.pRollV = KindInfo.isTruck(kind) ? 0 : rand(-4, 4);
    car.yawRate += rand(-1.5, 1.5);
    this.boomSound(p, k);
    this.blast(p, k, null);
    this.shake = 1;
    this.overT = 2.6;
  }
  boomSound(p, k) {
    const cam = this.camera;
    const dist = p.distanceTo(cam.position);
    const rightV = V3(1, 0, 0).applyQuaternion(cam.quaternion);
    const pan = clamp(p.clone().sub(cam.position).normalize().dot(rightV), -1, 1) * 0.7;
    const vol = Math.min(1.4, 60 * k / (dist + 25));
    this.audio.play('boom', vol, pan, 0.08, k > 1.5 ? 0.8 : 1);
    this.rec.log({ type: 'sound', name: 'boom', volume: vol }, this.gameTime);
    this.shake = Math.max(this.shake, clamp(30 * k / (dist + 10), 0, 1));
  }
  blast(p, k, source) {
    const R = 16 * k, car = this.car, kind = this.kind;
    if (source || !this.playerExploded) {
      const pp = this.rig.node.position;
      const dist = Math.hypot(pp.x - p.x, pp.z - p.z);
      if (dist < R) {
        const f = 1 - dist / R;
        const dl = Math.hypot(pp.x - p.x + 0.001, pp.z - p.z) || 1;
        const dx = (pp.x - p.x + 0.001) / dl, dz = (pp.z - p.z) / dl;
        const massK = KindInfo.isTruck(kind) ? 0.12 : 1;
        car.vx += dx * f * 12 * k * massK; car.vy += dz * f * 12 * k * massK;
        car.yawRate += rand(-1, 1) * f * 2 * massK;
        car.damage += f * f * 0.9 * k;
        this.pHopV = Math.max(this.pHopV, f * 4 * k * massK);
        if (f > 0.6 && !KindInfo.isTruck(kind)) this.pRollV += rand(-3, 3) * f;
        this.shake = 1;
      }
    }
    for (const c of this.traffic.cars) {
      if (c === source) continue;
      const cp = c.rig.node.position;
      const dist = Math.hypot(cp.x - p.x, cp.z - p.z);
      if (dist >= R) continue;
      const f = 1 - dist / R;
      const massK = c.kind === K.semi ? 0.12 : c.kind === K.boxTruck ? 0.25 : 1;
      const rd = this.world.road.at(c.s, {});
      const dl = Math.hypot(cp.x - p.x + 0.001, cp.z - p.z) || 1;
      const dx = (cp.x - p.x + 0.001) / dl, dz = (cp.z - p.z) / dl;
      c.crashed = true; c.laneT = -1; c.signal = 0;
      c.vd += (dx * Math.cos(rd.heading) + dz * Math.sin(rd.heading)) * f * 8 * k * massK;
      c.v *= (1 - f * 0.5);
      c.yawV += rand(-2.5, 2.5) * f * massK;
      c.hopV = Math.max(c.hopV, f * 5 * k * massK);
      if (f > 0.5 && massK === 1) c.rollV += rand(-4, 4) * f;
      if (!c.exploded && c.burnT < 0 && f > 0.55) { c.burnT = rand(0.4, 1.4); this.igniteAI(c); }
    }
  }
  groundAt(p) {
    const W = this.world;
    const hint = this.s + (p.x - this.rig.node.position.x) * this.car.fx + (p.z - this.rig.node.position.z) * this.car.fz;
    const q = W.road.project(p.x + W.ox, p.z + W.oz, hint);
    if (Math.abs(q.d) <= XS.vergeOut) return W.road.point(q.s, q.d, _gp).y;
    return W.groundY(q.s, q.d);
  }

  updateEffects(dt) {
    const car = this.car;
    this.sparkCool -= dt;
    const onGravel = Math.abs(this.d) > XS.paveOut;
    const smoke = onGravel || this.playerExploded ? 0 : Math.min(70, car.skid * 80 + car.spin * 60);
    for (const e of this.tireFx) e.birthRate = smoke;
    const dust = onGravel ? Math.min(40, car.speed * 2.5) : 0;
    for (const e of this.dustFx) e.birthRate = dust;
    if (car.engineOn && !car.t.diesel) {
      if (this.prevThrottle > 0.6 && car.throttle < 0.1 && car.rpm > car.t.redline * 0.55) this.overrun = 1.6;
      if (car.lastShift > 0 && car.throttle > 0.8 && car.rpm > car.t.redline * 0.6) this.popExhaust(true);
      if (this.overrun > 0) {
        this.overrun -= dt;
        if (car.throttle < 0.1 && Math.random() < dt * 7) this.popExhaust(false);
      }
    }
    this.prevThrottle = car.throttle;
    if (KindInfo.isTruck(this.kind) && this.prevSpeed > 0.6 && car.speed <= 0.6 && car.brake > 0.3) this.audio.play('airbrake', 0.6);
    this.prevSpeed = car.speed;
    for (const e of this.backfireFx) if (e.birthRate > 0) e.birthRate = Math.max(0, e.birthRate - dt * 12000);
    for (const c of this.traffic.cars) if (c.burnT > 0) { c.burnT -= dt; if (c.burnT <= 0) this.explodeAI(c); }
    if (this.playerBurnT > 0) {
      this.playerBurnT -= dt;
      if (this.playerBurnT <= 0) this.explodePlayer();
    } else if (car.damage > 0.85 && !this.playerFire && !this.playerExploded) {
      this.playerFire = this.fx.fire(this.rig.body, V3(0, this.rig.spec.hoodH - 0.1, this.rig.spec.zFront + 0.8), 0.4);
      this.rec.fireBirth.set(this.playerFire, this.gameTime);
      this.audio.play('whoosh', 0.5);
      this.hud.toast('ENGINE FIRE', "Pull over — the car won't take much more", 'rgb(255,128,51)', 2.5);
    }
    this.fx.update(dt, this.camera.position, p => this.groundAt(p));
    let fireLoud = 0;
    const cam = this.camera.position;
    for (const f of this.fx.fires) {
      if (!f.node.parent || f.hidden) continue;
      f.node.getWorldPosition(_v);
      fireLoud = Math.max(fireLoud, Math.min(1, 12 * f.scale / (_v.distanceTo(cam) + 6)));
    }
    this.audio.road.fire = fireLoud;
  }
  popExhaust(big) {
    for (const e of this.backfireFx) e.birthRate = big ? 2400 : 1200;
    this.audio.p.pop = true;
  }

  // ---------------- player visuals ----------------
  syncPlayer(dt) {
    const rig = this.rig, car = this.car, W = this.world;
    if (!rig) return;
    const r = W.road.at(this.s, {});
    let y = W.road.point(this.s, this.d, _gp).y;
    const ad = Math.abs(this.d);
    if (ad > XS.paveOut) y -= (ad - XS.paveOut) / (XS.vergeOut - XS.paveOut) * 0.1;
    const al = Math.cos(car.heading - r.heading);
    const grade = W.road.grade(this.s) * al, bank = r.bank * al;
    rig.node.quaternion.setFromAxisAngle(AY, -car.heading).multiply(_q.setFromAxisAngle(AX, Math.atan(grade))).multiply(_q.setFromAxisAngle(AZ, -Math.atan(bank)));
    W.local(car.x, y, car.z, rig.node.position);
    let jig = 0;
    if (this.onRumble() && car.speed > 3) jig = Math.sin(this.elapsed * 180) * 0.004;
    jig += Math.sin(this.elapsed * 70) * car.bump * 0.02;
    rig.body.position.set(0, jig, 0);
    rig.body.quaternion.setFromAxisAngle(AX, car.pitch).multiply(_q.setFromAxisAngle(AZ, car.roll));
    rig.roll(car.u * dt, car.steer);
    if (rig.steeringWheel) rig.steeringWheel.rotation.z = -car.steer * 14;
    this.blinkPhase = (this.elapsed % 0.72) < 0.4;
    const sl = (this.hazard || this.signal < 0) && this.blinkPhase, sr = (this.hazard || this.signal > 0) && this.blinkPhase;
    rig.setSignals(sl, sr);
    rig.setBrake(car.brake > 0.1 || (car.engineOn && car.speed < 0.2 && car.gear !== 0));
    rig.setReverse(car.gear < 0 && car.engineOn);
    rig.setHeadlights(this.lights);
    if (this.kind === K.police) {
      const ph = Math.floor(this.elapsed / 0.11) % 4;
      for (const n of rig.flashR) n.visible = this.sirenOn && ph % 2 === 0;
      for (const n of rig.flashB) n.visible = this.sirenOn && ph % 2 === 1;
      if (this.sirenOn) {
        const p = rig.node.position.clone(); p.y += rig.spec.roofH + 0.4;
        this.fx.lightRequests.push({ pos: p, color: ph % 2 === 0 ? _red : _blue, intensity: this.tod === 2 ? 60 : 25, range: 22 });
      }
    }
    if (this.headlight) this.headlight.intensity = this.lights && !this.playerExploded ? 900 : 0;
    if (car.damage > 0.45 && (!this.engineSmoke || (car.damage > 0.8 && !this.engineSmokeHeavy)) && !this.playerExploded) {
      if (this.smokeNode) this.smokeNode.removeFromParent();
      if (this.engineSmoke) this.engineSmoke.dead = true;
      this.engineSmokeHeavy = car.damage > 0.8;
      const n = new THREE.Group();
      n.position.set(0, rig.spec.hoodH + 0.05, rig.spec.zFront + 0.7);
      rig.body.add(n);
      this.smokeNode = n;
      this.engineSmoke = this.fx.attach(n, Recipes.engineSmoke(this.engineSmokeHeavy));
    }
    if (this.pHopY > 0 || this.pHopV > 0) {
      this.pHopV -= 9.8 * dt;
      this.pHopY += this.pHopV * dt;
      this.pRollA += this.pRollV * dt;
      if (this.pHopY <= 0) { this.pHopY = 0; if (this.pHopV < -2.5) { this.pHopV = -this.pHopV * 0.3; this.pRollV *= 0.5; } else { this.pHopV = 0; this.pRollV = 0; } }
    } else if (this.pRollA !== 0) {
      const target = Math.round(this.pRollA / Math.PI) * Math.PI;
      this.pRollA += (target - this.pRollA) * Math.min(1, dt * 6);
    }
    if (this.pHopY > 0 || this.pRollA !== 0) {
      const lift = Math.abs(Math.sin(this.pRollA)) * car.spec.W * 0.5 + (Math.cos(this.pRollA) < -0.5 ? car.spec.roofH : 0);
      rig.node.position.y += this.pHopY + lift;
      rig.node.quaternion.multiply(_q.setFromAxisAngle(AZ, this.pRollA));
    }
  }
  onRumble() {
    const tw = this.car.spec.track / 2;
    for (const w of [this.d - tw, this.d + tw]) if (w > XS.rumble0 - 0.1 && w < XS.rumble1 + 0.1) return true;
    return false;
  }

  // ---------------- cameras ----------------
  titleCamera(dt) {
    this.titleOrbit += dt * 0.12;
    const car = this.car, h = car.heading;
    const fw = V3(Math.sin(h), 0, -Math.cos(h)), rt = V3(Math.cos(h), 0, Math.sin(h));
    const c = this.rig.node.position.clone().add(V3(0, 1, 0)).addScaledVector(fw, -car.spec.boxCenterZ);
    const dist = this.kind === K.semi ? 19 : 7.5;
    const a = this.titleOrbit + 2.3;
    const off = fw.clone().multiplyScalar(Math.cos(a)).addScaledVector(rt, Math.sin(a)).multiplyScalar(dist).add(V3(0, 1.8 + Math.sin(this.titleOrbit * 0.7) * 0.5, 0));
    // the menu covers the left of the screen: aim a little to the left so the car sits right of centre
    this.setCam(c.clone().add(off), c.clone().addScaledVector(fw, 0.5).addScaledVector(rt, -1.8), 50);
    this.camPos.copy(this.camera.position);
  }
  driveCamera(dt, f) {
    const car = this.car, rig = this.rig;
    if (f.mouseHeld || f.drag.x !== 0 || f.drag.y !== 0) {
      this.lookYaw -= f.drag.x * 0.005;
      this.lookPitch = clamp(this.lookPitch - f.drag.y * 0.004, -0.6, 0.5);
    } else {
      this.lookYaw *= Math.max(0, 1 - dt * 1.5);
      this.lookPitch *= Math.max(0, 1 - dt * 1.5);
    }
    const back = f.down('KeyB');
    const heading = car.heading;
    const fw = V3(Math.sin(heading), 0, -Math.cos(heading));
    this.shake *= Math.max(0, 1 - dt * 5);
    const sh = this.shake > 0.01 ? V3(rand(-1, 1), rand(-1, 1), 0).multiplyScalar(this.shake * 0.08) : V3();
    const spd = car.speed;
    if (this.camMode <= 1) {
      let yawDiff = heading - this.camYaw;
      while (yawDiff > Math.PI) yawDiff -= 2 * Math.PI;
      while (yawDiff < -Math.PI) yawDiff += 2 * Math.PI;
      this.camYaw += yawDiff * Math.min(1, dt * 4);
      const yaw = this.camYaw + this.lookYaw + (back ? Math.PI : 0);
      const cf = V3(Math.sin(yaw), 0, -Math.cos(yaw));
      const far = this.camMode === 1, len = car.spec.fullLength;
      const dist = (far ? 9.5 : 5.2) + len * (far ? 0.8 : 0.55) + spd * 0.02;
      const hgt = (far ? 3.4 : 1.9) + car.spec.roofH * 0.45 + this.lookPitch * -4;
      const base = rig.node.position;
      const target = base.clone().addScaledVector(cf, -dist).add(V3(0, hgt, 0)).addScaledVector(fw, -car.spec.boxCenterZ);
      const k = 60, damp = 14;
      const sdt = Math.min(dt, 1 / 30);
      this.camVel.addScaledVector(target.clone().sub(this.camPos).multiplyScalar(k).addScaledVector(this.camVel, -damp), sdt);
      this.camPos.addScaledVector(this.camVel, sdt);
      this.camPos.y = Math.max(this.camPos.y, base.y + 0.8);
      const look = base.clone().add(V3(0, car.spec.roofH * 0.7, 0)).addScaledVector(cf, 4 + spd * 0.05).addScaledVector(fw, -car.spec.boxCenterZ);
      this.camera.near = 0.1;
      this.setCam(this.camPos.clone().add(sh), look, 58 + spd * 0.12);
    } else {
      const sp = rig.spec;
      const eye = this.camMode === 2 ? rig.eye : V3(0, sp.beltH + 0.18, sp.zFront + (KindInfo.isTruck(sp.kind) ? 1.8 : 1.35));
      rig.node.updateMatrixWorld(true);
      const wp = rig.body.localToWorld(eye.clone());
      rig.body.getWorldQuaternion(_q2);
      _q.setFromAxisAngle(AY, this.lookYaw + (back ? Math.PI : 0)).multiply(new THREE.Quaternion().setFromAxisAngle(AX, this.lookPitch - (this.camMode === 2 ? 0.07 : 0.03)));
      const c = this.camera;
      c.position.copy(wp).addScaledVector(sh, 0.3);
      c.quaternion.copy(_q2).multiply(_q);
      c.near = 0.05;
      const fov = (this.camMode === 2 ? 66 : 62) + spd * 0.08;
      c.fov = fov; c.updateProjectionMatrix();
      this.camPos.copy(c.position);
    }
  }

  // ---------------- audio ----------------
  audioIdle() { this.audio.motor.load = 0; this.audio.road.horn = false; }
  audioUpdateWhilePaused() {
    // keep the engine idling but silence moving sounds while paused
    this.audio.road.speed = 0; this.audio.road.skid = 0; this.audio.road.scrape = 0;
    for (let i = 0; i < 6; i++) this.audio.traffic.voices[i].gain = 0;
  }
  audioUpdate(dt, driving) {
    const car = this.car, kind = this.kind, A = this.audio;
    const inside = (this.camMode === 2 || this.camMode === 3) && this.mode !== 'title' ? 1 : 0;
    const m = A.motor;
    m.cyl = car.t.cyl; m.diesel = car.t.diesel; m.redline = car.t.redline; m.bike = KindInfo.isBike(kind);
    m.rpm = car.rpm;
    m.load = car.engineOn ? (car.limiterCut > 0 ? 0 : car.throttle) : 0;
    m.on = car.engineOn; m.crank = car.crank > 0; m.interior = inside; m.damage = car.damage;
    m.volume = this.mode === 'title' ? 0.5 : 1;
    const rd = A.road;
    rd.speed = car.speed; rd.gravel = Math.abs(this.d) > XS.paveOut ? 1 : 0; rd.rumble = this.onRumble() ? 1 : 0;
    rd.skid = car.skid; rd.scrape = this.scraping; rd.interior = inside;
    rd.horn = this.hornHeld && this.mode === 'drive';
    rd.hornF = KindInfo.isTruck(kind) ? 300 : KindInfo.isBike(kind) ? 560 : (kind === K.coupe ? 470 : 420);
    const cam = this.camera;
    cam.updateMatrixWorld();
    const camR = V3().setFromMatrixColumn(cam.matrixWorld, 0), camF = V3().setFromMatrixColumn(cam.matrixWorld, 2).negate();
    const cp = cam.position;
    if (this.sirenOn) { rd.siren = inside > 0 ? 0.55 : 0.8; rd.sirenPan = 0; rd.sirenPitch = 1; rd.sirenYelp = car.speed < 15; }
    else {
      let cop = null, bd = 1e9;
      for (const c of this.traffic.cars) if (c.pursuit && !c.crashed && Math.abs(c.s - this.s) < bd) { bd = Math.abs(c.s - this.s); cop = c; }
      if (cop) {
        const p = cop.rig.node.position.clone().add(V3(0, 1.5, 0));
        const dist = p.distanceTo(cp);
        const dir = p.clone().sub(cp).divideScalar(Math.max(dist, 0.1));
        const rh = this.world.road.at(cop.s, {});
        const cv = V3(Math.sin(rh.heading), 0, -Math.cos(rh.heading)).multiplyScalar(cop.v);
        const closing = V3(car.vx, 0, car.vy).sub(cv).dot(dir);
        rd.siren = Math.min(1, 45 / (dist + 12));
        rd.sirenPan = clamp(dir.dot(camR), -1, 1) * 0.8;
        rd.sirenPitch = clamp(343 / (343 - closing), 0.85, 1.2);
        rd.sirenYelp = dist < 45;
      } else rd.siren = 0;
    }
    A.radio.interior = inside;
    if (car.lastShift !== 0) {
      if (car.speed > 1) A.play('shift', inside > 0 ? 0.35 : 0.15);
      car.lastShift = 0;
    }
    const blinking = (this.hazard || this.signal !== 0) && this.mode === 'drive';
    if (blinking !== this.lastBlink[0] || this.blinkPhase !== this.lastBlink[1]) {
      if (blinking && this.blinkPhase !== this.lastBlink[1]) A.play(this.blinkPhase ? 'tick' : 'tock', inside > 0 ? 0.5 : 0.18, 0, 0);
      this.lastBlink = [blinking, this.blinkPhase];
    }
    const near = [];
    for (const c of this.traffic.cars) {
      if (Math.abs(c.s - this.s) >= 160) continue;
      const p = this.world.pos(c.s, c.d, 0.6);
      near.push([p.distanceTo(cp), c, p]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const pVel = V3(car.vx, 0, car.vy);
    for (let i = 0; i < 6; i++) {
      if (i < near.length) {
        const [dist, c, p] = near[i];
        const r2 = this.world.road.at(c.s, {});
        const cv = V3(Math.sin(r2.heading), 0, -Math.cos(r2.heading)).multiplyScalar(c.v * c.dir);
        const dir = p.clone().sub(cp).divideScalar(Math.max(dist, 0.1));
        const closing = pVel.clone().sub(cv).dot(dir);
        const pitch = clamp(343 / (343 - closing), 0.8, 1.25);
        const loud = Math.min(1, c.v / 25 + 0.25) * (KindInfo.isTruck(c.kind) ? 1.5 : 1);
        const gain = loud * 1.2 / (1 + Math.pow(dist / 7, 1.6));
        const pan = clamp(dir.dot(camR), -1, 1) * (0.5 + 0.5 * (1 - Math.abs(dir.dot(camF))));
        A.traffic.set(i, gain, pan, pitch, KindInfo.isTruck(c.kind), c.v);
      } else A.traffic.set(i, 0, 0, 1, false, 0);
    }
    A.traffic.interior = inside;
    A.traffic.volume = this.mode === 'title' ? 0.7 : 1;
    for (const [c, air] of this.traffic.honks) {
      const p = this.world.pos(c.s, c.d);
      const dist = p.distanceTo(cp);
      const pan = clamp(p.clone().sub(cp).normalize().dot(camR), -1, 1);
      if (dist < 60 && this.mode === 'drive') this.stats.honks++;
      if (dist < 150) A.play(air ? 'airhorn' : 'honk', Math.min(1, 25 / (dist + 10)) * (inside > 0 ? 0.6 : 1), pan, 0.03);
    }
    this.traffic.honks = [];
  }

  // ---------------- HUD ----------------
  hudState() {
    const car = this.car, A = this.audio;
    const h = {};
    h.speed = Math.abs(car.u); h.metric = this.metric; h.rpm = car.rpm; h.redline = car.t.redline; h.gear = car.gearLabel;
    h.sigL = (this.hazard || this.signal < 0) && this.blinkPhase;
    h.sigR = (this.hazard || this.signal > 0) && this.blinkPhase;
    h.sigLOn = this.signal < 0; h.sigROn = this.signal > 0;
    h.hazard = this.hazard; h.lights = this.lights; h.engineOn = car.engineOn; h.checkEngine = car.damage > 0.4; h.damage = car.damage;
    h.radio = ''; h.song = '';
    if (A.radio.station >= 0) {
      const st = STATIONS[A.radio.station];
      h.radio = `${st.freq} FM  ${st.call} · ${st.name}`;
      h.song = A.radio.songTitle || (A.running ? '' : 'tap to start audio');
    }
    h.trip = this.trip; h.odo = this.totalOdo; h.elapsed = this.elapsed; h.camName = CAM_NAMES[this.camMode];
    h.limitMph = 65;
    const lane = XS.lane(this.d);
    h.lane = lane < 0 ? 'left shoulder' : lane >= XS.lanes ? (Math.abs(this.d) > XS.paveOut ? 'off road' : 'shoulder') : `lane ${lane + 1}`;
    h.handbrake = !car.engineOn && car.crank <= 0;
    const T = this.hud.touchUI;
    const key = (k, t) => (T ? t : k);
    let hint = '';
    if (this.mode === 'drive') {
      if (car.damage >= 0.999) hint = '';
      else if (!car.engineOn && car.crank <= 0) hint = key('Press  I  to start the engine', 'Tap  ENGINE  to start the engine');
      else if (!this.merged && car.speed < 3) {
        hint = this.hazard ? key('Hazards off with  T ,  signal left with  Q ,  then hold  W  to go', 'Tap  HAZARD  off,  ◀ SIGNAL  left, then hold  GAS  to go')
          : (this.signal >= 0 ? key('Signal left with  Q  before you merge', 'Signal left with  ◀ SIGNAL  before you merge') : key('Wait for a gap in the right lane, then hold  W', 'Wait for a gap in the right lane, then hold  GAS'));
      } else if (!this.merged && car.speed < 18) hint = key('Build up speed on the shoulder and merge into the gap — steer with  A / D', 'Build up speed on the shoulder and merge into the gap — use the wheel to steer');
      if (car.speed > 42) hint = `⚠  ${Math.round(car.speed * (this.metric ? 3.6 : 2.23694))} ${this.metric ? 'km/h' : 'mph'} — way over the limit`;
    }
    if (this.mode === 'drive' && this.kind === K.police && this.merged && !this.sirenOn && !hint && this.elapsed % 30 < 4) hint = key("You're the police:  K  for lights & siren — traffic will move over", "You're the police:  SIREN  for lights & siren — traffic will move over");
    h.hint = hint;
    if (!this._rkT || this.gameTime - this._rkT > 0.25 || this.gameTime < this._rkT) { this._rk = Ranking.grade(this.finalStats()); this._rkT = this.gameTime; }
    const rk = this._rk;
    h.scoreText = `SAFETY ${rk.safety} ${rk.grade}` + (this.stats.points > 0 ? `   PTS ${this.stats.points}/12` : '');
    h.pursuit = !!this.pursuitCop; h.pursuitDist = this.pursuitCop ? Math.abs(this.pursuitCop.s - this.s) : 0;
    return h;
  }

  get emptyFrame() {
    return { pressed: () => false, down: () => false, actions: [], drag: { x: 0, y: 0 }, mouseHeld: false, steer: null, throttle: 0, brake: 0 };
  }
}
const _gp = {};
const _red = new THREE.Color(1, 0.1, 0.1), _blue = new THREE.Color(0.2, 0.35, 1);
