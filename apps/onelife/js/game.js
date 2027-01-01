// One Life — the game: you, your family, the street, the clock and a whole life from the first day to the last.
import * as THREE from 'three';
import { buildWorld, makeSky, W, groundAt, collide, insideHouse, roomAt, surfaceAt, LANES } from './world.js';
import { loadPeople, Person, heightAt } from './person.js';
import * as L from './life.js';
import * as AU from './audio.js';
import { buildCar } from './vehicles.js';
import * as TX from './tex.js';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const rnd = (a, b) => a + Math.random() * (b - a);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SAVE_KEY = 'onelife.save.v1', SET_KEY = 'onelife.settings.v1';
const NOSAVE = Q.has('nosave');

// ------------------------------------------------------------------ renderer
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xa8b8c8, 70, 230);
const camera = new THREE.PerspectiveCamera(55, 1, 0.03, 3000);
const SET = Object.assign({ yearMin: 3, music: 0.45, sfx: 1, amb: 0.8, quality: 1, sens: 1 }, JSON.parse(localStorage.getItem(SET_KEY) || '{}'));
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, [1, 1.5, 2][SET.quality] || 1.5));
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ------------------------------------------------------------------ state
export const G = {
  state: 'loading', t: 0, hour: 8.0, dayN: 0, life: null, P: null, me: null, fam: [], cars: [], kit: null,
  cam: { yaw: Math.PI, pitch: 0.1, dist: 3, tx: 0, ty: 1, tz: 0 }, keys: {}, prompt: null, act: null, msgT: 0,
  slow: 1, fade: 0, fadeTarget: 0, ffwd: false,
};
const daySec = () => SET.yearMin * 60;    // one day of the clock = one year of life
const yearSec = () => SET.yearMin * 60;
let sky = null;

// ------------------------------------------------------------------ agents (anyone who walks about)
class Agent {
  constructor(person, x, z, heading = 0) {
    this.p = person; this.x = x; this.z = z; this.y = 0; this.vy = 0; this.heading = heading; this.ground = true;
    this.v = 0; this.stepD = 0; this.mode = 'free'; this.lastFoot = 0;
    person.obj.position.set(x, 0, z);
    scene.add(person.obj);
  }
  get r() { return this.p.style === 'crawl' ? 0.17 : clamp(this.p.height * 0.13, 0.1, 0.24); }
  get step() { return this.p.style === 'crawl' ? 0.06 : clamp(this.p.height * 0.26, 0.1, 0.42); }
  // move toward a world direction (dx, dz normalised or zero) at speed
  move(dx, dz, spd, dt, run = false) {
    const want = Math.hypot(dx, dz) > 0.01 ? spd : 0;
    this.v = damp(this.v, want, want > this.v ? 6 : 9, dt);
    if (want > 0) {
      const h = Math.atan2(dx, dz);
      this.heading += wrap(h - this.heading) * (1 - Math.exp(-(this.p.style === 'crawl' ? 5 : 10) * dt));
    }
    const nx = this.x + Math.sin(this.heading) * this.v * dt, nz = this.z + Math.cos(this.heading) * this.v * dt;
    const p = { x: nx, z: nz };
    collide(p, this.r, this.y, this.step);
    const moved = Math.hypot(p.x - this.x, p.z - this.z);
    if (dt > 0) this.v = Math.min(this.v, moved / dt + 0.01);
    this.x = p.x; this.z = p.z;
    // ground and gravity
    const gy = groundAt(this.x, this.z, this.y, this.step);
    if (this.ground && gy < this.y - 0.02 && gy > this.y - this.step) this.y = gy;   // walk down steps
    if (!this.ground || gy < this.y - 0.001) {
      this.vy -= 9.81 * dt; this.y += this.vy * dt;
      if (this.y <= gy) { const impact = -this.vy; this.y = gy; this.vy = 0; const was = this.ground; this.ground = true; if (!was) this.landed?.(impact); }
      else this.ground = false;
    } else { this.y = gy; this.vy = 0; this.ground = true; }
    // footsteps
    this.stepD += moved;
    const stride = this.p.style === 'crawl' ? 0.13 : this.p.height * (this.v > this.p.height * 1.3 ? 0.5 : 0.36);
    if (this.stepD > stride && this.ground) { this.stepD = 0; this.foot(); }
    return moved;
  }
  foot() {
    const s = surfaceAt(this.x, this.z);
    AU.footstep(s, this.p.height / 1.75, V3(this.x, this.y + 0.05, this.z), this.p.style === 'crawl');
  }
  sync(dt) {
    const o = this.p.obj; o.position.set(this.x, this.y, this.z);
    this.p.setIndoors(insideHouse(this.x, this.z));
    this.p.heading = this.heading;
    this.p.locomote(this.v, this.v > L.walkSpeed(this.p.age) * 1.25, dt);
    this.p.air = this.ground ? 0 : 1;
    this.p.tuck = damp(this.p.tuck, this.ground ? 0 : 0.8, 8, dt);
    this.p.update(dt);
  }
  dist(o) { return Math.hypot(o.x - this.x, o.z - this.z); }
}

// ------------------------------------------------------------------ navigation graph (house, yard, street)
const NAV = {
  living: [-3.6, -2.4], kitchen: [3.6, -3.2], archL: [-0.7, -0.15], archK: [0.7, -0.15],
  pDoorS: [-4.4, 0.4], pDoorN: [-4.4, 1.6], parents: [-4.6, 2.4], bDoorS: [-1.0, 0.4], bDoorN: [-1.0, 1.6], bath: [-1.0, 2.6],
  kDoorS: [2.6, 0.4], kDoorN: [2.6, 1.6], kid: [3.8, 2.8], frontIn: [-3.5, -4.3], frontOut: [-3.5, -5.9], walk: [-3.5, -10.8],
  gate: [-3.5, -12.0], side: [-3.5, -13.1], crossN: [-3.5, -13.9], crossS: [-3.5, -20.2], sideS: [-3.5, -20.9], parkPath: [0, -23],
  park: [0, -36], sideSW: [-52, -20.9], school: [-52, -30.6], sideSE: [52, -20.9], office: [52, -31.6], sideE: [45, -13.1],
  backIn: [6.3, -0.7], backOut: [7.8, -0.7], sideYard: [8.6, 2], yard: [3, 7.8], sideW: [-45, -13.1],
};
const EDGES = [['living', 'archL'], ['archL', 'archK'], ['archK', 'kitchen'], ['living', 'pDoorS'], ['pDoorS', 'pDoorN'], ['pDoorN', 'parents'], ['living', 'bDoorS'], ['bDoorS', 'bDoorN'], ['bDoorN', 'bath'], ['kitchen', 'kDoorS'], ['kDoorS', 'kDoorN'], ['kDoorN', 'kid'], ['living', 'frontIn'], ['frontIn', 'frontOut'], ['frontOut', 'walk'], ['walk', 'gate'], ['gate', 'side'], ['side', 'crossN'], ['crossN', 'crossS'], ['crossS', 'sideS'], ['sideS', 'parkPath'], ['parkPath', 'park'], ['sideS', 'sideSW'], ['sideSW', 'school'], ['sideS', 'sideSE'], ['sideSE', 'office'], ['side', 'sideE'], ['side', 'sideW'], ['kitchen', 'backIn'], ['backIn', 'backOut'], ['backOut', 'sideYard'], ['sideYard', 'yard'], ['archL', 'bDoorS'], ['archK', 'kDoorS']];
const ADJ = {}; for (const [a, b] of EDGES) { (ADJ[a] ||= []).push(b); (ADJ[b] ||= []).push(a); }
function nearestNode(x, z) {
  // prefer a node in the same room / area (no walls between)
  const room = roomAt(x, z);
  let best = null, bd = 1e9;
  for (const [k, [nx, nz]] of Object.entries(NAV)) {
    const r2 = roomAt(nx, nz);
    const pen = (room || r2) && room !== r2 ? 50 : 0;
    const d = Math.hypot(nx - x, nz - z) + pen;
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}
function route(x, z, tx, tz) {
  const a = nearestNode(x, z), b = nearestNode(tx, tz);
  if (a === b || roomAt(x, z) === roomAt(tx, tz) && roomAt(x, z)) return [[tx, tz]];
  const prev = { [a]: null }, q = [a];
  const dist = { [a]: 0 };
  while (q.length) {   // Dijkstra (tiny graph)
    q.sort((m, n) => dist[m] - dist[n]);
    const c = q.shift(); if (c === b) break;
    for (const n of ADJ[c] || []) {
      const d = dist[c] + Math.hypot(NAV[c][0] - NAV[n][0], NAV[c][1] - NAV[n][1]);
      if (dist[n] === undefined || d < dist[n]) { dist[n] = d; prev[n] = c; q.push(n); }
    }
  }
  const path = []; let c = b; while (c) { path.unshift(NAV[c]); c = prev[c]; }
  path.push([tx, tz]);
  // skip the first node if we're already past it toward the second
  if (path.length > 2 && Math.hypot(path[1][0] - x, path[1][1] - z) < Math.hypot(path[1][0] - path[0][0], path[1][1] - path[0][1])) path.shift();
  return path;
}

// ------------------------------------------------------------------ family & NPCs
const ROLE_MODEL = { mom: 'doctor', dad: 'nephew', husband: 'butler', wife: 'singer', aunt: 'singer' };
function makeMember(role, o) {
  const m = { role, name: o.name, girl: o.girl, model: o.model, age: o.age, alive: true, deathAge: o.deathAge ?? rollDeath(o.age), rel: o.rel ?? 60, id: o.id || role + Math.random().toString(36).slice(2, 6), job: o.job ?? (o.age >= 18 && o.age < 65), home: true };
  return m;
}
function rollDeath(age) { for (let a = age; a < 107; a += 0.25) if (Math.random() < L.qx(a) * 0.25) return a + Math.random() * 0.25; return 107; }
function spawnMember(m, x, z) {
  if (!G.kit.bodies[m.model]) m.model = m.girl ? 'doctor' : 'nephew';
  const p = new Person(G.kit, m.model, { age: m.age, girl: m.girl, seed: m.name.length });
  if (m.role === 'wife' || m.role === 'husband') p.keepOutfit = true, p.dress();
  const a = new Agent(p, x, z);
  a.m = m; a.task = null; a.path = null; a.wait = rnd(1, 4); a.carry = null;
  m.agent = a;
  return a;
}
function despawn(m) { if (m.agent) { scene.remove(m.agent.p.obj); m.agent = null; } }

// ------------------------------------------------------------------ cars
const PAINTS = ['#6b7a86', '#7a1e1a', '#d8d6d0', '#1e2a3a', '#2e3a2a', '#8a8070', '#3a3a3c', '#b8b2a4', '#1a1a1c', '#5a6a7a'];
function makeCars() {
  const types = ['sedan', 'suv', 'sedan', 'pickup', 'sedan', 'van', 'suv'];
  for (let i = 0; i < 7; i++) {
    const paint = new THREE.MeshPhysicalMaterial({ map: TX.carPaintTexture(PAINTS[i % PAINTS.length], 40 + i), metalness: 0.1, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06 });
    let g; try { g = buildCar(types[i], paint, { noSearch: true }); } catch (e) { console.warn(e); continue; }
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    g.visible = false; scene.add(g);
    G.cars.push({ g, on: false, x: 0, z: 0, dir: 1, v: 0, vmax: 12, L: g.userData.L || 4.6, Wd: g.userData.W || 1.85, id: 'car' + i, wheels: g.userData.wheelMeshes || [], spin: 0, honked: 0, passed: false });
  }
  G.nextCar = [2, 5];
}
function updateCars(dt) {
  // spawn
  for (let li = 0; li < 2; li++) {
    G.nextCar[li] -= dt;
    if (G.nextCar[li] < 0) {
      const busy = 1 - (G.hour > 22 || G.hour < 6 ? 0.8 : 0);
      G.nextCar[li] = rnd(5, 16) / busy;
      const c = G.cars.find(c => !c.on); if (!c) continue;
      const lane = LANES[li];
      c.on = true; c.dir = lane.dir; c.z = lane.z; c.x = -lane.dir * 120; c.vmax = rnd(10.5, 14); c.v = c.vmax; c.g.visible = true; c.passed = false;
      c.g.rotation.y = lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
  }
  const people = [G.me, ...G.fam.filter(m => m.agent).map(m => m.agent)].filter(Boolean);
  for (const c of G.cars) {
    if (!c.on) continue;
    // drivers see people ahead in their lane and brake (about 0.9 s to react)
    let brake = false;
    for (const a of people) {
      const ahead = (a.x - c.x) * c.dir, side = Math.abs(a.z - c.z);
      if (ahead > 0 && ahead < 30 * clamp(a.p.height / 1.3, 0.3, 1) && side < 2.2 && a.z < -13.9 && a.z > -20.1) {
        const seen = a.seenBy?.[c.id] ?? (a.seenBy ||= {}, a.seenBy[c.id] = G.t);
        if (G.t - seen > 0.9) brake = true;
        if (ahead < 18 && G.t - (c.honked || 0) > 3) { c.honked = G.t; AU.horn(V3(c.x, 1, c.z), 0.35); }
      }
    }
    // about to be hit: dive out of the way (if you're old enough to react)
    { const a = G.me, ahead = (a.x - c.x) * c.dir;
      if (G.state === 'play' && !G.qte && c.v > 4 && ahead > 0 && ahead < c.v * 0.9 + c.L / 2 && Math.abs(a.z - c.z) < c.Wd / 2 + 0.4 && G.life.age >= 3 && G.life.age < 85 && (G.dodgeCD || 0) < G.t) {
        G.dodgeCD = G.t + 4;
        AU.horn(V3(c.x, 1, c.z));
        qteStart({ kind: 'timing', title: 'CAR! Dive out of the way!', dur: 2.4, speed: 1.3, zone: 0.22, slow: 0.12,
          win: () => { const tz = Math.abs(a.z + 13.4) < Math.abs(a.z + 20.6) ? -13.4 : -20.6; a.z = tz; a.x -= c.dir * 0.3; G.P.plop = 1; G.plopT = 1.5; AU.play('fall', { vol: 0.6 }); toast('You dove out of the way just in time!'); },
        });
      }
    }
    // cars keep their distance from the car ahead
    for (const o of G.cars) if (o !== c && o.on && o.dir === c.dir) { const gap = (o.x - c.x) * c.dir; if (gap > 0 && gap < 12) brake = true; }
    c.v = brake ? Math.max(0, c.v - 7.5 * dt) : Math.min(c.vmax, c.v + 2.2 * dt);
    c.x += c.dir * c.v * dt;
    c.g.position.set(c.x, 0, c.z);
    c.spin += c.v * dt / 0.34;
    for (const w of c.wheels) w.rotation.x = c.spin;
    // hit someone?
    for (const a of people) {
      const ax = (a.x - c.x) * c.dir, az = a.z - c.z;
      if (Math.abs(ax) < c.L / 2 + a.r && Math.abs(az) < c.Wd / 2 + a.r && a.y < 1.2) {
        if (c.v > 2.2) hitByCar(a, c); else { a.x += c.dir * 0.05; }
      }
    }
    const dPlayer = G.me ? Math.hypot(G.me.x - c.x, G.me.z - c.z) : 99;
    AU.engine(c.id, V3(c.x, 0.5, c.z), c.v, dPlayer < 70);
    if (!c.passed && dPlayer < 14 && c.v > 6) { c.passed = true; AU.play('carPass', { vol: 0.5, at: V3(c.x + c.dir * 6, 0.5, c.z), ref: 6 }); }
    if (Math.abs(c.x) > 125) { c.on = false; c.g.visible = false; AU.engine(c.id, V3(), 0, false); }
  }
}
function hitByCar(a, c) {
  if (a === G.me) {
    if (G.state !== 'play') return;
    AU.play('fall', { vol: 1 }); AU.play(G.life.girl ? 'hurtF' : 'hurtM', { vol: 0.9 });
    const sp = c.v; c.v = 0;
    if (sp > 4.2 || G.life.age < 6 || G.life.age > 70) die('Hit by a car while crossing the street');
    else { G.life.health -= 45; toast('A car hit you! You were badly hurt.'); a.x += c.dir * 1.5; if (G.life.health <= 0) die('Hit by a car'); }
  } else if (a.m && a.m.alive) {
    c.v = 0;
    memberDies(a.m, 'was hit by a car');
  }
}

// ------------------------------------------------------------------ the player
function newLife(o) {
  const girl = !!o.girl;
  const last = o.last || L.LAST[(Math.random() * L.LAST.length) | 0];
  const momAge = Math.round(rnd(25, 35)), dadAge = momAge + Math.round(rnd(-2, 5));
  G.life = {
    first: o.first || L.randomName(girl), last, girl, model: girl ? 'doctor' : 'coach', age: o.age ?? 0, born: 2026 + Math.floor(Math.random() * 20), alive: true,
    needs: { hunger: 85, energy: 90, fun: 70, hygiene: 90, social: 70 }, health: 100, edu: 0, money: 0, job: -1, jobXP: 0, workDays: 0, schoolDays: 0,
    partner: null, kids: [], log: [], miles: [], seenStage: null, lastBday: Math.floor(o.age ?? 0), retired: false, cause: null, candidate: null, married: false, fit: 50,
  };
  const lf = G.life;
  G.fam = [];
  G.fam.push(makeMember('mom', { name: L.randomName(true), girl: true, model: 'doctor', age: momAge + lf.age }));
  G.fam.push(makeMember('dad', { name: L.randomName(false), girl: false, model: 'nephew', age: dadAge + lf.age }));
  // don't let a parent be already dead at the start of a life
  for (const m of G.fam) if (m.deathAge <= m.age + 1) m.deathAge = m.age + 1 + Math.random() * 30;
  G.t = lf.age * yearSec(); G.hour = Q.has('hour') ? +Q.get('hour') : 8;
  if (lf.age >= 18) lf.edu = 55 + Math.random() * 30;
  if (lf.age > 22 && lf.age < 65) { lf.job = Math.min(5, Math.floor((lf.age - 20) / 6)); lf.money = Math.floor(lf.age * 400); }
  startWorld();
  logEvent(`${lf.first} ${lf.last} was born.`);
}
function startWorld() {
  const lf = G.life;
  if (G.me) scene.remove(G.me.p.obj);
  for (const m of G.fam) despawn(m);
  const p = new Person(G.kit, lf.model, { age: lf.age, girl: lf.girl, seed: lf.first.length + 1 });
  G.P = p;
  const start = lf.age < 1 ? [-2.2, -3.3] : [-3, -2];
  G.me = new Agent(p, start[0], start[1], Math.PI / 2);
  G.me.landed = impact => landed(impact);
  G.cam.yaw = Math.PI * 0.75; G.cam.tx = G.me.x; G.cam.tz = G.me.z;
  // family at home
  for (const m of G.fam) if (m.alive) { const a = spawnMember(m, m.role === 'mom' ? -4.6 : 3.2, m.role === 'mom' ? -1.2 : -3.0); a.heading = rnd(-3, 3); }
  setBedFor(lf.age);
  G.state = 'play';
  G.mode = 'free'; G.act = null;
  G.life.seenStage = L.stageAt(lf.age).id;
  stageCard(true);
  AU.MUSIC.setMood(L.stageAt(lf.age).mood);
  $('title').classList.add('hide'); $('hud').classList.remove('hide'); $('dead').classList.add('hide');
}
function setBedFor(age) {
  const showCrib = age < 3;
  W.crib.group.visible = showCrib; W.crib.solid.on = showCrib;
  const dbl = age >= 18;
  W.kidBed.group.visible = !showCrib && !dbl; W.kidBed.solid.on = !showCrib && !dbl;
  W.dblBed.group.visible = dbl; W.dblBed.solid.on = dbl;
  W.highChair.visible = age < 4 || G.fam.some(m => m.role === 'child' && m.alive && m.age < 4);
}

// landing from a jump or a fall
function landed(impact) {
  const lf = G.life, age = lf.age;
  const h = impact * impact / (2 * 9.81);
  G.P.tuck = 0.7;
  if (h > 0.25) AU.play('fall', { vol: clamp(h * 0.4, 0.1, 0.8), rate: 1.2 });
  const tough = age < 3 ? 0.6 : age < 60 ? 1.6 : age < 80 ? 0.9 : 0.5;
  if (h > tough) {
    const dmg = (h - tough) * 60;
    lf.health -= dmg; AU.play(lf.girl ? 'hurtF' : 'hurtM', { vol: 0.8, rate: age < 13 ? 1.3 : 1 });
    toast(h > tough * 2 ? 'Ouch! That was a bad fall.' : 'Ow! You landed hard.');
    if (lf.health <= 0 || (age >= 75 && Math.random() < 0.15 * h)) die(age >= 75 ? 'Complications from a fall' : 'A fall');
  }
  // the elderly can lose their balance landing even a small hop
  if (age >= 82 && Math.random() < 0.08) { G.me.p.plop = 1; G.plopT = 2.5; lf.health -= 12; toast('You lost your balance and fell.'); AU.play('fall', { vol: 0.6 }); if (lf.health <= 0) die('Complications from a fall'); }
}

// ------------------------------------------------------------------ input
addEventListener('keydown', e => {
  if (e.repeat && !['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) return;
  G.keys[e.code] = true;
  AU.initAudio();
  if (G.state === 'play') {
    if (e.code === 'Space') { e.preventDefault(); if (G.qte) qteKey(); else jump(); }
    if (e.code === 'KeyE') interact();
    if (e.code === 'KeyC') callOut();
    if (e.code === 'Escape') pause(true);
    if (e.code.startsWith('Arrow')) e.preventDefault();
  } else if (G.state === 'pause' && e.code === 'Escape') pause(false);
});
addEventListener('keyup', e => { G.keys[e.code] = false; });
addEventListener('blur', () => { G.keys = {}; });
let drag = null;
canvas.addEventListener('mousedown', e => { drag = { x: e.clientX, y: e.clientY }; if (e.button === 2) G.rzoom = true; AU.initAudio(); });
addEventListener('mouseup', e => { if (e.button === 2) G.rzoom = false; if (!e.buttons) drag = null; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { G.rzoom = false; drag = null; });
addEventListener('mousemove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY };
  G.cam.yaw -= dx * 0.005 * SET.sens; G.cam.pitch = clamp(G.cam.pitch + dy * 0.004 * SET.sens, -0.15, 1.25);
});
canvas.addEventListener('wheel', e => { G.cam.zoom = clamp((G.cam.zoom || 1) * Math.exp(e.deltaY * 0.001), 0.35, 2.6); e.preventDefault(); }, { passive: false });
const key = (...c) => c.some(k => G.keys[k]);

function jump() {
  const a = G.me, lf = G.life;
  if (G.mode === 'held') return wriggle();
  if (G.mode !== 'free') { if (G.mode === 'swing') return pumpSwing(); return exitMode(); }
  if (!a.ground || a.p.plop > 0) return;
  const h = L.jumpHeight(lf.age);
  if (lf.age < 1) { // a baby can only rock and bounce on hands and knees
    G.bounce = 0.4; AU.play('babyCoo', { vol: 0.7, at: V3(a.x, 0.3, a.z), bus: 'voice' }); lf.needs.fun = Math.min(100, lf.needs.fun + 2); return;
  }
  if (h < 0.02) { G.bounce = 0.3; return; }
  a.vy = Math.sqrt(2 * 9.81 * h); a.ground = false; a.y += 0.01;
  G.P.tuck = 0.5;
  lf.needs.energy -= 0.4;
  if (lf.age > 70 && Math.random() < 0.04 * (lf.age - 70) / 10) { a.vy *= 0.4; setTimeout(() => { if (G.state === 'play') { G.me.p.plop = 1; G.plopT = 3; lf.health -= 20; AU.play('fall', { vol: 0.7 }); toast('Your knee gave out and you fell.'); if (lf.health <= 0) die('Complications from a fall'); } }, 350); }
}
function callOut() {
  const lf = G.life, a = G.me, at = V3(a.x, a.p.height * 0.9, a.z);
  if (lf.age < 1.2) { cry(true); return; }
  if (lf.age < 4) { AU.play(Math.random() < 0.5 ? 'toddler' : 'babyCry', { vol: 0.9, at, bus: 'voice' }); G.crying = 6; summonParent('toddler'); return; }
  AU.play(lf.girl ? 'helloF' : 'helloM', { vol: 0.9, at, bus: 'voice', rate: lf.age < 13 ? 1.25 : lf.age > 70 ? 0.92 : 1 });
  for (const m of G.fam) if (m.agent && m.agent.dist(a) < 25) m.agent.lookAtMe = 3;
}
function cry(manual) {
  const a = G.me;
  if ((G.cryCD || 0) > 0 && manual === false) return;
  G.cryCD = 5; G.crying = 7;
  AU.play('babyCry', { vol: 1, at: V3(a.x, 0.4, a.z), bus: 'voice' });
  setTimeout(() => { if (G.crying > 0) AU.play('babyCry', { vol: 0.9, at: V3(G.me.x, 0.4, G.me.z), bus: 'voice' }); }, 3300);
  summonParent('cry');
}

// ------------------------------------------------------------------ interactions
function spots() {
  const lf = G.life, age = lf.age, S = W.spots, h = G.hour, list = [];
  const add = (id, x, z, r, label, fn, ok = true) => list.push({ id, x, z, r, label, fn, ok });
  const hungry = lf.needs.hunger < 92;
  if (age >= 0.6 && age < 6) add('outlet', S.outlet.x, S.outlet.z, 0.6, 'Poke the wall outlet', () => pokeOutlet());
  if (age >= 1 && age < 10 && G.fam.some(m => m.agent?.cooking)) add('pot', S.stove.x, S.stove.z, 0.9, 'Reach for the pot on the stove', () => reachPot());
  if (age >= 0.8 && age < 4) add('tub', S.tub.x, S.tub.z, 1.2, 'Climb into the bathtub', () => climbTub());
  if (age < 5) add('toys', S.toys.x, S.toys.z, 1.0, 'Play with the toys', () => startAct('play', 7));
  if (age >= 1 && age < 4) add('high', S.highChair.x, S.highChair.z, 0.9, 'Climb in the high chair & ask for food', () => sitAt(S.highChair, 'highchair'));
  if (age >= 4) add('fridge', S.fridge.x, S.fridge.z, 1.0, hungry ? 'Grab a snack from the fridge' : 'Open the fridge (not hungry)', () => startAct('snack', 3.5), hungry);
  if (age >= 11) add('stove', S.stove.x, S.stove.z, 0.9, 'Cook a meal', () => startAct('cook', 6));
  if (age >= 4) S.chairs.forEach((c, i) => add('chair' + i, c.x, c.z, 0.55, G.meal ? 'Sit down and eat the meal' : 'Sit at the table', () => sitAt(c, G.meal ? 'eat' : 'sit')));
  if (age >= 2) add('couch', S.couch.x, S.couch.z, 1.2, 'Sit on the couch & watch TV', () => sitAt(S.couch, 'tv'));
  if (age >= 3) add('books', S.books.x, S.books.z, 0.9, age < 6 ? 'Look at a picture book' : 'Read a book', () => startAct('read', 6));
  if (age >= 6) add('desk', S.desk.x, S.desk.z, 0.7, age < 18 ? 'Do your homework' : 'Work at the desk', () => sitAt(S.desk, 'study'));
  const bed = age < 3 ? W.crib : age < 18 ? W.kidBed : W.dblBed;
  if (age >= 3) add('bed', bed.x - (age < 18 ? 0.7 : 1.0), bed.z, 0.9, G.hour > 20 || G.hour < 6 || lf.needs.energy < 35 ? 'Go to sleep' : 'Take a nap', () => sleep(bed));
  if (age >= 4) add('bath', S.tub.x, S.tub.z, 1.2, 'Take a shower', () => startAct('shower', 6));
  if (age >= 3) add('toilet', S.toilet.x, S.toilet.z, 0.6, 'Use the toilet', () => startAct('toilet', 4));
  if (age >= 6) add('mail', S.mailbox.x, S.mailbox.z, 0.9, 'Check the mail', () => checkMail());
  if (age >= 3) for (const sw of W.swings) if (!sw.user) add('swing', sw.x, sw.z + 0.5, 0.8, 'Sit on the swing', () => startSwing(sw));
  if (age >= 6) add('hoop', S.hoop.x, S.hoop.z, 2.5, 'Shoot some hoops', () => shoot());
  if (age >= 5) {
    const open = h >= 7 && h < 15, col = age >= 18;
    if (age < 18 || lf.college) add('school', S.school.x, S.school.z, 1.8, open ? (col ? 'Go to college classes' : 'Go to school') : 'School is closed (open 7 AM – 3 PM)', () => goSchool(), open);
    else if (age < 30) add('school', S.school.x, S.school.z, 1.8, 'Enroll in college ($900 a year)', () => { lf.college = true; toast('You enrolled in college. Classes are 7 AM – 3 PM.'); AU.play('ui/level.mp3', { vol: 0.5 }); });
  }
  if (age >= 16 && age < 70) {
    const open = h >= 8 && h < 17;
    if (lf.job < 0 && !lf.retired) add('office', S.office.x, S.office.z, 1.8, open ? 'Apply for a job at Harbor & Co.' : 'The office is closed (8 AM – 5 PM)', () => applyJob(), open);
    else if (!lf.retired) add('office', S.office.x, S.office.z, 1.8, open ? `Go to work (${L.JOBS[lf.job].title})` : 'The office is closed (8 AM – 5 PM)', () => goWork(), open);
  }
  add('clinic', S.clinic.x, S.clinic.z, 1.8, age < 18 ? 'See the doctor (free for kids)' : 'See the doctor ($80)', () => clinic());
  // people
  for (const m of G.fam) if (m.agent && m.alive && m.agent.dist(G.me) < 1.4 && !m.agent.busy) {
    const verb = age < 4 ? 'Reach up to' : m.role === 'child' && m.age < 4 ? 'Play with' : 'Talk to';
    add('talk', m.agent.x, m.agent.z, 1.4, `${verb} ${relName(m)}`, () => talk(m));
  }
  const cand = G.cand;
  if (cand && cand.agent && cand.agent.dist(G.me) < 1.6) {
    const r = lf.candidate.rel;
    add('date', cand.agent.x, cand.agent.z, 1.6, r < 40 ? `Say hi to ${cand.name}` : r < 80 ? `Chat with ${cand.name}` : `Propose to ${cand.name} 💍`, () => romance());
  }
  return list;
}
function relName(m) {
  if (m.role === 'mom') return G.life.age < 13 ? 'Mom' : `your mom, ${m.name}`;
  if (m.role === 'dad') return G.life.age < 13 ? 'Dad' : `your dad, ${m.name}`;
  if (m.role === 'aunt') return `Aunt ${m.name}`;
  if (m.role === 'wife' || m.role === 'husband') return `${m.name} (your ${m.role})`;
  if (m.role === 'child') return `${m.name} (your ${m.girl ? 'daughter' : 'son'})`;
  return m.name;
}
function nearestSpot() {
  if (G.mode !== 'free') return null;
  const a = G.me; let best = null, bd = 1e9;
  for (const s of spots()) {
    const d = Math.hypot(s.x - a.x, s.z - a.z);
    if (d < s.r && d < bd) { bd = d; best = s; }
  }
  // a baby with nothing near can cry or doze off
  if (!best && G.life.age < 1.2) best = { id: 'babycry', label: G.life.needs.energy < 40 ? 'Doze off right here' : 'Cry for Mom or Dad', fn: () => G.life.needs.energy < 40 ? babyNap() : cry(true), ok: true };
  return best;
}
function interact() {
  if (G.mode !== 'free') { exitMode(); return; }
  if (G.me.p.plop > 0) return;
  const s = nearestSpot(); if (!s) return;
  if (s.ok === false) { AU.play('ui/no.mp3', { vol: 0.4 }); toast(s.label); return; }
  s.fn();
}
function face(x, z) { G.me.heading = Math.atan2(x - G.me.x, z - G.me.z); }
function startAct(kind, dur) {
  const a = G.me, S = W.spots, lf = G.life;
  G.mode = 'act'; G.act = { kind, t: 0, dur };
  const p = a.p;
  if (kind === 'snack') { face(S.fridge.x, S.fridge.z - 0.8); p.activity = 'Consume'; AU.play('doorOpen', { vol: 0.25, rate: 1.6, at: V3(S.fridge.x, 1, S.fridge.z) }); }
  if (kind === 'cook') { face(S.stove.x, S.stove.z - 0.8); p.activity = 'Interact'; p.activitySpeed = 0.8; AU.loop('cook', 'mp_fry', 0.5, { at: V3(S.stove.x, 1, S.stove.z - 0.6), bus: 'sfx' }); }
  if (kind === 'play') { p.activity = lf.age < 1 ? null : 'Interact'; AU.play(lf.age < 1.5 ? 'babyLaugh' : 'toddler', { vol: 0.8, at: V3(a.x, 0.4, a.z), bus: 'voice' }); }
  if (kind === 'read') { face(S.books.x, S.books.z + 0.5); p.activity = 'Idle_A'; AU.play('page', { vol: 0.5, at: V3(a.x, 1, a.z) }); }
  if (kind === 'shower') { fadeFor(dur, 'You took a shower.'); AU.loop('shower', 'sd_shower', 0.6, { bus: 'sfx' }); }
  if (kind === 'toilet') { fadeFor(dur, null); setTimeout(() => AU.play('flush_0', { vol: 0.6 }), 2500); }
}
function endAct() {
  const p = G.me.p, A = G.act, lf = G.life;
  p.activity = null; p.activitySpeed = 1;
  if (A) {
    if (A.kind === 'cook') { AU.loop('cook', 'mp_fry', 0); G.meal = { t: G.t, by: 'you' }; toast('You cooked a hot meal. Sit at the table to eat it.'); W.mealMesh && (W.mealMesh.visible = true); }
    if (A.kind === 'shower') { AU.loop('shower', 'sd_shower', 0); lf.needs.hygiene = 100; }
    if (A.kind === 'tub') { p.sitting = 0; p.sitAnim = null; G.me.x = W.spots.tub.x; G.me.z = W.spots.tub.z - 0.75; G.me.y = 0; }
  }
  G.mode = 'free'; G.act = null;
}
function updateAct(dt) {
  const A = G.act, lf = G.life, n = lf.needs; if (!A) return;
  A.t += dt;
  const k = dt / A.dur;
  if (A.kind === 'snack') { n.hunger = Math.min(100, n.hunger + 40 * k); if (Math.random() < dt * 1.5) AU.play('crunch', { vol: 0.35, at: V3(G.me.x, G.me.p.height * 0.9, G.me.z) }); }
  if (A.kind === 'play') { n.fun = Math.min(100, n.fun + 35 * k); if (lf.age < 1) { G.bounce = 0.25; } if (Math.random() < dt * 0.4) AU.play(lf.age < 1.5 ? (Math.random() < 0.5 ? 'babyLaugh' : 'babyCoo') : 'toddler', { vol: 0.7, at: V3(G.me.x, 0.4, G.me.z), bus: 'voice' }); }
  if (A.kind === 'read') { n.fun = Math.min(100, n.fun + 10 * k); lf.edu = Math.min(100, lf.edu + (lf.age < 18 ? 1.2 : 0.6) * k); if (Math.random() < dt * 0.5) AU.play('page', { vol: 0.4, at: V3(G.me.x, 1, G.me.z) }); }
  if (A.kind === 'cook') { n.hunger -= 0; }
  if (A.kind === 'toilet') n.hygiene = Math.min(100, n.hygiene + 8 * k);
  if (A.t >= A.dur) endAct();
}
// sitting somewhere (chairs, couch, desk, high chair)
function sitAt(s, why) {
  const a = G.me;
  G.mode = 'sit'; G.sit = { s, why, t: 0 };
  a.x = s.x; a.z = s.z; a.heading = s.face ?? a.heading; a.v = 0;
  a.p.sitting = 1;
  a.p.sitAnim = 'Sitting_Idle';
  if (why === 'highchair') { a.y = s.seatY - 0.02; a.p.sitting = 1; G.sit.wait = 0; summonParent('feed'); }
  if (why === 'tv') { W.tv.on = true; }
  if (why === 'eat') { G.sit.meal = true; }
}
function updateSit(dt) {
  const S = G.sit, lf = G.life, n = lf.needs, a = G.me; S.t += dt;
  a.v = 0;
  if (S.why === 'tv') { n.fun = Math.min(100, n.fun + 3 * dt); if (Math.random() < dt * 0.25) AU.play('v_murmur_' + ((Math.random() * 2) | 0), { vol: 0.3, at: V3(-0.5, 1, -2), lp: 2600, hp: 300 }); }
  if (S.why === 'study') { lf.edu = Math.min(100, lf.edu + 0.5 * dt * (lf.age < 18 ? 1 : 0.4)); n.fun -= 0.6 * dt; if (Math.random() < dt * 0.3) AU.play('page', { vol: 0.3, at: V3(a.x, 1, a.z) }); }
  if (S.why === 'eat' && G.meal) { a.p.sitAnim = 'Sitting_Talking'; n.hunger = Math.min(100, n.hunger + 12 * dt); if (Math.random() < dt) AU.play('crunch', { vol: 0.25, at: V3(a.x, 1, a.z) }); if (n.hunger >= 99) { G.meal = null; W.mealMesh && (W.mealMesh.visible = false); toast('That was delicious.'); } }
  if (S.why === 'highchair') {
    a.y = W.spots.highChair.seatY - 0.05;
    if (S.fed) { n.hunger = Math.min(100, n.hunger + 14 * dt); if (Math.random() < dt * 0.4) AU.play('babyCoo', { vol: 0.5, at: V3(a.x, 0.8, a.z), bus: 'voice' }); if (n.hunger >= 99) { S.fed = false; toast('Yum! All gone.'); } }
  }
}
function exitMode() {
  const a = G.me;
  if (G.mode === 'sit') {
    if (G.sit.why === 'tv') { W.tv.on = false; }
    a.p.sitting = 0; a.p.sitAnim = null;
    // step out in front of the seat
    const f = G.sit.s.face ?? a.heading;
    a.x += Math.sin(f) * 0.45; a.z += Math.cos(f) * 0.45; a.y = 0;
    if (G.sit.why === 'highchair') { a.x = W.spots.highChair.x + 0.5; a.y = 0; }
  }
  if (G.mode === 'act') { if (G.act?.kind === 'cook') AU.loop('cook', 'mp_fry', 0); endAct(); }
  if (G.mode === 'swing') { const sw = G.swing.sw; sw.user = null; a.p.sitting = 0; a.y = 0; a.x = sw.x; a.z = sw.z + 0.7; }
  if (G.mode === 'sleep') return;
  G.mode = 'free'; G.sit = null;
}

// sleep: lie down, fade out, wake at 7 AM
function sleep(bed) {
  const a = G.me, lf = G.life;
  G.mode = 'sleep';
  a.x = bed.x + (bed.w > 1.2 ? -0.35 : 0); a.z = bed.z + 0.1; a.y = bed.y; a.heading = Math.PI;
  a.p.lying = 1;
  AU.play('yawn', { vol: 0.6, rate: lf.age < 13 ? 1.3 : 1, at: V3(a.x, 0.8, a.z), bus: 'voice' });
  const night = G.hour >= 19 || G.hour < 5;
  const hours = night ? ((24 - G.hour + 7) % 24) : 2;
  G.sleepPlan = { hours, wake: night ? 7 : (G.hour + 2) % 24, t: 0 };
  setFade(1, 1.2);
  setTimeout(() => {
    if (G.mode !== 'sleep') return;
    lf.needs.energy = night ? 100 : Math.min(100, lf.needs.energy + 45);
    lf.needs.hunger = Math.max(15, lf.needs.hunger - hours * 3);
    lf.needs.hygiene = Math.max(10, lf.needs.hygiene - hours * 2);
    lf.health = Math.min(maxHealth(), lf.health + hours * 1.5);
    advanceClock(hours);
    if (lf.age >= 85 && Math.random() < L.qx(lf.age) * 0.35) { die(L.causeOfDeath(107, 50).includes('peace') ? 'Old age — died peacefully in their sleep' : 'Died peacefully in their sleep'); return; }
    toast(night ? `Good morning! You slept ${Math.round(hours)} hours.` : 'You had a nice nap.');
    a.p.lying = 0; a.y = 0; a.x = bed.x - (bed.w || 0.8) / 2 - 0.45; a.z = bed.z - 0.3; G.mode = 'free';
    setFade(0, 1.2);
    if (night) AU.play('bird_' + ((Math.random() * 3) | 0), { vol: 0.5, bus: 'amb' });
  }, Q.has('manual') ? 0 : 2200);
}
function babyNap() {
  const a = G.me; G.mode = 'sleep'; a.p.lying = 1;
  AU.play('babyCoo', { vol: 0.4, at: V3(a.x, 0.3, a.z), bus: 'voice' });
  setFade(1, 1.5);
  setTimeout(() => {
    if (G.mode !== 'sleep') return;
    const night = G.hour >= 19 || G.hour < 5, hrs = night ? ((24 - G.hour + 7) % 24) : 2.5;
    advanceClock(hrs);
    const lf = G.life; lf.needs.energy = 100; lf.needs.hunger = Math.max(20, lf.needs.hunger - 15);
    // a parent will have moved you to the crib
    if (G.fam.some(m => m.agent && (m.role === 'mom' || m.role === 'dad' || m.role === 'aunt'))) { a.x = W.crib.x - 0.7; a.z = W.crib.z; toast(night ? 'Morning! Someone tucked you into your crib last night.' : 'You woke up from your nap in your crib.'); }
    a.p.lying = 0; a.y = 0; G.mode = 'free'; setFade(0, 1.2);
  }, Q.has('manual') ? 0 : 2400);
}
function advanceClock(h) { G.hour += h; while (G.hour >= 24) { G.hour -= 24; G.dayN++; } }
const maxHealth = () => { const a = G.life.age; return a < 50 ? 100 : clamp(100 - (a - 50) * 0.9, 35, 100); };

// swings: pump by pressing forward/back in time, Space pumps too
function startSwing(sw) {
  G.mode = 'swing'; G.swing = { sw, pump: 0 }; sw.user = G.me;
  G.me.p.sitting = 1; G.me.p.sitAnim = 'Sitting_Idle';
  G.me.heading = sw.ry + Math.PI;
}
function pumpSwing() { const sw = G.swing.sw; sw.vel += (sw.vel >= 0 ? 1 : -1) * 0.45; }
function updateSwing(dt) {
  const sw = G.swing.sw, a = G.me, lf = G.life;
  if (key('KeyW')) sw.vel += Math.sign(sw.vel || 1) * 0.9 * dt * (sw.ang * sw.vel >= 0 ? 1 : 0.3);
  sw.vel -= 9.81 / sw.len * Math.sin(sw.ang) * dt; sw.vel *= 1 - 0.12 * dt; sw.ang += sw.vel * dt;
  sw.ang = clamp(sw.ang, -1.1, 1.1);
  sw.piv.rotation.x = sw.ang;
  // sit on the seat
  const sy = sw.topY - Math.cos(sw.ang) * sw.len, sz = sw.z + Math.sin(sw.ang) * sw.len;
  const p = a.p;
  a.x = sw.x; a.z = sz; a.y = sy - p.height * 0.27 + 0.03;
  a.heading = 0;
  lf.needs.fun = Math.min(100, lf.needs.fun + 2.5 * dt);
  if (Math.abs(sw.ang) > 0.25 && Math.sign(sw.vel) !== Math.sign(G.swing.lastV || 0)) AU.play('swing', { vol: 0.3, at: V3(sw.x, sw.topY, sw.z) });
  if (Math.abs(sw.ang) > 0.6 && Math.random() < dt * 0.3) AU.play(lf.age < 13 ? (lf.girl ? 'laughF' : 'laughM') : 'laughM', { vol: 0.4, rate: lf.age < 13 ? 1.3 : 1, at: V3(a.x, a.y + 1, a.z), bus: 'voice' });
  G.swing.lastV = sw.vel;
  if (key('KeyS') && Math.abs(sw.ang) < 0.25) exitMode();
}
function settleSwings(dt) {
  for (const sw of W.swings) if (sw.user !== G.me) { sw.vel -= 9.81 / sw.len * Math.sin(sw.ang) * dt; sw.vel *= 1 - 0.6 * dt; sw.ang += sw.vel * dt; sw.piv.rotation.x = sw.ang; }
}

// basketball
function shoot() {
  const a = G.me, lf = G.life, S = W.spots, rim = S.hoop.rim;
  face(rim.x, rim.z);
  a.p.once('OverhandThrow', 0.15, 1);
  G.mode = 'act'; G.act = { kind: 'shoot', t: 0, dur: 1.4 };
  const d = Math.hypot(rim.x - a.x, rim.z - a.z);
  const skill = clamp(0.12 + (lf.age - 6) * 0.03 + lf.fit * 0.002 - d * 0.03, 0.03, lf.age > 70 ? 0.25 : 0.62);
  const made = Math.random() < skill;
  const ball = W.ball;
  setTimeout(() => {
    const from = V3(a.x, a.y + a.p.height * 1.05, a.z);
    const to = made ? rim.clone() : rim.clone().add(V3(rnd(-0.5, 0.5), rnd(0, 0.3), rnd(-0.3, 0.4)));
    const T = 0.9 + d * 0.04;
    ball.flight = { from, to, T, t: 0, made };
  }, 500);
  lf.needs.fun = Math.min(100, lf.needs.fun + 6); lf.fit = Math.min(100, lf.fit + 0.4); lf.needs.energy -= 1.5;
}
function updateBall(dt) {
  const b = W.ball; if (!b) return;
  if (b.flight) {
    const f = b.flight; f.t += dt; const u = Math.min(1, f.t / f.T);
    b.mesh.position.lerpVectors(f.from, f.to, u); b.mesh.position.y += Math.sin(u * Math.PI) * 1.6;
    if (u >= 1) {
      b.flight = null;
      AU.play(f.made ? 'mp_bounce_0' : 'mp_rim_0', { vol: 0.6, at: f.to });
      if (f.made) { toast('Swish! 🏀'); AU.play('sd_hurray', { vol: 0.15, at: f.to }); }
      b.v.set(rnd(-1, 1), -1, rnd(0.5, 2)); b.mesh.position.copy(f.to);
    }
    return;
  }
  // a rolling, bouncing ball you can kick around
  const p = b.mesh.position;
  b.v.y -= 9.81 * dt; p.addScaledVector(b.v, dt);
  const g = groundAt(p.x, p.z, p.y, 0.05) + b.r;
  if (p.y < g) { p.y = g; if (b.v.y < -1.2) AU.play('mp_bounce_' + ((Math.random() * 2) | 0), { vol: clamp(-b.v.y * 0.1, 0.05, 0.4), at: p.clone() }); b.v.y = -b.v.y * 0.55; b.v.x *= 0.98; b.v.z *= 0.98; if (Math.abs(b.v.y) < 0.4) b.v.y = 0; }
  b.v.x *= 1 - 0.7 * dt; b.v.z *= 1 - 0.7 * dt;
  const q = { x: p.x, z: p.z }; collide(q, b.r, p.y - b.r, 0.02); if (q.x !== p.x) b.v.x *= -0.6; if (q.z !== p.z) b.v.z *= -0.6; p.x = q.x; p.z = q.z;
  b.mesh.rotation.x += b.v.z * dt / b.r; b.mesh.rotation.z -= b.v.x * dt / b.r;
  // kick it by walking into it
  const a = G.me, d = Math.hypot(p.x - a.x, p.z - a.z);
  if (d < a.r + b.r + 0.02 && p.y < 0.6) {
    const kx = (p.x - a.x) / (d || 1), kz = (p.z - a.z) / (d || 1), s = Math.max(1.2, a.v * 1.6);
    b.v.x = kx * s; b.v.z = kz * s; b.v.y = a.v > 2 ? 1.5 : 0.4; p.x = a.x + kx * (a.r + b.r + 0.03); p.z = a.z + kz * (a.r + b.r + 0.03);
    if (G.life.age < 5) { G.life.needs.fun = Math.min(100, G.life.needs.fun + 3); if (Math.random() < 0.3) AU.play(G.life.age < 1.5 ? 'babyLaugh' : 'toddler', { vol: 0.6, at: V3(a.x, 0.4, a.z), bus: 'voice' }); }
    AU.play('mp_bounce_1', { vol: 0.2, rate: 1.4, at: p.clone() });
  }
}

// school, work, clinic, mail
function goSchool() {
  const lf = G.life, col = lf.age >= 18;
  AU.play('school_bell', { vol: 0.7 });
  fadeFor(3, null, () => {
    const end = 15.25;
    const hrs = Math.max(1, end - G.hour); advanceClock(hrs);
    const gain = col ? 9 : lf.age < 9 ? 4 : 6;
    lf.edu = Math.min(100, lf.edu + gain * (0.6 + lf.needs.energy / 250));
    lf.schoolDays++; lf.needs.social = Math.min(100, lf.needs.social + 30); lf.needs.fun = Math.max(0, lf.needs.fun - 8); lf.needs.hunger = Math.max(5, lf.needs.hunger - 20); lf.needs.energy = Math.max(5, lf.needs.energy - 15);
    if (col) lf.money -= 300;
    const grade = lf.edu > 85 ? 'A' : lf.edu > 70 ? 'B' : lf.edu > 55 ? 'C' : lf.edu > 40 ? 'D' : 'F';
    const what = col ? ['a lecture on economics', 'a chemistry lab', 'a group project', 'an exam'] : lf.age < 9 ? ['finger painting', 'learning to read', 'counting to 100', 'recess on the monkey bars'] : lf.age < 13 ? ['fractions', 'a science fair project', 'a spelling bee', 'gym class dodgeball'] : ['algebra', 'a history essay', 'biology', 'band practice'];
    toast(`School day: ${what[(Math.random() * what.length) | 0]}. Grades so far: ${grade}.`);
    AU.play('ui/level.mp3', { vol: 0.35 });
    if (col && lf.schoolDays % 4 === 0 && lf.edu > 80 && !lf.degree) { lf.degree = true; lf.college = false; logEvent('Graduated from college with a degree.'); celebrate('You graduated from college! 🎓'); }
  });
}
function applyJob() {
  const lf = G.life;
  const level = lf.degree ? 2 : lf.edu > 70 ? 1 : 0;
  lf.job = level; lf.jobXP = 0;
  celebrate(`You got hired at Harbor & Co. as ${L.JOBS[level].title}! Work hours: 8 AM – 5 PM.`);
  logEvent(`Started working at Harbor & Co. as ${L.JOBS[level].title}.`);
}
function goWork() {
  const lf = G.life;
  AU.play('office_typing', { vol: 0.4 });
  fadeFor(3, null, () => {
    const hrs = Math.max(1, 17.25 - G.hour); advanceClock(hrs);
    const J = L.JOBS[lf.job], pay = Math.round(J.pay * (hrs / 8) * (0.9 + Math.random() * 0.2));
    lf.money += pay; lf.workDays++; lf.jobXP += 1 + lf.edu / 100 + (lf.needs.energy > 50 ? 0.5 : 0);
    lf.needs.energy = Math.max(5, lf.needs.energy - 25); lf.needs.fun = Math.max(0, lf.needs.fun - 12); lf.needs.hunger = Math.max(5, lf.needs.hunger - 25); lf.needs.social = Math.min(100, lf.needs.social + 15);
    AU.play('coins', { vol: 0.5 });
    let msg = `Work day done. You earned $${pay}.`;
    if (lf.jobXP > 4 + lf.job * 2.5 && lf.job < L.JOBS.length - 1) { lf.job++; lf.jobXP = 0; msg = `You were promoted to ${L.JOBS[lf.job].title}! 🎉`; logEvent(`Promoted to ${L.JOBS[lf.job].title}.`); AU.play('m_applause', { vol: 0.4 }); }
    toast(msg);
  });
}
function clinic() {
  const lf = G.life;
  if (lf.age >= 18 && lf.money < 80) { toast('You can’t afford the doctor ($80).'); return; }
  AU.play('heart_beep', { vol: 0.5 });
  fadeFor(3, null, () => { if (lf.age >= 18) lf.money -= 80; lf.health = Math.min(maxHealth(), lf.health + 35); advanceClock(1.5); toast(lf.health > 80 ? 'The doctor says you’re healthy.' : 'The doctor treated you. You feel better.'); });
}
function checkMail() {
  const lf = G.life, r = Math.random();
  AU.play('doorClose', { vol: 0.25, rate: 2.2, at: V3(W.spots.mailbox.x, 1, W.spots.mailbox.z) });
  if ((G.mailDay || -1) === G.dayN) { toast('Nothing new in the mailbox today.'); return; }
  G.mailDay = G.dayN;
  if (r < 0.3) { const amt = lf.age < 18 ? 20 : 50; lf.money += amt; toast(`A card from Grandma with $${amt} inside!`); }
  else if (r < 0.55 && lf.age >= 18) { const bill = Math.round(80 + Math.random() * 150); lf.money -= bill; toast(`A utility bill: -$${bill}.`); }
  else if (r < 0.75) toast('Just junk mail and coupons.');
  else toast(lf.age < 18 ? 'A postcard from a friend on vacation.' : 'A letter from an old friend. It made you smile.'), lf.needs.social = Math.min(100, lf.needs.social + 15);
}

// family talk & romance
function talk(m) {
  const lf = G.life, a = m.agent;
  face(a.x, a.z); a.heading = Math.atan2(G.me.x - a.x, G.me.z - a.z); a.lookAtMe = 4; a.wait = Math.max(a.wait, 3);
  const pos = V3(a.x, a.p.height * 0.9, a.z);
  if (m.role === 'child' && m.age < 1.5) AU.play('babyLaugh', { vol: 0.8, at: pos, bus: 'voice' });
  else if (m.role === 'child' && m.age < 4) AU.play('toddler', { vol: 0.8, at: pos, bus: 'voice' });
  else AU.play(m.girl ? 'laughF' : 'laughM', { vol: 0.6, at: pos, bus: 'voice', rate: m.age < 13 ? 1.25 : 1 });
  if (lf.age < 4) { G.me.p.face.smile = 1; AU.play(lf.age < 1.5 ? 'babyLaugh' : 'toddler', { vol: 0.8, at: V3(G.me.x, 0.4, G.me.z), bus: 'voice', delay: 0.6 }); }
  lf.needs.social = Math.min(100, lf.needs.social + 18); lf.needs.fun = Math.min(100, lf.needs.fun + 8);
  m.rel = Math.min(100, (m.rel || 50) + 3);
  const lines = lf.age < 5 ? ['gave you a big hug', 'tickled you until you giggled', 'read you a story', 'played peek-a-boo with you'] : lf.age < 13 ? ['asked about your day', 'helped you with a puzzle', 'told you a funny story', 'gave you a high five'] : lf.age < 18 ? ['asked about school', 'gave you some advice', 'laughed at your joke', 'talked about the future'] : ['caught up with you over coffee', 'shared an old memory', 'laughed together', 'talked about life'];
  toast(`${relName(m).replace(/^./, c => c.toUpperCase())} ${lines[(Math.random() * lines.length) | 0]}.`);
}
function romance() {
  const lf = G.life, c = lf.candidate, m = G.cand;
  if ((G.romCD || 0) > 0) { toast(`${c.name} is busy right now.`); return; }
  G.romCD = 6;
  face(m.agent.x, m.agent.z); m.agent.heading = Math.atan2(G.me.x - m.agent.x, G.me.z - m.agent.z); m.agent.wait = 8; m.agent.lookAtMe = 6;
  if (c.rel >= 80) {
    if (lf.money < 500) { toast('You want to propose — but you need $500 for a ring first.'); return; }
    lf.money -= 500;
    if (Math.random() < 0.85) {
      AU.play('church_bells', { vol: 0.6 }); AU.play('m_applause', { vol: 0.4, delay: 1 });
      lf.married = true; lf.partner = { name: c.name, girl: c.girl };
      m.role = c.girl ? 'wife' : 'husband'; m.rel = 90; m.home = true;
      G.fam.push(m); G.cand = null; lf.candidate = null;
      celebrate(`${c.name} said YES! 💍 You got married. ${c.name} moved in with you.`);
      logEvent(`Married ${c.name}.`);
    } else { toast(`${c.name} said they weren’t ready… maybe later.`); c.rel = 60; }
    return;
  }
  c.rel = Math.min(100, c.rel + rnd(8, 16));
  AU.play(c.girl ? 'laughF' : 'laughM', { vol: 0.6, at: V3(m.agent.x, 1.5, m.agent.z), bus: 'voice' });
  lf.needs.social = Math.min(100, lf.needs.social + 20); lf.needs.fun = Math.min(100, lf.needs.fun + 10);
  toast(c.rel < 40 ? `You and ${c.name} talked for a while. (Relationship ${Math.round(c.rel)}%)` : c.rel < 80 ? `You and ${c.name} are dating! ❤️ (Relationship ${Math.round(c.rel)}%)` : `You’re in love with ${c.name}. Maybe it’s time to propose… (needs $500 for a ring)`);
  if (c.rel >= 40 && !c.dating) { c.dating = true; logEvent(`Started dating ${c.name}.`); }
}

// ------------------------------------------------------------------ parents' care (baby & toddler)
function summonParent(why) {
  const lf = G.life;
  if (lf.age >= 5 && why !== 'feed') return;
  const carers = G.fam.filter(m => m.agent && m.alive && (m.role === 'mom' || m.role === 'dad' || m.role === 'aunt' || (lf.age >= 18 && false)) && m.home);
  if (!carers.length) { if (why === 'feed') toast('No one is home to feed you.'); return; }
  carers.sort((x, y) => (x.agent.task ? 1 : 0) - (y.agent.task ? 1 : 0) || x.agent.dist(G.me) - y.agent.dist(G.me));
  const c = carers[0].agent;
  if (c.task && c.task.kind === 'care') return;
  c.task = { kind: 'care', why, t: 0, phase: 'go' };
  c.path = null;
  if (c.asleep) { c.asleep = false; c.p.lying = 0; c.y = 0; c.task.delay = 2.5; }
}
function careNeed() {
  const n = G.life.needs;
  const list = [['hunger', n.hunger], ['hygiene', n.hygiene + 10], ['energy', n.energy + 5], ['fun', n.fun + 15]].sort((a, b) => a[1] - b[1]);
  return list[0][0];
}
function updateCare(c, dt) {
  const T = c.task, me = G.me, lf = G.life, n = lf.needs;
  if (T.delay > 0) { T.delay -= dt; return; }
  if (T.phase === 'go') {
    const target = T.why === 'feed' ? { x: W.spots.highChair.x + 0.55, z: W.spots.highChair.z } : { x: me.x, z: me.z };
    if (walkTo(c, target.x, target.z, dt, 0.5 + me.r, true)) {
      c.heading = Math.atan2(me.x - c.x, me.z - c.z);
      if (T.why === 'feed') { T.phase = 'feed'; T.t = 0; c.p.activity = 'Interact'; c.p.activitySpeed = 0.7; G.sit && (G.sit.fed = true); AU.play(c.m.girl ? 'helloF' : 'helloM', { vol: 0.5, at: V3(c.x, 1.6, c.z), bus: 'voice' }); return; }
      if (T.why === 'fetch' || lf.age >= 1.2) { T.phase = 'pickup'; T.t = 0; }
      else { T.phase = 'pickup'; T.t = 0; }
      c.p.once('PickUp_Table', 0.15, 1.1);
    }
    return;
  }
  if (T.phase === 'feed') { T.t += dt; if (G.mode !== 'sit' || n.hunger >= 99 || T.t > 12) { c.p.activity = null; c.task = null; } return; }
  if (T.phase === 'pickup') {
    T.t += dt;
    if (T.t > 0.6) {
      // up into their arms
      if (G.mode !== 'free' && G.mode !== 'held') exitMode();
      G.mode = 'held'; G.holder = c; c.carry = me; me.p.held = true; G.crying = 0;
      T.phase = 'decide'; T.t = 0;
      AU.play('babyCoo', { vol: 0.6, at: V3(me.x, 1.2, me.z), bus: 'voice' });
    }
    return;
  }
  if (T.phase === 'decide') {
    const need = T.why === 'fetch' ? 'fetch' : careNeed();
    T.need = need; T.t = 0;
    if (need === 'hunger') { T.phase = 'bottle'; toast(`${relName(c.m).replace(/^./, s => s.toUpperCase())} is feeding you.`); }
    else if (need === 'hygiene') { T.phase = 'carry'; T.dest = { x: W.parentsBed.x + 1.0, z: W.parentsBed.z - 0.2 }; T.then = 'change'; }
    else if (need === 'energy') { T.phase = 'carry'; T.dest = { x: W.crib.x - 0.65, z: W.crib.z }; T.then = 'crib'; }
    else if (need === 'fetch') { T.phase = 'carry'; T.dest = { x: -2.0, z: -3.0 }; T.then = 'putdown'; toast('Not so fast! You were carried back home.'); }
    else { T.phase = 'cuddle'; }
    return;
  }
  if (T.phase === 'bottle') { T.t += dt; n.hunger = Math.min(100, n.hunger + 16 * dt); if (Math.random() < dt * 0.6) AU.play('babyCoo', { vol: 0.4, at: V3(me.x, 1.2, me.z), bus: 'voice' }); if (n.hunger >= 99) { T.phase = careNeed() === 'hunger' || T.t > 15 ? 'putdown' : 'decide2'; } return; }
  if (T.phase === 'decide2') { T.phase = n.energy < 40 ? 'carry' : n.hygiene < 50 ? 'carry' : 'putdown'; if (T.phase === 'carry') { T.dest = n.energy < 40 ? { x: W.crib.x - 0.65, z: W.crib.z } : { x: W.parentsBed.x + 1.0, z: W.parentsBed.z - 0.2 }; T.then = n.energy < 40 ? 'crib' : 'change'; } return; }
  if (T.phase === 'cuddle') { T.t += dt; G.bounce = 0.2; n.fun = Math.min(100, n.fun + 10 * dt); n.social = Math.min(100, n.social + 10 * dt); if (Math.random() < dt * 0.5) AU.play('babyLaugh', { vol: 0.7, at: V3(me.x, 1.2, me.z), bus: 'voice' }); if (T.t > 5) T.phase = 'putdown'; return; }
  if (T.phase === 'carry') { if (walkTo(c, T.dest.x, T.dest.z, dt, 0.25, false)) { T.phase = T.then; T.t = 0; c.p.activity = 'Interact'; c.p.activitySpeed = 0.7; } return; }
  if (T.phase === 'change') { T.t += dt; G.mode = 'held'; if (T.t > 0.3) { me.p.held = false; me.p.lying = 1; me.x = W.parentsBed.x + 0.3; me.z = W.parentsBed.z - 0.3; me.y = W.parentsBed.y; me.heading = Math.PI / 2; } n.hygiene = Math.min(100, n.hygiene + 25 * dt); if (T.t > 4.5) { c.p.activity = null; me.p.lying = 0; T.phase = 'pickup2'; T.t = 0; toast('Fresh diaper!'); } return; }
  if (T.phase === 'pickup2') { me.p.held = true; T.phase = 'carry'; T.dest = { x: -2.0, z: -3.0 }; T.then = 'putdown'; return; }
  if (T.phase === 'crib') {
    c.p.activity = null; c.carry = null; me.p.held = false; G.holder = null;
    me.x = W.crib.x; me.z = W.crib.z + 0.1; me.y = W.crib.y; me.heading = Math.PI;
    c.task = null;
    toast('Into the crib for a nap…'); babyNap(); return;
  }
  if (T.phase === 'putdown') {
    c.p.once('PickUp_Table', 0.15, 1.1);
    c.carry = null; me.p.held = false; G.holder = null; G.mode = 'free';
    me.x = c.x + Math.sin(c.heading) * 0.5; me.z = c.z + Math.cos(c.heading) * 0.5; me.y = groundAt(me.x, me.z, 2, 2);
    const q = { x: me.x, z: me.z }; collide(q, me.r, 0, 0.1); me.x = q.x; me.z = q.z;
    c.task = null; c.p.activity = null; c.wait = 3;
  }
}
// walk an NPC along the nav graph; returns true when there
function walkTo(a, x, z, dt, near = 0.35, hurry = false) {
  if (!a.path || !a.goal || Math.hypot(a.goal[0] - x, a.goal[1] - z) > 0.6) { a.path = route(a.x, a.z, x, z); a.goal = [x, z]; a.stuck = 0; }
  const wp = a.path[0];
  if (!wp) return true;
  const dx = wp[0] - a.x, dz = wp[1] - a.z, d = Math.hypot(dx, dz);
  const last = a.path.length === 1;
  if (d < (last ? near : 0.4)) { a.path.shift(); if (!a.path.length) { a.move(0, 0, 0, dt); return true; } return false; }
  const spd = L.walkSpeed(a.p.age) * (hurry ? 1.6 : 1) * (a.carry ? 0.85 : 1);
  const moved = a.move(dx / d, dz / d, spd, dt);
  if (moved < spd * dt * 0.2) { a.stuck += dt; if (a.stuck > 1.5) { a.path = null; a.x += rnd(-0.2, 0.2); a.z += rnd(-0.2, 0.2); } } else a.stuck = 0;
  return false;
}

// ------------------------------------------------------------------ NPC daily life
const HOME_SPOTS = () => [
  { x: W.spots.couch.x + 0.05, z: W.spots.couch.z + 0.5, sit: W.spots.couch, what: 'couch' },
  { x: W.spots.stove.x, z: W.spots.stove.z, face: [W.spots.stove.x, -4.9], act: 'Interact', what: 'cook' },
  { x: W.spots.chairs[2].x, z: W.spots.chairs[2].z, sit: W.spots.chairs[2], what: 'table' },
  { x: W.spots.books.x, z: W.spots.books.z, face: [W.spots.books.x, 1], act: 'Idle_A', what: 'books' },
  { x: W.spots.sink.x, z: W.spots.sink.z, face: [W.spots.sink.x, -4.9], act: 'Interact', what: 'dishes' },
  { x: 0, z: 6.5, what: 'yard', act: 'Farm_Watering' },
  { x: -4.6, z: -1.0, what: 'living', act: 'Idle_TalkingPhone' },
];
function npcBrain(m, dt) {
  const a = m.agent; if (!a) return;
  const lf = G.life, h = G.hour;
  if (a.task && a.task.kind === 'care') { updateCare(a, dt); return; }
  const adult = m.age >= 18;
  // carrying the baby: walking pose
  a.p.activity = a.carry ? 'Walk_Carry' : a.p.activity;
  // night: sleep in bed
  const bedtime = adult ? (h >= 22.5 || h < 6.5) : (h >= 20.5 || h < 7);
  if (bedtime) {
    const bed = (m.role === 'mom' || m.role === 'dad' || m.role === 'aunt') ? W.parentsBed : (m.role === 'wife' || m.role === 'husband') ? W.dblBed : W.parentsBed;
    const bx = bed.x + (m.role === 'mom' || m.role === 'wife' ? -0.35 : 0.35), bz = bed.z;
    if (!a.asleep) {
      if (a.sitting) standUp(a);
      if (walkTo(a, bed.x + (bed === W.dblBed ? -1.0 : 1.0), bz - 0.3, dt, 0.35)) { a.asleep = true; a.p.lying = 1; a.x = bx; a.z = bz + 0.1; a.y = bed.y; a.heading = Math.PI; }
    }
    return;
  }
  if (a.asleep) { a.asleep = false; a.p.lying = 0; a.y = 0; a.x = W.parentsBed.x + 1.1; a.z = W.parentsBed.z; }
  // work days
  const works = m.job && adult && m.age < 65 && !(m.role === 'mom' && lf.age < 5 && !G.fam.find(x => x.role === 'dad' && x.alive) === false && lf.age < 5);
  const atWork = works && h >= 8 && h < 17 && !(m.bereaved > G.t) && !(m.role === 'mom' && lf.age < 5) && !(m.role === 'dad' && lf.age < 5 && !G.fam.some(x => x.role === 'mom' && x.alive));
  if (atWork) {
    if (a.sitting) standUp(a);
    if (m.home) { if (walkTo(a, 46, -13.1, dt, 1.0)) { m.home = false; a.p.obj.visible = false; } }
    return;
  }
  if (!m.home) { m.home = true; a.p.obj.visible = true; a.x = 44; a.z = -13.1; a.path = null; }
  // a toddler or baby who wandered off gets fetched
  if (lf.age < 4.5 && (m.role === 'mom' || m.role === 'dad' || m.role === 'aunt') && G.mode === 'free' && !insideHouse(G.me.x, G.me.z) && !a.asleep && Math.random() < dt * (a.dist(G.me) < 8 ? 0.5 : 0.07)) {
    if (!G.fam.some(f => f.agent?.task?.kind === 'care')) { a.task = { kind: 'care', why: 'fetch', t: 0, phase: 'go' }; a.path = null; return; }
  }
  // check on the baby now and then
  if (lf.age < 1.2 && (m.role === 'mom' || m.role === 'aunt' || (m.role === 'dad' && !G.fam.some(f => f.role === 'mom' && f.alive && f.home))) && G.mode === 'free') {
    const n = lf.needs;
    if (Math.min(n.hunger, n.hygiene + 10, n.energy, n.fun + 10) < 22 && !G.fam.some(f => f.agent?.task?.kind === 'care')) { summonParent('check'); return; }
  }
  // look at you when you call
  if (a.lookAtMe > 0) { a.lookAtMe -= dt; if (!a.sitting) { a.move(0, 0, 0, dt); a.heading += wrap(Math.atan2(G.me.x - a.x, G.me.z - a.z) - a.heading) * (1 - Math.exp(-5 * dt)); } return; }
  // a little life of their own: pick a spot, go there, do the thing for a while
  if (!a.doing) {
    a.wait -= dt;
    if (a.wait > 0) { a.move(0, 0, 0, dt); return; }
    const opts = HOME_SPOTS().filter(s => !(s.what === 'yard' && (h < 8 || h > 19)) && !G.fam.some(f => f !== m && f.agent?.doing === s.what));
    if (m.role === 'child') { childBrain(m, dt); return; }
    const s = a.forceCook ? HOME_SPOTS()[1] : opts[(Math.random() * opts.length) | 0];
    if (a.forceCook) { a.forceCook = false; a.cooking = true; a.doing = s.what; a.spot = s; a.doT = 9; }
    if (!a.cooking) { a.doing = s.what; a.spot = s; a.doT = rnd(10, 25); }
    if (s.what === 'cook' && !G.meal && Math.random() < 0.7) a.cooking = true;
  }
  const s = a.spot;
  if (!a.there) {
    if (walkTo(a, s.x, s.z, dt, 0.3)) {
      a.there = true;
      if (s.sit) { a.x = s.sit.x; a.z = s.sit.z; a.heading = s.sit.face; a.p.sitting = 1; a.p.sitAnim = s.what === 'couch' ? 'Sitting_Idle' : 'Sitting_Talking'; a.sitting = true; if (s.what === 'couch') W.tv.on = true; }
      else { if (s.face) a.heading = Math.atan2(s.face[0] - a.x, s.face[1] - a.z); a.p.activity = s.act; }
      if (a.cooking) AU.loop('cook' + m.id, 'mp_fry', 0.4, { at: V3(W.spots.stove.x, 1, W.spots.stove.z - 0.5), bus: 'sfx' });
    }
  } else {
    a.doT -= dt; a.move(0, 0, 0, dt);
    if (a.doT < 0) {
      if (a.cooking) { a.cooking = false; G.meal = { t: G.t, by: m.name }; W.mealMesh && (W.mealMesh.visible = true); AU.loop('cook' + m.id, 'mp_fry', 0); if (G.life.age >= 4) toast(`${relName(m).replace(/^./, c => c.toUpperCase())} made dinner. Sit at the table to eat.`); }
      if (s.what === 'couch' && !(G.mode === 'sit' && G.sit?.why === 'tv')) W.tv.on = false;
      standUp(a); a.doing = null; a.there = false; a.wait = rnd(1, 4); a.p.activity = null;
    }
  }
}
function standUp(a) { if (a.cooking) { a.cooking = false; AU.loop('cook' + a.m.id, 'mp_fry', 0); } if (a.sitting || a.p.sitting) { a.p.sitting = 0; a.sitting = false; a.x += Math.sin(a.heading) * 0.45; a.z += Math.cos(a.heading) * 0.45; a.y = 0; } a.doing = null; a.there = false; a.p.activity = null; }
function childBrain(m, dt) {
  const a = m.agent;
  const pts = m.age < 1 ? [[-2, -3.5], [-3, -2.5], [-1.5, -3.8]] : m.age < 5 ? [[-2, -3.5], [3, 3], [-4, -1], [2, -2.5]] : [[3.8, 3], [-3, -2], [0, 7], [5, 7.5], [-4.6, -2]];
  const p = pts[(Math.random() * pts.length) | 0];
  a.doing = 'wander'; a.spot = { x: p[0] + rnd(-0.5, 0.5), z: p[1] + rnd(-0.5, 0.5), what: 'wander', act: m.age >= 1 && m.age < 5 && Math.random() < 0.3 ? null : null };
  a.doT = rnd(5, 12);
  if (m.age < 1.2 && Math.random() < 0.3) AU.play('babyCoo', { vol: 0.5, at: V3(a.x, 0.3, a.z), bus: 'voice' });
  if (m.age >= 1.2 && m.age < 4 && Math.random() < 0.3) AU.play('toddler', { vol: 0.5, at: V3(a.x, 0.6, a.z), bus: 'voice' });
}

// ------------------------------------------------------------------ life over time
function tickLife(dt) {
  const lf = G.life, n = lf.needs, age = lf.age;
  const yrs = dt / yearSec();
  const prevAge = lf.age;
  lf.age += yrs;
  // grow: reshape the body every 0.05 years for little ones, every 0.25 later
  const step = lf.age < 4 ? 0.04 : lf.age < 20 ? 0.12 : 0.5;
  if (Math.floor(lf.age / step) !== Math.floor(prevAge / step)) { G.P.setAge(lf.age); }
  // birthdays and stages
  if (Math.floor(lf.age) > lf.lastBday) { lf.lastBday = Math.floor(lf.age); birthday(lf.lastBday); }
  const st = L.stageAt(lf.age);
  if (st.id !== lf.seenStage) { lf.seenStage = st.id; stageCard(); AU.MUSIC.setMood(st.mood); setBedFor(lf.age); }
  for (const ms of L.MILESTONES) if (lf.age >= ms.age && prevAge < ms.age) { toast(ms.text, 7); logEvent(ms.text.replace(/^You /, 'Age ' + Math.floor(ms.age) + ': ')); }
  // needs drain (per real second, scaled so a day is a day)
  const k = dt * 180 / daySec();
  const baby = age < 2 ? 1.5 : 1, old = age > 75 ? 1.2 : 1;
  const resting = G.mode === 'sleep' || G.mode === 'held';
  n.hunger -= 0.5 * baby * k;
  n.energy -= (resting ? -1.2 : 0.55 * baby * old * (G.me.v > L.walkSpeed(age) * 1.2 ? 2 : 1)) * k;
  n.fun -= 0.38 * k * (G.mode === 'sit' && G.sit?.why === 'tv' ? 0 : 1);
  n.hygiene -= 0.28 * k * (G.me.v > 2 ? 1.5 : 1);
  n.social -= 0.25 * k;
  for (const q in n) n[q] = clamp(n[q], 0, 100);
  // health follows how you live (and age)
  const mh = maxHealth();
  if (n.hunger <= 0) lf.health -= 0.9 * k;
  if (n.energy <= 0 && G.mode === 'free') { toast('You’re exhausted and fell asleep where you stood.'); if (age < 1.2) babyNap(); else { G.mode = 'sleep'; G.me.p.lying = 1; setFade(1, 1); setTimeout(() => { advanceClock(6); n.energy = 70; G.me.p.lying = 0; G.mode = 'free'; setFade(0, 1); }, Q.has('manual') ? 0 : 2000); } }
  if (n.hunger > 40 && n.energy > 25) lf.health = Math.min(mh, lf.health + 0.25 * k);
  if (lf.health > mh) lf.health = damp(lf.health, mh, 0.2, dt);
  if (age >= 0.3) { if (G.me.v > 1.5) lf.fit = Math.min(100, lf.fit + 0.02 * dt); else lf.fit = Math.max(0, lf.fit - 0.002 * dt); }
  if (lf.health <= 0) { die(n.hunger <= 0 ? (age < 5 ? 'Neglect and starvation' : 'Starvation') : 'Poor health'); return; }
  // parents look after little ones: toddlers get picked up and cared for, school kids get a meal cooked
  const carers = G.fam.filter(m => m.agent && m.alive && m.home && (m.role === 'mom' || m.role === 'dad' || m.role === 'aunt'));
  if (age < 13 && carers.length && G.mode === 'free') {
    const caring = G.fam.some(f => f.agent?.task?.kind === 'care');
    if (age >= 1.2 && age < 4.5 && !caring && Math.min(n.hunger, n.hygiene + 10, n.energy) < 22) summonParent('check');
    if (age >= 4.5 && n.hunger < 30 && !G.meal && !carers.some(c => c.agent.cooking)) { const c = carers[0].agent; if (!c.task) { standUp(c); c.forceCook = true; c.wait = 0; } }
    if (n.hunger < 6) { n.hunger = 45; toast(`${relName(carers[0]).replace(/^./, ch => ch.toUpperCase())} made sure you ate something.`); }
  }
  // the baby cries when something's wrong
  if (age < 1.2 && G.mode === 'free') {
    G.cryCD = (G.cryCD || 0) - dt;
    if (Math.min(n.hunger, n.hygiene, n.energy, n.fun) < 18 && G.cryCD < 0 && Math.random() < dt * 0.25) cry(false);
  }
  if (G.crying > 0) { G.crying -= dt; G.P.face.cry = damp(G.P.face.cry, 1, 6, dt); } else G.P.face.cry = damp(G.P.face.cry, 0, 3, dt);
  G.P.face.smile = damp(G.P.face.smile, n.fun > 70 && age < 5 ? 0.35 : 0, 2, dt);
  // random death, from real mortality
  const hz = L.qx(age) * (lf.health < 30 ? 3 : lf.health < 60 ? 1.5 : 1) * (lf.fit > 70 ? 0.8 : 1);
  if (Math.random() < hz * yrs) { die(L.causeOfDeath(age, lf.health)); return; }
  // pension and allowance
  if (age >= 65 && lf.job >= 0 && !lf.retired) { lf.retired = true; logEvent('Retired from Harbor & Co.'); }
  if (G.hour < 8 && G.lastPayDay !== G.dayN && G.hour > 7) { G.lastPayDay = G.dayN; if (lf.retired) { const p = 80 + lf.job * 25; lf.money += p; toast(`Pension: +$${p}`); } else if (age >= 6 && age < 18) { lf.money += 5; } }
  // family ages along
  for (const m of [...G.fam]) {
    if (!m.alive) continue;
    const pa = m.age; m.age += yrs;
    if (m.agent) {
      const st2 = m.age < 4 ? 0.05 : m.age < 20 ? 0.15 : 0.5;
      if (Math.floor(m.age / st2) !== Math.floor(pa / st2)) m.agent.p.setAge(m.age);
    }
    if (m.age >= m.deathAge) memberDies(m, null);
    if (m.role === 'child' && m.age >= 18 && !m.movedOut) { m.movedOut = true; toast(`${m.name} turned 18 and moved out to start their own life. 🎓`, 7); logEvent(`${m.name} grew up and moved out.`); despawn(m); }
  }
  // love: someone at the park
  if (!lf.married && age >= 18 && age < 55 && !G.cand && G.hour > 9 && G.hour < 19 && Math.random() < dt * 0.02) spawnCandidate();
  if (G.cand && (G.hour < 8 || G.hour > 20)) { despawn(G.cand); G.cand = null; }
  // children
  if (lf.married && Math.random() < dt / yearSec() * 0.45) {
    const mother = lf.girl ? lf.age : (G.fam.find(m => m.role === 'wife')?.age ?? 99);
    const youngKid = G.fam.some(m => m.role === 'child' && m.alive && m.age < 2);
    if (mother >= 20 && mother <= 43 && !youngKid && lf.kids.length < 4) haveBaby();
  }
  // parents gone while you're little: an aunt takes you in
  if (age < 16 && !G.fam.some(m => m.alive && (m.role === 'mom' || m.role === 'dad' || m.role === 'aunt'))) {
    const aunt = makeMember('aunt', { name: L.randomName(true), girl: true, model: 'singer', age: rnd(30, 45) });
    aunt.deathAge = Math.max(aunt.deathAge, aunt.age + 20);
    G.fam.push(aunt); spawnMember(aunt, -3.5, -5.8);
    toast(`Your Aunt ${aunt.name} moved in to take care of you.`, 7); logEvent(`Aunt ${aunt.name} took you in.`);
  }
}
function memberDies(m, how) {
  if (!m.alive) return;
  m.alive = false;
  const nm = relName(m).replace(/^./, c => c.toUpperCase());
  const age = Math.floor(m.age);
  toast(how ? `${nm} ${how}. They were ${age}. 🕊️` : `${nm} passed away at ${age}. 🕊️`, 9);
  logEvent(`${m.role === 'mom' ? 'Mom' : m.role === 'dad' ? 'Dad' : m.name} died at ${age}.`);
  AU.play('church_bells', { vol: 0.35 });
  G.life.needs.fun = Math.max(0, G.life.needs.fun - 40); G.life.needs.social = Math.max(0, G.life.needs.social - 20);
  if (m.agent?.carry) { G.mode = 'free'; G.me.p.held = false; G.holder = null; }
  despawn(m);
  if (m.role === 'wife' || m.role === 'husband') { G.life.married = false; G.life.widowed = true; }
  // a parent died while you're young: the other one comes straight home and stays a while
  if ((m.role === 'mom' || m.role === 'dad') && G.life.age < 18) {
    const o = G.fam.find(x => x.alive && (x.role === 'mom' || x.role === 'dad'));
    if (o) {
      o.bereaved = G.t + daySec() * 3;
      if (o.agent && (!o.home || !o.agent.p.obj.visible)) { o.home = true; o.agent.p.obj.visible = true; o.agent.x = -3.5; o.agent.z = -9; o.agent.path = null; }
      setTimeout(() => toast(`${Cap(relName(o))} rushed home to be with you.`, 7), 2500);
    }
  }
}
function spawnCandidate() {
  const lf = G.life, girl = !lf.girl;
  const name = L.randomName(girl);
  lf.candidate = { name, girl, rel: 0 };
  const m = makeMember('date', { name, girl, model: girl ? 'singer' : 'butler', age: clamp(lf.age + rnd(-4, 4), 18, 80) });
  m.job = true;
  G.cand = m;
  const a = spawnMember(m, W.spots.bench.x, W.spots.bench.z);
  a.p.sitting = 1; a.p.sitAnim = 'Sitting_Idle'; a.sitting = true; a.heading = Math.PI;
  a.p.obj.position.set(a.x, 0, a.z);
  if (G.life.age < 60) toast(`Someone new is sitting on a bench at the park…`, 6);
}
function haveBaby() {
  const lf = G.life, girl = Math.random() < 0.5;
  const name = L.randomName(girl);
  const m = makeMember('child', { name, girl, model: girl ? 'doctor' : 'coach', age: 0 });
  m.job = false; m.deathAge = Math.max(m.deathAge, 1 + Math.random() * 90);
  lf.kids.push({ name, girl });
  G.fam.push(m);
  spawnMember(m, W.crib.x - 0.6, W.crib.z);
  setBedFor(lf.age);
  AU.play('baby_cry_0', { vol: 0.7, delay: 1 });
  celebrate(`A baby ${girl ? 'girl' : 'boy'} is born! Welcome, ${name} ${lf.last}. 👶`);
  logEvent(`${girl ? 'Daughter' : 'Son'} ${name} was born.`);
}
function birthday(n) {
  const lf = G.life;
  if (n < 1) return;
  AU.play(n < 4 ? 'babyLaugh' : 'sd_hurray', { vol: 0.5 });
  if (G.fam.some(m => m.alive && m.agent && m.home)) AU.play('m_applause', { vol: 0.25, delay: 0.5 });
  celebrate(`Happy ${L.ordinal(n)} birthday, ${lf.first}! 🎂`);
  if (n >= 6 && n < 18) lf.money += 10 + n;
}

// ------------------------------------------------------------------ death
function die(cause) {
  if (G.state !== 'play') return;
  const lf = G.life;
  lf.alive = false; lf.cause = cause; G.state = 'dying';
  G.mode = 'dead';
  if (G.holder) { G.holder.carry = null; G.me.p.held = false; }
  const p = G.P;
  if (lf.age >= 4 && G.me.y < 0.2) { p.sitting = 0; p.activity = null; p.once('Death_D', 0.2, 1); }
  else { p.dead = 1; }
  AU.play(lf.age < 2 ? 'heart_beep' : lf.girl ? 'v_gasp_f_0' : 'v_die_m_0', { vol: 0.6 });
  AU.MUSIC.setMood('death');
  logEvent(`Died at ${Math.floor(lf.age)}: ${cause}.`);
  clearSave();
  setTimeout(() => { setFade(0.85, 3); }, 1500);
  setTimeout(showObituary, 4200);
}
function showObituary() {
  G.state = 'dead';
  const lf = G.life, age = lf.age;
  const yrs = Math.floor(age), born = lf.born, died = born + yrs;
  const life = [];
  life.push(age < 2 ? `${lf.first} lived ${L.ageText(age)}.` : `${lf.first} lived ${yrs} years.`);
  if (lf.job >= 0) life.push(`Career: ${L.JOBS[lf.job].title} at Harbor & Co.${lf.retired ? ' (retired)' : ''}`);
  if (lf.degree) life.push('College graduate.');
  if (lf.partner) life.push(`${lf.widowed ? 'Widowed' : 'Married to'} ${lf.widowed ? '' : lf.partner.name}`.trim());
  if (lf.kids.length) life.push(`Children: ${lf.kids.map(k => k.name).join(', ')}.`);
  if (age >= 18) life.push(`Savings: $${Math.max(0, Math.round(lf.money)).toLocaleString()}.`);
  $('obName').textContent = `${lf.first} ${lf.last}`;
  $('obDates').textContent = `${born} – ${died}`;
  $('obAge').textContent = age < 2 ? `Age ${L.ageText(age)}` : `Age ${yrs}`;
  $('obCause').textContent = lf.cause;
  $('obLife').innerHTML = life.map(s => `<div>${s}</div>`).join('') + `<div class="oblog">${lf.log.slice(-8).map(s => `<span>${s}</span>`).join('')}</div>`;
  $('dead').classList.remove('hide'); $('hud').classList.add('hide');
}
function clearSave() { if (!NOSAVE) localStorage.removeItem(SAVE_KEY); }

// ------------------------------------------------------------------ UI
function toast(text, secs = 5) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = text;
  $('toasts').prepend(el);
  while ($('toasts').children.length > 4) $('toasts').lastChild.remove();
  setTimeout(() => el.classList.add('out'), secs * 1000); setTimeout(() => el.remove(), secs * 1000 + 800);
}
function celebrate(text) {
  const el = $('card'); el.innerHTML = `<div class="big">${text}</div>`; el.className = 'card show cele';
  clearTimeout(G.cardT); G.cardT = setTimeout(() => el.className = 'card', 4200);
  AU.play('ui/level.mp3', { vol: 0.4 });
}
function stageCard(first = false) {
  const st = L.stageAt(G.life.age), el = $('card');
  el.innerHTML = `<div class="small">${first ? (G.life.age < 0.05 ? 'A new life begins' : 'Your life') : 'A new chapter'}</div><div class="big">${st.name}</div><div class="small">${st.sub || (st.id === 'baby' ? '0–1 year' : st.id === 'toddler' ? '1–4 years' : st.id === 'teen' ? '13–17 years' : st.id === 'young' ? '18–30 years' : st.id === 'adult' ? '31–59 years' : '60+ years')}</div>`;
  el.className = 'card show';
  clearTimeout(G.cardT); G.cardT = setTimeout(() => el.className = 'card', 4200);
  if (!first) AU.play('ui/level.mp3', { vol: 0.4 });
}
function logEvent(s) { G.life.log.push(s); }
function hud() {
  const lf = G.life; if (!lf) return;
  const n = lf.needs, st = L.stageAt(lf.age);
  $('hName').textContent = `${lf.first} ${lf.last}`;
  $('hAge').textContent = L.ageText(lf.age);
  $('hStage').textContent = st.name;
  const hh = Math.floor(G.hour), mm = Math.floor((G.hour - hh) * 60), ap = hh < 12 ? 'AM' : 'PM', h12 = ((hh + 11) % 12) + 1;
  $('hClock').textContent = `${h12}:${String(mm).padStart(2, '0')} ${ap}`;
  $('hYear').textContent = `Year ${lf.born + Math.floor(lf.age)}`;
  $('hMoney').textContent = lf.age >= 6 ? `$${Math.round(lf.money).toLocaleString()}` : '';
  $('hJob').textContent = lf.retired ? 'Retired' : lf.job >= 0 ? L.JOBS[lf.job].title : lf.age >= 5 && lf.age < 18 ? `School · grade ${lf.edu > 85 ? 'A' : lf.edu > 70 ? 'B' : lf.edu > 55 ? 'C' : lf.edu > 40 ? 'D' : lf.edu > 0 ? 'E' : '–'}` : lf.college ? 'College student' : '';
  // where's everyone?
  if (!(performance.now() - (G.famT || 0) < 500)) {
    G.famT = performance.now();
    $('hFam').innerHTML = G.fam.filter(m => m.role !== 'date' && !m.movedOut || !m.alive && m.role !== 'date').map(m => {
      const who = Cap(relName(m));
      if (!m.alive) return `<div class="gone">${who} · passed away</div>`;
      const a = m.agent, where = !a || !m.home ? (m.job ? 'at work' : 'out') : a.asleep ? 'asleep' : a.task?.kind === 'care' ? 'coming to you' : a.cooking ? 'cooking' : insideHouse(a.x, a.z) ? 'at home' : 'outside';
      return `<div>${who} · ${where}</div>`;
    }).join('');
  }
  for (const [k, v] of [['hunger', n.hunger], ['energy', n.energy], ['fun', n.fun], ['hygiene', n.hygiene], ['social', n.social], ['health', lf.health]]) {
    const b = $('b_' + k); b.style.width = v + '%'; b.className = v < 20 ? 'low' : v < 45 ? 'mid' : '';
  }
  const s = G.state === 'play' ? nearestSpot() : null;
  const pr = $('prompt');
  const modeHint = G.mode === 'sit' ? 'E or Space — get up' : G.mode === 'swing' ? 'W / Space — pump  ·  S — stop & get off' : G.mode === 'held' ? 'Being carried…' : G.mode === 'sleep' ? 'Sleeping…' : null;
  if (modeHint) { pr.innerHTML = `<b>${modeHint}</b>`; pr.className = 'show'; }
  else if (s) { pr.innerHTML = `<kbd>E</kbd> ${s.label}`; pr.className = 'show' + (s.ok === false ? ' off' : ''); }
  else pr.className = '';
}
function setFade(v, secs) { G.fadeTarget = v; G.fadeSpeed = 1 / Math.max(0.05, secs); }
function fadeFor(secs, msg, after) {
  setFade(1, 0.6);
  G.mode = 'act'; G.act = { kind: 'fade', t: 0, dur: 99 };
  setTimeout(() => { after?.(); if (msg) toast(msg); G.mode = 'free'; G.act = null; setFade(0, 0.8); }, Q.has('manual') ? 0 : secs * 1000);
}
function pause(on) {
  if (on) { G.state = 'pause'; $('menu').classList.remove('hide'); syncSettingsUI(); }
  else { G.state = 'play'; $('menu').classList.add('hide'); saveSettings(); }
}
function syncSettingsUI() {
  $('sYear').value = SET.yearMin; $('sMusic').value = SET.music; $('sSfx').value = SET.sfx; $('sAmb').value = SET.amb; $('sQual').value = SET.quality; $('sSens').value = SET.sens;
  $('sYearV').textContent = SET.yearMin + ' min';
}
function saveSettings() {
  SET.yearMin = +$('sYear').value; SET.music = +$('sMusic').value; SET.sfx = +$('sSfx').value; SET.amb = +$('sAmb').value; SET.quality = +$('sQual').value; SET.sens = +$('sSens').value;
  localStorage.setItem(SET_KEY, JSON.stringify(SET));
  AU.setVolumes({ music: SET.music, sfx: SET.sfx, amb: SET.amb }); resize();
}
for (const id of ['sYear', 'sMusic', 'sSfx', 'sAmb', 'sQual', 'sSens']) $(id).addEventListener('input', () => { saveSettings(); $('sYearV').textContent = SET.yearMin + ' min'; });
$('bResume').onclick = () => pause(false);
$('bRestart').onclick = () => { if (confirm('End this life and start over?')) { clearSave(); location.reload(); } };
$('bAgain').onclick = () => { location.reload(); };
// title screen
let pickGirl = false;
function titleUI() {
  $('loading').classList.add('hide'); $('title').classList.remove('hide');
  const setG = g => { pickGirl = g; $('tBoy').classList.toggle('on', !g); $('tGirl').classList.toggle('on', g); $('tName').value = L.randomName(g); };
  $('tBoy').onclick = () => setG(false); $('tGirl').onclick = () => setG(true);
  $('tDice').onclick = () => $('tName').value = L.randomName(pickGirl);
  setG(Math.random() < 0.5);
  const sv = !NOSAVE && localStorage.getItem(SAVE_KEY);
  $('tCont').classList.toggle('hide', !sv);
  if (sv) { try { const d = JSON.parse(sv); $('tCont').textContent = `Continue ${d.life.first}’s life (age ${Math.floor(d.life.age)})`; } catch { } }
  $('tCont').onclick = () => { AU.initAudio(); loadGame(); };
  $('tStart').onclick = () => { AU.initAudio(); clearSave(); newLife({ girl: pickGirl, first: $('tName').value.trim() || L.randomName(pickGirl), age: Q.has('age') ? +Q.get('age') : 0 }); };
}

// ------------------------------------------------------------------ save / load
function saveGame() {
  if (NOSAVE || G.state !== 'play' || !G.life?.alive) return;
  const fam = G.fam.map(m => ({ role: m.role, name: m.name, girl: m.girl, model: m.model, age: m.age, alive: m.alive, deathAge: m.deathAge, rel: m.rel, job: m.job, movedOut: m.movedOut }));
  localStorage.setItem(SAVE_KEY, JSON.stringify({ life: G.life, fam, hour: G.hour, dayN: G.dayN, x: G.me.x, z: G.me.z }));
}
function loadGame() {
  const d = JSON.parse(localStorage.getItem(SAVE_KEY));
  G.life = d.life; G.hour = d.hour; G.dayN = d.dayN;
  G.fam = d.fam.filter(m => m.alive && !m.movedOut).map(m => Object.assign(makeMember(m.role, m), m));
  startWorld();
  G.me.x = d.x; G.me.z = d.z;
  toast(`Welcome back. ${G.life.first} is ${Math.floor(G.life.age)}.`);
}

// ------------------------------------------------------------------ quick reactions: timing (hit Space in the green) and mashing (tap Space fast)
const Cap = s => s.replace(/^./, c => c.toUpperCase());
function qteStart(o) {
  if (G.qte || G.state !== 'play') return false;
  G.qte = Object.assign({ t: 0, prog: 0.25, pos: 0, dir: 1, dur: 5, speed: 1, zone: 0.2, per: 0.1, decay: 0.3, slow: 1 }, o);
  if (G.qte.kind === 'timing') G.qte.z0 = rnd(0.25, 0.95 - G.qte.zone);
  const q = $('qte'); q.classList.remove('hide', 'win', 'fail');
  $('qTitle').textContent = o.title; $('qHint').innerHTML = o.kind === 'timing' ? 'Press <kbd>Space</kbd> in the green' : 'Tap <kbd>Space</kbd> as fast as you can!';
  $('qZone').style.display = o.kind === 'timing' ? '' : 'none'; $('qMark').style.display = o.kind === 'timing' ? '' : 'none'; $('qFill').style.display = o.kind === 'mash' ? '' : 'none';
  if (o.kind === 'timing') { $('qZone').style.left = (G.qte.z0 * 100) + '%'; $('qZone').style.width = (G.qte.zone * 100) + '%'; }
  AU.play('heart_beep', { vol: 0.35, rate: 1.4 });
  return true;
}
function qteEnd(win) {
  const Q = G.qte; if (!Q) return;
  G.qte = null;
  const q = $('qte'); q.classList.add(win ? 'win' : 'fail'); setTimeout(() => q.classList.add('hide'), 650);
  if (G.state !== 'play') return;
  (win ? Q.win : Q.fail)?.();
}
function qteKey() {
  const Q = G.qte; if (!Q) return;
  if (Q.kind === 'mash') { Q.prog += Q.per; AU.play('step', { vol: 0.15, rate: 1.8 }); if (Q.prog >= 1) qteEnd(true); }
  else qteEnd(Q.pos >= Q.z0 && Q.pos <= Q.z0 + Q.zone);
}
function qteUpdate(dt) {
  const Q = G.qte; if (!Q) return;
  Q.t += dt;
  if (Q.kind === 'mash') { Q.prog = Math.max(0, Q.prog - Q.decay * dt); $('qFill').style.width = (Q.prog * 100) + '%'; }
  else { Q.pos += Q.dir * Q.speed * dt; if (Q.pos > 1) { Q.pos = 1; Q.dir = -1; } if (Q.pos < 0) { Q.pos = 0; Q.dir = 1; } $('qMark').style.left = (Q.pos * 100) + '%'; }
  $('qTime').style.width = Math.max(0, 100 - Q.t / Q.dur * 100) + '%';
  if (Q.t >= Q.dur) qteEnd(false);
}
// a grown-up close enough (and awake) to rush in
function rescuer(maxD) {
  return G.fam.filter(m => m.agent && m.alive && m.home && m.age >= 14 && !m.agent.asleep && m.agent.p.obj.visible && m.agent.dist(G.me) < maxD).sort((x, y) => x.agent.dist(G.me) - y.agent.dist(G.me))[0];
}
function hurt(dmg, cause, msg) {
  const lf = G.life;
  lf.health -= dmg;
  AU.play(lf.age < 3 ? 'babyCry' : lf.girl ? 'hurtF' : 'hurtM', { vol: 0.9, rate: lf.age < 13 && lf.age >= 3 ? 1.3 : 1, bus: 'voice' });
  if (lf.age < 3) G.crying = 6;
  if (msg) toast(msg);
  if (lf.health <= 0) die(cause);
}

// wriggling out of someone's arms
function wriggle() {
  const h = G.holder, T = h?.task, lf = G.life;
  if (!h || (G.wriggleCD || 0) > 0 || !T || !['decide', 'bottle', 'decide2', 'cuddle', 'carry'].includes(T.phase)) return;
  const who = relName(h.m);
  qteStart({
    kind: 'timing', title: `Wriggle out of ${who}'s arms!`, dur: 4, speed: 1.1 + lf.age * 0.2, zone: clamp(0.12 + lf.age * 0.03, 0.12, 0.24),
    win: () => {
      const a = G.me;
      h.carry = null; h.task = null; h.p.activity = null; h.wait = 3.5; a.p.held = false; G.holder = null; G.mode = 'free';
      a.x = h.x + Math.sin(h.heading) * 0.45; a.z = h.z + Math.cos(h.heading) * 0.45;
      const q = { x: a.x, z: a.z }; collide(q, a.r, 0, 0.1); a.x = q.x; a.z = q.z;
      a.ground = false; a.vy = 0; a.y = Math.max(a.y, 0.2);
      AU.play(h.m.girl ? 'helloF' : 'helloM', { vol: 0.6, rate: 0.85, at: V3(h.x, 1.6, h.z), bus: 'voice' });
      toast(`You squirmed free and dropped out of ${who}'s arms!`);
      G.wriggleCD = 4;
    },
    fail: () => { G.wriggleCD = 2.5; toast(`${Cap(who)} held on tighter.`); AU.play('babyCoo', { vol: 0.5, rate: 0.8, at: V3(G.me.x, 1.2, G.me.z), bus: 'voice' }); },
  });
}

// choking: small toys for little ones, food for anyone (the old most of all)
function choke(what) {
  const lf = G.life;
  qteStart({
    kind: 'mash', title: what === 'toy' ? "You're choking on a toy block!" : "You're choking on your food!", dur: 6, per: lf.age < 3 ? 0.075 : 0.1, decay: 0.28,
    win: () => { toast('*cough cough* It came back up.'); AU.play('cough', { vol: 0.6, rate: lf.age < 13 ? 1.4 : 1, bus: 'voice' }); },
    fail: () => {
      const r = rescuer(lf.age < 5 ? 14 : 6);
      if (r && Math.random() < 0.85) { hurt(12, 'Choking', `${Cap(relName(r))} rushed over and got it out. That was scary.`); r.agent.lookAtMe = 4; }
      else die(what === 'toy' ? 'Choked on a small toy' : 'Choked on food');
    },
  });
}

// the outlet, the stove, the bathtub, tripping: things that just happen
function pokeOutlet() {
  const lf = G.life; face(W.spots.outlet.x, W.spots.outlet.z + 1);
  AU.zap(); G.P.plop = 1; G.plopT = 2;
  if (Math.random() < (lf.age < 2 ? 0.06 : 0.03)) die('Electrocuted by a wall outlet');
  else hurt(rnd(20, 35), 'Electrocuted by a wall outlet', 'ZAP! The outlet shocked you. Never again.');
}
function reachPot() {
  const lf = G.life; face(W.spots.stove.x, W.spots.stove.z - 1);
  G.P.activity = 'Interact';
  qteStart({
    kind: 'timing', title: 'The pot is tipping! Pull your hand back!', dur: 2.2, speed: 1.8, zone: 0.2,
    win: () => { G.P.activity = null; toast('You pulled your hand back just in time. Hot!'); AU.play('m_scrape_0', { vol: 0.3, rate: 1.6 }); },
    fail: () => { G.P.activity = null; AU.play('j_splash_0', { vol: 0.4, rate: 1.5 }); hurt(rnd(30, 55), 'Burns from a kitchen accident', 'Boiling water spilled on you! You were badly burned.'); },
  });
}
function climbTub() {
  const a = G.me, S = W.spots.tub;
  G.mode = 'act'; G.act = { kind: 'tub', t: 0, dur: 14, slipAt: rnd(3, 9) };
  a.x = S.x; a.z = S.z; a.y = 0.56; a.p.sitting = 1; a.p.sitAnim = 'Sitting_Idle';
  AU.play('j_splash_' + ((Math.random() * 2) | 0), { vol: 0.5, at: V3(a.x, 0.3, a.z) });
  toast('Splish splash! You climbed into the bathtub.');
}
function tubTick(A, dt) {
  const lf = G.life;
  lf.needs.fun = Math.min(100, lf.needs.fun + 4 * dt); lf.needs.hygiene = Math.min(100, lf.needs.hygiene + 3 * dt);
  if (Math.random() < dt * 0.8) AU.play('j_splash_' + ((Math.random() * 2) | 0), { vol: 0.25, rate: 1.3, at: V3(G.me.x, 0.3, G.me.z) });
  if (!A.slipped && A.t > A.slipAt && Math.random() < 0.5 + 0.1 * (4 - lf.age)) {
    A.slipped = true;
    qteStart({
      kind: 'mash', title: 'You slipped under the water! Get your head up!', dur: 5, per: 0.08, decay: 0.3,
      win: () => { toast('*gasp* You got your head above water.'); endAct(); },
      fail: () => { const r = rescuer(5); if (r) { endAct(); hurt(10, 'Drowned in the bathtub', `${Cap(relName(r))} pulled you out of the tub, coughing.`); } else die('Drowned in the bathtub'); },
    });
  } else if (!A.slipped && A.t > A.slipAt) A.slipped = true;
}
// random mishaps, checked every frame (rates are per second)
function hazards(dt) {
  const lf = G.life, a = G.me, age = lf.age;
  G.wriggleCD = (G.wriggleCD || 0) - dt;
  if (G.qte || G.state !== 'play') return;
  // little ones put toys in their mouths
  const nearToys = Math.hypot(a.x - W.spots.toys.x, a.z - W.spots.toys.z) < 1.4;
  if (age > 0.4 && age < 4 && nearToys && (G.mode === 'act' && G.act?.kind === 'play' ? Math.random() < dt / 45 : Math.random() < dt / 400)) return choke('toy');
  // eating
  const eating = (G.mode === 'act' && G.act?.kind === 'snack') || (G.mode === 'sit' && (G.sit?.why === 'eat' || G.sit?.fed));
  if (eating && Math.random() < dt / (age > 75 ? 70 : age < 3 ? 90 : 600)) return choke('food');
  // running about can trip you up (indoors, little legs and old legs especially)
  if (G.mode === 'free' && a.ground && a.v > L.walkSpeed(age) * 1.2 && age >= 1.5 && Math.random() < dt / (age > 70 ? 25 : age < 5 ? 40 : 160)) {
    qteStart({
      kind: 'timing', title: 'You tripped! Catch yourself!', dur: 1.8, speed: 1.6, zone: age > 75 ? 0.13 : 0.2,
      win: () => toast('Whoa! You caught yourself.'),
      fail: () => { G.P.plop = 1; G.plopT = 2.5; AU.play('fall', { vol: 0.7, at: V3(a.x, 0.3, a.z) }); hurt(age > 75 ? rnd(20, 45) : age < 5 ? rnd(4, 10) : rnd(6, 15), 'Complications from a fall', 'You fell flat on the ground.'); },
    });
  }
  // the shower is slippery when you're old
  if (G.mode === 'act' && G.act?.kind === 'shower' && age > 60 && Math.random() < dt / 30) {
    qteStart({ kind: 'timing', title: 'You slipped in the shower! Grab the rail!', dur: 2, speed: 1.5, zone: 0.16, win: () => toast('You grabbed the rail. Close one.'), fail: () => hurt(rnd(25, 50), 'A fall in the shower', 'You fell hard in the shower.') });
  }
  if (G.mode === 'act' && G.act?.kind === 'tub') tubTick(G.act, dt);
  // outdoors: a bee sting (rarely, an allergy)
  if (!insideHouse(a.x, a.z) && G.mode === 'free' && G.hour > 9 && G.hour < 18 && Math.random() < dt / 900) {
    AU.play('mp_bounce_1', { vol: 0.05, rate: 3 });
    if (Math.random() < 0.08) qteStart({ kind: 'mash', title: "A bee stung you and your throat is swelling! Get help!", dur: 7, per: 0.07, decay: 0.2, win: () => { toast('The swelling went down. You need to see a doctor.'); lf.health -= 15; }, fail: () => { const r = rescuer(30); if (r && age < 18) hurt(25, 'An allergic reaction', `${Cap(relName(r))} drove you to the clinic just in time.`); else die('An allergic reaction to a bee sting'); } });
    else hurt(3, 'A bee sting', 'Ouch! A bee stung you.');
  }
}

// ------------------------------------------------------------------ weather: dry spells, showers, the odd thunderstorm
const RAIN_N = 5000;
let rainMesh = null;
function makeRain() {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(RAIN_N * 6);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  rainMesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaab4c4, transparent: true, opacity: 0.35, depthWrite: false }));
  rainMesh.frustumCulled = false; rainMesh.visible = false; scene.add(rainMesh);
  rainMesh.userData.drops = Array.from({ length: RAIN_N }, () => ({ x: rnd(-16, 16), y: rnd(0, 14), z: rnd(-16, 16), v: rnd(8, 10) }));
}
function updateWeather(dt, hoursPassed) {
  const Wt = G.weather || (G.weather = { rain: 0, target: 0, storm: false, left: rnd(60, 300), boltT: 5 });
  Wt.left -= hoursPassed;
  if (Wt.left <= 0) {
    const r = Math.random();
    if (Wt.target > 0) { Wt.target = 0; Wt.storm = false; Wt.left = rnd(90, 420); }
    else if (r < 0.55) { Wt.target = rnd(0.35, 1); Wt.storm = Wt.target > 0.75 && Math.random() < 0.5; Wt.left = rnd(40, 160); if (G.life.age >= 3) toast(Wt.storm ? 'A thunderstorm is rolling in.' : 'It started to rain.'); }
    else Wt.left = rnd(90, 420);
  }
  Wt.rain = damp(Wt.rain, Wt.target, 0.35, dt);
  sky.cloud = clamp(Wt.rain * 1.3, 0, 1);
  sky.flash = Math.max(0, (sky.flash || 0) - dt * 6);
  const a = G.me, inside = insideHouse(a.x, a.z);
  AU.rain(Wt.rain, inside);
  // thunder and lightning
  if (Wt.storm && Wt.rain > 0.5) {
    Wt.boltT -= dt;
    if (Wt.boltT <= 0) {
      Wt.boltT = rnd(8, 30);
      const dist = Math.random();
      if (dist < 0.6) sky.flash = 1 - dist;
      AU.thunder(dist);
      // being out in it is a (very) small risk
      if (!inside && G.state === 'play' && Math.random() < 0.004) { sky.flash = 1.5; AU.thunder(0); die('Struck by lightning'); return; }
    }
  }
  // drops: a box of falling streaks around you, none inside the house
  if (!rainMesh) makeRain();
  rainMesh.visible = Wt.rain > 0.03;
  if (rainMesh.visible) {
    const P = rainMesh.geometry.attributes.position.array, cx = camera.position.x, cz = camera.position.z, n = (RAIN_N * Math.min(1, Wt.rain * 1.2)) | 0, H = W.house;
    rainMesh.material.opacity = 0.25 + 0.3 * Wt.rain;
    for (let i = 0; i < RAIN_N; i++) {
      const d = rainMesh.userData.drops[i], o = i * 6;
      d.y -= d.v * dt;
      if (d.y < 0) { d.y = rnd(10, 14); d.x = cx + rnd(-16, 16); d.z = cz + rnd(-16, 16); }
      const hide = i >= n || (d.x > H.x0 && d.x < H.x1 && d.z > H.z0 && d.z < H.z1);
      const y = hide ? -50 : d.y;
      P[o] = d.x; P[o + 1] = y; P[o + 2] = d.z; P[o + 3] = d.x + 0.02; P[o + 4] = y + 0.45; P[o + 5] = d.z + 0.01;
    }
    rainMesh.geometry.attributes.position.needsUpdate = true;
  }
  // out in the rain: you get soaked
  if (!inside && Wt.rain > 0.3 && G.state === 'play' && G.mode === 'free') {
    G.wet = Math.min(1, (G.wet || 0) + dt * 0.05);
    if (G.wet > 0.5 && !G.wetToast) { G.wetToast = true; toast(G.life.age < 4 ? "You're soaking wet and cold." : "You're getting soaked."); }
    G.life.needs.hygiene = Math.max(0, G.life.needs.hygiene - dt * 0.1); G.life.needs.fun = Math.max(0, G.life.needs.fun - dt * (G.life.age < 12 ? -0.2 : 0.15));
  } else if (inside) { G.wet = Math.max(0, (G.wet || 0) - dt * 0.02); if (G.wet < 0.1) G.wetToast = false; }
}

// ------------------------------------------------------------------ camera
const camPos = V3(), camLook = V3();
function updateCamera(dt) {
  const a = G.me, p = G.P, C = G.cam;
  // arrow keys turn the view
  if (G.state === 'play') {
    const ts = 1.8 * SET.sens * dt;
    if (key('ArrowLeft')) C.yaw += ts; if (key('ArrowRight')) C.yaw -= ts;
    if (key('ArrowUp')) C.pitch = clamp(C.pitch - ts * 0.6, -0.15, 1.25); if (key('ArrowDown')) C.pitch = clamp(C.pitch + ts * 0.6, -0.15, 1.25);
  }
  const inside = insideHouse(a.x, a.z);
  const h = p.height;
  let ty = a.y + (p.style === 'crawl' || p.lying ? 0.25 : h * 0.72);
  if (G.mode === 'held' && G.holder) ty = G.holder.y + G.holder.p.height * 0.75;
  const baseDist = (0.9 + h * 1.9) * (C.zoom || 1);
  // holding the right mouse button zooms in close
  C.rz = damp(C.rz ?? 1, G.rzoom ? 0.38 : 1, 7, dt);
  const dist = (inside ? Math.min(baseDist * 1.05, 4.2) : baseDist) * C.rz;
  const pitch = C.pitch;
  C.tx = damp(C.tx, a.x, 10, dt); C.ty = damp(C.ty, ty, 8, dt); C.tz = damp(C.tz, a.z, 10, dt);
  C.d = G.rzoom || C.rz < 0.99 ? dist : damp(C.d || dist, dist, 4, dt); C.pp = damp(C.pp || pitch, pitch, 4, dt);
  let cx = C.tx + Math.sin(C.yaw) * Math.cos(C.pp) * C.d, cy = C.ty + Math.sin(C.pp) * C.d, cz = C.tz + Math.cos(C.yaw) * Math.cos(C.pp) * C.d;
  // keep the camera out of walls and buildings: march from you to the camera and stop before anything tall
  {
    const N = 24; let hit = 1;
    for (let k = 1; k <= N && hit === 1; k++) {
      const t = k / N, x = C.tx + (cx - C.tx) * t, y = C.ty + (cy - C.ty) * t, z = C.tz + (cz - C.tz) * t;
      for (const s of W.solids) {
        if (!s.on || s.top < 1.2 || s.top < y - 0.1 || (s.y0 || 0) > y || s.kind === 'thing') continue;
        if (x > s.x0 - 0.15 && x < s.x1 + 0.15 && z > s.z0 - 0.15 && z < s.z1 + 0.15) { hit = Math.max(0.12, (k - 1) / N); break; }
      }
    }
    if (hit < 1) { cx = C.tx + (cx - C.tx) * hit; cy = C.ty + (cy - C.ty) * hit; cz = C.tz + (cz - C.tz) * hit; }
  }
  cy = Math.max(cy, 0.15);
  camPos.set(cx, cy, cz);
  camera.position.copy(camPos);
  camLook.set(C.tx, C.ty, C.tz);
  camera.lookAt(camLook);
  // the roof lifts off when you're inside
  for (const r of W.roofs) r.visible = !inside;
  AU.setListener(camera);
}

// ------------------------------------------------------------------ main update
function controlPlayer(dt) {
  const a = G.me, p = G.P, lf = G.life;
  if (G.mode === 'act') { a.move(0, 0, 0, dt); updateAct(dt); return; }
  if (G.mode === 'sit') { updateSit(dt); if (key('KeyW', 'KeyA', 'KeyS', 'KeyD') && G.sit.t > 0.6 && G.sit.why !== 'highchair') exitMode(); if (G.sit?.why === 'highchair' && G.sit.t > 0.6 && key('KeyW', 'KeyS', 'KeyA', 'KeyD') && !G.sit.fed) exitMode(); return; }
  if (G.mode === 'swing') { updateSwing(dt); return; }
  if (G.mode === 'held') {
    const h = G.holder; if (!h) { G.mode = 'free'; return; }
    // in their arms, against the chest
    const B = h.p.B; h.p.obj.updateMatrixWorld(true);
    const chest = B.Spine2.getWorldPosition(V3());
    a.x = chest.x + Math.sin(h.heading) * 0.16; a.z = chest.z + Math.cos(h.heading) * 0.16; a.y = chest.y - p.height * 0.55;
    a.heading = h.heading + Math.PI;
    a.v = 0; return;
  }
  if (G.mode === 'sleep' || G.mode === 'dead') { a.v = 0; return; }
  // free movement
  let ix = 0, iz = 0;
  if (key('KeyW')) iz += 1; if (key('KeyS')) iz -= 1;
  if (key('KeyA')) ix -= 1; if (key('KeyD')) ix += 1;
  const yaw = G.cam.yaw;
  // forward = away from the camera
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx;
  let dx = fx * iz + rx * ix, dz = fz * iz + rz * ix;
  const l = Math.hypot(dx, dz); if (l > 0) { dx /= l; dz /= l; }
  const run = key('ShiftLeft', 'ShiftRight');
  let spd = run ? L.runSpeed(lf.age) : L.walkSpeed(lf.age);
  if (lf.needs.energy < 15) spd *= 0.6;
  if (lf.health < 30) spd *= 0.7;
  // in the pond: wading
  const pd = Math.hypot(a.x - W.pond.x, a.z - W.pond.z);
  if (pd < W.pond.r) { spd *= 0.45; if (lf.age < 5 && pd < W.pond.r * 0.7) { G.drown = (G.drown || 0) + dt; if (G.drown > 1 && Math.random() < dt) AU.play('j_splash_' + ((Math.random() * 2) | 0), { vol: 0.5, at: V3(G.me.x, 0, G.me.z) }); if (G.drown > 5) { die('Drowned in the park pond'); return; } } else G.drown = 0; }
  // a toddler's tumble
  if (p.plop > 0) { G.plopT = (G.plopT || 1.5) - dt; if (G.plopT < 0) { p.plop = damp(p.plop, 0, 6, dt); if (p.plop < 0.05) p.plop = 0; } dx = dz = 0; }
  else if (lf.age >= 1 && lf.age < 2.6 && a.v > L.walkSpeed(lf.age) * 0.9 && Math.random() < dt * (run ? 0.18 : 0.05) * (2.6 - lf.age)) {
    p.plop = 1; G.plopT = rnd(1, 2.2); AU.play('fall', { vol: 0.25, rate: 1.6, at: V3(a.x, 0.2, a.z) });
    if (Math.random() < 0.4) setTimeout(() => AU.play('babyCry', { vol: 0.6, at: V3(G.me.x, 0.4, G.me.z), bus: 'voice' }), 500);
  }
  if (G.bounce > 0) G.bounce -= dt;
  const vBefore = a.v;
  a.move(dx, dz, spd, dt, run);
  // people are solid: you can't walk through your family
  for (const m of G.fam) {
    const o = m.agent; if (!o || !o.p.obj.visible || o.p.sitting || o.p.lying || o === G.holder) continue;
    const rr = a.r + o.r, ddx = a.x - o.x, ddz = a.z - o.z, d = Math.hypot(ddx, ddz);
    if (d < rr && d > 1e-4 && Math.abs(a.y - o.y) < 1) { const k = (rr - d) / d; a.x += ddx * k; a.z += ddz * k; }
  }
  // bumping into something makes a soft thud
  if (vBefore > 0.25 && a.v < vBefore * 0.3 && (dx || dz) && !(G.bumpT > 0)) { G.bumpT = 0.6; AU.play('fall', { vol: clamp(vBefore * 0.15, 0.06, 0.3), rate: 1.7, lp: 1200, at: V3(a.x, 0.5, a.z) }); }
  if (G.bumpT > 0) G.bumpT -= dt;
  // the slide: step onto the chute at the top and down you go
  const S = W.slide;
  if (S && a.x > S.x0 && a.x < S.x0 + 0.5 && Math.abs(a.z - S.z) < 0.28 && a.y > S.y0 - 0.15 && !G.sliding) { G.sliding = { t: 0 }; AU.play('m_scrape_0', { vol: 0.4, rate: 1.4, at: V3(a.x, a.y, a.z) }); }
  if (G.sliding) {
    G.sliding.t += dt; const u = Math.min(1, G.sliding.t / 1.3);
    a.x = lerp(S.x0, S.x1, u); a.z = S.z; a.y = lerp(S.y0, S.y1, u) - 0.05; a.heading = Math.PI / 2; p.sitting = 1; p.sitAnim = 'Sitting_Idle';
    if (u >= 1) { G.sliding = null; p.sitting = 0; a.y = 0; a.x += 0.5; lf.needs.fun = Math.min(100, lf.needs.fun + 8); AU.play(lf.age < 13 ? (lf.girl ? 'laughF' : 'laughM') : 'laughM', { vol: 0.4, rate: lf.age < 13 ? 1.3 : 1, at: V3(a.x, 1, a.z), bus: 'voice' }); }
  }
  // babies: little noises now and then
  if (lf.age < 1.5 && Math.random() < dt * (a.v > 0.05 ? 0.12 : 0.07) && !G.crying) AU.play(Math.random() < 0.25 ? 'babyLaugh' : 'babyCoo', { vol: 0.75, at: V3(a.x, 0.3, a.z), bus: 'voice' });
  if (lf.age >= 1.5 && lf.age < 4 && Math.random() < dt * 0.06 && !G.crying) AU.play('toddler', { vol: 0.7, at: V3(a.x, 0.6, a.z), bus: 'voice' });
  if (lf.age > 70 && a.v > 0.5 && Math.random() < dt * 0.01) AU.play('cough', { vol: 0.35, at: V3(a.x, 1.5, a.z), bus: 'voice' });
  if (run && lf.needs.energy < 30 && Math.random() < dt * 0.2) AU.play('pant', { vol: 0.35, at: V3(a.x, 1.5, a.z), bus: 'voice', rate: lf.age < 13 ? 1.3 : 1 });
}
function updateDoors(dt) {
  const ppl = [G.me, ...G.fam.filter(m => m.agent).map(m => m.agent)];
  for (const d of W.doors) {
    const near = ppl.some(a => a && Math.hypot(a.x - d.x, a.z - d.z) < 1.25);
    const t = near ? 1 : 0;
    if (t !== d.target) { d.target = t; AU.play(t ? 'doorOpen' : 'doorClose', { vol: 0.35, at: V3(d.x, 1, d.z) }); }
    d.open = damp(d.open, d.target, 5, dt);
    d.piv.rotation.y = d.open * 1.55 * d.swing;
  }
}
function updateLights() {
  const night = sky.night;
  for (const l of W.lights) {
    if (l.street) { const on = night > 0.5 ? 1 : 0; l.L.intensity = on * l.max; l.bulb.material.emissiveIntensity = on * 2; continue; }
    const someoneUp = G.hour > 17 && G.hour < 23 || G.hour > 5.5 && G.hour < 8;
    const on = night > 0.4 && someoneUp ? 1 : night > 0.4 && l.room === 'kid' && G.life.age < 6 ? 0.15 : 0;
    l.L.intensity = on * 6; l.bulb.material.emissiveIntensity = on * 1.5;
  }
  if (W.tv) { W.tv.screen.material.emissive.setRGB(W.tv.on ? 0.25 + Math.random() * 0.08 : 0, W.tv.on ? 0.3 + Math.random() * 0.05 : 0, W.tv.on ? 0.42 : 0); }
}
let last = performance.now(), acc = 0, saveT = 0;
function step(dt) {
  if (G.state === 'play' || G.state === 'dying') {
    const lf = G.life;
    if (G.state === 'play') { qteUpdate(dt); if (G.qte) dt *= G.qte.slow; }
    const ff = G.keys.KeyT ? 6 : 1;
    if (G.state === 'play') G.t += dt * ff;
    advanceClock(dt * ff * 24 / daySec());
    if (G.state === 'play') { tickLife(dt * ff); if (G.state !== 'play' && G.state !== 'dying') return; }
    controlPlayer(dt);
    if (G.state === 'play') hazards(dt);
    for (const m of G.fam) if (m.agent && m.alive) { npcBrain(m, dt); m.agent.sync(dt); }
    if (G.cand?.agent) G.cand.agent.sync(dt);
    G.romCD = (G.romCD || 0) - dt;
    // the player's body
    const p = G.P, a = G.me;
    if (G.bounce > 0) { p.obj.position.y += Math.abs(Math.sin(G.t * 9)) * 0.02; }
    a.sync(dt);
    if (G.bounce > 0) p.obj.position.y = a.y + Math.abs(Math.sin(G.t * 9)) * 0.015;
    updateCars(dt);
    updateDoors(dt);
    updateBall(dt);
    settleSwings(dt);
    if (W.mobile) W.mobile.rotation.y += dt * 0.3;
    if (W.flag) W.flag.rotation.y = Math.sin(G.t * 1.3) * 0.15;
    if (G.state === 'play') updateWeather(dt, dt * (G.keys.KeyT ? 6 : 1));
    sky.setTime(G.hour, V3(a.x, 0, a.z));
    updateLights();
    const inside = insideHouse(a.x, a.z);
    AU.ambience({ night: sky.night, inside, x: a.x, z: a.z, kidsOut: G.hour > 8 && G.hour < 19, morning: G.hour > 5 && G.hour < 10 ? 1 : 0 });
    AU.MUSIC.update();
    updateCamera(dt);
    saveT += dt; if (saveT > 12) { saveT = 0; saveGame(); }
  } else if (G.state === 'title' || G.state === 'pause' || G.state === 'dead') {
    if (G.me) updateCamera(dt);
    AU.MUSIC.update();
  }
  // screen fade (and grey-out when you die)
  G.fade = G.fade + clamp(G.fadeTarget - G.fade, -dt * (G.fadeSpeed || 1), dt * (G.fadeSpeed || 1));
  $('fade').style.opacity = G.fade;
  if (G.state === 'dying' || G.state === 'dead') canvas.style.filter = 'grayscale(1) brightness(0.8)'; else canvas.style.filter = '';
}
function render() { renderer.render(scene, camera); }
function frame(now) {
  requestAnimationFrame(frame);
  if (Q.has('manual')) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  step(dt);
  if (G.state !== 'loading') hud();
  render();
  fps(dt);
}
let fpsAcc = 0, fpsN = 0;
function fps(dt) {
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 4) { const f = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; if (f < 40 && SET.quality > 0 && !G.qDropped) { G.qDropped = true; SET.quality--; resize(); } if (Q.has('fps')) console.log('fps', f.toFixed(1), 'cam', camera.position.toArray().map(v => v.toFixed(2)).join(','), 'me', G.me && [G.me.x, G.me.y, G.me.z].map(v => (+v).toFixed(2)).join(','), 'mode', G.mode, 'fade', G.fade.toFixed(2), 'hr', G.hour.toFixed(1), 'calls', renderer.info.render.calls); }
}

// ------------------------------------------------------------------ boot
async function boot() {
  const bar = $('lfill');
  sky = makeSky(scene, renderer);
  buildWorld(scene);
  // a hot meal on the table when someone cooks
  {
    const g = new THREE.Group(); const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.02, 24), W.M.porcelain); g.add(plate);
    const food = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc8823c, roughness: 0.6 })); food.scale.y = 0.45; food.position.y = 0.01; g.add(food);
    for (const c of W.spots.chairs) { const pg = g.clone(); pg.position.set(c.x, 0.78, c.z + (c.face ? -0.25 : 0.25)); W.scene.add(pg); (W.meals ||= []).push(pg); }
    W.mealMesh = { set visible(v) { for (const m of W.meals) m.visible = v; }, get visible() { return W.meals[0].visible; } };
    W.mealMesh.visible = false;
  }
  makeCars();
  bar.style.width = '25%';
  G.kit = await loadPeople(p => bar.style.width = (25 + p * 70) + '%');
  bar.style.width = '100%';
  sky.setTime(G.hour, V3());
  G.state = 'title';
  // the title shows the house from the street
  camera.position.set(9, 3.2, -19); camera.lookAt(-1, 1.6, -2);
  titleUI();
  window.LS = { G, W, hud, sky: () => sky, step, render, L, AU, Person, scene, camera, newLife, die, spots, nearestSpot, interact, qteKey, choke, pokeOutlet, climbTub, reachPot, wriggle, summonParent, setAge: a => { G.life.age = a; G.P.setAge(a); G.life.lastBday = Math.floor(a); setBedFor(a); } };
  if (Q.has('audiotest')) { AU.initAudio(); setTimeout(() => { const A = AU.AUDIO; console.log('AUDIOTEST ctx', A.ctx?.state, 'bufs', A.buf.size, 'loading', A.loading.size, 'loops', Object.keys(A.loops || {}).join(',')); }, 9000); }
  if (Q.has('hitbox')) for (const b of W.solids) { const m = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, b.top - (b.y0 || 0), b.z1 - b.z0), new THREE.MeshBasicMaterial({ color: b.kind === 'wall' ? 0xff3030 : b.kind === 'thing' ? 0x30ff30 : 0x3080ff, wireframe: true, depthTest: false })); m.position.set((b.x0 + b.x1) / 2, ((b.y0 || 0) + b.top) / 2, (b.z0 + b.z1) / 2); m.renderOrder = 9; scene.add(m); }
  if (Q.has('autostart')) newLife({ girl: Q.get('girl') === '1', age: Q.has('age') ? +Q.get('age') : 0 });
  render();
}
boot().catch(e => { console.error(e); $('lmsg').textContent = 'Could not load: ' + e.message; });
requestAnimationFrame(frame);
