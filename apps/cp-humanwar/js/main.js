// human-WAR — HUMAN's realistic person, now a soldier. Test every weapon on the TESTING RANGE, then GO TO WAR:
// your squad against theirs over three flags. Take them and hold them, bleed their reinforcements dry —
// and win, lose, or (if time runs out with the flags split evenly) tie.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { Soldier, prepareKind, clamp, lerp, smooth, damp, wrapPi, dampAngle } from './soldier.js';
import { dressSoldier } from './gear.js';
import { WEAPONS, SLOTS, Arms } from './weapons.js';
import { makeWorld } from './world.js';
import { makeFX, PSCALE } from './fx.js';
import * as SND from './audio.js';
import { C, emit } from './state.js';
import { fire, refreshHitShapes, rayUnits, updateGrenades, updateRockets, updateDropped, throwGrenade, lobVelocity, explode, damage, kill } from './combat.js';
import { newBrain, botUpdate, botRelease, suppressBot, botSay, DIFF } from './bots.js';
import { R as RANGE, initRange, rayTargets, hitTarget, hitBox, rangeExplosion, updateRange, startDrill, dummyUpdate, resetPaper } from './range.js';

const Q = new URLSearchParams(location.search);
const AUTO = Q.has('auto'), MANUAL = Q.has('manual'), DBG = Q.has('dbg');
const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- save
const SAVE_KEY = 'humanwar.save.v1';
const save = (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })();
for (const [k, v] of Object.entries({ wins: 0, losses: 0, ties: 0, kills: 0, deaths: 0, caps: 0, xp: 0, battles: 0, bestDrill: 0, rangeShots: 0, rangeHits: 0, music: 0.6, sfx: 1, quality: 2, shake: true, primary: 'rifle', size: 6, diff: 1, len: 6 })) save[k] ??= v;
function writeSave(flash) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { }
  if (flash) { const s = $('saved'); s.classList.remove('show'); void s.offsetWidth; s.classList.add('show'); }
}
const RANKS = [[0, 'Private'], [150, 'Private First Class'], [400, 'Corporal'], [800, 'Sergeant'], [1400, 'Staff Sergeant'], [2200, 'Lieutenant'], [3300, 'Captain'], [4800, 'Major'], [6800, 'Colonel'], [10000, 'General']];
const rankOf = x => { let r = RANKS[0]; for (const k of RANKS) if (x >= k[0]) r = k; return r[1]; };
function addXP(n) { save.xp += n; if (G.battle) G.battle.xp += n; }

// ---------------------------------------------------------------- renderer
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: MANUAL });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 1500);
C.scene = scene; C.camera = camera; C.SND = SND;
let composer, film;
const FilmShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.03 }, res: { value: new THREE.Vector2(1, 1) }, hurt: { value: 0 }, flash: { value: 0 }, desat: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, grain, hurt, flash, desat; uniform vec2 res; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5; float r2 = dot(c,c);
      vec2 off = c * r2 * (0.005 + hurt * 0.02);
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      float l = dot(col, vec3(0.3, 0.59, 0.11));
      col = mix(col, vec3(l), clamp(desat + hurt * 0.5, 0.0, 1.0));
      col = mix(col, col * vec3(1.06, 1.0, 0.92), 0.5);                       // a warm, dusty grade
      col *= mix(1.0, 0.5, smoothstep(0.08, 0.7, r2 * 1.5));
      col = mix(col, vec3(0.45, 0.02, 0.0), smoothstep(0.08, 0.5, r2) * hurt * 0.85);
      col += vec3(1.0, 0.95, 0.85) * flash;
      float n = h(vUv * res + fract(time) * 91.7) - 0.5;
      col += n * grain * (0.35 + 0.65 * (1.0 - l));
      gl_FragColor = vec4(col, 1.0);
    }`,
};
function buildComposer() {
  const pr = Math.min(devicePixelRatio, save.quality >= 2 ? 2 : save.quality >= 1 ? 1.25 : 1);
  renderer.setPixelRatio(pr);
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: save.quality >= 1 && pr < 1.5 && !Q.has('nomsaa') ? 4 : 0 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  if (save.quality >= 3 && !Q.has('noao')) {
    const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
    ao.updateGtaoMaterial({ radius: 0.4, distanceExponent: 1.5, thickness: 1.2, scale: 1.1, samples: 12 });
    ao.blendIntensity = 0.85; composer.addPass(ao);
  }
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.5, 0.9));
  composer.addPass(new OutputPass());
  film = new ShaderPass(FilmShader); composer.addPass(film);
  renderer.shadowMap.type = save.quality >= 1 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); film.uniforms.res.value.set(w, h); }
  const ov = $('overlay'); ov.width = w * devicePixelRatio; ov.height = h * devicePixelRatio; ov.style.width = w + 'px'; ov.style.height = h + 'px';
}
addEventListener('resize', resize);

const world = makeWorld(scene, renderer); C.world = world;
const fx = makeFX(scene); C.fx = fx;
fx.onShellLand = (p, big) => SND.shellLand(p, big);

// ---------------------------------------------------------------- state
const G = {
  state: 'loading', t: 0, camYaw: Math.PI, camPitch: -0.1, camTarget: V(), saveT: 0,
  mouse: { x: innerWidth / 2, y: innerHeight / 2, inside: false, left: false, right: false }, lastShot: -99,
  battle: null, cook: -1, holdThrow: false, aimPoint: V(), aimDist: 50, help: true,
};
C.G = G;
const keys = new Set();
const timers = [];
function later(fn, s) { timers.push({ t: G.t + s, fn }); }
function runTimers() {
  const due = timers.filter(x => x.t <= G.t);
  if (!due.length) return;
  for (const x of due) timers.splice(timers.indexOf(x), 1);
  for (const x of due) { try { x.fn(); } catch (e) { console.error(e); } }
}
let P = null;            // you
const bots = [], dummies = [];
const KINDS = {};

// ---------------------------------------------------------------- loading
const loader = new GLTFLoader();
const files = ['human', 'motion', 'human-base-animations', 'butler', 'coach'];
const progress = {};
const loadGLB = name => new Promise((res, rej) => loader.load(`models/${name}.glb`, res, e => {
  if (e.total) { progress[name] = e.loaded / e.total; const s = Object.values(progress).reduce((a, b) => a + b, 0) / files.length; $('loadbar').style.width = (s * 60) + '%'; }
}, rej));
const tick = () => new Promise(r => setTimeout(r, 0));
const LT0 = performance.now(), lg = m => { if (Q.has('loadlog')) console.log('[load ' + ((performance.now() - LT0) / 1000).toFixed(1) + 's] ' + m); };   // ?loadlog=1 times the loading steps
const ALLY_NAMES = ['HAWK', 'BISHOP', 'DUTCH', 'ROOK', 'GHOST', 'ACE', 'DOC'];
const ENEMY_NAMES = ['WOLF', 'FANG', 'RAVEN', 'COBRA', 'JACKAL', 'TALON', 'BRUTE', 'VIPER'];
function makeUnit(kindName, team, opts = {}) {
  const s = new Soldier(KINDS[kindName], scene, { clone: !opts.isPlayer, onStep });
  s.update(1 / 60, {}); s.pivot.updateMatrixWorld(true);
  dressSoldier(s, team === 0 ? 'ally' : team === 1 ? 'enemy' : 'dummy');
  const u = { s, team, hp: 100, maxHp: 100, alive: true, name: opts.name || 'YOU', isPlayer: !!opts.isPlayer, kind: kindName, kills: 0, deaths: 0, voice: opts.voice || 'me', active: false, deadT: 0, hurtT: 99 };
  if (opts.loadout) u.arms = new Arms(s, scene, opts.loadout, { onEvent: (ty, d) => armsEvent(u, ty, d), infinite: false });
  C.units.push(u);
  return u;
}
async function load() {
  const g = {};
  await Promise.all(files.map(async f => { g[f] = await loadGLB(f); }));
  const motion = g.motion, moves = g['human-base-animations'];
  for (const k of ['human', 'butler', 'coach']) {
    $('loadtext').textContent = k === 'human' ? 'kitting you out' : 'mustering the troops'; await tick();
    lg('prepare ' + k); KINDS[k] = prepareKind(g[k], motion, moves); lg('prepared ' + k);
    $('loadbar').style.width = (60 + Object.keys(KINDS).length * 8) + '%';
  }
  $('loadtext').textContent = 'issuing weapons'; await tick(); lg('units');
  P = makeUnit('human', 0, { isPlayer: true, loadout: [...SLOTS] });
  C.player = P;
  const bodies = ['human', 'butler', 'coach'];
  for (let i = 0; i < 7; i++) { const u = makeUnit(bodies[i % 3], 0, { name: ALLY_NAMES[i], voice: i % 2 ? 'a2' : 'a1', loadout: [i === 2 ? 'lmg' : i === 5 ? 'sniper' : i === 4 ? 'shotgun' : 'rifle', 'grenade'] }); newBrain(u); bots.push(u); }
  for (let i = 0; i < 8; i++) { const u = makeUnit(bodies[(i + 1) % 3], 1, { name: ENEMY_NAMES[i], voice: i % 2 ? 'e2' : 'e1', loadout: [i === 3 ? 'lmg' : i === 6 ? 'sniper' : i === 1 ? 'shotgun' : 'ak', 'grenade'] }); newBrain(u); bots.push(u); }
  for (let i = 0; i < 3; i++) { const u = makeUnit('human', 2, { name: 'DUMMY ' + (i + 1) }); dummies.push(u); }
  // warm up every shader with everybody visible, so nothing stutters the first time it appears
  $('loadtext').textContent = 'warming up'; await tick();
  lg('build war'); world.build('war'); lg('built');
  C.units.forEach((u, i) => { u.s.setVisible(true); u.s.place(Math.cos(i) * 4, Math.sin(i) * 4, 0); if (u.arms) { u.arms.show(); u.arms.pose(0.016, {}); } });
  for (const id in P.arms.guns) P.arms.guns[id].visible = true;
  fx.lights.forEach(L => L.l.intensity = 1);
  updateCamera(0.016);
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch (e) { console.log('compile', e); }
  lg('compiled'); composer.render(); lg('rendered');
  fx.lights.forEach(L => L.l.intensity = 0);
  $('loadbar').style.width = '100%';
}

// ---------------------------------------------------------------- footsteps
function onStep(s, e) {
  if (G.state !== 'play' && G.state !== 'dead') return;
  const mine = P && s === P.s;
  const surface = world.groundKind(s.pos.x, s.pos.z);
  if (e.jump) return;
  if (e.land) return SND.land(e.land, mine, mine ? null : s.pos);
  if (e.body) return SND.bodyFall(s.pos, Math.min(1, e.body / 5));
  if (!s.visible) return;
  if (!mine && s.pos.distanceTo(P.s.pos) > 40) return;
  SND.step({ ...e, pan: mine ? e.side * 0.12 : 0, pos: mine ? null : V().set(s.pos.x, 0.1, s.pos.z), surface: surface === 'dirt' && world.kind === 'range' && Math.abs(s.pos.z - 3) < 4 ? 'gravel' : surface, mine });
  if (surface === 'dirt' || surface === 'mud') { if (Math.random() < (e.run > 0.5 ? 0.6 : 0.2)) fx.dust(V().set(s.pos.x, 0, s.pos.z), 2, surface === 'mud' ? [0.25, 0.2, 0.15] : [0.42, 0.36, 0.27], 0.35); }
}

// ---------------------------------------------------------------- weapon events (sounds, grenades)
function armsEvent(u, type, d) {
  const pos = u.isPlayer ? null : (u.chest || u.s.pos);
  if (['magOut', 'magIn', 'charge', 'bolt', 'shell', 'dry', 'switch', 'pin', 'pump'].includes(type)) SND.mech(type, pos);
  else if (type === 'pumpLater') later(() => SND.mech('pump', u.isPlayer ? null : (u.chest || u.s.pos)), 0.2);
  else if (type === 'reloadStart') { if (u.arms.W.id === 'rpg') later(() => SND.mech('rocketIn', u.isPlayer ? null : u.chest), u.arms.reloadDur * 0.6); if (u.isPlayer && C.mode === 'war' && Math.random() < 0.35) myVoice('reload'); }
  else if (type === 'throw') {
    if (u.isPlayer && !u.bot) {
      const hand = d.pos, tgt = G.aimPoint.clone();
      const dd = Math.hypot(tgt.x - hand.x, tgt.z - hand.z); if (dd > 42) tgt.lerpVectors(hand, tgt, 42 / dd);
      const fuse = G.cook >= 0 ? Math.max(0.15, 3.6 - (G.t - G.cook)) : 3.4;
      throwGrenade(u, hand, lobVelocity(hand, tgt, 19), fuse);
      G.cook = -1;
      if (C.mode === 'war' && Math.random() < 0.5) myVoice('frag');
    } else botRelease(u, d.pos);
  }
}
let myVoiceT = 0;
function myVoice(line) { if (G.t < myVoiceT) return; const n = { reload: 2, frag: 2, down: 3, contact: 3, hit: 2 }[line] || 1; const dd = SND.say(`me_${line}${Math.floor(Math.random() * n)}`, { gain: 0.8 }); if (dd) { myVoiceT = G.t + dd + 2; P.s.talkT = dd; } }

// ---------------------------------------------------------------- input
const NUM = { Digit1: 'pistol', Digit2: 'primary', Digit3: 'shotgun', Digit4: 'sniper', Digit5: 'lmg', Digit6: 'rpg' };
addEventListener('keydown', e => {
  if (e.metaKey) return;
  if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); e.preventDefault(); return; }
  if (e.code === 'KeyM') { save.music = save.music > 0 ? 0 : 0.6; SND.setMusic(save.music); syncSettings(); writeSave(); }
  if (G.state === 'result' && (e.code === 'Enter' || e.code === 'Space')) { $('resultPanel').querySelector('button')?.click(); return; }
  if (G.state !== 'play' && G.state !== 'dead') return;
  keys.add(e.code);
  if (e.code === 'Tab') { document.body.classList.add('tab'); e.preventDefault(); }
  if (e.repeat) { e.preventDefault(); return; }
  if (G.state !== 'play') return;
  if (e.code === 'Space') G.jumpReq = true;
  if (e.code === 'KeyC' || e.code === 'ControlLeft') G.crouch = !G.crouch;
  if (e.code === 'KeyR') P.arms.startReload();
  if (e.code === 'KeyE') G.useReq = true;
  if (e.code === 'KeyG' || e.code === 'Digit7') startCook();
  if (NUM[e.code]) selectWeapon(NUM[e.code]);
  if (e.code === 'KeyQ' || e.code === 'KeyF') { /* reserved */ }
  e.preventDefault();
});
addEventListener('keyup', e => {
  keys.delete(e.code);
  if (e.code === 'Tab') document.body.classList.remove('tab');
  if (e.code === 'KeyG' || e.code === 'Digit7') releaseCook();
});
addEventListener('blur', () => { keys.clear(); G.mouse.left = G.mouse.right = false; document.body.classList.remove('tab'); });
canvas.addEventListener('pointermove', e => { G.mouse.x = e.clientX; G.mouse.y = e.clientY; G.mouse.inside = true; });
addEventListener('pointermove', e => { G.mouse.x = e.clientX; G.mouse.y = e.clientY; });
document.addEventListener('mouseleave', () => { G.mouse.inside = false; });
document.addEventListener('mouseenter', () => { G.mouse.inside = true; });
canvas.addEventListener('pointerdown', e => {
  G.mouse.inside = true; G.mouse.x = e.clientX; G.mouse.y = e.clientY;
  if (e.button === 0) G.mouse.left = true; if (e.button === 2) G.mouse.right = true;
  try { canvas.setPointerCapture(e.pointerId); } catch { }
});
addEventListener('pointerup', e => { if (e.button === 0) G.mouse.left = false; if (e.button === 2) G.mouse.right = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (G.state !== 'play') return;
  const have = SLOTS.filter(id => P.arms.guns[id]);
  const i = have.indexOf(P.arms.cur), n = have.length;
  if (Math.abs(e.deltaY) > 10) selectWeapon(have[(i + (e.deltaY > 0 ? 1 : -1) + n) % n], true);
}, { passive: false });
function selectWeapon(id, exact = false) {
  if (id === 'primary') id = C.mode === 'war' ? G.primary : 'rifle';
  if (!exact && C.mode === 'war' && !P.arms.guns[id]) return;
  if (P.arms.select(id)) {
    if (C.mode === 'range') { const tip = { rpg: 'r_rpg', sniper: 'r_sniper' }[id]; if (tip && !G.tips[tip]) { G.tips[tip] = true; instructor(tip); } }
  }
}
function startCook() {
  const a = P.arms.ammo.grenade;
  if (!P.alive || G.cook >= 0 || P.arms.throwT >= 0 || (!P.arms.infinite && a.mag + a.res <= 0)) return;
  if (P.arms.startThrow()) { G.cook = G.t; G.holdThrow = true; if (C.mode === 'range' && !G.tips.r_grenade) { G.tips.r_grenade = true; instructor('r_grenade'); } }
}
function releaseCook() { G.holdThrow = false; }

// ---------------------------------------------------------------- modes
function showScreen(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('show', s.id === id); }
function clearBattlefield() {
  fx.clear();
  for (const g of C.grenades) { g.m.visible = false; g.m.userData.busy = false; } C.grenades.length = 0;
  for (const r of C.rockets) { r.m.visible = false; r.m.userData.busy = false; } C.rockets.length = 0;
  C.droppedGuns.length = 0; C.noises.length = 0; timers.length = 0;
  for (const u of C.units) { u.active = false; u.s.setVisible(false); if (u.arms) u.arms.hideAll(); }
  $('feed').innerHTML = ''; $('big').innerHTML = ''; $('dead').innerHTML = '';
}
function activate(u, x, z, yaw) {
  u.active = true; u.alive = true; u.hp = u.maxHp; u.deadT = 0; u.s.dead = false; u.hurtT = 99; u.gettingUp = false;
  u.s.resetActs(); u.s.place(x, z, yaw); u.s.setVisible(true);
  if (u.arms) { u.arms.pickUp(); u.arms.refill(); u.arms.reloadT = -1; u.arms.throwT = -1; u.arms.cycleT = -1; u.arms.show(); }
  if (u.bot) { newBrain(u, u.bot.role); u.bot.aimYaw = yaw; }
}
function fadeHelp() { $('help').classList.remove('fade'); clearTimeout(fadeHelp.t); fadeHelp.t = setTimeout(() => $('help').classList.add('fade'), 15000); }
function startRange() {
  clearBattlefield(); fadeHelp();
  world.build('range'); initRange(); resetPaper();
  C.mode = 'range'; SND.setMode('range');
  document.body.classList.remove('war'); document.body.classList.add('range');
  P.arms.infinite = true;
  for (const id of SLOTS) P.arms.give(id);
  activate(P, world.spawn.x, world.spawn.z, world.spawn.yaw);
  P.arms.select('rifle'); P.arms.switchT = 0;
  const spots = [[-17, -21, 0.3], [-14.5, -25, 0.1], [-19.5, -27, -0.2]];
  dummies.forEach((u, i) => { activate(u, spots[i][0], spots[i][1], spots[i][2]); u.home = { x: spots[i][0], z: spots[i][1], yaw: spots[i][2] }; u.faceYou = i !== 1; });
  G.camYaw = Math.PI; G.camPitch = -0.08; camInit = false;
  C.stats = { shots: 0, hits: 0, kills: 0, deaths: 0, heads: 0, caps: 0 };
  G.tips = {}; G.battle = null;
  G.state = 'play'; showScreen(null);
  document.body.classList.add('playing');
  SND.musicPlaying(true);
  later(() => instructor('r_welcome'), 1.2);
  bigText('TESTING RANGE', 'try everything · E at the bell for the pop-up drill', 3.5);
}
function startWar() {
  clearBattlefield(); fadeHelp();
  world.build('war');
  C.mode = 'war'; SND.setMode('war');
  document.body.classList.add('war'); document.body.classList.remove('range');
  const size = +save.size, diff = +save.diff;
  C.diff = diff; C.dmgToPlayer = DIFF[diff].dmg;
  G.primary = save.primary;
  // your kit: one primary, the pistol, the launcher, grenades
  P.arms.infinite = false;
  for (const id of SLOTS) if (!['pistol', 'rpg', G.primary].includes(id)) P.arms.take(id);
  for (const id of ['pistol', 'rpg', G.primary, 'grenade']) P.arms.give(id);
  const tickets = size * 6;
  G.battle = { size, tickets: [tickets, tickets], max: tickets, time: save.len * 60, len: save.len * 60, bleedT: [0, 0], xp: 0, kills: 0, deaths: 0, caps: 0, over: false, said: {}, start: G.t };
  // start: Alpha is ours, Charlie is theirs, Bravo is anyone's
  const [A, B, Cc] = world.flags; A.owner = 0; A.prog = 1; Cc.owner = 1; Cc.prog = -1; B.owner = -1; B.prog = 0;
  activate(P, rnd(-4, 4), world.bases[0].z - 2, Math.PI);
  P.arms.select(G.primary); P.arms.switchT = 0;
  let ai = 0, ei = 0;
  for (const u of bots) {
    if (u.team === 0 && ai < size - 1) { const b = world.bases[0]; activate(u, b.x + rnd(-12, 12), b.z + rnd(-6, 2), Math.PI); ai++; u.kills = u.deaths = 0; }
    else if (u.team === 1 && ei < size) { const b = world.bases[1]; activate(u, b.x + rnd(-12, 12), b.z + rnd(-2, 6), 0); ei++; u.kills = u.deaths = 0; }
  }
  P.kills = P.deaths = 0;
  C.stats = { shots: 0, hits: 0, kills: 0, deaths: 0, heads: 0, caps: 0 };
  G.camYaw = Math.PI; G.camPitch = -0.1; camInit = false;
  G.state = 'play'; showScreen(null);
  document.body.classList.add('playing');
  SND.musicPlaying(true); SND.sting('start');
  bigText('GO TO WAR', `${DIFF[diff].name} · ${size} V ${size} · TAKE THE FLAGS`, 3.5);
  later(() => radio('c_brief'), 1.0);
  save.battles++; writeSave();
}
function toTitle() {
  clearBattlefield();
  if (world.kind !== 'range') { world.build('range'); initRange(); }
  C.mode = 'title'; SND.setMode('title');
  document.body.classList.remove('playing', 'war', 'range');
  activate(P, 0, 2.5, Math.PI * 0.75);
  P.arms.infinite = true; for (const id of SLOTS) P.arms.give(id); P.arms.select('rifle'); P.arms.switchT = 0;
  G.state = 'title'; showScreen('title'); G.battle = null;
  $('career').innerHTML = `${rankOf(save.xp)} · ${save.xp} XP<br>${save.wins} wins · ${save.losses} losses · ${save.ties} ties · ${save.kills} kills${save.bestDrill ? ` · best drill ${save.bestDrill}` : ''}`;
  camInit = false;
}

// ---------------------------------------------------------------- talking
let capT = 0;
function caption(who, text, dur = 3) { const c = $('caption'); c.innerHTML = who ? `<span class="who">${who}</span>${text}` : text; c.classList.add('show'); capT = dur; }
const LINES = {
  r_welcome: 'Welcome to the testing range, soldier. Pick any weapon with the number keys, and let it rip.', r_grenade: 'Hold G to cook a grenade. Let go to throw it.', r_rpg: 'Rocket launcher. Mind the back blast.',
  r_sniper: 'Right click to look down the scope. Breathe out, then squeeze.', r_drill: 'Pop-up drill. Targets in three. Two. One.', r_good: 'Outstanding shooting, soldier.', r_ok: 'Not bad. Run it again.',
  r_bad: 'My grandmother shoots better than that.', r_barrel: 'Boom. That is what the red ones do.', r_car: 'Well. That car is not going anywhere.', r_dummy: 'The dummy felt that one.', r_war: 'When you are ready, go to war.',
  c_brief: 'Listen up! Take the flags, hold them, and push them back. Move out!', c_capA: 'We have taken Alpha!', c_capB: 'Bravo is ours!', c_capC: 'We captured Charlie!', c_lostA: 'We lost Alpha!', c_lostB: 'The enemy has taken Bravo!', c_lostC: 'We lost Charlie!',
  c_lowUs: 'Our reinforcements are running low!', c_lowThem: 'The enemy is almost out of men. Keep pushing!', c_minute: 'One minute remaining!', c_win: 'Victory! The field is ours!', c_lose: 'We have been defeated. Fall back!', c_tie: 'Time is up. It is a stalemate.',
};
let instrT = 0;
function instructor(id) { if (G.t < instrT && id !== 'r_drill') return; const d = SND.say(id, { gain: 1.1 }); instrT = G.t + (d || 2) + 1.5; caption('INSTRUCTOR', LINES[id], Math.max(2.5, (d || 2) + 0.5)); }
function radio(id) { const r = SND.radio([id]); caption('COMMAND', LINES[id], Math.max(2.5, r && r.end ? r.end : 2.5)); }
function toast(text, cls = '') { const t = document.createElement('div'); t.className = 'toast ' + cls; t.textContent = text; $('toasts').appendChild(t); setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3400); }
let bigT = 0;
function bigText(t, s = '', dur = 2.5) { $('big').innerHTML = `<div class="t">${t}</div><div class="s">${s}</div>`; $('big').style.opacity = 1; bigT = dur; }
let scoreT = 0;
function scoreToast(text) { const e = $('scoreToast'); e.textContent = text; e.classList.add('show'); scoreT = 1.4; }
function feed(killer, victim, info) {
  const cls = u => !u ? 'w' : u.isPlayer ? 'me' : u.team === 0 ? 'a' : u.team === 1 ? 'e' : 'w';
  const w = info.weapon ? (WEAPONS[info.weapon]?.name || info.weapon).split(' ').slice(-1)[0] : '';
  const div = document.createElement('div');
  div.innerHTML = `<span class="kf">${killer && killer !== victim ? `<span class="${cls(killer)}">${killer.name}</span>` : ''}<span class="w">${info.part === 'head' ? '✱ ' : ''}${w}${info.blast ? ' ✸' : ''}</span><span class="${cls(victim)}">${victim.name}</span></span>`;
  $('feed').prepend(div);
  while ($('feed').children.length > 6) $('feed').lastChild.remove();
  setTimeout(() => { div.style.opacity = 0; }, 6000); setTimeout(() => div.remove(), 7000);
}

// ---------------------------------------------------------------- events from combat
C.events.rayTargets = (o, d, maxT) => world.kind === 'range' ? rayTargets(o, d, maxT) : null;
C.events.hitTarget = (t, p, d, W, u, local) => hitTarget(t, p, d, W, u, local);
C.events.hitBox = (box, dmg, u, p) => { if (world.kind === 'range') hitBox(box, dmg, u, p); };
C.events.explosion = (pos, power, owner, Rr) => { if (world.kind === 'range') rangeExplosion(pos, power, owner, Rr); };
C.events.suppress = (u, k) => { if (u.bot) suppressBot(u, k); else if (u.isPlayer) G.supp = Math.min(1, (G.supp || 0) + k * 0.4); };
C.events.targetScore = (text) => scoreToast(text);
C.events.instructor = id => instructor(id);
let hitT = 0, hitKill = false, hitHead = false;
C.events.hitmarker = (v, killed, head) => { hitT = 0.25; hitKill = killed; hitHead = head; SND.hitmarker(killed, head); };
C.events.playerHurt = (dmg, info, by) => {
  G.hurtFlash = Math.min(1, (G.hurtFlash || 0) + dmg / 50);
  let rel = 0;
  if (by && by !== P) { const a = Math.atan2(by.s.pos.x - P.s.pos.x, by.s.pos.z - P.s.pos.z); rel = wrapPi(a - G.camYaw); C.hurtDir.push({ a: rel, t: 1.2 }); }
  SND.hurt(Math.min(1, dmg / 40), Math.sin(rel));
  if (dmg > 25 && Math.random() < 0.3) myVoice('hit');
  C.shake = Math.max(C.shake, Math.min(0.5, dmg / 80));
};
C.events.botHurt = (v, by) => { if (v.bot && by && by.team !== v.team) { v.bot.target = by; v.bot.seenT = C.t; v.bot.lastSeen.copy(by.s.pos); v.bot.supp = Math.min(1.5, v.bot.supp + 0.6); if (Math.random() < 0.3) botSay(v, 'hit', 0.5); } };
C.events.kill = (v, by, info) => {
  if (C.mode === 'range') { if (v.team === 2 && by === P) { C.stats.kills++; if (Math.random() < 0.35) instructor('r_dummy'); } return; }
  feed(by, v, info);
  const B = G.battle; if (!B || B.over) return;
  if (v.team === 0 || v.team === 1) { B.tickets[v.team] = Math.max(0, B.tickets[v.team] - 1); }
  if (v === P) { B.deaths++; save.deaths++; P.respawnT = 6; G.state = 'dead'; G.spawnAt = 'base'; G.killedBy = by; showDead(); writeSave(); }
  if (by === P && v !== P) {
    B.kills++; save.kills++; C.stats.kills++; addXP(info.part === 'head' ? 15 : 10);
    toast(`${info.part === 'head' ? 'HEADSHOT · ' : ''}${v.name} DOWN  +${info.part === 'head' ? 15 : 10}`, 'gold');
    if (Math.random() < 0.3) later(() => myVoice('down'), 0.4);
  }
  // somebody nearby says something
  const near = bots.filter(b => b.active && b.alive && b.s.pos.distanceTo(v.s.pos) < 30);
  const friend = near.find(b => b.team === v.team), foe = near.find(b => b.team !== v.team);
  if (friend && Math.random() < 0.6) later(() => botSay(friend, 'man', 0.8), 0.6);
  else if (foe && by === foe && Math.random() < 0.5) later(() => botSay(foe, 'down', 0.8), 0.5);
  v.respawnT = 6.5;
};
C.events.grenadeThrown = (u, from) => {
  // the other side notices a grenade landing near them
  for (const b of bots) if (b.active && b.alive && b.team !== u.team && b.s.pos.distanceTo(from) < 25 && Math.random() < 0.5) { later(() => botSay(b, 'nade', 0.7), 0.6 + Math.random() * 0.4); break; }
};

// ---------------------------------------------------------------- the player
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), tmpO = V(), tmpD = V();
function cursorAim() {
  // where the cursor points in the world: walls, ground, soldiers, targets
  ndc.set(G.mouse.x / innerWidth * 2 - 1, -(G.mouse.y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const o = tmpO.copy(ray.ray.origin), d = tmpD.copy(ray.ray.direction);
  const skip = G.scoped ? 0.3 : Math.max(0.5, camera.position.distanceTo(P.head || P.s.pos) * 0.9);
  o.addScaledVector(d, skip);
  let t = 600;
  const wh = world.ray(o, d, t, true, 2.6); if (wh) t = wh.t;   // (the range roof overhead doesn't count)
  const uh = rayUnits(o, d, t, P); if (uh) t = uh.t;
  const th = C.events.rayTargets(o, d, t); if (th) t = th.t;
  G.aimPoint.copy(o).addScaledVector(d, t);
  G.aimDist = t + skip;
  G.aimUnit = uh && uh.t <= t + 1e-3 ? uh.unit : null;
}
function inputMove() {
  let x = 0, y = 0;
  if (keys.has('KeyW')) y += 1; if (keys.has('KeyS')) y -= 1; if (keys.has('KeyA')) x -= 1; if (keys.has('KeyD')) x += 1;
  if (!x && !y) return null;
  return G.camYaw + Math.atan2(-x, y);
}
function playerStep(dt) {
  const A = P.arms, S = P.s;
  if (!P.alive) { A.update(dt, { trigger: false }); return; }
  if (AUTO) return autopilot(dt);
  cursorAim();
  const move = G.state === 'play' ? inputMove() : null;
  const aim = G.mouse.right && G.state === 'play';
  const trigger = G.mouse.left && G.state === 'play' && G.mouse.inside !== false;
  if (trigger) G.lastShot = G.t;
  const sprint = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && move != null && !aim && !trigger && Math.abs(wrapPi(move - G.camYaw)) < 1.2;
  if (sprint && G.crouch) G.crouch = false;
  const combat = aim || trigger || G.t - G.lastShot < 2.2 || A.reloadT >= 0 && G.t - G.lastShot < 4 ? 1 : 0;
  const speed = G.crouch ? S.vc * 1.05 : aim ? S.vw * 1.05 : sprint ? S.vr * 1.3 : combat ? S.vr * 0.78 : S.vr;
  // aim from the eyes to the cursor point
  const eye = P.head || V().set(S.pos.x, 1.6, S.pos.z);
  let dx = G.aimPoint.x - eye.x, dy = G.aimPoint.y - eye.y, dz = G.aimPoint.z - eye.z, hd = Math.hypot(dx, dz);
  if (hd < 1.2) { dx = Math.sin(G.camYaw); dz = Math.cos(G.camYaw); dy = Math.sin(G.camPitch); hd = 1; }
  const cmd = { move, speed: move != null ? speed : 0, aimYaw: Math.atan2(dx, dz), aimPitch: Math.atan2(dy, hd), combat: combat || G.holdThrow ? 1 : 0, crouch: G.crouch, jump: G.jumpReq, sprint };
  G.jumpReq = false;
  S.update(dt, cmd);
  wireSlow.v = false; world.collide(S.pos, 0.33, wireSlow); if (wireSlow.v) S.vel.multiplyScalar(Math.exp(-6 * dt));
  // grenade held back while G is down (cooking), thrown on release
  if (A.throwT >= 0 && G.holdThrow && !A.thrown) {
    const hold = S.kind.release * 0.55;
    if (A.throwT > hold) { A.throwT = hold; const up = S.ups.OverhandThrow; if (up) up.t = hold; }
    if (G.t - G.cook > 3.6) { G.holdThrow = false; }   // cooked too long — let it go now
  }
  const fired = A.update(dt, { trigger: trigger && !G.holdThrow, aim, sprint, crouch: G.crouch });
  A.pose(dt, {});
  refreshHitShapes(P);
  if (fired) {
    fire(P, G.aimPoint);
    // recoil climbs the view a little
    const k = A.W.recoil * (aim ? 0.5 : 0.8);
    G.camPitch = clamp(G.camPitch + k * 0.35, -1.2, 0.8); G.camYaw += (Math.random() - 0.5) * k * 0.25;
  }
  if (G.cook >= 0 && A.thrown) G.cook = -1;
  if (A.throwT < 0) G.holdThrow = false;
  // E: use
  if (G.useReq) { G.useReq = false; const c = context(); if (c) c.go(); }
  P.hurtT += dt;
  if (P.hurtT > 5 && P.hp < P.maxHp) P.hp = Math.min(P.maxHp, P.hp + dt * 22);
  SND.body({ speed: S.speed, exertion: S.exertion, hurt: 1 - P.hp / P.maxHp });
}
const wireSlow = { v: false };
function context() {
  if (C.mode === 'range' && world.bell && Math.hypot(P.s.pos.x - world.bell.x, P.s.pos.z - world.bell.z) < 2.2 && !RANGE.drill) return { label: 'Start the pop-up drill', go: () => startDrill() };
  if (C.mode === 'war') for (const p of world.props) if (p.kind === 'ammo' && p.team === 0 && Math.hypot(P.s.pos.x - p.x, P.s.pos.z - p.z) < 2.6) return { label: 'Refill ammo', go: () => { P.arms.refill(); SND.mech('pickup'); toast('AMMO REFILLED', 'good'); } };
  return null;
}
// autopilot for testing (the player plays like a bot)
let autoBrain = null;
function autopilot(dt) {
  const S = P.s, A = P.arms;
  if (C.mode === 'war') {
    if (!autoBrain) { P.bot = null; newBrain(P); autoBrain = P.bot; P.voice = 'me'; }
    P.bot = autoBrain;
    const out = botUpdate(P, dt);
    S.update(dt, out.cmd); world.collide(S.pos, 0.33);
    const fired = A.update(dt, { trigger: out.trigger, aim: false, sprint: out.cmd.sprint });
    A.pose(dt, {}); refreshHitShapes(P);
    if (fired && out.aimPoint) fire(P, out.aimPoint, { spreadMul: 0.8 });
    P.bot = null;   // so nothing else treats you as a bot
    G.camYaw = dampAngle(G.camYaw, S.aimYaw, 2, dt);
  } else {
    // range: shoot targets, cycle weapons, throw grenades
    G.autoT = (G.autoT || 0) - dt;
    const tg = world.targets.filter(t => t.kind === 'paper' || t.kind === 'plate' || (t.kind === 'barrel' && !t.dead) || (t.kind === 'car' && !t.dead));
    if (!G.autoTgt || G.autoT <= 0) { G.autoTgt = pick(tg); G.autoT = 3; const w = pick(['rifle', 'pistol', 'shotgun', 'sniper', 'lmg', 'rpg']); A.select(w); if (Math.random() < 0.2) { A.startThrow(); G.cook = G.t; } }
    const t = G.autoTgt; G.aimPoint.set(t.x, t.cy || 0.6, t.z);
    const eye = P.head || V().set(S.pos.x, 1.6, S.pos.z);
    const yaw = Math.atan2(t.x - eye.x, t.z - eye.z), pit = Math.atan2(G.aimPoint.y - eye.y, Math.hypot(t.x - eye.x, t.z - eye.z));
    S.update(dt, { move: null, aimYaw: yaw, aimPitch: pit, combat: 1 }); world.collide(S.pos, 0.33);
    const fired = A.update(dt, { trigger: Math.abs(wrapPi(S.yaw + S.twist - yaw)) < 0.3 && Math.random() < 0.5, aim: true });
    A.pose(dt, {}); refreshHitShapes(P);
    if (fired) fire(P, G.aimPoint);
    G.camYaw = dampAngle(G.camYaw, yaw, 3, dt);
  }
}

// ---------------------------------------------------------------- everyone else
function unitsStep(dt) {
  for (const u of bots) {
    if (!u.active) continue;
    const S = u.s;
    if (!u.alive) {
      u.deadT += dt; S.update(dt, {}); world.collide(S.pos, 0.3);
      u.respawnT -= dt;
      if (u.respawnT <= 0 && G.battle && !G.battle.over && G.battle.tickets[u.team] > 0) respawnBot(u);
      continue;
    }
    const out = botUpdate(u, dt);
    S.update(dt, out.cmd);
    wireSlow.v = false; world.collide(S.pos, 0.33, wireSlow); if (wireSlow.v) S.vel.multiplyScalar(Math.exp(-6 * dt));
    const fired = u.arms.update(dt, { trigger: out.trigger, aim: out.cmd.combat > 0.5 && S.speed < 1, sprint: out.cmd.sprint, crouch: out.cmd.crouch });
    u.arms.pose(dt, {});
    refreshHitShapes(u);
    if (fired && out.aimPoint) fire(u, out.aimPoint, { spreadMul: 0.85 });
    u.hurtT += dt; if (u.hurtT > 6 && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + dt * 15);
  }
  for (const u of dummies) {
    if (!u.active) continue;
    const cmd = dummyUpdate(u, dt);
    u.s.update(dt, cmd); world.collide(u.s.pos, 0.3);
    if (u.alive) refreshHitShapes(u);
    u.hurtT += dt; if (u.alive && u.hurtT > 3) u.hp = u.maxHp;
  }
  if (!P.alive) { P.s.update(dt, {}); world.collide(P.s.pos, 0.3); P.deadT += dt; }
  separate();
}
function separate() {
  const list = C.units.filter(u => u.active && u.alive && !u.s.fly);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i].s.pos, b = list[j].s.pos, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), Rr = 0.62;
    if (d < Rr && d > 1e-4) { const p = (Rr - d) / d * 0.5; a.x -= dx * p; a.z -= dz * p; b.x += dx * p; b.z += dz * p; }
  }
}
function spawnPoint(team) {
  const B = G.battle;
  const base = world.bases[team];
  const opts = [{ x: base.x, z: base.z, w: 1 }];
  for (const F of world.flags) if (F.owner === team && !F.contested) opts.push({ x: F.x, z: F.z, w: 1.4, flag: F });
  let tot = opts.reduce((a, o) => a + o.w, 0), r = Math.random() * tot, o = opts[0];
  for (const x of opts) { r -= x.w; if (r <= 0) { o = x; break; } }
  void B;
  return o;
}
function respawnBot(u) {
  const sp = spawnPoint(u.team);
  const p = V(sp.x + rnd(-6, 6), 0, sp.z + rnd(-6, 6));
  for (let k = 0; k < 4; k++) world.collide(p, 0.6);
  activate(u, p.x, p.z, u.team === 0 ? Math.PI : 0);
}
function respawnPlayer() {
  let sp = world.bases[0], F = null;
  if (G.spawnAt && G.spawnAt !== 'base') { F = world.flags.find(f => f.name === G.spawnAt && f.owner === 0 && !f.contested); if (F) sp = F; }
  const p = V(sp.x + rnd(-4, 4), 0, sp.z + (F ? rnd(-4, 4) : rnd(-4, 0)));
  for (let k = 0; k < 4; k++) world.collide(p, 0.6);
  activate(P, p.x, p.z, F ? Math.atan2(-p.x, -p.z) : Math.PI);
  P.arms.select(G.primary); P.arms.switchT = 0;
  G.camYaw = P.s.yaw; G.state = 'play'; $('dead').innerHTML = ''; G.cook = -1; G.holdThrow = false;
}
function showDead() {
  const by = G.killedBy;
  const spawnBtns = ['base', ...world.flags.map(f => f.name)].map(n => {
    const ok = n === 'base' || world.flags.find(f => f.name === n && f.owner === 0 && !f.contested);
    return `<button data-s="${n}" ${ok ? '' : 'disabled'} class="${G.spawnAt === n ? 'on' : ''}">${n === 'base' ? 'BASE' : n}</button>`;
  }).join('');
  $('dead').innerHTML = `<div class="t">YOU WERE KILLED</div><div class="s">${by && by !== P ? `by ${by.name}` : 'by your own blast'} · respawn in <b id="rsT">6</b></div><div class="spawn">${spawnBtns}</div>`;
  for (const b of $('dead').querySelectorAll('button')) b.onclick = () => { G.spawnAt = b.dataset.s; showDead(); };
}

// ---------------------------------------------------------------- the battle: flags, tickets, time
function warStep(dt) {
  const B = G.battle; if (!B || B.over) return;
  B.time -= dt;
  for (const F of world.flags) {
    let n0 = 0, n1 = 0;
    for (const u of C.units) { if (!u.active || !u.alive || u.team > 1) continue; if (Math.hypot(u.s.pos.x - F.x, u.s.pos.z - F.z) < F.r) { if (u.team === 0) n0++; else n1++; } }
    F.contested = n0 > 0 && n1 > 0;
    F.n0 = n0; F.n1 = n1;
    if (!F.contested && (n0 || n1)) {
      const team = n0 ? 0 : 1, n = Math.min(3, n0 || n1), sgn = team === 0 ? 1 : -1;
      const before = F.prog;
      F.prog = clamp(F.prog + sgn * dt * 0.11 * (0.6 + n * 0.4), -1, 1);
      if (F.owner >= 0 && F.owner !== team && Math.sign(F.prog) !== Math.sign(before) && before !== 0) {   // neutralised
        const lost = F.owner; F.owner = -1; flagEvent(F, 'neutral', lost);
      }
      if (F.owner < 0 && Math.abs(F.prog) >= 1) { F.owner = team; flagEvent(F, 'captured', team); if (n0 && P.alive && Math.hypot(P.s.pos.x - F.x, P.s.pos.z - F.z) < F.r && team === 0) { B.caps++; save.caps++; addXP(25); toast(`FLAG ${F.name} CAPTURED  +25`, 'gold'); } }
    } else if (!n0 && !n1 && F.owner >= 0) F.prog = damp(F.prog, F.owner === 0 ? 1 : -1, 0.5, dt);
    else if (!n0 && !n1 && F.owner < 0) F.prog = damp(F.prog, 0, 0.2, dt);
  }
  // holding more flags drains the other side's reinforcements
  const h0 = world.flags.filter(f => f.owner === 0).length, h1 = world.flags.filter(f => f.owner === 1).length, diff = h0 - h1;
  if (diff !== 0) {
    const loser = diff > 0 ? 1 : 0; B.bleedT[loser] += dt * Math.abs(diff);
    if (B.bleedT[loser] >= 12) { B.bleedT[loser] = 0; B.tickets[loser] = Math.max(0, B.tickets[loser] - 1); }
  }
  // warnings
  if (B.tickets[0] <= B.max * 0.2 && !B.said.lowUs) { B.said.lowUs = true; radio('c_lowUs'); }
  if (B.tickets[1] <= B.max * 0.2 && !B.said.lowThem) { B.said.lowThem = true; radio('c_lowThem'); }
  if (B.time <= 60 && !B.said.minute) { B.said.minute = true; radio('c_minute'); bigText('1:00', 'one minute left', 2); }
  // music follows the fighting near you
  const near = bots.filter(u => u.active && u.alive && u.team === 1 && u.s.pos.distanceTo(P.s.pos) < 45).length;
  const recent = C.noises.filter(n => G.t - n.t < 3 && Math.hypot(n.x - P.s.pos.x, n.z - P.s.pos.z) < 60).length;
  SND.setIntensity(clamp(near * 0.18 + recent * 0.03 + (G.supp || 0), 0, 1));
  // the end
  let result = null, why = '';
  if (B.tickets[0] <= 0 && B.tickets[1] <= 0) { result = 'tie'; why = 'Both sides ran out of reinforcements at once.'; }
  else if (B.tickets[1] <= 0) { result = 'win'; why = 'The enemy ran out of reinforcements.'; }
  else if (B.tickets[0] <= 0) { result = 'lose'; why = 'We ran out of reinforcements.'; }
  else if (B.time <= 0) {
    if (h0 > h1) { result = 'win'; why = `Time up — we held ${h0} flag${h0 > 1 ? 's' : ''} to their ${h1}.`; }
    else if (h1 > h0) { result = 'lose'; why = `Time up — they held ${h1} flag${h1 > 1 ? 's' : ''} to our ${h0}.`; }
    else { result = 'tie'; why = `Time up — the flags were split ${h0} – ${h1}.`; }
  }
  if (result) endBattle(result, why);
}
function flagEvent(F, what, team) {
  if (what === 'captured') {
    if (team === 0) { radio('c_cap' + F.name); SND.sting('capture'); toast(`FLAG ${F.name} TAKEN`, 'good'); }
    else { radio('c_lost' + F.name); SND.sting('lost'); toast(`FLAG ${F.name} LOST`, 'bad'); }
  } else if (what === 'neutral' && team === 0) toast(`FLAG ${F.name} UNDER ATTACK`, 'bad');
  // bots re-think what to go for
  for (const b of bots) if (b.bot) b.bot.goalT = Math.min(b.bot.goalT, Math.random() * 2);
}
function endBattle(result, why) {
  const B = G.battle; B.over = true;
  G.state = 'ending';
  const xp = result === 'win' ? 100 : result === 'tie' ? 50 : 20;
  addXP(xp);
  if (result === 'win') save.wins++; else if (result === 'lose') save.losses++; else save.ties++;
  writeSave(true);
  radio(result === 'win' ? 'c_win' : result === 'lose' ? 'c_lose' : 'c_tie');
  SND.musicPlaying(false); SND.sting(result);
  bigText(result === 'win' ? 'VICTORY' : result === 'lose' ? 'DEFEAT' : 'TIE', why, 4);
  // the winners cheer
  for (const u of bots) if (u.active && u.alive && ((result === 'win' && u.team === 0) || (result === 'lose' && u.team === 1))) later(() => { if (u.alive) u.s.play(Math.random() < 0.5 ? 'Yes' : 'Dance_Simple', { loop: true, fade: 0.4 }); }, rnd(0.3, 1.5));
  later(() => showResult(result, why, xp), 4.5);
}
function showResult(result, why, xp) {
  const B = G.battle;
  G.state = 'result'; keys.clear(); G.mouse.left = G.mouse.right = false;
  const acc = C.stats.shots ? Math.round(C.stats.hits / C.stats.shots * 100) : 0;
  $('resultPanel').innerHTML = `<div class="sub">${DIFF[C.diff].name} · ${B.size} V ${B.size} · ${Math.floor((B.len - Math.max(0, B.time)) / 60)}:${String(Math.floor((B.len - Math.max(0, B.time)) % 60)).padStart(2, '0')}</div>
    <h2 class="${result}">${result === 'win' ? 'VICTORY' : result === 'lose' ? 'DEFEAT' : 'TIE'}</h2><div class="sub" style="text-transform:none;letter-spacing:.05em;font-size:13px;color:#ccc">${why}</div>
    <table><tr><td>Kills</td><td>${B.kills}</td></tr><tr><td>Deaths</td><td>${B.deaths}</td></tr><tr><td>Flags captured</td><td>${B.caps}</td></tr><tr><td>Accuracy</td><td>${acc}%</td></tr><tr><td>Reinforcements left</td><td>${B.tickets[0]} – ${B.tickets[1]}</td></tr><tr><td>XP</td><td>+${B.xp}</td></tr></table>
    <div class="sub">${rankOf(save.xp)} · ${save.xp} XP</div>
    <div class="btns"><button class="m" id="rAgain">Fight again</button><button class="m" id="rRange">Testing range</button><button class="m" id="rMenu">Menu</button></div>`;
  showScreen('result');
  $('rAgain').onclick = () => { showScreen(null); startWar(); };
  $('rRange').onclick = () => { showScreen(null); startRange(); };
  $('rMenu').onclick = () => toTitle();
  void xp;
  if (AUTO) later(() => { showScreen(null); startWar(); }, 3);
}

// ---------------------------------------------------------------- camera
const camPos = V(), camLook = V(), pivot = V();
let camInit = false, fovNow = 55;
function edgeSteer(dt) {
  // the screen follows the cursor: still near the middle, turning faster toward the edges
  if (!G.mouse.inside || (G.state !== 'play' && G.state !== 'dead')) return;
  const nx = (G.mouse.x - innerWidth / 2) / (innerWidth / 2), ny = (G.mouse.y - innerHeight / 2) / (innerHeight / 2);
  const dead = 0.14;
  const ex = Math.max(0, Math.abs(nx) - dead) / (1 - dead), ey = Math.max(0, Math.abs(ny) - dead * 1.6) / (1 - dead * 1.6);
  const sens = G.scoped ? 0.12 : G.aimW > 0.5 ? 0.5 : 1;
  G.camYaw -= Math.sign(nx) * ex * ex * 2.9 * sens * dt;
  G.camPitch = clamp(G.camPitch - Math.sign(ny) * ey * ey * 1.5 * sens * dt, -1.15, 0.75);
  if (keys.has('ArrowLeft')) G.camYaw += 2 * dt; if (keys.has('ArrowRight')) G.camYaw -= 2 * dt;
  if (keys.has('ArrowUp')) G.camPitch = Math.min(0.75, G.camPitch + 1.2 * dt); if (keys.has('ArrowDown')) G.camPitch = Math.max(-1.15, G.camPitch - 1.2 * dt);
}
const shakeV = V();
function updateCamera(dt) {
  const S = P ? P.s : null;
  const aimW = G.aimW = damp(G.aimW || 0, G.mouse.right && G.state === 'play' && P.alive ? 1 : 0, 10, dt);
  G.scoped = P && P.alive && P.arms.W.scope && aimW > 0.85 && G.state === 'play';
  if (G.state === 'title') { G.camYaw += dt * 0.06; G.camPitch = -0.06; }
  const tgt = V(S ? S.pos.x : 0, (S ? 1.52 - S.crouchW * 0.42 + S.jump.y * 0.6 : 1.5), S ? S.pos.z : 0);
  if (P && !P.alive) tgt.y = 0.8;
  if (!camInit) { pivot.copy(tgt); camInit = true; }
  pivot.x = damp(pivot.x, tgt.x, 18, dt); pivot.z = damp(pivot.z, tgt.z, 18, dt); pivot.y = damp(pivot.y, tgt.y, 8, dt);
  const yaw = G.camYaw, pitch = G.camPitch;
  const dir = V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const right = V(-Math.cos(yaw), 0, Math.sin(yaw));
  let dist = G.state === 'title' ? 3.6 : P && !P.alive ? 4.5 : lerp(3.1, 1.9, aimW);
  const shoulder = G.state === 'title' ? 0.2 : P && !P.alive ? 0 : lerp(0.58, 0.68, aimW);
  if (G.scoped) {
    camPos.copy(P.head || pivot).addScaledVector(dir, 0.15);
  } else {
    const side = V().copy(pivot).addScaledVector(right, shoulder);
    const want = V().copy(side).addScaledVector(dir, -dist);
    // don't go through walls
    const back = V().subVectors(want, pivot); const L = back.length(); back.divideScalar(L);
    const h = world.ray(pivot, back, L + 0.2);
    if (h && h.t < L + 0.2) want.copy(pivot).addScaledVector(back, Math.max(0.3, h.t - 0.25));
    camPos.copy(want); camPos.y = Math.max(camPos.y, 0.25);
    G.tooClose = camPos.distanceTo(pivot) < 1.0;   // backed against a wall: don't look out through your own head
  }
  // shake
  C.shake = Math.max(0, C.shake - dt * 1.6);
  const sh = (save.shake ? 1 : 0.3) * C.shake * C.shake, t = G.t;
  shakeV.set(Math.sin(t * 37) * 0.6 + Math.sin(t * 71) * 0.4, Math.sin(t * 43 + 1) * 0.6 + Math.sin(t * 89) * 0.4, 0).multiplyScalar(sh * 0.12);
  camera.position.copy(camPos);
  camLook.copy(camPos).addScaledVector(dir, 10);
  camera.lookAt(camLook);
  camera.rotateX(shakeV.y * 0.5); camera.rotateY(shakeV.x * 0.5);
  const fovT = G.scoped ? 60 / (P.arms.W.scope || 9) : lerp(55, 44, aimW);
  fovNow = G.scoped ? fovT : damp(fovNow, fovT, 12, dt);
  if (Math.abs(camera.fov - fovNow) > 0.01) { camera.fov = fovNow; camera.updateProjectionMatrix(); }
  PSCALE.value = innerHeight * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
  if (P) { const hideMe = G.scoped || (G.tooClose && !G.scoped && P.alive); P.s.setVisible(!hideMe && P.active); if (P.arms && P.alive) for (const id in P.arms.guns) P.arms.guns[id].visible = !hideMe && id === P.arms.cur && P.active && !P.arms.dropped; }
  world.update(dt, G.t, S ? S.pos : pivot);
  SND.listener(camPos.x, camPos.y, camPos.z, yaw + Math.PI);
}

// ---------------------------------------------------------------- HUD
const ov = $('overlay'), octx = ov.getContext('2d');
function drawOverlay(dt) {
  const dpr = devicePixelRatio, W = ov.width, H = ov.height;
  octx.clearRect(0, 0, W, H);
  if (G.state !== 'play' && G.state !== 'dead') return;
  const x = G.mouse.x * dpr, y = G.mouse.y * dpr;
  // crosshair at the cursor: the gap shows how far your shots can stray
  if (P.alive && !G.scoped) {
    const A = P.arms, Wp = A.W;
    const sp = Wp.throwable ? 0.02 : lerp(Wp.hip, Wp.aim, A.aimW) * (1 + Math.min(1, P.s.speed / 3) * 1.5) * (P.s.crouchW > 0.5 ? 0.7 : 1) + (Wp.auto ? Math.min(0.025, A.burst * 0.0018) : 0);
    const f = H / (2 * Math.tan(camera.fov * Math.PI / 360));
    const gap = Math.max(4 * dpr, sp * f);
    octx.strokeStyle = 'rgba(255,255,255,0.9)'; octx.lineWidth = 1.6 * dpr; octx.shadowColor = 'rgba(0,0,0,0.8)'; octx.shadowBlur = 3 * dpr;
    const L = 8 * dpr;
    octx.beginPath();
    octx.moveTo(x - gap - L, y); octx.lineTo(x - gap, y); octx.moveTo(x + gap, y); octx.lineTo(x + gap + L, y);
    octx.moveTo(x, y - gap - L); octx.lineTo(x, y - gap); octx.moveTo(x, y + gap); octx.lineTo(x, y + gap + L);
    octx.stroke();
    octx.fillStyle = G.aimUnit && G.aimUnit.team === 1 ? '#ff5a4a' : G.aimUnit && G.aimUnit.team === 0 ? '#6fa0ff' : 'rgba(255,255,255,0.9)';
    octx.beginPath(); octx.arc(x, y, 1.6 * dpr, 0, 7); octx.fill();
    // reload ring / grenade cook ring
    if (A.reloadT >= 0) { octx.strokeStyle = 'rgba(255,255,255,0.8)'; octx.lineWidth = 2.5 * dpr; octx.beginPath(); octx.arc(x, y, 22 * dpr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (A.reloadT / A.reloadDur)); octx.stroke(); }
    if (G.cook >= 0) { const k = clamp((G.t - G.cook) / 3.6, 0, 1); octx.strokeStyle = k > 0.7 ? '#ff5a4a' : '#ffd27a'; octx.lineWidth = 3 * dpr; octx.beginPath(); octx.arc(x, y, 26 * dpr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - k)); octx.stroke(); }
    octx.shadowBlur = 0;
  }
  // hit marker
  if (hitT > 0) {
    hitT -= dt;
    const s = (hitKill ? 12 : 8) * dpr, g = 5 * dpr;
    octx.strokeStyle = hitKill ? '#ff4a3a' : hitHead ? '#ffd27a' : '#fff'; octx.lineWidth = 2.2 * dpr; octx.globalAlpha = Math.min(1, hitT * 6);
    octx.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { octx.moveTo(x + a * g, y + b * g); octx.lineTo(x + a * (g + s), y + b * (g + s)); } octx.stroke(); octx.globalAlpha = 1;
  }
  // which way the damage came from
  const cx = W / 2, cy = H / 2;
  for (let i = C.hurtDir.length - 1; i >= 0; i--) {
    const d = C.hurtDir[i]; d.t -= dt; if (d.t <= 0) { C.hurtDir.splice(i, 1); continue; }
    const a = -d.a - Math.PI / 2, r = Math.min(W, H) * 0.18;
    octx.strokeStyle = `rgba(255,50,30,${Math.min(0.85, d.t)})`; octx.lineWidth = 7 * dpr;
    octx.beginPath(); octx.arc(cx, cy, r, a - 0.3, a + 0.3); octx.stroke();
  }
  // live grenades near you
  for (const g of C.grenades) {
    const d = g.p.distanceTo(P.s.pos); if (d > 12 || !P.alive) continue;
    const v = g.p.clone().project(camera); let sx = (v.x * 0.5 + 0.5) * W, sy = (-v.y * 0.5 + 0.5) * H;
    if (v.z > 1) { sx = W - sx; sy = H - sy; }
    sx = clamp(sx, 40 * dpr, W - 40 * dpr); sy = clamp(sy, 40 * dpr, H - 40 * dpr);
    octx.fillStyle = `rgba(255,${d < 7 ? 60 : 200},40,0.95)`; octx.font = `bold ${16 * dpr}px -apple-system, Helvetica`; octx.textAlign = 'center';
    octx.fillText('💣', sx, sy); octx.font = `bold ${10 * dpr}px -apple-system, Helvetica`; octx.fillText(`${d.toFixed(0)} m`, sx, sy + 14 * dpr);
  }
  // the grenade arc while you're holding one
  if (G.holdThrow && P.alive) {
    const hand = P.s.B.RightHand.getWorldPosition(V()), tgt = G.aimPoint.clone();
    const dd = Math.hypot(tgt.x - hand.x, tgt.z - hand.z); if (dd > 42) tgt.lerpVectors(hand, tgt, 42 / dd);
    const v = lobVelocity(hand, tgt, 19), p = hand.clone();
    octx.fillStyle = 'rgba(255,230,160,0.85)';
    for (let i = 0; i < 40; i++) {
      p.addScaledVector(v, 0.06); v.y -= 9.8 * 0.06; if (p.y < 0) break;
      const s = p.clone().project(camera); if (s.z > 1) continue;
      octx.beginPath(); octx.arc((s.x * 0.5 + 0.5) * W, (-s.y * 0.5 + 0.5) * H, 2.2 * dpr, 0, 7); octx.fill();
    }
  }
}
// labels in the world: flags, your squad, enemies you can see
const markPool = [];
function marks() {
  let i = 0;
  const use = (html, x, y, cls) => { let m = markPool[i]; if (!m) { m = document.createElement('div'); $('marks').appendChild(m); markPool.push(m); } m.className = 'mk ' + cls; if (m._h !== html) { m.innerHTML = html; m._h = html; } m.style.left = x + 'px'; m.style.top = y + 'px'; m.style.display = 'block'; i++; };
  const proj = (p) => { const v = p.clone().project(camera); return v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 ? [(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight] : null; };
  if ((G.state === 'play' || G.state === 'dead') && C.mode === 'war' && !G.scoped) {
    for (const F of world.flags) {
      const s = proj(V(F.x, 4.5, F.z)); if (!s) continue;
      const d = Math.hypot(F.x - P.s.pos.x, F.z - P.s.pos.z);
      const col = F.contested ? '#ffd27a' : F.owner === 0 ? '#7fb0ff' : F.owner === 1 ? '#ff8a7a' : '#eee';
      use(`<span style="color:${col}">◆ ${F.name}</span><br><span style="font-weight:400;color:#ccc">${d.toFixed(0)} m</span>`, s[0], s[1], 'flag');
    }
    for (const u of bots) {
      if (!u.active || !u.alive || !u.head) continue;
      const d = u.s.pos.distanceTo(P.s.pos);
      if (u.team === 0) { if (d > 90) continue; const s = proj(V(u.head.x, u.head.y + 0.45, u.head.z)); if (s) use(d < 20 ? `${u.name}<div class="chev"></div>` : '<div class="chev"></div>', s[0], s[1], 'ally'); }
      else {
        // enemies get a marker when they've just shot at you or you're looking right at them
        const spotted = (u.bot && u.bot.target === P && C.t - u.bot.seenT < 0.6 && d < 70) || G.aimUnit === u;
        if (spotted) { u.spotT = 2.5; }
        if ((u.spotT || 0) > 0) { u.spotT -= 1 / 60; const s = proj(V(u.head.x, u.head.y + 0.45, u.head.z)); if (s) use('<div class="chev"></div>', s[0], s[1], 'enemy'); }
      }
    }
  }
  for (; i < markPool.length; i++) markPool[i].style.display = 'none';
}
const mm = $('minimap'), mctx = mm.getContext('2d');
function minimap() {
  if (C.mode !== 'war') return;
  const Wd = mm.width, c = Wd / 2, sc = Wd / 140;   // 70 m radius
  mctx.clearRect(0, 0, Wd, Wd);
  mctx.save();
  mctx.beginPath(); mctx.arc(c, c, c - 2, 0, 7); mctx.clip();
  mctx.fillStyle = 'rgba(10,14,8,0.55)'; mctx.fillRect(0, 0, Wd, Wd);
  mctx.translate(c, c); mctx.rotate(G.camYaw + Math.PI); mctx.scale(sc, sc); mctx.translate(-P.s.pos.x, -P.s.pos.z);
  // world x → right, z → down, rotated so the camera's forward points up
  mctx.fillStyle = 'rgba(200,190,170,0.35)';
  for (const b of world.boxes) {
    if (b.pass || b.noWalk || Math.abs(b.x - P.s.pos.x) > 90 || Math.abs(b.z - P.s.pos.z) > 90) continue;
    mctx.save(); mctx.translate(b.x, b.z); mctx.rotate(-b.yaw); mctx.fillRect(-b.hx, -b.hz, b.hx * 2, b.hz * 2); mctx.restore();
  }
  for (const F of world.flags) {
    mctx.fillStyle = F.owner === 0 ? 'rgba(47,125,255,0.5)' : F.owner === 1 ? 'rgba(255,59,47,0.5)' : 'rgba(255,255,255,0.3)';
    mctx.beginPath(); mctx.arc(F.x, F.z, F.r, 0, 7); mctx.fill();
    mctx.save(); mctx.translate(F.x, F.z); mctx.rotate(-(G.camYaw + Math.PI)); mctx.fillStyle = '#fff'; mctx.font = 'bold 7px -apple-system'; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.fillText(F.name, 0, 0); mctx.restore();
  }
  for (const u of bots) {
    if (!u.active || !u.alive) continue;
    if (u.team === 1 && !((u.spotT || 0) > 0)) continue;
    mctx.fillStyle = u.team === 0 ? '#6fa0ff' : '#ff5a4a';
    mctx.beginPath(); mctx.arc(u.s.pos.x, u.s.pos.z, 1.6, 0, 7); mctx.fill();
  }
  mctx.restore();
  // you, in the middle, pointing up
  mctx.fillStyle = '#ffd27a'; mctx.beginPath(); mctx.moveTo(c, c - 9); mctx.lineTo(c - 6, c + 6); mctx.lineTo(c + 6, c + 6); mctx.fill();
  mctx.strokeStyle = 'rgba(255,255,255,0.25)'; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(c, c, c - 2, 0, 7); mctx.stroke();
}
let hudT = 0;
function hud(dt) {
  if (capT > 0) { capT -= dt; if (capT <= 0) $('caption').classList.remove('show'); }
  if (bigT > 0) { bigT -= dt; if (bigT <= 0) $('big').style.opacity = 0; }
  if (scoreT > 0) { scoreT -= dt; if (scoreT <= 0) $('scoreToast').classList.remove('show'); }
  $('scope').classList.toggle('on', !!G.scoped);
  if (G.scoped) { $('scope').style.setProperty('--x', G.mouse.x + 'px'); $('scope').style.setProperty('--y', G.mouse.y + 'px'); }
  if (G.state === 'dead') { const e = $('rsT'); if (e) e.textContent = Math.max(0, Math.ceil(P.respawnT)); }
  hudT -= dt; if (hudT > 0) return; hudT = 0.08;
  if (!P) return;
  const A = P.arms, W = A.W, a = A.ammo[A.cur];
  $('hpn').textContent = Math.ceil(P.hp); $('hpf').style.width = (P.hp / P.maxHp * 100) + '%'; $('health').classList.toggle('low', P.hp < 35);
  $('wname').textContent = W.name;
  $('acount').innerHTML = W.throwable ? '' : `${a.mag}<small>/ ${A.infinite ? '∞' : a.res}</small>`;
  $('acount').classList.toggle('empty', a.mag === 0);
  const ga = A.ammo.grenade; $('nades').textContent = ga ? `GRENADES ${A.infinite ? '∞' : ga.mag + ga.res}  ·  G` : '';
  const slotHtml = SLOTS.filter(id => id !== 'grenade').map((id, i) => `<div class="slot ${A.cur === id ? 'on' : ''} ${A.guns[id] ? '' : 'none'}"><b>${C.mode === 'war' && (id === G.primary) ? 2 : WEAPONS[id].key}</b>${WEAPONS[id].name.split(' ').slice(-1)[0].slice(0, 6)}</div>`).join('');
  if ($('slots')._h !== slotHtml) { $('slots').innerHTML = slotHtml; $('slots')._h = slotHtml; }
  const ctx = G.state === 'play' && P.alive ? context() : null;
  $('prompt').innerHTML = ctx ? `<kbd>E</kbd> ${ctx.label}` : '';
  if (C.mode === 'range') {
    const acc = C.stats.shots ? Math.round(C.stats.hits / C.stats.shots * 100) : 0;
    const D = RANGE.drill;
    $('rangeStats').innerHTML = `Shots <b>${C.stats.shots}</b> · Hits <b>${C.stats.hits}</b> · Accuracy <b>${acc}%</b><br>Dummies dropped <b>${C.stats.kills}</b><br>` +
      (D ? `<span style="color:#ffd27a">DRILL · ${D.hits} hit · ${D.n}/10</span>` : `Pop-up drill: <b>${RANGE.last ? RANGE.last.score : '—'}</b> · best <b>${save.bestDrill || '—'}</b>`);
  }
  const B = G.battle;
  if (C.mode === 'war' && B) {
    const t = Math.max(0, B.time); $('timer').textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    $('timer').style.color = t < 60 ? '#ff8a7a' : '';
    $('tkAn').textContent = B.tickets[0]; $('tkEn').textContent = B.tickets[1];
    $('tkA').firstElementChild.style.width = (B.tickets[0] / B.max * 100) + '%'; $('tkE').firstElementChild.style.width = (B.tickets[1] / B.max * 100) + '%';
    const fh = world.flags.map(F => `<div class="fl ${F.owner === 0 ? 'a' : F.owner === 1 ? 'e' : ''} ${F.contested ? 'c' : ''}">${F.name}</div>`).join('');
    if ($('flagsHud')._h !== fh) { $('flagsHud').innerHTML = fh; $('flagsHud')._h = fh; }
    const inF = P.alive && world.flags.find(F => Math.hypot(P.s.pos.x - F.x, P.s.pos.z - F.z) < F.r);
    if (inF) {
      const k = (inF.prog + 1) / 2;
      $('capbar').innerHTML = `${inF.contested ? 'CONTESTED' : inF.owner === 0 ? 'HOLDING' : 'CAPTURING'} ${inF.name}<div class="b"><div style="width:${k * 100}%;background:${inF.prog >= 0 ? '#2f7dff' : '#ff3b2f'}"></div></div>`;
    } else $('capbar').innerHTML = '';
    if (document.body.classList.contains('tab')) scoreboard();
  }
}
function scoreboard() {
  const rows = team => C.units.filter(u => u.active && u.team === team).sort((a, b) => b.kills - a.kills).map(u => `<tr class="${u.isPlayer ? 'me' : ''} ${u.alive ? '' : 'dead'}"><td>${u.name}</td><td class="n">${u.kills}</td><td class="n">${u.deaths}</td></tr>`).join('');
  $('scoreboard').innerHTML = `<table><tr><th style="color:#7fb0ff">ALLIES</th><th class="n">K</th><th class="n">D</th></tr>${rows(0)}</table><table><tr><th style="color:#ff8a7a">ENEMY</th><th class="n">K</th><th class="n">D</th></tr>${rows(1)}</table>`;
}

// ---------------------------------------------------------------- menus
function bindOpts(id, key, conv = x => x) {
  const el = $(id);
  const sync = () => el.querySelectorAll('.opt').forEach(b => b.classList.toggle('on', String(save[key]) === b.dataset.v));
  el.querySelectorAll('.opt').forEach(b => b.onclick = () => { save[key] = conv(b.dataset.v); sync(); writeSave(); SND.init(); });
  sync();
}
bindOpts('optGun', 'primary'); bindOpts('optSize', 'size', Number); bindOpts('optDiff', 'diff', Number); bindOpts('optLen', 'len', Number);
function startAudio() { SND.init(); SND.setMusic(save.music); SND.setSfx(save.sfx); SND.start(); }
$('btnRange').onclick = () => { startAudio(); showScreen(null); startRange(); };
$('btnWar').onclick = () => { startAudio(); showScreen('setup'); G.state = 'setup'; };
$('btnDeploy').onclick = () => { startAudio(); showScreen(null); startWar(); };
$('btnBack').onclick = () => { showScreen('title'); G.state = 'title'; };
function togglePause() {
  if (G.state === 'play' || G.state === 'dead') {
    G.prevState = G.state; G.state = 'pause'; keys.clear(); G.mouse.left = G.mouse.right = false; showScreen('pause'); SND.pause(true); writeSave();
    $('pauseSub').textContent = C.mode === 'war' ? 'at war' : 'testing range';
  } else if (G.state === 'pause') { G.state = G.prevState || 'play'; showScreen(null); SND.pause(false); }
}
$('resume').onclick = togglePause;
$('restart').onclick = () => { SND.pause(false); showScreen(null); if (C.mode === 'war') startWar(); else startRange(); };
$('toMenu').onclick = () => { SND.pause(false); toTitle(); };
function syncSettings() { $('vmusic').value = save.music; $('vsfx').value = save.sfx; $('vq').value = save.quality; $('vshake').checked = save.shake; }
$('vmusic').addEventListener('input', e => { save.music = +e.target.value; SND.setMusic(save.music); writeSave(); });
$('vsfx').addEventListener('input', e => { save.sfx = +e.target.value; SND.setSfx(save.sfx); writeSave(); });
$('vq').addEventListener('change', e => { save.quality = +e.target.value; buildComposer(); writeSave(); });
$('vshake').addEventListener('change', e => { save.shake = e.target.checked; writeSave(); });
C.events.drillDone = (hits, score) => {
  save.bestDrill = Math.max(save.bestDrill, score); addXP(hits * 2); writeSave(true);
  bigText(`DRILL: ${score}`, `${hits} / 10 hit`, 3);
  later(() => instructor(hits >= 8 ? 'r_good' : hits >= 5 ? 'r_ok' : 'r_bad'), 0.5);
};

// ---------------------------------------------------------------- loop
let dtS = 1 / 60;
function step(dt) {
  if (G.state === 'pause') return;
  G.t += dt; C.t = G.t;
  runTimers();
  const playing = G.state === 'play' || G.state === 'dead' || G.state === 'ending' || G.state === 'title' || G.state === 'setup' || G.state === 'result';
  if (!playing) return;
  if (G.state === 'play' || G.state === 'dead') {
    G.saveT += dt; if (G.saveT >= 30) { G.saveT = 0; if (C.mode === 'range') { save.rangeShots = C.stats.shots; save.rangeHits = C.stats.hits; } writeSave(true); }
    edgeSteer(dt);
  }
  if (G.state === 'title' || G.state === 'setup') {
    // the title: you standing on the range at ease
    P.s.update(dt, { move: null, aimYaw: P.s.yaw, aimPitch: 0, combat: 0 }); P.arms.update(dt, {}); P.arms.pose(dt, {});
  } else playerStep(dt);
  if (G.state === 'dead') {
    P.respawnT -= dt;
    if (P.respawnT <= 0 && G.battle && !G.battle.over) { if (G.battle.tickets[0] > 0) respawnPlayer(); }
    if (P.respawnT <= 0 && AUTO && G.battle && G.battle.tickets[0] > 0) respawnPlayer();
  }
  if (C.mode === 'range' || G.state === 'title') { if (world.kind === 'range') updateRange(dt); }
  unitsStep(dt);
  updateGrenades(dt); updateRockets(dt); updateDropped(dt);
  if (C.mode === 'war') warStep(dt);
  C.noises = C.noises.filter(n => G.t - n.t < 1.5);
  G.supp = Math.max(0, (G.supp || 0) - dt * 0.5);
  // wrecks keep burning
  for (const e of world.emitters) {
    e.t -= dt; if (e.t > 0) continue; e.t = 1 / e.rate;
    const p = V(e.x, e.y, e.z);
    if (e.kind === 'smoke') fx.smokePuff(p, 1, 1, 0.16); else if (e.kind === 'fire') { fx.fire(p, 2); if (Math.random() < 0.05) SND.fire(p); } else if (e.kind === 'column') fx.column(p);
  }
  updateCamera(dt);
  fx.update(dt, camera);
  G.hurtFlash = Math.max(0, (G.hurtFlash || 0) - dt * 1.5);
  C.flash = Math.max(0, C.flash - dt * 2.5);
  film.uniforms.hurt.value = clamp(Math.max(G.hurtFlash * 0.7, P ? (1 - P.hp / P.maxHp) * 0.8 - 0.15 : 0), 0, 1);
  film.uniforms.flash.value = C.flash;
  film.uniforms.desat.value = G.state === 'dead' ? 0.7 : 0;
  film.uniforms.time.value = G.t;
  drawOverlay(dt); marks(); minimap(); hud(dt);
  if (DBG) { let d = $('dbg'); if (!d) { d = document.createElement('div'); d.id = 'dbg'; d.style.cssText = 'position:fixed;top:60px;left:10px;color:#0f0;font:12px monospace;z-index:30;white-space:pre;text-shadow:0 0 3px #000'; document.body.appendChild(d); } d.textContent = `${SND.debugInfo()} | fps ${(1 / dtS).toFixed(0)} pr ${renderer.getPixelRatio().toFixed(2)} | ${G.state} ${C.mode} | units ${C.units.filter(u => u.active && u.alive).length}` + (G.battle ? ` | tk ${G.battle.tickets} t ${G.battle.time.toFixed(0)} flags ${world.flags.map(f => f.name + f.owner + (f.contested ? '*' : '')).join(' ')}` : ''); }
}
function render() { composer.render(); }
let perfT = 0, perfN = 0, perfSum = 0;
function perf(dt) {
  if (G.state === 'pause' || dt > 0.09 || Q.has('noadapt')) return;
  perfSum += dt; perfN++; perfT += dt;
  if (perfT < 2.5) return;
  const avg = perfSum / perfN; perfT = perfSum = perfN = 0;
  const pr = renderer.getPixelRatio();
  if (avg > 1 / 40 && pr > 1) { renderer.setPixelRatio(Math.max(1, pr - 0.25)); resize(); }
}
let last = performance.now();
const TIMER = Q.has('timerloop');
function frame(now) {
  if (TIMER) setTimeout(() => frame(performance.now()), 16); else requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.1); last = now;
  dtS = lerp(dtS, dt, 0.2);
  if (G.state !== 'loading' && !MANUAL) { step(Math.min(dtS, 1 / 30)); render(); perf(dt); }
}
window.WAR = { G, C, keys, save, step, render, get composer() { return composer; }, camera, renderer, scene, get P() { return P; }, bots, dummies, world, fx, SND, startWar, startRange, toTitle, explode, damage, kill, KINDS, cursorAim, camPos, pivot };

buildComposer(); syncSettings();
load().then(() => {
  toTitle();
  document.body.classList.add('ready');
  const m = Q.get('mode');
  if (Q.has('size')) save.size = +Q.get('size'); if (Q.has('diff')) save.diff = +Q.get('diff'); if (Q.has('gun')) save.primary = Q.get('gun'); if (Q.has('len')) save.len = +Q.get('len');
  if (m === 'war' || (AUTO && m !== 'range')) { startAudio(); startWar(); }
  else if (m === 'range' || AUTO) { startAudio(); startRange(); }
  if (TIMER) frame(performance.now()); else requestAnimationFrame(t => { last = t; frame(t); });
}).catch(e => { console.error(e); $('loadtext').textContent = 'Could not load: ' + e.message; });
