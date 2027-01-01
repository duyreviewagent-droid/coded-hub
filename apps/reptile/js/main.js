// Reptile-Seek — main: renderer, screens, character select, controls, camera, HUD, settings & accessibility.
import * as THREE from 'three';
import { World, BOX_START } from './world.js';
import { Creature, SPECIES, SPECIES_LIST } from './creatures.js';
import { Food } from './food.js';
import { Post } from './post.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const Q = new URLSearchParams(location.search);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ settings
const SKEY = 'reptileseek.settings.v1';
const DEFAULTS = {
  master: .9, music: .55, sfx: .85, ambience: .8, musicOn: true,
  quality: 'high', autoQuality: true, cinematic: true, dof: true, shadows: true, fov: 55, renderScale: 1, showFps: false,
  lookSpeed: 1, mouseSens: 1, invertY: false, camFollow: true, toggleRun: false, swapKeys: false,
  captions: true, capSize: 16, uiScale: 1, highContrast: false, reduceMotion: false, reduceTrans: false, dyslexia: false,
  boxColor: 'red', aimAssist: 1, gameSpeed: 1, foodHelp: false, boundaryBeeps: true, announce: true,
  name: '', species: 'lizard',
};
let S = Object.assign({}, DEFAULTS); try { Object.assign(S, JSON.parse(localStorage.getItem(SKEY) || '{}')); } catch (e) {}
if (Q.has('fps')) S.showFps = true; if (Q.get('q')) S.quality = Q.get('q');
const setListeners = [];
function saveSettings() { if (!Q.has('nosave')) try { localStorage.setItem(SKEY, JSON.stringify(S)); } catch (e) {} applySettings(); setListeners.forEach(f => f(S)); }

// ------------------------------------------------------------------ renderer & world
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const camera = new THREE.PerspectiveCamera(S.fov, innerWidth / innerHeight, .01, 900);
function resize() { const pr = Math.min(devicePixelRatio, { low: .8, medium: 1, high: 1.3, ultra: 2 }[S.quality]) * S.renderScale; renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); post?.setSize(); }
addEventListener('resize', resize);
const _focusV = new THREE.Vector3();
let post = null; try { post = new Post(renderer); } catch (e) { console.warn('post off', e); }
// focus the lens on the reptile (or the preview reptile); blur strength grows as the subject gets smaller (macro)
function renderFrame(dt) {
  const subj = player || preview;
  if (!post || !S.cinematic || S.quality === 'low' || S.quality === 'medium') { renderer.render(world.scene, camera); return; }
  let fd = 0, blur = 0;
  if (subj) { const p = subj.headWorld(_focusV); fd = camera.position.distanceTo(p); blur = Math.min(10, 3.2 / Math.pow(subj.S, .35)) * (renderer.getPixelRatio() / 1.3); }
  const dof = S.dof && !!subj && G.camMode !== 2;
  post.render(world.scene, camera, dt, fd, { dof, blur, vignette: S.highContrast ? .1 : .3, grain: S.reduceMotion ? 0 : .018 });
}

const RS = window.RS = { THREE, renderer, camera, settings: S, onSettings: f => setListeners.push(f), caption, toast, net: null, audio: null, state: 'load' };
let world, food, player = null, animals = null, props = null, audio = null, net = null;
const loadBar = $('#load .bar i'), loadMsg = $('#load .msg');
const step = (p, m) => new Promise(r => { loadBar.style.width = (p * 100) + '%'; if (m) loadMsg.textContent = m; requestAnimationFrame(() => setTimeout(r, 0)); });

async function boot() {
  applySettings(); resize();
  await step(.08, 'Growing the rainforest…');
  world = new World(renderer, { quality: S.quality });
  RS.world = world; RS.scene = world.scene;
  world.onShrink = b => { audio?.ui?.('shrink'); toast(`The boundary is shrinking — ${Math.round(b.target * 2)} m wide`); announce('Boundary shrinking'); net?.onShrink?.(b); };
  await step(.55, 'Hiding bugs and eggs…');
  food = new Food(world, { seed: 777 });
  RS.food = food; RS.eatFood = (id, remote) => eatFood(id, remote);
  await step(.65, 'Waking the animals…');
  try { const m = await import('./animals.js'); animals = new m.Animals(world, { quality: S.quality }); RS.animals = animals; } catch (e) { console.warn('animals', e); }
  await step(.78, 'Scattering mushrooms, flowers and more…');
  try { const m = await import('./props.js'); props = new m.Props(world, { quality: S.quality }); RS.props = props; } catch (e) { console.warn('props', e); }
  await step(.9, 'Warming up…');
  camera.position.set(6, 4, 10); camera.lookAt(0, 1, 0);
  try { renderer.compile(world.scene, camera); } catch (e) {}
  applySettings();
  await step(1, 'Ready');
  $('#load').classList.remove('on');
  go(Q.get('go') || 'title');
  if (Q.has('play')) { S.species = Q.get('play') || S.species; startGame(); }
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------------ audio (needs a user gesture)
let audioTried = false;
async function ensureAudio() {
  if (audioTried) { audio?.resume?.(); return; } audioTried = true;
  try {
    const m = await import('./audio.js'); audio = new m.Audio(); await audio.init();
    RS.audio = audio; audio.setCaptions?.((t, p) => caption(t, p)); applyAudio(); audio.music?.(S.musicOn);
  } catch (e) { console.warn('audio', e); audio = null; }
}
function applyAudio() { audio?.setVolumes?.({ master: S.master, music: S.musicOn ? S.music : 0, sfx: S.sfx, ambience: S.ambience }); }
addEventListener('pointerdown', ensureAudio, { capture: true }); addEventListener('keydown', ensureAudio, { capture: true });

// ------------------------------------------------------------------ screens
let screen = 'load', backStack = [];
function go(name) {
  if (name === 'back') { const b = backStack.pop() || (player ? 'pause' : 'title'); show(b); return; }
  if (name === 'play') { mode = 'solo'; show('select'); return; }
  if (name === 'settings' || name === 'access') { backStack.push(screen); openSettings(name === 'access' ? 'Accessibility' : 'Audio'); return; }
  if (name === 'help' || name === 'mp') { backStack.push(screen); show(name); if (name === 'mp') mpOpen(); return; }
  show(name);
}
function show(name) {
  screen = name; RS.state = name;
  $$('.screen').forEach(s => s.classList.toggle('on', s.id === name));
  $('#hud').classList.toggle('on', name === 'game');
  $('#chat').classList.toggle('on', name === 'game' && !!net);
  if (name === 'select') enterSelect();
  if (name === 'title') { $('#title button')?.focus(); }
  const first = $('#' + name + ' button.primary') || $('#' + name + ' button'); if (first && name !== 'game') setTimeout(() => first.focus(), 30);
  audio?.setMusicMood?.('calm');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) { audio?.ui?.('click'); go(b.dataset.go); } });
document.addEventListener('mouseover', e => { if (e.target.closest('button')) audio?.ui?.('hover'); });

// ------------------------------------------------------------------ character select
let mode = 'solo', selIdx = Math.max(0, SPECIES_LIST.indexOf(S.species)), preview = null, selYaw = 1.2, selDrag = null;
const STAT_NAMES = { speed: 'Speed', jump: 'Jump', stealth: 'Stealth', reach: 'Reach' };
function buildCards() {
  const c = $('#cards'); c.innerHTML = '';
  SPECIES_LIST.forEach((id, i) => {
    const sp = SPECIES[id], d = document.createElement('button'); d.className = 'card'; d.setAttribute('role', 'option'); d.dataset.i = i;
    d.innerHTML = `<h3>${sp.name}</h3><div class="sub">${sp.sub}</div><div class="size">Real size: ${sp.sizeText}</div><div class="blurb">${sp.blurb}</div>` +
      Object.entries(sp.stats).map(([k, v]) => `<div class="stat">${STAT_NAMES[k]}<b><i style="width:${v * 20}%"></i></b></div>`).join('') +
      `<div class="stat" style="grid-template-columns:1fr;margin-top:6px">${sp.special}</div>`;
    d.onclick = () => { if (selIdx === i) startFromSelect(); else selectSpecies(i); };
    c.appendChild(d);
  });
}
function selectSpecies(i) {
  selIdx = (i + SPECIES_LIST.length) % SPECIES_LIST.length; S.species = SPECIES_LIST[selIdx];
  $$('#cards .card').forEach((c, k) => { c.classList.toggle('sel', k === selIdx); c.setAttribute('aria-selected', k === selIdx); });
  if (preview) { preview.dispose(); }
  preview = new Creature(S.species, { world }); world.scene.add(preview.root);
  const sp = spawnPoint(S.species, true); preview.reset(sp.x, sp.z, 0);
  announce(SPECIES[S.species].name + ', real size ' + SPECIES[S.species].sizeText);
  audio?.ui?.('select');
}
function enterSelect() { buildCards(); selectSpecies(selIdx); $('#pname').value = S.name || ''; }
function startFromSelect() { S.name = ($('#pname').value || '').trim().slice(0, 18); saveSettings(); startGame(); }
$('#startBtn').onclick = startFromSelect;
canvas.addEventListener('pointerdown', e => { if (screen === 'select') selDrag = { x: e.clientX, yaw: selYaw }; });
addEventListener('pointerup', () => selDrag = null);
addEventListener('pointermove', e => { if (selDrag) selYaw = selDrag.yaw - (e.clientX - selDrag.x) * .01; });

function spawnPoint(id, preview) {
  // frogs start by the pond; the others near the middle of the forest
  const R = Math.random;
  for (let t = 0; t < 60; t++) {
    let x, z;
    if (preview) { x = 0; z = 0; }
    else if (id === 'frog') { const a = R() * 6.28, r = world.pond.r + 1 + R() * 2; x = world.pond.x + Math.cos(a) * r; z = world.pond.z + Math.sin(a) * r; if (world.terrainH(x, z) < world.waterLevel + .05) continue; }
    else { const h = Math.min(world.box.half * .6, 12); x = (R() - .5) * h * 2; z = (R() - .5) * h * 2; }
    if (world.isFree(x, z, .4) && world.insideBox(x, z, 2) || preview) return { x, z };
  }
  return { x: 0, z: 0 };
}

// ------------------------------------------------------------------ game state
const G = { score: 0, hp: 100, dead: false, senseT: 0, senseCd: 0, pending: null, camMode: 0, autoRun: false, runToggle: false, time: 0, outsideT: 0 };
RS.G = G;
function startGame() {
  if (preview) { preview.dispose(); preview = null; }
  if (player) player.dispose();
  player = new Creature(S.species, { world }); world.scene.add(player.root); RS.player = player;
  const sp = spawnPoint(S.species); player.reset(sp.x, sp.z, Math.random() * 6.28);
  camYaw = player.yaw; camPitch = .22; camDist = null;
  G.score = 0; G.hp = 100; G.dead = false;
  if (mode === 'solo') { world.time = 0; world.box.half = world.box.target = BOX_START; world.box.stage = 0; world.box.nextAt = world.box.shrinkEvery; world.netBox = false; world.placeWalls(); }
  show('game'); updateHint();
  ensureAudio();
  audio?.ui?.('start');
  if (mode === 'host' || mode === 'join') mpStart();
  toast(S.species === 'komodo' ? 'Find eggs in nests (and bugs). Flick your tongue: Q to sense food.' : 'Sneak up on bugs and eat them. Q senses the nearest one.');
}
function eatFood(id, remote) {
  const f = food.eat(id); if (!f) return null;
  if (!remote) { G.score += f.value; audio?.eat?.(f.pos, player.id); audio?.ui?.('pickup'); bump('#score'); announce(`Ate a ${f.kind}. Score ${G.score}`); net?.send?.('eat', { foodId: id }); }
  return f;
}
function bump(sel) { const el = $(sel); el.animate?.([{ transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 300 }); }

// ------------------------------------------------------------------ input
const keys = new Set(); let mouse = { down: false, drag: false, x: 0, y: 0, sx: 0, sy: 0 };
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.target.id === 'chatIn') chatKey(e); else if (e.key === 'Enter' && screen === 'select') startFromSelect(); return; }
  const k = e.key.toLowerCase(); keys.add(e.code);
  if (screen === 'title' && e.key === 'Enter') { go('play'); e.preventDefault(); return; }
  if (screen === 'select') { if (e.key === 'ArrowRight') selectSpecies(selIdx + 1); else if (e.key === 'ArrowLeft') selectSpecies(selIdx - 1); else if (e.key === 'Enter') startFromSelect(); else if (e.key === 'Escape') go('back'); e.preventDefault(); return; }
  if (e.key === 'Escape') { if (screen === 'game') { pause(); } else if (screen === 'pause') resume(); else if (['settings', 'help', 'mp'].includes(screen)) go('back'); e.preventDefault(); return; }
  if (screen !== 'game' || !player) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (k === 'e') attack();
  if (k === 'q') sense();
  if (k === 'r') { player.special(); }
  if (k === 'c' && player.id === 'chameleon') player.cycleColor();
  if (k === 'v') { G.camMode = (G.camMode + 1) % 3; camDist = null; toast(['Camera: behind', 'Camera: close', 'Camera: eye view'][G.camMode]); }
  if (k === 'm') { S.musicOn = !S.musicOn; saveSettings(); audio?.music?.(S.musicOn); toast(S.musicOn ? 'Music on' : 'Music off'); }
  if (k === 'x') { G.autoRun = !G.autoRun; toast(G.autoRun ? 'Auto-walk on (X to stop)' : 'Auto-walk off'); }
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && S.toggleRun) { G.runToggle = !G.runToggle; }
  if (k === 't' && net) { e.preventDefault(); openChat(); }
  if (e.code === 'Tab' && net) $('#board').classList.add('on');
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Tab') $('#board').classList.remove('on'); });
addEventListener('blur', () => keys.clear());
canvas.addEventListener('pointerdown', e => { if (screen !== 'game') return; mouse = { down: true, drag: false, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, btn: e.button }; });
addEventListener('pointermove', e => {
  if (!mouse.down || screen !== 'game') return;
  const dx = e.clientX - mouse.x, dy = e.clientY - mouse.y; mouse.x = e.clientX; mouse.y = e.clientY;
  if (Math.hypot(e.clientX - mouse.sx, e.clientY - mouse.sy) > 5) mouse.drag = true;
  if (mouse.drag) { camYaw -= dx * .005 * S.mouseSens; camPitch = clamp(camPitch + dy * .004 * S.mouseSens * (S.invertY ? -1 : 1), -.35, 1.35); lastLook = performance.now(); }
});
addEventListener('pointerup', e => { if (mouse.down && !mouse.drag && screen === 'game' && mouse.btn === 0) attack(); mouse.down = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (screen !== 'game' || !player) return; camZoom = clamp(camZoom * Math.exp(e.deltaY * .0012), .45, 4); }, { passive: true });

function pressed(...codes) { return codes.some(c => keys.has(c)); }
function readMove() {
  const sw = S.swapKeys;
  const fwd = sw ? pressed('ArrowUp') : pressed('KeyW'), back = sw ? pressed('ArrowDown') : pressed('KeyS'), left = sw ? pressed('ArrowLeft') : pressed('KeyA'), right = sw ? pressed('ArrowRight') : pressed('KeyD');
  let z = (fwd ? 1 : 0) - (back ? 1 : 0) + (G.autoRun ? 1 : 0), x = (right ? 1 : 0) - (left ? 1 : 0);
  // gamepad
  const gp = navigator.getGamepads?.()[0];
  if (gp) { const ax = gp.axes[0] || 0, az = -(gp.axes[1] || 0); if (Math.hypot(ax, az) > .18) { x = ax; z = az; } }
  z = clamp(z, -1, 1);
  const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; }
  const c = Math.cos(camYaw), s = Math.sin(camYaw);
  return { mx: s * z - c * x, mz: c * z + s * x, any: l > .05 };
}
function readLook(dt) {
  const sw = S.swapKeys;
  const L = sw ? pressed('KeyA') : pressed('ArrowLeft'), R = sw ? pressed('KeyD') : pressed('ArrowRight'), U = sw ? pressed('KeyW') : pressed('ArrowUp'), D = sw ? pressed('KeyS') : pressed('ArrowDown');
  let yx = (L ? 1 : 0) - (R ? 1 : 0), py = (U ? 1 : 0) - (D ? 1 : 0);
  const gp = navigator.getGamepads?.()[0]; if (gp && gp.axes.length > 3) { if (Math.abs(gp.axes[2]) > .15) yx = -gp.axes[2]; if (Math.abs(gp.axes[3]) > .15) py = -gp.axes[3]; }
  if (yx || py) lastLook = performance.now();
  camYaw += yx * dt * 2.2 * S.lookSpeed;
  camPitch = clamp(camPitch - py * dt * 1.3 * S.lookSpeed * (S.invertY ? -1 : 1), -.35, 1.35);
}

function attack() {
  if (!player || G.dead) return;
  const sp = player.sp, range = sp.eatRange * player.S * (sp.attack === 'bite' ? 1.4 : 1) * (.85 + .3 * S.aimAssist) + .015;
  const from = player.mouthWorld(new THREE.Vector3());
  const f = food.pick(from, player.yaw, range, player.id, .6 + .6 * S.aimAssist);
  G.pending = f || null;
  player.attack(f ? f.pos.clone().add(new THREE.Vector3(0, .004, 0)) : null);
  if (f) player.focus = f.pos.clone();
}
function sense() {
  if (G.senseCd > 0) { toast('Sense is resting…'); return; }
  const f = food.nearest(player.pos, player.id, 400); if (!f) { toast('No food left nearby'); return; }
  G.sense = f; G.senseT = 5; G.senseCd = 7;
  if (player.id === 'komodo') player.act.flick = .55;
  const d = f.pos.distanceTo(player.pos); announce(`Nearest ${f.kind} is ${d < 1 ? Math.round(d * 100) + ' centimetres' : d.toFixed(1) + ' metres'} away`);
}

// ------------------------------------------------------------------ pause
function pause() { if (net) { show('pause'); } else { paused = true; show('pause'); } $('#pauseInfo').textContent = `${SPECIES[player.id].name} · score ${G.score}` + (net?.code ? ` · room ${net.code}` : ''); }
function resume() { paused = false; show('game'); }
let paused = false;
$('#resume').onclick = resume;
$('#toSelect').onclick = () => { paused = false; if (player) { player.dispose(); player = null; } show('select'); };
$('#toTitle').onclick = () => { paused = false; if (player) { player.dispose(); player = null; } if (net) { net.leave?.(); net = RS.net = null; $('#chat').classList.remove('on'); } mode = 'solo'; show('title'); };
$('#respawn').onclick = respawn;
function respawn() { const sp = spawnPoint(player.id); player.reset(sp.x, sp.z, player.yaw); G.hp = 100; G.dead = false; show('game'); }

// ------------------------------------------------------------------ camera
let camYaw = 0, camPitch = .22, camDist = null, camZoom = 1, lastLook = 0;
const camTarget = new THREE.Vector3(), camPos = new THREE.Vector3(), tmpV = new THREE.Vector3();
function updateCamera(dt) {
  const P = player, Ssz = P.S;
  camera.near = Math.max(.002, Ssz * (G.camMode === 2 ? .05 : .04)); camera.far = Math.max(300, Ssz * 400); camera.updateProjectionMatrix();
  // follow: swing behind the reptile while it walks, unless the player looked around recently
  if (S.camFollow && P.speedNow > P.S * .2 && performance.now() - lastLook > 1800 && G.camMode !== 2) camYaw += angleDiff(camYaw, P.yaw) * (1 - Math.exp(-dt * .9));
  if (G.camMode === 2) {
    P.headWorld(camPos); camPos.y += Ssz * .02;
    camera.position.copy(camPos);
    camera.rotation.set(0, 0, 0); camera.up.set(0, 1, 0);
    camera.lookAt(camPos.x + Math.sin(camYaw) * Math.cos(camPitch - .3), camPos.y - Math.sin(camPitch - .3), camPos.z + Math.cos(camYaw) * Math.cos(camPitch - .3));
    if (S.mx) {}
    return;
  }
  const want = (G.camMode === 1 ? 1.5 : P.id === 'komodo' ? 2.4 : 3.1) * Ssz * camZoom * (P.id === 'frog' ? 1.6 : 1);
  camDist = camDist == null ? want : lerp(camDist, want, 1 - Math.exp(-dt * 4));
  P.headWorld(tmpV);
  const smoothK = S.reduceMotion ? 3 : 9;
  if (!G.camInit) { camTarget.copy(tmpV); G.camInit = true; }
  camTarget.lerp(tmpV, 1 - Math.exp(-dt * smoothK));
  const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
  let d = camDist;
  // keep the camera out of trunks
  for (let t = .2; t <= 1; t += .2) { const x = camTarget.x - Math.sin(camYaw) * cp * d * t, z = camTarget.z - Math.cos(camYaw) * cp * d * t; const p = { x, z }; world.collide(p, .05); if (Math.hypot(p.x - x, p.z - z) > .01) { d *= t * .9; break; } }
  camPos.set(camTarget.x - Math.sin(camYaw) * cp * d, camTarget.y + sp * d + Ssz * .15, camTarget.z - Math.cos(camYaw) * cp * d);
  const gy = world.height(camPos.x, camPos.z) + Math.max(.006, Ssz * .06);
  if (camPos.y < gy) camPos.y = gy;
  if (world.inWater(camPos.x, camPos.z) && camPos.y < world.waterLevel + Ssz * .08) camPos.y = world.waterLevel + Ssz * .08;
  camera.position.copy(camPos); camera.up.set(0, 1, 0); camera.lookAt(camTarget.x, camTarget.y + Ssz * .05, camTarget.z);
}
function angleDiff(a, b) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

// ------------------------------------------------------------------ main loop
let last = performance.now(), fpsN = 0, fpsT = 0, titleT = 0, lowFps = 0, lastAuto = 0; let shadowTick = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = Math.min(.05, (now - last) / 1000); last = now;
  fpsN++; fpsT += dt; if (fpsT > .5) { const f = fpsN / fpsT; $('#fps').textContent = Math.round(f) + ' fps'; fpsN = 0; fpsT = 0;
    // automatic quality: a few seconds of low frame rate in play steps quality down once per 20 s
    if (S.autoQuality && screen === 'game' && !paused) { lowFps = f < 48 ? lowFps + 1 : 0; const order = ['low', 'medium', 'high', 'ultra'], i = order.indexOf(S.quality);
      if (lowFps >= 8 && i > 0 && now - lastAuto > 20000) { S.quality = order[i - 1]; lastAuto = now; lowFps = 0; saveSettings(); toast('Quality lowered to ' + S.quality + ' for a smoother game'); } } }
  if (!world) return;
  const gdt = dt * S.gameSpeed;
  if (screen === 'title' || screen === 'mp' && !player || screen === 'help' && !player || screen === 'settings' && !player && !preview) {
    titleT += dt * (S.reduceMotion ? .3 : 1);
    const a = titleT * .035, r = 9 + Math.sin(titleT * .05) * 3;
    camera.near = .05; camera.far = 900; camera.fov = S.fov; camera.updateProjectionMatrix();
    camera.position.set(Math.cos(a) * r, world.height(Math.cos(a) * r, Math.sin(a) * r) + 1.4 + Math.sin(titleT * .07) * .6, Math.sin(a) * r);
    camera.lookAt(Math.cos(a + .6) * (r - 4), 2.5, Math.sin(a + .6) * (r - 4));
    world.update(dt, camera.position, camera, 1.5);
    animals?.update?.(dt, { player: null, camera, audio, caption, reduceMotion: S.reduceMotion });
    props?.update?.(dt, { player: null, camera, audio });
    audio?.update?.(dt, { pos: camera.position, fwd: camera.getWorldDirection(tmpV).clone(), playerPos: camera.position, species: 'none', size: 1, nearWater: 0, outside: false, danger: 0 });
  } else if (preview && (screen === 'select' || screen === 'settings' && !player)) {
    preview.update(dt, { mx: 0, mz: 0 }); selYaw += dt * (selDrag ? 0 : .15);
    const s = preview.S, d = s * (preview.id === 'frog' ? 3.4 : preview.id === 'chameleon' ? 1.9 : 1.6), c = preview.root.position;
    camera.near = s * .02; camera.far = 400; camera.updateProjectionMatrix();
    camera.position.set(c.x + Math.sin(selYaw) * d, c.y + d * .3, c.z + Math.cos(selYaw) * d); camera.lookAt(c.x, c.y - d * .22, c.z - s * (preview.id === 'frog' ? 0 : .12));
    world.update(dt, preview.pos, camera, s);
    animals?.update?.(dt, { player: preview, camera, audio, caption, reduceMotion: S.reduceMotion });
    props?.update?.(dt, { player: preview, camera, audio });
    audio?.update?.(dt, { pos: camera.position, fwd: camera.getWorldDirection(tmpV).clone(), playerPos: preview.pos, species: preview.id, size: s, nearWater: 0, outside: false, danger: 0 });
  } else if (player && !paused) {
    gameStep(gdt, dt);
  }
  if (net && player) { RS.score = G.score; RS.hp = G.hp; RS.alive = !G.dead; net.update(dt); drawBoard(); }
  // shadows are redrawn every other frame (big saving; the sun barely moves between frames)
  shadowTick = (shadowTick + 1) % (S.quality === 'ultra' ? 1 : 2); renderer.shadowMap.needsUpdate = shadowTick === 0 || !!G.forceShadow;
  renderFrame(dt);
  if (player && screen !== 'title') drawMinimap();
}

function gameStep(dt, rdt) {
  G.time += dt;
  if (screen === 'game' && !G.dead) readLook(rdt);
  const mv = screen === 'game' && !G.dead ? readMove() : { mx: 0, mz: 0, any: false };
  const sprint = S.toggleRun ? G.runToggle : pressed('ShiftLeft', 'ShiftRight') || !!navigator.getGamepads?.()[0]?.buttons[10]?.pressed;
  const gpJump = !!navigator.getGamepads?.()[0]?.buttons[0]?.pressed;
  player.lookAt = G.pending ? G.pending.pos : (G.sense && G.senseT > 0 ? G.sense.pos : null);
  if (!player.act.tongue && !(player.act.lunge > 0)) player.focus = G.sense && G.senseT > 0 && G.sense.pos.distanceTo(player.pos) < player.S * 3 ? G.sense.pos : null;
  player.update(dt, { mx: mv.mx, mz: mv.mz, sprint, jump: screen === 'game' && (pressed('Space') || gpJump), slow: pressed('AltLeft', 'AltRight') });
  handleEvents(player);
  // boundary damage
  const inside = world.insideBox(player.pos.x, player.pos.z);
  if (!inside && !G.dead) { G.hp -= dt * (8 + world.box.stage * 1.5); G.outsideT += dt; if (G.hp <= 0) { G.hp = 0; die(); } }
  else { G.hp = Math.min(100, G.hp + dt * 2.5); G.outsideT = 0; }
  G.senseT -= dt; G.senseCd -= dt;
  if (G.sense && !G.sense.alive) G.sense = null;
  world.update(dt, player.pos, camera, player.S);
  food.update(dt, player, camera);
  animals?.update?.(dt, { player, camera, audio, caption, reduceMotion: S.reduceMotion });
  props?.update?.(dt, { player, camera, audio });
  updateCamera(rdt);
  const nearW = Math.max(0, 1 - Math.max(0, Math.hypot(player.pos.x - world.pond.x, player.pos.z - world.pond.z) - world.pond.r) / 25);
  audio?.update?.(dt, { pos: camera.position, fwd: camera.getWorldDirection(tmpV).clone(), playerPos: player.pos, species: player.id, size: player.S, nearWater: nearW, swimming: player.swim, outside: !inside && S.boundaryBeeps, danger: inside ? 0 : 1 - G.hp / 100 });
  audio?.setMusicMood?.(!inside || world.box.half !== world.box.target ? 'tense' : 'calm');
  updateHud(inside);
}

function surfaceAt(p) {
  if (player.swim) return 'water';
  const t = world.terrainH(p.x, p.z), h = world.height(p.x, p.z);
  if (h > t + .03) return h - t > .5 ? 'rock' : 'wood';
  return 'leaves';
}
function handleEvents(c) {
  for (const e of c.events) {
    const p = c.pos;
    switch (e[0]) {
      case 'step': audio?.footstep?.(c.id, c.S, surfaceAt(p), p); break;
      case 'jump': audio?.jump?.(c.id, c.S, p); break;
      case 'land': if (e[1] === 'water') audio?.splash?.(c.S, p); else audio?.land?.(c.id, c.S, surfaceAt(p), p, e[2]); break;
      case 'tongue': audio?.tongue?.(c.id, p); break;
      case 'tongueHit': if (G.pending && e[1]) { const f = G.pending; if (f.alive && f.pos.distanceTo(c.tongueTipWorld || f.pos) < c.S * .5 + .05) eatFood(f.id); else toast('Missed!'); } G.pending = null; break;
      case 'bite': audio?.bite?.(c.id, p); break;
      case 'chomp': {
        const m = c.mouthWorld(new THREE.Vector3()); const f = G.pending;
        if (f && f.alive && f.pos.distanceTo(m) < c.S * .22 + .03) eatFood(f.id);
        else { const g = food.pick(m, c.yaw, c.S * .2 + .03, c.id, 3); if (g) eatFood(g.id); else if (f) toast('Missed!'); }
        G.pending = null; break;
      }
      case 'croak': case 'hiss': case 'display': audio?.call?.(c.id, p); break;
      case 'flick': audio?.flick?.(p); break;
      case 'color': toast(['Calm green', 'Bark brown — camouflage', 'Display colours', 'Stressed dark', 'Pale & sleepy'][e[1]]); break;
    }
  }
}
function die() { G.dead = true; audio?.ui?.('lose'); $('#deathInfo').textContent = `Score kept: ${G.score}. Stay inside the red box — it shrinks every 2 minutes.`; show('death'); announce('You were caught by the boundary'); }

// ------------------------------------------------------------------ HUD
const scoreEl = $('#score'), hpEl = $('#hp'), boxEl = $('#boxinfo');
let hudT = 0;
function updateHud(inside) {
  hudT -= 1; if (hudT > 0) return; hudT = 6;
  scoreEl.innerHTML = `${G.score}<small>${player.id === 'komodo' ? 'food' : 'bugs'}</small>`;
  hpEl.querySelector('i').style.width = G.hp + '%'; hpEl.classList.toggle('low', G.hp < 35);
  $('#species').textContent = `${SPECIES[player.id].name} · ${SPECIES[player.id].sizeText}` + (net?.code ? ` · Room ${net.code}` : '');
  const left = Math.max(0, world.box.nextAt - world.time), mm = Math.floor(left / 60), ss = Math.floor(left % 60);
  boxEl.textContent = inside ? `Boundary ${Math.round(world.box.half * 2)} m · shrinks 8% in ${mm}:${String(ss).padStart(2, '0')}` : '⚠ Outside the boundary — get back in!';
  boxEl.classList.toggle('warn', !inside);
  $('#vignette').style.boxShadow = inside ? 'inset 0 0 180px 40px rgba(255,30,20,0)' : `inset 0 0 ${S.reduceMotion ? 160 : 140 + Math.sin(G.time * 6) * 40}px 50px ${boxRGBA(.55)}`;
  // sense marker
  const sEl = $('#sense'), f = G.sense && G.senseT > 0 ? G.sense : (S.foodHelp ? food.nearest(player.pos, player.id, player.S * 12) : null);
  if (f) {
    const v = f.pos.clone().project(camera), on = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
    let x = (v.x * .5 + .5) * innerWidth, y = (-v.y * .5 + .5) * innerHeight;
    if (!on || v.z > 1) { const a = Math.atan2(v.z > 1 ? v.y : -v.y, v.z > 1 ? -v.x : v.x); x = innerWidth / 2 + Math.cos(a) * innerWidth * .4; y = innerHeight / 2 + Math.sin(a) * innerHeight * .38; }
    sEl.style.display = 'block'; sEl.style.left = x + 'px'; sEl.style.top = y + 'px'; sEl.classList.toggle('off', !on);
    const d = f.pos.distanceTo(player.pos); sEl.querySelector('span').textContent = (d < 1 ? Math.round(d * 100) + ' cm' : d.toFixed(1) + ' m') + ' ' + f.kind;
  } else sEl.style.display = 'none';
}
function updateHint() {
  const sp = player ? SPECIES[player.id] : null; if (!sp) return;
  $('#hint').innerHTML = `<b>WASD</b> walk · <b>Arrows</b> look · <b>Shift</b> run · <b>Space</b> jump · <b>E</b> ${sp.attack === 'tongue' ? 'tongue' : 'bite'} · <b>Q</b> sense · <b>${sp.special.split(' · ')[0]}</b> ${sp.special.split(' · ')[1]} · <b>V</b> camera · <b>Esc</b> menu`;
}
const BOXCOL = { red: [255, 40, 30], magenta: [255, 40, 220], yellow: [255, 220, 30], blue: [40, 140, 255] };
function boxRGBA(a) { const c = BOXCOL[S.boxColor] || BOXCOL.red; return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }

const mm = $('#minimap'), mx = mm.getContext('2d');
function drawMinimap() {
  if (screen !== 'game' && screen !== 'pause') return;
  const W = mm.width, R = W / 2, range = Math.max(30, world.box.half * 1.15), k = R / range;
  mx.clearRect(0, 0, W, W); mx.save(); mx.beginPath(); mx.arc(R, R, R - 2, 0, 7); mx.clip();
  mx.fillStyle = 'rgba(14,26,12,.7)'; mx.fillRect(0, 0, W, W);
  mx.translate(R, R); mx.rotate(camYaw + Math.PI); // map rotates with the camera, forward = up
  const px = player.pos.x, pz = player.pos.z, T = (x, z) => [-(x - px) * k, (z - pz) * k];
  // pond
  let [a, b] = T(world.pond.x, world.pond.z); mx.fillStyle = 'rgba(60,120,140,.8)'; mx.beginPath(); mx.arc(a, b, world.pond.r * k, 0, 7); mx.fill();
  // trees
  mx.fillStyle = 'rgba(30,60,20,.9)'; for (const t of world.trees) { if (Math.abs(t.x - px) > range || Math.abs(t.z - pz) > range) continue; [a, b] = T(t.x, t.z); mx.beginPath(); mx.arc(a, b, Math.max(1.5, t.r * k * 2), 0, 7); mx.fill(); }
  // box
  const h = world.box.half; const c1 = T(-h, -h), c2 = T(h, h);
  mx.strokeStyle = boxRGBA(1); mx.lineWidth = 3; mx.beginPath(); mx.moveTo(c1[0], c1[1]); mx.lineTo(c2[0], c1[1]); mx.lineTo(c2[0], c2[1]); mx.lineTo(c1[0], c2[1]); mx.closePath(); mx.stroke();
  const nt = world.box.target; if (nt < h - .2) { const d1 = T(-nt, -nt), d2 = T(nt, nt); mx.setLineDash([6, 6]); mx.lineWidth = 1.5; mx.strokeRect(Math.min(d1[0], d2[0]), Math.min(d1[1], d2[1]), Math.abs(d2[0] - d1[0]), Math.abs(d2[1] - d1[1])); mx.setLineDash([]); }
  // sensed food
  if (G.sense && G.senseT > 0) { [a, b] = T(G.sense.pos.x, G.sense.pos.z); mx.fillStyle = '#c8e06a'; mx.beginPath(); mx.arc(a, b, 5, 0, 7); mx.fill(); }
  // other players
  if (net?.peers) for (const p of net.peers.values()) { const c = p.creature; if (!c) continue; [a, b] = T(c.pos.x, c.pos.z); mx.fillStyle = '#7ad0ff'; mx.beginPath(); mx.arc(a, b, 4.5, 0, 7); mx.fill(); }
  mx.restore();
  // player arrow (always centre, pointing to the reptile's heading relative to the camera)
  mx.save(); mx.translate(R, R); mx.rotate(-(player.yaw - camYaw)); mx.fillStyle = '#fff'; mx.beginPath(); mx.moveTo(0, -9); mx.lineTo(6, 7); mx.lineTo(0, 3); mx.lineTo(-6, 7); mx.closePath(); mx.fill(); mx.restore();
  mx.fillStyle = 'rgba(255,255,255,.6)'; mx.font = 'bold 16px sans-serif'; mx.textAlign = 'center'; mx.fillText('▲', R, 18);
}

// ------------------------------------------------------------------ captions, toasts, screen reader
const capBox = $('#caps'); const capLast = new Map();
function caption(text, pos) {
  if (!S.captions) return; const now = performance.now(); if (now - (capLast.get(text) || 0) < 2500) return; capLast.set(text, now);
  const el = document.createElement('div'); el.className = 'cap';
  let arrow = '';
  if (pos && player) { const a = angleDiff(camYaw, Math.atan2(pos.x - camera.position.x, pos.z - camera.position.z)); const arrows = ['↑', '↖', '←', '↙', '↓', '↘', '→', '↗']; arrow = `<span class="ar">${arrows[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]}</span>`; }
  el.innerHTML = arrow + '<span></span>'; el.lastChild.textContent = text; capBox.appendChild(el);
  while (capBox.children.length > 4) capBox.firstChild.remove();
  setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.remove(), 500); }, 3200);
}
function toast(t) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; $('#toasts').appendChild(el); while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove(); setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.remove(), 600); }, 2800); }
function announce(t) { if (S.announce) { const el = $('#sr-live'); el.textContent = ''; setTimeout(() => el.textContent = t, 30); } }

// ------------------------------------------------------------------ settings UI
const TABS = {
  Audio: [
    ['master', 'Master volume', 'range', 0, 1], ['music', 'Music volume', 'range', 0, 1], ['sfx', 'Sound effects', 'range', 0, 1], ['ambience', 'Rainforest ambience', 'range', 0, 1],
    ['musicOn', 'Music', 'toggle', 'M toggles it in game'],
  ],
  Graphics: [
    ['quality', 'Quality', 'select', ['low', 'medium', 'high', 'ultra'], 'Grass density, shadow detail, sharpness'],
    ['autoQuality', 'Automatic quality', 'toggle', 'Lowers quality by itself if the game runs slowly'], ['shadows', 'Shadows', 'toggle'], ['cinematic', 'Cinematic look', 'toggle', 'Film colour grading and soft vignette'], ['dof', 'Depth of field', 'toggle', 'Background blur like a macro camera lens'], ['renderScale', 'Render scale', 'range', .5, 1, 'Lower = faster'], ['fov', 'Field of view', 'range', 40, 85, 'degrees'], ['showFps', 'Show FPS', 'toggle'],
  ],
  Controls: [
    ['lookSpeed', 'Arrow-key look speed', 'range', .3, 2.5], ['mouseSens', 'Mouse drag sensitivity', 'range', .3, 3], ['invertY', 'Invert up/down look', 'toggle'],
    ['camFollow', 'Camera follows behind you', 'toggle', 'Swings the camera behind your reptile while you walk'], ['toggleRun', 'Shift toggles running', 'toggle', 'Instead of holding Shift'],
    ['swapKeys', 'Swap: arrows walk, WASD look', 'toggle', 'For players who prefer the arrow keys for moving'],
  ],
  Accessibility: [
    ['captions', 'Sound captions', 'toggle', 'Subtitles for animal calls, splashes and warnings, with a direction arrow'], ['capSize', 'Caption size', 'range', 12, 30, 'px'],
    ['uiScale', 'Text & interface size', 'range', .8, 1.6], ['highContrast', 'High-contrast HUD', 'toggle'], ['dyslexia', 'Dyslexia-friendly text', 'toggle', 'Wider spacing, simple letter shapes'],
    ['reduceMotion', 'Reduce motion', 'toggle', 'Smoother, slower camera; no pulsing effects'], ['reduceTrans', 'Reduce transparency', 'toggle', 'Solid menu panels'],
    ['boxColor', 'Boundary colour', 'select', ['red', 'magenta', 'yellow', 'blue'], 'For colour-vision differences'],
    ['boundaryBeeps', 'Beep when outside the boundary', 'toggle'], ['foodHelp', 'Always point to nearby food', 'toggle', 'Shows a marker on the closest food within reach'],
    ['aimAssist', 'Aim assist', 'range', 0, 2, 'How generous the tongue/bite aim is'], ['gameSpeed', 'Game speed', 'range', .5, 1, 'Slow the whole game down'],
    ['announce', 'Screen-reader announcements', 'toggle', 'Score, boundary and character changes are read aloud by VoiceOver'],
  ],
};
let setTab = 'Audio';
function openSettings(tab) { setTab = tab; show('settings'); renderSettings(); }
function renderSettings() {
  $('#setTitle').textContent = setTab === 'Accessibility' ? 'Accessibility' : 'Settings';
  $('#setTabs').innerHTML = Object.keys(TABS).map(t => `<button class="${t === setTab ? 'on' : ''}" data-tab="${t}">${t}</button>`).join('');
  $$('#setTabs button').forEach(b => b.onclick = () => { setTab = b.dataset.tab; renderSettings(); });
  const box = $('#setOpts'); box.innerHTML = '';
  for (const [key, label, type, a, b, note] of TABS[setTab]) {
    const row = document.createElement('div'); row.className = 'opt';
    const sub = type === 'toggle' ? a : type === 'select' ? b : note;
    row.innerHTML = `<label for="o_${key}">${label}${sub ? `<small>${sub}</small>` : ''}</label>`;
    let ctl;
    if (type === 'range') { ctl = document.createElement('div'); ctl.style.display = 'grid'; ctl.style.gridTemplateColumns = '1fr 48px'; ctl.style.gap = '8px'; ctl.innerHTML = `<input id="o_${key}" type="range" min="${a}" max="${b}" step="${(b - a) / 100}" value="${S[key]}"><span class="val"></span>`;
      const inp = ctl.querySelector('input'), val = ctl.querySelector('.val'); const fmt = () => val.textContent = (b <= 2 ? (key === 'gameSpeed' || key === 'aimAssist' || key === 'uiScale' || key === 'lookSpeed' || key === 'mouseSens' ? (+inp.value).toFixed(2) + '×' : Math.round(inp.value * 100) + '%') : Math.round(inp.value)); fmt();
      inp.oninput = () => { S[key] = +inp.value; fmt(); saveSettings(); }; }
    else if (type === 'toggle') { ctl = document.createElement('button'); ctl.id = 'o_' + key; ctl.className = 'tog' + (S[key] ? ' on' : ''); ctl.setAttribute('role', 'switch'); ctl.setAttribute('aria-checked', !!S[key]); ctl.setAttribute('aria-label', label);
      ctl.onclick = () => { S[key] = !S[key]; ctl.classList.toggle('on', S[key]); ctl.setAttribute('aria-checked', S[key]); saveSettings(); if (key === 'musicOn') audio?.music?.(S.musicOn); }; }
    else { ctl = document.createElement('select'); ctl.id = 'o_' + key; ctl.innerHTML = a.map(o => `<option ${o === S[key] ? 'selected' : ''}>${o}</option>`).join(''); ctl.onchange = () => { S[key] = ctl.value; saveSettings(); }; }
    row.appendChild(ctl); box.appendChild(row);
  }
}
$('#setDone').onclick = () => go('back');
$('#setReset').onclick = () => { const keep = { name: S.name, species: S.species }; Object.assign(S, DEFAULTS, keep); saveSettings(); renderSettings(); };

let lastQuality = null;
function applySettings() {
  const b = document.body;
  b.classList.toggle('hc', S.highContrast); b.classList.toggle('rm', S.reduceMotion); b.classList.toggle('notrans', S.reduceTrans); b.classList.toggle('dys', S.dyslexia);
  document.documentElement.style.setProperty('--ui', S.uiScale); document.documentElement.style.setProperty('--capsize', S.capSize + 'px');
  $('#fps').style.display = S.showFps ? 'block' : 'none';
  if (camera.fov !== S.fov) { camera.fov = S.fov; camera.updateProjectionMatrix(); }
  renderer.shadowMap.enabled = S.shadows;
  if (world) {
    if (lastQuality !== S.quality) { world.setQuality(S.quality); lastQuality = S.quality; }
    const c = BOXCOL[S.boxColor] || BOXCOL.red; world.boxMat.uniforms.uColor.value.setRGB(c[0] / 255, c[1] / 255, c[2] / 255);
    world.sun.castShadow = S.shadows;
  }
  resize(); applyAudio();
}

// ------------------------------------------------------------------ multiplayer glue (net.js does the networking)
let mpPending = null;
async function mpOpen() {
  $('#mpStatus').textContent = '';
  try { const m = await import('./net.js'); const n = new m.Net(RS); if (!n.supported()) { $('#mpNote').textContent = 'Online play is not available here: ' + (n.reason || 'this window cannot open peer-to-peer connections.'); $('#mpHost').disabled = $('#mpJoin').disabled = true; } RS.NetClass = m.Net; }
  catch (e) { $('#mpNote').textContent = 'Multiplayer is still being set up in this build.'; $('#mpHost').disabled = $('#mpJoin').disabled = true; }
}
$('#mpHost').onclick = () => { mode = 'host'; mpPending = {}; show('select'); };
$('#mpJoin').onclick = () => { const code = $('#mpCode').value.trim().toUpperCase(); if (code.length !== 5) { $('#mpStatus').textContent = 'Codes have 5 letters.'; return; } mode = 'join'; mpPending = { code }; show('select'); };
async function mpStart() {
  if (!RS.NetClass) return;
  net = RS.net = new RS.NetClass(RS);
  const name = S.name || 'Reptile' + Math.floor(Math.random() * 900 + 100);
  net.onEvent?.(ev => {
    if (ev.type === 'chat') chatLine(ev.from === net.id ? `You: ${ev.data.text}` : `${ev.name}: ${ev.data.text}`);
    else if (ev.type === 'eat-denied') { const f = food.byId(ev.data.foodId); G.score = Math.max(0, G.score - (f?.value || 1)); toast(`${ev.data.by || 'Someone'} got it first!`); }
    else if (ev.type === 'join') { chatLine(`${ev.name} joined`, true); audio?.ui?.('join'); toast(`${ev.name} joined`); }
    else if (ev.type === 'leave') chatLine(`${ev.name} left`, true);
    else if (ev.type === 'host') chatLine(ev.data?.you ? 'You are now the host' : `${ev.name} is now the host`, true);
    else if (ev.type === 'error') toast(ev.data?.msg || 'Connection problem');
  });
  try {
    if (mode === 'host') { const code = await net.host(name, player.id); toast(`Room code: ${code} — share it with your friends`); chatLine(`You are hosting room ${code}`, true); }
    else { toast('Joining room ' + mpPending.code + '…'); await net.join(mpPending.code, name, player.id); toast('Joined room ' + mpPending.code); }
  } catch (e) { toast('Could not connect: ' + (e.message || e)); net = RS.net = null; }
  $('#chat').classList.toggle('on', !!net);
}
function chatLine(t, sys) { const el = document.createElement('div'); el.textContent = t; if (sys) el.style.color = 'var(--accent)'; $('#chatLog').appendChild(el); while ($('#chatLog').children.length > 8) $('#chatLog').firstChild.remove(); setTimeout(() => { el.style.opacity = .35; }, 12000); }
function openChat() { $('#chat').classList.add('typing'); $('#chatIn').value = ''; $('#chatIn').focus(); }
function chatKey(e) { if (e.key === 'Enter') { const t = $('#chatIn').value.trim(); if (t) { net?.send?.('chat', { text: t }); audio?.ui?.('chat'); } } if (e.key === 'Enter' || e.key === 'Escape') { $('#chat').classList.remove('typing'); $('#chatIn').blur(); e.preventDefault(); } }
function drawBoard() {
  if (!$('#board').classList.contains('on')) return;
  const rows = net.scoreboard ? net.scoreboard() : [];
  $('#boardT').innerHTML = rows.map(r => `<tr><td>${esc(r.name)}${r.host ? ' ★' : ''}${r.me ? ' (you)' : ''}</td><td>${SPECIES[r.species]?.name || ''}</td><td>${r.alive === false ? 'out' : Math.round(r.hp ?? 100) + '♥'}</td><td style="text-align:right">${r.score}</td></tr>`).join('');
}
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
RS.chatLine = chatLine; RS.handleRemoteEvents = handleEvents;

// test hooks
RS.debug = { keys, G, startGame, go, get player() { return player; }, setCam(y, p, z) { camYaw = y; camPitch = p; if (z) camZoom = z; }, step: (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) gameStep(dt, dt); renderer.shadowMap.needsUpdate = true; renderFrame(dt); } };

boot().catch(e => { $('#load .err').textContent += (e.stack || e) + '\n'; console.error(e); });
