// Crystalize — you are a glass hexagonal prism travelling through realistic cities. Find the five crystals,
// bring them to the portal in the central plaza, and travel on to the next city.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { buildCity, CURB } from './city.js';
import { buildTraffic } from './traffic.js';
import { buildWorld } from './world.js';
import { buildLife } from './life.js';
import { makePlayer, makeCrystal, makeShard, makePad, makePortal, Particles } from './fx.js';
import { stage as stageDef, CRYSTALS, STAGE_COUNT } from './stages.js';
import { rng, setAniso } from './tex.js';
import * as SND from './audio.js';

const QS = new URLSearchParams(location.search);
const FLAG = k => QS.has(k) && QS.get(k) !== '0';
const $ = id => document.getElementById(id);

// ---- settings & save ------------------------------------------------------------------------------------
const SET_KEY = 'crystalize.settings.v1', SAVE_KEY = 'crystalize.save.v1';
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
const settings = Object.assign({ quality: 2, music: 0.8, sfx: 0.9, camSpeed: 1, invertY: false, fps: false, diff: 1 }, store.get(SET_KEY) || {});
if (QS.has('q')) settings.quality = +QS.get('q');
let save = store.get(SAVE_KEY) || null;           // { stage, got[], pos, yaw, t, diff, bests{}, unlocked }
const meta = Object.assign({ bests: {}, unlocked: 0 }, store.get('crystalize.meta.v1') || {});
const saveMeta = () => store.set('crystalize.meta.v1', meta);
const DIFFS = [
  { name: 'Easy', beams: true, mapAll: true, mapR: 9999, cars: 0.85 },
  { name: 'Normal', beams: true, mapAll: false, mapR: 90, cars: 1 },
  { name: 'Hard', beams: false, mapAll: false, mapR: 38, cars: 1.2 },
];

const QUALITY = [
  { name: 'Low', pr: 1, msaa: 0, shadows: 1024, shadowSpan: 55, trees: 0.5, particles: 0.5, lampLights: 2, ao: false, bloom: true },
  { name: 'Medium', pr: 1.25, msaa: 4, shadows: 2048, shadowSpan: 70, trees: 1, particles: 0.8, lampLights: 4, ao: false, bloom: true },
  { name: 'High', pr: 1.6, msaa: 4, shadows: 2048, shadowSpan: 80, trees: 1, particles: 1, lampLights: 6, ao: false, bloom: true },
  { name: 'Ultra', pr: 2, msaa: 4, shadows: 4096, shadowSpan: 95, trees: 1, particles: 1, lampLights: 8, ao: false, bloom: true },
];
let Q8 = QUALITY[settings.quality];
if (QS.has('qo')) for (const kv of QS.get('qo').split(',')) { const [k, v] = kv.split(':'); Q8[k] = v === 'true' ? true : v === 'false' ? false : +v; }

// ---- renderer --------------------------------------------------------------------------------------------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: FLAG('manual') });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.15, 6000);
let composer, bloom, gtao, renderPass;
const RES = { k: 1 };   // dynamic-resolution scale
function setupComposer() {
  const pr = Math.min(devicePixelRatio, FLAG('lowq') ? 1 : Q8.pr) * RES.k;
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false);
  const rt = new THREE.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { type: THREE.HalfFloatType, samples: FLAG('lowq') ? 0 : Q8.msaa });
  composer = new EffectComposer(renderer, rt); composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
  renderPass = new RenderPass(scene, camera); composer.addPass(renderPass);
  gtao = null;
  if (Q8.ao && !FLAG('lowq')) { gtao = new GTAOPass(scene, camera, innerWidth, innerHeight); gtao.output = GTAOPass.OUTPUT.Default; gtao.blendIntensity = 0.8; gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1, thickness: 1, scale: 1 }); composer.addPass(gtao); }
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.4, 0.5, 0.9); composer.addPass(bloom);
  composer.addPass(new OutputPass());
}
setupComposer();
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); const pr = renderer.getPixelRatio(); renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight); });

// ---- game state ------------------------------------------------------------------------------------------
const G = { state: 'loading', stageN: 0, st: null, got: [false, false, false, false, false], t: 0, diff: settings.diff, portalOpen: false, portalT: 0, stun: 0, invuln: 0, saveT: 30, introT: 0, simT: 0, acc: 0, buff: { speed: 0, jump: 0, map: 0 }, wisp: null, waveT: 0, slow: 1, act: null };
let city = null, traffic = null, world = null, life = null, portal = null, crystals = [], pads = [], particles = null, player = null;
const stageRoot = new THREE.Group(); scene.add(stageRoot);
const P = { pos: new THREE.Vector3(), prev: new THREE.Vector3(), render: new THREE.Vector3(), vel: new THREE.Vector3(), grounded: false, coyote: 0, jumpBuf: 0, jumps: 0, launched: 0, lastSafe: new THREE.Vector3(), yaw: 0, spin: 0, squash: 0, hoverPh: 0, padCool: 0, stepOff: 0, ride: null, mantle: null, sit: null, wade: false, gbox: null };
const CAM = { yaw: 0, pitch: 0.32, dist: 9, tdist: 9, target: new THREE.Vector3(), manualT: 0, shake: 0, colK: 1 };

function disposeStage() {
  stageRoot.traverse(o => { if (o.isMesh || o.isPoints || o.isLine || o.isLineSegments) { o.geometry?.dispose(); const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { if (!m) continue; for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'alphaMap']) m[k]?.dispose?.(); m.dispose?.(); } } });
  stageRoot.clear();
  if (world) world.dispose();
  world = null; city = null; traffic = null; life = null; crystals = []; pads = []; portal = null;
  for (const b of bubbles) { b.el.style.opacity = 0; b.ped = null; }
}

// choose the five crystal spots: varied places, spread across the city, away from the plaza
function chooseSpots(st, diff) {
  const r = rng(st.seed + 4242);
  const blocked = (s) => {
    for (const b of city.near(s.x - 0.9, s.x + 0.9, s.z - 0.9, s.z + 0.9)) {
      if (s.x + 0.8 < b.x0 || s.x - 0.8 > b.x1 || s.z + 0.8 < b.z0 || s.z - 0.8 > b.z1) continue;
      if (b.top > s.y + 0.3 && b.y0 < s.y + 3) return true;
    }
    return false;
  };
  const cands = city.spots.filter(s => Math.hypot(s.x - city.plaza.x, s.z - city.plaza.z) > 45 && !blocked(s));
  const typeW = diff === 2 ? { roof: 3, alley: 3, courtyard: 3, pier: 2, garage: 2, podium: 2, shelter: 1, kiosk: 1, fountain: 1, park: 0.5, lot: 0.5 } : { roof: 2, alley: 2, courtyard: 2, pier: 2, garage: 2, podium: 1, shelter: 1.5, kiosk: 1.5, fountain: 1.5, park: 1, lot: 1 };
  const chosen = [], used = {};
  for (let k = 0; k < 5; k++) {
    let best = null, bestScore = -1;
    for (let tries = 0; tries < 220; tries++) {
      const s = cands[Math.floor(r() * cands.length)]; if (!s || chosen.includes(s)) continue;
      let dmin = 1e9; for (const c of chosen) dmin = Math.min(dmin, Math.hypot(c.x - s.x, c.z - s.z));
      if (s.type === 'roof' && (used.roof || 0) >= 2) continue;
      const score = Math.min(dmin, city.half * 0.9) * (typeW[s.type] || 1) / (1 + (used[s.type] || 0) * 2) * (0.7 + r() * 0.6);
      if (score > bestScore) { bestScore = score; best = s; }
    }
    if (!best) best = cands[k] || { x: city.plaza.x + 20 + k * 6, y: CURB, z: city.plaza.z + 20, type: 'plaza' };
    if (best.type === 'podium' && !best.pad) { best.x = best.b.x0 + 2.6; best.z = best.b.z0 + 2.6; const p = city.padFor(best.b, best.x, best.z); if (!p || blocked(best)) { k--; cands.splice(cands.indexOf(best), 1); continue; } best.pad = p; }
    chosen.push(best); used[best.type] = (used[best.type] || 0) + 1;
  }
  return chosen;
}

const miniBase = document.createElement('canvas');
const radialTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
// speech bubbles over people's heads
const bubbles = [...Array(4)].map(() => { const el = document.createElement('div'); el.className = 'bubble'; document.getElementById('bubbles').appendChild(el); return { el, ped: null, until: 0 }; });
function drawMinimapBase() {
  const span = (city.N + 4) * city.P + 200, S = 1024, k = S / span; miniBase.width = miniBase.height = S; miniBase.k = k; miniBase.span = span;
  const g = miniBase.getContext('2d');
  const X = x => (x + span / 2) * k;
  g.fillStyle = city.water.on ? '#0d2633' : '#1a1e24'; g.fillRect(0, 0, S, S);
  if (city.water.on) { g.fillStyle = '#1a1e24'; g.fillRect(0, 0, S, X(city.water.z)); }
  g.fillStyle = '#2a3038';
  for (let i = -2; i < city.N + 2; i++) for (let j = -2; j < city.N + 2; j++) {
    const x0 = city.c(i) + 10, z0 = city.c(j) + 10; if (city.water.on && z0 > city.half) continue;
    g.fillRect(X(x0), X(z0), 70 * k, 70 * k);
  }
  for (const b of city.blockInfo) {
    const col = { park: '#2d5a32', plaza: '#5a5648', lot: '#33373d' }[b.type];
    if (col) { g.fillStyle = col; g.fillRect(X(b.blk.x0), X(b.blk.z0), (b.blk.x1 - b.blk.x0) * k, (b.blk.z1 - b.blk.z0) * k); }
  }
  for (const b of city.boxes) {
    if (b.kind !== 'b' && b.kind !== 'k' && b.kind !== 'pier') continue;
    const l = b.kind === 'pier' ? 40 : Math.min(85, 52 + b.top * 0.35);
    g.fillStyle = b.kind === 'pier' ? '#6b5a44' : `hsl(210,8%,${l}%)`;
    g.fillRect(X(b.x0), X(b.z0), Math.max(1, (b.x1 - b.x0) * k), Math.max(1, (b.z1 - b.z0) * k));
  }
}

async function loadStage(n, opts = {}) {
  G.state = 'loading';
  const st = stageDef(n); G.st = st; G.stageN = n;
  $('loading').classList.remove('hidden'); $('loading').style.opacity = 1;
  $('loadTxt').textContent = `Building ${st.title}`;
  await new Promise(r => setTimeout(r, 40));
  disposeStage();
  city = buildCity(st, Q8); stageRoot.add(city.group);
  traffic = buildTraffic(city, { ...st, carSpeed: st.carSpeed * DIFFS[G.diff].cars }, Q8); stageRoot.add(traffic.group);
  world = buildWorld(stageRoot, renderer, st, city, Q8);
  life = buildLife(city, st, Q8, stageRoot, traffic);
  world.update.onBolt = () => setTimeout(() => SND.sfxThunder(0.6 + Math.random() * 0.4), 300 + Math.random() * 1500);
  renderer.toneMappingExposure = st.exposure;
  bloom.strength = st.bloom[0]; bloom.radius = st.bloom[1]; bloom.threshold = st.bloom[2];
  particles = new Particles(stageRoot, 1600);
  // player
  player = makePlayer(Q8); stageRoot.add(player.group); stageRoot.add(player.glow);
  player.light.intensity = st.night ? 5 : 2;
  // crystals
  const spots = chooseSpots(st, G.diff);
  G.got = opts.got ? opts.got.slice() : [false, false, false, false, false];
  crystals = spots.map((s, k) => {
    const c = makeCrystal(k, Q8); c.spot = s; c.group.position.set(s.x, s.y + 1.7, s.z); c.base = s.y + 1.7;
    c.beam.visible = DIFFS[G.diff].beams; c.got = G.got[k]; c.group.visible = !c.got; stageRoot.add(c.group); return c;
  });
  G.crystalLight = new THREE.PointLight(0xffffff, 0, 16, 2); stageRoot.add(G.crystalLight);
  // pads (all city pads + any podium pads chosen)
  pads = city.pads.map(p => { const m = makePad(); m.group.position.set(p.x, p.y, p.z); stageRoot.add(m.group); return { ...p, mesh: m }; });
  // portal
  portal = makePortal(city.plaza, Q8); stageRoot.add(portal.group);
  G.portalOpen = false; G.portalT = 0; G.building = false;
  // shards orbiting the player for crystals already held
  rebuildOrbit();
  // minimap
  drawMinimapBase();
  // place the player
  if (opts.pos) P.pos.set(opts.pos.x, opts.pos.y, opts.pos.z);
  else P.pos.set(city.plaza.x, city.plaza.y, city.plaza.z + 13);
  if (QS.has('at') && !opts.keepAt) { const [x, z] = QS.get('at').split(',').map(Number); P.pos.set(x, city.groundAt(x, z, 999, 0.45, 999), z); }
  P.vel.set(0, 0, 0); P.lastSafe.copy(P.pos); P.grounded = true; P.prev.copy(P.pos); P.render.copy(P.pos); P.stepOff = 0; P.ride = null; P.mantle = null; P.sit = null;
  G.buff = { speed: 0, jump: 0, map: 0 }; G.wisp = null; G.waveT = 0; G.acc = 0; CAM.colK = 1;
  G.wispMesh = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); G.wispMesh.visible = false; G.wispMesh.scale.setScalar(1.4); stageRoot.add(G.wispMesh);
  CAM.yaw = opts.yaw ?? 0; CAM.target.copy(P.pos).add(new THREE.Vector3(0, 1.6, 0));
  G.t = opts.t || 0; G.saveT = 30;
  // HUD
  $('stName').textContent = st.title; $('stSub').textContent = st.sub;
  buildSlots();
  SND.startStage(st, opts.title);
  SND.setLayers(G.got.filter(Boolean).length);
  // warm-up render so shaders compile behind the loading screen
  renderer.compile(scene, camera);
  composer.render();
  $('loading').style.opacity = 0; setTimeout(() => $('loading').classList.add('hidden'), 500);
  G.state = opts.title ? 'title' : 'intro';
  G.introT = 0;
  if (!opts.title) showIntro(st);
}

function rebuildOrbit() {
  player.orbit.clear();
  G.got.forEach((g, k) => { if (g) { const s = makeShard(k); s.userData.k = k; player.orbit.add(s); } });
}

// ---- HUD -----------------------------------------------------------------------------------------------
function buildSlots() {
  const el = $('slots'); el.innerHTML = '';
  CRYSTALS.forEach((c, k) => {
    const d = document.createElement('div'); d.className = 'slot' + (G.got[k] ? ' on' : ''); d.style.setProperty('--c', c.css);
    d.innerHTML = `<svg viewBox="0 0 34 38"><polygon class="hx" points="17,2 32,10.5 32,27.5 17,36 2,27.5 2,10.5" style="${G.got[k] ? `fill:${c.css};stroke:#fff` : `stroke:${c.css}88`}"/></svg>`;
    el.appendChild(d);
  });
  const l = document.createElement('div'); l.id = 'slotsLabel'; l.textContent = `${G.got.filter(Boolean).length} / 5`; el.appendChild(l);
}
let toastTimer = 0;
function toast(big, small = '', dur = 3) { $('toastBig').textContent = big; $('toastSmall').textContent = small; $('toast').style.opacity = 1; toastTimer = dur; }
let hintText = '', hintTimer = 0;
function hint(html, dur = 4) { if (hintText !== html) { $('hint').innerHTML = html; hintText = html; } $('hint').style.opacity = 1; hintTimer = dur; }
function showIntro(st) {
  $('introK').textContent = `STAGE ${st.index + 1}`; $('introN').textContent = st.title; $('introS').textContent = st.sub;
  $('intro').style.opacity = 1; setTimeout(() => $('intro').style.opacity = 0, 2600);
}
function fmt(t) { const m = Math.floor(t / 60), s = t - m * 60; return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`; }
function flashSaved() { $('saved').style.opacity = 1; setTimeout(() => $('saved').style.opacity = 0, 1300); SND.sfxSaved(); }

function doSave(flash = true) {
  if (!city || G.state === 'title') return;
  save = { stage: G.stageN, got: G.got.slice(), pos: { x: P.pos.x, y: P.pos.y, z: P.pos.z }, yaw: CAM.yaw, t: G.t, diff: G.diff };
  store.set(SAVE_KEY, save); if (flash) flashSaved();
}

// ---- input --------------------------------------------------------------------------------------------
const keys = {};
const mouse = { x: 0, y: 0, in: false, moved: false, drag: false, lx: 0, ly: 0 };
addEventListener('keydown', e => {
  if (e.metaKey) return;
  keys[e.code] = true;
  SND.initAudio();
  if (G.state === 'play' || G.state === 'intro') {
    if (e.code === 'Space') { P.jumpBuf = 0.14; e.preventDefault(); }
    if (e.code === 'KeyF' && !e.repeat && G.act && G.state === 'play') { const a = G.act; G.act = null; a.go(); promptKey = '-'; }
    if (e.code === 'KeyG' && !e.repeat) doWave();
    if (e.code === 'KeyP' || e.code === 'Escape') pause(true);
  } else if (G.state === 'paused' && (e.code === 'KeyP' || e.code === 'Escape') && $('subScreen').classList.contains('hidden')) pause(false);
  menuKey(e);
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('mousemove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; mouse.in = true; mouse.moved = true; if (mouse.drag) { CAM.yaw -= (e.clientX - mouse.lx) * 0.005 * settings.camSpeed; CAM.pitch = clampPitch(CAM.pitch + (e.clientY - mouse.ly) * 0.004 * (settings.invertY ? -1 : 1)); CAM.manualT = 1.5; } mouse.lx = e.clientX; mouse.ly = e.clientY; });
document.addEventListener('mouseleave', () => { mouse.in = false; });
addEventListener('blur', () => { mouse.in = false; for (const k in keys) keys[k] = false; if (G.state === 'play') pause(true); });
canvas.addEventListener('mousedown', e => { SND.initAudio(); if (G.state === 'play') { mouse.drag = true; mouse.lx = e.clientX; mouse.ly = e.clientY; } });
addEventListener('mouseup', () => { mouse.drag = false; });
addEventListener('wheel', e => { if (G.state === 'play') CAM.tdist = Math.max(4, Math.min(18, CAM.tdist + e.deltaY * 0.01)); }, { passive: true });
addEventListener('contextmenu', e => e.preventDefault());
const clampPitch = p => Math.max(-0.15, Math.min(1.25, p));

// ---- menus -----------------------------------------------------------------------------------------------
let menu = null; // { el, items:[{label, val?, act, left?, right?}], sel }
function renderMenu(el, items, selIdx = 0) {
  menu = { el, items, sel: selIdx };
  el.innerHTML = '';
  items.forEach((it, i) => {
    const b = document.createElement('div'); b.className = 'btn' + (it.primary ? ' primary' : '') + (i === menu.sel ? ' sel' : '');
    b.innerHTML = `<span>${it.label}</span>${it.val ? `<span class="val">${typeof it.val === 'function' ? it.val() : it.val}</span>` : ''}`;
    b.onmouseenter = () => { if (menu.sel !== i) { menu.sel = i; refreshSel(); SND.sfxUi(false); } };
    b.onclick = (ev) => { SND.initAudio(); SND.sfxUi(true); if (it.right && ev.offsetX > b.clientWidth * 0.6) it.right(); else if (it.left && ev.offsetX < b.clientWidth * 0.25 && !it.act) it.left(); else if (it.act) it.act(); else if (it.right) it.right(); redraw(); };
    el.appendChild(b);
  });
}
function refreshSel() { [...menu.el.children].forEach((c, i) => c.classList.toggle('sel', i === menu.sel)); }
function redraw() { if (menu && menu.items) [...menu.el.children].forEach((c, i) => { const it = menu.items[i]; const v = c.querySelector('.val'); if (v && it.val) v.textContent = typeof it.val === 'function' ? it.val() : it.val; }); }
function menuKey(e) {
  if (!$('subScreen').classList.contains('hidden')) { if (e.code === 'Escape' || e.code === 'Backspace' || e.code === 'Enter') { closeSub(); } return; }
  if (G.state === 'clear' && (e.code === 'Enter' || e.code === 'Space')) { $('clearGo').click(); return; }
  if (!menu || !(G.state === 'title' || G.state === 'paused')) return;
  const it = menu.items[menu.sel];
  if (e.code === 'ArrowDown' || e.code === 'KeyS') { menu.sel = (menu.sel + 1) % menu.items.length; refreshSel(); SND.sfxUi(false); }
  else if (e.code === 'ArrowUp' || e.code === 'KeyW') { menu.sel = (menu.sel + menu.items.length - 1) % menu.items.length; refreshSel(); SND.sfxUi(false); }
  else if ((e.code === 'ArrowLeft' || e.code === 'KeyA') && it.left) { it.left(); redraw(); SND.sfxUi(false); }
  else if ((e.code === 'ArrowRight' || e.code === 'KeyD') && it.right) { it.right(); redraw(); SND.sfxUi(false); }
  else if (e.code === 'Enter' || e.code === 'Space') { SND.sfxUi(true); (it.act || it.right)?.(); redraw(); }
}
let stageSel = 0;
function titleMenu() {
  const items = [];
  if (save) items.push({ label: 'Continue', val: () => `${stageDef(save.stage).title} · ${save.got.filter(Boolean).length}/5`, act: () => startGame(save.stage, save), primary: true });
  items.push({ label: 'New Game', val: () => DIFFS[G.diff].name, act: () => { if (!save || confirm('Start a new game? Your current journey will be replaced.')) startGame(0, null); }, left: () => { G.diff = (G.diff + 2) % 3; settings.diff = G.diff; store.set(SET_KEY, settings); }, right: () => { G.diff = (G.diff + 1) % 3; settings.diff = G.diff; store.set(SET_KEY, settings); }, primary: !save });
  if (meta.unlocked > 0) { stageSel = Math.min(stageSel, meta.unlocked); items.push({ label: 'Stage Select', val: () => `◀ ${stageSel + 1}. ${stageDef(stageSel).title} ▶`, act: () => startGame(stageSel, null), left: () => { stageSel = (stageSel + meta.unlocked) % (meta.unlocked + 1); }, right: () => { stageSel = (stageSel + 1) % (meta.unlocked + 1); } }); }
  items.push({ label: 'How to Play', act: () => openSub('help') });
  items.push({ label: 'Settings', act: () => openSub('settings') });
  items.push({ label: 'Records', act: () => openSub('records') });
  renderMenu($('mainMenu'), items);
}
function showTitle() {
  $('title').classList.remove('hidden'); $('hud').classList.add('hidden'); $('pause').classList.add('hidden'); $('clear').classList.add('hidden');
  titleMenu();
}
async function startGame(n, s) {
  $('title').classList.add('hidden');
  if (s) { G.diff = s.diff ?? G.diff; await loadStage(s.stage, { got: s.got, pos: s.pos, yaw: s.yaw, t: s.t, keepAt: true }); }
  else { await loadStage(n, {}); doSave(false); }
  $('hud').classList.remove('hidden');
  G.state = 'intro';
  hint('<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · <kbd>Space</kbd> jump · <kbd>Shift</kbd> sprint · <kbd>F</kbd> interact · <kbd>G</kbd> wave · mouse to the screen edge to look', 8);
}
function pause(on) {
  if (on) {
    if (G.state !== 'play' && G.state !== 'intro') return;
    G.prevState = G.state; G.state = 'paused'; $('pause').classList.remove('hidden'); SND.setPaused(true);
    renderMenu($('pauseMenu'), [
      { label: 'Resume', act: () => pause(false), primary: true },
      { label: 'Settings', act: () => openSub('settings') },
      { label: 'How to Play', act: () => openSub('help') },
      { label: 'Restart Stage', act: () => { $('pause').classList.add('hidden'); SND.setPaused(false); loadStage(G.stageN, {}).then(() => { $('hud').classList.remove('hidden'); }); } },
      { label: 'Main Menu', act: () => { doSave(false); $('pause').classList.add('hidden'); SND.setPaused(false); toTitle(); } },
    ]);
  } else {
    G.state = G.prevState || 'play'; $('pause').classList.add('hidden'); SND.setPaused(false); menu = null;
  }
}
async function toTitle() {
  save = store.get(SAVE_KEY);
  $('hud').classList.add('hidden');
  await loadStage(save ? save.stage : 0, { title: true, got: save ? save.got : null });
  showTitle();
}
function openSub(kind) {
  const b = $('subBody'); $('subScreen').classList.remove('hidden');
  if (kind === 'help') {
    b.innerHTML = `<h2>How to play</h2>
      <p>You are a person made of glass hexagonal prisms. Each city hides <b>five crystals</b> — Ruby, Amber, Emerald, Sapphire and Amethyst. Find them all, then bring them to the <b>portal</b> in the central plaza to build it and travel to the next city.</p>
      <div class="keys">
        <div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></div><div>Move (relative to the camera)</div>
        <div><kbd>Space</kbd></div><div>Jump · press again in the air to double jump</div>
        <div><kbd>Shift</kbd></div><div>Sprint</div>
        <div><kbd>F</kbd></div><div>Interact — talk to people, sit on benches, buy from kiosks, toss a coin in a fountain, open a hydrant, press a crosswalk button</div>
        <div><kbd>G</kbd></div><div>Wave — people nearby wave back</div>
        <div>Mouse</div><div>Move the cursor toward a screen edge to turn the view · drag to orbit · scroll to zoom</div>
        <div><kbd>←</kbd><kbd>→</kbd> <kbd>↑</kbd><kbd>↓</kbd></div><div>Turn / tilt the view</div>
        <div><kbd>P</kbd> / <kbd>Esc</kbd></div><div>Pause</div>
      </div>
      <p>Crystals send a beam of light into the sky and hum louder as you get close; the minimap shows them nearby. Some sit on rooftops — step on a glowing <b>hex jump pad</b> to be launched up. Kiosks, bus shelters, garages and parked cars can be climbed with a double jump.</p>
      <p>Jump at a wall and you'll grab the ledge and climb up. You can ride on top of moving cars and buses. Kick cones, boxes, bins and balls around; scare the pigeons. People will tell you where they've seen a crystal if you ask — and coffee, snacks and city maps from kiosks help too.</p>
      <p>Watch the traffic: cars stop at red lights and brake for you, but if one hits you, you'll be thrown. Bump a parked car too hard and its alarm goes off. The game saves itself every 30 seconds.</p>
      <p style="text-align:right;margin-top:16px">Press <kbd>Esc</kbd> or <kbd>Enter</kbd> to close</p>`;
  } else if (kind === 'records') {
    let rows = ''; for (let i = 0; i < Math.max(STAGE_COUNT, meta.unlocked + 1); i++) { const s = stageDef(i); const best = meta.bests[i]; rows += `<tr><td>${i + 1}. ${s.title}<br><span style="color:var(--dim);font-size:12px">${s.sub}</span></td><td>${best ? fmt(best) : '—'}</td></tr>`; }
    b.innerHTML = `<h2>Records</h2><table class="rec">${rows}</table><p style="text-align:right;margin-top:16px">Press <kbd>Esc</kbd> to close</p>`;
  } else if (kind === 'settings') {
    const seg = (id, opts, cur) => `<div class="seg" data-id="${id}">${opts.map((o, i) => `<span data-v="${i}" class="${i === cur ? 'on' : ''}">${o}</span>`).join('')}</div>`;
    b.innerHTML = `<h2>Settings</h2>
      <div class="row"><span>Graphics quality</span>${seg('quality', QUALITY.map(q => q.name), settings.quality)}</div>
      <div class="row"><span>Music volume</span><input type="range" id="sMusic" min="0" max="1" step="0.05" value="${settings.music}"></div>
      <div class="row"><span>Sound effects volume</span><input type="range" id="sSfx" min="0" max="1" step="0.05" value="${settings.sfx}"></div>
      <div class="row"><span>Camera turn speed</span><input type="range" id="sCam" min="0.3" max="2" step="0.05" value="${settings.camSpeed}"></div>
      <div class="row"><span>Invert vertical look</span>${seg('invertY', ['Off', 'On'], settings.invertY ? 1 : 0)}</div>
      <div class="row"><span>Show FPS</span>${seg('fps', ['Off', 'On'], settings.fps ? 1 : 0)}</div>
      <p style="font-size:12px">Changing graphics quality rebuilds the current city (your crystals and position are kept).</p>
      <p style="text-align:right;margin-top:16px">Press <kbd>Esc</kbd> to close</p>`;
    b.querySelectorAll('.seg span').forEach(sp => sp.onclick = () => {
      const id = sp.parentElement.dataset.id, v = +sp.dataset.v;
      sp.parentElement.querySelectorAll('span').forEach(x => x.classList.toggle('on', x === sp));
      if (id === 'quality') settings.quality = v; if (id === 'invertY') settings.invertY = !!v; if (id === 'fps') { settings.fps = !!v; $('fps').classList.toggle('hidden', !v); }
      store.set(SET_KEY, settings); SND.sfxUi(false);
    });
    $('sMusic').oninput = e => { settings.music = +e.target.value; SND.setVolumes(settings.music, settings.sfx); store.set(SET_KEY, settings); };
    $('sSfx').oninput = e => { settings.sfx = +e.target.value; SND.setVolumes(settings.music, settings.sfx); store.set(SET_KEY, settings); };
    $('sCam').oninput = e => { settings.camSpeed = +e.target.value; store.set(SET_KEY, settings); };
  }
  b.onclick = e => { if (e.target === b) closeSub(); };
}
async function closeSub() {
  $('subScreen').classList.add('hidden');
  if (QUALITY[settings.quality] !== Q8) {
    Q8 = QUALITY[settings.quality];
    composer.dispose?.(); setupComposer();
    const wasTitle = G.state === 'title';
    const keep = { got: G.got, pos: { x: P.pos.x, y: P.pos.y, z: P.pos.z }, yaw: CAM.yaw, t: G.t, keepAt: true, title: wasTitle };
    const prev = G.prevState;
    await loadStage(G.stageN, keep);
    if (!wasTitle) { G.state = 'paused'; G.prevState = 'play'; $('intro').style.opacity = 0; }
    else G.state = 'title';
  }
}

// ---- player physics (fixed 120 Hz steps, drawn interpolated) ------------------------------------------------
const GRAV = 26, JUMP_V = 10, JUMP2_V = 9.6, WALK = 8.5, RUN = 14.5, STEP = 0.45, PH = 1 / 120;
const tmpV = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3(), probe = new THREE.Vector3();
const moveKeys = () => keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD;
function standUp() {
  const b = P.sit; if (!b) return;
  P.sit = null; P.pos.set(b.x + b.fx * 0.8, CURB, b.z + b.fz * 0.8); P.prev.copy(P.pos); P.vel.set(0, 0, 0); P.grounded = true;
}
// ledge grab: jumping into a wall whose top is within reach pulls you up onto it
function tryMantle(dirX, dirZ) {
  const R = player.R, feet = P.pos.y;
  probe.set(P.pos.x + dirX * (R + 0.45), 0, P.pos.z + dirZ * (R + 0.45));
  // arms up, a 2 m figure reaches about 2.3 m above its feet
  const top = city.groundAt(probe.x, probe.z, feet + 2.3, 0.22, 0);
  if (top < feet + 0.4 || top > feet + 2.3) return false;
  const gb = city.gbox; if (!gb || gb.kind === 'trunk') return false;
  // room to stand up there?
  probe.set(P.pos.x + dirX * (R + 0.7), 0, P.pos.z + dirZ * (R + 0.7));
  if (city.groundAt(probe.x, probe.z, top + 0.05, R * 0.5, 0.05) < top - 0.05) return false;
  const test = probe.clone(); if (city.collide(test, R * 0.9, top + 0.06, player.H - 0.1, 0.05)) return false;
  if (gb.kind === 'car' && gb.car && traffic.alarm(gb.car)) SND.sfxAlarm(panOf(gb.car.x, gb.car.z));
  P.mantle = { t: 0, dur: 0.42, from: P.pos.clone(), to: new THREE.Vector3(probe.x, top, probe.z), top };
  P.vel.set(0, 0, 0); P.jumps = 0; SND.sfxClimb();
  return true;
}
function stepPlayer(dt) {
  const R = player.R, H = player.H;
  if (P.mantle) {
    const m = P.mantle; m.t += dt; const u = Math.min(1, m.t / m.dur);
    // up first, then over the edge
    const uy = THREE.MathUtils.smoothstep(u, 0, 0.6), uh = THREE.MathUtils.smoothstep(u, 0.35, 1);
    P.pos.set(m.from.x + (m.to.x - m.from.x) * uh, m.from.y + (m.top + 0.05 - m.from.y) * uy, m.from.z + (m.to.z - m.from.z) * uh);
    if (u >= 1) { P.pos.copy(m.to); P.mantle = null; P.grounded = true; P.vel.set(0, 0, 0); P.lastSafe.copy(P.pos); }
    return;
  }
  if (P.sit) { if (G.state === 'play' && (moveKeys() || P.jumpBuf > 0)) { P.jumpBuf = 0; standUp(); } else return; }
  // input relative to the camera
  let ix = 0, iz = 0;
  const canMove = G.state === 'play' && G.stun <= 0 && !G.building;
  if (canMove) { if (keys.KeyW) iz += 1; if (keys.KeyS) iz -= 1; if (keys.KeyA) ix -= 1; if (keys.KeyD) ix += 1; }
  if (FLAG('auto') && G.state === 'play') { iz = 1; ix = Math.sin(G.simT * 0.3) * 0.6; }
  fwd.set(-Math.sin(CAM.yaw), 0, -Math.cos(CAM.yaw)); right.set(-fwd.z, 0, fwd.x);
  tmpV.set(0, 0, 0).addScaledVector(fwd, iz).addScaledVector(right, ix);
  const mag = Math.min(1, tmpV.length()); if (mag > 0) tmpV.normalize();
  const sprint = keys.ShiftLeft || keys.ShiftRight;
  const boost = G.buff.speed > 0 ? 1.3 : 1;
  const speed = (sprint ? RUN : WALK) * mag * boost * (P.wade ? 0.55 : 1) * G.slow;
  // riding a car roof: you move with it
  if (P.ride && P.grounded) { const c = P.ride.car, cv = c.v; P.pos.x += Math.sin(c.yaw) * cv * dt; P.pos.z += Math.cos(c.yaw) * cv * dt; }
  const accel = P.launched > 0 ? 3 : P.grounded ? 42 : 16;
  const dvx = tmpV.x * speed - P.vel.x, dvz = tmpV.z * speed - P.vel.z, dl = Math.hypot(dvx, dvz);
  // (mid-launch from a pad you keep your flight unless you steer)
  if (dl > 0 && !(P.launched > 0 && mag === 0)) { const a = Math.min(dl, accel * dt); P.vel.x += dvx / dl * a; P.vel.z += dvz / dl * a; }
  // jumping (coyote time + buffered press + double jump)
  P.coyote = P.grounded ? 0.12 : Math.max(0, P.coyote - dt);
  P.jumpBuf = Math.max(0, P.jumpBuf - dt);
  const jb = G.buff.jump > 0 ? 1.22 : 1;
  if (P.jumpBuf > 0 && canMove) {
    if (P.coyote > 0) {
      // leaving a moving car keeps its speed
      if (P.ride) { const c = P.ride.car; P.vel.x += Math.sin(c.yaw) * c.v; P.vel.z += Math.cos(c.yaw) * c.v; P.launched = 0.5; P.ride = null; }
      P.vel.y = JUMP_V * jb; P.grounded = false; P.coyote = 0; P.jumps = 1; P.jumpBuf = 0; SND.sfxJump(false); P.squash = 0.08; dustRing(P.pos, 10);
    }
    else if (P.jumps < 2) { P.vel.y = JUMP2_V * jb; P.jumps = 2; P.jumpBuf = 0; SND.sfxJump(true); P.flipT = 0.5; sparkle(P.pos, 18); }
  }
  // gravity, with a shorter hop when Space is released early
  P.vel.y -= GRAV * dt;
  if (P.vel.y > 0 && !keys.Space && P.launched <= 0 && !FLAG('auto')) P.vel.y -= GRAV * 0.9 * dt;
  // open hydrant jets shove you along
  const hp = life.hydrantPush(P.pos); if (hp) { P.pos.x += hp.x * 4.5 * hp.k * dt; P.pos.z += hp.z * 4.5 * hp.k * dt; P.vel.x += hp.x * 12 * hp.k * dt; P.vel.z += hp.z * 12 * hp.k * dt; G.soak = 2; }
  // integrate in substeps for solid collision
  const n = Math.ceil(Math.max(Math.hypot(P.vel.x, P.vel.z), Math.abs(P.vel.y)) * dt / 0.25) || 1;
  const sdt = dt / n;
  let landV = 0, wall = false;
  const y0 = P.pos.y, wasGrounded = P.grounded;
  for (let s = 0; s < n; s++) {
    P.pos.x += P.vel.x * sdt; P.pos.z += P.vel.z * sdt;
    if (city.collide(P.pos, R, P.pos.y, H, P.grounded ? STEP : 0.12)) {
      wall = true;
      // running into a parked car at speed sets its alarm off
      const hb = city.hitBox; if (hb && hb.kind === 'car' && hb.car && Math.hypot(P.vel.x, P.vel.z) > 9 && traffic.alarm(hb.car)) SND.sfxAlarm(panOf(hb.car.x, hb.car.z));
    }
    const prevY = P.pos.y;
    P.pos.y += P.vel.y * sdt;
    const probeY = Math.max(P.pos.y, prevY);
    let gnd = city.groundAt(P.pos.x, P.pos.z, probeY, R * 0.75, P.grounded ? STEP : 0.05);
    const gbox = city.gbox;
    // car roofs (moving platforms)
    const roof = traffic.roofAt(P.pos, R, probeY);
    if (roof && roof.top >= gnd) { gnd = roof.top; P.ride = roof; } else P.ride = null;
    if (P.pos.y <= gnd && P.vel.y <= 0) {
      if (!P.grounded) { landV = Math.max(landV, -P.vel.y); P.gbox = gbox; }
      P.pos.y = gnd; P.vel.y = 0; P.grounded = true; P.jumps = 0; P.launched = 0;
    } else if (P.grounded && P.pos.y - gnd < STEP && P.vel.y <= 0 && gnd > -5) {
      P.pos.y = gnd; P.vel.y = 0;               // stick to stairs / kerbs going down
    } else P.grounded = false;
    // bonk head on overhangs
    for (const b of city.near(P.pos.x - R * 0.6, P.pos.x + R * 0.6, P.pos.z - R * 0.6, P.pos.z + R * 0.6)) {
      if (P.vel.y > 0 && b.y0 > prevY + 0.2 && b.y0 < P.pos.y + H && P.pos.x > b.x0 - R * 0.5 && P.pos.x < b.x1 + R * 0.5 && P.pos.z > b.z0 - R * 0.5 && P.pos.z < b.z1 + R * 0.5) { P.vel.y = 0; P.pos.y = b.y0 - H; }
    }
  }
  // smooth out kerbs and steps visually (the physics snaps, the body glides)
  if (wasGrounded && P.grounded) { const dy = P.pos.y - y0; if (Math.abs(dy) > 0.02 && Math.abs(dy) <= STEP + 0.01) P.stepOff -= dy; }
  P.stepOff *= Math.exp(-dt * 14);
  // ledge grab
  if (!P.grounded && wall && mag > 0 && P.vel.y < 4 && canMove && !P.launched) tryMantle(tmpV.x, tmpV.z);
  if (landV > 4) {
    SND.sfxLand(landV); P.squash = Math.min(0.3, landV * 0.015); dustRing(P.pos, Math.floor(landV)); if (landV > 16) CAM.shake = Math.max(CAM.shake, landV * 0.012);
    if (P.gbox && P.gbox.kind === 'car' && P.gbox.car && landV > 7 && traffic.alarm(P.gbox.car)) SND.sfxAlarm(panOf(P.gbox.car.x, P.gbox.car.z));
    if (landV > 9) life.scareAt(P.pos.x, P.pos.z, 12);
  }
  if (P.grounded) { const k = Math.exp(-(mag > 0 ? 0 : 10) * dt); P.vel.x *= k; P.vel.z *= k; if (!P.ride) P.lastSafe.copy(P.pos); }
  P.launched = Math.max(0, P.launched - dt);
  // wading in a fountain basin
  P.wade = false;
  for (const f of city.fountains) if (Math.hypot(P.pos.x - f.x, P.pos.z - f.z) < f.r && P.pos.y < f.y) P.wade = true;
  // people are solid; barging into them knocks them off balance
  const bump = life.collidePlayer(P.pos, R, P.vel);
  if (bump && bump.hard) { SND.sfxOof(panOf(bump.ped.x, bump.ped.z)); P.vel.x *= 0.45; P.vel.z *= 0.45; CAM.shake = Math.max(CAM.shake, 0.12); }
  // fell in the harbor
  if (P.pos.y < -1.2) {
    SND.sfxSplash(); splash(P.pos);
    P.pos.copy(P.lastSafe); P.pos.z = Math.min(P.pos.z, city.water.z - 3); P.pos.y = city.groundAt(P.pos.x, P.pos.z, 99, 0.45, 99); P.vel.set(0, 0, 0); P.prev.copy(P.pos); P.ride = null;
    toast('Splash!', 'Prisms don’t float', 1.6);
  }
  // jump pads
  P.padCool = Math.max(0, P.padCool - dt);
  if (P.grounded && P.padCool <= 0) for (const p of pads) {
    if (Math.hypot(P.pos.x - p.x, P.pos.z - p.z) < 1.25 && Math.abs(P.pos.y - p.y) < 0.4) { launch(p); break; }
  }
  // cars
  G.invuln = Math.max(0, G.invuln - dt); G.stun = Math.max(0, G.stun - dt);
  const hit = traffic.hitPlayer(P.pos, R * 0.95);
  if (hit) {
    const { car, al, ac, fx, fz, m } = hit;
    if (car.v > 2.5 && G.invuln <= 0) {
      const side = Math.sign(ac) || 1;
      P.vel.set(fx * (car.v * 0.9 + 3) + fz * side * 5, 7.5, fz * (car.v * 0.9 + 3) - fx * side * 5);
      P.grounded = false; P.ride = null; G.stun = 0.9; G.invuln = 1.4; CAM.shake = 0.5; P.spinBoost = 3;
      car.v *= 0.25; SND.sfxHit(panOf(car.x, car.z));
      $('hurt').style.opacity = 1; setTimeout(() => $('hurt').style.opacity = 0, 250);
      burst(P.pos, new THREE.Color(0x9feaff), 30);
      life.scareAt(P.pos.x, P.pos.z, 15);
    } else {
      // push out of the side of a slow / stopped car
      const pushA = m.L / 2 + R * 0.95 - Math.abs(al), pushC = m.W / 2 + R * 0.95 - Math.abs(ac);
      if (pushC < pushA) { const side = Math.sign(ac) || 1; P.pos.x += fz * side * pushC; P.pos.z -= fx * side * pushC; }
      else { const sa = Math.sign(al) || 1; P.pos.x += fx * sa * pushA; P.pos.z += fz * sa * pushA; }
    }
  }
}
function launch(p) {
  const apex = Math.max(p.ty, P.pos.y) + 4.5;
  const vy = Math.sqrt(2 * GRAV * (apex - P.pos.y)), tUp = vy / GRAV, tDown = Math.sqrt(2 * (apex - p.ty) / GRAV), T = tUp + tDown;
  P.vel.set((p.tx - P.pos.x) / T, vy, (p.tz - P.pos.z) / T);
  P.grounded = false; P.launched = T; P.jumps = 2; P.padCool = 1; P.spinBoost = 2; P.ride = null;
  SND.sfxPad(); sparkle(P.pos, 40); CAM.shake = 0.15;
}

// ---- particles helpers ------------------------------------------------------------------------------------
const C_DUST = new THREE.Color(0.55, 0.52, 0.48), C_CY = new THREE.Color(0.5, 0.9, 1), C_SNOWD = new THREE.Color(0.92, 0.94, 0.97), C_SAND = new THREE.Color(0.78, 0.65, 0.48);
function dustRing(p, n) {
  if (!life) return;
  const col = G.st.snow ? C_SNOWD : G.st.wet ? C_WATER : G.st.dry ? C_SAND : C_DUST;
  for (let i = 0; i < n * 2; i++) { const a = Math.random() * 6.28, s = 1.5 + Math.random() * 2.5; life.soft.emit(p.x + Math.cos(a) * 0.4, p.y + 0.08, p.z + Math.sin(a) * 0.4, Math.cos(a) * s, 0.3 + Math.random() * 0.6, Math.sin(a) * s, col, 0.35, 0.9, { drag: 3, grow: 1.2, alpha: G.st.wet ? 0.35 : 0.3 }); }
}
function sparkle(p, n) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; particles.emit(p.x + Math.cos(a) * 0.7, p.y + Math.random() * 1.5, p.z + Math.sin(a) * 0.7, Math.cos(a) * 1.5, -1 - Math.random() * 2, Math.sin(a) * 1.5, C_CY, 0.25, 0.7, 0, 1); } }
function burst(p, col, n) { particles.burst(new THREE.Vector3(p.x, p.y + 0.8, p.z), col, n, 7, 0.4, 1.0, 4); }
function splash(p) { for (let i = 0; i < 60; i++) { const a = Math.random() * 6.28, s = Math.random() * 3; particles.emit(p.x, -0.5, p.z, Math.cos(a) * s, 4 + Math.random() * 5, Math.sin(a) * s, new THREE.Color(0.6, 0.75, 0.85), 0.35, 1, 14, 0.3); } }

function panOf(x, z) { const dx = x - camera.position.x, dz = z - camera.position.z, l = Math.hypot(dx, dz) || 1; const rx = Math.cos(CAM.yaw), rz = -Math.sin(CAM.yaw); return (dx * rx + dz * rz) / l; }

// ---- interactions: F does whatever's in front of you, G waves ------------------------------------------------
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const WHERE = { roof: 'up on a rooftop', alley: 'down an alley', courtyard: 'in a courtyard behind the buildings', pier: 'out on one of the piers', garage: 'on top of a garage', podium: 'on a low roof', shelter: 'on top of a bus shelter', kiosk: 'on top of a kiosk', fountain: 'on the fountain in the park', park: 'over in the park', lot: 'in the parking lot', plaza: 'near the plaza' };
const pickOne = a => a[Math.floor(Math.random() * a.length)];
function directions() {
  const left = crystals.filter(c => !c.got);
  if (!left.length) return pickOne(['You’ve got all five? Then the plaza’s where you need to be — that ring’s been humming all day.', 'The plaza! Something big is happening in the plaza.', 'Go on, the portal in the plaza is waiting for you.']);
  let c = left[0], bd = 1e9; for (const k of left) { const d = Math.hypot(k.group.position.x - P.pos.x, k.group.position.z - P.pos.z); if (d < bd) { bd = d; c = k; } }
  const dx = c.group.position.x - P.pos.x, dz = c.group.position.z - P.pos.z, ang = (Math.atan2(dx, -dz) + Math.PI * 2) % (Math.PI * 2);
  const dir = COMPASS[Math.round(ang / (Math.PI / 4)) % 8], dist = bd < 25 ? 'just' : `about ${Math.round(bd / 10) * 10} m`;
  const name = CRYSTALS[c.kind].name.toLowerCase(), where = WHERE[c.spot.type] || 'somewhere around here';
  if (bd < 25) return pickOne([`It’s right here! Something ${name}-coloured, ${where}.`, `Look — ${where}, that ${name} glow!`]);
  return pickOne([
    `I saw something glowing ${name} ${where}, ${dist} ${dir} of here.`,
    `There’s a ${name} light ${where} — ${dist} to the ${dir}.`,
    `Head ${dir}, ${dist}. Something sparkly ${where}.`,
    `My kid swears there’s a ${name} crystal ${where}, ${dist} ${dir}.`,
  ]);
}
const TRADE = {
  coffee: { label: 'Buy a coffee', note: 'run faster for 30 s', buff: 'speed', time: 30, toast: ['Hot coffee', 'You feel quick — 30 s'] },
  snacks: { label: 'Buy a snack', note: 'jump higher for 30 s', buff: 'jump', time: 30, toast: ['Energy bar', 'Springy legs — 30 s'] },
  maps: { label: 'Buy a city map', note: 'shows every crystal for 45 s', buff: 'map', time: 45, toast: ['City map', 'Every crystal is on your minimap — 45 s'] },
};
function findAction() {
  if (G.state !== 'play' || P.mantle || !P.grounded) return null;
  if (P.sit) return { label: 'Stand up', key: 'stand', go: standUp };
  const px = P.pos.x, pz = P.pos.z, fx = Math.sin(player.face), fz = Math.cos(player.face);
  const facing = (x, z) => { const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz) || 1; return (dx * fx + dz * fz) / d; };
  let best = null, bs = -1e9;
  const offer = (score, a) => { if (score > bs) { bs = score; best = a; } };
  // people
  const ped = life.nearestPed(px, pz, 2.3);
  if (ped && ped.state !== 'stumble' && Math.abs(P.pos.y - CURB) < 0.6) offer(3 + facing(ped.x, ped.z), { label: 'Ask for directions', go: () => { life.talk(ped, directions()); G.talkTo = ped; G.talkT = 5; SND.sfxTalk(panOf(ped.x, ped.z), ped.s < 0.98, 9); } });
  // benches
  for (const b of city.benches) { const d = Math.hypot(b.x - px, b.z - pz); if (d < 1.35 && Math.abs(P.pos.y - CURB) < 0.4) offer(2 - d + facing(b.x, b.z), { label: 'Sit on the bench', go: () => { P.sit = b; P.pos.set(b.x, CURB, b.z); P.prev.copy(P.pos); P.vel.set(0, 0, 0); SND.sfxSit(); hint('Resting… press a move key or <kbd>Space</kbd> to stand', 3); } }); }
  // kiosks
  for (const k of city.kiosks) { const d = Math.hypot(k.x - px, k.z - pz); if (d < 1.9 && P.pos.y < 0.8) { const T = TRADE[k.trade]; offer(2.5 - d, { label: `${T.label}`, note: T.note, go: () => { G.buff[T.buff] = T.time; SND.sfxBuy(); toast(T.toast[0], T.toast[1], 2.6); if (T.buff === 'map') crystals.forEach(c => c.beam.visible = true); } }); } }
  // fountains: toss a coin
  for (const f of city.fountains) { const d = Math.hypot(f.x - px, f.z - pz); if (d < f.r + 1.4 && d > 2 && P.pos.y < 1.2 && !G.wisp) offer(1.5 + facing(f.x, f.z), { label: 'Toss a coin and make a wish', note: 'a wisp shows the way', go: () => tossCoin(f) }); }
  // hydrants
  for (const h of life.hydrants) { const d = Math.hypot(h.x - px, h.z - pz); if (d < 1.3 && P.pos.y < 0.8) offer(2.2 - d, { label: h.open > 0 ? 'Close the hydrant' : 'Open the hydrant', go: () => { const on = life.openHydrant(h); SND.sfxProp('bin', on ? 4 : 2, 0); if (on) toast('Splash!', 'Hydrant open', 1.4); } }); }
  // crosswalk buttons on the signal poles
  for (const s of city.sigPoles) { const d = Math.hypot(s.px - px, s.pz - pz); if (d < 1.25 && P.pos.y < 0.8) offer(2.1 - d, { label: 'Press the crosswalk button', note: 'stops the traffic here', go: () => { if (city.requestCross(s.i, s.j, G.simT)) { SND.sfxButton(); setTimeout(() => SND.sfxWalkChirp(0), 2600); hint('WAIT… <b>WALK</b> — the traffic will stop for a few seconds', 4); } else SND.sfxButton(); } }); }
  return best;
}
function tossCoin(f) {
  SND.sfxCoin();
  for (let i = 0; i < 14; i++) particles.emit(P.pos.x, P.pos.y + 1.4, P.pos.z, (f.x - P.pos.x) * 0.5 + (Math.random() - 0.5), 4 + Math.random(), (f.z - P.pos.z) * 0.5 + (Math.random() - 0.5), new THREE.Color(1, 0.85, 0.4), 0.15, 0.9, 9.8, 0.1);
  const left = crystals.filter(c => !c.got);
  setTimeout(() => {
    if (!left.length) { toast('A wish', 'The portal already waits for you', 2); return; }
    let c = left[0], bd = 1e9; for (const k of left) { const d = Math.hypot(k.group.position.x - P.pos.x, k.group.position.z - P.pos.z); if (d < bd) { bd = d; c = k; } }
    G.wisp = { c, t: 25, pos: new THREE.Vector3(f.x, f.y + 1.5, f.z) };
    G.wispMesh.material.color.copy(c.color); G.wispMesh.visible = true;
    toast('Your wish is granted', `Follow the ${CRYSTALS[c.kind].name} wisp`, 2.6);
  }, 900);
}
function updateWisp(dt, t) {
  const w = G.wisp; if (!w) return;
  w.t -= dt;
  if (w.t <= 0 || w.c.got) { G.wisp = null; G.wispMesh.visible = false; return; }
  const cp = w.c.group.position, dx = cp.x - P.pos.x, dz = cp.z - P.pos.z, d = Math.hypot(dx, dz) || 1;
  // stay a few metres ahead of you along the way to the crystal, rising toward rooftop crystals
  const lead = Math.min(d, 6 + Math.sin(t * 2) * 1);
  const want = tmpV.set(P.pos.x + dx / d * lead, Math.max(P.pos.y + 2 + Math.sin(t * 3) * 0.3, d < 12 ? cp.y : 0), P.pos.z + dz / d * lead);
  w.pos.lerp(want, Math.min(1, dt * 2.5));
  G.wispMesh.position.copy(w.pos); G.wispMesh.scale.setScalar(1.2 + Math.sin(t * 9) * 0.15);
  if (Math.random() < dt * 40) particles.emit(w.pos.x, w.pos.y, w.pos.z, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, w.c.color, 0.25, 1.1, -0.4, 1);
}
function doWave() {
  if (G.state !== 'play' || G.waveT > 0 || P.mantle) return;
  G.waveT = 1.6; SND.sfxWave();
  const n = life.wave(P.pos);
  if (n) setTimeout(() => SND.sfxTalk(0, Math.random() < 0.5, 3), 600);
}
// what people say, photo flashes, birds, props hitting things
const C_WATER = new THREE.Color(0.75, 0.85, 0.95), C_TRASH = new THREE.Color(0.4, 0.38, 0.32);
function handleLifeEvents(evs) {
  G.slow = 1;
  for (const e of evs) {
    if (e.type === 'say') {
      const b = bubbles.find(b => b.ped === e.ped) || bubbles.find(b => !b.ped || b.until < G.simT) || bubbles[0];
      b.ped = e.ped; b.until = G.simT + e.dur; b.el.textContent = e.text; b.el.classList.toggle('long', e.text.length > 40);
      if (e.dur < 4) SND.sfxTalk(panOf(e.ped.x, e.ped.z), e.ped.s < 0.98, 3);
    } else if (e.type === 'photo') {
      const d = Math.hypot(e.x - P.pos.x, e.z - P.pos.z);
      particles.emit(e.x, e.y, e.z, 0, 0, 0, new THREE.Color(3, 3, 3), 1.6, 0.12, 0, 0);
      if (d < 20) SND.sfxShutter(panOf(e.x, e.z));
    } else if (e.type === 'flutter') {
      const d = Math.hypot(e.x - P.pos.x, e.z - P.pos.z); if (d < 40) SND.sfxFlutter(panOf(e.x, e.z), e.n * (1 - d / 40));
    } else if (e.type === 'prop') {
      const d = Math.hypot(e.x - P.pos.x, e.z - P.pos.z); if (d < 45) SND.sfxProp(e.kind, e.v * (1 - d / 50), panOf(e.x, e.z));
    } else if (e.type === 'spill') {
      SND.sfxSpill(panOf(e.x, e.z));
      for (let i = 0; i < 18; i++) life.soft.emit(e.x, e.y + 0.3, e.z, (Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4, C_TRASH, 0.09, 1.2, { grav: 14, alpha: 0.9, floor: CURB + 0.02 });
    } else if (e.type === 'slow') G.slow = Math.min(G.slow, e.k);
  }
}
const bubV = new THREE.Vector3();
function updateBubbles() {
  for (const b of bubbles) {
    if (!b.ped || b.until < G.simT || G.state !== 'play') { if (b.el.style.opacity !== '0') b.el.style.opacity = 0; if (b.until < G.simT) b.ped = null; continue; }
    bubV.set(b.ped.x, CURB + 2.15 * b.ped.s, b.ped.z);
    const d = bubV.distanceTo(camera.position);
    bubV.project(camera);
    if (bubV.z > 1 || d > 40 || Math.abs(bubV.x) > 1.1 || Math.abs(bubV.y) > 1.1) { b.el.style.opacity = 0; continue; }
    b.el.style.opacity = 1;
    b.el.style.transform = `translate(${(bubV.x * 0.5 + 0.5) * innerWidth}px, ${(-bubV.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%) scale(${THREE.MathUtils.clamp(14 / d, 0.65, 1.1)})`;
  }
}
let promptKey = '';
function updatePrompt() {
  G.act = findAction();
  const html = G.act ? `<kbd>F</kbd> ${G.act.label}${G.act.note ? ` <span>· ${G.act.note}</span>` : ''}` : '';
  if (html !== promptKey) { promptKey = html; $('prompt').innerHTML = html; $('prompt').style.opacity = html ? 1 : 0; }
  // buffs
  const parts = [];
  if (G.buff.speed > 0) parts.push(`☕ Fast ${Math.ceil(G.buff.speed)}s`);
  if (G.buff.jump > 0) parts.push(`⤒ Springy ${Math.ceil(G.buff.jump)}s`);
  if (G.buff.map > 0) parts.push(`🗺 Map ${Math.ceil(G.buff.map)}s`);
  if (G.wisp) parts.push(`✦ Wisp ${Math.ceil(G.wisp.t)}s`);
  const bh = parts.map(p => `<span>${p}</span>`).join('');
  if (bh !== updatePrompt.last) { updatePrompt.last = bh; $('buffs').innerHTML = bh; }
}
function tickBuffs(dt) {
  for (const k of ['speed', 'jump', 'map']) if (G.buff[k] > 0) { G.buff[k] -= dt; if (G.buff[k] <= 0) { G.buff[k] = 0; SND.sfxBuffEnd(); if (k === 'map') crystals.forEach(c => c.beam.visible = DIFFS[G.diff].beams); } }
  if (G.talkT > 0) G.talkT -= dt;
}

// ---- crystals & portal -------------------------------------------------------------------------------------
function updateCrystals(dt, t) {
  let nearest = null, nd = 1e9;
  for (const c of crystals) {
    if (c.got) continue;
    c.spin.rotation.y += dt * 0.9; c.group.position.y = c.base + Math.sin(t * 1.6 + c.kind) * 0.18;
    c.ring.rotation.y -= dt * 0.6; c.ring.scale.setScalar(1 + Math.sin(t * 2.5 + c.kind) * 0.06);
    c.beam.material.uniforms.t.value = t;
    const d = Math.hypot(P.pos.x - c.group.position.x, P.pos.z - c.group.position.z);
    c.beam.material.uniforms.op.value = THREE.MathUtils.clamp((d - 6) / 30, 0.08, 1);
    if (Math.random() < dt * 8) particles.emit(c.group.position.x + (Math.random() - 0.5) * 1.6, c.group.position.y - 1.4, c.group.position.z + (Math.random() - 0.5) * 1.6, 0, 0.8 + Math.random(), 0, c.color, 0.22, 1.8, -0.2, 0.2);
    if (d < nd) { nd = d; nearest = c; }
    const dy = (P.pos.y + 1.0) - c.group.position.y;
    if (G.state === 'play' && d < 1.9 && Math.abs(dy) < 2.1) collect(c);
  }
  if (nearest && nd < 60) { G.crystalLight.position.copy(nearest.group.position); G.crystalLight.color.copy(nearest.color); G.crystalLight.intensity = (G.st.night ? 30 : 12) * (1 - nd / 60); } else G.crystalLight.intensity = 0;
  G.nearest = nearest; G.nearestD = nd;
}
function collect(c) {
  c.got = true; G.got[c.kind] = true; c.group.visible = false;
  const n = G.got.filter(Boolean).length;
  SND.sfxPickup(c.kind, n); SND.setLayers(n);
  burst(c.group.position.clone().setY(c.group.position.y - 0.8), c.color, 90);
  rebuildOrbit(); buildSlots();
  $('flash').style.background = CRYSTALS[c.kind].css; $('flash').style.opacity = 0.25; setTimeout(() => { $('flash').style.opacity = 0; }, 120);
  if (n < 5) toast(`${CRYSTALS[c.kind].name} Crystal`, `${n} of 5 found`, 2.6);
  else { toast('All five crystals!', 'Return to the portal in the central plaza', 4.5); }
  doSave(true);
}
function updatePortal(dt, t) {
  const pg = portal.group.position;
  const n = G.got.filter(Boolean).length;
  portal.peds.forEach((p, k) => { p.ghost.material.opacity = G.got[k] ? 0.85 : 0.18; p.ghost.rotation.y += dt * 0.6; p.real.rotation.y -= dt * 1.2; });
  const d = Math.hypot(P.pos.x - pg.x, P.pos.z - pg.z);
  if (!G.portalOpen && !G.building && n === 5 && d < 8.5 && G.state === 'play') {
    G.building = true; G.portalT = 0; SND.sfxPortalBuild(); hint('The portal is forming…', 5);
    // shards leave the orbit and fly to the pedestals
    G.flying = player.orbit.children.map(s => { const w = new THREE.Vector3(); s.getWorldPosition(w); player.orbit.remove(s); stageRoot.add(s); s.position.copy(w); return { s, from: w.clone(), k: s.userData.k }; });
  }
  if (G.building) {
    G.portalT += dt; const T = G.portalT;
    for (const f of G.flying) {
      const p = portal.peds[f.k], to = new THREE.Vector3(pg.x + p.x, pg.y + 2.1, pg.z + p.z);
      const u = THREE.MathUtils.smoothstep(T - f.k * 0.25, 0, 1.6);
      f.s.position.lerpVectors(f.from, to, u); f.s.position.y += Math.sin(u * Math.PI) * 4; f.s.scale.setScalar(1 + u * 1.4);
      if (u >= 1 && f.s.visible) { f.s.visible = false; p.real.visible = true; burst(to, p.col, 24); }
    }
    portal.peds.forEach((p, k) => {
      const u = THREE.MathUtils.clamp((T - 2.4 - k * 0.15) / 0.6, 0, 1);
      p.beam.material.opacity = u;
      const sw = new THREE.Vector3(); p.sock.getWorldPosition(sw);
      const from = new THREE.Vector3(pg.x + p.x, pg.y + 2.1, pg.z + p.z), dir = sw.clone().sub(from);
      p.beam.position.copy(from).sub(pg); p.beam.lookAt(sw); p.beam.scale.set(1, 1, dir.length() * u);
      p.sock.material = p.sock.material; if (u >= 1) p.sock.scale.setScalar(1.25);
    });
    portal.ringG.rotation.z += dt * THREE.MathUtils.clamp(T - 3, 0, 3) * 0.6;
    portal.inlay.material.emissiveIntensity = THREE.MathUtils.clamp(T - 3, 0, 1) * 3;
    portal.disc.material.uniforms.op.value = THREE.MathUtils.clamp((T - 3.6) / 1.4, 0, 1);
    portal.discLight.intensity = portal.disc.material.uniforms.op.value * 60;
    if (T > 5.2) { G.building = false; G.portalOpen = true; hint('Step into the portal', 6); toast('Portal Open', `Travel on from ${G.st.title}`, 3); }
  }
  portal.disc.material.uniforms.t.value = t;
  if (G.portalOpen) {
    portal.ringG.rotation.z += dt * 0.35;
    if (Math.random() < dt * 30) { const a = Math.random() * 6.28; particles.emit(pg.x + Math.cos(a) * 3.2, pg.y + 4.1 + Math.sin(a) * 3.2, pg.z, -Math.cos(a) * 1.5, -Math.sin(a) * 1.5, (Math.random() - 0.5), new THREE.Color().setHSL(Math.random(), 0.8, 0.6), 0.3, 1.2, 0, 0.5); }
    // walking through the disc (ring stands in the x–y plane at the plaza centre)
    const lx = P.pos.x - pg.x, lz = P.pos.z - pg.z, ly = P.pos.y + 1.0 - (pg.y + 4.1);
    if (Math.abs(lz) < 0.7 && Math.hypot(lx, ly) < 2.9 && G.state === 'play') stageClear();
  }
  // hint when near without all crystals
  if (!G.portalOpen && !G.building && d < 10 && n < 5 && G.state === 'play') hint(`The portal needs all five crystals — ${5 - n} still hidden in ${G.st.title}`, 1);
}
function stageClear() {
  G.state = 'clear';
  SND.sfxPortalEnter();
  $('flash').style.background = '#fff'; $('flash').style.opacity = 1;
  const best = meta.bests[G.stageN], isBest = !best || G.t < best;
  if (isBest) meta.bests[G.stageN] = G.t;
  meta.unlocked = Math.max(meta.unlocked, G.stageN + 1); saveMeta();
  save = { stage: G.stageN + 1, got: [false, false, false, false, false], pos: null, yaw: Math.PI, t: 0, diff: G.diff };
  store.set(SAVE_KEY, save);
  setTimeout(() => {
    $('hud').classList.add('hidden');
    $('clear').classList.remove('hidden');
    const next = stageDef(G.stageN + 1);
    $('clearSub').textContent = `${G.st.title} restored`;
    $('clearStats').innerHTML = `<div>Time</div><div>${fmt(G.t)}${isBest ? ' ★ best' : ''}</div><div>Best</div><div>${fmt(meta.bests[G.stageN])}</div><div>Next city</div><div>${next.title} · ${next.sub}</div>`;
    $('flash').style.opacity = 0;
    if ((G.stageN + 1) % STAGE_COUNT === 0) $('clearSub').textContent = `All five cities restored — the journey begins again, bigger`;
  }, 1300);
}
$('clearGo').onclick = async () => {
  $('clear').classList.add('hidden');
  await loadStage(G.stageN + 1, {});
  doSave(false);
  $('hud').classList.remove('hidden');
};

// ---- camera -----------------------------------------------------------------------------------------------
const camTmp = new THREE.Vector3(), camWant = new THREE.Vector3();
function updateCamera(dt, t) {
  if (G.state === 'title') {
    // slow cinematic orbit over the plaza
    const a = t * 0.04, R = 125, x = city.plaza.x + Math.cos(a) * R, z = city.plaza.z + Math.sin(a) * R;
    // stay above whatever towers the orbit passes over
    let top = 0; for (const b of city.near(x - 25, x + 25, z - 25, z + 25)) if (b.kind === 'b') top = Math.max(top, b.top);
    const want = Math.max(48 + Math.sin(t * 0.07) * 8, top + 18);
    CAM.titleY = CAM.titleY == null ? want : CAM.titleY + (want - CAM.titleY) * Math.min(1, dt * 0.8);
    camera.position.set(x, Math.max(CAM.titleY, top + 6), z);
    camera.lookAt(city.plaza.x, 12, city.plaza.z);
    return;
  }
  // cursor at the screen edge turns the view (visible cursor, no pointer lock)
  if (G.state === 'play' && mouse.in && mouse.moved && !mouse.drag) {
    const dz = 0.14, ex = Math.abs(mouse.x) > dz ? Math.sign(mouse.x) * Math.pow((Math.abs(mouse.x) - dz) / (1 - dz), 1.6) : 0, ey = Math.abs(mouse.y) > dz + 0.1 ? Math.sign(mouse.y) * Math.pow((Math.abs(mouse.y) - dz - 0.1) / (0.9 - dz), 1.6) : 0;
    CAM.yaw -= ex * 2.6 * settings.camSpeed * dt; CAM.pitch = clampPitch(CAM.pitch + ey * 1.2 * settings.camSpeed * dt * (settings.invertY ? -1 : 1));
    if (ex || ey) CAM.manualT = 1.2;
  }
  if (G.state === 'play') {
    if (keys.ArrowLeft || keys.KeyQ) { CAM.yaw += 2.2 * settings.camSpeed * dt; CAM.manualT = 1.2; }
    if (keys.ArrowRight || keys.KeyE) { CAM.yaw -= 2.2 * settings.camSpeed * dt; CAM.manualT = 1.2; }
    if (keys.ArrowUp) CAM.pitch = clampPitch(CAM.pitch - 1.2 * dt); if (keys.ArrowDown) CAM.pitch = clampPitch(CAM.pitch + 1.2 * dt);
  }
  CAM.manualT = Math.max(0, CAM.manualT - dt);
  // gentle auto-follow behind the direction of travel
  const sp = Math.hypot(P.vel.x, P.vel.z);
  if (CAM.manualT <= 0 && sp > 3 && P.grounded && keys.KeyW) {
    const want = Math.atan2(-P.vel.x, -P.vel.z); let d = want - CAM.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < 2.2) CAM.yaw += d * Math.min(1, dt * 1.2);
  }
  CAM.dist += (CAM.tdist - CAM.dist) * Math.min(1, dt * 6);
  camTmp.set(P.render.x, P.render.y + P.stepOff + (P.sit ? 1.2 : 1.7), P.render.z);
  CAM.target.lerp(camTmp, Math.min(1, dt * 12));
  const cp = Math.cos(CAM.pitch), dist = CAM.dist + (G.building ? 6 : 0);
  camWant.set(CAM.target.x + Math.sin(CAM.yaw) * cp * dist, CAM.target.y + Math.sin(CAM.pitch) * dist + 0.6, CAM.target.z + Math.cos(CAM.yaw) * cp * dist);
  if (G.state === 'intro') { const u = THREE.MathUtils.smoothstep(G.introT, 0, 3); camWant.y += (1 - u) * 60; camWant.addScaledVector(new THREE.Vector3(Math.sin(CAM.yaw), 0, Math.cos(CAM.yaw)), (1 - u) * 40); }
  // walls between you and the camera pull it in at once, but it eases back out (no popping in and out)
  const k = city.rayDist(CAM.target, camWant);
  CAM.colK = k < CAM.colK ? k : CAM.colK + (k - CAM.colK) * Math.min(1, dt * 2.2);
  if (CAM.colK < 0.999) camWant.lerpVectors(CAM.target, camWant, Math.max(0.12, CAM.colK - 0.03));
  if (camWant.y < 0.4) camWant.y = 0.4;
  camera.position.copy(camWant);
  CAM.shake = Math.max(0, CAM.shake - dt * 1.5);
  if (CAM.shake > 0) camera.position.add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(CAM.shake * 0.6));
  camera.lookAt(CAM.target);
}

// ---- player visuals ---------------------------------------------------------------------------------------
function updatePlayerVisual(dt, t) {
  const pl = player, g = pl.group;
  g.position.set(P.render.x, P.render.y + P.stepOff, P.render.z);
  const sp = P.ride ? Math.hypot(P.vel.x, P.vel.z) : Math.hypot(P.vel.x, P.vel.z);
  // face the direction of travel (or the bench / the ledge)
  let wantFace = null;
  if (P.sit) wantFace = Math.atan2(P.sit.fx, P.sit.fz);
  else if (P.mantle) wantFace = Math.atan2(P.mantle.to.x - P.mantle.from.x, P.mantle.to.z - P.mantle.from.z);
  else if (sp > 0.6 && G.stun <= 0) wantFace = Math.atan2(P.vel.x, P.vel.z);
  if (wantFace != null) { let d = wantFace - pl.face; d = Math.atan2(Math.sin(d), Math.cos(d)); pl.face += d * Math.min(1, dt * (P.sit ? 20 : 12)); }
  g.rotation.y = pl.face;
  const L = (a, b, k) => a + (b - a) * Math.min(1, dt * k);
  const air = !P.grounded && !P.sit && !P.mantle;
  const stride = sp > 10 ? 2.6 : 1.7;
  if (!air && !P.sit) pl.phase += sp * dt / stride * Math.PI;
  const run = THREE.MathUtils.clamp((sp - 6) / 7, 0, 1), mv = P.sit ? 0 : THREE.MathUtils.clamp(sp / 4, 0, 1);
  const sw = Math.sin(pl.phase), amp = (0.55 + run * 0.45) * mv;
  let hipL, hipR, kneeL, kneeR, shL, shR, elL, elR, bob, lean, hipsY = 0.95, rzR = 0.12, rzL = -0.12;
  if (P.mantle) {
    // hands on the ledge, pull up, knee over
    const u = Math.min(1, P.mantle.t / P.mantle.dur);
    shL = shR = -2.7 + u * 2.2; elL = elR = -0.2 - Math.sin(u * Math.PI) * 1.2;
    hipL = -1.4 * Math.sin(u * Math.PI); hipR = -0.4 * Math.sin(u * Math.PI); kneeL = 1.8 * Math.sin(u * Math.PI); kneeR = 0.9 * Math.sin(u * Math.PI);
    bob = 0; lean = 0.5 * Math.sin(u * Math.PI);
  } else if (P.sit) {
    hipL = hipR = -1.5; kneeL = kneeR = 1.5; shL = shR = -0.35; elL = elR = -0.75; bob = 0; lean = -0.05 + Math.sin(t * 1.6) * 0.015; hipsY = 0.47;
  } else if (air) {
    const up = P.vel.y > 0;
    hipL = -0.9; hipR = up ? -0.2 : -0.6; kneeL = 1.3; kneeR = up ? 0.5 : 1.0;
    shL = up ? -2.4 : -1.2; shR = up ? -2.2 : -1.0; elL = elR = -0.4; bob = 0; lean = 0.15;
    if (P.ride === null && P.vel.y < -12) { shL = shR = -2.9; rzL = -0.8; rzR = 0.8; }   // falling a long way: flail
  } else {
    hipL = -sw * amp; hipR = sw * amp;
    kneeL = Math.max(0, Math.sin(pl.phase + 1.4)) * (0.6 + run * 0.9) * mv + 0.05;
    kneeR = Math.max(0, Math.sin(pl.phase + 1.4 + Math.PI)) * (0.6 + run * 0.9) * mv + 0.05;
    shL = sw * amp * 0.9; shR = -sw * amp * 0.9; elL = elR = -0.25 - run * 0.9;
    bob = Math.abs(Math.cos(pl.phase)) * (0.04 + run * 0.05) * mv;
    lean = run * 0.22 + mv * 0.05;
    if (mv < 0.1) { const br = Math.sin(t * 1.8); shL = 0.05 + br * 0.03; shR = 0.05 - br * 0.03; elL = elR = -0.15; }
    if (P.ride && mv < 0.1) { hipL = -0.35; hipR = 0.25; kneeL = kneeR = 0.45; shL = -0.6; shR = -0.6; rzL = -0.9; rzR = 0.9; hipsY = 0.85; }  // surfing the car roof
    if (P.wade) { kneeL += 0.3; kneeR += 0.3; }
  }
  // wave hello (G)
  if (G.waveT > 0) { G.waveT -= dt; shR = -2.85; elR = -0.3; rzR = 0.35 + Math.sin(t * 13) * 0.4; }
  // landing crouch
  P.squash += (0 - P.squash) * Math.min(1, dt * 9);
  const crouch = Math.max(0, P.squash) * 1.6;
  hipL -= crouch; hipR -= crouch; kneeL += crouch * 2; kneeR += crouch * 2;
  const kL = P.sit || P.mantle ? 30 : 18;
  pl.legL.upper.rotation.x = L(pl.legL.upper.rotation.x, hipL, kL); pl.legR.upper.rotation.x = L(pl.legR.upper.rotation.x, hipR, kL);
  pl.legL.lower.rotation.x = L(pl.legL.lower.rotation.x, kneeL, kL); pl.legR.lower.rotation.x = L(pl.legR.lower.rotation.x, kneeR, kL);
  pl.legL.end.rotation.x = -pl.legL.upper.rotation.x - pl.legL.lower.rotation.x * 0.7; pl.legR.end.rotation.x = -pl.legR.upper.rotation.x - pl.legR.lower.rotation.x * 0.7;
  if (P.sit) { pl.legL.end.rotation.x = pl.legR.end.rotation.x = 0; }
  pl.armL.upper.rotation.x = L(pl.armL.upper.rotation.x, shL, 14); pl.armR.upper.rotation.x = L(pl.armR.upper.rotation.x, shR, 14);
  pl.armL.upper.rotation.z = L(pl.armL.upper.rotation.z, rzL, 12); pl.armR.upper.rotation.z = L(pl.armR.upper.rotation.z, rzR, 12);
  pl.armL.lower.rotation.x = L(pl.armL.lower.rotation.x, elL, 14); pl.armR.lower.rotation.x = L(pl.armR.lower.rotation.x, elR, 14);
  // hips height: knee bend lowers the body so feet stay on the ground
  const legBend = P.sit ? 0 : (1 - Math.cos(Math.max(pl.legL.lower.rotation.x, pl.legR.lower.rotation.x) * (air ? 0 : 0.5))) * 0.44 + crouch * 0.12;
  pl.hips.position.y = L(pl.hips.position.y, hipsY - legBend * 0.5 + bob, P.sit ? 10 : 20);
  pl.hips.position.z = L(pl.hips.position.z, P.sit ? -0.12 : 0, 10);
  pl.chest.rotation.x = L(pl.chest.rotation.x, lean, 8);
  pl.chest.rotation.y = Math.sin(pl.phase) * 0.12 * mv * (air ? 0 : 1);
  pl.chest.scale.y = 1 + (mv < 0.1 && !air ? Math.sin(t * 1.8) * 0.015 : 0);
  // head looks toward the nearest crystal when it's close, or at whoever is talking to you
  let look = 0; if (G.nearest && G.nearestD < 25) { const dx = G.nearest.group.position.x - P.pos.x, dz = G.nearest.group.position.z - P.pos.z; look = Math.atan2(Math.sin(Math.atan2(dx, dz) - pl.face), Math.cos(Math.atan2(dx, dz) - pl.face)); look = THREE.MathUtils.clamp(look, -0.9, 0.9); }
  if (G.talkTo && G.talkT > 0) { const dx = G.talkTo.x - P.pos.x, dz = G.talkTo.z - P.pos.z; look = THREE.MathUtils.clamp(Math.atan2(Math.sin(Math.atan2(dx, dz) - pl.face), Math.cos(Math.atan2(dx, dz) - pl.face)), -1.1, 1.1); }
  pl.head.rotation.y = L(pl.head.rotation.y, look, 4);
  // blink
  pl.blink -= dt; const bl = pl.blink < 0.12 ? 0.1 : 1; if (pl.blink < 0) pl.blink = 2 + Math.random() * 3;
  pl.eyes.forEach(e => e.scale.y = bl);
  // double jump = front flip; getting hit = tumble
  if (P.flipT > 0) { P.flipT = Math.max(0, P.flipT - dt); pl.tilt.rotation.x = (1 - P.flipT / 0.5) * Math.PI * 2; pl.tilt.position.y = 0.9 - Math.cos(pl.tilt.rotation.x) * 0.9; }
  else if (G.stun > 0) { pl.tilt.rotation.x += dt * 10; pl.tilt.position.y = 0.9; }
  else { pl.tilt.rotation.x = 0; pl.tilt.position.y = 0; }
  pl.core.material.color.setHSL(0.53 + Math.sin(t * 0.8) * 0.03, 0.9, 0.7 + Math.sin(t * 3) * 0.05);
  pl.coreHalo.material.opacity = 0.4 + Math.sin(t * 3) * 0.1;
  pl.group.visible = G.invuln > 0 ? Math.floor(t * 14) % 2 === 0 : true;
  // ground glow under you
  const gy = city.groundAt(P.render.x, P.render.z, P.render.y + 0.1, 0.3, 0.2);
  pl.glow.position.set(P.render.x, Math.max(gy, P.ride ? P.render.y : gy) + 0.03, P.render.z);
  const h = P.render.y - gy; pl.glow.material.opacity = THREE.MathUtils.clamp(1 - h / 8, 0, 1) * 0.7; pl.glow.scale.setScalar(1 + h * 0.15);
  // collected crystals orbit you
  pl.orbit.rotation.y += dt * 1.6;
  pl.orbit.children.forEach((s, i, arr) => { const a = i / arr.length * Math.PI * 2; s.position.set(Math.cos(a) * 1.1, Math.sin(t * 2 + i) * 0.2, Math.sin(a) * 1.1); s.rotation.y += dt * 3; });
  // footsteps: sound, snow prints, splashes
  const foot = Math.floor(pl.phase / Math.PI);
  if (!air && !P.sit && mv > 0.3 && foot !== pl.lastFoot) {
    const side = foot & 1;
    if (P.wade) { SND.sfxSplashStep(side ? 0.1 : -0.1); for (let i = 0; i < 8; i++) life.soft.emit(P.pos.x + (Math.random() - 0.5) * 0.4, P.pos.y + 0.05, P.pos.z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 2, 2 + Math.random() * 2, (Math.random() - 0.5) * 2, C_WATER, 0.12, 0.6, { grav: 9.8, alpha: 0.7 }); }
    else SND.sfxStep(run, G.st.snow ? 'snow' : G.st.wet ? 'wet' : 'hard');
    if (G.st.snow && P.pos.y < 0.5 && !P.ride) life.footprint(P.pos.x, P.pos.y, P.pos.z, pl.face, side);
    if (G.st.wet && !P.wade) for (let i = 0; i < 3; i++) life.soft.emit(P.pos.x, P.pos.y + 0.03, P.pos.z, (Math.random() - 0.5) * 1.2 - P.vel.x * 0.05, 0.8 + Math.random(), (Math.random() - 0.5) * 1.2 - P.vel.z * 0.05, C_WATER, 0.07, 0.35, { grav: 9.8, alpha: 0.5 });
    if (sp > 12 && Math.random() < 0.5) particles.emit(P.pos.x, P.pos.y + 0.1, P.pos.z, -P.vel.x * 0.05, 0.6, -P.vel.z * 0.05, C_CY, 0.2, 0.6, 0, 1);
  }
  pl.lastFoot = foot;
  if (G.soak > 0) { G.soak -= dt; if (Math.random() < 0.5) life.soft.emit(P.pos.x + (Math.random() - 0.5) * 0.5, P.pos.y + 0.6 + Math.random() * 1.2, P.pos.z + (Math.random() - 0.5) * 0.5, 0, -1, 0, C_WATER, 0.06, 0.5, { grav: 9.8, alpha: 0.6 }); }
}

// ---- minimap ----------------------------------------------------------------------------------------------
const miniC = $('miniC'), mg = miniC.getContext('2d');
function drawMinimap() {
  const W = miniC.width, k = miniBase.k, span = miniBase.span, view = 240; // metres across
  const s = W / view;
  mg.save(); mg.clearRect(0, 0, W, W);
  mg.translate(W / 2, W / 2); mg.rotate(CAM.yaw); mg.scale(s / k, s / k);
  mg.translate(-(P.pos.x + span / 2) * k, -(P.pos.z + span / 2) * k);
  mg.drawImage(miniBase, 0, 0);
  mg.restore();
  const toMap = (x, z) => { const dx = x - P.pos.x, dz = z - P.pos.z, c = Math.cos(CAM.yaw), sn = Math.sin(CAM.yaw); return [W / 2 + (dx * c - dz * sn) * s, W / 2 + (dx * sn + dz * c) * s]; };
  const R = W / 2 - 14, dif = DIFFS[G.diff];
  const marker = (x, z, col, size, always, shape = 'hex') => {
    let [mx, my] = toMap(x, z); const dx = mx - W / 2, dy = my - W / 2, d = Math.hypot(dx, dy);
    if (d > R) { if (!always) return; mx = W / 2 + dx / d * R; my = W / 2 + dy / d * R; }
    mg.beginPath();
    if (shape === 'hex') for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; mg.lineTo(mx + Math.cos(a) * size, my + Math.sin(a) * size); }
    else mg.arc(mx, my, size, 0, 7);
    mg.closePath(); mg.fillStyle = col; mg.fill(); mg.lineWidth = 2.5; mg.strokeStyle = 'rgba(0,0,0,0.6)'; mg.stroke();
  };
  for (const p of pads) marker(p.x, p.z, '#6fe3ff', 5, false, 'dot');
  const n = G.got.filter(Boolean).length;
  marker(city.plaza.x, city.plaza.z, n === 5 ? `hsl(${(performance.now() / 10) % 360},90%,65%)` : '#ffffff', n === 5 ? 14 : 10, true);
  const all = dif.mapAll || G.buff.map > 0;
  for (const c of crystals) if (!c.got) { const d = Math.hypot(c.group.position.x - P.pos.x, c.group.position.z - P.pos.z); if (all || d < dif.mapR) marker(c.group.position.x, c.group.position.z, CRYSTALS[c.kind].css, 11, all); }
  if (G.wisp) marker(G.wisp.pos.x, G.wisp.pos.z, '#ffffff', 5, true, 'dot');
  // player arrow (always points up = camera forward)
  mg.save(); mg.translate(W / 2, W / 2);
  mg.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; mg.lineTo(Math.cos(a) * 10, Math.sin(a) * 10); } mg.closePath(); mg.fillStyle = '#9feaff'; mg.fill(); mg.strokeStyle = '#fff'; mg.lineWidth = 2; mg.stroke();
  mg.beginPath(); mg.moveTo(0, -24); mg.lineTo(-8, -12); mg.lineTo(8, -12); mg.closePath(); mg.fillStyle = '#fff'; mg.fill();
  mg.restore();
  // ring + north tick
  mg.beginPath(); mg.arc(W / 2, W / 2, W / 2 - 3, 0, 7); mg.strokeStyle = 'rgba(160,230,255,0.4)'; mg.lineWidth = 4; mg.stroke();
}

// ---- main loop ----------------------------------------------------------------------------------------------
let last = performance.now(), fpsAcc = 0, fpsN = 0, fpsT = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const st0 = performance.now(); step(dt); G.stepMs = (G.stepMs || 0) * 0.95 + (performance.now() - st0) * 0.05;
  render();
  fpsAcc += dt; fpsN++; fpsT += dt;
  // dynamic resolution: if the GPU can't keep up, render a little smaller rather than stutter
  if (G.state === 'play') {
    G.resAcc = (G.resAcc || 0) + dt; G.resN = (G.resN || 0) + 1;
    if (G.resAcc > 2) {
      const fps = G.resN / G.resAcc, old = RES.k; G.resAcc = 0; G.resN = 0;
      if (fps < 50 && RES.k > 0.6) RES.k = Math.max(0.6, RES.k - (fps < 35 ? 0.15 : 0.08));
      else if (fps > 59 && RES.k < 1) RES.k = Math.min(1, RES.k + 0.05);
      if (RES.k !== old) { const pr = Math.min(devicePixelRatio, Q8.pr) * RES.k; renderer.setPixelRatio(pr); composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); }
    }
  }
  if (fpsT > 0.5) { if (settings.fps) $('fps').textContent = `${Math.round(fpsN / fpsAcc)} fps · ${QUALITY[settings.quality].name} · ${renderer.info.render.calls} draws · life ${(G.lifeMs || 0).toFixed(1)}ms · step ${(G.stepMs || 0).toFixed(1)}ms · res ${Math.round(RES.k * 100)}%`; fpsAcc = 0; fpsN = 0; fpsT = 0; }
}
function step(dt) {
  if (!city || G.state === 'loading') return;
  if (G.state === 'paused') return;   // frozen world behind the pause menu
  G.simT += dt; const t = G.simT;
  if (G.state === 'intro') { G.introT += dt; if (G.introT > 3) { G.state = 'play'; } }
  if (G.state === 'play') G.t += dt;
  if (G.state === 'play' || G.state === 'intro') {
    // physics runs at a steady 120 Hz whatever the frame rate; what you see is interpolated between steps
    G.acc += dt; let n = 0;
    while (G.acc >= PH && n < 12) { P.prev.copy(P.pos); stepPlayer(PH); G.acc -= PH; n++; }
    if (n >= 12) G.acc = 0;
    P.render.lerpVectors(P.prev, P.pos, G.acc / PH);
    tickBuffs(dt);
  }
  traffic.update(dt, t, G.state === 'title' ? null : { x: P.pos.x, y: P.pos.y, z: P.pos.z });
  traffic.draw();
  city.updateSignals(t);
  const title = G.state === 'title';
  const lt0 = performance.now();
  handleLifeEvents(life.update(dt, t, title ? { x: camera.position.x, y: 999, z: camera.position.z, vx: 0, vz: 0, speed: 0, air: false, R: 0.36 } : { x: P.pos.x, y: P.pos.y, z: P.pos.z, vx: P.vel.x, vz: P.vel.z, speed: Math.hypot(P.vel.x, P.vel.z), air: !P.grounded, R: player.R }));
  G.lifeMs = (G.lifeMs || 0) * 0.95 + (performance.now() - lt0) * 0.05;
  updateWisp(dt, t);
  updateCrystals(dt, t);
  updatePortal(dt, t);
  player.glow.visible = G.state !== 'title';
  if (G.state !== 'title') updatePlayerVisual(dt, t); else player.group.visible = false;
  updateCamera(dt, t);
  world.update(dt, t, camera, G.state === 'title' ? camera.position : P.pos);
  particles.update(dt);
  pads.forEach(p => { p.mesh.tex.offset.y = -t * 0.8; p.mesh.ring.material.color.setHSL(0.53, 0.9, 0.6 + Math.sin(t * 4) * 0.1); });
  const bm = city.beacons(); if (bm) bm.visible = Math.floor(t * 0.8) % 2 === 0;
  // HUD
  if (G.state === 'play' || G.state === 'intro') {
    $('stTime').textContent = fmt(G.t);
    drawMinimap();
    G.saveT -= dt; if (G.saveT <= 0) { G.saveT = 30; doSave(true); }
    updatePrompt();
    // pigeons coo when you're near
    if (Math.random() < dt * 0.6) { const b = life.birds[Math.floor(Math.random() * life.birds.length)]; if (b && b.state === 'ground' && Math.hypot(b.x - P.pos.x, b.z - P.pos.z) < 14) SND.sfxCoo(panOf(b.x, b.z)); }
    // pad hint
    for (const p of pads) if (Math.hypot(P.pos.x - p.x, P.pos.z - p.z) < 5 && P.grounded) { hint('Jump pad — step on it to launch onto the roof', 1); break; }
  }
  updateBubbles();
  toastTimer -= dt; if (toastTimer <= 0) $('toast').style.opacity = 0;
  hintTimer -= dt; if (hintTimer <= 0) $('hint').style.opacity = 0;
  // audio
  const cars = traffic.nearest(G.state === 'title' ? camera.position : P.pos, 4).map(c => ({ dist: Math.hypot(c.x - P.pos.x, c.z - P.pos.z), pan: panOf(c.x, c.z), v: c.v, bus: c.model === 'bus' }));
  if (G.state === 'title') cars.forEach(c => c.dist += 60);
  for (const c of traffic.nearest(P.pos, 2)) if (c.honk > 0.6 && !c.honked) { c.honked = true; SND.horn(panOf(c.x, c.z), 1, Math.random() < 0.4); setTimeout(() => { c.honked = false; }, 4000); }
  const pg = portal.group.position;
  SND.update(dt, {
    speed: Math.hypot(P.vel.x, P.vel.z), air: !P.grounded, fall: P.grounded ? 0 : Math.max(0, -P.vel.y), title: G.state === 'title', cars,
    water: Math.max(P.wade && Math.hypot(P.vel.x, P.vel.z) > 1 ? 0.35 : 0, ...life.hydrants.map(h => h.open > 0 ? THREE.MathUtils.clamp(1 - Math.hypot(h.x - P.pos.x, h.z - P.pos.z) / 30, 0, 1) : 0)),
    crystal: G.nearest && G.state !== 'title' ? { dist: G.nearestD, pan: panOf(G.nearest.group.position.x, G.nearest.group.position.z), kind: G.nearest.kind } : null,
    coast: city.water.on ? THREE.MathUtils.clamp(1 - (city.water.z - P.pos.z) / 60, 0, 1) : 0,
    portal: G.portalOpen ? THREE.MathUtils.clamp(1 - Math.hypot(P.pos.x - pg.x, P.pos.z - pg.z) / 40, 0, 1) : G.building ? 0.6 : 0,
  });
}
function render() { if (city) composer.render(); }

// ---- boot -----------------------------------------------------------------------------------------------------
window.CRYS = { get composer() { return composer; }, G, P, CAM, get city() { return city; }, get traffic() { return traffic; }, get life() { return life; }, findAction, doWave, directions, get crystals() { return crystals; }, step, render, camera, scene, renderer, loadStage, startGame, collect: k => collect(crystals[k]), settings, keys };
(async function boot() {
  SND.setVolumes(settings.music, settings.sfx);
  $('fps').classList.toggle('hidden', !settings.fps);
  if (FLAG('start') || QS.has('stage')) {
    G.diff = QS.has('diff') ? +QS.get('diff') : G.diff;
    const n = QS.has('stage') ? +QS.get('stage') : 0;
    const got = QS.has('got') ? [0, 1, 2, 3, 4].map(k => k < +QS.get('got')) : null;
    await loadStage(n, { got });
    $('hud').classList.remove('hidden');
    if (FLAG('play')) { G.state = 'play'; $('intro').style.opacity = 0; }
    // test framing: look=yaw, pitch=, dist=, nearped=k (stand in front of a walking person), showfps
    if (QS.has('look')) CAM.yaw = +QS.get('look'); if (QS.has('pitch')) CAM.pitch = +QS.get('pitch'); if (QS.has('dist')) CAM.tdist = CAM.dist = +QS.get('dist');
    if (FLAG('showfps')) { settings.fps = true; $('fps').classList.remove('hidden'); }
    if (QS.has('nearped')) setTimeout(() => {
      const ps = life.peds.filter(p => !p.hidden && p.state === 'walk'), p = ps[+QS.get('nearped') % ps.length]; if (!p) return;
      P.pos.set(p.x + Math.sin(p.yaw) * 6, CURB, p.z + Math.cos(p.yaw) * 6); P.prev.copy(P.pos);
      CAM.yaw = Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw)) + (QS.has('look') ? +QS.get('look') : 0.5);
    }, 1500);
  } else {
    await loadStage(save ? save.stage : 0, { title: true, got: save ? save.got : null });
    showTitle();
  }
  if (FLAG('manual')) return;
  if (FLAG('timerloop')) { const tick = () => { frame(performance.now()); setTimeout(tick, 16); }; tick(); }
  else { const loop = now => { frame(now); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
})();
